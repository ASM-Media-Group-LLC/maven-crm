import { useState } from "react";
import { Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useExigenciasPorPuesto, useGuardarDebeCowork, useGuardarExigencias, useGuardarSoloNavegador, usePosicionesModoDeTrabajo, type PuestoExigencias } from "@/hooks/useExigencias";
import { minutosValidos, useGraciaEmpresa, useGuardarGracia } from "@/hooks/useGraciaEmpresa";
import { useLanguage } from "@/hooks/useLanguage";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { cn } from "@/lib/utils";
import type { IdCampo } from "@/lib/roles/guia";

// «POR POSICIÓN» DE LO QUE LA POSICIÓN LE PIDE A SU GENTE (03/12/2026): en la
// guía de Roles y accesos solo se ve el interruptor de ESA opción, Posición por
// Posición. Se guarda con lo mismo que Ajustes → Empresa (la base valida: nunca
// el puesto Admin, el del Dueño ni el propio).

const MOTIVO = { dueno: "settings.exig.motivo.dueno", admin: "settings.exig.motivo.admin", propio: "settings.exig.motivo.propio" } as const;

export function PorPosicionCampo({ campo, titulo }: { campo: IdCampo; titulo: string }) {
  const { t } = useLanguage();
  const q = useExigenciasPorPuesto();
  const modo = usePosicionesModoDeTrabajo();
  const gracia = useGraciaEmpresa();
  const exig = useGuardarExigencias();
  const nav = useGuardarSoloNavegador();
  const cowork = useGuardarDebeCowork();
  const [pide, setPide] = useState<{ p: PuestoExigencias; valor: boolean } | null>(null);

  if (q.isLoading || (campo === "gracia" && gracia.isLoading)) return <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (q.isError || !q.data) return <p className="px-1 text-xs text-destructive">{t("roles.fallo")}</p>;

  const puestos = q.data.puestos;
  const valorDe = (p: PuestoExigencias) =>
    campo === "pide_camara" ? p.pide_camara : campo === "pide_pantalla" ? p.pide_pantalla
      : campo === "debe_cowork" ? modo.data?.[p.id]?.debeCowork !== false : !!modo.data?.[p.id]?.soloNavegador;
  const con = campo === "gracia" ? null : puestos.filter(valorDe).length;
  const guardando = exig.isPending || nav.isPending || cowork.isPending;

  const confirmar = () => {
    if (!pide) return;
    const { p, valor } = pide;
    const fin = { onSuccess: () => { setPide(null); toast.success(t("roles.op.aplicado")); }, onError: (e: unknown) => toast.error(mensajeAmigable(e, t("roles.op.fallo"))) };
    if (campo === "solo_navegador") nav.mutate({ posicion: p.id, valor }, fin);
    else if (campo === "debe_cowork") cowork.mutate({ posicion: p.id, valor }, fin);
    else exig.mutate({ posicion: p.id, camara: campo === "pide_camara" ? valor : p.pide_camara, pantalla: campo === "pide_pantalla" ? valor : p.pide_pantalla }, fin);
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="px-2">
        <h3 className="text-base font-semibold">{t("roles.op.porPosicion")}</h3>
        <p className="mt-0.5 text-[13px] text-muted-foreground">
          {t("roles.op.porPosicion.sub")}{con != null && <> {t("roles.op.quienTiene", { n: con, total: puestos.length })}.</>}
        </p>
      </div>
      {campo === "gracia" && gracia.data && (
        <div className="flex items-center gap-3 border-b border-border/40 px-2 py-3 dark:border-border/20">
          <p className="min-w-0 flex-1 text-sm font-medium">{t("settings.gracia.empresa")}</p>
          <Minutos posicion={null} valor={gracia.data.minutos} puede={gracia.data.puede_cambiar} />
        </div>
      )}
      <ul className={"flex flex-col divide-y divide-border/40 dark:divide-border/20"}>
        {puestos.map((p) => {
          const bloqueo = p.motivo && p.motivo !== "sin_funcion" ? MOTIVO[p.motivo] : null;
          return (
            <li key={p.id} className="flex items-center gap-3 px-2 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px]">{p.nombre}</p>
                <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  {(p.personas === 1 ? t("roles.op.persona") : t("roles.op.personas", { n: p.personas }))}
                  {bloqueo && <><span aria-hidden>·</span><Lock className="h-3 w-3" />{t(bloqueo)}</>}
                </p>
              </div>
              {campo === "gracia" ? (
                gracia.data && (
                  <Minutos key={`${p.id}-${gracia.data.puestos[p.id] ?? ""}`} posicion={p.id} valor={gracia.data.puestos[p.id] ?? null}
                    porDefecto={gracia.data.minutos} puede={p.puede_cambiar} />
                )
              ) : (
                <Switch checked={valorDe(p)} disabled={!p.puede_cambiar || guardando} aria-label={`${titulo} · ${p.nombre}`}
                  onCheckedChange={(v) => setPide({ p, valor: v })} />
              )}
            </li>
          );
        })}
      </ul>
      <AlertDialog open={!!pide} onOpenChange={(o) => { if (!o && !guardando) setPide(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{pide && t(pide.valor ? "roles.op.confirmar.prender" : "roles.op.confirmar.apagar", { op: titulo, pos: pide.p.nombre })}</AlertDialogTitle>
            <AlertDialogDescription>{pide && t("roles.op.confirmar.afecta", { n: pide.p.personas })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={guardando}>{t("roles.op.cancelar")}</AlertDialogCancel>
            <AlertDialogAction disabled={guardando} onClick={(e) => { e.preventDefault(); confirmar(); }}>
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : t("roles.op.aplicar")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Los minutos de gracia: se guardan al salir del campo o con Enter. Vacío en un
 *  puesto = usa el de la empresa. */
function Minutos({ posicion, valor, porDefecto, puede }: { posicion: string | null; valor: number | null; porDefecto?: number; puede: boolean }) {
  const { t } = useLanguage();
  const guardar = useGuardarGracia();
  const [texto, setTexto] = useState(valor == null ? "" : String(valor));
  const enviar = () => {
    const v = minutosValidos(texto, posicion !== null);
    if (v === "mal") { toast.error(t("settings.gracia.mal")); return; }
    if (v === valor) return;
    guardar.mutate({ posicion, minutos: v }, {
      onSuccess: () => toast.success(t("settings.gracia.guardado")),
      onError: (e) => toast.error(mensajeAmigable(e, t("settings.gracia.fallo"))),
    });
  };
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <input value={texto} inputMode="numeric" disabled={!puede || guardar.isPending} placeholder={porDefecto != null ? String(porDefecto) : undefined}
        onChange={(e) => setTexto(e.target.value)} onBlur={enviar} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        aria-label={t("settings.gracia.puesto")}
        className="h-8 w-14 rounded-lg border border-input bg-background/60 px-2 text-center text-sm tabular-nums text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-60" />
      {t("settings.gracia.min")}
    </span>
  );
}
