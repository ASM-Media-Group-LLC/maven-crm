-- Paso manual, en una transacción junto a roleplay-kash.sql y la asignación
-- de los destinatarios validados. El esquema de prácticas es de empresa única.
do $$
begin
  if (select count(*) from public.tenants where active) <> 1 or not exists (
    select 1 from public.tenants where active and slug='kash'
    and id='a33442d8-d927-4274-82b0-cd7707312c33'
  ) then raise exception 'Solo para la base independiente de KASH'; end if;
end $$;

alter table public.chatter_config add column if not exists aviso_en_servidor boolean not null default false;
alter table public.chatter_examinadores add column if not exists solo_propias boolean not null default false;

-- Para el enlace de práctica solo hace falta el perfil del interlocutor.
revoke select on public.chatter_config from anon, public;
grant select (id, fan_name, fan_avatar_url, fan_avatar_url_light) on public.chatter_config to anon;

-- El alcance individual solo puede recortar la lectura de sesiones, resultados
-- y mensajes que antes concedía la posición. Se mantiene el acceso del dueño.
create or replace function public.has_chatter_global_scope(_user_id uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select exists (
    select from public.tenant_members m join public.profiles p on p.id=m.user_id
    where m.user_id=_user_id and p.deleted_at is null
      and m.tenant_id='a33442d8-d927-4274-82b0-cd7707312c33'
      and public.has_permission(_user_id,'Chatters','Evaluator')
      and (public.es_dueno(_user_id) or (
        not exists(select from public.chatter_examinadores x where x.user_id=m.user_id
          and x.tenant_id=m.tenant_id and (x.solo_propias or not x.permitido))
        and (public.has_permission(_user_id,'Chatters','Admin')
          or case when public.posiciones_controlan(_user_id)
            then public.posicion_alcance(_user_id,'Chatters|Evaluator')='all'
            else exists(select from public.user_roles ur
               join public.roles_config rc on rc.name=ur.role and rc.tenant_id=ur.tenant_id
               join public.role_permissions rp on rp.role_id=rc.id
               where ur.user_id=m.user_id and ur.tenant_id=m.tenant_id and rp.module='Chatters'
                 and (rp.submodule='Evaluator' or rp.submodule is null) and rp.can_access
                 and coalesce(rp.data_scope,'all')='all') end)
      ))
  );
$$;

-- El selector y la inserción respetan la misma asignación individual.
create or replace function public.list_chatter_evaluators()
returns table(user_id uuid, full_name text, avatar_url text)
language sql stable security definer set search_path=public,pg_temp as $$
  select p.id, coalesce(p.full_name,'Sin nombre'), p.avatar_url
    from public.profiles p join public.tenant_members m on m.user_id=p.id
    join public.tenant_members yo on yo.tenant_id=m.tenant_id and yo.user_id=auth.uid()
    where m.tenant_id='a33442d8-d927-4274-82b0-cd7707312c33'
      and public.has_chatter_evaluator_access(yo.user_id)
      and public.has_permission(yo.user_id,'Chatters','Evaluator')
      and public.puede_ser_examinador(p.id)
      and public.has_permission(p.id,'Chatters','Evaluator')
      and (p.id=yo.user_id or not exists(select from public.chatter_examinadores x
          where x.tenant_id=m.tenant_id and x.user_id=yo.user_id and x.solo_propias))
    order by coalesce(p.full_name,'zzz');
$$;
revoke all on function public.list_chatter_evaluators() from public,anon;
grant execute on function public.list_chatter_evaluators() to authenticated;

alter policy chatter_sessions_insert on public.chatter_sessions with check (
  public.has_permission((select auth.uid()),'Chatters','Evaluator')
  and public.has_chatter_evaluator_access((select auth.uid()))
  and examiner_user_id in (select e.user_id from public.list_chatter_evaluators() e)
  and (created_by is null or created_by=(select auth.uid()))
);

-- Ver una pantalla no concede administración de perfiles, material o criterios.
do $$
declare r record;
begin
  for r in select * from (values
    ('chatter_profiles','chatter_profiles_write'),
    ('chatter_config','chatter_config_write'),
    ('chatter_criteria_defaults','chatter_criteria_write'),
    ('chatter_vault_items','chatter_vault_write'),
    ('chatter_examinadores','chatter_examinadores_write')
  ) as permisos(tabla,pol) loop
    execute format('alter policy %I on public.%I using (
        public.has_permission((select auth.uid()),''Chatters'',''Admin'')
        and public.has_chatter_global_scope((select auth.uid()))
      ) with check (
        public.has_permission((select auth.uid()),''Chatters'',''Admin'')
        and public.has_chatter_global_scope((select auth.uid()))
      )', r.pol, r.tabla);
  end loop;
end $$;

-- Una credencial vieja no puede duplicar el aviso ni elegir los destinatarios.
-- Al repetir la recuperación se conservan las políticas y sus dependencias.
do $politicas$
begin
  if exists (select from pg_policies where schemaname='public' and (
      (tablename='notifications' and policyname='resultados_solo_desde_servidor'
        and (permissive<>'RESTRICTIVE' or cmd<>'INSERT')) or
      (tablename='chatter_sessions' and policyname='practica_borrado_autorizado'
        and (permissive<>'RESTRICTIVE' or cmd<>'DELETE'))
  )) then raise exception 'Revisar las políticas previas del evaluador'; end if;
  if not exists (select from pg_policies where schemaname='public' and tablename='notifications'
        and policyname='resultados_solo_desde_servidor') then
    create policy resultados_solo_desde_servidor on public.notifications as restrictive
      for insert to authenticated with check (type <> 'chatter_evaluation');
  else
    alter policy resultados_solo_desde_servidor on public.notifications
      to authenticated with check (type <> 'chatter_evaluation');
  end if;
  if not exists (select from pg_policies where schemaname='public' and tablename='chatter_sessions'
        and policyname='practica_borrado_autorizado') then
    create policy practica_borrado_autorizado on public.chatter_sessions as restrictive
      for delete to authenticated using (public.has_permission((select auth.uid()),'Chatters','Borrar Historial'));
  else
    alter policy practica_borrado_autorizado on public.chatter_sessions
      to authenticated using (public.has_permission((select auth.uid()),'Chatters','Borrar Historial'));
  end if;
end $politicas$;

-- No basta ser el autor del veredicto. La práctica también debe estar asignada
-- al evaluador. Una nota no se puede trasladar a una sesión distinta.
create or replace function public.chatter_resultado_guardado()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare
  asignado uuid;
  empresa constant uuid := 'a33442d8-d927-4274-82b0-cd7707312c33';
begin
  if tg_op='UPDATE' then
    if new.session_id is distinct from old.session_id or new.examiner_user_id is distinct from old.examiner_user_id then
      raise exception 'No se puede trasladar una evaluación';
    end if;
    return new;
  end if;
  select s.examiner_user_id into strict asignado from public.chatter_sessions s where s.id=new.session_id for update;
  if asignado is null or asignado is distinct from new.examiner_user_id
    or (auth.uid() is not null and auth.uid()<>asignado)
    or not exists(select from public.tenant_members m join public.profiles p on p.id=m.user_id
      where m.tenant_id=empresa and p.id=asignado and p.deleted_at is null
      and public.has_permission(p.id,'Chatters','Evaluator') and public.puede_ser_examinador(p.id))
    then raise exception 'La práctica no corresponde al examinador'; end if;

  update public.chatter_sessions set status='ended', ended_at=coalesce(ended_at,now())
    where id=new.session_id and status<>'ended';
  insert into public.notifications (user_id,type,title,message,reference_id,reference_type,
    module_origin,priority,status,visibility_scope,deep_link_url,required_permission_module,required_permission_submodule)
  select distinct p.id,'chatter_evaluation','Práctica evaluada',
    format('%s · %s%%',case when new.verdict='apto' then 'Apto' else 'No apto' end,coalesce(new.score_pct::text,'—')),
    new.id,'chatter_evaluation','chatter-evaluator','medium','new','personal',
    '/chatter-evaluator/history/'||new.session_id,'Chatters','Evaluator'
  from public.chatter_config c
    join public.tenant_members m on m.tenant_id=empresa and m.user_id=any(c.notify_user_ids)
    join public.profiles p on p.id=m.user_id and p.deleted_at is null
  where c.id=1 and c.aviso_en_servidor and public.has_permission(p.id,'Chatters','Evaluator')
    and (p.id=asignado or (public.has_chatter_global_scope(p.id)
      and (public.es_dueno(p.id) or public.has_permission(p.id,'Chatters','Admin'))));
  return new;
end $$;
revoke all on function public.chatter_resultado_guardado() from public,anon,authenticated;
create or replace trigger guardar_resultado_interno after insert or update of session_id,examiner_user_id
  on public.chatter_evaluations for each row execute function public.chatter_resultado_guardado();
