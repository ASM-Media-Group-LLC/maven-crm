// /harness.html?ver=miniatura[&n=7][&pantalla=1] → la ventanita de la llamada
// (360×250, el tamaño de la app de computador), 30/11/2026.
import type { LKParticipant } from "@/hooks/useLiveKit";
import VideosEnMiniatura from "@/pages/messenger/videocall/VideosEnMiniatura";
import BarraMiniaturaLlamada from "@/pages/messenger/videocall/BarraMiniaturaLlamada";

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
  return (
    <div className="flex min-h-[100svh] items-start gap-6 bg-background p-6">
      {[[360, 250], [400, 310]].map(([w, h]) => (
        <div key={w} className="flex flex-col overflow-hidden rounded-card border border-border bg-black" style={{ width: w, height: h }}>
          <BarraMiniaturaLlamada nombre="Reunión" anclada onExpandir={() => {}} />
          <div className="call-ambiente relative min-h-0 flex-1 overflow-hidden p-1.5">
            <VideosEnMiniatura participantes={gente} vozActiva="u1" room={null} onVerTodos={() => alert("Ver a todos")} />
          </div>
          <div className="flex h-11 shrink-0 items-center justify-center gap-2 text-xs text-muted-foreground">controles</div>
        </div>
      ))}
    </div>
  );
}
