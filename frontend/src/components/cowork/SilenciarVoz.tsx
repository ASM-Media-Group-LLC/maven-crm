import { useEffect } from "react";
import { Bell, BellOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/hooks/useLanguage";
import { usePermissions } from "@/hooks/usePermissions";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  quitarSilencioDeVoz, silenciarVoz, silencioHastaElTurno, useVozSilenciadaHasta, type Rato,
} from "@/lib/silencioDeVoz";

// BOTÓN «SILENCIAR VOZ» DE ARGOS (Alvaro, 07/12/2026). Calla solo la voz del robot por
// un rato; el aviso escrito y el expediente siguen igual (ver lib/silencioDeVoz.ts).
// Lo ve quien su Posición le da N:argos.silenciar_voz.

export const FUNCION_SILENCIAR_VOZ = "N:argos.silenciar_voz";

const RATOS: Array<{ rato: Rato; clave: "cowork.vozArgos.15" | "cowork.vozArgos.30" | "cowork.vozArgos.60" | "cowork.vozArgos.turno" }> = [
  { rato: 15, clave: "cowork.vozArgos.15" },
  { rato: 30, clave: "cowork.vozArgos.30" },
  { rato: 60, clave: "cowork.vozArgos.60" },
  { rato: "turno", clave: "cowork.vozArgos.turno" },
];

const hora = (ms: number) =>
  new Date(ms).toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" });

export function BotonSilenciarVoz({ className }: { className?: string }) {
  const { t } = useLanguage();
  const { canFunction } = usePermissions();
  const puede = canFunction(FUNCION_SILENCIAR_VOZ, false);
  const hasta = useVozSilenciadaHasta();

  // Si le quitaron el permiso con la voz callada, vuelve a hablar.
  useEffect(() => {
    if (!puede && hasta !== null) quitarSilencioDeVoz();
  }, [puede, hasta]);

  if (!puede) return null;
  const callada = hasta !== null;
  const etiqueta = !callada
    ? t("cowork.vozArgos.boton")
    : silencioHastaElTurno()
      ? t("cowork.vozArgos.hastaTurno")
      : t("cowork.vozArgos.hasta", { hora: hora(hasta) });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-pressed={callada}
          title={t("cowork.vozArgos.ayuda")}
          className={cn(
            "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors",
            callada ? "border-warning/40 bg-warning/15 text-warning" : "border-border bg-muted text-foreground active:bg-muted/70",
            className,
          )}
        >
          {callada ? <BellOff className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
          {etiqueta}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <p className="px-2 py-1.5 text-[11px] leading-snug text-muted-foreground">{t("cowork.vozArgos.ayuda")}</p>
        <DropdownMenuSeparator />
        {RATOS.map(({ rato, clave }) => (
          <DropdownMenuItem key={String(rato)} onSelect={() => silenciarVoz(rato)}>
            {t(clave)}
          </DropdownMenuItem>
        ))}
        {callada && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => quitarSilencioDeVoz()} className="font-semibold">
              {t("cowork.vozArgos.devolver")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
