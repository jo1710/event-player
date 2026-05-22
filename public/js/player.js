// public/js/player.js
// -----------------------------------------------------------------------------
// O CORE do aplicativo: o motor de reprodução baseado em Howler.js.
//
// Responsabilidades:
//   - Tocar / pausar com FADE suave (2s) usando Howl.fade()
//   - Avançar automaticamente para a próxima faixa (auto-next)
//   - Fazer PRE-LOAD da próxima faixa para resiliência de rede
//   - Emitir eventos para a UI reagir (mudança de faixa, play, pause, fim)
//
// É um módulo "headless": não toca no DOM. Apenas dispara callbacks que a
// camada de UI escuta. Isso mantém a lógica testável e desacoplada.
// -----------------------------------------------------------------------------

import { getPublicUrl } from "./supabase.js";

const FADE_MS = 2000; // duração do fade-out/fade-in em milissegundos

export class AudioEngine {
  constructor() {
    this.tracks = [];          // lista de faixas (registros da playlist)
    this.currentIndex = -1;    // índice da faixa atual
    this.howl = null;          // instância Howl da faixa atual
    this.nextHowl = null;      // instância Howl pré-carregada (resiliência)
    this.nextPreloadIndex = -1;
    this.isFading = false;

    // Volume "cheio" alvo. Mantemos como propriedade para permitir ajuste.
    this.targetVolume = 1.0;

    // Callbacks (a UI registra os seus aqui).
    this.handlers = {
      trackchange: [],
      play: [],
      pause: [],
      end: [],
      load: [],
      loaderror: [],
    };
  }

  // ---------------------------------------------------------------------------
  // Sistema de eventos simples
  // ---------------------------------------------------------------------------
  on(event, cb) {
    if (this.handlers[event]) this.handlers[event].push(cb);
    return this;
  }

  _emit(event, payload) {
    (this.handlers[event] || []).forEach((cb) => cb(payload));
  }

  // ---------------------------------------------------------------------------
  // Gestão da playlist
  // ---------------------------------------------------------------------------
  setTracks(tracks) {
    this.tracks = tracks;
  }

  get currentTrack() {
    return this.tracks[this.currentIndex] || null;
  }

  // ---------------------------------------------------------------------------
  // Criação de uma instância Howl para uma faixa.
  // html5:true permite streaming progressivo de arquivos grandes sem esperar
  // o download completo — importante para arquivos WAV pesados em eventos.
  // ---------------------------------------------------------------------------
  _createHowl(track, { autoplay = false } = {}) {
    const url = getPublicUrl(track.storage_path);

    return new Howl({
      src: [url],
      html5: true,
      preload: true,
      autoplay,
      volume: autoplay ? 0 : this.targetVolume, // se vai tocar, começa em 0 p/ fade-in
    });
  }

  // ---------------------------------------------------------------------------
  // Pré-carrega a próxima faixa em background (RESILIÊNCIA).
  // Assim, quando o auto-next disparar, o áudio já está pronto na memória.
  // ---------------------------------------------------------------------------
  _preloadNext() {
    const nextIndex = this.currentIndex + 1;
    if (nextIndex >= this.tracks.length) return;
    if (this.nextPreloadIndex === nextIndex && this.nextHowl) return; // já feito

    // Descarta preload antigo se for de outra faixa.
    if (this.nextHowl) {
      this.nextHowl.unload();
      this.nextHowl = null;
    }

    const track = this.tracks[nextIndex];
    this.nextHowl = this._createHowl(track, { autoplay: false });
    this.nextPreloadIndex = nextIndex;
  }

  // ---------------------------------------------------------------------------
  // Toca uma faixa por índice. Faz fade-in suave.
  // ---------------------------------------------------------------------------
  playIndex(index) {
    if (index < 0 || index >= this.tracks.length) return;

    // Para a faixa atual imediatamente (sem fade) ao trocar manualmente.
    if (this.howl) {
      this.howl.stop();
      this.howl.unload();
      this.howl = null;
    }

    this.currentIndex = index;
    const track = this.currentTrack;

    // Reaproveita o preload se ele corresponder à faixa pedida (resiliência).
    if (this.nextHowl && this.nextPreloadIndex === index) {
      this.howl = this.nextHowl;
      this.nextHowl = null;
      this.nextPreloadIndex = -1;
      this.howl.volume(0);
      this.howl.play();
    } else {
      this.howl = this._createHowl(track, { autoplay: true });
    }

    this._wireHowlEvents(this.howl);
    this._emit("trackchange", { track, index });
  }

  _wireHowlEvents(howl) {
    howl.once("play", () => {
      // Fade-in suave ao iniciar.
      howl.fade(0, this.targetVolume, FADE_MS);
      this.isFading = false;
      this._emit("play", { track: this.currentTrack });
      // Assim que começa a tocar, já preparamos a próxima.
      this._preloadNext();
    });

    howl.on("end", () => {
      this._emit("end", { track: this.currentTrack });
      this.next(); // AUTO-NEXT
    });

    howl.on("loaderror", (id, err) => {
      console.error("Erro ao carregar áudio:", err);
      this._emit("loaderror", { track: this.currentTrack, err });
      // Resiliência: se falhar, tenta pular para a próxima.
      this.next();
    });

    howl.on("load", () => this._emit("load", { track: this.currentTrack }));
  }

  // ---------------------------------------------------------------------------
  // PLAY / PAUSE com fade
  // ---------------------------------------------------------------------------
  play() {
    if (!this.howl) {
      // Nada carregado: começa do início (ou da faixa atual).
      this.playIndex(this.currentIndex >= 0 ? this.currentIndex : 0);
      return;
    }
    if (this.howl.playing()) return;

    this.howl.play();
    this.howl.fade(this.howl.volume(), this.targetVolume, FADE_MS);
    this._emit("play", { track: this.currentTrack });
  }

  /**
   * PAUSE com FADE-OUT de 2s. A música NÃO corta secamente:
   * reduzimos o volume até 0 e só então pausamos de fato.
   */
  pause() {
    if (!this.howl || !this.howl.playing()) return;

    this.isFading = true;
    const startVol = this.howl.volume();
    this.howl.fade(startVol, 0, FADE_MS);

    // Quando o fade terminar, pausa de verdade e restaura o volume "lógico".
    this.howl.once("fade", () => {
      if (this.isFading) {
        this.howl.pause();
        this.howl.volume(this.targetVolume); // restaura p/ próximo play
        this.isFading = false;
        this._emit("pause", { track: this.currentTrack });
      }
    });
  }

  togglePlay() {
    if (this.howl && this.howl.playing() && !this.isFading) {
      this.pause();
    } else {
      this.play();
    }
  }

  isPlaying() {
    return !!(this.howl && this.howl.playing() && !this.isFading);
  }

  // ---------------------------------------------------------------------------
  // Navegação
  // ---------------------------------------------------------------------------
  next() {
    const nextIndex = this.currentIndex + 1;
    if (nextIndex < this.tracks.length) {
      this.playIndex(nextIndex);
    } else {
      // Fim da fila.
      this._emit("end", { track: null, finishedQueue: true });
    }
  }

  prev() {
    const prevIndex = this.currentIndex - 1;
    if (prevIndex >= 0) this.playIndex(prevIndex);
  }

  // ---------------------------------------------------------------------------
  // Progresso (para a barra de tempo da UI)
  // ---------------------------------------------------------------------------
  seek(seconds) {
    if (this.howl) this.howl.seek(seconds);
  }

  getProgress() {
    if (!this.howl) return { seek: 0, duration: 0 };
    const duration = this.howl.duration() || 0;
    const seek = this.howl.seek() || 0;
    return { seek: typeof seek === "number" ? seek : 0, duration };
  }
}
