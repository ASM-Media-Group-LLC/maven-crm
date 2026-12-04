// LA BARRA DE ENVÍO RÁPIDO (EmojiBar) Y SU «+».
//
// Desde el 04/12/2026 el Messenger ya no la usa (lo pidió el dueño); queda en el Chatter.
// Antes, innegociable (Jhon): la fila de emojis arriba del cuadro de escritura, con su
// «+» y su lápiz, queda en el mismo lugar y hace lo mismo. Lo único que cambió el
// 02/10 es lo que se ve DENTRO del popup del «+»: el selector de Google en lugar
// de la lista de categorías del Chatter. Elegir ahí sigue sumando el emoji a la
// barra, el popup no se cierra y lo que ya está en la barra queda deshabilitado.
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { useState } from "react";

vi.mock("@/hooks/useLanguage", (original) =>
  import("@/test/messenger/espanolEnTests").then((m) => m.idiomaEnEspanol(original)));

import { EmojiBar } from "@/pages/chatter-evaluator/workspace/EmojiBar";
import SelectorDeEmojis from "@/components/chat/SelectorDeEmojis";

type Glob = { glob: (p: string, o: Record<string, unknown>) => Record<string, string> };
const fuente = Object.values((import.meta as unknown as Glob).glob(
  "/frontend/src/pages/messenger/components/MessageInput.tsx", { query: "?raw", import: "default", eager: true },
))[0] ?? "";

/** La barra como la arma MessageInput: insertar, sumar, quitar y el selector de Google. */
function BarraDelMessenger({ onPick }: { onPick: (e: string) => void }) {
  const [emojis, setEmojis] = useState(["👍", "❤️"]);
  return (
    <EmojiBar
      emojis={emojis}
      onPick={onPick}
      onAdd={(e) => setEmojis((curr) => (curr.includes(e) ? curr : [...curr, e]))}
      onRemove={(e) => setEmojis((curr) => curr.filter((x) => x !== e))}
      selector={({ enLaBarra, onAgregar }) => (
        <SelectorDeEmojis className="h-96" deshabilitados={enLaBarra} motivoDeshabilitado="Ya en la barra" onElegir={onAgregar} />
      )}
    />
  );
}

describe("la barra de envío rápido del Messenger", () => {
  // 04/12/2026: el DUEÑO (Alvaro) pidió quitar la fila de emojis de arriba del cajón
  // («mejor un botoncito que abra los emojis», como WhatsApp). La decisión de Jhon
  // queda reemplazada: en escritorio y teléfono, emojis/GIF/stickers van en el 😊.
  // La barra (EmojiBar) sigue existiendo para el Chatter; las pruebas de abajo son de ella.
  it("el Messenger ya no monta la fila de emojis: usa el botón 😊 (Expresiones) en escritorio y teléfono", () => {
    expect(fuente.length).toBeGreaterThan(1000);
    expect(fuente).not.toMatch(/<EmojiBar/);
    expect((fuente.match(/<Expresiones/g) ?? []).length).toBe(2);
  });

  it("tocar un emoji de la barra lo inserta, igual que antes", () => {
    const onPick = vi.fn();
    render(<BarraDelMessenger onPick={onPick} />);
    fireEvent.click(screen.getByText("❤️"));
    expect(onPick).toHaveBeenCalledWith("❤️");
  });

  it("el «+» abre el selector de Google; elegir suma a la barra y el popup sigue abierto", async () => {
    const onPick = vi.fn();
    render(<BarraDelMessenger onPick={onPick} />);
    fireEvent.click(screen.getByTitle("Agregar emoji"));
    const dialogo = screen.getByRole("dialog");
    expect(within(dialogo).getByPlaceholderText("Buscar emojis")).toBeInTheDocument();

    const caras = (await within(dialogo).findByText("Caras y emociones")).closest("section")!;
    // Lo que ya está en la barra se ve, pero deshabilitado.
    expect(within(caras).getByText("❤️").closest("button")).toBeDisabled();

    fireEvent.click(within(caras).getByText("😎"));
    expect(onPick).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(within(caras).getByText("😎").closest("button")).toBeDisabled();

    // Ya está en la barra (fuera del popup).
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    fireEvent.click(screen.getByText("😎"));
    expect(onPick).toHaveBeenCalledWith("😎");
  });

  it("sin selector (Chatter, bandeja, composer compartido) sigue el catálogo de siempre", () => {
    render(<EmojiBar emojis={["😏"]} onPick={vi.fn()} onAdd={vi.fn()} onRemove={vi.fn()} />);
    fireEvent.click(screen.getByTitle("Agregar emoji"));
    expect(within(screen.getByRole("dialog")).getByText("Cuerpo")).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).queryByPlaceholderText("Buscar emojis")).not.toBeInTheDocument();
  });
});
