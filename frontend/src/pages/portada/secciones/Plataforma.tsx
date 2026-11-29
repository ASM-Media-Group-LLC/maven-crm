import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  Bell, Briefcase, Calendar, Check, CircleDollarSign, Copy, Eye, FileText, Hash, Inbox, Link2, Mail, MessageSquare,
  Mic, MicOff, Monitor, MonitorUp, PhoneOff, Search, Send, Users, Video, VideoOff, type LucideIcon,
} from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { MarcaMaven } from "@/components/MarcaM";
import type { TranslationKey } from "@/lib/i18n";
import "./plataforma.css";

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

const VIDEO = (n: number) => `/portada/personas/persona-${n}.mp4`;
const POSTER = (n: number) => `/portada/personas/persona-${n}.jpg`;
const CARA = (n: number) => `/portada/caras/cara-0${n}.jpg`;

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

const dosDig = (n: number) => String(n).padStart(2, "0");
const reloj = (seg: number) => `${Math.floor(seg / 3600)}h ${dosDig(Math.floor((seg % 3600) / 60))}m ${dosDig(seg % 60)}s`;

/** Video de cámara: siempre llena su cuadro (nada de franjas negras). */
function Camara({ n, nombre, habla, chico }: { n: number; nombre?: string; habla?: boolean; chico?: boolean }) {
  return (
    <div className={`pl-cam${habla ? " habla" : ""}${chico ? " chico" : ""}`}>
      <video src={VIDEO(n)} poster={POSTER(n)} autoPlay muted loop playsInline preload="metadata" aria-hidden="true" />
      {nombre ? <span className="pl-cam-nombre">{habla ? <Mic aria-hidden="true" /> : <MicOff aria-hidden="true" />}{nombre}</span> : null}
    </div>
  );
}

function Cara({ n, letra, color }: { n?: number; letra?: string; color?: string }) {
  return n
    ? <img className="pl-cara" src={CARA(n)} alt="" loading="lazy" />
    : <span className="pl-cara pl-cara-letra" style={{ background: color }}>{letra}</span>;
}

/** La ventana de la app, dibujada a 960 px y escalada para que llene el ancho. */
function Ventana({ ruta, menu, children }: { ruta: string; menu: number; children: ReactNode }) {
  const caja = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);
  useLayoutEffect(() => {
    const el = caja.current;
    if (!el) return;
    const medir = () => setK(Math.min(1.2, el.clientWidth / 960));
    medir();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const MENU: LucideIcon[] = [Video, Eye, MessageSquare, MonitorUp, Mail, CircleDollarSign];
  return (
    <div className="pl-ventana-caja" ref={caja} style={{ height: 600 * k }}>
      <div className="pl-ventana" style={{ transform: `scale(${k})` }}>
        <div className="pl-ventana-barra">
          <span className="pl-semaforo"><i /><i /><i /></span>
          <span className="pl-url">app.maven-ai.me/{ruta}</span>
        </div>
        <div className="pl-ventana-cuerpo">
          <nav className="pl-menu" aria-hidden="true">
            <span className="pl-menu-m">M</span>
            {MENU.map((I, i) => <span key={i} className={i === menu ? "activo" : ""}><I /></span>)}
          </nav>
          <div className="pl-pantalla">{children}</div>
        </div>
      </div>
    </div>
  );
}

/* ── 1 · Cowork ─────────────────────────────────────────────────────────── */

function PantallaCowork({ tic, es }: { tic: number; es: boolean }) {
  const L = (x: Txt) => (es ? x.es : x.en);
  const habla = Math.floor(tic / 3) % 5;
  const base = [13001, 12838, 12241, 11402, 9025];
  const salas = [
    { nombre: L({ es: "Ventas", en: "Sales" }), gente: [{ n: 1, nom: "Camilo" }, { n: 2, nom: "Valentina" }] },
    { nombre: L({ es: "Soporte", en: "Support" }), gente: [{ n: 3, nom: "Diego" }, { n: 7, nom: "Alex" }] },
    { nombre: L({ es: "Diseño", en: "Design" }), gente: [{ n: 4, nom: "Sofía" }] },
    { nombre: L({ es: "Operaciones", en: "Operations" }), gente: [{ n: 5, nom: "Mariana" }] },
  ];
  let i = 0;
  return (
    <div className="pl-cw">
      <div className="pl-cab">
        <div>
          <h4>Cowork</h4>
          <p>{L({ es: "Tu oficina en vivo · 4 salas", en: "Your live office · 4 rooms" })}</p>
        </div>
        <div className="pl-pills">
          <span className="pl-pill verde"><i />{L({ es: "6 trabajando", en: "6 working" })}</span>
          <span className="pl-pill azul"><i />{L({ es: "1 en pausa", en: "1 on break" })}</span>
        </div>
      </div>
      <div className="pl-cw-cuerpo">
        <div className="pl-salas">
          {salas.map((s) => (
            <div className={`pl-sala${s.gente.length ? " viva" : ""}`} key={s.nombre}>
              <div className="pl-sala-cab"><b>{s.nombre}</b><span><Users aria-hidden="true" />{s.gente.length}</span></div>
              <div className={`pl-sala-camaras n${s.gente.length}`}>
                {s.gente.map((p) => { const yo = i++; return <Camara key={p.nom} n={p.n} nombre={p.nom} habla={yo === habla} />; })}
              </div>
              <ul className="pl-sala-tiempos">
                {s.gente.map((p) => {
                  const idx = ["Camilo", "Valentina", "Diego", "Alex", "Sofía", "Mariana"].indexOf(p.nom);
                  return <li key={p.nom}><span><i />{p.nom}</span><span>{reloj((base[idx] ?? 8000) + tic)}</span></li>;
                })}
              </ul>
            </div>
          ))}
        </div>
        <aside className="pl-cw-gente">
          <p className="pl-mini-titulo">{L({ es: "Equipo", en: "Team" })}</p>
          {[
            { nom: "Camilo", area: L({ es: "Ventas", en: "Sales" }), c: 1, est: "verde" },
            { nom: "Valentina", area: L({ es: "Ventas", en: "Sales" }), c: 2, est: "verde" },
            { nom: "Diego", area: L({ es: "Soporte", en: "Support" }), c: 3, est: "verde" },
            { nom: "Alex", area: L({ es: "Soporte", en: "Support" }), c: 4, est: "verde" },
            { nom: "Sofía", area: L({ es: "Diseño", en: "Design" }), c: 5, est: "verde" },
            { nom: "Mariana", area: L({ es: "Operaciones", en: "Operations" }), c: 6, est: "verde" },
            { nom: "Andrés", area: L({ es: "Ventas · comida", en: "Sales · lunch" }), c: 7, est: "azul" },
          ].map((p) => (
            <div className="pl-persona" key={p.nom}>
              <Cara n={p.c} />
              <div><b><i className={p.est} />{p.nom}</b><span>{p.area}</span></div>
              <Monitor aria-hidden="true" />
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
}

/* ── 2 · Argos ──────────────────────────────────────────────────────────── */

function PantallaArgos({ tic, es }: { tic: number; es: boolean }) {
  const L = (x: Txt) => (es ? x.es : x.en);
  const fase = Math.floor(tic / 4) % 3; // 0 todo bien · 1 aparece el aviso · 2 Alex vuelve
  const filas = [
    { nom: "Camilo", c: 1, area: L({ es: "Ventas", en: "Sales" }), sit: "trabajando", llego: L({ es: "7:58 a. m. · a tiempo", en: "7:58 AM · on time" }), horas: "6 h", nota: 97 },
    { nom: "Valentina", c: 2, area: L({ es: "Ventas", en: "Sales" }), sit: "trabajando", llego: L({ es: "8:01 a. m. · a tiempo", en: "8:01 AM · on time" }), horas: "6 h", nota: 94 },
    { nom: "Alex", c: 4, area: L({ es: "Soporte", en: "Support" }), sit: fase === 1 ? "sinPantalla" : "trabajando", llego: L({ es: "8:19 a. m. · 19 min tarde", en: "8:19 AM · 19 min late" }), horas: "5 h", nota: fase === 1 ? 71 : 78, tarde: true },
    { nom: "Andrés", c: 7, area: L({ es: "Ventas", en: "Sales" }), sit: "comida", llego: L({ es: "8:00 a. m. · a tiempo", en: "8:00 AM · on time" }), horas: "5 h", nota: 91 },
    { nom: "Sofía", c: 5, area: L({ es: "Diseño", en: "Design" }), sit: "trabajando", llego: L({ es: "7:55 a. m. · a tiempo", en: "7:55 AM · on time" }), horas: "6 h", nota: 99 },
    { nom: "Mariana", c: 6, area: L({ es: "Operaciones", en: "Operations" }), sit: "trabajando", llego: L({ es: "8:03 a. m. · a tiempo", en: "8:03 AM · on time" }), horas: "6 h", nota: 92 },
  ];
  const SIT: Record<string, { t: Txt; cls: string }> = {
    trabajando: { t: { es: "Trabajando", en: "Working" }, cls: "verde" },
    comida: { t: { es: "En comida", en: "At lunch" }, cls: "azul" },
    sinPantalla: { t: { es: "Sin pantalla", en: "No screen" }, cls: "ambar" },
  };
  return (
    <div className="pl-ar">
      <div className="pl-cab">
        <div>
          <h4>Argos</h4>
          <p>{L({ es: "El turno de hoy, revisado en vivo", en: "Today's shift, checked live" })}</p>
        </div>
        <div className="pl-pills"><span className="pl-pill verde"><i />{L({ es: "Revisando ahora", en: "Checking now" })}</span></div>
      </div>
      <div className="pl-kpis">
        <div><span>{L({ es: "Trabajando", en: "Working" })}</span><b>{fase === 1 ? 4 : 5}</b></div>
        <div><span>{L({ es: "En comida", en: "At lunch" })}</span><b>1</b></div>
        <div className={fase === 1 ? "alerta" : ""}><span>{L({ es: "Sin cámara o pantalla", en: "No camera or screen" })}</span><b>{fase === 1 ? 1 : 0}</b></div>
        <div><span>{L({ es: "Nota del equipo", en: "Team score" })}</span><b>{fase === 1 ? 90 : 92}<small>/100</small></b></div>
      </div>
      <div className="pl-ar-cuerpo">
        <table className="pl-tabla">
          <thead>
            <tr>
              <th>{L({ es: "Persona", en: "Person" })}</th><th>{L({ es: "Ahora", en: "Now" })}</th>
              <th>{L({ es: "Llegó", en: "Arrived" })}</th><th>{L({ es: "Hoy", en: "Today" })}</th><th>{L({ es: "Nota", en: "Score" })}</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.nom} className={f.sit === "sinPantalla" ? "marcada" : ""}>
                <td><span className="pl-quien"><Cara n={f.c} /><span><b>{f.nom}</b><small>{f.area}</small></span></span></td>
                <td><span className={`pl-chip ${SIT[f.sit].cls}`}><i />{L(SIT[f.sit].t)}</span></td>
                <td className={f.tarde ? "tarde" : ""}>{f.llego}</td>
                <td>{f.horas}</td>
                <td><span className="pl-nota"><span style={{ width: `${f.nota}%` }} className={f.nota < 80 ? "baja" : ""} /></span><b>{f.nota}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
        <aside className="pl-ar-fotos">
          <p className="pl-mini-titulo">{L({ es: "Revisión de las 2:00 p. m.", en: "2:00 PM check" })}</p>
          <div className="pl-fotos">
            {[1, 2, 4, 5].map((c, i) => (
              <div key={c} className={`pl-foto${i === 2 && fase === 1 ? " mala" : ""}`}>
                <img src={CARA(c)} alt="" loading="lazy" />
                <span>{i === 2 && fase === 1 ? "!" : <Check aria-hidden="true" />}</span>
              </div>
            ))}
          </div>
          <p className="pl-mini-titulo">{L({ es: "Lo que mira Argos", en: "What Argos checks" })}</p>
          <ul className="pl-chequeos">
            {[
              { es: "Cámara encendida", en: "Camera on" }, { es: "Pantalla compartida", en: "Screen shared" },
              { es: "Hora de llegada", en: "Arrival time" }, { es: "Comida y baño", en: "Lunch & breaks" },
              { es: "Que esté trabajando", en: "Actually working" },
            ].map((x) => <li key={x.es}><Check aria-hidden="true" />{L(x)}</li>)}
          </ul>
        </aside>
      </div>
      <div className={`pl-aviso${fase === 1 ? " ver" : ""}`} role="presentation">
        <Bell aria-hidden="true" />
        <div>
          <b>{L({ es: "Alex dejó de compartir pantalla", en: "Alex stopped sharing their screen" })}</b>
          <span>{L({ es: "Hace 5 min · aviso enviado a Alex y a su supervisor", en: "5 min ago · alert sent to Alex and their supervisor" })}</span>
        </div>
      </div>
    </div>
  );
}

/* ── 3 · Mensajería ─────────────────────────────────────────────────────── */

function PantallaMensajes({ tic, es }: { tic: number; es: boolean }) {
  const L = (x: Txt) => (es ? x.es : x.en);
  const MSJ = [
    { c: 2, nom: "Valentina", h: "10:41", t: { es: "Ya cerré la propuesta del cliente nuevo 🎉", en: "Just closed the new client's proposal 🎉" } },
    { c: 1, nom: "Camilo", h: "10:42", t: { es: "¡Bien! Súbela a Documentos y la reviso en la llamada de las 11.", en: "Nice! Upload it to Documents and I'll review it on the 11 o'clock call." } },
    { c: 0, nom: es ? "Tú" : "You", h: "10:42", t: { es: "Listo, ya la compartí con todo Ventas.", en: "Done, shared it with all of Sales." }, mio: true },
    { c: 3, nom: "Diego", h: "10:43", t: { es: "Desde Soporte les dejo las dudas que tuvo el cliente 👇", en: "From Support, here are the client's questions 👇" } },
  ];
  const cuantos = 1 + (Math.floor(tic / 2) % (MSJ.length + 2));
  const ver = Math.min(cuantos, MSJ.length);
  const escribiendo = cuantos > MSJ.length && cuantos === MSJ.length + 1;
  return (
    <div className="pl-ms">
      <aside className="pl-ms-lista">
        <div className="pl-buscar"><Search aria-hidden="true" />{L({ es: "Buscar", en: "Search" })}</div>
        <p className="pl-mini-titulo">{L({ es: "Canales", en: "Channels" })}</p>
        {[{ es: "ventas", en: "sales" }, { es: "soporte", en: "support" }, { es: "anuncios", en: "announcements" }].map((c, i) => (
          <div key={c.es} className={`pl-canal${i === 0 ? " activo" : ""}`}><Hash aria-hidden="true" />{L(c)}{i === 1 ? <em>3</em> : null}</div>
        ))}
        <p className="pl-mini-titulo">{L({ es: "Mensajes directos", en: "Direct messages" })}</p>
        {[{ c: 1, n: "Camilo" }, { c: 2, n: "Valentina" }, { c: 3, n: "Diego" }, { c: 5, n: "Sofía" }].map((p) => (
          <div key={p.n} className="pl-canal"><Cara n={p.c} />{p.n}</div>
        ))}
      </aside>
      <div className="pl-ms-chat">
        <div className="pl-ms-cab"><Hash aria-hidden="true" /><b>{L({ es: "ventas", en: "sales" })}</b><span>{L({ es: "8 personas", en: "8 people" })}</span></div>
        <div className="pl-ms-hilo">
          {MSJ.slice(0, ver).map((m, i) => (
            <div key={i} className={`pl-msj${m.mio ? " mio" : ""}`}>
              {m.mio ? null : <Cara n={m.c} />}
              <div className="pl-burbuja">
                {m.mio ? null : <b>{m.nom} <small>{m.h}</small></b>}
                <p>{L(m.t)}</p>
                {m.mio ? <small className="pl-visto">{m.h} ✓✓</small> : null}
              </div>
            </div>
          ))}
          {escribiendo ? <div className="pl-escribe"><Cara n={5} /><span><i /><i /><i /></span></div> : null}
        </div>
        <div className="pl-ms-escribir"><span>{L({ es: "Escribe en #ventas…", en: "Message #sales…" })}</span><Send aria-hidden="true" /></div>
      </div>
    </div>
  );
}

/* ── 4 · Reuniones ──────────────────────────────────────────────────────── */

function PantallaReunion({ tic, es }: { tic: number; es: boolean }) {
  const L = (x: Txt) => (es ? x.es : x.en);
  const habla = Math.floor(tic / 3) % 4;
  const seg = 761 + tic;
  return (
    <div className="pl-rn">
      <div className="pl-rn-barra">
        <span className="pl-rec">● REC</span>
        <b>{L({ es: "Reunión con cliente", en: "Client meeting" })}</b>
        <span>{dosDig(Math.floor(seg / 60))}:{dosDig(seg % 60)}</span>
        <span className="pl-rn-n"><Users aria-hidden="true" />4</span>
      </div>
      <div className="pl-rn-cuerpo">
        <div className="pl-rn-grilla">
          <Camara n={3} nombre="Diego" habla={habla === 0} />
          <Camara n={2} nombre="Valentina" habla={habla === 1} />
          <div className="pl-rn-ext">
            <Camara n={5} nombre={L({ es: "Laura (cliente)", en: "Laura (client)" })} habla={habla === 2} />
            <span className="pl-externo">{L({ es: "Invitada externa", en: "External guest" })}</span>
          </div>
          <Camara n={1} nombre="Camilo" habla={habla === 3} />
        </div>
        <aside className="pl-rn-lado">
          <p className="pl-mini-titulo">{L({ es: "Invitar a alguien de fuera", en: "Invite someone outside" })}</p>
          <div className="pl-enlace"><Link2 aria-hidden="true" /><span>meet.maven-ai.me/r/7KQ2</span><Copy aria-hidden="true" /></div>
          <p className="pl-nota-txt">{L({ es: "Entran con el enlace, sin crear cuenta ni instalar nada.", en: "They join with the link — no account, nothing to install." })}</p>
          <p className="pl-mini-titulo">{L({ es: "En esta reunión", en: "In this meeting" })}</p>
          <ul className="pl-rn-quien">
            <li><i className="verde" />Diego <small>{L({ es: "anfitrión", en: "host" })}</small></li>
            <li><i className="verde" />Valentina</li>
            <li><i className="verde" />Camilo</li>
            <li><i className="ambar" />Laura <small>{L({ es: "externa", en: "guest" })}</small></li>
          </ul>
        </aside>
      </div>
      <div className="pl-rn-controles" aria-hidden="true">
        <span><Mic /></span><span><Video /></span><span className="activo"><MonitorUp /></span><span><MessageSquare /></span><span className="colgar"><PhoneOff /></span>
      </div>
    </div>
  );
}

/* ── 5 · Correo y documentos ────────────────────────────────────────────── */

function PantallaCorreo({ tic, es }: { tic: number; es: boolean }) {
  const L = (x: Txt) => (es ? x.es : x.en);
  const nuevo = Math.floor(tic / 4) % 2 === 1;
  const CORREOS = [
    { de: L({ es: "Cliente · Grupo Norte", en: "Client · North Group" }), asunto: L({ es: "Aprobada la propuesta ✅", en: "Proposal approved ✅" }), h: "10:44", nuevo: true },
    { de: "Valentina", asunto: L({ es: "Contrato para firmar", en: "Contract to sign" }), h: "10:12" },
    { de: L({ es: "Recursos Humanos", en: "HR" }), asunto: L({ es: "Horario de diciembre", en: "December schedule" }), h: "9:30" },
    { de: "Diego", asunto: L({ es: "Reporte de soporte", en: "Support report" }), h: "9:02" },
    { de: "Camilo", asunto: L({ es: "Minuta de la reunión", en: "Meeting notes" }), h: L({ es: "Ayer", en: "Yesterday" }) },
  ];
  const lista = nuevo ? CORREOS : CORREOS.slice(1);
  return (
    <div className="pl-co">
      <aside className="pl-co-bandeja">
        <div className="pl-co-cab"><Inbox aria-hidden="true" /><b>{L({ es: "Bandeja", en: "Inbox" })}</b><span>ventas@tu-empresa.com</span></div>
        {lista.map((c, i) => (
          <div key={c.asunto} className={`pl-correo${c.nuevo ? " nuevo" : ""}${i === 0 ? " entra" : ""}`}>
            <b>{c.de}</b><span>{c.asunto}</span><small>{c.h}</small>
          </div>
        ))}
      </aside>
      <div className="pl-doc">
        <div className="pl-doc-cab">
          <FileText aria-hidden="true" /><b>{L({ es: "Propuesta comercial", en: "Sales proposal" })}</b>
          <span className="pl-doc-caras"><Cara n={1} /><Cara n={2} /><Cara n={3} /></span>
          <span className="pl-pill verde"><i />{L({ es: "Guardado", en: "Saved" })}</span>
        </div>
        <div className="pl-doc-hoja">
          <h5>{L({ es: "Propuesta de servicio · Grupo Norte", en: "Service proposal · North Group" })}</h5>
          <p>{L({ es: "Alcance: atención al cliente 24/7 con un equipo de 12 personas repartidas en tres turnos.", en: "Scope: 24/7 customer service with a 12-person team across three shifts." })}</p>
          <p className="pl-doc-linea">{L({ es: "Cada turno trabaja en Cowork y Argos entrega un reporte diario de cumplimiento", en: "Each shift works in Cowork and Argos delivers a daily compliance report" })}<span className="pl-cursor c1"><i>Valentina</i></span></p>
          <p className="pl-doc-gris" /><p className="pl-doc-gris corta" />
          <p className="pl-doc-linea">{L({ es: "Precio mensual y condiciones", en: "Monthly price and terms" })}<span className="pl-cursor c2"><i>Camilo</i></span></p>
          <p className="pl-doc-gris" /><p className="pl-doc-gris media" />
        </div>
      </div>
    </div>
  );
}

/* ── 6 · Nómina ─────────────────────────────────────────────────────────── */

function PantallaNomina({ tic, es }: { tic: number; es: boolean }) {
  const L = (x: Txt) => (es ? x.es : x.en);
  const FILAS = [
    { nom: "Camilo", c: 1, horas: 88, extra: 4, desc: 0, total: 1240 },
    { nom: "Valentina", c: 2, horas: 88, extra: 0, desc: 0, total: 1180 },
    { nom: "Diego", c: 3, horas: 86, extra: 2, desc: 0, total: 1150 },
    { nom: "Alex", c: 4, horas: 82, extra: 0, desc: 45, total: 1035 },
    { nom: "Sofía", c: 5, horas: 88, extra: 6, desc: 0, total: 1310 },
    { nom: "Mariana", c: 6, horas: 87, extra: 0, desc: 0, total: 1160 },
  ];
  const listos = Math.min(FILAS.length, Math.floor(tic / 1) % (FILAS.length + 5));
  const todo = listos >= FILAS.length;
  const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
  return (
    <div className="pl-nm">
      <div className="pl-cab">
        <div>
          <h4>{L({ es: "Nómina", en: "Payroll" })}</h4>
          <p>{L({ es: "Quincena del 16 al 30 de noviembre", en: "Pay period Nov 16 – 30" })}</p>
        </div>
        <div className="pl-pills">
          <span className={`pl-pill ${todo ? "verde" : "azul"}`}><i />{todo ? L({ es: "Lista para pagar", en: "Ready to pay" }) : L({ es: "Calculando…", en: "Calculating…" })}</span>
        </div>
      </div>
      <table className="pl-tabla pl-nm-tabla">
        <thead>
          <tr>
            <th>{L({ es: "Persona", en: "Person" })}</th>
            <th>{L({ es: "Horas (de Cowork)", en: "Hours (from Cowork)" })}</th>
            <th>{L({ es: "Extras", en: "Overtime" })}</th>
            <th>{L({ es: "Llegadas tarde", en: "Late arrivals" })}</th>
            <th>{L({ es: "A pagar", en: "To pay" })}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {FILAS.map((f, i) => (
            <tr key={f.nom} className={i < listos ? "lista" : "pendiente"}>
              <td><span className="pl-quien"><Cara n={f.c} /><b>{f.nom}</b></span></td>
              <td>{f.horas} h</td>
              <td>{f.extra ? `+${f.extra} h` : "—"}</td>
              <td className={f.desc ? "tarde" : ""}>{f.desc ? `−${usd(f.desc)}` : "—"}</td>
              <td><b>{usd(f.total)}</b></td>
              <td>{i < listos ? <span className="pl-ok"><Check aria-hidden="true" /></span> : <span className="pl-cargando" />}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="pl-nm-pie">
        <span>{L({ es: "Total de la quincena", en: "Period total" })} <b>{usd(FILAS.reduce((s, f) => s + f.total, 0))}</b></span>
        <span className={`pl-nm-boton${todo ? " listo" : ""}`}><Briefcase aria-hidden="true" />{L({ es: "Aprobar y pagar", en: "Approve & pay" })}</span>
      </div>
    </div>
  );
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
  Pantalla: (p: { tic: number; es: boolean }) => JSX.Element;
};

const MODULOS: Modulo[] = [
  { id: "cowork", Icono: Video, nombre: "portada.pl.cowork", titulo: "portada.pl.coworkTitulo", texto: "portada.pl.coworkTexto",
    puntos: ["portada.pl.cowork1", "portada.pl.cowork2", "portada.pl.cowork3"], ruta: "cowork", Pantalla: PantallaCowork },
  { id: "argos", Icono: Eye, nombre: "portada.pl.argos", titulo: "portada.pl.argosTitulo", texto: "portada.pl.argosTexto",
    puntos: ["portada.pl.argos1", "portada.pl.argos2", "portada.pl.argos3"], ruta: "argos/shift", Pantalla: PantallaArgos },
  { id: "mensajes", Icono: MessageSquare, nombre: "portada.pl.mensajes", titulo: "portada.pl.mensajesTitulo", texto: "portada.pl.mensajesTexto",
    puntos: ["portada.pl.mensajes1", "portada.pl.mensajes2", "portada.pl.mensajes3"], ruta: "messenger", Pantalla: PantallaMensajes },
  { id: "reuniones", Icono: MonitorUp, nombre: "portada.pl.reuniones", titulo: "portada.pl.reunionesTitulo", texto: "portada.pl.reunionesTexto",
    puntos: ["portada.pl.reuniones1", "portada.pl.reuniones2", "portada.pl.reuniones3"], ruta: "meet", Pantalla: PantallaReunion },
  { id: "correo", Icono: Mail, nombre: "portada.pl.correo", titulo: "portada.pl.correoTitulo", texto: "portada.pl.correoTexto",
    puntos: ["portada.pl.correo1", "portada.pl.correo2", "portada.pl.correo3"], ruta: "correo", Pantalla: PantallaCorreo },
  { id: "nomina", Icono: CircleDollarSign, nombre: "portada.pl.nomina", titulo: "portada.pl.nominaTitulo", texto: "portada.pl.nominaTexto",
    puntos: ["portada.pl.nomina1", "portada.pl.nomina2", "portada.pl.nomina3"], ruta: "nomina", Pantalla: PantallaNomina },
];

const MENU_DE: Record<string, number> = { cowork: 0, argos: 1, mensajes: 2, reuniones: 3, correo: 4, nomina: 5 };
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

        <div className="pl-pestanas" role="tablist" aria-label={t("portada.pl.ceja")}>
          {MODULOS.map((x, i) => (
            <button key={x.id} type="button" role="tab" aria-selected={i === actual}
              className={`pl-pestana${i === actual ? " activa" : ""}`} onClick={() => elegir(i)}>
              <x.Icono aria-hidden="true" />
              <span>{t(x.nombre)}</span>
              {i === actual ? <i className="pl-progreso" style={{ width: `${progreso}%` }} /> : null}
            </button>
          ))}
        </div>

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
            <Ventana ruta={m.ruta} menu={MENU_DE[m.id]}>
              <m.Pantalla tic={tic} es={es} />
            </Ventana>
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
