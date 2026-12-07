/** Emplacements gris pendant le chargement, à la forme du contenu attendu. */
export function SkeletonCard({ lines = 3, tall = false }) {
  return (
    <section className="card skeleton-card" aria-busy="true" aria-label="Chargement">
      <div className="sk sk-title" />
      {tall && <div className="sk sk-block" />}
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="sk sk-line" style={{ width: `${90 - i * 14}%` }} />
      ))}
    </section>
  );
}

export function SkeletonGrid({ cards = 4 }) {
  return (
    <div className="grid">
      {Array.from({ length: cards }, (_, i) => <SkeletonCard key={i} tall={i % 2 === 0} />)}
    </div>
  );
}
