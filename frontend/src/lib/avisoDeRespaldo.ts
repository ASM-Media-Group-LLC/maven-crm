// Aviso de respaldo para las mutaciones que fallan sin que nadie lo diga
// (28/11/2026). Muchas `useMutation` no traen `onError`: si fallaban, la persona
// tocaba el botón y no pasaba nada. El `MutationCache` de App.tsx llama esto en
// cada fallo; aquí se decide si hace falta un aviso:
//
//  - Si la mutación trae su propio `onError`, o `meta: { sinAvisoGlobal: true }`,
//    no se hace nada (ella ya avisa).
//  - Si no, se espera un momento: quien usa `mutateAsync` en un try/catch o pasa
//    `onError` a `mutate(…)` muestra su aviso enseguida. Si en ese momento salió
//    algún aviso nuevo, no se repite; si no salió ninguno, se avisa con el
//    mensaje amigable.
import { toast as sonner } from "sonner";
import { avisosCreados } from "@/hooks/use-toast";
import { mensajeAmigable } from "@/lib/mensajeAmigable";

export const ESPERA_AVISO_RESPALDO_MS = 120;

type MutacionVista = { options: { onError?: unknown }; meta?: Record<string, unknown> };

/** Cuenta de avisos creados en las dos bibliotecas (sonner y el toast de shadcn). */
export function cuentaDeAvisos(): number {
  return sonner.getHistory().length + avisosCreados();
}

export function avisarSiNadieAviso(error: unknown, mutacion: MutacionVista): void {
  if (mutacion.options.onError || mutacion.meta?.sinAvisoGlobal) return;
  const antes = cuentaDeAvisos();
  setTimeout(() => {
    if (cuentaDeAvisos() !== antes) return;
    sonner.error(mensajeAmigable(error));
  }, ESPERA_AVISO_RESPALDO_MS);
}
