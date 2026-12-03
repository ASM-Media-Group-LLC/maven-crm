import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from "react";
import { callaEstaLlamada, useSilencioTotal } from "@/lib/silencioTotal";
import { createPortal } from "react-dom";
import { Minimize2, Maximize2, Minus, PhoneOff, Volume2, VolumeX, Undo2 } from "lucide-react";
import { useInRouterContext, useNavigate } from "react-router-dom";
import LiveKitCallView from "@/components/VistaDeLlamadaDiferida";
import { usePipWindow, docPipSupported } from "@/pages/cowork/usePipWindow";
import { useLanguageSiHay } from "@/hooks/useLanguage";
import { traducir } from "@/lib/i18n";
import { TAMANO_MINI, TAMANO_PILDORA, MARGEN_MINI, ATRIBUTO_RESERVADA, apartarDeZonas, esquinaMasCercana, lugarNormal, escEsDeOtro, type ModoLlamada } from "@/lib/modoDeLlamada";
import { useZonasReservadas } from "@/hooks/useZonasReservadas";
import { MiniaturaNavegadorProvider } from "@/components/LlamadaEnVentanaFlotante";
import { instalarLlamadaSiempreClicable } from "@/lib/llamadaSiempreClicable";

// Llamada que SOBREVIVE a cambiar de página.
//
// EL PROBLEMA: la videollamada vivía dentro de la página de Cowork. Al navegar a
// otra sección, React desmonta esa página y la llamada se cae con ella. No era un
// bug: era dónde estaba montada.
//
// LA SOLUCIÓN: la llamada vive acá, por ENCIMA del router, y se dibuja donde
// haga falta:
//   · Si la página actual ofrece un hueco (<CallOutlet/>), se dibuja ahí, grande.
//   · Si no hay hueco —te fuiste a otra sección— pasa sola a una ventanita
//     flotante, arrastrable, y la llamada nunca se corta.
//
// POR QUÉ LA VENTANITA ES IN-APP Y NO LA DEL SISTEMA: la ventana flotante del
// sistema (Document PiP) solo se puede abrir DENTRO de un clic del usuario. Al
// navegar ese permiso ya se perdió, así que abrirla sola falla en silencio. La
// ventanita in-app funciona siempre; el botón de "sacar del navegador" queda a
// un clic, que es cuando el navegador sí lo permite.

type CallConfig = React.ComponentProps<typeof LiveKitCallView> & {
  key: string;
  /** Ruta a la que vuelve «Volver a Cowork» desde la ventanita (p. ej. el
   *  Supervisor Hub: /cowork?session=…). Sin ruta, no hay botón. */
  volverA?: string;
};

interface Ctx {
  /** Arranca (o reemplaza) la llamada persistente. */
  startCall: (config: CallConfig) => void;
  /** Cuelga y la saca de la pantalla. */
  endCall: () => void;
  /** La página registra su hueco; al desmontarse, la llamada se va a flotante.
   *  En la baja va `el: null` + el nodo que se está yendo, para poder ignorarla
   *  si otra página ya registró el suyo. */
  registerOutlet: (el: HTMLElement | null, saliente?: HTMLElement | null) => void;
  activeKey: string | null;
  /** Saca la llamada a una ventana del sistema (movible a otro monitor).
   *  La ofrece el provider y no cada página para que sea la MISMA llamada la
   *  que se muda: montar una segunda la reconectaría. Solo funciona dentro de
   *  un clic del usuario — el navegador no la abre de otra forma. */
  abrirVentanaDelSistema: (medidas?: { width: number; height: number }) => Promise<boolean>;
  cerrarVentanaDelSistema: () => void;
  ventanaDelSistemaAbierta: boolean;
  ventanaDelSistemaSoportada: boolean;
}

const PersistentCallContext = createContext<Ctx | null>(null);

/** Igual que usePersistentCall, pero null fuera del provider (piezas que también
 *  se dibujan sin llamada, como la burbuja del Messenger). */
export function usePersistentCallOpcional(): Ctx | null {
  return useContext(PersistentCallContext);
}

export function usePersistentCall(): Ctx {
  const ctx = useContext(PersistentCallContext);
  if (!ctx) throw new Error("usePersistentCall fuera del PersistentCallProvider");
  return ctx;
}

/**
 * Hueco donde la página quiere ver la llamada. Mientras esté montado, la llamada
 * se dibuja acá; cuando se desmonta (navegaste), pasa a la ventanita.
 */
export function CallOutlet({ className }: { className?: string }) {
  const { registerOutlet } = usePersistentCall();
  // Callback ref y NO useEffect: se ejecuta durante el commit, antes de que la
  // pagina dispare su efecto de arrancar la llamada. Con useEffect existia una
  // ventana de un render donde el hueco todavia no estaba: la llamada se montaba
  // en la ventanita flotante y enseguida se MOVIA al hueco, y mover un <video>
  // de lugar en el DOM lo deja pausado en varios navegadores — pantalla negra.
  // Se recuerda el propio nodo para poder DARSE DE BAJA por identidad: en la
  // baja React solo manda `null`, y sin saber cuál se fue no se puede distinguir
  // "se desmontó el hueco" de "otra página ya registró el suyo".
  const mio = useRef<HTMLDivElement | null>(null);
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (el) { mio.current = el; registerOutlet(el); return; }
    registerOutlet(null, mio.current);
    mio.current = null;
  }, [registerOutlet]);
  return <div ref={ref} className={className ?? "w-full h-full"} />;
}

// LOS TRES TAMAÑOS, COMO ZOOM (Alvaro, 01/12/2026: «se estira, salta y se
// esconde»). Ya no se estira a mano ni hay botones de tamaño, minimizar ni
// «sacar del navegador» (la llamada sale sola a la ventana del sistema al
// cambiar de app: useAutoFlotante). Medidas y pasos: lib/modoDeLlamada.ts.
//   · mini     — 320×180 en una esquina, solo quien habla; se arrastra y al
//                soltarla se pega a la esquina más cercana; tocarla abre la normal.
//   · normal   — centrada, 1100×700 o el 92 % de la pantalla.
//   · completa — la pantalla completa del navegador (Esc vuelve a la normal).
// ↗ sube un paso; Esc baja uno. En completa nada la cambia sola.
const ESQUINA_KEY = "maven.call.float.esquina";
type Esquina = "tl" | "tr" | "bl" | "br";

function leerEsquina(): Esquina {
  try {
    const e = window.localStorage.getItem(ESQUINA_KEY);
    if (e === "tl" || e === "tr" || e === "bl" || e === "br") return e;
  } catch { /* sin esquina guardada */ }
  return "br"; // abajo a la derecha, como siempre
}

// LA MINI SE RECOGE (02/12/2026, empleado en la app de Windows: «se queda fija,
// no se puede minimizar y tapa lo de atrás y la burbuja del chat»). Con «–» la
// mini pasa a una PÍLDORA en el borde: puntito verde + «En Cowork · 12 min»,
// micrófono y colgar. Tocar la píldora (no sus botones) trae la mini de vuelta.
// Recoger es SOLO visual: la mini sigue montada (transparente y sin recibir
// toques), así la llamada, la cámara, la pantalla compartida y el monitoreo de
// Argos siguen exactamente igual. Ni la mini ni la píldora tapan los botones
// marcados con `data-esquina-reservada` (la nubecita del chat, el «Hub»).
const RECOGIDA_KEY = "maven.call.float.recogida";
function leerRecogida(): boolean {
  try { return window.localStorage.getItem(RECOGIDA_KEY) === "1"; } catch { return false; }
}

/** «12 min» o «2 h»: nada de «1 h 07» (números humanos). */
function tiempoHumano(ms: number, t: typeof traducir): string {
  const min = Math.max(0, Math.floor(ms / 60_000));
  if (min < 1) return t("shared.floatCall.pildora.recien");
  if (min < 60) return t("shared.floatCall.pildora.minutos", { n: min });
  return t("shared.floatCall.pildora.horas", { n: Math.round(min / 60) });
}

/** Dónde va la mini en esa esquina (siempre entera dentro de la pantalla). */
// En el teléfono (02/12/2026) la mini de 320×180 tapaba casi media pantalla: allá va
// de 176×99 (la misma proporción), y «normal» es la pantalla entera.
const ANCHO_TELEFONO = 640;
const TAMANO_MINI_TELEFONO = { w: 176, h: 99 } as const;
function tamanoMini(ancho: number) { return ancho < ANCHO_TELEFONO ? TAMANO_MINI_TELEFONO : TAMANO_MINI; }

function lugarDeEsquina(e: Esquina, ancho: number, alto: number, tam: { w: number; h: number } = tamanoMini(ancho)) {
  const w = Math.min(tam.w, ancho - 16);
  const h = Math.min(tam.h, alto - 16);
  return {
    ...esquinaMasCercana(
      { x: e[1] === "l" ? 0 : ancho - w, y: e[0] === "t" ? 0 : alto - h, width: w, height: h },
      { x: 0, y: 0, width: ancho, height: alto },
      ancho - w >= 2 * MARGEN_MINI ? MARGEN_MINI : 8, // en un teléfono angosto, menos aire
    ),
    w, h,
  };
}

/** La esquina más cercana a donde se soltó la mini. */
function esquinaDe(p: { x: number; y: number }, w: number, h: number, ancho: number, alto: number): Esquina {
  return `${p.y + h / 2 < alto / 2 ? "t" : "b"}${p.x + w / 2 < ancho / 2 ? "l" : "r"}` as Esquina;
}

/** Deja en la ref el navigate del router. Va aparte porque el provider también
 *  se monta sin router (en las pruebas) y useNavigate ahí revienta. */
function NavegarEnRef({ destino }: { destino: React.MutableRefObject<((ruta: string) => void) | null> }) {
  const navigate = useNavigate();
  destino.current = navigate;
  return null;
}

import { useCoworkRequestAlerts } from "@/hooks/useCoworkRequestAlerts";
import { useAutoFlotante } from "@/hooks/useAutoFlotante";
import { useReanudarMedia } from "@/hooks/useReanudarMedia";

/** La config sin lo que es solo de la ventanita. */
function sinVolverA(c: CallConfig): Omit<CallConfig, "volverA"> {
  const { volverA: _v, ...resto } = c;
  void _v;
  return resto;
}

export function PersistentCallProvider({ children }: { children: React.ReactNode }) {
  // Las manos levantadas de Cowork suenan desde acá y no desde la pagina del
  // coordinador: si vivieran ahi, navegar a otra seccion lo dejaria sordo justo
  // cuando alguien esta pidiendo ayuda.
  useCoworkRequestAlerts();

  // El texto de la ventanita en el idioma de la interfaz. Sin LanguageProvider
  // (algún test monta el provider suelto) usa traducir(), que no tira: una
  // etiqueta nunca puede ser la razón de que se caiga una llamada.
  const t = useLanguageSiHay()?.t ?? traducir;

  const [config, setConfig] = useState<CallConfig | null>(null);
  // Silencio total (02/12/2026): en la sala de Cowork el parlante prende/apaga el
  // «Silencio total» (no oír la sala + micrófono apagado + sin sonidos de mensajes).
  const [silencioTotal, fijarSilencioTotal] = useSilencioTotal();
  const callaSilencio = callaEstaLlamada(config?.key);
  const sinOirSala = callaSilencio ? silencioTotal : !!config?.incomingAudioMuted;
  const alternarSinOir = useCallback(() => {
    if (callaSilencio) {
      fijarSilencioTotal(!silencioTotal);
      return;
    }
    const next = !config?.incomingAudioMuted;
    setConfig((c) => (c ? { ...c, incomingAudioMuted: next } : c));
    // Que el dueño de la llamada (p.ej. el dashboard de Cowork) sincronice lo suyo.
    config?.onIncomingAudioMutedChange?.(next);
  }, [callaSilencio, silencioTotal, fijarSilencioTotal, config]);
  const [outlet, setOutlet] = useState<HTMLElement | null>(null);
  const [modo, setModo] = useState<ModoLlamada>("mini");
  // El panel flotante y su hueco interno van en ESTADO, no en refs: el portal
  // necesita re-renderizar cuando el nodo aparece, y una ref no lo dispara.
  const [floatEl, setFloatEl] = useState<HTMLDivElement | null>(null);
  const [floatSlot, setFloatSlot] = useState<HTMLDivElement | null>(null);
  const { pipWindow, openPip, closePip } = usePipWindow();

  const [esquina, setEsquina] = useState<Esquina>(leerEsquina);
  const [recogida, setRecogida] = useState<boolean>(leerRecogida);
  const [pildoraBotones, setPildoraBotones] = useState<HTMLSpanElement | null>(null);
  // Desde cuándo está en la llamada (para «En Cowork · 12 min» en la píldora).
  const [inicioLlamada, setInicioLlamada] = useState<number>(() => Date.now());
  // Mientras se arrastra la mini, dónde va; al soltarla, se pega a una esquina.
  const [arrastre, setArrastre] = useState<{ x: number; y: number } | null>(null);
  const [anchoPantalla, setAnchoPantalla] = useState(() => window.innerWidth);
  const [altoPantalla, setAltoPantalla] = useState(() => window.innerHeight);
  const enRouter = useInRouterContext();
  const navegarRef = useRef<((ruta: string) => void) | null>(null);

  // Las medidas salen de la pantalla de ahora: la mini sigue en su esquina y
  // la normal centrada aunque la ventana cambie de tamaño o el teléfono rote.
  useEffect(() => {
    const medir = () => {
      setAnchoPantalla(window.innerWidth);
      setAltoPantalla(window.innerHeight);
    };
    window.addEventListener("resize", medir);
    window.addEventListener("orientationchange", medir);
    return () => {
      window.removeEventListener("resize", medir);
      window.removeEventListener("orientationchange", medir);
    };
  }, []);

  const startCall = useCallback((next: CallConfig) => {
    setConfig((prev) => {
      if (!prev) setInicioLlamada(Date.now());
      return next;
    });
    setModo("mini");
  }, []);

  const endCall = useCallback(() => {
    setConfig(null);
    closePip();
  }, [closePip]);

  const registerOutlet = useCallback((el: HTMLElement | null, saliente?: HTMLElement | null) => {
    // La baja se resuelve por IDENTIDAD, no preguntando si el nodo sigue en el
    // documento: React llama a la ref con null ANTES de sacarlo del DOM (está
    // pineado en refDetachOrden.test.tsx), así que `document.contains` siempre
    // decía "sigue vivo" y el hueco no se limpiaba nunca. La llamada quedaba
    // dibujada dentro de un div huérfano: invisible, muda y sin ventanita.
    //
    // Solo se limpia si el que se va es el que está puesto. Si al navegar entre
    // dos páginas con hueco el nuevo llegara primero, la baja del viejo no lo
    // pisa.
    setOutlet((prev) => {
      if (el) return el;
      return prev === saliente ? null : prev;
    });
  }, []);

  // La ventana del sistema se cierra si la llamada terminó.
  useEffect(() => { if (!config) closePip(); }, [config, closePip]);
  // Con una ventana o menú abierto, la ventanita sigue respondiendo (colgar,
  // silenciar…) y tocarla no cierra esa ventana (28/11/2026).
  useEffect(() => { if (config) instalarLlamadaSiempreClicable(); }, [config]);

  // Arrastrar la mini (solo la mini: la normal va centrada). Al soltarla se
  // pega a la esquina más cercana, que se recuerda. Sin moverla, el toque lo
  // atiende la mini misma (VideosEnMiniatura) y abre la normal.
  const recienMovida = useRef(false);
  const posMiniRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const onDragStart = useCallback((e: { button: number; target: EventTarget | null; clientX: number; clientY: number }) => {
    if (modo !== "mini" || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, a, input")) return;
    // Desde donde se ve ahora (ya corrida para no tapar la burbuja del chat).
    const base = posMiniRef.current ?? lugarDeEsquina(esquina, window.innerWidth, window.innerHeight);
    const inicio = { x: e.clientX, y: e.clientY };
    let ultimo = { x: base.x, y: base.y };
    let movida = false;
    recienMovida.current = false;
    const mover = (ev: PointerEvent) => {
      const dx = ev.clientX - inicio.x;
      const dy = ev.clientY - inicio.y;
      if (!movida && Math.hypot(dx, dy) < 4) return;
      movida = true;
      recienMovida.current = true;
      ultimo = {
        x: Math.max(0, Math.min(window.innerWidth - base.w, base.x + dx)),
        y: Math.max(0, Math.min(window.innerHeight - base.h, base.y + dy)),
      };
      setArrastre(ultimo);
    };
    const soltar = () => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
      window.removeEventListener("pointercancel", soltar);
      if (!movida) return;
      const nueva = esquinaDe(ultimo, base.w, base.h, window.innerWidth, window.innerHeight);
      setEsquina(nueva);
      setArrastre(null);
      try { window.localStorage.setItem(ESQUINA_KEY, nueva); } catch { /* noop */ }
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
    // Sin esto, un gesto que el navegador se queda como scroll dejaba el
    // listener de pointermove pegado a window para siempre.
    window.addEventListener("pointercancel", soltar);
  }, [modo, esquina]);
  // EL ARRASTRE SE ESCUCHA EN EL DOM, NO CON onPointerDown DE REACT (02/12/2026:
  // «la ventanita se queda fija»). El video entra a la mini por un portal cuyo
  // padre en React es el provider, no esta tarjeta: los eventos de React del
  // video nunca llegaban aquí, y como el video ocupa la mini entera, solo el
  // borde de 1 px la arrastraba. En el DOM el video SÍ está dentro de la tarjeta.
  const onDragStartRef = useRef(onDragStart);
  onDragStartRef.current = onDragStart;
  useEffect(() => {
    if (!floatEl || modo !== "mini") return;
    const alApretar = (e: PointerEvent) => onDragStartRef.current(e);
    floatEl.addEventListener("pointerdown", alApretar);
    return () => floatEl.removeEventListener("pointerdown", alApretar);
  }, [floatEl, modo]);

  const ctx = useMemo<Ctx>(
    () => ({
      startCall, endCall, registerOutlet, activeKey: config?.key ?? null,
      // Sin medidas: que mande el tamaño por defecto de usePipWindow (retrato,
      // como Meet). Acá había un 420x300 fijo que pisaba ese default y dejaba
      // la ventana apaisada y aplastada — o sea que el ajuste de tamaño no
      // llegaba a aplicarse nunca.
      abrirVentanaDelSistema: (medidas) => openPip(medidas),
      cerrarVentanaDelSistema: closePip,
      ventanaDelSistemaAbierta: !!pipWindow,
      ventanaDelSistemaSoportada: docPipSupported(),
    }),
    [startCall, endCall, registerOutlet, config?.key, openPip, closePip, pipWindow],
  );

  // VOLVER A UNA PÁGINA QUE OFRECE HUECO CIERRA LA VENTANA DEL SISTEMA.
  //
  // La ventana del sistema le gana al hueco de la página (es una elección
  // explícita: alguien la sacó del navegador para ponerla en otro monitor).
  // Pero al VOLVER a la sala, esa prioridad dejaba el hueco de la página vacío
  // —pantalla negra— con la llamada atrapada en la ventanita. Jhon: "cuando el
  // chatter vuelve a cowork, la pantalla sale negra y persiste la flotante".
  //
  // Se cierra SOLO EN LA TRANSICIÓN de "no había hueco" a "hay hueco", no
  // mientras el hueco ya estaba: así quien la saca a un segundo monitor
  // ESTANDO en el dashboard la conserva, y quien vuelve a su sala la recupera
  // adentro, que es lo que espera al entrar.
  const habiaHueco = useRef(!!outlet);
  useEffect(() => {
    const hayHueco = !!outlet;
    if (hayHueco && !habiaHueco.current && pipWindow) closePip();
    habiaHueco.current = hayHueco;
  }, [outlet, pipWindow, closePip]);

  // Que la llamada salga sola al irse a otro programa, y se guarde sola al
  // volver. La lógica vive en useAutoFlotante porque también la usan las
  // pantallas de Meet y videollamada, que no pasan por este provider.
  useAutoFlotante({ activa: !!config, ventana: pipWindow, abrir: openPip, cerrar: closePip });

  // Dónde se dibuja la llamada, por orden de prioridad: la ventana del sistema
  // (si la abrió a mano), el hueco de la página, o la ventanita flotante.
  const destino = pipWindow?.document?.body ?? outlet ?? floatSlot;
  // Antes de decidir que "no hay hueco" se espera un frame. Sin esto, arrancar
  // una llamada en una pagina que SI tiene hueco podia dibujarla un instante en
  // la ventanita y mudarla despues, dejando el video pausado en negro.
  const [puedeFlotar, setPuedeFlotar] = useState(false);
  useEffect(() => {
    if (outlet || !config) { setPuedeFlotar(false); return; }
    const id = window.setTimeout(() => setPuedeFlotar(true), 250);
    return () => window.clearTimeout(id);
  }, [outlet, config]);
  const enFlotante = !pipWindow && !outlet && puedeFlotar;

  // LA CAJA: el contenedor real de la llamada. Se crea UNA vez y se muda a mano
  // con appendChild.
  //
  // Por qué no simplemente `createPortal(…, destino)` cambiando el destino: al
  // cambiarle el container a un portal, React DESMONTA el subárbol y lo vuelve a
  // montar. O sea, cada mudanza reconectaba la llamada — se caía el audio unos
  // segundos y para los demás la persona salía y volvía a entrar. Con la caja
  // fija, React nunca se entera de la mudanza: solo se mueve un nodo del DOM y
  // el objeto Room de LiveKit sigue siendo el mismo.
  const [caja] = useState(() => {
    const d = document.createElement("div");
    d.style.width = "100%";
    d.style.height = "100%";
    return d;
  });

  // La caja se muda al destino que toque. No se limpia al desmontar: sacarla del
  // DOM aunque sea un instante pausa el video, y el próximo destino la va a
  // reclamar de todas formas (appendChild mueve, no copia).
  useEffect(() => {
    if (destino && caja.parentNode !== destino) destino.appendChild(caja);
  }, [destino, caja]);

  // Sin llamada, la caja no cuelga de ningún lado.
  useEffect(() => {
    if (!config) caja.remove();
  }, [config, caja]);

  // Reanudar el video y el audio despues de cada mudanza (ver el hook).
  useReanudarMedia(caja, destino, !!config);

  // «Volver a Cowork»: a la página dueña de la llamada, donde su hueco la
  // recibe de vuelta (la misma llamada, sin reconectar).
  const volverA = config?.volverA ?? null;
  const volver = useCallback(() => {
    if (!volverA) return;
    if (navegarRef.current) navegarRef.current(volverA);
    else window.location.assign(volverA);
  }, [volverA]);
  const enMini = enFlotante && modo === "mini";
  // Fuera de la ventanita (de vuelta en el hueco o en la ventana del sistema)
  // se olvida el tamaño: la próxima vez arranca en mini. Si estaba en
  // pantalla completa, se sale.
  useEffect(() => {
    if (enFlotante) return;
    setModo("mini");
    setArrastre(null);
    if (document.fullscreenElement && floatEl && document.fullscreenElement === floatEl) void document.exitFullscreen().catch(() => {});
  }, [enFlotante, floatEl]);
  // Esc sale de la pantalla completa (lo hace el navegador) y el estado lo
  // sigue: vuelve a la normal, nunca a otra cosa.
  useEffect(() => {
    const alCambiar = () => {
      if (!document.fullscreenElement) setModo((m) => (m === "completa" ? "normal" : m));
    };
    document.addEventListener("fullscreenchange", alCambiar);
    return () => document.removeEventListener("fullscreenchange", alCambiar);
  }, []);
  // Esc en la normal: un paso abajo, a la mini (salvo que cierre un menú o diálogo).
  useEffect(() => {
    if (!enFlotante || modo !== "normal") return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.repeat || escEsDeOtro(document)) return;
      setModo("mini");
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [enFlotante, modo]);
  // ↗ en la normal: pantalla completa (dentro del clic: el navegador lo exige).
  const pedirCompleta = () => {
    if (!floatEl?.requestFullscreen) return;
    setModo("completa");
    void floatEl.requestFullscreen().catch(() => setModo("normal"));
  };
  const salirDeCompleta = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else setModo("normal");
  };
  const colgar = useCallback(() => { config?.onLeave?.(); endCall(); }, [config, endCall]);
  const cambiarRecogida = useCallback((v: boolean) => {
    setRecogida(v);
    try { window.localStorage.setItem(RECOGIDA_KEY, v ? "1" : "0"); } catch { /* noop */ }
  }, []);
  const enPildora = enMini && recogida;
  const miniCtx = useMemo(
    () => ({ miniatura: enMini, expandir: () => setModo("normal"), pildora: enPildora ? pildoraBotones : null }),
    [enMini, enPildora, pildoraBotones],
  );

  // El reloj de la píldora: cada 30 s, solo mientras se ve.
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!enPildora) return;
    setAhora(Date.now());
    const id = window.setInterval(() => setAhora(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [enPildora]);

  // Los botones fijos de las esquinas que no se pueden tapar.
  const zonas = useZonasReservadas(enMini);
  const pantalla = { x: 0, y: 0, width: anchoPantalla, height: altoPantalla };
  const enEsquina = lugarDeEsquina(esquina, anchoPantalla, altoPantalla);
  const mini = { ...enEsquina, ...apartarDeZonas({ x: enEsquina.x, y: enEsquina.y, width: enEsquina.w, height: enEsquina.h }, zonas, pantalla) };
  posMiniRef.current = mini;
  const pildoraEsq = lugarDeEsquina(esquina, anchoPantalla, altoPantalla, TAMANO_PILDORA);
  const pildora = { ...pildoraEsq, ...apartarDeZonas({ x: pildoraEsq.x, y: pildoraEsq.y, width: pildoraEsq.w, height: pildoraEsq.h }, zonas, pantalla) };
  const normal = anchoPantalla < ANCHO_TELEFONO
    ? { x: 0, y: 0, width: anchoPantalla, height: altoPantalla }
    : lugarNormal({ x: 0, y: 0, width: anchoPantalla, height: altoPantalla });
  const caja2 = modo === "mini"
    ? { left: (arrastre ?? mini).x, top: (arrastre ?? mini).y, width: mini.w, height: mini.h }
    : modo === "normal"
      ? { left: normal.x, top: normal.y, width: normal.width, height: normal.height }
      : { left: 0, top: 0, width: "100%", height: "100%" };

  return (
    <PersistentCallContext.Provider value={ctx}>
      {children}
      {enRouter && <NavegarEnRef destino={navegarRef} />}

      {config && enFlotante && (
        <div
          ref={setFloatEl}
          data-llamada-flotante
          data-modo={modo}
          data-recogida={enPildora ? "" : undefined}
          aria-hidden={enPildora || undefined}
          className="sin-arrastre fixed z-[150] pointer-events-auto rounded-2xl border border-border bg-card shadow-2xl overflow-hidden flex flex-col"
          // Recogida: la mini NO se desmonta ni se achica (la llamada, la cámara
          // y el monitoreo siguen igual); solo se vuelve invisible y no se toca.
          style={{ ...caja2, ...(modo === "completa" ? { borderRadius: 0 } : {}), ...(enPildora ? { opacity: 0, pointerEvents: "none" } : {}) }}
          // Tocar la mini (sin arrastrarla) abre la normal.
          onClick={modo === "mini" ? (e) => {
            if (recienMovida.current || (e.target as HTMLElement).closest("button, a, input")) return;
            setModo("normal");
          } : undefined}
        >
          {/* «–»: recoger la mini en la píldora. Es el único botón extra. */}
          {modo === "mini" && (
            <button
              type="button"
              data-testid="recoger-mini"
              title={t("shared.floatCall.recoger")}
              aria-label={t("shared.floatCall.recoger")}
              tabIndex={enPildora ? -1 : undefined}
              onClick={(e) => { e.stopPropagation(); cambiarRecogida(true); }}
              className="absolute right-1.5 top-1.5 z-30 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white/90 backdrop-blur-sm hover:bg-black/70 hover:text-white"
            >
              <Minus className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
          {modo !== "mini" && (
          <div className="flex items-center justify-between gap-1 px-2 py-1.5 bg-muted border-b border-border shrink-0">
            <span className="flex items-center gap-1.5 text-[11px] text-foreground/80 truncate">
              {config.callDisplayName || t("shared.floatCall.inCall")}
            </span>
            <span className="flex items-center gap-0.5 shrink-0">
              {volverA && (
                <button
                  type="button"
                  title={t("shared.floatCall.backToCoworkHint")}
                  aria-label={t("shared.floatCall.backToCowork")}
                  onClick={volver}
                  className="h-6 flex items-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-primary hover:bg-primary/10"
                >
                  <Undo2 className="h-3.5 w-3.5" aria-hidden />
                  <span>{t("shared.floatCall.backToCowork")}</span>
                </button>
              )}
              {/* Silencio local del audio entrante (p.ej. el Hub de Cowork).
                  Solo aparece si la llamada OPTÓ por el control (el dueño pasó
                  incomingAudioMuted en la config): en una llamada común no
                  tiene sentido "no escuchar a nadie" desde aquí. */}
              {(config.incomingAudioMuted !== undefined || callaSilencio) && (
                <button
                  type="button"
                  title={sinOirSala
                    ? t("shared.floatCall.mutedForYou")
                    : t("shared.floatCall.muteForYou")}
                  aria-label={sinOirSala ? t("shared.floatCall.listenAgain") : t("shared.floatCall.muteForMe")}
                  onClick={alternarSinOir}
                  className={`h-6 w-6 rounded-md flex items-center justify-center hover:bg-background/60 ${sinOirSala ? "text-warning hover:text-warning/80" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {sinOirSala ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                </button>
              )}
              <button
                type="button"
                title={t(modo === "completa" ? "messenger.enLlamada.pantallaCompleta.salir" : "messenger.enLlamada.pantallaCompleta.entrar")}
                aria-label={t(modo === "completa" ? "messenger.enLlamada.pantallaCompleta.salir" : "messenger.enLlamada.pantallaCompleta.entrar")}
                onClick={modo === "completa" ? salirDeCompleta : pedirCompleta}
                className="h-6 w-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background/60"
              >
                {modo === "completa" ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                title={t("shared.floatCall.hangUp")}
                aria-label={t("shared.floatCall.hangUp")}
                onClick={colgar}
                className="h-6 w-6 rounded-md flex items-center justify-center text-destructive hover:bg-destructive/10"
              >
                <PhoneOff className="h-3.5 w-3.5" />
              </button>
            </span>
          </div>
          )}
          {/* Acá adentro se porta la llamada cuando está flotante. Doble clic
              sobre el video (no sobre un botón) = volver a Cowork. */}
          <div
            ref={setFloatSlot}
            className="flex-1 min-h-0"
            onDoubleClick={volverA && modo !== "mini" ? (e) => {
              if ((e.target as HTMLElement).closest("button, a, input, select, textarea, [role='button'], [role='dialog']")) return;
              volver();
            } : undefined}
          />
        </div>
      )}

      {/* La píldora: la mini recogida. El cuerpo la trae de vuelta; el
          micrófono y colgar los pone la llamada misma en `pildoraBotones`. */}
      {config && enPildora && (
        <div
          data-llamada-pildora
          className="sin-arrastre fixed z-[150] flex items-center gap-1 rounded-full border border-border bg-card pl-1 pr-1 shadow-xl"
          style={{ left: pildora.x, top: pildora.y, width: pildora.w, height: pildora.h }}
        >
          <button
            type="button"
            data-testid="pildora-abrir"
            onClick={() => cambiarRecogida(false)}
            title={t("shared.floatCall.pildora.abrir")}
            aria-label={t("shared.floatCall.pildora.abrir")}
            className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-full pl-2.5 pr-1 text-left text-xs font-medium text-foreground hover:bg-muted"
          >
            <span className="h-2 w-2 shrink-0 rounded-full bg-success" aria-hidden />
            <span className="truncate">
              {t("shared.floatCall.pildora.enCowork")}
              <span className="font-normal text-muted-foreground"> · {tiempoHumano(ahora - inicioLlamada, t)}</span>
            </span>
          </button>
          <span ref={setPildoraBotones} className="flex shrink-0 items-center gap-1" />
        </div>
      )}

      {/* El 🔇 local también en la VENTANA DEL SISTEMA (Document PiP): ahí la
          llamada se porta directo al body, sin nuestro header, así que el botón
          de la ventanita no existe. Se portala al documento del PiP como botón
          flotante — mismo opt-in (incomingAudioMuted en la config) y misma
          sincronización con el dueño. Los estilos llegan porque usePipWindow
          copia las hojas al abrir la ventana. */}
      {config && pipWindow && (config.incomingAudioMuted !== undefined || callaSilencio) && createPortal(
        <button
          type="button"
          title={sinOirSala
            ? t("shared.floatCall.mutedForYou")
            : t("shared.floatCall.muteForYou")}
          aria-label={sinOirSala ? t("shared.floatCall.listenAgain") : t("shared.floatCall.muteForMe")}
          onClick={alternarSinOir}
          className={`sin-arrastre fixed top-2 left-2 z-[200] h-8 w-8 rounded-full flex items-center justify-center bg-black/55 backdrop-blur-sm transition-colors ${sinOirSala ? "text-warning hover:text-warning/80" : "text-white/80 hover:text-white"}`}
        >
          {sinOirSala ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>,
        pipWindow.document.body,
      )}

      {/* La llamada se monta UNA sola vez, siempre dentro de la MISMA caja: así
          cambiar de página mueve el video, no lo reinicia. La caja es la que
          viaja al hueco / a la ventanita / a la ventana del sistema. */}
      {/* En la mini, colgar va en la mini misma (micrófono y colgar encima del
          video), siempre: colgar funciona en todos los tamaños. */}
      {config && createPortal(
        <MiniaturaNavegadorProvider value={miniCtx}>
          <LiveKitCallView
            {...sinVolverA(config)}
            incomingAudioMuted={sinOirSala || undefined}
            apagarMicro={callaSilencio && silencioTotal}
            {...(enMini ? { hideLeaveButton: false, onLeave: colgar } : {})}
            compact={!!pipWindow}
            autoPip={!docPipSupported()}
          />
        </MiniaturaNavegadorProvider>,
        caja,
      )}
    </PersistentCallContext.Provider>
  );
}
