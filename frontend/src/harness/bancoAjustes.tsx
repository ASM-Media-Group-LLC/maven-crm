// Banco de pruebas: AJUSTES con la estética de Cowork (29/11/2026), sin login ni base.
// /harness.html?ver=ajustes&p=empresa|posiciones|personas|permisos|cuenta|notif|roles[&tab=canales…][&tema=claro]
// p=roles&tab=persona-u1 abre la ficha de esa persona; tab=historial el historial;
// tab=tema-llamadas un tema y tab=tema-llamadas~llamarGrupo una función (07/12/2026).
// Se dibujan las páginas de verdad con un Supabase de mentira: cada tabla y cada RPC
// devuelve filas inventadas con la forma real; nada sale a la red y nada se escribe
// (las escrituras responden «ok» y no hacen nada). El parche se pone al montar (no al
// importar), para no pisar el de los otros bancos.
import type { User } from "@supabase/supabase-js";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthContext } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import Empresa from "@/pages/ajustes/Empresa";
import Posiciones, { PermisosDe, type Posicion } from "@/pages/ajustes/Posiciones";
import RolesYAccesos from "@/pages/ajustes/RolesYAccesos";
import Settings from "@/pages/Settings";
import NotificacionesSettings from "@/pages/ajustes/NotificacionesSettings";
import PausasEquipo from "@/pages/hr/PausasEquipo";
import Planilla from "@/pages/hr/Planilla";
import MiPago from "@/pages/hr/MiPago";
import HojaDeHoras from "@/pages/hr/HojaDeHoras";
import ReportesHoras from "@/pages/hr/ReportesHoras";
import Ausencias from "@/pages/hr/Ausencias";

const ahora = Date.now();
const hace = (min: number) => new Date(ahora - min * 60_000).toISOString();

const PUESTOS = [
  { id: "p1", nombre: "Chatter", personas: 18 },
  { id: "p2", nombre: "Chatter Supervisor", personas: 3 },
  { id: "p3", nombre: "Recursos Humanos", personas: 2 },
  { id: "p4", nombre: "Closer", personas: 4 },
  { id: "p5", nombre: "Diseñadora de contenido para redes", personas: 1 },
];
const GENTE = [
  { id: "u1", full_name: "Isabel Tuiran", avatar_url: null, editable: true },
  { id: "u2", full_name: "Breyner Garzon", avatar_url: null, editable: true },
  { id: "u3", full_name: "Daniel Ospina", avatar_url: null, editable: true },
  { id: "u4", full_name: "Fabiana Durán", avatar_url: null, editable: true },
  { id: "yo", full_name: "Alvaro René", avatar_url: null, editable: false },
];
const POSICIONES: Posicion[] = PUESTOS.map((p, i) => ({
  id: p.id, nombre: p.nombre, descripcion: i === 0 ? "Responde a los fans de las creadoras en Infloww y Maven." : i === 4 ? null : "Coordina al equipo del turno.",
  activa: i !== 3, acceso_total: false, todas_creadoras: i === 1, checks: { "N:msg.llamar": true }, alcances: {}, orden: i,
  updated_at: "2026-11-28T10:00:00Z", protegida: false, asignable: true, modalidad_id: "m1",
  registra_horas: i === 3 ? false : null, registra_comida: true, registra_bano: null,
  pide_camara: i < 3, pide_pantalla: i !== 2, solo_navegador: i === 4, debe_cowork: i !== 3,
  tipo_horario: i === 0 ? "opciones" : i === 4 ? "libre" : null,
  ...(i === 2 ? { checks: { "N:msg.llamar": true, "N:rrhh.es": true } } : {}),
  // El supervisor avisa a su equipo: así la ayuda lo reconoce como supervisor (07/12/2026).
  ...(i === 1 ? { checks: { "N:msg.llamar": true, "N:argos.avisar": true } } : {}),
}));
POSICIONES.unshift({ id: "p0", nombre: "Dueño", descripcion: "Todo el acceso.", activa: true, acceso_total: true, todas_creadoras: true, checks: {}, alcances: {}, orden: -1, updated_at: "2026-11-28T10:00:00Z", protegida: true, asignable: false });


// Reportes de horas (09/12/2026): ?ver=ajustes&p=reportes — gente y horas inventadas.
function reporteDeMuestra() {
  const gente = [
    { user_id: "u1", nombre: "Lucía Ferrer", tipo: "hora", monto: 4.5, moneda: "USD" },
    { user_id: "u2", nombre: "Mateo Rivas", tipo: "hora", monto: 18000, moneda: "COP" },
    { user_id: "u3", nombre: "Paula Ibáñez", tipo: "fijo", monto: 900, moneda: "USD" },
    { user_id: "u4", nombre: "Tomás Quintero", tipo: "hora", monto: 5, moneda: "USD" },
  ];
  const dias: Array<Record<string, unknown>> = [];
  const horas = [[8, 8.5, 7.75, 9, 8], [6, 8, 8, 0, 7.5], [8, 8, 8, 8, 8], [9.5, 8, 0, 8, 10]];
  gente.forEach((g, i) => horas[i].forEach((h, d) => {
    if (!h) return;
    const seg = Math.round(h * 3600), extra = g.tipo === "hora" ? Math.max(0, seg - 8 * 3600) : 0;
    const dia = `2026-12-0${d + 1}`;
    dias.push({
      user_id: g.user_id, dia, seg, extra_seg: extra, a_mano_seg: i === 1 && d === 1 ? 1800 : 0,
      estado: i === 3 && d === 0 ? "tarde" : "a_tiempo", entrada: `${dia}T13:0${i}:00Z`, salida: `${dia}T22:1${d}:00Z`,
      trabajo_seg: seg, pausa_seg: 2700, descuento_seg: 0, tarde_min: i === 3 && d === 0 ? 12 : 0,
      tarifa: g.tipo === "hora" ? g.monto : null, moneda: g.tipo === "hora" ? g.moneda : null,
      valor: g.tipo === "hora" ? Math.round(((seg - extra) / 3600 * g.monto + extra / 3600 * g.monto * 1.5) * 100) / 100 : null,
    });
  }));
  return { desde: "2026-12-01", hasta: "2026-12-07", gestor: true, extra: { modo: "dia", desde_h: 8, factor: 1.5 }, personas: gente, dias };
}

const RPC: Record<string, unknown> = {
  reportes_inicio: { puedo_enviar: true, frecuencia: "quincenal", programados: [
    { id: "r1", reporte: "totales", nombre: "Horas de la semana para pagar", correos: ["pagos@empresa.com", "rrhh@empresa.com"], mensaje: "", formato: "csv", rango: "semana_pasada", frecuencia: "semanal", dia_semana: 1, dia_mes: 1, hora: 8, uids: null, activo: true, proxima_at: "2026-12-14T13:00:00Z", ultimo_at: "2026-12-07T13:00:04Z", ultimo_error: null, por: "Alvaro René" },
  ] },
  reporte_horas: reporteDeMuestra(),
  mis_funciones_posicion: { uid: "yo", aplica: true, total: true, bloqueada: false, checks: {} },
  puedo_configurar_empresa: true,
  puedo_cambiar_pausas_equipo: true,
  // Planilla (08/12/2026): ?ver=ajustes&p=planilla y &p=mi-pago — empresa inventada, nada sale a la red.
  // Cascada Dueño → Admin → RR. HH. (08/12/2026): ?ver=ajustes&p=roles&tab=tema-funciones[&nivel=admin|rrhh]
  funciones_opcionales: (() => {
    const nivel = new URLSearchParams(location.search).get("nivel") ?? "dueno";
    const todas = [
      { funcion: "planilla", claves: ["N:planilla.gestionar", "N:planilla.aprobar"], dueno: true, admin: true, dueno_por: "Alvaro René", dueno_at: "2026-12-08T15:00:00Z", admin_por: "Fabiana Durán", admin_at: "2026-12-08T16:00:00Z", posiciones: ["Recursos Humanos"] },
      { funcion: "mi_pago", claves: ["N:planilla.mia"], dueno: true, admin: false, dueno_por: "Alvaro René", dueno_at: "2026-12-08T15:00:00Z", admin_por: null, admin_at: null, posiciones: [] },
    ];
    return { nivel, apagadas: ["N:planilla.mia"], funciones: todas.filter((f) => nivel === "dueno" || (nivel === "admin" ? f.dueno : f.dueno && f.admin)) };
  })(),
  funciones_opcionales_historial: [
    { id: "h2", funcion: "planilla", nivel: "admin", si: true, created_at: "2026-12-08T16:00:00Z", por: "Fabiana Durán" },
    { id: "h1", funcion: "planilla", nivel: "dueno", si: true, created_at: "2026-12-08T15:00:00Z", por: "Alvaro René" },
    { id: "h0", funcion: "mi_pago", nivel: "dueno", si: true, created_at: "2026-12-08T15:00:00Z", por: "Alvaro René" },
  ],
  // Hoja de horas (09/12/2026): ?ver=ajustes&p=hoja — datos inventados.
  hoja_ajustes_empresa: {"aprobacion": true, "tiempo_a_mano": "pedir", "motivo_obligatorio": true, "frecuencia": "quincenal", "puedo_ajustar": true, "motivos": ["Olvidé marcar la entrada", "Olvidé marcar la salida", "Reunión fuera de Maven", "Trabajo sin conexión", "Falla de internet o de la computadora", "Corrección de un error", "Otro"], "periodo": {"desde": "2026-12-01", "hasta": "2026-12-15"}},
  hoja_ver: {"gestiono": true, "config": {"aprobacion": true, "tiempo_a_mano": "pedir", "motivo_obligatorio": true}, "dias": [{"dia": "2026-12-01", "estado": "a_tiempo", "horario_inicio": "2026-12-01T08:00:00-05:00", "horario_fin": "2026-12-01T16:00:00-05:00", "entrada": "2026-12-01T08:02:00-05:00", "salida": "2026-12-01T16:01:00-05:00", "trabajo_seg": 25200, "pausa_seg": 1800, "descuento_seg": 0, "tarde_min": 0, "guardado_seg": 27000, "ajuste_seg": 0, "total_seg": 27000, "bloqueado": false, "planilla": "pagada", "ajustes": []}, {"dia": "2026-12-02", "estado": "tarde", "horario_inicio": "2026-12-02T08:00:00-05:00", "horario_fin": "2026-12-02T16:00:00-05:00", "entrada": "2026-12-02T08:24:00-05:00", "salida": "2026-12-02T16:03:00-05:00", "trabajo_seg": 24000, "pausa_seg": 1800, "descuento_seg": 0, "tarde_min": 24, "guardado_seg": 25800, "ajuste_seg": 0, "total_seg": 25800, "bloqueado": false, "ajustes": []}, {"dia": "2026-12-03", "estado": "a_tiempo", "horario_inicio": "2026-12-03T08:00:00-05:00", "horario_fin": "2026-12-03T16:00:00-05:00", "entrada": "2026-12-03T08:00:00-05:00", "salida": "2026-12-03T14:00:00-05:00", "trabajo_seg": 18000, "pausa_seg": 1800, "descuento_seg": 0, "tarde_min": 0, "guardado_seg": 19800, "ajuste_seg": 7200, "total_seg": 27000, "bloqueado": false, "ajustes": [{"id": "a1", "segundos": 7200, "desde": "14:00", "hasta": "16:00", "es_pausa": false, "motivo": "Reunión fuera de Maven", "nota": "Visita al cliente", "estado": "aprobado", "pedido_por": "u2", "pedido_por_nombre": "Fabiana Durán", "creado_at": "2026-12-03T15:00:00Z", "decidido_at": "2026-12-03T16:00:00Z", "decidido_nota": null, "decidido_por_nombre": "Fabiana Durán"}]}, {"dia": "2026-12-04", "estado": "a_tiempo", "horario_inicio": "2026-12-04T08:00:00-05:00", "horario_fin": "2026-12-04T16:00:00-05:00", "entrada": "2026-12-04T07:58:00-05:00", "salida": "2026-12-04T16:00:00-05:00", "trabajo_seg": 25200, "pausa_seg": 1800, "descuento_seg": 0, "tarde_min": 0, "guardado_seg": 27000, "ajuste_seg": 0, "total_seg": 27000, "bloqueado": false, "ajustes": [{"id": "a2", "segundos": 3600, "desde": "16:00", "hasta": "17:00", "es_pausa": false, "motivo": "Olvidé marcar la salida", "nota": "Seguí hasta las 5", "estado": "pendiente", "pedido_por": "yo", "pedido_por_nombre": "Alvaro René", "creado_at": "2026-12-03T15:00:00Z", "decidido_at": null, "decidido_nota": null, "decidido_por_nombre": null}]}, {"dia": "2026-12-05", "estado": "falto", "horario_inicio": "2026-12-05T08:00:00-05:00", "horario_fin": "2026-12-05T16:00:00-05:00", "entrada": null, "salida": null, "trabajo_seg": 0, "pausa_seg": 0, "descuento_seg": 0, "tarde_min": 0, "guardado_seg": 0, "ajuste_seg": 0, "total_seg": 0, "bloqueado": false, "ajustes": []}, {"dia": "2026-12-06", "estado": null, "horario_inicio": null, "horario_fin": null, "entrada": null, "salida": null, "trabajo_seg": 0, "pausa_seg": 0, "descuento_seg": 0, "tarde_min": 0, "guardado_seg": 0, "ajuste_seg": 0, "total_seg": 0, "bloqueado": false, "ajustes": []}, {"dia": "2026-12-07", "estado": null, "horario_inicio": null, "horario_fin": null, "entrada": null, "salida": null, "trabajo_seg": 0, "pausa_seg": 0, "descuento_seg": 0, "tarde_min": 0, "guardado_seg": 0, "ajuste_seg": 0, "total_seg": 0, "bloqueado": false, "ajustes": []}, {"dia": "2026-12-08", "estado": "a_tiempo", "horario_inicio": "2026-12-08T08:00:00-05:00", "horario_fin": "2026-12-08T16:00:00-05:00", "entrada": "2026-12-08T08:01:00-05:00", "salida": "2026-12-08T16:10:00-05:00", "trabajo_seg": 25800, "pausa_seg": 1800, "descuento_seg": 600, "tarde_min": 0, "guardado_seg": 27600, "ajuste_seg": 0, "total_seg": 27600, "bloqueado": false, "ajustes": []}], "hojas": []},
  hojas_bandeja: [{"user_id": "u2", "nombre": "Lucía Ferrer", "avatar_url": null, "horas_seg": 134400, "a_mano_seg": 7200, "dias": 5, "tardes": 1, "faltas": 1, "pendientes": 1, "hoja": null}, {"user_id": "u3", "nombre": "Tomás Rincón", "avatar_url": null, "horas_seg": 158400, "a_mano_seg": 0, "dias": 6, "tardes": 0, "faltas": 0, "pendientes": 0, "hoja": {"estado": "enviada", "enviada_at": "2026-12-08T20:00:00Z", "nota": null}}, {"user_id": "u4", "nombre": "Paula Mejía", "avatar_url": null, "horas_seg": 151200, "a_mano_seg": -1800, "dias": 6, "tardes": 2, "faltas": 0, "pendientes": 0, "hoja": {"estado": "aprobada", "enviada_at": "2026-12-08T20:00:00Z", "nota": null}}, {"user_id": "u5", "nombre": "Irene Salas", "avatar_url": null, "horas_seg": 0, "a_mano_seg": 0, "dias": 0, "tardes": 0, "faltas": 0, "pendientes": 0, "hoja": null}],
  // Topes, hora doble y feriados (09/12/2026) — datos inventados.
  planilla_reglas_mas: {"doble_desde_h": 10, "doble_factor": 2, "feriado_factor": 1.5, "limite_accion": "avisar", "puedo_reglas": true, "limite_empresa": {"semana_h": 44, "dia_h": null}, "limites": [{"user_id": "u3", "nombre": "Tomás Rincón", "avatar_url": null, "semana_h": 30, "dia_h": 6}], "feriados": [{"id": "f3", "dia": "2026-12-08", "nombre": "Día de la empresa", "cada_ano": false, "pagado": false, "horas": 0}, {"id": "f1", "dia": "2026-01-01", "nombre": "Año Nuevo", "cada_ano": true, "pagado": true, "horas": 8}, {"id": "f2", "dia": "2026-12-25", "nombre": "Navidad", "cada_ano": true, "pagado": true, "horas": 8}]},
  planilla_limites_pasados: [{"user_id": "u2", "nombre": "Lucía Ferrer", "avatar_url": null, "que": "semana", "dia": "2026-11-30", "horas_seg": 172800, "limite_seg": 158400}, {"user_id": "u3", "nombre": "Tomás Rincón", "avatar_url": null, "que": "dia", "dia": "2026-12-03", "horas_seg": 27000, "limite_seg": 21600}],
  // Ausencias (09/12/2026): ?ver=ajustes&p=ausencias — datos inventados.
  ausencias_ajustes: {"puedo_gestionar": true, "tengo_equipo": true, "tipos": [{"id": "t1", "nombre": "Vacaciones", "pagada": true, "dias_ano": 15, "activo": true}, {"id": "t2", "nombre": "Incapacidad médica", "pagada": true, "dias_ano": null, "activo": true}, {"id": "t3", "nombre": "Permiso personal", "pagada": false, "dias_ano": null, "activo": true}, {"id": "t4", "nombre": "Licencia", "pagada": true, "dias_ano": null, "activo": false}]},
  ausencias_saldo: [{"tipo_id": "t1", "nombre": "Vacaciones", "pagada": true, "dias_ano": 15, "usados": 6, "pendientes": 3}, {"tipo_id": "t2", "nombre": "Incapacidad médica", "pagada": true, "dias_ano": null, "usados": 2, "pendientes": 0}, {"tipo_id": "t3", "nombre": "Permiso personal", "pagada": false, "dias_ano": null, "usados": 1, "pendientes": 0}],
  ausencias_lista: [{"id": "a1", "user_id": "yo", "nombre": "Alvaro René", "avatar_url": null, "tipo_id": "t1", "tipo": "Vacaciones", "pagada": true, "desde": "2026-12-21", "hasta": "2026-12-23", "completo": true, "horas_dia": 8, "dias": 3, "nota": "Viaje de fin de año", "estado": "pendiente", "creado_at": "2026-12-01T15:00:00Z", "decidida_nota": null, "decidida_por_nombre": null, "es_mia": true, "puedo_decidir": true}, {"id": "a2", "user_id": "u2", "nombre": "Lucía Ferrer", "avatar_url": null, "tipo_id": "t1", "tipo": "Vacaciones", "pagada": true, "desde": "2026-12-28", "hasta": "2026-12-31", "completo": true, "horas_dia": 8, "dias": 4, "nota": null, "estado": "pendiente", "creado_at": "2026-12-01T15:00:00Z", "decidida_nota": null, "decidida_por_nombre": null, "es_mia": false, "puedo_decidir": true}, {"id": "a3", "user_id": "u3", "nombre": "Tomás Rincón", "avatar_url": null, "tipo_id": "t1", "tipo": "Permiso personal", "pagada": false, "desde": "2026-12-11", "hasta": "2026-12-11", "completo": false, "horas_dia": 4, "dias": 1, "nota": "Cita médica", "estado": "pendiente", "creado_at": "2026-12-01T15:00:00Z", "decidida_nota": null, "decidida_por_nombre": null, "es_mia": false, "puedo_decidir": true}, {"id": "a4", "user_id": "yo", "nombre": "Alvaro René", "avatar_url": null, "tipo_id": "t1", "tipo": "Vacaciones", "pagada": true, "desde": "2026-07-06", "hasta": "2026-07-11", "completo": true, "horas_dia": 8, "dias": 6, "nota": null, "estado": "aprobada", "creado_at": "2026-12-01T15:00:00Z", "decidida_nota": null, "decidida_por_nombre": null, "es_mia": true, "puedo_decidir": true}, {"id": "a5", "user_id": "u4", "nombre": "Paula Mejía", "avatar_url": null, "tipo_id": "t1", "tipo": "Incapacidad médica", "pagada": true, "desde": "2026-11-17", "hasta": "2026-11-18", "completo": true, "horas_dia": 8, "dias": 2, "nota": null, "estado": "aprobada", "creado_at": "2026-12-01T15:00:00Z", "decidida_nota": null, "decidida_por_nombre": null, "es_mia": false, "puedo_decidir": true}, {"id": "a6", "user_id": "u2", "nombre": "Lucía Ferrer", "avatar_url": null, "tipo_id": "t1", "tipo": "Permiso personal", "pagada": false, "desde": "2026-10-09", "hasta": "2026-10-09", "completo": true, "horas_dia": 8, "dias": 1, "nota": null, "estado": "negada", "creado_at": "2026-12-01T15:00:00Z", "decidida_nota": null, "decidida_por_nombre": null, "es_mia": false, "puedo_decidir": true}],
  planilla_puedo: true,
  planilla_mia_puedo: true,
  planilla_ajustes: [{ frecuencia: "quincenal", dias_revision: 2, moneda: "USD", puedo_gestionar: true, puedo_aprobar: true, extra_modo: "dia", extra_desde_h: 8, extra_factor: 1.5, fijo_descuenta_falta: false }],
  planilla_ver: {
    desde: "2026-12-01", hasta: "2026-12-15", estado: "abierta", terminado: false, pagada_fecha: null, pagada_nota: null,
    lineas: [
      { user_id: "p1", nombre: "Laura Méndez", tipo: "hora", monto: 4.5, moneda: "USD", horas_seg: 46 * 3600, extra_seg: 2 * 3600, dias: 6, tardes: 1, faltas: 0, total: 231.5, falta: null,
        partes: [{ que: "horas", seg: 44 * 3600, tarifa: 4.5, valor: 198 }, { que: "extra", seg: 2 * 3600, tarifa: 4.5, factor: 1.5, valor: 13.5 }, { que: "ajuste", id: "a1", nombre: "Bono de puntualidad", valor: 20 }] },
      { user_id: "p2", nombre: "Andrés Rojas", tipo: "hora", monto: 4, moneda: "USD", horas_seg: 47.5 * 3600, extra_seg: 0, dias: 6, tardes: 0, faltas: 0, total: 190, partes: [{ que: "horas", seg: 47.5 * 3600, tarifa: 4, valor: 190 }], falta: null },
      { user_id: "p3", nombre: "Camila Torres", tipo: "fijo", monto: 3600000, moneda: "COP", horas_seg: 40 * 3600, extra_seg: 0, dias: 5, tardes: 0, faltas: 1, total: 1800000, partes: [{ que: "fijo", valor: 1800000 }], falta: null },
      { user_id: "p4", nombre: "Julián Vega", tipo: "fijo", monto: 4000000, moneda: "COP", horas_seg: 48 * 3600, extra_seg: 0, dias: 6, tardes: 2, faltas: 0, total: 1900000, falta: null,
        partes: [{ que: "fijo", valor: 2000000 }, { que: "ajuste", id: "a3", nombre: "Préstamo", pct: 5, valor: -100000 }] },
      { user_id: "p5", nombre: "Valeria Ríos", tipo: null, monto: null, moneda: null, horas_seg: 38 * 3600, extra_seg: 0, dias: 5, tardes: 0, faltas: 1, total: null, partes: [], falta: "sin_sueldo" },
    ],
  },
  // Pieza 7 (09/12/2026): horas extra por grupo, como las tiene Kash en Hubstaff.
  planilla_extras_lista: {
    puedo_cambiar: true, hoy: "2026-12-09",
    reglas: [
      { id: "x1", nombre: "Grupo 44 horas", tipo: "semana", desde_h: 44, factor: 2, empieza: "2026-11-02", archivada_at: null, estado: "activa", alcanza: 6,
        posiciones: [{ id: "po1", nombre: "Soporte" }], personas: [{ user_id: "p2", nombre: "Andrés Rojas" }] },
      { id: "x2", nombre: "Grupo 45 horas", tipo: "semana", desde_h: 45, factor: 1, empieza: "2026-11-02", archivada_at: null, estado: "activa", alcanza: 1,
        posiciones: [], personas: [{ user_id: "p4", nombre: "Julián Vega" }] },
      { id: "x3", nombre: "Más de 9 al día", tipo: "dia", desde_h: 9, factor: 1.5, empieza: "2026-12-14", archivada_at: null, estado: "programada", alcanza: 1,
        posiciones: [], personas: [{ user_id: "p1", nombre: "Laura Méndez" }] },
      { id: "x4", nombre: "Grupo 48 horas", tipo: "semana", desde_h: 48, factor: 0.5, empieza: "2026-09-07", archivada_at: "2026-11-30T15:00:00Z", estado: "archivada", alcanza: 0,
        posiciones: [], personas: [] },
    ],
    posiciones: [{ id: "po1", nombre: "Soporte", personas: 5 }, { id: "po2", nombre: "Diseño", personas: 2 }, { id: "po3", nombre: "Bodega", personas: 3 }],
  },
  // Pieza 6 (09/12/2026): período por persona y pagar por horas.
  planilla_frecuencias_lista: {
    empresa: "quincenal", puedo_cambiar: true,
    grupos: [{ frecuencia: "quincenal", personas: 4, es_empresa: true }, { frecuencia: "semanal", personas: 1, es_empresa: false }],
    personas: [{ user_id: "p2", nombre: "Andrés Rojas", avatar_url: null, frecuencia: "semanal" }],
  },
  planilla_horas_ver: {
    desde: "2026-11-30", hasta: "2026-12-06", terminado: true, puedo_pagar: true,
    lineas: [
      { user_id: "p1", nombre: "Laura Méndez", monto: 4.5, moneda: "USD", horas_seg: 41 * 3600, extra_seg: 3600, total: 186.75, falta: null, choque: null,
        partes: [{ que: "horas", seg: 40 * 3600, tarifa: 4.5, valor: 180 }, { que: "extra", seg: 3600, tarifa: 4.5, factor: 1.5, valor: 6.75 }] },
      { user_id: "p2", nombre: "Andrés Rojas", monto: 4, moneda: "USD", horas_seg: 38 * 3600, extra_seg: 0, total: 152, falta: null, choque: null, partes: [{ que: "horas", seg: 38 * 3600, tarifa: 4, valor: 152 }] },
      { user_id: "p6", nombre: "Mateo Salas", monto: 5, moneda: "USD", horas_seg: 20 * 3600, extra_seg: 0, total: 100, falta: null, choque: "pago_horas", partes: [{ que: "horas", seg: 20 * 3600, tarifa: 5, valor: 100 }] },
    ],
  },
  planilla_sumas_lista: [
    { id: "a1", user_id: "p1", persona: "Laura Méndez", nombre: "Bono de puntualidad", signo: "suma", como: "monto", monto: 20, cuando: "cada", desde: "2026-11-01", hasta: null, creado_at: "2026-10-30T15:00:00Z", por: "Alvaro René" },
    { id: "a2", user_id: "p2", persona: "Andrés Rojas", nombre: "Bono de fin de año", signo: "suma", como: "monto", monto: 50, cuando: "una", desde: "2026-12-20", hasta: null, creado_at: "2026-12-01T15:00:00Z", por: "Alvaro René" },
    { id: "a3", user_id: "p4", persona: "Julián Vega", nombre: "Préstamo", signo: "resta", como: "porcentaje", monto: 5, cuando: "cada", desde: "2026-10-01", hasta: "2027-03-31", creado_at: "2026-09-28T15:00:00Z", por: "Andrea Gómez" },
  ],
  planilla_pagos: {
    periodos: [
      { desde: "2026-11-16", hasta: "2026-11-30", estado: "congelada", pagada_fecha: null, pagada_nota: null, por: "Alvaro René", personas: 4, totales: [{ moneda: "COP", total: 3900000, personas: 2 }, { moneda: "USD", total: 412.5, personas: 2 }] },
      { desde: "2026-11-01", hasta: "2026-11-15", estado: "pagada", pagada_fecha: "2026-11-17", pagada_nota: "Transferencia del banco", por: "Alvaro René", personas: 4, totales: [{ moneda: "COP", total: 3900000, personas: 2 }, { moneda: "USD", total: 398, personas: 2 }] },
    ],
    por_horas: [
      { id: "h1", user_id: "p6", persona: "Mateo Salas", desde: "2026-11-30", hasta: "2026-12-06", horas_seg: 20 * 3600, total: 100, moneda: "USD", fecha: "2026-12-07", nota: "Semana de apoyo", por: "Alvaro René" },
    ],
    unicos: [
      { id: "u1", user_id: "p1", persona: "Laura Méndez", monto: 30, moneda: "USD", fecha: "2026-12-02", nota: "Bono por meta de noviembre", por: "Alvaro René" },
      { id: "u2", user_id: "p2", persona: "Andrés Rojas", monto: 30, moneda: "USD", fecha: "2026-12-02", nota: "Bono por meta de noviembre", por: "Alvaro René" },
    ],
  },
  planilla_mia: {
    sueldo: { tipo: "hora", monto: 4.5, moneda: "USD", desde: "2026-09-01" },
    actual: { desde: "2026-12-01", hasta: "2026-12-15", linea: { user_id: "yo", nombre: "Laura Méndez", tipo: "hora", monto: 4.5, moneda: "USD", horas_seg: 46 * 3600, extra_seg: 2 * 3600, dias: 6, tardes: 1, faltas: 0, total: 231.5, falta: null,
      partes: [{ que: "horas", seg: 44 * 3600, tarifa: 4.5, valor: 198 }, { que: "extra", seg: 2 * 3600, tarifa: 4.5, factor: 1.5, valor: 13.5 }, { que: "ajuste", id: "a1", nombre: "Bono de puntualidad", valor: 20 }] } },
    recibos: [
      { desde: "2026-11-16", hasta: "2026-11-30", estado: "congelada", pagada_fecha: null, pagada_nota: null, linea: { user_id: "yo", nombre: "Laura Méndez", tipo: "hora", monto: 4.5, moneda: "USD", horas_seg: 88 * 3600, extra_seg: 0, dias: 11, tardes: 0, faltas: 0, total: 416, falta: null, partes: [{ que: "horas", seg: 88 * 3600, tarifa: 4.5, valor: 396 }, { que: "ajuste", id: "a1", nombre: "Bono de puntualidad", valor: 20 }] } },
      { desde: "2026-11-01", hasta: "2026-11-15", estado: "pagada", pagada_fecha: "2026-11-17", pagada_nota: "Transferencia del banco", linea: { user_id: "yo", nombre: "Laura Méndez", tipo: "hora", monto: 4.5, moneda: "USD", horas_seg: 84 * 3600, extra_seg: 0, dias: 11, tardes: 1, faltas: 0, total: 398, falta: null, partes: [{ que: "horas", seg: 84 * 3600, tarifa: 4.5, valor: 378 }, { que: "ajuste", id: "a1", nombre: "Bono de puntualidad", valor: 20 }] } },
    ],
    unicos: [{ id: "u1", monto: 30, moneda: "USD", fecha: "2026-12-02", nota: "Bono por meta de noviembre" }],
    por_horas: [{ id: "h9", desde: "2026-10-26", hasta: "2026-10-31", horas_seg: 40 * 3600, total: 180, moneda: "USD", fecha: "2026-11-02", nota: "Semana de apoyo" }],
  },
  planilla_sueldos_lista: [
    { user_id: "p1", nombre: "Laura Méndez", avatar_url: null, posicion: "Soporte", tipo: "hora", monto: 4.5, moneda: "USD", desde: "2026-09-01", soy_yo: false, historial: [
      { id: "s2", tipo: "hora", monto: 4.5, moneda: "USD", desde: "2026-09-01", nota: "Aumento por un año", creado_at: "2026-08-28T15:00:00Z", por: "Alvaro René" },
      { id: "s1", tipo: "hora", monto: 4, moneda: "USD", desde: "2025-09-01", nota: "Sueldo de entrada", creado_at: "2025-08-30T15:00:00Z", por: "Alvaro René" }] },
    { user_id: "p2", nombre: "Andrés Rojas", avatar_url: null, posicion: "Soporte", tipo: "hora", monto: 4, moneda: "USD", desde: "2026-03-12", soy_yo: false, historial: [
      { id: "s3", tipo: "hora", monto: 4, moneda: "USD", desde: "2026-03-12", nota: "Sueldo de entrada", creado_at: "2026-03-10T15:00:00Z", por: "Andrea Gómez" }] },
    { user_id: "p3", nombre: "Camila Torres", avatar_url: null, posicion: "Diseño", tipo: "fijo", monto: 3600000, moneda: "COP", desde: "2026-06-01", soy_yo: false, historial: [
      { id: "s5", tipo: "fijo", monto: 3600000, moneda: "COP", desde: "2026-06-01", nota: "Pasó de por hora a fijo", creado_at: "2026-05-29T15:00:00Z", por: "Alvaro René" },
      { id: "s4", tipo: "hora", monto: 18000, moneda: "COP", desde: "2026-02-03", nota: null, creado_at: "2026-02-01T15:00:00Z", por: "Andrea Gómez" }] },
    { user_id: "p4", nombre: "Julián Vega", avatar_url: null, posicion: "Bodega", tipo: "fijo", monto: 4000000, moneda: "COP", desde: "2026-01-01", soy_yo: false, historial: [
      { id: "s6", tipo: "fijo", monto: 4000000, moneda: "COP", desde: "2026-01-01", nota: null, creado_at: "2025-12-28T15:00:00Z", por: "Alvaro René" }] },
    { user_id: "p5", nombre: "Valeria Ríos", avatar_url: null, posicion: "Ventas en calle", tipo: null, monto: null, moneda: null, desde: null, soy_yo: false, historial: [] },
  ],
  // Pausas del equipo (02/12/2026): ?ver=ajustes&p=pausas-equipo
  pausas_equipo_lista: [
    { user_id: "yo", nombre: "Andrea Gómez", avatar_url: null, posicion: "Jefe de RR. HH.", posicion_modalidad_id: "m1", posicion_modalidad: "Turno completo", posicion_comida_min: 60, posicion_bano_min: 10, persona_modalidad_id: null, persona_comida_min: null, persona_bano_min: null, comida_min: 60, bano_min: 10, origen: "puesto", soy_yo: true },
    { user_id: "p1", nombre: "Brayan Castaño", avatar_url: null, posicion: "Marketing", posicion_modalidad_id: "m1", posicion_modalidad: "Turno completo", posicion_comida_min: 60, posicion_bano_min: 10, persona_modalidad_id: null, persona_comida_min: null, persona_bano_min: null, comida_min: 60, bano_min: 10, origen: "puesto", soy_yo: false },
    { user_id: "p2", nombre: "Camila Ríos", avatar_url: null, posicion: "Chatter", posicion_modalidad_id: "m2", posicion_modalidad: "Medio turno", posicion_comida_min: 30, posicion_bano_min: 10, persona_modalidad_id: "m1", persona_comida_min: null, persona_bano_min: null, comida_min: 60, bano_min: 10, origen: "persona", soy_yo: false },
    { user_id: "p3", nombre: "Daniel Ospina", avatar_url: null, posicion: "Chatter Supervisor", posicion_modalidad_id: "m2", posicion_modalidad: "Medio turno", posicion_comida_min: 30, posicion_bano_min: 10, persona_modalidad_id: null, persona_comida_min: 45, persona_bano_min: null, comida_min: 45, bano_min: 10, origen: "persona", soy_yo: false },
    { user_id: "p4", nombre: "Laura Pérez", avatar_url: null, posicion: "Freelance", posicion_modalidad_id: "mod-0", posicion_modalidad: "Sin pausa", posicion_comida_min: 0, posicion_bano_min: 0, persona_modalidad_id: null, persona_comida_min: null, persona_bano_min: null, comida_min: 0, bano_min: 0, origen: "puesto", soy_yo: false },
  ],
  posiciones_niveles: [
    { posicion_id: "p1", nivel: "miembro", puede_cambiar: true },
    { posicion_id: "p2", nivel: "supervisor", puede_cambiar: true },
    { posicion_id: "p3", nivel: "gerencia", puede_cambiar: true },
    { posicion_id: "p4", nivel: "miembro", puede_cambiar: true },
    { posicion_id: "p5", nivel: "ninguno", puede_cambiar: false },
  ],
  exigencias_por_puesto: {
    puestos: PUESTOS.map((p, i) => ({ ...p, pide_camara: i < 3, pide_pantalla: i !== 2, puede_cambiar: i !== 2, motivo: i === 2 ? "propio" : null })),
    cambios: [
      { id: "c1", created_at: hace(90), tipo: "puesto", actor: "Alvaro René", puesto: "Closer", persona: null, puesto_antes: null, puesto_despues: null, camara_antes: true, camara_despues: false, pantalla_antes: true, pantalla_despues: true, afectados: 4 },
      { id: "c2", created_at: hace(60 * 26), tipo: "persona", actor: "Fabiana Durán", puesto: null, persona: "Isabel Tuiran", puesto_antes: "Closer", puesto_despues: "Chatter", camara_antes: false, camara_despues: true, pantalla_antes: true, pantalla_despues: true, afectados: 1 },
    ],
  },
  posiciones_modo_de_trabajo: PUESTOS.map((p, i) => ({ id: p.id, solo_navegador: i === 4, debe_cowork: i !== 3 })),
  gracia_de_mi_empresa: { minutos: 10, puede_cambiar: true, puestos: { p2: 20 } },
  turnos_de_mi_empresa: {
    puede_editar: true,
    turnos: [
      { id: "t1", nombre: "AM", entrada: "08:00", salida: "16:00", activa: true, puestos: 3, personas: 14 },
      { id: "t2", nombre: "PM", entrada: "16:00", salida: "00:00", activa: true, puestos: 2, personas: 9 },
      { id: "t3", nombre: "Madrugada", entrada: "00:00", salida: "08:00", activa: true, puestos: 0, personas: 2 },
    ],
    puestos: PUESTOS.map((p, i) => ({ id: p.id, nombre: p.nombre, turno_id: i % 3 === 0 ? "t1" : i % 3 === 1 ? "t2" : null, puede: true, personas: p.personas })),
    conflictos: [{ user_id: "u2", nombre: "Breyner Garzon", usa: "AM", puestos: [{ puesto: "Chatter", turno: "AM" }, { puesto: "Closer", turno: "PM" }] }],
  },
  areas_de_mi_empresa: {
    puede_editar: true,
    areas: [{ id: "a1", nombre: "Chat", puestos: 2 }, { id: "a2", nombre: "Ventas", puestos: 1 }],
    puestos: PUESTOS.map((p, i) => ({ id: p.id, nombre: p.nombre, area_id: i < 2 ? "a1" : i === 3 ? "a2" : null, personas: p.personas })),
  },
  horario_de_mi_empresa: { minutos_antes: 15, tolerancia_min: 5, puede_cambiar: true },
  pausas_modalidades_de_mi_empresa: {
    puede_editar: true,
    modalidades: [
      { id: "m1", nombre: "Turno completo", comida_min: 60, bano_min: 10, activa: true, puestos: 3, personas: 21, comida_hora: "12:30", comida_obligatoria: true, comida_margen_min: 15 },
      { id: "m2", nombre: "Medio turno", comida_min: 30, bano_min: 10, activa: true, puestos: 2, personas: 5, comida_hora: null, comida_obligatoria: false, comida_margen_min: 15 },
    ],
  },
  interruptores_de_persona: {
    puedo: true, soy_dueno: true, celular_prohibido: false,
    posicion: { "N:msg.llamar": true, "N:meet.invitar_externos": false },
    filas: [{ clave: "N:meet.invitar_externos", valor: true, cambiado_at: hace(60 * 5), cambiado_por: "yo", por_nombre: "Alvaro René" }],
  },
  drive_espacio_por_puesto: { puede: true, por_defecto_gb: 50, puestos: PUESTOS.map((p, i) => ({ id: p.id, nombre: p.nombre, gb: i === 1 ? 200 : null, sin_tope: i === 0, personas: p.personas })) },
  constructor_posiciones_datos: {
    posiciones: POSICIONES,
    asignaciones: [
      { user_id: "u1", posicion_id: "p1" }, { user_id: "u2", posicion_id: "p1" }, { user_id: "u2", posicion_id: "p4" },
      { user_id: "u3", posicion_id: "p2" }, { user_id: "u4", posicion_id: "p3" }, { user_id: "yo", posicion_id: "p0" },
    ],
    personas: GENTE,
    marcas: [{ user_id: "u3", protegido: true, sin_camara: false, deshabilitada: false, updated_at: "2026-11-20T10:00:00Z" }],
    revisiones: [{ user_id: "u2", revision: 1, denegadas: ["N:msg.llamar"] }],
    duenos: [{ user_id: "yo" }],
    dueno: true,
    acciones: { agregar: true, editar: true, borrar: true, activar: true, permisos: true },
  },
};

const TABLAS: Record<string, unknown[]> = {
  user_roles: [{ role: "admin", user_id: "yo" }],
  role_groups: [{ role_name: "admin", is_supervisor_or_above: true }],
  tenant_owners: [{ user_id: "yo" }],
  app_flags: [{ key: "posiciones_mandan", enabled: true }],
  profiles: [{ id: "yo", full_name: "Alvaro René", avatar_url: null, avatar_seed: "fcdfdfcb-c0ab-4c82-b6d9-d50d37ab086e:kj6afl", phone_e164: "+573001234567", whatsapp_verified_at: null, whatsapp_push_name: null }],
  notification_settings: [],
  notification_preferences: [],
  // Historial de accesos (07/12/2026).
  personas_accesos_auditoria: [
    { id: "a1", user_id: "u1", actor: "yo", antes: { revision: 0, denegadas: [], posiciones: ["p4"] }, despues: { revision: 1, denegadas: [], posiciones: ["p1"] }, created_at: hace(60 * 3) },
    { id: "a2", user_id: "u3", actor: "u4", antes: { revision: 0, denegadas: [], posiciones: [] }, despues: { revision: 1, denegadas: [], posiciones: ["p2"] }, created_at: hace(60 * 30) },
  ],
  posiciones_revisiones: [
    { id: "r1", posicion_id: "p1", actor: "u4", antes: { checks: {} }, despues: { checks: { "N:msg.llamar": true } }, created_at: hace(90) },
    { id: "r2", posicion_id: "p2", actor: "yo", antes: { checks: { "N:msg.llamar": true, "N:meet.crear": true } }, despues: { checks: { "N:msg.llamar": true } }, created_at: hace(60 * 50) },
  ],
  personas_interruptores: [{ user_id: "u1", clave: "N:meet.invitar_externos", valor: true, cambiado_por: "yo", cambiado_at: hace(60 * 5) }],
};

/** Un «query builder» de mentira: encadena lo que le pidan y al final da las filas. */
function constructor(filas: unknown[]) {
  const respuesta = { data: filas, error: null, count: filas.length, status: 200, statusText: "OK" };
  const b: Record<string, unknown> = {};
  const encadenar = () => b;
  for (const m of ["select", "eq", "neq", "gt", "gte", "lt", "lte", "in", "is", "not", "or", "and", "filter", "match", "order", "limit", "range",
    "ilike", "like", "contains", "containedBy", "overlaps", "textSearch", "insert", "update", "upsert", "delete", "returns", "abortSignal", "csv"]) b[m] = encadenar;
  b.single = () => Promise.resolve({ ...respuesta, data: filas[0] ?? null });
  b.maybeSingle = b.single;
  b.then = (ok: (v: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve(respuesta).then(ok, mal);
  return b;
}

let preparado = false;
function prepararAjustes() {
  if (preparado) return;
  preparado = true;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const s = supabase as any;
  s.from = (tabla: string) => {
    const filas = TABLAS[tabla] ?? [];
    const b = constructor(filas);
    // app_flags y profiles se piden con .eq(): devolvemos la fila que toca.
    if (tabla === "app_flags") b.maybeSingle = () => Promise.resolve({ data: filas[0] ?? null, error: null });
    return b;
  };
  s.rpc = (fn: string) => {
    let d = RPC[fn];
    // &estado=congelada: la planilla ya aprobada, con una persona pagada (pieza 6).
    if (fn === "planilla_ver" && new URLSearchParams(location.search).get("estado") === "congelada") {
      const v = d as { lineas: Array<Record<string, unknown>> };
      d = { ...v, estado: "congelada", terminado: true, lineas: v.lineas.map((l, i) => (i === 0 ? { ...l, pagada_at: "2026-12-17T15:00:00Z", pagada_fecha: "2026-12-17", pagada_nota: "Transferencia del banco" } : l)) };
    }
    // &estado=revision / &estado=aprobada: para ver la confirmación de aprobar y el «Reabrir».
    const est = new URLSearchParams(location.search).get("estado");
    if (fn === "planilla_ver" && (est === "revision" || est === "aprobada")) {
      const v = d as { lineas: Array<{ falta: unknown }> };
      d = { ...v, estado: est, terminado: true, puedo_reabrir: est === "aprobada", lineas: v.lineas.filter((l) => !l.falta) };
    }
    const b = constructor(Array.isArray(d) ? d : d === undefined ? [] : [d]);
    b.then = (ok: (v: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve({ data: d === undefined ? null : d, error: null }).then(ok, mal);
    return b;
  };
  const canal = () => {
    const c: Record<string, unknown> = {};
    c.on = () => c; c.subscribe = (cb?: (st: string) => void) => { cb?.("SUBSCRIBED"); return c; }; c.unsubscribe = () => Promise.resolve("ok");
    c.send = () => Promise.resolve("ok"); c.track = () => Promise.resolve("ok"); c.presenceState = () => ({});
    return c;
  };
  s.channel = canal;
  s.removeChannel = () => Promise.resolve("ok");
  s.getChannels = () => [];
  Object.defineProperty(s, "functions", { get: () => ({ invoke: () => Promise.resolve({ data: null, error: null }) }), configurable: true });
  s.auth.getSession = () => Promise.resolve({ data: { session: null }, error: null });
  s.auth.getUser = () => Promise.resolve({ data: { user: { id: "yo" } }, error: null });
  s.auth.onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });
}

const YO = { id: "yo", email: "dueno@ejemplo.test", app_metadata: {}, user_metadata: { full_name: "Alvaro René" }, aud: "authenticated", created_at: "2026-01-01" } as unknown as User;

const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

export default function BancoAjustes({ pagina, tab }: { pagina: string | null; tab: string | null }) {
  prepararAjustes();
  const p = pagina ?? "empresa";
  const ruta = p === "roles" ? (tab === "historial" ? "/ajustes/roles?s=historial" : tab?.startsWith("persona-") ? `/ajustes/roles?s=persona&p=${tab.slice(8)}` : tab?.startsWith("tema-") ? `/ajustes/roles?s=${tab.slice(5).split("~")[0]}${tab.includes("~") ? `&o=${tab.split("~")[1]}` : ""}` : "/ajustes/roles") : p === "posiciones" ? "/ajustes/posiciones" : p === "personas" ? "/ajustes/posiciones?persona=" : p === "notif" ? `/ajustes/notificaciones${tab ? `?tab=${tab}` : ""}`
    : p === "cuenta" || p === "admin" ? "/settings" : "/ajustes/empresa";
  const datos = RPC.constructor_posiciones_datos as { personas: never[]; asignaciones: never[] };
  return (
    <AuthContext.Provider value={{ user: YO, session: null, loading: false, signOut: async () => {} }}>
      <QueryClientProvider client={cliente}>
        <TooltipProvider>
          <MemoryRouter initialEntries={[ruta]}>
            <div className="flex h-screen flex-col bg-background text-foreground">
              {p === "empresa" && <Empresa />}
              {p === "roles" && <div className="flex-1 overflow-y-auto"><RolesYAccesos /></div>}
              {(p === "posiciones" || p === "personas") && <Posiciones />}
              {p === "permisos" && (
                <div className="flex-1 overflow-y-auto p-4 md:p-6">
                  <div className="flex w-full flex-col gap-5 pb-16">
                    <PermisosDe pos={POSICIONES[1]} personas={datos.personas} asignaciones={datos.asignaciones} onVolver={() => {}} />
                  </div>
                </div>
              )}
              {(p === "cuenta" || p === "admin") && <Settings />}
              {p === "notif" && <NotificacionesSettings />}
              {p === "pausas-equipo" && <div className="flex-1 overflow-y-auto"><PausasEquipo /></div>}
              {p === "planilla" && <div className="flex-1 overflow-y-auto"><Planilla /></div>}
              {p === "mi-pago" && <div className="flex-1 overflow-y-auto"><MiPago /></div>}
              {p === "hoja" && <div className="flex-1 overflow-y-auto"><HojaDeHoras /></div>}
              {p === "reportes" && <div className="flex-1 overflow-y-auto"><ReportesHoras /></div>}
              {p === "ausencias" && <div className="flex-1 overflow-y-auto"><Ausencias /></div>}
            </div>
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </AuthContext.Provider>
  );
}
