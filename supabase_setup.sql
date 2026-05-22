-- =============================================================================
-- supabase_setup.sql
-- Execute no SQL Editor do Supabase (Dashboard > SQL Editor > New query).
-- =============================================================================

-- 1) Extensão para gerar UUIDs (geralmente já vem ativada no Supabase).
create extension if not exists "pgcrypto";

-- 2) Tabela "playlist"
create table if not exists public.playlist (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  storage_path text not null,
  play_order   integer not null default 0,
  created_at   timestamptz not null default now()
);

-- Índice para ordenar a fila rapidamente.
create index if not exists playlist_order_idx on public.playlist (play_order asc);

-- =============================================================================
-- 3) Row Level Security (RLS)
-- Como o app usa a ANON KEY pública no frontend, definimos policies que
-- permitem as operações necessárias. Para um evento interno isso é aceitável.
-- ⚠️ Se o player ficar exposto publicamente, considere proteger a escrita
--    (insert/delete) atrás de autenticação ou de um backend com service_role.
-- =============================================================================
alter table public.playlist enable row level security;

-- Leitura liberada para todos (o player precisa ler a fila).
create policy "playlist_select_all"
  on public.playlist for select
  using (true);

-- Inserção liberada (upload de novas faixas).
create policy "playlist_insert_all"
  on public.playlist for insert
  with check (true);

-- Remoção liberada (remover faixas da fila).
create policy "playlist_delete_all"
  on public.playlist for delete
  using (true);

-- =============================================================================
-- 4) STORAGE — bucket "event-audio"
-- O bucket pode ser criado pela UI (Storage > New bucket > public).
-- As policies abaixo garantem leitura/escrita pública nele.
-- =============================================================================

-- Cria o bucket público (se ainda não existir).
insert into storage.buckets (id, name, public)
values ('event-audio', 'event-audio', true)
on conflict (id) do nothing;

-- Leitura pública dos arquivos.
create policy "event_audio_read"
  on storage.objects for select
  using (bucket_id = 'event-audio');

-- Upload público de arquivos.
create policy "event_audio_insert"
  on storage.objects for insert
  with check (bucket_id = 'event-audio');

-- Remoção pública de arquivos.
create policy "event_audio_delete"
  on storage.objects for delete
  using (bucket_id = 'event-audio');
