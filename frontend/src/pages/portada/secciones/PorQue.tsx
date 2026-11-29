import { CircleDollarSign, Eye, Layers, PiggyBank, type LucideIcon } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import "./porque.css";

// «POR QUÉ MAVEN» (Alvaro, 28/11/2026): «que todo lo que esté ahí de verdad
// nos traiga un valor… cuáles son nuestros puntos principales y fuertes».
// Reemplaza «Tres pasos» y «Para cualquier equipo»: cuatro razones, cada una
// con la prueba concreta debajo. La primera (control) va grande.

type K = TranslationKey;
type Razon = { Icono: LucideIcon; titulo: K; texto: K; prueba: K[]; grande?: boolean };

const RAZONES: Razon[] = [
  { Icono: Eye, titulo: "portada.pq.control", texto: "portada.pq.controlTexto", grande: true,
    prueba: ["portada.pq.control1", "portada.pq.control2", "portada.pq.control3"] },
  { Icono: PiggyBank, titulo: "portada.pq.ahorro", texto: "portada.pq.ahorroTexto",
    prueba: ["portada.pq.ahorro1", "portada.pq.ahorro2"] },
  { Icono: Layers, titulo: "portada.pq.todo", texto: "portada.pq.todoTexto",
    prueba: ["portada.pq.todo1", "portada.pq.todo2"] },
  { Icono: CircleDollarSign, titulo: "portada.pq.pago", texto: "portada.pq.pagoTexto",
    prueba: ["portada.pq.pago1", "portada.pq.pago2"] },
];

export default function PorQue() {
  const { t } = useLanguage();
  return (
    <section className="pr-sec pq" id="por-que">
      <div className="pr-caja">
        <div className="pr-cabeza pr-aparece">
          <p className="pr-ceja">{t("portada.pq.ceja")}</p>
          <h2>{t("portada.pq.titulo")} <em>{t("portada.pq.tituloAcento")}</em></h2>
          <p>{t("portada.pq.bajada")}</p>
        </div>
        <div className="pq-grilla">
          {RAZONES.map(({ Icono, titulo, texto, prueba, grande }) => (
            <article key={titulo} className={`pq-razon pr-aparece${grande ? " grande" : ""}`}>
              <span className="pq-icono"><Icono strokeWidth={1.7} aria-hidden="true" /></span>
              <h3>{t(titulo)}</h3>
              <p>{t(texto)}</p>
              <ul>{prueba.map((k) => <li key={k}>{t(k)}</li>)}</ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
