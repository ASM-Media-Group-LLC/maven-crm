-- ACCESOS 100% COMO BLU E INFLOWW (Alvaro, 01/12/2026: «sí, sigue»).
--
-- 1. «Su equipo» = SOLO el organigrama. Antes se sumaban las reglas viejas de
--    equipos (nivel supervisor + equipo_de + equipos_a_cargo). Medido antes de
--    quitarlas: nadie pierde a nadie (Breyner, Daniel y Vanessa siguen con sus 28;
--    Luis con sus 34), porque el organigrama ya cubre lo mismo. Ahora hay una sola
--    regla: la gente de los grupos que cuelgan del tuyo. Admins y dueño nunca son
--    «gente de alguien».
-- 2. Sin bloqueos sueltos por persona. En BLU e Infloww lo de cada persona sale de
--    su rol; si alguien necesita algo distinto, otra Posición. tiene_funcion ya no
--    mira personas_accesos_revision.denegadas (hoy nadie tenía ninguno) y la
--    pantalla deja de ofrecerlos.

create or replace function public.posicion_persona_en_alcance(_caller uuid, _target uuid, _funcion text)
returns boolean language sql stable security definer set search_path to 'public', 'pg_temp' as $function$
 select coalesce(_caller is not null and _target is not null
   and exists(select 1 from public.tenant_members a join public.tenant_members b on b.tenant_id=a.tenant_id
     where a.user_id=_caller and b.user_id=_target)
   and public.tiene_funcion(_caller,_funcion)
   and (public.es_dueno(_caller) or exists(
     select 1 from public.posiciones_borrador_personas a
     join public.posiciones_borrador p on p.id=a.posicion_id
     join public.tenant_members m on m.user_id=a.user_id and m.tenant_id=p.tenant_id
     join public.posiciones_funciones_catalogo() c on c.clave=_funcion
     where a.user_id=_caller and p.activa and (p.acceso_total or (p.checks->_funcion='true'::jsonb and
       case coalesce(p.alcances->>c.fila,'all')
         when 'all' then true
         when 'self' then _caller=_target
         when 'subordinates' then _caller=_target
           or (not public.es_admin_o_dueno(_target) and public.persona_debajo_de(_caller,_target))
         else false end
     )))
   ),false);
$function$;

create or replace function public.tiene_funcion(_uid uuid, _clave text)
returns boolean language sql stable security definer set search_path to 'public', 'pg_temp' as $function$
  select _uid is not null
    and not coalesce((select m.deshabilitada from public.personas_borrador_marcas m where m.user_id=_uid),false)
    and (public.es_dueno(_uid) or exists(select 1 from public.posiciones_borrador_personas a
        join public.posiciones_borrador p on p.id=a.posicion_id
        join public.tenant_members m on m.user_id=a.user_id and m.tenant_id=p.tenant_id
        where a.user_id=_uid and p.activa and (p.acceso_total or p.checks->_clave='true'::jsonb)));
$function$;
