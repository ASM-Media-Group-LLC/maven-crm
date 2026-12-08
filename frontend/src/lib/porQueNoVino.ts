// EL PORQUÉ DE «NO VINO» EN EL DASHBOARD (Alvaro, 07/12/2026: «dice Jackeline didn't
// come today. ¿Por qué? ¿No hizo check-in o qué?»). La lista decía solo «No vino hoy».
// Ahora cada persona lleva su motivo (a qué hora le tocaba, que no se conectó y cuándo
// fue su última vez) y quien lleva días sin venir va aparte, para que no tape al que
// faltó HOY. Aquí solo las cuentas, sin pantalla.

/** Desde cuántos días sin conectarse deja de ser «faltó hoy» y pasa a «lleva días sin venir». */
export const DIAS_SIN_VENIR = 3;

const diaDe = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
const aMs = (dia: string) => Date.parse(`${dia}T12:00:00-05:00`);

/** Días de calendario (Bogotá) desde su última conexión hasta `hoy` ("AAAA-MM-DD"). null = nunca se conectó. */
export function diasSinVenir(ultimaMs: number | null | undefined, hoy: string): number | null {
  if (ultimaMs == null) return null;
  return Math.max(0, Math.round((aMs(hoy) - aMs(diaDe(ultimaMs))) / 86_400_000));
}

/** ¿Lleva días sin venir? (nunca se conectó también cuenta: no es una falta de hoy). */
export function llevaDias(ultimaMs: number | null | undefined, hoy: string): boolean {
  const d = diasSinVenir(ultimaMs, hoy);
  return d == null || d >= DIAS_SIN_VENIR;
}

/** Su última vez, en palabras: «ayer», «el jueves 3», «el 23 de nov». */
export function ultimaVezEnPalabras(ultimaMs: number, hoy: string, idioma: "es" | "en"): string {
  const d = diasSinVenir(ultimaMs, hoy) ?? 0;
  const loc = idioma === "en" ? "en-US" : "es-CO";
  const f = (o: Intl.DateTimeFormatOptions) => new Date(ultimaMs).toLocaleDateString(loc, { timeZone: "America/Bogota", ...o });
  if (d === 0) return idioma === "en" ? "today" : "hoy";
  if (d === 1) return idioma === "en" ? "yesterday" : "ayer";
  if (d < 7) return idioma === "en" ? `${f({ weekday: "long" })} ${f({ day: "numeric" })}` : `el ${f({ weekday: "long", day: "numeric" })}`;
  const corta = f({ day: "numeric", month: "short" }).replace(".", "");
  return idioma === "en" ? corta : `el ${corta}`;
}

/** La hora a la que le tocaba: «10:00 AM». */
export function horaDeEntrada(turnoInicio: number): string {
  return new Date(turnoInicio)
    .toLocaleTimeString("en-US", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit", hour12: true });
}

/** Parte la lista: los de hoy (faltas de hoy y problemas en vivo) y los que llevan días. */
export function partirGente<T extends { userId: string }>(
  filas: T[], falta: (f: T) => boolean, ultimaDe: Record<string, number | null> | undefined, hoy: string,
): { deHoy: T[]; dias: T[] } {
  const deHoy: T[] = [], dias: T[] = [];
  for (const f of filas) {
    // Sin saber todavía su última vez, se queda con los de hoy (no se esconde a nadie).
    const sabe = !!ultimaDe && f.userId in ultimaDe;
    if (falta(f) && sabe && llevaDias(ultimaDe![f.userId], hoy)) dias.push(f); else deHoy.push(f);
  }
  return { deHoy, dias };
}
