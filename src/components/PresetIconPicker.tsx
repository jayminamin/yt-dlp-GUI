import {
  Archive,
  AudioLines,
  Bookmark,
  Check,
  Clapperboard,
  Disc3,
  Film,
  Globe,
  Headphones,
  ListVideo,
  type LucideIcon,
  MonitorPlay,
  Music,
  Palette,
  Podcast,
  Radio,
  Scissors,
  Smartphone,
  Star,
  Subtitles,
  Tv,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PresetIconId } from '../../shared/types';
import { AppleSelect, HoverHelpText, SquircleIcon } from './AppleControls';

export interface PresetIconOption {
  id: PresetIconId;
  label: string;
  Icon: LucideIcon;
  defaultColor: string;
}

export const PRESET_ICON_OPTIONS: PresetIconOption[] = [
  { id: 'clapperboard', label: 'Cinema / 4K', Icon: Clapperboard, defaultColor: '#007AFF' },
  { id: 'monitor-play', label: 'HD Video', Icon: MonitorPlay, defaultColor: '#5856D6' },
  { id: 'subtitles', label: 'Subtitled', Icon: Subtitles, defaultColor: '#0EA5E9' },
  { id: 'headphones', label: 'Music', Icon: Headphones, defaultColor: '#EC4899' },
  { id: 'audio-lines', label: 'Lossless', Icon: AudioLines, defaultColor: '#9333EA' },
  { id: 'podcast', label: 'Podcast', Icon: Podcast, defaultColor: '#EA580C' },
  { id: 'scissors', label: 'Trim / Clip', Icon: Scissors, defaultColor: '#F59E0B' },
  { id: 'list-video', label: 'Playlist', Icon: ListVideo, defaultColor: '#10B981' },
  { id: 'smartphone', label: 'Mobile', Icon: Smartphone, defaultColor: '#007AFF' },
  { id: 'radio', label: 'Livestream', Icon: Radio, defaultColor: '#EF4444' },
  { id: 'archive', label: 'Archive', Icon: Archive, defaultColor: '#52525B' },
  { id: 'zap', label: 'Fast', Icon: Zap, defaultColor: '#D97706' },
  { id: 'star', label: 'Favorite', Icon: Star, defaultColor: '#E11D48' },
  { id: 'globe', label: 'Web', Icon: Globe, defaultColor: '#0D9488' },
];

export const PRESET_COLOR_OPTIONS: Array<{ name: string; hex: string }> = [
  { name: 'Ocean Blue', hex: '#007AFF' },
  { name: 'Indigo', hex: '#5856D6' },
  { name: 'Violet', hex: '#9333EA' },
  { name: 'Rose', hex: '#EC4899' },
  { name: 'Crimson', hex: '#EF4444' },
  { name: 'Amber', hex: '#F59E0B' },
  { name: 'Emerald', hex: '#10B981' },
  { name: 'Teal', hex: '#0EA5E9' },
  { name: 'Graphite', hex: '#52525B' },
];

const LEGACY_MAP: Record<string, { Icon: LucideIcon; color: string }> = {
  film: { Icon: Film, color: '#007AFF' },
  tv: { Icon: Tv, color: '#5856D6' },
  music: { Icon: Music, color: '#EC4899' },
  disc: { Icon: Disc3, color: '#9333EA' },
  captions: { Icon: Subtitles, color: '#0EA5E9' },
  bookmark: { Icon: Bookmark, color: '#007AFF' },
};

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `rgba(0, 122, 255, ${alpha})`;
  }
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { h: 211, s: 100, l: 50 };
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
    }
    h /= 6;
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

function hslToHex(h: number, s: number, l: number): string {
  const sNorm = s / 100;
  const lNorm = l / 100;
  const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = lNorm - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;

  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function getPresetIconMeta(
  icon: PresetIconId,
  customColor?: string,
): { Icon: LucideIcon; color: string; label: string } {
  const found = PRESET_ICON_OPTIONS.find((item) => item.id === icon);
  if (found) {
    return {
      Icon: found.Icon,
      color: customColor || found.defaultColor,
      label: found.label,
    };
  }
  const legacy = LEGACY_MAP[icon];
  if (legacy) {
    return {
      Icon: legacy.Icon,
      color: customColor || legacy.color,
      label: 'Preset',
    };
  }
  return {
    Icon: Clapperboard,
    color: customColor || '#007AFF',
    label: 'Cinema / 4K',
  };
}

export function PresetIconSelector({
  selectedIcon,
  selectedColor,
  onSelectIcon,
}: {
  selectedIcon: PresetIconId;
  selectedColor: string;
  onSelectIcon: (icon: PresetIconId) => void;
}) {
  return (
    <AppleSelect
      id="mf-preset-icon-select"
      ariaLabel="Icon Symbol"
      value={selectedIcon}
      onChange={(val) => onSelectIcon(val as PresetIconId)}
      options={PRESET_ICON_OPTIONS.map((opt) => ({
        value: opt.id,
        label: opt.label,
        icon: opt.Icon,
        iconColor: selectedColor,
      }))}
      className="w-32 sm:w-56"
    />
  );
}

export function PresetColorSelector({
  selectedColor,
  onSelectColor,
}: {
  selectedColor: string;
  onSelectColor: (color: string) => void;
}) {
  const matchedSwatch = PRESET_COLOR_OPTIONS.find(
    (c) => c.hex.toLowerCase() === selectedColor.toLowerCase(),
  );
  const isCustomColor = !matchedSwatch;
  const [customStudioOpen, setCustomStudioOpen] = useState(isCustomColor);
  const [hexDraft, setHexDraft] = useState(selectedColor.toUpperCase());

  useEffect(() => {
    setHexDraft(selectedColor.toUpperCase());
  }, [selectedColor]);

  const hsl = hexToHsl(selectedColor);

  return (
    <div className="flex w-full flex-col items-stretch gap-2.5 sm:w-auto sm:items-end">
      <div
        className="flex flex-wrap items-center justify-start gap-2 sm:justify-end"
        role="radiogroup"
        aria-label="Choose preset color"
      >
        {PRESET_COLOR_OPTIONS.map((c, idx) => {
          const active = selectedColor.toLowerCase() === c.hex.toLowerCase();
          return (
            <HoverHelpText
              key={c.hex}
              align={idx >= 5 ? 'right' : 'left'}
              description={c.name}
            >
              <button
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={c.name}
                onClick={() => onSelectColor(c.hex)}
                className={`relative inline-flex h-6 w-6 items-center justify-center rounded-full shadow-[inset_0_1px_0_rgba(255,255,255,0.28)] transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] ${
                  active
                    ? 'scale-110 ring-2 ring-[#1D1D1F] ring-offset-2 ring-offset-white dark:ring-[#F5F5F7] dark:ring-offset-[#1F1F23]'
                    : 'hover:scale-105'
                }`}
                style={{
                  backgroundColor: c.hex,
                  backgroundImage:
                    'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(0,0,0,0.08) 100%)',
                }}
              >
                {active && (
                  <Check className="h-3 w-3 text-white drop-shadow-xs" strokeWidth={2.8} />
                )}
              </button>
            </HoverHelpText>
          );
        })}

        <HoverHelpText
          align="right"
          description="Open custom hue, tone, and hex color sliders"
        >
          <button
            type="button"
            aria-expanded={customStudioOpen}
            aria-label="Custom color studio"
            onClick={() => setCustomStudioOpen((prev) => !prev)}
            className={`relative inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border transition-transform duration-150 ${
              customStudioOpen || isCustomColor
                ? 'scale-110 border-transparent ring-2 ring-[#1D1D1F] ring-offset-2 ring-offset-white dark:ring-[#F5F5F7] dark:ring-offset-[#1F1F23]'
                : 'border-black/[0.12] bg-[#F2F3F6] text-[#6E6E73] hover:scale-105 hover:text-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#2A2A2F] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F7]'
            }`}
            style={
              customStudioOpen || isCustomColor
                ? {
                    backgroundColor: selectedColor,
                    color: '#FFFFFF',
                  }
                : undefined
            }
          >
            <Palette className="h-3 w-3" />
          </button>
        </HoverHelpText>
      </div>

      {customStudioOpen && (
        <div className="w-full max-w-[290px] space-y-2.5 rounded-xl border border-black/[0.09] bg-[#F2F3F6] p-3 dark:border-white/[0.09] dark:bg-[#17171A]">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]">
              <span>Hue</span>
              <span className="tabular-nums">{hsl.h}°</span>
            </div>
            <input
              type="range"
              min={0}
              max={359}
              value={hsl.h}
              aria-label="Custom color hue"
              onChange={(e) => {
                const nextHue = Number(e.target.value);
                onSelectColor(
                  hslToHex(nextHue, Math.max(hsl.s, 72), Math.min(Math.max(hsl.l, 38), 58)),
                );
              }}
              style={{
                background:
                  'linear-gradient(90deg, #EF4444 0%, #F59E0B 17%, #10B981 33%, #0EA5E9 50%, #007AFF 67%, #9333EA 83%, #EC4899 100%)',
              }}
              className="h-2 w-full cursor-pointer appearance-none rounded-full accent-white"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]">
              <span>Tone</span>
              <span className="tabular-nums">{hsl.l}%</span>
            </div>
            <input
              type="range"
              min={25}
              max={68}
              value={Math.min(68, Math.max(25, hsl.l))}
              aria-label="Custom color tone"
              onChange={(e) => {
                const nextLight = Number(e.target.value);
                onSelectColor(hslToHex(hsl.h, Math.max(hsl.s, 65), nextLight));
              }}
              style={{
                background: `linear-gradient(90deg, ${hslToHex(hsl.h, Math.max(hsl.s, 70), 25)} 0%, ${hslToHex(hsl.h, Math.max(hsl.s, 75), 48)} 50%, ${hslToHex(hsl.h, Math.max(hsl.s, 70), 68)} 100%)`,
              }}
              className="h-2 w-full cursor-pointer appearance-none rounded-full accent-white"
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]">
              Hex Code
            </span>
            <input
              type="text"
              value={hexDraft}
              maxLength={7}
              aria-label="Custom hex color code"
              onChange={(e) => {
                const raw = e.target.value.toUpperCase();
                setHexDraft(raw);
                const normalized = raw.startsWith('#') ? raw : `#${raw}`;
                if (/^#[0-9A-F]{6}$/.test(normalized)) {
                  onSelectColor(normalized);
                }
              }}
              placeholder="#007AFF"
              className="h-7 w-24 rounded-lg border border-black/[0.11] bg-white px-2 text-[11px] font-medium tabular-nums text-[#1D1D1F] focus:border-[#007AFF] focus:outline-none dark:border-white/[0.1] dark:bg-[#141417] dark:text-[#F5F5F7] dark:focus:border-[#0A84FF]"
            />
          </div>
        </div>
      )}
    </div>
  );
}

interface PresetIconPickerProps {
  selectedIcon: PresetIconId;
  selectedColor?: string;
  onSelectIcon: (icon: PresetIconId) => void;
  onSelectColor: (color: string) => void;
}

export function PresetIconPicker({
  selectedIcon,
  selectedColor,
  onSelectIcon,
  onSelectColor,
}: PresetIconPickerProps) {
  const meta = getPresetIconMeta(selectedIcon, selectedColor);
  const resolvedColor = meta.color;
  const matchedSwatch = PRESET_COLOR_OPTIONS.find(
    (c) => c.hex.toLowerCase() === resolvedColor.toLowerCase(),
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] pb-3 dark:border-white/[0.07]">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="rounded-[15px] p-1 transition-colors"
            style={{ backgroundColor: hexToRgba(resolvedColor, 0.12) }}
          >
            <SquircleIcon icon={meta.Icon} color={resolvedColor} size="lg" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              {meta.label}
            </p>
            <p className="truncate text-[11px] text-[#6E6E73] dark:text-[#98989D]">
              {matchedSwatch ? matchedSwatch.name : `Custom (${resolvedColor.toUpperCase()})`}
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <span className="block text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]">
          Symbol
        </span>
        <PresetIconSelector
          selectedIcon={selectedIcon}
          selectedColor={resolvedColor}
          onSelectIcon={onSelectIcon}
        />
      </div>

      <div className="space-y-2">
        <span className="block text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]">
          Color
        </span>
        <PresetColorSelector
          selectedColor={resolvedColor}
          onSelectColor={onSelectColor}
        />
      </div>
    </div>
  );
}
