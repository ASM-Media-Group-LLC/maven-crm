import type { TranslationKey } from "@/lib/i18n";

// LOS 4 NIVELES DE ARGOS (Alvaro, 01/12/2026): 1 Leve · 2 Medio · 3 Alto · 4 Grave.
// La misma tabla que supabase/functions/argos-vigia (GRAVEDAD).
export const NIVEL_ARGOS: Record<number, TranslationKey> = {
  1: "hr.nivel.leve",
  2: "hr.nivel.medio",
  3: "hr.nivel.alto",
  4: "hr.nivel.grave",
};

/** El color de cada nivel: gris, ámbar, naranja, rojo. */
export const TONO_NIVEL: Record<number, string> = {
  1: "border-border/50 bg-muted/40 text-muted-foreground",
  2: "border-warning/50 bg-warning/10 text-warning",
  3: "border-orange-500/50 bg-orange-500/10 text-orange-500",
  4: "border-destructive/60 bg-destructive/10 text-destructive",
};
