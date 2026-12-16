// Quién abre la planilla en el edificio (infra/edificio/migraciones/20261215121000_planilla_dueno_plataforma.sql).
//   deno run -A --node-modules-dir=none --no-lock infra/edificio/tests/planilla_dueno.ts
import { PGlite } from "npm:@electric-sql/pglite@0.3";

const MIG = Deno.readTextFileSync(new URL("../migraciones/20261215121000_planilla_dueno_plataforma.sql", import.meta.url));
let mal = 0;
const check = (c: boolean, m: string) => { console.log(c ? "✔" : "✘", m); if (!c) mal++; };
const KASH = "30869615-f579-4981-8a1f-dbebc61eae2d";
const db = new PGlite();
await db.exec(`
create role authenticated; create role anon; create schema auth;
create table public.sesion (uid uuid, foco uuid, dueno boolean, plataforma boolean, marcha boolean, claves text[]);
insert into public.sesion values (null, null, false, false, false, '{}');
create table public.tenants (id uuid);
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
check(freno.includes("SOLO para el edificio"), "en una base con Kash se niega a correr");
await db.exec(`delete from public.tenants`);
await db.exec(MIG); await db.exec(MIG);
const U = "a0000000-0000-0000-0000-000000000001", A = "b0000000-0000-0000-0000-000000000001";
const puedo = async (s: { uid?: string | null; foco?: string | null; dueno?: boolean; plataforma?: boolean; marcha?: boolean; claves?: string[] }, que = "gestionar") => {
  const v = { uid: U, foco: A, dueno: false, plataforma: false, marcha: false, claves: [], ...s };
  await db.query(`update public.sesion set uid=$1, foco=$2, dueno=$3, plataforma=$4, marcha=$5, claves=$6`, [v.uid, v.foco, v.dueno, v.plataforma, v.marcha, v.claves]);
  return (await db.query<{ p: boolean }>(`select public.planilla_puedo($1) p`, [que])).rows[0].p;
};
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
