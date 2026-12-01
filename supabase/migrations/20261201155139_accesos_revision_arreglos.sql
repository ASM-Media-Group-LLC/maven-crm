-- LOS 5 ARREGLOS DE LA REVISIÓN DE ACCESOS (Alvaro, 01/12/2026: «arregla los 5»).
-- Revisión independiente del modelo «como BLU e Infloww» antes de prender
-- «Cowork obedece los accesos». Cada arreglo dice qué problema cierra.

-- ─── 1. Sumar una Posición no libera lo «quitado» ────────────────────────────
-- Antes: cualquier alta o baja de Posición borraba TODO lo extra de la persona,
-- también las salas que le habían QUITADO (volvían a aparecer sin que nadie lo
-- notara). Ahora: al cambiar de Posición se borra solo lo que se le DIO de más
-- (empieza de cero, como BLU), y solo en la empresa de esa Posición. Lo quitado
-- se queda hasta que alguien con permiso lo devuelva.
create or replace function public.persona_cowork_reiniciar()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare quien uuid := coalesce(new.user_id, old.user_id); pos uuid := coalesce(new.posicion_id, old.posicion_id); empresa uuid;
begin
  select tenant_id into empresa from public.posiciones_borrador where id = pos;
  delete from public.persona_cowork_acceso
   where user_id = quien and modo = 'dar' and (empresa is null or tenant_id = empresa);
  return null;
end $$;

-- ─── 2. Candado a «Todas las salas» y a la base de la Posición ───────────────
-- Antes: quien editaba Posiciones podía dar «Todas las salas» o salas que él
-- mismo no ve, y no quedaba registro. Ahora: nadie da más de lo que tiene (como
-- «Acceso total»), y cada cambio queda en posiciones_revisiones.
create or replace function public.posicion_cowork_guardar(_posicion uuid, _todas boolean, _accesos jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare empresa uuid := public.current_tenant_id(); yo uuid := (select auth.uid()); x jsonb; antes jsonb; despues jsonb;
begin
  if not (public.es_dueno(yo) or public.posiciones_administra(yo, 'N:pos.permisos')) then
    raise exception 'No puedes cambiar los permisos de las Posiciones' using errcode = '42501';
  end if;
  if not exists (select 1 from public.posiciones_borrador p where p.id = _posicion and p.tenant_id = empresa) then
    raise exception 'Esa Posición no es de esta empresa' using errcode = '22023';
  end if;
  if not public.es_dueno(yo) and exists (select 1 from public.posiciones_borrador_personas a where a.posicion_id = _posicion and a.user_id = yo) then
    raise exception 'Nadie cambia la Posición que él mismo ocupa' using errcode = '42501';
  end if;
  if not public.es_dueno(yo) then
    if coalesce(_todas, false) and not public.cowork_ve_todas(yo) then
      raise exception 'Solo quien ve todas las salas puede dar «Todas las salas»' using errcode = '42501';
    end if;
    for x in select * from jsonb_array_elements(coalesce(_accesos, '[]'::jsonb)) loop
      if exists (select 1 from public.cowork_salas_de(x->>'tipo', (x->>'ref_id')::uuid, empresa) s
                  where s not in (select v from public.cowork_salas_visibles(yo) v)) then
        raise exception 'Solo puedes dar salas que tú mismo ves' using errcode = '42501';
      end if;
    end loop;
  end if;
  select jsonb_build_object('cowork_todas', p.cowork_todas,
           'cowork_accesos', (select coalesce(jsonb_agg(jsonb_build_object('tipo', a.tipo, 'ref_id', a.ref_id) order by a.tipo, a.ref_id), '[]')
                              from public.posicion_cowork_acceso a where a.posicion_id = p.id))
    into antes from public.posiciones_borrador p where p.id = _posicion;
  update public.posiciones_borrador set cowork_todas = coalesce(_todas, false), updated_at = clock_timestamp() where id = _posicion;
  delete from public.posicion_cowork_acceso where posicion_id = _posicion;
  for x in select * from jsonb_array_elements(coalesce(_accesos, '[]'::jsonb)) loop
    if not public.cowork_ref_valida(x->>'tipo', (x->>'ref_id')::uuid, empresa) then
      raise exception 'Hay un acceso que no es de esta empresa' using errcode = '22023';
    end if;
    insert into public.posicion_cowork_acceso(posicion_id, tipo, ref_id) values (_posicion, x->>'tipo', (x->>'ref_id')::uuid)
    on conflict do nothing;
  end loop;
  select jsonb_build_object('cowork_todas', p.cowork_todas,
           'cowork_accesos', (select coalesce(jsonb_agg(jsonb_build_object('tipo', a.tipo, 'ref_id', a.ref_id) order by a.tipo, a.ref_id), '[]')
                              from public.posicion_cowork_acceso a where a.posicion_id = p.id))
    into despues from public.posiciones_borrador p where p.id = _posicion;
  if antes is distinct from despues then
    insert into public.posiciones_revisiones(posicion_id, actor, antes, despues) values (_posicion, yo, antes, despues);
  end if;
end $$;

-- ─── 3. «Dueño» atado a la empresa ───────────────────────────────────────────
-- Antes: es_dueno preguntaba «¿es dueño de ALGUNA empresa?». Con más de una
-- empresa, el dueño de una que entrara a otra quedaba como dueño también ahí.
-- Ahora: dueño de la empresa en la que se está trabajando (current_tenant_id).
-- Sin sesión (el servidor con su llave propia), se mantiene como antes.
create or replace function public.es_dueno(_user_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.tenant_owners o
     where o.user_id = _user_id
       and (public.current_tenant_id() is null or o.tenant_id = public.current_tenant_id())
  );
$$;

-- ─── 4. El organigrama no sirve para darse poder ─────────────────────────────
-- Antes: quien edita grupos podía colgar el grupo de gente de más arriba (o el
-- del dueño) debajo del suyo y quedar como su jefe. Ahora, salvo el dueño:
--  · no se mueve un grupo que tenga adentro (a cualquier profundidad) al dueño,
--    a un admin o a RR. HH.;
--  · no se cuelga ningún grupo debajo del grupo propio ni de los que cuelgan de él;
--  · no se mueve de grupo a un admin ni a RR. HH.
create or replace function public.grupo_tiene_mando(_grupo uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  with recursive abajo(id) as (
    select _grupo union select g.id from public.grupos_empresa g join abajo a on g.padre_id = a.id
  )
  select exists (select 1 from public.personas_grupo pg join abajo a on a.id = pg.grupo_id
                  where public.es_admin_o_dueno(pg.user_id) or public.es_rh(pg.user_id));
$$;
revoke all on function public.grupo_tiene_mando(uuid) from public, anon, authenticated;

create or replace function public.grupo_bajo_el_mio(_grupo uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  with recursive mio(id) as (
    select pg.grupo_id from public.personas_grupo pg where pg.user_id = (select auth.uid())
    union select g.id from public.grupos_empresa g join mio m on g.padre_id = m.id
  )
  select _grupo is not null and _grupo in (select id from mio);
$$;
revoke all on function public.grupo_bajo_el_mio(uuid) from public, anon, authenticated;

create or replace function public.grupo_guardar(_id uuid, _nombre text, _padre uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare empresa uuid := public.current_tenant_id(); nuevo uuid; padre_antes uuid; dueno boolean := public.es_dueno((select auth.uid()));
begin
  if not public.puedo_editar_organigrama() then
    raise exception 'No puedes cambiar el organigrama' using errcode = '42501';
  end if;
  if _nombre is null or char_length(btrim(_nombre)) not between 1 and 60 then
    raise exception 'El nombre del grupo va de 1 a 60 letras' using errcode = '22023';
  end if;
  if _padre is not null and not exists (select 1 from public.grupos_empresa g where g.id = _padre and g.tenant_id = empresa) then
    raise exception 'El grupo de arriba no es de esta empresa' using errcode = '22023';
  end if;
  if _id is null then
    insert into public.grupos_empresa(tenant_id, nombre, padre_id, orden)
    values (empresa, btrim(_nombre), _padre,
            coalesce((select max(orden) + 1 from public.grupos_empresa where tenant_id = empresa and padre_id is not distinct from _padre), 0))
    returning id into nuevo;
    return nuevo;
  end if;
  select padre_id into padre_antes from public.grupos_empresa where id = _id and tenant_id = empresa;
  if not found then raise exception 'Ese grupo no es de esta empresa' using errcode = '22023'; end if;
  if not dueno and padre_antes is distinct from _padre then
    if public.grupo_tiene_mando(_id) then
      raise exception 'Ese grupo tiene adentro a un admin, a RR. HH. o al dueño: solo el dueño lo mueve' using errcode = '42501';
    end if;
    if public.grupo_bajo_el_mio(_padre) then
      raise exception 'No puedes poner grupos debajo del tuyo: lo hace alguien de más arriba' using errcode = '42501';
    end if;
  end if;
  update public.grupos_empresa set nombre = btrim(_nombre), padre_id = _padre, updated_at = now()
   where id = _id and tenant_id = empresa;
  return _id;
end $$;

create or replace function public.persona_grupo_guardar(_persona uuid, _grupo uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare empresa uuid := public.current_tenant_id(); yo uuid := (select auth.uid()); dueno boolean := public.es_dueno((select auth.uid()));
begin
  if not public.puedo_editar_organigrama() then
    raise exception 'No puedes cambiar el organigrama' using errcode = '42501';
  end if;
  if _persona = yo and not dueno then
    raise exception 'Nadie cambia su propio grupo' using errcode = '42501';
  end if;
  if not dueno and (public.es_admin_o_dueno(_persona) or public.es_rh(_persona)) then
    raise exception 'A un admin, a RR. HH. o al dueño solo los mueve el dueño' using errcode = '42501';
  end if;
  if not exists (select 1 from public.tenant_members m where m.user_id = _persona and m.tenant_id = empresa) then
    raise exception 'Esa persona no es de esta empresa' using errcode = '22023';
  end if;
  if _grupo is null then
    delete from public.personas_grupo where user_id = _persona and tenant_id = empresa;
    return;
  end if;
  if not exists (select 1 from public.grupos_empresa g where g.id = _grupo and g.tenant_id = empresa) then
    raise exception 'Ese grupo no es de esta empresa' using errcode = '22023';
  end if;
  insert into public.personas_grupo(user_id, tenant_id, grupo_id, updated_by, updated_at)
  values (_persona, empresa, _grupo, yo, now())
  on conflict (user_id, tenant_id) do update set grupo_id = excluded.grupo_id, updated_by = yo, updated_at = now();
end $$;

-- ─── 5. Con el interruptor prendido, la BASE también filtra Cowork ───────────
-- Antes: el video lo bloqueaba el servidor, pero la lista de salas y quién está
-- en cada una se la mandaba la base a cualquier anfitrión; el filtro era solo de
-- pantalla. Ahora el anfitrión recibe solo las salas que ve (y su gente).
alter policy "Hosts see all rooms" on public.cowork_rooms
  using (public.is_cowork_host((select auth.uid()), session_id)
         and (not public.cowork_accesos_mandan((select auth.uid()))
              or id in (select v from public.cowork_salas_visibles((select auth.uid())) v)));
alter policy "Hosts see all assignments" on public.cowork_room_assignments
  using (public.is_cowork_host((select auth.uid()), session_id)
         and (not public.cowork_accesos_mandan((select auth.uid()))
              or room_id in (select v from public.cowork_salas_visibles((select auth.uid())) v)));

-- Entrar como anfitrión (con código de anfitrión o por ser admin del sistema
-- viejo): con el interruptor prendido, también hace falta ver alguna sala de ese
-- Cowork. null = el interruptor está apagado.
create or replace function public.cowork_puede_ser_anfitrion(_session uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select case when not public.cowork_accesos_mandan((select auth.uid())) then null
  else public.cowork_puede_supervisar((select auth.uid()), _session) end;
$$;
revoke all on function public.cowork_puede_ser_anfitrion(uuid) from public, anon;
grant execute on function public.cowork_puede_ser_anfitrion(uuid) to authenticated;

-- updateRoom / closeRoom mandan solo la sala: la sesión se saca de la sala.
create or replace function public.cowork_puede_entrar_sala(_session uuid, _room uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select case when not public.cowork_accesos_mandan((select auth.uid())) then null
  else public.es_dueno((select auth.uid()))
    or (exists (select 1 from public.cowork_rooms r where r.id = _room and r.session_id = coalesce(_session, r.session_id))
        and _room in (select v from public.cowork_salas_visibles((select auth.uid())) v)) end;
$$;
