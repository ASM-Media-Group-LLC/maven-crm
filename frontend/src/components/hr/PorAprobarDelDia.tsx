import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { formatoMinutos } from "@/lib/gracia";
import type { TipoRaro } from "@/lib/tipoHorario";
import { useRarosDe } from "@/hooks/useTiposHorario";

// POR APROBAR (Alvaro, 28/11/2026): en la ficha de la persona (pestaña Pago), lo
// raro de ese día si su horario no es Fijo y todavía nadie lo decidió en
// «Revisar flexibles». Las horas de más no se pagan hasta que se aprueben. A quien
// es Fijo no le sale nada (la base no devuelve filas).

const RARO: Record<TipoRaro, TranslationKey> = {
  max_semana: "hr.flex.raro.max_semana", max_dia: "hr.flex.raro.max_dia",
  fuera_de_horario: "hr.flex.raro.fuera_de_horario", segundo_horario: "hr.flex.raro.segundo_horario",
  tarde: "hr.flex.raro.tarde", sin_pantalla: "hr.flex.raro.sin_pantalla", olvido: "hr.flex.raro.olvido",
};

export function PorAprobarDelDia({ userId, fecha }: { userId: string; fecha: string }) {
  const { t } = useLanguage();
  const q = useRarosDe([userId], fecha, fecha);
  const pendientes = (q.data ?? []).filter((r) => r.estado === "pendiente");
  if (!pendientes.length) return null;
  return (
    <div className="vidrio sube mt-4 flex flex-wrap items-center gap-2 px-4 py-3 text-xs">
      <span className="font-medium text-foreground">{t("hr.flex.ficha.titulo")}</span>
      {pendientes.map((r) => (
        <span key={r.tipo} className="rounded-full bg-warning/15 px-2 py-0.5 font-medium text-foreground/90">
          {t(RARO[r.tipo])}{r.minutos > 0 ? ` · ${formatoMinutos(r.minutos)}` : ""}
        </span>
      ))}
      <span className="text-muted-foreground">{t("hr.flex.ficha.sub")}</span>
    </div>
  );
}
