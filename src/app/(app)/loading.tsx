export default function Loading() {
  return (
    <div className="portal-shell pb-16 pt-8" role="status">
      <span className="sr-only">Chargement…</span>
      <div className="motion-safe:animate-pulse" aria-hidden="true">
        <div className="mb-7 h-48 rounded-xl border border-border bg-card sm:h-72" />
        <div className="portal-grid">
          {[0, 1, 2, 3, 4, 5].map((card) => (
            <div key={card} className="aspect-[2/3] rounded-lg border border-border bg-card" />
          ))}
        </div>
      </div>
    </div>
  );
}
