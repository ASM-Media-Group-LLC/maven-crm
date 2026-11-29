import { Link } from "react-router-dom";
import { ArrowRight, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TarjetaAjuste } from "@/components/ajustes/PiezasAjustes";
import { useLanguage } from "@/hooks/useLanguage";
import { usePuedoConfigurarEmpresa } from "@/hooks/usePausas";

/** Tarjeta en Ajustes que lleva a Empresa. La ve quien tenga en su puesto
 *  la función «Configurar la empresa» (19/11/2026). */
export function TarjetaEmpresa() {
  const { t } = useLanguage();
  const puede = usePuedoConfigurarEmpresa();
  if (puede.data !== true) return null;
  return (
    <TarjetaAjuste icono={<Building2 />} titulo={t("settings.empresa.titulo")} sub={t("settings.empresa.tarjeta")}
      pie={<Button asChild variant="outline" className="h-9 gap-1.5 rounded-full px-4"><Link to="/ajustes/empresa">{t("settings.empresa.abrir")}<ArrowRight className="h-4 w-4" /></Link></Button>} />
  );
}
