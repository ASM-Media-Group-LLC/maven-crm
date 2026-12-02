-- REPORTAR Y BLOQUEAR: el cerco de la API (01/12/2026). Como toda escritura del chat
-- (20261001200000_api_messenger_escritura, sección 7), una sesión fabricada por la API
-- (claims mvf/mvk) no bloquea, no desbloquea, no revisa reportes ni reporta.

create policy api_fabricada_no_inserta on public.chat_bloqueos as restrictive for insert to public
  with check ((select auth.jwt() ?| array['mvf', 'mvk']) is not true);
create policy api_fabricada_no_borra on public.chat_bloqueos as restrictive for delete to public
  using ((select auth.jwt() ?| array['mvf', 'mvk']) is not true);
create policy api_fabricada_no_cambia on public.chat_reportes as restrictive for update to public
  using ((select auth.jwt() ?| array['mvf', 'mvk']) is not true)
  with check ((select auth.jwt() ?| array['mvf', 'mvk']) is not true);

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
  -- El cerco de la API (20261001200000): una sesión fabricada (mvf/mvk) no reporta.
  if (auth.jwt() ?| array['mvf', 'mvk']) is true then
    raise exception using errcode = 'MV403', message = 'reportar_no_por_api: se reporta desde Maven, no con una key';
  end if;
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
