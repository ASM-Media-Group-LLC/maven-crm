-- Solo el servidor marca una asignación como interrumpida. Una fila antigua o
-- desactivada por otro motivo nunca da permiso para volver.
set local lock_timeout = '3s';
alter table public.cowork_room_assignments
  add column if not exists sin_senal_desde timestamptz,
  add column if not exists reanudada_at timestamptz;

-- Una sola operación. Un fallo al consultar los latidos revierte todo el
-- barrido y el cierre del reloj se limita al último latido de esa sala.
create or replace function public.cowork_recoger_inactivas(p_sesion uuid, p_anfitrion uuid)
returns integer language sql security invoker set search_path = '' as $$
  with cerradas as (
    update public.cowork_room_assignments a
       set is_active=false, sin_senal_desde=now()
     where a.session_id=p_sesion and a.is_active
       and greatest(a.assigned_at,a.reanudada_at) < now()-interval '3 minutes'
       and exists (
         select 1 from public.cowork_memberships m
         join public.cowork_sessions s on s.id=m.session_id and s.status='active'
         where m.session_id=a.session_id and m.user_id=p_anfitrion and m.role='host'
       )
       and not exists (
         select 1 from public.cowork_tiempo_segmentos t
          where t.user_id=a.user_id and t.session_id=a.session_id
            and t.last_seen_at >= now()-interval '3 minutes'
       )
    returning a.user_id,a.session_id,a.room_id
  ), fin as (
    update public.cowork_tiempo_segmentos t set ended_at=t.last_seen_at
      from cerradas c where (t.user_id,t.session_id,t.room_id)=(c.user_id,c.session_id,c.room_id)
        and t.ended_at is null and t.last_seen_at < now()-interval '3 minutes'
  )
  select count(*)::integer from cerradas
$$;

-- Reintento del participante ya autenticado. No crea membresía, sala, turno
-- ni tiempo trabajado. La sala no viene del cliente y la reserva de dispositivo
-- sigue siendo obligatoria antes de conectarse.
create or replace function public.cowork_reanudar_tras_corte(p_sesion uuid, p_usuario uuid)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  sala uuid;
begin
  update public.cowork_room_assignments a
     set is_active=true, sin_senal_desde=null, reanudada_at=now()
    from public.cowork_sessions s
    join public.cowork_memberships m on m.session_id=s.id and m.user_id=p_usuario and m.role='participant'
    join public.tenant_members e on e.tenant_id=s.tenant_id and e.user_id=m.user_id
    join public.cowork_sala_fija f on f.session_id=s.id and f.user_id=m.user_id
    join public.cowork_rooms r on r.session_id=s.id and r.id=f.room_id
   where s.id=p_sesion and s.status='active'
     and a.session_id=s.id and a.user_id=p_usuario and a.room_id=f.room_id
     and not a.is_active and a.sin_senal_desde > now()-interval '15 minutes'
     and f.updated_at <= a.sin_senal_desde and m.joined_at <= a.sin_senal_desde
     and exists (
       -- Exigir señal en la misma jornada impide reabrir un turno nuevo o
       -- encadenar regresos cuando nunca llegó a restablecerse la llamada.
       select 1 from public.turno_marcas t
       join public.cowork_tiempo_segmentos b on b.user_id=t.user_id and b.last_seen_at>=t.inicio
       where t.user_id=a.user_id and t.fin is null
         and b.session_id=a.session_id and b.room_id=a.room_id
         and b.last_seen_at between greatest(a.assigned_at,a.reanudada_at) and a.sin_senal_desde
     )
     and not exists (
       select 1 from public.cowork_room_assignments otra where otra.user_id=a.user_id
         and otra.id<>a.id and (otra.is_active or otra.assigned_at>=a.assigned_at)
     )
  returning a.room_id into sala;
  return sala;
exception when unique_violation then
  -- Si la sala cambió mientras se recuperaba, manda la nueva asignación.
  return null;
end
$$;

revoke all on function public.cowork_recoger_inactivas(uuid,uuid),
  public.cowork_reanudar_tras_corte(uuid,uuid) from public,anon,authenticated;
grant execute on function public.cowork_recoger_inactivas(uuid,uuid),
  public.cowork_reanudar_tras_corte(uuid,uuid) to service_role;
