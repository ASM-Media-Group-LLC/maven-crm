import type { TranslationKey } from "@/lib/i18n";
import { horaUI } from "@/lib/formatoHora";

// CUÁNDO LLEGÓ UN AVISO, EN PALABRAS DE PERSONA (Alvaro, 29/11/2026: la campana
// decía «6 minutes ago» en inglés fijo de date-fns). Corto y humano:
//   · menos de 1 min → «ahora»
//   · menos de 1 h   → «hace 6 min»
//   · menos de 6 h   → «hace 3 h»
//   · hoy            → «hoy 3:40 PM»
//   · ayer           → «ayer 3:40 PM»
//   · esta semana    → «lun 3:40 PM»
//   · antes          → «23 nov» (con el año si no es este)
// La hora sigue el reloj de la empresa (AM/PM o militar, lib/formatoHora).

type T = (k: TranslationKey, p?: Record<string, string | number>) => string;

const zonaLocal = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Bogota"; } catch { return "America/Bogota"; }
};

const inicioDelDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function cuandoAviso(fecha: string | Date, t: T, locale: string, ahora: Date = new Date()): string {
  const d = fecha instanceof Date ? fecha : new Date(fecha);
  if (Number.isNaN(d.getTime())) return "";
  const min = Math.floor((ahora.getTime() - d.getTime()) / 60_000);
  if (min < 1) return t("shared.notif.cuando.ahora");
  if (min < 60) return t("shared.notif.cuando.min", { n: min });
  if (min < 6 * 60) return t("shared.notif.cuando.horas", { n: Math.floor(min / 60) });
  const h = horaUI(d, zonaLocal());
  const dias = Math.round((inicioDelDia(ahora) - inicioDelDia(d)) / 86_400_000);
  if (dias <= 0) return t("shared.notif.cuando.hoy", { h });
  if (dias === 1) return t("shared.notif.cuando.ayer", { h });
  if (dias < 7) {
    const dia = d.toLocaleDateString(locale, { weekday: "short" }).replace(/\.$/, "");
    return t("shared.notif.cuando.dia", { d: dia, h });
  }
  const mismoAno = d.getFullYear() === ahora.getFullYear();
  return d.toLocaleDateString(locale, { day: "numeric", month: "short", ...(mismoAno ? {} : { year: "numeric" }) }).replace(/\.(?=\s|$)/g, "");
}
