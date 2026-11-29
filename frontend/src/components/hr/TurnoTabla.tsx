import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle, Bell, CalendarDays, ChevronDown, MonitorUp, ChevronLeft, ChevronRight, ClipboardList, Clock, DoorOpen, Loader2, RefreshCw, Search,
  UtensilsCrossed, Wifi, X,
} from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { UserAvatar } from "@/components/UserAvatar";
import { a12 } from "@/lib/horaBogota";
import { horaBogota } from "@/lib/llegadas";
import { hoyEnBogota } from "@/hooks/useHoyDelEquipo";
import { useTurnoTabla } from "@/hooks/useTurnoTabla";
import { horaEnTurno, useTurnosDeLaGente, useTurnosEmpresa } from "@/hooks/useTurnosEmpresa";
import { usePosicionesDeLaGente } from "@/hooks/useAreasEmpresa";
import { FiltroShift, SIN_FILTROS, type FiltrosShift, type OpcionFiltro } from "@/components/hr/FiltroShift";
import { useTurnoPersonas, type PersonaTurno } from "@/hooks/useTurnoPersonas";
import { claveDeEvento, leerHistorialHub, quienFue, type EventoHub, type HistorialHub, type ResumenHub } from "@/lib/historialHub";
import {
  jornadaDe, JORNADAS, minutosTrabajados, ordenarPorAtencion, peor, seccionDe, semanaDe, SITUACIONES, sumarDias,
  type Aviso, type Situacion, type FilaTurno, type Motivo, type Nivel, type Seccion, type TipoFranja,
} from "@/lib/turnoTabla";

// LA TABLA DEL TURNO — la primera pestaña de Argos (Alvaro, 25/11/2026): «poder
// ver esto fácil, al grano, echar el chequeo de los empleados… el equivalente a
// tener un supervisor de personas». Arriba, a quién mirar y por qué; debajo una
// fila por persona con las mismas cinco cosas: llegada/salida, comida, baño,
// avisos de Argos y conexión. Tocar la fila abre su expediente EN ESE DÍA.
//
// Estilo: el de Argos, sin colores nuevos. La cifra va en blanco y el nivel en un
// puntito al lado, siempre con texto que dice lo mismo (el color nunca es la única
// señal). Lo que va bien no lleva puntito.

type Tr = (k: TranslationKey, vars?: Record<string, string | number>) => string;
// La vista de un toque (Alvaro, 27/11/2026: «filtrar los que estuvieron, los que no,
// los que estuvieron mejor, los que estuvieron peor»).
type Filtro = "todos" | "activos" | "trabajaron" | "noVinieron" | "mejores" | "peores" | "tarde" | "ignoro";
/** No vino (turno terminado) o aún no llega (turno empezado). Sin contar cuentas
 *  sin uso ni a quien tiene el día libre: la tarjeta y la vista dicen lo mismo. */
const noHaVenido = (f: FilaTurno) => (f.noVino || (f.llegada == null && f.noLlegaMin != null)) && !f.inactivo && !f.diaLibre;

const VISTAS: Array<[Filtro, TranslationKey]> = [
  // Orden y vista de entrada (Alvaro, 27/11/2026): 1 Activos ahora, 2 Trabajaron, 3 Todos.
  ["activos", "hr.turno.v.activos"], ["trabajaron", "hr.turno.v.trabajaron"], ["todos", "hr.turno.v.todos"], ["noVinieron", "hr.turno.v.noVinieron"],
  ["mejores", "hr.turno.v.mejores"], ["peores", "hr.turno.v.peores"],
];

const PUNTO: Record<Nivel | "ahora", string> = {
  ok: "",
  ambar: "bg-warning",
  rojo: "bg-destructive",
  ahora: "bg-primary",
};

const hora = (msx: number | null | undefined) => (msx == null ? "—" : horaBogota(new Date(msx).toISOString()));
const horaCorta = (msx: number) => hora(msx).replace(/\s?(AM|PM)$/i, "");

/** Minutos que le tocaba trabajar ese día (largo del turno). */
const minutosTurno = (f: FilaTurno) => (f.turnoInicio != null && f.turnoFin != null ? Math.round((f.turnoFin - f.turnoInicio) / 60_000) : null);

function duracion(t: Tr, minutos: number): string {
  if (minutos < 60) return t("hr.turno.min", { n: minutos });
  if (minutos % 60 === 0) return t("hr.turno.horasRedondas", { h: minutos / 60 });
  return t("hr.turno.horas", { h: Math.floor(minutos / 60), m: String(minutos % 60).padStart(2, "0") });
}

/** La frase de Argos para un motivo. */
function frase(t: Tr, m: Motivo): string {
  switch (m.k) {
    case "noVino": return t("hr.turno.motivo.noVino");
    case "noLlega": return t("hr.turno.motivo.noLlega", { d: duracion(t, m.min) });
    case "seFue": return t("hr.turno.motivo.seFue", { d: duracion(t, m.min) });
    case "ignoro": return t(m.n === 1 ? "hr.turno.motivo.ignoro1" : "hr.turno.motivo.ignoro", { n: m.n });
    case "tarde": return t("hr.turno.motivo.tarde", { d: duracion(t, m.min) });
    case "pocoActivo": return t("hr.turno.motivo.pocoActivo", { n: m.pct });
    case "comida": return t("hr.turno.motivo.comida", { n: m.min });
    case "comidaHora": return t("hr.turno.motivo.comidaHora", { d: duracion(t, m.min) });
    case "bano": return t("hr.turno.motivo.bano", { n: m.min });
    case "avisos": return t("hr.turno.motivo.avisos", { n: m.n });
    case "cortes": return t("hr.turno.motivo.cortes", { n: m.n });
    case "sinMarca": return t("hr.turno.motivo.sinMarca");
    case "sinCierre": return t("hr.turno.motivo.sinCierre");
  }
}

function Punto({ nivel, etiqueta }: { nivel: Nivel | "ahora"; etiqueta?: string }) {
  if (nivel === "ok") return null;
  return <span className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${PUNTO[nivel]}`} aria-label={etiqueta} role={etiqueta ? "img" : undefined} />;
}

/** Una celda: dato arriba (blanco) y detalle abajo (gris), con el puntito al lado del detalle. */
function Celda({ arriba, abajo, nivel = "ok", tenue = false, completo = false }: { arriba: string; abajo?: string; nivel?: Nivel | "ahora"; tenue?: boolean; completo?: boolean }) {
  // `completo` (el detalle abierto, 27/11/2026): el texto se parte en líneas, nunca se corta.
  const corte = completo ? "break-words" : "truncate";
  return (
    <div className="min-w-0">
      <p className={`${corte} ${completo ? "text-base font-semibold" : "text-sm"} tabular-nums ${tenue ? "text-muted-foreground" : "text-foreground"}`}>{arriba}</p>
      {abajo && (
        <p className={`mt-1 flex items-start gap-1.5 text-[11px] leading-snug text-muted-foreground ${completo ? "" : "truncate"}`}>
          <span className="mt-1"><Punto nivel={nivel} /></span>
          <span className={corte}>{abajo}</span>
        </p>
      )}
    </div>
  );
}

/** UNA SOLA BARRA para todo Shift (Alvaro, 27/11/2026: «todas estas líneas tienen
 *  que tener la misma estética»): mismo alto, bordes, pista y colores. */
const PISTA = "relative h-2 overflow-hidden rounded-full bg-foreground/[0.06]";
const COLOR_FRANJA: Record<TipoFranja, string> = {
  // Un poco menos de brillo (Alvaro, 27/11/2026: «bájale un poquito el brillo»).
  trabajo: "bg-success/55",
  comida: "bg-[hsl(var(--chart-1)/0.65)]",
  bano: "bg-[hsl(var(--chart-5)/0.65)]",
  pausa: "bg-muted-foreground/20",
  sin_camara: "bg-warning/55",
  sin_pantalla: "bg-warning/55",
  corte: "bg-destructive/55",
};

/** Color del avance de hoy: los mismos de la franja (verde al día, ámbar atrás, rojo más de 1 h). */
const colorAvance = (falta: number) => (falta > 60 ? COLOR_FRANJA.corte : falta > 5 ? COLOR_FRANJA.sin_camara : COLOR_FRANJA.trabajo);

/** Fila cerrada (Alvaro, 27/11/2026: «¿para qué 2 líneas afuera?»): solo texto junto a la
 *  franja del día; la barra de avance vive adentro, al abrir a la persona. */
function AvanceTexto({ lleva, deberia, falta, problemas, t }: { lleva: number; deberia: number; falta: number; problemas: number; t: Tr }) {
  return (
    <div className="text-right">
      <p className="whitespace-nowrap text-sm tabular-nums text-foreground/90">{t("hr.turno.deHorasSolo", { a: duracion(t, lleva), b: duracion(t, deberia) })}</p>
      <p className="mt-0.5 flex items-center justify-end gap-1.5 whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">
        <span className={`h-1.5 w-1.5 rounded-full ${colorAvance(falta)}`} aria-hidden />
        {falta > 5 ? t("hr.turno.atras", { d: duracion(t, falta) }) : t("hr.turno.alDia")}
        {problemas > 0 && <span className="text-muted-foreground/70">· {t(problemas === 1 ? "hr.turno.problema1" : "hr.turno.problemas", { n: problemas })}</span>}
      </p>
    </div>
  );
}

/** El avance de hoy como indicador (27/11/2026): barrita de lo que lleva sobre lo
 *  que debería llevar y una pastilla de «X atrás» o «al día», más los problemas. */
function Avance({ lleva, deberia, falta, problemas, t }: { lleva: number; deberia: number; falta: number; problemas: number; t: Tr }) {
  const pct = deberia > 0 ? Math.min(100, (lleva / deberia) * 100) : 100;
  const atras = falta > 5;
  // Los MISMOS tonos de la franja de la izquierda (Alvaro, 27/11/2026: «tiene que ir
  // a la misma tonalidad»): verde de «Trabajando», ámbar de «Sin cámara o
  // pantalla» y rojo de «Sin internet», tomados de COLOR_FRANJA.
  const color = falta > 60 ? COLOR_FRANJA.corte : atras ? COLOR_FRANJA.sin_camara : COLOR_FRANJA.trabajo;
  // Misma forma que la franja del centro (Alvaro, 27/11/2026: «a la misma altura»):
  // la barra arriba, a la par de la franja, y debajo una sola línea con los datos.
  return (
    <div className="w-full">
      <div className={PISTA}>
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-2 text-[10px] tabular-nums">
        <span className="whitespace-nowrap text-foreground/80">{t("hr.turno.llevaDe", { a: duracion(t, lleva), b: duracion(t, deberia) })}</span>
        <span className="flex items-center gap-1.5 whitespace-nowrap text-muted-foreground">
          <span className={`h-1.5 w-1.5 rounded-full ${color}`} aria-hidden />
          {atras ? t("hr.turno.atras", { d: duracion(t, falta) }) : t("hr.turno.alDia")}
          {problemas > 0 && <span className="text-muted-foreground/70">· {t(problemas === 1 ? "hr.turno.problema1" : "hr.turno.problemas", { n: problemas })}</span>}
        </span>
      </div>
    </div>
  );
}

// ── Lo que dice cada celda ────────────────────────────────────────────────────

function celdaLlegada(t: Tr, f: FilaTurno): { arriba: string; abajo: string; nivel: Nivel | "ahora"; tenue: boolean } {
  if (f.empiezaLuego) return { arriba: t("hr.turno.empieza", { h: a12(f.entrada) ?? "" }), abajo: "", nivel: "ok", tenue: true };
  if (f.noVino) return { arriba: t("hr.turno.noVino"), abajo: t("hr.turno.debia", { h: a12(f.entrada) ?? "" }), nivel: "rojo", tenue: false };
  if (f.llegada == null && f.noLlegaMin != null) {
    return { arriba: t("hr.turno.noLlega"), abajo: t("hr.turno.haceMin", { d: duracion(t, f.noLlegaMin) }), nivel: f.nivelLlegada, tenue: false };
  }
  if (f.llegada == null) return { arriba: "—", abajo: "", nivel: "ok", tenue: true };
  // SIN HORARIO (27/11/2026): primera y última conexión, sin juzgar.
  if (f.sinHorario) {
    const ultima = f.franja.length ? Math.max(...f.franja.map((x) => x.fin)) : null;
    return {
      arriba: hora(f.llegada),
      abajo: f.activoAhora ? t("hr.turno.sinHorario.conectado") : ultima ? t("hr.turno.sinHorario.salio", { h: hora(ultima) }) : t("hr.turno.sinHorario.sin"),
      nivel: "ok", tenue: false,
    };
  }
  const arriba = hora(f.llegada);
  let abajo: string;
  let nivel: Nivel | "ahora" = "ok";
  if (f.antesMin != null && f.salidaAt != null) {
    abajo = t("hr.turno.seFueAntes", { h: hora(f.salidaAt), d: duracion(t, f.antesMin) });
    nivel = f.nivelLlegada;
  } else if (!f.enCurso && f.activoAhora && f.turnoFin != null && !f.empiezaLuego) {
    // Sigue conectado aunque su turno ya terminó (27/11/2026).
    abajo = t("hr.turno.sigueConectado", { h: hora(f.turnoFin) });
  } else if (f.enCurso) {
    abajo = f.tardeMin != null ? t("hr.turno.tardeEnTurno", { d: duracion(t, f.tardeMin) }) : t("hr.turno.enTurno");
    nivel = f.tardeMin != null ? f.nivelLlegada : "ok";
  } else if (f.salidaAt != null) {
    const cierre = f.cierre === "sistema" ? t("hr.turno.cerroSistema") : f.cierre === "olvido" ? t("hr.turno.olvidoCerrar") : "";
    abajo = [f.tardeMin != null ? t("hr.turno.tardeMin", { d: duracion(t, f.tardeMin) }) : null, t("hr.turno.salio", { h: hora(f.salidaAt) }), cierre || null]
      .filter(Boolean).join(" · ");
    nivel = f.nivelLlegada;
  } else {
    abajo = f.tardeMin != null ? t("hr.turno.tardeMin", { d: duracion(t, f.tardeMin) }) : "";
    nivel = f.nivelLlegada;
  }
  if (f.sinMarca) abajo = [abajo, t("hr.turno.soloMarca")].filter(Boolean).join(" · ");
  return { arriba, abajo, nivel, tenue: false };
}

function celdaComida(t: Tr, f: FilaTurno): { arriba: string; abajo: string; nivel: Nivel | "ahora"; tenue: boolean } {
  const tope = t("hr.turno.deTope", { a: duracion(t, f.comidaMin), b: duracion(t, f.comidaTope) });
  if (f.comidaAhora != null) {
    return { arriba: t("hr.turno.fueraDesde", { h: hora(f.comidaAhora) }), abajo: tope, nivel: f.nivelComida === "ok" ? "ahora" : f.nivelComida, tenue: false };
  }
  if (!f.comida.length) {
    if (f.empiezaLuego) return { arriba: "", abajo: "", nivel: "ok", tenue: true };
    if (f.comidaTope === 0) return { arriba: t("hr.turno.sinPlanComida"), abajo: "", nivel: "ok", tenue: true };
    return { arriba: f.enCurso ? t("hr.turno.aunNo") : t("hr.turno.sinRegistro"), abajo: "", nivel: "ok", tenue: true };
  }
  const rangos = f.comida.map((c) => `${horaCorta(c.inicio)}–${c.fin != null ? hora(c.fin) : "…"}`);
  const arriba = rangos.length <= 2 ? rangos.join(", ") : `${horaCorta(f.comida[0].inicio)} … ${hora(f.comida[f.comida.length - 1].fin ?? f.comida[f.comida.length - 1].inicio)}`;
  const fuera = f.comidaFueraHoraMin ? ` · ${t("hr.turno.fueraDeHora", { d: duracion(t, f.comidaFueraHoraMin) })}` : "";
  const abajo = (rangos.length > 2 ? `${t("hr.turno.salidas", { n: rangos.length })} · ${tope}` : tope) + fuera;
  return { arriba, abajo, nivel: f.comidaFueraHoraMin ? peor(f.nivelComida, "ambar") : f.nivelComida, tenue: false };
}

function celdaBano(t: Tr, f: FilaTurno): { arriba: string; abajo: string; nivel: Nivel | "ahora"; tenue: boolean } {
  if (f.empiezaLuego) return { arriba: "", abajo: "", nivel: "ok", tenue: true };
  if (f.banoAhora != null) return { arriba: t("hr.turno.enBano"), abajo: t("hr.turno.deTope", { a: duracion(t, f.banoMin), b: duracion(t, f.banoTope) }), nivel: f.nivelBano === "ok" ? "ahora" : f.nivelBano, tenue: false };
  if (!f.banos) return { arriba: "0", abajo: "", nivel: "ok", tenue: true };
  return {
    arriba: t(f.banos === 1 ? "hr.turno.idas1" : "hr.turno.idas", { n: f.banos }),
    abajo: t("hr.turno.deTope", { a: duracion(t, f.banoMin), b: duracion(t, f.banoTope) }),
    nivel: f.nivelBano,
    tenue: false,
  };
}

/** POR QUÉ FUE EL AVISO (Alvaro, 27/11/2026: «la parte roja, ¿por qué fue?»). */
const MOTIVO_AVISO: Record<string, TranslationKey> = {
  camara_apagada: "hr.estado.llamado.camara_apagada", sin_pantalla: "hr.estado.llamado.sin_pantalla", fuera_cuadro: "hr.estado.llamado.fuera_cuadro",
};

function celdaAvisos(t: Tr, f: FilaTurno): { arriba: string; abajo: string; nivel: Nivel | "ahora"; tenue: boolean } {
  if (f.empiezaLuego) return { arriba: "", abajo: "", nivel: "ok", tenue: true };
  if (f.avisoAbierto) {
    return { arriba: String(f.avisos), abajo: t("hr.turno.avisandoAhora", { que: t(tipoAviso(f.avisoAbierto)) }), nivel: f.nivelAvisos === "ok" ? "ahora" : f.nivelAvisos, tenue: false };
  }
  if (!f.avisos) return { arriba: "0", abajo: "", nivel: "ok", tenue: true };
  // EL MISMO TEXTO QUE LA LÍNEA DEL AVISO (Alvaro, 27/11/2026: «1 · fixed them all
  // no tiene sentido»): con uno, qué fue y cómo terminó; con varios, cuántos de
  // cada cosa, cuántos corrigió y cuántos no.
  const det = f.avisosDet ?? [];
  if (det.length === 1 && det[0].tipo) {
    const a = det[0];
    const partes = [MOTIVO_AVISO[a.tipo] ? t(MOTIVO_AVISO[a.tipo]) : t("hr.turno.franja.aviso"), corrigioAviso(t, a, f.enCurso)];
    if (a.escalado) partes.push(t("hr.turno.paso.escalado"));
    return { arriba: "1", abajo: partes.join(" · "), nivel: f.nivelAvisos, tenue: false };
  }
  const corregidos = det.filter((a) => a.cerradoAt != null).length;
  const sinCorregir = det.length - corregidos;
  const partes = [Object.entries(f.avisosPorTipo).sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `${n} ${MOTIVO_AVISO[k] ? t(MOTIVO_AVISO[k]) : t(tipoAviso(k))}`).join(", ")];
  if (corregidos) partes.push(t("hr.turno.avisos.corregidos", { n: corregidos }));
  if (sinCorregir) partes.push(t(f.enCurso ? "hr.turno.avisos.abiertos" : "hr.turno.avisos.sinCorregir", { n: sinCorregir }));
  if (f.ignorados > 0) partes.push(t("hr.turno.ignorados", { n: f.ignorados }));
  return { arriba: String(f.avisos), abajo: partes.filter(Boolean).join(" · "), nivel: f.nivelAvisos, tenue: false };
}

function tipoAviso(tipo: string): TranslationKey {
  return tipo === "camara_apagada" ? "hr.turno.aviso.camara" : tipo === "sin_pantalla" ? "hr.turno.aviso.pantalla" : tipo === "fuera_cuadro" ? "hr.turno.aviso.cuadro" : "hr.turno.aviso.otro";
}

function resumenTipos(t: Tr, tipos: Record<string, number>): string {
  return Object.entries(tipos).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${t(tipoAviso(k))} ${n}`).join(" · ");
}

/** La fila «Hub» del detalle (solo supervisores): salidas, pantalla, cámara, fallas. */
function celdaHub(t: Tr, r: ResumenHub): { arriba: string; abajo: string; nivel: Nivel | "ahora"; tenue: boolean } {
  const propio = r.salidasPropias + r.pantallaQuitada + r.camaraApagada;
  const fallas = r.salidasFalla + r.pantallaFalla;
  if (!propio && !fallas) return { arriba: t("hr.turno.hub.sinNada"), abajo: "", nivel: "ok", tenue: true };
  const partes = [
    r.pantallaQuitada ? t("hr.turno.hub.pantalla", { n: r.pantallaQuitada }) : null,
    r.camaraApagada ? t("hr.turno.hub.camara", { n: r.camaraApagada }) : null,
    fallas ? t("hr.turno.hub.fallas", { n: fallas }) : null,
  ].filter(Boolean) as string[];
  return { arriba: t(r.salidasPropias === 1 ? "hr.turno.hub.salio1" : "hr.turno.hub.salio", { n: r.salidasPropias }), abajo: partes.join(" · "), nivel: propio > 0 ? "ambar" : "ok", tenue: false };
}

function celdaConexion(t: Tr, f: FilaTurno): { arriba: string; abajo: string; nivel: Nivel | "ahora"; tenue: boolean } {
  if (f.empiezaLuego || (f.conectadoMin === 0 && f.cortes === 0)) return { arriba: f.empiezaLuego ? "" : "—", abajo: "", nivel: "ok", tenue: true };
  const arriba = f.enCurso ? t("hr.turno.hastaAhora", { d: duracion(t, f.conectadoMin) }) : duracion(t, f.conectadoMin);
  const activo = f.conectadoMin > 0 ? Math.round((f.activoMin / f.conectadoMin) * 100) : 0;
  const partes = [t("hr.turno.activo", { n: activo })];
  partes.push(f.cortes ? t(f.cortes === 1 ? "hr.turno.corte1" : "hr.turno.cortes", { n: f.cortes, m: f.cortesMin }) : t("hr.turno.sinCortes"));
  return { arriba, abajo: partes.join(" · "), nivel: f.nivelConexion, tenue: false };
}

// ── La pantalla ───────────────────────────────────────────────────────────────

// ── La franja del día (27/11/2026) ───────────────────────────────────────────
// Los colores son los de Maven: trabajo en gris claro, comida y baño en el color
// principal, sin cámara o pantalla en ámbar y los cortes de internet en rojo.
const ORDEN_LEYENDA: Array<[TipoFranja, TranslationKey]> = [
  ["trabajo", "hr.turno.franja.trabajo"], ["comida", "hr.turno.franja.comida"], ["bano", "hr.turno.franja.bano"],
  ["sin_camara", "hr.turno.franja.sinCamara"], ["corte", "hr.turno.franja.corte"],
];

const ETIQUETA_FRANJA: Record<TipoFranja, TranslationKey> = {
  trabajo: "hr.turno.franja.trabajo", comida: "hr.turno.franja.comida", bano: "hr.turno.franja.bano",
  pausa: "hr.turno.franja.pausa", sin_camara: "hr.turno.franja.sinCamara", sin_pantalla: "hr.turno.franja.sinCamara", corte: "hr.turno.franja.corte",
};

function Franja({ f, t, ahora }: { f: FilaTurno; t: Tr; ahora: number }) {
  // ETIQUETA AL INSTANTE (Alvaro, 27/11/2026: «sale un signo de interrogación y al
  // rato la información; quiero algo más rápido»): nada de `title` del navegador.
  const [tip, setTip] = useState<{ x: string; texto: string } | null>(null);
  const tramos = f.franja;
  if (!tramos.length && f.turnoInicio == null) return null;
  const desde = Math.min(f.turnoInicio ?? Infinity, ...tramos.map((x) => x.inicio));
  const hasta = Math.max(f.turnoFin ?? -Infinity, ...tramos.map((x) => x.fin));
  if (!Number.isFinite(desde) || !Number.isFinite(hasta) || hasta <= desde) return null;
  const pos = (ms: number) => `${((ms - desde) / (hasta - desde)) * 100}%`;
  const ancho = (a: number, b: number) => `${Math.max(0.3, ((b - a) / (hasta - desde)) * 100)}%`;
  // Primero el trabajo y los estados; encima, las pausas (comida y baño).
  const capas = [...tramos.filter((x) => x.tipo !== "comida" && x.tipo !== "bano"), ...tramos.filter((x) => x.tipo === "comida" || x.tipo === "bano")];
  const avisos = f.avisosDet?.length ? f.avisosDet : f.marcasAviso.map((at): Aviso => ({ tipo: "", at, escalado: false, cerrado: false }));
  const mostrar = (x: string, texto: string) => setTip({ x, texto });
  return (
    <div className="relative" onMouseLeave={() => setTip(null)}>
      {tip && (
        <span className="pointer-events-none absolute bottom-full z-30 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-border/60 bg-popover px-2.5 py-1.5 text-xs font-medium text-popover-foreground shadow-lg"
          style={{ left: tip.x }}>
          {tip.texto}
        </span>
      )}
      <div className={PISTA}>
        {f.turnoInicio != null && f.turnoFin != null && (
          <div className="absolute inset-y-0 rounded-full border border-border/60" style={{ left: pos(f.turnoInicio), width: ancho(f.turnoInicio, f.turnoFin) }} />
        )}
        {capas.map((x, i) => {
          const centro = pos((x.inicio + x.fin) / 2);
          const texto = `${t(ETIQUETA_FRANJA[x.tipo])} · ${horaCorta(x.inicio)} – ${hora(x.fin)} · ${duracion(t, Math.max(1, Math.round((x.fin - x.inicio) / 60_000)))}`;
          return <div key={i} onMouseEnter={() => mostrar(centro, texto)}
            className={`absolute inset-y-0 ${COLOR_FRANJA[x.tipo]}`} style={{ left: pos(x.inicio), width: ancho(x.inicio, x.fin) }} />;
        })}
        {avisos.map((a, i) => {
          const texto = [`${motivoAviso(t, a)} · ${hora(a.at)}`, corrigioAviso(t, a, f.enCurso)].filter(Boolean).join(" · ");
          return <div key={`a${i}`} onMouseEnter={() => mostrar(pos(a.at), texto)}
            className="absolute -inset-y-0.5 w-1.5 rounded-full bg-destructive" style={{ left: pos(a.at) }} />;
        })}
        {/* Lo que falta del turno, más tenue, y la marca de «ahora» (27/11/2026). */}
        {f.enCurso && ahora < hasta && (
          <>
            <div className="pointer-events-none absolute inset-y-0 right-0 bg-background/40" style={{ left: pos(ahora) }} />
            <div className="pointer-events-none absolute -inset-y-0.5 w-0.5 rounded-full bg-foreground" style={{ left: pos(ahora) }} />
          </>
        )}
      </div>
      <div className="mt-0.5 flex justify-between text-[10px] tabular-nums text-muted-foreground/70">
        <span>{hora(desde)}</span>
        <span>{f.marcasAviso.length ? t(f.marcasAviso.length === 1 ? "hr.turno.franja.aviso1" : "hr.turno.franja.avisos", { n: f.marcasAviso.length }) : ""}</span>
        <span>{hora(hasta)}</span>
      </div>
    </div>
  );
}

// ── LO QUE PASÓ, PEDAZO POR PEDAZO (Alvaro, 27/11/2026) ─────────────────────
// «Miro la raya… mi expectativa sería saber la parte azul qué pasó, la parte roja
// qué pasó». Al abrir a la persona: la misma raya y, debajo, una línea por cada
// pedazo de color, con su hora y cuánto duró. Pasar el mouse por una línea
// ilumina su pedazo en la raya, y al revés.
type TipoEvento = Exclude<TipoFranja, "trabajo" | "sin_pantalla"> | "aviso" | "hub";
export interface Evento { tipo: TipoEvento; inicio: number; fin: number; aviso?: Aviso; hub?: EventoHub }

const COLOR_EVENTO: Record<TipoEvento, string> = {
  comida: COLOR_FRANJA.comida, bano: COLOR_FRANJA.bano, pausa: "bg-muted-foreground/40",
  sin_camara: COLOR_FRANJA.sin_camara, corte: COLOR_FRANJA.corte, aviso: "bg-destructive", hub: "bg-[hsl(var(--chart-2)/0.85)]",
};
const ETIQUETA_EVENTO: Record<TipoEvento, TranslationKey> = {
  comida: "hr.turno.franja.comida", bano: "hr.turno.franja.bano", pausa: "hr.turno.franja.pausa",
  sin_camara: "hr.turno.franja.sinCamara", corte: "hr.turno.franja.corte", aviso: "hr.turno.franja.aviso", hub: "hr.turno.franja.hub",
};

/** Los pedazos que no son trabajo, juntando los seguidos del mismo tipo (menos de
 *  1 min entre uno y otro). Sin cámara/pantalla y pausas de menos de 1 min no
 *  salen (la gracia los cubre); comida, baño y cortes salen siempre. */
export function eventosDelDia(f: FilaTurno, hub: EventoHub[] = []): Evento[] {
  const piezas = f.franja
    .filter((x) => x.tipo !== "trabajo")
    .map((x) => ({ tipo: (x.tipo === "sin_pantalla" ? "sin_camara" : x.tipo) as TipoEvento, inicio: x.inicio, fin: x.fin }))
    .sort((a, b) => a.inicio - b.inicio);
  const juntos: Evento[] = [];
  for (const x of piezas) {
    const prev = [...juntos].reverse().find((y) => y.tipo === x.tipo);
    if (prev && x.inicio - prev.fin < 60_000) { prev.fin = Math.max(prev.fin, x.fin); continue; }
    juntos.push({ ...x });
  }
  // Cowork marca la «pausa» y además la comida o el baño: si la pausa cae sobre
  // una comida o un baño, es la misma cosa y no se repite.
  const salidas = juntos.filter((x) => x.tipo === "comida" || x.tipo === "bano");
  const repetida = (x: Evento) => x.tipo === "pausa" && salidas.some((y) => Math.min(x.fin, y.fin) - Math.max(x.inicio, y.inicio) >= (x.fin - x.inicio) / 2);
  const largos = juntos.filter((x) => !repetida(x) && (x.tipo === "comida" || x.tipo === "bano" || x.tipo === "corte" || x.fin - x.inicio >= 60_000));
  const avisos = (f.avisosDet?.length ? f.avisosDet : f.marcasAviso.map((at): Aviso => ({ tipo: "", at, escalado: false, cerrado: false })))
    .map((a): Evento => ({ tipo: "aviso", inicio: a.at, fin: a.at, aviso: a }));
  // LO DEL HUB (Alvaro, 27/11/2026: «Hub history» pasa a Shift): cuando el
  // supervisor quitó la pantalla, apagó la cámara o salió del Hub, con quién fue.
  // Al salir del Hub se cortan también la pantalla y la cámara en el mismo minuto:
  // eso es UNA cosa, no tres (27/11/2026). Queda la salida; lo demás de ese minuto se
  // junta en ella. Y dos cortes iguales seguidos (menos de 1 min) son uno.
  // Solo lo de ESTE turno (1 h antes a 3 h después), no la cola del de anoche.
  const enTurno = (ms: number) => f.turnoInicio == null || f.turnoFin == null || (ms >= f.turnoInicio - 3_600_000 && ms <= f.turnoFin + 3 * 3_600_000);
  const malos = hub.filter((e) => quienFue(e) !== "bien" && enTurno(e.creado)).sort((a, b) => a.creado - b.creado);
  const salidasHub = malos.filter((e) => e.tipo === "hub");
  const desHub: Evento[] = [];
  for (const e of malos) {
    if (e.tipo !== "hub" && salidasHub.some((x) => Math.abs(x.creado - e.creado) < 90_000)) continue;
    const prev = desHub[desHub.length - 1]?.hub;
    if (prev && prev.tipo === e.tipo && e.creado - prev.creado < 60_000) continue;
    desHub.push({ tipo: "hub", inicio: e.creado, fin: e.creado, hub: e });
  }
  return [...largos, ...avisos, ...desHub].sort((a, b) => a.inicio - b.inicio);
}

export function motivoAviso(t: Tr, a: Aviso | undefined): string {
  const k = a ? MOTIVO_AVISO[a.tipo] : undefined;
  return k ? t("hr.turno.paso.avisoDe", { m: t(k) }) : t("hr.turno.franja.aviso");
}
/** «lo corrigió en 40 s» / «en 2 min» / «no lo corrigió» / «sigue». */
export function corrigioAviso(t: Tr, a: Aviso | undefined, enCurso: boolean): string {
  if (!a || !a.tipo) return "";
  if (a.cerradoAt != null) {
    const seg = Math.max(1, Math.round((a.cerradoAt - a.at) / 1000));
    return t("hr.turno.paso.corrigio", { d: seg < 60 ? t("hr.turno.paso.seg", { n: seg }) : duracion(t, Math.round(seg / 60)) });
  }
  return t(enCurso ? "hr.turno.paso.sigue" : "hr.turno.paso.noCorrigio");
}

const QUIEN_HUB: Record<string, TranslationKey> = {
  proposito: "hr.hubHist.quien.proposito", falla: "hr.hubHist.quien.falla", dudoso: "hr.hubHist.quien.dudoso",
};
/** El historial del Hub de un día (los supervisores). Sin permiso o con fallo: null
 *  (no se muestra nada, nunca «sin movimientos»). */
export function useHubDelDia(dia: string) {
  return useQuery<HistorialHub | null>({
    queryKey: ["argos-hub-historial", dia],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as unknown as { rpc: (f: string, a: unknown) => Promise<{ data: unknown; error: unknown }> })
        .rpc("hub_historial", { _desde: dia });
      if (error) return null;
      try { return leerHistorialHub(data); } catch { return null; }
    },
  });
}

/** `detalle`: en la ficha cada línea se abre y muestra más (lo que dijo Argos, la
 *  prueba). En Shift va sin detalle: la línea ya dice qué fue y cuánto duró. */
export function LoQuePaso({ f, t, ahora, detalle, hub = [], sinTitulo = false }: { f: FilaTurno; t: Tr; ahora: number; detalle?: (ev: Evento) => ReactNode; hub?: EventoHub[]; sinTitulo?: boolean }) {
  const [foco, setFoco] = useState<number | null>(null);
  const [abierto, setAbierto] = useState<number | null>(null);
  const eventos = useMemo(() => eventosDelDia(f, hub), [f, hub]);
  const tramos = f.franja;
  const desde = Math.min(f.turnoInicio ?? Infinity, ...tramos.map((x) => x.inicio));
  const hasta = Math.max(f.turnoFin ?? -Infinity, ...tramos.map((x) => x.fin));
  if (!Number.isFinite(desde) || !Number.isFinite(hasta) || hasta <= desde) return null;
  const pos = (msx: number) => `${((msx - desde) / (hasta - desde)) * 100}%`;
  const ancho = (a: number, b: number) => `${Math.max(0.6, ((b - a) / (hasta - desde)) * 100)}%`;
  const apagado = (i: number) => (foco != null && foco !== i ? "opacity-25" : "");
  const trabajo = tramos.filter((x) => x.tipo === "trabajo");
  return (
    <div className="px-4 py-4">
      {!sinTitulo && <p className="mb-3 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t("hr.turno.paso.titulo")}</p>}
      {/* La raya, más alta, con cada pedazo numerado por su línea de abajo. */}
      <div className="relative h-3 overflow-hidden rounded-full bg-foreground/[0.06]" onMouseLeave={() => setFoco(null)}>
        {trabajo.map((x, i) => (
          <div key={`t${i}`} className={`absolute inset-y-0 ${COLOR_FRANJA.trabajo} transition-opacity ${foco != null ? "opacity-25" : ""}`}
            style={{ left: pos(x.inicio), width: ancho(x.inicio, x.fin) }} />
        ))}
        {eventos.map((x, i) => (
          <div key={i} onMouseEnter={() => setFoco(i)}
            title={`${x.tipo === "aviso" ? motivoAviso(t, x.aviso) : x.hub ? t(claveDeEvento(x.hub)) : t(ETIQUETA_EVENTO[x.tipo])} · ${x.inicio === x.fin ? hora(x.inicio) : `${horaCorta(x.inicio)} – ${hora(x.fin)}`}`}
            className={`absolute inset-y-0 cursor-help transition-opacity ${COLOR_EVENTO[x.tipo]} ${x.inicio === x.fin ? "w-1 rounded-full" : ""} ${apagado(i)} ${foco === i ? "ring-2 ring-foreground/70" : ""}`}
            style={{ left: pos(x.inicio), ...(x.inicio === x.fin ? {} : { width: ancho(x.inicio, x.fin) }) }} />
        ))}
        {f.enCurso && ahora < hasta && (
          <>
            <div className="absolute inset-y-0 right-0 bg-background/40" style={{ left: pos(ahora) }} />
            <div className="absolute inset-y-0 w-0.5 rounded-full bg-foreground" style={{ left: pos(ahora) }} />
          </>
        )}
      </div>
      <div className="mt-1 flex justify-between text-[10px] tabular-nums text-muted-foreground/70">
        <span>{hora(desde)}</span><span>{hora(hasta)}</span>
      </div>

      {eventos.length === 0 ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <span className={`h-2.5 w-2.5 rounded-sm ${COLOR_FRANJA.trabajo}`} aria-hidden />{t("hr.turno.paso.nada")}
        </p>
      ) : (
        <ul className="mt-3 flex flex-col" onMouseLeave={() => setFoco(null)}>
          {eventos.map((x, i) => {
            const min = Math.max(1, Math.round((x.fin - x.inicio) / 60_000));
            const puntual = x.tipo === "aviso" || x.tipo === "hub";
            const sigue = f.enCurso && !puntual && ahora - x.fin < 90_000;
            const derecha = x.tipo === "aviso"
              ? [corrigioAviso(t, x.aviso, f.enCurso), x.aviso?.escalado ? t("hr.turno.paso.escalado") : ""].filter(Boolean).join(" · ")
              : x.hub ? t(QUIEN_HUB[quienFue(x.hub)] ?? "hr.hubHist.quien.dudoso")
              : sigue ? t("hr.turno.paso.enCurso", { d: duracion(t, min) }) : duracion(t, min);
            const cuando = puntual ? hora(x.inicio) : `${horaCorta(x.inicio)} – ${hora(x.fin)}`;
            const que = x.tipo === "aviso" ? motivoAviso(t, x.aviso) : x.hub ? `${t("hr.turno.franja.hub")}: ${t(claveDeEvento(x.hub)).toLocaleLowerCase()}` : t(ETIQUETA_EVENTO[x.tipo]);
            const flecha = detalle ? <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${abierto === i ? "rotate-180" : ""}`} aria-hidden /> : null;
            // EN EL CELULAR (Alvaro, 27/11/2026: «estética en el teléfono»): qué fue
            // arriba, entero; la hora y el resultado debajo, chiquito. Desde sm, 4 columnas.
            const contenido = (
              <>
                <span className={`mt-1.5 h-2.5 w-2.5 self-start rounded-sm sm:mt-0 sm:self-center ${COLOR_EVENTO[x.tipo]}`} aria-hidden />
                <span className="hidden tabular-nums text-muted-foreground sm:block">{cuando}</span>
                <span className="min-w-0">
                  <span className="block font-medium leading-snug sm:truncate">{que}</span>
                  <span className="block text-xs tabular-nums text-muted-foreground sm:hidden">{[cuando, derecha].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="flex items-center justify-end gap-1.5 text-right tabular-nums text-muted-foreground">
                  <span className="hidden sm:inline">{derecha}</span>
                  {flecha}
                </span>
              </>
            );
            const fila = "grid w-full grid-cols-[0.75rem_1fr_auto] items-center gap-x-3 gap-y-0.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors sm:grid-cols-[0.75rem_7.5rem_1fr_auto]";
            return (
              <li key={i} onMouseEnter={() => setFoco(i)}>
                {detalle ? (
                  <button type="button" aria-expanded={abierto === i} onClick={() => setAbierto(abierto === i ? null : i)}
                    className={`${fila} ${foco === i || abierto === i ? "bg-foreground/[0.06]" : ""} hover:bg-foreground/[0.06]`}>
                    {contenido}
                  </button>
                ) : (
                  <div className={`${fila} ${foco === i ? "bg-foreground/[0.06]" : ""}`}>{contenido}</div>
                )}
                {detalle && abierto === i && (
                  <div className="mb-2 ml-6 mt-1 rounded-xl border border-border/40 bg-background/40 p-3">{detalle(x)}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const TITULO_SECCION: Record<Seccion, TranslationKey> = {
  mirar: "hr.turno.sec.mirar",
  ojo: "hr.turno.sec.ojo",
  bien: "hr.turno.sec.bien",
  luego: "hr.turno.sec.luego",
  inactivos: "hr.turno.sec.inactivos",
  noVinieron: "hr.turno.sec.noVinieron",
  libres: "hr.turno.sec.libres",
};

/** Cómo va: lo que ya pasó del turno sin su comida y baño permitidos, lo que lleva de
 *  verdad y cuánto va atrás (Alvaro, 27/11/2026). */
function marchaDe(f: FilaTurno, calculadoAt: number) {
  if (f.turnoInicio == null) return null;
  const pasados = Math.max(0, Math.round((Math.min(calculadoAt, f.turnoFin ?? calculadoAt) - f.turnoInicio) / 60_000));
  const deberia = Math.max(0, pasados - Math.min(f.comidaMin, f.comidaTope) - Math.min(f.banoMin, f.banoTope));
  const lleva = minutosTrabajados(f);
  return { deberia, lleva, falta: Math.max(0, deberia - lleva) };
}

/** EL RESUMEN DEL TURNO (Alvaro, 28/11/2026: «una vez uno le da clic al empleado desde
 *  Shift, que te lleve a la plantilla del empleado… caer en lo del 100 %»): el avance
 *  y los cinco renglones. Antes era el desplegable de Shift; ahora es la primera
 *  pestaña de la ficha. */
export function ResumenDelTurno({ f, t, calculadoAt, hub }: { f: FilaTurno; t: Tr; calculadoAt: number; hub?: ResumenHub }) {
  const ll = celdaLlegada(t, f);
  return (
      <div className="divide-y divide-border/40 rounded-2xl border border-border/40 bg-card/30">
        {(() => {
          const m = f.enCurso ? marchaDe(f, calculadoAt) : null;
          const pct = m ? (m.deberia > 0 ? Math.min(1, m.lleva / m.deberia) : 1) : Math.min(1, ((): number => { const mt = minutosTurno(f); return mt ? minutosTrabajados(f) / mt : 0; })());
          return (
            // VISUAL (Alvaro, 27/11/2026: «puro texto»): el % grande; la barra y, debajo,
            // a sus lados, lo que lleva y lo que debería llevar; la pastilla aparte.
            <div className="flex items-center gap-5 px-4 py-4">
              <div className="w-24 shrink-0">
                <p className="font-display text-4xl font-bold tabular-nums leading-none tracking-tight">{Math.round(pct * 100)}%</p>
                <p className="mt-1 text-[11px] text-muted-foreground">{t(m ? "hr.turno.lista.avanceHoy" : "hr.turno.lista.turno")}</p>
              </div>
              <div className="min-w-0 flex-1">
                <div className={PISTA}>
                  <div className={`h-full rounded-full ${m ? colorAvance(m.falta) : COLOR_FRANJA.trabajo}`} style={{ width: `${pct * 100}%` }} />
                </div>
                <div className="mt-2 flex items-start justify-between gap-3 text-xs tabular-nums">
                  <span><span className="block text-[11px] text-muted-foreground">{t("hr.turno.v2.lleva")}</span><span className="font-semibold">{duracion(t, m ? m.lleva : minutosTrabajados(f))}</span></span>
                  <span className="text-right"><span className="block text-[11px] text-muted-foreground">{t(m ? "hr.turno.v2.deberia" : "hr.turno.v2.turno")}</span><span className="font-semibold">{duracion(t, m ? m.deberia : (minutosTurno(f) ?? 0))}</span></span>
                </div>
              </div>
              {m && (
                <span className="hidden shrink-0 items-center gap-2 rounded-full border border-border/50 bg-foreground/[0.04] px-3 py-1.5 text-xs font-medium tabular-nums sm:inline-flex">
                  <span className={`h-2 w-2 rounded-full ${colorAvance(m.falta)}`} aria-hidden />
                  {m.falta > 5 ? t("hr.turno.atras", { d: duracion(t, m.falta) }) : t("hr.turno.alDia")}
                </span>
              )}
            </div>
          );
        })()}
        {/* «Lo que pasó» completo vive en la ficha, no aquí (Alvaro, 27/11/2026: «no vamos
            a tener un preview y luego entrar ya todo en el perfil»). Aquí, el resumen. */}
        {([
          [Clock, t("hr.turno.col.llegada"), ll],
          [UtensilsCrossed, t("hr.turno.col.comida"), celdaComida(t, f)],
          [DoorOpen, t("hr.turno.col.bano"), celdaBano(t, f)],
          [Bell, t("hr.turno.col.avisos"), celdaAvisos(t, f)],
          [Wifi, t("hr.turno.col.conexion"), celdaConexion(t, f)],
          ...(hub ? [[MonitorUp, t("hr.turno.col.hub"), celdaHub(t, hub)] as [typeof Clock, string, ReturnType<typeof celdaLlegada>]] : []),
        ] as Array<[typeof Clock, string, ReturnType<typeof celdaLlegada>]>).map(([Icono, etq, x]) => (
          <div key={etq} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
            <span className="flex w-40 shrink-0 items-center gap-2 text-sm text-muted-foreground"><Icono className="h-4 w-4" />{etq}</span>
            <span className={`text-sm font-medium tabular-nums ${x.tenue ? "text-muted-foreground" : "text-foreground"}`}>{x.arriba || "—"}</span>
            {x.abajo && (
              <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <Punto nivel={x.nivel} />{x.abajo}
              </span>
            )}
          </div>
        ))}
      </div>
  );
}

export function TurnoTabla() {
  const { t, language } = useLanguage();
  const navegar = useNavigate();
  const [params, setParams] = useSearchParams();
  const hoy = hoyEnBogota();
  const diaURL = params.get("dia");
  const dia = diaURL && /^\d{4}-\d{2}-\d{2}$/.test(diaURL) && diaURL <= hoy ? diaURL : hoy;
  const esHoy = dia === hoy;
  const irA = (d: string) => setParams((prev) => { const n = new URLSearchParams(prev); n.set("t", "turno"); if (d === hoy) n.delete("dia"); else n.set("dia", d); return n; }, { replace: true });

  const q = useTurnoTabla(dia, esHoy);
  // La tira de días: el día elegido queda a la vista (en el teléfono se desliza).
  const tiraDias = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tira = tiraDias.current;
    const boton = tira?.querySelector<HTMLElement>(`[data-dia="${dia}"]`);
    if (!tira || !boton || tira.scrollWidth <= tira.clientWidth) return;
    tira.scrollLeft = boton.offsetLeft - (tira.clientWidth - boton.offsetWidth) / 2;
  }, [dia]);
  const qc = useQueryClient();
  const { toast } = useToast();
  const [guardandoLibre, setGuardandoLibre] = useState<string | null>(null);
  // DÍA LIBRE (27/11/2026): marcarlo o quitarlo desde la fila. Solo deja quien ya
  // puede editar el horario de esa persona (lo decide la base).
  const cambiarLibre = async (f: FilaTurno, libre: boolean) => {
    setGuardandoLibre(f.userId);
    const tabla = (supabase as unknown as { from: (x: string) => any }).from("argos_dia_libre"); // eslint-disable-line @typescript-eslint/no-explicit-any
    const { error } = libre
      ? await tabla.insert({ user_id: f.userId, dia })
      : await tabla.delete().eq("user_id", f.userId).eq("dia", dia);
    setGuardandoLibre(null);
    if (error) {
      toast({ title: t("hr.turno.libre.fallo"), description: error.message, variant: "destructive" });
      return;
    }
    void qc.invalidateQueries({ queryKey: ["argos-turno-tabla", dia] });
  };
  const [filtro, setFiltro] = useState<Filtro>(esHoy ? "activos" : "trabajaron");
  // «Activos ahora» solo existe hoy: en otro día se cae a «Trabajaron», y al volver a hoy, a «Activos ahora».
  useEffect(() => {
    setFiltro((f) => (!esHoy && f === "activos" ? "trabajaron" : f));
  }, [esHoy]);
  // El turno elegido: el id de un turno de la empresa (o «am/pm/madrugada» si la
  // lista de la empresa no carga).
  const [turno, setTurno] = useState<string | null>(null);
  const [buscar, setBuscar] = useState("");
  const [calAbierto, setCalAbierto] = useState(false);
  const [abiertoId, setAbiertoId] = useState<string | null>(null);

  const locale = language === "es" ? "es-CO" : language;
  const fmtDia = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00-05:00`).toLocaleDateString(locale, { timeZone: "America/Bogota", ...o });

  const filas = useMemo(() => q.data?.filas ?? [], [q.data]);
  // LOS TURNOS DE LA EMPRESA (27/11/2026): los botones salen de la lista de la
  // empresa (Ajustes → Empresa). Cada persona va en el suyo, o en el de su puesto,
  // o en el que contiene su hora de entrada. Sin lista: AM / PM / Madrugada por hora.
  const turnosEmp = useTurnosEmpresa();
  const catalogo = useMemo(() => (turnosEmp.data?.turnos ?? []).filter((x) => x.activa), [turnosEmp.data]);
  const turnosGente = useTurnosDeLaGente(useMemo(() => filas.map((f) => f.userId), [filas]));
  const opcionesTurno: Array<[string, string]> = catalogo.length
    ? catalogo.map((x) => [x.id, x.nombre])
    : JORNADAS.map((j): [string, string] => [j, t(j === "am" ? "hr.turno.jornada.am" : j === "pm" ? "hr.turno.jornada.pm" : "hr.turno.jornada.madrugada")]);
  const turnoDe = useMemo(() => (f: FilaTurno): string | null => {
    if (!catalogo.length) return jornadaDe(f.entrada);
    const suyo = turnosGente.data?.get(f.userId)?.turno_id;
    if (suyo && catalogo.some((x) => x.id === suyo)) return suyo;
    return f.entrada ? catalogo.find((x) => horaEnTurno(f.entrada!, x))?.id ?? null : null;
  }, [catalogo, turnosGente.data]);
  const soloTurno = useMemo(() => filas.filter((f) => !turno || turnoDe(f) === turno), [filas, turno, turnoDe]);
  // EL FILTRO (Alvaro, 28/11/2026): situación de ahora (solo hoy), área y posición.
  // Dentro de un grupo suma; entre grupos se cruza. Quien tiene dos posiciones sale en las dos.
  const [filtros, setFiltros] = useState<FiltrosShift>(SIN_FILTROS);
  const posGente = usePosicionesDeLaGente(useMemo(() => filas.map((f) => f.userId), [filas]));
  const delTurno = useMemo(() => {
    const pos = posGente.data;
    return soloTurno.filter((f) => {
      if (esHoy && filtros.situaciones.length && !filtros.situaciones.includes(f.situacion)) return false;
      const suyas = pos?.get(f.userId) ?? [];
      if (filtros.posiciones.length && !suyas.some((x) => filtros.posiciones.includes(x.posicion_id))) return false;
      if (filtros.areas.length && !suyas.some((x) => x.area_id && filtros.areas.includes(x.area_id))) return false;
      return true;
    });
  }, [soloTurno, filtros, posGente.data, esHoy]);
  const opcionesFiltro = useMemo(() => {
    const pos = new Map<string, OpcionFiltro>(), areas = new Map<string, OpcionFiltro>();
    const sit = Object.fromEntries(SITUACIONES.map((x) => [x, 0])) as Record<Situacion, number>;
    for (const f of soloTurno) {
      sit[f.situacion]++;
      const vistas = new Set<string>();
      for (const x of posGente.data?.get(f.userId) ?? []) {
        pos.set(x.posicion_id, { id: x.posicion_id, nombre: x.posicion, n: (pos.get(x.posicion_id)?.n ?? 0) + 1 });
        if (x.area_id && x.area && !vistas.has(x.area_id)) {
          vistas.add(x.area_id);
          areas.set(x.area_id, { id: x.area_id, nombre: x.area, n: (areas.get(x.area_id)?.n ?? 0) + 1 });
        }
      }
    }
    const porNombre = (a: OpcionFiltro, b: OpcionFiltro) => a.nombre.localeCompare(b.nombre);
    return { sit, pos: [...pos.values()].sort(porNombre), areas: [...areas.values()].sort(porNombre) };
  }, [soloTurno, posGente.data]);
  // ARRANCA EN EL TURNO QUE CORRE AHORA (Alvaro, 27/11/2026: «que te desplegara el
  // PM by default o en la hora que estés»). Solo hoy y una sola vez: si la persona
  // cambia el filtro, se respeta.
  const [turnoElegido, setTurnoElegido] = useState(false);
  useEffect(() => {
    // Espera a saber la lista de la empresa (si no, elegiría «pm» y luego no casa con sus turnos).
    // Arranca en el turno de ahora y en «Activos ahora» (Alvaro, 27/11/2026: «entrar by
    // default en el horario que está… y en Active Now»). Para ver a la gente conectada
    // de otros turnos, «Todos».
    if (turnoElegido || !esHoy || turno != null || turnosEmp.isLoading) return;
    const ahora = new Date().toLocaleTimeString("en-GB", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hour12: false });
    const actual = catalogo.length ? catalogo.find((x) => horaEnTurno(ahora, x))?.id : jornadaDe(ahora);
    if (actual) { setTurno(actual); setTurnoElegido(true); }
  }, [catalogo, esHoy, turno, turnoElegido, turnosEmp.isLoading]);
  // PANTALLA · CÁMARA · FOCO POR TURNO (Alvaro, 27/11/2026: Workday se va y lo útil
  // pasa aquí): los mismos números que tenía Workday (useTurnoPersonas, el día entero).
  const { personas: medidas } = useTurnoPersonas(dia, 0, 24, true);
  // EL HUB DE LOS SUPERVISORES (27/11/2026: la pestaña «Hub history» pasa aquí).
  const medidaDe = useMemo(() => new Map(medidas.map((p) => [p.userId, p])), [medidas]);
  const promedioDe = (gente: FilaTurno[], f: (p: PersonaTurno) => number | null) => {
    const v = gente.map((g) => medidaDe.get(g.userId)).filter((p): p is PersonaTurno => !!p && !p.sinNota).map(f).filter((x): x is number => x != null);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  };
  /** Los grupos por turno, en el orden de la empresa (y «sin turno» al final). */
  const gruposTurno = useMemo(() => {
    const orden: Array<[string | null, string, string | null]> = [
      ...opcionesTurno.map(([id, nombre]): [string, string, string | null] => {
        const x = catalogo.find((c) => c.id === id);
        return [id, nombre, x ? `${a12(x.entrada)} – ${a12(x.salida)}` : null];
      }),
      [null, t("hr.turno.grupo.sinTurno"), null],
    ];
    // Hoy, el turno que corre ahora va primero.
    if (esHoy) {
      const ahora = new Date().toLocaleTimeString("en-GB", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hour12: false });
      const actual = catalogo.length ? catalogo.find((x) => horaEnTurno(ahora, x))?.id : jornadaDe(ahora);
      const i = orden.findIndex(([id]) => id === actual);
      if (i > 0) orden.unshift(...orden.splice(i, 1));
    }
    return orden;
  }, [opcionesTurno, catalogo, t, esHoy]);
  const pasa = (f: FilaTurno, k: Filtro) =>
    k === "todos" ? true
      : k === "activos" ? f.activoAhora
      : k === "trabajaron" || k === "mejores" || k === "peores" ? f.llegada != null
        : k === "noVinieron" ? noHaVenido(f)
          : k === "tarde" ? f.tardeMin != null
            : f.ignorados > 0;
  /** Qué parte de su turno trabajó (0–1), o null si no hay turno. */
  const parte = (f: FilaTurno) => { const m = minutosTurno(f); return m ? minutosTrabajados(f) / m : null; };
  /** Cómo va hoy (Alvaro, 27/11/2026: «debería llevar 2 y solo lleva 1 h 46»): lo que
   *  ya pasó del turno sin contar su comida y baño permitidos, lo que lleva de verdad,
   *  cuánto va atrás y cuántos problemas tuvo. */
  const marcha = (f: FilaTurno) => {
    if (f.turnoInicio == null || !q.data) return null;
    const pasados = Math.max(0, Math.round((Math.min(q.data.calculadoAt, f.turnoFin ?? q.data.calculadoAt) - f.turnoInicio) / 60_000));
    const deberia = Math.max(0, pasados - Math.min(f.comidaMin, f.comidaTope) - Math.min(f.banoMin, f.banoTope));
    const lleva = minutosTrabajados(f);
    // Problemas (Alvaro, 27/11/2026, las cuatro): avisos de Argos, cortes de internet,
    // ratos de 1 min o más sin cámara o sin pantalla, y pasarse del baño o la comida.
    const sinCamPant = f.franja.filter((x) => (x.tipo === "sin_camara" || x.tipo === "sin_pantalla") && x.fin - x.inicio >= 60_000).length;
    const pasado = (f.nivelComida !== "ok" ? 1 : 0) + (f.nivelBano !== "ok" ? 1 : 0) + (f.comidaFueraHoraMin ? 1 : 0);
    return { deberia, lleva, falta: Math.max(0, deberia - lleva), problemas: f.avisos + f.cortes + sinCamPant + pasado };
  };
  const texto = buscar.trim().toLocaleLowerCase();
  const vistas = useMemo(
    () => {
      const xs = delTurno.filter((f) => pasa(f, filtro) && (!texto || f.nombre.toLocaleLowerCase().includes(texto)));
      if (filtro === "mejores" || filtro === "peores") {
        const signo = filtro === "mejores" ? -1 : 1;
        return [...xs].sort((a, b) => signo * ((parte(a) ?? 0) - (parte(b) ?? 0)));
      }
      return ordenarPorAtencion(xs);
    },
    [delTurno, filtro, texto],
  );
  const secciones = useMemo(() => {
    const m: Record<Seccion, FilaTurno[]> = { mirar: [], ojo: [], bien: [], luego: [], inactivos: [], libres: [], noVinieron: [] };
    for (const f of vistas) m[seccionDe(f)].push(f);
    return m;
  }, [vistas]);
  // LOS NÚMEROS DEL DÍA (Alvaro, 27/11/2026: «solo números»).
  const tocaban = delTurno.filter((f) => f.turnoInicio != null && !f.empiezaLuego && !f.inactivo && !f.diaLibre);
  const numeros = {
    vinieron: tocaban.filter((f) => f.llegada != null).length,
    tocaban: tocaban.length,
    tarde: delTurno.filter((f) => f.tardeMin != null).length,
    // El mismo número que la vista «No vinieron» (27/11/2026).
    noVino: delTurno.filter(noHaVenido).length,
    ignoraron: delTurno.filter((f) => f.ignorados > 0).length,
    // Trabajado = con cámara y pantalla, más hasta su gracia sin cámara o pantalla
    // (Alvaro, 27/11/2026: «10 minutos… después de ahí se descuenta»).
    horas: delTurno.reduce((s, f) => s + minutosTrabajados(f), 0),
    horasTurno: tocaban.reduce((s, f) => s + (minutosTurno(f) ?? 0), 0),
  };
  /** Frases contra lo normal de la persona. */
  const contraLoNormal = (f: FilaTurno): string[] => {
    const c = f.costumbre;
    if (!c) return [];
    const out: string[] = [];
    if (f.tardeMin != null && c.tardesSemana >= 1) out.push(t("hr.turno.normal.tardeVez", { n: c.tardesSemana + 1 }));
    if (!f.enCurso && f.llegada != null && c.conectadoPromedio != null && c.conectadoPromedio - f.conectadoMin >= 90) {
      out.push(t("hr.turno.normal.menos", { d: duracion(t, c.conectadoPromedio - f.conectadoMin) }));
    }
    return out;
  };

  const abrir = (f: FilaTurno) =>
    navegar(`/hr/expediente/${f.userId}?dia=${dia}`, { state: { volverA: `/hr/monitor-ia?t=turno${esHoy ? "" : `&dia=${dia}`}` } });

  const semana = semanaDe(dia);


  // FILA SENCILLA (Alvaro, 27/11/2026: «muy tupida… más minimalista; voy tocando y
  // me voy enterando»): a la vista solo la persona, una frase, su llegada y la
  // franja del día. Al tocarla se abre el detalle de las cinco cosas.
  // Se llama como función (no como componente nuevo en cada render): así, al abrir una
  // fila, la lista no se vuelve a montar entera y la página no salta arriba (27/11/2026).
  const fila = (f: FilaTurno) => {
    const abierta = abiertoId === f.userId;
    const foto = q.fotos[f.userId];
    const frases = [...(f.motivos[0] ? [frase(t, f.motivos[0])] : []), ...contraLoNormal(f)];
    const motivo = f.diaLibre ? t("hr.turno.libre.marcado") : frases.length ? frases.join(" · ") : null;
    const horario = f.entrada && f.salida ? `${a12(f.entrada)} – ${a12(f.salida)}` : t("hr.turno.sinHorario");
    const puedeLibre = q.data?.diaLibreListo && (f.noVino || f.diaLibre) && !f.inactivo;
    const ll = celdaLlegada(t, f);
    return (
      <div key={f.userId} className={`flex flex-col rounded-2xl transition ${abierta ? "bg-foreground/[0.04]" : ""}`}>
        <button
          type="button"
          // Si vino, tocarla lleva directo a su ficha de ese día (Alvaro, 28/11/2026: «ya no
          // hace un drop»); si no vino, se abre para marcar el día libre.
          onClick={() => (f.llegada != null ? abrir(f) : setAbiertoId(abierta ? null : f.userId))}
          aria-expanded={f.llegada != null ? undefined : abierta}
          className="group grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 rounded-2xl px-3 py-3.5 text-left transition hover:bg-foreground/[0.04] md:grid-cols-[minmax(11rem,15rem)_1fr_10.5rem_1rem]"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="relative shrink-0">
              <UserAvatar name={f.nombre} src={foto?.foto} seed={foto?.seed} size="sm" />
              {f.nivel !== "ok" && !f.empiezaLuego && (
                <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-background ${PUNTO[f.nivel]}`} aria-label={t(f.nivel === "rojo" ? "hr.turno.sec.mirar" : "hr.turno.sec.ojo")} role="img" />
              )}
            </span>
            <div className="min-w-0">
              <p className="flex min-w-0 items-center gap-1.5">
                <span className="truncate text-sm font-semibold">{f.nombre}</span>
                {/* TIPO DE HORARIO (28/11/2026): Full flexible o el horario que eligió. */}
                {f.tipoHorario && (
                  <span className="shrink-0 rounded-full border border-border/50 bg-foreground/[0.04] px-1.5 py-px text-[10px] font-medium text-foreground/75">
                    {f.tipoHorario === "libre" ? t("hr.flex.chip.libre") : f.opcionNombre ?? t("hr.flex.chip.opciones")}
                  </span>
                )}
                {(f.porAprobar ?? 0) > 0 && (
                  <span className="shrink-0 rounded-full bg-warning/15 px-1.5 py-px text-[10px] font-medium text-foreground/90">
                    {t("hr.flex.chip.porRevisar", { n: f.porAprobar ?? 0 })}
                  </span>
                )}
              </p>
              <p className="truncate text-[11px] text-muted-foreground">{motivo ?? horario}</p>
            </div>
          </div>
          <div className="col-span-2 row-start-2 md:col-span-1 md:row-start-auto">{f.llegada != null && <Franja f={f} t={t} ahora={q.data?.calculadoAt ?? Date.now()} />}</div>
          {/* UNA PASTILLA CLARA (Alvaro, 27/11/2026): lo importante y nada más; las horas
              exactas van adentro. */}
          <div className="flex min-w-0 justify-end md:row-start-auto">
            {(() => {
              const m = f.enCurso && f.llegada != null ? marcha(f) : null;
              const pct = parte(f);
              // Dos renglones cuando es largo (Alvaro, 27/11/2026: «se monta encima de la
              // barra»): la columna es de ancho fijo y el texto nunca la pasa.
              const [punto, texto, abajo]: [string | null, string, string | null] = (filtro === "mejores" || filtro === "peores") && pct != null
                ? [COLOR_FRANJA.trabajo, t("hr.turno.pill.pct", { n: Math.round(pct * 100) }), null]
                : m ? [colorAvance(m.falta), m.falta > 5 ? t("hr.turno.atras", { d: duracion(t, m.falta) }) : t("hr.turno.alDia"), null]
                : f.sinHorario && f.llegada != null ? [null, t("hr.turno.pill.conectado", { a: duracion(t, f.conectadoMin) }), null]
                : f.llegada != null ? [null, t("hr.turno.pill.trabajoArriba", { a: duracion(t, minutosTrabajados(f)) }), minutosTurno(f) != null ? t("hr.turno.pill.trabajoAbajo", { b: duracion(t, minutosTurno(f)!) }) : null]
                : f.noVino && f.entrada ? [null, t("hr.turno.debiaEntrar", { h: a12(f.entrada) ?? "" }), null]
                : [null, ll.arriba || "—", null];
              return (
                <span className={`inline-flex max-w-full items-center gap-2 border border-border/50 bg-foreground/[0.04] px-3 py-1.5 text-xs font-medium tabular-nums text-foreground/85 ${abajo ? "rounded-2xl" : "rounded-full"}`}>
                  {punto && <span className={`h-2 w-2 shrink-0 rounded-full ${punto}`} aria-hidden />}
                  <span className="min-w-0 text-right leading-tight">
                    <span className="block truncate">{texto}</span>
                    {abajo && <span className="block truncate text-[11px] font-normal text-muted-foreground">{abajo}</span>}
                  </span>
                </span>
              );
            })()}
          </div>
          {f.llegada != null
            ? <ChevronRight className="hidden h-4 w-4 text-muted-foreground transition group-hover:translate-x-0.5 md:block" />
            : <ChevronDown className={`hidden h-4 w-4 text-muted-foreground transition md:block ${abierta ? "rotate-180" : ""}`} />}
        </button>
        {abierta && f.llegada == null && (
          <div className="flex flex-wrap items-center gap-3 px-3 pb-4 md:pl-14">
            <p className="text-sm text-muted-foreground">
              {f.diaLibre ? t("hr.turno.libre.marcado") : t("hr.turno.noVinoDetalle", { h: horario })}
            </p>
            {puedeLibre && (
              <Button size="sm" variant="outline" className="rounded-full" disabled={guardandoLibre === f.userId} onClick={() => void cambiarLibre(f, !f.diaLibre)}>
                {t(f.diaLibre ? "hr.turno.libre.quitar" : "hr.turno.libre.marcar")}
              </Button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="vidrio sube p-4 lg:p-5">
      <div className="v-cont flex flex-col gap-4">
        {/* LA CABECERA, UNA SOLA PIEZA (Alvaro, 27/11/2026): título y fechas, los
            números del día y las vistas, dentro del mismo marco. */}
        <div className="overflow-hidden rounded-3xl border border-border/50 bg-card/25">
        {/* ENCABEZADO (Alvaro, 27/11/2026: «que quede bien estético»): el título a la
            izquierda y las fechas en un solo bloque a la derecha (semana + calendario). */}
        {/* PULIDO (Alvaro, 27/11/2026: «púlelo un poquito más»): arriba el título y el
            buscador en un renglón; debajo la semana, de lado a lado y pareja. */}
        <div className="flex flex-col gap-3 p-4">
        {/* En el teléfono (28/11/2026) el buscador va debajo del título, a lo ancho:
            al lado, el título quedaba una palabra por renglón. */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border/70 bg-foreground/[0.04] text-foreground/75">
              <ClipboardList className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold leading-tight tracking-tight">{t("hr.turno.titulo")}</h2>
              <p className="text-xs capitalize text-muted-foreground">
                {esHoy ? `${t("hr.turno.hoy")} · ` : ""}{fmtDia(dia, { weekday: "long", day: "numeric", month: "long" })}
              </p>
            </div>
          </div>

          {/* EL BUSCADOR, ARRIBA A LA DERECHA (Alvaro, 27/11/2026). */}
          <div className="relative w-full sm:w-56 sm:shrink-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={buscar}
              onChange={(e) => setBuscar(e.target.value)}
              placeholder={t("hr.turno.buscar")}
              aria-label={t("hr.donde.buscar")}
              className="h-10 w-full rounded-xl border border-border/50 bg-background/40 pl-9 pr-8 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {buscar && (
              <button type="button" onClick={() => setBuscar("")} aria-label={t("hr.donde.verTodos")} className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/10">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
          <div className="flex min-w-0 items-center gap-0.5 rounded-2xl border border-border/50 bg-background/40 p-1">
            <button type="button" onClick={() => irA(sumarDias(dia, -7))} aria-label={t("hr.turno.semanaAnterior")}
              className="flex h-11 w-8 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition hover:bg-foreground/[0.06] hover:text-foreground">
              <ChevronLeft className="h-4 w-4" />
            </button>
            {/* Los 7 días: en el teléfono no caben y se encimaban («Mon23Tue24…»).
                Cada día mide al menos 44 px y la tira se desliza de lado, con el
                día elegido a la vista (28/11/2026). En el computador, igual que antes. */}
            <div ref={tiraDias} className="scrollbar-hide relative flex min-w-0 flex-1 gap-0.5 overflow-x-auto">
            {semana.map((d) => {
              const futuro = d > hoy;
              const activo = d === dia;
              return (
                <button
                  key={d}
                  type="button"
                  disabled={futuro}
                  onClick={() => irA(d)}
                  aria-current={activo ? "date" : undefined}
                  data-dia={d}
                  className={`relative flex h-11 min-w-[44px] shrink-0 flex-1 flex-col items-center justify-center rounded-xl text-xs transition ${activo ? "bg-primary text-primary-foreground shadow-sm" : futuro ? "text-muted-foreground/35" : "text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"}`}
                >
                  <span className="capitalize leading-none">{fmtDia(d, { weekday: "short" }).replace(".", "")}</span>
                  <span className="mt-1 text-sm font-semibold tabular-nums leading-none">{fmtDia(d, { day: "numeric" })}</span>
                  {d === hoy && !activo && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-primary" aria-label={t("hr.turno.hoy")} />}
                </button>
              );
            })}
            </div>
            <button type="button" disabled={sumarDias(semana[0], 7) > hoy} onClick={() => irA(sumarDias(dia, 7) > hoy ? hoy : sumarDias(dia, 7))} aria-label={t("hr.turno.semanaSiguiente")}
              className="flex h-11 w-8 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition hover:enabled:bg-foreground/[0.06] hover:enabled:text-foreground disabled:opacity-30">
              <ChevronRight className="h-4 w-4" />
            </button>
            <span className="mx-1 h-7 w-px shrink-0 bg-border/60" aria-hidden />
            <Popover open={calAbierto} onOpenChange={setCalAbierto}>
              <PopoverTrigger asChild>
                <button type="button" aria-label={t("hr.turno.elegirDia")} title={t("hr.turno.elegirDia")}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition hover:bg-foreground/[0.06] hover:text-foreground">
                  <CalendarDays className="h-4 w-4" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-auto p-0">
                <Calendar
                  mode="single"
                  selected={new Date(`${dia}T12:00:00`)}
                  disabled={(d) => d > new Date(`${hoy}T23:59:59`)}
                  onSelect={(d) => {
                    if (!d) return;
                    const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
                    irA(s);
                    setCalAbierto(false);
                  }}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
            {!esHoy && (
              <button type="button" onClick={() => irA(hoy)}
                className="h-11 shrink-0 rounded-xl px-3 text-xs font-medium text-primary transition hover:bg-foreground/[0.06]">
                {t("hr.turno.hoy")}
              </button>
            )}
          </div>
        </div>

          {!q.isLoading && !q.isError && filas.length > 0 && (
            <>
            {/* LOS NÚMEROS DEL DÍA (pulido 27/11/2026): la etiqueta corta arriba, en un
                renglón; el número debajo, todos del mismo alto. Cada uno filtra la tabla. */}
            <div className="grid grid-cols-2 border-t border-border/40 sm:grid-cols-5 sm:divide-x sm:divide-border/40">
              {([
                ["trabajaron", String(numeros.vinieron), `/${numeros.tocaban}`, "hr.turno.num2.vinieron", null],
                ["tarde", String(numeros.tarde), null, "hr.turno.num2.tarde", numeros.tarde ? "ambar" : null],
                ["noVinieron", String(numeros.noVino), null, "hr.turno.num2.noVino", numeros.noVino ? "rojo" : null],
                ["ignoro", String(numeros.ignoraron), null, "hr.turno.num2.ignoraron", numeros.ignoraron ? "rojo" : null],
                // Números humanos (Alvaro, 27/11/2026: «no me hables por 216 h 01»): el % y horas redondas al lado.
                [null, numeros.horasTurno ? `${Math.round((numeros.horas / numeros.horasTurno) * 100)}%` : "—",
                  numeros.horasTurno ? t("hr.turno.num2.horasDe", { a: Math.round(numeros.horas / 60), b: Math.round(numeros.horasTurno / 60) }) : null,
                  "hr.turno.num2.horas", null],
              ] as Array<[Filtro | null, string, string | null, TranslationKey, Nivel | null]>).map(([k, valor, extra, etq, nivel]) => (
                <button
                  key={etq}
                  type="button"
                  disabled={!k}
                  onClick={() => k && setFiltro(filtro === k ? "todos" : k)}
                  aria-pressed={k ? filtro === k : undefined}
                  className={`flex flex-col gap-1.5 px-4 py-3 text-left transition disabled:cursor-default ${k && filtro === k ? "bg-primary/10" : "hover:enabled:bg-foreground/[0.04]"}`}
                >
                  <span className="flex items-center gap-1.5 truncate text-[11px] font-medium text-muted-foreground">
                    {nivel && <Punto nivel={nivel} />}{t(etq)}
                  </span>
                  <span className="flex items-baseline gap-1.5 font-display tabular-nums leading-none">
                    <span className="text-2xl font-semibold text-foreground">{valor}</span>
                    {extra && <span className="truncate text-sm font-medium text-muted-foreground">{extra}</span>}
                  </span>
                </button>
              ))}
            </div>
            {/* VISTAS, TURNO Y BUSCADOR: todo del mismo alto (h-10) y sin barra de
                scroll; en ventanas angostas las vistas se reparten parejas. */}
            <div className="grid gap-2 border-t border-border/40 p-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
              <div className="grid grid-cols-3 gap-1 rounded-2xl border border-border/50 bg-background/40 p-1 sm:flex">
                {VISTAS.map(([k, etq]) => (
                  <button
                    key={k}
                    type="button"
                    // «Activos ahora» siempre visible (Alvaro, 27/11/2026); mirando otro día, lleva a hoy.
                    onClick={() => { if (k === "activos" && !esHoy) irA(hoy); setFiltro(k); }}
                    aria-pressed={filtro === k}
                    className={`h-8 min-w-0 truncate whitespace-nowrap rounded-xl px-2.5 text-xs font-medium transition sm:flex-auto sm:overflow-visible ${filtro === k ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground"}`}
                  >
                    {t(etq)}
                    {/* CUÁNTOS (Alvaro, 27/11/2026: «falta saber cuántos están activos en
                        este momento»): el número de cada vista al lado. Mejores y Peores
                        son un orden, no un grupo; y «Activos ahora» solo cuenta hoy. */}
                    {k !== "mejores" && k !== "peores" && (k !== "activos" || esHoy) && q.data && (
                      <span className={`ml-1.5 tabular-nums ${filtro === k ? "opacity-80" : "text-foreground/70"}`}>
                        {k === "activos" && <span className="mr-1 inline-block h-1.5 w-1.5 -translate-y-px rounded-full bg-success" aria-hidden />}
                        {delTurno.filter((f) => pasa(f, k)).length}
                      </span>
                    )}
                  </button>
                ))}
              </div>
              <FiltroShift valor={filtros} onCambio={setFiltros} esHoy={esHoy}
                situacionesN={opcionesFiltro.sit} areas={opcionesFiltro.areas} posiciones={opcionesFiltro.pos} />
              {/* LA JORNADA (Alvaro, 27/11/2026): un botoncito, no la lista de horarios. */}
              <div className="flex shrink-0 gap-1 rounded-2xl border border-border/50 bg-background/40 p-1" role="group" aria-label={t("hr.turno.turno")}>
                {([[null, t("hr.turno.jornada.todas")], ...opcionesTurno] as Array<[string | null, string]>).map(([j, etq]) => (
                  <button key={j ?? "todas"} type="button" onClick={() => { setTurnoElegido(true); setTurno(j); }} aria-pressed={turno === j}
                    className={`h-8 flex-1 whitespace-nowrap rounded-xl px-3 text-xs font-medium transition lg:flex-none ${turno === j ? "bg-foreground/[0.1] text-foreground" : "text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground"}`}>
                    {etq}
                  </button>
                ))}
              </div>
            </div>

            </>
          )}
        </div>

        {q.isLoading ? (
          <div className="flex items-center justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : q.isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
            <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
            <span className="min-w-0 flex-1">{t("hr.turno.fallo")}</span>
            <Button variant="outline" size="sm" onClick={() => void q.refetch()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />{t("hr.donde.reintentar")}</Button>
          </div>
        ) : !filas.length ? (
          <p className="rounded-2xl border border-dashed border-border/50 p-6 text-center text-sm text-muted-foreground">{t("hr.turno.vacio")}</p>
        ) : (
          <>
            {/* LA TABLA */}
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[10px] text-muted-foreground md:px-3">
                {ORDEN_LEYENDA.map(([k, etq]) => (
                  <span key={k} className="flex items-center gap-1"><span className={`inline-block h-2 w-3 rounded-sm ${COLOR_FRANJA[k]}`} />{t(etq)}</span>
                ))}
                <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-0.5 bg-destructive" />{t("hr.turno.franja.aviso")}</span>
              </div>
              {!vistas.length && (
                <p className="rounded-2xl border border-dashed border-border/50 p-5 text-center text-sm text-muted-foreground">{t("hr.turno.nadieAsi")}</p>
              )}
              {/* POR GRUPOS DE TURNO (Alvaro, 27/11/2026: «que luego te lo pusiera por
                  grupos»): con «Todos», un bloque por turno con su resumen arriba. */}
              {turno == null && vistas.length > 0 ? (
                gruposTurno.map(([id, nombre, horas]) => {
                  const gente = vistas.filter((f) => turnoDe(f) === id);
                  if (!gente.length) return null;
                  const activosG = gente.filter((f) => f.activoAhora).length;
                  const atrasG = gente.filter((f) => { const m = f.enCurso ? marcha(f) : null; return !!m && m.falta > 5; }).length;
                  return (
                    <div key={id ?? "sin"} className="mt-3 flex flex-col gap-1.5 md:gap-0">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 rounded-xl bg-foreground/[0.035] px-3 py-2">
                        <span className="text-sm font-semibold text-foreground">{nombre}</span>
                        {horas && <span className="text-xs tabular-nums text-muted-foreground">{horas}</span>}
                        <span className="text-xs text-muted-foreground">
                          {t("hr.turno.grupo.personas", { n: gente.length })}
                          {esHoy && activosG > 0 && <> · <span className="inline-block h-1.5 w-1.5 -translate-y-px rounded-full bg-success" aria-hidden /> {t("hr.turno.grupo.activos", { n: activosG })}</>}
                          {atrasG > 0 && <> · {t("hr.turno.grupo.atras", { n: atrasG })}</>}
                        </span>
                        {(() => {
                          const pan = promedioDe(gente, (p) => p.pantallaPct), cam = promedioDe(gente, (p) => p.camaraPct), foco = promedioDe(gente, (p) => p.atencionPct);
                          if (pan == null && cam == null && foco == null) return null;
                          const dato = (etq: TranslationKey, v: number | null) => v == null ? null : (
                            <span className="whitespace-nowrap">{t(etq)} <span className={`font-semibold tabular-nums ${v < 80 ? "text-warning" : "text-foreground/85"}`}>{v}%</span></span>
                          );
                          return (
                            <span className="ml-auto flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                              {dato("hr.turno.grupo.pantalla", pan)}{dato("hr.turno.grupo.camara", cam)}{dato("hr.turno.grupo.foco", foco)}
                            </span>
                          );
                        })()}
                      </div>
                      <div className="flex flex-col gap-1.5 md:divide-y md:divide-border/30 md:gap-0">
                        {gente.map(fila)}
                      </div>
                    </div>
                  );
                })
              ) : (filtro === "mejores" || filtro === "peores" || filtro === "noVinieron" || filtro === "activos") ? (
                <div className="mt-2 flex flex-col gap-1 md:divide-y md:divide-border/30">
                  {vistas.map(fila)}
                </div>
              ) : (<>
              {(["mirar", "ojo", "bien"] as Seccion[]).map((s) => secciones[s].length > 0 && (
                <div key={s} className="flex flex-col gap-1.5 md:gap-0">
                  <p className="mt-2 flex items-center gap-1.5 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground md:px-3">
                    {s !== "bien" && <Punto nivel={s === "mirar" ? "rojo" : "ambar"} />}
                    {t(TITULO_SECCION[s])} · {secciones[s].length}
                  </p>
                  <div className="flex flex-col gap-1.5 md:divide-y md:divide-border/30 md:gap-0">
                    {secciones[s].map(fila)}
                  </div>
                </div>
              ))}
              {secciones.noVinieron.length > 0 && (
                <details className="mt-2 rounded-2xl border border-dashed border-border/40 bg-card/10 p-3">
                  <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {t(TITULO_SECCION.noVinieron)} · {secciones.noVinieron.length}
                  </summary>
                  <div className="mt-2 flex flex-col gap-1.5 md:gap-0 md:divide-y md:divide-border/30">
                    {secciones.noVinieron.map(fila)}
                  </div>
                </details>
              )}
              {secciones.luego.length > 0 && (
                <details className="mt-2 rounded-2xl border border-dashed border-border/40 bg-card/10 p-3">
                  <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {t(TITULO_SECCION.luego)} · {secciones.luego.length}
                  </summary>
                  <div className="mt-2 flex flex-col gap-1.5 md:gap-0 md:divide-y md:divide-border/30">
                    {secciones.luego.map(fila)}
                  </div>
                </details>
              )}
              {secciones.inactivos.length > 0 && (
                <details className="mt-2 rounded-2xl border border-dashed border-border/40 bg-card/10 p-3">
                  <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {t(TITULO_SECCION.inactivos)} · {secciones.inactivos.length}
                  </summary>
                  <div className="mt-2 flex flex-col gap-1.5 md:gap-0 md:divide-y md:divide-border/30">
                    {secciones.inactivos.map(fila)}
                  </div>
                </details>
              )}
              {secciones.libres.length > 0 && (
                <details className="mt-2 rounded-2xl border border-dashed border-border/40 bg-card/10 p-3">
                  <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {t(TITULO_SECCION.libres)} · {secciones.libres.length}
                  </summary>
                  <div className="mt-2 flex flex-col gap-1.5 md:gap-0 md:divide-y md:divide-border/30">
                    {secciones.libres.map(fila)}
                  </div>
                </details>
              )}
              </>)}
            </div>

            <p className="text-[11px] text-muted-foreground">
              {esHoy ? t("hr.turno.actualizado", { h: hora(q.data?.calculadoAt ?? Date.now()) }) : t("hr.turno.diaCerrado")}
              {" · "}{t("hr.turno.comoJuzga")}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
