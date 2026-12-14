import { useState } from "react";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useExigenciasPorPuesto, useGuardarCapturasSueltas, useGuardarDebeCowork, useGuardarExigencias, useGuardarSoloNavegador, usePosicionesCapturasSueltas, usePosicionesModoDeTrabajo, type PuestoExigencias } from "@/hooks/useExigencias";
import { minutosValidos, useGraciaEmpresa, useGuardarGracia } from "@/hooks/useGraciaEmpresa";
import { useLanguage } from "@/hooks/useLanguage";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { cn } from "@/lib/utils";
import type { IdCampo } from "@/lib/roles/guia";
import { TienenNoTienen } from "@/components/roles/TienenNoTienen";

// «POR POSICIÓN» DE LO QUE LA POSICIÓN LE PIDE A SU GENTE (03/12/2026): en la
// guía de Roles y accesos solo se ve el interruptor de ESA opción, Posición por
// Posición. Se guarda con lo mismo que Ajustes → Empresa (la base valida: nunca
// el puesto Admin, el del Dueño ni el propio).

const MOTIVO = { dueno: "settings.exig.motivo.dueno", admin: "settings.exig.motivo.admin", propio: "settings.exig.motivo.propio" } as const;

export function PorPosicionCampo({ campo, titulo, color }: { campo: IdCampo; titulo: string; color?: string }) {
  const { t } = useLanguage();
  const q = useExigenciasPorPuesto();
  const modo = usePosicionesModoDeTrabajo();
  const gracia = useGraciaEmpresa();
  const exig = useGuardarExigencias();
  const nav = useGuardarSoloNavegador();
  const cowork = useGuardarDebeCowork();
  const sueltas = usePosicionesCapturasSueltas();
  const guardarSueltas = useGuardarCapturasSueltas();
  const [pide, setPide] = useState<{ p: PuestoExigencias; valor: boolean } | null>(null);

  if (q.isLoading || (campo === "gracia" && gracia.isLoading) || (campo === "capturas_sueltas" && sueltas.isLoading)) return <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (q.isError || !q.data) return <p className="px-1 text-xs text-destructive">{t("roles.fallo")}</p>;

  const puestos = q.data.puestos;
  const valorDe = (p: PuestoExigencias) =>
    campo === "pide_camara" ? p.pide_camara : campo === "pide_pantalla" ? p.pide_pantalla
      : campo === "debe_cowork" ? modo.data?.[p.id]?.debeCowork !== false
      : campo === "capturas_sueltas" ? !!sueltas.data?.[p.id] : !!modo.data?.[p.id]?.soloNavegador;
  const guardando = exig.isPending || nav.isPending || cowork.isPending || guardarSueltas.isPending;

  const confirmar = () => {
    if (!pide) return;
    const { p, valor } = pide;
    const fin = { onSuccess: () => { setPide(null); toast.success(t("roles.op.aplicado")); }, onError: (e: unknown) => toast.error(mensajeAmigable(e, t("roles.op.fallo"))) };
    if (campo === "solo_navegador") nav.mutate({ posicion: p.id, valor }, fin);
    else if (campo === "debe_cowork") cowork.mutate({ posicion: p.id, valor }, fin);
    else if (campo === "capturas_sueltas") guardarSueltas.mutate({ posicion: p.id, valor }, fin);
    else exig.mutate({ posicion: p.id, camara: campo === "pide_camara" ? valor : p.pide_camara, pantalla: campo === "pide_pantalla" ? valor : p.pide_pantalla }, fin);
  };

  const motivoDe = (p: PuestoExigencias) => p.motivo && p.motivo !== "sin_funcion" ? t(MOTIVO[p.motivo]) : !p.puede_cambiar ? t("roles.op.bloqueada") : null;
  const pide_ = campo === "pide_camara" || campo === "pide_pantalla" || campo === "capturas_sueltas";

  if (campo === "gracia") return gracia.data ? <Gracia puestos={puestos} motivoDe={motivoDe} /> : null;

  return (
    <div className="flex flex-col gap-2">
      <div className="px-2">
        <h3 className="font-display text-lg font-semibold tracking-tight">{t(pide_ ? "roles.op.porPosicion.pide" : "roles.op.porPosicion")}</h3>
        <p className="mt-1 text-[13px] text-muted-foreground">{t("roles.op.porPosicion.sub")}</p>
      </div>
      <TienenNoTienen ocupado={guardando} color={color} si={pide_ ? "roles.tn.pide" : "roles.tn.tienen"} no={pide_ ? "roles.tn.noPide" : "roles.tn.noTienen"}
        puestos={puestos.map((p) => ({ id: p.id, nombre: p.nombre, personas: p.personas, valor: valorDe(p), bloqueo: motivoDe(p) }))}
        onTocar={(x) => { const p = puestos.find((y) => y.id === x.id); if (p) setPide({ p, valor: !x.valor }); }} />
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

/** Gracia fácil: un número para toda la empresa y, aparte, solo los puestos
 *  que tienen otro tiempo (con «+» para agregar uno y «×» para quitarlo). */
function Gracia({ puestos, motivoDe }: { puestos: PuestoExigencias[]; motivoDe: (p: PuestoExigencias) => string | null }) {
  const { t } = useLanguage();
  const gracia = useGraciaEmpresa();
  const guardar = useGuardarGracia();
  const [agregados, setAgregados] = useState<string[]>([]);
  if (!gracia.data) return null;
  const g = gracia.data;
  const conOtro = puestos.filter((p) => g.puestos[p.id] != null || agregados.includes(p.id));
  const libres = puestos.filter((p) => !conOtro.includes(p) && !motivoDe(p));
  const quitar = (p: PuestoExigencias) => {
    setAgregados((a) => a.filter((x) => x !== p.id));
    if (g.puestos[p.id] == null) return;
    guardar.mutate({ posicion: p.id, minutos: null }, {
      onSuccess: () => toast.success(t("settings.gracia.guardado")),
      onError: (e) => toast.error(mensajeAmigable(e, t("settings.gracia.fallo"))),
    });
  };
  return (
    <div className="flex flex-col gap-6 px-2">
      <div>
        <h3 className="font-display text-lg font-semibold tracking-tight">{t("roles.gr.empresa")}</h3>
        <p className="mt-0.5 text-[13px] text-muted-foreground">{t("roles.gr.sub")}</p>
        <div className="mt-3"><Minutos posicion={null} valor={g.minutos} puede={g.puede_cambiar} grande /></div>
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">{t("roles.gr.otros")}</h3>
        {conOtro.length === 0 && <p className="text-sm text-muted-foreground/70">{t("roles.gr.ninguno")}</p>}
        {conOtro.map((p) => {
          const bloqueo = motivoDe(p);
          return (
            <div key={p.id} className="flex items-center gap-3 py-1.5">
              <p className="min-w-0 flex-1 truncate text-[15px]">{p.nombre} <span className="text-xs text-muted-foreground">· {p.personas === 1 ? t("roles.op.persona") : t("roles.op.personas", { n: p.personas })}</span></p>
              <Minutos key={`${p.id}-${g.puestos[p.id] ?? ""}`} posicion={p.id} valor={g.puestos[p.id] ?? null} porDefecto={g.minutos} puede={!bloqueo} />
              {!bloqueo && (
                <button type="button" onClick={() => quitar(p)} aria-label={t("roles.gr.quitar")} title={t("roles.gr.quitar")}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition hover:bg-foreground/[0.06] hover:text-foreground">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          );
        })}
        {libres.length > 0 && (
          <select value="" onChange={(e) => e.target.value && setAgregados((a) => [...a, e.target.value])} aria-label={t("roles.gr.agregar")}
            className="mt-1 h-9 w-fit rounded-lg bg-foreground/[0.06] px-3 text-sm text-foreground/85 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
            <option value="">{t("roles.gr.agregar")}</option>
            {libres.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        )}
      </div>
    </div>
  );
}

/** Los minutos de gracia: se guardan al salir del campo o con Enter. Vacío en un
 *  puesto = usa el de la empresa. */
function Minutos({ posicion, valor, porDefecto, puede, grande }: { posicion: string | null; valor: number | null; porDefecto?: number; puede: boolean; grande?: boolean }) {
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
        className={cn("rounded-lg bg-foreground/[0.06] px-2 text-center tabular-nums text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-60",
          grande ? "h-12 w-20 font-display text-2xl font-bold" : "h-8 w-14 text-sm")} />
      {t("settings.gracia.min")}
    </span>
  );
}
