import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import * as Dialog from "@radix-ui/react-dialog";
import { instalarLlamadaSiempreClicable, esToqueEnLlamada } from "@/lib/llamadaSiempreClicable";

// 28/11/2026: con una ventana (Dialog/Sheet/menú) abierta, tocar «Contestar»
// cerraba la ventana en vez de contestar: Radix apaga los toques del body y
// cuenta como «afuera» todo lo que no es la ventana.

const fuentes = import.meta.glob(
  ["../../pages/messenger/components/IncomingCallModal.tsx", "../../components/PersistentCallProvider.tsx", "../../components/oficina/AvisoNasCaido.tsx", "../../components/AvisoRelojDesfasado.tsx"],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;
const fuente = (fin: string) => Object.entries(fuentes).find(([k]) => k.endsWith(fin))![1];

function Escena({ alContestar }: { alContestar: () => void }) {
  const [abierta, setAbierta] = useState(true);
  return (
    <>
      <Dialog.Root open={abierta} onOpenChange={setAbierta}>
        <Dialog.Portal>
          <Dialog.Overlay />
          <Dialog.Content aria-describedby={undefined}>
            <Dialog.Title>ventana</Dialog.Title>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <div data-llamada-entrante>
        <button onClick={alContestar}>contestar</button>
      </div>
      <button>otra cosa</button>
    </>
  );
}

describe("la llamada se contesta con una ventana abierta", () => {
  it("tocar la llamada no cierra la ventana y el botón responde", async () => {
    instalarLlamadaSiempreClicable();
    const alContestar = vi.fn();
    render(<Escena alContestar={alContestar} />);
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(screen.getByRole("dialog")).toBeTruthy();

    const boton = screen.getByText("contestar");
    fireEvent.pointerDown(boton);
    fireEvent.click(boton);
    expect(alContestar).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeTruthy();

    // Un toque afuera de verdad sí la cierra (no se rompió lo normal).
    fireEvent.pointerDown(screen.getByText("otra cosa"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("reconoce los widgets de llamada", () => {
    const div = document.createElement("div");
    div.setAttribute("data-llamada-flotante", "");
    const hijo = document.createElement("span");
    div.appendChild(hijo);
    expect(esToqueEnLlamada(hijo)).toBe(true);
    expect(esToqueEnLlamada(document.body)).toBe(false);
  });

  it("los widgets llevan pointer-events-auto y su marca; los avisos llevan la marca que index.css esconde con ventana abierta", () => {
    const entrante = fuente("IncomingCallModal.tsx");
    expect(entrante).toContain("pointer-events-auto");
    expect(entrante).toContain("instalarLlamadaSiempreClicable");
    const flotante = fuente("PersistentCallProvider.tsx");
    expect(flotante).toContain("data-llamada-flotante");
    expect(flotante).toMatch(/sin-arrastre pointer-events-auto fixed z-\[150\]/);
    expect(fuente("AvisoNasCaido.tsx")).toContain("data-aviso-flotante");
    expect(fuente("AvisoRelojDesfasado.tsx")).toContain("data-aviso-flotante");
  });
});
