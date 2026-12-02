import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// REPORTAR Y BLOQUEAR (01/12/2026). Apple lo exige a toda app con chat (guía 1.2).
//  · Reportar: llega al dueño y a los admins de la empresa (Alvaro), con una copia del
//    mensaje. RPC reportar_en_chat (migración 20261201233000_reportar_y_bloquear).
//  · Bloquear: chat_bloqueos. La base frena los privados de la persona bloqueada, la
//    edge web-push no le hace sonar avisos ni llamadas, y aquí se le ocultan sus mensajes.
// Los diálogos se montan UNA vez (DialogosDeModeracion en AppShell): el menú de un
// mensaje se cierra al tocar la opción, así que la abre con un evento.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sinTipar = supabase as unknown as { from: (t: string) => any; rpc: (f: string, a: Record<string, unknown>) => any };

export type Motivo = "acoso" | "spam" | "inapropiado" | "suplantacion" | "otro";
export const MOTIVOS: Motivo[] = ["acoso", "spam", "inapropiado", "suplantacion", "otro"];

type PedidoReporte = { userId: string; nombre: string; messageId?: string | null };
type PedidoBloqueo = { userId: string; nombre: string };

const EVENTO_REPORTE = "maven:moderar:reportar";
const EVENTO_BLOQUEO = "maven:moderar:bloquear";

export function abrirReporte(p: PedidoReporte): void {
  window.dispatchEvent(new CustomEvent<PedidoReporte>(EVENTO_REPORTE, { detail: p }));
}
export function abrirBloqueo(p: PedidoBloqueo): void {
  window.dispatchEvent(new CustomEvent<PedidoBloqueo>(EVENTO_BLOQUEO, { detail: p }));
}

// A quiénes bloqueé: un solo pedido por sesión, compartido por todas las burbujas
// (useSyncExternalStore; sin React Query, para que la burbuja no dependa de él).
let cache: { userId: string; ids: Set<string> } | null = null;
let pidiendo: string | null = null;
const oyentes = new Set<() => void>();
const VACIO = new Set<string>();
const avisar = () => oyentes.forEach((f) => f());

async function cargarBloqueados(userId: string): Promise<void> {
  if (pidiendo === userId) return;
  pidiendo = userId;
  const { data, error } = await sinTipar.from("chat_bloqueos").select("bloqueado").eq("quien", userId);
  pidiendo = null;
  // Un fallo de la lectura NO oculta nada (no se inventa un bloqueo).
  if (error) return;
  cache = { userId, ids: new Set(((data ?? []) as { bloqueado: string }[]).map((r) => r.bloqueado)) };
  avisar();
}

/** Bloquear o desbloquear (lanza si falla). */
async function cambiarBloqueo(userId: string, otro: string, bloquear: boolean): Promise<void> {
  const r = bloquear
    ? await sinTipar.from("chat_bloqueos").insert({ quien: userId, bloqueado: otro })
    : await sinTipar.from("chat_bloqueos").delete().eq("quien", userId).eq("bloqueado", otro);
  if (r.error && r.error.code !== "23505") throw r.error;
  await cargarBloqueados(userId);
}

export function useBloqueados() {
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const [ocupado, setOcupado] = useState(false);
  const bloqueados = useSyncExternalStore(
    (f) => { oyentes.add(f); return () => { oyentes.delete(f); }; },
    () => (uid && cache?.userId === uid ? cache.ids : VACIO),
  );
  useEffect(() => {
    if (uid && cache?.userId !== uid) void cargarBloqueados(uid);
  }, [uid]);
  const cambiar = {
    isPending: ocupado,
    mutateAsync: async ({ userId, bloquear }: { userId: string; bloquear: boolean }) => {
      if (!uid) return;
      setOcupado(true);
      try { await cambiarBloqueo(uid, userId, bloquear); } finally { setOcupado(false); }
    },
    mutate: (v: { userId: string; bloquear: boolean }) => {
      void cambiar.mutateAsync(v).catch(() => { /* el aviso lo da quien llama con mutateAsync */ });
    },
  };
  return { bloqueados, cambiar };
}

/** Para releer después de reportar con «bloquear también». */
export function releerBloqueados(userId: string | undefined): void {
  if (userId) void cargarBloqueados(userId);
}

export function DialogosDeModeracion() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { cambiar } = useBloqueados();
  const [reporte, setReporte] = useState<PedidoReporte | null>(null);
  const [bloqueo, setBloqueo] = useState<PedidoBloqueo | null>(null);
  const [motivo, setMotivo] = useState<Motivo>("acoso");
  const [detalle, setDetalle] = useState("");
  const [tambienBloquear, setTambienBloquear] = useState(false);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    const alReportar = (e: Event) => {
      setMotivo("acoso");
      setDetalle("");
      setTambienBloquear(false);
      setReporte((e as CustomEvent<PedidoReporte>).detail);
    };
    const alBloquear = (e: Event) => setBloqueo((e as CustomEvent<PedidoBloqueo>).detail);
    window.addEventListener(EVENTO_REPORTE, alReportar);
    window.addEventListener(EVENTO_BLOQUEO, alBloquear);
    return () => {
      window.removeEventListener(EVENTO_REPORTE, alReportar);
      window.removeEventListener(EVENTO_BLOQUEO, alBloquear);
    };
  }, []);

  const enviarReporte = async () => {
    if (!reporte) return;
    setEnviando(true);
    const { error } = await sinTipar.rpc("reportar_en_chat", {
      _reportado: reporte.userId,
      _motivo: motivo,
      _message_id: reporte.messageId ?? null,
      _detalle: detalle.trim() || null,
      _bloquear: tambienBloquear,
    });
    setEnviando(false);
    if (error) {
      toast.error(t("messenger.moderar.errorReporte"));
      return;
    }
    if (tambienBloquear) releerBloqueados(user?.id);
    toast.success(t("messenger.moderar.enviado"));
    setReporte(null);
  };

  const confirmarBloqueo = async () => {
    if (!bloqueo) return;
    try {
      await cambiar.mutateAsync({ userId: bloqueo.userId, bloquear: true });
      toast.success(t("messenger.moderar.bloqueado"));
      setBloqueo(null);
    } catch {
      toast.error(t("messenger.moderar.errorBloqueo"));
    }
  };

  return (
    <>
      <Dialog open={!!reporte} onOpenChange={(o) => !o && setReporte(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {reporte?.messageId ? t("messenger.moderar.reportarMensaje") : t("messenger.moderar.reportarPersona", { name: reporte?.nombre ?? "" })}
            </DialogTitle>
            <DialogDescription>{t("messenger.moderar.explicaReporte")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium">{t("messenger.moderar.motivo")}</legend>
              {MOTIVOS.map((m) => (
                <label key={m} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 text-sm">
                  <input type="radio" name="motivo-reporte" value={m} checked={motivo === m} onChange={() => setMotivo(m)} className="accent-current" />
                  {t(`messenger.moderar.motivo.${m}` as TranslationKey)}
                </label>
              ))}
            </fieldset>
            <div className="space-y-2">
              <Label htmlFor="detalle-reporte">{t("messenger.moderar.detalle")}</Label>
              <Textarea id="detalle-reporte" value={detalle} maxLength={1000} onChange={(e) => setDetalle(e.target.value)} rows={3} />
            </div>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
              <Checkbox checked={tambienBloquear} onCheckedChange={(v) => setTambienBloquear(v === true)} />
              {t("messenger.moderar.tambienBloquear")}
            </label>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setReporte(null)}>{t("common.cancel")}</Button>
            <Button onClick={() => void enviarReporte()} disabled={enviando}>{t("messenger.moderar.enviar")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!bloqueo} onOpenChange={(o) => !o && setBloqueo(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("messenger.moderar.tituloBloqueo", { name: bloqueo?.nombre ?? "" })}</DialogTitle>
            <DialogDescription>{t("messenger.moderar.explicaBloqueo")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setBloqueo(null)}>{t("common.cancel")}</Button>
            <Button variant="destructive" onClick={() => void confirmarBloqueo()} disabled={cambiar.isPending}>
              {t("messenger.moderar.confirmarBloqueo")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
