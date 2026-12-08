import { usePermissions } from "@/hooks/usePermissions";
import { useEffect, useState } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  SlidersHorizontal, Play, Square, Volume2, Users, Info, Shield,
  Check, X, ToggleLeft, ToggleRight, Eye,
} from "lucide-react";
import { cargarIdioma, getTranslation, idiomaCargado, type TranslationKey } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";
import { anunciar } from "@/lib/anunciarVoz";
import { horaUI } from "@/lib/formatoHora";
import { PANEL, RENGLONES, TONO_CHIP } from "@/components/hr/PiezasPersona";
import { PASTILLA } from "@/components/hr/PiezasShift";
import { CabezaBloque, FranjaNumeros, MarcoArgos } from "@/components/hr/PiezasArgos";
import { SITUACIONES_AVISO, type SituacionAviso } from "@/lib/coworkAvisos";

// Centro de control de Argos: el único lugar donde se ve y se oye todo. Argos
// tiene SU PROPIA lista granular (8 verdes «En el piso», 7 amarillas «Pronto»);
// debajo, en rojo, lo que manda el supervisor. Cada situación de Argos muestra
// CUÁNTAS VECES se aplicó hoy (de argos_alertas, dato real) y un botón que abre
// a QUIÉN y a qué hora. On/off por situación (visual). Pestaña Ajustes + ruta.

// La frase que dice la voz va SIEMPRE en español (Javi habla español). Antes se leía del
// diccionario completo, que en la app viene vacío (solo lo llenan las pruebas): las
// frases salían «“”» y el botón no decía nada (29/11/2026). Ahora sale del paquete «es»,
// que se baja al abrir los ajustes.
const fraseEs = (k: TranslationKey): string => (idiomaCargado("es") ? getTranslation(k, "es") : "");

const VOZ_ARGOS = "aYbngTsp5kp0sibI3Z0T";

// Las situaciones PROPIAS de Argos, granulares. `live` = ya funciona hoy. `tipo`
// = cómo se llama en argos_alertas (para contar). Sin `tipo` = aún sin registro.
const ARGOS_SITS: Array<{ slug: string; label: TranslationKey; voz: TranslationKey; live: boolean; tipo?: string }> = [
  { slug: "camara-apagada", label: "hr.monia.cmp.s.camara", voz: "hr.monia.cmp.voz.camara", live: true },
  { slug: "no-frente", label: "hr.monia.cmp.s.rostro", voz: "hr.monia.cmp.voz.rostro", live: true },
  { slug: "fuera-cuadro", label: "hr.monia.cmp.s.cuadro", voz: "hr.monia.cmp.voz.cuadro", live: true },
  { slug: "poca-luz", label: "hr.monia.cmp.s.luz", voz: "hr.monia.cmp.voz.luz", live: true },
  { slug: "sin-pantalla", label: "hr.monia.cmp.s.pantalla", voz: "hr.monia.cmp.voz.pantalla", live: true, tipo: "sin_pantalla" },
  { slug: "pasado-bano", label: "hr.monia.cmp.s.bano", voz: "hr.monia.cmp.voz.bano", live: true },
  { slug: "pasado-break", label: "hr.monia.cmp.s.break", voz: "hr.monia.cmp.voz.break", live: true },
  { slug: "pasado-almuerzo", label: "hr.monia.cmp.s.almuerzo", voz: "hr.monia.cmp.voz.almuerzo", live: true },
  { slug: "celular", label: "hr.monia.cmp.n.celular", voz: "hr.monia.cmp.voz.celular", live: false },
  { slug: "distraido", label: "hr.monia.cmp.n.distraido", voz: "hr.monia.cmp.voz.distraido", live: false },
  { slug: "fuera-de-lugar", label: "hr.monia.cmp.n.fuera", voz: "hr.monia.cmp.voz.fuera", live: false, tipo: "fuera_de_lugar" },
  { slug: "sin-senal", label: "hr.monia.cmp.n.senal", voz: "hr.monia.cmp.voz.senal", live: false, tipo: "sin_senal" },
  { slug: "tarde", label: "hr.monia.cmp.n.tarde", voz: "hr.monia.cmp.voz.tarde", live: false },
  { slug: "inactivo", label: "hr.monia.cmp.n.inactivo", voz: "hr.monia.cmp.voz.inactivo", live: false },
  { slug: "abusa-pausas", label: "hr.monia.cmp.n.pausas", voz: "hr.monia.cmp.voz.pausas", live: false, tipo: "pausa_de_mas" },
];

const SUP_GRUPOS = new Set(["respuesta", "ventas", "trato", "general"]);
const supList: SituacionAviso[] = SITUACIONES_AVISO.filter(
  (s) => SUP_GRUPOS.has(s.grupo) || s.slug === "foco-charla",
);

const liveN = ARGOS_SITS.filter((s) => s.live).length;

type Aplicacion = { nombre: string; hora: string };
type Conteo = Record<string, { total: number; gente: Aplicacion[] }>;

/** `enPestana`: dentro de Argos → Ajustes lleva su propio título (en la página suelta
 *  ya lo pone el PageHeader). */
export function ArgosAjustesContenido({ enPestana = false }: { enPestana?: boolean }) {
  const { canFunction } = usePermissions();
  const { t } = useLanguage();
  return canFunction("N:argos.ajustes", true) ? <AjustesPermitidos enPestana={enPestana} /> : <p>{t("posiciones.funcionNoPermitida")}</p>;
}

function AjustesPermitidos({ enPestana }: { enPestana: boolean }) {
  const { t } = useLanguage();
  // El paquete en español, para las frases de la voz (se vuelve a dibujar al llegar).
  const [, setEsListo] = useState(idiomaCargado("es"));
  useEffect(() => { if (!idiomaCargado("es")) void cargarIdioma("es").then(() => setEsListo(true)); }, []);
  const [sonando, setSonando] = useState<string | null>(null);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [conteo, setConteo] = useState<Conteo | null>(null);
  const [verQuien, setVerQuien] = useState<{ sit: string; gente: Aplicacion[] } | null>(null);

  // El chequeo de hoy: cuántas veces se aplicó cada situación y a quién (de
  // argos_alertas, lo que de verdad se registra). Como dueño, la RLS lo permite.
  useEffect(() => {
    let vivo = true;
    void (async () => {
      try {
        const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
        const { data: alertas } = await supabase
          .from("argos_alertas")
          .select("tipo, user_id, abierta_at")
          .gte("abierta_at", hoy.toISOString());
        const filas = (alertas ?? []) as Array<{ tipo: string; user_id: string; abierta_at: string }>;
        const ids = [...new Set(filas.map((a) => a.user_id))];
        const nombre = new Map<string, string>();
        if (ids.length) {
          const { data: profs } = await supabase.from("profiles").select("id, full_name").in("id", ids);
          for (const p of (profs ?? []) as Array<{ id: string; full_name: string | null }>) {
            nombre.set(p.id, p.full_name ?? "—");
          }
        }
        const map: Conteo = {};
        for (const a of filas) {
          if (!map[a.tipo]) map[a.tipo] = { total: 0, gente: [] };
          map[a.tipo].total++;
          map[a.tipo].gente.push({
            nombre: nombre.get(a.user_id) ?? "—",
            // En la hora que eligió el dueño (AM/PM por defecto), no fija en español (29/11/2026).
            hora: horaUI(a.abierta_at),
          });
        }
        if (vivo) setConteo(map);
      } catch {
        if (vivo) setConteo({});
      }
    })();
    return () => { vivo = false; };
  }, []);

  async function tocar(id: string, texto: string) {
    if (sonando === id) { setSonando(null); return; }
    setSonando(id);
    try { await anunciar(texto, { voiceId: VOZ_ARGOS, siempre: true }); } catch { /* cae solo */ }
    setSonando((s) => (s === id ? null : s));
  }

  function alternar(slug: string) {
    setOff((prev) => {
      const n = new Set(prev);
      if (n.has(slug)) n.delete(slug); else n.add(slug);
      return n;
    });
  }

  const Btn = ({ id, texto, grande }: { id: string; texto: string; grande?: boolean }) => {
    const on = sonando === id;
    const tam = grande ? "h-10 px-4 text-sm" : "h-9 w-9";
    return (
      <button
        type="button"
        onClick={() => tocar(id, texto)}
        className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-primary font-semibold text-primary-foreground transition hover:bg-primary/90 ${tam} ${on ? "bg-primary/80" : ""}`}
      >
        {on ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        {grande ? t("hr.argoscentro.vozProbar") : null}
      </button>
    );
  };

  const vozPrueba = fraseEs("hr.monia.cmp.voz.camara");

  // Cada situación en su renglón, dentro del panel de adentro (el de la gente en Shift).
  const renglon = "flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3.5";
  const chip = `inline-flex shrink-0 items-center gap-1.5 self-start rounded-full px-2.5 py-0.5 text-xs font-medium ${TONO_CHIP.neutro}`;

  return (
    <div className="flex flex-col gap-5">
      {/* Estado, de un vistazo: la franja de números de Shift. */}
      <MarcoArgos>
        {enPestana && <CabezaBloque repiteLaPestana icono={<SlidersHorizontal />} titulo={t("hr.argoscentro.title")} sub={t("hr.argoscentro.subtitle")} />}
        <FranjaNumeros etiqueta={t("hr.argoscentro.estado")} casillas={[
          { k: "voz", etq: t("hr.argoscentro.vozTitle"), valor: t("hr.argoscentro.estadoVoz"), punto: "bg-success" },
          { k: "piso", etq: t("hr.argoscentro.enPiso"), valor: String(liveN), sub: t("hr.argoscentro.estadoLive", { n: liveN }), punto: "bg-success" },
          { k: "pronto", etq: t("hr.argoscentro.pronto"), valor: String(ARGOS_SITS.length - liveN), sub: t("hr.argoscentro.estadoBeta"), punto: "bg-warning" },
        ]} />
      </MarcoArgos>

      {/* La voz. */}
      <MarcoArgos>
        <CabezaBloque icono={<Volume2 />} titulo={t("hr.argoscentro.vozTitle")} />
        <div className={`${PANEL} ${renglon}`}>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-foreground">{t("hr.argoscentro.vozJavi")}</p>
            <span className={`mt-1.5 ${chip}`}>
              <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden />{t("hr.argoscentro.vozActiva")}
            </span>
          </div>
          <Btn id="voz" texto={vozPrueba} grande />
        </div>
        <p className="flex items-start gap-2 px-1 text-xs text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {t("hr.argoscentro.vozRetiradas")}
        </p>
      </MarcoArgos>

      {/* El catálogo: lista de Argos (con chequeo de hoy) + lista del supervisor. */}
      <MarcoArgos>
        <CabezaBloque icono={<Check />} titulo={t("hr.argoscentro.catTitle")} sub={t("hr.argoscentro.catSub")} />

        {/* ✓ Lo que hace Argos (su lista granular, con el chequeo de hoy). */}
        <h3 className="-mb-1 px-1 text-xs font-medium text-muted-foreground">
          {t("hr.argoscentro.secArgos")} · {ARGOS_SITS.length}
        </h3>
        <div className={`${PANEL} ${RENGLONES}`}>
          {ARGOS_SITS.map((s, i) => {
            const encendida = !off.has(s.slug);
            const datos = s.tipo && conteo ? conteo[s.tipo] : undefined;
            return (
              <div key={s.slug} className={`${renglon} ${encendida ? "" : "opacity-55"}`}>
                <span className="w-6 shrink-0 self-start pt-0.5 text-sm font-semibold tabular-nums text-muted-foreground">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground">{t(s.label)}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">&ldquo;{fraseEs(s.voz)}&rdquo;</p>
                </div>

                {/* Chequeo de hoy: cuántas veces + a quién. */}
                {s.tipo ? (
                  conteo === null ? null : (
                    <div className="flex shrink-0 items-center gap-2 self-start">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${datos?.total ? PASTILLA.aviso : PASTILLA.neutro}`}>
                        {t("hr.argoscentro.vecesHoy", { n: datos?.total ?? 0 })}
                      </span>
                      <button
                        type="button"
                        onClick={() => setVerQuien({ sit: t(s.label), gente: datos?.gente ?? [] })}
                        className="inline-flex h-7 items-center gap-1 rounded-full border border-border/60 px-2.5 text-xs font-medium text-muted-foreground transition hover:bg-foreground/[0.04] hover:text-foreground"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {t("hr.argoscentro.verQuien")}
                      </button>
                    </div>
                  )
                ) : (
                  <span className={`self-start rounded-full px-2.5 py-0.5 text-xs font-medium ${PASTILLA.neutro}`}>
                    {t("hr.argoscentro.sinRegistro")}
                  </span>
                )}

                <span className={chip}>
                  <span className={`h-1.5 w-1.5 rounded-full ${s.live ? "bg-success" : "bg-warning"}`} aria-hidden />
                  {s.live ? t("hr.argoscentro.enPiso") : t("hr.argoscentro.pronto")}
                </span>
                <button
                  type="button"
                  onClick={() => alternar(s.slug)}
                  className={`shrink-0 self-start transition ${encendida ? "text-foreground" : "text-muted-foreground/60"}`}
                  aria-label={s.slug}
                  aria-pressed={encendida}
                >
                  {encendida ? <ToggleRight className="h-6 w-6" /> : <ToggleLeft className="h-6 w-6" />}
                </button>
                <Btn id={s.slug} texto={fraseEs(s.voz)} />
              </div>
            );
          })}
        </div>
        <p className="flex items-start gap-2 px-1 text-xs text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {t("hr.argoscentro.onoffNota")}
        </p>

        {/* ✗ Lo que manda el supervisor. */}
        <h3 className="-mb-1 mt-2 flex items-center gap-1.5 px-1 text-xs font-medium text-muted-foreground">
          <X className="h-3.5 w-3.5" />
          {t("hr.argoscentro.secSup")} · {supList.length}
        </h3>
        <div className={`${PANEL} ${RENGLONES}`}>
          {supList.map((s, i) => (
            <div key={s.slug} className={renglon}>
              <span className="w-6 shrink-0 self-start pt-0.5 text-sm font-semibold tabular-nums text-muted-foreground">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">{t(s.etiqueta)}</p>
                <p className="mt-0.5 text-sm text-muted-foreground">&ldquo;{s.vozEs}&rdquo;</p>
              </div>
              <span className={chip}>
                <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" aria-hidden />
                {t("hr.argoscentro.tagManual")}
              </span>
              <Btn id={s.slug} texto={s.vozEs} />
            </div>
          ))}
        </div>
      </MarcoArgos>

      {/* La mezcla + regla anti-falsos: dos tarjetas como las de Cowork. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="tarjeta-ficha flex flex-col gap-2 p-5">
          <h3 className="flex items-center gap-2 font-display text-[15px] font-semibold">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border/60 bg-foreground/[0.04] text-foreground/75"><Users className="h-3.5 w-3.5" /></span>
            {t("hr.argoscentro.mezclaTitle")}
          </h3>
          <p className="text-sm text-muted-foreground">{t("hr.argoscentro.mezclaDesc")}</p>
        </div>
        <div className="tarjeta-ficha flex items-start gap-2 p-5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border/60 bg-foreground/[0.04] text-foreground/75"><Shield className="h-3.5 w-3.5" /></span>
          <p className="text-sm text-muted-foreground">{t("hr.argoscentro.antifalsos")}</p>
        </div>
      </div>

      {/* Pop-up: a quién le aplicó hoy esta situación. */}
      <Dialog open={!!verQuien} onOpenChange={(o) => { if (!o) setVerQuien(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("hr.argoscentro.quienTitle")}</DialogTitle>
          </DialogHeader>
          {verQuien && (
            <div>
              <p className="mb-3 text-sm font-semibold text-foreground">{verQuien.sit}</p>
              {verQuien.gente.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("hr.argoscentro.nadieHoy")}</p>
              ) : (
                <div className="grid max-h-80 gap-1.5 overflow-y-auto">
                  {verQuien.gente.map((g, i) => (
                    <div key={i} className="flex items-center justify-between rounded-panel border border-border/50 bg-foreground/[0.03] px-3 py-2 text-sm">
                      <span className="min-w-0 truncate text-foreground">{g.nombre}</span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">{g.hora}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function ArgosAjustes() {
  const { t } = useLanguage();
  return (
    <Page>
      <PageHeader
        title={t("hr.argoscentro.title")}
        subtitle={t("hr.argoscentro.subtitle")}
        icon={<SlidersHorizontal className="h-5 w-5" />}
      />
      <div className="mt-5">
        <ArgosAjustesContenido />
      </div>
    </Page>
  );
}
