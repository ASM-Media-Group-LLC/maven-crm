-- PAUSAS: ARGOS RESPETA LA COMIDA, EL BREAK Y EL BAÑO (Alvaro, 01/12/2026).
--
-- «En el launch no los molestes, es su launch… pero ya si se pasaron, ya les decís:
-- ya te pasaste, si en 10 minutos te desconecto. O lo que la empresa ponga.»
--
-- Decisiones del dueño (botones):
--  · Dentro de su pausa: Argos en SILENCIO con la persona. El supervisor sí la ve.
--  · Al acabarse su tiempo: aviso al instante a la persona, aviso a su supervisor y
--    alerta (caso) en Argos. Al vencer el margen: se le marca salida, sale de su sala
--    de Cowork y desde ahí no cuenta como trabajado.
--  · Aplica a comida, break y baño. Los minutos son el TOTAL DEL DÍA por grupo
--    (comida = almuerzo + break; baño aparte), igual que ya se calcula el pago.
--  · Cada empresa elige si la comida se paga y si se desconecta. Lo que se pase nunca
--    se paga.
--  · Ajustes: empresa → Posición (modalidad de pausas) → persona (excepción).
--  · Kash: comida NO pagada, margen 10 min (comida) y 5 min (baño), desconecta.
--
-- Antes había DOS tablas de pausa (cowork_breaks y turno_pausas) y varias fuentes de
-- minutos; casi todos los avisos solo miraban la primera. Desde aquí hay UNA fuente:
--  · en_pausa(persona)       → ¿tiene una pausa abierta (de cualquiera de las dos)?
--  · pausa_reglas_de(persona) → minutos y márgenes que le tocan, y qué hace su empresa.
--  · pausas_abiertas()       → cada pausa abierta con su vencimiento y su corte.
-- ⚠️ No se apaga ningún aviso de Argos FUERA de una pausa.

-- ─── 1. Reglas de la empresa ────────────────────────────────────────────────
create table if not exists public.pausas_reglas_empresa (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  comida_pagada boolean not null default true,
  desconectar boolean not null default false,
  margen_comida_min integer not null default 10 check (margen_comida_min between 0 and 240),
  margen_bano_min integer not null default 5 check (margen_bano_min between 0 and 240),
  avisar_supervisor boolean not null default true,
  abrir_caso boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.pausas_reglas_empresa enable row level security;
drop policy if exists pausas_reglas_empresa_ver on public.pausas_reglas_empresa;
create policy pausas_reglas_empresa_ver on public.pausas_reglas_empresa
  for select to authenticated using (tenant_id = public.current_tenant_id());

-- Kash (la empresa del dueño): comida no pagada, 10 y 5 min de margen, desconecta.
insert into public.pausas_reglas_empresa (tenant_id, comida_pagada, desconectar, margen_comida_min, margen_bano_min)
select t.id, false, true, 10, 5 from public.tenants t where t.id = '30869615-f579-4981-8a1f-dbebc61eae2d'
on conflict (tenant_id) do nothing;

-- ─── 2. Margen por Posición (en su modalidad de pausas; vacío = el de la empresa) ──
alter table public.pausas_modalidades
  add column if not exists margen_comida_min integer check (margen_comida_min between 0 and 240),
  add column if not exists margen_bano_min integer check (margen_bano_min between 0 and 240);

-- ─── 3. Excepción por persona (vacío = lo de su Posición) ──────────────────────
create table if not exists public.pausas_excepcion_persona (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  comida_min integer check (comida_min between 0 and 600),
  bano_min integer check (bano_min between 0 and 600),
  margen_comida_min integer check (margen_comida_min between 0 and 240),
  margen_bano_min integer check (margen_bano_min between 0 and 240),
  nota text check (char_length(nota) <= 300),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.pausas_excepcion_persona enable row level security;
drop policy if exists pausas_excepcion_persona_ver on public.pausas_excepcion_persona;
create policy pausas_excepcion_persona_ver on public.pausas_excepcion_persona
  for select to authenticated
  using (tenant_id = public.current_tenant_id()
         and (user_id = (select auth.uid()) or public.puedo_configurar_empresa() or public.puede_vigilar(user_id)));

-- ─── 4. Los minutos de la persona: su Posición, con su excepción encima ──────────
-- argos_pausas_de la usan el pago, el «tiempo sin pantalla» y las pantallas: con la
-- excepción adentro, todos la respetan sin tocarlos uno por uno.
do $mig$
declare d text;
begin
  if to_regprocedure('public.argos_pausas_de_puesto(uuid)') is null then
    d := pg_get_functiondef('public.argos_pausas_de(uuid)'::regprocedure);
    d := replace(d, 'FUNCTION public.argos_pausas_de(_uid uuid)', 'FUNCTION public.argos_pausas_de_puesto(_uid uuid)');
    if position('argos_pausas_de_puesto' in d) = 0 then raise exception 'argos_pausas_de cambió de forma'; end if;
    execute d;
  end if;
end $mig$;
revoke all on function public.argos_pausas_de_puesto(uuid) from public, anon, authenticated;

create or replace function public.argos_pausas_de(_uid uuid)
returns table(modalidad_id uuid, nombre text, comida_min integer, bano_min integer, origen text)
language sql stable security definer set search_path = public as $$
  select b.modalidad_id, b.nombre,
         coalesce(e.comida_min, b.comida_min), coalesce(e.bano_min, b.bano_min),
         case when e.comida_min is not null or e.bano_min is not null then 'persona' else b.origen end
    from public.argos_pausas_de_puesto(_uid) b
    left join public.pausas_excepcion_persona e on e.user_id = _uid;
$$;

create or replace function public.pausa_reglas_de(_uid uuid)
returns table(comida_min integer, bano_min integer, margen_comida_min integer, margen_bano_min integer,
              comida_pagada boolean, desconectar boolean, avisar_supervisor boolean, abrir_caso boolean)
language sql stable security definer set search_path = public as $$
  select coalesce(p.comida_min, 30), coalesce(p.bano_min, 10),
         coalesce(e.margen_comida_min, m.margen_comida_min, r.margen_comida_min, 10),
         coalesce(e.margen_bano_min, m.margen_bano_min, r.margen_bano_min, 5),
         coalesce(r.comida_pagada, true), coalesce(r.desconectar, false),
         coalesce(r.avisar_supervisor, true), coalesce(r.abrir_caso, true)
    from (select 1) x
    left join lateral public.argos_pausas_de(_uid) p on true
    left join public.pausas_modalidades m on m.id = p.modalidad_id
    left join public.pausas_excepcion_persona e on e.user_id = _uid
    left join lateral (select tm.tenant_id from public.tenant_members tm where tm.user_id = _uid limit 1) t on true
    left join public.pausas_reglas_empresa r on r.tenant_id = t.tenant_id;
$$;
revoke all on function public.pausa_reglas_de(uuid) from public, anon, authenticated;

-- ─── 5. ¿Está en pausa? (cualquiera de las dos tablas) ───────────────────────────
create or replace function public.en_pausa(_uid uuid, _ahora timestamptz default now())
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.cowork_breaks b
                  where b.user_id = _uid and b.ended_at is null and b.started_at > _ahora - interval '12 hours')
      or exists (select 1 from public.turno_pausas t
                  where t.user_id = _uid and t.fin is null and t.inicio > _ahora - interval '12 hours');
$$;
revoke all on function public.en_pausa(uuid, timestamptz) from public, anon;
grant execute on function public.en_pausa(uuid, timestamptz) to authenticated, service_role;

-- ─── 6. Cada pausa abierta, con cuándo se le acaba y cuándo se corta ─────────────
-- Lo usado antes cuenta desde su entrada de hoy (o las últimas 14 h si no marca).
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
      select coalesce(sum(greatest(0, extract(epoch from (least(z.fin, x.inicio) - greatest(z.ini, x.desde))))), 0) as usado
        from (select b.started_at as ini, b.ended_at as fin, coalesce(b.kind, 'break') as kind
                from public.cowork_breaks b
               where b.user_id = x.user_id and b.ended_at is not null and b.ended_at > x.desde and b.started_at < x.inicio
              union all
              select tp.inicio, tp.fin, tp.kind
                from public.turno_pausas tp
               where tp.user_id = x.user_id and tp.fin is not null and tp.fin > x.desde and tp.inicio < x.inicio) z
       where (case when z.kind = 'bano' then 'bano' else 'comida' end) = x.grupo
    ) u
    left join lateral (select tm.tenant_id from public.tenant_members tm where tm.user_id = x.user_id limit 1) t on true
   where not public.es_dueno(x.user_id);
$$;
revoke all on function public.pausas_abiertas() from public, anon, authenticated;
grant execute on function public.pausas_abiertas() to service_role;

-- Mi pausa (la pantalla de la persona: cuenta regresiva y el aviso de corte).
create or replace function public.mi_pausa()
returns table(kind text, grupo text, inicio timestamptz, limite_min integer, margen_min integer,
              vence_at timestamptz, corta_at timestamptz, desconectar boolean)
language sql stable security definer set search_path = public as $$
  select p.kind, p.grupo, p.inicio, p.limite_min, p.margen_min, p.vence_at, p.corta_at, p.desconectar
    from public.pausas_abiertas() p where p.user_id = (select auth.uid()) limit 1;
$$;
revoke all on function public.mi_pausa() from public, anon;
grant execute on function public.mi_pausa() to authenticated;

-- Las pausas de mi gente (supervisor: «en comida · quedan 12 min»).
create or replace function public.pausas_de_mi_gente()
returns table(user_id uuid, kind text, grupo text, inicio timestamptz, limite_min integer,
              vence_at timestamptz, corta_at timestamptz, desconectar boolean)
language sql stable security definer set search_path = public as $$
  select p.user_id, p.kind, p.grupo, p.inicio, p.limite_min, p.vence_at, p.corta_at, p.desconectar
    from public.pausas_abiertas() p
   where p.tenant_id = public.current_tenant_id()
     and p.user_id <> (select auth.uid())
     and (public.es_dueno((select auth.uid())) or public.puede_vigilar_a((select auth.uid()), p.user_id));
$$;
revoke all on function public.pausas_de_mi_gente() from public, anon;
grant execute on function public.pausas_de_mi_gente() to authenticated;

-- ─── 7. El vigilante de pausas (cada minuto) ─────────────────────────────────────
create table if not exists public.pausas_vencidas (
  origen text not null,
  pausa_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  tenant_id uuid,
  grupo text not null,
  vence_at timestamptz not null,
  corta_at timestamptz not null,
  avisada_at timestamptz,
  supervisor_at timestamptz,
  desconectada_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (origen, pausa_id)
);
alter table public.pausas_vencidas enable row level security;
drop policy if exists pausas_vencidas_ver on public.pausas_vencidas;
create policy pausas_vencidas_ver on public.pausas_vencidas
  for select to authenticated
  using (tenant_id = public.current_tenant_id()
         and (user_id = (select auth.uid()) or public.puede_vigilar(user_id)));
create index if not exists pausas_vencidas_user_idx on public.pausas_vencidas (user_id, created_at desc);

create or replace function public.vigilar_pausas()
returns integer language plpgsql security definer set search_path = public as $$
declare
  r record;
  v public.pausas_vencidas%rowtype;
  v_nom text;
  v_que text;
  v_pasado int;
  n int := 0;
begin
  for r in select * from public.pausas_abiertas() p where p.vence_at <= now() loop
    insert into public.pausas_vencidas (origen, pausa_id, user_id, tenant_id, grupo, vence_at, corta_at)
    values (r.origen, r.pausa_id, r.user_id, r.tenant_id, r.grupo, r.vence_at, r.corta_at)
    on conflict (origen, pausa_id) do nothing;
    select * into v from public.pausas_vencidas where origen = r.origen and pausa_id = r.pausa_id;
    select coalesce(nullif(btrim(full_name), ''), 'Alguien') into v_nom from public.profiles where id = r.user_id;
    v_que := case when r.grupo = 'bano' then 'tiempo de baño' else 'pausa de comida' end;
    v_pasado := greatest(0, round(extract(epoch from (now() - r.vence_at)) / 60))::int;

    -- a) A la persona, una vez: se acabó, y cuánto le queda antes del corte.
    if v.avisada_at is null then
      perform public.argos_caso_avisar(r.user_id, 'pausa_vencida_persona',
        'Se acabó tu ' || v_que,
        case when r.desconectar and r.margen_min > 0
               then format('Vuelve a tu trabajo. Si no vuelves en %s min, se te marca salida y ese tiempo no se paga.', r.margen_min)
             when r.desconectar
               then 'Vuelve a tu trabajo ahora: se te marcará salida y ese tiempo no se paga.'
             else 'Vuelve a tu trabajo: el tiempo de más no se paga.' end,
        '/cowork', null, 'high');
      update public.pausas_vencidas set avisada_at = now() where origen = r.origen and pausa_id = r.pausa_id;
      n := n + 1;
    end if;

    -- b) A su supervisor, una vez.
    if r.avisar_supervisor and v.supervisor_at is null then
      perform public.argos_caso_avisar(d.user_id, 'pausa_vencida',
        v_nom || ' se pasó de su ' || v_que,
        case when r.desconectar
               then format('Ya se le avisó. Si no vuelve en %s min, se le marca salida.', r.margen_min)
             else 'Ya se le avisó. El tiempo de más no se le paga.' end,
        '/hr/en-vivo/' || r.user_id, null, 'medium')
        from public.destinatarios_de_aviso(r.user_id) d
       where d.user_id is not null and d.user_id <> r.user_id;
      update public.pausas_vencidas set supervisor_at = now() where origen = r.origen and pausa_id = r.pausa_id;
    end if;

    -- c) Se acabó el margen: salida, fuera de su sala, y no cuenta como trabajado.
    if r.desconectar and r.corta_at <= now() and v.desconectada_at is null then
      if r.origen = 'cowork' then
        update public.cowork_breaks set ended_at = now(), auto_closed = true where id = r.pausa_id and ended_at is null;
      else
        update public.turno_pausas set fin = now() where id = r.pausa_id and fin is null;
      end if;
      update public.turno_marcas set fin = now(), cierre = 'sistema' where user_id = r.user_id and fin is null;
      update public.cowork_room_assignments set is_active = false where user_id = r.user_id and is_active;
      update public.pausas_vencidas set desconectada_at = now() where origen = r.origen and pausa_id = r.pausa_id;
      perform public.argos_caso_avisar(r.user_id, 'pausa_salida',
        'Se te marcó salida',
        format('Te pasaste %s min de tu %s. Ese tiempo no se paga. Para seguir trabajando, marca entrada otra vez.', v_pasado, v_que),
        '/', null, 'high');
      perform public.argos_caso_avisar(d.user_id, 'pausa_salida_supervisor',
        'Salida automática: ' || v_nom,
        format('Se pasó %s min de su %s y no volvió.', v_pasado, v_que),
        '/hr/en-vivo/' || r.user_id, null, 'medium')
        from public.destinatarios_de_aviso(r.user_id) d
       where r.avisar_supervisor and d.user_id is not null and d.user_id <> r.user_id;
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.vigilar_pausas() from public, anon, authenticated;

do $cron$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'vigilar-pausas';
    perform cron.schedule('vigilar-pausas', '* * * * *', 'select public.vigilar_pausas()');
  end if;
end $cron$;

-- ─── 8. Los avisos de Argos respetan la pausa (de cualquiera de las dos tablas) ──
do $mig$
declare d text; ancla text;
begin
  -- «Fuera de Cowork»: la pausa del menú también cuenta como presente.
  d := pg_get_functiondef('public.presente_en_cowork(uuid,timestamptz)'::regprocedure);
  ancla := 'where b.user_id = _uid and b.ended_at is null and b.started_at > _ahora - interval ''4 hours'')';
  if position(ancla in d) = 0 then raise exception 'presente_en_cowork cambió'; end if;
  d := replace(d, ancla, ancla || '
      or exists (
           select 1 from public.turno_pausas t
            where t.user_id = _uid and t.fin is null and t.inicio > _ahora - interval ''12 hours'')');
  execute d;

  -- Alertas graves (10 min sin actividad → salida a los 20): nunca en una pausa.
  d := pg_get_functiondef('public.argos_vigilar_graves()'::regprocedure);
  ancla := 'and not exists (select 1 from public.cowork_breaks b
                        where b.user_id = x.user_id and b.ended_at is null and b.started_at > now() - interval ''12 hours'')';
  if position(ancla in d) = 0 then raise exception 'argos_vigilar_graves cambió'; end if;
  d := replace(d, ancla, 'and not public.en_pausa(x.user_id)');
  execute d;

  -- «Te pasaste de tu tiempo sin pantalla»: no en medio de su pausa.
  d := pg_get_functiondef('public.vigilar_tiempo_sin_pantalla()'::regprocedure);
  ancla := '    v_turno := (r.inicio at time zone ''America/Bogota'')::date;';
  if position(ancla in d) = 0 then raise exception 'vigilar_tiempo_sin_pantalla cambió'; end if;
  d := replace(d, ancla, '    continue when public.en_pausa(r.uid, v_ahora);
' || ancla);
  execute d;

  -- Pago: la comida se paga solo si la empresa lo eligió; lo de más, nunca.
  d := pg_get_functiondef('public.argos_gracia_calculo(uuid,date,timestamptz)'::regprocedure);
  ancla := 'select p.comida_min, p.bano_min into v_comida_min, v_bano_min from public.argos_pausas_de(_uid) p;';
  if position(ancla in d) = 0 then raise exception 'argos_gracia_calculo cambió (minutos)'; end if;
  d := replace(d, ancla, 'select r.comida_min, r.bano_min, r.comida_pagada into v_comida_min, v_bano_min, v_comida_pag from public.pausa_reglas_de(_uid) r;');
  ancla := '+ least(v_otra, coalesce(v_comida_min, 30) * 60));';
  if position(ancla in d) = 0 then raise exception 'argos_gracia_calculo cambió (pago)'; end if;
  d := replace(d, ancla, '+ case when coalesce(v_comida_pag, true) then least(v_otra, coalesce(v_comida_min, 30) * 60) else 0 end);');
  ancla := '  v_ajuste integer := 0;';
  if position(ancla in d) = 0 then raise exception 'argos_gracia_calculo cambió (declare)'; end if;
  d := replace(d, ancla, ancla || '
  v_comida_pag boolean := true;');
  execute d;
end $mig$;

-- Lo que le queda hoy al abrir una pausa (la cuenta regresiva de la persona en
-- Cowork): ahora suma también las pausas del menú (turno_pausas).
create or replace function public.pausa_restante_min(_uid uuid, _kind text)
returns integer language sql stable security definer set search_path = public as $$
  with p as (select * from public.argos_pausas_de(_uid)),
  t as (
    select coalesce((select q.inicio from public.turno_que_toca(_uid, now()) q where q.inicio <= now()), now() - interval '12 hours') as desde
  ),
  usado as (
    select coalesce(sum(extract(epoch from (z.fin - greatest(z.ini, t.desde)))), 0) as seg
      from (select b.started_at as ini, b.ended_at as fin, b.kind from public.cowork_breaks b
             where b.user_id = _uid and b.ended_at is not null
            union all
            select tp.inicio, tp.fin, tp.kind from public.turno_pausas tp
             where tp.user_id = _uid and tp.fin is not null) z, t
     where z.fin > t.desde
       and case when _kind = 'bano' then z.kind = 'bano' else z.kind in ('almuerzo', 'break') end
  )
  select greatest(0, floor(((case when _kind = 'bano' then p.bano_min else p.comida_min end) * 60 - usado.seg) / 60))::int
    from p, usado;
$$;
revoke all on function public.pausa_restante_min(uuid, text) from public, anon, authenticated;

-- ─── 9. Guardar los ajustes ──────────────────────────────────────────────────────
create or replace function public.pausas_reglas_de_mi_empresa()
returns table(comida_pagada boolean, desconectar boolean, margen_comida_min integer, margen_bano_min integer,
              avisar_supervisor boolean, abrir_caso boolean)
language sql stable security definer set search_path = public as $$
  select coalesce(r.comida_pagada, true), coalesce(r.desconectar, false),
         coalesce(r.margen_comida_min, 10), coalesce(r.margen_bano_min, 5),
         coalesce(r.avisar_supervisor, true), coalesce(r.abrir_caso, true)
    from (select public.current_tenant_id() as t) x
    left join public.pausas_reglas_empresa r on r.tenant_id = x.t;
$$;
revoke all on function public.pausas_reglas_de_mi_empresa() from public, anon;
grant execute on function public.pausas_reglas_de_mi_empresa() to authenticated;

create or replace function public.pausas_reglas_guardar(
  _comida_pagada boolean, _desconectar boolean, _margen_comida integer, _margen_bano integer,
  _avisar_supervisor boolean, _abrir_caso boolean)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id();
begin
  if t is null or not public.puedo_configurar_empresa() then
    raise exception 'Solo quien configura la empresa puede cambiar las pausas' using errcode = '42501';
  end if;
  insert into public.pausas_reglas_empresa (tenant_id, comida_pagada, desconectar, margen_comida_min, margen_bano_min,
                                            avisar_supervisor, abrir_caso, updated_at, updated_by)
  values (t, _comida_pagada, _desconectar, _margen_comida, _margen_bano, _avisar_supervisor, _abrir_caso, now(), auth.uid())
  on conflict (tenant_id) do update set
    comida_pagada = excluded.comida_pagada, desconectar = excluded.desconectar,
    margen_comida_min = excluded.margen_comida_min, margen_bano_min = excluded.margen_bano_min,
    avisar_supervisor = excluded.avisar_supervisor, abrir_caso = excluded.abrir_caso,
    updated_at = now(), updated_by = auth.uid();
end $$;
revoke all on function public.pausas_reglas_guardar(boolean, boolean, integer, integer, boolean, boolean) from public, anon;
grant execute on function public.pausas_reglas_guardar(boolean, boolean, integer, integer, boolean, boolean) to authenticated;

create or replace function public.pausas_modalidad_margenes_guardar(_id uuid, _margen_comida integer, _margen_bano integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.puedo_configurar_empresa() then
    raise exception 'Solo quien configura la empresa puede cambiar las pausas' using errcode = '42501';
  end if;
  update public.pausas_modalidades set margen_comida_min = _margen_comida, margen_bano_min = _margen_bano, updated_at = now()
   where id = _id and tenant_id = public.current_tenant_id();
  if not found then raise exception 'Esa modalidad no es de tu empresa' using errcode = '42501'; end if;
end $$;
revoke all on function public.pausas_modalidad_margenes_guardar(uuid, integer, integer) from public, anon;
grant execute on function public.pausas_modalidad_margenes_guardar(uuid, integer, integer) to authenticated;

create or replace function public.pausas_excepcion_guardar(
  _uid uuid, _comida integer, _bano integer, _margen_comida integer, _margen_bano integer, _nota text)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid := public.current_tenant_id();
begin
  if t is null or not public.puedo_configurar_empresa() then
    raise exception 'Solo quien configura la empresa puede dar excepciones de pausas' using errcode = '42501';
  end if;
  if not exists (select 1 from public.tenant_members m where m.user_id = _uid and m.tenant_id = t) then
    raise exception 'Esa persona no es de tu empresa' using errcode = '42501';
  end if;
  if _comida is null and _bano is null and _margen_comida is null and _margen_bano is null then
    delete from public.pausas_excepcion_persona where user_id = _uid and tenant_id = t;
    return;
  end if;
  insert into public.pausas_excepcion_persona (user_id, tenant_id, comida_min, bano_min, margen_comida_min, margen_bano_min, nota, updated_at, updated_by)
  values (_uid, t, _comida, _bano, _margen_comida, _margen_bano, nullif(btrim(_nota), ''), now(), auth.uid())
  on conflict (user_id) do update set
    comida_min = excluded.comida_min, bano_min = excluded.bano_min,
    margen_comida_min = excluded.margen_comida_min, margen_bano_min = excluded.margen_bano_min,
    nota = excluded.nota, updated_at = now(), updated_by = auth.uid();
end $$;
revoke all on function public.pausas_excepcion_guardar(uuid, integer, integer, integer, integer, text) from public, anon;
grant execute on function public.pausas_excepcion_guardar(uuid, integer, integer, integer, integer, text) to authenticated;

create or replace function public.pausas_excepcion_de(_uid uuid)
returns table(comida_min integer, bano_min integer, margen_comida_min integer, margen_bano_min integer, nota text)
language sql stable security definer set search_path = public as $$
  select e.comida_min, e.bano_min, e.margen_comida_min, e.margen_bano_min, e.nota
    from public.pausas_excepcion_persona e
   where e.user_id = _uid and e.tenant_id = public.current_tenant_id()
     and (public.puedo_configurar_empresa() or public.puede_vigilar(_uid) or _uid = (select auth.uid()));
$$;
revoke all on function public.pausas_excepcion_de(uuid) from public, anon;
grant execute on function public.pausas_excepcion_de(uuid) to authenticated;

-- Los márgenes de cada Posición (modalidad), para la pantalla de ajustes.
create or replace function public.pausas_margenes_de_modalidades()
returns table(id uuid, nombre text, comida_min integer, bano_min integer, margen_comida_min integer, margen_bano_min integer)
language sql stable security definer set search_path = public as $$
  select m.id, m.nombre, m.comida_min, m.bano_min, m.margen_comida_min, m.margen_bano_min
    from public.pausas_modalidades m
   where m.tenant_id = public.current_tenant_id() and m.activa
   order by m.orden nulls last, m.nombre;
$$;
revoke all on function public.pausas_margenes_de_modalidades() from public, anon;
grant execute on function public.pausas_margenes_de_modalidades() to authenticated;
