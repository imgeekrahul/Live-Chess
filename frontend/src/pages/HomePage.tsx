export function HomePage() {
  return (
    <section aria-labelledby="live-heading">
      <h1 id="live-heading" className="text-lg font-semibold">
        Live now
      </h1>
      {/* Phase 1: grid of featured Lichess TV mini boards (D-17). */}
      <p className="mt-4 rounded-lg border border-dashed border-border p-8 text-center text-muted">
        No live games right now.
      </p>
    </section>
  );
}
