import { Check, ChevronDown, type LucideIcon } from 'lucide-react';
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

export function AppleSwitch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      disabled={disabled}
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[22px] w-[38px] shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] sm:h-[26px] sm:w-[46px] ${
        checked
          ? 'bg-[#34C759]'
          : 'bg-black/15 dark:bg-white/15'
      }`}
    >
      <span
        className={`inline-block h-[18px] w-[18px] transform rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.28)] transition-transform duration-150 sm:h-[22px] sm:w-[22px] ${
          checked ? 'translate-x-[18px] sm:translate-x-[22px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  );
}

export function SquircleIcon({
  icon: Icon,
  color,
  size = 'md',
}: {
  icon: LucideIcon;
  color: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const dim =
    size === 'lg'
      ? 'h-9 w-9 rounded-[10px] sm:h-11 sm:w-11 sm:rounded-[12px]'
      : size === 'sm'
        ? 'h-6 w-6 rounded-[6px]'
        : 'h-6 w-6 rounded-[6px] sm:h-7 sm:w-7 sm:rounded-[7px]';
  const iconDim =
    size === 'lg'
      ? 'h-4 w-4 sm:h-5 sm:w-5'
      : size === 'sm'
        ? 'h-3.5 w-3.5'
        : 'h-3.5 w-3.5 sm:h-4 sm:w-4';
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden text-white shadow-[0_1px_2px_rgba(0,0,0,0.16),inset_0_1px_0_rgba(255,255,255,0.28)] ${dim}`}
      style={{
        backgroundColor: color,
        backgroundImage:
          'linear-gradient(180deg, rgba(255,255,255,0.18) 0%, rgba(0,0,0,0.08) 100%)',
      }}
      aria-hidden="true"
    >
      <Icon className={iconDim} strokeWidth={2.1} />
    </span>
  );
}

export function HoverHelpText({
  children,
  description,
  align = 'left',
  side = 'top',
  className = '',
}: {
  children: ReactNode;
  description?: string;
  align?: 'left' | 'right';
  side?: 'top' | 'bottom' | 'right';
  className?: string;
}) {
  const [tooltipVisible, setTooltipVisible] = useState(false);
  const [pos, setPos] = useState<{
    top: number;
    left: number;
    resolvedSide: 'top' | 'bottom' | 'right';
    arrowOffset: number;
  } | null>(null);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = () => {
    if (hoverTimerRef.current !== null) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (autoHideTimerRef.current !== null) {
      clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  useLayoutEffect(() => {
    if (!tooltipVisible || !description) {
      setPos(null);
      return;
    }

    const updatePosition = () => {
      const anchor = anchorRef.current;
      const tip = tooltipRef.current;
      if (!anchor || !tip) return;

      const rect = anchor.getBoundingClientRect();
      const tipRect = tip.getBoundingClientRect();
      const margin = 12;
      const gap = 10;

      const clamp = (val: number, min: number, max: number) =>
        Math.max(min, Math.min(val, Math.max(min, max)));

      let resolvedSide: 'top' | 'bottom' | 'right' = side;
      if (
        resolvedSide === 'right' &&
        rect.right + gap + tipRect.width > window.innerWidth - margin
      ) {
        resolvedSide = 'bottom';
      }

      if (
        resolvedSide === 'top' &&
        rect.top - gap - tipRect.height < margin &&
        window.innerHeight - rect.bottom > rect.top
      ) {
        resolvedSide = 'bottom';
      } else if (
        resolvedSide === 'bottom' &&
        rect.bottom + gap + tipRect.height > window.innerHeight - margin &&
        rect.top > window.innerHeight - rect.bottom
      ) {
        resolvedSide = 'top';
      }

      if (resolvedSide === 'right') {
        const left = rect.right + gap;
        const top = clamp(
          rect.top + rect.height / 2 - tipRect.height / 2,
          margin,
          window.innerHeight - tipRect.height - margin,
        );
        const arrowOffset = clamp(
          rect.top + rect.height / 2 - top,
          12,
          tipRect.height - 12,
        );
        setPos({ top, left, resolvedSide, arrowOffset });
        return;
      }

      const top =
        resolvedSide === 'bottom'
          ? rect.bottom + gap
          : rect.top - gap - tipRect.height;

      const preferredLeft =
        align === 'right' ? rect.right - tipRect.width : rect.left;
      const left = clamp(
        preferredLeft,
        margin,
        window.innerWidth - tipRect.width - margin,
      );
      const triggerCenterX = rect.left + Math.min(rect.width / 2, 28);
      const anchorArrowX =
        align === 'right'
          ? rect.right - Math.min(rect.width / 2, 28)
          : triggerCenterX;
      const arrowOffset = clamp(anchorArrowX - left, 14, tipRect.width - 14);

      setPos({ top, left, resolvedSide, arrowOffset });
    };

    updatePosition();

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [tooltipVisible, description, side, align]);

  const handleMouseEnter = () => {
    if (!description) return;
    clearTimers();
    hoverTimerRef.current = setTimeout(() => {
      setTooltipVisible(true);
      autoHideTimerRef.current = setTimeout(() => {
        setTooltipVisible(false);
        autoHideTimerRef.current = null;
      }, 8000);
    }, 800);
  };

  const handleMouseLeave = () => {
    clearTimers();
    setTooltipVisible(false);
  };

  const handlePointerDown = () => {
    clearTimers();
    setTooltipVisible(false);
  };

  const usesBlockFlex = /\b(w-full|flex-1|flex)\b/.test(className);

  return (
    <div
      ref={anchorRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onPointerDown={handlePointerDown}
      className={`relative ${usesBlockFlex ? 'flex' : 'inline-flex'} max-w-full items-center ${className}`}
    >
      {children}

      {description &&
        tooltipVisible &&
        createPortal(
          <div
            ref={tooltipRef}
            role="tooltip"
            style={{
              position: 'fixed',
              top: pos ? pos.top : -9999,
              left: pos ? pos.left : -9999,
              opacity: pos ? 1 : 0,
            }}
            className="pointer-events-none z-[120] w-max max-w-[260px] whitespace-normal rounded-xl border border-black/[0.12] bg-white px-3 py-2 text-left text-[11.5px] font-normal leading-relaxed text-[#3A3A3C] shadow-[0_12px_32px_rgba(0,0,0,0.16),0_2px_6px_rgba(0,0,0,0.08)] dark:border-white/[0.14] dark:bg-[#28282E] dark:text-[#E5E5EA] dark:shadow-[0_14px_36px_rgba(0,0,0,0.65)]"
          >
            <span>{description}</span>
            {pos && (
              <span
                aria-hidden="true"
                style={
                  pos.resolvedSide === 'right'
                    ? { top: pos.arrowOffset, transform: 'translateY(-50%) rotate(45deg)' }
                    : { left: pos.arrowOffset, transform: 'translateX(-50%) rotate(45deg)' }
                }
                className={`absolute h-2.5 w-2.5 bg-white dark:bg-[#28282E] border-black/[0.12] dark:border-white/[0.14] ${
                  pos.resolvedSide === 'right'
                    ? '-left-[5px] border-l border-b'
                    : pos.resolvedSide === 'bottom'
                      ? '-top-[5px] border-l border-t'
                      : '-bottom-[5px] border-r border-b'
                }`}
              />
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}

export interface AppleSelectOption {
  value: string;
  label: string;
  icon?: LucideIcon;
  iconColor?: string;
}

export interface AppleSelectGroup {
  label: string;
  options: AppleSelectOption[];
}

export function AppleSelect({
  id,
  value,
  onChange,
  options,
  groups,
  disabled = false,
  ariaLabel,
  className = '',
  description,
  align = 'left',
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options?: AppleSelectOption[];
  groups?: AppleSelectGroup[];
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
  description?: string;
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    flipUp: boolean;
  }>({ top: 0, left: 0, width: 180, flipUp: false });

  const flatOptions = useMemo(() => {
    const list: AppleSelectOption[] = [...(options ?? [])];
    if (groups) {
      for (const grp of groups) {
        list.push(...grp.options);
      }
    }
    return list;
  }, [options, groups]);

  const selectedOption = flatOptions.find((opt) => opt.value === value);
  const selectedLabel = selectedOption?.label ?? value;
  const SelectedIcon = selectedOption?.icon;

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const el = triggerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      const flipUp = spaceBelow < 220 && spaceAbove > spaceBelow;
      const menuWidth = Math.min(
        rect.width,
        Math.max(80, window.innerWidth - 24),
      );
      const maxLeft = window.innerWidth - menuWidth - 12;
      const left = Math.max(12, Math.min(rect.left, maxLeft));

      setCoords({
        top: flipUp ? rect.top - 6 : rect.bottom + 6,
        left,
        width: menuWidth,
        flipUp,
      });
    };

    updatePosition();

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleScroll = (event: Event) => {
      if (menuRef.current && menuRef.current.contains(event.target as Node)) {
        return;
      }
      setOpen(false);
    };

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [open]);

  const renderOption = (opt: AppleSelectOption) => {
    const selected = opt.value === value;
    const OptionIcon = opt.icon;
    return (
      <button
        key={opt.value}
        type="button"
        role="option"
        aria-selected={selected}
        onClick={() => {
          onChange(opt.value);
          setOpen(false);
        }}
        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
          selected
            ? 'bg-[#007AFF] font-semibold text-white dark:bg-[#0A84FF]'
            : 'font-medium text-[#1D1D1F] hover:bg-black/[0.05] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]'
        }`}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {OptionIcon && (
            <OptionIcon
              className="h-3.5 w-3.5 shrink-0"
              style={!selected && opt.iconColor ? { color: opt.iconColor } : undefined}
            />
          )}
          <span className="truncate">{opt.label}</span>
        </span>
        {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
      </button>
    );
  };

  const triggerButton = (
    <button
      ref={triggerRef}
      id={id}
      type="button"
      disabled={disabled}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-label={ariaLabel}
      onClick={() => {
        if (!disabled) setOpen((prev) => !prev);
      }}
      className={`inline-flex h-7 items-center justify-between gap-1.5 rounded-lg border border-black/[0.11] bg-[#F2F3F6] px-2 text-left text-[11px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#E5E7EB] focus-visible:border-[#007AFF] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-55 sm:h-8 sm:gap-2 sm:px-2.5 sm:text-xs dark:border-white/[0.11] dark:bg-[#2A2A2F] dark:text-[#F5F5F7] dark:hover:bg-[#34343B] dark:focus-visible:border-[#0A84FF] ${className}`}
    >
      <span className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
        {SelectedIcon && (
          <SelectedIcon
            className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5"
            style={
              selectedOption?.iconColor
                ? { color: selectedOption.iconColor }
                : undefined
            }
          />
        )}
        <span className="min-w-0 flex-1 truncate">{selectedLabel}</span>
      </span>
      <ChevronDown
        className={`h-3 w-3 shrink-0 text-[#8E8E93] transition-transform duration-150 sm:h-3.5 sm:w-3.5 ${
          open ? 'rotate-180' : ''
        }`}
      />
    </button>
  );

  return (
    <>
      {description ? (
        <HoverHelpText
          description={description}
          align={align}
          className={className.includes('w-full') ? 'w-full' : ''}
        >
          {triggerButton}
        </HoverHelpText>
      ) : (
        triggerButton
      )}

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={ariaLabel}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: coords.width,
              maxWidth: 'calc(100vw - 24px)',
              transform: coords.flipUp ? 'translateY(-100%)' : undefined,
            }}
            className="z-[90] max-h-64 overflow-y-auto rounded-xl border border-black/[0.1] bg-white/98 p-1.5 shadow-[0_14px_34px_rgba(0,0,0,0.14)] backdrop-blur-xl dark:border-white/[0.12] dark:bg-[#25252A]/98 dark:shadow-[0_16px_40px_rgba(0,0,0,0.65)]"
          >
            {options && options.length > 0 && (
              <div className="space-y-0.5">{options.map(renderOption)}</div>
            )}

            {groups &&
              groups.map((grp, idx) => (
                <div
                  key={grp.label}
                  className={
                    idx > 0 || (options && options.length > 0)
                      ? 'mt-1 border-t border-black/[0.06] pt-1 dark:border-white/[0.08]'
                      : ''
                  }
                >
                  <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                    {grp.label}
                  </p>
                  <div className="space-y-0.5">{grp.options.map(renderOption)}</div>
                </div>
              ))}
          </div>,
          document.body,
        )}
    </>
  );
}

export function GroupedCard({
  title,
  icon,
  iconColor,
  footer,
  disabled = false,
  children,
}: {
  title?: string;
  icon?: LucideIcon;
  iconColor?: string;
  footer?: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  const hasHeaderIcon = Boolean(icon && iconColor);

  return (
    <div className="space-y-1.5 sm:space-y-2">
      {title && !hasHeaderIcon && (
        <h2 className="px-2.5 text-[11px] font-semibold text-[#6E6E73] sm:px-3 sm:text-xs dark:text-[#98989D]">
          {title}
        </h2>
      )}
      <div
        className={`divide-y divide-black/[0.07] rounded-xl border border-black/[0.09] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-opacity sm:rounded-2xl dark:divide-white/[0.08] dark:border-white/[0.09] dark:bg-[#1F1F23] dark:shadow-[0_1px_3px_rgba(0,0,0,0.28)] ${
          disabled ? 'opacity-60' : ''
        }`}
      >
        {title && hasHeaderIcon && icon && iconColor && (
          <div className="flex items-center gap-2 rounded-t-xl bg-black/[0.015] px-3 py-2.5 sm:gap-3 sm:rounded-t-2xl sm:px-4 sm:py-3.5 dark:bg-white/[0.02]">
            <SquircleIcon icon={icon} color={iconColor} />
            <h2 className="text-xs font-semibold leading-snug text-[#1D1D1F] sm:text-sm dark:text-[#F5F5F7]">
              {title}
            </h2>
          </div>
        )}
        {children}
      </div>
      {footer && (
        <p className="px-2.5 text-[11px] leading-relaxed text-[#6E6E73] sm:px-3 sm:text-xs dark:text-[#98989D]">
          {footer}
        </p>
      )}
    </div>
  );
}

export function SettingRow({
  title,
  description,
  icon,
  iconColor,
  control,
  hideControlTooltip = false,
  stackOnMobile = false,
  disabled = false,
}: {
  title: string;
  description?: string;
  icon?: LucideIcon;
  iconColor?: string;
  control: ReactNode;
  hideControlTooltip?: boolean;
  stackOnMobile?: boolean;
  disabled?: boolean;
}) {
  return (
    <div
      aria-disabled={disabled || undefined}
      className={`relative flex px-3 py-2.5 transition-colors first:rounded-t-xl last:rounded-b-xl sm:px-4 sm:py-3.5 sm:first:rounded-t-2xl sm:last:rounded-b-2xl ${
        disabled
          ? 'opacity-50'
          : 'hover:bg-black/[0.015] dark:hover:bg-white/[0.02]'
      } ${
        stackOnMobile
          ? 'flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3'
          : 'flex-row items-center justify-between gap-2.5 sm:gap-3'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        {icon && iconColor && <SquircleIcon icon={icon} color={iconColor} />}
        <div className="min-w-0 flex-1">
          <HoverHelpText description={description}>
            <p className="text-xs font-medium leading-snug text-[#1D1D1F] sm:text-sm dark:text-[#F5F5F7]">
              {title}
            </p>
          </HoverHelpText>
        </div>
      </div>

      <div
        className={`flex min-w-0 items-center justify-end gap-2 ${
          stackOnMobile
            ? 'w-full sm:w-auto sm:shrink-0'
            : 'max-w-[54%] shrink-0 sm:max-w-none'
        }`}
      >
        {description && !hideControlTooltip ? (
          <HoverHelpText
            description={description}
            align="right"
            className="max-w-full"
          >
            {control}
          </HoverHelpText>
        ) : (
          control
        )}
      </div>
    </div>
  );
}
