import { ArrowLeft, Bell } from "lucide-react";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { CabeceraAjustes, ICONO_CABECERA } from "@/components/ajustes/PiezasAjustes";
import { PestanasPersona } from "@/components/hr/PiezasPersona";
import { useNavigate, useSearchParams } from "react-router-dom";
import { TABS, TAB_POR_DEFECTO, tabDesdeUrl, type TabId } from "./notificaciones/tabs";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/hooks/useLanguage";
import GeneralTab from "./notificaciones/GeneralTab";
import CanalesTab from "./notificaciones/CanalesTab";
import EventosTab from "./notificaciones/EventosTab";
import PrioridadTab from "./notificaciones/PrioridadTab";
import ResumenesTab from "./notificaciones/ResumenesTab";
import NoMolestarTab from "./notificaciones/NoMolestarTab";

const TAB_CONTENT: Record<string, React.FC> = {
  general: GeneralTab,
  canales: CanalesTab,
  eventos: EventosTab,
  prioridad: PrioridadTab,
  resumenes: ResumenesTab,
  "no-molestar": NoMolestarTab,
};

const NotificacionesSettings = () => {
  // La pestaña va en la URL (?tab=…) para sobrevivir al refresco; ver tabs.ts.
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = tabDesdeUrl(searchParams.get("tab"));
  const setActiveTab = (tab: TabId) => {
    const siguiente = new URLSearchParams(searchParams);
    if (tab === TAB_POR_DEFECTO) siguiente.delete("tab");
    else siguiente.set("tab", tab);
    setSearchParams(siguiente, { replace: true });
  };
  const navigate = useNavigate();
  const { t } = useLanguage();
  const ActiveComponent = TAB_CONTENT[activeTab];

  return (
    // Como Cowork (29/11/2026): un solo bloque arriba con el título, «Volver» en
    // píldora y, tras la línea fina, las pestañas en la píldora de Shift (en el
    // teléfono se deslizan de lado). Debajo, la pestaña elegida con aire.
    <Page>
      {/* Cabecera y tarjeta en el MISMO contenedor: los bordes coinciden. */}
      <div className="mx-auto mt-2 flex w-full max-w-5xl flex-col gap-6 pb-16">
      <CabeceraAjustes abajo={
        <PestanasPersona
          items={TABS.map(({ id, labelKey }) => [id, t(labelKey)] as [TabId, string])}
          valor={activeTab}
          onCambio={(k) => setActiveTab(k as TabId)}
        />
      }>
        <PageHeader
          icon={<Bell />}
          iconClassName={ICONO_CABECERA}
          title={t("settings.notif.title")}
          subtitle={t("settings.notif.subtitle")}
          actions={
            <Button variant="outline" className="h-9 gap-1.5 rounded-full px-4" onClick={() => navigate("/notificaciones")}>
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">{t("common.back")}</span>
              <span className="sr-only sm:hidden">{t("common.back")}</span>
            </Button>
          }
        />
      </CabeceraAjustes>
      <ActiveComponent />
      </div>
    </Page>
  );
};

export default NotificacionesSettings;
