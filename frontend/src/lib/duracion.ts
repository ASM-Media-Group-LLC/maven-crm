// TIEMPOS COMO LOS DICE UNA PERSONA, EN TODA LA PLATAFORMA.
// Alvaro, 18/11/2026: «dame en horas… no 538 min». Y 01/12/2026 (preguntas y
// respuestas: «lleva 238 minutos en compartir pantalla, no, brother»):
//   · menos de 1 h → «45 min»; horas → «3 h 58 min» («4 h» si es justa);
//   · desde 1 día → «1 d 2 h» (los minutos ya no importan a esa escala);
//   · con segundos, solo bajo la hora → «1 min 35 s» / «40 s».
// Para la VOZ (avisos hablados) van las palabras completas: «3 horas y 58 minutos».

const DIA = 24 * 60;

/** 45 → «45 min»; 238 → «3 h 58 min»; 120 → «2 h»; 1590 → «1 d 2 h». */
export function enHoras(minutos: number): string {
  const m = Math.max(0, Math.round(minutos));
  if (m < 60) return `${m} min`;
  if (m >= DIA) {
    const d = Math.floor(m / DIA);
    const h = Math.floor((m % DIA) / 60);
    return h ? `${d} d ${h} h` : `${d} d`;
  }
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** 40 → «40 s»; 95 → «1 min 35 s»; 120 → «2 min»; 3700 → «1 h 2 min». */
export function enTiempo(segundos: number): string {
  const s = Math.max(0, Math.round(segundos));
  if (s < 60) return `${s} s`;
  if (s < 3600) {
    const m = Math.floor(s / 60);
    const r = s % 60;
    return r ? `${m} min ${r} s` : `${m} min`;
  }
  return enHoras(s / 60);
}

/** Para leer en voz alta: «45 minutos», «3 horas y 58 minutos», «1 día y 2 horas». */
export function tiempoHablado(minutos: number): string {
  const m = Math.max(0, Math.round(minutos));
  const pl = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
  if (m < 60) return pl(m, "minuto", "minutos");
  if (m >= DIA) {
    const d = Math.floor(m / DIA);
    const h = Math.floor((m % DIA) / 60);
    return h ? `${pl(d, "día", "días")} y ${pl(h, "hora", "horas")}` : pl(d, "día", "días");
  }
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${pl(h, "hora", "horas")} y ${pl(r, "minuto", "minutos")}` : pl(h, "hora", "horas");
}

/** En un texto con «{n} min» (o «{n} minutos»/«{n} minutes»), si n llega a 60
 *  se cambia por horas. Lo usa el traductor para TODA la plataforma. */
export function minutosEnHorasEnPlantilla(plantilla: string, params: Record<string, string | number>): string {
  let s = plantilla;
  for (const [k, v] of Object.entries(params)) {
    const n = typeof v === "number" ? v : /^\d+$/.test(String(v).trim()) ? Number(v) : NaN;
    if (!Number.isFinite(n) || n < 60) continue;
    s = s.replace(new RegExp(`\\{${k}\\} (?:minutos|minutes|min)\\b`, "g"), enHoras(n));
  }
  return s;
}

/** Textos YA ARMADOS que llegan de la base o del servidor (avisos de Argos,
 *  notificaciones): «… hace 238 min» → «… hace 3 h 58 min». Solo toca números de
 *  60 o más seguidos de min/minutos/minutes; lo demás queda igual. */
export function minutosEnHorasEnTexto(texto: string | null | undefined): string {
  if (!texto) return texto ?? "";
  return texto.replace(/\b(\d{2,})\s?(?:minutos|minutes|mins?)\b/gi, (todo, n: string) => {
    const v = Number(n);
    return v >= 60 ? enHoras(v) : todo;
  });
}
