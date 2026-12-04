import { Check, CheckCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { UserProfile } from "../types";
import { profileName } from "../utils";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useLanguage } from "@/hooks/useLanguage";
import { estadoDelVisto } from "../estadoDelVisto";

interface ReadReceiptIndicatorProps {
  isMe: boolean;
  deliveredByUsers: string[];
  readByUsers: string[];
  profiles: Record<string, UserProfile>;
  totalParticipants: number;
  /** Fondo sobre el que se pinta el check:
   *  - "onPrimary": la burbuja propia (bg-primary con su letra primary-foreground).
   *  - "onSurface": fondo claro/card (hilos). */
  variant?: "onPrimary" | "onSurface";
  /** Si viene, tocar los checks abre «Info del mensaje». */
  onAbrirInfo?: () => void;
}

// Modelo WhatsApp (la regla vive en ../estadoDelVisto, compartida con la lista):
//   ✓  tenue    = enviado (aún no le llegó a la otra persona)
//   ✓✓ tenue    = entregado (le llegó)
//   ✓✓ AZUL     = leído (lo leyeron todos)
//
// ⚠️ EL AZUL DENTRO DE LA BURBUJA VA SOBRE UNA PASTILLA, y es a propósito.
//
// Hasta el 01/12 el "leído" era la letra blanca en negrita, sin color: ningún
// color fijo se lee sobre los diez skins (la burbuja propia es bg-primary, que
// puede ser azul, rojo, dorado, gris claro en oscuro…). El ámbar de antes daba
// 2,75:1 en el skin por defecto, y un azul sobre la burbuja azul de Maven,
// medianoche o unlok directamente desaparece. Pero Alvaro lo pidió azul «como
// WhatsApp», y que leído y entregado se distingan siempre.
//
// Solución: el ✓✓ leído se pinta en `visto-burbuja` sobre una pastillita del
// color de la LETRA de la burbuja (primary-foreground). Dos contrastes que ya
// están garantizados por construcción:
//   · pastilla vs burbuja = letra vs burbuja (≥3,97:1 en todos los skins,
//     ≥4,6 en el Personalizado), así que la pastilla siempre se ve;
//   · azul vs pastilla: 4,6:1 sobre blanco; en gris/negro oscuro la letra es
//     casi negra y el token pasa al celeste (≥7:1). Ver index.css.
// Un skin nuevo no puede romperlo: si su texto se lee, la pastilla se ve.
//
// Fuera de la burbuja (hilos, lista de chats, Info) no hace falta pastilla:
// `visto` va directo sobre el fondo (≥3,8:1 en claro, ≥5:1 en oscuro).
//
// Tocar el ✓✓ abre «Info del mensaje» (quién lo leyó, a quién le llegó, a
// quién no), si quien lo dibuja pasa `onAbrirInfo`.
export default function ReadReceiptIndicator({ isMe, deliveredByUsers, readByUsers, profiles, totalParticipants, variant = "onPrimary", onAbrirInfo }: ReadReceiptIndicatorProps) {
  const { t } = useLanguage();
  if (!isMe) return null;

  const sobreBurbuja = variant !== "onSurface";
  const dim = sobreBurbuja ? "text-primary-foreground/55" : "text-muted-foreground";

  const othersCount = Math.max(totalParticipants - 1, 1);
  const readCount = readByUsers.length;
  const deliveredCount = deliveredByUsers.length; // leer implica entregar → incluye a los que leyeron
  const esGrupo = othersCount > 1;
  const estado = estadoDelVisto({ totalParticipants, deliveredCount, readCount });
  const allRead = estado === "leido";

  const names = (uids: string[]) => uids.map((uid) => profileName(profiles[uid], t("messenger.usuario"))).join(", ");
  // ✓ simple = enviado (todavía no llegó al navegador de la otra persona). Antes no
  // tenía tooltip y se leía como "entregado": esa confusión fue el reporte de
  // Jackeline con Fabiana (que salía "Disponible" pero tenía la app en segundo plano).
  const sentOnly = estado === "enviado";
  // En grupos el tooltip lleva la cuenta: "Leído por 3 de 20" dice la verdad, y
  // la lista de nombres de veinte personas no cabe ni sirve.
  const label = sentOnly
    ? t("messenger.receipt.enviado")
    : esGrupo
      ? (readCount > 0
          ? (deliveredCount > readCount
              ? t("messenger.receipt.leidoPorDeEntregado", { n: readCount, total: othersCount, entregados: deliveredCount })
              : t("messenger.receipt.leidoPorDe", { n: readCount, total: othersCount }))
          : t("messenger.receipt.entregadoADe", { n: deliveredCount, total: othersCount }))
      : allRead
        ? t("messenger.receipt.leidoPor", { nombres: names(readByUsers) })
        : t("messenger.receipt.entregadoA", { nombres: names(deliveredByUsers) });

  const icono = sentOnly
    ? <Check className={cn("h-3 w-3", dim)} data-visto="enviado" />
    : allRead
      ? (
        // Pastilla del color de la letra + ✓✓ azul: ver el comentario de arriba.
        <span className={cn("inline-flex rounded-full", sobreBurbuja && "pastilla-visto bg-primary-foreground px-[3px] py-px -my-px")}>
          <CheckCheck
            className={cn("h-3 w-3", sobreBurbuja ? "text-visto-burbuja" : "text-visto")}
            strokeWidth={2.75}
            data-visto="leido"
          />
        </span>
      )
      : <CheckCheck className={cn("h-3 w-3", dim)} strokeWidth={2} data-visto="entregado" />;

  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          {onAbrirInfo ? (
            // Un poco de margen para el dedo: el ícono mide 12 px.
            <button
              type="button"
              aria-label={label}
              onClick={(e) => { e.stopPropagation(); onAbrirInfo(); }}
              className="inline-flex -m-1.5 p-1.5 rounded-full cursor-pointer"
            >
              {icono}
            </button>
          ) : (
            <span className="inline-flex">{icono}</span>
          )}
        </TooltipTrigger>
        <TooltipContent side="bottom" className="text-xs">{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
