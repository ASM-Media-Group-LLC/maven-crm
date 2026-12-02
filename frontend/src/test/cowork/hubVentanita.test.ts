// LA VENTANITA DEL SUPERVISOR HUB (Alvaro, 19/11/2026). Guardas de lo decidido:
//
//  1. «Tu internet está débil» solo cuando la llamada se cae de verdad
//     (reconectando o LOST más de 20 s). Un bajón a POOR no muestra nada.
//  2. La ventanita flotante tiene tres tamaños fijos (mini, normal, completa;
//     01/12/2026) y vuelve a Cowork.
//  3. Las flechas < > de cambiar de sala preguntan antes.
//  5. Quien comparte ve su propia pantalla en un cuadrito, con «Dejar de compartir».
//
// Las fuentes se leen con import.meta.glob (ruta y opciones literales).
import { describe, it, expect } from "vitest";
import { ConnectionQuality, ConnectionState } from "livekit-client";
import { DEBIL_INICIAL, DEBIL_SOSTENIDO_MS, MIRAR_DEBIL_CADA_MS, llamadaCaida, siguienteDebil } from "@/lib/internetDebil";
import { modoAnterior, modoSiguiente } from "@/lib/modoDeLlamada";

const fuentes = import.meta.glob([
  "/frontend/src/pages/messenger/videocall/LiveKitCallView.tsx",
  "/frontend/src/pages/messenger/videocall/MiPantallaCompartida.tsx",
  "/frontend/src/components/PersistentCallProvider.tsx",
  "/frontend/src/pages/cowork/CoworkHostDashboard.tsx",
], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const leer = (fin: string) => Object.entries(fuentes).find(([ruta]) => ruta.endsWith(fin))?.[1] ?? "";

/** Corre el vigía cada 2 s durante `ms` con la misma lectura. */
function sostener(estado: ConnectionState, calidad: ConnectionQuality, ms: number) {
  let e = DEBIL_INICIAL;
  for (let t = 0; t <= ms; t += MIRAR_DEBIL_CADA_MS) e = siguienteDebil(e, llamadaCaida(estado, calidad), t);
  return e.mostrando;
}

describe("1. internet débil: solo con la llamada caída de verdad", () => {
  it("POOR solo, aunque dure minutos, no muestra nada", () => {
    expect(llamadaCaida(ConnectionState.Connected, ConnectionQuality.Poor)).toBe(false);
    expect(sostener(ConnectionState.Connected, ConnectionQuality.Poor, 5 * 60_000)).toBe(false);
  });

  it("perdida (LOST) o reconectando más de 20 s: sí avisa", () => {
    expect(sostener(ConnectionState.Connected, ConnectionQuality.Lost, DEBIL_SOSTENIDO_MS + 2_000)).toBe(true);
    expect(sostener(ConnectionState.Reconnecting, ConnectionQuality.Unknown, DEBIL_SOSTENIDO_MS + 2_000)).toBe(true);
    expect(sostener(ConnectionState.SignalReconnecting, ConnectionQuality.Good, DEBIL_SOSTENIDO_MS + 2_000)).toBe(true);
  });

  it("un corte corto (menos de 20 s) no avisa", () => {
    expect(sostener(ConnectionState.Reconnecting, ConnectionQuality.Unknown, 10_000)).toBe(false);
    expect(DEBIL_SOSTENIDO_MS).toBeGreaterThanOrEqual(20_000);
  });

  it("el aviso es un puntito de señal en la barra de arriba, nunca encima del video (26/11/2026)", () => {
    const s = leer("videocall/LiveKitCallView.tsx");
    const estado = s.slice(s.indexOf("const estadoDeLaBarra = ("), s.indexOf("const botonGrabar"));
    expect(estado).toContain("data-senal-debil");
    expect(estado).toContain('t(lk.internetDebil ? "messenger.callView.internetDebil"');
    expect(estado).not.toMatch(/\babsolute\b/);
    // Ya no hay franja de aviso en su propia fila.
    expect(s).not.toContain("{lk.internetDebil && !salaCaida && (");
    expect(s).toContain("estado={estadoDeLaBarra}");
  });
});

describe("2. la ventanita flotante: tres tamaños fijos y vuelve a Cowork (01/12/2026)", () => {
  it("mini → normal → completa con ↗, Esc baja un paso; sin estirar a mano", () => {
    expect(modoSiguiente("mini")).toBe("normal");
    expect(modoSiguiente("normal")).toBe("completa");
    expect(modoAnterior("completa")).toBe("normal");
    expect(modoAnterior("normal")).toBe("mini");
    const s = leer("components/PersistentCallProvider.tsx");
    expect(s).not.toContain("onResizeStart");
    expect(s).not.toContain("cursor-nwse-resize");
    expect(s).toContain("floatEl.requestFullscreen()");
  });

  it("botón «Volver a Cowork» y doble clic en la normal", () => {
    const s = leer("components/PersistentCallProvider.tsx");
    expect(s).toContain('t("shared.floatCall.backToCowork")');
    expect(s).toContain("onDoubleClick={volverA && modo !== \"mini\" ?");
    // El Hub dice a dónde volver: a su misma sesión de Cowork.
    expect(leer("cowork/CoworkHostDashboard.tsx")).toContain("volverA: cowork.session?.id ? `/cowork?session=${cowork.session.id}` : \"/cowork\"");
  });
});

describe("3. las flechas < > de cambiar de sala preguntan antes", () => {
  it("las flechas solo abren la confirmación; el cambio va en «Cambiar de sala»", () => {
    const s = leer("videocall/LiveKitCallView.tsx");
    // 26/11/2026: las flechas van en la barra, a los lados del selector.
    expect(s).toContain("onClick={() => setSalaPorConfirmar(sala)}");
    expect(s).toContain('flechaDeSala(salaAnterior, "anterior")');
    expect(s).toContain('flechaDeSala(salaSiguiente, "siguiente")');
    expect(s).not.toMatch(/absolute left-1\.5 top-1\/2/);
    expect(s).not.toContain("roomSwitcher.onSwitch(anterior.id)");
    const dialogo = s.slice(s.indexOf("<AlertDialog open={!!salaPorConfirmar}"), s.indexOf("</AlertDialog>"));
    expect(dialogo).toContain('t("messenger.callView.confirmarSala.cambiar")');
    expect(dialogo).toContain("<AlertDialogCancel />");
    expect(dialogo).toContain("roomSwitcher.onSwitch(destino.id)");
  });
});

describe("5. tu propia pantalla compartida, como en Meet", () => {
  it("la vista dibuja el cuadrito cuando el participante local comparte", () => {
    const s = leer("videocall/LiveKitCallView.tsx");
    expect(s).toMatch(/\{localScreenShare && localScreenTrack && \(\s*<MiPantallaCompartida/);
    // Deja de compartir con la MISMA función que la barra de controles.
    expect(s).toContain("onDejar={() => { void alternarPantallaDesdeBoton(); }}");
    expect(s).toContain("onToggleScreenShare={salaCaida ? primeroReconectar : alternarPantallaDesdeBoton}");
  });

  it("la pastilla de arriba: «Presentando» SIN video (sin túnel), «Dejar de compartir» y avisa del negro (26/11/2026)", () => {
    const s = leer("videocall/MiPantallaCompartida.tsx");
    expect(s).not.toMatch(/<video/);
    expect(s).toContain('t("messenger.callView.miPantalla.presentandoCorto")');
    expect(s).toContain('t("messenger.callView.miPantalla.dejar")');
    expect(s).toContain('t("messenger.callView.miPantalla.negraCorto")');
    expect(s).toContain("vigilarPantallaNegra(track, setNegraPropia)");
    // Ya no flota sobre los videos.
    expect(s).not.toMatch(/absolute bottom-2 left-2/);
    const v = leer("videocall/LiveKitCallView.tsx");
    const estado = v.slice(v.indexOf("const estadoDeLaBarra = ("), v.indexOf("const botonGrabar"));
    expect(estado).toContain("<MiPantallaCompartida");
  });
});
