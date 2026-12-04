import net from 'node:net';
import path from 'node:path';

const PRIVATE_HOSTNAME_PATTERNS = [
  /^localhost$/i,
  /\.local$/i,
  /\.internal$/i,
  /^metadata\.google\.internal$/i,
];

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === '::1' || normalized === '::') return true;
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
  if (normalized.startsWith('fe80:')) return true;
  if (normalized.startsWith('::ffff:')) {
    const v4 = normalized.slice('::ffff:'.length);
    if (net.isIPv4(v4)) return isPrivateOrReservedIpv4(v4);
  }
  return false;
}

export function validateExternalMediaUrl(rawUrl: string): { valid: true; url: string } | { valid: false; reason: string } {
  if (typeof rawUrl !== 'string') {
    return { valid: false, reason: 'Please enter a valid web link.' };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { valid: false, reason: 'Link is empty or exceeds maximum length.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'That does not look like a valid web address.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Only http and https media links are supported.' };
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!hostname) {
    return { valid: false, reason: 'The media link is missing a valid website domain.' };
  }

  if (PRIVATE_HOSTNAME_PATTERNS.some((pattern) => pattern.test(hostname))) {
    return { valid: false, reason: 'Local or internal network addresses are not permitted.' };
  }

  const ipType = net.isIP(hostname);
  if (ipType === 4 && isPrivateOrReservedIpv4(hostname)) {
    return { valid: false, reason: 'Private or loopback IP addresses are not permitted.' };
  }
  if (ipType === 6 && isPrivateOrReservedIpv6(hostname)) {
    return { valid: false, reason: 'Private or loopback IP addresses are not permitted.' };
  }

  return { valid: true, url: parsed.toString() };
}

export function sanitizeProxyUrl(rawProxy: string): string {
  if (typeof rawProxy !== 'string') return '';
  const trimmed = rawProxy.trim();
  if (!trimmed || trimmed.length > 512) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return '';
  }
  if (
    parsed.protocol !== 'http:' &&
    parsed.protocol !== 'https:' &&
    parsed.protocol !== 'socks5:' &&
    parsed.protocol !== 'socks5h:'
  ) {
    return '';
  }
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!hostname || hostname === '169.254.169.254' || hostname === 'metadata.google.internal') {
    return '';
  }
  return parsed.toString();
}

export function sanitizeFormatId(value: string): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 48) return '';
  return /^[a-zA-Z0-9.+_-]+$/.test(trimmed) ? trimmed : '';
}

export function sanitizeLanguageCode(value: string): string {
  if (typeof value !== 'string') return 'en';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 36) return 'en';
  return /^[a-zA-Z0-9,._*-]+$/.test(trimmed) ? trimmed : 'en';
}

export function sanitizeTimestamp(value: string): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^\d{1,2}:\d{2}(:\d{2})?(\.\d{1,3})?$/.test(trimmed)) {
    return trimmed;
  }
  if (/^\d{1,6}(\.\d{1,3})?$/.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export function sanitizePlaylistItems(value: string): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 64) return '';
  return /^[0-9,\s:-]+$/.test(trimmed) ? trimmed.replace(/\s+/g, '') : '';
}

export function resolveConfinedPath(baseDir: string, targetPath: string): string | null {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, targetPath);
  if (resolvedTarget === resolvedBase) return null;
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}
