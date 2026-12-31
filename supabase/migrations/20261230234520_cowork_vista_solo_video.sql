-- Cada vista es individual y depende de conservar la posición y ser anfitrión.
-- No cambia el organigrama ni concede acceso al audio de la sala.
create table if not exists public.cowork_vista_visual (
  usuario uuid not null references public.profiles(id) on delete cascade,
  sala uuid not null references public.cowork_rooms(id) on delete cascade,
  posicion uuid not null references public.posiciones_borrador(id) on delete cascade,
  autorizada_por uuid not null references public.profiles(id) on delete cascade,
  creada_en timestamptz not null default now(),
  primary key (usuario,sala)
);
alter table public.cowork_vista_visual enable row level security;
revoke all on public.cowork_vista_visual from anon, authenticated, public;
create or replace function public.cowork_solo_video(_session uuid, _room uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select exists(
  select 1 from public.cowork_vista_visual v
   join public.cowork_rooms r on r.id=v.sala and r.session_id=_session
   join public.cowork_sessions s on s.id=r.session_id and s.status='active'
   join public.cowork_memberships m on m.session_id=s.id and m.user_id=v.usuario and m.role='host'
   join public.posiciones_borrador_personas a on a.user_id=v.usuario and a.posicion_id=v.posicion
   join public.posiciones_borrador p on p.id=a.posicion_id and p.activa and p.tenant_id=s.tenant_id
   join public.tenant_members t on t.user_id=v.usuario and t.tenant_id=p.tenant_id
   join public.profiles perfil on perfil.id=v.usuario and perfil.deleted_at is null
   where v.usuario=(select auth.uid()) and v.sala=_room and s.tenant_id=public.current_tenant_id()
    and public.tiene_funcion(v.usuario,'Cowork|*') and public.tiene_funcion(v.usuario,'N:cowork.verpantallas')
    and not exists(select 1 from public.persona_cowork_acceso x
         where x.tenant_id=s.tenant_id and x.user_id=v.usuario and x.modo='quitar'
           and (x.vence_at is null or x.vence_at>now())
           and ((x.tipo='sala' and x.ref_id=v.sala) or (x.tipo='cowork' and x.ref_id=s.id)
             or (x.tipo='area' and x.ref_id=coalesce(r.area_id,s.area_id))))
 )
$$;
revoke all on function public.cowork_solo_video(uuid,uuid) from public,anon;
grant execute on function public.cowork_solo_video(uuid,uuid) to authenticated;
