// Banco de pruebas: la Oficina con la estética de Cowork y Shift (29/11/2026), sin
// login ni base.
// /harness.html?ver=oficina[&p=docs|hojas|presentaciones|calendario|drive|links|costos|nas][&tema=claro]
// Se dibujan las páginas de verdad con un Supabase de mentira (como el banco del
// inicio): cada tabla y cada RPC devuelve filas inventadas con la forma real. Nada
// sale a la red y nada se escribe.
import type { User } from "@supabase/supabase-js";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthContext } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import OficinaPage from "@/pages/oficina/OficinaPage";
import CalendarioPage from "@/pages/calendario/CalendarioPage";
import DrivePage from "@/pages/oficina/DrivePage";
import LinksDeSubidaPage from "@/pages/oficina/LinksDeSubidaPage";
import CostosPage from "@/pages/oficina/CostosPage";
import EspacioNasPage from "@/pages/oficina/EspacioNasPage";
import { RESUMEN_REAL } from "./bancoNas";

const params = new URLSearchParams(window.location.search);
const pagina = params.get("p") ?? "docs";
const ahora = Date.now();
const hace = (min: number) => new Date(ahora - min * 60_000).toISOString();

const doc = (id: string, title: string, extension: string, visibility: string, min: number, owner = "yo") => ({
  id, title, folder: null, visibility, owner_id: owner, created_at: hace(min + 500), updated_at: hace(min), updated_by: owner,
  deleted_at: null, extension, version: 3, size_bytes: 24_000,
});
const DOCS = [
  doc("d1", "Guion de bienvenida para creadoras nuevas — versión noviembre con las respuestas de Grace y los cambios de precio del paquete premium", "docx", "equipo", 12),
  doc("d2", "Reglas del turno AM", "docx", "equipo", 95),
  doc("d3", "Notas de la reunión con Unlok", "docx", "privado", 60 * 26),
  doc("d4", "Contrato de prueba", "docx", "privado", 60 * 24 * 6, "u2"),
  doc("h1", "Pagos de chatters · noviembre", "xlsx", "equipo", 30),
  doc("h2", "Inventario de cámaras y micrófonos", "xlsx", "privado", 60 * 50),
  doc("p1", "Presentación para agencias nuevas", "pptx", "equipo", 300),
];
const EXT: Record<string, string> = { docs: "docx", hojas: "xlsx", presentaciones: "pptx" };

const dia = (d: number, h: number, m = 0) => { const x = new Date(); x.setDate(d); x.setHours(h, m, 0, 0); return x.toISOString(); };
const ev = (id: string, title: string, d: number, h: number, extra: Record<string, unknown> = {}) => ({
  id, owner_id: "yo", title, starts_at: dia(d, h), ends_at: dia(d, h + 1), all_day: false, location: null, description: null, url: null,
  visibility: "equipo", source: "maven", external_uid: null, organiza_nombre: null, organiza_email: null, estado: "confirmado", ...extra,
});
const EVENTOS = [
  ev("e1", "Reunión semanal de supervisores con todo el equipo de chatters", 3, 9, { url: "https://meet.ejemplo.test" }),
  ev("e2", "Shooting Medellín", 8, 14, { visibility: "privado" }),
  ev("e3", "Revisión de pagos", 12, 10),
  ev("e4", "Entrevista closer", 12, 15),
  ev("e5", "Llamada con Unlok", 12, 17),
  ev("e6", "Capacitación nuevas", 12, 18),
  ev("e7", "Cierre de mes", 28, 16, { estado: "cancelado" }),
  ev("e8", "Onboarding de creadoras", new Date().getDate(), 11),
];

const item = (id: string, nombre: string, tipo: "carpeta" | "archivo", mime: string | null, size: number | null, min: number) => ({
  id, owner_id: "yo", parent_id: null, tipo, nombre, mime, size, estado: "listo", created_at: hace(min + 100), updated_at: hace(min),
  last_opened_at: hace(min), trashed_at: null, unidad_id: null,
});
const DRIVE = [
  item("f1", "CONTENIDO MASSIVE", "carpeta", null, null, 30),
  item("f2", "Contabilidad 2026", "carpeta", null, null, 600),
  item("f3", "Shooting Medellín octubre — selección final para redes y para el feed de la semana", "carpeta", null, null, 60 * 30),
  item("a1", "Contrato agencia.pdf", "archivo", "application/pdf", 1_240_000, 45),
  item("a2", "video-bienvenida.mp4", "archivo", "video/mp4", 382_000_000, 200),
  item("a3", "foto-portada.jpg", "archivo", "image/jpeg", 4_100_000, 60 * 5),
  item("a4", "Pagos noviembre.xlsx", "archivo", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", 88_000, 60 * 49),
];

const TABLAS: Record<string, unknown[]> = {
  user_roles: [{ role: "admin", user_id: "yo" }],
  role_groups: [{ role_name: "admin", is_supervisor_or_above: true }],
  tenant_owners: [{ user_id: "yo" }],
  profiles: [{ id: "yo", nivel: "dueno", full_name: "Dueño", avatar_url: null, avatar_seed: null, deleted_at: null }],
  documents: DOCS.filter((d) => d.extension === (EXT[pagina] ?? "docx")),
  calendar_events: EVENTOS,
  drive_items: DRIVE,
  drive_unidades: [],
  drive_shares: [],
};
const RPC: Record<string, unknown> = {
  drive_uso: [{ usado: 41_300_000_000, cupo: 50_000_000_000 }],
  drive_uso_agencia: [{ usado: 2_100_000_000_000, cupo: null, personas: 31 }],
  drive_tamanos: [],
  drive_links_de_subida: [
    { token: "7e9eb842", carpeta_id: "c1", carpeta: "VEROODLE", padre: "CONTENIDO MASSIVE", creado_por: "Katherin Ferrer", creado_at: hace(9000), archivos: 6, bytes: 318217533, ultimo: hace(60 * 30) },
    { token: "02e8db54", carpeta_id: "c2", carpeta: "SCRIPT", padre: "YOISNIA", creado_por: "Maria Villegas", creado_at: hace(9000), archivos: 124, bytes: 3146021119, ultimo: hace(60 * 70) },
    { token: "aa11bb22", carpeta_id: "c3", carpeta: "BERENAA", padre: "CONTENIDO PLUS", creado_por: "Maria Villegas", creado_at: hace(9000), archivos: 0, bytes: 0, ultimo: null },
  ],
  drive_links_de_creadoras: [
    { creator_id: "k1", nombre: "Javi Belén", artistico: "javibelen", telefono: "+57 300 111 2235", carpeta_id: "f-j", carpeta: "JAVIBELEN", raiz_id: "r1", raiz: "CONTENIDO PLUS", token: "tokj", archivos: 42, bytes: 6_800_000_000, ultimo: hace(600), usado_at: hace(600) },
    { creator_id: "k2", nombre: "Heidy García", artistico: "Heidygarcia1111", telefono: null, carpeta_id: "f-h", carpeta: "HEIDYGARCIA1111", raiz_id: "r1", raiz: "CONTENIDO PLUS", token: "tokh", archivos: 0, bytes: 0, ultimo: null, usado_at: null },
    { creator_id: "k3", nombre: "Oriana", artistico: "orianafitness_", telefono: null, carpeta_id: null, carpeta: null, raiz_id: null, raiz: null, token: null, archivos: 0, bytes: 0, ultimo: null, usado_at: null },
  ],
  nas_espacio_resumen: RESUMEN_REAL,
};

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

function instalar() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const s = supabase as any;
  s.from = (tabla: string) => constructor(TABLAS[tabla] ?? []);
  s.rpc = (fn: string) => {
    const d = RPC[fn];
    const b = constructor(Array.isArray(d) ? d : d === undefined ? [] : [d]);
    b.then = (ok: (v: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve({ data: d === undefined ? null : d, error: null }).then(ok, mal);
    return b;
  };
  s.channel = canal;
  s.removeChannel = () => Promise.resolve("ok");
  s.getChannels = () => [];
  Object.defineProperty(s, "functions", { get: () => ({ invoke: () => Promise.resolve({ data: {}, error: null }) }), configurable: true });
  Object.defineProperty(s, "storage", { get: () => ({ from: () => ({
    createSignedUrl: () => Promise.resolve({ data: { signedUrl: null }, error: null }),
    createSignedUrls: (ps: string[]) => Promise.resolve({ data: ps.map((p) => ({ path: p, signedUrl: null })), error: null }),
    getPublicUrl: () => ({ data: { publicUrl: "" } }),
  }) }), configurable: true });
  s.auth.getSession = () => Promise.resolve({ data: { session: { access_token: "x" } }, error: null });
  s.auth.getUser = () => Promise.resolve({ data: { user: { id: "yo" } }, error: null });
  s.auth.onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });
  const fetchDeVerdad = window.fetch.bind(window);
  window.fetch = (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    if (/^https?:\/\/(?!localhost|127\.0\.0\.1)/.test(url)) return Promise.reject(new Error("sin red en el banco"));
    return fetchDeVerdad(entrada, init);
  };
}
if (params.get("ver") === "oficina") instalar();

const YO = { id: "yo", email: "dueno@ejemplo.test", app_metadata: {}, user_metadata: {}, aud: "authenticated", created_at: "2026-01-01" } as unknown as User;
const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

const RUTA: Record<string, string> = {
  docs: "/oficina", hojas: "/oficina/hojas", presentaciones: "/oficina/presentaciones", calendario: "/oficina/calendario",
  drive: "/oficina/drive", links: "/oficina/links-de-subida", costos: "/oficina/costos", nas: "/oficina/espacio-nas",
};

function Pantalla() {
  if (pagina === "calendario") return <CalendarioPage />;
  if (pagina === "drive") return <DrivePage />;
  if (pagina === "links") return <LinksDeSubidaPage />;
  if (pagina === "costos") return <CostosPage />;
  if (pagina === "nas") return <EspacioNasPage />;
  return <OficinaPage formato={(EXT[pagina] ?? "docx") as "docx" | "xlsx" | "pptx"} />;
}

export default function BancoOficina() {
  return (
    <AuthContext.Provider value={{ user: YO, session: null, loading: false, signOut: async () => {} }}>
      <QueryClientProvider client={cliente}>
        <TooltipProvider>
          <MemoryRouter initialEntries={[RUTA[pagina] ?? "/oficina"]}>
            <div className="fondo-glass flex h-dvh flex-col bg-background text-foreground">
              <Pantalla />
            </div>
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </AuthContext.Provider>
  );
}
