// Banco de pruebas: el botón del micrófono «al instante» (28/11/2026).
// /harness.html?ver=micro[&demora=600][&falla=1][&tema=claro]
//
// La barra de la llamada DE VERDAD (CallControls) con el interruptor de verdad
// (lib/microAlInstante.ts), pero con una sala falsa: «aplicar» tarda `demora`
// ms (lo que tarda LiveKit) y, con `falla=1`, falla. Sirve para medir a mano o
// con el robot (scripts/robot-llamadas/medir-micro.mjs), que lee
// `window.__micro`:
//   toques      cuántas veces se tocó el botón
//   pintado_ms  por toque, cuánto tardó el botón en cambiar en pantalla
//   aplicados   cuántas veces se llamó a la sala (los toques se juntan)
//   prendido_ms tiempo desde el toque hasta quedar prendido de verdad
//   real/visto  cómo quedó la sala y cómo quedó el botón al final
import { useEffect, useRef, useState } from "react";
import CallControls from "@/pages/messenger/videocall/CallControls";
import { crearInterruptorDeMicro } from "@/lib/microAlInstante";

interface Medida {
  toques: number;
  pintado_ms: number[];
  aplicados: number;
  prendido_ms: number[];
  fallos: number;
  real: boolean;
  visto: boolean;
  enCamino: boolean;
}

declare global {
  interface Window { __micro?: Medida }
}

const nada = () => {};

export function BancoMicro({ demora, falla }: { demora: number; falla: boolean }) {
  const [visto, setVisto] = useState(false);
  const [enCamino, setEnCamino] = useState(false);
  const realRef = useRef(false);
  const medida = useRef<Medida>({ toques: 0, pintado_ms: [], aplicados: 0, prendido_ms: [], fallos: 0, real: false, visto: false, enCamino: false });
  const tocadoEnRef = useRef<number | null>(null);
  const [interruptor] = useState(() => crearInterruptorDeMicro({
    real: () => realRef.current,
    aplicar: async (prender) => {
      medida.current.aplicados++;
      await new Promise((r) => setTimeout(r, demora));
      if (falla) throw new Error("falla a propósito");
      realRef.current = prender;
    },
    mostrar: (prendido, camino) => { setVisto(prendido); setEnCamino(camino); },
    alFallar: () => { medida.current.fallos++; },
    alMedirPrendido: (ms) => { medida.current.prendido_ms.push(ms); },
  }));

  // Cuándo se PINTÓ de verdad el cambio: el cuadro siguiente al commit.
  useEffect(() => {
    const desde = tocadoEnRef.current;
    if (desde != null) {
      tocadoEnRef.current = null;
      requestAnimationFrame(() => { medida.current.pintado_ms.push(Math.round(performance.now() - desde)); });
    }
    medida.current.visto = visto;
    medida.current.enCamino = enCamino;
    medida.current.real = realRef.current;
    window.__micro = medida.current;
  }, [visto, enCamino]);

  const tocar = () => {
    medida.current.toques++;
    tocadoEnRef.current = performance.now();
    void interruptor.alternar().finally(() => { medida.current.real = realRef.current; });
  };

  return (
    <div className="fondo-glass flex h-dvh w-full flex-col items-center justify-end text-foreground">
      <div className="mb-6 text-xs text-muted-foreground" data-testid="estado">
        {`demora ${demora} ms · visto ${visto ? "on" : "off"} · real ${realRef.current ? "on" : "off"}${enCamino ? " · …" : ""}`}
      </div>
      <CallControls
        isMicOn={visto} micEnCamino={enCamino} isCamOn={false} isScreenSharing={false} isHandRaised={false}
        isChatOpen={false} unreadChatCount={0} isParticipantsOpen={false}
        onToggleMic={tocar} onToggleCam={nada} onToggleScreenShare={nada} onToggleHand={nada}
        onToggleChat={nada} onToggleParticipants={nada} onSendReaction={nada} onLeave={nada}
        onAudioInputChange={nada} onAudioOutputChange={nada} onVideoInputChange={nada}
        onOpenVideoSettings={nada} onOpenMetrics={nada} flechas={false}
      />
    </div>
  );
}
