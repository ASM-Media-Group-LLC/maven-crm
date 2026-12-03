import React from "react";
import { LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";

interface HRPageHeaderProps {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  actions?: React.ReactNode;
}

/** 02/12/2026: la cabecera vieja de RR. HH. ahora es la de Argos (PageHeader). */
export function HRPageHeader({ title, subtitle, icon: Icon, actions }: HRPageHeaderProps) {
  return <PageHeader className="mb-6" title={title} subtitle={subtitle} icon={Icon ? <Icon /> : undefined} actions={actions} />;
}

export default HRPageHeader;
