// PLANILLA pieza 4: ausencias (20261209100000) contra un Postgres de verdad (PGlite),
// encima de la planilla, la hoja de horas y los topes/feriados.
//
//   npx -y deno run -A --node-modules-dir=none --no-lock supabase/tests/ausencias.ts
import { PGlite } from "npm:@electric-sql/pglite@0.3";

const MIG = Deno.readTextFileSync(new URL("../migrations/20261208194656_planilla_base.sql", import.meta.url));
const MIG2 = Deno.readTextFileSync(new URL("../migrations/20261208213259_planilla_completa.sql", import.meta.url));
const MIG5 = Deno.readTextFileSync(new URL("../migrations/20261209100000_ausencias.sql", import.meta.url));
const MIG4 = Deno.readTextFileSync(new URL("../migrations/20261209090000_planilla_limites_extra_feriados.sql", import.meta.url));
const MIG3 = Deno.readTextFileSync(new URL("../migrations/20261209080000_hoja_de_horas.sql", import.meta.url));

const r2 = (n: number) => Math.round(n * 100) / 100;
const ok: string[] = [], mal: string[] = [];
const check = (c: boolean, m: string) => (c ? ok : mal).push(m);

const T = "30869615-f579-4981-8a1f-dbebc61eae2d", T2 = "99999999-0000-0000-0000-000000000009";
const DUENO = "d0000000-0000-0000-0000-000000000000";
const RH = "a0000000-0000-0000-0000-000000000001";    // N:planilla.gestionar
const JEFA = "a0000000-0000-0000-0000-000000000002";  // jefa directa de Hugo (sin planilla)
const HORA = "b0000000-0000-0000-0000-000000000001";  // por hora
const MIXTO = "b0000000-0000-0000-0000-000000000002";
const FIJO = "b0000000-0000-0000-0000-000000000003";
const NADA = "b0000000-0000-0000-0000-000000000004";
const OTRA = "c0000000-0000-0000-0000-000000000001";  // dueña de otra empresa

const ESQUEMA = `
create role authenticated; create role anon; create role service_role;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table public.tenant_members (user_id uuid, tenant_id uuid, created_at timestamptz default now());
create table public.profiles (id uuid primary key, full_name text, avatar_url text, deleted_at timestamptz);
create table public.posiciones_borrador (id uuid primary key default gen_random_uuid(), tenant_id uuid, nombre text, activa boolean default true);
create table public.posiciones_borrador_personas (posicion_id uuid, user_id uuid);
create table public.duenos (user_id uuid);
create table public.funciones (user_id uuid, clave text);
create table public.horas_dia (user_id uuid, dia date, tenant_id uuid, horario_inicio timestamptz, horario_fin timestamptz,
  entrada timestamptz, salida timestamptz, trabajo_seg int default 0, pausa_seg int default 0, descuento_seg int default 0,
  tarde_min int default 0, a_pagar_seg integer not null default 0, estado text, primary key (user_id, dia));
create table public.notifications (id serial, user_id uuid, type text, title text, message text, reference_type text,
  module_origin text, priority text, status text, visibility_scope text, deep_link_url text);
create table public.jefes (jefe uuid, persona uuid);
create function public.puede_vigilar_a(_a uuid, _b uuid) returns boolean language sql stable security definer as
  $$ select exists(select 1 from public.jefes j where j.jefe = _a and j.persona = _b) $$;
create function public.current_tenant_id() returns uuid language sql stable security definer as
  $$ select m.tenant_id from public.tenant_members m where m.user_id = auth.uid() limit 1 $$;
create function public.es_dueno(_u uuid) returns boolean language sql stable security definer as
  $$ select exists(select 1 from public.duenos d where d.user_id = _u) $$;
create function public.tiene_funcion(_u uuid, _c text) returns boolean language sql stable security definer as
  $$ select exists(select 1 from public.funciones f where f.user_id = _u and f.clave = _c) $$;
create function public.posiciones_funciones_catalogo() returns table(clave text, grupo text) language sql immutable as $f$
  select * from (values
('N:rrhh.es','Horarios y pausas'),
('N:pausas.equipo','Horarios y pausas'),
('N:msg.llamar','Mensajes')
  ) v(clave, grupo) $f$;
create function public.posicion_clave_valida(_c text) returns boolean language sql immutable as $f$
  select _c in ('N:rrhh.es','N:pausas.equipo','N:msg.llamar') $f$;
create function public.posicion_clave_es_mando(_c text) returns boolean language sql immutable as $f$
  select _c in ('N:rrhh.es', 'N:pausas.equipo', 'N:argos.ajustes') $f$;
insert into auth.users values ('${DUENO}'), ('${RH}'), ('${JEFA}'), ('${HORA}'), ('${MIXTO}'), ('${FIJO}'), ('${NADA}'), ('${OTRA}');
insert into public.profiles (id, full_name) values ('${DUENO}', 'Dueño'), ('${RH}', 'Rita RH'), ('${JEFA}', 'Julia Jefa'),
  ('${HORA}', 'Hugo Hora'), ('${MIXTO}', 'Mila Mixto'), ('${FIJO}', 'Fabio Fijo'), ('${NADA}', 'Nora Nada'), ('${OTRA}', 'Olga Otra');
insert into public.tenant_members (user_id, tenant_id) values ('${DUENO}', '${T}'), ('${RH}', '${T}'), ('${JEFA}', '${T}'),
  ('${HORA}', '${T}'), ('${MIXTO}', '${T}'), ('${FIJO}', '${T}'), ('${NADA}', '${T}'), ('${OTRA}', '${T2}');
insert into public.duenos values ('${DUENO}'), ('${OTRA}');
insert into public.funciones values ('${RH}', 'N:planilla.gestionar'), ('${JEFA}', 'N:planilla.aprobar');
-- Período de prueba: 1–15 nov 2026 (ya pasó). El 1 nov 2026 es domingo; la semana
-- del 26 oct al 1 nov empieza ANTES del período.
insert into public.horas_dia (user_id, dia, tenant_id, a_pagar_seg, estado) values
  -- HORA: semana 26 oct–1 nov: 40 h antes del período + 6 h el domingo 1 (dentro).
  ('${HORA}', '2026-10-26', '${T}', 36000, 'a_tiempo'), ('${HORA}', '2026-10-27', '${T}', 36000, 'a_tiempo'),
  ('${HORA}', '2026-10-28', '${T}', 36000, 'a_tiempo'), ('${HORA}', '2026-10-29', '${T}', 36000, 'a_tiempo'),
  ('${HORA}', '2026-11-01', '${T}', 21600, 'a_tiempo'),
  -- semana 2–8 nov: 10 h × 5 = 50 h
  ('${HORA}', '2026-11-02', '${T}', 36000, 'a_tiempo'), ('${HORA}', '2026-11-03', '${T}', 36000, 'tarde'),
  ('${HORA}', '2026-11-04', '${T}', 36000, 'a_tiempo'), ('${HORA}', '2026-11-05', '${T}', 36000, 'a_tiempo'),
  ('${HORA}', '2026-11-06', '${T}', 36000, 'a_tiempo'),
  ('${MIXTO}', '2026-11-05', '${T}', 36000, 'a_tiempo'), ('${MIXTO}', '2026-11-12', '${T}', 36000, 'a_tiempo'),
  ('${FIJO}', '2026-11-02', '${T}', 14400, 'a_tiempo'), ('${FIJO}', '2026-11-03', '${T}', 0, 'falto'),
  ('${FIJO}', '2026-11-04', '${T}', 0, 'falto'),
  ('${NADA}', '2026-11-02', '${T}', 7200, 'a_tiempo');
`;

const db = new PGlite();
await db.exec(ESQUEMA);
await db.exec(MIG); await db.exec(MIG2);
await db.exec(`delete from funciones where user_id = '${JEFA}'; insert into jefes values ('${JEFA}', '${HORA}');`);
// deno-lint-ignore no-explicit-any
const q = async (s: string): Promise<any[]> => (await db.query(s)).rows;
const como = (u: string) => db.exec(`select set_config('test.uid', '${u}', false)`);
const falla = async (s: string): Promise<string> => {
  try { await q(s); return ""; } catch (e) { return String((e as Error).message || e); }
};
const P = `'2026-11-01', '2026-11-15'`;
// deno-lint-ignore no-explicit-any
const linea = async (u: string): Promise<any> => (await q(`select * from planilla_calcular('${T}', ${P}) where user_id = '${u}'`))[0];

await db.exec(`insert into planilla_sueldos (tenant_id, user_id, tipo, monto, moneda, desde, creado_por)
  values ('${T}', '${HORA}', 'hora', 10, 'USD', '2026-01-01', '${DUENO}')`).catch(async () => {
  // por si la tabla pide otras columnas: se usa la función
  await como(DUENO); await q(`select planilla_sueldo_poner('${HORA}', 'hora', 10, 'USD', '2026-01-01')`);
});
await db.exec(`insert into planilla_sueldos (tenant_id, user_id, tipo, monto, moneda, desde, creado_por)
  values ('${T}', '${FIJO}', 'fijo', 3600000, 'COP', '2026-01-01', '${DUENO}')`);
await db.exec(MIG3); await db.exec(MIG4);
// Lo que ya existe en producción y esta pieza usa: tipo de horario, horario fijo y turno del día.
await db.exec(`
create table public.t_tipos (user_id uuid primary key, tipo text);
create table public.t_fijo (user_id uuid, dow int);
create function public.tipo_horario_de(_uid uuid) returns table(tipo text, horas_max_dia integer) language sql stable as
  $$ select coalesce((select t.tipo from public.t_tipos t where t.user_id = _uid), 'fijo'), 16 $$;
create function public.turno_del_dia_fijo(_uid uuid, _dia date) returns table(inicio timestamptz, fin timestamptz) language sql stable as
  $$ select (_dia + time '08:00')::timestamptz, (_dia + time '16:00')::timestamptz
       from public.t_fijo f where f.user_id = _uid and f.dow = extract(isodow from _dia)::int $$;
create function public.horario_opciones_ventanas(_uid uuid, _dia date) returns table(opcion_id uuid, nombre text, inicio timestamptz, fin timestamptz) language sql stable as
  $$ select null::uuid, 'x', now(), now() where false $$;
create or replace function public.turno_del_dia(_uid uuid, _dia date)
returns table(inicio timestamptz, fin timestamptz) language plpgsql stable security definer set search_path to 'public' as $f$
#variable_conflict use_column
begin
  if _uid is null or _dia is null then return; end if;
  return query select x.inicio, x.fin from public.turno_del_dia_fijo(_uid, _dia) x;
end $f$;
-- HORA: lunes a sábado. FIJO: lunes a viernes. MIXTO: sin horario. NADA: horario libre.
insert into t_fijo select '${HORA}', g from generate_series(1, 6) g;
insert into t_fijo select '${FIJO}', g from generate_series(1, 5) g;
insert into t_tipos values ('${NADA}', 'libre');
`);
const turno = async (u: string, d: string) => (await q(`select * from turno_del_dia('${u}', '${d}')`)).length;
const antes = await linea(HORA), antesFijo = await linea(FIJO);
const turnoAntes = await turno(HORA, "2026-11-10");

try { await db.exec(MIG5); await db.exec(MIG5); check(true, "1. la migración carga, y dos veces seguidas"); }
catch (e) { console.error(e); Deno.exit(1); }

// deno-lint-ignore no-explicit-any
const cuadra = (l: any, m: string) => check(l.total === null || Math.abs(l.partes.reduce((a: number, p: { valor: number }) => a + Number(p.valor), 0) - Number(l.total)) < 0.005, `las partes suman el total (${m})`);
// deno-lint-ignore no-explicit-any
const parte = (l: any, que: string) => l.partes.find((p: { que: string }) => p.que === que);

let h = await linea(HORA), f = await linea(FIJO);
check(JSON.stringify(h) === JSON.stringify(antes) && JSON.stringify(f) === JSON.stringify(antesFijo), "1. sin ausencias, la planilla sale idéntica a la de antes");
check(turnoAntes === 1 && (await turno(HORA, "2026-11-10")) === 1 && (await turno(HORA, "2026-11-08")) === 0, "1. sin ausencias, el turno del día sale igual que antes (martes sí, domingo no)");
const def = (await q(`select pg_get_functiondef('public.turno_del_dia(uuid,date)'::regprocedure) d`))[0].d as string;
check(def.split("ausencia_cubre").length === 2, "1. la línea de Argos se pone una sola vez aunque la migración corra dos veces");

// 2. Tipos.
await como(HORA);
let aj = (await q(`select ausencias_ajustes() a`))[0].a;
check(aj.tipos.length === 4 && aj.puedo_gestionar === false && aj.tengo_equipo === false, "2. la primera vez nacen los tipos de fábrica; una persona sin equipo no gestiona");
check((await falla(`select ausencia_tipo_poner(null, 'Día de cumpleaños', true, 1, true)`)).includes("permiso"), "2. solo quien gestiona la planilla cambia los tipos");
const VAC = aj.tipos.find((t: { nombre: string }) => t.nombre === "Vacaciones").id;
const PER = aj.tipos.find((t: { nombre: string }) => t.nombre === "Permiso personal").id;
await como(RH);
const CUMPLE = (await q(`select ausencia_tipo_poner(null, 'Día de cumpleaños', true, 1, true) id`))[0].id;
await q(`select ausencia_tipo_poner('${CUMPLE}', 'Cumpleaños', true, 1, false)`);
aj = (await q(`select ausencias_ajustes() a`))[0].a;
check(aj.tipos.length === 5 && aj.tipos.find((t: { id: string }) => t.id === CUMPLE).activo === false && aj.puedo_gestionar === true, "2. RR. HH. agrega, renombra y apaga un tipo (no se siembra dos veces)");
await como(JEFA);
check((await q(`select ausencias_ajustes() a`))[0].a.tengo_equipo === true, "2. la jefa directa tiene equipo");

// 3. Pedir, y quién decide.
await como(HORA);
check((await falla(`select ausencia_pedir(null, '${CUMPLE}', '2026-11-10', '2026-11-10', true, 8, null)`)).includes("Elige"), "3. un tipo apagado no se puede pedir");
check((await falla(`select ausencia_pedir(null, '${VAC}', '2026-11-12', '2026-11-10', true, 8, null)`)).includes("Revisa"), "3. fechas al revés no entran");
check((await falla(`select ausencia_pedir(null, '${VAC}', '2026-11-08', '2026-11-08', true, 8, null)`)).includes("no hay días de trabajo"), "3. pedir solo su día de descanso no tiene sentido");
check((await falla(`select ausencia_pedir('${FIJO}', '${VAC}', '2026-11-10', '2026-11-10', true, 8, null)`)).includes("permiso"), "3. nadie le pone ausencias a un compañero");
// martes 10 a lunes 16 nov: HORA trabaja lun–sáb → 10, 11, 12, 13, 14 y 16 = 6 días (el domingo 15 no).
const A1 = (await q(`select ausencia_pedir(null, '${VAC}', '2026-11-10', '2026-11-16', true, 8, 'Viaje') id`))[0].id;
check((await q(`select estado from ausencias where id = '${A1}'`))[0].estado === "pendiente", "3. lo que uno pide queda por decidir");
check((await falla(`select ausencia_pedir(null, '${PER}', '2026-11-16', '2026-11-17', true, 8, null)`)).includes("Ya hay"), "3. no se montan dos ausencias en las mismas fechas");
check((await falla(`select ausencia_decidir('${A1}', true, null)`)).includes("permiso"), "3. nadie aprueba la suya");
check((await turno(HORA, "2026-11-10")) === 1 && Number((await linea(HORA)).total) === Number(antes.total), "3. por decidir no cambia nada: ni Argos ni la planilla");
let lista = (await q(`select ausencias_lista('2026-11-01', '2026-11-30') l`))[0].l;
check(lista.length === 1 && lista[0].dias === 6 && lista[0].es_mia && lista[0].puedo_decidir === false, `3. la persona ve la suya con sus 6 días de trabajo (salió ${lista[0]?.dias})`);
await como(FIJO);
check((await q(`select ausencias_lista('2026-11-01', '2026-11-30') l`))[0].l.length === 0, "3. un compañero no ve las ausencias de otro");
await como(JEFA);
lista = (await q(`select ausencias_lista('2026-11-01', '2026-11-30') l`))[0].l;
check(lista.length === 1 && lista[0].puedo_decidir === true, "3. la jefa directa la ve y puede decidir");
await q(`select ausencia_decidir('${A1}', true, 'Disfruta')`);
check((await falla(`select ausencia_decidir('${A1}', false, null)`)).includes("ya se decidió"), "3. una ausencia decidida no se decide dos veces");
check((await q(`select count(*)::int n from notifications where user_id = '${HORA}' and type = 'ausencia'`))[0].n === 1, "3. a la persona le llega el aviso de la decisión");

// 4. Aprobada: Argos y la planilla.
check((await turno(HORA, "2026-11-10")) === 0 && (await turno(HORA, "2026-11-14")) === 0, "4. con ausencia aprobada de día completo, ese día no hay turno (Argos no marca «No vino»)");
check((await turno(HORA, "2026-11-09")) === 1 && (await turno(HORA, "2026-11-17")) === 1 && (await turno(FIJO, "2026-11-10")) === 1, "4. …y el día antes, el día después y los demás siguen igual");
h = await linea(HORA); cuadra(h, "ausencia pagada");
// período 1–15 nov: de la ausencia caen 10, 11, 12, 13 y 14 = 5 días × 8 h × 10 = 400.
check(Number(h.total) === 560 + 400 && parte(h, "ausencia").dias === 5 && parte(h, "ausencia").nombre === "Vacaciones" && h.horas_seg === antes.horas_seg,
  `4. vacaciones pagadas: 5 días × 8 h a su tarifa, aparte de lo trabajado (salió ${h.total})`);
const sig = (await q(`select * from planilla_calcular('${T}', '2026-11-16', '2026-11-30') where user_id = '${HORA}'`))[0];
check(Number(sig.total) === 80, `4. el día que cae en la quincena siguiente se paga allá (salió ${sig.total})`);
let saldo = await q(`select * from ausencias_saldo('${HORA}', 2026)`);
check(saldo.find((s) => s.nombre === "Vacaciones").usados === 6 && Number(saldo.find((s) => s.nombre === "Vacaciones").dias_ano) === 15, "4. el saldo del año: 6 de 15 días de vacaciones");
await como(HORA);
check((await falla(`select ausencia_cancelar('${A1}')`)).includes("permiso"), "4. la persona no cancela sola una ausencia ya aprobada");
check((await q(`select * from ausencias_saldo('${FIJO}', 2026)`)).length === 0, "4. nadie ve el saldo de un compañero");

// 5. RR. HH. pone ausencias directas. Fijo: 2 faltas (3 y 4 nov) con «falta descuenta un día».
await como(DUENO); await q(`select planilla_reglas_poner('no', 8, 1.5, true)`);
f = await linea(FIJO);
check(f.faltas === 2 && Number(f.total) === 1800000 - 240000, "5. antes: fijo con dos faltas descuenta dos días");
await como(RH);
const A2 = (await q(`select ausencia_pedir('${FIJO}', '${VAC}', '2026-11-03', '2026-11-03', true, 8, null) id`))[0].id;
check((await q(`select estado from ausencias where id = '${A2}'`))[0].estado === "aprobada", "5. lo que pone RR. HH. queda aprobado de una vez");
f = await linea(FIJO); cuadra(f, "fijo con vacaciones");
check(f.faltas === 1 && Number(f.total) === 1800000 - 120000 && !parte(f, "ausencia"), "5. un día con ausencia aprobada ya no es falta; el fijo no cobra la ausencia aparte");
// permiso NO pagado: miércoles 4 a viernes 6 → 3 días × 3.600.000/30 = 360.000
await q(`select ausencia_pedir('${FIJO}', '${PER}', '2026-11-04', '2026-11-06', true, 8, null)`);
f = await linea(FIJO); cuadra(f, "fijo con permiso no pagado");
check(f.faltas === 0 && Number(parte(f, "ausencia_no_pagada").valor) === -360000 && parte(f, "ausencia_no_pagada").dias === 3 && Number(f.total) === 1800000 - 360000,
  `5. permiso no pagado: descuenta sus 3 días al sueldo fijo (salió ${f.total})`);
// a quien cobra por hora, la no pagada no le suma ni le resta
const A3 = (await q(`select ausencia_pedir('${HORA}', '${PER}', '2026-11-09', '2026-11-09', true, 8, null) id`))[0].id;
h = await linea(HORA);
check(Number(h.total) === 960 && (await turno(HORA, "2026-11-09")) === 0, "5. permiso no pagado por hora: no suma ni resta, y ese día tampoco hay turno");
await q(`select ausencia_cancelar('${A3}')`);
check((await turno(HORA, "2026-11-09")) === 1, "5. al cancelarla, el turno vuelve");
// medio día: no quita el turno, pero paga sus horas
await q(`select ausencia_pedir('${HORA}', '${VAC}', '2026-11-09', '2026-11-09', false, 4, 'Cita médica')`);
h = await linea(HORA);
check((await turno(HORA, "2026-11-09")) === 1 && Number(h.total) === 960 + 40, "5. unas horas de ausencia: el turno sigue y se pagan esas horas");
// sin horario → lunes a viernes; horario libre → lunes a viernes
check((await q(`select ausencia_cuantos_dias('${MIXTO}', '2026-11-02', '2026-11-08') n`))[0].n === 5 && (await q(`select ausencia_cuantos_dias('${NADA}', '2026-11-02', '2026-11-08') n`))[0].n === 5,
  "5. quien no tiene horario (o lo tiene libre) cuenta de lunes a viernes");
await como(OTRA);
check((await q(`select ausencias_lista('2026-01-01', '2026-12-31') l`))[0].l.length === 0, "5. otra empresa no ve estas ausencias");
check((await falla(`select ausencia_decidir('${A1}', false, null)`)).includes("permiso") && (await falla(`select ausencia_pedir('${HORA}', '${VAC}', '2026-12-01', '2026-12-01', true, 8, null)`)).includes("permiso"), "5. …ni las decide ni le pone ausencias a gente de aquí");

// 6. Cerrado a la app.
for (const fn of ["ausencia_cubre(uuid, date)", "ausencias_dias(uuid, date, date)", "ausencia_dia_laborable(uuid, date)", "planilla_calcular(uuid, date, date)"]) {
  check((await q(`select has_function_privilege('authenticated', 'public.${fn}', 'execute') p`))[0].p === false, `6. ${fn.split("(")[0]} no se llama desde la app`);
}
for (const fn of ["ausencias_ajustes()", "ausencia_pedir(uuid, uuid, date, date, boolean, numeric, text)", "ausencias_lista(date, date)", "ausencias_saldo(uuid, integer)"]) {
  check((await q(`select has_function_privilege('anon', 'public.${fn}', 'execute') p`))[0].p === false, `6. ${fn.split("(")[0]} cerrada a quien no tiene sesión`);
}

for (const m of ok) console.log("  ✓ " + m);
for (const m of mal) console.log("  ✗ " + m);
console.log(`\n${ok.length} bien, ${mal.length} mal`);
if (mal.length) Deno.exit(1);
