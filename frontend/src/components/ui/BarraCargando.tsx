import { cn } from "@/lib/utils";
import { traducir } from "@/lib/i18n";

/** «CARGANDO» DENTRO DE UNA PÁGINA, CON BARRA (Alvaro, 01/12/2026: «cuando está
 *  cargando Argos sale ese redondito… pon un loading bar»). La misma barra verde
 *  que corre del arranque, chica y centrada en el bloque que carga. Para botones
 *  que esperan, sigue la ruedita (ahí sí cabe). */
export function BarraCargando({ className }: { className?: string }) {
  return (
    <div role="status" aria-label={traducir("common.loading")} className={cn("flex items-center justify-center py-12", className)}>
      <div className="relative h-1 w-48 overflow-hidden rounded-full bg-foreground/10">
        <div className="h-full w-1/3 rounded-full bg-gradient-to-r from-accent to-primary animate-[loading-bar_1.2s_ease-in-out_infinite]" />
      </div>
    </div>
  );
}
