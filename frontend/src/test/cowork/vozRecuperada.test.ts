import { expect, it, vi, afterEach } from "vitest";

const { hablar, play } = vi.hoisted(() => ({ hablar: vi.fn(), play: vi.fn() }));
vi.mock("@/lib/voz", () => ({ hablar }));
vi.mock("@/lib/clipsVoz", () => ({ CLIPS_VOZ: { "fin de pausa": "/aviso.mp3", "Comparte tu pantalla, por favor.": "/pantalla.mp3" } }));
vi.mock("@/integrations/supabase/client", () => ({
  SUPABASE_URL: "https://example.invalid", SUPABASE_PUBLISHABLE_KEY: "test",
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "test" } } }) } },
}));
import { anunciar, vozLocal } from "@/lib/anunciarVoz";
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

it("si la síntesis no arranca, suena una sola grabación local sin contactar al servidor", async () => {
  const red = vi.fn();
  vi.stubGlobal("fetch", red);
  vi.stubGlobal("Audio", class {
    constructor(public url: string) {}
    async play() { play(this.url); }
  });
  hablar.mockImplementationOnce((_, opciones) => {
    opciones.onFin("nunca-arranco");
    opciones.onFin("error");
    return false;
  });
  vozLocal("Revisa tu pantalla", { respaldoLocal: "pantalla" });
  await vi.waitFor(() => expect(play).toHaveBeenCalledWith("/pantalla.mp3"));
  expect(play).toHaveBeenCalledTimes(1);
  expect(red).not.toHaveBeenCalled();
});

it("al cancelar la voz a propósito no repite el aviso", async () => {
  const audio = vi.fn();
  vi.stubGlobal("Audio", audio);
  hablar.mockImplementationOnce((_, opciones) => {
    opciones.onInterrupcion();
    opciones.onFin("error");
    return true;
  });
  vozLocal("Revisa tu pantalla", { respaldoLocal: "pantalla" });
  await new Promise(r => setTimeout(r, 20));
  expect(audio).not.toHaveBeenCalled();
});
