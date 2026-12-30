import { describe, it, expect } from "vitest";
import { revisarPosicion } from "../../../../supabase/functions/cowork-session/permisos-posicion";
import { prepararVista, permisosVisuales } from "../../../../supabase/functions/cowork-session/solo-video";

describe("vista limitada de Cowork", () => {
  const revisar = (purpose: string, extra: boolean, permitir = true, fallo = false) =>
    revisarPosicion({ rpc: async (fn, args) => {
      if (fn === "posicion_decision") return {data:permitir,error:null};
      if (fn === "cowork_solo_video") return {data:extra && args._room === "sala",error:fallo};
      return {data:false,error:null};
    } }, "host", "issueLiveKitToken", {purpose, sessionId:"sesion",roomId:"sala"});
  it("una excepción visual nunca habilita ni la sala real ni el modo incógnito", async () => {
    expect(await revisar("monitor_room", true)).toEqual({ok:true, soloVideo:true});
    for (const modo of ["incognito_room","join_room","preview_room"]) {
      expect(await revisar(modo,true)).toMatchObject({ok:false,status:403});
    }
    expect(await revisar("monitor_room",false)).toMatchObject({ok:false,status:403});
    expect(await revisar("monitor_room",true,false)).toMatchObject({ok:false,status:403});
    expect(await revisar("monitor_room",true,true,true)).toMatchObject({ok:false,status:503});
  });
  it("el navegador solo recibe lectura del destino separado", async () => {
    const v=await prepararVista("uno","real","host","visor",[{id:"A",full_name:"Uno"}],
      async (id,_n,sala,modo) => JSON.stringify({id,...permisosVisuales(sala,modo)}));
    expect(JSON.parse(v.publico.token)).toEqual({id:"visor",room:"vista_uno",roomJoin:true,canPublish:false,canPublishData:false,canSubscribe:true});
    expect(JSON.stringify(v.publico)).not.toContain("real");
    expect(JSON.parse(v.interno.entrada)).toMatchObject({room:"real",canPublish:false});
    expect(JSON.parse(v.interno.salidas.A)).toMatchObject({canPublishSources:["camera","screen_share"],canSubscribe:false,room:"vista_uno"});
  });
});
