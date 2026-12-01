// Tiempos como los dice una persona (Alvaro, 01/12/2026: «no 238 minutos»).
// Igual que frontend/src/lib/duracion.ts: «45 min», «3 h 58 min», «4 h», «1 d 2 h».
const DIA = 24 * 60;
export function enHoras(minutos: number): string {
  const m = Math.max(0, Math.round(Number(minutos) || 0));
  if (m < 60) return `${m} min`;
  if (m >= DIA) {
    const d = Math.floor(m / DIA);
    const h = Math.floor((m % DIA) / 60);
    return h ? `${d} d ${h} h` : `${d} d`;
  }
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}
