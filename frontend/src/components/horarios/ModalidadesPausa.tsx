import { useState } from "react";
import { Clock, Coffee, Loader2, Plus } from "lucide-react";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { CAMPO_AJUSTE, CAMPO_NUMERO, CargandoAjuste, FalloAjuste, PanelLista, TarjetaAjuste } from "@/components/ajustes/PiezasAjustes";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/hooks/useLanguage";
import { type Modalidad, useGuardarModalidad, useModalidades } from "@/hooks/usePausas";

// LAS MODALIDADES DE PAUSA DE LA EMPRESA (Alvaro, 19/11/2026): «en mi empresa
// van a haber 1 hora y de 30, 2 seteos». Viven en Ajustes → Empresa: las crea
// o cambia quien tenga N:empresa.configurar (hoy dueño y Admin). Cada puesto
// trae una (Ajustes → Posiciones). El baño es un cupo total por turno.

const CAMPO = `${CAMPO_NUMERO} w-16`;

function FilaModalidad({ m, editable }: { m: Modalidad | null; editable: boolean }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const guardar = useGuardarModalidad();
  const [nombre, setNombre] = useState(m?.nombre ?? "");
  const [comida, setComida] = useState(String(m?.comida_min ?? 30));
  const [bano, setBano] = useState(String(m?.bano_min ?? 10));
  // Hora de comida (27/11/2026): vacía = el plan no pone hora.
  const [hora, setHora] = useState(m?.comida_hora ?? "");
  const [obligatoria, setObligatoria] = useState(m?.comida_obligatoria ?? false);
  const [margen, setMargen] = useState(String(m?.comida_margen_min ?? 15));
  const cambiado = !m || nombre !== m.nombre || Number(comida) !== m.comida_min || Number(bano) !== m.bano_min
    || hora !== (m.comida_hora ?? "") || obligatoria !== (m.comida_obligatoria ?? false) || Number(margen) !== (m.comida_margen_min ?? 15);
  const valido = nombre.trim().length > 0 && Number.isInteger(Number(comida)) && Number(comida) >= 0 && Number(comida) <= 240
    && Number.isInteger(Number(bano)) && Number(bano) >= 0 && Number(bano) <= 120
    && Number.isInteger(Number(margen)) && Number(margen) >= 0 && Number(margen) <= 240;

  const enviar = () => guardar.mutate(
    { id: m?.id ?? null, nombre, comida_min: Number(comida), bano_min: Number(bano), activa: m?.activa ?? true,
      hora: hora || null, obligatoria: !!hora && obligatoria, margen: Number(margen) },
    {
      onSuccess: () => { toast({ title: t("hr.pausas.guardada") }); if (!m) { setNombre(""); setComida("30"); setBano("10"); setHora(""); setObligatoria(false); setMargen("15"); } },
      onError: (e) => toast({ title: t("hr.pausas.noSeGuardo"), description: mensajeAmigable(e), variant: "destructive" }),
    },
  );

  const contenidoBoton = guardar.isPending
    ? <Loader2 className="h-4 w-4 animate-spin" />
    : m ? <>{t("hr.pausas.guardar")}</> : <><Plus className="mr-1 h-4 w-4" />{t("hr.pausas.agregar")}</>;

  if (!editable && m) {
    return (
      <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
        <span className="font-medium text-foreground">{m.nombre}</span>
        <span className="text-xs tabular-nums text-muted-foreground">
          {t("hr.pausas.minutos", { a: m.comida_min, b: m.bano_min })}
          {m.comida_hora && <> · {t(m.comida_obligatoria ? "hr.pausas.horaObligatoriaVer" : "hr.pausas.horaRecomendadaVer", { h: m.comida_hora, m: m.comida_margen_min ?? 15 })}</>}
        </span>
      </li>
    );
  }
  return (
    <li className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
      <input className={`${CAMPO_AJUSTE} min-w-[10rem] flex-1`}
        value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={t("hr.pausas.nombre")} maxLength={60} aria-label={t("hr.pausas.nombre")} />
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {t("hr.pausas.almuerzo")}
        <input className={CAMPO} inputMode="numeric" value={comida} onChange={(e) => setComida(e.target.value.replace(/\D/g, ""))} />
      </label>
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {t("hr.pausas.bano")}
        <input className={CAMPO} inputMode="numeric" value={bano} onChange={(e) => setBano(e.target.value.replace(/\D/g, ""))} />
      </label>
      {/* Hora de comida: cada empresa decide si es solo una guía o si es obligatoria. */}
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground" title={t("hr.pausas.horaAyuda")}>
        <Clock className="h-3.5 w-3.5" aria-hidden />
        {t("hr.pausas.hora")}
        <input type="time" className={CAMPO_NUMERO}
          value={hora} onChange={(e) => setHora(e.target.value)} aria-label={t("hr.pausas.hora")} />
      </label>
      {hora && (
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground" title={t("hr.pausas.obligatoriaAyuda")}>
          <Switch checked={obligatoria} onCheckedChange={setObligatoria} aria-label={t("hr.pausas.obligatoria")} />
          {obligatoria ? t("hr.pausas.obligatoria") : t("hr.pausas.recomendada")}
        </label>
      )}
      {hora && obligatoria && (
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground" title={t("hr.pausas.margenAyuda")}>
          {t("hr.pausas.margen")}
          <input className={CAMPO} inputMode="numeric" value={margen} onChange={(e) => setMargen(e.target.value.replace(/\D/g, ""))} aria-label={t("hr.pausas.margen")} />
          min
        </label>
      )}
      {m && <span className="text-[11px] text-muted-foreground">{t("hr.pausas.uso", { p: m.puestos, n: m.personas })}</span>}
      <Button size="sm" className="ml-auto h-9 rounded-full px-4" disabled={!cambiado || !valido || guardar.isPending} onClick={enviar}>
        {contenidoBoton}
      </Button>
    </li>
  );
}

export function ModalidadesPausa() {
  const { t } = useLanguage();
  const q = useModalidades();
  return (
    <TarjetaAjuste icono={<Coffee />} titulo={t("hr.pausas.titulo")} sub={q.data?.puede_editar ? t("hr.pausas.subEditar") : t("hr.pausas.subVer")}>
      {q.isLoading ? (
        <CargandoAjuste />
      ) : q.isError || !q.data ? (
        <FalloAjuste texto={t("hr.pausas.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void q.refetch()} />
      ) : (
        <PanelLista>
          {q.data.modalidades.map((m) => <FilaModalidad key={`${m.id}-${m.comida_min}-${m.bano_min}-${m.nombre}-${m.comida_hora ?? ""}-${m.comida_obligatoria ? 1 : 0}-${m.comida_margen_min ?? 15}`} m={m} editable={q.data!.puede_editar} />)}
          {q.data.puede_editar && <FilaModalidad m={null} editable />}
        </PanelLista>
      )}
    </TarjetaAjuste>
  );
}
