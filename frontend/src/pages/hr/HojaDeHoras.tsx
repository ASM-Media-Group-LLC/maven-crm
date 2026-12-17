import { useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, ClipboardList, Loader2, Plus, Send, Trash2, TriangleAlert, Undo2, X } from "lucide-react";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { CAMPO_AJUSTE, CargandoAjuste, FalloAjuste, SELECTOR_AJUSTE } from "@/components/ajustes/PiezasAjustes";
import { BOTON_ICONO, FranjaNumeros, Pildora, VacioArgos, type Casilla } from "@/components/hr/PiezasArgos";
import { AvanceFila, PASTILLA } from "@/components/hr/PiezasShift";
import { BOTON, Chip, Fila, FILAS, HuecoBurbuja, PANEL, Tramo } from "@/components/hr/PiezasPlanilla";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { useToast } from "@/hooks/use-toast";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { cn } from "@/lib/utils";
import type { TranslationKey } from "@/lib/i18n";
import {
  useAjustesHoja, useBandejaHojas, useDecidirHoja, useDecidirTiempo, useEnviarHoja, useHoja, usePonerConfigHoja,
  usePonerTiempo, useQuitarTiempo, useRetirarHoja,
  type AjusteDeTiempo, type AjustesHoja, type DiaDeHoja, type EstadoHoja, type TiempoAMano,
} from "@/hooks/useHojaDeHoras";
import { diaConAlgo, duracionDeRango, hojaDelPeriodo, leerDuracion, periodoTerminado, totalesDeHoja } from "@/lib/hojaDeHoras";
import {
  etiquetaDia, etiquetaPeriodo, horasHumanas, hoyBogota, periodoAnterior, periodoDe, periodoSiguiente,
  type Frecuencia, type Periodo,
} from "@/lib/planilla";

// HOJA DE HORAS (Alvaro, 09/12/2026; copiada de Hubstaff, docs/horarios-y-horas.md §20).
// Cada persona ve sus horas del período, día por día, y pide tiempo a mano con un
// motivo. Quien gestiona (el Dueño, quien tiene «Planilla» en su Posición o el jefe de
// la persona) corrige, decide los pedidos y, si la empresa lo encendió, aprueba o
// devuelve la hoja. Aquí no se toca el día que guardó Maven: lo de a mano va aparte,
// con quién y cuándo.

type Vista = "mia" | "equipo" | "ajustes";
type T = (k: TranslationKey, v?: Record<string, string | number>) => string;

const TONO_HOJA: Record<EstadoHoja, string> = { enviada: PASTILLA.sinCamara, aprobada: PASTILLA.trabajo, negada: PASTILLA.aviso };
const hora = (iso: string | null, idioma: string) =>
  iso ? new Intl.DateTimeFormat(idioma, { hour: "numeric", minute: "2-digit", timeZone: "America/Bogota" }).format(new Date(iso)) : "";
function tienePendiente(d: DiaDeHoja): boolean {
  return d.ajustes.some(function (a) { return a.estado === "pendiente"; });
}
const esFuturo = (dia: string, hoy: string) => dia.localeCompare(hoy) > 0;
const diaSemana = (f: string, idioma: string) => {
  const [a, m, d] = f.split("-").map(Number);
  return new Intl.DateTimeFormat(idioma, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(a, m - 1, d))).replace(".", "");
};

export default function HojaDeHoras() {
  const { t, language } = useLanguage();
  const { user } = useAuth();
  const ajustes = useAjustesHoja();
  const [vista, setVista] = useState<Vista>("mia");
  const [periodo, setPeriodo] = useState<Periodo | null>(null);
  const frecuencia = ((ajustes.data as (AjustesHoja & { frecuencia?: Frecuencia }) | undefined)?.frecuencia ?? "quincenal") as Frecuencia;
  const p = periodo ?? (ajustes.data ? periodoDe(hoyBogota(), frecuencia) : null);
  const bandeja = useBandejaHojas(p);
  const tengoEquipo = (bandeja.data?.length ?? 0) > 0 || !!ajustes.data?.puedo_ajustar;

  return (
    <Page>
      <PageHeader icon={<ClipboardList className="h-5 w-5" />} title={t("hr.hoja.titulo")} subtitle={t("hr.hoja.sub")} />
      {ajustes.isLoading ? <CargandoAjuste /> : ajustes.isError || !ajustes.data || !p || !user ? (
        <FalloAjuste texto={t("hr.hoja.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void ajustes.refetch()} />
      ) : (
        <div className="mt-2 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {tengoEquipo ? (
              <Pildora<Vista> etiqueta={t("hr.hoja.titulo")} valor={vista} onCambio={setVista}
                fichas={[{ k: "mia", etq: t("hr.hoja.v.mia") }, { k: "equipo", etq: t("hr.hoja.v.equipo") },
                  ...(ajustes.data.puedo_ajustar ? [{ k: "ajustes" as Vista, etq: t("hr.hoja.v.ajustes") }] : [])]} />
            ) : <span />}
            {vista !== "ajustes" && (
              <div className="flex items-center gap-1">
                <button type="button" className={BOTON_ICONO} aria-label={t("hr.planilla.anterior")} onClick={() => setPeriodo(periodoAnterior(p, frecuencia))}><ChevronLeft className="h-4 w-4" /></button>
                <span className="min-w-[9rem] text-center text-sm font-medium tabular-nums">{etiquetaPeriodo(p, language)} {p.hasta.slice(0, 4)}</span>
                <button type="button" className={BOTON_ICONO} aria-label={t("hr.planilla.siguiente")} disabled={!periodoTerminado(p, hoyBogota())}
                  onClick={() => setPeriodo(periodoSiguiente(p, frecuencia))}><ChevronRight className="h-4 w-4" /></button>
              </div>
            )}
          </div>
          {vista === "mia" && <VistaHoja uid={user.id} periodo={p} ajustes={ajustes.data} soyYo />}
          {vista === "equipo" && <VistaEquipo periodo={p} ajustes={ajustes.data} />}
          {vista === "ajustes" && <VistaAjustes ajustes={ajustes.data} />}
        </div>
      )}
      <HuecoBurbuja />
    </Page>
  );
}

// ── La hoja de una persona ──────────────────────────────────────────────────────
function VistaHoja({ uid, periodo, ajustes, soyYo }: { uid: string; periodo: Periodo; ajustes: AjustesHoja; soyYo?: boolean }) {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const hoja = useHoja(uid, periodo);
  const enviar = useEnviarHoja(); const retirar = useRetirarHoja(); const decidir = useDecidirHoja();
  const [abierto, setAbierto] = useState<string | null>(null);
  const [elegiTodos, setTodos] = useState<boolean | null>(null);
  const [nota, setNota] = useState("");
  const [devolviendo, setDevolviendo] = useState(false);
  const fallo = (e: unknown) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" });

  const tot = useMemo(() => totalesDeHoja(hoja.data?.dias ?? []), [hoja.data]);
  if (hoja.isLoading) return <CargandoAjuste />;
  if (hoja.isError || !hoja.data) return <FalloAjuste texto={t("hr.hoja.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void hoja.refetch()} />;

  const h = hoja.data;
  const gestiono = h.gestiono && !soyYo;
  const enviada = hojaDelPeriodo(h, periodo);
  const hoy = hoyBogota();
  const terminado = periodoTerminado(periodo, hoy);
  const yaPasaron = h.dias.filter((d) => !esFuturo(d.dia, hoy));
  // Sin nada en el período, a quien gestiona se le abren todos los días: viene a agregar.
  const todos = elegiTodos ?? (gestiono && !yaPasaron.some(diaConAlgo));
  const dias = yaPasaron.filter((d) => todos || diaConAlgo(d));
  const hayOcultos = todos || yaPasaron.length !== dias.length;
  const casillas: Casilla[] = [
    { k: "total", etq: t("hr.hoja.total"), valor: horasHumanas(tot.total_seg), sub: t(tot.dias === 1 ? "hr.planilla.dia" : "hr.planilla.dias", { n: tot.dias }) },
    { k: "mano", etq: t("hr.hoja.aMano"), valor: tot.a_mano_seg === 0 ? "—" : `${tot.a_mano_seg < 0 ? "−" : "+"}${horasHumanas(Math.abs(tot.a_mano_seg))}`, sub: t(tot.pendientes === 1 ? "hr.hoja.pendiente1" : "hr.hoja.pendientesN", { n: tot.pendientes }) },
    { k: "tardes", etq: t("hr.planilla.col.tardes"), valor: String(tot.tardes), sub: t(tot.faltas === 1 ? "hr.planilla.falta" : "hr.planilla.faltas", { n: tot.faltas }) },
  ];

  return (
    <div className="flex flex-col gap-4">
      <FranjaNumeros etiqueta={t("hr.hoja.titulo")} casillas={casillas} />

      {h.config.aprobacion && (
        <div className={cn(PANEL, "flex flex-wrap items-center gap-3 px-4 py-3 text-sm")}>
          <Chip tono={enviada ? TONO_HOJA[enviada.estado] : PASTILLA.neutro}>{t(`hr.hoja.e.${enviada?.estado ?? "abierta"}` as TranslationKey)}</Chip>
          <span className="min-w-0 flex-1 text-muted-foreground">
            {enviada?.estado === "negada" && enviada.nota ? t("hr.hoja.devueltaCon", { n: enviada.nota })
              : enviada?.estado === "aprobada" ? t("hr.hoja.aprobadaPor", { q: enviada.decidida_por_nombre ?? "—" })
              : enviada?.estado === "enviada" ? t(gestiono ? "hr.hoja.esperaTuDecision" : "hr.hoja.esperaAprobacion")
              : soyYo ? t(terminado ? "hr.hoja.listaParaEnviar" : "hr.hoja.seEnviaAlTerminar") : t("hr.hoja.sinEnviar")}
          </span>
          {soyYo && (!enviada || enviada.estado === "negada") && (
            <Button size="sm" className={BOTON} disabled={!terminado || tot.pendientes > 0 || enviar.isPending}
              onClick={() => enviar.mutate({ dia: periodo.desde }, { onSuccess: () => toast({ title: t("hr.hoja.enviadaOk") }), onError: fallo })}>
              {enviar.isPending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Send className="mr-1 h-3.5 w-3.5" />}{t("hr.hoja.enviar")}
            </Button>
          )}
          {soyYo && enviada?.estado === "enviada" && (
            <Button size="sm" variant="outline" className={BOTON} disabled={retirar.isPending}
              onClick={() => retirar.mutate({ dia: periodo.desde }, { onError: fallo })}><Undo2 className="mr-1 h-3.5 w-3.5" />{t("hr.hoja.retirar")}</Button>
          )}
          {gestiono && enviada && enviada.estado !== "negada" && !devolviendo && (
            <>
              {enviada.estado === "enviada" && (
                <Button size="sm" className={BOTON} disabled={decidir.isPending}
                  onClick={() => decidir.mutate({ uid, dia: periodo.desde, aprobar: true }, { onSuccess: () => toast({ title: t("hr.hoja.aprobadaOk") }), onError: fallo })}>
                  <Check className="mr-1 h-3.5 w-3.5" />{t("hr.hoja.aprobar")}</Button>
              )}
              <Button size="sm" variant="outline" className={BOTON} onClick={() => setDevolviendo(true)}><Undo2 className="mr-1 h-3.5 w-3.5" />{t("hr.hoja.devolver")}</Button>
            </>
          )}
          {gestiono && devolviendo && (
            <div className="flex w-full flex-wrap items-center gap-2">
              <input className={cn(CAMPO_AJUSTE, "min-w-0 flex-1")} value={nota} maxLength={200} placeholder={t("hr.hoja.porQueDevuelves")} onChange={(e) => setNota(e.target.value)} />
              <Button size="sm" className={BOTON} disabled={decidir.isPending}
                onClick={() => decidir.mutate({ uid, dia: periodo.desde, aprobar: false, nota }, { onSuccess: () => { setDevolviendo(false); setNota(""); toast({ title: t("hr.hoja.devueltaOk") }); }, onError: fallo })}>{t("hr.hoja.devolver")}</Button>
              <Button size="sm" variant="ghost" className={BOTON} onClick={() => setDevolviendo(false)}>{t("hr.hoja.cancelar")}</Button>
            </div>
          )}
        </div>
      )}

      <Tramo titulo={t("hr.hoja.diaPorDia")}
        derecha={hayOcultos ? <button type="button" className="text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={() => setTodos(!todos)}>{t(todos ? "hr.hoja.soloConHoras" : "hr.hoja.verTodos")}</button> : undefined}>
        {dias.length === 0 ? <VacioArgos>{t("hr.hoja.sinHoras")}</VacioArgos> : (
          <div className={cn(PANEL, FILAS)}>
            {dias.map((d) => (
              <div key={d.dia}>
                <Fila sinCara nombre={`${diaSemana(d.dia, language)} ${etiquetaDia(d.dia, language)}`} abierta={abierto === d.dia} onClick={() => setAbierto(abierto === d.dia ? null : d.dia)}
                  sub={d.entrada ? `${hora(d.entrada, language)} – ${hora(d.salida, language)}` : d.estado === "falto" ? t("hr.hoja.noVino") : d.ajustes.length ? t("hr.hoja.soloAMano") : t("hr.hoja.sinMarcas")}
                  medio={<span className="flex flex-wrap items-center gap-1.5">
                    {d.estado === "tarde" && <Chip tono={PASTILLA.sinCamara}>{t("hr.hoja.tarde", { n: d.tarde_min })}</Chip>}
                    {d.estado === "falto" && <Chip tono={PASTILLA.aviso}>{t("hr.hoja.falto")}</Chip>}
                    {d.ajuste_seg !== 0 && <Chip>{`${d.ajuste_seg < 0 ? "−" : "+"}${horasHumanas(Math.abs(d.ajuste_seg))} ${t("hr.hoja.aManoCorto")}`}</Chip>}
                    {tienePendiente(d) ? <Chip tono={PASTILLA.sinCamara}>{t("hr.hoja.porDecidir")}</Chip> : null}
                  </span>}
                  derecha={<AvanceFila arriba={horasHumanas(d.total_seg)} abajo={d.horario_inicio ? `${hora(d.horario_inicio, language)} – ${hora(d.horario_fin, language)}` : t("hr.hoja.sinHorario")} tono={d.total_seg > 0 ? PASTILLA.trabajo : PASTILLA.neutro} />} />
                {abierto === d.dia && <DetalleDia d={d} uid={uid} ajustes={ajustes} gestiono={gestiono} soyYo={!!soyYo} t={t} />}
              </div>
            ))}
          </div>
        )}
      </Tramo>
      <p className="text-xs text-muted-foreground">{t("hr.hoja.pie")}</p>
    </div>
  );
}

function DetalleDia({ d, uid, ajustes, gestiono, soyYo, t }: { d: DiaDeHoja; uid: string; ajustes: AjustesHoja; gestiono: boolean; soyYo: boolean; t: T }) {
  const { toast } = useToast();
  const decidir = useDecidirTiempo(); const quitar = useQuitarTiempo();
  const [agregando, setAgregando] = useState(false);
  const fallo = (e: unknown) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" });
  const puedoAgregar = !d.bloqueado && (gestiono || (soyYo && ajustes.tiempo_a_mano !== "no"));
  return (
    <div className="flex flex-col gap-3 bg-foreground/[0.02] px-4 py-3 text-sm">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-4">
        <Dato etq={t("hr.hoja.d.maven")} valor={horasHumanas(d.guardado_seg)} />
        <Dato etq={t("hr.hoja.d.pausas")} valor={horasHumanas(d.pausa_seg)} />
        <Dato etq={t("hr.hoja.d.descuento")} valor={horasHumanas(d.descuento_seg)} />
        <Dato etq={t("hr.hoja.d.aMano")} valor={d.ajuste_seg === 0 ? "—" : `${d.ajuste_seg < 0 ? "−" : "+"}${horasHumanas(Math.abs(d.ajuste_seg))}`} />
      </dl>
      {d.planilla ? <p className="flex items-start gap-2 text-xs" role="note"><TriangleAlert className={"mt-px h-3.5 w-3.5 shrink-0 text-destructive"} />{t(d.planilla === "pagada" ? "hr.hoja.yaPagado" : "hr.hoja.yaAprobado")}</p> : null}
      {d.ajustes.length > 0 && (
        <ul className="flex flex-col divide-y divide-border/40">
          {d.ajustes.map((a) => <FilaAjuste key={a.id} a={a} t={t} bloqueado={d.bloqueado}
            puedoDecidir={gestiono && a.estado === "pendiente"} puedoQuitar={!d.bloqueado && (gestiono ? a.estado !== "negado" : soyYo && a.estado === "pendiente" && a.pedido_por === uid)}
            ocupado={decidir.isPending || quitar.isPending}
            onDecidir={(ok) => decidir.mutate({ id: a.id, aprobar: ok }, { onError: fallo })}
            onQuitar={() => quitar.mutate({ id: a.id }, { onError: fallo })} />)}
        </ul>
      )}
      {d.bloqueado ? <p className="text-xs text-muted-foreground">{t("hr.hoja.bloqueado")}</p>
        : agregando ? <FormularioTiempo d={d} uid={uid} ajustes={ajustes} gestiono={gestiono} t={t} onCerrar={() => setAgregando(false)} />
        : puedoAgregar ? (
          <div><Button size="sm" variant="outline" className={BOTON} onClick={() => setAgregando(true)}><Plus className="mr-1 h-3.5 w-3.5" />{t(gestiono ? "hr.hoja.corregir" : ajustes.tiempo_a_mano === "pedir" ? "hr.hoja.pedir" : "hr.hoja.agregar")}</Button></div>
        ) : soyYo ? <p className="text-xs text-muted-foreground">{t("hr.hoja.noSePermite")}</p> : null}
    </div>
  );
}

const Dato = ({ etq, valor }: { etq: string; valor: string }) => (
  <div className="flex items-baseline justify-between gap-2 sm:flex-col sm:items-start sm:gap-0">
    <dt className="text-muted-foreground">{etq}</dt><dd className="font-medium tabular-nums text-foreground">{valor}</dd>
  </div>
);

function FilaAjuste({ a, t, puedoDecidir, puedoQuitar, ocupado, onDecidir, onQuitar }: {
  a: AjusteDeTiempo; t: T; bloqueado: boolean; puedoDecidir: boolean; puedoQuitar: boolean; ocupado: boolean; onDecidir: (ok: boolean) => void; onQuitar: () => void;
}) {
  const tono = a.estado === "aprobado" ? PASTILLA.trabajo : a.estado === "pendiente" ? PASTILLA.sinCamara : PASTILLA.aviso;
  return (
    <li className="flex flex-wrap items-center gap-3 py-2">
      <span className="w-20 shrink-0 font-medium tabular-nums">{a.segundos < 0 ? "−" : "+"}{horasHumanas(Math.abs(a.segundos))}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{a.motivo ?? t("hr.hoja.sinMotivo")}{a.desde && a.hasta ? ` · ${a.desde.slice(0, 5)}–${a.hasta.slice(0, 5)}` : ""}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {t("hr.hoja.loPuso", { q: a.pedido_por_nombre ?? "—" })}{a.nota ? ` · ${a.nota}` : ""}
          {a.estado !== "pendiente" && a.decidido_por_nombre && a.decidido_por_nombre !== a.pedido_por_nombre ? ` · ${t("hr.hoja.loDecidio", { q: a.decidido_por_nombre })}` : ""}
          {a.decidido_nota ? ` · ${a.decidido_nota}` : ""}
        </span>
      </span>
      <Chip tono={tono}>{t(`hr.hoja.a.${a.estado}` as TranslationKey)}</Chip>
      {puedoDecidir && (
        <>
          <button type="button" className={BOTON_ICONO} disabled={ocupado} aria-label={t("hr.hoja.aprobar")} title={t("hr.hoja.aprobar")} onClick={() => onDecidir(true)}><Check className="h-4 w-4" /></button>
          <button type="button" className={BOTON_ICONO} disabled={ocupado} aria-label={t("hr.hoja.negar")} title={t("hr.hoja.negar")} onClick={() => onDecidir(false)}><X className="h-4 w-4" /></button>
        </>
      )}
      {puedoQuitar && !puedoDecidir && (
        <button type="button" className={BOTON_ICONO} disabled={ocupado} aria-label={t("hr.hoja.quitar")} title={t("hr.hoja.quitar")} onClick={onQuitar}><Trash2 className="h-4 w-4" /></button>
      )}
    </li>
  );
}

function FormularioTiempo({ d, uid, ajustes, gestiono, t, onCerrar }: { d: DiaDeHoja; uid: string; ajustes: AjustesHoja; gestiono: boolean; t: T; onCerrar: () => void }) {
  const { toast } = useToast();
  const poner = usePonerTiempo();
  const [resta, setResta] = useState(false);
  const [desde, setDesde] = useState(""); const [hasta, setHasta] = useState("");
  const [cuanto, setCuanto] = useState("");
  const [motivo, setMotivo] = useState(""); const [nota, setNota] = useState("");
  const delRango = desde && hasta ? duracionDeRango(desde, hasta) : null;
  const seg = delRango ?? leerDuracion(cuanto);
  const ok = seg != null && (!ajustes.motivo_obligatorio || motivo !== "") && !(resta && seg > d.total_seg);
  const campo = "flex flex-col gap-1 text-xs text-muted-foreground";
  const guardar = () => {
    if (!ok || seg == null) return;
    poner.mutate({ uid, dia: d.dia, segundos: resta ? -seg : seg, motivo, nota, desde: delRango ? desde : null, hasta: delRango ? hasta : null }, {
      onSuccess: () => { toast({ title: t(gestiono || ajustes.tiempo_a_mano === "libre" ? "hr.hoja.guardado" : "hr.hoja.pedidoEnviado") }); onCerrar(); },
      onError: (e) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" }),
    });
  };
  return (
    <div className={cn(PANEL, "flex flex-col gap-3 bg-background p-4")}>
      {gestiono && (
        <Pildora<"suma" | "resta"> etiqueta={t("hr.hoja.corregir")} valor={resta ? "resta" : "suma"} onCambio={(k) => setResta(k === "resta")}
          fichas={[{ k: "suma", etq: t("hr.hoja.sumar") }, { k: "resta", etq: t("hr.hoja.restar") }]} />
      )}
      <div className="grid gap-3 sm:grid-cols-4">
        <label className={campo}>{t("hr.hoja.f.desde")}<input type="time" className={CAMPO_AJUSTE} value={desde} onChange={(e) => setDesde(e.target.value)} /></label>
        <label className={campo}>{t("hr.hoja.f.hasta")}<input type="time" className={CAMPO_AJUSTE} value={hasta} onChange={(e) => setHasta(e.target.value)} /></label>
        <label className={campo}>{t("hr.hoja.f.cuanto")}
          <input className={CAMPO_AJUSTE} value={delRango ? horasHumanas(delRango) : cuanto} disabled={!!delRango} placeholder="1:30" inputMode="text" onChange={(e) => setCuanto(e.target.value)} /></label>
        <label className={campo}>{t("hr.hoja.f.motivo")}
          <select className={SELECTOR_AJUSTE} value={motivo} onChange={(e) => setMotivo(e.target.value)}>
            <option value="">{t("hr.hoja.f.elige")}</option>
            {ajustes.motivos.map((m) => <option key={m} value={m}>{m}</option>)}
          </select></label>
      </div>
      <label className={campo}>{t("hr.hoja.f.nota")}<input className={CAMPO_AJUSTE} value={nota} maxLength={300} onChange={(e) => setNota(e.target.value)} /></label>
      {resta && seg != null && seg > d.total_seg && <p className="text-xs text-destructive">{t("hr.hoja.restaDeMas")}</p>}
      <div className="flex items-center gap-2">
        <Button size="sm" className={BOTON} disabled={!ok || poner.isPending} onClick={guardar}>
          {poner.isPending && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{t(d.planilla ? "hr.hoja.guardarIgual" : gestiono ? "hr.hoja.guardar" : ajustes.tiempo_a_mano === "pedir" ? "hr.hoja.enviarPedido" : "hr.hoja.guardar")}
        </Button>
        <Button size="sm" variant="ghost" className={BOTON} onClick={onCerrar}>{t("hr.hoja.cancelar")}</Button>
        {!gestiono && ajustes.tiempo_a_mano === "pedir" && <span className="text-xs text-muted-foreground">{t("hr.hoja.loDecideTuJefe")}</span>}
      </div>
    </div>
  );
}

// ── Mi equipo: la bandeja ───────────────────────────────────────────────────────
function VistaEquipo({ periodo, ajustes }: { periodo: Periodo; ajustes: AjustesHoja }) {
  const { t } = useLanguage();
  const bandeja = useBandejaHojas(periodo);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<"todas" | "porDecidir" | "sinHoras">("todas");
  if (bandeja.isLoading) return <CargandoAjuste />;
  if (bandeja.isError || !bandeja.data) return <FalloAjuste texto={t("hr.hoja.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void bandeja.refetch()} />;
  const porDecidir = bandeja.data.filter((f) => f.pendientes > 0 || f.hoja?.estado === "enviada");
  // Con 0 horas también salen: si no, no habría dónde agregarles tiempo a mano.
  const sinHoras = bandeja.data.filter((f) => f.horas_seg <= 0);
  const filas = filtro === "porDecidir" ? porDecidir : filtro === "sinHoras" ? sinHoras : bandeja.data;
  const casillas: Casilla[] = [
    { k: "gente", etq: t("hr.hoja.b.personas"), valor: String(bandeja.data.length - sinHoras.length), sub: t("hr.hoja.b.conHoras") },
    { k: "horas", etq: t("hr.hoja.total"), valor: horasHumanas(bandeja.data.reduce((s, f) => s + f.horas_seg, 0)), sub: t("hr.hoja.b.delPeriodo") },
    { k: "pend", etq: t("hr.hoja.b.porDecidir"), valor: String(porDecidir.length), sub: t("hr.hoja.b.pedidosYHojas") },
  ];
  return (
    <div className="flex flex-col gap-4">
      <FranjaNumeros etiqueta={t("hr.hoja.v.equipo")} casillas={casillas} />
      <Pildora<"todas" | "porDecidir" | "sinHoras"> etiqueta={t("hr.hoja.v.equipo")} valor={filtro} onCambio={setFiltro}
        fichas={[{ k: "todas", etq: t("hr.hoja.b.todas"), n: bandeja.data.length }, { k: "porDecidir", etq: t("hr.hoja.b.porDecidir"), n: porDecidir.length },
          { k: "sinHoras", etq: t("hr.hoja.b.sinHoras"), n: sinHoras.length }]} />
      {filas.length === 0 ? <VacioArgos>{t(filtro === "porDecidir" ? "hr.hoja.b.nadaPorDecidir" : filtro === "sinHoras" ? "hr.hoja.b.todosConHoras" : "hr.hoja.b.nadie")}</VacioArgos> : (
        <div className={cn(PANEL, FILAS)}>
          {filas.map((f) => (
            <div key={f.user_id}>
              <Fila nombre={f.nombre} avatar={f.avatar_url} abierta={abierta === f.user_id} onClick={() => setAbierta(abierta === f.user_id ? null : f.user_id)}
                sub={`${t(f.dias === 1 ? "hr.planilla.dia" : "hr.planilla.dias", { n: f.dias })}${f.a_mano_seg !== 0 ? ` · ${f.a_mano_seg < 0 ? "−" : "+"}${horasHumanas(Math.abs(f.a_mano_seg))} ${t("hr.hoja.aManoCorto")}` : ""}`}
                medio={<span className="flex flex-wrap items-center gap-1.5">
                  {f.pendientes > 0 && <Chip tono={PASTILLA.sinCamara}>{t(f.pendientes === 1 ? "hr.hoja.pendiente1" : "hr.hoja.pendientesN", { n: f.pendientes })}</Chip>}
                  {ajustes.aprobacion && <Chip tono={f.hoja ? TONO_HOJA[f.hoja.estado] : PASTILLA.neutro}>{t(`hr.hoja.e.${f.hoja?.estado ?? "abierta"}` as TranslationKey)}</Chip>}
                  {f.tardes > 0 && <Chip>{t("hr.hoja.b.tardes", { n: f.tardes })}</Chip>}
                  {f.faltas > 0 && <Chip tono={PASTILLA.aviso}>{t(f.faltas === 1 ? "hr.planilla.falta" : "hr.planilla.faltas", { n: f.faltas })}</Chip>}
                </span>}
                derecha={<AvanceFila arriba={horasHumanas(f.horas_seg)} abajo={t("hr.hoja.b.delPeriodo")} tono={f.horas_seg > 0 ? PASTILLA.trabajo : PASTILLA.neutro} />} />
              {abierta === f.user_id && <div className="border-t border-border/40 px-4 py-4"><VistaHoja uid={f.user_id} periodo={periodo} ajustes={ajustes} /></div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Ajustes de la empresa ───────────────────────────────────────────────────────
function VistaAjustes({ ajustes }: { ajustes: AjustesHoja }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const poner = usePonerConfigHoja();
  const [aprobacion, setAprobacion] = useState(ajustes.aprobacion);
  const [aMano, setAMano] = useState<TiempoAMano>(ajustes.tiempo_a_mano);
  const [obligatorio, setObligatorio] = useState(ajustes.motivo_obligatorio);
  const [motivos, setMotivos] = useState(ajustes.motivos.join("\n"));
  const lista = motivos.split("\n").map((m) => m.trim()).filter((m) => m.length >= 2);
  const cambio = aprobacion !== ajustes.aprobacion || aMano !== ajustes.tiempo_a_mano || obligatorio !== ajustes.motivo_obligatorio || lista.join("\n") !== ajustes.motivos.join("\n");
  const guardar = () => poner.mutate({ aprobacion, tiempo_a_mano: aMano, motivo_obligatorio: obligatorio, motivos: lista.join("\n") !== ajustes.motivos.join("\n") ? lista : null }, {
    onSuccess: () => toast({ title: t("hr.hoja.guardado") }),
    onError: (e) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" }),
  });
  const opcion = "flex cursor-pointer items-start gap-3 px-4 py-3 text-sm";
  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <Tramo titulo={t("hr.hoja.aj.aprobacion")}>
        <div className={cn(PANEL, FILAS)}>
          {([[false, "no"], [true, "si"]] as const).map(([v, k]) => (
            <label key={k} className={opcion}>
              <input type="radio" name="hoja-aprobacion" className="mt-1" checked={aprobacion === v} onChange={() => setAprobacion(v)} />
              <span><span className="block font-medium">{t(`hr.hoja.aj.aprobacion.${k}` as TranslationKey)}</span><span className="block text-xs text-muted-foreground">{t(`hr.hoja.aj.aprobacion.${k}.d` as TranslationKey)}</span></span>
            </label>
          ))}
        </div>
      </Tramo>
      <Tramo titulo={t("hr.hoja.aj.aMano")}>
        <div className={cn(PANEL, FILAS)}>
          {(["no", "pedir", "libre"] as const).map((k) => (
            <label key={k} className={opcion}>
              <input type="radio" name="hoja-a-mano" className="mt-1" checked={aMano === k} onChange={() => setAMano(k)} />
              <span><span className="block font-medium">{t(`hr.hoja.aj.aMano.${k}` as TranslationKey)}</span><span className="block text-xs text-muted-foreground">{t(`hr.hoja.aj.aMano.${k}.d` as TranslationKey)}</span></span>
            </label>
          ))}
        </div>
      </Tramo>
      <Tramo titulo={t("hr.hoja.aj.motivos")}>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={obligatorio} onChange={(e) => setObligatorio(e.target.checked)} />{t("hr.hoja.aj.obligatorio")}</label>
        <textarea className={cn(CAMPO_AJUSTE, "h-40 py-2")} value={motivos} onChange={(e) => setMotivos(e.target.value)} aria-label={t("hr.hoja.aj.motivos")} />
        <p className="text-xs text-muted-foreground">{t("hr.hoja.aj.motivosNota")}</p>
      </Tramo>
      <div><Button size="sm" className={BOTON} disabled={!cambio || lista.length === 0 || poner.isPending} onClick={guardar}>
        {poner.isPending && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{t("hr.hoja.guardar")}</Button></div>
    </div>
  );
}
