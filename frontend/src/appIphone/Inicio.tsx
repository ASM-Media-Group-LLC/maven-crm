import { useMemo } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, ChevronRight } from "lucide-react";
import { Page } from "@/components/ui/page";
import { useEventos } from "@/hooks/useCalendario";
import { useLanguage } from "@/hooks/useLanguage";
import { usePermissions } from "@/hooks/usePermissions";
import { useUnreadChatCount } from "@/hooks/useUnreadChatCount";
import { useMyProfile } from "@/hooks/useUserProfile";
import { MENU_IPHONE } from "./pantallasDelMenu";

/** El inicio del iPhone: saludo, las pantallas de la app y la agenda de hoy. */
export default function Inicio() {
  const { t, language } = useLanguage();
  const { data: perfil } = useMyProfile();
  const { canAccess } = usePermissions();
  const sinLeer = useUnreadChatCount();
  const [desde, hasta] = useMemo(() => {
    const a = new Date(); a.setHours(0, 0, 0, 0);
    const b = new Date(a); b.setHours(23, 59, 59, 999);
    return [a, b];
  }, []);
  const eventos = useEventos(desde, hasta);
  const fecha = new Date().toLocaleDateString(language, { weekday: "long", day: "numeric", month: "long" });
  const nombre = perfil?.full_name?.split(" ")[0] ?? "";
  const hora = (iso: string) => new Date(iso).toLocaleTimeString(language, { hour: "numeric", minute: "2-digit" });

  return (
    <Page>
      <div className="flex flex-col gap-6 pb-safe">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">{nombre ? t("iphone.hola", { name: nombre }) : "Maven"}</h1>
          <p className="text-sm text-muted-foreground first-letter:uppercase">{fecha}</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {MENU_IPHONE.filter((i) => i.url !== "/dashboard" && canAccess(i.modulo, i.submodulo)).map((i) => (
            <Link key={i.url} to={i.url} className="flex min-h-24 flex-col justify-between rounded-2xl border border-border/50 bg-card/40 p-4 active:bg-card/70">
              <span className="flex items-center justify-between">
                <i.icono className="h-6 w-6 text-primary" />
                {i.url === "/messenger" && sinLeer > 0 && (
                  <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">{sinLeer > 99 ? "99+" : sinLeer}</span>
                )}
              </span>
              <span className="text-sm font-medium">{t(i.texto)}</span>
            </Link>
          ))}
        </div>
        <section className="flex flex-col gap-2">
          <Link to="/oficina/calendario" className="flex items-center gap-2 text-sm font-semibold">
            <CalendarDays className="h-4 w-4 text-primary" /> {t("iphone.hoy")} <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" />
          </Link>
          {eventos.isError ? (
            <button type="button" onClick={() => void eventos.refetch()} className="text-left text-sm text-muted-foreground underline">{t("iphone.agendaFallo")}</button>
          ) : eventos.isLoading ? (
            <p className="text-sm text-muted-foreground">…</p>
          ) : (eventos.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("iphone.sinEventos")}</p>
          ) : (
            <ul className="divide-y divide-border/40 rounded-2xl border border-border/50 bg-card/40 px-4">
              {(eventos.data ?? []).slice(0, 6).map((e) => (
                <li key={e.id} className="flex items-center gap-3 py-3 text-sm">
                  <span className="w-20 shrink-0 text-muted-foreground">{e.all_day ? t("iphone.todoElDia") : hora(e.starts_at)}</span>
                  <span className="min-w-0 truncate font-medium">{e.title}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Page>
  );
}
