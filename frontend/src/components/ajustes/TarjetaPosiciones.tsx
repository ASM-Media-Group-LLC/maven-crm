import { Link } from "react-router-dom";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TarjetaAjuste } from "@/components/ajustes/PiezasAjustes";
import { useLanguage } from "@/hooks/useLanguage";

/** «Roles y accesos» (03/12/2026): entran todos. Cada quien ve lo suyo y lo que
 *  no tiene; quien puede cambiar Posiciones lo cambia ahí mismo. */
export function TarjetaPosiciones() {
  const { t } = useLanguage();
  return (
    <TarjetaAjuste icono={<ShieldCheck />} titulo={t("roles.titulo")} sub={t("roles.sub")}
      pie={<Button asChild variant="outline" className="h-9 gap-1.5 rounded-full px-4"><Link to="/ajustes/roles">{t("roles.op.abrir")}<ArrowRight className="h-4 w-4" /></Link></Button>} />
  );
}
