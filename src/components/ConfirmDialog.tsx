interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  details?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  details,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1E1B4B]/45 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full sm:max-w-md bg-white border-t sm:border border-[#E6E2D8] rounded-t-xl sm:rounded-lg p-6 shadow-xl space-y-4">
        <h3 id="confirm-dialog-title" className="font-display text-lg font-semibold text-[#1E1B4B]">
          {title}
        </h3>
        <p className="text-sm text-[#475569] leading-relaxed">{description}</p>
        {details && details.length > 0 && (
          <ul className="text-xs text-[#1E293B] bg-[#FAF9F6] border border-[#E6E2D8] rounded-md p-3 space-y-1.5">
            {details.map((item, idx) => (
              <li key={idx} className="leading-relaxed">
                · {item}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-11 px-4 py-2 text-xs font-medium text-[#1E293B] border border-[#E6E2D8] rounded-md hover:bg-[#FAF9F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`min-h-11 px-4 py-2 text-xs font-semibold text-[#FAF9F6] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
              destructive
                ? 'bg-[#B91C1C] hover:bg-[#991B1B]'
                : 'bg-[#1E1B4B] hover:bg-[#151238]'
            }`}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
