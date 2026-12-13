import {
  ArrowUpCircle,
  Captions,
  Cookie,
  Cpu,
  Download,
  FileText,
  Film,
  Gauge,
  Globe,
  Image,
  Laptop,
  ListOrdered,
  Loader2,
  Moon,
  Music,
  Network,
  Radio,
  RefreshCw,
  Shield,
  Split,
  Sun,
} from 'lucide-react';
import {
  ALL_SPONSORBLOCK_CATEGORIES,
  type AudioQualityLevel,
  type CookiesBrowser,
  type DownloadSettings,
  type EngineStatus,
  type FilenameStyle,
  type NetworkSettings,
  type OutputContainer,
  type PlaylistMode,
  type QualityPresetId,
  type SponsorBlockCategory,
  type SponsorBlockMode,
  type SubtitleFormat,
  type VideoCodecPref,
} from '../../shared/types';
import {
  AppleSelect,
  AppleSwitch,
  GroupedCard,
  SettingRow,
} from './AppleControls';

interface SettingsSectionProps {
  settings: DownloadSettings;
  onUpdateSettings: (updater: (prev: DownloadSettings) => DownloadSettings) => void;
}

export const SUBTITLE_LANGUAGE_OPTIONS: Array<{ code: string; label: string }> = [
  { code: 'en', label: 'English (en)' },
  { code: 'es', label: 'Spanish (es)' },
  { code: 'fr', label: 'French (fr)' },
  { code: 'de', label: 'German (de)' },
  { code: 'pt', label: 'Portuguese (pt)' },
  { code: 'it', label: 'Italian (it)' },
  { code: 'ja', label: 'Japanese (ja)' },
  { code: 'ko', label: 'Korean (ko)' },
  { code: 'zh-Hans', label: 'Chinese Simplified (zh-Hans)' },
  { code: 'zh-Hant', label: 'Chinese Traditional (zh-Hant)' },
  { code: 'ar', label: 'Arabic (ar)' },
  { code: 'hi', label: 'Hindi (hi)' },
  { code: 'ru', label: 'Russian (ru)' },
  { code: 'nl', label: 'Dutch (nl)' },
  { code: 'pl', label: 'Polish (pl)' },
  { code: 'tr', label: 'Turkish (tr)' },
  { code: 'all', label: 'All Available Languages' },
];

const selectWidthClass = 'w-32 sm:w-56';

const inputClass =
  'h-7 w-32 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2 text-[11px] text-[#1D1D1F] placeholder:text-[#8E8E93] focus:border-[#007AFF] focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:h-8 sm:w-56 sm:px-2.5 sm:text-xs dark:border-white/[0.1] dark:bg-[#141417] dark:text-[#F5F5F7] dark:focus:border-[#0A84FF] dark:focus:bg-[#18181C]';

function isAudioContainerType(container: OutputContainer): boolean {
  return (
    container === 'mp3' ||
    container === 'm4a' ||
    container === 'flac' ||
    container === 'opus' ||
    container === 'wav'
  );
}

export function QualityCodecsView({ settings, onUpdateSettings }: SettingsSectionProps) {
  const isAudioOnly =
    settings.quality === 'audio_mp3' ||
    settings.quality === 'audio_flac' ||
    settings.quality === 'audio_m4a' ||
    isAudioContainerType(settings.container);

  const videoEnabled = !isAudioOnly;
  const audioEnabled = isAudioOnly || settings.includeAudio !== false;

  const videoQualityValue =
    settings.quality === 'custom' || settings.quality.startsWith('audio_')
      ? 'best'
      : settings.quality;

  const videoFormatValue =
    settings.container === 'mkv' || settings.container === 'webm'
      ? settings.container
      : 'mp4';

  const audioFormatValue = isAudioContainerType(settings.container)
    ? settings.container
    : 'mp3';

  const handleToggleVideo = (nextVideo: boolean) => {
    if (!nextVideo) {
      onUpdateSettings((prev) => ({
        ...prev,
        quality: 'audio_mp3',
        container: isAudioContainerType(prev.container) ? prev.container : 'mp3',
        includeAudio: true,
        selectedVideoFormatId: '',
        selectedAudioFormatId: '',
      }));
    } else {
      onUpdateSettings((prev) => ({
        ...prev,
        quality: prev.quality.startsWith('audio_') ? 'best' : prev.quality,
        container: isAudioContainerType(prev.container) ? 'mp4' : prev.container,
        selectedVideoFormatId: '',
        selectedAudioFormatId: '',
      }));
    }
  };

  const handleToggleAudio = (nextAudio: boolean) => {
    if (!nextAudio) {
      if (!videoEnabled) {
        onUpdateSettings((prev) => ({
          ...prev,
          quality: 'best',
          container: 'mp4',
          includeAudio: false,
          selectedVideoFormatId: '',
          selectedAudioFormatId: '',
        }));
      } else {
        onUpdateSettings((prev) => ({
          ...prev,
          includeAudio: false,
          selectedAudioFormatId: '',
        }));
      }
    } else {
      onUpdateSettings((prev) => ({
        ...prev,
        includeAudio: true,
      }));
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <GroupedCard title="Video">
        <SettingRow
          title="Include Video"
          description="Download the video stream; turn off for audio-only presets"
          icon={Film}
          iconColor="#FF2D55"
          control={
            <AppleSwitch
              checked={videoEnabled}
              label="Include Video"
              onChange={handleToggleVideo}
            />
          }
        />

        <SettingRow
          title="Video Quality"
          description="Maximum resolution downloaded when available for the source link"
          control={
            <AppleSelect
              id="mf-preset-video-quality"
              ariaLabel="Video Quality"
              disabled={!videoEnabled}
              value={videoQualityValue}
              onChange={(val) => {
                const next = val as QualityPresetId;
                onUpdateSettings((prev) => ({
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
              className={selectWidthClass}
            />
          }
        />

        <SettingRow
          title="Video Format"
          description="Output file container used when saving video downloads"
          control={
            <AppleSelect
              id="mf-preset-video-format"
              ariaLabel="Video Format"
              disabled={!videoEnabled}
              value={videoFormatValue}
              onChange={(val) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  container: val as OutputContainer,
                }))
              }
              options={[
                { value: 'mp4', label: 'MP4 (Universal)' },
                { value: 'mkv', label: 'MKV (Archival)' },
                { value: 'webm', label: 'WebM' },
              ]}
              className={selectWidthClass}
            />
          }
        />

        <SettingRow
          title="Video Codec"
          description="Preferred video compression codec; Automatic picks the best match for your format"
          control={
            <AppleSelect
              id="mf-preset-video-codec"
              ariaLabel="Video Codec"
              disabled={!videoEnabled}
              value={settings.videoCodec}
              onChange={(val) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  videoCodec: val as VideoCodecPref,
                }))
              }
              options={[
                { value: 'auto', label: 'Automatic' },
                { value: 'h264', label: 'H.264 (Maximum Compatibility)' },
                { value: 'hevc', label: 'HEVC / H.265 (Apple Native)' },
                { value: 'av1', label: 'AV1 (Smallest Size)' },
                { value: 'vp9', label: 'VP9' },
              ]}
              className={selectWidthClass}
            />
          }
        />
      </GroupedCard>

      <GroupedCard
        title="Audio"
        footer={
          videoEnabled
            ? audioEnabled
              ? 'Turn off Include Video above to save standalone MP3, M4A, or FLAC audio files.'
              : 'Audio is muted; video downloads will save without sound.'
            : undefined
        }
      >
        <SettingRow
          title="Include Audio"
          description="Include sound in video downloads or save standalone audio files"
          icon={Music}
          iconColor="#FF9500"
          control={
            <AppleSwitch
              checked={audioEnabled}
              label="Include Audio"
              onChange={handleToggleAudio}
            />
          }
        />

        <SettingRow
          title="Audio Format"
          description="Container format for standalone audio downloads"
          control={
            videoEnabled ? (
              <AppleSelect
                id="mf-preset-audio-format"
                ariaLabel="Audio Format"
                disabled
                value="merged"
                onChange={() => {}}
                options={[
                  {
                    value: 'merged',
                    label: audioEnabled
                      ? `Included in ${videoFormatValue.toUpperCase()}`
                      : 'None (Muted)',
                  },
                ]}
                className={selectWidthClass}
              />
            ) : (
              <AppleSelect
                id="mf-preset-audio-format"
                ariaLabel="Audio Format"
                disabled={!audioEnabled}
                value={audioFormatValue}
                onChange={(val) => {
                  const nextContainer = val as OutputContainer;
                  onUpdateSettings((prev) => ({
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
                  { value: 'wav', label: 'WAV (Uncompressed)' },
                ]}
                className={selectWidthClass}
              />
            )
          }
        />

        <SettingRow
          title="Audio Quality"
          description="Target audio bitrate used when extracting standalone audio tracks"
          control={
            <AppleSelect
              id="mf-preset-audio-quality"
              ariaLabel="Audio Quality"
              disabled={!audioEnabled || videoEnabled}
              value={settings.audioQuality}
              onChange={(val) =>
                onUpdateSettings((prev) => ({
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
              className={selectWidthClass}
            />
          }
        />
      </GroupedCard>
    </div>
  );
}

export function SubtitlesChaptersView({ settings, onUpdateSettings }: SettingsSectionProps) {
  const languageOptions = [
    ...(!SUBTITLE_LANGUAGE_OPTIONS.some(
      (opt) => opt.code === settings.subtitles.language,
    )
      ? [
          {
            value: settings.subtitles.language,
            label: settings.subtitles.language,
          },
        ]
      : []),
    ...SUBTITLE_LANGUAGE_OPTIONS.map((opt) => ({
      value: opt.code,
      label: opt.label,
    })),
  ];

  return (
    <div className="space-y-4 sm:space-y-6">
      <GroupedCard title="Subtitles & Captions">
        <SettingRow
          title="Download Subtitles"
          description="Fetch available closed captions with your download"
          icon={Captions}
          iconColor="#30B0C7"
          control={
            <AppleSwitch
              checked={settings.subtitles.enabled}
              label="Download Subtitles"
              onChange={(enabled) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  subtitles: { ...prev.subtitles, enabled },
                }))
              }
            />
          }
        />

        <SettingRow
          title="Subtitle Languages"
          description="Preferred subtitle language downloaded with the video"
          control={
            <AppleSelect
              ariaLabel="Subtitle language"
              disabled={!settings.subtitles.enabled}
              value={settings.subtitles.language}
              onChange={(language) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  subtitles: { ...prev.subtitles, language },
                }))
              }
              options={languageOptions}
              className={selectWidthClass}
            />
          }
        />

        <SettingRow
          title="Include Auto-Generated Captions"
          description="Fallback to automatic speech captions if manual subtitles are missing"
          control={
            <AppleSwitch
              disabled={!settings.subtitles.enabled}
              checked={settings.subtitles.includeAutoGenerated}
              label="Include Auto-Generated Captions"
              onChange={(includeAutoGenerated) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  subtitles: { ...prev.subtitles, includeAutoGenerated },
                }))
              }
            />
          }
        />

        <SettingRow
          title="Embed Inside Video"
          description="Turn off to export a separate subtitle file instead"
          control={
            <AppleSwitch
              disabled={!settings.subtitles.enabled}
              checked={settings.subtitles.embedInVideo}
              label="Embed Inside Video"
              onChange={(embedInVideo) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  subtitles: { ...prev.subtitles, embedInVideo },
                }))
              }
            />
          }
        />

        {!settings.subtitles.embedInVideo && (
          <SettingRow
            title="Standalone Subtitle Format"
            description="Format used when saving external subtitle files"
            control={
              <AppleSelect
                ariaLabel="Standalone Subtitle Format"
                disabled={!settings.subtitles.enabled}
                value={settings.subtitles.format}
                onChange={(val) =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    subtitles: {
                      ...prev.subtitles,
                      format: val as SubtitleFormat,
                    },
                  }))
                }
                options={[
                  { value: 'srt', label: 'SRT (Standard)' },
                  { value: 'vtt', label: 'WebVTT (.vtt)' },
                  { value: 'ass', label: 'ASS (Styled)' },
                ]}
                className={selectWidthClass}
              />
            }
          />
        )}
      </GroupedCard>

      <GroupedCard title="Chapters">
        <SettingRow
          title="Embed Chapter Markers"
          description="Include clickable timeline chapters in supported players"
          icon={ListOrdered}
          iconColor="#5856D6"
          control={
            <AppleSwitch
              checked={settings.embedChapters}
              label="Embed Chapter Markers"
              onChange={(embedChapters) =>
                onUpdateSettings((prev) => ({ ...prev, embedChapters }))
              }
            />
          }
        />

        <SettingRow
          title="Split Video by Chapters"
          description="Automatically splits long videos into separate files for each chapter"
          icon={Split}
          iconColor="#FF9500"
          control={
            <AppleSwitch
              checked={settings.splitChapters}
              label="Split Video by Chapters"
              onChange={(splitChapters) =>
                onUpdateSettings((prev) => ({ ...prev, splitChapters }))
              }
            />
          }
        />
      </GroupedCard>
    </div>
  );
}

export function SponsorBlockView({ settings, onUpdateSettings }: SettingsSectionProps) {
  const toggleCategory = (cat: SponsorBlockCategory) => {
    onUpdateSettings((prev) => {
      const exists = prev.sponsorBlock.categories.includes(cat);
      const next = exists
        ? prev.sponsorBlock.categories.filter((c) => c !== cat)
        : [...prev.sponsorBlock.categories, cat];
      return {
        ...prev,
        sponsorBlock: { ...prev.sponsorBlock, categories: next },
      };
    });
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <GroupedCard title="SponsorBlock">
        <SettingRow
          title="SponsorBlock Action"
          description="Cut sponsored segments out of the file or mark them as chapters"
          icon={Shield}
          iconColor="#AF52DE"
          control={
            <AppleSelect
              ariaLabel="SponsorBlock Action"
              value={settings.sponsorBlock.mode}
              onChange={(val) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  sponsorBlock: {
                    ...prev.sponsorBlock,
                    mode: val as SponsorBlockMode,
                  },
                }))
              }
              options={[
                { value: 'off', label: 'Off' },
                { value: 'remove', label: 'Remove Segments' },
                { value: 'mark', label: 'Mark as Chapters' },
              ]}
              className={selectWidthClass}
            />
          }
        />

        {settings.sponsorBlock.mode !== 'off' &&
          ALL_SPONSORBLOCK_CATEGORIES.map((cat) => (
            <SettingRow
              key={cat.id}
              title={cat.label}
              description={cat.description}
              control={
                <AppleSwitch
                  checked={settings.sponsorBlock.categories.includes(cat.id)}
                  label={cat.label}
                  onChange={() => toggleCategory(cat.id)}
                />
              }
            />
          ))}
      </GroupedCard>
    </div>
  );
}

export function PlaylistsView({ settings, onUpdateSettings }: SettingsSectionProps) {
  return (
    <div className="space-y-4 sm:space-y-6">
      <GroupedCard title="Playlists & Live Streams">
        <SettingRow
          title="Playlist Link Behavior"
          description="Control what happens when a link belongs to a playlist"
          icon={ListOrdered}
          iconColor="#34C759"
          control={
            <AppleSelect
              ariaLabel="Playlist Link Behavior"
              value={settings.playlist.mode}
              onChange={(val) =>
                onUpdateSettings((prev) => ({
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
                { value: 'range', label: 'Specific Item Range' },
              ]}
              className={selectWidthClass}
            />
          }
        />

        {settings.playlist.mode === 'range' && (
          <SettingRow
            title="Playlist Items"
            description="Specify playlist item indices to download, such as 1-5 or 1,3,7-10"
            control={
              <input
                type="text"
                value={settings.playlist.items}
                onChange={(e) =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    playlist: { ...prev.playlist, items: e.target.value },
                  }))
                }
                placeholder="1-5"
                className="h-7 w-24 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2 text-[11px] text-[#1D1D1F] placeholder:text-[#8E8E93] focus:border-[#007AFF] focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:h-8 sm:w-36 sm:px-2.5 sm:text-xs dark:border-white/[0.1] dark:bg-[#141417] dark:text-[#F5F5F7] dark:focus:border-[#0A84FF] dark:focus:bg-[#18181C] tabular-nums"
              />
            }
          />
        )}

        {settings.playlist.mode !== 'single' && (
          <SettingRow
            title="Reverse Playlist Order"
            description="Download items starting from the end of the list"
            control={
              <AppleSwitch
                checked={settings.playlist.reverse}
                label="Reverse Playlist Order"
                onChange={(reverse) =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    playlist: { ...prev.playlist, reverse },
                  }))
                }
              />
            }
          />
        )}

        <SettingRow
          title="Record Live Streams From Start"
          description="Downloads live broadcasts from the beginning when supported"
          icon={Radio}
          iconColor="#FF3B30"
          control={
            <AppleSwitch
              checked={settings.network.liveFromStart}
              label="Record Live Streams From Start"
              onChange={(liveFromStart) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  network: { ...prev.network, liveFromStart },
                }))
              }
            />
          }
        />
      </GroupedCard>
    </div>
  );
}

export function FileNamingMetadataView({
  settings,
  onUpdateSettings,
}: SettingsSectionProps) {
  return (
    <div className="space-y-4 sm:space-y-6">
      <GroupedCard title="File Naming & Metadata">
        <SettingRow
          title="Filename Pattern"
          description="How downloaded media files are named"
          icon={FileText}
          iconColor="#007AFF"
          control={
            <AppleSelect
              ariaLabel="Filename Pattern"
              value={settings.filenameStyle}
              onChange={(val) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  filenameStyle: val as FilenameStyle,
                }))
              }
              options={[
                { value: 'title', label: 'Video Title' },
                { value: 'creator_title', label: 'Creator - Video Title' },
                { value: 'title_quality', label: 'Video Title [Resolution]' },
                { value: 'playlist_title', label: '01 - Playlist Title' },
                { value: 'date_title', label: 'Upload Date - Title' },
              ]}
              className={selectWidthClass}
            />
          }
        />

        <SettingRow
          title="ASCII-Safe Filenames"
          description="Removes spaces and special symbols for cross-platform compatibility"
          control={
            <AppleSwitch
              checked={settings.restrictFilenames}
              label="ASCII-Safe Filenames"
              onChange={(restrictFilenames) =>
                onUpdateSettings((prev) => ({ ...prev, restrictFilenames }))
              }
            />
          }
        />

        <SettingRow
          title="Embed Metadata Tags"
          description="Writes title, artist, upload date, and description into the media tags"
          control={
            <AppleSwitch
              checked={settings.embedMetadata}
              label="Embed Metadata Tags"
              onChange={(embedMetadata) =>
                onUpdateSettings((prev) => ({ ...prev, embedMetadata }))
              }
            />
          }
        />

        <SettingRow
          title="Embed Cover Art Thumbnail"
          description="Embeds video artwork inside MP4, MKV, MP3, M4A, and FLAC files"
          icon={Image}
          iconColor="#FF9500"
          control={
            <AppleSwitch
              checked={settings.embedThumbnail}
              label="Embed Cover Art Thumbnail"
              onChange={(embedThumbnail) =>
                onUpdateSettings((prev) => ({ ...prev, embedThumbnail }))
              }
            />
          }
        />

        <SettingRow
          title="Save Separate Thumbnail Image"
          description="Saves the cover artwork image alongside the downloaded media file"
          control={
            <AppleSwitch
              checked={settings.writeThumbnailFile}
              label="Save Separate Thumbnail Image"
              onChange={(writeThumbnailFile) =>
                onUpdateSettings((prev) => ({ ...prev, writeThumbnailFile }))
              }
            />
          }
        />

        <SettingRow
          title="Save Description Text File"
          description="Saves the video description as a .description file next to the media"
          control={
            <AppleSwitch
              checked={settings.writeDescriptionFile}
              label="Save Description Text File"
              onChange={(writeDescriptionFile) =>
                onUpdateSettings((prev) => ({ ...prev, writeDescriptionFile }))
              }
            />
          }
        />
      </GroupedCard>
    </div>
  );
}

export function GlobalSettingsView({
  networkSettings,
  onUpdateNetworkSettings,
  engineStatus,
  engineLoading,
  installingEngine,
  updatingEngine,
  checkingUpdates,
  onInstallEngine,
  onUpdateEngine,
  onCheckForUpdates,
  onToggleAutoCheckUpdates,
  isDark,
  onSelectTheme,
}: {
  networkSettings: NetworkSettings;
  onUpdateNetworkSettings: (
    updater: (prev: NetworkSettings) => NetworkSettings,
  ) => void;
  engineStatus: EngineStatus | null;
  engineLoading: boolean;
  installingEngine: boolean;
  updatingEngine: boolean;
  checkingUpdates: boolean;
  onInstallEngine: () => void;
  onUpdateEngine: () => void;
  onCheckForUpdates: () => void;
  onToggleAutoCheckUpdates: (enabled: boolean) => void;
  isDark: boolean;
  onSelectTheme: (dark: boolean) => void;
}) {
  const isDesktop = Boolean(
    window.mediaforgeDesktop?.isDesktop || engineStatus?.isDesktop,
  );
  const isInstalling = Boolean(installingEngine || engineStatus?.installing);
  const isUpdating = Boolean(updatingEngine || engineStatus?.updating);
  const isChecking = Boolean(checkingUpdates || engineStatus?.checkingUpdate);

  return (
    <div className="space-y-4 sm:space-y-6">
      <GroupedCard title="Appearance">
        <SettingRow
          title="Theme"
          description="Choose between Light and Dark appearance for yt-dlp GUI"
          icon={isDark ? Moon : Sun}
          iconColor="#FF9500"
          control={
            <div
              role="radiogroup"
              aria-label="Theme"
              className="inline-flex rounded-lg bg-black/[0.06] p-0.5 dark:bg-[#141417]"
            >
              <button
                type="button"
                role="radio"
                aria-checked={!isDark}
                onClick={() => onSelectTheme(false)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition-all whitespace-nowrap shrink-0 sm:gap-1.5 sm:px-3 sm:py-1 sm:text-xs ${
                  !isDark
                    ? 'bg-white text-[#1D1D1F] shadow-xs dark:bg-[#2A2A2F] dark:text-[#F5F5F7]'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-[#F5F5F7]'
                }`}
              >
                <Sun className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                <span>Light</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={isDark}
                onClick={() => onSelectTheme(true)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition-all whitespace-nowrap shrink-0 sm:gap-1.5 sm:px-3 sm:py-1 sm:text-xs ${
                  isDark
                    ? 'bg-white text-[#1D1D1F] shadow-xs dark:bg-[#2A2A2F] dark:text-[#F5F5F7]'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-[#F5F5F7]'
                }`}
              >
                <Moon className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                <span>Dark</span>
              </button>
            </div>
          }
        />
      </GroupedCard>

      <GroupedCard title="Network & Access">
        <SettingRow
          title="Download Speed Limit"
          description="Throttle download bandwidth so web browsing stays responsive"
          icon={Gauge}
          iconColor="#007AFF"
          control={
            <AppleSelect
              ariaLabel="Download Speed Limit"
              value={networkSettings.rateLimit}
              onChange={(rateLimit) =>
                onUpdateNetworkSettings((prev) => ({
                  ...prev,
                  rateLimit,
                }))
              }
              options={[
                { value: '', label: 'Unlimited' },
                { value: '1M', label: '1 MB/s' },
                { value: '5M', label: '5 MB/s' },
                { value: '10M', label: '10 MB/s' },
                { value: '25M', label: '25 MB/s' },
              ]}
              className={selectWidthClass}
            />
          }
        />

        <SettingRow
          title="Parallel Connections"
          description="Concurrent fragment connections used to speed up DASH and HLS downloads"
          icon={Network}
          iconColor="#30B0C7"
          control={
            <AppleSelect
              ariaLabel="Parallel Connections"
              value={String(networkSettings.concurrentFragments)}
              onChange={(val) =>
                onUpdateNetworkSettings((prev) => ({
                  ...prev,
                  concurrentFragments: Number(val),
                }))
              }
              options={[
                { value: '1', label: '1 (Default)' },
                { value: '4', label: '4 Connections' },
                { value: '8', label: '8 Connections' },
                { value: '16', label: '16 Connections' },
              ]}
              className={`${selectWidthClass} tabular-nums`}
            />
          }
        />

        <SettingRow
          title="Browser Cookies"
          description="Reuse cookies from your browser to access member-only or age-restricted links"
          icon={Cookie}
          iconColor="#FF9500"
          control={
            <AppleSelect
              ariaLabel="Browser Cookies"
              value={networkSettings.cookiesBrowser}
              onChange={(val) =>
                onUpdateNetworkSettings((prev) => ({
                  ...prev,
                  cookiesBrowser: val as CookiesBrowser,
                }))
              }
              options={[
                { value: 'none', label: 'None' },
                { value: 'chrome', label: 'Google Chrome' },
                { value: 'safari', label: 'Safari' },
                { value: 'firefox', label: 'Firefox' },
                { value: 'edge', label: 'Microsoft Edge' },
                { value: 'brave', label: 'Brave' },
              ]}
              className={selectWidthClass}
            />
          }
        />

        <SettingRow
          title="Proxy Server"
          description="Optional HTTP or SOCKS5 proxy address for fetching and downloading"
          icon={Globe}
          iconColor="#5856D6"
          control={
            <input
              type="text"
              value={networkSettings.proxyUrl}
              onChange={(e) =>
                onUpdateNetworkSettings((prev) => ({
                  ...prev,
                  proxyUrl: e.target.value,
                }))
              }
              placeholder="http://proxy:8080"
              className={inputClass}
            />
          }
        />
      </GroupedCard>

      <GroupedCard title="Engine & Updates">
        <SettingRow
          title="Download Engine (yt-dlp)"
          description="Automatically installs and updates the yt-dlp engine used to fetch and download media"
          icon={Download}
          iconColor="#007AFF"
          control={
            <div className="flex items-center justify-end gap-2">
              {engineStatus?.ytdlpReady && engineStatus.ytdlpVersion && (
                <span className="hidden text-xs text-[#6E6E73] tabular-nums sm:inline dark:text-[#98989D]">
                  {engineStatus.ytdlpVersion}
                </span>
              )}
              {isInstalling ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#007AFF] sm:text-xs dark:text-[#0A84FF] whitespace-nowrap shrink-0">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Installing...</span>
                </span>
              ) : isUpdating ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#007AFF] sm:text-xs dark:text-[#0A84FF] whitespace-nowrap shrink-0">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Updating...</span>
                </span>
              ) : !engineLoading && !engineStatus?.ytdlpReady ? (
                <button
                  type="button"
                  onClick={onInstallEngine}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-[#007AFF] px-2.5 text-[11px] font-semibold text-white hover:bg-[#0066D6] sm:h-8 sm:px-3 sm:text-xs dark:bg-[#0A84FF] whitespace-nowrap shrink-0"
                >
                  <span>Retry Setup</span>
                </button>
              ) : engineStatus?.ytdlpReady && engineStatus.updateAvailable ? (
                <button
                  type="button"
                  onClick={onUpdateEngine}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-[#007AFF] px-2.5 text-[11px] font-semibold text-white hover:bg-[#0066D6] sm:h-8 sm:px-3 sm:text-xs dark:bg-[#0A84FF] whitespace-nowrap shrink-0"
                >
                  <ArrowUpCircle className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                  <span className="sm:hidden">Update</span>
                  <span className="hidden sm:inline">
                    Update to {engineStatus.latestYtdlpVersion}
                  </span>
                </button>
              ) : engineStatus?.ytdlpReady ? (
                <button
                  type="button"
                  disabled={isChecking}
                  onClick={onCheckForUpdates}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2 text-[11px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#E5E7EB] disabled:opacity-60 sm:h-8 sm:px-3 sm:text-xs dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#F5F5F7] dark:hover:bg-[#34343B] whitespace-nowrap shrink-0"
                >
                  {isChecking ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin sm:h-3.5 sm:w-3.5" />
                      <span>Checking...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                      <span className="sm:hidden">Check Updates</span>
                      <span className="hidden sm:inline">Check for Updates</span>
                    </>
                  )}
                </button>
              ) : (
                <span className="text-[11px] font-medium text-[#6E6E73] sm:text-xs dark:text-[#98989D]">
                  Checking...
                </span>
              )}
            </div>
          }
        />

        <SettingRow
          title="Automatic Update Checks"
          description="Periodically checks for new yt-dlp releases and prompts you before updating"
          icon={RefreshCw}
          iconColor="#5856D6"
          control={
            <AppleSwitch
              checked={engineStatus?.autoCheckUpdates ?? true}
              label="Automatic Update Checks"
              onChange={onToggleAutoCheckUpdates}
            />
          }
        />

        <SettingRow
          title="Media Merger (FFmpeg)"
          description="Automatically installed to merge high-resolution video and audio streams and embed cover art"
          icon={Cpu}
          iconColor="#8E8E93"
          control={
            <div className="flex items-center justify-end gap-2">
              {isInstalling && !engineStatus?.ffmpegReady ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#007AFF] sm:text-xs dark:text-[#0A84FF] whitespace-nowrap shrink-0">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Installing...</span>
                </span>
              ) : !engineLoading && !engineStatus?.ffmpegReady ? (
                <button
                  type="button"
                  onClick={onInstallEngine}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-[#007AFF] px-2.5 text-[11px] font-semibold text-white hover:bg-[#0066D6] sm:h-8 sm:px-3 sm:text-xs dark:bg-[#0A84FF] whitespace-nowrap shrink-0"
                >
                  <span>Install FFmpeg</span>
                </button>
              ) : (
                <span
                  className={`text-[11px] font-semibold tabular-nums sm:text-xs ${
                    engineStatus?.ffmpegReady
                      ? 'text-[#248A3D] dark:text-[#30D158]'
                      : 'text-[#6E6E73] dark:text-[#98989D]'
                  }`}
                >
                  {engineLoading
                    ? 'Checking...'
                    : `Ready · ${engineStatus?.ffmpegVersion ?? 'Installed'}`}
                </span>
              )}
            </div>
          }
        />

        <SettingRow
          title="Desktop App Mode"
          description="Save downloads directly into any local folder when running yt-dlp GUI as a desktop app"
          icon={Laptop}
          iconColor="#5856D6"
          control={
            <span className="text-[11px] font-medium text-[#6E6E73] sm:text-xs dark:text-[#98989D]">
              {isDesktop ? 'Active' : 'Supported'}
            </span>
          }
        />
      </GroupedCard>
    </div>
  );
}
