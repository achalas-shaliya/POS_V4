import { Barcode } from "lucide-react";

type BarcodeIconButtonProps = {
  onClick: () => void;
  label?: string;
  className?: string;
  disabled?: boolean;
};

export function BarcodeIconButton({
  onClick,
  label = "Scan barcode",
  className = "",
  disabled = false,
}: BarcodeIconButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-surface hover:text-brand disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    >
      <Barcode className="h-4 w-4" strokeWidth={2} />
    </button>
  );
}
