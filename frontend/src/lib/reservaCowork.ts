import { repetirConRelojFirme } from "@/lib/relojesFirmes";

// El permiso para entrar lo sigue dando cowork-session. La reserva solo decide
// cuál de las ventanas de la MISMA persona debe usar su identidad en LiveKit.
export type AccionDeSala = "reservar" | "trasladar" | "renovar" | "soltar";
type Solicitud = { p_sala: string; p_intento: string; p_accion: AccionDeSala; p_equipo: string };
type Cliente = { rpc: (nombre: "cowork_uso_sala", args: Solicitud) => {
  abortSignal: (signal: AbortSignal) => PromiseLike<{ data: unknown; error: unknown }>;
} };

export type ReservaCowork = { sala: string; id: string; pausar: () => void; soltar: () => void };

export async function reservarCowork(
  cliente: Cliente, sala: string, equipo: string, trasladar: boolean, anterior?: string,
): Promise<ReservaCowork | null> {
  const id = anterior ?? crypto.randomUUID();
  async function pedir(accion: AccionDeSala) {
    const limite = new AbortController();
    const reloj = setTimeout(() => limite.abort(), 6000);
    try {
      const { data, error } = await cliente.rpc("cowork_uso_sala", {
        p_sala: sala, p_intento: id, p_accion: accion, p_equipo: equipo,
      }).abortSignal(limite.signal);
      if (error || typeof data !== "boolean") throw new Error("Failed to fetch Cowork room status");
      return data;
    } finally {
      clearTimeout(reloj);
    }
  }
  // Ante un fallo de red no intentamos conectarnos a ciegas. La vista reintenta
  // la consulta normal. Solo el clic puede pedir un traslado.
  if (!(await pedir(trasladar ? "trasladar" : "reservar"))) return null;
  let cerrada = false;
  const renovar = () => {
    if (cerrada) return;
    void pedir("renovar").then((sigue) => {
      if (!sigue) parar();
    }).catch(() => { /* La llamada sigue. Se reintenta al próximo pulso. */ });
  };
  const parar = repetirConRelojFirme(renovar, 25_000);
  return {
    sala, id, pausar: parar,
    soltar() {
      if (cerrada) return;
      cerrada = true;
      parar();
      void pedir("soltar").catch(() => { /* Si se cerró la app, caduca en el servidor. */ });
    },
  };
}
