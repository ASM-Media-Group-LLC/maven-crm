// /harness.html?ver=pantalla-grilla → tres pantallas compartidas en la grilla del
// Hub (07/12/2026): el marco debe tomar la forma de cada pantalla, sin franjas
// negras adentro. Cada cuadro recibe un video de lienzo con otra forma.
import { useEffect } from "react";
import type { LKParticipant } from "@/hooks/useLiveKit";
import ParticipantTile from "@/pages/messenger/videocall/ParticipantTile";
import MosaicoIgual from "@/pages/messenger/videocall/MosaicoIgual";

const p = (i: number, nombre: string): LKParticipant => ({
  sid: `s${i}`, identity: `u${i}`, name: nombre, isSpeaking: false, isMuted: false, isCameraOff: true,
  isScreenSharing: true, esTileDePantalla: true, isLocal: false, handRaised: false, reactions: [],
  connectionQuality: "excellent", hasVideoTrack: true,
} as unknown as LKParticipant);

const FORMAS: Array<[number, number]> = [[1920, 1080], [1440, 900], [2560, 1080]];

export function BancoPantallaEnGrilla() {
  useEffect(() => {
    const t = setTimeout(() => {
      document.querySelectorAll<HTMLVideoElement>("video:not([data-fondo-difuminado])").forEach((v, i) => {
        const [w, h] = FORMAS[i % FORMAS.length];
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        const g = c.getContext("2d")!;
        // Un escritorio de mentira: fondo, dos ventanas y la barra de tareas.
        const fondo = g.createLinearGradient(0, 0, w, h);
        fondo.addColorStop(0, ["#1e3a8a", "#065f46", "#7f1d1d"][i % 3]);
        fondo.addColorStop(1, ["#60a5fa", "#34d399", "#f59e0b"][i % 3]);
        g.fillStyle = fondo; g.fillRect(0, 0, w, h);
        g.fillStyle = "#f8fafc"; g.fillRect(w * 0.08, h * 0.1, w * 0.55, h * 0.65);
        g.fillStyle = "#cbd5e1"; g.fillRect(w * 0.08, h * 0.1, w * 0.55, h * 0.05);
        g.fillStyle = "#94a3b8";
        for (let k = 0; k < 8; k++) g.fillRect(w * 0.11, h * (0.2 + k * 0.06), w * (0.25 + (k % 3) * 0.08), h * 0.025);
        g.fillStyle = "#0f172a"; g.fillRect(w * 0.6, h * 0.3, w * 0.33, h * 0.5);
        g.fillStyle = "#22c55e"; g.fillRect(w * 0.62, h * 0.36, w * 0.2, h * 0.03);
        g.fillStyle = "#111827"; g.fillRect(0, h - h * 0.05, w, h * 0.05);
        g.fillStyle = "#fff"; g.font = `${Math.round(h * 0.06)}px sans-serif`; g.fillText(`${w}×${h}`, w * 0.11, h * 0.08);
        v.srcObject = c.captureStream(5);
        v.play().catch(() => {});
      });
    }, 300);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="dark flex h-dvh flex-col bg-background p-4 text-foreground">
      <MosaicoIgual>
        {["Breyner Garzon", "Daniel Ospina", "Vanessa Giraldo"].map((n, i) => (
          <div key={n} className="h-full w-full"><ParticipantTile llenar participant={p(i, n)} room={null} className="h-full" /></div>
        ))}
      </MosaicoIgual>
    </div>
  );
}
