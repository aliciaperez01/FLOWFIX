import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight, CircleAlert, MoreHorizontal } from "lucide-react";

import { AppShell } from "@/components/flow/app-shell";
import { BentoCard, BentoGrid, BentoStat } from "@/components/flow/bento";
import { PriorityChip, PriorityDot, PriorityScale, PRIORITY_LABEL, PRIORITY_VAR } from "@/components/flow/priority";
import { StatusBadge } from "@/components/flow/status-badge";
import { ThemeToggle } from "@/components/flow/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  WORK_ORDER_PRIORITIES,
  WORK_ORDER_STATUSES,
} from "@/types/work-order";

import {
  CLIENTES_EJEMPLO,
  COMPLETADAS_EJEMPLO,
  EN_CURSO_EJEMPLO,
  ORDENES_EJEMPLO,
  PENDIENTES_EJEMPLO,
  SEMANA_EJEMPLO,
  TECNICOS_EJEMPLO,
} from "./datos-ejemplo";
import { SegmentedDemo } from "./segmented-demo";

export const metadata: Metadata = {
  title: "Guía de estilo",
  robots: { index: false, follow: false },
};

/* Fila urgente: borde rojo de 2px alrededor de toda la fila y fondo rojo suave (§6.3). */
const URGENT_ROW =
  "bg-p-urgent/10 hover:bg-p-urgent/16 *:border-y-2 *:border-p-urgent [&>td:first-child]:border-l-2 [&>td:last-child]:border-r-2";

function SectionTitle({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="mb-3 text-[0.8125rem] font-semibold tracking-widest text-muted-foreground uppercase">
      {children}
    </h2>
  );
}

/*
 * Guía de estilo: solo en desarrollo. Como NODE_ENV se sustituye en el build,
 * en producción la ruta se prerenderiza como 404 (compatible con cacheComponents).
 */
export default function GuiaEstiloPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  return (
    <AppShell current="work-orders">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[0.6875rem] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
            Solo desarrollo · datos de ejemplo
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-text-strong">Guía de estilo</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <ThemeToggle />
        </div>
      </header>

      {/* Botones */}
      <section aria-labelledby="botones-h">
        <SectionTitle id="botones-h">Botones</SectionTitle>
        <div className="flex flex-wrap items-center gap-3">
          <Button>Principal</Button>
          <Button variant="neo">Secundario neo</Button>
          <Button variant="ghost">Terciario</Button>
          <Button disabled>Principal desactivado</Button>
          <Button variant="neo" disabled>
            Neo desactivado
          </Button>
          <Button variant="ghost" disabled>
            Terciario desactivado
          </Button>
        </div>
        <p className="mt-3 font-mono text-xs text-muted-foreground">
          Pasa el cursor, pulsa o navega con Tab para ver hover, active y focus.
        </p>
      </section>

      {/* Prioridad y estados */}
      <section aria-labelledby="prioridad-h">
        <SectionTitle id="prioridad-h">Prioridad y estados</SectionTitle>
        <div className="flex flex-col gap-4">
          <PriorityScale />
          <div className="flex flex-wrap items-center gap-3">
            {WORK_ORDER_PRIORITIES.map((p) => (
              <PriorityChip key={p} priority={p} />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-5">
            {WORK_ORDER_PRIORITIES.map((p) => (
              <PriorityDot key={p} priority={p} />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {WORK_ORDER_STATUSES.map((s) => (
              <StatusBadge key={s} status={s} />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Badge>Badge principal</Badge>
            <Badge variant="secondary">Secundario</Badge>
            <Badge variant="accent">Acento</Badge>
            <Badge variant="outline">Contorno</Badge>
          </div>
        </div>
      </section>

      {/* Bento */}
      <section aria-labelledby="bento-h">
        <SectionTitle id="bento-h">Neomorfismo · panel en bento</SectionTitle>
        <BentoGrid>
          <BentoCard span={4} featured aria-labelledby="semana-h">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Button variant="neo" size="icon-sm" aria-label="Semana anterior">
                  <ChevronLeft aria-hidden="true" />
                </Button>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Planificación</p>
                  <h3 id="semana-h" className="text-lg font-semibold text-text-strong">
                    {SEMANA_EJEMPLO.title}
                  </h3>
                </div>
                <Button variant="neo" size="icon-sm" aria-label="Semana siguiente">
                  <ChevronRight aria-hidden="true" />
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <PriorityScale />
                <SegmentedDemo
                  label="Vista de planificación"
                  options={["Día", "Semana", "Técnico"]}
                  initial="Semana"
                />
              </div>
            </div>

            <div
              role="region"
              aria-label="Días de la semana (desplazable)"
              tabIndex={0}
              className="-mx-1 overflow-x-auto rounded-md p-1"
            >
              <div className="grid grid-cols-[repeat(5,minmax(170px,1fr))] gap-3">
                {SEMANA_EJEMPLO.days.map((day) => (
                  <div
                    key={day.label}
                    className={cn(
                      "flex min-w-0 flex-col gap-2 rounded-md p-2.5 neo-inset",
                      day.today &&
                        "shadow-[var(--neo-inset),inset_0_0_0_2px_color-mix(in_srgb,var(--accent)_70%,transparent)]",
                    )}
                  >
                    <div className="flex items-baseline justify-between px-1 pt-0.5 pb-1">
                      <b className="text-[0.8125rem] text-text-strong">{day.label}</b>
                      {day.today ? (
                        <span className="text-[0.625rem] font-bold tracking-wider text-struct uppercase">Hoy</span>
                      ) : (
                        <span className="text-[0.6875rem] text-muted-foreground tabular-nums">
                          {day.jobs.length} {day.jobs.length === 1 ? "orden" : "órdenes"}
                        </span>
                      )}
                    </div>
                    <div aria-hidden="true" className="mx-1 mb-0.5 h-1 overflow-hidden rounded-full bg-line">
                      <span
                        className="block h-full bg-[linear-gradient(90deg,var(--struct),var(--accent))]"
                        style={{ width: `${day.load}%` }}
                      />
                    </div>
                    {day.jobs.map((job) => (
                      <div
                        key={`${job.time}-${job.client}`}
                        className={cn(
                          "grid min-w-0 gap-0.5 rounded-sm border-l-4 border-(--p) bg-panel py-2 pr-2.5 pl-3 text-xs",
                          PRIORITY_VAR[job.priority],
                          job.priority === "urgent" &&
                            "bg-[color-mix(in_srgb,var(--p-urgent)_12%,var(--panel))] outline-2 -outline-offset-2 outline-p-urgent",
                        )}
                      >
                        <div className="flex justify-between gap-1.5 font-mono text-[0.6875rem] text-muted-foreground">
                          <span>{job.time}</span>
                          {job.technician ? (
                            <span>{job.technician}</span>
                          ) : (
                            <span className="font-semibold text-text-strong">Sin asignar</span>
                          )}
                        </div>
                        <div className="truncate font-semibold text-text-strong">{job.client}</div>
                        <div className={cn("truncate", job.done ? "text-muted-foreground" : "text-text")}>
                          {job.title}
                        </div>
                        <span className="sr-only">Prioridad {PRIORITY_LABEL[job.priority].toLowerCase()}</span>
                      </div>
                    ))}
                    {day.free ? (
                      <div className="rounded-sm border border-dashed border-line-strong px-2.5 py-2 text-center text-xs text-muted-foreground">
                        {day.free}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          </BentoCard>

          <BentoCard span={2} aria-labelledby="pend-k">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <BentoStat labelId="pend-k" label="Pendientes de asignar" value={PENDIENTES_EJEMPLO.total} />
              <Button>Asignar</Button>
            </div>
            <ul className="flex flex-col gap-2">
              {PENDIENTES_EJEMPLO.queue.map((item) => (
                <li
                  key={item.what}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 rounded-sm px-3 py-2.5 neo-inset"
                >
                  <PriorityChip priority={item.priority} />
                  <span className="truncate">{item.what}</span>
                  <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">{item.when}</span>
                </li>
              ))}
            </ul>
          </BentoCard>

          <BentoCard aria-labelledby="curso-k">
            <BentoStat labelId="curso-k" label="En curso hoy" value={EN_CURSO_EJEMPLO.total} />
            <div className="flex flex-col gap-2.5">
              {EN_CURSO_EJEMPLO.technicians.map((t) => (
                <div key={t.initials} className="grid grid-cols-[30px_minmax(0,1fr)_auto] items-center gap-2.5 text-[0.8125rem]">
                  <span aria-hidden="true" className="grid size-7.5 place-items-center rounded-full bg-surface text-[0.6875rem] font-semibold text-struct neo-soft">
                    {t.initials}
                  </span>
                  <div
                    role="img"
                    aria-label={`${t.name}: ${t.done} de ${t.total} órdenes`}
                    className="h-2 overflow-hidden rounded-full neo-inset"
                  >
                    <span
                      className="block h-full rounded-full bg-[linear-gradient(90deg,var(--struct),var(--accent))]"
                      style={{ width: `${Math.round((t.done / t.total) * 100)}%` }}
                    />
                  </div>
                  <span aria-hidden="true" className="text-xs text-muted-foreground tabular-nums">
                    {t.done}/{t.total}
                  </span>
                </div>
              ))}
            </div>
          </BentoCard>

          <BentoCard aria-labelledby="hechas-k">
            <BentoStat labelId="hechas-k" label="Completadas · semana" value={COMPLETADAS_EJEMPLO.total} />
            <div
              role="img"
              aria-label={`Completadas por día: ${COMPLETADAS_EJEMPLO.days.map((d) => `${d.name} ${d.value}`).join(", ")}`}
              className="grid h-16 grid-cols-7 items-end gap-1.5"
            >
              {COMPLETADAS_EJEMPLO.days.map((d, i) => (
                <span
                  key={d.short + i}
                  className={cn(
                    "block rounded-t-sm rounded-b-[2px]",
                    i === COMPLETADAS_EJEMPLO.todayIndex ? "bg-struct" : "bg-accent",
                  )}
                  style={{ height: `${Math.max(2, Math.round((d.value / 12) * 100))}%` }}
                />
              ))}
            </div>
            <div aria-hidden="true" className="grid grid-cols-7 gap-1.5 text-center font-mono text-[0.625rem] text-muted-foreground">
              {COMPLETADAS_EJEMPLO.days.map((d, i) => (
                <span key={d.short + i}>{d.short}</span>
              ))}
            </div>
          </BentoCard>
        </BentoGrid>
      </section>

      {/* Card de shadcn (neo) */}
      <section aria-labelledby="card-h">
        <SectionTitle id="card-h">Tarjeta</SectionTitle>
        <Card className="max-w-sm">
          <CardHeader>
            <CardTitle>Residencial Los Olivos</CardTitle>
            <CardDescription>Cliente desde 2024 · 12 órdenes este año</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center gap-2">
            <PriorityChip priority="medium" />
            <StatusBadge status="in_progress" />
          </CardContent>
        </Card>
      </section>

      {/* Minimalismo: tabla y formulario */}
      <section aria-labelledby="tabla-h">
        <SectionTitle id="tabla-h">Minimalismo · tabla y formulario</SectionTitle>
        <div className="overflow-hidden rounded-md border border-line bg-panel transition-colors">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5">
            <strong className="text-text-strong">Órdenes recientes</strong>
            <span className="text-xs text-muted-foreground">
              Prioridad con punto y texto; estado con icono y texto.
            </span>
          </div>
          <Table className="min-w-170" containerLabel="Órdenes recientes (desplazable)">
            <TableHeader>
              <TableRow>
                <TableHead>Prioridad</TableHead>
                <TableHead>Código</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Intervención</TableHead>
                <TableHead>Técnico</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Planificada</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ORDENES_EJEMPLO.map((o) => (
                <TableRow
                  key={o.code}
                  data-priority={o.priority}
                  className={o.priority === "urgent" ? URGENT_ROW : undefined}
                >
                  <TableCell>
                    <PriorityDot priority={o.priority} />
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{o.code}</TableCell>
                  <TableCell>{o.client}</TableCell>
                  <TableCell>{o.title}</TableCell>
                  <TableCell>{o.technician ?? "—"}</TableCell>
                  <TableCell>
                    <StatusBadge status={o.status} />
                  </TableCell>
                  <TableCell className="tabular-nums">{o.scheduled}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <form className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4 border-t border-line p-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="f-cliente">Cliente</Label>
              <Select defaultValue={CLIENTES_EJEMPLO[0].value}>
                <SelectTrigger id="f-cliente" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CLIENTES_EJEMPLO.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="f-titulo">Título de la intervención</Label>
              <Input id="f-titulo" defaultValue="Revisión caldera central" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="f-fin">Fin planificado</Label>
              <Input id="f-fin" defaultValue="01/12 08:00" aria-invalid="true" aria-describedby="f-fin-err" />
              <p id="f-fin-err" className="flex items-center gap-1.5 text-xs text-err-fg">
                <CircleAlert aria-hidden="true" className="size-3.5 shrink-0" />
                El fin debe ser posterior al inicio (01/12 09:00).
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="f-ref">Referencia (desactivado)</Label>
              <Input id="f-ref" defaultValue="OT-2026-0141" disabled />
            </div>
          </form>
        </div>
      </section>

      {/* Vidrio: dialog y menú */}
      <section aria-labelledby="vidrio-h">
        <SectionTitle id="vidrio-h">Vidrio · modal y menú flotante</SectionTitle>
        <div className="flex flex-wrap items-center gap-3">
          <Dialog>
            <DialogTrigger asChild>
              <Button>Asignar OT-2026-0139</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Asignar OT-2026-0139</DialogTitle>
                <DialogDescription className="flex flex-wrap items-center gap-2 text-text">
                  <PriorityChip priority="high" />
                  Hotel Puerta Real · Mantenimiento ascensor B · 03/12 08:00
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="m-tec">Técnico</Label>
                <Select defaultValue={TECNICOS_EJEMPLO[0].value}>
                  <SelectTrigger id="m-tec" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TECNICOS_EJEMPLO.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="ghost">Cancelar</Button>
                </DialogClose>
                <DialogClose asChild>
                  <Button>Asignar</Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="neo">
                <MoreHorizontal aria-hidden="true" />
                Acciones de la orden
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-52">
              <DropdownMenuLabel>OT-2026-0139</DropdownMenuLabel>
              <DropdownMenuItem>Ver detalle</DropdownMenuItem>
              <DropdownMenuItem>Reasignar técnico</DropdownMenuItem>
              <DropdownMenuItem>Ver historial</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">Cancelar orden</DropdownMenuItem>
              <DropdownMenuItem disabled>Duplicar (desactivado)</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </section>
    </AppShell>
  );
}
