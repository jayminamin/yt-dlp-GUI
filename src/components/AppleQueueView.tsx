import {
  Activity,
  ArrowDownCircle,
  CheckCircle2,
  Clock,
  Download,
  Film,
  FolderOpen,
  RotateCcw,
  Search,
  Trash2,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { DownloadJob } from '../../shared/types';
import { formatFileSize } from '../lib/api';
import { AppleSelect, GroupedCard, HoverHelpText } from './AppleControls';

interface AppleQueueViewProps {
  jobs: DownloadJob[];
  onCancelJob: (id: string) => void;
  onRetryJob: (id: string) => void;
  onRetryFailed?: () => void;
  onRemoveJob: (id: string) => void;
  onClearFinished: () => void;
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
  onCancelJob,
  onRetryJob,
  onRetryFailed,
  onRemoveJob,
  onClearFinished,
  onGoToDownload,
}: AppleQueueViewProps) {
  const [filter, setFilter] = useState<QueueFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<QueueSort>('newest');
  const isDesktop = Boolean(window.mediaforgeDesktop?.isDesktop);

  const stats = useMemo(() => {
    let liveBytesPerSec = 0;
    let peakBytesPerSec = 0;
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
      if (job.peakSpeedBytesPerSec > peakBytesPerSec) {
        peakBytesPerSec = job.peakSpeedBytesPerSec;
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
      peakSpeedLabel: peakBytesPerSec > 0 ? formatSpeed(peakBytesPerSec) : '—',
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

  const filterTabs: Array<{
    id: QueueFilter;
    label: string;
    count: number;
    description: string;
  }> = [
    {
      id: 'all',
      label: 'All',
      count: jobs.length,
      description: 'Show every download in the queue',
    },
    {
      id: 'active',
      label: 'Active',
      count: stats.activeCount,
      description: 'Show queued, downloading, and merging items',
    },
    {
      id: 'completed',
      label: 'Completed',
      count: stats.completedCount,
      description: 'Show finished downloads ready to open or save',
    },
    {
      id: 'failed',
      label: 'Failed',
      count: stats.failedCount,
      description: 'Show failed or canceled downloads you can retry',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Live Speed & Queue Summary Cards */}
      <div className="grid grid-cols-2 divide-x divide-y divide-black/[0.06] rounded-2xl border border-black/[0.07] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:grid-cols-4 sm:divide-y-0 dark:divide-white/[0.07] dark:border-white/[0.08] dark:bg-[#1E1E22]">
        <div className="px-3.5 py-2.5 sm:px-4 sm:py-3.5">
          <div className="flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-[#007AFF] dark:text-[#0A84FF]" />
            <HoverHelpText
              side="bottom"
              description="Combined transfer rate across all currently active downloads"
            >
              <p className="text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]">
                Live Speed
              </p>
            </HoverHelpText>
          </div>
          <p className="mt-0.5 text-sm font-semibold tabular-nums text-[#007AFF] sm:mt-1 sm:text-base dark:text-[#0A84FF]">
            {stats.liveSpeedLabel}
          </p>
        </div>

        <div className="px-3.5 py-2.5 sm:px-4 sm:py-3.5">
          <div className="flex items-center gap-1.5">
            <Zap className="h-3.5 w-3.5 text-[#AF52DE]" />
            <HoverHelpText
              side="bottom"
              description="Highest download throughput reached during this session"
            >
              <p className="text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]">
                Peak Speed
              </p>
            </HoverHelpText>
          </div>
          <p className="mt-0.5 text-sm font-semibold tabular-nums text-[#1D1D1F] sm:mt-1 sm:text-base dark:text-[#F5F5F7]">
            {stats.peakSpeedLabel}
          </p>
        </div>

        <div className="px-3.5 py-2.5 sm:px-4 sm:py-3.5">
          <div className="flex items-center gap-1.5">
            <ArrowDownCircle className="h-3.5 w-3.5 text-[#5856D6]" />
            <HoverHelpText
              side="bottom"
              description="Downloads currently queued, transferring, or merging streams"
            >
              <p className="text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]">
                In Progress
              </p>
            </HoverHelpText>
          </div>
          <p className="mt-0.5 text-sm font-semibold tabular-nums text-[#1D1D1F] sm:mt-1 sm:text-base dark:text-[#F5F5F7]">
            {stats.activeCount}
          </p>
        </div>

        <div className="px-3.5 py-2.5 sm:px-4 sm:py-3.5">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-[#248A3D] dark:text-[#30D158]" />
            <HoverHelpText
              side="bottom"
              align="right"
              description="Completed files saved and ready to view"
            >
              <p className="text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]">
                Completed
              </p>
            </HoverHelpText>
          </div>
          <p className="mt-0.5 text-sm font-semibold tabular-nums text-[#248A3D] sm:mt-1 sm:text-base dark:text-[#30D158]">
            {stats.completedCount}
          </p>
        </div>
      </div>

      {/* Filter Tabs, Search & Sort Toolbar */}
      <div className="rounded-2xl border border-black/[0.07] bg-white p-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-3 dark:border-white/[0.08] dark:bg-[#1E1E22]">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          {/* Segmented Filter Tabs with Counts */}
          <div className="grid grid-cols-4 items-center gap-1 rounded-xl bg-black/[0.05] p-1 sm:inline-flex dark:bg-white/[0.06]">
            {filterTabs.map((tab) => {
              const isSelected = filter === tab.id;
              return (
                <HoverHelpText
                  key={tab.id}
                  description={tab.description}
                  className="min-w-0"
                >
                  <button
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`inline-flex w-full items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-[11px] font-medium transition-all whitespace-nowrap sm:w-auto sm:gap-1.5 sm:px-2.5 sm:text-xs ${
                      isSelected
                        ? 'bg-white text-[#1D1D1F] shadow-xs dark:bg-[#2C2C32] dark:text-[#F5F5F7]'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-[#F5F5F7]'
                    }`}
                  >
                    {tab.id === 'completed' ? (
                      <>
                        <span className="sm:hidden">Done</span>
                        <span className="hidden sm:inline">{tab.label}</span>
                      </>
                    ) : (
                      <span>{tab.label}</span>
                    )}
                    <span
                      className={`inline-flex min-w-[16px] items-center justify-center rounded-md px-1 py-0.2 text-[10px] font-semibold tabular-nums sm:min-w-[18px] ${
                        isSelected
                          ? 'bg-[#007AFF]/12 text-[#007AFF] dark:bg-[#0A84FF]/22 dark:text-[#66B2FF]'
                          : 'bg-black/[0.06] text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#98989D]'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                </HoverHelpText>
              );
            })}
          </div>

          {/* Search, Sort & Bulk Controls */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <HoverHelpText
                description="Filter queue items by title, creator, or format"
                className="min-w-0 flex-1 sm:w-44 sm:flex-initial"
              >
                <div className="flex h-8 w-full items-center rounded-lg border border-black/[0.09] bg-[#F5F5F7] px-2.5 focus-within:border-[#007AFF] focus-within:bg-white dark:border-white/[0.1] dark:bg-[#141416] dark:focus-within:border-[#0A84FF] dark:focus-within:bg-[#18181C]">
                  <Search className="h-3.5 w-3.5 shrink-0 text-[#8E8E93]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search queue..."
                    aria-label="Search queue"
                    className="h-full min-w-0 flex-1 bg-transparent px-2 text-xs text-[#1D1D1F] placeholder:text-[#8E8E93] focus:outline-none dark:text-[#F5F5F7]"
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
                className="w-36 shrink-0 sm:w-36"
              />
            </div>

            {((stats.failedCount > 0 && onRetryFailed) || hasFinished) && (
              <div className="flex items-center justify-end gap-2 shrink-0">
                {stats.failedCount > 0 && onRetryFailed && (
                  <HoverHelpText
                    align="right"
                    description="Re-queue all failed or canceled downloads"
                  >
                    <button
                      type="button"
                      onClick={onRetryFailed}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#007AFF]/25 bg-[#007AFF]/[0.08] px-2.5 text-xs font-medium text-[#007AFF] hover:bg-[#007AFF]/[0.14] dark:border-[#0A84FF]/30 dark:bg-[#0A84FF]/15 dark:text-[#66B2FF] whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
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
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-black/[0.09] bg-[#F5F5F7] px-2.5 text-xs font-medium text-[#1D1D1F] transition-colors hover:bg-[#E8E8ED] dark:border-white/[0.1] dark:bg-[#2C2C32] dark:text-[#F5F5F7] dark:hover:bg-[#36363E] whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Clear Done</span>
                    </button>
                  </HoverHelpText>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Queue List or Empty State */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-black/[0.12] bg-white/75 px-6 py-14 text-center dark:border-white/[0.12] dark:bg-[#1E1E22]/75">
          <Download className="mx-auto h-8 w-8 text-[#8E8E93]" />
          <p className="mt-3 text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
            {jobs.length === 0 ? 'Queue is empty' : 'No matching downloads'}
          </p>
          <p className="mt-1 text-xs text-[#6E6E73] dark:text-[#98989D]">
            {jobs.length === 0
              ? 'Paste a media link in Downloads to start your first transfer.'
              : 'No items match the current filter or search text.'}
          </p>
          {jobs.length === 0 ? (
            <HoverHelpText description="Switch to Downloads to paste and fetch media links">
              <button
                type="button"
                onClick={onGoToDownload}
                className="mt-4 inline-flex h-9 items-center rounded-xl bg-[#007AFF] px-4 text-xs font-semibold text-white hover:bg-[#0066D6] dark:bg-[#0A84FF]"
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
                  className="mt-4 inline-flex h-9 items-center rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-4 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-[#E8E8ED] dark:border-white/[0.1] dark:bg-[#2C2C32] dark:text-[#F5F5F7] dark:hover:bg-[#36363E]"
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
                className="p-3 transition-colors first:rounded-t-2xl last:rounded-b-2xl hover:bg-black/[0.015] sm:p-4 dark:hover:bg-white/[0.02]"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3.5">
                  <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-3.5">
                    <div className="relative aspect-video w-20 shrink-0 overflow-hidden rounded-xl border border-black/[0.08] bg-[#F5F5F7] sm:w-28 dark:border-white/[0.08] dark:bg-[#141416]">
                      {job.thumbnail ? (
                        <img
                          src={job.thumbnail}
                          alt={job.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Film className="h-5 w-5 text-[#8E8E93]" />
                        </div>
                      )}

                      {job.status === 'downloading' && (
                        <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums backdrop-blur-xs">
                          {Math.round(job.progress)}%
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {job.title}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6E6E73] dark:text-[#98989D]">
                        {job.author && (
                          <>
                            <span className="max-w-[160px] truncate font-medium text-[#1D1D1F]/80 dark:text-[#F5F5F7]/80">
                              {job.author}
                            </span>
                            <span>·</span>
                          </>
                        )}
                        <span>{job.qualitySummary}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 text-[11px]">
                          <Clock className="h-3 w-3" />
                          {formatRelativeTime(job.completedAt ?? job.createdAt)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${statusBadge.className}`}
                        >
                          {job.status === 'completed' && (
                            <CheckCircle2 className="h-3 w-3" />
                          )}
                          {job.status === 'failed' && (
                            <XCircle className="h-3 w-3" />
                          )}
                          <span>
                            {job.status === 'downloading'
                              ? `Downloading · ${Math.round(job.progress)}%`
                              : statusBadge.label}
                          </span>
                        </span>

                        {job.status === 'downloading' && (
                          <span className="text-[11px] tabular-nums text-[#6E6E73] dark:text-[#98989D]">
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
                          <span className="text-[11px] tabular-nums text-[#6E6E73] dark:text-[#98989D]">
                            {job.fileSize && job.fileSize !== '—'
                              ? job.fileSize
                              : 'Saved'}
                            {job.peakSpeedBytesPerSec > 0
                              ? ` · Peak ${formatSpeed(job.peakSpeedBytesPerSec)}`
                              : ''}
                          </span>
                        )}
                      </div>

                      {job.errorMessage && (
                        <p className="mt-1 rounded-lg bg-[#D70015]/[0.07] px-2.5 py-1.5 text-xs text-[#D70015] dark:bg-[#FF453A]/15 dark:text-[#FF6961]">
                          {job.errorMessage}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Row Actions */}
                  <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 shrink-0">
                    {job.status === 'completed' &&
                      (isDesktop && job.localFilePath ? (
                        <HoverHelpText
                          align="right"
                          description="Reveal the downloaded file in your file manager"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              window.mediaforgeDesktop?.showInFolder(job.localFilePath!)
                            }
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#007AFF] px-3 text-xs font-semibold text-white hover:bg-[#0066D6] dark:bg-[#0A84FF] whitespace-nowrap shrink-0"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                            <span>Open Folder</span>
                          </button>
                        </HoverHelpText>
                      ) : (
                        <HoverHelpText
                          align="right"
                          description="Save the finished media file to your device"
                        >
                          <a
                            href={`/api/jobs/${encodeURIComponent(job.id)}/file`}
                            download={job.outputFileName ?? undefined}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#007AFF] px-3 text-xs font-semibold text-white hover:bg-[#0066D6] dark:bg-[#0A84FF] whitespace-nowrap shrink-0"
                          >
                            <Download className="h-3.5 w-3.5" />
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
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-black/[0.1] bg-[#F5F5F7] px-3 text-xs font-medium text-[#1D1D1F] transition-colors hover:bg-[#E8E8ED] dark:border-white/[0.1] dark:bg-[#2C2C32] dark:text-[#F5F5F7] dark:hover:bg-[#36363E] whitespace-nowrap shrink-0"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Cancel</span>
                        </button>
                      </HoverHelpText>
                    )}

                    {(job.status === 'failed' || job.status === 'canceled') && (
                      <HoverHelpText
                        align="right"
                        description="Retry downloading this item"
                      >
                        <button
                          type="button"
                          onClick={() => onRetryJob(job.id)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-black/[0.1] bg-[#F5F5F7] px-3 text-xs font-medium text-[#1D1D1F] transition-colors hover:bg-[#E8E8ED] dark:border-white/[0.1] dark:bg-[#2C2C32] dark:text-[#F5F5F7] dark:hover:bg-[#36363E] whitespace-nowrap shrink-0"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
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
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#8E8E93] hover:bg-black/[0.05] hover:text-[#D70015] dark:hover:bg-white/[0.08] dark:hover:text-[#FF453A]"
                        >
                          <Trash2 className="h-4 w-4" />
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
              </div>
            );
          })}
        </GroupedCard>
      )}
    </div>
  );
}
