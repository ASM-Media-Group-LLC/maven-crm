import { expect, it, vi, afterEach } from "vitest";

const { hablar, play } = vi.hoisted(() => ({ hablar: vi.fn(), play: vi.fn() }));
vi.mock("@/lib/voz", () => ({ hablar }));
vi.mock("@/lib/clipsVoz", () => ({ CLIPS_VOZ: { "fin de pausa": "/aviso.mp3" } }));
vi.mock("@/integrations/supabase/client", () => ({
  SUPABASE_URL: "https://example.invalid", SUPABASE_PUBLISHABLE_KEY: "test",
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "test" } } }) } },
}));
import { anunciar } from "@/lib/anunciarVoz";
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("dos errores del mismo audio no interrumpen el respaldo", async () => {
  hablar.mockReturnValue(true);
  vi.stubGlobal("fetch", async () => Response.json({ url: "/audio" }));
  vi.stubGlobal("Audio", class {
    onerror?: () => void;
    async play() { this.onerror?.(); throw Error("fallo"); }
  });
  await anunciar("Revisa la luz");
  expect(hablar).toHaveBeenCalledTimes(1);
});

it("si faltan el servicio y la voz del dispositivo, usa el clip de la pausa", async () => {
  hablar.mockReturnValue(false);
  const fetchVoz = vi.fn(async () => new Response("", { status: 404 }));
  vi.stubGlobal("fetch", fetchVoz);
  vi.stubGlobal("Audio", class {
    constructor(public url: string) {}
    async play() { play(this.url); }
  });
  await anunciar("fin de pausa");
  await vi.waitFor(() => expect(play).toHaveBeenCalledWith("/aviso.mp3"));
  await anunciar("otra frase");
  expect(fetchVoz).toHaveBeenCalledTimes(1);
  expect(hablar).toHaveBeenCalledTimes(2);
});
