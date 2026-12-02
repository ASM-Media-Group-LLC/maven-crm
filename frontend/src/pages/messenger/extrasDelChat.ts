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

// Abrir «Info del mensaje» (quién lo leyó / a quién le llegó / a quién no).
// Va aparte de los extras porque la ventanita flotante (DockChatWindow) también
// lo ofrece y no tiene fijados ni destacados. Si no hay proveedor, la burbuja
// usa `abrirInfo` de los extras; si no hay ninguno, no se ofrece.
export const AbrirInfoContexto = createContext<((messageId: string) => void) | null>(null);
