export default function ChatbotSetupLoading() {
  return (
    <main className="min-h-screen bg-zinc-50 text-zinc-900">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Header Skeleton */}
        <div className="flex flex-col gap-4 border-b border-zinc-200 pb-6 sm:flex-row sm:items-center sm:justify-between animate-pulse">
          <div className="space-y-2">
            <div className="h-4 w-36 rounded bg-zinc-200" />
            <div className="h-7 w-60 rounded bg-zinc-300" />
            <div className="h-4 w-96 rounded bg-zinc-200" />
          </div>
          <div className="flex gap-2">
            <div className="h-10 w-28 rounded-xl bg-zinc-200" />
            <div className="h-10 w-32 rounded-xl bg-zinc-200" />
          </div>
        </div>

        {/* Tab Navigation Skeleton */}
        <div className="mt-6 flex gap-2 border-b border-zinc-200 pb-3 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-9 w-32 rounded-xl bg-zinc-200" />
          ))}
        </div>

        {/* Content Skeleton */}
        <div className="mt-6 space-y-4 animate-pulse">
          <div className="h-64 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs" />
          <div className="h-48 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs" />
        </div>
      </div>
    </main>
  );
}
