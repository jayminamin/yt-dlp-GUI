import {
  ArrowDownCircle,
  ArrowUpCircle,
  Copy,
  Download,
  Layers,
  ListVideo,
  Loader2,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { EngineStatus, PresetProfile } from '../../shared/types';
import { HoverHelpText, SquircleIcon } from './AppleControls';
import { getPresetIconMeta } from './PresetIconPicker';

export type AppleNavSection = 'download' | 'presets' | 'queue' | 'settings';

interface AppleSidebarProps {
  activeSection: AppleNavSection;
  onSelectSection: (section: AppleNavSection) => void;
  collapsed: boolean;
  canExpand?: boolean;
  mobileDrawerOpen?: boolean;
  onCloseMobileDrawer?: () => void;
  onToggleCollapsed: () => void;
  presetsMenuOpen: boolean;
  onTogglePresetsMenu: () => void;
  presets: PresetProfile[];
  activePresetId: string;
  editingPresetId: string | null;
  onSelectPresetToEdit: (presetId: string | null) => void;
  onDuplicatePreset: (presetId: string) => void;
  onDeletePreset: (presetId: string) => void;
  activeJobCount: number;
  engineStatus: EngineStatus | null;
  installingEngine: boolean;
  updatingEngine: boolean;
  onInstallEngine: () => void;
  onUpdateEngine: () => void;
}

export function AppleSidebar({
  activeSection,
  onSelectSection,
  collapsed,
  canExpand = true,
  mobileDrawerOpen = false,
  onCloseMobileDrawer,
  onToggleCollapsed,
  presetsMenuOpen,
  onTogglePresetsMenu,
  presets,
  activePresetId,
  editingPresetId,
  onSelectPresetToEdit,
  onDuplicatePreset,
  onDeletePreset,
  activeJobCount,
  engineStatus,
  installingEngine,
  updatingEngine,
  onInstallEngine,
  onUpdateEngine,
}: AppleSidebarProps) {
  const isCollapsed = mobileDrawerOpen ? false : collapsed;
  const isInstalling = Boolean(installingEngine || engineStatus?.installing);
  const isUpdating = Boolean(updatingEngine || engineStatus?.updating);

  const isDownloadActive = activeSection === 'download';
  const isQueueActive = activeSection === 'queue';
  const isPresetsActive = activeSection === 'presets';
  const isSettingsActive = activeSection === 'settings';

  // Fixed h-10 (40px), fixed px-[11px], fixed 18px icon so expanded <-> collapsed and active <-> inactive transitions cleanly with zero height shifts
  const navItemClass = (active: boolean) =>
    `flex h-10 w-full shrink-0 items-center justify-between rounded-xl px-[11px] text-left text-[13px] font-medium transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] ${
      active
        ? 'bg-[#007AFF] text-white shadow-[0_2px_8px_rgba(0,122,255,0.28)] dark:bg-[#0A84FF] dark:shadow-[0_2px_10px_rgba(10,132,255,0.32)]'
        : 'text-[#1D1D1F] hover:bg-black/[0.045] dark:text-[#F5F5F7] dark:hover:bg-white/[0.07]'
    }`;

  const labelCollapseClass = isCollapsed
    ? 'block max-w-0 overflow-hidden opacity-0 transition-[max-width,opacity] duration-200'
    : 'block max-w-[160px] overflow-hidden opacity-100 transition-[max-width,opacity] duration-200';

  return (
    <>
      {mobileDrawerOpen && (
        <div
          aria-hidden="true"
          onClick={onCloseMobileDrawer}
          className="fixed inset-0 z-40 bg-black/45 backdrop-blur-xs sm:hidden"
        />
      )}

      <aside
        aria-label="Primary sidebar"
        className={`${
          mobileDrawerOpen
            ? 'fixed inset-y-2 left-2 z-50 flex w-[280px] p-4'
            : `hidden sm:sticky sm:top-3 sm:z-30 sm:my-3 sm:ml-3 sm:flex sm:h-[calc(100vh-1.5rem)] ${
                isCollapsed ? 'sm:w-[72px] sm:p-4' : 'sm:w-[280px] sm:p-4'
              }`
        } shrink-0 flex-col justify-between overflow-y-auto rounded-2xl border border-black/[0.09] bg-[#F7F8FA]/95 backdrop-blur-xl shadow-[0_6px_28px_rgba(0,0,0,0.06)] transition-[width,padding] duration-200 ease-out dark:border-white/[0.09] dark:bg-[#18181D]/95 dark:shadow-[0_10px_32px_rgba(0,0,0,0.5)] ${
          typeof window !== 'undefined' &&
          window.mediaforgeDesktop?.platform === 'darwin'
            ? 'sm:pt-9'
            : ''
        }`}
      >
        <div className="space-y-4">
          {/* Top Title + Collapse/Close Control (hidden when locked collapsed on compact screens) */}
          {(!isCollapsed || canExpand || mobileDrawerOpen) && (
            <div
              className={`flex h-10 items-center ${
                isCollapsed ? 'justify-center' : 'justify-between'
              }`}
            >
              {!isCollapsed && (
                <span className="inline-flex min-w-0 items-baseline gap-2 pl-2 font-display text-[15px] font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap truncate">
                  <span>yt-dlp GUI</span>
                  <span className="text-[13px] font-medium text-[#8E8E93] dark:text-[#8E8E93]">
                    by jaymin
                  </span>
                </span>
              )}

              {mobileDrawerOpen ? (
                <button
                  type="button"
                  onClick={onCloseMobileDrawer}
                  aria-label="Close menu"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#6E6E73] transition-colors hover:bg-black/[0.05] hover:text-[#1D1D1F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] dark:text-[#98989D] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]"
                >
                  <X className="h-[18px] w-[18px]" />
                </button>
              ) : (
                canExpand && (
                  <HoverHelpText
                    side="right"
                    description={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                  >
                    <button
                      type="button"
                      onClick={onToggleCollapsed}
                      aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] ${
                        isCollapsed
                          ? 'bg-[#007AFF]/[0.1] text-[#007AFF] hover:bg-[#007AFF]/[0.16] dark:bg-[#0A84FF]/[0.16] dark:text-[#66B2FF] dark:hover:bg-[#0A84FF]/[0.24]'
                          : 'text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]'
                      }`}
                    >
                      {isCollapsed ? (
                        <PanelLeftOpen className="h-[18px] w-[18px]" />
                      ) : (
                        <PanelLeftClose className="h-[18px] w-[18px]" />
                      )}
                    </button>
                  </HoverHelpText>
                )
              )}
            </div>
          )}

        {/* Main Navigation: 1. Downloads, 2. Queue, 3. Presets (with dropdown) */}
        <nav className="flex flex-col gap-1.5" aria-label="Main navigation">
          {/* 1. Downloads */}
          <HoverHelpText
            side="right"
            description="Paste links, inspect videos, and configure downloads"
            className="w-full shrink-0"
          >
            <button
              type="button"
              aria-label="Downloads"
              onClick={() => onSelectSection('download')}
              className={navItemClass(isDownloadActive)}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <ArrowDownCircle className="h-[18px] w-[18px] shrink-0" />
                <span className={labelCollapseClass}>Downloads</span>
              </span>
            </button>
          </HoverHelpText>

          {/* 2. Queue */}
          <HoverHelpText
            side="right"
            description="Monitor active transfers, speeds, and completed downloads"
            className="w-full shrink-0"
          >
            <button
              type="button"
              aria-label="Queue"
              onClick={() => onSelectSection('queue')}
              className={`relative ${navItemClass(isQueueActive)}`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="relative inline-flex shrink-0">
                  <ListVideo className="h-[18px] w-[18px]" />
                  {isCollapsed && activeJobCount > 0 && (
                    <span
                      aria-hidden="true"
                      className={`block absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ring-2 ${
                        isQueueActive
                          ? 'bg-white ring-[#007AFF] dark:ring-[#0A84FF]'
                          : 'bg-[#007AFF] ring-[#F7F8FA] dark:bg-[#0A84FF] dark:ring-[#18181D]'
                      }`}
                    />
                  )}
                </span>
                <span className={labelCollapseClass}>Queue</span>
              </span>

              {!isCollapsed && activeJobCount > 0 && (
                <span
                  className={`inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${
                    isQueueActive
                      ? 'bg-white/25 text-white'
                      : 'bg-[#1D1D1F] text-white dark:bg-white/15 dark:text-[#F5F5F7]'
                  }`}
                >
                  {activeJobCount}
                </span>
              )}
            </button>
          </HoverHelpText>

          {/* 3. Presets (Automatically collapses when sidebar is collapsed) */}
          <div className="flex flex-col gap-1.5">
            <HoverHelpText
              side="right"
              description="Browse and customize saved download presets"
              className="w-full shrink-0"
            >
              <button
                type="button"
                aria-expanded={!isCollapsed ? presetsMenuOpen : false}
                aria-label="Presets"
                onClick={() => {
                  if (isCollapsed) {
                    onSelectSection('presets');
                  } else {
                    onTogglePresetsMenu();
                  }
                }}
                className={navItemClass(isPresetsActive)}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Layers className="h-[18px] w-[18px] shrink-0" />
                  <span className={labelCollapseClass}>Presets</span>
                </span>

                {!isCollapsed && (
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center opacity-80">
                    {presetsMenuOpen ? (
                      <Minus className="h-3.5 w-3.5" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                  </span>
                )}
              </button>
            </HoverHelpText>

            {/* Nested Preset Dropdown Tree (hidden when collapsed) */}
            {!isCollapsed && presetsMenuOpen && (
              <div className="relative ml-4 flex flex-col gap-1 border-l border-black/[0.12] pl-3 dark:border-white/[0.14]">
                <HoverHelpText
                  side="right"
                  description="Edit the unsaved settings currently loaded on the Downloads page"
                  className="w-full shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => onSelectPresetToEdit(null)}
                    className={`flex h-9 w-full shrink-0 items-center justify-between gap-2 rounded-xl px-2 text-left text-xs transition-colors whitespace-nowrap ${
                      isPresetsActive && editingPresetId === null
                        ? 'bg-white font-semibold text-[#1D1D1F] shadow-xs dark:bg-[#2A2A33] dark:text-[#F5F5F7]'
                        : 'font-medium text-[#6E6E73] hover:bg-black/[0.04] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] bg-[#007AFF]/[0.12] text-[#007AFF] dark:bg-[#0A84FF]/20 dark:text-[#66B2FF]">
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                      </span>
                      <span className="truncate">Live Configuration</span>
                    </span>
                    {activePresetId === 'custom' && (
                      <span className="shrink-0 pr-1 text-[10px] font-semibold text-[#007AFF] dark:text-[#66B2FF]">
                        Active
                      </span>
                    )}
                  </button>
                </HoverHelpText>

                {presets.map((preset) => {
                  const meta = getPresetIconMeta(preset.icon, preset.iconColor);
                  const isEditingThis =
                    isPresetsActive && editingPresetId === preset.id;
                  const isActivePreset = activePresetId === preset.id;
                  return (
                    <div
                      key={preset.id}
                      className={`group flex h-9 w-full shrink-0 items-center justify-between gap-1 rounded-xl px-2 text-xs transition-colors ${
                        isEditingThis
                          ? 'bg-white font-semibold text-[#1D1D1F] shadow-xs dark:bg-[#2A2A33] dark:text-[#F5F5F7]'
                          : 'font-medium text-[#6E6E73] hover:bg-black/[0.04] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7]'
                      }`}
                    >
                      <HoverHelpText
                        side="right"
                        description={preset.description || `Configure ${preset.name}`}
                        className="h-full min-w-0 flex-1"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectPresetToEdit(preset.id)}
                          className="flex h-full w-full min-w-0 items-center gap-2 text-left whitespace-nowrap focus-visible:outline-none"
                        >
                          <SquircleIcon
                            icon={meta.Icon}
                            color={meta.color}
                            size="sm"
                          />
                          <span className="truncate">{preset.name}</span>
                        </button>
                      </HoverHelpText>

                      <div className="flex shrink-0 items-center gap-0.5">
                        {isActivePreset && (
                          <span className="mr-0.5 shrink-0 text-[10px] font-semibold text-[#007AFF] dark:text-[#66B2FF]">
                            Active
                          </span>
                        )}
                        <HoverHelpText
                          side="top"
                          align="right"
                          description={`Duplicate ${preset.name}`}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDuplicatePreset(preset.id);
                            }}
                            aria-label={`Duplicate ${preset.name}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#8E8E93] opacity-75 transition-colors hover:bg-black/[0.06] hover:text-[#1D1D1F] hover:opacity-100 group-hover:opacity-100 dark:text-[#98989D] dark:hover:bg-white/[0.1] dark:hover:text-[#F5F5F7]"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                        </HoverHelpText>
                        <HoverHelpText
                          side="top"
                          align="right"
                          description={`Delete ${preset.name}`}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeletePreset(preset.id);
                            }}
                            aria-label={`Delete ${preset.name}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#8E8E93] opacity-75 transition-colors hover:bg-rose-500/10 hover:text-[#D70015] hover:opacity-100 group-hover:opacity-100 dark:text-[#98989D] dark:hover:bg-rose-500/15 dark:hover:text-[#FF453A]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </HoverHelpText>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </nav>
      </div>

      {/* Bottom Controls: Engine Alert (when needed) + Settings */}
      <div className="mt-4 flex flex-col gap-2.5 border-t border-black/[0.07] pt-3 dark:border-white/[0.08]">
        {!isCollapsed && (isInstalling || isUpdating) && (
          <div className="flex items-center gap-1.5 px-2 text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#007AFF] dark:text-[#0A84FF]" />
            <span>{isUpdating ? 'Updating yt-dlp...' : 'Installing yt-dlp & FFmpeg...'}</span>
          </div>
        )}

        {!isCollapsed &&
          !isInstalling &&
          engineStatus &&
          (!engineStatus.ytdlpReady || !engineStatus.ffmpegReady) && (
          <HoverHelpText
            side="right"
            description="Retry downloading the yt-dlp and FFmpeg media engines"
            className="w-full shrink-0"
          >
            <button
              type="button"
              onClick={onInstallEngine}
              className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-xl bg-[#007AFF] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#0066D6] dark:bg-[#0A84FF] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span>
                {!engineStatus.ytdlpReady && !engineStatus.ffmpegReady
                  ? 'Install Media Engine'
                  : !engineStatus.ytdlpReady
                    ? 'Retry yt-dlp Setup'
                    : 'Install FFmpeg'}
              </span>
            </button>
          </HoverHelpText>
        )}

        {!isCollapsed &&
          !isUpdating &&
          engineStatus?.ytdlpReady &&
          engineStatus.updateAvailable && (
            <HoverHelpText
              side="right"
              description="Install the latest yt-dlp release"
              className="w-full shrink-0"
            >
              <button
                type="button"
                onClick={onUpdateEngine}
                className="flex w-full items-center justify-between gap-2 rounded-xl bg-[#007AFF]/[0.08] px-2.5 py-1.5 text-[11px] font-semibold text-[#007AFF] hover:bg-[#007AFF]/[0.14] dark:bg-[#0A84FF]/15 dark:text-[#66B2FF]"
              >
                <span className="truncate">Update yt-dlp</span>
                <ArrowUpCircle className="h-3.5 w-3.5 shrink-0" />
              </button>
            </HoverHelpText>
          )}

        <HoverHelpText
          side="right"
          description="Appearance, network speed, cookies, and engine updates"
          className="w-full shrink-0"
        >
          <button
            type="button"
            aria-label="Settings"
            onClick={() => onSelectSection('settings')}
            className={navItemClass(isSettingsActive)}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Settings className="h-[18px] w-[18px] shrink-0" />
              <span className={labelCollapseClass}>Settings</span>
            </span>
          </button>
        </HoverHelpText>
      </div>
    </aside>
    </>
  );
}
