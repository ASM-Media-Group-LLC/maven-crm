// LA BARRA DEL TELÉFONO (Alvaro, 28/11/2026: «probemos bien el teléfono… que
// sea estético»). A 375 px la barra de siempre se partía en dos filas metidas en
// una caja corrida a la izquierda, con info/personas/chat flotando afuera.
// Ahora, en el teléfono: una fila centrada de cuatro botones grandes
// (micrófono, cámara, colgar, «Más») y todo lo demás en una hoja desde abajo.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import CallControls from "@/pages/messenger/videocall/CallControls";

vi.mock("@/hooks/useLanguage", (original) =>
  import("@/test/messenger/espanolEnTests").then((m) => m.idiomaEnEspanol(original)));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));

const fuentes = import.meta.glob(
  ["/frontend/src/pages/messenger/videocall/CallTopBar.tsx", "/frontend/src/pages/VideoCallPage.tsx", "/frontend/src/pages/meet/MeetGuestPage.tsx", "/frontend/src/pages/meet/MeetLinkPage.tsx"],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;

beforeAll(() => {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
});
beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { enumerateDevices: vi.fn().mockResolvedValue([]) } });
});
afterEach(cleanup);

const props = () => ({
  isMicOn: true, isCamOn: true, isScreenSharing: false, isHandRaised: false,
  isChatOpen: false, unreadChatCount: 0, isParticipantsOpen: false,
  onToggleMic: vi.fn(), onToggleCam: vi.fn(), onToggleScreenShare: vi.fn(),
  onToggleHand: vi.fn(), onToggleChat: vi.fn(), onToggleParticipants: vi.fn(),
  onSendReaction: vi.fn(), onLeave: vi.fn(),
  onAudioInputChange: vi.fn(), onAudioOutputChange: vi.fn(), onVideoInputChange: vi.fn(),
  onOpenVideoSettings: vi.fn(), onOpenMetrics: vi.fn(), onOpenAdjustView: vi.fn(),
});

describe("la barra del teléfono", () => {
  // 02/12/2026 (como Zoom): «Salir» rojo al final, igual que en el computador.
  it("una fila de cuatro: micrófono, cámara, «Más» y «Salir» rojo al final; nada suelto afuera", () => {
    const { container } = render(<CallControls {...props()} telefono compact tactil />);
    const barra = container.querySelector("[data-barra-telefono]") as HTMLElement;
    expect(barra).toBeTruthy();
    const botones = within(barra).getAllByRole("button");
    expect(botones.map((b) => b.getAttribute("aria-label"))).toEqual(["Micrófono", "Cámara", "Más opciones", "Salir"]);
    expect(botones[3].className).toContain("bg-destructive");
    // Personas, chat e info ya no están en la fila.
    expect(screen.queryByTitle("Participantes")).toBeNull();
    expect(screen.queryByTitle("Chat")).toBeNull();
    expect(screen.queryByTitle("Métricas")).toBeNull();
    // Respeta la zona segura de abajo (la rayita del iPhone).
    expect(barra.className).toContain("env(safe-area-inset-bottom)");
  });

  it("el micrófono sigue siendo al instante: marca de «en camino» y estado visible sin hover", () => {
    render(<CallControls {...props()} telefono isMicOn={false} micEnCamino />);
    const mic = screen.getByLabelText("Micrófono");
    expect(mic.getAttribute("aria-busy")).toBe("true");
    expect(mic.getAttribute("aria-pressed")).toBe("false");
    expect(mic.className).toContain("opacity-80");
    expect(mic.className).toContain("active:scale-95");
  });

  it("sobre «Más» va solo el número del chat (no el de personas)", () => {
    const { container } = render(<CallControls {...props()} telefono unreadChatCount={4} cantidadDePersonas={3} />);
    expect(container.querySelector("[data-badge-chat]")?.textContent).toBe("4");
    expect(container.querySelector("[data-badge-personas]")).toBeNull();
  });

  it("«Más» abre la hoja con lo demás y se cierra al elegir", async () => {
    const p = props();
    render(<CallControls {...p} telefono cantidadDePersonas={2} />);
    fireEvent.click(screen.getByLabelText("Más opciones"));
    expect(await screen.findByText("Levantar mano")).toBeTruthy();
    expect(screen.getByText("Participantes")).toBeTruthy();
    expect(screen.getByText("Chat")).toBeTruthy();
    expect(screen.getByText("Métricas")).toBeTruthy();
    expect(screen.getByText("👍")).toBeTruthy();
    fireEvent.click(screen.getByText("Chat"));
    expect(p.onToggleChat).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Levantar mano")).toBeNull(); // se cerró
  });

  it("compartir pantalla no aparece si el navegador del teléfono no puede", async () => {
    render(<CallControls {...props()} telefono />);
    fireEvent.click(screen.getByLabelText("Más opciones"));
    await screen.findByText("Levantar mano");
    // jsdom no tiene getDisplayMedia: como un teléfono.
    expect(screen.queryByText("Compartir pantalla")).toBeNull();
  });

  it("en el computador la barra es la de Zoom", () => {
    const { container } = render(<CallControls {...props()} telefono={false} />);
    expect(container.querySelector("[data-barra-telefono]")).toBeNull();
    expect(screen.getByTitle("Participantes")).toBeTruthy();
  });

  it("arriba: una línea en el teléfono y alto de pantalla real (dvh, no vh)", () => {
    expect(fuentes["/frontend/src/pages/messenger/videocall/CallTopBar.tsx"]).toMatch(/if \(telefono \?\? esTelefono\(\)\)/);
    for (const ruta of ["/frontend/src/pages/VideoCallPage.tsx", "/frontend/src/pages/meet/MeetGuestPage.tsx", "/frontend/src/pages/meet/MeetLinkPage.tsx"]) {
      expect(fuentes[ruta]).not.toMatch(/h-screen/);
    }
  });
});
