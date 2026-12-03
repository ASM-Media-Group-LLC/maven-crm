import * as React from "react";

import { cn } from "@/lib/utils";

// TABLA RESPONSIVE (fase 5 del rediseño, 09/2026). A menos de 768 px una tabla
// de 6 columnas no cabe en 390 px y arrastrarla de lado es la peor salida. En vez
// de reescribir 89 pantallas, la Table de shadcn se vuelve TARJETAS sola:
//   - el <thead> se oculta (sigue en el DOM: de ahí salen los rótulos),
//   - cada <tr> del cuerpo es una tarjeta (borde, radio de panel, fondo card),
//   - cada <td> es una fila "rótulo · valor": el rótulo es el texto del <th> de
//     su columna, que TableCell lee del DOM y guarda en data-label.
// En escritorio (≥768) no cambia un píxel: todas las clases llevan `max-md:`.
// Una celda con colSpan (estados vacíos, "cargando") se muestra completa y
// centrada, sin rótulo.
//
// FILAS DE LISTA EN EL TELÉFONO (03/12/2026, Alvaro: «las tablas de computadora en
// el celular son filas tipo lista; tocar abre el detalle», y todo plano). La fila
// ya no es una tarjeta: es una fila plana con línea fina abajo. Cada columna dice
// cómo va en el teléfono con `movil` en su <TableHead> (o `data-movil` en un <th>
// crudo con `tabla-movil`):
//   - "titulo": primera línea de la fila, sin rótulo (el nombre, el asunto).
//   - "linea":  dato corto que va SEGUIDO de los otros "linea", sin rótulo
//               (pastilla de estado, fecha, días): una sola línea que se envuelve.
//   - "acciones": los botones de la fila, sin rótulo, al final y a la derecha.
//   - "oculto": no se muestra en el teléfono (va en el detalle).
//   - sin nada: «rótulo · valor», como antes.

interface TableProps extends React.HTMLAttributes<HTMLTableElement> {
  containerClassName?: string;
}

const Table = React.forwardRef<HTMLTableElement, TableProps>(
  ({ className, containerClassName, ...props }, ref) => (
    <div className={cn("relative w-full overflow-x-auto", containerClassName)}>
      <table ref={ref} className={cn("w-full caption-bottom text-sm max-md:block", className)} {...props} />
    </div>
  ),
);
Table.displayName = "Table";

const TableHeader = React.forwardRef<HTMLTableSectionElement, React.HTMLAttributes<HTMLTableSectionElement>>(
  ({ className, ...props }, ref) => <thead ref={ref} className={cn("[&_tr]:border-b max-md:hidden", className)} {...props} />,
);
TableHeader.displayName = "TableHeader";

const TableBody = React.forwardRef<HTMLTableSectionElement, React.HTMLAttributes<HTMLTableSectionElement>>(
  ({ className, ...props }, ref) => (
    <tbody ref={ref} className={cn("[&_tr:last-child]:border-0 max-md:block", className)} {...props} />
  ),
);
TableBody.displayName = "TableBody";

const TableFooter = React.forwardRef<HTMLTableSectionElement, React.HTMLAttributes<HTMLTableSectionElement>>(
  ({ className, ...props }, ref) => (
    <tfoot ref={ref} className={cn("border-t bg-muted/50 font-medium [&>tr]:last:border-b-0 max-md:block", className)} {...props} />
  ),
);
TableFooter.displayName = "TableFooter";

const TableRow = React.forwardRef<HTMLTableRowElement, React.HTMLAttributes<HTMLTableRowElement>>(
  ({ className, ...props }, ref) => (
    <tr
      ref={ref}
      className={cn(
        // hover suave + selected con tinte primary — antes era
        // bg-muted que se sentía pesado.
        "border-b border-white/[0.06] transition-colors data-[state=selected]:bg-primary/10 hover:bg-white/[0.04]",
        // Teléfono: fila plana de lista (03/12/2026): línea fina abajo, sin tarjeta.
        // flex-wrap deja los datos "linea" uno al lado del otro.
        "max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-3 max-md:border-b max-md:border-border/60 max-md:px-1 max-md:py-2.5 max-md:last:border-b-0",
        className,
      )}
      {...props}
    />
  ),
);
TableRow.displayName = "TableRow";

/** Cómo va una columna en el teléfono (ver arriba). */
export type ColumnaMovil = "titulo" | "linea" | "acciones" | "oculto";

interface TableHeadProps extends React.ThHTMLAttributes<HTMLTableCellElement> {
  movil?: ColumnaMovil;
}

const TableHead = React.forwardRef<HTMLTableCellElement, TableHeadProps>(
  ({ className, movil, ...props }, ref) => (
    <th
      ref={ref}
      data-movil={movil}
      className={cn(
        "h-12 px-4 text-left align-middle font-medium text-xs text-muted-foreground [&:has([role=checkbox])]:pr-0",
        className,
      )}
      {...props}
    />
  ),
);
TableHead.displayName = "TableHead";

const TableCell = React.forwardRef<HTMLTableCellElement, React.TdHTMLAttributes<HTMLTableCellElement>>(
  ({ className, colSpan, ...props }, ref) => {
    const propio = React.useRef<HTMLTableCellElement | null>(null);
    const asignarRef = (el: HTMLTableCellElement | null) => {
      propio.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) (ref as React.MutableRefObject<HTMLTableCellElement | null>).current = el;
    };
    // El rótulo de la columna sale del <th> con el mismo índice, leído del DOM
    // (acceso directo por índice, sin querySelector): así funciona en las 89
    // tablas sin que ninguna tenga que declararlo. Se recalcula en cada render
    // por si cambian las columnas; es un acceso a propiedad, no cuesta.
    React.useLayoutEffect(() => {
      const td = propio.current;
      if (!td) return;
      if (colSpan && colSpan > 1) {
        td.removeAttribute("data-label");
        td.removeAttribute("data-movil");
        td.setAttribute("data-full", "");
        return;
      }
      td.removeAttribute("data-full");
      const th = td.closest("table")?.tHead?.rows[0]?.cells[td.cellIndex];
      // Cómo va en el teléfono: lo dice su columna (ver arriba).
      const movil = th?.getAttribute("data-movil");
      if (movil) td.setAttribute("data-movil", movil);
      else td.removeAttribute("data-movil");
      const rotulo = th?.textContent?.trim() ?? "";
      if (rotulo) td.setAttribute("data-label", rotulo);
      else td.removeAttribute("data-label");
    });
    return (
      <td
        ref={asignarRef}
        colSpan={colSpan}
        className={cn(
          "p-4 align-middle [&:has([role=checkbox])]:pr-0",
          // Teléfono: "rótulo · valor" a todo el ancho de la fila…
          "max-md:flex max-md:w-full max-md:items-start max-md:justify-between max-md:gap-3 max-md:px-0 max-md:py-1",
          "max-md:before:shrink-0 max-md:before:pt-0.5 max-md:before:text-xs max-md:before:text-muted-foreground max-md:before:content-[attr(data-label)]",
          "max-md:[&:not([data-label])]:before:hidden max-md:[&[data-full]]:block max-md:[&[data-full]]:text-center",
          // …salvo lo que su columna diga (03/12/2026): título sin rótulo, datos
          // cortos seguidos en una línea, u oculto.
          "max-md:[&[data-movil]]:before:hidden",
          "max-md:[&[data-movil=titulo]]:block max-md:[&[data-movil=titulo]]:pb-0.5 max-md:[&[data-movil=titulo]]:font-medium",
          "max-md:[&[data-movil=acciones]]:ml-auto max-md:[&[data-movil=acciones]]:w-auto max-md:[&[data-movil=acciones]]:justify-end",
          // La columna de acciones va pegada a la derecha en escritorio (sticky + fondo);
          // en la fila del teléfono eso pintaba un recuadro: se quita.
          "max-md:[&[data-movil=acciones]]:static max-md:[&[data-movil=acciones]]:bg-transparent max-md:[&[data-movil=acciones]]:shadow-none",
          // Dedo, no mouse: los botones de la fila miden al menos 40 px en el teléfono.
          "max-md:[&[data-movil=acciones]_button]:min-h-10 max-md:[&[data-movil=acciones]_button]:min-w-10",
          "max-md:[&[data-movil=linea]]:w-auto max-md:[&[data-movil=linea]]:justify-start",
          "max-md:[&[data-movil=oculto]]:hidden",
          className,
        )}
        {...props}
      />
    );
  },
);
TableCell.displayName = "TableCell";

const TableCaption = React.forwardRef<HTMLTableCaptionElement, React.HTMLAttributes<HTMLTableCaptionElement>>(
  ({ className, ...props }, ref) => (
    <caption ref={ref} className={cn("mt-4 text-sm text-muted-foreground", className)} {...props} />
  ),
);
TableCaption.displayName = "TableCaption";

export { Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption };
