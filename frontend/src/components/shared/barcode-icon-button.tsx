import { Barcode } from "lucide-react";

type BarcodeIconButtonProps = {
  onClick: () => void;
  label?: string;
  className?: string;
};

export function BarcodeIconButton({
  onClick,
  label = "Scan barcode",
  className = "",
}: BarcodeIconButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-surface hover:text-brand ${className}`}
    >
      <Barcode className="h-4 w-4" strokeWidth={2} />
    </button>
  );
}
