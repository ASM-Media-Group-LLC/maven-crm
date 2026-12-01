import { esTelefono } from "@/lib/telefonoEnLlamada";
import type { TrackPublishOptions } from "livekit-client";
// Vive acá y no en perfilDePantalla.ts (01/12/2026, «Maven pesado»): ese archivo
// importa livekit-client (≈400 kB) y este va en el arranque de la app; importarlo
// desde acá metía la librería de video entera en la pantalla de entrar.
/** Una prueba de velocidad más vieja que esto ya no dice nada del internet de ahora. */
export const PRUEBA_VIGENTE_MS = 60 * 60_000;

// CON QUÉ CALIDAD SE PUBLICA LA CÁMARA, SEGÚN EL INTERNET DE QUIEN LA PUBLICA
// (Alvaro, 13/11/2026). Es la hermana de lib/perfilDePantalla.ts.
//
// ⚠️ Los topes son números sueltos y no presets de livekit-client: varios tests
// simulan livekit-client a medias y un `new VideoPreset(…)` al cargar el módulo
// los tumbaría.
//
// ── EL PERFIL NORMAL (el de siempre, no cambia) ──────────────────────────────
//
// La cámara se captura a 720p (videoCaptureDefaults en hooks/useLiveKit.ts) y se
// publica en simulcast con TRES capas: 180p@20 (160 kbps), 360p@20 (450 kbps) y
// 720p@30 (1,7 Mbps). Sumadas piden hasta ~2,3 Mbps de subida. Con buen internet
// está bien: dynacast solo manda las capas que alguien está mirando.
//
// ── EL PERFIL LIVIANO (subida floja) ─────────────────────────────────────────
//
// La mayoría del equipo sube con ~1 Mbps y las llamadas parpadean: cuando un
// supervisor abre la cámara de alguien en grande, la capa de 720p pide 1,7 Mbps
// que no caben, el control de congestión empuja, se pierden paquetes y la
// llamada se reconecta. A quien tiene la subida floja se le topan las capas:
//
//   · la de arriba, a 360p, 15 cuadros por segundo y 350 kbps como mucho;
//   · la del medio, también a 360p@15, con 300 kbps;
//   · la de abajo, a 180p@10 y 80 kbps.
//
// La del medio NO baja a 180p a propósito: es la que pide una miniatura del
// tablero en una pantalla retina (LiveKit multiplica el tamaño del recuadro por
// la densidad de píxeles), y Alvaro ya pidió que las miniaturas no se vean
// pixeladas. Arriba y medio quedan iguales; dynacast solo codifica las capas que
// alguien está mirando, así que casi nunca salen las dos a la vez.
//
// En el peor caso (las tres capas pedidas a la vez) son ~730 kbps contra
// ~2,3 Mbps del perfil normal; lo común, una o dos capas: 80 a 380 kbps. Una
// cara a 360p se ve bien en un recuadro.
//
// ── CÓMO SE APLICA: EN VIVO, SIN VOLVER A PUBLICAR ───────────────────────────
//
// La cámara se publica UNA vez por sala (apagarla es silenciarla, no
// despublicarla), así que elegir opciones de publicación al prenderla no
// alcanzaría para los cambios a mitad de llamada. En cambio, cada capa se topa
// con `sender.setParameters` (escala, bitrate y cuadros): es instantáneo, no corta
// el video de nadie, y se deshace igual de fácil volviendo a los valores
// originales. LiveKit (dynacast) solo prende y apaga capas (`active`), no toca
// estos topes; igual se vuelven a aplicar cada minuto por si el navegador o una
// reconexión los repone.

// ── LA CÁMARA SE ACHICA, NO SE CONGELA (19/11/2026, simulacro v2) ────────────
//
// Medido con Chrome real desde 4 países: en llamadas de 2 personas con red tipo
// 4G (8 Mbit, 0,5% de pérdida, +40 ms) o forzadas a TCP/TURN, quien recibe vio
// el video congelarse 66 a 100 veces en 5 minutos (18 a 47 s quieto), y con la
// subida floja de un lado (1,5 Mbit, 3% de pérdida) el otro lo vio congelado
// 47 s de cada 5 minutos. El audio, bien.
//
// La causa del lado del navegador: livekit-client elige solo la preferencia de
// degradación, y a una cámara capturada a 1080p (todas las de Meet y las
// llamadas del chat, ver camaraEnHD) le pone «maintain-resolution». Con eso,
// cuando falta internet o procesador, el codificador se aferra al 1080p y TIRA
// CUADROS: el que mira ve la imagen quieta. Con «balanced» baja un poco los
// cuadros y la resolución a la vez, como Meet: la cara se ve más chica o menos
// fluida, pero se sigue moviendo. En Cowork (720p) LiveKit ya usaba «balanced»;
// ahora queda escrito para que no dependa del tamaño de la captura.
//
// Va SOLO en la publicación de la cámara, no en publishDefaults: la pantalla
// compartida tiene su propia preferencia (lib/perfilDePantalla.ts) y una
// pantalla publicada sin opciones heredaría «balanced» y llegaría borrosa.
export const PUBLICACION_DE_CAMARA: TrackPublishOptions = {
  degradationPreference: "balanced",
};

/** Debajo de esto (subida medida de verdad, en Mbps) la cámara va en liviano. */
export const SUBIDA_PARA_CAMARA_NORMAL_MBPS = 1.5;
/** Minutos seguidos sin señales malas para volver del liviano al normal. */
export const MINUTOS_BUENOS_PARA_VOLVER = 5;

export interface TopeDeCapa {
  /** Alto máximo de la imagen de esa capa (lado corto, en píxeles). */
  alto: number;
  maxBitrate: number;
  maxFramerate: number;
}

/** Los topes del perfil liviano, de la capa de arriba a la de abajo. */
export const CAMARA_LIVIANA: { alta: TopeDeCapa; media: TopeDeCapa; baja: TopeDeCapa } = {
  alta: { alto: 360, maxBitrate: 350_000, maxFramerate: 15 },
  media: { alto: 360, maxBitrate: 300_000, maxFramerate: 15 },
  baja: { alto: 180, maxBitrate: 80_000, maxFramerate: 10 },
};

// ── COWORK: TODO EN VIVO, MÁS LIVIANO (Alvaro, 17/11/2026) ────────────────────
//
// En las salas de Cowork (cowork_*) todos se siguen viendo EN VIVO, pero con
// menos cuadros por segundo: una cara en Cowork no necesita 20 o 30 cuadros, y
// cada cuadro de más es internet de subida que el equipo no tiene (la mayoría
// sube con ~1 Mbps). Cada capa queda a 10 fps y su tope de bitrate baja en la
// misma proporción (si no, el codificador gasta lo mismo en menos cuadros):
//
//   · normal:  720p@10 / 700 kbps · 360p@10 / 250 kbps · 180p@10 / 90 kbps
//     (eran 720p@30 / 1,7 Mbps · 360p@20 / 450 kbps · 180p@20 / 160 kbps)
//   · liviano: 360p@10 / 250 kbps · 360p@10 / 220 kbps · 180p@10 / 80 kbps
//
// La RESOLUCIÓN no baja: quien habla o está fijado se sigue viendo nítido
// (lib/calidadPorVoz.ts le pide la capa de arriba). Meet con invitados no se toca:
// ahí la cara importa más y la gente de afuera no es la del problema de subida.
//
// 18/11/2026 (Alvaro: «se me traba la cámara»; eligió «como Meet»): el normal
// sube a 15 fps, con el bitrate en la misma proporción: 720p@15 / 1 Mbps ·
// 360p@15 / 350 kbps · 180p@15 / 120 kbps. A 10 fps la cara se veía a saltos.
// El liviano (equipo flojo o subida lenta) se queda a 10 fps.
export const FPS_DE_COWORK = 15;
export const FPS_LIVIANO_COWORK = 10;
export const CAMARA_COWORK: { alta: Omit<TopeDeCapa, "alto">; media: Omit<TopeDeCapa, "alto">; baja: Omit<TopeDeCapa, "alto"> } = {
  alta: { maxBitrate: 1_000_000, maxFramerate: FPS_DE_COWORK },
  media: { maxBitrate: 350_000, maxFramerate: FPS_DE_COWORK },
  baja: { maxBitrate: 120_000, maxFramerate: FPS_DE_COWORK },
};
export const CAMARA_LIVIANA_COWORK: { alta: TopeDeCapa; media: TopeDeCapa; baja: TopeDeCapa } = {
  alta: { alto: 360, maxBitrate: 250_000, maxFramerate: FPS_LIVIANO_COWORK },
  media: { alto: 360, maxBitrate: 220_000, maxFramerate: FPS_LIVIANO_COWORK },
  baja: { alto: 180, maxBitrate: 80_000, maxFramerate: FPS_LIVIANO_COWORK },
};

export type PerfilDeCamara = "normal" | "liviano";

export interface SenalesDeSubida {
  prueba: { subida_mbps: number | null; edadMs: number } | null;
  ahorroActivo: boolean;
  limiteCam: string | null;
  limitePant: string | null;
  /** 17/11/2026: la app de computador en un equipo de 8 GB o menos
   *  (lib/appLiviana.ts). Ahí codificar la cámara en alta pesa de más. */
  equipoFlojo?: boolean;
}

/**
 * Las mismas señales que la pantalla compartida (lib/perfilDePantalla.ts):
 *
 *  1. La prueba de velocidad real (lib/pruebaDeRed.ts): subida medida por debajo
 *     de 1,5 Mbps → liviano.
 *  2. El modo ahorro prendido (lib/modoAhorro.ts) → liviano.
 *  3. La última muestra dice que el codificador (de la cámara o de la pantalla)
 *     está limitado por ancho de banda → liviano. Limitado por CPU no cuenta: eso
 *     no es falta de internet.
 *
 * Sin ninguna señal, el normal de siempre: no se le baja la calidad a nadie sin
 * evidencia.
 */
export function elegirPerfilDeCamara(s: SenalesDeSubida): PerfilDeCamara {
  const prueba = s.prueba && s.prueba.edadMs <= PRUEBA_VIGENTE_MS ? s.prueba.subida_mbps : null;
  if (prueba !== null && prueba < SUBIDA_PARA_CAMARA_NORMAL_MBPS) return "liviano";
  if (s.ahorroActivo) return "liviano";
  if (s.limiteCam === "bandwidth" || s.limitePant === "bandwidth") return "liviano";
  if (s.equipoFlojo) return "liviano";
  return "normal";
}

export interface EstadoCamara {
  perfil: PerfilDeCamara;
  /** Minutos seguidos sin señales malas estando en liviano. */
  buenas: number;
}

export const CAMARA_INICIAL: EstadoCamara = { perfil: "normal", buenas: 0 };

/**
 * Se evalúa con cada muestra de la llamada (una por minuto; ahí mismo llegan la
 * prueba de velocidad y el modo ahorro). Bajar es inmediato; volver al normal
 * pide 5 minutos seguidos sin señales malas. Sin esa espera, la limitación por
 * ancho de banda desaparece justo PORQUE se bajó la calidad, se volvería a subir
 * al minuto siguiente y la cámara subiría y bajaría sin parar.
 */
export function siguientePerfilDeCamara(prev: EstadoCamara, s: SenalesDeSubida): EstadoCamara {
  if (elegirPerfilDeCamara(s) === "liviano") return { perfil: "liviano", buenas: 0 };
  if (prev.perfil === "normal") return CAMARA_INICIAL;
  const buenas = prev.buenas + 1;
  return buenas >= MINUTOS_BUENOS_PARA_VOLVER ? CAMARA_INICIAL : { perfil: "liviano", buenas };
}

/** Lo que se toca de cada codificación (RTCRtpEncodingParameters). */
export interface TopeDeCodificacion {
  scaleResolutionDownBy?: number;
  maxBitrate?: number;
  maxFramerate?: number;
}

/** Copia solo lo que se toca, para poder volver exactamente a como estaba. */
export function copiarTopes(e: TopeDeCodificacion): TopeDeCodificacion {
  return { scaleResolutionDownBy: e.scaleResolutionDownBy, maxBitrate: e.maxBitrate, maxFramerate: e.maxFramerate };
}

/**
 * Los topes livianos para las codificaciones ORIGINALES de la cámara.
 *
 * LiveKit las arma de la capa más chica a la más grande, así que la última es
 * la de arriba. Con una sola capa, esa es la de arriba; con dos, arriba y abajo;
 * con tres, arriba, medio y abajo.
 *
 * `ladoCorto` es el alto real de la captura (720 normalmente, 540 con fondo
 * virtual). La escala sale de ahí, nunca menor a la que ya tenía la capa: una
 * capa jamás se agranda.
 */
export function topesLivianos(originales: TopeDeCodificacion[], ladoCorto: number | null, enCowork = false): TopeDeCodificacion[] {
  const lado = ladoCorto && ladoCorto > 0 ? ladoCorto : 720;
  const n = originales.length;
  const capas = enCowork ? CAMARA_LIVIANA_COWORK : CAMARA_LIVIANA;
  return originales.map((o, i) => {
    const capa = i === n - 1 ? capas.alta : i === 0 ? capas.baja : capas.media;
    return {
      scaleResolutionDownBy: Math.max(o.scaleResolutionDownBy ?? 1, lado / capa.alto),
      maxBitrate: Math.min(o.maxBitrate ?? capa.maxBitrate, capa.maxBitrate),
      maxFramerate: Math.min(o.maxFramerate ?? capa.maxFramerate, capa.maxFramerate),
    };
  });
}

/**
 * Los topes del perfil NORMAL en Cowork: la misma resolución de cada capa, a
 * 10 fps y con el bitrate bajado en proporción (ver CAMARA_COWORK). Nunca sube
 * nada: si una capa ya tenía menos, se queda con lo suyo.
 */
export function topesDeCowork(originales: TopeDeCodificacion[]): TopeDeCodificacion[] {
  const n = originales.length;
  return originales.map((o, i) => {
    const capa = i === n - 1 ? CAMARA_COWORK.alta : i === 0 ? CAMARA_COWORK.baja : CAMARA_COWORK.media;
    return {
      scaleResolutionDownBy: o.scaleResolutionDownBy,
      maxBitrate: Math.min(o.maxBitrate ?? capa.maxBitrate, capa.maxBitrate),
      maxFramerate: Math.min(o.maxFramerate ?? capa.maxFramerate, capa.maxFramerate),
    };
  });
}

/**
 * Escribe los topes sobre las codificaciones que devolvió `getParameters()`.
 * Devuelve si cambió algo: si no, no hace falta llamar a `setParameters` (cada
 * llamada le cuesta un ciclo al navegador, y esto corre cada minuto).
 */
export function escribirTopes(encodings: TopeDeCodificacion[], topes: TopeDeCodificacion[]): boolean {
  let cambio = false;
  encodings.forEach((e, i) => {
    const t = topes[i];
    if (!t) return;
    for (const k of ["scaleResolutionDownBy", "maxBitrate", "maxFramerate"] as const) {
      const quiere = t[k];
      const tiene = e[k];
      const igual = quiere === undefined ? tiene === undefined : tiene !== undefined && Math.abs(tiene - quiere) < 1e-6;
      if (igual) continue;
      cambio = true;
      if (quiere === undefined) delete e[k];
      else e[k] = quiere;
    }
  });
  return cambio;
}

// ── MEET Y LLAMADAS DE MAVEN: HD (Alvaro, 17/11/2026) ─────────────────────────
//
// Fuera de Cowork (meet_… y las llamadas del chat) la cámara parte en 1080p.
// useLiveKit baja temporalmente ese perfil si la subida limita el video de
// forma sostenida (lib/prioridadDeVoz.ts) o si la llamada usa un transporte
// restringido, y al volver la red estable deja los topes como estaban.
//
// En el TELÉFONO, nunca (Alvaro, 28/11/2026): calidad media, 720p y sin la capa
// de 1080p. Capturar y codificar 1080p calienta el teléfono y traba la llamada.
// La prioridad de la voz solo baja desde ahí y al recuperarse vuelve a 720p.
export function camaraEnHD(sala: string | null | undefined, telefono: boolean = esTelefono()): boolean {
  return !telefono && !!sala && !sala.startsWith("cowork_");
}
