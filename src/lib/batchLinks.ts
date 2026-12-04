export interface ParsedBatchLinks {
  validLinks: string[];
  invalidTokens: string[];
  duplicateCount: number;
}

function normalizeCandidateUrl(raw: string): string {
  const cleaned = raw.trim().replace(/^["'<([]+|[>"')\].,;]+$/g, '');
  if (!cleaned) return '';
  if (/^https?:\/\//i.test(cleaned)) return cleaned;
  if (/^www\.[^\s/]+\.[^\s]+/i.test(cleaned)) {
    return `https://${cleaned}`;
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+\/\S+$/i.test(cleaned)) {
    return `https://${cleaned}`;
  }
  return cleaned;
}

export function isValidMediaLink(raw: string): string | null {
  const candidate = normalizeCandidateUrl(raw);
  if (!candidate || candidate.length > 2048) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || !host.includes('.')) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function parseBatchLinks(rawInput: string): ParsedBatchLinks {
  const tokens = rawInput
    .split(/[\r\n,\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const validLinks: string[] = [];
  const invalidTokens: string[] = [];
  const seen = new Set<string>();
  let duplicateCount = 0;

  for (const token of tokens) {
    const normalized = isValidMediaLink(token);
    if (!normalized) {
      invalidTokens.push(token);
      continue;
    }
    if (seen.has(normalized)) {
      duplicateCount += 1;
      continue;
    }
    seen.add(normalized);
    validLinks.push(normalized);
  }

  return { validLinks, invalidTokens, duplicateCount };
}
