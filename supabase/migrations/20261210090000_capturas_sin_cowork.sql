-- PANTALLAZOS SIN COWORK, COMO HUBSTAFF (Alvaro, 09/12/2026).
--
-- Hasta hoy Argos solo tomaba pantallazos dentro de una sala de Cowork (de la
-- pantalla compartida). Quien trabaja fuera de Cowork no dejaba ninguno.
-- Decidido por botón:
--   · Es una opción de la Posición en Roles y accesos: «Pantallazos sueltos».
--     Quien la tiene trabaja con la app de Maven para computador: la app toma
--     un pantallazo en un momento al azar cada 1, 3, 5 o 10 minutos del turno
--     (como Hubstaff; cada cuánto lo elige CADA EMPRESA, Alvaro 14/12/2026) y Argos lo muestra igual que los de Cowork.
--   · Si entra por el navegador, Maven le pide instalar la app.
--   · En Kash queda APAGADA para todas las Posiciones (el dueño la prende).
--
-- No cambia nada de Cowork ni de Argos en vivo: los pantallazos nuevos llevan
-- origen 'escritorio' y el vigía no los usa para «Sin señal» ni «No comparte
-- pantalla» (esas dos son de Cowork, donde llega uno por minuto).

-- ─── 1. La opción de la Posición ──────────────────────────────────────────────
alter table public.posiciones_borrador
  add column if not exists capturas_sueltas boolean not null default false;
comment on column public.posiciones_borrador.capturas_sueltas is
  'Pantallazos sueltos (estilo Hubstaff): la app de computador toma uno al azar cada tantos minutos del turno (monitor_config.capturas_sueltas_min), sin Cowork. Apagado por defecto.';

-- Cada cuánto: lo elige cada empresa en Argos → Ajustes. Nace en 10 (Hubstaff);
-- Kash eligió 1 minuto (se pone al aplicar en Kash, no aquí: esto corre en todas
-- las casas). Dentro de Cowork no cambia nada.
alter table public.monitor_config
  add column if not exists capturas_sueltas_min integer not null default 10;
do $mig$
begin
  if not exists (select 1 from pg_constraint where conname = 'monitor_config_capturas_sueltas_min_valido') then
    alter table public.monitor_config
      add constraint monitor_config_capturas_sueltas_min_valido check (capturas_sueltas_min in (1, 3, 5, 10));
  end if;
end
$mig$;
comment on column public.monitor_config.capturas_sueltas_min is
  'Pantallazos sin Cowork: uno al azar cada N minutos (1, 3, 5 o 10). Lo elige la empresa.';

-- ─── 2. De dónde salió cada pantallazo ────────────────────────────────────────
alter table public.monitor_capturas
  add column if not exists origen text not null default 'cowork';
do $mig$
begin
  if not exists (select 1 from pg_constraint where conname = 'monitor_capturas_origen_valido') then
    alter table public.monitor_capturas
      add constraint monitor_capturas_origen_valido check (origen in ('cowork', 'escritorio')) not valid;
    -- «not valid» + validar aparte: no se traba la tabla (737 mil filas) mientras se revisa.
    alter table public.monitor_capturas validate constraint monitor_capturas_origen_valido;
  end if;
end
$mig$;
comment on column public.monitor_capturas.origen is
  '''cowork'' = de la pantalla compartida en la sala; ''escritorio'' = pantallazo suelto de la app (Posición con «Pantallazos sueltos»).';

-- ─── 3. ¿A esta persona se le toman pantallazos sueltos? ──────────────────────
-- Basta con que UNA de sus Posiciones activas lo tenga prendido.
create or replace function public.capturas_sueltas_de(_uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select _uid is not null and exists (
    select 1 from public.posiciones_borrador_personas pp
      join public.posiciones_borrador pb on pb.id = pp.posicion_id and pb.activa
     where pp.user_id = _uid and pb.capturas_sueltas);
$$;
revoke all on function public.capturas_sueltas_de(uuid) from public, anon, authenticated;

-- Lo que pregunta la página de la persona (cada pestaña, una vez).
create or replace function public.mis_capturas_sueltas()
returns boolean language sql stable security definer set search_path = public as $$
  select public.capturas_sueltas_de((select auth.uid()));
$$;
revoke all on function public.mis_capturas_sueltas() from public, anon;
grant execute on function public.mis_capturas_sueltas() to authenticated;

-- ─── 4. Roles y accesos: ver y cambiar la opción por Posición ─────────────────
-- Mismo permiso que «Debe estar en Cowork» y «Solo navegador».
create or replace function public.posiciones_capturas_sueltas()
returns table (id uuid, capturas_sueltas boolean)
language sql stable security definer set search_path = public as $$
  select pb.id, pb.capturas_sueltas
    from public.posiciones_borrador pb
   where pb.activa
     and (public.es_dueno((select auth.uid())) or public.tiene_funcion((select auth.uid()), 'N:camara_pantalla.decidir'));
$$;
revoke all on function public.posiciones_capturas_sueltas() from public, anon;
grant execute on function public.posiciones_capturas_sueltas() to authenticated;

create or replace function public.posicion_capturas_sueltas_guardar(_posicion uuid, _valor boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.puede_cambiar_exigencias((select auth.uid()), _posicion) then
    raise exception 'No puedes cambiar este puesto' using errcode = '42501';
  end if;
  update public.posiciones_borrador
     set capturas_sueltas = coalesce(_valor, false), updated_at = now()
   where id = _posicion;
end $$;
revoke all on function public.posicion_capturas_sueltas_guardar(uuid, boolean) from public, anon;
grant execute on function public.posicion_capturas_sueltas_guardar(uuid, boolean) to authenticated;
