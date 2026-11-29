import { Link } from "react-router-dom";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TarjetaAjuste } from "@/components/ajustes/PiezasAjustes";
import { useLanguage } from "@/hooks/useLanguage";
import { usePermissions } from "@/hooks/usePermissions";

/** Constructor disponible para el dueño y las funciones delegadas. */
export function TarjetaPosiciones() {
  const { t } = useLanguage();
  const { canAccess, canFunction, isLoading } = usePermissions();
  if (isLoading || !(canAccess("Administración", "Roles") || (canAccess("Administración", "Usuarios") && canFunction("N:usr.asignar")))) return null;
  return (
    <TarjetaAjuste icono={<ShieldCheck />} titulo={t("posiciones.ajustes.titulo")} sub={t("posiciones.ajustes.desc")}
      pie={<Button asChild variant="outline" className="h-9 gap-1.5 rounded-full px-4"><Link to="/ajustes/posiciones">{t("posiciones.ajustes.abrir")}<ArrowRight className="h-4 w-4" /></Link></Button>} />
  );
}
