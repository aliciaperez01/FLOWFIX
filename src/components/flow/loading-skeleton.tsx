/*
 * Esqueleto de carga para los fallbacks de Suspense (Issue 118). Componente de servidor,
 * sin JS: solo se hace visible si la carga pasa de ~150 ms (animation-delay en CSS).
 */
const BAR_WIDTHS = ["70%", "45%", "28%"] as const;

export function LoadingSkeleton() {
  return (
    <div className="flow-skeleton" aria-busy="true">
      <p className="sr-only">Cargando…</p>
      <div aria-hidden="true">
        <div className="flow-skeleton-bar flow-skeleton-title" />
        <div className="flow-skeleton-bar flow-skeleton-subtitle" />
        <div className="flow-skeleton-cards">
          {[0, 1, 2].map((card) => (
            <div key={card} className="flow-skeleton-card">
              {BAR_WIDTHS.map((width) => (
                <div key={width} className="flow-skeleton-bar" style={{ width }} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
