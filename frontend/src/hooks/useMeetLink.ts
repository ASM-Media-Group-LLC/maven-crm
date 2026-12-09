import { useCallback, useEffect, useRef, useState } from "react";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/conexionSupabase";
import { idDeDispositivoInvitado, jsonSeguro, mensajeDeError, tieneFormaDeLink, tokenPorVencer } from "@/lib/invitadoDeAfuera";

// Invitado SIN cuenta que entra por LINK DIRECTO (/unirse/<link>): escribe su
// nombre y entra, sin sala de espera (Alvaro, 17/11/2026). La sala de espera
// (useMeetGuest, /entrar/<código>) sigue para quien llega solo con el código.
//
// Como useMeetGuest, no usa el cliente de Supabase: el invitado no tiene sesión
// y nunca la tiene. Le pega a la edge pública `meet-guest`, que valida el link y
// emite un token de LiveKit acotado a ESA sala.
// 02/12/2026: «sacado» (el anfitrión lo sacó: no vuelve) y «terminada» (la
// reunión terminó para todos) son pantallas finales, sin «Volver a entrar».
export type EstadoLink = "revisando" | "listo" | "entrando" | "adentro" | "invalido" | "error" | "sacado" | "terminada";

interface Llamada { token: string; url: string; room: string }

async function llamarMeetGuest(action: string, payload: Record<string, unknown>) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/meet-guest`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_PUBLISHABLE_KEY,
    },
    // El id de este dispositivo va siempre: si el anfitrión lo saca, el
    // servidor no lo deja volver desde aquí (02/12/2026).
    body: JSON.stringify({ action, device: idDeDispositivoInvitado(), ...payload }),
  });
  const json = await jsonSeguro(res) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  return { ok: res.ok, status: res.status, json };
}

/** Qué pantalla corresponde a un error de meet-guest (por su código). */
function estadoDelError(status: number, code: unknown): EstadoLink {
  if (code === "sacado") return "sacado";
  if (code === "reunion_terminada" || code === "llamada_terminada") return "terminada";
  return status === 404 || status === 410 ? "invalido" : "error";
}

/** El link tiene que verse como un link de invitado (corto: abc-defg-hjk; o
 *  largo, los ya enviados: id.firma) antes de molestar al servidor. */
export function formaDeLink(raw: string): boolean {
  return tieneFormaDeLink(raw);
}

export function useMeetLink(link: string) {
  const [estado, setEstado] = useState<EstadoLink>("revisando");
  const [error, setError] = useState<string | null>(null);
  const [nombreSala, setNombreSala] = useState<string | null>(null);
  const [agendadaPara, setAgendadaPara] = useState<string | null>(null);
  const [miNombre, setMiNombre] = useState<string | null>(null);
  const [llamada, setLlamada] = useState<Llamada | null>(null);
  const salidaRef = useRef<string | null>(null);

  const revisar = useCallback(async () => {
    if (!formaDeLink(link)) { setEstado("invalido"); return; }
    setEstado("revisando");
    setError(null);
    try {
      const r = await llamarMeetGuest("linkInfo", { link });
      if (r.ok && r.json.ok) {
        setNombreSala(r.json.roomName ?? null);
        setAgendadaPara(r.json.scheduledFor ?? null);
        setEstado("listo");
        return;
      }
      // 404/410: el link no sirve (falso, vencido, anulado o la reunión
      // terminó). Otro código (429, 5xx) NO es «link inválido»: es un fallo, y
      // se ofrece reintentar en vez de mandar a la persona a pedir otro link.
      setError(r.json.code ? mensajeDeError(r.json.code) : null);
      setEstado(estadoDelError(r.status, r.json.code));
    } catch {
      setEstado("error");
    }
  }, [link]);

  useEffect(() => { void revisar(); }, [revisar]);

  const llamadaRef = useRef<Llamada | null>(null);
  const nombreRef = useRef<string>("");

  const entrar = useCallback(async (nombre: string) => {
    setError(null);
    setEstado("entrando");
    try {
      const r = await llamarMeetGuest("joinLink", { link, name: nombre });
      if (r.ok && r.json.token && r.json.url && r.json.room) {
        const nueva = { token: r.json.token, url: r.json.url, room: r.json.room };
        llamadaRef.current = nueva;
        nombreRef.current = r.json.guestName ?? nombre;
        setLlamada(nueva);
        setNombreSala(r.json.roomName ?? nombreSala);
        setMiNombre(r.json.guestName ?? nombre);
        salidaRef.current = r.json.guestToken ?? null;
        setEstado("adentro");
        return;
      }
      setError(mensajeDeError(r.json.code));
      const sigue = estadoDelError(r.status, r.json.code);
      setEstado(sigue === "error" ? "listo" : sigue);
    } catch {
      setError(null);
      setEstado("error");
    }
  }, [link, nombreSala]);

  // El token vale 2 h (meet-guest, 02/12/2026). Si al volver tras una caída le
  // quedan menos de 5 minutos, se vuelve a entrar por el link (joinLink) en vez
  // de intentar con uno vencido. Si el link ya no sirve (lo sacaron, terminó),
  // se tira el error y la página muestra su pantalla.
  const getToken = useCallback(async () => {
    const actual = llamadaRef.current ?? llamada;
    if (!actual) throw new Error("not-joined");
    if (!tokenPorVencer(actual.token)) return { token: actual.token, url: actual.url };
    const r = await llamarMeetGuest("joinLink", { link, name: nombreRef.current || miNombre || "" });
    if (r.ok && r.json.token && r.json.url) {
      const nueva = { token: r.json.token, url: r.json.url, room: r.json.room ?? actual.room };
      llamadaRef.current = nueva;
      if (r.json.guestToken) salidaRef.current = r.json.guestToken;
      return { token: nueva.token, url: nueva.url };
    }
    const fin = estadoDelError(r.status, r.json.code);
    if (fin === "sacado" || fin === "terminada") { llamadaRef.current = null; setLlamada(null); setEstado(fin); }
    throw new Error(mensajeDeError(r.json.code));
  }, [llamada, link, miNombre]);

  /** La sala lo soltó sin que lo eligiera (lo sacaron / terminó para todos). */
  const salidaForzada = useCallback((motivo: "sacado" | "terminada") => {
    salidaRef.current = null;
    llamadaRef.current = null;
    setLlamada(null);
    setEstado(motivo);
  }, []);

  // Salir: se avisa al servidor (queda la hora de salida en el historial del
  // Meet). Con el link todavía vivo, puede volver a entrar: como en Google Meet.
  const salir = useCallback(async () => {
    const t = salidaRef.current;
    salidaRef.current = null;
    llamadaRef.current = null;
    setLlamada(null);
    setEstado("listo");
    if (t) await llamarMeetGuest("leave", { guestToken: t }).catch(() => {});
  }, []);

  return { estado, error, nombreSala, agendadaPara, miNombre, llamada, revisar, entrar, getToken, salir, salidaForzada };
}
