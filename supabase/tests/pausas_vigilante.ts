// PAUSAS Y ARGOS (migración 20261201205122_pausas_reglas_y_vigilante.sql), probado
// contra un Postgres de verdad (PGlite) con un esquema mínimo hecho a mano: solo lo
// que esas funciones leen. La parte 8 (los parches a funciones de prod) se ensayó
// contra prod en una transacción que se deshizo; aquí se corta antes.
//
//   npx -y deno run -A --node-modules-dir=none --no-lock supabase/tests/pausas_vigilante.ts
//
// Escenarios (decisiones del dueño, 01/12/2026):
//   1. Dentro de su pausa: nada.
//   2. Se acabó: aviso a la persona y al supervisor (una sola vez).
//   3. Pasó el margen: salida, fuera de su sala, pausa cerrada.
//   4. Los minutos son del DÍA: lo usado antes descuenta.
//   5. Empresa que no desconecta: avisa, pero no marca salida.
//   6. Excepción por persona y margen por Posición mandan sobre la empresa.
//   7. La pausa del menú (turno_pausas) cuenta igual que la de Cowork.
import { PGlite } from "npm:@electric-sql/pglite@0.3";

const MIG = Deno.readTextFileSync(new URL("../migrations/20261201205122_pausas_reglas_y_vigilante.sql", import.meta.url));
const corte = MIG.indexOf("-- ─── 8.");
const fin8 = MIG.indexOf("-- ─── 9.");
if (corte < 0 || fin8 < 0) throw new Error("la migración cambió de forma");
const SIN_PARCHES = MIG.slice(0, corte) + MIG.slice(fin8);

const ok: string[] = [], mal: string[] = [];
const check = (c: boolean, m: string) => (c ? ok : mal).push(m);

const T = "30869615-f579-4981-8a1f-dbebc61eae2d"; // Kash (la migración la siembra)
const T2 = "22222222-2222-2222-2222-222222222222";
const ANA = "a0000000-0000-0000-0000-000000000001";
const BETO = "b0000000-0000-0000-0000-000000000002";
const CIRO = "c0000000-0000-0000-0000-000000000003";
const JEFE = "f0000000-0000-0000-0000-00000000000f";
const MOD60 = "d0000000-0000-0000-0000-000000000060";

const ESQUEMA = `
create role authenticated; create role anon; create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table public.tenants (id uuid primary key);
create table public.profiles (id uuid primary key, full_name text);
create table public.tenant_members (user_id uuid, tenant_id uuid);
create table public.cowork_breaks (id uuid primary key default gen_random_uuid(), user_id uuid, kind text, started_at timestamptz, ended_at timestamptz, auto_closed boolean default false);
create table public.turno_pausas (id uuid primary key default gen_random_uuid(), user_id uuid, kind text, inicio timestamptz, fin timestamptz);
create table public.turno_marcas (id uuid primary key default gen_random_uuid(), user_id uuid, inicio timestamptz, fin timestamptz, cierre text);
create table public.cowork_room_assignments (user_id uuid, is_active boolean);
create table public.pausas_modalidades (id uuid primary key, tenant_id uuid, nombre text, comida_min int, bano_min int, activa boolean default true, orden int, updated_at timestamptz);
create table public.posicion_de (user_id uuid, modalidad_id uuid);
create table public.avisos (user_id uuid, tipo text, titulo text, mensaje text);
create function public.current_tenant_id() returns uuid language sql as $$ select '${T}'::uuid $$;
create function public.es_dueno(_u uuid) returns boolean language sql as $$ select false $$;
create function public.puede_vigilar(_u uuid) returns boolean language sql as $$ select true $$;
create function public.puede_vigilar_a(_a uuid, _b uuid) returns boolean language sql as $$ select true $$;
create function public.puedo_configurar_empresa() returns boolean language sql as $$ select true $$;
create function public.destinatarios_de_aviso(_t uuid) returns table(user_id uuid) language sql as $$ select '${JEFE}'::uuid $$;
create function public.argos_caso_avisar(_uid uuid, _tipo text, _titulo text, _mensaje text, _link text, _caso uuid, _prioridad text default 'medium')
  returns void language sql as $$ insert into public.avisos values (_uid, _tipo, _titulo, _mensaje) $$;
-- La de prod (por Posición) en chico: modalidad asignada o 30/10 de base.
create function public.argos_pausas_de(_uid uuid) returns table(modalidad_id uuid, nombre text, comida_min integer, bano_min integer, origen text)
language sql stable as $$
  select m.id, m.nombre, m.comida_min, m.bano_min, 'puesto' from public.posicion_de p join public.pausas_modalidades m on m.id = p.modalidad_id where p.user_id = _uid
  union all select null, null, 30, 10, 'base' where not exists (select 1 from public.posicion_de p where p.user_id = _uid)
$$;
insert into public.tenants values ('${T}'), ('${T2}');
insert into public.profiles values ('${ANA}', 'Ana'), ('${BETO}', 'Beto'), ('${CIRO}', 'Ciro'), ('${JEFE}', 'Jefe');
insert into public.tenant_members values ('${ANA}', '${T}'), ('${BETO}', '${T}'), ('${CIRO}', '${T2}'), ('${JEFE}', '${T}');
insert into public.pausas_modalidades (id, tenant_id, nombre, comida_min, bano_min, updated_at) values ('${MOD60}', '${T}', '1 hora', 60, 10, now());
`;

const db = new PGlite();
await db.exec(ESQUEMA);
try {
  await db.exec(SIN_PARCHES);
  check(true, "la migración carga (sin la parte 8)");
} catch (e) {
  console.error(e);
  Deno.exit(1);
}

// deno-lint-ignore no-explicit-any
const q = async (s: string): Promise<any[]> => (await db.query(s)).rows;
const avisos = async (uid: string, tipo?: string) =>
  (await q(`select tipo, mensaje from avisos where user_id = '${uid}'${tipo ? ` and tipo = '${tipo}'` : ""}`));
const limpiar = () => db.exec(`delete from cowork_breaks; delete from turno_pausas; delete from turno_marcas; delete from avisos;
  delete from cowork_room_assignments; delete from pausas_vencidas; delete from pausas_excepcion_persona; delete from posicion_de;
  update pausas_modalidades set margen_comida_min = null, margen_bano_min = null;`);
const hace = (min: number) => `now() - interval '${min} minutes'`;

// Kash viene sembrada: comida no pagada, 10/5, desconecta.
const k = (await q(`select * from pausas_reglas_empresa where tenant_id = '${T}'`))[0];
check(k && k.comida_pagada === false && k.desconectar === true && k.margen_comida_min === 10 && k.margen_bano_min === 5,
  "Kash: comida no pagada, margen 10/5, desconecta");

// 1. Dentro de su pausa: nada.
await limpiar();
await db.exec(`insert into turno_marcas (user_id, inicio) values ('${ANA}', ${hace(120)});
  insert into cowork_breaks (user_id, kind, started_at) values ('${ANA}', 'almuerzo', ${hace(20)});`);
await q(`select vigilar_pausas()`);
check((await avisos(ANA)).length === 0 && (await avisos(JEFE)).length === 0, "1. comida de 20 de 30 min: ni un aviso");
const p1 = (await q(`select * from pausas_abiertas()`))[0];
check(p1?.limite_min === 30 && p1?.margen_min === 10 && p1?.grupo === "comida", "1. límite 30 y margen 10 (empresa)");

// 2. Se acabó (35 min de 30): aviso a la persona y al jefe, una sola vez; sin salida aún.
await db.exec(`update cowork_breaks set started_at = ${hace(35)}`);
await q(`select vigilar_pausas()`);
await q(`select vigilar_pausas()`);
const a2 = await avisos(ANA, "pausa_vencida_persona");
check(a2.length === 1 && /10 min/.test(a2[0].mensaje), "2. a la persona: un aviso con «10 min» para volver");
check((await avisos(JEFE, "pausa_vencida")).length === 1, "2. al supervisor: un aviso");
check((await q(`select * from turno_marcas where fin is null`)).length === 1, "2. todavía sin salida (está en el margen)");

// 3. Pasó el margen (45 min de 30+10): salida, fuera de su sala, pausa cerrada.
await db.exec(`insert into cowork_room_assignments values ('${ANA}', true); update cowork_breaks set started_at = ${hace(45)}`);
await q(`select vigilar_pausas()`);
check((await q(`select * from turno_marcas where fin is not null and cierre = 'sistema'`)).length === 1, "3. se le marcó salida");
check((await q(`select * from cowork_breaks where ended_at is not null and auto_closed`)).length === 1, "3. la pausa se cerró sola");
check((await q(`select * from cowork_room_assignments where is_active`)).length === 0, "3. salió de su sala");
check((await avisos(ANA, "pausa_salida")).length === 1 && (await avisos(JEFE, "pausa_salida_supervisor")).length === 1,
  "3. avisos de salida a la persona y al supervisor");
await q(`select vigilar_pausas()`);
check((await avisos(ANA, "pausa_salida")).length === 1, "3. no se repite");

// 4. Minutos del día: 8 min de baño antes → el baño nuevo vence a los 2 min.
await limpiar();
await db.exec(`insert into turno_marcas (user_id, inicio) values ('${BETO}', ${hace(180)});
  insert into cowork_breaks (user_id, kind, started_at, ended_at) values ('${BETO}', 'bano', ${hace(100)}, ${hace(92)});
  insert into cowork_breaks (user_id, kind, started_at) values ('${BETO}', 'bano', ${hace(3)});`);
const p4 = (await q(`select round(extract(epoch from vence_at - inicio)/60) as v, round(extract(epoch from corta_at - inicio)/60) as c, usado_antes_seg from pausas_abiertas()`))[0];
check(Number(p4?.v) === 2 && Number(p4?.c) === 7, `4. baño: vence a los 2 min y corta a los 7 (dio ${p4?.v}/${p4?.c})`);
await q(`select vigilar_pausas()`);
check((await avisos(BETO, "pausa_vencida_persona")).length === 1 && (await q(`select * from turno_marcas where fin is null`)).length === 1,
  "4. a los 3 min: avisado, sin salida");
// Una comida NO gasta el baño.
await db.exec(`delete from cowork_breaks; insert into cowork_breaks (user_id, kind, started_at, ended_at) values ('${BETO}', 'almuerzo', ${hace(100)}, ${hace(70)});
  insert into cowork_breaks (user_id, kind, started_at) values ('${BETO}', 'bano', ${hace(3)});`);
const p4b = (await q(`select round(extract(epoch from vence_at - inicio)/60) as v from pausas_abiertas()`))[0];
check(Number(p4b?.v) === 10, "4. la comida no descuenta del baño");

// 5. Empresa que no desconecta (la otra empresa, sin reglas = no desconecta).
await limpiar();
await db.exec(`insert into turno_marcas (user_id, inicio) values ('${CIRO}', ${hace(200)});
  insert into cowork_breaks (user_id, kind, started_at) values ('${CIRO}', 'almuerzo', ${hace(90)});`);
await q(`select vigilar_pausas()`);
const a5 = await avisos(CIRO, "pausa_vencida_persona");
check(a5.length === 1 && /no se paga/.test(a5[0].mensaje) && !/salida/.test(a5[0].mensaje), "5. avisa que no se paga, sin amenazar con salida");
check((await q(`select * from turno_marcas where fin is null`)).length === 1, "5. nunca marca salida");

// 6. Posición «1 hora» con margen propio, y excepción de la persona encima.
await limpiar();
await db.exec(`insert into posicion_de values ('${ANA}', '${MOD60}'); update pausas_modalidades set margen_comida_min = 15;`);
const r6 = (await q(`select * from pausa_reglas_de('${ANA}')`))[0];
check(r6.comida_min === 60 && r6.margen_comida_min === 15 && r6.margen_bano_min === 5, "6. la Posición manda: 60 min y margen 15");
await db.exec(`insert into pausas_excepcion_persona (user_id, tenant_id, comida_min, margen_comida_min) values ('${ANA}', '${T}', 45, 3)`);
const r6b = (await q(`select * from pausa_reglas_de('${ANA}')`))[0];
check(r6b.comida_min === 45 && r6b.margen_comida_min === 3 && r6b.bano_min === 10, "6. la excepción de la persona manda sobre la Posición");

// 7. La pausa del menú (turno_pausas) también se vigila y también cuenta como pausa.
await limpiar();
await db.exec(`insert into turno_marcas (user_id, inicio) values ('${BETO}', ${hace(200)});
  insert into turno_pausas (user_id, kind, inicio) values ('${BETO}', 'almuerzo', ${hace(41)});`);
check((await q(`select en_pausa('${BETO}') as x`))[0].x === true, "7. en_pausa ve la pausa del menú");
await q(`select vigilar_pausas()`);
check((await q(`select * from turno_pausas where fin is not null`)).length === 1 && (await q(`select * from turno_marcas where fin is not null`)).length === 1,
  "7. la pausa del menú vencida (41 de 30+10) también corta");

// 8. Guardar ajustes.
await db.exec(`select pausas_reglas_guardar(true, false, 7, 3, false, true)`);
const r8 = (await q(`select * from pausas_reglas_de_mi_empresa()`))[0];
check(r8.comida_pagada === true && r8.desconectar === false && r8.margen_comida_min === 7 && r8.avisar_supervisor === false, "8. la empresa guarda sus reglas");
await db.exec(`select pausas_excepcion_guardar('${ANA}', null, null, null, null, '')`);
check((await q(`select * from pausas_excepcion_persona where user_id = '${ANA}'`)).length === 0, "8. una excepción vacía se borra");

for (const m of ok) console.log("ok ", m);
for (const m of mal) console.log("MAL", m);
console.log(`\n${ok.length} ok, ${mal.length} mal`);
if (mal.length) Deno.exit(1);
