import { useEffect, useRef, useState } from "react";
import {
  Calendar, Check, CircleDollarSign, Eye, FileText, Mail, MessageSquare, MonitorUp, Video, VideoOff, type LucideIcon,
} from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { MarcaMaven } from "@/components/MarcaM";
import type { TranslationKey } from "@/lib/i18n";
import "./plataforma.css";
import {
  Ventana, PantallaArgos, PantallaCorreo, PantallaCowork, PantallaMensajes, PantallaNomina, PantallaReunion, type PantallaProps,
} from "./pantallasApp";

// «TODO MAVEN, EN PANTALLA» (Alvaro, 28/11/2026): «si no haces que se mire cómo
// se ve en la pantalla real la aplicación, no va a valer la pena… es una
// plataforma para empresas que de verdad quieren control, que quieren
// ahorrarse la plata». Seis pestañas —Cowork, Argos, Mensajería, Reuniones,
// Correo y documentos, Nómina— y en cada una la pantalla de Maven recreada en
// grande y en movimiento, con gente y nombres de ejemplo (videos de stock con
// licencia libre, ver /portada/personas/fuentes.json). Ni un dato real.
//
// Lo que se lee DENTRO de las pantallas (nombres de salas, mensajes de chat…)
// va en español o inglés según el idioma; los otros cuatro idiomas ven el
// inglés, igual que una captura. Los títulos y textos de venta sí pasan por el
// diccionario (portada.pl.*) y el traductor los llena.

type K = TranslationKey;
type Txt = { es: string; en: string };

/* ── Utilidades ─────────────────────────────────────────────────────────── */

/** Un reloj que solo late cuando la sección está a la vista. */
function useTic(activo: boolean, ms = 1000) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!activo) return;
    const id = window.setInterval(() => setN((x) => x + 1), ms);
    return () => window.clearInterval(id);
  }, [activo, ms]);
  return n;
}

function useVisible<T extends Element>() {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") { setVisible(true); return; }
    const ojo = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.15 });
    ojo.observe(el);
    return () => ojo.disconnect();
  }, []);
  return { ref, visible };
}

/* ── La sección ─────────────────────────────────────────────────────────── */

type Modulo = {
  id: string;
  Icono: LucideIcon;
  nombre: K;
  titulo: K;
  texto: K;
  puntos: K[];
  ruta: string;
  Pantalla: (p: PantallaProps) => JSX.Element;
  menu: "cowork" | "argos" | "messenger" | "meet" | "mail" | "nomina";
  sinMenu?: boolean;
};

const MODULOS: Modulo[] = [
  { id: "cowork", Icono: Video, nombre: "portada.pl.cowork", titulo: "portada.pl.coworkTitulo", texto: "portada.pl.coworkTexto",
    puntos: ["portada.pl.cowork1", "portada.pl.cowork2", "portada.pl.cowork3"], ruta: "cowork", menu: "cowork", Pantalla: PantallaCowork },
  { id: "argos", Icono: Eye, nombre: "portada.pl.argos", titulo: "portada.pl.argosTitulo", texto: "portada.pl.argosTexto",
    puntos: ["portada.pl.argos1", "portada.pl.argos2", "portada.pl.argos3"], ruta: "hr/monitor-ia", menu: "argos", Pantalla: PantallaArgos },
  { id: "mensajes", Icono: MessageSquare, nombre: "portada.pl.mensajes", titulo: "portada.pl.mensajesTitulo", texto: "portada.pl.mensajesTexto",
    puntos: ["portada.pl.mensajes1", "portada.pl.mensajes2", "portada.pl.mensajes3"], ruta: "messenger", menu: "messenger", Pantalla: PantallaMensajes },
  { id: "reuniones", Icono: MonitorUp, nombre: "portada.pl.reuniones", titulo: "portada.pl.reunionesTitulo", texto: "portada.pl.reunionesTexto",
    puntos: ["portada.pl.reuniones1", "portada.pl.reuniones2", "portada.pl.reuniones3"], ruta: "meet/r/7KQ2", menu: "meet", sinMenu: true, Pantalla: PantallaReunion },
  { id: "correo", Icono: Mail, nombre: "portada.pl.correo", titulo: "portada.pl.correoTitulo", texto: "portada.pl.correoTexto",
    puntos: ["portada.pl.correo1", "portada.pl.correo2", "portada.pl.correo3"], ruta: "correo", menu: "mail", Pantalla: PantallaCorreo },
  { id: "nomina", Icono: CircleDollarSign, nombre: "portada.pl.nomina", titulo: "portada.pl.nominaTitulo", texto: "portada.pl.nominaTexto",
    puntos: ["portada.pl.nomina1", "portada.pl.nomina2", "portada.pl.nomina3"], ruta: "finanzas/nomina", menu: "nomina", Pantalla: PantallaNomina },
];

const CADA = 12; // segundos por pestaña mientras nadie toca

export default function Plataforma() {
  const { t, language } = useLanguage();
  const es = language === "es";
  const { ref, visible } = useVisible<HTMLDivElement>();
  const [actual, setActual] = useState(0);
  const [tocado, setTocado] = useState(false);
  const tic = useTic(visible);
  const [desde, setDesde] = useState(0);

  // Pasa sola de pestaña hasta que la persona elige una.
  useEffect(() => {
    if (tocado || !visible) return;
    if (tic - desde >= CADA) { setActual((a) => (a + 1) % MODULOS.length); setDesde(tic); }
  }, [tic, desde, tocado, visible]);

  const m = MODULOS[actual];
  const progreso = tocado ? 100 : Math.min(100, ((tic - desde) / CADA) * 100);
  const elegir = (i: number) => { setActual(i); setTocado(true); setDesde(tic); };

  return (
    <section className="pr-sec pl-sec" id="funciones">
      <div className="pr-caja" ref={ref}>
        <div className="pr-cabeza pr-aparece">
          <p className="pr-ceja">{t("portada.pl.ceja")}</p>
          <h2>{t("portada.pl.titulo")} <em>{t("portada.pl.tituloAcento")}</em></h2>
          <p>{t("portada.pl.bajada")}</p>
        </div>

        <div className="pl-pestanas pr-aparece" role="tablist" aria-label={t("portada.pl.ceja")}>
          {MODULOS.map((x, i) => (
            <button key={x.id} type="button" role="tab" aria-selected={i === actual}
              className={`pl-pestana${i === actual ? " activa" : ""}`} onClick={() => elegir(i)}>
              <x.Icono aria-hidden="true" />
              <span>{t(x.nombre)}</span>
              {i === actual ? <i className="pl-progreso" style={{ width: `${progreso}%` }} /> : null}
            </button>
          ))}
        </div>

        <div className="pr-aparece">
        <div className="pl-modulo" key={m.id}>
          <div className="pl-texto">
            <p className="pl-num"><m.Icono aria-hidden="true" />{t(m.nombre)}<span>{String(actual + 1).padStart(2, "0")} / {String(MODULOS.length).padStart(2, "0")}</span></p>
            <h3>{t(m.titulo)}</h3>
            <p>{t(m.texto)}</p>
            <ul>
              {m.puntos.map((p) => <li key={p}><Check aria-hidden="true" />{t(p)}</li>)}
            </ul>
          </div>
          <div className="pl-escenario">
            <Ventana es={es} sinMenu={m.sinMenu}
              ruta={m.id === "correo" && Math.floor(tic / 6) % 2 === 1 ? "oficina" : m.ruta}
              menu={m.id === "correo" && Math.floor(tic / 6) % 2 === 1 ? "documentos" : m.menu}>
              <m.Pantalla tic={tic} es={es} />
            </Ventana>
          </div>
        </div>
        </div>

        <div className="pl-ahorro pr-aparece">
          <div className="pl-ahorro-txt">
            <p className="pr-ceja">{t("portada.pl.ahorroCeja")}</p>
            <h3>{t("portada.pl.ahorroTitulo")}</h3>
            <p>{t("portada.pl.ahorroTexto")}</p>
          </div>
          <div className="pl-ahorro-visual">
            <ul className="pl-sueltas">
              {([
                [Video, "portada.pl.r.videollamadas"], [MessageSquare, "portada.pl.r.chat"], [Mail, "portada.pl.r.correo"],
                [FileText, "portada.pl.r.documentos"], [Calendar, "portada.pl.r.horas"], [Eye, "portada.pl.r.monitoreo"],
                [CircleDollarSign, "portada.pl.r.nomina"], [VideoOff, "portada.pl.r.oficina"],
              ] as [LucideIcon, K][]).map(([I, k]) => <li key={k}><I aria-hidden="true" /><span>{t(k)}</span></li>)}
            </ul>
            <div className="pl-flecha" aria-hidden="true" />
            <a className="pl-maven" href="#precios">
              <MarcaMaven className="pr-marca pl-maven-logo" />
              <span>{t("portada.pl.ahorroUno")}</span>
              <em>{t("portada.pl.ahorroDesde")}</em>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
