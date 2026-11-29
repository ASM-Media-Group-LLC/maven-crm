import { CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { TONO_CHIP } from "@/components/hr/PiezasPersona";
import { Bell, Mail, Smartphone, FileText, CheckCircle2 } from "lucide-react";
import NotificacionesEnEsteDispositivo from "./NotificacionesEnEsteDispositivo";
import { useLanguage } from "@/hooks/useLanguage";

const CHANNELS = [
  { key: "in_app", label: "settings.notif.ch.inApp", desc: "settings.notif.ch.inAppDesc", icon: Bell, active: true },
  { key: "email", label: "settings.notif.ch.email", desc: "settings.notif.ch.emailDesc", icon: Mail, active: true },
  { key: "push", label: "settings.notif.ch.push", desc: "settings.notif.ch.pushDesc", icon: Smartphone, active: false },
  { key: "digest", label: "settings.notif.ch.digest", desc: "settings.notif.ch.digestDesc", icon: FileText, active: false, linkTab: "resumenes" },
] as const;

const CanalesTab = () => {
  const { t } = useLanguage();
  return (
    <section className="tarjeta-ficha">
      <CardHeader className="pb-3">
        <CardTitle className="font-display text-[15px] font-semibold">{t("settings.notif.ch.title")}</CardTitle>
        <CardDescription className="text-sm">
          {t("settings.notif.ch.desc")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-1">
        {CHANNELS.map(({ key, label, desc, icon: Icon, active }) => key === "push" ? (
          // Web Push de verdad, por dispositivo (ver el componente).
          <NotificacionesEnEsteDispositivo key="push" />
        ) : (
          <div
            key={key}
            className="flex items-center justify-between gap-3 rounded-panel px-3 py-3 hover:bg-foreground/[0.03] transition-colors"
          >
            <div className="flex items-start gap-3">
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <div>
                <span className="text-sm font-medium">{t(label)}</span>
                <p className="text-xs text-muted-foreground mt-0.5">{t(desc)}</p>
              </div>
            </div>
            {active ? (
              <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${TONO_CHIP.verde}`}>
                <CheckCircle2 className="h-3 w-3" />
                {t("common.active")}
              </span>
            ) : (
              <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${TONO_CHIP.neutro}`}>
                {t("common.comingSoon")}
              </span>
            )}
          </div>
        ))}
      </CardContent>
    </section>
  );
};

export default CanalesTab;
