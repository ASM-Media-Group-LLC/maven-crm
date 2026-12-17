import { createRoot } from "react-dom/client";
import App from "./App";
import "../index.css";
import "../lib/altoDeLaApp";
import "../lib/sinZoomAlEnfocar";
import { applyStoredSkin, applyStoredAppearance } from "../hooks/useSkin";
import { instalarFormatoHora } from "../lib/formatoHora";
import { instalarModoLiviano } from "../lib/modoLiviano";
import { cargarIdioma } from "../lib/i18n";
import { idiomaInicial } from "../hooks/useLanguage";

// LA ENTRADA DE LA APP DE IPHONE (16/12/2026). Se compila aparte (vite.iphone.config.ts)
// y viaja DENTRO de la app: no abre app.maven-ai.me. Lo que Apple revisa es lo que la
// gente usa. Aquí no hay service worker, ni dominio canónico, ni recarga por deploy.
applyStoredSkin();
applyStoredAppearance();
instalarModoLiviano();
instalarFormatoHora();

const raiz = createRoot(document.getElementById("root")!);
void cargarIdioma(idiomaInicial()).finally(() => raiz.render(<App />));
