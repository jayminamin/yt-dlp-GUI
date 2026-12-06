import {
  Copy,
  FolderOpen,
  Palette,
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
  onDuplicatePreset,
  onResetCustomSettings,
  onRestoreDefaultPreset,
  onUpdateEditingPresetMeta,
  onDeleteEditingPreset,
  defaultDownloadDir,
  onPickSaveFolder,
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
    <div className="space-y-6">
      {/* Compact Preset Switcher (visible when the sidebar Presets tree is collapsed) */}
      {sidebarCollapsed && onSelectPresetToEdit && (
        <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-black/[0.09] bg-white px-3.5 py-2.5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] sm:px-4 dark:border-white/[0.11] dark:bg-[#212128]">
          <span className="shrink-0 text-xs font-semibold text-[#6E6E73] dark:text-[#98989D]">
            Editing
          </span>
          <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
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
              className="min-w-0 max-w-[200px] flex-1 sm:w-56 sm:max-w-none sm:flex-initial"
            />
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
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-black/[0.11] bg-[#F2F3F6] text-[#6E6E73] transition-colors hover:bg-[#E5E7EB] hover:text-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#2C2C35] dark:text-[#98989D] dark:hover:bg-[#373742] dark:hover:text-[#F5F5F7]"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </HoverHelpText>
            )}
          </div>
        </div>
      )}

      {/* Fixed Profile Header (selection & duplicate/delete happen in the sidebar Presets dropdown) */}
      <div className="rounded-2xl border border-black/[0.09] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.04)] dark:border-white/[0.11] dark:bg-[#212128]">
        <div className="flex items-center justify-between gap-2.5 px-3.5 py-3 sm:gap-3 sm:px-4 sm:py-3.5">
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
                  className="h-9 w-full min-w-0 rounded-xl border border-black/[0.11] bg-[#F2F3F6] px-2.5 text-sm font-semibold text-[#1D1D1F] focus:border-[#007AFF] focus:bg-white focus:outline-none sm:px-3 dark:border-white/[0.12] dark:bg-[#131318] dark:text-[#F5F5F7] dark:focus:border-[#0A84FF] dark:focus:bg-[#18181F]"
                />
              </HoverHelpText>
              {isSelectedTargetActive && (
                <HoverHelpText
                  side="bottom"
                  description="This preset is currently selected on the Downloads page"
                >
                  <span className="inline-flex h-6 shrink-0 items-center rounded-md bg-[#007AFF]/12 px-2 text-[11px] font-semibold text-[#007AFF] dark:bg-[#0A84FF]/22 dark:text-[#66B2FF]">
                    Active
                  </span>
                </HoverHelpText>
              )}
            </div>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#007AFF]/25 bg-[#007AFF]/[0.08] text-[#007AFF] dark:border-[#0A84FF]/35 dark:bg-[#0A84FF]/15 dark:text-[#66B2FF]">
                <SlidersHorizontal className="h-4 w-4" />
              </span>
              <div className="flex h-9 min-w-0 flex-col justify-center">
                <div className="flex items-center gap-2">
                  <HoverHelpText
                    side="bottom"
                    description="Direct settings currently active on the Downloads page"
                  >
                    <p className="truncate text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      Live Configuration
                    </p>
                  </HoverHelpText>
                  {isSelectedTargetActive && (
                    <span className="inline-flex shrink-0 items-center rounded-md bg-[#007AFF]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#007AFF] dark:bg-[#0A84FF]/22 dark:text-[#66B2FF]">
                      Active
                    </span>
                  )}
                </div>
                <p className="truncate text-xs text-[#6E6E73] dark:text-[#98989D]">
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
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-black/[0.11] bg-[#F2F3F6] px-2.5 text-xs font-medium text-[#6E6E73] transition-colors hover:bg-[#E5E7EB] hover:text-[#1D1D1F] disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 dark:border-white/[0.12] dark:bg-[#2C2C35] dark:text-[#98989D] dark:hover:bg-[#373742] dark:hover:text-[#F5F5F7] whitespace-nowrap"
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
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-black/[0.11] bg-[#F2F3F6] text-[#6E6E73] transition-colors hover:bg-[#E5E7EB] hover:text-[#D70015] dark:border-white/[0.12] dark:bg-[#2C2C35] dark:text-[#98989D] dark:hover:bg-[#373742] dark:hover:text-[#FF453A]"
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
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-black/[0.11] bg-[#F2F3F6] px-2.5 text-xs font-medium text-[#6E6E73] transition-colors hover:bg-[#E5E7EB] hover:text-[#1D1D1F] disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 dark:border-white/[0.12] dark:bg-[#2C2C35] dark:text-[#98989D] dark:hover:bg-[#373742] dark:hover:text-[#F5F5F7] whitespace-nowrap"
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
        <GroupedCard title="Icon & Color">
          <SettingRow
            title="Icon Symbol"
            description="Symbol displayed beside this preset across menus"
            icon={editingMeta.Icon}
            iconColor={editingMeta.color}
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
            icon={Palette}
            iconColor={editingMeta.color}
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

      {/* All Preset Settings Rendered Together in Logical Order */}
      <QualityCodecsView
        settings={settings}
        onUpdateSettings={onUpdateSettings}
      />

      <SubtitlesChaptersView
        settings={settings}
        onUpdateSettings={onUpdateSettings}
      />

      <SponsorBlockView
        settings={settings}
        onUpdateSettings={onUpdateSettings}
      />

      <PlaylistsView
        settings={settings}
        onUpdateSettings={onUpdateSettings}
      />

      <FileNamingMetadataView
        settings={settings}
        onUpdateSettings={onUpdateSettings}
      />

      {/* Save Location */}
      <GroupedCard title="Save Location">
        <SettingRow
          title="Download Folder"
          description="Folder on your device where downloads using this preset are saved"
          icon={FolderOpen}
          iconColor="#34C759"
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
                  className="inline-flex h-8 max-w-[148px] items-center gap-1.5 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2.5 text-xs font-medium text-[#1D1D1F] transition-colors hover:bg-[#E5E7EB] sm:max-w-[230px] sm:px-3 dark:border-white/[0.12] dark:bg-[#2C2C35] dark:text-[#F5F5F7] dark:hover:bg-[#373742]"
                >
                  <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#007AFF] dark:text-[#0A84FF]" />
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
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-black/[0.11] bg-[#F2F3F6] text-[#6E6E73] transition-colors hover:bg-[#E5E7EB] hover:text-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#2C2C35] dark:text-[#98989D] dark:hover:bg-[#373742] dark:hover:text-[#F5F5F7]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </HoverHelpText>
              )}
            </div>
          }
        />
      </GroupedCard>
    </div>
  );
}
