import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SinTrabar, esFalloDeVersion } from "@/components/SinTrabar";
import { conLimiteDeTiempo } from "@/lib/limiteDeTiempo";
import { callaEstaLlamada, enSilencioTotal, fijarSilencioTotal } from "@/lib/silencioTotal";

function Rompe(): JSX.Element {
  throw new Error("se rompió");
}

describe("SinTrabar: una pantalla rota no tumba la app", () => {
  it("muestra el aviso con Reintentar y deja lo de afuera en pie", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <div>
        <p>menú</p>
        <SinTrabar><Rompe /></SinTrabar>
      </div>,
    );
    expect(screen.getByText("menú")).toBeTruthy();
    expect(screen.getByText("Esta pantalla tuvo un problema")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeTruthy();
  });

  it("en modo silencio no dibuja nada", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = render(<SinTrabar modo="silencio"><Rompe /></SinTrabar>);
    expect(container.textContent).toBe("");
  });

  it("al cambiar de página vuelve a intentar", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { rerender } = render(<SinTrabar llave="/a"><Rompe /></SinTrabar>);
    rerender(<SinTrabar llave="/b"><p>otra</p></SinTrabar>);
    expect(screen.getByText("otra")).toBeTruthy();
  });

  it("reconoce el fallo de versión nueva", () => {
    expect(esFalloDeVersion(new TypeError("Failed to fetch dynamically imported module: /assets/x.js"))).toBe(true);
    expect(esFalloDeVersion(new Error("otra cosa"))).toBe(false);
  });
});

describe("límite de tiempo de las consultas", () => {
  it("corta las consultas a la base pero no las subidas ni las funciones", () => {
    expect(conLimiteDeTiempo("https://x.supabase.co/rest/v1/profiles", {})?.signal).toBeTruthy();
    expect(conLimiteDeTiempo("https://x.supabase.co/storage/v1/object", {})?.signal).toBeUndefined();
    expect(conLimiteDeTiempo("https://x.supabase.co/functions/v1/ia", {})?.signal).toBeUndefined();
    const propia = new AbortController().signal;
    expect(conLimiteDeTiempo("https://x.supabase.co/rest/v1/a", { signal: propia })?.signal).toBe(propia);
  });
});

describe("silencio total", () => {
  it("solo calla la sala de Cowork, no las llamadas directas", () => {
    expect(callaEstaLlamada("cowork-room-abc")).toBe(true);
    expect(callaEstaLlamada("call-123")).toBe(false);
    expect(callaEstaLlamada(undefined)).toBe(false);
  });

  it("se prende, se apaga y se recuerda", () => {
    fijarSilencioTotal(true);
    expect(enSilencioTotal()).toBe(true);
    expect(localStorage.getItem("maven.silencio-total")).toBe("1");
    fijarSilencioTotal(false);
    expect(enSilencioTotal()).toBe(false);
  });
});

