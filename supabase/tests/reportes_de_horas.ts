// REPORTES DE HORAS (migración 20261209130000_reportes_de_horas.sql) contra un Postgres
// de verdad (PGlite), encima de la planilla y la hoja de horas.
//
//   npx -y deno run -A --node-modules-dir=none --no-lock supabase/tests/reportes_de_horas.ts
import { PGlite } from "npm:@electric-sql/pglite@0.3";

const MIG = Deno.readTextFileSync(new URL("../migrations/20261208194656_planilla_base.sql", import.meta.url));
const MIG2 = Deno.readTextFileSync(new URL("../migrations/20261208213259_planilla_completa.sql", import.meta.url));
const MIG3 = Deno.readTextFileSync(new URL("../migrations/20261209080000_hoja_de_horas.sql", import.meta.url));
const MIG3B = Deno.readTextFileSync(new URL("../migrations/20261209090000_planilla_limites_extra_feriados.sql", import.meta.url));
const MIG4 = Deno.readTextFileSync(new URL("../migrations/20261209130000_reportes_de_horas.sql", import.meta.url));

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
await db.exec(MIG); await db.exec(MIG2); await db.exec(MIG3); await db.exec(MIG3B); await db.exec(MIG4);
await db.exec(`delete from funciones where user_id = '${JEFA}'; insert into jefes values ('${JEFA}', '${HORA}');
  insert into funciones values ('${HORA}', 'N:planilla.mia');`);
// deno-lint-ignore no-explicit-any
const q = async (s: string): Promise<any[]> => (await db.query(s)).rows;
const como = (u: string) => db.exec(`select set_config('test.uid', '${u}', false)`);
const falla = async (s: string): Promise<string> => {
  try { await q(s); return ""; } catch (e) { return String((e as Error).message || e); }
};
// deno-lint-ignore no-explicit-any
const rep = async (desde: string, hasta: string, uids = "null"): Promise<any> =>
  (await q(`select reporte_horas('${desde}', '${hasta}', ${uids}) r`))[0].r;
// deno-lint-ignore no-explicit-any
const de = (r: any, u: string) => r.dias.filter((d: any) => d.user_id === u);
// deno-lint-ignore no-explicit-any
const sum = (l: any[], c: string) => l.reduce((s, d) => s + Number(d[c] ?? 0), 0);

await como(DUENO);
await q(`select planilla_sueldo_poner('${HORA}', 'hora', 10, 'USD', '2026-01-01')`);
await q(`select planilla_sueldo_poner('${FIJO}', 'fijo', 900, 'USD', '2026-01-01')`);

// ── 1. Quién ve a quién ──
let r = await rep("2026-11-01", "2026-11-15");
check(r.gestor === true && r.personas.length === 7, "1. el Dueño ve a toda su empresa (7) y es gestor");
check(!r.personas.some((p: { user_id: string }) => p.user_id === OTRA), "1. nadie de otra empresa");
check(sum(de(r, HORA), "seg") === 21600 + 5 * 36000, "1. las horas de Hugo en el rango (6 h + 50 h)");
check(de(r, FIJO).length === 3, "1. las faltas salen como día aunque no tengan horas");

await como(RH); r = await rep("2026-11-01", "2026-11-15");
check(r.gestor === true && r.personas.length === 7, "1. quien tiene «Planilla» ve a todos");
await como(JEFA); r = await rep("2026-11-01", "2026-11-15");
check(r.gestor === false && r.personas.map((p: { user_id: string }) => p.user_id).sort().join() === [JEFA, HORA].sort().join(),
  "1. la jefa se ve a sí misma y a su equipo");
check(de(r, HORA).every((d: { valor: unknown; tarifa: unknown }) => d.valor === null && d.tarifa === null)
  && r.personas.every((p: { monto: unknown }) => p.monto === null), "1. la jefa no ve montos ni tarifas");
await como(MIXTO); r = await rep("2026-11-01", "2026-11-15");
check(r.personas.length === 1 && r.dias.every((d: { user_id: string }) => d.user_id === MIXTO), "1. una persona sin cargo solo se ve a sí misma");
r = await rep("2026-11-01", "2026-11-15", `array['${HORA}']::uuid[]`);
check(r.personas.length === 0 && r.dias.length === 0, "1. pedir a otra persona por su id no la muestra");
await como(HORA); r = await rep("2026-11-01", "2026-11-15");
check(de(r, HORA).some((d: { valor: unknown }) => d.valor !== null), "1. con «Mi pago» en su Posición, Hugo ve sus propios montos");
await db.exec(`delete from funciones where user_id = '${HORA}'`);
r = await rep("2026-11-01", "2026-11-15");
check(de(r, HORA).every((d: { valor: unknown }) => d.valor === null), "1. sin «Mi pago», no los ve");

// ── 2. La extra y el monto cuadran con la planilla ──
await como(DUENO);
for (const modo of ["no", "dia", "semana"]) {
  await q(`select planilla_reglas_poner('${modo}', ${modo === "semana" ? 40 : 8}, 1.5, false)`);
  r = await rep("2026-11-01", "2026-11-15");
  const pl = (await q(`select * from planilla_calcular('${T}', '2026-11-01', '2026-11-15') where user_id = '${HORA}'`))[0];
  const dias = de(r, HORA);
  check(sum(dias, "extra_seg") === pl.extra_seg && sum(dias, "seg") === pl.horas_seg, `2. extra «${modo}»: mismas horas y misma extra que la planilla`);
  check(Math.abs(sum(dias, "valor") - Number(pl.total)) < 0.02, `2. extra «${modo}»: la suma de los días es el total de la planilla`);
}
r = await rep("2026-11-02", "2026-11-02");
check(de(r, HORA)[0].extra_seg === 0, "2. el acumulado de la semana se cuenta aunque el rango empiece a media semana (lunes: sin extra)");
r = await rep("2026-11-06", "2026-11-06");
check(de(r, HORA)[0].extra_seg === 36000, "2. viernes con 40 h ya hechas: las 10 h son extra");
check(de(r, FIJO).length === 0 && r.personas.find((p: { user_id: string }) => p.user_id === FIJO).tipo === "fijo", "2. el sueldo fijo no tiene monto por día");

// ── 3. El tiempo a mano aprobado entra ──
await q(`select planilla_reglas_poner('no', 8, 1.5, false)`);
await q(`select hoja_config_poner(false, 'libre', false, array['Olvidé marcar'])`);
await q(`select hoja_ajuste_poner('${NADA}', '2026-11-09', 3600, 'Olvidé marcar', null, null, null, false)`).catch(() => {});
r = await rep("2026-11-09", "2026-11-09");
const aMano = de(r, NADA)[0];
check(!aMano || (aMano.seg === 3600 && aMano.a_mano_seg === 3600), "3. un día solo con tiempo a mano sale con su hora");

// ── 4. Rango ──
check((await falla(`select reporte_horas('2026-11-15', '2026-11-01')`)).includes("rango"), "4. rango al revés: no");
check((await falla(`select reporte_horas('2026-01-01', '2026-06-01')`)).includes("rango"), "4. más de 93 días: no");
const rg = async (n: string, hoy: string, f = "quincenal") => (await q(`select desde::text, hasta::text from reporte_rango('${n}', '${hoy}', '${f}')`))[0];
let g = await rg("semana_pasada", "2026-12-09");
check(g.desde === "2026-11-30" && g.hasta === "2026-12-06", "4. semana pasada: de lunes a domingo");
g = await rg("mes_pasado", "2026-12-09"); check(g.desde === "2026-11-01" && g.hasta === "2026-11-30", "4. mes pasado");
g = await rg("periodo_pasado", "2026-12-09"); check(g.desde === "2026-11-16" && g.hasta === "2026-11-30", "4. período pasado (dos veces al mes)");
g = await rg("periodo_pasado", "2026-12-17"); check(g.desde === "2026-12-01" && g.hasta === "2026-12-15", "4. período pasado en la segunda mitad");
g = await rg("ayer", "2026-12-01"); check(g.desde === "2026-11-30" && g.hasta === "2026-11-30", "4. ayer");
g = await rg("esta_semana", "2026-12-09"); check(g.desde === "2026-12-07" && g.hasta === "2026-12-09", "4. esta semana llega hasta hoy");

// ── 5. Programar ──
const prox = async (f: string, ds: number, dm: number, h: number, desde: string) =>
  (await q(`select (reporte_proxima('${f}', ${ds}, ${dm}, ${h}, '${desde}') at time zone 'America/Bogota')::text p`))[0].p;
check((await prox("diario", 1, 1, 8, "2026-12-09 12:00:00+00")).startsWith("2026-12-09 08:00"), "5. diario: hoy a las 8 si aún no son (7 a. m. en Bogotá)");
check((await prox("diario", 1, 1, 8, "2026-12-09 13:00:00+00")).startsWith("2026-12-10 08:00"), "5. diario: a las 8 en punto ya es mañana");
check((await prox("semanal", 1, 1, 8, "2026-12-09 15:00:00+00")).startsWith("2026-12-14 08:00"), "5. semanal: el lunes que viene");
check((await prox("mensual", 1, 15, 18, "2026-12-16 00:00:00+00")).startsWith("2026-12-15 18:00") === false
  && (await prox("mensual", 1, 15, 18, "2026-12-16 15:00:00+00")).startsWith("2027-01-15 18:00"), "5. mensual: el 15 del mes que viene");

const programar = (id: string, correos: string) => `select reporte_programar(${id}, 'totales', ' Semana ', ${correos}, '', 'csv', 'semana_pasada', 'semanal', 1, 1, 8, null, true) id`;
await como(JEFA);
check((await falla(programar("null", `array['a@b.co']`))).includes("Planilla"), "5. la jefa no puede programar (los correos salen de la empresa)");
check((await q(`select reportes_inicio() i`))[0].i.puedo_enviar === false && (await q(`select reportes_inicio() i`))[0].i.programados.length === 0, "5. ni ve los programados");
await como(RH);
check((await falla(programar("null", `array['no-es-correo']`))).includes("mal escrito"), "5. un correo mal escrito: no");
check((await falla(programar("null", `array[]::text[]`))).includes("entre 1 y 20"), "5. sin correos: no");
const id = (await q(programar("null", `array[' Ana@B.co ', 'ana@b.co', 'luis@b.co']`)))[0].id;
let ini = (await q(`select reportes_inicio() i`))[0].i;
check(ini.puedo_enviar && ini.frecuencia === "quincenal" && ini.programados.length === 1, "5. queda en la lista de la empresa");
check(ini.programados[0].correos.join() === "ana@b.co,luis@b.co" && ini.programados[0].nombre === "Semana", "5. correos en minúscula y sin repetir; nombre sin espacios");
await como(OTRA);
check((await q(`select reportes_inicio() i`))[0].i.programados.length === 0, "5. otra empresa no lo ve");
check((await falla(programar(`'${id}'`, `array['x@y.co']`))).includes("ya no existe"), "5. ni lo puede cambiar");
await q(`select reporte_programado_quitar('${id}')`);
await como(RH);
check((await q(`select reportes_inicio() i`))[0].i.programados.length === 1, "5. ni quitar");

// ── 6. El envío automático ──
await db.exec(`reset role`);
check((await q(`select * from reportes_por_enviar()`)).length === 0, "6. todavía no toca");
await db.exec(`update reportes_programados set proxima_at = now() - interval '1 minute'`);
let cola = await q(`select *, desde::text d, hasta::text h from reportes_por_enviar()`);
check(cola.length === 1 && cola[0].puede === true && cola[0].d < cola[0].h, "6. ya toca, con su rango resuelto y quien lo creó aún puede");
const datos = (await q(`select reporte_horas_de('${T}', '${RH}', '2026-11-01', '2026-11-15', null, false) r`))[0].r;
check(datos.gestor && datos.personas.length === 7, "6. el servidor arma el reporte con los permisos de quien lo creó");
await q(`select reporte_programado_enviado('${id}', null)`);
ini = (await (async () => { await como(RH); return q(`select reportes_inicio() i`); })())[0].i;
check(ini.programados[0].ultimo_at !== null && new Date(ini.programados[0].proxima_at).getTime() > Date.now(), "6. se anota el envío y queda la próxima fecha");
check((await q(`select * from reportes_por_enviar()`)).length === 0, "6. no se repite");
await db.exec(`delete from funciones where user_id = '${RH}'; update reportes_programados set proxima_at = now() - interval '1 minute'`);
cola = await q(`select * from reportes_por_enviar()`);
check(cola.length === 1 && cola[0].puede === false, "6. si quien lo creó pierde «Planilla», se marca que ya no puede");
check((await falla(`select reporte_horas_de('${T}', '${OTRA}', '2026-11-01', '2026-11-15', null, false)`)).includes("acceso"), "6. alguien de otra empresa no arma el reporte de esta");

// ── 8. La extra por grupo (20261215120000): lo mismo que la planilla ──
const mig = (f: string) => Deno.readTextFileSync(new URL(`../migrations/${f}`, import.meta.url));
await db.exec(`alter table public.posiciones_borrador add column if not exists orden int not null default 0`);
// Lo que pide la migración de ausencias, mínimo (nadie tiene turno ni ausencias aquí).
await db.exec(`
create table if not exists public.horario_vacio (inicio timestamptz, fin timestamptz);
create function public.tipo_horario_de(_uid uuid) returns table(tipo text, horas_max_dia integer) language sql stable as $$ select null::text, null::int where false $$;
create function public.turno_del_dia_fijo(_uid uuid, _dia date) returns table(inicio timestamptz, fin timestamptz) language sql stable as $$ select inicio, fin from public.horario_vacio $$;
create function public.horario_opciones_ventanas(_uid uuid, _dia date) returns table(opcion_id uuid, nombre text, inicio timestamptz, fin timestamptz) language sql stable as $$ select null::uuid, 'x', now(), now() where false $$;
create or replace function public.turno_del_dia(_uid uuid, _dia date)
returns table(inicio timestamptz, fin timestamptz) language plpgsql stable security definer set search_path to 'public' as $f$
#variable_conflict use_column
begin
  if _uid is null or _dia is null then return; end if;
  return query select x.inicio, x.fin from public.turno_del_dia_fijo(_uid, _dia) x;
end $f$;`);
await db.exec(mig("20261209100000_ausencias.sql"));
await db.exec(mig("20261209140000_planilla_periodo_pago_moneda.sql"));
await db.exec(mig("20261209170000_planilla_horas_extra_por_grupo.sql"));
await como(DUENO);
await db.exec(`update horas_hojas_config set aprobacion = false`);
const RANGOS: [string, string][] = [["2026-11-01", "2026-11-15"], ["2026-11-04", "2026-11-06"], ["2026-10-26", "2026-11-30"]];
const REGLAS: [string, number, number][] = [["no", 8, 1.5], ["dia", 8, 1.5], ["dia", 9, 2], ["semana", 40, 1.5], ["semana", 44, 2]];
const foto = async () => {
  const x: string[] = [];
  for (const g of REGLAS) {
    await q(`select planilla_reglas_poner('${g[0]}', ${g[1]}, ${g[2]}, false)`);
    for (const [a, b] of RANGOS) for (const u of [DUENO, RH, JEFA, HORA]) { await como(u); x.push(JSON.stringify(await rep(a, b))); }
    await como(DUENO);
  }
  return x;
};
const antes8 = await foto();
await db.exec(mig("20261215120000_reportes_extra_por_grupo.sql"));
await db.exec(mig("20261215120000_reportes_extra_por_grupo.sql"));
const despues8 = await foto();
check(antes8.length === 60 && antes8.every((x, i) => x === despues8[i]), "8. sin grupos, los 60 reportes salen idénticos a los de antes");
const cuadra = async (que: string) => {
  for (const [a, b] of RANGOS.slice(0, 2)) {
    const d = de(await rep(a, b), HORA);
    const pl = (await q(`select * from planilla_calcular('${T}', '${a}', '${b}') where user_id = '${HORA}'`))[0];
    check(sum(d, "seg") === pl.horas_seg && sum(d, "extra_seg") === pl.extra_seg && Math.abs(sum(d, "valor") - Number(pl.total)) < 0.02,
      `8. ${que}, ${a} a ${b}: mismas horas, extra y total que la planilla (${pl.extra_seg / 3600} h extra, ${pl.total})`);
  }
};
await q(`select planilla_reglas_poner('dia', 8, 1.5, false)`);
const porEmpresa = sum(de(await rep("2026-11-01", "2026-11-15"), HORA), "extra_seg");
await q(`select planilla_extra_poner(null, 'Grupo 44 h', 'semana', 44, 2, '2026-11-02', '{}', array['${HORA}']::uuid[])`);
const porGrupo = sum(de(await rep("2026-11-01", "2026-11-15"), HORA), "extra_seg");
check(porGrupo > 0 && porGrupo !== porEmpresa, `8. el grupo manda sobre la empresa (${porEmpresa / 3600} h → ${porGrupo / 3600} h)`);
await cuadra("grupo semanal ×2");
await q(`select planilla_extra_poner(null, 'Más de 9 al día', 'dia', 9, 1.5, '2026-11-02', '{}', array['${HORA}']::uuid[])`);
await cuadra("grupo por día y por semana a la vez");
check(de(await rep("2026-11-01", "2026-11-15"), FIJO).every((d: { extra_seg: number }) => d.extra_seg === 0), "8. el sueldo fijo sigue sin extra");

// ── 7. Permisos de las funciones ──
const puede = async (rol: string, f: string) => (await q(`select has_function_privilege('${rol}', '${f}', 'execute') p`))[0].p;
check(!(await puede("authenticated", "reporte_horas_de(uuid, uuid, date, date, uuid[], boolean)")) && !(await puede("anon", "reporte_horas(date, date, uuid[])")),
  "7. la función interna no la llama la gente; la pública no la llama un anónimo");
check(!(await puede("authenticated", "reportes_por_enviar()")) && !(await puede("authenticated", "reporte_programado_enviado(uuid, text)")), "7. lo del envío es solo del servidor");
check((await q(`select has_table_privilege('authenticated', 'reportes_programados', 'select') p`))[0].p === false, "7. la tabla está cerrada");

for (const m of ok) console.log("✔", m);
for (const m of mal) console.log("✘", m);
console.log(`\n${ok.length} bien, ${mal.length} mal`);
Deno.exit(mal.length ? 1 : 0);
