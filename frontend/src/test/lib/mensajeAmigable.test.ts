import { afterEach, describe, expect, it, vi } from "vitest";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { avisarSiNadieAviso, ESPERA_AVISO_RESPALDO_MS } from "@/lib/avisoDeRespaldo";
import { toast } from "sonner";

// 28/11/2026: los avisos mostraban «JWT expired», «row-level security»,
// «Failed to fetch» o «turno_entrar: …» tal cual. Ver lib/mensajeAmigable.ts.

const fuentes = import.meta.glob(
  ["../../components/turno/TurnoEnMenu.tsx", "../../components/hr/CasoTarjeta.tsx", "../../pages/oficina/DocumentoPage.tsx", "../../pages/ajustes/Posiciones.tsx", "../../components/ajustes/CamaraPantallaPorPuesto.tsx", "../../App.tsx"],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("errores en palabras de persona", () => {
  it("traduce lo técnico conocido", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(mensajeAmigable({ message: "JWT expired", code: "PGRST303" })).toBe("Tu sesión venció, vuelve a entrar");
    expect(mensajeAmigable({ message: 'new row violates row-level security policy for table "x"', code: "42501" })).toBe("No tienes permiso para esto");
    expect(mensajeAmigable(new Error("permission denied for function foo"))).toBe("No tienes permiso para esto");
    expect(mensajeAmigable(new TypeError("Failed to fetch"))).toBe("Sin conexión, revisa tu internet");
    expect(mensajeAmigable(new Error("NetworkError when attempting to fetch resource."))).toBe("Sin conexión, revisa tu internet");
    expect(mensajeAmigable({ message: "canceling statement due to statement timeout", code: "57014" })).toBe("Tardó demasiado, intenta de nuevo");
    expect(mensajeAmigable({ message: 'duplicate key value violates unique constraint "x_key"', code: "23505" })).toBe("Eso ya existe");
  });

  it("a nuestros mensajes SQL solo se les quita el prefijo de la función", () => {
    expect(mensajeAmigable({ message: "turno_entrar: todavía no es tu hora de entrada", code: "P0001" })).toBe("Todavía no es tu hora de entrada");
    expect(mensajeAmigable(new Error("turno_entrar: ya tienes un turno abierto"))).toBe("Ya tienes un turno abierto");
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(mensajeAmigable({ message: "forbidden: solo management", code: "42501" })).toBe("No tienes permiso para esto");
  });

  it("lo que ya escribimos para la persona se respeta; lo técnico desconocido queda genérico y va a la consola", () => {
    expect(mensajeAmigable(new Error("No se pudo guardar el documento"))).toBe("No se pudo guardar el documento");
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(mensajeAmigable({ message: 'column "foo" does not exist', code: "42703" })).toBe("Algo salió mal, intenta de nuevo");
    expect(mensajeAmigable(new TypeError("Cannot read properties of undefined (reading 'id')"))).toBe("Algo salió mal, intenta de nuevo");
    expect(mensajeAmigable(new Error("Edge Function returned a non-2xx status code"), "No se pudo crear")).toBe("No se pudo crear");
    expect(mensajeAmigable(null)).toBe("Algo salió mal, intenta de nuevo");
    expect(consola).toHaveBeenCalled();
  });

  it("los flujos más usados ya no muestran e.message crudo", () => {
    for (const [ruta, src] of Object.entries(fuentes)) {
      if (ruta.endsWith("App.tsx")) continue;
      expect(src, ruta).toContain("mensajeAmigable(");
    }
    const menu = Object.entries(fuentes).find(([k]) => k.endsWith("TurnoEnMenu.tsx"))![1];
    expect(menu).not.toMatch(/description: \(e as Error\)\.message|toast\.error\(e\.message\)/);
  });
});

describe("aviso de respaldo para mutaciones sin onError", () => {
  it("avisa si nadie avisó; no repite si la mutación tiene onError o alguien ya avisó", () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const error = vi.spyOn(toast, "error");

    avisarSiNadieAviso(new TypeError("Failed to fetch"), { options: {} });
    vi.advanceTimersByTime(ESPERA_AVISO_RESPALDO_MS + 1);
    expect(error).toHaveBeenCalledWith("Sin conexión, revisa tu internet");

    error.mockClear();
    avisarSiNadieAviso(new Error("x"), { options: { onError: () => {} } });
    avisarSiNadieAviso(new Error("x"), { options: {}, meta: { sinAvisoGlobal: true } });
    vi.advanceTimersByTime(ESPERA_AVISO_RESPALDO_MS + 1);
    expect(error).not.toHaveBeenCalled();

    // Quien usa mutateAsync en su try/catch avisa enseguida: no se repite.
    avisarSiNadieAviso(new Error("x"), { options: {} });
    error.mockRestore();
    toast.error("su propio aviso");
    const despues = vi.spyOn(toast, "error");
    vi.advanceTimersByTime(ESPERA_AVISO_RESPALDO_MS + 1);
    expect(despues).not.toHaveBeenCalled();
  });

  it("App.tsx instala el respaldo en el MutationCache", () => {
    const app = Object.entries(fuentes).find(([k]) => k.endsWith("App.tsx"))![1];
    expect(app).toContain("new MutationCache({");
    expect(app).toContain("avisarSiNadieAviso(error, mutation)");
  });
});
