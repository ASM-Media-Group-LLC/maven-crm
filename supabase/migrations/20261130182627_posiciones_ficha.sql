-- LA FICHA DE CADA POSICIÓN (Alvaro, 30/11/2026).
--
-- 1. «Es de RR. HH.» pasa a ser un permiso de la Posición (N:rrhh.es), en vez de
--    depender del nombre del rol ('hhrr'/'rrhh'). es_rh() acepta los dos: el
--    nombre viejo sigue sirviendo mientras tanto, nadie pierde nada. Se prende en
--    las Posiciones de RR. HH. (las que hoy tienen el rol HHRR y «Jefe de RR. HH.»).
-- 2. Quien está deshabilitado ya no sale en Argos ni en Shift (argos_vigilables).
-- 3. El nivel de mando de cada Posición (admin · gerencia · supervisor · miembro)
--    se puede ver en su ficha y el Dueño lo puede cambiar. Sale de role_groups,
--    donde ya vive: no se migra ninguna regla.

-- ─── 1. El permiso nuevo en los dos catálogos de la base ────────────────────
do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.posiciones_funciones_catalogo'::regproc);
  if position('N:rrhh.es' in d) = 0 then
    if position('(''N:horarios.flexibles'',''Horarios y pausas''),' in d) = 0 then
      raise exception 'posiciones_funciones_catalogo cambió: no se encuentra la fila de horarios';
    end if;
    execute replace(d, '(''N:horarios.flexibles'',''Horarios y pausas''),',
                       '(''N:horarios.flexibles'',''Horarios y pausas''),' || chr(10) || '(''N:rrhh.es'',''Horarios y pausas''),');
  end if;
  d := pg_get_functiondef('public.posicion_clave_valida'::regproc);
  if position('N:rrhh.es' in d) = 0 then
    if position('''N:horarios.flexibles'',' in d) = 0 then
      raise exception 'posicion_clave_valida cambió: no se encuentra N:horarios.flexibles';
    end if;
    execute replace(d, '''N:horarios.flexibles'',', '''N:horarios.flexibles'',''N:rrhh.es'',');
  end if;
  d := pg_get_functiondef('public.posicion_clave_es_mando'::regproc);
  if position('N:rrhh.es' in d) = 0 then
    if position('''N:horarios.flexibles'',' in d) = 0 then
      raise exception 'posicion_clave_es_mando cambió: no se encuentra N:horarios.flexibles';
    end if;
    execute replace(d, '''N:horarios.flexibles'',', '''N:horarios.flexibles'', ''N:rrhh.es'',');
  end if;
end
$mig$;

-- es_rh: el nombre del rol (como siempre) o el permiso de su Posición.
create or replace function public.es_rh(_uid uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select exists (select 1 from public.user_roles ur where ur.user_id = _uid and lower(ur.role) in ('hhrr','rrhh'))
      or public.tiene_funcion(_uid, 'N:rrhh.es');
$$;

-- Prenderlo en las Posiciones de RR. HH. de cada empresa (por su rol o su nombre).
update public.posiciones_borrador
   set checks = checks || jsonb_build_object('N:rrhh.es', true), updated_at = clock_timestamp()
 where not coalesce(checks->>'N:rrhh.es', 'false')::boolean
   and (lower(coalesce(rol, '')) in ('hhrr', 'rrhh') or nombre ilike '%rr. hh.%' or nombre ilike '%recursos humanos%');

-- ─── 2. Deshabilitados fuera de Argos y Shift ───────────────────────────────
create or replace function public.argos_vigilables()
returns table(user_id uuid)
language sql
stable security definer
set search_path to 'public'
as $$
  select x.id from (
    select p.id from public.profiles p
     where public.es_admin_o_dueno((select auth.uid()))
    union
    select p.id from public.profiles p
     where coalesce(public.es_rh((select auth.uid())), false) and not public.es_admin_o_dueno(p.id)
    union
    select s.user_id from public.mi_equipo_supervisado() s
  ) x
  where not public.es_dueno(x.id)
    and not exists (select 1 from public.personas_borrador_marcas m where m.user_id = x.id and m.deshabilitada);
$$;

-- ─── 3. El nivel de mando de cada Posición ──────────────────────────────────
-- Lo ve quien abre el constructor de posiciones. 'ninguno' = la Posición no
-- tiene rol todavía (cuenta como miembro).
create or replace function public.posiciones_niveles()
returns table(posicion_id uuid, nivel text, puede_cambiar boolean)
language plpgsql
stable security definer
set search_path to 'public', 'pg_temp'
as $$
declare actor uuid := auth.uid(); empresa uuid := public.current_tenant_id(); dueno boolean;
begin
  if actor is null then return; end if;
  dueno := exists(select 1 from public.tenant_owners o where o.user_id = actor and o.tenant_id = empresa);
  if not (dueno or public.posiciones_administra(actor, 'Administración|Roles')) then return; end if;
  return query
    select p.id,
           case when rg.role_name is null then 'ninguno'
                when rg.is_admin then 'admin'
                when rg.is_manager_or_above then 'gerencia'
                when rg.is_supervisor_or_above then 'supervisor'
                else 'miembro' end,
           dueno and rg.role_name is not null and not rg.is_admin
      from public.posiciones_borrador p
      left join public.role_groups rg on rg.role_name = p.rol and rg.tenant_id = p.tenant_id
     where p.tenant_id = empresa;
end
$$;

-- Solo el Dueño. No se puede volver «admin» por aquí (eso es la Posición Admin),
-- ni tocar la Posición Admin.
create or replace function public.posicion_nivel_guardar(_posicion uuid, _nivel text)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare actor uuid := auth.uid(); empresa uuid := public.current_tenant_id(); v_rol text; v_admin boolean;
begin
  if actor is null or not exists(select 1 from public.tenant_owners o where o.user_id = actor and o.tenant_id = empresa) then
    raise exception 'Solo el dueño puede cambiar el nivel de mando' using errcode = '42501';
  end if;
  if _nivel is null or _nivel not in ('gerencia', 'supervisor', 'miembro') then
    raise exception 'Nivel inválido' using errcode = '22023';
  end if;
  select p.rol, coalesce(rg.is_admin, false) into v_rol, v_admin
    from public.posiciones_borrador p
    left join public.role_groups rg on rg.role_name = p.rol and rg.tenant_id = p.tenant_id
   where p.id = _posicion and p.tenant_id = empresa;
  if not found then raise exception 'Posición no disponible' using errcode = '42501'; end if;
  if v_rol is null or not exists(select 1 from public.role_groups rg where rg.role_name = v_rol and rg.tenant_id = empresa) then
    raise exception 'Esta posición todavía no tiene nivel propio' using errcode = '22023';
  end if;
  if v_admin then raise exception 'El nivel de Admin no se cambia aquí' using errcode = '42501'; end if;
  update public.role_groups
     set is_manager_or_above = _nivel = 'gerencia',
         is_supervisor_or_above = _nivel in ('gerencia', 'supervisor')
   where role_name = v_rol and tenant_id = empresa;
end
$$;

revoke all on function public.posiciones_niveles() from public, anon;
revoke all on function public.posicion_nivel_guardar(uuid, text) from public, anon;
grant execute on function public.posiciones_niveles() to authenticated;
grant execute on function public.posicion_nivel_guardar(uuid, text) to authenticated;
