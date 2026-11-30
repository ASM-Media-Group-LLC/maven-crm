import { AlertCircle, CheckCircle2, FileUp, Loader2, Smartphone } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { useSubidasDelLink } from "@/components/aportar/useSubidasDelLink";

// SUBIR por link (Alvaro, 04/11; separado de PaginaAportar el 10/11). El motor
// vive en useSubidasDelLink (30/11/2026); aquí, la caja de siempre que usan los
// links de solo subir (el fotógrafo, los de antes).

export function SubirAqui({ token, pedirNombre, alSubir }: {
  token: string;
  /** El link de invitado (el fotógrafo) pide el nombre; el de la creadora no. */
  pedirNombre: boolean;
  /** Cuando termina una tanda (para refrescar «Mis archivos»). */
  alSubir?: () => void;
}) {
  const { t } = useLanguage();
  const { quien, setQuien, items, agregar, reintentar: subirUno, subidos, enCurso, detalleDe, arrastrando, setArrastrando, inputRef } = useSubidasDelLink(token, { alSubir });

  return (
    <div className="flex flex-col gap-4">
      {pedirNombre && (
        <div>
          <label htmlFor="quien" className="mb-1.5 block text-xs font-medium text-muted-foreground">{t("drive.aportar.tuNombre")}</label>
          <input id="quien" value={quien} onChange={(e) => setQuien(e.target.value)} autoComplete="name"
            className="w-full rounded-control border border-border/60 bg-card/40 px-3 py-2.5 text-sm outline-none ring-primary/40 focus:ring-2" />
        </div>
      )}

      {/* Un <label> que ENVUELVE el input real: el toque es un gesto nativo, así
          el selector abre también dentro de Instagram/WhatsApp (un .click()
          simulado a un input oculto NO abre ahí). */}
      <label
        onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }}
        onDragLeave={() => setArrastrando(false)}
        onDrop={(e) => { e.preventDefault(); setArrastrando(false); agregar(e.dataTransfer.files); }}
        className={`flex cursor-pointer flex-col items-center gap-2 rounded-panel border border-dashed px-6 py-8 text-center transition ${arrastrando ? "border-primary bg-primary/10" : "border-border/70 bg-card/20 hover:border-primary/50 hover:bg-card/40"}`}
      >
        <FileUp className="h-7 w-7 text-primary" />
        <span className="text-sm font-semibold">{t("drive.aportar.elegir")}</span>
        <span className="text-xs text-muted-foreground">{t("drive.aportar.arrastra")}</span>
        <input ref={inputRef} type="file" multiple className="sr-only" onChange={(e) => { agregar(e.target.files); e.target.value = ""; }} />
      </label>

      {enCurso && (
        <div role="status" className="flex items-start gap-3 rounded-panel border border-warning/50 bg-warning/10 px-4 py-3">
          <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
          <p className="text-sm font-medium text-foreground">{t("drive.aportar.noBloquees")}</p>
        </div>
      )}

      {items.length > 0 && (
        <div className="flex flex-col gap-2">
          {items.map((it) => (
            <div key={it.id} className="flex flex-col gap-1.5 rounded-control border border-border/40 bg-card/30 px-3 py-2">
              <div className="flex items-center gap-3">
                <span className="min-w-0 flex-1 truncate text-sm">{it.file.name}</span>
                {(it.estado === "subiendo" || it.estado === "pausado") && <span className={`flex shrink-0 items-center gap-1 text-[11px] font-medium ${it.estado === "pausado" ? "text-warning" : "text-primary"}`}>{it.pct > 0 ? `${it.pct}%` : <Loader2 className="h-3.5 w-3.5 animate-spin" />}</span>}
                {it.estado === "pendiente" && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground/60" />}
                {it.estado === "ok" && <span className="flex shrink-0 items-center gap-1 text-[11px] text-success"><CheckCircle2 className="h-3.5 w-3.5" />{t("drive.aportar.ok")}</span>}
                {it.estado === "fallo" && (
                  <button type="button" onClick={() => void subirUno(it)} className="flex shrink-0 items-center gap-1 text-[11px] text-destructive hover:underline">
                    <AlertCircle className="h-3.5 w-3.5" />{t("drive.aportar.fallo")}
                  </button>
                )}
              </div>
              {it.estado === "fallo" && it.razonFallo && <p className="text-[10px] text-destructive/80">{it.razonFallo}</p>}
              {(it.estado === "subiendo" || it.estado === "pausado") && (
                <>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-border/50">
                    <div className={`h-full rounded-full transition-all duration-200 ${it.estado === "pausado" ? "bg-warning" : "bg-primary"}`} style={{ width: `${Math.max(4, it.pct)}%` }} />
                  </div>
                  <p className={`text-[11px] ${it.estado === "pausado" ? "text-warning" : "text-muted-foreground"}`}>{detalleDe(it)}</p>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Éxito ENORME y persistente (Alvaro, 06/11): que no quede duda de que llegó. */}
      {subidos > 0 && !enCurso && (
        <div role="status" className="rounded-panel border-2 border-success bg-success/15 px-5 py-6 text-center">
          <div className="mb-3 flex justify-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-success text-success-foreground">
              <CheckCircle2 className="h-9 w-9" />
            </span>
          </div>
          <h2 className="font-display text-2xl font-bold text-success">{t("drive.aportar.exitoTitulo")}</h2>
          <p className="mt-1 text-base text-success/90">{t("drive.aportar.exitoDetalle", { n: subidos })}</p>
          <p className="mt-3 text-[11px] text-muted-foreground">{t("drive.aportar.exitoPie")}</p>
        </div>
      )}
    </div>
  );
}
