// Banco de pruebas visual — NO se compila en producción (vive fuera de App.tsx
// y de cualquier ruta; se sirve sólo por /harness.html en el dev server).
//
// Sirve para mirar una pantalla con datos reales sin tener que loguearse:
// se le pasan los props a mano, así no hace falta Supabase ni sesión.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { LanguageProvider, idiomaInicial } from "@/hooks/useLanguage";
import { cargarIdioma } from "@/lib/i18n";
import UsersTable from "@/pages/admin/UsersTable";
import UsersGrid from "@/pages/admin/UsersGrid";
import type { AdminUser } from "@/pages/admin/useAdminUsers";
import BancoNas from "./bancoNas";
import BancoLinks from "./bancoLinks";
import BancoTableros from "./bancoTableros";
import BancoVigilancia from "./bancoVigilancia";
import BancoConexionEquipo from "./bancoConexionEquipo";
import BancoCostos from "./bancoCostos";
import BancoGracia from "./bancoGracia";
import BancoTurno from "./bancoTurno";
import BancoHojaHoras from "./bancoHojaHoras";
import BancoMiPausa from "./bancoMiPausa";
import BancoShift from "./bancoShift";
import BancoPersona from "./bancoPersona";
import BancoArgos from "./bancoArgos";
import BancoAjustes from "./bancoAjustes";
import BancoCentro from "./bancoCentro";
import BancoCorreo from "./bancoCorreo";
import BancoMessenger from "./bancoMessenger";
import BancoOficina from "./bancoOficina";
import BancoMeet from "./bancoMeet";
import BancoSalaDeEspera from "./bancoSalaDeEspera";
import BancoCampana from "./bancoCampana";
import BancoCasos from "./bancoCasos";
import BancoGuiaConexion from "./bancoGuiaConexion";
import { BancoGuiaApp, BancoAppDelEquipo } from "./bancoGuiaApp";
import { BancoAppMedidor, prepararAppFalsa } from "./bancoAppMedidor";
import { BancoAppBarra, prepararBarraFalsa } from "./bancoAppBarra";
import BancoFondo from "./bancoFondo";
import BancoCamaraAnfitrion from "./bancoCamaraAnfitrion";
import { BancoLlamada } from "./bancoLlamada";
import { BancoMicro } from "./bancoMicro";
import { BancoPedido } from "./bancoPedido";
import { BancoMiniatura } from "./bancoMiniatura";
import { BancoPantallaEnGrilla } from "./bancoPantallaEnGrilla";
import { BancoBarraZoom } from "./bancoBarraZoom";
import { BancoLinkCreadora } from "./bancoLinkCreadora";
import BancoTablasMovil from "./bancoTablasMovil";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import VirtualOfficePage from "@/pages/oficina-ai/VirtualOfficePage";
import TardanzasPage from "@/pages/admin/TardanzasPage";
import "@/index.css";

// Gente real del roster (nombre, rol y avatar_seed salidos de prod) para que los
// muñequitos se dibujen con su seed de verdad y no con uno inventado.
const u = (
  full_name: string,
  email: string,
  role: string | null,
  avatar_seed: string | null,
): AdminUser => ({
  id: avatar_seed ?? email,
  full_name,
  email,
  role: role as AdminUser["role"],
  nivel: null,
  avatar_seed,
  avatar_url: null,
  created_at: "2026-08-21T20:33:52Z",
  manageable: true,
  role_level: 1,
  linked_employee: null,
  ai_daily_quota_override: null,
});

const USERS: AdminUser[] = [
  u("Alexandra Giraldo", "alexandra.giraldo@maven-ai.me", "Chatter", "1b192984-d94d-4d93-8dc1-f185e2c51b12:cmfwbo"),
  u("Alvaro René", "alvaro.rene@maven-ai.me", "admin", "fcdfdfcb-c0ab-4c82-b6d9-d50d37ab086e:kj6afl"),
  u("Breyner Garzon", "breyner.garzon@unlok.me", "Chatter", "4dbb13f9-8831-4247-b054-ce738a808486:x1wtbh"),
  u("Daniel Ospina", "daniel.ospina@unlok.me", "Chatter Supervisor", "4d502376-eb16-42f6-bda2-4b92582a26e6:8akzua"),
  u("David Aunta", "david.aunta@maven-ai.me", "Coordinador", "3671c9da-d3f9-40e6-8635-ff53745ed282:yqdu4q"),
  u("Fabiana Durán", "fabiana.duran@unlok.me", "manager", "dd959846-929b-4b10-a8ba-42c821996e8a:41y34u"),
  u("Isabel Tuiran", "isabel.tuiran@unlok.me", "Warming", "85726405-3037-456a-9af2-c167f707237a:qsv2tq"),
  u("Jhon Lopez", "jhon.j.lopez@unlok.me", "admin", "c5b124cb-f272-458d-aa8e-1b11de0ff4d6:u26ao5"),
  // Sin muñequito elegido → iniciales sobre degradé (la otra rama del fallback).
  u("Michel Zarate", "michel.zarate@unlok.me", null, null),
  u("Monica Duque", "monica.duque@unlok.me", "manager", null),
];

const noop = () => {};

// UsersTable y UsersGrid llaman a useLanguage(), que tira sin proveedor: sin
// esto la página se caía al montar. Con él también se puede mirar en inglés
// (localStorage app-language=en y recargar).
// /harness.html?ver=nas → el medidor del NAS; ?ver=nas-pagina → su página completa.
// ?idioma=en (o es, de…) fija el idioma sin tocar localStorage a mano (capturas de la App Store).
const idiomaPedido = new URLSearchParams(window.location.search).get("idioma");
if (idiomaPedido) { try { localStorage.setItem("app-language", idiomaPedido); } catch { /* sin almacenamiento */ } }
const ver = new URLSearchParams(window.location.search).get("ver");
const verNas = ver === "nas" || ver === "nas-pagina" || ver === "links";
const verTablero = ver === "mio" || ver === "rrhh";
// /harness.html?ver=oficina-ai | tardanzas → pantallas del contrato de diseño (sin sesión).
const verPantalla = ver === "oficina-ai" || ver === "tardanzas";
// /harness.html?ver=quien-baja | en-vivo | en-vivo-video → monitoreo en vivo (11/11).
// &tema=claro → tema claro; &skin=esmeralda → primario oscuro.
const verVigilancia = ver === "quien-baja" || ver === "en-vivo" || ver === "en-vivo-video";
// /harness.html?ver=conexion[&estado=vacio|aplicando][&tema=claro][&skin=dorado] → Conectar tu plataforma.
const verConexion = ver === "conexion";
const params = new URLSearchParams(window.location.search);
if (params.get("tema") === "claro") document.documentElement.classList.remove("dark");
if (ver === "app-medidor") prepararAppFalsa(params.get("estado") ?? "bien");
if (ver === "app-barra") prepararBarraFalsa(params.get("mac") !== "0");
if (params.get("skin")) document.documentElement.setAttribute("data-skin", params.get("skin")!);
// Como dentro de la app (AppShell → <main class="estilo-plano">): secciones y vidrios
// planos. Sin esto el banco mostraba marcos que en Maven no se ven (03/12/2026).
// &plano=0 lo apaga para comparar.
if (params.get("plano") !== "0") document.body.classList.add("estilo-plano");

// Desde el 16/11/2026 las frases bajan por idioma (lib/i18n.ts → cargarIdioma):
// sin esperar el paquete, el banco pintaba las claves en vez del texto.
const raiz = createRoot(document.getElementById("root")!);
void cargarIdioma(idiomaInicial()).finally(() => raiz.render(
  // /harness.html?ver=costos[&tema=claro] → el tablero de gasto de Costos con los números del 14/11.
  // /harness.html?ver=gracia[&tema=claro] → los minutos de gracia (Cowork + Expediente).
  // /harness.html?ver=guia-conexion[&estado=bien|justo|malo|error…][&tema=claro] → la Guía de conexión.
  // /harness.html?ver=guia-app[&sistema=mac][&en=app|celular] · ?ver=app-equipo → la app de Maven (18/11).
  // /harness.html?ver=llamada[&estado=llamando|grupo|entrante|en-curso][&tipo=audio] → llamada del Messenger (18/11).
  // /harness.html?ver=link-creadora[&tema=claro] → el Drive de la creadora por su link (30/11/2026).
  // /harness.html?ver=sala-de-espera[&app=mac] → la sala de espera de la reunión (01/12/2026).
  // /harness.html?ver=tablas → las tablas en el teléfono: filas de lista planas (03/12/2026).
  ver === "tablas" ? (
    <StrictMode>
      <LanguageProvider><BancoTablasMovil /></LanguageProvider>
    </StrictMode>
  ) :
  ver === "sala-de-espera" ? (
    <StrictMode>
      <LanguageProvider><BancoSalaDeEspera /></LanguageProvider>
    </StrictMode>
  ) :
  ver === "link-creadora" ? (
    <StrictMode>
      <LanguageProvider><BancoLinkCreadora /></LanguageProvider>
    </StrictMode>
  ) :
  // /harness.html?ver=barra-zoom[&anfitrion=1][&telefono=1][&ancho=640] → la barra como Zoom (02/12/2026).
  ver === "barra-zoom" ? (
    <StrictMode>
      <LanguageProvider><BancoBarraZoom /></LanguageProvider>
    </StrictMode>
  ) :
  // /harness.html?ver=miniatura[&n=7][&pantalla=1] → la ventanita de la llamada (30/11/2026).
  // /harness.html?ver=pantalla-grilla → el marco toma la forma de la pantalla compartida (07/12/2026).
  ver === "pantalla-grilla" ? (
    <StrictMode>
      <LanguageProvider><BancoPantallaEnGrilla /></LanguageProvider>
    </StrictMode>
  ) :
  ver === "miniatura" ? (
    <StrictMode>
      <LanguageProvider><BancoMiniatura /></LanguageProvider>
    </StrictMode>
  ) :
  ver === "pedido" ? (
    <StrictMode>
      <LanguageProvider><BancoPedido /></LanguageProvider>
    </StrictMode>
  ) :
  // /harness.html?ver=micro[&demora=600][&falla=1] → el botón del micrófono al instante (28/11); lo mide scripts/robot-llamadas.
  ver === "micro" ? (
    <StrictMode>
      <LanguageProvider><BancoMicro demora={Number(params.get("demora") ?? 600)} falla={params.get("falla") === "1"} /></LanguageProvider>
    </StrictMode>
  ) :
  ver === "llamada" ? (
    <StrictMode>
      <LanguageProvider><BancoLlamada estado={params.get("estado") ?? "llamando"} tipo={params.get("tipo") ?? "video"} /></LanguageProvider>
    </StrictMode>
  ) :
  ver === "fondo" ? (
    <BancoFondo />
  ) :
  // /harness.html?ver=camara-anfitrion → la cámara del anfitrión de Cowork con el fondo difuminado (18/11).
  ver === "camara-anfitrion" ? (
    <BancoCamaraAnfitrion />
  ) :
  // /harness.html?ver=app-medidor[&estado=rojo][&tema=claro] → medidor, versión nueva y novedades (18/11).
  ver === "app-barra" ? (
    <StrictMode>
      <LanguageProvider><BancoAppBarra /></LanguageProvider>
    </StrictMode>
  ) : ver === "app-medidor" ? (
    <StrictMode>
      <LanguageProvider><BancoAppMedidor /></LanguageProvider>
    </StrictMode>
  ) :
  ver === "guia-app" ? (
    <StrictMode>
      <LanguageProvider><BancoGuiaApp sistema={params.get("sistema") ?? "windows"} en={params.get("en") ?? ""} /></LanguageProvider>
    </StrictMode>
  ) :
  ver === "app-equipo" ? (
    <StrictMode>
      <LanguageProvider><BancoAppDelEquipo /></LanguageProvider>
    </StrictMode>
  ) :
  ver === "guia-conexion" ? (
    <StrictMode>
      <LanguageProvider><BancoGuiaConexion estado={params.get("estado") ?? "quieto"} /></LanguageProvider>
    </StrictMode>
  ) :
  // /harness.html?ver=casos[&tema=claro] → revisión de RR. HH. (19/11/2026).
  ver === "casos" ? (
    <StrictMode>
      <LanguageProvider><BancoCasos /></LanguageProvider>
    </StrictMode>
  ) :
  // /harness.html?ver=persona[&pestana=paso][&tema=claro] → la ficha de la persona con la estética de Shift (29/11/2026).
  ver === "persona" ? (
    <StrictMode>
      <LanguageProvider><BancoPersona pestana={params.get("pestana")} /></LanguageProvider>
    </StrictMode>
  ) :
  // /harness.html?ver=ajustes&p=empresa|posiciones|personas|permisos|cuenta|notif[&tab=…][&tema=claro] → Ajustes con la estética de Cowork (29/11/2026).
  ver === "ajustes" ? (
    <StrictMode>
      <LanguageProvider><BancoAjustes pagina={params.get("p")} tab={params.get("tab")} /></LanguageProvider>
    </StrictMode>
  ) :
  // /harness.html?ver=argos[&t=donde|ahora|llamadas|revision|flexibles|ajustes][&tema=claro] → todo Argos (29/11/2026).
  // /harness.html?ver=centro[&tema=claro] → el inicio del dueño con la estética de Cowork y Shift (29/11/2026).
  // /harness.html?ver=correo[&abrir=1][&tema=claro] → el Correo con la estética de Cowork (29/11/2026).
  ver === "correo" ? (
    <StrictMode>
      <LanguageProvider><BancoCorreo /></LanguageProvider>
    </StrictMode>
  ) :
  // /harness.html?ver=messenger[&c=g1|d1|ninguno][&tema=claro] → el Messenger con la estética de Cowork (29/11/2026).
  ver === "messenger" ? (
    <StrictMode>
      <LanguageProvider><BancoMessenger /></LanguageProvider>
    </StrictMode>
  ) :
  // /harness.html?ver=campana[&estado=vacio|solo][&abrir=0][&tema=claro] → la campana de avisos (29/11/2026).
  ver === "campana" ? (
    <StrictMode>
      <LanguageProvider><BancoCampana /></LanguageProvider>
    </StrictMode>
  ) :
  // /harness.html?ver=meet[&estado=vacio|error|cargando][&tema=claro] → la portada de Meet con la estética de Cowork (29/11/2026).
  ver === "meet" ? (
    <StrictMode>
      <LanguageProvider><BancoMeet /></LanguageProvider>
    </StrictMode>
  ) :
  // /harness.html?ver=oficina[&p=docs|hojas|presentaciones|calendario|drive|links|costos|nas][&tema=claro] → la Oficina (29/11/2026).
  ver === "oficina" ? (
    <StrictMode>
      <LanguageProvider><BancoOficina /></LanguageProvider>
    </StrictMode>
  ) :
  ver === "centro" ? (
    <StrictMode>
      <LanguageProvider><BancoCentro /></LanguageProvider>
    </StrictMode>
  ) :
  ver === "argos" ? (
    <StrictMode>
      <LanguageProvider><BancoArgos pestana={params.get("t")} /></LanguageProvider>
    </StrictMode>
  ) :
  // /harness.html?ver=shift[&dia=AAAA-MM-DD][&tema=claro] → la cabecera compacta de Argos → Shift (28/11/2026).
  ver === "shift" ? (
    <StrictMode>
      <LanguageProvider><BancoShift diaInicial={params.get("dia")} /></LanguageProvider>
    </StrictMode>
  ) :
  // /harness.html?ver=mi-pausa[&tema=claro] → la pantalla de pausa plana (02/12/2026).
  ver === "mi-pausa" ? (
    <StrictMode>
      <LanguageProvider><BancoMiPausa /></LanguageProvider>
    </StrictMode>
  ) :
  // /harness.html?ver=turno[&tema=claro] → marcar entrada / salida (19/11/2026).
  ver === "turno" ? (
    <StrictMode>
      <LanguageProvider><BancoTurno /></LanguageProvider>
    </StrictMode>
  ) :
  // /harness.html?ver=hoja-horas[&v=hoja|persona|ajustes] → muestra de la hoja de horas (08/12/2026).
  ver === "hoja-horas" ? (
    <StrictMode>
      <LanguageProvider><BancoHojaHoras vistaInicial={params.get("v")} /></LanguageProvider>
    </StrictMode>
  ) :
  ver === "gracia" ? (
    <StrictMode>
      <LanguageProvider><BancoGracia /></LanguageProvider>
    </StrictMode>
  ) :
  ver === "costos" ? (
    <StrictMode>
      <LanguageProvider><BancoCostos /></LanguageProvider>
    </StrictMode>
  ) :
  verVigilancia ? (
    <StrictMode>
      <LanguageProvider><BancoVigilancia cual={ver as "quien-baja" | "en-vivo" | "en-vivo-video"} /></LanguageProvider>
    </StrictMode>
  ) :
  verConexion ? (
    <StrictMode>
      <LanguageProvider><BancoConexionEquipo estado={params.get("estado") ?? "ensayo"} abrir={params.get("abrir") === "1"} /></LanguageProvider>
    </StrictMode>
  ) :
  verPantalla ? (
    <StrictMode>
      <LanguageProvider>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter>
            <div className="flex h-dvh flex-col bg-background text-foreground">
              {ver === "oficina-ai" ? <VirtualOfficePage /> : <TardanzasPage />}
            </div>
          </MemoryRouter>
        </QueryClientProvider>
      </LanguageProvider>
    </StrictMode>
  ) :
  verTablero ? (
    <StrictMode>
      <LanguageProvider><BancoTableros cual={ver as "mio" | "rrhh"} /></LanguageProvider>
    </StrictMode>
  ) :
  verNas ? (
    <StrictMode>
      <LanguageProvider>{ver === "links" ? <BancoLinks /> : <BancoNas pagina={ver === "nas-pagina"} />}</LanguageProvider>
    </StrictMode>
  ) :
  <StrictMode>
    <LanguageProvider>
      {/* UsersTable lee permisos con react-query: sin proveedor la vista se caía (03/12/2026). */}
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <div className="min-h-dvh bg-background p-4 text-foreground sm:p-6">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Vista lista
          </h2>
          <UsersTable
            users={USERS}
            onEditRole={noop}
            onEdit={noop}
            onResetPassword={noop}
            onMigrarCorreo={noop}
            onDelete={noop}
            onRemoveRole={noop}
          />
          <h2 className="mb-3 mt-8 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Vista tarjetas
          </h2>
          <UsersGrid
            users={USERS}
            onEditRole={noop}
            onEdit={noop}
            onResetPassword={noop}
            onMigrarCorreo={noop}
            onDelete={noop}
            onRemoveRole={noop}
          />
        </div>
      </MemoryRouter>
      </QueryClientProvider>
    </LanguageProvider>
  </StrictMode>,
));
