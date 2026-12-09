import { useMemo, useState } from "react";
import { BarChart3, CalendarClock, Columns3, Download, Loader2, Pencil, Send, Trash2, Users } from "lucide-react";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CAMPO_AJUSTE, CargandoAjuste, FalloAjuste, SELECTOR_AJUSTE } from "@/components/ajustes/PiezasAjustes";
import { BOTON_ICONO, FranjaNumeros, Pildora, VacioArgos } from "@/components/hr/PiezasArgos";
import { PASTILLA } from "@/components/hr/PiezasShift";
import { BOTON, Chip, ElegirPersonas, Fila, FILAS, PANEL, Tramo } from "@/components/hr/PiezasPlanilla";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { useToast } from "@/hooks/use-toast";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { cn } from "@/lib/utils";
import type { TranslationKey } from "@/lib/i18n";
import { etiquetaDia, hoyBogota, type Periodo } from "@/lib/planilla";
import {
  aCsv, armarReporte, bajarCsv, bajarExcel, bajarPdf, correosValidos, horasDe, MAX_DIAS, rangoDe, RANGOS, rangoValido,
  type Agrupar, type DatosReporte, type RangoNombre, type TablaReporte, type TextosReporte, type TipoReporte,
} from "@/lib/reportesHoras";
import {
  useEnviarReporte, useInicioReportes, useProgramarReporte, useQuitarProgramado, useReporteHoras,
  type CadaCuanto, type FormatoEnvio, type InicioReportes, type ProgramadoNuevo, type ReporteProgramado,
} from "@/hooks/useReportesHoras";

// REPORTES DE HORAS (planilla, pieza 5 de 6; Alvaro, 09/12/2026). Copiado de Hubstaff
// (Reports, docs/horarios-y-horas.md §23): los tres que usa Kash —Totales por día, Lo
// que se debe, Tiempo y actividad— con «Yo / Todos», rango, y los cuatro botones:
// Enviar, Programar, Exportar y Columnas. Solo lee: no cambia horas ni planilla.

type Vista = TipoReporte | "programados";
type Quien = "yo" | "todos" | "elegidas";
type T = (k: TranslationKey, v?: Record<string, string | number>) => string;
const TIPOS: TipoReporte[] = ["totales", "debe", "actividad"];

function textosDe(t: T): TextosReporte {
  const k = (s: string) => t(`hr.rep.c.${s}` as TranslationKey);
  return {
    persona: k("persona"), dia: k("dia"), normales: k("normales"), extra: k("extra"), total: k("total"), tarifa: k("tarifa"),
    monto: k("monto"), entrada: k("entrada"), salida: k("salida"), trabajado: k("trabajado"), pausa: k("pausa"), aMano: k("aMano"),
    aPagar: k("aPagar"), tardanza: k("tardanza"), totalFila: k("totalFila"), sueldoFijo: k("sueldoFijo"), porHora: k("porHora"),
    nPersonas: k("nPersonas"), nHoras: k("nHoras"), nPromedio: k("nPromedio"), nPausa: k("nPausa"), nMonto: k("nMonto"),
    nAMano: k("nAMano"), nTardes: k("nTardes"), subFaltas: k("subFaltas"),
  };
}
const rangoEnTexto = (p: Periodo, idioma: string) =>
  p.desde === p.hasta ? etiquetaDia(p.desde, idioma, true) : `${etiquetaDia(p.desde, idioma)} – ${etiquetaDia(p.hasta, idioma, true)}`;
const horaDelDia = (h: number, idioma: string) =>
  new Intl.DateTimeFormat(idioma, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 1, h)));
const diaDeSemana = (n: number, idioma: string) =>
  new Intl.DateTimeFormat(idioma, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 4 + n))); // 5 ene 2026 = lunes

export default function ReportesHoras() {
  const { t, language } = useLanguage();
  const { user } = useAuth();
  const inicio = useInicioReportes();
  const [vista, setVista] = useState<Vista>("totales");
  const [rango, setRango] = useState<RangoNombre | "medida">("esta_semana");
  const [medida, setMedida] = useState<Periodo | null>(null);
  const hoy = hoyBogota();
  const p: Periodo | null = !inicio.data ? null : rango === "medida" ? medida : rangoDe(rango, hoy, inicio.data.frecuencia);
  const valido = !!p && rangoValido(p);

  return (
    <Page>
      <PageHeader icon={<BarChart3 className="h-5 w-5" />} title={t("hr.rep.titulo")} subtitle={t("hr.rep.sub")} />
      {inicio.isLoading ? <CargandoAjuste /> : inicio.isError || !inicio.data || !user ? (
        <FalloAjuste texto={t("hr.rep.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void inicio.refetch()} />
      ) : (
        <div className="mt-2 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Pildora<Vista> etiqueta={t("hr.rep.titulo")} valor={vista} onCambio={setVista}
              fichas={[...TIPOS.map((k) => ({ k: k as Vista, etq: t(`hr.rep.r.${k}` as TranslationKey) })),
                ...(inicio.data.puedo_enviar ? [{ k: "programados" as Vista, etq: t("hr.rep.r.programados"), n: inicio.data.programados.length || null }] : [])]} />
            {vista !== "programados" && (
              <div className="flex flex-wrap items-center gap-2">
                <select className={SELECTOR_AJUSTE} aria-label={t("hr.rep.rango")} value={rango}
                  onChange={(e) => { const v = e.target.value as RangoNombre | "medida"; if (v === "medida" && p) setMedida(p); setRango(v); }}>
                  {RANGOS.map((r) => <option key={r} value={r}>{t(`hr.rep.rg.${r}` as TranslationKey)}</option>)}
                  <option value="medida">{t("hr.rep.rg.medida")}</option>
                </select>
                {rango === "medida" && medida ? (
                  <>
                    <input type="date" className={CAMPO_AJUSTE} aria-label={t("hr.rep.desde")} value={medida.desde} max={medida.hasta}
                      onChange={(e) => e.target.value && setMedida({ ...medida, desde: e.target.value })} />
                    <input type="date" className={CAMPO_AJUSTE} aria-label={t("hr.rep.hasta")} value={medida.hasta} min={medida.desde} max={hoy}
                      onChange={(e) => e.target.value && setMedida({ ...medida, hasta: e.target.value })} />
                  </>
                ) : p && <span className="text-sm tabular-nums text-muted-foreground">{rangoEnTexto(p, language)}</span>}
              </div>
            )}
          </div>
          {vista === "programados" ? <Programados inicio={inicio.data} />
            : !valido ? <VacioArgos>{t("hr.rep.rangoMalo", { n: MAX_DIAS })}</VacioArgos>
            : <UnReporte tipo={vista} periodo={p!} inicio={inicio.data} yo={user.id} />}
        </div>
      )}
    </Page>
  );
}

// ── Un reporte: números, barras y tabla ─────────────────────────────────────────
function UnReporte({ tipo, periodo, inicio, yo }: { tipo: TipoReporte; periodo: Periodo; inicio: InicioReportes; yo: string }) {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const datos = useReporteHoras(periodo);
  const [quien, setQuien] = useState<Quien>("todos");
  const [elegidas, setElegidas] = useState<Set<string>>(new Set());
  const [agrupar, setAgrupar] = useState<Agrupar>("dia");
  const [ocultas, setOcultas] = useState<Record<TipoReporte, string[]>>({ totales: [], debe: [], actividad: [] });
  const [enviando, setEnviando] = useState(false);
  const [programando, setProgramando] = useState(false);
  const tx = useMemo(() => textosDe(t), [t]);

  const hayOtros = (datos.data?.personas ?? []).some((x) => x.user_id !== yo);
  const filtrados: DatosReporte | null = useMemo(() => {
    if (!datos.data) return null;
    const pasa = (u: string) => !hayOtros || quien === "todos" || (quien === "yo" ? u === yo : elegidas.size === 0 || elegidas.has(u));
    return { ...datos.data, personas: datos.data.personas.filter((x) => pasa(x.user_id)), dias: datos.data.dias.filter((d) => pasa(d.user_id)) };
  }, [datos.data, quien, elegidas, yo, hayOtros]);
  const entera = useMemo(() => (filtrados ? armarReporte(tipo, filtrados, tx, { agrupar, idioma: language }) : null), [filtrados, tipo, tx, agrupar, language]);
  const tabla = useMemo(() => (filtrados ? armarReporte(tipo, filtrados, tx, { agrupar, idioma: language, ocultas: ocultas[tipo] }) : null), [filtrados, tipo, tx, agrupar, language, ocultas]);

  if (datos.isLoading) return <CargandoAjuste />;
  if (datos.isError || !tabla || !entera || !filtrados) return <FalloAjuste texto={t("hr.rep.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void datos.refetch()} />;

  const titulo = t(`hr.rep.r.${tipo}` as TranslationKey);
  const uids = !hayOtros || quien === "todos" ? null : quien === "yo" ? [yo] : elegidas.size ? [...elegidas] : null;
  const fallo = (e: unknown) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" });
  const alternarColumna = (k: string) => setOcultas((o) => ({ ...o, [tipo]: o[tipo].includes(k) ? o[tipo].filter((x) => x !== k) : [...o[tipo], k] }));
  const vacio = tabla.filas.length === 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {hayOtros && (
            <Pildora<Quien> etiqueta={t("hr.rep.quien")} valor={quien === "elegidas" ? null : quien} onCambio={setQuien}
              fichas={[{ k: "yo", etq: t("hr.rep.yo") }, { k: "todos", etq: t("hr.rep.todos") }]} />
          )}
          {hayOtros && (
            <Popover>
              <PopoverTrigger asChild>
                <Button variant={quien === "elegidas" && elegidas.size ? "secondary" : "ghost"} size="sm" className={cn(BOTON, "gap-1.5")}>
                  <Users className="h-3.5 w-3.5" />{quien === "elegidas" && elegidas.size ? t("hr.rep.nPersonas", { n: elegidas.size }) : t("hr.rep.personas")}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-80 p-3">
                <ElegirPersonas gente={datos.data!.personas} elegidas={elegidas}
                  onCambio={(s) => { setElegidas(s); setQuien(s.size ? "elegidas" : "todos"); }} />
              </PopoverContent>
            </Popover>
          )}
          {tipo !== "totales" && (
            <Pildora<Agrupar> etiqueta={t("hr.rep.agrupar")} valor={agrupar} onCambio={setAgrupar}
              fichas={[{ k: "dia", etq: t("hr.rep.porDia") }, { k: "persona", etq: t("hr.rep.porPersona") }]} />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {inicio.puedo_enviar && (
            <>
              <Button variant="ghost" size="sm" className={cn(BOTON, "gap-1.5")} disabled={vacio} onClick={() => setEnviando(true)}><Send className="h-3.5 w-3.5" />{t("hr.rep.enviar")}</Button>
              <Button variant="ghost" size="sm" className={cn(BOTON, "gap-1.5")} onClick={() => setProgramando(true)}><CalendarClock className="h-3.5 w-3.5" />{t("hr.rep.programar")}</Button>
            </>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className={cn(BOTON, "gap-1.5")} disabled={vacio}><Download className="h-3.5 w-3.5" />{t("hr.rep.exportar")}</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => void bajarExcel(tabla, tipo, periodo).catch(fallo)}>{t("hr.rep.f.excel")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => bajarCsv(aCsv(tabla), tipo, periodo)}>{t("hr.rep.f.csv")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void bajarPdf(tabla, tipo, periodo, titulo, rangoEnTexto(periodo, language)).catch(fallo)}>{t("hr.rep.f.pdf")}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className={BOTON_ICONO} aria-label={t("hr.rep.columnas")} title={t("hr.rep.columnas")}><Columns3 className="h-4 w-4" /></button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
              {entera.columnas.slice(1).filter((c) => !c.k.startsWith("d:")).map((c) => (
                <DropdownMenuCheckboxItem key={c.k} checked={!ocultas[tipo].includes(c.k)} onCheckedChange={() => alternarColumna(c.k)} onSelect={(e) => e.preventDefault()}>
                  {c.etq}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <FranjaNumeros etiqueta={titulo} casillas={tabla.numeros} />

      {vacio ? <VacioArgos>{t("hr.rep.vacio")}</VacioArgos> : (
        <>
          {tabla.barras.length > 1 && tabla.barras.length <= 31 && <Barras titulo={t(tipo === "totales" ? "hr.rep.barrasPersona" : "hr.rep.barrasDia")} barras={tabla.barras} />}
          <TablaDeReporte tabla={tabla} titulo={titulo} />
          {tipo === "totales" && entera.columnas.every((c) => !c.k.startsWith("d:")) && <p className="text-xs text-muted-foreground">{t("hr.rep.sinDias")}</p>}
          {tipo === "debe" && <p className="text-xs text-muted-foreground">{t(filtrados.gestor ? "hr.rep.notaDebe" : "hr.rep.notaSinMontos")}</p>}
        </>
      )}

      {enviando && <DialogoEnviar onCerrar={() => setEnviando(false)} tipo={tipo} periodo={periodo} uids={uids} titulo={titulo} />}
      {programando && <DialogoProgramar onCerrar={() => setProgramando(false)} base={{ reporte: tipo, uids, rango: "semana_pasada" }} />}
    </div>
  );
}

function Barras({ titulo, barras }: { titulo: string; barras: TablaReporte["barras"] }) {
  const tope = Math.max(1, ...barras.map((b) => b.seg));
  return (
    <Tramo titulo={titulo}>
      <ul className={cn(PANEL, "flex flex-col gap-1.5 px-4 py-3")}>
        {barras.map((b) => (
          <li key={b.k} className="flex items-center gap-3 text-xs">
            <span className="w-32 shrink-0 truncate text-muted-foreground sm:w-44">{b.etq}</span>
            <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-foreground/[0.07]">
              <span className="block h-full rounded-full bg-foreground/60" style={{ width: `${Math.max(1, (b.seg / tope) * 100)}%` }} />
            </span>
            <span className="w-24 shrink-0 text-right tabular-nums">{horasDe(b.seg)}</span>
          </li>
        ))}
      </ul>
    </Tramo>
  );
}

function TablaDeReporte({ tabla, titulo }: { tabla: TablaReporte; titulo: string }) {
  const celda = (i: number) => cn("whitespace-nowrap px-3 py-2", i === 0 ? "sticky left-0 bg-background text-left" : tabla.columnas[i]?.num ? "text-right tabular-nums" : "text-left");
  const conGrupos = tabla.filas.some((x) => x.grupo);
  return (
    <div className={PANEL}>
      <Table aria-label={titulo}>
        <TableHeader>
          <TableRow className="text-xs hover:bg-transparent">
            {tabla.columnas.map((c, i) => <TableHead key={c.k} className={cn(celda(i), "h-auto font-medium")}>{c.etq}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {tabla.filas.map((f) => (
            <TableRow key={f.k} className={cn("hover:bg-transparent", f.grupo && "font-semibold")}>
              {f.celdas.map((c, i) => <TableCell key={i} className={cn(celda(i), !f.grupo && i === 0 && conGrupos && "pl-7")}>{c.t}</TableCell>)}
            </TableRow>
          ))}
        </TableBody>
        {tabla.totales && (
          <TableFooter className="bg-transparent">
            <TableRow className="font-semibold hover:bg-transparent">
              {tabla.totales.map((c, i) => <TableCell key={i} className={celda(i)}>{c.t}</TableCell>)}
            </TableRow>
          </TableFooter>
        )}
      </Table>
    </div>
  );
}

// ── Enviar ahora ────────────────────────────────────────────────────────────────
function CamposDeCorreo({ correos, setCorreos, mensaje, setMensaje, formato, setFormato }: {
  correos: string; setCorreos: (s: string) => void; mensaje: string; setMensaje: (s: string) => void; formato: FormatoEnvio; setFormato: (f: FormatoEnvio) => void;
}) {
  const { t } = useLanguage();
  return (
    <>
      <label className="grid gap-1 text-sm">
        <span className="font-medium">{t("hr.rep.d.correos")}</span>
        <input className={cn(CAMPO_AJUSTE, "w-full")} value={correos} onChange={(e) => setCorreos(e.target.value)} placeholder={t("hr.rep.d.correosEj")} />
        <span className="text-xs text-muted-foreground">{t("hr.rep.d.correosNota")}</span>
      </label>
      <label className="grid gap-1 text-sm">
        <span className="font-medium">{t("hr.rep.d.mensaje")}</span>
        <textarea className={cn(CAMPO_AJUSTE, "h-20 w-full resize-none py-2")} maxLength={1000} value={mensaje} onChange={(e) => setMensaje(e.target.value)} />
      </label>
      <label className="grid gap-1 text-sm">
        <span className="font-medium">{t("hr.rep.d.archivo")}</span>
        <select className={cn(SELECTOR_AJUSTE, "w-full")} value={formato} onChange={(e) => setFormato(e.target.value as FormatoEnvio)}>
          <option value="csv">{t("hr.rep.f.csv")}</option>
          <option value="pdf">{t("hr.rep.f.pdf")}</option>
        </select>
      </label>
    </>
  );
}

function DialogoEnviar({ onCerrar, tipo, periodo, uids, titulo }: { onCerrar: () => void; tipo: TipoReporte; periodo: Periodo; uids: string[] | null; titulo: string }) {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const enviar = useEnviarReporte();
  const [correos, setCorreos] = useState(""); const [mensaje, setMensaje] = useState(""); const [formato, setFormato] = useState<FormatoEnvio>("csv");
  const lista = correosValidos(correos);
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onCerrar(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("hr.rep.d.enviarTitulo", { r: titulo })}</DialogTitle>
          <DialogDescription>{t(uids ? "hr.rep.d.enviarSubFiltro" : "hr.rep.d.enviarSub", { f: rangoEnTexto(periodo, language) })}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3"><CamposDeCorreo {...{ correos, setCorreos, mensaje, setMensaje, formato, setFormato }} /></div>
        <DialogFooter>
          <Button variant="ghost" onClick={onCerrar}>{t("common.cancel")}</Button>
          <Button className="gap-2" disabled={!lista || enviar.isPending}
            onClick={() => enviar.mutate({ reporte: tipo, desde: periodo.desde, hasta: periodo.hasta, uids, correos: lista!, mensaje, formato }, {
              onSuccess: () => { toast({ title: t("hr.rep.d.enviado") }); onCerrar(); },
              onError: () => toast({ title: t("hr.planilla.noSePudo"), description: t("hr.rep.d.noSalio"), variant: "destructive" }),
            })}>
            {enviar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{t("hr.rep.enviar")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Programar ───────────────────────────────────────────────────────────────────
function DialogoProgramar({ onCerrar, base, editando }: {
  onCerrar: () => void; base?: { reporte: TipoReporte; uids: string[] | null; rango: RangoNombre }; editando?: ReporteProgramado;
}) {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const guardar = useProgramarReporte();
  const [reporte, setReporte] = useState<TipoReporte>(editando?.reporte ?? base?.reporte ?? "totales");
  const [nombre, setNombre] = useState(editando?.nombre ?? "");
  const [correos, setCorreos] = useState((editando?.correos ?? []).join(", "));
  const [mensaje, setMensaje] = useState(editando?.mensaje ?? "");
  const [formato, setFormato] = useState<FormatoEnvio>(editando?.formato ?? "csv");
  const [rango, setRango] = useState<RangoNombre>(editando?.rango ?? base?.rango ?? "semana_pasada");
  const [cada, setCada] = useState<CadaCuanto>(editando?.frecuencia ?? "semanal");
  const [diaSemana, setDiaSemana] = useState(editando?.dia_semana ?? 1);
  const [diaMes, setDiaMes] = useState(editando?.dia_mes ?? 1);
  const [hora, setHora] = useState(editando?.hora ?? 8);
  const uids = editando ? editando.uids : base?.uids ?? null;
  const lista = correosValidos(correos);
  const nombreFinal = nombre.trim() || t(`hr.rep.r.${reporte}` as TranslationKey);

  const alGuardar = () => {
    const r: ProgramadoNuevo = {
      id: editando?.id ?? null, reporte, nombre: nombreFinal, correos: lista!, mensaje, formato, rango, frecuencia: cada,
      dia_semana: diaSemana, dia_mes: diaMes, hora, uids, activo: editando?.activo ?? true,
    };
    guardar.mutate(r, {
      onSuccess: () => { toast({ title: t("hr.rep.d.programado") }); onCerrar(); },
      onError: (e) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" }),
    });
  };
  const elegir = "grid gap-1 text-sm";

  return (
    <Dialog open onOpenChange={(v) => { if (!v) onCerrar(); }}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t(editando ? "hr.rep.d.editarTitulo" : "hr.rep.d.programarTitulo")}</DialogTitle>
          <DialogDescription>{t(uids ? "hr.rep.d.programarSubFiltro" : "hr.rep.d.programarSub", { n: uids?.length ?? 0 })}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className={elegir}>
              <span className="font-medium">{t("hr.rep.d.reporte")}</span>
              <select className={cn(SELECTOR_AJUSTE, "w-full")} value={reporte} onChange={(e) => setReporte(e.target.value as TipoReporte)}>
                {TIPOS.map((k) => <option key={k} value={k}>{t(`hr.rep.r.${k}` as TranslationKey)}</option>)}
              </select>
            </label>
            <label className={elegir}>
              <span className="font-medium">{t("hr.rep.rango")}</span>
              <select className={cn(SELECTOR_AJUSTE, "w-full")} value={rango} onChange={(e) => setRango(e.target.value as RangoNombre)}>
                {RANGOS.map((r) => <option key={r} value={r}>{t(`hr.rep.rg.${r}` as TranslationKey)}</option>)}
              </select>
            </label>
          </div>
          <label className={elegir}>
            <span className="font-medium">{t("hr.rep.d.nombre")}</span>
            <input className={cn(CAMPO_AJUSTE, "w-full")} maxLength={80} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={nombreFinal} />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className={elegir}>
              <span className="font-medium">{t("hr.rep.d.cada")}</span>
              <select className={cn(SELECTOR_AJUSTE, "w-full")} value={cada} onChange={(e) => setCada(e.target.value as CadaCuanto)}>
                {(["diario", "semanal", "mensual"] as CadaCuanto[]).map((c) => <option key={c} value={c}>{t(`hr.rep.cada.${c}` as TranslationKey)}</option>)}
              </select>
            </label>
            {cada === "semanal" && (
              <label className={elegir}>
                <span className="font-medium">{t("hr.rep.d.dia")}</span>
                <select className={cn(SELECTOR_AJUSTE, "w-full capitalize")} value={diaSemana} onChange={(e) => setDiaSemana(Number(e.target.value))}>
                  {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{diaDeSemana(n, language)}</option>)}
                </select>
              </label>
            )}
            {cada === "mensual" && (
              <label className={elegir}>
                <span className="font-medium">{t("hr.rep.d.diaMes")}</span>
                <select className={cn(SELECTOR_AJUSTE, "w-full")} value={diaMes} onChange={(e) => setDiaMes(Number(e.target.value))}>
                  {Array.from({ length: 28 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            )}
            <label className={elegir}>
              <span className="font-medium">{t("hr.rep.d.hora")}</span>
              <select className={cn(SELECTOR_AJUSTE, "w-full")} value={hora} onChange={(e) => setHora(Number(e.target.value))}>
                {Array.from({ length: 24 }, (_, i) => i).map((n) => <option key={n} value={n}>{horaDelDia(n, language)}</option>)}
              </select>
            </label>
          </div>
          <p className="text-xs text-muted-foreground">{t("hr.rep.d.horaNota")}</p>
          <CamposDeCorreo {...{ correos, setCorreos, mensaje, setMensaje, formato, setFormato }} />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onCerrar}>{t("common.cancel")}</Button>
          <Button className="gap-2" disabled={!lista || guardar.isPending} onClick={alGuardar}>
            {guardar.isPending && <Loader2 className="h-4 w-4 animate-spin" />}{t(editando ? "common.save" : "hr.rep.programar")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Programados({ inicio }: { inicio: InicioReportes }) {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const quitar = useQuitarProgramado();
  const guardar = useProgramarReporte();
  const [editando, setEditando] = useState<ReporteProgramado | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const fallo = (e: unknown) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" });
  const cuando = (r: ReporteProgramado) => {
    const h = horaDelDia(r.hora, language);
    return r.frecuencia === "diario" ? t("hr.rep.cuando.diario", { h })
      : r.frecuencia === "semanal" ? t("hr.rep.cuando.semanal", { d: diaDeSemana(r.dia_semana, language), h })
      : t("hr.rep.cuando.mensual", { d: r.dia_mes, h });
  };
  const fecha = (iso: string) => new Intl.DateTimeFormat(language, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Bogota" }).format(new Date(iso));

  return (
    <Tramo titulo={t("hr.rep.p.titulo")} derecha={<Button size="sm" className={cn(BOTON, "gap-1.5")} onClick={() => setNuevo(true)}><CalendarClock className="h-3.5 w-3.5" />{t("hr.rep.programar")}</Button>}>
      {inicio.programados.length === 0 ? <VacioArgos icono={<CalendarClock className="h-5 w-5" />}>{t("hr.rep.p.vacio")}</VacioArgos> : (
        <div className={cn(PANEL, FILAS)}>
          {inicio.programados.map((r) => (
            <Fila key={r.id} sinCara nombre={r.nombre}
              sub={`${t(`hr.rep.r.${r.reporte}` as TranslationKey)} · ${t(`hr.rep.rg.${r.rango}` as TranslationKey)}`}
              medio={<span className="block truncate text-sm text-muted-foreground">{cuando(r)} · {t(r.correos.length === 1 ? "hr.rep.p.correo" : "hr.rep.p.correos", { n: r.correos.length })}{r.uids ? ` · ${t("hr.rep.nPersonas", { n: r.uids.length })}` : ""}</span>}
              derecha={
                <span className="flex shrink-0 items-center gap-2">
                  {r.ultimo_error ? <Chip tono={PASTILLA.aviso}>{t("hr.rep.p.fallo")}</Chip>
                    : r.activo ? <Chip>{t("hr.rep.p.proximo", { f: fecha(r.proxima_at) })}</Chip> : <Chip>{t("hr.rep.p.pausado")}</Chip>}
                  <Button variant="ghost" size="sm" className={BOTON} disabled={guardar.isPending}
                    onClick={() => guardar.mutate({ ...r, activo: !r.activo }, { onError: fallo })}>{t(r.activo ? "hr.rep.p.pausar" : "hr.rep.p.reanudar")}</Button>
                  <button type="button" className={BOTON_ICONO} aria-label={t("common.edit")} onClick={() => setEditando(r)}><Pencil className="h-4 w-4" /></button>
                  <button type="button" className={BOTON_ICONO} aria-label={t("common.delete")} disabled={quitar.isPending}
                    onClick={() => quitar.mutate(r.id, { onError: fallo })}><Trash2 className="h-4 w-4" /></button>
                </span>
              } />
          ))}
        </div>
      )}
      {nuevo && <DialogoProgramar onCerrar={() => setNuevo(false)} />}
      {editando && <DialogoProgramar onCerrar={() => setEditando(null)} editando={editando} />}
    </Tramo>
  );
}
