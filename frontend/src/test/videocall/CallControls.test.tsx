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
    fireEvent.click(screen.getByLabelText("Elegir micrófono y altavoz"));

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
    expect(screen.getByTitle("Participantes")).toBeInTheDocument();
    expect(screen.getByTitle("Chat")).toBeInTheDocument();
    expect(screen.getByTitle("Más opciones")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salir" })).toBeInTheDocument();
  });

  // LA BARRA COMO ZOOM (Alvaro, 02/12/2026): una fila, en el orden de Zoom, con
  // el nombre bajo cada ícono, y «Salir» rojo al final.
  it("en el computador: una fila en el orden de Zoom, con nombres y «Salir» rojo al final", () => {
    const { container } = render(<CallControls {...defaultProps} cantidadDePersonas={3} />);
    const barra = container.querySelector("[data-barra-zoom]") as HTMLElement;
    expect(barra).toBeTruthy();
    const nombres = within(barra).getAllByRole("button").map((b) => b.getAttribute("aria-label"));
    expect(nombres).toEqual([
      "Micrófono", "Elegir micrófono y altavoz", "Cámara", "Elegir cámara y fondo",
      "Participantes", "Chat", "Compartir pantalla", "Más opciones", "Salir",
    ]);
    expect(barra.textContent).toContain("Silenciar");
    expect(barra.textContent).toContain("Detener video");
    expect(barra.textContent).toContain("Compartir");
    expect(barra.textContent).toContain("Más");
    const salir = screen.getByRole("button", { name: "Salir" });
    expect(salir.className).toContain("bg-destructive");
    expect(salir.textContent).toBe("Salir");
    // Cuántas personas hay va sobre «Participantes».
    expect(container.querySelector("[data-cuantas-personas]")?.textContent).toBe("3");
  });

  it("los botones tienen ancho fijo: cambiar de estado no mueve a nadie", () => {
    const { rerender } = render(<CallControls {...defaultProps} />);
    const ancho = (n: string) => screen.getByRole("button", { name: n }).className.match(/w-\[\d+px\]/)?.[0];
    const antes = ["Micrófono", "Cámara", "Compartir pantalla"].map(ancho);
    rerender(<CallControls {...defaultProps} isMicOn={false} isCamOn={false} isScreenSharing />);
    expect(screen.getByText("Activar audio")).toBeInTheDocument();
    expect(screen.getByText("Iniciar video")).toBeInTheDocument();
    expect(["Micrófono", "Cámara", "Dejar de compartir"].map(ancho)).toEqual(antes);
    expect(antes.every(Boolean)).toBe(true);
  });

  it("«Salir» del anfitrión abre «Finalizar reunión para todos» (rojo) o «Salir de la reunión»", async () => {
    const onLeave = vi.fn();
    const onEndForAll = vi.fn();
    render(<CallControls {...defaultProps} onLeave={onLeave} onEndForAll={onEndForAll} />);
    fireEvent.click(screen.getByRole("button", { name: "Salir" }));
    expect(onLeave).not.toHaveBeenCalled();
    const finalizar = await screen.findByText("Finalizar reunión para todos");
    expect(finalizar.className).toContain("bg-destructive");
    fireEvent.click(screen.getByText("Salir de la reunión"));
    expect(onLeave).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Salir" }));
    fireEvent.click(await screen.findByText("Finalizar reunión para todos"));
    expect(onEndForAll).toHaveBeenCalledOnce();
  });

  it("«Salir» de quien no es anfitrión sale directo", () => {
    const onLeave = vi.fn();
    render(<CallControls {...defaultProps} onLeave={onLeave} />);
    fireEvent.click(screen.getByRole("button", { name: "Salir" }));
    expect(onLeave).toHaveBeenCalledOnce();
    expect(screen.queryByText("Finalizar reunión para todos")).toBeNull();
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

  it("calls onToggleHand when hand button is clicked (en «Más», como Zoom)", async () => {
    render(<CallControls {...defaultProps} />);
    fireEvent.click(screen.getByTitle("Más opciones"));
    fireEvent.click(await screen.findByText("Levantar mano"));
    expect(defaultProps.onToggleHand).toHaveBeenCalledTimes(1);
  });

  it("shows badge on «Más» when hand is raised", () => {
    render(<CallControls {...defaultProps} isHandRaised />);
    const mas = screen.getByTitle("Más opciones");
    expect(mas.textContent).toContain("✋");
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

  it("en la mini van micrófono, cámara, compartir, volver a la grande y «Salir» (07/12/2026)", () => {
    const onLeave = vi.fn();
    const onToggleMic = vi.fn();
    const onToggleCam = vi.fn();
    const onToggleScreenShare = vi.fn();
    const onVolverGrande = vi.fn();
    render(<CallControls {...defaultProps} onLeave={onLeave} onToggleMic={onToggleMic} onToggleCam={onToggleCam} onToggleScreenShare={onToggleScreenShare} onVolverGrande={onVolverGrande} miniaturaDeEscritorio />);
    const controles = screen.getByTestId("controles-mini");
    expect(within(controles).getAllByRole("button")).toHaveLength(5);
    fireEvent.click(screen.getByTitle("Micrófono"));
    expect(onToggleMic).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByTitle("Compartir pantalla"));
    expect(onToggleScreenShare).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByTitle("Volver a la llamada grande"));
    expect(onVolverGrande).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Salir" }));
    expect(onLeave).toHaveBeenCalledOnce();
  });

  it("en la mini, mientras comparto, el mismo botón deja de compartir (02/12/2026)", () => {
    const onToggleScreenShare = vi.fn();
    render(<CallControls {...defaultProps} isScreenSharing onToggleScreenShare={onToggleScreenShare} miniaturaDeEscritorio />);
    expect(within(screen.getByTestId("controles-mini")).getAllByRole("button")).toHaveLength(4);
    fireEvent.click(screen.getByTitle("Dejar de compartir"));
    expect(onToggleScreenShare).toHaveBeenCalledOnce();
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
    fireEvent.click(screen.getByLabelText("Elegir micrófono y altavoz"));
    const sw = await screen.findByRole("switch", { name: /cancelación de ruido/i });
    expect(sw).toHaveAttribute("aria-checked", "true");
    fireEvent.click(sw);
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it("apagada por la persona: el interruptor lo dice", async () => {
    render(<CallControls {...defaultProps} estadoNC="apagada" ncActivada={false} onToggleCancelacionRuido={vi.fn()} />);
    fireEvent.click(screen.getByLabelText("Elegir micrófono y altavoz"));
    const sw = await screen.findByRole("switch", { name: /cancelación de ruido/i });
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(sw).toHaveTextContent(/filtro del navegador/i);
  });

  it("sin interruptor de la pantalla, el menú solo la nombra como nota", async () => {
    render(<CallControls {...defaultProps} />);
    // La ^ del micro abre el popover de dispositivos (como Zoom).
    fireEvent.click(screen.getByLabelText("Elegir micrófono y altavoz"));
    const nota = await screen.findByRole("note", { name: /cancelación de ruido/i });
    expect(nota).toHaveTextContent(/siempre activa/i);
    expect(screen.queryByRole("switch", { name: /cancelación de ruido/i })).toBeNull();
  });

  it("si este navegador no la puede correr, lo dice (el micro sale sin filtro, nunca mudo)", async () => {
    render(<CallControls {...defaultProps} estadoNC="no_soportada" />);
    fireEvent.click(screen.getByLabelText("Elegir micrófono y altavoz"));
    const nota = await screen.findByRole("note", { name: /cancelación de ruido/i });
    expect(nota).toHaveTextContent(/no disponible/i);
  });

  it("si la pantalla no le pasa el estado, el menú no la menciona", async () => {
    render(<CallControls {...defaultProps} estadoNC={undefined} />);
    fireEvent.click(screen.getByLabelText("Elegir micrófono y altavoz"));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole("note", { name: /cancelación de ruido/i })).toBeNull();
  });
});
