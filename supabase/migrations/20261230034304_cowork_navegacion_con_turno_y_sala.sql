-- El horario previsto por sí solo no prueba que la persona siga trabajando.
-- Solo se cambia el aviso de navegación. Los permisos de datos, las marcas,
-- las reglas de Argos y las excepciones por puesto siguen en su origen.
create or replace function public.mi_cowork_estado()
returns table (debe boolean, presente boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  with yo as (select auth.uid() as uid)
  select
    uid is not null
    and public.debe_estar_en_cowork(uid)
    and public.en_turno(uid)
    and exists (select 1 from public.horario_confirmado h where h.user_id = uid)
    and (not coalesce((select c.registra_horas from public.jornada_config_de(uid) c), true)
         or exists (select 1 from public.turno_marcas m where m.user_id = uid and m.fin is null))
    and not exists (select 1 from public.turno_pausas p where p.user_id = uid and p.fin is null)
    and not exists (select 1 from public.cowork_breaks b where b.user_id = uid
                    and b.ended_at is null and b.started_at > now() - interval '12 hours')
    and exists (
      select 1 from (
        select f.session_id, f.room_id from public.cowork_sala_fija f where f.user_id = uid
        union all
        select a.session_id, a.room_id from public.cowork_room_assignments a
          where a.user_id = uid and a.is_active
      ) asignada
      join public.cowork_sessions s on s.id = asignada.session_id and s.status = 'active'
      join public.tenant_members tm on tm.tenant_id = s.tenant_id and tm.user_id = uid
      join public.cowork_rooms r on r.id = asignada.room_id and r.session_id = s.id
      join public.cowork_memberships cm on cm.session_id = s.id and cm.user_id = uid
    ),
    public.presente_en_cowork(uid, now())
  from yo;
$$;
revoke all on function public.mi_cowork_estado() from public, anon;
grant execute on function public.mi_cowork_estado() to authenticated;
