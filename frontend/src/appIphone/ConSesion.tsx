import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import PantallaDeCarga from "@/components/PantallaDeCarga";

/** Solo con sesión. La app de iPhone no cobra ni muestra planes. */
export function ConSesion({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const ubicacion = useLocation();
  if (loading) return <PantallaDeCarga />;
  if (!user) return <Navigate to="/login" replace state={{ from: ubicacion }} />;
  return <>{children}</>;
}
