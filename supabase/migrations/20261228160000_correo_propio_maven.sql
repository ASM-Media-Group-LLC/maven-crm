-- Almacén separado de mail_credentials y del sincronizador IMAP.
-- Solo maven-mail usa service_role. Nunca se expone correo por PostgREST al navegador.
create table public.mm_boxes (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null,
 domain text not null check (domain='maven-ai.me'),
 local_part text not null check (length(local_part) between 1 and 64 and local_part ~ '^[a-z0-9]+([._-][a-z0-9]+)*$'),
 user_id uuid not null references auth.users(id),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 enabled boolean not null default true,
 foreign key(tenant_id) references public.tenants(id),
 unique(domain,local_part), unique(tenant_id,id)
);
create unique index mm_user on public.mm_boxes(tenant_id,user_id) where enabled;
create table public.mm_messages (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null,
 box_id uuid not null,
 direction text not null check (direction in ('in','out')),
 event_id uuid not null,
 peer text not null,
 subject text not null,
 body text not null,
 snippet text generated always as (left(body,150)) stored,
 search_text text generated always as (peer || ' ' || subject) stored,
 read_at timestamptz,
 attachments jsonb not null default '[]',
 provider_id uuid,
 status text not null check (status in ('received','pending','accepted','failed')),
 created_at timestamptz not null default now(),
 foreign key(tenant_id,box_id) references public.mm_boxes(tenant_id,id),
 unique(box_id,direction,event_id)
);
create index mm_recent on public.mm_messages(box_id,created_at desc,id desc);
alter table public.mm_boxes enable row level security;
alter table public.mm_messages enable row level security;
revoke all on public.mm_boxes, public.mm_messages from public,anon,authenticated;
grant select,insert,update on public.mm_boxes, public.mm_messages to service_role;

-- Una copia para cada participante o ninguna. La clave de intento evita dobles envíos.
create function public.mm_internal(p_tenant uuid,p_sender uuid,p_receiver uuid,p_actor uuid,
 p_event uuid,p_subject text,p_body text)
returns void language plpgsql security invoker set search_path='' as $$
declare a public.mm_boxes; b public.mm_boxes;
begin
 select * into strict a from public.mm_boxes where id=p_sender and tenant_id=p_tenant and enabled and user_id=p_actor for share;
 select * into strict b from public.mm_boxes where id=p_receiver and tenant_id=p_tenant and enabled and domain=a.domain for share;
 if not exists (select 1 from public.tenants where id=p_tenant and active)
    or exists (select 1 from (values (a.user_id),(b.user_id)) as u(id)
      where not exists (select 1 from public.tenant_members m join public.profiles p on p.id=m.user_id
       where m.tenant_id=p_tenant and m.user_id=u.id and p.deleted_at is null and public.has_permission(m.user_id,'Correo',null)))
 then raise exception 'forbidden'; end if;
 insert into public.mm_messages(tenant_id,box_id,direction,event_id,peer,subject,body,status)
 values (p_tenant,a.id,'out',p_event,b.local_part||'@'||b.domain,p_subject,p_body,'accepted');
 insert into public.mm_messages(tenant_id,box_id,direction,event_id,peer,subject,body,status)
 values (p_tenant,b.id,'in',p_event,a.local_part||'@'||a.domain,p_subject,p_body,'received');
end $$;
revoke all on function public.mm_internal(uuid,uuid,uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.mm_internal(uuid,uuid,uuid,uuid,uuid,text,text) to service_role;
