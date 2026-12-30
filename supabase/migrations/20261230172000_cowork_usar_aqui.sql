-- Arbitraje de entrada, independiente de asistencia y de los permisos de LiveKit.
-- Cada sala e identidad admite una reserva. Solo un clic explícito la traslada.
begin;
create table if not exists public.cowork_equipo_sala (
  user_id uuid not null references auth.users(id) on delete cascade,
  sala text not null,
  intento uuid not null,
  vence timestamptz not null,
  primary key (user_id, sala)
);
alter table public.cowork_equipo_sala enable row level security;
revoke all on public.cowork_equipo_sala from public, anon, authenticated;

create or replace function public.cowork_uso_sala(
  p_sala text, p_intento uuid, p_accion text, p_equipo text default null
) returns boolean
language plpgsql security definer set search_path = ''
as $func$
declare
  u uuid := auth.uid();
  ahora timestamptz := clock_timestamp();
  limite timestamptz := ahora + interval '90 seconds';
begin
  if u is null or p_intento is null or p_sala is null or length(p_sala) > 120
     or p_sala !~ '^cowork_[a-zA-Z0-9_-]+$' or p_accion is null then
    raise exception 'Solicitud de sala inválida' using errcode = '22023';
  end if;
  -- Una salida o un latido tardío nunca puede quitar la reserva del sucesor.
  if p_accion = 'soltar' then
    update public.cowork_equipo_sala set vence = '-infinity'
      where user_id = u and sala = p_sala and intento = p_intento;
    return found;
  elsif p_accion = 'renovar' then
    update public.cowork_equipo_sala set vence = limite
      where user_id = u and sala = p_sala and intento = p_intento and vence <> '-infinity';
    return found;
  elsif p_accion not in ('reservar', 'trasladar') then
    raise exception 'Acción de sala inválida' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.cowork_memberships m
    join public.cowork_sessions s on s.id = m.session_id
    where m.user_id = u and (
      s.host_hub_livekit_room = p_sala
      or exists (select 1 from public.cowork_rooms r where r.session_id = s.id and r.livekit_room_name = p_sala)
      or exists (select 1 from public.cowork_meets g where g.session_id = s.id and g.livekit_room_name = p_sala)
      or exists (select 1 from public.cowork_host_requests h where h.session_id = s.id and h.oneone_livekit_room = p_sala)
    )
  ) then
    raise exception 'Sala no disponible' using errcode = '42501';
  end if;

  -- Protege también a quien entró antes del despliegue. Solo lee señales propias.
  if p_accion = 'reservar' and not exists (
    select 1 from public.cowork_equipo_sala where user_id = u and sala = p_sala
  ) and exists (
    select 1 from public.cowork_tiempo_segmentos t
    join public.cowork_sessions s on s.id = t.session_id
    left join public.cowork_rooms r on r.id = t.room_id and r.session_id = t.session_id
    where t.user_id = u and t.ended_at is null and t.last_seen_at > ahora - interval '45 seconds'
      and t.equipo is not null and t.equipo is distinct from p_equipo
      and t.estado in ('activo','meet','pausa','sin_camara','sin_pantalla','fuera_de_camara')
      and (r.livekit_room_name = p_sala or (t.room_id is null and s.host_hub_livekit_room = p_sala))
  ) then
    return false;
  end if;

  insert into public.cowork_equipo_sala as actual(user_id, sala, intento, vence)
    values (u, p_sala, p_intento, limite)
    on conflict (user_id, sala) do update set intento = excluded.intento, vence = excluded.vence
    where actual.vence <= ahora or actual.intento = p_intento or p_accion = 'trasladar';
  return found;
end;
$func$;
revoke all on function public.cowork_uso_sala(text,uuid,text,text) from public, anon;
grant execute on function public.cowork_uso_sala(text,uuid,text,text) to authenticated;
commit;
