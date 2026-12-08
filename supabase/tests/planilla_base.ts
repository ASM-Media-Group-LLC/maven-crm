// PLANILLA · PARTE 1 (migración 20261208194656_planilla_base.sql), probada contra un
// Postgres de verdad (PGlite). Lo que la migración lee de prod va en chico.
//
//   npx -y deno run -A --node-modules-dir=none --no-lock supabase/tests/planilla_base.ts
//
// Escenarios:
//   1. Las dos opciones entran a los catálogos; correr la migración dos veces no rompe.
//   2. Sin permiso no se ve nada; con N:planilla.gestionar sí; el Dueño pasa solo.
//   3. Sueldo por hora: horas × tarifa, redondeado a 2 decimales.
//   4. Sueldo que cambia a mitad del período: cada día con la tarifa que valía.
//   5. Sueldo fijo: el monto del período, sin importar las horas. (La parte 2 lo cambia a
//      «al mes»: ver planilla_completa.ts, que corre las dos migraciones.)
//   6. Con horas y sin sueldo: «sin_sueldo», y no deja aprobar.
//   7. Nadie cambia su propio sueldo; el Dueño sí.
//   8. Pasos: abierta → revisión → aprobada → congelada → pagada; no se salta ninguno.
//   9. Aprobar pide el permiso de aprobar y que el período haya terminado.
//  10. Lo aprobado no se mueve aunque cambien horas o sueldos; y no se puede meter un
//      sueldo con fecha dentro de una planilla aprobada.
//  11. Pagada: exige fecha; guarda fecha y nota.
//  12. Otra empresa no ve nada de esta.
//  13. Nadie lee ni escribe las tablas directo.
import { PGlite } from "npm:@electric-sql/pglite@0.3";

const MIG = Deno.readTextFileSync(new URL("../migrations/20261208194656_planilla_base.sql", import.meta.url));

const ok: string[] = [], mal: string[] = [];
const check = (c: boolean, m: string) => (c ? ok : mal).push(m);

const T = "30869615-f579-4981-8a1f-dbebc61eae2d", T2 = "99999999-0000-0000-0000-000000000009";
const DUENO = "d0000000-0000-0000-0000-000000000000";
const RH = "a0000000-0000-0000-0000-000000000001";    // N:planilla.gestionar
const JEFA = "a0000000-0000-0000-0000-000000000002";  // N:planilla.aprobar
const HORA = "b0000000-0000-0000-0000-000000000001";  // por hora
const MIXTO = "b0000000-0000-0000-0000-000000000002"; // cambia de tarifa
const FIJO = "b0000000-0000-0000-0000-000000000003";  // fijo
const NADA = "b0000000-0000-0000-0000-000000000004";  // con horas, sin sueldo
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
create table public.horas_dia (user_id uuid, dia date, tenant_id uuid, a_pagar_seg integer not null default 0, estado text, primary key (user_id, dia));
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
-- Período de prueba: 1–15 nov 2026 (ya pasó).
insert into public.horas_dia (user_id, dia, tenant_id, a_pagar_seg, estado) values
  ('${HORA}', '2026-11-02', '${T}', 28800, 'a_tiempo'), ('${HORA}', '2026-11-03', '${T}', 27000, 'tarde'),
  ('${HORA}', '2026-11-04', '${T}', 0, 'falto'),        ('${HORA}', '2026-11-20', '${T}', 28800, 'a_tiempo'),
  ('${MIXTO}', '2026-11-05', '${T}', 36000, 'a_tiempo'), ('${MIXTO}', '2026-11-12', '${T}', 36000, 'a_tiempo'),
  ('${FIJO}', '2026-11-02', '${T}', 14400, 'a_tiempo'),
  ('${NADA}', '2026-11-02', '${T}', 7200, 'a_tiempo');
`;

const db = new PGlite();
await db.exec(ESQUEMA);
try {
  await db.exec(MIG);
  await db.exec(MIG);
  check(true, "1. la migración carga, y dos veces seguidas");
} catch (e) {
  console.error(e);
  Deno.exit(1);
}
// deno-lint-ignore no-explicit-any
const q = async (s: string): Promise<any[]> => (await db.query(s)).rows;
const como = (u: string) => db.exec(`select set_config('test.uid', '${u}', false)`);
const falla = async (s: string): Promise<string> => {
  try { await q(s); return ""; } catch (e) { return String((e as Error).message || e); }
};

const cat = await q(`select clave from posiciones_funciones_catalogo() where clave like 'N:planilla.%' order by 1`);
check(cat.length === 2 && (await q(`select posicion_clave_valida('N:planilla.aprobar') v, posicion_clave_es_mando('N:planilla.gestionar') m`))[0].v === true,
  "1. las dos opciones están en el catálogo, son válidas y de mando");
check((await q(`select posicion_clave_es_mando('N:planilla.gestionar') m`))[0].m === true, "1. …y cuentan como poder de mando");

await db.exec(`grant usage on schema public, auth to authenticated; grant execute on function auth.uid() to authenticated;
  set role authenticated;`);

const P = `'2026-11-01', '2026-11-15'`;
// deno-lint-ignore no-explicit-any
const linea = (v: any, u: string) => v.lineas.find((l: any) => l.user_id === u);
const ver = async () => (await q(`select planilla_ver(${P}) v`))[0].v;

// 2. Permisos
await como(HORA);
check((await falla(`select planilla_ver(${P})`)).includes("opción"), "2. sin la opción, no ve la planilla");
check((await falla(`select * from planilla_sueldos_lista()`)).includes("opción"), "2. …ni los sueldos");
check((await q(`select * from planilla_ajustes()`)).length === 0, "2. …ni los ajustes");
await como(RH);
check((await q(`select planilla_puedo('gestionar') g, planilla_puedo('aprobar') a`))[0].g === true, "2. RR. HH. con la opción: gestiona");
check((await q(`select planilla_puedo('aprobar') a`))[0].a === false, "2. …pero no aprueba");
await como(JEFA);
check((await q(`select planilla_puedo('gestionar') g`))[0].g === true, "2. quien aprueba también ve");
await como(DUENO);
check((await q(`select planilla_puedo('aprobar') a`))[0].a === true, "2. el Dueño pasa solo");

// Sueldos
await como(RH);
await q(`select planilla_sueldo_poner('${HORA}', 'hora', 4.50, 'usd', '2026-10-01', 'Sueldo de entrada')`);
await q(`select planilla_sueldo_poner('${MIXTO}', 'hora', 4.00, 'USD', '2026-10-01')`);
await q(`select planilla_sueldo_poner('${MIXTO}', 'hora', 5.00, 'USD', '2026-11-10', 'Aumento')`);
await q(`select planilla_sueldo_poner('${FIJO}', 'fijo', 1800000, 'COP', '2026-10-01')`);

let v = await ver();
const h = linea(v, HORA);
// 8 h + 7,5 h = 15,5 h × 4,50 = 69,75
check(h && h.horas_seg === 55800 && Number(h.total) === 69.75 && h.moneda === "USD", `3. por hora: 15,5 h × 4,50 = 69,75 (salió ${h?.total})`);
check(h.dias === 2 && h.tardes === 1 && h.faltas === 1, "3. cuenta días trabajados, tardes y faltas");
const m = linea(v, MIXTO);
// 10 h × 4,00 + 10 h × 5,00 = 90
check(m && Number(m.total) === 90 && m.partes.length === 2 && Number(m.monto) === 5, `4. tarifa mixta: 40 + 50 = 90 (salió ${m?.total})`);
const f = linea(v, FIJO);
check(f && Number(f.total) === 1800000 && f.moneda === "COP" && f.horas_seg === 14400, "5. fijo: el monto del período, con sus horas a la vista");
const n = linea(v, NADA);
check(n && n.falta === "sin_sueldo" && n.total === null, "6. con horas y sin sueldo: «sin_sueldo», sin total");
check(!linea(v, RH), "6. quien no tiene horas ni sueldo no sale");
check(v.estado === "abierta" && v.terminado === true, "8. empieza «abierta»");

// 7. Nadie el suyo
check((await falla(`select planilla_sueldo_poner('${RH}', 'hora', 99, 'USD', '2026-10-01')`)).includes("propio"), "7. RR. HH. no cambia su propio sueldo");
await como(DUENO);
check((await falla(`select planilla_sueldo_poner('${DUENO}', 'fijo', 10, 'USD', '2026-10-01')`)) === "", "7. el Dueño sí puede el suyo");
check((await falla(`select planilla_sueldo_poner('${OTRA}', 'fijo', 10, 'USD', '2026-10-01')`)).includes("empresa"), "12. no se pone sueldo a alguien de otra empresa");
const lista = await q(`select * from planilla_sueldos_lista()`);
// deno-lint-ignore no-explicit-any
const lm = lista.find((x: any) => x.user_id === MIXTO);
check(lista.length === 7 && lm.historial.length === 2 && Number(lm.monto) === 5 && lm.historial[0].nota === "Aumento" && lm.historial[0].por === "Rita RH",
  "la lista de sueldos trae el de hoy y el historial con quién lo cambió");

// 8–9. Pasos
await como(RH);
check((await falla(`select planilla_avanzar(${P}, 'aprobada')`)).includes("no se puede dar"), "8. no se salta de abierta a aprobada");
await q(`select planilla_avanzar(${P}, 'revision')`);
check((await ver()).estado === "revision", "8. RR. HH. la envía a revisión");
check((await falla(`select planilla_avanzar(${P}, 'aprobada')`)).includes("aprobar"), "9. RR. HH. no aprueba");
await como(JEFA);
check((await falla(`select planilla_avanzar(${P}, 'aprobada')`)).includes("sin sueldo"), "6. con alguien sin sueldo no deja aprobar");
await como(RH);
await q(`select planilla_sueldo_poner('${NADA}', 'hora', 3.00, 'USD', '2026-11-01')`);
await como(JEFA);
const HOY = (await q(`select (now() at time zone 'America/Bogota')::date::text d`))[0].d;
check((await falla(`select planilla_avanzar('${HOY}', '${HOY}', 'revision')`)) === "" &&
  (await falla(`select planilla_avanzar('${HOY}', '${HOY}', 'aprobada')`)).includes("no termina"), "9. un período que no ha terminado no se aprueba");
await q(`select planilla_avanzar(${P}, 'aprobada')`);
v = await ver();
check(v.estado === "aprobada" && v.lineas.length === 5 && Number(linea(v, NADA).total) === 6, "8. aprobada: guarda la foto de los 5 (Nora: 2 h × 3 = 6)");

// 10. Lo aprobado no se mueve
await db.exec(`reset role; update horas_dia set a_pagar_seg = 1 where user_id = '${HORA}'; set role authenticated;`);
await como(RH);
check(Number(linea(await ver(), HORA).total) === 69.75, "10. cambian las horas después: lo aprobado no se mueve");
check((await falla(`select planilla_sueldo_poner('${HORA}', 'hora', 9, 'USD', '2026-11-05')`)).includes("ya aprobada"), "10. no se mete un sueldo dentro de una planilla aprobada");
check((await falla(`select planilla_sueldo_poner('${HORA}', 'hora', 9, 'USD', '2026-11-16')`)) === "", "10. …pero sí desde el día siguiente al cierre");
check((await falla(`select planilla_avanzar(${P}, 'abierta')`)).includes("no se puede dar"), "10. una aprobada no vuelve a abierta");

// 11. Congelar y pagar
check((await falla(`select planilla_avanzar(${P}, 'congelada')`)).includes("congelar"), "8. RR. HH. no congela");
await como(JEFA);
check((await falla(`select planilla_avanzar(${P}, 'pagada', '2026-11-17')`)).includes("no se puede dar"), "8. no se paga sin congelar");
await q(`select planilla_avanzar(${P}, 'congelada')`);
check((await falla(`select planilla_avanzar(${P}, 'pagada')`)).includes("fecha"), "11. pagada exige fecha");
await q(`select planilla_avanzar(${P}, 'pagada', '2026-11-17', '  Transferencia del banco ')`);
v = await ver();
check(v.estado === "pagada" && v.pagada_fecha === "2026-11-17" && v.pagada_nota === "Transferencia del banco", "11. pagada: guarda fecha y nota");

// Ajustes de la empresa
check((await q(`select * from planilla_ajustes()`))[0].frecuencia === "quincenal", "ajustes: por defecto dos veces al mes");
await como(RH);
check((await falla(`select planilla_ajustes_poner('mensual', 3, 'cop')`)).includes("aprueba"), "ajustes: RR. HH. no cambia cada cuánto se paga");
await como(DUENO);
await q(`select planilla_ajustes_poner('mensual', 3, 'cop')`);
const aj = (await q(`select * from planilla_ajustes()`))[0];
check(aj.frecuencia === "mensual" && aj.dias_revision === 3 && aj.moneda === "COP", "ajustes: el Dueño los cambia");

// 12. Otra empresa
await como(OTRA);
const vo = await ver();
check(vo.estado === "abierta" && vo.lineas.length === 0, "12. otra empresa no ve nada de esta");
check((await q(`select * from planilla_sueldos_lista()`)).length === 1, "12. …y su lista de sueldos solo trae a su gente");

// 13. Tablas cerradas
await como(DUENO);
for (const t of ["planilla_sueldos", "planilla_periodos", "planilla_lineas", "planilla_config"]) {
  check((await falla(`select * from ${t}`)).includes("permission denied"), `13. nadie lee ${t} directo`);
}
check((await falla(`select * from planilla_calcular('${T}', '2026-11-01', '2026-11-15')`)).includes("permission denied"), "13. el cálculo interno no se llama desde la app");

console.log(ok.map((x) => "✔ " + x).join("\n"));
if (mal.length) { console.error(mal.map((x) => "✘ " + x).join("\n")); Deno.exit(1); }
console.log(`\n${ok.length}/${ok.length} bien`);
