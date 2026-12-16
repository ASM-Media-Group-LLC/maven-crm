// Los avisos que la app de iPhone deja configurar: los de sus pantallas.
import { traducir, type TranslationKey } from "@/lib/i18n";
import { conEtiqueta } from "@/lib/etiquetaTraducida";

export type CanalDeAviso = "in_app" | "push" | "email";

/** Canales que vienen encendidos sin fila (el correo es opt-in). */
export const CANAL_ENCENDIDO_POR_DEFECTO: Record<CanalDeAviso, boolean> = { in_app: true, push: true, email: false };

export interface EventoDeAviso {
  type: string;
  /** Clave del nombre del evento: la pantalla hace t(e.labelKey). */
  labelKey: TranslationKey;
  /** El nombre, traducido al leerlo (ver lib/etiquetaTraducida.ts). */
  readonly label: string;
  descripcionKey?: TranslationKey;
  /** La descripción, traducida al leerla; undefined si el evento no tiene. */
  readonly descripcion?: string;
  canales: readonly CanalDeAviso[];
}

export interface ModuloDeAvisos {
  /** Nombre del módulo que se GUARDA en notification_preferences.module. Es dato:
   *  no se traduce. Para mostrarlo, `labelKey` / `label`. */
  modulo: string;
  /** Clave del nombre que se MUESTRA. */
  labelKey: TranslationKey;
  /** El nombre que se muestra, traducido al leerlo. */
  readonly label: string;
  /** Módulo del sistema de permisos que hace falta para ver la tarjeta; null = todos. */
  permiso: string | null;
  eventos: readonly EventoDeAviso[];
}

function evento(
  type: string,
  labelKey: TranslationKey,
  canales: readonly CanalDeAviso[],
  descripcionKey?: TranslationKey,
): EventoDeAviso {
  const e = conEtiqueta({ type, canales }, labelKey);
  if (!descripcionKey) return e;
  return Object.defineProperties(e, {
    descripcionKey: { value: descripcionKey, enumerable: true },
    descripcion: { get: () => traducir(descripcionKey), enumerable: true },
  });
}

function modulo(
  nombreGuardado: string,
  labelKey: TranslationKey,
  permiso: string | null,
  eventos: readonly EventoDeAviso[],
): ModuloDeAvisos {
  return conEtiqueta({ modulo: nombreGuardado, permiso, eventos }, labelKey);
}

export const CATALOGO_DE_EVENTOS: readonly ModuloDeAvisos[] = [
  modulo("Messenger", "int.events.module.messenger", null, [
    evento("chat_message", "int.events.chatMessage", ["in_app", "push"], "int.events.chatMessageDesc"),
    evento("chat_mention", "int.events.chatMention", ["in_app"], "int.events.chatMentionDesc"),
  ]),
  modulo("Correo", "int.events.module.correo", "Correo", [
    evento("correo_nuevo", "int.events.correoNuevo", ["push"]),
    // Distinto de "correo nuevo" a propósito: que te nombren pidiendo algo
    // no es lo mismo que recibir uno más, y se apaga por separado.
    evento("correo_mencion", "int.events.correoMencion", ["in_app", "push"]),
  ]),
  modulo("Cowork", "int.events.module.cowork", "Cowork", [
    evento("cowork_pedido_host", "int.events.coworkPedidoHost", ["in_app", "push", "email"], "int.events.coworkPedidoHostDesc"),
  ]),
];

const POR_TIPO: ReadonlyMap<string, { modulo: string; evento: EventoDeAviso }> = new Map(
  CATALOGO_DE_EVENTOS.flatMap((m) => m.eventos.map((e) => [e.type, { modulo: m.modulo, evento: e }] as const)),
);

/** Módulo del catálogo al que pertenece un tipo (null si no está catalogado). */
export function moduloDelTipo(type: string): string | null {
  return POR_TIPO.get(type)?.modulo ?? null;
}

export function eventoDelTipo(type: string): EventoDeAviso | null {
  return POR_TIPO.get(type)?.evento ?? null;
}
