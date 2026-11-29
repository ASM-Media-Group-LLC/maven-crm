import { afterEach, describe, expect, it, vi } from "vitest";
const { copiar } = vi.hoisted(() => ({ copiar: vi.fn<(t: string) => Promise<boolean>>() }));
vi.mock("@/lib/copiarTexto", () => ({ copiarTexto: copiar }));
import { toast } from "sonner";
import { copiarConAviso } from "@/lib/copiarConAviso";

// 28/11/2026: Meet decía «Enlace copiado» aunque el portapapeles fallara.
const fuentes = import.meta.glob(["../../pages/meet/MeetPage.tsx", "../../pages/meet/InvitarDeAfuera.tsx", "../../pages/meet/AgendarMeet.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

afterEach(() => vi.restoreAllMocks());

describe("copiar con aviso honesto", () => {
  it("si se copió, avisa que se copió", async () => {
    copiar.mockResolvedValueOnce(true);
    const exito = vi.spyOn(toast, "success");
    const error = vi.spyOn(toast, "error");
    expect(await copiarConAviso("https://maven/unirse/abc", "Link copiado")).toBe(true);
    expect(exito).toHaveBeenCalledWith("Link copiado");
    expect(error).not.toHaveBeenCalled();
  });

  it("si falló, no dice «copiado» y muestra el link para copiarlo a mano", async () => {
    copiar.mockResolvedValueOnce(false);
    const exito = vi.spyOn(toast, "success");
    const error = vi.spyOn(toast, "error");
    expect(await copiarConAviso("https://maven/unirse/abc", "Link copiado")).toBe(false);
    expect(exito).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith("No se pudo copiar. Cópialo a mano:", expect.objectContaining({ description: "https://maven/unirse/abc" }));
  });

  it("Meet ya no se traga el error del portapapeles para avisar «copiado»", () => {
    for (const [ruta, src] of Object.entries(fuentes)) {
      expect(src, ruta).not.toMatch(/clipboard\.writeText\([^)]*\)\.catch\(\(\) => \{\}\);?\s*toast\.success/);
      expect(src, ruta).not.toContain("navigator.clipboard");
      expect(src, ruta).toContain("copiarConAviso(");
    }
  });
});
