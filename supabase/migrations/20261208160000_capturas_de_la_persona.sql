-- LAS FOTOS DE UNA PERSONA, RÁPIDO (08/12/2026).
-- La ficha pedía las fotos del mes directo a monitor_capturas. Las reglas de acceso de esa
-- tabla llaman argos_posicion_ve(user_id, …) por CADA fila (~5 ms por fila): 1000 fotos
-- tardaban ~5 s y con el mes avanzado el pedido se cortaba (error 500 por tiempo agotado).
-- La ficha salía sin «Nota del día» y sin fotos.
--
-- Estas dos funciones NO cambian quién puede ver qué: el permiso es el MISMO de las reglas
-- de monitor_capturas (copiado tal cual), pero se revisa UNA vez por persona en lugar de
-- una vez por foto. Las reglas de la tabla quedan como están.

-- ¿Quien pregunta puede ver las fotos de _target? = las reglas de lectura de
-- monitor_capturas: (posiciones_lectura, restrictiva) Y (alguna de las permisivas).
create or replace function public.puede_ver_capturas_de(_target uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  with yo as (select (select auth.uid()) as uid),
  v as (
    select yo.uid,
           public.posiciones_controlan(yo.uid) as controla,
           (public.argos_posicion_ve(_target, 'N:argos.presencia') or public.argos_posicion_ve(_target, 'N:argos.expediente')) as alcance
    from yo
  )
  select v.uid is not null and _target is not null
     -- posiciones_lectura (restrictiva)
     and ((not v.controla) or _target = v.uid or coalesce(v.alcance, false))
     -- las permisivas: propio · supervisor · concedida por Posición
     and (
       _target = v.uid
       or public.es_admin_o_dueno(v.uid)
       or (public.es_rh(v.uid) and not public.es_admin_o_dueno(_target))
       or _target in (select s.user_id from public.mi_equipo_supervisado() s(user_id))
       or (v.controla and coalesce(v.alcance, false))
     )
  from v;
$$;
revoke all on function public.puede_ver_capturas_de(uuid) from public, anon;
grant execute on function public.puede_ver_capturas_de(uuid) to authenticated;

-- Las fotos de una persona entre dos momentos (y, si se pide, de un solo tipo), de la
-- más nueva a la más vieja. Sin permiso no devuelve nada (igual que la tabla).
create or replace function public.capturas_de_la_persona(_user_id uuid, _desde timestamptz, _hasta timestamptz, _tipo text default null)
returns table (id uuid, tipo text, path text, nas_path text, en_nas boolean, fuera_de_lugar boolean, veredicto text, cara_visible boolean, perdonado boolean, created_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.id, c.tipo, c.path, c.nas_path, c.en_nas, c.fuera_de_lugar, c.veredicto, c.cara_visible, c.perdonado, c.created_at
  from public.monitor_capturas c
  where c.user_id = _user_id
    and c.created_at >= _desde and c.created_at <= _hasta
    and (_tipo is null or c.tipo = _tipo)
    and (select public.puede_ver_capturas_de(_user_id))
  order by c.created_at desc, c.id;
$$;
revoke all on function public.capturas_de_la_persona(uuid, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.capturas_de_la_persona(uuid, timestamptz, timestamptz, text) to authenticated;
