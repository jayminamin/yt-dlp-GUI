import { AlertTriangle, Download, ListOrdered, Loader2, Search, X } from 'lucide-react';
import { useEffect } from 'react';
import type { ActiveOperationsSummary } from '../lib/api';
import { SquircleIcon } from './AppleControls';

interface QuitConfirmModalProps {
  open: boolean;
  summary: ActiveOperationsSummary | null;
  isPreviewTest?: boolean;
  stopping?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function QuitConfirmModal({
  open,
  summary,
  isPreviewTest = false,
  stopping = false,
  onCancel,
  onConfirm,
}: QuitConfirmModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !stopping) {
        event.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, stopping, onCancel]);

  if (!open) return null;

  const activeDownloads = summary?.activeDownloads ?? 0;
  const queuedDownloads = summary?.queuedDownloads ?? 0;
  const activeFetches = summary?.activeFetches ?? 0;
  const total = summary?.total ?? 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quit-confirm-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
      onClick={() => {
        if (!stopping) onCancel();
      }}
    >
      <div
        className="w-full max-w-[400px] overflow-hidden rounded-2xl border border-black/[0.1] bg-white shadow-2xl dark:border-white/[0.12] dark:bg-[#1F1F23]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
          <div className="flex items-center gap-3 min-w-0">
            <SquircleIcon icon={AlertTriangle} color="#FF9500" />
            <div className="min-w-0">
              <h2
                id="quit-confirm-title"
                className="text-sm font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]"
              >
                Stop active operations?
              </h2>
              <p className="mt-0.5 text-xs text-[#6E6E73] dark:text-[#98989D]">
                {total > 0
                  ? 'Quitting now will stop everything in progress.'
                  : 'Preview of the desktop quit confirmation prompt.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={stopping}
            onClick={onCancel}
            aria-label="Close"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#8E8E93] transition-colors hover:bg-black/[0.06] hover:text-[#1D1D1F] disabled:opacity-40 dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 pb-4">
          {total > 0 ? (
            <div className="divide-y divide-black/[0.06] rounded-xl border border-black/[0.07] bg-[#F5F6F8] dark:divide-white/[0.07] dark:border-white/[0.08] dark:bg-[#161619]">
              {activeDownloads > 0 && (
                <div className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                  <span className="flex items-center gap-2 text-[#1D1D1F] dark:text-[#F5F5F7]">
                    <Download className="h-3.5 w-3.5 text-[#007AFF] dark:text-[#409CFF]" />
                    Active downloads
                  </span>
                  <span className="font-semibold text-[#1D1D1F] tabular-nums dark:text-[#F5F5F7]">
                    {activeDownloads}
                  </span>
                </div>
              )}
              {queuedDownloads > 0 && (
                <div className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                  <span className="flex items-center gap-2 text-[#1D1D1F] dark:text-[#F5F5F7]">
                    <ListOrdered className="h-3.5 w-3.5 text-[#5856D6] dark:text-[#8E8CEB]" />
                    Queued downloads
                  </span>
                  <span className="font-semibold text-[#1D1D1F] tabular-nums dark:text-[#F5F5F7]">
                    {queuedDownloads}
                  </span>
                </div>
              )}
              {activeFetches > 0 && (
                <div className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                  <span className="flex items-center gap-2 text-[#1D1D1F] dark:text-[#F5F5F7]">
                    <Search className="h-3.5 w-3.5 text-[#FF9500] dark:text-[#FF9F0A]" />
                    Link fetches
                  </span>
                  <span className="font-semibold text-[#1D1D1F] tabular-nums dark:text-[#F5F5F7]">
                    {activeFetches}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-black/[0.07] bg-[#F5F6F8] px-3.5 py-3 text-xs text-[#6E6E73] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#98989D]">
              No active downloads or fetches right now. Start a download or fetch to see live counts here, or click <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">Stop &amp; Quit</span> to test cleanup.
            </div>
          )}

          {total > 0 && (
            <p className="mt-3 text-[11px] leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
              Interrupted downloads will be canceled and temporary files cleaned up. You can retry them anytime from the Queue.
            </p>
          )}
          {isPreviewTest && (
            <p className="mt-2 text-[11px] text-[#8E8E93] dark:text-[#78787F]">
              Preview mode: confirming stops active tasks and cleans temp files without closing this tab.
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-black/[0.07] bg-[#F5F6F8]/70 px-5 py-3 dark:border-white/[0.08] dark:bg-[#18181C]">
          <button
            type="button"
            disabled={stopping}
            onClick={onCancel}
            className="inline-flex h-8 items-center justify-center rounded-lg border border-black/[0.11] bg-white px-3.5 text-xs font-medium text-[#1D1D1F] transition-colors hover:bg-[#EAECEF] disabled:opacity-50 dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#F5F5F7] dark:hover:bg-[#34343B]"
          >
            Keep Running
          </button>
          <button
            type="button"
            disabled={stopping}
            onClick={onConfirm}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-[#FF3B30] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#E0342A] disabled:opacity-60 dark:bg-[#FF453A] dark:hover:bg-[#FF5B51]"
          >
            {stopping ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Stopping...</span>
              </>
            ) : (
              <span>Stop &amp; Quit</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
