-- HOJA DE HORAS: ver, corregir y aprobar (planilla, piezas A2, A3 y A4 del catálogo de Hubstaff)
--
-- Regla del dueño: esta parte no se inventa, se copia de Hubstaff (docs/horarios-y-horas.md, sección 20).
--
--   · Corregir a mano: quien gestiona suma o resta tiempo a un día, con motivo
--     de una lista; vale al momento y queda el rastro de quién y cuándo.
--   · Pedidos de tiempo a mano: la persona pide tiempo; queda pendiente hasta
--     que su jefe o RR. HH. lo aprueba o lo niega (o entra directo, o no se
--     permite: lo decide cada empresa).
--   · Aprobación de hojas (apagada al nacer, como en Kash): la persona ENVÍA la
--     hoja de su período cuando termina; su jefe o RR. HH. la aprueba o la niega.
--     Enviada o aprobada, queda bloqueada. Negar la vuelve a abrir y no borra tiempo.
--     Con la aprobación encendida, la planilla solo paga hojas aprobadas.
--
-- Es solo AGREGAR: tablas y funciones nuevas. Lo único que ya existía y se toca
-- es planilla_calcular, que ahora lee las horas con los ajustes aprobados
-- (horas_dia_pagables). Sin ajustes y con la aprobación apagada da lo mismo que
-- antes. No se toca horas_dia, ni el cierre del día, ni Argos.
--
-- Permisos: no hay opciones nuevas. Gestiona quien ya tiene «Planilla» en su
-- Posición (N:planilla.gestionar / N:planilla.aprobar), el Dueño, y el jefe de
-- la persona (puede_vigilar_a). Nadie decide lo suyo.
--
-- Para deshacer: volver a crear planilla_calcular desde
-- 20261208213259_planilla_completa.sql y borrar las funciones hoja_* y
-- horas_dia_pagables, y las tablas horas_hojas, horas_ajustes, horas_motivos y
-- horas_hojas_config.

-- ─── 1. Tablas ─────────────────────────────────────────────────────────────────
create table if not exists public.horas_hojas_config (
  tenant_id          uuid primary key,
  aprobacion         boolean not null default false,          -- ¿las hojas se envían y se aprueban?
  tiempo_a_mano      text not null default 'pedir' check (tiempo_a_mano in ('no', 'pedir', 'libre')),
  motivo_obligatorio boolean not null default true,
  actualizado_por    uuid,
  actualizado_at     timestamptz not null default now()
);

create table if not exists public.horas_motivos (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null,
  nombre     text not null check (char_length(btrim(nombre)) between 2 and 60),
  orden      integer not null default 0,
  creado_at  timestamptz not null default now()
);
create index if not exists horas_motivos_tenant on public.horas_motivos (tenant_id, orden);

create table if not exists public.horas_ajustes (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  user_id       uuid not null references auth.users(id) on delete cascade,
  dia           date not null,
  segundos      integer not null check (segundos <> 0 and abs(segundos) <= 86400),  -- suma (+) o resta (−)
  desde         time,
  hasta         time,
  es_pausa      boolean not null default false,
  motivo        text,
  nota          text,
  estado        text not null check (estado in ('pendiente', 'aprobado', 'negado', 'quitado')),
  pedido_por    uuid not null,
  creado_at     timestamptz not null default now(),
  decidido_por  uuid,
  decidido_at   timestamptz,
  decidido_nota text
);
create index if not exists horas_ajustes_persona on public.horas_ajustes (tenant_id, user_id, dia);
create index if not exists horas_ajustes_pendientes on public.horas_ajustes (tenant_id, estado) where estado = 'pendiente';

create table if not exists public.horas_hojas (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null,
  user_id      uuid not null references auth.users(id) on delete cascade,
  desde        date not null,
  hasta        date not null,
  estado       text not null check (estado in ('enviada', 'aprobada', 'negada')),
  enviada_at   timestamptz not null default now(),
  decidida_por uuid,
  decidida_at  timestamptz,
  nota         text,
  unique (tenant_id, user_id, desde, hasta)
);

-- Todo pasa por las funciones de abajo: desde la app nadie lee ni escribe directo.
alter table public.horas_hojas_config enable row level security;
alter table public.horas_motivos enable row level security;
alter table public.horas_ajustes enable row level security;
alter table public.horas_hojas enable row level security;
revoke all on public.horas_hojas_config, public.horas_motivos, public.horas_ajustes, public.horas_hojas from anon, authenticated;

-- ─── 2. Piezas internas ────────────────────────────────────────────────────────
-- ¿Puedo gestionar las horas de esta persona? Nunca las propias (salvo el Dueño).
create or replace function public.hoja_gestiono_a(_uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select auth.uid()) is not null and public.current_tenant_id() is not null
    and exists (select 1 from public.tenant_members m where m.user_id = _uid and m.tenant_id = public.current_tenant_id())
    and (public.es_dueno((select auth.uid()))
         or (_uid <> (select auth.uid())
             and (public.planilla_puedo('gestionar') or public.puede_vigilar_a((select auth.uid()), _uid)))), false);
$$;
revoke all on function public.hoja_gestiono_a(uuid) from public, anon, authenticated;

create or replace function public.hoja_config_de(_tenant uuid)
returns table(aprobacion boolean, tiempo_a_mano text, motivo_obligatorio boolean)
language sql stable security definer set search_path = public as $$
  select coalesce(c.aprobacion, false), coalesce(c.tiempo_a_mano, 'pedir'), coalesce(c.motivo_obligatorio, true)
    from (select 1) x left join public.horas_hojas_config c on c.tenant_id = _tenant;
$$;
revoke all on function public.hoja_config_de(uuid) from public, anon, authenticated;

-- Los motivos de la empresa; si no ha puesto los suyos, los de fábrica.
create or replace function public.hoja_motivos_de(_tenant uuid)
returns table(nombre text, orden integer) language sql stable security definer set search_path = public as $$
  select m.nombre, m.orden from public.horas_motivos m where m.tenant_id = _tenant
  union all
  select d.nombre, d.orden
    from (values ('Olvidé marcar la entrada', 1), ('Olvidé marcar la salida', 2), ('Reunión fuera de Maven', 3),
                 ('Trabajo sin conexión', 4), ('Falla de internet o de la computadora', 5), ('Corrección de un error', 6),
                 ('Otro', 7)) d(nombre, orden)
   where not exists (select 1 from public.horas_motivos m where m.tenant_id = _tenant)
   order by 2, 1;
$$;
revoke all on function public.hoja_motivos_de(uuid) from public, anon, authenticated;

-- El período de la empresa que contiene a un día (el mismo de la planilla).
create or replace function public.hoja_periodo_de(_tenant uuid, _dia date)
returns table(desde date, hasta date) language sql stable security definer set search_path = public as $$
  select p.desde, p.hasta
    from public.planilla_periodo_de(_dia,
           coalesce((select c.frecuencia from public.planilla_config c where c.tenant_id = _tenant), 'quincenal')) p;
$$;
revoke all on function public.hoja_periodo_de(uuid, date) from public, anon, authenticated;

-- ¿Ese día está bloqueado para esa persona? (su hoja está enviada o aprobada)
create or replace function public.hoja_bloqueada(_tenant uuid, _uid uuid, _dia date)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.horas_hojas h
                  where h.tenant_id = _tenant and h.user_id = _uid
                    and _dia between h.desde and h.hasta and h.estado in ('enviada', 'aprobada'));
$$;
revoke all on function public.hoja_bloqueada(uuid, uuid, date) from public, anon, authenticated;

-- ─── 3. Las horas que se pagan: las guardadas + los ajustes aprobados ──────────
-- Con la aprobación encendida, solo los días de hojas APROBADAS (lo demás va en 0).
create or replace function public.horas_dia_pagables(_tenant uuid, _desde date, _hasta date)
returns table(user_id uuid, dia date, a_pagar_seg integer, estado text, ajuste_seg integer)
language sql stable security definer set search_path = public as $$
  with cfg as (select c.aprobacion from public.hoja_config_de(_tenant) c),
  base as (
    select h.user_id, h.dia, h.a_pagar_seg, h.estado
      from public.horas_dia h
      join public.tenant_members m on m.user_id = h.user_id and m.tenant_id = _tenant
     where h.dia between _desde and _hasta
  ), aj as (
    select a.user_id, a.dia, sum(a.segundos)::int as seg
      from public.horas_ajustes a
     where a.tenant_id = _tenant and a.estado = 'aprobado' and not a.es_pausa and a.dia between _desde and _hasta
     group by a.user_id, a.dia
  ), junto as (
    select coalesce(b.user_id, a.user_id) as user_id, coalesce(b.dia, a.dia) as dia,
           greatest(0, coalesce(b.a_pagar_seg, 0) + coalesce(a.seg, 0))::int as seg,
           coalesce(b.estado, 'a_mano') as estado, coalesce(a.seg, 0)::int as ajuste
      from base b full join aj a on a.user_id = b.user_id and a.dia = b.dia
  )
  select j.user_id, j.dia,
         case when (select aprobacion from cfg)
                   and not exists (select 1 from public.horas_hojas h
                                    where h.tenant_id = _tenant and h.user_id = j.user_id
                                      and j.dia between h.desde and h.hasta and h.estado = 'aprobada')
              then 0 else j.seg end,
         j.estado, j.ajuste
    from junto j;
$$;
revoke all on function public.horas_dia_pagables(uuid, date, date) from public, anon, authenticated;

-- La planilla lee de ahí (mismo cálculo; solo cambia de dónde salen las horas).
do $mig$
declare d text;
        viejo text := 'from public.horas_dia h' || chr(10) || '      join gente g on g.uid = h.user_id' || chr(10)
                   || '     where h.dia between date_trunc(''week'', _desde)::date and _hasta';
        nuevo text := 'from public.horas_dia_pagables(_tenant, date_trunc(''week'', _desde)::date, _hasta) h' || chr(10)
                   || '      join gente g on g.uid = h.user_id';
begin
  d := pg_get_functiondef('public.planilla_calcular(uuid, date, date)'::regprocedure);
  if position('horas_dia_pagables' in d) = 0 then
    if position(viejo in d) = 0 then
      raise exception 'planilla_calcular cambió: no se encuentra la lectura de horas_dia';
    end if;
    execute replace(d, viejo, nuevo);
  end if;
end
$mig$;

-- ─── 4. Ajustes de la empresa ──────────────────────────────────────────────────
create or replace function public.hoja_ajustes_empresa()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t uuid := public.current_tenant_id();
begin
  if (select auth.uid()) is null or t is null then raise exception 'sin sesión' using errcode = '42501'; end if;
  return (select to_jsonb(c) from public.hoja_config_de(t) c)
    || jsonb_build_object(
         'motivos', coalesce((select jsonb_agg(m.nombre order by m.orden, m.nombre) from public.hoja_motivos_de(t) m), '[]'::jsonb),
         'puedo_ajustar', public.es_dueno((select auth.uid())) or public.planilla_puedo('gestionar'),
         'frecuencia', coalesce((select c.frecuencia from public.planilla_config c where c.tenant_id = t), 'quincenal'),
         'periodo', (select to_jsonb(p) from public.hoja_periodo_de(t, (now() at time zone 'America/Bogota')::date) p));
end $$;
revoke all on function public.hoja_ajustes_empresa() from public, anon;
grant execute on function public.hoja_ajustes_empresa() to authenticated;

create or replace function public.hoja_config_poner(_aprobacion boolean, _tiempo_a_mano text, _motivo_obligatorio boolean, _motivos text[] default null)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); m text; n int := 0;
begin
  if not (public.es_dueno((select auth.uid())) or public.planilla_puedo('gestionar')) or t is null then
    raise exception 'No tienes la opción de cambiar estos ajustes' using errcode = '42501';
  end if;
  if _tiempo_a_mano not in ('no', 'pedir', 'libre') then raise exception 'Opción de tiempo a mano no válida'; end if;
  insert into public.horas_hojas_config (tenant_id, aprobacion, tiempo_a_mano, motivo_obligatorio, actualizado_por)
  values (t, coalesce(_aprobacion, false), _tiempo_a_mano, coalesce(_motivo_obligatorio, true), (select auth.uid()))
  on conflict (tenant_id) do update
    set aprobacion = excluded.aprobacion, tiempo_a_mano = excluded.tiempo_a_mano,
        motivo_obligatorio = excluded.motivo_obligatorio, actualizado_por = excluded.actualizado_por, actualizado_at = now();
  if _motivos is not null then
    if coalesce(array_length(_motivos, 1), 0) > 30 then raise exception 'Máximo 30 motivos'; end if;
    delete from public.horas_motivos where tenant_id = t;
    foreach m in array _motivos loop
      if char_length(btrim(coalesce(m, ''))) between 2 and 60 then
        n := n + 1;
        insert into public.horas_motivos (tenant_id, nombre, orden) values (t, btrim(m), n);
      end if;
    end loop;
  end if;
end $$;
revoke all on function public.hoja_config_poner(boolean, text, boolean, text[]) from public, anon;
grant execute on function public.hoja_config_poner(boolean, text, boolean, text[]) to authenticated;

-- ─── 5. Ver la hoja de una persona ─────────────────────────────────────────────
create or replace function public.hoja_ver(_uid uuid, _desde date, _hasta date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid()); gestiono boolean;
begin
  if yo is null or t is null then raise exception 'sin sesión' using errcode = '42501'; end if;
  if _hasta < _desde or _hasta - _desde > 62 then raise exception 'Rango de fechas no válido'; end if;
  gestiono := public.hoja_gestiono_a(_uid);
  if _uid <> yo and not gestiono then
    raise exception 'No puedes ver las horas de esta persona' using errcode = '42501';
  end if;
  if not exists (select 1 from public.tenant_members m where m.user_id = _uid and m.tenant_id = t) then
    raise exception 'No puedes ver las horas de esta persona' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'gestiono', gestiono,
    'config', (select to_jsonb(c) from public.hoja_config_de(t) c),
    'dias', coalesce((
      select jsonb_agg(jsonb_build_object(
               'dia', g.dia, 'estado', h.estado, 'horario_inicio', h.horario_inicio, 'horario_fin', h.horario_fin,
               'entrada', h.entrada, 'salida', h.salida, 'trabajo_seg', coalesce(h.trabajo_seg, 0),
               'pausa_seg', coalesce(h.pausa_seg, 0), 'descuento_seg', coalesce(h.descuento_seg, 0),
               'tarde_min', coalesce(h.tarde_min, 0), 'guardado_seg', coalesce(h.a_pagar_seg, 0),
               'ajuste_seg', coalesce(a.aprobado, 0),
               'total_seg', greatest(0, coalesce(h.a_pagar_seg, 0) + coalesce(a.aprobado, 0)),
               'bloqueado', public.hoja_bloqueada(t, _uid, g.dia),
               'ajustes', coalesce(a.lista, '[]'::jsonb)) order by g.dia)
        from (select generate_series(_desde, _hasta, interval '1 day')::date as dia) g
        left join public.horas_dia h on h.user_id = _uid and h.dia = g.dia
        left join lateral (
          select sum(x.segundos) filter (where x.estado = 'aprobado' and not x.es_pausa)::int as aprobado,
                 jsonb_agg(jsonb_build_object('id', x.id, 'segundos', x.segundos, 'desde', x.desde, 'hasta', x.hasta,
                             'es_pausa', x.es_pausa, 'motivo', x.motivo, 'nota', x.nota, 'estado', x.estado,
                             'pedido_por', x.pedido_por,
                             'pedido_por_nombre', (select p.full_name from public.profiles p where p.id = x.pedido_por),
                             'creado_at', x.creado_at, 'decidido_at', x.decidido_at, 'decidido_nota', x.decidido_nota,
                             'decidido_por_nombre', (select p.full_name from public.profiles p where p.id = x.decidido_por))
                           order by x.creado_at) as lista
            from public.horas_ajustes x
           where x.tenant_id = t and x.user_id = _uid and x.dia = g.dia and x.estado <> 'quitado') a on true), '[]'::jsonb),
    'hojas', coalesce((
      select jsonb_agg(jsonb_build_object('desde', j.desde, 'hasta', j.hasta, 'estado', j.estado, 'enviada_at', j.enviada_at,
                         'decidida_at', j.decidida_at, 'nota', j.nota,
                         'decidida_por_nombre', (select p.full_name from public.profiles p where p.id = j.decidida_por))
                       order by j.desde)
        from public.horas_hojas j
       where j.tenant_id = t and j.user_id = _uid and j.desde <= _hasta and j.hasta >= _desde), '[]'::jsonb));
end $$;
revoke all on function public.hoja_ver(uuid, date, date) from public, anon;
grant execute on function public.hoja_ver(uuid, date, date) to authenticated;

-- ─── 6. Agregar, pedir, decidir y quitar tiempo a mano ─────────────────────────
-- Quien gestiona: vale al momento. La persona: según el ajuste de la empresa
-- (no se permite / queda pendiente / entra directo).
create or replace function public.hoja_ajuste_poner(_uid uuid, _dia date, _segundos integer, _motivo text,
  _nota text default null, _desde time default null, _hasta time default null, _es_pausa boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid());
        hoy date := (now() at time zone 'America/Bogota')::date;
        c record; gestiono boolean; v_estado text; v_dia int; v_id uuid; v_motivo text := nullif(btrim(coalesce(_motivo, '')), '');
begin
  if yo is null or t is null then raise exception 'sin sesión' using errcode = '42501'; end if;
  gestiono := public.hoja_gestiono_a(_uid);
  select * into c from public.hoja_config_de(t);
  if gestiono then
    v_estado := 'aprobado';
  elsif _uid = yo then
    if c.tiempo_a_mano = 'no' then
      raise exception 'Tu empresa no permite agregar tiempo a mano. Habla con tu jefe.' using errcode = '42501';
    end if;
    if _segundos < 0 then raise exception 'Solo quien gestiona puede restar tiempo'; end if;
    v_estado := case c.tiempo_a_mano when 'libre' then 'aprobado' else 'pendiente' end;
  else
    raise exception 'No puedes cambiar las horas de esta persona' using errcode = '42501';
  end if;
  if _dia is null or _dia > hoy then raise exception 'No se puede agregar tiempo a un día que no ha llegado'; end if;
  if _dia < hoy - 120 then raise exception 'Ese día es demasiado viejo para corregirlo'; end if;
  if _segundos is null or _segundos = 0 or abs(_segundos) > 86400 then raise exception 'Tiempo no válido'; end if;
  if c.motivo_obligatorio and v_motivo is null then raise exception 'Falta el motivo'; end if;
  if v_motivo is not null and char_length(v_motivo) > 60 then raise exception 'Motivo demasiado largo'; end if;
  if _nota is not null and char_length(_nota) > 500 then raise exception 'Nota demasiado larga'; end if;
  if public.hoja_bloqueada(t, _uid, _dia) then
    raise exception 'La hoja de ese período ya está enviada o aprobada. Para cambiarla hay que devolverla.';
  end if;
  -- El día no puede quedar en negativo ni pasar de 24 horas.
  select coalesce((select h.a_pagar_seg from public.horas_dia h where h.user_id = _uid and h.dia = _dia), 0)
       + coalesce((select sum(a.segundos) from public.horas_ajustes a
                    where a.tenant_id = t and a.user_id = _uid and a.dia = _dia
                      and a.estado in ('aprobado', 'pendiente') and not a.es_pausa), 0)
    into v_dia;
  if not _es_pausa and v_dia + _segundos < 0 then raise exception 'No se puede restar más tiempo del que tiene ese día'; end if;
  if not _es_pausa and v_dia + _segundos > 86400 then raise exception 'Un día no puede pasar de 24 horas'; end if;

  insert into public.horas_ajustes (tenant_id, user_id, dia, segundos, desde, hasta, es_pausa, motivo, nota, estado,
                                    pedido_por, decidido_por, decidido_at)
  values (t, _uid, _dia, _segundos, _desde, _hasta, coalesce(_es_pausa, false), v_motivo, nullif(btrim(coalesce(_nota, '')), ''),
          v_estado, yo, case when v_estado = 'aprobado' then yo end, case when v_estado = 'aprobado' then now() end)
  returning id into v_id;

  if gestiono and _uid <> yo then
    insert into public.notifications
      (user_id, type, title, message, reference_type, module_origin, priority, status, visibility_scope, deep_link_url)
    values (_uid, 'hoja_horas', 'Corrigieron tus horas',
            format('%s: %s%s.', to_char(_dia, 'DD/MM/YYYY'),
                   case when _segundos > 0 then 'se sumó tiempo' else 'se restó tiempo' end,
                   case when v_motivo is not null then ' Motivo: ' || v_motivo else '' end),
            'turno', 'Cowork', 'medium', 'new', 'personal', '/hr/mi-hoja');
  end if;
  return v_id;
end $$;
revoke all on function public.hoja_ajuste_poner(uuid, date, integer, text, text, time, time, boolean) from public, anon;
grant execute on function public.hoja_ajuste_poner(uuid, date, integer, text, text, time, time, boolean) to authenticated;

create or replace function public.hoja_ajuste_decidir(_id uuid, _aprobar boolean, _nota text default null)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid()); a record;
begin
  select * into a from public.horas_ajustes x where x.id = _id and x.tenant_id = t;
  if not found or not public.hoja_gestiono_a(a.user_id) or (a.user_id = yo and not public.es_dueno(yo)) then
    raise exception 'No puedes decidir este pedido' using errcode = '42501';
  end if;
  if a.estado <> 'pendiente' then raise exception 'Este pedido ya fue decidido'; end if;
  if _aprobar and public.hoja_bloqueada(t, a.user_id, a.dia) then
    raise exception 'La hoja de ese período ya está enviada o aprobada. Para cambiarla hay que devolverla.';
  end if;
  update public.horas_ajustes
     set estado = case when _aprobar then 'aprobado' else 'negado' end,
         decidido_por = yo, decidido_at = now(), decidido_nota = nullif(btrim(coalesce(_nota, '')), '')
   where id = _id;
  insert into public.notifications
    (user_id, type, title, message, reference_type, module_origin, priority, status, visibility_scope, deep_link_url)
  values (a.user_id, 'hoja_horas',
          case when _aprobar then 'Aprobaron tu pedido de tiempo' else 'Negaron tu pedido de tiempo' end,
          format('%s%s', to_char(a.dia, 'DD/MM/YYYY'),
                 case when nullif(btrim(coalesce(_nota, '')), '') is not null then '. ' || btrim(_nota) else '' end),
          'turno', 'Cowork', 'medium', 'new', 'personal', '/hr/mi-hoja');
end $$;
revoke all on function public.hoja_ajuste_decidir(uuid, boolean, text) from public, anon;
grant execute on function public.hoja_ajuste_decidir(uuid, boolean, text) to authenticated;

-- Quitar: quien gestiona, cualquiera; la persona, solo su pedido todavía pendiente.
-- No se borra: queda como «quitado», con quién y cuándo.
create or replace function public.hoja_ajuste_quitar(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid()); a record;
begin
  select * into a from public.horas_ajustes x where x.id = _id and x.tenant_id = t;
  if not found then raise exception 'No existe' using errcode = '42501'; end if;
  if not (public.hoja_gestiono_a(a.user_id) or (a.user_id = yo and a.pedido_por = yo and a.estado = 'pendiente')) then
    raise exception 'No puedes quitar este tiempo' using errcode = '42501';
  end if;
  if a.estado = 'quitado' then return; end if;
  if public.hoja_bloqueada(t, a.user_id, a.dia) then
    raise exception 'La hoja de ese período ya está enviada o aprobada. Para cambiarla hay que devolverla.';
  end if;
  update public.horas_ajustes set estado = 'quitado', decidido_por = yo, decidido_at = now() where id = _id;
end $$;
revoke all on function public.hoja_ajuste_quitar(uuid) from public, anon;
grant execute on function public.hoja_ajuste_quitar(uuid) to authenticated;

-- ─── 7. Enviar, retirar y decidir la hoja del período ──────────────────────────
create or replace function public.hoja_enviar(_dia date)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid());
        hoy date := (now() at time zone 'America/Bogota')::date; p record; j record;
begin
  if yo is null or t is null then raise exception 'sin sesión' using errcode = '42501'; end if;
  if not (select c.aprobacion from public.hoja_config_de(t) c) then
    raise exception 'Tu empresa no pide enviar la hoja de horas';
  end if;
  select * into p from public.hoja_periodo_de(t, _dia);
  if p.hasta >= hoy then raise exception 'El período todavía no termina. Se envía cuando acaba.'; end if;
  if exists (select 1 from public.horas_ajustes a where a.tenant_id = t and a.user_id = yo
                and a.dia between p.desde and p.hasta and a.estado = 'pendiente') then
    raise exception 'Tienes pedidos de tiempo sin decidir en ese período';
  end if;
  select * into j from public.horas_hojas h where h.tenant_id = t and h.user_id = yo and h.desde = p.desde and h.hasta = p.hasta;
  if found and j.estado in ('enviada', 'aprobada') then raise exception 'Esa hoja ya está enviada'; end if;
  insert into public.horas_hojas (tenant_id, user_id, desde, hasta, estado)
  values (t, yo, p.desde, p.hasta, 'enviada')
  on conflict (tenant_id, user_id, desde, hasta) do update
    set estado = 'enviada', enviada_at = now(), decidida_por = null, decidida_at = null, nota = null;
end $$;
revoke all on function public.hoja_enviar(date) from public, anon;
grant execute on function public.hoja_enviar(date) to authenticated;

create or replace function public.hoja_retirar(_dia date)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid()); n int;
begin
  delete from public.horas_hojas h
   where h.tenant_id = t and h.user_id = yo and _dia between h.desde and h.hasta and h.estado = 'enviada';
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No hay una hoja enviada que se pueda retirar'; end if;
end $$;
revoke all on function public.hoja_retirar(date) from public, anon;
grant execute on function public.hoja_retirar(date) to authenticated;

-- Aprobar bloquea. Negar la vuelve a abrir (también una ya aprobada) y no borra tiempo.
create or replace function public.hoja_decidir(_uid uuid, _dia date, _aprobar boolean, _nota text default null)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid()); j record;
begin
  if not public.hoja_gestiono_a(_uid) or (_uid = yo and not public.es_dueno(yo)) then
    raise exception 'No puedes decidir la hoja de esta persona' using errcode = '42501';
  end if;
  select * into j from public.horas_hojas h
   where h.tenant_id = t and h.user_id = _uid and _dia between h.desde and h.hasta;
  if not found or j.estado = 'negada' then raise exception 'Esa hoja no está enviada'; end if;
  if _aprobar and j.estado = 'aprobada' then return; end if;
  update public.horas_hojas
     set estado = case when _aprobar then 'aprobada' else 'negada' end,
         decidida_por = yo, decidida_at = now(), nota = nullif(btrim(coalesce(_nota, '')), '')
   where id = j.id;
  insert into public.notifications
    (user_id, type, title, message, reference_type, module_origin, priority, status, visibility_scope, deep_link_url)
  values (_uid, 'hoja_horas',
          case when _aprobar then 'Aprobaron tu hoja de horas' else 'Te devolvieron la hoja de horas' end,
          format('Del %s al %s%s', to_char(j.desde, 'DD/MM'), to_char(j.hasta, 'DD/MM/YYYY'),
                 case when nullif(btrim(coalesce(_nota, '')), '') is not null then '. ' || btrim(_nota) else '' end),
          'turno', 'Cowork', 'medium', 'new', 'personal', '/hr/mi-hoja');
end $$;
revoke all on function public.hoja_decidir(uuid, date, boolean, text) from public, anon;
grant execute on function public.hoja_decidir(uuid, date, boolean, text) to authenticated;

-- ─── 8. La bandeja de quien gestiona ───────────────────────────────────────────
-- Una fila por persona que gestiono, con sus horas del rango, lo agregado a mano,
-- sus pedidos pendientes y el estado de su hoja.
create or replace function public.hojas_bandeja(_desde date, _hasta date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid());
begin
  if yo is null or t is null then raise exception 'sin sesión' using errcode = '42501'; end if;
  if _hasta < _desde or _hasta - _desde > 62 then raise exception 'Rango de fechas no válido'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'user_id', p.id, 'nombre', coalesce(nullif(btrim(p.full_name), ''), '—'), 'avatar_url', p.avatar_url,
             'horas_seg', coalesce(h.seg, 0) + coalesce(a.aprobado, 0),
             'a_mano_seg', coalesce(a.aprobado, 0), 'dias', coalesce(h.dias, 0),
             'tardes', coalesce(h.tardes, 0), 'faltas', coalesce(h.faltas, 0),
             'pendientes', coalesce(a.pendientes, 0),
             'hoja', (select jsonb_build_object('estado', j.estado, 'enviada_at', j.enviada_at, 'nota', j.nota)
                        from public.horas_hojas j
                       where j.tenant_id = t and j.user_id = p.id and j.desde = _desde and j.hasta = _hasta))
           order by coalesce(nullif(btrim(p.full_name), ''), '—'))
      from public.tenant_members m
      join public.profiles p on p.id = m.user_id and p.deleted_at is null
      left join lateral (
        select sum(d.a_pagar_seg)::int as seg, count(*) filter (where d.a_pagar_seg > 0)::int as dias,
               count(*) filter (where d.estado = 'tarde')::int as tardes,
               count(*) filter (where d.estado = 'falto')::int as faltas
          from public.horas_dia d where d.user_id = p.id and d.dia between _desde and _hasta) h on true
      left join lateral (
        select sum(x.segundos) filter (where x.estado = 'aprobado' and not x.es_pausa)::int as aprobado,
               count(*) filter (where x.estado = 'pendiente')::int as pendientes
          from public.horas_ajustes x
         where x.tenant_id = t and x.user_id = p.id and x.dia between _desde and _hasta) a on true
     where m.tenant_id = t and public.hoja_gestiono_a(p.id)
       and (h.seg is not null or a.aprobado is not null or a.pendientes > 0
            or exists (select 1 from public.horas_hojas j where j.tenant_id = t and j.user_id = p.id
                          and j.desde <= _hasta and j.hasta >= _desde))), '[]'::jsonb);
end $$;
revoke all on function public.hojas_bandeja(date, date) from public, anon;
grant execute on function public.hojas_bandeja(date, date) to authenticated;
