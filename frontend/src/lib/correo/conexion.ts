import { SUPABASE_URL } from "@/lib/conexionSupabase";

// El proyecto recuperado solo tiene buzones propios. Una compilación que
// omita la opción del piloto tampoco debe consultar el proveedor anterior.
// El destino proviene de la conexión de la pestaña, nunca del correo ingresado.
export function usaCorreoMaven() {
  return import.meta.env.VITE_MAVEN_MAIL === "true" ||
    SUPABASE_URL?.replace(/\/+$/, "") === "https://clfiofmiayxkekzagryc.supabase.co";
}
