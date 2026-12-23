import { normalizeRoomCode, ROOM_CODE_LENGTH } from "@/lib/coworkRoomCode";
import { tieneFormaDeLink } from "@/lib/invitadoDeAfuera";

// Lo que la gente pega en "Entrar con un link o un código" puede ser cualquiera
// de estas formas, y todas tienen que funcionar sin que el usuario piense:
//   · https://maven.asmtech.ai/call/meet_ab12cd34ef56?name=Reunión
//   · /call/meet_ab12cd34ef56
//   · meet_ab12cd34ef56
//   · ABC234  /  abc-234  /  " abc 234 "
//   · https://app.maven-ai.me/unirse/bcd-fghj-kmn  (el link que se comparte)
//   · bcd-fghj-kmn  /  BCD FGHJ KMN  /  bcdfghjkmn   (solo sus letras)
//
// Devolvemos `livekitRoom` o `code` según lo que se reconozca; la reunión se
// resuelve después contra la edge (que es la que decide si existe y está activa).
export interface ParsedJoinInput {
  code?: string;
  livekitRoom?: string;
  /** Link de invitado (lo que va después de /unirse/): se abre esa página. */
  enlace?: string;
}

// Un porcentaje suelto durante el pegado no debe romper la pantalla de Meet.
function decodificar(valor: string): string {
  try { return decodeURIComponent(valor); } catch { return ""; }
}

function codigoCompleto(texto: string): ParsedJoinInput {
  const limpio = texto.replace(/[\s–—-]/g, "");
  if (limpio.length !== ROOM_CODE_LENGTH || !/^[a-z0-9]+$/i.test(limpio)) return {};
  return { code: normalizeRoomCode(limpio) };
}

export function parseJoinInput(raw: string): ParsedJoinInput {
  const value = (raw ?? "").trim();
  if (!value) return {};

  // El link que se comparte: /unirse/<link>, o solo sus letras.
  const unirse = value.match(/\/unirse\/([^/?#\s]+)/i);
  if (unirse?.[1]) {
    const enlace = decodificar(unirse[1]);
    return tieneFormaDeLink(enlace) ? { enlace } : {};
  }
  if (tieneFormaDeLink(value)) {
    // El enlace largo es opaco. Solo el código corto admite normalización.
    if (value.indexOf(".") === 32) return { enlace: value };
    return { enlace: value.toLowerCase().replace(/[\s–—_]+/g, "-") };
  }

  // Las invitaciones anteriores se siguen recibiendo en mensajes de WhatsApp.
  // Leemos la ruta antes que los parámetros, nunca los seis primeros caracteres de la URL.
  const entrar = value.match(/\/entrar\/([^/?#\s]*)/i);
  if (entrar) return codigoCompleto(decodificar(entrar[1]));

  const callMatch = value.match(/\/call\/([^/?#\s]+)/i);
  if (callMatch?.[1]) {
    const livekitRoom = decodificar(callMatch[1]);
    return livekitRoom ? { livekitRoom } : {};
  }

  // Un link que lleva el código como query param.
  const codeParam = value.match(/[?&]code=([^&#\s]+)/i);
  if (codeParam?.[1]) return codigoCompleto(decodificar(codeParam[1]));

  // El nombre de sala pelado.
  if (/^meet_[a-z0-9]+$/i.test(value)) return { livekitRoom: value };

  return codigoCompleto(value);
}
