import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";

import { cn } from "@/lib/utils";

const Tabs = TabsPrimitive.Root;

const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(
      // Glass liviano sin backdrop-blur — bg-white/5 + border-white/10.
      // El blur lo quitamos para evitar repaint glitchy combinado con
      // animaciones de scale en cards cercanas (Chrome bug).
      // Píldora de Argos (02/12/2026): una sola cápsula gris, la elegida clara y rellena.
      "inline-flex h-8 items-center justify-center gap-0.5 rounded-full bg-foreground/[0.07] p-0.5 text-muted-foreground dark:bg-black/30",
      className,
    )}
    {...props}
  />
));
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      // Estado activo = gradiente de MARCA Maven (accent violeta → primary azul),
      // unificado con el botón primario y el wordmark. Light: full opacity para que
      // text-white contraste; dark: ~30% opacity para que se vea sutil sobre el fondo.
      "inline-flex h-7 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium ring-offset-background transition-all",
      "data-[state=inactive]:text-muted-foreground data-[state=inactive]:hover:text-foreground",
      "data-[state=active]:bg-foreground/90 data-[state=active]:text-background data-[state=active]:shadow-sm",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
      className,
    )}
    {...props}
  />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn(
      "mt-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      className,
    )}
    {...props}
  />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

export { Tabs, TabsList, TabsTrigger, TabsContent };
