-- Las copias ocultas pertenecen exclusivamente al borrador o al remitente.
alter table public.mm_messages
 add column if not exists recipients text,
 add column if not exists bcc text not null default '',
 add column if not exists internet_id text;
create index if not exists mm_msg_id on public.mm_messages(box_id,internet_id);

-- Una solicitud por cuenta por minuto y hasta cinco por hora, sin guardar direcciones.
create table if not exists public.mm_recovery_window (
 user_id uuid primary key references auth.users(id) on delete cascade,
 started_at timestamptz not null default now(),
 last_at timestamptz not null default now(),
 attempts int not null default 1
);
alter table public.mm_recovery_window enable row level security;
revoke all on public.mm_recovery_window from public,anon,authenticated;
grant select,insert,update on public.mm_recovery_window to service_role;
create or replace function public.mm_recovery_permit(actor uuid,p_tenant uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if not exists (select 1 from public.tenant_members m
   join public.tenants t on t.id=m.tenant_id and t.active
   join public.profiles p on p.id=m.user_id and p.deleted_at is null
   join public.mm_boxes b on b.user_id=m.user_id and b.tenant_id=m.tenant_id and b.enabled
   where m.user_id=actor and m.tenant_id=p_tenant) then return false; end if;
 insert into public.mm_recovery_window as w(user_id) values(actor)
 on conflict(user_id) do update set last_at=now(),
 attempts=case when w.started_at<=now()-interval '1 hour' then 1 else w.attempts+1 end,
 started_at=case when w.started_at<=now()-interval '1 hour' then now() else w.started_at end
 where w.last_at<=now()-interval '1 minute' and (w.attempts<5 or w.started_at<=now()-interval '1 hour');
 return found;
end $$;
revoke all on function public.mm_recovery_permit(uuid,uuid) from public,anon,authenticated;
grant execute on function public.mm_recovery_permit(uuid,uuid) to service_role;
