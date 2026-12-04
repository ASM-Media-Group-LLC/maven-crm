// HORARIOS Y HORAS · FASE 1 (migración 20261204180000_horas_dia_guardado.sql), probado
// contra un Postgres de verdad (PGlite). Las funciones de prod que la migración lee
// (turno_del_dia, horario_marcas_del_dia, argos_gracia_calculo…) van en chico.
//
//   npx -y deno run -A --node-modules-dir=none --no-lock supabase/tests/horas_dia_guardado.ts
//
// Escenarios:
//   1. Llegó a tiempo: fila con las horas de Argos.
//   2. Llegó tarde (más que su tolerancia): «tarde» con los minutos.
//   3. No vino: «falto».
//   4. Sin horario y trabajó: «sin_horario»; sin horario y no trabajó: nada.
//   5. Turno que no ha terminado, o abierto: no se cierra.
//   6. Con revisión pendiente: espera; al decidirse, se cierra.
//   7. Quien no registra horas: nada.
//   8. Lo guardado no se mueve aunque cambien los datos.
//   9. Nadie de la app puede escribir; cada quien ve lo suyo.
import { PGlite } from "npm:@electric-sql/pglite@0.3";

const MIG = Deno.readTextFileSync(new URL("../migrations/20261204180000_horas_dia_guardado.sql", import.meta.url));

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
insert into public.no_registra values ('${EVA}');
insert into public.turnos values
  ('${ANA}', '${DIA}', ${H("08:00")}, ${H("16:00")}), ('${BETO}', '${DIA}', ${H("08:00")}, ${H("16:00")}),
  ('${CIRO}', '${DIA}', ${H("08:00")}, ${H("16:00")}), ('${EVA}', '${DIA}', ${H("08:00")}, ${H("16:00")}),
  ('${FER}', '${DIA}', ${H("08:00")}, ${H("16:00")});
insert into public.turno_marcas values
  ('${ANA}', ${H("08:03")}, ${H("16:01")}, 'persona'), ('${BETO}', ${H("08:22")}, ${H("16:05")}, 'persona'),
  ('${DANI}', ${H("10:00")}, ${H("12:30")}, 'persona'), ('${EVA}', ${H("08:00")}, ${H("16:00")}, 'persona'),
  ('${FER}', ${H("08:00")}, ${H("18:00")}, 'persona');
insert into public.gracia values
  ('${ANA}', '${DIA}', 28700, 26000, 1800, 300, 120, 0, 27000),
  ('${BETO}', '${DIA}', 27500, 25000, 1800, 0, 0, 600, 24400),
  ('${FER}', '${DIA}', 36000, 34000, 1800, 0, 0, 0, 28800);
insert into public.horario_revisiones values ('${FER}', '${DIA}', 'pendiente');
`;

const db = new PGlite();
await db.exec(ESQUEMA);
try {
  await db.exec(MIG);
  check(true, "la migración carga (sin pg_cron se salta el horario)");
} catch (e) {
  console.error(e);
  Deno.exit(1);
}
// deno-lint-ignore no-explicit-any
const q = async (s: string): Promise<any[]> => (await db.query(s)).rows;
const fila = async (u: string, d = DIA) => (await q(`select * from horas_dia where user_id = '${u}' and dia = '${d}'`))[0];

const n1 = (await q(`select horas_cerrar_dia('${DIA}') n`))[0].n;
check(n1 === 4, `se guardaron 4 filas (Ana, Beto, Ciro, Dani) — salieron ${n1}`);

const a = await fila(ANA);
check(a?.estado === "a_tiempo" && a.tarde_min === 0 && a.a_pagar_seg === 27000 && a.trabajo_seg === 26000,
  "1. Ana: a tiempo (3 min dentro de la tolerancia) y las horas de Argos");
check(a?.horario_inicio && a.entrada && a.regla === "v1", "1. guarda horario, entrada y la versión de la regla");

const b = await fila(BETO);
check(b?.estado === "tarde" && b.tarde_min === 22 && b.descuento_seg === 600, "2. Beto: tarde 22 min, con su descuento");

const c = await fila(CIRO);
check(c?.estado === "falto" && c.entrada === null && c.a_pagar_seg === 0, "3. Ciro: faltó, 0 a pagar");

const d = await fila(DANI);
check(d?.estado === "sin_horario" && d.conectado_seg === 9000 && d.horario_inicio === null, "4. Dani: sin horario, 2 h 30 de conexión");
await db.exec(`delete from turno_marcas where user_id = '${DANI}'; delete from horas_dia where user_id = '${DANI}';`);
await q(`select horas_cerrar_dia('${DIA}')`);
check(!(await fila(DANI)), "4. sin horario y sin marcas: no se guarda nada");

check(!(await fila(EVA)), "7. Eva no registra horas: nada");
check(!(await fila(FER)), "6. Fer tiene revisión pendiente: espera");
await db.exec(`update horario_revisiones set estado = 'bien'`);
await q(`select horas_cerrar_dia('${DIA}')`);
check((await fila(FER))?.a_pagar_seg === 28800, "6. decidida la revisión: Fer se cierra");

// 5. Hoy: turno que no ha terminado, y otro con la marca abierta.
const HOY = (await q(`select (now() at time zone 'America/Bogota')::date::text d`))[0].d;
await db.exec(`insert into turnos values ('${ANA}', '${HOY}', now() - interval '1 hour', now() + interval '3 hours'),
  ('${BETO}', '${HOY}', now() - interval '10 hours', now() - interval '3 hours');
  insert into turno_marcas values ('${ANA}', now() - interval '1 hour', null, null), ('${BETO}', now() - interval '10 hours', null, null);`);
await q(`select horas_cerrar_dia('${HOY}')`);
check(!(await fila(ANA, HOY)), "5. turno que no ha terminado: no se cierra");
check(!(await fila(BETO, HOY)), "5. turno terminado pero con la salida sin marcar: espera");

// 8. Lo guardado no se mueve.
await db.exec(`update gracia set a_pagar_seg = 1 where user_id = '${ANA}'`);
await q(`select horas_cerrar_dia('${DIA}')`);
check((await fila(ANA))?.a_pagar_seg === 27000, "8. cambiar los datos después no cambia el día guardado");

// Repaso de los últimos días no revienta.
await q(`select horas_cerrar_ultimos(8)`);
check(true, "horas_cerrar_ultimos corre");

// 9. Permisos.
await db.exec(`grant select on horas_dia to authenticated; grant usage on schema public, auth to authenticated;
  grant execute on function auth.uid() to authenticated;`);
await db.exec(`set role authenticated; select set_config('test.uid', '${ANA}', false);`);
const vistas = await q(`select user_id from horas_dia`);
check(vistas.length === 1 && vistas[0].user_id === ANA, "9. Ana ve solo su fila");
let escribio = true;
try { await db.exec(`insert into horas_dia (user_id, dia, estado) values ('${ANA}', '2026-11-21', 'a_tiempo')`); } catch { escribio = false; }
check(!escribio, "9. desde la app no se puede escribir");
let corrio = true;
try { await q(`select horas_cerrar_dia('${DIA}')`); } catch { corrio = false; }
check(!corrio, "9. desde la app no se puede cerrar días");
await db.exec(`reset role`);

for (const m of ok) console.log("✔", m);
for (const m of mal) console.log("✘", m);
console.log(`\n${ok.length} bien, ${mal.length} mal`);
Deno.exit(mal.length ? 1 : 0);
