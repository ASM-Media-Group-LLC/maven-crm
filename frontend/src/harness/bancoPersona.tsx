// Banco de pruebas: la ficha de la persona con la estética de Shift (29/11/2026).
// /harness.html?ver=persona[&tema=claro][&pestana=paso|resumen]
// Datos de mentira con la forma del sábado 28 de Isabel (9:00 AM – 7:00 PM, entró 9:23,
// se fue a la 1:00 PM). La cabecera usa las mismas piezas que la ficha (PiezasPersona);
// el resumen, «Lo que pasó» y Argos son los componentes de verdad.
import { useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Download } from "lucide-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/UserAvatar";
import { useLanguage } from "@/hooks/useLanguage";
import { armarFila, instanteBogota } from "@/lib/turnoTabla";
import { LoQuePaso, ResumenDelTurno } from "@/components/hr/TurnoTabla";
import { TarjetaArgos } from "@/components/hr/TarjetaArgos";
import { CasillaNumero, FRANJA_NUMEROS, PANEL, PestanasPersona, humano } from "@/components/hr/PiezasPersona";
import type { CapturaDia, DiaExpediente } from "@/hooks/useExpedienteEmpleado";

const DIA = "2026-11-28";
const h = (x: string) => instanteBogota(DIA, x);

const FILA = armarFila(DIA, {
  userId: "isabel", nombre: "Isabel Tuiran",
  horario: { entrada: "09:00:00", salida: "19:00:00", toleranciaMin: 5, confirmado: true, comidaMin: 60, banoMin: 10 },
  segmentos: [
    { estado: "activo", inicio: h("09:23"), fin: h("10:40") },
    { estado: "sin_camara", inicio: h("10:40"), fin: h("10:52") },
    { estado: "activo", inicio: h("10:52"), fin: h("12:10") },
    { estado: "sin_conexion", inicio: h("12:10"), fin: h("12:16") },
    { estado: "activo", inicio: h("12:16"), fin: h("13:00") },
  ],
  pausas: [{ kind: "bano", inicio: h("11:30"), fin: h("11:36"), autoCerrada: false }],
  avisos: [
    { tipo: "camara_apagada", at: h("10:41"), escalado: false, cerrado: true, cerradoAt: h("10:52"), frases: ["Isabel, prende la cámara por favor."] },
    { tipo: "sin_pantalla", at: h("12:40"), escalado: true, cerrado: false },
  ],
  marcas: [{ inicio: h("09:23"), fin: h("13:00"), cierre: "persona" }],
}, h("23:59"));

const cap = (i: number, hhmm: string, fuera = false): CapturaDia => ({
  id: `c${i}`, tipo: "pantalla", path: `falso/${i}.jpg`, nasPath: null, enNas: false,
  fueraDeLugar: fuera, veredicto: fuera ? "Instagram Reels · Mirando videos que no son de su trabajo" : "Maven CRM · Respondiendo mensajes de sus creadoras",
  caraVisible: true, perdonado: false, createdAt: new Date(h(hhmm)).toISOString(),
});
const DIA_EXP: DiaExpediente = {
  fecha: DIA, horas: 3.4, faltas: [], minutosPausaDeMas: 0,
  capturas: [cap(1, "09:30"), cap(2, "10:05", true), cap(3, "10:50"), cap(4, "11:20", true), cap(5, "12:00"), cap(6, "12:30", true), cap(7, "12:55")],
  segActivo: 3 * 3600, segSinPantalla: 0, segSinCamara: 0, segFueraCamara: 0, segPausa: 0, segSinConexion: 0, minFueraCowork: 0,
  entroAt: new Date(h("09:23")).toISOString(), salioAt: new Date(h("13:00")).toISOString(),
  nota: { valor: 64, banda: "ojo", factores: [
    { clave: "pantalla", sub: 100 } as never, { clave: "camara", sub: 93 } as never, { clave: "atencion", sub: 57 } as never,
  ] },
} as DiaExpediente;

type Pestana = "resumen" | "paso" | "dia" | "pago" | "avisos" | "apps";

function Banco({ pestanaInicial }: { pestanaInicial: Pestana }) {
  const { t } = useLanguage();
  const [pestana, setPestana] = useState<Pestana>(pestanaInicial);
  const casillas = [
    { k: "nota", etq: t("hr.exp.nota"), v: "64", unidad: "/ 100", sub: t("hr.exp.banda.ojo"), punto: "bg-warning" },
    { k: "entro", etq: t("hr.persona.c.entro"), v: "9:23 AM", sub: t("hr.persona.sub.tarde", { d: humano(t, 23) }), punto: "bg-warning" },
    { k: "horas", etq: t("hr.exp.corto.horas"), v: humano(t, 204), sub: t("hr.persona.sub.deTurno", { b: humano(t, 600) }), punto: null },
    { k: "foco", etq: t("hr.persona.c.revision"), v: "57%", sub: t("hr.persona.sub.fuera", { n: 3 }), punto: "bg-destructive" },
    { k: "sinPantalla", etq: t("hr.exp.corto.sinPantalla"), v: humano(t, 0), sub: t("hr.persona.sub.permitido", { n: humano(t, 40) }), punto: null },
    { k: "faltas", etq: t("hr.exp.corto.faltas"), v: "0", sub: t("hr.persona.sub.enCamara"), punto: null },
    { k: "pausas", etq: t("hr.exp.corto.pausas"), v: humano(t, 0), sub: t("hr.persona.sub.comidaBano"), punto: null },
  ];
  return (
    <div className="mx-auto max-w-6xl">
      <section className="mt-2 w-full rounded-3xl border border-primary/10 bg-gradient-to-br from-primary/10 via-accent/5 to-transparent px-5 py-6 md:px-8 md:py-7">
        <div className="flex flex-col items-center gap-4 text-center md:flex-row md:items-center md:gap-5 md:text-left">
          <div className="shrink-0 rounded-full bg-gradient-to-br from-primary/20 to-accent/20 p-1">
            <UserAvatar name="Isabel Tuiran" seed="85726405-3037-456a-9af2-c167f707237a:qsv2tq" size="lg" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="break-words font-display text-xl font-bold tracking-tight text-foreground md:text-2xl">Isabel Tuiran</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">{t("hr.exp.title")} · 9:00 AM – 7:00 PM</p>
          </div>
          <Button variant="outline" className="w-full gap-2 rounded-full md:w-auto"><Download className="h-4 w-4" />{t("posiciones.c.descargar_reporte")}</Button>
        </div>
        <div className="mt-5 flex flex-col items-center gap-2 border-t border-border/40 pt-4 md:flex-row md:justify-between">
          <span className="text-xs text-muted-foreground">{t("hr.exp.sub")}</span>
          <div className="flex min-w-0 items-center gap-1">
            <div className="flex h-8 items-center rounded-full border border-border/50">
              <button type="button" className="flex h-8 w-7 items-center justify-center text-muted-foreground"><ChevronLeft className="h-4 w-4" /></button>
              <span className="min-w-[6rem] px-1 text-center text-xs font-medium">sábado 28 de noviembre</span>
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
          <div className="mt-4"><ResumenDelTurno f={FILA} t={t} calculadoAt={h("23:59")} /></div>
          <TarjetaArgos nombre="Isabel Tuiran" dia={DIA_EXP} horario={{ entrada: "09:00", salida: "19:00" }} />
        </>
      )}
      {pestana === "paso" && (
        <div className={`mt-4 ${PANEL}`}><LoQuePaso f={FILA} t={t} ahora={h("23:59")} sinTitulo detalle={() => <p className="text-sm text-muted-foreground">…</p>} /></div>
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
