// HOJA DE HORAS (migración 20261209080000_hoja_de_horas.sql) contra un Postgres de
// verdad (PGlite), encima de la planilla (partes 1 y 2).
//
//   npx -y deno run -A --node-modules-dir=none --no-lock supabase/tests/hoja_de_horas.ts
import { PGlite } from "npm:@electric-sql/pglite@0.3";

const MIG = Deno.readTextFileSync(new URL("../migrations/20261208194656_planilla_base.sql", import.meta.url));
const MIG2 = Deno.readTextFileSync(new URL("../migrations/20261208213259_planilla_completa.sql", import.meta.url));
const MIG3 = Deno.readTextFileSync(new URL("../migrations/20261209080000_hoja_de_horas.sql", import.meta.url));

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
const antes = await linea(HORA);

try { await db.exec(MIG3); await db.exec(MIG3); check(true, "1. la migración carga, y dos veces seguidas"); }
catch (e) { console.error(e); Deno.exit(1); }

const igual = await linea(HORA);
check(antes.horas_seg === igual.horas_seg && Number(antes.total) === Number(igual.total) && antes.extra_seg === igual.extra_seg,
  `1. sin ajustes y sin aprobación, la planilla da lo mismo que antes (${igual.horas_seg} s, ${igual.total})`);

await db.exec(`grant usage on schema public, auth to authenticated; grant execute on function auth.uid() to authenticated;
  set role authenticated;`);

// ── Ajustes de la empresa ──
await como(HORA);
const cfg0 = (await q(`select hoja_ajustes_empresa() j`))[0].j;
check(cfg0.aprobacion === false && cfg0.tiempo_a_mano === "pedir" && cfg0.motivo_obligatorio === true && cfg0.motivos.length === 7,
  "2. nace como Kash en Hubstaff: sin aprobación, tiempo a mano con pedido, motivo obligatorio, 7 motivos");
check((await falla(`select hoja_config_poner(true, 'libre', false)`)).includes("No tienes"), "2. una persona cualquiera no cambia los ajustes");
check((await falla(`select * from horas_ajustes`)) !== "" && (await falla(`select * from horas_hojas`)) !== "",
  "2. desde la app nadie lee las tablas directo");

// ── Ver ──
check((await falla(`select hoja_ver('${MIXTO}', ${P})`)).includes("No puedes ver"), "3. Hugo no ve la hoja de otra persona");
const mia = (await q(`select hoja_ver('${HORA}', ${P}) j`))[0].j;
check(mia.dias.length === 15 && mia.gestiono === false, "3. Hugo ve su hoja: 15 días");
const d2 = mia.dias.find((d: { dia: string }) => d.dia === "2026-11-02");
check(d2.guardado_seg === 36000 && d2.total_seg === 36000 && d2.ajustes.length === 0, "3. el 2 nov: 10 h guardadas, sin ajustes");
await como(OTRA);
check((await falla(`select hoja_ver('${HORA}', ${P})`)).includes("No puedes ver"), "3. la dueña de otra empresa no ve nada");

// ── Pedir tiempo (la persona) ──
await como(HORA);
check((await falla(`select hoja_ajuste_poner('${HORA}', '2026-11-09', 7200, null)`)).includes("Falta el motivo"), "4. sin motivo no pasa");
check((await falla(`select hoja_ajuste_poner('${HORA}', '2026-11-09', -600, 'Otro')`)).includes("Solo quien gestiona"), "4. la persona no puede restarse tiempo");
check((await falla(`select hoja_ajuste_poner('${HORA}', (now() + interval '3 days')::date, 600, 'Otro')`)).includes("no ha llegado"), "4. no se agrega tiempo a futuro");
check((await falla(`select hoja_ajuste_poner('${MIXTO}', '2026-11-09', 600, 'Otro')`)).includes("No puedes cambiar"), "4. no se le agrega tiempo a otro");
const pedido = (await q(`select hoja_ajuste_poner('${HORA}', '2026-11-09', 7200, 'Olvidé marcar la entrada', 'Estuve en la visita', '08:00', '10:00') id`))[0].id;
let hoja = (await q(`select hoja_ver('${HORA}', ${P}) j`))[0].j;
let d9 = hoja.dias.find((d: { dia: string }) => d.dia === "2026-11-09");
check(d9.ajustes[0].estado === "pendiente" && d9.total_seg === 0, "4. el pedido queda pendiente y todavía no cuenta");
check((await falla(`select hoja_ajuste_decidir('${pedido}', true)`)).includes("No puedes decidir"), "4. nadie se aprueba lo suyo");

// ── La jefa directa decide ──
await como(JEFA);
check((await q(`select hoja_ver('${HORA}', ${P}) j`))[0].j.gestiono === true, "5. la jefa directa ve la hoja de Hugo");
check((await falla(`select hoja_ver('${MIXTO}', ${P})`)).includes("No puedes ver"), "5. …pero no la de quien no es su gente");
const band = (await q(`select hojas_bandeja(${P}) j`))[0].j;
check(band.length === 1 && band[0].user_id === HORA && band[0].pendientes === 1 && band[0].horas_seg === 201600,
  "5. su bandeja: solo Hugo, 56 h y 1 pedido pendiente");
await q(`select hoja_ajuste_decidir('${pedido}', true, 'Confirmado')`);
check((await falla(`select hoja_ajuste_decidir('${pedido}', false)`)).includes("ya fue decidido"), "5. un pedido se decide una sola vez");
await db.exec(`reset role`);
const con = await linea(HORA);
check(con.horas_seg === antes.horas_seg + 7200, "5. aprobado: la planilla paga 2 h más");
check((await q(`select count(*)::int n from notifications where user_id = '${HORA}' and title like 'Aprobaron tu pedido%'`))[0].n === 1,
  "5. a Hugo le llega el aviso");
await db.exec(`set role authenticated`);

// ── RR. HH. corrige a mano: vale al momento ──
await como(RH);
const resta = (await q(`select hoja_ajuste_poner('${HORA}', '2026-11-02', -3600, 'Corrección de un error') id`))[0].id;
hoja = (await q(`select hoja_ver('${HORA}', ${P}) j`))[0].j;
const d2b = hoja.dias.find((d: { dia: string }) => d.dia === "2026-11-02");
check(d2b.total_seg === 32400 && d2b.ajustes[0].estado === "aprobado" && d2b.ajustes[0].pedido_por_nombre === "Rita RH",
  "6. RR. HH. resta 1 h al 2 nov: vale al momento y queda quién lo hizo");
check((await falla(`select hoja_ajuste_poner('${HORA}', '2026-11-02', -86000, 'Otro')`)).includes("No se puede restar más"), "6. un día no queda en negativo");
check((await falla(`select hoja_ajuste_poner('${HORA}', '2026-11-02', 80000, 'Otro')`)).includes("24 horas"), "6. un día no pasa de 24 h");
check((await falla(`select hoja_ajuste_poner('${RH}', '2026-11-02', 3600, 'Otro')`)) === "" , "6. RR. HH. puede PEDIR tiempo para sí (queda pendiente)");
check((await q(`select hoja_ver('${RH}', ${P}) j`))[0].j.dias.find((d: { dia: string }) => d.dia === "2026-11-02").ajustes[0].estado === "pendiente",
  "6. …y lo suyo no se aprueba solo");
await q(`select hoja_ajuste_quitar('${resta}')`);
hoja = (await q(`select hoja_ver('${HORA}', ${P}) j`))[0].j;
check(hoja.dias.find((d: { dia: string }) => d.dia === "2026-11-02").total_seg === 36000, "6. quitar la corrección devuelve el día a 10 h");
await db.exec(`reset role`);
check((await q(`select estado from horas_ajustes where id = '${resta}'`))[0].estado === "quitado", "6. lo quitado no se borra: queda el rastro");
check((await q(`select a_pagar_seg from horas_dia where user_id = '${HORA}' and dia = '2026-11-02'`))[0].a_pagar_seg === 36000,
  "6. el día guardado (horas_dia) nunca se toca");
await db.exec(`set role authenticated`);

// ── Tiempo a mano: no se permite / entra directo ──
await como(DUENO);
await q(`select hoja_config_poner(false, 'no', true, array['Visita a cliente', 'Otro'])`);
await como(HORA);
check((await falla(`select hoja_ajuste_poner('${HORA}', '2026-11-10', 600, 'Otro')`)).includes("no permite"), "7. con «no se permite», la persona no puede pedir");
check((await q(`select hoja_ajustes_empresa() j`))[0].j.motivos.join() === "Visita a cliente,Otro", "7. la lista de motivos es de la empresa");
await como(DUENO);
await q(`select hoja_config_poner(false, 'libre', true)`);
await como(HORA);
await q(`select hoja_ajuste_poner('${HORA}', '2026-11-10', 1800, 'Otro')`);
check((await q(`select hoja_ver('${HORA}', ${P}) j`))[0].j.dias.find((d: { dia: string }) => d.dia === "2026-11-10").total_seg === 1800,
  "7. con «entra directo», cuenta sin esperar a nadie");

// ── Enviar y aprobar la hoja ──
check((await falla(`select hoja_enviar('2026-11-05')`)).includes("no pide enviar"), "8. con la aprobación apagada no se envía nada");
await como(DUENO);
await q(`select hoja_config_poner(true, 'pedir', true)`);
await db.exec(`reset role`);
check((await linea(HORA)).horas_seg === 0, "8. aprobación encendida y hoja sin aprobar: la planilla no paga esas horas");
await db.exec(`set role authenticated`);
await como(HORA);
check((await falla(`select hoja_enviar((now() at time zone 'America/Bogota')::date)`)).includes("todavía no termina"), "8. no se envía antes de que acabe el período");
const pend = (await q(`select hoja_ajuste_poner('${HORA}', '2026-11-11', 600, 'Otro') id`))[0].id;
check((await falla(`select hoja_enviar('2026-11-05')`)).includes("sin decidir"), "8. con pedidos pendientes no se envía");
await q(`select hoja_ajuste_quitar('${pend}')`);
await q(`select hoja_enviar('2026-11-05')`);
check((await falla(`select hoja_enviar('2026-11-05')`)).includes("ya está enviada"), "8. no se envía dos veces");
check((await falla(`select hoja_ajuste_poner('${HORA}', '2026-11-12', 600, 'Otro')`)).includes("enviada o aprobada"), "8. enviada: queda bloqueada");
check((await falla(`select hoja_decidir('${HORA}', '2026-11-05', true)`)).includes("No puedes decidir"), "8. nadie aprueba su propia hoja");
await q(`select hoja_retirar('2026-11-05')`);
check((await falla(`select hoja_ajuste_poner('${HORA}', '2026-11-12', 600, 'Otro')`)) === "", "8. al retirarla se puede volver a pedir tiempo");
await como(JEFA);
await q(`select hoja_ajuste_decidir((select j->>'id' from (select jsonb_array_elements(d->'ajustes') j from (select jsonb_array_elements(hoja_ver('${HORA}', ${P})->'dias') d) x) y where j->>'estado' = 'pendiente' limit 1)::uuid, false, 'No aplica')`);
check((await falla(`select hoja_decidir('${HORA}', '2026-11-05', true)`)).includes("no está enviada"), "8. no se aprueba una hoja que no está enviada");
await como(HORA);
await q(`select hoja_enviar('2026-11-05')`);
await como(RH);
check((await falla(`select hoja_ajuste_poner('${HORA}', '2026-11-03', 600, 'Otro')`)).includes("enviada o aprobada"), "9. enviada: ni RR. HH. la cambia sin devolverla");
await como(JEFA);
await q(`select hoja_decidir('${HORA}', '2026-11-05', true)`);
await db.exec(`reset role`);
check((await linea(HORA)).horas_seg === antes.horas_seg + 7200 + 1800, "9. aprobada: la planilla paga las horas con sus ajustes");
check((await linea(MIXTO))?.horas_seg === 0, "9. quien no envió su hoja sigue en 0");
await db.exec(`set role authenticated`);
await como(HORA);
check((await falla(`select hoja_retirar('2026-11-05')`)).includes("No hay una hoja enviada"), "9. aprobada ya no se puede retirar");
await como(JEFA);
await q(`select hoja_decidir('${HORA}', '2026-11-05', false, 'Falta el martes')`);
const fin = (await q(`select hoja_ver('${HORA}', ${P}) j`))[0].j;
check(fin.hojas[0].estado === "negada" && fin.hojas[0].nota === "Falta el martes" && fin.dias.every((d: { bloqueado: boolean }) => !d.bloqueado),
  "9. negar una aprobada la vuelve a abrir, con la nota");
await db.exec(`reset role`);
check((await q(`select count(*)::int n from horas_ajustes where user_id = '${HORA}' and estado = 'aprobado'`))[0].n === 2,
  "9. negar no borra el tiempo");
check((await q(`select count(*)::int n from notifications where user_id = '${HORA}' and title in ('Aprobaron tu hoja de horas', 'Te devolvieron la hoja de horas')`))[0].n === 2,
  "9. a Hugo le avisan cuando se aprueba y cuando se devuelve");

for (const m of ok) console.log("✔", m);
for (const m of mal) console.log("✘", m);
console.log(`\n${ok.length} bien, ${mal.length} mal`);
Deno.exit(mal.length ? 1 : 0);
