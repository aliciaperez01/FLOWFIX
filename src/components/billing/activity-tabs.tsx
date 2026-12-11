import { SegmentedLinks } from "@/components/flow/filters";

const TABS = [
  { key: "log", href: "/activity", label: "Registro" },
  { key: "services", href: "/activity/services", label: "Servicios" },
  { key: "quotes", href: "/activity/quotes", label: "Presupuestos" },
] as const;

export type ActivityTab = (typeof TABS)[number]["key"];

/*
 * Pestañas de Actividad (SPEC §3.8): enlaces de navegación (cada una es su
 * propia ruta), con el control segmentado común (§6.4) y aria-current="page".
 */
export function ActivityTabs({ current }: { current: ActivityTab }) {
  return (
    <SegmentedLinks
      label="Secciones de Actividad"
      fullWidth
      items={TABS.map((tab) => ({ ...tab, current: tab.key === current }))}
    />
  );
}
