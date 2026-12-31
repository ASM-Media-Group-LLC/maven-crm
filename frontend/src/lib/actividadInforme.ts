import { addDays, format, startOfWeek } from "date-fns";
import { fechaDeDia } from "./casosArgos";

export interface ImagenInforme { ruta: string | null; nas: boolean }
export interface SenalInforme extends ImagenInforme { hora: string; motivo: string | null }
export interface MuestraDia extends ImagenInforme {
  persona: string;
  nombre: string;
  dia: string;
  capturas: number;
  revisadas: number;
  ia: number;
  ultima: string;
  actividad: string | null;
  revision: string | null;
  senales: SenalInforme[];
}

export function diaInforme(valor: string | null, hoy: string) {
  return valor && /^\d{4}-\d{2}-\d{2}$/.test(valor) && valor <= hoy &&
    format(fechaDeDia(valor), "yyyy-MM-dd") === valor ? valor : hoy;
}

export function intervaloInforme(dia: string, semana: boolean, hoy: string) {
  const fecha = fechaDeDia(dia);
  const inicio = semana ? startOfWeek(fecha, { weekStartsOn: 1 }) : fecha;
  const iso = (n: number) => format(addDays(inicio, n), "yyyy-MM-dd");
  const fin = iso(semana ? 6 : 0);
  return { desde: iso(0), hasta: fin > hoy ? hoy : fin, previo: iso(semana ? -7 : -1),
    siguiente: iso(semana ? 7 : 1), dias: Array.from({ length: 7 }, (_, i) => iso(i)) };
}

// Cada persona cuenta una sola vez. La última captura puede ser posterior
// a la última revisión. No se le atribuye la actividad de otra hora.
export function agruparInforme(filas: MuestraDia[]) {
  const mapa = new Map<string, MuestraDia>();
  for (const fila of filas) {
    const anterior = mapa.get(fila.persona);
    if (!anterior) {
      mapa.set(fila.persona, { ...fila, senales: [...fila.senales] });
      continue;
    }
    const lectura = (fila.revision ?? "") > (anterior.revision ?? "") ? fila : anterior;
    mapa.set(fila.persona, {
      ...(fila.ultima > anterior.ultima ? fila : anterior),
      revision: lectura.revision, actividad: lectura.actividad,
      capturas: anterior.capturas + fila.capturas,
      revisadas: anterior.revisadas + fila.revisadas, ia: anterior.ia + fila.ia,
      senales: [...anterior.senales, ...fila.senales],
    });
  }
  const equipo = [...mapa.values()].sort((a, b) => b.ultima.localeCompare(a.ultima));
  for (const persona of equipo) persona.senales.sort((a, b) => b.hora.localeCompare(a.hora));
  return equipo;
}

export const textoInforme = (valor: string) => valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
