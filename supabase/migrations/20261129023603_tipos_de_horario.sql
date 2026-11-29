-- TIPOS DE HORARIO: FIJO · ELIGE ENTRE VARIOS · FULL FLEXIBLE (Alvaro, 28/11/2026,
-- docs/horario-flexible.md). Regla de oro: solo cambia algo para quien tenga un
-- tipo distinto de «Fijo». Hoy todos son Fijo (columna en null), así que al
-- aplicar esto nadie nota nada hasta que RR. HH. o el dueño prendan otro tipo.
--
-- Qué trae:
--   1. La Posición decide su tipo (tipo_horario: 'fijo' | 'opciones' | 'libre';
--      null = fijo), su máximo semanal y su tope diario (horas; null = sin tope).
--      La persona puede tener otro (horario_tipo_persona; null = como su Posición;
--      0 en un tope = «sin tope» aunque su Posición tenga uno).
--   2. «Elige entre varios»: la lista de horarios (nombre, entrada, salida, días)
--      de la Posición o de la persona (horario_opciones). Si la persona tiene lista
--      propia, manda la suya.
--   3. Con varias Posiciones manda la más flexible (libre > opciones > fijo), igual
--      que en debe_cowork «manda la que libera»; a igual tipo, la de menor orden.
--   4. La empresa pone cuántos minutos antes se puede marcar entrada
--      (horario_empresa.minutos_antes; 15 si no pone nada, como hoy) y su
--      tolerancia para contar tarde (tolerancia_min; 5 si no pone nada). La del
--      rol, si la tiene, sigue mandando (tolerancia_de).
--   5. turno_del_dia: Fijo = exactamente la función de antes (se copió tal cual a
--      turno_del_dia_fijo). «Elige entre varios» = el horario que YA EMPEZÓ cuando
--      marcó por primera vez (el de comienzo más tardío <= entrada + minutos antes;
--      antes de todos: el primero; sin marca: el que termina más tarde, para que la
--      falta solo se juzgue al acabar todos). «Full flexible» =
--      de su primera marca del día a la última (abierta: hasta su tope diario o 16 h).
--   6. Días raros (solo gente que no es Fijo) se CALCULAN AL LEER, no por cron:
--      pasó el máximo semanal o el tope diario, horas fuera de sus horarios, 2.º
--      horario el mismo día, MUY tarde (más de horas_muy_tarde de su Posición o
--      suyas; sin número nunca va), mucho tiempo sin pantalla y cierre por olvido.
--      La tabla horario_revisiones guarda solo la DECISIÓN (Bien · Tarde ·
--      Rechazar horas) con los minutos que tenía el día al decidir. Si después el
--      día suma más minutos, vuelve a salir pendiente por la diferencia.
--   7. Pago (argos_gracia_calculo, parcheado por texto como en 20261127050220):
--      a quien no es Fijo se le restan las horas de más (máximos) mientras no se
--      aprueben, y se le suman las horas fuera de su horario cuando se aprueban
--      (Bien o Tarde). «Rechazar horas» = no se pagan. A Fijo: 0, igual que hoy.
--   8. Permiso nuevo «Decide sobre horarios flexibles» (N:horarios.flexibles), en
--      la fila «Horarios y pausas». Decide el dueño o quien lo tenga, dentro de su
--      alcance; nunca sobre sí mismo; a admins y dueños solo el dueño.
--
-- Vuelta atrás (en este orden):
--   · argos_gracia_calculo: quitar las líneas de «v_ajuste» (pg_get_functiondef + replace).
--   · create or replace turno_del_dia con el cuerpo de turno_del_dia_fijo.
--   · volver a crear turno_entrar, mi_turno y vigilar_marcas como en 20261123231941,
--     20261123221616 y 20261119080000; comida_fuera_de_hora como en 20261127070000.
--   · drop de las funciones horario_* / tipo_horario_de / persona_horario_* /
--     posicion_horario_* y de las tablas horario_revisiones, horario_opciones,
--     horario_tipo_persona, horario_empresa; drop de las 3 columnas de posiciones_borrador.

-- ─── 1. Datos ────────────────────────────────────────────────────────────────
alter table public.posiciones_borrador
  add column if not exists tipo_horario text
    check (tipo_horario is null or tipo_horario in ('fijo', 'opciones', 'libre')),
  add column if not exists horas_max_semana integer
    check (horas_max_semana is null or horas_max_semana between 1 and 168),
  add column if not exists horas_max_dia integer
    check (horas_max_dia is null or horas_max_dia between 1 and 24),
  add column if not exists horas_muy_tarde integer
    check (horas_muy_tarde is null or horas_muy_tarde between 1 and 24);

-- El tipo propio de una persona (lo pone quien puede editar su horario).
create table if not exists public.horario_tipo_persona (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  tipo text check (tipo is null or tipo in ('fijo', 'opciones', 'libre')),
  horas_max_semana integer check (horas_max_semana is null or horas_max_semana between 0 and 168),
  horas_max_dia integer check (horas_max_dia is null or horas_max_dia between 0 and 24),
  horas_muy_tarde integer check (horas_muy_tarde is null or horas_muy_tarde between 0 and 24),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.horario_tipo_persona enable row level security;

-- Los horarios para elegir: de una Posición o de una persona (nunca de los dos).
create table if not exists public.horario_opciones (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  posicion_id uuid references public.posiciones_borrador(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 40),
  entrada time not null,
  salida time not null,
  dias smallint[] not null default '{1,2,3,4,5}'
    check (cardinality(dias) between 1 and 7 and dias <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  orden integer not null default 0,
  created_at timestamptz not null default now(),
  check (entrada <> salida),
  check ((posicion_id is null) <> (user_id is null))
);
create index if not exists horario_opciones_posicion on public.horario_opciones (posicion_id) where posicion_id is not null;
create index if not exists horario_opciones_persona on public.horario_opciones (user_id) where user_id is not null;
alter table public.horario_opciones enable row level security;

-- Ajuste de la empresa: desde cuántos minutos antes se marca la entrada.
create table if not exists public.horario_empresa (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  minutos_antes integer not null default 15 check (minutos_antes between 0 and 240),
  tolerancia_min integer not null default 5 check (tolerancia_min between 0 and 240),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.horario_empresa add column if not exists tolerancia_min integer not null default 5
  check (tolerancia_min between 0 and 240);
alter table public.horario_empresa enable row level security;

-- Las decisiones sobre los días raros (los días raros se calculan al leer).
create table if not exists public.horario_revisiones (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references public.tenants(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  dia date not null,
  tipo text not null check (tipo in ('max_semana', 'max_dia', 'fuera_de_horario', 'segundo_horario', 'tarde', 'sin_pantalla', 'olvido')),
  minutos integer not null default 0,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'bien', 'tarde', 'rechazado')),
  decidido_por uuid references public.profiles(id) on delete set null,
  decidido_at timestamptz,
  motivo text check (motivo is null or length(motivo) <= 500),
  created_at timestamptz not null default now(),
  unique (user_id, dia, tipo)
);
create index if not exists horario_revisiones_dia on public.horario_revisiones (dia, user_id);
alter table public.horario_revisiones enable row level security;

-- ─── 2. Quién decide sobre los flexibles ─────────────────────────────────────
-- El dueño, o quien tenga N:horarios.flexibles con esa persona en su alcance.
-- Nunca sobre sí mismo; a admins y dueños solo el dueño (como puede_editar_horario).
create or replace function public.puede_revisar_flexible(_target uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
 select coalesce(auth.uid() is not null and _target is not null and auth.uid() <> _target
   and exists (select 1 from public.profiles p where p.id = _target and p.deleted_at is null)
   and exists (select 1 from public.tenant_members m where m.user_id = _target and m.tenant_id = public.current_tenant_id())
   -- Misma empresa: quien decide también es de la empresa en la que está (es_dueno no mira empresa).
   and exists (select 1 from public.tenant_members m where m.user_id = auth.uid() and m.tenant_id = public.current_tenant_id())
   and not exists (select 1 from public.personas_borrador_marcas m where m.user_id = auth.uid() and m.deshabilitada)
   and case when public.es_admin_o_dueno(_target) then public.es_dueno(auth.uid())
     else public.es_dueno(auth.uid()) or public.posicion_persona_en_alcance(auth.uid(), _target, 'N:horarios.flexibles') end, false);
$$;
revoke all on function public.puede_revisar_flexible(uuid) from public, anon;
grant execute on function public.puede_revisar_flexible(uuid) to authenticated;

-- RLS: se lee lo de la propia empresa; nadie escribe con su sesión (solo las RPC).
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'horario_opciones' and policyname = 'horario_opciones_ver') then
    create policy horario_opciones_ver on public.horario_opciones for select to authenticated
      using (tenant_id = public.current_tenant_id());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'horario_empresa' and policyname = 'horario_empresa_ver') then
    create policy horario_empresa_ver on public.horario_empresa for select to authenticated
      using (tenant_id = public.current_tenant_id());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'horario_tipo_persona' and policyname = 'horario_tipo_persona_ver') then
    create policy horario_tipo_persona_ver on public.horario_tipo_persona for select to authenticated
      using (user_id = (select auth.uid()) or public.puede_editar_horario(user_id) or public.puede_revisar_flexible(user_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'horario_revisiones' and policyname = 'horario_revisiones_ver') then
    create policy horario_revisiones_ver on public.horario_revisiones for select to authenticated
      using (user_id = (select auth.uid()) or public.puede_revisar_flexible(user_id));
  end if;
end $$;
revoke insert, update, delete on public.horario_opciones, public.horario_empresa, public.horario_tipo_persona, public.horario_revisiones from anon, authenticated;
grant select on public.horario_opciones, public.horario_empresa, public.horario_tipo_persona, public.horario_revisiones to authenticated;

-- El permiso nuevo en el catálogo de la base (mismas listas que el frontend).
do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.posiciones_funciones_catalogo'::regproc);
  if position('N:horarios.flexibles' in d) = 0 then
    if position('(''N:horarios.gestionar'',''Horarios y pausas''),' in d) = 0 then
      raise exception 'posiciones_funciones_catalogo cambió: no se encuentra la fila de horarios';
    end if;
    execute replace(d, '(''N:horarios.gestionar'',''Horarios y pausas''),',
                       '(''N:horarios.gestionar'',''Horarios y pausas''),' || chr(10) || '(''N:horarios.flexibles'',''Horarios y pausas''),');
  end if;
  d := pg_get_functiondef('public.posicion_clave_valida'::regproc);
  if position('N:horarios.flexibles' in d) = 0 then
    if position('''N:horarios.gestionar'',' in d) = 0 then
      raise exception 'posicion_clave_valida cambió: no se encuentra N:horarios.gestionar';
    end if;
    execute replace(d, '''N:horarios.gestionar'',', '''N:horarios.gestionar'',''N:horarios.flexibles'',');
  end if;
end
$mig$;

-- Decidir sobre el pago de otros es un poder de mando (solo lo da quien lo tiene).
create or replace function public.posicion_clave_es_mando(_clave text)
returns boolean language sql immutable as $$
  select _clave like 'Administración|%'
      or _clave like 'N:usr.%'
      or _clave like 'N:pos.%'
      or _clave like 'HR|%'
      or _clave like 'Finanzas|%'
      or _clave like 'Panel de control|%'
      or _clave in ('N:argos.ajustes', 'N:argos.casos.juzgar', 'N:argos.casos.corregir', 'N:argos.casos.jefe',
                    'N:argos.casos.reporte', 'N:argos.perdonar', 'N:camara_pantalla.decidir', 'N:empresa.configurar',
                    'N:horarios.flexibles', 'Chatters|Admin', 'Chatters|Borrar Historial')
$$;

-- ─── 3. Resolver: el tipo de horario de alguien ──────────────────────────────
-- Siempre devuelve una fila. origen: 'persona' (tiene tipo propio), 'posicion'
-- (sale de una Posición) o 'ninguno' (Fijo por no tener nada). Esta es la
-- configurada; la que se usa en todos lados es tipo_horario_de (la efectiva).
create or replace function public.tipo_horario_crudo(_uid uuid)
returns table (tipo text, horas_max_semana integer, horas_max_dia integer, origen text, posicion_id uuid, horas_muy_tarde integer)
language sql stable security definer set search_path = public as $$
  with pos as (
    select pb.id, coalesce(pb.tipo_horario, 'fijo') as tipo, pb.horas_max_semana, pb.horas_max_dia, pb.horas_muy_tarde
      from public.posiciones_borrador_personas bp
      join public.posiciones_borrador pb on pb.id = bp.posicion_id and pb.activa
     where bp.user_id = _uid
     order by case coalesce(pb.tipo_horario, 'fijo') when 'libre' then 0 when 'opciones' then 1 else 2 end, pb.orden, pb.id
     limit 1
  ), per as (
    select h.tipo, h.horas_max_semana, h.horas_max_dia, h.horas_muy_tarde from public.horario_tipo_persona h where h.user_id = _uid
  )
  select coalesce(per.tipo, pos.tipo, 'fijo'),
         case when per.horas_max_semana is not null then nullif(per.horas_max_semana, 0) else pos.horas_max_semana end,
         case when per.horas_max_dia is not null then nullif(per.horas_max_dia, 0) else pos.horas_max_dia end,
         case when per.tipo is not null then 'persona' when pos.id is not null then 'posicion' else 'ninguno' end,
         pos.id,
         case when per.horas_muy_tarde is not null then nullif(per.horas_muy_tarde, 0) else pos.horas_muy_tarde end
    from (select 1) uno
    left join pos on true
    left join per on true;
$$;
revoke all on function public.tipo_horario_crudo(uuid) from public, anon, authenticated;
grant execute on function public.tipo_horario_crudo(uuid) to service_role;

-- Los horarios para elegir de alguien: los suyos; si no tiene, los de su Posición
-- (la que manda; si esa no tiene lista, la primera de sus Posiciones que tenga).
create or replace function public.horario_opciones_de(_uid uuid)
returns table (id uuid, nombre text, entrada time, salida time, dias smallint[], origen text)
language sql stable security definer set search_path = public as $$
  with propias as (
    select o.id, o.nombre, o.entrada, o.salida, o.dias, o.orden from public.horario_opciones o where o.user_id = _uid
  ), puesto as (
    select o.posicion_id
      from public.horario_opciones o
      join public.posiciones_borrador_personas bp on bp.posicion_id = o.posicion_id and bp.user_id = _uid
      join public.posiciones_borrador pb on pb.id = o.posicion_id and pb.activa
     order by (o.posicion_id = (select t.posicion_id from public.tipo_horario_crudo(_uid) t)) desc nulls last, pb.orden, pb.id
     limit 1
  )
  select p.id, p.nombre, p.entrada, p.salida, p.dias, 'persona'::text from propias p
  union all
  select o.id, o.nombre, o.entrada, o.salida, o.dias, 'posicion'::text
    from public.horario_opciones o
   where o.posicion_id = (select x.posicion_id from puesto x)
     and not exists (select 1 from propias);
$$;
revoke all on function public.horario_opciones_de(uuid) from public, anon, authenticated;
grant execute on function public.horario_opciones_de(uuid) to service_role;

-- EL TIPO EFECTIVO (el que usan el reloj, el vigía, el pago y la app): «elige entre
-- varios» sin ningún horario cargado es Fijo, para que nadie quede a medias.
create or replace function public.tipo_horario_de(_uid uuid)
returns table (tipo text, horas_max_semana integer, horas_max_dia integer, origen text, posicion_id uuid, horas_muy_tarde integer)
language sql stable security definer set search_path = public as $$
  select case when c.tipo = 'opciones' and not exists (select 1 from public.horario_opciones_de(_uid)) then 'fijo' else c.tipo end,
         c.horas_max_semana, c.horas_max_dia, c.origen, c.posicion_id, c.horas_muy_tarde
    from public.tipo_horario_crudo(_uid) c;
$$;
revoke all on function public.tipo_horario_de(uuid) from public, anon, authenticated;
grant execute on function public.tipo_horario_de(uuid) to service_role;

-- Minutos antes para marcar entrada (empresa; 15 si no puso nada, como hoy).
create or replace function public.minutos_antes_de(_uid uuid)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce((select e.minutos_antes
                     from public.tenant_members m
                     join public.horario_empresa e on e.tenant_id = m.tenant_id
                    where m.user_id = _uid
                    limit 1), 15);
$$;
revoke all on function public.minutos_antes_de(uuid) from public, anon;
grant execute on function public.minutos_antes_de(uuid) to authenticated, service_role;

-- Las ventanas de sus horarios para elegir ese día (Bogotá; cruzan la medianoche
-- si la salida es antes que la entrada).
create or replace function public.horario_opciones_ventanas(_uid uuid, _dia date)
returns table (opcion_id uuid, nombre text, inicio timestamptz, fin timestamptz)
language sql stable security definer set search_path = public as $$
  select o.id, o.nombre,
         (_dia + o.entrada) at time zone 'America/Bogota',
         (_dia + o.salida + case when o.salida <= o.entrada then interval '1 day' else interval '0' end) at time zone 'America/Bogota'
    from public.horario_opciones_de(_uid) o
   where extract(dow from _dia)::smallint = any (o.dias);
$$;
revoke all on function public.horario_opciones_ventanas(uuid, date) from public, anon, authenticated;
grant execute on function public.horario_opciones_ventanas(uuid, date) to service_role;

-- Tolerancia para contar tarde: la del rol si la tiene (como hoy, la mayor), si no
-- la de la empresa (Ajustes → Empresa), si no 5.
create or replace function public.tolerancia_de(_uid uuid)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce(
    (select max(c.tolerancia_min)
       from public.user_roles ur
       join public.roles_config c on lower(c.name) = lower(ur.role) and c.is_active
      where ur.user_id = _uid and c.tolerancia_min is not null),
    (select e.tolerancia_min
       from public.tenant_members m
       join public.horario_empresa e on e.tenant_id = m.tenant_id
      where m.user_id = _uid
      limit 1),
    5);
$$;
revoke all on function public.tolerancia_de(uuid) from public, anon;
grant execute on function public.tolerancia_de(uuid) to authenticated, service_role;

-- EL HORARIO QUE CUENTA para una entrada a la hora _t (Alvaro, 28/11/2026): «el
-- que ya empezó». De los horarios de ese día, el de comienzo más tardío que sea
-- <= _t + minutos antes; un horario de AYER que todavía no termina también «ya
-- empezó». Si entró antes de todos, el primero del día (temprano, no tarde).
-- Ej. 8–16 y 16–24: 13:00 → el de 8 (5 h tarde); 15:45 → el de 16 (a tiempo).
-- dia = el día al que pertenece ese horario (el de su comienzo).
create or replace function public.horario_opcion_de_instante(_uid uuid, _t timestamptz)
returns table (dia date, inicio timestamptz, fin timestamptz, nombre text)
language sql stable security definer set search_path = public as $$
  with base as (
    select (_t at time zone 'America/Bogota')::date as d, public.minutos_antes_de(_uid) as antes
  ), cand as (
    select b.d as dia, w.inicio, w.fin, w.nombre, 0 as prio
      from base b cross join lateral public.horario_opciones_ventanas(_uid, b.d) w
     where w.inicio <= _t + make_interval(mins => b.antes)
    union all
    select b.d - 1, w.inicio, w.fin, w.nombre, 0
      from base b cross join lateral public.horario_opciones_ventanas(_uid, b.d - 1) w
     where w.fin > _t
    union all
    -- Justo antes de medianoche, para uno que empieza mañana a las 12:00 a. m.
    select b.d + 1, w.inicio, w.fin, w.nombre, 0
      from base b cross join lateral public.horario_opciones_ventanas(_uid, b.d + 1) w
     where w.inicio <= _t + make_interval(mins => b.antes)
  ), elegido as (
    select c.dia, c.inicio, c.fin, c.nombre from cand c order by c.prio, c.inicio desc limit 1
  )
  select e.dia, e.inicio, e.fin, e.nombre from elegido e
  union all
  -- Entró antes de todos: el primero del día.
  select b.d, w.inicio, w.fin, w.nombre
    from base b cross join lateral (
      select x.inicio, x.fin, x.nombre from public.horario_opciones_ventanas(_uid, b.d) x order by x.inicio limit 1) w
   where not exists (select 1 from elegido)
   limit 1;
$$;
revoke all on function public.horario_opcion_de_instante(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.horario_opcion_de_instante(uuid, timestamptz) to service_role;

-- ─── 4. El turno de un día ───────────────────────────────────────────────────
-- Fijo: COPIA EXACTA de turno_del_dia (20261114000000), para que dé lo mismo.
create or replace function public.turno_del_dia_fijo(_uid uuid, _dia date)
returns table(inicio timestamptz, fin timestamptz)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_ent time;
  v_sal time;
  v_ini timestamp;
  v_fin timestamp;
begin
  if _uid is null or _dia is null then return; end if;
  if exists (select 1 from public.horario_semanal hs where hs.user_id = _uid) then
    select hs.entrada, hs.salida into v_ent, v_sal
      from public.horario_semanal hs
     where hs.user_id = _uid and hs.dia = extract(dow from _dia)::smallint;
  else
    select h.entrada, h.salida into v_ent, v_sal from public.horario_de(_uid) h;
  end if;
  if v_ent is null or v_sal is null then return; end if;
  v_ini := _dia + v_ent;
  v_fin := _dia + v_sal;
  if v_fin <= v_ini then v_fin := v_fin + interval '1 day'; end if;
  inicio := v_ini at time zone 'America/Bogota';
  fin := v_fin at time zone 'America/Bogota';
  return next;
end;
$$;
revoke all on function public.turno_del_dia_fijo(uuid, date) from public, anon, authenticated;
grant execute on function public.turno_del_dia_fijo(uuid, date) to service_role;

-- Las marcas de un día de quien no es Fijo. «Elige entre varios»: la marca es del
-- día del horario que cuenta para ella (horario_opcion_de_instante); sin horario,
-- del día de (inicio + minutos antes). «Full flexible»: el día de su inicio.
-- El día al que pertenece una marca que empezó a la hora _inicio (_tipo: el efectivo).
create or replace function public.horario_dia_de_marca(_uid uuid, _inicio timestamptz, _tipo text)
returns date language sql stable security definer set search_path = public as $$
  select case when _tipo = 'opciones'
              then coalesce((select o.dia from public.horario_opcion_de_instante(_uid, _inicio) o),
                            ((_inicio + make_interval(mins => public.minutos_antes_de(_uid))) at time zone 'America/Bogota')::date)
              else (_inicio at time zone 'America/Bogota')::date end;
$$;
revoke all on function public.horario_dia_de_marca(uuid, timestamptz, text) from public, anon, authenticated;
grant execute on function public.horario_dia_de_marca(uuid, timestamptz, text) to service_role;

create or replace function public.horario_marcas_del_dia(_uid uuid, _dia date)
returns table (inicio timestamptz, fin timestamptz, abierta boolean, cierre text)
language sql stable security definer set search_path = public as $$
  with t as (select x.tipo from public.tipo_horario_de(_uid) x)
  select m.inicio, coalesce(m.fin, greatest(now(), m.inicio)), m.fin is null, m.cierre
    from public.turno_marcas m, t
   where m.user_id = _uid
     and m.inicio >= (_dia::timestamp at time zone 'America/Bogota') - interval '1 day'
     and m.inicio < (_dia::timestamp at time zone 'America/Bogota') + interval '2 days'
     and public.horario_dia_de_marca(_uid, m.inicio, t.tipo) = _dia
   order by m.inicio;
$$;
revoke all on function public.horario_marcas_del_dia(uuid, date) from public, anon, authenticated;
grant execute on function public.horario_marcas_del_dia(uuid, date) to service_role;

create or replace function public.turno_del_dia(_uid uuid, _dia date)
returns table(inicio timestamptz, fin timestamptz)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_tipo text;
  v_max_dia integer;
  v_primera timestamptz;
  v_ultima timestamptz;
  v_abierta timestamptz;
  v_ini timestamptz;
  v_fin timestamptz;
begin
  if _uid is null or _dia is null then return; end if;
  select t.tipo, t.horas_max_dia into v_tipo, v_max_dia from public.tipo_horario_de(_uid) t;
  -- Fijo (todos hoy; también «elige entre varios» sin horarios, por tipo_horario_de): como siempre.
  if coalesce(v_tipo, 'fijo') = 'fijo' then
    return query select x.inicio, x.fin from public.turno_del_dia_fijo(_uid, _dia) x;
    return;
  end if;

  select min(m.inicio), max(m.fin) filter (where not m.abierta), max(m.inicio) filter (where m.abierta)
    into v_primera, v_ultima, v_abierta
    from public.horario_marcas_del_dia(_uid, _dia) m;

  if v_tipo = 'libre' then
    -- Sin marca no hay turno: nunca tarde, nunca falta.
    if v_primera is null then return; end if;
    inicio := v_primera;
    fin := case when v_abierta is not null
                then greatest(coalesce(v_ultima, v_abierta), v_abierta + make_interval(hours => coalesce(v_max_dia, 16)))
                else v_ultima end;
    return next;
    return;
  end if;

  -- Elige entre varios: el horario que ya había empezado cuando marcó por primera
  -- vez ese día; sin marca, el que termina más tarde (la falta se juzga al acabar todos).
  if v_primera is not null then
    select o.inicio, o.fin into v_ini, v_fin from public.horario_opcion_de_instante(_uid, v_primera) o;
  else
    select w.inicio, w.fin into v_ini, v_fin
      from public.horario_opciones_ventanas(_uid, _dia) w
     order by w.fin desc, w.inicio
     limit 1;
  end if;
  if v_ini is null then return; end if;
  inicio := v_ini;
  fin := v_fin;
  return next;
end;
$$;
revoke all on function public.turno_del_dia(uuid, date) from public, anon, authenticated;
grant execute on function public.turno_del_dia(uuid, date) to service_role;

-- El horario de «elige entre varios» que le toca AHORA (para la tarjeta del menú):
-- el que está pasando o el próximo (hoy o mañana).
create or replace function public.opcion_que_toca(_uid uuid, _ahora timestamptz default now())
returns table (inicio timestamptz, fin timestamptz, nombre text)
language sql stable security definer set search_path = public as $$
  select w.inicio, w.fin, w.nombre
    from unnest(array[-1, 0, 1]) as d(n)
    cross join lateral public.horario_opciones_ventanas(_uid, (_ahora at time zone 'America/Bogota')::date + d.n) w
   where w.fin > _ahora
   order by w.inicio
   limit 1;
$$;
revoke all on function public.opcion_que_toca(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.opcion_que_toca(uuid, timestamptz) to service_role;

-- ─── 5. Marcar entrada: minutos antes de la empresa; no-Fijo nunca se bloquea ──
-- Copia de 20261123231941 cambiando solo los 15 minutos fijos y el bloqueo por hora.
CREATE OR REPLACE FUNCTION public.turno_entrar()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_t record;
  v_antes integer;
begin
  if v_uid is null then raise exception 'sin sesión' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('jornada:'||v_uid::text,0));
  if not coalesce((select c.registra_horas from public.jornada_config_de(v_uid) c),false) then
    raise exception 'El registro de horas no está habilitado para tu posición' using errcode='42501';
  end if;
  if exists (select 1 from public.turno_marcas m where m.user_id = v_uid and m.fin is null) then return; end if;
  if not public.es_admin_o_dueno(v_uid) and not exists (select 1 from public.turno_terminos tt where tt.user_id = v_uid and tt.version >= public.turno_terminos_version()) then
    raise exception 'turno_entrar: primero acepta las reglas de monitoreo' using errcode = 'P0001';
  end if;
  -- Elige entre varios y Full flexible marcan a cualquier hora (28/11/2026).
  if coalesce((select t.tipo from public.tipo_horario_de(v_uid) t), 'fijo') = 'fijo' then
    v_antes := public.minutos_antes_de(v_uid);
    select x.inicio, x.fin into v_t from public.turno_que_toca(v_uid, now()) x;
    if v_t.inicio is not null and now() < v_t.inicio - make_interval(mins => v_antes) then
      raise exception 'turno_entrar: todavía no es tu hora (desde las %)', to_char((v_t.inicio - make_interval(mins => v_antes)) at time zone 'America/Bogota', 'HH12:MI AM')
        using errcode = 'P0001';
    end if;
  end if;
  insert into public.turno_marcas (user_id, inicio) values (v_uid, now());
end;
$function$;
revoke all on function public.turno_entrar() from public, anon;
grant execute on function public.turno_entrar() to authenticated;

-- mi_turno: copia de 20261123221616 con los minutos de la empresa; a quien no es
-- Fijo siempre le deja marcar, y a «elige entre varios» le muestra el horario que
-- está pasando o el próximo.
CREATE OR REPLACE FUNCTION public.mi_turno()
 RETURNS TABLE(aplica boolean, obligatorio boolean, obligatorio_desde timestamp with time zone, abierta boolean, marca_inicio timestamp with time zone, sigue_hasta timestamp with time zone, turno_inicio timestamp with time zone, turno_fin timestamp with time zone, puede_desde timestamp with time zone, puede boolean, horario_confirmado boolean, terminos_ok boolean, en_pausa boolean, pausa_desde timestamp with time zone, pausa_kind text, pausa_usada_seg integer, cupo_seg integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_t record;
  v_m record;
  v_b record;
  v_tipo text;
  v_antes integer;
begin
  if v_uid is null then raise exception 'sin sesión' using errcode = '42501'; end if;
  v_tipo := coalesce((select t.tipo from public.tipo_horario_de(v_uid) t), 'fijo');
  v_antes := public.minutos_antes_de(v_uid);
  if v_tipo = 'opciones' then
    select x.inicio, x.fin into v_t from public.opcion_que_toca(v_uid, now()) x;
  else
    select x.inicio, x.fin into v_t from public.turno_que_toca(v_uid, now()) x;
  end if;
  select m.inicio, m.sigue_hasta into v_m from public.turno_marcas m where m.user_id = v_uid and m.fin is null;
  select b.started_at,b.kind into v_b from (
    select p.inicio started_at,p.kind from public.turno_pausas p where p.user_id=v_uid and p.fin is null
    union all select b.started_at,b.kind from public.cowork_breaks b
      where b.user_id=v_uid and b.ended_at is null and b.started_at>now()-interval '12 hours'
  ) b order by b.started_at desc limit 1;

  aplica := (select c.registra_horas from public.jornada_config_de(v_uid) c) or v_m.inicio is not null;
  obligatorio := public.turno_obligatorio();
  obligatorio_desde := (select c.turno_obligatorio_desde from public.monitor_config c where c.id = 1);
  abierta := v_m.inicio is not null;
  marca_inicio := v_m.inicio;
  sigue_hasta := v_m.sigue_hasta;
  turno_inicio := v_t.inicio;
  turno_fin := v_t.fin;
  puede_desde := v_t.inicio - make_interval(mins => v_antes);
  puede := v_tipo <> 'fijo' or v_t.inicio is null or (now() >= v_t.inicio - make_interval(mins => v_antes) and now() < v_t.fin);
  horario_confirmado := exists (select 1 from public.horario_confirmado hc where hc.user_id = v_uid);
  terminos_ok := exists (select 1 from public.turno_terminos tt where tt.user_id = v_uid and tt.version >= public.turno_terminos_version());
  en_pausa := v_b.started_at is not null;
  pausa_desde := v_b.started_at;
  pausa_kind := v_b.kind;
  pausa_usada_seg := coalesce((
    select sum(extract(epoch from (coalesce(b.ended_at, now()) - greatest(b.started_at, v_t.inicio))))::int
      from public.cowork_breaks b
     where b.user_id = v_uid and v_t.inicio is not null
       and coalesce(b.ended_at, now()) > v_t.inicio and b.started_at < v_t.fin), 0);
  pausa_usada_seg := pausa_usada_seg + coalesce((select sum(extract(epoch from coalesce(p.fin,now())-p.inicio))::int
    from public.turno_pausas p join public.turno_marcas m on m.id=p.marca_id where m.user_id=v_uid and m.fin is null),0);
  cupo_seg := (select (case when c.registra_comida then coalesce(p.comida_min,0) else 0 end
    + case when c.registra_bano then coalesce(p.bano_min,0) else 0 end)*60
    from public.jornada_config_de(v_uid) c left join lateral public.argos_pausas_de(v_uid) p on true);
  return next;
end;
$function$;
revoke all on function public.mi_turno() from public, anon;
grant execute on function public.mi_turno() to authenticated;

-- ─── 6. El vigía de las marcas ───────────────────────────────────────────────
-- Copia de 20261119080000. Cambia: (a) los 15 min son los de la empresa; (b) el
-- aviso «empieza en 5 min» solo a Fijo; (c) la salida olvidada de quien no es Fijo
-- se mira contra el horario de ESA marca; (d) el tope diario cierra el turno solo.
create or replace function public.vigilar_marcas()
returns integer language plpgsql security definer set search_path to 'public' as $function$
declare
  r record;
  v_ahora timestamptz := now();
  v_n int := 0;
begin
  if not public.turno_obligatorio() and v_ahora < coalesce((select c.turno_obligatorio_desde from public.monitor_config c where c.id = 1), 'infinity'::timestamptz) - interval '10 minutes' then
    return 0;
  end if;

  -- 5 min antes (solo Fijo: los demás no tienen una hora de entrada)
  for r in
    select p.id as uid, t.inicio
      from public.profiles p
      cross join lateral public.turno_que_toca(p.id, v_ahora) t
     where p.deleted_at is null
       and not public.es_admin_o_dueno(p.id)
       and not coalesce((select h.exento from public.horario_de(p.id) h), false)
       and t.inicio > v_ahora and t.inicio <= v_ahora + interval '5 minutes'
       and not exists (select 1 from public.turno_marcas m where m.user_id = p.id and m.fin is null)
       and not exists (select 1 from public.turno_avisos a where a.user_id = p.id and a.turno_inicio = t.inicio and a.tipo = 'empieza')
       and coalesce((select th.tipo from public.tipo_horario_de(p.id) th), 'fijo') = 'fijo'
  loop
    insert into public.turno_avisos (user_id, turno_inicio, tipo) values (r.uid, r.inicio, 'empieza') on conflict do nothing;
    insert into public.notifications
      (user_id, type, title, message, reference_type, module_origin, priority, status, visibility_scope, deep_link_url)
    values (r.uid, 'turno_empieza', 'Tu turno empieza en 5 minutos',
            format('Entras a las %s. Marca entrada en el menú de Maven.', to_char(r.inicio at time zone 'America/Bogota', 'HH12:MI AM')),
            'turno', 'Cowork', 'high', 'new', 'personal', '/');
    v_n := v_n + 1;
  end loop;

  -- Salida olvidada (Fijo: igual que siempre, con los minutos de la empresa)
  for r in
    select m.id, m.user_id, t.fin
      from public.turno_marcas m
      cross join lateral (
        select x.fin from public.turno_del_dia(m.user_id, (m.inicio at time zone 'America/Bogota')::date) x
        union all
        select x.fin from public.turno_del_dia(m.user_id, (m.inicio at time zone 'America/Bogota')::date - 1) x
      ) t
     where m.fin is null
       and coalesce((select th.tipo from public.tipo_horario_de(m.user_id) th), 'fijo') = 'fijo'
       and t.fin > m.inicio - make_interval(mins => public.minutos_antes_de(m.user_id))
       and v_ahora >= t.fin + interval '35 minutes'
       and (m.sigue_hasta is null or m.sigue_hasta < v_ahora)
  loop
    update public.turno_marcas set fin = v_ahora, cierre = 'olvido' where id = r.id and fin is null;
    update public.cowork_breaks set ended_at = v_ahora
     where user_id = r.user_id and ended_at is null;
    v_n := v_n + 1;
  end loop;

  -- Salida olvidada de «elige entre varios»: contra el horario que cuenta para ESA
  -- marca (así un 2.º horario del mismo día no se cierra al acabar el 1.º).
  for r in
    select m.id, m.user_id
      from public.turno_marcas m
      cross join lateral public.tipo_horario_de(m.user_id) th
      cross join lateral public.horario_opcion_de_instante(m.user_id, m.inicio) t
     where m.fin is null
       and th.tipo = 'opciones'
       and v_ahora >= t.fin + interval '35 minutes'
       and (m.sigue_hasta is null or m.sigue_hasta < v_ahora)
  loop
    update public.turno_marcas set fin = v_ahora, cierre = 'olvido' where id = r.id and fin is null;
    update public.cowork_breaks set ended_at = v_ahora
     where user_id = r.user_id and ended_at is null;
    v_n := v_n + 1;
  end loop;

  -- Tope diario (quien no es Fijo): al llegar a sus horas del día se cierra solo.
  for r in
    select m.id, m.user_id
      from public.turno_marcas m
      cross join lateral public.tipo_horario_de(m.user_id) th
     where m.fin is null
       and th.tipo <> 'fijo'
       and th.horas_max_dia is not null
       and (select coalesce(sum(extract(epoch from (x.fin - x.inicio))), 0)
              from public.horario_marcas_del_dia(m.user_id, public.horario_dia_de_marca(m.user_id, m.inicio, th.tipo)) x)
           >= th.horas_max_dia * 3600
  loop
    update public.turno_marcas set fin = v_ahora, cierre = 'olvido' where id = r.id and fin is null;
    update public.cowork_breaks set ended_at = v_ahora
     where user_id = r.user_id and ended_at is null;
    v_n := v_n + 1;
  end loop;

  -- Sin horario no hay hora de salida: a las 16 h abierta se cierra sola.
  update public.turno_marcas set fin = v_ahora, cierre = 'olvido'
   where fin is null and inicio < v_ahora - interval '16 hours';
  return v_n;
end;
$function$;
revoke all on function public.vigilar_marcas() from public, anon, authenticated;

-- Comida en Full flexible: solo el cupo de minutos (no la hora obligatoria).
-- Copia de 20261127070000 con un caso más al principio.
create or replace function public.comida_fuera_de_hora(_uid uuid, _dia date)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  with c as (select * from public.comida_de(_uid)),
       salida as (
         select min(b.started_at) as t
           from public.cowork_breaks b
          where b.user_id = _uid and b.kind in ('almuerzo', 'break')
            and (b.started_at at time zone 'America/Bogota')::date = _dia)
  select case
           when (select th.tipo from public.tipo_horario_de(_uid) th) = 'libre' then null
           when c.hora is null or s.t is null then null
           when not c.obligatoria then 0
           else greatest(0, abs(extract(epoch from ((s.t at time zone 'America/Bogota')::time - c.hora)) / 60)::int - c.margen_min)
         end
    from c, salida s;
$$;
revoke all on function public.comida_fuera_de_hora(uuid, date) from public, anon, authenticated;

-- ─── 7. Los días raros ───────────────────────────────────────────────────────
-- Minutos de marca de un día que entran al pago base (dentro de su turno del día).
create or replace function public.horario_minutos_del_dia(_uid uuid, _dia date)
returns table (total_min integer, dentro_min integer, fuera_min integer, segundo boolean, primera timestamptz, ultima timestamptz,
               turno_inicio timestamptz, olvido boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_ini timestamptz;
  v_fin timestamptz;
  v_antes integer := public.minutos_antes_de(_uid);
  v_tot numeric := 0;
  v_den numeric := 0;
  v_temp numeric := 0;
begin
  select x.inicio, x.fin into v_ini, v_fin from public.turno_del_dia(_uid, _dia) x;
  -- dentro = lo que paga el pago (desde el comienzo de su horario hasta su fin);
  -- los minutos antes permitidos no se pagan pero tampoco son «fuera de horario».
  select coalesce(sum(extract(epoch from (m.fin - m.inicio))), 0),
         coalesce(sum(greatest(0, extract(epoch from (least(m.fin, v_fin) - greatest(m.inicio, v_ini))))) filter (where v_ini is not null), 0),
         coalesce(sum(greatest(0, extract(epoch from (least(m.fin, v_ini) - greatest(m.inicio, v_ini - make_interval(mins => v_antes)))))) filter (where v_ini is not null), 0),
         min(m.inicio), max(m.fin)
         , coalesce(bool_or(m.cierre = 'olvido'), false)
    into v_tot, v_den, v_temp, primera, ultima, olvido
    from public.horario_marcas_del_dia(_uid, _dia) m;
  turno_inicio := v_ini;
  total_min := round(v_tot / 60)::int;
  dentro_min := round(v_den / 60)::int;
  fuera_min := greatest(0, total_min - dentro_min - round(v_temp / 60)::int);
  -- ¿Lo de fuera cae en otro de sus horarios de ese día? Entonces es un 2.º horario.
  segundo := fuera_min > 0 and exists (
    select 1 from public.horario_opciones_ventanas(_uid, _dia) w
      join public.horario_marcas_del_dia(_uid, _dia) m on m.inicio < w.fin and m.fin > w.inicio
     where v_ini is null or w.inicio <> v_ini);
  return next;
end $$;
revoke all on function public.horario_minutos_del_dia(uuid, date) from public, anon, authenticated;
grant execute on function public.horario_minutos_del_dia(uuid, date) to service_role;

-- Los días raros que mueven horas (sin el de pantalla, que llama al pago), de un
-- RANGO de días: la semana (lunes a domingo) se calcula UNA vez por persona y no
-- día por día. Solo quien no es Fijo. Para el pago y para la bandeja.
create or replace function public.horario_raros_horas_rango(_uid uuid, _desde date, _hasta date)
returns table (dia date, tipo text, minutos integer, primera timestamptz, ultima timestamptz, total_min integer, turno_inicio timestamptz)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_tipo text;
  v_sem integer;
  v_max_dia integer;
  v_muy integer;
  v_tol integer;
  v_pag integer;
  v_cum integer := 0;
  v_cum_antes integer := 0;
  d date;
  x record;
begin
  if _uid is null or _desde is null or _hasta is null or _hasta < _desde then return; end if;
  select t.tipo, t.horas_max_semana, t.horas_max_dia, t.horas_muy_tarde into v_tipo, v_sem, v_max_dia, v_muy from public.tipo_horario_de(_uid) t;
  if coalesce(v_tipo, 'fijo') = 'fijo' then return; end if;
  v_tol := public.tolerancia_de(_uid);
  -- Desde el lunes de la semana del primer día (para el máximo semanal).
  d := case when v_sem is not null then _desde - ((extract(isodow from _desde)::int) - 1) else _desde end;
  while d <= _hasta loop
    if extract(isodow from d)::int = 1 then v_cum := 0; end if;
    select * into x from public.horario_minutos_del_dia(_uid, d);
    v_pag := case when v_tipo = 'libre' then coalesce(x.total_min, 0) else coalesce(x.dentro_min, 0) end;
    v_cum_antes := v_cum;
    v_cum := v_cum + least(v_pag, coalesce(v_max_dia * 60, 2147483647));
    if d >= _desde and coalesce(x.total_min, 0) > 0 then
      dia := d; primera := x.primera; ultima := x.ultima; total_min := x.total_min; turno_inicio := x.turno_inicio;
      -- Horas fuera de sus horarios (solo «elige entre varios»; 5 min de cortesía).
      if v_tipo = 'opciones' and x.fuera_min > 5 then
        tipo := case when x.segundo then 'segundo_horario' else 'fuera_de_horario' end;
        minutos := x.fuera_min;
        return next;
      end if;
      -- MUY tarde contra el horario que contó (Alvaro, 28/11/2026): la tardanza común
      -- la cuenta Shift con su tolerancia; a la bandeja solo va si pasó de las horas
      -- «muy tarde» de su Posición o suyas (sin número: nunca va a la bandeja).
      if v_tipo = 'opciones' and v_muy is not null and x.turno_inicio is not null
         and x.primera > x.turno_inicio + make_interval(mins => v_tol)
         and x.primera > x.turno_inicio + make_interval(hours => v_muy) then
        tipo := 'tarde';
        minutos := round(extract(epoch from (x.primera - x.turno_inicio)) / 60)::int;
        return next;
      end if;
      -- Tope diario: lo que pasa de sus horas del día.
      if v_max_dia is not null and v_pag > v_max_dia * 60 then
        tipo := 'max_dia';
        minutos := v_pag - v_max_dia * 60;
        return next;
      end if;
      -- Máximo semanal: lo que este día suma por encima del máximo.
      if v_sem is not null and v_cum > v_sem * 60 and v_cum - greatest(v_cum_antes, v_sem * 60) > 0 then
        tipo := 'max_semana';
        minutos := v_cum - greatest(v_cum_antes, v_sem * 60);
        return next;
      end if;
      -- Cierre por olvido (o por su tope diario).
      if x.olvido then
        tipo := 'olvido';
        minutos := 0;
        return next;
      end if;
    end if;
    d := d + 1;
  end loop;
end $$;
revoke all on function public.horario_raros_horas_rango(uuid, date, date) from public, anon, authenticated;
grant execute on function public.horario_raros_horas_rango(uuid, date, date) to service_role;

create or replace function public.horario_raros_horas(_uid uuid, _dia date)
returns table (tipo text, minutos integer)
language sql stable security definer set search_path = public as $$
  select h.tipo, h.minutos from public.horario_raros_horas_rango(_uid, _dia, _dia) h;
$$;
revoke all on function public.horario_raros_horas(uuid, date) from public, anon, authenticated;
grant execute on function public.horario_raros_horas(uuid, date) to service_role;

-- Todos los días raros de un rango, con la decisión que tengan. «pendiente» también
-- cuando el día creció más de 5 min después de decidir (se vuelve a mirar).
-- Sin pantalla: lo que pasó de su gracia, desde 15 min (sale de la cuenta del pago;
-- quien llama pone maven.horario_sin_ajuste para no volver a calcular el ajuste).
create or replace function public.horario_raros_rango(_uid uuid, _desde date, _hasta date)
returns table (dia date, tipo text, minutos integer, estado text, minutos_decididos integer, motivo text, decidido_por uuid,
               decidido_at timestamptz, primera timestamptz, ultima timestamptz, total_min integer, turno_inicio timestamptz)
language sql stable security definer set search_path = public as $$
  with calc as (
    select h.dia, h.tipo, h.minutos, h.primera, h.ultima, h.total_min, h.turno_inicio
      from public.horario_raros_horas_rango(_uid, _desde, _hasta) h
    union all
    select d.d::date, 'sin_pantalla', (g.sin_pantalla_seg + g.sin_camara_seg) / 60 - g.gracia_pantalla_min,
           null::timestamptz, null::timestamptz, null::integer, g.inicio
      from generate_series(_desde, _hasta, interval '1 day') as d(d)
      cross join lateral public.argos_gracia_calculo(_uid, d.d::date) g
     where coalesce((select th.tipo from public.tipo_horario_de(_uid) th), 'fijo') <> 'fijo'
       and (g.sin_pantalla_seg + g.sin_camara_seg) / 60 - g.gracia_pantalla_min >= 15
  )
  select c.dia, c.tipo, c.minutos,
         case when r.id is null or r.estado = 'pendiente' then 'pendiente'
              when c.minutos > r.minutos + 5 then 'pendiente'
              else r.estado end,
         r.minutos, r.motivo, r.decidido_por, r.decidido_at, c.primera, c.ultima, c.total_min, c.turno_inicio
    from calc c
    left join public.horario_revisiones r on r.user_id = _uid and r.dia = c.dia and r.tipo = c.tipo;
$$;
revoke all on function public.horario_raros_rango(uuid, date, date) from public, anon, authenticated;
grant execute on function public.horario_raros_rango(uuid, date, date) to service_role;

-- Lo que el pago le ajusta a quien no es Fijo ese día, en segundos (0 a Fijo):
--   · horas de más (máximos): se restan, salvo lo aprobado (Bien o Tarde);
--   · horas fuera de su horario o 2.º horario: se suman solo lo aprobado.
create or replace function public.horario_ajuste_pago_seg(_uid uuid, _dia date)
returns integer language sql stable security definer set search_path = public as $$
  -- La bandeja solo usa el pago para el tiempo sin pantalla: no recalcula esto.
  select coalesce(sum(
           case
             when h.tipo in ('max_dia', 'max_semana') then
               -(h.minutos - case when r.estado in ('bien', 'tarde') then least(h.minutos, r.minutos) else 0 end)
             when h.tipo in ('fuera_de_horario', 'segundo_horario') then
               case when r.estado in ('bien', 'tarde') then least(h.minutos, r.minutos) else 0 end
             else 0
           end), 0)::int * 60
    from public.horario_raros_horas(_uid, _dia) h
    left join public.horario_revisiones r on r.user_id = _uid and r.dia = _dia and r.tipo = h.tipo
   where coalesce(current_setting('maven.horario_sin_ajuste', true), '') <> 'on';
$$;
revoke all on function public.horario_ajuste_pago_seg(uuid, date) from public, anon, authenticated;
grant execute on function public.horario_ajuste_pago_seg(uuid, date) to service_role;

-- ─── 8. El pago ──────────────────────────────────────────────────────────────
-- Se parchea por texto (como 20261127050220): si un trozo no coincide, la
-- migración se detiene sin tocar nada. A Fijo el ajuste es 0: paga lo mismo.
do $mig$
declare
  d text := pg_get_functiondef('public.argos_gracia_calculo'::regproc);
  antes text;
begin
  if position('v_ajuste' in d) > 0 then return; end if;
  antes := d;
  d := replace(d, '  v_inact numeric := 0;' || chr(10),
                  '  v_inact numeric := 0;' || chr(10) || '  v_ajuste integer := 0;' || chr(10));
  if d = antes then raise exception 'argos_gracia_calculo cambió: no se encuentra v_inact, no se aplica nada'; end if;
  antes := d;
  d := replace(d, '  a_pagar_seg := round(v_trab + v_usado_p + v_usado_c + v_pausa_pag)::int;',
                  '  a_pagar_seg := round(v_trab + v_usado_p + v_usado_c + v_pausa_pag)::int;' || chr(10) ||
                  '  -- Tipos de horario (28/11/2026): horas por aprobar o aprobadas de quien no es Fijo.' || chr(10) ||
                  '  v_ajuste := public.horario_ajuste_pago_seg(_uid, _turno);' || chr(10) ||
                  '  if v_ajuste <> 0 then a_pagar_seg := greatest(0, a_pagar_seg + v_ajuste); end if;');
  if d = antes then raise exception 'argos_gracia_calculo cambió: no se encuentra a_pagar_seg, no se aplica nada'; end if;
  execute d;
end
$mig$;

-- ─── 9. Leer y guardar desde la app ──────────────────────────────────────────
-- Validar una lista de horarios: [{nombre, entrada 'HH:MM', salida, dias [0-6]}].
create or replace function public.horario_opciones_validas(_opciones jsonb)
returns boolean language sql immutable set search_path = public as $$
  select _opciones is null or (
    jsonb_typeof(_opciones) = 'array' and jsonb_array_length(_opciones) <= 10
    and not exists (
      select 1 from jsonb_array_elements(_opciones) o
       where jsonb_typeof(o) <> 'object'
          or length(btrim(coalesce(o->>'nombre', ''))) not between 1 and 40
          or coalesce(o->>'entrada', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
          or coalesce(o->>'salida', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
          or o->>'entrada' = o->>'salida'
          or jsonb_typeof(o->'dias') is distinct from 'array'
          or jsonb_array_length(o->'dias') not between 1 and 7
          or exists (select 1 from jsonb_array_elements_text(o->'dias') d where d !~ '^[0-6]$')));
$$;

create or replace function public.horario_opciones_json(_posicion uuid, _uid uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', o.id, 'nombre', o.nombre,
           'entrada', to_char(o.entrada, 'HH24:MI'), 'salida', to_char(o.salida, 'HH24:MI'),
           'dias', to_jsonb(o.dias)) order by o.orden, o.entrada), '[]'::jsonb)
    from public.horario_opciones o
   where (_posicion is not null and o.posicion_id = _posicion) or (_uid is not null and o.user_id = _uid);
$$;
revoke all on function public.horario_opciones_json(uuid, uuid) from public, anon, authenticated;

create or replace function public.horario_opciones_reemplazar(_tenant uuid, _posicion uuid, _uid uuid, _opciones jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.horario_opciones_validas(_opciones) then
    raise exception 'Revisa los horarios: cada uno necesita nombre, hora de entrada y de salida entre 00:00 y 23:59 (medianoche = 00:00), distintas, y al menos un día' using errcode = '22023';
  end if;
  delete from public.horario_opciones where (_posicion is not null and posicion_id = _posicion) or (_uid is not null and user_id = _uid);
  if _opciones is null then return; end if;
  insert into public.horario_opciones (tenant_id, posicion_id, user_id, nombre, entrada, salida, dias, orden)
  select _tenant, _posicion, _uid, btrim(o.v->>'nombre'), (o.v->>'entrada')::time, (o.v->>'salida')::time,
         (select array_agg(distinct d::smallint order by d::smallint) from jsonb_array_elements_text(o.v->'dias') d),
         o.n::int
    from jsonb_array_elements(_opciones) with ordinality as o(v, n);
end $$;
revoke all on function public.horario_opciones_reemplazar(uuid, uuid, uuid, jsonb) from public, anon, authenticated;

-- Posición: leer y guardar (quien ya puede cambiarle el turno al puesto).
create or replace function public.posicion_horario_de(_posicion uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'tipo', coalesce(pb.tipo_horario, 'fijo'),
    'horas_max_semana', pb.horas_max_semana,
    'horas_max_dia', pb.horas_max_dia,
    'horas_muy_tarde', pb.horas_muy_tarde,
    'opciones', public.horario_opciones_json(pb.id, null),
    'puede', public.puede_cambiar_turno_puesto(pb.id))
    from public.posiciones_borrador pb
   where pb.id = _posicion and pb.tenant_id = public.current_tenant_id();
$$;
revoke all on function public.posicion_horario_de(uuid) from public, anon;
grant execute on function public.posicion_horario_de(uuid) to authenticated;

create or replace function public.posicion_horario_guardar(_posicion uuid, _tipo text, _max_semana integer, _max_dia integer, _muy_tarde integer, _opciones jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_tenant uuid;
begin
  if not public.puede_cambiar_turno_puesto(_posicion) then
    raise exception 'No puedes cambiar el horario de este puesto' using errcode = '42501';
  end if;
  select pb.tenant_id into v_tenant from public.posiciones_borrador pb where pb.id = _posicion;
  -- Solo puestos de la empresa en la que está quien guarda.
  if v_tenant is null or v_tenant is distinct from public.current_tenant_id() then
    raise exception 'Puesto no encontrado' using errcode = 'P0002';
  end if;
  if _tipo is not null and _tipo not in ('fijo', 'opciones', 'libre') then
    raise exception 'Tipo de horario inválido' using errcode = '22023';
  end if;
  if (_max_semana is not null and _max_semana not between 1 and 168) or (_max_dia is not null and _max_dia not between 1 and 24)
     or (_muy_tarde is not null and _muy_tarde not between 1 and 24) then
    raise exception 'Horas fuera de rango (semana 1–168, día y muy tarde 1–24)' using errcode = '22023';
  end if;
  perform set_config('maven.posiciones_aplicando', 'on', true);
  update public.posiciones_borrador
     set tipo_horario = nullif(_tipo, 'fijo'), horas_max_semana = _max_semana, horas_max_dia = _max_dia,
         horas_muy_tarde = _muy_tarde, updated_at = now()
   where id = _posicion;
  perform set_config('maven.posiciones_aplicando', '', true);
  perform public.horario_opciones_reemplazar(v_tenant, _posicion, null, coalesce(_opciones, '[]'::jsonb));
end $$;
revoke all on function public.posicion_horario_guardar(uuid, text, integer, integer, integer, jsonb) from public, anon;
grant execute on function public.posicion_horario_guardar(uuid, text, integer, integer, integer, jsonb) to authenticated;

-- Persona: guardar su tipo propio (null en todo = como su Posición). _opciones
-- null = usar los horarios de su Posición; una lista = los suyos.
create or replace function public.persona_horario_guardar(_uid uuid, _tipo text, _max_semana integer, _max_dia integer, _muy_tarde integer, _opciones jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.puede_editar_horario(_uid)
     or not exists (select 1 from public.tenant_members m where m.user_id = _uid and m.tenant_id = public.current_tenant_id()) then
    raise exception 'No puedes cambiar el horario de esta persona' using errcode = '42501';
  end if;
  if _tipo is not null and _tipo not in ('fijo', 'opciones', 'libre') then
    raise exception 'Tipo de horario inválido' using errcode = '22023';
  end if;
  if (_max_semana is not null and _max_semana not between 0 and 168) or (_max_dia is not null and _max_dia not between 0 and 24)
     or (_muy_tarde is not null and _muy_tarde not between 0 and 24) then
    raise exception 'Horas fuera de rango (semana 0–168, día y muy tarde 0–24)' using errcode = '22023';
  end if;
  if _tipo is null and _max_semana is null and _max_dia is null and _muy_tarde is null then
    delete from public.horario_tipo_persona where user_id = _uid;
  else
    insert into public.horario_tipo_persona (user_id, tipo, horas_max_semana, horas_max_dia, horas_muy_tarde, updated_at, updated_by)
    values (_uid, _tipo, _max_semana, _max_dia, _muy_tarde, now(), (select auth.uid()))
    on conflict (user_id) do update set tipo = excluded.tipo, horas_max_semana = excluded.horas_max_semana,
      horas_max_dia = excluded.horas_max_dia, horas_muy_tarde = excluded.horas_muy_tarde, updated_at = now(), updated_by = excluded.updated_by;
  end if;
  perform public.horario_opciones_reemplazar(public.current_tenant_id(), null, _uid, _opciones);
end $$;
revoke all on function public.persona_horario_guardar(uuid, text, integer, integer, integer, jsonb) from public, anon;
grant execute on function public.persona_horario_guardar(uuid, text, integer, integer, integer, jsonb) to authenticated;

-- El tipo de horario de varias personas (Shift, Horarios del equipo, la ficha).
-- Solo de quien se puede vigilar, editar o revisar (o uno mismo).
create or replace function public.tipos_de_horario_de(_ids uuid[])
returns table (user_id uuid, tipo text, horas_max_semana integer, horas_max_dia integer, origen text,
               opciones jsonb, tipo_propio text, max_semana_propio integer, max_dia_propio integer, opciones_propias boolean,
               horas_muy_tarde integer, muy_tarde_propio integer, tolerancia_min integer, minutos_antes integer, tipo_posicion text)
language sql stable security definer set search_path = public as $$
  select u.id, t.tipo, t.horas_max_semana, t.horas_max_dia, t.origen,
         coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'nombre', o.nombre,
                     'entrada', to_char(o.entrada, 'HH24:MI'), 'salida', to_char(o.salida, 'HH24:MI'),
                     'dias', to_jsonb(o.dias)) order by o.entrada)
                     from public.horario_opciones_de(u.id) o), '[]'::jsonb),
         hp.tipo, hp.horas_max_semana, hp.horas_max_dia,
         exists (select 1 from public.horario_opciones o where o.user_id = u.id),
         t.horas_muy_tarde, hp.horas_muy_tarde, public.tolerancia_de(u.id), public.minutos_antes_de(u.id),
         coalesce((select pb.tipo_horario from public.posiciones_borrador pb where pb.id = t.posicion_id), 'fijo')
    from unnest(_ids) as u(id)
    cross join lateral public.tipo_horario_de(u.id) t
    left join public.horario_tipo_persona hp on hp.user_id = u.id
   where u.id = (select auth.uid()) or public.puede_vigilar(u.id) or public.puede_editar_horario(u.id) or public.puede_revisar_flexible(u.id);
$$;
revoke all on function public.tipos_de_horario_de(uuid[]) from public, anon;
grant execute on function public.tipos_de_horario_de(uuid[]) to authenticated;

-- Para el correo de tardanzas (edge, con la llave de servicio): quién no es Fijo.
create or replace function public.horario_no_fijos()
returns table (user_id uuid, tipo text)
language sql stable security definer set search_path = public as $$
  select p.id, t.tipo
    from public.profiles p
    cross join lateral public.tipo_horario_de(p.id) t
   where p.deleted_at is null and t.tipo <> 'fijo';
$$;
revoke all on function public.horario_no_fijos() from public, anon, authenticated;
grant execute on function public.horario_no_fijos() to service_role;

-- Empresa: minutos antes para marcar entrada.
create or replace function public.horario_de_mi_empresa()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'minutos_antes', coalesce((select e.minutos_antes from public.horario_empresa e where e.tenant_id = public.current_tenant_id()), 15),
    'tolerancia_min', coalesce((select e.tolerancia_min from public.horario_empresa e where e.tenant_id = public.current_tenant_id()), 5),
    'puede_cambiar', public.puedo_configurar_empresa());
$$;
revoke all on function public.horario_de_mi_empresa() from public, anon;
grant execute on function public.horario_de_mi_empresa() to authenticated;

create or replace function public.horario_empresa_guardar(_minutos integer, _tolerancia integer default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.puedo_configurar_empresa() then
    raise exception 'Solo quien configura la empresa cambia esto' using errcode = '42501';
  end if;
  if _minutos is null or _minutos < 0 or _minutos > 240 or (_tolerancia is not null and (_tolerancia < 0 or _tolerancia > 240)) then
    raise exception 'Minutos fuera de rango (0 a 240)' using errcode = '22023';
  end if;
  -- _tolerancia null = deja la que tenía (5 si nunca se puso).
  insert into public.horario_empresa (tenant_id, minutos_antes, tolerancia_min, updated_at, updated_by)
  values (public.current_tenant_id(), _minutos, coalesce(_tolerancia, 5), now(), (select auth.uid()))
  on conflict (tenant_id) do update set minutos_antes = excluded.minutos_antes,
    tolerancia_min = coalesce(_tolerancia, public.horario_empresa.tolerancia_min), updated_at = now(), updated_by = excluded.updated_by;
end $$;
revoke all on function public.horario_empresa_guardar(integer, integer) from public, anon;
grant execute on function public.horario_empresa_guardar(integer, integer) to authenticated;

-- ─── 10. La bandeja «Revisar flexibles» y el chip de pendientes ──────────────
-- Días raros de varias personas en un rango (máx. 14 días). Solo de quien se
-- puede vigilar o revisar (o uno mismo). puede_decidir: si quien mira decide.
-- (plpgsql volátil: pone maven.horario_sin_ajuste mientras lee, para que el
-- tiempo sin pantalla no vuelva a calcular el ajuste del pago.)
create or replace function public.horario_raros_de(_ids uuid[], _desde date, _hasta date)
returns table (user_id uuid, dia date, tipo text, minutos integer, estado text, minutos_decididos integer,
               motivo text, decidido_por_nombre text, decidido_at timestamptz, puede_decidir boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform set_config('maven.horario_sin_ajuste', 'on', true);
  return query
  select u.id, r.dia, r.tipo, r.minutos, r.estado, r.minutos_decididos, r.motivo,
         (select q.full_name from public.profiles q where q.id = r.decidido_por), r.decidido_at,
         public.puede_revisar_flexible(u.id)
    from unnest(_ids) as u(id)
    cross join lateral public.horario_raros_rango(u.id, _desde, least(_hasta, _desde + 13)) r
   where u.id = (select auth.uid()) or public.puede_vigilar(u.id) or public.puede_revisar_flexible(u.id)
   order by r.dia desc, u.id;
  perform set_config('maven.horario_sin_ajuste', '', true);
end $$;
revoke all on function public.horario_raros_de(uuid[], date, date) from public, anon;
grant execute on function public.horario_raros_de(uuid[], date, date) to authenticated;

-- La bandeja: la gente que no es Fijo y que quien mira puede revisar, con el
-- resumen de sus marcas del día. _todos = false: solo lo pendiente. Máx. 14 días.
create or replace function public.horario_revisar_flexibles(_desde date, _hasta date, _todos boolean default false)
returns table (user_id uuid, nombre text, avatar_url text, tipo_horario text, dia date, tipo text, minutos integer,
               estado text, minutos_decididos integer, motivo text, decidido_por_nombre text, decidido_at timestamptz,
               entro timestamptz, salio timestamptz, horas_min integer, opcion text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform set_config('maven.horario_sin_ajuste', 'on', true);
  return query
  with gente as (
    select p.id, p.full_name, p.avatar_url, t.tipo
      from public.profiles p
      join public.tenant_members m on m.user_id = p.id and m.tenant_id = public.current_tenant_id()
      cross join lateral public.tipo_horario_de(p.id) t
     where p.deleted_at is null and t.tipo <> 'fijo' and public.puede_revisar_flexible(p.id)
  ), raros as (
    select g.id, g.full_name, g.avatar_url, g.tipo as tipo_h, r.*
      from gente g
      cross join lateral public.horario_raros_rango(g.id, _desde, least(_hasta, _desde + 13)) r
     where _todos or r.estado = 'pendiente'
  ), dia as (
    -- Entró, salió y horas del día (el tiempo sin pantalla no los trae: se completan).
    select x.id as uid, x.dia as d, max(x.primera) as primera, max(x.ultima) as ultima, max(x.total_min) as total_min,
           max(x.turno_inicio) as turno_inicio
      from raros x group by x.id, x.dia
  )
  select r.id, r.full_name, r.avatar_url, r.tipo_h, r.dia, r.tipo, r.minutos, r.estado, r.minutos_decididos, r.motivo,
         (select q.full_name from public.profiles q where q.id = r.decidido_por), r.decidido_at,
         d.primera, d.ultima, d.total_min,
         (select w.nombre from public.horario_opciones_ventanas(r.id, r.dia) w where w.inicio = d.turno_inicio limit 1)
    from raros r
    join dia d on d.uid = r.id and d.d = r.dia
   order by r.dia desc, r.full_name, r.tipo;
  perform set_config('maven.horario_sin_ajuste', '', true);
end $$;
revoke all on function public.horario_revisar_flexibles(date, date, boolean) from public, anon;
grant execute on function public.horario_revisar_flexibles(date, date, boolean) to authenticated;

-- Decidir: Bien · Tarde · Rechazar horas (con motivo opcional). Guarda los minutos
-- que tenía el día y le avisa a la persona en Maven.
create or replace function public.horario_revision_decidir(_uid uuid, _dia date, _tipo text, _estado text, _motivo text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_min integer;
  v_titulo text;
  v_que text;
begin
  if not public.puede_revisar_flexible(_uid)
     or not exists (select 1 from public.tenant_members m where m.user_id = _uid and m.tenant_id = public.current_tenant_id()) then
    raise exception 'No puedes decidir sobre el horario de esta persona' using errcode = '42501';
  end if;
  if _estado not in ('bien', 'tarde', 'rechazado') then
    raise exception 'Decisión inválida' using errcode = '22023';
  end if;
  if _motivo is not null and length(_motivo) > 500 then
    raise exception 'El motivo es muy largo (máx. 500)' using errcode = '22023';
  end if;
  perform set_config('maven.horario_sin_ajuste', 'on', true);
  select r.minutos into v_min from public.horario_raros_rango(_uid, _dia, _dia) r where r.tipo = _tipo;
  perform set_config('maven.horario_sin_ajuste', '', true);
  if v_min is null then
    raise exception 'Ese día ya no tiene nada que revisar' using errcode = 'P0002';
  end if;
  insert into public.horario_revisiones (tenant_id, user_id, dia, tipo, minutos, estado, decidido_por, decidido_at, motivo)
  values (public.current_tenant_id(), _uid, _dia, _tipo, v_min, _estado, (select auth.uid()), now(), nullif(btrim(_motivo), ''))
  on conflict (user_id, dia, tipo) do update
    set minutos = excluded.minutos, estado = excluded.estado, decidido_por = excluded.decidido_por,
        decidido_at = now(), motivo = excluded.motivo;

  v_que := case _tipo
    when 'max_semana' then 'pasaste tu máximo semanal'
    when 'max_dia' then 'pasaste tu tope diario'
    when 'fuera_de_horario' then 'horas fuera de tus horarios'
    when 'segundo_horario' then 'un segundo horario el mismo día'
    when 'tarde' then 'llegaste tarde a tu horario'
    when 'sin_pantalla' then 'mucho tiempo sin pantalla'
    else 'tu turno se cerró solo' end;
  v_titulo := case _estado
    when 'bien' then 'Revisaron tu día: está bien'
    when 'tarde' then 'Revisaron tu día: cuenta como tarde'
    else 'Revisaron tu día: esas horas no se pagan' end;
  insert into public.notifications
    (user_id, type, title, message, reference_type, module_origin, priority, status, visibility_scope, deep_link_url)
  values (_uid, 'horario_revision', v_titulo,
          format('%s (%s): %s.%s', to_char(_dia, 'DD/MM/YYYY'), v_que,
                 case _estado when 'bien' then 'aprobado' when 'tarde' then 'tarde' else 'rechazado' end,
                 case when nullif(btrim(_motivo), '') is not null then ' Motivo: ' || btrim(_motivo) else '' end),
          'turno', 'Cowork', 'medium', 'new', 'personal', '/');
end $$;
revoke all on function public.horario_revision_decidir(uuid, date, text, text, text) from public, anon;
grant execute on function public.horario_revision_decidir(uuid, date, text, text, text) to authenticated;
