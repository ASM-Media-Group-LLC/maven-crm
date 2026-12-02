import { describe, it, expect, vi, beforeEach } from "vitest";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { render, screen, act, fireEvent } from "@testing-library/react";
import { apartarDeZonas, TAMANO_MINI, MARGEN_MINI } from "@/lib/modoDeLlamada";

// 02/12/2026 (empleado, app de Windows): la mini de Cowork «se queda fija en la
// esquina, no se puede minimizar y tapa lo de atrás y la burbuja del chat».
// Decisiones del dueño: se arrastra (y se pega a la esquina más cercana), se
// recoge con «–» en una píldora, nunca tapa la burbuja del chat, y recogerla
// NO toca la llamada (ni cámara, ni pantalla, ni el monitoreo de Argos).

let montajes = 0;
let desmontajes = 0;
const microfono = vi.fn();

vi.mock("@/pages/messenger/videocall/LiveKitCallView", async () => {
  const { useMiniaturaNavegador } = await import("@/components/LlamadaEnVentanaFlotante");
  return {
    default: function LlamadaFalsa({ onLeave }: { onLeave?: () => void }) {
      const mini = useMiniaturaNavegador();
      useEffect(() => {
        montajes++;
        return () => { desmontajes++; };
      }, []);
      return (
        <div data-testid="llamada">
          video
          {mini?.pildora && createPortal(
            <>
              <button type="button" data-testid="pildora-microfono" onClick={microfono}>mic</button>
              <button type="button" data-testid="pildora-colgar" onClick={onLeave}>colgar</button>
            </>,
            mini.pildora,
          )}
        </div>
      );
    },
  };
});

vi.mock("@/pages/cowork/usePipWindow", () => ({
  usePipWindow: () => ({ pipWindow: null, openPip: async () => false, closePip: () => {} }),
  docPipSupported: () => false,
}));
vi.mock("@/hooks/useCoworkRequestAlerts", () => ({ useCoworkRequestAlerts: () => {} }));

// jsdom no trae PointerEvent: sin esto el pointerdown llega sin botón ni coordenadas.
if (typeof window.PointerEvent === "undefined") {
  (window as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent = class extends MouseEvent {} as typeof MouseEvent;
}

const { PersistentCallProvider, usePersistentCall } = await import("@/components/PersistentCallProvider");

const ANCHO = 1280;
const ALTO = 800;
const onLeave = vi.fn();

function Arranca() {
  const { startCall } = usePersistentCall();
  useEffect(() => {
    startCall({ key: "sala", roomName: "sala", callDisplayName: "Sala", onLeave } as never);
  }, [startCall]);
  return null;
}

/** La nubecita del Messenger en su lugar de siempre (56 px, a 24 px de la esquina). */
function Burbuja() {
  return (
    <div
      data-esquina-reservada
      data-testid="burbuja"
      ref={(el) => {
        if (el) el.getBoundingClientRect = () => ({ left: ANCHO - 80, top: ALTO - 80, width: 56, height: 56, right: ANCHO - 24, bottom: ALTO - 24, x: ANCHO - 80, y: ALTO - 80, toJSON: () => ({}) }) as DOMRect;
      }}
    />
  );
}

const flotante = () => document.querySelector<HTMLElement>("[data-llamada-flotante]")!;
const caja = (el: HTMLElement) => ({
  x: parseFloat(el.style.left), y: parseFloat(el.style.top), width: parseFloat(el.style.width), height: parseFloat(el.style.height),
});
const seTocan = (a: ReturnType<typeof caja>, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const BURBUJA = { x: ANCHO - 80, y: ALTO - 80, width: 56, height: 56 };

async function montar() {
  render(
    <PersistentCallProvider>
      <Arranca />
      <Burbuja />
    </PersistentCallProvider>,
  );
  // El provider espera un instante antes de decidir que no hay hueco.
  await act(async () => { await new Promise((r) => setTimeout(r, 320)); });
}

describe("la mini de Cowork: se arrastra, se recoge y no tapa la burbuja del chat", () => {
  beforeEach(() => {
    window.localStorage.clear();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: ANCHO });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: ALTO });
    montajes = 0;
    desmontajes = 0;
    microfono.mockClear();
    onLeave.mockClear();
  });

  it("apartarDeZonas: en la esquina de abajo se apila ENCIMA de la burbuja", () => {
    const pantalla = { x: 0, y: 0, width: ANCHO, height: ALTO };
    const mini = { x: ANCHO - TAMANO_MINI.w - MARGEN_MINI, y: ALTO - TAMANO_MINI.h - MARGEN_MINI, width: TAMANO_MINI.w, height: TAMANO_MINI.h };
    const p = apartarDeZonas(mini, [BURBUJA], pantalla);
    expect(p.x).toBe(mini.x);
    expect(p.y + TAMANO_MINI.h).toBeLessThanOrEqual(BURBUJA.y);
    // Arriba no hay nada que esquivar: no se mueve.
    expect(apartarDeZonas({ ...mini, y: MARGEN_MINI }, [BURBUJA], pantalla)).toEqual({ x: mini.x, y: MARGEN_MINI });
  });

  it("la mini no tapa la burbuja del chat", async () => {
    await montar();
    expect(seTocan(caja(flotante()), BURBUJA)).toBe(false);
  });

  it("se arrastra y al soltarla se pega a la esquina más cercana (y la recuerda)", async () => {
    await montar();
    const el = flotante();
    const antes = caja(el);
    // Se agarra desde el VIDEO (que llega por portal y ocupa la mini entera):
    // antes solo el borde de 1 px la movía.
    fireEvent.pointerDown(screen.getByTestId("llamada"), { button: 0, clientX: antes.x + 100, clientY: antes.y + 90 });
    await act(async () => {
      window.dispatchEvent(new MouseEvent("pointermove", { clientX: 200, clientY: 150 }));
    });
    // Mientras se arrastra va donde está el mouse.
    expect(caja(flotante()).x).toBeLessThan(antes.x);
    await act(async () => { window.dispatchEvent(new MouseEvent("pointerup", {})); });
    const despues = caja(flotante());
    expect(despues.x).toBe(MARGEN_MINI);
    expect(despues.y).toBe(MARGEN_MINI);
    expect(window.localStorage.getItem("maven.call.float.esquina")).toBe("tl");
  });

  it("«–» la recoge en una píldora y tocar la píldora la trae de vuelta, SIN cortar la llamada", async () => {
    await montar();
    const llamada = screen.getByTestId("llamada");
    expect(montajes).toBe(1);

    fireEvent.click(screen.getByTestId("recoger-mini"));
    const pildora = document.querySelector<HTMLElement>("[data-llamada-pildora]")!;
    expect(pildora).toBeTruthy();
    expect(window.localStorage.getItem("maven.call.float.recogida")).toBe("1");
    // La mini sigue montada, invisible y sin recibir toques: la llamada es la misma.
    expect(flotante()).toHaveAttribute("data-recogida");
    expect(flotante().style.opacity).toBe("0");
    expect(flotante().style.pointerEvents).toBe("none");
    expect(screen.getByTestId("llamada")).toBe(llamada);
    expect(flotante()).toContainElement(llamada);
    expect(desmontajes).toBe(0);
    // La píldora tampoco tapa la burbuja.
    expect(seTocan(caja(pildora), BURBUJA)).toBe(false);

    // Sus botones funcionan y no la abren.
    fireEvent.click(screen.getByTestId("pildora-microfono"));
    expect(microfono).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-llamada-pildora]")).toBeTruthy();

    // Tocar el cuerpo la trae de vuelta, en mini (no salta a la normal).
    fireEvent.click(screen.getByTestId("pildora-abrir"));
    expect(document.querySelector("[data-llamada-pildora]")).toBeNull();
    expect(flotante()).not.toHaveAttribute("data-recogida");
    expect(flotante().dataset.modo).toBe("mini");
    expect(window.localStorage.getItem("maven.call.float.recogida")).toBe("0");
    expect(screen.getByTestId("llamada")).toBe(llamada);
    expect(montajes).toBe(1);
    expect(desmontajes).toBe(0);
  });

  it("recogida se recuerda y colgar desde la píldora cuelga", async () => {
    window.localStorage.setItem("maven.call.float.recogida", "1");
    await montar();
    expect(document.querySelector("[data-llamada-pildora]")).toBeTruthy();
    fireEvent.click(screen.getByTestId("pildora-colgar"));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it("tocar la mini (no la «–») sigue abriendo la normal, y Esc vuelve a la mini", async () => {
    await montar();
    fireEvent.click(flotante());
    expect(flotante().dataset.modo).toBe("normal");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(flotante().dataset.modo).toBe("mini");
  });
});
