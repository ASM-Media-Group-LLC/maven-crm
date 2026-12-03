import { usePermissions } from "@/hooks/usePermissions";
import { useUserRole } from "@/hooks/useUserRole";
import { forwardRef, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Camera, Check, Loader2, Megaphone, Search, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { enviarDifusion, useListasDifusion, type ListaDifusion } from "@/hooks/useExtrasDelChat";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import { UserProfile } from "./types";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { UserStatus, useOnlinePresence } from "@/hooks/useOnlinePresence";
import { getStatusColor, getStatusLabel } from "./components/StatusPicker";
import { sinCuentasEliminadas } from "./sinCuentasEliminadas";
import { useLanguage } from "@/hooks/useLanguage";
import { supabase } from "@/integrations/supabase/client";

// NUEVO CHAT Y NUEVO GRUPO, COMO WHATSAPP (Alvaro, 30/11/2026: «todo como
// WhatsApp»). Tres pasos en la misma ventana:
//   · «chat»: toda la empresa de la A a la Z (con letras) y buscador; arriba,
//     «Nuevo grupo». Tocar a alguien abre el chat.
//   · «gente»: se elige a la gente; queda arriba en fichas que se quitan.
//   · «datos»: foto (opcional), nombre (obligatorio), descripción (opcional) y
//     «Solo los administradores pueden escribir».
// Solo gente de la propia empresa (Alvaro: nunca otras agencias desde aquí).

export interface DatosDeGrupo { descripcion: string | null; soloAdmins: boolean; fotoUrl: string | null }

interface NewChatModalProps {
  open: boolean;
  onClose: () => void;
  profiles: Record<string, UserProfile>;
  onSelectUser: (userId: string) => void;
  /** Abrir directo en «Nuevo grupo». */
  isGroup?: boolean;
  onCreateGroup?: (name: string, memberIds: string[], datos?: DatosDeGrupo) => void;
  isOnlineFn?: (userId: string) => boolean;
  getStatusFn?: (userId: string) => UserStatus | null;
}

type Paso = "chat" | "gente" | "datos" | "mensaje";
const limpiar = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

const NewChatModal = forwardRef<HTMLDivElement, NewChatModalProps>(function NewChatModal(
  { open, onClose, profiles, onSelectUser, isGroup, onCreateGroup, isOnlineFn, getStatusFn },
  _ref,
) {
  const { user } = useAuth();
  const { canFunction } = usePermissions();
  const puedeCrearGrupo = canFunction("N:msg.grupo", true);
  const { isAdmin } = useUserRole();
  // Lista de difusión (01/12/2026): solo con el permiso de la Posición (o admin).
  const puedeDifundir = canFunction("N:msg.difusion", isAdmin);
  const { listas, guardar: guardarLista, borrar: borrarLista } = useListasDifusion(open && puedeDifundir);
  const [modo, setModo] = useState<"grupo" | "difusion">("grupo");
  const [listaId, setListaId] = useState<string | null>(null);
  const [nombreLista, setNombreLista] = useState("");
  const [textoDifusion, setTextoDifusion] = useState("");
  const { t } = useLanguage();
  const isOnline = isOnlineFn || (() => false);
  const getStatus = getStatusFn || (() => null);
  const { getStatusColorPersonal } = useOnlinePresence();
  const [paso, setPaso] = useState<Paso>(isGroup ? "gente" : "chat");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [groupName, setGroupName] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [soloAdmins, setSoloAdmins] = useState(false);
  const [foto, setFoto] = useState<File | null>(null);
  const [creando, setCreando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const entradaFoto = useRef<HTMLInputElement>(null);

  useEffect(() => { if (open) setPaso(isGroup ? "gente" : "chat"); }, [open, isGroup]);
  const vistaFoto = useMemo(() => (foto ? URL.createObjectURL(foto) : null), [foto]);
  useEffect(() => () => { if (vistaFoto) URL.revokeObjectURL(vistaFoto); }, [vistaFoto]);

  const todos = useMemo(
    () => sinCuentasEliminadas(Object.values(profiles)).filter((p) => p.id !== user?.id)
      .sort((a, b) => (a.full_name || "").localeCompare(b.full_name || "", "es", { sensitivity: "base" })),
    [profiles, user?.id],
  );
  const q = limpiar(search);
  const filtrados = q ? todos.filter((p) => limpiar(p.full_name || "").includes(q)) : todos;
  // Con letras A, B, C… como la libreta de WhatsApp (sin letras mientras se busca).
  const porLetra = useMemo(() => {
    const m = new Map<string, UserProfile[]>();
    for (const p of filtrados) {
      const l = limpiar(p.full_name || "#").charAt(0).toUpperCase() || "#";
      const k = /[A-Z]/.test(l) ? l : "#";
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    return [...m.entries()];
  }, [filtrados]);

  const toggleSelect = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const reiniciar = () => {
    setSearch(""); setSelected([]); setModo("grupo"); setListaId(null); setNombreLista(""); setTextoDifusion(""); setGroupName(""); setDescripcion(""); setSoloAdmins(false); setFoto(null); setError(null); setCreando(false);
    setPaso(isGroup ? "gente" : "chat");
  };
  const handleClose = () => { onClose(); reiniciar(); };

  const abrirLista = (l: ListaDifusion) => {
    setModo("difusion"); setListaId(l.id); setNombreLista(l.nombre);
    setSelected(l.miembros.filter((id) => profiles[id])); setSearch(""); setPaso("mensaje");
  };
  const difundir = async () => {
    const texto = textoDifusion.trim();
    if (!user || !texto || selected.length === 0) return;
    if (creando) return;
    setCreando(true); setError(null);
    // Si algo falla, el botón no queda girando para siempre (02/12/2026).
    try {
      if (nombreLista.trim()) await guardarLista(nombreLista.trim(), selected, listaId ?? undefined);
      const r = await enviarDifusion(user.id, selected, texto);
      if (r.enviados === 0) { setError(t("messenger.difusion.noSalio")); return; }
      if (r.fallidos.length) toast.warning(t("messenger.difusion.algunosNo", { n: r.enviados, m: r.fallidos.length }));
      else toast.success(t("messenger.difusion.enviado", { n: r.enviados }));
      handleClose();
    } catch (e) {
      toast.error(mensajeAmigable(e, t("messenger.difusion.noSalio")));
    } finally {
      setCreando(false);
    }
  };

  const crear = async () => {
    if (!puedeCrearGrupo || !groupName.trim() || selected.length === 0 || !user) return;
    setCreando(true); setError(null);
    let fotoUrl: string | null = null;
    try {
      if (foto) {
        const ext = (foto.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        const path = `avatars/${user.id}/grupo-${Date.now()}.${ext}`;
        const { error: e } = await supabase.storage.from("chat-files").upload(path, foto, { upsert: true });
        if (e) throw e;
        fotoUrl = supabase.storage.from("chat-files").getPublicUrl(path).data.publicUrl;
      }
    } catch {
      // Sin foto se crea igual: se puede poner después desde la info del grupo.
      setError(t("messenger.nuevo.fotoNoSubio"));
    }
    onCreateGroup?.(groupName.trim(), selected, { descripcion: descripcion.trim() || null, soloAdmins, fotoUrl });
    reiniciar();
    onClose();
  };

  const fila = (p: UserProfile, conCasilla: boolean) => {
    const online = isOnline(p.id);
    const elegido = selected.includes(p.id);
    return (
      <button key={p.id} type="button" onClick={() => (conCasilla ? toggleSelect(p.id) : onSelectUser(p.id))}
        className="flex w-full items-center gap-3 rounded-panel px-2.5 py-2 text-left transition-colors [@media(hover:hover)]:hover:bg-foreground/[0.04]">
        <span className="relative shrink-0">
          <UserAvatar name={p.full_name} src={p.avatar_url} seed={p.avatar_seed} size="md" />
          <span className={cn("absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-background",
            getStatusColor(getStatus(p.id), online, getStatusColorPersonal(p.id)))} />
          {conCasilla && elegido && (
            <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground ring-2 ring-background">
              <Check className="h-3 w-3" strokeWidth={3} />
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">{p.full_name || t("messenger.sidebar.sinNombre")}</span>
          <span className="block truncate text-xs text-muted-foreground">{getStatusLabel(getStatus(p.id), online, t)}</span>
        </span>
      </button>
    );
  };

  const titulo = paso === "chat" ? t("messenger.newChat.nuevoChat")
    : paso === "gente" ? (modo === "difusion" ? t("messenger.difusion.aQuien") : t("messenger.nuevo.agregarGente"))
    : paso === "mensaje" ? (nombreLista.trim() || t("messenger.difusion.titulo"))
    : t("messenger.sidebar.nuevoGrupo");

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent className="flex max-h-[85dvh] flex-col gap-3 sm:max-w-md sm:rounded-card">
        <DialogHeader className="flex-row items-center gap-2 space-y-0">
          {paso !== "chat" && !(isGroup && paso === "gente") && (
            <button type="button" onClick={() => setPaso(paso === "datos" || paso === "mensaje" ? "gente" : "chat")} aria-label={t("messenger.nuevo.atras")}
              className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground">
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div className="min-w-0">
            <DialogTitle className="font-display text-lg">{titulo}</DialogTitle>
            {paso === "gente" && <p className="text-xs text-muted-foreground">{t("messenger.nuevo.elegidos", { n: selected.length })}</p>}
          </div>
        </DialogHeader>

        {paso === "mensaje" ? (
          <div className="flex flex-col gap-4">
            <p className="text-xs text-muted-foreground">{t("messenger.difusion.explica")}</p>
            <div className="flex max-h-24 shrink-0 flex-wrap gap-1.5 overflow-y-auto">
              {selected.map((id) => <span key={id} className="rounded-full bg-foreground/[0.06] px-2.5 py-0.5 text-xs">{profiles[id]?.full_name ?? "—"}</span>)}
            </div>
            <div>
              <label htmlFor="difusion-texto" className="mb-1 block text-xs text-muted-foreground">{t("messenger.difusion.mensaje")}</label>
              <Textarea id="difusion-texto" autoFocus rows={4} maxLength={4000} value={textoDifusion}
                onChange={(e) => setTextoDifusion(e.target.value)} placeholder={t("messenger.difusion.mensajePh")} className="rounded-control" />
            </div>
            <div>
              <label htmlFor="difusion-nombre" className="mb-1 block text-xs text-muted-foreground">{t("messenger.difusion.guardarComo")}</label>
              <Input id="difusion-nombre" maxLength={80} value={nombreLista} onChange={(e) => setNombreLista(e.target.value)}
                placeholder={t("messenger.difusion.guardarComoPh")} className="h-10 rounded-control" />
            </div>
            {error && <p className="text-xs text-destructive">{error}</p>}
            <div className="flex justify-end">
              <Button onClick={() => void difundir()} disabled={!textoDifusion.trim() || selected.length === 0 || creando} className="h-10 rounded-full px-5">
                {creando ? <Loader2 className="h-4 w-4 animate-spin" /> : t("messenger.difusion.enviarA", { n: selected.length })}
              </Button>
            </div>
          </div>
        ) : paso === "datos" ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-4">
              <button type="button" onClick={() => entradaFoto.current?.click()} aria-label={t("messenger.nuevo.foto")}
                className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-foreground/[0.06] text-muted-foreground transition hover:bg-foreground/[0.1]">
                {vistaFoto ? <img src={vistaFoto} alt="" className="h-full w-full object-cover" /> : <Camera className="h-6 w-6" />}
              </button>
              <input ref={entradaFoto} type="file" accept="image/*" className="sr-only" onChange={(e) => { setFoto(e.target.files?.[0] ?? null); e.target.value = ""; }} />
              <div className="min-w-0 flex-1">
                <label htmlFor="grupo-nombre" className="mb-1 block text-xs text-muted-foreground">{t("messenger.newChat.nombreDelGrupo")}</label>
                <Input id="grupo-nombre" autoFocus maxLength={80} placeholder={t("messenger.newChat.nombreDelGrupoPh")} value={groupName}
                  onChange={(e) => setGroupName(e.target.value)} className="h-10 rounded-control" />
              </div>
            </div>
            <div>
              <label htmlFor="grupo-desc" className="mb-1 block text-xs text-muted-foreground">{t("messenger.nuevo.descripcion")}</label>
              <Textarea id="grupo-desc" rows={2} maxLength={500} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder={t("messenger.nuevo.descripcionPh")} />
            </div>
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-panel border border-border/60 px-3 py-2.5">
              <span>
                <span className="block text-sm font-medium">{t("messenger.nuevo.soloAdmins")}</span>
                <span className="block text-xs text-muted-foreground">{t("messenger.nuevo.soloAdminsAyuda")}</span>
              </span>
              <Switch checked={soloAdmins} onCheckedChange={setSoloAdmins} />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {selected.map((id) => <span key={id} className="rounded-full bg-foreground/[0.06] px-2.5 py-0.5 text-xs">{profiles[id]?.full_name ?? "—"}</span>)}
            </div>
            {error && <p className="text-xs text-destructive">{error}</p>}
            <div className="flex justify-end">
              <Button onClick={() => void crear()} disabled={!puedeCrearGrupo || !groupName.trim() || selected.length === 0 || creando} className="h-10 rounded-full px-5">
                {creando ? <Loader2 className="h-4 w-4 animate-spin" /> : t("messenger.newChat.crearGrupo", { n: selected.length })}
              </Button>
            </div>
          </div>
        ) : (
          <>
            {paso === "gente" && selected.length > 0 && (
              <div className="flex max-h-24 shrink-0 flex-wrap gap-1.5 overflow-y-auto">
                {selected.map((id) => (
                  <span key={id} className="inline-flex items-center gap-1 rounded-full bg-foreground/[0.07] py-0.5 pl-1 pr-1.5 text-xs">
                    <UserAvatar name={profiles[id]?.full_name} src={profiles[id]?.avatar_url} seed={profiles[id]?.avatar_seed} size="xs" />
                    <span className="max-w-[8rem] truncate">{profiles[id]?.full_name ?? "—"}</span>
                    <button type="button" onClick={() => toggleSelect(id)} aria-label={t("messenger.nuevo.quitar", { n: profiles[id]?.full_name ?? "" })}
                      className="flex h-4 w-4 items-center justify-center rounded-full hover:bg-foreground/15"><X className="h-3 w-3" /></button>
                  </span>
                ))}
              </div>
            )}
            <div className="relative shrink-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input autoFocus placeholder={t("messenger.newChat.buscarUsuario")} className="h-10 rounded-full border-border/50 bg-background/40 pl-9 dark:bg-black/20"
                value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
              {paso === "chat" && puedeCrearGrupo && !q && (
                <button type="button" onClick={() => { setModo("grupo"); setPaso("gente"); }}
                  className="mb-1 flex w-full items-center gap-3 rounded-panel px-2.5 py-2 text-left transition-colors [@media(hover:hover)]:hover:bg-foreground/[0.04]">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Users className="h-5 w-5" /></span>
                  <span className="text-sm font-semibold">{t("messenger.sidebar.nuevoGrupo")}</span>
                </button>
              )}
              {paso === "chat" && puedeDifundir && !q && (
                <>
                  <button type="button" onClick={() => { setModo("difusion"); setListaId(null); setNombreLista(""); setPaso("gente"); }}
                    className="mb-1 flex w-full items-center gap-3 rounded-panel px-2.5 py-2 text-left transition-colors [@media(hover:hover)]:hover:bg-foreground/[0.04]">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Megaphone className="h-5 w-5" /></span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{t("messenger.difusion.nueva")}</span>
                      <span className="block truncate text-xs text-muted-foreground">{t("messenger.difusion.nuevaAyuda")}</span>
                    </span>
                  </button>
                  {listas.map((l) => (
                    <div key={l.id} className="group mb-1 flex items-center gap-1 rounded-panel [@media(hover:hover)]:hover:bg-foreground/[0.04]">
                      <button type="button" onClick={() => abrirLista(l)} className="flex min-w-0 flex-1 items-center gap-3 px-2.5 py-2 text-left">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-foreground/[0.07] text-muted-foreground"><Megaphone className="h-4 w-4" /></span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{l.nombre}</span>
                          <span className="block text-xs text-muted-foreground">{t("messenger.difusion.personas", { n: l.miembros.length })}</span>
                        </span>
                      </button>
                      <button type="button" onClick={() => void borrarLista(l.id)} aria-label={t("messenger.difusion.borrarLista", { n: l.nombre })}
                        title={t("messenger.difusion.borrarLista", { n: l.nombre })}
                        className="mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground opacity-60 hover:bg-foreground/[0.06] hover:text-destructive hover:opacity-100">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </>
              )}
              {filtrados.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">{t("messenger.newChat.noSeEncontraronUsuarios")}</p>
              ) : q ? (
                filtrados.map((p) => fila(p, paso === "gente"))
              ) : (
                porLetra.map(([letra, gente]) => (
                  <div key={letra}>
                    <p className="px-2.5 pb-1 pt-3 text-xs font-semibold text-primary">{letra}</p>
                    {gente.map((p) => fila(p, paso === "gente"))}
                  </div>
                ))
              )}
            </div>
            {paso === "gente" && (
              <div className="flex justify-end">
                <Button onClick={() => { setSearch(""); setPaso(modo === "difusion" ? "mensaje" : "datos"); }} disabled={selected.length === 0} className="h-10 rounded-full px-5">
                  {t("messenger.nuevo.siguiente")}
                </Button>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
});

NewChatModal.displayName = "NewChatModal";
export default NewChatModal;
