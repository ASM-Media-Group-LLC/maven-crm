-- REEMPLAZO PARA EL EDIFICIO (maven-agencias) de 20261209060000_drive_resumen_diario.sql.
-- La original programa un reloj que llama a la función drive-aporte-nas con la
-- dirección y la llave pública de Kash escritas. En el edificio va solo la parte de
-- la base (columna e índice). El reloj NO se crea: el NAS es de Kash y conectarlo al
-- edificio es decisión de Alvaro (igual que los otros relojes del NAS, que nacen
-- apagados en 20261119230000_edificio_crons.sql). Cuando se conecte, se programa con
-- public.edificio_llamar('drive-aporte-nas', '{"resumen": true}').
alter table public.drive_aportes add column if not exists correo_resumen_at timestamptz;
comment on column public.drive_aportes.correo_resumen_at is
  'Cuándo salió este archivo en el correo «Resumen del Drive de hoy». null = todavía no.';

-- Lo que ya se avisó con el correo de antes no vuelve a salir.
update public.drive_aportes set correo_resumen_at = now()
 where correo_resumen_at is null and avisado;

create index if not exists drive_aportes_resumen_idx
  on public.drive_aportes (en_nas) where correo_resumen_at is null;
