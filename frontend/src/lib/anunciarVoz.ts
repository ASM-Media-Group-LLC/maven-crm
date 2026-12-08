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
import { vozDeArgosCallada } from "./silencioDeVoz";

/** Cuando el servidor dice que no hay clave, dejamos de preguntarle en esta
 *  sesión y vamos directo a la voz del navegador: nada de un round-trip ocioso
 *  por cada aviso. Se reinicia al recargar la página (por si ya pusieron la clave). */
let sinClaveEnServidor = false;

/** El audio que suena ahora: se corta antes de empezar el siguiente, como hace
 *  `hablar` con la síntesis, para que dos avisos no se encimen. */
let audioActual: HTMLAudioElement | null = null;

const TIMEOUT_MS = 8000;

/** `siempre`: la oye quien la pidió a mano (probar la voz, «Escuchar», el supervisor
 *  que oye lo que manda). Sin eso, es voz automática y se calla en llamada o con el
 *  silencio puesto (lib/silencioDeVoz): el aviso escrito sigue igual. */
export async function anunciar(texto: string, opciones?: { volumen?: number; voiceId?: string; siempre?: boolean }): Promise<void> {
  const frase = (texto ?? "").trim();
  if (!frase) return;
  if (!opciones?.siempre && vozDeArgosCallada()) return;

  // 1) Audio pregrabado (CLIPS_VOZ): DESHABILITADO a propósito. Esos clips están
  //    grabados con la voz vieja (Mario) y la voz del sistema ahora es Javi
  //    (announcement_overrides). Mientras no se regeneren en Javi, TODO va al
  //    servidor —que ya devuelve Javi— para que el piso suene consistente; y si
  //    el servidor falla, sigue cayendo a la voz del navegador más abajo.

  if (sinClaveEnServidor) { hablar(frase, opciones); return; }

  try {
    const { data: { session } } = await supabase.auth.getSession();
    const token = session?.access_token;
    if (!token) { hablar(frase, opciones); return; }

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

    if (resp.status === 503) { sinClaveEnServidor = true; hablar(frase, opciones); return; }
    if (!resp.ok) { hablar(frase, opciones); return; }

    const data = await resp.json() as { url?: string };
    if (!data.url) { hablar(frase, opciones); return; }

    try { audioActual?.pause(); } catch { /* noop */ }
    const a = new Audio(data.url);
    a.volume = opciones?.volumen ?? 0.9;
    audioActual = a;
    // Si el audio falla al cargar/reproducir, no quedamos mudos.
    a.onerror = () => { hablar(frase, opciones); };
    await a.play().catch(() => hablar(frase, opciones));
  } catch {
    // Cualquier cosa (sin red, abortado por timeout, etc.): voz del navegador.
    hablar(frase, opciones);
  }
}
