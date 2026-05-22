# 🎧 Event Audio Player

Web Audio Player para **eventos ao vivo** — sem anúncios, rápido e confiável.
Upload de áudio, fila ordenada, reprodução contínua com **fade-out**, **auto-next**
e **pré-carregamento** da próxima faixa para resistir a quedas de rede.

**Stack:** Vanilla JS + Howler.js · Express (host estático) · Supabase (DB + Storage) · Railway

---

## 📁 Estrutura do projeto

```
event-player/
├── server.js              # Express mínimo: serve estáticos + injeta env vars
├── package.json
├── supabase_setup.sql     # Script SQL (tabela + RLS + bucket)
├── .env.example           # Modelo de variáveis de ambiente
├── .gitignore
└── public/
    ├── index.html         # UI
    ├── css/
    │   └── style.css      # Dark mode
    └── js/
        ├── config.js      # (gerado em runtime pelo server — não existe em disco)
        ├── supabase.js    # Camada de dados (Storage + tabela playlist)
        ├── player.js      # Motor de áudio (Howler.js): fade, auto-next, preload
        └── app.js         # UI / orquestração
```

---

## 1) Configurar o Supabase

1. Crie um projeto em [supabase.com](https://supabase.com).
2. Vá em **SQL Editor → New query**, cole o conteúdo de `supabase_setup.sql` e rode.
   Isso cria a tabela `playlist`, as RLS policies e o bucket público `event-audio`.
3. Confirme em **Storage** que o bucket `event-audio` existe e está marcado como **public**.
4. Pegue as credenciais em **Settings → API**:
   - `Project URL` → será o `SUPABASE_URL`
   - `anon public` key → será o `SUPABASE_KEY`

> ⚠️ Use sempre a **anon key** (pública). Nunca exponha a `service_role` no frontend.

---

## 2) Rodar localmente

```bash
npm install
cp .env.example .env      # preencha SUPABASE_URL e SUPABASE_KEY
npm start                 # http://localhost:3000
```

> O `server.js` lê as env vars e as entrega ao browser via `/config.js`.
> Por isso as chaves não ficam hard-coded no código.

---

## 3) Deploy no Railway

1. Suba o projeto para um repositório no GitHub.
2. Em [railway.app](https://railway.app): **New Project → Deploy from GitHub repo**.
3. O Railway detecta Node.js automaticamente e roda `npm start`.
4. Em **Variables**, adicione:

   | Variável        | Valor                                  |
   |-----------------|----------------------------------------|
   | `SUPABASE_URL`  | `https://xxxx.supabase.co`             |
   | `SUPABASE_KEY`  | sua **anon public** key                |

   > Não defina `PORT` — o Railway injeta isso sozinho.

5. Em **Settings → Networking**, clique em **Generate Domain** para obter a URL pública.

Healthcheck disponível em `/health`.

---

## 🎛️ Como operar durante o evento

- **Arraste** MP3/WAV para a área de upload (ou clique para selecionar).
- **Clique** numa faixa para tocá-la.
- **Botão central**: Play/Pause. O Pause aplica **fade-out de 2s** (não corta seco).
- Faixas avançam **automaticamente** ao terminar (auto-next).
- A próxima faixa é **pré-carregada** assim que a atual começa (resiliência de rede).

**Atalhos de teclado:** `Espaço` = Play/Pause · `←` / `→` = faixa anterior/próxima.

---

## 🔒 Nota sobre segurança

As policies do `supabase_setup.sql` liberam leitura/escrita públicas — adequado para
um painel de operação interno. Se for expor o player publicamente, proteja as operações
de escrita (insert/delete) atrás de autenticação ou de um backend usando `service_role`.
