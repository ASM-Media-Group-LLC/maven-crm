-- Solo para la imagen de Postgres sin los servicios Auth, Storage y Realtime.
CREATE TABLE IF NOT EXISTS maven_ensayo.parcial (id int);
CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS storage;
CREATE SCHEMA IF NOT EXISTS realtime;
CREATE TABLE IF NOT EXISTS auth.users (
  id uuid primary key, email text, raw_user_meta_data jsonb, raw_app_meta_data jsonb,
  banned_until timestamptz, created_at timestamptz, updated_at timestamptz, last_sign_in_at timestamptz,
  email_confirmed_at timestamptz, deleted_at timestamptz, phone text, role text, is_anonymous boolean
);
CREATE TABLE IF NOT EXISTS auth.sessions (id uuid primary key, user_id uuid, refreshed_at timestamptz, updated_at timestamptz);
CREATE TABLE IF NOT EXISTS auth.refresh_tokens (id bigint primary key, user_id text);
CREATE TABLE IF NOT EXISTS storage.buckets (
  id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
);
CREATE TABLE IF NOT EXISTS storage.objects (
  id uuid primary key, bucket_id text, name text, owner uuid, owner_id text, metadata jsonb,
  created_at timestamptz, updated_at timestamptz
);
CREATE TABLE IF NOT EXISTS realtime.messages (id bigint primary key, extension text, topic text);

-- Las imágenes antiguas ya definen algunas de estas tablas, pero no todas las
-- columnas que exigen las políticas. No cambiar tipos ni datos existentes.
ALTER TABLE auth.users
  ADD COLUMN IF NOT EXISTS id uuid,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS raw_user_meta_data jsonb,
  ADD COLUMN IF NOT EXISTS raw_app_meta_data jsonb,
  ADD COLUMN IF NOT EXISTS banned_until timestamptz,
  ADD COLUMN IF NOT EXISTS created_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_sign_in_at timestamptz,
  ADD COLUMN IF NOT EXISTS email_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS role text,
  ADD COLUMN IF NOT EXISTS is_anonymous boolean;
ALTER TABLE auth.sessions
  ADD COLUMN IF NOT EXISTS id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid,
  ADD COLUMN IF NOT EXISTS refreshed_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz;
ALTER TABLE auth.refresh_tokens
  ADD COLUMN IF NOT EXISTS id bigint,
  ADD COLUMN IF NOT EXISTS user_id text;
ALTER TABLE storage.buckets
  ADD COLUMN IF NOT EXISTS id text,
  ADD COLUMN IF NOT EXISTS name text,
  ADD COLUMN IF NOT EXISTS public boolean,
  ADD COLUMN IF NOT EXISTS file_size_limit bigint,
  ADD COLUMN IF NOT EXISTS allowed_mime_types text[];
ALTER TABLE storage.objects
  ADD COLUMN IF NOT EXISTS id uuid,
  ADD COLUMN IF NOT EXISTS bucket_id text,
  ADD COLUMN IF NOT EXISTS name text,
  ADD COLUMN IF NOT EXISTS owner uuid,
  ADD COLUMN IF NOT EXISTS owner_id text,
  ADD COLUMN IF NOT EXISTS metadata jsonb,
  ADD COLUMN IF NOT EXISTS created_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz;
ALTER TABLE realtime.messages
  ADD COLUMN IF NOT EXISTS id bigint,
  ADD COLUMN IF NOT EXISTS extension text,
  ADD COLUMN IF NOT EXISTS topic text;
