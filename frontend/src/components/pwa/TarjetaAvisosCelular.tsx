import { useState } from "react";
import { BellRing, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import InstalarMaven from "@/components/pwa/InstalarMaven";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { usePushDispositivo } from "@/hooks/usePushDispositivo";
import { esMovil } from "@/lib/plataformaPwa";

// «¿ACTIVAR AVISOS EN ESTE CELULAR?» (Alvaro, 02/12/2026: «tarjeta al entrar»).
// Prender los avisos estaba escondido en Ajustes → Notificaciones → Canales y a mucha
// gente no le sonaban los mensajes. En el celular, mientras los avisos no estén
// activos en ESTE teléfono, sale esta tarjeta arriba: un botón para activarlos o, si
// es iPhone en Safari sin instalar, cómo instalar Maven (sin instalar no hay avisos).
// «Ahora no» la esconde 3 días; activada, no vuelve.
const POSPUESTA_MS = 3 * 24 * 60 * 60_000;
const clave = (uid: string) => `maven:tarjeta-avisos:${uid}`;

function pospuesta(uid: string): boolean {
  try {
    const v = Number(localStorage.getItem(clave(uid)));
    return Number.isFinite(v) && v > Date.now();
  } catch { return false; }
}

export function TarjetaAvisosCelular() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { estado, ocupado, activar } = usePushDispositivo();
  const [oculta, setOculta] = useState(() => !user || pospuesta(user.id));
  const [verGuia, setVerGuia] = useState(false);
  if (!user || oculta || !esMovil()) return null;
  if (estado === "activo" || estado === "no-soportado" || estado === "bloqueado") return null;

  const posponer = () => {
    try { localStorage.setItem(clave(user.id), String(Date.now() + POSPUESTA_MS)); } catch { /* sin storage */ }
    setOculta(true);
  };

  return (
    <div role="region" aria-label={t("push.tarjeta.titulo")}
      className="mx-3 mt-2 flex shrink-0 flex-col gap-2 rounded-2xl border border-primary/30 bg-primary/10 px-3 py-2.5 md:hidden">
      <div className="flex items-start gap-2.5">
        <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{t("push.tarjeta.titulo")}</p>
          <p className="text-xs text-muted-foreground">
            {estado === "necesita-instalar" ? t("push.tarjeta.instalarPrimero") : t("push.tarjeta.texto")}
          </p>
        </div>
        <button type="button" onClick={posponer} aria-label={t("push.tarjeta.ahoraNo")}
          className="-mr-1 -mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-foreground/[0.06]">
          <X className="h-4 w-4" />
        </button>
      </div>
      {estado === "necesita-instalar" ? (
        verGuia ? <InstalarMaven variante="panel" /> : (
          <Button size="sm" variant="outline" className="h-10" onClick={() => setVerGuia(true)}>{t("push.tarjeta.verComo")}</Button>
        )
      ) : (
        <div className="flex gap-2">
          <Button size="sm" className="h-10 flex-1" disabled={ocupado}
            onClick={() => void activar().then((ok) => { if (ok) setOculta(true); })}>
            {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : t("push.tarjeta.activar")}
          </Button>
          <Button size="sm" variant="ghost" className="h-10" onClick={posponer}>{t("push.tarjeta.ahoraNo")}</Button>
        </div>
      )}
    </div>
  );
}
