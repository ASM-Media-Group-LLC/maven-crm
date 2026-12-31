// Banco de pruebas: TODO Argos con la estética de Shift (29/11/2026), sin login ni base.
// /harness.html?ver=argos[&t=donde|ahora|llamadas|revision|flexibles|ajustes][&tema=claro]
// Se dibuja la página de verdad (HRMonitorIA) con un Supabase de mentira: cada tabla y
// cada RPC devuelve filas inventadas con la forma real; nada sale a la red y nada se
// escribe (las escrituras responden «ok» y no hacen nada).
import type { User } from "@supabase/supabase-js";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthContext } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import HRMonitorIA from "@/pages/hr/HRMonitorIA";

const ahora = Date.now();
const hace = (min: number) => new Date(ahora - min * 60_000).toISOString();
const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
const diaMenos = (n: number) => { const d = new Date(`${hoy}T12:00:00-05:00`); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };

function pantallazo(fondo: string, barra: string, texto: string): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='640' height='400'>
    <rect width='640' height='400' fill='${fondo}'/><rect width='640' height='30' fill='${barra}'/>
    <rect x='24' y='54' width='170' height='320' rx='10' fill='white' opacity='0.16'/>
    <rect x='214' y='54' width='402' height='210' rx='10' fill='white' opacity='0.26'/>
    <text x='232' y='320' font-family='Arial' font-size='30' fill='white' opacity='0.9'>${texto}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
const cara = (fondo: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='160' height='120'><rect width='160' height='120' fill='${fondo}'/><circle cx='80' cy='52' r='24' fill='white' opacity='0.55'/><rect x='40' y='82' width='80' height='40' rx='20' fill='white' opacity='0.4'/></svg>`)}`;

const GENTE: Array<{ id: string; nombre: string; equipo: string; puesto: string; estado: string; app: string; fuera?: boolean; seed: string }> = [
  { id: "u1", nombre: "Isabel Tuiran", equipo: "Chatters", puesto: "Chatter", estado: "activo", app: "Maven CRM · Respondiendo mensajes de sus creadoras", seed: "85726405-3037-456a-9af2-c167f707237a:qsv2tq" },
  { id: "u2", nombre: "Breyner Garzon", equipo: "Chatters", puesto: "Chatter", estado: "sin_pantalla", app: "Infloww · Redactando un mensaje masivo", seed: "4dbb13f9-8831-4247-b054-ce738a808486:x1wtbh" },
  { id: "u3", nombre: "Alexandra Giraldo", equipo: "Chatters", puesto: "Chatter", estado: "activo", app: "Instagram Reels · Mirando videos que no son de su trabajo", fuera: true, seed: "1b192984-d94d-4d93-8dc1-f185e2c51b12:cmfwbo" },
  { id: "u4", nombre: "Daniel Ospina", equipo: "Supervisores", puesto: "Chatter Supervisor", estado: "pausa", app: "Maven CRM · Revisando el turno", seed: "4d502376-eb16-42f6-bda2-4b92582a26e6:8akzua" },
  { id: "u5", nombre: "Fabiana Durán", equipo: "RR. HH.", puesto: "Manager", estado: "fuera_de_cowork", app: "", seed: "dd959846-929b-4b10-a8ba-42c821996e8a:41y34u" },
  { id: "u6", nombre: "Valentina Restrepo Arango", equipo: "Chatters", puesto: "Chatter", estado: "no_ha_entrado", app: "", seed: "" },
  { id: "u7", nombre: "Monica Duque", equipo: "Supervisores", puesto: "Manager", estado: "fuera_de_turno", app: "", seed: "" },
  { id: "u8", nombre: "Thianny Mosquera", equipo: "Chatters", puesto: "Chatter", estado: "sin_camara", app: "Maven CRM · Leyendo el chat de una creadora", seed: "" },
];
const COLORES = ["#1e3a8a", "#14532d", "#7f1d1d", "#334155", "#3b0764", "#0c4a6e", "#422006", "#134e4a"];
const FOTOS: Record<string, string> = {};
GENTE.forEach((g, i) => { FOTOS[`p/${g.id}.jpg`] = pantallazo(COLORES[i], "#0f172a", g.app.split(" · ")[0] || "Escritorio"); FOTOS[`c/${g.id}.jpg`] = cara(COLORES[(i + 3) % 8]); });

const enVivo = GENTE.filter((g) => !["fuera_de_cowork", "no_ha_entrado", "fuera_de_turno"].includes(g.estado));
const TABLAS: Record<string, unknown[]> = {
  user_roles: [{ role: "admin", user_id: "yo" }],
  role_groups: [{ role_name: "admin", is_supervisor_or_above: true }],
  tenant_owners: [{ user_id: "yo" }],
  monitor_config: [{ activo: true, intervalo_ia_seg: 120, avisar_supervisor: true, vigilancia_app: false, avisar_captura: true }],
  profiles: GENTE.map((g) => ({ id: g.id, full_name: g.nombre, avatar_url: null, avatar_seed: g.seed || null, deleted_at: null })),
  cowork_tiempo_segmentos: enVivo.map((g) => ({
    user_id: g.id, estado: "activo", started_at: hace(120), last_seen_at: hace(0), ended_at: null,
  })),
  cowork_breaks: [
    { user_id: "u1", kind: "bano", started_at: hace(18), ended_at: hace(12), auto_closed: false },
    { user_id: "u1", kind: "almuerzo", started_at: hace(65), ended_at: hace(37), auto_closed: false },
  ],
  turno_pausas: [
    { user_id: "u1", kind: "bano", inicio: hace(90), fin: hace(87) },
    { user_id: "u2", kind: "almuerzo", inicio: hace(12), fin: null },
  ],
  monitor_capturas: enVivo.flatMap((g, i) => [
    { user_id: g.id, tipo: "pantalla", path: `p/${g.id}.jpg`, nas_path: null, en_nas: false, fuera_de_lugar: !!g.fuera, veredicto: g.app || null, created_at: hace(1 + i) },
    { user_id: g.id, tipo: "camara", path: `c/${g.id}.jpg`, nas_path: null, en_nas: false, fuera_de_lugar: null, veredicto: null, created_at: hace(1 + i) },
  ]),
  argos_alertas: [
    { tipo: "sin_pantalla", user_id: "u2", abierta_at: hace(40) }, { tipo: "sin_pantalla", user_id: "u8", abierta_at: hace(95) },
    { tipo: "fuera_de_lugar", user_id: "u3", abierta_at: hace(12) },
  ],
  argos_contexto: [{ descripcion: "Agencia de creadoras de contenido: los chatters responden mensajes en Infloww y Maven.", es_trabajo: "Maven, Infloww, OnlyFans, Telegram", fuera_de_lugar: "YouTube, Instagram Reels, TikTok, juegos" }],
};

const RPC: Record<string, unknown> = {
  // El dueño: su posición lo deja todo (total), así se ven las 7 pestañas y los botones.
  mis_funciones_posicion: { uid: "yo", aplica: true, total: true, bloqueada: false, checks: {} },
  mis_funciones_casos: { juzgar: true, obligado: false, corregir: true, reporte: true, jefe: true, dueno: true },
  horarios_del_equipo: [{ user_id: "u1" }],
  donde_esta_cada_uno: GENTE.map((g, i) => ({
    user_id: g.id, nombre: g.nombre, puesto: g.puesto, equipo: g.equipo, entrada: "09:00:00", salida: "18:00:00",
    en_turno: g.estado !== "fuera_de_turno", estado: g.estado, estado_desde: g.estado === "fuera_de_turno" ? null : hace(10 + i * 37),
    ultimo_latido: hace(1), pantalla_at: hace(2), pantalla_que: g.app || null, pantalla_fuera_de_lugar: !!g.fuera, captura_at: hace(2),
    fuera_hoy_veces: i % 3, fuera_hoy_min: (i % 3) * 47, exento: false,
  })),
  argos_estado_hoy: [
    { user_id: "u2", creado: hace(8), clase: "llamado", tipo: "sin_pantalla", volvio: false, escalado: true, llamados: 3, captura_path: "p/u2.jpg" },
    { user_id: "u3", creado: hace(14), clase: "ia", tipo: "distraido", detalle: "Instagram Reels con el chat abierto atrás", captura_path: "p/u3.jpg" },
    { user_id: "u3", creado: hace(26), clase: "ia", tipo: "distraido", detalle: "Instagram Reels", captura_path: "p/u3.jpg" },
    { user_id: "u8", creado: hace(31), clase: "corte", tipo: "internet", duracion_s: 140, volvio: true },
    { user_id: "u5", creado: hace(52), clase: "fuera", tipo: "salio", duracion_s: 3 * 3600 + 20 * 60, volvio: false },
    { user_id: "u1", creado: hace(75), clase: "llamado", tipo: "camara_apagada", volvio: true, duracion_s: 160, llamados: 1, captura_path: "c/u1.jpg" },
    { user_id: "u4", creado: hace(130), clase: "corte", tipo: "caida", duracion_s: 2 * 3600 + 49 * 60, volvio: true },
  ],
  argos_llamadas_hoy: GENTE.slice(0, 5).map((g, i) => ({
    user_id: g.id, nombre: g.nombre, equipo: g.equipo, cortes: [21, 9, 4, 2, 1][i], graves: [2, 1, 0, 0, 0][i], ultimo_corte: hace(5 + i * 20),
    horas: Array.from({ length: 24 }, (_, h) => (h >= 8 && h <= 16 ? (h * (i + 3)) % 4 : 0)),
    causa: ["internet_subida", "computador", "pestana_dormida", "sin_causa_clara", "sin_datos"][i], causa_texto: null, causa_estimada: null, consejo: null,
    subida_estimada_kbps: null, rtt_ms: [320, 90, 60, null, null][i], perdida_pct: [6, 1, 0, null, null][i], nav: "Chrome · macOS", nucleos: 4,
    prueba_subida_mbps: [0.6, 4, 12, null, null][i], prueba_bajada_mbps: [8, 30, 80, null, null][i], prueba_ms: 900, prueba_subida_tope: false,
    prueba_at: hace(120), nc: ["fallo", "activa", "fuerte", null, "apagada"][i], nc_at: hace(120),
  })),
  argos_llamadas_cortes_hoy: [
    { user_id: "u1", creado: hace(5), tipo: "internet", duracion_s: 12, volvio: true },
    { user_id: "u1", creado: hace(48), tipo: "caida", duracion_s: 190, volvio: true },
    { user_id: "u1", creado: hace(90), tipo: "no_volvio", duracion_s: null, volvio: false },
    { user_id: "u2", creado: hace(25), tipo: "recarga", duracion_s: 30, volvio: true },
  ],
  llamadas_calidad_por_dia: Array.from({ length: 14 }, (_, i) => ({
    dia: diaMenos(13 - i), minutos: 2400 + i * 60, personas: 20, cortes: 30 - i, horas_llamada: 40 + i,
    minutos_con_audio: 1800, pct_con_problema: 18 - i * 0.7, pct_mala_conexion: 9 - i * 0.3, cortes_por_100h: 40 - i * 1.5,
    pct_congelado: 3 + (i % 3), pct_cam_limitada: 5, pct_audio_malo: i > 9 ? 2.1 : null, rtt_mediana_ms: 140 - i * 2,
  })),
  llamadas_calidad_por_persona: GENTE.slice(0, 5).map((g, i) => ({
    user_id: g.id, nombre: g.nombre, equipo: g.equipo, minutos: [400, 260, 95, 45, 610][i], cortes: [9, 4, 2, 1, 0][i], minutos_con_audio: 200,
    causa_audio: i === 0 ? "mic_mudo" : null, pct_con_problema: [35, 14, 6, 3, 1][i], pct_mala_conexion: [20, 8, 3, 1, 0][i],
    cortes_por_100h: [130, 60, 30, 12, 0][i], pct_congelado: [6, 2, 1, 0, 0][i], pct_cam_limitada: [9, 3, 1, 0, 0][i],
    pct_audio_malo: [22, null, 2, null, 0][i], rtt_mediana_ms: [320, 140, 90, 70, 60][i],
  })),
  argos_casos_dias: [
    { dia: diaMenos(1), total: 6, pendientes: 4 }, { dia: diaMenos(2), total: 5, pendientes: 0 }, { dia: diaMenos(3), total: 3, pendientes: 1 },
    { dia: diaMenos(4), total: 7, pendientes: 0 },
  ],
  argos_casos_del_dia: [
    { id: "c1", user_id: "u3", nombre: "Alexandra Giraldo", puesto: "Chatter", equipo: "Chatters", dia: diaMenos(1), gravedad: 3, foto_path: "p/u3.jpg",
      avatar_url: null, en_curso: false, puede_juzgar: true, puede_corregir: false, historial: [], juzgado_por: null, juzgado_at: null, frase: null, veredicto: null,
      resumen: { alertas: { celular: { n: 2, min: 14 }, distraido: { n: 3, min: 9 } }, reportes_n: 1, llamados_n: 4, videos_n: 2,
        actividad: { ajenas_min: 142, sin_tocar_min: 31, top_ajenas: [{ nombre: "YouTube", min: 130 }, { nombre: "WhatsApp", min: 12 }] }, fotos: ["p/u3.jpg", "p/u1.jpg"] } },
    { id: "c2", user_id: "u2", nombre: "Breyner Garzon", puesto: "Chatter", equipo: "Chatters", dia: diaMenos(1), gravedad: 2, foto_path: "p/u2.jpg",
      avatar_url: null, en_curso: false, puede_juzgar: false, puede_corregir: true, historial: [], juzgado_por: "Andrea Palacio", juzgado_at: hace(600),
      frase: "Dejó el turno 40 minutos con el escritorio vacío y no avisó.", veredicto: "cometio",
      resumen: { alertas: { sin_senal: { n: 1, min: 40 } }, reportes_n: 0, llamados_n: 2, videos_n: 0, fotos: ["p/u2.jpg"] } },
    { id: "c3", user_id: "u8", nombre: "Thianny Mosquera", puesto: "Chatter", equipo: "Chatters", dia: diaMenos(1), gravedad: 1, foto_path: null,
      avatar_url: null, en_curso: false, puede_juzgar: true, puede_corregir: false, historial: [], juzgado_por: null, juzgado_at: null, frase: null, veredicto: null,
      resumen: { alertas: { distraido: { n: 1, min: 4 } }, reportes_n: 0, llamados_n: 1, videos_n: 0, fotos: [] } },
  ],
  argos_reporte_rrhh: { total: 3, cometio: 1, sin_revisar: 2, justificado: 0, no_cometio: 0, casos: [] },
  horario_revisar_flexibles: [
    { user_id: "u1", nombre: "Isabel Tuiran", avatar_url: null, tipo_horario: "libre", dia: diaMenos(1), tipo: "max_semana", minutos: 170, estado: "pendiente", entro: hace(1500), salio: hace(1000), horas_min: 530, opcion: null },
    { user_id: "u2", nombre: "Breyner Garzon", avatar_url: null, tipo_horario: "opciones", dia: diaMenos(2), tipo: "fuera_de_horario", minutos: 45, estado: "pendiente", entro: hace(3000), salio: hace(2600), horas_min: 400, opcion: "PM" },
    { user_id: "u8", nombre: "Thianny Mosquera", avatar_url: null, tipo_horario: "opciones", dia: diaMenos(3), tipo: "olvido", minutos: 0, estado: "pendiente", entro: hace(4500), salio: null, horas_min: 610, opcion: "AM" },
  ],
  argos_vigilables: GENTE.map((g) => ({ user_id: g.id })),
  // La Posición de cada uno, al lado del nombre en Shift (07/12/2026). u4 tiene dos.
  posiciones_de_la_gente: [
    ...GENTE.map((g) => ({ user_id: g.id, posicion_id: g.puesto, posicion: g.puesto, area_id: null, area: g.equipo })),
    { user_id: "u4", posicion_id: "qa", posicion: "QA", area_id: null, area: "Supervisores" },
  ],
};

/** Un «query builder» de mentira: encadena lo que le pidan y al final da las filas. */
function constructor(filas: unknown[], capturas = false) {
  const respuesta = { data: filas, error: null, count: filas.length, status: 200, statusText: "OK" };
  const b: Record<string, unknown> = {};
  const encadenar = () => b;
  for (const m of ["select", "eq", "neq", "gt", "gte", "lt", "lte", "in", "is", "not", "or", "and", "filter", "match", "order", "limit", "range",
    "ilike", "like", "contains", "containedBy", "overlaps", "textSearch", "insert", "update", "upsert", "delete", "returns", "abortSignal", "csv"]) b[m] = encadenar;
  if (capturas) {
    // Un visor individual nunca debe heredar la foto del primer compañero.
    b.eq = (campo: string, valor: unknown) => {
      respuesta.data = respuesta.data.filter(f => (f as Record<string, unknown>)[campo] === valor);
      respuesta.count = respuesta.data.length;
      return b;
    };
    b.limit = (n: number) => {
      respuesta.data = respuesta.data.slice(0, n);
      return b;
    };
  }
  b.single = () => Promise.resolve({ ...respuesta, data: respuesta.data[0] ?? null });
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const s = supabase as any;
s.from = (tabla: string) => constructor(TABLAS[tabla] ?? [], tabla === "monitor_capturas");
s.rpc = (fn: string) => {
  const d = RPC[fn];
  const b = constructor(Array.isArray(d) ? d : d === undefined ? [] : [d]);
  // Una RPC desconocida responde null (como una función que no devuelve nada).
  b.then = (ok: (v: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve({ data: d === undefined ? null : d, error: null }).then(ok, mal);
  return b;
};
s.channel = canal;
s.removeChannel = () => Promise.resolve("ok");
s.getChannels = () => [];
const getter = (k: string, v: unknown) => Object.defineProperty(s, k, { get: () => v, configurable: true });
getter("functions", { invoke: () => Promise.resolve({ data: null, error: null }) });
getter("storage", { from: () => ({
  createSignedUrl: (p: string) => Promise.resolve({ data: { signedUrl: FOTOS[p] ?? null }, error: null }),
  createSignedUrls: (ps: string[]) => Promise.resolve({ data: ps.map((p) => ({ path: p, signedUrl: FOTOS[p] ?? null })), error: null }),
  getPublicUrl: (p: string) => ({ data: { publicUrl: FOTOS[p] ?? "" } }),
}) });
s.auth.getSession = () => Promise.resolve({ data: { session: null }, error: null });
s.auth.getUser = () => Promise.resolve({ data: { user: { id: "yo" } }, error: null });
s.auth.onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });

const YO = { id: "yo", email: "dueno@ejemplo.test", app_metadata: {}, user_metadata: {}, aud: "authenticated", created_at: "2026-01-01" } as unknown as User;

const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
(window as unknown as { __qc: QueryClient }).__qc = cliente;

export default function BancoArgos({ pestana }: { pestana: string | null }) {
  return (
    <AuthContext.Provider value={{ user: YO, session: null, loading: false, signOut: async () => {} }}>
      <QueryClientProvider client={cliente}>
        <TooltipProvider>
          <MemoryRouter initialEntries={[`/hr/monitor-ia?t=${pestana ?? "turno"}`]}>
            <div className="min-h-screen bg-background text-foreground">
              <HRMonitorIA />
            </div>
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </AuthContext.Provider>
  );
}
