import {
  Copy,
  FolderOpen,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type {
  DownloadSettings,
  PresetIconId,
  PresetProfile,
} from '../../shared/types';
import {
  AppleSelect,
  type AppleSelectGroup,
  GroupedCard,
  HoverHelpText,
  SettingRow,
  SquircleIcon,
} from './AppleControls';
import {
  FileNamingMetadataView,
  PlaylistsView,
  QualityCodecsView,
  SponsorBlockView,
  SpotdlPresetSettingsView,
  SubtitlesChaptersView,
} from './CustomizationViews';
import {
  getPresetIconMeta,
  PresetColorSelector,
  PresetIconSelector,
} from './PresetIconPicker';

interface PresetsViewProps {
  settings: DownloadSettings;
  onUpdateSettings: (updater: (prev: DownloadSettings) => DownloadSettings) => void;
  activePresetId: string;
  activePresetName: string;
  isPresetModified: boolean;
  presets?: PresetProfile[];
  editingPreset: PresetProfile | null;
  editingPresetId?: string | null;
  isEditingBuiltInModified: boolean;
  sidebarCollapsed?: boolean;
  onSelectPresetToEdit?: (presetId: string | null) => void;
  onCreatePreset?: () => void;
  onDuplicatePreset?: (presetId: string) => void;
  onResetCustomSettings: () => void;
  onRestoreDefaultPreset: (presetId: string) => void;
  onUpdateEditingPresetMeta: (patch: {
    name?: string;
    icon?: PresetIconId;
    iconColor?: string;
  }) => void;
  onDeleteEditingPreset: (presetId: string) => void;
  defaultDownloadDir?: string;
  onPickSaveFolder: () => void;
  spotdlEnabled?: boolean;
}

export function PresetsView({
  settings,
  onUpdateSettings,
  activePresetId,
  activePresetName,
  isPresetModified,
  presets = [],
  editingPreset,
  editingPresetId = null,
  isEditingBuiltInModified,
  sidebarCollapsed = false,
  onSelectPresetToEdit,
  onCreatePreset,
  onDuplicatePreset,
  onResetCustomSettings,
  onRestoreDefaultPreset,
  onUpdateEditingPresetMeta,
  onDeleteEditingPreset,
  defaultDownloadDir,
  onPickSaveFolder,
  spotdlEnabled = false,
}: PresetsViewProps) {
  const editingMeta = editingPreset
    ? getPresetIconMeta(editingPreset.icon, editingPreset.iconColor)
    : null;

  const isSelectedTargetActive = editingPreset
    ? activePresetId === editingPreset.id
    : activePresetId === 'custom';

  const liveConfigSubtitle =
    activePresetId === 'custom'
      ? 'Unsaved settings currently loaded on the Downloads page'
      : isPresetModified
        ? `Customized from ${activePresetName} on the Downloads page`
        : `Currently synced with ${activePresetName}`;

  const builtInPresets = presets.filter((p) => p.isBuiltIn);
  const customPresets = presets.filter((p) => !p.isBuiltIn);
  const compactPresetGroups: AppleSelectGroup[] = [];
  if (builtInPresets.length > 0) {
    compactPresetGroups.push({
      label: 'Default Presets',
      options: builtInPresets.map((p) => ({ value: p.id, label: p.name })),
    });
  }
  if (customPresets.length > 0) {
    compactPresetGroups.push({
      label: 'Saved Presets',
      options: customPresets.map((p) => ({ value: p.id, label: p.name })),
    });
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Compact Preset Switcher (visible when the sidebar Presets tree is collapsed) */}
      {sidebarCollapsed && onSelectPresetToEdit && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-black/[0.09] bg-white px-3 py-2 shadow-[0_1px_3px_rgba(0,0,0,0.04)] sm:gap-2.5 sm:rounded-2xl sm:px-4 sm:py-2.5 dark:border-white/[0.09] dark:bg-[#1F1F23] dark:shadow-[0_1px_3px_rgba(0,0,0,0.28)]">
          <span className="shrink-0 text-[11px] font-semibold text-[#6E6E73] sm:text-xs dark:text-[#98989D]">
            Editing
          </span>
          <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5 sm:gap-2">
            <AppleSelect
              id="mf-compact-preset-switcher"
              ariaLabel="Select preset to edit"
              value={editingPresetId ?? 'custom'}
              onChange={(val) =>
                onSelectPresetToEdit(val === 'custom' ? null : val)
              }
              options={[{ value: 'custom', label: 'Live Configuration' }]}
              groups={compactPresetGroups}
              description="Choose which preset or configuration to edit"
              align="right"
              className="min-w-0 max-w-[180px] flex-1 sm:w-56 sm:max-w-none sm:flex-initial"
            />
            {onCreatePreset && (
              <HoverHelpText
                side="bottom"
                align="right"
                description="Create a new preset"
              >
                <button
                  type="button"
                  onClick={onCreatePreset}
                  aria-label="New preset"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-black/[0.11] bg-[#007AFF] text-white transition-colors hover:bg-[#0066D6] sm:h-8 sm:w-8 dark:border-transparent dark:bg-[#0A84FF] dark:hover:bg-[#1E90FF]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </HoverHelpText>
            )}
            {editingPreset && onDuplicatePreset && (
              <HoverHelpText
                side="bottom"
                align="right"
                description={`Duplicate ${editingPreset.name}`}
              >
                <button
                  type="button"
                  onClick={() => onDuplicatePreset(editingPreset.id)}
                  aria-label={`Duplicate ${editingPreset.name}`}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-black/[0.11] bg-[#F2F3F6] text-[#6E6E73] transition-colors hover:bg-[#E5E7EB] hover:text-[#1D1D1F] sm:h-8 sm:w-8 dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#98989D] dark:hover:bg-[#34343B] dark:hover:text-[#F5F5F7]"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </HoverHelpText>
            )}
          </div>
        </div>
      )}

      {/* Fixed Profile Header (selection & duplicate/delete happen in the sidebar Presets dropdown) */}
      <div className="rounded-xl border border-black/[0.09] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.04)] sm:rounded-2xl dark:border-white/[0.09] dark:bg-[#1F1F23] dark:shadow-[0_1px_3px_rgba(0,0,0,0.28)]">
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3.5">
          {editingPreset && editingMeta ? (
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5">
              <SquircleIcon
                icon={editingMeta.Icon}
                color={editingMeta.color}
                size="md"
              />
              <HoverHelpText
                side="bottom"
                description="Rename this preset profile"
                className="min-w-0 flex-1"
              >
                <input
                  type="text"
                  value={editingPreset.name}
                  onChange={(e) =>
                    onUpdateEditingPresetMeta({ name: e.target.value })
                  }
                  aria-label="Preset name"
                  className="h-8 w-full min-w-0 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2.5 text-xs font-semibold text-[#1D1D1F] focus:border-[#007AFF] focus:bg-white focus:outline-none sm:h-9 sm:rounded-xl sm:px-3 sm:text-sm dark:border-white/[0.1] dark:bg-[#141417] dark:text-[#F5F5F7] dark:focus:border-[#0A84FF] dark:focus:bg-[#18181C]"
                />
              </HoverHelpText>
              {isSelectedTargetActive && (
                <HoverHelpText
                  side="bottom"
                  description="This preset is currently selected on the Downloads page"
                >
                  <span className="inline-flex h-5 shrink-0 items-center rounded-md bg-[#007AFF]/12 px-1.5 text-[10px] font-semibold text-[#007AFF] sm:h-6 sm:px-2 sm:text-[11px] dark:bg-[#0A84FF]/22 dark:text-[#66B2FF]">
                    Active
                  </span>
                </HoverHelpText>
              )}
            </div>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#007AFF]/25 bg-[#007AFF]/[0.08] text-[#007AFF] sm:h-9 sm:w-9 sm:rounded-xl dark:border-[#0A84FF]/35 dark:bg-[#0A84FF]/15 dark:text-[#66B2FF]">
                <SlidersHorizontal className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </span>
              <div className="flex h-8 min-w-0 flex-col justify-center sm:h-9">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <HoverHelpText
                    side="bottom"
                    description="Direct settings currently active on the Downloads page"
                  >
                    <p className="truncate text-xs font-semibold text-[#1D1D1F] sm:text-sm dark:text-[#F5F5F7]">
                      Live Configuration
                    </p>
                  </HoverHelpText>
                  {isSelectedTargetActive && (
                    <span className="inline-flex shrink-0 items-center rounded-md bg-[#007AFF]/12 px-1.5 py-0.5 text-[9.5px] font-semibold text-[#007AFF] sm:text-[10px] dark:bg-[#0A84FF]/22 dark:text-[#66B2FF]">
                      Active
                    </span>
                  )}
                </div>
                <p className="truncate text-[11px] text-[#6E6E73] sm:text-xs dark:text-[#98989D]">
                  {liveConfigSubtitle}
                </p>
              </div>
            </div>
          )}

          {/* Fixed-Slot Action Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {editingPreset ? (
              editingPreset.isBuiltIn ? (
                <HoverHelpText
                  side="bottom"
                  align="right"
                  description="Restore this built-in preset back to factory defaults"
                >
                  <button
                    type="button"
                    disabled={!isEditingBuiltInModified}
                    onClick={() => onRestoreDefaultPreset(editingPreset.id)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2.5 text-[11px] font-medium text-[#6E6E73] transition-colors hover:bg-[#E5E7EB] hover:text-[#1D1D1F] disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:rounded-xl sm:px-3 sm:text-xs dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#98989D] dark:hover:bg-[#34343B] dark:hover:text-[#F5F5F7] whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span className="sm:hidden">Restore</span>
                    <span className="hidden sm:inline">Restore Default</span>
                  </button>
                </HoverHelpText>
              ) : (
                <HoverHelpText
                  side="bottom"
                  align="right"
                  description={`Delete ${editingPreset.name}`}
                >
                  <button
                    type="button"
                    onClick={() => onDeleteEditingPreset(editingPreset.id)}
                    aria-label={`Delete ${editingPreset.name}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-black/[0.11] bg-[#F2F3F6] text-[#6E6E73] transition-colors hover:bg-[#E5E7EB] hover:text-[#D70015] sm:h-9 sm:w-9 sm:rounded-xl dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#98989D] dark:hover:bg-[#34343B] dark:hover:text-[#FF453A]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </HoverHelpText>
              )
            ) : (
              <HoverHelpText
                side="bottom"
                align="right"
                description={`Reset live changes back to ${activePresetName}`}
              >
                <button
                  type="button"
                  disabled={!isPresetModified}
                  onClick={onResetCustomSettings}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2.5 text-[11px] font-medium text-[#6E6E73] transition-colors hover:bg-[#E5E7EB] hover:text-[#1D1D1F] disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:rounded-xl sm:px-3 sm:text-xs dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#98989D] dark:hover:bg-[#34343B] dark:hover:text-[#F5F5F7] whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              </HoverHelpText>
            )}
          </div>
        </div>
      </div>

      {/* Preset Appearance Settings (Icon & Color) */}
      {editingPreset && editingMeta && (
        <GroupedCard
          title="Appearance"
          icon={editingMeta.Icon}
          iconColor={editingMeta.color}
        >
          <SettingRow
            title="Icon Symbol"
            description="Symbol displayed beside this preset across menus"
            control={
              <PresetIconSelector
                selectedIcon={editingPreset.icon}
                selectedColor={editingMeta.color}
                onSelectIcon={(icon) => onUpdateEditingPresetMeta({ icon })}
              />
            }
          />
          <SettingRow
            title="Icon Color"
            description="Accent swatch or custom hue, tone, and hex color for this preset"
            hideControlTooltip
            stackOnMobile
            control={
              <PresetColorSelector
                selectedColor={editingMeta.color}
                onSelectColor={(iconColor) =>
                  onUpdateEditingPresetMeta({ iconColor })
                }
              />
            }
          />
        </GroupedCard>
      )}

      {/* Media Format: Video & Audio (+ Spotify when enabled) */}
      <QualityCodecsView
        settings={settings}
        onUpdateSettings={onUpdateSettings}
      />

      {spotdlEnabled && (
        <SpotdlPresetSettingsView
          settings={settings}
          onUpdateSettings={onUpdateSettings}
        />
      )}

      {/* Source Behavior: Playlists & Live Streams */}
      <PlaylistsView
        settings={settings}
        onUpdateSettings={onUpdateSettings}
      />

      {/* Content Enhancements: Subtitles, Chapters & SponsorBlock */}
      <SubtitlesChaptersView
        settings={settings}
        onUpdateSettings={onUpdateSettings}
      />

      <SponsorBlockView
        settings={settings}
        onUpdateSettings={onUpdateSettings}
      />

      {/* Output: Files & Saving + Metadata & Extras */}
      <FileNamingMetadataView
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        saveLocationRow={
          <SettingRow
            title="Download Folder"
            description="Folder on your device where downloads using this preset are saved"
            hideControlTooltip
            control={
              <div className="flex items-center justify-end gap-1.5">
                <HoverHelpText
                  align="right"
                  description={
                    settings.saveDir
                      ? `Current folder: ${settings.saveDir}. Click to change`
                      : `Default folder: ${defaultDownloadDir || 'Downloads'}. Click to choose`
                  }
                >
                  <button
                    type="button"
                    onClick={onPickSaveFolder}
                    className="inline-flex h-7 max-w-[132px] items-center gap-1.5 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2 text-[11px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#E5E7EB] sm:h-8 sm:max-w-[230px] sm:px-3 sm:text-xs dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#F5F5F7] dark:hover:bg-[#34343B]"
                  >
                    <FolderOpen className="h-3 w-3 shrink-0 text-[#007AFF] sm:h-3.5 sm:w-3.5 dark:text-[#409CFF]" />
                    <span className="truncate">
                      {settings.saveDir
                        ? settings.saveDir.split(/[/\\]/).filter(Boolean).pop() ||
                          settings.saveDir
                        : defaultDownloadDir
                          ? defaultDownloadDir
                              .split(/[/\\]/)
                              .filter(Boolean)
                              .pop() || 'Downloads'
                          : 'Downloads'}
                    </span>
                  </button>
                </HoverHelpText>
                {settings.saveDir && (
                  <HoverHelpText
                    align="right"
                    description="Reset to the default device downloads folder"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings((prev) => ({ ...prev, saveDir: '' }))
                      }
                      aria-label="Reset download folder to default"
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-black/[0.11] bg-[#F2F3F6] text-[#6E6E73] transition-colors hover:bg-[#E5E7EB] hover:text-[#1D1D1F] sm:h-8 sm:w-8 dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#98989D] dark:hover:bg-[#34343B] dark:hover:text-[#F5F5F7]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  </HoverHelpText>
                )}
              </div>
            }
          />
        }
      />
    </div>
  );
}
