import { confirmarCopia, depurar, rutaNas } from "./retencion.ts";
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
