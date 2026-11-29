import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle, ArrowRight, Bell, Calendar, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, CircleDollarSign, Clock, Download, Eye, FileText, Filter, Globe, Hand, Headphones, Inbox, Info, LayoutDashboard, LayoutGrid, List, Lock, Mail, Megaphone, MessageCircle, MessageSquare, Mic, MicOff, Monitor, MoreHorizontal, MoreVertical, PanelLeft, PhoneOff, Plus, RefreshCw, Search, Send, Settings, Smile, Sun, Trash2, Users, Video, VideoOff, Volume2, type LucideIcon,
} from "lucide-react";
import { MarcaMaven } from "@/components/MarcaM";
import "./pantallasApp.css";

// LAS PANTALLAS DE MAVEN, COPIADAS DE LA APP (Alvaro, 28/11/2026: «te tiene
// que quedar igualito de como realmente se ve adentro»). Cada pantalla calca la
// de la app con el skin Negro: el menú lateral con sus nombres, el panel de
// vidrio y los textos que usa la app (diccionario hr.turno.*, meet.*, mail.*,
// oficina.*, finanzas.payroll.*…), con gente y datos de ejemplo. Referencias:
// /hr/monitor-ia (pestaña Turno), /cowork (tablero del anfitrión), /messenger,
// la llamada de Meet, /correo, /oficina y /finanzas/nomina.
//
// Se dibuja a 1200×760 y se escala entera para caber en la portada.

export type Txt = { es: string; en: string };
export type PantallaProps = { tic: number; es: boolean };

const ANCHO = 1200;
const ALTO = 760;
const VIDEO = (n: number) => `/portada/personas/persona-${n}.mp4`;
const POSTER = (n: number) => `/portada/personas/persona-${n}.jpg`;
const CARA = (n: number) => `/portada/caras/cara-0${n}.jpg`;

const dosDig = (n: number) => String(n).padStart(2, "0");

/* ── Piezas ─────────────────────────────────────────────────────────────── */

function Cara({ n, ini, tono, chico }: { n?: number; ini?: string; tono?: string; chico?: boolean }) {
  return n
    ? <img className={`ap-cara${chico ? " chico" : ""}`} src={CARA(n)} alt="" loading="lazy" />
    : <span className={`ap-cara ap-cara-ini${chico ? " chico" : ""}`} style={{ background: tono }}>{ini}</span>;
}

function Camara({ n, nombre, habla, clase = "" }: { n: number; nombre?: string; habla?: boolean; clase?: string }) {
  return (
    <div className={`ap-cam${habla ? " habla" : ""} ${clase}`}>
      <video src={VIDEO(n)} poster={POSTER(n)} autoPlay muted loop playsInline preload="metadata" aria-hidden="true" />
      {nombre ? <span className="ap-cam-nombre">{nombre}</span> : null}
    </div>
  );
}

type Menu = "dashboard" | "argos" | "cowork" | "messenger" | "mail" | "meet" | "documentos" | "nomina";

/** El menú lateral de la app, igual que en el skin Negro. */
function MenuLateral({ activo, es }: { activo: Menu; es: boolean }) {
  const L = (x: Txt) => (es ? x.es : x.en);
  const item = (id: Menu, I: LucideIcon, nombre: string, badge?: { n: string; tipo: "rojo" | "verde" | "gris" }) => (
    <div className={`ap-nav${activo === id ? " activo" : ""}`}>
      <I aria-hidden="true" /><span>{nombre}</span>
      {badge ? <em className={badge.tipo}>{badge.n}</em> : null}
    </div>
  );
  const oficinaAbierta = activo === "documentos" || activo === "nomina";
  return (
    <aside className="ap-lateral" aria-hidden="true">
      <div className="ap-lateral-top">
        <MarcaMaven className="ap-logo" />
        <span className="ap-lateral-iconos"><Search /><PanelLeft /></span>
      </div>
      {item("dashboard", LayoutDashboard, "Dashboard")}
      {item("argos", Eye, "Argos")}
      {item("cowork", Users, "Cowork", { n: "4", tipo: "rojo" })}
      {item("messenger", MessageCircle, "Messenger", { n: "11", tipo: "verde" })}
      {item("mail", Mail, L({ es: "Correo", en: "Mail" }), { n: "24", tipo: "gris" })}
      {item("meet", Video, "Meet")}
      <div className="ap-sep" />
      <div className={`ap-nav grupo${oficinaAbierta ? " abierto" : ""}`}><FileText /><span>{L({ es: "Oficina", en: "Office" })}</span><ChevronDown className="flecha" /></div>
      {oficinaAbierta ? (
        <div className="ap-sub">
          {item("documentos", FileText, L({ es: "Documentos", en: "Documents" }))}
          {item("nomina", CircleDollarSign, L({ es: "Nómina", en: "Payroll" }))}
        </div>
      ) : null}
      <div className="ap-nav grupo"><MoreHorizontal /><span>{L({ es: "Más", en: "More" })}</span><ChevronDown className="flecha" /></div>
      <div className="ap-lateral-pie">
        <div className="ap-redondos"><span><Globe /></span><span><MessageSquare /><em>9+</em></span><span><Bell /><em>9+</em></span></div>
        <div className="ap-yo"><span className="ap-cara ap-cara-ini" style={{ background: "#3d6b52" }}>TÚ<i /></span><b>{L({ es: "Tu empresa", en: "Your company" })}</b><Sun /><Settings /></div>
      </div>
    </aside>
  );
}

/** La ventana: barra del navegador + la app (menú + panel), escalada para caber. */
export function Ventana({ ruta, menu, es, sinMenu, children }: { ruta: string; menu: Menu; es: boolean; sinMenu?: boolean; children: ReactNode }) {
  const caja = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0.9);
  useLayoutEffect(() => {
    const el = caja.current;
    if (!el) return;
    const medir = () => setK(Math.min(1, el.clientWidth / ANCHO));
    medir();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="ap-caja" ref={caja} style={{ height: (ALTO + 34) * k }}>
      <div className="ap-ventana" style={{ transform: `scale(${k})` }}>
        <div className="ap-barra">
          <span className="ap-semaforo"><i /><i /><i /></span>
          <span className="ap-url"><Lock />app.maven-ai.me/{ruta}</span>
        </div>
        <div className="ap-app">
          {sinMenu ? null : <MenuLateral activo={menu} es={es} />}
          <main className="ap-panel">{children}</main>
          <span className="ap-burbuja-chat" aria-hidden="true"><MessageCircle /><em>11</em></span>
        </div>
      </div>
    </div>
  );
}

function Boton({ children, claro, verde }: { children: ReactNode; claro?: boolean; verde?: boolean }) {
  return <span className={`ap-btn${claro ? " claro" : ""}${verde ? " verde" : ""}`}>{children}</span>;
}

function Cabeza({ Icono, titulo, sub, children }: { Icono: LucideIcon; titulo: string; sub: string; children?: ReactNode }) {
  return (
    <div className="ap-cabeza">
      <span className="ap-cabeza-icono"><Icono /></span>
      <div className="ap-cabeza-txt"><h4>{titulo}</h4><p>{sub}</p></div>
      <div className="ap-cabeza-botones">{children}</div>
    </div>
  );
}

/* ── 1 · Cowork: el tablero del anfitrión dentro de una sesión ────────────── */

export function PantallaCowork({ tic, es }: PantallaProps) {
  const L = (x: Txt) => (es ? x.es : x.en);
  const habla = Math.floor(tic / 3) % 3;
  const pausa = 192 + tic;
  const reloj = new Date(2026, 10, 28, 10, 24, 18 + tic);
  return (
    <div className="ap-cw">
      <aside className="ap-cw-izq">
        <p className="ap-mini">{L({ es: "Tablero del supervisor", en: "Supervisor dashboard" })}</p>
        <h5>{L({ es: "Tu empresa", en: "Your company" })}</h5>
        <div className="ap-cw-tarjeta">
          <Headphones className="azul" /><div><b>Supervisor Hub</b><span className="azul">{L({ es: "Conectado · minimizado", en: "Connected · minimized" })}</span></div>
        </div>
        <div className="ap-cw-tarjeta">
          <Hand /><div><b>{L({ es: "Solicitudes", en: "Requests" })}</b><span>{L({ es: "Sin solicitudes pendientes", en: "No pending requests" })}</span></div><em>0</em>
        </div>
        <div className="ap-cw-tarjeta col">
          <div className="fila"><Monitor /><b>{L({ es: "Pantallas compartidas", en: "Shared screens" })}</b></div>
          {[{ c: 1, n: "Camilo" }, { c: 2, n: "Valentina" }, { c: 5, n: "Sofía" }].map((p) => (
            <div className="ap-cw-persona" key={p.n}><Cara n={p.c} chico /><span>{p.n}</span><Monitor className="azul" /></div>
          ))}
        </div>
        <div className="ap-cw-tarjeta col">
          <div className="fila"><Clock /><b>{L({ es: "En pausa", en: "On break" })}</b><em>1</em></div>
          <div className="ap-cw-persona"><Cara n={7} chico /><span>Andrés</span><small>{dosDig(Math.floor(pausa / 60))}:{dosDig(pausa % 60)}</small></div>
        </div>
      </aside>
      <div className="ap-cw-der">
        <div className="ap-terminal">
          <i className="r" /><i className="a" /><i className="v" />
          <b>cowork</b><span className="verde">{L({ es: "en vivo", en: "live" })}</span>
          <span>{L({ es: "6 personas · 4 salas", en: "6 people · 4 rooms" })}</span>
          <span className="hora">{dosDig(reloj.getHours())}:{dosDig(reloj.getMinutes())}:{dosDig(reloj.getSeconds())}</span>
        </div>
        <h5>{L({ es: "Salas", en: "Rooms" })}</h5>
        <p className="ap-gris">{L({ es: "Elige la sala a la que quieres entrar", en: "Pick the room you want to join" })}</p>
        <div className="ap-cw-acciones">
          <Boton><Volume2 />{L({ es: "Escuchar", en: "Listen" })}</Boton>
          <Boton><Mic />{L({ es: "Hablar", en: "Talk" })}</Boton>
          <Boton><Video />{L({ es: "Cámara", en: "Camera" })}</Boton>
          <Boton><Monitor />{L({ es: "Pantalla", en: "Screen" })}</Boton>
        </div>
        <div className="ap-salas">
          {[
            { sala: L({ es: "Ventas", en: "Sales" }), gente: [{ n: 1, nom: "Camilo" }, { n: 2, nom: "Valentina" }] },
            { sala: L({ es: "Soporte", en: "Support" }), gente: [{ n: 3, nom: "Diego" }, { n: 7, nom: "Alex" }] },
            { sala: L({ es: "Diseño", en: "Design" }), gente: [{ n: 4, nom: "Sofía" }] },
            { sala: L({ es: "Operaciones", en: "Operations" }), gente: [{ n: 5, nom: "Mariana" }] },
          ].map((s, i) => (
            <div className="ap-sala" key={s.sala}>
              <div className="ap-sala-cab"><b>{s.sala}</b><span><Monitor className="verde" /><Megaphone /><MoreHorizontal /></span></div>
              <div className={`ap-sala-camaras n${s.gente.length}`}>
                {s.gente.map((p, j) => <Camara key={p.nom} n={p.n} nombre={p.nom} habla={i === habla && j === 0} />)}
              </div>
              <div className="ap-sala-pie">
                <span className="ap-sala-ctrl"><Volume2 /><MicOff /><VideoOff /><Monitor /></span>
                <span className="ap-entrar">{L({ es: "Entrar", en: "Enter" })}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── 2 · Argos: la pestaña Turno de /hr/monitor-ia ──────────────────────── */

type Franja = [number, string][]; // [ancho %, color]
const F = { t: "#3f8a5a", c: "#3b6fd1", b: "#7a4fd0", s: "#b08a2e", i: "#c2453f", a: "#e05252", p: "#3a3c40" };

export function PantallaArgos({ tic, es }: PantallaProps) {
  const L = (x: Txt) => (es ? x.es : x.en);
  const fase = Math.floor(tic / 4) % 3; // 1: a Alex le salta el aviso
  const avance = Math.min(100, 74 + (tic % 40) * 0.6);
  const filas: { c?: number; ini?: string; tono?: string; nom: string; sub: Txt; barra: Franja; avisos: Txt; estado: { t: Txt; tipo: "ok" | "amb" | "rojo" }; revisar?: boolean }[] = [
    { c: 1, nom: "Camilo Rojas", sub: { es: "4:00 p. m. – 12:00 a. m.", en: "4:00 PM – 12:00 AM" }, barra: [[22, F.t], [3, F.c], [30, F.t], [2, F.b], [43, F.t]], avisos: { es: "Sin avisos", en: "No warnings" }, estado: { t: { es: "Va al día", en: "On track" }, tipo: "ok" } },
    { c: 2, nom: "Valentina Cruz", sub: { es: "9 min de más en el baño", en: "9 min over in the restroom" }, barra: [[18, F.t], [1, F.a], [24, F.t], [6, F.b], [20, F.t], [4, F.c], [27, F.t]], avisos: { es: "1 aviso", en: "1 warning" }, estado: { t: { es: "22 min atrasada", en: "22 min behind" }, tipo: "amb" } },
    { c: 4, nom: "Alex Moreno", sub: fase === 1 ? { es: "Dejó de compartir pantalla", en: "Stopped sharing screen" } : { es: "Ignoró 1 aviso de Argos", en: "Ignored 1 Argos warning" }, barra: [[12, F.t], [2, F.a], [10, F.s], [20, F.t], [3, F.a], [14, F.t], [fase === 1 ? 9 : 4, F.s], [fase === 1 ? 30 : 35, F.t]], avisos: { es: "3 avisos", en: "3 warnings" }, estado: { t: { es: "1 h 02 min atrasado", en: "1 h 02 min behind" }, tipo: "rojo" }, revisar: true },
    { c: 7, nom: "Andrés Gómez", sub: { es: "3 min de más en la comida", en: "3 min over on lunch" }, barra: [[30, F.t], [2, F.a], [12, F.c], [56, F.t]], avisos: { es: "1 aviso", en: "1 warning" }, estado: { t: { es: "10 min atrasado", en: "10 min behind" }, tipo: "amb" } },
    { c: 5, nom: "Sofía Herrera", sub: { es: "4:00 p. m. – 12:00 a. m.", en: "4:00 PM – 12:00 AM" }, barra: [[40, F.t], [8, F.c], [52, F.t]], avisos: { es: "Sin avisos", en: "No warnings" }, estado: { t: { es: "Va al día", en: "On track" }, tipo: "ok" } },
    { ini: "MP", tono: "#6b3d52", nom: "Mariana Paz", sub: { es: "4:00 p. m. – 12:00 a. m.", en: "4:00 PM – 12:00 AM" }, barra: [[26, F.t], [1, F.a], [9, F.c], [64, F.t]], avisos: { es: "1 aviso", en: "1 warning" }, estado: { t: { es: "Va al día", en: "On track" }, tipo: "ok" } },
  ];
  const dias = es ? ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"] : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  return (
    <div className="ap-ar">
      <Cabeza Icono={Eye} titulo={L({ es: "Argos — Monitor IA", en: "Argos — AI Monitor" })}
        sub={L({ es: "El guardián que nunca duerme · rendimiento del equipo en vivo", en: "The guardian that never sleeps · team performance live" })}>
        <Boton><CalendarDays />{L({ es: "Horarios", en: "Schedules" })}</Boton>
        <Boton><Download />{L({ es: "Exportar horas", en: "Export hours" })}</Boton>
        <Boton verde><Eye />{L({ es: "Monitor activo", en: "Monitor on" })}</Boton>
      </Cabeza>
      <div className="ap-pestanas">
        {[{ es: "Turno", en: "Shift" }, { es: "Presencia", en: "Presence" }, { es: "En vivo", en: "Live" }, { es: "Estado", en: "Status" }, { es: "Revisión de RR. HH.", en: "HR review" }].map((x, i) => (
          <span key={x.es} className={i === 0 ? "activa" : ""}>{L(x)}</span>
        ))}
      </div>
      <div className="ap-tarjeta ap-turno">
        <div className="ap-turno-cab">
          <span className="ap-cabeza-icono chico"><CalendarDays /></span>
          <div><b>{L({ es: "El turno, persona por persona", en: "The shift, person by person" })}</b><small>{L({ es: "Hoy · sábado, 28 de noviembre", en: "Today · Saturday, November 28" })}</small></div>
          <span className="ap-buscar"><Search />{L({ es: "Buscar", en: "Search" })}</span>
        </div>
        <div className="ap-dias">
          <ChevronLeft />
          {dias.map((d, i) => <span key={d} className={i === 5 ? "hoy" : i === 6 ? "futuro" : ""}>{d}<b>{23 + i}</b></span>)}
          <ChevronRight className="tenue" /><Calendar />
        </div>
        <div className="ap-nums">
          <div><span>{L({ es: "Llegaron", en: "Showed up" })}</span><b>10<small> /14</small></b></div>
          <div><span>{L({ es: "Llegaron tarde", en: "Late" })}</span><b>2</b></div>
          <div><span><i className="rojo" />{L({ es: "No vinieron", en: "No-shows" })}</span><b>4</b></div>
          <div className={fase === 1 ? "alerta" : ""}><span><i className="rojo" />{L({ es: "Ignoraron avisos", en: "Ignored warnings" })}</span><b>{fase === 1 ? 2 : 1}</b></div>
          <div><span>{L({ es: "Horas trabajadas", en: "Hours worked" })}</span><b>62%<small> 69 {L({ es: "de", en: "of" })} 112 h</small></b></div>
        </div>
        <div className="ap-vistas">
          <span className="activa">{L({ es: "Activos ahora", en: "Active now" })} <i className="verde" /> 10</span>
          <span>{L({ es: "Trabajaron", en: "Worked" })} 10</span><span>{L({ es: "Todos", en: "Everyone" })} 14</span>
          <span>{L({ es: "No vinieron", en: "Didn't show" })} 4</span><span>{L({ es: "Mejores", en: "Best" })}</span><span>{L({ es: "Peores", en: "Worst" })}</span>
          <span className="filtrar"><Filter />{L({ es: "Filtrar", en: "Filter" })}</span>
        </div>
        <div className="ap-leyenda">
          {[[F.t, { es: "Trabajando", en: "Working" }], [F.c, { es: "Comida", en: "Lunch" }], [F.b, { es: "Baño", en: "Restroom" }], [F.s, { es: "Sin cámara o pantalla", en: "No camera or screen" }], [F.i, { es: "Sin internet", en: "No internet" }], [F.a, { es: "Aviso de Argos", en: "Argos warning" }]].map(([c, t]) => (
            <span key={(t as Txt).es}><i style={{ background: c as string }} />{L(t as Txt)}</span>
          ))}
        </div>
        <div className="ap-filas">
          {filas.map((f) => (
            <div className={`ap-fila${f.revisar && fase === 1 ? " marcada" : ""}`} key={f.nom}>
              <span className="ap-fila-quien">
                <Cara n={f.c} ini={f.ini} tono={f.tono} />
                <span><b>{f.nom} <em>PM</em>{f.revisar ? <em className="revisar">{L({ es: "1 por revisar", en: "1 to review" })}</em> : null}</b><small>{L(f.sub)}</small></span>
              </span>
              <span className="ap-franja-caja">
                <span className="ap-franja" style={{ width: `${avance}%` }}>{f.barra.map(([w, c], i) => <i key={i} style={{ width: `${w}%`, background: c }} />)}</span>
                <span className="ap-franja-pie"><small>4:00 PM</small><small>{L(f.avisos)}</small><small>12:00 AM</small></span>
              </span>
              <span className={`ap-estado ${f.estado.tipo}`}><i />{L(f.estado.t)}</span>
              <ChevronRight className="tenue" />
            </div>
          ))}
        </div>
      </div>
      <div className={`ap-aviso${fase === 1 ? " ver" : ""}`} aria-hidden="true">
        <AlertTriangle />
        <div><b>{L({ es: "Alex dejó de compartir pantalla", en: "Alex stopped sharing their screen" })}</b>
          <span>{L({ es: "Argos le avisó a él y a su supervisor", en: "Argos alerted them and their supervisor" })}</span></div>
      </div>
    </div>
  );
}

/* ── 3 · Messenger ──────────────────────────────────────────────────────── */

export function PantallaMensajes({ tic, es }: PantallaProps) {
  const L = (x: Txt) => (es ? x.es : x.en);
  const MSJ = [
    { yo: false, t: { es: "¿Ya quedó la propuesta del cliente nuevo?", en: "Is the new client's proposal done?" }, h: "10:41" },
    { yo: true, t: { es: "Sí, ya está en Documentos y la compartí con Ventas.", en: "Yes, I uploaded it to Documents and shared it with Sales." }, h: "10:42" },
    { yo: false, t: { es: "Perfecto 🙌 la reviso en la llamada de las 11.", en: "Perfect 🙌 I'll review it on the 11 o'clock call." }, h: "10:42" },
    { yo: true, t: { es: "Listo, te mando el enlace de la reunión.", en: "Great, I'll send you the meeting link." }, h: "10:43" },
  ];
  const paso = Math.floor(tic / 2) % (MSJ.length + 3);
  const ver = Math.min(paso + 1, MSJ.length);
  const escribe = paso === MSJ.length;
  const chats = [
    { c: 2, n: "Valentina Cruz", m: { es: "Perfecto 🙌 la reviso en la…", en: "Perfect 🙌 I'll review it on…" }, h: "10:42", activo: true },
    { c: 1, n: "Camilo Rojas", m: { es: "¿Así se oye el audio?", en: "Can you hear the audio?" }, h: "10:20" },
    { c: 3, n: "Diego Martínez", m: { es: "Ya te respondo", en: "I'll get back to you" }, h: "nov 21" },
    { ini: "JP", tono: "#3d4f6b", n: "Juan Pachón", m: { es: "¿Estás en la llamada?", en: "Are you on the call?" }, h: "nov 18" },
    { c: 5, n: "Sofía Herrera", m: { es: "📞 Llamada perdida", en: "📞 Missed call" }, h: "nov 18" },
    { c: 7, n: "Andrés Gómez", m: { es: "Buenísimo, gracias", en: "Great, thanks" }, h: "nov 1" },
  ];
  return (
    <div className="ap-ms">
      <aside className="ap-ms-lista">
        <div className="ap-ms-top"><span className="ap-estado-pill"><i className="verde" />{L({ es: "Disponible", en: "Available" })}</span><span className="iconos"><Volume2 /><Plus /></span></div>
        <div className="ap-buscar ancho"><Search />{L({ es: "Buscar chats o personas…", en: "Search chats or people..." })}</div>
        <p className="ap-mini con-flecha"><ChevronDown />{L({ es: "Acceso rápido", en: "Quick access" })}</p>
        <div className="ap-chips">
          <span className="activa">{L({ es: "Todos", en: "All" })}</span><span>{L({ es: "No leídos", en: "Unread" })} <em>11</em></span>
          <span>@ {L({ es: "Menciones", en: "Mentions" })}</span><span>{L({ es: "Fijados", en: "Pinned" })}</span>
        </div>
        <p className="ap-mini con-flecha"><ChevronDown />{L({ es: "Mensajes directos", en: "Direct messages" })}<small>22</small></p>
        {chats.map((c) => (
          <div className={`ap-chat${c.activo ? " activo" : ""}`} key={c.n}>
            <Cara n={c.c} ini={c.ini} tono={c.tono} />
            <span><b>{c.n}</b><small>{L(c.m)}</small></span><time>{c.h}</time>
          </div>
        ))}
      </aside>
      <section className="ap-ms-chat">
        <div className="ap-ms-cab"><Cara n={2} /><span><b>Valentina Cruz</b><small className="verde">{L({ es: "En línea", en: "Online" })}</small></span><span className="iconos"><Video /><Search /><MoreVertical /></span></div>
        <div className="ap-ms-hilo">
          <p className="ap-dia">{L({ es: "Hoy", en: "Today" })}</p>
          {MSJ.slice(0, ver).map((m, i) => (
            <div className={`ap-msj${m.yo ? " yo" : ""}`} key={i}>
              {m.yo ? null : <Cara n={2} chico />}
              <div className="ap-burbuja"><p>{L(m.t)}</p><time>{m.h}{m.yo ? " ✓✓" : ""}</time></div>
            </div>
          ))}
          {escribe ? <div className="ap-msj"><Cara n={2} chico /><div className="ap-burbuja escribe"><i /><i /><i /></div></div> : null}
        </div>
        <div className="ap-ms-escribir"><Plus /><span>{L({ es: "Escribe un mensaje...", en: "Type a message..." })}</span><Smile /><Mic /><Send className="enviar" /></div>
      </section>
    </div>
  );
}

/* ── 4 · Meet: la llamada ───────────────────────────────────────────────── */

export function PantallaReunion({ tic, es }: PantallaProps) {
  const L = (x: Txt) => (es ? x.es : x.en);
  const habla = Math.floor(tic / 3) % 4;
  const seg = 761 + tic;
  return (
    <div className="ap-rn">
      <div className="ap-rn-barra">
        <b>{L({ es: "Revisión de la propuesta", en: "Proposal review" })}</b>
        <span className="ap-rec"><i />{dosDig(Math.floor(seg / 60))}:{dosDig(seg % 60)}</span>
        <span className="ap-rn-der">{L({ es: "4 participantes", en: "4 participants" })}<span className="ap-ico"><LayoutGrid /></span></span>
      </div>
      <div className="ap-rn-grilla">
        <Camara n={3} nombre="Diego" habla={habla === 0} />
        <Camara n={2} nombre="Valentina" habla={habla === 1} />
        <Camara n={5} nombre={L({ es: "Laura · invitada", en: "Laura · guest" })} habla={habla === 2} />
        <Camara n={1} nombre="Camilo" habla={habla === 3} />
      </div>
      <div className="ap-rn-pie">
        <div className="ap-rn-ctrl"><span><ChevronDown className="arr" /></span><span><Mic /></span><span><ChevronDown className="arr" /></span><span><Video /></span><span><Monitor /></span><span><Smile /></span><span><Hand /></span><span className="colgar"><PhoneOff /></span></div>
        <div className="ap-rn-lado"><Info /><Users /><MessageSquare /></div>
      </div>
    </div>
  );
}

/* ── 5 · Correo y documentos (alterna entre las dos pantallas) ─────────── */

export function PantallaCorreo({ tic, es }: PantallaProps) {
  const L = (x: Txt) => (es ? x.es : x.en);
  const docs = Math.floor(tic / 6) % 2 === 1;
  if (docs) {
    const lista = [
      { t: { es: "Propuesta comercial · Grupo Norte", en: "Sales proposal · North Group" }, eq: true, f: { es: "hoy", en: "today" } },
      { t: { es: "Guía de bienvenida", en: "Welcome guide" }, eq: true, f: { es: "26 nov", en: "Nov 26" } },
      { t: { es: "Minuta de la reunión", en: "Meeting notes" }, eq: true, f: { es: "24 nov", en: "Nov 24" } },
      { t: { es: "Contrato de servicio 2026", en: "Service agreement 2026" }, eq: false, f: { es: "24 nov", en: "Nov 24" } },
      { t: { es: "Plan del proyecto", en: "Project plan" }, eq: true, f: { es: "23 nov", en: "Nov 23" } },
      { t: { es: "Notas diarias", en: "Daily notes" }, eq: false, f: { es: "18 nov", en: "Nov 18" } },
    ];
    return (
      <div className="ap-docs">
        <Cabeza Icono={FileText} titulo={L({ es: "Documentos", en: "Documents" })} sub={L({ es: "Del equipo, escritos en Maven", en: "The team's, written in Maven" })}>
          <Boton><Inbox />{L({ es: "Abrir", en: "Open" })}</Boton>
          <Boton claro><Plus />{L({ es: "Documento nuevo", en: "New document" })}</Boton>
        </Cabeza>
        <div className="ap-docs-filtro">
          <span className="ap-buscar ancho"><Search />{L({ es: "Buscar por título…", en: "Search by title..." })}</span>
          <span className="ap-seg"><b>{L({ es: "Todos", en: "All" })}</b><span>{L({ es: "Míos", en: "Mine" })}</span><span>{L({ es: "Papelera", en: "Trash" })}</span></span>
        </div>
        {lista.map((d, i) => (
          <div className={`ap-doc${i === 0 ? " entra" : ""}`} key={d.t.es}>
            <FileText /><span><b>{L(d.t)}</b><small>{d.eq ? <Users /> : <Lock />}{d.eq ? L({ es: "Equipo", en: "Team" }) : L({ es: "Privado", en: "Private" })} · {L(d.f)}</small></span><MoreVertical />
          </div>
        ))}
      </div>
    );
  }
  const nuevo = Math.floor(tic / 3) % 2 === 1;
  const correos = [
    { ini: "GN", tono: "#3d6b52", de: L({ es: "Grupo Norte", en: "North Group" }), as: L({ es: "Aprobada la propuesta ✅", en: "Proposal approved ✅" }), pre: L({ es: "Hola, revisamos la propuesta y la aprobamos. ¿Cuándo empezamos?", en: "Hi, we reviewed the proposal and approved it. When do we start?" }), h: "10:44", nuevo: true },
    { ini: "VC", tono: "#6b3d52", de: "Valentina Cruz", as: L({ es: "Contrato para firmar", en: "Contract to sign" }), pre: L({ es: "Te dejo el contrato listo para la firma.", en: "Here's the contract ready to sign." }), h: "10:12" },
    { ini: "RH", tono: "#4f3d6b", de: L({ es: "Recursos Humanos", en: "Human Resources" }), as: L({ es: "Horarios de diciembre", en: "December schedules" }), pre: L({ es: "Ya están los turnos de diciembre en Argos.", en: "December shifts are now in Argos." }), h: "9:30" },
    { ini: "DM", tono: "#3d4f6b", de: "Diego Martínez", as: L({ es: "Reporte de soporte", en: "Support report" }), pre: L({ es: "Resumen de los casos de esta semana.", en: "Summary of this week's cases." }), h: "9:02" },
  ];
  const lista = nuevo ? correos : correos.slice(1);
  return (
    <div className="ap-co">
      <div className="ap-co-cab">
        <PanelLeft className="tenue" />
        <span><b>{L({ es: "Correo", en: "Mail" })}</b><small>ventas@tu-empresa.com</small></span>
        <span className="iconos"><RefreshCw /></span>
        <Boton claro><Send />{L({ es: "Redactar", en: "Compose" })}</Boton>
      </div>
      <div className="ap-co-cuerpo">
        <nav className="ap-co-carpetas">
          <p className="ap-mini">{L({ es: "Carpetas", en: "Folders" })}</p>
          {[[Inbox, { es: "Bandeja", en: "Inbox" }, nuevo ? "4" : "3"], [Send, { es: "Enviados", en: "Sent" }], [FileText, { es: "Borradores", en: "Drafts" }], [AlertTriangle, { es: "Spam", en: "Spam" }], [Trash2, { es: "Papelera", en: "Trash" }], [Clock, { es: "Pospuestos", en: "Snoozed" }]].map(([I, t, n], i) => {
            const Ic = I as LucideIcon;
            return <div key={(t as Txt).es} className={i === 0 ? "activa" : ""}><Ic /><span>{L(t as Txt)}</span>{n ? <em>{n as string}</em> : null}</div>;
          })}
        </nav>
        <div className="ap-co-lista">
          <div className="ap-buscar ancho"><Search />{L({ es: "Buscar en Bandeja…", en: "Search in Inbox..." })}</div>
          {lista.map((c, i) => (
            <div className={`ap-correo${c.nuevo ? " nuevo" : ""}${i === 0 && c.nuevo ? " entra" : ""}`} key={c.as}>
              <Cara ini={c.ini} tono={c.tono} />
              <span><b>{c.de}</b><strong>{c.nuevo ? <i /> : null}{c.as}</strong><small>{c.pre}</small></span>
              <time>{c.h}</time>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── 6 · Nómina: /finanzas/nomina ───────────────────────────────────────── */

export function PantallaNomina({ tic, es }: PantallaProps) {
  const L = (x: Txt) => (es ? x.es : x.en);
  const paso = tic % 12; // 0-3 calculando · 4+ calculado
  const listo = paso >= 4;
  const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
  const periodos = [
    { p: { es: "Quincena 16–30 nov", en: "Nov 16–30 period" }, e: 14, b: 16240, n: 14610, est: listo ? "calc" : "proc", nuevo: true },
    { p: { es: "Quincena 1–15 nov", en: "Nov 1–15 period" }, e: 14, b: 15980, n: 14390, est: "pag" },
    { p: { es: "Quincena 16–31 oct", en: "Oct 16–31 period" }, e: 13, b: 15120, n: 13600, est: "pag" },
  ];
  const EST: Record<string, Txt> = {
    calc: { es: "Calculado", en: "Calculated" }, proc: { es: "Calculando…", en: "Calculating…" }, pag: { es: "Pagado", en: "Paid" },
  };
  return (
    <div className="ap-nm">
      <div className="ap-cabeza sin-icono">
        <div className="ap-cabeza-txt"><h4>{L({ es: "Nómina", en: "Payroll" })}</h4><p>{L({ es: "Gestión de periodos de nómina · 3 registros", en: "Payroll period management · 3 records" })}</p></div>
        <div className="ap-cabeza-botones">
          <Boton claro><Calendar />{L({ es: "Calcular nómina", en: "Calculate payroll" })}</Boton>
          <Boton><Plus />{L({ es: "Crear batch", en: "Create batch" })}</Boton>
          <Boton><Lock />{L({ es: "Cerrar mes", en: "Close month" })}</Boton>
        </div>
      </div>
      <div className="ap-kpis">
        {[
          { t: { es: "Total periodos", en: "Total periods" }, v: "3", s: { es: "Todos los registros", en: "All records" }, c: "#e5e7eb", I: CircleDollarSign },
          { t: { es: "Borradores", en: "Drafts" }, v: listo ? "0" : "1", s: { es: "del total", en: "of total" }, c: "#e0b341", I: Clock },
          { t: { es: "Monto bruto total", en: "Total gross amount" }, v: usd(47340), s: { es: "Suma bruta", en: "Gross sum" }, c: "#4ade80", I: CircleDollarSign },
          { t: { es: "Monto neto total", en: "Total net amount" }, v: usd(42600), s: { es: "Suma neta", en: "Net sum" }, c: "#9ca3af", I: CircleDollarSign },
        ].map((k) => (
          <div className="ap-kpi" key={k.t.es}>
            <span><i style={{ background: k.c }} />{L(k.t)}<k.I /></span>
            <b>{k.v}<small>{L(k.s)}</small></b>
          </div>
        ))}
      </div>
      <div className="ap-seg grande"><b>{L({ es: "Cálculo", en: "Calculation" })}</b><span>{L({ es: "Recibos", en: "Pay stubs" })}</span><span>{L({ es: "Correo", en: "Mail" })}</span><span>Batch</span></div>
      <div className="ap-nm-filtro">
        <span className="ap-buscar ancho"><Search />{L({ es: "Buscar periodo...", en: "Search period..." })}</span>
        <span className="ap-select">{L({ es: "Estado", en: "Status" })}<ChevronDown /></span>
        <Boton><CalendarDays />{L({ es: "Seleccionar fechas", en: "Select dates" })}</Boton>
        <span className="ap-seg chico"><b><List /></b><span><LayoutGrid /></span></span>
      </div>
      <div className="ap-tabla">
        <div className="ap-tabla-fila cab">
          <span>{L({ es: "Periodo", en: "Period" })}</span><span>{L({ es: "Empleados", en: "Employees" })}</span><span>{L({ es: "Total bruto", en: "Gross total" })}</span>
          <span>{L({ es: "Total neto", en: "Net total" })}</span><span>{L({ es: "Estado", en: "Status" })}</span><span>{L({ es: "Acciones", en: "Actions" })}</span>
        </div>
        {periodos.map((p) => (
          <div className={`ap-tabla-fila${p.nuevo && paso < 4 ? " calculando" : ""}`} key={p.p.es}>
            <span><b>{L(p.p)}</b></span><span>{p.e}</span><span>{usd(p.b)}</span><span>{usd(p.n)}</span>
            <span><em className={`ap-chip-est ${p.est}`}>{p.est === "proc" ? <RefreshCw className="gira" /> : null}{L(EST[p.est])}</em></span>
            <span className="acc"><Eye /><Mail /><ArrowRight /></span>
          </div>
        ))}
      </div>
    </div>
  );
}

