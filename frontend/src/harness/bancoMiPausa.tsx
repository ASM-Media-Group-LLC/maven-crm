// Banco de pruebas: la pantalla de pausa de la persona, plana como Cowork (02/12/2026).
// /harness.html?ver=mi-pausa[&tema=claro]
import { useLanguage } from "@/hooks/useLanguage";
import MiPausa from "@/pages/cowork/MiPausa";

export default function BancoMiPausa() {
  const { t } = useLanguage();
  const casos = [
    { kind: "almuerzo" as const, segundos: 53 * 60 + 12, restanteSeg: 6 * 60 + 48 },
    { kind: "almuerzo" as const, segundos: 22 * 60, restanteSeg: 38 * 60 },
    { kind: "bano" as const, segundos: 13 * 60 + 5, restanteSeg: -(3 * 60 + 5) },
  ];
  return (
    <div className="grid min-h-screen grid-cols-1 gap-4 bg-muted p-4 md:grid-cols-3">
      {casos.map((c, i) => (
        <div key={i} className="relative h-[28rem] overflow-hidden rounded-card border border-border">
          <MiPausa {...c} horaDesde="1:10 p. m." onVolver={() => {}} t={t} />
        </div>
      ))}
    </div>
  );
}
