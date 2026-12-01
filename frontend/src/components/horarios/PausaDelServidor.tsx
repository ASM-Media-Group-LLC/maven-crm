import { useEffect } from "react";
import { usePausaAbierta } from "@/hooks/usePausas";
import { marcarPausaServidor } from "@/lib/coworkPausa";

// La pausa según la BASE, para que los avisos de cámara y pantalla (useFaceNudge)
// callen también cuando la pausa se abrió desde el menú o desde otra pestaña
// (01/12/2026: «en el launch no los molestes»). Sin interfaz.
export function PausaDelServidor() {
  const q = usePausaAbierta(true);
  useEffect(() => { marcarPausaServidor(!!q.data); }, [q.data]);
  useEffect(() => () => marcarPausaServidor(false), []);
  return null;
}
