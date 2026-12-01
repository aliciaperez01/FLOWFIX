import { ThemeToggle } from "@/components/flow/theme-toggle";

export default function Home() {
  return (
    <main
      id="contenido"
      tabIndex={-1}
      className="flex min-h-screen flex-col items-center justify-center gap-6 px-6 py-12 text-center outline-none"
    >
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-[0.14em] text-text-strong">FLOW</h1>
        <p className="max-w-md text-base text-text">
          Gestión de órdenes de trabajo, planificación y técnicos de campo.
        </p>
      </div>
      <ThemeToggle />
    </main>
  );
}
