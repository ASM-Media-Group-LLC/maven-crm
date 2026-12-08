// «Funciones de la empresa»: la cascada Dueño → Admin → RR. HH. (Alvaro, 08/12/2026).
// Cada quien ve solo su escalón: la base ya manda la lista filtrada.
import { ChevronRight, Loader2 } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { FranjaNumeros } from "@/components/hr/PiezasArgos";
import { PASTILLA } from "@/components/hr/PiezasShift";
import { Chip, FILAS, PANEL } from "@/components/hr/PiezasPlanilla";
import { useFuncionesEmpresa, useHistorialFunciones, usePonerFuncion } from "@/hooks/useFuncionesEmpresa";
import { useLanguage } from "@/hooks/useLanguage";
import { useToast } from "@/hooks/use-toast";
import { pasoDe, puedeMover, resumen, type FuncionEmpresa, type IdFuncion } from "@/lib/funcionesEmpresa";
import type { TranslationKey } from "@/lib/i18n";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { etiquetaDia } from "@/lib/planilla";
import { cn } from "@/lib/utils";

const NOMBRE: Record<IdFuncion, TranslationKey> = { planilla: "roles.fe.f.planilla", mi_pago: "roles.fe.f.mi_pago" };
const QUE: Record<IdFuncion, TranslationKey> = { planilla: "roles.fe.f.planilla.q", mi_pago: "roles.fe.f.mi_pago.q" };

export function FuncionesEmpresa({ onDar }: { onDar: (clave: string) => void }) {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const q = useFuncionesEmpresa();
  const poner = usePonerFuncion();
  const nivel = q.data?.nivel ?? null;
  const historial = useHistorialFunciones(nivel === "dueno" || nivel === "admin");

  if (q.isError) return <p className="px-1 text-xs text-destructive">{t("roles.fallo")}</p>;
  if (!q.data) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;

  const fs = q.data.funciones;
  const r = resumen(fs);
  const mover = (f: FuncionEmpresa, escalon: "dueno" | "admin", si: boolean) =>
    poner.mutate({ funcion: f.funcion, nivel: escalon, si },
      { onError: (e) => toast({ title: t("roles.fe.noSePudo"), description: mensajeAmigable(e), variant: "destructive" }) });

  const paso = (hecho: boolean, texto: string) => <Chip tono={hecho ? PASTILLA.trabajo : PASTILLA.neutro}>{texto}</Chip>;

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted-foreground">
        {t(nivel === "dueno" ? "roles.fe.soy.dueno" : nivel === "admin" ? "roles.fe.soy.admin" : "roles.fe.soy.rrhh")}
      </p>

      {nivel === "dueno" && (
        <FranjaNumeros etiqueta={t("roles.fe.titulo")} casillas={[
          { k: "t", etq: t("roles.fe.n.total"), valor: String(r.total), sub: t("roles.fe.n.total.sub") },
          { k: "e", etq: t("roles.fe.n.encendidas"), valor: String(r.encendidas), sub: t("roles.fe.n.de").replace("{n}", String(r.total)) },
          { k: "m", etq: t("roles.fe.n.enMarcha"), valor: String(r.enMarcha), sub: t("roles.fe.n.enMarcha.sub") },
          { k: "u", etq: t("roles.fe.n.enUso"), valor: String(r.enUso), sub: t("roles.fe.n.enUso.sub") },
        ]} />
      )}

      {fs.length === 0 ? (
        <p className={cn(PANEL, "px-4 py-8 text-center text-sm text-muted-foreground")}>
          {t(nivel === "admin" ? "roles.fe.vacio.admin" : "roles.fe.vacio.rrhh")}
        </p>
      ) : (
        <ul className={cn(PANEL, FILAS)}>
          {fs.map((f) => {
            const p = pasoDe(f);
            const nPos = f.posiciones.length;
            return (
              <li key={f.funcion} className="flex flex-col gap-3 px-4 py-4">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold leading-snug text-foreground">{t(NOMBRE[f.funcion])}</p>
                    <p className="mt-0.5 text-sm text-muted-foreground">{t(QUE[f.funcion])}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5" aria-label={t("roles.fe.camino")}>
                    {paso(f.dueno, t("roles.fe.p.dueno"))}
                    <ChevronRight className="h-3 w-3 text-muted-foreground/60" aria-hidden />
                    {paso(f.admin, t("roles.fe.p.admin"))}
                    <ChevronRight className="h-3 w-3 text-muted-foreground/60" aria-hidden />
                    {paso(p === "en_uso", nPos === 0 ? t("roles.fe.p.rrhh") : nPos === 1 ? t("roles.fe.p.unaPos") : t("roles.fe.p.variasPos").replace("{n}", String(nPos)))}
                  </div>
                </div>

                <div className="flex flex-col gap-2.5">
                  {puedeMover(nivel, "dueno", f) && (
                    <label className="flex items-center justify-between gap-4 text-sm">
                      <span>
                        {t("roles.fe.i.dueno")}
                        {f.dueno && f.dueno_por && <span className="ml-2 text-xs text-muted-foreground">{t("roles.fe.por").replace("{quien}", f.dueno_por).replace("{dia}", f.dueno_at ? etiquetaDia(f.dueno_at.slice(0, 10), language) : "")}</span>}
                      </span>
                      <Switch checked={f.dueno} disabled={poner.isPending} onCheckedChange={(si) => mover(f, "dueno", si)} aria-label={`${t("roles.fe.i.dueno")}: ${t(NOMBRE[f.funcion])}`} />
                    </label>
                  )}
                  {puedeMover(nivel, "admin", f) && (
                    <label className="flex items-center justify-between gap-4 text-sm">
                      <span>
                        {t("roles.fe.i.admin")}
                        {f.admin && f.admin_por && <span className="ml-2 text-xs text-muted-foreground">{t("roles.fe.por").replace("{quien}", f.admin_por).replace("{dia}", f.admin_at ? etiquetaDia(f.admin_at.slice(0, 10), language) : "")}</span>}
                      </span>
                      <Switch checked={f.admin} disabled={poner.isPending} onCheckedChange={(si) => mover(f, "admin", si)} aria-label={`${t("roles.fe.i.admin")}: ${t(NOMBRE[f.funcion])}`} />
                    </label>
                  )}
                  {p === "apagada" && nivel === "dueno" && <p className="text-xs text-muted-foreground">{t("roles.fe.nota.apagada")}</p>}
                  {p === "espera_admin" && <p className="text-xs text-muted-foreground">{t("roles.fe.nota.esperaAdmin")}</p>}
                  {f.dueno && f.admin && (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="min-w-0 text-xs text-muted-foreground">
                        {nPos ? `${t("roles.fe.dadaA")} ${f.posiciones.join(", ")}` : t("roles.fe.nota.esperaRrhh")}
                      </p>
                      <button type="button" onClick={() => onDar(f.claves[0]!)}
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-border/60 px-3 text-xs font-medium transition hover:bg-foreground/[0.06]">
                        {t("roles.fe.dar")}<ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {(nivel === "dueno" || nivel === "admin") && (historial.data?.length ?? 0) > 0 && (
        <section>
          <h3 className="mb-2 px-1 text-sm font-semibold text-foreground">{t("roles.fe.h.titulo")}</h3>
          <ul className={cn(PANEL, FILAS)}>
            {historial.data!.slice(0, 20).map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="font-medium text-foreground">{h.por ?? "—"}</span>{" "}
                  <span className="text-muted-foreground">
                    {t(h.nivel === "dueno" ? (h.si ? "roles.fe.h.duenoSi" : "roles.fe.h.duenoNo") : (h.si ? "roles.fe.h.adminSi" : "roles.fe.h.adminNo"))}
                  </span>{" "}
                  <span className="text-foreground">{t(NOMBRE[h.funcion])}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{etiquetaDia(h.created_at.slice(0, 10), language)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
