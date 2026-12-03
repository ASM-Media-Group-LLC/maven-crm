import * as React from "react";
import { cn } from "@/lib/utils";

// Container y botón estandarizados para los subtabs custom del CRM
// (los que usan navigation con navigate() en vez de Radix Tabs).
// Match exacto con el lenguaje de TabsList/TabsTrigger:
// - Inactive: text-muted-foreground + hover:bg-white/10 + hover:text-fg
// - Active: bg-primary/15 + text-primary + ring-primary/30
//
// Cualquier cambio al look de subtabs ahora se hace una sola vez acá.

const SubtabNav = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        // max-w-full + min-w-0 + overflow-x-auto: en móvil los items
        // (whitespace-nowrap + shrink-0) desbordan el ancho disponible;
        // sin scroll horizontal las pestañas del final quedan inalcanzables
        // (pasaba en Closers y LeadGen; Creadores ya lo parcheaba local).
        "inline-flex max-w-full min-w-0 items-center gap-0.5 overflow-x-auto scrollbar-thin-x rounded-full bg-foreground/[0.07] p-0.5 dark:bg-black/30",
        className,
      )}
      {...props}
    />
  ),
);
SubtabNav.displayName = "SubtabNav";

// Utility para aplicar el mismo look a cualquier elemento (Link,
// label, etc.) sin tener que duplicar las clases.
//
// Light vs dark: en dark mode el gradient a baja opacidad (~25-30%)
// + text-white funciona bien. En light mode necesitamos gradient
// saturado (full opacity) para que text-white tenga contraste.
export const subtabNavItemClass = (active: boolean, extraClassName?: string) =>
  cn(
    // Ficha de la píldora de Argos (02/12/2026).
    "inline-flex h-7 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium transition-all shrink-0",
    active
      ? "bg-foreground/90 text-background shadow-sm"
      : "text-muted-foreground hover:text-foreground",
    extraClassName,
  );

interface SubtabNavItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
}

const SubtabNavItem = React.forwardRef<HTMLButtonElement, SubtabNavItemProps>(
  ({ className, active, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={subtabNavItemClass(!!active, className)}
      {...props}
    />
  ),
);
SubtabNavItem.displayName = "SubtabNavItem";

export { SubtabNav, SubtabNavItem };
