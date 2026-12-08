import {
  Bell, CalendarDays, CalendarPlus, Camera, ChartColumn, ChevronRight, DoorOpen, Eye, FileText, Folder, Gavel, Globe, KeyRound, Link2, ListChecks, LogIn,
  Mail, MapPin, Megaphone, MessageSquare, Monitor, Pencil, Phone, PhoneOff, Plus, Puzzle, Share2, ShieldAlert, ShieldCheck, SlidersHorizontal,
  Timer, Trash2, Upload, UserRound, UserRoundPlus, Users, Utensils, Wallet, type LucideIcon,
} from "lucide-react";
import { TONO_CHIP } from "@/components/hr/PiezasPersona";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import type { Ayuda, Cuidado, IconoAyuda } from "@/lib/roles/ayuda";
import { cn } from "@/lib/utils";

// LAS PIEZAS DE LA AYUDA PARA DECIDIR (07/12/2026): la etiqueta de cuidado, el
// dibujito de cada función y las líneas «Normalmente la tienen», «Dónde se ve» y
// «Va junto con». Colores: solo los del tema (verde, ámbar, rojo de Shift).

const ICONOS: Record<IconoAyuda, LucideIcon> = {
  telefono: Phone, grupo: Users, enlace: Link2, entrar: LogIn, colgar: PhoneOff, visita: UserRoundPlus, agenda: CalendarPlus, borrar: Trash2,
  camara: Camera, pantalla: Monitor, reloj: Timer, ojo: Eye, campana: Bell, archivo: FileText, carpeta: Folder, persona: UserRound, llave: KeyRound,
  escudo: ShieldCheck, grafico: ChartColumn, dinero: Wallet, lapiz: Pencil, mas: Plus, chat: MessageSquare, correo: Mail, mazo: Gavel,
  ajustes: SlidersHorizontal, subir: Upload, compartir: Share2, lista: ListChecks, sala: DoorOpen, megafono: Megaphone, calendario: CalendarDays,
  navegador: Globe, comida: Utensils,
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
 *  con qué va junto (cada «junto» se puede tocar para ir a esa función).
 *  08/12/2026 («usar los mismos colores del otro lado»): van en un bloque como los
 *  renglones de la lista, cada una con su cuadrito del color del tema. */
export function LineasDeAyuda({ ayuda, donde, junto, color }: {
  ayuda: Ayuda;
  donde?: string | null;
  junto: Array<{ titulo: string; ir: () => void }>;
  /** El color del tema (COLOR_TEMA de lib/roles/guia.ts): la paleta de Argos. */
  color?: string;
}) {
  const { t } = useLanguage();
  const fila = (Icono: LucideIcon, titulo: string, cuerpo: React.ReactNode, tono?: string) => (
    <div className="flex items-center gap-3.5 px-3.5 py-3">
      <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]", tono ?? color ?? "bg-foreground/[0.06] text-foreground/80")}>
        <Icono className="h-[18px] w-[18px]" strokeWidth={2} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground">{titulo}</p>
        <div className="mt-0.5 text-[15px] font-medium leading-snug text-foreground">{cuerpo}</div>
      </div>
    </div>
  );
  return (
    <div className="mx-2 flex flex-col divide-y divide-border/40 overflow-hidden rounded-2xl border border-border/40 bg-foreground/[0.035] shadow-sm dark:divide-border/25">
      {ayuda.suelen && fila(Users, t("roles.ay.aQuien"), (
        <span className="flex flex-wrap items-center gap-2">
          {t(`roles.ay.suelen.${ayuda.suelen}` as TranslationKey)}
          {ayuda.cuidado && <ChipCuidado cuidado={ayuda.cuidado} />}
        </span>
      ))}
      {ayuda.cuidado && ayuda.cuidado !== "tranquila" && fila(ShieldAlert, t(`roles.ay.cuidado.${ayuda.cuidado}` as TranslationKey), t(`roles.ay.cuidado.${ayuda.cuidado}.sub` as TranslationKey), TONO[ayuda.cuidado])}
      {donde && fila(MapPin, t("roles.ay.donde"), donde)}
      {junto.length > 0 && fila(Puzzle, t("roles.ay.junto"), (
        <span className="flex flex-wrap gap-x-3 gap-y-1">
          {junto.map((j) => (
            <button key={j.titulo} type="button" onClick={j.ir} className="inline-flex items-center gap-0.5 text-marca-texto hover:underline">{j.titulo}<ChevronRight className="h-3.5 w-3.5" /></button>
          ))}
        </span>
      ))}
    </div>
  );
}
