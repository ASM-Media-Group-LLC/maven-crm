// Banco de las tablas en el teléfono (03/12/2026): la <Table> compartida y un
// <table class="tabla-movil"> crudo, con las columnas marcadas «titulo · linea ·
// oculto». /harness.html?ver=tablas (mirar a 390 px y en escritorio).
import { useEffect } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { instalarTablasMovil } from "@/lib/tablasMovil";

const FILAS = [
  { id: "1", nombre: "Fabiana Durán", codigo: "E-014", tipo: "Vacaciones", desde: "08 dic", hasta: "12 dic 2026", dias: 5, motivo: "Viaje familiar", estado: "Aprobada" },
  { id: "2", nombre: "Daniel Ospina", codigo: "E-022", tipo: "Personal", desde: "15 dic", hasta: "15 dic 2026", dias: 1, motivo: "Cita médica", estado: "Pendiente" },
  { id: "3", nombre: "Alexandra Giraldo", codigo: "E-031", tipo: "Vacaciones", desde: "22 dic", hasta: "02 ene 2027", dias: 9, motivo: "Fin de año con la familia en la costa", estado: "Rechazada" },
];

export default function BancoTablasMovil() {
  useEffect(() => instalarTablasMovil(), []);
  return (
    <div className="min-h-dvh space-y-10 bg-background p-4 text-foreground sm:p-6">
      <section>
        <h2 className="mb-3 text-sm font-semibold text-muted-foreground">Table compartida</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead movil="titulo">Empleado</TableHead>
              <TableHead movil="linea">Tipo</TableHead>
              <TableHead movil="linea">Periodo</TableHead>
              <TableHead movil="linea">Días</TableHead>
              <TableHead movil="oculto">Motivo</TableHead>
              <TableHead movil="linea">Estado</TableHead>
              <TableHead movil="acciones">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {FILAS.map((f) => (
              <TableRow key={f.id} className="cursor-pointer">
                <TableCell>
                  <p className="text-sm font-medium">{f.nombre}</p>
                  <p className="text-xs text-muted-foreground">{f.codigo}</p>
                </TableCell>
                <TableCell><Badge variant="outline">{f.tipo}</Badge></TableCell>
                <TableCell className="text-sm">{f.desde} — {f.hasta}</TableCell>
                <TableCell className="text-sm">{f.dias} d</TableCell>
                <TableCell className="max-w-[200px] truncate text-sm">{f.motivo}</TableCell>
                <TableCell><Badge>{f.estado}</Badge></TableCell>
                <TableCell><button type="button" className="h-10 rounded-full border border-border px-3 text-xs">Ver</button></TableCell>
              </TableRow>
            ))}
            <TableRow><TableCell colSpan={7} className="py-6 text-center text-muted-foreground">Fin de la lista</TableCell></TableRow>
          </TableBody>
        </Table>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-muted-foreground">Tabla cruda (tabla-movil)</h2>
        <div className="overflow-x-auto">
          <table className="tabla-movil w-full min-w-[720px] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th data-movil="titulo" className="p-2">Empleado</th>
                <th data-movil="linea" className="p-2">Tipo</th>
                <th className="p-2">Periodo</th>
                <th data-movil="oculto" className="p-2">Motivo</th>
                <th className="p-2">Estado</th>
              </tr>
            </thead>
            <tbody>
              {FILAS.map((f) => (
                <tr key={f.id} className="border-t border-border/60">
                  <td className="p-2">{f.nombre}</td>
                  <td className="p-2">{f.tipo}</td>
                  <td className="p-2">{f.desde} — {f.hasta}</td>
                  <td className="p-2">{f.motivo}</td>
                  <td className="p-2">{f.estado}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
