// /harness.html?ver=miniatura[&n=7][&pantalla=1] → la mini de la llamada
// (320×180, como en la app de computador y en la ventanita de Cowork), 01/12/2026.
// Solo quien habla, con su nombre; encima, micrófono y colgar. Tocarla = abrir la normal.
import { useState } from "react";
import { Mic, PhoneOff } from "lucide-react";
import type { LKParticipant } from "@/hooks/useLiveKit";
import VideosEnMiniatura from "@/pages/messenger/videocall/VideosEnMiniatura";
import { TAMANO_MINI } from "@/lib/modoDeLlamada";

const q = new URLSearchParams(location.search);
const N = Number(q.get("n") ?? 7);
const NOMBRES = ["Jackie", "LuisR", "Vanessa", "Daniel Ospina", "Breyner", "Grace", "Andrea", "Camilo", "Ana"];
const p = (i: number, extra: Partial<LKParticipant> = {}): LKParticipant => ({
  sid: `s${i}`, identity: `u${i}`, name: NOMBRES[i % NOMBRES.length], isSpeaking: i === 1, isMuted: i % 2 === 0, isCameraOff: true,
  isScreenSharing: false, isLocal: false, handRaised: false, reactions: [], connectionQuality: "excellent", hasVideoTrack: false, ...extra,
});
const gente: LKParticipant[] = [p(99, { isLocal: true, name: "Alvaro" }), ...Array.from({ length: N }, (_, i) => p(i))];
if (q.get("pantalla") === "1") gente.push(p(0, { sid: "s0-pant", isScreenSharing: true, esTileDePantalla: true, name: "Pantalla de Jackie" }));

export function BancoMiniatura() {
  const [toques, setToques] = useState(0);
  return (
    <div className="flex min-h-[100svh] flex-col items-start gap-4 bg-background p-6">
      <div className="relative overflow-hidden rounded-2xl border border-border bg-black" style={{ width: TAMANO_MINI.w, height: TAMANO_MINI.h }}>
        <VideosEnMiniatura participantes={gente} vozActiva="u1" room={null} onExpandir={() => setToques((n) => n + 1)}>
          <div className="pointer-events-none absolute inset-x-0 bottom-1.5 z-20 flex items-center justify-center gap-2">
            <button type="button" className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-full bg-card shadow-md"><Mic className="h-3.5 w-3.5" /></button>
            <button type="button" className="pointer-events-auto flex h-8 w-12 items-center justify-center rounded-full bg-destructive text-destructive-foreground shadow-md"><PhoneOff className="h-4 w-4" /></button>
          </div>
        </VideosEnMiniatura>
      </div>
      <p className="text-xs text-muted-foreground" data-testid="toques">toques: {toques}</p>
    </div>
  );
}
