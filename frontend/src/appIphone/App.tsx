import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { SinTrabar } from "@/components/SinTrabar";
import { ReglasDeUso } from "@/components/ReglasDeUso";
import { AppNativa } from "@/components/AppNativa";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CallProvider } from "@/components/CallProvider";
import { PersistentCallProvider } from "@/components/PersistentCallProvider";
import PantallaDeCarga from "@/components/PantallaDeCarga";
import { AuthProvider } from "@/hooks/useAuth";
import { LanguageProvider } from "@/hooks/useLanguage";
import { OnlinePresenceProvider } from "@/hooks/useOnlinePresence";
import { useSkinSync } from "@/hooks/useSkin";
import { avisarSiNadieAviso } from "@/lib/avisoDeRespaldo";
import { ConPermiso } from "./ConPermiso";
import { ConSesion } from "./ConSesion";
import Marco from "./Marco";

// LAS PANTALLAS DE LA APP DE IPHONE, TODAS. Lo que no está en esta lista no viaja en la
// app: no se esconde, no existe (Apple, guía 2.5.19: nada oculto). Si se agrega una
// pantalla, va también en la ficha de la tienda (docs/app-iphone.md). La guarda del
// build (scripts/iphone/verificarPaquete.mjs) falla si entra un módulo de la web.
const Login = lazy(() => import("@/pages/Login"));
const ForgotPassword = lazy(() => import("@/pages/ForgotPassword"));
const ResetPassword = lazy(() => import("@/pages/ResetPassword"));
const Inicio = lazy(() => import("./Inicio"));
const Messenger = lazy(() => import("@/pages/Messenger"));
const ReportesDelChat = lazy(() => import("@/pages/messenger/ReportesDelChat"));
const CoworkPage = lazy(() => import("@/pages/cowork/CoworkPage"));
const MeetPage = lazy(() => import("@/pages/meet/MeetPage"));
const MeetGuestPage = lazy(() => import("@/pages/meet/MeetGuestPage"));
const MeetLinkPage = lazy(() => import("@/pages/meet/MeetLinkPage"));
const VideoCallPage = lazy(() => import("@/pages/VideoCallPage"));
const CalendarioPage = lazy(() => import("@/pages/calendario/CalendarioPage"));
const CorreoPage = lazy(() => import("@/pages/correo/CorreoPage"));
const CorreoConectarPage = lazy(() => import("@/pages/correo/CorreoConectarPage"));
const Notificaciones = lazy(() => import("@/pages/Notificaciones"));
const NotificacionesSettings = lazy(() => import("@/pages/ajustes/NotificacionesSettings"));
const Ajustes = lazy(() => import("./Ajustes"));

const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onError: (error, _variables, _context, mutation) => avisarSiNadieAviso(error, mutation),
  }),
  defaultOptions: { queries: { staleTime: 5 * 60_000, gcTime: 30 * 60_000, refetchOnWindowFocus: false, retry: 1 } },
});
const REINTENTOS = { retry: 3, retryDelay: (n: number) => Math.min(500 * 2 ** n, 8000) };
queryClient.setQueryDefaults(["user-role"], REINTENTOS);
queryClient.setQueryDefaults(["user-permissions"], REINTENTOS);

const Apariencia = () => { useSkinSync(); return null; };

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
      <TooltipProvider>
        <LanguageProvider>
          <AuthProvider>
            <OnlinePresenceProvider>
              <Apariencia />
              <Toaster />
              <Sonner />
              <BrowserRouter>
                <AppNativa />
                <SinTrabar modo="silencio" nombre="ReglasDeUso"><ReglasDeUso /></SinTrabar>
                <SinTrabar nombre="app">
                  <Suspense fallback={<PantallaDeCarga />}>
                    <Routes>
                      <Route path="/login" element={<Login />} />
                      <Route path="/forgot-password" element={<ForgotPassword />} />
                      <Route path="/reset-password" element={<ResetPassword />} />
                      <Route path="/entrar/:code" element={<MeetGuestPage />} />
                      <Route path="/unirse/:link" element={<MeetLinkPage />} />
                      <Route element={<ConSesion><CallProvider><PersistentCallProvider><Marco /></PersistentCallProvider></CallProvider></ConSesion>}>
                        <Route path="/dashboard" element={<Inicio />} />
                        <Route path="/messenger" element={<ConPermiso modulo="Messenger"><Messenger /></ConPermiso>} />
                        <Route path="/messenger/reportes" element={<ConPermiso modulo="Messenger"><ReportesDelChat /></ConPermiso>} />
                        <Route path="/cowork" element={<ConPermiso modulo="Cowork"><CoworkPage /></ConPermiso>} />
                        <Route path="/meet" element={<ConPermiso modulo="Meet"><MeetPage /></ConPermiso>} />
                        <Route path="/oficina/calendario" element={<ConPermiso modulo="Oficina" submodulo="Calendario"><CalendarioPage /></ConPermiso>} />
                        <Route path="/correo" element={<ConPermiso modulo="Correo"><CorreoPage /></ConPermiso>} />
                        <Route path="/correo/conectar" element={<CorreoConectarPage />} />
                        <Route path="/notificaciones" element={<Notificaciones />} />
                        <Route path="/ajustes/notificaciones" element={<NotificacionesSettings />} />
                        <Route path="/settings" element={<Ajustes />} />
                      </Route>
                      <Route path="/call/:roomName" element={<ConSesion><VideoCallPage /></ConSesion>} />
                      <Route path="*" element={<Navigate to="/dashboard" replace />} />
                    </Routes>
                  </Suspense>
                </SinTrabar>
              </BrowserRouter>
            </OnlinePresenceProvider>
          </AuthProvider>
        </LanguageProvider>
      </TooltipProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;
