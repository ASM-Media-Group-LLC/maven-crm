// /harness.html?ver=voz[&permiso=0] → el botón «Silenciar voz» de Argos (07/12/2026).
// Muestra la barra de Cowork con «Silencio total» y «Silenciar voz», y en vivo si la
// voz automática hablaría o está callada (por llamada o por el botón).
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { BotonSilencioTotal } from "@/components/cowork/SilencioTotal";
import { BotonSilenciarVoz } from "@/components/cowork/SilenciarVoz";
import { latirEnLlamada, salirDeLlamada } from "@/lib/llamadaEnMaven";
import { enLlamadaParaLaVoz, useVozSilenciadaHasta, vozDeArgosCallada } from "@/lib/silencioDeVoz";

const params = new URLSearchParams(window.location.search);

function instalar() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const s = supabase as any;
  const vacio = () => {
    const b: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in", "is", "order", "limit", "maybeSingle", "single"]) b[m] = () => b;
    b.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
    return b;
  };
  s.from = () => vacio();
  const checks = params.get("permiso") === "0" ? {} : { "N:argos.silenciar_voz": true };
  s.rpc = (fn: string) => {
    const b = vacio();
    b.then = (ok: (v: unknown) => unknown) => Promise.resolve({
      data: fn === "mis_funciones_posicion" ? { uid: "yo", aplica: true, total: false, bloqueada: false, checks } : null, error: null,
    }).then(ok);
    return b;
  };
  s.auth.getSession = () => Promise.resolve({ data: { session: null }, error: null });
}
if (params.get("ver") === "voz") instalar();

const YO = { id: "yo", email: "sup@ejemplo.test", app_metadata: {}, user_metadata: {}, aud: "authenticated", created_at: "2026-01-01" } as unknown as User;
const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

function Estado() {
  const hasta = useVozSilenciadaHasta();
  const [enLlamada, setEnLlamada] = useState(false);
  const [, tic] = useState(0);
  useEffect(() => {
    if (!enLlamada) { salirDeLlamada(); return; }
    latirEnLlamada();
    const id = window.setInterval(() => latirEnLlamada(), 5_000);
    return () => { window.clearInterval(id); salirDeLlamada(); };
  }, [enLlamada]);
  useEffect(() => { const id = window.setInterval(() => tic((n) => n + 1), 1_000); return () => window.clearInterval(id); }, []);
  const callada = vozDeArgosCallada();
  return (
    <div className="mt-6 space-y-3 text-sm">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={enLlamada} onChange={(e) => setEnLlamada(e.target.checked)} />
        Simular: estoy en una llamada de Maven
      </label>
      <p data-estado-voz={callada ? "callada" : "habla"}>
        Voz automática de Argos ahora: <b>{callada ? "callada" : "habla"}</b>
        {callada && (enLlamadaParaLaVoz() ? " (en llamada)" : hasta ? " (botón)" : "")}
      </p>
    </div>
  );
}

export default function BancoVoz() {
  return (
    <AuthContext.Provider value={{ user: YO, session: null, loading: false, signOut: async () => {} }}>
      <QueryClientProvider client={cliente}>
        <MemoryRouter initialEntries={["/cowork"]}>
          <div className="min-h-dvh bg-background p-6 text-foreground">
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <span className="mr-auto text-sm font-semibold">Cowork · Mi sala</span>
              <BotonSilencioTotal />
              <BotonSilenciarVoz />
            </div>
            <Estado />
          </div>
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>
  );
}
