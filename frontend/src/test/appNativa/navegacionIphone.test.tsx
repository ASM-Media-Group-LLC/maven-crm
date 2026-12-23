import { act, fireEvent, render, screen } from "@testing-library/react";
import { BrowserRouter, Link, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { AppNativa } from "@/components/AppNativa";
import { ConSesion } from "@/appIphone/ConSesion";
import { marcarConexionEnCurso, marcarLlamadaActiva, olvidarLlamadasActivas, quitarLlamadaActiva, salaConectadaAqui } from "@/lib/llamadaActiva";
import { traducir } from "@/lib/i18n";

vi.mock("sonner", () => ({ toast: { info: vi.fn() } }));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: null, loading: false }),
}));

vi.mock("@/hooks/useLanguage", () => ({
  useLanguage: () => ({ t: (clave: string) => clave }),
}));

function montar(enlace: Promise<{ url: string }>, ruta = "/login") {
  window.history.replaceState({}, "", ruta);
  const eventos = new Map<string, (dato: unknown) => void>();
  const nativePromise = vi.fn(() => enlace);
  const addListener = vi.fn((_plugin: string, evento: string, recibir: (dato: unknown) => void) => {
    eventos.set(evento, recibir);
    return { remove: () => eventos.delete(evento) };
  });
  vi.stubGlobal("Capacitor", { nativePromise, addListener, isNativePlatform: () => true });
  const vista = render(
    <BrowserRouter>
      <AppNativa />
      <Link to="/call/meet_equipo" replace>Entrar en la sala</Link>
      <Link to="/messenger">Volver al chat</Link>
    </BrowserRouter>,
  );
  return { eventos, nativePromise, addListener, desmontar: vista.unmount };
}

afterEach(() => {
  olvidarLlamadasActivas();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

describe("enlaces de iPhone durante una llamada", () => {
  it.each(["/call/call-1?directo=1", "/entrar/F4KP43", "/unirse/abc-defg-hjk"])(
    "un aviso de chat al volver a Maven conserva la llamada en %s hasta colgar",
    async (ruta) => {
      const { eventos } = montar(Promise.resolve({ url: "" }), ruta);
      marcarLlamadaActiva("call-1");
      const aviso = () => eventos.get("pushNotificationActionPerformed")?.({
        notification: { data: { url: "/messenger?c=123" } },
      });
      expect(toast.info).not.toHaveBeenCalled();
      const historial = window.history.length;
      act(() => { aviso(); });
      await act(async () => { window.dispatchEvent(new Event("pageshow")); });
      expect(window.location.pathname + window.location.search).toBe(ruta);
      expect(window.history.length).toBe(historial);
      expect(salaConectadaAqui("call-1")).toBe(true);
      expect(toast.info).toHaveBeenCalledWith(traducir("iphone.enlaceEnLlamada"), expect.any(Object));
      quitarLlamadaActiva("call-1");
      expect(window.location.pathname + window.location.search).toBe(ruta);
      act(() => { aviso(); });
      expect(window.location.pathname + window.location.search).toBe("/messenger?c=123");
    },
  );

  it("no pasa a otra llamada al conectar, pero deja seguir un enlace en la antesala", () => {
    const { eventos } = montar(Promise.resolve({ url: "" }), "/entrar/F4KP43");
    const abrir = () => eventos.get("appUrlOpen")?.({ url: "maven://unirse/abc-defg-hjk" });
    const soltar = marcarConexionEnCurso("meet_equipo");
    act(() => { abrir(); });
    expect(window.location.pathname).toBe("/entrar/F4KP43");
    soltar();
    act(() => { abrir(); });
    expect(window.location.pathname).toBe("/unirse/abc-defg-hjk");
    expect(toast.info).toHaveBeenCalledTimes(1);
  });

  it("desde Cowork permite ir al chat sin abrir otra llamada directa", () => {
    const { eventos } = montar(Promise.resolve({ url: "" }), "/cowork");
    marcarLlamadaActiva("cowork_equipo");
    act(() => eventos.get("appUrlOpen")?.({ url: "maven://messenger" }));
    expect(window.location.pathname).toBe("/messenger");
    expect(toast.info).not.toHaveBeenCalled();
    act(() => eventos.get("appUrlOpen")?.({ url: "https://app.maven-ai.me/call/call-2?directo=1" }));
    expect(window.location.pathname).toBe("/messenger");
    expect(toast.info).toHaveBeenCalledTimes(1);
  });

  it.each(["/call/meet_equipo?name=Equipo", "/messenger?c=123&m=456"])(
    "si hay que iniciar sesión conserva el destino %s para volver después",
    (ruta) => {
      function Entrada() {
        const desde = useLocation().state?.from;
        return <span>{desde?.pathname}{desde?.search}</span>;
      }
      window.history.replaceState({}, "", ruta);
      render(
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Entrada />} />
            <Route path="*" element={<ConSesion>Contenido privado</ConSesion>} />
          </Routes>
        </BrowserRouter>,
      );
      expect(window.location.pathname).toBe("/login");
      expect(screen.getByText(ruta)).toBeInTheDocument();
    },
  );

  it("abre el enlace inicial una vez y deja entrar en la sala y volver al chat", async () => {
    const { nativePromise, addListener, eventos, desmontar } = montar(
      Promise.resolve({ url: "https://app.maven-ai.me/entrar/F4KP43" }),
    );
    await act(async () => {});
    expect(window.location.pathname).toBe("/entrar/F4KP43");
    await act(async () => { fireEvent.click(screen.getByText("Entrar en la sala")); });
    expect(window.location.pathname).toBe("/call/meet_equipo");
    await act(async () => { fireEvent.click(screen.getByText("Volver al chat")); });
    expect(window.location.pathname).toBe("/messenger");
    expect(nativePromise).toHaveBeenCalledTimes(1);
    expect(addListener).toHaveBeenCalledTimes(2);
    act(() => eventos.get("appUrlOpen")?.({ url: "maven://unirse/abc-defg-hjk" }));
    expect(window.location.pathname).toBe("/unirse/abc-defg-hjk");
    desmontar();
    expect(eventos.size).toBe(0);
  });

  it("una respuesta atrasada del arranque no desplaza el aviso que se acaba de tocar", async () => {
    let responder!: (respuesta: { url: string }) => void;
    const { eventos } = montar(new Promise((resolver) => { responder = resolver; }));
    act(() => eventos.get("pushNotificationActionPerformed")?.({
      notification: { data: { url: "/messenger?c=123" } },
    }));
    await act(async () => responder({ url: "https://app.maven-ai.me/unirse/abc-defg-hjk" }));
    expect(window.location.pathname + window.location.search).toBe("/messenger?c=123");
  });

  it("al cargar la llamada en la misma ventana no reutiliza un enlace anterior de iOS", async () => {
    montar(Promise.resolve({ url: "https://app.maven-ai.me/meet" }), "/call/call-1?directo=1");
    await act(async () => {});
    expect(window.location.pathname + window.location.search).toBe("/call/call-1?directo=1");
  });
});
