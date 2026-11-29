// Copiar y decirlo solo si de verdad se copió (28/11/2026). Meet decía «Enlace
// copiado» aunque el portapapeles fallara (la promesa se tragaba el error). Si
// no se pudo, el aviso lo dice y trae el texto para copiarlo a mano.
import { toast } from "sonner";
import { copiarTexto } from "@/lib/copiarTexto";
import { traducir } from "@/lib/i18n";

/** Copia `texto`; avisa `exito` si quedó en el portapapeles y, si no, muestra el texto. */
export async function copiarConAviso(texto: string, exito: string): Promise<boolean> {
  const ok = await copiarTexto(texto);
  if (ok) toast.success(exito);
  else toast.error(traducir("common.copiarAMano"), { description: texto, duration: 20_000 });
  return ok;
}
