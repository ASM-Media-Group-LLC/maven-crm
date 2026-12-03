import Logo from "@/components/Logo";
import { traducir } from "@/lib/i18n";

/** LA PANTALLA DE CARGA, UNA SOLA (Alvaro, 01/12/2026: «la primera vez que uno abre
 *  la app solo se queda dando vueltas, sintiendo que se trabó; mejor un loading
 *  bar»). La misma del arranque (index.html: logo + barra verde que corre): del
 *  primer instante a que Maven está lista solo se ve esta barra, nunca una rueda
 *  sola en una pantalla vacía. La usan la carga de páginas y las puertas de sesión
 *  y permisos. */
export default function PantallaDeCarga({ dentro = false }: { dentro?: boolean } = {}) {
  // «dentro» (02/12/2026, que una cosa no trabe a otra): mientras se revisa un permiso
  // de UNA página, solo corre la barra arriba del contenido; el menú y la barra de
  // arriba siguen a la vista y se pueden usar (antes la pantalla entera se tapaba).
  if (dentro) {
    return (
      <div role="status" aria-label={traducir("common.loading")} className="relative flex-1 min-h-0">
        <div className="absolute inset-x-0 top-0 z-10 h-0.5 overflow-hidden">
          <div className="h-full w-1/3 animate-[loading-bar_1.2s_ease-in-out_infinite] bg-primary" />
        </div>
      </div>
    );
  }
  return (
    <>
      <div className="fixed inset-x-0 top-0 z-[100] h-0.5 overflow-hidden">
        <div className="h-full w-1/3 animate-[loading-bar_1.2s_ease-in-out_infinite] bg-primary" />
      </div>
      <div
        role="status"
        aria-label={traducir("common.loading")}
        className="fixed inset-0 z-[99] flex flex-col items-center justify-center gap-9 bg-background opacity-0"
        style={{ animation: "delayed-fade-in 0.25s ease-out 0.18s forwards" }}
      >
        <Logo size="lg" />
        <div className="relative h-1 w-[220px] overflow-hidden rounded-full bg-foreground/10">
          <div className="h-full w-1/3 rounded-full bg-gradient-to-r from-accent to-primary animate-[loading-bar_1.2s_ease-in-out_infinite]" />
        </div>
      </div>
    </>
  );
}
