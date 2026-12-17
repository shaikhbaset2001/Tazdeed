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
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md bg-white border border-[#E5E1D6] rounded-lg p-6 shadow-xl space-y-4">
        <h3 id="confirm-dialog-title" className="text-lg font-semibold text-[#15221D]">
          {title}
        </h3>
        <p className="text-sm text-[#52635C] leading-relaxed">{description}</p>
        {details && details.length > 0 && (
          <ul className="text-xs text-[#15221D] bg-[#FAF8F3] border border-[#E5E1D6] rounded-md p-3 space-y-1.5">
            {details.map((item, idx) => (
              <li key={idx} className="leading-relaxed">
                · {item}
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-4 py-2 text-xs font-medium text-[#15221D] border border-[#E5E1D6] rounded-md hover:bg-[#FAF8F3] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`px-4 py-2 text-xs font-medium text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
              destructive
                ? 'bg-[#B91C1C] hover:bg-[#991B1B]'
                : 'bg-[#0F4C3A] hover:bg-[#0B3A2C]'
            }`}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
