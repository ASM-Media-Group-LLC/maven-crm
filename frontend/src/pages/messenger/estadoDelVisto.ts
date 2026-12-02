// Una sola regla para los ✓ de WhatsApp, la usan la burbuja y la lista de chats
// (Alvaro, 01/12/2026: «✓ si no le ha llegado, ✓✓ si le llegó, ✓✓ azulito si
// ya lo abrió»). Antes la regla vivía dentro de ReadReceiptIndicator; al sumar
// los checks en la lista, dos copias habrían terminado diciendo cosas distintas
// sobre el mismo mensaje.
//
//   "enviado"   ✓        aún no le llegó (no tiene internet / la app cerrada)
//   "entregado" ✓✓ gris  le llegó
//   "leido"     ✓✓ azul  lo abrió — en grupos, solo cuando lo abrieron TODOS
//
// ⚠️ En grupos el "entregado" basta con que le llegue a ALGUIEN: exigir los 20
// era exigir que los 20 estuvieran conectados a la vez (de 49 mensajes de
// grupo medidos el 17/09, cero llegaban a ✓✓). Ver vistosEnGrupos.test.tsx.
export type EstadoDelVisto = "enviado" | "entregado" | "leido";

export function estadoDelVisto({ totalParticipants, deliveredCount, readCount }: {
  totalParticipants: number;
  /** Quiénes lo recibieron (leer implica recibir: incluye a los que leyeron). */
  deliveredCount: number;
  readCount: number;
}): EstadoDelVisto {
  const otros = Math.max(totalParticipants - 1, 1);
  if (readCount >= otros) return "leido";
  const esGrupo = otros > 1;
  const hayEntrega = esGrupo ? deliveredCount > 0 : deliveredCount >= otros;
  return hayEntrega ? "entregado" : "enviado";
}
