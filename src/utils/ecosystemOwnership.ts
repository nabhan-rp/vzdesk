/**
 * Pure ownership-isolation helpers for VZ Ecosystem Sync (VZ Links & VZ Mail).
 * Ensures Galbay SSO users only ever see and manage their own shortlinks and mail packets.
 */

export interface VerifiedCallerIdentity {
  sub: string;
  email: string;
}

export interface PragmaColumnInfo {
  name: string;
}

/**
 * Preferred owner column names in descending order of specificity.
 * Matches existing D1 schemas without requiring any schema migrations.
 */
const SUB_OWNER_COLUMNS = ['owner_sub', 'user_sub', 'auth0_sub', 'sub', 'user_id', 'owner_id'] as const;
const EMAIL_OWNER_COLUMNS = ['owner_email', 'user_email', 'created_by_email', 'email', 'created_by'] as const;

export interface DetectedOwnerColumn {
  column: string;
  matchBy: 'sub' | 'email';
}

export function pickOwnerColumnFromPragma(columns: PragmaColumnInfo[]): DetectedOwnerColumn | null {
  const names = new Set(columns.map((c) => String(c.name || '').trim().toLowerCase()).filter(Boolean));
  for (const col of SUB_OWNER_COLUMNS) {
    if (names.has(col)) return { column: col, matchBy: 'sub' };
  }
  for (const col of EMAIL_OWNER_COLUMNS) {
    if (names.has(col)) return { column: col, matchBy: 'email' };
  }
  return null;
}

export function normalizeIdentityValue(value: string | null | undefined): string {
  return String(value || '').trim().toLowerCase();
}

export interface ShortlinkRecordLike {
  slug: string;
  target_url?: string;
  url?: string;
  title?: string;
  clicks?: number;
  created_at?: string;
  ownerSub?: string;
  owner_sub?: string;
  user_sub?: string;
  user_id?: string;
  sub?: string;
  ownerEmail?: string;
  owner_email?: string;
  user_email?: string;
  email?: string;
  created_by?: string;
}

/**
 * Strict fail-closed ownership filter for shortlinks.
 * Records WITHOUT any owner identifier are EXCLUDED so cross-account leaks cannot occur.
 */
export function filterShortlinksForUser<T extends ShortlinkRecordLike>(
  items: T[],
  caller: VerifiedCallerIdentity
): T[] {
  const callerSub = normalizeIdentityValue(caller.sub);
  const callerEmail = normalizeIdentityValue(caller.email);
  if (!callerSub && !callerEmail) return [];

  return items.filter((item) => {
    const recSub = normalizeIdentityValue(
      item.ownerSub || item.owner_sub || item.user_sub || item.user_id || item.sub
    );
    const recEmail = normalizeIdentityValue(
      item.ownerEmail || item.owner_email || item.user_email || item.email || item.created_by
    );

    if (!recSub && !recEmail) return false;
    if (recSub && callerSub && recSub === callerSub) return true;
    if (recEmail && callerEmail && recEmail === callerEmail) return true;
    return false;
  });
}

export interface MailPacketLike {
  id: string;
  from: string;
  to: string;
  subject: string;
  snippet?: string;
  receivedAt?: string;
  ownerSub?: string;
  ownerEmail?: string;
}

/**
 * Strict fail-closed ownership filter for VZ Mail transit packets.
 */
export function filterMailPacketsForUser<T extends MailPacketLike>(
  items: T[],
  caller: VerifiedCallerIdentity
): T[] {
  const callerSub = normalizeIdentityValue(caller.sub);
  const callerEmail = normalizeIdentityValue(caller.email);
  if (!callerSub && !callerEmail) return [];

  return items.filter((item) => {
    const recSub = normalizeIdentityValue(item.ownerSub);
    const recEmail = normalizeIdentityValue(item.ownerEmail);
    const fromEmail = normalizeIdentityValue(item.from);
    const toEmail = normalizeIdentityValue(item.to);

    if (recSub && callerSub && recSub === callerSub) return true;
    if (recEmail && callerEmail && recEmail === callerEmail) return true;
    if (callerEmail && (fromEmail === callerEmail || toEmail === callerEmail)) return true;
    return false;
  });
}

/**
 * Deduplicates shortlinks by slug while preserving most recent entry first.
 */
export function mergeUniqueShortlinks<T extends { slug: string; created_at?: string }>(
  primary: T[],
  secondary: T[]
): T[] {
  const seen = new Set<string>();
  const merged: T[] = [];
  for (const item of [...primary, ...secondary]) {
    const key = String(item.slug || '').trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged.sort((a, b) =>
    String(b.created_at || '').localeCompare(String(a.created_at || ''))
  );
}
