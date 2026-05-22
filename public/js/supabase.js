// public/js/supabase.js
// -----------------------------------------------------------------------------
// Camada de acesso a dados. Centraliza TODA comunicação com o Supabase:
//   - Inicialização do client
//   - Upload de arquivos para o Storage
//   - CRUD da tabela "playlist"
//
// Mantemos essa camada isolada para que o restante do app não precise saber
// detalhes de como os dados são persistidos.
// -----------------------------------------------------------------------------

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_KEY } from "/config.js";

export const BUCKET = "event-audio";

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error(
    "⚠️ SUPABASE_URL ou SUPABASE_KEY não configurados. Verifique as variáveis de ambiente no Railway."
  );
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// -----------------------------------------------------------------------------
// PLAYLIST (tabela PostgreSQL)
// -----------------------------------------------------------------------------

/** Busca todas as faixas ordenadas por play_order. */
export async function fetchPlaylist() {
  const { data, error } = await supabase
    .from("playlist")
    .select("*")
    .order("play_order", { ascending: true });

  if (error) throw error;
  return data || [];
}

/** Insere um novo registro de faixa na playlist. */
export async function insertTrack({ title, storage_path, play_order }) {
  const { data, error } = await supabase
    .from("playlist")
    .insert([{ title, storage_path, play_order }])
    .select()
    .single();

  if (error) throw error;
  return data;
}

/** Remove uma faixa (registro do DB + arquivo do Storage). */
export async function deleteTrack(track) {
  // Remove o arquivo do bucket
  const { error: storageErr } = await supabase.storage
    .from(BUCKET)
    .remove([track.storage_path]);
  if (storageErr) console.warn("Falha ao remover arquivo do storage:", storageErr);

  // Remove o registro do banco
  const { error } = await supabase.from("playlist").delete().eq("id", track.id);
  if (error) throw error;
}

// -----------------------------------------------------------------------------
// STORAGE (bucket "event-audio")
// -----------------------------------------------------------------------------

/**
 * Faz upload de um arquivo de áudio para o bucket.
 * @param {File} file
 * @param {(progress:number)=>void} onProgress callback opcional (0..1)
 * @returns {string} storage_path do arquivo salvo
 */
export async function uploadAudio(file, onProgress) {
  // Gera um nome único para evitar colisões.
  const ext = file.name.split(".").pop();
  const safeName = file.name
    .replace(/\.[^/.]+$/, "")
    .replace(/[^a-zA-Z0-9-_]/g, "_")
    .slice(0, 40);
  const storage_path = `${Date.now()}_${safeName}.${ext}`;

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(storage_path, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type || "audio/mpeg",
    });

  if (error) throw error;
  if (onProgress) onProgress(1);

  return storage_path;
}

/** Retorna a URL pública de um arquivo do bucket. */
export function getPublicUrl(storage_path) {
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(storage_path);
  return data.publicUrl;
}
