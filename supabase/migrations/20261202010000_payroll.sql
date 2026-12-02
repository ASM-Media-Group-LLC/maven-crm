-- PAYROLL (NÓMINA) PARA CUALQUIER EMPRESA (Alvaro, 01/12/2026).
--
-- Decisiones de Alvaro:
--  · Maven CALCULA y EXPORTA; el dinero lo manda la empresa desde su banco.
--  · Cada persona cobra FIJO por período o POR HORA. Las horas salen solas del turno
--    en Maven (cowork_tiempo_segmentos: cuentan activo, meet y sin_conexion, la misma
--    regla que lib/coworkTiempoRegla.cuentaComoTrabajo). Las horas que pasan del tope
--    semanal se pagan con el recargo que ponga la empresa.
--  · Sirve para cualquier país: cada empresa elige su moneda y arma sus reglas
--    (descuentos, bonos y aportes de la empresa, en % o monto fijo). Maven no calcula
--    las leyes de un país.
--  · La prepara quien tenga «Finanzas → Nómina» en su puesto (contador, encargado…);
--    la APRUEBA quien tenga la función «N:nomina.aprobar» en su puesto (si los puestos
--    no deciden, el dueño o un admin). Recién aprobada, cada persona ve su recibo.
--
-- Todo va por empresa (tenant_id = current_tenant_id()). Reemplaza al prototipo de
-- payroll_periods / payroll_details, que nunca tuvo filas (no se toca: queda quieto).

-- ── Permisos ─────────────────────────────────────────────────────────────────
create or replace function public.nomina_puede_preparar(_uid uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.can_use_module_function(_uid, 'Finanzas', 'Nómina'), false);
$$;

create or replace function public.nomina_puede_aprobar(_uid uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.posicion_decision(_uid, 'N:nomina.aprobar'), public.es_admin_o_dueno(_uid), false);
$$;

revoke all on function public.nomina_puede_preparar(uuid) from public, anon;
revoke all on function public.nomina_puede_aprobar(uuid) from public, anon;
grant execute on function public.nomina_puede_preparar(uuid) to authenticated;
grant execute on function public.nomina_puede_aprobar(uuid) to authenticated;

-- La función nueva se puede guardar en un puesto (Ajustes → Posiciones).
do $$
declare def text;
begin
  def := pg_get_functiondef('public.posicion_clave_valida(text)'::regprocedure);
  if position('N:nomina.aprobar' in def) = 0 then
    if position('''HR|Anuncios'']' in def) = 0 then
      raise exception 'posicion_clave_valida cambió de forma: revisar a mano';
    end if;
    execute replace(def, '''HR|Anuncios'']', '''HR|Anuncios'',''N:nomina.aprobar'']');
  end if;
end $$;

-- ── Ajustes de la empresa ───────────────────────────────────────────────────
create table if not exists public.nomina_ajustes (
  tenant_id        uuid primary key references public.tenants(id) on delete cascade,
  moneda           text not null default 'USD' check (moneda ~ '^[A-Z]{3}$'),
  frecuencia       text not null default 'mensual' check (frecuencia in ('semanal', 'quincenal', 'mensual')),
  horas_semana     numeric(5,2) not null default 40 check (horas_semana > 0 and horas_semana <= 168),
  recargo_extra    numeric(5,2) not null default 1.5 check (recargo_extra >= 1 and recargo_extra <= 5),
  zona_horaria     text not null default 'America/Bogota',
  updated_at       timestamptz not null default now()
);

-- Reglas: bono (suma al bruto), descuento (resta del neto), aporte de la empresa
-- (costo de la empresa, no se le descuenta a la persona).
create table if not exists public.nomina_reglas (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  nombre     text not null check (char_length(nombre) between 1 and 80),
  tipo       text not null check (tipo in ('bono', 'descuento', 'aporte_empresa')),
  calculo    text not null check (calculo in ('porcentaje', 'monto')),
  valor      numeric(14,4) not null check (valor >= 0),
  activa     boolean not null default true,
  orden      int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_nomina_reglas_tenant on public.nomina_reglas(tenant_id);

-- Cómo cobra cada persona.
create table if not exists public.nomina_personas (
  tenant_id    uuid not null references public.tenants(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  tipo_pago    text not null check (tipo_pago in ('fijo', 'hora')),
  -- fijo: monto por período · hora: tarifa por hora.
  monto        numeric(14,2) not null check (monto >= 0),
  paga_extras  boolean not null default true,
  activa       boolean not null default true,
  -- Para el archivo del banco (número de cuenta o referencia que use la empresa).
  cuenta_pago  text check (cuenta_pago is null or char_length(cuenta_pago) <= 80),
  updated_at   timestamptz not null default now(),
  primary key (tenant_id, user_id)
);

-- ── Períodos y recibos ──────────────────────────────────────────────────────
create table if not exists public.nomina_periodos (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  desde          date not null,
  hasta          date not null,
  estado         text not null default 'borrador' check (estado in ('borrador', 'aprobado', 'pagado')),
  moneda         text not null default 'USD',
  total_bruto    numeric(16,2) not null default 0,
  total_neto     numeric(16,2) not null default 0,
  total_aportes  numeric(16,2) not null default 0,
  personas       int not null default 0,
  calculado_at   timestamptz,
  preparado_por  uuid references auth.users(id) on delete set null,
  aprobado_por   uuid references auth.users(id) on delete set null,
  aprobado_at    timestamptz,
  pagado_at      timestamptz,
  created_at     timestamptz not null default now(),
  check (hasta >= desde and hasta - desde <= 62)
);
create index if not exists idx_nomina_periodos_tenant on public.nomina_periodos(tenant_id, desde desc);

create table if not exists public.nomina_recibos (
  id                uuid primary key default gen_random_uuid(),
  periodo_id        uuid not null references public.nomina_periodos(id) on delete cascade,
  tenant_id         uuid not null references public.tenants(id) on delete cascade,
  user_id           uuid not null references auth.users(id) on delete cascade,
  nombre            text,
  tipo_pago         text not null,
  tarifa            numeric(14,2) not null default 0,
  horas_normales    numeric(10,2) not null default 0,
  horas_extra       numeric(10,2) not null default 0,
  pago_base         numeric(14,2) not null default 0,
  pago_extras       numeric(14,2) not null default 0,
  bonos             jsonb not null default '[]'::jsonb,
  descuentos        jsonb not null default '[]'::jsonb,
  aportes_empresa   jsonb not null default '[]'::jsonb,
  ajuste            numeric(14,2) not null default 0,
  nota              text check (nota is null or char_length(nota) <= 300),
  bruto             numeric(14,2) not null default 0,
  total_descuentos  numeric(14,2) not null default 0,
  total_aportes     numeric(14,2) not null default 0,
  neto              numeric(14,2) not null default 0,
  cuenta_pago       text,
  unique (periodo_id, user_id)
);
create index if not exists idx_nomina_recibos_user on public.nomina_recibos(user_id);

-- ── RLS ─────────────────────────────────────────────────────────────────────
alter table public.nomina_ajustes enable row level security;
alter table public.nomina_reglas enable row level security;
alter table public.nomina_personas enable row level security;
alter table public.nomina_periodos enable row level security;
alter table public.nomina_recibos enable row level security;

create policy "nomina ajustes" on public.nomina_ajustes for all
  using (tenant_id = public.current_tenant_id() and public.nomina_puede_preparar((select auth.uid())))
  with check (tenant_id = public.current_tenant_id() and public.nomina_puede_preparar((select auth.uid())));
create policy "nomina reglas" on public.nomina_reglas for all
  using (tenant_id = public.current_tenant_id() and public.nomina_puede_preparar((select auth.uid())))
  with check (tenant_id = public.current_tenant_id() and public.nomina_puede_preparar((select auth.uid())));
create policy "nomina personas" on public.nomina_personas for all
  using (tenant_id = public.current_tenant_id() and public.nomina_puede_preparar((select auth.uid())))
  with check (tenant_id = public.current_tenant_id() and public.nomina_puede_preparar((select auth.uid())));

-- Períodos: se leen y se crean/borran en borrador; los cambios de estado van por RPC.
create policy "nomina periodos ver" on public.nomina_periodos for select
  using (tenant_id = public.current_tenant_id()
         and (public.nomina_puede_preparar((select auth.uid())) or public.nomina_puede_aprobar((select auth.uid()))));
create policy "nomina periodos crear" on public.nomina_periodos for insert
  with check (tenant_id = public.current_tenant_id() and estado = 'borrador'
              and public.nomina_puede_preparar((select auth.uid())));
create policy "nomina periodos borrar" on public.nomina_periodos for delete
  using (tenant_id = public.current_tenant_id() and estado = 'borrador'
         and public.nomina_puede_preparar((select auth.uid())));

-- Recibos: quien prepara o aprueba ve los de su empresa; cada persona ve los SUYOS
-- solo desde que el período se aprobó. Se escriben solo por RPC.
create policy "nomina recibos ver" on public.nomina_recibos for select
  using (
    (tenant_id = public.current_tenant_id()
      and (public.nomina_puede_preparar((select auth.uid())) or public.nomina_puede_aprobar((select auth.uid()))))
    or (user_id = (select auth.uid())
      and exists (select 1 from public.nomina_periodos p where p.id = periodo_id and p.estado in ('aprobado', 'pagado')))
  );

grant select, insert, update, delete on public.nomina_ajustes, public.nomina_reglas, public.nomina_personas to authenticated;
grant select, insert, delete on public.nomina_periodos to authenticated;
grant select on public.nomina_recibos to authenticated;

-- Cada persona ve las fechas de SUS períodos aprobados (para su recibo).
create or replace function public.nomina_mis_recibos()
returns table (
  id uuid, desde date, hasta date, estado text, moneda text, tipo_pago text, tarifa numeric,
  horas_normales numeric, horas_extra numeric, pago_base numeric, pago_extras numeric,
  bonos jsonb, descuentos jsonb, ajuste numeric, nota text, bruto numeric, total_descuentos numeric, neto numeric,
  nombre text
)
language sql stable security definer set search_path = public, pg_temp as $$
  select r.id, p.desde, p.hasta, p.estado, p.moneda, r.tipo_pago, r.tarifa,
         r.horas_normales, r.horas_extra, r.pago_base, r.pago_extras,
         r.bonos, r.descuentos, r.ajuste, r.nota, r.bruto, r.total_descuentos, r.neto, r.nombre
  from public.nomina_recibos r
  join public.nomina_periodos p on p.id = r.periodo_id
  where r.user_id = (select auth.uid()) and p.estado in ('aprobado', 'pagado')
  order by p.desde desc
  limit 60;
$$;

-- ── Cálculo ─────────────────────────────────────────────────────────────────
-- Totales de un recibo a partir de sus partes (bonos, reglas y ajuste).
create or replace function public.nomina_totalizar_recibo(_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r public.nomina_recibos;
  _bonos jsonb := '[]'; _desc jsonb := '[]'; _aport jsonb := '[]';
  _total_bonos numeric := 0; _bruto numeric; _td numeric := 0; _ta numeric := 0;
  g record; _monto numeric;
begin
  select * into r from public.nomina_recibos where id = _id;
  -- Bonos primero (suman al bruto); descuentos y aportes se calculan sobre el bruto.
  for g in select * from public.nomina_reglas where tenant_id = r.tenant_id and activa and tipo = 'bono' order by orden, created_at loop
    _monto := round(case when g.calculo = 'monto' then g.valor else (r.pago_base + r.pago_extras) * g.valor / 100 end, 2);
    _bonos := _bonos || jsonb_build_object('nombre', g.nombre, 'monto', _monto);
    _total_bonos := _total_bonos + _monto;
  end loop;
  _bruto := greatest(0, r.pago_base + r.pago_extras + _total_bonos + r.ajuste);
  for g in select * from public.nomina_reglas where tenant_id = r.tenant_id and activa and tipo in ('descuento', 'aporte_empresa') order by orden, created_at loop
    _monto := round(case when g.calculo = 'monto' then g.valor else _bruto * g.valor / 100 end, 2);
    if g.tipo = 'descuento' then
      _desc := _desc || jsonb_build_object('nombre', g.nombre, 'monto', _monto);
      _td := _td + _monto;
    else
      _aport := _aport || jsonb_build_object('nombre', g.nombre, 'monto', _monto);
      _ta := _ta + _monto;
    end if;
  end loop;
  update public.nomina_recibos set
    bonos = _bonos, descuentos = _desc, aportes_empresa = _aport,
    bruto = round(_bruto, 2), total_descuentos = round(_td, 2), total_aportes = round(_ta, 2),
    neto = round(greatest(0, _bruto - _td), 2)
  where id = _id;
end $$;

create or replace function public.nomina_totalizar_periodo(_periodo uuid)
returns void language sql security definer set search_path = public, pg_temp as $$
  update public.nomina_periodos p set
    total_bruto = coalesce((select sum(bruto) from public.nomina_recibos where periodo_id = _periodo), 0),
    total_neto = coalesce((select sum(neto) from public.nomina_recibos where periodo_id = _periodo), 0),
    total_aportes = coalesce((select sum(total_aportes) from public.nomina_recibos where periodo_id = _periodo), 0),
    personas = (select count(*) from public.nomina_recibos where periodo_id = _periodo)
  where p.id = _periodo;
$$;

-- Calcula (o recalcula) todos los recibos de un período en borrador. Conserva el
-- ajuste manual y la nota de cada persona.
create or replace function public.nomina_calcular(_periodo uuid)
returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare
  _yo uuid := (select auth.uid());
  p public.nomina_periodos;
  a public.nomina_ajustes;
  x record;
  _id uuid;
  _n int := 0;
begin
  select * into p from public.nomina_periodos where id = _periodo;
  if p.id is null or p.tenant_id <> public.current_tenant_id() or not public.nomina_puede_preparar(_yo) then
    raise exception 'Not allowed';
  end if;
  if p.estado <> 'borrador' then raise exception 'This pay period is already approved'; end if;
  select * into a from public.nomina_ajustes where tenant_id = p.tenant_id;
  if a.tenant_id is null then
    insert into public.nomina_ajustes (tenant_id) values (p.tenant_id) returning * into a;
  end if;

  -- Quien ya no está en la lista (o quedó inactivo) sale del período.
  delete from public.nomina_recibos r where r.periodo_id = _periodo
    and not exists (select 1 from public.nomina_personas np where np.tenant_id = p.tenant_id and np.user_id = r.user_id and np.activa);

  for x in
    with segs as (
      select s.user_id,
             date_trunc('week', (s.started_at at time zone a.zona_horaria)) as semana,
             sum(coalesce(s.seconds, 0)) / 3600.0 as horas
      from public.cowork_tiempo_segmentos s
      join public.nomina_personas np on np.user_id = s.user_id and np.tenant_id = p.tenant_id and np.activa
      where s.estado in ('activo', 'meet', 'sin_conexion')
        and (s.started_at at time zone a.zona_horaria)::date between p.desde and p.hasta
      group by s.user_id, semana
    ),
    horas as (
      select user_id,
             sum(least(horas, a.horas_semana)) as normales,
             sum(greatest(horas - a.horas_semana, 0)) as extra
      from segs group by user_id
    )
    select np.*, coalesce(h.normales, 0) as normales, coalesce(h.extra, 0) as extra, pr.full_name
    from public.nomina_personas np
    left join horas h on h.user_id = np.user_id
    left join public.profiles pr on pr.id = np.user_id
    where np.tenant_id = p.tenant_id and np.activa and pr.deleted_at is null
  loop
    insert into public.nomina_recibos as r (periodo_id, tenant_id, user_id, nombre, tipo_pago, tarifa, horas_normales, horas_extra, pago_base, pago_extras, cuenta_pago)
    values (
      _periodo, p.tenant_id, x.user_id, x.full_name, x.tipo_pago, x.monto,
      round(x.normales, 2), round(x.extra, 2),
      round(case when x.tipo_pago = 'fijo' then x.monto else x.normales * x.monto end, 2),
      round(case when x.tipo_pago = 'hora' and x.paga_extras then x.extra * x.monto * a.recargo_extra else 0 end, 2),
      x.cuenta_pago
    )
    on conflict (periodo_id, user_id) do update set
      nombre = excluded.nombre, tipo_pago = excluded.tipo_pago, tarifa = excluded.tarifa,
      horas_normales = excluded.horas_normales, horas_extra = excluded.horas_extra,
      pago_base = excluded.pago_base, pago_extras = excluded.pago_extras, cuenta_pago = excluded.cuenta_pago
    returning r.id into _id;
    perform public.nomina_totalizar_recibo(_id);
    _n := _n + 1;
  end loop;

  update public.nomina_periodos set moneda = a.moneda, calculado_at = now(), preparado_por = _yo where id = _periodo;
  perform public.nomina_totalizar_periodo(_periodo);
  return _n;
end $$;

-- Ajuste manual de un recibo (un pago extra o un descuento puntual), con nota.
create or replace function public.nomina_ajustar_recibo(_recibo uuid, _ajuste numeric, _nota text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.nomina_recibos; _estado text;
begin
  select * into r from public.nomina_recibos where id = _recibo;
  select estado into _estado from public.nomina_periodos where id = r.periodo_id;
  if r.id is null or r.tenant_id <> public.current_tenant_id() or not public.nomina_puede_preparar((select auth.uid())) then
    raise exception 'Not allowed';
  end if;
  if _estado <> 'borrador' then raise exception 'This pay period is already approved'; end if;
  update public.nomina_recibos set ajuste = round(coalesce(_ajuste, 0), 2), nota = nullif(left(coalesce(_nota, ''), 300), '') where id = _recibo;
  perform public.nomina_totalizar_recibo(_recibo);
  perform public.nomina_totalizar_periodo(r.periodo_id);
end $$;

-- Aprobar: lo hace quien tenga N:nomina.aprobar (o dueño/admin si los puestos no deciden).
-- Avisa a cada persona que su recibo está listo.
create or replace function public.nomina_aprobar(_periodo uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.nomina_periodos; _yo uuid := (select auth.uid());
begin
  select * into p from public.nomina_periodos where id = _periodo;
  if p.id is null or p.tenant_id <> public.current_tenant_id() or not public.nomina_puede_aprobar(_yo) then
    raise exception 'Not allowed';
  end if;
  if p.estado <> 'borrador' then raise exception 'This pay period is already approved'; end if;
  if p.calculado_at is null or p.personas = 0 then raise exception 'Calculate the pay period first'; end if;
  update public.nomina_periodos set estado = 'aprobado', aprobado_por = _yo, aprobado_at = now() where id = _periodo;
  insert into public.notifications (user_id, title, message, type, module_origin, reference_type, reference_id, deep_link_url, priority)
  select r.user_id, 'Your payslip is ready',
         'Pay period ' || to_char(p.desde, 'Mon DD') || ' – ' || to_char(p.hasta, 'Mon DD, YYYY') || '.',
         'nomina_recibo', 'Finanzas', 'nomina_recibo', r.id::text, '/mis-recibos', 'medium'
  from public.nomina_recibos r where r.periodo_id = _periodo;
end $$;

-- Marcar pagado (después de mandar el dinero desde el banco).
create or replace function public.nomina_marcar_pagado(_periodo uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.nomina_periodos;
begin
  select * into p from public.nomina_periodos where id = _periodo;
  if p.id is null or p.tenant_id <> public.current_tenant_id()
     or not (public.nomina_puede_preparar((select auth.uid())) or public.nomina_puede_aprobar((select auth.uid()))) then
    raise exception 'Not allowed';
  end if;
  if p.estado <> 'aprobado' then raise exception 'Approve the pay period first'; end if;
  update public.nomina_periodos set estado = 'pagado', pagado_at = now() where id = _periodo;
end $$;

-- Volver a borrador un período aprobado que todavía no se pagó (para corregir).
create or replace function public.nomina_reabrir(_periodo uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.nomina_periodos;
begin
  select * into p from public.nomina_periodos where id = _periodo;
  if p.id is null or p.tenant_id <> public.current_tenant_id() or not public.nomina_puede_aprobar((select auth.uid())) then
    raise exception 'Not allowed';
  end if;
  if p.estado <> 'aprobado' then raise exception 'Only an approved, unpaid pay period can be reopened'; end if;
  update public.nomina_periodos set estado = 'borrador', aprobado_por = null, aprobado_at = null where id = _periodo;
end $$;

-- Lo que puede hacer quien mira (para mostrar u ocultar botones).
create or replace function public.nomina_mis_permisos()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'preparar', public.nomina_puede_preparar((select auth.uid())),
    'aprobar', public.nomina_puede_aprobar((select auth.uid())),
    'tenant_id', public.current_tenant_id()
  );
$$;

do $$
declare f text;
begin
  foreach f in array array['nomina_totalizar_recibo(uuid)', 'nomina_totalizar_periodo(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'nomina_calcular(uuid)', 'nomina_ajustar_recibo(uuid,numeric,text)', 'nomina_aprobar(uuid)',
    'nomina_marcar_pagado(uuid)', 'nomina_reabrir(uuid)', 'nomina_mis_permisos()', 'nomina_mis_recibos()'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

comment on table public.nomina_periodos is
  'Payroll por empresa (01/12/2026): Maven calcula y exporta; la empresa paga desde su banco. Migración 20261202010000_payroll.';
