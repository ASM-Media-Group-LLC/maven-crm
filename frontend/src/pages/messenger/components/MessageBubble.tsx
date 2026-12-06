import { forwardRef, useState, useMemo, memo, useRef, useEffect, useContext } from "react";
import {
  MoreVertical, File, Reply, Copy, Edit2, Trash2, MessageSquareText, Mic, Play, Clock, RotateCw, Check, Download,
  Pin, PinOff, Star, StarOff, Info, Flag, Ban, Forward,
} from "lucide-react";
import { AbrirInfoContexto, ExtrasDelChatContexto } from "../extrasDelChat";
import { abrirBloqueo, abrirReporte, useBloqueados } from "./Moderacion";
import TextoDeNotaDeVoz from "./TextoDeNotaDeVoz";
import { descargarArchivo } from "../downloadFile";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/UserAvatar";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChatMessage, UserProfile } from "../types";
import type { DeletedMessageArchive } from "../useDeletedMessages";
import { remitenteVisible, safeFileUrl } from "../utils";
import EtiquetaApi from "./EtiquetaApi";
import { ReactionGroup } from "@/hooks/useReactions";
import { cn } from "@/lib/utils";
import ReactionPicker from "./ReactionPicker";
import ReactionsDisplay from "./ReactionsDisplay";
import ReadReceiptIndicator from "./ReadReceiptIndicator";
import ImageLightbox from "./ImageLightbox";
import { GaleriaDelChat, clasificarMedia } from "../galeriaDelChat";
import { renderTextWithMentions, linkifyText } from "./MentionAutocomplete";
import RichText from "./RichText";
import { formatTime as formatMsgTime } from "../utils";
import { useNavigate } from "react-router-dom";
import NotaDeVoz from "./NotaDeVoz";
import { useLanguage } from "@/hooks/useLanguage";
import AvisoDeLlamada, { datosDeLlamada } from "./AvisoDeLlamada";
import ReenviarDialog from "./ReenviarDialog";
import { EncuestaEnBurbuja } from "./Encuesta";
import { TarjetaDeContacto } from "./Contacto";
import VistaDeLink, { primerLink } from "./VistaDeLink";

const MAX_GRID_IMAGES = 9;

interface MessageBubbleProps {
  message: ChatMessage;
  isMe: boolean;
  chatType: string;
  profiles: Record<string, UserProfile>;
  highlight: string;
  onReply: () => void;
  onOpenProfile?: (userId: string) => void;
  /** Contenido original si el mensaje fue eliminado. Solo llega a admins (RLS). */
  deletedArchive?: DeletedMessageArchive;
  onCopy: () => void;
  onEdit: (content: string) => void;
  onDelete: () => void;
  puedeBorrar?: boolean;
  onRetry?: () => void;
  replyMessage?: ChatMessage;
  /** Clic en la cita: lleva al mensaje original en la conversación. */
  onIrALaCita?: () => void;
  showAvatar: boolean;
  showSender: boolean;
  isLastInGroup: boolean;
  /** El primero de una tanda lleva la colita de WhatsApp arriba. */
  isFirstInGroup?: boolean;
  reactions: ReactionGroup[];
  onToggleReaction: (emoji: string) => void;
  readByUsers: string[];
  deliveredByUsers: string[];
  totalParticipants: number;
  threadCount?: number;
  unreadThreadCount?: number;
  onOpenThread?: () => void;
  adjacentImages?: ChatMessage[];
  isGridLeader?: boolean;
  isPartOfGrid?: boolean;
}

/** 1 a 3 emojis y nada más (espacios aparte): se muestran grandes, como WhatsApp. */
function esSoloEmoji(texto: string): boolean {
  const t = texto.replace(/\s+/g, "");
  if (!t || t.length > 40) return false;
  if (!/^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|\u200d|\ufe0f|\u20e3)+$/u.test(t)) return false;
  const grafemas = (t.match(/\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\p{Emoji_Modifier}|\ufe0f|\u20e3|\u200d\p{Extended_Pictographic})*/gu) ?? []).length;
  return grafemas >= 1 && grafemas <= 3;
}

const MessageBubble = forwardRef<HTMLDivElement, MessageBubbleProps>(({
  puedeBorrar = false, message, isMe, chatType, profiles, highlight, onReply, onOpenProfile, deletedArchive, onCopy, onEdit, onDelete, onRetry,
  replyMessage, onIrALaCita, showAvatar, showSender, isLastInGroup, isFirstInGroup = false,
  reactions, onToggleReaction, readByUsers, deliveredByUsers, totalParticipants,
  threadCount = 0, unreadThreadCount = 0, onOpenThread,
  adjacentImages, isGridLeader, isPartOfGrid,
}, ref) => {
  const { t, language } = useLanguage();
  // Quién aparece como autor: «BLU» si vino por API (nunca la persona de la key).
  const remitente = remitenteVisible(message, profiles, t);
  const senderName = remitente.nombre;
  const esApi = remitente.esApi;
  const [lightboxOpen, setLightboxOpen] = useState(false);
  // Táctil: las acciones (reaccionar, ⋮) salen al tocar la burbuja. Siempre
  // visibles ocupaban 64 px al lado de CADA mensaje y el chat se veía atiborrado.
  const [accionesTactiles, setAccionesTactiles] = useState(false);
  // DESLIZAR PARA RESPONDER Y DOBLE TOQUE (como WhatsApp, 04/12/2026), solo con el
  // dedo: deslizar la burbuja a la derecha la deja lista para responder; dos toques
  // seguidos le ponen ❤️. Con mouse no cambia nada (doble clic sigue eligiendo texto).
  const [desliz, setDesliz] = useState(0);
  const toque = useRef<{ x: number; y: number; horizontal: boolean | null } | null>(null);
  const ultimoToque = useRef(0);
  const puedeDeslizar = !message._localStatus && message.type !== "system";
  const gestos = puedeDeslizar ? {
    onTouchStart: (e: React.TouchEvent) => {
      const p = e.touches[0];
      toque.current = { x: p.clientX, y: p.clientY, horizontal: null };
    },
    onTouchMove: (e: React.TouchEvent) => {
      const t0 = toque.current; if (!t0) return;
      const p = e.touches[0];
      const dx = p.clientX - t0.x, dy = p.clientY - t0.y;
      if (t0.horizontal === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) t0.horizontal = Math.abs(dx) > Math.abs(dy) * 1.5 && dx > 0;
      if (t0.horizontal) setDesliz(Math.max(0, Math.min(72, dx * 0.6)));
    },
    onTouchEnd: () => {
      const t0 = toque.current; toque.current = null;
      if (t0?.horizontal) {
        if (desliz >= 48) { onReply(); navigator.vibrate?.(10); }
        setDesliz(0);
        return;
      }
      if (t0 && t0.horizontal === null) {
        const ahora = Date.now();
        if (ahora - ultimoToque.current < 300) { ultimoToque.current = 0; onToggleReaction("❤️"); setAccionesTactiles(false); }
        else ultimoToque.current = ahora;
      }
    },
    onTouchCancel: () => { toque.current = null; setDesliz(0); },
  } : {};
  // «Responder» se eligió en el menú: al cerrarse no le devuelve el foco al ⋮.
  const respondiendoRef = useRef(false);
  const [lightboxSrc, setLightboxSrc] = useState("");
  const [lightboxType, setLightboxType] = useState<"image" | "video">("image");
  // Todas las fotos y videos del chat, para las flechas del visor.
  const galeria = useContext(GaleriaDelChat);
  // Fijar / destacar / info (como WhatsApp). Sin contexto (hilos, ventanita) no salen.
  const extras = useContext(ExtrasDelChatContexto);
  const abrirInfoDelDock = useContext(AbrirInfoContexto);
  const confirmado = !message._localStatus;
  // «Info» del mensaje propio: desde el menú y tocando los ✓ (01/12/2026).
  const abrirInfoCtx = abrirInfoDelDock ?? extras?.abrirInfo;
  const abrirInfo = isMe && confirmado && abrirInfoCtx ? () => abrirInfoCtx(message.id) : undefined;
  const destacado = !!extras?.esDestacado(message.id);
  const fijado = !!extras?.estaFijado(message.id);
  // Bloqueos (Moderacion.tsx): el mensaje de alguien que bloqueé se oculta, con «Ver».
  const { bloqueados } = useBloqueados();
  const deBloqueado = !isMe && !esApi && bloqueados.has(message.sender_id);
  const [verBloqueado, setVerBloqueado] = useState(false);
  const [showAllImages, setShowAllImages] = useState(false);
  // Reenviar (tanda 2, 04/12/2026). Las encuestas no se reenvían: sus votos son de ese chat.
  const [reenviando, setReenviando] = useState(false);
  const puedeReenviar = confirmado && !message.es_encuesta && message.type !== "system";
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState("");
  const editRef = useRef<HTMLTextAreaElement>(null);

  const autoGrow = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  };
  const startEdit = () => { setEditValue(message.content || ""); setIsEditing(true); };
  const cancelEdit = () => setIsEditing(false);
  const saveEdit = () => {
    const v = editValue.trim();
    if (v && v !== message.content) onEdit(v);
    setIsEditing(false);
  };
  useEffect(() => {
    if (!isEditing) return;
    const el = editRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    autoGrow(el);
  }, [isEditing]);

  const participantNames = useMemo(() => {
    return Object.values(profiles).map(p => p.full_name).filter(Boolean) as string[];
  }, [profiles]);

  // Mención clickeada → abrir el DM con esa persona. MessengerPage ya sabe
  // resolver /messenger?dm=<userId> (crea o reutiliza el chat 1:1); acá solo
  // se traduce el nombre de la mención a su userId. La mención a uno mismo no
  // linkea a nada útil, así que abre la ficha en su lugar.
  const navigate = useNavigate();
  const abrirDmDeMencion = (nombre: string) => {
    const perfil = Object.values(profiles).find((p) => p.full_name === nombre);
    if (!perfil) return;
    if (perfil.id === message.sender_id && isMe) { onOpenProfile?.(perfil.id); return; }
    navigate(`/messenger?dm=${perfil.id}&from=${message.conversation_id}`);
  };

  if (isPartOfGrid && !isGridLeader) return null;

  if (deBloqueado && !verBloqueado && !message.is_deleted && message.type !== "system") {
    return (
      <div ref={ref} className="flex justify-start px-4 py-1">
        <p className="flex items-center gap-2 text-xs italic text-muted-foreground">
          <Ban className="h-3 w-3" aria-hidden="true" />
          {t("messenger.moderar.mensajeOculto")}
          <button type="button" className="min-h-11 px-1 not-italic underline" onClick={() => setVerBloqueado(true)}>
            {t("messenger.moderar.verIgual")}
          </button>
        </p>
      </div>
    );
  }

  if (message.is_deleted) {
    return (
      <div ref={ref} className={cn("flex items-end gap-2", isMe ? "justify-end" : "justify-start", "px-1")}>
        {!isMe && <div className="w-8 shrink-0" />}
        {deletedArchive ? (
          /* Si llegó el archivo, quien mira es admin (la tabla es solo-admin por
             RLS): se conserva el mensaje original con tinte rosa + etiqueta de
             eliminado, mismo criterio que Chatter Evaluator. */
          <div className="max-w-[70%] rounded-3xl px-3 py-2 bg-destructive/10 border border-destructive/25">
            {deletedArchive.type === "image" && deletedArchive.file_url ? (
              <img src={deletedArchive.file_url} alt={deletedArchive.file_name || t("messenger.bubble.imagen")} decoding="async" className="rounded-lg max-w-full max-h-48 object-cover" />
            ) : deletedArchive.file_url ? (
              <a href={deletedArchive.file_url} target="_blank" rel="noopener noreferrer" className="text-xs underline break-all">
                {deletedArchive.file_name || t("common.file")}
              </a>
            ) : null}
            {deletedArchive.api_key_id != null && (
              // Lo había mandado una integración: el archivo lo dice con su nombre.
              <p className="text-[11px] font-semibold text-destructive/90">
                {deletedArchive.api_display_name || t("messenger.api.etiqueta")} · {t("messenger.api.etiqueta")}
              </p>
            )}
            {deletedArchive.content && (
              <p className="text-sm whitespace-pre-wrap break-words mt-1">{deletedArchive.content}</p>
            )}
            <div className="mt-0.5 text-[10px] italic text-destructive/90">{t("messenger.bubble.eliminadoSoloAdmins")}</div>
          </div>
        ) : (
          <div className="max-w-[70%] rounded-3xl px-3 py-1.5 bg-primary/5">
            <p className="text-xs text-muted-foreground italic">{t("messenger.bubble.eliminadoPorAutor")}</p>
          </div>
        )}
      </div>
    );
  }

  // Mensaje del SISTEMA (alguien entró/salió, cambio de nombre del grupo…): no es
  // un mensaje de nadie, así que no lleva burbuja ni avatar ni acciones. Va centrado,
  // en gris y cursiva. Antes se dibujaba como burbuja normal y parecía enviado por
  // quien hizo la acción ("Jhon Lopez eliminó a X" salía como si Jhon lo hubiera escrito).
  if (message.type === "system") {
    const llamada = datosDeLlamada(message.content_rich);
    if (llamada) {
      return (
        <div ref={ref} className="flex justify-center px-1 my-2">
          <AvisoDeLlamada llamada={llamada} hora={new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} />
        </div>
      );
    }
    return (
      <div ref={ref} className="flex justify-center px-1 my-2">
        <span className="max-w-[80%] text-center text-[11px] italic leading-snug text-muted-foreground">
          {message.content}
        </span>
      </div>
    );
  }

  const highlightText = (text: string) => {
    if (!highlight) {
      if (chatType === "group") {
        return renderTextWithMentions(text, participantNames, abrirDmDeMencion, (nombre) => t("messenger.mention.abrirChatCon", { name: nombre }));
      }
      return linkifyText(text);
    }
    const idx = text.toLowerCase().indexOf(highlight);
    if (idx === -1) return linkifyText(text);
    return (
      <>
        {linkifyText(text.slice(0, idx))}
        <mark className="bg-warning/30 text-foreground rounded px-0.5">{text.slice(idx, idx + highlight.length)}</mark>
        {linkifyText(text.slice(idx + highlight.length))}
      </>
    );
  };

  // COMO WHATSAPP (Alvaro, 04/12/2026): esquinas finas, y el primero de cada
  // tanda lleva su colita arriba, hacia quien lo mandó (esa esquina va recta).
  const conColita = isFirstInGroup;
  const bubbleRadius = cn("rounded-lg", conColita && (isMe ? "rounded-tr-none" : "rounded-tl-none"));
  // Solo 1 a 3 emojis (sin texto): grandes y sin burbuja, como WhatsApp.
  const especial = !!message.es_encuesta || !!message.contacto_id;
  const soloEmoji = message.type === "text" && !message.file_url && !replyMessage && !especial
    && esSoloEmoji(message.content || "");
  // La hora y las ✓✓ van al final del texto, en la misma línea si cabe.
  const horaEnLinea = message.type === "text" && !message.file_url && !especial;

  // Qué es este archivo: la regla vive en galeriaDelChat para que la burbuja y
  // el visor (que pasa de una foto a otra) digan lo mismo.
  const {
    esNotaDeVoz: isVoiceNote, esAudio: isAudioFile, esImagen: isImage, esGif: isGif, esVideo: isVideo,
  } = clasificarMedia(message);

  const openLightbox = (src: string, type: "image" | "video") => {
    setLightboxSrc(src);
    setLightboxType(type);
    setLightboxOpen(true);
  };

  const renderImageGrid = () => {
    if (!adjacentImages || adjacentImages.length <= 1) {
      return (
        <div>
          <img
            src={message.file_url!}
            alt={message.file_name || "image"}
            decoding="async"
            className="rounded-2xl max-w-full max-h-60 object-cover cursor-pointer hover:opacity-90 transition-opacity"
            onClick={() => openLightbox(message.file_url!, "image")}
          />
          {/* El texto que acompaña a una imagen o archivo respeta sus saltos de
              línea, como el de un mensaje de solo texto (Keila, 02/10: un mensaje
              largo con 12 puntos se veía como un solo párrafo). Es un div y no
              un <p>: el texto con formato trae sus propios párrafos. */}
          {message.content && message.content !== message.file_name && (
            <div className="text-sm mt-1.5 leading-relaxed whitespace-pre-wrap break-words">{message.content_rich
              ? <RichText doc={message.content_rich} renderText={highlightText} />
              : highlightText(message.content)}</div>
          )}
        </div>
      );
    }

    const images = adjacentImages;
    const displayImages = showAllImages ? images : images.slice(0, MAX_GRID_IMAGES);
    const remaining = images.length - MAX_GRID_IMAGES;
    const count = displayImages.length;

    const gridClass = count === 1
      ? "grid-cols-1"
      : count === 2
        ? "grid-cols-2"
        : count <= 4
          ? "grid-cols-2"
          : "grid-cols-3";

    return (
      <div>
        <div className={cn("grid gap-1", gridClass)}>
          {displayImages.map((img, i) => {
            const isLast = i === displayImages.length - 1 && remaining > 0 && !showAllImages;
            return (
              <div
                key={img.id}
                className="relative cursor-pointer overflow-hidden rounded-2xl aspect-square"
                onClick={() => {
                  if (isLast) {
                    setShowAllImages(true);
                  } else {
                    openLightbox(img.file_url!, "image");
                  }
                }}
              >
                <img
                  src={img.file_url!}
                  alt={img.file_name || "image"}
                  decoding="async"
                  className="w-full h-full object-cover hover:scale-105 transition-transform duration-200"
                />
                {isLast && (
                  <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                    <span className="text-white text-xl font-bold">+{remaining}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {message.content && message.content !== message.file_name && (
          <div className="text-sm mt-1.5 leading-relaxed whitespace-pre-wrap break-words">{message.content_rich
              ? <RichText doc={message.content_rich} renderText={highlightText} />
              : highlightText(message.content)}</div>
        )}
      </div>
    );
  };

  const renderContent = () => {
    if (message.es_encuesta) return <EncuestaEnBurbuja messageId={message.id} esMio={isMe} profiles={profiles} />;
    if (message.contacto_id) return <TarjetaDeContacto userId={message.contacto_id} esMio={isMe} profiles={profiles} />;
    if (isImage) {
      return renderImageGrid();
    }

    if (isGif) {
      const gifIsImg = /\.gif(\?|$)/i.test(message.file_url!);
      return gifIsImg ? (
        <img
          src={message.file_url!}
          alt="GIF"
          decoding="async"
          className="rounded-2xl max-w-full max-h-52 object-contain cursor-pointer hover:opacity-90 transition-opacity"
          onClick={() => openLightbox(message.file_url!, "image")}
        />
      ) : (
        <video
          src={message.file_url!}
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          className="rounded-2xl max-w-full max-h-52 object-contain cursor-pointer"
          onClick={() => openLightbox(message.file_url!, "video")}
          onContextMenu={(e) => e.preventDefault()}
        />
      );
    }

    if (isVideo) {
      return (
        <div>
          <div
            className="relative rounded-2xl overflow-hidden cursor-pointer group/video max-w-full max-h-60"
            onClick={() => openLightbox(message.file_url!, "video")}
          >
            <video
              src={message.file_url!}
              className="rounded-2xl max-w-full max-h-60 object-cover"
              preload="metadata"
              muted
              controlsList="nodownload noremoteplayback"
              disablePictureInPicture
              onContextMenu={(e) => e.preventDefault()}
            />
            <div className="absolute inset-0 bg-black/30 flex items-center justify-center opacity-100 group-hover/video:bg-black/50 transition-colors">
              <div className="h-12 w-12 rounded-full bg-white/90 flex items-center justify-center shadow-lg">
                <Play className="h-6 w-6 text-foreground ml-0.5" />
              </div>
            </div>
          </div>
          {message.content && message.content !== message.file_name && (
            <div className="text-sm mt-1.5 leading-relaxed whitespace-pre-wrap break-words">{message.content_rich
              ? <RichText doc={message.content_rich} renderText={highlightText} />
              : highlightText(message.content)}</div>
          )}
        </div>
      );
    }

    if (isVoiceNote || (message.type === "file" && isAudioFile)) {
      return (
        <div>
          <NotaDeVoz
            src={message.file_url!}
            fileName={message.file_name}
            contenido={message.content}
            esMio={isMe}
          />
          {confirmado && <TextoDeNotaDeVoz messageId={message.id} esMio={isMe} />}
        </div>
      );
    }

    if (message.type === "file") {
      const ext = message.file_name?.split(".").pop()?.toLowerCase() || "";
      return (
        <div>
          <a href={safeFileUrl(message.file_url)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 hover:underline">
            <div className={cn("h-8 w-8 rounded-2xl flex items-center justify-center shrink-0", isMe ? "bg-primary-foreground/15" : "bg-primary/[0.08]")}>
              <File className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <span className="text-sm truncate block" title={message.file_name || undefined}>{message.file_name || t("common.file")}</span>
              {ext && <span className="text-[10px] text-muted-foreground uppercase">{ext}</span>}
            </div>
          </a>
          {/* ⚠️ El texto que va con el documento (Keila, 08/10: «el texto que se
              escribe para enviarlo con los documentos no sale»). El compositor lo
              guardaba en el primer archivo, pero esta burbuja dibujaba solo la
              tarjeta: 219 documentos de 26 personas con el texto escondido en 60 días. Igual que
              el pie de una imagen. */}
          {message.content && message.content !== message.file_name && (
            <div className="text-sm mt-1.5 leading-relaxed whitespace-pre-wrap break-words">{message.content_rich
              ? <RichText doc={message.content_rich} renderText={highlightText} />
              : highlightText(message.content)}</div>
          )}
        </div>
      );
    }

    if (isEditing) {
      return (
        <div className="min-w-[220px]">
          <textarea
            ref={editRef}
            value={editValue}
            onChange={(e) => { setEditValue(e.target.value); autoGrow(e.target); }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); saveEdit(); }
              if (e.key === "Escape") { e.preventDefault(); cancelEdit(); }
            }}
            rows={1}
            className={cn(
              "w-full resize-none rounded-xl px-2.5 py-1.5 text-sm leading-relaxed outline-none focus:ring-2 max-h-40 overflow-y-auto",
              isMe
                ? "bg-primary-foreground/15 text-primary-foreground placeholder:text-primary-foreground/50 focus:ring-primary-foreground/40"
                : "bg-background text-foreground focus:ring-primary/40"
            )}
          />
          <div className="flex items-center justify-end gap-1 mt-1">
            <button
              type="button"
              onClick={cancelEdit}
              className={cn("text-[11px] px-2 py-0.5 rounded-lg transition-colors", isMe ? "text-primary-foreground/70 hover:text-primary-foreground hover:bg-primary-foreground/10" : "text-muted-foreground hover:bg-muted")}
            >
              {t("common.cancel")}
            </button>
            <button
              type="button"
              onClick={saveEdit}
              className={cn("text-[11px] font-medium px-2 py-0.5 rounded-lg flex items-center gap-1 transition-colors", isMe ? "bg-primary-foreground/20 text-primary-foreground hover:bg-primary-foreground/30" : "bg-primary text-primary-foreground hover:opacity-90")}
            >
              <Check className="h-3 w-3" /> {t("common.save")}
            </button>
          </div>
          <p className={cn("text-[10px] mt-0.5", isMe ? "text-primary-foreground/50" : "text-muted-foreground")}>{t("messenger.bubble.enterParaGuardar")}</p>
        </div>
      );
    }

    const link = message.type === "text" ? primerLink(message.content) : null;
    return (
      <>
      {link && confirmado && <VistaDeLink url={link} esMio={isMe} />}
      <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
        {message.content_rich
          ? <RichText doc={message.content_rich} renderText={highlightText} />
          : highlightText(message.content || "")}
      </p>
      </>
    );
  };

  return (
    <>
      <div
        ref={ref}
        {...gestos}
        style={desliz ? { transform: `translateX(${desliz}px)` } : undefined}
        className={cn(
          "relative flex items-end gap-2 group px-1",
          !desliz && "transition-transform duration-200",
          isMe ? "justify-end" : "justify-start",
          isLastInGroup ? "mb-2" : "mb-0.5"
        )}
      >
        {desliz > 0 && (
          <span aria-hidden="true" className="absolute -left-9 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-card shadow-sm"
            style={{ opacity: Math.min(1, desliz / 48) }}>
            <Reply className="h-3.5 w-3.5 text-muted-foreground" />
          </span>
        )}
        {!isMe && (
          <div className="w-8 shrink-0 flex justify-center">
            {showAvatar && esApi ? (
              // Una integración no tiene cara ni ficha: iniciales de su nombre
              // visible, nunca la foto de la persona dueña de la key.
              <UserAvatar name={senderName} size="sm" className="h-7 w-7" />
            ) : showAvatar ? (
              <button
                type="button"
                onClick={() => onOpenProfile?.(message.sender_id)}
                title={t("messenger.header.verFicha")}
                className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <UserAvatar
                  name={senderName}
                  src={profiles[message.sender_id]?.avatar_url}
                  seed={profiles[message.sender_id]?.avatar_seed}
                  size="sm"
                  className="h-7 w-7"
                />
              </button>
            ) : null}
          </div>
        )}

        <div
          className={cn("group/burbuja relative max-w-[78%] md:max-w-[70%]", isMe ? "order-first" : "")}
          data-acciones={accionesTactiles ? "1" : "0"}
          onClick={() => setAccionesTactiles((v) => !v)}
        >
          {/* Acciones — M3 tonal. Con mouse se revelan al pasar por encima; en
              táctil (hover:none) aparecen al tocar la burbuja y se esconden al
              volver a tocar (siempre visibles atiborraban el chat del celular). */}
          <div className={cn(
            // Al CENTRO de la burbuja, no arriba (Jhon, 18/09). En táctil siguen
            // encima de la esquina, así que allí se deshace el translate.
            "absolute top-1/2 -translate-y-1/2 transition-opacity z-10 flex items-center gap-0.5",
            "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100",
            "[@media(hover:none)]:opacity-0 [@media(hover:none)]:pointer-events-none",
            "[@media(hover:none)]:group-data-[acciones=1]/burbuja:opacity-100 [@media(hover:none)]:group-data-[acciones=1]/burbuja:pointer-events-auto",
            // Con mouse, al costado de la burbuja. En táctil, ENCIMA de la esquina:
            // al costado se salían de la pantalla y dejaban un scroll lateral.
            isMe
              ? "-left-16 [@media(hover:none)]:left-0 [@media(hover:none)]:-top-7 [@media(hover:none)]:translate-y-0"
              : "-right-16 [@media(hover:none)]:right-0 [@media(hover:none)]:-top-7 [@media(hover:none)]:translate-y-0"
          )}
            onClick={(e) => e.stopPropagation()}
          >
            <ReactionPicker onSelect={onToggleReaction} className="h-7 w-7 bg-card border border-border/60 rounded-full shadow-sm hover:bg-muted" />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={t("messenger.header.masOpciones")} title={t("messenger.header.masOpciones")} className="h-7 w-7 rounded-full bg-card border border-border/60 shadow-sm hover:bg-muted">
                  <MoreVertical className="h-3 w-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align={isMe ? "end" : "start"}
                className="min-w-[140px] rounded-panel"
                // Al cerrar, el menú le devuelve el foco al ⋮ y se lo quitaba al
                // cuadro de escritura: había que hacer clic 2 o 3 veces para
                // responder (Keila, 02/10). Con «Responder», el foco va al cuadro.
                onCloseAutoFocus={(e) => {
                  if (!respondiendoRef.current) return;
                  respondiendoRef.current = false;
                  e.preventDefault();
                }}
              >
                <DropdownMenuItem onClick={() => { respondiendoRef.current = true; onReply(); }}>
                  <Reply className="h-3.5 w-3.5 mr-2" /> {t("common.reply")}
                </DropdownMenuItem>
                {onOpenThread && (
                  <DropdownMenuItem onClick={onOpenThread}>
                    <MessageSquareText className="h-3.5 w-3.5 mr-2" /> {t("messenger.bubble.abrirHilo")}
                  </DropdownMenuItem>
                )}
                {puedeReenviar && (
                  <DropdownMenuItem onClick={() => setReenviando(true)}>
                    <Forward className="h-3.5 w-3.5 mr-2" /> {t("messenger.reenviar.accion")}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={onCopy}>
                  <Copy className="h-3.5 w-3.5 mr-2" /> {t("common.copy")}
                </DropdownMenuItem>
                {/* Todo mensaje con archivo (imagen, video, audio, documento) se
                    puede descargar desde aquí, además del botón del zoom. */}
                {message.file_url && (
                  <DropdownMenuItem onClick={() => void descargarArchivo(message.file_url!, message.file_name)}>
                    <Download className="h-3.5 w-3.5 mr-2" /> {t("common.download")}
                  </DropdownMenuItem>
                )}
                {extras && confirmado && (
                  <>
                    {extras.puedeFijar && (
                      <DropdownMenuItem onClick={() => extras.alternarFijado(message.id)}>
                        {fijado
                          ? <><PinOff className="h-3.5 w-3.5 mr-2" /> {t("messenger.extras.desfijar")}</>
                          : <><Pin className="h-3.5 w-3.5 mr-2" /> {t("messenger.extras.fijar")}</>}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onClick={() => extras.alternarDestacado(message.id)}>
                      {destacado
                        ? <><StarOff className="h-3.5 w-3.5 mr-2" /> {t("messenger.extras.quitarDestacado")}</>
                        : <><Star className="h-3.5 w-3.5 mr-2" /> {t("messenger.extras.destacar")}</>}
                    </DropdownMenuItem>
                  </>
                )}
                {abrirInfo && (
                  <DropdownMenuItem onClick={abrirInfo}>
                    <Info className="h-3.5 w-3.5 mr-2" /> {t("messenger.extras.info")}
                  </DropdownMenuItem>
                )}
                {/* Reportar y bloquear (exigencia de la App Store): en mensajes de otra persona. */}
                {!isMe && !esApi && message.sender_id && (
                  <>
                    <DropdownMenuItem onClick={() => abrirReporte({ userId: message.sender_id, nombre: senderName, messageId: message.id })}>
                      <Flag className="h-3.5 w-3.5 mr-2" /> {t("messenger.moderar.reportarMensaje")}
                    </DropdownMenuItem>
                    {!deBloqueado && (
                      <DropdownMenuItem className="text-destructive" onClick={() => abrirBloqueo({ userId: message.sender_id, nombre: senderName })}>
                        <Ban className="h-3.5 w-3.5 mr-2" /> {t("messenger.moderar.bloquear", { name: senderName })}
                      </DropdownMenuItem>
                    )}
                  </>
                )}
                {isMe && (
                  <>
                    {/* Lo que mandó una integración no se edita desde la app (la
                        base tampoco lo deja); borrarlo sí. */}
                    {message.type === "text" && !esApi && (
                      <DropdownMenuItem onClick={startEdit}>
                        <Edit2 className="h-3.5 w-3.5 mr-2" /> {t("common.edit")}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem disabled={!puedeBorrar} className="text-destructive" onClick={onDelete}>
                      <Trash2 className="h-3.5 w-3.5 mr-2" /> {t("common.delete")}
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div className={cn(
            "relative",
            soloEmoji ? "px-1 py-0.5" : "px-2.5 py-1.5",
            bubbleRadius,
            reactions.length > 0 && "mb-3",
            // VERDE TIPO WHATSAPP (Alvaro, 04/12/2026; antes azul iMessage: «que se sienta el mensaje que entró
            // versus el que mandaste»): la mía en verde sobrio con
            // letra blanca (`burbuja-mia` cambia el primario SOLO adentro, index.css);
            // la de los demás, blanca en claro y gris en oscuro.
            soloEmoji
              ? (isMe ? "burbuja-mia text-foreground" : "text-foreground")
              : isMe
                ? "burbuja-mia bg-primary text-primary-foreground shadow-[0_1px_0.5px_rgba(11,20,26,0.13)]"
                : "bg-card text-card-foreground shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] dark:bg-muted"
          )}>
            {conColita && !soloEmoji && (
              <svg viewBox="0 0 8 13" aria-hidden="true"
                className={cn("colita-burbuja", isMe ? "-right-2 fill-primary" : "-left-2 fill-card dark:fill-muted")}>
                {isMe
                  ? <path d="M5.188 1H0v11.193l6.467-8.625C7.526 2.156 6.958 1 5.188 1z" transform="translate(0 -1)" />
                  : <path d="M2.812 1H8v11.193L1.533 3.568C.474 2.156 1.042 1 2.812 1z" transform="translate(0 -1)" />}
              </svg>
            )}
            {message.reenviado && (
              <p className={cn("mb-0.5 flex items-center gap-1 text-[11px] italic", isMe ? "text-primary-foreground/70" : "text-muted-foreground")}>
                <Forward className="h-3 w-3" /> {t("messenger.reenviar.marca")}
              </p>
            )}
            {/* La cita lleva al mensaje original, como en WhatsApp (Keila, 02/10). */}
            {replyMessage && (
              <button
                type="button"
                disabled={!onIrALaCita}
                onClick={(e) => { e.stopPropagation(); onIrALaCita?.(); }}
                title={onIrALaCita ? t("messenger.bubble.irALaCita") : undefined}
                className={cn(
                  "block w-full min-w-0 text-left text-[11px] mb-1.5 px-2.5 py-1.5 rounded-xl disabled:cursor-default",
                  isMe ? "bg-primary-foreground/10" : "bg-background/60",
                  onIrALaCita && (isMe ? "hover:bg-primary-foreground/20" : "hover:bg-background/90"),
                )}
              >
                <p className="font-semibold opacity-80">{remitenteVisible(replyMessage, profiles, t).nombre}</p>
                <p className="truncate opacity-70">{replyMessage.content}</p>
              </button>
            )}

            {/* El nombre va en los grupos (de los demás) y en TODO mensaje por API,
                también en los directos y en los míos: es lo que separa a «BLU»
                de la persona. */}
            {showSender && (esApi || (chatType === "group" && !isMe)) && (
              <p className={cn("text-[11px] font-semibold mb-0.5", isMe ? "text-primary-foreground/90" : "text-primary")}>{senderName}</p>
            )}

            <div className={cn(horaEnLinea && "flex flex-wrap items-end justify-end gap-x-2")}>
            <div className={cn(horaEnLinea && "min-w-0 max-w-full", soloEmoji && "[&_p]:text-[2.6rem] [&_p]:leading-tight")}>{renderContent()}</div>

            <div className={cn("flex items-center gap-1 justify-end", horaEnLinea ? "ml-auto translate-y-0.5 shrink-0" : "mt-1", soloEmoji && "rounded-full bg-card/90 px-1.5 shadow-sm dark:bg-muted")}>
              {esApi && (
                <EtiquetaApi nombre={senderName} persona={remitente.personaReal} esMio={isMe} sobreColor={isMe} />
              )}
              {fijado && (
                <Pin className={cn("h-3 w-3", isMe ? "text-primary-foreground/60" : "text-muted-foreground")} aria-label={t("messenger.extras.fijado")} />
              )}
              {destacado && (
                <Star className={cn("h-3 w-3 fill-current", isMe ? "text-primary-foreground/70" : "text-warning")} aria-label={t("messenger.extras.destacado")} />
              )}
              {message.is_edited && (
                <span className={cn("text-[10px]", isMe ? "text-primary-foreground/50" : "text-muted-foreground")}>{t("messenger.bubble.editado")}</span>
              )}
              <span className={cn("text-[10px]", isMe ? "text-primary-foreground/60" : "text-muted-foreground")}>
                {formatMsgTime(message.created_at, language)}
              </span>
              {isMe && message._localStatus === "sending" ? (
                // Aún en vuelo: reloj (como el "reloj" de WhatsApp antes de la palomita).
                <Clock className="h-3 w-3 text-primary-foreground/50" aria-label={t("messenger.bubble.enviando")} />
              ) : isMe && message._localStatus === "failed" ? (
                // No se pudo enviar → botón para reintentar (antes el mensaje desaparecía sin avisar).
                <button
                  type="button"
                  onClick={onRetry}
                  className="flex items-center gap-0.5 text-[10px] font-medium text-destructive hover:underline transition-colors"
                  title={t("messenger.bubble.noSeEnvio")}
                >
                  <RotateCw className="h-3 w-3" />
                  {t("common.retry")}
                </button>
              ) : (
                <ReadReceiptIndicator
                  isMe={isMe}
                  deliveredByUsers={deliveredByUsers}
                  readByUsers={readByUsers}
                  profiles={profiles}
                  totalParticipants={totalParticipants}
                  onAbrirInfo={abrirInfo}
                />
              )}
            </div>
            </div>
            <ReactionsDisplay reactions={reactions} profiles={profiles} isMe={isMe} onToggle={onToggleReaction} />
          </div>

          {threadCount > 0 && (
            <button
              onClick={onOpenThread}
              className={cn(
                "flex items-center gap-1.5 mt-1 text-xs text-primary hover:bg-primary/[0.08] rounded-full px-3 py-1 transition-colors",
                isMe ? "justify-end ml-auto" : "justify-start"
              )}
            >
              <MessageSquareText className="h-3 w-3" />
              <span>{threadCount === 1 ? t("messenger.bubble.unaRespuesta") : t("messenger.bubble.respuestas", { n: threadCount })}</span>
              {unreadThreadCount > 0 && (
                <span className="bg-primary text-primary-foreground text-[10px] font-bold rounded-full min-w-[16px] h-4 px-1 flex items-center justify-center">
                  {unreadThreadCount}
                </span>
              )}
            </button>
          )}
        </div>

        {isMe && <div className="w-0 shrink-0" />}
      </div>

      {reenviando && <ReenviarDialog mensaje={message} onClose={() => setReenviando(false)} />}
      <ImageLightbox
        src={lightboxSrc}
        alt={message.file_name || "media"}
        isOpen={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
        type={lightboxType}
        galeria={galeria}
      />
    </>
  );
});

MessageBubble.displayName = "MessageBubble";

const MemoizedMessageBubble = memo(MessageBubble, (prev, next) => {
  return (
    prev.message === next.message &&
    prev.isMe === next.isMe &&
    prev.puedeBorrar === next.puedeBorrar &&
    prev.highlight === next.highlight &&
    prev.showAvatar === next.showAvatar &&
    prev.showSender === next.showSender &&
    prev.isLastInGroup === next.isLastInGroup &&
    prev.reactions === next.reactions &&
    prev.readByUsers === next.readByUsers &&
    prev.deliveredByUsers === next.deliveredByUsers &&
    prev.threadCount === next.threadCount &&
    prev.unreadThreadCount === next.unreadThreadCount &&
    prev.replyMessage === next.replyMessage &&
    prev.deletedArchive === next.deletedArchive &&
    prev.adjacentImages === next.adjacentImages &&
    prev.isGridLeader === next.isGridLeader &&
    prev.isPartOfGrid === next.isPartOfGrid
  );
});

export default MemoizedMessageBubble;
