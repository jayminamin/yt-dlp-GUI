import {
  ArrowUp,
  Check,
  ChevronRight,
  Folder,
  FolderPlus,
  Home,
  Loader2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  createDeviceFolder,
  type DeviceFolderListing,
  listDeviceFolders,
} from '../lib/api';
import { HoverHelpText } from './AppleControls';

interface FolderExplorerModalProps {
  open: boolean;
  initialDir?: string;
  onClose: () => void;
  onSelectFolder: (folderPath: string) => Promise<boolean>;
}

export function FolderExplorerModal({
  open,
  initialDir,
  onClose,
  onSelectFolder,
}: FolderExplorerModalProps) {
  const [listing, setListing] = useState<DeviceFolderListing | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingSubmitting, setCreatingSubmitting] = useState(false);

  const loadDir = useCallback(async (dir?: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await listDeviceFolders(dir);
      setListing(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to read folders on device.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setCreatingFolder(false);
    setNewFolderName('');
    void loadDir(initialDir);
  }, [open, initialDir, loadDir]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const currentDir = listing?.currentDir ?? '';
  const homeDir = listing?.homeDir ?? '';
  const relativeParts =
    currentDir && homeDir && currentDir.startsWith(homeDir)
      ? currentDir
          .slice(homeDir.length)
          .split(/[\\/]+/)
          .filter(Boolean)
      : [];

  const handleChooseCurrent = async () => {
    if (!currentDir) return;
    setSaving(true);
    setError(null);
    try {
      const ok = await onSelectFolder(currentDir);
      if (ok) onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSubfolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentDir || !newFolderName.trim()) return;
    setCreatingSubmitting(true);
    setError(null);
    try {
      const created = await createDeviceFolder(currentDir, newFolderName.trim());
      setNewFolderName('');
      setCreatingFolder(false);
      await loadDir(created.path);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not create folder.',
      );
    } finally {
      setCreatingSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mf-folder-explorer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-black/[0.1] bg-white shadow-2xl dark:border-white/[0.12] dark:bg-[#1E1E22]">
        <div className="flex items-center justify-between border-b border-black/[0.07] px-4 py-3.5 dark:border-white/[0.08]">
          <h2
            id="mf-folder-explorer-title"
            className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
          >
            Choose Download Folder
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close folder chooser"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#8E8E93] hover:bg-black/[0.06] hover:text-[#1D1D1F] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation / Breadcrumbs */}
        <div className="flex items-center gap-2 border-b border-black/[0.06] bg-[#F5F5F7]/70 px-4 py-2.5 dark:border-white/[0.07] dark:bg-[#141416]/70">
          <HoverHelpText side="bottom" description="Go up one folder">
            <button
              type="button"
              disabled={!listing?.parentDir || loading}
              onClick={() => listing?.parentDir && void loadDir(listing.parentDir)}
              aria-label="Go to parent folder"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-black/[0.08] bg-white text-[#1D1D1F] hover:bg-[#E8E8ED] disabled:opacity-40 dark:border-white/[0.1] dark:bg-[#2C2C32] dark:text-[#F5F5F7] dark:hover:bg-[#36363E]"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
          </HoverHelpText>

          <HoverHelpText side="bottom" description="Jump to your home directory">
            <button
              type="button"
              disabled={loading || currentDir === homeDir}
              onClick={() => homeDir && void loadDir(homeDir)}
              aria-label="Go to home folder"
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-black/[0.08] bg-white px-2 text-xs font-medium text-[#1D1D1F] hover:bg-[#E8E8ED] disabled:opacity-50 dark:border-white/[0.1] dark:bg-[#2C2C32] dark:text-[#F5F5F7] dark:hover:bg-[#36363E]"
            >
              <Home className="h-3.5 w-3.5 text-[#007AFF] dark:text-[#0A84FF]" />
              <span>Home</span>
            </button>
          </HoverHelpText>

          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto text-xs text-[#6E6E73] dark:text-[#98989D]">
            {relativeParts.map((part, idx) => {
              const target = `${homeDir}/${relativeParts.slice(0, idx + 1).join('/')}`;
              const isLast = idx === relativeParts.length - 1;
              return (
                <div key={target} className="flex items-center gap-1 shrink-0">
                  <ChevronRight className="h-3 w-3 opacity-60" />
                  <button
                    type="button"
                    onClick={() => void loadDir(target)}
                    className={`rounded px-1.5 py-0.5 transition-colors ${
                      isLast
                        ? 'font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]'
                        : 'hover:bg-black/[0.06] hover:text-[#1D1D1F] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]'
                    }`}
                  >
                    {part}
                  </button>
                </div>
              );
            })}
          </div>

          <HoverHelpText side="bottom" align="right" description="Create a new subfolder here">
            <button
              type="button"
              onClick={() => setCreatingFolder((prev) => !prev)}
              aria-label="Create new folder"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-black/[0.08] bg-white text-[#1D1D1F] hover:bg-[#E8E8ED] dark:border-white/[0.1] dark:bg-[#2C2C32] dark:text-[#F5F5F7] dark:hover:bg-[#36363E]"
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </button>
          </HoverHelpText>
        </div>

        {creatingFolder && (
          <form
            onSubmit={(e) => void handleCreateSubfolder(e)}
            className="flex items-center gap-2 border-b border-black/[0.06] bg-[#F5F5F7]/40 px-4 py-2.5 dark:border-white/[0.07] dark:bg-[#141416]/40"
          >
            <HoverHelpText
              side="bottom"
              description="Enter a name for the new subfolder"
              className="min-w-0 flex-1"
            >
              <input
                type="text"
                autoFocus
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="New folder name..."
                aria-label="New folder name"
                className="h-8 w-full min-w-0 rounded-lg border border-black/[0.1] bg-white px-2.5 text-xs text-[#1D1D1F] placeholder:text-[#8E8E93] focus:border-[#007AFF] focus:bg-white focus:outline-none dark:border-white/[0.1] dark:bg-[#141416] dark:text-[#F5F5F7] dark:focus:border-[#0A84FF] dark:focus:bg-[#18181C]"
              />
            </HoverHelpText>
            <button
              type="button"
              onClick={() => {
                setCreatingFolder(false);
                setNewFolderName('');
              }}
              className="h-8 rounded-lg px-2.5 text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-[#F5F5F7]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingSubmitting || !newFolderName.trim()}
              className="inline-flex h-8 items-center rounded-lg bg-[#007AFF] px-3 text-xs font-semibold text-white hover:bg-[#0066D6] disabled:opacity-50 dark:bg-[#0A84FF]"
            >
              Create
            </button>
          </form>
        )}

        {/* Directory List */}
        <div className="max-h-72 min-h-[200px] overflow-y-auto p-2">
          {error && (
            <p className="px-2 py-2 text-xs text-[#D70015] dark:text-[#FF453A]">
              {error}
            </p>
          )}

          {loading ? (
            <div className="flex h-44 items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-[#8E8E93]" />
            </div>
          ) : listing && listing.folders.length === 0 ? (
            <div className="flex h-44 flex-col items-center justify-center gap-1.5 text-center text-xs text-[#8E8E93]">
              <Folder className="h-7 w-7 opacity-40" />
              <span>No subfolders here</span>
            </div>
          ) : (
            <div className="space-y-0.5">
              {listing?.folders.map((folder) => {
                const isActive = folder.path === listing.activeDownloadDir;
                return (
                  <button
                    key={folder.path}
                    type="button"
                    onClick={() => void loadDir(folder.path)}
                    className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-black/[0.045] dark:hover:bg-white/[0.06]"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Folder className="h-4 w-4 shrink-0 text-[#007AFF] dark:text-[#0A84FF]" />
                      <span className="truncate text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {folder.name}
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {isActive && (
                        <span className="text-[11px] font-medium text-[#34C759]">
                          Current
                        </span>
                      )}
                      <ChevronRight className="h-3.5 w-3.5 text-[#8E8E93]" />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.07] px-4 py-3 dark:border-white/[0.08]">
          <span className="min-w-0 flex-1 truncate text-[11px] text-[#6E6E73] dark:text-[#98989D]">
            {currentDir || 'Loading...'}
          </span>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="h-8 rounded-lg px-3 text-xs font-medium text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:bg-white/[0.07] dark:hover:text-[#F5F5F7]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!currentDir || saving || loading}
              onClick={() => void handleChooseCurrent()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#007AFF] px-3.5 text-xs font-semibold text-white hover:bg-[#0066D6] disabled:opacity-50 dark:bg-[#0A84FF]"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              <span>Choose Folder</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
