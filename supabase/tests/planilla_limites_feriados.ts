// PLANILLA pieza 3: límites, hora doble y feriados (20261209090000) contra un Postgres
// de verdad (PGlite), encima de la planilla y la hoja de horas.
//
//   npx -y deno run -A --node-modules-dir=none --no-lock supabase/tests/planilla_limites_feriados.ts
import { PGlite } from "npm:@electric-sql/pglite@0.3";

const MIG = Deno.readTextFileSync(new URL("../migrations/20261208194656_planilla_base.sql", import.meta.url));
const MIG2 = Deno.readTextFileSync(new URL("../migrations/20261208213259_planilla_completa.sql", import.meta.url));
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
await db.exec(MIG3);
const antes = await linea(HORA);
const antesFijo = await linea(FIJO);

try { await db.exec(MIG4); await db.exec(MIG4); check(true, "1. la migración carga, y dos veces seguidas"); }
catch (e) { console.error(e); Deno.exit(1); }

// deno-lint-ignore no-explicit-any
const cuadra = (l: any, m: string) => check(l.total === null || Math.abs(l.partes.reduce((a: number, p: { valor: number }) => a + Number(p.valor), 0) - Number(l.total)) < 0.005, `las partes suman el total (${m})`);
// deno-lint-ignore no-explicit-any
const parte = (l: any, que: string) => l.partes.find((p: { que: string }) => p.que === que);

let h = await linea(HORA), f = await linea(FIJO);
// HORA: domingo 1 = 6 h; lunes 2 a viernes 6 = 10 h c/u → 56 h × 10 = 560.
check(h.horas_seg === antes.horas_seg && Number(h.total) === 560 && Number(antes.total) === 560 && h.extra_seg === 0 && JSON.stringify(h.partes) === JSON.stringify(antes.partes),
  `1. sin reglas nuevas, quien cobra por hora sale igual que antes (${h.total})`);
check(Number(f.total) === Number(antesFijo.total) && f.faltas === 2, "1. …y el sueldo fijo también");

// 2. Hora doble: extra desde 8 h (×1,5) y doble desde 9 h (×2).
await como(DUENO);
await q(`select planilla_reglas_poner('dia', 8, 1.5, false)`);
await q(`select planilla_reglas_mas_poner(9, 2, 1, 'avisar')`);
h = await linea(HORA); cuadra(h, "hora doble");
// 46 h normales = 460; 5 h extra × 15 = 75; 5 h dobles × 20 = 100 → 635
check(Number(h.total) === 635 && h.extra_seg === 36000 && parte(h, "extra").seg === 18000 && parte(h, "doble").seg === 18000 && Number(parte(h, "doble").valor) === 100,
  `2. día de 10 h: 8 normales, 1 extra ×1,5 y 1 doble ×2 → 635 (salió ${h.total})`);
await q(`select planilla_reglas_mas_poner(6, 2, 1, 'avisar')`);
h = await linea(HORA); cuadra(h, "doble mal puesta");
check(Number(h.total) === r2(46 * 10 + 10 * 20) && !parte(h, "extra"), `2. si la doble empieza antes que la extra, lo que pasa de la extra va todo doble y nada se paga dos veces (salió ${h.total})`);
await q(`select planilla_reglas_poner('semana', 44, 1.5, false)`);
h = await linea(HORA);
check(!parte(h, "doble") && h.extra_seg === 28800, "2. con la extra por semana no hay hora doble");
await q(`select planilla_reglas_poner('no', 8, 1.5, false)`);
await q(`select planilla_reglas_mas_poner(null, 2, 1, 'avisar')`);

// 3. Topes.
await como(RH);
await q(`select planilla_limite_poner(null, 44, null)`);
h = await linea(HORA);
check(Number(h.total) === 560 && !parte(h, "sobre_limite"), "3. con «avisar», pasar el tope no quita nada del pago");
let pas = await q(`select * from planilla_limites_pasados('2026-11-01', '2026-11-15') where user_id = '${HORA}' order by dia`);
check(pas.length === 2 && pas[0].que === "semana" && pas[0].horas_seg === 46 * 3600 && pas[1].horas_seg === 50 * 3600 && pas[0].limite_seg === 44 * 3600,
  `3. RR. HH. ve quién pasó el tope de la semana, mirando la semana entera (${pas.length})`);
check((await falla(`select planilla_reglas_mas_poner(null, 2, 1, 'no_pagar')`)).includes("aprueba"), "3. qué pasa al pasar el tope lo decide quien aprueba la planilla, no quien solo la gestiona");
await como(DUENO);
await q(`select planilla_reglas_mas_poner(null, 2, 1, 'no_pagar')`);
h = await linea(HORA); cuadra(h, "tope semana");
// semana 26 oct–1 nov: 40 h antes del período → del domingo se pagan 4 de 6. Semana 2–8: 44 de 50.
check(h.horas_seg === 48 * 3600 && Number(h.total) === 480 && parte(h, "sobre_limite").seg === 8 * 3600 && Number(parte(h, "sobre_limite").valor) === 0,
  `3. con «no pagar»: 48 h pagadas y 8 h a la vista sin pago (salió ${h.horas_seg / 3600} h, ${h.total})`);
await q(`select planilla_reglas_poner('semana', 40, 1.5, false)`);
h = await linea(HORA); cuadra(h, "tope + extra");
// La extra se cuenta sobre lo que sí se paga: semana 1 → 44 pagadas, 4 extra (todas el domingo); semana 2 → 4 extra.
check(h.extra_seg === 8 * 3600 && Number(h.total) === r2(40 * 10 + 8 * 15), `3. la extra se cuenta sobre lo pagado, no sobre lo recortado (salió ${h.total})`);
await q(`select planilla_reglas_poner('no', 8, 1.5, false)`);
await como(RH);
await q(`select planilla_limite_poner('${HORA}', null, 9)`);
h = await linea(HORA); cuadra(h, "tope día");
check(h.horas_seg === 51 * 3600 && parte(h, "sobre_limite").seg === 5 * 3600, `3. el tope de la persona manda sobre el de la empresa: 9 h al día → 51 h (salió ${h.horas_seg / 3600})`);
pas = await q(`select * from planilla_limites_pasados('2026-11-01', '2026-11-15') where user_id = '${HORA}'`);
check(pas.length === 5 && pas.every((p) => p.que === "dia" && p.limite_seg === 32400), "3. …y la lista muestra los 5 días pasados");
check((await falla(`select planilla_limite_poner('${OTRA}', 40, null)`)).includes("no es de tu empresa"), "3. no se le pone tope a gente de otra empresa");
check((await falla(`select planilla_limite_poner(null, 200, null)`)).includes("Revisa"), "3. un tope imposible no entra");
await q(`select planilla_limite_poner('${HORA}', null, null)`);
await q(`select planilla_limite_poner(null, null, null)`);
check((await q(`select count(*)::int n from planilla_limites`))[0].n === 0, "3. sin horas, el tope se quita");
h = await linea(HORA);
check(Number(h.total) === 560, "3. sin topes vuelve a pagar todo");
await como(DUENO); await q(`select planilla_reglas_mas_poner(null, 2, 1, 'avisar')`);

// 4. Feriados.
await como(RH);
const idF = (await q(`select planilla_feriado_poner('2026-11-02', 'Todos los Santos', false, true, 8) id`))[0].id;
h = await linea(HORA); cuadra(h, "feriado pagado");
check(Number(h.total) === 640 && Number(parte(h, "feriado").valor) === 80 && parte(h, "feriado").nombre === "Todos los Santos" && h.horas_seg === 56 * 3600,
  `4. feriado pagado: 8 h más a su tarifa, aparte de lo trabajado (salió ${h.total})`);
check((await linea(NADA)).total === null, "4. a quien no tiene sueldo no se le inventa pago por el feriado");
f = await linea(FIJO);
check(Number(f.total) === Number(antesFijo.total) && !parte(f, "feriado"), "4. el sueldo fijo no cobra el feriado aparte");
await como(DUENO); await q(`select planilla_reglas_poner('dia', 8, 1.5, false)`); await q(`select planilla_reglas_mas_poner(null, 2, 2, 'avisar')`);
h = await linea(HORA); cuadra(h, "feriado trabajado");
// lunes 2 (feriado, 10 h × 2 = 200, sin extra); mar–vie: 8 h + 2 extra c/u; domingo 6 h.
check(Number(parte(h, "feriado_trabajado").valor) === 200 && h.extra_seg === 8 * 3600 && Number(h.total) === r2(38 * 10 + 8 * 15 + 200 + 80),
  `4. feriado trabajado ×2: todo el día al doble y no cuenta además como extra (salió ${h.total})`);
await q(`select planilla_reglas_poner('no', 8, 1.5, true)`); await q(`select planilla_reglas_mas_poner(null, 2, 1, 'avisar')`);
f = await linea(FIJO);
check(f.faltas === 2 && Number(f.total) === 1800000 - 240000, "4. fijo con dos faltas descuenta dos días…");
await como(RH);
await q(`select planilla_feriado_poner('2025-11-04', 'Fiesta de la ciudad', true, false, 0)`);
f = await linea(FIJO); h = await linea(HORA);
check(f.faltas === 1 && Number(f.total) === 1800000 - 120000, `4. …pero faltar en feriado no es falta («cada año» vale también este año) (salió ${f.faltas})`);
check(Number(h.total) === 640, "4. un feriado no pagado no suma horas");
check((await q(`select count(*)::int n from planilla_feriados_en('${T}', '2024-01-01', '2024-12-31')`))[0].n === 0, "4. «cada año» no vale para años anteriores al suyo");
await q(`select planilla_feriado_poner('2024-02-29', 'Bisiesto', true, false, 0)`);
check((await q(`select dia::text from planilla_feriados_en('${T}', '2025-01-01', '2025-12-31') where nombre = 'Bisiesto'`))[0].dia === "2025-02-28", "4. un 29 de febrero «cada año» cae el 28 en los años cortos");
await q(`select planilla_feriado_poner('2026-11-02', 'Día de los Santos', false, true, 4)`);
check((await q(`select count(*)::int n from planilla_feriados where dia = '2026-11-02'`))[0].n === 1 && Number(parte(await linea(HORA), "feriado").valor) === 40, "4. poner otra vez el mismo día lo corrige, no lo duplica");
check((await falla(`select planilla_feriado_poner('2026-11-09', 'X', false, true, 8)`)).includes("Revisa"), "4. un feriado sin nombre no entra");
const r = (await q(`select planilla_reglas_mas() r`))[0].r;
check(r.feriados.length === 3 && r.limite_accion === "avisar" && r.puedo_reglas === false && r.limites.length === 0, "4. la pantalla recibe reglas, topes y feriados");
await q(`select planilla_feriado_quitar('${idF}')`);
check(!parte(await linea(HORA), "feriado"), "4. quitar el feriado quita su pago");

// 5. Permisos y otras empresas.
await como(HORA);
check((await q(`select planilla_reglas_mas() r`))[0].r === null, "5. quien no gestiona la planilla no ve las reglas");
check((await falla(`select planilla_limite_poner(null, 40, null)`)).includes("permiso"), "5. …ni pone topes");
check((await falla(`select planilla_feriado_poner('2026-11-09', 'Mi feriado', false, true, 8)`)).includes("permiso"), "5. …ni feriados");
check((await q(`select * from planilla_limites_pasados('2026-11-01', '2026-11-15')`)).length === 0, "5. …ni ve quién pasó el tope");
await como(OTRA);
check((await q(`select planilla_reglas_mas() r`))[0].r.feriados.length === 0, "5. otra empresa no ve los feriados de esta");
await q(`select planilla_feriado_poner('2026-11-05', 'Feriado ajeno', false, true, 8)`);
await q(`select planilla_limite_poner(null, 1, null)`); await q(`select planilla_reglas_mas_poner(null, 2, 3, 'no_pagar')`);
check(Number((await linea(HORA)).total) === 560, "5. las reglas de otra empresa no tocan el pago de esta");
for (const fn of ["planilla_limite_de(uuid, uuid)", "planilla_feriados_en(uuid, date, date)", "planilla_calcular(uuid, date, date)"]) {
  check((await q(`select has_function_privilege('authenticated', 'public.${fn}', 'execute') p`))[0].p === false, `5. ${fn.split("(")[0]} no se llama desde la app`);
}
for (const fn of ["planilla_reglas_mas()", "planilla_limite_poner(uuid, numeric, numeric)", "planilla_feriado_poner(date, text, boolean, boolean, numeric)", "planilla_limites_pasados(date, date)"]) {
  check((await q(`select has_function_privilege('anon', 'public.${fn}', 'execute') p`))[0].p === false, `5. ${fn.split("(")[0]} cerrada a quien no tiene sesión`);
}

for (const m of ok) console.log("  ✓ " + m);
for (const m of mal) console.log("  ✗ " + m);
console.log(`\n${ok.length} bien, ${mal.length} mal`);
if (mal.length) Deno.exit(1);
