import { useFuncionesPosicion } from "@/hooks/useFuncionesPosicion";
import { decisionPosicion, type FuncionesPosicion } from "@/lib/posiciones/permisos";

// ¿Puede invitar gente de afuera (link /unirse, admitir en la sala de espera)?
// Alvaro, 02/12/2026: lo decide SOLO la Posición (función N:meet.invitar_externos)
// o el interruptor de la persona: llamar es un acceso, cerrado por defecto (ya
// no basta ser supervisor). La edge meet-room lo vuelve a revisar: esconder el
// botón no es la seguridad.
export const FUNCION_INVITAR_EXTERNOS = "N:meet.invitar_externos";

export function puedeInvitarExternos(funciones: FuncionesPosicion | undefined): boolean {
  return decisionPosicion(funciones, FUNCION_INVITAR_EXTERNOS) === true;
}

export function usePuedoInvitarExternos(): boolean {
  const { data } = useFuncionesPosicion();
  return puedeInvitarExternos(data);
}
