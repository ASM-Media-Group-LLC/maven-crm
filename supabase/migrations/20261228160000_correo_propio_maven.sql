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
 uid integer generated always as identity unique,
 folder text not null default 'INBOX' check(folder in ('INBOX','Enviado','Archive','Papelera','Correo no deseado','Borrador','Snoozed','Descartado')),
 wake_at timestamptz,
 direction text not null check (direction in ('in','out','draft')),
 html text,
 remote_images int not null default 0,
 thread_parent text,
 thread_refs text[] not null default '{}',
 files jsonb not null default '[]',
 cc text not null default '',
 event_id uuid not null,
 peer text not null,
 subject text not null,
 body text not null,
 snippet text generated always as (left(body,150)) stored,
 search_text text generated always as (peer || ' ' || subject) stored,
 read_at timestamptz,
 attachments jsonb not null default '[]',
 provider_id uuid,
 status text not null check (status in ('received','pending','accepted','failed','draft')),
 created_at timestamptz not null default now(),
 foreign key(tenant_id,box_id) references public.mm_boxes(tenant_id,id),
 unique(box_id,direction,event_id)
);
create index mm_recent on public.mm_messages(box_id,folder,created_at desc,id desc);
alter table public.mm_boxes enable row level security;
alter table public.mm_messages enable row level security;
revoke all on public.mm_boxes, public.mm_messages from public,anon,authenticated;
grant select,insert,update on public.mm_boxes, public.mm_messages to service_role;

-- Una copia para cada participante o ninguna. La clave de intento evita dobles envíos.
create function public.mm_internal(p_tenant uuid,p_sender uuid,p_receiver uuid,p_actor uuid,
 p_event uuid,p_subject text,p_body text,p_meta jsonb default '{}'::jsonb)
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
 insert into public.mm_messages(tenant_id,box_id,direction,event_id,peer,subject,body,status,folder,read_at,
    html,remote_images,attachments,files,thread_parent,thread_refs)
 select p_tenant,r.box_id,r.dir,p_event,r.peer,p_subject,p_body,r.status,r.folder,r.seen,
    p_meta->>'html',coalesce((p_meta->>'remote_images')::int,0),coalesce(p_meta->'attachments','[]'::jsonb),
    coalesce(p_meta->'files','[]'::jsonb),p_meta->>'thread_parent',
    array(select jsonb_array_elements_text(p_meta->'thread_refs'))
 from (values
 (a.id,'out',b.local_part||'@'||b.domain,'accepted','Enviado',now()),
 (b.id,'in',a.local_part||'@'||a.domain,'received','INBOX',null::timestamptz)
 ) as r(box_id,dir,peer,status,folder,seen);
end $$;
revoke all on function public.mm_internal(uuid,uuid,uuid,uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.mm_internal(uuid,uuid,uuid,uuid,uuid,text,text,jsonb) to service_role;

-- El identificador de la copia nunca se recicla al moverla. Si falta una fila
-- se revierte todo. Se puede deshacer sin tocar otro mensaje de la carpeta.
create function public.mm_bulk(p_tenant uuid,p_box uuid,p_actor uuid,p_folder text,
 p_uids integer[],p_op text,p_dest text,p_wake timestamptz) returns integer
 language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 perform 1 from public.mm_boxes where tenant_id=p_tenant and id=p_box
   and enabled and user_id=p_actor for share;
 if not found or cardinality(p_uids) not between 1 and 500
    or p_folder='Descartado' or p_op not in ('seen','unseen','move')
 then raise exception 'invalid'; end if;
 if p_op='move' and (p_dest is null or p_dest=p_folder or p_dest='Borrador'
   or (p_dest='Descartado' and p_folder not in ('Papelera','Borrador'))
   or (p_dest='Snoozed' and (p_wake is null or p_wake<=now())))
 then raise exception 'invalid'; end if;
 update public.mm_messages set
    folder=case when p_op='move' then p_dest else folder end,
    wake_at=case when p_op<>'move' then wake_at when p_dest='Snoozed' then p_wake else null end,
    read_at=case when p_op='seen' then now() when p_op='unseen' then null else read_at end
 where tenant_id=p_tenant and box_id=p_box and folder=p_folder and uid=any(p_uids);
 get diagnostics n = row_count;
 if n<>cardinality(p_uids) then raise exception 'missing'; end if;
 return n;
end $$;
revoke all on function public.mm_bulk(uuid,uuid,uuid,text,integer[],text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.mm_bulk(uuid,uuid,uuid,text,integer[],text,text,timestamptz) to service_role;

create function public.mm_folders(p_tenant uuid,p_box uuid,p_actor uuid)
 returns table(folder text,unread bigint) language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.mm_boxes where tenant_id=p_tenant and id=p_box and enabled and user_id=p_actor for share;
 if not found then raise exception 'forbidden'; end if;
 update public.mm_messages m set folder='INBOX',wake_at=null
 where m.tenant_id=p_tenant and m.box_id=p_box and m.folder='Snoozed' and m.wake_at<=now();
 return query select m.folder,count(*) filter(where m.read_at is null)
 from public.mm_messages m where m.box_id=p_box and m.tenant_id=p_tenant and m.folder<>'Descartado' group by m.folder;
end $$;
revoke all on function public.mm_folders(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.mm_folders(uuid,uuid,uuid) to service_role;
