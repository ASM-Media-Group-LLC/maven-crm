// En el iPhone no hay avisos de cámara ni de pantalla.
export const AVISAR_COORDINADOR_MS = 180_000;
export const AVISAR_SUPERVISOR_SIN_PANTALLA_MS = 300_000;
export function esProblemaDeEncuadre(_estado: string | null | undefined): boolean { return false; }
export function useFaceNudge(..._a: unknown[]): void {}
export function debeAvisarSinPantalla(..._a: unknown[]): boolean { return false; }
export function useScreenShareNudge(..._a: unknown[]): void {}
