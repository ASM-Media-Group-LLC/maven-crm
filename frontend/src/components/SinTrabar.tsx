import { Component, type ErrorInfo, type ReactNode } from "react";
import { hayLlamadaActiva } from "@/lib/llamadaActiva";
import { traducir } from "@/lib/i18n";

// QUE UNA COSA NO TRABE A OTRA (Alvaro, 02/12/2026). Antes, si una sola pantalla o un
// aviso flotante fallaba, React desmontaba TODA la app: pantalla negra, sin menú, y la
// persona tenía que cerrar y abrir. Ahora cada pantalla y cada pieza flotante va dentro
// de un SinTrabar: si falla, falla sola y lo demás sigue funcionando.
//
//  · modo "pantalla" → un aviso plano «Esta pantalla tuvo un problema» con «Reintentar».
//  · modo "silencio" → no dibuja nada (piezas flotantes: avisos, burbujas, carteles).
//  · `llave` (la ruta): al cambiar de página se vuelve a intentar sola.
//
// Si el fallo es porque la app se actualizó y el pedazo viejo ya no existe (pasa justo
// después de subir a producción), recarga la página UNA vez para traer la versión nueva.

const MARCA_RECARGA = "maven-recarga-por-version";

export function esFalloDeVersion(error: unknown): boolean {
  const m = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk .* failed/i.test(m);
}

/** Recarga una sola vez por versión (si vuelve a fallar no entra en un bucle). */
export function recargarPorVersion(): boolean {
  // Nunca cortar una llamada en curso por recargar (igual que main.tsx con vite:preloadError).
  if (hayLlamadaActiva()) return false;
  try {
    const ya = sessionStorage.getItem(MARCA_RECARGA);
    if (ya && Date.now() - Number(ya) < 60_000) return false;
    sessionStorage.setItem(MARCA_RECARGA, String(Date.now()));
  } catch {
    /* sin sessionStorage: igual recarga */
  }
  window.location.reload();
  return true;
}

type Props = {
  children: ReactNode;
  modo?: "pantalla" | "silencio";
  llave?: string;
  nombre?: string;
};
type Estado = { error: unknown; llave?: string };

export class SinTrabar extends Component<Props, Estado> {
  state: Estado = { error: null, llave: this.props.llave };

  static getDerivedStateFromError(error: unknown): Partial<Estado> {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: Estado): Partial<Estado> | null {
    // Otra página → borrón y cuenta nueva.
    if (props.llave !== state.llave) return { error: null, llave: props.llave };
    return null;
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    if (esFalloDeVersion(error) && recargarPorVersion()) return;
    console.error(`[SinTrabar${this.props.nombre ? ` · ${this.props.nombre}` : ""}]`, error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    if (this.props.modo === "silencio") return null;
    return (
      <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center">
        <p className="text-base font-semibold text-foreground">{traducir("common.sinTrabar.titulo")}</p>
        <p className="max-w-sm text-sm text-muted-foreground">
          {traducir("common.sinTrabar.detalle")}
        </p>
        <button
          type="button"
          onClick={() => this.setState({ error: null })}
          className="mt-1 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground active:opacity-80"
        >
          {traducir("common.sinTrabar.reintentar")}
        </button>
      </div>
    );
  }
}
