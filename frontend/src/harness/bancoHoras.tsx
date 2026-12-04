// MUESTRA del área «Horarios y horas» (Alvaro, 04/12/2026; propuesta en docs/horarios-y-horas.md).
// /harness.html?ver=horas[&t=horarios|hoy|raros|planilla|ausencias|mis-horas|conexion][&tema=claro]
// Solo pantallas con datos inventados de una empresa de prueba (Northwind): nada lee ni escribe
// la base. Sirve para que el dueño vea y apruebe el área antes de construirla.
import { Fragment, useState, type ReactNode } from "react";
import {
  CalendarClock, Clock, AlertCircle, Wallet, Palmtree, User, PlugZap, Check, X, Pencil,
  ChevronDown, ChevronRight, Download, Lock, Plus, ArrowLeftRight, Hand, Copy, Bell,
} from "lucide-react";
import { SubtabNav, SubtabNavItem } from "@/components/ui/subtab-nav";
import { cn } from "@/lib/utils";

type Pestana = "horarios" | "hoy" | "raros" | "planilla" | "ausencias" | "mis-horas" | "conexion";
const PESTANAS: Array<{ id: Pestana; nombre: string; icono: typeof Clock }> = [
  { id: "horarios", nombre: "Horarios", icono: CalendarClock },
  { id: "hoy", nombre: "Hoy", icono: Clock },
  { id: "raros", nombre: "Días raros", icono: AlertCircle },
  { id: "planilla", nombre: "Planilla", icono: Wallet },
  { id: "ausencias", nombre: "Ausencias", icono: Palmtree },
  { id: "mis-horas", nombre: "Mis horas", icono: User },
  { id: "conexion", nombre: "Conexión", icono: PlugZap },
];

const COLOR = ["bg-sky-600", "bg-emerald-600", "bg-violet-600", "bg-amber-600", "bg-rose-600", "bg-teal-600", "bg-indigo-600"];
const iniciales = (n: string) => n.split(" ").slice(0, 2).map((p) => p[0]).join("");
function Cara({ nombre, i }: { nombre: string; i: number }) {
  return <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white", COLOR[i % COLOR.length])}>{iniciales(nombre)}</span>;
}

type Tono = "bien" | "aviso" | "mal" | "neutro" | "info";
const TONO: Record<Tono, string> = {
  bien: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  aviso: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  mal: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  neutro: "bg-foreground/[0.07] text-muted-foreground",
  info: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
};
function Etiqueta({ tono, children }: { tono: Tono; children: ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", TONO[tono])}>{children}</span>;
}
function Boton({ children, fuerte, onClick, className }: { children: ReactNode; fuerte?: boolean; onClick?: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} className={cn(
      "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium transition-colors",
      fuerte ? "bg-foreground text-background hover:bg-foreground/85" : "bg-foreground/[0.07] text-foreground hover:bg-foreground/[0.12]",
      className,
    )}>{children}</button>
  );
}
function Titulo({ children, extra }: { children: ReactNode; extra?: ReactNode }) {
  return (
    <div className="mb-2 mt-6 flex items-center justify-between gap-3 first:mt-0">
      <h2 className="text-sm font-medium text-muted-foreground">{children}</h2>
      {extra}
    </div>
  );
}
function Fila({ children, className, onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return <div onClick={onClick} className={cn("flex items-center gap-3 border-b border-border/50 py-2.5 text-sm last:border-b-0", onClick && "cursor-pointer", className)}>{children}</div>;
}

// ── Datos de ejemplo ────────────────────────────────────────────────────────
const GENTE = ["Laura Méndez", "Andrés Rojas", "Camila Torres", "Julián Vega", "Sofía Herrera", "Mateo Castillo", "Valeria Ríos"];
const DIAS = ["Lun 1", "Mar 2", "Mié 3", "Jue 4", "Vie 5", "Sáb 6", "Dom 7"];
type Celda = { t: string; movido?: boolean; libre?: boolean; ausencia?: string };
const SEMANA: Celda[][] = [
  [{ t: "8–4" }, { t: "8–4" }, { t: "8–4" }, { t: "8–4" }, { t: "8–4" }, { t: "", libre: true }, { t: "", libre: true }],
  [{ t: "4–12" }, { t: "4–12" }, { t: "8–4", movido: true }, { t: "4–12" }, { t: "4–12" }, { t: "4–12" }, { t: "", libre: true }],
  [{ t: "10–7" }, { t: "10–7" }, { t: "10–7" }, { t: "", ausencia: "Vacaciones" }, { t: "", ausencia: "Vacaciones" }, { t: "", libre: true }, { t: "", libre: true }],
  [{ t: "Flexible" }, { t: "Flexible" }, { t: "Flexible" }, { t: "Flexible" }, { t: "Flexible" }, { t: "", libre: true }, { t: "", libre: true }],
  [{ t: "8–4 o 4–12" }, { t: "8–4 o 4–12" }, { t: "8–4 o 4–12" }, { t: "8–4 o 4–12" }, { t: "8–4 o 4–12" }, { t: "8–4 o 4–12" }, { t: "8–4 o 4–12" }],
  [{ t: "9–6" }, { t: "9–6" }, { t: "9–6" }, { t: "9–6" }, { t: "12–9", movido: true }, { t: "", libre: true }, { t: "", libre: true }],
  [{ t: "8–4" }, { t: "", ausencia: "Incapacidad" }, { t: "8–4" }, { t: "8–4" }, { t: "8–4" }, { t: "8–12" }, { t: "", libre: true }],
];
const TIPO = ["Fijo", "Fijo", "Fijo", "Full flexible", "Elige entre varios", "Fijo", "Fijo"];

// ── Pestañas ────────────────────────────────────────────────────────────────
function Horarios() {
  const [pedidos, setPedidos] = useState([
    { id: 1, quien: 1, icono: ArrowLeftRight, texto: "Quiere cambiar el sábado 6 con Valeria Ríos", detalle: "Valeria ya aceptó" },
    { id: 2, quien: 5, icono: Pencil, texto: "Pide entrar a las 12 el viernes 5", detalle: "«Cita médica en la mañana»" },
    { id: 3, quien: 0, icono: Hand, texto: "Quiere tomar el turno libre del domingo 7, 8–4", detalle: "Turno publicado por Laura" },
  ]);
  return (
    <>
      <Titulo extra={<div className="flex gap-2"><Boton><Plus className="h-3.5 w-3.5" />Turno libre</Boton><Boton fuerte><Bell className="h-3.5 w-3.5" />Publicar semana</Boton></div>}>
        Semana del 1 al 7 de diciembre · cambios sin publicar: 2
      </Titulo>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="py-2 pr-3 font-medium">Persona</th>
              {DIAS.map((d) => <th key={d} className={cn("px-1 py-2 text-center font-medium")}>{d}</th>)}
            </tr>
          </thead>
          <tbody>
            {GENTE.map((p, i) => (
              <tr key={p}>
                <td className="border-b border-border/50 py-2 pr-3">
                  <div className="flex items-center gap-2.5"><Cara nombre={p} i={i} /><div><div className="font-medium">{p}</div><div className="text-xs text-muted-foreground">{TIPO[i]}</div></div></div>
                </td>
                {SEMANA[i].map((c, j) => (
                  <td key={j} className="border-b border-border/50 px-1 py-2 text-center">
                    {c.ausencia ? <Etiqueta tono="info">{c.ausencia}</Etiqueta>
                      : c.libre ? <span className="text-xs text-muted-foreground/60">Libre</span>
                      : <span className={cn("inline-flex h-7 min-w-[64px] items-center justify-center rounded-full px-2 text-xs font-medium",
                          c.movido ? "bg-amber-500/15 text-amber-700 ring-1 ring-amber-500/40 dark:text-amber-300" : "bg-foreground/[0.06]")}>
                          {c.t}{c.movido && <span className="ml-1 h-1.5 w-1.5 rounded-full bg-amber-500" />}
                        </span>}
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <td className="py-2 pr-3 text-xs font-medium text-muted-foreground">Turnos libres</td>
              <td colSpan={6} />
              <td className="px-1 py-2 text-center"><span className="inline-flex h-7 items-center rounded-full border border-dashed border-foreground/30 px-2 text-xs">8–4 · falta 1</span></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">El punto naranja es un cambio solo de esta semana; el horario normal de la persona no cambia.</p>

      <Titulo>Pedidos por aprobar ({pedidos.length})</Titulo>
      {pedidos.length === 0 && <p className="py-4 text-sm text-muted-foreground">No hay pedidos pendientes.</p>}
      {pedidos.map((x) => (
        <Fila key={x.id}>
          <Cara nombre={GENTE[x.quien]} i={x.quien} />
          <div className="min-w-0 flex-1"><div className="font-medium">{GENTE[x.quien]}</div><div className="flex items-center gap-1.5 text-muted-foreground"><x.icono className="h-3.5 w-3.5" />{x.texto} · {x.detalle}</div></div>
          <Boton onClick={() => setPedidos((ps) => ps.filter((p) => p.id !== x.id))}><X className="h-3.5 w-3.5" />Rechazar</Boton>
          <Boton fuerte onClick={() => setPedidos((ps) => ps.filter((p) => p.id !== x.id))}><Check className="h-3.5 w-3.5" />Aprobar</Boton>
        </Fila>
      ))}
    </>
  );
}

function Hoy() {
  const filas: Array<{ i: number; horario: string; entro: string; estado: ReactNode; horas: string }> = [
    { i: 0, horario: "8:00–4:00", entro: "7:56", estado: <Etiqueta tono="bien">Trabajando</Etiqueta>, horas: "5 h 10" },
    { i: 4, horario: "8:00–4:00 (eligió)", entro: "8:03", estado: <Etiqueta tono="info">En comida · quedan 12 min</Etiqueta>, horas: "4 h 40" },
    { i: 5, horario: "9:00–6:00", entro: "9:18", estado: <Etiqueta tono="aviso">Tarde · 18 min</Etiqueta>, horas: "3 h 55" },
    { i: 3, horario: "Flexible · máx. 8 h", entro: "10:30", estado: <Etiqueta tono="bien">Trabajando</Etiqueta>, horas: "2 h 45" },
    { i: 6, horario: "8:00–4:00", entro: "—", estado: <Etiqueta tono="mal">No ha llegado</Etiqueta>, horas: "—" },
    { i: 2, horario: "Vacaciones", entro: "—", estado: <Etiqueta tono="neutro">De vacaciones</Etiqueta>, horas: "—" },
    { i: 1, horario: "4:00–12:00", entro: "—", estado: <Etiqueta tono="neutro">Entra a las 4:00</Etiqueta>, horas: "—" },
  ];
  return (
    <>
      <Titulo>Jueves 4 de diciembre · 1:15 p. m.</Titulo>
      <div className="hidden grid-cols-[1fr_150px_70px_190px_70px] gap-3 pb-1 text-xs text-muted-foreground sm:grid"><span>Persona</span><span>Horario</span><span>Entró</span><span>Ahora</span><span className="text-right">Llevan</span></div>
      {filas.map((f) => (
        <Fila key={f.i} className="sm:grid sm:grid-cols-[1fr_150px_70px_190px_70px]">
          <div className="flex min-w-0 items-center gap-2.5"><Cara nombre={GENTE[f.i]} i={f.i} /><span className="truncate font-medium">{GENTE[f.i]}</span></div>
          <span className="text-muted-foreground">{f.horario}</span>
          <span className="tabular-nums">{f.entro}</span>
          <span>{f.estado}</span>
          <span className="text-right tabular-nums">{f.horas}</span>
        </Fila>
      ))}
      <p className="mt-3 text-xs text-muted-foreground">Es la misma información de Argos, en lista. Los avisos en vivo de Argos siguen igual.</p>
    </>
  );
}

function DiasRaros() {
  const [casos, setCasos] = useState([
    { id: 1, i: 0, dia: "Mié 3", motivo: "Trabajó después de su hora", detalle: "Salió a las 6:10 p. m. · 2 h 10 de más", tono: "aviso" as Tono, extra: true },
    { id: 2, i: 1, dia: "Mar 2", motivo: "Olvidó marcar salida", detalle: "La salida quedó abierta; Maven la cerró a las 12:00 a. m. por inactividad", tono: "mal" as Tono },
    { id: 3, i: 3, dia: "Semana", motivo: "Pasó su máximo semanal", detalle: "46 h de 44 h · 2 h por aprobar", tono: "aviso" as Tono, extra: true },
    { id: 4, i: 5, dia: "Lun 1", motivo: "Reclamó un día", detalle: "«Ese día sí trabajé hasta las 7, se me cayó el internet a las 5»", tono: "info" as Tono },
    { id: 5, i: 6, dia: "Sáb 6", motivo: "Abandonó el turno", detalle: "Entró 8:02 y salió 9:40 · mínimo del turno: 3 h", tono: "mal" as Tono },
    { id: 6, i: 4, dia: "Mié 3", motivo: "Mucho tiempo sin pantalla", detalle: "48 min sin compartir pantalla en Cowork", tono: "aviso" as Tono },
  ]);
  const [rechazando, setRechazando] = useState<number | null>(null);
  const quitar = (id: number) => { setCasos((cs) => cs.filter((c) => c.id !== id)); setRechazando(null); };
  return (
    <>
      <Titulo>Solo llegan los días que necesitan que alguien decida ({casos.length})</Titulo>
      {casos.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Todo al día. No hay días por revisar.</p>}
      {casos.map((c) => (
        <div key={c.id} className="border-b border-border/50 py-3 last:border-b-0">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Cara nombre={GENTE[c.i]} i={c.i} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{GENTE[c.i]}</span><span className="text-muted-foreground">· {c.dia}</span><Etiqueta tono={c.tono}>{c.motivo}</Etiqueta></div>
              <div className="text-muted-foreground">{c.detalle}</div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Boton onClick={() => quitar(c.id)}><Check className="h-3.5 w-3.5" />Bien</Boton>
              <Boton onClick={() => quitar(c.id)}>Tarde</Boton>
              {c.extra && <Boton fuerte onClick={() => quitar(c.id)}>Aprobar extra</Boton>}
              <Boton onClick={() => quitar(c.id)}><Pencil className="h-3.5 w-3.5" />Corregir</Boton>
              <Boton onClick={() => setRechazando(c.id)}><X className="h-3.5 w-3.5" />Rechazar horas</Boton>
            </div>
          </div>
          {rechazando === c.id && (
            <div className="ml-11 mt-2 flex flex-wrap items-center gap-2">
              <input autoFocus placeholder="Motivo (lo verá la persona)" className="h-8 min-w-[260px] flex-1 rounded-full bg-foreground/[0.06] px-3 text-sm outline-none focus:ring-1 focus:ring-foreground/30" />
              <Boton fuerte onClick={() => quitar(c.id)}>Rechazar con motivo</Boton>
              <Boton onClick={() => setRechazando(null)}>Cancelar</Boton>
            </div>
          )}
        </div>
      ))}
    </>
  );
}

type FilaPlanilla = { i: number; tipo: string; normales: string; extra: string; feriado: string; ausencias: string; bonos: string; ajuste: string; total: string; moneda: "USD" | "COP" };
const PLANILLA: FilaPlanilla[] = [
  { i: 0, tipo: "Por hora · $4,50", normales: "80 h", extra: "2 h", feriado: "8 h", ausencias: "—", bonos: "—", ajuste: "—", total: "$441,00", moneda: "USD" },
  { i: 1, tipo: "Por hora · $4,00", normales: "78 h", extra: "—", feriado: "—", ausencias: "—", bonos: "$30,00", ajuste: "+$8,00", total: "$350,00", moneda: "USD" },
  { i: 2, tipo: "Sueldo fijo", normales: "56 h de 64", extra: "—", feriado: "—", ausencias: "Vacaciones 2 d", bonos: "—", ajuste: "—", total: "$1.800.000", moneda: "COP" },
  { i: 3, tipo: "Por hora · $5,00", normales: "88 h", extra: "2 h por aprobar", feriado: "—", ausencias: "—", bonos: "—", ajuste: "—", total: "$440,00", moneda: "USD" },
  { i: 4, tipo: "Fijo + extra", normales: "80 h", extra: "4 h", feriado: "—", ausencias: "—", bonos: "—", ajuste: "—", total: "$2.045.000", moneda: "COP" },
  { i: 5, tipo: "Sueldo fijo", normales: "70 h de 72", extra: "—", feriado: "—", ausencias: "—", bonos: "—", ajuste: "−$12.500", total: "$1.987.500", moneda: "COP" },
  { i: 6, tipo: "Por hora · $4,50", normales: "62 h", extra: "—", feriado: "—", ausencias: "Incapacidad 1 d", bonos: "—", ajuste: "—", total: "$315,00", moneda: "USD" },
];
const PASOS = ["Abierta", "En revisión", "Aprobada", "Congelada"];
function Planilla() {
  const [paso, setPaso] = useState(1);
  const [abierta, setAbierta] = useState<number | null>(0);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-lg font-semibold">1 al 15 de diciembre</div>
          <div className="text-sm text-muted-foreground">Corte quincenal · cierra el 15 a medianoche · 2 días de revisión</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Boton><Download className="h-3.5 w-3.5" />Excel</Boton>
          <Boton><Download className="h-3.5 w-3.5" />PDF</Boton>
          {paso === 1 && <Boton fuerte onClick={() => setPaso(2)}><Check className="h-3.5 w-3.5" />Enviar a aprobar</Boton>}
          {paso === 2 && <Boton fuerte onClick={() => setPaso(3)}><Lock className="h-3.5 w-3.5" />Aprobar y congelar</Boton>}
        </div>
      </div>
      <div className="mt-4 flex items-center gap-2 text-xs">
        {PASOS.map((p, k) => (
          <div key={p} className="flex items-center gap-2">
            <span className={cn("flex h-6 items-center gap-1 rounded-full px-2.5 font-medium", k < paso ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : k === paso ? "bg-foreground text-background" : "bg-foreground/[0.06] text-muted-foreground")}>
              {k < paso && <Check className="h-3 w-3" />}{p}
            </span>
            {k < PASOS.length - 1 && <span className="h-px w-5 bg-border" />}
          </div>
        ))}
      </div>
      {paso === 1 && <p className="mt-2 text-sm text-amber-600 dark:text-amber-400">Quedan 6 días raros por decidir antes de enviar a aprobar.</p>}
      {paso === 3 && <p className="mt-2 text-sm text-emerald-600 dark:text-emerald-400">Congelada. Cada persona ya puede ver su recibo, se anotó como gasto en Finanzas y la conexión recibió las horas finales.</p>}

      <Titulo>Lo que se debe</Titulo>
      <div className="grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-4">
        {[["Total USD", "$1.546,00"], ["Total COP", "$5.832.500"], ["Horas extra", "6 h · 2 por aprobar"], ["Ajustes del período anterior", "2"]].map(([a, b]) => (
          <div key={a}><div className="text-2xl font-semibold tabular-nums">{b}</div><div className="text-xs text-muted-foreground">{a}</div></div>
        ))}
      </div>

      <Titulo>Por persona</Titulo>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead><tr className="text-left text-xs text-muted-foreground">
            {["Persona", "Cómo se le paga", "Horas", "Extra", "Feriado", "Ausencias", "Bonos", "Ajuste", "Total"].map((h) => <th key={h} className={cn("py-2 pr-3 font-medium", h === "Total" && "text-right")}>{h}</th>)}
          </tr></thead>
          <tbody>
            {PLANILLA.map((f) => (
              <Fragment key={f.i}>
                <tr onClick={() => setAbierta(abierta === f.i ? null : f.i)} className="cursor-pointer border-b border-border/50 hover:bg-foreground/[0.03]">
                  <td className="py-2.5 pr-3"><div className="flex items-center gap-2">{abierta === f.i ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}<Cara nombre={GENTE[f.i]} i={f.i} /><span className="font-medium">{GENTE[f.i]}</span></div></td>
                  <td className="pr-3 text-muted-foreground">{f.tipo}</td>
                  <td className="pr-3 tabular-nums">{f.normales}</td>
                  <td className="pr-3">{f.extra.includes("aprobar") ? <Etiqueta tono="aviso">{f.extra}</Etiqueta> : f.extra}</td>
                  <td className="pr-3">{f.feriado}</td>
                  <td className="pr-3">{f.ausencias}</td>
                  <td className="pr-3">{f.bonos}</td>
                  <td className="pr-3">{f.ajuste}</td>
                  <td className="text-right font-semibold tabular-nums">{f.total} <span className="text-xs font-normal text-muted-foreground">{f.moneda}</span></td>
                </tr>
                {abierta === f.i && (
                  <tr><td colSpan={9} className="bg-foreground/[0.03] px-10 py-3 text-xs text-muted-foreground">
                    <div className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
                      <span>Lun 1 · 8 h · a tiempo</span><span>Mar 2 · 8 h · a tiempo</span><span>Mié 3 · 8 h + 2 h extra aprobadas (1×)</span><span>Jue 4 · 8 h · tarde 4 min</span>
                      <span>Vie 5 · 8 h · a tiempo</span><span>Lun 8 · feriado trabajado 8 h (2×)</span><span>Mar 9 · 8 h · a tiempo</span><span>…</span>
                    </div>
                    <div className="mt-2">Recibo: <span className="underline">ver recibo de {GENTE[f.i].split(" ")[0]}</span></div>
                  </td></tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Si algo se corrige después de congelar, no se reabre: sale como ajuste en el próximo período, con su motivo.</p>
    </>
  );
}

function Ausencias() {
  const [pedidos, setPedidos] = useState([
    { id: 1, i: 5, tipo: "Vacaciones", fechas: "22 al 26 de diciembre · 5 días", nota: "Le quedan 9 días" },
    { id: 2, i: 1, tipo: "Permiso no pagado", fechas: "Viernes 12 · medio día (mañana)", nota: "«Trámite en la notaría»" },
    { id: 3, i: 6, tipo: "Incapacidad", fechas: "Martes 2 · 1 día", nota: "Adjuntó nota médica" },
  ]);
  return (
    <>
      <Titulo>Pedidos por aprobar ({pedidos.length})</Titulo>
      {pedidos.map((p) => (
        <Fila key={p.id}>
          <Cara nombre={GENTE[p.i]} i={p.i} />
          <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="font-medium">{GENTE[p.i]}</span><Etiqueta tono="info">{p.tipo}</Etiqueta></div><div className="text-muted-foreground">{p.fechas} · {p.nota}</div></div>
          <Boton onClick={() => setPedidos((x) => x.filter((y) => y.id !== p.id))}><X className="h-3.5 w-3.5" />Rechazar</Boton>
          <Boton fuerte onClick={() => setPedidos((x) => x.filter((y) => y.id !== p.id))}><Check className="h-3.5 w-3.5" />Aprobar</Boton>
        </Fila>
      ))}
      <p className="mt-2 text-xs text-muted-foreground">Al aprobar, ese día se apaga solo en Argos y en la planilla: no hay avisos de falta.</p>

      <Titulo extra={<Boton><Plus className="h-3.5 w-3.5" />Agregar feriado</Boton>}>Feriados de la empresa · Colombia</Titulo>
      {[["Lunes 8 de diciembre", "Inmaculada Concepción", "Pagado · si se trabaja, 2×"], ["Jueves 25 de diciembre", "Navidad", "Pagado · si se trabaja, 2×"], ["Jueves 1 de enero", "Año Nuevo", "Pagado · si se trabaja, 2×"], ["Lunes 12 de enero", "Reyes Magos", "Pagado · si se trabaja, 2×"]].map(([d, n, r]) => (
        <Fila key={d}><span className="w-48 tabular-nums">{d}</span><span className="flex-1 font-medium">{n}</span><span className="text-muted-foreground">{r}</span></Fila>
      ))}

      <Titulo>Saldo de vacaciones</Titulo>
      {[[0, 12, 15], [1, 4, 15], [2, 8, 15], [5, 9, 15], [6, 15, 15]].map(([i, quedan, total]) => (
        <Fila key={i}>
          <Cara nombre={GENTE[i]} i={i} /><span className="w-44 font-medium">{GENTE[i]}</span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-foreground/[0.08]"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${(quedan / total) * 100}%` }} /></div>
          <span className="w-36 text-right tabular-nums">{quedan} de {total} días</span>
        </Fila>
      ))}
      <p className="mt-2 text-xs text-muted-foreground">Se suman 1,25 días por mes trabajado; se pueden pasar hasta 5 al año siguiente (lo elige la empresa).</p>
    </>
  );
}

function MisHoras() {
  const [reclamo, setReclamo] = useState(false);
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-sm text-muted-foreground">Llevas ganado del 1 al 15 de diciembre</div>
          <div className="text-4xl font-semibold tabular-nums">$198,00 <span className="text-lg font-normal text-muted-foreground">USD</span></div>
          <div className="text-sm text-muted-foreground">44 h trabajadas · 2 h extra aprobadas · faltan 7 días del período</div>
        </div>
        <div className="flex gap-2"><Boton><Palmtree className="h-3.5 w-3.5" />Pedir vacaciones</Boton><Boton><ArrowLeftRight className="h-3.5 w-3.5" />Pedir cambio de turno</Boton></div>
      </div>

      <Titulo>Mi semana · Laura Méndez · 8:00–4:00</Titulo>
      {[
        ["Lun 1", "7:58 – 4:02", "1 h comida", "8 h", <Etiqueta key="a" tono="bien">A tiempo</Etiqueta>],
        ["Mar 2", "7:55 – 4:00", "1 h comida", "8 h", <Etiqueta key="b" tono="bien">A tiempo</Etiqueta>],
        ["Mié 3", "8:01 – 6:10", "1 h comida", "8 h + 2 h extra", <Etiqueta key="c" tono="info">Extra aprobada</Etiqueta>],
        ["Jue 4", "7:56 – …", "1 h comida", "5 h 10 hasta ahora", <Etiqueta key="d" tono="bien">Trabajando</Etiqueta>],
        ["Vie 5", "—", "", "", <span key="e" className="text-xs text-muted-foreground">8:00–4:00</span>],
      ].map(([d, h, p, t, e], k) => (
        <Fila key={k}>
          <span className="w-14 font-medium">{d}</span><span className="w-32 tabular-nums">{h}</span><span className="hidden w-24 text-muted-foreground sm:block">{p}</span><span className="flex-1 tabular-nums">{t}</span>{e}
          {k === 1 && <Boton onClick={() => setReclamo(true)}>Reclamar</Boton>}
        </Fila>
      ))}
      {reclamo && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input autoFocus placeholder="¿Qué pasó ese día? Ej.: sí trabajé hasta las 5" className="h-8 min-w-[280px] flex-1 rounded-full bg-foreground/[0.06] px-3 text-sm outline-none" />
          <Boton fuerte onClick={() => setReclamo(false)}>Enviar a RR. HH.</Boton>
        </div>
      )}

      <Titulo>Mis recibos</Titulo>
      {[["16 al 30 de noviembre", "$412,50 USD"], ["1 al 15 de noviembre", "$398,00 USD"]].map(([p, m]) => (
        <Fila key={p}><span className="flex-1">{p}</span><span className="tabular-nums font-medium">{m}</span><Boton><Download className="h-3.5 w-3.5" />Recibo</Boton></Fila>
      ))}
      <p className="mt-2 text-xs text-muted-foreground">Desde el celular puedes ver tus horas y pedir cosas, pero las horas solo se marcan en la computadora.</p>
    </>
  );
}

function Conexion() {
  const [llaves, setLlaves] = useState([
    { id: 1, nombre: "Backstage · pago de chatters", creo: "Alvaro (Dueño)", uso: "hace 3 min", activa: true },
    { id: 2, nombre: "Contabilidad externa", creo: "Alvaro (Dueño)", uso: "hace 2 días", activa: false },
  ]);
  return (
    <>
      <p className="max-w-2xl text-sm text-muted-foreground">Para empresas que pagan por fuera: otra plataforma lee las horas de Maven con una llave. Solo puede leer; si algo está mal se corrige aquí y se vuelve a mandar solo.</p>
      <Titulo extra={<Boton fuerte><Plus className="h-3.5 w-3.5" />Crear llave</Boton>}>Llaves de conexión</Titulo>
      {llaves.map((l) => (
        <Fila key={l.id}>
          <PlugZap className="h-4 w-4 text-muted-foreground" />
          <div className="min-w-0 flex-1"><div className="font-medium">{l.nombre}</div><div className="text-muted-foreground">Creó: {l.creo} · último uso {l.uso}</div></div>
          {l.activa ? <Etiqueta tono="bien">Activa</Etiqueta> : <Etiqueta tono="neutro">Apagada</Etiqueta>}
          <Boton onClick={() => setLlaves((x) => x.map((y) => y.id === l.id ? { ...y, activa: !y.activa } : y))}>{l.activa ? "Apagar" : "Prender"}</Boton>
        </Fila>
      ))}

      <Titulo>Qué recibe la otra plataforma</Titulo>
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <div className="mb-1 flex items-center gap-2 text-sm font-medium"><Etiqueta tono="aviso">Provisional</Etiqueta>En vivo, período abierto</div>
          <pre className="overflow-x-auto rounded-lg bg-foreground/[0.05] p-3 text-xs leading-relaxed">{`{
  "persona": "Laura Méndez",
  "dia": "2026-12-04",
  "estado": "provisional",
  "horas": 5.17,
  "tarde_min": 0,
  "extra_h": 0
}`}</pre>
        </div>
        <div>
          <div className="mb-1 flex items-center gap-2 text-sm font-medium"><Etiqueta tono="bien">Final</Etiqueta>Período congelado</div>
          <pre className="overflow-x-auto rounded-lg bg-foreground/[0.05] p-3 text-xs leading-relaxed">{`{
  "periodo": "2026-12-01/2026-12-15",
  "estado": "final",
  "persona": "Laura Méndez",
  "horas": 88, "extra_h": 2,
  "feriado_h": 8,
  "total": 441.00, "moneda": "USD",
  "ajustes": []
}`}</pre>
        </div>
      </div>
      <Titulo>Aviso automático</Titulo>
      <Fila>
        <Bell className="h-4 w-4 text-muted-foreground" />
        <div className="flex-1"><div className="font-medium">Cuando se congela un período o sale un ajuste</div><div className="text-muted-foreground">Se avisa a: backstage…/api/maven/horas</div></div>
        <Boton><Copy className="h-3.5 w-3.5" />Copiar</Boton>
      </Fila>
    </>
  );
}

// ── Página ──────────────────────────────────────────────────────────────────
export default function BancoHoras() {
  const inicial = (new URLSearchParams(window.location.search).get("t") as Pestana) || "horarios";
  const [t, setT] = useState<Pestana>(PESTANAS.some((p) => p.id === inicial) ? inicial : "horarios");
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-foreground/[0.07]"><CalendarClock className="h-5 w-5" /></span>
            <div><h1 className="text-xl font-semibold">Horarios y horas</h1><p className="text-sm text-muted-foreground">Northwind · muestra con datos inventados</p></div>
          </div>
          <div className="flex gap-6 text-sm">
            {[["5", "trabajando"], ["1", "en pausa"], ["1", "tarde"], ["1", "no ha llegado"], ["6", "días raros"]].map(([n, e]) => (
              <div key={e} className="text-center"><div className="text-xl font-semibold tabular-nums">{n}</div><div className="text-xs text-muted-foreground">{e}</div></div>
            ))}
          </div>
        </div>
        <SubtabNav className="mt-5">
          {PESTANAS.map((p) => (
            <SubtabNavItem key={p.id} active={t === p.id} onClick={() => { setT(p.id); history.replaceState(null, "", `?ver=horas&t=${p.id}${location.search.includes("tema=claro") ? "&tema=claro" : ""}`); }}>
              <p.icono className="h-3.5 w-3.5" />{p.nombre}
            </SubtabNavItem>
          ))}
        </SubtabNav>
        <div className="mt-6">
          {t === "horarios" && <Horarios />}
          {t === "hoy" && <Hoy />}
          {t === "raros" && <DiasRaros />}
          {t === "planilla" && <Planilla />}
          {t === "ausencias" && <Ausencias />}
          {t === "mis-horas" && <MisHoras />}
          {t === "conexion" && <Conexion />}
        </div>
      </div>
    </div>
  );
}
