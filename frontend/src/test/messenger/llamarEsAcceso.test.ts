import { describe, expect, it } from "vitest";
import translations from "@/lib/i18n";
import { TODAS_LAS_CLAVES } from "@/lib/posiciones/catalogo";
import { decisionPosicion, type FuncionesPosicion } from "@/lib/posiciones/permisos";
import {
  CODIGOS_DE_LLAMAR, codigoDeLlamar, DEVOLVER_LLAMADA_MIN, devolucionVigente, ErrorConCodigo,
  FUNCION_CREAR_MEET, FUNCION_LLAMAR, FUNCION_LLAMAR_GRUPO, puedeIniciarDesdeElChat,
} from "@/lib/permisoDeLlamar";
import {
  aGuardar, CLAVES_CON_INTERRUPTOR, esInterruptoresDePersona, INTERRUPTORES, opcionPermitida, ultimoCambio, valorDe,
  type FilaInterruptor,
} from "@/lib/posiciones/interruptores";
import { conversacionDeSala } from "../../../../supabase/functions/_shared/llamar-permiso";

// LLAMAR ES UN ACCESO + INTERRUPTORES POR PERSONA (decisiones de Alvaro,
// 02/12/2026): «no todos pueden llamar; todos pueden recibir». Cerrado por
// defecto, lo hace cumplir el servidor, se puede devolver una perdida en 30
// minutos, y una lista corta de ajustes por persona que gana a la Posición.

const leer = (m: unknown) => Object.values(m as Record<string, string>)[0] ?? "";
const MIGRACION = leer(import.meta.glob("../../../../supabase/migrations/20261203055152_llamar_es_acceso.sql", { query: "?raw", import: "default", eager: true }));
const TOKEN = leer(import.meta.glob("../../../../supabase/functions/livekit-token/index.ts", { query: "?raw", import: "default", eager: true }));
const MEET_ROOM = leer(import.meta.glob("../../../../supabase/functions/meet-room/index.ts", { query: "?raw", import: "default", eager: true }));
const CABECERA = leer(import.meta.glob("../../pages/messenger/components/ChatHeader.tsx", { query: "?raw", import: "default", eager: true }));
const MEET_PAGE = leer(import.meta.glob("../../pages/meet/MeetPage.tsx", { query: "?raw", import: "default", eager: true }));
const EDITOR = leer(import.meta.glob("../../components/ajustes/EditorAccesosPersona.tsx", { query: "?raw", import: "default", eager: true }));
const VIDEO_CALL = leer(import.meta.glob("../../hooks/useVideoCall.ts", { query: "?raw", import: "default", eager: true }));

const base: FuncionesPosicion = { uid: "u", aplica: true, total: false, bloqueada: false, checks: {} };
const dic = translations as unknown as Record<string, { es?: string; en?: string }>;

describe("1 · cuatro opciones de Posición, cerradas por defecto", () => {
  it("las claves están en el catálogo de la pantalla y en el de la base", () => {
    for (const k of [FUNCION_LLAMAR, FUNCION_LLAMAR_GRUPO, FUNCION_CREAR_MEET, "N:meet.invitar_externos"]) {
      expect(TODAS_LAS_CLAVES).toContain(k);
    }
    expect(MIGRACION).toContain("(''N:msg.llamar_grupo'',''Mensajes''),");
    expect(MIGRACION).toContain("(''N:meet.crear'',''Reuniones''),");
    expect(MIGRACION).toContain("'''N:msg.llamar'',''N:msg.llamar_grupo'',");
    expect(MIGRACION).toContain("'''Meet|Terminar reunión'',''N:meet.crear'',");
    expect(MIGRACION).toContain("pg_get_functiondef('public.posiciones_funciones_catalogo'::regproc)");
    expect(MIGRACION).toContain("pg_get_functiondef('public.posicion_clave_valida'::regproc)");
  });
  it("sin la opción no hay botones: el valor por defecto es «no»", () => {
    expect(CABECERA).toContain("canFunction(FUNCION_LLAMAR, false)");
    expect(CABECERA).toContain("canFunction(FUNCION_LLAMAR_GRUPO, false)");
    expect(CABECERA).not.toContain('canFunction("N:msg.llamar", true)');
    expect(MEET_PAGE).toContain("canFunction(FUNCION_CREAR_MEET, false)");
    expect(MEET_PAGE).not.toContain("isSupervisorOrAbove");
  });
  it("grupo necesita llamada de grupo; 1 a 1, llamar o una perdida por devolver", () => {
    const o = { esGrupo: false, llamar: false, llamarGrupo: false, devolver: false };
    expect(puedeIniciarDesdeElChat(o)).toBe(false);
    expect(puedeIniciarDesdeElChat({ ...o, llamar: true })).toBe(true);
    expect(puedeIniciarDesdeElChat({ ...o, devolver: true })).toBe(true);
    expect(puedeIniciarDesdeElChat({ ...o, llamarGrupo: true })).toBe(false);
    expect(puedeIniciarDesdeElChat({ ...o, esGrupo: true, llamar: true, devolver: true })).toBe(false);
    expect(puedeIniciarDesdeElChat({ ...o, esGrupo: true, llamarGrupo: true })).toBe(true);
  });
});

describe("2 · el servidor frena; recibir siempre se puede", () => {
  it("la base: candado al crear la llamada y al hacer sonar a otro", () => {
    expect(MIGRACION).toMatch(/create trigger calls_quien_puede_llamar before insert on public\.calls/);
    expect(MIGRACION).toMatch(/create trigger call_participants_quien_puede_llamar before insert or update of status on public\.call_participants/);
    expect(MIGRACION).toContain("if v_yo is null or new.user_id = v_yo or new.status is distinct from 'ringing' then return new; end if;");
    expect(MIGRACION).toContain("if public.tiene_funcion(_uid, 'N:msg.llamar_grupo') then return null; end if;");
    expect(MIGRACION).toContain("using errcode = '42501', hint = v_codigo");
    // La política se cambia con ALTER (nunca DROP + CREATE).
    expect(MIGRACION).toMatch(/alter policy posiciones_crear_llamada on public\.calls/);
    expect(MIGRACION).not.toMatch(/drop policy/i);
  });
  it("livekit-token: abrir una sala sin llamada viva es iniciarla", () => {
    expect(TOKEN).toContain('if (sala.familia === "llamada") {');
    expect(TOKEN).toContain("revisarInicioDeLlamada(adminClient, userId, roomName)");
    expect(conversacionDeSala("call-0f8fad5b-d9cb-469f-a165-70867728950e")).toBe("0f8fad5b-d9cb-469f-a165-70867728950e");
    expect(conversacionDeSala("meet_abc")).toBeNull();
  });
  it("meet-room: el link de una llamada sin fila también exige poder llamar", () => {
    const i = MEET_ROOM.indexOf('action === "inviteLink"');
    expect(MEET_ROOM.slice(i, i + 4000)).toContain('admin.rpc("puede_iniciar_llamada"');
  });
  it("el «no» llega traducido por su código (base, edge o texto)", () => {
    expect(codigoDeLlamar({ hint: "llamar_sin_permiso", message: "x" })).toBe("llamar_sin_permiso");
    expect(codigoDeLlamar({ message: "llamar_grupo_sin_permiso: tu Posición no permite iniciar esta llamada" })).toBe("llamar_grupo_sin_permiso");
    expect(codigoDeLlamar(new ErrorConCodigo("Tu Posición no permite crear reuniones", "meet_crear_sin_permiso"))).toBe("meet_crear_sin_permiso");
    expect(codigoDeLlamar({ message: "duplicate key" })).toBeNull();
    expect(codigoDeLlamar(null)).toBeNull();
    for (const k of Object.values(CODIGOS_DE_LLAMAR)) {
      expect(dic[k]?.es, k).toBeTruthy();
      expect(dic[k]?.en, k).toBeTruthy();
    }
    expect(VIDEO_CALL).toContain('throw error ?? new Error("calls insert");');
  });
});

describe("3 · devolver una llamada perdida (30 minutos, solo a quien llamó)", () => {
  it("la regla de la base", () => {
    expect(MIGRACION).toContain("create or replace function public.puede_devolver_llamada(_uid uuid, _a uuid)");
    expect(MIGRACION).toContain("c.created_at > now() - interval '30 minutes'");
    expect(MIGRACION).toContain("coalesce(p.invitado_por, c.caller_id) = _a");
    expect(MIGRACION).toContain("if _receptor is not null and public.puede_devolver_llamada(_uid, _receptor) then return null; end if;");
  });
  it("la ventana de la pantalla", () => {
    const ahora = Date.UTC(2026, 11, 2, 15);
    expect(DEVOLVER_LLAMADA_MIN).toBe(30);
    expect(devolucionVigente(ahora - 29 * 60_000, ahora)).toBe(true);
    expect(devolucionVigente(ahora - 31 * 60_000, ahora)).toBe(false);
    expect(devolucionVigente("no es fecha", ahora)).toBe(false);
  });
});

describe("4 · Kash: solo los jefes llaman", () => {
  it("por empresa y nombre, con el permiso de escribir Posiciones, sin pisar lo que se cambie después", () => {
    const iConfig = MIGRACION.indexOf("select set_config('maven.posiciones_aplicando', 'on', true);");
    const iUpdate = MIGRACION.indexOf("update public.posiciones_borrador p");
    expect(iConfig).toBeGreaterThan(0);
    expect(iUpdate).toBeGreaterThan(iConfig);
    expect(MIGRACION).toContain("b.tenant_id = '30869615-f579-4981-8a1f-dbebc61eae2d'");
    expect(MIGRACION).toContain("in ('dueno', 'admin', 'chattersupervisor', 'jefederrhh', 'hhrr')");
    expect(MIGRACION).toContain("and not (p.checks ? 'N:msg.llamar_grupo')");
    for (const k of ["N:msg.llamar", "N:msg.llamar_grupo", "N:meet.crear", "N:meet.invitar_externos"]) {
      expect(MIGRACION).toContain(`'${k}', x.jefe`);
    }
  });
  it("Kash: el celular nunca cuenta horas, tampoco por persona", () => {
    expect(MIGRACION).toMatch(/on conflict \(tenant_id\) do update set persona_puede = false;/);
  });
});

describe("5 · interruptores por persona", () => {
  it("la lista corta coincide con la que acepta la base", () => {
    for (const k of CLAVES_CON_INTERRUPTOR) expect(MIGRACION).toContain(`'${k}'`);
    expect(INTERRUPTORES.map((i) => i.id)).toEqual([
      "N:msg.llamar", "N:msg.llamar_grupo", "N:meet.crear", "N:meet.invitar_externos",
      "mensajes_masivos", "cowork_obligatorio", "celular_cuenta_horas",
    ]);
    expect(INTERRUPTORES.find((i) => i.id === "mensajes_masivos")?.claves).toEqual(["N:msg.grupo", "N:msg.difusion"]);
    for (const it of INTERRUPTORES) {
      expect(dic[it.etiqueta]?.es, it.etiqueta).toBeTruthy();
      expect(dic[it.etiqueta]?.en, it.etiqueta).toBeTruthy();
    }
  });
  it("lo de la persona gana a la Posición, en la pantalla y en la base", () => {
    expect(decisionPosicion({ ...base, checks: { "N:msg.llamar": true }, interruptores: { "N:msg.llamar": false } }, "N:msg.llamar")).toBe(false);
    expect(decisionPosicion({ ...base, interruptores: { "N:msg.llamar": true } }, "N:msg.llamar")).toBe(true);
    expect(decisionPosicion({ ...base, total: true, interruptores: { "N:meet.crear": false } }, "N:meet.crear")).toBe(false);
    expect(decisionPosicion({ ...base, bloqueada: true, interruptores: { "N:msg.llamar": true } }, "N:msg.llamar")).toBe(false);
    expect(decisionPosicion({ ...base, aplica: false, interruptores: { "N:msg.llamar": true } }, "N:msg.llamar")).toBe(true);
    expect(decisionPosicion({ ...base, aplica: false }, "N:msg.llamar")).toBeNull();
    // Base: el Dueño pasa; si no, el interruptor; si no, la Posición.
    expect(MIGRACION).toContain("(select i.valor from public.personas_interruptores i where i.user_id=_uid and i.clave=_clave),");
    expect(MIGRACION).toContain("(select i.valor from public.personas_interruptores i where i.user_id = _uid and i.clave = 'cowork_obligatorio'),");
    expect(MIGRACION).toContain("where i.user_id = _uid and i.clave = 'celular_cuenta_horas'");
    expect(MIGRACION).toContain("''interruptores'',coalesce(");
  });
  it("tres estados, quién lo cambió y cuándo", () => {
    const filas: FilaInterruptor[] = [
      { clave: "N:msg.grupo", valor: true, cambiado_at: "2026-12-02T10:00:00Z", cambiado_por: "a", por_nombre: "Ana" },
      { clave: "N:msg.difusion", valor: true, cambiado_at: "2026-12-02T11:00:00Z", cambiado_por: "b", por_nombre: "Bea" },
      { clave: "N:msg.llamar", valor: false, cambiado_at: "2026-12-02T09:00:00Z", cambiado_por: "a", por_nombre: "Ana" },
    ];
    const it = (id: string) => INTERRUPTORES.find((i) => i.id === id)!;
    expect(valorDe(filas, it("mensajes_masivos"))).toBe("si");
    expect(valorDe(filas, it("N:msg.llamar"))).toBe("no");
    expect(valorDe(filas, it("N:meet.crear"))).toBe("posicion");
    expect(valorDe([filas[0]], it("mensajes_masivos"))).toBe("posicion");
    expect(ultimoCambio(filas, it("mensajes_masivos"))?.por_nombre).toBe("Bea");
    expect([aGuardar("si"), aGuardar("no"), aGuardar("posicion")]).toEqual([true, false, null]);
  });
  it("quién puede: Dueño o RR. HH., nunca lo propio ni más de lo que tiene; el celular solo el Dueño", () => {
    const cel = INTERRUPTORES.find((i) => i.id === "celular_cuenta_horas")!;
    const llamar = INTERRUPTORES.find((i) => i.id === "N:msg.llamar")!;
    const rh = { puedo: true, soy_dueno: false, celular_prohibido: false };
    expect(opcionPermitida(llamar, "si", rh)).toBe(true);
    expect(opcionPermitida(llamar, "si", { ...rh, puedo: false })).toBe(false);
    expect(opcionPermitida(cel, "no", rh)).toBe(false);
    expect(opcionPermitida(cel, "si", { ...rh, soy_dueno: true })).toBe(true);
    expect(opcionPermitida(cel, "si", { ...rh, soy_dueno: true, celular_prohibido: true })).toBe(false);
    // La base lo hace cumplir.
    expect(MIGRACION).toContain("and _persona is not null and _persona <> (select auth.uid())");
    expect(MIGRACION).toContain("or (public.es_rh((select auth.uid())) and not public.es_admin_o_dueno(_persona))");
    expect(MIGRACION).toContain("hint = 'interruptor_solo_dueno'");
    expect(MIGRACION).toContain("hint = 'interruptor_celular_prohibido'");
    expect(MIGRACION).toContain("hint = 'interruptor_mas_de_lo_tuyo'");
    expect(MIGRACION).toContain("revoke insert, update, delete on public.personas_interruptores from anon, authenticated;");
    for (const c of ["interruptor_propio", "interruptor_sin_permiso", "interruptor_solo_dueno", "interruptor_celular_prohibido", "interruptor_mas_de_lo_tuyo", "interruptor_desconocido"]) {
      expect(dic[`posiciones.interruptores.error.${c}`]?.es, c).toBeTruthy();
    }
  });
  it("cambiar de Posición borra los interruptores; la ficha los muestra", () => {
    expect(MIGRACION).toMatch(/after insert or delete or update of posicion_id, user_id on public\.posiciones_borrador_personas/);
    expect(EDITOR).toContain("<InterruptoresDeLaPersona persona={persona.id} />");
    expect(EDITOR).toContain("claveInterruptores(persona.id)");
  });
  it("un fallo al leer no es «sin ajustes»", () => {
    expect(esInterruptoresDePersona(null)).toBe(false);
    expect(esInterruptoresDePersona({ puedo: true })).toBe(false);
    expect(esInterruptoresDePersona({ puedo: true, soy_dueno: false, celular_prohibido: true, posicion: {}, filas: [] })).toBe(true);
  });
});
