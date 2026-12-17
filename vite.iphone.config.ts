import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "node:path";
import fs from "node:fs";
// @ts-expect-error — módulo .mjs sin tipos, compartido con el traductor.
import { cargarDiccionario, leerTraducciones, catalogoDe } from "./scripts/i18n/cargarDiccionario.mjs";

// EL PAQUETE DE LA APP DE IPHONE (16/12/2026). Sale de frontend/src/appIphone/ y queda en
// movil/www: viaja dentro de la app. Se arma con `node scripts/iphone/construir.mjs`.
const RAIZ = __dirname;
const SALIDA = path.join(RAIZ, "movil/www");
const FUENTE = path.join(RAIZ, "frontend/src");

/** Los archivos públicos que la app usa; los de la web (portada, tarjetas…) no van. */
const PUBLICOS = ["sounds", "backgrounds", "worklets", "icon-192.png", "apple-touch-icon.png", "favicon.ico"];

/** Módulos compartidos que en la web arrastran áreas que no van en el iPhone. */
const REEMPLAZOS: Record<string, string> = JSON.parse(fs.readFileSync(path.join(RAIZ, "scripts/iphone/reemplazos.json"), "utf8"));

function pluginReemplazos(): Plugin {
  const mapa = new Map(Object.entries(REEMPLAZOS).map(([de, a]) => [path.join(FUENTE, de), path.join(FUENTE, a)]));
  return {
    name: "iphone-reemplazos",
    enforce: "pre",
    async resolveId(id, quien, opciones) {
      const r = await this.resolve(id, quien, { ...opciones, skipSelf: true });
      const otro = r && mapa.get(r.id.split("?")[0]);
      return otro && quien !== otro ? otro : null;
    },
  };
}

function pluginPagina(): Plugin {
  return {
    name: "iphone-pagina",
    transformIndexHtml: {
      order: "pre",
      handler: (html) => html
        .replace("/src/main.tsx", "/src/appIphone/main.tsx")
        .replace(/<title>[\s\S]*?<\/title>/, "<title>Maven</title>")
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/\s*<meta (?:name|property)="(?:og:|twitter:|description)[^>]*>/g, ""),
    },
    writeBundle() {
      for (const p of PUBLICOS) fs.cpSync(path.join(RAIZ, "frontend/public", p), path.join(SALIDA, p), { recursive: true });
    },
  };
}

/** Las frases: solo las que nombra el código que sí viaja. */
function pluginFrases(): Plugin {
  const PRE = "virtual:maven-i18n/";
  return {
    name: "iphone-frases",
    resolveId: (id) => (id.startsWith(PRE) ? `\0${id}` : null),
    load: (id) => (id.startsWith(`\0${PRE}`) ? `export default JSON.parse("__FRASES_${id.slice(PRE.length + 1)}__");` : null),
    async generateBundle(_o, bundle) {
      const trozos = Object.values(bundle).flatMap((c) => (c.type === "chunk" ? [c] : []));
      const codigo = trozos.map((c) => c.code).join("\n");
      const dic = await cargarDiccionario();
      const literales = new Set([...codigo.matchAll(/["'`]([A-Za-z][\w-]*(?:\.[\w-]+)+)["'`]/g)].map((m) => m[1]));
      const prefijos = [...new Set([...codigo.matchAll(/[`"']([A-Za-z][\w-]*\.[\w.-]*)(?:\$\{|["'`]\s*\+)/g)].map((m) => m[1]))];
      const claves = Object.keys(dic).filter((k) => literales.has(k) || prefijos.some((p) => k.startsWith(p)));
      fs.writeFileSync(path.join(RAIZ, "scripts/iphone/.prefijos.json"), JSON.stringify(prefijos));
      // Frases de la web que nombran otras áreas: aquí se dicen sin ellas.
      const propias: Record<string, Record<string, string>> = JSON.parse(fs.readFileSync(path.join(RAIZ, "scripts/iphone/frases.json"), "utf8"));
      for (const c of trozos) {
        c.code = c.code.replace(/["'`]__FRASES_(\w\w)__["'`]/g, (_m, l: string) => {
          const todo = catalogoDe(l, dic, leerTraducciones(l)) as Record<string, string>;
          return JSON.stringify(JSON.stringify(Object.fromEntries(claves.map((k) => [k, propias[k]?.[l] ?? todo[k]]))));
        });
      }
      this.info(`frases: ${claves.length} de ${Object.keys(dic).length}`);
    },
  };
}

/** Qué archivos fuente entraron: lo lee scripts/iphone/verificarPaquete.mjs. */
function pluginInventario(): Plugin {
  return {
    name: "iphone-inventario",
    generateBundle(_o, bundle) {
      const dentro = new Set<string>();
      for (const c of Object.values(bundle)) {
        if (c.type !== "chunk") continue;
        for (const [id, m] of Object.entries(c.modules)) if (m.renderedLength > 0 && id.startsWith(FUENTE)) dentro.add(path.relative(FUENTE, id.split("?")[0]));
      }
      const quien: Record<string, string[]> = {};
      for (const f of dentro) quien[f] = (this.getModuleInfo(path.join(FUENTE, f))?.importers ?? []).concat(this.getModuleInfo(path.join(FUENTE, f))?.dynamicImporters ?? []).map((i) => path.relative(FUENTE, i));
      fs.writeFileSync(path.join(RAIZ, "scripts/iphone/.inventario.json"), JSON.stringify(quien, null, 1));
    },
  };
}

export default defineConfig({
  root: "frontend",
  publicDir: false,
  plugins: [pluginReemplazos(), react(), pluginPagina(), pluginFrases(), pluginInventario()],
  resolve: { alias: { "@": FUENTE } },
  define: { "import.meta.env.VITE_APP_IPHONE": JSON.stringify("1") },
  build: { outDir: SALIDA, emptyOutDir: true, chunkSizeWarningLimit: 3000, rollupOptions: { external: ["virtual:pwa-register"], output: { chunkFileNames: "assets/[hash].js", entryFileNames: "assets/[hash].js", assetFileNames: "assets/[hash][extname]" } } },
});
