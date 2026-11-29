import { useState, type MouseEvent } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import "./precios.css";

// PRECIOS POR PERSONA (Alvaro, 28/11/2026): «lo quiero hacer bastante fácil…
// cómo se miraría si tuviera cuentas desde $5… mira la página de Hubstaff».
// Propuesta: precio por persona al mes, interruptor mensual / anual (un mes
// gratis) y una calculadora de «¿cuántas personas?». Los montos son PROPUESTA
// y se cambian aquí, en PLANES.
//
// OJO con el registro solo: el catálogo de cobros (/empezar?plan=equipo|empresa)
// sigue con los planes fijos por empresa. Hasta que el catálogo tenga estos
// planes por persona, todos los botones abren el pedido de demo.

type K = TranslationKey;
type Plan = { id: string; nombre: K; para: K; mes: number | null; incluye: K[]; todoDe?: K; popular?: boolean };

const PLANES: Plan[] = [
  { id: "basico", nombre: "portada.pp.basico", para: "portada.pp.basicoPara", mes: 5,
    incluye: ["portada.pp.i.cowork", "portada.pp.i.mensajeria", "portada.pp.i.reuniones", "portada.pp.i.horas", "portada.pp.i.documentos"] },
  { id: "control", nombre: "portada.pp.control", para: "portada.pp.controlPara", mes: 9, popular: true, todoDe: "portada.pp.todoBasico",
    incluye: ["portada.pp.i.argos", "portada.pp.i.avisos", "portada.pp.i.fotos", "portada.pp.i.nota", "portada.pp.i.externos"] },
  { id: "empresa", nombre: "portada.pp.empresa", para: "portada.pp.empresaPara", mes: 14, todoDe: "portada.pp.todoControl",
    incluye: ["portada.pp.i.correo", "portada.pp.i.nomina", "portada.pp.i.areas", "portada.pp.i.expediente", "portada.pp.i.almacenamiento"] },
  { id: "enterprise", nombre: "portada.pp.enterprise", para: "portada.pp.enterprisePara", mes: null, todoDe: "portada.pp.todoEmpresa",
    incluye: ["portada.pp.i.marca", "portada.pp.i.integraciones", "portada.pp.i.acompanamiento", "portada.pp.i.factura"] },
];

const MINIMO = 3;
const ANUAL = 11 / 12; // un mes gratis (Alvaro, 28/11/2026)

const dinero = (n: number) =>
  n % 1 === 0 ? `$${n.toLocaleString("en-US")}` : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function Precios({ abrirDemo }: { abrirDemo: (e?: MouseEvent) => void }) {
  const { t } = useLanguage();
  const [anual, setAnual] = useState(false);
  const [personas, setPersonas] = useState(15);
  const [elegido, setElegido] = useState("control");
  const plan = PLANES.find((p) => p.id === elegido && p.mes != null) ?? PLANES[1];
  const porPersona = (p: Plan) => (p.mes == null ? 0 : Math.round(p.mes * (anual ? ANUAL : 1) * 100) / 100);
  const total = Math.round(porPersona(plan) * personas);
  const cambiar = (n: number) => setPersonas(Math.max(MINIMO, Math.min(500, n)));

  return (
    <section className="pr-sec pp" id="precios">
      <div className="pr-caja">
        <div className="pr-cabeza pr-aparece">
          <p className="pr-ceja">{t("portada.precios.ceja")}</p>
          <h2>{t("portada.pp.titulo")} <em>{t("portada.pp.tituloAcento")}</em></h2>
          <p>{t("portada.pp.bajada")}</p>
        </div>

        <div className="pp-interruptor pr-aparece" role="radiogroup" aria-label={t("portada.pp.facturacion")}>
          <button type="button" role="radio" aria-checked={!anual} className={!anual ? "activo" : ""} onClick={() => setAnual(false)}>{t("portada.pp.mensual")}</button>
          <button type="button" role="radio" aria-checked={anual} className={anual ? "activo" : ""} onClick={() => setAnual(true)}>{t("portada.pp.anual")}</button>
          <span className="pp-regalo">{t("portada.pp.unMes")}</span>
        </div>

        <div className="pp-planes">
          {PLANES.map((p) => {
            const sel = p.id === elegido && p.mes != null;
            return (
              <article key={p.id}
                className={`pp-plan pr-aparece${p.popular ? " popular" : ""}${sel ? " elegido" : ""}${p.mes == null ? " grande" : ""}`}
                onClick={() => p.mes != null && setElegido(p.id)}>
                {p.popular ? <span className="pp-sello">{t("portada.pp.popular")}</span> : null}
                <h3>{t(p.nombre)}</h3>
                <p className="pp-para">{t(p.para)}</p>
                {p.mes == null ? (
                  <p className="pp-precio"><span className="pp-medida">{t("portada.precios.aLaMedida")}</span></p>
                ) : (
                  <p className="pp-precio">
                    {anual ? <s>{dinero(p.mes)}</s> : null}
                    <b>{dinero(porPersona(p))}</b>
                    <small>{t("portada.pp.porPersona")}</small>
                  </p>
                )}
                <p className="pp-nota">{p.mes == null ? t("portada.pp.masDe100") : t(anual ? "portada.pp.cobroAnual" : "portada.pp.cobroMensual", { n: MINIMO })}</p>
                <a className={`pr-btn ${p.popular ? "pr-btn-neon" : "pr-btn-fantasma"}`} href="#demo" onClick={abrirDemo}>
                  {t(p.mes == null ? "portada.precios.contactanos" : "portada.pp.empezar")}
                </a>
                <ul>
                  {p.todoDe ? <li className="pp-todo">{t(p.todoDe)}</li> : null}
                  {p.incluye.map((k) => <li key={k}><Check aria-hidden="true" />{t(k)}</li>)}
                </ul>
              </article>
            );
          })}
        </div>

        <div className="pp-calc pr-aparece">
          <div className="pp-calc-izq">
            <p className="pr-ceja">{t("portada.pp.calcCeja")}</p>
            <h3>{t("portada.pp.calcTitulo")}</h3>
            <div className="pp-calc-planes" role="radiogroup" aria-label={t("portada.pp.calcPlan")}>
              {PLANES.filter((p) => p.mes != null).map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={p.id === plan.id}
                  className={p.id === plan.id ? "activo" : ""} onClick={() => setElegido(p.id)}>{t(p.nombre)}</button>
              ))}
            </div>
            <div className="pp-contador">
              <button type="button" aria-label={t("portada.pp.menos")} onClick={() => cambiar(personas - 1)} disabled={personas <= MINIMO}><Minus /></button>
              <label>
                <input type="number" min={MINIMO} max={500} value={personas} onChange={(e) => cambiar(Number(e.target.value) || MINIMO)} aria-label={t("portada.pp.personas")} />
                <span>{t("portada.pp.personas")}</span>
              </label>
              <button type="button" aria-label={t("portada.pp.mas")} onClick={() => cambiar(personas + 1)}><Plus /></button>
            </div>
            <input className="pp-barra" type="range" min={MINIMO} max={200} value={Math.min(personas, 200)}
              onChange={(e) => cambiar(Number(e.target.value))} aria-label={t("portada.pp.personas")} />
          </div>
          <div className="pp-calc-der">
            <span>{t("portada.pp.calcTotal")}</span>
            <b>{dinero(total)}<small>{t("portada.pp.alMes")}</small></b>
            <p>{t("portada.pp.calcDetalle", { n: personas, plan: t(plan.nombre), precio: dinero(porPersona(plan)) })}</p>
            <a className="pr-btn pr-btn-neon" href="#demo" onClick={abrirDemo}>{t("portada.cta.demo")}</a>
          </div>
        </div>

        <p className="pr-precios-nota">
          {t("portada.pp.nota")}{" "}
          <b>{t("portada.precios.implementacionOpcional")}</b>{" "}
          <a href="#demo" onClick={abrirDemo} className="underline underline-offset-4">{t("portada.precios.solicitarCotizacion")}</a>
        </p>
      </div>
    </section>
  );
}
