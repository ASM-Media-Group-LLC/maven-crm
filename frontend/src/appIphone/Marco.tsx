import { Suspense, useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { SinTrabar } from "@/components/SinTrabar";
import PantallaDeCarga from "@/components/PantallaDeCarga";
import { BarraDeLlamada } from "@/components/BarraDeLlamada";
import { PastillaSilencioTotal } from "@/components/cowork/SilencioTotal";
import { TarjetaAvisosCelular } from "@/components/pwa/TarjetaAvisosCelular";
import MessagesBell from "@/components/messenger/MessagesBell";
import { MessengerDockProvider } from "@/components/messenger/MessengerDock";
import NotificationBell from "@/components/notifications/NotificationBell";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { ChatProvider } from "@/hooks/ChatProvider";
import { useMessengerNotifications } from "@/hooks/useMessengerNotifications";
import { TypingInboxProvider } from "@/hooks/useTypingInbox";
import { destrabarToques } from "@/lib/destrabarToques";
import { DialogosDeModeracion } from "@/pages/messenger/components/Moderacion";
import Menu from "./Menu";

/** El marco de la app de iPhone: barra de arriba, menú y la pantalla. */
export default function Marco() {
  const { pathname } = useLocation();
  useMessengerNotifications();
  useEffect(() => {
    const t1 = window.setTimeout(() => destrabarToques(), 50);
    const t2 = window.setTimeout(() => destrabarToques(), 500);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); };
  }, [pathname]);

  return (
    <TypingInboxProvider>
      <ChatProvider>
        <DialogosDeModeracion />
        <MessengerDockProvider>
          <SidebarProvider defaultOpen>
            <div className="fondo-glass flex alto-de-la-app w-full overflow-hidden">
              <Menu />
              <div className="flex min-w-0 flex-1 flex-col">
                <header className="z-30 box-content flex h-14 shrink-0 items-center gap-2 border-b border-border/50 bg-background/80 px-3 pt-safe backdrop-blur-xl [[data-chat-abierto]_&]:hidden">
                  <SidebarTrigger />
                  <span className="flex-1" />
                  <MessagesBell />
                  <NotificationBell />
                </header>
                <SinTrabar modo="silencio" nombre="BarraDeLlamada"><BarraDeLlamada /></SinTrabar>
                <SinTrabar modo="silencio" nombre="TarjetaAvisosCelular"><TarjetaAvisosCelular /></SinTrabar>
                <SinTrabar modo="silencio" nombre="PastillaSilencioTotal"><PastillaSilencioTotal /></SinTrabar>
                <main className="panel-unido estilo-plano relative flex min-h-0 flex-1 flex-col overflow-hidden">
                  <SinTrabar llave={pathname} nombre="pantalla">
                    <Suspense fallback={<PantallaDeCarga dentro />}><Outlet /></Suspense>
                  </SinTrabar>
                </main>
              </div>
            </div>
          </SidebarProvider>
        </MessengerDockProvider>
      </ChatProvider>
    </TypingInboxProvider>
  );
}
