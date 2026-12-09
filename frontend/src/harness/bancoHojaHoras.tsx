// MUESTRA (08/12/2026): la hoja de horas del mes. Decisiones del dueño: las horas salen
// de Maven; la persona envía su hoja y su jefe o RR. HH. la aprueba o la devuelve;
// corregir a mano vale con motivo y rastro; se puede solo descargar las horas (Kash) o
// pasar a la planilla con sueldos; monedas por empresa y por persona en los ajustes.
// /harness.html?ver=hoja-horas[&v=persona|hoja|ajustes][&tema=claro]
// Solo es una muestra con datos de ejemplo: no guarda ni lee nada.
import { useState } from "react";
import { CalendarDays, Check, Download, Pencil, Send, Settings2, Undo2 } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { UserAvatar } from "@/components/UserAvatar";
import { CabezaBloque, FranjaNumeros, MarcoArgos, Pildora, PUNTO_LEYENDA } from "@/components/hr/PiezasArgos";

type Vista = "equipo" | "hoja" | "persona" | "ajustes";
type Estado = "sin_enviar" | "enviada" | "aprobada" | "devuelta";

const ESTADO: Record<Estado, { etq: string; punto: string }> = {
  sin_enviar: { etq: "Sin enviar", punto: PUNTO_LEYENDA.gris },
  enviada: { etq: "Por aprobar", punto: PUNTO_LEYENDA.sinCamara },
  aprobada: { etq: "Aprobada", punto: PUNTO_LEYENDA.trabajo },
  devuelta: { etq: "Devuelta", punto: PUNTO_LEYENDA.aviso },
};

const GENTE: Array<{ n: string; pos: string; horas: string; dias: number; corr: number; e: Estado }> = [
  { n: "Laura Méndez", pos: "Diseño", horas: "152 h", dias: 19, corr: 1, e: "enviada" },
  { n: "Andrés Rojas", pos: "Ventas", horas: "160 h", dias: 20, corr: 0, e: "aprobada" },
  { n: "Paola Vargas", pos: "Soporte", horas: "148 h", dias: 19, corr: 2, e: "devuelta" },
  { n: "Mateo Salas", pos: "Diseño", horas: "141 h", dias: 18, corr: 0, e: "sin_enviar" },
  { n: "Sofía Pardo", pos: "Soporte", horas: "158 h", dias: 20, corr: 0, e: "enviada" },
];

const DIAS: Array<{ d: string; ent: string; sal: string; pausa: string; h: string; nota?: string; corr?: string }> = [
  { d: "Lun 2", ent: "9:00 AM", sal: "6:02 PM", pausa: "1 h", h: "8 h" },
  { d: "Mar 3", ent: "9:04 AM", sal: "6:00 PM", pausa: "58 min", h: "8 h" },
  { d: "Mié 4", ent: "9:31 AM", sal: "6:00 PM", pausa: "1 h", h: "7 h 30", nota: "Llegó tarde" },
  { d: "Jue 5", ent: "9:00 AM", sal: "4:10 PM", pausa: "1 h", h: "8 h", corr: "Se sumaron 2 horas: cita médica con permiso. Lo corrigió Ana Ruiz (RR. HH.) el 6 de diciembre." },
  { d: "Vie 6", ent: "—", sal: "—", pausa: "—", h: "0 h", nota: "No vino" },
];

function Chip({ e }: { e: Estado }) {
  return (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-foreground/[0.07] px-2.5 text-xs font-medium">
      <span className={`h-1.5 w-1.5 rounded-full ${ESTADO[e].punto}`} aria-hidden />{ESTADO[e].etq}
    </span>
  );
}

function Boton({ children, fuerte, onClick }: { children: React.ReactNode; fuerte?: boolean; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition ${
        fuerte ? "bg-foreground/90 text-background hover:bg-foreground" : "bg-foreground/[0.07] hover:bg-foreground/[0.12]"}`}>
      {children}
    </button>
  );
}

function Mes() {
  return <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-foreground/[0.07] px-3 text-xs font-medium"><CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />Diciembre 2026</span>;
}

function TablaDias({ puedeCorregir }: { puedeCorregir?: boolean }) {
  const [abierto, setAbierto] = useState<string | null>(null);
  return (
    <div className="px-1">
      <div className="hidden grid-cols-[1fr_1fr_1fr_1fr_1fr_auto] gap-x-4 pb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground sm:grid">
        <span>Día</span><span>Entrada</span><span>Salida</span><span>Pausas</span><span>Horas</span><span className="w-8" />
      </div>
      {DIAS.map((x) => (
        <div key={x.d} className="border-t border-border/50 py-3">
          <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 gap-y-1 sm:grid-cols-[1fr_1fr_1fr_1fr_1fr_auto]">
            <span className="text-sm font-medium">{x.d}</span>
            <span className="text-sm tabular-nums text-muted-foreground max-sm:hidden">{x.ent}</span>
            <span className="text-sm tabular-nums text-muted-foreground max-sm:hidden">{x.sal}</span>
            <span className="text-sm tabular-nums text-muted-foreground max-sm:hidden">{x.pausa}</span>
            <span className="text-sm font-medium tabular-nums">{x.h}</span>
            <span className="flex w-8 justify-end">
              {puedeCorregir && (
                <button type="button" aria-label={`Corregir ${x.d}`} onClick={() => setAbierto(abierto === x.d ? null : x.d)}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/[0.07] hover:text-foreground">
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
            </span>
          </div>
          {x.nota && <p className="mt-1 text-xs text-muted-foreground">{x.nota}</p>}
          {x.corr && <p className="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground"><Pencil className="mt-0.5 h-3 w-3 shrink-0" />{x.corr}</p>}
          {abierto === x.d && (
            <div className="mt-3 flex flex-wrap items-end gap-3 rounded-xl bg-foreground/[0.04] p-3">
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">Horas del día
                <input defaultValue={x.h} className="h-9 w-24 rounded-lg border border-border/60 bg-background px-2.5 text-sm text-foreground" />
              </label>
              <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-xs text-muted-foreground">Motivo (obligatorio)
                <input placeholder="Por qué se cambia" className="h-9 rounded-lg border border-border/60 bg-background px-2.5 text-sm text-foreground" />
              </label>
              <Boton fuerte onClick={() => setAbierto(null)}><Check className="h-3.5 w-3.5" />Guardar corrección</Boton>
            </div>
          )}
        </div>
      ))}
      <p className="border-t border-border/50 pt-3 text-xs text-muted-foreground">Se muestran 5 días de ejemplo; la hoja real trae el mes completo.</p>
    </div>
  );
}

function Equipo({ abrir }: { abrir: () => void }) {
  const [filtro, setFiltro] = useState<Estado | "todas">("todas");
  const lista = GENTE.filter((g) => filtro === "todas" || g.e === filtro);
  const cuantas = (e: Estado) => GENTE.filter((g) => g.e === e).length;
  return (
    <MarcoArgos>
      <CabezaBloque icono={<CalendarDays />} titulo="Hojas de horas" sub="Las horas de cada persona en el mes, listas para revisar y aprobar."
        derecha={<><Mes /><Boton><Download className="h-3.5 w-3.5" />Descargar horas</Boton></>} />
      <FranjaNumeros etiqueta="Estado de las hojas" casillas={[
        { k: "todas", etq: "Personas", valor: String(GENTE.length), onClick: () => setFiltro("todas"), elegida: filtro === "todas" },
        { k: "enviada", etq: "Por aprobar", valor: String(cuantas("enviada")), punto: ESTADO.enviada.punto, onClick: () => setFiltro("enviada"), elegida: filtro === "enviada" },
        { k: "devuelta", etq: "Devueltas", valor: String(cuantas("devuelta")), punto: ESTADO.devuelta.punto, onClick: () => setFiltro("devuelta"), elegida: filtro === "devuelta" },
        { k: "sin_enviar", etq: "Sin enviar", valor: String(cuantas("sin_enviar")), onClick: () => setFiltro("sin_enviar"), elegida: filtro === "sin_enviar" },
        { k: "aprobada", etq: "Aprobadas", valor: String(cuantas("aprobada")), onClick: () => setFiltro("aprobada"), elegida: filtro === "aprobada" },
      ]} />
      <div className="px-1">
        {lista.map((g) => (
          <button key={g.n} type="button" onClick={abrir}
            className="grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-t border-border/50 py-3 text-left first:border-t-0 hover:bg-foreground/[0.03] sm:grid-cols-[1.6fr_1fr_1fr_auto]">
            <span className="flex min-w-0 items-center gap-2.5">
              <UserAvatar name={g.n} size="sm" />
              <span className="min-w-0"><span className="block truncate text-sm font-medium">{g.n}</span><span className="block text-xs text-muted-foreground">{g.pos}</span></span>
            </span>
            <span className="text-sm tabular-nums max-sm:hidden">{g.horas} <span className="text-muted-foreground">en {g.dias} días</span></span>
            <span className="text-xs text-muted-foreground max-sm:hidden">{g.corr === 0 ? "Sin correcciones" : g.corr === 1 ? "1 corrección a mano" : `${g.corr} correcciones a mano`}</span>
            <Chip e={g.e} />
          </button>
        ))}
      </div>
    </MarcoArgos>
  );
}

function UnaHoja() {
  const [e, setE] = useState<Estado>("enviada");
  return (
    <MarcoArgos>
      <CabezaBloque icono={<CalendarDays />}
        titulo={<span className="flex items-center gap-2"><UserAvatar name="Laura Méndez" size="sm" />Laura Méndez</span>}
        sub="Hoja de diciembre · Diseño · la envió el 1 de enero"
        derecha={<><Chip e={e} />
          {e === "enviada" && <><Boton onClick={() => setE("devuelta")}><Undo2 className="h-3.5 w-3.5" />Devolver</Boton><Boton fuerte onClick={() => setE("aprobada")}><Check className="h-3.5 w-3.5" />Aprobar</Boton></>}</>} />
      <FranjaNumeros etiqueta="Resumen del mes" casillas={[
        { k: "h", etq: "Horas del mes", valor: "152 h" },
        { k: "d", etq: "Días trabajados", valor: "19" },
        { k: "t", etq: "Llegó tarde", valor: "1 día" },
        { k: "f", etq: "No vino", valor: "1 día" },
        { k: "c", etq: "Corregido a mano", valor: "2 h" },
      ]} />
      <TablaDias puedeCorregir={e !== "aprobada"} />
    </MarcoArgos>
  );
}

function LaPersona() {
  const [e, setE] = useState<Estado>("sin_enviar");
  return (
    <MarcoArgos>
      <CabezaBloque icono={<CalendarDays />} titulo="Mi hoja de horas" sub="Revisa tus horas del mes y envíalas para que te las aprueben."
        derecha={<><Mes /><Chip e={e} />{e === "sin_enviar" && <Boton fuerte onClick={() => setE("enviada")}><Send className="h-3.5 w-3.5" />Enviar mi hoja</Boton>}</>} />
      <FranjaNumeros etiqueta="Mi mes" casillas={[
        { k: "h", etq: "Horas del mes", valor: "152 h" },
        { k: "d", etq: "Días trabajados", valor: "19" },
        { k: "p", etq: "Por revisar", valor: "1 día", ayuda: "Días que alguien corrigió a mano" },
      ]} />
      <TablaDias />
      <p className="px-1 text-xs text-muted-foreground">Si un día no cuadra, escríbelo al enviar tu hoja; tu jefe o RR. HH. lo corrige o te la devuelve.</p>
    </MarcoArgos>
  );
}

function Fila({ titulo, sub, children }: { titulo: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-border/50 py-3 first:border-t-0">
      <div className="min-w-0"><p className="text-sm font-medium">{titulo}</p>{sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}</div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">{children}</div>
    </div>
  );
}

function Ajustes() {
  const [forma, setForma] = useState<"bajar" | "planilla">("bajar");
  const [cada, setCada] = useState<"semana" | "quincena" | "mes">("mes");
  const [usd, setUsd] = useState(true);
  const [cop, setCop] = useState(true);
  return (
    <MarcoArgos>
      <CabezaBloque icono={<Settings2 />} titulo="Horas y pago" sub="Ajustes de la empresa. Cada empresa elige los suyos." />
      <div className="px-1">
        <Fila titulo="Qué hace la empresa con las horas" sub={forma === "bajar" ? "Descarga las horas aprobadas y paga por fuera de Maven." : "Maven arma la planilla con el sueldo de cada persona."}>
          <Pildora etiqueta="Forma" valor={forma} onCambio={setForma} fichas={[{ k: "bajar", etq: "Solo bajar las horas" }, { k: "planilla", etq: "Planilla con sueldos" }]} />
        </Fila>
        <Fila titulo="Cada cuánto se cierra la hoja" sub="Al cerrar, cada persona envía su hoja y se aprueba.">
          <Pildora etiqueta="Período" valor={cada} onCambio={setCada} fichas={[{ k: "semana", etq: "Semana" }, { k: "quincena", etq: "Quincena" }, { k: "mes", etq: "Mes" }]} />
        </Fila>
        <Fila titulo="La persona envía su hoja" sub="Primero la envía ella; después su jefe o RR. HH. la aprueba o la devuelve."><Switch checked aria-label="La persona envía su hoja" /></Fila>
        {forma === "planilla" && (
          <>
            <Fila titulo="Dólares" sub="Moneda disponible para los sueldos."><Switch checked={usd} onCheckedChange={setUsd} aria-label="Dólares" /></Fila>
            <Fila titulo="Pesos colombianos" sub="Moneda disponible para los sueldos."><Switch checked={cop} onCheckedChange={setCop} aria-label="Pesos colombianos" /></Fila>
            <Fila titulo="Moneda de cada persona" sub="Se elige en su sueldo, entre las que usa la empresa. La planilla muestra un total por moneda.">
              <span className="text-xs text-muted-foreground">{[usd && "Dólares", cop && "Pesos"].filter(Boolean).join(" y ") || "Elige al menos una"}</span>
            </Fila>
          </>
        )}
      </div>
    </MarcoArgos>
  );
}

export default function BancoHojaHoras({ vistaInicial }: { vistaInicial: string | null }) {
  const [vista, setVista] = useState<Vista>(vistaInicial === "hoja" || vistaInicial === "persona" || vistaInicial === "ajustes" ? vistaInicial : "equipo");
  return (
    <div className="min-h-screen bg-background p-4 text-foreground sm:p-6">
      <div className="mx-auto flex max-w-5xl flex-col gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Hoja de horas del mes</h1>
          <p className="mt-1 text-sm text-muted-foreground">Muestra con datos de ejemplo. Las horas salen de Maven; aquí se revisan, se corrigen, se aprueban y se descargan.</p>
        </div>
        <Pildora etiqueta="Qué pantalla" valor={vista} onCambio={setVista}
          fichas={[{ k: "equipo", etq: "Todas las hojas" }, { k: "hoja", etq: "Una hoja" }, { k: "persona", etq: "Lo que ve la persona" }, { k: "ajustes", etq: "Ajustes" }]} />
        {vista === "equipo" ? <Equipo abrir={() => setVista("hoja")} /> : vista === "hoja" ? <UnaHoja /> : vista === "persona" ? <LaPersona /> : <Ajustes />}
      </div>
    </div>
  );
}
