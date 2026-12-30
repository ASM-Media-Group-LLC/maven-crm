import type { SupabaseClient } from "@supabase/supabase-js";

export function salirDeEsteEquipo(auth: Pick<SupabaseClient["auth"], "signOut">) {
  return auth.signOut({ scope: "local" });
}

export const ID_AVISO_SESION = "cowork-sesion-vencida";

type Lectura = {
  data: { session: { access_token: string } | null };
  error: { code?: string } | null;
};

// El 401 de una función no basta para expulsar a nadie. La sesión puede seguir
// viva, la consulta puede ser de antes de volver a entrar o puede fallar la red.
export function estadoTrasRechazo(anterior: string | undefined, { data, error }: Lectura) {
  if (data.session) {
    return data.session.access_token === anterior ? "sin-confirmar" : "cambio-de-sesion";
  }
  if (error && !["refresh_token_not_found", "session_not_found", "refresh_token_already_used"].includes(error.code ?? "")) {
    return "sin-confirmar";
  }
  return "sin-sesion";
}
