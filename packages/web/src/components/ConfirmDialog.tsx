import { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  title: string;
  description: string;
  extraNote?: string;
  checkboxLabel?: string;
  checkboxChecked?: boolean;
  onCheckboxChange?: (checked: boolean) => void;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  title,
  description,
  extraNote,
  checkboxLabel,
  checkboxChecked = false,
  onCheckboxChange,
  confirmLabel = '确认',
  cancelLabel = '取消',
  danger = false,
  busy = false,
  error = null,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onCancel]);

  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="animate-pop-in w-full max-w-md overflow-hidden rounded-2xl border border-slate-700/70 bg-slate-900 shadow-2xl shadow-black/60"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-3">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1 ${
                danger
                  ? 'bg-rose-500/15 text-rose-400 ring-rose-500/35'
                  : 'bg-brand-500/15 text-brand-300 ring-brand-500/35'
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </span>
            <h2 className="text-sm font-semibold text-slate-100">{title}</h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-40"
            aria-label="关闭"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2.5 px-5 py-4 text-xs leading-relaxed text-slate-300">
          <p>{description}</p>
          {checkboxLabel && onCheckboxChange && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-700/80 bg-slate-950/70 px-3 py-2.5 text-xs text-slate-200 hover:border-slate-600">
              <input
                type="checkbox"
                disabled={busy}
                checked={checkboxChecked}
                onChange={(e) => onCheckboxChange(e.target.checked)}
                className="mt-0.5 shrink-0 accent-rose-500"
              />
              <span>{checkboxLabel}</span>
            </label>
          )}
          {extraNote && (
            <p className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-[13px] text-slate-400">
              {extraNote}
            </p>
          )}
          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-800 bg-slate-950/40 px-5 py-3.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onConfirm()}
            className={`rounded-xl px-4 py-2 text-xs font-medium text-white shadow transition disabled:opacity-50 ${
              danger
                ? 'bg-rose-600 hover:bg-rose-500'
                : 'bg-brand-600 hover:bg-brand-500'
            }`}
          >
            {busy ? '处理中...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
