// public/js/app.js
// -----------------------------------------------------------------------------
// Camada de UI / orquestração. Conecta:
//   - O AudioEngine (player.js)
//   - A camada de dados (supabase.js)
//   - O DOM (lista, upload, controles)
// -----------------------------------------------------------------------------

import {
  fetchPlaylist,
  insertTrack,
  uploadAudio,
  deleteTrack,
} from "./supabase.js";
import { AudioEngine } from "./player.js";

const engine = new AudioEngine();

// -------- Referências do DOM --------
const $ = (sel) => document.querySelector(sel);
const playlistEl = $("#playlist");
const emptyEl = $("#empty-state");
const dropzone = $("#dropzone");
const fileInput = $("#file-input");
const uploadStatus = $("#upload-status");

const btnPlay = $("#btn-play");
const btnPrev = $("#btn-prev");
const btnNext = $("#btn-next");
const nowTitle = $("#now-title");
const nowState = $("#now-state");
const seekbar = $("#seekbar");
const timeCur = $("#time-current");
const timeDur = $("#time-duration");

let tracks = [];
let isSeeking = false;

// =============================================================================
// CARREGAMENTO INICIAL
// =============================================================================
async function loadPlaylist() {
  try {
    tracks = await fetchPlaylist();
    engine.setTracks(tracks);
    renderPlaylist();
  } catch (err) {
    console.error(err);
    setUploadStatus("Erro ao carregar a playlist. Verifique a conexão com o Supabase.", "error");
  }
}

function renderPlaylist() {
  playlistEl.innerHTML = "";

  if (!tracks.length) {
    emptyEl.style.display = "flex";
    return;
  }
  emptyEl.style.display = "none";

  tracks.forEach((track, index) => {
    const li = document.createElement("li");
    li.className = "track";
    li.dataset.index = index;
    if (index === engine.currentIndex) li.classList.add("active");

    li.innerHTML = `
      <div class="track-order">${index + 1}</div>
      <div class="track-meta">
        <span class="track-title">${escapeHtml(track.title)}</span>
        <span class="track-sub">${escapeHtml(track.storage_path)}</span>
      </div>
      <div class="track-eq" aria-hidden="true">
        <span></span><span></span><span></span>
      </div>
      <button class="track-del" title="Remover faixa" aria-label="Remover">✕</button>
    `;

    // Clique na faixa -> toca
    li.addEventListener("click", (e) => {
      if (e.target.classList.contains("track-del")) return;
      engine.playIndex(index);
    });

    // Botão remover
    li.querySelector(".track-del").addEventListener("click", async (e) => {
      e.stopPropagation();
      if (!confirm(`Remover "${track.title}" da fila?`)) return;
      try {
        await deleteTrack(track);
        await loadPlaylist();
      } catch (err) {
        console.error(err);
        alert("Não foi possível remover a faixa.");
      }
    });

    playlistEl.appendChild(li);
  });
}

function highlightActive() {
  document.querySelectorAll(".track").forEach((el) => {
    const idx = Number(el.dataset.index);
    el.classList.toggle("active", idx === engine.currentIndex);
    el.classList.toggle("playing", idx === engine.currentIndex && engine.isPlaying());
  });
}

// =============================================================================
// UPLOAD (drag & drop + clique)
// =============================================================================
["dragenter", "dragover"].forEach((ev) =>
  dropzone.addEventListener(ev, (e) => {
    e.preventDefault();
    dropzone.classList.add("dragging");
  })
);
["dragleave", "drop"].forEach((ev) =>
  dropzone.addEventListener(ev, (e) => {
    e.preventDefault();
    dropzone.classList.remove("dragging");
  })
);

dropzone.addEventListener("drop", (e) => {
  const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith("audio/") || /\.(mp3|wav)$/i.test(f.name));
  if (files.length) handleFiles(files);
});

dropzone.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => {
  if (fileInput.files.length) handleFiles([...fileInput.files]);
  fileInput.value = "";
});

async function handleFiles(files) {
  for (const file of files) {
    try {
      setUploadStatus(`Enviando "${file.name}"...`, "loading");
      const storage_path = await uploadAudio(file);

      // Próxima ordem = tamanho atual da fila.
      const play_order = tracks.length;
      const title = file.name.replace(/\.[^/.]+$/, "");

      await insertTrack({ title, storage_path, play_order });
      await loadPlaylist();
      setUploadStatus(`✓ "${file.name}" adicionada à fila.`, "success");
    } catch (err) {
      console.error(err);
      setUploadStatus(`Erro ao enviar "${file.name}".`, "error");
    }
  }
}

function setUploadStatus(msg, type = "") {
  uploadStatus.textContent = msg;
  uploadStatus.className = `upload-status ${type}`;
  if (type === "success") {
    setTimeout(() => {
      uploadStatus.textContent = "";
      uploadStatus.className = "upload-status";
    }, 4000);
  }
}

// =============================================================================
// CONTROLES
// =============================================================================
btnPlay.addEventListener("click", () => engine.togglePlay());
btnNext.addEventListener("click", () => engine.next());
btnPrev.addEventListener("click", () => engine.prev());

// Atalhos de teclado (útil durante o evento).
document.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT") return;
  if (e.code === "Space") {
    e.preventDefault();
    engine.togglePlay();
  } else if (e.code === "ArrowRight") {
    engine.next();
  } else if (e.code === "ArrowLeft") {
    engine.prev();
  }
});

// Seekbar
seekbar.addEventListener("input", () => {
  isSeeking = true;
});
seekbar.addEventListener("change", () => {
  const { duration } = engine.getProgress();
  engine.seek((seekbar.value / 100) * duration);
  isSeeking = false;
});

// =============================================================================
// EVENTOS DO ENGINE -> UI
// =============================================================================
engine.on("trackchange", ({ track }) => {
  nowTitle.textContent = track ? track.title : "—";
  highlightActive();
});

engine.on("play", () => {
  setPlayButton(true);
  nowState.textContent = "Tocando";
  highlightActive();
});

engine.on("pause", () => {
  setPlayButton(false);
  nowState.textContent = "Pausado";
  highlightActive();
});

engine.on("end", ({ finishedQueue }) => {
  if (finishedQueue) {
    setPlayButton(false);
    nowState.textContent = "Fila finalizada";
    nowTitle.textContent = "—";
    highlightActive();
  }
});

engine.on("loaderror", () => {
  nowState.textContent = "Erro de rede — pulando faixa…";
});

function setPlayButton(playing) {
  document.querySelector(".player-panel").classList.toggle("playing", playing);
  btnPlay.innerHTML = playing
    ? `<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`
    : `<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>`;
  btnPlay.setAttribute("aria-label", playing ? "Pausar" : "Tocar");
}

// =============================================================================
// LOOP DE PROGRESSO (atualiza a seekbar e os tempos)
// =============================================================================
function updateProgress() {
  if (!isSeeking) {
    const { seek, duration } = engine.getProgress();
    seekbar.value = duration ? (seek / duration) * 100 : 0;
    timeCur.textContent = formatTime(seek);
    timeDur.textContent = formatTime(duration);
  }
  requestAnimationFrame(updateProgress);
}

// =============================================================================
// HELPERS
// =============================================================================
function formatTime(s) {
  if (!s || isNaN(s)) return "0:00";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60).toString().padStart(2, "0");
  return `${m}:${sec}`;
}

function escapeHtml(str = "") {
  return str.replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
}

// =============================================================================
// BOOT
// =============================================================================
setPlayButton(false);
loadPlaylist();
updateProgress();
