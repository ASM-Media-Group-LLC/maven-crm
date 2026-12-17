import { CalendarDays, Home, Mail, MessageCircle, Users2, Video } from "lucide-react";
import type { TranslationKey } from "@/lib/i18n";

/** El menú de la app de iPhone, entero. Cada ítem es una pantalla de App.tsx. */
export const MENU_IPHONE: { url: string; icono: typeof Home; texto: TranslationKey; modulo: string; submodulo?: string }[] = [
  { url: "/dashboard", icono: Home, texto: "nav.dashboard", modulo: "Dashboard" },
  { url: "/messenger", icono: MessageCircle, texto: "nav.messenger", modulo: "Messenger" },
  { url: "/cowork", icono: Users2, texto: "nav.cowork", modulo: "Cowork" },
  { url: "/meet", icono: Video, texto: "nav.meet", modulo: "Meet" },
  { url: "/oficina/calendario", icono: CalendarDays, texto: "nav.office.calendar", modulo: "Oficina", submodulo: "Calendario" },
  { url: "/correo", icono: Mail, texto: "nav.mail", modulo: "Correo" },
];
