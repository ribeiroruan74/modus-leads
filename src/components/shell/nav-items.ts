import { Activity, FileText, KanbanSquare, LayoutDashboard, ScanSearch, Settings, Users } from "lucide-react";

export const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/leads", label: "Leads", icon: Users },
  { href: "/importar", label: "Importar empresa", icon: ScanSearch, highlight: true },
  { href: "/pipeline", label: "Pipeline", icon: KanbanSquare },
  { href: "/atividades", label: "Atividades", icon: Activity },
  { href: "/propostas", label: "Propostas", icon: FileText },
  { href: "/configuracoes", label: "Configurações", icon: Settings },
] as const;
