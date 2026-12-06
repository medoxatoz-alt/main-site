export default function Loading() {
  return (
    <div role="status" aria-label="Loading page" className="min-h-dvh bg-page">
      <div aria-hidden="true" className="h-28 md:h-[72px] bg-nav-bg" />
      <div aria-hidden="true" className="max-w-[1500px] mx-auto px-4 md:px-6 py-6 space-y-6">
        <div className="h-7 w-40 rounded-lg bg-gray-200 animate-pulse" />
        <div className="h-36 md:h-56 rounded-2xl bg-gray-200 animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-5">
          {[0, 1, 2, 3].map(i => <div key={i} className="aspect-[3/4] rounded-2xl bg-white animate-pulse" />)}
        </div>
      </div>
      <span className="sr-only">Loading page…</span>
    </div>
  );
}
