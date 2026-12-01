import { useEffect, useState } from "react";
import { Loader2, TimerReset } from "lucide-react";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { CAMPO_NUMERO, CargandoAjuste, FalloAjuste, PanelLista, TarjetaAjuste, TituloTramo } from "@/components/ajustes/PiezasAjustes";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/hooks/useLanguage";
import {
  type MargenesModalidad, type ReglasPausas as Reglas,
  useExcepcionPausas, useGuardarExcepcionPausas, useGuardarMargenesModalidad, useGuardarReglasPausas,
  useMargenesModalidades, usePuedoConfigurarEmpresa, useReglasPausas,
} from "@/hooks/usePausas";

// AL PASARSE DE UNA PAUSA (Alvaro, 01/12/2026): «en el launch no los molestes… ya si
// se pasaron: si en 10 minutos te desconecto, o lo que la empresa ponga». Dentro de
// su pausa nadie molesta a la persona; al acabarse su tiempo del día se le avisa
// (y a su supervisor) y, si la empresa quiere, a los minutos de margen se le marca
// salida. Cada Posición puede tener su propio margen; cada persona, su excepción
// (en su ficha).

const CAMPO = `${CAMPO_NUMERO} w-16`;
const entero = (v: string, max: number) => Number.isInteger(Number(v)) && v.trim() !== "" && Number(v) >= 0 && Number(v) <= max;

function Interruptor({ etiqueta, ayuda, valor, cambiar, editable }: {
  etiqueta: string; ayuda: string; valor: boolean; cambiar: (v: boolean) => void; editable: boolean;
}) {
  return (
    <li className="flex items-start justify-between gap-4 px-4 py-3 text-sm">
      <span className="min-w-0">
        <span className="block font-medium text-foreground">{etiqueta}</span>
        <span className="block text-xs text-muted-foreground">{ayuda}</span>
      </span>
      <Switch checked={valor} onCheckedChange={cambiar} disabled={!editable} aria-label={etiqueta} />
    </li>
  );
}

function FilaMargen({ m, editable, empresa }: { m: MargenesModalidad; editable: boolean; empresa: Reglas }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const guardar = useGuardarMargenesModalidad();
  const [comida, setComida] = useState(m.margen_comida_min == null ? "" : String(m.margen_comida_min));
  const [bano, setBano] = useState(m.margen_bano_min == null ? "" : String(m.margen_bano_min));
  const valido = (comida === "" || entero(comida, 240)) && (bano === "" || entero(bano, 240));
  const cambiado = comida !== (m.margen_comida_min == null ? "" : String(m.margen_comida_min))
    || bano !== (m.margen_bano_min == null ? "" : String(m.margen_bano_min));
  return (
    <li className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
      <span className="min-w-0 flex-1 font-medium text-foreground">
        {m.nombre}
        <span className="ml-2 text-xs font-normal text-muted-foreground">{t("hr.pausas.minutos", { a: m.comida_min, b: m.bano_min })}</span>
      </span>
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {t("hr.pausasReglas.comida")}
        <input className={CAMPO} inputMode="numeric" value={comida} disabled={!editable}
          placeholder={String(empresa.margen_comida_min)} onChange={(e) => setComida(e.target.value)} />
      </label>
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {t("hr.pausasReglas.bano")}
        <input className={CAMPO} inputMode="numeric" value={bano} disabled={!editable}
          placeholder={String(empresa.margen_bano_min)} onChange={(e) => setBano(e.target.value)} />
      </label>
      {editable && (
        <Button size="sm" variant="outline" disabled={!valido || !cambiado || guardar.isPending}
          onClick={() => guardar.mutate(
            { id: m.id, comida: comida === "" ? null : Number(comida), bano: bano === "" ? null : Number(bano) },
            {
              onSuccess: () => toast({ title: t("hr.pausasReglas.guardado") }),
              onError: (e) => toast({ title: t("hr.pausas.noSeGuardo"), description: mensajeAmigable(e), variant: "destructive" }),
            },
          )}>
          {guardar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : t("hr.pausas.guardar")}
        </Button>
      )}
    </li>
  );
}

export function ReglasPausas({ editable }: { editable: boolean }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const reglas = useReglasPausas();
  const margenes = useMargenesModalidades();
  const guardar = useGuardarReglasPausas();
  const [r, setR] = useState<Reglas | null>(null);
  const [comida, setComida] = useState("");
  const [bano, setBano] = useState("");
  useEffect(() => {
    if (!reglas.data) return;
    setR(reglas.data);
    setComida(String(reglas.data.margen_comida_min));
    setBano(String(reglas.data.margen_bano_min));
  }, [reglas.data]);

  if (reglas.isLoading) return <CargandoAjuste />;
  if (reglas.isError || !reglas.data || !r) return <FalloAjuste texto={t("hr.pausasReglas.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void reglas.refetch()} />;

  const valido = entero(comida, 240) && entero(bano, 240);
  const cambiado = JSON.stringify({ ...r, margen_comida_min: Number(comida), margen_bano_min: Number(bano) }) !== JSON.stringify(reglas.data);
  const poner = (k: keyof Reglas) => (v: boolean) => setR({ ...r, [k]: v });

  return (
    <TarjetaAjuste
      icono={<TimerReset />}
      titulo={t("hr.pausasReglas.titulo")}
      sub={t("hr.pausasReglas.sub")}
      pie={editable ? (
        <div className="flex justify-end">
          <Button disabled={!valido || !cambiado || guardar.isPending}
            onClick={() => guardar.mutate(
              { ...r, margen_comida_min: Number(comida), margen_bano_min: Number(bano) },
              {
                onSuccess: () => toast({ title: t("hr.pausasReglas.guardado") }),
                onError: (e) => toast({ title: t("hr.pausas.noSeGuardo"), description: mensajeAmigable(e), variant: "destructive" }),
              },
            )}>
            {guardar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : t("hr.pausas.guardar")}
          </Button>
        </div>
      ) : undefined}
    >
      <PanelLista>
        <Interruptor editable={editable} valor={r.comida_pagada} cambiar={poner("comida_pagada")}
          etiqueta={t("hr.pausasReglas.comidaPagada")} ayuda={t("hr.pausasReglas.comidaPagadaAyuda")} />
        <Interruptor editable={editable} valor={r.desconectar} cambiar={poner("desconectar")}
          etiqueta={t("hr.pausasReglas.desconectar")} ayuda={t("hr.pausasReglas.desconectarAyuda")} />
        <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
          <span className="min-w-0">
            <span className="block font-medium text-foreground">{t("hr.pausasReglas.margen")}</span>
            <span className="block text-xs text-muted-foreground">
              {t(r.desconectar ? "hr.pausasReglas.margenAyudaCorta" : "hr.pausasReglas.margenAyuda")}
            </span>
          </span>
          <span className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {t("hr.pausasReglas.comida")}
              <input className={CAMPO} inputMode="numeric" value={comida} disabled={!editable} onChange={(e) => setComida(e.target.value)} />
            </label>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {t("hr.pausasReglas.bano")}
              <input className={CAMPO} inputMode="numeric" value={bano} disabled={!editable} onChange={(e) => setBano(e.target.value)} />
            </label>
          </span>
        </li>
        <Interruptor editable={editable} valor={r.avisar_supervisor} cambiar={poner("avisar_supervisor")}
          etiqueta={t("hr.pausasReglas.avisarSupervisor")} ayuda={t("hr.pausasReglas.avisarSupervisorAyuda")} />
        <Interruptor editable={editable} valor={r.abrir_caso} cambiar={poner("abrir_caso")}
          etiqueta={t("hr.pausasReglas.abrirCaso")} ayuda={t("hr.pausasReglas.abrirCasoAyuda")} />
      </PanelLista>

      {(margenes.data?.length ?? 0) > 0 && (
        <>
          <TituloTramo sub={t("hr.pausasReglas.porPosicionSub")}>{t("hr.pausasReglas.porPosicion")}</TituloTramo>
          <PanelLista>
            {margenes.data!.map((m) => <FilaMargen key={m.id} m={m} editable={editable} empresa={reglas.data!} />)}
          </PanelLista>
        </>
      )}
    </TarjetaAjuste>
  );
}

/** La excepción de UNA persona (su ficha): vacío = lo de su Posición. */
export function PausasDeLaPersona({ persona }: { persona: string }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const puede = usePuedoConfigurarEmpresa();
  const q = useExcepcionPausas(persona);
  const guardar = useGuardarExcepcionPausas();
  const [v, setV] = useState({ comida: "", bano: "", mc: "", mb: "" });
  useEffect(() => {
    const e = q.data;
    const s = (n: number | null | undefined) => (n == null ? "" : String(n));
    setV({ comida: s(e?.comida_min), bano: s(e?.bano_min), mc: s(e?.margen_comida_min), mb: s(e?.margen_bano_min) });
  }, [q.data]);
  if (!puede.data) return null;
  const num = (x: string) => (x.trim() === "" ? null : Number(x));
  const ok = (x: string, max: number) => x.trim() === "" || entero(x, max);
  const valido = ok(v.comida, 600) && ok(v.bano, 600) && ok(v.mc, 240) && ok(v.mb, 240);
  const campo = (k: keyof typeof v, etiqueta: string) => (
    <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
      {etiqueta}
      <input className={CAMPO} inputMode="numeric" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
    </label>
  );
  return (
    <section className="space-y-3">
      <TituloTramo sub={t("hr.pausasReglas.personaSub")}>{t("hr.pausasReglas.persona")}</TituloTramo>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {campo("comida", t("hr.pausasReglas.minComida"))}
        {campo("bano", t("hr.pausasReglas.minBano"))}
        {campo("mc", t("hr.pausasReglas.volverComida"))}
        {campo("mb", t("hr.pausasReglas.volverBano"))}
      </div>
      <div className="flex justify-end">
        <Button size="sm" variant="outline" disabled={!valido || guardar.isPending}
          onClick={() => guardar.mutate(
            { uid: persona, comida_min: num(v.comida), bano_min: num(v.bano), margen_comida_min: num(v.mc), margen_bano_min: num(v.mb), nota: null },
            {
              onSuccess: () => toast({ title: t("hr.pausasReglas.guardado") }),
              onError: (e) => toast({ title: t("hr.pausas.noSeGuardo"), description: mensajeAmigable(e), variant: "destructive" }),
            },
          )}>
          {guardar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : t("hr.pausas.guardar")}
        </Button>
      </div>
    </section>
  );
}
