// TABLAS → FILAS DE LISTA EN EL TELÉFONO (Alvaro, 03/12/2026: «tablas de computadora en
// el celular son filas tipo lista; tocar abre el detalle», y todo plano). La <Table>
// compartida y las tablas crudas con `tabla-movil` leen de su columna cómo va cada
// celda en el teléfono: titulo · linea · acciones · oculto.
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { instalarTablasMovil } from "@/lib/tablasMovil";

afterEach(cleanup);

const fuentes = (import.meta as unknown as {
  glob: (p: string, o: Record<string, unknown>) => Record<string, string>;
}).glob("/frontend/src/components/ui/table.tsx", { query: "?raw", import: "default", eager: true });
const tabla = fuentes["/frontend/src/components/ui/table.tsx"];

describe("la Table compartida en el teléfono", () => {
  it("cada celda hereda de su columna cómo va en el teléfono", () => {
    const { container } = render(
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead movil="titulo">Empleado</TableHead>
            <TableHead movil="linea">Estado</TableHead>
            <TableHead movil="oculto">Motivo</TableHead>
            <TableHead>Días</TableHead>
            <TableHead movil="acciones">Acciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>Fabiana</TableCell>
            <TableCell>Aprobada</TableCell>
            <TableCell>Viaje</TableCell>
            <TableCell>3</TableCell>
            <TableCell><button type="button">Ver</button></TableCell>
          </TableRow>
          <TableRow><TableCell colSpan={5}>Fin</TableCell></TableRow>
        </TableBody>
      </Table>,
    );
    const celdas = Array.from(container.querySelectorAll("tbody tr:first-child td"));
    expect(celdas.map((c) => c.getAttribute("data-movil"))).toEqual(["titulo", "linea", "oculto", null, "acciones"]);
    // Sin `movil`, sigue siendo «rótulo · valor».
    expect(celdas[3].getAttribute("data-label")).toBe("Días");
    // La celda a todo lo ancho (vacío, cargando) no toma el modo de ninguna columna.
    const llena = container.querySelector("td[colspan]")!;
    expect(llena.hasAttribute("data-movil")).toBe(false);
    expect(llena.hasAttribute("data-full")).toBe(true);
  });

  it("la fila del teléfono es plana: línea fina, sin tarjeta", () => {
    expect(tabla).toContain("max-md:border-b");
    // La tarjeta de antes (borde, radio y fondo por fila) no vuelve.
    expect(tabla).not.toMatch(/max-md:rounded-panel|max-md:bg-card/);
  });

  it("título, línea, acciones y oculto tienen su estilo, y los botones miden 40 px", () => {
    for (const modo of ["titulo", "linea", "acciones", "oculto"]) {
      expect(tabla).toContain(`[&[data-movil=${modo}]]`);
    }
    expect(tabla).toContain("[&[data-movil=oculto]]:hidden");
    expect(tabla).toContain("[&[data-movil=acciones]_button]:min-h-10");
  });
});

describe("las tablas crudas con tabla-movil", () => {
  it("copian data-movil y el rótulo desde su <th>", () => {
    const raiz = document.createElement("div");
    raiz.innerHTML = `
      <table class="tabla-movil">
        <thead><tr><th data-movil="titulo">Persona</th><th>Horas</th><th data-movil="oculto">Nota</th></tr></thead>
        <tbody><tr><td>Ana</td><td>8</td><td>—</td></tr><tr><td colspan="3">Fin</td></tr></tbody>
      </table>`;
    document.body.appendChild(raiz);
    const quitar = instalarTablasMovil(raiz);
    const celdas = Array.from(raiz.querySelectorAll("tbody tr:first-child td"));
    expect(celdas.map((c) => c.getAttribute("data-movil"))).toEqual(["titulo", null, "oculto"]);
    expect(celdas[1].getAttribute("data-label")).toBe("Horas");
    expect(raiz.querySelector("td[colspan]")!.hasAttribute("data-movil")).toBe(false);
    quitar();
    raiz.remove();
  });
});
