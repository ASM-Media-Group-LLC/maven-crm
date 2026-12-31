-- El máximo ordinario sigue en monitor_config. No activar una ampliación
-- al migrar. Se autoriza por empresa, con cierre explícito o caducidad.
create table if not exists public.argos_ampliacion_pantallas (
  empresa uuid primary key,
  inicio timestamptz not null default statement_timestamp(),
  hasta timestamptz not null,
  cierre timestamptz,
  check (isfinite(inicio) and hasta>inicio and hasta<=inicio+interval '24 hours')
);
alter table public.argos_ampliacion_pantallas enable row level security;
revoke all on public.argos_ampliacion_pantallas from public,anon,authenticated,service_role;

create or replace function public.argos_tope_vigente()
returns numeric language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
  select case when c.argos_tope_dia_usd=2 and a.empresa is not null then 4.00
    else c.argos_tope_dia_usd end
  from public.monitor_config c left join public.argos_ampliacion_pantallas a
    on a.empresa=c.empresa_por_turno and a.inicio<=statement_timestamp()
    and a.hasta>statement_timestamp() and a.cierre is null
  where c.id=1 and c.activo_por_turno and c.avisar_captura and c.argos_tope_dia_usd>0
    and c.argos_tope_dia_usd<=2 and c.argos_aviso_dia_usd>0 and c.argos_aviso_dia_usd<=1
$$;
revoke all on function public.argos_tope_vigente() from public,anon,authenticated;
grant execute on function public.argos_tope_vigente() to service_role;

-- Se llama antes de cada petición de IA, también antes de un reintento.
-- El bloqueo evita que dos rondas que leyeron el mismo gasto lo usen dos veces.
create or replace function public.argos_reservar_revision(_captura uuid, _nivel text, _gastado numeric)
returns text language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  instante timestamptz := statement_timestamp();
  hoy date := (instante at time zone 'America/Bogota')::date;
  tope numeric;
  precio numeric;
  anterior numeric;
begin
  if _gastado is null or _gastado<0 or _nivel is null or _nivel not in ('rapida','detallada') then return 'config'; end if;
  select public.argos_tope_vigente(),case when _nivel='rapida' then coalesce(c.argos_precio_chica_usd,0.0003)
      else coalesce((select precio_unitario_usd from public.costos_servicios where id='google_ia'),0.0022) end
    into tope,precio from public.monitor_config c where c.id=1 and c.activo_por_turno and c.empresa_por_turno is not null
      and c.avisar_captura and c.argos_tope_dia_usd>0 and c.argos_tope_dia_usd<=2;
  if tope is null or precio is null or precio<=0 then return 'config'; end if;
  if not exists(select 1 from public.monitor_capturas m where m.id=_captura and m.tipo='pantalla'
    and m.veredicto is null and m.created_at >= greatest(hoy::timestamp at time zone 'America/Bogota',instante-interval '7 minutes')
    and m.created_at<=instante+interval '5 seconds' and m.created_at<((hoy+1)::timestamp at time zone 'America/Bogota'))
    then return 'fuera'; end if;
  insert into public.argos_cupo_diario(dia,reservado) values(hoy,_gastado) on conflict(dia) do nothing;
  select greatest(reservado,_gastado) into strict anterior from public.argos_cupo_diario where dia=hoy for update;
  if anterior+precio>tope then return 'tope'; end if;
  if anterior+precio>public.argos_cupo_hasta(tope,instante) then return 'franja'; end if;
  update public.argos_cupo_diario set reservado=anterior+precio where dia=hoy;
  return 'ok';
end $$;
revoke all on function public.argos_reservar_revision(uuid,text,numeric) from public,anon,authenticated;
grant execute on function public.argos_reservar_revision(uuid,text,numeric) to service_role;

-- No reiniciar el gasto al ampliar ni al cerrar. Todas las rondas comparten
-- el mismo contador y los reintentos vuelven a reservar en el servidor.
