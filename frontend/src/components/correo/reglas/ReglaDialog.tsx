import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useLanguage } from "@/hooks/useLanguage";
import { arbolDeEtiquetas, useEtiquetas } from "@/hooks/useEtiquetasCorreo";
import { useGuardarRegla, type ReglaDeCorreo, type ReglaEditable } from "@/hooks/useReglasCorreo";
import { AVISOS_MAVEN, PRINCIPAL, mismaPestana, nombreDePestana } from "@/lib/correo/pestanas";

const NO_CAMBIAR = "__no_cambiar__";
const NUEVA = "__nueva__";
const SIN_ETIQUETA = "__ninguna__";

/** «Crear una regla», como el «Filtrar mensajes como este» de Gmail.
 *
 *  Arriba, qué correos toma (las tres condiciones son «contiene»); abajo, qué
 *  hace con ellos (a qué pestaña van y/o qué etiqueta reciben). La regla es de
 *  la persona: la base la aplica sola a cada correo que le llegue. */
export default function ReglaDialog({ regla, inicial, pestanasPropias, onCerrar }: {
  /** Con regla = editar. */
  regla?: ReglaDeCorreo;
  /** Lo que se propone al abrir desde un correo («los de este remitente…»). */
  inicial?: Partial<ReglaEditable>;
  /** Las pestañas propias que la persona ya tiene, para elegirlas de la lista. */
  pestanasPropias: string[];
  onCerrar: () => void;
}) {
  const { t } = useLanguage();
  const etiquetas = useEtiquetas();
  const nodos = useMemo(() => arbolDeEtiquetas(etiquetas.data ?? []), [etiquetas.data]);
  const { guardar } = useGuardarRegla();

  const base = regla ?? inicial ?? {};
  const [de, setDe] = useState(base.de ?? "");
  const [asunto, setAsunto] = useState(base.asunto ?? "");
  const [contiene, setContiene] = useState(base.contiene ?? "");
  const categoriaInicial = base.categoria ?? null;
  const esPropia = !!categoriaInicial && categoriaInicial !== PRINCIPAL && categoriaInicial !== AVISOS_MAVEN;
  const [pestana, setPestana] = useState<string>(
    categoriaInicial === null ? (regla ? NO_CAMBIAR : NUEVA)
      : esPropia ? (pestanasPropias.find((p) => mismaPestana(p, categoriaInicial)) ?? NUEVA)
      : categoriaInicial,
  );
  const [nueva, setNueva] = useState(esPropia && !pestanasPropias.some((p) => mismaPestana(p, categoriaInicial!)) ? categoriaInicial! : "");
  const [labelId, setLabelId] = useState<string>(base.labelId ?? SIN_ETIQUETA);
  const [aplicar, setAplicar] = useState(true);

  const hayCondicion = !!(de.trim() || asunto.trim() || contiene.trim());
  const nombreNueva = pestana === NUEVA ? nombreDePestana(nueva) : null;
  const categoria = pestana === NO_CAMBIAR ? null : pestana === NUEVA ? nombreNueva : pestana;
  const etiqueta = labelId === SIN_ETIQUETA ? null : labelId;
  const hayAccion = categoria !== null || etiqueta !== null;
  const falta = !hayCondicion ? t("mail.rules.needCondition")
    : pestana === NUEVA && !nombreNueva ? t("mail.rules.needTabName")
    : !hayAccion ? t("mail.rules.needAction")
    : null;

  const alGuardar = async () => {
    if (falta) return;
    try {
      await guardar.mutateAsync({
        id: regla?.id,
        regla: { de, asunto, contiene, categoria, labelId: etiqueta, activa: regla?.activa ?? true },
        aplicarALoQueYaLlego: aplicar,
      });
      toast.success(t(regla ? "mail.rules.saved" : "mail.rules.created"));
      onCerrar();
    } catch {
      toast.error(t("mail.rules.saveError"));
    }
  };

  const campo = (id: string, etq: string, valor: string, poner: (v: string) => void, ejemplo: string) => (
    <label htmlFor={id} className="grid gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{etq}</span>
      <Input id={id} value={valor} onChange={(e) => poner(e.target.value)} placeholder={ejemplo} maxLength={200} />
    </label>
  );

  return (
    <Dialog open onOpenChange={(v) => { if (!v) onCerrar(); }}>
      <DialogContent className="max-w-md" data-testid="regla-dialog">
        <DialogHeader>
          <DialogTitle>{t(regla ? "mail.rules.editTitle" : "mail.rules.newTitle")}</DialogTitle>
          <DialogDescription>{t("mail.rules.newSub")}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3">
          <p className="text-sm font-medium text-foreground">{t("mail.rules.when")}</p>
          {campo("regla-de", t("mail.rules.from"), de, setDe, t("mail.rules.fromEx"))}
          {campo("regla-asunto", t("mail.rules.subject"), asunto, setAsunto, t("mail.rules.subjectEx"))}
          {campo("regla-contiene", t("mail.rules.words"), contiene, setContiene, t("mail.rules.wordsEx"))}

          <p className="mt-2 text-sm font-medium text-foreground">{t("mail.rules.then")}</p>
          <div className="grid gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">{t("mail.rules.tab")}</span>
            <Select value={pestana} onValueChange={setPestana}>
              <SelectTrigger aria-label={t("mail.rules.tab")}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_CAMBIAR}>{t("mail.rules.tab.keep")}</SelectItem>
                <SelectItem value={PRINCIPAL}>{t("mail.rules.tab.principal")}</SelectItem>
                <SelectItem value={AVISOS_MAVEN}>{t("mail.tabs.maven")}</SelectItem>
                {pestanasPropias.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                <SelectItem value={NUEVA}>{t("mail.rules.tab.new")}</SelectItem>
              </SelectContent>
            </Select>
            {pestana === NUEVA && (
              <Input
                value={nueva}
                onChange={(e) => setNueva(e.target.value)}
                placeholder={t("mail.rules.tab.newEx")}
                aria-label={t("mail.rules.tab.newName")}
                maxLength={40}
                autoFocus
              />
            )}
          </div>
          <div className="grid gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">{t("mail.rules.label")}</span>
            <Select value={labelId} onValueChange={setLabelId}>
              <SelectTrigger aria-label={t("mail.rules.label")}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={SIN_ETIQUETA}>{t("mail.rules.label.none")}</SelectItem>
                {nodos.map((n) => <SelectItem key={n.etiqueta.id} value={n.etiqueta.id}>{n.ruta}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <label className="mt-1 flex items-center gap-2 text-sm text-foreground">
            <Checkbox checked={aplicar} onCheckedChange={(v) => setAplicar(v === true)} />
            {t("mail.rules.applyOld")}
          </label>
          {falta && <p className="text-xs text-muted-foreground">{falta}</p>}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onCerrar}>{t("common.cancel")}</Button>
          <Button onClick={() => void alGuardar()} disabled={!!falta || guardar.isPending} className="gap-2">
            {guardar.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {t(regla ? "common.save" : "mail.rules.create")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
