import type {
  ActivityActionType,
  DeskDocument,
  DocumentActivityEntry,
  SharePolicy,
} from '../types/desk';

export const MAX_ACTIVITY_LOG_ENTRIES = 120;
export const EDIT_COALESCE_WINDOW_MS = 150_000;

export interface ActivityActor {
  name?: string;
  email?: string;
  color?: string;
}

export function normalizeActivityActor(
  actor: ActivityActor | undefined,
  fallbackDoc?: Pick<DeskDocument, 'ownerName' | 'ownerEmail'>
): { actorName: string; actorEmail?: string; actorColor: string } {
  const name =
    typeof actor?.name === 'string' && actor.name.trim()
      ? actor.name.trim().slice(0, 60)
      : fallbackDoc?.ownerName || 'Tim VZ Desk';
  const email =
    typeof actor?.email === 'string' && actor.email.trim()
      ? actor.email.trim().slice(0, 120)
      : fallbackDoc?.ownerEmail;
  const color =
    typeof actor?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(actor.color.trim())
      ? actor.color.trim()
      : '#2563EB';
  return { actorName: name, actorEmail: email, actorColor: color };
}

export function createActivityId(nowMs = Date.now()): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `act_${nowMs.toString(36)}_${rand}`;
}

/**
 * Append a new activity entry to a newest-first activity log.
 * Continuous content edits by the same actor within EDIT_COALESCE_WINDOW_MS are coalesced
 * into the most recent `edited` entry to keep timelines scannable without losing distinct milestones.
 */
export function appendActivityEntry(
  existingLog: DocumentActivityEntry[] | undefined,
  entry: DocumentActivityEntry,
  options: { coalesceEdits?: boolean; coalesceWindowMs?: number } = {}
): DocumentActivityEntry[] {
  const list = Array.isArray(existingLog) ? [...existingLog] : [];
  const coalesceEdits = options.coalesceEdits ?? true;
  const windowMs = options.coalesceWindowMs ?? EDIT_COALESCE_WINDOW_MS;

  if (coalesceEdits && entry.action === 'edited' && list.length > 0) {
    const latest = list[0];
    const sameActor =
      latest.action === 'edited' &&
      latest.actorName === entry.actorName &&
      (latest.actorEmail || '') === (entry.actorEmail || '');
    const latestTs = Date.parse(latest.timestamp);
    const nextTs = Date.parse(entry.timestamp);
    const withinWindow =
      Number.isFinite(latestTs) &&
      Number.isFinite(nextTs) &&
      Math.abs(nextTs - latestTs) <= windowMs;

    if (sameActor && withinWindow) {
      list[0] = {
        ...latest,
        summary: entry.summary,
        detail: entry.detail ?? latest.detail,
        version: entry.version,
        timestamp: entry.timestamp,
      };
      return list.slice(0, MAX_ACTIVITY_LOG_ENTRIES);
    }
  }

  return [entry, ...list].slice(0, MAX_ACTIVITY_LOG_ENTRIES);
}

/**
 * Ensure any document (including seeded/legacy docs) has a clean baseline activity history.
 */
export function ensureInitialActivityLog(doc: DeskDocument): DocumentActivityEntry[] {
  if (Array.isArray(doc.activityLog) && doc.activityLog.length > 0) {
    return doc.activityLog.slice(0, MAX_ACTIVITY_LOG_ENTRIES);
  }

  const baseEntries: DocumentActivityEntry[] = [];
  const createdTs = doc.createdAt || doc.updatedAt || new Date().toISOString();

  if (doc.sharing?.visibility === 'published' && doc.sharing.publish?.slug) {
    baseEntries.push({
      id: `act_init_pub_${doc.id.slice(0, 8)}`,
      action: 'sharing',
      summary: `Published to view.vz.gay/${doc.sharing.publish.slug}`,
      detail: 'Visibility set to published (SEO indexed)',
      actorName: doc.ownerName || 'Tim VZ Desk',
      actorEmail: doc.ownerEmail,
      actorColor: '#16A34A',
      version: Math.max(1, doc.version),
      timestamp: doc.sharing.publish.publishedAt || doc.updatedAt || createdTs,
    });
  }

  if (doc.version > 1 && doc.updatedAt && doc.updatedAt !== createdTs) {
    baseEntries.push({
      id: `act_init_upd_${doc.id.slice(0, 8)}`,
      action: 'edited',
      summary: `Updated ${doc.type} content`,
      actorName: doc.ownerName || 'Tim VZ Desk',
      actorEmail: doc.ownerEmail,
      actorColor: '#2563EB',
      version: doc.version,
      timestamp: doc.updatedAt,
    });
  }

  baseEntries.push({
    id: `act_init_crt_${doc.id.slice(0, 8)}`,
    action: 'created',
    summary: `Created "${doc.title}"`,
    detail: `Folder: ${doc.folder}`,
    actorName: doc.ownerName || 'Tim VZ Desk',
    actorEmail: doc.ownerEmail,
    actorColor: '#2563EB',
    version: 1,
    timestamp: createdTs,
  });

  // Sort newest-first
  baseEntries.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  return baseEntries;
}

/**
 * Inspect a DeskDocument patch to produce a human-readable activity category & summary.
 */
export function describeDocumentPatchActivity(
  existing: DeskDocument,
  patch: Partial<DeskDocument>
): { action: ActivityActionType; summary: string; detail?: string } {
  const nextTitle =
    typeof patch.title === 'string' && patch.title.trim()
      ? patch.title.trim().slice(0, 140)
      : existing.title;

  if (typeof patch.title === 'string' && nextTitle !== existing.title) {
    return {
      action: 'renamed',
      summary: `Renamed document to "${nextTitle}"`,
      detail: `Previous title: "${existing.title}"`,
    };
  }

  if (typeof patch.folder === 'string' && patch.folder.trim() && patch.folder.trim() !== existing.folder) {
    return {
      action: 'edited',
      summary: `Moved to folder "${patch.folder.trim()}"`,
      detail: `Previous folder: "${existing.folder}"`,
    };
  }

  if (typeof patch.starred === 'boolean' && patch.starred !== existing.starred) {
    return {
      action: 'edited',
      summary: patch.starred ? 'Starred document' : 'Removed star from document',
    };
  }

  if (typeof patch.docContent === 'string') {
    const words = patch.docContent.trim() ? patch.docContent.trim().split(/\s+/).length : 0;
    return {
      action: 'edited',
      summary: 'Edited document content',
      detail: `${words} words`,
    };
  }

  if (patch.sheetData) {
    const cellCount = Object.keys(patch.sheetData.cells || {}).length;
    return {
      action: 'edited',
      summary: 'Updated spreadsheet cells',
      detail: `${cellCount} populated cells`,
    };
  }

  if (patch.presentationData) {
    const slideCount = Math.max(
      1,
      (patch.presentationData.markdown || '').split(/\n---\n/).length
    );
    return {
      action: 'edited',
      summary: 'Updated presentation slides',
      detail: `${slideCount} slides · ${patch.presentationData.theme} theme`,
    };
  }

  if (patch.flowchartData) {
    return {
      action: 'edited',
      summary: 'Updated flowchart diagram',
      detail: `${patch.flowchartData.nodes.length} nodes · ${patch.flowchartData.edges.length} edges`,
    };
  }

  if (patch.formData) {
    return {
      action: 'edited',
      summary: 'Updated form structure',
      detail: `${patch.formData.fields.length} fields · ${patch.formData.responses.length} responses`,
    };
  }

  if (patch.diaryData) {
    return {
      action: 'edited',
      summary: 'Updated diary entries',
      detail: `${patch.diaryData.entries.length} entries`,
    };
  }

  if (patch.pressData) {
    return {
      action: 'edited',
      summary: 'Updated press publication layout',
      detail: `${patch.pressData.sections.length} sections · ${patch.pressData.columns} cols`,
    };
  }

  if (patch.drawData) {
    return {
      action: 'edited',
      summary: 'Updated vector canvas',
      detail: `${patch.drawData.shapes.length} shapes`,
    };
  }

  if (patch.craftData) {
    return {
      action: 'edited',
      summary: 'Updated 3D Craft scene',
      detail: `${patch.craftData.primitives.length} objects`,
    };
  }

  if (patch.designData) {
    return {
      action: 'edited',
      summary: 'Updated graphic design layers',
      detail: `${patch.designData.layers.length} layers`,
    };
  }

  if (patch.motionData) {
    return {
      action: 'edited',
      summary: 'Updated motion timeline',
      detail: `${patch.motionData.tracks.length} tracks · ${patch.motionData.durationSec}s`,
    };
  }

  if (patch.mathData) {
    return {
      action: 'edited',
      summary: 'Updated math expressions',
      detail: `${patch.mathData.blocks.length} blocks`,
    };
  }

  if (patch.ekonometricsData) {
    return {
      action: 'edited',
      summary: 'Updated econometrics dataset',
      detail: `${patch.ekonometricsData.rows.length} observations`,
    };
  }

  if (patch.metricsData) {
    return {
      action: 'edited',
      summary: 'Updated analytics dashboard',
      detail: `Period: ${patch.metricsData.period}`,
    };
  }

  if (patch.chatData) {
    const totalMsgs = patch.chatData.channels.reduce((acc, c) => acc + c.messages.length, 0);
    return {
      action: 'edited',
      summary: 'Posted in VZ Chat channels',
      detail: `${totalMsgs} messages across ${patch.chatData.channels.length} channels`,
    };
  }

  if (patch.groupsData) {
    return {
      action: 'edited',
      summary: 'Updated VZ Groups ACL',
      detail: `${patch.groupsData.groups.length} groups`,
    };
  }

  if (patch.contactsData) {
    return {
      action: 'edited',
      summary: 'Updated VZ Contacts directory',
      detail: `${patch.contactsData.contacts.length} contacts`,
    };
  }

  return {
    action: 'edited',
    summary: `Updated ${existing.type} file`,
  };
}

/**
 * Describe a sharing policy change for the activity log.
 */
export function describeSharingActivity(
  previous: SharePolicy,
  next: SharePolicy
): { summary: string; detail?: string } {
  if (next.visibility === 'published' && next.publish?.slug) {
    if (previous.visibility !== 'published') {
      return {
        summary: `Published to view.vz.gay/${next.publish.slug}`,
        detail: `Visibility: ${previous.visibility} → published`,
      };
    }
    return {
      summary: `Updated publication settings (view.vz.gay/${next.publish.slug})`,
      detail: `Category: ${next.publish.category}`,
    };
  }

  if (previous.visibility !== next.visibility) {
    return {
      summary: `Changed visibility to ${next.visibility}`,
      detail: `Previous visibility: ${previous.visibility}`,
    };
  }

  const emailDelta = next.allowedEmails.length - previous.allowedEmails.length;
  const groupDelta = next.allowedGroupIds.length - previous.allowedGroupIds.length;
  if (emailDelta !== 0 || groupDelta !== 0) {
    return {
      summary: 'Updated collaborator access list',
      detail: `${next.allowedEmails.length} SSO emails · ${next.allowedGroupIds.length} groups`,
    };
  }

  return {
    summary: 'Updated sharing & access policy',
    detail: `Visibility: ${next.visibility}`,
  };
}

/**
 * Strip private activity history and sensitive fields before serving public UGC or unlisted views.
 */
export function stripPrivateActivityForPublic(doc: DeskDocument): DeskDocument {
  return {
    ...doc,
    activityLog: undefined,
    ownerEmail: '',
    ownerSub: undefined,
    sharing: {
      ...doc.sharing,
      allowedEmails: [],
      allowedGroupIds: [],
      unlistedToken: '',
    },
  };
}
