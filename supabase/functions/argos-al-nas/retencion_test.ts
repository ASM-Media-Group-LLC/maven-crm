import { caducarSuelta, confirmarCopia, depurar, rutaNas } from "./retencion.ts";
const f = { id: "imagen", user_id: "persona", path: "persona/dia/pantalla/123.jpg", en_nas: false, nas_path: "" };
f.nas_path = rutaNas(f);
const si = () => Promise.resolve(true);
const no = () => Promise.resolve(false);
const nunca = () => { throw new Error("Operación inesperada"); };
function comprobar(valor: boolean) { if (!valor) throw new Error("Resultado incorrecto"); }
Deno.test("conserva la referencia si el NAS no confirma", async () => comprobar(!await depurar(f, si, no)));
Deno.test("no borra el NAS si falla el buzón", async () => comprobar(!await depurar(f, no, nunca)));
Deno.test("solo retira la referencia con ambos borrados", async () => comprobar(await depurar(f, si, si)));
Deno.test("rechaza otra persona u otro espacio del NAS", async () => {
  comprobar(!await depurar({ ...f, user_id: "ajena" }, nunca, nunca));
  comprobar(!await depurar({ ...f, nas_path: "drive/otra" }, nunca, nunca));
  comprobar(!await depurar({ ...f, path: "otra/ruta" }, nunca, nunca));
});
Deno.test("reintenta los residuos de la versión anterior", async () => {
  comprobar(!await depurar({ ...f, en_nas: true }, no, nunca));
  comprobar(await depurar({ ...f, nas_path: null }, si, nunca));
  comprobar(await depurar({ ...f, path: null }, nunca, si));
});
const bytes = new Uint8Array([1, 2, 3]);
Deno.test("un conflicto no demuestra que los archivos coincidan", async () => {
  for (const copia of [null, new Uint8Array([3, 2, 1]), bytes]) {
    const ok = await confirmarCopia(bytes, f.nas_path, new Response(null, {status:409}), nunca, () => Promise.resolve(copia));
    comprobar(ok === (copia === bytes));
  }
});
Deno.test("verifica el recibo, la ruta, el tamaño y el contenido", async () => {
  const correcto = {op:"recibo", k:f.nas_path, size:3, sha256:"039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81"};
  for (const rec of [correcto, null, {...correcto, k:"otra"}, {...correcto, size:1}, {...correcto, sha256:"otro"}]) {
    const ok = await confirmarCopia(bytes, f.nas_path, Response.json({recibo:"ejemplo"}), () => Promise.resolve(rec), nunca);
    comprobar(ok === (rec === correcto));
  }
});

Deno.test("solo caducan pantallas nuevas sin ficha tras 30 días completos", async () => {
  const inicio = Date.parse("2026-12-30T00:00:00-05:00");
  const t = inicio + 86400_000;
  const ahora = t + 30 * 86400_000 + 1;
  const fecha = new Date(t).toISOString();
  const ruta = `00000000-0000-4000-8000-000000000001/2026-12-31/pantalla/${t}.jpg`;
  const obj = { id:"id", version:"v1", ruta, creada:fecha };
  const info = { id:"id", version:"v1", createdAt:fecha, updatedAt:fecha };
  for (const valor of [
    { ruta:ruta.replace("pantalla", "camara") }, { ruta:"../"+ruta }, { ruta:ruta+"\n" },
    { ruta:ruta.replace("2026-12-31","2026-12-28") }, { ruta:ruta.replace(String(t),String(inicio-1)) },
    { creada: new Date(inicio-1).toISOString() }, { creada:"inválida" }, { version:"" },
  ]) comprobar(await caducarSuelta({ ...obj, ...valor }, inicio, ahora, nunca, nunca) === "omitida");
  comprobar(await caducarSuelta(obj,inicio,ahora-2,nunca,nunca) === "omitida");
  comprobar(await caducarSuelta(obj,t+1,ahora,nunca,nunca) === "omitida");
  for (const version of [null, {...info,id:"otro"}, {...info,version:"otra"},
    {...info,createdAt:"inválida"}, {...info,updatedAt:new Date(ahora).toISOString()}]) {
    comprobar(await caducarSuelta(obj,inicio,ahora,async()=>version,nunca) === "pendiente");
  }
  comprobar(await caducarSuelta(obj,inicio,ahora,async()=>info,no) === "pendiente");
  comprobar(await caducarSuelta(obj,inicio,ahora,async()=>info,async(path)=>path===ruta) === "retirada");
});
