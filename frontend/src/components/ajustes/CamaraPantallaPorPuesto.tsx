import { type ReactNode, useState } from "react";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { Building2, Eye, Globe, Hourglass, Loader2, Lock, Monitor, Video } from "lucide-react";
import { CAMPO_NUMERO, CargandoAjuste, FalloAjuste, PANEL, PanelLista, TarjetaAjuste, TituloTramo } from "@/components/ajustes/PiezasAjustes";
import { TONO_CHIP } from "@/components/hr/PiezasPersona";
import { minutosValidos, useGraciaEmpresa, useGuardarGracia } from "@/hooks/useGraciaEmpresa";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/hooks/useLanguage";
import { haceCuanto } from "@/lib/conexionEquipo/resumen";
import { cn } from "@/lib/utils";
import {
  type CambioExigencias, type MotivoBloqueo, type PuestoExigencias,
  cambiosDe, useExigenciasPorPuesto, useGuardarExigencias, useGuardarDebeCowork, useGuardarSoloNavegador, usePosicionesModoDeTrabajo,
} from "@/hooks/useExigencias";

// CÁMARA Y PANTALLA POR PUESTO (Alvaro, 19/11/2026). Cada puesto pide cámara y
// pantalla por separado; Argos funciona con al menos una de las dos (sin
// ninguna no hay Argos, aunque la persona comparta por su cuenta). Cada cambio avisa a la gente del puesto, a sus jefes y a
// RR. HH. y manda un correo al dueño, los admins y RR. HH.: por eso se confirma
// antes de guardar.

type Cosa = "camara" | "pantalla";
interface Pendiente { puesto: PuestoExigencias; cosa: Cosa; valor: boolean }

const MOTIVO = {
  sin_funcion: "settings.exig.motivo.sinFuncion",
  dueno: "settings.exig.motivo.dueno",
  admin: "settings.exig.motivo.admin",
  propio: "settings.exig.motivo.propio",
} as const satisfies Record<Exclude<MotivoBloqueo, null>, string>;

const CONFIRMAR = {
  camara: { pide: "settings.exig.confirmar.camara.pide", quita: "settings.exig.confirmar.camara.quita" },
  pantalla: { pide: "settings.exig.confirmar.pantalla.pide", quita: "settings.exig.confirmar.pantalla.quita" },
} as const;

function Interruptor({ puesto, cosa, onPedir }: { puesto: PuestoExigencias; cosa: Cosa; onPedir: (p: Pendiente) => void }) {
  const { t } = useLanguage();
  const valor = cosa === "camara" ? puesto.pide_camara : puesto.pide_pantalla;
  const Icono = cosa === "camara" ? Video : Monitor;
  const etiqueta = t(cosa === "camara" ? "settings.exig.camara" : "settings.exig.pantalla");
  return (
    <label className={cn("flex items-center gap-2 text-xs max-sm:w-full", puesto.puede_cambiar ? "text-foreground" : "text-muted-foreground")}>
      <Icono className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <span className="w-16 max-sm:flex-1">{etiqueta}</span>
      <Switch
        checked={valor}
        disabled={!puesto.puede_cambiar}
        onCheckedChange={(v) => onPedir({ puesto, cosa, valor: v })}
        aria-label={t("settings.exig.aria", { cosa: etiqueta, puesto: puesto.nombre })}
      />
    </label>
  );
}

/** «Debe estar en Cowork» (Alvaro, 27/11/2026): quien lo tiene apagado no va
 *  a Cowork, Argos no lo marca «fuera de Cowork» y no se le exige la app. */
function InterruptorCowork({ puesto, valor }: { puesto: PuestoExigencias; valor: boolean | undefined }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const guardar = useGuardarDebeCowork();
  const etiqueta = t("settings.exig.debeCowork");
  if (valor === undefined) return null;
  return (
    <label className={cn("flex items-center gap-2 text-xs max-sm:w-full", puesto.puede_cambiar ? "text-foreground" : "text-muted-foreground")} title={t("settings.exig.debeCoworkAyuda")}>
      <Building2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <span className="whitespace-nowrap max-sm:flex-1">{etiqueta}</span>
      <Switch
        checked={valor}
        disabled={!puesto.puede_cambiar || guardar.isPending}
        onCheckedChange={(v) => guardar.mutate({ posicion: puesto.id, valor: v }, {
          onError: (e) => toast({ title: t("settings.exig.debeCoworkError"), description: mensajeAmigable(e), variant: "destructive" }),
        })}
        aria-label={t("settings.exig.aria", { cosa: etiqueta, puesto: puesto.nombre })}
      />
    </label>
  );
}

/** «Solo navegador» (Alvaro, 26/11/2026): esa gente no necesita la app de
 *  Maven. No avisa a nadie ni manda correo: se guarda al tocarlo. */
function InterruptorNavegador({ puesto, valor }: { puesto: PuestoExigencias; valor: boolean | undefined }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const guardar = useGuardarSoloNavegador();
  const etiqueta = t("settings.exig.soloNavegador");
  if (valor === undefined) return null;
  return (
    <label className={cn("flex items-center gap-2 text-xs max-sm:w-full", puesto.puede_cambiar ? "text-foreground" : "text-muted-foreground")} title={t("settings.exig.soloNavegadorAyuda")}>
      <Globe className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <span className="whitespace-nowrap max-sm:flex-1">{etiqueta}</span>
      <Switch
        checked={valor}
        disabled={!puesto.puede_cambiar || guardar.isPending}
        onCheckedChange={(v) => guardar.mutate({ posicion: puesto.id, valor: v }, {
          onError: (e) => toast({ title: t("settings.exig.soloNavegadorError"), description: mensajeAmigable(e), variant: "destructive" }),
        })}
        aria-label={t("settings.exig.aria", { cosa: etiqueta, puesto: puesto.nombre })}
      />
    </label>
  );
}

function Confirmar({ p, onCancelar }: { p: Pendiente; onCancelar: () => void }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const guardar = useGuardarExigencias();
  const camara = p.cosa === "camara" ? p.valor : p.puesto.pide_camara;
  const pantalla = p.cosa === "pantalla" ? p.valor : p.puesto.pide_pantalla;
  const clave = CONFIRMAR[p.cosa][p.valor ? "pide" : "quita"];
  const enviar = () => guardar.mutate(
    { posicion: p.puesto.id, camara, pantalla },
    {
      onSuccess: () => { toast({ title: t("settings.exig.guardado") }); onCancelar(); },
      onError: (e) => toast({ title: t("settings.exig.noSeGuardo"), description: mensajeAmigable(e), variant: "destructive" }),
    },
  );
  // Argos funciona con al menos una: entra o sale solo si cambia eso.
  const argosAntes = p.puesto.pide_camara || p.puesto.pide_pantalla;
  const argosDespues = camara || pantalla;
  const lineaArgos = argosAntes === argosDespues ? null : argosDespues ? t("settings.exig.argosEntra") : t("settings.exig.argosSale");
  const textoBoton = guardar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : t("settings.exig.confirmarBoton");
  return (
    <div className="mt-3 flex flex-col gap-3 rounded-panel border border-primary/30 bg-primary/5 p-3 text-sm sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="font-medium text-foreground">{t(clave, { puesto: p.puesto.nombre })}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {lineaArgos}{" "}
          {t("settings.exig.avisa", { n: p.puesto.personas })}
        </p>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button variant="outline" size="sm" className="h-9 rounded-full px-4" onClick={onCancelar} disabled={guardar.isPending}>{t("settings.exig.cancelar")}</Button>
        <Button size="sm" className="h-9 rounded-full px-4" onClick={enviar} disabled={guardar.isPending}>{textoBoton}</Button>
      </div>
    </div>
  );
}

function LineaCambio({ c }: { c: CambioExigencias }) {
  const { t, language } = useLanguage();
  const { quita, pide } = cambiosDe(c);
  const cosas = (l: Cosa[]) => l.map((x) => t(x === "camara" ? "settings.exig.laCamara" : "settings.exig.laPantalla")).join(t("settings.exig.y"));
  const partes: string[] = [];
  if (quita.length) partes.push(t("settings.exig.hist.quito", { cosas: cosas(quita) }));
  if (pide.length) partes.push(t("settings.exig.hist.pidio", { cosas: cosas(pide) }));
  const accion = partes.join(t("settings.exig.y"));
  const frase = c.tipo === "puesto"
    ? t("settings.exig.hist.puesto", { actor: c.actor, accion, puesto: c.puesto ?? "" })
    : t("settings.exig.hist.persona", { actor: c.actor, persona: c.persona ?? "", destino: c.puesto_despues ?? "" });
  return (
    <li className="flex items-start justify-between gap-3 px-4 py-2.5 text-xs">
      <span className="min-w-0 text-foreground">{frase}</span>
      <span className="shrink-0 tabular-nums text-muted-foreground">{haceCuanto(c.created_at, language)}</span>
    </li>
  );
}

/** Minutos de gracia (27/11/2026): un campo que guarda al salir o con Enter. */
function CampoGracia({ posicion, valor, porDefecto, puede, etiqueta }: { posicion: string | null; valor: number | null; porDefecto: number; puede: boolean; etiqueta: string }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const guardar = useGuardarGracia();
  const [texto, setTexto] = useState(valor == null ? "" : String(valor));
  const enviar = () => {
    const v = minutosValidos(texto, posicion != null);
    if (v === "mal") { toast({ title: t("settings.gracia.mal"), variant: "destructive" }); return; }
    if (v === valor) return;
    guardar.mutate({ posicion, minutos: v }, {
      onSuccess: () => toast({ title: t("settings.gracia.guardado") }),
      onError: (e) => toast({ title: t("settings.gracia.fallo"), description: mensajeAmigable(e), variant: "destructive" }),
    });
  };
  return (
    <label className={cn("flex items-center gap-2 text-xs max-sm:w-full", puede ? "text-foreground" : "text-muted-foreground")}>
      <Hourglass className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <span className="whitespace-nowrap max-sm:flex-1">{etiqueta}</span>
      <input
        value={texto}
        disabled={!puede || guardar.isPending}
        inputMode="numeric"
        placeholder={String(porDefecto)}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={enviar}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        className={`${CAMPO_NUMERO} w-14`}
        aria-label={etiqueta}
      />
      <span className="text-muted-foreground">{t("settings.gracia.min")}</span>
    </label>
  );
}

/** En la ficha de una Posición (30/11/2026) va solo esa: sin la gracia de toda la
 *  empresa y con sus últimos cambios. Sin «posicion», la lista de todas. */
export function CamaraPantallaPorPuesto({ posicion }: { posicion?: string } = {}) {
  const { t } = useLanguage();
  const q = useExigenciasPorPuesto();
  const modo = usePosicionesModoDeTrabajo();
  const gracia = useGraciaEmpresa();
  const [pendiente, setPendiente] = useState<Pendiente | null>(null);

  const nombre = posicion ? q.data?.puestos.find((p) => p.id === posicion)?.nombre : null;
  const cambios = (q.data?.cambios ?? []).filter((c) => !posicion || c.puesto === nombre || c.puesto_despues === nombre);
  let cuerpo: ReactNode;
  if (q.isLoading) {
    cuerpo = <CargandoAjuste />;
  } else if (q.isError || !q.data) {
    cuerpo = (
      <FalloAjuste texto={t("settings.exig.error")} boton={t("settings.exig.reintentar")} onReintentar={() => void q.refetch()} />
    );
  } else {
    cuerpo = (
      <>
        <PanelLista>
          {q.data.puestos.filter((p) => !posicion || p.id === posicion).map((p) => (
            <li key={p.id} className="px-4 py-3.5">
              <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">{p.nombre}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                    <span className="tabular-nums">{t("settings.exig.personas", { n: p.personas })}</span>
                    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5",
                      p.pide_camara || p.pide_pantalla ? TONO_CHIP.verde : TONO_CHIP.neutro)}>
                      <Eye className="h-3 w-3" />{p.pide_camara || p.pide_pantalla ? t("settings.exig.conArgos") : t("settings.exig.sinArgos")}
                    </span>
                    {p.motivo && p.motivo !== "sin_funcion" && (
                      <span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" />{t(MOTIVO[p.motivo])}</span>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
                  <Interruptor puesto={p} cosa="camara" onPedir={setPendiente} />
                  <Interruptor puesto={p} cosa="pantalla" onPedir={setPendiente} />
                  <InterruptorCowork puesto={p} valor={modo.data?.[p.id]?.debeCowork} />
                  <InterruptorNavegador puesto={p} valor={modo.data?.[p.id]?.soloNavegador} />
                  {gracia.data && (p.pide_camara || p.pide_pantalla) && (
                    <CampoGracia
                      key={`${p.id}-${gracia.data.puestos[p.id] ?? ""}`}
                      posicion={p.id}
                      valor={gracia.data.puestos[p.id] ?? null}
                      porDefecto={gracia.data.minutos}
                      puede={p.puede_cambiar}
                      etiqueta={t("settings.gracia.puesto")}
                    />
                  )}
                </div>
              </div>
              {pendiente?.puesto.id === p.id && <Confirmar p={pendiente} onCancelar={() => setPendiente(null)} />}
            </li>
          ))}
        </PanelLista>
        {cambios.length > 0 && (
          <>
            <TituloTramo>{t("settings.exig.ultimos")}</TituloTramo>
            <PanelLista>{cambios.map((c) => <LineaCambio key={c.id} c={c} />)}</PanelLista>
          </>
        )}
      </>
    );
  }

  const soloVer = !!q.data && q.data.puestos.every((p) => !p.puede_cambiar);
  return (
    <TarjetaAjuste icono={<Video />} titulo={t("settings.exig.titulo")} sub={soloVer ? t("settings.exig.subVer") : t("settings.exig.sub")}>
      {/* La gracia de toda la empresa (27/11/2026): minutos por turno sin cámara o
          sin pantalla; cada puesto puede tener otro (vacío = este). */}
      {gracia.data && !posicion && (
        <div className={`${PANEL} flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between`}>
          <p className="text-xs text-muted-foreground">{t("settings.gracia.explica")}</p>
          <CampoGracia
            key={`empresa-${gracia.data.minutos}`}
            posicion={null}
            valor={gracia.data.minutos}
            porDefecto={10}
            puede={gracia.data.puede_cambiar}
            etiqueta={t("settings.gracia.empresa")}
          />
        </div>
      )}
      {cuerpo}
    </TarjetaAjuste>
  );
}
