import { describe, it, expect, beforeEach } from "vitest";
import {
  esperaAlAzar, aplicarCambio, masNuevoPrimero, tablaQueSeRelee, TABLAS_COWORK,
  perfilesQueFaltan, guardarPerfiles, perfilesGuardados, olvidarPerfiles, PERFILES_VIGENCIA_MS,
  tocaRepasar, ultimosIds, mezclarPorMensajes, CONVERSACION_TIBIA_MS, REPASO_CHAT_QUIETO_MS,
} from "@/lib/muchaGente";
import { cadaCuantoMiEstado, leerMiEstado, MI_ESTADO_OCULTA_MS } from "@/hooks/useMiEstado";
import { filtroDeSesiones, huellaDeSesiones } from "@/hooks/useMisSesionesHost";
import { cargasDeLaDifusion, topicPrivadoDe } from "@/hooks/canalDelChat";
import { fotoDePresencia, huellaDePresencia } from "@/hooks/useOnlinePresence";
import { CONVERSACION_TIBIA_MS as TIBIA_DEL_CHAT } from "@/hooks/useChat";

// QUE NADA SE TRABE CON MUCHA GENTE (Alvaro, 03/12/2026; ~150 conectados).
// Lo puro de cada arreglo: espera al azar, cambios aplicados sin ir a la base,
// perfiles con memoria, repasos que se calman, mi_estado y la presencia.

const fuente = (m: Record<string, unknown>) => (Object.values(m)[0] as string) ?? "";
const MIGRACION = fuente(import.meta.glob("../../../../supabase/migrations/20261203065445_rendimiento_mucha_gente.sql", { query: "?raw", import: "default", eager: true }));
const COWORK = fuente(import.meta.glob("../../hooks/useCoworkSession.ts", { query: "?raw", import: "default", eager: true }));
const AVISO_GRAVE = fuente(import.meta.glob("../../components/hr/AvisoAlertaGrave.tsx", { query: "?raw", import: "default", eager: true }));
const AVISO_FUERA = fuente(import.meta.glob("../../components/cowork/AvisoFueraDeCowork.tsx", { query: "?raw", import: "default", eager: true }));
const OBLIGATORIO = fuente(import.meta.glob("../../hooks/useCoworkObligatorio.ts", { query: "?raw", import: "default", eager: true }));
const MI_TURNO = fuente(import.meta.glob("../../hooks/useMiTurno.ts", { query: "?raw", import: "default", eager: true }));
const BADGES = fuente(import.meta.glob("../../hooks/useSidebarBadges.ts", { query: "?raw", import: "default", eager: true }));
const MANOS = fuente(import.meta.glob("../../hooks/useCoworkRequestAlerts.ts", { query: "?raw", import: "default", eager: true }));
const PRESENCIA = fuente(import.meta.glob("../../hooks/useOnlinePresence.ts", { query: "?raw", import: "default", eager: true }));
const EXPEDIENTE = fuente(import.meta.glob("../../pages/hr/HRExpediente.tsx", { query: "?raw", import: "default", eager: true }));
const PLUGIN_IDIOMAS = fuente(import.meta.glob("../../../../scripts/i18n/vitePluginIdiomas.ts", { query: "?raw", import: "default", eager: true }));

describe("espera al azar", () => {
  it("queda dentro del rango, en los dos extremos", () => {
    expect(esperaAlAzar(400, 2_500, () => 0)).toBe(400);
    expect(esperaAlAzar(400, 2_500, () => 0.999999)).toBe(2_500);
    expect(esperaAlAzar(2_500, 400, () => 0.5)).toBe(1_450);
  });
});

describe("Cowork: un canal, solo la tabla que cambió", () => {
  it("un solo canal con las 8 tablas, que revive solo", () => {
    expect(TABLAS_COWORK).toHaveLength(8);
    expect(COWORK).toContain("useCanalQueRevive({");
    expect(COWORK).toContain("for (const tabla of TABLAS_COWORK)");
    expect(COWORK).not.toMatch(/supabase\.channel\(`cowork-(rooms|assignments|host-reqs|ss-reqs|meets|meet-parts|members)-/);
    // Ya no se relee todo a los 1,2 s exactos en todas las pantallas.
    expect(COWORK).not.toContain("}, 1_200);");
    expect(COWORK).toContain("esperaAlAzar(COWORK_RELECTURA_MIN_MS, COWORK_RELECTURA_MAX_MS)");
  });

  it("los participantes de un meet releen el meet", () => {
    expect(tablaQueSeRelee("cowork_meet_participants")).toBe("cowork_meets");
    expect(tablaQueSeRelee("cowork_rooms")).toBe("cowork_rooms");
  });

  it("aplica alta, cambio y baja sin ir a la base; la misma lista si nada cambió", () => {
    type A = { id: string; is_active: boolean };
    const activa = (f: A) => f.is_active;
    const lista: A[] = [{ id: "a", is_active: true }];
    const alta = aplicarCambio(lista, { eventType: "INSERT", new: { id: "b", is_active: true } }, activa);
    expect(alta?.map((f) => f.id)).toEqual(["a", "b"]);
    const baja = aplicarCambio(alta!, { eventType: "UPDATE", new: { id: "a", is_active: false } }, activa);
    expect(baja?.map((f) => f.id)).toEqual(["b"]);
    expect(aplicarCambio(baja!, { eventType: "UPDATE", new: { id: "zz", is_active: false } }, activa)).toBe(baja);
    expect(aplicarCambio(baja!, { eventType: "DELETE", old: { id: "b" } }, activa)).toEqual([]);
    // Fila incompleta: no se adivina, se relee.
    expect(aplicarCambio(lista, { eventType: "DELETE", old: {} }, activa)).toBeNull();
    expect(aplicarCambio(lista, { eventType: "INSERT", new: null }, activa)).toBeNull();
  });

  it("los pedidos quedan del más nuevo al más viejo", () => {
    type P = { id: string; created_at: string };
    const r = aplicarCambio<P>([{ id: "v", created_at: "2026-12-03T10:00:00Z" }],
      { eventType: "INSERT", new: { id: "n", created_at: "2026-12-03T11:00:00Z" } }, () => true, masNuevoPrimero);
    expect(r?.map((f) => f.id)).toEqual(["n", "v"]);
  });
});

describe("perfiles con memoria", () => {
  beforeEach(() => olvidarPerfiles());
  it("pide solo los que faltan o vencieron", () => {
    const t0 = 1_000_000;
    expect(perfilesQueFaltan(["a", "b", "a"], t0)).toEqual(["a", "b"]);
    guardarPerfiles({ a: { nombre: "Ana", src: null, seed: "x" } }, t0);
    expect(perfilesQueFaltan(["a", "b"], t0 + 1_000)).toEqual(["b"]);
    expect(perfilesQueFaltan(["a"], t0 + PERFILES_VIGENCIA_MS)).toEqual(["a"]);
    // Vencido igual se muestra mientras llega el nuevo.
    expect(perfilesGuardados(["a", "b"])).toEqual({ a: { nombre: "Ana", src: null, seed: "x" } });
  });
});

describe("vistos y reacciones: repaso que se calma", () => {
  it("usa la misma regla de «conversación tibia» que el guardián del chat", () => {
    expect(TIBIA_DEL_CHAT).toBe(CONVERSACION_TIBIA_MS);
  });
  it("tibia: cada tic; quieta: cada 45 s; caído: siempre", () => {
    const ahora = 10_000_000;
    expect(tocaRepasar({ ahora, ultimoRepaso: ahora - 7_000, ultimaActividad: ahora - 60_000, caido: false })).toBe(true);
    expect(tocaRepasar({ ahora, ultimoRepaso: ahora - 7_000, ultimaActividad: ahora - CONVERSACION_TIBIA_MS - 1, caido: false })).toBe(false);
    expect(tocaRepasar({ ahora, ultimoRepaso: ahora - REPASO_CHAT_QUIETO_MS, ultimaActividad: 0, caido: false })).toBe(true);
    expect(tocaRepasar({ ahora, ultimoRepaso: ahora, ultimaActividad: 0, caido: true })).toBe(true);
    expect(REPASO_CHAT_QUIETO_MS).toBeGreaterThanOrEqual(30_000);
    expect(REPASO_CHAT_QUIETO_MS).toBeLessThanOrEqual(60_000);
  });
  it("solo los últimos 40 y mezcla sin perder lo de arriba", () => {
    const ids = Array.from({ length: 100 }, (_, i) => `m${i}`);
    expect(ultimosIds(ids)).toEqual(ids.slice(60));
    expect(ultimosIds(["a"])).toEqual(["a"]);
    const prev = [{ message_id: "m1", user_id: "x" }, { message_id: "m99", user_id: "x" }];
    expect(mezclarPorMensajes(prev, [{ message_id: "m99", user_id: "y" }], ["m99"])).toEqual([
      { message_id: "m1", user_id: "x" }, { message_id: "m99", user_id: "y" },
    ]);
  });
});

describe("mi_estado: una pregunta en vez de cuatro", () => {
  it("visible: 20–30 s al azar; escondida: 60 s (las alertas de Argos llegan igual)", () => {
    expect(cadaCuantoMiEstado(false, () => 0)).toBe(20_000);
    expect(cadaCuantoMiEstado(false, () => 1)).toBe(30_000);
    expect(cadaCuantoMiEstado(true)).toBe(MI_ESTADO_OCULTA_MS);
    expect(MI_ESTADO_OCULTA_MS).toBeLessThanOrEqual(60_000);
  });
  it("una parte que falló llega null (no «vacío»)", () => {
    const e = leerMiEstado({ alerta_grave: [{ id: "g" }], fuera_de_cowork: null, turno: [], cowork: [{ debe: true, presente: false }] });
    expect(e.alerta_grave).toEqual([{ id: "g" }]);
    expect(e.fuera_de_cowork).toBeNull();
    expect(e.turno).toEqual([]);
    expect(leerMiEstado(null).cowork).toBeNull();
  });
  it("los cuatro avisos leen de useMiEstado y ya no preguntan solos", () => {
    for (const f of [AVISO_GRAVE, AVISO_FUERA, OBLIGATORIO, MI_TURNO]) expect(f).toContain("useMiEstado()");
    expect(AVISO_GRAVE).not.toContain('rpc("mi_alerta_grave")');
    expect(AVISO_FUERA).not.toContain('rpc("mi_fuera_de_cowork")');
    expect(OBLIGATORIO).not.toContain('rpc("mi_cowork_estado")');
    expect(MI_TURNO).not.toContain("refetchInterval: 30_000");
    // La voz y el cartel de Argos siguen ahí.
    expect(AVISO_GRAVE).toContain("anunciar(frase");
    expect(AVISO_FUERA).toContain("anunciar(");
  });
});

describe("manos levantadas: solo anfitriones, solo sus sesiones", () => {
  it("filtro y huella estables", () => {
    expect(filtroDeSesiones([])).toBeNull();
    expect(filtroDeSesiones(["b", "a"])).toBe("session_id=in.(a,b)");
    expect(huellaDeSesiones(["a", "b"])).toBe(huellaDeSesiones(["b", "a"]));
    expect(huellaDeSesiones(["a"])).not.toBe(huellaDeSesiones(["b"]));
  });
  it("nadie escucha la tabla entera", () => {
    expect(BADGES).not.toContain('table: "cowork_host_requests" }');
    expect(MANOS).not.toContain('table: "cowork_host_requests" }');
    expect(MANOS).toContain("filter: filtro ?? undefined");
  });
});

describe("chat por canal privado", () => {
  it("topic y forma del envío", () => {
    expect(topicPrivadoDe("u1")).toBe("user:u1");
    expect(cargasDeLaDifusion({ payload: { filas: [{ new: { id: "m" } }] } })).toEqual([{ new: { id: "m" }, old: {} }]);
    expect(cargasDeLaDifusion({ payload: {} })).toEqual([]);
    expect(cargasDeLaDifusion(null)).toEqual([]);
  });
});

describe("presencia sin tormenta de dibujos", () => {
  it("solo `sync`, una vez por segundo y valor memorizado", () => {
    expect(PRESENCIA).toContain('.on("presence", { event: "sync" }, syncState)');
    expect(PRESENCIA).not.toContain('{ event: "join" }');
    expect(PRESENCIA).not.toContain('{ event: "leave" }');
    expect(PRESENCIA).toContain("const value = useMemo(");
    expect(PRESENCIA).toContain("AUSENTE_TRAS_MS");
  });
  it("la huella cambia con lo que se ve (también silencio y versión), no con la hora", () => {
    const a = fotoDePresencia({ u1: [{ status: "available", online_at: "1" }] });
    const b = fotoDePresencia({ u1: [{ status: "available", online_at: "2" }] });
    expect(huellaDePresencia(a)).toBe(huellaDePresencia(b));
    const c = fotoDePresencia({ u1: [{ status: "available", silencio_total: true }] });
    expect(huellaDePresencia(c)).not.toBe(huellaDePresencia(a));
    const d = fotoDePresencia({ u1: [{ status: "offline" }] });
    expect(d.ids.has("u1")).toBe(false);
  });
});

describe("carga más liviana", () => {
  it("el expediente no trae livekit hasta mostrar el en vivo", () => {
    expect(EXPEDIENTE).not.toContain('import { AhoraEnVivo } from "@/components/hr/AhoraEnVivo"');
    expect(EXPEDIENTE).toContain('lazy(() => import("@/components/hr/AhoraEnVivo")');
  });
  it("el paquete del idioma se precarga desde el index", () => {
    expect(PLUGIN_IDIOMAS).toContain("transformIndexHtml");
    expect(PLUGIN_IDIOMAS).toContain('k.rel="modulepreload"');
  });
});

describe("migración 20261203065445_rendimiento_mucha_gente", () => {
  it("solo suma: nada de drop ni delete", () => {
    expect(MIGRACION.length).toBeGreaterThan(0);
    const sinComentarios = MIGRACION.replace(/--.*$/gm, "");
    expect(sinComentarios).not.toMatch(/\bdrop\b/i);
    expect(sinComentarios).not.toMatch(/\bdelete\s+from\b/i);
    expect(sinComentarios).not.toMatch(/\btruncate\b/i);
  });
  it("mi_estado llama a las cuatro funciones de siempre, cada una con su red", () => {
    for (const f of ["mi_alerta_grave", "mi_fuera_de_cowork", "mi_turno", "mi_cowork_estado"]) {
      expect(MIGRACION).toContain(`from public.${f}() x`);
    }
    expect(MIGRACION.match(/exception when others then\s+r := r \|\| jsonb_build_object\('\w+', null\)/g)).toHaveLength(4);
    expect(MIGRACION).toContain("grant execute on function public.mi_estado() to authenticated;");
  });
  it("difunde por sentencia, al topic privado de cada participante, y nunca frena el mensaje", () => {
    expect(MIGRACION).toMatch(/realtime\.send\(jsonb_build_object\('filas', r\.cargas\), _evento, 'user:' \|\| r\.user_id::text, true\)/);
    expect(MIGRACION).toContain("join public.chat_participants p on p.conversation_id");
    expect(MIGRACION.match(/for each statement execute function public\.chat_difusion_/g)).toHaveLength(3);
    expect(MIGRACION.match(/exception when others then\s+(--[^\n]*\s+)?raise warning/g)).toHaveLength(3);
    // Nadie con sesión puede mandar al canal de otro.
    expect(MIGRACION).toContain("revoke all on function public.chat_difundir_por_usuario(text, jsonb) from public, anon, authenticated;");
  });
  it("al canal privado solo entra su dueño, y solo a recibir", () => {
    expect(MIGRACION).toContain("create policy maven_mi_canal_privado on realtime.messages");
    expect(MIGRACION).toContain("for select to authenticated");
    expect(MIGRACION).toContain("(select realtime.topic()) = 'user:' || (select auth.uid())::text");
    expect(MIGRACION).not.toMatch(/on realtime\.messages\s+for (insert|all)/);
  });
});
