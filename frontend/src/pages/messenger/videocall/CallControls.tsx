import { useState, useEffect, useCallback } from "react";
import {
  Mic, MicOff, Video as VideoIcon, VideoOff, Monitor, MonitorOff, Loader2,
  PhoneOff, Hand, MessageSquare, Smile, Users,
  ChevronUp, MoreVertical, MoreHorizontal, SwitchCamera, LayoutGrid, Info, Volume2, ChevronDown, Check, Cloud, Sparkles, AudioLines, Maximize2,
  type LucideIcon,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import * as HojaPrimitive from "@radix-ui/react-dialog";
import { esTelefono } from "@/lib/telefonoEnLlamada";
import { puedeCompartirPantalla } from "@/lib/compartirPantalla";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { esBlur, leerNivelDeBlur, nivelDeEfecto, type BackgroundEffect, type NivelDeBlur } from "@/lib/fondoDeLlamada";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { ncFunciona, type EstadoNC } from "@/lib/estadoNC";

interface DeviceInfo {
  deviceId: string;
  label: string;
}

interface CallControlsProps {
  isMicOn: boolean;
  isCamOn: boolean;
  isScreenSharing: boolean;
  /** Tocó «Compartir» y la pantalla todavía no sale: el botón dice «Preparando…». */
  preparandoPantalla?: boolean;
  isHandRaised: boolean;
  isChatOpen: boolean;
  unreadChatCount: number;
  isParticipantsOpen: boolean;
  currentAudioInputId?: string;
  currentAudioOutputId?: string;
  currentVideoInputId?: string;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onToggleScreenShare: () => void;
  onToggleHand: () => void;
  onToggleChat: () => void;
  onToggleParticipants: () => void;
  onSendReaction: (emoji: string) => void;
  onLeave: () => void;
  onAudioInputChange: (id: string) => void;
  onAudioOutputChange: (id: string) => void;
  onVideoInputChange: (id: string) => void;
  onOpenVideoSettings: () => void;
  onOpenMetrics: () => void;
  /** Abre "Ajustar vista". Solo lo usa el menú del teléfono: en el modo
   *  completo ese control vive en la barra de arriba, que en compacto no se
   *  dibuja. Opcional para no romper a quien ya monta este componente. */
  onOpenAdjustView?: () => void;
  hideScreenShare?: boolean;
  hideLeaveButton?: boolean;
  miniaturaDeEscritorio?: boolean;
  /** En la mini: volver a la llamada grande (07/12/2026). */
  onVolverGrande?: () => void;
  leaveLabel?: string;
  leaveIcon?: LucideIcon;
  compact?: boolean;
  /** Se va a tocar con un dedo: hay que agrandar los botones.
   *
   *  LOS TAMAÑOS ESTÁN MEDIDOS, no elegidos a ojo. Con 40px la fila necesita
   *  413px para entrar en una línea, así que se partía en dos en casi todos los
   *  teléfonos y se comía 48px de video. Con 36px (y el de colgar en 48) entra
   *  en una sola fila desde 375px: iPhone SE/13 mini, 12/13/14 (390), Pixel
   *  (412) y Pro Max (430). De 360 para abajo envuelve, que con `flex-wrap` es
   *  prolijo y sigue siendo mejor que nueve botones de 28px pegados.
   *
   *
   *  El modo compacto se inventó para la ventana flotante de 340px, y ahí los
   *  botones de 28px están bien: se usan con un mouse. En un teléfono la misma
   *  fila se dibuja igual de chica pero se toca con el pulgar — nueve controles
   *  de 28px separados por 4px, y errarle a "chat" silencia el micrófono o
   *  cuelga la llamada. Con esto se suben a 40/36 solo en ese caso.
   *
   *  La fila ya envuelve (`flex-wrap`), así que si no entran pasa a dos líneas
   *  en vez de salirse de la pantalla. */
  tactil?: boolean;
  /** Si la cancelación de ruido está corriendo. Sin esto, el menú no la menciona. */
  estadoNC?: EstadoNC;
  /** Lo que eligió la persona (prendida por defecto). Con `onToggleCancelacionRuido`
   *  la nota pasa a ser un interruptor (vuelve el 19/11/2026, Alvaro). */
  ncActivada?: boolean;
  onToggleCancelacionRuido?: () => void;
  /** El micrófono cambió al tocar y LiveKit todavía está terminando
   *  (lib/microAlInstante.ts): el botón se ve un poco más tenue. */
  micEnCamino?: boolean;
  /** Sin fondos ni difuminado (el teléfono, 28/11/2026): no se ofrecen. */
  sinFondos?: boolean;
  backgroundEffect?: BackgroundEffect;
  onToggleBlurBackground?: () => void;
  /** Elegir el nivel del difuminado («Leve» / «Fuerte»). Lo enciende con ese
   *  nivel y lo deja guardado. Sin esto, el menú no muestra los niveles. */
  onElegirNivelBlur?: (nivel: NivelDeBlur) => void;
  /** Mostrar las flechitas de micrófono y cámara. Por defecto, fuera del modo compacto. */
  flechas?: boolean;
  /** Un control más, a la derecha del chat. Lo usa el Supervisor Hub para la
   *  tacita de pausa. Va como hueco y no como botón propio para que esta barra
   *  —cuyo ancho está medido— no aprenda nada de Cowork. */
  controlesExtra?: React.ReactNode;
  /** La barra del TELÉFONO (28/11/2026): una fila centrada de cuatro botones
   *  grandes (micrófono, cámara, colgar, «Más») y todo lo demás en una hoja que
   *  sube desde abajo. Por defecto se decide sola (lib/telefonoEnLlamada.ts);
   *  en el computador y la app nunca. */
  telefono?: boolean;
  /** Cuántas personas hay en la llamada: el número chico sobre «Más». */
  cantidadDePersonas?: number;
  /** Soy anfitrión (02/12/2026, como Zoom): «Salir» abre un menú chico con
   *  «Finalizar reunión para todos» y «Salir de la reunión». Sin esto, sale directo. */
  onEndForAll?: () => void;
}

const REACTIONS = ["👍", "👏", "❤️", "🎉", "😂", "😮", "🤔", "👋"];

// EL DEDO NECESITA 40 px (28/11/2026). En el teléfono los botones se dibujan a
// 36 px (y los de los paneles a 32) para que la fila entre en una línea —ver
// `tactil` arriba—; la zona que recibe el toque se agranda a 40 px por fuera,
// sin cambiar cómo se ven. En el computador no se agrega nada.
const ZONA_TACTIL = "relative before:absolute before:-inset-[2px] before:content-['']";
const ZONA_TACTIL_ANCHA = "relative before:absolute before:-inset-1 before:content-['']";
const ZONA_TACTIL_ALTA = "relative before:absolute before:-inset-y-[2px] before:inset-x-0 before:content-['']";

function ControlBtn({
  icon: Icon, active, onClick, label, badge, className: extraClass, compact, tactil,
}: {
  icon: React.ElementType; active?: boolean; onClick: () => void; label: string; badge?: boolean; className?: string; compact?: boolean; tactil?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={label}
      className={cn(
        "relative rounded-full flex items-center justify-center transition-colors",
        compact ? (tactil ? cn("h-9 w-9", ZONA_TACTIL) : "h-8 w-8") : "h-11 w-11",
        active === false
          ? "bg-destructive text-white hover:bg-destructive/90"
          : "bg-card text-foreground hover:bg-muted",
        extraClass,
      )}
    >
      <Icon className={compact && !tactil ? "h-3.5 w-3.5" : "h-[18px] w-[18px]"} />
      {badge && (
        <span className="absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full bg-primary border-2 border-background" />
      )}
    </button>
  );
}

function PanelBtn({
  icon: Icon, active, onClick, label, badge, compact, tactil,
}: {
  icon: React.ElementType; active?: boolean; onClick: () => void; label: string; badge?: number; compact?: boolean; tactil?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={label}
      className={cn(
        "relative rounded-full flex items-center justify-center transition-colors",
        compact ? (tactil ? cn("h-8 w-8", ZONA_TACTIL_ANCHA) : "h-7 w-7") : "h-9 w-9",
        active
          ? "text-primary bg-primary/15"
          : "text-muted-foreground hover:text-foreground hover:bg-card",
      )}
    >
      <Icon className={compact && !tactil ? "h-3.5 w-3.5" : "h-[18px] w-[18px]"} />
      {badge != null && badge > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] rounded-full bg-destructive text-white text-[10px] font-bold flex items-center justify-center px-0.5 border-2 border-background">
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </button>
  );
}

/** Pill-shaped device selector like Google Meet */
function DevicePill({ icon: Icon, devices, selectedId, onSelect, onPedirPermiso, pidiendo, tipo }: {
  icon: React.ElementType;
  devices: DeviceInfo[];
  selectedId: string;
  onSelect: (id: string) => void;
  onPedirPermiso?: () => void;
  pidiendo?: boolean;
  tipo: "micrófono" | "altavoz" | "cámara";
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const selected = devices.find((d) => d.deviceId === selectedId);
  // `tipo` es la clave interna del selector; lo que se lee sale del diccionario.
  const sinPermiso: Record<typeof tipo, TranslationKey> = {
    "micrófono": "messenger.call.sinPermisoMicrofono",
    "altavoz": "messenger.call.sinPermisoAltavoz",
    "cámara": "messenger.call.sinPermisoCamara",
  };

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-card border border-border text-xs text-foreground hover:bg-secondary transition-colors max-w-[200px]"
      >
        <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">{selected?.label || t("common.select")}</span>
        <ChevronDown className={cn("h-3 w-3 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {/* Se abre aunque la lista este vacia: un control que no responde no le
          dice a nadie que falta dar permiso. */}
      {open && devices.length === 0 && (
        <div className="absolute bottom-full mb-1 left-0 z-50 rounded-lg bg-card border border-border shadow-xl p-3 w-[240px]">
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t(sinPermiso[tipo])}
          </p>
          {onPedirPermiso && (
            <button
              onClick={() => onPedirPermiso()}
              disabled={pidiendo}
              className="mt-2 w-full rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-primary/90 disabled:opacity-50"
            >
              {pidiendo ? t("messenger.call.pidiendoPermiso") : t("messenger.call.permitirAcceso")}
            </button>
          )}
        </div>
      )}
      {open && devices.length > 0 && (
        <div className="absolute bottom-full mb-1 left-0 z-50 rounded-lg bg-card border border-border shadow-xl p-1 min-w-[220px] max-h-48 overflow-y-auto">
          {devices.map((d) => (
            <button
              key={d.deviceId}
              onClick={() => { onSelect(d.deviceId); setOpen(false); }}
              className={cn(
                "w-full flex items-center gap-2 text-left text-xs px-3 py-2 rounded-md transition-colors",
                d.deviceId === selectedId
                  ? "bg-primary/10 text-primary"
                  : "text-foreground hover:bg-muted"
              )}
            >
              <span className="truncate flex-1">{d.label}</span>
              {d.deviceId === selectedId && <Check className="h-3 w-3 shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Hook to enumerate media devices */
//
// El navegador NO entrega ni el id ni la etiqueta de un dispositivo hasta que la
// persona dio permiso de micro o camara. Quien entro a la llamada con los dos
// apagados —o los rechazo— ve una lista vacia, y antes eso dejaba el selector
// mudo: hacia click y no pasaba nada, sin ninguna explicacion. Por eso el hook
// ademas expone como PEDIR el permiso.
function useDevices(open: boolean) {
  const { t } = useLanguage();
  const [audioInputs, setAudioInputs] = useState<DeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<DeviceInfo[]>([]);
  const [videoInputs, setVideoInputs] = useState<DeviceInfo[]>([]);
  const [pidiendo, setPidiendo] = useState(false);

  const enumerate = useCallback(async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setAudioInputs(devices.filter((d) => d.kind === "audioinput" && d.deviceId).map((d) => ({ deviceId: d.deviceId, label: d.label || t("messenger.call.microfonoN", { id: d.deviceId.slice(0, 5) }) })));
      setAudioOutputs(devices.filter((d) => d.kind === "audiooutput" && d.deviceId).map((d) => ({ deviceId: d.deviceId, label: d.label || t("messenger.call.altavozN", { id: d.deviceId.slice(0, 5) }) })));
      setVideoInputs(devices.filter((d) => d.kind === "videoinput" && d.deviceId).map((d) => ({ deviceId: d.deviceId, label: d.label || t("messenger.call.camaraN", { id: d.deviceId.slice(0, 5) }) })));
    } catch { /* sin permiso: la lista queda vacía */ }
  }, [t]);

  // Un getUserMedia basta para que el navegador revele los dispositivos. El
  // track se corta enseguida: solo se queria el permiso, no capturar nada.
  const pedirPermiso = useCallback(async (tipo: "audio" | "video") => {
    setPidiendo(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia(
        tipo === "audio" ? { audio: true } : { video: true },
      );
      stream.getTracks().forEach((t) => t.stop());
      await enumerate();
    } catch {
      toast.error(t("messenger.call.navegadorBloqueo"), {
        description: t("messenger.call.navegadorBloqueoDesc"),
        duration: 8000,
      });
    } finally {
      setPidiendo(false);
    }
  }, [enumerate, t]);

  useEffect(() => {
    if (open) enumerate();
  }, [open, enumerate]);

  return { audioInputs, audioOutputs, videoInputs, pedirPermiso, pidiendo };
}

/* ──────────────────────────────────────────────────────────────────────────
   MENÚ "MÁS" DEL TELÉFONO

   El modo compacto se inventó para la ventanita flotante de 340px, que se usa
   CON MOUSE, y ahí está bien que no tenga menús. En un teléfono el mismo modo
   se enciende por TAMAÑO DE CONTENEDOR —la pantalla entera mide menos de
   640px— y se lleva puestos el selector de cámara (o sea, pasar a la trasera,
   que en un teléfono es básico), el de micrófono, el de altavoz, los fondos,
   el cronómetro y "Ajustar vista".

   POR QUÉ UN SOLO BOTÓN Y NO VARIOS, medido y no estimado: la fila compacta
   táctil mide 356px y entra en UNA línea desde 375px de ancho — tres píxeles
   de sobra en un iPhone SE. Un botón nuevo de 32px sube ese umbral a ~410px:
   dos filas en el iPhone 12/13/14 y 48px menos de video. Los tres selectores
   sueltos darían ~494px: dos filas en TODOS los teléfonos. Este menú OCUPA EL
   LUGAR del botón de métricas, así que la fila no crece ni un píxel. Si algún
   día hay que agregar algo, que sea ADENTRO del panel.
   ────────────────────────────────────────────────────────────────────────── */

/** La cancelación de ruido en el menú del micro. Del 13/11 al 19/11/2026 fue
 *  obligatoria y esto era solo una nota; desde el 19/11 (Alvaro: «prendida para
 *  todos y que cada uno la pueda apagar») es un INTERRUPTOR cuando la pantalla
 *  pasa `onToggle`. Apagada, el micro sale con el filtro del navegador. Si este
 *  navegador no puede correrla, sigue siendo una nota (no hay nada que prender). */
function NotaCancelacionRuido({ estado, activada, onToggle, className }: {
  estado: EstadoNC; activada?: boolean; onToggle?: () => void; className?: string;
}) {
  const { t } = useLanguage();
  const funciona = ncFunciona(estado);
  if (onToggle && estado !== "no_soportada") {
    const prendida = activada !== false;
    const fallo = prendida && !funciona;
    return (
      <button
        type="button"
        role="switch"
        aria-checked={prendida}
        aria-label={t("messenger.call.cancelacionRuido")}
        onClick={onToggle}
        className={cn("w-full px-3 py-2 rounded-lg flex items-start gap-2.5 text-sm border border-border/60 bg-foreground/[0.03] hover:bg-muted transition-colors", className)}
      >
        <AudioLines className="h-4 w-4 shrink-0 mt-0.5 text-muted-foreground" />
        <span className="flex-1 min-w-0 text-left">
          <span className="text-foreground">{t("messenger.call.cancelacionRuido")}</span>
          <span className="block text-[11px] text-muted-foreground mt-0.5">
            {fallo ? t("messenger.call.ncNoDisponibleDesc") : prendida ? t("messenger.call.ncActivadaDesc") : t("messenger.call.ncDesactivadaDesc")}
          </span>
        </span>
        <span
          aria-hidden
          className={cn(
            "relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors",
            prendida ? "bg-primary" : "bg-muted-foreground/30",
          )}
        >
          <span className={cn("inline-block h-4 w-4 rounded-full bg-background shadow transition-transform", prendida ? "translate-x-4" : "translate-x-0.5")} />
        </span>
      </button>
    );
  }
  return (
    <div
      role="note"
      aria-label={t("messenger.call.cancelacionRuido")}
      className={cn("w-full px-3 py-2 rounded-lg flex items-start gap-2.5 text-sm border border-border/60 bg-foreground/[0.03]", className)}
    >
      <AudioLines className="h-4 w-4 shrink-0 mt-0.5 text-muted-foreground" />
      <span className="flex-1 min-w-0 text-left">
        <span className="flex items-center gap-2">
          <span className="text-foreground">{t("messenger.call.cancelacionRuido")}</span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            <span className={cn("h-1.5 w-1.5 rounded-full", funciona ? "bg-success" : "bg-warning")} aria-hidden />
            {funciona ? t("messenger.call.ncSiempreActiva") : t("messenger.call.ncNoDisponible")}
          </span>
        </span>
        <span className="block text-[11px] text-muted-foreground mt-0.5">
          {funciona ? t("messenger.call.ncSiempreActivaDesc") : t("messenger.call.ncNoDisponibleDesc")}
        </span>
      </span>
    </div>
  );
}

function FilaMenu({ icon: Icon, label, onClick, activa }: {
  icon: React.ElementType; label: string; onClick: () => void; activa?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "w-full h-11 px-3 rounded-lg flex items-center gap-3 text-sm transition-colors",
        activa ? "bg-primary/15 text-primary" : "text-foreground hover:bg-muted",
      )}
    >
      <Icon className="h-[18px] w-[18px] shrink-0" />
      <span className="flex-1 text-left truncate">{label}</span>
    </button>
  );
}

/** Una fila de la hoja «Más» del teléfono: grande (56 px), fácil de acertar. */
function FilaHoja({ icon: Icon, label, onClick, activa, extra, extraAviso }: {
  icon: React.ElementType; label: string; onClick?: () => void; activa?: boolean; extra?: string; extraAviso?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activa}
      className={cn(
        "w-full h-14 px-3 rounded-xl flex items-center gap-4 text-[15px] transition-colors active:bg-muted",
        activa ? "bg-primary/15 text-primary" : "text-foreground",
      )}
    >
      <Icon className="h-[22px] w-[22px] shrink-0" />
      <span className="flex-1 text-left truncate">{label}</span>
      {extra && (
        <span className={cn("min-w-[24px] rounded-full px-2 py-0.5 text-xs text-center",
          extraAviso ? "bg-destructive text-white" : "bg-muted text-muted-foreground")}>{extra}</span>
      )}
    </button>
  );
}

/** Los dos niveles del difuminado, al lado del botón de difuminar (19/11/2026).
 *  Marca el nivel puesto o, con el difuminado apagado, el que se usará al
 *  encenderlo (el último elegido; Fuerte si nunca eligió). */
function NivelesDeBlur({ backgroundEffect, onElegir, className }: {
  backgroundEffect?: BackgroundEffect; onElegir: (nivel: NivelDeBlur) => void; className?: string;
}) {
  const { t } = useLanguage();
  const encendido = esBlur(backgroundEffect ?? "none");
  const actual: NivelDeBlur = nivelDeEfecto(backgroundEffect ?? "none") ?? leerNivelDeBlur();
  const opciones: { nivel: NivelDeBlur; label: string }[] = [
    { nivel: "leve", label: t("messenger.call.blurLeve") },
    { nivel: "fuerte", label: t("messenger.call.blurFuerte") },
  ];
  return (
    <div role="group" aria-label={t("messenger.call.nivelDeDifuminado")} className={cn("flex items-center gap-0.5 rounded-full bg-card p-0.5", className)}>
      {opciones.map(({ nivel, label }) => {
        const marcado = actual === nivel;
        return (
          <button
            key={nivel}
            type="button"
            aria-pressed={encendido && marcado}
            data-nivel={nivel}
            onClick={() => onElegir(nivel)}
            className={cn(
              "h-7 px-3 rounded-full text-xs transition-colors",
              marcado && encendido ? "bg-primary/20 text-primary" :
              marcado ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted",
            )}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

/** Lista PLANA de dispositivos.
 *
 *  No se reusa `DevicePill`: abre su lista con `absolute bottom-full`, y acá
 *  el panel tiene scroll propio — una lista absoluta queda RECORTADA por el
 *  contenedor y se ve como un botón muerto. */
function GrupoDispositivos({ titulo, icon: Icon, devices, selectedId, onSelect }: {
  titulo: string; icon: React.ElementType; devices: DeviceInfo[];
  selectedId?: string; onSelect: (id: string) => void;
}) {
  if (devices.length === 0) return null;
  return (
    <div>
      <p className="flex items-center gap-2 px-3 pt-2 pb-1 text-xs text-muted-foreground">
        <Icon className="h-3 w-3 shrink-0" /> {titulo}
      </p>
      {devices.map((d) => (
        <button
          key={d.deviceId}
          type="button"
          onClick={() => onSelect(d.deviceId)}
          className={cn(
            "w-full h-11 px-3 rounded-lg flex items-center gap-2 text-sm text-left transition-colors",
            d.deviceId === selectedId ? "text-primary" : "text-foreground hover:bg-muted",
          )}
        >
          <Check className={cn("h-4 w-4 shrink-0", d.deviceId === selectedId ? "opacity-100" : "opacity-0")} />
          <span className="flex-1 truncate">{d.label}</span>
        </button>
      ))}
    </div>
  );
}

/** «Salir», rojo y siempre al final (02/12/2026, como Zoom). Si soy anfitrión
 *  abre un menú chico: «Finalizar reunión para todos» (rojo) o «Salir de la
 *  reunión». Si no, sale directo. Funciona igual en la barra, el teléfono y la mini. */
function BotonSalir({ onLeave, onEndForAll, label, className, children, testId }: {
  onLeave: () => void; onEndForAll?: () => void; label: string; className: string; children: React.ReactNode; testId?: string;
}) {
  const { t } = useLanguage();
  const [abierto, setAbierto] = useState(false);
  const boton = (
    <button
      type="button"
      onClick={onEndForAll ? undefined : onLeave}
      title={label}
      aria-label={label}
      aria-haspopup={onEndForAll ? "menu" : undefined}
      data-boton-salir
      data-testid={testId}
      className={className}
    >
      {children}
    </button>
  );
  if (!onEndForAll) return boton;
  return (
    <Popover open={abierto} onOpenChange={setAbierto}>
      <PopoverTrigger asChild>{boton}</PopoverTrigger>
      {/* z-[200]: por encima del Hub (z-120) y de la ventanita (z-150). */}
      <PopoverContent side="top" align="end" sideOffset={8} className="z-[200] w-64 p-1.5 bg-background border-border" role="menu">
        <button
          type="button"
          role="menuitem"
          data-finalizar-para-todos
          onClick={() => { setAbierto(false); onEndForAll(); }}
          className="w-full h-10 px-3 rounded-lg bg-destructive text-left text-sm font-medium text-white hover:bg-destructive/90"
        >
          {t("messenger.zoom.finalizarParaTodos")}
        </button>
        <button
          type="button"
          role="menuitem"
          data-salir-de-la-reunion
          onClick={() => { setAbierto(false); onLeave(); }}
          className="mt-1 w-full h-10 px-3 rounded-lg text-left text-sm text-foreground hover:bg-muted"
        >
          {t("messenger.zoom.salirDeLaReunion")}
        </button>
      </PopoverContent>
    </Popover>
  );
}

/** Un botón de la barra como Zoom: ícono arriba y su nombre chico abajo, con
 *  ANCHO FIJO — cambiar de «Silenciar» a «Activar audio» no mueve a nadie. */
const BOTON_ZOOM = "relative flex h-14 w-[84px] shrink-0 flex-col items-center justify-center gap-1 rounded-lg text-[11px] leading-none transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
function BotonZoom({ icon: Icon, label, title, onClick, className, iconClass, badge, pressed, busy }: {
  icon: React.ElementType; label: string; title?: string; onClick: () => void; className?: string; iconClass?: string;
  badge?: React.ReactNode; pressed?: boolean; busy?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title ?? label}
      aria-label={title ?? label}
      aria-pressed={pressed}
      aria-busy={busy || undefined}
      className={cn(BOTON_ZOOM, "text-foreground", className)}
    >
      <span className="relative">
        <Icon className={cn("h-5 w-5", iconClass)} />
        {badge}
      </span>
      <span className="max-w-full truncate px-0.5 tracking-tight text-muted-foreground">{label}</span>
    </button>
  );
}

export default function CallControls({
  isMicOn, isCamOn, isScreenSharing, preparandoPantalla = false, isHandRaised, isChatOpen, unreadChatCount, isParticipantsOpen,
  currentAudioInputId, currentAudioOutputId, currentVideoInputId,
  onToggleMic, estadoNC, ncActivada, onToggleCancelacionRuido, onToggleCam, onToggleScreenShare, onToggleHand,
  onToggleChat, onToggleParticipants,
  onSendReaction, onLeave,
  onAudioInputChange, onAudioOutputChange, onVideoInputChange,
  onOpenVideoSettings, onOpenMetrics, onOpenAdjustView, hideScreenShare, hideLeaveButton, leaveLabel, leaveIcon, compact, tactil, controlesExtra,
  micEnCamino, sinFondos, telefono, cantidadDePersonas,
  backgroundEffect, onToggleBlurBackground, onElegirNivelBlur, flechas, miniaturaDeEscritorio, onVolverGrande, onEndForAll,
}: CallControlsProps) {
  const { t } = useLanguage();
  const [audioPopoverOpen, setAudioPopoverOpen] = useState(false);
  const [videoPopoverOpen, setVideoPopoverOpen] = useState(false);
  // El menú del teléfono también tiene que disparar la consulta de
  // dispositivos: si no, sus listas salen VACÍAS. `useDevices` solo enumera
  // cuando algún panel se abre, y en modo compacto los dos popovers viejos no
  // existen — así que sin esto el menú mostraría "Girar cámara" nunca y las
  // listas en blanco. Lo encontró un test, no una lectura.
  const [menuAbierto, setMenuAbierto] = useState(false);
  const devices = useDevices(audioPopoverOpen || videoPopoverOpen || menuAbierto);

  // Se mide una vez: el navegador no adquiere la capacidad a mitad de llamada.
  const [puedeCompartir] = useState(puedeCompartirPantalla);

  // Elegir algo cierra el menú: en un teléfono ocupa media pantalla, y dejarlo
  // abierto tapa justamente el video que se acaba de ir a ajustar.
  const cerrarY = (fn?: () => void) => () => { setMenuAbierto(false); fn?.(); };

  const camaras = devices.videoInputs;
  const girarCamara = () => {
    if (camaras.length < 2) return;
    const i = camaras.findIndex((d) => d.deviceId === currentVideoInputId);
    // Sin cámara elegida se asume que está la primera (es la que abre el
    // navegador por defecto), así que la siguiente es la de índice 1.
    const siguiente = i < 0 ? 1 : (i + 1) % camaras.length;
    onVideoInputChange(camaras[siguiente].deviceId);
  };

  const btnSize = compact ? (tactil ? cn("h-9 w-9", ZONA_TACTIL) : "h-8 w-8") : "h-11 w-11";
  // Las flechitas de micrófono y cámara (dispositivo y fondo borroso) se ven
  // siempre, también con la barra achicada; solo se esconden en la ventanita
  // flotante y el PiP, que son demasiado chicos (Alvaro, 19/11/2026: «no me
  // salen las flechitas»).
  const conFlechas = flechas ?? !compact;
  const altoFlecha = compact ? (tactil ? cn("h-9", ZONA_TACTIL_ALTA) : "h-8") : "h-11";
  const anchoBoton = compact ? (tactil ? "w-9" : "w-8") : "w-11";
  const iconSize = compact && !tactil ? "h-3.5 w-3.5" : "h-[18px] w-[18px]";

  const botonDePantalla = !hideScreenShare && (
    <ControlBtn
      icon={preparandoPantalla ? Loader2 : isScreenSharing ? MonitorOff : Monitor}
      active={isScreenSharing || undefined}
      onClick={onToggleScreenShare}
      // Si la captura no está disponible, el mismo botón explica el motivo.
      label={t(preparandoPantalla ? "messenger.zoom.preparando" : "messenger.call.compartirPantalla")}
      className={cn(!puedeCompartir && "opacity-60", preparandoPantalla && "[&_svg]:animate-spin")}
      compact={compact || miniaturaDeEscritorio}
      tactil={tactil}
    />
  );

  const enTelefono = !miniaturaDeEscritorio && (telefono ?? esTelefono());
  if (enTelefono) {
    const LeaveIcon = leaveIcon ?? PhoneOff;
    // Elegir algo en la hoja la cierra: arriba quedó el video que se fue a ajustar.
    const elegir = (fn?: () => void) => () => { setMenuAbierto(false); fn?.(); };
    const sinLeer = !isChatOpen ? unreadChatCount : 0;
    // Redondos de 52 px; apretar se nota sin hover (se achica un poco).
    const redondo = "h-[52px] w-[52px] rounded-full flex items-center justify-center transition-[transform,background-color] duration-150 active:scale-95 select-none";
    const prendido = "bg-card text-foreground ring-1 ring-border/70 active:bg-muted";
    // Apagado en rojo suave (fondo tenue, ícono rojo): se distingue de un
    // vistazo del botón de colgar, que es el único rojo lleno.
    const apagado = "bg-destructive/15 text-destructive ring-1 ring-destructive/40 active:bg-destructive/25";
    return (
      <div data-barra-telefono className="w-full shrink-0 flex justify-center bg-background px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onToggleMic}
            title={t("messenger.call.microfono")}
            aria-label={t("messenger.call.microfono")}
            aria-pressed={isMicOn}
            aria-busy={micEnCamino || undefined}
            className={cn(redondo, isMicOn ? prendido : apagado, micEnCamino && "opacity-80")}
          >
            {isMicOn ? <Mic className="h-[22px] w-[22px]" /> : <MicOff className="h-[22px] w-[22px]" />}
          </button>
          <button
            type="button"
            onClick={onToggleCam}
            title={t("messenger.input.camara")}
            aria-label={t("messenger.input.camara")}
            aria-pressed={isCamOn}
            className={cn(redondo, isCamOn ? prendido : apagado)}
          >
            {isCamOn ? <VideoIcon className="h-[22px] w-[22px]" /> : <VideoOff className="h-[22px] w-[22px]" />}
          </button>
          <HojaPrimitive.Root open={menuAbierto} onOpenChange={setMenuAbierto}>
            <HojaPrimitive.Trigger asChild>
              <button
                type="button"
                title={t("messenger.call.masOpciones")}
                aria-label={t("messenger.call.masOpciones")}
                className={cn(redondo, "relative", isHandRaised || isChatOpen || isParticipantsOpen ? "bg-primary/20 text-primary ring-1 ring-primary/40" : prendido)}
              >
                <MoreHorizontal className="h-[22px] w-[22px]" />
                {sinLeer > 0 && (
                  <span data-badge-chat className="absolute -top-1 -right-1 min-w-[20px] h-5 rounded-full bg-destructive px-1 text-[11px] font-semibold leading-5 text-white text-center ring-2 ring-background">
                    {sinLeer > 99 ? "99+" : sinLeer}
                  </span>
                )}
                {/* Solo el número del chat (28/11/2026, Alvaro: dos numeritos en «Más» se
                    veían cargados). Cuántas personas hay se ve en la hoja. */}
              </button>
            </HojaPrimitive.Trigger>
            <HojaPrimitive.Portal>
              {/* z-[200]: por encima del Supervisor Hub (z-120) y de la
                  ventanita de llamada (z-150), igual que los otros menús. */}
              <HojaPrimitive.Overlay className="fixed inset-0 z-[200] bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
              <HojaPrimitive.Content
                aria-describedby={undefined}
                className="fixed inset-x-0 bottom-0 z-[201] max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-3xl border-t border-border bg-background px-3 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom"
              >
                <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-muted-foreground/30" aria-hidden />
                <HojaPrimitive.Title className="sr-only">{t("messenger.call.masOpciones")}</HojaPrimitive.Title>
                {/* Reacciones: una fila de caritas grandes; tocar una la manda. */}
                <div className="mb-1 grid grid-cols-8 px-1" aria-label={t("messenger.call.reacciones")} role="group">
                  {REACTIONS.map((emoji) => (
                    <button key={emoji} type="button" onClick={elegir(() => onSendReaction(emoji))}
                      className="h-11 w-full rounded-full text-2xl active:scale-90 active:bg-muted transition-transform">
                      {emoji}
                    </button>
                  ))}
                </div>
                <div className="h-px bg-border my-1" />
                {!hideScreenShare && puedeCompartir && (
                  <FilaHoja icon={isScreenSharing ? MonitorOff : Monitor} activa={isScreenSharing}
                    label={t(isScreenSharing ? "messenger.call.dejarDeCompartir" : "messenger.call.compartirPantalla")}
                    onClick={elegir(onToggleScreenShare)} />
                )}
                <FilaHoja icon={Hand} activa={isHandRaised}
                  label={t(isHandRaised ? "messenger.call.bajarMano" : "messenger.call.levantarMano")} onClick={elegir(onToggleHand)} />
                <FilaHoja icon={Users} activa={isParticipantsOpen} label={t("messenger.call.participantes")}
                  extra={cantidadDePersonas != null ? String(cantidadDePersonas) : undefined} onClick={elegir(onToggleParticipants)} />
                <FilaHoja icon={MessageSquare} activa={isChatOpen} label={t("messenger.call.chat")}
                  extra={sinLeer > 0 ? String(sinLeer) : undefined} extraAviso onClick={elegir(onToggleChat)} />
                {camaras.length > 1 && (
                  <FilaHoja icon={SwitchCamera} label={t("messenger.call.girarCamara")} onClick={elegir(girarCamara)} />
                )}
                {onOpenAdjustView && (
                  <FilaHoja icon={LayoutGrid} label={t("messenger.call.ajustarVista")} onClick={elegir(onOpenAdjustView)} />
                )}
                <FilaHoja icon={Info} label={t("messenger.call.metricas")} onClick={elegir(onOpenMetrics)} />
                {!sinFondos && (
                  <>
                    <FilaHoja icon={Cloud} activa={esBlur(backgroundEffect)} label={t("messenger.call.difuminarFondo")} onClick={elegir(onToggleBlurBackground)} />
                    <FilaHoja icon={Sparkles} label={t("messenger.call.fondosYEfectos")} onClick={elegir(onOpenVideoSettings)} />
                  </>
                )}
                {estadoNC && <NotaCancelacionRuido estado={estadoNC} activada={ncActivada} onToggle={onToggleCancelacionRuido} className="my-1" />}
                {controlesExtra && <div className="flex flex-wrap items-center gap-2 px-2 py-2">{controlesExtra}</div>}
                <div className="h-px bg-border my-1" />
                <p className="px-3 pt-1 text-xs text-muted-foreground">{t("messenger.call.dispositivos")}</p>
                <GrupoDispositivos titulo={t("messenger.input.camara")} icon={VideoIcon} devices={camaras}
                  selectedId={currentVideoInputId} onSelect={(id) => elegir(() => onVideoInputChange(id))()} />
                <GrupoDispositivos titulo={t("messenger.call.microfono")} icon={Mic} devices={devices.audioInputs}
                  selectedId={currentAudioInputId} onSelect={(id) => elegir(() => onAudioInputChange(id))()} />
                <GrupoDispositivos titulo={t("messenger.call.altavoz")} icon={Volume2} devices={devices.audioOutputs}
                  selectedId={currentAudioOutputId} onSelect={(id) => elegir(() => onAudioOutputChange(id))()} />
              </HojaPrimitive.Content>
            </HojaPrimitive.Portal>
          </HojaPrimitive.Root>
          {/* «Salir» rojo al final, como en el computador (02/12/2026). */}
          {!hideLeaveButton && (
            <BotonSalir
              onLeave={onLeave}
              onEndForAll={onEndForAll}
              label={leaveLabel || t("messenger.zoom.salir")}
              className={cn(redondo, "w-[68px] bg-destructive text-white active:bg-destructive/85")}
            >
              <LeaveIcon className="h-[22px] w-[22px]" />
            </BotonSalir>
          )}
        </div>
      </div>
    );
  }

  // La mini (Alvaro, 01/12/2026: «sin botones de más»): encima del video, abajo
  // al centro. Desde el 07/12/2026 (preguntas y respuestas): micrófono, cámara,
  // compartir pantalla, volver a la grande y «Salir».
  if (miniaturaDeEscritorio) {
    const LeaveIcon = leaveIcon ?? PhoneOff;
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-1.5 z-20 flex items-center justify-center gap-1.5" data-testid="controles-mini">
        <ControlBtn icon={isMicOn ? Mic : MicOff} active={isMicOn} onClick={onToggleMic} label={t("messenger.call.microfono")} compact className={cn("pointer-events-auto shadow-md", micEnCamino && "opacity-80")} />
        <ControlBtn icon={isCamOn ? VideoIcon : VideoOff} active={isCamOn} onClick={onToggleCam} label={t("messenger.input.camara")} compact className="pointer-events-auto shadow-md" />
        {!hideScreenShare && (
          <ControlBtn
            icon={isScreenSharing ? MonitorOff : Monitor}
            active={!isScreenSharing}
            onClick={onToggleScreenShare}
            label={t(isScreenSharing ? "messenger.call.dejarDeCompartir" : "messenger.call.compartirPantalla")}
            compact
            className="pointer-events-auto shadow-md"
          />
        )}
        {onVolverGrande && (
          <ControlBtn icon={Maximize2} active onClick={onVolverGrande} label={t("messenger.miniatura.volverGrande")} compact className="pointer-events-auto shadow-md" />
        )}
        {!hideLeaveButton && (
          <BotonSalir
            onLeave={onLeave}
            onEndForAll={onEndForAll}
            label={leaveLabel || t("messenger.zoom.salir")}
            className="pointer-events-auto flex h-8 w-12 items-center justify-center rounded-full bg-destructive text-destructive-foreground shadow-md hover:bg-destructive/90"
          >
            <LeaveIcon className="h-4 w-4" aria-hidden />
          </BotonSalir>
        )}
      </div>
    );
  }

  if (!compact) return barraComoZoom();

  // COMPACTO (la ventanita de Cowork, el Hub y ventanas angostas, con mouse):
  // los mismos controles en una fila chica, en el orden de Zoom y «Salir» al final.
  return (
    <div className="shrink-0 flex items-center bg-background py-1.5 px-2 justify-center flex-wrap">

      {/* Center controls — dentro de una consola (dock-estudio): una barra
          elevada translúcida que agrupa los controles. En compacto (el Hub
          flotante) es más chica. */}
      <div className={cn("flex items-center flex-wrap justify-center dock-estudio", compact ? "gap-1 rounded-xl px-1.5 py-1" : "gap-2 rounded-2xl px-2.5 py-2")}>
        {/* Mic — sin flechita solo en la ventanita flotante / PiP */}
        {!conFlechas ? (
          <button
            onClick={onToggleMic}
            title={t("messenger.call.microfono")}
            aria-busy={micEnCamino || undefined}
            className={cn(
              btnSize, "rounded-full flex items-center justify-center transition-colors",
              micEnCamino && "opacity-80",
              isMicOn
                ? "bg-card text-foreground hover:bg-muted"
                : "bg-destructive text-white hover:bg-destructive/90"
            )}
          >
            {isMicOn ? <Mic className={iconSize} /> : <MicOff className={iconSize} />}
          </button>
        ) : (
          <div className="flex items-center">
            <Popover open={audioPopoverOpen} onOpenChange={setAudioPopoverOpen}>
              <PopoverTrigger asChild>
                <button className={cn(
                  altoFlecha, "w-8 rounded-l-lg flex items-center justify-center transition-colors border-r",
                  isMicOn
                    ? "bg-card text-muted-foreground hover:bg-muted border-border"
                    : "bg-destructive/85 text-white hover:bg-destructive/80 border-destructive/90"
                )}>
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent side="top" className="z-[200] w-auto p-2.5 bg-background border-border" align="center">
                <div className="flex items-center gap-2">
                  <DevicePill icon={Mic} tipo="micrófono" devices={devices.audioInputs} selectedId={currentAudioInputId || ""} onSelect={onAudioInputChange} onPedirPermiso={() => devices.pedirPermiso("audio")} pidiendo={devices.pidiendo} />
                  <DevicePill icon={Volume2} tipo="altavoz" devices={devices.audioOutputs} selectedId={currentAudioOutputId || ""} onSelect={onAudioOutputChange} onPedirPermiso={() => devices.pedirPermiso("audio")} pidiendo={devices.pidiendo} />
                </div>
                {/* La cancelación de ruido va junto al micro, que es donde uno la
                    busca. Desde el 19/11/2026, con interruptor. */}
                {estadoNC && <NotaCancelacionRuido estado={estadoNC} activada={ncActivada} onToggle={onToggleCancelacionRuido} className="mt-2" />}
              </PopoverContent>
            </Popover>
            <button
              onClick={onToggleMic}
              title={t("messenger.call.microfono")}
              aria-busy={micEnCamino || undefined}
              className={cn(
                altoFlecha, anchoBoton, "rounded-r-lg flex items-center justify-center transition-colors",
                micEnCamino && "opacity-80",
                isMicOn
                  ? "bg-card text-foreground hover:bg-muted"
                  : "bg-destructive text-white hover:bg-destructive/90"
              )}
            >
              {isMicOn ? <Mic className={iconSize} /> : <MicOff className={iconSize} />}
            </button>
          </div>
        )}

        {/* Cam — sin flechita solo en la ventanita flotante / PiP */}
        {!conFlechas ? (
          <button
            onClick={onToggleCam}
            title={t("messenger.input.camara")}
            className={cn(
              btnSize, "rounded-full flex items-center justify-center transition-colors",
              isCamOn
                ? "bg-card text-foreground hover:bg-muted"
                : "bg-destructive text-white hover:bg-destructive/90"
            )}
          >
            {isCamOn ? <VideoIcon className={iconSize} /> : <VideoOff className={iconSize} />}
          </button>
        ) : (
          <div className="flex items-center">
            <Popover open={videoPopoverOpen} onOpenChange={setVideoPopoverOpen}>
              <PopoverTrigger asChild>
                <button className={cn(
                  altoFlecha, "w-8 rounded-l-lg flex items-center justify-center transition-colors border-r",
                  isCamOn
                    ? "bg-card text-muted-foreground hover:bg-muted border-border"
                    : "bg-destructive/85 text-white hover:bg-destructive/80 border-destructive/90"
                )}>
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent side="top" className="z-[200] w-auto p-2.5 bg-background border-border" align="center">
                <div className="flex items-center gap-2">
                  <DevicePill icon={VideoIcon} tipo="cámara" devices={devices.videoInputs} selectedId={currentVideoInputId || ""} onSelect={onVideoInputChange} onPedirPermiso={() => devices.pedirPermiso("video")} pidiendo={devices.pidiendo} />
                  {!sinFondos && (<>
                  <button
                    onClick={() => { setVideoPopoverOpen(false); onToggleBlurBackground?.(); }}
                    title={t("messenger.call.difuminarFondo")}
                    className={cn(
                      "h-8 px-3 rounded-full flex items-center gap-1.5 text-xs transition-colors",
                      esBlur(backgroundEffect)
                        ? "bg-primary/20 text-primary hover:bg-primary/25"
                        : "bg-card text-foreground hover:bg-muted"
                    )}
                  >
                    <Cloud className="h-3.5 w-3.5" />
                    <span>{t("messenger.call.fondoDifuminado")}</span>
                  </button>
                  {onElegirNivelBlur && (
                    <NivelesDeBlur backgroundEffect={backgroundEffect} onElegir={onElegirNivelBlur} />
                  )}
                  <button
                    onClick={() => { setVideoPopoverOpen(false); onOpenVideoSettings(); }}
                    title={t("messenger.call.fondosYEfectos")}
                    className="h-8 px-3 rounded-full flex items-center gap-1.5 text-xs bg-card text-foreground hover:bg-muted transition-colors"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{t("messenger.call.fondosYEfectos")}</span>
                  </button>
                  </>)}
                </div>
              </PopoverContent>
            </Popover>
            <button
              onClick={onToggleCam}
              title={t("messenger.input.camara")}
              className={cn(
                altoFlecha, anchoBoton, "rounded-r-lg flex items-center justify-center transition-colors",
                isCamOn
                  ? "bg-card text-foreground hover:bg-muted"
                  : "bg-destructive text-white hover:bg-destructive/90"
              )}
            >
              {isCamOn ? <VideoIcon className={iconSize} /> : <VideoOff className={iconSize} />}
            </button>
          </div>
        )}

        {botonDePantalla}

        {/* Reactions — el z-[200] del content NO es decorativo: sin él el menú
            se dibuja detrás del Supervisor Hub (z-120) y de la ventanita de
            llamada (z-150), y parece que el botón no hace nada. Fue justo así
            como se reportó. Lo mismo vale para los demás menús de la llamada. */}
        <Popover>
          <PopoverTrigger asChild>
            <button title={t("messenger.call.reacciones")} className={cn(
              "rounded-full flex items-center justify-center bg-card text-foreground hover:bg-muted transition-colors",
              compact ? (tactil ? cn("h-9 w-9", ZONA_TACTIL) : "h-8 w-8") : "h-11 w-11"
            )}>
              <Smile className={compact && !tactil ? "h-3.5 w-3.5" : "h-[18px] w-[18px]"} />
            </button>
          </PopoverTrigger>
          <PopoverContent side="top" className="z-[200] w-auto p-2 bg-card border-border" align="center">
            <div className="flex gap-1">
              {REACTIONS.map((emoji) => (
                <button key={emoji} onClick={() => onSendReaction(emoji)} className={cn("hover:scale-125 transition-transform rounded-full hover:bg-muted", compact ? "text-base p-1" : "text-xl p-1.5")}>
                  {emoji}
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>

        <ControlBtn icon={Hand} active={isHandRaised ? true : undefined} onClick={onToggleHand} label={t("messenger.call.levantarMano")} badge={isHandRaised} compact={compact} tactil={tactil} />

        {/* Panel toggles — inline in compact, right-aligned otherwise */}
        {compact && (
          <>
            {tactil ? (
              <Popover open={menuAbierto} onOpenChange={setMenuAbierto}>
                <PopoverTrigger asChild>
                  <button
                    title={t("messenger.call.masOpciones")}
                    className={cn(
                      "rounded-full flex items-center justify-center transition-colors",
                      "h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-card", ZONA_TACTIL_ANCHA,
                    )}
                  >
                    <MoreVertical className="h-[18px] w-[18px]" />
                  </button>
                </PopoverTrigger>
                {/* z-[200]: adentro del Supervisor Hub (z-120) y de la ventanita
                    de llamada (z-150), un menú con el z-50 de shadcn se dibuja
                    DETRÁS del panel y parece un botón muerto.
                    El tope de alto es necesario de verdad: con dos cámaras, dos
                    micrófonos y tres salidas el contenido pasa los 630px y arriba
                    de la fila hay ~608px. */}
                <PopoverContent
                  side="top" align="end" sideOffset={8}
                  className="z-[200] w-[min(320px,90vw)] max-h-[70vh] overflow-y-auto overscroll-contain p-1.5 bg-background border-border"
                >
                  {camaras.length > 1 && (
                    <FilaMenu icon={SwitchCamera} label={t("messenger.call.girarCamara")} onClick={cerrarY(girarCamara)} />
                  )}
                  <GrupoDispositivos titulo={t("messenger.input.camara")} icon={VideoIcon} devices={camaras}
                    selectedId={currentVideoInputId} onSelect={(id) => cerrarY(() => onVideoInputChange(id))()} />
                  <GrupoDispositivos titulo={t("messenger.call.microfono")} icon={Mic} devices={devices.audioInputs}
                    selectedId={currentAudioInputId} onSelect={(id) => cerrarY(() => onAudioInputChange(id))()} />
                  <GrupoDispositivos titulo={t("messenger.call.altavoz")} icon={Volume2} devices={devices.audioOutputs}
                    selectedId={currentAudioOutputId} onSelect={(id) => cerrarY(() => onAudioOutputChange(id))()} />
                  <div className="h-px bg-border my-1" />
                  {estadoNC && <NotaCancelacionRuido estado={estadoNC} activada={ncActivada} onToggle={onToggleCancelacionRuido} className="my-1" />}
                  {!sinFondos && (<>
                  <FilaMenu icon={Cloud} label={t("messenger.call.difuminarFondo")}
                    activa={esBlur(backgroundEffect)}
                    onClick={cerrarY(onToggleBlurBackground)} />
                  {onElegirNivelBlur && (
                    <NivelesDeBlur backgroundEffect={backgroundEffect} onElegir={onElegirNivelBlur} className="ml-10 mb-1 w-fit" />
                  )}
                  <FilaMenu icon={Sparkles} label={t("messenger.call.fondosYEfectos")} onClick={cerrarY(onOpenVideoSettings)} />
                  </>)}
                  {onOpenAdjustView && (
                    <FilaMenu icon={LayoutGrid} label={t("messenger.call.ajustarVista")} onClick={cerrarY(onOpenAdjustView)} />
                  )}
                  <FilaMenu icon={Info} label={t("messenger.call.metricas")} onClick={cerrarY(onOpenMetrics)} />
                </PopoverContent>
              </Popover>
            ) : (
              <PanelBtn icon={Info} onClick={onOpenMetrics} label={t("messenger.call.metricas")} compact tactil={tactil} />
            )}
            <PanelBtn icon={Users} active={isParticipantsOpen} onClick={onToggleParticipants} label={t("messenger.call.participantes")} compact tactil={tactil} />
            <PanelBtn icon={MessageSquare} active={isChatOpen} onClick={onToggleChat} label={t("messenger.call.chat")} badge={!isChatOpen ? unreadChatCount : undefined} compact tactil={tactil} />
            {controlesExtra}
          </>
        )}

        {/* «Salir» rojo, siempre al final (02/12/2026, como Zoom). */}
        {!hideLeaveButton && (() => {
          const LeaveIcon = leaveIcon ?? PhoneOff;
          return (
            <BotonSalir
              onLeave={onLeave}
              onEndForAll={onEndForAll}
              label={leaveLabel || t("messenger.zoom.salir")}
              className={cn(
                "rounded-full bg-destructive text-white hover:bg-destructive/90 transition-colors flex items-center justify-center",
                tactil ? cn("h-9 w-12", ZONA_TACTIL) : "h-8 w-12",
              )}
            >
              <LeaveIcon className={tactil ? "h-4 w-4" : "h-3.5 w-3.5"} />
            </BotonSalir>
          );
        })()}
      </div>
    </div>
  );

  // LA BARRA COMO ZOOM (Alvaro, 02/12/2026: «los botones se expanden raro y
  // nadie sabe hacer nada — no sigue los parámetros de Zoom»). UNA fila abajo,
  // en el orden de Zoom y con el nombre bajo cada ícono:
  //   Silenciar ^ · Detener video ^ | Participantes · Chat · Compartir (verde) ·
  //   Grabar (si se puede) · Más | Salir (rojo, al final).
  // Ancho fijo por botón: nada se agranda, se achica ni cambia de lugar. Lo raro
  // (reacciones, mano, métricas, fondos, ajustar vista) va en «Más».
  function barraComoZoom() {
    const LeaveIcon = leaveIcon ?? PhoneOff;
    const flechita = "absolute right-1.5 top-1.5 z-10 flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground";
    return (
      // Izquierda · centro · derecha con dos huecos que ceden: en una ventana
      // angosta nada se encima, solo se acercan.
      <div data-barra-zoom className="flex shrink-0 items-center bg-background px-3 py-1">
        <div className="flex shrink-0 items-center">
          {/* Micrófono con su ^ para elegir el aparato (como Zoom). */}
          <div className="relative">
            <BotonZoom
              icon={isMicOn ? Mic : MicOff}
              label={t(isMicOn ? "messenger.zoom.silenciar" : "messenger.zoom.activarAudio")}
              title={t("messenger.call.microfono")}
              onClick={onToggleMic}
              pressed={isMicOn}
              busy={micEnCamino}
              className={cn(!isMicOn && "text-destructive", micEnCamino && "opacity-80")}
            />
            <Popover open={audioPopoverOpen} onOpenChange={setAudioPopoverOpen}>
              <PopoverTrigger asChild>
                <button type="button" className={flechita} title={t("messenger.zoom.elegirMicrofono")} aria-label={t("messenger.zoom.elegirMicrofono")}>
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent side="top" className="z-[200] w-auto p-2.5 bg-background border-border" align="start">
                <div className="flex items-center gap-2">
                  <DevicePill icon={Mic} tipo="micrófono" devices={devices.audioInputs} selectedId={currentAudioInputId || ""} onSelect={onAudioInputChange} onPedirPermiso={() => devices.pedirPermiso("audio")} pidiendo={devices.pidiendo} />
                  <DevicePill icon={Volume2} tipo="altavoz" devices={devices.audioOutputs} selectedId={currentAudioOutputId || ""} onSelect={onAudioOutputChange} onPedirPermiso={() => devices.pedirPermiso("audio")} pidiendo={devices.pidiendo} />
                </div>
                {estadoNC && <NotaCancelacionRuido estado={estadoNC} activada={ncActivada} onToggle={onToggleCancelacionRuido} className="mt-2" />}
              </PopoverContent>
            </Popover>
          </div>
          {/* Cámara con su ^ (aparato y fondo). */}
          <div className="relative">
            <BotonZoom
              icon={isCamOn ? VideoIcon : VideoOff}
              label={t(isCamOn ? "messenger.zoom.detenerVideo" : "messenger.zoom.iniciarVideo")}
              title={t("messenger.input.camara")}
              onClick={onToggleCam}
              pressed={isCamOn}
              className={cn(!isCamOn && "text-destructive")}
            />
            <Popover open={videoPopoverOpen} onOpenChange={setVideoPopoverOpen}>
              <PopoverTrigger asChild>
                <button type="button" className={flechita} title={t("messenger.zoom.elegirCamara")} aria-label={t("messenger.zoom.elegirCamara")}>
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent side="top" className="z-[200] w-auto p-2.5 bg-background border-border" align="start">
                <div className="flex items-center gap-2">
                  <DevicePill icon={VideoIcon} tipo="cámara" devices={devices.videoInputs} selectedId={currentVideoInputId || ""} onSelect={onVideoInputChange} onPedirPermiso={() => devices.pedirPermiso("video")} pidiendo={devices.pidiendo} />
                  {!sinFondos && (
                    <>
                      <button
                        type="button"
                        onClick={() => { setVideoPopoverOpen(false); onToggleBlurBackground?.(); }}
                        title={t("messenger.call.difuminarFondo")}
                        className={cn(
                          "h-8 px-3 rounded-full flex items-center gap-1.5 text-xs transition-colors",
                          esBlur(backgroundEffect) ? "bg-primary/20 text-primary hover:bg-primary/25" : "bg-card text-foreground hover:bg-muted",
                        )}
                      >
                        <Cloud className="h-3.5 w-3.5" />
                        <span>{t("messenger.call.fondoDifuminado")}</span>
                      </button>
                      {onElegirNivelBlur && <NivelesDeBlur backgroundEffect={backgroundEffect} onElegir={onElegirNivelBlur} />}
                      <button
                        type="button"
                        onClick={() => { setVideoPopoverOpen(false); onOpenVideoSettings(); }}
                        title={t("messenger.call.fondosYEfectos")}
                        className="h-8 px-3 rounded-full flex items-center gap-1.5 text-xs bg-card text-foreground hover:bg-muted transition-colors"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>{t("messenger.call.fondosYEfectos")}</span>
                      </button>
                    </>
                  )}
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>

        <div className="min-w-2 flex-1" aria-hidden />
        <div className="flex shrink-0 items-center">
          <BotonZoom
            icon={Users}
            label={t("messenger.call.participantes")}
            onClick={onToggleParticipants}
            pressed={isParticipantsOpen}
            className={cn(isParticipantsOpen && "bg-primary/15 text-primary")}
            badge={cantidadDePersonas != null && cantidadDePersonas > 0 ? (
              <span data-cuantas-personas className="absolute -right-3 -top-1.5 min-w-[16px] rounded-full bg-muted px-1 text-[10px] font-semibold leading-4 text-foreground">{cantidadDePersonas}</span>
            ) : undefined}
          />
          <BotonZoom
            icon={MessageSquare}
            label={t("messenger.call.chat")}
            onClick={onToggleChat}
            pressed={isChatOpen}
            className={cn(isChatOpen && "bg-primary/15 text-primary")}
            badge={!isChatOpen && unreadChatCount > 0 ? (
              <span data-badge-chat className="absolute -right-3 -top-1.5 min-w-[16px] rounded-full bg-destructive px-1 text-[10px] font-bold leading-4 text-white">{unreadChatCount > 99 ? "99+" : unreadChatCount}</span>
            ) : undefined}
          />
          {!hideScreenShare && (
            <BotonZoom
              // «Preparando…» al instante (Alvaro, 03/12/2026: «parece como si se
              // hubiera trabado»): el diálogo del sistema y la captura tardan.
              icon={preparandoPantalla ? Loader2 : isScreenSharing ? MonitorOff : Monitor}
              label={t(preparandoPantalla ? "messenger.zoom.preparando" : isScreenSharing ? "messenger.zoom.detener" : "messenger.zoom.compartir")}
              title={t(isScreenSharing ? "messenger.call.dejarDeCompartir" : "messenger.call.compartirPantalla")}
              onClick={onToggleScreenShare}
              pressed={isScreenSharing}
              busy={preparandoPantalla}
              // Verde como en Zoom; compartiendo, rojo para dejar de hacerlo.
              iconClass={preparandoPantalla ? "animate-spin text-success" : isScreenSharing ? "text-destructive" : "text-success"}
              className={puedeCompartir ? undefined : "opacity-60"}
            />
          )}
          {controlesExtra && <div className="flex items-center gap-1 px-1">{controlesExtra}</div>}
          <Popover open={menuAbierto} onOpenChange={setMenuAbierto}>
            <PopoverTrigger asChild>
              <button type="button" title={t("messenger.call.masOpciones")} aria-label={t("messenger.call.masOpciones")} className={cn(BOTON_ZOOM, "text-foreground", isHandRaised && "text-primary")}>
                <span className="relative">
                  <MoreHorizontal className="h-5 w-5" />
                  {isHandRaised && <span className="absolute -right-2.5 -top-2 text-xs" aria-hidden>✋</span>}
                </span>
                <span className="max-w-full truncate px-0.5 tracking-tight text-muted-foreground">{t("messenger.zoom.mas")}</span>
              </button>
            </PopoverTrigger>
            <PopoverContent side="top" align="center" sideOffset={8} className="z-[200] w-[min(300px,90vw)] max-h-[70vh] overflow-y-auto overscroll-contain p-1.5 bg-background border-border">
              {/* Reacciones: una fila de caritas; tocar una la manda. */}
              <div className="mb-1 grid grid-cols-8" role="group" aria-label={t("messenger.call.reacciones")}>
                {REACTIONS.map((emoji) => (
                  <button key={emoji} type="button" onClick={cerrarY(() => onSendReaction(emoji))} className="h-9 rounded-full text-xl hover:scale-110 hover:bg-muted transition-transform">
                    {emoji}
                  </button>
                ))}
              </div>
              <div className="h-px bg-border my-1" />
              <FilaMenu icon={Hand} activa={isHandRaised} label={t(isHandRaised ? "messenger.call.bajarMano" : "messenger.call.levantarMano")} onClick={cerrarY(onToggleHand)} />
              {onOpenAdjustView && <FilaMenu icon={LayoutGrid} label={t("messenger.call.ajustarVista")} onClick={cerrarY(onOpenAdjustView)} />}
              {!sinFondos && <FilaMenu icon={Sparkles} label={t("messenger.call.fondosYEfectos")} onClick={cerrarY(onOpenVideoSettings)} />}
              <FilaMenu icon={Info} label={t("messenger.call.metricas")} onClick={cerrarY(onOpenMetrics)} />
            </PopoverContent>
          </Popover>
        </div>

        <div className="min-w-2 flex-1" aria-hidden />
        <div className="flex shrink-0 items-center">
          {!hideLeaveButton && (
            <BotonSalir
              onLeave={onLeave}
              onEndForAll={onEndForAll}
              label={leaveLabel || t("messenger.zoom.salir")}
              className="flex h-9 max-w-[220px] items-center gap-2 rounded-lg bg-destructive px-4 text-sm font-semibold text-white transition-colors hover:bg-destructive/90"
            >
              <LeaveIcon className="h-4 w-4 shrink-0" aria-hidden />
              <span className="truncate">{leaveLabel || t("messenger.zoom.salir")}</span>
            </BotonSalir>
          )}
        </div>
      </div>
    );
  }
}
