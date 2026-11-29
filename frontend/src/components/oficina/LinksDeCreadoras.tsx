import { useMemo, useState, type ReactNode } from "react";
import { FalloArgos, FranjaNumeros, VacioArgos } from "@/components/hr/PiezasArgos";
import { PANEL, RENGLONES } from "@/components/hr/PiezasPersona";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { Link as LinkRouter } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNowStrict } from "date-fns";
import { es as esLocale } from "date-fns/locale";
import { Check, Copy, Folder, FolderOpen, FolderPlus, Link2, Loader2, MessageCircle, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/hooks/useLanguage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { UserAvatar } from "@/components/UserAvatar";
import { tamano } from "@/lib/drive/formato";
import { urlDeAportar, useCopiar } from "@/components/oficina/LinkDeSubida";

// LAS CREADORAS Y SU LINK PERSONAL (Alvaro, 10/11/2026: «crear las 63 y
// pasarme la lista»). Cada creadora activa con su carpeta del Drive y su link
// personal (/aportar/<token>: sube, ve lo suyo por día, recibe «Del equipo» y
// comparte con su fotógrafo). Alvaro se lo manda: «Copiar mensaje» deja el
// texto listo y «Abrir WhatsApp» abre el chat con el mensaje escrito; nadie lo
// manda por él. Datos: RPC drive_links_de_creadoras.

export interface FilaCreadora {
  creator_id: string;
  nombre: string | null;
  artistico: string | null;
  telefono: string | null;
  carpeta_id: string | null;
  carpeta: string | null;
  raiz_id: string | null;
  raiz: string | null;
  token: string | null;
  archivos: number;
  bytes: number;
  ultimo: string | null;
  usado_at: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sinTipar = supabase as unknown as { rpc: (f: string, a?: unknown) => Promise<{ data: any; error: { message: string } | null }> };

export const nombreDeCreadora = (f: Pick<FilaCreadora, "artistico" | "nombre">) => (f.artistico?.trim() || f.nombre?.trim() || "—");

/** El chat de WhatsApp con el mensaje ya escrito (solo dígitos en el número). */
export function enlaceDeWhatsapp(telefono: string | null, texto: string): string | null {
  const digitos = (telefono ?? "").replace(/\D/g, "");
  if (digitos.length < 8) return null;
  return `https://wa.me/${digitos}?text=${encodeURIComponent(texto)}`;
}

/** Dónde se puede crear la carpeta de una que no tiene: las carpetas donde ya
 *  están las de las demás («CONTENIDO MASSIVE», «CONTENIDO PLUS»…). */
export function raicesDe(filas: FilaCreadora[]): { id: string; nombre: string }[] {
  const vistas = new Map<string, string>();
  for (const f of filas) if (f.raiz_id && f.raiz) vistas.set(f.raiz_id, f.raiz);
  return [...vistas].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export function filtrarCreadoras(filas: FilaCreadora[], q: string): FilaCreadora[] {
  const norm = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const b = norm(q.trim());
  if (!b) return filas;
  return filas.filter((f) => [f.nombre, f.artistico, f.carpeta].some((x) => norm(x).includes(b)));
}

function hace(iso: string, idioma: string): string {
  try { return formatDistanceToNowStrict(new Date(iso), { addSuffix: true, locale: idioma === "es" ? esLocale : undefined }); } catch { return "—"; }
}

export function LinksDeCreadoras() {
  const q = useQuery<FilaCreadora[]>({
    queryKey: ["drive-links-de-creadoras"],
    staleTime: 60_000,
    retry: 1,
    queryFn: async () => {
      const { data, error } = await sinTipar.rpc("drive_links_de_creadoras");
      if (error) throw new Error(error.message);
      return ((data ?? []) as FilaCreadora[]).map((f) => ({ ...f, archivos: Number(f.archivos), bytes: Number(f.bytes) }));
    },
  });
  return <LinksDeCreadorasVista filas={q.data} cargando={q.isLoading} fallo={q.isError} onReintentar={() => void q.refetch()} />;
}

/** Solo dibuja (separada para el banco visual). */
export function LinksDeCreadorasVista({ filas, cargando, fallo, onReintentar }: {
  filas: FilaCreadora[] | undefined; cargando: boolean; fallo: boolean; onReintentar: () => void;
}) {
  const { t, language } = useLanguage();
  const [busqueda, setBusqueda] = useState("");
  const [haciendo, setHaciendo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { copiado, copiar } = useCopiar();

  const todas = filas ?? [];
  const raices = useMemo(() => raicesDe(todas), [todas]);
  const vistas = useMemo(() => {
    const f = filtrarCreadoras(todas, busqueda);
    // Las que no tienen carpeta, al final.
    return [...f.filter((x) => x.carpeta_id), ...f.filter((x) => !x.carpeta_id)];
  }, [todas, busqueda]);
  const conLink = todas.filter((f) => f.token).length;
  const sinCarpeta = todas.filter((f) => !f.carpeta_id).length;

  async function hacer(id: string, accion: () => Promise<void>) {
    setHaciendo(id);
    setError(null);
    try {
      await accion();
      onReintentar();
    } catch (e) {
      setError(t("drive.creadoras.falloAccion", { m: mensajeAmigable(e) }));
    } finally {
      setHaciendo(null);
    }
  }
  const crearLink = (f: FilaCreadora) => hacer(f.creator_id, async () => {
    const { error } = await sinTipar.rpc("drive_link_personal", { _creator: f.creator_id });
    if (error) throw new Error(error.message);
  });
  const crearCarpeta = (f: FilaCreadora, raiz: string) => hacer(f.creator_id, async () => {
    const r1 = await sinTipar.rpc("drive_crear_carpeta_creadora", { _creator: f.creator_id, _dentro_de: raiz });
    if (r1.error) throw new Error(r1.error.message);
    const r2 = await sinTipar.rpc("drive_link_personal", { _creator: f.creator_id });
    if (r2.error) throw new Error(r2.error.message);
  });

  if (cargando) {
    return <div className="flex items-center justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }
  if (fallo) {
    return <FalloArgos texto={t("drive.creadoras.fallo")} boton={t("drive.links.reintentar")} onReintentar={onReintentar} />;
  }
  if (!todas.length) return <VacioArgos>{t("drive.creadoras.vacio")}</VacioArgos>;

  const mandaron = todas.filter((f) => f.archivos > 0).length;
  const numero = (n: number) => n.toLocaleString(language === "es" ? "es-CO" : "en-US");

  return (
    <TooltipProvider delayDuration={250}>
    <div className="flex flex-col gap-3">
      {/* Los números en la franja de Shift (antes fichas sueltas) y, debajo, el buscador. */}
      <FranjaNumeros
        etiqueta={t("drive.creadoras.titulo")}
        casillas={[
          { k: "total", etq: t("drive.creadoras.fichaTotal"), valor: numero(todas.length) },
          { k: "link", etq: t("drive.creadoras.fichaConLink"), valor: numero(conLink) },
          { k: "mandaron", etq: t("drive.creadoras.fichaMandaron"), valor: numero(mandaron) },
          // El aviso sigue saliendo solo si hay alguna sin carpeta, con el puntito ámbar.
          ...(sinCarpeta > 0 ? [{ k: "sin", etq: t("drive.creadoras.fichaSinCarpeta"), valor: numero(sinCarpeta), punto: "bg-warning" }] : []),
        ]}
      />
      <div className="relative min-w-0 sm:max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder={t("drive.creadoras.buscar")}
          aria-label={t("drive.creadoras.buscar")} className="h-9 rounded-full border-border/50 bg-transparent pl-9 shadow-none" />
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}

      {vistas.length === 0 ? (
        <VacioArgos>{t("drive.links.sinResultados", { q: busqueda })}</VacioArgos>
      ) : (
        <ul className={`${PANEL} ${RENGLONES}`}>
          {vistas.map((f) => {
            const nombre = nombreDeCreadora(f);
            const url = f.token ? urlDeAportar(f.token) : null;
            const mensaje = url ? t("drive.creadoras.mensaje", { n: nombre, url }) : "";
            const wa = url ? enlaceDeWhatsapp(f.telefono, mensaje) : null;
            const ocupada = haciendo === f.creator_id;
            const sinCarpetaAun = !f.carpeta_id;
            return (
              <li key={f.creator_id}
                className="grid gap-3 px-3 py-2.5 transition-colors hover:bg-foreground/[0.03] sm:grid-cols-[minmax(0,1fr)_minmax(0,13rem)_15.5rem] sm:items-center sm:gap-4 sm:px-4">
                {/* Quién: avatar + nombre + dónde está su carpeta. */}
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar name={nombre} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold min-[1000px]:whitespace-normal min-[1000px]:[overflow-wrap:anywhere]">{nombre}</p>
                    <p className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                      <Folder className="h-3 w-3 shrink-0 opacity-70" />
                      <span className="truncate min-[1000px]:whitespace-normal min-[1000px]:[overflow-wrap:anywhere]">{f.carpeta ? (f.raiz ? `${f.raiz} › ${f.carpeta}` : f.carpeta) : t("drive.creadoras.sinCarpeta")}</span>
                    </p>
                  </div>
                </div>

                {/* Qué ha pasado con su link. */}
                {!sinCarpetaAun && (
                  <div className="min-w-0 pl-11 text-xs sm:pl-0">
                    <p className={f.archivos > 0 ? "font-medium tabular-nums" : "text-muted-foreground"}>
                      {f.archivos > 0
                        ? t("drive.links.recibido", { n: numero(f.archivos), tam: tamano(f.bytes) })
                        : t("drive.creadoras.nadaAun")}
                    </p>
                    {f.token && (
                      <p className="mt-0.5 flex items-center gap-1.5 text-muted-foreground">
                        <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${f.usado_at ? "bg-success" : "bg-muted-foreground/40"}`} />
                        <span className="truncate">{f.usado_at ? t("drive.creadoras.abierto", { hace: hace(f.usado_at, language) }) : t("drive.creadoras.nuncaAbierto")}</span>
                      </p>
                    )}
                  </div>
                )}

                {/* Acciones: UNA con texto (la principal) y el resto en íconos,
                    en una columna de ancho fijo para que todas las filas
                    queden alineadas tengan o no WhatsApp. */}
                <div className={`flex flex-wrap items-center gap-1.5 pl-11 sm:flex-nowrap sm:justify-end sm:pl-0 ${sinCarpetaAun ? "sm:col-span-2 sm:flex-wrap" : ""}`}>
                  {url ? (
                    <>
                      {wa ? (
                        <Button size="sm" variant="outline" asChild className="h-8 rounded-full px-3">
                          <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={t("drive.creadoras.whatsapp")}>
                            <MessageCircle className="mr-1.5 h-3.5 w-3.5" />{t("drive.creadoras.whatsappCorto")}
                          </a>
                        </Button>
                      ) : (
                        <Button size="sm" variant="outline" className="h-8 rounded-full px-3" onClick={() => void copiar(mensaje)}>
                          {copiado === mensaje ? <Check className="mr-1.5 h-3.5 w-3.5" /> : <Copy className="mr-1.5 h-3.5 w-3.5" />}
                          {t(copiado === mensaje ? "drive.creadoras.mensajeCopiado" : "drive.creadoras.copiarMensaje")}
                        </Button>
                      )}
                      {wa && (
                        <Icono etiqueta={t(copiado === mensaje ? "drive.creadoras.mensajeCopiado" : "drive.creadoras.copiarMensaje")}
                          onClick={() => void copiar(mensaje)}>
                          {copiado === mensaje ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
                        </Icono>
                      )}
                      <Icono etiqueta={t(copiado === url ? "drive.links.copiado" : "drive.creadoras.copiarLink")} onClick={() => void copiar(url)}>
                        {copiado === url ? <Check className="h-4 w-4 text-success" /> : <Link2 className="h-4 w-4" />}
                      </Icono>
                    </>
                  ) : f.carpeta_id ? (
                    <Button size="sm" className="h-8 rounded-full px-3" onClick={() => void crearLink(f)} disabled={ocupada}>
                      {ocupada ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Link2 className="mr-1.5 h-3.5 w-3.5" />}
                      {t("drive.creadoras.crearLink")}
                    </Button>
                  ) : (
                    raices.map((r) => (
                      <Button key={r.id} size="sm" variant="outline" className="h-auto min-h-8 max-w-full whitespace-normal rounded-full px-3 py-1 text-left" onClick={() => void crearCarpeta(f, r.id)} disabled={ocupada}>
                        {ocupada ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <FolderPlus className="mr-1.5 h-3.5 w-3.5" />}
                        {t("drive.creadoras.crearEn", { c: r.nombre })}
                      </Button>
                    ))
                  )}
                  {f.carpeta_id && (
                    <Icono etiqueta={t("drive.links.abrir")} a={`/oficina/drive?carpeta=${f.carpeta_id}`}>
                      <FolderOpen className="h-4 w-4" />
                    </Icono>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
    </TooltipProvider>
  );
}

/** Botón de solo ícono, con su nombre para el lector de pantalla y el tooltip. */
function Icono({ etiqueta, onClick, a, children }: { etiqueta: string; onClick?: () => void; a?: string; children: ReactNode }) {
  const clase = "h-8 w-8 rounded-full text-muted-foreground hover:text-foreground";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {a ? (
          <Button size="icon" variant="ghost" asChild className={clase}>
            <LinkRouter to={a} aria-label={etiqueta}>{children}</LinkRouter>
          </Button>
        ) : (
          <Button size="icon" variant="ghost" className={clase} onClick={onClick} aria-label={etiqueta}>{children}</Button>
        )}
      </TooltipTrigger>
      <TooltipContent>{etiqueta}</TooltipContent>
    </Tooltip>
  );
}
