import { SUPABASE_URL } from "@/integrations/supabase/client";
import { VOZ_ARGOS, fraseFueraDeCowork } from "@/lib/argosNudge";
import { hr } from "@/lib/i18n/hr";

// LA VOZ DE ARGOS EN SU HISTORIAL (Alvaro, 07/12/2026: «quiero ver qué le dijo y
// escucharlo»). Cada frase que dice Argos la genera anuncio-tts una sola vez y la
// deja en el bucket público `anuncios-voz` con nombre = sha256(voz|modelo|texto).
// Así, desde el texto guardado se llega al MISMO audio que oyó la persona, sin
// gastar nada: no se genera nada nuevo, solo se busca el que ya existe.
// ⚠️ MODELO tiene que ser el de supabase/functions/anuncio-tts (MODELO).
const MODELO = "eleven_multilingual_v2";
const BUCKET = "anuncios-voz";

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** La dirección del audio de esa frase con la voz de Argos. */
export async function urlVozArgos(texto: string): Promise<string> {
  const hash = await sha256Hex(`${VOZ_ARGOS}|${MODELO}|${texto.trim()}`);
  return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${hash}.mp3`;
}

/** Las frases de un episodio, sin repetir y en orden: «Ya le avisé…» ×12. */
export function agruparFrases(frases: readonly string[]): Array<{ frase: string; veces: number }> {
  const orden: Array<{ frase: string; veces: number }> = [];
  const por = new Map<string, { frase: string; veces: number }>();
  for (const f of frases) {
    const x = f.trim();
    if (!x) continue;
    const ya = por.get(x);
    if (ya) { ya.veces += 1; continue; }
    const nuevo = { frase: x, veces: 1 };
    por.set(x, nuevo);
    orden.push(nuevo);
  }
  return orden;
}

/** Lo que Argos le dijo por estar fuera de Cowork: el servidor solo guarda cuántas
 *  veces le habló; las frases son las de cada llamado (lib/argosNudge). */
export function frasesFueraDeCowork(llamados: number, nuncaEntro = false): string[] {
  const n = Math.max(0, Math.min(llamados, 60));
  return Array.from({ length: n }, (_, i) => fraseFueraDeCowork(i + 1, nuncaEntro));
}

/** Lo que dijo en una alerta grave (10 min sin actividad / 1 h fuera del trabajo).
 *  En español: es la voz española la que habla (igual que las demás frases). */
export function frasesDeGrave(tipo: string, escalada: boolean): string[] {
  const primera = tipo === "sin_actividad" ? hr["hr.grave.voz.sinActividad"].es : hr["hr.grave.voz.fuera"].es;
  return escalada ? [primera, hr["hr.grave.voz.escalada"].es] : [primera];
}
