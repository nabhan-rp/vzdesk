/**
 * Cursor-safe autosave & remote-sync reconciliation helpers.
 * Prevents stale server PUT acknowledgements or delayed WebSocket broadcasts from
 * overwriting in-progress local keystrokes (which causes cursor jumping in controlled inputs).
 */

import type { DeskDocument } from '../types/desk';
import { mergeFormResponseLists } from './storageTiering';

/**
 * Merges a server save acknowledgement back into the local document state.
 * - If the user has continued typing since the save started (`latestLocalSeq > sentSeq`),
 *   NEVER clobber local editable content (`markdown`, `title`, `sheetData`, etc.).
 *   Only adopt authoritative server metadata (`version`, `updatedAt`, `activityLog`, `publicSlug`)
 *   and append-only `formData.responses` submitted by respondents.
 * - If no newer local edits occurred (`latestLocalSeq === sentSeq`), preserve the local
 *   object's content references while updating server metadata and merging server `formData.responses`
 *   so controlled textareas do not lose cursor selection.
 */
export function mergeServerSaveAck(
  currentLocal: DeskDocument,
  serverAck: DeskDocument,
  sentSeq: number,
  latestLocalSeq: number
): DeskDocument {
  if (currentLocal.id !== serverAck.id) return currentLocal;

  const nextVersion = Math.max(currentLocal.version || 1, serverAck.version || 1);
  const nextUpdatedAt = serverAck.updatedAt || currentLocal.updatedAt;
  const nextActivityLog =
    Array.isArray(serverAck.activityLog) && serverAck.activityLog.length >= (currentLocal.activityLog?.length || 0)
      ? serverAck.activityLog
      : currentLocal.activityLog;

  const mergedFormData =
    currentLocal.type === 'forms' &&
    currentLocal.formData &&
    serverAck.formData &&
    Array.isArray(serverAck.formData.responses) &&
    serverAck.formData.responses.length > 0
      ? {
          ...currentLocal.formData,
          responses: mergeFormResponseLists(
            serverAck.formData.responses,
            currentLocal.formData.responses
          ),
        }
      : currentLocal.formData;

  if (latestLocalSeq > sentSeq) {
    // User typed more characters while PUT was in flight: keep local content intact,
    // while adopting any append-only respondent submissions returned by the server!
    return {
      ...currentLocal,
      version: nextVersion,
      updatedAt: nextUpdatedAt,
      activityLog: nextActivityLog,
      formData: mergedFormData,
    };
  }

  // No newer local edits, still preserve local editable fields so caret position never resets
  return {
    ...currentLocal,
    version: nextVersion,
    updatedAt: nextUpdatedAt,
    activityLog: nextActivityLog,
    formData: mergedFormData,
    sharing: serverAck.sharing ?? currentLocal.sharing,
    starred: serverAck.starred ?? currentLocal.starred,
    folder: serverAck.folder ?? currentLocal.folder,
  };
}

export interface RemoteSyncGuardInput {
  isActiveDocument: boolean;
  hasPendingLocalEdits: boolean;
  isSaveInFlight: boolean;
  msSinceLastLocalEdit: number;
  incomingVersion: number;
  localVersion: number;
  cooldownMs?: number;
}

/**
 * Decides whether an incoming Durable Object / BroadcastChannel remote sync payload
 * is safe to apply to the currently open document without disrupting typing.
 */
export function shouldApplyRemoteSync(input: RemoteSyncGuardInput): boolean {
  const cooldownMs = input.cooldownMs ?? 1800;
  if (!input.isActiveDocument) return true;
  if (input.hasPendingLocalEdits || input.isSaveInFlight) return false;
  if (input.msSinceLastLocalEdit < cooldownMs) return false;
  if (input.incomingVersion < input.localVersion) return false;
  return true;
}

export const DRAFT_STORAGE_PREFIX = 'vz_desk_draft_v1:';

let currentDraftUserScope = 'default';

export function setDraftUserScope(userScope?: string | null): string {
  const cleaned = String(userScope ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9@._|-]/g, '_');
  currentDraftUserScope = cleaned || 'default';
  return currentDraftUserScope;
}

export function serializeDraftKey(docId: string, userScope = currentDraftUserScope): string {
  const scope =
    String(userScope ?? 'default')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9@._|-]/g, '_') || 'default';
  return scope === 'default'
    ? `${DRAFT_STORAGE_PREFIX}${docId}`
    : `${DRAFT_STORAGE_PREFIX}${scope}:${docId}`;
}

export interface LocalDraftPayload {
  docId: string;
  savedAt: string;
  patch: Partial<DeskDocument>;
}

/**
 * Checks whether a locally recovered crash/refresh draft is newer than the server document.
 */
export function isDraftNewerThanDoc(draft: LocalDraftPayload | null, doc: DeskDocument): boolean {
  if (!draft || draft.docId !== doc.id || !draft.savedAt) return false;
  const draftTime = Date.parse(draft.savedAt);
  const docTime = Date.parse(doc.updatedAt || '');
  if (!Number.isFinite(draftTime)) return false;
  if (!Number.isFinite(docTime)) return true;
  return draftTime > docTime + 500;
}
