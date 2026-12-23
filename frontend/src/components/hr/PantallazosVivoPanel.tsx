import { useState } from "react";
import { BarraCargando } from "@/components/ui/BarraCargando";
import { useNavigate } from "react-router-dom";
import { MonitorPlay, Loader2, AlertTriangle, RefreshCw, LayoutGrid, Grid3x3, X, FileClock, ArrowRight, ChevronDown } from "lucide-react";
import { horaUI } from "@/lib/formatoHora";
import { PANEL } from "@/components/hr/PiezasPersona";
import { BOTON_ICONO, CAMPO_PILDORA, CARGANDO, CabezaBloque, FalloArgos, MarcoArgos, VacioArgos } from "@/components/hr/PiezasArgos";
import { useLanguage } from "@/hooks/useLanguage";
import { useIsMobile } from "@/hooks/use-mobile";
import { VisorCapturaMovil } from "@/components/hr/VisorCapturaMovil";
import { UserAvatar } from "@/components/UserAvatar";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useCapturasVivo, type PersonaVivo } from "@/hooks/useCapturasVivo";
import { useSemaforos, PUNTO_SEM, type Semaforo } from "@/hooks/useSemaforos";
import { separar } from "@/components/hr/TarjetaArgos";

// LA MURALLA EN VIVO de Argos (modelo Hubstaff): las FOTOS de lo que pasa en los
// últimos minutos, con identidad propia de MURAL — NO es la lista de Conectados
// ahora (esa es el tablero de personal). Dos vistas, ambas con cuadritos (Álvaro):
//   · Muralla   — tarjetas grandes (pantalla + cámara + qué hace).
//   · Cuadrícula — celdas compactas, muchos de un vistazo.
// El mismo dato (useCapturasVivo), dos formas. La vista elegida se recuerda.

type Modo = "muralla" | "cuadricula";
const MODO_KEY = "argos.muralla.modo";

function leerModo(): Modo {
  // "lista" quedó retirada (era un clon de Conectados): cae a muralla.
  try { const m = localStorage.getItem(MODO_KEY); if (m === "muralla" || m === "cuadricula") return m; } catch { /* sin storage */ }
  return "muralla";
}

export function PantallazosVivoPanel() {
  const { t } = useLanguage();
  const movil = useIsMobile();
  const navigate = useNavigate();
  const { personas, cargando, error, refrescar } = useCapturasVivo();
  const { semaforoDe } = useSemaforos();
  const [modo, setModo] = useState<Modo>(leerModo);
  // Filtro por empleado (Alvaro, 04/11): elige una persona y ves solo lo suyo.
  // Si el filtrado desaparece de la ventana, cae solo a "Todos".
  const [persona, setPersona] = useState<string>("todos");
  // Clic en una tarjeta = ver ESE pantallazo en grande (no ir al expediente).
  const [verPantallazo, setVerPantallazo] = useState<PersonaVivo | null>(null);
  const lista = persona !== "todos" && personas.some((p) => p.userId === persona)
    ? personas.filter((p) => p.userId === persona)
    : personas;

  const elegir = (m: Modo) => { setModo(m); try { localStorage.setItem(MODO_KEY, m); } catch { /* sin storage */ } };
  const irA = (userId: string) => navigate(`/hr/expediente/${userId}`, { state: { volverA: movil ? "/hr/monitor-ia?t=ahora&vista=pantallas" : "/hr/monitor-ia?t=ahora" } });
  const reintentarCaptura = async () => {
    const id = verPantallazo?.userId;
    const resultado = await refrescar();
    if (!resultado.isSuccess) return;
    const nueva = resultado.data.find((p) => p.userId === id);
    if (nueva) setVerPantallazo((actual) => actual?.userId === id ? nueva : actual);
  };
  // El minuto exacto del pantallazo (no "ahora"): Argos captura cada ~2 min.
  // En la hora que eligió el dueño (AM/PM por defecto), no fija en español (29/11/2026).
  const hace = (iso: string) => horaUI(iso);

  const vistas: Array<{ m: Modo; icon: typeof LayoutGrid; k: string }> = [
    { m: "muralla", icon: LayoutGrid, k: "hr.pantallazos.modo.muralla" },
    { m: "cuadricula", icon: Grid3x3, k: "hr.pantallazos.modo.cuadricula" },
  ];

  return (
    <MarcoArgos>
      <CabezaBloque
        icono={<MonitorPlay />}
        punto={personas.length > 0}
        titulo={t("hr.pantallazos.title")}
        sub={personas.length > 0 ? t("hr.pantallazos.contando", { n: personas.length }) : t("hr.pantallazos.sub")}
        derecha={<>
          {/* Filtro por empleado, en la píldora fina del buscador de Shift */}
          {personas.length > 0 && (
            <div className="relative min-w-[10rem] flex-1 max-[390px]:basis-full sm:w-48 sm:flex-none">
              <select
                value={persona}
                onChange={(e) => setPersona(e.target.value)}
                aria-label={t("hr.pantallazos.filtroPersona")}
                className={`${CAMPO_PILDORA} appearance-none pr-8 text-foreground`}
              >
                <option value="todos">{t("hr.conectados.filtroTodos")}</option>
                {personas.map((p) => (
                  <option key={p.userId} value={p.userId}>{p.nombre || t("hr.noName")}</option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            </div>
          )}
          {/* Selector de vista: la misma píldora de Shift */}
          <div role="group" aria-label={t("hr.pantallazos.title")} className="inline-flex h-8 shrink-0 items-center gap-0.5 rounded-full bg-foreground/[0.07] p-0.5 dark:bg-black/30 max-md:h-12 max-md:[&>button]:h-11 max-md:[&>button]:min-w-11 max-md:[&>button]:justify-center max-[390px]:mr-auto">
            {vistas.map((v) => {
              const Icono = v.icon;
              return (
                <button
                  key={v.m}
                  type="button"
                  onClick={() => elegir(v.m)}
                  aria-pressed={modo === v.m}
                  title={t(v.k as Parameters<typeof t>[0])}
                  aria-label={t(v.k as Parameters<typeof t>[0])}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition ${modo === v.m ? "bg-foreground/90 text-background shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                >
                  <Icono className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{t(v.k as Parameters<typeof t>[0])}</span>
                </button>
              );
            })}
          </div>
          <button type="button" onClick={() => void refrescar()} className={BOTON_ICONO} title={t("hr.pantallazos.reintentar")} aria-label={t("hr.pantallazos.reintentar")}>
            <RefreshCw className={`h-4 w-4 ${cargando ? "animate-spin" : ""}`} />
          </button>
        </>}
      />

      {error ? (
        <FalloArgos texto={t("hr.pantallazos.error")} boton={t("hr.pantallazos.reintentar")} onReintentar={() => void refrescar()} />
      ) : cargando && personas.length === 0 ? (
        <BarraCargando />
      ) : personas.length === 0 ? (
        <VacioArgos icono={<MonitorPlay />}>{t("hr.pantallazos.vacio")}</VacioArgos>
      ) : modo === "muralla" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {lista.map((p) => <CardMuralla key={p.userId} p={p} t={t} hace={hace} sem={semaforoDe(p.userId, p.fueraDeLugar, p.veredicto, p.tienePantalla)} onClick={() => setVerPantallazo(p)} />)}
        </div>
      ) : (
        <div className={`${PANEL} p-2`}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6">
            {lista.map((p) => <CeldaCuadricula key={p.userId} p={p} t={t} sem={semaforoDe(p.userId, p.fueraDeLugar, p.veredicto, p.tienePantalla)} onClick={() => setVerPantallazo(p)} />)}
          </div>
        </div>
      )}

      {verPantallazo && (movil ? (
        <VisorCapturaMovil
          nombre={verPantallazo.nombre || t("hr.noName")} captura={verPantallazo}
          actividad={verPantallazo.veredicto} actividadAt={verPantallazo.veredictoAt}
          cerrar={() => setVerPantallazo(null)} reintentar={() => void reintentarCaptura()}
          expediente={() => { irA(verPantallazo.userId); setVerPantallazo(null); }}
        />
      ) : (
        <VisorVivo
          p={verPantallazo}
          t={t}
          hace={hace}
          onClose={() => setVerPantallazo(null)}
          onExpediente={() => { const id = verPantallazo.userId; setVerPantallazo(null); irA(id); }}
        />
      ))}
    </MarcoArgos>
  );
}

// Visor del pantallazo en vivo (Alvaro, 05/11): clic en una tarjeta abre ESE
// pantallazo en grande (pantalla + cámara + qué hace), con botón al expediente.
function VisorVivo({ p, t, hace, onClose, onExpediente }: {
  p: PersonaVivo; t: Tr; hace: (iso: string) => string; onClose: () => void; onExpediente: () => void;
}) {
  const nombre = p.nombre || t("hr.noName");
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto p-0">
        <DialogTitle className="sr-only">{nombre}</DialogTitle>
        <div className="relative aspect-[16/10] w-full bg-muted/40">
          {p.pantallaUrl ? (
            <img src={p.pantallaUrl} alt={nombre} className="h-full w-full object-contain" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin" /></div>
          )}
          {p.camaraUrl && (
            <img src={p.camaraUrl} alt={nombre} className="absolute bottom-2 right-2 h-24 w-32 rounded-control border-2 border-background/80 object-cover shadow-lg" />
          )}
          <button type="button" onClick={onClose} aria-label={t("common.close")} className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/75"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex flex-wrap items-center gap-3 p-4">
          <UserAvatar name={nombre} src={p.avatarUrl} seed={p.avatarSeed} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{nombre}</div>
            <div className="truncate text-xs text-muted-foreground">{hace(p.ultima)} · {p.veredicto || t("hr.pantallazos.analizando")}</div>
          </div>
          <button type="button" onClick={onExpediente} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border px-4 text-xs font-medium text-foreground transition hover:bg-foreground/[0.05]">
            <FileClock className="h-3.5 w-3.5" />{t("hr.pantallazos.verExpedienteBtn")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type Tr = ReturnType<typeof useLanguage>["t"];

// El mensaje corto de estado por color de semáforo (el "sí o no" en palabras).
const MSG_SEM: Record<Semaforo, string> = {
  verde: "hr.sem.msg.verde", amarillo: "hr.sem.msg.amarillo", naranja: "hr.sem.msg.naranja", rojo: "hr.sem.msg.rojo", gris: "hr.sem.msg.gris",
};
// Borde y color de texto por semáforo, para las tarjetas. Sin el verde prendido
// (Alvaro, 12/11/2026): bordes neutros (solo lo malo con un filo de color fino)
// y el mensaje en gris; el color queda en el puntito.
const BORDE_SEM: Record<Semaforo, string> = {
  verde: "border-border/40 hover:border-foreground/25",
  amarillo: "border-border/40 hover:border-foreground/25",
  naranja: "border-warning/40 hover:border-warning/70",
  rojo: "border-destructive/50 hover:border-destructive/80",
  gris: "border-border/40 hover:border-foreground/25",
};

// EL SELLO del estado, uno solo (Alvaro, 12/11/2026: «lo que sale en rojo sí
// podría ser un poco más llamativo»). Lo MALO (no está en lo suyo, o Argos vio
// algo que no es trabajo) va en placa ROJA sólida con su ícono: se ve de lejos.
// Lo demás, en vidrio oscuro con un puntito del color del semáforo.
function SelloEstado({ p, t, sem, chico }: { p: PersonaVivo; t: Tr; sem: Semaforo; chico?: boolean }) {
  const malo = sem === "rojo" || p.fueraDeLugar === true;
  const tam = chico ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-0.5 text-[11px]";
  if (malo) {
    return (
      <span className={`inline-flex items-center gap-1 rounded-full bg-destructive font-semibold text-white shadow-[0_2px_10px_rgba(0,0,0,0.45)] ${tam}`}>
        <AlertTriangle className={chico ? "h-2.5 w-2.5" : "h-3 w-3"} />{t(MSG_SEM.rojo as Parameters<typeof t>[0])}
      </span>
    );
  }
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full bg-black/55 font-medium text-white ring-1 ring-white/10 backdrop-blur-md ${tam}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${PUNTO_SEM[sem]}`} aria-hidden />{t(MSG_SEM[sem] as Parameters<typeof t>[0])}
    </span>
  );
}

// ── Vista MURALLA (12–13/11/2026: «cada cuadrito no se mira estético», y luego
// «no tan chiquitas: como antes, pero con mejor diseño»). La tarjeta GRANDE de
// siempre —foto arriba, texto abajo— con orden: la foto con sombreo suave, el
// estado arriba a la izquierda (rojo sólido si algo anda mal) y la cámara abajo
// a la derecha; debajo, la persona y la hora, el estado en una línea y lo que vio
// Argos (la app en una pastilla y la frase). Lo malo: filo rojo y estado en rojo.
function CardMuralla({ p, t, hace, sem, onClick }: { p: PersonaVivo; t: Tr; hace: (iso: string) => string; sem: Semaforo; onClick: () => void }) {
  const nombre = p.nombre || t("hr.noName");
  const malo = sem === "rojo" || p.fueraDeLugar === true;
  const { app, que } = separar(p.veredicto);
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${nombre}${p.veredicto ? ` · ${p.veredicto}` : ""}`}
      // LA TARJETA DE COWORK (29/11/2026): el mismo relleno, borde y sombra; lo malo, con
      // un filo rojo fino.
      className={`tarjeta-sesion group relative flex w-full flex-col overflow-hidden text-left outline-none ${malo ? "ring-1 ring-destructive/60" : ""}`}
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-border/40 bg-muted/40">
        {p.principalUrl ? (
          <img src={p.principalUrl} alt={nombre} className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>
        )}
        {/* Sombreo suave: la pantalla se ve, pero no grita. */}
        <div className="pointer-events-none absolute inset-0 bg-black/20 transition-opacity duration-300 group-hover:opacity-0" aria-hidden />
        <span className="absolute left-2 top-2"><SelloEstado p={p} t={t} sem={sem} /></span>
        {p.camaraUrl && p.tienePantalla && (
          <img src={p.camaraUrl} alt="" loading="lazy" className="absolute bottom-2 right-2 h-14 w-20 rounded-control border border-white/40 object-cover shadow-md" />
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        {/* La persona y, en gris debajo, su estado (rojo si algo anda mal); la hora a la derecha. */}
        <div className="flex min-w-0 items-center gap-2.5">
          <UserAvatar name={nombre} src={p.avatarUrl} seed={p.avatarSeed} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-[15px] font-semibold leading-snug text-foreground">{nombre}</p>
            <p className={`mt-0.5 flex min-w-0 items-center gap-1.5 text-xs ${malo ? "font-medium text-destructive" : "text-muted-foreground"}`}>
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${malo ? "bg-destructive" : PUNTO_SEM[sem]}`} aria-hidden />
              <span className="truncate">{t((malo ? MSG_SEM.rojo : MSG_SEM[sem]) as Parameters<typeof t>[0])}</span>
            </p>
          </div>
          <span className="shrink-0 self-start text-[11px] tabular-nums text-muted-foreground">{hace(p.ultima)}</span>
        </div>
        {/* Lo que vio Argos: la app en su pastilla y la frase. */}
        <div className="flex flex-col items-start gap-1.5">
          {app && (
            <span className="max-w-full truncate rounded-full border border-border/60 bg-foreground/[0.04] px-2 py-0.5 text-[11px] font-medium text-foreground/80">{app}</span>
          )}
          <p className="line-clamp-3 text-[13px] leading-snug text-foreground/70">{que || p.veredicto || t("hr.pantallazos.analizando")}</p>
        </div>
        {/* Tras la línea fina, la acción abajo a la derecha (como en Cowork). */}
        <div className="mt-auto flex items-center justify-end border-t border-border/40 pt-2.5">
          <span className="inline-flex items-center gap-1 text-[13px] font-medium text-primary transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transform-none">
            {t("hr.pantallazos.verGrande")}<ArrowRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
    </button>
  );
}

// ── Vista CUADRÍCULA: celda compacta (con punto de semáforo y análisis en hover) ──
function CeldaCuadricula({ p, t, sem, onClick }: { p: PersonaVivo; t: Tr; sem: Semaforo; onClick: () => void }) {
  const nombre = p.nombre || t("hr.noName");
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${nombre} · ${t(MSG_SEM[sem] as Parameters<typeof t>[0])}${p.veredicto ? ` · ${p.veredicto}` : ""}`}
      className={`group relative block w-full overflow-hidden rounded-panel border bg-background/60 text-left transition-colors ${sem === "rojo" || p.fueraDeLugar === true ? "border-destructive ring-1 ring-destructive/50" : BORDE_SEM[sem]}`}
    >
      <div className="relative aspect-[16/10] w-full bg-muted/40">
        {p.principalUrl ? (
          <img src={p.principalUrl} alt={nombre} className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /></div>
        )}
        {p.camaraUrl && p.tienePantalla && (
          <img src={p.camaraUrl} alt="" loading="lazy" className="absolute bottom-1 right-1 h-8 w-12 rounded-control border border-background/80 object-cover shadow" />
        )}
        {/* El estado, el mismo sello que la muralla (rojo sólido si algo anda mal). */}
        <span className="absolute left-1 top-1"><SelloEstado p={p} t={t} sem={sem} chico /></span>
        <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent px-1.5 pb-1 pt-4 text-[11px] font-semibold text-white">{nombre}</span>
      </div>
    </button>
  );
}
