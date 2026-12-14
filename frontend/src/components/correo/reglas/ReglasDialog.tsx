import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { BarraCargando } from "@/components/ui/BarraCargando";
import { useLanguage } from "@/hooks/useLanguage";
import { arbolDeEtiquetas, useEtiquetas } from "@/hooks/useEtiquetasCorreo";
import { useGuardarRegla, useReglasCorreo, type ReglaDeCorreo } from "@/hooks/useReglasCorreo";
import { AVISOS_MAVEN, PRINCIPAL } from "@/lib/correo/pestanas";
import ReglaDialog from "@/components/correo/reglas/ReglaDialog";

/** «Reglas y pestañas»: el interruptor de las pestañas de Recibidos y la lista
 *  de reglas de la persona, cada una dicha en una frase («Si viene de X → va a
 *  la pestaña Y»), con editar y borrar. Como «Filtros» en los ajustes de Gmail. */
export default function ReglasDialog({ pestanasPrendidas, onPestanas, pestanasPropias, onCerrar }: {
  pestanasPrendidas: boolean;
  onPestanas: (v: boolean) => void;
  pestanasPropias: string[];
  onCerrar: () => void;
}) {
  const { t } = useLanguage();
  const reglas = useReglasCorreo();
  const etiquetas = useEtiquetas();
  const rutas = useMemo(
    () => new Map(arbolDeEtiquetas(etiquetas.data ?? []).map((n) => [n.etiqueta.id, n.ruta])),
    [etiquetas.data],
  );
  const { borrar } = useGuardarRegla();
  const [editando, setEditando] = useState<ReglaDeCorreo | "nueva" | null>(null);

  const cuando = (r: ReglaDeCorreo) => [
    r.de && t("mail.rules.sum.from", { v: r.de }),
    r.asunto && t("mail.rules.sum.subject", { v: r.asunto }),
    r.contiene && t("mail.rules.sum.words", { v: r.contiene }),
  ].filter(Boolean).join(" · ");
  const entonces = (r: ReglaDeCorreo) => [
    r.categoria && t("mail.rules.sum.tab", {
      v: r.categoria === PRINCIPAL ? t("mail.tabs.principal") : r.categoria === AVISOS_MAVEN ? t("mail.tabs.maven") : r.categoria,
    }),
    r.labelId && rutas.get(r.labelId) && t("mail.rules.sum.label", { v: rutas.get(r.labelId)! }),
  ].filter(Boolean).join(" · ");

  const alBorrar = async (r: ReglaDeCorreo) => {
    try {
      await borrar.mutateAsync(r.id);
      toast.success(t("mail.rules.deleted"));
    } catch {
      toast.error(t("mail.rules.saveError"));
    }
  };

  return (
    <>
      <Dialog open onOpenChange={(v) => { if (!v) onCerrar(); }}>
        <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto" data-testid="reglas-dialog">
          <DialogHeader>
            <DialogTitle>{t("mail.rules.title")}</DialogTitle>
            <DialogDescription>{t("mail.rules.sub")}</DialogDescription>
          </DialogHeader>

          <label className="flex items-start justify-between gap-4 border-b border-border/60 pb-4">
            <span className="min-w-0">
              <span className="block text-sm text-foreground">{t("mail.tabs.toggle")}</span>
              <span className="block text-xs text-muted-foreground">{t("mail.tabs.toggleSub")}</span>
            </span>
            <Switch checked={pestanasPrendidas} onCheckedChange={onPestanas} aria-label={t("mail.tabs.toggle")} />
          </label>

          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-foreground">{t("mail.rules.mine")}</p>
            <Button onClick={() => setEditando("nueva")} className="h-8 gap-1.5 rounded-full px-4 text-xs">
              <Plus className="h-3.5 w-3.5" />
              {t("mail.rules.new")}
            </Button>
          </div>

          {reglas.isLoading ? (
            <BarraCargando className="py-6" />
          ) : (reglas.data ?? []).length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">{t("mail.rules.empty")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border/60">
              {(reglas.data ?? []).map((r) => (
                <li key={r.id} className="flex items-center gap-2 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-foreground">{cuando(r)}</p>
                    <p className="truncate text-xs text-muted-foreground">{entonces(r)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditando(r)}
                    aria-label={t("common.edit")}
                    title={t("common.edit")}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void alBorrar(r)}
                    disabled={borrar.isPending}
                    aria-label={t("common.delete")}
                    title={t("common.delete")}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-destructive disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
      {editando && (
        <ReglaDialog
          regla={editando === "nueva" ? undefined : editando}
          pestanasPropias={pestanasPropias}
          onCerrar={() => setEditando(null)}
        />
      )}
    </>
  );
}
