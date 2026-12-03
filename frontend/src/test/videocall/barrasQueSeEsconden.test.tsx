import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";
import { useRef } from "react";
import { useBarrasQueSeEsconden, BARRAS_SE_ESCONDEN_MS, ATRIBUTO_BARRA } from "@/pages/messenger/videocall/useBarrasQueSeEsconden";

// LAS BARRAS SE ESCONDEN SOLAS, COMO ZOOM (Alvaro, 02/12/2026): con el mouse
// quieto 3 s se desvanecen; al moverlo vuelven. Con el dedo, nunca.
function Prueba({ activo }: { activo: boolean }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const visibles = useBarrasQueSeEsconden(activo, ref);
  return (
    <div ref={ref} data-testid="raiz">
      <div {...{ [ATRIBUTO_BARRA]: "abajo" }} data-testid="barra" data-visible={String(visibles)}>
        <button type="button">Silenciar</button>
      </div>
    </div>
  );
}

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("las barras de la llamada se esconden solas", () => {
  it("con el mouse quieto 3 s se van; al moverlo vuelven", () => {
    vi.useFakeTimers();
    render(<Prueba activo />);
    const barra = screen.getByTestId("barra");
    expect(barra.dataset.visible).toBe("true");
    act(() => { vi.advanceTimersByTime(BARRAS_SE_ESCONDEN_MS - 100); });
    expect(barra.dataset.visible).toBe("true");
    act(() => { vi.advanceTimersByTime(200); });
    expect(barra.dataset.visible).toBe("false");
    act(() => { fireEvent.pointerMove(screen.getByTestId("raiz")); });
    expect(barra.dataset.visible).toBe("true");
  });

  it("con el foco en un botón de la barra no se esconde", () => {
    vi.useFakeTimers();
    render(<Prueba activo />);
    screen.getByText("Silenciar").focus();
    act(() => { vi.advanceTimersByTime(BARRAS_SE_ESCONDEN_MS * 3); });
    expect(screen.getByTestId("barra").dataset.visible).toBe("true");
  });

  it("en el teléfono (inactivo) siempre a la vista", () => {
    vi.useFakeTimers();
    render(<Prueba activo={false} />);
    act(() => { vi.advanceTimersByTime(BARRAS_SE_ESCONDEN_MS * 3); });
    expect(screen.getByTestId("barra").dataset.visible).toBe("true");
  });
});
