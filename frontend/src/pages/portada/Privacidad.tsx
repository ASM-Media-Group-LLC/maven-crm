import { useEffect } from "react";
import { MarcaMaven } from "@/components/MarcaM";
import { Link } from "react-router-dom";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import type { Idioma } from "@/lib/idiomas";
import "./portada.css";
import { SKINS, tokensDe } from "./skins";

// Aviso de privacidad (01/12/2026): cubre todo Maven —web, computadora y la app de
// iPhone— porque la App Store lo exige y enlaza aquí. Va con la piel de la portada,
// en oscuro fijo. `/privacy` lo abre en inglés (el enlace de la ficha de la tienda);
// `/privacidad` en el idioma de quien entra.
const EMAIL = "alvaro@maven-ai.me";
const SECCIONES = ["cuenta", "contenido", "tiempo", "dispositivo", "uso", "quien", "borrar", "seguridad", "menores", "demo"] as const;

export default function Privacidad({ idiomaDeRuta }: { idiomaDeRuta?: Idioma }) {
  const { t, language, setLanguage } = useLanguage();

  useEffect(() => {
    if (idiomaDeRuta && idiomaDeRuta !== language) setLanguage(idiomaDeRuta);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idiomaDeRuta]);

  useEffect(() => {
    document.title = `${t("portada.privacidad.titulo")} — Maven`;
  }, [t]);

  return (
    <div className="pt" style={tokensDe(SKINS[0])} data-skin={SKINS[0].id}>
      <nav className="nav pegado">
        <div className="wrap nav-in">
          <Link to="/" className="marca" style={{ textDecoration: "none", color: "inherit" }}>
            <MarcaMaven />
          </Link>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <Link className="btn btn-fantasma" to="/">{t("portada.privacidad.volver")}</Link>
          </div>
        </div>
      </nav>

      <section className="bloque">
        <div className="wrap">
          <div className="cabeza">
            <div className="eyebrow">{t("portada.privacidad.titulo")}</div>
            <h2>{t("portada.privacidad.tituloGrande")}</h2>
            <p>{t("portada.privacidad.intro")}</p>
          </div>

          <div className="legal">
            {SECCIONES.map((s) => (
              <div key={s}>
                <h3>{t(`portada.privacidad.${s}.t` as TranslationKey)}</h3>
                <p>{t(`portada.privacidad.${s}.p` as TranslationKey)}</p>
              </div>
            ))}
            <h3>{t("portada.privacidad.contacto.t")}</h3>
            <p>
              {t("portada.privacidad.contacto.p")} <a href={`mailto:${EMAIL}`}>{EMAIL}</a>.
            </p>
            <p className="legal-fecha">{t("portada.privacidad.fecha")}</p>
          </div>
        </div>
      </section>

      <footer>
        <div className="wrap foot">
          <div className="foot-marca">
            <span>{t("portada.privacidad.pie")}</span>
          </div>
          <nav className="foot-links" aria-label={t("portada.pie.enlaces")}>
            <Link to="/login">{t("portada.privacidad.entrar")}</Link>
            <a href={`mailto:${EMAIL}`}>{t("portada.privacidad.contactoEnlace")}</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
