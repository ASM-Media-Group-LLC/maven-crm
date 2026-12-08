import { Check, Lock, Sparkles } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

// «POR PUESTO» FÁCIL (03/12/2026): en vez de una lista larga de interruptores,
// dos grupos — los puestos que la tienen y los que no — y se toca un puesto
// para pasarlo al otro lado (siempre con confirmación de quien lo usa).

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

export function TienenNoTienen({ puestos, onTocar, ocupado, si = "roles.tn.tienen", no = "roles.tn.noTienen" }: {
  puestos: PuestoSiNo[];
  onTocar: (p: PuestoSiNo) => void;
  ocupado?: boolean;
  si?: TranslationKey;
  no?: TranslationKey;
}) {
  const { t } = useLanguage();
  const con = puestos.filter((p) => p.valor);
  const sin = puestos.filter((p) => !p.valor);
  const grupo = (titulo: TranslationKey, lista: PuestoSiNo[], activo: boolean) => (
    <div className="flex flex-col gap-2.5">
      <p className="flex items-baseline gap-2 text-sm font-medium">
        {t(titulo)}
        <span className="text-xs tabular-nums text-muted-foreground">{lista.length}</span>
      </p>
      {lista.length === 0 ? <p className="text-sm text-muted-foreground/70">{t("roles.tn.ninguno")}</p> : (
        <div className="flex flex-wrap gap-2">
          {lista.map((p) => {
            const fijo = !!p.bloqueo;
            return (
              <button key={p.id} type="button" disabled={fijo || ocupado} onClick={() => onTocar(p)}
                title={p.bloqueo ?? t(activo ? "roles.tn.quitar" : "roles.tn.dar")}
                aria-label={`${p.nombre} · ${t(activo ? "roles.tn.quitar" : "roles.tn.dar")}`}
                className={cn("group inline-flex items-center gap-1.5 rounded-full py-1.5 pl-2.5 pr-3 text-sm transition disabled:cursor-default",
                  activo ? "bg-marca/15 text-foreground hover:bg-marca/25" : "bg-foreground/[0.06] text-foreground/75 hover:bg-foreground/[0.1] hover:text-foreground",
                  fijo && "opacity-60 hover:bg-inherit")}>
                {fijo ? <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                  : activo ? <Check className="h-3.5 w-3.5 text-marca-texto" strokeWidth={2.6} />
                  : <span className="h-3.5 w-3.5 rounded-full border border-muted-foreground/50" aria-hidden />}
                {p.nombre}
                <span className="text-xs text-muted-foreground">
                  · {p.personas === 0 ? t("roles.ay.nadie") : p.personas === 1 ? t("roles.ay.persona1") : t("roles.ay.personas", { n: p.personas })}
                </span>
                {p.recomendado && !activo && !fijo && (
                  <span className="ml-0.5 inline-flex items-center gap-0.5 text-[11px] text-marca-texto"><Sparkles className="h-3 w-3" />{t("roles.ay.recomendado")}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
  return (
    <div className="flex flex-col gap-6 px-2 pt-2">
      {grupo(si, con, true)}
      {grupo(no, sin, false)}
    </div>
  );
}
