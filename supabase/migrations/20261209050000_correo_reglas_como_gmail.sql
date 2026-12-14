-- CORREO: REGLAS Y PESTAÑAS COMO GMAIL (Alvaro, 08/12/2026).
--
-- Su bandeja tenía 1.245 de 1.733 correos de «Maven CRM» (avisos automáticos):
-- lo de las personas se perdía. Pidió «la funcionalidad de Gmail para ordenar»,
-- prendida para todos y que cada quien pueda armar sus reglas a mano.
--
-- CÓMO ES (el modelo de Gmail): el correo NO se mueve de carpeta. Cada mensaje
-- de Recibidos lleva una `categoria` (null = Principal) y la pantalla lo muestra
-- en su pestaña. Nada toca el buzón real (IMAP): se puede apagar sin perder nada.
--   · 'maven'  → pestaña «Avisos de Maven»: lo que manda Maven solo. Para todos.
--   · cualquier otro texto → una pestaña propia de esa persona (la crea su regla).
--   · una regla con categoria 'principal' deja el correo en Principal aunque la
--     regla de base lo mandaría a otra pestaña («siempre en Principal»).
-- Una regla también puede poner una ETIQUETA (mail_labels) al llegar.

alter table public.mail_messages add column if not exists categoria text;
comment on column public.mail_messages.categoria is
  'Pestaña de Recibidos (como las categorías de Gmail). null = Principal; ''maven'' = Avisos de Maven; otro texto = pestaña propia. La pone mail_categorizar.';

create index if not exists idx_mail_messages_categoria
  on public.mail_messages (user_id, folder, categoria, date desc);

create table if not exists public.mail_reglas (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- Las tres condiciones son «contiene» (sin mayúsculas); vacía = no se mira.
  de          text not null default '' check (length(de) <= 200),
  asunto      text not null default '' check (length(asunto) <= 200),
  contiene    text not null default '' check (length(contiene) <= 200),
  -- Qué hace: pestaña y/o etiqueta.
  categoria   text check (categoria is null or length(btrim(categoria)) between 1 and 40),
  label_id    uuid references public.mail_labels(id) on delete cascade,
  activa      boolean not null default true,
  created_at  timestamptz not null default now(),
  constraint mail_reglas_con_condicion check (btrim(de) <> '' or btrim(asunto) <> '' or btrim(contiene) <> ''),
  constraint mail_reglas_con_accion check (categoria is not null or label_id is not null)
);
comment on table public.mail_reglas is
  'Reglas del correo de cada persona, como los filtros de Gmail: si el remitente / asunto / texto contiene X, va a una pestaña y/o recibe una etiqueta.';

create index if not exists idx_mail_reglas_user on public.mail_reglas (user_id, created_at);

alter table public.mail_reglas enable row level security;
drop policy if exists mail_reglas_propias on public.mail_reglas;
create policy mail_reglas_propias on public.mail_reglas
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ¿Este texto contiene aquel? Sin comodines: un «%» o «_» en la regla es literal.
create or replace function public.mail_contiene(_texto text, _busca text)
returns boolean
language sql
immutable
as $function$
  select btrim(coalesce(_busca, '')) = ''
      or position(lower(btrim(_busca)) in lower(coalesce(_texto, ''))) > 0;
$function$;

-- ¿La regla aplica a este correo?
create or replace function public.mail_regla_aplica(r public.mail_reglas, _de text, _asunto text, _snippet text)
returns boolean
language sql
immutable
as $function$
  select r.activa
     and public.mail_contiene(_de, r.de)
     and public.mail_contiene(_asunto, r.asunto)
     and public.mail_contiene(coalesce(_asunto, '') || ' ' || coalesce(_snippet, ''), r.contiene);
$function$;

-- La pestaña de un correo de Recibidos: primero las reglas de la persona (la más
-- vieja gana); si ninguna dice nada, la regla de base (lo que manda Maven).
create or replace function public.mail_categoria_de(_user uuid, _de text, _asunto text, _snippet text)
returns text
language sql
stable security definer
set search_path to 'public'
as $function$
  select nullif(coalesce(
    (select btrim(r.categoria) from public.mail_reglas r
      where r.user_id = _user and r.categoria is not null
        and public.mail_regla_aplica(r, _de, _asunto, _snippet)
      order by r.created_at, r.id limit 1),
    case when coalesce(_de, '') ~* 'noreply@(mail|envios)\.maven-ai\.me' then 'maven' end
  ), 'principal');
$function$;

-- Al llegar (o al volver a Recibidos), el correo recibe su pestaña.
create or replace function public.mail_categorizar()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if new.folder = 'INBOX' then
    if tg_op = 'INSERT' or old.folder is distinct from new.folder then
      new.categoria := public.mail_categoria_de(new.user_id, new.from_addr, new.subject, new.snippet);
    end if;
  else
    new.categoria := null;
  end if;
  return new;
end
$function$;

drop trigger if exists mail_messages_categorizar on public.mail_messages;
create trigger mail_messages_categorizar
  before insert or update of folder on public.mail_messages
  for each row execute function public.mail_categorizar();

-- Las etiquetas que ponen las reglas, al llegar.
create or replace function public.mail_etiquetar_por_regla()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if new.folder = 'INBOX' and coalesce(new.message_id, '') <> '' then
    insert into public.mail_message_labels (user_id, message_id, label_id)
    select new.user_id, new.message_id, r.label_id
      from public.mail_reglas r
     where r.user_id = new.user_id and r.label_id is not null
       and public.mail_regla_aplica(r, new.from_addr, new.subject, new.snippet)
    on conflict do nothing;
  end if;
  return null;
end
$function$;

drop trigger if exists mail_messages_etiquetar_por_regla on public.mail_messages;
create trigger mail_messages_etiquetar_por_regla
  after insert on public.mail_messages
  for each row execute function public.mail_etiquetar_por_regla();

-- «Aplicar también a los correos que ya llegaron»: rehace las pestañas de MIS
-- Recibidos con mis reglas de ahora y pone las etiquetas que falten.
create or replace function public.mail_reordenar_mis_recibidos()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_n integer;
begin
  if v_uid is null then raise exception 'sin sesión'; end if;
  update public.mail_messages m
     set categoria = c.cat
    from (select m2.id, public.mail_categoria_de(v_uid, m2.from_addr, m2.subject, m2.snippet) as cat
            from public.mail_messages m2
           where m2.user_id = v_uid and m2.folder = 'INBOX') c
   where m.id = c.id and m.categoria is distinct from c.cat;
  get diagnostics v_n = row_count;
  insert into public.mail_message_labels (user_id, message_id, label_id)
  select distinct v_uid, m.message_id, r.label_id
    from public.mail_messages m
    join public.mail_reglas r on r.user_id = v_uid and r.label_id is not null
   where m.user_id = v_uid and m.folder = 'INBOX' and coalesce(m.message_id, '') <> ''
     and public.mail_regla_aplica(r, m.from_addr, m.subject, m.snippet)
  on conflict do nothing;
  return v_n;
end
$function$;

revoke all on function public.mail_reordenar_mis_recibidos() from public, anon;
grant execute on function public.mail_reordenar_mis_recibidos() to authenticated;

-- Los contadores de las pestañas: no leídos por pestaña en MIS Recibidos.
create or replace function public.mail_conteo_pestanas()
returns table(categoria text, no_leidos integer, total integer)
language sql
stable security definer
set search_path to 'public'
as $function$
  select coalesce(m.categoria, 'principal'),
         count(*) filter (where m.unread)::int,
         count(*)::int
    from public.mail_messages m
   where m.user_id = auth.uid() and m.folder = 'INBOX' and m.reaccion is null
   group by 1;
$function$;

revoke all on function public.mail_conteo_pestanas() from public, anon;
grant execute on function public.mail_conteo_pestanas() to authenticated;

-- El aviso al teléfono de «correo nuevo» es para lo de Principal: un aviso
-- automático que cae en otra pestaña no hace sonar el teléfono (como Gmail).
create or replace function public.push_correo_nuevo()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_de text;
begin
  if new.folder <> 'INBOX' or not coalesce(new.unread, true) then
    return null;
  end if;
  if new.categoria is not null then
    return null;
  end if;
  if new.date is null or new.date < now() - interval '30 minutes' or new.date > now() + interval '5 minutes' then
    return null;
  end if;
  if exists (
       select 1 from mail_credentials c
       where c.user_id = new.user_id and c.revoked_at is null
         and new.from_addr ilike '%' || c.email_address || '%'
     ) or exists (
       select 1 from mail_connections c
       where c.user_id = new.user_id and c.revoked_at is null
         and new.from_addr ilike '%' || c.email_address || '%'
     ) then
    return null;
  end if;

  -- "Nombre Apellido <correo@x>" → "Nombre Apellido"; si no hay nombre, el correo.
  v_de := nullif(trim(both ' "''' from split_part(new.from_addr, '<', 1)), '');
  if v_de is null or v_de = '' then
    v_de := coalesce(nullif(trim(both ' <>' from new.from_addr), ''), 'Correo nuevo');
  end if;

  perform public.push_notify_enqueue(
    'correo_nuevo',
    array[new.user_id],
    jsonb_build_object('mail_id', new.id, 'folder', new.folder, 'uid', new.uid),
    v_de,
    coalesce(nullif(new.subject, ''), '(sin asunto)'),
    '/correo',
    'correo-' || new.user_id,
    'low'
  );
  return null;
end
$function$;

-- PRENDIDO PARA TODOS: lo que ya está en Recibidos de cada persona y lo mandó
-- Maven pasa a «Avisos de Maven». (Nadie tiene reglas todavía.)
update public.mail_messages
   set categoria = 'maven'
 where folder = 'INBOX' and categoria is null
   and from_addr ~* 'noreply@(mail|envios)\.maven-ai\.me';
