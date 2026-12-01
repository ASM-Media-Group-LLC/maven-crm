-- Messenger «como WhatsApp», ronda 4 (Alvaro, 01/12/2026). Solo AGREGA: no cambia
-- ninguna tabla ni regla existente.
--   1. Mensajes fijados arriba del chat (hasta 3). En grupos solo los admins del grupo;
--      en chats de dos, cualquiera de los dos.
--   2. Mensajes destacados ⭐ (cada persona los suyos).
--   3. Texto de las notas de voz (lo escribe la edge messenger-transcribir).
--   4. Listas de difusión guardadas (cada dueño las suyas) y el permiso N:msg.difusion.

-- 1 ── Fijados ────────────────────────────────────────────────────────────────
create table if not exists public.chat_mensajes_fijados (
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  fijado_por uuid not null default auth.uid(),
  fijado_at timestamptz not null default now(),
  primary key (conversation_id, message_id)
);
alter table public.chat_mensajes_fijados enable row level security;

create or replace function public.chat_puede_fijar(_uid uuid, _conv uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.chat_participants p
    join public.chat_conversations c on c.id = p.conversation_id
    where p.conversation_id = _conv and p.user_id = _uid
      and (c.type <> 'group' or p.role = 'admin')
  );
$$;
revoke all on function public.chat_puede_fijar(uuid, uuid) from public, anon;
grant execute on function public.chat_puede_fijar(uuid, uuid) to authenticated;

create policy "fijados: ver si participo" on public.chat_mensajes_fijados
  for select to authenticated using (public.is_chat_participant((select auth.uid()), conversation_id));
create policy "fijados: fijar si puedo" on public.chat_mensajes_fijados
  for insert to authenticated with check (
    fijado_por = (select auth.uid())
    and public.chat_puede_fijar((select auth.uid()), conversation_id)
    and exists (select 1 from public.chat_messages m where m.id = message_id and m.conversation_id = chat_mensajes_fijados.conversation_id and not m.is_deleted)
  );
create policy "fijados: quitar si puedo" on public.chat_mensajes_fijados
  for delete to authenticated using (public.chat_puede_fijar((select auth.uid()), conversation_id));

-- Como WhatsApp: hasta 3 fijados; el cuarto saca al más viejo.
create or replace function public.chat_fijados_maximo_tres() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.chat_mensajes_fijados f
  where f.conversation_id = new.conversation_id
    and f.message_id in (
      select message_id from public.chat_mensajes_fijados
      where conversation_id = new.conversation_id
      order by fijado_at desc offset 3
    );
  return null;
end $$;
drop trigger if exists chat_fijados_maximo_tres on public.chat_mensajes_fijados;
create trigger chat_fijados_maximo_tres after insert on public.chat_mensajes_fijados
  for each row execute function public.chat_fijados_maximo_tres();

-- 2 ── Destacados ─────────────────────────────────────────────────────────────
create table if not exists public.chat_destacados (
  user_id uuid not null default auth.uid(),
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, message_id)
);
create index if not exists chat_destacados_por_persona on public.chat_destacados (user_id, created_at desc);
alter table public.chat_destacados enable row level security;
create policy "destacados: los míos" on public.chat_destacados
  for select to authenticated using (user_id = (select auth.uid()));
create policy "destacados: destacar si participo" on public.chat_destacados
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.chat_messages m where m.id = message_id
                and public.is_chat_participant((select auth.uid()), m.conversation_id))
  );
create policy "destacados: quitar los míos" on public.chat_destacados
  for delete to authenticated using (user_id = (select auth.uid()));

-- 3 ── Texto de las notas de voz ──────────────────────────────────────────────
create table if not exists public.chat_transcripciones (
  message_id uuid primary key references public.chat_messages(id) on delete cascade,
  texto text not null,
  dudosa boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.chat_transcripciones enable row level security;
-- Solo se lee; la escribe la edge con la llave de servicio.
create policy "transcripciones: ver si participo" on public.chat_transcripciones
  for select to authenticated using (exists (
    select 1 from public.chat_messages m where m.id = message_id
      and public.is_chat_participant((select auth.uid()), m.conversation_id)));

-- 4 ── Listas de difusión ─────────────────────────────────────────────────────
create table if not exists public.chat_listas_difusion (
  id uuid primary key default gen_random_uuid(),
  dueno uuid not null default auth.uid(),
  nombre text not null check (char_length(nombre) between 1 and 80),
  miembros uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists chat_listas_difusion_dueno on public.chat_listas_difusion (dueno);
alter table public.chat_listas_difusion enable row level security;
create policy "difusión: las mías" on public.chat_listas_difusion
  for all to authenticated
  using (dueno = (select auth.uid()))
  with check (dueno = (select auth.uid()) and coalesce(
    public.posicion_decision((select auth.uid()), 'N:msg.difusion'),
    public.is_in_role_group((select auth.uid()), 'admin')));

-- Permiso nuevo «Mandar a varios (difusión)» en la fila Mensajes del catálogo y en
-- la lista de claves válidas. Se agrega sobre la definición VIVA de cada función
-- (pegado después de N:msg.grupo), así no se pisa nada de lo que otros agregaron.
do $$
declare d text;
begin
  select pg_get_functiondef('public.posiciones_funciones_catalogo()'::regprocedure) into d;
  if position('N:msg.difusion' in d) = 0 then
    execute replace(d, $q$('N:msg.grupo','Mensajes'),$q$, $q$('N:msg.grupo','Mensajes'),
('N:msg.difusion','Mensajes'),$q$);
  end if;
  select pg_get_functiondef('public.posicion_clave_valida(text)'::regprocedure) into d;
  if position('N:msg.difusion' in d) = 0 then
    execute replace(d, $q$'N:msg.grupo',$q$, $q$'N:msg.grupo','N:msg.difusion',$q$);
  end if;
end $$;
