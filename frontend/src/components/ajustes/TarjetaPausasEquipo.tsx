import { Link } from "react-router-dom";
import { ArrowRight, Coffee } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TarjetaAjuste } from "@/components/ajustes/PiezasAjustes";
import { useLanguage } from "@/hooks/useLanguage";
import { usePuedoCambiarPausasEquipo } from "@/hooks/usePausas";

/** Lleva a «Pausas del equipo» (02/12/2026). Solo la ven el Dueño y quien tenga
 *  N:pausas.equipo en su Posición. */
export function TarjetaPausasEquipo() {
  const { t } = useLanguage();
  const puede = usePuedoCambiarPausasEquipo();
  if (puede.data !== true) return null;
  return (
    <TarjetaAjuste icono={<Coffee />} titulo={t("hr.pausasEq.titulo")} sub={t("hr.pausasEq.tarjeta")}
      pie={<Button asChild variant="outline" className="h-9 gap-1.5 rounded-full px-4"><Link to="/hr/pausas-del-equipo">{t("hr.pausasEq.abrir")}<ArrowRight className="h-4 w-4" /></Link></Button>} />
  );
}
