import { describe, it, expect, afterEach } from "vitest";
import { DisconnectReason } from "livekit-client";
// Las edges son Deno, pero estos helpers son puros: el test los importa directo
// (mismo patrón que linkDeInvitado.test.ts).
import {
  idDeDispositivo, linkSirveParaLaLlamada, nombreDeInvitado, TTL_TOKEN_INVITADO_S,
} from "../../../../supabase/functions/_shared/meet-link";
import {
  CODIGOS_DE_ERROR, esIdentidadDeInvitado, limpiarNombreDeInvitado, mensajeDeError, tokenPorVencer, vencimientoDelToken,
} from "@/lib/invitadoDeAfuera";
import { motivoDeSalidaForzada } from "@/lib/conexionSala";
import { enLlamadaDeMaven, esSalaDeLlamadaMaven, LATIDO_VENCIDO_MS } from "../../../../supabase/functions/_shared/cowork-tiempo";
import { pantallaCompletaDisponible } from "@/pages/messenger/videocall/BotonPantallaCompleta";
import { fijarIdioma, registrarCatalogo } from "@/lib/i18n";
import diccionario from "@/lib/diccionario";

// INVITADOS DE AFUERA (decisiones de Alvaro, 02/12/2026): un solo link que
// entra directo, el sacado no vuelve, el link de una llamada muere con ella,
// la entrada «navegador primero» y los errores en el idioma de quien mira.

const leer = (m: Record<string, string>) => Object.values(m)[0] ?? "";
const raw = (m: unknown) => leer(m as Record<string, string>);
const MEET_GUEST = raw(import.meta.glob("../../../../supabase/functions/meet-guest/index.ts", { query: "?raw", import: "default", eager: true }));
const MEET_ROOM = raw(import.meta.glob("../../../../supabase/functions/meet-room/index.ts", { query: "?raw", import: "default", eager: true }));
const MODERATE = raw(import.meta.glob("../../../../supabase/functions/livekit-moderate/index.ts", { query: "?raw", import: "default", eager: true }));
const COWORK = raw(import.meta.glob("../../../../supabase/functions/cowork-session/index.ts", { query: "?raw", import: "default", eager: true }));
const MIGRACIONES = Object.keys(import.meta.glob("../../../../supabase/migrations/*.sql"));
const MIGRACION_RELOJ = raw(import.meta.glob("../../../../supabase/migrations/20261203040736_meet_reloj_e_invitar_externos.sql", { query: "?raw", import: "default", eager: true }));
const VIDEOCALL = raw(import.meta.glob("../../pages/VideoCallPage.tsx", { query: "?raw", import: "default", eager: true }));
const MEET_PAGE = raw(import.meta.glob("../../pages/meet/MeetPage.tsx", { query: "?raw", import: "default", eager: true }));
const ENTRADA = raw(import.meta.glob("../../pages/meet/EntradaComoZoom.tsx", { query: "?raw", import: "default", eager: true }));
const LINK_PAGE = raw(import.meta.glob("../../pages/meet/MeetLinkPage.tsx", { query: "?raw", import: "default", eager: true }));
const GUEST_PAGE = raw(import.meta.glob("../../pages/meet/MeetGuestPage.tsx", { query: "?raw", import: "default", eager: true }));
const USE_LIVEKIT = raw(import.meta.glob("../../hooks/useLiveKit.ts", { query: "?raw", import: "default", eager: true }));
const APP = raw(import.meta.glob("../../App.tsx", { query: "?raw", import: "default", eager: true }));

function bloque(fuente: string, desde: string, hasta: string): string {
  const i = fuente.indexOf(desde);
  const j = fuente.indexOf(hasta, i + desde.length);
  return i < 0 ? "" : fuente.slice(i, j < 0 ? undefined : j);
}

afterEach(() => fijarIdioma("es"));

describe("nombre del invitado: la misma limpieza en el navegador y en el servidor", () => {
  const casos = [
    "  Ana   María  ", "<b>Jo</b>", "a", "x".repeat(80),
    "Jo\u200Bse", "\u202EnimdA", "Ad\u2066min\u2069", "\uFEFFLuis\u200D", "\u200B\u200B", "Zoë\u00AD", "Line\u2028Sep",
  ];
  it("da exactamente lo mismo en los dos lados", () => {
    for (const c of casos) expect(limpiarNombreDeInvitado(c), JSON.stringify(c)).toBe(nombreDeInvitado(c));
  });
  it("saca los invisibles y los que dan vuelta el texto (RTL)", () => {
    expect(nombreDeInvitado("Jo\u200Bse")).toBe("Jose");
    expect(nombreDeInvitado("\u202EnimdA")).toBe("nimdA");
    expect(nombreDeInvitado("\u200B\u200B")).toBeNull();
  });
  it("knock y joinLink usan la misma función", () => {
    const knock = bloque(MEET_GUEST, 'action === "knock"', "// CLAIM");
    expect(knock).toContain("nombreDeInvitado(body.name)");
  });
});

describe("C · el link de una llamada del Messenger muere con esa llamada", () => {
  const creado = "2026-12-02T15:00:00Z";
  it("sirve si la llamada sigue viva y empezó antes que el link", () => {
    expect(linkSirveParaLaLlamada(creado, { created_at: "2026-12-02T14:50:00Z", call_status: "accepted" })).toBe(true);
    expect(linkSirveParaLaLlamada(creado, { created_at: "2026-12-02T14:59:00Z", call_status: "ringing" })).toBe(true);
  });
  it("no sirve si la llamada terminó, si empezó otra después o si no hay llamada", () => {
    expect(linkSirveParaLaLlamada(creado, { created_at: "2026-12-02T14:50:00Z", call_status: "ended" })).toBe(false);
    expect(linkSirveParaLaLlamada(creado, { created_at: "2026-12-03T09:00:00Z", call_status: "accepted" })).toBe(false);
    expect(linkSirveParaLaLlamada(creado, null)).toBe(false);
  });
  it("meet-guest lo revisa en cada entrada y meet-room lo ata a la llamada en curso", () => {
    const links = bloque(MEET_GUEST, 'action === "linkInfo" || action === "joinLink"', 'if (action === "leave")');
    expect(links).toContain("linkSirveParaLaLlamada(link.created_at, llamada)");
    const invite = bloque(MEET_ROOM, 'action === "inviteLink"', "// ═══════");
    expect(invite).toContain("noAntesDe = viva.created_at");
  });
  it("el token del invitado vale 2 h como mucho", () => {
    expect(TTL_TOKEN_INVITADO_S).toBeLessThanOrEqual(2 * 3600);
    expect(MEET_GUEST).toContain("ttl = TTL_TOKEN_INVITADO_S");
  });
});

describe("B · el invitado que saca el anfitrión no vuelve", () => {
  it("livekit-moderate cierra la puerta antes de sacar a un guest_", () => {
    const sacar = bloque(MODERATE, 'action === "removeParticipant"', "// ═══ TERMINAR");
    expect(sacar).toMatch(/startsWith\("guest_"\)\) await cerrarLaPuertaAlInvitado/);
    expect(sacar.indexOf("cerrarLaPuertaAlInvitado")).toBeLessThan(sacar.indexOf('"RemoveParticipant"'));
  });
  it("meet-guest lo mira en el link, en la sala de espera y en el claim", () => {
    expect(bloque(MEET_GUEST, 'action === "knock"', "// CLAIM")).toContain('"sacado"');
    expect(bloque(MEET_GUEST, 'action === "linkInfo" || action === "joinLink"', 'if (action === "leave")')).toContain("estaSacado(");
    expect(bloque(MEET_GUEST, 'if (action === "claim")', 'return err(req, "Acción desconocida"')).toContain('status: "removed"');
  });
  it("el id de dispositivo solo se acepta con forma de id", () => {
    expect(idDeDispositivo("a1b2c3d4e5f6a7b8c9d0")).toBe("a1b2c3d4e5f6a7b8c9d0");
    for (const malo of ["", "corto", "x".repeat(65), "con espacio 1234567890", null, 12]) expect(idDeDispositivo(malo)).toBeNull();
  });
  it("se bloquea el dispositivo, nunca la IP (otros de la misma oficina pueden entrar)", () => {
    expect(MEET_GUEST).not.toMatch(/sacadoDelMeetPorIp|estaSacado\([^)]*ipHash/);
    expect(MEET_GUEST).toContain("huellaDeDispositivo(deviceHash)");
  });
  it("la tabla de entradas queda pendiente: no hay migración en esta rama (el dueño: «todavía no»)", () => {
    expect(MIGRACIONES.some((m) => m.includes("meet_invitados"))).toBe(false);
  });
  it("sacado o reunión terminada: pantalla final, no una llamada congelada", () => {
    expect(motivoDeSalidaForzada(DisconnectReason.PARTICIPANT_REMOVED)).toBe("sacado");
    expect(motivoDeSalidaForzada(DisconnectReason.ROOM_DELETED)).toBe("terminada");
    expect(motivoDeSalidaForzada(DisconnectReason.CLIENT_INITIATED)).toBeNull();
    expect(motivoDeSalidaForzada(null)).toBeNull();
    for (const pagina of [LINK_PAGE, GUEST_PAGE]) {
      expect(pagina).toContain("onSalidaForzada={salidaForzada}");
      expect(pagina).toContain('t("meet.final.sacado")');
    }
  });
});

describe("A · un solo link: /unirse", () => {
  it("la llamada y Meet comparten /unirse, nunca /entrar/<código>", () => {
    for (const src of [VIDEOCALL, MEET_PAGE]) {
      expect(src).not.toMatch(/\/entrar\/\$\{/);
      expect(src).toContain("linkParaCompartir");
    }
  });
  it("la ruta /entrar sigue viva para los links ya mandados", () => {
    expect(APP).toContain('<Route path="/entrar/:code"');
  });
});

describe("D · la entrada: navegador primero", () => {
  it("«Abrir siempre en la app» arranca desmarcado y, sin sesión, el botón grande es el navegador", () => {
    expect(ENTRADA).toContain("useState(false)");
    const navegador = ENTRADA.indexOf('data-testid="entrada-navegador"');
    const app = ENTRADA.indexOf('data-testid="entrada-app"');
    expect(navegador).toBeGreaterThan(0);
    expect(navegador).toBeLessThan(app);
    expect(ENTRADA).toContain("{conSesion ? [botonApp, botonNavegador] : [botonNavegador, botonApp]}");
  });
  it("14/12/2026: elegir el navegador ya no se queda guardado (siempre se vuelve a preguntar)", () => {
    expect(ENTRADA).not.toContain('guardarPreferencia("nunca")');
  });
});

describe("E · detalles", () => {
  it("las identidades guest_ son invitados", () => {
    expect(esIdentidadDeInvitado("guest_123")).toBe(true);
    expect(esIdentidadDeInvitado("0f8fad5b-d9cb-469f-a165-70867728950e")).toBe(false);
    expect(esIdentidadDeInvitado(undefined)).toBe(false);
  });
  it("el historial del chat de la llamada no se acepta de un invitado", () => {
    const h = bloque(USE_LIVEKIT, 'msg.type === "chat-history"', "setChatMessages");
    expect(h).toContain("esIdentidadDeInvitado(participant.identity)");
  });
  it("token por vencer: se lee del propio token", () => {
    const cuerpo = (exp: number) => btoa(JSON.stringify({ exp })).replace(/=+$/, "");
    const ahora = Date.UTC(2026, 11, 2, 12);
    const t = (segs: number) => `h.${cuerpo(Math.floor(ahora / 1000) + segs)}.f`;
    expect(vencimientoDelToken(t(60))).toBe((Math.floor(ahora / 1000) + 60) * 1000);
    expect(tokenPorVencer(t(60), ahora)).toBe(true);
    expect(tokenPorVencer(t(3600), ahora)).toBe(false);
    expect(tokenPorVencer("no-es-un-token", ahora)).toBe(false);
  });
  it("pantalla completa solo donde el navegador la deja", () => {
    expect(pantallaCompletaDisponible({ fullscreenEnabled: true })).toBe(true);
    expect(pantallaCompletaDisponible({ fullscreenEnabled: false })).toBe(false);
    expect(pantallaCompletaDisponible(null)).toBe(false);
  });
});

describe("errores de las edges: por código y en el idioma de quien mira", () => {
  const codigosEn = (fuente: string) =>
    [...fuente.matchAll(/err\(req, [^;]*?, \d{3}, "([a-z_]+)"\)/g)].map((m) => m[1]);

  it("todo código que devuelven meet-guest y livekit-moderate tiene su traducción", () => {
    const usados = new Set([...codigosEn(MEET_GUEST), ...codigosEn(MODERATE)]);
    expect(usados.size).toBeGreaterThan(5);
    for (const c of usados) if (c !== "fallo" && c !== "livekit") expect(CODIGOS_DE_ERROR, c).toContain(c);
  });

  it("las claves existen en español e inglés", () => {
    for (const clave of Object.keys(diccionario).filter((k) => k.startsWith("meet.errores.") || k.startsWith("meet.final."))) {
      const d = (diccionario as unknown as Record<string, { es: string; en: string }>)[clave];
      expect(d.es, clave).toBeTruthy();
      expect(d.en, clave).toBeTruthy();
    }
  });

  it("un código desconocido da el genérico, nunca el texto crudo del servidor", () => {
    const d = diccionario as unknown as Record<string, { es: string; en: string }>;
    registrarCatalogo("en", Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.en])));
    fijarIdioma("en");
    expect(mensajeDeError("sacado")).toBe("You were removed from this meeting.");
    expect(mensajeDeError("LiveKit RemoveParticipant 502")).toBe("Something went wrong. Try again.");
    expect(mensajeDeError(undefined)).not.toMatch(/Request failed/);
  });
});

describe("1 · quién invita gente de afuera lo decide la Posición", () => {
  // 02/12/2026 (llamar es un acceso): ya no basta ser supervisor; solo la
  // Posición con N:meet.invitar_externos o el interruptor de la persona.
  it("hace falta N:meet.invitar_externos (o el interruptor de la persona)", async () => {
    const { puedeInvitarExternos } = await import("@/hooks/usePuedoInvitarExternos");
    const base = { uid: "u", aplica: true, total: false, bloqueada: false, checks: {} as Record<string, boolean> };
    expect(puedeInvitarExternos(undefined)).toBe(false);
    expect(puedeInvitarExternos(base)).toBe(false);
    expect(puedeInvitarExternos({ ...base, checks: { "N:meet.invitar_externos": true } })).toBe(true);
    expect(puedeInvitarExternos({ ...base, checks: { "N:meet.invitar_externos": true }, bloqueada: true })).toBe(false);
    expect(puedeInvitarExternos({ ...base, interruptores: { "N:meet.invitar_externos": true } })).toBe(true);
  });
  it("meet-room lo revisa en el link (Meet y llamada) y al admitir; meet-guest al usar el link", () => {
    const invite = bloque(MEET_ROOM, 'action === "inviteLink"', "// ═══════");
    expect(invite).toContain("const puedeInvitar = await tieneFuncionDeInvitar(admin, userId);");
    expect(invite).not.toContain("esSupervisorOMas");
    expect(bloque(MEET_ROOM, 'action === "decideGuest"', "// ═══════")).toContain("tieneFuncionDeInvitar(admin, userId)");
    expect(MEET_GUEST).toContain("tieneFuncionDeInvitar(admin, link.created_by)");
  });
});

describe("4 · alguien del equipo entra como él y cuenta como trabajo", () => {
  it("con sesión de su empresa entra con su cuenta; si falla la revisión, no entra como invitado", () => {
    expect(LINK_PAGE).toContain('action: "memberLink"');
    expect(LINK_PAGE).toMatch(/return conSesion \? "fallo" : null;/);
  });
  it("en un Meet o una llamada de Maven el reloj marca 'meet' para todos, no solo anfitriones", () => {
    expect(COWORK).toContain("const enMeetMaven = enLlamadaDeMaven(llamada, ahora);");
    expect(COWORK).not.toMatch(/if \(esAnfitrion\) \{\s*const \{ data: llamada \}/);
  });
  it("Meet y llamadas del Messenger cuentan; Cowork y latidos viejos no", () => {
    const T = Date.UTC(2026, 11, 2, 15);
    const fila = (sala: string, hace: number) => ({ sala, last_seen_at: new Date(T - hace).toISOString() });
    expect(esSalaDeLlamadaMaven("meet_abc")).toBe(true);
    expect(esSalaDeLlamadaMaven("call-0f8fad5b-d9cb-469f-a165-70867728950e")).toBe(true);
    expect(esSalaDeLlamadaMaven("cowork_hub_ea690a40")).toBe(false);
    expect(enLlamadaDeMaven(fila("call-x", 30_000), T)).toBe(true);
    expect(enLlamadaDeMaven(fila("call-x", LATIDO_VENCIDO_MS + 1), T)).toBe(false);
    expect(enLlamadaDeMaven(fila("cowork_1on1_a_b", 1000), T)).toBe(false);
  });
  it("la migración: clave válida, y el tramo 'meet' para todos en turno, sin celular, sin admins", () => {
    const m = MIGRACION_RELOJ;
    expect(m).toContain("posiciones_funciones_catalogo");
    expect(m).toContain("posicion_clave_valida");
    expect(m).toContain("(''N:meet.invitar_externos'',''Reuniones''),");
    expect(m).toMatch(/create or replace function public\.latir_llamada_maven\(_sala text\)/);
    expect(m).toMatch(/left\(_sala, 5\) <> 'meet_' and left\(_sala, 5\) <> 'call-'/);
    expect(m).toContain("if public.es_admin_o_dueno(v_uid) then return; end if;");
    expect(m).toContain("if not public.en_turno(v_uid) then return; end if;");
    expect(m).toContain("if public.pedido_desde_celular() and not public.celular_cuenta_horas(v_uid) then return; end if;");
    expect(m).toContain("values (v_sesion, null, v_uid, 'meet', 'meet_maven'");
    // Un tramo vivo que no es de reunión (Cowork abierto, pausa) manda.
    expect(m).toMatch(/if v_abierto\.estado = 'meet' and v_abierto\.room_id is null then/);
    // No toca posiciones_borrador (no prende la función en nadie).
    expect(m).not.toMatch(/update public\.posiciones_borrador/);
  });
});
