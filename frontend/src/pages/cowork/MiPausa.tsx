// La pantalla que ve la PERSONA en su propia pausa (baño / break / almuerzo).
//
// Plana como Cowork (Alvaro, 02/12/2026: sin luna, estrellas ni montañas, sin el
// doble círculo del avatar y sin recuadros): el mismo fondo de Maven, qué pausa es,
// el tiempo grande de ESTA pausa, «Te quedan N min» (o «Te pasaste N min» en rojo) y
// el botón «Ya volví». Nada más.
//
// Cuánto le queda NO se calcula aquí: llega hecho (restanteSeg) desde la misma cuenta
// que usan el menú y el aviso de voz (lib/pausasEquipo → restanteDePausa, con los
// minutos de la persona que da la base). Así nunca dicen cosas distintas.
import { cn } from "@/lib/utils";
import { minutosDe } from "@/lib/pausasEquipo";
import type { Traductor } from "./textosCowork";
import type { TranslationKey } from "@/lib/i18n";

export type TipoPausa = "bano" | "break" | "almuerzo";

// El título de la pausa en curso ("En el baño" / "En break" / "En almuerzo"): en
// palabras, no en íconos (Álvaro 20/10).
const TITULO_ACTIVA: Record<TipoPausa, TranslationKey> = {
  bano: "cowork.pauseTile.inBathroom",
  break: "cowork.pauseTile.onBreak",
  almuerzo: "cowork.pauseTile.inLunch",
};

/** Iniciales: primera y última palabra del nombre. */
export function inicialesDe(nombre: string | null | undefined): string {
  const partes = (nombre ?? "").trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "·";
  if (partes.length === 1) return partes[0]!.charAt(0).toUpperCase();
  return (partes[0]!.charAt(0) + partes[partes.length - 1]!.charAt(0)).toUpperCase();
}

/** El reloj grande: «7:05», «53:12», «1:02:05». */
export function relojDePausa(segundos: number): string {
  const s = Math.max(0, Math.floor(segundos));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

export type EstadoMiPausa = "ok" | "poco" | "excedida";

/** Amarillo en los últimos 5 minutos; rojo al pasarse. Sin tope: neutro. */
export function estadoMiPausa(restanteSeg: number | null): EstadoMiPausa {
  if (restanteSeg == null) return "ok";
  if (restanteSeg < 0) return "excedida";
  return restanteSeg <= 300 ? "poco" : "ok";
}

export interface MiPausaProps {
  kind: TipoPausa | null;
  /** Segundos de ESTA pausa (el reloj grande). */
  segundos: number;
  /** Segundos que le quedan (NEGATIVO si se pasó); null = sin tope. */
  restanteSeg: number | null;
  onVolver: () => void;
  t: Traductor;
  /** Hora corta "1:51 p. m." ya formateada por el padre (usa su locale). */
  horaDesde: string | null;
  className?: string;
}

export default function MiPausa({ kind, segundos, restanteSeg, onVolver, t, horaDesde, className }: MiPausaProps) {
  const activa: TipoPausa = kind ?? "bano";
  const estado = estadoMiPausa(restanteSeg);

  return (
    <div
      data-testid="mi-pausa"
      data-estado={estado}
      className={cn(
        "absolute inset-0 flex flex-col items-center justify-center gap-6 overflow-auto bg-background px-5 py-8 text-center text-foreground",
        className,
      )}
    >
      <div className="flex flex-col items-center gap-1">
        <h2 className="font-display text-lg font-semibold text-foreground">{t(TITULO_ACTIVA[activa])}</h2>
        {horaDesde && <p className="text-sm text-muted-foreground">{t("cowork.pauseTile.since", { time: horaDesde })}</p>}
      </div>

      <div
        data-testid="mi-pausa-reloj"
        className="font-display text-7xl font-bold tabular-nums leading-none tracking-tight text-foreground md:text-8xl"
      >
        {relojDePausa(segundos)}
      </div>

      <p
        data-testid="mi-pausa-restante"
        className={cn(
          "min-h-[1.75rem] text-lg font-medium",
          estado === "excedida" ? "text-destructive" : estado === "poco" ? "text-warning" : "text-muted-foreground",
        )}
      >
        {restanteSeg == null
          ? null
          : restanteSeg < 0
            ? t("cowork.miPausa.pasaste", { n: minutosDe(restanteSeg) })
            : t("cowork.miPausa.quedan", { n: minutosDe(restanteSeg) })}
      </p>

      <button
        type="button"
        onClick={onVolver}
        className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-8 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 active:scale-[0.98]"
      >
        {t("cowork.miPausa.imBack")}
      </button>
    </div>
  );
}
