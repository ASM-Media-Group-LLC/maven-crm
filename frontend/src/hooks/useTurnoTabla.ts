import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { cargarHorarios, type HorarioResuelto } from "@/lib/horarioEmpleado";
import { useFotosDe } from "@/hooks/useHoyDelEquipo";
import { cargarRarosDe, cargarTiposDeHorario } from "@/hooks/useTiposHorario";
import { frasesFueraDeCowork, frasesDeGrave } from "@/lib/vozArgos";
import {
  armarFila, apareceEnElDia, esColaDeAyer, peor, situacionAhora, sumarDias,
  type Aviso, type EntradaPersona, type FilaTurno, type Marca, type Pausa, type Segmento,
} from "@/lib/turnoTabla";

// LA TABLA DEL TURNO (25/11/2026). Lee, para UN día, las tablas que ya llenan
// Cowork y Argos y arma una fila por persona (lib/turnoTabla.ts). No escribe
// nada. Cada tabla ya tiene su RLS: quien mira solo recibe a la gente que hoy
// puede vigilar en Argos (dueño y admins todos, RR. HH. todos menos admins,
// supervisores su equipo). La lista de gente sale de argos_vigilables(), la
// misma que usa Jornada.
//
// Un fallo se dice como fallo: nunca «nadie llegó tarde» porque algo no cargó.

type Db = {
  rpc: (f: string, a?: unknown) => Promise<{ data: unknown; error: { message: string } | null }>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (t: string) => any;
};
const db = supabase as unknown as Db;

const PAGINA = 1000;

/** Lee todas las filas (de a 1.000: PostgREST corta ahí) de una consulta. */
async function todas<T>(armar: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < 20; i++) {
    const { data, error } = await armar(i * PAGINA, i * PAGINA + PAGINA - 1);
    if (error) throw new Error(error.message);
    const filas = data ?? [];
    out.push(...filas);
    if (filas.length < PAGINA) break;
  }
  return out;
}

const iso = (ms: number) => new Date(ms).toISOString();
const ms = (s: string | null | undefined) => (s ? Date.parse(s) : NaN);

type FilaSeg = { user_id: string; estado: string; started_at: string; ended_at: string | null; last_seen_at: string | null };
type FilaPausa = { user_id: string; kind: string; started_at: string; ended_at: string | null; auto_closed: boolean | null };
type FilaMenu = { user_id: string; kind: string; inicio: string; fin: string | null };
type FilaAviso = { user_id: string; tipo: string; mensaje: string | null; avisado_at: string; escalado_at: string | null; cerrado_at: string | null; frases?: string[] | null };
type FilaMarca = { user_id: string; inicio: string; fin: string | null; cierre: string | null };
type FilaFuera = { user_id: string; desde: string; hasta: string | null; llamados: number | null; reportado_at: string | null };
type FilaGrave = { user_id: string; tipo: string; abierta_at: string; cerrada_at: string | null; escalada_at: string | null };

const porPersona = <T extends { user_id: string }>(xs: T[]) => {
  const m = new Map<string, T[]>();
  for (const x of xs) { const a = m.get(x.user_id) ?? []; a.push(x); m.set(x.user_id, a); }
  return m;
};

/** Ratos en Cowork, pausas, avisos y marcas de esa gente, en una sola ventana: desde
 *  una hora antes del día hasta el mediodía siguiente (turnos que cruzan la medianoche). */
async function leerActividad(gente: string[], dia: string) {
  const desde = iso(Date.parse(`${dia}T00:00:00-05:00`) - 60 * 60_000);
  const hasta = iso(Date.parse(`${sumarDias(dia, 1)}T12:00:00-05:00`));
  const [segs, cowork, menu, avisos, marcas, fuera, graves] = await Promise.all([
    todas<FilaSeg>((a, b) =>
      db.from("cowork_tiempo_segmentos").select("user_id, estado, started_at, ended_at, last_seen_at")
        .in("user_id", gente).gte("started_at", desde).lt("started_at", hasta).order("started_at").range(a, b)),
    todas<FilaPausa>((a, b) =>
      db.from("cowork_breaks").select("user_id, kind, started_at, ended_at, auto_closed")
        .in("user_id", gente).gte("started_at", desde).lt("started_at", hasta).order("started_at").order("id").range(a, b)),
    // Las pausas iniciadas desde el menú no crean un cowork_break.
    // Las dos lecturas respetan por separado la visibilidad del usuario.
    todas<FilaMenu>((a, b) =>
      db.from("turno_pausas").select("user_id, kind, inicio, fin")
        .in("user_id", gente).gte("inicio", desde).lt("inicio", hasta).order("inicio").order("id").range(a, b)),
    // «*»: las frases (27/11/2026) llegan solas cuando la columna exista.
    todas<FilaAviso>((a, b) =>
      db.from("argos_nudges").select("*")
        .in("user_id", gente).gte("avisado_at", desde).lt("avisado_at", hasta).order("avisado_at").range(a, b)),
    todas<FilaMarca>((a, b) =>
      db.from("turno_marcas").select("user_id, inicio, fin, cierre")
        .in("user_id", gente).gte("inicio", desde).lt("inicio", hasta).order("inicio").range(a, b)),
    // Los avisos adicionales no dependen de las marcas y pueden leerse a la vez.
    todas<FilaFuera>((a, b) =>
      db.from("cowork_fuera").select("user_id, desde, hasta, llamados, reportado_at")
        .in("user_id", gente).gte("desde", desde).lt("desde", hasta).gt("llamados", 0).order("desde").range(a, b)).catch(() => [] as FilaFuera[]),
    todas<FilaGrave>((a, b) =>
      db.from("argos_graves").select("user_id, tipo, abierta_at, cerrada_at, escalada_at")
        .in("user_id", gente).gte("abierta_at", desde).lt("abierta_at", hasta).order("abierta_at").range(a, b)).catch(() => [] as FilaGrave[]),
  ]);
  const pausas = [...cowork, ...menu.map((p): FilaPausa => ({
    user_id: p.user_id, kind: p.kind, started_at: p.inicio, ended_at: p.fin, auto_closed: null,
  }))];
  const todosLosAvisos: FilaAviso[] = [
    ...avisos,
    ...fuera.map((x): FilaAviso => ({
      user_id: x.user_id, tipo: "fuera_cowork", mensaje: null, avisado_at: x.desde,
      escalado_at: x.reportado_at, cerrado_at: x.hasta, frases: frasesFueraDeCowork(x.llamados ?? 0),
    })),
    ...graves.map((x): FilaAviso => ({
      user_id: x.user_id, tipo: x.tipo, mensaje: null, avisado_at: x.abierta_at,
      escalado_at: x.escalada_at, cerrado_at: x.cerrada_at, frases: frasesDeGrave(x.tipo, !!x.escalada_at),
    })),
  ];
  return { segsDe: porPersona(segs), pausasDe: porPersona(pausas), avisosDe: porPersona(todosLosAvisos), marcasDe: porPersona(marcas) };
}

// En cuanto están los perfiles visibles, la actividad ya puede cargarse mientras
// se resuelven los horarios. Nunca se pide actividad de cuentas eliminadas.
async function leerEquipo(ids: string[], dia: string) {
  const perfiles = await db.from("profiles").select("id, full_name, deleted_at").in("id", ids);
  if (perfiles.error) throw new Error(perfiles.error.message);
  const nombres = new Map<string, string>();
  for (const p of (perfiles.data ?? []) as Array<{ id: string; full_name: string | null; deleted_at: string | null }>) {
    if (!p.deleted_at) nombres.set(p.id, p.full_name ?? "—");
  }
  const gente = [...nombres.keys()];
  return { nombres, gente, actividad: gente.length ? await leerActividad(gente, dia) : null };
}

export interface DatosTurno {
  dia: string;
  filas: FilaTurno[];
  /** Momento en que se calcularon (para «actualizado a las…»). */
  calculadoAt: number;
  /** ¿Se pudo leer la tabla de días libres? (false = todavía no existe en la base). */
  diaLibreListo?: boolean;
  /** No se pudo leer el tipo de horario: los flexibles se ven con su horario fijo. */
  tiposFallo?: boolean;
}

export function useTurnoTabla(dia: string, esHoy: boolean, habilitado = true) {
  const q = useQuery<DatosTurno>({
    enabled: habilitado,
    queryKey: ["argos-turno-tabla", dia],
    refetchInterval: esHoy ? 60_000 : false,
    staleTime: esHoy ? 30_000 : 5 * 60_000,
    queryFn: async () => {
      // 1) La gente que quien mira puede vigilar.
      const vig = await db.rpc("argos_vigilables");
      if (vig.error) throw new Error(vig.error.message);
      const ids = [...new Set(((vig.data ?? []) as Array<{ user_id: string }>).map((r) => r.user_id))];
      if (!ids.length) return { dia, filas: [], calculadoAt: Date.now() };

      // 2) Nombres, horario de ESE día y tope de comida y baño de cada uno.
      const [equipo, horarios, pausasPlan, sinCowork, tipos] = await Promise.all([
        leerEquipo(ids, dia),
        cargarHorarios(ids, dia),
        db.rpc("pausas_del_equipo"),
        // SIN COWORK, SIN HORARIO (Alvaro, 27/11/2026): a quien no debe estar en
        // Cowork no se le pide horario; su entrada y salida son su primera y última
        // conexión. Si la función no está, todos se ven como antes.
        db.rpc("argos_sin_cowork_de", { _ids: ids }),
        // TIPOS DE HORARIO (28/11/2026): si no carga, todos se ven como Fijo (como antes).
        // Un tropiezo de red no debe volver «Fijo» a nadie: se intenta dos veces y, si
        // aun así falla, la tabla lo dice (tiposFallo) en vez de juzgar con el horario fijo.
        cargarTiposDeHorario(ids).catch(() => null).then((r) => r ?? cargarTiposDeHorario(ids).catch(() => null)),
      ]);
      const sinHorario = new Set<string>(sinCowork.error ? [] : ((sinCowork.data ?? []) as Array<{ user_id: string }>).map((r) => r.user_id));
      // Si el plan de pausas no carga, se usa el de siempre (30 + 10): es un tope, no una lista.
      const plan = new Map<string, { comida_min: number; bano_min: number }>();
      if (!pausasPlan.error) for (const r of (pausasPlan.data ?? []) as Array<{ user_id: string; comida_min: number; bano_min: number }>) plan.set(r.user_id, r);

      // 3) Una sola ventana para todos: desde una hora antes del día hasta el
      //    mediodía siguiente (turnos que cruzan la medianoche).
      const { nombres, gente, actividad } = equipo;
      if (!actividad) return { dia, filas: [], calculadoAt: Date.now() };
      const { segsDe, pausasDe, avisosDe, marcasDe } = actividad;
      const ahora = Date.now();

      const libreDeHorario = (id: string, horarios: Map<string, HorarioResuelto>) => sinHorario.has(id) && !horarios.get(id)?.confirmado;
      /** Lo de una persona para armarFila (horario del día, ratos, pausas, avisos y marcas). */
      const armarEntrada = (
        id: string, horarios: Map<string, HorarioResuelto>,
        segsDe: Map<string, FilaSeg[]>, pausasDe: Map<string, FilaPausa[]>, avisosDe: Map<string, FilaAviso[]>, marcasDe: Map<string, FilaMarca[]>,
      ): EntradaPersona => {
        // Sin Cowork y sin horario confirmado: sin turno (no hay tarde, ni «atrás»).
        const h = libreDeHorario(id, horarios) ? undefined : horarios.get(id);
        const pl = plan.get(id);
        const entrada: EntradaPersona = {
          userId: id,
          nombre: nombres.get(id) ?? "—",
          horario: {
            entrada: h?.entrada ?? null,
            salida: h?.salida ?? null,
            toleranciaMin: h?.toleranciaMin ?? 5,
            confirmado: h?.confirmado ?? false,
            comidaMin: pl?.comida_min ?? 30,
            banoMin: pl?.bano_min ?? 10,
          },
          segmentos: (segsDe.get(id) ?? []).map((s): Segmento => ({
            estado: s.estado, inicio: ms(s.started_at), fin: ms(s.ended_at ?? s.last_seen_at),
          })).filter((s) => Number.isFinite(s.inicio) && Number.isFinite(s.fin)),
          pausas: (pausasDe.get(id) ?? []).map((b): Pausa => ({
            kind: b.kind, inicio: ms(b.started_at), fin: b.ended_at ? ms(b.ended_at) : null, autoCerrada: !!b.auto_closed,
          })),
          avisos: (avisosDe.get(id) ?? []).map((n): Aviso => ({
            tipo: n.tipo, at: ms(n.avisado_at), escalado: !!n.escalado_at, cerrado: !!n.cerrado_at,
            cerradoAt: n.cerrado_at ? ms(n.cerrado_at) : null, mensaje: n.mensaje ?? null,
            frases: Array.isArray(n.frases) ? n.frases : [],
          })),
          marcas: (marcasDe.get(id) ?? []).map((m): Marca => ({
            inicio: ms(m.inicio), fin: m.fin ? ms(m.fin) : null, cierre: m.cierre,
          })),
          tipoHorario: (() => {
            const th = tipos?.get(id);
            return th && th.tipo !== "fijo" ? { tipo: th.tipo, opciones: th.opciones, minutosAntes: th.minutosAntes, toleranciaMin: th.toleranciaMin } : null;
          })(),
        };
        return entrada;
      };
      const filas: FilaTurno[] = [];
      // Quien sigue conectado pasada la medianoche de un turno de ayer (se arma con ese día abajo).
      const deAyerCandidatos: string[] = [];
      for (const id of gente) {
        const entrada = armarEntrada(id, horarios, segsDe, pausasDe, avisosDe, marcasDe);
        // Lo de otro día no entra: armarFila mira a cada persona solo dentro de su ventana.
        const fila = armarFila(dia, entrada, ahora);
        // CONECTADO AHORA, AUNQUE SEA FUERA DE SU VENTANA (Alvaro, 27/11/2026: «hay
        // gente que está conectada y aquí no aparece»): armarFila solo mira desde 1 h
        // antes hasta 3 h después del turno; quien sigue conectado mucho después
        // también cuenta como activo. Se mira su último rato del día y sus pausas abiertas.
        if (!fila.activoAhora) {
          const ultimo = entrada.segmentos.length ? entrada.segmentos.reduce((a, b) => (b.inicio > a.inicio ? b : a)) : null;
          const visto = !!ultimo && ultimo.estado !== "sin_conexion" && ultimo.estado !== "sin_conexion_larga" && ahora - ultimo.fin < 3 * 60_000;
          const pausaAbierta = entrada.pausas.some((x) => x.fin == null && ahora - x.inicio < 3 * 3_600_000);
          if (visto || pausaAbierta) {
            fila.activoAhora = true;
            const abierta = entrada.pausas.find((x) => x.fin == null && ahora - x.inicio < 3 * 3_600_000);
            fila.situacion = situacionAhora({
              comida: abierta?.kind === "almuerzo" || abierta?.kind === "break", bano: abierta?.kind === "bano", vistoHacePoco: visto,
              estado: ultimo?.estado ?? null, cortaReciente: false, salio: false,
            });
            // Si llegó fuera de su ventana, su llegada es su primera conexión del día:
            // nunca «no vino» estando conectado (Daison, 27/11/2026).
            if (fila.llegada == null) {
              deAyerCandidatos.push(id);
              const primeros = entrada.segmentos.filter((x) => x.estado !== "sin_conexion" && x.estado !== "sin_conexion_larga");
              if (primeros.length) {
                fila.llegada = Math.min(...primeros.map((x) => x.inicio));
                fila.noVino = false;
                fila.motivos = fila.motivos.filter((m) => m.k !== "noVino");
                if (fila.nivel === "rojo" && !fila.motivos.length) fila.nivel = "ok";
              }
            }
          }
        }
        // Full flexible: como quien no tiene horario (primera y última conexión, sin juzgar).
        if (libreDeHorario(id, horarios) || fila.tipoHorario === "libre") fila.sinHorario = true;
        if (apareceEnElDia(fila)) filas.push(fila);
      }
      // SIGUE EN EL TURNO DE AYER (29/11/2026, 12:22 AM: «Active now 2» pero «Showed up
      // 0/0» y «0 min of 8 h»): quien está conectado pasada la medianoche en un turno
      // que empezó ayer (PM 4 PM – 12 AM) se muestra con la fila de ESE turno: su
      // llegada, sus horas y su tarde. Solo si ese turno acabó hace menos de 3 h.
      if (deAyerCandidatos.length) {
        const ayer = sumarDias(dia, -1);
        const [horariosAyer, actAyer] = await Promise.all([
          cargarHorarios(deAyerCandidatos, ayer).catch(() => null),
          leerActividad(deAyerCandidatos, ayer).catch(() => null),
        ]);
        if (horariosAyer && actAyer) {
          for (const id of deAyerCandidatos) {
            const f = armarFila(ayer, armarEntrada(id, horariosAyer, actAyer.segsDe, actAyer.pausasDe, actAyer.avisosDe, actAyer.marcasDe), ahora);
            if (!esColaDeAyer(f, ahora)) continue;
            f.deAyer = ayer;
            if (libreDeHorario(id, horariosAyer) || f.tipoHorario === "libre") f.sinHorario = true;
            const i = filas.findIndex((x) => x.userId === id);
            if (i >= 0) filas[i] = f; else filas.push(f);
          }
        }
      }
      // Quien «no vino» y tampoco entró a Cowork en los 14 días anteriores va aparte
      // (Alvaro, 26/11/2026): son cuentas sin uso o días libres mal puestos.
      const desde14 = iso(Date.parse(`${sumarDias(dia, -14)}T00:00:00-05:00`));
      const hasta1 = iso(Date.parse(`${sumarDias(dia, 1)}T00:00:00-05:00`));
      // También quien aún no llega (turno empezado): una cuenta sin uso no cuenta.
      const ausentes = filas.filter((f) => f.noVino || (f.llegada == null && f.noLlegaMin != null));
      const revisarAusentes = Promise.all(ausentes.map(async (f) => {
        const r = await db.from("cowork_tiempo_segmentos").select("id").eq("user_id", f.userId)
          .gte("started_at", desde14).lt("started_at", hasta1).limit(1);
        // Si la consulta falla no se sabe: se deja como «no vino» (no se esconde a nadie).
        return r.error ? true : (r.data ?? []).length > 0;
      }));

      const ids2 = filas.map((f) => f.userId);
      const [activos, libres, tardes, cierres, gracias, fueraHora, raros, pagos] = await Promise.all([
        revisarAusentes,
        // DÍA LIBRE (27/11/2026): lo marcado por RR. HH. o el supervisor. Si la tabla
        // todavía no existe o falla, nadie sale como libre (se ve igual que antes).
        db.from("argos_dia_libre").select("user_id, motivo").eq("dia", dia).in("user_id", ids2),
        // LO NORMAL: tardanzas de los 6 días anteriores (tardanzas_registro) y horas
        // conectado de los turnos cerrados de la semana anterior (argos_gracia_cierre).
        db.from("tardanzas_registro").select("user_id, dia").in("user_id", ids2).gte("dia", sumarDias(dia, -6)).lt("dia", dia),
        db.from("argos_gracia_cierre").select("user_id, turno, conectado_min").in("user_id", ids2).gte("turno", sumarDias(dia, -7)).lt("turno", dia),
        // La gracia de cada uno (empresa o Posición). Sin la función todavía, 10.
        db.rpc("argos_gracia_minutos_de", { _ids: ids2 }),
        // COMER FUERA DE SU HORA (27/11/2026): solo si la hora es obligatoria. Si la
        // función falla o no existe, no se marca a nadie (se ve como antes).
        db.rpc("argos_comida_fuera_de_hora", { _ids: ids2, _dia: dia }),
        // DÍAS RAROS DE LOS FLEXIBLES (28/11/2026): solo de quien no es Fijo. Si falla, sin chip.
        cargarRarosDe(filas.filter((f) => f.tipoHorario).map((f) => f.userId), dia, dia).catch(() => null),
        // LO PAGADO Y QUIÉN REGISTRA HORAS (29/11/2026): lo mismo que la pestaña Pago
        // (argos_gracia_calculo). Si la función todavía no está, se ve como antes.
        db.rpc("argos_turno_pagos", { _ids: ids2, _dia: dia }),
      ]);
      ausentes.forEach((f, i) => { if (!activos[i]) f.inactivo = true; });
      const pagoDe = new Map<string, { registra_horas: boolean; a_pagar_seg: number | null }>();
      if (!pagos.error) for (const r of (pagos.data ?? []) as Array<{ user_id: string; registra_horas: boolean; a_pagar_seg: number | null }>) pagoDe.set(r.user_id, r);
      const porAprobarDe = new Map<string, number>();
      for (const r of raros ?? []) if (r.estado === "pendiente") porAprobarDe.set(r.userId, (porAprobarDe.get(r.userId) ?? 0) + 1);
      const fueraHoraDe = new Map<string, number>();
      if (!fueraHora.error) for (const r of (fueraHora.data ?? []) as Array<{ user_id: string; minutos: number | null }>) {
        if (r.minutos != null) fueraHoraDe.set(r.user_id, r.minutos);
      }
      const graciaDe = new Map<string, number>();
      if (!gracias.error) for (const r of (gracias.data ?? []) as Array<{ user_id: string; minutos: number }>) graciaDe.set(r.user_id, r.minutos);
      const libreDe = new Map<string, string | null>();
      if (!libres.error) for (const r of (libres.data ?? []) as Array<{ user_id: string; motivo: string | null }>) libreDe.set(r.user_id, r.motivo);
      const tardesDe = new Map<string, Set<string>>();
      if (!tardes.error) for (const r of (tardes.data ?? []) as Array<{ user_id: string; dia: string }>) {
        const x = tardesDe.get(r.user_id) ?? new Set<string>(); x.add(r.dia); tardesDe.set(r.user_id, x);
      }
      const horasDe = new Map<string, number[]>();
      if (!cierres.error) for (const r of (cierres.data ?? []) as Array<{ user_id: string; conectado_min: number | null }>) {
        if (!r.conectado_min) continue;
        const x = horasDe.get(r.user_id) ?? []; x.push(r.conectado_min); horasDe.set(r.user_id, x);
      }
      for (const f of filas) {
        f.graciaMin = graciaDe.get(f.userId) ?? 10;
        const pago = pagoDe.get(f.userId);
        if (pago) {
          f.registraHoras = pago.registra_horas;
          // La fila del turno de ayer (pasada la medianoche) no es de este día: sin pago leído.
          if (!f.deAyer) f.pagadoMin = pago.a_pagar_seg == null ? null : Math.round(pago.a_pagar_seg / 60);
          // Quien no registra horas no marca entrada: nunca «no vino» ni «no llega».
          if (!pago.registra_horas) {
            f.noVino = false; f.noLlegaMin = null;
            f.motivos = f.motivos.filter((m) => m.k !== "noVino" && m.k !== "noLlega" && m.k !== "tarde" && m.k !== "sinMarca");
            f.tardeMin = null;
            if (!f.motivos.length) f.nivel = "ok";
          }
        }
        if (porAprobarDe.has(f.userId)) f.porAprobar = porAprobarDe.get(f.userId);
        const fh = fueraHoraDe.get(f.userId);
        f.comidaFueraHoraMin = fh ?? null;
        // Aviso amarillo, sin descontar (Alvaro, 27/11/2026).
        if (fh && fh > 0) { f.motivos.push({ k: "comidaHora", min: fh }); f.nivel = peor(f.nivel, "ambar"); }
        if (libreDe.has(f.userId)) {
          f.diaLibre = { motivo: libreDe.get(f.userId) ?? null };
          if (f.llegada == null) { f.nivel = "ok"; f.motivos = []; f.noVino = false; }
        }
        const hs = horasDe.get(f.userId);
        f.costumbre = (tardes.error && cierres.error) ? null : {
          tardesSemana: tardesDe.get(f.userId)?.size ?? 0,
          conectadoPromedio: hs?.length ? Math.round(hs.reduce((x, y) => x + y, 0) / hs.length) : null,
        };
      }
      return { dia, filas, calculadoAt: ahora, diaLibreListo: !libres.error, tiposFallo: tipos == null };
    },
  });

  const ids = useMemo(() => (q.data?.filas ?? []).map((f) => f.userId), [q.data]);
  const fotos = useFotosDe(ids).data ?? {};
  return { ...q, fotos };
}
