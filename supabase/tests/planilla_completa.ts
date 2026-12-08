// PLANILLA · PARTE 2 (migración 20261208213259_planilla_completa.sql) contra un Postgres
// de verdad (PGlite), encima de la parte 1.
//
//   npx -y deno run -A --node-modules-dir=none --no-lock supabase/tests/planilla_completa.ts
//
// «Que cuadre»: en TODAS las líneas de TODOS los escenarios, la suma de las partes es
// el total, y las horas de la línea son las de horas_dia.
import { PGlite } from "npm:@electric-sql/pglite@0.3";

const MIG = Deno.readTextFileSync(new URL("../migrations/20261208194656_planilla_base.sql", import.meta.url));
const MIG2 = Deno.readTextFileSync(new URL("../migrations/20261208213259_planilla_completa.sql", import.meta.url));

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
try {
  await db.exec(MIG);
  await db.exec(MIG2);
  await db.exec(MIG2);
  check(true, "1. la parte 2 carga encima de la parte 1, y dos veces seguidas");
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
const r2 = (n: number) => Math.round(n * 100) / 100;

check((await q(`select clave from posiciones_funciones_catalogo() where clave like 'N:planilla.%'`)).length === 3
  && (await q(`select posicion_clave_valida('N:planilla.mia') v, posicion_clave_es_mando('N:planilla.mia') m`))[0].v === true,
  "1. N:planilla.mia entra al catálogo y es válida");
check((await q(`select posicion_clave_es_mando('N:planilla.mia') m`))[0].m === false, "1. …y NO es poder de mando (es lo de uno mismo)");

// Las horas de verdad, antes de cerrar las tablas a la sesión.
const horasReales = new Map<string, number>((await q(
  `select user_id, sum(a_pagar_seg)::int s from horas_dia where dia between '2026-11-01' and '2026-11-15' group by 1`)).map((x) => [x.user_id, x.s]));

await db.exec(`grant usage on schema public, auth to authenticated; grant execute on function auth.uid() to authenticated;
  set role authenticated;`);

const P = `'2026-11-01', '2026-11-15'`;
// deno-lint-ignore no-explicit-any
const linea = (v: any, u: string) => v.lineas.find((l: any) => l.user_id === u);
const ver = async () => (await q(`select planilla_ver(${P}) v`))[0].v;
let cuadres = 0;
// deno-lint-ignore no-explicit-any
const cuadra = (v: any, donde: string) => {
  // deno-lint-ignore no-explicit-any
  for (const l of v.lineas as any[]) {
    // deno-lint-ignore no-explicit-any
    const suma = r2((l.partes as any[]).reduce((s, p) => s + Number(p.valor), 0));
    if (l.total != null && suma !== r2(Number(l.total))) mal.push(`CUADRE ${donde}: ${l.nombre} partes ${suma} ≠ total ${l.total}`);
    if (l.total != null && Number(l.total) < 0) mal.push(`CUADRE ${donde}: ${l.nombre} total negativo`);
    if ((horasReales.get(l.user_id) ?? 0) !== l.horas_seg) mal.push(`CUADRE ${donde}: ${l.nombre} horas ${l.horas_seg} ≠ horas_dia ${horasReales.get(l.user_id) ?? 0}`);
    // deno-lint-ignore no-explicit-any
    const segPartes = (l.partes as any[]).filter((p) => p.que === "horas" || p.que === "extra").reduce((s, p) => s + p.seg, 0);
    if (l.tipo === "hora" && !l.falta && segPartes !== l.horas_seg) mal.push(`CUADRE ${donde}: ${l.nombre} segundos en partes ${segPartes} ≠ ${l.horas_seg}`);
    cuadres++;
  }
};

await como(RH);
await q(`select planilla_sueldo_poner('${HORA}', 'hora', 4.50, 'USD', '2026-10-01')`);
await q(`select planilla_sueldo_poner('${MIXTO}', 'hora', 4.00, 'USD', '2026-10-01')`);
await q(`select planilla_sueldo_poner('${MIXTO}', 'hora', 5.00, 'USD', '2026-11-10')`);
await q(`select planilla_sueldo_poner('${FIJO}', 'fijo', 3600000, 'COP', '2026-10-01')`);

// 2. Sin reglas encendidas: nada de extra; fijo = la mitad del mes.
let v = await ver(); cuadra(v, "sin reglas");
let h = linea(v, HORA), f = linea(v, FIJO), m = linea(v, MIXTO);
check(h.horas_seg === 201600 && h.extra_seg === 0 && Number(h.total) === 252, `2. sin regla de extra: 56 h × 4,50 = 252 (salió ${h.total})`);
check(Number(f.total) === 1800000 && f.partes.length === 1, `2. fijo de 3.600.000 al mes en quincena = 1.800.000 (salió ${f.total})`);
check(Number(m.total) === 90 && m.partes.length === 2, "2. tarifa que cambia a mitad: 10 h × 4 + 10 h × 5 = 90");
check((await q(`select * from planilla_ajustes()`))[0].extra_modo === "no", "2. las reglas nacen apagadas");

// 3. Reglas: solo quien aprueba.
check((await falla(`select planilla_reglas_poner('dia', 8, 1.5, false)`)).includes("aprueba"), "3. RR. HH. no cambia las reglas");
await como(JEFA);
check((await falla(`select planilla_reglas_poner('dia', 0, 1.5, false)`)).includes("Revisa"), "3. no acepta «pasa de 0 horas»");
check((await falla(`select planilla_reglas_poner('dia', 8, 0.5, false)`)).includes("Revisa"), "3. la extra nunca paga menos que la hora normal");

// 4. Extra por día: 5 días de 10 h → 2 h extra c/u = 10 h; el domingo de 6 h, nada.
await q(`select planilla_reglas_poner('dia', 8, 1.5, false)`);
v = await ver(); cuadra(v, "extra por día"); h = linea(v, HORA);
// 46 h normales × 4,50 = 207; 10 h extra × 4,50 × 1,5 = 67,50 → 274,50
check(h.extra_seg === 36000 && Number(h.total) === 274.5, `4. extra por día: 46 h + 10 h extra ×1,5 = 274,50 (salió ${h.total}, extra ${h.extra_seg})`);
check(linea(v, FIJO).extra_seg === 0 && Number(linea(v, FIJO).total) === 1800000, "4. el sueldo fijo no cobra extra");
check(linea(v, MIXTO).extra_seg === 14400 && Number(linea(v, MIXTO).total) === r2(8 * 4 + 2 * 4 * 1.5 + 8 * 5 + 2 * 5 * 1.5), "4. tarifa mixta: la extra de cada día con la tarifa de ESE día");

// 5. Extra por semana (44 h): la semana 26 oct–1 nov llevaba 40 h antes del período;
// el domingo 1 suma 6 → 2 h extra. La semana 2–8 nov: 50 h → 6 h extra. Total 8 h.
await q(`select planilla_reglas_poner('semana', 44, 1.5, false)`);
v = await ver(); cuadra(v, "extra por semana"); h = linea(v, HORA);
check(h.extra_seg === 28800, `5. extra por semana mira la semana entera aunque empiece antes: 8 h (salió ${h.extra_seg / 3600})`);
check(Number(h.total) === r2(48 * 4.5 + 8 * 4.5 * 1.5), `5. …48 h normales + 8 h extra = 270 (salió ${h.total})`);

// 6. Fijo con «una falta descuenta un día»: 2 faltas × 3.600.000/30 = 240.000.
await q(`select planilla_reglas_poner('no', 8, 1.5, true)`);
v = await ver(); cuadra(v, "falta descuenta"); f = linea(v, FIJO);
check(Number(f.total) === 1560000 && f.partes.some((p: { que: string }) => p.que === "falta_fijo"), `6. fijo con 2 faltas: 1.800.000 − 240.000 = 1.560.000 (salió ${f.total})`);
check(Number(linea(v, HORA).total) === 252, "6. …y a quien cobra por hora no le cambia nada");
await q(`select planilla_reglas_poner('no', 8, 1.5, false)`);

// 7. Sumas y descuentos.
await como(HORA);
check((await falla(`select planilla_suma_poner(array['${HORA}']::uuid[], 'Bono', 'suma', 'monto', 20, 'cada', '2026-11-01')`)).includes("opción"), "7. sin la opción no se ponen bonos");
await como(RH);
check((await falla(`select planilla_suma_poner(array['${RH}']::uuid[], 'Bono', 'suma', 'monto', 20, 'cada', '2026-11-01')`)).includes("sí mismo"), "7. nadie se pone un bono a sí mismo");
check((await falla(`select planilla_suma_poner(array['${OTRA}']::uuid[], 'Bono', 'suma', 'monto', 20, 'cada', '2026-11-01')`)).includes("no es de esta empresa"), "7. ni a gente de otra empresa");
check((await falla(`select planilla_suma_poner(array['${HORA}']::uuid[], 'Raro', 'resta', 'porcentaje', 150, 'cada', '2026-11-01')`)).includes("Revisa"), "7. un porcentaje no pasa de 100");
await q(`select planilla_suma_poner(array['${HORA}', '${MIXTO}']::uuid[], 'Bono de puntualidad', 'suma', 'monto', 20, 'cada', '2026-11-01')`);
await q(`select planilla_suma_poner(array['${HORA}']::uuid[], 'Préstamo', 'resta', 'porcentaje', 5, 'cada', '2026-11-01')`);
await q(`select planilla_suma_poner(array['${HORA}']::uuid[], 'Auxilio de internet', 'suma', 'monto', 15, 'primera_mes', '2026-10-01')`);
await q(`select planilla_suma_poner(array['${HORA}']::uuid[], 'Bono de diciembre', 'suma', 'monto', 50, 'una', '2026-12-10')`);
await q(`select planilla_suma_poner(array['${NADA}']::uuid[], 'Bono', 'suma', 'monto', 20, 'cada', '2026-11-01')`);
v = await ver(); cuadra(v, "con ajustes"); h = linea(v, HORA);
// 252 + 20 + 15 = 287; préstamo 5% de 287 = 14,35 → 272,65. El de diciembre no entra.
check(Number(h.total) === 272.65, `7. fijos primero y el porcentaje sobre lo que queda: 252 + 20 + 15 − 5% = 272,65 (salió ${h.total})`);
check(!h.partes.some((p: { nombre?: string }) => p.nombre === "Bono de diciembre"), "7. un ajuste de «una vez» solo entra en el período de su fecha");
check(Number(linea(v, MIXTO).total) === 110, "7. el mismo bono para varias personas: 90 + 20");
check(linea(v, NADA).total === null && linea(v, NADA).partes.length === 0, "7. a quien no tiene sueldo no se le inventa total con el bono");
// 1–15 nov contiene el día 1 → «primera del mes» sí; 16–30 nov no.
const v2 = (await q(`select planilla_ver('2026-11-16', '2026-11-30') v`))[0].v;
check(!JSON.stringify(v2).includes("Auxilio de internet"), "7. «primera del mes» no entra en la segunda quincena");

// 8. Un descuento nunca deja bajo cero, y las partes siguen cuadrando.
await q(`select planilla_suma_poner(array['${MIXTO}']::uuid[], 'Daño de equipo', 'resta', 'monto', 500, 'una', '2026-11-03')`);
v = await ver(); cuadra(v, "bajo cero"); m = linea(v, MIXTO);
check(Number(m.total) === 0 && m.partes.some((p: { que: string }) => p.que === "minimo"), `8. descuento mayor que lo ganado: queda en 0, con su parte «mínimo» (salió ${m.total})`);
const idDano = (await q(`select id from planilla_sumas_lista() where nombre = 'Daño de equipo'`))[0].id;
await q(`select planilla_suma_quitar('${idDano}')`);
v = await ver(); cuadra(v, "quitado");
check(Number(linea(v, MIXTO).total) === 110 && (await q(`select * from planilla_sumas_lista()`)).length === 6, "8. al quitarlo vuelve a 110 y ya no sale en la lista");

// 9. Aprobar guarda la foto con extra y ajustes; después nada la mueve.
await como(JEFA);
await q(`select planilla_reglas_poner('dia', 8, 1.5, false)`);
await como(DUENO);
await q(`select planilla_sueldo_poner('${NADA}', 'hora', 3, 'USD', '2026-10-01')`);
const antes = await ver(); cuadra(antes, "antes de aprobar");
await q(`select planilla_avanzar(${P}, 'revision')`);
await q(`select planilla_avanzar(${P}, 'aprobada')`);
await como(JEFA);
await q(`select planilla_reglas_poner('no', 8, 2, true)`);
await como(RH);
check((await falla(`select planilla_suma_poner(array['${HORA}']::uuid[], 'Tarde', 'suma', 'monto', 99, 'una', '2026-11-05')`)).includes("ya aprobada"), "9. no se mete un ajuste dentro de una planilla aprobada");
const idBono = (await q(`select id from planilla_sumas_lista() where nombre = 'Préstamo'`))[0].id;
await q(`select planilla_suma_quitar('${idBono}')`);
v = await ver(); cuadra(v, "foto aprobada");
check(JSON.stringify(v.lineas) === JSON.stringify(antes.lineas), "9. lo aprobado es una foto: no cambia aunque cambien reglas o se quite un ajuste");
check(linea(v, HORA).extra_seg === 36000, "9. …y la foto guarda las horas extra");

// 10. Pagos únicos y registro.
check((await falla(`select planilla_pago_unico_poner(array['${HORA}']::uuid[], 30, 'USD', '2026-12-02', 'Bono por meta')`)).includes("aprueba"), "10. un pago único lo anota quien aprueba");
await como(JEFA);
check((await falla(`select planilla_pago_unico_poner(array['${JEFA}']::uuid[], 30, 'USD', '2026-12-02', 'Para mí')`)).includes("sí mismo"), "10. nadie se anota un pago a sí mismo");
check((await falla(`select planilla_pago_unico_poner(array['${HORA}']::uuid[], 30, 'USD', '2026-12-02', '')`)).includes("Revisa"), "10. el pago único pide nota");
check((await q(`select planilla_pago_unico_poner(array['${HORA}', '${MIXTO}']::uuid[], 30, 'usd', '2026-12-02', 'Bono por meta') n`))[0].n === 2, "10. pago único a dos personas");
await q(`select planilla_avanzar(${P}, 'congelada')`);
await q(`select planilla_avanzar(${P}, 'pagada', '2026-11-17', 'Transferencia')`);
const reg = (await q(`select planilla_pagos() v`))[0].v;
const per = reg.periodos[0];
// deno-lint-ignore no-explicit-any
const sumaLineas = (mon: string) => r2((v.lineas as any[]).filter((l) => l.moneda === mon && l.total != null).reduce((s, l) => s + Number(l.total), 0));
check(reg.periodos.length === 1 && per.estado === "pagada" && per.pagada_fecha === "2026-11-17", "10. el registro trae el período pagado con su fecha");
// deno-lint-ignore no-explicit-any
check((per.totales as any[]).every((x) => r2(Number(x.total)) === sumaLineas(x.moneda)) && per.totales.length === 2,
  `10. CUADRE: el total del registro por moneda es la suma de las líneas (${JSON.stringify(per.totales)})`);
check(reg.unicos.length === 2 && reg.unicos[0].moneda === "USD" && reg.unicos[0].por === "Julia Jefa", "10. …y los pagos únicos, con quién los anotó");

// 11. «Mi pago»: solo con la opción, y solo lo propio.
await como(HORA);
check((await falla(`select planilla_mia()`)).includes("opción") && (await q(`select planilla_mia_puedo() p`))[0].p === false, "11. sin N:planilla.mia no ve su pago");
await db.exec(`reset role; insert into public.funciones values ('${HORA}', 'N:planilla.mia'); set role authenticated;`);
const mia = (await q(`select planilla_mia() v`))[0].v;
check(mia.sueldo.tipo === "hora" && Number(mia.sueldo.monto) === 4.5, "11. con la opción ve su sueldo");
check(mia.recibos.length === 1 && mia.recibos[0].linea.user_id === HORA && Number(mia.recibos[0].linea.total) === Number(linea(v, HORA).total),
  "11. CUADRE: su recibo es exactamente su línea de la planilla aprobada");
check(mia.unicos.length === 1 && Number(mia.unicos[0].monto) === 30, "11. ve su pago único, y solo el suyo");
check(!JSON.stringify(mia).includes(MIXTO) && !JSON.stringify(mia).includes(FIJO), "11. nada de otras personas");
check((await falla(`select planilla_ver(${P})`)).includes("opción"), "11. ver lo suyo no le abre la planilla del equipo");
const pd = async (d: string, fr: string) => { await db.exec("reset role"); const x = (await q(`select desde::text d, hasta::text h from planilla_periodo_de('${d}', '${fr}')`))[0]; await db.exec("set role authenticated"); return `${x.d}..${x.h}`; };
check(await pd("2026-12-08", "quincenal") === "2026-12-01..2026-12-15" && await pd("2027-02-20", "quincenal") === "2027-02-16..2027-02-28"
  && await pd("2026-12-08", "semanal") === "2026-12-07..2026-12-13" && await pd("2028-02-10", "mensual") === "2028-02-01..2028-02-29",
  "11. el período de la base es el mismo que calcula la pantalla");

// 12. Otra empresa no ve nada; tablas cerradas.
await como(OTRA);
const ro = (await q(`select planilla_pagos() v`))[0].v;
check(ro.periodos.length === 0 && ro.unicos.length === 0 && (await q(`select * from planilla_sumas_lista()`)).length === 0, "12. otra empresa: registro y ajustes vacíos");
for (const t of ["planilla_sumas", "planilla_pagos_unicos"]) {
  check((await falla(`select * from ${t}`)).includes("permission denied"), `12. nadie lee ${t} directo`);
}
check((await falla(`select * from planilla_periodo_de('2026-12-08', 'semanal')`)).includes("permission denied"), "12. lo interno no se llama desde la app");

check(cuadres >= 30, `CUADRE: ${cuadres} líneas revisadas — partes = total, horas = horas_dia, nunca negativo`);

console.log(ok.map((x) => "✔ " + x).join("\n"));
if (mal.length) { console.error(mal.map((x) => "✘ " + x).join("\n")); Deno.exit(1); }
console.log(`\n${ok.length}/${ok.length} bien`);
