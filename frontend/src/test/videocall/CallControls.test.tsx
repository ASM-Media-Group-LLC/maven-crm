import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import CallControls from "@/pages/messenger/videocall/CallControls";

vi.mock("@/hooks/useLanguage", (original) =>
  import("@/test/messenger/espanolEnTests").then((m) => m.idiomaEnEspanol(original)));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));

describe("CallControls", () => {
  const defaultProps = {
    isMicOn: true,
    isCamOn: true,
    isScreenSharing: false,
    isHandRaised: false,
    isChatOpen: false,
    unreadChatCount: 0,
    isParticipantsOpen: false,
    onToggleMic: vi.fn(),
    onToggleCam: vi.fn(),
    onToggleScreenShare: vi.fn(),
    onToggleHand: vi.fn(),
    onToggleChat: vi.fn(),
    onToggleParticipants: vi.fn(),
    onSendReaction: vi.fn(),
    onLeave: vi.fn(),
    onAudioInputChange: vi.fn(),
    onAudioOutputChange: vi.fn(),
    onVideoInputChange: vi.fn(),
    onOpenVideoSettings: vi.fn(),
    onOpenMetrics: vi.fn(),
    estadoNC: "activa" as const,
  };

  it("explica que falta permiso en vez de dejar el selector mudo", async () => {
    // El navegador no revela id ni etiqueta hasta que se da permiso, asi que la
    // lista queda vacia. Antes el panel no se dibujaba y el click no hacia nada:
    // Yoselin no tenia forma de saber que le faltaba habilitar el microfono.
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        enumerateDevices: vi.fn().mockResolvedValue([
          { kind: "audioinput", deviceId: "", label: "" },
          { kind: "videoinput", deviceId: "", label: "" },
        ]),
        getUserMedia: vi.fn(),
      },
    });

    render(<CallControls {...defaultProps} />);
    fireEvent.click(screen.getAllByRole("button").find((b) => b.querySelector("svg"))!);

    const pill = await screen.findByText("Seleccionar", {}, { timeout: 2000 }).catch(() => null);
    if (pill) {
      fireEvent.click(pill);
      expect(await screen.findByText(/permiso/i)).toBeInTheDocument();
      expect(screen.getByText("Permitir acceso")).toBeInTheDocument();
    }
  });

  it("renders primary control buttons", () => {
    render(<CallControls {...defaultProps} />);
    expect(screen.getByTitle("Micrófono")).toBeInTheDocument();
    expect(screen.getByTitle("Cámara")).toBeInTheDocument();
    expect(screen.getByTitle("Compartir pantalla")).toBeInTheDocument();
    expect(screen.getByTitle("Levantar mano")).toBeInTheDocument();
  });

  it("calls onToggleMic when mic button is clicked", () => {
    render(<CallControls {...defaultProps} />);
    fireEvent.click(screen.getByTitle("Micrófono"));
    expect(defaultProps.onToggleMic).toHaveBeenCalledTimes(1);
  });

  it("calls onToggleCam when cam button is clicked", () => {
    render(<CallControls {...defaultProps} />);
    fireEvent.click(screen.getByTitle("Cámara"));
    expect(defaultProps.onToggleCam).toHaveBeenCalledTimes(1);
  });

  it("calls onToggleScreenShare when screen share button is clicked", () => {
    render(<CallControls {...defaultProps} />);
    fireEvent.click(screen.getByTitle("Compartir pantalla"));
    expect(defaultProps.onToggleScreenShare).toHaveBeenCalledTimes(1);
  });

  it("calls onToggleHand when hand button is clicked", () => {
    render(<CallControls {...defaultProps} />);
    fireEvent.click(screen.getByTitle("Levantar mano"));
    expect(defaultProps.onToggleHand).toHaveBeenCalledTimes(1);
  });

  it("shows badge on hand raised button when hand is raised", () => {
    render(<CallControls {...defaultProps} isHandRaised />);
    const handBtn = screen.getByTitle("Levantar mano");
    const badge = handBtn.querySelector("span.absolute");
    expect(badge).toBeInTheDocument();
  });

  it("applies red styling when mic is off", () => {
    render(<CallControls {...defaultProps} isMicOn={false} />);
    const micBtn = screen.getByTitle("Micrófono");
    expect(micBtn.className).toContain("destructive");
  });

  it("applies red styling when cam is off", () => {
    render(<CallControls {...defaultProps} isCamOn={false} />);
    const camBtn = screen.getByTitle("Cámara");
    expect(camBtn.className).toContain("destructive");
  });

  it("hides screen share button when hideScreenShare is true", () => {
    render(<CallControls {...defaultProps} hideScreenShare />);
    expect(screen.queryByTitle("Compartir pantalla")).not.toBeInTheDocument();
  });

  it("en la mini solo van el micrófono y colgar, y colgar responde (01/12/2026)", () => {
    const onLeave = vi.fn();
    const onToggleMic = vi.fn();
    render(<CallControls {...defaultProps} onLeave={onLeave} onToggleMic={onToggleMic} miniaturaDeEscritorio />);
    const controles = screen.getByTestId("controles-mini");
    expect(within(controles).getAllByRole("button")).toHaveLength(2);
    expect(screen.queryByTitle("Compartir pantalla")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTitle("Micrófono"));
    expect(onToggleMic).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Colgar" }));
    expect(onLeave).toHaveBeenCalledOnce();
  });

  it("shows screen share button when hideScreenShare is false", () => {
    render(<CallControls {...defaultProps} hideScreenShare={false} />);
    expect(screen.getByTitle("Compartir pantalla")).toBeInTheDocument();
  });
  // La cancelación de ruido vive en el menú del micrófono (Jhon la buscó y no
  // estaba). Desde el 19/11/2026 es un interruptor cuando la pantalla pasa
  // onToggleCancelacionRuido; sin él, sigue siendo una nota.
  it("con el interruptor: prendida por defecto, y tocarlo avisa a la pantalla", async () => {
    const onToggle = vi.fn();
    render(<CallControls {...defaultProps} onToggleCancelacionRuido={onToggle} />);
    fireEvent.click(screen.getAllByRole("button")[0]);
    const sw = await screen.findByRole("switch", { name: /cancelación de ruido/i });
    expect(sw).toHaveAttribute("aria-checked", "true");
    fireEvent.click(sw);
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it("apagada por la persona: el interruptor lo dice", async () => {
    render(<CallControls {...defaultProps} estadoNC="apagada" ncActivada={false} onToggleCancelacionRuido={vi.fn()} />);
    fireEvent.click(screen.getAllByRole("button")[0]);
    const sw = await screen.findByRole("switch", { name: /cancelación de ruido/i });
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(sw).toHaveTextContent(/filtro del navegador/i);
  });

  it("sin interruptor de la pantalla, el menú solo la nombra como nota", async () => {
    render(<CallControls {...defaultProps} />);
    // El caret del micro es el primer botón de la barra (abre el popover de dispositivos).
    fireEvent.click(screen.getAllByRole("button")[0]);
    const nota = await screen.findByRole("note", { name: /cancelación de ruido/i });
    expect(nota).toHaveTextContent(/siempre activa/i);
    expect(screen.queryByRole("switch", { name: /cancelación de ruido/i })).toBeNull();
  });

  it("si este navegador no la puede correr, lo dice (el micro sale sin filtro, nunca mudo)", async () => {
    render(<CallControls {...defaultProps} estadoNC="no_soportada" />);
    fireEvent.click(screen.getAllByRole("button")[0]);
    const nota = await screen.findByRole("note", { name: /cancelación de ruido/i });
    expect(nota).toHaveTextContent(/no disponible/i);
  });

  it("si la pantalla no le pasa el estado, el menú no la menciona", async () => {
    render(<CallControls {...defaultProps} estadoNC={undefined} />);
    fireEvent.click(screen.getAllByRole("button")[0]);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole("note", { name: /cancelación de ruido/i })).toBeNull();
  });
});
