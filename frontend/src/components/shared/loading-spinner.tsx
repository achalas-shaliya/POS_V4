type LoadingSpinnerProps = {
  label?: string;
  size?: "sm" | "md";
  className?: string;
};

export function LoadingSpinner({
  label = "Loading...",
  size = "md",
  className = "",
}: LoadingSpinnerProps) {
  const spinnerSize = size === "sm" ? "h-4 w-4" : "h-5 w-5";

  return (
    <span role="status" className={`inline-flex items-center gap-2 ${className}`}>
      <span
        aria-hidden="true"
        className={`${spinnerSize} shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none`}
      />
      <span>{label}</span>
    </span>
  );
}
