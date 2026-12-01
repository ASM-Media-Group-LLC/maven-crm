-- «VER COMO ESTA PERSONA», COMO BLU (Alvaro, 01/12/2026). Solo el dueño. Navega
-- Maven con el menú, los permisos, el alcance y las salas de Cowork de otra
-- persona, y NADA se puede guardar mientras tanto.
--
--  · funciones_posicion_de(persona): lo mismo que mis_funciones_posicion, pero de
--    otra persona (la pantalla arma el menú y los permisos con esto).
--  · ver_como_funciones / ver_como_salas: solo el dueño, solo gente de su empresa.
--  · SOLO LECTURA EN LA BASE: con la cabecera «x-maven-ver-como» la API corre la
--    consulta en una transacción de solo lectura (pgrst.db_pre_request): cualquier
--    escritura —también dentro de funciones— la rechaza la base, no la pantalla.
--    La cabecera solo puede quitarle poder a quien la manda; nunca da más.

-- ─── Lo de otra persona ─────────────────────────────────────────────────────
do $mig$
declare d text; ancla text := 'with yo as materialized(select (select auth.uid()) id)';
begin
  d := pg_get_functiondef('public.mis_funciones_posicion()'::regprocedure);
  if position(ancla in d) = 0 then
    raise exception 'mis_funciones_posicion cambió: no se encuentra «%»', ancla;
  end if;
  d := replace(d, 'FUNCTION public.mis_funciones_posicion()', 'FUNCTION public.funciones_posicion_de(_uid uuid)');
  d := replace(d, ancla, 'with yo as materialized(select _uid id)');
  execute d;
end
$mig$;
revoke all on function public.funciones_posicion_de(uuid) from public, anon, authenticated;

create or replace function public.ver_como_funciones(_persona uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare yo uuid := (select auth.uid());
begin
  if yo is null or not public.es_dueno(yo) then
    raise exception 'Solo el dueño puede ver Maven como otra persona' using errcode = '42501';
  end if;
  if not exists (select 1 from public.tenant_members a join public.tenant_members b on b.tenant_id = a.tenant_id
                  where a.user_id = yo and b.user_id = _persona and a.tenant_id = public.current_tenant_id()) then
    raise exception 'Esa persona no es de tu empresa' using errcode = '42501';
  end if;
  return public.funciones_posicion_de(_persona)
      || jsonb_build_object('nombre', (select full_name from public.profiles where id = _persona),
                            'es_admin', public.es_admin_o_dueno(_persona));
end $$;
revoke all on function public.ver_como_funciones(uuid) from public, anon;
grant execute on function public.ver_como_funciones(uuid) to authenticated;

create or replace function public.ver_como_salas(_persona uuid, _session uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare yo uuid := (select auth.uid());
begin
  if yo is null or not public.es_dueno(yo) then
    raise exception 'Solo el dueño puede ver Maven como otra persona' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(r.id), '[]') from public.cowork_rooms r
           where r.session_id = _session and r.id in (select v from public.cowork_salas_visibles(_persona) v));
end $$;
revoke all on function public.ver_como_salas(uuid, uuid) from public, anon;
grant execute on function public.ver_como_salas(uuid, uuid) to authenticated;

-- ─── Solo lectura en la base ─────────────────────────────────────────────────
-- Corre antes de CADA pedido a la API. A prueba de fallas: si algo sale mal al
-- leer la cabecera, no hace nada (nunca tumba un pedido).
create or replace function public.ver_como_pre_request()
returns void language plpgsql set search_path = public, pg_temp as $$
declare h text;
begin
  begin
    h := current_setting('request.headers', true)::json->>'x-maven-ver-como';
  exception when others then
    h := null;
  end;
  if coalesce(h, '') <> '' then
    set local transaction_read_only = on;
  end if;
end $$;
grant execute on function public.ver_como_pre_request() to anon, authenticated, service_role;

alter role authenticator set pgrst.db_pre_request = 'public.ver_como_pre_request';
notify pgrst, 'reload config';
