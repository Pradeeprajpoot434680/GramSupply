export default function Loading() {
  return (
    <main id="main" className="wrap section" role="status">
      <p>Loading…</p>
      <div className="skeleton" aria-hidden="true" />
      <div className="skeleton" aria-hidden="true" />
    </main>
  );
}
