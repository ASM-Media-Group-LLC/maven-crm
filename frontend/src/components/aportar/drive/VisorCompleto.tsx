import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Download, Info, Loader2, Star, X } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { tamano } from "@/lib/drive/formato";
import { esImagen, esVideo, type HijoDeCarpeta, invocarAporte, type Tanda } from "@/lib/aportar/api";
import { EstadoDeTanda } from "@/components/aportar/drive/TandasDeLaCarpeta";
import { cn } from "@/lib/utils";

// EL VISOR A PANTALLA COMPLETA del link de la creadora (30/11/2026: «lo
// importante es que puedan ver y correr lo que ya subieron»). Flechas, teclado
// y deslizar en el teléfono; los videos con la copia liviana 720p que hace la
// mini (arranca al instante); «Ver original» da el archivo entero; detalles con
// la nota de su tanda y el estado.

export function VisorCompleto({ token, items, indice, onIndice, onCerrar, tandas, onBajar, onFavorito }: {
  token: string;
  items: HijoDeCarpeta[];
  indice: number;
  onIndice: (i: number) => void;
  onCerrar: () => void;
  tandas: Tanda[];
  onBajar: (h: HijoDeCarpeta) => void;
  onFavorito?: (h: HijoDeCarpeta) => void;
}) {
  const { t, language } = useLanguage();
  const h = items[indice];
  const [original, setOriginal] = useState(false);
  const [detalles, setDetalles] = useState(false);
  const inicioToque = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => { setOriginal(false); }, [h?.id]);

  const video = !!h && esVideo(h);
  const imagen = !!h && esImagen(h);
  const url = useQuery<string>({
    queryKey: ["aportar-ver", token, h?.id, video && !original ? "vista" : "abrir"],
    enabled: !!h && h.estado === "listo" && (video || imagen),
    staleTime: 30 * 60_000,
    queryFn: async () => {
      if (video && !original) {
        // La copia liviana; si todavía no se puede (la mini sin actualizar), el original.
        try { return (await invocarAporte<{ url: string }>(token, "vista", { id: h!.id })).url; } catch { /* sigue con el original */ }
      }
      return (await invocarAporte<{ url: string }>(token, "abrir", { id: h!.id })).url;
    },
  });

  const ir = useCallback((d: number) => {
    const n = indice + d;
    if (n >= 0 && n < items.length) onIndice(n);
  }, [indice, items.length, onIndice]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCerrar();
      if (e.key === "ArrowRight") ir(1);
      if (e.key === "ArrowLeft") ir(-1);
    };
    window.addEventListener("keydown", tecla);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", tecla); document.body.style.overflow = antes; };
  }, [ir, onCerrar]);

  if (!h) return null;
  const tanda = h.tanda_id ? tandas.find((x) => x.id === h.tanda_id) : undefined;
  const cuando = new Date(h.created_at).toLocaleString(language === "es" ? "es-CO" : "en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" });

  return (
    <div role="dialog" aria-modal="true" aria-label={h.nombre} className="fixed inset-0 z-[200] flex flex-col bg-black text-white"
      onTouchStart={(e) => { inicioToque.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
      onTouchEnd={(e) => {
        const i = inicioToque.current; inicioToque.current = null;
        if (!i) return;
        const dx = e.changedTouches[0].clientX - i.x;
        const dy = e.changedTouches[0].clientY - i.y;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) ir(dx < 0 ? 1 : -1);
        else if (dy > 110 && Math.abs(dy) > Math.abs(dx) * 1.5) onCerrar();
      }}>
      <header className="flex items-center gap-2 px-2 py-2 sm:px-4" style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}>
        <button type="button" onClick={onCerrar} aria-label={t("drive.link.cerrar")} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10"><X className="h-5 w-5" /></button>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{h.nombre}</span>
          <span className="block text-[11px] text-white/60">{indice + 1} / {items.length}</span>
        </span>
        {video && (
          <button type="button" onClick={() => setOriginal((x) => !x)}
            className="hidden h-9 rounded-full border border-white/25 px-3 text-xs font-medium hover:bg-white/10 sm:block">
            {t(original ? "drive.link.verLiviana" : "drive.link.verOriginal")}
          </button>
        )}
        {onFavorito && (
          <button type="button" onClick={() => onFavorito(h)} aria-label={t(h.favorito ? "drive.link.quitarFavorito" : "drive.link.favorito")}
            className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10">
            <Star className={cn("h-5 w-5", h.favorito && "fill-warning text-warning")} />
          </button>
        )}
        <button type="button" onClick={() => onBajar(h)} aria-label={t("drive.link.bajar")} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10"><Download className="h-5 w-5" /></button>
        <button type="button" onClick={() => setDetalles((x) => !x)} aria-label={t("drive.link.detalles")} aria-pressed={detalles}
          className={cn("flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10", detalles && "bg-white/15")}><Info className="h-5 w-5" /></button>
      </header>

      <div className="relative flex min-h-0 flex-1">
        <div className="relative flex min-w-0 flex-1 items-center justify-center">
          {h.estado !== "listo" ? (
            <p className="text-sm text-white/70">{t("drive.link.procesandoLargo")}</p>
          ) : url.isLoading ? (
            <Loader2 className="h-8 w-8 animate-spin text-white/70" />
          ) : url.isError || !url.data ? (
            <p className="px-6 text-center text-sm text-white/70">{t("drive.link.noSeAbre")}</p>
          ) : video ? (
            <video key={`${h.id}-${original}`} src={url.data} controls autoPlay playsInline preload="metadata" className="max-h-full max-w-full"
              onError={() => { if (!original) setOriginal(true); }} />
          ) : imagen ? (
            <img src={url.data} alt={h.nombre} className="max-h-full max-w-full object-contain" />
          ) : (
            <div className="flex flex-col items-center gap-3 text-center">
              <p className="text-sm text-white/70">{t("drive.link.sinVista")}</p>
              <button type="button" onClick={() => onBajar(h)} className="h-10 rounded-full bg-white px-5 text-sm font-semibold text-black">{t("drive.link.bajar")}</button>
            </div>
          )}
          {indice > 0 && (
            <button type="button" onClick={() => ir(-1)} aria-label={t("drive.link.anterior")}
              className="absolute left-2 top-1/2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 sm:flex"><ChevronLeft className="h-6 w-6" /></button>
          )}
          {indice < items.length - 1 && (
            <button type="button" onClick={() => ir(1)} aria-label={t("drive.link.siguiente")}
              className="absolute right-2 top-1/2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 sm:flex"><ChevronRight className="h-6 w-6" /></button>
          )}
        </div>

        {detalles && (
          <aside className="absolute inset-x-0 bottom-0 max-h-[60%] overflow-y-auto rounded-t-card bg-black/90 p-5 text-sm backdrop-blur sm:static sm:max-h-none sm:w-80 sm:rounded-none sm:border-l sm:border-white/10">
            <h2 className="mb-3 text-base font-semibold">{t("drive.link.detalles")}</h2>
            <dl className="flex flex-col gap-2.5">
              <div><dt className="text-xs text-white/50">{t("drive.link.tamano")}</dt><dd>{h.size != null ? tamano(h.size) : "—"}</dd></div>
              <div><dt className="text-xs text-white/50">{t("drive.link.subido")}</dt><dd>{cuando}</dd></div>
              {tanda && (
                <>
                  <div><dt className="text-xs text-white/50">{t("drive.link.estado")}</dt><dd className="mt-1"><EstadoDeTanda estado={tanda.estado} oscuro /></dd></div>
                  {tanda.nota && <div><dt className="text-xs text-white/50">{t("drive.link.instrucciones")}</dt><dd className="whitespace-pre-wrap">{tanda.nota}</dd></div>}
                </>
              )}
              {video && (
                <div className="sm:hidden">
                  <button type="button" onClick={() => setOriginal((x) => !x)} className="mt-1 h-9 rounded-full border border-white/25 px-3 text-xs font-medium">
                    {t(original ? "drive.link.verLiviana" : "drive.link.verOriginal")}
                  </button>
                </div>
              )}
            </dl>
          </aside>
        )}
      </div>
    </div>
  );
}
