import { useLanguage } from "@/hooks/useLanguage";

/** LA BARRA FINA QUE CORRE (01/12/2026): lo que se muestra mientras un bloque carga,
 *  la misma de la pantalla de carga. Nunca una rueda sola. */
export function BarraCargando({ className = "" }: { className?: string }) {
  const { t } = useLanguage();
  return (
    <div role="status" aria-label={t("common.loading")} className={`relative h-0.5 w-full overflow-hidden rounded-full bg-foreground/[0.07] ${className}`}>
      <div className="h-full w-1/3 rounded-full bg-primary animate-[loading-bar_1.2s_ease-in-out_infinite] motion-reduce:animate-none" />
    </div>
  );
}

export default BarraCargando;
