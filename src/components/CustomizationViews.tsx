import { type ReactNode, useState } from 'react';
import {
  ArrowUpCircle,
  Captions,
  Cookie,
  Cpu,
  Disc3,
  Download,
  FileText,
  Film,
  FolderOpen,
  Gauge,
  Globe,
  Image,
  KeyRound,
  Laptop,
  ListOrdered,
  Loader2,
  Moon,
  Music,
  Network,
  OctagonX,
  Radio,
  RefreshCw,
  RotateCcw,
  Shield,
  Split,
  Sun,
} from 'lucide-react';
import {
  ALL_SPONSORBLOCK_CATEGORIES,
  DEFAULT_SPOTDL_SETTINGS,
  type AudioQualityLevel,
  type CookiesBrowser,
  type DownloadSettings,
  type DuplicateMode,
  type EngineStatus,
  type FilenameStyle,
  type NetworkSettings,
  type OutputContainer,
  type PlaylistMode,
  type QualityPresetId,
  type SponsorBlockCategory,
  type SponsorBlockMode,
  type SpotdlAudioProvider,
  type SpotdlLyricsProvider,
  type SubfolderMode,
  type SubtitleFormat,
  type ThumbnailFormat,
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

  const thumbnailOnly = Boolean(settings.thumbnailOnly);
  const subtitlesOnly = Boolean(settings.subtitlesOnly);
  const thumbnailFormat: ThumbnailFormat = settings.thumbnailFormat ?? 'jpg';
  const videoEnabled = !thumbnailOnly && !subtitlesOnly && !isAudioOnly;
  const audioEnabled =
    !thumbnailOnly && !subtitlesOnly && (isAudioOnly || settings.includeAudio !== false);
  const canEmbedThumbnail =
    !thumbnailOnly && !subtitlesOnly && settings.container !== 'webm' && settings.container !== 'wav';
  const embedThumbnailChecked = !thumbnailOnly && !subtitlesOnly && Boolean(settings.embedThumbnail);
  const saveSeparateImageChecked =
    thumbnailOnly || (!subtitlesOnly && Boolean(settings.writeThumbnailFile));
  const includeThumbnail =
    thumbnailOnly ||
    (!subtitlesOnly && (Boolean(settings.embedThumbnail) || Boolean(settings.writeThumbnailFile)));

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
      if (!audioEnabled) {
        onUpdateSettings((prev) => {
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
        onUpdateSettings((prev) => ({
          ...prev,
          thumbnailOnly: false,
          subtitlesOnly: false,
          quality: 'audio_mp3',
          container: isAudioContainerType(prev.container) ? prev.container : 'mp3',
          includeAudio: true,
          selectedVideoFormatId: '',
          selectedAudioFormatId: '',
        }));
      }
    } else {
      onUpdateSettings((prev) => ({
        ...prev,
        thumbnailOnly: false,
        subtitlesOnly: false,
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
        onUpdateSettings((prev) => {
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
        onUpdateSettings((prev) => ({
          ...prev,
          thumbnailOnly: false,
          subtitlesOnly: false,
          includeAudio: false,
          selectedAudioFormatId: '',
        }));
      }
    } else {
      if (thumbnailOnly || subtitlesOnly) {
        onUpdateSettings((prev) => ({
          ...prev,
          thumbnailOnly: false,
          subtitlesOnly: false,
          quality: 'audio_mp3',
          container: isAudioContainerType(prev.container) ? prev.container : 'mp3',
          includeAudio: true,
          selectedVideoFormatId: '',
          selectedAudioFormatId: '',
        }));
      } else {
        onUpdateSettings((prev) => ({
          ...prev,
          thumbnailOnly: false,
          subtitlesOnly: false,
          includeAudio: true,
        }));
      }
    }
  };

  const handleToggleIncludeThumbnail = (nextInclude: boolean) => {
    if (nextInclude) {
      onUpdateSettings((prev) => {
        const supportsEmbed = prev.container !== 'webm' && prev.container !== 'wav';
        if (prev.thumbnailOnly || prev.subtitlesOnly) {
          return {
            ...prev,
            thumbnailOnly: true,
            subtitlesOnly: false,
            writeThumbnailFile: true,
            thumbnailFormat: prev.thumbnailFormat ?? 'jpg',
          };
        }
        return {
          ...prev,
          subtitlesOnly: false,
          embedThumbnail: supportsEmbed ? true : prev.embedThumbnail,
          writeThumbnailFile: supportsEmbed ? prev.writeThumbnailFile : true,
          thumbnailFormat: prev.thumbnailFormat ?? 'jpg',
        };
      });
    } else if (thumbnailOnly) {
      onUpdateSettings((prev) =>
        prev.subtitles.enabled
          ? {
              ...prev,
              thumbnailOnly: false,
              subtitlesOnly: true,
              embedThumbnail: false,
              writeThumbnailFile: false,
              subtitles: { ...prev.subtitles, enabled: true, embedInVideo: false },
            }
          : {
              ...prev,
              thumbnailOnly: false,
              subtitlesOnly: false,
              embedThumbnail: false,
              writeThumbnailFile: false,
              quality: prev.quality.startsWith('audio_') ? 'best' : prev.quality,
              container: isAudioContainerType(prev.container) ? 'mp4' : prev.container,
              includeAudio: true,
              selectedVideoFormatId: '',
              selectedAudioFormatId: '',
            },
      );
    } else {
      onUpdateSettings((prev) => ({
        ...prev,
        thumbnailOnly: false,
        embedThumbnail: false,
        writeThumbnailFile: false,
      }));
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <GroupedCard title="Video" icon={Film} iconColor="#FF2D55">
        <SettingRow
          title="Include Video"
          description="Download the video stream; turn off for audio-only presets"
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
        icon={Music}
        iconColor="#FF9500"
        footer={
          subtitlesOnly || thumbnailOnly
            ? 'Video and Audio are off. Turn on Include Video or Include Audio above to download media.'
            : videoEnabled
              ? audioEnabled
                ? 'Turn off Include Video above to save standalone MP3, M4A, or FLAC audio files.'
                : 'Audio is muted; video downloads will save without sound.'
              : 'Turn off Include Audio to save thumbnails or subtitles only.'
        }
      >
        <SettingRow
          title="Include Audio"
          description="Include sound in video downloads or save standalone audio files"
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

      <GroupedCard
        title="Thumbnail"
        icon={Image}
        iconColor="#0EA5E9"
        footer={
          thumbnailOnly
            ? 'Video and Audio are off — only the thumbnail or cover art image will be saved (works for videos, playlists, and Spotify links).'
            : includeThumbnail
              ? 'Embeds artwork inside the file and/or saves a separate image alongside your download.'
              : 'Turn off both Video and Audio above to save thumbnails without downloading media.'
        }
      >
        <SettingRow
          title="Include Thumbnail"
          description={
            thumbnailOnly
              ? 'Saving cover art image only while Video and Audio are turned off'
              : 'Embed artwork inside media files or save it as a separate image'
          }
          control={
            <AppleSwitch
              checked={includeThumbnail}
              label="Include Thumbnail"
              onChange={handleToggleIncludeThumbnail}
            />
          }
        />

        <SettingRow
          title="Embed Cover Art"
          description={
            thumbnailOnly
              ? 'Unavailable while Video and Audio are off (no media file to embed into)'
              : !canEmbedThumbnail
                ? `${settings.container.toUpperCase()} does not support embedded cover art`
                : 'Embeds artwork inside MP4, MKV, MP3, M4A, and FLAC files'
          }
          control={
            <AppleSwitch
              disabled={!includeThumbnail || !canEmbedThumbnail}
              checked={embedThumbnailChecked}
              label="Embed Cover Art"
              onChange={(embedThumbnail) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  embedThumbnail,
                }))
              }
            />
          }
        />

        <SettingRow
          title="Save Separate Image"
          description={
            thumbnailOnly
              ? 'Required when Video and Audio are turned off'
              : 'Saves the thumbnail image file alongside your downloaded media'
          }
          control={
            <AppleSwitch
              disabled={!includeThumbnail || thumbnailOnly}
              checked={saveSeparateImageChecked}
              label="Save Separate Image"
              onChange={(writeThumbnailFile) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  writeThumbnailFile,
                }))
              }
            />
          }
        />

        <SettingRow
          title="Thumbnail Format"
          description="Image file format used when saving a separate thumbnail image"
          control={
            <AppleSelect
              id="mf-preset-thumbnail-format"
              ariaLabel="Thumbnail Format"
              disabled={!saveSeparateImageChecked}
              value={thumbnailFormat}
              onChange={(val) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  thumbnailFormat: val as ThumbnailFormat,
                }))
              }
              options={[
                { value: 'jpg', label: 'JPG' },
                { value: 'png', label: 'PNG' },
                { value: 'webp', label: 'WebP' },
                { value: 'original', label: 'Original' },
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

  const subtitlesOnly = Boolean(settings.subtitlesOnly);
  const subsActive = subtitlesOnly || settings.subtitles.enabled;

  const handleToggleIncludeSubtitles = (nextInclude: boolean) => {
    if (nextInclude) {
      onUpdateSettings((prev) =>
        prev.thumbnailOnly
          ? {
              ...prev,
              thumbnailOnly: false,
              subtitlesOnly: true,
              subtitles: {
                ...prev.subtitles,
                enabled: true,
                embedInVideo: false,
              },
            }
          : {
              ...prev,
              subtitlesOnly: false,
              subtitles: { ...prev.subtitles, enabled: true },
            },
      );
    } else if (subtitlesOnly) {
      onUpdateSettings((prev) => ({
        ...prev,
        subtitlesOnly: false,
        thumbnailOnly: false,
        subtitles: { ...prev.subtitles, enabled: false },
        quality: prev.quality.startsWith('audio_') ? 'best' : prev.quality,
        container: isAudioContainerType(prev.container) ? 'mp4' : prev.container,
        includeAudio: true,
        selectedVideoFormatId: '',
        selectedAudioFormatId: '',
      }));
    } else {
      onUpdateSettings((prev) => ({
        ...prev,
        subtitlesOnly: false,
        subtitles: { ...prev.subtitles, enabled: false },
      }));
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <GroupedCard
        title="Subtitles & Captions"
        icon={Captions}
        iconColor="#30B0C7"
        footer={
          subtitlesOnly
            ? 'Video and Audio are off — only the subtitle or plain-text transcript file will be saved.'
            : 'Turn off Video and Audio above to save subtitles or transcripts only. Choose Plain Text Transcript (.txt) to strip timestamps.'
        }
      >
        <SettingRow
          title="Include Subtitles"
          description={
            subtitlesOnly
              ? 'Saving captions or transcript only while Video and Audio are turned off'
              : 'Fetch available closed captions with your download'
          }
          control={
            <AppleSwitch
              checked={subsActive}
              label="Include Subtitles"
              onChange={handleToggleIncludeSubtitles}
            />
          }
        />

        <SettingRow
          title="Subtitle Languages"
          description="Preferred subtitle language downloaded with the video"
          control={
            <AppleSelect
              ariaLabel="Subtitle language"
              disabled={!subsActive}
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
              disabled={!subsActive}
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
          description={
            subtitlesOnly
              ? 'Unavailable while Video and Audio are off (no video file to embed into)'
              : 'Turn off to export a separate subtitle file instead'
          }
          control={
            <AppleSwitch
              disabled={!subsActive || subtitlesOnly}
              checked={!subtitlesOnly && settings.subtitles.embedInVideo}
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

        <SettingRow
          title="Standalone Format"
          disabled={!subsActive || (!subtitlesOnly && settings.subtitles.embedInVideo)}
          description={
            !subsActive
              ? 'Enable Include Subtitles to choose a standalone format'
              : !subtitlesOnly && settings.subtitles.embedInVideo
                ? 'Turn off Embed Inside Video to save a separate subtitle or transcript file'
                : 'Format used when saving external subtitle or transcript files'
          }
          control={
            <AppleSelect
              ariaLabel="Standalone Format"
              disabled={!subsActive || (!subtitlesOnly && settings.subtitles.embedInVideo)}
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
                { value: 'txt', label: 'Plain Text Transcript (.txt)' },
              ]}
              className={selectWidthClass}
            />
          }
        />
      </GroupedCard>

      <GroupedCard title="Chapters" icon={Split} iconColor="#5856D6">
        <SettingRow
          title="Embed Chapter Markers"
          description="Include clickable timeline chapters in supported players"
          control={
            <AppleSwitch
              disabled={subtitlesOnly}
              checked={!subtitlesOnly && settings.embedChapters}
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
          control={
            <AppleSwitch
              disabled={subtitlesOnly}
              checked={!subtitlesOnly && settings.splitChapters}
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
      <GroupedCard title="SponsorBlock" icon={Shield} iconColor="#AF52DE">
        <SettingRow
          title="SponsorBlock Action"
          description="Cut sponsored segments out of the file or mark them as chapters"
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

        {ALL_SPONSORBLOCK_CATEGORIES.map((cat) => {
          const isOff = settings.sponsorBlock.mode === 'off';
          return (
            <SettingRow
              key={cat.id}
              title={cat.label}
              disabled={isOff}
              description={cat.description}
              control={
                <AppleSwitch
                  disabled={isOff}
                  checked={settings.sponsorBlock.categories.includes(cat.id)}
                  label={cat.label}
                  onChange={() => toggleCategory(cat.id)}
                />
              }
            />
          );
        })}
      </GroupedCard>
    </div>
  );
}

export function PlaylistsView({ settings, onUpdateSettings }: SettingsSectionProps) {
  return (
    <div className="space-y-4 sm:space-y-6">
      <GroupedCard title="Playlists & Live Streams" icon={ListOrdered} iconColor="#34C759">
        <SettingRow
          title="Playlist Link Behavior"
          description="Control what happens when a link belongs to a playlist"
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

        <SettingRow
          title="Playlist Items"
          disabled={settings.playlist.mode !== 'range'}
          description="Specify playlist item indices to download, such as 1-5 or 1,3,7-10"
          control={
            <input
              type="text"
              disabled={settings.playlist.mode !== 'range'}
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

        <SettingRow
          title="Reverse Playlist Order"
          disabled={settings.playlist.mode === 'single'}
          description="Download items starting from the end of the list"
          control={
            <AppleSwitch
              disabled={settings.playlist.mode === 'single'}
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

        <SettingRow
          title="Record Live Streams From Start"
          description="Downloads live broadcasts from the beginning when supported"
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
  saveLocationRow,
}: SettingsSectionProps & { saveLocationRow?: ReactNode }) {
  return (
    <div className="space-y-4 sm:space-y-6">
      <GroupedCard title="Files & Saving" icon={FolderOpen} iconColor="#007AFF">
        {saveLocationRow}

        <SettingRow
          title="Filename Pattern"
          description="How downloaded media files are named"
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
          title="Auto-Subfolders"
          description="Automatically organize saved files into subfolders inside your destination"
          control={
            <AppleSelect
              ariaLabel="Auto-Subfolders"
              value={settings.subfolderMode ?? 'none'}
              onChange={(val) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  subfolderMode: val as SubfolderMode,
                }))
              }
              options={[
                { value: 'none', label: 'None (Save directly)' },
                { value: 'playlist', label: 'By Playlist / Collection' },
                { value: 'creator', label: 'By Creator / Artist' },
                { value: 'source', label: 'By Website / Source' },
                { value: 'date', label: 'By Year / Month' },
              ]}
              className={selectWidthClass}
            />
          }
        />

        <SettingRow
          title="Duplicate Files"
          description="What to do when a file with the same name already exists in the folder"
          control={
            <AppleSelect
              ariaLabel="Duplicate Files"
              value={settings.duplicateMode ?? 'rename'}
              onChange={(val) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  duplicateMode: val as DuplicateMode,
                }))
              }
              options={[
                { value: 'rename', label: 'Rename (Add number)' },
                { value: 'overwrite', label: 'Overwrite Existing' },
                { value: 'skip', label: 'Skip Existing' },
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
      </GroupedCard>

      <GroupedCard title="Metadata & Extras" icon={FileText} iconColor="#FF9500">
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

export function SpotdlPresetSettingsView({
  settings,
  onUpdateSettings,
  disabled = false,
}: SettingsSectionProps & { disabled?: boolean }) {
  const sp = { ...DEFAULT_SPOTDL_SETTINGS, ...(settings.spotdl ?? {}) };

  return (
    <GroupedCard
      title="Spotify (spotDL)"
      icon={Disc3}
      iconColor="#1DB954"
      disabled={disabled}
      footer={
        disabled
          ? 'Turn on Enable Spotify Downloads in Settings to customize these options.'
          : 'spotDL automatically embeds cover art and track metadata into downloaded files.'
      }
    >
      <SettingRow
        title="Audio Source"
        description="Platform spotDL searches to match each Spotify track"
        control={
          <AppleSelect
            id="mf-preset-spotdl-audio"
            ariaLabel="spotDL Audio Source"
            disabled={disabled}
            value={sp.audioProvider}
            onChange={(val) =>
              onUpdateSettings((prev) => ({
                ...prev,
                spotdl: {
                  ...DEFAULT_SPOTDL_SETTINGS,
                  ...(prev.spotdl ?? {}),
                  audioProvider: val as SpotdlAudioProvider,
                },
              }))
            }
            options={[
              { value: 'youtube-music', label: 'YouTube Music' },
              { value: 'youtube', label: 'YouTube' },
              { value: 'soundcloud', label: 'SoundCloud' },
              { value: 'bandcamp', label: 'Bandcamp' },
            ]}
            className={selectWidthClass}
          />
        }
      />

      <SettingRow
        title="Download Lyrics"
        description="Fetch and embed lyrics or save synced lyrics with Spotify tracks"
        control={
          <AppleSwitch
            disabled={disabled}
            checked={sp.lyricsEnabled}
            label="Download Lyrics"
            onChange={(lyricsEnabled) =>
              onUpdateSettings((prev) => ({
                ...prev,
                spotdl: {
                  ...DEFAULT_SPOTDL_SETTINGS,
                  ...(prev.spotdl ?? {}),
                  lyricsEnabled,
                },
              }))
            }
          />
        }
      />

      <SettingRow
        title="Lyrics Source"
        description="Provider used when lyrics fetching is turned on for Spotify links"
        control={
          <AppleSelect
            id="mf-preset-spotdl-lyrics"
            ariaLabel="spotDL Lyrics Source"
            disabled={disabled || !sp.lyricsEnabled}
            value={sp.lyricsProvider}
            onChange={(val) =>
              onUpdateSettings((prev) => ({
                ...prev,
                spotdl: {
                  ...DEFAULT_SPOTDL_SETTINGS,
                  ...(prev.spotdl ?? {}),
                  lyricsProvider: val as SpotdlLyricsProvider,
                },
              }))
            }
            options={[
              { value: 'genius', label: 'Genius' },
              { value: 'musixmatch', label: 'Musixmatch' },
              { value: 'azlyrics', label: 'AZLyrics' },
              { value: 'synced', label: 'Synced (.lrc)' },
            ]}
            className={selectWidthClass}
          />
        }
      />
    </GroupedCard>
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
  onChangeAutoRetryAttempts,
  onToggleSpotdl,
  onInstallSpotdl,
  onUpdateSpotdl,
  onCheckSpotdlUpdates,
  onSaveSpotifyCredentials,
  spotdlBusy = false,
  spotdlUpdating = false,
  spotdlCheckingUpdates = false,
  isDark,
  onSelectTheme,
  onTestQuitPrompt,
  onStopAllOperations,
  stoppingAll = false,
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
  onChangeAutoRetryAttempts?: (count: number) => void;
  onToggleSpotdl?: (enabled: boolean) => void;
  onInstallSpotdl?: () => void;
  onUpdateSpotdl?: () => void;
  onCheckSpotdlUpdates?: () => void;
  onSaveSpotifyCredentials?: (payload: {
    clientId?: string;
    clientSecret?: string;
    clear?: boolean;
  }) => Promise<void> | void;
  spotdlBusy?: boolean;
  spotdlUpdating?: boolean;
  spotdlCheckingUpdates?: boolean;
  isDark: boolean;
  onSelectTheme: (dark: boolean) => void;
  onTestQuitPrompt?: () => void;
  onStopAllOperations?: () => void;
  stoppingAll?: boolean;
}) {
  const [spotifyClientIdInput, setSpotifyClientIdInput] = useState('');
  const [spotifyClientSecretInput, setSpotifyClientSecretInput] = useState('');
  const [savingSpotifyCreds, setSavingSpotifyCreds] = useState(false);

  const isDesktop = Boolean(
    window.mediaforgeDesktop?.isDesktop || engineStatus?.isDesktop,
  );
  const isInstalling = Boolean(installingEngine || engineStatus?.installing);
  const isUpdating = Boolean(updatingEngine || engineStatus?.updating);
  const isChecking = Boolean(checkingUpdates || engineStatus?.checkingUpdate);
  const spotdlEnabled = Boolean(engineStatus?.spotdlEnabled);
  const spotdlInstalling = Boolean(spotdlBusy || engineStatus?.spotdlInstalling);
  const isSpotdlUpdating = Boolean(spotdlUpdating || engineStatus?.spotdlUpdating);
  const isSpotdlChecking = Boolean(
    spotdlCheckingUpdates || engineStatus?.spotdlCheckingUpdate,
  );

  const handleSaveCreds = async () => {
    if (!onSaveSpotifyCredentials) return;
    if (!spotifyClientIdInput.trim() && !spotifyClientSecretInput.trim()) return;
    setSavingSpotifyCreds(true);
    try {
      await onSaveSpotifyCredentials({
        clientId: spotifyClientIdInput.trim() || undefined,
        clientSecret: spotifyClientSecretInput.trim() || undefined,
      });
      setSpotifyClientIdInput('');
      setSpotifyClientSecretInput('');
    } finally {
      setSavingSpotifyCreds(false);
    }
  };

  const handleClearCreds = async () => {
    if (!onSaveSpotifyCredentials) return;
    setSavingSpotifyCreds(true);
    try {
      await onSaveSpotifyCredentials({ clear: true });
      setSpotifyClientIdInput('');
      setSpotifyClientSecretInput('');
    } finally {
      setSavingSpotifyCreds(false);
    }
  };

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

      {onChangeAutoRetryAttempts && (
        <GroupedCard title="Downloads & Queue">
          <SettingRow
            title="Auto-Retry on Failure"
            description="Automatically retries temporary failures like rate limits or network hiccups before marking Failed"
            icon={RotateCcw}
            iconColor="#34C759"
            control={
              <AppleSelect
                ariaLabel="Auto-Retry on Failure"
                value={String(engineStatus?.autoRetryAttempts ?? 2)}
                onChange={(val) => onChangeAutoRetryAttempts(Number(val))}
                options={[
                  { value: '0', label: 'Off' },
                  { value: '1', label: '1 Retry' },
                  { value: '2', label: '2 Retries' },
                  { value: '3', label: '3 Retries' },
                ]}
                className={selectWidthClass}
              />
            }
          />
        </GroupedCard>
      )}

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
          description="Periodically checks for new yt-dlp and spotDL releases and prompts you before updating"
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
            <div className="flex items-center justify-end gap-2">
              {!isDesktop && onTestQuitPrompt && (
                <button
                  type="button"
                  onClick={onTestQuitPrompt}
                  className="inline-flex h-7 items-center rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2.5 text-[11px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#E5E7EB] sm:h-8 sm:px-3 sm:text-xs dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#F5F5F7] dark:hover:bg-[#34343B] whitespace-nowrap"
                >
                  Test Quit Prompt
                </button>
              )}
              <span className="text-[11px] font-medium text-[#6E6E73] sm:text-xs dark:text-[#98989D]">
                {isDesktop ? 'Active' : 'Supported'}
              </span>
            </div>
          }
        />

        {onStopAllOperations && (
          <SettingRow
            title="Stop All Operations"
            description="Force-kill any stuck downloads, queued jobs, or unresponsive link fetches immediately"
            icon={OctagonX}
            iconColor="#FF3B30"
            control={
              <button
                type="button"
                disabled={stoppingAll}
                onClick={onStopAllOperations}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-[#FF3B30]/30 bg-[#FF3B30]/[0.1] px-2.5 text-[11px] font-semibold text-[#D70015] transition-colors hover:bg-[#FF3B30]/[0.18] disabled:opacity-50 sm:h-8 sm:px-3 sm:text-xs dark:border-[#FF453A]/35 dark:bg-[#FF453A]/15 dark:text-[#FF6961] dark:hover:bg-[#FF453A]/25 whitespace-nowrap"
              >
                {stoppingAll ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Stopping...</span>
                  </>
                ) : (
                  <span>Stop All</span>
                )}
              </button>
            }
          />
        )}
      </GroupedCard>

      {onToggleSpotdl && (
        <GroupedCard title="Spotify (spotDL)">
          <SettingRow
            title="Enable Spotify Downloads"
            description="Route Spotify track, album, and playlist links through spotDL (uses system PATH or auto-downloads)"
            icon={Disc3}
            iconColor="#1DB954"
            control={
              <AppleSwitch
                checked={spotdlEnabled}
                label="Enable Spotify Downloads"
                onChange={(next) => onToggleSpotdl(next)}
              />
            }
          />

          <SettingRow
            title="spotDL Engine"
            disabled={!spotdlEnabled}
            description={
              !spotdlEnabled
                ? 'Enable Spotify Downloads above to manage and update spotDL'
                : engineStatus?.spotdlInstallError
                  ? engineStatus.spotdlInstallError
                  : engineStatus?.spotdlReady
                    ? `Ready via ${
                        engineStatus.spotdlSource === 'path'
                          ? 'system PATH'
                          : engineStatus.spotdlSource === 'bundled'
                            ? 'bundled binary'
                            : 'managed download'
                      }`
                    : 'Searches system PATH first, then downloads the standalone binary automatically'
            }
            icon={Download}
            iconColor="#30D158"
            control={
              <div className="flex items-center justify-end gap-2">
                {spotdlEnabled &&
                  engineStatus?.spotdlReady &&
                  engineStatus.spotdlVersion && (
                    <span className="hidden text-xs text-[#6E6E73] tabular-nums sm:inline dark:text-[#98989D]">
                      v{engineStatus.spotdlVersion}
                    </span>
                  )}
                {!spotdlEnabled ? (
                  <button
                    type="button"
                    disabled
                    className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2 text-[11px] font-medium text-[#1D1D1F] disabled:cursor-not-allowed disabled:opacity-60 sm:h-8 sm:px-3 sm:text-xs dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#F5F5F7] whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                    <span className="sm:hidden">Check Updates</span>
                    <span className="hidden sm:inline">Check for Updates</span>
                  </button>
                ) : spotdlInstalling ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#007AFF] sm:text-xs dark:text-[#0A84FF] whitespace-nowrap shrink-0">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Setting up...</span>
                  </span>
                ) : isSpotdlUpdating ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#007AFF] sm:text-xs dark:text-[#0A84FF] whitespace-nowrap shrink-0">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Updating...</span>
                  </span>
                ) : engineStatus?.spotdlReady &&
                  engineStatus.spotdlUpdateAvailable &&
                  onUpdateSpotdl ? (
                  <button
                    type="button"
                    onClick={onUpdateSpotdl}
                    className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-[#007AFF] px-2.5 text-[11px] font-semibold text-white hover:bg-[#0066D6] sm:h-8 sm:px-3 sm:text-xs dark:bg-[#0A84FF] whitespace-nowrap shrink-0"
                  >
                    <ArrowUpCircle className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                    <span className="sm:hidden">Update</span>
                    <span className="hidden sm:inline">
                      Update to v{engineStatus.latestSpotdlVersion}
                    </span>
                  </button>
                ) : engineStatus?.spotdlReady && onCheckSpotdlUpdates ? (
                  <button
                    type="button"
                    disabled={isSpotdlChecking}
                    onClick={onCheckSpotdlUpdates}
                    className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2 text-[11px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#E5E7EB] disabled:opacity-60 sm:h-8 sm:px-3 sm:text-xs dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#F5F5F7] dark:hover:bg-[#34343B] whitespace-nowrap shrink-0"
                  >
                    {isSpotdlChecking ? (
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
                ) : engineStatus?.spotdlReady ? (
                  <span className="text-[11px] font-semibold tabular-nums text-[#248A3D] sm:text-xs dark:text-[#30D158]">
                    Ready{engineStatus.spotdlVersion ? ` · v${engineStatus.spotdlVersion}` : ''}
                  </span>
                ) : (
                  onInstallSpotdl && (
                    <button
                      type="button"
                      onClick={onInstallSpotdl}
                      className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-[#007AFF] px-2.5 text-[11px] font-semibold text-white hover:bg-[#0066D6] sm:h-8 sm:px-3 sm:text-xs dark:bg-[#0A84FF] whitespace-nowrap shrink-0"
                    >
                      <span>Retry Setup</span>
                    </button>
                  )
                )}
              </div>
            }
          />

          {onSaveSpotifyCredentials && (
            <>
              <SettingRow
                title="Spotify Client ID"
                disabled={!spotdlEnabled}
                description={
                  engineStatus?.spotifyCredentialsConfigured
                    ? `Saved (${engineStatus.spotifyClientIdPreview}). Optional — prevents shared API rate limits.`
                    : 'Optional developer key to avoid rate limits on large playlists'
                }
                icon={KeyRound}
                iconColor="#34C759"
                control={
                  <input
                    type="text"
                    disabled={!spotdlEnabled}
                    value={spotifyClientIdInput}
                    onChange={(e) => setSpotifyClientIdInput(e.target.value)}
                    placeholder={
                      engineStatus?.spotifyCredentialsConfigured
                        ? engineStatus.spotifyClientIdPreview
                        : 'Paste Client ID'
                    }
                    autoComplete="off"
                    className={inputClass}
                  />
                }
              />

              <SettingRow
                title="Spotify Client Secret"
                disabled={!spotdlEnabled}
                description="Stored locally on this device and passed directly to spotDL"
                control={
                  <div className="flex items-center justify-end gap-1.5">
                    <input
                      type="password"
                      disabled={!spotdlEnabled}
                      value={spotifyClientSecretInput}
                      onChange={(e) => setSpotifyClientSecretInput(e.target.value)}
                      placeholder={
                        engineStatus?.spotifyCredentialsConfigured
                          ? '••••••••••••'
                          : 'Paste Client Secret'
                      }
                      autoComplete="off"
                      className="h-7 w-28 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2 text-[11px] text-[#1D1D1F] placeholder:text-[#8E8E93] focus:border-[#007AFF] focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:h-8 sm:w-40 sm:px-2.5 sm:text-xs dark:border-white/[0.1] dark:bg-[#141417] dark:text-[#F5F5F7] dark:focus:border-[#0A84FF] dark:focus:bg-[#18181C]"
                    />
                    <button
                      type="button"
                      disabled={
                        !spotdlEnabled ||
                        savingSpotifyCreds ||
                        (!spotifyClientIdInput.trim() && !spotifyClientSecretInput.trim())
                      }
                      onClick={() => void handleSaveCreds()}
                      className="inline-flex h-7 items-center rounded-lg bg-[#007AFF] px-2.5 text-[11px] font-semibold text-white hover:bg-[#0066D6] disabled:cursor-not-allowed disabled:opacity-45 sm:h-8 sm:px-3 sm:text-xs dark:bg-[#0A84FF] whitespace-nowrap shrink-0"
                    >
                      Save
                    </button>
                    {engineStatus?.spotifyCredentialsConfigured && (
                      <button
                        type="button"
                        disabled={!spotdlEnabled || savingSpotifyCreds}
                        onClick={() => void handleClearCreds()}
                        className="inline-flex h-7 items-center rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2 text-[11px] font-medium text-[#6E6E73] hover:bg-[#E5E7EB] hover:text-[#1D1D1F] disabled:cursor-not-allowed disabled:opacity-45 sm:h-8 sm:px-2.5 sm:text-xs dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#98989D] dark:hover:bg-[#34343B] dark:hover:text-[#F5F5F7] whitespace-nowrap shrink-0"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                }
              />
            </>
          )}
        </GroupedCard>
      )}
    </div>
  );
}
