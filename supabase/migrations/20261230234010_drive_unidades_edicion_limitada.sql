-- La edición limitada se aplica solo a la unidad elegida, no a todo el puesto.
alter table public.drive_unidades add column if not exists edicion_limitada boolean not null default false;

create or replace function public.drive_cuidar_edicion_limitada()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare
  actor uuid := (select auth.uid());
  anterior uuid;
  siguiente uuid;
begin
  if actor is not null and not public.es_dueno(actor) then
    if tg_table_name = 'drive_items' then
      anterior := old.unidad_id;
      siguiente := new.unidad_id;
      if (new.parent_id is distinct from old.parent_id or new.unidad_id is distinct from old.unidad_id
          or new.trashed_at is distinct from old.trashed_at)
        and exists (select 1 from public.drive_unidades u where u.edicion_limitada
                    and u.item_id in (anterior, siguiente)) then
        raise exception 'Esta unidad permite editar sin retirar ni mover contenido' using errcode='42501';
      end if;
    else
      if tg_op <> 'INSERT' then anterior := old.item_id; end if;
      if tg_op <> 'DELETE' then siguiente := new.item_id; end if;
      if exists (select 1 from public.drive_items i join public.drive_unidades u on u.item_id=i.unidad_id
                 where i.id in (anterior, siguiente) and u.edicion_limitada) then
        raise exception 'Solo el dueño administra los accesos de esta unidad' using errcode='42501';
      end if;
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.drive_cuidar_edicion_limitada() from public,anon,authenticated;
-- Después del cálculo de la unidad, incluso si se intenta cambiar la columna por separado.
create or replace trigger z_drive_edicion_limitada before update of parent_id, unidad_id, trashed_at on public.drive_items
  for each row execute function public.drive_cuidar_edicion_limitada();
create or replace trigger z_drive_edicion_limitada before insert or update or delete on public.drive_shares
  for each row execute function public.drive_cuidar_edicion_limitada();
create or replace trigger z_drive_edicion_limitada before insert or update or delete on public.drive_compartido_agencia
  for each row execute function public.drive_cuidar_edicion_limitada();
create or replace trigger z_drive_edicion_limitada before insert or update of item_id on public.drive_upload_links
  for each row execute function public.drive_cuidar_edicion_limitada();
create or replace trigger z_drive_edicion_limitada before insert or update of item_id on public.creadora_carpetas
  for each row execute function public.drive_cuidar_edicion_limitada();
