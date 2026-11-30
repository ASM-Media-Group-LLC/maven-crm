import { useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, ChevronUp, Loader2, NotebookPen, Smartphone, X } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import type { Item } from "@/components/aportar/useSubidasDelLink";
import { cn } from "@/lib/utils";

// EL PANEL DE SUBIDAS, abajo a la derecha como Google Drive (30/11/2026): cada
// archivo con su barra, «Reintentar» si falló, y arriba el cuadro de
// instrucciones para el equipo de la tanda que se está subiendo (se manda solo).

export function PanelDeSubidas({ items, enCurso, detalleDe, onReintentar, onCerrar, nota, onNota, onGuardarNota, notaGuardada }: {
  items: Item[];
  enCurso: boolean;
  detalleDe: (it: Item) => string;
  onReintentar: (it: Item) => void;
  onCerrar: () => void;
  /** La nota de la tanda actual (null = no hay tanda abierta). */
  nota: string | null;
  onNota: (texto: string) => void;
  onGuardarNota: () => void;
  notaGuardada: boolean;
}) {
  const { t } = useLanguage();
  const [plegado, setPlegado] = useState(false);
  if (!items.length) return null;
  const listos = items.filter((i) => i.estado === "ok").length;
  const fallos = items.filter((i) => i.estado === "fallo").length;
  const titulo = enCurso ? t("drive.link.subiendo", { n: items.length - listos - fallos }) : fallos ? t("drive.link.conFallos", { n: fallos }) : t("drive.link.subidos", { n: listos });

  return (
    <section aria-label={t("drive.link.panelSubidas")}
      className="tarjeta-ficha fixed inset-x-2 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[120] flex max-h-[70vh] flex-col overflow-hidden bg-card shadow-2xl sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[380px]">
      <header className="flex items-center gap-2 border-b border-border/60 px-4 py-3">
        {enCurso ? <Loader2 className="h-4 w-4 animate-spin text-primary" /> : fallos ? <AlertCircle className="h-4 w-4 text-destructive" /> : <CheckCircle2 className="h-4 w-4 text-success" />}
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{titulo}</span>
        <button type="button" onClick={() => setPlegado((x) => !x)} aria-label={t(plegado ? "drive.link.desplegar" : "drive.link.plegar")}
          className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-foreground/10">{plegado ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</button>
        {!enCurso && (
          <button type="button" onClick={onCerrar} aria-label={t("drive.link.cerrar")} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-foreground/10"><X className="h-4 w-4" /></button>
        )}
      </header>
      {!plegado && (
        <div className="flex min-h-0 flex-col overflow-y-auto">
          {nota !== null && (
            <div className="flex flex-col gap-2 border-b border-border/60 bg-primary/[0.05] px-4 py-3">
              <label htmlFor="nota-tanda" className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <NotebookPen className="h-3.5 w-3.5 text-primary" />{t("drive.link.instruccionesTitulo")}
              </label>
              <textarea id="nota-tanda" value={nota} onChange={(e) => onNota(e.target.value)} rows={3} maxLength={4000}
                placeholder={t("drive.link.notaEjemplo")}
                className="w-full rounded-panel border border-border/60 bg-background/70 px-3 py-2 text-sm outline-none ring-primary/40 focus:ring-2" />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-muted-foreground">{notaGuardada ? t("drive.link.notaGuardada") : t("drive.link.notaAyuda")}</span>
                <button type="button" onClick={onGuardarNota} disabled={!nota.trim() || notaGuardada}
                  className="h-8 shrink-0 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-40">{t("drive.link.guardar")}</button>
              </div>
            </div>
          )}
          {enCurso && (
            <p className="flex items-center gap-2 border-b border-border/60 bg-warning/10 px-4 py-2 text-xs font-medium text-foreground">
              <Smartphone className="h-4 w-4 shrink-0 text-warning" />{t("drive.aportar.noBloquees")}
            </p>
          )}
          <ul className="divide-y divide-border/50">
            {items.map((it) => (
              <li key={it.id} className="flex flex-col gap-1 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm">{it.file.name}</span>
                  {it.estado === "ok" && <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />}
                  {it.estado === "pendiente" && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground/60" />}
                  {(it.estado === "subiendo" || it.estado === "pausado") && (
                    <span className={cn("shrink-0 text-xs font-medium tabular-nums", it.estado === "pausado" ? "text-warning" : "text-primary")}>{it.pct}%</span>
                  )}
                  {it.estado === "fallo" && (
                    <button type="button" onClick={() => onReintentar(it)} className="shrink-0 text-xs font-semibold text-destructive hover:underline">{t("drive.link.reintentar")}</button>
                  )}
                </div>
                {(it.estado === "subiendo" || it.estado === "pausado") && (
                  <>
                    <div className="h-1.5 overflow-hidden rounded-full bg-border/60">
                      <div className={cn("h-full rounded-full transition-all", it.estado === "pausado" ? "bg-warning" : "bg-primary")} style={{ width: `${Math.max(4, it.pct)}%` }} />
                    </div>
                    <span className={cn("text-[11px]", it.estado === "pausado" ? "text-warning" : "text-muted-foreground")}>{detalleDe(it)}</span>
                  </>
                )}
                {it.estado === "fallo" && it.razonFallo && <span className="text-[11px] text-destructive/90">{it.razonFallo}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
