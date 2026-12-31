-- Vigía de cobertura. La señal de la sala y la recepción de imágenes son
-- independientes. Una interrupción crea solo un aviso técnico en el tablero.
-- Se usa la sesión activa para evitar atribuir una marca olvidada al empleado.
create or replace function public.argos_cobertura_pendiente()
returns table(empresa uuid, persona uuid, desde timestamptz)
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
  with conectados as materialized (
    select distinct on (s.user_id) cfg.empresa_por_turno empresa, s.user_id persona,
      greatest(s.started_at,mk.inicio,t.inicio) inicio
    from public.monitor_config cfg
    join public.cowork_sessions w on w.tenant_id=cfg.empresa_por_turno and w.status='active'
    join public.cowork_tiempo_segmentos s on s.session_id=w.id and s.ended_at is null
      and s.estado='activo' and s.last_seen_at between now()-interval '2 minutes' and now()+interval '5 seconds'
    join public.tenant_members m on m.tenant_id=w.tenant_id and m.user_id=s.user_id
    join public.profiles p on p.id=m.user_id and p.deleted_at is null
    join public.horario_confirmado h on h.user_id=m.user_id
    join public.turno_terminos tt on tt.user_id=m.user_id and tt.version>=public.turno_terminos_version()
    join public.turno_marcas mk on mk.user_id=m.user_id and mk.fin is null and mk.inicio<=now()
    join public.cowork_sala_fija f on f.user_id=m.user_id and f.session_id=w.id
    join public.cowork_rooms r on r.id=f.room_id and r.session_id=w.id
    join public.cowork_memberships cm on cm.session_id=w.id and cm.user_id=m.user_id
    join public.posiciones_borrador_personas pp on pp.user_id=m.user_id
    join public.posiciones_borrador b on b.id=pp.posicion_id and b.tenant_id=m.tenant_id
      and b.activa and b.nombre in ('Chatter','Chatter Supervisor')
    cross join lateral public.turno_en_curso(m.user_id,now()) t
    where cfg.id=1 and cfg.activo_por_turno and cfg.avisar_captura and public.exige_pantalla(m.user_id)
      and not exists(select from public.personas_borrador_marcas x where x.user_id=m.user_id and x.deshabilitada)
      and not exists(select from public.turno_pausas x where x.user_id=m.user_id
        and (x.fin is null or x.fin>now()-interval '10 minutes'))
      and not exists(select from public.cowork_breaks x where x.user_id=m.user_id
        and (x.ended_at is null or x.ended_at>now()-interval '10 minutes'))
      and not exists(select from public.llamada_maven_latido x where x.user_id=m.user_id
        and x.last_seen_at>now()-interval '2 minutes')
    order by s.user_id,s.last_seen_at desc,mk.inicio desc
  ), estado as (
    select c.empresa,c.persona,greatest(c.inicio,(
      select max(mc.created_at) from public.monitor_capturas mc
      where mc.user_id=c.persona and mc.tipo='pantalla' and mc.created_at>=c.inicio
    )) desde from conectados c
  )
  select e.empresa,e.persona,e.desde from estado e where e.desde<=now()-interval '10 minutes'
$$;
revoke all on function public.argos_cobertura_pendiente() from public,anon,authenticated,service_role;

create or replace function public.argos_vigia_turnos()
returns int language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare n int;
begin
  if not pg_try_advisory_xact_lock(hashtext('maven.argos.vigia'),1) then return 0; end if;
  with avisos as materialized (select * from public.argos_cobertura_pendiente()),
  resueltas as (
    update public.argos_alertas a set cerrada_at=now(),actualizada_at=now()
    where a.tipo='sin_senal' and a.cerrada_at is null and a.detalle like 'Cowork · Sin capturas%'
      and not exists(select from avisos v where v.persona=a.user_id and v.empresa=a.tenant_id)
  )
  insert into public.argos_alertas(tenant_id,user_id,tipo,gravedad,detalle,abierta_at)
  select empresa,persona,'sin_senal',1,
    'Cowork · Sin capturas recientes. Comprobar conexión y pantalla compartida.',desde from avisos
  on conflict(user_id,tipo) where cerrada_at is null do nothing;
  get diagnostics n=row_count;
  return n;
end $$;
revoke all on function public.argos_vigia_turnos() from public,anon,authenticated,service_role;

do $instalar$ begin
  if exists(select from public.monitor_config where id=1 and empresa_por_turno is not null and activo_por_turno) then
    perform cron.schedule('argos-cobertura-por-turno','*/2 * * * *','select public.argos_vigia_turnos()');
  end if;
end $instalar$;
