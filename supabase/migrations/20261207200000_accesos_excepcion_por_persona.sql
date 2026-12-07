-- EXCEPCIONES POR PERSONA PARA CUALQUIER ACCESO (Alvaro, 07/12/2026).
-- «Cualquier acceso, marcado “solo para esta persona”». No hace falta tabla nueva:
-- personas_interruptores ya guarda el «solo para esta persona» y tiene_funcion ya
-- le da prioridad sobre la Posición. Aquí solo se abre a todo el catálogo y se
-- hace que el menú, los alcances y los avisos lo respeten.

-- 1) Guardar: cualquier clave del catálogo (además de los 7 ajustes de antes).
create or replace function public.persona_interruptor_guardar(_persona uuid, _interruptor text, _valor boolean)
 returns void language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare
  yo uuid := (select auth.uid());
  t uuid := public.current_tenant_id();
  dueno boolean := public.es_dueno((select auth.uid()));
  claves text[];
  k text;
begin
  if _persona = yo then
    raise exception 'interruptor_propio: nadie cambia sus propios ajustes'
      using errcode = '42501', hint = 'interruptor_propio';
  end if;
  if not public.puedo_cambiar_interruptores(_persona) then
    raise exception 'interruptor_sin_permiso: solo el Dueño o RR. HH. cambian esto'
      using errcode = '42501', hint = 'interruptor_sin_permiso';
  end if;
  claves := case _interruptor
    when 'mensajes_masivos' then array['N:msg.grupo', 'N:msg.difusion']
    when 'cowork_obligatorio' then array[_interruptor]
    when 'celular_cuenta_horas' then array[_interruptor]
    else case when public.posicion_clave_valida(_interruptor) then array[_interruptor] end end;
  if claves is null then
    raise exception 'interruptor_desconocido: ese ajuste no existe' using errcode = '22023', hint = 'interruptor_desconocido';
  end if;

  if _interruptor = 'celular_cuenta_horas' then
    if not dueno then
      raise exception 'interruptor_solo_dueno: solo el Dueño cambia si el celular cuenta horas'
        using errcode = '42501', hint = 'interruptor_solo_dueno';
    end if;
    if _valor is true and exists (select 1 from public.celular_reglas_empresa r where r.tenant_id = t and not r.persona_puede) then
      raise exception 'interruptor_celular_prohibido: en esta empresa el celular nunca cuenta horas'
        using errcode = '42501', hint = 'interruptor_celular_prohibido';
    end if;
  end if;

  if not dueno then
    -- Nadie da algo que no tiene (ahora vale para cualquier acceso).
    if _valor is true and _interruptor not in ('cowork_obligatorio', 'celular_cuenta_horas') then
      foreach k in array claves loop
        if not public.tiene_funcion(yo, k) then
          raise exception 'interruptor_mas_de_lo_tuyo: no puedes dar algo que tú no tienes'
            using errcode = '42501', hint = 'interruptor_mas_de_lo_tuyo';
        end if;
      end loop;
    end if;
    if _interruptor = 'cowork_obligatorio' and _valor is false and public.debe_estar_en_cowork(yo) then
      raise exception 'interruptor_mas_de_lo_tuyo: no puedes dar algo que tú no tienes'
        using errcode = '42501', hint = 'interruptor_mas_de_lo_tuyo';
    end if;
  end if;

  foreach k in array claves loop
    if _valor is null then
      delete from public.personas_interruptores where user_id = _persona and clave = k;
    else
      insert into public.personas_interruptores (user_id, tenant_id, clave, valor, cambiado_por, cambiado_at)
      values (_persona, t, k, _valor, yo, now())
      on conflict (user_id, clave) do update
        set valor = excluded.valor, tenant_id = excluded.tenant_id,
            cambiado_por = excluded.cambiado_por, cambiado_at = excluded.cambiado_at;
    end if;
  end loop;
end $function$;

-- 2) Lo que ve la app de sí misma: todas las excepciones, y el alcance de un
--    acceso dado solo a la persona («todo», igual que una Posición sin límite).
create or replace function public.mis_funciones_posicion()
 returns jsonb language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
 with yo as materialized(select (select auth.uid()) id), estado as materialized(
   select yo.id,public.posiciones_controlan(yo.id) aplica,public.es_dueno(yo.id) dueno,
     coalesce((select m.deshabilitada from public.personas_borrador_marcas m where m.user_id=yo.id),false) bloqueada,
     case when public.es_dueno(yo.id) then '{}'::text[] else coalesce((select r.denegadas from public.personas_accesos_revision r where r.user_id=yo.id),'{}') end denegadas
   from yo
 ), puestos as materialized(
   select p.* from public.posiciones_borrador p
   join public.posiciones_borrador_personas a on a.posicion_id=p.id
   join public.tenant_members m on m.user_id=a.user_id and m.tenant_id=p.tenant_id
   join yo on yo.id=a.user_id where p.activa
 ), mias as materialized(
   select i.clave,i.valor from public.personas_interruptores i join yo on yo.id=i.user_id
   where i.clave like 'N:%' or public.posicion_clave_valida(i.clave)
 ), checks as(
   select x.key,bool_or(x.value='true'::jsonb) permitida
   from puestos p cross join lateral jsonb_each(p.checks) x group by x.key
 ), alcances as(
   select c.clave,max(case when p.acceso_total then 3 else
     case coalesce(p.alcances->>c.fila,'all') when 'all' then 3 when 'subordinates' then 2 else 1 end end) nivel
   from public.posiciones_funciones_catalogo() c join puestos p
     on p.acceso_total or p.checks->c.clave='true'::jsonb
   group by c.clave
 ) select jsonb_build_object(
   'uid',e.id,'interruptores',coalesce((select jsonb_object_agg(i.clave,i.valor) from mias i),'{}'::jsonb),'aplica',e.aplica,'bloqueada',e.bloqueada,
   'total',not e.bloqueada and (e.dueno or exists(select 1 from puestos p where p.acceso_total)),
   'denegadas',to_jsonb(e.denegadas),
   'alcances',coalesce((select jsonb_object_agg(c.clave,
     case when not e.aplica then null
       when e.bloqueada then 'none'
       when e.dueno then 'all'
       when i.valor is false then 'none'
       when i.valor is true and a.nivel is null then 'all'
       when c.clave=any(e.denegadas) or a.nivel is null then 'none'
       else case a.nivel when 3 then 'all' when 2 then 'subordinates' when 1 then 'self' else 'none' end end)
     from public.posiciones_funciones_catalogo() c left join alcances a on a.clave=c.clave left join mias i on i.clave=c.clave),'{}'::jsonb),
   'checks',case when e.bloqueada then '{}'::jsonb else coalesce((select jsonb_object_agg(c.key,c.permitida and not(c.key=any(e.denegadas))) from checks c),'{}'::jsonb) end
 ) from estado e;
$function$;

-- 3) El alcance en la base: si la persona lo tiene solo por excepción, «todo».
create or replace function public.posicion_alcance(_uid uuid, _clave text)
 returns text language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
 select case when not public.posiciones_controlan(_uid) then null
   when not public.tiene_funcion(_uid,_clave) then 'none'
   when public.es_dueno(_uid) then 'all'
   else coalesce((select case max(case when p.acceso_total then 3 else case coalesce(p.alcances->>c.fila,'all') when 'all' then 3 when 'subordinates' then 2 else 1 end end)
     when 3 then 'all' when 2 then 'subordinates' when 1 then 'self' end
     from public.posiciones_borrador_personas a
     join public.posiciones_borrador p on p.id=a.posicion_id and p.activa
     join public.tenant_members m on m.user_id=a.user_id and m.tenant_id=p.tenant_id
     join public.posiciones_funciones_catalogo() c on c.clave=_clave
     where a.user_id=_uid and (p.acceso_total or p.checks->_clave='true'::jsonb)),
     case when exists(select 1 from public.personas_interruptores i where i.user_id=_uid and i.clave=_clave and i.valor) then 'all' else 'none' end) end;
$function$;

-- 4) A quién le llegan los avisos de un acceso: también a quien lo tiene por
--    excepción, y no a quien se lo quitaron solo a él.
create or replace function public.con_funcion(_clave text, _sin_dueno boolean default true)
 returns table(user_id uuid) language sql stable security definer set search_path to 'public'
as $function$
  select distinct pp.user_id
    from public.posiciones_borrador_personas pp
    join public.posiciones_borrador pb on pb.id = pp.posicion_id
    join public.profiles p on p.id = pp.user_id and p.deleted_at is null
   where pb.activa and coalesce((pb.checks ->> _clave)::boolean, false)
     and not coalesce((select m.deshabilitada from public.personas_borrador_marcas m where m.user_id = pp.user_id), false)
     and (not _sin_dueno or not public.es_dueno(pp.user_id))
     and not exists (select 1 from public.personas_interruptores i where i.user_id = pp.user_id and i.clave = _clave and i.valor is false)
  union
  select i.user_id
    from public.personas_interruptores i
    join public.profiles p on p.id = i.user_id and p.deleted_at is null
   where i.clave = _clave and i.valor
     and not coalesce((select m.deshabilitada from public.personas_borrador_marcas m where m.user_id = i.user_id), false)
     and (not _sin_dueno or not public.es_dueno(i.user_id))
  union
  select o.user_id from public.tenant_owners o where not _sin_dueno;
$function$;
