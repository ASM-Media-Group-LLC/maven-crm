-- QUE NADA SE TRABE CON MUCHA GENTE A LA VEZ (03/12/2026, Alvaro: «que nada se
-- trabe ni se ponga pesado con mucha gente a la vez»; ~100-150 conectados).
--
-- Solo SUMA: funciones nuevas (create or replace), triggers nuevos y una política
-- nueva. No borra tablas, filas, políticas ni triggers. Se puede aplicar dos veces.
--
-- 1) mi_estado(): UNA llamada en vez de cuatro (alerta grave, fuera de Cowork,
--    mi turno, debo estar en Cowork). Llama a las MISMAS funciones de siempre:
--    no repite su lógica. Si una falla, esa parte vuelve null y la app se queda
--    con lo último que supo («un fallo no es vacío»).
--
-- 2) El chat en vivo por canal privado de cada persona. Las tres escuchas sin
--    filtro del Messenger (INSERT/UPDATE de chat_messages, INSERT de
--    chat_participants) hacían que Realtime corriera la RLS una vez por cada
--    pestaña conectada por cada mensaje de la empresa (≈ N²). Ahora un trigger por
--    SENTENCIA manda cada fila solo a los participantes de esa conversación, al
--    topic privado `user:<uid>`, de a 50 filas por envío. Es la misma regla que la
--    RLS de lectura de esas dos tablas (is_chat_participant). Si el envío falla,
--    el mensaje se guarda igual (EXCEPTION → WARNING) y el repaso de la app lo trae.
--    ⚠️ Aplicar ANTES de publicar el frontend de esta rama.
--
-- 3) Política de Realtime: a `user:<uid>` solo entra su dueño (y no una sesión
--    fabricada por la API, mvf/mvk).

-- ─── 1) mi_estado ────────────────────────────────────────────────────────────
create or replace function public.mi_estado()
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  r jsonb := '{}'::jsonb;
begin
  begin
    r := r || jsonb_build_object('alerta_grave',
      coalesce((select jsonb_agg(to_jsonb(x)) from public.mi_alerta_grave() x), '[]'::jsonb));
  exception when others then
    r := r || jsonb_build_object('alerta_grave', null);
  end;
  begin
    r := r || jsonb_build_object('fuera_de_cowork',
      coalesce((select jsonb_agg(to_jsonb(x)) from public.mi_fuera_de_cowork() x), '[]'::jsonb));
  exception when others then
    r := r || jsonb_build_object('fuera_de_cowork', null);
  end;
  begin
    r := r || jsonb_build_object('turno',
      coalesce((select jsonb_agg(to_jsonb(x)) from public.mi_turno() x), '[]'::jsonb));
  exception when others then
    r := r || jsonb_build_object('turno', null);
  end;
  begin
    r := r || jsonb_build_object('cowork',
      coalesce((select jsonb_agg(to_jsonb(x)) from public.mi_cowork_estado() x), '[]'::jsonb));
  exception when others then
    r := r || jsonb_build_object('cowork', null);
  end;
  return r;
end;
$$;
revoke all on function public.mi_estado() from public, anon;
grant execute on function public.mi_estado() to authenticated;

-- ─── 2) Difusión del chat a cada participante ───────────────────────────────
-- _filas: [{ conversation_id, carga: { new, old } }, …]. Manda a cada participante
-- de cada conversación SUS filas, de a 50 por envío, al topic privado user:<uid>.
create or replace function public.chat_difundir_por_usuario(_evento text, _filas jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = public, realtime
as $$
declare
  r record;
begin
  if _filas is null or jsonb_array_length(_filas) = 0 then return; end if;
  for r in
    select p.user_id, (f.ord - 1) / 50 as tanda, jsonb_agg(f.elem -> 'carga' order by f.ord) as cargas
      from jsonb_array_elements(_filas) with ordinality as f(elem, ord)
      join public.chat_participants p on p.conversation_id = (f.elem ->> 'conversation_id')::uuid
     group by p.user_id, (f.ord - 1) / 50
  loop
    perform realtime.send(jsonb_build_object('filas', r.cargas), _evento, 'user:' || r.user_id::text, true);
  end loop;
end;
$$;
-- Nadie la llama con sesión: solo los triggers de abajo (si no, cualquiera podría
-- mandar mensajes falsos al canal de otra persona).
revoke all on function public.chat_difundir_por_usuario(text, jsonb) from public, anon, authenticated;

create or replace function public.chat_difusion_mensajes_nuevos()
returns trigger
language plpgsql
security definer
set search_path = public, realtime
as $$
begin
  perform public.chat_difundir_por_usuario('chat_messages:INSERT', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'conversation_id', n.conversation_id,
             'carga', jsonb_build_object('new', to_jsonb(n), 'old', '{}'::jsonb))
           order by n.created_at, n.id), '[]'::jsonb)
      from nuevas n));
  return null;
exception when others then
  -- El mensaje ya quedó guardado: si la difusión falla, el repaso de la app lo trae.
  raise warning 'chat_difusion_mensajes_nuevos: %', sqlerrm;
  return null;
end;
$$;

create or replace function public.chat_difusion_mensajes_cambiados()
returns trigger
language plpgsql
security definer
set search_path = public, realtime
as $$
begin
  perform public.chat_difundir_por_usuario('chat_messages:UPDATE', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'conversation_id', n.conversation_id,
             'carga', jsonb_build_object('new', to_jsonb(n), 'old', coalesce(to_jsonb(o), '{}'::jsonb)))
           order by n.created_at, n.id), '[]'::jsonb)
      from nuevas n
      left join viejas o on o.id = n.id));
  return null;
exception when others then
  raise warning 'chat_difusion_mensajes_cambiados: %', sqlerrm;
  return null;
end;
$$;

create or replace function public.chat_difusion_participantes_nuevos()
returns trigger
language plpgsql
security definer
set search_path = public, realtime
as $$
begin
  -- Después de la sentencia: el que entra ya es participante y también lo recibe.
  perform public.chat_difundir_por_usuario('chat_participants:INSERT', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'conversation_id', n.conversation_id,
             'carga', jsonb_build_object('new', to_jsonb(n), 'old', '{}'::jsonb))
           order by n.joined_at, n.id), '[]'::jsonb)
      from nuevas n));
  return null;
exception when others then
  raise warning 'chat_difusion_participantes_nuevos: %', sqlerrm;
  return null;
end;
$$;

revoke all on function public.chat_difusion_mensajes_nuevos() from public, anon, authenticated;
revoke all on function public.chat_difusion_mensajes_cambiados() from public, anon, authenticated;
revoke all on function public.chat_difusion_participantes_nuevos() from public, anon, authenticated;

-- Un trigger por SENTENCIA (no por fila): un envío masivo junta sus filas.
-- (20261203075643 les cambia el nombre a zz_… para que corran al final.)
create or replace trigger chat_messages_difusion_insert
  after insert on public.chat_messages
  referencing new table as nuevas
  for each statement execute function public.chat_difusion_mensajes_nuevos();

create or replace trigger chat_messages_difusion_update
  after update on public.chat_messages
  referencing old table as viejas new table as nuevas
  for each statement execute function public.chat_difusion_mensajes_cambiados();

create or replace trigger chat_participants_difusion_insert
  after insert on public.chat_participants
  referencing new table as nuevas
  for each statement execute function public.chat_difusion_participantes_nuevos();

-- ─── 3) Quién entra al canal privado ────────────────────────────────────────
-- Solo lectura (recibir). Nadie manda desde el navegador a estos topics: no hay
-- política de INSERT, así que Realtime no deja publicar en ellos.
do $$
begin
  -- Sin el esquema realtime (bancos de prueba como PGlite) no hay nada que proteger.
  if exists (select 1 from pg_namespace where nspname = 'realtime')
     and not exists (
    select 1 from pg_policies
     where schemaname = 'realtime' and tablename = 'messages' and policyname = 'maven_mi_canal_privado'
  ) then
    create policy maven_mi_canal_privado on realtime.messages
      for select to authenticated
      using (
        realtime.messages.extension = 'broadcast'
        and (select realtime.topic()) = 'user:' || (select auth.uid())::text
        and (select auth.jwt() ?| array['mvf', 'mvk']) is not true
      );
  end if;
end;
$$;
