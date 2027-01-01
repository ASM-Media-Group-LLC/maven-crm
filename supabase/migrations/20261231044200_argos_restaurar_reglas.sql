-- Recuperación del perfil de KASH con los valores históricos del 2 de noviembre
-- y el enrutamiento del 9 de diciembre. Nunca importar la identidad anterior.
do $datos$
declare empresa uuid;
begin
  select t.id into empresa from public.monitor_config c
    join public.tenants t on t.id=c.empresa_por_turno
    where c.id=1 and c.activo_por_turno and lower(trim(t.name)) in ('kash','kash agency');
  if empresa is null then return; end if;
insert into public.argos_contexto (tenant_id, descripcion, es_trabajo, fuera_de_lugar, aviso_solo_jefes_en_turno)
select
  empresa,
  'Kash Agency: agencia que gestiona creadoras de contenido para adultos (tipo OnlyFans). El equipo (chatters, closers, coordinadores) conversa con fans en nombre de las creadoras, vende contenido, administra la bóveda de contenido y usa el CRM Maven.',
  'El CRM Maven y Cowork; las plataformas de creadoras (OnlyFans, Fansly u otras) con la cuenta de la agencia o de la creadora; la bóveda de contenido (Media Vault / Vault), aunque muestre material explícito; WhatsApp o Telegram de trabajo; el contador de tiempo; correo; planillas; documentos; llamadas de trabajo.',
  'Redes sociales personales (Instagram, TikTok, Facebook, X propios); YouTube u otro streaming de ocio; juegos; series o películas; compras personales; sitios de contenido adulto de OCIO que no son la plataforma de trabajo ni la bóveda; chatear con fans o creadoras desde cuentas personales; descargar o guardar contenido de las creadoras fuera de la bóveda; el escritorio o la pantalla de inicio sin actividad; la pantalla apagada o bloqueada.',
  exists(select from public.equipos_a_cargo e join public.tenant_members m on m.user_id=e.user_id
    where m.tenant_id=empresa)
on conflict (tenant_id) do nothing;

insert into public.argos_situaciones (tipo, umbral_min, mensaje, orden) values
  ('sin_pantalla',   10, '{nombre}, comparte tu pantalla, por favor. Argos no puede ver en qué trabajas.', 1),
  ('camara_apagada',  5, '{nombre}, enciende tu cámara. Recuerda que debe estar prendida mientras trabajas.', 2),
  ('fuera_de_lugar',  1, '{nombre}, vuelve a tu trabajo. Argos detectó que no estás en una herramienta de la agencia.', 3),
  ('se_fue',          5, '{nombre}, te necesitamos frente a la cámara, atendiendo.', 4)
on conflict (tipo) do nothing;
insert into public.argos_voz (id) values (1) on conflict (id) do nothing;
end $datos$;

-- El cliente puede registrar el tercer llamado antes o después de solicitar
-- el aviso. Serializar ambas rutas sobre la misma fila de episodio.
create table if not exists public.argos_solicitud_reporte (
  episodio text primary key,
  persona uuid not null,
  tipo text not null,
  solicitado_at timestamptz not null default clock_timestamp(),
  enviado_at timestamptz
);
alter table public.argos_solicitud_reporte enable row level security;
revoke all on public.argos_solicitud_reporte from public,anon,authenticated,service_role;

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
  update public.argos_solicitud_reporte set enviado_at=clock_timestamp()
    where episodio=episodio_abierto.id::text and persona=yo and tipo=_tipo and enviado_at is null;
  if not found then return false; end if;

  motivo:=case _tipo when 'camara_apagada' then 'Cámara apagada'
    when 'fuera_cuadro' then 'Revisar encuadre o iluminación' else 'Pantalla sin compartir' end;
  insert into public.argos_reportes(user_id,tipo) values(yo,_tipo);
  update public.argos_nudges set escalado_at=clock_timestamp() where id=episodio_abierto.id;
  insert into public.notifications
    (user_id,type,title,message,reference_id,reference_type,module_origin,priority,status,visibility_scope,deep_link_url)
  select distinct d.user_id,'argos_reporte',
    format('%s · %s',coalesce(nullif(trim(p.full_name),''),'Cowork'),motivo),
    'Se registraron tres avisos en el mismo episodio. Revisa el contexto.',
    yo,'profile','HR','high','new','personal',format('/hr/en-vivo/%s',yo)
  from public.destinatarios_de_aviso(yo) d
    join public.tenant_members m on m.user_id=d.user_id and m.tenant_id=empresa
    join public.profiles p on p.id=yo
  where d.user_id<>yo;
  return true;
end $$;
revoke all on function public.argos_reportarme(text) from public,anon;
grant execute on function public.argos_reportarme(text) to authenticated;

create or replace function public.argos_completar_reporte()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  if new.user_id=auth.uid() and exists(select from public.argos_solicitud_reporte r
    where r.episodio=new.id::text and r.persona=new.user_id and r.tipo=new.tipo
      and r.enviado_at is null and r.solicitado_at>=clock_timestamp()-interval '1 minute') then
    perform public.argos_reportarme(new.tipo);
  end if;
  return null;
end $$;
revoke all on function public.argos_completar_reporte() from public,anon,authenticated,service_role;
create or replace trigger argos_tercer_llamado after update of frases on public.argos_nudges
  for each row when(new.cerrado_at is null and cardinality(new.frases)>=3 and new.frases is distinct from old.frases)
  execute function public.argos_completar_reporte();

-- Solo capturas ya evaluadas a fondo dentro de la marca y el horario.
-- La identidad del turno es su inicio real, incluso si cruza la medianoche.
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
        and exists(select from public.turno_marcas mk where mk.user_id=m.user_id and mk.inicio<=m.created_at
          and (mk.fin is null or m.created_at<mk.fin))
        and not exists(select from public.personas_borrador_marcas x where x.user_id=m.user_id and x.deshabilitada)
        and not exists(select from public.turno_pausas x where x.user_id=m.user_id and x.inicio<=m.created_at
          and (x.fin is null or m.created_at<x.fin))
        and not exists(select from public.cowork_breaks x where x.user_id=m.user_id and x.started_at<=m.created_at
          and (x.ended_at is null or m.created_at<x.ended_at))
    )
    select s.*,t.inicio from senales s cross join lateral public.turno_en_curso(s.user_id,s.created_at) t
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

-- La bandeja histórica tiene una entrada por día y persona. Si dos turnos
-- llegan al mínimo en el mismo día, cada uno se cuenta por separado.
create or replace function public.argos_revision_turnos()
returns int language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare n int;
begin
  if not pg_try_advisory_xact_lock(hashtext('maven.argos.revision'),1) then return 0; end if;
  with pruebas as materialized (select * from public.argos_evidencias_turno()),
  turnos as (
    select persona,turno,count(*) n from pruebas group by persona,turno having count(*)>=3
  ), listos as (
    select persona,(turno at time zone 'America/Bogota')::date dia,
      array_agg(ruta order by momento desc,evidencia) fotos,
      jsonb_agg(jsonb_build_object('turno',turno,'hora',momento,'id',evidencia) order by momento,evidencia) pruebas
    from pruebas join turnos using(persona,turno) group by 1,2
  )
  insert into public.argos_casos as c(user_id,dia,resumen,gravedad,foto_path)
  select persona,dia,jsonb_build_object('origen','pantallas_por_turno','fotos_malas',cardinality(fotos),
    'fotos',to_jsonb(fotos),'evidencias',pruebas,'alertas',jsonb_build_object(
      'fuera_de_lugar',jsonb_build_object('n',cardinality(fotos),'min',0))),1,fotos[1]
  from listos
  on conflict(user_id,dia) do update set resumen=excluded.resumen,foto_path=excluded.foto_path,updated_at=now()
    where c.veredicto is null and c.resumen->>'origen'='pantallas_por_turno'
      and c.resumen is distinct from excluded.resumen and
      (excluded.resumen->'evidencias') @> (c.resumen->'evidencias');
  get diagnostics n=row_count;
  return n;
end $$;
revoke all on function public.argos_revision_turnos() from public,anon,authenticated,service_role;

do $instalar$ begin
  if exists(select from public.monitor_config where id=1 and empresa_por_turno is not null and activo_por_turno) then
    perform cron.schedule('argos-evidencias-por-turno','*/2 * * * *','select public.argos_revision_turnos()');
  end if;
end $instalar$;

-- La revisión de pantalla nunca bloquea el trabajo del supervisor.
create or replace function public.argos_casos_bloqueo()
returns table(debe boolean,pendientes integer,total integer)
language sql stable security definer set search_path=public as $$
 with yo as materialized(select (select auth.uid()) id), casos as materialized(
   select c.user_id,c.dia,c.veredicto from public.argos_casos c
   where c.resumen->>'origen' is distinct from 'pantallas_por_turno' and c.dia < (now() at time zone 'America/Bogota')::date
     and c.dia >= (now() at time zone 'America/Bogota')::date - 14
 ), personas as materialized(select distinct user_id from casos), autorizadas as materialized(
   select p.user_id from personas p,yo where public.puede_vigilar_a(yo.id,p.user_id)
 ), visibles as materialized(
   select c.dia,c.veredicto from casos c join autorizadas a on a.user_id=c.user_id
 ), mios as(
   select v.veredicto from visibles v where v.dia in(select dia from visibles where veredicto is null)
 ), conteo as(
   select count(*) filter(where veredicto is null)::integer pendientes,count(*)::integer total from mios
 ) select (public.tiene_funcion(yo.id,'N:argos.casos.obligado') and not public.es_dueno(yo.id)
     and public.tiene_funcion(yo.id,'N:argos.casos.juzgar') and c.pendientes>0) debe,
   c.pendientes,c.total from yo cross join conteo c;
$$;

-- Una predicción rápida no equivale a una revisión detallada.
-- Un registro por persona y dia, sin enviar al navegador miles de rutas.
-- Se conserva el alcance de informes y se vuelve a comprobar el de imagen.
create or replace function public.argos_actividad_informe(_dia date, _semana boolean default false)
returns table (
  persona uuid, nombre text, dia date, capturas bigint, revisadas bigint, ia bigint,
  ultima timestamptz, ruta text, nas boolean, revision timestamptz, actividad text, senales jsonb
)
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
  with limites as materialized (
    select (select auth.uid()) lector,
      case when _semana then date_trunc('week',_dia::timestamp)::date else _dia end inicio,
      (now() at time zone 'America/Bogota')::date hoy
    from public.monitor_config cfg
    where cfg.id=1 and cfg.empresa_por_turno=(select public.current_tenant_id())
      and (select auth.uid()) is not null and isfinite(_dia)
      and _dia <= (now() at time zone 'America/Bogota')::date
  ), periodo as materialized (
    select lector,inicio,least(hoy+1,inicio+case when _semana then 7 else 1 end) fin
    from limites
  ), equipo as materialized (
    select e.user_id, p.full_name, d.inicio, d.fin
    from periodo d cross join lateral public.argos_equipo_informe(d.lector,d.inicio,d.fin,false) e
    join public.profiles p on p.id=e.user_id
    where public.argos_puede_ver_foto(d.lector,e.user_id)
  ), fotos as (
    select e.user_id,e.full_name,(c.created_at at time zone 'America/Bogota')::date fecha,
      c.id,c.created_at,c.analizado,c.juzgada_por,coalesce(c.en_nas,false) en_nas,
      case when c.en_nas then c.nas_path else c.path end archivo,
      left(nullif(btrim(c.veredicto),''),200) descripcion,
      c.analizado and c.fuera_de_lugar and c.perdonado is not true
        and c.juzgada_por in ('argos','argos_azar') revisar
    from equipo e join public.monitor_capturas c on c.user_id=e.user_id
    where c.tipo='pantalla' and c.created_at>=(e.inicio::timestamp at time zone 'America/Bogota')
      and c.created_at<(e.fin::timestamp at time zone 'America/Bogota')
  )
  select f.user_id,coalesce(f.full_name,'')::text,f.fecha,count(*),
    count(*) filter(where f.analizado),
    count(*) filter(where f.analizado and f.juzgada_por in ('argos','argos_azar','ia_chica')),
    max(f.created_at),(array_agg(f.archivo order by f.created_at desc,f.id))[1],
    (array_agg(f.en_nas order by f.created_at desc,f.id))[1],
    max(f.created_at) filter(where f.analizado and f.descripcion is not null),
    (array_agg(f.descripcion order by f.created_at desc,f.id)
      filter(where f.analizado and f.descripcion is not null))[1],
    coalesce(jsonb_agg(jsonb_build_object('hora',f.created_at,'motivo',f.descripcion,
      'ruta',f.archivo,'nas',f.en_nas) order by f.created_at desc,f.id)
      filter(where f.revisar),'[]'::jsonb)
  from fotos f group by f.user_id,f.full_name,f.fecha
  order by max(f.created_at) desc,f.user_id
$$;
revoke all on function public.argos_actividad_informe(date,boolean) from public,anon,authenticated;
grant execute on function public.argos_actividad_informe(date,boolean) to authenticated;
