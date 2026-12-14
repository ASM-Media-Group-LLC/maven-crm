import { useLanguage } from "@/hooks/useLanguage";
import type { Pestana } from "@/lib/correo/pestanas";

/** El nombre visible de una pestaña. */
export function useNombreDePestana() {
  const { t } = useLanguage();
  return (p: Pick<Pestana, "tipo" | "nombre" | "carpeta">): string =>
    p.tipo === "principal" ? t("mail.tabs.principal")
      : p.tipo === "maven" ? t("mail.tabs.maven")
      : p.tipo === "carpeta" ? t(p.carpeta === "Newsletter" ? "mail.folder.newsletters" : "mail.folder.notifications")
      : p.nombre ?? "";
}

/** LAS PESTAÑAS DE RECIBIDOS, como las de Gmail: la misma píldora de Argos y
 *  Shift, con el contador de no leídos de cada una. En el teléfono se desliza
 *  de lado sin mover la página. */
export default function PestanasDeRecibidos({ pestanas, activa, onCambiar }: {
  pestanas: Pestana[];
  activa: string;
  onCambiar: (p: Pestana) => void;
}) {
  const { t } = useLanguage();
  const nombre = useNombreDePestana();
  return (
    <div data-testid="pestanas-de-recibidos" className="overflow-x-auto px-3 pb-1 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div role="tablist" aria-label={t("mail.tabs.aria")} className="inline-flex h-9 items-center gap-0.5 rounded-full bg-foreground/[0.07] p-0.5 dark:bg-black/30">
        {pestanas.map((p) => {
          const elegida = p.clave === activa;
          return (
            <button
              key={p.clave}
              type="button"
              role="tab"
              aria-selected={elegida}
              onClick={() => onCambiar(p)}
              className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-medium transition sm:text-sm ${elegida ? "bg-foreground/90 text-background shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
            >
              {nombre(p)}
              {p.noLeidos > 0 && (
                <span className={`rounded-full px-1.5 text-[10px] tabular-nums ${elegida ? "bg-background/20" : "bg-foreground/10"}`}>
                  {p.noLeidos > 99 ? "99+" : p.noLeidos}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
