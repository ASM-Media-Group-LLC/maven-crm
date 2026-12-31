import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "react-router-dom";
import { ChevronRight, Eye, Flag, Loader2, Monitor, RefreshCw, Search, Users } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/hooks/useLanguage";
import { useFormato } from "@/hooks/useFormato";
import { urlCaptura, urlsDeNas } from "@/hooks/useMonitorEventos";
import { supabase } from "@/integrations/supabase/client";
import { agruparInforme, textoInforme, type ImagenInforme, type MuestraDia } from "@/lib/actividadInforme";

type Foto = ImagenInforme & { hora: string };
type Consulta = { rpc: (nombre: string, params: Record<string, unknown>) => Promise<{ data: MuestraDia[] | null; error: unknown }> };

function Imagen({ foto, lector }: { foto: Foto; lector: string }) {
  const { t } = useLanguage();
  const [fallo, setFallo] = useState(false);
  const imagen = useQuery({
    queryKey: ["argos-informe-imagen", lector, foto.ruta, foto.nas],
    gcTime: 0, retry: false, refetchOnWindowFocus: false,
    queryFn: async () => {
      const ruta = foto.ruta;
      if (!ruta) throw new Error();
      const url = foto.nas ? (await urlsDeNas([ruta]))[ruta] : await urlCaptura(ruta);
      if (!url) throw new Error();
      return url;
    },
  });
  if (imagen.isFetching) return <Loader2 className="mx-auto my-12 animate-spin" />;
  if (imagen.isError || fallo || !imagen.data) return (
    <div className="flex flex-col items-center gap-3 py-8 text-sm">
      {t("hr.informe.errorFoto")}
      <Button variant="outline" onClick={() => { setFallo(false); void imagen.refetch(); }}>{t("common.retry")}</Button>
    </div>
  );
  return <img alt={t("hr.informe.ver")} src={imagen.data} className="mx-auto max-h-[75dvh] w-full object-contain" onError={() => setFallo(true)} />;
}

type Props = { lector: string; desde: string; semana: boolean; actual: boolean };
export function ActividadInforme({ lector, desde, semana, actual }: Props) {
  const { t } = useLanguage();
  const f = useFormato();
  const location = useLocation();
  const [buscar, setBuscar] = useState("");
  const [marcadas, setMarcadas] = useState(false);
  const [elegida, setElegida] = useState<string>();
  const [foto, setFoto] = useState<Foto>();
  const consulta = useQuery({
    queryKey: ["argos-actividad-informe", lector, desde, semana],
    enabled: !!lector,
    staleTime: 30_000, gcTime: 60_000,
    refetchInterval: actual ? 60_000 : false,
    queryFn: async () => {
      const { data, error } = await (supabase as unknown as Consulta).rpc("argos_actividad_informe", { _dia: desde, _semana: semana });
      if (error || !Array.isArray(data)) throw new Error();
      return agruparInforme(data);
    },
  });
  const tiempo = new Intl.DateTimeFormat(f.intl(), {
    ...(semana ? { day: "numeric", month: "short" } : {}), timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const hora = (valor: string) => tiempo.format(new Date(valor));
  const num = (valor: number) => valor.toLocaleString(f.intl());
  if (!lector || consulta.isLoading) return <Loader2 aria-label={t("hr.informe.cargando")} className="mx-auto my-12 animate-spin text-muted-foreground" />;
  if (!consulta.data || consulta.isError) return (
    <div role="alert" className="vidrio flex flex-wrap items-center justify-center gap-3 p-6 text-sm">
      {t("hr.resumenJefes.error")}<Button variant="outline" size="sm" onClick={() => void consulta.refetch()}>{t("common.retry")}</Button>
    </div>
  );
  const equipo = consulta.data;
  const visibles = equipo.filter(p => (!marcadas || p.senales.length) && textoInforme(p.nombre).includes(textoInforme(buscar)));
  const persona = equipo.find(p => p.persona === elegida);
  const total = equipo.reduce((a, p) => ({
    capturas: a.capturas + p.capturas, vistas: a.vistas + p.revisadas, ia: a.ia + p.ia, senales: a.senales + p.senales.length,
  }), { capturas: 0, vistas: 0, ia: 0, senales: 0 });
  const indicador = [
    { icono: Users, label: t("hr.informe.personas"), valor: equipo.length },
    { icono: Monitor, label: t("hr.informe.capturas"), valor: total.capturas },
    { icono: Eye, label: t("hr.informe.revisadas"), valor: total.vistas },
    { icono: Flag, label: t("hr.informe.senales"), valor: total.senales },
  ];
  return (
    <section className="vidrio min-w-0 overflow-hidden rounded-card border border-border/50">
      <div className="grid grid-cols-2 gap-y-4 py-4 md:grid-cols-4">
        {indicador.map(({ icono: Icono, label, valor }) => (
          <div key={label} className="border-border/60 px-4 even:border-l md:px-5 md:[&:not(:first-child)]:border-l">
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Icono aria-hidden className="h-4 w-4 shrink-0" />{label}
            </div>
            <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{num(valor)}</p>
          </div>
        ))}
      </div>
      {equipo.length > 0 && (
        <div className="mx-4 mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground md:mx-5">
          <div className="flex h-1.5 basis-full overflow-hidden rounded-full bg-muted">
            <span className="bg-primary" style={{ width: (total.ia * 100 / total.capturas) + "%" }} />
            <span className="bg-success/70" style={{ width: ((total.vistas - total.ia) * 100 / total.capturas) + "%" }} />
          </div>
          <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-primary" />{t("hr.informe.ia", { n: num(total.ia) })}</span>
          <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-success/70" />{t("hr.informe.filtros", { n: num(total.vistas - total.ia) })}</span>
          <span>{t("hr.informe.sinRevisar", { n: num(total.capturas - total.vistas) })}</span>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 border-y border-border/50 bg-foreground/[0.025] px-3 py-2.5 md:px-4">
        <label className="flex h-10 min-w-0 flex-[1_1_13rem] items-center gap-2 rounded-full border border-border/60 bg-background/40 px-3 focus-within:border-primary">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <input type="search" className="min-w-0 flex-1 bg-transparent text-base outline-none md:text-sm" aria-label={t("hr.informe.buscar")} placeholder={t("hr.informe.buscar")} value={buscar} onChange={e => setBuscar(e.target.value)} />
        </label>
        <button className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border/60 px-3 text-sm aria-pressed:border-primary/50 aria-pressed:bg-primary/10" aria-pressed={marcadas} onClick={() => setMarcadas(v => !v)}>
          <Flag className="h-3.5 w-3.5" />{t("hr.informe.filtrar", { n: equipo.filter(p => p.senales.length).length })}
        </button>
        <Button size="icon" variant="ghost" aria-label={t("hr.informe.actualizar")} onClick={() => void consulta.refetch()} disabled={consulta.isFetching}>
          <RefreshCw className={consulta.isFetching ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
        </Button>
      </div>
      {visibles.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">{t(equipo.length === 0 ? "hr.informe.vacio" : "hr.informe.sinCoincidencia")}</p>
      ) : (
        <ul className="divide-y divide-border/50">
          {visibles.map(p => (
            <li key={p.persona}>
              <button className="flex w-full items-center gap-2 px-4 py-3 text-left hover:bg-foreground/[0.04] md:gap-4 md:px-5" onClick={() => setElegida(p.persona)}>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
                    {p.nombre}
                    {p.senales.length > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning"><Flag className="h-3 w-3" />{t("hr.informe.marcas", { n: p.senales.length })}</span>}
                  </span>
                  <span className="truncate text-[13px] text-muted-foreground">{p.revision && p.actividad ? hora(p.revision) + " · " + p.actividad : t("hr.informe.sinLectura")}</span>
                  <span className="text-xs text-muted-foreground sm:hidden">{t("hr.informe.ultima", { h: hora(p.ultima) })}</span>
                </span>
                <span className="hidden flex-col items-end gap-1 text-xs tabular-nums text-muted-foreground sm:flex">
                  <span>{t("hr.informe.ultima", { h: hora(p.ultima) })}</span>
                  <span>{t("hr.informe.parcial", { a: num(p.revisadas), b: num(p.capturas) })}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {persona && <Sheet open onOpenChange={open => { if (!open) { setElegida(undefined); setFoto(undefined); } }}>
        <SheetContent aria-describedby={undefined} className="w-full overflow-y-auto sm:max-w-md">
          <SheetTitle className="pr-7">{persona.nombre}</SheetTitle>
          <p className="mt-1 text-sm text-muted-foreground">{t("hr.informe.parcial", { a: num(persona.revisadas), b: num(persona.capturas) })}</p>
          <div className="my-5 space-y-2 rounded-card border border-border/60 p-4 text-sm">
            <p className="font-medium">{t("hr.informe.ultima", { h: hora(persona.ultima) })}</p>
            {persona.ruta && <Button variant="outline" className="gap-2" onClick={() => setFoto({ ruta: persona.ruta, nas: persona.nas, hora: persona.ultima })}><Monitor className="h-4 w-4" />{t("hr.informe.ver")}</Button>}
            <p className="pt-2 text-muted-foreground">{persona.revision ? t("hr.informe.lectura", { h: hora(persona.revision) }) : t("hr.informe.sinLectura")}</p>
            <p>{persona.actividad}</p>
          </div>
          <h3 className="text-sm font-semibold">{t("hr.informe.marcas", { n: persona.senales.length })}</h3>
          <p className="mb-2 mt-1 text-xs text-muted-foreground">{t("hr.informe.explicar")}</p>
          {persona.senales.map((s, i) => (
            <div key={s.hora + i} className="border-b border-border/50 py-3 text-sm">
              <p className="mb-1 text-xs font-semibold tabular-nums">{hora(s.hora)}</p>
              <p>{s.motivo ?? t("hr.informe.sinLectura")}</p>
              {s.ruta && <Button className="mt-1 gap-1.5 px-0" variant="link" onClick={() => setFoto(s)}><Monitor className="h-4 w-4" />{t("hr.informe.ver")}</Button>}
            </div>
          ))}
          <Button variant="outline" asChild className="mt-5 w-full">
            <Link to={"/hr/expediente/" + persona.persona} state={{ volverA: location.pathname + location.search }}>{t("hr.llamadas.verExpediente")}</Link>
          </Button>
          {foto && <Dialog open onOpenChange={v => { if (!v) setFoto(undefined); }}>
            <DialogContent className="w-[96vw] max-w-5xl" aria-describedby={undefined}>
              <DialogTitle>{persona.nombre} · {hora(foto.hora)}</DialogTitle>
              <Imagen foto={foto} lector={lector} />
            </DialogContent>
          </Dialog>}
        </SheetContent>
      </Sheet>}
    </section>
  );
}
