// Piezas de la web que no existen en la app de iPhone.
export default function Nada(_p: Record<string, unknown>) { return null; }
export const IndicadorMonitorActivo = Nada;
export const PendientesEnCampana = Nada;
const VACIO = { visibles: [] as never[], despues: (_c: string) => {} };
export function usePendientesDeGestion() { return VACIO; }
export const AvisoCasoArgos = Nada;
export function esAvisoDeCaso(_n: unknown): boolean { return false; }
