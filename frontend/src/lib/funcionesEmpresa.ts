// FUNCIONES OPCIONALES EN CASCADA (Alvaro, 08/12/2026: «así queda»):
// Dueño → Admin → RR. HH. Lo que un nivel de arriba no encendió, abajo no se ve.
// La base (funciones_opcionales) ya manda solo lo que a cada quien le toca ver.

export type NivelCascada = "dueno" | "admin" | "rrhh";
export type IdFuncion = "planilla" | "mi_pago";

export interface FuncionEmpresa {
  funcion: IdFuncion; claves: string[];
  /** El Dueño decidió que la empresa la usa. */
  dueno: boolean;
  /** Un Admin la puso en marcha (solo vale si el Dueño la tiene encendida). */
  admin: boolean;
  dueno_por: string | null; dueno_at: string | null; admin_por: string | null; admin_at: string | null;
  /** Posiciones que ya la tienen dada. */
  posiciones: string[];
}
export interface FuncionesEmpresa { nivel: NivelCascada | null; apagadas: string[]; funciones: FuncionEmpresa[] }
export interface CambioFuncion { id: string; funcion: IdFuncion; nivel: "dueno" | "admin"; si: boolean; created_at: string; por: string | null }

export type PasoCascada = "apagada" | "espera_admin" | "espera_rrhh" | "en_uso";

/** En qué escalón está una función. */
export function pasoDe(f: Pick<FuncionEmpresa, "dueno" | "admin" | "posiciones">): PasoCascada {
  if (!f.dueno) return "apagada";
  if (!f.admin) return "espera_admin";
  return f.posiciones.length ? "en_uso" : "espera_rrhh";
}

/** ¿Vale hoy esa casilla? Una casilla de una función que no está en marcha no vale. */
export const casillaVale = (clave: string, apagadas: readonly string[] | undefined) => !apagadas?.includes(clave);

/** Qué interruptor le toca a cada nivel. RR. HH. no enciende: da por Posición. */
export function puedeMover(nivel: NivelCascada | null, escalon: "dueno" | "admin", f: Pick<FuncionEmpresa, "dueno">): boolean {
  if (escalon === "dueno") return nivel === "dueno";
  return (nivel === "dueno" || nivel === "admin") && f.dueno;
}

/** Los números de arriba. */
export function resumen(fs: readonly FuncionEmpresa[]) {
  return {
    total: fs.length,
    encendidas: fs.filter((f) => f.dueno).length,
    enMarcha: fs.filter((f) => f.dueno && f.admin).length,
    enUso: fs.filter((f) => pasoDe(f) === "en_uso").length,
  };
}
