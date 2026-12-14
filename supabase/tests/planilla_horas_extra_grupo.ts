// PLANILLA pieza 7: horas extra por reglas con nombre (20261209170000) contra un
// Postgres de verdad (PGlite), encima de todas las piezas anteriores.
//
//   npx -y deno run -A --node-modules-dir=none --no-lock supabase/tests/planilla_horas_extra_grupo.ts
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

await db.exec(MIG6);
await db.exec(`alter table public.posiciones_borrador add column if not exists orden int not null default 0`);
const MIG7 = Deno.readTextFileSync(new URL("../migrations/20261209170000_planilla_horas_extra_por_grupo.sql", import.meta.url));
const PER = [P, `'2026-10-26', '2026-11-08'`, `'2026-11-01', '2026-11-30'`];
// deno-lint-ignore no-explicit-any
const foto = async (): Promise<string> => JSON.stringify(await Promise.all(PER.map((p) => q(`select * from planilla_calcular('${T}', ${p}) order by user_id`))));
const empresa = async (modo: string, h: number, f: number, doble: number | null) => {
  await db.exec(`insert into planilla_config (tenant_id, extra_modo, extra_desde_h, extra_factor) values ('${T}', '${modo}', ${h}, ${f})
    on conflict (tenant_id) do update set extra_modo = excluded.extra_modo, extra_desde_h = excluded.extra_desde_h, extra_factor = excluded.extra_factor;
    insert into planilla_reglas_mas (tenant_id, doble_desde_h) values ('${T}', ${doble ?? "null"})
    on conflict (tenant_id) do update set doble_desde_h = excluded.doble_desde_h;`);
};
const MODOS: Array<[string, number, number, number | null]> = [["no", 8, 1.5, null], ["dia", 8, 1.5, null], ["dia", 8, 1.5, 9], ["semana", 40, 1.5, null], ["semana", 44, 2, null]];
const antes7: string[] = [];
for (const m of MODOS) { await empresa(...m); antes7.push(await foto()); }
const horasAntes = JSON.stringify(await q(`select * from horas_dia order by user_id, dia`));

try { await db.exec(MIG7); await db.exec(MIG7); check(true, "1. la migración carga, y dos veces seguidas"); }
catch (e) { console.error(e); Deno.exit(1); }

// 2. Sin reglas por grupo, la planilla da EXACTAMENTE lo mismo con cada regla de empresa.
for (let i = 0; i < MODOS.length; i++) {
  await empresa(...MODOS[i]);
  check((await foto()) === antes7[i], `2. sin reglas por grupo, igual que antes (${MODOS[i].join(" ")})`);
}
await empresa("no", 8, 1.5, null);

// 3. Regla semanal «Grupo 44 h» ×2 para Hugo desde el lunes 2 nov.
await como(DUENO);
const r44 = (await q(`select planilla_extra_poner(null, 'Grupo 44 h', 'semana', 44, 2, '2026-11-02', '{}', array['${HORA}']::uuid[]) as id`))[0].id;
let h = await linea(HORA);
const ext = (l: any) => (l.partes as any[]).filter((p) => p.que === "extra");
check(Number(h.total) === 620, `3. 6 h del domingo + 44 h normales + 6 h extra ×2 = 620 (sale ${h.total})`);
check(ext(h).length === 1 && ext(h)[0].nombre === "Grupo 44 h" && Number(ext(h)[0].factor) === 2 && ext(h)[0].seg === 6 * 3600, "3. la extra sale con el nombre de la regla y su ×");
check(h.extra_seg === 6 * 3600, "3. extra_seg cuenta las 6 h");
const suma = (l: any) => Math.round((l.partes as any[]).reduce((s, p) => s + Number(p.valor), 0) * 100) / 100;
check(suma(h) === Number(h.total), "3. las partes suman el total");

// 4. La regla de la empresa sigue para los días sin regla propia: el domingo 1 nov.
await empresa("semana", 40, 1.5, null);
h = await linea(HORA);
check(ext(h).length === 2 && ext(h).some((p: any) => p.nombre == null && Number(p.factor) === 1.5 && p.seg === 6 * 3600), "4. el domingo (antes de que empiece la regla) usa la de la empresa");
check(Number(h.total) === 90 + 440 + 120, `4. domingo 6 h ×1,5 + 44 h + 6 h ×2 = 650 (sale ${h.total})`);
await empresa("no", 8, 1.5, null);

// 5. Por día y por semana a la vez: primero el día, la semana sobre lo que queda.
const r9 = (await q(`select planilla_extra_poner(null, 'Más de 9 al día', 'dia', 9, 1.5, '2026-11-02', '{}', array['${HORA}']::uuid[]) as id`))[0].id;
h = await linea(HORA);
const xd = ext(h).find((p: any) => p.nombre === "Más de 9 al día"), xs = ext(h).find((p: any) => p.nombre === "Grupo 44 h");
check(xd?.seg === 5 * 3600 && xs?.seg === 1 * 3600, `5. 5 h extra del día y 1 h de la semana (sale ${xd?.seg / 3600} y ${xs?.seg / 3600})`);
check(h.extra_seg === 6 * 3600, "5. una hora nunca se paga extra dos veces");
check(Number(h.total) === 60 + 440 + 75 + 20, `5. total 595 (sale ${h.total})`);

// 6. Por Posición, y la persona manda sobre su Posición.
const POS = (await q(`insert into posiciones_borrador (tenant_id, nombre) values ('${T}', 'Soporte') returning id`))[0].id;
const POS2 = (await q(`insert into posiciones_borrador (tenant_id, nombre) values ('${T2}', 'Ajena') returning id`))[0].id;
await db.exec(`insert into posiciones_borrador_personas values ('${POS}', '${MIXTO}'), ('${POS}', '${HORA}')`);
await q(`select planilla_extra_poner(null, 'Soporte 8 h', 'semana', 8, 2, '2026-11-02', array['${POS}']::uuid[], '{}')`);
const mx = await linea(MIXTO);
check(Number(mx.total) === 80 + 40, `6. Mila por su Posición: 16 h × 5 + 4 h extra ×2 = 120 (sale ${mx.total})`);
h = await linea(HORA);
check(!ext(h).some((p: any) => p.nombre === "Soporte 8 h"), "6. Hugo sigue con su regla propia, no la de su Posición");

// 7. Una persona (o Posición) va en una sola regla de cada tipo.
let e = await falla(`select planilla_extra_poner(null, 'Otra', 'semana', 40, 1, '2026-11-02', '{}', array['${HORA}']::uuid[])`);
check(e.includes("Hugo Hora ya está en la regla «Grupo 44 h»"), `7. no deja a Hugo en dos reglas por semana (${e})`);
e = await falla(`select planilla_extra_poner(null, 'Otra', 'semana', 40, 1, '2026-11-02', array['${POS}']::uuid[], '{}')`);
check(e.includes("Soporte ya está en la regla"), "7. tampoco a una Posición");
e = await falla(`select planilla_extra_poner(null, 'Otra', 'semana', 40, 1, '2026-11-02', array['${POS2}']::uuid[], '{}')`);
check(e.includes("no es de tu empresa"), "7. no acepta una Posición de otra empresa");
e = await falla(`select planilla_extra_poner(null, 'Otra', 'semana', 40, 1, '2026-11-02', '{}', array['${OTRA}']::uuid[])`);
check(e.includes("no es de tu empresa"), "7. ni una persona de otra empresa");

// 8. Cambiar una regla: misma id, la gente se reemplaza.
await q(`select planilla_extra_poner('${r44}', 'Grupo 44 h', 'semana', 44, 2, '2026-11-02', '{}', array['${HORA}', '${NADA}']::uuid[])`);
let lista = (await q(`select planilla_extras_lista() as l`))[0].l;
const g44 = lista.reglas.find((r: any) => r.id === r44);
check(g44.personas.length === 2 && g44.alcanza === 2 && g44.estado === "activa", "8. la regla queda con dos personas");
check(lista.reglas.find((r: any) => r.nombre === "Soporte 8 h").alcanza === 2, "8. la de la Posición alcanza a sus dos personas");
check(lista.posiciones.length === 1 && lista.posiciones[0].nombre === "Soporte", "8. solo salen las Posiciones de la empresa");

// 9. Archivar: deja de valer desde hoy; noviembre se sigue contando igual.
const antesArch = JSON.stringify(await linea(HORA));
await q(`select planilla_extra_archivar('${r44}', true)`);
check(JSON.stringify(await linea(HORA)) === antesArch, "9. archivar no cambia los días pasados");
lista = (await q(`select planilla_extras_lista() as l`))[0].l;
check(lista.reglas.find((r: any) => r.id === r44).estado === "archivada", "9. sale como archivada");
const r40 = (await q(`select planilla_extra_poner(null, 'Grupo 40 h', 'semana', 40, 1.5, '2099-01-05', '{}', array['${HORA}']::uuid[]) as id`))[0].id;
check(!!r40, "9. ya archivada, Hugo puede ir en otra regla por semana");
lista = (await q(`select planilla_extras_lista() as l`))[0].l;
check(lista.reglas.find((r: any) => r.id === r40).estado === "programada", "9. una regla que empieza después sale como programada");
e = await falla(`select planilla_extra_archivar('${r44}', false)`);
check(e.includes("ya está en la regla «Grupo 40 h»"), "9. no se saca del archivo si su gente ya está en otra");
e = await falla(`select planilla_extra_poner('${r44}', 'x', 'semana', 44, 2, '2026-11-02', '{}', '{}')`);
check(e.includes("archivada"), "9. una regla archivada no se cambia");

// 10. Lo que no se acepta.
for (const [s, m] of [
  [`'  ', 'semana', 44, 2`, "nombre"], [`'x', 'mes', 44, 2`, "por día o por semana"], [`'x', 'dia', 24, 2`, "cuántas horas"],
  [`'x', 'semana', 0, 2`, "cuántas horas"], [`'x', 'semana', 44, 0`, "cuántas veces"], [`'x', 'semana', 44, 6`, "cuántas veces"],
]) {
  e = await falla(`select planilla_extra_poner(null, ${s}, '2026-11-02', '{}', '{}')`);
  check(e.includes(m), `10. rechaza (${s}): ${e}`);
}
check((await falla(`select planilla_extra_poner(null, 'x', 'semana', 44, 2, null, '{}', '{}')`)).includes("desde cuándo"), "10. pide la fecha");
check(!(await falla(`select planilla_extra_poner(null, 'Media', 'semana', 48, 0.5, '2026-12-07', '{}', '{}')`)), "10. acepta ×0,5 como en Hubstaff");

// 11. Permisos.
await como(RH);
check(!!(await q(`select planilla_extras_lista() as l`))[0].l.reglas, "11. quien gestiona ve las reglas");
check((await q(`select planilla_extras_lista() as l`))[0].l.puedo_cambiar === false, "11. … pero no puede cambiarlas");
e = await falla(`select planilla_extra_poner(null, 'x', 'semana', 44, 2, '2026-11-02', '{}', '{}')`);
check(e.includes("Solo quien aprueba"), "11. quien solo gestiona no crea reglas");
check((await falla(`select planilla_extra_archivar('${r9}', true)`)).includes("Solo quien aprueba"), "11. ni las archiva");
await como(HORA);
check((await falla(`select planilla_extras_lista()`)).includes("No tienes"), "11. la persona no ve las reglas de la empresa");
await como(OTRA);
check((await q(`select planilla_extras_lista() as l`))[0].l.reglas.length === 0, "11. otra empresa no ve estas reglas");
check((await falla(`select planilla_extra_archivar('${r9}', true)`)).includes("no existe"), "11. ni las toca");
const abiertas = await q(`select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
  and p.proname in ('planilla_extras_lista','planilla_extra_poner','planilla_extra_archivar','planilla_extra_reglas_de','planilla_extras_choque')
  and has_function_privilege('anon', p.oid, 'execute')`);
check(abiertas.length === 0, `11. nada abierto a quien no tiene sesión (${abiertas.map((x) => x.proname)})`);
const internas = await q(`select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
  and p.proname in ('planilla_extra_reglas_de','planilla_extras_choque') and has_function_privilege('authenticated', p.oid, 'execute')`);
check(internas.length === 0, "11. las funciones internas no se llaman desde la app");
const tablas = await q(`select count(*)::int as n from pg_tables where tablename in ('planilla_extras','planilla_extras_gente') and rowsecurity`);
check(tablas[0].n === 2, "11. las dos tablas están cerradas");

// 12. No toca el reloj, los días guardados ni el turno.
check(JSON.stringify(await q(`select * from horas_dia order by user_id, dia`)) === horasAntes, "12. horas_dia queda igual");
check((await turno(HORA, "2026-11-10")) === turnoAntes, "12. el turno del día queda igual");

// 13. Lo de la pieza 6 sigue: la planilla en pantalla trae la extra con su nombre.
await como(DUENO);
const ver = (await q(`select planilla_ver(${P}) as v`))[0].v;
const lh = ver.lineas.find((l: any) => l.user_id === HORA);
check(lh && (lh.partes as any[]).some((p: any) => p.nombre === "Más de 9 al día"), "13. planilla_ver muestra la regla por nombre");

console.log(ok.map((m) => "✔ " + m).join("\n"));
if (mal.length) console.log(mal.map((m) => "✘ " + m).join("\n"));
console.log(`\n${ok.length} bien, ${mal.length} mal`);
if (mal.length) Deno.exit(1);
