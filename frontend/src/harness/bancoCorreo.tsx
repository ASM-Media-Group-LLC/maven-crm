// Banco de pruebas: el Correo con la estética de Cowork (29/11/2026), sin login ni base.
// /harness.html?ver=correo[&abrir=1][&tema=claro]
// Se dibuja la página de verdad con un Supabase de mentira (como el banco del Centro):
// cada tabla devuelve filas inventadas con la forma real y los filtros simples (eq, in,
// is) se aplican de verdad, así abrir un correo trae SU cuerpo. Nada sale a la red,
// nada se escribe y nunca se manda un correo (la edge contesta vacío).
import type { User } from "@supabase/supabase-js";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthContext } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import CorreoPage from "@/pages/correo/CorreoPage";

const ahora = Date.now();
const hace = (min: number) => new Date(ahora - min * 60_000).toISOString();

type Fila = Record<string, unknown>;
let uid = 100;
const correo = (f: Partial<Fila> & { from_addr: string; subject: string; min: number }): Fila => {
  const n = uid++;
  return {
    id: `m${n}`, uid: n, folder: "INBOX", to_addr: "Dueño <dueno@maven-ai.me>", cc_addr: null,
    date: hace(f.min), snippet: "", unread: false, message_id: `<m${n}@ejemplo.test>`,
    in_reply_to: null, refs: null, reaccion: null, remote_images: 0, attachments: [], truncated: false,
    text_body: null, html: null, ...f,
  };
};

const CUERPO = `<p>Hola equipo,</p>
<p>Les comparto el resumen de la semana: las creadoras nuevas ya están en la parrilla y el
reporte de horas quedó listo para revisión. Si ven algo raro en los números, me avisan por
aquí o por el Messenger.</p>
<p>Adjunto el informe en PDF y la planilla con el detalle por persona.</p>
<p>Gracias,<br/>Fabiana</p>`;

const MENSAJES: Fila[] = [
  correo({ from_addr: "Fabiana Durán <fabiana.duran@unlok.me>", subject: "Resumen de la semana y reporte de horas", min: 12, unread: true,
    snippet: "Hola equipo, les comparto el resumen de la semana: las creadoras nuevas ya están en la parrilla…", html: CUERPO,
    cc_addr: "Daniel Ospina <daniel.ospina@unlok.me>, Monica Duque <monica.duque@unlok.me>",
    attachments: [
      { filename: "informe-semanal-noviembre.pdf", contentType: "application/pdf", sizeBytes: 482_000, contentId: null },
      { filename: "horas-por-persona.xlsx", contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", sizeBytes: 38_000, contentId: null },
    ] }),
  correo({ from_addr: "Daniel Ospina <daniel.ospina@unlok.me>", subject: "Re: Turno PM del sábado", min: 48, unread: true,
    snippet: "Perfecto, entonces cubro yo de 4 a 12. Le aviso a Breyner para que no se cruce con su horario.",
    message_id: "<t3@ejemplo.test>", in_reply_to: "<t2@ejemplo.test>", refs: ["<t1@ejemplo.test>", "<t2@ejemplo.test>"],
    text_body: "Perfecto, entonces cubro yo de 4 a 12." }),
  correo({ from_addr: "Monica Duque <monica.duque@unlok.me>", subject: "Re: Turno PM del sábado", min: 95,
    snippet: "¿Alguien puede cubrir el PM del sábado? Isabel pidió el día.", message_id: "<t2@ejemplo.test>",
    in_reply_to: "<t1@ejemplo.test>", refs: ["<t1@ejemplo.test>"], text_body: "¿Alguien puede cubrir?" }),
  correo({ from_addr: "Isabel Tuiran <isabel.tuiran@unlok.me>", subject: "Turno PM del sábado", min: 180,
    snippet: "Necesito el sábado libre por un trámite. ¿Se puede cambiar?", message_id: "<t1@ejemplo.test>", text_body: "Necesito el sábado libre." }),
  correo({ from_addr: "Stripe <notificaciones@stripe.example>", subject: "Tu pago mensual se procesó correctamente", min: 60 * 5,
    snippet: "Recibimos el pago de la suscripción de noviembre. Puedes descargar la factura desde tu panel." }),
  correo({ from_addr: "Jhon Lopez <jhon.j.lopez@unlok.me>", subject: "Accesos a la carpeta de contratos en la Oficina", min: 60 * 7, unread: true,
    snippet: "Ya les di acceso de lectura a RR. HH.; si alguien necesita editar me dicen y lo cambio." }),
  correo({ from_addr: "Alexandra Giraldo <alexandra.giraldo@maven-ai.me>", subject: "Propuesta de horario para diciembre (versión final, con los cambios que pidió Alvaro en la reunión del lunes)", min: 60 * 26,
    snippet: "Adjunto la versión final. Cambié los turnos de la segunda quincena para que nadie quede con más de seis días seguidos." }),
  correo({ from_addr: "Google Workspace <no-reply@google.example>", subject: "Alerta de seguridad: nuevo inicio de sesión", min: 60 * 30,
    snippet: "Se detectó un inicio de sesión nuevo en un dispositivo Mac. Si fuiste tú, no tienes que hacer nada." }),
  correo({ from_addr: "Breyner Garzon <breyner.garzon@unlok.me>", subject: "Capturas del turno del jueves", min: 60 * 50,
    snippet: "Te paso las capturas que pediste. La cámara se cortó dos veces por el internet." }),
  correo({ from_addr: "David Aunta <david.aunta@maven-ai.me>", subject: "Reunión de coordinadores", min: 60 * 24 * 6,
    snippet: "Movemos la reunión al viernes a las 10. Traigan los números de su equipo." }),
  correo({ from_addr: "Michel Zarate <michel.zarate@unlok.me>", subject: "(sin asunto)", min: 60 * 24 * 40, snippet: "" }),
  correo({ folder: "Enviado", from_addr: "Dueño <dueno@maven-ai.me>", to_addr: "Daniel Ospina <daniel.ospina@unlok.me>", subject: "Re: Turno PM del sábado", min: 70,
    snippet: "Gracias Daniel, quedo atento.", message_id: "<t2b@ejemplo.test>", in_reply_to: "<t2@ejemplo.test>", refs: ["<t1@ejemplo.test>", "<t2@ejemplo.test>"] }),
];

const ETIQUETAS: Fila[] = [
  { id: "e1", nombre: "Equipo", parent_id: null, bg_color: null, text_color: null, en_lista_etiquetas: "mostrar", en_lista_mensajes: true },
  { id: "e2", nombre: "Horarios", parent_id: "e1", bg_color: "#e7f6ee", text_color: "#13734b", en_lista_etiquetas: "mostrar", en_lista_mensajes: true },
  { id: "e3", nombre: "Pagos", parent_id: null, bg_color: "#fdf1e2", text_color: "#9a5a0f", en_lista_etiquetas: "mostrar", en_lista_mensajes: true },
];

const TABLAS: Record<string, Fila[]> = {
  v_my_mailbox: [{ email_address: "dueno@maven-ai.me", created_at: "2026-08-01", last_used_at: hace(5), is_active: true, has_error: false }],
  mail_folders: [
    { folder: "INBOX", unread: 3 }, { folder: "Enviado", unread: 0 }, { folder: "Borrador", unread: 0 },
    { folder: "Correo no deseado", unread: 2 }, { folder: "Papelera", unread: 0 }, { folder: "Archive", unread: 0 },
    { folder: "Notification", unread: 14 }, { folder: "Newsletter", unread: 0 },
  ],
  mail_messages: MENSAJES,
  mail_labels: ETIQUETAS,
  mail_message_labels: [
    { message_id: "<t3@ejemplo.test>", label_id: "e2" },
    { message_id: "<t1@ejemplo.test>", label_id: "e2" },
    { message_id: MENSAJES[4].message_id as string, label_id: "e3" },
  ],
  mail_signatures: [{ html: "<p>Saludos</p>", enabled: true }],
  mail_programados: [],
  profiles: [{ id: "yo", ui_prefs: null, full_name: "Dueño" }],
};

/** Un «query builder» de mentira que SÍ aplica eq / in / is / overlaps. */
function constructor(base: Fila[]) {
  let filas = [...base];
  const b: Record<string, unknown> = {};
  const encadenar = () => b;
  for (const m of ["select", "neq", "gt", "gte", "lt", "lte", "not", "or", "and", "filter", "match", "order", "limit", "range",
    "ilike", "like", "contains", "containedBy", "textSearch", "insert", "update", "upsert", "delete", "returns", "abortSignal", "csv"]) b[m] = encadenar;
  b.eq = (col: string, v: unknown) => { filas = filas.filter((f) => !(col in f) || f[col] === v); return b; };
  b.in = (col: string, vs: unknown[]) => { filas = filas.filter((f) => !(col in f) || vs.includes(f[col])); return b; };
  b.is = (col: string, v: unknown) => { filas = filas.filter((f) => !(col in f) || (f[col] ?? null) === v); return b; };
  b.overlaps = (col: string, vs: unknown[]) => { filas = filas.filter((f) => Array.isArray(f[col]) && (f[col] as unknown[]).some((x) => vs.includes(x))); return b; };
  const respuesta = () => ({ data: filas, error: null, count: filas.length, status: 200, statusText: "OK" });
  b.single = () => Promise.resolve({ ...respuesta(), data: filas[0] ?? null });
  b.maybeSingle = b.single;
  b.then = (ok: (v: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve(respuesta()).then(ok, mal);
  return b;
}
const canal = () => {
  const c: Record<string, unknown> = {};
  c.on = () => c; c.subscribe = (cb?: (s: string) => void) => { cb?.("SUBSCRIBED"); return c; }; c.unsubscribe = () => Promise.resolve("ok");
  c.send = () => Promise.resolve("ok"); c.track = () => Promise.resolve("ok"); c.presenceState = () => ({});
  return c;
};

function instalar() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const s = supabase as any;
  s.from = (tabla: string) => constructor(TABLAS[tabla] ?? []);
  s.rpc = () => constructor([]);
  s.channel = canal;
  s.removeChannel = () => Promise.resolve("ok");
  s.getChannels = () => [];
  // La edge del correo nunca se llama de verdad: contesta vacío (no manda nada).
  Object.defineProperty(s, "functions", { get: () => ({ invoke: () => Promise.resolve({ data: {}, error: null }) }), configurable: true });
  Object.defineProperty(s, "storage", { get: () => ({ from: () => ({
    createSignedUrl: () => Promise.resolve({ data: { signedUrl: null }, error: null }),
    getPublicUrl: () => ({ data: { publicUrl: "" } }),
  }) }), configurable: true });
  s.auth.getSession = () => Promise.resolve({ data: { session: { access_token: "x", user: { id: "yo" } } }, error: null });
  s.auth.getUser = () => Promise.resolve({ data: { user: { id: "yo" } }, error: null });
  s.auth.onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });
  const fetchDeVerdad = window.fetch.bind(window);
  window.fetch = (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    if (/^https?:\/\/(?!localhost|127\.0\.0\.1)/.test(url)) return Promise.reject(new Error("sin red en el banco"));
    return fetchDeVerdad(entrada, init);
  };
}
const params = new URLSearchParams(window.location.search);
if (params.get("ver") === "correo") {
  instalar();
  // En español salvo que se pida otro (&idioma=en): lo lee el LanguageProvider al arrancar.
  try { localStorage.setItem("app-language", params.get("idioma") ?? "es"); } catch { /* sin almacenamiento */ }
}

const TEMA = params.get("tema") === "claro" ? "light" : "dark";
const YO = { id: "yo", email: "dueno@maven-ai.me", app_metadata: {}, user_metadata: {}, aud: "authenticated", created_at: "2026-01-01" } as unknown as User;
const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

export default function BancoCorreo() {
  // ?abrir=1 → abre el primer correo (por el enlace de «Compartir en el chat»).
  const entrada = params.get("abrir") ? `/correo?mensaje=${encodeURIComponent(MENSAJES[0].message_id as string)}` : "/correo";
  return (
    <AuthContext.Provider value={{ user: YO, session: null, loading: false, signOut: async () => {} }}>
      <QueryClientProvider client={cliente}>
        <TooltipProvider>
          {/* El cuerpo del correo se pinta claro u oscuro según el tema (MailBody). */}
          <ThemeProvider attribute="class" enableSystem={false} storageKey={`banco-correo-${TEMA}`} defaultTheme={TEMA}>
          <MemoryRouter initialEntries={[entrada]}>
            <div className="fondo-glass flex h-dvh flex-col bg-background text-foreground">
              <CorreoPage />
            </div>
          </MemoryRouter>
          </ThemeProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </AuthContext.Provider>
  );
}
