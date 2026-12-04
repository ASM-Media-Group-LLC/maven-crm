// MUESTRA del área «Horarios y horas» (Alvaro, 04/12/2026; propuesta en docs/horarios-y-horas.md).
// /harness.html?ver=horas[&t=horarios|hoy|raros|planilla|ausencias|mis-horas|conexion|ajustes][&tema=claro]
// Solo pantallas con datos inventados de una empresa de prueba (Northwind): nada lee ni escribe
// la base. 2.ª versión (04/12, «que ya sea el diseño… como la parte de Argos»): todo con las
// piezas de Shift — franja de números arriba, un panel con filas, pastilla + dato chico a la
// derecha, barra de avance. Nada de tablas sueltas ni código a la vista.
import { Fragment, useState, type ReactNode } from "react";
import {
  CalendarClock, Clock, AlertCircle, Wallet, Palmtree, User, PlugZap, Check, X, Pencil,
  ChevronRight, ChevronLeft, Download, Lock, Plus, ArrowLeftRight, Hand, Bell, FileText, Settings2, Search,
} from "lucide-react";
import { SubtabNav, SubtabNavItem } from "@/components/ui/subtab-nav";
import { AvanceFila, PASTILLA } from "@/components/hr/PiezasShift";
import { cn } from "@/lib/utils";

type Pestana = "horarios" | "hoy" | "raros" | "planilla" | "ausencias" | "mis-horas" | "conexion" | "ajustes";
const PESTANAS: Array<{ id: Pestana; nombre: string; icono: typeof Clock; n?: number }> = [
  { id: "horarios", nombre: "Horarios", icono: CalendarClock, n: 3 },
  { id: "hoy", nombre: "Hoy", icono: Clock },
  { id: "raros", nombre: "Días raros", icono: AlertCircle, n: 6 },
  { id: "planilla", nombre: "Planilla", icono: Wallet },
  { id: "ausencias", nombre: "Ausencias", icono: Palmtree, n: 3 },
  { id: "mis-horas", nombre: "Mis horas", icono: User },
  { id: "conexion", nombre: "Conexión", icono: PlugZap },
  { id: "ajustes", nombre: "Ajustes", icono: Settings2 },
];

const INFO = "bg-sky-500/15 text-sky-700 dark:bg-sky-500/45 dark:text-foreground";

// ── Piezas (las mismas de Argos → Shift) ────────────────────────────────────
const PANEL = "overflow-hidden rounded-2xl border border-border/80 dark:border-border/40";

/** La franja de números: casillas iguales, etiqueta chica arriba, número grande, dato gris. */
function Franja({ casillas, elegida, onElegir }: {
  casillas: Array<{ id?: string; etq: string; valor: string; extra?: string; alerta?: boolean }>;
  elegida?: string; onElegir?: (id: string) => void;
}) {
  return (
    <div className={cn(PANEL, "grid grid-cols-2 sm:grid-cols-4", casillas.length > 4 && "lg:grid-cols-[repeat(var(--n),minmax(0,1fr))]",
      "[&>*]:border-border/70 dark:[&>*]:border-border/40 [&>*:not(:first-child)]:border-l")}
      style={{ ["--n" as string]: casillas.length }}>
      {casillas.map((c) => {
        const si = !!c.id && c.id === elegida;
        return (
          <button key={c.etq} type="button" onClick={() => c.id && onElegir?.(c.id)}
            className={cn("relative flex min-w-0 flex-col items-center gap-1 px-2 py-3 text-center outline-none transition",
              si ? "bg-foreground/[0.045] after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary/80" : c.id ? "hover:bg-foreground/[0.03]" : "cursor-default")}>
            <span className={cn("flex max-w-full items-center gap-1.5 truncate text-[11px] font-medium", si ? "text-foreground/80" : "text-muted-foreground")}>
              {c.alerta && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning" aria-hidden />}
              <span className="truncate">{c.etq}</span>
            </span>
            <span className="whitespace-nowrap font-display text-xl font-semibold tabular-nums leading-none text-foreground">{c.valor}</span>
            <span className="h-4 whitespace-nowrap text-[11px] leading-4 tabular-nums text-muted-foreground">{c.extra ?? ""}</span>
          </button>
        );
      })}
    </div>
  );
}

function Seccion({ titulo, extra, children }: { titulo: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-6">
      <div className="mb-2 flex min-h-8 items-center justify-between gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">{titulo}</h2>
        {extra}
      </div>
      <div className={cn(PANEL, "flex flex-col divide-y divide-border dark:divide-border/30")}>{children}</div>
    </section>
  );
}

const iniciales = (n: string) => n.split(" ").slice(0, 2).map((p) => p[0]).join("");
function Cara({ nombre }: { nombre: string }) {
  return <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-foreground/[0.08] text-xs font-semibold text-foreground/85">{iniciales(nombre)}</span>;
}
function Chip({ children, tono = PASTILLA.neutro }: { children: ReactNode; tono?: string }) {
  return <span className={cn("inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-full px-1.5 text-[11px] font-medium", tono)}>{children}</span>;
}

/** Una fila de persona como en Shift: cara, nombre y línea chica; lo del medio; marcador a la derecha. */
function FilaPersona({ nombre, sub, chip, medio, derecha, onClick, abierta }: {
  nombre: string; sub: ReactNode; chip?: ReactNode; medio?: ReactNode; derecha?: ReactNode; onClick?: () => void; abierta?: boolean;
}) {
  return (
    <div onClick={onClick} className={cn("flex min-h-[64px] items-center gap-4 px-4 py-2.5", onClick && "cursor-pointer transition-colors hover:bg-foreground/[0.025]")}>
      <div className="flex w-64 min-w-0 shrink-0 items-center gap-3">
        <Cara nombre={nombre} />
        <div className="min-w-0">
          <div className="truncate text-sm font-medium">{nombre}</div>
          <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">{chip}<span className="truncate">{sub}</span></div>
        </div>
      </div>
      <div className="min-w-0 flex-1">{medio}</div>
      {derecha}
      {onClick && <ChevronRight className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", abierta && "rotate-90")} />}
    </div>
  );
}

/** La barra de avance de Shift (pista gris + lo hecho). */
function Barra({ parte, tono = "bg-success" }: { parte: number; tono?: string }) {
  return (
    <div className="relative h-2 overflow-hidden rounded-full bg-foreground/[0.06]">
      <div className={cn("absolute inset-y-0 left-0 rounded-full", tono)} style={{ width: `${Math.min(1, parte) * 100}%` }} />
    </div>
  );
}

function Boton({ children, fuerte, onClick, titulo }: { children: ReactNode; fuerte?: boolean; onClick?: (e: React.MouseEvent) => void; titulo?: string }) {
  return (
    <button type="button" title={titulo} onClick={(e) => { e.stopPropagation(); onClick?.(e); }} className={cn(
      "inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium transition-colors",
      fuerte ? "bg-foreground text-background hover:bg-foreground/85" : "bg-foreground/[0.07] text-foreground hover:bg-foreground/[0.12]",
    )}>{children}</button>
  );
}
function BotonIcono({ icono: I, titulo, onClick }: { icono: typeof Check; titulo: string; onClick?: () => void }) {
  return (
    <button type="button" title={titulo} aria-label={titulo} onClick={(e) => { e.stopPropagation(); onClick?.(); }}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-foreground/[0.07] text-foreground/80 transition-colors hover:bg-foreground/[0.12] hover:text-foreground">
      <I className="h-3.5 w-3.5" />
    </button>
  );
}
function Vacio({ children }: { children: ReactNode }) {
  return <p className="p-6 text-center text-sm text-muted-foreground">{children}</p>;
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
  [{ t: "8–4 · 4–12" }, { t: "8–4 · 4–12" }, { t: "8–4 · 4–12" }, { t: "8–4 · 4–12" }, { t: "8–4 · 4–12" }, { t: "8–4 · 4–12" }, { t: "8–4 · 4–12" }],
  [{ t: "9–6" }, { t: "9–6" }, { t: "9–6" }, { t: "9–6" }, { t: "12–9", movido: true }, { t: "", libre: true }, { t: "", libre: true }],
  [{ t: "8–4" }, { t: "", ausencia: "Incapacidad" }, { t: "8–4" }, { t: "8–4" }, { t: "8–4" }, { t: "8–12" }, { t: "", libre: true }],
];
const TIPO = ["Fijo · 40 h", "Fijo · 48 h", "Fijo · 40 h", "Full flexible · máx. 44 h", "Elige entre varios", "Fijo · 40 h", "Fijo · 44 h"];

// ── Horarios ────────────────────────────────────────────────────────────────
function Horarios() {
  const [pedidos, setPedidos] = useState([
    { id: 1, quien: 1, icono: ArrowLeftRight, tipo: "Intercambio", texto: "Sábado 6 con Valeria Ríos · ella ya aceptó" },
    { id: 2, quien: 5, icono: Pencil, tipo: "Cambio de hora", texto: "Viernes 5 entrar a las 12 · «cita médica»" },
    { id: 3, quien: 0, icono: Hand, tipo: "Turno libre", texto: "Tomar el domingo 7, 8–4" },
  ]);
  const quitar = (id: number) => setPedidos((ps) => ps.filter((p) => p.id !== id));
  return (
    <>
      <Franja casillas={[
        { etq: "Personas", valor: "7", extra: "con horario" },
        { etq: "Horas de la semana", valor: "284 h", extra: "planificadas" },
        { etq: "Cambios sin publicar", valor: "2", extra: "solo esta semana", alerta: true },
        { etq: "Pedidos", valor: String(pedidos.length), extra: "por aprobar", alerta: pedidos.length > 0 },
        { etq: "Turnos libres", valor: "1", extra: "domingo 7" },
        { etq: "Ausencias", valor: "2", extra: "esta semana" },
      ]} />

      <Seccion titulo="Semana del 1 al 7 de diciembre" extra={<div className="flex gap-2"><BotonIcono icono={ChevronLeft} titulo="Semana anterior" /><BotonIcono icono={ChevronRight} titulo="Semana siguiente" /><Boton><Plus className="h-3.5 w-3.5" />Turno libre</Boton><Boton fuerte><Bell className="h-3.5 w-3.5" />Publicar semana</Boton></div>}>
        <div className="overflow-x-auto">
          <div className="min-w-[900px]">
            <div className="grid grid-cols-[16rem_repeat(7,minmax(0,1fr))] items-center gap-2 px-4 py-2 text-[11px] font-medium text-muted-foreground">
              <span>Persona</span>{DIAS.map((d) => <span key={d} className="text-center">{d}</span>)}
            </div>
            {GENTE.map((p, i) => (
              <div key={p} className="grid grid-cols-[16rem_repeat(7,minmax(0,1fr))] items-center gap-2 border-t border-border px-4 py-2.5 dark:border-border/30">
                <div className="flex min-w-0 items-center gap-3"><Cara nombre={p} /><div className="min-w-0"><div className="truncate text-sm font-medium">{p}</div><div className="truncate text-xs text-muted-foreground">{TIPO[i]}</div></div></div>
                {SEMANA[i].map((c, j) => (
                  <div key={j} className="flex justify-center">
                    {c.ausencia ? <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold", INFO)}>{c.ausencia}</span>
                      : c.libre ? <span className="text-xs text-muted-foreground/50">Libre</span>
                      : <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums", c.movido ? PASTILLA.sinCamara : PASTILLA.neutro)}>{c.t}</span>}
                  </div>
                ))}
              </div>
            ))}
            <div className="grid grid-cols-[16rem_repeat(7,minmax(0,1fr))] items-center gap-2 border-t border-border px-4 py-2.5 dark:border-border/30">
              <span className="text-xs font-medium text-muted-foreground">Turnos libres</span>
              {DIAS.map((d, j) => <div key={d} className="flex justify-center">{j === 6 && <span className="whitespace-nowrap rounded-full border border-dashed border-foreground/30 px-2 py-0.5 text-xs font-semibold">8–4 · falta 1</span>}</div>)}
            </div>
          </div>
        </div>
      </Seccion>
      <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground"><span className={cn("rounded-full px-1.5 text-[11px] font-semibold", PASTILLA.sinCamara)}>9–6</span>cambio solo de esta semana; su horario normal no cambia.</p>

      <Seccion titulo="Pedidos por aprobar">
        {pedidos.length === 0 && <Vacio>No hay pedidos pendientes.</Vacio>}
        {pedidos.map((x) => (
          <FilaPersona key={x.id} nombre={GENTE[x.quien]} sub={x.tipo}
            medio={<p className="line-clamp-2 text-sm text-muted-foreground">{x.texto}</p>}
            derecha={<div className="flex gap-1.5"><BotonIcono icono={X} titulo="Rechazar" onClick={() => quitar(x.id)} /><Boton fuerte onClick={() => quitar(x.id)}><Check className="h-3.5 w-3.5" />Aprobar</Boton></div>} />
        ))}
      </Seccion>
    </>
  );
}

// ── Hoy ─────────────────────────────────────────────────────────────────────
function Hoy() {
  const filas: Array<{ i: number; horario: string; chip?: string; parte: number; arriba: string; abajo: string; tono: string; barra: string }> = [
    { i: 0, horario: "8:00 AM – 4:00 PM", chip: "AM", parte: 0.65, arriba: "Trabajando", abajo: "5 h 10 de 8 h", tono: PASTILLA.trabajo, barra: "bg-success" },
    { i: 4, horario: "8:00 AM – 4:00 PM", chip: "AM", parte: 0.58, arriba: "En comida", abajo: "quedan 12 min", tono: INFO, barra: "bg-sky-500" },
    { i: 5, horario: "9:00 AM – 6:00 PM", parte: 0.44, arriba: "Tarde 18 min", abajo: "entró 9:18 AM", tono: PASTILLA.sinCamara, barra: "bg-warning" },
    { i: 3, horario: "Flexible · máx. 8 h", parte: 0.34, arriba: "Trabajando", abajo: "2 h 45", tono: PASTILLA.trabajo, barra: "bg-success" },
    { i: 6, horario: "8:00 AM – 4:00 PM", chip: "AM", parte: 0, arriba: "No ha llegado", abajo: "desde 8:00 AM", tono: PASTILLA.aviso, barra: "bg-destructive" },
    { i: 2, horario: "Vacaciones aprobadas", parte: 0, arriba: "Vacaciones", abajo: "vuelve el lunes", tono: PASTILLA.neutro, barra: "" },
    { i: 1, horario: "4:00 PM – 12:00 AM", chip: "PM", parte: 0, arriba: "Empieza", abajo: "4:00 PM", tono: PASTILLA.neutro, barra: "" },
  ];
  return (
    <>
      <Franja casillas={[
        { etq: "Con turno hoy", valor: "6", extra: "1 de vacaciones" },
        { etq: "Trabajando", valor: "2" },
        { etq: "En pausa", valor: "1" },
        { etq: "Tarde", valor: "1", alerta: true },
        { etq: "No ha llegado", valor: "1", alerta: true },
        { etq: "Horas de hoy", valor: "68%", extra: "11 de 16 h" },
      ]} />
      <Seccion titulo="Jueves 4 de diciembre · 1:15 PM">
        {filas.map((f) => (
          <FilaPersona key={f.i} nombre={GENTE[f.i]} sub={f.horario} chip={f.chip && <Chip>{f.chip}</Chip>}
            medio={f.barra ? <Barra parte={f.parte} tono={f.barra} /> : <div className="h-2 rounded-full bg-foreground/[0.04]" />}
            derecha={<AvanceFila arriba={f.arriba} abajo={f.abajo} tono={f.tono} />} />
        ))}
      </Seccion>
      <p className="mt-2 text-xs text-muted-foreground">La misma información de Argos. Sus avisos en vivo siguen igual.</p>
    </>
  );
}

// ── Días raros ──────────────────────────────────────────────────────────────
type Caso = { id: number; i: number; dia: string; tipo: "extra" | "salida" | "tarde" | "reclamo" | "abandono" | "pantalla"; motivo: string; detalle: string; tono: string };
const CASOS: Caso[] = [
  { id: 1, i: 0, dia: "Mié 3", tipo: "extra", motivo: "2 h de más", detalle: "Trabajó hasta las 6:10 PM (su hora: 4:00 PM)", tono: PASTILLA.sinCamara },
  { id: 2, i: 1, dia: "Mar 2", tipo: "salida", motivo: "Sin salida", detalle: "Olvidó marcar salida; Maven la cerró a las 12:00 AM", tono: PASTILLA.aviso },
  { id: 3, i: 3, dia: "Semana", tipo: "extra", motivo: "46 de 44 h", detalle: "Pasó su máximo semanal · 2 h por aprobar", tono: PASTILLA.sinCamara },
  { id: 4, i: 5, dia: "Lun 1", tipo: "reclamo", motivo: "Reclamo", detalle: "«Sí trabajé hasta las 7, se me cayó el internet a las 5»", tono: INFO },
  { id: 5, i: 6, dia: "Sáb 6", tipo: "abandono", motivo: "Abandonó", detalle: "Entró 8:02 y salió 9:40 · mínimo del turno 3 h", tono: PASTILLA.aviso },
  { id: 6, i: 4, dia: "Mié 3", tipo: "pantalla", motivo: "48 min", detalle: "Sin compartir pantalla en Cowork", tono: PASTILLA.sinCamara },
];
const FILTROS: Array<{ id: string; etq: string; tipos: Caso["tipo"][] | null }> = [
  { id: "todos", etq: "Todos", tipos: null },
  { id: "extra", etq: "Horas de más", tipos: ["extra"] },
  { id: "salida", etq: "Sin salida", tipos: ["salida"] },
  { id: "reclamo", etq: "Reclamos", tipos: ["reclamo"] },
  { id: "abandono", etq: "Abandonó", tipos: ["abandono"] },
  { id: "pantalla", etq: "Sin pantalla", tipos: ["pantalla"] },
];
function DiasRaros() {
  const [casos, setCasos] = useState(CASOS);
  const [filtro, setFiltro] = useState("todos");
  const [rechazando, setRechazando] = useState<number | null>(null);
  const quitar = (id: number) => { setCasos((cs) => cs.filter((c) => c.id !== id)); setRechazando(null); };
  const tipos = FILTROS.find((f) => f.id === filtro)?.tipos;
  const vistos = casos.filter((c) => !tipos || tipos.includes(c.tipo));
  return (
    <>
      <Franja elegida={filtro} onElegir={setFiltro} casillas={FILTROS.map((f) => ({
        id: f.id, etq: f.etq, valor: String(casos.filter((c) => !f.tipos || f.tipos.includes(c.tipo)).length),
        extra: f.id === "todos" ? "por decidir" : undefined,
      }))} />
      <Seccion titulo="Solo llegan los días que necesitan que alguien decida">
        {vistos.length === 0 && <Vacio>Todo al día. No hay días por revisar.</Vacio>}
        {vistos.map((c) => (
          <Fragment key={c.id}>
            <FilaPersona nombre={GENTE[c.i]} sub={c.dia === "Semana" ? "Esta semana" : c.dia}
              medio={<p className="line-clamp-2 text-sm text-muted-foreground">{c.detalle}</p>}
              derecha={
                <div className="flex shrink-0 items-center gap-3">
                  <span className={cn("w-24 whitespace-nowrap rounded-full px-2 py-0.5 text-center text-xs font-semibold", c.tono)}>{c.motivo}</span>
                  <div className="flex w-[19rem] justify-end gap-1.5">
                    <BotonIcono icono={Pencil} titulo="Corregir" onClick={() => quitar(c.id)} />
                    <BotonIcono icono={X} titulo="Rechazar horas" onClick={() => setRechazando(c.id)} />
                    <Boton onClick={() => quitar(c.id)}>Tarde</Boton>
                    {c.tipo === "extra"
                      ? <Boton fuerte onClick={() => quitar(c.id)}><Check className="h-3.5 w-3.5" />Aprobar extra</Boton>
                      : <Boton fuerte onClick={() => quitar(c.id)}><Check className="h-3.5 w-3.5" />Está bien</Boton>}
                  </div>
                </div>
              } />
            {rechazando === c.id && (
              <div className="flex flex-wrap items-center gap-2 bg-foreground/[0.025] px-4 py-2.5 pl-16">
                <input autoFocus placeholder="Motivo del rechazo (lo verá la persona)" className="h-8 min-w-[260px] flex-1 rounded-full bg-foreground/[0.06] px-3 text-sm outline-none focus:ring-1 focus:ring-foreground/30" />
                <Boton onClick={() => setRechazando(null)}>Cancelar</Boton>
                <Boton fuerte onClick={() => quitar(c.id)}>Rechazar con motivo</Boton>
              </div>
            )}
          </Fragment>
        ))}
      </Seccion>
    </>
  );
}

// ── Planilla ────────────────────────────────────────────────────────────────
type DiaP = "ok" | "tarde" | "extra" | "feriado" | "ausencia" | "libre" | "falta" | "futuro";
const COLOR_DIA: Record<DiaP, string> = {
  ok: "bg-success", tarde: "bg-warning", extra: "bg-violet-500", feriado: "bg-sky-500", ausencia: "bg-sky-500/40",
  libre: "bg-foreground/[0.08]", falta: "bg-destructive", futuro: "bg-foreground/[0.04]",
};
const LEYENDA_DIA: Array<[DiaP, string]> = [["ok", "A tiempo"], ["tarde", "Tarde"], ["extra", "Con extra"], ["feriado", "Feriado"], ["ausencia", "Ausencia"], ["falta", "Faltó"], ["libre", "Libre"]];
type FilaPlanilla = {
  i: number; pago: string; horas: string; partes: Array<[string, string]>; total: string; moneda: "USD" | "COP"; aviso?: string; dias: DiaP[];
};
const D = (s: string) => s.split("").map((c) => ({ o: "ok", t: "tarde", e: "extra", f: "feriado", a: "ausencia", l: "libre", x: "falta", "-": "futuro" } as Record<string, DiaP>)[c]);
const PLANILLA: FilaPlanilla[] = [
  { i: 0, pago: "Por hora · $4,50", horas: "88 h", partes: [["80 h normales × $4,50", "$360,00"], ["2 h extra × $4,50 (1×)", "$9,00"], ["8 h feriado × $4,50 (2×)", "$72,00"]], total: "$441,00", moneda: "USD", dias: D("ooeotllfoo-----") },
  { i: 1, pago: "Por hora · $4,00", horas: "78 h", partes: [["78 h normales × $4,00", "$312,00"], ["Bono por meta", "$30,00"], ["Ajuste 16–30 nov (1 h reclamada)", "+$8,00"]], total: "$350,00", moneda: "USD", dias: D("oooooolooo-----") },
  { i: 2, pago: "Sueldo fijo · $3.600.000/mes", horas: "56 de 64 h", partes: [["Fijo de la quincena", "$1.800.000"], ["2 días de vacaciones (pagadas)", "$0"]], total: "$1.800.000", moneda: "COP", dias: D("oooaallooo-----") },
  { i: 3, pago: "Por hora · $5,00", horas: "88 h", partes: [["88 h normales × $5,00", "$440,00"], ["2 h por aprobar (pasó su máximo)", "—"]], total: "$440,00", moneda: "USD", aviso: "2 h por aprobar", dias: D("oooeolloeo-----") },
  { i: 4, pago: "Fijo + extra · $4.000.000/mes", horas: "80 h", partes: [["Fijo de la quincena", "$2.000.000"], ["4 h extra aprobadas", "$45.000"]], total: "$2.045.000", moneda: "COP", dias: D("ooeoeoooeo-----") },
  { i: 5, pago: "Sueldo fijo · $4.000.000/mes", horas: "70 de 72 h", partes: [["Fijo de la quincena", "$2.000.000"], ["2 h no trabajadas", "−$12.500"]], total: "$1.987.500", moneda: "COP", dias: D("toooooltoo-----") },
  { i: 6, pago: "Por hora · $4,50", horas: "62 h", partes: [["62 h normales × $4,50", "$279,00"], ["1 día de incapacidad (pagado)", "$36,00"]], total: "$315,00", moneda: "USD", aviso: "Abandonó 1 turno", dias: D("oaoooxlooo-----") },
];
const PASOS = ["Abierta", "En revisión", "Aprobada", "Congelada"];
function Planilla() {
  const [paso, setPaso] = useState(1);
  const [abierta, setAbierta] = useState<number | null>(0);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BotonIcono icono={ChevronLeft} titulo="Período anterior" />
          <div><div className="text-base font-semibold">1 – 15 de diciembre</div><div className="text-xs text-muted-foreground">Quincenal · cierra el 15 a medianoche · 2 días de revisión</div></div>
          <BotonIcono icono={ChevronRight} titulo="Período siguiente" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-full bg-foreground/[0.07] p-0.5 dark:bg-black/30">
            {PASOS.map((p, k) => (
              <span key={p} className={cn("inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full px-3 text-xs font-medium",
                k === paso ? "bg-foreground/90 text-background shadow-sm" : k < paso ? "text-success" : "text-muted-foreground")}>
                {k < paso && <Check className="h-3 w-3" />}{p}
              </span>
            ))}
          </div>
          <BotonIcono icono={Download} titulo="Descargar Excel" />
          <BotonIcono icono={FileText} titulo="Descargar PDF" />
          {paso === 1 && <Boton fuerte onClick={() => setPaso(2)}>Enviar a aprobar</Boton>}
          {paso === 2 && <Boton fuerte onClick={() => setPaso(3)}><Lock className="h-3.5 w-3.5" />Aprobar y congelar</Boton>}
        </div>
      </div>

      <Franja casillas={[
        { etq: "Total en USD", valor: "$1.546", extra: "4 personas" },
        { etq: "Total en COP", valor: "$5,83 M", extra: "3 personas" },
        { etq: "Horas", valor: "522 h", extra: "de 536 planificadas" },
        { etq: "Extra", valor: "6 h", extra: "2 h por aprobar", alerta: true },
        { etq: "Ausencias", valor: "3 días", extra: "pagadas" },
        { etq: "Ajustes", valor: "2", extra: "del período anterior" },
      ]} />
      {paso === 1 && <p className="mt-3 flex items-center gap-1.5 text-sm text-warning"><AlertCircle className="h-4 w-4" />Quedan 6 días raros por decidir antes de enviar a aprobar.</p>}
      {paso === 3 && <p className="mt-3 flex items-center gap-1.5 text-sm text-success"><Lock className="h-4 w-4" />Congelada: cada persona ya ve su recibo, quedó como gasto en Finanzas y la conexión recibió las horas finales.</p>}

      <Seccion titulo="Lo que se debe, por persona" extra={
        <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          {LEYENDA_DIA.map(([k, e]) => <span key={k} className="flex items-center gap-1.5 whitespace-nowrap"><span className={cn("inline-block h-2 w-3.5 rounded-full", COLOR_DIA[k])} />{e}</span>)}
        </span>}>
        {PLANILLA.map((f) => (
          <Fragment key={f.i}>
            <FilaPersona nombre={GENTE[f.i]} sub={f.pago} abierta={abierta === f.i} onClick={() => setAbierta(abierta === f.i ? null : f.i)}
              medio={
                <div className="flex items-center gap-4">
                  <div className="grid flex-1 grid-cols-[repeat(15,minmax(0,1fr))] gap-1" title="Los 15 días del período">
                    {f.dias.map((d, k) => <span key={k} className={cn("h-2 rounded-full", COLOR_DIA[d])} />)}
                  </div>
                  <span className="w-24 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{f.horas}</span>
                  <span className="w-32 shrink-0">{f.aviso && <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold", PASTILLA.sinCamara)}>{f.aviso}</span>}</span>
                </div>
              }
              derecha={<AvanceFila arriba={f.total} abajo={f.moneda} tono={PASTILLA.neutro} />} />
            {abierta === f.i && (
              <div className="bg-foreground/[0.025] px-4 py-3 pl-16">
                <div className="max-w-xl divide-y divide-border/60 text-sm dark:divide-border/30">
                  {f.partes.map(([a, b]) => <div key={a} className="flex justify-between gap-4 py-1.5"><span className="text-muted-foreground">{a}</span><span className="tabular-nums">{b}</span></div>)}
                  <div className="flex justify-between gap-4 py-1.5 font-semibold"><span>Total</span><span className="tabular-nums">{f.total} {f.moneda}</span></div>
                </div>
                <div className="mt-2 flex gap-2"><Boton><FileText className="h-3.5 w-3.5" />Ver recibo</Boton><Boton><Pencil className="h-3.5 w-3.5" />Agregar bono o ajuste</Boton></div>
              </div>
            )}
          </Fragment>
        ))}
      </Seccion>
      <p className="mt-2 text-xs text-muted-foreground">Si algo se corrige después de congelar, no se reabre: sale como ajuste en el próximo período, con su motivo.</p>
    </>
  );
}

// ── Ausencias ───────────────────────────────────────────────────────────────
function Ausencias() {
  const [pedidos, setPedidos] = useState([
    { id: 1, i: 5, tipo: "Vacaciones", fechas: "22 al 26 de diciembre · 5 días · le quedan 9" },
    { id: 2, i: 1, tipo: "Permiso no pagado", fechas: "Viernes 12, medio día · «trámite en la notaría»" },
    { id: 3, i: 6, tipo: "Incapacidad", fechas: "Martes 2, 1 día · adjuntó nota médica" },
  ]);
  const quitar = (id: number) => setPedidos((x) => x.filter((y) => y.id !== id));
  return (
    <>
      <Franja casillas={[
        { etq: "Pedidos", valor: String(pedidos.length), extra: "por aprobar", alerta: pedidos.length > 0 },
        { etq: "Fuera hoy", valor: "1", extra: "Camila · vacaciones" },
        { etq: "Este mes", valor: "9 días", extra: "de ausencia" },
        { etq: "Próximo feriado", valor: "8 dic", extra: "Inmaculada Concepción" },
      ]} />
      <Seccion titulo="Pedidos por aprobar">
        {pedidos.length === 0 && <Vacio>No hay pedidos pendientes.</Vacio>}
        {pedidos.map((p) => (
          <FilaPersona key={p.id} nombre={GENTE[p.i]} sub={p.tipo} chip={<span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500" />}
            medio={<p className="line-clamp-2 text-sm text-muted-foreground">{p.fechas}</p>}
            derecha={<div className="flex gap-1.5"><BotonIcono icono={X} titulo="Rechazar" onClick={() => quitar(p.id)} /><Boton fuerte onClick={() => quitar(p.id)}><Check className="h-3.5 w-3.5" />Aprobar</Boton></div>} />
        ))}
      </Seccion>
      <p className="mt-2 text-xs text-muted-foreground">Al aprobar, ese día se apaga solo en Argos y en la planilla: no hay avisos de falta.</p>

      <Seccion titulo="Saldo de vacaciones" extra={<span className="text-[11px] text-muted-foreground">1,25 días por mes · pasan hasta 5 al año siguiente</span>}>
        {([[0, 12], [1, 4], [2, 8], [5, 9], [6, 15]] as const).map(([i, quedan]) => (
          <FilaPersona key={i} nombre={GENTE[i]} sub={`Ingresó ${["mar 2024", "ene 2025", "jun 2024", "", "", "ago 2023", "oct 2025"][i]}`}
            medio={<Barra parte={quedan / 15} tono={quedan <= 4 ? "bg-warning" : "bg-success"} />}
            derecha={<AvanceFila arriba={`${quedan} días`} abajo="de 15" tono={quedan <= 4 ? PASTILLA.sinCamara : PASTILLA.trabajo} />} />
        ))}
      </Seccion>

      <Seccion titulo="Feriados · Colombia" extra={<Boton><Plus className="h-3.5 w-3.5" />Agregar feriado</Boton>}>
        {[["Lun 8 dic", "Inmaculada Concepción"], ["Jue 25 dic", "Navidad"], ["Jue 1 ene", "Año Nuevo"], ["Lun 12 ene", "Reyes Magos"]].map(([d, n]) => (
          <div key={d} className="flex min-h-[52px] items-center gap-4 px-4 py-2.5 text-sm">
            <span className="w-24 shrink-0 font-medium tabular-nums">{d}</span>
            <span className="flex-1">{n}</span>
            <AvanceFila arriba="Pagado" abajo="si trabaja, 2×" tono={PASTILLA.neutro} />
          </div>
        ))}
      </Seccion>
    </>
  );
}

// ── Mis horas ───────────────────────────────────────────────────────────────
function MisHoras() {
  const [reclamo, setReclamo] = useState(false);
  const dias: Array<{ d: string; h: string; parte: number; arriba: string; abajo: string; tono: string; barra: string; reclamar?: boolean }> = [
    { d: "Lun 1", h: "7:58 AM – 4:02 PM", parte: 1, arriba: "A tiempo", abajo: "8 h", tono: PASTILLA.trabajo, barra: "bg-success" },
    { d: "Mar 2", h: "7:55 AM – 4:00 PM", parte: 1, arriba: "A tiempo", abajo: "8 h", tono: PASTILLA.trabajo, barra: "bg-success", reclamar: true },
    { d: "Mié 3", h: "8:01 AM – 6:10 PM", parte: 1, arriba: "+2 h extra", abajo: "aprobadas", tono: "bg-violet-500/15 text-violet-700 dark:bg-violet-500/45 dark:text-foreground", barra: "bg-violet-500" },
    { d: "Jue 4", h: "7:56 AM – ahora", parte: 0.65, arriba: "Trabajando", abajo: "5 h 10 de 8 h", tono: PASTILLA.trabajo, barra: "bg-success" },
    { d: "Vie 5", h: "8:00 AM – 4:00 PM", parte: 0, arriba: "Mañana", abajo: "8:00 AM", tono: PASTILLA.neutro, barra: "" },
  ];
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div><div className="text-base font-semibold">Laura Méndez</div><div className="text-xs text-muted-foreground">Fijo · 8:00 AM – 4:00 PM · por hora $4,50</div></div>
        <div className="flex gap-2"><Boton><Palmtree className="h-3.5 w-3.5" />Pedir vacaciones</Boton><Boton><ArrowLeftRight className="h-3.5 w-3.5" />Pedir cambio de turno</Boton></div>
      </div>
      <Franja casillas={[
        { etq: "Llevas ganado", valor: "$198,00", extra: "USD · 1–15 dic" },
        { etq: "Horas", valor: "44 h", extra: "de 88 del período" },
        { etq: "Extra", valor: "2 h", extra: "aprobadas" },
        { etq: "A tiempo", valor: "4 de 4", extra: "días" },
        { etq: "Vacaciones", valor: "12 días", extra: "disponibles" },
      ]} />
      <Seccion titulo="Mi semana">
        {dias.map((x) => (
          <Fragment key={x.d}>
            <div className="flex min-h-[56px] items-center gap-4 px-4 py-2.5 text-sm">
              <span className="w-14 shrink-0 font-medium">{x.d}</span>
              <span className="w-44 shrink-0 tabular-nums text-muted-foreground">{x.h}</span>
              <div className="min-w-0 flex-1">{x.barra ? <Barra parte={x.parte} tono={x.barra} /> : <div className="h-2 rounded-full bg-foreground/[0.04]" />}</div>
              <span className="w-24 shrink-0 text-right">{x.reclamar && <Boton onClick={() => setReclamo(true)}>Reclamar</Boton>}</span>
              <AvanceFila arriba={x.arriba} abajo={x.abajo} tono={x.tono} />
            </div>
            {x.reclamar && reclamo && (
              <div className="flex flex-wrap items-center gap-2 bg-foreground/[0.025] px-4 py-2.5">
                <input autoFocus placeholder="¿Qué pasó ese día? Ej.: sí trabajé hasta las 5" className="h-8 min-w-[280px] flex-1 rounded-full bg-foreground/[0.06] px-3 text-sm outline-none" />
                <Boton onClick={() => setReclamo(false)}>Cancelar</Boton>
                <Boton fuerte onClick={() => setReclamo(false)}>Enviar a RR. HH.</Boton>
              </div>
            )}
          </Fragment>
        ))}
      </Seccion>
      <Seccion titulo="Mis recibos">
        {[["16 – 30 de noviembre", "$412,50"], ["1 – 15 de noviembre", "$398,00"]].map(([p, m]) => (
          <div key={p} className="flex min-h-[52px] items-center gap-4 px-4 py-2.5 text-sm">
            <span className="flex-1">{p}</span>
            <BotonIcono icono={Download} titulo="Descargar recibo" />
            <AvanceFila arriba={m} abajo="USD · pagado" tono={PASTILLA.neutro} />
          </div>
        ))}
      </Seccion>
      <p className="mt-2 text-xs text-muted-foreground">Desde el celular puedes ver tus horas y pedir cosas; las horas solo se marcan en la computadora.</p>
    </>
  );
}

// ── Conexión ────────────────────────────────────────────────────────────────
function Conexion() {
  const [llaves, setLlaves] = useState([
    { id: 1, nombre: "Backstage", para: "Pago de chatters", creo: "Alvaro", uso: "hace 3 min", activa: true },
    { id: 2, nombre: "Contabilidad externa", para: "Prueba", creo: "Alvaro", uso: "hace 2 días", activa: false },
  ]);
  return (
    <>
      <Franja casillas={[
        { etq: "Conexiones", valor: String(llaves.filter((l) => l.activa).length), extra: `de ${llaves.length}` },
        { etq: "Último envío", valor: "3 min", extra: "Backstage" },
        { etq: "Personas enviadas", valor: "7", extra: "horas de hoy" },
        { etq: "Período final", valor: "15 dic", extra: "se manda al congelar" },
      ]} />
      <p className="mt-3 max-w-2xl text-sm text-muted-foreground">Otra plataforma lee las horas de Maven con una llave. Solo puede leer: si algo está mal se corrige aquí y se vuelve a mandar solo.</p>

      <Seccion titulo="Llaves" extra={<Boton fuerte><Plus className="h-3.5 w-3.5" />Crear llave</Boton>}>
        {llaves.map((l) => (
          <div key={l.id} className="flex min-h-[64px] items-center gap-4 px-4 py-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-foreground/[0.08]"><PlugZap className="h-4 w-4" /></span>
            <div className="min-w-0 flex-1"><div className="text-sm font-medium">{l.nombre}</div><div className="text-xs text-muted-foreground">{l.para} · la creó {l.creo} · último uso {l.uso}</div></div>
            <Boton onClick={() => setLlaves((x) => x.map((y) => y.id === l.id ? { ...y, activa: !y.activa } : y))}>{l.activa ? "Apagar" : "Prender"}</Boton>
            <AvanceFila arriba={l.activa ? "Activa" : "Apagada"} abajo={l.activa ? "leyendo" : ""} tono={l.activa ? PASTILLA.trabajo : PASTILLA.neutro} />
          </div>
        ))}
      </Seccion>

      <Seccion titulo="Qué recibe">
        {[
          ["Horas de cada día", "Persona, día, entrada, salida, horas, tarde y extra", "Provisional", "en vivo", PASTILLA.sinCamara],
          ["Período congelado", "Horas, extra, feriados, ausencias, ajustes y total por persona", "Final", "al congelar", PASTILLA.trabajo],
          ["Ajustes", "Correcciones de períodos ya congelados, con su motivo", "Final", "al aprobarse", PASTILLA.trabajo],
          ["Ausencias", "Vacaciones, permisos, incapacidades y feriados", "Final", "al aprobarse", PASTILLA.trabajo],
        ].map(([a, b, c, d, tono]) => (
          <div key={a} className="flex min-h-[56px] items-center gap-4 px-4 py-2.5">
            <div className="min-w-0 flex-1"><div className="text-sm font-medium">{a}</div><div className="text-xs text-muted-foreground">{b}</div></div>
            <AvanceFila arriba={c} abajo={d} tono={tono} />
          </div>
        ))}
      </Seccion>

      <Seccion titulo="Últimos envíos">
        {[["Backstage leyó las horas de hoy", "7 personas", "hace 3 min"], ["Backstage leyó las horas de hoy", "7 personas", "hace 18 min"], ["Período 16–30 nov enviado como final", "aviso automático", "1 dic, 2:00 AM"]].map(([a, b, c], k) => (
          <div key={k} className="flex min-h-[52px] items-center gap-4 px-4 py-2.5 text-sm">
            <Check className="h-4 w-4 shrink-0 text-success" />
            <span className="flex-1">{a}</span>
            <span className="text-xs text-muted-foreground">{b}</span>
            <span className="w-28 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{c}</span>
          </div>
        ))}
      </Seccion>
    </>
  );
}


// ── Ajustes: todas las opciones (empresa → Posición → persona) ──────────────
type Opcion = [nombre: string, ejemplo: string, valor: string];
const OPCIONES: Array<{ grupo: string; donde: string; filas: Opcion[] }> = [
  { grupo: "Empresa", donde: "Vale para todos, salvo que la Posición diga otra cosa", filas: [
    ["Zona horaria", "Los días y los cortes se cuentan en esta hora", "Bogotá (GMT−5)"],
    ["Corte de planilla", "Semanal, quincenal o mensual, y desde qué día", "Quincenal · 1 y 16"],
    ["Días de revisión", "Cuántos días queda en revisión antes de aprobar", "2 días"],
    ["Moneda principal", "Cada persona puede tener la suya", "COP"],
    ["Recargo de horas extra", "Ej.: 1× igual, 1,25× o 1,5×", "1×"],
    ["Recargo domingo y feriado", "Si se trabaja ese día", "2×"],
    ["Feriados", "Lista del país, editable; se repiten cada año", "Colombia · 18"],
    ["Vacaciones", "Cómo se acumulan, tope y cuántos pasan al año siguiente", "15 días/año · pasan 5"],
    ["Tipos de ausencia", "Vacaciones, permiso, incapacidad… y si se pagan", "5 tipos"],
    ["Minutos antes para entrar", "Desde cuándo se puede marcar entrada", "15 min"],
    ["Tolerancia de llegada", "Después de esto es tarde", "5 min"],
    ["Pedidos de la gente", "Pedir cambio, intercambiar, tomar turnos libres (siempre aprueba el jefe)", "Los tres"],
    ["Avisos", "Horario de la semana, antes de entrar, olvidó salida, planilla lista", "Todos"],
    ["A quién avisar", "A la persona y su jefe, solo a la persona, o a nadie", "Persona y jefe"],
    ["Calendario del equipo", "Cada uno ve lo suyo o todos ven a todos", "Todos ven a todos"],
    ["Cómo se pagan las horas", "Planilla de Maven, conexión a otra plataforma, o las dos", "Las dos"],
  ] },
  { grupo: "Posición", donde: "Se elige en Roles y accesos para cada Posición", filas: [
    ["Tipo de horario", "Fijo · Elige entre varios · Full flexible", "Fijo"],
    ["Qué cuenta como hora", "Cowork con cámara y pantalla · turno en la compu con actividad · turno abierto", "Cowork con cámara"],
    ["Horas mínimas por turno", "Menos que esto es «Abandonó»", "3 h"],
    ["Máximo diario y semanal", "Lo de más va a «Días raros» para aprobar", "10 h · 48 h"],
    ["Horas extra", "Desde cuántas horas al día o a la semana hay extra", "Más de 8 h / 44 h"],
    ["Banco de horas", "La extra se guarda como tiempo libre en vez de pagarse", "No"],
    ["Comida y pausas", "Minutos, si se pagan, margen y desconectar", "1 h · no pagada"],
    ["Cómo se le paga", "Por hora · sueldo fijo · fijo + extra · comisión o bono", "Por hora"],
    ["El celular cuenta horas", "Por defecto nunca; solo el Dueño lo prende", "No"],
  ] },
  { grupo: "Permisos", donde: "Opciones de la Posición; el Dueño se las da a quien quiera", filas: [
    ["Ve horarios del equipo", "Tablero y «Hoy»", "Jefes, RR. HH."],
    ["Arma horarios", "Cambia la semana y publica turnos libres", "RR. HH."],
    ["Aprueba cambios de horario", "Pedidos, intercambios y turnos tomados", "Jefes, RR. HH."],
    ["Decide días raros", "Bien, Tarde, Aprobar extra, Rechazar, Corregir", "RR. HH."],
    ["Aprueba ausencias", "Vacaciones, permisos e incapacidad", "RR. HH."],
    ["Ve montos", "Ve el dinero de otros", "Dueño, Finanzas"],
    ["Revisa planilla", "La pasa a revisión y la limpia", "RR. HH."],
    ["Aprueba y congela planilla", "El visto bueno final", "Dueño"],
    ["Conecta sistemas externos", "Crea y apaga llaves de conexión", "Dueño"],
  ] },
  { grupo: "Persona", donde: "Excepciones en la ficha de cada uno (se borran si cambia de Posición)", filas: [
    ["Su propio horario", "Otro tipo o horas distintas a las de su Posición", "3 personas"],
    ["Su tarifa y moneda", "Por hora, fijo, y en qué moneda", "7 personas"],
    ["Su máximo semanal", "Distinto al de su Posición", "1 persona"],
    ["Su comida", "Otro tiempo de almuerzo", "2 personas"],
  ] },
];
function Ajustes() {
  const [q, setQ] = useState("");
  const n = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return (
    <>
      <div className="flex h-9 max-w-md items-center gap-2 rounded-full bg-foreground/[0.06] px-3">
        <Search className="h-4 w-4 text-muted-foreground" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar una opción (ej.: feriado, extra, celular)" className="h-full flex-1 bg-transparent text-sm outline-none" />
      </div>
      {OPCIONES.map((g) => {
        const filas = g.filas.filter(([a, b]) => !q || n(a + " " + b).includes(n(q)));
        if (!filas.length) return null;
        return (
          <Seccion key={g.grupo} titulo={`${g.grupo} · ${g.donde}`}>
            {filas.map(([a, b, v]) => (
              <div key={a} className="flex min-h-[56px] cursor-pointer items-center gap-4 px-4 py-2.5 transition-colors hover:bg-foreground/[0.025]">
                <div className="min-w-0 flex-1"><div className="text-sm font-medium">{a}</div><div className="truncate text-xs text-muted-foreground">{b}</div></div>
                <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold", PASTILLA.neutro)}>{v}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </div>
            ))}
          </Seccion>
        );
      })}
    </>
  );
}

// ── Página ──────────────────────────────────────────────────────────────────
export default function BancoHoras() {
  const inicial = (new URLSearchParams(window.location.search).get("t") as Pestana) || "horarios";
  const [t, setT] = useState<Pestana>(PESTANAS.some((p) => p.id === inicial) ? inicial : "horarios");
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CalendarClock className="h-5 w-5 text-muted-foreground" />
            <div><h1 className="text-lg font-semibold leading-tight">Horarios y horas</h1><p className="text-xs text-muted-foreground">Northwind · muestra con datos inventados</p></div>
          </div>
        </div>
        <SubtabNav className="mt-4">
          {PESTANAS.map((p) => (
            <SubtabNavItem key={p.id} active={t === p.id} onClick={() => { setT(p.id); history.replaceState(null, "", `?ver=horas&t=${p.id}${location.search.includes("tema=claro") ? "&tema=claro" : ""}`); }}>
              <p.icono className="h-3.5 w-3.5" />{p.nombre}
              {p.n ? <span className={cn("ml-0.5 rounded-full px-1.5 text-[10px] font-semibold tabular-nums", t === p.id ? "bg-background/20" : "bg-foreground/[0.08]")}>{p.n}</span> : null}
            </SubtabNavItem>
          ))}
        </SubtabNav>
        <div className="mt-5">
          {t === "horarios" && <Horarios />}
          {t === "hoy" && <Hoy />}
          {t === "raros" && <DiasRaros />}
          {t === "planilla" && <Planilla />}
          {t === "ausencias" && <Ausencias />}
          {t === "mis-horas" && <MisHoras />}
          {t === "conexion" && <Conexion />}
          {t === "ajustes" && <Ajustes />}
        </div>
      </div>
    </div>
  );
}
