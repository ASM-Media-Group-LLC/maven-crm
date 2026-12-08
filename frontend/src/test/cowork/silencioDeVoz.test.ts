import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/voz", () => ({ hablar: vi.fn(() => true) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: null } }) } },
  SUPABASE_URL: "http://x", SUPABASE_PUBLISHABLE_KEY: "k",
}));

import { hablar } from "@/lib/voz";
import { anunciar } from "@/lib/anunciarVoz";
import { encolarVoz, _reiniciarColaDeVoz } from "@/lib/colaDeVoz";
import { latirEnLlamada, salirDeLlamada } from "@/lib/llamadaEnMaven";
import { marcarEnTurno } from "@/lib/turnoActivo";
import {
  silenciarVoz, quitarSilencioDeVoz, vozSilenciadaHasta, vozDeArgosCallada, marcarReunionEnElHub,
  silencioHastaElTurno, TOPE_TURNO_MS, _reiniciarSilencioDeVoz,
} from "@/lib/silencioDeVoz";

const hablarMock = hablar as unknown as ReturnType<typeof vi.fn>;

// LA VOZ DE ARGOS SE CALLA EN LLAMADA Y CON EL BOTÓN (Alvaro, 07/12/2026: «una persona
// está en una llamada con otra y el robot habla… no hay cómo quitar el sonido»).
// Solo se calla la VOZ: quien la llama sigue mostrando y registrando el aviso.

beforeEach(() => {
  vi.useFakeTimers();
  hablarMock.mockClear();
  _reiniciarColaDeVoz();
  _reiniciarSilencioDeVoz();
  salirDeLlamada();
  marcarEnTurno(true);
});
afterEach(() => { vi.useRealTimers(); });

describe("silencio de la voz de Argos", () => {
  it("sin llamada ni botón, habla", () => {
    expect(vozDeArgosCallada()).toBe(false);
    encolarVoz("Ana Pérez", "tiene la cámara apagada");
    vi.advanceTimersByTime(1_000);
    expect(hablarMock).toHaveBeenCalledTimes(1);
  });

  it("en una llamada de Maven se calla sola (supervisor)", () => {
    latirEnLlamada();
    encolarVoz("Ana Pérez", "lleva 5 minutos pasado de su baño");
    vi.advanceTimersByTime(1_000);
    expect(hablarMock).not.toHaveBeenCalled();
  });

  it("con una reunión abierta en el Hub se calla, y vuelve al cerrarla", () => {
    marcarReunionEnElHub(true);
    expect(vozDeArgosCallada()).toBe(true);
    marcarReunionEnElHub(false);
    expect(vozDeArgosCallada()).toBe(false);
  });

  it("el botón la calla por el rato elegido y vuelve sola", () => {
    const t0 = Date.now();
    silenciarVoz(15, t0);
    expect(vozSilenciadaHasta(t0)).toBe(t0 + 15 * 60_000);
    expect(vozDeArgosCallada(t0 + 14 * 60_000)).toBe(true);
    expect(vozDeArgosCallada(t0 + 15 * 60_000)).toBe(false);
  });

  it("«hasta que termine el turno» se acaba al marcar la salida", () => {
    silenciarVoz("turno");
    expect(silencioHastaElTurno()).toBe(true);
    expect(vozSilenciadaHasta()).toBeLessThanOrEqual(Date.now() + TOPE_TURNO_MS);
    marcarEnTurno(false);
    expect(vozSilenciadaHasta()).toBeNull();
  });

  it("«Devolver la voz» la prende de nuevo", () => {
    silenciarVoz(60);
    quitarSilencioDeVoz();
    expect(vozDeArgosCallada()).toBe(false);
  });

  it("la voz automática a la persona no suena con el silencio puesto", async () => {
    silenciarVoz(30);
    await anunciar("Enciende la cámara, por favor.");
    expect(hablarMock).not.toHaveBeenCalled();
  });

  it("lo que se pide a mano (probar, Escuchar, lo que uno manda) suena siempre", async () => {
    silenciarVoz(30);
    await anunciar("Prueba de voz", { siempre: true });
    expect(hablarMock).toHaveBeenCalledTimes(1);
  });
});
