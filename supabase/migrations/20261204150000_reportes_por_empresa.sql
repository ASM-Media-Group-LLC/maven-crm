-- REPORTES DEL MESSENGER POR EMPRESA (04/12/2026).
-- Antes: al reportar a alguien, el aviso llegaba a los admins y dueños de TODAS las
-- empresas, y cualquier admin veía y revisaba los reportes de cualquier empresa.
-- Ahora cada reporte guarda la empresa de quien reporta; solo los admins y dueños de
-- esa empresa reciben el aviso, lo ven y lo revisan. Quien reporta sigue viendo los suyos.

alter table public.chat_reportes add column if not exists tenant_id uuid;
update public.chat_reportes r set tenant_id = public.empresa_de(r.reporta)
 where r.tenant_id is null and r.reporta is not null;
create index if not exists idx_chat_reportes_tenant on public.chat_reportes(tenant_id, estado, created_at desc);

alter policy "ver reportes" on public.chat_reportes
  using (
    reporta = (select auth.uid())
    or (public.es_admin_o_dueno((select auth.uid())) and tenant_id = (select public.current_tenant_id()))
  );
alter policy "revisar reportes" on public.chat_reportes
  using (public.es_admin_o_dueno((select auth.uid())) and tenant_id = (select public.current_tenant_id()))
  with check (public.es_admin_o_dueno((select auth.uid())) and tenant_id = (select public.current_tenant_id()));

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
  _empresa uuid;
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

  _empresa := public.empresa_de(_yo);

  -- Si es un mensaje: tiene que ser de esa persona y de una conversación donde estoy.
  if _message_id is not null then
    select m.conversation_id, coalesce(nullif(m.content, ''), m.file_name)
      into _conv, _contenido
    from public.chat_messages m
    where m.id = _message_id and m.sender_id = _reportado
      and exists (select 1 from public.chat_participants p where p.conversation_id = m.conversation_id and p.user_id = _yo);
    if _conv is null then raise exception 'Mensaje no encontrado'; end if;
  end if;

  insert into public.chat_reportes (reporta, reportado, conversation_id, message_id, motivo, detalle, contenido, tenant_id)
  values (_yo, _reportado, _conv, _message_id, _motivo, nullif(left(coalesce(_detalle, ''), 1000), ''), left(_contenido, 2000), _empresa)
  returning id into _id;

  if _bloquear then
    insert into public.chat_bloqueos (quien, bloqueado) values (_yo, _reportado) on conflict do nothing;
  end if;

  -- Aviso solo a los admins y al dueño de MI empresa (menos a quien reporta y a la reportada).
  select full_name into _nombre from public.profiles where id = _reportado;
  insert into public.notifications (user_id, title, message, type, module_origin, reference_type, reference_id, deep_link_url, priority)
  select a.id,
         'New chat report',
         coalesce(_nombre, 'A member') || ' was reported (' || _motivo || '). Review it in Messenger → Reports.',
         'chat_reporte', 'Messenger', 'chat_reporte', _id::text, '/messenger/reportes', 'medium'
  from public.profiles a
  where _empresa is not null
    and a.deleted_at is null
    and a.id <> _yo and a.id <> _reportado
    and exists (select 1 from public.tenant_members m where m.user_id = a.id and m.tenant_id = _empresa)
    and (
      exists (select 1 from public.tenant_owners o where o.user_id = a.id and o.tenant_id = _empresa)
      or exists (select 1 from public.user_roles ur where ur.user_id = a.id and lower(ur.role) = 'admin' and ur.tenant_id = _empresa)
    );

  return _id;
end $$;

comment on column public.chat_reportes.tenant_id is
  'Empresa de quien reporta. Solo los admins y dueños de esa empresa ven, revisan y reciben aviso del reporte.';
