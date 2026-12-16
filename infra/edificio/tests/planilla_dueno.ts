// Quién abre la planilla en el edificio (infra/edificio/migraciones/20261215121000_planilla_dueno_plataforma.sql
// y 20261216100000_planilla_dueno_cliente.sql).
//   deno run -A --node-modules-dir=none --no-lock infra/edificio/tests/planilla_dueno.ts
import { PGlite } from "npm:@electric-sql/pglite@0.3";

const MIG = Deno.readTextFileSync(new URL("../migraciones/20261215121000_planilla_dueno_plataforma.sql", import.meta.url));
const MIG2 = Deno.readTextFileSync(new URL("../migraciones/20261216100000_planilla_dueno_cliente.sql", import.meta.url));
let mal = 0;
const check = (c: boolean, m: string) => { console.log(c ? "✔" : "✘", m); if (!c) mal++; };
const KASH = "30869615-f579-4981-8a1f-dbebc61eae2d";
const db = new PGlite();
await db.exec(`
create role authenticated; create role anon; create schema auth;
create table public.sesion (uid uuid, foco uuid, dueno boolean, plataforma boolean, marcha boolean, claves text[]);
insert into public.sesion values (null, null, false, false, false, '{}');
create table public.tenants (id uuid, organizacion_id uuid);
create table public.organizacion_admins (organizacion_id uuid, user_id uuid, principal boolean);
create function auth.uid() returns uuid language sql stable as $$ select uid from public.sesion $$;
create function public.current_tenant_id() returns uuid language sql stable as $$ select foco from public.sesion $$;
create function public.es_dueno(_u uuid) returns boolean language sql stable as $$ select dueno from public.sesion $$;
create function public.es_dueno_de_plataforma() returns boolean language sql stable as $$ select plataforma from public.sesion $$;
create function public.funcion_en_marcha(_f text) returns boolean language sql stable as $$ select marcha from public.sesion $$;
create function public.tiene_funcion(_u uuid, _c text) returns boolean language sql stable as $$ select _c = any(claves) from public.sesion $$;
create function public.planilla_puedo(_que text) returns boolean language sql stable security definer as $$ select false $$;
revoke all on function public.planilla_puedo(text) from public, anon; grant execute on function public.planilla_puedo(text) to authenticated;
insert into public.tenants values ('${KASH}');`);
let freno = "";
try { await db.exec(MIG); } catch (e) { freno = String(e); }
let freno2 = "";
try { await db.exec(MIG2); } catch (e) { freno2 = String(e); }
check(freno.includes("SOLO para el edificio") && freno2.includes("SOLO para el edificio"), "en una base con Kash las dos se niegan a correr");
await db.exec(`delete from public.tenants`);
const U = "a0000000-0000-0000-0000-000000000001", U2 = "a0000000-0000-0000-0000-000000000002", U3 = "a0000000-0000-0000-0000-000000000003";
const A = "b0000000-0000-0000-0000-000000000001", B = "b0000000-0000-0000-0000-000000000002", SUELTA = "b0000000-0000-0000-0000-000000000003";
const O1 = "c0000000-0000-0000-0000-000000000001", O2 = "c0000000-0000-0000-0000-000000000002";
// U2 es el Dueño del cliente 1 (agencia A); U3, otro admin de ese cliente. B es de otro cliente.
await db.exec(`insert into public.tenants values ('${A}', '${O1}'), ('${B}', '${O2}'), ('${SUELTA}', null);
  insert into public.organizacion_admins values ('${O1}', '${U2}', true), ('${O1}', '${U3}', false);`);
const puedo = async (s: { uid?: string | null; foco?: string | null; dueno?: boolean; plataforma?: boolean; marcha?: boolean; claves?: string[] }, que = "gestionar") => {
  const v = { uid: U, foco: A, dueno: false, plataforma: false, marcha: false, claves: [], ...s };
  await db.query(`update public.sesion set uid=$1, foco=$2, dueno=$3, plataforma=$4, marcha=$5, claves=$6`, [v.uid, v.foco, v.dueno, v.plataforma, v.marcha, v.claves]);
  return (await db.query<{ p: boolean }>(`select public.planilla_puedo($1) p`, [que])).rows[0].p;
};
await db.exec(MIG); await db.exec(MIG);
check(!(await puedo({ uid: U2 })), "antes del cambio, el Dueño del cliente no entraba");
await db.exec(MIG2); await db.exec(MIG2);
check(await puedo({ uid: U2 }) && await puedo({ uid: U2 }, "aprobar"), "el Dueño del cliente gestiona y aprueba en su empresa");
check(!(await puedo({ uid: U2, foco: B })), "en la empresa de otro cliente, no");
check(!(await puedo({ uid: U2, foco: SUELTA })) && !(await puedo({ uid: U2, foco: null })), "ni en una agencia sin cliente, ni sin agencia");
check(!(await puedo({ uid: U3 })), "otro admin del mismo cliente, no");
check(await puedo({ plataforma: true }) && await puedo({ plataforma: true }, "aprobar"), "el dueño de la plataforma, con una agencia en foco, gestiona y aprueba");
check(!(await puedo({ plataforma: true, foco: null })), "sin agencia en foco, no");
check(!(await puedo({ plataforma: true }, "otra")), "una opción que no existe, no");
check(!(await puedo({ plataforma: true, uid: null })), "sin sesión, no");
check(!(await puedo({})), "una persona cualquiera, no");
check(await puedo({ dueno: true }), "el dueño de la agencia sigue entrando");
check(!(await puedo({ claves: ["N:planilla.gestionar"] })) && await puedo({ claves: ["N:planilla.gestionar"], marcha: true }), "por Posición, solo si la función está en marcha");
const ver = (await db.query<{ a: boolean; b: boolean }>(`select has_function_privilege('anon','public.planilla_puedo(text)','execute') a, has_function_privilege('authenticated','public.planilla_puedo(text)','execute') b`)).rows[0];
check(!ver.a && ver.b, "un anónimo no la llama");
Deno.exit(mal ? 1 : 0);
