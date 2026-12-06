import type {
  ChatChannelPermission,
  ChatChannelSharePolicy,
  ChatData,
  DeskDocument,
  SharePolicy,
  ShareRole,
  TeamGroup,
} from '../types/desk';
import JSZip from 'jszip';
import { isValidEmailFormat, normalizeSsoEmail } from './hybridRouter';
import { buildVzNativePackage } from './vzFileEcosystem';
import { slugifyFilename } from './download';
import {
  getChatRbacPolicy,
  normalizeChatRbacPolicy,
  resolveUserChatRole,
} from './chatNotificationEngine';

/**
 * Resolves the effective ShareRole for an unlisted (non-account / public no-index) link.
 * Maintains 100% backward compatibility with legacy boolean `unlistedCanEdit`.
 */
export function resolveUnlistedRole(sharing: SharePolicy | undefined | null): ShareRole {
  if (!sharing) return 'viewer';
  if (
    sharing.unlistedRole === 'viewer' ||
    sharing.unlistedRole === 'commenter' ||
    sharing.unlistedRole === 'editor'
  ) {
    return sharing.unlistedRole;
  }
  return sharing.unlistedCanEdit ? 'editor' : 'viewer';
}

export function normalizeChannelShares(
  raw: Record<string, ChatChannelSharePolicy> | undefined | null
): Record<string, ChatChannelSharePolicy> {
  if (!raw || typeof raw !== 'object') return {};
  const clean: Record<string, ChatChannelSharePolicy> = {};
  for (const [channelId, policy] of Object.entries(raw)) {
    if (!channelId || !policy || typeof policy !== 'object') continue;
    const seen = new Set<string>();
    const allowedEmails: ChatChannelSharePolicy['allowedEmails'] = [];
    for (const grant of Array.isArray(policy.allowedEmails) ? policy.allowedEmails : []) {
      const normalized = normalizeSsoEmail(grant?.email || '');
      if (!isValidEmailFormat(normalized) || seen.has(normalized)) continue;
      seen.add(normalized);
      allowedEmails.push({
        email: normalized,
        role: grant.role === 'post' ? 'post' : 'read',
        addedAt: typeof grant.addedAt === 'string' ? grant.addedAt : new Date().toISOString(),
        canShareChannel: Boolean(grant.canShareChannel),
      });
    }
    clean[channelId] = {
      channelId,
      shareToken:
        typeof policy.shareToken === 'string' && /^[a-zA-Z0-9_-]{8,96}$/.test(policy.shareToken)
          ? policy.shareToken
          : undefined,
      linkEnabled: Boolean(policy.linkEnabled),
      linkRole: policy.linkRole === 'post' ? 'post' : 'read',
      allowedEmails,
    };
  }
  return clean;
}

export interface ChatAccessResolution {
  hasRoomAccess: boolean;
  isFullRoomAccess: boolean;
  canManageRoomSharing: boolean;
  canShareChannels: boolean;
  allowedChannelIds: string[];
  channelRoles: Record<string, ChatChannelPermission>;
  matchedViaTokenChannelId?: string;
}

/**
 * Resolves exact VZ Chat access (full room vs channel-scoped) for a caller.
 * Enforces server-side isolation so channel-only recipients NEVER see other channels.
 */
export function resolveChatAccessForCaller(
  doc: DeskDocument,
  options: {
    isOwner: boolean;
    callerEmail?: string;
    hasFullRoomViaGroupOrBucket?: boolean;
    roomGroupRole?: ShareRole;
    channelShareToken?: string;
  }
): ChatAccessResolution {
  const allChannels = doc.chatData?.channels || [];
  const allChannelIds = allChannels.map((c) => c.id);
  const channelShares = normalizeChannelShares(doc.sharing?.channelShares);

  // 1. Owner always has full room access & management rights
  if (options.isOwner) {
    const roles: Record<string, ChatChannelPermission> = {};
    for (const cid of allChannelIds) roles[cid] = 'post';
    return {
      hasRoomAccess: true,
      isFullRoomAccess: true,
      canManageRoomSharing: true,
      canShareChannels: true,
      allowedChannelIds: allChannelIds,
      channelRoles: roles,
    };
  }

  const normalizedEmail = normalizeSsoEmail(options.callerEmail || '');

  // 2. Room-wide SSO email grant
  const roomEmailGrant = normalizedEmail
    ? (doc.sharing?.allowedEmails || []).find(
        (g) => normalizeSsoEmail(g.email) === normalizedEmail
      )
    : undefined;

  if (roomEmailGrant) {
    const canPost = roomEmailGrant.role === 'editor' || roomEmailGrant.role === 'commenter';
    const roles: Record<string, ChatChannelPermission> = {};
    for (const cid of allChannelIds) roles[cid] = canPost ? 'post' : 'read';
    return {
      hasRoomAccess: true,
      isFullRoomAccess: true,
      canManageRoomSharing: false,
      canShareChannels: Boolean(roomEmailGrant.canShareChannel || roomEmailGrant.role === 'editor'),
      allowedChannelIds: allChannelIds,
      channelRoles: roles,
    };
  }

  // 3. Room-wide Group / Shared Bucket access
  if (options.hasFullRoomViaGroupOrBucket) {
    const canPost =
      options.roomGroupRole === 'editor' || options.roomGroupRole === 'commenter';
    const roles: Record<string, ChatChannelPermission> = {};
    for (const cid of allChannelIds) roles[cid] = canPost ? 'post' : 'read';
    return {
      hasRoomAccess: true,
      isFullRoomAccess: true,
      canManageRoomSharing: false,
      canShareChannels: options.roomGroupRole === 'editor',
      allowedChannelIds: allChannelIds,
      channelRoles: roles,
    };
  }

  // 4. Channel-scoped SSO email grants and/or direct per-channel share token
  const allowedSet = new Set<string>();
  const channelRoles: Record<string, ChatChannelPermission> = {};
  let canShareChannels = false;
  let matchedViaTokenChannelId: string | undefined;

  for (const ch of allChannels) {
    const policy = channelShares[ch.id];
    if (!policy) continue;

    if (normalizedEmail) {
      const emailGrant = policy.allowedEmails.find(
        (g) => normalizeSsoEmail(g.email) === normalizedEmail
      );
      if (emailGrant) {
        allowedSet.add(ch.id);
        channelRoles[ch.id] = emailGrant.role;
        if (emailGrant.canShareChannel) canShareChannels = true;
      }
    }

    if (
      options.channelShareToken &&
      policy.linkEnabled &&
      policy.shareToken &&
      policy.shareToken === options.channelShareToken
    ) {
      allowedSet.add(ch.id);
      matchedViaTokenChannelId = ch.id;
      const existingRole = channelRoles[ch.id];
      const linkRole: ChatChannelPermission = policy.linkRole === 'post' ? 'post' : 'read';
      channelRoles[ch.id] = existingRole === 'post' || linkRole === 'post' ? 'post' : 'read';
    }
  }

  const allowedChannelIds = allChannelIds.filter((cid) => allowedSet.has(cid));
  return {
    hasRoomAccess: allowedChannelIds.length > 0,
    isFullRoomAccess: false,
    canManageRoomSharing: false,
    canShareChannels,
    allowedChannelIds,
    channelRoles,
    matchedViaTokenChannelId,
  };
}

/**
 * Strips all non-shared channels AND hidden channel sharing policies from a VZ Chat document
 * before sending it over HTTP or WebSocket to a channel-restricted recipient.
 */
export function filterChatDocForCaller(
  doc: DeskDocument,
  access: ChatAccessResolution
): DeskDocument {
  if (doc.type !== 'chat' || !doc.chatData) return doc;
  if (access.isFullRoomAccess) {
    return {
      ...doc,
      chatData: {
        ...doc.chatData,
        scopedAccess: {
          isChannelRestricted: false,
          allowedChannelIds: access.allowedChannelIds,
          channelRoles: access.channelRoles,
          canShareChannels: access.canShareChannels,
        },
      },
    };
  }

  const allowedSet = new Set(access.allowedChannelIds);
  const filteredChannels = doc.chatData.channels.filter((ch) => allowedSet.has(ch.id));
  const filteredChannelShares: Record<string, ChatChannelSharePolicy> = {};
  if (doc.sharing?.channelShares) {
    for (const [cid, policy] of Object.entries(doc.sharing.channelShares)) {
      if (allowedSet.has(cid)) {
        filteredChannelShares[cid] = policy;
      }
    }
  }

  const filteredRbacPolicy = doc.chatData.rbacPolicy
    ? (() => {
        const norm = getChatRbacPolicy(doc.chatData);
        const scopedChannelAdmins: Record<string, string[]> = {};
        const scopedChannelMass: typeof norm.channelMassMentionPolicy = {};
        for (const cid of access.allowedChannelIds) {
          if (norm.channelAdminEmailsByChannel[cid]) {
            scopedChannelAdmins[cid] = norm.channelAdminEmailsByChannel[cid];
          }
          if (norm.channelMassMentionPolicy[cid]) {
            scopedChannelMass[cid] = norm.channelMassMentionPolicy[cid];
          }
        }
        return {
          ...norm,
          channelAdminEmailsByChannel: scopedChannelAdmins,
          channelMassMentionPolicy: scopedChannelMass,
        };
      })()
    : undefined;

  return {
    ...doc,
    sharing: {
      ...doc.sharing,
      channelShares: filteredChannelShares,
    },
    chatData: {
      channels: filteredChannels,
      notificationSettingsByUser: doc.chatData.notificationSettingsByUser,
      ...(filteredRbacPolicy ? { rbacPolicy: filteredRbacPolicy } : {}),
      scopedAccess: {
        isChannelRestricted: true,
        allowedChannelIds: access.allowedChannelIds,
        channelRoles: access.channelRoles,
        canShareChannels: access.canShareChannels,
      },
    },
  };
}

/**
 * Safely merges a channel-restricted collaborator's chat update into the authoritative server
 * ChatData so hidden channels are NEVER deleted or modified, read-only channels cannot be mutated,
 * and non-admins cannot escalate Room Admin / Channel Admin RBAC policies.
 */
export function mergeChannelScopedChatUpdate(
  existingChatData: ChatData | undefined,
  incomingChatData: ChatData | undefined,
  access: ChatAccessResolution,
  actorContext?: {
    actorEmail?: string;
    isOwner?: boolean;
    ownerEmail?: string;
  }
): ChatData {
  const existingChannels = existingChatData?.channels || [];
  const incomingChannels = incomingChatData?.channels || [];
  const mergedNotifSettings =
    existingChatData?.notificationSettingsByUser || incomingChatData?.notificationSettingsByUser
      ? {
          ...(existingChatData?.notificationSettingsByUser || {}),
          ...(incomingChatData?.notificationSettingsByUser || {}),
        }
      : undefined;

  // Authoritative RBAC policy merge:
  // - Owner & Room Admin can update full rbacPolicy (roomAdminEmails, channelAdminEmailsByChannel, massMentionPolicy)
  // - Channel Admin can update channelMassMentionPolicy ONLY for their administered channel(s)
  // - Regular members / guests cannot alter rbacPolicy
  const existingRbac = existingChatData?.rbacPolicy
    ? normalizeChatRbacPolicy(existingChatData.rbacPolicy)
    : undefined;
  const incomingRbac = incomingChatData?.rbacPolicy
    ? normalizeChatRbacPolicy(incomingChatData.rbacPolicy)
    : undefined;

  let mergedRbac = existingRbac;
  if (incomingRbac) {
    const actorEmail = normalizeSsoEmail(actorContext?.actorEmail || '');
    const isOwner = Boolean(actorContext?.isOwner ?? access.canManageRoomSharing);
    const roomRole = resolveUserChatRole({
      chatData: existingChatData,
      userEmail: actorEmail,
      isRoomCreator: isOwner,
      ownerEmail: actorContext?.ownerEmail,
    });
    if (roomRole === 'owner' || roomRole === 'room_admin') {
      mergedRbac = incomingRbac;
    } else if (actorEmail && existingRbac) {
      const nextChannelMass = { ...existingRbac.channelMassMentionPolicy };
      for (const [chId, rule] of Object.entries(incomingRbac.channelMassMentionPolicy)) {
        const chAdmins = existingRbac.channelAdminEmailsByChannel[chId] || [];
        if (chAdmins.includes(actorEmail)) {
          nextChannelMass[chId] = rule;
        }
      }
      mergedRbac = {
        ...existingRbac,
        channelMassMentionPolicy: nextChannelMass,
      };
    }
  }

  if (access.isFullRoomAccess) {
    const canPostAny = Object.values(access.channelRoles).some((r) => r === 'post');
    if (!canPostAny) {
      return {
        channels: existingChannels,
        ...(mergedNotifSettings ? { notificationSettingsByUser: mergedNotifSettings } : {}),
        ...(mergedRbac ? { rbacPolicy: mergedRbac } : {}),
      };
    }
    return {
      channels: incomingChannels,
      ...(mergedNotifSettings ? { notificationSettingsByUser: mergedNotifSettings } : {}),
      ...(mergedRbac ? { rbacPolicy: mergedRbac } : {}),
    };
  }

  const incomingById = new Map(incomingChannels.map((c) => [c.id, c]));
  const merged = existingChannels.map((orig) => {
    if (access.channelRoles[orig.id] !== 'post') {
      return orig; // Hidden or read-only channel stays untouched
    }
    const updated = incomingById.get(orig.id);
    if (!updated) return orig;
    // Allow appending/updating messages in the authorized channel while keeping its id/name intact
    return {
      ...orig,
      messages: Array.isArray(updated.messages) ? updated.messages : orig.messages,
    };
  });

  return {
    channels: merged,
    ...(mergedNotifSettings ? { notificationSettingsByUser: mergedNotifSettings } : {}),
    ...(mergedRbac ? { rbacPolicy: mergedRbac } : {}),
  };
}

/**
 * Finds a channel share token across a VZ Chat document's channelShares policies.
 */
export function findChannelByShareToken(
  doc: DeskDocument,
  token: string
): { channelId: string; policy: ChatChannelSharePolicy } | null {
  if (doc.type !== 'chat' || !token) return null;
  const shares = normalizeChannelShares(doc.sharing?.channelShares);
  for (const [channelId, policy] of Object.entries(shares)) {
    if (policy.linkEnabled && policy.shareToken && policy.shareToken === token) {
      return { channelId, policy };
    }
  }
  return null;
}

export function buildChatChannelShareUrl(channelShareToken: string): string {
  return `https://chat.vz.gay/s/${encodeURIComponent(channelShareToken)}`;
}

/**
 * Parses bulk SSO emails from newline / comma / semicolon / CSV text.
 * Supports optional "Name <email@domain.com>" or "email,Name,CustomTitle" lines.
 */
export interface ParsedBulkGroupMember {
  email: string;
  name: string;
  customTitle?: string;
}

export function parseBulkGroupEmails(rawText: string): {
  valid: ParsedBulkGroupMember[];
  invalid: string[];
} {
  const valid: ParsedBulkGroupMember[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();

  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    // Support "Name <email@domain.com>"
    const angleMatch = line.match(/^([^<]+)<([^>]+)>$/);
    if (angleMatch) {
      const email = normalizeSsoEmail(angleMatch[2]);
      const name = angleMatch[1].trim() || email.split('@')[0];
      if (isValidEmailFormat(email)) {
        if (!seen.has(email)) {
          seen.add(email);
          valid.push({ email, name });
        }
      } else {
        invalid.push(line);
      }
      continue;
    }

    // If line has multiple emails separated by commas/semicolons
    const parts = line
      .split(/[;,]/)
      .map((p) => p.trim())
      .filter(Boolean);

    if (parts.length >= 2 && isValidEmailFormat(parts[0]) && !isValidEmailFormat(parts[1])) {
      // Structured row: email, Name, optional Custom Title
      const email = normalizeSsoEmail(parts[0]);
      if (!seen.has(email)) {
        seen.add(email);
        valid.push({
          email,
          name: parts[1] || email.split('@')[0],
          customTitle: parts[2] || undefined,
        });
      }
      continue;
    }

    for (const token of parts) {
      const email = normalizeSsoEmail(token);
      if (isValidEmailFormat(email)) {
        if (!seen.has(email)) {
          seen.add(email);
          valid.push({ email, name: email.split('@')[0] });
        }
      } else {
        invalid.push(token);
      }
    }
  }

  return { valid, invalid };
}

/**
 * Builds a single-group native `.vzgroup` ZIP v2 package containing ONLY the selected group
 * (never exporting other groups on screen).
 */
export async function buildSingleGroupVzPackage(
  sourceDoc: DeskDocument,
  group: TeamGroup
): Promise<{ fileName: string; bytes: Uint8Array; mimeType: string }> {
  const singleGroupDoc: DeskDocument = {
    ...sourceDoc,
    title: group.name || group.handle || 'VZ Group',
    groupsData: {
      groups: [group],
    },
  };
  const pkg = await buildVzNativePackage(singleGroupDoc, { skipAssetEmbedding: true });
  return {
    fileName: slugifyFilename(group.name || group.handle || 'vz-group', 'vzgroup'),
    bytes: pkg.bytes,
    mimeType: pkg.format.mimeType,
  };
}

/**
 * Builds a `.zip` archive containing 1 separate `.vzgroup` file per group across all provided groups.
 */
export async function buildAllGroupsZipArchive(
  sourceDoc: DeskDocument,
  groups: TeamGroup[],
  archiveTitle?: string
): Promise<{ fileName: string; bytes: Uint8Array; groupFileNames: string[] }> {
  const usedNames = new Set<string>();
  const zip = new JSZip();
  const groupFileNames: string[] = [];

  for (let i = 0; i < groups.length; i++) {
    const grp = groups[i];
    const pkg = await buildSingleGroupVzPackage(sourceDoc, grp);
    let safeName = pkg.fileName;
    if (usedNames.has(safeName)) {
      const base = safeName.replace(/\.vzgroup$/i, '');
      safeName = `${base}-${i + 1}.vzgroup`;
    }
    usedNames.add(safeName);
    groupFileNames.push(safeName);
    zip.file(safeName, pkg.bytes, {
      compression: 'STORE', // .vzgroup is already a ZIP v2 container
    });
  }

  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  return {
    fileName: slugifyFilename(archiveTitle || `${sourceDoc.title}-semua-grup`, 'zip'),
    bytes: zipBytes,
    groupFileNames,
  };
}

export interface GroupDirectorySummary {
  groupCount: number;
  activeGroupCount: number;
  archivedGroupCount: number;
  totalMemberSlots: number;
  uniqueMemberCount: number;
  previewNames: string[];
  extraGroupCount: number;
}

/**
 * Summarizes the groups contained inside a `.vzgroup` project directory document
 * for compact display in the Workspace file list and directory header.
 */
export function summarizeGroupDirectory(
  doc: Pick<DeskDocument, 'groupsData'>,
  maxPreviewNames = 2
): GroupDirectorySummary {
  const groups = doc.groupsData?.groups ?? [];
  let activeGroupCount = 0;
  let archivedGroupCount = 0;
  let totalMemberSlots = 0;
  const uniqueEmails = new Set<string>();

  for (const grp of groups) {
    if ((grp.status || 'active') === 'archived') {
      archivedGroupCount += 1;
    } else {
      activeGroupCount += 1;
    }
    const members = grp.members ?? [];
    totalMemberSlots += members.length;
    for (const m of members) {
      const normalized = normalizeSsoEmail(m.email || '');
      if (normalized) uniqueEmails.add(normalized);
    }
  }

  const limit = Math.max(1, maxPreviewNames);
  const previewNames = groups
    .slice(0, limit)
    .map((g) => g.name.trim())
    .filter(Boolean);
  const extraGroupCount = Math.max(0, groups.length - previewNames.length);

  return {
    groupCount: groups.length,
    activeGroupCount,
    archivedGroupCount,
    totalMemberSlots,
    uniqueMemberCount: uniqueEmails.size,
    previewNames,
    extraGroupCount,
  };
}

export interface ContactBookSummary {
  contactCount: number;
  ssoEmailCount: number;
  phoneCount: number;
  previewNames: string[];
  extraContactCount: number;
}

/**
 * Summarizes the contacts contained inside a `.vzcontact` address book document
 * for compact display in the Workspace file list and address book header.
 */
export function summarizeContactBook(
  doc: Pick<DeskDocument, 'contactsData'>,
  maxPreviewNames = 2
): ContactBookSummary {
  const contacts = doc.contactsData?.contacts ?? [];
  let ssoEmailCount = 0;
  let phoneCount = 0;

  for (const c of contacts) {
    if ((c.ssoEmail || '').trim()) ssoEmailCount += 1;
    if ((c.phone || '').trim() || (c.workPhone || '').trim()) phoneCount += 1;
  }

  const limit = Math.max(1, maxPreviewNames);
  const previewNames = contacts
    .slice(0, limit)
    .map((c) => (c.name || c.ssoEmail || '').trim())
    .filter(Boolean);
  const extraContactCount = Math.max(0, contacts.length - previewNames.length);

  return {
    contactCount: contacts.length,
    ssoEmailCount,
    phoneCount,
    previewNames,
    extraContactCount,
  };
}


