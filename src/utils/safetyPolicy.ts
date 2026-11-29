import type { DeskDocument, PlatformBanRecord, UserBlockRecord } from '../types/desk';
import { isValidEmailFormat, normalizeSsoEmail } from './hybridRouter';

export const MAX_BLOCKED_USERS_PER_ACCOUNT = 250;

/**
 * Normalizes an SSO email used in block & ban records.
 */
export function normalizeSafetyEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return normalizeSsoEmail(raw);
}

/**
 * Sanitizes free-text moderation/block reasons (strips control chars, bounds length).
 */
export function sanitizeSafetyReason(raw: unknown, maxLen = 240): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Validates a personal block request: valid email format, never self-blocking.
 */
export function validateUserBlockRequest(params: {
  blockerEmail?: string;
  blockedEmail: unknown;
  blockedName?: unknown;
  reason?: unknown;
}):
  | {
      ok: true;
      blockedEmail: string;
      blockedName?: string;
      reason?: string;
    }
  | { ok: false; error: string } {
  const blockedEmail = normalizeSafetyEmail(params.blockedEmail);
  if (!blockedEmail || !isValidEmailFormat(blockedEmail)) {
    return { ok: false, error: 'Alamat email SSO yang ingin diblokir tidak valid.' };
  }
  const blockerEmail = normalizeSafetyEmail(params.blockerEmail);
  if (blockerEmail && blockerEmail === blockedEmail) {
    return { ok: false, error: 'Anda tidak dapat memblokir akun SSO Anda sendiri.' };
  }
  const blockedName = sanitizeSafetyReason(params.blockedName, 80) || undefined;
  const reason = sanitizeSafetyReason(params.reason, 240) || undefined;
  return { ok: true, blockedEmail, blockedName, reason };
}

/**
 * Builds a lowercase lookup Set of emails blocked by a user.
 */
export function buildBlockedEmailSet(blocks: UserBlockRecord[]): Set<string> {
  const out = new Set<string>();
  for (const b of blocks) {
    const clean = normalizeSafetyEmail(b.blockedEmail);
    if (clean) out.add(clean);
  }
  return out;
}

/**
 * Checks if a sender/owner email is in the user's blocked Set.
 */
export function isEmailBlocked(
  email: string | undefined | null,
  blockedSet?: Set<string> | null
): boolean {
  if (!blockedSet || blockedSet.size === 0) return false;
  const clean = normalizeSafetyEmail(email);
  return Boolean(clean && blockedSet.has(clean));
}

/**
 * Filters out shared documents owned by users whom the caller has blocked.
 * Always preserves documents owned by the caller themselves.
 */
export function filterDocumentsForBlocker(
  docs: DeskDocument[],
  caller: { sub?: string; email?: string },
  blockedSet: Set<string>
): DeskDocument[] {
  if (blockedSet.size === 0) return docs;
  const callerEmail = normalizeSafetyEmail(caller.email);
  return docs.filter((doc) => {
    const isOwn =
      (Boolean(caller.sub) && doc.ownerSub === caller.sub) ||
      (Boolean(callerEmail) && normalizeSafetyEmail(doc.ownerEmail) === callerEmail);
    if (isOwn) return true;
    return !isEmailBlocked(doc.ownerEmail, blockedSet);
  });
}

/**
 * Given a list of target recipient emails that a sender wants to share a document or bucket with,
 * returns any recipient emails who have actively blocked the sender (enforcing full block rejection).
 */
export function findRecipientsWhoBlockedSender(
  recipientEmails: string[],
  senderEmail: string | undefined,
  allBlocks: UserBlockRecord[]
): string[] {
  const cleanSender = normalizeSafetyEmail(senderEmail);
  if (!cleanSender || recipientEmails.length === 0 || allBlocks.length === 0) return [];
  const recipientSet = new Set(
    recipientEmails.map((e) => normalizeSafetyEmail(e)).filter(Boolean)
  );
  const blockingRecipients: string[] = [];
  for (const b of allBlocks) {
    const blocker = normalizeSafetyEmail(b.blockerEmail);
    const blocked = normalizeSafetyEmail(b.blockedEmail);
    if (blocked === cleanSender && recipientSet.has(blocker)) {
      if (!blockingRecipients.includes(blocker)) {
        blockingRecipients.push(blocker);
      }
    }
  }
  return blockingRecipients;
}

/**
 * Checks whether a recipient/owner has blocked a given caller email.
 */
export function hasUserBlockedCaller(
  ownerEmail: string | undefined,
  callerEmail: string | undefined,
  allBlocks: UserBlockRecord[]
): boolean {
  const cleanOwner = normalizeSafetyEmail(ownerEmail);
  const cleanCaller = normalizeSafetyEmail(callerEmail);
  if (!cleanOwner || !cleanCaller || cleanOwner === cleanCaller) return false;
  return allBlocks.some(
    (b) =>
      normalizeSafetyEmail(b.blockerEmail) === cleanOwner &&
      normalizeSafetyEmail(b.blockedEmail) === cleanCaller
  );
}

/**
 * Returns the matching PlatformBanRecord if a caller's SSO email or sub is globally banned.
 */
export function findActivePlatformBan(
  caller: { sub?: string; email?: string },
  bans: PlatformBanRecord[]
): PlatformBanRecord | null {
  const cleanEmail = normalizeSafetyEmail(caller.email);
  const cleanSub = (caller.sub || '').trim();
  if (!cleanEmail && !cleanSub) return null;
  for (const ban of bans) {
    if (cleanEmail && normalizeSafetyEmail(ban.bannedEmail) === cleanEmail) return ban;
    if (cleanSub && ban.bannedSub && ban.bannedSub === cleanSub) return ban;
  }
  return null;
}

/**
 * Checks whether a document has been taken down by owner moderation.
 */
export function isDocumentTakenDown(doc: DeskDocument | null | undefined): boolean {
  return Boolean(doc?.moderation && doc.moderation.status === 'taken_down');
}
