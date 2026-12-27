import {
  Activity,
  ArrowDownCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Disc3,
  Download,
  FileArchive,
  Film,
  FolderOpen,
  Music,
  OctagonX,
  RotateCcw,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { DownloadJob } from '../../shared/types';
import { formatFileSize } from '../lib/api';
import { AppleSelect, GroupedCard, HoverHelpText } from './AppleControls';
import { ErrorSummaryTooltip, summarizeErrorMessage } from './ErrorSummaryTooltip';

interface AppleQueueViewProps {
  jobs: DownloadJob[];
  isOffline?: boolean;
  onCancelJob: (id: string) => void;
  onRetryJob: (id: string) => void;
  onRetryFailed?: () => void;
  onRemoveJob: (id: string) => void;
  onClearFinished: () => void;
  onStopAll?: () => void;
  stoppingAll?: boolean;
  onGoToDownload: () => void;
}

type QueueFilter = 'all' | 'active' | 'completed' | 'failed';
type QueueSort = 'newest' | 'oldest' | 'title' | 'progress';

function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 B/s';
  return `${formatFileSize(bytesPerSec)}/s`;
}

function formatRelativeTime(timestampMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function AppleQueueView({
  jobs,
  isOffline = false,
  onCancelJob,
  onRetryJob,
  onRetryFailed,
  onRemoveJob,
  onClearFinished,
  onStopAll,
  stoppingAll = false,
  onGoToDownload,
}: AppleQueueViewProps) {
  const [filter, setFilter] = useState<QueueFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<QueueSort>('newest');
  const [expandedJobs, setExpandedJobs] = useState<Record<string, boolean>>({});
  const isDesktop = Boolean(window.mediaforgeDesktop?.isDesktop);

  const toggleExpandedJob = (id: string) => {
    setExpandedJobs((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const stats = useMemo(() => {
    let liveBytesPerSec = 0;
    let activeCount = 0;
    let completedCount = 0;
    let failedCount = 0;

    for (const job of jobs) {
      if (
        job.status === 'queued' ||
        job.status === 'downloading' ||
        job.status === 'merging'
      ) {
        activeCount += 1;
      }
      if (job.status === 'downloading' && job.speedBytesPerSec > 0) {
        liveBytesPerSec += job.speedBytesPerSec;
      }
      if (job.status === 'completed') {
        completedCount += 1;
      }
      if (job.status === 'failed' || job.status === 'canceled') {
        failedCount += 1;
      }
    }

    return {
      liveSpeedLabel: formatSpeed(liveBytesPerSec),
      activeCount,
      completedCount,
      failedCount,
    };
  }, [jobs]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const byStatus = jobs.filter((job) => {
      if (filter === 'active') {
        return (
          job.status === 'queued' ||
          job.status === 'downloading' ||
          job.status === 'merging'
        );
      }
      if (filter === 'completed') {
        return job.status === 'completed';
      }
      if (filter === 'failed') {
        return job.status === 'failed' || job.status === 'canceled';
      }
      return true;
    });

    const bySearch = q
      ? byStatus.filter(
          (job) =>
            job.title.toLowerCase().includes(q) ||
            job.author.toLowerCase().includes(q) ||
            job.qualitySummary.toLowerCase().includes(q),
        )
      : byStatus;

    const sorted = [...bySearch];
    sorted.sort((a, b) => {
      if (sortBy === 'oldest') return a.createdAt - b.createdAt;
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'progress') return b.progress - a.progress;
      return b.createdAt - a.createdAt;
    });

    return sorted;
  }, [jobs, filter, searchQuery, sortBy]);

  const hasFinished = stats.completedCount + stats.failedCount > 0;
  const hasActiveFilters = filter !== 'all' || searchQuery.trim().length > 0;

  return (
    <div className="space-y-3.5 sm:space-y-5">
      {/* Live Speed & Queue Summary Cards */}
      <div className="grid grid-cols-3 divide-x divide-black/[0.07] rounded-xl border border-black/[0.09] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.04)] sm:rounded-2xl dark:divide-white/[0.08] dark:border-white/[0.09] dark:bg-[#1F1F23] dark:shadow-[0_1px_3px_rgba(0,0,0,0.28)]">
        <div className="px-2.5 py-2 sm:px-4 sm:py-3.5">
          <div className="flex items-center gap-1 sm:gap-1.5">
            <Activity className="h-3 w-3 text-[#007AFF] sm:h-3.5 sm:w-3.5 dark:text-[#409CFF]" />
            <HoverHelpText
              side="bottom"
              description="Combined transfer rate across all currently active downloads"
            >
              <p className="text-[10px] font-medium text-[#6E6E73] sm:text-[11px] dark:text-[#98989D]">
                Live Speed
              </p>
            </HoverHelpText>
          </div>
          <p className="mt-0.5 text-xs font-semibold tabular-nums text-[#007AFF] sm:mt-1 sm:text-base dark:text-[#409CFF]">
            {stats.liveSpeedLabel}
          </p>
        </div>

        <div className="px-2.5 py-2 sm:px-4 sm:py-3.5">
          <div className="flex items-center gap-1 sm:gap-1.5">
            <ArrowDownCircle className="h-3 w-3 text-[#5856D6] sm:h-3.5 sm:w-3.5 dark:text-[#7D7AFF]" />
            <HoverHelpText
              side="bottom"
              description="Downloads currently queued, transferring, or merging streams"
            >
              <p className="text-[10px] font-medium text-[#6E6E73] sm:text-[11px] dark:text-[#98989D]">
                In Progress
              </p>
            </HoverHelpText>
          </div>
          <p className="mt-0.5 text-xs font-semibold tabular-nums text-[#1D1D1F] sm:mt-1 sm:text-base dark:text-[#F5F5F7]">
            {stats.activeCount}
          </p>
        </div>

        <div className="px-2.5 py-2 sm:px-4 sm:py-3.5">
          <div className="flex items-center gap-1 sm:gap-1.5">
            <CheckCircle2 className="h-3 w-3 text-[#248A3D] sm:h-3.5 sm:w-3.5 dark:text-[#30D158]" />
            <HoverHelpText
              side="bottom"
              align="right"
              description="Completed files saved and ready to view"
            >
              <p className="text-[10px] font-medium text-[#6E6E73] sm:text-[11px] dark:text-[#98989D]">
                Completed
              </p>
            </HoverHelpText>
          </div>
          <p className="mt-0.5 text-xs font-semibold tabular-nums text-[#248A3D] sm:mt-1 sm:text-base dark:text-[#30D158]">
            {stats.completedCount}
          </p>
        </div>
      </div>

      {/* Filter Dropdown, Search, Sort & Bulk Toolbar */}
      <div className="rounded-xl border border-black/[0.09] bg-white p-2 shadow-[0_1px_3px_rgba(0,0,0,0.04)] sm:rounded-2xl sm:p-3 dark:border-white/[0.09] dark:bg-[#1F1F23] dark:shadow-[0_1px_3px_rgba(0,0,0,0.28)]">
        <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 sm:flex-nowrap sm:gap-2">
            <AppleSelect
              ariaLabel="Filter downloads"
              value={filter}
              onChange={(val) => setFilter(val as QueueFilter)}
              description="Filter queue items by status"
              options={[
                { value: 'all', label: `All (${jobs.length})` },
                { value: 'active', label: `Active (${stats.activeCount})` },
                { value: 'completed', label: `Completed (${stats.completedCount})` },
                { value: 'failed', label: `Failed (${stats.failedCount})` },
              ]}
              className="w-[108px] shrink-0 sm:w-[140px]"
            />

            <HoverHelpText
              description="Filter queue items by title, creator, or format"
              className="min-w-[110px] flex-1 sm:min-w-[140px]"
            >
              <div className="flex h-7 w-full items-center rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2 focus-within:border-[#007AFF] focus-within:bg-white sm:h-8 sm:px-2.5 dark:border-white/[0.1] dark:bg-[#141417] dark:focus-within:border-[#0A84FF] dark:focus-within:bg-[#18181C]">
                <Search className="h-3 w-3 shrink-0 text-[#8E8E93] sm:h-3.5 sm:w-3.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search queue..."
                  aria-label="Search queue"
                  className="h-full min-w-0 flex-1 bg-transparent px-1.5 text-[11px] text-[#1D1D1F] placeholder:text-[#8E8E93] focus:outline-none sm:px-2 sm:text-xs dark:text-[#F5F5F7]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="inline-flex h-5 w-5 items-center justify-center rounded text-[#8E8E93] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </HoverHelpText>

            <AppleSelect
              ariaLabel="Sort downloads"
              value={sortBy}
              onChange={(val) => setSortBy(val as QueueSort)}
              description="Sort the download list"
              align="right"
              options={[
                { value: 'newest', label: 'Newest First' },
                { value: 'oldest', label: 'Oldest First' },
                { value: 'title', label: 'Title (A–Z)' },
                { value: 'progress', label: 'Progress' },
              ]}
              className="w-[108px] shrink-0 sm:w-[134px]"
            />
          </div>

          {((stats.activeCount > 0 && onStopAll) ||
            (stats.failedCount > 0 && onRetryFailed) ||
            hasFinished) && (
            <div className="flex items-center gap-1.5 shrink-0 ml-auto sm:gap-2">
              {stats.activeCount > 0 && onStopAll && (
                <HoverHelpText
                  align="right"
                  description="Immediately force-stop all active downloads, queued items, and fetches"
                >
                  <button
                    type="button"
                    disabled={stoppingAll}
                    onClick={onStopAll}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#FF3B30]/30 bg-[#FF3B30]/[0.1] px-2 text-[11px] font-semibold text-[#D70015] transition-colors hover:bg-[#FF3B30]/[0.18] disabled:opacity-50 sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-xs dark:border-[#FF453A]/35 dark:bg-[#FF453A]/15 dark:text-[#FF6961] dark:hover:bg-[#FF453A]/25 whitespace-nowrap shrink-0"
                  >
                    <OctagonX className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                    <span>{stoppingAll ? 'Stopping...' : 'Stop All'}</span>
                  </button>
                </HoverHelpText>
              )}
              {stats.failedCount > 0 && onRetryFailed && (
                <HoverHelpText
                  align="right"
                  description={
                    isOffline
                      ? "You're offline. Reconnect to retry downloads."
                      : 'Re-queue all failed or canceled downloads'
                  }
                >
                  <button
                    type="button"
                    disabled={isOffline}
                    onClick={onRetryFailed}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#007AFF]/25 bg-[#007AFF]/[0.08] px-2 text-[11px] font-medium text-[#007AFF] hover:bg-[#007AFF]/[0.14] disabled:cursor-not-allowed disabled:opacity-45 sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-xs dark:border-[#0A84FF]/30 dark:bg-[#0A84FF]/15 dark:text-[#66B2FF] whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                    <span>Retry Failed</span>
                  </button>
                </HoverHelpText>
              )}

              {hasFinished && (
                <HoverHelpText
                  align="right"
                  description="Remove all completed, failed, and canceled items from this list"
                >
                  <button
                    type="button"
                    onClick={onClearFinished}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2 text-[11px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#E5E7EB] sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-xs dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#F5F5F7] dark:hover:bg-[#34343B] whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                    <span>Clear Done</span>
                  </button>
                </HoverHelpText>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Queue List or Empty State */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-black/[0.14] bg-white/85 px-4 py-10 text-center sm:rounded-2xl sm:px-6 sm:py-14 dark:border-white/[0.12] dark:bg-[#1F1F23]/85">
          <Download className="mx-auto h-7 w-7 text-[#8E8E93] sm:h-8 sm:w-8" />
          <p className="mt-2.5 text-[13px] font-semibold text-[#1D1D1F] sm:mt-3 sm:text-sm dark:text-[#F5F5F7]">
            {jobs.length === 0 ? 'Queue is empty' : 'No matching downloads'}
          </p>
          <p className="mt-1 text-[11px] text-[#6E6E73] sm:text-xs dark:text-[#98989D]">
            {jobs.length === 0
              ? 'Paste a media link in Downloads to start your first transfer.'
              : 'No items match the current filter or search text.'}
          </p>
          {jobs.length === 0 ? (
            <HoverHelpText description="Switch to Downloads to paste and fetch media links">
              <button
                type="button"
                onClick={onGoToDownload}
                className="mt-3.5 inline-flex h-8 items-center rounded-lg bg-[#007AFF] px-3.5 text-[11px] font-semibold text-white hover:bg-[#0066D6] sm:mt-4 sm:h-9 sm:rounded-xl sm:px-4 sm:text-xs dark:bg-[#0A84FF]"
              >
                Go to Downloads
              </button>
            </HoverHelpText>
          ) : (
            hasActiveFilters && (
              <HoverHelpText description="Show all downloads and clear search text">
                <button
                  type="button"
                  onClick={() => {
                    setFilter('all');
                    setSearchQuery('');
                  }}
                  className="mt-3.5 inline-flex h-8 items-center rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-3.5 text-[11px] font-semibold text-[#1D1D1F] transition-colors hover:bg-[#E5E7EB] sm:mt-4 sm:h-9 sm:rounded-xl sm:px-4 sm:text-xs dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#F5F5F7] dark:hover:bg-[#34343B]"
                >
                  Reset Filters
                </button>
              </HoverHelpText>
            )
          )}
        </div>
      ) : (
        <GroupedCard>
          {filtered.map((job) => {
            const isActive =
              job.status === 'queued' ||
              job.status === 'downloading' ||
              job.status === 'merging';

            const statusBadge =
              job.status === 'completed'
                ? {
                    label: 'Completed',
                    className: 'bg-[#248A3D]/12 text-[#248A3D] dark:bg-[#30D158]/20 dark:text-[#30D158]',
                  }
                : job.status === 'failed'
                  ? {
                      label: 'Failed',
                      className: 'bg-[#D70015]/12 text-[#D70015] dark:bg-[#FF453A]/20 dark:text-[#FF453A]',
                    }
                  : job.status === 'canceled'
                    ? {
                        label: 'Canceled',
                        className: 'bg-black/[0.06] text-[#6E6E73] dark:bg-white/[0.1] dark:text-[#98989D]',
                      }
                    : job.status === 'merging'
                      ? {
                          label: 'Merging',
                          className: 'bg-[#5856D6]/12 text-[#5856D6] dark:bg-[#5E5CE6]/20 dark:text-[#9A99FF]',
                        }
                      : job.status === 'queued'
                        ? {
                            label: 'Queued',
                            className: 'bg-black/[0.06] text-[#6E6E73] dark:bg-white/[0.1] dark:text-[#98989D]',
                          }
                        : {
                            label: `${Math.round(job.progress)}%`,
                            className: 'bg-[#007AFF]/12 text-[#007AFF] dark:bg-[#0A84FF]/22 dark:text-[#66B2FF]',
                          };

            return (
              <div
                key={job.id}
                className="p-2.5 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-black/[0.015] sm:p-4 sm:first:rounded-t-2xl sm:last:rounded-b-2xl dark:hover:bg-white/[0.02]"
              >
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3.5">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3.5">
                    <div className="relative aspect-video w-16 shrink-0 overflow-hidden rounded-lg border border-black/[0.09] bg-[#E8EBF0] sm:w-28 sm:rounded-xl dark:border-white/[0.1] dark:bg-[#141417]">
                      {job.thumbnail ? (
                        <img
                          src={job.thumbnail}
                          alt={job.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          {job.engine === 'spotdl' ? (
                            <Disc3 className="h-4 w-4 text-[#1DB954] sm:h-5 sm:w-5" />
                          ) : (
                            <Film className="h-4 w-4 text-[#8E8E93] sm:h-5 sm:w-5" />
                          )}
                        </div>
                      )}

                      {job.status === 'downloading' && (
                        <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1 py-0.5 text-[9px] font-semibold text-white tabular-nums backdrop-blur-xs sm:bottom-1.5 sm:right-1.5 sm:px-1.5 sm:text-[10px]">
                          {Math.round(job.progress)}%
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-0.5 sm:space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="min-w-0 flex-1 truncate text-[13px] font-semibold text-[#1D1D1F] sm:text-sm dark:text-[#F5F5F7]">
                          {job.title}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#6E6E73] sm:gap-x-2 sm:gap-y-1 sm:text-xs dark:text-[#98989D]">
                        {job.author && (
                          <>
                            <span className="max-w-[130px] truncate font-medium text-[#1D1D1F]/80 sm:max-w-[160px] dark:text-[#F5F5F7]/80">
                              {job.author}
                            </span>
                            <span>·</span>
                          </>
                        )}
                        <span>{job.qualitySummary}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 text-[10.5px] sm:text-[11px]">
                          <Clock className="h-3 w-3" />
                          {formatRelativeTime(job.completedAt ?? job.createdAt)}
                        </span>
                      </div>

                      <div className="flex min-w-0 flex-nowrap items-center gap-1.5 text-[11px] tabular-nums sm:gap-2 sm:text-xs">
                        <span
                          className={`inline-flex h-5 shrink-0 items-center gap-1 rounded-md px-1.5 text-[10px] font-semibold sm:h-[22px] sm:text-[11px] whitespace-nowrap ${
                            job.status === 'queued' && (job.retryCount ?? 0) > 0
                              ? 'bg-[#FF9500]/15 text-[#C96A00] dark:bg-[#FF9F0A]/20 dark:text-[#FFB340]'
                              : statusBadge.className
                          }`}
                        >
                          {job.status === 'completed' && (
                            <CheckCircle2 className="h-3 w-3 shrink-0" />
                          )}
                          {job.status === 'failed' && (
                            <XCircle className="h-3 w-3 shrink-0" />
                          )}
                          <span>
                            {job.status === 'downloading'
                              ? `Downloading · ${Math.round(job.progress)}%`
                              : job.status === 'queued' && (job.retryCount ?? 0) > 0
                                ? `Retrying (${job.retryCount})`
                                : statusBadge.label}
                          </span>
                        </span>

                        {job.errorMessage && (
                          <ErrorSummaryTooltip
                            side="bottom"
                            error={job.errorMessage}
                            className="min-w-0 max-w-full"
                          >
                            <span className="inline-flex h-5 max-w-full items-center rounded-md border border-[#D70015]/15 bg-[#D70015]/[0.07] px-2 text-[10px] font-medium text-[#D70015] sm:h-[22px] sm:text-[11px] dark:border-[#FF453A]/20 dark:bg-[#FF453A]/15 dark:text-[#FF6961]">
                              <span className="truncate">
                                {summarizeErrorMessage(job.errorMessage)}
                              </span>
                            </span>
                          </ErrorSummaryTooltip>
                        )}

                        {job.status === 'downloading' && (
                          <span className="truncate text-[10.5px] tabular-nums text-[#6E6E73] sm:text-[11px] dark:text-[#98989D]">
                            {job.speed ? `${job.speed}` : ''}
                            {job.eta ? ` · ETA ${job.eta}` : ''}
                            {job.downloadedSize
                              ? ` · ${job.downloadedSize}${
                                  job.fileSize && job.fileSize !== '—'
                                    ? ` / ${job.fileSize}`
                                    : ''
                                }`
                              : ''}
                          </span>
                        )}

                        {job.status === 'completed' && (
                          <span className="truncate text-[10.5px] tabular-nums text-[#6E6E73] sm:text-[11px] dark:text-[#98989D]">
                            {job.fileSize && job.fileSize !== '—'
                              ? job.fileSize
                              : 'Saved'}
                            {(job.outputFiles?.length ?? 0) > 1
                              ? ` · ${job.outputFiles!.length} files`
                              : ''}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Row Actions */}
                  <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 shrink-0">
                    {job.status === 'completed' && (job.outputFiles?.length ?? 0) > 1 && (
                      <button
                        type="button"
                        onClick={() => toggleExpandedJob(job.id)}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2 text-[11px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#E5E7EB] sm:h-8 sm:px-2.5 sm:text-xs dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#F5F5F7] dark:hover:bg-[#34343B] whitespace-nowrap shrink-0"
                      >
                        {expandedJobs[job.id] ? (
                          <ChevronUp className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                        ) : (
                          <ChevronDown className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                        )}
                        <span>{job.outputFiles!.length} Files</span>
                      </button>
                    )}

                    {job.status === 'completed' &&
                      (isDesktop && (job.outputDir || job.localFilePath) ? (
                        <HoverHelpText
                          align="right"
                          description={
                            (job.outputFiles?.length ?? 0) > 1
                              ? 'Open this download subfolder in your file manager'
                              : 'Reveal the downloaded file in your file manager'
                          }
                        >
                          <button
                            type="button"
                            onClick={() => {
                              const target =
                                (job.outputFiles?.length ?? 0) > 1 && job.outputDir
                                  ? job.outputDir
                                  : job.localFilePath || job.outputDir!;
                              if ((job.outputFiles?.length ?? 0) > 1 && window.mediaforgeDesktop?.openFolder) {
                                void window.mediaforgeDesktop.openFolder(target);
                              } else {
                                void window.mediaforgeDesktop?.showInFolder(target);
                              }
                            }}
                            className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#007AFF] px-2.5 text-[11px] font-semibold text-white hover:bg-[#0066D6] sm:h-8 sm:gap-1.5 sm:px-3 sm:text-xs dark:bg-[#0A84FF] whitespace-nowrap shrink-0"
                          >
                            <FolderOpen className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                            <span>Open Folder</span>
                          </button>
                        </HoverHelpText>
                      ) : (job.outputFiles?.length ?? 0) > 1 ? (
                        <HoverHelpText
                          align="right"
                          description="Download all files from this job as a single ZIP archive"
                        >
                          <a
                            href={`/api/jobs/${encodeURIComponent(job.id)}/zip`}
                            className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#007AFF] px-2.5 text-[11px] font-semibold text-white hover:bg-[#0066D6] sm:h-8 sm:gap-1.5 sm:px-3 sm:text-xs dark:bg-[#0A84FF] whitespace-nowrap shrink-0"
                          >
                            <FileArchive className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                            <span>Download ZIP</span>
                          </a>
                        </HoverHelpText>
                      ) : (
                        <HoverHelpText
                          align="right"
                          description="Save the finished media file to your device"
                        >
                          <a
                            href={`/api/jobs/${encodeURIComponent(job.id)}/file`}
                            download={job.outputFileName ?? undefined}
                            className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#007AFF] px-2.5 text-[11px] font-semibold text-white hover:bg-[#0066D6] sm:h-8 sm:gap-1.5 sm:px-3 sm:text-xs dark:bg-[#0A84FF] whitespace-nowrap shrink-0"
                          >
                            <Download className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                            <span>Save File</span>
                          </a>
                        </HoverHelpText>
                      ))}

                    {isActive && (
                      <HoverHelpText
                        align="right"
                        description="Stop this active download"
                      >
                        <button
                          type="button"
                          onClick={() => onCancelJob(job.id)}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2.5 text-[11px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#E5E7EB] sm:h-8 sm:px-3 sm:text-xs dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#F5F5F7] dark:hover:bg-[#34343B] whitespace-nowrap shrink-0"
                        >
                          <X className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                          <span>Cancel</span>
                        </button>
                      </HoverHelpText>
                    )}

                    {(job.status === 'failed' || job.status === 'canceled') && (
                      <HoverHelpText
                        align="right"
                        description={
                          isOffline
                            ? "You're offline. Reconnect to retry this download."
                            : 'Retry downloading this item'
                        }
                      >
                        <button
                          type="button"
                          disabled={isOffline}
                          onClick={() => onRetryJob(job.id)}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2.5 text-[11px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#E5E7EB] disabled:cursor-not-allowed disabled:opacity-45 sm:h-8 sm:px-3 sm:text-xs dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#F5F5F7] dark:hover:bg-[#34343B] whitespace-nowrap shrink-0"
                        >
                          <RotateCcw className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                          <span>Retry</span>
                        </button>
                      </HoverHelpText>
                    )}

                    {!isActive && (
                      <HoverHelpText
                        align="right"
                        description="Remove this item from the queue history"
                      >
                        <button
                          type="button"
                          onClick={() => onRemoveJob(job.id)}
                          aria-label={`Remove ${job.title}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#8E8E93] hover:bg-black/[0.05] hover:text-[#D70015] sm:h-8 sm:w-8 dark:hover:bg-white/[0.08] dark:hover:text-[#FF453A]"
                        >
                          <Trash2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                        </button>
                      </HoverHelpText>
                    )}
                  </div>
                </div>

                {isActive && (
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.08] dark:bg-white/[0.1]">
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${
                        job.status === 'merging'
                          ? 'animate-pulse bg-[#5856D6] dark:bg-[#5E5CE6]'
                          : job.status === 'queued'
                            ? 'bg-[#8E8E93]/60'
                            : 'bg-[#007AFF] dark:bg-[#0A84FF]'
                      }`}
                      style={{
                        width:
                          job.status === 'merging'
                            ? '100%'
                            : `${Math.max(4, job.progress)}%`,
                      }}
                    />
                  </div>
                )}

                {job.status === 'completed' &&
                  expandedJobs[job.id] &&
                  (job.outputFiles?.length ?? 0) > 1 && (
                    <div className="mt-2.5 overflow-hidden rounded-xl border border-black/[0.08] bg-[#F7F8FA] dark:border-white/[0.08] dark:bg-[#141417]">
                      <div className="flex items-center justify-between border-b border-black/[0.06] px-3 py-1.5 text-[10.5px] font-semibold text-[#6E6E73] sm:text-[11px] dark:border-white/[0.07] dark:text-[#98989D]">
                        <span>Downloaded Files ({job.outputFiles!.length})</span>
                        <a
                          href={`/api/jobs/${encodeURIComponent(job.id)}/zip`}
                          className="inline-flex items-center gap-1 font-semibold text-[#007AFF] hover:underline dark:text-[#409CFF]"
                        >
                          <FileArchive className="h-3 w-3" />
                          <span>Save All (.zip)</span>
                        </a>
                      </div>
                      <ul className="max-h-52 divide-y divide-black/[0.05] overflow-y-auto dark:divide-white/[0.06]">
                        {job.outputFiles!.map((file) => (
                          <li
                            key={file.relativePath}
                            className="flex items-center justify-between gap-2 px-3 py-2 text-[11px] sm:text-xs"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-2">
                              <Music className="h-3.5 w-3.5 shrink-0 text-[#8E8E93]" />
                              <span className="truncate font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                                {file.fileName}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-2.5">
                              <span className="text-[10.5px] tabular-nums text-[#6E6E73] dark:text-[#98989D]">
                                {file.fileSize}
                              </span>
                              <a
                                href={`/api/jobs/${encodeURIComponent(job.id)}/file?file=${encodeURIComponent(file.relativePath)}`}
                                download={file.fileName}
                                className="inline-flex items-center gap-1 rounded-md border border-black/[0.1] bg-white px-2 py-0.5 text-[10.5px] font-semibold text-[#1D1D1F] hover:bg-[#EAECEF] dark:border-white/[0.12] dark:bg-[#26262C] dark:text-[#F5F5F7] dark:hover:bg-[#32323A]"
                              >
                                <Download className="h-3 w-3" />
                                <span>Save</span>
                              </a>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
              </div>
            );
          })}
        </GroupedCard>
      )}
    </div>
  );
}
