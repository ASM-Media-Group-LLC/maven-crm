-- PAUSAS DEL EQUIPO (Alvaro, 02/12/2026).
--
-- Queja: una persona con 1 hora de comida veía en su pausa «53 min de 30 min», en el
-- menú «Te pasaste 38 min: no se paga» y arriba «Descuento 52 min». Tres números de
-- tres fuentes distintas:
--   · «de 30 min»: la pantalla leía la tabla vieja de la empresa (cowork_break_limits,
--     almuerzo = 30), no los minutos de su Posición (1 hora).
--   · «Te pasaste 38»: la pausa quedó abierta DOS veces (la del menú, turno_pausas, y la
--     de Cowork, cowork_breaks, dos minutos después) y mi_turno sumaba las dos:
--     55 + 53 min contra un cupo de 70 (60 comida + 10 baño).
--   · «Descuento 52»: en Kash la comida no se paga, y el cálculo contaba TODA la comida
--     como «descuento», aunque estuviera dentro de su hora.
--
-- Decisiones del dueño:
--  1. Pantalla «Pausas del equipo»: RR. HH. elige quién tiene 1 hora, 30 minutos, sin
--     pausa o minutos propios; por defecto, lo de su Posición.
--  2. Al cambiarlo, la semana se recalcula: el pago y los descuentos se calculan al
--     vuelo con los minutos de la persona (argos_pausas_de), no se guardan.
--  3. Solo el Dueño y quien tenga el permiso de Posición N:pausas.equipo. Nadie cambia
--     la suya.
--
-- Una sola fuente de «cuántos minutos de comida tiene esta persona»: argos_pausas_de
-- (persona > Posición > base). La usan pausa_reglas_de → pausas_abiertas / mi_pausa (la
-- pantalla y el menú), mi_turno, pausa_restante_min (Cowork), el pago y Argos.
-- ⚠️ No se apaga ningún aviso de Argos: solo se corrigen los minutos.

-- ─── 1. El permiso en los catálogos de la base ─────────────────────────────────
do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.posiciones_funciones_catalogo'::regproc);
  if position('N:pausas.equipo' in d) = 0 then
    if position('(''N:rrhh.es'',''Horarios y pausas''),' in d) = 0 then
      raise exception 'posiciones_funciones_catalogo cambió: no se encuentra N:rrhh.es';
    end if;
    execute replace(d, '(''N:rrhh.es'',''Horarios y pausas''),',
                       '(''N:rrhh.es'',''Horarios y pausas''),' || chr(10) || '(''N:pausas.equipo'',''Horarios y pausas''),');
  end if;
  d := pg_get_functiondef('public.posicion_clave_valida'::regproc);
  if position('N:pausas.equipo' in d) = 0 then
    if position('''N:rrhh.es'',' in d) = 0 then
      raise exception 'posicion_clave_valida cambió: no se encuentra N:rrhh.es';
    end if;
    execute replace(d, '''N:rrhh.es'',', '''N:rrhh.es'',''N:pausas.equipo'',');
  end if;
  -- Cambiar la pausa (y con eso el pago) de otros es poder de mando.
  d := pg_get_functiondef('public.posicion_clave_es_mando'::regproc);
  if position('N:pausas.equipo' in d) = 0 then
    if position('''N:rrhh.es'',' in d) = 0 then
      raise exception 'posicion_clave_es_mando cambió: no se encuentra N:rrhh.es';
    end if;
    execute replace(d, '''N:rrhh.es'',', '''N:rrhh.es'', ''N:pausas.equipo'',');
  end if;
end
$mig$;

-- Prendido en las Posiciones de RR. HH. (las que ya tienen «Es de RR. HH.»).
-- Sin disparar la traducción de Posiciones (posiciones_al_cambiar): con varias
-- empresas en la base se niega, y una clave nueva no necesita traducirse.
select set_config('maven.posiciones_aplicando', 'on', true);
update public.posiciones_borrador
   set checks = checks || jsonb_build_object('N:pausas.equipo', true), updated_at = clock_timestamp()
 where coalesce(checks->>'N:rrhh.es', 'false')::boolean
   and not coalesce(checks->>'N:pausas.equipo', 'false')::boolean;

-- ─── 2. ¿Puedo cambiar las pausas del equipo? ─────────────────────────────────
create or replace function public.puedo_cambiar_pausas_equipo()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select auth.uid()) is not null
    and (public.es_dueno((select auth.uid())) or public.tiene_funcion((select auth.uid()), 'N:pausas.equipo')), false);
$$;
revoke all on function public.puedo_cambiar_pausas_equipo() from public, anon;
grant execute on function public.puedo_cambiar_pausas_equipo() to authenticated;

-- ─── 3. La elección por persona: una modalidad de la empresa o minutos propios ───
alter table public.pausas_excepcion_persona
  add column if not exists modalidad_id uuid references public.pausas_modalidades(id) on delete set null;

-- Nadie escribe la tabla con su sesión: solo las funciones de abajo.
revoke insert, update, delete on public.pausas_excepcion_persona from anon, authenticated;
alter policy pausas_excepcion_persona_ver on public.pausas_excepcion_persona
  using (tenant_id = public.current_tenant_id()
         and (user_id = (select auth.uid()) or public.puedo_configurar_empresa()
              or public.puedo_cambiar_pausas_equipo() or public.puede_vigilar(user_id)));

-- ─── 4. Los minutos de la persona: persona > Posición > base ───────────────────
create or replace function public.argos_pausas_de(_uid uuid)
returns table(modalidad_id uuid, nombre text, comida_min integer, bano_min integer, origen text)
language sql stable security definer set search_path = public as $$
  select case when em.id is not null then em.id else b.modalidad_id end,
         case when em.id is not null then em.nombre
              when e.comida_min is not null or e.bano_min is not null then null
              else b.nombre end,
         case when em.id is not null then em.comida_min else coalesce(e.comida_min, b.comida_min) end,
         case when em.id is not null then em.bano_min else coalesce(e.bano_min, b.bano_min) end,
         case when em.id is not null or e.comida_min is not null or e.bano_min is not null then 'persona' else b.origen end
    from public.argos_pausas_de_puesto(_uid) b
    left join public.pausas_excepcion_persona e on e.user_id = _uid
    left join public.pausas_modalidades em on em.id = e.modalidad_id and em.tenant_id = e.tenant_id;
$$;

-- ─── 5. Las pausas sin contar dos veces ───────────────────────────────────────
-- Tramos de pausa de una persona entre dos momentos, con las dos tablas (Cowork y
-- menú) unidas: si se solapan, el rato cuenta UNA vez. Por grupo (comida / baño).
create or replace function public.pausas_tramos(_uid uuid, _desde timestamptz, _hasta timestamptz)
returns table(inicio timestamptz, fin timestamptz, grupo text)
language sql stable security definer set search_path = public as $$
  with z as (
    select greatest(b.started_at, _desde) as ini, least(coalesce(b.ended_at, now()), _hasta) as fin,
           case when coalesce(b.kind, 'break') = 'bano' then 'bano' else 'comida' end as grupo
      from public.cowork_breaks b
     where b.user_id = _uid and b.started_at < _hasta and coalesce(b.ended_at, now()) > _desde
    union all
    select greatest(t.inicio, _desde), least(coalesce(t.fin, now()), _hasta),
           case when t.kind = 'bano' then 'bano' else 'comida' end
      from public.turno_pausas t
     where t.user_id = _uid and t.inicio < _hasta and coalesce(t.fin, now()) > _desde
  ), o as (
    select z.ini, z.fin, z.grupo,
           case when z.ini <= max(z.fin) over (partition by z.grupo order by z.ini, z.fin
                                               rows between unbounded preceding and 1 preceding)
                then 0 else 1 end as nuevo
      from z where z.fin > z.ini
  ), g as (
    select o.*, sum(o.nuevo) over (partition by o.grupo order by o.ini, o.fin) as isla from o
  )
  select min(g.ini), max(g.fin), g.grupo from g group by g.grupo, g.isla;
$$;
revoke all on function public.pausas_tramos(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- Si alguien abre una pausa en Cowork con la del menú todavía abierta, la del menú se
-- cierra en ese instante: así nunca hay dos abiertas a la vez (la del menú ya se
-- negaba con una de Cowork abierta: jornada_pausar).
create or replace function public.cowork_pausa_cierra_la_del_menu()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.turno_pausas set fin = coalesce(new.started_at, now())
   where user_id = new.user_id and fin is null;
  return new;
end $$;
revoke all on function public.cowork_pausa_cierra_la_del_menu() from public, anon, authenticated;
drop trigger if exists cowork_pausa_cierra_la_del_menu on public.cowork_breaks;
create trigger cowork_pausa_cierra_la_del_menu
  before insert on public.cowork_breaks
  for each row execute function public.cowork_pausa_cierra_la_del_menu();

-- Cada pausa abierta: lo usado antes sale de los tramos unidos (antes sumaba las dos
-- tablas por separado y una pausa doble contaba dos veces).
create or replace function public.pausas_abiertas()
returns table(user_id uuid, tenant_id uuid, origen text, pausa_id uuid, kind text, grupo text,
              inicio timestamptz, limite_min integer, margen_min integer, usado_antes_seg integer,
              vence_at timestamptz, corta_at timestamptz,
              desconectar boolean, avisar_supervisor boolean, abrir_caso boolean)
language sql stable security definer set search_path = public as $$
  with ab as (
    select b.user_id, 'cowork'::text as origen, b.id as pausa_id, coalesce(b.kind, 'break') as kind, b.started_at as inicio
      from public.cowork_breaks b
     where b.ended_at is null and b.started_at > now() - interval '12 hours'
    union all
    select t.user_id, 'turno', t.id, t.kind, t.inicio
      from public.turno_pausas t
     where t.fin is null and t.inicio > now() - interval '12 hours'
  ), x as (
    select ab.*, case when ab.kind = 'bano' then 'bano' else 'comida' end as grupo,
           coalesce((select mk.inicio from public.turno_marcas mk
                      where mk.user_id = ab.user_id and mk.inicio <= ab.inicio
                      order by mk.inicio desc limit 1),
                    ab.inicio - interval '14 hours') as desde
      from ab
  )
  select x.user_id, t.tenant_id, x.origen, x.pausa_id, x.kind, x.grupo, x.inicio,
         l.limite, l.margen, u.usado::int,
         x.inicio + make_interval(secs => greatest(0, l.limite * 60 - u.usado)),
         x.inicio + make_interval(secs => greatest(0, l.limite * 60 - u.usado) + l.margen * 60),
         r.desconectar, r.avisar_supervisor, r.abrir_caso
    from x
    cross join lateral public.pausa_reglas_de(x.user_id) r
    cross join lateral (select case when x.grupo = 'bano' then r.bano_min else r.comida_min end as limite,
                               case when x.grupo = 'bano' then r.margen_bano_min else r.margen_comida_min end as margen) l
    cross join lateral (
      select coalesce(sum(extract(epoch from (z.fin - z.inicio))), 0) as usado
        from public.pausas_tramos(x.user_id, x.desde, x.inicio) z
       where z.grupo = x.grupo
    ) u
    left join lateral (select tm.tenant_id from public.tenant_members tm where tm.user_id = x.user_id limit 1) t on true
   where not public.es_dueno(x.user_id);
$$;
revoke all on function public.pausas_abiertas() from public, anon, authenticated;
grant execute on function public.pausas_abiertas() to service_role;

-- Lo que le quedaba al ABRIR la pausa (Cowork): tramos unidos hasta el arranque de la
-- pausa abierta (o ahora), para que dé lo mismo que mi_pausa.
create or replace function public.pausa_restante_min(_uid uuid, _kind text)
returns integer language sql stable security definer set search_path = public as $$
  with p as (select * from public.argos_pausas_de(_uid)),
  t as (
    select coalesce((select q.inicio from public.turno_que_toca(_uid, now()) q where q.inicio <= now()), now() - interval '12 hours') as desde,
           coalesce(least((select min(b.started_at) from public.cowork_breaks b
                            where b.user_id = _uid and b.ended_at is null and b.started_at > now() - interval '12 hours'),
                          (select min(tp.inicio) from public.turno_pausas tp
                            where tp.user_id = _uid and tp.fin is null and tp.inicio > now() - interval '12 hours')),
                    now()) as hasta
  ),
  usado as (
    select coalesce(sum(extract(epoch from (z.fin - z.inicio))), 0) as seg
      from t, public.pausas_tramos(_uid, t.desde, t.hasta) z
     where z.grupo = case when _kind = 'bano' then 'bano' else 'comida' end
  )
  select greatest(0, floor(((case when _kind = 'bano' then p.bano_min else p.comida_min end) * 60 - usado.seg) / 60))::int
    from p, usado;
$$;
revoke all on function public.pausa_restante_min(uuid, text) from public, anon, authenticated;

-- mi_turno (la tarjeta del menú): la pausa usada con los tramos unidos.
do $mig$
declare d text; a int; b int;
begin
  d := pg_get_functiondef('public.mi_turno()'::regprocedure);
  a := position('  pausa_usada_seg := coalesce((' in d);
  b := position('  cupo_seg := ' in d);
  if a = 0 or b = 0 or b < a then raise exception 'mi_turno cambió: no se encuentra pausa_usada_seg'; end if;
  d := substr(d, 1, a - 1)
    || '  pausa_usada_seg := coalesce((select sum(extract(epoch from (z.fin - z.inicio)))::int' || chr(10)
    || '    from public.pausas_tramos(v_uid, least(v_t.inicio, v_m.inicio), now()) z), 0);' || chr(10)
    || substr(d, b);
  execute d;
end $mig$;

-- ─── 6. «Descuento» es solo lo que se pasó ──────────────────────────────────────
-- La comida no pagada (si la empresa lo eligió) sigue sin pagarse (a_pagar_seg no
-- cambia), pero dentro de su tiempo no es un descuento: es su comida.
do $mig$
declare d text; ancla text;
begin
  d := pg_get_functiondef('public.argos_gracia_calculo(uuid,date,timestamptz)'::regprocedure);
  ancla := '(case when v_obl then v_pausa - v_pausa_pag + v_inact else 0 end)';
  if position(ancla in d) = 0 then raise exception 'argos_gracia_calculo cambió (descuento)'; end if;
  d := replace(d, ancla,
    '(case when v_obl then greatest(0, v_pausa - least(v_pausa, least(v_bano, coalesce(v_bano_min, 10) * 60)'
    || ' + least(v_otra, coalesce(v_comida_min, 30) * 60))) + v_inact else 0 end)');
  execute d;
end $mig$;

-- ─── 7. La pantalla «Pausas del equipo» ──────────────────────────────────────────
create or replace function public.pausas_equipo_lista()
returns table(user_id uuid, nombre text, avatar_url text, posicion text,
              posicion_modalidad_id uuid, posicion_modalidad text, posicion_comida_min integer, posicion_bano_min integer,
              persona_modalidad_id uuid, persona_comida_min integer, persona_bano_min integer,
              comida_min integer, bano_min integer, origen text, soy_yo boolean)
language plpgsql stable security definer set search_path = public as $$
declare t uuid := public.current_tenant_id();
begin
  if t is null or not public.puedo_cambiar_pausas_equipo() then
    raise exception 'Solo el dueño y RR. HH. ven las pausas del equipo' using errcode = '42501';
  end if;
  return query
  select p.id, coalesce(nullif(btrim(p.full_name), ''), '—'), p.avatar_url,
         (select string_agg(pb.nombre, ' · ' order by pb.nombre)
            from public.posiciones_borrador_personas bp
            join public.posiciones_borrador pb on pb.id = bp.posicion_id and pb.activa
           where bp.user_id = p.id),
         pu.modalidad_id, pu.nombre, pu.comida_min, pu.bano_min,
         e.modalidad_id, e.comida_min, e.bano_min,
         ef.comida_min, ef.bano_min, ef.origen,
         p.id = (select auth.uid())
    from public.tenant_members m
    join public.profiles p on p.id = m.user_id and p.deleted_at is null
    left join lateral public.argos_pausas_de_puesto(p.id) pu on true
    left join lateral public.argos_pausas_de(p.id) ef on true
    left join public.pausas_excepcion_persona e on e.user_id = p.id and e.tenant_id = t
   where m.tenant_id = t
   order by 2;
end $$;
revoke all on function public.pausas_equipo_lista() from public, anon;
grant execute on function public.pausas_equipo_lista() to authenticated;

-- Cambiar a una o varias personas. Todo vacío = «Como su Posición».
create or replace function public.pausas_equipo_asignar(_uids uuid[], _modalidad_id uuid, _comida integer, _bano integer)
returns integer language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id(); n int;
begin
  if t is null or not public.puedo_cambiar_pausas_equipo() then
    raise exception 'Solo el dueño y RR. HH. cambian las pausas del equipo' using errcode = '42501';
  end if;
  if _uids is null or cardinality(_uids) = 0 then return 0; end if;
  if (select auth.uid()) = any(_uids) then
    raise exception 'Nadie puede cambiar su propia pausa' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(_uids) u
              where not exists (select 1 from public.tenant_members m where m.user_id = u and m.tenant_id = t)) then
    raise exception 'Hay personas que no son de tu empresa' using errcode = '42501';
  end if;
  if _modalidad_id is not null and not exists (
       select 1 from public.pausas_modalidades pm where pm.id = _modalidad_id and pm.tenant_id = t and pm.activa) then
    raise exception 'Esa modalidad no es de tu empresa' using errcode = '42501';
  end if;
  if _comida is not null and (_comida < 0 or _comida > 600) then raise exception 'Minutos de comida fuera de rango' using errcode = '22023'; end if;
  if _bano is not null and (_bano < 0 or _bano > 600) then raise exception 'Minutos de baño fuera de rango' using errcode = '22023'; end if;

  if _modalidad_id is null and _comida is null and _bano is null then
    -- Como su Posición: se borra la elección; los márgenes y la nota se quedan.
    update public.pausas_excepcion_persona
       set modalidad_id = null, comida_min = null, bano_min = null, updated_at = now(), updated_by = auth.uid()
     where user_id = any(_uids) and tenant_id = t;
    delete from public.pausas_excepcion_persona
     where user_id = any(_uids) and tenant_id = t
       and modalidad_id is null and comida_min is null and bano_min is null
       and margen_comida_min is null and margen_bano_min is null and nota is null;
    return cardinality(_uids);
  end if;

  insert into public.pausas_excepcion_persona (user_id, tenant_id, modalidad_id, comida_min, bano_min, updated_at, updated_by)
  select u, t, _modalidad_id,
         case when _modalidad_id is null then _comida end,
         case when _modalidad_id is null then _bano end,
         now(), auth.uid()
    from unnest(_uids) u
  on conflict (user_id) do update set
    modalidad_id = excluded.modalidad_id, comida_min = excluded.comida_min, bano_min = excluded.bano_min,
    updated_at = now(), updated_by = auth.uid();
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.pausas_equipo_asignar(uuid[], uuid, integer, integer) from public, anon;
grant execute on function public.pausas_equipo_asignar(uuid[], uuid, integer, integer) to authenticated;

-- La excepción de márgenes (ficha de la persona): mismas reglas que la pantalla —
-- Dueño o N:pausas.equipo, nunca la propia — y no pisa la modalidad elegida.
create or replace function public.pausas_excepcion_guardar(
  _uid uuid, _comida integer, _bano integer, _margen_comida integer, _margen_bano integer, _nota text)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id();
begin
  if t is null or not public.puedo_cambiar_pausas_equipo() then
    raise exception 'Solo el dueño y RR. HH. dan excepciones de pausas' using errcode = '42501';
  end if;
  if _uid = (select auth.uid()) then
    raise exception 'Nadie puede cambiar su propia pausa' using errcode = '42501';
  end if;
  if not exists (select 1 from public.tenant_members m where m.user_id = _uid and m.tenant_id = t) then
    raise exception 'Esa persona no es de tu empresa' using errcode = '42501';
  end if;
  insert into public.pausas_excepcion_persona (user_id, tenant_id, comida_min, bano_min, margen_comida_min, margen_bano_min, nota, updated_at, updated_by)
  values (_uid, t, _comida, _bano, _margen_comida, _margen_bano, nullif(btrim(_nota), ''), now(), auth.uid())
  on conflict (user_id) do update set
    comida_min = excluded.comida_min, bano_min = excluded.bano_min,
    modalidad_id = case when excluded.comida_min is not null or excluded.bano_min is not null
                        then null else pausas_excepcion_persona.modalidad_id end,
    margen_comida_min = excluded.margen_comida_min, margen_bano_min = excluded.margen_bano_min,
    nota = excluded.nota, updated_at = now(), updated_by = auth.uid();
  delete from public.pausas_excepcion_persona
   where user_id = _uid and tenant_id = t and modalidad_id is null and comida_min is null and bano_min is null
     and margen_comida_min is null and margen_bano_min is null and nota is null;
end $$;
revoke all on function public.pausas_excepcion_guardar(uuid, integer, integer, integer, integer, text) from public, anon;
grant execute on function public.pausas_excepcion_guardar(uuid, integer, integer, integer, integer, text) to authenticated;
