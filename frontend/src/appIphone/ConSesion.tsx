import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import PantallaDeCarga from "@/components/PantallaDeCarga";

/** Solo con sesión. La app de iPhone no cobra ni muestra planes. */
export function ConSesion({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <PantallaDeCarga />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}
