import type { FormField, FormSettingsConfig } from '../types/desk';
import { isAnswerableFormField } from './formEngine';

export interface FormDraftSnapshot {
  values: Record<string, string>;
  otherInputs: Record<string, string>;
  respondentEmail: string;
  pageIdx: number;
  chatDraftText?: string;
  updatedAt: number;
}

const LOCAL_STORAGE_PREFIX = 'vz_form_draft_v1:';
const IDB_DB_NAME = 'vzdesk_form_drafts_db';
const IDB_STORE_NAME = 'drafts';
const MAX_FIELD_VALUE_LENGTH = 20_000;
const MAX_FIELDS_IN_DRAFT = 250;

export function isFieldAutoSavable(
  field: Pick<FormField, 'type' | 'allowAutoSave'>,
  settings: Pick<FormSettingsConfig, 'allowSaveDraft'>
): boolean {
  if (!settings.allowSaveDraft) return false;
  if (field.allowAutoSave === false) return false;
  return isAnswerableFormField(field as FormField);
}

/**
 * Strips any answer belonging to a question where auto-save is disabled
 * (or strips everything when the form-level allowSaveDraft setting is OFF).
 */
export function filterAutoSavableDraftPayload(
  fields: FormField[],
  settings: Pick<FormSettingsConfig, 'allowSaveDraft' | 'collectEmail'>,
  draft: Partial<FormDraftSnapshot>
): FormDraftSnapshot {
  const now = typeof draft.updatedAt === 'number' && Number.isFinite(draft.updatedAt)
    ? draft.updatedAt
    : Date.now();

  if (!settings.allowSaveDraft) {
    return {
      values: {},
      otherInputs: {},
      respondentEmail: '',
      pageIdx: 0,
      chatDraftText: '',
      updatedAt: now,
    };
  }

  const allowedIds = new Set<string>();
  for (const field of fields) {
    if (isFieldAutoSavable(field, settings)) {
      allowedIds.add(field.id);
    }
  }

  const cleanValues: Record<string, string> = {};
  if (draft.values && typeof draft.values === 'object') {
    let count = 0;
    for (const [k, v] of Object.entries(draft.values)) {
      if (count >= MAX_FIELDS_IN_DRAFT) break;
      if (!allowedIds.has(k) || typeof v !== 'string') continue;
      if (v.length > 0) {
        cleanValues[k] = v.slice(0, MAX_FIELD_VALUE_LENGTH);
        count += 1;
      }
    }
  }

  const cleanOtherInputs: Record<string, string> = {};
  if (draft.otherInputs && typeof draft.otherInputs === 'object') {
    let count = 0;
    for (const [k, v] of Object.entries(draft.otherInputs)) {
      if (count >= MAX_FIELDS_IN_DRAFT) break;
      if (!allowedIds.has(k) || typeof v !== 'string') continue;
      if (v.length > 0) {
        cleanOtherInputs[k] = v.slice(0, 1000);
        count += 1;
      }
    }
  }

  const cleanEmail =
    settings.collectEmail && typeof draft.respondentEmail === 'string'
      ? draft.respondentEmail.slice(0, 254)
      : '';

  const cleanPageIdx =
    typeof draft.pageIdx === 'number' && Number.isFinite(draft.pageIdx)
      ? Math.max(0, Math.floor(draft.pageIdx))
      : 0;

  const cleanChatDraftText =
    typeof draft.chatDraftText === 'string' ? draft.chatDraftText.slice(0, 4000) : '';

  return {
    values: cleanValues,
    otherInputs: cleanOtherInputs,
    respondentEmail: cleanEmail,
    pageIdx: cleanPageIdx,
    chatDraftText: cleanChatDraftText,
    updatedAt: now,
  };
}

export function hasMeaningfulFormDraft(draft: FormDraftSnapshot | null | undefined): boolean {
  if (!draft) return false;
  if (Object.values(draft.values || {}).some((v) => typeof v === 'string' && v.trim().length > 0)) {
    return true;
  }
  if (
    Object.values(draft.otherInputs || {}).some((v) => typeof v === 'string' && v.trim().length > 0)
  ) {
    return true;
  }
  if (typeof draft.respondentEmail === 'string' && draft.respondentEmail.trim().length > 0) {
    return true;
  }
  if (typeof draft.chatDraftText === 'string' && draft.chatDraftText.trim().length > 0) {
    return true;
  }
  return false;
}

export function mergeFormDraftSnapshots(
  localDraft: FormDraftSnapshot | null,
  cloudDraft: FormDraftSnapshot | null
): { draft: FormDraftSnapshot | null; source: 'cloud' | 'local' | 'none' } {
  const localValid = hasMeaningfulFormDraft(localDraft) ? localDraft : null;
  const cloudValid = hasMeaningfulFormDraft(cloudDraft) ? cloudDraft : null;

  if (!localValid && !cloudValid) return { draft: null, source: 'none' };
  if (cloudValid && !localValid) return { draft: cloudValid, source: 'cloud' };
  if (localValid && !cloudValid) return { draft: localValid, source: 'local' };

  if ((cloudValid!.updatedAt || 0) >= (localValid!.updatedAt || 0)) {
    return { draft: cloudValid!, source: 'cloud' };
  }
  return { draft: localValid!, source: 'local' };
}

function openDraftIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window) || !window.indexedDB) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readIdbDraft(key: string): Promise<FormDraftSnapshot | null> {
  const db = await openDraftIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const req = tx.objectStore(IDB_STORE_NAME).get(key);
      req.onsuccess = () => {
        const val = req.result as FormDraftSnapshot | undefined;
        resolve(val && typeof val === 'object' ? val : null);
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function writeIdbDraft(key: string, draft: FormDraftSnapshot): Promise<void> {
  const db = await openDraftIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).put(draft, key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function deleteIdbDraft(key: string): Promise<void> {
  const db = await openDraftIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

function readLocalStorageDraft(key: string): FormDraftSnapshot | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(`${LOCAL_STORAGE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FormDraftSnapshot;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export async function loadFormDraftLocal(draftKey: string): Promise<FormDraftSnapshot | null> {
  const lsDraft = readLocalStorageDraft(draftKey);
  const idbDraft = await readIdbDraft(draftKey);
  const merged = mergeFormDraftSnapshots(lsDraft, idbDraft);
  return merged.draft;
}

export async function saveFormDraftLocal(
  draftKey: string,
  draft: FormDraftSnapshot
): Promise<void> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(`${LOCAL_STORAGE_PREFIX}${draftKey}`, JSON.stringify(draft));
    }
  } catch {
    // Fallback to IndexedDB when localStorage quota is full
  }
  await writeIdbDraft(draftKey, draft);
}

export async function clearFormDraftLocal(draftKey: string): Promise<void> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(`${LOCAL_STORAGE_PREFIX}${draftKey}`);
    }
  } catch {
    // Ignore
  }
  await deleteIdbDraft(draftKey);
}

export async function fetchFormDraftCloud(
  docId: string,
  bearerToken: string
): Promise<FormDraftSnapshot | null> {
  if (!docId || !bearerToken) return null;
  try {
    const res = await fetch(`/api/forms/${encodeURIComponent(docId)}/draft`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { draft?: FormDraftSnapshot | null };
    return data.draft && typeof data.draft === 'object' ? data.draft : null;
  } catch {
    return null;
  }
}

export async function saveFormDraftCloud(
  docId: string,
  draft: FormDraftSnapshot,
  bearerToken: string
): Promise<boolean> {
  if (!docId || !bearerToken) return false;
  try {
    const res = await fetch(`/api/forms/${encodeURIComponent(docId)}/draft`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify({ draft }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function clearFormDraftCloud(
  docId: string,
  bearerToken: string
): Promise<boolean> {
  if (!docId || !bearerToken) return false;
  try {
    const res = await fetch(`/api/forms/${encodeURIComponent(docId)}/draft`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${bearerToken}`,
      },
    });
    return res.ok;
  } catch {
    return false;
  }
}
