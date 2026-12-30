DO $guard$
BEGIN
  IF inet_client_addr() IS NOT NULL OR current_database() <> 'postgres'
     OR current_setting('server_version_num')::int / 10000 <> 17
     OR EXISTS (SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r','p','m','v'))
     OR to_regnamespace('maven_ensayo') IS NOT NULL
     OR EXISTS (SELECT FROM pg_extension WHERE extname = 'postgres_fdw') THEN
    RAISE EXCEPTION 'Se requiere una base Supabase 17 local, desechable y vacía';
  END IF;
  IF to_regclass('cron.job') IS NOT NULL THEN
    IF EXISTS (SELECT FROM cron.job) THEN RAISE EXCEPTION 'Hay tareas existentes'; END IF;
  END IF;
  IF to_regclass('auth.users') IS NOT NULL THEN
    IF EXISTS (SELECT FROM auth.users) THEN RAISE EXCEPTION 'Hay cuentas existentes'; END IF;
  END IF;
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    IF EXISTS (SELECT FROM storage.buckets) THEN RAISE EXCEPTION 'Hay archivos existentes'; END IF;
  END IF;
END
$guard$;
CREATE SCHEMA maven_ensayo;
CREATE TABLE maven_ensayo.job(jobid bigint, jobname text, command text, active boolean);
CREATE FUNCTION maven_ensayo.schedule(text,text,text) RETURNS bigint LANGUAGE sql AS $$ SELECT 0::bigint $$;
CREATE FUNCTION maven_ensayo.unschedule(text) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION maven_ensayo.unschedule(bigint) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION maven_ensayo.http_post(url text, body jsonb DEFAULT '{}', params jsonb DEFAULT '{}',
  headers jsonb DEFAULT '{}', timeout_milliseconds int DEFAULT 5000) RETURNS bigint LANGUAGE plpgsql
  AS $$ BEGIN RAISE EXCEPTION 'Conexión bloqueada en ensayo'; END $$;
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE SCHEMA IF NOT EXISTS vault;
DO $pub$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    EXECUTE 'CREATE PUBLICATION supabase_realtime';
  END IF;
END
$pub$;

-- Las imágenes de PostgreSQL sin GoTrue pueden no tener auth.jwt().
-- Nunca se reemplaza una función existente. Los suplentes no representan
-- personas, no devuelven permisos y no se conceden a la aplicación.
CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS storage;
CREATE SCHEMA IF NOT EXISTS realtime;
DO $stubs$
BEGIN
  IF to_regprocedure('auth.uid()') IS NULL THEN
    EXECUTE 'CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS ''SELECT NULL::uuid''';
    EXECUTE 'REVOKE ALL ON FUNCTION auth.uid() FROM PUBLIC, anon, authenticated, service_role';
    CREATE TABLE IF NOT EXISTS maven_ensayo.parcial (id int);
  END IF;
  IF to_regprocedure('auth.role()') IS NULL THEN
    EXECUTE 'CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS ''SELECT NULL::text''';
    EXECUTE 'REVOKE ALL ON FUNCTION auth.role() FROM PUBLIC, anon, authenticated, service_role';
    CREATE TABLE IF NOT EXISTS maven_ensayo.parcial (id int);
  END IF;
  IF to_regprocedure('auth.jwt()') IS NULL THEN
    EXECUTE 'CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS ''SELECT NULL::jsonb''';
    EXECUTE 'REVOKE ALL ON FUNCTION auth.jwt() FROM PUBLIC, anon, authenticated, service_role';
    CREATE TABLE IF NOT EXISTS maven_ensayo.parcial (id int);
  END IF;
  IF to_regprocedure('realtime.topic()') IS NULL THEN
    EXECUTE 'CREATE FUNCTION realtime.topic() RETURNS text LANGUAGE sql AS ''SELECT NULL::text''';
    EXECUTE 'REVOKE ALL ON FUNCTION realtime.topic() FROM PUBLIC, anon, authenticated, service_role';
    CREATE TABLE IF NOT EXISTS maven_ensayo.parcial (id int);
  END IF;
  IF to_regprocedure('storage.foldername(text)') IS NULL THEN
    EXECUTE 'CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql AS ''SELECT NULL::text[]''';
    EXECUTE 'REVOKE ALL ON FUNCTION storage.foldername(text) FROM PUBLIC, anon, authenticated, service_role';
    CREATE TABLE IF NOT EXISTS maven_ensayo.parcial (id int);
  END IF;
END
$stubs$;
