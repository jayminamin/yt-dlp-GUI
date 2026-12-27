import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Film,
  FolderOpen,
  Link2,
  ListOrdered,
  Loader2,
  Music,
  RefreshCw,
  RotateCcw,
  Scissors,
  Search,
  Square,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type {
  AudioQualityLevel,
  DownloadSettings,
  EngineStatus,
  FetchedMediaItem,
  OutputContainer,
  PlaylistEntryPreview,
  PlaylistMode,
  PresetProfile,
  QualityPresetId,
} from '../../shared/types';
import { formatDuration, isSpotifyLink } from '../lib/api';
import { parseBatchLinks } from '../lib/batchLinks';
import {
  AppleSelect,
  type AppleSelectGroup,
  AppleSwitch,
  GroupedCard,
  HoverHelpText,
  SettingRow,
} from './AppleControls';
import { ErrorSummaryTooltip, summarizeErrorMessage } from './ErrorSummaryTooltip';
import { SupportedSitesFooter } from './SupportedSitesView';

interface DownloadHomeViewProps {
  urlInput: string;
  onUrlInputChange: (val: string) => void;
  urlInputRef: React.RefObject<HTMLTextAreaElement | null>;
  presets: PresetProfile[];
  activePreset: PresetProfile;
  isPresetModified: boolean;
  draftSettings: DownloadSettings;
  onSelectPreset: (presetId: string) => void;
  onResetToPreset: () => void;
  onUpdateDraftSettings: (
    updater: (prev: DownloadSettings) => DownloadSettings,
  ) => void;
  fetchedItems: FetchedMediaItem[];
  selectedPlaylistEntries: Record<string, number[]>;
  onTogglePlaylistEntry: (sourceUrl: string, entryIndex: number) => void;
  onSelectAllPlaylistEntries: (sourceUrl: string) => void;
  onClearPlaylistEntries: (sourceUrl: string) => void;
  onRemoveFetchedItem: (sourceUrl: string) => void;
  inspecting: boolean;
  inspectProgress: { done: number; total: number } | null;
  inspectError: string | null;
  onInspect: () => void;
  onCancelInspect?: () => void;
  onStartDownload: () => void;
  startingDownload: boolean;
  engineStatus: EngineStatus | null;
  installingEngine: boolean;
  onInstallEngine: () => void;
  onPickSaveFolder: () => void;
  isOffline?: boolean;
}

function isAudioContainer(container: OutputContainer): boolean {
  return (
    container === 'mp3' ||
    container === 'm4a' ||
    container === 'flac' ||
    container === 'opus' ||
    container === 'wav'
  );
}

function getFolderName(dirPath: string | undefined): string {
  if (!dirPath) return 'Downloads';
  const parts = dirPath.split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 1] || 'Downloads';
}

function getDisplayHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

function CinematicThumbnail({
  src,
  alt,
  durationSeconds,
  className = '',
}: {
  src: string | null;
  alt: string;
  durationSeconds: number | null;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);

  return (
    <div
      className={`relative aspect-video shrink-0 overflow-hidden bg-[#141417] ${className}`}
    >
      {src && !broken ? (
        <>
          <img
            src={src}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full scale-110 object-cover opacity-35 blur-xl"
          />
          <img
            src={src}
            alt={alt}
            referrerPolicy="no-referrer"
            onError={() => setBroken(true)}
            className="relative h-full w-full object-cover"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/55 to-transparent"
          />
        </>
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-[#E8EBF0] dark:bg-[#141417]">
          <Film className="h-7 w-7 text-[#8E8E93]" />
        </div>
      )}

      {durationSeconds !== null && (
        <span className="absolute bottom-2 right-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums backdrop-blur-md">
          {formatDuration(durationSeconds)}
        </span>
      )}
    </div>
  );
}

export function DownloadHomeView({
  urlInput,
  onUrlInputChange,
  urlInputRef,
  presets,
  activePreset,
  isPresetModified,
  draftSettings,
  onSelectPreset,
  onResetToPreset,
  onUpdateDraftSettings,
  fetchedItems,
  selectedPlaylistEntries,
  onTogglePlaylistEntry,
  onSelectAllPlaylistEntries,
  onClearPlaylistEntries,
  onRemoveFetchedItem,
  inspecting,
  inspectProgress,
  inspectError,
  onInspect,
  onCancelInspect,
  onStartDownload,
  startingDownload,
  engineStatus,
  installingEngine,
  onInstallEngine,
  onPickSaveFolder,
  isOffline = false,
}: DownloadHomeViewProps) {
  const [expandedPlaylistUrls, setExpandedPlaylistUrls] = useState<
    Record<string, boolean>
  >({});

  const parsedLinks = useMemo(() => parseBatchLinks(urlInput), [urlInput]);
  const isMultiEntry =
    urlInput.includes('\n') ||
    parsedLinks.validLinks.length > 1 ||
    parsedLinks.duplicateCount > 0 ||
    (parsedLinks.invalidTokens.length > 0 && /[\r\n\s,]/.test(urlInput.trim()));
  const hasFetchableInput =
    parsedLinks.validLinks.length > 0 ||
    (Boolean(urlInput.trim()) && !/[\r\n\s]/.test(urlInput.trim()));
  const hasFetched = fetchedItems.length > 0;
  const isSpotifyOnly = useMemo(() => {
    if (fetchedItems.length > 0) {
      return fetchedItems.every(
        (item) => item.engine === 'spotdl' || isSpotifyLink(item.sourceUrl),
      );
    }
    return (
      parsedLinks.validLinks.length > 0 &&
      parsedLinks.validLinks.every((u) => isSpotifyLink(u))
    );
  }, [fetchedItems, parsedLinks.validLinks]);

  const wasSpotifyOnlyRef = useRef(false);
  const savedBeforeSpotifyRef = useRef<{
    quality: QualityPresetId;
    container: OutputContainer;
    includeAudio: boolean;
    selectedVideoFormatId: string;
    selectedAudioFormatId: string;
  } | null>(null);

  const syncTextareaHeight = useCallback(() => {
    const el = urlInputRef.current;
    if (!el) return;
    const styles = window.getComputedStyle(el);
    const lineHeight = Number.parseFloat(styles.lineHeight) || 20;
    const paddingY =
      (Number.parseFloat(styles.paddingTop) || 0) +
      (Number.parseFloat(styles.paddingBottom) || 0);
    const lineCount = Math.max(1, urlInput.split('\n').length);
    const visibleLines = Math.min(lineCount, 5);
    const nextHeight = Math.ceil(lineHeight * visibleLines + paddingY);

    el.style.height = `${nextHeight}px`;
    el.style.overflowX = 'hidden';
    el.style.overflowY = lineCount > 5 ? 'auto' : 'hidden';
  }, [urlInput, urlInputRef]);

  useLayoutEffect(() => {
    syncTextareaHeight();
  }, [urlInput, syncTextareaHeight]);

  useLayoutEffect(() => {
    window.addEventListener('resize', syncTextareaHeight);
    return () => window.removeEventListener('resize', syncTextareaHeight);
  }, [syncTextareaHeight]);

  const totalDownloadCount = useMemo(() => {
    return fetchedItems.reduce((acc, item) => {
      if (item.playlistEntries && item.playlistEntries.length > 0) {
        return acc + (selectedPlaylistEntries[item.sourceUrl]?.length ?? 0);
      }
      return acc + 1;
    }, 0);
  }, [fetchedItems, selectedPlaylistEntries]);

  const resolvedSaveDir =
    draftSettings.saveDir || engineStatus?.activeDownloadDir;
  const folderName = getFolderName(resolvedSaveDir);

  const isThumbnailOnly = Boolean(draftSettings.thumbnailOnly);
  const isSubtitlesOnly = Boolean(draftSettings.subtitlesOnly);

  const isDraftAudioOnly =
    draftSettings.quality === 'audio_mp3' ||
    draftSettings.quality === 'audio_flac' ||
    draftSettings.quality === 'audio_m4a' ||
    isAudioContainer(draftSettings.container);

  const videoEnabled =
    !isThumbnailOnly && !isSubtitlesOnly && !isDraftAudioOnly && !isSpotifyOnly;
  const audioEnabled =
    !isThumbnailOnly &&
    !isSubtitlesOnly &&
    (isDraftAudioOnly || isSpotifyOnly || draftSettings.includeAudio !== false);

  useEffect(() => {
    const wasSpotify = wasSpotifyOnlyRef.current;
    wasSpotifyOnlyRef.current = isSpotifyOnly;

    if (isSpotifyOnly && !wasSpotify) {
      if (!isDraftAudioOnly && !isThumbnailOnly && !isSubtitlesOnly) {
        savedBeforeSpotifyRef.current = {
          quality: draftSettings.quality,
          container: draftSettings.container,
          includeAudio: draftSettings.includeAudio,
          selectedVideoFormatId: draftSettings.selectedVideoFormatId,
          selectedAudioFormatId: draftSettings.selectedAudioFormatId,
        };
        onUpdateDraftSettings((prev) => ({
          ...prev,
          quality: 'audio_mp3',
          container: isAudioContainer(prev.container) ? prev.container : 'mp3',
          includeAudio: true,
          selectedVideoFormatId: '',
          selectedAudioFormatId: '',
        }));
      } else {
        savedBeforeSpotifyRef.current = null;
      }
      return;
    }

    if (!isSpotifyOnly && wasSpotify && savedBeforeSpotifyRef.current) {
      const restore = savedBeforeSpotifyRef.current;
      savedBeforeSpotifyRef.current = null;
      onUpdateDraftSettings((prev) => ({
        ...prev,
        ...restore,
      }));
    }
  }, [
    isSpotifyOnly,
    isDraftAudioOnly,
    isThumbnailOnly,
    isSubtitlesOnly,
    draftSettings.quality,
    draftSettings.container,
    draftSettings.includeAudio,
    draftSettings.selectedVideoFormatId,
    draftSettings.selectedAudioFormatId,
    onUpdateDraftSettings,
  ]);

  const handleToggleVideo = (nextVideo: boolean) => {
    if (isSpotifyOnly) return;
    if (!nextVideo) {
      if (!audioEnabled) {
        onUpdateDraftSettings((prev) => {
          const preferSubsOnly =
            prev.subtitles.enabled && !prev.embedThumbnail && !prev.writeThumbnailFile;
          return preferSubsOnly
            ? {
                ...prev,
                thumbnailOnly: false,
                subtitlesOnly: true,
                subtitles: { ...prev.subtitles, enabled: true, embedInVideo: false },
                includeAudio: false,
                selectedVideoFormatId: '',
                selectedAudioFormatId: '',
              }
            : {
                ...prev,
                thumbnailOnly: true,
                subtitlesOnly: false,
                writeThumbnailFile: true,
                includeAudio: false,
                selectedVideoFormatId: '',
                selectedAudioFormatId: '',
              };
        });
      } else {
        onUpdateDraftSettings((prev) => ({
          ...prev,
          thumbnailOnly: false,
          subtitlesOnly: false,
          quality: 'audio_mp3',
          container: isAudioContainer(prev.container) ? prev.container : 'mp3',
          includeAudio: true,
          selectedVideoFormatId: '',
          selectedAudioFormatId: '',
        }));
      }
    } else {
      onUpdateDraftSettings((prev) => ({
        ...prev,
        thumbnailOnly: false,
        subtitlesOnly: false,
        quality: prev.quality.startsWith('audio_') ? 'best' : prev.quality,
        container: isAudioContainer(prev.container) ? 'mp4' : prev.container,
        selectedVideoFormatId: '',
        selectedAudioFormatId: '',
      }));
    }
  };

  const handleToggleAudio = (nextAudio: boolean) => {
    if (isSpotifyOnly && !nextAudio) return;
    if (!nextAudio) {
      if (!videoEnabled) {
        onUpdateDraftSettings((prev) => {
          const preferSubsOnly =
            prev.subtitles.enabled && !prev.embedThumbnail && !prev.writeThumbnailFile;
          return preferSubsOnly
            ? {
                ...prev,
                thumbnailOnly: false,
                subtitlesOnly: true,
                subtitles: { ...prev.subtitles, enabled: true, embedInVideo: false },
                includeAudio: false,
                selectedVideoFormatId: '',
                selectedAudioFormatId: '',
              }
            : {
                ...prev,
                thumbnailOnly: true,
                subtitlesOnly: false,
                writeThumbnailFile: true,
                includeAudio: false,
                selectedVideoFormatId: '',
                selectedAudioFormatId: '',
              };
        });
      } else {
        onUpdateDraftSettings((prev) => ({
          ...prev,
          thumbnailOnly: false,
          subtitlesOnly: false,
          includeAudio: false,
          selectedAudioFormatId: '',
        }));
      }
    } else {
      if (isThumbnailOnly || isSubtitlesOnly) {
        onUpdateDraftSettings((prev) => ({
          ...prev,
          thumbnailOnly: false,
          subtitlesOnly: false,
          quality: 'audio_mp3',
          container: isAudioContainer(prev.container) ? prev.container : 'mp3',
          includeAudio: true,
          selectedVideoFormatId: '',
          selectedAudioFormatId: '',
        }));
      } else {
        onUpdateDraftSettings((prev) => ({
          ...prev,
          thumbnailOnly: false,
          subtitlesOnly: false,
          includeAudio: true,
        }));
      }
    }
  };

  const builtInPresets = useMemo(
    () => presets.filter((p) => p.isBuiltIn),
    [presets],
  );
  const savedCustomPresets = useMemo(
    () => presets.filter((p) => !p.isBuiltIn),
    [presets],
  );

  const presetSelectGroups = useMemo<AppleSelectGroup[]>(() => {
    const groups: AppleSelectGroup[] = [];
    if (builtInPresets.length > 0) {
      groups.push({
        label: 'Default Presets',
        options: builtInPresets.map((p) => ({ value: p.id, label: p.name })),
      });
    }
    if (savedCustomPresets.length > 0) {
      groups.push({
        label: 'Saved Presets',
        options: savedCustomPresets.map((p) => ({ value: p.id, label: p.name })),
      });
    }
    return groups;
  }, [builtInPresets, savedCustomPresets]);

  const videoQualitySelectValue =
    draftSettings.quality === 'custom' || draftSettings.quality.startsWith('audio_')
      ? 'best'
      : draftSettings.quality;

  const videoFormatSelectValue =
    draftSettings.container === 'mkv' || draftSettings.container === 'webm'
      ? draftSettings.container
      : 'mp4';

  const audioFormatSelectValue = isAudioContainer(draftSettings.container)
    ? draftSettings.container
    : 'mp3';

  const hasPlaylistDetected = useMemo(() => {
    return fetchedItems.some((item) => {
      if (item.isPlaylist) return true;
      try {
        const parsed = new URL(item.sourceUrl || item.webpageUrl);
        return (
          parsed.searchParams.has('list') ||
          parsed.searchParams.has('playlist') ||
          parsed.pathname.toLowerCase().includes('/playlist') ||
          parsed.pathname.toLowerCase().includes('/sets/')
        );
      } catch {
        return false;
      }
    });
  }, [fetchedItems]);

  const playlistItemCount = useMemo(() => {
    let maxCount = 0;
    for (const item of fetchedItems) {
      if (item.isPlaylist && item.playlistCount) {
        maxCount = Math.max(maxCount, item.playlistCount);
      }
    }
    return maxCount > 0 ? maxCount : null;
  }, [fetchedItems]);

  return (
    <div className="space-y-3.5 sm:space-y-5">
      {engineStatus && !engineStatus.ytdlpReady && (
        <GroupedCard>
          <SettingRow
            title={
              installingEngine || engineStatus.installing
                ? 'Setting Up yt-dlp Automatically'
                : 'yt-dlp Setup Needed'
            }
            description={
              installingEngine || engineStatus.installing
                ? 'Installing the download engine automatically in the background. You can paste a link right away.'
                : engineStatus.installError ||
                  'Automatic setup could not complete. Check your internet connection and retry.'
            }
            icon={Download}
            iconColor="#007AFF"
            control={
              installingEngine || engineStatus.installing ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#007AFF] sm:text-xs dark:text-[#0A84FF] whitespace-nowrap shrink-0">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Installing...</span>
                </span>
              ) : (
                <button
                  type="button"
                  disabled={isOffline}
                  onClick={onInstallEngine}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-[#007AFF] px-3 text-[11px] font-semibold text-white transition-colors hover:bg-[#0066D6] disabled:cursor-not-allowed disabled:opacity-45 sm:h-8 sm:px-3.5 sm:text-xs dark:bg-[#0A84FF] whitespace-nowrap shrink-0"
                >
                  <span>Retry Setup</span>
                </button>
              )
            }
          />
        </GroupedCard>
      )}

      {/* Unified Auto-Expanding Link Fetch Card */}
      <div className="rounded-xl border border-black/[0.09] bg-white p-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.05)] sm:rounded-2xl sm:p-5 dark:border-white/[0.09] dark:bg-[#1F1F23] dark:shadow-[0_1px_3px_rgba(0,0,0,0.28)]">
        <div className="flex flex-nowrap items-center justify-between gap-2 sm:gap-3">
          <h2 className="shrink-0 font-display text-[15px] font-bold tracking-tight text-[#1D1D1F] sm:text-lg dark:text-[#F5F5F7]">
            New Download
          </h2>
          {!inspecting && inspectError && (
            <div className="flex min-w-0 flex-nowrap items-center justify-end gap-1.5 sm:gap-2">
              <ErrorSummaryTooltip
                side="bottom"
                align="right"
                error={inspectError}
                className="min-w-0 max-w-full"
              >
                <span className="inline-flex h-[22px] max-w-full items-center gap-1.5 rounded-md border border-[#D70015]/15 bg-[#D70015]/[0.07] px-2 text-[11px] font-medium text-[#D70015] dark:border-[#FF453A]/20 dark:bg-[#FF453A]/15 dark:text-[#FF6961]">
                  <AlertCircle className="h-3 w-3 shrink-0" />
                  <span className="truncate">
                    {summarizeErrorMessage(inspectError)}
                  </span>
                </span>
              </ErrorSummaryTooltip>
              <button
                type="button"
                disabled={isOffline}
                onClick={onInspect}
                className="inline-flex h-[22px] shrink-0 items-center gap-1 rounded-md border border-black/[0.11] bg-[#F2F3F6] px-2 text-[11px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#E5E7EB] disabled:cursor-not-allowed disabled:opacity-45 dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#F5F5F7] dark:hover:bg-[#34343B] whitespace-nowrap"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                <span>Retry</span>
              </button>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!hasFetched) onInspect();
            else onStartDownload();
          }}
          className="mt-2.5 sm:mt-4"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:gap-2.5">
            <HoverHelpText
              side="bottom"
              description="Paste one or more video or playlist links (Shift+Enter for a new line)"
              className="min-w-0 w-full flex-1"
            >
              <div className="flex w-full items-start gap-2 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2.5 focus-within:border-[#007AFF] focus-within:bg-white sm:rounded-xl sm:px-3.5 dark:border-white/[0.1] dark:bg-[#141417] dark:focus-within:border-[#0A84FF] dark:focus-within:bg-[#18181C]">
                <Link2
                  aria-hidden="true"
                  className="mt-2.5 h-3.5 w-3.5 shrink-0 text-[#8E8E93] sm:mt-3 sm:h-4 sm:w-4"
                />
                <textarea
                  ref={urlInputRef}
                  rows={1}
                  wrap="off"
                  value={urlInput}
                  onChange={(e) => onUrlInputChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      if (!isOffline && hasFetchableInput && !inspecting) {
                        if (!hasFetched) onInspect();
                        else onStartDownload();
                      }
                    }
                  }}
                  placeholder="Paste link or multiple links here..."
                  aria-label="Media links"
                  className="min-h-[36px] w-full min-w-0 flex-1 resize-none whitespace-pre overflow-hidden bg-transparent py-2 text-[13px] leading-[18px] text-[#1D1D1F] placeholder:text-[#8E8E93] focus:outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:min-h-[40px] sm:py-2.5 sm:text-sm sm:leading-5 dark:text-[#F5F5F7]"
                />
                {urlInput && (
                  <HoverHelpText side="bottom" align="right" description="Clear pasted links">
                    <button
                      type="button"
                      onClick={() => onUrlInputChange('')}
                      aria-label="Clear links"
                      className="mt-1.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#8E8E93] hover:bg-black/[0.06] hover:text-[#1D1D1F] sm:mt-2 dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </HoverHelpText>
                )}
              </div>
            </HoverHelpText>

            <div className="flex w-full items-center gap-2 sm:w-auto sm:shrink-0">
              <HoverHelpText
                side="bottom"
                align="right"
                description={
                  isOffline
                    ? "You're offline. Reconnect to fetch media details."
                    : hasFetched
                      ? 'Re-fetch media metadata and thumbnail'
                      : 'Inspect link details and unlock download options'
                }
                className="w-full sm:w-auto"
              >
                <button
                  type="button"
                  disabled={isOffline || !hasFetchableInput || inspecting}
                  onClick={onInspect}
                  className={`inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg px-3 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap sm:h-[42px] sm:w-auto sm:shrink-0 sm:rounded-xl sm:px-4 sm:text-xs ${
                    hasFetched
                      ? 'border border-black/[0.11] bg-[#F2F3F6] text-[#1D1D1F] hover:bg-[#E5E7EB] dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#F5F5F7] dark:hover:bg-[#34343B]'
                      : 'bg-[#007AFF] text-white hover:bg-[#0066D6] dark:bg-[#0A84FF] dark:hover:bg-[#1E8FFF]'
                  }`}
                >
                  {inspecting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>
                        {inspectProgress
                          ? `Fetching (${inspectProgress.done}/${inspectProgress.total})...`
                          : 'Fetching...'}
                      </span>
                    </>
                  ) : hasFetched ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Refresh</span>
                    </>
                  ) : (
                    <>
                      <Search className="h-3.5 w-3.5" />
                      <span>Fetch</span>
                    </>
                  )}
                </button>
              </HoverHelpText>
              {inspecting && onCancelInspect && (
                <HoverHelpText
                  side="bottom"
                  align="right"
                  description="Cancel and force-stop the current link fetch"
                  className="w-full sm:w-auto"
                >
                  <button
                    type="button"
                    onClick={onCancelInspect}
                    className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-[#FF3B30]/30 bg-[#FF3B30]/[0.1] px-3 text-[11px] font-semibold text-[#D70015] transition-colors hover:bg-[#FF3B30]/[0.18] whitespace-nowrap sm:h-[42px] sm:w-auto sm:shrink-0 sm:rounded-xl sm:px-3.5 sm:text-xs dark:border-[#FF453A]/35 dark:bg-[#FF453A]/15 dark:text-[#FF6961] dark:hover:bg-[#FF453A]/25"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    <span>Stop</span>
                  </button>
                </HoverHelpText>
              )}
            </div>
          </div>

          {isMultiEntry && urlInput.trim().length > 0 && !hasFetched && !inspecting && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#6E6E73] dark:text-[#98989D]">
              <span className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                {parsedLinks.validLinks.length}{' '}
                {parsedLinks.validLinks.length === 1 ? 'link' : 'links'} ready
              </span>
              {parsedLinks.duplicateCount > 0 && (
                <span>
                  · {parsedLinks.duplicateCount} duplicate
                  {parsedLinks.duplicateCount > 1 ? 's' : ''} removed
                </span>
              )}
              {parsedLinks.invalidTokens.length > 0 && (
                <span className="text-[#D70015] dark:text-[#FF453A]">
                  · {parsedLinks.invalidTokens.length} invalid{' '}
                  {parsedLinks.invalidTokens.length === 1 ? 'entry' : 'entries'} ignored
                </span>
              )}
            </div>
          )}
        </form>
      </div>

      {/* Standalone Loading Preview Card (matches final preview position & layout) */}
      {inspecting && (
        <section
          aria-label="Loading media preview"
          aria-busy="true"
          className="overflow-hidden rounded-xl border border-black/[0.09] bg-white shadow-[0_4px_20px_rgba(0,0,0,0.05)] sm:rounded-2xl dark:border-white/[0.09] dark:bg-[#1F1F23] dark:shadow-[0_6px_24px_rgba(0,0,0,0.36)]"
        >
          {parsedLinks.validLinks.length > 1 ? (
            <div>
              <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-3.5 py-2.5 sm:px-5 sm:py-3 dark:border-white/[0.07]">
                <div className="h-3.5 w-36 animate-pulse rounded bg-black/10 dark:bg-white/10" />
                <div className="h-3.5 w-20 animate-pulse rounded bg-black/[0.07] dark:bg-white/[0.08]" />
              </div>
              <div className="space-y-2.5 p-2.5 sm:space-y-3 sm:p-3.5">
                {Array.from({
                  length: Math.min(parsedLinks.validLinks.length, 3),
                }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col overflow-hidden rounded-lg border border-black/[0.08] bg-[#F2F3F6]/70 sm:flex-row sm:rounded-xl dark:border-white/[0.08] dark:bg-[#17171A]"
                  >
                    <div className="aspect-video w-full shrink-0 animate-pulse bg-black/10 sm:w-[270px] dark:bg-white/10" />
                    <div className="flex min-w-0 flex-1 flex-col justify-between p-3 sm:p-4">
                      <div>
                        <div className="h-3 w-20 animate-pulse rounded bg-[#007AFF]/20 dark:bg-[#0A84FF]/25" />
                        <div className="mt-2 h-4 w-4/5 animate-pulse rounded bg-black/10 dark:bg-white/10" />
                        <div className="mt-1.5 h-4 w-1/2 animate-pulse rounded bg-black/10 dark:bg-white/10" />
                        <div className="mt-2.5 h-3 w-2/5 animate-pulse rounded bg-black/[0.07] dark:bg-white/[0.08]" />
                      </div>
                      <div className="mt-2.5 border-t border-black/[0.06] pt-2 sm:mt-3 sm:pt-2.5 dark:border-white/[0.07]">
                        <div className="h-3 w-24 animate-pulse rounded bg-black/[0.06] dark:bg-white/[0.07]" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row">
              <div className="aspect-video w-full shrink-0 animate-pulse bg-black/10 sm:w-[290px] md:w-[320px] dark:bg-white/10" />
              <div className="flex min-w-0 flex-1 flex-col justify-between p-3.5 sm:p-5">
                <div>
                  <div className="h-3 w-20 animate-pulse rounded bg-[#007AFF]/20 dark:bg-[#0A84FF]/25" />
                  <div className="mt-2 h-4 w-4/5 animate-pulse rounded-md bg-black/10 sm:mt-2.5 sm:h-5 dark:bg-white/10" />
                  <div className="mt-1.5 h-4 w-3/5 animate-pulse rounded-md bg-black/10 sm:h-5 dark:bg-white/10" />
                  <div className="mt-2.5 h-3 w-1/2 animate-pulse rounded bg-black/[0.07] sm:mt-3 sm:h-3.5 dark:bg-white/[0.08]" />
                </div>
                <div className="mt-3 border-t border-black/[0.06] pt-2.5 sm:mt-4 sm:pt-3 dark:border-white/[0.07]">
                  <div className="h-3 w-28 animate-pulse rounded bg-black/[0.06] dark:bg-white/[0.07]" />
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Dedicated Cinematic Media Card (Single, Playlist Selection, or Multi-Item, 3 Visible + Scrollbar) */}
      {!inspecting && !inspectError && hasFetched && (
        <section
          aria-label="Fetched media preview"
          className="overflow-hidden rounded-xl border border-black/[0.09] bg-white shadow-[0_4px_20px_rgba(0,0,0,0.05)] sm:rounded-2xl dark:border-white/[0.09] dark:bg-[#1F1F23] dark:shadow-[0_6px_24px_rgba(0,0,0,0.36)]"
        >
          {fetchedItems.length === 1 ? (
            (() => {
              const item = fetchedItems[0];
              const isPlaylistItem = item.isPlaylist || hasPlaylistDetected;
              const entries: PlaylistEntryPreview[] = item.playlistEntries ?? [];

              if (entries.length > 0) {
                const selectedSet = new Set(
                  selectedPlaylistEntries[item.sourceUrl] ?? [],
                );
                const selectedCount = entries.filter((e) =>
                  selectedSet.has(e.index),
                ).length;

                return (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-3 dark:border-white/[0.07]">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-[#007AFF] dark:text-[#409CFF]">
                            {item.extractor}
                          </p>
                          <span className="text-[11px] font-semibold text-[#34C759] dark:text-[#30D158]">
                            · Playlist
                          </span>
                          <span className="text-[11px] text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                            · {selectedCount} of {entries.length} selected
                          </span>
                        </div>
                        <h3 className="mt-0.5 truncate font-display text-sm font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {item.title}
                        </h3>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={selectedCount === entries.length}
                          onClick={() => onSelectAllPlaylistEntries(item.sourceUrl)}
                          className="inline-flex h-7 items-center rounded-lg border border-black/[0.08] bg-[#F5F5F7] px-2.5 text-[11px] font-semibold text-[#1D1D1F] transition-colors hover:bg-[#E8E8ED] disabled:cursor-not-allowed disabled:opacity-45 dark:border-white/[0.1] dark:bg-[#2A2A2F] dark:text-[#F5F5F7] dark:hover:bg-[#34343B] whitespace-nowrap"
                        >
                          Select All
                        </button>
                        <button
                          type="button"
                          disabled={selectedCount === 0}
                          onClick={() => onClearPlaylistEntries(item.sourceUrl)}
                          className="inline-flex h-7 items-center rounded-lg border border-black/[0.08] bg-[#F5F5F7] px-2.5 text-[11px] font-semibold text-[#6E6E73] transition-colors hover:bg-[#E8E8ED] hover:text-[#1D1D1F] disabled:cursor-not-allowed disabled:opacity-45 dark:border-white/[0.1] dark:bg-[#2A2A2F] dark:text-[#98989D] dark:hover:bg-[#34343B] dark:hover:text-[#F5F5F7] whitespace-nowrap"
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    {/* Shows max 3 full cinematic cards at a time with vertical scrollbar */}
                    <div className="max-h-[546px] space-y-3 overflow-y-auto p-3.5">
                      {entries.map((entry) => {
                        const isSelected = selectedSet.has(entry.index);
                        return (
                          <div
                            key={`${item.sourceUrl}-entry-${entry.index}`}
                            onClick={() =>
                              onTogglePlaylistEntry(item.sourceUrl, entry.index)
                            }
                            className={`flex cursor-pointer flex-col overflow-hidden rounded-xl border transition-all sm:flex-row ${
                              isSelected
                                ? 'border-[#007AFF]/30 bg-[#007AFF]/[0.03] dark:border-[#0A84FF]/35 dark:bg-[#0A84FF]/[0.06]'
                                : 'border-black/[0.08] bg-[#F2F3F6]/75 opacity-75 hover:opacity-100 dark:border-white/[0.08] dark:bg-[#17171A]'
                            }`}
                          >
                            <CinematicThumbnail
                              src={entry.thumbnail}
                              alt={entry.title}
                              durationSeconds={entry.durationSeconds}
                              className="w-full sm:w-[270px]"
                            />

                            <div className="flex min-w-0 flex-1 flex-col justify-between p-4">
                              <div className="min-w-0">
                                <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-[#007AFF] tabular-nums dark:text-[#409CFF]">
                                  #{entry.index} · {item.extractor}
                                </p>

                                <h4 className="mt-1.5 line-clamp-2 font-display text-[15px] font-bold leading-snug tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
                                  {entry.title}
                                </h4>

                                <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-[#6E6E73] dark:text-[#98989D]">
                                  <span className="font-medium text-[#1D1D1F]/80 dark:text-[#F5F5F7]/85">
                                    {entry.author}
                                  </span>
                                  {entry.durationSeconds !== null && (
                                    <>
                                      <span>·</span>
                                      <span className="tabular-nums">
                                        {formatDuration(entry.durationSeconds)}
                                      </span>
                                    </>
                                  )}
                                </p>
                              </div>

                              <div className="mt-3 flex items-center justify-between gap-2 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.07]">
                                <span className="truncate text-[11px] text-[#8E8E93]">
                                  {getDisplayHost(entry.webpageUrl || item.sourceUrl)}
                                </span>

                                <button
                                  type="button"
                                  aria-pressed={isSelected}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onTogglePlaylistEntry(
                                      item.sourceUrl,
                                      entry.index,
                                    );
                                  }}
                                  className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors whitespace-nowrap ${
                                    isSelected
                                      ? 'border border-[#007AFF]/25 bg-[#007AFF]/10 text-[#007AFF] hover:bg-[#007AFF]/15 dark:border-[#0A84FF]/30 dark:bg-[#0A84FF]/12 dark:text-[#66B2FF] dark:hover:bg-[#0A84FF]/20'
                                      : 'border border-black/[0.08] bg-transparent text-[#6E6E73] hover:border-black/[0.15] hover:text-[#1D1D1F] dark:border-white/[0.1] dark:text-[#98989D] dark:hover:border-white/[0.2] dark:hover:text-[#F5F5F7]'
                                  }`}
                                >
                                  {isSelected && <Check className="h-3 w-3" />}
                                  <span>{isSelected ? 'Selected' : 'Select'}</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              }

              return (
                <div className="flex flex-col sm:flex-row">
                  <CinematicThumbnail
                    src={item.thumbnail}
                    alt={item.title}
                    durationSeconds={item.durationSeconds}
                    className="w-full sm:w-[290px] md:w-[320px]"
                  />

                  <div className="flex min-w-0 flex-1 flex-col justify-between p-3.5 sm:p-5">
                    <div className="min-w-0">
                      <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-[#007AFF] sm:text-[11px] dark:text-[#409CFF]">
                        {item.extractor}
                        {isPlaylistItem && (
                          <span className="text-[#34C759] dark:text-[#30D158]">
                            {' · '}Playlist
                            {item.playlistCount ? ` (${item.playlistCount} items)` : ''}
                          </span>
                        )}
                      </p>

                      <h3 className="mt-1 line-clamp-2 font-display text-[14px] font-bold leading-snug tracking-tight text-[#1D1D1F] sm:mt-1.5 sm:text-[17px] dark:text-[#F5F5F7]">
                        {item.title}
                      </h3>

                      <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] text-[#6E6E73] sm:mt-2 sm:text-xs dark:text-[#98989D]">
                        <span className="font-medium text-[#1D1D1F]/80 dark:text-[#F5F5F7]/85">
                          {item.author}
                        </span>
                        {item.durationSeconds !== null && (
                          <>
                            <span>·</span>
                            <span className="tabular-nums">
                              {formatDuration(item.durationSeconds)}
                            </span>
                          </>
                        )}
                        {item.chapters.length > 0 && (
                          <span>· {item.chapters.length} chapters</span>
                        )}
                        {item.subtitles.length > 0 && (
                          <span>· {item.subtitles.length} captions</span>
                        )}
                        {item.inspectFailed && <span>· Ready to download</span>}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-black/[0.06] pt-2.5 sm:mt-4 sm:pt-3 dark:border-white/[0.07]">
                      <span className="truncate text-[10.5px] text-[#8E8E93] sm:text-[11px]">
                        {getDisplayHost(item.webpageUrl || item.sourceUrl)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()
          ) : (
            <div>
              <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-3 dark:border-white/[0.07]">
                <p className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  Fetched Media ·{' '}
                  <span className="tabular-nums">
                    {fetchedItems.length}
                  </span>{' '}
                  links
                  {totalDownloadCount !== fetchedItems.length && (
                    <span className="ml-1.5 font-normal text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                      ({totalDownloadCount} selected)
                    </span>
                  )}
                </p>
                {hasPlaylistDetected && (
                  <span className="text-[11px] font-semibold text-[#34C759] dark:text-[#30D158]">
                    Playlist detected
                  </span>
                )}
              </div>

              {/* Shows ~3 full cinematic cards at a time with vertical scrollbar */}
              <div className="max-h-[546px] space-y-3 overflow-y-auto p-3.5">
                {fetchedItems.map((item, idx) => {
                  const entries = item.playlistEntries ?? [];
                  const hasSelectableEntries = entries.length > 0;
                  const selectedSet = new Set(
                    selectedPlaylistEntries[item.sourceUrl] ?? [],
                  );
                  const selectedCount = hasSelectableEntries
                    ? entries.filter((e) => selectedSet.has(e.index)).length
                    : 0;
                  const isExpanded = Boolean(expandedPlaylistUrls[item.sourceUrl]);

                  return (
                    <div
                      key={`${item.sourceUrl}-${idx}`}
                      className="overflow-hidden rounded-xl border border-black/[0.08] bg-[#F2F3F6]/75 dark:border-white/[0.08] dark:bg-[#17171A]"
                    >
                      <div className="flex flex-col sm:flex-row">
                        <CinematicThumbnail
                          src={item.thumbnail}
                          alt={item.title}
                          durationSeconds={item.durationSeconds}
                          className="w-full sm:w-[270px]"
                        />

                        <div className="flex min-w-0 flex-1 flex-col justify-between p-4">
                          <div className="min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-[#007AFF] dark:text-[#409CFF]">
                                {item.extractor}
                                {item.isPlaylist && (
                                  <span className="text-[#34C759] dark:text-[#30D158]">
                                    {' · '}Playlist
                                    {item.playlistCount ? ` (${item.playlistCount} items)` : ''}
                                  </span>
                                )}
                              </p>

                              <HoverHelpText
                                align="right"
                                description="Remove this link from the batch"
                              >
                                <button
                                  type="button"
                                  onClick={() => onRemoveFetchedItem(item.sourceUrl)}
                                  aria-label={`Remove ${item.title}`}
                                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#8E8E93] hover:bg-black/[0.06] hover:text-[#D70015] dark:hover:bg-white/[0.08] dark:hover:text-[#FF453A]"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </HoverHelpText>
                            </div>

                            <h3 className="mt-1 line-clamp-2 font-display text-[15px] font-bold leading-snug tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
                              {item.title}
                            </h3>

                            <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-[#6E6E73] dark:text-[#98989D]">
                              <span className="font-medium text-[#1D1D1F]/80 dark:text-[#F5F5F7]/85">
                                {item.author}
                              </span>
                              {item.durationSeconds !== null && (
                                <>
                                  <span>·</span>
                                  <span className="tabular-nums">
                                    {formatDuration(item.durationSeconds)}
                                  </span>
                                </>
                              )}
                              {item.chapters.length > 0 && (
                                <span>· {item.chapters.length} chapters</span>
                              )}
                              {item.subtitles.length > 0 && (
                                <span>· {item.subtitles.length} captions</span>
                              )}
                              {item.inspectFailed && <span>· Ready to download</span>}
                            </p>
                          </div>

                          <div className="mt-3 flex items-center justify-between gap-2 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.07]">
                            <span className="truncate text-[11px] text-[#8E8E93]">
                              {getDisplayHost(item.webpageUrl || item.sourceUrl)}
                            </span>

                            {hasSelectableEntries && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedPlaylistUrls((prev) => ({
                                    ...prev,
                                    [item.sourceUrl]: !prev[item.sourceUrl],
                                  }))
                                }
                                className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors whitespace-nowrap ${
                                  isExpanded
                                    ? 'border border-[#007AFF]/25 bg-[#007AFF]/10 text-[#007AFF] dark:border-[#0A84FF]/30 dark:bg-[#0A84FF]/12 dark:text-[#66B2FF]'
                                    : 'border border-black/[0.08] bg-transparent text-[#6E6E73] hover:border-black/[0.15] hover:text-[#1D1D1F] dark:border-white/[0.1] dark:text-[#98989D] dark:hover:border-white/[0.2] dark:hover:text-[#F5F5F7]'
                                }`}
                              >
                                <span className="tabular-nums">
                                  Select ({selectedCount}/{entries.length})
                                </span>
                                {isExpanded ? (
                                  <ChevronUp className="h-3 w-3" />
                                ) : (
                                  <ChevronDown className="h-3 w-3" />
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {hasSelectableEntries && isExpanded && (
                        <div className="border-t border-black/[0.06] bg-[#F7F8FA]/85 dark:border-white/[0.07] dark:bg-[#141417]">
                          <div className="flex items-center justify-between gap-2 border-b border-black/[0.05] px-3.5 py-2 dark:border-white/[0.06]">
                            <span className="text-[11px] font-medium text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                              {selectedCount} of {entries.length} videos selected
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={selectedCount === entries.length}
                                onClick={() =>
                                  onSelectAllPlaylistEntries(item.sourceUrl)
                                }
                                className="inline-flex h-6 items-center rounded-md border border-black/[0.11] bg-[#F2F3F6] px-2 text-[10.5px] font-semibold text-[#1D1D1F] transition-colors hover:bg-[#E5E7EB] disabled:opacity-45 dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#F5F5F7] dark:hover:bg-[#34343B]"
                              >
                                Select All
                              </button>
                              <button
                                type="button"
                                disabled={selectedCount === 0}
                                onClick={() =>
                                  onClearPlaylistEntries(item.sourceUrl)
                                }
                                className="inline-flex h-6 items-center rounded-md border border-black/[0.11] bg-[#F2F3F6] px-2 text-[10.5px] font-semibold text-[#6E6E73] transition-colors hover:bg-[#E5E7EB] disabled:opacity-45 dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#98989D] dark:hover:bg-[#34343B]"
                              >
                                Clear
                              </button>
                            </div>
                          </div>

                          {/* Capped at 3 visible items at a time */}
                          <div className="max-h-[192px] divide-y divide-black/[0.05] overflow-y-auto dark:divide-white/[0.06]">
                            {entries.map((entry) => {
                              const isSelected = selectedSet.has(entry.index);
                              return (
                                <div
                                  key={`${item.sourceUrl}-sub-${entry.index}`}
                                  onClick={() =>
                                    onTogglePlaylistEntry(
                                      item.sourceUrl,
                                      entry.index,
                                    )
                                  }
                                  className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
                                >
                                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                    <span className="w-6 shrink-0 text-[11px] font-semibold text-[#8E8E93] tabular-nums">
                                      #{entry.index}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                                        {entry.title}
                                      </p>
                                      <p className="truncate text-[10.5px] text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                                        {entry.author}
                                        {entry.durationSeconds !== null
                                          ? ` · ${formatDuration(entry.durationSeconds)}`
                                          : ''}
                                      </p>
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    aria-pressed={isSelected}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onTogglePlaylistEntry(
                                        item.sourceUrl,
                                        entry.index,
                                      );
                                    }}
                                    className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-[10.5px] font-medium transition-colors whitespace-nowrap ${
                                      isSelected
                                        ? 'border border-[#007AFF]/25 bg-[#007AFF]/10 text-[#007AFF] hover:bg-[#007AFF]/15 dark:border-[#0A84FF]/30 dark:bg-[#0A84FF]/12 dark:text-[#66B2FF] dark:hover:bg-[#0A84FF]/20'
                                        : 'border border-black/[0.08] bg-transparent text-[#6E6E73] hover:border-black/[0.15] hover:text-[#1D1D1F] dark:border-white/[0.1] dark:text-[#98989D] dark:hover:border-white/[0.2] dark:hover:text-[#F5F5F7]'
                                    }`}
                                  >
                                    {isSelected && <Check className="h-3 w-3" />}
                                    <span>{isSelected ? 'Selected' : 'Select'}</span>
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Download Options Table + Destination & Action Bar */}
      <div className="rounded-xl border border-black/[0.09] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.05)] sm:rounded-2xl dark:border-white/[0.09] dark:bg-[#1F1F23] dark:shadow-[0_1px_3px_rgba(0,0,0,0.28)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3.5 dark:border-white/[0.07]">
          <div className="min-w-0">
            <h2 className="text-[13px] font-semibold text-[#1D1D1F] sm:text-sm dark:text-[#F5F5F7]">
              Download Options
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 sm:gap-2">
              <p className="text-[11px] text-[#6E6E73] sm:text-xs dark:text-[#98989D]">
                {hasFetched
                  ? activePreset.id === 'custom'
                    ? 'Live Configuration — choose your own settings below'
                    : `Using ${activePreset.name}`
                  : 'Fetch a link above to choose presets and options'}
              </p>

              {hasFetched && isPresetModified && activePreset.id !== 'custom' && (
                <>
                  <HoverHelpText
                    description="Modified for this download only; your original preset settings are untouched"
                  >
                    <span className="inline-flex h-5 items-center rounded-md bg-[#FF9500]/15 px-1.5 text-[10.5px] font-semibold text-[#C96A00] dark:bg-[#FF9F0A]/20 dark:text-[#FFB340]">
                      Customized
                    </span>
                  </HoverHelpText>

                  <HoverHelpText
                    description={`Revert changes back to ${activePreset.name}`}
                  >
                    <button
                      type="button"
                      onClick={onResetToPreset}
                      aria-label={`Reset to ${activePreset.name}`}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#007AFF] hover:underline dark:text-[#409CFF]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Reset</span>
                    </button>
                  </HoverHelpText>
                </>
              )}
            </div>
          </div>

          <div
            className={`flex w-full items-center justify-between gap-2 transition-opacity duration-150 sm:w-auto sm:justify-end sm:shrink-0 ${
              hasFetched ? 'opacity-100' : 'pointer-events-none select-none opacity-45'
            }`}
          >
            <HoverHelpText
              align="right"
              description="Apply a saved preset or switch to Live Configuration to adjust settings for this download"
            >
              <label
                htmlFor="mf-preset-select"
                className="text-[11px] font-medium text-[#6E6E73] sm:text-xs dark:text-[#98989D]"
              >
                Preset
              </label>
            </HoverHelpText>

            <AppleSelect
              id="mf-preset-select"
              ariaLabel="Download preset"
              disabled={!hasFetched}
              value={activePreset.id}
              onChange={(presetId) => {
                if (isSpotifyOnly) {
                  savedBeforeSpotifyRef.current = null;
                }
                onSelectPreset(presetId);
              }}
              groups={presetSelectGroups}
              options={[{ value: 'custom', label: 'Live Configuration' }]}
              description="Choose a preset profile; changes here stay scoped to this download"
              align="right"
              className="min-w-0 flex-1 sm:w-[176px] sm:flex-initial"
            />
          </div>
        </div>

        {/* Lightweight Two-Column Video & Audio + Modifiers */}
        <div
          aria-disabled={!hasFetched}
          className={`transition-opacity duration-150 ${
            hasFetched ? 'opacity-100' : 'pointer-events-none select-none opacity-45'
          }`}
        >
          <div className="grid grid-cols-1 divide-y divide-black/[0.06] sm:grid-cols-2 sm:divide-x sm:divide-y-0 dark:divide-white/[0.07]">
            {/* Video Column */}
            <div
              className={`space-y-2 p-3 transition-opacity sm:space-y-2.5 sm:p-4 ${
                videoEnabled ? 'opacity-100' : 'opacity-45'
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-0.5 sm:pb-1">
                <HoverHelpText description="Download the video stream; turn off to save audio or thumbnail only">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    <Film className="h-3.5 w-3.5 text-[#FF2D55] dark:text-[#FF375F]" />
                    <span>Video</span>
                  </span>
                </HoverHelpText>
                <HoverHelpText
                  align="right"
                  description="Toggle video stream on or off"
                >
                  <AppleSwitch
                    disabled={!hasFetched || isSpotifyOnly}
                    checked={videoEnabled}
                    label="Include Video"
                    onChange={handleToggleVideo}
                  />
                </HoverHelpText>
              </div>

              <div className="grid grid-cols-[50px_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[56px_minmax(0,1fr)] sm:gap-2.5">
                <HoverHelpText description="Target video resolution when available for this link">
                  <label
                    htmlFor="mf-video-quality"
                    className="text-xs font-medium text-[#6E6E73] dark:text-[#98989D]"
                  >
                    Quality
                  </label>
                </HoverHelpText>
                <AppleSelect
                  id="mf-video-quality"
                  ariaLabel="Video quality"
                  disabled={!hasFetched || !videoEnabled || isThumbnailOnly || isSubtitlesOnly}
                  value={videoQualitySelectValue}
                  onChange={(val) => {
                    const next = val as QualityPresetId;
                    onUpdateDraftSettings((prev) => ({
                      ...prev,
                      quality: next,
                      selectedVideoFormatId: '',
                      selectedAudioFormatId: '',
                    }));
                  }}
                  options={[
                    { value: 'best', label: 'Best Available' },
                    { value: '2160', label: '4K (2160p)' },
                    { value: '1440', label: '1440p QHD' },
                    { value: '1080', label: '1080p HD' },
                    { value: '720', label: '720p HD' },
                    { value: '480', label: '480p Compact' },
                  ]}
                  description="Target video resolution when available"
                  className="w-full"
                />
              </div>

              <div className="grid grid-cols-[50px_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[56px_minmax(0,1fr)] sm:gap-2.5">
                <HoverHelpText description="Container format used when saving video downloads">
                  <label
                    htmlFor="mf-video-format"
                    className="text-[11px] font-medium text-[#6E6E73] sm:text-xs dark:text-[#98989D]"
                  >
                    Format
                  </label>
                </HoverHelpText>
                <AppleSelect
                  id="mf-video-format"
                  ariaLabel="Video format"
                  disabled={!hasFetched || !videoEnabled || isThumbnailOnly || isSubtitlesOnly}
                  value={videoFormatSelectValue}
                  onChange={(val) =>
                    onUpdateDraftSettings((prev) => ({
                      ...prev,
                      container: val as OutputContainer,
                    }))
                  }
                  options={[
                    { value: 'mp4', label: 'MP4' },
                    { value: 'mkv', label: 'MKV' },
                    { value: 'webm', label: 'WebM' },
                  ]}
                  description="Output file container for video downloads"
                  className="w-full"
                />
              </div>
            </div>

            {/* Audio Column */}
            <div
              className={`space-y-2 p-3 transition-opacity sm:space-y-2.5 sm:p-4 ${
                audioEnabled ? 'opacity-100' : 'opacity-45'
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-0.5 sm:pb-1">
                <HoverHelpText description="Include audio track in video downloads or save standalone audio">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    <Music className="h-3.5 w-3.5 text-[#FF9500] dark:text-[#FF9F0A]" />
                    <span>Audio</span>
                  </span>
                </HoverHelpText>
                <HoverHelpText
                  align="right"
                  description="Toggle audio track on or off"
                >
                  <AppleSwitch
                    disabled={!hasFetched || isSpotifyOnly}
                    checked={audioEnabled}
                    label="Include Audio"
                    onChange={handleToggleAudio}
                  />
                </HoverHelpText>
              </div>

              <div className="grid grid-cols-[50px_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[56px_minmax(0,1fr)] sm:gap-2.5">
                <HoverHelpText description="Container format for standalone audio downloads">
                  <label
                    htmlFor="mf-audio-format"
                    className="text-[11px] font-medium text-[#6E6E73] sm:text-xs dark:text-[#98989D]"
                  >
                    Format
                  </label>
                </HoverHelpText>
                {videoEnabled ? (
                  <AppleSelect
                    id="mf-audio-format"
                    ariaLabel="Audio format"
                    disabled
                    value="merged"
                    onChange={() => {}}
                    options={[
                      {
                        value: 'merged',
                        label: audioEnabled
                          ? `Included in ${videoFormatSelectValue.toUpperCase()}`
                          : 'None (Muted)',
                      },
                    ]}
                    description="Turn off Video to choose standalone audio formats"
                    align="right"
                    className="w-full"
                  />
                ) : (
                  <AppleSelect
                    id="mf-audio-format"
                    ariaLabel="Audio format"
                    disabled={!hasFetched || !audioEnabled || isThumbnailOnly || isSubtitlesOnly}
                    value={audioFormatSelectValue}
                    onChange={(val) => {
                      const nextContainer = val as OutputContainer;
                      onUpdateDraftSettings((prev) => ({
                        ...prev,
                        container: nextContainer,
                        quality:
                          nextContainer === 'mp3'
                            ? 'audio_mp3'
                            : nextContainer === 'flac'
                              ? 'audio_flac'
                              : nextContainer === 'm4a'
                                ? 'audio_m4a'
                                : 'best',
                      }));
                    }}
                    options={[
                      { value: 'mp3', label: 'MP3' },
                      { value: 'm4a', label: 'M4A (AAC)' },
                      { value: 'flac', label: 'FLAC (Lossless)' },
                      { value: 'opus', label: 'Opus' },
                      { value: 'wav', label: 'WAV' },
                    ]}
                    description="Container format for standalone audio files"
                    align="right"
                    className="w-full"
                  />
                )}
              </div>

              <div className="grid grid-cols-[50px_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[56px_minmax(0,1fr)] sm:gap-2.5">
                <HoverHelpText description="Target audio bitrate when downloading audio-only files">
                  <label
                    htmlFor="mf-audio-quality"
                    className="text-[11px] font-medium text-[#6E6E73] sm:text-xs dark:text-[#98989D]"
                  >
                    Quality
                  </label>
                </HoverHelpText>
                <AppleSelect
                  id="mf-audio-quality"
                  ariaLabel="Audio quality"
                  disabled={
                    !hasFetched || !audioEnabled || videoEnabled || isThumbnailOnly || isSubtitlesOnly
                  }
                  value={draftSettings.audioQuality}
                  onChange={(val) =>
                    onUpdateDraftSettings((prev) => ({
                      ...prev,
                      audioQuality: val as AudioQualityLevel,
                    }))
                  }
                  options={[
                    { value: 'best', label: 'Best (320 kbps)' },
                    { value: '256k', label: 'High (256 kbps)' },
                    { value: '192k', label: 'Standard (192 kbps)' },
                    { value: '128k', label: 'Compact (128 kbps)' },
                  ]}
                  description="Target bitrate for standalone audio exports"
                  align="right"
                  className="w-full"
                />
              </div>
            </div>
          </div>

          {/* Playlist Options (Always Visible; Strictly Single Line) */}
          <div
            aria-disabled={!hasFetched || !hasPlaylistDetected}
            className={`border-t border-black/[0.06] px-3 py-2.5 transition-opacity sm:px-4 sm:py-3 dark:border-white/[0.07] ${
              hasFetched && hasPlaylistDetected
                ? 'opacity-100'
                : 'pointer-events-none select-none opacity-45'
            }`}
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <ListOrdered className="h-3.5 w-3.5 shrink-0 text-[#34C759] dark:text-[#30D158]" />
                <HoverHelpText description="Choose whether to download only the linked video, the full playlist, or specific item numbers">
                  <span className="whitespace-nowrap text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Playlist
                  </span>
                </HoverHelpText>
                {hasFetched && hasPlaylistDetected && playlistItemCount !== null ? (
                  <span className="truncate text-[11px] text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                    · {playlistItemCount} items
                  </span>
                ) : (
                  <span className="truncate text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                    {hasFetched ? '· Single video link' : '· Available for playlist links'}
                  </span>
                )}
              </div>

              <div className="flex w-full flex-nowrap items-center gap-2 sm:w-auto sm:shrink-0">
                <div className="min-w-0 flex-1 sm:w-[152px] sm:flex-none">
                  <AppleSelect
                    id="mf-playlist-mode"
                    ariaLabel="Playlist download mode"
                    disabled={!hasFetched || !hasPlaylistDetected}
                    value={draftSettings.playlist.mode}
                    onChange={(val) =>
                      onUpdateDraftSettings((prev) => ({
                        ...prev,
                        playlist: {
                          ...prev.playlist,
                          mode: val as PlaylistMode,
                        },
                      }))
                    }
                    options={[
                      { value: 'single', label: 'Single Video Only' },
                      { value: 'all', label: 'Entire Playlist' },
                      { value: 'range', label: 'Selected Range' },
                    ]}
                    description="Select how playlist links should be downloaded"
                    align="right"
                    className="w-full"
                  />
                </div>

                <HoverHelpText
                  align="right"
                  description="Enter item numbers or ranges, e.g. 1-5 or 1,3,7-10"
                  className={`shrink-0 transition-opacity ${
                    draftSettings.playlist.mode === 'range' ? 'opacity-100' : 'opacity-45'
                  }`}
                >
                  <input
                    type="text"
                    disabled={
                      !hasFetched ||
                      !hasPlaylistDetected ||
                      draftSettings.playlist.mode !== 'range'
                    }
                    value={draftSettings.playlist.items}
                    onChange={(e) =>
                      onUpdateDraftSettings((prev) => ({
                        ...prev,
                        playlist: { ...prev.playlist, items: e.target.value },
                      }))
                    }
                    placeholder="1-5"
                    aria-label="Playlist item range"
                    className="h-7 w-14 shrink-0 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2 text-[11px] text-[#1D1D1F] tabular-nums placeholder:text-[#8E8E93] focus:border-[#007AFF] focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 sm:h-8 sm:w-20 sm:px-2.5 sm:text-xs dark:border-white/[0.1] dark:bg-[#141417] dark:text-[#F5F5F7] dark:focus:border-[#0A84FF] dark:focus:bg-[#18181C]"
                  />
                </HoverHelpText>

                <HoverHelpText
                  align="right"
                  description="Download playlist entries in reverse order"
                  className={`shrink-0 transition-opacity ${
                    draftSettings.playlist.mode !== 'single' ? 'opacity-100' : 'opacity-45'
                  }`}
                >
                  <label className="inline-flex shrink-0 items-center gap-1.5 pl-0.5 text-[11px] font-medium text-[#6E6E73] whitespace-nowrap sm:text-xs dark:text-[#98989D]">
                    <span>Reverse</span>
                    <AppleSwitch
                      disabled={
                        !hasFetched ||
                        !hasPlaylistDetected ||
                        draftSettings.playlist.mode === 'single'
                      }
                      checked={draftSettings.playlist.reverse}
                      label="Reverse Playlist Order"
                      onChange={(reverse) =>
                        onUpdateDraftSettings((prev) => ({
                          ...prev,
                          playlist: { ...prev.playlist, reverse },
                        }))
                      }
                    />
                  </label>
                </HoverHelpText>
              </div>
            </div>
          </div>

          {/* Clip Trimming Section */}
          <div
            aria-disabled={isThumbnailOnly || isSubtitlesOnly}
            className={`border-t border-black/[0.06] px-3 py-2.5 transition-opacity sm:px-4 sm:py-3 dark:border-white/[0.07] ${
              isThumbnailOnly || isSubtitlesOnly
                ? 'pointer-events-none select-none opacity-45'
                : 'opacity-100'
            }`}
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-2.5">
              <div className="flex items-center justify-between gap-3 sm:justify-start">
                <HoverHelpText description="Cut out and download only a specific time range from the media">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    <Scissors className="h-3.5 w-3.5 text-[#FF2D55] dark:text-[#FF375F]" />
                    <span>Clip Trimming</span>
                  </span>
                </HoverHelpText>
                <HoverHelpText description="Enable or disable clip trimming for this download">
                  <AppleSwitch
                    disabled={!hasFetched}
                    checked={draftSettings.trim.enabled}
                    label="Clip Trimming"
                    onChange={(enabled) =>
                      onUpdateDraftSettings((prev) => ({
                        ...prev,
                        trim: { ...prev.trim, enabled },
                      }))
                    }
                  />
                </HoverHelpText>
              </div>

              <div
                className={`flex flex-wrap items-center gap-2.5 transition-opacity sm:gap-3 ${
                  draftSettings.trim.enabled ? 'opacity-100' : 'opacity-45'
                }`}
              >
                <HoverHelpText
                  align="right"
                  description="Start timestamp for the trimmed clip (MM:SS or HH:MM:SS)"
                >
                  <label className="flex items-center gap-1.5 text-[11px] font-medium text-[#6E6E73] sm:text-xs dark:text-[#98989D]">
                    <span>Start</span>
                    <input
                      type="text"
                      disabled={!hasFetched || !draftSettings.trim.enabled}
                      value={draftSettings.trim.startTime}
                      onChange={(e) =>
                        onUpdateDraftSettings((prev) => ({
                          ...prev,
                          trim: { ...prev.trim, startTime: e.target.value },
                        }))
                      }
                      placeholder="00:00"
                      aria-label="Trim start time"
                      className="h-7 w-16 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2 text-[11px] text-[#1D1D1F] tabular-nums placeholder:text-[#8E8E93] focus:border-[#007AFF] focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 sm:h-8 sm:w-20 sm:px-2.5 sm:text-xs dark:border-white/[0.1] dark:bg-[#141417] dark:text-[#F5F5F7] dark:focus:border-[#0A84FF] dark:focus:bg-[#18181C]"
                    />
                  </label>
                </HoverHelpText>

                <HoverHelpText
                  align="right"
                  description="End timestamp for the trimmed clip (MM:SS or HH:MM:SS)"
                >
                  <label className="flex items-center gap-1.5 text-[11px] font-medium text-[#6E6E73] sm:text-xs dark:text-[#98989D]">
                    <span>End</span>
                    <input
                      type="text"
                      disabled={!hasFetched || !draftSettings.trim.enabled}
                      value={draftSettings.trim.endTime}
                      onChange={(e) =>
                        onUpdateDraftSettings((prev) => ({
                          ...prev,
                          trim: { ...prev.trim, endTime: e.target.value },
                        }))
                      }
                      placeholder={
                        fetchedItems.length === 1 && fetchedItems[0]?.durationSeconds
                          ? formatDuration(fetchedItems[0].durationSeconds)
                          : '02:30'
                      }
                      aria-label="Trim end time"
                      className="h-7 w-16 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2 text-[11px] text-[#1D1D1F] tabular-nums placeholder:text-[#8E8E93] focus:border-[#007AFF] focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 sm:h-8 sm:w-20 sm:px-2.5 sm:text-xs dark:border-white/[0.1] dark:bg-[#141417] dark:text-[#F5F5F7] dark:focus:border-[#0A84FF] dark:focus:bg-[#18181C]"
                    />
                  </label>
                </HoverHelpText>
              </div>
            </div>
          </div>
        </div>

        {/* Save Destination & Download Action Bar */}
        <div className="border-t border-black/[0.06] px-3 py-2.5 sm:px-4 sm:py-3.5 dark:border-white/[0.07]">
          <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <HoverHelpText description="Destination folder on your device for this download">
                <span className="text-[11px] font-medium text-[#6E6E73] sm:text-xs dark:text-[#98989D]">
                  Save to
                </span>
              </HoverHelpText>

              <HoverHelpText
                description={
                  resolvedSaveDir
                    ? `Click to change destination folder (${resolvedSaveDir})`
                    : 'Click to browse and choose destination folder'
                }
              >
                <button
                  type="button"
                  onClick={onPickSaveFolder}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2 text-[11px] font-medium text-[#1D1D1F] transition-colors hover:border-[#007AFF]/40 hover:bg-[#E5E7EB] sm:h-8 sm:px-2.5 sm:text-xs dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#F5F5F7] dark:hover:border-[#0A84FF]/40 dark:hover:bg-[#34343B] whitespace-nowrap shrink-0"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-[#007AFF] dark:text-[#409CFF]" />
                  <span>{folderName}</span>
                </button>
              </HoverHelpText>
            </div>

            <HoverHelpText
              align="right"
              description={
                isOffline
                  ? "You're offline. Reconnect to start downloading."
                  : hasFetched
                    ? totalDownloadCount === 0
                      ? 'Select at least one video from the playlist to start downloading'
                      : isSubtitlesOnly
                        ? 'Download subtitle or transcript file(s) only and track progress in Queue'
                        : isThumbnailOnly
                          ? 'Download thumbnail image(s) only and track progress in Queue'
                          : 'Start downloading and track progress in Queue'
                    : 'Fetch a link above first to enable downloading'
              }
              className="w-full sm:w-auto"
            >
              <button
                type="button"
                disabled={isOffline || !hasFetched || startingDownload || totalDownloadCount === 0}
                onClick={onStartDownload}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#007AFF] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0066D6] disabled:cursor-not-allowed disabled:opacity-45 sm:h-10 sm:w-auto sm:shrink-0 sm:rounded-xl sm:px-5 dark:bg-[#0A84FF] dark:hover:bg-[#1E8FFF] whitespace-nowrap"
              >
                {startingDownload ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Starting Download...</span>
                  </>
                ) : isOffline ? (
                  <>
                    <WifiOff className="h-3.5 w-3.5" />
                    <span>Offline</span>
                  </>
                ) : (
                  <>
                    <Download className="h-3.5 w-3.5" />
                    <span>
                      {isSubtitlesOnly
                        ? draftSettings.subtitles.format === 'txt'
                          ? totalDownloadCount > 1
                            ? `Download Transcripts (${totalDownloadCount})`
                            : 'Download Transcript'
                          : totalDownloadCount > 1
                            ? `Download Subtitles (${totalDownloadCount})`
                            : 'Download Subtitles'
                        : isThumbnailOnly
                          ? totalDownloadCount > 1
                            ? `Download Thumbnails (${totalDownloadCount})`
                            : 'Download Thumbnail'
                          : `Complete Download${totalDownloadCount > 1 ? ` (${totalDownloadCount})` : ''}`}
                    </span>
                  </>
                )}
              </button>
            </HoverHelpText>
          </div>
        </div>
      </div>

      {/* Supported Sites Footer */}
      <SupportedSitesFooter spotdlEnabled={Boolean(engineStatus?.spotdlEnabled)} />
    </div>
  );
}
