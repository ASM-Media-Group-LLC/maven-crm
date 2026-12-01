// Lo nuevo «como WhatsApp» (fijar, destacar, info) llega a cada burbuja por
// contexto: así no hay que pasar cinco props por la lista ni tocar la
// comparación del memo de MessageBubble.
import { createContext } from "react";

export interface ExtrasDelChat {
  puedeFijar: boolean;
  estaFijado: (messageId: string) => boolean;
  alternarFijado: (messageId: string) => void;
  esDestacado: (messageId: string) => boolean;
  alternarDestacado: (messageId: string) => void;
  abrirInfo: (messageId: string) => void;
}

export const ExtrasDelChatContexto = createContext<ExtrasDelChat | null>(null);
