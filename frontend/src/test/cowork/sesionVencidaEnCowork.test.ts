import { describe, expect, it } from "vitest";
import { estadoTrasRechazo, salirDeEsteEquipo } from "@/lib/estadoSesionCowork";
import { createClient } from "@supabase/supabase-js";

// 19/11/2026: Cowork llamaba a su función con `fetch` a mano y se saltaba la
// renovación de la sesión. Con el token vencido: «Unauthorized» en el Hub, el
// latido no llegaba y Argos daba por fuera a gente que estaba adentro.

const fuentes = import.meta.glob(["../../hooks/useCoworkSession.ts", "../../integrations/supabase/client.ts", "../../hooks/useAuth.tsx", "../../pages/ResetPassword.tsx"], {
  query: "?raw", import: "default", eager: true,
}) as Record<string, string>;
const cowork = Object.entries(fuentes).find(([k]) => k.endsWith("useCoworkSession.ts"))?.[1] ?? "";
const cliente = Object.entries(fuentes).find(([k]) => k.endsWith("client.ts"))?.[1] ?? "";

describe("Cowork con la sesión vencida", () => {
  it("la llamada a la función pasa por la renovación de la sesión", () => {
    expect(cliente).toContain("export const fetchConSesion: typeof fetch = conSesionRenovada(");
    expect(cowork).toMatch(/async function invokeCowork[\s\S]*await fetchConSesion\(/);
    expect(cowork).not.toMatch(/async function invokeCowork[^}]*\bawait fetch\(/);
  });

  it("solo pide volver a entrar con la sesión ausente y nunca cierra desde el aviso", () => {
    expect(cowork).toContain("if (res.status === 401) void avisarSesionVencida(session.access_token)");
    expect(cowork).not.toContain("auth.signOut(");
    expect(cowork).toContain("if (!session?.access_token)");
    expect(estadoTrasRechazo("a", {data:{session:null}, error:null})).toBe("sin-sesion");
    expect(estadoTrasRechazo("a", {data:{session:null}, error:{code:"refresh_token_not_found"}})).toBe("sin-sesion");
    expect(estadoTrasRechazo("a", {data:{session:null}, error:{code:"over_request_rate_limit"}})).toBe("sin-confirmar");
    expect(estadoTrasRechazo("a", {data:{session:{access_token:"a"}}, error:null})).toBe("sin-confirmar");
    expect(estadoTrasRechazo("a", {data:{session:{access_token:"b"}}, error:null})).toBe("cambio-de-sesion");
  });

  it("el menú sale de este equipo y la recuperación de contraseña conserva el alcance global", () => {
    expect(fuentes["../../hooks/useAuth.tsx"]).toContain("salirDeEsteEquipo(supabase.auth)");
    expect(fuentes["../../pages/ResetPassword.tsx"]).toContain('signOut({ scope: "global" })');
  });

  it("el cliente real pide logout local, la segunda sesión puede renovar", async () => {
    // Dos clientes aislados y un servidor simulado. No toca ninguna cuenta real.
    const activas = new Set(["movil", "escritorio"]);
    const solicitudes: string[] = [];
    const clientePara = (equipo: string) => createClient("https://prueba.invalid", "clave-de-prueba", {
      auth: { autoRefreshToken:false, persistSession:false, detectSessionInUrl:false, storageKey:equipo },
      global: { fetch: async (url) => {
        const ruta = new URL(String(url));
        if (ruta.pathname.endsWith("/logout")) {
          solicitudes.push(ruta.search);
          if (ruta.searchParams.get("scope") === "local") activas.delete(equipo);
          else activas.clear();
          return new Response(null, { status:204 });
        }
        if (!ruta.pathname.endsWith("/token") || !activas.has(equipo)) return new Response("{}", { status:400 });
        return new Response(JSON.stringify({ access_token:equipo, refresh_token:"prueba", token_type:"bearer",
          expires_in:3600, user:{id:"una-persona"} }), { headers:{"Content-Type":"application/json"} });
      } },
    });
    const movil = clientePara("movil");
    const escritorio = clientePara("escritorio");
    for (const {auth} of [movil, escritorio]) {
      const {error} = await auth.signInWithPassword({email:"ficticia@example.invalid",password:"solo-prueba"});
      expect(error).toBeNull();
    }
    expect((await salirDeEsteEquipo(movil.auth)).error).toBeNull();
    expect(solicitudes).toEqual(["?scope=local"]);
    expect((await movil.auth.getSession()).data.session).toBeNull();
    expect((await escritorio.auth.refreshSession()).data.session?.user.id).toBe("una-persona");
  });
});
