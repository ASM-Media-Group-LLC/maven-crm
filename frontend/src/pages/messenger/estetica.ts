// La estética de Cowork en el Messenger (Alvaro, 29/11/2026: la página de salas de
// Cowork «es lo que manda para la plataforma en general»). Las mismas piezas que el
// Correo: una línea fina, los botones de ícono en píldora y los de las barras de adentro.
// Solo presentación: ningún dato ni acción depende de esto.

/** Una línea fina, la misma en todo el Messenger (más suave en oscuro). */
export const LINEA = "border-border/70 dark:border-white/[0.08]";

/** Botón de solo ícono de la cabecera de la página: píldora fina con línea, 36 px. */
export const BOTON_CABECERA =
  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border/60 bg-background/40 text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground disabled:pointer-events-none disabled:opacity-40";

/** Botón de solo ícono de las barras de adentro (lista, chat, cajón): redondo, sin
 *  línea, 36 px en todos lados (antes 32 en escritorio y 36 en el teléfono). */
export const BOTON_BARRA =
  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground disabled:pointer-events-none disabled:opacity-40";
