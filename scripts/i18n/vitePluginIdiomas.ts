// PLUGIN DE VITE: un paquete de traducciones por idioma.
//
// `import("virtual:maven-i18n/de")` devuelve { clave: texto } en alemán, ya
// completo (lo que falte va en inglés). Se arma al compilar leyendo el
// diccionario fuente (lib/diccionario.ts) y frontend/src/locales/<idioma>.json.
// Vite parte un archivo por idioma y la app baja solo el de la persona.
import type { Plugin, ViteDevServer } from "vite";
import path from "node:path";
// @ts-expect-error — módulo .mjs sin tipos, compartido con el traductor.
import { cargarDiccionario, leerTraducciones, catalogoDe, CARPETA_MODULOS, CARPETA_LOCALES, RUTA_DICCIONARIO } from "./cargarDiccionario.mjs";

const PREFIJO = "virtual:maven-i18n/";
const RESUELTO = "\0maven-i18n:";
const IDIOMAS = ["en", "es", "de", "fr", "it", "pt"];

/** Script en línea para index.html (03/12/2026, «que nada se trabe»): elige el
 *  idioma con la MISMA regla que idiomaInicial (ruta /xx, lo guardado en
 *  «app-language», el del dispositivo, inglés) y pide su paquete con
 *  modulepreload, para que baje A LA VEZ que el archivo principal en vez de
 *  después (antes la primera pintura esperaba las dos bajadas en fila). */
export function scriptPrecargaIdioma(mapa: Record<string, string>): string {
  const m = JSON.stringify(mapa);
  return `<script>(function(){try{var m=${m};var l=(location.pathname.match(/^\\/(en|es|de|fr|it|pt)(\\/|$)/)||[])[1];if(!m[l]){try{l=localStorage.getItem("app-language")}catch(e){l=null}}if(!m[l]){var n=((navigator.languages&&navigator.languages[0])||navigator.language||"").toLowerCase().split("-")[0];l=m[n]?n:"en"}var k=document.createElement("link");k.rel="modulepreload";k.crossOrigin="";k.href=m[l];document.head.appendChild(k)}catch(e){}})()</script>`;
}

export function pluginIdiomas(): Plugin {
  let cache: Promise<Record<string, { es: string; en: string }>> | null = null;
  const diccionario = () => (cache ??= cargarDiccionario());
  let servidor: ViteDevServer | null = null;

  let base = "/";
  return {
    name: "maven-idiomas",
    configResolved(c) { base = c.base || "/"; },
    configureServer(s) { servidor = s; },
    // Al compilar: el mapa idioma → archivo con hash del paquete, y el script que
    // lo precarga, al principio del <head>. En desarrollo no hace falta.
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        if (!ctx.bundle) return html;
        const mapa: Record<string, string> = {};
        for (const salida of Object.values(ctx.bundle)) {
          if (salida.type !== "chunk" || !salida.facadeModuleId?.startsWith(RESUELTO)) continue;
          mapa[salida.facadeModuleId.slice(RESUELTO.length)] = base + salida.fileName;
        }
        if (!mapa.en) return html;
        // Después del <meta charset> (tiene que quedar en los primeros 1024 bytes).
        const conCharset = html.replace(/<meta charset[^>]*>/i, (m) => `${m}\n    ${scriptPrecargaIdioma(mapa)}`);
        return conCharset !== html ? conCharset : html.replace(/<head>/i, (h) => `${h}\n    ${scriptPrecargaIdioma(mapa)}`);
      },
    },
    resolveId(id) {
      if (id.startsWith(PREFIJO)) {
        const lang = id.slice(PREFIJO.length);
        if (IDIOMAS.includes(lang)) return RESUELTO + lang;
      }
      return null;
    },
    async load(id) {
      if (!id.startsWith(RESUELTO)) return null;
      const lang = id.slice(RESUELTO.length);
      const catalogo = catalogoDe(lang, await diccionario(), leerTraducciones(lang));
      return `export default ${JSON.stringify(catalogo)};`;
    },
    // En desarrollo: si cambia una frase o una traducción, se rearman los
    // paquetes y se recarga la página.
    handleHotUpdate({ file }) {
      const tocaIdiomas =
        file === RUTA_DICCIONARIO ||
        file.startsWith(CARPETA_MODULOS + path.sep) ||
        file.startsWith(CARPETA_LOCALES + path.sep);
      if (!tocaIdiomas || !servidor) return;
      cache = null;
      for (const lang of IDIOMAS) {
        const m = servidor.moduleGraph.getModuleById(RESUELTO + lang);
        if (m) servidor.moduleGraph.invalidateModule(m);
      }
      servidor.ws.send({ type: "full-reload" });
      return [];
    },
  };
}
