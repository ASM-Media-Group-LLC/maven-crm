import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DestinoDeTelemetria, FilaDeCorte, FilaDeSalud } from "@/lib/saludDeLlamada";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/conexionSupabase";
import { idDeDispositivoInvitado, jsonSeguro, mensajeDeError, tokenPorVencer } from "@/lib/invitadoDeAfuera";

// Invitado SIN cuenta en Maven: golpea, espera que alguien de adentro lo admita,
// y recién entonces recibe el token de LiveKit.
//
// No usa el cliente de Supabase porque no hay sesión: le pega directo a la edge
// pública `meet-guest`, que es la única de Meet que atiende sin autenticación.
// 02/12/2026: «removed» = el anfitrión lo sacó; no vuelve a esta reunión.
export type GuestStatus = "idle" | "knocking" | "pending" | "admitted" | "denied" | "ended" | "removed" | "error";

interface ClaimResult {
  status: string;
  token?: string;
  url?: string;
  room?: string;
  roomName?: string;
  guestName?: string;
}

const POLL_MS = 3000;

/** Error de meet-guest con su código (02/12/2026): el texto ya va traducido;
 *  nunca «Request failed» ni el castellano del servidor a alguien en inglés. */
class ErrorDeInvitado extends Error {
  code: string | null;
  constructor(code: string | null) { super(mensajeDeError(code)); this.code = code; }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function callMeetGuest(action: string, payload: Record<string, unknown>): Promise<any> {
  const res = await fetch(
    `${SUPABASE_URL}/functions/v1/meet-guest`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_PUBLISHABLE_KEY,
      },
      // El id de este dispositivo: si el anfitrión lo saca, no vuelve desde aquí.
      body: JSON.stringify({ action, device: idDeDispositivoInvitado(), ...payload }),
    }
  );
  // Un 502 de un proxy devuelve HTML: no se tira al leerlo.
  const json = await jsonSeguro(res);
  if (!res.ok) throw new ErrorDeInvitado(typeof json.code === "string" ? json.code : null);
  return json;
}

// El almacenamiento puede tirar (ventana privada, bloqueado): siempre con red.
function leerGuardado(clave: string): string | null {
  try { return window.localStorage.getItem(clave); } catch { return null; }
}
function guardar(clave: string, valor: string): void {
  try { window.localStorage.setItem(clave, valor); } catch { /* sin almacenamiento */ }
}
function borrarGuardado(clave: string): void {
  try { window.localStorage.removeItem(clave); } catch { /* sin almacenamiento */ }
}

/** Fuego y olvido, con `keepalive`: sale aunque la página se esté cerrando (la
 *  salida por caída se manda justo al cerrarse). Nunca tira. */
function enviarSinEsperar(action: string, payload: Record<string, unknown>): void {
  try {
    void fetch(`${SUPABASE_URL}/functions/v1/meet-guest`, {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json", apikey: SUPABASE_PUBLISHABLE_KEY },
      body: JSON.stringify({ action, ...payload }),
    }).catch(() => {});
  } catch { /* sin aviso, pero sin romper nada */ }
}

// El secreto del invitado vive en el navegador: si recarga la página mientras
// espera, retoma su solicitud en vez de golpear de nuevo (y gastar un intento).
const storageKey = (code: string) => `meet.guest.${code.toUpperCase()}`;

export function useMeetGuest(code: string) {
  const [status, setStatus] = useState<GuestStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [roomName, setRoomName] = useState<string | null>(null);
  const [guestName, setGuestName] = useState<string | null>(null);
  const [call, setCall] = useState<{ token: string; url: string; room: string } | null>(null);
  const guestTokenRef = useRef<string | null>(null);
  const pollRef = useRef<number | null>(null);

  const applyClaim = useCallback((res: ClaimResult) => {
    if (res.status === "admitted" && res.token && res.url && res.room) {
      setCall({ token: res.token, url: res.url, room: res.room });
      if (res.roomName) setRoomName(res.roomName);
      if (res.guestName) setGuestName(res.guestName);
      setStatus("admitted");
      return true;
    }
    // Ya colgó una vez: esa admisión se terminó. Se limpia el token guardado
    // para que volver a entrar sea una solicitud NUEVA, con aprobación nueva.
    if (res.status === "left") {
      borrarGuardado(storageKey(code));
      guestTokenRef.current = null;
      setCall(null);
      setStatus("idle");
      return true;
    }
    // Lo sacó el anfitrión: pantalla final, sin volver a pedir.
    if (res.status === "removed") {
      borrarGuardado(storageKey(code));
      guestTokenRef.current = null;
      setCall(null);
      setStatus("removed");
      return true;
    }
    if (res.status === "denied") { setStatus("denied"); return true; }
    if (res.status === "ended") { setStatus("ended"); return true; }
    setStatus("pending");
    return false;
  }, [code]);

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const startPolling = useCallback(() => {
    stopPolling();
    pollRef.current = window.setInterval(async () => {
      const guestToken = guestTokenRef.current;
      if (!guestToken) return;
      try {
        const res = await callMeetGuest("claim", { guestToken });
        if (applyClaim(res)) stopPolling();
      } catch {
        // Un fallo puntual de red no cancela la espera: reintenta en el próximo tick.
      }
    }, POLL_MS);
  }, [applyClaim, stopPolling]);

  // Si ya había golpeado antes (recarga), retomamos su solicitud.
  useEffect(() => {
    const saved = leerGuardado(storageKey(code));
    if (!saved) return;
    guestTokenRef.current = saved;
    setStatus("pending");
    callMeetGuest("claim", { guestToken: saved })
      .then((res) => { if (!applyClaim(res)) startPolling(); })
      .catch(() => {
        // La solicitud ya no existe (reunión borrada): volvemos a empezar limpio.
        borrarGuardado(storageKey(code));
        guestTokenRef.current = null;
        setStatus("idle");
      });
    return stopPolling;
  }, [code, applyClaim, startPolling, stopPolling]);

  const knock = useCallback(async (name: string) => {
    setError(null);
    setStatus("knocking");
    try {
      const res = await callMeetGuest("knock", { code, name });
      guestTokenRef.current = res.guestToken;
      guardar(storageKey(code), res.guestToken);
      setRoomName(res.roomName ?? null);
      setGuestName(name);
      setStatus("pending");
      startPolling();
    } catch (e: unknown) {
      if (e instanceof ErrorDeInvitado && e.code === "sacado") { setStatus("removed"); return; }
      setError(e instanceof ErrorDeInvitado ? e.message : mensajeDeError(null));
      setStatus("error");
    }
  }, [code, startPolling]);

  // LiveKitCallView pide el token con esta función; para el invitado ya lo tenemos
  // del claim que lo admitió.
  // 02/12/2026: el token vale 2 h. Si al volver tras una caída está por
  // vencer, se pide otro con el mismo secreto (claim, que sigue admitido).
  const callRef = useRef(call);
  callRef.current = call;
  const getToken = useCallback(async () => {
    const actual = callRef.current;
    if (!actual) throw new Error("Todavía no te admitieron");
    const g = guestTokenRef.current;
    if (!g || !tokenPorVencer(actual.token)) return { token: actual.token, url: actual.url };
    const res = await callMeetGuest("claim", { guestToken: g }) as ClaimResult;
    if (res.status === "admitted" && res.token && res.url) {
      const nueva = { token: res.token, url: res.url, room: res.room ?? actual.room };
      callRef.current = nueva;
      setCall(nueva);
      return { token: nueva.token, url: nueva.url };
    }
    applyClaim(res);
    throw new Error(mensajeDeError(res.status === "removed" ? "sacado" : res.status === "ended" ? "reunion_terminada" : null));
  }, [applyClaim]);

  /** La sala lo soltó sin que lo eligiera (02/12/2026): lo sacó el anfitrión o
   *  terminó la reunión. Pantalla final; el secreto ya no sirve. */
  const salidaForzada = useCallback((motivo: "sacado" | "terminada") => {
    stopPolling();
    guestTokenRef.current = null;
    borrarGuardado(storageKey(code));
    setCall(null);
    setStatus(motivo === "sacado" ? "removed" : "ended");
  }, [code, stopPolling]);

  // Colgar TERMINA la admisión. Antes salir no cambiaba nada del lado del
  // servidor: el token seguía guardado y volver a entrar —o simplemente
  // recargar— lo metía derecho a la llamada sin que nadie lo aprobara otra vez
  // (Jhon, 09/09/2026: "debería volver a pedir autorización y no entrar como si
  // nada"). Ahora vuelve al formulario y tiene que golpear de nuevo.
  const leave = useCallback(async () => {
    const token = guestTokenRef.current;
    stopPolling();
    setCall(null);
    setStatus("idle");
    guestTokenRef.current = null;
    borrarGuardado(storageKey(code));
    // Aunque el aviso al servidor falle, del lado de esta persona ya salió: lo
    // que se pierde es que su token viejo siga sirviendo, no la salida.
    if (token) await callMeetGuest("leave", { guestToken: token }).catch(() => {});
  }, [code, stopPolling]);

  // SE LE CAYÓ, NO COLGÓ (Alvaro, 17/11/2026). Cerrar la pestaña o recargar en
  // medio de la llamada se avisa como CAÍDA: el secreto queda guardado y durante
  // 15 minutos vuelve a entrar solo, sin que lo admitan otra vez (meet-guest,
  // REENTRADA_DEL_INVITADO_MS). Colgar con el botón sigue siendo `leave()`, que
  // termina la admisión.
  useEffect(() => {
    if (status !== "admitted" || !call) return;
    const alIrse = () => {
      const g = guestTokenRef.current;
      if (g) enviarSinEsperar("leave", { guestToken: g, caida: true });
    };
    window.addEventListener("pagehide", alIrse);
    return () => window.removeEventListener("pagehide", alIrse);
  }, [status, call]);

  // Los cortes y la salud de su llamada (saludDeLlamada.ts): sin sesión, las
  // tablas del equipo los rechazan; van por meet-guest con su secreto.
  const telemetria = useMemo<DestinoDeTelemetria>(() => ({
    corte: (fila: FilaDeCorte) => {
      const g = guestTokenRef.current;
      if (g) enviarSinEsperar("telemetria", { guestToken: g, tipo: "corte", ...fila });
    },
    salud: (fila: FilaDeSalud) => {
      const g = guestTokenRef.current;
      if (g) enviarSinEsperar("telemetria", { guestToken: g, tipo: "salud", ...fila });
    },
  }), []);

  useEffect(() => stopPolling, [stopPolling]);

  return { status, error, roomName, guestName, call, knock, getToken, leave, telemetria, salidaForzada };
}
