// server.js
// -----------------------------------------------------------------------------
// Servidor Express minimalista. Sua única responsabilidade é:
//   1. Servir os arquivos estáticos da pasta /public.
//   2. Injetar as variáveis de ambiente (SUPABASE_URL e SUPABASE_KEY) no
//      frontend através de uma rota /config.js, evitando hard-coding de chaves.
//
// IMPORTANTE: usamos apenas a ANON KEY (pública) do Supabase. A segurança real
// é garantida pelas Row Level Security (RLS) Policies definidas no banco.
// -----------------------------------------------------------------------------

import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Railway fornece PORT automaticamente. Não fazer hard-code disso.

// -----------------------------------------------------------------------------
// Rota dinâmica que entrega as credenciais públicas ao cliente.
// Servida como módulo JS para ser importada no browser.
// -----------------------------------------------------------------------------
app.get("/config.js", (req, res) => {
  const SUPABASE_URL = process.env.SUPABASE_URL || "";
  const SUPABASE_KEY = process.env.SUPABASE_KEY || "";

  res.type("application/javascript");
  res.send(
    `export const SUPABASE_URL = ${JSON.stringify(SUPABASE_URL)};\n` +
      `export const SUPABASE_KEY = ${JSON.stringify(SUPABASE_KEY)};\n`
  );
});

// Healthcheck simples (útil para o Railway monitorar o serviço).
app.get("/health", (req, res) => res.json({ status: "ok" }));

// Arquivos estáticos (HTML, CSS, JS, ícones...).
app.use(express.static(path.join(__dirname, "public")));

// Fallback: qualquer rota não encontrada devolve o index (SPA-friendly).
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`🎧 Event Audio Player rodando na porta ${PORT}`);
});
