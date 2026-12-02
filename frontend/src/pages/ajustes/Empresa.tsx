import { Link } from "react-router-dom";
import { ArrowLeft, Building2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { CabeceraAjustes, CargandoAjuste, ICONO_CABECERA, TarjetaAjuste } from "@/components/ajustes/PiezasAjustes";
import { useLanguage } from "@/hooks/useLanguage";
import { usePuedoConfigurarEmpresa } from "@/hooks/usePausas";
import { ModalidadesPausa } from "@/components/horarios/ModalidadesPausa";
import { ReglasPausas } from "@/components/horarios/ReglasPausas";
import { TarjetaPausasEquipo } from "@/components/ajustes/TarjetaPausasEquipo";
import { CelularHoras } from "@/components/horarios/CelularHoras";
import { CamaraPantallaPorPuesto } from "@/components/ajustes/CamaraPantallaPorPuesto";
import { TurnosEmpresa } from "@/components/horarios/TurnosEmpresa";
import { AreasEmpresa } from "@/components/horarios/AreasEmpresa";
import { DriveEspacioPorPuesto } from "@/components/ajustes/DriveEspacioPorPuesto";
import { HorarioEmpresaAjuste } from "@/components/horarios/HorarioEmpresaAjuste";
import { CoworkObedece, CoworkPorArea } from "@/components/posiciones/AccesosCowork";

// AJUSTES → EMPRESA (Alvaro, 19/11/2026): lo que es de toda la empresa y no de
// un puesto vive aquí, para que cualquier empresa que use Maven se configure
// sola. Entra quien tenga en su puesto la función N:empresa.configurar (hoy el
// dueño y Admin). Aquí: la cámara y la pantalla por puesto (19/11/2026; la
// cambia quien tenga N:camara_pantalla.decidir) y las modalidades de pausa.

export default function Empresa() {
  const { t } = useLanguage();
  const puede = usePuedoConfigurarEmpresa();
  return (
    <Page>
      {/* Un solo bloque arriba: la cabecera de Cowork (29/11/2026). Debajo, cada cosa
          de la empresa en su tarjeta, con mucho aire. */}
      {/* Cabecera y tarjetas en el MISMO contenedor, a lo ancho como el resto de Maven (sin tope, como Argos): los bordes coinciden. */}
      <div className="mt-2 flex w-full flex-col gap-5 pb-16">
      <CabeceraAjustes>
        <PageHeader icon={<Building2 />} iconClassName={ICONO_CABECERA} title={t("settings.empresa.titulo")} subtitle={t("settings.empresa.sub")} />
      </CabeceraAjustes>
      <div className="mt-1 flex flex-col gap-5">
        {/* La cámara y la pantalla por puesto las ve todo el que llega aquí desde
            un aviso (jefes, RR. HH.); cambiarlas es de quien tenga la función. */}
        <CamaraPantallaPorPuesto />
        {/* Los turnos de la empresa y el de cada puesto (27/11/2026): los ve quien
            llega aquí; los cambia el dueño, quien configura la empresa o RR. HH. */}
        <TurnosEmpresa />
        {/* Las áreas de la empresa (28/11/2026): agrupan posiciones para filtrar Shift. */}
        <AreasEmpresa />
        <CoworkPorArea />
        <CoworkObedece />
        {/* Quién tiene 1 hora o 30 minutos (02/12/2026): Dueño y RR. HH. */}
        <TarjetaPausasEquipo />
        {puede.isLoading ? (
          <CargandoAjuste />
        ) : puede.data ? (
          <>
            {/* Marcar entrada y tolerancia para contar tarde (28/11/2026). */}
            <HorarioEmpresaAjuste />
            <ModalidadesPausa />
            {/* Al pasarse de una pausa: avisar, margen y salida (01/12/2026). */}
            <ReglasPausas editable />
            {/* Horas desde el celular: por defecto no cuentan (02/12/2026). */}
            <CelularHoras editable />
            {/* El espacio del Drive de cada puesto (27/11/2026). */}
            <DriveEspacioPorPuesto />
          </>
        ) : (
          <TarjetaAjuste icono={<Lock />} titulo={t("settings.empresa.titulo")} sub={t("settings.empresa.sinPermiso")}
            pie={<Button asChild variant="outline" className="h-9 gap-1.5 rounded-full px-4"><Link to="/settings"><ArrowLeft className="h-4 w-4" />{t("settings.empresa.volver")}</Link></Button>} />
        )}
      </div>
      </div>
    </Page>
  );
}
