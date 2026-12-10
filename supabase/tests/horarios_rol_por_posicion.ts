// HORARIOS POR ROL: manda «Gestionar horarios» de la Posición (20261209160000) contra
// un Postgres de verdad (PGlite).
//
//   npx -y deno run -A --node-modules-dir=none --no-lock supabase/tests/horarios_rol_por_posicion.ts
import { PGlite } from "npm:@electric-sql/pglite@0.3";

const MIG = Deno.readTextFileSync(new URL("../migrations/20261209160000_horarios_rol_por_posicion.sql", import.meta.url));
const ok: string[] = [], mal: string[] = [];
const check = (c: boolean, m: string) => (c ? ok : mal).push(m);

const T = "30869615-f579-4981-8a1f-dbebc61eae2d", T2 = "99999999-0000-0000-0000-000000000009";
const DUENO = "d0000000-0000-0000-0000-000000000000";
const RRHH = "a0000000-0000-0000-0000-000000000001";   // Posición con «Gestionar horarios», rol hhrr
const ADMIN = "a0000000-0000-0000-0000-000000000002";  // Posición con «Gestionar horarios», rol admin
const APAGADA = "a0000000-0000-0000-0000-000000000003"; // tiene la Posición pero está deshabilitada
const CHAT = "b0000000-0000-0000-0000-000000000001";   // sin el permiso
const OTRA = "c0000000-0000-0000-0000-000000000001";   // de otra empresa, con el permiso

const db = new PGlite();
await db.exec(`
create role authenticated; create role anon;
create function auth_uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create schema auth; create function auth.uid() returns uuid language sql stable as $$ select public.auth_uid() $$;
create table public.tenant_members (user_id uuid, tenant_id uuid, created_at timestamptz default now());
create table public.tenant_owners (user_id uuid, tenant_id uuid);
create table public.user_roles (user_id uuid, role text);
create table public.personas_borrador_marcas (user_id uuid, deshabilitada boolean);
create table public.funciones (user_id uuid, clave text);
create table public.roles_config (name text, tenant_id uuid, hora_entrada time, hora_salida time, comida_min int, bano_min int, tolerancia_min int, is_active boolean default true);
create table public.rol_turnos (id uuid primary key default gen_random_uuid(), tenant_id uuid, role text, nombre text, hora_entrada time, hora_salida time, orden int, unique (tenant_id, role, nombre));
create function public.current_tenant_id() returns uuid language sql stable security definer as
  $$ select m.tenant_id from public.tenant_members m where m.user_id = auth.uid() order by created_at limit 1 $$;
create function public.es_dueno(_u uuid) returns boolean language sql stable security definer as
  $$ select exists(select 1 from public.tenant_owners o where o.user_id = _u and (public.current_tenant_id() is null or o.tenant_id = public.current_tenant_id())) $$;
create function public.tiene_funcion(_u uuid, _c text) returns boolean language sql stable security definer as
  $$ select not coalesce((select m.deshabilitada from public.personas_borrador_marcas m where m.user_id=_u), false)
       and (public.es_dueno(_u) or exists(select 1 from public.funciones f where f.user_id = _u and f.clave = _c)) $$;
insert into tenant_members (user_id, tenant_id) values ('${DUENO}','${T}'),('${RRHH}','${T}'),('${ADMIN}','${T}'),('${APAGADA}','${T}'),('${CHAT}','${T}'),('${OTRA}','${T2}');
insert into tenant_owners values ('${DUENO}','${T}');
insert into user_roles values ('${RRHH}','hhrr'),('${ADMIN}','admin'),('${CHAT}','chatter');
insert into funciones values ('${RRHH}','N:horarios.gestionar'),('${ADMIN}','N:horarios.gestionar'),('${APAGADA}','N:horarios.gestionar'),('${OTRA}','N:horarios.gestionar');
insert into personas_borrador_marcas values ('${APAGADA}', true);
insert into roles_config (name, tenant_id, hora_entrada, hora_salida, comida_min, bano_min, tolerancia_min) values
  ('chatter','${T}','08:00','16:00',30,10,5),('hhrr','${T}','08:00','16:00',30,10,5),('admin','${T}','08:00','16:00',30,10,5),('chatter','${T2}','08:00','16:00',30,10,5);
`);
// deno-lint-ignore no-explicit-any
const q = async (s: string): Promise<any[]> => (await db.query(s)).rows;
const como = (u: string) => db.exec(`select set_config('test.uid', '${u}', false)`);
const falla = async (s: string): Promise<string> => { try { await q(s); return ""; } catch (e) { return String((e as Error).message || e); } };
const guardar = (rol: string) => `select argos_horario_rol('${rol}', '10:00', '19:00', 60, 10, 5)`;
const hora = async (rol: string, t = T) => (await q(`select hora_entrada::text as h from roles_config where name='${rol}' and tenant_id='${t}'`))[0].h;

try { await db.exec(MIG); await db.exec(MIG); check(true, "1. la migración carga, y dos veces seguidas"); } catch (e) { console.error(e); Deno.exit(1); }

await como(RRHH);
check(!(await falla(guardar("chatter"))) && (await hora("chatter")) === "10:00:00", "2. RR. HH. con «Gestionar horarios» cambia el horario de Chatter");
check(!(await falla(`select argos_turno_rol_set('chatter', 'PM', '14:00', '22:00', 1)`)), "2. y le agrega otro turno al rol");
const tid = (await q(`select id from rol_turnos where role='chatter' and nombre='PM'`))[0].id;
check(!(await falla(`select argos_turno_rol_borrar('${tid}')`)), "2. y lo puede borrar");
check((await falla(guardar("hhrr"))).includes("No tienes la opción"), "3. pero no la plantilla de su PROPIO rol");
check((await falla(guardar("admin"))).includes("No tienes la opción"), "3. ni la del rol admin");
await como(ADMIN);
check(!(await falla(guardar("chatter"))), "4. la Posición Admin con el permiso también puede");
check((await falla(guardar("admin"))).includes("No tienes la opción"), "4. pero no su propio rol admin");
await como(CHAT);
check((await falla(guardar("chatter"))).includes("No tienes la opción"), "5. sin el permiso, no");
check((await falla(`select argos_turno_rol_set('chatter', 'X', '14:00', '22:00', 1)`)).includes("No tienes la opción"), "5. ni agrega turnos");
await como(APAGADA);
check((await falla(guardar("chatter"))).includes("No tienes la opción"), "6. una cuenta deshabilitada, no");
await como(OTRA);
await q(guardar("chatter")).catch(() => null);
check((await hora("chatter")) === "10:00:00" && (await hora("chatter", T2)) === "10:00:00", "7. alguien de otra empresa solo toca lo suyo");
await como(DUENO);
check(!(await falla(guardar("admin"))) && (await hora("admin")) === "10:00:00", "8. el dueño cambia cualquiera, también admin");
await db.exec(`select set_config('test.uid', '', false)`);
check((await falla(guardar("chatter"))).includes("No tienes la opción"), "9. sin sesión, no");
check((await q(`select has_function_privilege('anon', 'public.horarios_rol_puede(text)', 'execute') as x`))[0].x === false, "9. la regla no está abierta a anónimos");

console.log(ok.map((m) => "✔ " + m).join("\n"));
if (mal.length) console.log(mal.map((m) => "✘ " + m).join("\n"));
console.log(`\n${ok.length} bien, ${mal.length} mal`);
if (mal.length) Deno.exit(1);
