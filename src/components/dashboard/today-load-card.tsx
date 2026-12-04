import { BentoCard, BentoStat } from "@/components/flow/bento";
import type { TechnicianLoad } from "@/lib/dashboard/queries";
import { TruncatedText } from "@/components/flow/truncated-text";

/* Iniciales del avatar: primera letra de las dos primeras palabras. */
export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");
}

/*
 * En curso hoy (§6.4): por técnico activo con órdenes hoy, avatar, barra
 * hundida y completadas/total del día. El número grande: órdenes de hoy.
 */
export function TodayLoadCard({ loads }: { loads: TechnicianLoad[] }) {
  const labelId = "today-load-label";
  const total = loads.reduce((sum, load) => sum + load.total, 0);

  return (
    <BentoCard aria-labelledby={labelId}>
      <BentoStat label="En curso hoy" labelId={labelId} value={total} />
      {loads.length === 0 ? (
        <p className="text-sm text-muted-foreground">Ningún técnico tiene órdenes hoy.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {loads.map((load) => (
            <li
              key={load.id}
              className="grid grid-cols-[1.875rem_minmax(0,1fr)_auto] items-center gap-2.5 text-[0.8125rem]"
            >
              <span
                aria-hidden="true"
                title={load.name}
                className="grid size-7.5 place-items-center rounded-full bg-surface text-[0.6875rem] font-semibold text-struct neo-soft"
              >
                {initials(load.name)}
              </span>
              <div className="flex min-w-0 flex-col gap-1">
                <TruncatedText text={load.name} className="text-xs text-text-strong" />
                <span aria-hidden="true" className="block h-2 overflow-hidden rounded-full neo-inset">
                  <span
                    className="block h-full rounded-full bg-[linear-gradient(90deg,var(--struct),var(--accent))]"
                    style={{ width: `${(load.completed / load.total) * 100}%` }}
                  />
                </span>
              </div>
              <span className="text-xs text-muted-foreground tabular-nums">
                <span aria-hidden="true">
                  {load.completed}/{load.total}
                </span>
                <span className="sr-only">
                  {`${load.completed} de ${load.total} completadas`}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </BentoCard>
  );
}
