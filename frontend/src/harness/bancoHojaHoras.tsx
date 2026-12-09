// MUESTRA (08/12/2026): hojas de horas COPIADAS DE HUBSTAFF, pantalla por pantalla.
// Visto en la cuenta de Kash (solo lectura) y en la ayuda oficial de Hubstaff:
//  · «View & edit timesheets»: Día / Semana, línea del día, tabla Proyecto · Actividad ·
//    Sin moverse · A mano · Duración · Horario, acciones Editar / Dividir / Borrar,
//    elegir columnas, descargar PDF o CSV, «Agregar tiempo» con motivo de una lista.
//  · «Approvals»: pestañas Abiertas / Enviadas / Aprobadas / Negadas / Todas y
//    «Pedidos de tiempo a mano». La persona Envía (o retira); el jefe Aprueba o Niega.
//    Enviar o aprobar bloquea; negar la vuelve a abrir. Sin aprobar no entra a planilla.
//  · Ajustes: aprobación (por defecto y por persona), período, tiempo a mano, motivos.
// /harness.html?ver=hoja-horas[&v=aprobar|persona|ajustes]
// Solo es una muestra con datos de ejemplo: no guarda ni lee nada.
import { useState } from "react";
import { CalendarDays, Check, ChevronDown, Columns3, Download, Plus, Send, Settings2, Undo2, X } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { UserAvatar } from "@/components/UserAvatar";
import { CabezaBloque, FranjaNumeros, MarcoArgos, Pildora, PUNTO_LEYENDA } from "@/components/hr/PiezasArgos";

type Vista = "ver" | "aprobar" | "persona" | "ajustes";
type Estado = "abierta" | "enviada" | "aprobada" | "negada";

const ESTADO: Record<Estado, { etq: string; punto: string }> = {
  abierta: { etq: "Abierta", punto: PUNTO_LEYENDA.gris },
  enviada: { etq: "Enviada", punto: PUNTO_LEYENDA.sinCamara },
  aprobada: { etq: "Aprobada", punto: PUNTO_LEYENDA.trabajo },
  negada: { etq: "Negada", punto: PUNTO_LEYENDA.aviso },
};
const MOTIVOS = ["Olvidé prender o apagar el reloj", "Marqué en la tarea equivocada", "Estaba en una llamada", "Otro"];

const HOJAS: Array<{ n: string; pos: string; horas: string; mano: string; act: string; extra: string; e: Estado }> = [
  { n: "Laura Méndez", pos: "Diseño", horas: "152 h", mano: "2 h", act: "58 %", extra: "—", e: "enviada" },
  { n: "Andrés Rojas", pos: "Ventas", horas: "160 h", mano: "—", act: "63 %", extra: "—", e: "aprobada" },
  { n: "Paola Vargas", pos: "Soporte", horas: "148 h", mano: "4 h", act: "49 %", extra: "—", e: "negada" },
  { n: "Mateo Salas", pos: "Diseño", horas: "141 h", mano: "—", act: "55 %", extra: "—", e: "abierta" },
  { n: "Sofía Pardo", pos: "Soporte", horas: "166 h", mano: "—", act: "61 %", extra: "6 h", e: "enviada" },
];

const TRAMOS: Array<{ que: string; act: string; quieto: string; mano: string; dur: string; hora: string; pausa?: boolean; aMano?: string }> = [
  { que: "Trabajo", act: "55 %", quieto: "0 %", mano: "0 %", dur: "3 h 33", hora: "10:01 AM – 1:34 PM" },
  { que: "Comida", act: "—", quieto: "—", mano: "—", dur: "59 min", hora: "1:34 PM – 2:34 PM", pausa: true },
  { que: "Trabajo", act: "61 %", quieto: "4 %", mano: "0 %", dur: "3 h 58", hora: "2:34 PM – 6:32 PM" },
  { que: "Trabajo", act: "—", quieto: "—", mano: "100 %", dur: "58 min", hora: "8:25 PM – 9:23 PM", aMano: "Estaba en una llamada · lo agregó Ana Ruiz" },
];
// Línea del día (de 6 AM a 10 PM): dónde empieza y cuánto ocupa cada tramo, en %.
const BARRA = [{ i: 25, w: 22, c: PUNTO_LEYENDA.trabajo }, { i: 47, w: 6, c: PUNTO_LEYENDA.sinCamara }, { i: 53, w: 25, c: PUNTO_LEYENDA.trabajo }, { i: 90, w: 6, c: PUNTO_LEYENDA.gris }];
const SEMANA = [["Lun 30", "8 h"], ["Mar 1", "8 h 10"], ["Mié 2", "7 h 30"], ["Jue 3", "8 h"], ["Vie 4", "8 h 29"], ["Sáb 5", "—"], ["Dom 6", "—"]];

function Chip({ e }: { e: Estado }) {
  return (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-foreground/[0.07] px-2.5 text-xs font-medium">
      <span className={`h-1.5 w-1.5 rounded-full ${ESTADO[e].punto}`} aria-hidden />{ESTADO[e].etq}
    </span>
  );
}
function Boton({ children, fuerte, onClick, etq }: { children: React.ReactNode; fuerte?: boolean; onClick?: () => void; etq?: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={etq}
      className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition ${
        fuerte ? "bg-foreground/90 text-background hover:bg-foreground" : "bg-foreground/[0.07] hover:bg-foreground/[0.12]"}`}>
      {children}
    </button>
  );
}
function Dato({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-foreground/[0.07] px-3 text-xs font-medium">{children}</span>;
}
const CAMPO = "h-9 rounded-lg border border-border/60 bg-background px-2.5 text-sm text-foreground";

function AgregarTiempo({ cerrar }: { cerrar: () => void }) {
  return (
    <div className="mx-1 flex flex-wrap items-end gap-3 rounded-xl bg-foreground/[0.04] p-3">
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">Día<input defaultValue="Vie 4 dic" className={`${CAMPO} w-28`} /></label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">Desde<input defaultValue="8:00 AM" className={`${CAMPO} w-24`} /></label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">Hasta<input defaultValue="9:00 AM" className={`${CAMPO} w-24`} /></label>
      <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-xs text-muted-foreground">Motivo (obligatorio)
        <select className={CAMPO} defaultValue="">{["", ...MOTIVOS].map((m) => <option key={m} value={m}>{m || "¿Por qué agregas este tiempo?"}</option>)}</select>
      </label>
      <label className="flex h-9 items-center gap-2 text-xs text-muted-foreground"><Switch aria-label="Es una pausa" />Es una pausa</label>
      <Boton onClick={cerrar}>Cancelar</Boton><Boton fuerte onClick={cerrar}><Check className="h-3.5 w-3.5" />Guardar</Boton>
    </div>
  );
}

function VerYCorregir({ soloVer }: { soloVer?: boolean }) {
  const [modo, setModo] = useState<"dia" | "semana">("dia");
  const [agregando, setAgregando] = useState(false);
  const [menu, setMenu] = useState<number | null>(null);
  const [baja, setBaja] = useState(false);
  return (
    <MarcoArgos>
      <CabezaBloque icono={<CalendarDays />} titulo={soloVer ? "Mis horas" : "Ver y corregir horas"}
        sub={soloVer ? "Tus horas, día por día." : <span className="flex items-center gap-2"><UserAvatar name="Laura Méndez" size="sm" />Laura Méndez · Diseño</span>}
        derecha={<>
          <Pildora etiqueta="Vista" valor={modo} onCambio={(k) => setModo(k as "dia" | "semana")} fichas={[{ k: "dia", etq: "Día" }, { k: "semana", etq: "Semana" }]} />
          <Dato><CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />{modo === "dia" ? "Vie 4 dic" : "30 nov – 6 dic"}</Dato>
          {!soloVer && <Boton etq="Elegir columnas"><Columns3 className="h-3.5 w-3.5" /></Boton>}
          <span className="relative">
            <Boton etq="Descargar" onClick={() => setBaja(!baja)}><Download className="h-3.5 w-3.5" /><ChevronDown className="h-3 w-3" /></Boton>
            {baja && <span className="absolute right-0 top-9 z-10 flex w-28 flex-col rounded-xl border border-border/60 bg-background p-1 text-xs shadow-lg">
              {["En PDF", "En Excel"].map((x) => <button key={x} type="button" onClick={() => setBaja(false)} className="rounded-lg px-2.5 py-1.5 text-left hover:bg-foreground/[0.07]">{x}</button>)}</span>}
          </span>
          {!soloVer && <Boton fuerte onClick={() => setAgregando(true)}><Plus className="h-3.5 w-3.5" />Agregar tiempo</Boton>}
        </>} />
      {agregando && <AgregarTiempo cerrar={() => setAgregando(false)} />}
      {modo === "dia" ? (
        <div className="px-1">
          <p className="text-sm font-semibold">Este día: 8 h 29</p>
          <div className="relative mt-2 h-3 rounded-full bg-foreground/[0.07]">
            {BARRA.map((b) => <span key={b.i} className={`absolute top-0 h-3 rounded-full ${b.c}`} style={{ left: `${b.i}%`, width: `${b.w}%` }} />)}
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-muted-foreground"><span>6 AM</span><span>12 PM</span><span>6 PM</span><span>10 PM</span></div>
          <div className="mt-4 hidden grid-cols-[1.3fr_1fr_1fr_1fr_1fr_1.6fr_auto] gap-x-3 pb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground sm:grid">
            <span>Tramo</span><span>Actividad</span><span>Sin moverse</span><span>A mano</span><span>Duración</span><span>Horario</span><span className="w-20" />
          </div>
          {TRAMOS.map((t, i) => (
            <div key={t.hora} className="border-t border-border/50 py-3">
              <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 sm:grid-cols-[1.3fr_1fr_1fr_1fr_1fr_1.6fr_auto]">
                <span className="flex items-center gap-2 text-sm font-medium"><span className={`h-2 w-2 rounded-full ${t.pausa ? PUNTO_LEYENDA.sinCamara : t.aMano ? PUNTO_LEYENDA.gris : PUNTO_LEYENDA.trabajo}`} aria-hidden />{t.que}</span>
                {[t.act, t.quieto, t.mano].map((v, k) => <span key={k} className="text-sm tabular-nums text-muted-foreground max-sm:hidden">{v}</span>)}
                <span className="text-sm font-medium tabular-nums">{t.dur}</span>
                <span className="text-sm tabular-nums text-muted-foreground max-sm:hidden">{t.hora}</span>
                <span className="relative flex w-20 justify-end">
                  {!soloVer && <Boton onClick={() => setMenu(menu === i ? null : i)}>Acciones<ChevronDown className="h-3 w-3" /></Boton>}
                  {menu === i && <span className="absolute right-0 top-9 z-10 flex w-36 flex-col rounded-xl border border-border/60 bg-background p-1 text-xs shadow-lg">
                    {["Editar el tramo", "Dividir el tramo", "Borrar el tramo"].map((x) => <button key={x} type="button" onClick={() => setMenu(null)} className="rounded-lg px-2.5 py-1.5 text-left hover:bg-foreground/[0.07]">{x}</button>)}</span>}
                </span>
              </div>
              {t.aMano && <p className="mt-1 text-xs text-muted-foreground">Tiempo a mano · {t.aMano}</p>}
            </div>
          ))}
        </div>
      ) : (
        <div className="px-1">
          <p className="text-sm font-semibold">Total de la semana: 40 h 09</p>
          <div className="mt-3 grid grid-cols-4 gap-y-3 sm:grid-cols-7">
            {SEMANA.map(([d, h]) => <div key={d} className="border-l border-border/50 px-3 first:border-l-0"><p className="text-xs text-muted-foreground">{d}</p><p className="mt-1 text-sm font-medium tabular-nums">{h}</p></div>)}
          </div>
        </div>
      )}
    </MarcoArgos>
  );
}

function Aprobaciones({ comoPersona }: { comoPersona?: boolean }) {
  const [caja, setCaja] = useState<"hojas" | "pedidos">("hojas");
  const [tab, setTab] = useState<Estado | "todas">(comoPersona ? "abierta" : "enviada");
  const [est, setEst] = useState<Record<string, Estado>>(Object.fromEntries(HOJAS.map((h) => [h.n, h.e])));
  const [abierta, setAbierta] = useState<string | null>(null);
  const base = comoPersona ? HOJAS.filter((h) => h.n === "Mateo Salas") : HOJAS;
  const lista = base.filter((h) => tab === "todas" || est[h.n] === tab);
  const pon = (n: string, e: Estado) => setEst({ ...est, [n]: e });
  return (
    <MarcoArgos>
      <CabezaBloque icono={<Check />} titulo={comoPersona ? "Mi hoja de horas" : "Aprobaciones"}
        sub={comoPersona ? "Al terminar el mes, envía tu hoja. Si no la envías o no te la aprueban, esas horas no entran al pago." : "Las hojas de cada persona en el período. Lo que no se aprueba no entra a la planilla."}
        derecha={<Dato><CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />1 – 31 dic 2026</Dato>} />
      {!comoPersona && <div className="px-1"><Pildora etiqueta="Bandeja" valor={caja} onCambio={(k) => setCaja(k as "hojas" | "pedidos")} fichas={[{ k: "hojas", etq: "Hojas de horas" }, { k: "pedidos", etq: "Pedidos de tiempo a mano" }]} /></div>}
      {caja === "pedidos" ? (
        <div className="px-1">
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 py-3">
            <span className="flex items-center gap-2.5"><UserAvatar name="Paola Vargas" size="sm" /><span><span className="block text-sm font-medium">Paola Vargas</span><span className="block text-xs text-muted-foreground">Pide 2 horas · Mar 1 dic, 4:00 PM – 6:00 PM · Olvidé prender o apagar el reloj</span></span></span>
            <span className="flex gap-1.5"><Boton><X className="h-3.5 w-3.5" />Negar</Boton><Boton fuerte><Check className="h-3.5 w-3.5" />Aprobar</Boton></span>
          </div>
        </div>
      ) : (
        <>
          <div className="px-1"><Pildora etiqueta="Estado" valor={tab} onCambio={(k) => setTab(k as Estado | "todas")}
            fichas={[{ k: "abierta", etq: "Abiertas" }, { k: "enviada", etq: "Enviadas" }, { k: "aprobada", etq: "Aprobadas" }, { k: "negada", etq: "Negadas" }, { k: "todas", etq: "Todas" }]} /></div>
          <div className="px-1">
            <div className="hidden grid-cols-[1.6fr_1fr_1fr_1fr_1fr_auto] gap-x-3 pb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground sm:grid">
              <span>Persona</span><span>Horas</span><span>A mano</span><span>Actividad</span><span>Extra</span><span className="w-56" />
            </div>
            {lista.length === 0 && <p className="border-t border-border/50 py-6 text-center text-sm text-muted-foreground">No hay hojas en este estado.</p>}
            {lista.map((h) => { const e = est[h.n]; return (
              <div key={h.n} className="border-t border-border/50 py-3">
                <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 sm:grid-cols-[1.6fr_1fr_1fr_1fr_1fr_auto]">
                  <span className="flex min-w-0 items-center gap-2.5"><UserAvatar name={h.n} size="sm" /><span className="min-w-0"><span className="block truncate text-sm font-medium">{h.n}</span><span className="block text-xs text-muted-foreground">{h.pos}</span></span></span>
                  <span className="text-sm font-medium tabular-nums max-sm:hidden">{h.horas}</span>
                  {[h.mano, h.act, h.extra].map((v, k) => <span key={k} className="text-sm tabular-nums text-muted-foreground max-sm:hidden">{v}</span>)}
                  <span className="flex flex-wrap items-center justify-end gap-1.5 sm:w-56">
                    <Chip e={e} />
                    {comoPersona && e === "abierta" && <Boton fuerte onClick={() => pon(h.n, "enviada")}><Send className="h-3.5 w-3.5" />Enviar</Boton>}
                    {comoPersona && e === "enviada" && <Boton onClick={() => pon(h.n, "abierta")}><Undo2 className="h-3.5 w-3.5" />Retirar envío</Boton>}
                    {!comoPersona && e === "enviada" && <Boton fuerte onClick={() => pon(h.n, "aprobada")}><Check className="h-3.5 w-3.5" />Aprobar</Boton>}
                    {!comoPersona && (e === "enviada" || e === "aprobada") && <Boton onClick={() => pon(h.n, "negada")}><X className="h-3.5 w-3.5" />Negar</Boton>}
                    <Boton onClick={() => setAbierta(abierta === h.n ? null : h.n)}>Detalle<ChevronDown className="h-3 w-3" /></Boton>
                  </span>
                </div>
                {abierta === h.n && <div className="mt-3 grid grid-cols-4 gap-y-3 rounded-xl bg-foreground/[0.04] p-3 sm:grid-cols-7">
                  {SEMANA.map(([d, x]) => <div key={d}><p className="text-xs text-muted-foreground">{d}</p><p className="mt-0.5 text-sm font-medium tabular-nums">{x}</p></div>)}</div>}
                {e === "enviada" || e === "aprobada" ? <p className="mt-1 text-xs text-muted-foreground">Bloqueada: en este período ya no se cambian ni se agregan horas. Negarla la vuelve a abrir, sin borrar nada.</p> : null}
              </div>); })}
          </div>
        </>
      )}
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
  const [cada, setCada] = useState("mes");
  const [aprob, setAprob] = useState(true);
  const [mano, setMano] = useState(true);
  return (
    <MarcoArgos>
      <CabezaBloque icono={<Settings2 />} titulo="Hojas de horas" sub="Ajustes de la empresa. Lo que aquí dice «por Posición» también se puede cambiar para una persona." />
      <div className="px-1">
        <FranjaNumeros etiqueta="Así lo tiene Kash en Hubstaff hoy" casillas={[
          { k: "p", etq: "Período", valor: "Mes, desde el 1" }, { k: "a", etq: "Aprobar hojas", valor: "Apagado" },
          { k: "m", etq: "Motivo al corregir", valor: "Obligatorio" }, { k: "t", etq: "Tiempo a mano", valor: "Casi nadie" },
        ]} />
        <Fila titulo="Crear y aprobar hojas de horas" sub="Cada persona recibe su hoja del período, la envía y su jefe la aprueba o la niega. Por Posición."><Switch checked={aprob} onCheckedChange={setAprob} aria-label="Crear y aprobar hojas" /></Fila>
        <Fila titulo="Período" sub="El corte es fijo, en la hora de la empresa.">
          <Pildora etiqueta="Período" valor={cada} onCambio={setCada} fichas={[{ k: "semana", etq: "Semana" }, { k: "dos", etq: "Cada 2 semanas" }, { k: "quincena", etq: "1–15 y 16–fin" }, { k: "mes", etq: "Mes" }]} />
        </Fila>
        <Fila titulo="Puede agregar o cambiar tiempo a mano" sub="Por Posición."><Switch checked={mano} onCheckedChange={setMano} aria-label="Tiempo a mano" /></Fila>
        {mano && <Fila titulo="El tiempo a mano necesita aprobación" sub="Apagado: vale al momento, con motivo y rastro. Prendido: va a «Pedidos de tiempo a mano»."><Switch aria-label="Tiempo a mano necesita aprobación" /></Fila>}
        <Fila titulo="Exigir motivo al agregar o cambiar tiempo" sub="Por Posición."><Switch checked aria-label="Exigir motivo" /></Fila>
        <Fila titulo="Lista de motivos" sub={MOTIVOS.join(" · ")}><Boton><Plus className="h-3.5 w-3.5" />Agregar motivo</Boton></Fila>
      </div>
    </MarcoArgos>
  );
}

export default function BancoHojaHoras({ vistaInicial }: { vistaInicial: string | null }) {
  const [vista, setVista] = useState<Vista>(vistaInicial === "aprobar" || vistaInicial === "persona" || vistaInicial === "ajustes" ? vistaInicial : "ver");
  return (
    <div className="min-h-screen bg-background p-4 text-foreground sm:p-6">
      <div className="mx-auto flex max-w-5xl flex-col gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Hojas de horas</h1>
          <p className="mt-1 text-sm text-muted-foreground">Muestra con datos de ejemplo, copiada de las pantallas de Hubstaff y con el estilo de Maven.</p>
        </div>
        <Pildora etiqueta="Qué pantalla" valor={vista} onCambio={(k) => setVista(k as Vista)}
          fichas={[{ k: "ver", etq: "Ver y corregir" }, { k: "aprobar", etq: "Aprobaciones" }, { k: "persona", etq: "Lo que ve la persona" }, { k: "ajustes", etq: "Ajustes" }]} />
        {vista === "ver" ? <VerYCorregir /> : vista === "aprobar" ? <Aprobaciones /> : vista === "ajustes" ? <Ajustes />
          : <><Aprobaciones comoPersona /><VerYCorregir soloVer /></>}
      </div>
    </div>
  );
}
