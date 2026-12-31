import ChangePasswordModal from "@/components/dashboard/ChangePasswordModal";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import PantallaDeCarga from "@/components/PantallaDeCarga";
import { esCuentaDeCreadora } from "@/lib/portal/cuenta";
import PuertaDeCobro from "@/components/cobros/PuertaDeCobro";

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { user, loading, signOut } = useAuth();

  if (loading) {
    return (
      <PantallaDeCarga />
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Una creadora no entra al Maven del equipo: su espacio es el portal. (Lo que
  // protege los datos es la base; esto evita que vea un CRM vacío y roto.)
  if (esCuentaDeCreadora(user)) {
    return <Navigate to="/portal" replace />;
  }

  // Se revisa la marca del servidor antes de montar el CRM y las llamadas.
  if (user.app_metadata?.cambio_inicial === true) {
    return <ChangePasswordModal open onOpenChange={() => {}} salir={signOut} />;
  }

  // Bloqueo por pago (vagón 7): solo para quien entró por el edificio. En Kash no hace nada.
  return <PuertaDeCobro>{children}</PuertaDeCobro>;
};

export default ProtectedRoute;
