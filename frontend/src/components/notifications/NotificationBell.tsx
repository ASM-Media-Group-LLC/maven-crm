import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Bell, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useNotifications } from "@/hooks/useNotifications";
import { usePermissions } from "@/hooks/usePermissions";
import { useToast } from "@/hooks/use-toast";
import { resolveDeepLink } from "@/lib/notificationHelpers";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { EN_IPHONE } from "@/lib/enIphone";
import NotificationItem from "./NotificationItem";
import { esDeArgos, esDeRrhh, sinLeer } from "./PiezasAviso";
import { BOTON_TOPBAR } from "@/components/dashboard/topbarStyles";
import type { Notification } from "@/hooks/useNotifications";
import { PendientesEnCampana, usePendientesDeGestion } from "@/components/hr/PendientesDeGestion";

// EL PANEL DE LA CAMPANA (Alvaro, 29/11/2026, foto en oscuro: «acá también la
// estética está mal, el diseño… y que en el teléfono quede todo bien»). Con la
// estética de Cowork y de las cabeceras compactas de Messenger/Correo:
//   · el vidrio de las superficies que flotan (glass-panel), 26rem de ancho y como
//     mucho ~70 % del alto, con su propio scroll;
//   · arriba «Notificaciones» + cuántas sin leer, y «Marcar todo como leído» en una
//     píldora fina;
//   · fichas Todas · Argos · RR. HH. · Menciones solo cuando separan algo (salen
//     de module_origin/type: no hay datos nuevos);
//   · «Pendientes del equipo» plegable, con filas finas;
//   · los avisos en filas planas con línea fina (PiezasAviso);
//   · abajo «Ver todas las notificaciones» en una píldora a todo lo ancho.
// En el teléfono (≤ 640 px) se abre como hoja desde abajo, con la rayita para
// arrastrarla y botones del tamaño del dedo.

type Filtro = "todas" | "argos" | "rrhh" | "menciones";

const FILTROS: Array<{ k: Filtro; etq: TranslationKey; es: (n: Notification) => boolean }> = [
  ...(EN_IPHONE ? [] : [
    { k: "argos" as const, etq: "shared.notif.filtro.argos" as const, es: esDeArgos },
    { k: "rrhh" as const, etq: "shared.notif.filtro.rrhh" as const, es: esDeRrhh },
  ]),
  // Que te nombren con @ (el trigger la marca con su tipo propio).
  { k: "menciones", etq: "shared.notif.filtro.menciones", es: (n) => n.type === TIPO_MENCION },
];

const TIPO_MENCION = "chat_mention";

const CONSULTA_TELEFONO = "(max-width: 640px)";
function useEsTelefono() {
  const leer = () => { try { return window.matchMedia(CONSULTA_TELEFONO).matches; } catch { return false; } };
  const [tel, setTel] = useState(leer);
  useEffect(() => {
    let mql: MediaQueryList;
    try { mql = window.matchMedia(CONSULTA_TELEFONO); } catch { return; }
    const cambio = () => setTel(mql.matches);
    cambio();
    mql.addEventListener?.("change", cambio);
    return () => mql.removeEventListener?.("change", cambio);
  }, []);
  return tel;
}

/** `verTodas`: a dónde lleva «Ver todas» (la página completa del equipo). En el
 *  portal de creadoras no hay esa página: null lo esconde. */
export default function NotificationBell({ verTodas = "/notificaciones" }: { verTodas?: string | null } = {}) {
  const navigate = useNavigate();
  // El panel va CONTROLADO para poder cerrarlo al navegar. Radix no lo cierra
  // por su cuenta cuando el clic ocurre DENTRO del panel, así que al ir a
  // /notificaciones el panel quedaba abierto tapando la página y había que dar
  // otro clic afuera. Igual que la nube de Messenger (MessagesBell).
  const [abierta, setAbierta] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const telefono = useEsTelefono();
  const { t } = useLanguage();
  const { toast } = useToast();
  const { canAccess } = usePermissions();
  const { notifications, markAsRead, markAllAsRead, archiveNotification } = useNotifications();

  // Los mensajes del Messenger YA NO alumbran acá: tienen su propia campana (la
  // nube, a la izquierda). Eran el 95% de todo lo que llegaba —17.901 de 18.877
  // en 30 días— y tapaban las notificaciones de verdad: vencimientos de
  // closers, evaluaciones, asignaciones. En /notificaciones se siguen viendo,
  // esa página es el archivo completo.
  // Las MENCIONES (`chat_mention`, las distingue el trigger) SÍ entran: que te
  // nombren con @ no es un mensaje cualquiera, y Jhon probó mencionarse desde la
  // cuenta test y no le llegó nada a ningún lado (16/09).
  const esMensaje = (n: Notification) =>
    n.module_origin === "messenger" && n.type === "chat_message";

  // En la campana del topbar solo mostramos las NO LEÍDAS. Las leídas
  // siguen accesibles en /notificaciones (la página completa). Sin este
  // filtro, las leídas se quedaban en la lista y daban la sensación de
  // que la campana no se "limpiaba" al verlas.
  const unread = notifications.filter(
    (n) => !esMensaje(n) && (n.status === "new" || (!n.status && !n.is_read)),
  );
  // Pendientes del equipo (28/11/2026): antes era un cuadro flotante que tapaba
  // la página; ahora suman al número y se listan arriba de los avisos.
  const pendientes = usePendientesDeGestion();
  const unreadCount = unread.length + pendientes.visibles.length;

  // Las fichas solo cuando separan algo: al menos un tipo con avisos y no todos de él.
  const conteo = FILTROS.map((f) => ({ k: f.k, etq: f.etq, n: unread.filter(f.es).length })).filter((f) => f.n > 0 && f.n < unread.length);
  const fichas = conteo.length > 0
    ? [{ k: "todas" as Filtro, etq: "shared.notif.filtro.todas" as TranslationKey, n: unread.length }, ...conteo]
    : [];
  const filtroVivo: Filtro = fichas.some((f) => f.k === filtro) ? filtro : "todas";
  const lista = filtroVivo === "todas" ? unread : unread.filter(FILTROS.find((f) => f.k === filtroVivo)!.es);

  const handleClick = (n: Notification) => {
    if (n.status === "new" || (!n.status && !n.is_read)) {
      markAsRead.mutate(n.id);
    }
    if (n.required_permission_module && !canAccess(n.required_permission_module, n.required_permission_submodule ?? undefined)) {
      toast({ title: t("common.noAccess"), description: t("common.noPermission"), variant: "destructive" });
      return;
    }
    const url = resolveDeepLink(n.reference_type, n.reference_id, n.deep_link_url);
    setAbierta(false);
    navigate(url);
  };

  const ir = (ruta: string) => { setAbierta(false); navigate(ruta); };

  const boton = (
    <Button variant="ghost" size="icon" className={BOTON_TOPBAR} title={t("topbar.notifications")}>
      <Bell className="h-[18px] w-[18px]" />
      {unreadCount > 0 && (
        <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold leading-none text-destructive-foreground ring-2 ring-background">
          {unreadCount > 9 ? "9+" : unreadCount}
        </span>
      )}
    </Button>
  );

  const titulo = t("topbar.notifications");
  const cabecera = (Titulo: (p: { children: ReactNode; className?: string }) => ReactNode) => (
    <div className="flex items-center gap-2 px-4 pb-2.5 pt-3.5">
      <Titulo className="font-display text-[15px] font-semibold leading-tight text-foreground">{titulo}</Titulo>
      {unreadCount > 0 && (
        <span className="rounded-full bg-primary/[0.14] px-2 py-0.5 text-[11px] font-semibold tabular-nums leading-4 text-primary"
          aria-label={t("shared.notif.sinLeer", { n: unreadCount })}>
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      )}
      {unread.length > 0 && (
        <button
          type="button"
          onClick={() => markAllAsRead.mutate()}
          className="ml-auto inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground [@media(hover:none)]:h-10 [@media(hover:none)]:px-3"
        >
          <CheckCheck className="h-3.5 w-3.5" aria-hidden />
          {t("shared.notif.markAll")}
        </button>
      )}
    </div>
  );

  const cuerpo = (
    <>
      {fichas.length > 0 && (
        <div className="px-3 pb-2.5">
          <div className="-mx-1 max-w-full overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div role="group" aria-label={t("shared.notif.filtro.etiqueta")} className="inline-flex h-8 items-center gap-0.5 rounded-full bg-foreground/[0.06] p-0.5 dark:bg-black/25 [@media(hover:none)]:h-10">
              {fichas.map((f) => (
                <button key={f.k} type="button" onClick={() => setFiltro(f.k)} aria-pressed={filtroVivo === f.k}
                  className={cn("inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium transition [@media(hover:none)]:h-9",
                    filtroVivo === f.k ? "bg-foreground/90 text-background shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                  {t(f.etq)}
                  <span className="tabular-nums opacity-60">{f.n}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-border/70 dark:border-white/[0.07]">
        <PendientesEnCampana visibles={pendientes.visibles} despues={pendientes.despues} ir={ir} />
        {unread.length === 0 ? (pendientes.visibles.length > 0 ? null : (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-success/[0.12] text-success" aria-hidden>
              <CheckCheck className="h-5 w-5" />
            </span>
            <p className="text-sm font-semibold text-foreground">{t("shared.notif.vacio.titulo")}</p>
            <p className="max-w-[16rem] text-xs leading-relaxed text-muted-foreground">{t("shared.notif.vacio.sub")}</p>
          </div>
        )) : lista.length === 0 ? (
          <p className="px-6 py-8 text-center text-xs text-muted-foreground">{t("shared.notif.filtro.nada")}</p>
        ) : (
          <div className="flex flex-col divide-y divide-border/70 dark:divide-white/[0.07]">
            {lista.slice(0, 50).map((n) => (
              <NotificationItem
                key={n.id}
                notification={n}
                onClickNotification={handleClick}
                onArchive={(id) => archiveNotification.mutate(id)}
                showArchive
              />
            ))}
          </div>
        )}
      </div>
      {verTodas && (
        <div className="border-t border-border/70 p-2 dark:border-white/[0.07]">
          <button
            type="button"
            onClick={() => ir(verTodas)}
            className="flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-foreground/[0.05] text-xs font-medium text-foreground/80 transition-colors hover:bg-foreground/[0.09] hover:text-foreground [@media(hover:none)]:h-11"
          >
            {t("shared.notif.seeAll")}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      )}
    </>
  );

  if (telefono) {
    return (
      <Sheet open={abierta} onOpenChange={setAbierta}>
        <SheetTrigger asChild>{boton}</SheetTrigger>
        <SheetContent
          side="bottom"
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="flex max-h-[85dvh] flex-col gap-0 rounded-t-3xl border-x-0 border-b-0 bg-popover p-0 shadow-[0_-12px_40px_-12px_hsl(0_0%_0%/0.35)] ring-0 backdrop-blur-none pb-[env(safe-area-inset-bottom)] [&>button:last-child]:hidden"
        >
          <Asa alCerrar={() => setAbierta(false)} etiqueta={t("shared.notif.cerrar")} />
          {cabecera(({ children, className }) => <SheetTitle className={className}>{children}</SheetTitle>)}
          <SheetDescription className="sr-only">{t("shared.notif.sinLeer", { n: unreadCount })}</SheetDescription>
          {cuerpo}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover open={abierta} onOpenChange={setAbierta}>
      <PopoverTrigger asChild>{boton}</PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        collisionPadding={12}
        // Sin anillo de foco en «Marcar todo» al abrir: el foco se queda en la campana.
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="glass-panel flex max-h-[min(70vh,40rem)] w-[26rem] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-panel p-0"
      >
        {cabecera(({ children, className }) => <h2 className={className}>{children}</h2>)}
        {cuerpo}
      </PopoverContent>
    </Popover>
  );
}

/** La rayita de arriba de la hoja: se arrastra hacia abajo (o se toca) para cerrar. */
function Asa({ alCerrar, etiqueta }: { alCerrar: () => void; etiqueta: string }) {
  const inicio = useRef<number | null>(null);
  return (
    <button
      type="button"
      aria-label={etiqueta}
      onClick={alCerrar}
      onTouchStart={(e) => { inicio.current = e.touches[0]?.clientY ?? null; }}
      onTouchEnd={(e) => {
        const y0 = inicio.current;
        inicio.current = null;
        if (y0 != null && (e.changedTouches[0]?.clientY ?? y0) - y0 > 40) alCerrar();
      }}
      className="flex h-6 w-full shrink-0 touch-none items-center justify-center pt-2"
    >
      <span className="h-1.5 w-10 rounded-full bg-foreground/20" aria-hidden />
    </button>
  );
}
