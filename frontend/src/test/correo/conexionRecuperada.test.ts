import { afterEach, describe, expect, it, vi } from "vitest";
import { activo, buzon } from "@/lib/correo/pilotoMaven";
import { buzonGuardado } from "@/hooks/useMailbox";

const { destino, invocar } = vi.hoisted(() => ({
  destino: { url: "https://clfiofmiayxkekzagryc.supabase.co" },
  invocar: vi.fn(),
}));
vi.mock("@/lib/conexionSupabase", () => ({
  get SUPABASE_URL() { return destino.url; },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: invocar } },
}));

describe("Correo en la versión recuperada", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    localStorage.removeItem("maven:buzon:uno");
  });

  it.each([undefined, "false"])("mantiene el buzón con la opción %s", async (opcion) => {
    destino.url = "https://clfiofmiayxkekzagryc.supabase.co/";
    vi.stubEnv("VITE_MAVEN_MAIL", opcion);
    localStorage.setItem("maven:buzon:uno", JSON.stringify({ email_address: "previa@example.org", is_active: true }));
    expect(activo()).toBe(true);
    expect(buzonGuardado("uno")).toBeUndefined();
    invocar.mockResolvedValueOnce({ data: { domain: "maven-ai.me", actor: "uno", box: { id: "b", user_id: "uno", local_part: "uno" } } });
    expect((await buzon("uno"))?.email_address).toBe("uno@maven-ai.me");
    expect(invocar).toHaveBeenCalledWith("maven-mail", { body: { action: "propio" } });
  });

  it("no activa otro proyecto por coincidencia parcial", () => {
    destino.url = "https://clfiofmiayxkekzagryc.supabase.co.otro.invalid";
    vi.stubEnv("VITE_MAVEN_MAIL", undefined);
    expect(activo()).toBe(false);
  });
});
