// Banco de pruebas: la campana de avisos con la estética de Cowork (29/11/2026), sin
// login ni base.
// /harness.html?ver=campana[&estado=vacio|solo][&abrir=0][&tema=claro][&idioma=es|en]
// Se dibuja la campana de verdad con un Supabase de mentira: la tabla de avisos y los
// pendientes del equipo devuelven filas inventadas con la forma real. Nada sale a la
// red: marcar como leído o archivar no llega a ningún servidor.
import { useEffect } from "react";
import type { User } from "@supabase/supabase-js";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthContext } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import NotificationBell from "@/components/notifications/NotificationBell";

const params = new URLSearchParams(window.location.search);
const estado = params.get("estado");
if (params.get("idioma")) { try { localStorage.setItem("app-language", params.get("idioma")!); } catch { /* sin storage */ } }
const ahora = Date.now();
const hace = (min: number) => new Date(ahora - min * 60_000).toISOString();

const aviso = (id: string, o: Record<string, unknown>) => ({
  id, user_id: "yo", is_read: false, status: "new", reference_id: null, reference_type: null, deep_link_url: null,
  required_permission_module: null, required_permission_submodule: null, visibility_scope: null, role_target: null,
  priority: "low", message: null, ...o,
});
const AVISOS = [
  aviso("a1", { type: "argos_alerta", module_origin: "hr", reference_type: "argos_alerta", priority: "high", created_at: hace(6),
    title: "Argos: Julian Rojas · Distraído",
    message: "Lleva 12 minutos con YouTube abierto en la pantalla principal y sin mensajes en el chat del turno de la tarde. Revisa la vista en vivo." }),
  aviso("a2", { type: "argos_caso_cometio", module_origin: "argos", reference_type: "argos_caso", priority: "medium", created_at: hace(48),
    title: "Caso confirmado: Breyner Garzon", message: "RR. HH. revisó el caso de ayer: usó el teléfono 25 min durante el turno." }),
  aviso("a3", { type: "chat_mention", module_origin: "messenger", created_at: hace(60 * 3),
    title: "Daniel Ospina te mencionó", message: "@Alvaro ¿le cambiamos el horario a Isabel desde el lunes? Ella pidió el turno de la mañana." }),
  aviso("a4", { type: "absence_request", module_origin: "hr", created_at: hace(60 * 26),
    title: "Solicitud de vacaciones: Fabiana Durán", message: "Del 15 al 22 de diciembre. Falta tu aprobación." }),
  aviso("a5", { type: "closer_contact_overdue", module_origin: "closers", priority: "medium", created_at: hace(60 * 24 * 3),
    title: "Contacto vencido con una creadora", message: "Hace 3 días que nadie le escribe a @luna.vip." }),
  aviso("a6", { type: "task_assignment", module_origin: "tareas", created_at: hace(60 * 24 * 9),
    title: "Te asignaron una tarea", message: "Subir los contratos firmados de noviembre." }),
];
const PENDIENTES = [
  { clave: "horarios", tipo: "pendiente", n: 3, ruta: "/hr/horarios-equipo" },
  { clave: "comida_sin_hora", tipo: "sugerencia", n: 2, ruta: "/ajustes/empresa" },
];

const TABLAS: Record<string, unknown[]> = {
  notifications: estado === "vacio" ? [] : estado === "solo" ? AVISOS.slice(2, 4) : AVISOS,
};

function constructor(tabla: string) {
  const filas = TABLAS[tabla] ?? [];
  const respuesta = { data: filas, error: null, count: filas.length, status: 200, statusText: "OK" };
  const b: Record<string, unknown> = {};
  const encadenar = () => b;
  for (const m of ["select", "eq", "neq", "gt", "gte", "lt", "lte", "in", "is", "not", "or", "and", "filter", "match", "order", "limit", "range",
    "ilike", "like", "contains", "insert", "update", "upsert", "delete", "returns", "abortSignal"]) b[m] = encadenar;
  b.single = () => Promise.resolve({ ...respuesta, data: filas[0] ?? null });
  b.maybeSingle = b.single;
  b.then = (ok: (v: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve(respuesta).then(ok, mal);
  return b;
}

function instalar() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const s = supabase as any;
  s.from = (tabla: string) => constructor(tabla);
  s.rpc = (fn: string) => {
    const b = constructor("_");
    const data = fn === "pendientes_de_gestion" ? (estado ? [] : PENDIENTES) : null;
    b.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok);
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
if (params.get("ver") === "campana") instalar();

const YO = { id: "yo", email: "dueno@ejemplo.test", app_metadata: {}, user_metadata: {}, aud: "authenticated", created_at: "2026-01-01" } as unknown as User;
const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

/** Abre la campana sola para la captura (salvo &abrir=0). */
function AbrirSola() {
  useEffect(() => {
    if (params.get("abrir") === "0") return;
    const id = window.setTimeout(() => {
      (document.querySelector("[data-banco-campana] button") as HTMLButtonElement | null)?.click();
    }, 400);
    return () => window.clearTimeout(id);
  }, []);
  return null;
}

export default function BancoCampana() {
  const telefono = window.innerWidth < 768;
  return (
    <AuthContext.Provider value={{ user: YO, session: null, loading: false, signOut: async () => {} }}>
      <QueryClientProvider client={cliente}>
        <TooltipProvider>
          <MemoryRouter initialEntries={["/dashboard"]}>
            <div className="fondo-glass flex h-dvh bg-background text-foreground">
              {telefono ? (
                // En el teléfono la campana va arriba a la derecha (barra de arriba).
                <div className="flex h-14 w-full items-start justify-end gap-2 border-b border-border/50 px-3 pt-3">
                  <span data-banco-campana><NotificationBell /></span>
                </div>
              ) : (
                <>
                  {/* Como el pie del menú de la izquierda, donde vive la campana. */}
                  <aside className="flex w-60 shrink-0 flex-col justify-end border-r border-border/60 p-2.5">
                    <div className="flex items-center justify-center gap-1 border-t border-border pt-2.5">
                      <span data-banco-campana><NotificationBell /></span>
                    </div>
                  </aside>
                  <main className="flex-1 p-8">
                    <div className="tarjeta-ficha h-40 max-w-xl p-5" />
                  </main>
                </>
              )}
            </div>
            <AbrirSola />
            <Toaster />
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </AuthContext.Provider>
  );
}
