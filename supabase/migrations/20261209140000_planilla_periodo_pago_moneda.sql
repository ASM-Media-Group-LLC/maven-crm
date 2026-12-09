-- PLANILLA pieza 6 de 6 (09/12/2026): período por persona, pagar por horas y «pagado»
-- por persona. Copiado de Hubstaff (Pay period por miembro, Pay for hours, Mark as paid).
--
--   A13  Cada cuánto se paga puede ser distinto por persona (la empresa sigue teniendo
--        el suyo y es el de todos los que no tengan otro). Se suma «cada dos semanas»
--        de verdad (catorcenal), aparte de «dos veces al mes» (quincenal).
--   A14  Pagar por horas: se eligen personas y fechas, se paga lo trabajado y queda
--        anotado para que esas horas no se paguen dos veces.
--   A15  Marcar pagado por persona dentro de un período (antes era todo el período).
--   A16  La moneda de la empresa ya se guardaba; solo faltaba poder cambiarla en la
--        pantalla (no pide nada aquí).
--
-- Todo nace como estaba: sin excepciones por persona, la planilla calcula lo mismo.
-- En Kash la planilla todavía no tiene períodos, sueldos ni ajustes guardados.

-- ─── 1. «Cada dos semanas» ─────────────────────────────────────────────────────
alter table public.planilla_config drop constraint if exists planilla_config_frecuencia_check;
alter table public.planilla_config add constraint planilla_config_frecuencia_check
  check (frecuencia in ('semanal', 'catorcenal', 'quincenal', 'mensual'));

-- El período en que cae un día. Catorcenal: 14 días de lunes a domingo, contando
-- desde el lunes 5 de enero de 2026.
create or replace function public.planilla_periodo_de(_dia date, _frecuencia text)
returns table(desde date, hasta date) language sql immutable set search_path = public as $$
  select case _frecuencia
           when 'mensual' then date_trunc('month', _dia)::date
           when 'quincenal' then case when extract(day from _dia) <= 15 then date_trunc('month', _dia)::date
                                      else date_trunc('month', _dia)::date + 15 end
           when 'catorcenal' then date '2026-01-05' + (floor((_dia - date '2026-01-05') / 14.0)::int * 14)
           else date_trunc('week', _dia)::date end,
         case _frecuencia
           when 'mensual' then (date_trunc('month', _dia) + interval '1 month - 1 day')::date
           when 'quincenal' then case when extract(day from _dia) <= 15 then date_trunc('month', _dia)::date + 14
                                      else (date_trunc('month', _dia) + interval '1 month - 1 day')::date end
           when 'catorcenal' then date '2026-01-05' + (floor((_dia - date '2026-01-05') / 14.0)::int * 14) + 13
           else date_trunc('week', _dia)::date + 6 end;
$$;
revoke all on function public.planilla_periodo_de(date, text) from public, anon, authenticated;

-- Lo que toca de un sueldo fijo mensual en cada período.
create or replace function public.planilla_cuota(_monto numeric, _frecuencia text)
returns numeric language sql immutable set search_path = public as $$
  select case _frecuencia when 'mensual' then _monto when 'quincenal' then _monto / 2
                          when 'catorcenal' then _monto * 12 / 26 else _monto * 12 / 52 end;
$$;
revoke all on function public.planilla_cuota(numeric, text) from public, anon, authenticated;

-- ─── 2. Período por persona ────────────────────────────────────────────────────
create table if not exists public.planilla_frecuencias (
  tenant_id  uuid not null,
  user_id    uuid not null references auth.users(id) on delete cascade,
  frecuencia text not null check (frecuencia in ('semanal', 'catorcenal', 'quincenal', 'mensual')),
  puesto_por uuid,
  puesto_at  timestamptz not null default now(),
  primary key (tenant_id, user_id)
);
alter table public.planilla_frecuencias enable row level security;
revoke all on public.planilla_frecuencias from anon, authenticated;

create or replace function public.planilla_frecuencia_de(_tenant uuid, _uid uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select f.frecuencia from public.planilla_frecuencias f where f.tenant_id = _tenant and f.user_id = _uid),
                  (select c.frecuencia from public.planilla_config c where c.tenant_id = _tenant), 'quincenal');
$$;
revoke all on function public.planilla_frecuencia_de(uuid, uuid) from public, anon, authenticated;

-- ¿De qué frecuencia es este rango de fechas? (Puede coincidir con más de una.)
create or replace function public.planilla_frecuencias_del_rango(_desde date, _hasta date)
returns text[] language sql immutable set search_path = public as $$
  select coalesce(array_agg(f.f), '{}')
    from unnest(array['semanal', 'catorcenal', 'quincenal', 'mensual']) f(f)
    join lateral public.planilla_periodo_de(_desde, f.f) p on p.desde = _desde and p.hasta = _hasta;
$$;
revoke all on function public.planilla_frecuencias_del_rango(date, date) from public, anon, authenticated;

-- ¿Esta persona va en la planilla de este período? Sí, si a ella se le paga con esa
-- frecuencia. Un rango que no es un período de ninguna frecuencia incluye a todos.
create or replace function public.planilla_en_periodo(_tenant uuid, _uid uuid, _desde date, _hasta date)
returns boolean language sql stable security definer set search_path = public as $$
  select cardinality(public.planilla_frecuencias_del_rango(_desde, _hasta)) = 0
      or public.planilla_frecuencia_de(_tenant, _uid) = any(public.planilla_frecuencias_del_rango(_desde, _hasta));
$$;
revoke all on function public.planilla_en_periodo(uuid, uuid, date, date) from public, anon, authenticated;

-- El sueldo fijo se parte según la frecuencia DE LA PERSONA. Se cambia solo eso en
-- planilla_calcular (dos veces: la cuota y el tope del descuento por faltas).
do $mig$
declare d text;
        viejo text := 'case cfg.frecuencia when ''mensual'' then v.monto when ''quincenal'' then v.monto / 2 else v.monto * 12 / 52 end';
        nuevo text := 'public.planilla_cuota(v.monto, public.planilla_frecuencia_de(_tenant, g.uid))';
begin
  d := pg_get_functiondef('public.planilla_calcular(uuid, date, date)'::regprocedure);
  if position('planilla_cuota' in d) = 0 then
    if (length(d) - length(replace(d, viejo, ''))) / length(viejo) <> 2 then
      raise exception 'planilla_calcular cambió: no se encuentra la cuota del sueldo fijo';
    end if;
    execute replace(d, viejo, nuevo);
  end if;
end
$mig$;

create or replace function public.planilla_frecuencias_lista()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); emp text;
begin
  if not public.planilla_puedo('gestionar') then
    raise exception 'No tienes la opción de ver la planilla' using errcode = '42501';
  end if;
  emp := coalesce((select c.frecuencia from public.planilla_config c where c.tenant_id = t), 'quincenal');
  return jsonb_build_object(
    'empresa', emp,
    'puedo_cambiar', public.planilla_puedo('aprobar'),
    'personas', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', f.user_id, 'nombre', coalesce(nullif(btrim(p.full_name), ''), '—'),
                                          'avatar_url', p.avatar_url, 'frecuencia', f.frecuencia) order by p.full_name)
        from public.planilla_frecuencias f
        join public.profiles p on p.id = f.user_id and p.deleted_at is null
        join public.tenant_members m on m.user_id = f.user_id and m.tenant_id = t
       where f.tenant_id = t), '[]'::jsonb),
    'grupos', (
      select jsonb_agg(jsonb_build_object('frecuencia', z.f, 'personas', z.n, 'es_empresa', z.f = emp) order by (z.f = emp) desc, z.f)
        from (select x.f, count(*) filter (where public.planilla_frecuencia_de(t, m.user_id) = x.f)::int as n
                from unnest(array['semanal', 'catorcenal', 'quincenal', 'mensual']) x(f)
                left join public.tenant_members m on m.tenant_id = t
               group by x.f) z
       where z.f = emp or exists (select 1 from public.planilla_frecuencias f where f.tenant_id = t and f.frecuencia = z.f)));
end $$;
revoke all on function public.planilla_frecuencias_lista() from public, anon;
grant execute on function public.planilla_frecuencias_lista() to authenticated;

-- _frecuencia null = vuelve a la de la empresa.
create or replace function public.planilla_frecuencia_poner(_uid uuid, _frecuencia text)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id();
begin
  if not public.planilla_puedo('aprobar') then
    raise exception 'Solo quien aprueba la planilla cambia cada cuánto se paga' using errcode = '42501';
  end if;
  if not exists (select 1 from public.tenant_members m where m.tenant_id = t and m.user_id = _uid) then
    raise exception 'Esa persona no es de tu empresa' using errcode = '42501';
  end if;
  if _frecuencia is not null and _frecuencia not in ('semanal', 'catorcenal', 'quincenal', 'mensual') then
    raise exception 'Elige cada cuánto se le paga' using errcode = '22023';
  end if;
  if _frecuencia is null
     or _frecuencia = coalesce((select c.frecuencia from public.planilla_config c where c.tenant_id = t), 'quincenal') then
    delete from public.planilla_frecuencias f where f.tenant_id = t and f.user_id = _uid;
  else
    insert into public.planilla_frecuencias (tenant_id, user_id, frecuencia, puesto_por)
    values (t, _uid, _frecuencia, (select auth.uid()))
    on conflict (tenant_id, user_id) do update
      set frecuencia = excluded.frecuencia, puesto_por = excluded.puesto_por, puesto_at = now();
  end if;
end $$;
revoke all on function public.planilla_frecuencia_poner(uuid, text) from public, anon;
grant execute on function public.planilla_frecuencia_poner(uuid, text) to authenticated;

-- ─── 3. Pagar por horas ────────────────────────────────────────────────────────
create table if not exists public.planilla_pagos_horas (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  user_id     uuid not null references auth.users(id) on delete cascade,
  desde       date not null,
  hasta       date not null,
  horas_seg   integer not null default 0,
  extra_seg   integer not null default 0,
  total       numeric(14,2) not null check (total >= 0),
  moneda      text not null check (moneda ~ '^[A-Z]{3}$'),
  partes      jsonb not null default '[]'::jsonb,
  fecha       date not null,
  nota        text check (nota is null or char_length(nota) <= 200),
  creado_por  uuid,
  creado_at   timestamptz not null default now(),
  quitado_por uuid,
  quitado_at  timestamptz,
  check (hasta >= desde)
);
create index if not exists planilla_pagos_horas_persona on public.planilla_pagos_horas (tenant_id, user_id, desde, hasta);
alter table public.planilla_pagos_horas enable row level security;
revoke all on public.planilla_pagos_horas from anon, authenticated;

-- Lo que se le pagaría por horas a cada persona en esas fechas: solo lo trabajado y
-- lo que cuelga de las horas (extra, feriados, ausencias pagadas). Los bonos y
-- descuentos «de cada período» no entran: esos van en la planilla normal.
-- choque: 'pago_horas' = ya se le pagaron horas de esas fechas;
--         'planilla'   = esas fechas ya están en una planilla aprobada.
create or replace function public.planilla_horas_lineas(_tenant uuid, _desde date, _hasta date)
returns table(user_id uuid, nombre text, monto numeric, moneda text, horas_seg integer, extra_seg integer,
              total numeric, partes jsonb, falta text, choque text)
language sql stable security definer set search_path = public as $$
  select c.user_id, c.nombre, c.monto, c.moneda, c.horas_seg, c.extra_seg, z.total, z.partes, c.falta,
         case when exists (select 1 from public.planilla_pagos_horas h
                            where h.tenant_id = _tenant and h.user_id = c.user_id and h.quitado_at is null
                              and h.desde <= _hasta and h.hasta >= _desde) then 'pago_horas'
              when exists (select 1 from public.planilla_lineas l
                             join public.planilla_periodos pp on pp.id = l.periodo_id
                            where pp.tenant_id = _tenant and l.user_id = c.user_id
                              and pp.estado in ('aprobada', 'congelada', 'pagada')
                              and pp.desde <= _hasta and pp.hasta >= _desde) then 'planilla' end
    from public.planilla_calcular(_tenant, _desde, _hasta) c
    cross join lateral (
      select coalesce(sum((p ->> 'valor')::numeric), 0) as total, coalesce(jsonb_agg(p order by o), '[]'::jsonb) as partes
        from jsonb_array_elements(c.partes) with ordinality x(p, o)
       where p ->> 'que' not in ('ajuste', 'minimo')) z
   where c.tipo = 'hora';
$$;
revoke all on function public.planilla_horas_lineas(uuid, date, date) from public, anon, authenticated;

create or replace function public.planilla_horas_ver(_desde date, _hasta date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t uuid := public.current_tenant_id();
begin
  if not public.planilla_puedo('gestionar') then
    raise exception 'No tienes la opción de ver la planilla' using errcode = '42501';
  end if;
  if _desde is null or _hasta is null or _hasta < _desde or _hasta - _desde > 62 then
    raise exception 'Fechas no válidas' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'desde', _desde, 'hasta', _hasta,
    'terminado', _hasta < (now() at time zone 'America/Bogota')::date,
    'puedo_pagar', public.planilla_puedo('aprobar'),
    'lineas', coalesce((select jsonb_agg(to_jsonb(l) order by l.nombre)
                          from public.planilla_horas_lineas(t, _desde, _hasta) l
                         where l.horas_seg > 0 or l.total > 0), '[]'::jsonb));
end $$;
revoke all on function public.planilla_horas_ver(date, date) from public, anon;
grant execute on function public.planilla_horas_ver(date, date) to authenticated;

-- Paga (anota) las horas de esas fechas a las personas elegidas. Devuelve cuántas
-- se anotaron; a quien ya tenía esas fechas pagadas o no tiene nada que cobrar se le salta.
create or replace function public.planilla_horas_pagar(_uids uuid[], _desde date, _hasta date, _fecha date, _nota text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); n integer;
begin
  if not public.planilla_puedo('aprobar') then
    raise exception 'No tienes la opción de pagar' using errcode = '42501';
  end if;
  if _desde is null or _hasta is null or _hasta < _desde or _hasta - _desde > 62 then
    raise exception 'Fechas no válidas' using errcode = '22023';
  end if;
  if _hasta >= (now() at time zone 'America/Bogota')::date then
    raise exception 'Solo se pagan días que ya terminaron' using errcode = '22023';
  end if;
  if _fecha is null then raise exception 'Falta la fecha de pago' using errcode = '22023'; end if;
  if coalesce(array_length(_uids, 1), 0) = 0 then raise exception 'Elige a quién pagar' using errcode = '22023'; end if;
  if char_length(coalesce(_nota, '')) > 200 then raise exception 'Nota demasiado larga' using errcode = '22023'; end if;
  insert into public.planilla_pagos_horas (tenant_id, user_id, desde, hasta, horas_seg, extra_seg, total, moneda, partes, fecha, nota, creado_por)
  select t, l.user_id, _desde, _hasta, l.horas_seg, coalesce(l.extra_seg, 0), l.total, l.moneda, l.partes, _fecha,
         nullif(btrim(coalesce(_nota, '')), ''), (select auth.uid())
    from public.planilla_horas_lineas(t, _desde, _hasta) l
   where l.user_id = any(_uids) and l.choque is null and l.falta is null and l.total > 0;
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'No hay nada que pagar: esas personas no tienen horas en esas fechas o ya se les pagaron' using errcode = '22023';
  end if;
  return n;
end $$;
revoke all on function public.planilla_horas_pagar(uuid[], date, date, date, text) from public, anon;
grant execute on function public.planilla_horas_pagar(uuid[], date, date, date, text) to authenticated;

create or replace function public.planilla_horas_quitar(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.planilla_puedo('aprobar') then
    raise exception 'No tienes la opción de quitar un pago' using errcode = '42501';
  end if;
  update public.planilla_pagos_horas h set quitado_por = (select auth.uid()), quitado_at = now()
   where h.id = _id and h.tenant_id = public.current_tenant_id() and h.quitado_at is null;
  if not found then raise exception 'Ese pago no existe' using errcode = '22023'; end if;
end $$;
revoke all on function public.planilla_horas_quitar(uuid) from public, anon;
grant execute on function public.planilla_horas_quitar(uuid) to authenticated;

-- ─── 4. Pagado por persona ─────────────────────────────────────────────────────
alter table public.planilla_lineas
  add column if not exists pagada_at    timestamptz,
  add column if not exists pagada_por   uuid,
  add column if not exists pagada_fecha date,
  add column if not exists pagada_nota  text;

-- Ver la planilla de un período: solo la gente a la que se le paga con esa frecuencia.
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
      from public.planilla_calcular(t, _desde, _hasta) c
     where public.planilla_en_periodo(t, c.user_id, _desde, _hasta);
  end if;
  return jsonb_build_object(
    'desde', _desde, 'hasta', _hasta,
    'estado', coalesce(pp.estado, 'abierta'),
    'terminado', _hasta < (now() at time zone 'America/Bogota')::date,
    'pagada_fecha', pp.pagada_fecha, 'pagada_nota', pp.pagada_nota,
    'aprobada_at', pp.aprobada_at, 'pagada_at', pp.pagada_at,
    'ya_por_horas', coalesce((select jsonb_agg(distinct h.user_id) from public.planilla_pagos_horas h
                               where h.tenant_id = t and h.quitado_at is null and h.desde <= _hasta and h.hasta >= _desde), '[]'::jsonb),
    'lineas', _lineas);
end $$;
revoke all on function public.planilla_ver(date, date) from public, anon;
grant execute on function public.planilla_ver(date, date) to authenticated;

-- Avanzar un paso. Igual que antes, con tres cosas más: la foto guarda solo a la gente
-- de esa frecuencia; no se aprueba si a alguien ya se le pagaron por horas esas fechas;
-- y «pagada» deja pagada a cada persona que faltara.
create or replace function public.planilla_avanzar(_desde date, _hasta date, _a text, _fecha date default null, _nota text default null)
returns text language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid()); pp public.planilla_periodos; quien text;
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
    if exists (select 1 from public.planilla_calcular(t, _desde, _hasta) c
                where c.falta is not null and c.horas_seg > 0 and public.planilla_en_periodo(t, c.user_id, _desde, _hasta)) then
      raise exception 'Hay personas con horas y sin sueldo cargado. Carga su sueldo antes de aprobar.' using errcode = '22023';
    end if;
    select c.nombre into quien
      from public.planilla_calcular(t, _desde, _hasta) c
      join public.planilla_pagos_horas h on h.tenant_id = t and h.user_id = c.user_id and h.quitado_at is null
                                        and h.desde <= _hasta and h.hasta >= _desde
     where c.horas_seg > 0 and public.planilla_en_periodo(t, c.user_id, _desde, _hasta)
     order by c.nombre limit 1;
    if quien is not null then
      raise exception 'A % ya se le pagaron por horas días de este período. Quita ese pago o cámbiale cada cuánto se le paga.', quien using errcode = '22023';
    end if;
    delete from public.planilla_lineas where periodo_id = pp.id;
    insert into public.planilla_lineas (periodo_id, user_id, nombre, tipo, monto, moneda, horas_seg, dias, tardes, faltas, total, partes, falta, extra_seg)
    select pp.id, c.user_id, c.nombre, c.tipo, c.monto, c.moneda, c.horas_seg, c.dias, c.tardes, c.faltas, c.total, c.partes, c.falta, c.extra_seg
      from public.planilla_calcular(t, _desde, _hasta) c
     where public.planilla_en_periodo(t, c.user_id, _desde, _hasta);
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
    update public.planilla_lineas
       set pagada_at = now(), pagada_por = yo, pagada_fecha = _fecha, pagada_nota = nullif(btrim(coalesce(_nota, '')), '')
     where periodo_id = pp.id and pagada_at is null;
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

-- Marcar (o desmarcar) pagada a UNA persona en un período congelado. Cuando la última
-- queda pagada, el período pasa a «pagada»; si se desmarca una, vuelve a «congelada».
create or replace function public.planilla_linea_pagar(_desde date, _hasta date, _uid uuid, _pagada boolean, _fecha date default null, _nota text default null)
returns text language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid()); pp public.planilla_periodos;
begin
  if not public.planilla_puedo('aprobar') then
    raise exception 'No tienes la opción de marcar pagos' using errcode = '42501';
  end if;
  select * into pp from public.planilla_periodos x
   where x.tenant_id = t and x.desde = _desde and x.hasta = _hasta for update;
  if pp.id is null or pp.estado not in ('congelada', 'pagada') then
    raise exception 'Primero hay que congelar la planilla de ese período' using errcode = '22023';
  end if;
  if not exists (select 1 from public.planilla_lineas l where l.periodo_id = pp.id and l.user_id = _uid) then
    raise exception 'Esa persona no está en la planilla de ese período' using errcode = '22023';
  end if;
  if coalesce(_pagada, true) then
    if _fecha is null then raise exception 'Falta la fecha de pago' using errcode = '22023'; end if;
    if char_length(coalesce(_nota, '')) > 200 then raise exception 'Nota demasiado larga' using errcode = '22023'; end if;
    update public.planilla_lineas
       set pagada_at = now(), pagada_por = yo, pagada_fecha = _fecha, pagada_nota = nullif(btrim(coalesce(_nota, '')), '')
     where periodo_id = pp.id and user_id = _uid;
    if not exists (select 1 from public.planilla_lineas l
                    where l.periodo_id = pp.id and l.pagada_at is null and coalesce(l.total, 0) > 0) then
      update public.planilla_periodos
         set estado = 'pagada', pagada_por = yo, pagada_at = now(),
             pagada_fecha = (select max(l.pagada_fecha) from public.planilla_lineas l where l.periodo_id = pp.id)
       where id = pp.id and estado = 'congelada';
      return 'pagada';
    end if;
  else
    update public.planilla_lineas set pagada_at = null, pagada_por = null, pagada_fecha = null, pagada_nota = null
     where periodo_id = pp.id and user_id = _uid;
    update public.planilla_periodos
       set estado = 'congelada', pagada_por = null, pagada_at = null, pagada_fecha = null, pagada_nota = null
     where id = pp.id and estado = 'pagada';
  end if;
  return 'congelada';
end $$;
revoke all on function public.planilla_linea_pagar(date, date, uuid, boolean, date, text) from public, anon;
grant execute on function public.planilla_linea_pagar(date, date, uuid, boolean, date, text) to authenticated;

-- ─── 5. El registro y «Mi pago» también muestran los pagos por horas ───────────
create or replace function public.planilla_pagos()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t uuid := public.current_tenant_id();
begin
  if not public.planilla_puedo('gestionar') then
    raise exception 'No tienes la opción de ver la planilla' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'periodos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'desde', pp.desde, 'hasta', pp.hasta, 'estado', pp.estado,
               'pagada_fecha', pp.pagada_fecha, 'pagada_nota', pp.pagada_nota,
               'por', (select coalesce(nullif(btrim(q.full_name), ''), '—') from public.profiles q
                        where q.id = coalesce(pp.pagada_por, pp.congelada_por, pp.aprobada_por)),
               'personas', (select count(*) from public.planilla_lineas l where l.periodo_id = pp.id and l.total is not null),
               'pagadas', (select count(*) from public.planilla_lineas l where l.periodo_id = pp.id and l.total is not null and l.pagada_at is not null),
               'totales', coalesce((select jsonb_agg(jsonb_build_object('moneda', z.moneda, 'total', z.total, 'personas', z.n) order by z.moneda)
                                      from (select l.moneda, sum(l.total) as total, count(*) as n
                                              from public.planilla_lineas l
                                             where l.periodo_id = pp.id and l.total is not null and l.moneda is not null
                                             group by l.moneda) z), '[]'::jsonb))
             order by pp.desde desc)
        from (select * from public.planilla_periodos x
               where x.tenant_id = t and x.estado in ('aprobada', 'congelada', 'pagada')
               order by x.desde desc limit 60) pp), '[]'::jsonb),
    'unicos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', u.id, 'user_id', u.user_id,
               'persona', (select coalesce(nullif(btrim(p.full_name), ''), '—') from public.profiles p where p.id = u.user_id),
               'monto', u.monto, 'moneda', u.moneda, 'fecha', u.fecha, 'nota', u.nota,
               'por', (select coalesce(nullif(btrim(q.full_name), ''), '—') from public.profiles q where q.id = u.creado_por))
             order by u.fecha desc, u.creado_at desc)
        from (select * from public.planilla_pagos_unicos x where x.tenant_id = t order by x.fecha desc, x.creado_at desc limit 200) u), '[]'::jsonb),
    'por_horas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', h.id, 'user_id', h.user_id,
               'persona', (select coalesce(nullif(btrim(p.full_name), ''), '—') from public.profiles p where p.id = h.user_id),
               'desde', h.desde, 'hasta', h.hasta, 'horas_seg', h.horas_seg, 'total', h.total, 'moneda', h.moneda,
               'fecha', h.fecha, 'nota', h.nota,
               'por', (select coalesce(nullif(btrim(q.full_name), ''), '—') from public.profiles q where q.id = h.creado_por))
             order by h.fecha desc, h.creado_at desc)
        from (select * from public.planilla_pagos_horas x where x.tenant_id = t and x.quitado_at is null
               order by x.fecha desc, x.creado_at desc limit 200) h), '[]'::jsonb));
end $$;
revoke all on function public.planilla_pagos() from public, anon;
grant execute on function public.planilla_pagos() to authenticated;

create or replace function public.planilla_mia()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid());
        hoy date := (now() at time zone 'America/Bogota')::date; f text; d date; h date;
begin
  if not public.planilla_mia_puedo() then
    raise exception 'No tienes la opción de ver tu pago' using errcode = '42501';
  end if;
  f := public.planilla_frecuencia_de(t, yo);
  select p.desde, p.hasta into d, h from public.planilla_periodo_de(hoy, f) p;
  return jsonb_build_object(
    'frecuencia', f,
    'sueldo', (select to_jsonb(s) from public.planilla_sueldo_en(t, yo, hoy) s),
    'actual', jsonb_build_object('desde', d, 'hasta', h,
      'linea', (select to_jsonb(c) from public.planilla_calcular(t, d, h) c where c.user_id = yo)),
    'recibos', coalesce((
      select jsonb_agg(jsonb_build_object('desde', pp.desde, 'hasta', pp.hasta,
                                          'estado', case when l.pagada_at is not null then 'pagada' else pp.estado end,
                                          'pagada_fecha', coalesce(l.pagada_fecha, pp.pagada_fecha),
                                          'pagada_nota', coalesce(l.pagada_nota, pp.pagada_nota),
                                          'linea', to_jsonb(l) - 'periodo_id') order by pp.desde desc)
        from public.planilla_lineas l
        join public.planilla_periodos pp on pp.id = l.periodo_id and pp.tenant_id = t
       where l.user_id = yo and l.total is not null), '[]'::jsonb),
    'unicos', coalesce((
      select jsonb_agg(jsonb_build_object('id', u.id, 'monto', u.monto, 'moneda', u.moneda, 'fecha', u.fecha, 'nota', u.nota)
                       order by u.fecha desc)
        from public.planilla_pagos_unicos u where u.tenant_id = t and u.user_id = yo), '[]'::jsonb),
    'por_horas', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'desde', x.desde, 'hasta', x.hasta, 'horas_seg', x.horas_seg,
                                          'total', x.total, 'moneda', x.moneda, 'fecha', x.fecha, 'nota', x.nota, 'partes', x.partes)
                       order by x.fecha desc, x.creado_at desc)
        from public.planilla_pagos_horas x where x.tenant_id = t and x.user_id = yo and x.quitado_at is null), '[]'::jsonb));
end $$;
revoke all on function public.planilla_mia() from public, anon;
grant execute on function public.planilla_mia() to authenticated;
