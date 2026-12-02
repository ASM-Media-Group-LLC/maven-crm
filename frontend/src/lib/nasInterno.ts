// EL NAS ES SOLO DE LA CASA (Alvaro, 01/12/2026: «nunca vamos a ofrecer el NAS a nadie»).
// El NAS es el almacenamiento físico de la oficina de la agencia (Kash). Ninguna empresa
// cliente lo ve ni lo contrata: ni su página, ni su aviso de caído, ni su línea en el
// Centro, en Salud o en Costos. Las empresas cliente viven en el EDIFICIO
// (lib/puerta.ts), así que la regla es simple: el NAS se muestra solo en Kash.
// Guarda: test/nas/nasSoloInterno.test.ts.
import { DESTINO_SUPABASE } from "@/lib/conexionSupabase";

/** ¿Esta pestaña puede mostrar algo del NAS? Solo la de la agencia (Kash). */
export function nasVisible(destino: string = DESTINO_SUPABASE): boolean {
  return destino === "kash";
}
