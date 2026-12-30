import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { User, Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { fijarDuenoDeFondos } from "@/lib/fondoDeLlamada";
import { toast } from "sonner";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { ID_AVISO_SESION, salirDeEsteEquipo } from "@/lib/estadoSesionCowork";
import { olvidarAvisosNativos } from "@/lib/avisosNativos";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  loading: true,
  signOut: async () => {},
});

export const useAuth = () => useContext(AuthContext);
export { AuthContext };

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Set up listener BEFORE getSession per Supabase best practices
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (session && _event === "SIGNED_IN") toast.dismiss(ID_AVISO_SESION);
        setSession(session);
        setUser(session?.user ?? null);
        // El fondo virtual y las imágenes propias se guardan POR PERSONA: un
        // fondo propio es una foto del cuarto de alguien y las máquinas se
        // comparten entre turnos.
        fijarDuenoDeFondos(session?.user?.id);
        setLoading(false);
      }
    );

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      fijarDuenoDeFondos(session?.user?.id);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const signOut = async () => {
    // App de iPhone: este teléfono deja de recibir los avisos de quien sale.
    await olvidarAvisosNativos();
    // Salir en el teléfono o en Chrome no revoca la sesión de la app de trabajo.
    // El restablecimiento de contraseña mantiene su propio cierre de seguridad.
    const { error } = await salirDeEsteEquipo(supabase.auth);
    if (error) {
      toast.error(mensajeAmigable(error));
      throw error;
    }
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};
