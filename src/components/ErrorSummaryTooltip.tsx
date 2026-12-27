import { AlertCircle } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export function summarizeErrorMessage(raw: string): string {
  const clean = raw.replace(/\x1b\[[0-9;]*m/g, '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'Download failed';

  const lower = clean.toLowerCase();

  if (lower.includes('stopped when app was closed')) return 'Stopped on close';
  if (lower.includes('force stopped')) return 'Force stopped';
  if (lower.includes('canceled by user')) return 'Canceled';
  if (lower.includes('offline') || lower.includes('no internet')) return 'No internet';
  if (
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('etimedout')
  ) {
    return 'Request timed out';
  }
  if (lower.includes('429') || lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Rate limited';
  }
  if (lower.includes('invalid client') || lower.includes('credentials appear invalid') || lower.includes('unauthorized')) {
    return 'Invalid credentials';
  }
  if (lower.includes('spotdl') && (lower.includes('disabled') || lower.includes('turned off'))) {
    return 'spotDL turned off';
  }
  if (lower.includes('spotdl') && (lower.includes('not installed') || lower.includes('unable to set up'))) {
    return 'spotDL not ready';
  }
  if (lower.includes('yt-dlp') && lower.includes('install')) {
    return 'yt-dlp not ready';
  }
  if (lower.includes('audioprovidererror') || lower.includes('yt-dlp download error')) {
    return 'Audio download failed';
  }
  if (lower.includes('podcast') || lower.includes('episode') || lower.includes('show')) {
    return 'Podcast unsupported';
  }
  if (
    lower.includes('no matching audio') ||
    lower.includes('could not find a matching') ||
    lower.includes('lookup') ||
    lower.includes('no results')
  ) {
    return 'No audio match found';
  }
  if (lower.includes('no media file') || lower.includes('no matching audio file')) {
    return 'No file saved';
  }
  if (lower.includes('private') || lower.includes('sign in') || lower.includes('sign-in') || lower.includes('login')) {
    return 'Sign-in required';
  }
  if (lower.includes('unavailable') || lower.includes('removed') || lower.includes('not available')) {
    return 'Media unavailable';
  }
  if (lower.includes('geo') || lower.includes('region') || lower.includes('country')) {
    return 'Region restricted';
  }
  if (lower.includes('unsupported') || lower.includes('cannot be downloaded')) {
    return 'Unsupported link';
  }
  if (lower.includes('argument --') || lower.includes('invalid choice')) {
    return 'Engine option error';
  }
  if (
    lower.includes('could not reach') ||
    lower.includes('network') ||
    lower.includes('enotfound') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed')
  ) {
    return 'Connection error';
  }
  if (lower.includes('valid web') || lower.includes('valid media') || lower.includes('http and https') || lower.includes('invalid spotify link')) {
    return 'Invalid link';
  }
  if (lower.includes('403') || lower.includes('forbidden')) {
    return 'Access blocked (403)';
  }
  if (lower.includes('404') || lower.includes('not found')) {
    return 'Not found (404)';
  }

  // Fallback: take the first concise phrase without trailing punctuation
  const firstClause = clean.split(/[.:\n–—-]/)[0]?.trim() || clean;
  return firstClause.length > 32 ? `${firstClause.slice(0, 31).trimEnd()}…` : firstClause;
}

interface ErrorSummaryTooltipProps {
  error: string;
  children: ReactNode;
  side?: 'top' | 'bottom';
  align?: 'left' | 'right';
  className?: string;
}

export function ErrorSummaryTooltip({
  error,
  children,
  side = 'bottom',
  align = 'left',
  className = '',
}: ErrorSummaryTooltipProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{
    top: number;
    left: number;
    resolvedSide: 'top' | 'bottom';
  } | null>(null);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = () => {
    if (openTimerRef.current !== null) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  useEffect(() => () => clearTimers(), []);

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const anchor = anchorRef.current;
      const tip = tipRef.current;
      if (!anchor || !tip) return;

      const rect = anchor.getBoundingClientRect();
      const tipRect = tip.getBoundingClientRect();
      const margin = 10;
      const gap = 8;

      let resolvedSide = side;
      if (
        side === 'bottom' &&
        rect.bottom + gap + tipRect.height > window.innerHeight - margin &&
        rect.top - gap - tipRect.height >= margin
      ) {
        resolvedSide = 'top';
      } else if (
        side === 'top' &&
        rect.top - gap - tipRect.height < margin &&
        rect.bottom + gap + tipRect.height <= window.innerHeight - margin
      ) {
        resolvedSide = 'bottom';
      }

      const top =
        resolvedSide === 'bottom'
          ? rect.bottom + gap
          : rect.top - gap - tipRect.height;

      const preferredLeft =
        align === 'right' ? rect.right - tipRect.width : rect.left;
      const left = Math.max(
        margin,
        Math.min(preferredLeft, window.innerWidth - tipRect.width - margin),
      );

      setPos({ top, left, resolvedSide });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, side, align, error]);

  const scheduleOpen = () => {
    clearTimers();
    openTimerRef.current = setTimeout(() => {
      setOpen(true);
      openTimerRef.current = null;
    }, 150);
  };

  const scheduleClose = () => {
    clearTimers();
    closeTimerRef.current = setTimeout(() => {
      setOpen(false);
      closeTimerRef.current = null;
    }, 120);
  };

  return (
    <div
      ref={anchorRef}
      tabIndex={0}
      onMouseEnter={scheduleOpen}
      onMouseLeave={scheduleClose}
      onFocus={() => {
        clearTimers();
        setOpen(true);
      }}
      onBlur={scheduleClose}
      className={`relative inline-flex max-w-full cursor-help items-center outline-none focus-visible:ring-2 focus-visible:ring-[#FF3B30]/40 focus-visible:rounded-md ${className}`}
    >
      {children}

      {open &&
        createPortal(
          <div
            ref={tipRef}
            role="tooltip"
            onMouseEnter={clearTimers}
            onMouseLeave={scheduleClose}
            style={{
              position: 'fixed',
              top: pos ? pos.top : -9999,
              left: pos ? pos.left : -9999,
              opacity: pos ? 1 : 0,
            }}
            className="z-[130] w-max max-w-[min(460px,calc(100vw-20px))] rounded-xl border border-[#D70015]/25 bg-[#FFF6F6] px-3.5 py-3 text-left shadow-[0_14px_34px_rgba(215,0,21,0.14),0_2px_8px_rgba(0,0,0,0.08)] dark:border-[#FF453A]/35 dark:bg-[#261617] dark:shadow-[0_16px_38px_rgba(0,0,0,0.72)]"
          >
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#D70015] dark:text-[#FF6961]">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>Error Details</span>
            </div>
            <p className="select-text break-words font-mono text-[11px] leading-relaxed text-[#5C1A1F] dark:text-[#FFD6D3]">
              {error}
            </p>
          </div>,
          document.body,
        )}
    </div>
  );
}
