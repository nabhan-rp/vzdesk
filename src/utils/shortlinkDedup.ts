export interface TokShareMatchInfo {
  token: string;
  pk: string | null;
  key: string;
}

export interface ShortlinkCandidateLike {
  slug: string;
  targetUrl?: string;
  target_url?: string;
  url?: string;
  shortUrl?: string;
  title?: string;
  clicks?: number;
  createdAt?: string;
  created_at?: string;
}

export interface ShortenUrlDetailedResult {
  shortUrl: string;
  slug?: string;
  deduplicated: boolean;
}

export type ShortenUrlReturn = string | ShortenUrlDetailedResult;

const TOK_SEGMENT_RE = /\/s\/(tok_[a-zA-Z0-9_-]{4,96})(?:\/|$)/;
const SAFE_PK_RE = /^[a-zA-Z0-9_.:-]{1,128}$/;

/**
 * Extracts a canonical deduplication key for VZ Desk `tok_*` share URLs.
 * - Matches the same `/s/tok_*` token across subdomains (desk.vz.gay, forms.vz.gay, docs.vz.gay, etc.)
 *   and ignores unrelated query parameters (e.g. utm_*, ref).
 * - Preserves `?pk=<personalKey>` (one-time personal form links) as distinct keys so each
 *   personal invite receives its own dedicated imy.li shortlink while still deduplicating
 *   repeated clicks on the same `?pk=` link.
 * - Returns `null` for non-`tok_*` URLs.
 */
export function extractTokCanonicalInfo(rawUrl: string | null | undefined): TokShareMatchInfo | null {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;

  const match = parsed.pathname.match(TOK_SEGMENT_RE);
  if (!match) return null;
  const token = match[1];

  const rawPk = (parsed.searchParams.get('pk') || '').trim();
  const pk = rawPk && SAFE_PK_RE.test(rawPk) ? rawPk : rawPk ? rawPk.slice(0, 128) : null;
  const key = pk ? `tok:${token}::pk:${pk}` : `tok:${token}`;

  return { token, pk, key };
}

export function extractTokCanonicalKey(rawUrl: string | null | undefined): string | null {
  return extractTokCanonicalInfo(rawUrl)?.key ?? null;
}

export function resolveCandidateTargetUrl(item: ShortlinkCandidateLike): string {
  const raw = item.targetUrl || item.target_url || item.url || '';
  return typeof raw === 'string' ? raw.trim() : '';
}

export function resolveCandidateShortUrl(item: ShortlinkCandidateLike): string {
  if (typeof item.shortUrl === 'string' && /^https?:\/\//i.test(item.shortUrl.trim())) {
    return item.shortUrl.trim();
  }
  const slug = typeof item.slug === 'string' ? item.slug.trim() : '';
  return slug ? `https://imy.li/s/${slug}` : '';
}

/**
 * Searches a user's owned shortlinks for an existing shortlink targeting the same canonical `tok_*` key.
 * - If `explicitCustomSlug` is provided (non-empty), deduplication is skipped so the user can
 *   intentionally mint a new custom alias—unless that exact custom slug already points to the same
 *   canonical `tok_*` key.
 * - Prefers valid `imy.li` shortlinks; if multiple exist from before deduplication shipped,
 *   returns the earliest-matching item in the provided list (newest-first lists return the latest active one).
 */
export function findExistingShortlinkForTokUrl<T extends ShortlinkCandidateLike>(
  candidates: readonly T[],
  targetUrl: string,
  explicitCustomSlug?: string
): T | null {
  const targetInfo = extractTokCanonicalInfo(targetUrl);
  if (!targetInfo) return null;

  const cleanCustomSlug = typeof explicitCustomSlug === 'string' ? explicitCustomSlug.trim().toLowerCase() : '';

  for (const item of candidates) {
    if (!item || typeof item.slug !== 'string' || !item.slug.trim()) continue;
    const candidateTarget = resolveCandidateTargetUrl(item);
    const candidateInfo = extractTokCanonicalInfo(candidateTarget);
    if (!candidateInfo || candidateInfo.key !== targetInfo.key) continue;

    if (cleanCustomSlug) {
      // Explicit custom slug requested: only reuse if the exact same slug already maps to this tok_* key
      if (item.slug.trim().toLowerCase() === cleanCustomSlug) {
        return item;
      }
      continue;
    }

    return item;
  }

  return null;
}

export function normalizeShortenUrlReturn(result: ShortenUrlReturn): ShortenUrlDetailedResult {
  if (typeof result === 'string') {
    return { shortUrl: result, deduplicated: false };
  }
  return {
    shortUrl: result.shortUrl,
    slug: result.slug,
    deduplicated: Boolean(result.deduplicated),
  };
}
