-- EL CELULAR NO MARCA TURNO NI CUENTA HORAS (Alvaro, 02/12/2026).
--
-- «Que se pueda conectar en el teléfono no quiere decir que pueda marcar horas. No
-- puede cobrar por ser conectado en el teléfono, es prohibido.» Aplica a la app de
-- iPhone y a Maven en el navegador del celular.
--
-- Decisiones (botones):
--  · Turno desde el celular: NADA (ni entrada, ni salida, ni pausas del turno).
--  · Cowork desde el celular: puede entrar, pero NO cuenta ni se paga (la edge
--    cowork-session guarda ese rato como «sin_conexion_larga» con detalle «celular»,
--    el mismo carril que «equipo dormido»: el pago, Argos y los reportes ya no lo
--    cuentan).
--  · Si en turno se pasa al celular: Argos lo toma como fuera de la compu.
--  · Ajuste por empresa y Posición: por defecto el celular no cuenta; una empresa
--    puede permitirlo a ciertas Posiciones.
--
-- Lo decide la BASE con la cabecera User-Agent del pedido (no la pantalla).

-- ─── 1. ¿El pedido viene de un celular? ─────────────────────────────────────────
create or replace function public.pedido_desde_celular()
returns boolean language plpgsql stable set search_path = public, pg_temp as $$
declare ua text;
begin
  begin
    ua := current_setting('request.headers', true)::json->>'user-agent';
  exception when others then
    ua := null;
  end;
  return coalesce(ua ~* '(iPhone|iPod|iPad|Android|Mobile|Windows Phone)', false);
end $$;
revoke all on function public.pedido_desde_celular() from public, anon;
grant execute on function public.pedido_desde_celular() to authenticated, service_role;

-- ─── 2. Ajustes: empresa y Posición ─────────────────────────────────────────────
create table if not exists public.celular_reglas_empresa (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  cuenta_horas boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.celular_reglas_empresa enable row level security;
drop policy if exists celular_reglas_empresa_ver on public.celular_reglas_empresa;
create policy celular_reglas_empresa_ver on public.celular_reglas_empresa
  for select to authenticated using (tenant_id = public.current_tenant_id());

-- null = lo de la empresa; true = esta Posición sí cuenta horas desde el celular.
alter table public.posiciones_borrador add column if not exists celular_cuenta_horas boolean;

create or replace function public.celular_cuenta_horas(_uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    (select bool_or(pb.celular_cuenta_horas)
       from public.posiciones_borrador_personas bp
       join public.posiciones_borrador pb on pb.id = bp.posicion_id and pb.activa
      where bp.user_id = _uid and pb.celular_cuenta_horas is not null),
    (select r.cuenta_horas
       from public.tenant_members tm
       join public.celular_reglas_empresa r on r.tenant_id = tm.tenant_id
      where tm.user_id = _uid limit 1),
    false);
$$;
revoke all on function public.celular_cuenta_horas(uuid) from public, anon, authenticated;
grant execute on function public.celular_cuenta_horas(uuid) to service_role;

-- Lo de la persona que entra (la pantalla esconde «marcar» si no cuenta).
create or replace function public.mi_celular_cuenta_horas()
returns boolean language sql stable security definer set search_path = public as $$
  select public.celular_cuenta_horas((select auth.uid()));
$$;
revoke all on function public.mi_celular_cuenta_horas() from public, anon;
grant execute on function public.mi_celular_cuenta_horas() to authenticated;

-- ─── 3. El candado: marcar turno desde el celular ───────────────────────────────
create or replace function public.turno_no_desde_celular()
returns void language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if public.pedido_desde_celular() and not public.celular_cuenta_horas((select auth.uid())) then
    raise exception 'El turno se marca en la computadora, no desde el celular.'
      using errcode = '42501', hint = 'turno_solo_computadora';
  end if;
end $$;
revoke all on function public.turno_no_desde_celular() from public, anon;
grant execute on function public.turno_no_desde_celular() to authenticated, service_role;

do $mig$
declare f text; d text; ancla text;
begin
  -- Las de plpgsql: el candado es lo primero que corre.
  foreach f in array array['turno_entrar()', 'turno_salir(text)', 'jornada_pausar(text)', 'jornada_retomar()'] loop
    d := pg_get_functiondef(('public.' || f)::regprocedure);
    if position(E'\nbegin\n' in d) = 0 then raise exception '% cambió de forma', f; end if;
    if position('turno_no_desde_celular' in d) = 0 then
      d := regexp_replace(d, E'\nbegin\n', E'\nbegin\n perform public.turno_no_desde_celular();\n');
      execute d;
    end if;
  end loop;

  -- turno_sigo es SQL: el candado va antes de su consulta.
  d := pg_get_functiondef('public.turno_sigo()'::regprocedure);
  ancla := E'AS $function$\n';
  if position(ancla in d) = 0 then raise exception 'turno_sigo cambió de forma'; end if;
  if position('turno_no_desde_celular' in d) = 0 then
    d := replace(d, ancla, ancla || E'  select public.turno_no_desde_celular();\n');
    execute d;
  end if;

  -- «Presente en Cowork»: estar en la sala desde el celular no cuenta como estar.
  d := pg_get_functiondef('public.presente_en_cowork(uuid,timestamptz)'::regprocedure);
  ancla := 'where s.user_id = _uid and s.ended_at is null and s.last_seen_at > _ahora - interval ''90 seconds'')';
  if position(ancla in d) = 0 then raise exception 'presente_en_cowork cambió de forma'; end if;
  d := replace(d, ancla, 'where s.user_id = _uid and s.ended_at is null and s.last_seen_at > _ahora - interval ''90 seconds''
              and coalesce(s.detalle, '''') <> ''celular'')');
  execute d;
end $mig$;

-- ─── 4. Guardar los ajustes ─────────────────────────────────────────────────────
create or replace function public.celular_reglas_de_mi_empresa()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'cuenta_horas', coalesce((select r.cuenta_horas from public.celular_reglas_empresa r where r.tenant_id = public.current_tenant_id()), false),
    'posiciones', coalesce((select jsonb_agg(jsonb_build_object('id', pb.id, 'nombre', pb.nombre, 'cuenta_horas', pb.celular_cuenta_horas) order by pb.nombre)
                              from public.posiciones_borrador pb
                             where pb.tenant_id = public.current_tenant_id() and pb.activa), '[]'::jsonb));
$$;
revoke all on function public.celular_reglas_de_mi_empresa() from public, anon;
grant execute on function public.celular_reglas_de_mi_empresa() to authenticated;

create or replace function public.celular_reglas_guardar(_cuenta_horas boolean)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id();
begin
  if t is null or not public.puedo_configurar_empresa() then
    raise exception 'Solo quien configura la empresa puede cambiar esto' using errcode = '42501';
  end if;
  insert into public.celular_reglas_empresa (tenant_id, cuenta_horas, updated_at, updated_by)
  values (t, _cuenta_horas, now(), auth.uid())
  on conflict (tenant_id) do update set cuenta_horas = excluded.cuenta_horas, updated_at = now(), updated_by = auth.uid();
end $$;
revoke all on function public.celular_reglas_guardar(boolean) from public, anon;
grant execute on function public.celular_reglas_guardar(boolean) to authenticated;

create or replace function public.celular_posicion_guardar(_posicion uuid, _cuenta_horas boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.puedo_configurar_empresa() then
    raise exception 'Solo quien configura la empresa puede cambiar esto' using errcode = '42501';
  end if;
  update public.posiciones_borrador set celular_cuenta_horas = _cuenta_horas
   where id = _posicion and tenant_id = public.current_tenant_id();
  if not found then raise exception 'Esa Posición no es de tu empresa' using errcode = '42501'; end if;
end $$;
revoke all on function public.celular_posicion_guardar(uuid, boolean) from public, anon;
grant execute on function public.celular_posicion_guardar(uuid, boolean) to authenticated;
