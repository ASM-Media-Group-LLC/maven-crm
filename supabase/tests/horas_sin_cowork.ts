// HORAS DE QUIEN NO TRABAJA EN COWORK (migración 20261209070000_horas_sin_cowork.sql),
// probado contra un Postgres de verdad (PGlite), encima de la fase 1.
//
//   npx -y deno run -A --node-modules-dir=none --no-lock supabase/tests/horas_sin_cowork.ts
//
// Escenarios:
//   1. Quien SÍ trabaja en Cowork: la misma cuenta de Argos de antes (regla v1).
//   2. Sin Cowork, con horario: paga lo marcado dentro del horario.
//   3. Sin Cowork, con pausa: la comida dentro del cupo se paga; lo de más se descuenta.
//   4. Sin Cowork, marcó antes y después del horario: lo de afuera no cuenta.
//   5. Sin Cowork y sin horario: paga todo lo marcado (antes: 0).
//   6. Sin Cowork, dos tramos en el día: se suman.
//   7. Sin Cowork y faltó: «falto», 0.
//   8. Lo ya guardado con la regla vieja no se mueve.
//   9. Desde la app nadie puede llamar la cuenta.
import { PGlite } from "npm:@electric-sql/pglite@0.3";

const BASE = Deno.readTextFileSync(new URL("../migrations/20261206163902_horas_dia_guardado.sql", import.meta.url));
const MIG = Deno.readTextFileSync(new URL("../migrations/20261209070000_horas_sin_cowork.sql", import.meta.url));

const ok: string[] = [], mal: string[] = [];
const check = (c: boolean, m: string) => (c ? ok : mal).push(m);

const T = "30869615-f579-4981-8a1f-dbebc61eae2d";
const ANA = "a0000000-0000-0000-0000-000000000001"; // a tiempo
const BETO = "b0000000-0000-0000-0000-000000000002"; // tarde
const CIRO = "c0000000-0000-0000-0000-000000000003"; // faltó
const DANI = "d0000000-0000-0000-0000-000000000004"; // sin horario, trabajó
const EVA = "e0000000-0000-0000-0000-000000000005"; // no registra horas
const FER = "f0000000-0000-0000-0000-000000000006"; // revisión pendiente
const DIA = "2026-11-20"; // viernes ya pasado
const H = (hhmm: string) => `'${DIA} ${hhmm}-05'::timestamptz`;

const ESQUEMA = `
create role authenticated; create role anon; create role service_role;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table public.tenant_members (user_id uuid, tenant_id uuid, created_at timestamptz default now());
create table public.turno_marcas (user_id uuid, inicio timestamptz, fin timestamptz, cierre text);
create table public.horario_revisiones (user_id uuid, dia date, estado text);
create table public.no_registra (user_id uuid);
create table public.sin_cowork (user_id uuid);
create table public.cowork_breaks (user_id uuid, kind text, started_at timestamptz, ended_at timestamptz);
create function public.debe_estar_en_cowork(_u uuid) returns boolean language sql as $$ select not exists(select 1 from public.sin_cowork s where s.user_id = _u) $$;
create function public.argos_pausas_de(_u uuid) returns table(modalidad_id uuid, nombre text, comida_min int, bano_min int, origen text)
  language sql as $$ select null::uuid, 'x', 30, 10, 'x' $$;
create table public.turnos (user_id uuid, dia date, inicio timestamptz, fin timestamptz);
create table public.gracia (user_id uuid, dia date, conectado_seg int, trabajo_seg int, pausa_seg int, sin_pantalla_seg int,
  sin_camara_seg int, descuento_seg int, a_pagar_seg int);
create function public.puede_vigilar_a(_a uuid, _b uuid) returns boolean language sql as $$ select false $$;
create function public.tolerancia_de(_u uuid) returns int language sql as $$ select 5 $$;
create function public.jornada_config_de(_u uuid) returns table(configurada boolean, registra_horas boolean, registra_comida boolean, registra_bano boolean)
  language sql as $$ select true, not exists(select 1 from public.no_registra n where n.user_id = _u), true, true $$;
create function public.turno_del_dia(_u uuid, _d date) returns table(inicio timestamptz, fin timestamptz)
  language sql as $$ select t.inicio, t.fin from public.turnos t where t.user_id = _u and t.dia = _d $$;
create function public.horario_marcas_del_dia(_u uuid, _d date) returns table(inicio timestamptz, fin timestamptz, abierta boolean, cierre text)
  language sql as $$ select m.inicio, coalesce(m.fin, now()), m.fin is null, m.cierre from public.turno_marcas m
    where m.user_id = _u and (m.inicio at time zone 'America/Bogota')::date = _d order by m.inicio $$;
create function public.argos_gracia_calculo(_u uuid, _d date, _hasta timestamptz default now())
  returns table(inicio timestamptz, fin timestamptz, conectado_seg int, trabajo_seg int, pausa_seg int, sin_pantalla_seg int,
    sin_camara_seg int, gracia_pantalla_min int, gracia_camara_min int, extra_pantalla_min int, extra_camara_min int,
    descuento_seg int, a_pagar_seg int, ensayo boolean)
  language sql as $$ select null::timestamptz, null::timestamptz, g.conectado_seg, g.trabajo_seg, g.pausa_seg, g.sin_pantalla_seg,
    g.sin_camara_seg, 0, 0, 0, 0, g.descuento_seg, g.a_pagar_seg, false from public.gracia g where g.user_id = _u and g.dia = _d $$;
insert into auth.users values ('${ANA}'), ('${BETO}'), ('${CIRO}'), ('${DANI}'), ('${EVA}'), ('${FER}');
insert into public.tenant_members (user_id, tenant_id) values ('${ANA}', '${T}'), ('${BETO}', '${T}'), ('${CIRO}', '${T}'),
  ('${DANI}', '${T}'), ('${EVA}', '${T}'), ('${FER}', '${T}');
insert into public.sin_cowork values ('${BETO}'), ('${CIRO}'), ('${DANI}'), ('${EVA}'), ('${FER}');
insert into public.turnos values
  ('${ANA}', '${DIA}', ${H("08:00")}, ${H("16:00")}), ('${BETO}', '${DIA}', ${H("08:00")}, ${H("16:00")}),
  ('${CIRO}', '${DIA}', ${H("08:00")}, ${H("16:00")}), ('${EVA}', '${DIA}', ${H("08:00")}, ${H("16:00")}),
  ('${FER}', '${DIA}', ${H("08:00")}, ${H("16:00")});
insert into public.turno_marcas values
  ('${ANA}', ${H("08:00")}, ${H("16:00")}, 'persona'),
  ('${BETO}', ${H("08:00")}, ${H("16:00")}, 'persona'),
  ('${CIRO}', ${H("07:00")}, ${H("18:00")}, 'persona'),
  ('${DANI}', ${H("10:00")}, ${H("12:30")}, 'persona'),
  ('${EVA}', ${H("08:00")}, ${H("11:00")}, 'persona'), ('${EVA}', ${H("12:00")}, ${H("15:00")}, 'persona');
insert into public.cowork_breaks values
  ('${BETO}', 'almuerzo', ${H("12:00")}, ${H("12:50")}),
  ('${BETO}', 'bano', ${H("10:00")}, ${H("10:05")});
insert into public.gracia values ('${ANA}', '${DIA}', 28800, 27000, 1800, 0, 0, 0, 28800);
`;

const db = new PGlite();
await db.exec(ESQUEMA);
await db.exec(BASE);
// deno-lint-ignore no-explicit-any
const q = async (s: string): Promise<any[]> => (await db.query(s)).rows;
const fila = async (u: string, d = DIA) => (await q(`select * from horas_dia where user_id = '${u}' and dia = '${d}'`))[0];

// Un día ya guardado con la regla vieja (Beto en cero), de ANTES de la migración.
const AYER = "2026-11-19";
await db.exec(`insert into turnos values ('${BETO}', '${AYER}', '${AYER} 08:00-05', '${AYER} 16:00-05');
  insert into turno_marcas values ('${BETO}', '${AYER} 08:00-05', '${AYER} 16:00-05', 'persona');`);
await q(`select horas_cerrar_dia('${AYER}')`);
check((await fila(BETO, AYER))?.a_pagar_seg === 0, "antes de la migración: a Beto (sin Cowork) le salían 0 horas");

try { await db.exec(MIG); check(true, "la migración carga"); } catch (e) { console.error(e); Deno.exit(1); }
await q(`select horas_cerrar_dia('${DIA}')`);
await q(`select horas_cerrar_dia('${AYER}')`);

const a = await fila(ANA);
check(a?.a_pagar_seg === 28800 && a.trabajo_seg === 27000 && a.regla === "v1", "1. Ana (Cowork): la cuenta de Argos, sin cambios");

const b = await fila(BETO);
// 8 h marcadas; almuerzo 50 min (cupo 30 → 20 sin pagar); baño 5 min (cupo 10 → pagado).
check(b?.conectado_seg === 28800, "2. Beto: 8 h marcadas dentro del horario");
check(b?.pausa_seg === 3300 && b.descuento_seg === 1200, "3. Beto: 55 min de pausa, 20 min de más se descuentan");
check(b?.a_pagar_seg === 27600 && b.trabajo_seg === 25500, "3. Beto: a pagar 7 h 40; trabajando 7 h 05");
check(b?.regla === "v2-sin-cowork" && b.estado === "a_tiempo", "2. Beto: a tiempo, con la regla nueva anotada");

const c = await fila(CIRO);
check(c?.a_pagar_seg === 28800 && c.conectado_seg === 28800, "4. Ciro marcó de 7 a 18: solo cuentan las 8 h del horario");

const d = await fila(DANI);
check(d?.estado === "sin_horario" && d.a_pagar_seg === 9000 && d.conectado_seg === 9000 && d.regla === "v2-sin-cowork",
  "5. Dani, sin horario: se pagan sus 2 h 30 (antes 0)");

const e = await fila(EVA);
check(e?.a_pagar_seg === 21600 && e.conectado_seg === 21600, "6. Eva: dos tramos de 3 h suman 6 h");

const f = await fila(FER);
check(f?.estado === "falto" && f.a_pagar_seg === 0 && f.conectado_seg === 0, "7. Fer no vino: faltó, 0");

check((await fila(BETO, AYER))?.a_pagar_seg === 0 && (await fila(BETO, AYER)).regla === "v1", "8. el día ya guardado de Beto no se mueve");

await db.exec(`grant usage on schema public, auth to authenticated; set role authenticated;`);
let corrio = true;
try { await q(`select * from horas_sin_cowork_calculo('${BETO}', '${DIA}', null, null)`); } catch { corrio = false; }
check(!corrio, "9. desde la app no se puede llamar la cuenta");
corrio = true;
try { await q(`select horas_cerrar_dia('${DIA}')`); } catch { corrio = false; }
check(!corrio, "9. desde la app no se puede cerrar días");
await db.exec(`reset role`);

for (const m of ok) console.log("✔", m);
for (const m of mal) console.log("✘", m);
console.log(`\n${ok.length} bien, ${mal.length} mal`);
Deno.exit(mal.length ? 1 : 0);
