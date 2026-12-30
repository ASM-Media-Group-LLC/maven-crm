-- NULL conserva el modo de las demás instalaciones. En el modo por turno los
-- clientes anteriores deben ver "apagado" hasta que se actualicen.
alter table public.monitor_config add column if not exists empresa_por_turno uuid,
  add column if not exists activo_por_turno boolean not null default false;
alter table public.monitor_config add constraint argos_modo_exclusivo check (
  (empresa_por_turno is null and not activo_por_turno)
  or (empresa_por_turno is not null and activo is false and vigilancia_app is false
    and (not activo_por_turno or (avisar_captura is true and argos_aviso_dia_usd is not null
      and argos_tope_dia_usd is not null and argos_aviso_dia_usd > 0 and argos_aviso_dia_usd <= 1
      and argos_tope_dia_usd between argos_aviso_dia_usd and 2))));

-- La identidad sale de la sesión. Nunca admitir un id enviado por el cliente.
create or replace function public.argos_mi_turno()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.monitor_config cfg
    join public.tenant_members m on m.tenant_id=cfg.empresa_por_turno and m.user_id=auth.uid()
    join public.horario_confirmado h on h.user_id=m.user_id
    join public.turno_marcas mk on mk.user_id=m.user_id and mk.fin is null and mk.inicio<=now()
    join public.turno_terminos t on t.user_id=m.user_id and t.version>=public.turno_terminos_version()
    join public.posiciones_borrador_personas pp on pp.user_id=m.user_id
    join public.posiciones_borrador b on b.id=pp.posicion_id and b.tenant_id=m.tenant_id
      and b.activa and b.nombre in ('Chatter','Chatter Supervisor')
    join public.cowork_sala_fija f on f.user_id=m.user_id
    join public.cowork_sessions s on s.id=f.session_id and s.tenant_id=m.tenant_id and s.status='active'
    join public.cowork_rooms r on r.id=f.room_id and r.session_id=s.id
    join public.cowork_memberships cm on cm.session_id=s.id and cm.user_id=m.user_id
    where cfg.id=1 and cfg.activo_por_turno and cfg.avisar_captura and public.exige_pantalla(m.user_id)
      and exists(select 1 from public.turno_en_curso(m.user_id,now()))
      and not exists(select 1 from public.turno_pausas p where p.user_id=m.user_id and p.fin is null)
      and not exists(select 1 from public.cowork_breaks p where p.user_id=m.user_id and p.ended_at is null)
  );
$$;
revoke all on function public.argos_mi_turno() from public, anon;
grant execute on function public.argos_mi_turno() to authenticated;

create or replace function public.argos_usa_turnos()
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select exists(select 1 from public.monitor_config where id=1 and empresa_por_turno is not null);
$$;
revoke all on function public.argos_usa_turnos() from public, anon;
grant execute on function public.argos_usa_turnos() to authenticated;

-- Se suman a las políticas actuales, incluidas la propiedad y la carpeta.
create policy argos_turno_objetos on storage.objects as restrictive for insert to authenticated
  with check (bucket_id not in ('monitor-capturas','argos-clips') or not (select public.argos_usa_turnos())
    or (bucket_id='monitor-capturas' and split_part(name,'/',3)='pantalla' and (select public.argos_mi_turno())));
create policy argos_turno_capturas on public.monitor_capturas as restrictive for insert to authenticated
  with check (not (select public.argos_usa_turnos()) or
    (tipo='pantalla' and user_id=(select auth.uid()) and split_part(path,'/',1)=user_id::text
     and split_part(path,'/',3)='pantalla' and nas_path is null and en_nas is false
     and created_at between now()-interval '2 minutes' and now()+interval '5 seconds'
     and (select public.argos_mi_turno())));
