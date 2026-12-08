// FUNCIONES EN CASCADA (migración 20261208225529_funciones_en_cascada.sql) contra un
// Postgres de verdad (PGlite).
//
//   npx -y deno run -A --node-modules-dir=none --no-lock supabase/tests/funciones_en_cascada.ts
import { PGlite } from "npm:@electric-sql/pglite@0.3";

const MIG = Deno.readTextFileSync(new URL("../migrations/20261208225529_funciones_en_cascada.sql", import.meta.url));
const ok: string[] = [], mal: string[] = [];
const check = (c: boolean, m: string) => (c ? ok : mal).push(m);

const T = "30869615-f579-4981-8a1f-dbebc61eae2d", T2 = "99999999-0000-0000-0000-000000000009";
const DUENO = "d0000000-0000-0000-0000-000000000000";
const ADMIN = "a0000000-0000-0000-0000-000000000001";
const RH = "a0000000-0000-0000-0000-000000000002";     // da permisos de Posición
const GEST = "b0000000-0000-0000-0000-000000000001";   // N:planilla.gestionar + N:planilla.mia
const NADIE = "b0000000-0000-0000-0000-000000000002";
const OTRA = "c0000000-0000-0000-0000-000000000001";   // dueña de otra empresa

const ESQUEMA = `
create role authenticated; create role anon; create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table public.tenant_members (user_id uuid, tenant_id uuid);
create table public.profiles (id uuid primary key, full_name text);
create table public.posiciones_borrador (id uuid primary key default gen_random_uuid(), tenant_id uuid, nombre text, activa boolean default true, checks jsonb default '{}');
create table public.duenos (user_id uuid);
create table public.admins (user_id uuid);
create table public.funciones (user_id uuid, clave text);
create function public.current_tenant_id() returns uuid language sql stable security definer as
  $$ select m.tenant_id from public.tenant_members m where m.user_id = auth.uid() limit 1 $$;
create function public.es_dueno(_u uuid) returns boolean language sql stable security definer as
  $$ select exists(select 1 from public.duenos d where d.user_id = _u) $$;
create function public.es_admin_o_dueno(_u uuid) returns boolean language sql stable security definer as
  $$ select public.es_dueno(_u) or exists(select 1 from public.admins d where d.user_id = _u) $$;
create function public.tiene_funcion(_u uuid, _c text) returns boolean language sql stable security definer as
  $$ select exists(select 1 from public.funciones f where f.user_id = _u and f.clave = _c) $$;
create function public.posiciones_administra(_u uuid, _a text) returns boolean language sql stable security definer as
  $$ select public.es_dueno(_u) or public.tiene_funcion(_u, _a) $$;
insert into public.profiles values ('${DUENO}','Dueño'),('${ADMIN}','Ana Admin'),('${RH}','Rita RH'),('${GEST}','Gil Gestor'),('${NADIE}','Nora'),('${OTRA}','Olga');
insert into public.tenant_members values ('${DUENO}','${T}'),('${ADMIN}','${T}'),('${RH}','${T}'),('${GEST}','${T}'),('${NADIE}','${T}'),('${OTRA}','${T2}');
insert into public.duenos values ('${DUENO}'),('${OTRA}');
insert into public.admins values ('${ADMIN}');
insert into public.funciones values ('${RH}','N:pos.permisos'),('${GEST}','N:planilla.gestionar'),('${GEST}','N:planilla.mia');
insert into public.posiciones_borrador (tenant_id, nombre, checks) values
  ('${T}','Recursos Humanos','{"N:planilla.gestionar":true}'), ('${T}','Soporte','{"N:planilla.mia":true}'), ('${T2}','Ajena','{"N:planilla.gestionar":true}');
`;

const db = new PGlite();
await db.exec(ESQUEMA);
await db.exec(MIG);
await db.exec(MIG); // idempotente
check(true, "la migración corre dos veces sin romperse");

const como = async (uid: string | null) => { await db.exec(`select set_config('test.uid', '${uid ?? ""}', false)`); };
// deno-lint-ignore no-explicit-any
const uno = async (sql: string): Promise<any> => Object.values((await db.query(sql)).rows[0] as object)[0];
const falla = async (sql: string) => { try { await db.query(sql); return ""; } catch (e) { return String((e as Error).message); } };
// deno-lint-ignore no-explicit-any
const lista = async (): Promise<any> => await uno("select public.funciones_opcionales()");
const ids = (l: { funciones: { funcion: string }[] }) => l.funciones.map((f) => f.funcion).join(",");

// ── Punto de partida: todo apagado ──
await como(DUENO);
let l = await lista();
check(l.nivel === "dueno" && ids(l) === "planilla,mi_pago", "el Dueño ve todas las funciones");
check(l.funciones.every((f: { dueno: boolean; admin: boolean }) => !f.dueno && !f.admin), "todas empiezan apagadas");
check(l.apagadas.length === 3, "las 3 casillas de Planilla están apagadas");
check(await uno("select public.planilla_puedo('gestionar')") === true, "el Dueño sigue pasando solo a Planilla");
check(await uno("select public.planilla_mia_puedo()") === true, "el Dueño sigue pasando solo a Mi pago");
await como(ADMIN);
l = await lista();
check(l.nivel === "admin" && l.funciones.length === 0, "el Admin no ve nada si el Dueño no encendió");
await como(RH);
l = await lista();
check(l.nivel === "rrhh" && l.funciones.length === 0, "RR. HH. no ve nada");
await como(GEST);
l = await lista();
check(l.nivel === null && l.funciones.length === 0 && l.apagadas.length === 3, "una persona normal no ve la lista, pero sabe qué casillas no valen");
check(await uno("select public.planilla_puedo('gestionar')") === false, "con la casilla pero la función apagada, NO entra a Planilla");
check(await uno("select public.planilla_mia_puedo()") === false, "ni a Mi pago");

// ── Quién puede encender qué ──
await como(ADMIN);
check((await falla("select public.funcion_opcional_poner('planilla','dueno',true)")).includes("Solo el Dueño"), "el Admin no puede decidir por el Dueño");
check((await falla("select public.funcion_opcional_poner('planilla','admin',true)")).includes("todavía no"), "el Admin no pone en marcha lo que el Dueño no encendió");
await como(RH);
check((await falla("select public.funcion_opcional_poner('planilla','admin',true)")).includes("Solo un Admin"), "RR. HH. no pone en marcha");
await como(DUENO);
check((await falla("select public.funcion_opcional_poner('inventada','dueno',true)")).includes("no existe"), "una función inventada se rechaza");
check((await falla("select public.funcion_opcional_poner('planilla','jefe',true)")).includes("Nivel"), "un nivel inventado se rechaza");
await como(null);
check((await falla("select public.funciones_opcionales()")).includes("Sin sesión"), "sin sesión no hay lista");

// ── Paso 1: el Dueño enciende ──
await como(DUENO);
await db.query("select public.funcion_opcional_poner('planilla','dueno',true)");
await db.query("select public.funcion_opcional_poner('planilla','dueno',true)"); // repetir no duplica historial
await como(ADMIN);
l = await lista();
check(ids(l) === "planilla" && l.funciones[0].dueno && !l.funciones[0].admin, "ahora el Admin ve solo Planilla, sin poner en marcha");
await como(RH);
check((await lista()).funciones.length === 0, "RR. HH. aún no la ve");
await como(GEST);
check(await uno("select public.planilla_puedo('gestionar')") === false, "encendida por el Dueño pero no en marcha: todavía no entra");
check(await uno("select public.funcion_en_marcha('planilla')") === false, "no está en marcha");

// ── Paso 2: el Admin la pone en marcha ──
await como(ADMIN);
await db.query("select public.funcion_opcional_poner('planilla','admin',true)");
await como(RH);
l = await lista();
check(ids(l) === "planilla", "ahora RR. HH. ve Planilla");
check(l.funciones[0].posiciones.join() === "Recursos Humanos", "y a qué Posiciones está dada (solo de su empresa)");
check(l.apagadas.join() === "N:planilla.mia", "solo queda apagada la casilla de Mi pago");
await como(GEST);
check(await uno("select public.planilla_puedo('gestionar')") === true, "en marcha + casilla: entra a Planilla");
check(await uno("select public.planilla_puedo('aprobar')") === false, "pero no aprueba (no tiene esa casilla)");
check(await uno("select public.planilla_mia_puedo()") === false, "Mi pago es otra función: sigue apagada");
await como(NADIE);
check(await uno("select public.planilla_puedo('gestionar')") === false, "en marcha pero sin casilla: no entra");

// ── Otra empresa no se entera ──
await como(OTRA);
l = await lista();
check(l.funciones.every((f: { dueno: boolean }) => !f.dueno) && l.apagadas.length === 3, "la otra empresa sigue con todo apagado");
check(await uno("select public.funcion_en_marcha('planilla')") === false, "y no está en marcha allá");

// ── El Dueño apaga: todo lo de abajo deja de valer, pero se recuerda ──
await como(DUENO);
await db.query("select public.funcion_opcional_poner('planilla','dueno',false)");
await como(GEST);
check(await uno("select public.planilla_puedo('gestionar')") === false, "el Dueño apagó: ya no entra");
await como(ADMIN);
check((await lista()).funciones.length === 0, "y al Admin le desaparece");
await como(DUENO);
l = await lista();
check(l.funciones[0].admin === false, "para el Dueño figura como no en marcha");
await db.query("select public.funcion_opcional_poner('planilla','dueno',true)");
await como(GEST);
check(await uno("select public.planilla_puedo('gestionar')") === true, "al volver a encender, vuelve como estaba (el Admin no repite)");

// ── Historial ──
await como(DUENO);
const h = await uno("select public.funciones_opcionales_historial()");
check(h.length === 4, "historial: 4 cambios (encender, poner en marcha, apagar, encender) sin duplicados");
check(h.some((x: { nivel: string; por: string }) => x.nivel === "admin" && x.por === "Ana Admin"), "dice quién lo hizo");
await como(RH);
check((await falla("select public.funciones_opcionales_historial()")).includes("historial"), "RR. HH. no ve el historial");
await como(OTRA);
check((await uno("select public.funciones_opcionales_historial()")).length === 0, "la otra empresa no ve este historial");

// ── Las tablas están cerradas ──
const priv = await db.query(`select count(*)::int n from information_schema.role_table_grants
  where table_name in ('funciones_empresa','funciones_empresa_historial') and grantee in ('authenticated','anon','PUBLIC')`);
check((priv.rows[0] as { n: number }).n === 0, "nadie lee ni escribe las tablas directo");

for (const m of mal) console.log("✗ " + m);
console.log(`${ok.length}/${ok.length + mal.length} en verde`);
if (mal.length) Deno.exit(1);
