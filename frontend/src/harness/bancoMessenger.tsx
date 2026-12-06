// Banco de pruebas: el Messenger con la estética de Cowork (29/11/2026), sin login ni base.
// /harness.html?ver=messenger[&c=g1|d1|ninguno][&lista=grupos][&sindm=1][&tema=claro]
// Se dibuja la página de verdad (ChatProvider + CallProvider + MessengerPage) con un
// Supabase de mentira: cada tabla devuelve filas inventadas con la forma real y los
// filtros simples (eq, in, is) se aplican, así abrir un chat trae SUS mensajes. Nada sale
// a la red, nada se escribe en ninguna base y nunca se manda un mensaje de verdad.
import type { User } from "@supabase/supabase-js";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthContext } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { ChatProvider } from "@/hooks/ChatProvider";
import { CallProvider } from "@/components/CallProvider";
import Messenger from "@/pages/Messenger";

const ahora = Date.now();
const hace = (min: number) => new Date(ahora - min * 60_000).toISOString();

type Fila = Record<string, unknown>;
const YO_ID = "yo";

const PERSONAS: Fila[] = [
  { id: YO_ID, full_name: "Alvaro Stephan Mejía", avatar_url: null, avatar_seed: null, whatsapp_push_name: null, deleted_at: null, ui_prefs: null },
  { id: "p1", full_name: "Fabiana Durán", avatar_url: null, avatar_seed: "dd959846-929b-4b10-a8ba-42c821996e8a:41y34u", whatsapp_push_name: null, deleted_at: null },
  { id: "p2", full_name: "Daniel Ospina", avatar_url: null, avatar_seed: "4d502376-eb16-42f6-bda2-4b92582a26e6:8akzua", whatsapp_push_name: null, deleted_at: null },
  { id: "p3", full_name: "Isabel Tuiran", avatar_url: null, avatar_seed: "85726405-3037-456a-9af2-c167f707237a:qsv2tq", whatsapp_push_name: null, deleted_at: null },
  { id: "p4", full_name: "Jhon Lopez", avatar_url: null, avatar_seed: "c5b124cb-f272-458d-aa8e-1b11de0ff4d6:u26ao5", whatsapp_push_name: null, deleted_at: null },
  { id: "p5", full_name: "Monica Duque", avatar_url: null, avatar_seed: null, whatsapp_push_name: null, deleted_at: null },
  { id: "p6", full_name: "Breyner Garzon", avatar_url: null, avatar_seed: "4dbb13f9-8831-4247-b054-ce738a808486:x1wtbh", whatsapp_push_name: null, deleted_at: null },
  { id: "p7", full_name: "Alexandra Giraldo", avatar_url: null, avatar_seed: "1b192984-d94d-4d93-8dc1-f185e2c51b12:cmfwbo", whatsapp_push_name: null, deleted_at: null },
];

const conv = (id: string, type: "direct" | "group", name: string | null, min: number): Fila => ({
  id, type, name, description: null, avatar_url: null, created_by: YO_ID,
  created_at: hace(60 * 24 * 30), updated_at: hace(min),
  msg_permission: "all", members_visibility: "all", info_permission: "admins", add_permission: "admins", require_approval: false,
});
const CONVERSACIONES: Fila[] = [
  conv("g1", "group", "Supervisores turno PM", 4),
  conv("d1", "direct", null, 12),
  conv("d2", "direct", null, 50),
  conv("g2", "group", "Anuncios de la agencia", 90),
  conv("d3", "direct", null, 60 * 5),
  conv("d4", "direct", null, 60 * 26),
  conv("d5", "direct", null, 60 * 24 * 3),
  // ?lista=grupos → muchos grupos, nombres EN MAYÚSCULAS y un 99+ (como el de producción).
  ...(new URLSearchParams(window.location.search).get("lista") === "grupos" ? [
    conv("g3", "group", "CHATTERS TURNO AM", 2),
    conv("g4", "group", "MASSIVE · SUPERVISIÓN", 8),
    conv("g5", "group", "Creadoras nuevas", 35),
    conv("g6", "group", "UNLOK PLUS", 70),
    conv("g7", "group", "Pagos y facturas", 60 * 3),
    conv("g8", "group", "RR. HH.", 60 * 30),
  ] : []),
];
const MIEMBROS: Record<string, string[]> = {
  g1: [YO_ID, "p1", "p2", "p3", "p6"], g2: [YO_ID, "p1", "p2", "p3", "p4", "p5", "p6", "p7"],
  g3: [YO_ID, "p2", "p3", "p6"], g4: [YO_ID, "p1", "p2"], g5: [YO_ID, "p5", "p7"], g6: [YO_ID, "p4", "p6"], g7: [YO_ID, "p4"], g8: [YO_ID, "p5"],
  d1: [YO_ID, "p1"], d2: [YO_ID, "p2"], d3: [YO_ID, "p4"], d4: [YO_ID, "p5"], d5: [YO_ID, "p7"],
};
let pid = 1;
const PARTICIPANTES: Fila[] = Object.entries(MIEMBROS).flatMap(([c, ids]) => ids.map((u) => ({
  id: `pa${pid++}`, conversation_id: c, user_id: u, role: u === YO_ID ? "admin" : "member",
  joined_at: hace(60 * 24 * 30), last_read_at: hace(30), is_muted: c === "g2" && u === YO_ID, notifications_mode: "all",
})));

let mid = 1;
const msj = (c: string, de: string, min: number, content: string, extra: Partial<Fila> = {}): Fila => ({
  id: `m${mid++}`, conversation_id: c, sender_id: de, content, type: "text", file_url: null, file_name: null, file_size: null,
  reply_to_id: null, album_id: null, is_thread_reply: false, is_edited: false, is_deleted: false, content_rich: null,
  api_key_id: null, api_display_name: null, created_at: hace(min), updated_at: hace(min), ...extra,
});
const MENSAJES: Fila[] = [
  msj("g1", "p1", 180, "Buenas tardes equipo, arrancamos el turno PM. Recuerden revisar la parrilla antes de las 5."),
  msj("g1", "p2", 170, "Listo, ya la revisé. Isabel pidió el sábado libre, ¿alguien cubre de 4 a 12?"),
  msj("g1", YO_ID, 160, "Yo hablo con Breyner para que no se cruce con su horario. @Daniel Ospina avísame si cambia algo."),
  msj("g1", "p6", 120, "Puedo cubrir el sábado sin problema 👍"),
  msj("g1", "p3", 60, "Gracias Breyner! Les paso el reporte del jueves para que lo vean.", { type: "file", file_url: "banco/reporte.pdf", file_name: "reporte-turno-jueves.pdf", file_size: 482_000 }),
  msj("g1", "p1", 25, "Perfecto. Mañana revisamos las horas de la semana con RR. HH. y cerramos el informe antes del viernes para que salga la nómina sin atrasos."),
  msj("g1", "p2", 4, "¿Alguien vio el aviso de Argos de esta mañana? Me salió que la cámara de dos personas se cortó."),
  msj("g1", YO_ID, 3, "Sí, ya lo vi. Lo reviso ahora"),
  msj("g1", YO_ID, 2, "👍🙏"),
  msj("d1", "p1", 40, "Hola Alvaro, ¿tienes un minuto para revisar el horario de diciembre?"),
  msj("d1", YO_ID, 30, "Sí, mándamelo y lo vemos."),
  msj("d1", "p1", 12, "Te lo dejé en la Oficina, carpeta de RR. HH."),
  msj("d1", YO_ID, 10, "🎤 Nota de voz (0:18)", { type: "file", file_url: "banco/nota.webm", file_name: "voice-note-1-18s.webm", file_size: 90_000 }),
  msj("d1", "p1", 8, "🎤 Nota de voz (0:42)", { type: "file", file_url: "banco/nota2.webm", file_name: "voice-note-2-42s.webm", file_size: 210_000 }),
  // Tanda 2 (04/12/2026): reenviado, vista de link, encuesta y contacto.
  msj("d1", "p1", 7, "Recordatorio: el lunes es feriado, el turno AM entra a las 10.", { reenviado: true }),
  msj("d1", YO_ID, 6, "Mira la guía nueva https://ejemplo.com/guia-turnos"),
  msj("d1", "p1", 5, "📊 ¿Qué día hacemos la reunión de diciembre?", { id: "enc1", es_encuesta: true }),
  msj("d1", YO_ID, 4, "👤 Daniel Ospina", { contacto_id: "p2" }),
  msj("d2", "p2", 50, "Ya cerré la sesión del sábado."),
  msj("d2", YO_ID, 45, "Perfecto, gracias Daniel."),
  msj("g2", "p4", 90, "Recordatorio: el lunes es feriado, el turno AM entra a las 10."),
  msj("d3", YO_ID, 60 * 5, "Gracias Jhon, quedo atento."),
  msj("d4", "p5", 60 * 26, "Te mandé los contratos firmados."),
  msj("d5", "p7", 60 * 24 * 3, "¡Listo!"),
  msj("g3", "p2", 2, "Arrancamos el turno AM, todos conectados menos Isabel que avisó que llega 10 minutos tarde."),
  msj("g4", "p1", 8, "Revisen los números de ayer antes de la reunión."),
  msj("g5", "p7", 35, "Bienvenidas a las tres creadoras nuevas 🎉"),
  msj("g6", "p4", 70, "Ya está el contenido de la semana en el Drive."),
  msj("g7", YO_ID, 60 * 3, "Pagado, gracias."),
  msj("g8", "p5", 60 * 30, "Recuerden firmar los contratos."),
].reverse(); // el hook pide los más nuevos primero y los da vuelta

const ultimos = (): Fila[] => {
  const porChat = new Map<string, Fila>();
  for (const m of MENSAJES) if (!porChat.has(m.conversation_id as string)) porChat.set(m.conversation_id as string, m);
  return [...porChat.values()];
};

/** Recibos inventados de MIS mensajes: d3 leído (azul en la lista), g7 entregado,
 *  d2 sin entregar (✓); en g1 dos leyeron, uno lo recibió y otro no. */
function recibos(): Fila[] {
  const mio = (c: string, inicio: string) => MENSAJES.find((m) => m.conversation_id === c && m.sender_id === YO_ID && (m.content as string).startsWith(inicio))!.id;
  const r = (message_id: unknown, user_id: string, leido: boolean): Fila => ({ message_id, user_id, delivered_at: hace(150), read_at: leido ? hace(140) : null });
  const g1 = mio("g1", "Yo hablo");
  return [
    r(g1, "p1", true), r(g1, "p2", true), r(g1, "p3", false),
    r(mio("d1", "Sí,"), "p1", true),
    r(mio("d3", "Gracias"), "p4", true),
    r(mio("g7", "Pagado"), "p4", false),
  ];
}

const TABLAS: Record<string, Fila[]> = {
  profiles: PERSONAS,
  // &sindm=1 → sin mensajes directos (la píldora «Nuevo mensaje» junto al título).
  chat_conversations: new URLSearchParams(window.location.search).get("sindm") ? CONVERSACIONES.filter((c) => c.type === "group") : CONVERSACIONES,
  chat_participants: PARTICIPANTES,
  chat_messages: MENSAJES,
  chat_pinned: [{ user_id: YO_ID, conversation_id: "g1", position: 0 }],
  chat_archived: [],
  chat_reactions: [{ id: "r1", message_id: MENSAJES.find((m) => (m.content as string).startsWith("Puedo cubrir"))!.id, user_id: "p1", emoji: "🙌", created_at: hace(110) }],
  // Los ✓ como WhatsApp (01/12/2026): leído en azul, entregado gris, sin entregar ✓.
  chat_read_receipts: recibos(),
  user_roles: [{ user_id: YO_ID, role: "admin" }],
  role_groups: [{ role_name: "admin", is_supervisor_or_above: true }],
  chat_programados: [],
  chat_encuestas: [{ message_id: "enc1", pregunta: "¿Qué día hacemos la reunión de diciembre?", opciones: ["Lunes 8", "Miércoles 10", "Viernes 12"], varias: false }],
  chat_votos: [{ message_id: "enc1", user_id: "p1", opcion: 1 }, { message_id: "enc1", user_id: YO_ID, opcion: 1 }, { message_id: "enc1", user_id: "p3", opcion: 0 }],
  chat_vistas_link: [{ url: "https://ejemplo.com/guia-turnos", ok: true, titulo: "Guía de turnos 2027", descripcion: "Cómo pedir cambios de turno, cubrir a un compañero y avisar ausencias.", imagen: null, sitio: "ejemplo.com" }],
  calls: [],
  call_participants: [],
};

// ?demo=1 — las capturas de la App Store (02/12/2026): la misma pantalla con una empresa
// inventada («Northwind», en inglés) y nunca con nombres de gente real. Se cambia DESPUÉS de
// armar TABLAS: los recibos ya se calcularon con los textos originales.
if (new URLSearchParams(window.location.search).get("demo") === "1") {
  const nombres: Record<string, string> = {
    [YO_ID]: "Jordan Reyes", p1: "Maya Chen", p2: "Sam Patel", p3: "Olivia Brooks", p4: "Daniel Kim",
    p5: "Sofia Alvarez", p6: "Liam Carter", p7: "Emma Wilson",
  };
  for (const p of PERSONAS) p.full_name = nombres[p.id as string] ?? p.full_name;
  const grupos: Record<string, string> = { g1: "Operations Team", g2: "Company Announcements" };
  for (const c of CONVERSACIONES) if (grupos[c.id as string]) c.name = grupos[c.id as string];
  const textos = [
    "Good afternoon team! Weekly sync at 3:00 PM in the virtual office.",
    "Got it. Olivia asked for Saturday off — can someone cover 4 to 12?",
    "I'll check with Liam so it doesn't overlap his shift. @Sam Patel let me know if anything changes.",
    "Happy to cover Saturday 👍",
    "Thanks Liam! Sharing Thursday's report so you can take a look.",
    "Perfect. Tomorrow we'll review the week's hours and close the report before Friday.",
    "Did anyone see the notification this morning? Two cameras dropped during the client call.",
    "Hi Jordan, do you have a minute to review the December schedule?",
    "Sure, send it over and we'll go through it.",
    "I left it in the Office, HR folder.",
    "I wrapped up Saturday's session.",
    "Perfect, thanks Sam.",
    "Reminder: Monday is a holiday, the morning shift starts at 10.",
    "Thanks Daniel, I'll keep an eye on it.",
    "I sent you the signed contracts.",
    "Done!",
  ];
  // MENSAJES está al revés (más nuevos primero): se recorre en el orden en que se escribió.
  const enOrden = [...MENSAJES].reverse();
  textos.forEach((t, i) => { if (enOrden[i]) enOrden[i].content = t; });
  const archivo = enOrden.find((m) => m.type === "file");
  if (archivo) archivo.file_name = "weekly-report.pdf";
  // En la lista (sin chat abierto) la app real tiene su barra de arriba con el margen del
  // notch; el banco no la dibuja, así que se deja ese margen a mano.
  if (new URLSearchParams(window.location.search).get("c") === "ninguno") {
    document.documentElement.style.paddingTop = "env(safe-area-inset-top)";
    document.documentElement.style.boxSizing = "border-box";
    document.documentElement.style.height = "100dvh";
  }
}
const RPCS: Record<string, Fila[]> = {
  get_last_messages: ultimos(),
  get_unread_counts: [{ conversation_id: "g1", unread_count: 3 }, { conversation_id: "d1", unread_count: 1 }, { conversation_id: "g2", unread_count: 1 },
    { conversation_id: "g3", unread_count: 128 }, { conversation_id: "g4", unread_count: 12 }, { conversation_id: "g5", unread_count: 2 }],
  get_mentioned_conversations: [],
};

/** Un «query builder» de mentira que SÍ aplica eq / in / is. Escribir no hace nada. */
function constructor(base: Fila[]) {
  let filas = [...base];
  const b: Record<string, unknown> = {};
  const encadenar = () => b;
  for (const m of ["select", "neq", "gt", "gte", "lt", "lte", "not", "or", "and", "filter", "match", "order", "limit", "range",
    "ilike", "like", "contains", "containedBy", "textSearch", "overlaps", "returns", "abortSignal", "csv"]) b[m] = encadenar;
  for (const m of ["insert", "update", "upsert", "delete"]) b[m] = () => { filas = []; return b; };
  b.eq = (col: string, v: unknown) => { filas = filas.filter((f) => !(col in f) || f[col] === v); return b; };
  b.in = (col: string, vs: unknown[]) => { filas = filas.filter((f) => !(col in f) || vs.includes(f[col])); return b; };
  b.is = (col: string, v: unknown) => { filas = filas.filter((f) => !(col in f) || (f[col] ?? null) === v); return b; };
  const respuesta = () => ({ data: filas, error: null, count: filas.length, status: 200, statusText: "OK" });
  b.single = () => Promise.resolve({ ...respuesta(), data: filas[0] ?? null });
  b.maybeSingle = b.single;
  b.then = (ok: (v: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve(respuesta()).then(ok, mal);
  return b;
}
const canal = () => {
  const c: Record<string, unknown> = {};
  c.on = () => c; c.subscribe = (cb?: (s: string) => void) => { cb?.("SUBSCRIBED"); return c; }; c.unsubscribe = () => Promise.resolve("ok");
  c.send = () => Promise.resolve("ok"); c.track = () => Promise.resolve("ok"); c.untrack = () => Promise.resolve("ok"); c.presenceState = () => ({});
  return c;
};

function instalar() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const s = supabase as any;
  s.from = (tabla: string) => constructor(TABLAS[tabla] ?? []);
  // «últ. vez» (tanda 2): la RPC devuelve una hora suelta, no filas.
  s.rpc = (nombre: string) => nombre === "chat_ultima_vez_de"
    ? Promise.resolve({ data: hace(42), error: null })
    : constructor(RPCS[nombre] ?? []);
  s.channel = canal;
  s.removeChannel = () => Promise.resolve("ok");
  s.getChannels = () => [];
  Object.defineProperty(s, "functions", { get: () => ({ invoke: () => Promise.resolve({ data: {}, error: null }) }), configurable: true });
  Object.defineProperty(s, "storage", { get: () => ({ from: () => ({
    createSignedUrl: () => Promise.resolve({ data: { signedUrl: null }, error: null }),
    createSignedUrls: () => Promise.resolve({ data: [], error: null }),
    getPublicUrl: () => ({ data: { publicUrl: "" } }),
  }) }), configurable: true });
  s.auth.getSession = () => Promise.resolve({ data: { session: { access_token: "x", user: { id: YO_ID } } }, error: null });
  s.auth.getUser = () => Promise.resolve({ data: { user: { id: YO_ID } }, error: null });
  s.auth.onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });
  const fetchDeVerdad = window.fetch.bind(window);
  window.fetch = (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    if (/^https?:\/\/(?!localhost|127\.0\.0\.1)/.test(url)) return Promise.reject(new Error("sin red en el banco"));
    return fetchDeVerdad(entrada, init);
  };
}
const params = new URLSearchParams(window.location.search);
if (params.get("ver") === "messenger") {
  instalar();
  try {
    localStorage.setItem("app-language", params.get("idioma") ?? "es");
    sessionStorage.removeItem(`messenger.chatAbierto.${YO_ID}`);
  } catch { /* sin almacenamiento */ }
}

const TEMA = params.get("tema") === "claro" ? "light" : "dark";
const YO = { id: YO_ID, email: new URLSearchParams(window.location.search).get("demo") === "1" ? "jordan@northwind.example" : "alvaro@maven-ai.me", app_metadata: {}, user_metadata: {}, aud: "authenticated", created_at: "2026-01-01" } as unknown as User;
const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

export default function BancoMessenger() {
  const c = params.get("c") ?? "g1";
  const entrada = c === "ninguno" ? "/messenger" : `/messenger?c=${encodeURIComponent(c)}`;
  return (
    <AuthContext.Provider value={{ user: YO, session: null, loading: false, signOut: async () => {} }}>
      <QueryClientProvider client={cliente}>
        <TooltipProvider>
          <ThemeProvider attribute="class" enableSystem={false} storageKey={`banco-messenger-${TEMA}`} defaultTheme={TEMA}>
            <MemoryRouter initialEntries={[entrada]}>
              <ChatProvider>
                <CallProvider>
                  <div className="fondo-glass flex h-dvh flex-col bg-background text-foreground">
                    <Messenger />
                  </div>
                </CallProvider>
              </ChatProvider>
            </MemoryRouter>
          </ThemeProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </AuthContext.Provider>
  );
}
