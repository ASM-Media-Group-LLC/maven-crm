// En el iPhone nadie mira la cámara: no hay detector de caras.
export type FaceState = "ok" | "no_face" | "too_small" | "too_dark" | "cam_off" | "unavailable";
export interface FaceWatch { state: FaceState; since: number }
const NADA: FaceWatch = { state: "unavailable", since: 0 };
export function useFaceWatch(_track: MediaStreamTrack | null, _activo: boolean): FaceWatch { return NADA; }
export function faceStateLabel(_estado: FaceState): string | null { return null; }
