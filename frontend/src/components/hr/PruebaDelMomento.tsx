import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { urlsDeNas, urlsDelBuzon } from "@/hooks/useMonitorEventos";
import type { CapturaDia } from "@/hooks/useExpedienteEmpleado";
import { horaBogota } from "@/lib/llegadas";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

// LA PRUEBA DE UN MOMENTO (Alvaro, 27/11/2026: «quiero ver qué pasó»): los
// pantallazos de pantalla y cámara más cercanos a ese rato del día. Se firman
// solo al abrir la línea (no antes), igual que la tira del expediente: los del
// NAS por la edge argos-foto, los del buzón con Supabase.

const clave = (c: CapturaDia) => (c.enNas ? c.nasPath : c.path);
const MARGEN = 2 * 60_000;

/** Las capturas del rato [desde, hasta] (con 2 min de margen); si no hay, la más
 *  cercana de cada tipo en los 10 min alrededor. Máximo 2 pares. */
export function capturasDelRato(capturas: CapturaDia[], ini: number, fin: number): CapturaDia[] {
  const ms = (c: CapturaDia) => Date.parse(c.createdAt);
  const dentro = capturas.filter((c) => ms(c) >= ini - MARGEN && ms(c) <= fin + MARGEN);
  const elegir = (tipo: CapturaDia["tipo"]) => {
    const xs = dentro.filter((c) => c.tipo === tipo).sort((a, b) => ms(a) - ms(b));
    if (xs.length) return [xs[0], xs[xs.length - 1]].filter((c, i, a) => a.indexOf(c) === i);
    const cerca = capturas.filter((c) => c.tipo === tipo && Math.abs(ms(c) - ini) <= 10 * 60_000)
      .sort((a, b) => Math.abs(ms(a) - ini) - Math.abs(ms(b) - ini));
    return cerca.slice(0, 1);
  };
  return [...elegir("pantalla"), ...elegir("camara")];
}

export function PruebaDelMomento({ capturas, desde, hasta }: { capturas: CapturaDia[]; desde: number; hasta: number }) {
  const { t } = useLanguage();
  const fotos = useMemo(() => capturasDelRato(capturas, desde, hasta), [capturas, desde, hasta]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [cargando, setCargando] = useState(fotos.length > 0);
  useEffect(() => {
    let vivo = true;
    const nas = fotos.filter((c) => c.enNas && c.nasPath).map((c) => c.nasPath!);
    const buzon = fotos.filter((c) => !c.enNas).map((c) => c.path);
    if (!nas.length && !buzon.length) { setCargando(false); return; }
    void Promise.all([urlsDeNas(nas), urlsDelBuzon(buzon)]).then(([a, b]) => {
      if (vivo) { setUrls({ ...a, ...b }); setCargando(false); }
    });
    return () => { vivo = false; };
  }, [fotos]);

  if (!fotos.length) return <p className="text-xs text-muted-foreground">{t("hr.paso.sinFoto")}</p>;
  if (cargando) return <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />;
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {fotos.map((c) => {
        const u = clave(c) ? urls[clave(c)!] : undefined;
        return (
          <a key={c.id} href={u} target="_blank" rel="noopener noreferrer"
            className="group relative block overflow-hidden rounded-lg border border-border/50 bg-black/40">
            {u ? <img src={u} alt="" loading="lazy" className="aspect-video w-full object-cover transition group-hover:opacity-90" />
              : <div className="flex aspect-video items-center justify-center text-[10px] text-muted-foreground">{t("hr.paso.sinFoto")}</div>}
            <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white">
              {t(c.tipo === "pantalla" ? "hr.paso.pantalla" : "hr.paso.camara")} · {horaBogota(c.createdAt)}
            </span>
          </a>
        );
      })}
    </div>
  );
}

// LA FOTO DE PRUEBA EN EL RENGLÓN (Alvaro, 07/12/2026: «si el sistema puede tomar foto de
// prueba, ahí estaríamos en otro nivel»): en cada renglón de cámara, la foto de cuando
// dejó de verlo y la de cuando volvió. Son las mismas fotos que Argos ya toma (no se
// toma ninguna nueva); se agrandan al tocarlas.
const ms = (c: CapturaDia) => Date.parse(c.createdAt);
const entre = (x: number, a: number, b: number) => !(a > x) && !(x > b);

/** La foto de cámara «al momento» (la primera del rato; mejor una donde no se le ve la
 *  cara) y la de «al volver» (la primera después; mejor una donde sí se le ve). */
export function fotosDeCamara(capturas: CapturaDia[], desde: number, hasta: number | null): { momento: CapturaDia | null; volver: CapturaDia | null } {
  const cam = capturas.filter((c) => c.tipo === "camara").sort((a, b) => ms(a) - ms(b));
  const tope = hasta ?? desde + 5 * 60_000;
  const delRato = cam.filter((c) => entre(ms(c), desde - 90_000, Math.max(tope - 5_000, desde + 1) - 1));
  const momento = delRato.find((c) => c.caraVisible === false) ?? delRato.find((c) => ms(c) >= desde - 30_000) ?? null;
  if (hasta == null) return { momento, volver: null };
  const despues = cam.filter((c) => entre(ms(c), hasta - 5_000, hasta + 3 * 60_000) && c.id !== momento?.id);
  const volver = despues.find((c) => c.caraVisible === true) ?? despues[0] ?? null;
  return { momento, volver };
}

export function FotosDeCamara({ capturas, desde, hasta, cargando = false }: { capturas: CapturaDia[]; desde: number; hasta: number | null; cargando?: boolean }) {
  const { t } = useLanguage();
  const { momento, volver } = useMemo(() => fotosDeCamara(capturas, desde, hasta), [capturas, desde, hasta]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [grande, setGrande] = useState<{ url: string; pie: string } | null>(null);
  useEffect(() => {
    let vivo = true;
    const fotos = [momento, volver].filter((c): c is CapturaDia => !!c);
    const nas = fotos.filter((c) => c.enNas && c.nasPath).map((c) => c.nasPath!);
    const buzon = fotos.filter((c) => !c.enNas).map((c) => c.path);
    if (!nas.length && !buzon.length) return;
    void Promise.all([urlsDeNas(nas), urlsDelBuzon(buzon)]).then(([a, b]) => { if (vivo) setUrls({ ...a, ...b }); });
    return () => { vivo = false; };
  }, [momento, volver]);

  // MÁS LIMPIO (Alvaro, 08/12/2026: «no me gustó cómo se mira lo de la cámara»): la hora va
  // sobre la foto, entre las dos una flecha (se fue → volvió), y si no hay foto del momento
  // no se pone un cuadro vacío: solo la que hay.
  const CAJA = "relative block h-[5.5rem] w-40 shrink-0 overflow-hidden rounded-lg bg-foreground/[0.06]";
  if (cargando) return <div className={`${CAJA} flex items-center justify-center`}><Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" /></div>;
  // Sin ninguna foto (un corte de 4 segundos, por ejemplo) no se dice nada: una línea
  // «no hay fotos» en cada renglón solo ensucia la lista.
  if (!momento && !volver) return null;
  const una = (c: CapturaDia | null, etq: string) => {
    if (!c) return null;
    const u = clave(c) ? urls[clave(c)!] : undefined;
    const pie = `${etq} · ${horaBogota(c.createdAt)}`;
    const rotulo = <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 to-transparent px-1.5 pb-1 pt-3 text-left text-[10px] font-medium tabular-nums text-white">{pie}</span>;
    return u ? (
      <button key={c.id} type="button" aria-label={`${t("hr.paso.foto.agrandar")}: ${pie}`} onClick={() => setGrande({ url: u, pie })}
        className={`${CAJA} group/foto focus-visible:outline focus-visible:outline-2 focus-visible:outline-foreground`}>
        <img src={u} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover/foto:scale-105" />
        {rotulo}
      </button>
    ) : (
      <div key={c.id} className={`${CAJA} flex items-center justify-center`}><Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" /></div>
    );
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {una(momento, t("hr.paso.foto.momento"))}
      {momento && volver && <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" aria-hidden />}
      {una(volver, t("hr.paso.foto.volver"))}
      <Dialog open={!!grande} onOpenChange={(o) => { if (!o) setGrande(null); }}>
        <DialogContent className="max-w-3xl p-3">
          <DialogTitle className="px-1 text-sm font-medium">{grande?.pie}</DialogTitle>
          {grande && <img src={grande.url} alt="" className="max-h-[75vh] w-full rounded-md object-contain" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
