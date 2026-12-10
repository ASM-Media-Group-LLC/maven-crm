import { lazy, Suspense, useEffect } from "react";
import { esAppNativa } from "@/lib/appNativa";
import { destrabarToques } from "@/lib/destrabarToques";
import { DialogosDeModeracion } from "@/pages/messenger/components/Moderacion";
import { useMiTurno } from "@/hooks/useMiTurno";
import { AvisoNovedadTurno } from "@/components/turno/AvisoNovedadTurno";
import type { CSSProperties } from "react";
import { BarraDeLlamada } from "@/components/BarraDeLlamada";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { SinTrabar } from "@/components/SinTrabar";
import { PastillaSilencioTotal } from "@/components/cowork/SilencioTotal";
import { toast } from "sonner";
import { SidebarProvider } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import DashboardSidebar from "@/components/dashboard/DashboardSidebar";
import { MenuAngostoEnCorreo } from "@/components/dashboard/MenuAngostoEnCorreo";
import { instalarTablasMovil } from "@/lib/tablasMovil";
import DashboardTopbar from "@/components/dashboard/DashboardTopbar";
import BackToDashboardBar from "@/components/dashboard/BackToDashboardBar";
import { ChatProvider } from "@/hooks/ChatProvider";
import { useArgosEscritorio } from "@/hooks/useArgosEscritorio";
import { PantallazosSueltos } from "@/components/argos/PantallazosSueltos";
import { TypingInboxProvider } from "@/hooks/useTypingInbox";
import { MessengerDockProvider } from "@/components/messenger/MessengerDock";
// El aviso emergente trae react-markdown (~400 KB sin comprimir) y solo se
// dibuja cuando hay un anuncio pendiente: baja recién ahí, no en el arranque
// de toda la app (pantallas al instante, 19/11/2026).
const AnnouncementPopup = lazy(() => import("@/components/dashboard/AnnouncementPopup"));
import { ArgosVigilante } from "@/components/ArgosVigilante";
import { AvisoNasCaido } from "@/components/oficina/AvisoNasCaido";
import { RecordatorioComida } from "@/components/horarios/RecordatorioComida";
import { AvisoFueraDeCowork } from "@/components/cowork/AvisoFueraDeCowork";
import { AvisoAlertaGrave } from "@/components/hr/AvisoAlertaGrave";
import { useCoworkObligatorio, debeIrACowork } from "@/hooks/useCoworkObligatorio";
import { traducir } from "@/lib/i18n";
import { useAnnouncementsByChannel } from "@/hooks/useAnnouncements";
import { useWaInboxNotifications } from "@/hooks/useWaInboxNotifications";
import { useTgInboxNotifications } from "@/hooks/useTgInboxNotifications";
import { useMessengerNotifications } from "@/hooks/useMessengerNotifications";
import { PausaDelServidor } from "@/components/horarios/PausaDelServidor";
import { TarjetaAvisosCelular } from "@/components/pwa/TarjetaAvisosCelular";
import { useNavegarDesdeNotificacion } from "@/hooks/useNavegarDesdeNotificacion";

// Persistent shell for protected pages. Mounting Sidebar + Topbar (plus
// global overlays like the ClariAi FAB and announcement popups) at the
// route layout level — instead of inside every page wrapper — lets
// React Router swap only the inner content via <Outlet />.
//
// Casi todas las páginas del sidebar se importan eager en App.tsx, así que
// la navegación entre ellas es instantánea. Las lazy (/inbox, /correo,
// /grabaciones, etc.) se cubren con el Suspense de acá abajo: el fallback
// vive DENTRO del área de contenido, con sidebar y topbar montados, para
// que cargar un chunk se sienta como cambio de tab y no como reload
// completo (el Suspense raíz de App.tsx tapaba toda la pantalla con el
// splash del logo a los 180ms — exactamente lo que quería evitar).

// Fallback liviano solo para el área de contenido: barra fina arriba +
// skeleton, con el mismo fade retrasado del splash para que un chunk
// cacheado no flashee nada.
const ContentLoadingFallback = () => (
  <div className="relative flex-1 min-h-0 overflow-hidden">
    <div className="absolute inset-x-0 top-0 z-10 h-0.5 overflow-hidden">
      <div className="h-full w-1/3 animate-[loading-bar_1.2s_ease-in-out_infinite] bg-primary" />
    </div>
    <div
      className="space-y-4 p-6 opacity-0"
      style={{ animation: "delayed-fade-in 0.25s ease-out 0.18s forwards" }}
    >
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-4 w-96 max-w-full" />
      <div className="grid gap-4 pt-4 sm:grid-cols-2 lg:grid-cols-4">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
      <Skeleton className="h-64 w-full" />
    </div>
  </div>
);
const AppShell = () => {
  // El <title> estático de index.html es el de la portada (para Google y las
  // tarjetas de WhatsApp/LinkedIn). Adentro de la app la pestaña dice "Maven".
  useEffect(() => {
    document.title = "Maven";
  }, []);
  // Los <table> crudos (clase tabla-movil) se vuelven tarjetas en el teléfono;
  // acá se les ponen los rótulos de columna. Ver lib/tablasMovil.ts.
  useEffect(() => instalarTablasMovil(), []);
  // App de computador: guarda para Argos qué app/página estuvo al frente (17/11/2026).
  useArgosEscritorio();
  // La tarjeta del turno pone la bandera «en turno»; aquí también se lee para que
  // valga aunque el menú esté plegado o en el teléfono (19/11/2026).
  useMiTurno();

  const { popups } = useAnnouncementsByChannel();
  // Aviso global de WhatsApp/Telegram entrante (sonido + notificación del navegador),
  // funcione donde funcione el usuario dentro de Maven (no solo en las bandejas).
  useWaInboxNotifications();
  useTgInboxNotifications();
  // Messenger interno global: ack "entregado" (✓✓ gris aunque no estés en /messenger) +
  // sonido y notificación del navegador al llegar un mensaje (salvo conversación silenciada).
  useMessengerNotifications();
  // Al tocar una notificación push, el service worker enfoca esta ventana y le
  // pide navegar a la conversación (postMessage "abrir-url").
  useNavegarDesdeNotificacion();
  // Todos adentro de Cowork (Alvaro, 13/11/2026): quien debe estar y no está en su
  // sala no usa el resto de Maven; se le manda a Cowork (ver useCoworkObligatorio).
  const { pathname } = useLocation();
  const { estado: estadoCowork, enSalaAqui } = useCoworkObligatorio();
  // En la app de iPhone no hay vigilancia ni Cowork obligatorio: el celular no marca
  // turno (PR 376) y Apple revisa la app como herramienta para hablar con el equipo.
  const enApp = esAppNativa();
  const irACowork = !enApp && debeIrACowork(estadoCowork, enSalaAqui, pathname);
  // Si un menú se cerró de golpe al cambiar de pantalla, la página no queda sin toques.
  useEffect(() => {
    const t1 = window.setTimeout(() => destrabarToques(), 50);
    const t2 = window.setTimeout(() => destrabarToques(), 500);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); };
  }, [pathname]);
  useEffect(() => {
    if (irACowork) toast.info(traducir("int.coworkObligatorio.aviso"), { id: "cowork-obligatorio", duration: 8_000 });
  }, [irACowork]);

  return (
    // El buzón de tecleo va POR FUERA del ChatProvider: este árbol contiene las
    // dos superficies que lo consumen — la nubecita (DashboardTopbar) y el
    // sidebar del Messenger (el Outlet) — y así se monta una sola vez.
    <TypingInboxProvider>
    <ChatProvider>
    {/* Reportar y bloquear en el chat (Moderacion.tsx): diálogos montados una vez. */}
    <DialogosDeModeracion />
    {/* Pantallazos cada 10 minutos sin Cowork, si la Posición los tiene (09/12/2026). */}
    <PantallazosSueltos />
    <MessengerDockProvider>
    {/* defaultOpen=false: el menú arranca como RIEL fino de iconos (la barra
        del link). Nada se pierde — cada icono abre su menú flotante con todo, y
        el riel se puede expandir con su tirador o ⌘B. */}
    {/* El menú arranca ABIERTO y compacto (Alvaro, 18/11/2026: «prefiero tener
        a Maven que me reciba abierto el lado izquierdo, pero con buena
        estética… está muy grande»): 13.5rem en vez de 16rem. Se pliega con
        el botón del propio menú o con ⌘B. */}
    {/* 15rem (07/12/2026, Alvaro: «tiene que tener su espacio, aire»): con la lupa,
        los mensajes, los avisos y plegar arriba, en 13.5rem no cabían y el de plegar
        quedaba debajo de la franja de la llamada. */}
    <SidebarProvider defaultOpen style={{ "--sidebar-width": "15rem" } as CSSProperties}>
      {/* alto-de-la-app = h-dvh (no h-screen: en mobile el alto dinámico descuenta el
          teclado virtual y la barra del navegador, así el composer del Messenger no
          queda tapado) MÁS la compensación de la PWA instalada de iPhone, donde 100dvh
          se queda corto en el alto de la barra de estado (ver lib/altoDeLaApp.ts). */}
      {/* UNA SOLA PIEZA (Alvaro, 01/12/2026: «todo ese marco negro nada más ensucia…
          el menú y el contenido deberían ser todo pegado», como Infloww/BLU): el
          menú va pegado a la izquierda con una línea fina y el contenido llena el
          resto, sin tarjeta, borde ni espacio negro alrededor.
          (Antes: cascarón FLOTANTE — el riel flotaba con su propio aire
          (variant floating); la columna derecha agrega aire arriba/derecha/abajo
          y separa la barra del contenido. Por los huecos asoma la atmósfera
          (.fondo-glass-sutil). El contenido vive dentro de un panel de vidrio.
          El cascarón nunca scrollea (overflow-hidden + alto fijo): cada página
          maneja su propio scroll adentro — contrato que ya existía. */}
      <div className="fondo-glass flex alto-de-la-app w-full overflow-hidden">
        <DashboardSidebar />
        {/* En el correo el menú se encoge solo y deja su lugar a las carpetas (08/12/2026). */}
        <MenuAngostoEnCorreo />
        <div className="flex flex-1 flex-col min-w-0">
          <SinTrabar modo="silencio" nombre="DashboardTopbar"><DashboardTopbar /></SinTrabar>
          {/* La llamada abierta en otra pestaña o ventana: volver o colgar (18/11/2026). */}
          <SinTrabar modo="silencio" nombre="BarraDeLlamada"><BarraDeLlamada /></SinTrabar>
          <SinTrabar modo="silencio" nombre="BackToDashboardBar"><BackToDashboardBar /></SinTrabar>
          <SinTrabar modo="silencio" nombre="AvisoNasCaido"><AvisoNasCaido /></SinTrabar>
          {/* Celular: «¿Activar avisos en este celular?» hasta que estén activos (02/12/2026). */}
          <SinTrabar modo="silencio" nombre="TarjetaAvisosCelular"><TarjetaAvisosCelular /></SinTrabar>
          {/* Pendientes y funciones sin usar, para quien cuadra a los empleados (27/11/2026). */}
          {/* Hora de comida del plan o de RR. HH.: un recordatorio al día, en turno (27/11/2026). */}
          {!enApp && <SinTrabar modo="silencio" nombre="RecordatorioComida"><RecordatorioComida /></SinTrabar>}
          {/* Argos: en su turno y fuera de Cowork → cartel + voz en cualquier página (13/11/2026). */}
          {!enApp && <SinTrabar modo="silencio" nombre="AvisoFueraDeCowork"><AvisoFueraDeCowork /></SinTrabar>}
          {/* Argos: 10 min sin actividad o 1 h fuera del trabajo → cartel + voz (19/11/2026). */}
          {!enApp && <SinTrabar modo="silencio" nombre="AvisoAlertaGrave"><AvisoAlertaGrave /></SinTrabar>}
          {/* Desde el 20/11 se marca entrada, pausa y salida: el aviso, una vez. */}
          <SinTrabar modo="silencio" nombre="AvisoNovedadTurno"><AvisoNovedadTurno /></SinTrabar>
          {/* Silencio total prendido: la pastilla «En silencio · Quitar» (02/12/2026). */}
          <SinTrabar modo="silencio" nombre="PastillaSilencioTotal"><PastillaSilencioTotal /></SinTrabar>
          <main className="panel-unido estilo-plano relative flex flex-1 flex-col min-h-0 overflow-hidden">
            <SinTrabar llave={pathname} nombre="pantalla">
              <Suspense fallback={<ContentLoadingFallback />}>
                {irACowork ? <Navigate to="/cowork" replace /> : <Outlet />}
              </Suspense>
            </SinTrabar>
          </main>
        </div>
      </div>
      {popups.length > 0 && <SinTrabar modo="silencio" nombre="AnnouncementPopup"><Suspense fallback={null}><AnnouncementPopup popups={popups} /></Suspense></SinTrabar>}
      {/* Argos vigilante: monitor a nivel de toda la app (cámara propia, sin
          LiveKit). El hook se autogatea (no-admin + interruptores); off por defecto. */}
      {!enApp && <SinTrabar modo="silencio" nombre="ArgosVigilante"><ArgosVigilante /></SinTrabar>}
      {/* La pausa según la base: Argos calla en la comida aunque se abra desde el menú (01/12/2026). */}
      <PausaDelServidor />
    </SidebarProvider>
    </MessengerDockProvider>
    </ChatProvider>
    </TypingInboxProvider>
  );
};

export default AppShell;
