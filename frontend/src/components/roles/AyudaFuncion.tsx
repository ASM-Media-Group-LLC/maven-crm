import { CalendarPlus, DoorOpen, Link2, LogIn, MapPin, Phone, PhoneOff, Puzzle, ShieldAlert, ShieldCheck, Trash2, UserRoundPlus, Users, type LucideIcon } from "lucide-react";
import { TONO_CHIP } from "@/components/hr/PiezasPersona";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import type { Ayuda, Cuidado, IconoAyuda } from "@/lib/roles/ayuda";
import { cn } from "@/lib/utils";

// LAS PIEZAS DE LA AYUDA PARA DECIDIR (07/12/2026): la etiqueta de cuidado, el
// dibujito de cada función y las líneas «Normalmente la tienen», «Dónde se ve» y
// «Va junto con». Colores: solo los del tema (verde, ámbar, rojo de Shift).

const ICONOS: Record<IconoAyuda, LucideIcon> = {
  telefono: Phone, grupo: Users, video: DoorOpen, enlace: Link2, entrar: LogIn, colgar: PhoneOff,
  visita: UserRoundPlus, agenda: CalendarPlus, borrar: Trash2,
};

/** El dibujito de la función en la lista (redondo, suave). */
export function DibujoFuncion({ icono, className }: { icono?: IconoAyuda; className?: string }) {
  const Icono = icono ? ICONOS[icono] : Puzzle;
  return (
    <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground/80", className)}>
      <Icono className="h-[18px] w-[18px]" strokeWidth={2} />
    </span>
  );
}

const TONO: Record<Cuidado, string> = { tranquila: TONO_CHIP.verde, cuidado: TONO_CHIP.ambar, delicada: TONO_CHIP.rojo };

export function ChipCuidado({ cuidado, className }: { cuidado: Cuidado; className?: string }) {
  const { t } = useLanguage();
  const Icono = cuidado === "tranquila" ? ShieldCheck : ShieldAlert;
  return (
    <span title={t(`roles.ay.cuidado.${cuidado}.sub` as TranslationKey)}
      className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", TONO[cuidado], className)}>
      <Icono className="h-3 w-3" />{t(`roles.ay.cuidado.${cuidado}` as TranslationKey)}
    </span>
  );
}

/** Las tres líneas de ayuda de la ficha: a quién se le suele dar, dónde se ve y
 *  con qué va junto (cada «junto» se puede tocar para ir a esa función). */
export function LineasDeAyuda({ ayuda, donde, junto }: {
  ayuda: Ayuda;
  donde?: string | null;
  junto: Array<{ titulo: string; ir: () => void }>;
}) {
  const { t } = useLanguage();
  const fila = (Icono: LucideIcon, titulo: string, cuerpo: React.ReactNode) => (
    <div className="flex items-start gap-3 py-3">
      <Icono className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 text-[14px] leading-relaxed">
        <span className="text-muted-foreground">{titulo}</span>
        <div className="text-foreground/90">{cuerpo}</div>
      </div>
    </div>
  );
  return (
    <div className="mx-2 flex flex-col divide-y divide-border/40 dark:divide-border/20">
      {fila(Users, t("roles.ay.aQuien"), (
        <span className="flex flex-wrap items-center gap-2">
          {t(`roles.ay.suelen.${ayuda.suelen}` as TranslationKey)}
          <ChipCuidado cuidado={ayuda.cuidado} />
        </span>
      ))}
      {ayuda.cuidado !== "tranquila" && fila(ShieldAlert, t(`roles.ay.cuidado.${ayuda.cuidado}` as TranslationKey), t(`roles.ay.cuidado.${ayuda.cuidado}.sub` as TranslationKey))}
      {donde && fila(MapPin, t("roles.ay.donde"), donde)}
      {junto.length > 0 && fila(Puzzle, t("roles.ay.junto"), (
        <span className="flex flex-wrap gap-x-3 gap-y-1">
          {junto.map((j) => (
            <button key={j.titulo} type="button" onClick={j.ir} className="text-marca-texto hover:underline">{j.titulo}</button>
          ))}
        </span>
      ))}
    </div>
  );
}
