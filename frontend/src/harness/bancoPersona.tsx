// Banco de pruebas: la ficha de la persona con la estética de Shift (29/11/2026).
// /harness.html?ver=persona[&tema=claro][&pestana=paso|resumen]
// Datos de mentira: hoy, a medio turno (ver FILA).
// La cabecera usa las mismas piezas que la ficha (PiezasPersona);
// el resumen, «Lo que pasó» y Argos son los componentes de verdad.
import { useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Download } from "lucide-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/UserAvatar";
import { useLanguage } from "@/hooks/useLanguage";
import { armarFila, instanteBogota, numerosDeLaFila } from "@/lib/turnoTabla";
import { LoQuePaso, ResumenDelTurno } from "@/components/hr/TurnoTabla";
import { TarjetaArgos } from "@/components/hr/TarjetaArgos";
import { CasillaNumero, FRANJA_NUMEROS, PANEL, PestanasPersona, humano } from "@/components/hr/PiezasPersona";
import type { CapturaDia, DiaExpediente } from "@/hooks/useExpedienteEmpleado";
import { EscucharVoz } from "@/components/hr/EscucharVoz";
import { agruparFrases, frasesFueraDeCowork, frasesDeGrave } from "@/lib/vozArgos";

// HOY, A MEDIO TURNO (29/11/2026, la revisión de Alvaro): turno AM 8:00 AM – 4:00 PM,
// entró 8:07 (8 min tarde), comió 12:31 – 1:02, fue al baño dos veces, 2 avisos de Argos.
// El mes todavía no llega: arriba, lo que se sabe sale de la fila de Shift.
const DIA = "2026-11-29";
const h = (x: string) => instanteBogota(DIA, x);
const AHORA = h("13:20");

const FILA = armarFila(DIA, {
  userId: "laura", nombre: "Laura Méndez",
  horario: { entrada: "08:00:00", salida: "16:00:00", toleranciaMin: 5, confirmado: true, comidaMin: 30, banoMin: 10 },
  segmentos: [
    { estado: "activo", inicio: h("08:07"), fin: h("09:40") },
    { estado: "sin_camara", inicio: h("09:40"), fin: h("09:52") },
    { estado: "activo", inicio: h("09:52"), fin: h("10:05") },
    { estado: "pausa", inicio: h("10:05"), fin: h("10:14") },
    { estado: "activo", inicio: h("10:14"), fin: h("11:20") },
    { estado: "pausa", inicio: h("11:20"), fin: h("11:26") },
    { estado: "activo", inicio: h("11:26"), fin: h("12:10") },
    { estado: "sin_conexion", inicio: h("12:10"), fin: h("12:16") },
    { estado: "activo", inicio: h("12:16"), fin: h("12:31") },
    { estado: "pausa", inicio: h("12:31"), fin: h("13:02") },
    { estado: "activo", inicio: h("13:02"), fin: h("13:19") },
  ],
  pausas: [
    { kind: "bano", inicio: h("10:05"), fin: h("10:14"), autoCerrada: false },
    { kind: "bano", inicio: h("11:20"), fin: h("11:26"), autoCerrada: false },
    { kind: "almuerzo", inicio: h("12:31"), fin: h("13:02"), autoCerrada: false },
  ],
  avisos: [
    { tipo: "camara_apagada", at: h("09:41"), escalado: false, cerrado: true, cerradoAt: h("09:52"), frases: ["Tienes la cámara apagada. Por favor, enciéndela o márcate como break o baño."] },
    { tipo: "fuera_cowork", at: h("10:05"), escalado: true, cerrado: true, cerradoAt: h("10:17"), frases: frasesFueraDeCowork(5) },
    { tipo: "sin_actividad", at: h("11:40"), escalado: false, cerrado: true, cerradoAt: h("11:42"), frases: frasesDeGrave("sin_actividad", false) },
    { tipo: "sin_pantalla", at: h("12:40"), escalado: false, cerrado: true, cerradoAt: h("12:44") },
    { tipo: "fuera_cuadro", at: h("13:08"), escalado: true, cerrado: false, frases: ["Por favor, acomódate frente a la cámara.", "No se te ve la cara. Colócate frente a la cámara, por favor.", "Te estoy reportando con tu supervisor: no te veo en la cámara. Ponte frente a la cámara ya.", ...Array(9).fill("Ya le avisé a tu supervisor. Vuelve a ponerte frente a la cámara.")] },
  ],
  marcas: [{ inicio: h("08:07"), fin: null, cierre: null }],
}, AHORA);

const cap = (i: number, hhmm: string, fuera = false): CapturaDia => ({
  id: `c${i}`, tipo: "pantalla", path: `falso/${i}.jpg`, nasPath: null, enNas: false,
  fueraDeLugar: fuera, veredicto: fuera ? "Instagram Reels · Mirando videos que no son de su trabajo" : "Maven CRM · Respondiendo mensajes de sus creadoras",
  caraVisible: true, perdonado: false, createdAt: new Date(h(hhmm)).toISOString(),
});
const DIA_EXP: DiaExpediente = {
  fecha: DIA, horas: 3.4, faltas: [], minutosPausaDeMas: 0,
  capturas: [cap(1, "09:30"), cap(2, "10:05", true), cap(3, "10:50"), cap(4, "11:20", true), cap(5, "12:00"), cap(6, "12:30", true), cap(7, "12:55")],
  segActivo: 3 * 3600, segSinPantalla: 0, segSinCamara: 0, segFueraCamara: 0, segPausa: 0, segSinConexion: 0, minFueraCowork: 0,
  entroAt: new Date(h("08:07")).toISOString(), salioAt: null,
  nota: { valor: 64, banda: "ojo", factores: [
    { clave: "pantalla", sub: 100 } as never, { clave: "camara", sub: 93 } as never, { clave: "atencion", sub: 57 } as never,
  ] },
} as DiaExpediente;

type Pestana = "resumen" | "paso" | "dia" | "pago" | "avisos" | "apps";

function Banco({ pestanaInicial }: { pestanaInicial: Pestana }) {
  const { t } = useLanguage();
  const [pestana, setPestana] = useState<Pestana>(pestanaInicial);
  // Lo mismo que la ficha: con el mes aún cargando, la nota y las faltas en «—» y lo
  // demás de su fila de Shift (numerosDeLaFila).
  const vivo = numerosDeLaFila(FILA);
  const casillas = [
    { k: "nota", etq: t("hr.exp.nota"), v: "—", unidad: "/ 100", sub: "", punto: null },
    { k: "entro", etq: t("hr.persona.c.entro"), v: "8:07 AM", sub: t("hr.persona.sub.tarde", { d: humano(t, FILA.tardeMin ?? 0) }), punto: "bg-warning" },
    { k: "horas", etq: t("hr.exp.corto.horas"), v: humano(t, vivo.conectadoMin), sub: t("hr.persona.sub.deTurno", { b: humano(t, 480) }), punto: null },
    { k: "foco", etq: t("hr.persona.c.revision"), v: "86%", sub: t("hr.persona.sub.fuera", { n: 1 }), punto: "bg-destructive" },
    { k: "sinPantalla", etq: t("hr.exp.corto.sinPantalla"), v: humano(t, vivo.sinPantallaMin), sub: t("hr.persona.sub.permitido", { n: humano(t, 40) }), punto: vivo.sinPantallaMin > 40 ? "bg-destructive" : vivo.sinPantallaMin > 32 ? "bg-warning" : null },
    { k: "faltas", etq: t("hr.exp.corto.faltas"), v: "—", sub: "", punto: null },
    { k: "pausas", etq: t("hr.exp.corto.pausas"), v: humano(t, vivo.pausasDeMasMin), sub: t("hr.persona.sub.comidaBano"), punto: vivo.pausasDeMasMin ? "bg-warning" : null },
  ];
  return (
    <div className="mx-auto max-w-6xl">
      <section className="mt-2 w-full">
        <div className="flex flex-col items-center gap-4 text-center md:flex-row md:items-center md:gap-5 md:text-left">
          <div className="shrink-0 rounded-full bg-gradient-to-br from-primary/20 to-accent/20 p-1">
            <UserAvatar name="Laura Méndez" seed="85726405-3037-456a-9af2-c167f707237a:qsv2tq" size="lg" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="break-words font-display text-xl font-bold tracking-tight text-foreground md:text-2xl">Laura Méndez</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">{t("hr.exp.title")} · 8:00 AM – 4:00 PM</p>
          </div>
          <Button variant="outline" className="w-full gap-2 rounded-full md:w-auto"><Download className="h-4 w-4" />{t("posiciones.c.descargar_reporte")}</Button>
        </div>
        <div className="mt-5 flex flex-col items-center gap-2 border-t border-border/40 pt-4 md:flex-row md:justify-between">
          <span className="text-xs text-muted-foreground">{t("hr.exp.sub")}</span>
          <div className="flex min-w-0 items-center gap-1">
            <div className="flex h-8 items-center rounded-full border border-border/50">
              <button type="button" className="flex h-8 w-7 items-center justify-center text-muted-foreground"><ChevronLeft className="h-4 w-4" /></button>
              <span className="min-w-[6rem] px-1 text-center text-xs font-medium">{t("hr.exp.hoy")}</span>
              <button type="button" className="flex h-8 w-7 items-center justify-center text-muted-foreground"><ChevronRight className="h-4 w-4" /></button>
            </div>
            <button type="button" className="h-8 rounded-full px-2.5 text-xs font-medium text-primary">{t("hr.turno.hoy")}</button>
            <button type="button" className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground"><CalendarDays className="h-4 w-4" /></button>
          </div>
        </div>
      </section>
      <div className="mt-5">
        <div className={FRANJA_NUMEROS}>
          {casillas.map((x) => (
            <button key={x.k} type="button" className={`flex min-w-0 flex-col items-center gap-1 px-2 py-2.5 text-center transition hover:bg-foreground/[0.03] ${x.k === "nota" ? "col-span-3 sm:col-span-1" : ""}`}>
              <CasillaNumero etq={x.etq} valor={x.v} unidad={x.unidad} sub={x.sub} punto={x.punto} />
            </button>
          ))}
        </div>
      </div>
      <div className="mt-5">
        <PestanasPersona<Pestana> valor={pestana} onCambio={setPestana} items={[
          ["resumen", t("hr.exp.tab.resumen")], ["paso", t("hr.persona.tab.paso")], ["dia", t("hr.exp.tab.dia")],
          ["pago", t("hr.exp.tab.pago")], ["avisos", t("hr.exp.tab.avisos")], ["apps", t("hr.exp.tab.apps")],
        ]} />
      </div>
      {pestana === "resumen" && (
        <>
          <div className="mt-4"><ResumenDelTurno f={FILA} t={t} calculadoAt={AHORA} /></div>
          <TarjetaArgos nombre="Laura Méndez" dia={DIA_EXP} horario={{ entrada: "08:00", salida: "16:00" }} />
        </>
      )}
      {pestana === "paso" && (
        <div className={`mt-4 ${PANEL}`}><LoQuePaso f={FILA} t={t} ahora={AHORA} sinTitulo detalle={(ev) => ev.aviso?.frases?.length ? (
          <ul className="flex flex-col gap-1.5 text-sm">
            {agruparFrases(ev.aviso.frases).map((x) => (
              <li key={x.frase} className="flex items-start justify-between gap-3">
                <span>«{x.frase}»{x.veces > 1 && <span className="ml-1.5 text-xs text-muted-foreground">×{x.veces}</span>}</span>
                <EscucharVoz texto={x.frase} />
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">…</p>} /></div>
      )}
    </div>
  );
}

export default function BancoPersona({ pestana }: { pestana: string | null }) {
  return (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TooltipProvider>
        <div className="min-h-screen bg-background p-4 text-foreground sm:p-6">
          <Banco pestanaInicial={(pestana as Pestana) ?? "resumen"} />
        </div>
      </TooltipProvider>
    </QueryClientProvider>
  );
}
