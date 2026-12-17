// PLANILLA pieza 6: período por persona, pagar por horas y pagado por persona
// (20261209130000) contra un Postgres de verdad (PGlite), encima de toda la planilla.
//
//   npx -y deno run -A --node-modules-dir=none --no-lock supabase/tests/planilla_periodo_pago.ts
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
await db.exec(MIG5);
const MIG6 = Deno.readTextFileSync(new URL("../migrations/20261209140000_planilla_periodo_pago_moneda.sql", import.meta.url));
await db.exec(`insert into planilla_sueldos (tenant_id, user_id, tipo, monto, moneda, desde, creado_por) values
  ('${T}', '${MIXTO}', 'hora', 5, 'USD', '2026-01-01', '${DUENO}'), ('${T}', '${NADA}', 'hora', 5, 'USD', '2026-01-01', '${DUENO}')`);
const antes6 = await linea(HORA), antesFijo6 = await linea(FIJO);
try { await db.exec(MIG6); await db.exec(MIG6); check(true, "1. la migración carga, y dos veces seguidas"); }
catch (e) { console.error(e); Deno.exit(1); }
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const fecha = (d: unknown) => d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10);

// ── 2. Sin excepciones todo sale igual ──
check(igual(await linea(HORA), antes6), "2. sin excepciones, quien cobra por hora sale igual");
check(igual(await linea(FIJO), antesFijo6), "2. sin excepciones, quien tiene sueldo fijo sale igual");

// ── 3. Cada dos semanas ──
const per = async (d: string, f: string) => { const r = (await q(`select * from planilla_periodo_de('${d}', '${f}')`))[0]; return `${fecha(r.desde)}..${fecha(r.hasta)}`; };
check(await per("2026-01-05", "catorcenal") === "2026-01-05..2026-01-18", "3. catorcenal empieza el lunes 5 de enero");
check(await per("2026-01-19", "catorcenal") === "2026-01-19..2026-02-01", "3. el siguiente período de 14 días");
check(await per("2026-01-04", "catorcenal") === "2025-12-22..2026-01-04", "3. también hacia atrás");
check(await per("2026-11-02", "catorcenal") === "2026-10-26..2026-11-08", "3. el 2 de noviembre cae en 26 oct–8 nov");
check(await per("2026-11-10", "quincenal") === "2026-11-01..2026-11-15", "3. quincenal sigue igual");
const rango = async (a: string, b: string) => (await q(`select planilla_frecuencias_del_rango('${a}', '${b}') r`))[0].r.join(",");
check(await rango("2026-11-01", "2026-11-15") === "quincenal", "3. 1–15 es un período quincenal");
check(await rango("2026-11-02", "2026-11-08") === "semanal", "3. lunes a domingo es semanal");
check(await rango("2026-11-01", "2026-11-30") === "mensual", "3. el mes entero es mensual");
check(await rango("2026-11-03", "2026-11-09") === "", "3. un rango cualquiera no es de ninguna");
const cuota = async (f: string) => r2(Number((await q(`select planilla_cuota(3600000, '${f}') c`))[0].c));
check(await cuota("mensual") === 3600000 && await cuota("quincenal") === 1800000, "4. cuota mensual y quincenal");
check(await cuota("catorcenal") === 1661538.46 && await cuota("semanal") === 830769.23, "4. cuota cada dos semanas y semanal");

// ── 5. Período por persona ──
await como(RH);
check((await falla(`select planilla_frecuencia_poner('${FIJO}', 'mensual')`)).includes("Solo quien aprueba"), "5. quien solo gestiona no cambia cada cuánto se paga");
await como(DUENO);
check((await falla(`select planilla_frecuencia_poner('${OTRA}', 'mensual')`)).includes("no es de tu empresa"), "5. no a alguien de otra empresa");
check((await falla(`select planilla_frecuencia_poner('${FIJO}', 'diario')`)).includes("Elige"), "5. frecuencia inventada, no");
await q(`select planilla_frecuencia_poner('${FIJO}', 'mensual')`);
let lista = (await q(`select planilla_frecuencias_lista() j`))[0].j;
check(lista.empresa === "quincenal" && lista.personas.length === 1 && lista.personas[0].frecuencia === "mensual", "5. la lista muestra la excepción");
check(lista.grupos.length === 2 && lista.grupos[0].es_empresa === true && lista.grupos[1].frecuencia === "mensual" && lista.grupos[1].personas === 1, "5. dos grupos: el de la empresa y el mensual con 1 persona");
// deno-lint-ignore no-explicit-any
const ver = async (a: string, b: string): Promise<any> => (await q(`select planilla_ver('${a}', '${b}') j`))[0].j;
// deno-lint-ignore no-explicit-any
const de = (v: any, u: string) => v.lineas.find((l: any) => l.user_id === u);
let v = await ver("2026-11-01", "2026-11-15");
check(!de(v, FIJO) && !!de(v, HORA), "5. la quincena ya no trae a quien cobra mensual");
v = await ver("2026-11-01", "2026-11-30");
check(v.lineas.length === 1 && de(v, FIJO).partes[0].valor === 3600000, "5. el mes trae solo a esa persona, con el sueldo entero");
await q(`select planilla_frecuencia_poner('${FIJO}', 'quincenal')`);
lista = (await q(`select planilla_frecuencias_lista() j`))[0].j;
check(lista.personas.length === 0 && lista.grupos.length === 1, "5. ponerle la de la empresa quita la excepción");
await q(`select planilla_frecuencia_poner('${HORA}', 'catorcenal')`);
v = await ver("2026-10-26", "2026-11-08");
check(v.lineas.length === 1 && Number(de(v, HORA).total) === 960, "5. cada dos semanas: 96 horas a 10 = 960");
check(!de(await ver("2026-11-01", "2026-11-15"), HORA), "5. y sale de la quincena");
await q(`select planilla_frecuencia_poner('${HORA}', null)`);
check(igual(await linea(HORA), antes6) && igual(await linea(FIJO), antesFijo6), "5. al quitar las excepciones todo vuelve a salir igual");

// ── 6. Pagar por horas ──
await como(RH);
// deno-lint-ignore no-explicit-any
const hv = async (a: string, b: string): Promise<any> => (await q(`select planilla_horas_ver('${a}', '${b}') j`))[0].j;
let h = await hv("2026-11-02", "2026-11-08");
check(h.puedo_pagar === false && Number(de(h, HORA).total) === 500 && de(h, HORA).horas_seg === 180000, "6. 50 horas a 10 = 500");
check(!de(h, FIJO), "6. quien tiene sueldo fijo no entra en pagar por horas");
check(de(h, HORA).choque === null, "6. sin choque todavía");
check((await falla(`select planilla_horas_pagar(array['${HORA}']::uuid[], '2026-11-02', '2026-11-08', '2026-11-10')`)).includes("No tienes la opción"), "6. quien solo gestiona no paga");
await como(DUENO);
check((await falla(`select planilla_horas_pagar(array['${HORA}']::uuid[], '2026-11-02', '2099-01-01', '2026-11-10')`)).includes("no válidas"), "6. rango demasiado largo, no");
check((await falla(`select planilla_horas_pagar(array['${HORA}']::uuid[], current_date - 3, current_date, current_date)`)).includes("ya terminaron"), "6. no se paga un día que no ha terminado");
check((await falla(`select planilla_horas_pagar(array['${HORA}']::uuid[], '2026-11-02', '2026-11-08', null)`)).includes("fecha"), "6. pide la fecha de pago");
check((await falla(`select planilla_horas_pagar('{}'::uuid[], '2026-11-02', '2026-11-08', '2026-11-10')`)).includes("Elige"), "6. pide a quién");
check((await q(`select planilla_horas_pagar(array['${HORA}', '${FIJO}', '${OTRA}']::uuid[], '2026-11-02', '2026-11-08', '2026-11-10', ' semana ') n`))[0].n === 1, "6. paga solo a quien cobra por hora y es de la empresa");
const pago = (await q(`select * from planilla_pagos_horas`))[0];
check(Number(pago.total) === 500 && pago.moneda === "USD" && pago.nota === "semana" && pago.partes.length >= 1, "6. queda la foto del pago");
check((await falla(`select planilla_horas_pagar(array['${HORA}']::uuid[], '2026-11-02', '2026-11-08', '2026-11-10')`)).includes("No hay nada que pagar"), "6. las mismas horas no se pagan dos veces");
check(de(await hv("2026-11-06", "2026-11-10"), HORA).choque === "pago_horas", "6. un rango que se cruza avisa del choque");
v = await ver("2026-11-01", "2026-11-15");
check(v.ya_por_horas.length === 1 && v.ya_por_horas[0] === HORA, "6. la planilla del período sabe quién ya cobró por horas");
await q(`select planilla_avanzar('2026-11-01', '2026-11-15', 'revision')`);
check((await falla(`select planilla_avanzar('2026-11-01', '2026-11-15', 'aprobada')`)).includes("ya se le pagaron por horas"), "6. no se aprueba la planilla si alguien ya cobró esas fechas por horas");
await como(RH);
check((await falla(`select planilla_horas_quitar('${pago.id}')`)).includes("No tienes la opción"), "6. quien solo gestiona no quita un pago");
await como(DUENO);
await q(`select planilla_horas_quitar('${pago.id}')`);
check((await falla(`select planilla_horas_quitar('${pago.id}')`)).includes("no existe"), "6. un pago quitado no se quita dos veces");
check(de(await hv("2026-11-02", "2026-11-08"), HORA).choque === null, "6. quitado el pago, ya no hay choque");

// ── 7. Pagado por persona ──
check((await falla(`select planilla_linea_pagar('2026-11-01', '2026-11-15', '${HORA}', true, '2026-11-16')`)).includes("congelar"), "7. antes de congelar no se marca pagado");
await q(`select planilla_avanzar('2026-11-01', '2026-11-15', 'aprobada')`);
check(Number((await q(`select count(*) n from planilla_lineas`))[0].n) === 4, "7. la foto guarda a las 4 personas con sueldo");
check(de(await hv("2026-11-02", "2026-11-08"), HORA).choque === "planilla", "7. esas fechas ya están en una planilla aprobada");
check((await falla(`select planilla_horas_pagar(array['${HORA}']::uuid[], '2026-11-02', '2026-11-08', '2026-11-10')`)).includes("No hay nada que pagar"), "7. y no se pagan otra vez por horas");
await q(`select planilla_avanzar('2026-11-01', '2026-11-15', 'congelada')`);
await como(RH);
check((await falla(`select planilla_linea_pagar('2026-11-01', '2026-11-15', '${HORA}', true, '2026-11-16')`)).includes("No tienes la opción"), "7. quien solo gestiona no marca pagos");
await como(DUENO);
check((await falla(`select planilla_linea_pagar('2026-11-01', '2026-11-15', '${HORA}', true, null)`)).includes("fecha"), "7. pide la fecha");
check((await falla(`select planilla_linea_pagar('2026-11-01', '2026-11-15', '${RH}', true, '2026-11-16')`)).includes("no está en la planilla"), "7. solo a quien está en la planilla");
check((await q(`select planilla_linea_pagar('2026-11-01', '2026-11-15', '${HORA}', true, '2026-11-16', 'transferencia') r`))[0].r === "congelada", "7. pagada una persona, el período sigue congelado");
v = await ver("2026-11-01", "2026-11-15");
check(v.estado === "congelada" && fecha(de(v, HORA).pagada_fecha) === "2026-11-16" && de(v, HORA).pagada_nota === "transferencia" && de(v, FIJO).pagada_at === null, "7. se ve quién está pagado y quién no");
await q(`select planilla_linea_pagar('2026-11-01', '2026-11-15', '${MIXTO}', true, '2026-11-17')`);
await q(`select planilla_linea_pagar('2026-11-01', '2026-11-15', '${NADA}', true, '2026-11-17')`);
check((await q(`select planilla_linea_pagar('2026-11-01', '2026-11-15', '${FIJO}', true, '2026-11-18') r`))[0].r === "pagada", "7. al pagar a la última, el período queda pagado");
v = await ver("2026-11-01", "2026-11-15");
check(v.estado === "pagada" && fecha(v.pagada_fecha) === "2026-11-18", "7. con la fecha del último pago");
check((await q(`select planilla_linea_pagar('2026-11-01', '2026-11-15', '${FIJO}', false) r`))[0].r === "congelada", "7. desmarcar a una devuelve el período a congelado");
v = await ver("2026-11-01", "2026-11-15");
check(v.estado === "congelada" && de(v, FIJO).pagada_at === null && v.pagada_fecha === null, "7. y esa persona queda sin pagar");
await q(`select planilla_avanzar('2026-11-01', '2026-11-15', 'pagada', '2026-11-20', 'resto')`);
v = await ver("2026-11-01", "2026-11-15");
check(v.estado === "pagada" && fecha(de(v, FIJO).pagada_fecha) === "2026-11-20" && fecha(de(v, HORA).pagada_fecha) === "2026-11-16", "7. «pagar todo» paga a quien faltaba y respeta lo ya pagado");

// ── 8. El registro y «Mi pago» ──
check((await q(`select planilla_horas_pagar(array['${HORA}']::uuid[], '2026-10-26', '2026-10-31', '2026-11-02') n`))[0].n === 1, "8. otras fechas sí se pagan por horas");
const reg = (await q(`select planilla_pagos() j`))[0].j;
check(reg.por_horas.length === 1 && Number(reg.por_horas[0].total) === 400 && reg.por_horas[0].persona === "Hugo Hora", "8. el registro muestra el pago por horas (40 h = 400)");
check(reg.periodos[0].pagadas === 4 && reg.periodos[0].personas === 4, "8. y cuántas personas van pagadas del período");
await db.exec(`insert into funciones values ('${HORA}', 'N:planilla.mia')`);
await como(HORA);
const mia = (await q(`select planilla_mia() j`))[0].j;
check(mia.frecuencia === "quincenal" && mia.por_horas.length === 1 && Number(mia.por_horas[0].total) === 400, "8. la persona ve su pago por horas");
check(mia.recibos.length === 1 && mia.recibos[0].estado === "pagada" && fecha(mia.recibos[0].pagada_fecha) === "2026-11-16", "8. y su recibo con SU fecha de pago");
check((await falla(`select planilla_horas_ver('2026-11-02', '2026-11-08')`)).includes("No tienes la opción"), "8. una persona cualquiera no ve pagar por horas");
check((await falla(`select planilla_frecuencias_lista()`)).includes("No tienes la opción"), "8. ni la lista de períodos por persona");

// ── 9. Otra empresa ──
await como(OTRA);
check((await hv("2026-11-02", "2026-11-08")).lineas.length === 0, "9. otra empresa no ve estas horas");
check((await falla(`select planilla_linea_pagar('2026-11-01', '2026-11-15', '${HORA}', false)`)).includes("congelar"), "9. ni toca este período");
check((await falla(`select planilla_frecuencia_poner('${HORA}', 'mensual')`)).includes("no es de tu empresa"), "9. ni le cambia el período a nadie de aquí");
check((await q(`select planilla_pagos() j`))[0].j.por_horas.length === 0, "9. ni ve estos pagos");

// ── 10. Cerrado ──
for (const tb of ["planilla_frecuencias", "planilla_pagos_horas"]) {
  check((await q(`select relrowsecurity r from pg_class where relname = '${tb}'`))[0].r === true, `10. ${tb} con RLS`);
  check((await q(`select has_table_privilege('authenticated', 'public.${tb}', 'select') p`))[0].p === false, `10. ${tb} sin lectura directa`);
}
for (const fn of ["planilla_frecuencias_lista()", "planilla_frecuencia_poner(uuid, text)", "planilla_horas_ver(date, date)", "planilla_horas_pagar(uuid[], date, date, date, text)", "planilla_horas_quitar(uuid)", "planilla_linea_pagar(date, date, uuid, boolean, date, text)"]) {
  check((await q(`select has_function_privilege('anon', 'public.${fn}', 'execute') p`))[0].p === false, `10. ${fn.split("(")[0]} cerrada a quien no tiene sesión`);
}
for (const fn of ["planilla_horas_lineas(uuid, date, date)", "planilla_frecuencia_de(uuid, uuid)", "planilla_en_periodo(uuid, uuid, date, date)"]) {
  check((await q(`select has_function_privilege('authenticated', 'public.${fn}', 'execute') p`))[0].p === false, `10. ${fn.split("(")[0]} es solo interna`);
}

// ── 11. Reabrir, la gente con 0 horas y el aviso de días ya pagados (20261217120000) ──
await db.exec("reset role");
const MIG7 = Deno.readTextFileSync(new URL("../migrations/20261217120000_planilla_reabrir_y_avisos.sql", import.meta.url));
await como(DUENO);
// deno-lint-ignore no-explicit-any
const bandeja = async (): Promise<any[]> => (await q(`select hojas_bandeja('2026-12-01', '2026-12-15') j`))[0].j;
check((await bandeja()).length === 0, "11. antes: quien tiene 0 horas no salía en la bandeja");
const reglaAntes = JSON.stringify(await ver("2026-10-16", "2026-10-31"));
try { await db.exec(MIG7); await db.exec(MIG7); check(true, "11. la migración carga, y dos veces seguidas"); }
catch (e) { console.error(e); Deno.exit(1); }
const reglaDespues = await ver("2026-10-16", "2026-10-31");
check(reglaDespues.puedo_reabrir === false, "11. una planilla abierta no se puede reabrir");
delete reglaDespues.puedo_reabrir;
check(igual(JSON.parse(reglaAntes), reglaDespues), "11. la planilla de otro período da exactamente lo mismo");
const gente = await bandeja();
check(gente.length === 7 && gente.every((g) => g.horas_seg === 0) && !gente.some((g) => g.user_id === OTRA), "11. ahora sale toda la gente de la empresa, con 0 horas, y nadie de otra");
await como(JEFA);
check((await bandeja()).map((g) => g.user_id).join() === HORA, "11. la jefa sigue viendo solo a su gente");
await como(HORA);
check((await bandeja()).length === 0, "11. quien no tiene equipo sigue sin bandeja");
// deno-lint-ignore no-explicit-any
const diaDe = async (u: string, d: string): Promise<any> => (await q(`select hoja_ver('${u}', '${d}', '${d}') j`))[0].j.dias[0];
check((await diaDe(HORA, "2026-11-02")).planilla === null, "11. la propia persona no recibe si ya le pagaron (eso es de «Mi pago»)");
await como(JEFA);
check((await diaDe(HORA, "2026-11-02")).planilla === "pagada", "11. quien gestiona ve que ese día ya se pagó");
check((await diaDe(HORA, "2026-10-28")).planilla === "pagada", "11. también si se pagó por horas");
check((await diaDe(HORA, "2026-12-02")).planilla === null, "11. un día sin planilla no avisa nada");
await como(DUENO);
v = await ver("2026-11-01", "2026-11-15");
check(v.estado === "pagada" && v.puedo_reabrir === false, "11. una pagada no se puede reabrir");
check((await falla(`select planilla_avanzar('2026-11-01', '2026-11-15', 'abierta')`)).includes("no se puede dar"), "11. y la base lo niega");
for (const u of [HORA, MIXTO, NADA]) await q(`select planilla_linea_pagar('2026-11-01', '2026-11-15', '${u}', false)`);
check((await falla(`select planilla_avanzar('2026-11-01', '2026-11-15', 'abierta')`)).includes("Quita esos pagos"), "11. con una sola persona pagada tampoco");
check((await diaDe(HORA, "2026-11-02")).planilla === "congelada" && (await diaDe(FIJO, "2026-11-02")).planilla === "pagada", "11. el aviso es por persona");
await q(`select planilla_linea_pagar('2026-11-01', '2026-11-15', '${FIJO}', false)`);
v = await ver("2026-11-01", "2026-11-15");
check(v.estado === "congelada" && v.puedo_reabrir === true, "11. sin nadie pagado, sí se puede");
const totalFoto = Number(de(v, HORA).total);
await como(RH);
check((await ver("2026-11-01", "2026-11-15")).puedo_reabrir === false, "11. a quien solo gestiona no se le ofrece");
check((await falla(`select planilla_avanzar('2026-11-01', '2026-11-15', 'abierta')`)).includes("No tienes la opción de reabrir"), "11. y la base lo niega");
await q(`select hoja_ajuste_poner('${HORA}', '2026-11-02', -3600, 'Otro')`);
check(Number(de(await ver("2026-11-01", "2026-11-15"), HORA).total) === totalFoto, "11. corregir un día congelado no mueve la planilla");
await como(DUENO);
await q(`select planilla_avanzar('2026-11-01', '2026-11-15', 'abierta')`);
v = await ver("2026-11-01", "2026-11-15");
check(v.estado === "abierta" && Number(de(v, HORA).total) === totalFoto - 10, "11. reabierta: vuelve a calcular con la corrección (1 h menos)");
check((await diaDe(HORA, "2026-11-02")).planilla === null, "11. y el día deja de avisar");
const anot = (await q(`select * from planilla_periodos where desde = '2026-11-01' and hasta = '2026-11-15'`))[0];
check(anot.reabierta_por === DUENO && anot.reabierta_at !== null && anot.aprobada_por === null, "11. queda anotado quién la reabrió");
await q(`select planilla_avanzar('2026-11-01', '2026-11-15', 'revision')`);
await q(`select planilla_avanzar('2026-11-01', '2026-11-15', 'aprobada')`);
v = await ver("2026-11-01", "2026-11-15");
check(v.estado === "aprobada" && Number(de(v, HORA).total) === totalFoto - 10, "11. y se aprueba otra vez con lo corregido");
check((await q(`select has_function_privilege('authenticated', 'public.hoja_dia_en_planilla(uuid, uuid, date)', 'execute') p`))[0].p === false, "11. la pregunta interna queda cerrada a la app");

for (const m of ok) console.log("  ✓ " + m);
for (const m of mal) console.log("  ✗ " + m);
console.log(`\n${ok.length} bien, ${mal.length} mal`);
if (mal.length) Deno.exit(1);
