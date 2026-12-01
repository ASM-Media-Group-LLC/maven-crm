import { useEffect, useState } from "react";
import { Feather, X } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { alCambiarModoLiviano, apagarModoLiviano, livianoPorTrabas, modoLivianoActivo } from "@/lib/appLiviana";

// EL CHIP «MODO LIVIANO» de la llamada (Alvaro, 30/11/2026: «se pone lento y se
// traban computadoras que no son muy fuertes»). Dice que la llamada se aligeró
// (videos de los demás en calidad media, sin fondo ni efectos) y deja apagarlo.
export default function ChipModoLiviano({ compacto = false }: { compacto?: boolean }) {
  const { t } = useLanguage();
  const [activo, setActivo] = useState(modoLivianoActivo());
  useEffect(() => alCambiarModoLiviano(setActivo), []);
  if (!activo) return null;
  const ayuda = t(livianoPorTrabas() ? "shared.call.livianoTrabas" : "shared.call.livianoEquipo");
  return (
    <span className="flex items-center gap-1 rounded-full bg-warning/15 py-0.5 pl-2 pr-1 text-[11px] font-medium text-warning" title={ayuda} role="status">
      <Feather className="h-3 w-3" aria-hidden />
      {!compacto && t("shared.call.liviano")}
      <button type="button" onClick={apagarModoLiviano} aria-label={t("shared.call.livianoApagar")} title={t("shared.call.livianoApagar")}
        className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-warning/20">
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}
