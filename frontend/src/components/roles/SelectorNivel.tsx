import { useLanguage } from "@/hooks/useLanguage";
import { cn } from "@/lib/utils";
import type { TranslationKey } from "@/lib/i18n";
import { SECCIONES, type IdSeccion } from "@/lib/roles/guia";
import { casillasDelTema, checksConNivel, nivelActual, nivelesDelTema, type Nivel } from "@/lib/roles/niveles";

// Los cuatro botones de un tema: Nada · Ver · Hacer · Administrar (07/12/2026).
// Si las casillas no calzan con ningún nivel, ninguno queda marcado y dice «A medida».

export const ETIQUETA_NIVEL: Record<Nivel, TranslationKey> = {
  0: "roles.nivel.0", 1: "roles.nivel.1", 2: "roles.nivel.2", 3: "roles.nivel.3",
};

export function SelectorNivel({ seccion, valor, onElegir, desactivado, etiqueta }: {
  seccion: IdSeccion; valor: Nivel | "medida"; onElegir: (n: Nivel) => void; desactivado?: boolean; etiqueta: string;
}) {
  const { t } = useLanguage();
  const niveles = nivelesDelTema(seccion);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="radiogroup" aria-label={etiqueta}
        className={cn("inline-flex rounded-full bg-foreground/[0.06] p-0.5", desactivado && "opacity-60")}>
        {niveles.map((n) => {
          const elegido = valor === n;
          return (
            <button key={n} type="button" role="radio" aria-checked={elegido} disabled={desactivado || elegido}
              onClick={() => onElegir(n)}
              className={cn("h-7 rounded-full px-3 text-xs font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-foreground",
                elegido ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground disabled:hover:text-muted-foreground")}>
              {t(ETIQUETA_NIVEL[n])}
            </button>
          );
        })}
      </div>
      {valor === "medida" && <span className="text-xs text-warning">{t("roles.nivel.medida")}</span>}
    </div>
  );
}

/** Todos los temas de una Posición con su nivel (en la ficha de la Posición). */
export function NivelesDePosicion({ checks, accesoTotal, onCambiar }: {
  checks: Record<string, boolean>; accesoTotal: boolean; onCambiar: (checks: Record<string, boolean>) => void;
}) {
  const { t } = useLanguage();
  return (
    <section className="flex flex-col gap-1">
      <div className="px-1 pb-1">
        <h3 className="font-display text-lg font-semibold tracking-tight">{t("roles.nivel.titulo")}</h3>
        <p className="mt-1 text-[13px] text-muted-foreground">{t(accesoTotal ? "roles.nivel.total" : "roles.nivel.sub")}</p>
      </div>
      <ul className="flex flex-col divide-y divide-border/40 dark:divide-border/20">
        {SECCIONES.filter((s) => casillasDelTema(s.id).length > 0).map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-1 py-3">
            <span className={cn("h-6 w-6 shrink-0 rounded-[7px]", s.color)} aria-hidden />
            <span className="min-w-0 flex-1 text-[15px] font-medium">{t(s.etiqueta)}</span>
            <SelectorNivel seccion={s.id} etiqueta={t(s.etiqueta)} desactivado={accesoTotal}
              valor={accesoTotal ? 3 : nivelActual(s.id, (c) => checks[c] === true)}
              onElegir={(n) => onCambiar(checksConNivel(checks, s.id, n))} />
          </li>
        ))}
      </ul>
    </section>
  );
}
