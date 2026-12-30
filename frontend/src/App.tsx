import { usaCorreoMaven } from "@/lib/correo/conexion";
import { lazy, Suspense } from "react";
import { SinTrabar } from "@/components/SinTrabar";
import { ReglasDeUso } from "@/components/ReglasDeUso";
import { Toaster } from "@/components/ui/toaster";
import AvisoMudanzaDominio from "@/components/AvisoMudanzaDominio";
import AvisoRelojDesfasado from "@/components/AvisoRelojDesfasado";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { avisarSiNadieAviso } from "@/lib/avisoDeRespaldo";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { AuthProvider } from "@/hooks/useAuth";
import { AvisoSoloApp } from "@/components/CoworkSoloApp";
import { EntradaComoZoom } from "@/pages/meet/EntradaComoZoom";
import { AbrirEnApp } from "@/components/AbrirEnApp";
import { AppNativa } from "@/components/AppNativa";
import { AvisoActualizacionApp } from "@/components/AvisoActualizacionApp";
import { CartelVersionNueva } from "@/components/CartelVersionNueva";
import { BannerVerComo } from "@/components/BannerVerComo";
import { HorariosObligatorios } from "@/components/horarios/HorariosObligatorios";
import { CasosObligatorios } from "@/components/hr/CasosObligatorios";
import { RelojDeLaEmpresa } from "@/components/ajustes/TarjetaHoraEmpresa";
import { NovedadesApp } from "@/components/NovedadesApp";
import { AppLiviana } from "@/components/AppLiviana";
import { useSkinSync } from "@/hooks/useSkin";
import { LanguageProvider, idiomaInicial } from "@/hooks/useLanguage";
import { IDIOMAS } from "@/lib/idiomas";
import { OnlinePresenceProvider } from "@/hooks/useOnlinePresence";
import ProtectedRoute from "@/components/ProtectedRoute";
import PermissionRoute from "@/components/PermissionRoute";
import RutaDeVigilancia from "@/components/vigilancia/RutaDeVigilancia";
import CreadorRosterRoute from "@/components/CreadorRosterRoute";
import AdminRoute from "./components/AdminRoute";
import AppShell from "@/components/dashboard/AppShell";
import { CallProvider } from "@/components/CallProvider";
import { PersistentCallProvider } from "@/components/PersistentCallProvider";
import PantallaDeCarga from "@/components/PantallaDeCarga";

// All sidebar-reachable pages are imported eagerly so the FIRST nav to
// each one is instant — no chunk download, no spinner. The initial
// bundle is a bit larger but the in-app navigation feels native, which
// the user expects ("se siente como en otros CRMs").
//
// Only pages that are public, full-screen, or rarely visited stay
// lazy (login forgot/reset, video calls, share tokens).

const Portada = lazy(() => import("./pages/portada/Portada"));
const ReportesDelChat = lazy(() => import("./pages/messenger/ReportesDelChat"));
const Privacidad = lazy(() => import("./pages/portada/Privacidad"));
const Documentacion = lazy(() => import("./pages/portada/Documentacion"));
const DiagnosticoPantalla = lazy(() => import("./pages/DiagnosticoPantalla"));
const Login = lazy(() => import("./pages/Login"));
// Registro solo desde la portada y la vuelta de Stripe (vagón 7, 19/11/2026).
const Empezar = lazy(() => import("./pages/cobros/Empezar"));
const Bienvenido = lazy(() => import("./pages/cobros/Bienvenido"));
const NotFound = lazy(() => import("./pages/NotFound"));

// Rare / public — kept lazy.
const Concepto = lazy(() => import("./pages/portada/Concepto"));
// SEGURIDAD: página de login de demo (roles de prueba + contraseña hardcodeada).
// Solo en desarrollo: en prod no se rutea NI se bundlea (la rama queda muerta y
// el chunk —con la contraseña— se elimina por tree-shaking en el build de prod).
const Credentials = import.meta.env.DEV ? lazy(() => import("./pages/Credentials")) : null;
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
// «Crear mi contraseña»: la invitación del Dueño de un cliente nuevo (solo edificio).
const CrearContrasena = lazy(() => import("./pages/plataforma/CrearContrasena"));
const ChatterPublicView = lazy(() => import("./pages/ChatterPublicView"));
const PaginaAportar = lazy(() => import("./pages/aportar/PaginaAportar"));
const VideoCallPage = lazy(() => import("./pages/VideoCallPage"));
const CoworkPage = lazy(() => import("./pages/cowork/CoworkPage"));
const MeetPage = lazy(() => import("./pages/meet/MeetPage"));
const MeetGuestPage = lazy(() => import("./pages/meet/MeetGuestPage"));
const MeetLinkPage = lazy(() => import("./pages/meet/MeetLinkPage"));
// Portal de creadoras: su espacio, fuera del AppShell del equipo.
const PortalLayout = lazy(() => import("./pages/portal/PortalLayout"));
const PortalInicio = lazy(() => import("./pages/portal/PortalInicio"));
const PortalPedidos = lazy(() => import("./pages/portal/PortalPedidos"));
const PortalFicha = lazy(() => import("./pages/portal/PortalFicha"));
const PortalContenido = lazy(() => import("./pages/portal/PortalContenido"));
const PortalAjustes = lazy(() => import("./pages/portal/PortalAjustes"));
const PortalEntrar = lazy(() => import("./pages/portal/PortalEntrar"));
const PortalContrasena = lazy(() => import("./pages/portal/PortalContrasena"));
const GrabacionesPage = lazy(() => import("./pages/grabaciones/GrabacionesPage"));
const OficinaPage = lazy(() => import("./pages/oficina/OficinaPage"));
const CalendarioPage = lazy(() => import("./pages/calendario/CalendarioPage"));
const DocumentoPage = lazy(() => import("./pages/oficina/DocumentoPage"));
const DrivePage = lazy(() => import("./pages/oficina/DrivePage"));
const EspacioNasPage = lazy(() => import("./pages/oficina/EspacioNasPage"));
const CostosPage = lazy(() => import("./pages/oficina/CostosPage"));
const ArchivoDelDrivePage = lazy(() => import("./pages/oficina/ArchivoDelDrivePage"));
const LinksDeSubidaPage = lazy(() => import("./pages/oficina/LinksDeSubidaPage"));
// Guía de conexión (17/11/2026): probar el internet y consejos para que la
// llamada no se caiga. Para todos, sin permiso de módulo (lib/guiaConexion.ts).
const GuiaConexionPage = lazy(() => import("./pages/conexion/GuiaConexionPage"));
// Guía para instalar la app de Maven (18/11/2026): desde el viernes 20/11 Cowork
// en el computador va solo en la app. Para todos, sin permiso de módulo (lib/guiaApp.ts).
const GuiaAppPage = lazy(() => import("./pages/guiaApp/GuiaAppPage"));
// Correo (Zoho detrás). Ya está en UNIVERSAL_MODULES (usePermissions), o sea que
// se ve por default como Messenger/Cowork/Meet; un admin puede apagárselo a un rol
// desde Administración → Roles, donde ahora figura (MODULES_CONFIG en useRoles.ts).
const MavenMail = lazy(() => import("./pages/correo/MavenMail"));
const CorreoPage = lazy(() => import("./pages/correo/CorreoPage"));
const CorreoConectarPage = lazy(() => import("./pages/correo/CorreoConectarPage"));
const InboxPage = lazy(() => import("./pages/inbox/InboxPage"));
const InboxChannelsPage = lazy(() => import("./pages/inbox/ChannelsPage"));
const InboxBotsPage = lazy(() => import("./pages/inbox/BotsPage"));
const InboxAnalyticsPage = lazy(() => import("./pages/inbox/InboxAnalyticsPage"));
const TelegramChannelsPage = lazy(() => import("./pages/telegram/TelegramChannelsPage"));
const TelegramInboxPage = lazy(() => import("./pages/telegram/TelegramInboxPage"));
const OpportunitiesPage = lazy(() => import("./pages/opportunities/OpportunitiesPage"));


// Eager — main CRM pages.
const DesignSystem = lazy(() => import("./pages/DesignSystem"));
const Docs = lazy(() => import("./pages/Docs"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Dashboard2 = lazy(() => import("./pages/Dashboard2"));
const PanelDeControl = lazy(() => import("./pages/PanelDeControl"));

// Sales

// Creadores
const Creadores = lazy(() => import("./pages/Creadores"));
const CreadorasDashboardPage = lazy(() => import("./pages/creadores/CreadorasDashboardPage"));
const OnboardingPage = lazy(() => import("./pages/creadores/onboarding/OnboardingPage"));
const OnboardingWizardPage = lazy(() => import("./pages/creadores/onboarding/OnboardingWizardPage"));
const OffboardingListPage = lazy(() => import("./pages/creadores/offboarding/OffboardingListPage"));
const OffboardingDetailPage = lazy(() => import("./pages/creadores/offboarding/OffboardingDetailPage"));
const NuevoCreador = lazy(() => import("./pages/NuevoCreador"));
const CreadorProfile = lazy(() => import("./pages/CreadorProfile"));

// Teléfonos (cloud phones)
const TelefonosPage = lazy(() => import("./pages/telefonos/TelefonosPage"));

// LeadGen / Closers / Contactos
const LeadGen = lazy(() => import("./pages/LeadGen"));
const LeadGenBaseDatos = lazy(() => import("./pages/LeadGenBaseDatos"));
const Closers = lazy(() => import("./pages/Closers"));
const Tickets = lazy(() => import("./pages/Tickets"));
const Promolog = lazy(() => import("./pages/Promolog"));
const Parrilla = lazy(() => import("./pages/Parrilla"));
const Personalizados = lazy(() => import("./pages/personalizados/PersonalizadosPage"));
const ChatterHorarios = lazy(() => import("./pages/chatters/horarios/HorariosPage"));
const ChatterEvaluator = lazy(() => import("./pages/ChatterEvaluator"));
const ScouterAssist = lazy(() => import("./pages/scouter/ScouterAssist"));
const AgencyQA = lazy(() => import("./pages/agency-qa/AgencyQA"));
const ChatterProfileDetail = lazy(() => import("./pages/ChatterProfileDetail"));
const ChatterProfileEdit = lazy(() => import("./pages/ChatterProfileEdit"));
const ChatterAdmin = lazy(() => import("./pages/ChatterAdmin"));
const ChatterHistory = lazy(() => import("./pages/ChatterHistory"));
const ChatterHistorySessionDetail = lazy(() => import("./pages/chatter-evaluator/HistorySessionDetail"));
const ChatterWorkspace = lazy(() => import("./pages/ChatterWorkspace"));
const ChatterRendimiento = lazy(() => import("./pages/chatters/ChatterRendimiento"));
const Contactos = lazy(() => import("./pages/Contactos"));
const NuevoContacto = lazy(() => import("./pages/NuevoContacto"));

// Admin
const AdminUsuarios = lazy(() => import("./pages/admin/AdminUsuarios"));
const CentroOperaciones = lazy(() => import("./pages/admin/CentroOperaciones"));
const AuditoriaRoles = lazy(() => import("./pages/admin/AuditoriaRoles"));
const CoworkVsHubstaff = lazy(() => import("./pages/admin/CoworkVsHubstaff"));
const HorariosPage = lazy(() => import("./pages/admin/HorariosPage"));
const TardanzasPage = lazy(() => import("./pages/admin/TardanzasPage"));
const SaludPage = lazy(() => import("./pages/admin/SaludPage"));
const ReporteHorasPage = lazy(() => import("./pages/admin/ReporteHorasPage"));
const VirtualOfficePage = lazy(() => import("./pages/oficina-ai/VirtualOfficePage"));


// Misc
const Roadmap = lazy(() => import("./pages/Roadmap"));
const Messenger = lazy(() => import("./pages/Messenger"));
const Notificaciones = lazy(() => import("./pages/Notificaciones"));
const NotificacionesSettings = lazy(() => import("./pages/ajustes/NotificacionesSettings"));
const Settings = lazy(() => import("./pages/Settings"));
const RolesYAccesos = lazy(() => import("./pages/ajustes/RolesYAccesos"));

/** Los links viejos de Ajustes → Posiciones (?persona=, ?organigrama) abren su
 *  lugar dentro de «Roles y accesos». */
function AVerRoles() {
  const { search } = useLocation();
  const viejo = new URLSearchParams(search);
  const nuevo = new URLSearchParams();
  nuevo.set("s", viejo.has("persona") ? "personas" : viejo.has("organigrama") ? "organigrama" : "posiciones");
  if (viejo.get("persona")) nuevo.set("persona", viejo.get("persona")!);
  return <Navigate to={`/ajustes/roles?${nuevo.toString()}`} replace />;
}
const EmpresaAjustes = lazy(() => import("./pages/ajustes/Empresa"));

// HR — eager. The user navigates between subtabs constantly.
const HRLayout = lazy(() => import("./pages/hr/HRLayout"));
const HRDashboard = lazy(() => import("./pages/hr/HRDashboard"));
const EmployeeDirectory = lazy(() => import("./pages/hr/EmployeeDirectory"));
const EmployeeNew = lazy(() => import("./pages/hr/EmployeeNew"));
const EmployeeProfile = lazy(() => import("./pages/hr/EmployeeProfile"));
const HRAbsences = lazy(() => import("./pages/hr/HRAbsences"));
const HRIncidents = lazy(() => import("./pages/hr/HRIncidents"));
const HRApplicants = lazy(() => import("./pages/hr/HRApplicants"));
const HRTraining = lazy(() => import("./pages/hr/HRTraining"));
const HRTrainingChatters = lazy(() => import("./pages/hr/HRTrainingChatters"));
const HRTrainingTech = lazy(() => import("./pages/hr/HRTrainingTech"));
const HRPerformance = lazy(() => import("./pages/hr/HRPerformance"));
const HRPerformanceNew = lazy(() => import("./pages/hr/HRPerformanceNew"));
const HRAttendance = lazy(() => import("./pages/hr/HRAttendance"));
const HRVacations = lazy(() => import("./pages/hr/HRVacations"));
const HRPermisos = lazy(() => import("./pages/hr/HRPermisos"));
const HRPermisoNew = lazy(() => import("./pages/hr/HRPermisoNew"));
const HROvertimeDetail = lazy(() => import("./pages/hr/HROvertimeDetail"));
const HRHourBank = lazy(() => import("./pages/hr/HRHourBank"));
const HRIncidentNew = lazy(() => import("./pages/hr/HRIncidentNew"));
const HRApplicantNew = lazy(() => import("./pages/hr/HRApplicantNew"));
const HROnboarding = lazy(() => import("./pages/hr/HROnboarding"));
const HROnboardingNew = lazy(() => import("./pages/hr/HROnboardingNew"));
const HROffboarding = lazy(() => import("./pages/hr/HROffboarding"));
const HROffboardingNew = lazy(() => import("./pages/hr/HROffboardingNew"));
const HRMonitoring = lazy(() => import("./pages/hr/HRMonitoring"));
const HRMonitorIA = lazy(() => import("./pages/hr/HRMonitorIA"));
const HorariosEquipo = lazy(() => import("./pages/hr/HorariosEquipo"));
const PausasEquipo = lazy(() => import("./pages/hr/PausasEquipo"));
const Planilla = lazy(() => import("./pages/hr/Planilla"));
const MiPago = lazy(() => import("./pages/hr/MiPago"));
const HojaDeHoras = lazy(() => import("./pages/hr/HojaDeHoras"));
const ReportesHoras = lazy(() => import("./pages/hr/ReportesHoras"));
const Ausencias = lazy(() => import("./pages/hr/Ausencias"));
const CasoArgos = lazy(() => import("./pages/argos/CasoArgos"));
const ResumenArgos = lazy(() => import("./pages/argos/ResumenArgos"));
const HRExpediente = lazy(() => import("./pages/hr/HRExpediente"));
const EnVivoPersona = lazy(() => import("./pages/hr/EnVivoPersona"));
const CifraDeHoy = lazy(() => import("./pages/hoy/CifraDeHoy"));
// La plataforma Maven (dueño → clientes → trabajadores). Apagada = manda a /dashboard.
const PlataformaRaiz = lazy(() => import("./pages/plataforma/PlataformaRaiz"));
const PlataformaGuarda = lazy(() => import("./pages/plataforma/PlataformaRaiz").then((m) => ({ default: m.Guarda })));
const PanelDueno = lazy(() => import("./pages/plataforma/PanelDueno"));
const EquipoMaven = lazy(() => import("./pages/plataforma/EquipoMaven"));
const MiEmpresa = lazy(() => import("./pages/plataforma/MiEmpresa"));
const MiPlanYPagos = lazy(() => import("./pages/plataforma/MiPlanYPagos"));
const ArgosComparativo = lazy(() => import("./pages/hr/ArgosComparativo"));
const ArgosAjustes = lazy(() => import("./pages/hr/ArgosAjustes"));
const HRDirectoryLookup = lazy(() => import("./pages/hr/HRDirectoryLookup"));
const HROrganigrama = lazy(() => import("./pages/hr/HROrganigrama"));
const HRDeductions = lazy(() => import("./pages/hr/HRDeductions"));
const HRDeductionNew = lazy(() => import("./pages/hr/HRDeductionNew"));
const HRAnnouncements = lazy(() => import("./pages/hr/HRAnnouncements"));
const HRPersonnel = lazy(() => import("./pages/hr/HRPersonnel"));
const HRPersonCard = lazy(() => import("./pages/hr/HRPersonCard"));
const HRPayroll = lazy(() => import("./pages/hr/HRPayroll"));

// Finanzas — eager.
const FinanzasLayout = lazy(() => import("./pages/finanzas/FinanzasLayout"));
const FinanzasDashboard = lazy(() => import("./pages/finanzas/FinanzasDashboard"));
const NominaPage = lazy(() => import("./pages/finanzas/nomina/NominaPage"));
const FacturacionPage = lazy(() => import("./pages/finanzas/facturacion/FacturacionPage"));
const NuevoInvoice = lazy(() => import("./pages/finanzas/facturacion/NuevoInvoice"));
const NuevaNotaPago = lazy(() => import("./pages/finanzas/facturacion/NuevaNotaPago"));
const TemplatesPage = lazy(() => import("./pages/finanzas/facturacion/TemplatesPage"));
const ControlFinancieroPage = lazy(() => import("./pages/finanzas/control/ControlFinancieroPage"));
const ReportesPage = lazy(() => import("./pages/finanzas/reportes/ReportesPage"));
const ConfiguracionPage = lazy(() => import("./pages/finanzas/configuracion/ConfiguracionPage"));
const CollectionsPage = lazy(() => import("./pages/finanzas/collections/CollectionsPage"));
const HorasVariablesPage = lazy(() => import("./pages/finanzas/horas-variables/HorasVariablesPage"));

const queryClient = new QueryClient({
  // Si una mutación falla y nadie lo dice (sin onError propio ni aviso en su
  // catch), sale un aviso con el mensaje amigable (lib/avisoDeRespaldo.ts).
  mutationCache: new MutationCache({
    onError: (error, _variables, _context, mutation) => avisarSiNadieAviso(error, mutation),
  }),
  defaultOptions: {
    queries: {
      // Bumped from 60s to 5min: most app data (user profile, permissions,
      // sidebar counts, tab badges) doesn't need to refetch on every nav.
      // The pages that DO want fresher data already pass their own
      // staleTime/refetchInterval.
      staleTime: 5 * 60_000,
      // Bumped from default (5min) to 30min so cached queries survive a
      // few nav round-trips — switching to a tab and back instantly
      // re-uses the data instead of triggering a "loading" state.
      gcTime: 30 * 60_000,
      // Was true. Every time the user came back to the tab the entire
      // app's queries refired, which is a big chunk of the "feels like a
      // full reload" perception. Pages that want fresh-on-focus opt in
      // explicitly via their own useQuery options.
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

// El ROL y los PERMISOS deciden qué ve cada persona: si su consulta falla, el
// menú queda con solo los módulos universales y se siente como si la sesión se
// hubiera caído. Un intento (el default de arriba) es poco para algo así, así
// que estas dos van con 3 y espera creciente. Va acá y no dentro de los hooks
// porque un `retry` en el useQuery pisa al del cliente, y las pruebas crean su
// propio QueryClient con `retry: false` para no esperar de gusto.
const REINTENTOS_CRITICOS = {
  retry: 3,
  retryDelay: (intento: number) => Math.min(500 * 2 ** intento, 8000),
};
queryClient.setQueryDefaults(["user-role"], REINTENTOS_CRITICOS);
queryClient.setQueryDefaults(["user-permissions"], REINTENTOS_CRITICOS);

// Subtle loading bar while a lazy chunk downloads. The previous full-
// screen spinner blanked everything (sidebar, topbar, content) and made
// every nav feel like a hard reload. This sits as a thin progress strip
// at the top so the previous page stays visible underneath.
const LoadingFallback = PantallaDeCarga;

// Render nulo, solo efectos: aplica el skin guardado (localStorage) al montar
// y, cuando la sesión resuelve, sincroniza con profiles.ui_skin para que el
// skin elegido siga al usuario en cualquier dispositivo/pantalla.
const SkinBoot = () => {
  useSkinSync();
  return null;
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    {/* enableSystem: la card Apariencia de Settings ofrece "Sistema" además de
        Oscuro/Claro. El default sigue siendo dark y el toggle del sidebar
        sigue funcionando igual (dark ⇄ light). */}
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
      <TooltipProvider>
        <LanguageProvider>
        <AuthProvider>
        <OnlinePresenceProvider>
          <SkinBoot />
          <Toaster />
          {/* Solo aparece si la persona entró por el dominio anterior. */}
          <AvisoMudanzaDominio />
          {/* Solo con sesión y si la hora del computador va 5 min o más mal. */}
          <AvisoRelojDesfasado />
          <Sonner />
          <BrowserRouter>
            {/* Los links de Maven abren en la app de computador (17/11/2026). */}
            <AbrirEnApp />
            {/* La app de iPhone (movil/): links y avisos tocados abren su pantalla (01/12/2026). */}
            <AppNativa />
            <AvisoActualizacionApp />
            {/* Versión nueva de la página: cartel en el centro (18/11/2026). */}
            <CartelVersionNueva />
            <BannerVerComo />
            {/* RR. HH.: confirmar el horario de cada persona, no se quita (19/11/2026). */}
            <HorariosObligatorios />
            {/* RR. HH.: juzgar los casos de Argos de días que ya terminaron (19/11/2026). */}
            <CasosObligatorios />
            {/* App de iPhone: reglas de uso, se aceptan una vez (Apple, guía 1.2). */}
            <SinTrabar modo="silencio" nombre="ReglasDeUso"><ReglasDeUso /></SinTrabar>
            {/* La hora que eligió el dueño (AM/PM o militar), 18/11/2026. */}
            <SinTrabar modo="silencio" nombre="RelojDeLaEmpresa"><RelojDeLaEmpresa /></SinTrabar>
            <SinTrabar modo="silencio" nombre="NovedadesApp"><NovedadesApp /></SinTrabar>
            <SinTrabar modo="silencio" nombre="AppLiviana"><AppLiviana /></SinTrabar>
            <SinTrabar modo="silencio" nombre="AvisoSoloApp"><AvisoSoloApp /></SinTrabar>
            <SinTrabar nombre="app">
            <Suspense fallback={<LoadingFallback />}>
            <Routes>
              {/* Public routes */}
              {/* La portada en cada idioma tiene su dirección; `/` manda a la de
                  quien entra (su elección, o el idioma de su navegador). */}
              <Route path="/" element={<Navigate to={`/${idiomaInicial()}${window.location.hash}`} replace />} />
              {IDIOMAS.map((l) => (
                <Route key={l} path={`/${l}`} element={<Portada idiomaDeRuta={l} />} />
              ))}
              <Route path="/privacidad" element={<Privacidad />} />
              {/* En inglés: el enlace de la ficha de la App Store (01/12/2026). */}
              <Route path="/privacy" element={<Privacidad idiomaDeRuta="en" />} />
              <Route path="/documentation" element={<Documentacion />} />
              {/* Medidas del dispositivo para depurar la PWA en teléfonos (pública). */}
              <Route path="/diagnostico-pantalla" element={<DiagnosticoPantalla />} />
              <Route path="/login" element={<Login />} />
              <Route path="/empezar" element={<Empezar />} />
              <Route path="/bienvenido" element={<Bienvenido />} />
              {/* El registro público está cerrado (ver `bloquear_alta_publica`
                  en la base): quien llega con un link viejo cae en el
                  formulario de demo, no en un formulario que no funciona. */}
              <Route path="/register" element={<Navigate to="/#demo" replace />} />
              <Route path="/concept" element={<Concepto />} />
              {import.meta.env.DEV && Credentials && <Route path="/credentials" element={<Credentials />} />}
              
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/crear-contrasena" element={<CrearContrasena />} />
              {/* Chatter public view — no auth, accessible via /chatter/<sessionId> */}
              <Route path="/chatter/:sessionId" element={<ChatterPublicView />} />
              {/* Subida pública por link: la gente sube contenido al Drive SIN cuenta.
                  /subir/ es el alias nuevo para esquivar SWs cacheados en navegadores
                  que ya habían entrado a /aportar/ antes del fix del motor TUS
                  (Alvaro, 06/11): el SW viejo no intercepta /subir/, el navegador
                  va directo al servidor y baja el bundle fresco. Misma página, mismo
                  token; se pueden usar ambos en paralelo. */}
              <Route path="/aportar/:token" element={<PaginaAportar />} />
              <Route path="/subir/:token" element={<PaginaAportar />} />
              {/* Invitado a un Meet sin cuenta en Maven: pide entrada y espera que
                  alguien de adentro lo admita. Pública a propósito. */}
              <Route path="/entrar/:code" element={<EntradaComoZoom><MeetGuestPage /></EntradaComoZoom>} />
              {/* Link directo de invitado (Meet o llamada del Messenger): escribe
                  su nombre y entra, sin cuenta y sin sala de espera. Pública. */}
              <Route path="/unirse/:link" element={<EntradaComoZoom><MeetLinkPage /></EntradaComoZoom>} />

              {/* Portal de creadoras: entrar y elegir contraseña son públicas; su
                  espacio lo cuida PortalLayout (solo cuentas de creadora). */}
              <Route path="/portal/entrar" element={<PortalEntrar />} />
              <Route path="/portal/contrasena" element={<PortalContrasena />} />
              <Route path="/portal" element={<PortalLayout />}>
                <Route index element={<PortalInicio />} />
                <Route path="contenido" element={<PortalContenido />} />
                <Route path="ficha" element={<PortalFicha />} />
                {/* «Mis accesos» ahora es la primera parte de «Mi ficha» (Jhon, 08/10). */}
                <Route path="accesos" element={<Navigate to="/portal/ficha?seccion=accesos" replace />} />
                <Route path="pedidos" element={<PortalPedidos />} />
                <Route path="ajustes" element={<PortalAjustes />} />
                <Route path="*" element={<Navigate to="/portal" replace />} />
              </Route>

              {/* PLATAFORMA MAVEN (vagones 4–8): fuera del cascarón de Kash. Sin la
                  bandera (lib/plataforma: VITE_PLATAFORMA o ?plataforma=mock en dev)
                  está APAGADA y manda a /dashboard: la app de Kash no cambia. */}
              <Route element={<PlataformaRaiz />}>
                <Route path="/plataforma" element={<PlataformaGuarda pantalla="clientes"><PanelDueno /></PlataformaGuarda>} />
                <Route path="/plataforma/equipo" element={<PlataformaGuarda pantalla="equipo"><EquipoMaven /></PlataformaGuarda>} />
                <Route path="/mi-empresa" element={<PlataformaGuarda pantalla="mi_empresa"><MiEmpresa /></PlataformaGuarda>} />
                <Route path="/mi-empresa/plan" element={<PlataformaGuarda pantalla="mi_plan"><MiPlanYPagos /></PlataformaGuarda>} />
              </Route>

              {/* Hoja/documento en su PROPIA ventana (Alvaro, 08/11): fuera del
                  AppShell = sin el menú lateral de Maven, solo el editor a
                  pantalla completa, como Google Sheets. Se abre con window.open
                  desde la lista de Oficina. Mismo permiso que /oficina/:id. */}
              <Route path="/hoja/:id" element={
                <ProtectedRoute>
                  <PermissionRoute module="Oficina">
                    <div className="hoja-clara flex h-[100dvh] w-full flex-col bg-background text-foreground">
                      <DocumentoPage solo />
                    </div>
                  </PermissionRoute>
                </ProtectedRoute>
              } />

              {/* Protected routes that share the AppShell — Sidebar +
                  Topbar mount once and persist across nav between these
                  routes. Only the full-screen video pages stay outside. */}
              <Route element={<ProtectedRoute><CallProvider><PersistentCallProvider><AppShell /></PersistentCallProvider></CallProvider></ProtectedRoute>}>
                <Route path="/dashboard" element={<Dashboard />} />
                {/* Dashboard Ventas (antes "Dashboard v2"). Pasó de solo-admin al
                    módulo Ventas: absorbió /sales-overview, que ya veían 7 roles.
                    La URL no cambia para no romper links ni la PWA de nadie. */}
                <Route path="/dashboard2" element={<PermissionRoute module="Creator Sales" submodule="Dashboard"><Dashboard2 /></PermissionRoute>} />
                <Route path="/panel-de-control" element={<PermissionRoute module="Panel de control"><PanelDeControl /></PermissionRoute>} />
                <Route path="/design-system" element={<DesignSystem />} />
                <Route path="/docs" element={<Docs />} />
                <Route path="/contactos" element={<PermissionRoute module="Contactos"><Contactos /></PermissionRoute>} />
                <Route path="/contactos/nuevo" element={<PermissionRoute module="Contactos"><NuevoContacto /></PermissionRoute>} />
                <Route path="/creadores" element={<PermissionRoute module="Creadores" submodule="Lista"><Creadores /></PermissionRoute>} />
                <Route path="/creadores/dashboard" element={<PermissionRoute module="Creadores" submodule="Dashboard"><CreadorasDashboardPage /></PermissionRoute>} />
                <Route path="/creadores/nuevo" element={<PermissionRoute module="Creadores" submodule="Nuevo"><NuevoCreador /></PermissionRoute>} />
                <Route path="/creadores/onboarding" element={<PermissionRoute module="Creadores" submodule="Onboarding"><OnboardingPage /></PermissionRoute>} />
                <Route path="/creadores/onboarding/nuevo" element={<PermissionRoute module="Creadores" submodule="Onboarding"><OnboardingWizardPage /></PermissionRoute>} />
                <Route path="/creadores/onboarding/:id" element={<PermissionRoute module="Creadores" submodule="Onboarding"><OnboardingWizardPage /></PermissionRoute>} />
                <Route path="/creadores/offboarding" element={<PermissionRoute module="Creadores" submodule="Offboarding"><OffboardingListPage /></PermissionRoute>} />
                <Route path="/creadores/offboarding/:offboardingId" element={<PermissionRoute module="Creadores" submodule="Offboarding"><OffboardingDetailPage /></PermissionRoute>} />
                {/* Perfil: permiso Creadores · Perfil, o chatter cuyo grupo atiende a esa creadora (Horarios). */}
                <Route path="/creadores/:id" element={<CreadorRosterRoute><CreadorProfile /></CreadorRosterRoute>} />
                <Route path="/leadgen" element={<PermissionRoute module="LeadGen"><LeadGen /></PermissionRoute>} />
                <Route path="/leadgen/base-datos" element={<PermissionRoute module="LeadGen"><LeadGenBaseDatos /></PermissionRoute>} />
                <Route path="/closers" element={<PermissionRoute module="Closers"><Closers /></PermissionRoute>} />
                {/* Inbox WhatsApp (bandeja propia) — gateado por permisos (módulo "WhatsApp"). Admin siempre; otros roles según role_permissions. */}
                <Route path="/inbox" element={<PermissionRoute module="WhatsApp" submodule="Bandeja"><InboxPage /></PermissionRoute>} />
                <Route path="/inbox/canales" element={<PermissionRoute module="WhatsApp" submodule="Canales"><InboxChannelsPage /></PermissionRoute>} />
                <Route path="/inbox/bots" element={<PermissionRoute module="WhatsApp" submodule="Canales"><InboxBotsPage /></PermissionRoute>} />
                <Route path="/inbox/analitica" element={<PermissionRoute module="WhatsApp" submodule="Analítica"><InboxAnalyticsPage /></PermissionRoute>} />
                {/* Telegram (canal) — S0: cuentas/manager. Bandeja + botón = próximos slices. */}
                <Route path="/telegram" element={<PermissionRoute module="Telegram"><TelegramChannelsPage /></PermissionRoute>} />
                <Route path="/telegram/bandeja" element={<PermissionRoute module="Telegram" submodule="Bandeja"><TelegramInboxPage /></PermissionRoute>} />
                {/* Oportunidades ahora vive como subtab dentro de Closers (gated por Closers/Oportunidades). El path viejo redirige. */}
                <Route path="/oportunidades" element={<Navigate to="/closers" replace />} />
                <Route path="/tickets" element={<PermissionRoute module="Tickets"><Tickets /></PermissionRoute>} />
                <Route path="/promolog" element={<PermissionRoute module="Promolog"><Promolog /></PermissionRoute>} />
                <Route path="/parrilla" element={<PermissionRoute module="Parrilla"><Parrilla /></PermissionRoute>} />
                <Route path="/personalizados" element={<PermissionRoute module="Personalizados"><Personalizados /></PermissionRoute>} />
                <Route path="/telefonos" element={<PermissionRoute module="Telefonos"><TelefonosPage /></PermissionRoute>} />
                {/* Migrated areas from kash-call-qa — placeholders for now */}
                <Route path="/scouter-assist" element={<PermissionRoute module="Scouter Assist"><ScouterAssist /></PermissionRoute>} />
                <Route path="/agency-qa" element={<PermissionRoute module="Agency QA"><AgencyQA /></PermissionRoute>} />
                {/* Sales Overview — sub-rutas eliminadas; ahora vive todo en modales */}
                {/* Chatter Evaluator — submodule-gated so admins can give
                    chatters Evaluator-only access without exposing the
                    admin/workspace tooling. */}
                <Route path="/chatter-evaluator" element={<PermissionRoute module="Chatters" submodule="Evaluator"><ChatterEvaluator /></PermissionRoute>} />
                <Route path="/chatter-evaluator/admin" element={<PermissionRoute module="Chatters" submodule="Admin"><ChatterAdmin /></PermissionRoute>} />
                <Route path="/chatter-evaluator/history" element={<PermissionRoute module="Chatters" submodule="Evaluator"><ChatterHistory /></PermissionRoute>} />
                <Route path="/chatter-evaluator/history/:sessionId" element={<PermissionRoute module="Chatters" submodule="Evaluator"><ChatterHistorySessionDetail /></PermissionRoute>} />
                <Route path="/chatter-evaluator/workspace" element={<PermissionRoute module="Chatters" submodule="Workspace"><ChatterWorkspace /></PermissionRoute>} />
                <Route path="/chatter-evaluator/rendimiento" element={<PermissionRoute module="Chatters" submodule="Rendimiento"><ChatterRendimiento /></PermissionRoute>} />
                <Route path="/chatters/horarios" element={<PermissionRoute module="Chatters" submodule="Horarios"><ChatterHorarios /></PermissionRoute>} />
                <Route path="/chatter-evaluator/:profileKey" element={<PermissionRoute module="Chatters" submodule="Evaluator"><ChatterProfileDetail /></PermissionRoute>} />
                <Route path="/chatter-evaluator/:profileKey/edit" element={<PermissionRoute module="Chatters" submodule="Admin"><ChatterProfileEdit /></PermissionRoute>} />
                <Route path="/roadmap" element={<Roadmap />} />
                <Route path="/correo" element={<PermissionRoute module="Correo"><CorreoPage /></PermissionRoute>} />
                {usaCorreoMaven() && <Route path="/ajustes/buzones-maven" element={<PermissionRoute module="Correo"><MavenMail /></PermissionRoute>} />}
                {/* Retorno del OAuth de Zoho. SIN PermissionRoute: la URL está
                    registrada en Zoho y tiene que resolver aunque el módulo
                    todavía no esté habilitado para el rol. Va protegida igual
                    por ProtectedRoute (hay que estar logueado) y por el state
                    firmado que valida el backend. */}
                <Route path="/correo/conectar" element={<CorreoConectarPage />} />
                <Route path="/messenger" element={<PermissionRoute module="Messenger"><Messenger /></PermissionRoute>} />
                <Route path="/messenger/reportes" element={<PermissionRoute module="Messenger"><ReportesDelChat /></PermissionRoute>} />
                <Route path="/cowork" element={<PermissionRoute module="Cowork"><CoworkPage /></PermissionRoute>} />
                <Route path="/meet" element={<PermissionRoute module="Meet"><MeetPage /></PermissionRoute>} />
                <Route path="/grabaciones" element={<PermissionRoute module="Grabaciones"><GrabacionesPage /></PermissionRoute>} />
                {/* ⚠️ `/oficina/hojas` y `/oficina/:id` compiten por la misma
                    forma. React Router 6 rankea lo ESTÁTICO por encima de lo
                    dinámico, así que gana la sección y no un documento con id
                    "hojas" (que además no puede existir: los ids son UUID).
                    Hay guarda en rutasDeOficina.test.ts. */}
                <Route path="/oficina" element={<PermissionRoute module="Oficina" submodule="Documentos"><OficinaPage formato="docx" /></PermissionRoute>} />
                <Route path="/oficina/calendario" element={<PermissionRoute module="Oficina" submodule="Calendario"><CalendarioPage /></PermissionRoute>} />
                <Route path="/oficina/hojas" element={<PermissionRoute module="Oficina" submodule="Hojas de cálculo"><OficinaPage formato="xlsx" /></PermissionRoute>} />
                <Route path="/oficina/presentaciones" element={<PermissionRoute module="Oficina" submodule="Presentaciones"><OficinaPage formato="pptx" /></PermissionRoute>} />
                {/* Espacio del NAS (Alvaro, 10/11): solo el dueño; la ruta y sus RPC lo verifican. */}
                <Route path="/oficina/espacio-nas" element={<PermissionRoute module="Oficina" soloDueno><EspacioNasPage /></PermissionRoute>} />
                <Route path="/oficina/costos" element={<PermissionRoute module="Oficina" soloDueno><CostosPage /></PermissionRoute>} />
                <Route path="/oficina/drive" element={<PermissionRoute module="Oficina" submodule="Drive"><DrivePage /></PermissionRoute>} />
                {/* Links de las modelos (10/11). NO bajo /oficina/drive/…: chocaría con /oficina/drive/:id. */}
                <Route path="/oficina/links-de-subida" element={<PermissionRoute module="Oficina" submodule="Drive"><LinksDeSubidaPage /></PermissionRoute>} />
                {/* Un archivo del Drive abierto en la Oficina (editado en su
                    lugar, como el modo de edición de Office de Google). Lo
                    abre «Abrir» desde Documentos, Hojas o Presentaciones: no
                    pide el submódulo Drive, la RLS decide qué se puede abrir. */}
                <Route path="/oficina/drive/:id" element={<PermissionRoute module="Oficina"><ArchivoDelDrivePage /></PermissionRoute>} />
                <Route path="/oficina/:id" element={<PermissionRoute module="Oficina"><DocumentoPage /></PermissionRoute>} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/notificaciones" element={<Notificaciones />} />
                {/* Un caso de Argos (19/11/2026): la base decide quién lo ve. */}
                <Route path="/argos/caso/:id" element={<CasoArgos />} />
                {/* Resumen del día y tendencia semanal (19/11/2026): cada quien ve a quien puede vigilar. */}
                <Route path="/argos/resumen" element={<ResumenArgos />} />
                <Route path="/conexion" element={<GuiaConexionPage />} />
                <Route path="/app" element={<GuiaAppPage />} />
                <Route path="/ajustes/notificaciones" element={<NotificacionesSettings />} />
                {/* 03/12/2026: Posiciones vive dentro de «Roles y accesos»; los links viejos llegan ahí. */}
                <Route path="/ajustes/posiciones" element={<AVerRoles />} />
                <Route path="/ajustes/roles" element={<RolesYAccesos />} />
                {/* Lo de toda la empresa (19/11/2026): entra quien tenga N:empresa.configurar. */}
                <Route path="/ajustes/empresa" element={<EmpresaAjustes />} />
                {/* HR routes */}
                <Route path="/hr" element={<PermissionRoute module="HR" submodule="Dashboard"><HRLayout><HRDashboard /></HRLayout></PermissionRoute>} />
                <Route path="/hr/personal" element={<PermissionRoute module="HR" submodule="Empleados Activos"><HRLayout><HRPersonnel /></HRLayout></PermissionRoute>} />
                <Route path="/hr/persona/:id" element={<PermissionRoute module="HR" submodule="Empleados Activos"><HRLayout><HRPersonCard /></HRLayout></PermissionRoute>} />
                <Route path="/hr/nomina" element={<PermissionRoute module="HR" submodule="Deducciones"><HRLayout><HRPayroll /></HRLayout></PermissionRoute>} />
                <Route path="/hr/directorio" element={<PermissionRoute module="HR" submodule="Empleados Activos"><HRLayout><EmployeeDirectory /></HRLayout></PermissionRoute>} />
                <Route path="/hr/empleado/nuevo" element={<PermissionRoute module="HR" submodule="Empleados Activos"><HRLayout><EmployeeNew /></HRLayout></PermissionRoute>} />
                <Route path="/hr/empleado/:id" element={<PermissionRoute module="HR" submodule="Empleados Activos"><HRLayout><EmployeeProfile /></HRLayout></PermissionRoute>} />
                {/* Ausencias (09/12/2026): cada quien pide la suya; la pantalla vieja queda en /hr/ausencias-anterior. */}
                <Route path="/hr/ausencias" element={<HRLayout><Ausencias /></HRLayout>} />
                <Route path="/hr/ausencias-anterior" element={<PermissionRoute module="HR" submodule="Vacaciones"><HRLayout><HRAbsences /></HRLayout></PermissionRoute>} />
                <Route path="/hr/incidentes" element={<PermissionRoute module="HR" submodule="Incidentes"><HRLayout><HRIncidents /></HRLayout></PermissionRoute>} />
                <Route path="/hr/incidentes/nuevo" element={<PermissionRoute module="HR" submodule="Incidentes"><HRLayout><HRIncidentNew /></HRLayout></PermissionRoute>} />
                <Route path="/hr/candidatos" element={<PermissionRoute module="HR" submodule="Candidatos"><HRLayout><HRApplicants /></HRLayout></PermissionRoute>} />
                <Route path="/hr/candidatos/nuevo" element={<PermissionRoute module="HR" submodule="Candidatos"><HRLayout><HRApplicantNew /></HRLayout></PermissionRoute>} />
                <Route path="/hr/onboarding" element={<PermissionRoute module="HR" submodule="Onboarding"><HRLayout><HROnboarding /></HRLayout></PermissionRoute>} />
                <Route path="/hr/onboarding/nuevo" element={<PermissionRoute module="HR" submodule="Onboarding"><HRLayout><HROnboardingNew /></HRLayout></PermissionRoute>} />
                <Route path="/hr/offboarding" element={<PermissionRoute module="HR" submodule="Offboarding"><HRLayout><HROffboarding /></HRLayout></PermissionRoute>} />
                <Route path="/hr/offboarding/nuevo" element={<PermissionRoute module="HR" submodule="Offboarding"><HRLayout><HROffboardingNew /></HRLayout></PermissionRoute>} />
                <Route path="/hr/capacitacion" element={<PermissionRoute module="HR" submodule="Capacitación"><HRLayout><HRTraining /></HRLayout></PermissionRoute>} />
                <Route path="/hr/capacitacion/chatters" element={<PermissionRoute module="HR" submodule="Capacitación"><HRLayout><HRTrainingChatters /></HRLayout></PermissionRoute>} />
                <Route path="/hr/capacitacion/tecnologia" element={<PermissionRoute module="HR" submodule="Capacitación"><HRLayout><HRTrainingTech /></HRLayout></PermissionRoute>} />
                <Route path="/hr/desempeno" element={<PermissionRoute module="HR" submodule="Desempeño"><HRLayout><HRPerformance /></HRLayout></PermissionRoute>} />
                <Route path="/hr/desempeno/nuevo" element={<PermissionRoute module="HR" submodule="Desempeño"><HRLayout><HRPerformanceNew /></HRLayout></PermissionRoute>} />
                <Route path="/hr/asistencia" element={<PermissionRoute module="HR" submodule="Asistencia"><HRLayout><HRAttendance /></HRLayout></PermissionRoute>} />
                <Route path="/hr/vacaciones" element={<PermissionRoute module="HR" submodule="Vacaciones"><HRLayout><HRVacations /></HRLayout></PermissionRoute>} />
                <Route path="/hr/permisos" element={<PermissionRoute module="HR" submodule="Permisos"><HRLayout><HRPermisos /></HRLayout></PermissionRoute>} />
                <Route path="/hr/permisos/nuevo" element={<PermissionRoute module="HR" submodule="Permisos"><HRLayout><HRPermisoNew /></HRLayout></PermissionRoute>} />
                {/* Los horarios viejos (work_schedules) ya no son los que usa Argos: los
                    tres caminos llevan a Horarios del equipo (horario_semanal, 28/11/2026).
                    Las páginas viejas siguen en pages/hr/ por si hay que consultarlas. */}
                <Route path="/hr/horarios" element={<Navigate to="/hr/horarios-equipo" replace />} />
                <Route path="/hr/horarios-personal" element={<Navigate to="/hr/horarios-equipo" replace />} />
                <Route path="/hr/horarios/horas-extras" element={<PermissionRoute module="HR" submodule="Horas Extra"><HRLayout><HROvertimeDetail /></HRLayout></PermissionRoute>} />
                <Route path="/hr/horarios/banco-horas" element={<PermissionRoute module="HR" submodule="Banco de Horas"><HRLayout><HRHourBank /></HRLayout></PermissionRoute>} />
                <Route path="/hr/horarios-chatters" element={<Navigate to="/hr/horarios-equipo" replace />} />
                <Route path="/hr/monitoreo" element={<PermissionRoute module="HR" submodule="Monitoreo"><HRLayout><HRMonitoring /></HRLayout></PermissionRoute>} />
                {/* Argos: dueño, admins, RR. HH. y supervisores (ve_argos); la RLS filtra a quién ve cada uno. Ajustes, solo el dueño. */}
                <Route path="/hr/monitor-ia" element={<PermissionRoute module="HR" submodule="Monitor IA" argos><HRLayout><HRMonitorIA /></HRLayout></PermissionRoute>} />
                {/* Pausas del equipo (02/12/2026): la página y la base piden Dueño o N:pausas.equipo. */}
                <Route path="/hr/pausas-del-equipo" element={<HRLayout><PausasEquipo /></HRLayout>} />
                {/* Planilla (08/12/2026): la página y la base piden Dueño o N:planilla.gestionar. */}
                <Route path="/hr/planilla" element={<HRLayout><Planilla /></HRLayout>} />
                {/* Mi pago (08/12/2026): solo lo propio; Dueño o N:planilla.mia. */}
                <Route path="/hr/mi-pago" element={<HRLayout><MiPago /></HRLayout>} />
                <Route path="/hr/hojas" element={<HRLayout><HojaDeHoras /></HRLayout>} />
                <Route path="/hr/mi-hoja" element={<HRLayout><HojaDeHoras /></HRLayout>} />
                <Route path="/hr/reportes-horas" element={<HRLayout><ReportesHoras /></HRLayout>} />
                <Route path="/hr/horarios-equipo" element={<PermissionRoute module="HR" submodule="Monitor IA" argos><HRLayout><HorariosEquipo /></HRLayout></PermissionRoute>} />
                <Route path="/hr/expediente/:userId" element={<PermissionRoute module="HR" submodule="Monitor IA" argos><HRLayout><HRExpediente /></HRLayout></PermissionRoute>} />
                {/* La vista en vivo de una persona (Alvaro, 11/11): a donde llevan los avisos
                    de Argos y de «se salió de Cowork». Dueño, RR. HH. y supervisores (su equipo). */}
                <Route path="/hr/en-vivo/:userId" element={<RutaDeVigilancia><EnVivoPersona /></RutaDeVigilancia>} />
                {/* Cada número de «Los números de hoy» abre su pantalla (Alvaro, 20/11/2026). */}
                <Route path="/hoy/:cifra" element={<RutaDeVigilancia><CifraDeHoy /></RutaDeVigilancia>} />
                <Route path="/hr/argos-comparativo" element={<PermissionRoute module="HR" submodule="Monitor IA" argos><HRLayout><ArgosComparativo /></HRLayout></PermissionRoute>} />
                <Route path="/hr/argos-ajustes" element={<PermissionRoute module="HR" submodule="Monitor IA" funcion="N:argos.ajustes"><HRLayout><ArgosAjustes /></HRLayout></PermissionRoute>} />
                <Route path="/hr/organizacion/directorio" element={<PermissionRoute module="HR" submodule="Directorio"><HRLayout><HRDirectoryLookup /></HRLayout></PermissionRoute>} />
                <Route path="/hr/organizacion/organigrama" element={<PermissionRoute module="HR" submodule="Organigrama"><HRLayout><HROrganigrama /></HRLayout></PermissionRoute>} />
                <Route path="/hr/deducciones" element={<PermissionRoute module="HR" submodule="Deducciones"><HRLayout><HRDeductions /></HRLayout></PermissionRoute>} />
                <Route path="/hr/deducciones/nuevo" element={<PermissionRoute module="HR" submodule="Deducciones"><HRLayout><HRDeductionNew /></HRLayout></PermissionRoute>} />
                <Route path="/hr/anuncios" element={<PermissionRoute module="HR" submodule="Anuncios"><HRLayout><HRAnnouncements /></HRLayout></PermissionRoute>} />
                {/* Finanzas routes */}
                <Route path="/finanzas" element={<PermissionRoute module="Finanzas" submodule="Dashboard"><FinanzasLayout><FinanzasDashboard /></FinanzasLayout></PermissionRoute>} />
                <Route path="/finanzas/nomina" element={<PermissionRoute module="Finanzas" submodule="Nómina"><FinanzasLayout><NominaPage /></FinanzasLayout></PermissionRoute>} />
                <Route path="/finanzas/facturacion/invoices" element={<PermissionRoute module="Finanzas" submodule="Invoices"><FinanzasLayout><FacturacionPage /></FinanzasLayout></PermissionRoute>} />
                <Route path="/finanzas/facturacion" element={<Navigate to="/finanzas/facturacion/invoices" replace />} />
                <Route path="/finanzas/facturacion/facturas/nueva" element={<PermissionRoute module="Finanzas" submodule="Invoices"><NuevoInvoice /></PermissionRoute>} />
                <Route path="/finanzas/facturacion/notasdepago/nueva" element={<PermissionRoute module="Finanzas" submodule="Invoices"><NuevaNotaPago /></PermissionRoute>} />
                <Route path="/finanzas/facturacion/templates" element={<PermissionRoute module="Finanzas" submodule="Templates"><FinanzasLayout><TemplatesPage /></FinanzasLayout></PermissionRoute>} />
                <Route path="/finanzas/control" element={<PermissionRoute module="Finanzas" submodule="Control Financiero"><FinanzasLayout><ControlFinancieroPage /></FinanzasLayout></PermissionRoute>} />
                <Route path="/finanzas/reportes" element={<PermissionRoute module="Finanzas" submodule="Reportes"><FinanzasLayout><ReportesPage /></FinanzasLayout></PermissionRoute>} />
                <Route path="/finanzas/collections" element={<PermissionRoute module="Finanzas" submodule="Collections"><FinanzasLayout><CollectionsPage /></FinanzasLayout></PermissionRoute>} />
                <Route path="/finanzas/horas-variables" element={<PermissionRoute module="Finanzas" submodule="Horas Variables"><FinanzasLayout><HorasVariablesPage /></FinanzasLayout></PermissionRoute>} />
                <Route path="/finanzas/configuracion" element={<PermissionRoute module="Finanzas" submodule="Configuración"><FinanzasLayout><ConfiguracionPage /></FinanzasLayout></PermissionRoute>} />
                {/* Admin routes */}
                <Route path="/admin/usuarios" element={<AdminRoute><AdminUsuarios /></AdminRoute>} />
                <Route path="/admin/auditoria" element={<AdminRoute><AuditoriaRoles /></AdminRoute>} />
                <Route path="/admin/centro-de-operaciones" element={<AdminRoute><CentroOperaciones /></AdminRoute>} />
                <Route path="/admin/cowork-vs-hubstaff" element={<AdminRoute><CoworkVsHubstaff /></AdminRoute>} />
                <Route path="/admin/horarios" element={<AdminRoute><HorariosPage /></AdminRoute>} />
                <Route path="/admin/tardanzas" element={<AdminRoute><TardanzasPage /></AdminRoute>} />
                <Route path="/admin/salud" element={<AdminRoute><SaludPage /></AdminRoute>} />
                <Route path="/admin/reporte-horas" element={<AdminRoute><ReporteHorasPage /></AdminRoute>} />
                <Route path="/oficina-ai" element={<VirtualOfficePage />} />
              </Route>

              {/* Full-screen routes that intentionally bypass the shell */}
              <Route path="/call/:roomName" element={<ProtectedRoute><VideoCallPage /></ProtectedRoute>} />
              {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
              <Route path="*" element={<NotFound />} />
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
