import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import PantallaDeCarga from "@/components/PantallaDeCarga";
import { useLanguage } from "@/hooks/useLanguage";
import { usePermissions } from "@/hooks/usePermissions";

/** La puerta de cada pantalla, con el mismo permiso que en la web. */
export function ConPermiso({ modulo, submodulo, children }: { modulo: string; submodulo?: string; children: ReactNode }) {
  const { t } = useLanguage();
  const { canAccess, isLoading, hayError, reintentar } = usePermissions();
  if (isLoading) return <PantallaDeCarga dentro />;
  // Un fallo de red no es «sin permiso»: se dice y se ofrece reintentar.
  if (hayError) return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="text-sm">{t("iphone.sinConexion")}</p>
      <Button onClick={reintentar} className="h-11 rounded-full px-5">{t("iphone.reintentar")}</Button>
    </div>
  );
  return canAccess(modulo, submodulo) ? <>{children}</> : <Navigate to="/dashboard" replace />;
}
