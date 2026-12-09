-- FUNCIONES OPCIONALES EN CASCADA: Dueño → Admin → RR. HH.
-- (docs/horarios-y-horas.md «La regla que se repite»; aprobada por el dueño 08/12/2026:
--  «así queda» sobre la muestra «Quién decide».)
--
--   1. El DUEÑO decide si la empresa usa la función.
--   2. Solo entonces le aparece al ADMIN, que la pone en marcha.
--   3. Solo entonces le aparece a RR. HH. (quien da permisos de Posición), que la da
--      por Posición o a una persona, como cualquier otra casilla.
--   Lo que un nivel de arriba no encendió, abajo no se ve. Queda historial.
--
-- Hoy entran las funciones opcionales que ya existen (Planilla y Mi pago); cada
-- función nueva que copie algo de Hubstaff se agrega al catálogo de abajo.
-- El Dueño sigue pasando solo (lo que ve hoy no cambia). Para los demás, una casilla
-- de una función que no está en marcha no vale aunque la Posición la tenga.
-- Es solo AGREGAR: no toca tiene_funcion ni ninguna tabla existente. Idempotente.

-- ─── 1. El catálogo: cada función y las casillas que abre ──────────────────────
create or replace function public.funciones_opcionales_catalogo()
returns table(funcion text, orden integer, claves text[])
language sql immutable set search_path = public as $$
  select * from (values
    ('planilla', 1, array['N:planilla.gestionar', 'N:planilla.aprobar']),
    ('mi_pago',  2, array['N:planilla.mia'])
  ) v(funcion, orden, claves);
$$;
revoke all on function public.funciones_opcionales_catalogo() from public, anon;
grant execute on function public.funciones_opcionales_catalogo() to authenticated;

-- ─── 2. Las tablas (cerradas: todo pasa por las funciones de abajo) ────────────
create table if not exists public.funciones_empresa (
  tenant_id  uuid not null,
  funcion    text not null,
  dueno_si   boolean not null default false,
  admin_si   boolean not null default false,
  dueno_por  uuid,
  dueno_at   timestamptz,
  admin_por  uuid,
  admin_at   timestamptz,
  primary key (tenant_id, funcion)
);
alter table public.funciones_empresa enable row level security;
revoke all on table public.funciones_empresa from public, anon, authenticated;

create table if not exists public.funciones_empresa_historial (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null,
  funcion    text not null,
  nivel      text not null check (nivel in ('dueno', 'admin')),
  si         boolean not null,
  por        uuid,
  created_at timestamptz not null default now()
);
create index if not exists funciones_empresa_historial_tenant on public.funciones_empresa_historial (tenant_id, created_at desc);
alter table public.funciones_empresa_historial enable row level security;
revoke all on table public.funciones_empresa_historial from public, anon, authenticated;

-- ─── 3. ¿Está en marcha? (Dueño la encendió Y Admin la puso en marcha) ─────────
create or replace function public.funcion_en_marcha(_funcion text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select f.dueno_si and f.admin_si from public.funciones_empresa f
    where f.tenant_id = public.current_tenant_id() and f.funcion = _funcion), false);
$$;
revoke all on function public.funcion_en_marcha(text) from public, anon;
grant execute on function public.funcion_en_marcha(text) to authenticated;

-- Mi nivel en la cascada: 'dueno' | 'admin' | 'rrhh' | null.
create or replace function public.funciones_mi_nivel()
returns text language sql stable security definer set search_path = public as $$
  select case
    when (select auth.uid()) is null or public.current_tenant_id() is null then null
    when public.es_dueno((select auth.uid())) then 'dueno'
    when public.es_admin_o_dueno((select auth.uid())) then 'admin'
    when public.posiciones_administra((select auth.uid()), 'N:pos.permisos') then 'rrhh'
    else null end;
$$;
revoke all on function public.funciones_mi_nivel() from public, anon;
grant execute on function public.funciones_mi_nivel() to authenticated;

-- ─── 4. La lista, según quién mira ─────────────────────────────────────────────
-- Dueño: todas. Admin: las que el Dueño encendió. RR. HH.: las que están en marcha.
-- «apagadas» = las casillas que hoy NO valen (para esconderlas en Roles y accesos);
-- esa parte la recibe cualquiera de la empresa.
create or replace function public.funciones_opcionales()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare nivel text := public.funciones_mi_nivel(); empresa uuid := public.current_tenant_id();
begin
  if (select auth.uid()) is null or empresa is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'nivel', nivel,
    'apagadas', (select coalesce(jsonb_agg(k), '[]'::jsonb)
      from public.funciones_opcionales_catalogo() c
      left join public.funciones_empresa f on f.tenant_id = empresa and f.funcion = c.funcion
      cross join lateral unnest(c.claves) k
      where not coalesce(f.dueno_si and f.admin_si, false)),
    'funciones', case when nivel is null then '[]'::jsonb else (
      select coalesce(jsonb_agg(jsonb_build_object(
          'funcion', c.funcion, 'claves', to_jsonb(c.claves),
          'dueno', coalesce(f.dueno_si, false),
          'admin', coalesce(f.dueno_si and f.admin_si, false),
          'dueno_por', (select p.full_name from public.profiles p where p.id = f.dueno_por),
          'dueno_at', f.dueno_at,
          'admin_por', (select p.full_name from public.profiles p where p.id = f.admin_por),
          'admin_at', f.admin_at,
          'posiciones', (select coalesce(jsonb_agg(distinct p.nombre), '[]'::jsonb)
             from public.posiciones_borrador p
             where p.tenant_id = empresa and p.activa
               and exists (select 1 from unnest(c.claves) k where p.checks -> k = 'true'::jsonb))
        ) order by c.orden), '[]'::jsonb)
      from public.funciones_opcionales_catalogo() c
      left join public.funciones_empresa f on f.tenant_id = empresa and f.funcion = c.funcion
      where nivel = 'dueno'
         or (nivel = 'admin' and coalesce(f.dueno_si, false))
         or (nivel = 'rrhh' and coalesce(f.dueno_si and f.admin_si, false))) end);
end $$;
revoke all on function public.funciones_opcionales() from public, anon;
grant execute on function public.funciones_opcionales() to authenticated;

-- ─── 5. Encender o apagar ──────────────────────────────────────────────────────
-- _nivel 'dueno': solo el Dueño. _nivel 'admin': Admin o Dueño, y solo si el Dueño
-- ya la encendió. Apagar arriba no borra lo de abajo: queda guardado y sin efecto.
create or replace function public.funcion_opcional_poner(_funcion text, _nivel text, _si boolean)
returns void language plpgsql security definer set search_path = public as $$
declare actor uuid := (select auth.uid()); empresa uuid := public.current_tenant_id(); antes boolean;
begin
  if actor is null or empresa is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if _si is null or not exists (select 1 from public.funciones_opcionales_catalogo() c where c.funcion = _funcion) then
    raise exception 'Esa función no existe' using errcode = '22023';
  end if;
  if _nivel = 'dueno' then
    if not public.es_dueno(actor) then
      raise exception 'Solo el Dueño decide si la empresa usa esta función' using errcode = '42501';
    end if;
    select f.dueno_si into antes from public.funciones_empresa f where f.tenant_id = empresa and f.funcion = _funcion;
    if coalesce(antes, false) = _si then return; end if;
    insert into public.funciones_empresa (tenant_id, funcion, dueno_si, dueno_por, dueno_at)
      values (empresa, _funcion, _si, actor, now())
    on conflict (tenant_id, funcion) do update set dueno_si = excluded.dueno_si, dueno_por = actor, dueno_at = now();
  elsif _nivel = 'admin' then
    if not public.es_admin_o_dueno(actor) then
      raise exception 'Solo un Admin pone en marcha esta función' using errcode = '42501';
    end if;
    select f.admin_si into antes from public.funciones_empresa f
      where f.tenant_id = empresa and f.funcion = _funcion and f.dueno_si;
    if not found then
      raise exception 'El Dueño todavía no encendió esta función' using errcode = '42501';
    end if;
    if antes = _si then return; end if;
    update public.funciones_empresa set admin_si = _si, admin_por = actor, admin_at = now()
      where tenant_id = empresa and funcion = _funcion;
  else
    raise exception 'Nivel desconocido' using errcode = '22023';
  end if;
  insert into public.funciones_empresa_historial (tenant_id, funcion, nivel, si, por)
    values (empresa, _funcion, _nivel, _si, actor);
end $$;
revoke all on function public.funcion_opcional_poner(text, text, boolean) from public, anon;
grant execute on function public.funcion_opcional_poner(text, text, boolean) to authenticated;

-- ─── 6. El historial (lo ven Dueño y Admin) ────────────────────────────────────
create or replace function public.funciones_opcionales_historial()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(public.funciones_mi_nivel(), '') not in ('dueno', 'admin') then
    raise exception 'No tienes acceso al historial' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select h.id, h.funcion, h.nivel, h.si, h.created_at,
           (select p.full_name from public.profiles p where p.id = h.por) as por
    from public.funciones_empresa_historial h
    where h.tenant_id = public.current_tenant_id()
    order by h.created_at desc limit 200) x);
end $$;
revoke all on function public.funciones_opcionales_historial() from public, anon;
grant execute on function public.funciones_opcionales_historial() to authenticated;

-- ─── 7. La compuerta en lo que ya existe: Planilla y Mi pago ───────────────────
-- El Dueño pasa solo, como hasta hoy. Los demás, solo si la función está en marcha.
create or replace function public.planilla_puedo(_que text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select auth.uid()) is not null and public.current_tenant_id() is not null
    and _que in ('gestionar', 'aprobar')
    and (public.es_dueno((select auth.uid()))
         or (public.funcion_en_marcha('planilla')
             and (public.tiene_funcion((select auth.uid()), 'N:planilla.' || _que)
                  -- quien aprueba también ve
                  or (_que = 'gestionar' and public.tiene_funcion((select auth.uid()), 'N:planilla.aprobar'))))), false);
$$;

create or replace function public.planilla_mia_puedo()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select auth.uid()) is not null and public.current_tenant_id() is not null
    and (public.es_dueno((select auth.uid()))
         or (public.funcion_en_marcha('mi_pago') and public.tiene_funcion((select auth.uid()), 'N:planilla.mia'))), false);
$$;
