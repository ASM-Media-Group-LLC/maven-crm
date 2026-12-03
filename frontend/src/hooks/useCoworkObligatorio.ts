import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useMiEstado } from "@/hooks/useMiEstado";
import { latidoActivo } from "@/lib/coworkLatido";
import { RUTA_GUIA_CONEXION } from "@/lib/guiaConexion";
import { RUTA_GUIA_APP } from "@/lib/guiaApp";

// TODOS ADENTRO DE COWORK (Alvaro, 13/11/2026): «Nadie puede estar fuera de un
// cowork… y si no, que no puedan entrar». Abrir Maven es estar trabajando (y
// cobrando), así que quien debe estar en Cowork —todos menos admins, dueño, Luis,
// Daniel, Breyner y Vanessa (debe_estar_en_cowork en la base)— solo puede usar
// Maven mientras está en su sala. Si no, Maven lo manda a Cowork. Ya en la sala usa
// todo: la llamada sigue en la ventanita.

/** Rutas que siempre se pueden abrir: entrar a Cowork, las llamadas de Maven,
 *  la guía de conexión (a quien se le cayó la llamada es justo a quien le sirve;
 *  el cartel de Argos «fuera de Cowork» le sigue saliendo ahí) y la guía para
 *  instalar la app (desde el 20/11 Cowork en el computador manda a la app: sin
 *  esto, quien no la tiene quedaba rebotando entre Cowork y la guía). */
export function rutaLibreDeCowork(ruta: string): boolean {
  const guia = (r: string) => ruta === r || ruta.startsWith(`${r}/`) || ruta.startsWith(`${r}?`);
  return ruta.startsWith("/cowork") || ruta.startsWith("/meet") || ruta.startsWith("/call/") ||
    guia(RUTA_GUIA_CONEXION) || guia(RUTA_GUIA_APP);
}

export interface EstadoCowork { debe: boolean; presente: boolean }

/** ¿Hay que mandar a esta persona a Cowork? Sin datos (cargando o falló la
 *  consulta) NO se bloquea: un fallo de red no puede dejar a nadie afuera. */
export function debeIrACowork(estado: EstadoCowork | null, enSalaAqui: boolean, ruta: string): boolean {
  if (!estado || !estado.debe) return false;
  if (enSalaAqui || estado.presente) return false;
  return !rutaLibreDeCowork(ruta);
}

export function useCoworkObligatorio(): { estado: EstadoCowork | null; enSalaAqui: boolean } {
  const { user } = useAuth();
  const [estado, setEstado] = useState<EstadoCowork | null>(null);
  const [enSalaAqui, setEnSalaAqui] = useState(() => latidoActivo() !== null);

  // 03/12/2026: lo trae mi_estado (useMiEstado), una sola llamada compartida
  // con alertas y turno, con segundos al azar; al volver a la pestaña pregunta
  // de una (refetchOnWindowFocus).
  const { data: miEstado } = useMiEstado();
  useEffect(() => {
    if (!user) { setEstado(null); return; }
    const fila = miEstado?.cowork?.[0];
    // Un fallo (null) no es «no está»: se deja lo último que se supo.
    if (fila) setEstado({ debe: fila.debe === true, presente: fila.presente === true });
  }, [user, miEstado]);

  // En ESTA pestaña se sabe al instante si está en la sala (el latido corre).
  useEffect(() => {
    const id = window.setInterval(() => setEnSalaAqui(latidoActivo() !== null), 1_000);
    return () => window.clearInterval(id);
  }, []);

  return { estado, enSalaAqui };
}
