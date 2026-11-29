import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { realpathSync } from "fs";
import { pluginIdiomas } from "./scripts/i18n/vitePluginIdiomas";

// Copias de trabajo (git worktree) con node_modules enlazado a otra carpeta: vite
// solo deja leer archivos de la raíz y, al seguir el enlace, rechazaba el worklet
// de ruido y otros («Denied ID»). La carpeta videocall fallaba solo en local y
// eso escondía fallas de verdad (28/11/2026). Se permite la carpeta real.
const modulosReales = (() => { try { return realpathSync(path.resolve(__dirname, "node_modules")); } catch { return null; } })();

export default defineConfig({
  server: { fs: { allow: [__dirname, ...(modulosReales ? [modulosReales] : [])] } },
  plugins: [react(), pluginIdiomas()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./frontend/src/test/setup.ts"],
    include: ["frontend/src/**/*.{test,spec}.{ts,tsx}"],
  },
  // Con node_modules enlazado (worktrees que comparten node_modules) vite
  // negaba los `?url` del worklet de ruido («Denied ID») y fallaban las
  // pruebas de llamadas solo en local. Se permite la carpeta real.
  server: {
    fs: { allow: [path.resolve(__dirname), realpathSync(path.resolve(__dirname, "node_modules"))] },
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./frontend/src") },
  },
});
