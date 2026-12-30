import { type CSSProperties, type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { BarraCargando } from "@/components/ui/BarraCargando";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle, Bell, ChevronDown, MonitorUp, ChevronRight, Clock, DoorOpen, Loader2, RefreshCw,
  UtensilsCrossed, Wifi,
} from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/UserAvatar";
import { a12 } from "@/lib/horaBogota";
import { horaBogota } from "@/lib/llegadas";
import { hoyEnBogota } from "@/hooks/useHoyDelEquipo";
import { useTurnoTabla } from "@/hooks/useTurnoTabla";
import { horaEnTurno, useTurnosDeLaGente, useTurnosEmpresa } from "@/hooks/useTurnosEmpresa";
import { usePosicionesDeLaGente } from "@/hooks/useAreasEmpresa";
import { CabezaShift, type Filtro } from "@/components/hr/CabezaShift";
import { Sube, useSube, type TonoRueda } from "@/components/hr/PiezasTablero";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AvanceFila, BARRA_AVANCE, CASILLA_ELEGIDA, COLOR_BARRA, COLOR_FRANJA, colorDeParte, GrupoShift, LEYENDA_FRANJA, LeyendaColores, nivelDeFalta, nivelDeParte, PASTILLA, PASTILLA_AVANCE } from "@/components/hr/PiezasShift";
import type { TipoHorario } from "@/lib/tipoHorario";
import { cuantosFiltros, FiltroShift, SIN_FILTROS, type FiltrosShift, type OpcionFiltro } from "@/components/hr/FiltroShift";
import { useTurnoPersonas, type PersonaTurno } from "@/hooks/useTurnoPersonas";
import { claveDeEvento, leerHistorialHub, quienFue, type EventoHub, type HistorialHub, type ResumenHub } from "@/lib/historialHub";
import {
  horasRedondas, avanceDeFila, listaDeSalidas, conectadoSinMarcar, cuentaEnShift, jornadaDe, JORNADAS, minutosPagados, minutosTrabajados, promedioPesado, resumenShift, vino, turnoDeLaFila, turnoPorDefecto, ordenarPorAtencion, peor, SITUACIONES,
  conProblemaAhora, fueraDeCamara, noHaVenido,
  type Aviso, type Situacion, type FilaTurno, type Motivo, type Nivel, type TipoFranja,
} from "@/lib/turnoTabla";
import { useAuth } from "@/hooks/useAuth";
import { useOrganigrama } from "@/hooks/useOrganigrama";
import { genteDebajoDe } from "@/lib/tableroPorPersona";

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
// noHaVenido y conProblemaAhora viven en lib/turnoTabla: el Dashboard cuenta con las
// mismas (01/12/2026).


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

/** NÚMEROS HUMANOS (Alvaro, 29/11/2026: nunca «5 h 45 min»): menos de una hora en
 *  minutos («12 min»), desde una hora en horas redondas («6 h»). */
function duracion(t: Tr, minutos: number): string {
  if (minutos < 60) return t("hr.turno.min", { n: minutos });
  return t("hr.turno.horasRedondas", { h: Math.round(minutos / 60) });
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
// Los colores de cada pedazo (COLOR_FRANJA) y su leyenda viven juntos en PiezasShift.

/** Color del avance de hoy: los mismos de la franja (verde al día, ámbar atrás, rojo más de 1 h). */
// Rojo más de 1 h atrás: el mismo rojo de la pastilla (antes salía el gris de «Sin internet»).
const colorAvance = (falta: number) => BARRA_AVANCE[nivelDeFalta(falta)];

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
  const color = colorAvance(falta);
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

type Celda = { arriba: string; abajo: string; nivel: Nivel | "ahora"; tenue: boolean;
  /** Una línea por salida («12:31 PM – 1:02 PM (31 min)»), en vez de `arriba`. */
  lista?: string[] };

/** LAS SALIDAS CON SU HORA (Alvaro, 29/11/2026): «12:31 PM – 1:02 PM (31 min)» o, si
 *  las dos horas son de la misma mitad del día, «10:05 – 10:14 AM (9 min)». La que sigue
 *  abierta, «10:05 AM – ahora (9 min)». Las primeras 4 y «y N más». */
function lineasSalidas(t: Tr, tramos: FilaTurno["comida"] | undefined, ahora: number, abierta: number | null): string[] {
  const { items, mas } = listaDeSalidas(tramos, ahora);
  const lineas = items.map((x) => {
    const a = hora(x.inicio);
    if (x.fin == null && x.inicio !== abierta) return `${a} · ${t("hr.turno.pausas.pendiente")}`;
    const rango = x.fin == null ? t("hr.turno.rangoAhora", { h: a })
      : a.slice(-2) === hora(x.fin).slice(-2) ? `${horaCorta(x.inicio)} – ${hora(x.fin)}` : `${a} – ${hora(x.fin)}`;
    return `${rango} (${duracion(t, x.min)})`;
  });
  if (mas > 0) lineas.push(t("hr.turno.yMas", { n: mas }));
  return lineas;
}

function celdaComida(t: Tr, f: FilaTurno, ahora: number): Celda {
  const tope = t("hr.turno.deTope", { a: duracion(t, f.comidaMin), b: duracion(t, f.comidaTope) });
  if (!f.comida.length) {
    if (f.empiezaLuego) return { arriba: "", abajo: "", nivel: "ok", tenue: true };
    if (f.comidaTope === 0) return { arriba: t("hr.turno.sinPlanComida"), abajo: "", nivel: "ok", tenue: true };
    return { arriba: f.enCurso ? t("hr.turno.aunNo") : t("hr.turno.sinRegistro"), abajo: "", nivel: "ok", tenue: true };
  }
  const fuera = f.comidaFueraHoraMin ? ` · ${t("hr.turno.fueraDeHora", { d: duracion(t, f.comidaFueraHoraMin) })}` : "";
  const nivel: Nivel | "ahora" = f.comidaAhora != null && f.nivelComida === "ok" ? "ahora" : f.comidaFueraHoraMin ? peor(f.nivelComida, "ambar") : f.nivelComida;
  return { arriba: "", lista: lineasSalidas(t, f.comida, ahora, f.comidaAhora), abajo: tope + fuera, nivel, tenue: false };
}

function celdaBano(t: Tr, f: FilaTurno, ahora: number): Celda {
  if (f.empiezaLuego) return { arriba: "", abajo: "", nivel: "ok", tenue: true };
  const tope = t("hr.turno.deTope", { a: duracion(t, f.banoMin), b: duracion(t, f.banoTope) });
  const nivel: Nivel | "ahora" = f.banoAhora != null && f.nivelBano === "ok" ? "ahora" : f.nivelBano;
  if (f.banoTramos?.length) return { arriba: "", lista: lineasSalidas(t, f.banoTramos, ahora, f.banoAhora), abajo: tope, nivel, tenue: false };
  if (f.banoAhora != null) return { arriba: t("hr.turno.enBano"), abajo: tope, nivel, tenue: false };
  // Sin idas: «Aún no» mientras corre el turno; si ya acabó, «Sin registro» (antes, «0»).
  if (!f.banos) return { arriba: f.enCurso ? t("hr.turno.aunNo") : t("hr.turno.sinRegistro"), abajo: "", nivel: "ok", tenue: true };
  return { arriba: t(f.banos === 1 ? "hr.turno.idas1" : "hr.turno.idas", { n: f.banos }), abajo: tope, nivel, tenue: false };
}

/** POR QUÉ FUE EL AVISO (Alvaro, 27/11/2026: «la parte roja, ¿por qué fue?»). */
const MOTIVO_AVISO: Record<string, TranslationKey> = {
  camara_apagada: "hr.estado.llamado.camara_apagada", sin_pantalla: "hr.estado.llamado.sin_pantalla", fuera_cuadro: "hr.estado.llamado.fuera_cuadro",
  // Las otras veces que Argos le habla (07/12/2026): fuera de Cowork y las graves.
  fuera_cowork: "hr.estado.llamado.fuera_cowork", sin_actividad: "hr.estado.llamado.sin_actividad", fuera_del_trabajo: "hr.estado.llamado.fuera_del_trabajo",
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
  return tipo === "camara_apagada" ? "hr.turno.aviso.camara" : tipo === "sin_pantalla" ? "hr.turno.aviso.pantalla" : tipo === "fuera_cuadro" ? "hr.turno.aviso.cuadro"
    : tipo === "fuera_cowork" ? "hr.turno.aviso.cowork" : tipo === "sin_actividad" ? "hr.turno.aviso.inactivo" : tipo === "fuera_del_trabajo" ? "hr.turno.aviso.fueraTrabajo" : "hr.turno.aviso.otro";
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

/** La calidad que se puede elegir en Shift: su nombre corto en la fila y qué mide. */
type Metrica = "pantalla" | "camara" | "atencion";
const METRICA: Record<Metrica, { corto: TranslationKey; ayuda: TranslationKey }> = {
  pantalla: { corto: "hr.turno.g.corto.pantalla", ayuda: "hr.turno.g.filaPantalla" },
  camara: { corto: "hr.turno.g.corto.camara", ayuda: "hr.turno.g.filaCamara" },
  atencion: { corto: "hr.turno.g.corto.atencion", ayuda: "hr.turno.g.filaAtencion" },
};

// ── La franja del día (27/11/2026) ───────────────────────────────────────────
// Los colores son los de Maven: trabajo en gris claro, comida y baño en el color
// principal, sin cámara o pantalla en ámbar y los cortes de internet en rojo.

const ETIQUETA_FRANJA: Record<TipoFranja, TranslationKey> = {
  trabajo: "hr.turno.franja.trabajo", comida: "hr.turno.franja.comida", bano: "hr.turno.franja.bano",
  pausa: "hr.turno.franja.pausa", sin_camara: "hr.turno.franja.fueraCamara", sin_pantalla: "hr.turno.franja.sinPantalla", corte: "hr.turno.franja.corte",
};

function ResumenPausas({ f, t }: { f: FilaTurno; t: Tr }) {
  if (!f.banos && !f.comida.length) return null;
  const resumen = (tramos: FilaTurno["comida"] | undefined, usados: number, tope: number, abierta: number | null) => {
    const pendiente = tramos?.some((x) => x.fin == null && x.inicio !== abierta);
    const minutos = tope > 0 ? t("hr.turno.pausas.minutos", { usados, tope }) : t("hr.turno.min", { n: usados });
    return [
      pendiente && !usados && abierta == null ? null : minutos,
      abierta != null && t("hr.turno.pausas.abierta"),
      pendiente && t("hr.turno.pausas.pendiente"),
    ].filter(Boolean).join(" · ");
  };
  return (
    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-foreground/80">
      {f.banos > 0 && (
        <span>
          <strong className="font-medium">{t("hr.turno.franja.bano")}</strong>{" "}
          {t(f.banos === 1 ? "hr.turno.idas1" : "hr.turno.idas", { n: f.banos })} · {resumen(f.banoTramos, f.banoMin, f.banoTope, f.banoAhora)}
        </span>
      )}
      {f.comida.length > 0 && (
        <span>
          <strong className="font-medium">{t("hr.turno.franja.comida")}</strong>{" "}
          {resumen(f.comida, f.comidaMin, f.comidaTope, f.comidaAhora)}
        </span>
      )}
    </div>
  );
}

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
  const cam = fueraDeCamara(f);
  return (
    <div className="relative" onMouseLeave={() => setTip(null)}>
      {tip && (
        <span className="pointer-events-none absolute bottom-full z-30 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-border/60 bg-popover px-2.5 py-1.5 text-xs font-medium text-popover-foreground shadow-lg max-sm:hidden"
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
            className={`absolute -inset-y-0.5 w-1 rounded-full ${COLOR_BARRA.aviso}`} style={{ left: pos(a.at) }} />;
        })}
        {/* Lo que falta del turno, más tenue, y la marca de «ahora» (27/11/2026). */}
        {f.enCurso && ahora < hasta && (
          <>
            <div className="pointer-events-none absolute inset-y-0 right-0 bg-background/40" style={{ left: pos(ahora) }} />
            <div className="pointer-events-none absolute -inset-y-0.5 w-0.5 rounded-full bg-foreground" style={{ left: pos(ahora) }} />
          </>
        )}
      </div>
      <div className="mt-0.5 flex justify-between text-[10px] tabular-nums text-muted-foreground/70 max-sm:flex-wrap max-sm:gap-y-1 max-sm:text-xs max-sm:text-muted-foreground">
        <span className="shrink-0 whitespace-nowrap">{hora(desde)}</span>
        {/* FUERA DE CÁMARA, A LA VISTA (07/12/2026): «Fuera de cámara 3 veces · 12 min», con
            el color de su pedazo en la barra; al lado, los avisos de siempre. */}
        {(cam || avisos.length > 0) && (
          <span className="min-w-0 truncate px-2 text-center max-sm:order-last max-sm:w-full max-sm:whitespace-normal max-sm:px-0 max-sm:text-left max-sm:[overflow-wrap:anywhere]">
            {cam && (
              <span data-testid="fuera-camara" className="font-medium text-foreground/90">
                <span className={`mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle ${COLOR_BARRA.fueraCamara}`} aria-hidden />
                {cam.veces === 1 ? t("hr.turno.cam.vez") : t("hr.turno.cam.veces", { n: cam.veces })}{cam.min > 0 ? ` · ${duracion(t, cam.min)}` : ""}
              </span>
            )}
            {cam && avisos.length ? " · " : ""}
            {avisos.length ? t(avisos.length === 1 ? "hr.turno.franja.aviso1" : "hr.turno.franja.avisos", { n: avisos.length }) : ""}
          </span>
        )}
        <span className="shrink-0 whitespace-nowrap">{hora(hasta)}</span>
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
/** `pantalla`: el rato fue por no compartir pantalla (no por la cámara). */
export interface Evento { tipo: TipoEvento; inicio: number; fin: number; aviso?: Aviso; hub?: EventoHub; pantalla?: boolean }

const COLOR_EVENTO: Record<TipoEvento, string> = {
  comida: COLOR_FRANJA.comida, bano: COLOR_FRANJA.bano, pausa: COLOR_FRANJA.pausa,
  sin_camara: COLOR_BARRA.sinCamara, corte: COLOR_FRANJA.corte, aviso: COLOR_BARRA.aviso, hub: "bg-[hsl(var(--chart-2)/0.85)]",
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
    .map((x): Evento => ({ tipo: (x.tipo === "sin_pantalla" ? "sin_camara" : x.tipo) as TipoEvento, inicio: x.inicio, fin: x.fin, ...(x.tipo === "sin_pantalla" ? { pantalla: true } : {}) }))
    .sort((a, b) => a.inicio - b.inicio);
  const juntos: Evento[] = [];
  for (const x of piezas) {
    // Cámara y pantalla no se juntan entre sí: son dos cosas distintas (07/12/2026).
    const prev = [...juntos].reverse().find((y) => y.tipo === x.tipo && !!y.pantalla === !!x.pantalla);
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
// PESTAÑAS POR SITUACIÓN (Alvaro, 07/12/2026: «pestañas para entender las
// situaciones diferentes»): Todo · Cámara · Pantalla · Fuera de Cowork · Sin
// actividad · Pausas · Internet. Con número; las que no pasaron no salen; la
// elegida se resalta en la raya. Abre en «Todo».
export type TemaLlamado = "camara" | "pantalla" | "cowork" | "actividad" | "pausas" | "internet" | "hub" | "otro";
const ORDEN_SITUACION: TemaLlamado[] = ["camara", "pantalla", "cowork", "actividad", "pausas", "internet", "hub", "otro"];
const ETIQUETA_SITUACION: Record<TemaLlamado, TranslationKey> = {
  camara: "hr.turno.sit.camara", pantalla: "hr.turno.sit.pantalla", cowork: "hr.turno.sit.cowork", actividad: "hr.turno.sit.actividad",
  pausas: "hr.turno.sit.pausas", internet: "hr.turno.sit.internet", hub: "hr.turno.sit.hub", otro: "hr.turno.sit.otro",
};
export function situacionDe(ev: Evento): TemaLlamado {
  if (ev.tipo === "aviso") {
    const k = ev.aviso?.tipo ?? "";
    if (k === "camara_apagada" || k === "fuera_cuadro") return "camara";
    if (k === "sin_pantalla") return "pantalla";
    if (k === "fuera_cowork") return "cowork";
    if (k === "sin_actividad" || k === "fuera_del_trabajo") return "actividad";
    return "otro";
  }
  if (ev.tipo === "sin_camara") return ev.pantalla ? "pantalla" : "camara";
  if (ev.tipo === "comida" || ev.tipo === "bano" || ev.tipo === "pausa") return "pausas";
  if (ev.tipo === "corte") return "internet";
  if (ev.tipo === "hub") return "hub";
  return "otro";
}

const FILA_PASO = "grid w-full grid-cols-[0.75rem_1fr_auto] items-center gap-x-3 gap-y-0.5 px-4 py-3 text-left text-sm transition-colors sm:grid-cols-[0.75rem_7.5rem_1fr_auto]";
/** Lo de todos los días (va abajo, más apagado); lo demás es lo que importa. */
const SITUACION_NORMAL = new Set<TemaLlamado>(["pausas", "internet"]);
/** Cuánto duró: el rato, o lo que tardó en corregir el aviso (0 si no se sabe). */
export function segundosDe(x: Evento): number {
  if (x.tipo === "aviso") return x.aviso?.cerradoAt != null ? Math.max(0, (x.aviso.cerradoAt - x.aviso.at) / 1000) : 0;
  if (x.tipo === "hub") return 0;
  return Math.max(0, (x.fin - x.inicio) / 1000);
}

// UN RENGLÓN POR COSA (Alvaro, 07/12/2026: «mejorar diseño»): antes el aviso de Argos
// («cámara apagada») y el rato que estuvo así salían en dos renglones distintos, y la
// pestaña decía «Cámara 5» cuando arriba decía «3 veces». Ahora el aviso que cae en su
// rato (1 min de margen, la misma regla que fueraDeCamara) ES ese renglón.
export interface Incidente { x: Evento; i: number; avisos: Aviso[] }
const MARGEN_DEL_RATO_MS = 60_000;
export function incidentesDe(eventos: Evento[]): Incidente[] {
  const ratos: Incidente[] = [];
  eventos.forEach((x, i) => { if (x.tipo === "sin_camara") ratos.push({ x, i, avisos: [] }); });
  const sueltos: Incidente[] = [];
  eventos.forEach((x, i) => {
    if (x.tipo === "sin_camara") return;
    if (x.tipo === "aviso" && x.aviso) {
      const tema = situacionDe(x);
      const r = tema === "camara" || tema === "pantalla"
        ? ratos.find((r) => situacionDe(r.x) === tema && x.inicio >= r.x.inicio - MARGEN_DEL_RATO_MS && x.inicio <= r.x.fin + MARGEN_DEL_RATO_MS)
        : undefined;
      if (r) { r.avisos.push(x.aviso); return; }
    }
    sueltos.push({ x, i, avisos: x.aviso ? [x.aviso] : [] });
  });
  return [...sueltos, ...ratos].sort((a, b) => a.x.inicio - b.x.inicio || a.i - b.i);
}

/** Los números de arriba: por situación, cuántas veces y cuánto sumó. La cámara usa la
 *  MISMA cuenta que la fila de Shift (fueraDeCamara): un aviso y su rato son una vez. */
export function resumenDelDia(f: FilaTurno, eventos: Evento[]): Array<{ k: TemaLlamado; veces: number; seg: number; grave: boolean }> {
  const m = new Map<TemaLlamado, { veces: number; seg: number }>();
  for (const { x } of incidentesDe(eventos)) {
    const k = situacionDe(x);
    const r = m.get(k) ?? { veces: 0, seg: 0 };
    r.veces++; r.seg += segundosDe(x);
    m.set(k, r);
  }
  const cam = fueraDeCamara(f);
  if (cam) m.set("camara", { veces: cam.veces, seg: cam.min * 60 });
  return ORDEN_SITUACION.filter((k) => m.has(k)).map((k) => ({ k, ...m.get(k)!, grave: !SITUACION_NORMAL.has(k) }));
}
/** Solo lo grave (cámara, pantalla, fuera de Cowork, sin actividad…). */
export function resumenDeLoGrave(f: FilaTurno, eventos: Evento[]): Array<{ k: TemaLlamado; veces: number; seg: number }> {
  return resumenDelDia(f, eventos).filter((r) => r.grave).map(({ k, veces, seg }) => ({ k, veces, seg }));
}

const TONO_DE_NIVEL: Record<Nivel | "ahora", TonoRueda> = { ok: "bien", ambar: "ojo", rojo: "mal", ahora: "ahora" };
/** El color de cada fila = el de su pedazo en la barra de Shift (los de la leyenda). */
const COLOR_FILA: Record<string, string> = { llegada: COLOR_FRANJA.trabajo, comida: COLOR_FRANJA.comida, bano: COLOR_FRANJA.bano, avisos: COLOR_BARRA.aviso, conexion: COLOR_FRANJA.trabajo, hub: COLOR_BARRA.sinCamara };
/** La pastilla del dato, las de Shift: verde si va bien, ámbar o rojo si hay algo que mirar. */
const PASTILLA_FILA: Record<TonoRueda, string> = { bien: PASTILLA.trabajo, ojo: PASTILLA.sinCamara, mal: PASTILLA.aviso, ahora: PASTILLA.neutro, apagado: PASTILLA.neutro };

const mayuscula = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);

/** `fotos`: en la ficha, cada renglón de cámara trae su foto de prueba (al momento y al
 *  volver). En Shift va sin fotos. */
export function LoQuePaso({ f, t, ahora, detalle, fotos, hub = [], sinTitulo = false, unido }: { f: FilaTurno; t: Tr; ahora: number; detalle?: (ev: Evento) => ReactNode; fotos?: (desde: number, hasta: number | null) => ReactNode; hub?: EventoHub[]; sinTitulo?: boolean;
  /** EL DÍA UNIDO (Alvaro, 08/12/2026: «que quede summary y what happened junto… bien
   *  ordenado»): en la ficha, el resumen y lo que pasó son UNA lista. Una fila por cosa
   *  (llegada, cámara, pantalla, fuera de Cowork, almuerzo, baño, conexión…) que se abre
   *  hacia abajo con cada vez, su hora, lo que dijo Argos y sus fotos. */
  unido?: { hub?: ResumenHub } }) {
  // Las filas que la persona abrió o cerró a mano (lo contrario de como abren solas).
  const [filasTocadas, setFilasTocadas] = useState<Set<string>>(new Set());
  const [foco, setFoco] = useState<number | null>(null);
  const [abierto, setAbierto] = useState<number | null>(null);
  const [sit, setSit] = useState<TemaLlamado | null>(null);
  // Los grupos que la persona abrió o cerró a mano (lo contrario de como abren solos).
  const [gruposTocados, setGruposTocados] = useState<Set<string>>(new Set());
  // AL TOCAR UN PEDAZO DE LA RAYA (Alvaro, 08/12/2026: «miro la línea roja y digo, ¿qué
  // pasó en ese pedacito?»): se abre una ventanita con eso. Y al pasar el mouse, debajo de
  // la raya dice qué es (antes salía un signo de interrogación y el texto tardaba).
  const [ventana, setVentana] = useState<number | null>(null);
  const [sobreTrabajo, setSobreTrabajo] = useState<number | null>(null);
  const eventos = useMemo(() => eventosDelDia(f, hub), [f, hub]);
  const incidentes = useMemo(() => incidentesDe(eventos), [eventos]);
  const resumen = useMemo(() => resumenDelDia(f, eventos), [f, eventos]);
  const fuera = (x: Evento) => sit != null && situacionDe(x) !== sit;
  const tramos = f.franja;
  const desde = Math.min(f.turnoInicio ?? Infinity, ...tramos.map((x) => x.inicio));
  const hasta = Math.max(f.turnoFin ?? -Infinity, ...tramos.map((x) => x.fin));
  if (!Number.isFinite(desde) || !Number.isFinite(hasta) || hasta <= desde) return unido ? <ResumenDelTurno f={f} t={t} calculadoAt={ahora} hub={unido.hub} /> : null;
  const pos = (msx: number) => `${((msx - desde) / (hasta - desde)) * 100}%`;
  const ancho = (a: number, b: number) => `${Math.max(0.6, ((b - a) / (hasta - desde)) * 100)}%`;
  const apagado = (i: number) => (foco != null && foco !== i ? "opacity-25" : "");
  const trabajo = tramos.filter((x) => x.tipo === "trabajo");
  const tiempoCorto = (seg: number) => (seg < 60 ? t("hr.turno.paso.seg", { n: Math.max(1, Math.round(seg)) }) : duracion(t, Math.round(seg / 60)));
  // Fuera de cámara con su color y sin pantalla con el ámbar: igual que la barra de Shift.
  const colorDe = (x: Evento) => (x.tipo === "sin_camara" ? (x.pantalla ? COLOR_BARRA.sinCamara : COLOR_BARRA.fueraCamara) : COLOR_EVENTO[x.tipo]);
  const nombreDe = (x: Evento, avisos: Aviso[] = x.aviso ? [x.aviso] : []) => {
    const k = avisos[0] ? MOTIVO_AVISO[avisos[0].tipo] : undefined;
    if (k) return mayuscula(t(k));
    if (x.hub) return `${t("hr.turno.franja.hub")}: ${t(claveDeEvento(x.hub)).toLocaleLowerCase()}`;
    if (x.tipo === "sin_camara") return t(x.pantalla ? "hr.turno.franja.sinPantalla" : "hr.turno.franja.fueraCamara");
    return t(ETIQUETA_EVENTO[x.tipo]);
  };
  // LO REPETIDO, JUNTO, Y LO GRAVE ARRIBA (Alvaro, 07/12/2026): varios renglones iguales
  // son uno («3 veces · 2 min en total») que se abre para ver cada hora; cámara, pantalla,
  // Cowork y actividad van arriba, y baño, almuerzo e internet abajo, más apagados.
  // Dentro de lo grave, primero lo que más sumó.
  const secciones = (() => {
    const grupos = new Map<string, { clave: string; que: string; tema: TemaLlamado; grave: boolean; seg: number; items: Incidente[] }>();
    for (const inc of incidentes) {
      if (fuera(inc.x)) continue;
      const tema = situacionDe(inc.x);
      const que = nombreDe(inc.x, inc.avisos);
      const clave = `${tema}|${que}`;
      const g = grupos.get(clave) ?? { clave, que, tema, grave: !SITUACION_NORMAL.has(tema), seg: 0, items: [] };
      g.seg += segundosDe(inc.x);
      g.items.push(inc);
      grupos.set(clave, g);
    }
    const todos = [...grupos.values()];
    return [
      { k: "grave" as const, grupos: todos.filter((g) => g.grave).sort((a, b) => b.seg - a.seg || b.items.length - a.items.length) },
      { k: "normal" as const, grupos: todos.filter((g) => !g.grave) },
    ].filter((sec) => sec.grupos.length > 0);
  })();
  const RAYA = "border-t border-border/70 first:border-t-0 dark:border-border/40";
  /** Lo que se dice de una cosa: lo usan el renglón y la ventanita de la raya. */
  const datosDe = ({ x, avisos }: Incidente) => {
    const a = avisos[0];
    const puntual = x.tipo === "aviso" || x.tipo === "hub";
    const sigue = f.enCurso && !puntual && ahora - x.fin < 90_000;
    const seg = segundosDe(x);
    const sinCorregir = x.tipo === "aviso" && !!a?.tipo && a.cerradoAt == null;
    // A la derecha, solo cuánto duró (o que sigue / no se corrigió).
    const derecha = x.hub ? ""
      : x.tipo === "aviso" ? (!a?.tipo ? "" : sinCorregir ? t(f.enCurso ? "hr.turno.paso.sigue" : "hr.turno.paso.noCorrigio") : tiempoCorto(seg))
      : sigue ? t("hr.turno.paso.enCurso", { d: tiempoCorto(seg) }) : tiempoCorto(seg);
    const finDelAviso = x.tipo === "aviso" && a?.cerradoAt != null && a.cerradoAt - x.inicio >= 60_000 ? a.cerradoAt : null;
    const cuando = finDelAviso != null ? `${horaCorta(x.inicio)} – ${hora(finDelAviso)}` : puntual ? hora(x.inicio) : `${horaCorta(x.inicio)} – ${hora(x.fin)}`;
    // Debajo, chiquito: si Argos le habló (y cuántas veces) y si se avisó al jefe.
    const llamados = avisos.reduce((n, v) => n + (v.frases?.length ?? 0), 0);
    const notas = [
      a?.tipo ? (llamados > 1 ? t("hr.paso.llamados", { n: llamados }) : t("hr.turno.paso.argosAviso")) : "",
    ].filter(Boolean);
    const jefe = avisos.some((v) => v.escalado);
    const evDetalle: Evento = x.tipo === "sin_camara" && a ? { tipo: "aviso", inicio: x.inicio, fin: x.fin, aviso: a } : x;
    const hastaFoto = x.tipo === "aviso" ? (a?.cerradoAt ?? null) : sigue ? null : x.fin;
    // En lo del Hub no hay duración: a la derecha va quién fue (él o una falla).
    const quien = x.hub ? quienFue(x.hub) : null;
    return { seg, sinCorregir, derecha, cuando, notas, jefe, evDetalle, hastaFoto, deCamara: situacionDe(x) === "camara",
      quien: quien ? { texto: t(QUIEN_HUB[quien] ?? "hr.hubHist.quien.dudoso"), propio: quien === "proposito" } : null };
  };
  let puesto = 0;
  // UN SOLO TONO (Alvaro, 08/12/2026: «se mira raro tener dos colores ahí»): en el día unido
  // el renglón va sangrado; si se pintara al abrirlo o al pasar por encima, el fondo
  // empezaría a media fila y dejaría una franja de otro tono a la izquierda.
  const renglon = (inc: Incidente, hijo: boolean) => {
    const { x, i, avisos } = inc;
    const d = datosDe(inc);
    const flecha = detalle ? <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${abierto === i ? "rotate-180" : ""}`} aria-hidden /> : null;
    // EN EL CELULAR (Alvaro, 27/11/2026: «estética en el teléfono»): qué fue arriba,
    // entero, y la hora debajo, chiquita. Desde sm, la hora tiene su columna.
    const contenido = (
      <>
        <span className={`h-2.5 w-2.5 rounded-sm ${colorDe(x)}`} aria-hidden />
        <span className="hidden tabular-nums text-muted-foreground sm:block">{d.cuando}</span>
        <span className="min-w-0">
          {!hijo && <span className="block font-medium leading-snug">{nombreDe(x, avisos)}</span>}
          <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs leading-snug text-muted-foreground">
            <span className="tabular-nums sm:hidden">{d.cuando}{d.notas.length > 0 ? " ·" : ""}</span>
            {d.notas.join(" · ")}
            {d.jefe && <span className={`rounded-full px-2 py-px text-[11px] font-medium ${PASTILLA.sinCamara}`}>{t("hr.turno.paso.escalado")}</span>}
          </span>
        </span>
        <span className="flex items-center justify-end gap-2 text-right tabular-nums">
          {d.quien
            ? <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${d.quien.propio ? "bg-warning/15 text-warning" : "bg-foreground/[0.06] text-muted-foreground"}`}>{d.quien.texto}</span>
            : d.derecha ? <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${d.sinCorregir ? PASTILLA.aviso : PASTILLA.neutro}`}>{d.derecha}</span> : null}
          {flecha}
        </span>
      </>
    );
    return (
      <li key={i} className={`tablero-sube ${RAYA}`} style={{ ["--retraso" as string]: `${Math.min(puesto++, 12) * 35}ms` }} onMouseEnter={() => setFoco(i)}>
        {detalle ? (
          <button type="button" aria-expanded={abierto === i} onClick={() => setAbierto(abierto === i ? null : i)}
            className={`${FILA_PASO} ${unido ? "" : `${foco === i || abierto === i ? "bg-foreground/[0.06]" : ""} hover:bg-foreground/[0.06]`}`}>
            {contenido}
          </button>
        ) : (
          <div className={`${FILA_PASO} ${foco === i && !unido ? "bg-foreground/[0.06]" : ""}`}>{contenido}</div>
        )}
        {fotos && d.deCamara && (
          <div data-testid="fotos-de-camara" className="pl-[2.75rem] pr-4 empty:hidden sm:pl-[11rem] [&>*]:pb-3">{fotos(x.inicio, d.hastaFoto)}</div>
        )}
        {detalle && abierto === i && (
          <div className="mb-3 ml-[2.75rem] mr-4 rounded-panel border border-border/40 bg-foreground/[0.02] p-3 sm:ml-[11rem]">{detalle(d.evDetalle)}</div>
        )}
      </li>
    );
  };
  // La cosa de la ventanita: el pedazo tocado o, si era un aviso que cae en un rato, ese rato.
  const deLaVentana = ventana == null ? null
    : incidentes.find((inc) => inc.i === ventana) ?? incidentes.find((inc) => !!eventos[ventana]?.aviso && inc.avisos.includes(eventos[ventana].aviso!)) ?? null;
  const dv = deLaVentana ? datosDe(deLaVentana) : null;
  const leyenda = foco != null && eventos[foco]
    ? `${nombreDe(eventos[foco])} · ${eventos[foco].inicio === eventos[foco].fin ? hora(eventos[foco].inicio) : `${horaCorta(eventos[foco].inicio)} – ${hora(eventos[foco].fin)}`}`
    : sobreTrabajo != null && trabajo[sobreTrabajo]
      ? `${t("hr.turno.franja.trabajo")} · ${horaCorta(trabajo[sobreTrabajo].inicio)} – ${hora(trabajo[sobreTrabajo].fin)}` : "";
  const raya = (
    <>
      {/* La raya, más alta, con cada pedazo numerado por su línea de abajo. */}
      <div className="tablero-revela relative h-3.5 overflow-hidden rounded-full bg-foreground/[0.06]" onMouseLeave={() => { setFoco(null); setSobreTrabajo(null); }}>
        {trabajo.map((x, i) => (
          <div key={`t${i}`} onMouseEnter={() => { setFoco(null); setSobreTrabajo(i); }}
            className={`absolute inset-y-0 ${COLOR_FRANJA.trabajo} transition-opacity ${foco != null || sit != null ? "opacity-25" : ""}`}
            style={{ left: pos(x.inicio), width: ancho(x.inicio, x.fin) }} />
        ))}
        {eventos.map((x, i) => (
          <button key={i} type="button" data-pedazo={i} onMouseEnter={() => { setSobreTrabajo(null); setFoco(i); }} onFocus={() => setFoco(i)} onClick={() => setVentana(i)}
            aria-label={`${nombreDe(x)} · ${x.inicio === x.fin ? hora(x.inicio) : `${horaCorta(x.inicio)} – ${hora(x.fin)}`}`}
            className={`absolute inset-y-0 cursor-pointer transition-opacity before:absolute before:inset-y-0 before:-inset-x-1 before:content-[''] ${colorDe(x)} ${x.inicio === x.fin ? "w-1 rounded-full" : ""} ${fuera(x) ? "opacity-15" : apagado(i)} ${foco === i ? "z-10 ring-2 ring-foreground/70" : ""}`}
            style={{ left: pos(x.inicio), ...(x.inicio === x.fin ? {} : { width: ancho(x.inicio, x.fin) }) }} />
        ))}
        {f.enCurso && ahora < hasta && (
          <>
            <div className="absolute inset-y-0 right-0 bg-background/40" style={{ left: pos(ahora) }} />
            <div className="absolute inset-y-0 w-0.5 rounded-full bg-foreground" style={{ left: pos(ahora) }} />
          </>
        )}
      </div>
      <div className="mt-1.5 flex items-baseline justify-between gap-3 text-[10px] tabular-nums text-muted-foreground/70">
        <span className="shrink-0">{hora(desde)}</span>
        <span data-testid="leyenda-raya" aria-live="polite" className={`min-w-0 truncate text-xs ${leyenda ? "text-foreground" : ""}`}>{leyenda || (eventos.length > 0 ? t("hr.turno.paso.tocaLaRaya") : "")}</span>
        <span className="shrink-0">{hora(hasta)}</span>
      </div>

      {/* LA VENTANITA DEL PEDAZO: qué fue, a qué hora, cuánto duró, lo que dijo Argos y las fotos. */}
      <Dialog open={!!deLaVentana} onOpenChange={(o) => { if (!o) setVentana(null); }}>
        <DialogContent className="rojo-amable max-h-[85vh] max-w-lg overflow-y-auto">
          {deLaVentana && dv && (
            <div className="flex flex-col gap-4">
              <div className="flex items-start gap-3 pr-6">
                <span className={`mt-1.5 h-3 w-3 shrink-0 rounded-sm ${colorDe(deLaVentana.x)}`} aria-hidden />
                <div className="min-w-0">
                  <DialogTitle className="text-base font-semibold leading-snug">{nombreDe(deLaVentana.x, deLaVentana.avisos)}</DialogTitle>
                  <DialogDescription className="mt-1 text-sm tabular-nums text-muted-foreground">
                    {[dv.cuando, dv.derecha, dv.quien?.texto, ...dv.notas].filter(Boolean).join(" · ")}
                    {dv.jefe && <span className="text-warning"> · {t("hr.turno.paso.escalado")}</span>}
                  </DialogDescription>
                </div>
              </div>
              {fotos && dv.deCamara && <div className="empty:hidden">{fotos(deLaVentana.x.inicio, dv.hastaFoto)}</div>}
              {detalle && <div>{detalle(dv.evDetalle)}</div>}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );

  if (unido) {
    const av = avanceDelTurno(t, f, ahora);
    const veces = (n: number) => (n === 1 ? t("hr.turno.paso.vez") : t("hr.turno.paso.veces", { n }));
    type FilaUnida = { k: string; etq: string; color: string; palabras: string; dato: string; tono: TonoRueda; lineas: LineaMas[]; items: Incidente[] };
    const deCelda = (k: string, etq: string, x: Celda, items: Incidente[] = []): FilaUnida => ({
      k, etq, color: x.tenue ? "bg-foreground/15" : COLOR_FILA[k], ...textoDeCelda(t, x),
      tono: x.tenue ? "apagado" : TONO_DE_NIVEL[x.nivel], lineas: masDeLaTarjeta(t, k, f, unido.hub, ahora, av.lleva, av.de), items,
    });
    // CADA COSA GRAVE, SU FILA (cámara, pantalla, fuera de Cowork, sin actividad): solo si
    // pasó ese día. Roja si algo quedó sin corregir o llegó al jefe; si no, ámbar.
    const temas: FilaUnida[] = resumen.filter((r) => r.grave && !(r.k === "hub" && unido.hub)).map((r) => {
      const items = incidentes.filter((inc) => situacionDe(inc.x) === r.k);
      const ds = items.map(datosDe);
      const nombres = [...new Set(items.map((inc) => nombreDe(inc.x, inc.avisos)))].slice(0, 2).map((n, i) => (i ? n.toLocaleLowerCase() : n)).join(", ");
      return { k: r.k, etq: t(ETIQUETA_SITUACION[r.k]), color: items[0] ? colorDe(items[0].x) : COLOR_BARRA.aviso,
        palabras: [nombres, r.seg >= 1 ? t("hr.turno.paso.enTotal", { d: tiempoCorto(r.seg) }) : "", ds.some((d) => d.jefe) ? t("hr.turno.paso.escalado") : ""].filter(Boolean).join(" · "),
        dato: veces(r.veces), tono: ds.some((d) => d.sinCorregir || d.jefe) ? "mal" : "ojo", lineas: [], items };
    });
    const filas: FilaUnida[] = [
      deCelda("llegada", t("hr.turno.col.llegada"), celdaLlegada(t, f) as Celda),
      ...(temas.length ? temas : [deCelda("avisos", t("hr.turno.col.avisos"), celdaAvisos(t, f) as Celda)]),
      deCelda("comida", t("hr.turno.col.comida"), celdaComida(t, f, ahora)),
      deCelda("bano", t("hr.turno.col.bano"), celdaBano(t, f, ahora)),
      deCelda("conexion", t("hr.turno.col.conexion"), celdaConexion(t, f) as Celda, incidentes.filter((inc) => situacionDe(inc.x) === "internet")),
      ...(unido.hub ? [deCelda("hub", t("hr.turno.col.hub"), celdaHub(t, unido.hub) as Celda, incidentes.filter((inc) => situacionDe(inc.x) === "hub"))] : []),
    ];
    const CAJA = "tablero-sube group flex w-full items-center gap-3 border-t border-border/70 px-5 py-3 text-left transition-colors dark:border-border/40";
    return (
      <div data-testid="tablero-turno" className="overflow-hidden rounded-card border border-border/80 dark:border-border/40">
        <div className="tablero-sube px-5 pb-3 pt-4">
          <CabeceraDelTurno t={t} av={av} />
          {raya}
        </div>
        <ul className="flex flex-col" onMouseLeave={() => setFoco(null)}>
          {filas.map((fila, n) => {
            const hayMas = fila.lineas.length > 0 || fila.items.length > 0;
            // SOLO LO QUE IMPORTA ABRE SOLO: las filas en ámbar o rojo; las que van bien, cerradas.
            const abreSola = fila.tono === "ojo" || fila.tono === "mal";
            const abierta = hayMas && filasTocadas.has(fila.k) !== abreSola;
            const cuerpo = (
              <>
                <span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${fila.color}`} aria-hidden />
                <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-4">
                  <span className="block shrink-0 text-sm font-medium sm:w-36">{fila.etq}</span>
                  {fila.palabras && <span className="block min-w-0 text-xs leading-snug tabular-nums text-muted-foreground sm:text-[13px]">{fila.palabras}</span>}
                </span>
                <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${PASTILLA_FILA[fila.tono]}`}>{fila.dato}</span>
                <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-muted-foreground/60 transition-transform ${abierta ? "rotate-180" : ""} ${hayMas ? "" : "invisible"}`} aria-hidden />
              </>
            );
            const estilo = { ["--retraso" as string]: `${80 + n * 50}ms` };
            return (
              <li key={fila.k} data-fila={fila.k}>
                {hayMas ? (
                  <button type="button" data-tarjeta={fila.k} aria-expanded={abierta}
                    onClick={() => setFilasTocadas((v) => { const s = new Set(v); if (s.has(fila.k)) s.delete(fila.k); else s.add(fila.k); return s; })}
                    className={`${CAJA} hover:bg-foreground/[0.03] focus-visible:bg-foreground/[0.045] focus-visible:outline-none`} style={estilo}>{cuerpo}</button>
                ) : (
                  <div data-tarjeta={fila.k} className={CAJA} style={estilo}>{cuerpo}</div>
                )}
                {abierta && (
                  <div data-testid={`mas-${fila.k}`} className="tablero-sube bg-foreground/[0.025] pb-3">
                    {fila.lineas.length > 0 && <div className="pl-[2.75rem] pr-5"><LineasMas lineas={fila.lineas} /></div>}
                    {fila.items.length > 0 && <ul className="ml-[1.625rem] flex flex-col">{fila.items.map((inc) => renglon(inc, false))}</ul>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  return (
    <div className="px-4 py-4">
      {!sinTitulo && <p className="mb-3 text-xs font-medium text-muted-foreground">{t("hr.turno.paso.titulo")}</p>}
      {raya}

      {/* LOS NÚMEROS DE ARRIBA SON EL FILTRO (07/12/2026): antes había un resumen y, debajo,
          otra fila de pestañas con números distintos. Ahora es una sola fila: cada número
          se toca para ver solo eso, y se toca otra vez para volver a todo. */}
      {resumen.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          {/* LA FRANJA DE CASILLAS DE SHIFT (Alvaro, 08/12/2026: «se ocupa más estética de este
              lado»): marco fino, casillas parejas con línea entre ellas, la elegida con su rayita. */}
          <div role="tablist" aria-label={t("hr.turno.sit.titulo")} data-testid="resumen-grave"
            className="flex min-w-0 flex-1 overflow-hidden rounded-card border border-border/80 dark:border-border/40 [&>*:not(:first-child)]:border-l [&>*]:border-border/70 dark:[&>*]:border-border/40">
            {resumen.map((r) => {
              const activa = sit === r.k;
              return (
                <button key={r.k} type="button" role="tab" aria-selected={activa} data-situacion={r.k}
                  onClick={() => { setSit(activa ? null : r.k); setAbierto(null); setFoco(null); }}
                  className={`relative flex min-w-0 flex-1 flex-col items-center gap-0.5 px-2 py-2.5 text-center transition focus-visible:outline-none focus-visible:bg-foreground/[0.05] ${activa ? CASILLA_ELEGIDA : "hover:bg-foreground/[0.03]"} ${sit != null && !activa ? "opacity-50" : ""}`}>
                  <span className="flex max-w-full items-center gap-1.5 text-xs text-muted-foreground">
                    {r.grave && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${COLOR_BARRA.aviso}`} aria-hidden />}
                    <span className="truncate">{t(ETIQUETA_SITUACION[r.k])}</span>
                  </span>
                  <span className={`tabular-nums leading-tight text-lg ${r.grave ? "font-semibold" : "font-medium text-muted-foreground"}`}>
                    {r.veces === 1 ? t("hr.turno.paso.vez") : <Sube n={r.veces}>{(v) => t("hr.turno.paso.veces", { n: v })}</Sube>}
                  </span>
                  <span className="text-[11px] tabular-nums text-muted-foreground">{r.seg >= 1 ? t("hr.turno.paso.enTotal", { d: tiempoCorto(r.seg) }) : " "}</span>
                </button>
              );
            })}
          </div>
          {sit != null && (
            <button type="button" onClick={() => { setSit(null); setAbierto(null); setFoco(null); }}
              className="rounded-full px-3 py-1.5 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
              {t("hr.turno.paso.verTodo")}
            </button>
          )}
        </div>
      )}

      {eventos.length === 0 ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <span className={`h-2.5 w-2.5 rounded-sm ${COLOR_FRANJA.trabajo}`} aria-hidden />{t("hr.turno.paso.nada")}
        </p>
      ) : (
        <div className="mt-4 flex flex-col gap-5" onMouseLeave={() => setFoco(null)}>
          {secciones.map((sec) => (
            <section key={sec.k} data-seccion={sec.k}>
              {secciones.length > 1 && <h4 className="mb-2 px-1 text-xs font-medium text-muted-foreground">{t(sec.k === "grave" ? "hr.turno.paso.sec.grave" : "hr.turno.paso.sec.normal")}</h4>}
              <ul className="flex flex-col overflow-hidden rounded-card border border-border/80 dark:border-border/40">
                {sec.grupos.map((g) => {
                  if (g.items.length === 1) return renglon(g.items[0], false);
                  // Lo grave que se repite poco abre solo (para ver sus fotos sin tocar nada).
                  const abreSolo = g.grave && g.items.length <= 3;
                  const abiertoG = gruposTocados.has(g.clave) !== abreSolo;
                  return (
                    <li key={g.clave} data-grupo className={`tablero-sube ${RAYA}`} style={{ ["--retraso" as string]: `${Math.min(puesto++, 12) * 35}ms` }}>
                      <button type="button" aria-expanded={abiertoG}
                        onClick={() => setGruposTocados((v) => { const n = new Set(v); if (n.has(g.clave)) n.delete(g.clave); else n.add(g.clave); return n; })}
                        className={`${FILA_PASO} hover:bg-foreground/[0.06]`}>
                        <span className={`h-2.5 w-2.5 rounded-sm ${colorDe(g.items[0].x)}`} aria-hidden />
                        <span className="hidden tabular-nums text-muted-foreground sm:block">{t("hr.turno.paso.veces", { n: g.items.length })}</span>
                        <span className="min-w-0">
                          <span className="block font-medium leading-snug">{g.que}</span>
                          <span className="block text-xs tabular-nums text-muted-foreground sm:hidden">{t("hr.turno.paso.veces", { n: g.items.length })}</span>
                        </span>
                        <span className="flex items-center justify-end gap-2 text-right tabular-nums">
                          {g.seg > 0 && <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${PASTILLA.neutro}`}>{t("hr.turno.paso.enTotal", { d: tiempoCorto(g.seg) })}</span>}
                          <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${abiertoG ? "rotate-180" : ""}`} aria-hidden />
                        </span>
                      </button>
                      {abiertoG && <ul className="flex flex-col bg-foreground/[0.015]">{g.items.map((inc) => renglon(inc, true))}</ul>}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}


/** Cómo va: lo que ya pasó del turno sin su comida y baño permitidos, lo que lleva de
 *  verdad y cuánto va atrás (Alvaro, 27/11/2026). */
function marchaDe(f: FilaTurno, calculadoAt: number) {
  if (f.turnoInicio == null) return null;
  const pasados = Math.max(0, Math.round((Math.min(calculadoAt, f.turnoFin ?? calculadoAt) - f.turnoInicio) / 60_000));
  const deberia = Math.max(0, pasados - Math.min(f.comidaMin, f.comidaTope) - Math.min(f.banoMin, f.banoTope));
  const lleva = minutosTrabajados(f);
  return { deberia, lleva, falta: Math.max(0, deberia - lleva) };
}

const TONO_DE_AVANCE = { trabajo: "bien", sinCamara: "ojo", aviso: "mal" } as const;

/** TODO LO QUE SE SABE DE UNA TARJETA DEL TABLERO (Alvaro, 08/12/2026: «cuando me pongo
 *  encima me debería dar más información; siento que me estás quitando información»):
 *  al pasar por encima sale una ventanita con el desglose entero — cada salida con su
 *  hora, cada aviso con cómo terminó, el horario contra lo que marcó… */
type LineaMas = { a: string; b: string; tono?: "mal" | "ojo";
  /** En dos renglones (qué fue arriba, el detalle debajo): para los avisos, que son frases largas. */
  apilada?: boolean };
function masDeLaTarjeta(t: Tr, k: string, f: FilaTurno, hub: ResumenHub | undefined, ahora: number, lleva: number, de: number): LineaMas[] {
  const L = (a: string, b: string, tono?: LineaMas["tono"]): LineaMas => ({ a, b, tono });
  const rango = (x: { inicio: number; fin: number | null }) => x.fin == null ? t("hr.turno.rangoAhora", { h: hora(x.inicio) })
    : hora(x.inicio).slice(-2) === hora(x.fin).slice(-2) ? `${horaCorta(x.inicio)} – ${hora(x.fin)}` : `${hora(x.inicio)} – ${hora(x.fin)}`;
  const salidas = (tramos: FilaTurno["comida"] | undefined, minutos: number, tope: number): LineaMas[] => {
    const { items, mas } = listaDeSalidas(tramos, ahora, 8);
    if (!items.length) return [];
    const abierta = k === "bano" ? f.banoAhora : f.comidaAhora;
    const ls = items.map((x) => x.fin == null && x.inicio !== abierta
      ? L(hora(x.inicio), t("hr.turno.pausas.pendiente"))
      : L(rango(x), duracion(t, x.min)));
    if (mas > 0) ls.push(L(t("hr.turno.yMas", { n: mas }), ""));
    ls.push(L(t("hr.turno.mas.total"), tope > 0 ? t("hr.turno.deTope", { a: duracion(t, minutos), b: duracion(t, tope) }) : duracion(t, minutos), tope > 0 && minutos > tope ? "mal" : undefined));
    return ls;
  };
  if (f.empiezaLuego) return [];
  switch (k) {
    case "llegada": {
      const ls: LineaMas[] = [];
      const conHorario = !f.sinHorario && f.turnoInicio != null && f.turnoFin != null;
      if (conHorario) ls.push(L(t("hr.turno.mas.horario"), `${hora(f.turnoInicio!)} – ${hora(f.turnoFin!)}`));
      if (f.llegada != null) {
        ls.push(L(t("hr.turno.mas.entro"), hora(f.llegada)));
        if (conHorario) ls.push(L(t("hr.turno.mas.puntual"), f.tardeMin != null ? t("hr.turno.tardeMin", { d: duracion(t, f.tardeMin) }) : t("hr.turno.mas.aTiempo"), f.tardeMin != null ? "ojo" : undefined));
      }
      if (f.salidaAt != null) {
        ls.push(L(t("hr.turno.mas.salio"), hora(f.salidaAt) + (f.antesMin != null ? ` · ${t("hr.turno.mas.antes", { d: duracion(t, f.antesMin) })}` : ""), f.antesMin != null ? "ojo" : undefined));
        if (f.cierre === "sistema" || f.cierre === "olvido") ls.push(L(t("hr.turno.mas.cierre"), t(f.cierre === "sistema" ? "hr.turno.cerroSistema" : "hr.turno.olvidoCerrar"), "ojo"));
      } else if (f.enCurso && f.llegada != null) ls.push(L(t("hr.turno.mas.salio"), t("hr.turno.enTurno")));
      if (f.llegada != null && de > 0) ls.push(L(t("hr.turno.mas.trabajo"), t("hr.turno.deTope", { a: duracion(t, lleva), b: duracion(t, de) })));
      return ls;
    }
    case "comida": {
      const ls = salidas(f.comida, f.comidaMin, f.comidaTope);
      if (ls.length && f.comidaFueraHoraMin) ls.push(L(t("hr.turno.mas.fueraHora"), duracion(t, f.comidaFueraHoraMin), "ojo"));
      return ls;
    }
    case "bano": return salidas(f.banoTramos, f.banoMin, f.banoTope);
    case "avisos": {
      const det = (f.avisosDet ?? []).filter((a) => a.tipo);
      const ls = det.slice(0, 8).map((a): LineaMas => ({ apilada: true, a: mayuscula(MOTIVO_AVISO[a.tipo] ? t(MOTIVO_AVISO[a.tipo]) : t(tipoAviso(a.tipo))),
        b: [hora(a.at), corrigioAviso(t, a, f.enCurso), a.escalado ? t("hr.turno.paso.escalado") : ""].filter(Boolean).join(" · "), tono: a.cerradoAt == null ? "mal" : undefined }));
      if (det.length > 8) ls.push(L(t("hr.turno.yMas", { n: det.length - 8 }), ""));
      if (ls.length && f.ignorados > 0) ls.push(L(t("hr.turno.mas.ignorados"), String(f.ignorados), "ojo"));
      return ls;
    }
    case "conexion": {
      if (f.conectadoMin === 0 && f.cortes === 0) return [];
      const pct = f.conectadoMin > 0 ? Math.round((f.activoMin / f.conectadoMin) * 100) : 0;
      return [
        L(t("hr.turno.mas.conectado"), duracion(t, f.conectadoMin)),
        L(t("hr.turno.mas.conTodo"), `${duracion(t, f.activoMin)} · ${pct}%`),
        L(t("hr.turno.mas.sinTodo"), f.sinCamPantMin > 0 ? duracion(t, f.sinCamPantMin) : t("hr.turno.mas.nada"), f.sinCamPantMin > 0 ? "ojo" : undefined),
        L(t("hr.turno.mas.cortes"), f.cortes ? t(f.cortes === 1 ? "hr.turno.corte1" : "hr.turno.cortes", { n: f.cortes, m: f.cortesMin }) : t("hr.turno.mas.nada"), f.cortes ? "ojo" : undefined),
      ];
    }
    case "hub": {
      if (!hub) return [];
      const veces = (n: number) => (n === 1 ? t("hr.turno.paso.vez") : t("hr.turno.paso.veces", { n }));
      const fallas = hub.salidasFalla + hub.pantallaFalla;
      return [
        hub.salidasPropias ? L(t("hr.turno.mas.salioSala"), veces(hub.salidasPropias) + (hub.minFuera > 0 ? ` · ${duracion(t, hub.minFuera)}` : ""), "ojo") : null,
        hub.pantallaQuitada ? L(t("hr.turno.mas.quitoPantalla"), veces(hub.pantallaQuitada) + (hub.minSinPantalla > 0 ? ` · ${duracion(t, hub.minSinPantalla)}` : ""), "ojo") : null,
        hub.camaraApagada ? L(t("hr.turno.mas.apagoCamara"), veces(hub.camaraApagada) + (hub.minSinCamara > 0 ? ` · ${duracion(t, hub.minSinCamara)}` : ""), "ojo") : null,
        fallas ? L(t("hr.turno.mas.fallas"), veces(fallas)) : null,
      ].filter((x): x is LineaMas => !!x);
    }
    default: return [];
  }
}
const TONO_LINEA = { mal: "text-destructive", ojo: "text-warning" } as const;
/** Cómo va el turno: lo que lleva, contra qué, el % y la frase (lo usan el resumen y el día unido). */
function avanceDelTurno(t: Tr, f: FilaTurno, calculadoAt: number) {
  const m = f.enCurso ? marchaDe(f, calculadoAt) : null;
  const mt = minutosTurno(f);
  const pct = m ? (m.deberia > 0 ? Math.min(1, m.lleva / m.deberia) : 1) : Math.min(1, mt ? minutosTrabajados(f) / mt : 0);
  const lleva = m ? m.lleva : minutosTrabajados(f);
  const de = m ? m.deberia : (mt ?? 0);
  const nivel = m ? nivelDeFalta(m.falta) : nivelDeParte(pct);
  const estado = m ? (m.falta > 5 ? t("hr.turno.atras", { d: duracion(t, m.falta) }) : t("hr.turno.alDia")) : t("hr.turno.num2.horasDe", { a: horasRedondas(lleva), b: horasRedondas(de) });
  return { enVivo: !!m, pct, lleva, de, nivel, estado };
}
function CabeceraDelTurno({ t, av }: { t: Tr; av: ReturnType<typeof avanceDelTurno> }) {
  const pctVisto = useSube(Math.round(av.pct * 100));
  return (
    <div className="mb-3 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-semibold">{t(av.enVivo ? "hr.turno.lista.avanceHoy" : "hr.turno.lista.turno")}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {t("hr.turno.v2.lleva")} {duracion(t, av.lleva)} · {t(av.enVivo ? "hr.turno.v2.deberia" : "hr.turno.v2.turno")} {duracion(t, av.de)}
        </p>
      </div>
      <AvanceFila arriba={`${pctVisto}%`} abajo={av.estado} tono={PASTILLA_AVANCE[av.nivel]} />
    </div>
  );
}
/** Lo corto de una celda para su fila: las palabras y el dato de la pastilla. */
function textoDeCelda(t: Tr, x: Celda): { palabras: string; dato: string } {
  const conLista = !!x.lista?.length;
  const soloNumero = /^\d+$/.test(x.arriba) && x.arriba !== "0";
  const dato = conLista ? x.abajo : soloNumero ? t(x.arriba === "1" ? "hr.turno.paso.vez" : "hr.turno.paso.veces", { n: Number(x.arriba) }) : (x.arriba || "—");
  // En la fila, lo corto (dos salidas y «y N más»); todo lo demás, al abrirla.
  const palabras = (conLista ? (x.lista!.length > 2 ? [x.lista![0], x.lista![1], t("hr.turno.yMas", { n: x.lista!.length - 2 })] : x.lista!) : x.abajo ? [x.abajo] : []).join(" · ");
  return { palabras, dato };
}
/** El desglose de una fila: qué a la izquierda, el dato a la derecha, con una línea fina entre cada uno. */
function LineasMas({ lineas }: { lineas: LineaMas[] }) {
  return (
    <dl className="flex max-w-xl flex-col text-sm">
      {lineas.map((l, j) => (
        <div key={j} className="flex items-baseline justify-between gap-4 border-t border-border/40 py-2 first:border-t-0">
          <dt className={`min-w-0 ${l.apilada ? "font-medium leading-snug text-foreground" : "tabular-nums text-muted-foreground"}`}>{l.a}</dt>
          <dd className={`shrink-0 text-right tabular-nums ${l.apilada ? "text-xs" : "font-medium"} ${l.tono ? TONO_LINEA[l.tono] : l.apilada ? "text-muted-foreground" : "text-foreground"}`}>{l.b}</dd>
        </div>
      ))}
    </dl>
  );
}

/** EL RESUMEN DEL TURNO, COMO TABLERO (Alvaro, 08/12/2026: «más como un dashboard, más
 *  bonito, con animaciones, que se mueva, las rueditas»). Arriba la rueda grande del
 *  avance; al lado, una rueda por cosa (llegada, comida, baño, avisos, conexión) con su
 *  dato y su detalle; abajo, los avisos de Argos por tipo en barras. Los textos son los
 *  mismos de siempre (celdaLlegada, celdaComida…): cambia cómo se ven, no qué dicen. */
export function ResumenDelTurno({ f, t, calculadoAt, hub, alTocar }: { f: FilaTurno; t: Tr; calculadoAt: number; hub?: ResumenHub;
  /** Al tocar una tarjeta (la ficha lleva a «Lo que pasó»). */
  alTocar?: (k: string) => void }) {
  const ll = celdaLlegada(t, f);
  const av = avanceDelTurno(t, f, calculadoAt);
  const { lleva, de } = av;

  type Tarjeta = { k: string; etq: string; x: Celda };
  const tarjetas: Tarjeta[] = [
    { k: "llegada", etq: t("hr.turno.col.llegada"), x: ll },
    { k: "comida", etq: t("hr.turno.col.comida"), x: celdaComida(t, f, calculadoAt) },
    { k: "bano", etq: t("hr.turno.col.bano"), x: celdaBano(t, f, calculadoAt) },
    // Los avisos, con el desglose entero en palabras («2 cámara apagada, 1 fuera de Cowork · 4 corrigió»).
    { k: "avisos", etq: t("hr.turno.col.avisos"), x: celdaAvisos(t, f) },
    { k: "conexion", etq: t("hr.turno.col.conexion"), x: celdaConexion(t, f) },
    ...(hub ? [{ k: "hub", etq: t("hr.turno.col.hub"), x: celdaHub(t, hub) as Celda }] : []),
  ];
  const [abiertaK, setAbiertaK] = useState<string | null>(null);

  return (
    // SIN CIRCULITOS (Alvaro, 08/12/2026: «¿de qué me sirve puro circulito? Ni se entiende»):
    // la misma lectura que una fila de Argos. Arriba, cómo va el turno en palabras y la
    // barra del día con sus colores; debajo, una fila por cosa —el color de su pedazo en la
    // barra, qué es, qué pasó en palabras y, a la derecha, la pastilla con el dato (verde si
    // va bien, ámbar u rojo si hay algo que mirar). Al pasar por encima, el desglose entero.
    <div data-testid="tablero-turno" className="overflow-hidden rounded-card border border-border/80 dark:border-border/40">
      <div className="tablero-sube px-5 pb-4 pt-4">
        <CabeceraDelTurno t={t} av={av} />
        <Franja f={f} t={t} ahora={calculadoAt} />
      </div>

      <ul className="flex flex-col">
        {tarjetas.map(({ k, etq, x }, i) => {
          const { palabras, dato } = textoDeCelda(t, x);
          const tono: TonoRueda = x.tenue ? "apagado" : TONO_DE_NIVEL[x.nivel];
          const mas = masDeLaTarjeta(t, k, f, hub, calculadoAt, lleva, de);
          const abierta = abiertaK === k && mas.length > 0;
          const cuerpo = (
            <>
              <span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${x.tenue ? "bg-foreground/15" : COLOR_FILA[k]}`} aria-hidden />
              <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-4">
                <span className="block shrink-0 text-sm font-medium sm:w-36">{etq}</span>
                {palabras && <span className="block min-w-0 text-xs leading-snug tabular-nums text-muted-foreground sm:text-[13px]">{palabras}</span>}
              </span>
              <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${PASTILLA_FILA[tono]}`}>{dato}</span>
              <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-muted-foreground/60 transition-transform ${abierta ? "rotate-180" : ""} ${mas.length ? "" : "invisible"}`} aria-hidden />
            </>
          );
          const CAJA = "tablero-sube group flex w-full items-center gap-3 border-t border-border/70 px-5 py-3 text-left transition-colors dark:border-border/40";
          const estilo = { ["--retraso" as string]: `${80 + i * 60}ms` };
          return (
            <li key={k}>
              {mas.length ? (
                <button type="button" data-tarjeta={k} aria-expanded={abierta} onClick={() => setAbiertaK(abierta ? null : k)}
                  className={`${CAJA} hover:bg-foreground/[0.03] focus-visible:bg-foreground/[0.045] focus-visible:outline-none ${abierta ? "bg-foreground/[0.03]" : ""}`} style={estilo}>{cuerpo}</button>
              ) : (
                <div data-tarjeta={k} className={CAJA} style={estilo}>{cuerpo}</div>
              )}
              {/* EL DESGLOSE, HACIA ABAJO (Alvaro, 08/12/2026: «ya no te da el desglose para abajo…
                  ahora me manda para What happened, no tiene sentido»): al tocar la fila se abre
                  ahí mismo, alineado con el texto; ir a «Lo que pasó» es un enlace aparte. */}
              {abierta && (
                <div data-testid={`mas-${k}`} className="tablero-sube bg-foreground/[0.03] pb-4 pl-[2.75rem] pr-5">
                  <LineasMas lineas={mas} />
                  {alTocar && (
                    <button type="button" onClick={() => alTocar(k)}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
                      {t("hr.turno.mas.verTodo")}<ChevronRight className="h-3 w-3" aria-hidden />
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}


export function TurnoTabla() {
  const { t } = useLanguage();
  const navegar = useNavigate();
  const [params, setParams] = useSearchParams();
  const hoy = hoyEnBogota();
  const diaURL = params.get("dia");
  const dia = diaURL && /^\d{4}-\d{2}-\d{2}$/.test(diaURL) && diaURL <= hoy ? diaURL : hoy;
  const esHoy = dia === hoy;
  const irA = (d: string) => setParams((prev) => { const n = new URLSearchParams(prev); n.set("t", "turno"); if (d === hoy) n.delete("dia"); else n.set("dia", d); return n; }, { replace: true });

  const q = useTurnoTabla(dia, esHoy);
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
  // DESDE EL DASHBOARD (01/12/2026): ?ver=activos|problemas|noVinieron abre esa vista,
  // en todos los turnos (?turno=todos), para que el número sea el mismo de allá.
  const verURL = params.get("ver");
  const VISTAS_URL: Filtro[] = ["activos", "problemas", "noVinieron", "tarde", "ignoro", "fueraCamara", "trabajaron", "todos"];
  const vistaURL = verURL && (VISTAS_URL as string[]).includes(verURL) ? (verURL as Filtro) : null;
  const [filtro, setFiltro] = useState<Filtro>(vistaURL ?? (esHoy ? "activos" : "trabajaron"));
  // «Activos ahora» y «Con problemas» solo existen hoy: en otro día se cae a «Trabajaron», y al volver a hoy, a «Activos ahora».
  useEffect(() => {
    setFiltro((f) => (!esHoy && (f === "activos" || f === "problemas") ? "trabajaron" : f));
  }, [esHoy]);
  // ?gente=mia (el Dashboard de un jefe): solo la gente que cuelga de su grupo en el organigrama.
  const { user } = useAuth();
  const soloMiGente = params.get("gente") === "mia";
  const org = useOrganigrama();
  const miGente = useMemo(
    () => (soloMiGente && org.data && user?.id ? genteDebajoDe(org.data, user.id) : null),
    [soloMiGente, org.data, user?.id],
  );
  const quitarMiGente = () => setParams((prev) => { const n = new URLSearchParams(prev); n.delete("gente"); return n; }, { replace: true });
  // El turno elegido: el id de un turno de la empresa (o «am/pm/madrugada» si la
  // lista de la empresa no carga).
  const [turno, setTurno] = useState<string | null>(null);
  const [buscar, setBuscar] = useState("");
  const [abiertoId, setAbiertoId] = useState<string | null>(null);
  // LA CALIDAD TAMBIÉN SE ELIGE (Alvaro, 29/11/2026: «no sirven todos igual»): Pantalla,
  // Cámara o Atención ordena la lista de peor a mejor y cada fila muestra ese número.
  // Tocarla otra vez, o cualquier número de arriba, vuelve a lo de antes.
  const [metrica, setMetrica] = useState<Metrica | null>(null);


  const filas = useMemo(() => (q.data?.filas ?? []).filter((f) => !miGente || miGente.has(f.userId)), [q.data, miGente]);
  // LOS TURNOS DE LA EMPRESA (27/11/2026): los botones salen de la lista de la
  // empresa (Ajustes → Empresa). Cada persona va en el suyo, o en el de su puesto,
  // o en el que contiene su hora de entrada. Sin lista: AM / PM / Madrugada por hora.
  const turnosEmp = useTurnosEmpresa();
  const catalogo = useMemo(() => (turnosEmp.data?.turnos ?? []).filter((x) => x.activa), [turnosEmp.data]);
  const turnosGente = useTurnosDeLaGente(useMemo(() => filas.map((f) => f.userId), [filas]));
  const opcionesTurno: Array<[string, string]> = catalogo.length
    ? catalogo.map((x) => [x.id, x.nombre])
    : JORNADAS.map((j): [string, string] => [j, t(j === "am" ? "hr.turno.jornada.am" : j === "pm" ? "hr.turno.jornada.pm" : "hr.turno.jornada.madrugada")]);
  // Quien elige entre varios horarios va en el que eligió ese día (lib/turnoTabla → turnoDeLaFila).
  const turnoDe = useMemo(() => (f: FilaTurno): string | null =>
    turnoDeLaFila(f, catalogo, turnosGente.data?.get(f.userId)?.turno_id), [catalogo, turnosGente.data]);
  const soloTurno = useMemo(() => filas.filter((f) => !turno || turnoDe(f) === turno), [filas, turno, turnoDe]);
  // EL FILTRO (Alvaro, 28/11/2026): situación de ahora (solo hoy), área y posición.
  // Dentro de un grupo suma; entre grupos se cruza. Quien tiene dos posiciones sale en las dos.
  const [filtros, setFiltros] = useState<FiltrosShift>(SIN_FILTROS);
  const posGente = usePosicionesDeLaGente(useMemo(() => filas.map((f) => f.userId), [filas]));
  const posDatos = posGente.data;
  const posicionDe = useCallback((id: string) => [...new Set((posDatos?.get(id) ?? []).map((x) => x.posicion))].join(" · "), [posDatos]);
  const delTurno = useMemo(() => {
    const pos = posGente.data;
    return soloTurno.filter((f) => {
      if (esHoy && filtros.situaciones.length && !filtros.situaciones.includes(f.situacion)) return false;
      const suyas = pos?.get(f.userId) ?? [];
      if (filtros.posiciones.length && !suyas.some((x) => filtros.posiciones.includes(x.posicion_id))) return false;
      if (filtros.areas.length && !suyas.some((x) => x.area_id && filtros.areas.includes(x.area_id))) return false;
      if (filtros.tipos?.length && !filtros.tipos.includes(f.tipoHorario ?? "fijo")) return false;
      return true;
    });
  }, [soloTurno, filtros, posGente.data, esHoy]);
  const opcionesFiltro = useMemo(() => {
    const pos = new Map<string, OpcionFiltro>(), areas = new Map<string, OpcionFiltro>();
    const sit = Object.fromEntries(SITUACIONES.map((x) => [x, 0])) as Record<Situacion, number>;
    const tipos: Partial<Record<TipoHorario, number>> = {};
    for (const f of soloTurno) {
      sit[f.situacion]++;
      const tp = f.tipoHorario ?? "fijo";
      tipos[tp] = (tipos[tp] ?? 0) + 1;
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
    return { sit, tipos, pos: [...pos.values()].sort(porNombre), areas: [...areas.values()].sort(porNombre) };
  }, [soloTurno, posGente.data]);
  // ARRANCA EN EL TURNO QUE CORRE AHORA (Alvaro, 27/11/2026: «que te desplegara el
  // PM by default o en la hora que estés»), y en «Activos ahora». Solo hoy (29/11/2026:
  // en un día pasado arranca en «Todos»; si el turno de ahora está vacío y otros no,
  // también «Todos»: lib/turnoTabla → turnoPorDefecto). Si la persona elige un turno, se respeta.
  // ?turno=todos: arranca en «Todos» (viene del Dashboard).
  const [turnoElegido, setTurnoElegido] = useState(params.get("turno") === "todos");
  useEffect(() => {
    // Espera a saber la lista de la empresa (si no, elegiría «pm» y luego no casa con sus turnos) y la gente.
    if (turnoElegido || turnosEmp.isLoading || q.isLoading) return;
    const ahora = new Date().toLocaleTimeString("en-GB", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hour12: false });
    const actual = catalogo.length ? catalogo.find((x) => horaEnTurno(ahora, x))?.id : jornadaDe(ahora);
    setTurno(turnoPorDefecto(esHoy, actual, filas.filter((f) => turnoDe(f) === actual).length, filas.length));
  }, [catalogo, esHoy, turnoElegido, turnosEmp.isLoading, q.isLoading, filas, turnoDe]);
  // PANTALLA · CÁMARA · FOCO POR TURNO (Alvaro, 27/11/2026: Workday se va y lo útil
  // pasa aquí): los mismos números que tenía Workday (useTurnoPersonas, el día entero).
  const { personas: medidas } = useTurnoPersonas(dia, 0, 24, true);
  // EL HUB DE LOS SUPERVISORES (27/11/2026: la pestaña «Hub history» pasa aquí).
  const medidaDe = useMemo(() => new Map(medidas.map((p) => [p.userId, p])), [medidas]);
  // PESADO POR TIEMPO (29/11/2026): quien estuvo conectado 32 min no pesa como quien
  // estuvo 8 h (pantalla y cámara, por sus horas conectado; atención, por sus pantallas revisadas).
  const promedioDe = (gente: FilaTurno[], f: (p: PersonaTurno) => number | null, peso: (p: PersonaTurno) => number) =>
    promedioPesado(gente.map((g) => medidaDe.get(g.userId)).filter((p): p is PersonaTurno => !!p && !p.sinNota).map((p) => ({ v: f(p), peso: peso(p) })));
  const pasa = (f: FilaTurno, k: Filtro) =>
    k === "todos" ? true
      : k === "activos" ? f.activoAhora
      : k === "problemas" ? conProblemaAhora(f)
      // «Vinieron» = marcaron entrada (Alvaro, 29/11/2026); conectado sin marcar no cuenta.
      : k === "trabajaron" || k === "mejores" || k === "peores" ? vino(f)
        : k === "noVinieron" ? noHaVenido(f)
          : k === "tarde" ? f.tardeMin != null
            : k === "fueraCamara" ? fueraDeCamara(f) != null
              : f.ignorados > 0;
  /** Qué parte de su turno trabajó (0–1), o null si no hay turno. */
  // Sobre las horas PAGADAS (las de su pestaña Pago), igual que el grupo y los números de arriba.
  const parte = (f: FilaTurno) => { const m = minutosTurno(f); return m ? minutosPagados(f) / m : null; };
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
  /** El número de la calidad elegida para una persona (0–100), o null si no hay. */
  const valorMetrica = (f: FilaTurno, k: Metrica): number | null => {
    const p = medidaDe.get(f.userId);
    if (!p || p.sinNota) return null;
    const v = k === "pantalla" ? p.pantallaPct : k === "camara" ? p.camaraPct : p.atencionPct;
    return v == null ? null : Math.round(v);
  };
  const vistas = useMemo(
    () => {
      // El buscador también encuentra por Posición («closer», «chatter»).
      const xs = delTurno.filter((f) => pasa(f, filtro) && (!texto || f.nombre.toLocaleLowerCase().includes(texto) || posicionDe(f.userId).toLocaleLowerCase().includes(texto)));
      if (metrica) {
        // De peor a mejor; quien no tiene ese dato, al final.
        return [...xs].sort((a, b) => {
          const va = valorMetrica(a, metrica), vb = valorMetrica(b, metrica);
          if (va == null || vb == null) return va == null && vb == null ? a.nombre.localeCompare(b.nombre) : va == null ? 1 : -1;
          return va - vb || a.nombre.localeCompare(b.nombre);
        });
      }
      if (filtro === "mejores" || filtro === "peores") {
        const signo = filtro === "mejores" ? -1 : 1;
        return [...xs].sort((a, b) => signo * ((parte(a) ?? 0) - (parte(b) ?? 0)));
      }
      return ordenarPorAtencion(xs);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [delTurno, filtro, texto, metrica, medidaDe, posicionDe],
  );
  // LOS NÚMEROS DEL DÍA (Alvaro, 27/11/2026: «solo números»).
  // Las cuentas (29/11/2026): vinieron = marcaron; horas = pagadas sobre las del turno;
  // quien no registra horas no entra (lib/turnoTabla → resumenShift, la misma del grupo).
  const resumen = resumenShift(delTurno);
  const cuentan = delTurno.filter(cuentaEnShift);
  const numeros = {
    vinieron: resumen.vinieron,
    tocaban: resumen.conTurno,
    tarde: cuentan.filter((f) => f.tardeMin != null).length,
    // El mismo número que la vista «No vinieron» (27/11/2026).
    noVino: cuentan.filter(noHaVenido).length,
    ignoraron: cuentan.filter((f) => f.ignorados > 0).length,
    fueraCamara: cuentan.filter((f) => fueraDeCamara(f) != null).length,
    horas: resumen.pagadoMin,
    horasTurno: resumen.esperadoMin,
    // Lo conectado va en la explicación de «Horas».
    conectado: cuentan.reduce((x, f) => x + f.conectadoMin, 0),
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
    navegar(`/hr/expediente/${f.userId}?dia=${f.deAyer ?? dia}`, { state: { volverA: `/hr/monitor-ia?t=turno${esHoy ? "" : `&dia=${dia}`}` } });



  // FILA SENCILLA (Alvaro, 27/11/2026: «muy tupida… más minimalista; voy tocando y
  // me voy enterando»): a la vista solo la persona, una frase, su llegada y la
  // franja del día. Al tocarla se abre el detalle de las cinco cosas.
  // Se llama como función (no como componente nuevo en cada render): así, al abrir una
  // fila, la lista no se vuelve a montar entera y la página no salta arriba (27/11/2026).
  const fila = (f: FilaTurno, i = 0) => {
    const abierta = abiertoId === f.userId;
    const foto = q.fotos[f.userId];
    // SU POSICIÓN AL LADO DEL NOMBRE (Alvaro, 07/12/2026: «no hay forma de ver la
    // posición de la persona»). Quien tiene dos, las dos. Gris y chica: el nombre manda.
    const posicion = posicionDe(f.userId);
    const frases = [...(f.motivos[0] ? [frase(t, f.motivos[0])] : []), ...contraLoNormal(f)];
    const motivo = f.diaLibre ? t("hr.turno.libre.marcado") : frases.length ? frases.join(" · ") : null;
    // Quien elige entre varios: «PM · 4:00 PM – 12:00 AM» (el que eligió ese día).
    const horas = f.entrada && f.salida ? `${a12(f.entrada)} – ${a12(f.salida)}` : null;
    const horario0 = horas ? (f.opcionNombre ? `${f.opcionNombre} · ${horas}` : horas) : t("hr.turno.sinHorario");
    // Sigue en el turno de ayer (pasada la medianoche): se dice.
    const horario = f.deAyer ? `${t("hr.turno.deAyer")} · ${horario0}` : horario0;
    const horarioFila = f.opcionNombre ? horario.replace(`${f.opcionNombre} · `, "") : horario;
    const puedeLibre = q.data?.diaLibreListo && (f.noVino || f.diaLibre) && !f.inactivo;
    const ll = celdaLlegada(t, f);
    // EN EL TELÉFONO (29/11/2026, «que en el teléfono quede todo bien»): tarjeta de 3
    // renglones: foto + nombre completo + pastilla; el subtítulo a lo ancho; la barra.
    const subtitulo = (
      <p className="flex min-w-0 items-center gap-1.5 overflow-hidden text-[11px] text-muted-foreground max-sm:flex-wrap max-sm:gap-y-1 max-sm:text-xs max-sm:leading-4 max-sm:[overflow-wrap:anywhere]">
        {/* TIPO DE HORARIO (28/11/2026): Full flexible o el horario que eligió. */}
        {f.tipoHorario && (
          <span className="shrink-0 rounded-full border border-border/50 bg-foreground/[0.04] px-1.5 text-[10px] font-medium leading-4 text-foreground/75 max-sm:max-w-full max-sm:text-[11px]">
            {f.tipoHorario === "libre" ? t("hr.flex.chip.libre") : f.opcionNombre ?? t("hr.flex.chip.opciones")}
          </span>
        )}
        {/* En el teléfono el horario y la llegada siguen visibles aunque haya una incidencia. */}
        <span className="min-w-0 tabular-nums sm:hidden">
          {horarioFila}{f.llegada != null && <> · {t("hr.turno.llego", { h: hora(f.llegada) })}</>}
        </span>
        {conectadoSinMarcar(f) && <span className="min-w-0 shrink truncate text-warning max-sm:whitespace-normal">{t("hr.turno.sinMarcarChip")}<span className="max-sm:hidden"> ·</span></span>}
        {(f.porAprobar ?? 0) > 0 && <span className="text-warning sm:hidden">{t("hr.flex.chip.porRevisar", { n: f.porAprobar ?? 0 })}</span>}
        <span className="min-w-0 truncate max-sm:hidden">{motivo ?? horarioFila}</span>
        {motivo && <span className="basis-full sm:hidden">{motivo}</span>}
      </p>
    );
    return (
      <div key={f.userId} className={`flex flex-col transition ${abierta ? "bg-foreground/[0.04]" : ""} ${cuentaEnShift(f) ? "" : "opacity-55"}`}>
        <button
          type="button"
          // Si vino, tocarla lleva directo a su ficha de ese día (Alvaro, 28/11/2026: «ya no
          // hace un drop»); si no vino, se abre para marcar el día libre.
          onClick={() => (f.llegada != null ? abrir(f) : setAbiertoId(abierta ? null : f.userId))}
          aria-expanded={f.llegada != null ? undefined : abierta}
          className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3.5 text-left max-sm:gap-x-2 max-sm:px-3 sm:gap-x-4 transition hover:bg-foreground/[0.03] md:grid-cols-[minmax(11rem,15rem)_1fr_auto]"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="relative shrink-0">
              <UserAvatar name={f.nombre} src={foto?.foto} seed={foto?.seed} size="sm" />
              {f.nivel !== "ok" && !f.empiezaLuego && (
                <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-background ${PUNTO[f.nivel]}`} aria-label={t(f.nivel === "rojo" ? "hr.turno.sec.mirar" : "hr.turno.sec.ojo")} role="img" />
              )}
            </span>
            <div className="min-w-0 flex-1 overflow-hidden">
              {/* EL NOMBRE SIEMPRE SE VE (Alvaro, 29/11/2026: a Erick se le tapaba con las
                  fichas). Arriba el nombre y, si hace falta, puntitos ámbar con su
                  explicación; abajo la ficha del horario y la frase. Nada pisa la barra. */}
              <p className="flex min-w-0 items-center gap-1.5 max-sm:block max-sm:leading-snug max-sm:[&>span[role=img]]:hidden">
                <span className={`text-sm font-semibold max-sm:inline max-sm:break-words sm:truncate ${posicion ? "max-w-full sm:shrink-0" : "min-w-0"}`}>{f.nombre}</span>
                {posicion && (
                  <span data-testid="posicion-fila" title={posicion} className="min-w-0 shrink text-[11px] font-normal text-muted-foreground max-sm:block max-sm:text-xs max-sm:[overflow-wrap:anywhere] sm:truncate">{posicion}</span>
                )}
                {conectadoSinMarcar(f) && (
                  <span role="img" title={t("hr.turno.sinMarcarChip")} aria-label={t("hr.turno.sinMarcarChip")} className="h-2 w-2 shrink-0 rounded-full bg-warning" />
                )}
                {(f.porAprobar ?? 0) > 0 && (
                  <span role="img" title={t("hr.flex.chip.porRevisar", { n: f.porAprobar ?? 0 })} aria-label={t("hr.flex.chip.porRevisar", { n: f.porAprobar ?? 0 })}
                    className="h-2 w-2 shrink-0 rounded-full border-2 border-warning" />
                )}
              </p>
              {/* En el teléfono el subtítulo va en su propio renglón, a lo ancho (abajo). */}
              <div className="max-sm:hidden">{subtitulo}</div>
            </div>
          </div>
          {/* La barra se llena de izquierda a derecha al entrar (index.css → .shift-barra). */}
          <div className="col-span-2 row-start-2 -mt-1 min-w-0 sm:hidden">{subtitulo}</div>
          <div className="shift-barra col-span-2 row-start-3 sm:row-start-2 md:col-span-1 md:row-start-auto min-w-0 max-sm:empty:hidden" style={{ "--retraso": `${Math.min(i * 30, 400)}ms` } as CSSProperties}>
            {f.llegada != null && <Franja f={f} t={t} ahora={q.data?.calculadoAt ?? Date.now()} />}
            <ResumenPausas f={f} t={t} />
          </div>
          {/* LO DE LA DERECHA, SIN CAJA (Alvaro, 29/11/2026: la pastilla «Worked 2 h 49 min
              / of 10 h» pesaba): un anillo con «28 %» y debajo «3 de 10 h», en horas
              redondas. En curso: «al día» o cuánto va atrás. Columna de ancho fijo. */}
          <div className="flex min-w-0 items-center justify-end gap-3 md:row-start-auto">
            {(() => {
              // UN SOLO MARCADOR PARA TODOS LOS ESTADOS (29/11/2026): pastilla arriba y lo
              // pequeño abajo; los mismos tamaños.
              const m = f.enCurso && f.llegada != null ? marcha(f) : null;
              const horasDe = (a: number, b: number) => t("hr.turno.num2.horasDe", { a: horasRedondas(a), b: horasRedondas(b) });
              const hEntrada = f.entrada ? a12(f.entrada) ?? "" : "";
              // Con una calidad elegida, quien vino muestra ese número («Pantalla 82%»).
              if (metrica && f.llegada != null) {
                const v = valorMetrica(f, metrica);
                const p = medidaDe.get(f.userId);
                const abajo = v == null ? t("hr.turno.g.sinDato")
                  : metrica === "atencion" ? t("hr.turno.g.revisadasN", { n: p?.atencionN ?? 0 })
                    : t("hr.turno.g.deHoras", { h: horasRedondas((p?.horasTurno ?? 0) * 60) });
                return <AvanceFila tono={v == null ? PASTILLA.neutro : colorDeParte(v / 100)} arriba={`${t(METRICA[metrica].corto)} ${v != null ? `${v}%` : "—"}`}
                  abajo={abajo} ayuda={t(METRICA[metrica].ayuda)} />;
              }
              if (f.diaLibre && f.llegada == null) return <AvanceFila tono={PASTILLA.neutro} arriba={t("hr.turno.m.libre")} />;
              if (f.empiezaLuego && f.llegada == null) return <AvanceFila tono={PASTILLA.neutro} arriba={t("hr.turno.m.empieza")} abajo={hEntrada} />;
              if (m) return <AvanceFila tono={PASTILLA_AVANCE[nivelDeFalta(m.falta)]}
                arriba={m.falta > 5 ? t("hr.turno.m.atras", { d: duracion(t, m.falta) }) : t("hr.turno.m.alDia")}
                abajo={minutosTurno(f) != null ? horasDe(minutosPagados(f), minutosTurno(f)!) : null} />;
              if (f.sinHorario && f.llegada != null) return <AvanceFila tono={PASTILLA.neutro} arriba={t("hr.turno.m.conectado")} abajo={`${horasRedondas(f.conectadoMin)} h`} />;
              const av = f.llegada != null ? avanceDeFila(minutosPagados(f), minutosTurno(f)) : null;
              if (av) return <AvanceFila tono={colorDeParte(av.parte)} arriba={`${Math.round(av.parte * 100)}%`}
                abajo={`${horasDe(Math.min(minutosPagados(f), minutosTurno(f)!), minutosTurno(f)!)}${av.deMasMin ? ` · +${horasRedondas(av.deMasMin)} h` : ""}`} />;
              if (f.llegada != null) return <AvanceFila tono={PASTILLA.neutro} arriba={t("hr.turno.m.trabajo")} abajo={`${horasRedondas(minutosPagados(f))} h`} />;
              if (f.noVino) return <AvanceFila tono={PASTILLA.aviso} arriba={t("hr.turno.m.noVino")} abajo={hEntrada ? t("hr.turno.m.debia", { h: hEntrada }) : null} />;
              if (f.noLlegaMin != null) return <AvanceFila tono={f.nivelLlegada === "rojo" ? PASTILLA.aviso : PASTILLA.sinCamara} arriba={t("hr.turno.m.noLlega")} abajo={t("hr.turno.haceMin", { d: duracion(t, f.noLlegaMin) })} />;
              return <AvanceFila tono={PASTILLA.neutro} arriba={ll.arriba || "—"} />;
            })()}
          {f.llegada != null
            ? <ChevronRight className="hidden h-4 w-4 text-muted-foreground transition group-hover:translate-x-0.5 md:block" />
            : <ChevronDown className={`hidden h-4 w-4 text-muted-foreground transition md:block ${abierta ? "rotate-180" : ""}`} />}
          </div>
        </button>
        {abierta && f.llegada == null && (
          <div className="flex flex-wrap items-center gap-3 px-3 pb-4 md:pl-14">
            <p className="text-sm text-muted-foreground">
              {f.diaLibre ? t("hr.turno.libre.marcado") : t("hr.turno.noVinoDetalle", { h: horario })}
            </p>
            {puedeLibre && (
              <Button size="sm" variant="outline" className="rounded-full max-md:h-auto max-md:min-h-11 max-md:whitespace-normal" disabled={guardandoLibre === f.userId} onClick={() => void cambiarLibre(f, !f.diaLibre)}>
                {t(f.diaLibre ? "hr.turno.libre.quitar" : "hr.turno.libre.marcar")}
              </Button>
            )}
          </div>
        )}
      </div>
    );
  };

  /** LA LEYENDA, una sola vez, justo encima de la primera barra: su borde derecho con el
   *  de la columna de las barras (Alvaro, 29/11/2026). */
  const leyenda = (
    // A la derecha, pegada al borde (Alvaro, 29/11/2026).
    <div className="flex justify-end pt-3 max-md:pt-0">
        <LeyendaColores items={[
          ...LEYENDA_FRANJA.map((x) => ({ color: x.color, etq: t(x.etq), raya: x.raya })),
        ]} />
    </div>
  );

  /** LA CALIDAD DEL TURNO (Alvaro, 29/11/2026: sin grupos por turno, «ya tengo arriba
   *  AM/PM»): un renglón bajo los números, en la misma rejilla, con pantalla, cámara y
   *  atención de la gente que se ve (pesadas por tiempo); debajo, la leyenda y la lista. */
  const conCalidad = (gente: FilaTurno[], filas: ReactNode) => {
    const pan = promedioDe(gente, (p) => p.pantallaPct, (p) => p.horasTurno);
    const cam = promedioDe(gente, (p) => p.camaraPct, (p) => p.horasTurno);
    const ate = promedioDe(gente, (p) => p.atencionPct, (p) => p.atencionN ?? 1);
    // Lo que mide cada una, en su explicación (pantalla y cámara: del tiempo conectado).
    const ayuda = (sub: TranslationKey, k: TranslationKey) => `${t(sub)}. ${t(k)}`;
    // Como las casillas de arriba: tocarla la elige; tocarla otra vez, vuelve.
    const elegir = (k: Metrica) => ({ elegida: metrica === k, onClick: () => setMetrica((m) => (m === k ? null : k)) });
    return (
      <GrupoShift
        titulo={<span className="text-[11px] font-medium text-muted-foreground">{t("hr.turno.calidad")}</span>}
        cifras={[
          { etq: "hr.turno.g.pantalla", valor: pan, alerta: pan != null && pan < 80, ayuda: ayuda("hr.turno.g.delConectado", "hr.turno.g.ayudaPantalla"), ...elegir("pantalla") },
          { etq: "hr.turno.g.camara", valor: cam, alerta: cam != null && cam < 80, ayuda: ayuda("hr.turno.g.delConectado", "hr.turno.g.ayudaCamara"), ...elegir("camara") },
          { etq: "hr.turno.g.atencion", valor: ate, alerta: ate != null && ate < 80, ayuda: ayuda("hr.turno.g.deRevisadas", "hr.turno.g.ayudaAtencion"), ...elegir("atencion") },
        ]}
        leyenda={leyenda}
      >{filas}</GrupoShift>
    );
  };
  return (
    <section className="vidrio sube p-4 max-md:p-3 lg:p-5">
      <div className="v-cont flex flex-col gap-4 max-md:gap-3">
        {/* LA CABECERA, UNA SOLA PIEZA (Alvaro, 27/11/2026) y COMPACTA, EN 3 LÍNEAS
            (28/11/2026: «porfa estética»): título y día · los números · las vistas. */}
        <CabezaShift
          dia={dia} hoy={hoy} irA={irA}
          buscar={buscar} onBuscar={setBuscar}
          listo={!q.isLoading && !q.isError && filas.length > 0}
          numeros={numeros}
          filtro={filtro}
          // «Activos ahora» siempre visible (Alvaro, 27/11/2026); mirando otro día, lleva a hoy.
          onFiltro={(k) => { if ((k === "activos" || k === "problemas") && !esHoy) irA(hoy); setFiltro(k); setMetrica(null); }}
          // CUÁNTOS (27/11/2026): Mejores y Peores son un orden, no un grupo; y «Activos ahora» y «Con problemas» solo cuentan hoy.
          cuenta={(k) => (k !== "mejores" && k !== "peores" && ((k !== "activos" && k !== "problemas") || esHoy) && q.data ? delTurno.filter((f) => pasa(f, k)).length : null)}
          turno={turno} opcionesTurno={opcionesTurno}
          // LA JORNADA (27/11/2026): un menú, no la lista de horarios.
          onTurno={(j) => { setTurnoElegido(true); setTurno(j); }}
          filtroBoton={<FiltroShift pegado valor={filtros} onCambio={setFiltros} esHoy={esHoy} tiposN={opcionesFiltro.tipos}
            // EL ORDEN, DENTRO DEL FILTRO (29/11/2026): Mejores y Peores son «Trabajaron» ordenados.
            orden={filtro === "mejores" || filtro === "peores" ? filtro : "atencion"}
            onOrden={(o) => setFiltro(o === "atencion" ? (filtro === "mejores" || filtro === "peores" ? "trabajaron" : filtro) : o)}
            situacionesN={opcionesFiltro.sit} areas={opcionesFiltro.areas} posiciones={opcionesFiltro.pos} />}
        />

        {soloMiGente && (
          <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
            <span>{t("hr.turno.soloMiGente")}</span>
            <button type="button" onClick={quitarMiGente} className="font-medium text-primary hover:underline max-md:min-h-11">{t("hr.turno.verATodos")}</button>
          </div>
        )}

        {q.isLoading ? (
          <div role="status" className="py-12 text-center text-sm text-muted-foreground">
            <BarraCargando className="pb-3" />
            {t("hr.turno.cargandoDia")}
          </div>
        ) : q.isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
            <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
            <span className="min-w-0 flex-1">{t("hr.turno.fallo")}</span>
            <Button variant="outline" size="sm" className="max-md:min-h-11" onClick={() => void q.refetch()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />{t("hr.donde.reintentar")}</Button>
          </div>
        ) : !filas.length ? (
          <p className="rounded-2xl border border-dashed border-border/50 p-6 text-center text-sm text-muted-foreground">{t("hr.turno.vacio")}</p>
        ) : (
          <>
            {q.data?.tiposFallo && (
              <p role="alert" className="flex items-center gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-foreground/85">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" />{t("hr.turno.tiposFallo")}
              </p>
            )}
            {/* LA TABLA. La clave cambia con lo que elige la persona (día, turno, vista,
                filtros, buscador): ahí se vuelve a animar; el refresco de cada minuto no. */}
            <div key={`${dia}|${turno}|${filtro}|${metrica}|${JSON.stringify(filtros)}`} className="flex flex-col gap-1">
              {!vistas.length && (
                <div className="rounded-2xl border border-dashed border-border/50 p-5 text-center text-sm text-muted-foreground">
                  <p>{t("hr.turno.nadieAsi")}</p>
                  {(filtro !== "todos" || turno != null || cuantosFiltros(filtros) > 0) && (
                    <Button type="button" variant="outline" className="mt-2 min-h-11 md:hidden" onClick={() => {
                      setFiltros(SIN_FILTROS);
                      setTurnoElegido(true);
                      setTurno(null);
                      setFiltro("todos");
                      setMetrica(null);
                    }}>{t("hr.filtro.limpiar")}</Button>
                  )}
                </div>
              )}
              {/* UNA SOLA LISTA (Alvaro, 29/11/2026): la eligen las fichas de turno y el
                  filtro; cada fila dice su horario. */}
              {vistas.length > 0 && conCalidad(vistas,
                <div className="flex flex-col divide-y divide-border dark:divide-border/30">{vistas.map(fila)}</div>)}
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
