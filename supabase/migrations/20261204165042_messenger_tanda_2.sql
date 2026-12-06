-- ═══════════════════════════════════════════════════════════════════════════
-- MESSENGER COMO WHATSAPP, TANDA 2 (Alvaro, 04/12/2026). Solo AGREGA: no borra
-- ni cambia nada de lo que ya existe.
--   1. Reenviar: la marca «Reenviado» en el mensaje (chat_messages.reenviado).
--   2. Compartir contacto: a quién apunta la tarjeta (chat_messages.contacto_id),
--      siempre alguien de la MISMA empresa que quien la manda.
--   3. Encuestas: la pregunta y sus opciones (chat_encuestas) y los votos
--      (chat_votos). El mensaje lleva chat_messages.es_encuesta.
--   4. Vista previa de links: lo que se leyó de cada página (chat_vistas_link).
--      Lo escribe SOLO la edge messenger-vista-link con la llave de servicio.
--   5. «Últ. vez hoy 10:42»: cuándo estuvo cada persona en Maven por última vez
--      (chat_ultima_vez). Es una OPCIÓN DE POSICIÓN, apagada por defecto
--      (N:msg.ultima_vez = «mostrar mi última vez»): la ve toda la empresa solo
--      si la Posición de esa persona la tiene. La cambian los de arriba, nunca
--      la propia (igual que las demás opciones de Roles y accesos).
-- Idempotente: se puede correr dos veces.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1 y 2. Columnas nuevas del mensaje ─────────────────────────────────────
alter table public.chat_messages add column if not exists reenviado boolean not null default false;
alter table public.chat_messages add column if not exists es_encuesta boolean not null default false;
alter table public.chat_messages add column if not exists contacto_id uuid references auth.users(id) on delete set null;

-- La tarjeta de contacto solo puede apuntar a alguien de la misma empresa.
create or replace function public.chat_contacto_de_mi_empresa() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.contacto_id is not null and (tg_op = 'INSERT' or new.contacto_id is distinct from old.contacto_id) then
    if not exists (
      select 1 from public.tenant_members a
      join public.tenant_members b on b.tenant_id = a.tenant_id
      where a.user_id = new.sender_id and b.user_id = new.contacto_id
    ) then
      raise exception 'contacto_fuera_de_la_empresa' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists chat_contacto_de_mi_empresa on public.chat_messages;
create trigger chat_contacto_de_mi_empresa before insert or update of contacto_id on public.chat_messages
  for each row execute function public.chat_contacto_de_mi_empresa();

-- ─── 3. Encuestas ───────────────────────────────────────────────────────────
create table if not exists public.chat_encuestas (
  message_id uuid primary key references public.chat_messages(id) on delete cascade,
  pregunta text not null check (char_length(btrim(pregunta)) between 1 and 300),
  opciones text[] not null check (array_length(opciones, 1) between 2 and 12),
  varias boolean not null default false,
  creada_por uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.chat_encuestas enable row level security;

create table if not exists public.chat_votos (
  message_id uuid not null references public.chat_encuestas(message_id) on delete cascade,
  user_id uuid not null default auth.uid(),
  opcion smallint not null check (opcion >= 0),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, opcion)
);
alter table public.chat_votos enable row level security;

do $mig$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='chat_encuestas' and policyname='encuestas: ver si participo') then
    create policy "encuestas: ver si participo" on public.chat_encuestas for select to authenticated
      using (exists (select 1 from public.chat_messages m where m.id = message_id
                     and public.is_chat_participant((select auth.uid()), m.conversation_id)));
  end if;
  -- Solo quien mandó el mensaje (y recién, desde la app) le pone su encuesta.
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='chat_encuestas' and policyname='encuestas: crear en mi mensaje') then
    create policy "encuestas: crear en mi mensaje" on public.chat_encuestas for insert to authenticated
      with check (creada_por = (select auth.uid()) and exists (
        select 1 from public.chat_messages m where m.id = message_id and m.sender_id = (select auth.uid())
          and m.es_encuesta and not m.is_deleted));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='chat_votos' and policyname='votos: ver si participo') then
    create policy "votos: ver si participo" on public.chat_votos for select to authenticated
      using (exists (select 1 from public.chat_messages m where m.id = message_id
                     and public.is_chat_participant((select auth.uid()), m.conversation_id)));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='chat_votos' and policyname='votos: votar si participo') then
    create policy "votos: votar si participo" on public.chat_votos for insert to authenticated
      with check (user_id = (select auth.uid()) and exists (
        select 1 from public.chat_messages m where m.id = message_id and not m.is_deleted
          and public.is_chat_participant((select auth.uid()), m.conversation_id)));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='chat_votos' and policyname='votos: quitar el mío') then
    create policy "votos: quitar el mío" on public.chat_votos for delete to authenticated
      using (user_id = (select auth.uid()));
  end if;
end
$mig$;
revoke update on public.chat_encuestas, public.chat_votos from anon, authenticated;

-- El voto tiene que ser una opción que existe; si la encuesta es de UNA respuesta,
-- votar otra cambia el voto (como WhatsApp).
create or replace function public.chat_voto_valido() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare _e public.chat_encuestas;
begin
  select * into _e from public.chat_encuestas where message_id = new.message_id;
  if _e.message_id is null or new.opcion >= coalesce(array_length(_e.opciones, 1), 0) then
    raise exception 'opcion_invalida' using errcode = '22023';
  end if;
  if not _e.varias then
    delete from public.chat_votos where message_id = new.message_id and user_id = new.user_id and opcion <> new.opcion;
  end if;
  return new;
end $$;
drop trigger if exists chat_voto_valido on public.chat_votos;
create trigger chat_voto_valido before insert on public.chat_votos
  for each row execute function public.chat_voto_valido();

-- Los votos en vivo.
do $mig$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_votos') then
    alter publication supabase_realtime add table public.chat_votos;
  end if;
end
$mig$;

-- ─── 4. Vista previa de links ───────────────────────────────────────────────
create table if not exists public.chat_vistas_link (
  url text primary key check (char_length(url) <= 2048),
  ok boolean not null default false,
  titulo text,
  descripcion text,
  imagen text,
  sitio text,
  actualizada_at timestamptz not null default now()
);
alter table public.chat_vistas_link enable row level security;
do $mig$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='chat_vistas_link' and policyname='vistas de link: leer') then
    create policy "vistas de link: leer" on public.chat_vistas_link for select to authenticated using (true);
  end if;
end
$mig$;
revoke insert, update, delete on public.chat_vistas_link from anon, authenticated;

-- ─── 5. Últ. vez ────────────────────────────────────────────────────────────
create table if not exists public.chat_ultima_vez (
  user_id uuid primary key references auth.users(id) on delete cascade,
  visto_at timestamptz not null default now()
);
alter table public.chat_ultima_vez enable row level security;
-- Nadie la lee ni la escribe directo: solo por las dos funciones de abajo.
revoke all on public.chat_ultima_vez from anon, authenticated;

-- La app la marca al esconderse la pestaña y cada pocos minutos mientras se usa.
create or replace function public.chat_marcar_ultima_vez() returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.chat_ultima_vez (user_id, visto_at)
  select auth.uid(), now() where auth.uid() is not null
  on conflict (user_id) do update set visto_at = excluded.visto_at;
$$;
revoke all on function public.chat_marcar_ultima_vez() from public, anon;
grant execute on function public.chat_marcar_ultima_vez() to authenticated;

-- La de otra persona: solo de mi misma empresa y solo si su Posición la muestra
-- (N:msg.ultima_vez). Si no, null: la pantalla no dice nada.
create or replace function public.chat_ultima_vez_de(_uid uuid) returns timestamptz
language sql stable security definer set search_path = public, pg_temp as $$
  select u.visto_at from public.chat_ultima_vez u
  where u.user_id = _uid
    and auth.uid() is not null
    and exists (select 1 from public.tenant_members a join public.tenant_members b on b.tenant_id = a.tenant_id
                where a.user_id = auth.uid() and b.user_id = _uid)
    and public.tiene_funcion(_uid, 'N:msg.ultima_vez');
$$;
revoke all on function public.chat_ultima_vez_de(uuid) from public, anon;
grant execute on function public.chat_ultima_vez_de(uuid) to authenticated;

-- La opción nueva en el catálogo de Posiciones y en las claves válidas (pegada
-- después de N:msg.difusion, sobre la definición VIVA de cada función).
do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.posiciones_funciones_catalogo'::regproc);
  if position('N:msg.ultima_vez' in d) = 0 then
    if position('(''N:msg.difusion'',''Mensajes''),' in d) = 0 then
      raise exception 'posiciones_funciones_catalogo cambió: no se encuentra N:msg.difusion';
    end if;
    execute replace(d, '(''N:msg.difusion'',''Mensajes''),',
                       '(''N:msg.difusion'',''Mensajes''),' || chr(10) || '(''N:msg.ultima_vez'',''Mensajes''),');
  end if;
  d := pg_get_functiondef('public.posicion_clave_valida'::regproc);
  if position('N:msg.ultima_vez' in d) = 0 then
    if position('''N:msg.difusion'',' in d) = 0 then
      raise exception 'posicion_clave_valida cambió: no se encuentra N:msg.difusion';
    end if;
    execute replace(d, '''N:msg.difusion'',', '''N:msg.difusion'',''N:msg.ultima_vez'',');
  end if;
end
$mig$;
