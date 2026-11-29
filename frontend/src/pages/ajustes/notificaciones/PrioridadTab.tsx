import { CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ListRow } from "@/components/ui/list-row";
import { AlertTriangle, AlertCircle, Info } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";

const PRIORITY_LEVELS = [
  { key: "high", label: "settings.notif.prio.high", desc: "settings.notif.prio.highDesc", icon: AlertTriangle, color: "text-destructive" },
  { key: "medium", label: "settings.notif.prio.medium", desc: "settings.notif.prio.mediumDesc", icon: AlertCircle, color: "text-warning" },
  { key: "low", label: "settings.notif.prio.low", desc: "settings.notif.prio.lowDesc", icon: Info, color: "text-muted-foreground" },
] as const;

// `value` es dato (SelectItem); lo que se ve es `label`, clave del diccionario.
const DELIVERY_OPTIONS = [
  { value: "all", label: "settings.notif.prio.all" },
  { value: "popup", label: "settings.notif.prio.popup" },
  { value: "banner", label: "settings.notif.prio.banner" },
  { value: "center_only", label: "settings.notif.prio.center" },
] as const;

const PrioridadTab = () => {
  const { t } = useLanguage();
  return (
    <section className="tarjeta-ficha">
      <CardHeader className="pb-3">
        <CardTitle className="font-display text-[15px] font-semibold">{t("settings.notif.prio.title")}</CardTitle>
        <CardDescription className="text-sm">
          {t("settings.notif.prio.desc")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {PRIORITY_LEVELS.map(({ key, label, desc, icon: Icon, color }) => (
          <ListRow key={key} className="flex-wrap justify-between gap-3 px-4 py-3">
            <div className="flex items-start gap-3">
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${color}`} />
              <div>
                <span className="text-sm font-medium">{t(label)}</span>
                <p className="text-xs text-muted-foreground mt-0.5">{t(desc)}</p>
              </div>
            </div>
            <Select defaultValue={key === "high" ? "all" : key === "medium" ? "banner" : "center_only"}>
              <SelectTrigger className="h-9 w-full rounded-control text-xs sm:w-[200px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DELIVERY_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value} className="text-xs">
                    {t(opt.label)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </ListRow>
        ))}
        <p className="text-[11px] text-muted-foreground px-1">
          {t("settings.notif.prio.note")}

        </p>
      </CardContent>
    </section>
  );
};

export default PrioridadTab;
