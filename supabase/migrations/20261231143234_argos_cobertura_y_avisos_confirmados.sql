-- Una entrada olvidada no autoriza otro turno. Conservar la tolerancia de la empresa.
-- Sin cerrar marcas de nómina ni alterar permisos, capturas o episodios anteriores.
create or replace function public.argos_mi_turno()
returns boolean language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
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
      and exists(select 1 from public.turno_en_curso(m.user_id,now()) actual
        where mk.inicio>=actual.inicio-make_interval(mins=>public.minutos_antes_de(m.user_id)))
      and not exists(select from public.personas_borrador_marcas x where x.user_id=m.user_id and x.deshabilitada)
      and exists(select from public.profiles p where p.id=m.user_id and p.deleted_at is null)
      and not exists(select from public.llamada_maven_latido x where x.user_id=m.user_id
        and x.last_seen_at>now()-interval '2 minutes')
      and not exists(select 1 from public.turno_pausas p where p.user_id=m.user_id and p.fin is null)
      and not exists(select 1 from public.cowork_breaks p where p.user_id=m.user_id and p.ended_at is null)
  );
$$;
revoke all on function public.argos_mi_turno() from public, anon;
grant execute on function public.argos_mi_turno() to authenticated;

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
      and mk.inicio>=t.inicio-make_interval(mins=>public.minutos_antes_de(m.user_id))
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

create or replace function public.argos_evidencias_turno()
returns table(persona uuid, turno timestamptz, evidencia uuid, ruta text, momento timestamptz)
language plpgsql stable security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  foto record;
  conocidas text[];
begin
  for foto in
    with senales as materialized (
      select m.id,m.user_id,m.created_at,m.path,m.huella,c.argos_umbral_huella limite
      from public.monitor_capturas m cross join public.monitor_config c
      where c.id=1 and c.activo_por_turno and c.avisar_captura
        and m.created_at between now()-interval '36 hours' and now()
        and m.tipo='pantalla' and m.analizado and m.fuera_de_lugar and m.perdonado is not true
        and m.juzgada_por in ('argos','argos_azar') and m.huella ~ '^[0-9a-f]{64}$'
        and split_part(m.path,'/',1)=m.user_id::text and not public.es_dueno(m.user_id)
        and exists(select from public.profiles p where p.id=m.user_id and p.deleted_at is null)
        and exists(select from public.horario_confirmado h where h.user_id=m.user_id)
        and exists(select from public.turno_terminos tt where tt.user_id=m.user_id and tt.version>=public.turno_terminos_version())
        and exists(select from public.tenant_members tm where tm.user_id=m.user_id and tm.tenant_id=c.empresa_por_turno)
        and exists(select from public.posiciones_borrador_personas pp
          join public.posiciones_borrador b on b.id=pp.posicion_id and b.tenant_id=c.empresa_por_turno
          where pp.user_id=m.user_id and b.activa and b.nombre in ('Chatter','Chatter Supervisor'))
        and exists(select from public.cowork_sala_fija sf
          join public.cowork_sessions s on s.id=sf.session_id and s.tenant_id=c.empresa_por_turno
          join public.cowork_rooms r on r.id=sf.room_id and r.session_id=s.id
          join public.cowork_memberships cm on cm.session_id=s.id and cm.user_id=sf.user_id
          where sf.user_id=m.user_id)
        and not exists(select from public.personas_borrador_marcas x where x.user_id=m.user_id and x.deshabilitada)
        and not exists(select from public.turno_pausas x where x.user_id=m.user_id and x.inicio<=m.created_at
          and (x.fin is null or m.created_at<x.fin))
        and not exists(select from public.cowork_breaks x where x.user_id=m.user_id and x.started_at<=m.created_at
          and (x.ended_at is null or m.created_at<x.ended_at))
    )
    select s.*,t.inicio from senales s cross join lateral public.turno_en_curso(s.user_id,s.created_at) t
    where exists(select from public.turno_marcas mk where mk.user_id=s.user_id and mk.inicio<=s.created_at
      and mk.inicio>=t.inicio-make_interval(mins=>public.minutos_antes_de(s.user_id))
      and (mk.fin is null or s.created_at<mk.fin))
    order by s.user_id,t.inicio,s.created_at,s.id
  loop
    if persona is distinct from foto.user_id or turno is distinct from foto.inicio then
      conocidas:='{}';
      persona:=foto.user_id;
      turno:=foto.inicio;
    end if;
    if exists(select from unnest(conocidas) h where
        bit_count(('x'||foto.huella)::bit(256) # ('x'||h)::bit(256))<=coalesce(foto.limite,24)) then
      continue;
    end if;
    conocidas:=array_append(conocidas,foto.huella);
    evidencia:=foto.id;
    ruta:=foto.path;
    momento:=foto.created_at;
    return next;
  end loop;
end $$;
revoke all on function public.argos_evidencias_turno() from public,anon,authenticated,service_role;

-- Clientes anteriores también deben respetar turno, posición, pausas y llamadas.
-- El cierre de un episodio sigue permitido. No se altera el historial.
create or replace function public.argos_filtrar_llamado()
returns trigger language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
begin
  if auth.uid() is null or new.user_id<>auth.uid() or not public.argos_usa_turnos() then return new; end if;
  if not public.argos_mi_turno() then return null; end if;
  return new;
end $$;
revoke all on function public.argos_filtrar_llamado() from public,anon,authenticated,service_role;
create or replace trigger argos_llamado_en_turno before insert or update of frases on public.argos_nudges
  for each row execute function public.argos_filtrar_llamado();

create or replace function public.argos_reportarme(_tipo text)
returns boolean language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  yo uuid := auth.uid();
  episodio_abierto public.argos_nudges%rowtype;
  empresa uuid;
  motivo text;
begin
  if yo is null or _tipo is null or _tipo not in ('camara_apagada','fuera_cuadro','sin_pantalla')
      or public.es_admin_o_dueno(yo) then return false; end if;
  select n.* into episodio_abierto from public.argos_nudges n
    where n.user_id=yo and n.tipo=_tipo and n.cerrado_at is null for update;
  if not found or cardinality(episodio_abierto.frases)<2 or episodio_abierto.escalado_at is not null
    or exists(select from public.argos_reportes r where r.user_id=yo and r.tipo=_tipo
      and r.created_at>=episodio_abierto.avisado_at) then return false; end if;
  select public.current_tenant_id() into empresa;
  if empresa is null or not exists(select from public.tenant_members m where m.user_id=yo and m.tenant_id=empresa)
     or (public.argos_usa_turnos() and
       (not public.argos_mi_turno() or not exists(select from public.monitor_config c
          where c.id=1 and c.empresa_por_turno=empresa)))
     or (_tipo<>'sin_pantalla' and not public.exige_camara(yo))
     or (_tipo='sin_pantalla' and not public.exige_pantalla(yo))
     or exists(select from public.llamada_maven_latido x where x.user_id=yo and x.last_seen_at>now()-interval '2 minutes')
     or exists(select from public.personas_borrador_marcas x where x.user_id=yo and x.deshabilitada)
     then return false; end if;

  insert into public.argos_solicitud_reporte(episodio,persona,tipo)
  values(episodio_abierto.id::text,yo,_tipo) on conflict (episodio) do nothing;
  if cardinality(episodio_abierto.frases)<3 then return false; end if;
  -- El bloqueo de la fila del episodio serializa solicitudes y reintentos.
  if not exists(select from public.argos_solicitud_reporte where episodio=episodio_abierto.id::text
      and persona=yo and tipo=_tipo and enviado_at is null) then return false; end if;

  motivo:=case _tipo when 'camara_apagada' then 'Cámara apagada'
    when 'fuera_cuadro' then 'Revisar encuadre o iluminación' else 'Pantalla sin compartir' end;
  insert into public.notifications
    (user_id,type,title,message,reference_id,reference_type,module_origin,priority,status,visibility_scope,deep_link_url)
  select distinct d.user_id,'argos_reporte',
    format('%s · %s',coalesce(nullif(trim(p.full_name),''),'Cowork'),motivo),
    'Se registraron tres avisos en el mismo episodio. Revisa el contexto.',
    yo,'profile','HR','high','new','personal',format('/hr/en-vivo/%s',yo)
  from public.destinatarios_de_aviso(yo) d
    join public.tenant_members m on m.user_id=d.user_id and m.tenant_id=empresa
    join public.profiles p on p.id=yo
    join public.profiles receptor on receptor.id=d.user_id and receptor.deleted_at is null
  where d.user_id<>yo and not exists(select from public.personas_borrador_marcas x
    where x.user_id=d.user_id and x.deshabilitada);
  -- Sin destinatarios no hay entrega. Sigue pendiente hasta el siguiente intento.
  if not found then return false; end if;
  update public.argos_solicitud_reporte set enviado_at=clock_timestamp()
    where episodio=episodio_abierto.id::text and persona=yo and tipo=_tipo and enviado_at is null;
  insert into public.argos_reportes(user_id,tipo) values(yo,_tipo);
  update public.argos_nudges set escalado_at=clock_timestamp() where id=episodio_abierto.id;
  return true;
end $$;
revoke all on function public.argos_reportarme(text) from public,anon;
grant execute on function public.argos_reportarme(text) to authenticated;
