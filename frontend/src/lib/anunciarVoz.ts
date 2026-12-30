// Habla un anuncio con la VOZ ELEGIDA de la agencia (ElevenLabs, p. ej. Mario
// Deep), generada y cacheada en el servidor por la edge function `anuncio-tts`.
//
// Red de seguridad (igual de sagrada que en lib/voz.ts): si el servidor no puede
// —falta la clave de ElevenLabs, está caído, tarda demasiado— se cae a la voz
// del navegador (`hablar`). Un aviso de supervisión NUNCA debe quedar mudo.
//
// Antes de que el dueño ponga su clave de ElevenLabs, el servidor responde 503 y
// todo suena exactamente como hoy; además recordamos ese "sin clave" para no
// pedirle al servidor en cada aviso durante la misma sesión.

import { supabase, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/integrations/supabase/client";
import { hablar } from "./voz";

/** Cuando el servidor dice que no hay clave, dejamos de preguntarle en esta
 *  sesión y vamos directo a la voz del navegador: nada de un round-trip ocioso
 *  por cada aviso. Se reinicia al recargar la página (por si ya pusieron la clave). */
let sinClaveEnServidor = false;

/** El audio que suena ahora: se corta antes de empezar el siguiente, como hace
 *  `hablar` con la síntesis, para que dos avisos no se encimen. */
let audioActual: HTMLAudioElement | null = null;

const TIMEOUT_MS = 8000;

export async function anunciar(texto: string, opciones?: { volumen?: number; voiceId?: string }): Promise<void> {
  const frase = (texto ?? "").trim();
  if (!frase) return;

  // Una misma falla del audio puede llegar por onerror y play(). El segundo
  // intento cortaría al primero en Chromium. Un único respaldo por anuncio.
  let intentoLocal = false;
  const respaldo = () => {
    if (intentoLocal) return;
    intentoLocal = true;
    let usado = false;
    const clip = async () => {
      if (usado) return;
      usado = true;
      try {
        const { CLIPS_VOZ } = await import("./clipsVoz");
        const url = Object.prototype.hasOwnProperty.call(CLIPS_VOZ, frase) ? CLIPS_VOZ[frase] : undefined;
        if (!url) return;
        const audio = new Audio(url);
        audio.volume = opciones?.volumen ?? 0.9;
        await audio.play();
      } catch { /* el aviso escrito sigue visible */ }
    };
    if (!hablar(frase, { ...opciones, onFin: (fin) => {
      if (fin === "nunca-arranco") void clip();
    } })) void clip();
  };

  if (sinClaveEnServidor) { respaldo(); return; }

  try {
    const { data: { session } } = await supabase.auth.getSession();
    const token = session?.access_token;
    if (!token) { respaldo(); return; }

    const ctrl = new AbortController();
    const t = window.setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    let resp: Response;
    try {
      resp = await fetch(`${SUPABASE_URL}/functions/v1/anuncio-tts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": SUPABASE_PUBLISHABLE_KEY,
          "Authorization": `Bearer ${token}`,
        },
        body: JSON.stringify({ texto: frase, ...(opciones?.voiceId ? { voiceId: opciones.voiceId } : {}) }),
        signal: ctrl.signal,
      });
    } finally {
      window.clearTimeout(t);
    }

    if (resp.status === 503 || resp.status === 404) { sinClaveEnServidor = true; respaldo(); return; }
    if (!resp.ok) { respaldo(); return; }

    const data = await resp.json() as { url?: string };
    if (!data.url) { respaldo(); return; }

    try { audioActual?.pause(); } catch { /* noop */ }
    const a = new Audio(data.url);
    a.volume = opciones?.volumen ?? 0.9;
    audioActual = a;
    // Si el audio falla al cargar/reproducir, no quedamos mudos.
    a.onerror = () => { respaldo(); };
    await a.play().catch(() => respaldo());
  } catch {
    // Cualquier cosa (sin red, abortado por timeout, etc.): voz del navegador.
    respaldo();
  }
}
