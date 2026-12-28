type LoadingSkeletonProps = {
  variant?: "cards" | "list" | "table" | "text";
  rows?: number;
  className?: string;
};

const widths = ["w-4/5", "w-2/3", "w-3/4", "w-1/2"];
const blockClass = "animate-pulse rounded bg-gray-200";

export function LoadingSkeleton({
  variant = "list",
  rows = 4,
  className = "",
}: LoadingSkeletonProps) {
  const indexes = Array.from({ length: rows }, (_, index) => index);

  return (
    <div role="status" aria-label="Loading content" aria-busy="true" className={className}>
      <span className="sr-only">Loading…</span>
      {variant === "cards" && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {indexes.map((index) => (
            <div key={index} className="rounded-2xl border border-line p-4">
              <div className={`${blockClass} h-4 ${widths[index % widths.length]}`} />
              <div className={`${blockClass} mt-3 h-3 w-full`} />
              <div className={`${blockClass} mt-2 h-3 w-2/3`} />
              <div className={`${blockClass} mt-5 h-5 w-1/3`} />
            </div>
          ))}
        </div>
      )}
      {variant === "list" && (
        <div className="space-y-3">
          {indexes.map((index) => (
            <div key={index} className="flex items-center gap-3">
              <div className={`${blockClass} h-9 w-9 shrink-0 rounded-full`} />
              <div className="min-w-0 flex-1">
                <div className={`${blockClass} h-3 ${widths[index % widths.length]}`} />
                <div className={`${blockClass} mt-2 h-3 w-1/2`} />
              </div>
            </div>
          ))}
        </div>
      )}
      {variant === "table" && (
        <div className="space-y-3">
          <div className="grid grid-cols-4 gap-3 border-b border-line pb-3">
            {indexes.slice(0, 4).map((index) => (
              <div key={index} className={`${blockClass} h-3 ${widths[index % widths.length]}`} />
            ))}
          </div>
          {indexes.map((index) => (
            <div key={index} className="grid grid-cols-4 gap-3 border-b border-line py-2">
              {indexes.slice(0, 4).map((column) => (
                <div key={column} className={`${blockClass} h-3 ${widths[(index + column) % widths.length]}`} />
              ))}
            </div>
          ))}
        </div>
      )}
      {variant === "text" && (
        <div className="space-y-2">
          {indexes.slice(0, 3).map((index) => (
            <div key={index} className={`${blockClass} h-3 ${widths[index % widths.length]}`} />
          ))}
        </div>
      )}
    </div>
  );
}
