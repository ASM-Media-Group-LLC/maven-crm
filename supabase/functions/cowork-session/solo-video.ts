// La credencial de la sala de trabajo nunca se devuelve al visor. Las salidas
// están ligadas a cada integrante asignado y solo admiten cámara o pantalla.
export type Autorizar = (id: string, nombre: string, sala: string, acceso: "leer"|"enviar"|"control") => Promise<string>;
export async function prepararVista(id: string, origen: string, nombre: string, visor: string,
  personas: {id: string; full_name: string | null}[], firmar: Autorizar) {
  const destino = "vista_" + id;
  const salidas: Record<string,string> = {};
  for (const p of personas) salidas[p.id] = await firmar(p.id, p.full_name || "", destino, "enviar");
  const entrada = await firmar(visor, "📹 " + nombre, origen, "leer");
  const control = await firmar("__control", "", destino, "control");
  return {
    interno: { id, visor, entrada, control, salidas },
    publico: { token: await firmar(visor, nombre, destino, "leer"), room: destino, soloVideo: true },
  };
}

export function permisosVisuales(sala: string, acceso: "leer"|"enviar"|"control") {
  return {
    room: sala, roomJoin: true, canSubscribe: acceso==="leer", canPublish: acceso==="enviar",
    canPublishData: false,
    ...(acceso==="enviar" ? { canPublishSources: ["camera","screen_share"] } : {}),
  };
}
