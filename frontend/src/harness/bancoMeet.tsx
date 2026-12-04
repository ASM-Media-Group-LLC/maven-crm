// Banco de pruebas: la portada de Meet con la estética de Cowork (29/11/2026), sin
// login ni base.
// /harness.html?ver=meet[&estado=vacio|error|cargando][&tema=claro]
// Se dibuja la página de verdad con un Supabase de mentira: cada tabla devuelve
// filas inventadas con la forma real. Nada sale a la red: crear, agendar o copiar
// no llega a ningún servidor (la red de afuera está cortada).
import type { User } from "@supabase/supabase-js";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthContext } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import MeetPage from "@/pages/meet/MeetPage";

const params = new URLSearchParams(window.location.search);
const estado = params.get("estado");
const ahora = Date.now();
const hace = (min: number) => new Date(ahora - min * 60_000).toISOString();

const sala = (id: string, name: string, code: string, min: number, host: boolean, pinned = false, orden: number | null = null,
  extra: { status?: string; duro?: number; agendada?: number; personal?: boolean } = {}) => ({
  pinned, sort_order: orden, joined_at: hace(min),
  meet_rooms: {
    id, code, name, livekit_room_name: `meet_${id}`, created_at: hace(min), created_by: host ? "yo" : "otro",
    status: extra.status ?? "active",
    ended_at: extra.status === "ended" ? hace(min - (extra.duro ?? 30)) : null,
    scheduled_for: extra.agendada != null ? new Date(ahora + extra.agendada * 60_000).toISOString() : null,
    personal: !!extra.personal,
  },
});
// Como Zoom (03/12/2026): una abierta ahora, «Mi sala», dos agendadas y el historial.
const SALAS = [
  sala("r1", "Oficina", "KX7P2M", 12, true, false, 0),
  sala("p1", "Sala de Alvaro", "MSALA7", 60 * 24 * 3, true, false, null, { personal: true }),
  sala("a1", "Revisión semanal con Unlok", "HB4TQ9", 60, true, false, null, { agendada: 60 * 20 }),
  sala("a2", "Entrevista: diseñadora nueva", "PZ3W8D", 60, false, false, null, { agendada: 60 * 50 }),
  sala("h1", "Reunión", "AAA222", 90, true, false, null, { status: "ended", duro: 45 }),
  sala("h2", "Equipo de ventas", "BBB333", 60 * 5, false, false, null, { status: "ended", duro: 70 }),
  sala("h3", "Reunión", "CCC444", 60 * 26, true, false, null, { status: "ended", duro: 20 }),
  sala("h4", "Cliente: presentación de precios", "DDD555", 60 * 28, false, false, null, { status: "ended", duro: 130 }),
  sala("h5", "Reunión", "EEE666", 60 * 24 * 4, true, false, null, { status: "ended", duro: 8 }),
];

const TABLAS: Record<string, unknown[]> = {
  meet_room_members: SALAS,
  user_roles: [{ role: "admin" }],
  role_groups: [{ role_name: "admin", is_admin: true, is_manager_or_above: true, is_supervisor_or_above: true }],
};

function constructor(tabla: string) {
  const filas = TABLAS[tabla] ?? [];
  const falla = tabla === "meet_room_members" && estado === "error";
  const respuesta = falla
    ? { data: null, error: { message: "sin red" }, count: null, status: 500, statusText: "Error" }
    : { data: tabla === "meet_room_members" && estado === "vacio" ? [] : filas, error: null, count: filas.length, status: 200, statusText: "OK" };
  const b: Record<string, unknown> = {};
  const encadenar = () => b;
  for (const m of ["select", "eq", "neq", "gt", "gte", "lt", "lte", "in", "is", "not", "or", "and", "filter", "match", "order", "limit", "range",
    "ilike", "like", "contains", "insert", "update", "upsert", "delete", "returns", "abortSignal"]) b[m] = encadenar;
  b.single = () => Promise.resolve({ ...respuesta, data: Array.isArray(respuesta.data) ? respuesta.data[0] ?? null : null });
  b.maybeSingle = b.single;
  // «cargando»: la lista no llega nunca, para mirar el esqueleto.
  b.then = (ok: (v: unknown) => unknown, mal?: (e: unknown) => unknown) =>
    (tabla === "meet_room_members" && estado === "cargando" ? new Promise(() => {}) : Promise.resolve(respuesta)).then(ok, mal);
  return b;
}

function instalar() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const s = supabase as any;
  s.from = (tabla: string) => constructor(tabla);
  // El permiso por posición: el dueño, sin posición que lo limite (si no, «Nueva
  // reunión» y «Agendar» no aparecen).
  const RPC: Record<string, unknown> = {
    mis_funciones_posicion: { uid: "yo", aplica: true, total: false, bloqueada: false, checks: { "N:meet.crear": true, "N:meet.invitar_externos": true } },
  };
  s.rpc = (fn: string) => {
    const b = constructor("_");
    b.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: RPC[fn] ?? null, error: null }).then(ok);
    return b;
  };
  const canal: Record<string, unknown> = {};
  canal.on = () => canal; canal.subscribe = () => canal; canal.unsubscribe = () => Promise.resolve("ok");
  s.channel = () => canal;
  s.removeChannel = () => Promise.resolve("ok");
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
if (params.get("ver") === "meet") instalar();

const YO = { id: "yo", email: "dueno@ejemplo.test", app_metadata: {}, user_metadata: {}, aud: "authenticated", created_at: "2026-01-01" } as unknown as User;
const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

export default function BancoMeet() {
  return (
    <AuthContext.Provider value={{ user: YO, session: null, loading: false, signOut: async () => {} }}>
      <QueryClientProvider client={cliente}>
        <TooltipProvider>
          <MemoryRouter initialEntries={["/meet"]}>
            <div className="fondo-glass flex h-dvh flex-col bg-background text-foreground">
              <MeetPage />
            </div>
            <Toaster />
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </AuthContext.Provider>
  );
}
