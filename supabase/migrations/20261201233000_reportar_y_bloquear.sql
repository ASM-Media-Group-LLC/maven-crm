-- REPORTAR Y BLOQUEAR EN EL CHAT (01/12/2026, app de iPhone). Apple lo exige a toda
-- app con chat (guía 1.2): poder reportar contenido o personas y bloquearlas.
-- Alvaro decidió que el reporte le llegue al admin de SU empresa (no a Maven).
--
--  · chat_bloqueos: quién bloqueó a quién. La persona bloqueada ya no le puede
--    escribir por privado, no le suena con llamadas ni avisos, y sus mensajes en
--    grupos se le ocultan a quien la bloqueó. No se le avisa a la bloqueada.
--  · chat_reportes: el reporte, con una copia del mensaje tal como estaba (aunque
--    después lo borren). Lo crea la RPC reportar_en_chat, que avisa a los admins.

-- ── Bloqueos ──────────────────────────────────────────────────────────────
create table if not exists public.chat_bloqueos (
  quien      uuid not null references auth.users(id) on delete cascade,
  bloqueado  uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (quien, bloqueado),
  constraint chat_bloqueos_no_a_si_mismo check (quien <> bloqueado)
);
create index if not exists idx_chat_bloqueos_bloqueado on public.chat_bloqueos(bloqueado);

alter table public.chat_bloqueos enable row level security;

create policy "ver mis bloqueos" on public.chat_bloqueos
  for select using (quien = (select auth.uid()));
create policy "bloquear" on public.chat_bloqueos
  for insert with check (quien = (select auth.uid()));
create policy "desbloquear" on public.chat_bloqueos
  for delete using (quien = (select auth.uid()));

grant select, insert, delete on public.chat_bloqueos to authenticated;

comment on table public.chat_bloqueos is
  'Bloqueos del Messenger (exigencia de la App Store). Cada uno ve y maneja solo los suyos; la persona bloqueada no se entera.';

-- Un privado con alguien que me bloqueó no admite mensajes nuevos míos.
create or replace function public.chat_bloqueo_frena_privado()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if exists (
    select 1
    from public.chat_conversations c
    join public.chat_participants p on p.conversation_id = c.id and p.user_id <> new.sender_id
    join public.chat_bloqueos b on b.quien = p.user_id and b.bloqueado = new.sender_id
    where c.id = new.conversation_id and c.type = 'direct'
  ) then
    raise exception 'You can''t message this person' using errcode = 'P0001', hint = 'bloqueado';
  end if;
  return new;
end $$;

drop trigger if exists chat_bloqueo_frena_privado on public.chat_messages;
create trigger chat_bloqueo_frena_privado
  before insert on public.chat_messages
  for each row execute function public.chat_bloqueo_frena_privado();

-- ── Reportes ──────────────────────────────────────────────────────────────
create table if not exists public.chat_reportes (
  id              uuid primary key default gen_random_uuid(),
  reporta         uuid references auth.users(id) on delete set null,
  reportado       uuid references auth.users(id) on delete set null,
  conversation_id uuid,
  message_id      uuid,
  motivo          text not null check (motivo in ('acoso', 'spam', 'inapropiado', 'suplantacion', 'otro')),
  detalle         text check (detalle is null or char_length(detalle) <= 1000),
  -- Copia del mensaje al momento del reporte (texto o nombre del archivo).
  contenido       text,
  estado          text not null default 'nuevo' check (estado in ('nuevo', 'revisado', 'descartado')),
  revisado_por    uuid references auth.users(id) on delete set null,
  revisado_at     timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists idx_chat_reportes_estado on public.chat_reportes(estado, created_at desc);

alter table public.chat_reportes enable row level security;

-- Quien reporta ve los suyos; el dueño y los admins, todos. Nadie inserta directo
-- (solo por la RPC), y el estado lo cambian solo dueño/admins.
create policy "ver reportes" on public.chat_reportes
  for select using (reporta = (select auth.uid()) or public.es_admin_o_dueno((select auth.uid())));
create policy "revisar reportes" on public.chat_reportes
  for update using (public.es_admin_o_dueno((select auth.uid())))
  with check (public.es_admin_o_dueno((select auth.uid())));

grant select, update on public.chat_reportes to authenticated;

comment on table public.chat_reportes is
  'Reportes del Messenger (exigencia de la App Store). Los crea reportar_en_chat; los revisan el dueño y los admins de la empresa.';

create or replace function public.reportar_en_chat(
  _reportado uuid,
  _motivo text,
  _message_id uuid default null,
  _detalle text default null,
  _bloquear boolean default false
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  _yo uuid := (select auth.uid());
  _conv uuid;
  _contenido text;
  _id uuid;
  _nombre text;
begin
  if _yo is null then raise exception 'Sin sesión'; end if;
  if _reportado is null or _reportado = _yo then raise exception 'Persona inválida'; end if;
  if _motivo not in ('acoso', 'spam', 'inapropiado', 'suplantacion', 'otro') then raise exception 'Motivo inválido'; end if;

  -- Si es un mensaje: tiene que ser de esa persona y de una conversación donde estoy.
  if _message_id is not null then
    select m.conversation_id, coalesce(nullif(m.content, ''), m.file_name)
      into _conv, _contenido
    from public.chat_messages m
    where m.id = _message_id and m.sender_id = _reportado
      and exists (select 1 from public.chat_participants p where p.conversation_id = m.conversation_id and p.user_id = _yo);
    if _conv is null then raise exception 'Mensaje no encontrado'; end if;
  end if;

  insert into public.chat_reportes (reporta, reportado, conversation_id, message_id, motivo, detalle, contenido)
  values (_yo, _reportado, _conv, _message_id, _motivo, nullif(left(coalesce(_detalle, ''), 1000), ''), left(_contenido, 2000))
  returning id into _id;

  if _bloquear then
    insert into public.chat_bloqueos (quien, bloqueado) values (_yo, _reportado) on conflict do nothing;
  end if;

  -- Aviso a cada admin y al dueño (menos a quien reporta y a la persona reportada).
  select full_name into _nombre from public.profiles where id = _reportado;
  insert into public.notifications (user_id, title, message, type, module_origin, reference_type, reference_id, deep_link_url, priority)
  select a.id,
         'New chat report',
         coalesce(_nombre, 'A member') || ' was reported (' || _motivo || '). Review it in Messenger → Reports.',
         'chat_reporte', 'Messenger', 'chat_reporte', _id::text, '/messenger/reportes', 'medium'
  from public.profiles a
  where a.deleted_at is null
    and a.id <> _yo and a.id <> _reportado
    and public.es_admin_o_dueno(a.id);

  return _id;
end $$;

revoke all on function public.reportar_en_chat(uuid, text, uuid, text, boolean) from public, anon;
grant execute on function public.reportar_en_chat(uuid, text, uuid, text, boolean) to authenticated;
