import { useSyncExternalStore } from "react";

// ¿SE LE PUEDE MIRAR AHORA? (Marcar entrada, 19/11/2026). La pone TurnoEnMenu con
// lo que dice la base (mi_turno: antes de la fecha de corte o con la entrada
// marcada). La leen las capturas, los llamados de Argos y el vigía de apps.
// Arranca en true: si la consulta falla, Maven sigue como hoy y el candado real
// lo tiene el servidor (en_turno en las políticas y en monitor-vision).

// Las reglas de avisos son más acotadas que la disponibilidad de Cowork.
// Un cambio de horario no debe modificar las marcas de nómina.
type Requisitos = DatosTurno & { marca_inicio?: string | null; puede_desde?: string | null; horario_confirmado: boolean; terminos_ok: boolean };
export type MotivoArgos = "turno" | "entrada" | "horario" | "verificando" | "llamada" | "anterior";
let motivo: MotivoArgos | null = null;
export function actualizarRequisitos(t: Requisitos | null, ahora: number) {
  motivo = !t ? "verificando"
    : !t.aplica ? "turno"
    : !t.horario_confirmado ? "horario"
    : !calcularEnTurno({ ...t, obligatorio: false }, ahora) ? "turno"
    : !t.abierta || !t.terminos_ok ? "entrada"
    : t.marca_inicio && t.puede_desde && !(Date.parse(t.marca_inicio) >= Date.parse(t.puede_desde))
      ? "anterior" : null;
}
export function motivoSinAvisos(): MotivoArgos | null {
  return motivo ?? (enTurno ? null : "turno");
}

let enTurno = true;
const oyentes = new Set<() => void>();

export function marcarEnTurno(v: boolean): void {
  if (v === enTurno) return;
  enTurno = v;
  for (const f of oyentes) f();
}

export function estaEnTurno(): boolean {
  return enTurno;
}

function suscribir(f: () => void) {
  oyentes.add(f);
  return () => { oyentes.delete(f); };
}

export function useEnTurno(): boolean {
  return useSyncExternalStore(suscribir, estaEnTurno, estaEnTurno);
}

// LA MISMA REGLA QUE EL SERVIDOR (en_turno, 19/11/2026: «nadie mira fuera del
// turno»). Quien no marca turno (dueño, admins, exentos) no se toca. Antes del
// corte cuenta solo DENTRO de su horario; desde el corte, con la entrada marcada.
export interface DatosTurno {
  aplica: boolean;
  obligatorio: boolean;
  abierta: boolean;
  turno_inicio: string | null;
  turno_fin: string | null;
}

export function calcularEnTurno(t: DatosTurno, ahora: number): boolean {
  if (!t.aplica) return true;
  if (t.obligatorio) return t.abierta;
  if (!t.turno_inicio || !t.turno_fin) return false;
  const ini = Date.parse(t.turno_inicio);
  const fin = Date.parse(t.turno_fin);
  return Number.isFinite(ini) && Number.isFinite(fin) && ahora >= ini && ahora < fin;
}
