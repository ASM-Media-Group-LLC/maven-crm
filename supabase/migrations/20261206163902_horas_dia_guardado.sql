-- HORARIOS Y HORAS · FASE 1: «EL DÍA GUARDADO» (docs/horarios-y-horas.md, decisión del dueño 04/12/2026)
--
-- Hoy las horas a pagar se calculan cada vez que alguien abre una pantalla y nunca
-- se guardan: si cambia una regla, cambia el pasado. Desde aquí, cuando un día de
-- trabajo termina, se guarda UNA fila con lo que pasó (horario, entrada, salida,
-- horas, tarde/faltó). Esa fila ya no se mueve: corregir después = ajuste con motivo
-- (fase 2).
--
-- Es solo AGREGAR: no cambia ninguna función ni pantalla existente. Corre en
-- «sombra» dos semanas para compararla con lo que muestran Argos y Shift.
--
-- Reusa la misma cuenta de Argos (argos_gracia_calculo): las cifras salen iguales.

-- ─── 1. La tabla ────────────────────────────────────────────────────────────────
create table if not exists public.horas_dia (
  user_id          uuid not null references auth.users(id) on delete cascade,
  dia              date not null,
  tenant_id        uuid,
  horario_inicio   timestamptz,          -- lo que le tocaba
  horario_fin      timestamptz,
  entrada          timestamptz,          -- lo que marcó (primera entrada / última salida)
  salida           timestamptz,
  conectado_seg    integer not null default 0,
  trabajo_seg      integer not null default 0,
  pausa_seg        integer not null default 0,
  sin_pantalla_seg integer not null default 0,
  sin_camara_seg   integer not null default 0,
  descuento_seg    integer not null default 0,
  a_pagar_seg      integer not null default 0,
  tarde_min        integer not null default 0,
  estado           text not null check (estado in ('a_tiempo', 'tarde', 'falto', 'sin_horario')),
  regla            text not null default 'v1',   -- con qué versión de la cuenta se guardó
  cerrado_at       timestamptz not null default now(),
  primary key (user_id, dia)
);
create index if not exists horas_dia_tenant_dia on public.horas_dia (tenant_id, dia);

alter table public.horas_dia enable row level security;
-- Ver: lo propio, o a quien puedo vigilar. Nadie escribe desde la app.
drop policy if exists horas_dia_ver on public.horas_dia;
create policy horas_dia_ver on public.horas_dia for select to authenticated
  using (user_id = auth.uid() or public.puede_vigilar_a(auth.uid(), user_id));
revoke insert, update, delete on public.horas_dia from authenticated, anon;

-- ─── 2. Cerrar un día ───────────────────────────────────────────────────────────
-- Guarda la fila de cada persona que registra horas, si su día ya terminó y no
-- tiene nada pendiente de revisar. Lo ya guardado no se toca (on conflict do nothing).
create or replace function public.horas_cerrar_dia(_dia date)
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  u record; t record; g record;
  _entrada timestamptz; _salida timestamptz;
  _tarde int; _estado text; _n int := 0; _hecho int;
begin
  for u in
    select distinct on (tm.user_id) tm.user_id, tm.tenant_id
      from public.tenant_members tm
     order by tm.user_id, tm.created_at
  loop
    if not coalesce((select c.registra_horas from public.jornada_config_de(u.user_id) c), false) then continue; end if;
    if exists (select 1 from public.horas_dia h where h.user_id = u.user_id and h.dia = _dia) then continue; end if;
    -- Algo pendiente de revisar ese día: se espera a que RR. HH. decida.
    if exists (select 1 from public.horario_revisiones r
                where r.user_id = u.user_id and r.dia = _dia and r.estado = 'pendiente') then continue; end if;

    select m.ini, m.fin into _entrada, _salida
      from (select min(x.inicio) ini, max(x.fin) fin, bool_or(x.abierta) abierta
              from public.horario_marcas_del_dia(u.user_id, _dia) x) m;
    -- Turno aún abierto: no se cierra todavía.
    if exists (select 1 from public.horario_marcas_del_dia(u.user_id, _dia) x where x.abierta) then continue; end if;

    select d.inicio, d.fin into t from public.turno_del_dia(u.user_id, _dia) d;

    if t.inicio is null then
      -- Sin horario ese día: solo se guarda si trabajó.
      if _entrada is null then continue; end if;
      insert into public.horas_dia (user_id, dia, tenant_id, entrada, salida, conectado_seg, estado)
      values (u.user_id, _dia, u.tenant_id, _entrada, _salida,
              greatest(0, extract(epoch from (_salida - _entrada)))::int, 'sin_horario')
      on conflict do nothing;
      get diagnostics _hecho = row_count; _n := _n + _hecho;
      continue;
    end if;

    -- Le dejamos 2 h después del fin del turno por si sigue trabajando.
    if t.fin + interval '2 hours' > now() then continue; end if;

    select * into g from public.argos_gracia_calculo(u.user_id, _dia) limit 1;

    if _entrada is null then
      _estado := 'falto'; _tarde := 0;
    else
      _tarde := greatest(0, floor(extract(epoch from (_entrada - t.inicio)) / 60))::int;
      if _tarde > coalesce(public.tolerancia_de(u.user_id), 5) then _estado := 'tarde';
      else _estado := 'a_tiempo'; _tarde := 0; end if;
    end if;

    insert into public.horas_dia (user_id, dia, tenant_id, horario_inicio, horario_fin, entrada, salida,
      conectado_seg, trabajo_seg, pausa_seg, sin_pantalla_seg, sin_camara_seg, descuento_seg, a_pagar_seg,
      tarde_min, estado)
    values (u.user_id, _dia, u.tenant_id, t.inicio, t.fin, _entrada, _salida,
      coalesce(g.conectado_seg, 0), coalesce(g.trabajo_seg, 0), coalesce(g.pausa_seg, 0),
      coalesce(g.sin_pantalla_seg, 0), coalesce(g.sin_camara_seg, 0), coalesce(g.descuento_seg, 0),
      coalesce(g.a_pagar_seg, 0), _tarde, _estado)
    on conflict do nothing;
    get diagnostics _hecho = row_count; _n := _n + _hecho;
  end loop;
  return _n;
end;
$$;

-- Repasa los últimos días (lo que quedó esperando una revisión se cierra después).
create or replace function public.horas_cerrar_ultimos(_dias integer default 8)
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare _n int := 0; _d date; _hoy date := (now() at time zone 'America/Bogota')::date;
begin
  for _d in select generate_series(_hoy - _dias, _hoy - 1, interval '1 day')::date loop
    _n := _n + public.horas_cerrar_dia(_d);
  end loop;
  return _n;
end;
$$;

revoke all on function public.horas_cerrar_dia(date) from public, authenticated, anon;
revoke all on function public.horas_cerrar_ultimos(integer) from public, authenticated, anon;

-- ─── 3. Todos los días a la 1:30 AM de Bogotá (6:30 UTC) ────────────────────────
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('horas-cerrar-dias') where exists (select 1 from cron.job where jobname = 'horas-cerrar-dias');
    perform cron.schedule('horas-cerrar-dias', '30 6 * * *', 'select public.horas_cerrar_ultimos(8)');
  end if;
end $$;
