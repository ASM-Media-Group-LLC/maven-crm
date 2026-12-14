-- EL CORREO DEL DRIVE ES UN RESUMEN AL DÍA (Alvaro, 08/12/2026).
--
-- Antes salía un correo por cada subida («Nuevo contenido en «X» — 1 archivo»):
-- 1.090 de los 1.733 correos de su bandeja. Ahora drive-aporte-nas ya no manda
-- ese correo al aterrizar el archivo (la campana sí sigue al momento) y un cron
-- le pide UN resumen al día con todo lo que llegó, por carpeta.
--
-- correo_resumen_at: cuándo salió ese archivo en un resumen (null = pendiente).
alter table public.drive_aportes add column if not exists correo_resumen_at timestamptz;
comment on column public.drive_aportes.correo_resumen_at is
  'Cuándo salió este archivo en el correo «Resumen del Drive de hoy». null = todavía no.';

-- Lo que ya se avisó con el correo de antes no vuelve a salir.
update public.drive_aportes set correo_resumen_at = now()
 where correo_resumen_at is null and avisado;

create index if not exists drive_aportes_resumen_idx
  on public.drive_aportes (en_nas) where correo_resumen_at is null;

-- Todos los días a las 6:00 p. m. de Bogotá (23:00 UTC).
select cron.schedule(
  'drive-resumen-diario',
  '0 23 * * *',
  $$
  select net.http_post(
    url := 'https://lsagslbkliprespbyhts.supabase.co/functions/v1/drive-aporte-nas',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxzYWdzbGJrbGlwcmVzcGJ5aHRzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjUyODYzMjYsImV4cCI6MjA4MDg2MjMyNn0.4xDi5w0nKAE54OzVzR56XHMzXswQ8leXqzV-H21XrGw',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxzYWdzbGJrbGlwcmVzcGJ5aHRzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjUyODYzMjYsImV4cCI6MjA4MDg2MjMyNn0.4xDi5w0nKAE54OzVzR56XHMzXswQ8leXqzV-H21XrGw',
      'X-Cron-Token', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_internal_token')),
    body := '{"resumen": true}'::jsonb,
    timeout_milliseconds := 55000
  );
  $$
);
