import { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { MarcaMaven } from "@/components/MarcaM";
import { useLanguage } from "@/hooks/useLanguage";
import { esAppNativa } from "@/lib/appNativa";
import "./entrar.css";

interface AuthLayoutProps {
  children: ReactNode;
}

/** El marco de las pantallas de entrar (login, olvidé/restablecer contraseña,
 *  entrada del portal), con la MISMA piel de la portada «La oficina,
 *  reinventada.» (Alvaro, 16/11/2026: «más al estilo del homepage»): azul
 *  marino, el logo centrado encima, tarjeta como las de precios y el verde
 *  de los botones. Solo cambia cómo se ve: los formularios y la lógica de
 *  cada pantalla quedan como estaban. Las reglas viven en `entrar.css`,
 *  encerradas bajo `.entrar`. */
const AuthLayout = ({ children }: AuthLayoutProps) => {
  const { t } = useLanguage();
  const { pathname } = useLocation();
  // En la app de iPhone no hay portada (solo se entra, Alvaro 01/12/2026): «volver»
  // lleva al login, y en el login mismo no se muestra.
  const nativa = esAppNativa();
  const inicio = nativa ? "/login" : "/";
  return (
    <div className="entrar">
      <header className="entrar-barra">
        {!(nativa && pathname === "/login") && (
          <Link to={inicio} className="entrar-volver">
            <ArrowLeft aria-hidden="true" />
            <span>{t(nativa ? "shared.authLayout.backLogin" : "shared.authLayout.backHome")}</span>
          </Link>
        )}
      </header>
      <main className="entrar-centro">
        {/* El logo va al centro, encima de la tarjeta (Alvaro, 17/11). */}
        <Link to={inicio} className="entrar-marca" aria-label="Maven">
          <MarcaMaven />
        </Link>
        <div className="entrar-caja">{children}</div>
      </main>
    </div>
  );
};

export default AuthLayout;
