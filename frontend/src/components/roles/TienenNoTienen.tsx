import { Lock, Sparkles, Users } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

// «POR PUESTO» CON INTERRUPTORES (Alvaro, 07/12/2026: «tiene que quedar más fácil
// de entender»): una sola lista con todos los puestos, uno por renglón, y su
// interruptor al lado, como los Ajustes del teléfono. Los puestos no cambian de
// sitio al tocarlos. Quien lo usa confirma siempre antes de que cambie.

export interface PuestoSiNo {
  id: string;
  nombre: string;
  personas: number;
  valor: boolean;
  /** Por qué no se puede tocar (su propio puesto, solo el Dueño…). */
  bloqueo?: string | null;
  /** A este tipo de puesto se le suele dar (07/12/2026): solo marca, no cambia nada. */
  recomendado?: boolean;
}

export function TienenNoTienen({ puestos, onTocar, ocupado, si = "roles.tn.tienen", color }: {
  puestos: PuestoSiNo[];
  onTocar: (p: PuestoSiNo) => void;
  ocupado?: boolean;
  si?: TranslationKey;
  /** El color del tema (paleta de Argos): pinta el cuadrito del puesto que la tiene. */
  color?: string;
  /** Ya no se usa (antes era el título del segundo montón). */
  no?: TranslationKey;
}) {
  const { t } = useLanguage();
  const con = puestos.filter((p) => p.valor).length;
  if (puestos.length === 0) return <p className="px-2 text-sm text-muted-foreground/70">{t("roles.tn.ninguno")}</p>;
  return (
    <div className="flex flex-col gap-2.5 px-2 pt-1">
      <p className="text-[13px] text-muted-foreground">
        {t(si)}: <span className="font-medium text-foreground">{t("roles.tn.resumen", { a: con, b: puestos.length })}</span>
      </p>
      <ul className="flex flex-col divide-y divide-border/40 overflow-hidden rounded-2xl border border-border/40 bg-foreground/[0.035] shadow-sm dark:divide-border/25">
        {puestos.map((p) => {
          const fijo = !!p.bloqueo;
          return (
            <li key={p.id} className="flex items-center gap-3.5 px-3.5 py-3">
              <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]",
                p.valor ? color ?? "bg-success text-white dark:bg-success/55" : "bg-foreground/[0.04] text-muted-foreground/50")}>
                <Users className="h-[18px] w-[18px]" strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn("truncate text-[15px]", p.valor ? "font-semibold text-foreground" : "font-medium text-foreground/80")}>{p.nombre}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                  <span>{p.personas === 0 ? t("roles.ay.nadie") : p.personas === 1 ? t("roles.ay.persona1") : t("roles.ay.personas", { n: p.personas })}</span>
                  {fijo && <span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" />{p.bloqueo}</span>}
                  {p.recomendado && !p.valor && !fijo && (
                    <span className="inline-flex items-center gap-1 text-marca-texto"><Sparkles className="h-3 w-3" />{t("roles.ay.recomendado")}</span>
                  )}
                </p>
              </div>
              <Switch checked={p.valor} disabled={fijo || ocupado} className="data-[state=checked]:bg-success dark:data-[state=checked]:bg-success/70" onCheckedChange={() => onTocar(p)}
                aria-label={`${p.nombre} · ${t(p.valor ? "roles.tn.quitar" : "roles.tn.dar")}`}
                title={p.bloqueo ?? t(p.valor ? "roles.tn.quitar" : "roles.tn.dar")} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
