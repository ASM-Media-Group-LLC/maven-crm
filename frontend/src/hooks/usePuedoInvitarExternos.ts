import { useRoleTier } from "@/hooks/useRoleTier";
import { useFuncionesPosicion } from "@/hooks/useFuncionesPosicion";
import { decisionPosicion, type FuncionesPosicion } from "@/lib/posiciones/permisos";

// ¿Puede invitar gente de afuera (link /unirse, admitir en la sala de espera)?
// Alvaro, 02/12/2026: lo decide la Posición (función N:meet.invitar_externos).
// Supervisores y arriba siguen pudiendo, como antes. La edge meet-room lo vuelve
// a revisar: esconder el botón no es la seguridad.
export const FUNCION_INVITAR_EXTERNOS = "N:meet.invitar_externos";

export function puedeInvitarExternos(supervisorOMas: boolean, funciones: FuncionesPosicion | undefined): boolean {
  return supervisorOMas || decisionPosicion(funciones, FUNCION_INVITAR_EXTERNOS) === true;
}

export function usePuedoInvitarExternos(): boolean {
  const { isSupervisorOrAbove } = useRoleTier();
  const { data } = useFuncionesPosicion();
  return puedeInvitarExternos(isSupervisorOrAbove, data);
}
