import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-7 w-48 bg-zinc-200" />
        <Skeleton className="h-4 w-96 bg-zinc-100" />
      </div>
      <div className="rounded-lg border border-zinc-200 bg-white p-4 space-y-4">
        <div className="flex justify-between">
          <Skeleton className="h-9 w-64 bg-zinc-100" />
          <Skeleton className="h-9 w-32 bg-zinc-100" />
        </div>
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full bg-zinc-50" />
          ))}
        </div>
      </div>
    </div>
  );
}

