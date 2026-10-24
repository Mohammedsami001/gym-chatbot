export default function TrialsLoading() {
  return (
    <main className="min-h-screen bg-zinc-50 text-zinc-900">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Header Skeleton */}
        <div className="flex flex-col gap-4 border-b border-zinc-200 pb-6 sm:flex-row sm:items-center sm:justify-between animate-pulse">
          <div className="space-y-2">
            <div className="h-4 w-32 rounded bg-zinc-200" />
            <div className="h-7 w-48 rounded bg-zinc-300" />
            <div className="h-4 w-72 rounded bg-zinc-200" />
          </div>
          <div className="h-10 w-36 rounded-xl bg-zinc-200" />
        </div>

        {/* Metrics Grid Skeleton */}
        <section className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm"
            >
              <div className="h-4 w-24 rounded bg-zinc-200" />
              <div className="mt-4 h-8 w-16 rounded bg-zinc-300" />
              <div className="mt-2 h-3 w-32 rounded bg-zinc-200" />
            </div>
          ))}
        </section>

        {/* Controls and Table Skeleton */}
        <div className="mt-8 space-y-4 animate-pulse">
          <div className="h-14 rounded-2xl border border-zinc-200 bg-white" />
          <div className="h-80 rounded-2xl border border-zinc-200 bg-white" />
        </div>
      </div>
    </main>
  );
}
