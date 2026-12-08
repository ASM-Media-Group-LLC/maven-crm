-- PLANILLA · PARTE 1: sueldos con historial, períodos, cálculo y pasos
-- (docs/horarios-y-horas.md §3.4 y §12–16; decisiones del dueño 08/12/2026).
--
-- Copia cómo trabaja Hubstaff, con las horas de Maven (el día guardado, horas_dia):
--   · Cada persona tiene un SUELDO con fecha «vale desde» e historial. Por hora o fijo
--     por período. Cambiarlo no mueve lo ya aprobado.
--   · La empresa paga por PERÍODOS (semanal, dos veces al mes o mensual).
--   · La planilla de un período pasa por 5 pasos:
--       Abierta → En revisión → Aprobada → Congelada → Pagada
--     Al aprobar se guarda una foto (planilla_lineas) que ya no cambia. «Pagada» lleva
--     fecha y nota. Maven NO mueve dinero: solo deja anotado.
--   · Semáforo «Falta su sueldo» para quien tiene horas y no tiene sueldo cargado.
--
-- Todo es OPCIONAL y por Posición: dos opciones nuevas, apagadas en todas las
-- Posiciones (el Dueño pasa solo):
--   · N:planilla.gestionar  ver la planilla del equipo, cambiar sueldos, enviar a revisión
--   · N:planilla.aprobar    aprobar, congelar y marcar como pagada
--
-- Es solo AGREGAR: no cambia ninguna tabla, función ni pantalla que ya exista (la
-- nómina vieja de Finanzas y de RR. HH. siguen igual). Idempotente.

-- ─── 1. Las dos opciones en los catálogos de la base ───────────────────────────
do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.posiciones_funciones_catalogo'::regproc);
  if position('N:planilla.gestionar' in d) = 0 then
    if position('(''N:pausas.equipo'',''Horarios y pausas''),' in d) = 0 then
      raise exception 'posiciones_funciones_catalogo cambió: no se encuentra N:pausas.equipo';
    end if;
    execute replace(d, '(''N:pausas.equipo'',''Horarios y pausas''),',
      '(''N:pausas.equipo'',''Horarios y pausas''),' || chr(10) ||
      '(''N:planilla.gestionar'',''Horarios y pausas''),' || chr(10) ||
      '(''N:planilla.aprobar'',''Horarios y pausas''),');
  end if;
  d := pg_get_functiondef('public.posicion_clave_valida'::regproc);
  if position('N:planilla.gestionar' in d) = 0 then
    if position('''N:pausas.equipo'',' in d) = 0 then
      raise exception 'posicion_clave_valida cambió: no se encuentra N:pausas.equipo';
    end if;
    execute replace(d, '''N:pausas.equipo'',', '''N:pausas.equipo'',''N:planilla.gestionar'',''N:planilla.aprobar'',');
  end if;
  -- Ver sueldos y aprobar pagos es poder de mando.
  d := pg_get_functiondef('public.posicion_clave_es_mando'::regproc);
  if position('N:planilla.gestionar' in d) = 0 then
    if position('''N:pausas.equipo'',' in d) = 0 then
      raise exception 'posicion_clave_es_mando cambió: no se encuentra N:pausas.equipo';
    end if;
    execute replace(d, '''N:pausas.equipo'',', '''N:pausas.equipo'', ''N:planilla.gestionar'', ''N:planilla.aprobar'',');
  end if;
end
$mig$;

-- ─── 2. ¿Qué puedo hacer en la planilla? ───────────────────────────────────────
create or replace function public.planilla_puedo(_que text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select auth.uid()) is not null and public.current_tenant_id() is not null
    and _que in ('gestionar', 'aprobar')
    and (public.es_dueno((select auth.uid()))
         or public.tiene_funcion((select auth.uid()), 'N:planilla.' || _que)
         -- quien aprueba también ve
         or (_que = 'gestionar' and public.tiene_funcion((select auth.uid()), 'N:planilla.aprobar'))), false);
$$;
revoke all on function public.planilla_puedo(text) from public, anon;
grant execute on function public.planilla_puedo(text) to authenticated;

-- ─── 3. Las tablas ─────────────────────────────────────────────────────────────
create table if not exists public.planilla_config (
  tenant_id     uuid primary key,
  frecuencia    text not null default 'quincenal' check (frecuencia in ('semanal', 'quincenal', 'mensual')),
  dias_revision integer not null default 2 check (dias_revision between 0 and 15),
  moneda        text not null default 'USD' check (moneda ~ '^[A-Z]{3}$'),
  cambiado_por  uuid,
  cambiado_at   timestamptz not null default now()
);

create table if not exists public.planilla_sueldos (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null,
  user_id    uuid not null references auth.users(id) on delete cascade,
  tipo       text not null check (tipo in ('hora', 'fijo')),
  monto      numeric(14,2) not null check (monto >= 0),
  moneda     text not null check (moneda ~ '^[A-Z]{3}$'),
  desde      date not null,
  nota       text,
  creado_por uuid,
  creado_at  timestamptz not null default now(),
  unique (tenant_id, user_id, desde)
);
create index if not exists planilla_sueldos_persona on public.planilla_sueldos (user_id, desde desc);

create table if not exists public.planilla_periodos (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  desde         date not null,
  hasta         date not null,
  estado        text not null default 'abierta' check (estado in ('abierta', 'revision', 'aprobada', 'congelada', 'pagada')),
  revision_por  uuid, revision_at  timestamptz,
  aprobada_por  uuid, aprobada_at  timestamptz,
  congelada_por uuid, congelada_at timestamptz,
  pagada_por    uuid, pagada_at    timestamptz,
  pagada_fecha  date,
  pagada_nota   text,
  creado_at     timestamptz not null default now(),
  check (hasta >= desde),
  unique (tenant_id, desde, hasta)
);

-- La foto de cada persona al aprobar: ya no cambia.
create table if not exists public.planilla_lineas (
  periodo_id uuid not null references public.planilla_periodos(id) on delete cascade,
  user_id    uuid not null,
  nombre     text not null,
  tipo       text,
  monto      numeric(14,2),
  moneda     text,
  horas_seg  integer not null default 0,
  dias       integer not null default 0,
  tardes     integer not null default 0,
  faltas     integer not null default 0,
  total      numeric(14,2),
  partes     jsonb not null default '[]'::jsonb,
  falta      text,
  primary key (periodo_id, user_id)
);

-- Nadie lee ni escribe las tablas con su sesión: todo pasa por las funciones de
-- abajo, que revisan el permiso y la empresa.
alter table public.planilla_config   enable row level security;
alter table public.planilla_sueldos  enable row level security;
alter table public.planilla_periodos enable row level security;
alter table public.planilla_lineas   enable row level security;
revoke all on public.planilla_config, public.planilla_sueldos, public.planilla_periodos, public.planilla_lineas
  from anon, authenticated;

-- ─── 4. Los ajustes de la empresa ──────────────────────────────────────────────
create or replace function public.planilla_ajustes()
returns table(frecuencia text, dias_revision integer, moneda text, puedo_gestionar boolean, puedo_aprobar boolean)
language sql stable security definer set search_path = public as $$
  select coalesce(c.frecuencia, 'quincenal'), coalesce(c.dias_revision, 2), coalesce(c.moneda, 'USD'),
         public.planilla_puedo('gestionar'), public.planilla_puedo('aprobar')
    from (select public.current_tenant_id() as t) x
    left join public.planilla_config c on c.tenant_id = x.t
   where public.planilla_puedo('gestionar');
$$;
revoke all on function public.planilla_ajustes() from public, anon;
grant execute on function public.planilla_ajustes() to authenticated;

create or replace function public.planilla_ajustes_poner(_frecuencia text, _dias_revision integer, _moneda text)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id();
begin
  if not public.planilla_puedo('aprobar') then
    raise exception 'Solo quien aprueba la planilla cambia cada cuánto se paga' using errcode = '42501';
  end if;
  insert into public.planilla_config (tenant_id, frecuencia, dias_revision, moneda, cambiado_por)
  values (t, _frecuencia, _dias_revision, upper(btrim(_moneda)), (select auth.uid()))
  on conflict (tenant_id) do update
    set frecuencia = excluded.frecuencia, dias_revision = excluded.dias_revision, moneda = excluded.moneda,
        cambiado_por = excluded.cambiado_por, cambiado_at = now();
end $$;
revoke all on function public.planilla_ajustes_poner(text, integer, text) from public, anon;
grant execute on function public.planilla_ajustes_poner(text, integer, text) to authenticated;

-- ─── 5. Sueldos ────────────────────────────────────────────────────────────────
-- El sueldo que vale un día dado: el último con «desde» en o antes de ese día.
create or replace function public.planilla_sueldo_en(_tenant uuid, _uid uuid, _dia date)
returns table(tipo text, monto numeric, moneda text, desde date)
language sql stable security definer set search_path = public as $$
  select s.tipo, s.monto, s.moneda, s.desde
    from public.planilla_sueldos s
   where s.tenant_id = _tenant and s.user_id = _uid and s.desde <= _dia
   order by s.desde desc limit 1;
$$;
revoke all on function public.planilla_sueldo_en(uuid, uuid, date) from public, anon, authenticated;

-- Toda la empresa con su sueldo de hoy y su historial.
create or replace function public.planilla_sueldos_lista()
returns table(user_id uuid, nombre text, avatar_url text, posicion text,
              tipo text, monto numeric, moneda text, desde date, historial jsonb, soy_yo boolean)
language plpgsql stable security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); hoy date := (now() at time zone 'America/Bogota')::date;
begin
  if not public.planilla_puedo('gestionar') then
    raise exception 'No tienes la opción de ver sueldos' using errcode = '42501';
  end if;
  return query
  select p.id, coalesce(nullif(btrim(p.full_name), ''), '—'), p.avatar_url,
         (select string_agg(pb.nombre, ' · ' order by pb.nombre)
            from public.posiciones_borrador_personas bp
            join public.posiciones_borrador pb on pb.id = bp.posicion_id and pb.activa and pb.tenant_id = t
           where bp.user_id = p.id),
         v.tipo, v.monto, v.moneda, v.desde,
         coalesce((select jsonb_agg(jsonb_build_object(
                     'id', s.id, 'tipo', s.tipo, 'monto', s.monto, 'moneda', s.moneda, 'desde', s.desde,
                     'nota', s.nota, 'creado_at', s.creado_at,
                     'por', (select coalesce(nullif(btrim(q.full_name), ''), '—') from public.profiles q where q.id = s.creado_por))
                     order by s.desde desc)
                     from public.planilla_sueldos s where s.tenant_id = t and s.user_id = p.id), '[]'::jsonb),
         p.id = (select auth.uid())
    from public.tenant_members m
    join public.profiles p on p.id = m.user_id and p.deleted_at is null
    left join lateral public.planilla_sueldo_en(t, p.id, hoy) v on true
   where m.tenant_id = t
   order by 2;
end $$;
revoke all on function public.planilla_sueldos_lista() from public, anon;
grant execute on function public.planilla_sueldos_lista() to authenticated;

-- Poner un sueldo nuevo (con «vale desde»). Nadie cambia el suyo, salvo el Dueño.
-- No se puede meter un sueldo que cambie un período ya aprobado.
create or replace function public.planilla_sueldo_poner(_uid uuid, _tipo text, _monto numeric, _moneda text, _desde date, _nota text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid()); _id uuid;
begin
  if not public.planilla_puedo('gestionar') then
    raise exception 'No tienes la opción de cambiar sueldos' using errcode = '42501';
  end if;
  if _uid = yo and not public.es_dueno(yo) then
    raise exception 'Nadie cambia su propio sueldo' using errcode = '42501';
  end if;
  if not exists (select 1 from public.tenant_members m where m.user_id = _uid and m.tenant_id = t) then
    raise exception 'Esa persona no es de esta empresa' using errcode = '42501';
  end if;
  if _tipo not in ('hora', 'fijo') or _monto is null or _monto < 0 or _desde is null then
    raise exception 'Revisa el tipo, el monto y la fecha' using errcode = '22023';
  end if;
  if exists (select 1 from public.planilla_periodos pp
              where pp.tenant_id = t and pp.estado in ('aprobada', 'congelada', 'pagada') and pp.hasta >= _desde) then
    raise exception 'Esa fecha cae en una planilla ya aprobada. Elige una fecha posterior.' using errcode = '22023';
  end if;
  insert into public.planilla_sueldos (tenant_id, user_id, tipo, monto, moneda, desde, nota, creado_por)
  values (t, _uid, _tipo, round(_monto, 2), upper(btrim(_moneda)), _desde, nullif(btrim(coalesce(_nota, '')), ''), yo)
  on conflict (tenant_id, user_id, desde) do update
    set tipo = excluded.tipo, monto = excluded.monto, moneda = excluded.moneda, nota = excluded.nota,
        creado_por = excluded.creado_por, creado_at = now()
  returning id into _id;
  return _id;
end $$;
revoke all on function public.planilla_sueldo_poner(uuid, text, numeric, text, date, text) from public, anon;
grant execute on function public.planilla_sueldo_poner(uuid, text, numeric, text, date, text) to authenticated;

-- ─── 6. El cálculo de un período (en vivo) ─────────────────────────────────────
-- Por hora: cada día, horas a pagar × el sueldo que valía ESE día (si cambió a mitad
-- del período sale «mixto»). Fijo: el monto del período, tal cual.
-- Sale quien tuvo días guardados en el período o tiene sueldo cargado.
create or replace function public.planilla_calcular(_tenant uuid, _desde date, _hasta date)
returns table(user_id uuid, nombre text, tipo text, monto numeric, moneda text,
              horas_seg integer, dias integer, tardes integer, faltas integer,
              total numeric, partes jsonb, falta text)
language sql stable security definer set search_path = public as $$
  with gente as (
    select p.id as uid, coalesce(nullif(btrim(p.full_name), ''), '—') as nombre
      from public.tenant_members m
      join public.profiles p on p.id = m.user_id and p.deleted_at is null
     where m.tenant_id = _tenant
  ), dias as (
    select h.user_id as uid, h.dia, h.a_pagar_seg, h.estado, s.tipo, s.monto, s.moneda
      from public.horas_dia h
      join gente g on g.uid = h.user_id
      left join lateral public.planilla_sueldo_en(_tenant, h.user_id, h.dia) s on true
     where h.dia between _desde and _hasta
  ), tramos as (                         -- horas por cada tarifa distinta
    select d.uid, d.tipo, d.monto, d.moneda, sum(d.a_pagar_seg)::int as seg,
           round(sum(d.a_pagar_seg) / 3600.0 * d.monto, 2) as valor
      from dias d where d.tipo = 'hora'
     group by d.uid, d.tipo, d.monto, d.moneda
  ), suma as (
    select d.uid, sum(d.a_pagar_seg)::int as seg,
           count(*) filter (where d.a_pagar_seg > 0)::int as dias,
           count(*) filter (where d.estado = 'tarde')::int as tardes,
           count(*) filter (where d.estado = 'falto')::int as faltas
      from dias d group by d.uid
  )
  select g.uid, g.nombre, v.tipo, v.monto, v.moneda,
         coalesce(s.seg, 0), coalesce(s.dias, 0), coalesce(s.tardes, 0), coalesce(s.faltas, 0),
         case when v.tipo is null then null
              when v.tipo = 'fijo' then v.monto
              else coalesce((select sum(t.valor) from tramos t where t.uid = g.uid), 0) end,
         case when v.tipo = 'fijo' then jsonb_build_array(jsonb_build_object('que', 'fijo', 'valor', v.monto))
              else coalesce((select jsonb_agg(jsonb_build_object('que', 'horas', 'seg', t.seg, 'tarifa', t.monto, 'valor', t.valor)
                                              order by t.monto)
                               from tramos t where t.uid = g.uid), '[]'::jsonb) end,
         case when v.tipo is null then 'sin_sueldo'
              when v.tipo = 'hora' and exists (select 1 from dias d where d.uid = g.uid and d.tipo is null and d.a_pagar_seg > 0)
                then 'sueldo_empieza_despues'
              when v.tipo = 'hora' and (select count(distinct t.moneda) from tramos t where t.uid = g.uid) > 1
                then 'dos_monedas' end
    from gente g
    left join suma s on s.uid = g.uid
    left join lateral public.planilla_sueldo_en(_tenant, g.uid, _hasta) v on true
   where s.uid is not null or v.tipo is not null;
$$;
revoke all on function public.planilla_calcular(uuid, date, date) from public, anon, authenticated;

-- ─── 7. Ver la planilla de un período ──────────────────────────────────────────
-- Antes de aprobar: cálculo en vivo. Desde «aprobada»: la foto guardada.
create or replace function public.planilla_ver(_desde date, _hasta date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); pp public.planilla_periodos; _lineas jsonb;
begin
  if not public.planilla_puedo('gestionar') then
    raise exception 'No tienes la opción de ver la planilla' using errcode = '42501';
  end if;
  if _desde is null or _hasta is null or _hasta < _desde or _hasta - _desde > 62 then
    raise exception 'Período no válido' using errcode = '22023';
  end if;
  select * into pp from public.planilla_periodos x where x.tenant_id = t and x.desde = _desde and x.hasta = _hasta;
  if pp.id is not null and pp.estado in ('aprobada', 'congelada', 'pagada') then
    select coalesce(jsonb_agg(to_jsonb(l) - 'periodo_id' order by l.nombre), '[]'::jsonb) into _lineas
      from public.planilla_lineas l where l.periodo_id = pp.id;
  else
    select coalesce(jsonb_agg(to_jsonb(c) order by c.nombre), '[]'::jsonb) into _lineas
      from public.planilla_calcular(t, _desde, _hasta) c;
  end if;
  return jsonb_build_object(
    'desde', _desde, 'hasta', _hasta,
    'estado', coalesce(pp.estado, 'abierta'),
    'terminado', _hasta < (now() at time zone 'America/Bogota')::date,
    'pagada_fecha', pp.pagada_fecha, 'pagada_nota', pp.pagada_nota,
    'aprobada_at', pp.aprobada_at, 'pagada_at', pp.pagada_at,
    'lineas', _lineas);
end $$;
revoke all on function public.planilla_ver(date, date) from public, anon;
grant execute on function public.planilla_ver(date, date) to authenticated;

-- ─── 8. Avanzar (o devolver) un paso ───────────────────────────────────────────
--   revision   ← abierta      (quien gestiona)
--   abierta    ← revision     (devolver; quien gestiona o aprueba)
--   aprobada   ← revision     (quien aprueba; el período ya terminó y nadie sin sueldo;
--                              se guarda la foto)
--   congelada  ← aprobada     (quien aprueba)
--   pagada     ← congelada    (quien aprueba; con fecha y nota)
create or replace function public.planilla_avanzar(_desde date, _hasta date, _a text, _fecha date default null, _nota text default null)
returns text language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid()); pp public.planilla_periodos;
begin
  if not public.planilla_puedo('gestionar') then
    raise exception 'No tienes la opción de trabajar la planilla' using errcode = '42501';
  end if;
  if _desde is null or _hasta is null or _hasta < _desde or _hasta - _desde > 62 then
    raise exception 'Período no válido' using errcode = '22023';
  end if;
  insert into public.planilla_periodos (tenant_id, desde, hasta) values (t, _desde, _hasta)
  on conflict (tenant_id, desde, hasta) do nothing;
  select * into pp from public.planilla_periodos x
   where x.tenant_id = t and x.desde = _desde and x.hasta = _hasta for update;

  if _a = 'revision' and pp.estado = 'abierta' then
    update public.planilla_periodos set estado = 'revision', revision_por = yo, revision_at = now() where id = pp.id;

  elsif _a = 'abierta' and pp.estado = 'revision' then
    update public.planilla_periodos set estado = 'abierta' where id = pp.id;

  elsif _a = 'aprobada' and pp.estado = 'revision' then
    if not public.planilla_puedo('aprobar') then
      raise exception 'No tienes la opción de aprobar la planilla' using errcode = '42501';
    end if;
    if _hasta >= (now() at time zone 'America/Bogota')::date then
      raise exception 'El período todavía no termina' using errcode = '22023';
    end if;
    if exists (select 1 from public.planilla_calcular(t, _desde, _hasta) c where c.falta is not null and c.horas_seg > 0) then
      raise exception 'Hay personas con horas y sin sueldo cargado. Carga su sueldo antes de aprobar.' using errcode = '22023';
    end if;
    delete from public.planilla_lineas where periodo_id = pp.id;
    insert into public.planilla_lineas (periodo_id, user_id, nombre, tipo, monto, moneda, horas_seg, dias, tardes, faltas, total, partes, falta)
    select pp.id, c.user_id, c.nombre, c.tipo, c.monto, c.moneda, c.horas_seg, c.dias, c.tardes, c.faltas, c.total, c.partes, c.falta
      from public.planilla_calcular(t, _desde, _hasta) c;
    update public.planilla_periodos set estado = 'aprobada', aprobada_por = yo, aprobada_at = now() where id = pp.id;

  elsif _a = 'congelada' and pp.estado = 'aprobada' then
    if not public.planilla_puedo('aprobar') then
      raise exception 'No tienes la opción de congelar la planilla' using errcode = '42501';
    end if;
    update public.planilla_periodos set estado = 'congelada', congelada_por = yo, congelada_at = now() where id = pp.id;

  elsif _a = 'pagada' and pp.estado = 'congelada' then
    if not public.planilla_puedo('aprobar') then
      raise exception 'No tienes la opción de marcar la planilla como pagada' using errcode = '42501';
    end if;
    if _fecha is null then
      raise exception 'Falta la fecha de pago' using errcode = '22023';
    end if;
    update public.planilla_periodos
       set estado = 'pagada', pagada_por = yo, pagada_at = now(), pagada_fecha = _fecha,
           pagada_nota = nullif(btrim(coalesce(_nota, '')), '')
     where id = pp.id;

  else
    raise exception 'Ese paso no se puede dar desde «%»', pp.estado using errcode = '22023';
  end if;
  return _a;
end $$;
revoke all on function public.planilla_avanzar(date, date, text, date, text) from public, anon;
grant execute on function public.planilla_avanzar(date, date, text, date, text) to authenticated;
