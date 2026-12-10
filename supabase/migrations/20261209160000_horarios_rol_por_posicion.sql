-- HORARIOS POR ROL: manda el permiso de la Posición (09/12/2026).
-- El 23/11 (admin_jornada_protegida) las plantillas de horario por rol quedaron solo
-- para la cuenta del dueño, aunque la Posición tuviera «Gestionar horarios». Así,
-- Admin, HHRR y Jefe de RR. HH. veían el botón pero al guardar salía «Solo el dueño
-- cambia las plantillas de horario», y tampoco podían agregar otro turno al rol.
--
-- Ahora puede el dueño o quien tenga «Gestionar horarios» (N:horarios.gestionar) en
-- su Posición o como excepción personal. Se mantiene lo protegido de la jornada:
-- nadie salvo el dueño cambia la plantilla de su PROPIO rol ni la del rol admin.
-- Lo que guarda cada función es exactamente lo mismo que antes.
--
-- Para deshacer: volver a crear las tres funciones como en
-- 20261123221616_admin_jornada_protegida.sql y borrar horarios_rol_puede.

create or replace function public.horarios_rol_puede(_role text)
returns boolean language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select coalesce((select auth.uid()) is not null and _role is not null
    and public.current_tenant_id() is not null
    and (public.es_dueno((select auth.uid()))
         or (public.tiene_funcion((select auth.uid()), 'N:horarios.gestionar')
             and lower(_role) <> 'admin'
             and not exists (select 1 from public.user_roles ur
                              where ur.user_id = (select auth.uid()) and lower(ur.role) = lower(_role)))), false);
$$;
revoke all on function public.horarios_rol_puede(text) from public, anon;
grant execute on function public.horarios_rol_puede(text) to authenticated;

CREATE OR REPLACE FUNCTION public.argos_horario_rol(_role text, _entrada time without time zone, _salida time without time zone, _comida integer, _bano integer, _tolerancia integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.horarios_rol_puede(_role) then
    raise exception 'No tienes la opción de cambiar el horario de este rol' using errcode='42501';
  end if;
  update public.roles_config set
    hora_entrada   = _entrada,
    hora_salida    = _salida,
    comida_min     = greatest(0, coalesce(_comida, 30)),
    bano_min       = greatest(0, coalesce(_bano, 10)),
    tolerancia_min = greatest(0, coalesce(_tolerancia, 5))
  where name = _role and tenant_id = (select public.current_tenant_id());
end;
$function$;

CREATE OR REPLACE FUNCTION public.argos_turno_rol_borrar(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_role text;
begin
  select t.role into v_role from public.rol_turnos t where t.id = _id and t.tenant_id = (select public.current_tenant_id());
  if v_role is null or not public.horarios_rol_puede(v_role) then
    raise exception 'No tienes la opción de cambiar los turnos de este rol' using errcode='42501';
  end if;
  delete from public.rol_turnos where id = _id and tenant_id = (select public.current_tenant_id());
end;
$function$;

CREATE OR REPLACE FUNCTION public.argos_turno_rol_set(_role text, _nombre text, _entrada time without time zone, _salida time without time zone, _orden integer DEFAULT 0)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id uuid; v_tenant uuid;
begin
  if not public.horarios_rol_puede(_role) then
    raise exception 'No tienes la opción de cambiar los turnos de este rol' using errcode='42501';
  end if;
  v_tenant := (select public.current_tenant_id());
  insert into public.rol_turnos (tenant_id, role, nombre, hora_entrada, hora_salida, orden)
  values (v_tenant, _role, _nombre, _entrada, _salida, coalesce(_orden,0))
  on conflict (tenant_id, role, nombre) do update
    set hora_entrada = excluded.hora_entrada,
        hora_salida  = excluded.hora_salida,
        orden        = excluded.orden
  returning id into v_id;
  return v_id;
end;
$function$;
