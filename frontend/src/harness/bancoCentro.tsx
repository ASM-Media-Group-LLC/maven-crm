// Banco de pruebas: el inicio del dueño (Centro de operaciones) con la estética de
// Cowork y Shift (29/11/2026), sin login ni base.
// /harness.html?ver=centro[&tema=claro]
// Se dibuja la página de verdad con un Supabase de mentira (como el banco de Argos):
// cada tabla y cada RPC devuelve filas inventadas con la forma real; la edge de Cowork
// responde por un fetch de mentira. Nada sale a la red y nada se escribe.
import type { User } from "@supabase/supabase-js";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthContext } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import CentroDeOperaciones from "@/pages/centro/CentroDeOperaciones";

const ahora = Date.now();
const hace = (min: number) => new Date(ahora - min * 60_000).toISOString();
const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
const diaMenos = (n: number) => { const d = new Date(`${hoy}T12:00:00-05:00`); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
/** «HH:MM» de Bogotá de un día → ISO. */
const a = (dia: string, hhmm: string) => new Date(`${dia}T${hhmm}:00-05:00`).toISOString();

const GENTE = [
  { id: "u1", nombre: "Isabel Tuiran", estado: "activo", seed: "85726405-3037-456a-9af2-c167f707237a:qsv2tq", horas: 7.6 },
  { id: "u2", nombre: "Breyner Garzon", estado: "sin_pantalla", seed: "4dbb13f9-8831-4247-b054-ce738a808486:x1wtbh", horas: 6.9 },
  { id: "u3", nombre: "Alexandra Giraldo", estado: "activo", seed: "1b192984-d94d-4d93-8dc1-f185e2c51b12:cmfwbo", horas: 6.2 },
  { id: "u4", nombre: "Daniel Ospina", estado: "pausa", seed: "4d502376-eb16-42f6-bda2-4b92582a26e6:8akzua", horas: 5.4 },
  { id: "u5", nombre: "Fabiana Durán", estado: "fuera_de_cowork", seed: "dd959846-929b-4b10-a8ba-42c821996e8a:41y34u", horas: 3.1 },
  { id: "u6", nombre: "Valentina Restrepo Arango", estado: "no_ha_entrado", seed: "", horas: 0 },
  { id: "u7", nombre: "Monica Duque", estado: "activo", seed: "", horas: 2.4 },
  { id: "u8", nombre: "Thianny Mosquera", estado: "sin_camara", seed: "", horas: 0.6 },
];

// Llegadas de la semana: unos días con gente tarde, para ver las columnas.
const LLEGADA: Record<string, string[]> = {
  u1: ["08:58", "09:01", "09:12", "08:55", "09:00", "09:03", "08:59"],
  u2: ["09:20", "09:02", "09:00", "09:41", "09:05", "08:57", "10:35"],
  u3: ["09:00", "09:00", "09:00", "09:00", "09:18", "09:00", "09:09"],
  u4: ["08:50", "09:31", "08:59", "09:00", "09:00", "09:00", "09:00"],
  u5: ["09:00", "09:00", "09:00", "09:00", "09:00", "11:15", "09:00"],
  u7: ["09:00", "09:00", "09:07", "09:00", "09:00", "09:00", "09:47"],
  u8: ["09:00", "09:00", "09:00", "09:00", "09:00", "09:00", "09:00"],
};
const DIARIO = Object.entries(LLEGADA).flatMap(([id, horas]) =>
  horas.map((h, i) => ({ dia: diaMenos(6 - i), user_id: id, nombre: GENTE.find((g) => g.id === id)!.nombre, primer_ingreso: a(diaMenos(6 - i), h) })),
);

const TABLAS: Record<string, unknown[]> = {
  user_roles: [{ role: "admin", user_id: "yo" }],
  role_groups: [{ role_name: "admin", is_supervisor_or_above: true }],
  tenant_owners: [{ user_id: "yo" }],
  profiles: [
    { id: "yo", nivel: "dueno", full_name: "Dueño", avatar_url: null, avatar_seed: null, hora_entrada: null, hora_salida: null, deleted_at: null },
    ...GENTE.map((g) => ({ id: g.id, full_name: g.nombre, avatar_url: null, avatar_seed: g.seed || null, nivel: "miembro", hora_entrada: "09:00:00", hora_salida: "18:00:00", deleted_at: null })),
  ],
  horario_confirmado: GENTE.map((g) => ({ user_id: g.id })),
  // u6, u7 y u8 no vinieron hoy (07/12/2026: el Dashboard dice el porqué de cada uno).
  turno_marcas: Object.entries(LLEGADA).filter(([id]) => id !== "u7" && id !== "u8").map(([id, h]) => ({ user_id: id, inicio: a(hoy, h[6]) })),
  monitor_rondas: GENTE.filter((g) => g.horas > 0).map((g, i) => ({ user_id: g.id, last_at: hace(1 + i), trabajando: g.estado === "activo", presente: true })),
  argos_alertas: [{ tipo: "sin_pantalla", user_id: "u2", abierta_at: hace(40) }, { tipo: "camara_apagada", user_id: "u8", abierta_at: hace(18) }],
  costos_servicios: [
    { monto_usd: 412, ciclo: "mensual", es_maven: true, activo: true },
    { monto_usd: 1200, ciclo: "anual", es_maven: true, activo: true },
  ],
  salud_incidentes: [],
};

// La última vez en Cowork de quien no vino: ayer (falta de hoy), hace 4 días y hace 15
// (llevan días sin venir). u6 a u8 sin rato hoy.
const ULTIMA_VEZ: Record<string, string> = { u6: a(diaMenos(4), "12:41"), u7: a(diaMenos(1), "17:30"), u8: a(diaMenos(15), "16:08") };

const RPC: Record<string, unknown> = {
  ve_argos: true,
  argos_vigilables: GENTE.map((g) => ({ user_id: g.id })),
  equipo_tiempo_cowork: GENTE.filter((g) => g.horas > 0).map((g) => ({ user_id: g.id, seg_activo: g.horas * 3600, seg_en_sala: g.horas * 3600, dias_con_reloj: 1 })),
  messenger_metricas_del_dia: [{ conversaciones_activas: 14, mensajes_hoy: 386, respuesta_promedio_s: 95 }],
  cowork_tiempo_diario: DIARIO,
  donde_esta_cada_uno: GENTE.map((g, i) => ({
    user_id: g.id, nombre: g.nombre, puesto: "Chatter", equipo: "Chatters", entrada: "09:00:00", salida: "18:00:00",
    en_turno: true, estado: g.estado, estado_desde: hace(10 + i * 23), ultimo_latido: hace(1), pantalla_at: hace(2), pantalla_que: null,
    pantalla_fuera_de_lugar: false, captura_at: hace(2), fuera_hoy_veces: 0, fuera_hoy_min: 0, exento: false,
  })),
  argos_dia_personas: [],
  horario_de_mi_empresa: { tolerancia_min: 5 },
  nas_espacio_resumen: { total: 40e12, usado: 34.1e12, libre: 5.9e12, sin_muestras: false, actualizado: hace(5) },
  salud_sistema: {
    nas: { caido: false, desde: null, pendientes: 3, actualizado: hace(2) },
    cron_tardanzas: { activo: true, ultima_corrida: hace(4), ultimo_status: "succeeded" },
    cron_nas: { activo: true, ultima_corrida: hace(9) },
    tardanzas_hoy: { total: 4, con_correo: 4, ultimo_correo: hace(35) },
    argos_ia: { ultima_captura_juzgada: hace(2), juzgadas_hoy: 1240 },
  },
};

const SESIONES = [
  {
    id: "s1", name: "turno am chatters", description: null, members: 22, created_at: hace(600), host_name: "Daniel Ospina", my_role: null,
    online: 9, hubOnline: 2, incognito: [],
    rooms: [
      { id: "r1", name: "sala 1 · creadoras top", online: 4, adentro: GENTE.slice(0, 4).map((g) => ({ id: g.id, nombre: g.nombre })) },
      { id: "r2", name: "sala 2", online: 3, adentro: GENTE.slice(4, 7).map((g) => ({ id: g.id, nombre: g.nombre })) },
      { id: "r3", name: "sala 3 · nuevas", online: 2, adentro: [GENTE[7], GENTE[0]].map((g) => ({ id: g.id, nombre: g.nombre })) },
      { id: "r4", name: "sala 4", online: 0, adentro: [] },
    ],
  },
  {
    id: "s2", name: "closers", description: null, members: 6, created_at: hace(300), host_name: "Monica Duque", my_role: null,
    online: 0, hubOnline: 0, incognito: [],
    rooms: [{ id: "r5", name: "llamadas", online: 0, adentro: [] }, { id: "r6", name: "seguimiento", online: 0, adentro: [] }],
  },
];

/** Un «query builder» de mentira: encadena lo que le pidan y al final da las filas. */
function constructor(filas: unknown[]) {
  const respuesta = { data: filas, error: null, count: filas.length, status: 200, statusText: "OK" };
  const b: Record<string, unknown> = {};
  const encadenar = () => b;
  for (const m of ["select", "eq", "neq", "gt", "gte", "lt", "lte", "in", "is", "not", "or", "and", "filter", "match", "order", "limit", "range",
    "ilike", "like", "contains", "containedBy", "overlaps", "textSearch", "insert", "update", "upsert", "delete", "returns", "abortSignal", "csv"]) b[m] = encadenar;
  b.single = () => Promise.resolve({ ...respuesta, data: filas[0] ?? null });
  b.maybeSingle = b.single;
  b.then = (ok: (v: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve(respuesta).then(ok, mal);
  return b;
}
const canal = () => {
  const c: Record<string, unknown> = {};
  c.on = () => c; c.subscribe = (cb?: (s: string) => void) => { cb?.("SUBSCRIBED"); return c; }; c.unsubscribe = () => Promise.resolve("ok");
  c.send = () => Promise.resolve("ok"); c.track = () => Promise.resolve("ok"); c.presenceState = () => ({});
  return c;
};

// Solo se instala con ?ver=centro: main.tsx importa todos los bancos y el de Argos
// también cambia el mismo Supabase.
function instalar() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const s = supabase as any;
  s.from = (tabla: string) => {
    if (tabla !== "cowork_tiempo_segmentos") return constructor(TABLAS[tabla] ?? []);
    // «Su último rato» (eq user_id + limit 1) contesta por persona; lo demás, vacío.
    let de: string | null = null, uno = false;
    const b = constructor([]);
    b.eq = (col: string, v: string) => { if (col === "user_id") de = v; return b; };
    b.limit = (n: number) => { uno = n === 1; return b; };
    b.then = (ok: (v: unknown) => unknown, mal?: (e: unknown) => unknown) =>
      Promise.resolve({ data: uno && de && ULTIMA_VEZ[de] ? [{ started_at: ULTIMA_VEZ[de] }] : [], error: null }).then(ok, mal);
    return b;
  };
  s.rpc = (fn: string) => {
    const d = RPC[fn];
    const b = constructor(Array.isArray(d) ? d : d === undefined ? [] : [d]);
    b.then = (ok: (v: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve({ data: d === undefined ? null : d, error: null }).then(ok, mal);
    return b;
  };
  s.channel = canal;
  s.removeChannel = () => Promise.resolve("ok");
  s.getChannels = () => [];
  Object.defineProperty(s, "functions", { get: () => ({ invoke: () => Promise.resolve({ data: { arriba: true }, error: null }) }), configurable: true });
  Object.defineProperty(s, "storage", { get: () => ({ from: () => ({
    createSignedUrl: () => Promise.resolve({ data: { signedUrl: null }, error: null }),
    createSignedUrls: (ps: string[]) => Promise.resolve({ data: ps.map((p) => ({ path: p, signedUrl: null })), error: null }),
    getPublicUrl: () => ({ data: { publicUrl: "" } }),
  }) }), configurable: true });
  s.auth.getSession = () => Promise.resolve({ data: { session: { access_token: "x" } }, error: null });
  s.auth.getUser = () => Promise.resolve({ data: { user: { id: "yo" } }, error: null });
  s.auth.onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });

  // La edge de Cowork (adminListSessions) va por fetch: se contesta aquí, sin red.
  const fetchDeVerdad = window.fetch.bind(window);
  window.fetch = (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    if (url.includes("/functions/v1/")) {
      return Promise.resolve(new Response(JSON.stringify({ sessions: SESIONES }), { status: 200, headers: { "Content-Type": "application/json" } }));
    }
    if (/^https?:\/\/(?!localhost|127\.0\.0\.1)/.test(url)) return Promise.reject(new Error("sin red en el banco"));
    return fetchDeVerdad(entrada, init);
  };
}
if (new URLSearchParams(window.location.search).get("ver") === "centro") instalar();

const YO = { id: "yo", email: "dueno@ejemplo.test", app_metadata: {}, user_metadata: {}, aud: "authenticated", created_at: "2026-01-01" } as unknown as User;
const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

export default function BancoCentro() {
  return (
    <AuthContext.Provider value={{ user: YO, session: null, loading: false, signOut: async () => {} }}>
      <QueryClientProvider client={cliente}>
        <TooltipProvider>
          <MemoryRouter initialEntries={["/dashboard"]}>
            <div className="fondo-glass flex h-dvh flex-col bg-background text-foreground">
              <CentroDeOperaciones />
            </div>
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </AuthContext.Provider>
  );
}
