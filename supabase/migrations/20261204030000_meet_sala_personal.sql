-- MEET COMO ZOOM: «MI SALA» (Alvaro, 03/12/2026).
-- Cada persona tiene UNA sala fija, con un link que nunca cambia (como la sala
-- personal de Zoom). No cuenta en el tope de reuniones abiertas y no se cierra
-- sola cuando sale el último (las demás sí: livekit-webhook, room_finished).
-- Solo suma: una columna con valor por defecto y un índice. No borra nada.

alter table public.meet_rooms
  add column if not exists personal boolean not null default false;

comment on column public.meet_rooms.personal is
  'Sala fija de la persona («Mi sala»): link que no cambia, no se cierra al vaciarse ni cuenta en el tope.';

-- Una sola «Mi sala» abierta por persona.
create unique index if not exists meet_rooms_una_sala_personal
  on public.meet_rooms (created_by)
  where personal and status = 'active';
