import { Folder, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/hooks/useLanguage";
import type { Pestana } from "@/lib/correo/pestanas";
import { useNombreDePestana } from "@/components/correo/reglas/PestanasDeRecibidos";

/** «MIS CARPETAS», en la columna izquierda del correo (Alvaro, 09/12/2026:
 *  «en Google aquí mirarías el nombre de la carpeta»). Son las mismas secciones
 *  de las pestañas de Recibidos —Avisos de Maven y las que cada persona crea
 *  con sus reglas— puestas donde Gmail pone las carpetas, con su contador.
 *  El «+» abre «Nueva regla» para crear otra. */
export default function CarpetasPropias({ abierta, carpetas, activa, onAbrir, onNueva }: {
  /** La columna desplegada (con nombres) o plegada (solo íconos). */
  abierta: boolean;
  carpetas: Pestana[];
  /** La clave de la que se está mirando, o null. */
  activa: string | null;
  onAbrir: (p: Pestana) => void;
  onNueva: () => void;
}) {
  const { t } = useLanguage();
  const nombre = useNombreDePestana();
  return (
    <div data-testid="carpetas-propias">
      {abierta ? (
        <div className="flex items-center justify-between px-3 pb-1.5 pt-4 text-xs font-medium text-muted-foreground">
          {t("mail.myFolders")}
          <button
            type="button"
            onClick={onNueva}
            aria-label={t("mail.myFolders.new")}
            title={t("mail.myFolders.new")}
            className="inline-flex h-6 w-6 items-center justify-center rounded-full transition-colors hover:bg-muted hover:text-foreground"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <div className="mx-2 my-2 h-px bg-border/60" aria-hidden />
      )}
      {carpetas.map((p) => {
        const elegida = p.clave === activa;
        const etq = nombre(p);
        return (
          <button
            key={p.clave}
            type="button"
            onClick={() => onAbrir(p)}
            title={abierta ? undefined : etq}
            aria-label={etq}
            aria-current={elegida ? "page" : undefined}
            className={cn(
              "relative flex h-9 w-full items-center gap-2.5 rounded-full text-left text-sm transition-colors",
              abierta ? "px-3" : "justify-center px-0",
              elegida ? "bg-primary/12 font-medium text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Folder className="h-4 w-4 shrink-0" />
            {abierta && <span className="min-w-0 flex-1 truncate">{etq}</span>}
            {abierta && p.noLeidos > 0 && (
              <span className={cn(
                "ml-auto min-w-[1.25rem] rounded-full px-1.5 text-center text-[11px] font-semibold tabular-nums leading-5",
                elegida ? "bg-primary text-primary-foreground" : "bg-primary/15 text-primary",
              )}>
                {p.noLeidos > 99 ? "99+" : p.noLeidos}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
