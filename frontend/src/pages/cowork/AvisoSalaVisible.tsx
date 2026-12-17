import { Eye } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { EN_IPHONE } from "@/lib/enIphone";

// App de iPhone (16/12/2026): mientras la persona está en una sala de Cowork se ve SIEMPRE
// que la administración puede verla y oírla, porque desde el computador se puede mirar una
// sala sin salir en la lista. Apple pide decirlo (guías 2.5.14 y 2.5.19). No quitar.
export function AvisoSalaVisible() {
  const { t } = useLanguage();
  if (!EN_IPHONE) return null;
  return (
    <div role="status" data-testid="cowork-visible"
      className="flex shrink-0 items-center justify-center gap-1.5 bg-muted px-3 py-1.5 text-center text-xs text-muted-foreground">
      <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden />
      {t("iphone.coworkVisible")}
    </div>
  );
}
