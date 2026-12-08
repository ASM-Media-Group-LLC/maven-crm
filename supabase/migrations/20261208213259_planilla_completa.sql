-- PLANILLA · PARTE 2 («que quede completo», dueño 08/12/2026; muestra aprobada en
-- ?ver=horas&t=planilla&v=reglas|pagos y &t=mis-horas).
--
-- Lo que agrega, todo OPCIONAL y apagado por defecto (cada empresa decide):
--   · HORAS EXTRA: una regla por empresa — no hay / por día / por semana — con «si pasa
--     de N horas» y «se paga X veces su hora». Solo para quien cobra por hora. Apagada.
--   · SUELDO FIJO: el monto es AL MES (como en la muestra): el período paga su parte
--     (mensual entero, dos veces al mes la mitad, semanal 12/52). Opción «una falta
--     descuenta un día» (monto ÷ 30), apagada.
--   · SUMAS Y DESCUENTOS por persona (bono, auxilio, préstamo…): monto fijo o
--     porcentaje; una vez, cada período o la primera del mes. Primero los montos fijos
--     y después los porcentajes sobre lo que queda. Nunca deja a nadie bajo cero.
--   · PAGOS ÚNICOS (bono, viáticos, reembolso): se anotan; Maven no mueve dinero.
--   · REGISTRO DE PAGOS: los períodos aprobados/pagados y los pagos únicos.
--   · «MI PAGO»: cada persona ve sus horas del período, lo que lleva ganado y sus
--     recibos. Opción nueva de Posición N:planilla.mia, apagada en todas.
--
-- Regla de oro: en cada línea, la suma de las partes ES el total («que cuadre»).
-- No toca la nómina vieja ni nada que hoy use Kash. Idempotente.

-- ─── 1. La opción nueva en los catálogos ───────────────────────────────────────
do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.posiciones_funciones_catalogo'::regproc);
  if position('N:planilla.mia' in d) = 0 then
    if position('(''N:planilla.aprobar'',''Horarios y pausas''),' in d) = 0 then
      raise exception 'posiciones_funciones_catalogo cambió: no se encuentra N:planilla.aprobar';
    end if;
    execute replace(d, '(''N:planilla.aprobar'',''Horarios y pausas''),',
      '(''N:planilla.aprobar'',''Horarios y pausas''),' || chr(10) ||
      '(''N:planilla.mia'',''Horarios y pausas''),');
  end if;
  d := pg_get_functiondef('public.posicion_clave_valida'::regproc);
  if position('N:planilla.mia' in d) = 0 then
    if position('''N:planilla.aprobar'',' in d) = 0 then
      raise exception 'posicion_clave_valida cambió: no se encuentra N:planilla.aprobar';
    end if;
    execute replace(d, '''N:planilla.aprobar'',', '''N:planilla.aprobar'',''N:planilla.mia'',');
  end if;
end
$mig$;

-- ─── 2. Tablas ─────────────────────────────────────────────────────────────────
alter table public.planilla_config
  add column if not exists extra_modo text not null default 'no' check (extra_modo in ('no', 'dia', 'semana')),
  add column if not exists extra_desde_h numeric(5,2) not null default 8 check (extra_desde_h > 0 and extra_desde_h <= 168),
  add column if not exists extra_factor numeric(4,2) not null default 1.5 check (extra_factor >= 1 and extra_factor <= 5),
  add column if not exists fijo_descuenta_falta boolean not null default false;

alter table public.planilla_lineas add column if not exists extra_seg integer not null default 0;

create table if not exists public.planilla_sumas (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null,
  user_id    uuid not null references auth.users(id) on delete cascade,
  nombre     text not null check (length(btrim(nombre)) between 1 and 80),
  signo      text not null check (signo in ('suma', 'resta')),
  como       text not null check (como in ('monto', 'porcentaje')),
  monto      numeric(14,2) not null check (monto > 0),
  cuando     text not null check (cuando in ('una', 'cada', 'primera_mes')),
  desde      date not null,
  hasta      date,
  creado_por uuid, creado_at timestamptz not null default now(),
  quitado_por uuid, quitado_at timestamptz,
  check (como = 'monto' or monto <= 100),
  check (hasta is null or hasta >= desde)
);
create index if not exists planilla_sumas_persona on public.planilla_sumas (tenant_id, user_id);

create table if not exists public.planilla_pagos_unicos (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null,
  user_id    uuid not null references auth.users(id) on delete cascade,
  monto      numeric(14,2) not null check (monto > 0),
  moneda     text not null check (moneda ~ '^[A-Z]{3}$'),
  fecha      date not null,
  nota       text not null check (length(btrim(nota)) between 1 and 200),
  creado_por uuid, creado_at timestamptz not null default now()
);
create index if not exists planilla_pagos_unicos_tenant on public.planilla_pagos_unicos (tenant_id, fecha desc);

alter table public.planilla_sumas enable row level security;
alter table public.planilla_pagos_unicos enable row level security;
revoke all on public.planilla_sumas, public.planilla_pagos_unicos from anon, authenticated;

-- ─── 3. Ajustes de la empresa (ahora con las reglas) ───────────────────────────
drop function if exists public.planilla_ajustes();
create function public.planilla_ajustes()
returns table(frecuencia text, dias_revision integer, moneda text, puedo_gestionar boolean, puedo_aprobar boolean,
              extra_modo text, extra_desde_h numeric, extra_factor numeric, fijo_descuenta_falta boolean)
language sql stable security definer set search_path = public as $$
  select coalesce(c.frecuencia, 'quincenal'), coalesce(c.dias_revision, 2), coalesce(c.moneda, 'USD'),
         public.planilla_puedo('gestionar'), public.planilla_puedo('aprobar'),
         coalesce(c.extra_modo, 'no'), coalesce(c.extra_desde_h, 8), coalesce(c.extra_factor, 1.5),
         coalesce(c.fijo_descuenta_falta, false)
    from (select public.current_tenant_id() as t) x
    left join public.planilla_config c on c.tenant_id = x.t
   where public.planilla_puedo('gestionar');
$$;
revoke all on function public.planilla_ajustes() from public, anon;
grant execute on function public.planilla_ajustes() to authenticated;

-- Las reglas: solo quien aprueba. (Cada cuánto se paga sigue en planilla_ajustes_poner.)
create or replace function public.planilla_reglas_poner(_extra_modo text, _extra_desde_h numeric, _extra_factor numeric, _fijo_descuenta_falta boolean)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id();
begin
  if not public.planilla_puedo('aprobar') then
    raise exception 'Solo quien aprueba la planilla cambia las reglas' using errcode = '42501';
  end if;
  if _extra_modo not in ('no', 'dia', 'semana') or _extra_desde_h is null or _extra_desde_h <= 0 or _extra_desde_h > 168
     or _extra_factor is null or _extra_factor < 1 or _extra_factor > 5 then
    raise exception 'Revisa las horas y cuánto se paga la extra' using errcode = '22023';
  end if;
  insert into public.planilla_config (tenant_id, extra_modo, extra_desde_h, extra_factor, fijo_descuenta_falta, cambiado_por)
  values (t, _extra_modo, _extra_desde_h, _extra_factor, coalesce(_fijo_descuenta_falta, false), (select auth.uid()))
  on conflict (tenant_id) do update
    set extra_modo = excluded.extra_modo, extra_desde_h = excluded.extra_desde_h, extra_factor = excluded.extra_factor,
        fijo_descuenta_falta = excluded.fijo_descuenta_falta, cambiado_por = excluded.cambiado_por, cambiado_at = now();
end $$;
revoke all on function public.planilla_reglas_poner(text, numeric, numeric, boolean) from public, anon;
grant execute on function public.planilla_reglas_poner(text, numeric, numeric, boolean) to authenticated;

-- ─── 4. El cálculo (reemplaza al de la parte 1) ────────────────────────────────
-- Por hora: cada día con la tarifa que valía ESE día. La extra (si la empresa la
-- encendió) se cuenta por día o por semana de lunes a domingo —mirando la semana
-- entera aunque empiece antes del período— y se paga tarifa × factor.
-- Fijo: la parte del mes que toca al período; opcionalmente menos un día por falta.
-- Después las sumas y descuentos: montos fijos primero, porcentajes sobre lo que queda.
-- total = suma de partes, siempre (si un descuento lo bajaría de cero, sale la parte
-- «minimo» que lo deja en cero).
drop function if exists public.planilla_calcular(uuid, date, date);
create function public.planilla_calcular(_tenant uuid, _desde date, _hasta date)
returns table(user_id uuid, nombre text, tipo text, monto numeric, moneda text,
              horas_seg integer, dias integer, tardes integer, faltas integer,
              total numeric, partes jsonb, falta text, extra_seg integer)
language sql stable security definer set search_path = public as $$
  with cfg as (
    select coalesce(c.frecuencia, 'quincenal') as frecuencia, coalesce(c.extra_modo, 'no') as extra_modo,
           round(coalesce(c.extra_desde_h, 8) * 3600)::int as lim, coalesce(c.extra_factor, 1.5) as factor,
           coalesce(c.fijo_descuenta_falta, false) as desc_falta
      from (select 1) x left join public.planilla_config c on c.tenant_id = _tenant
  ), gente as (
    select p.id as uid, coalesce(nullif(btrim(p.full_name), ''), '—') as nombre
      from public.tenant_members m
      join public.profiles p on p.id = m.user_id and p.deleted_at is null
     where m.tenant_id = _tenant
  ), semana as (                         -- la semana entera, para el acumulado
    select h.user_id as uid, h.dia, h.a_pagar_seg, h.estado,
           sum(h.a_pagar_seg) over (partition by h.user_id, date_trunc('week', h.dia) order by h.dia)::int as acum
      from public.horas_dia h
      join gente g on g.uid = h.user_id
     where h.dia between date_trunc('week', _desde)::date and _hasta
  ), dias as (
    select w.uid, w.dia, w.a_pagar_seg, w.estado, s.tipo, s.monto, s.moneda,
           case when s.tipo is distinct from 'hora' then 0
                when cfg.extra_modo = 'dia' then greatest(0, w.a_pagar_seg - cfg.lim)
                when cfg.extra_modo = 'semana' then greatest(0, least(w.a_pagar_seg, w.acum - cfg.lim))
                else 0 end as extra
      from semana w cross join cfg
      left join lateral public.planilla_sueldo_en(_tenant, w.uid, w.dia) s on true
     where w.dia between _desde and _hasta
  ), tramos as (                         -- horas por cada tarifa distinta
    select d.uid, d.monto, d.moneda,
           (sum(d.a_pagar_seg) - sum(d.extra))::int as seg_n, sum(d.extra)::int as seg_x,
           round((sum(d.a_pagar_seg) - sum(d.extra)) / 3600.0 * d.monto, 2) as valor_n,
           round(sum(d.extra) / 3600.0 * d.monto * (select factor from cfg), 2) as valor_x
      from dias d where d.tipo = 'hora'
     group by d.uid, d.monto, d.moneda
  ), suma as (
    select d.uid, sum(d.a_pagar_seg)::int as seg, sum(d.extra)::int as extra,
           count(*) filter (where d.a_pagar_seg > 0)::int as dias,
           count(*) filter (where d.estado = 'tarde')::int as tardes,
           count(*) filter (where d.estado = 'falto')::int as faltas
      from dias d group by d.uid
  ), base as (
    select g.uid, g.nombre, v.tipo, v.monto, v.moneda,
           coalesce(s.seg, 0) as seg, coalesce(s.extra, 0) as extra, coalesce(s.dias, 0) as dias,
           coalesce(s.tardes, 0) as tardes, coalesce(s.faltas, 0) as faltas,
           case when v.tipo = 'fijo' then
                  round(case cfg.frecuencia when 'mensual' then v.monto when 'quincenal' then v.monto / 2 else v.monto * 12 / 52 end, 2)
                end as cuota,
           case when v.tipo = 'fijo' and cfg.desc_falta and coalesce(s.faltas, 0) > 0 then
                  -least(round(case cfg.frecuencia when 'mensual' then v.monto when 'quincenal' then v.monto / 2 else v.monto * 12 / 52 end, 2),
                         round(v.monto / 30 * s.faltas, 2))
                end as desc_faltas,
           case when v.tipo is null then 'sin_sueldo'
                when v.tipo = 'hora' and exists (select 1 from dias d where d.uid = g.uid and d.tipo is null and d.a_pagar_seg > 0)
                  then 'sueldo_empieza_despues'
                when v.tipo = 'hora' and (select count(distinct t.moneda) from tramos t where t.uid = g.uid) > 1
                  then 'dos_monedas' end as falta
      from gente g cross join cfg
      left join suma s on s.uid = g.uid
      left join lateral public.planilla_sueldo_en(_tenant, g.uid, _hasta) v on true
     where s.uid is not null or v.tipo is not null
  ), ganado as (
    select b.*,
           case when b.tipo is null then null
                when b.tipo = 'fijo' then b.cuota + coalesce(b.desc_faltas, 0)
                else coalesce((select sum(t.valor_n + t.valor_x) from tramos t where t.uid = b.uid), 0) end as ganado,
           case when b.tipo = 'fijo' then
                  jsonb_build_array(jsonb_build_object('que', 'fijo', 'valor', b.cuota))
                  || case when b.desc_faltas is not null
                          then jsonb_build_array(jsonb_build_object('que', 'falta_fijo', 'dias', b.faltas, 'valor', b.desc_faltas))
                          else '[]'::jsonb end
                else coalesce((select jsonb_agg(x.parte order by x.orden) from (
                       select t.monto * 10 as orden, jsonb_build_object('que', 'horas', 'seg', t.seg_n, 'tarifa', t.monto, 'valor', t.valor_n) as parte
                         from tramos t where t.uid = b.uid and (t.seg_n > 0 or t.seg_x = 0)
                       union all
                       select t.monto * 10 + 1, jsonb_build_object('que', 'extra', 'seg', t.seg_x, 'tarifa', t.monto, 'factor', (select factor from cfg), 'valor', t.valor_x)
                         from tramos t where t.uid = b.uid and t.seg_x > 0) x), '[]'::jsonb) end as partes0
      from base b
  ), aplican as (                        -- las sumas y descuentos que tocan a este período
    select a.*, g.ganado
      from ganado g
      join public.planilla_sumas a on a.tenant_id = _tenant and a.user_id = g.uid and a.quitado_at is null
     where g.tipo is not null and (g.seg > 0 or g.tipo = 'fijo')
       and case a.cuando
             when 'una' then a.desde between _desde and _hasta
             when 'cada' then a.desde <= _hasta and (a.hasta is null or a.hasta >= _desde)
             else a.desde <= _hasta and (a.hasta is null or a.hasta >= _desde)
                  and date_trunc('month', _hasta)::date >= _desde end
  ), fijos as (
    select a.user_id as uid, sum(case a.signo when 'suma' then a.monto else -a.monto end) as total,
           jsonb_agg(jsonb_build_object('que', 'ajuste', 'id', a.id, 'nombre', a.nombre,
                                        'valor', case a.signo when 'suma' then a.monto else -a.monto end)
                     order by a.creado_at, a.id) as partes
      from aplican a where a.como = 'monto' group by a.user_id
  ), pct as (
    select a.user_id as uid,
           sum(round(greatest(0, a.ganado + coalesce(f.total, 0)) * a.monto / 100, 2) * case a.signo when 'suma' then 1 else -1 end) as total,
           jsonb_agg(jsonb_build_object('que', 'ajuste', 'id', a.id, 'nombre', a.nombre, 'pct', a.monto,
                                        'valor', round(greatest(0, a.ganado + coalesce(f.total, 0)) * a.monto / 100, 2) * case a.signo when 'suma' then 1 else -1 end)
                     order by a.creado_at, a.id) as partes
      from aplican a left join fijos f on f.uid = a.user_id
     where a.como = 'porcentaje' group by a.user_id
  ), fin as (
    select g.*, g.ganado + coalesce(f.total, 0) + coalesce(p.total, 0) as bruto,
           g.partes0 || coalesce(f.partes, '[]'::jsonb) || coalesce(p.partes, '[]'::jsonb) as partes1
      from ganado g left join fijos f on f.uid = g.uid left join pct p on p.uid = g.uid
  )
  select f.uid, f.nombre, f.tipo, f.monto, f.moneda, f.seg, f.dias, f.tardes, f.faltas,
         case when f.tipo is null then null else greatest(0, f.bruto) end,
         case when f.tipo is not null and f.bruto < 0
              then f.partes1 || jsonb_build_array(jsonb_build_object('que', 'minimo', 'valor', -f.bruto))
              else f.partes1 end,
         f.falta, f.extra
    from fin f;
$$;
revoke all on function public.planilla_calcular(uuid, date, date) from public, anon, authenticated;

-- ─── 5. Aprobar guarda también la extra (el resto igual que en la parte 1) ─────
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
    insert into public.planilla_lineas (periodo_id, user_id, nombre, tipo, monto, moneda, horas_seg, dias, tardes, faltas, total, partes, falta, extra_seg)
    select pp.id, c.user_id, c.nombre, c.tipo, c.monto, c.moneda, c.horas_seg, c.dias, c.tardes, c.faltas, c.total, c.partes, c.falta, c.extra_seg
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

-- ─── 6. Sumas y descuentos ─────────────────────────────────────────────────────
create or replace function public.planilla_sumas_lista()
returns table(id uuid, user_id uuid, persona text, nombre text, signo text, como text, monto numeric,
              cuando text, desde date, hasta date, creado_at timestamptz, por text)
language plpgsql stable security definer set search_path = public as $$
declare t uuid := public.current_tenant_id();
begin
  if not public.planilla_puedo('gestionar') then
    raise exception 'No tienes la opción de ver la planilla' using errcode = '42501';
  end if;
  return query
  select a.id, a.user_id, coalesce(nullif(btrim(p.full_name), ''), '—'), a.nombre, a.signo, a.como, a.monto,
         a.cuando, a.desde, a.hasta, a.creado_at,
         (select coalesce(nullif(btrim(q.full_name), ''), '—') from public.profiles q where q.id = a.creado_por)
    from public.planilla_sumas a
    join public.profiles p on p.id = a.user_id
   where a.tenant_id = t and a.quitado_at is null
   order by a.creado_at desc;
end $$;
revoke all on function public.planilla_sumas_lista() from public, anon;
grant execute on function public.planilla_sumas_lista() to authenticated;

-- Una suma o descuento para una o varias personas. Nadie se pone uno a sí mismo
-- (salvo el Dueño) ni toca un período ya aprobado.
create or replace function public.planilla_suma_poner(_uids uuid[], _nombre text, _signo text, _como text, _monto numeric,
                                                      _cuando text, _desde date, _hasta date default null)
returns integer language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid()); n integer;
begin
  if not public.planilla_puedo('gestionar') then
    raise exception 'No tienes la opción de trabajar la planilla' using errcode = '42501';
  end if;
  if _uids is null or cardinality(_uids) = 0 then
    raise exception 'Elige al menos una persona' using errcode = '22023';
  end if;
  if yo = any(_uids) and not public.es_dueno(yo) then
    raise exception 'Nadie se pone un bono o un descuento a sí mismo' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(_uids) u where not exists (select 1 from public.tenant_members m where m.user_id = u and m.tenant_id = t)) then
    raise exception 'Alguna de esas personas no es de esta empresa' using errcode = '42501';
  end if;
  if _signo not in ('suma', 'resta') or _como not in ('monto', 'porcentaje') or _cuando not in ('una', 'cada', 'primera_mes')
     or _monto is null or _monto <= 0 or (_como = 'porcentaje' and _monto > 100)
     or _desde is null or (_hasta is not null and _hasta < _desde)
     or length(btrim(coalesce(_nombre, ''))) not between 1 and 80 then
    raise exception 'Revisa el nombre, el monto y las fechas' using errcode = '22023';
  end if;
  if exists (select 1 from public.planilla_periodos pp
              where pp.tenant_id = t and pp.estado in ('aprobada', 'congelada', 'pagada') and pp.hasta >= _desde) then
    raise exception 'Esa fecha cae en una planilla ya aprobada. Elige una fecha posterior.' using errcode = '22023';
  end if;
  insert into public.planilla_sumas (tenant_id, user_id, nombre, signo, como, monto, cuando, desde, hasta, creado_por)
  select t, u, btrim(_nombre), _signo, _como, round(_monto, 2), _cuando, _desde, case when _cuando = 'una' then null else _hasta end, yo
    from (select distinct u from unnest(_uids) u) x;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.planilla_suma_poner(uuid[], text, text, text, numeric, text, date, date) from public, anon;
grant execute on function public.planilla_suma_poner(uuid[], text, text, text, numeric, text, date, date) to authenticated;

-- Quitar: no se borra (queda quién y cuándo). Lo ya aprobado no cambia (es una foto).
create or replace function public.planilla_suma_quitar(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid()); a public.planilla_sumas;
begin
  if not public.planilla_puedo('gestionar') then
    raise exception 'No tienes la opción de trabajar la planilla' using errcode = '42501';
  end if;
  select * into a from public.planilla_sumas x where x.id = _id and x.tenant_id = t and x.quitado_at is null;
  if a.id is null then
    raise exception 'Ese ajuste ya no existe' using errcode = '22023';
  end if;
  if a.user_id = yo and not public.es_dueno(yo) then
    raise exception 'Nadie se quita un descuento a sí mismo' using errcode = '42501';
  end if;
  update public.planilla_sumas set quitado_at = now(), quitado_por = yo where id = _id;
end $$;
revoke all on function public.planilla_suma_quitar(uuid) from public, anon;
grant execute on function public.planilla_suma_quitar(uuid) to authenticated;

-- ─── 7. Pagos únicos y registro de pagos ───────────────────────────────────────
create or replace function public.planilla_pago_unico_poner(_uids uuid[], _monto numeric, _moneda text, _fecha date, _nota text)
returns integer language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid()); n integer;
begin
  if not public.planilla_puedo('aprobar') then
    raise exception 'Solo quien aprueba la planilla anota pagos' using errcode = '42501';
  end if;
  if _uids is null or cardinality(_uids) = 0 then
    raise exception 'Elige al menos una persona' using errcode = '22023';
  end if;
  if yo = any(_uids) and not public.es_dueno(yo) then
    raise exception 'Nadie se anota un pago a sí mismo' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(_uids) u where not exists (select 1 from public.tenant_members m where m.user_id = u and m.tenant_id = t)) then
    raise exception 'Alguna de esas personas no es de esta empresa' using errcode = '42501';
  end if;
  if _monto is null or _monto <= 0 or _fecha is null or coalesce(upper(btrim(_moneda)), '') !~ '^[A-Z]{3}$'
     or length(btrim(coalesce(_nota, ''))) not between 1 and 200 then
    raise exception 'Revisa el monto, la moneda, la fecha y la nota' using errcode = '22023';
  end if;
  insert into public.planilla_pagos_unicos (tenant_id, user_id, monto, moneda, fecha, nota, creado_por)
  select t, u, round(_monto, 2), upper(btrim(_moneda)), _fecha, btrim(_nota), yo
    from (select distinct u from unnest(_uids) u) x;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.planilla_pago_unico_poner(uuid[], numeric, text, date, text) from public, anon;
grant execute on function public.planilla_pago_unico_poner(uuid[], numeric, text, date, text) to authenticated;

-- El registro: períodos desde «aprobada» (con sus totales por moneda, de la foto) y
-- los pagos únicos. Lo más nuevo arriba.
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
        from (select * from public.planilla_pagos_unicos x where x.tenant_id = t order by x.fecha desc, x.creado_at desc limit 200) u), '[]'::jsonb));
end $$;
revoke all on function public.planilla_pagos() from public, anon;
grant execute on function public.planilla_pagos() to authenticated;

-- ─── 8. «Mi pago»: lo de uno mismo ─────────────────────────────────────────────
create or replace function public.planilla_mia_puedo()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select auth.uid()) is not null and public.current_tenant_id() is not null
    and (public.es_dueno((select auth.uid())) or public.tiene_funcion((select auth.uid()), 'N:planilla.mia')), false);
$$;
revoke all on function public.planilla_mia_puedo() from public, anon;
grant execute on function public.planilla_mia_puedo() to authenticated;

-- El período en que cae un día, según cada cuánto paga la empresa.
create or replace function public.planilla_periodo_de(_dia date, _frecuencia text)
returns table(desde date, hasta date) language sql immutable set search_path = public as $$
  select case _frecuencia
           when 'mensual' then date_trunc('month', _dia)::date
           when 'quincenal' then case when extract(day from _dia) <= 15 then date_trunc('month', _dia)::date
                                      else date_trunc('month', _dia)::date + 15 end
           else date_trunc('week', _dia)::date end,
         case _frecuencia
           when 'mensual' then (date_trunc('month', _dia) + interval '1 month - 1 day')::date
           when 'quincenal' then case when extract(day from _dia) <= 15 then date_trunc('month', _dia)::date + 14
                                      else (date_trunc('month', _dia) + interval '1 month - 1 day')::date end
           else date_trunc('week', _dia)::date + 6 end;
$$;
revoke all on function public.planilla_periodo_de(date, text) from public, anon, authenticated;

-- Mi sueldo de hoy, lo que llevo en el período que corre (en vivo) y mis recibos
-- (de las fotos aprobadas) y pagos únicos. Solo lo propio.
create or replace function public.planilla_mia()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); yo uuid := (select auth.uid());
        hoy date := (now() at time zone 'America/Bogota')::date; f text; d date; h date;
begin
  if not public.planilla_mia_puedo() then
    raise exception 'No tienes la opción de ver tu pago' using errcode = '42501';
  end if;
  select coalesce((select c.frecuencia from public.planilla_config c where c.tenant_id = t), 'quincenal') into f;
  select p.desde, p.hasta into d, h from public.planilla_periodo_de(hoy, f) p;
  return jsonb_build_object(
    'sueldo', (select to_jsonb(s) from public.planilla_sueldo_en(t, yo, hoy) s),
    'actual', jsonb_build_object('desde', d, 'hasta', h,
      'linea', (select to_jsonb(c) from public.planilla_calcular(t, d, h) c where c.user_id = yo)),
    'recibos', coalesce((
      select jsonb_agg(jsonb_build_object('desde', pp.desde, 'hasta', pp.hasta, 'estado', pp.estado,
                                          'pagada_fecha', pp.pagada_fecha, 'pagada_nota', pp.pagada_nota,
                                          'linea', to_jsonb(l) - 'periodo_id') order by pp.desde desc)
        from public.planilla_lineas l
        join public.planilla_periodos pp on pp.id = l.periodo_id and pp.tenant_id = t
       where l.user_id = yo and l.total is not null), '[]'::jsonb),
    'unicos', coalesce((
      select jsonb_agg(jsonb_build_object('id', u.id, 'monto', u.monto, 'moneda', u.moneda, 'fecha', u.fecha, 'nota', u.nota)
                       order by u.fecha desc)
        from public.planilla_pagos_unicos u where u.tenant_id = t and u.user_id = yo), '[]'::jsonb));
end $$;
revoke all on function public.planilla_mia() from public, anon;
grant execute on function public.planilla_mia() to authenticated;
