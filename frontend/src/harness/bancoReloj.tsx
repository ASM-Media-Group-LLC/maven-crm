// MUESTRA (08/12/2026): el «modo reloj» de una Posición, lo que Hubstaff hace y Maven
// todavía no. Decisiones del dueño: una Posición o trabaja en Cowork o trabaja con
// reloj; la persona prende y apaga su reloj; pausas las mismas de Cowork; la persona
// solo ve sus horas. /harness.html?ver=reloj[&v=persona|jefe][&tema=claro]
// Es solo una muestra con datos de ejemplo: no guarda ni lee nada.
import { useState } from "react";
import { Camera, ChevronDown, Clock, FolderKanban, Timer, Users } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { Switch } from "@/components/ui/switch";
import { UserAvatar } from "@/components/UserAvatar";
import { CabezaBloque, FranjaNumeros, MarcoArgos, Pildora, PUNTO_LEYENDA } from "@/components/hr/PiezasArgos";
import { TarjetaTurno } from "@/components/turno/PiezasTurno";

type Vista = "posicion" | "persona" | "jefe";

function Fila({ titulo, sub, children }: { titulo: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-border/50 py-3 first:border-t-0">
      <div className="min-w-0">
        <p className="text-sm font-medium">{titulo}</p>
        {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Elegir({ valor }: { valor: string }) {
  return (
    <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-foreground/[0.07] px-3 text-xs font-medium">
      {valor}<ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
    </span>
  );
}

function LaPosicion() {
  const [modo, setModo] = useState<"cowork" | "reloj">("reloj");
  const [solo, setSolo] = useState(false);
  return (
    <MarcoArgos>
      <CabezaBloque icono={<Users />} titulo="Cómo trabaja esta Posición" sub="Posición de ejemplo: Diseño. Se elige una sola forma."
        derecha={<Pildora etiqueta="Forma de trabajo" valor={modo} onCambio={setModo}
          fichas={[{ k: "cowork", etq: "En Cowork" }, { k: "reloj", etq: "Con reloj" }]} />} />
      {modo === "cowork" ? (
        <p className="px-1 text-sm text-muted-foreground">
          Trabaja en una sala de Cowork con cámara y pantalla en vivo, y Argos acompaña todo el turno. Es como funciona hoy; no cambia nada.
        </p>
      ) : (
        <div className="px-1">
          <p className="pb-2 text-sm text-muted-foreground">
            La persona prende y apaga su reloj en la computadora. No entra a Cowork para trabajar y no usa cámara.
          </p>
          <Fila titulo="Capturas de pantalla" sub="Cuántas se toman cada 10 minutos, en un momento al azar."><Elegir valor="1 cada 10 minutos" /></Fila>
          <Fila titulo="Medir actividad" sub="Porcentaje del tiempo en que hubo teclado o mouse."><Switch checked aria-label="Medir actividad" /></Fila>
          <Fila titulo="Tiempo sin moverse" sub="Después de 5 minutos quieta, ¿qué pasa con ese rato?"><Elegir valor="Preguntarle" /></Fila>
          <Fila titulo="Proyecto" sub="En qué trabaja. Sale solo el de su Posición y lo puede cambiar."><Elegir valor="Diseño de marca" /></Fila>
          <Fila titulo="El reloj se prende solo" sub="Arranca al abrir Maven en la computadora, dentro de su horario.">
            <Switch checked={solo} onCheckedChange={setSolo} aria-label="El reloj se prende solo" />
          </Fila>
          <Fila titulo="Tiempo fuera de su horario" sub="Cuenta solo si su jefe o RR. HH. lo aprueba."><Switch checked aria-label="Tiempo fuera de su horario" /></Fila>
          <Fila titulo="Agregar tiempo a mano" sub="Puede pedir que le sumen un rato que el reloj no contó. Siempre pasa por aprobación."><Switch aria-label="Agregar tiempo a mano" /></Fila>
          <Fila titulo="Pausas" sub="Las mismas de Cowork: comida y baño, con los minutos de la Posición."><span className="text-xs text-muted-foreground">Comida 60 min · Baño 10 min</span></Fila>
        </div>
      )}
    </MarcoArgos>
  );
}

function LaPersona() {
  const { t } = useLanguage();
  return (
    <div className="flex flex-wrap items-start gap-5">
      <div className="flex w-[17rem] shrink-0 flex-col gap-2">
        <p className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Su reloj, en el menú</p>
        <div className="vidrio flex flex-col gap-2.5 p-3">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-foreground/[0.04] px-2.5 py-2">
            <span className="flex min-w-0 items-center gap-2 text-sm"><FolderKanban className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="truncate">Diseño de marca</span></span>
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
          </div>
          <TarjetaTurno estado="en_turno" entrada="9:02 AM" horario="9:00 AM – 6:00 PM" transcurridoSeg={3 * 3600 + 41 * 60 + 12} soloRegistro t={t} />
        </div>
      </div>
      <MarcoArgos className="min-w-0 flex-1 basis-[22rem]">
        <CabezaBloque icono={<Clock />} titulo="Mis horas" sub="Es lo único que la persona ve de su trabajo: sus horas." />
        <FranjaNumeros etiqueta="Mis horas" casillas={[
          { k: "hoy", etq: "Hoy", valor: "3 h 40" },
          { k: "sem", etq: "Esta semana", valor: "27 h" },
          { k: "pausa", etq: "Pausas de hoy", valor: "12 min" },
        ]} />
        <div className="px-1">
          {[["Lunes", "8 h"], ["Martes", "7 h 50"], ["Miércoles", "7 h 30"], ["Hoy", "3 h 40, en curso"]].map(([d, h]) => (
            <Fila key={d} titulo={d}><span className="text-sm tabular-nums text-muted-foreground">{h}</span></Fila>
          ))}
        </div>
      </MarcoArgos>
    </div>
  );
}

const TRAMOS = [
  { ini: "9:02 AM", fin: "12:30 PM", dur: "3 h 28", act: 62, quieta: "4 min", desde: 9.03, hasta: 12.5, clase: PUNTO_LEYENDA.trabajo, que: "Diseño de marca" },
  { ini: "12:30 PM", fin: "1:28 PM", dur: "58 min", act: null, quieta: "", desde: 12.5, hasta: 13.47, clase: PUNTO_LEYENDA.comida, que: "Comida" },
  { ini: "1:28 PM", fin: "5:10 PM", dur: "3 h 42", act: 55, quieta: "11 min", desde: 13.47, hasta: 17.17, clase: PUNTO_LEYENDA.trabajo, que: "Diseño de marca" },
  { ini: "5:10 PM", fin: "6:01 PM", dur: "51 min", act: 71, quieta: "0 min", desde: 17.17, hasta: 18.02, clase: PUNTO_LEYENDA.trabajo, que: "Página web" },
];
const CAPTURAS = [[62, "9:02"], [48, "9:10"], [77, "9:20"], [31, "9:30"], [66, "9:40"], [58, "9:50"]] as const;

function ElJefe() {
  const [que, setQue] = useState<"tramos" | "capturas">("tramos");
  const pct = (h: number) => `${((h - 8) / 11) * 100}%`;
  return (
    <MarcoArgos>
      <CabezaBloque icono={<Timer />}
        titulo={<span className="flex items-center gap-2"><UserAvatar name="Laura Méndez" size="sm" />Laura Méndez</span>}
        sub="Hoja de horas de hoy · Posición: Diseño · trabaja con reloj"
        derecha={<Pildora etiqueta="Qué ver" valor={que} onCambio={setQue} fichas={[{ k: "tramos", etq: "El día" }, { k: "capturas", etq: "Capturas" }]} />} />
      <FranjaNumeros etiqueta="Resumen del día" casillas={[
        { k: "trab", etq: "Trabajado", valor: "8 h" },
        { k: "act", etq: "Actividad", valor: "60 %", ayuda: "Parte del tiempo con teclado o mouse" },
        { k: "quieta", etq: "Sin moverse", valor: "15 min" },
        { k: "mano", etq: "A mano", valor: "0 min" },
      ]} />
      {que === "tramos" ? (
        <>
          <div className="px-1">
            <div className="relative h-3 overflow-hidden rounded-full bg-foreground/[0.07]">
              {TRAMOS.map((x) => <span key={x.ini} className={`absolute inset-y-0 ${x.clase}`} style={{ left: pct(x.desde), width: `calc(${pct(x.hasta)} - ${pct(x.desde)})` }} />)}
            </div>
            <div className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>8 AM</span><span>12 PM</span><span>4 PM</span><span>7 PM</span></div>
          </div>
          <div className="px-1">
            {TRAMOS.map((x) => (
              <div key={x.ini} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-t border-border/50 py-3 first:border-t-0 sm:grid-cols-[1.4fr_1fr_1fr_1fr]">
                <span className="flex items-center gap-2 text-sm font-medium"><span className={`h-2 w-2 rounded-full ${x.clase}`} aria-hidden />{x.que}</span>
                <span className="text-sm tabular-nums text-muted-foreground">{x.ini} – {x.fin}</span>
                <span className="text-sm tabular-nums">{x.dur}</span>
                <span className="text-xs text-muted-foreground">{x.act == null ? "Pausa, no se paga" : `${x.act} % de actividad · ${x.quieta} sin moverse`}</span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="px-1">
          <p className="pb-3 text-xs text-muted-foreground">Una captura cada 10 minutos. Debajo, cuánta actividad hubo en ese rato.</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {CAPTURAS.map(([a, h]) => (
              <div key={h} className="min-w-0">
                <div className="flex aspect-video items-center justify-center rounded-lg bg-foreground/[0.07]"><Camera className="h-5 w-5 text-muted-foreground/60" /></div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-foreground/[0.08]">
                  <div className={`h-full rounded-full ${a >= 50 ? "bg-success" : "bg-warning"}`} style={{ width: `${a}%` }} />
                </div>
                <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">{h} AM · {a} %</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </MarcoArgos>
  );
}

export default function BancoReloj({ vistaInicial }: { vistaInicial: string | null }) {
  const [vista, setVista] = useState<Vista>(vistaInicial === "persona" || vistaInicial === "jefe" ? vistaInicial : "posicion");
  return (
    <div className="min-h-screen bg-background p-4 text-foreground sm:p-6">
      <div className="mx-auto flex max-w-5xl flex-col gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Trabajar con reloj</h1>
          <p className="mt-1 text-sm text-muted-foreground">Muestra con datos de ejemplo. Una Posición trabaja en Cowork o trabaja con reloj; aquí se ve la segunda.</p>
        </div>
        <Pildora etiqueta="Qué pantalla" valor={vista} onCambio={setVista}
          fichas={[{ k: "posicion", etq: "La Posición" }, { k: "persona", etq: "Lo que ve la persona" }, { k: "jefe", etq: "Lo que ve su jefe" }]} />
        {vista === "posicion" ? <LaPosicion /> : vista === "persona" ? <LaPersona /> : <ElJefe />}
      </div>
    </div>
  );
}
