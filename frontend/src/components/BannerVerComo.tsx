import { Eye, LogOut } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { salirVerComo, verComoActual } from "@/lib/verComoPersona";

// El cartel de «Ver como esta persona» (Alvaro, 01/12/2026): fijo arriba, en ámbar,
// para que nunca se olvide que no eres tú y que nada se guarda.
export function BannerVerComo() {
  const { t } = useLanguage();
  const vc = verComoActual();
  if (!vc) return null;
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-[400] flex items-center justify-center gap-3 bg-amber-500 px-4 py-1.5 text-sm font-medium text-black shadow-md">
      <Eye className="h-4 w-4 shrink-0" aria-hidden />
      <span className="truncate">{t("plataforma.verComo.banner", { quien: vc.nombre })}</span>
      <button type="button" onClick={() => salirVerComo()}
        className="flex shrink-0 items-center gap-1.5 rounded-full bg-black/85 px-3 py-0.5 text-xs font-semibold text-amber-300 hover:bg-black">
        <LogOut className="h-3.5 w-3.5" aria-hidden />{t("plataforma.verComo.volver")}
      </button>
    </div>
  );
}
