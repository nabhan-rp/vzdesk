import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { DeskDocument, SharedBucket } from '../types/desk';
import {
  RECYCLE_BIN_RETENTION_MS,
  buildSoftDeleteTimestamps,
  collectOwnerScopedGroupMemberEmails,
  decryptCommPayloadAtRest,
  encryptCommPayloadAtRest,
  evaluateSharePermissionsMatrix,
  extractEmptyTrashConfirmation,
  getRecycleBinDaysRemaining,
  isEncryptedCommEnvelope,
  isExpiredRecycleBinItem,
  isUserInSharedBucket,
  isValidEmptyTrashConfirmation,
  protectCommDocumentForStorage,
  unprotectCommDocumentFromStorage,
  validateFormFileUpload,
} from './securityPolicy';

function makeDoc(partial: Partial<DeskDocument>): DeskDocument {
  return {
    id: partial.id || 'doc-1',
    type: partial.type || 'docs',
    title: partial.title || 'Untitled',
    folder: partial.folder || 'Umum',
    starred: false,
    version: 1,
    ownerName: partial.ownerName || 'Owner',
    ownerEmail: partial.ownerEmail || 'owner@vz.gay',
    ownerSub: partial.ownerSub || 'auth0|owner',
    updatedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    sharing: {
      visibility: 'private',
      allowedEmails: [],
      allowedGroupIds: [],
      unlistedToken: 'tok-test',
      unlistedCanEdit: false,
      permissions: { allowDownload: true, allowCopy: true, allowShortcut: true },
    },
    ...partial,
  };
}

describe('VZ Desk Security Policy & Access Control', () => {
  it('blocks Group ID Collision IDOR by scoping group membership strictly to target document owner', () => {
    const victimDoc = makeDoc({
      id: 'victim-secret',
      ownerSub: 'auth0|victim',
      ownerEmail: 'victim@vz.gay',
      sharing: {
        visibility: 'private',
        allowedEmails: [],
        allowedGroupIds: ['grp-core-team'],
        unlistedToken: 'tok-v',
        unlistedCanEdit: false,
      },
    });

    const victimGroupDoc = makeDoc({
      id: 'victim-groups',
      type: 'groups',
      ownerSub: 'auth0|victim',
      ownerEmail: 'victim@vz.gay',
      groupsData: {
        groups: [
          {
            id: 'grp-core-team',
            name: 'Victim Core Team',
            handle: '@core',
            description: 'Legit team',
            defaultRole: 'editor',
            members: [{ name: 'Legit', email: 'teammate@vz.gay', role: 'editor' }],
          },
        ],
      },
    });

    const attackerForgedGroupDoc = makeDoc({
      id: 'attacker-groups',
      type: 'groups',
      ownerSub: 'auth0|attacker',
      ownerEmail: 'attacker@evil.test',
      groupsData: {
        groups: [
          {
            id: 'grp-core-team',
            name: 'Forged Collision Group',
            handle: '@forged',
            description: 'IDOR attempt',
            defaultRole: 'editor',
            members: [{ name: 'Attacker', email: 'attacker@evil.test', role: 'editor' }],
          },
        ],
      },
    });

    const resolved = collectOwnerScopedGroupMemberEmails(victimDoc, [
      victimGroupDoc,
      attackerForgedGroupDoc,
    ]);

    assert.deepEqual(resolved['grp-core-team'], ['teammate@vz.gay']);
    assert.equal(resolved['grp-core-team'].includes('attacker@evil.test'), false);
  });

  it('enforces the 2x3 Sharing Permissions Matrix for viewers while keeping owner full rights', () => {
    const restrictedDoc = makeDoc({
      sharing: {
        visibility: 'unlisted',
        allowedEmails: [],
        allowedGroupIds: [],
        unlistedToken: 'tok-r',
        unlistedCanEdit: false,
        permissions: {
          allowDownload: false,
          allowCopy: false,
          allowShortcut: true,
        },
      },
    });

    const ownerPerms = evaluateSharePermissionsMatrix(restrictedDoc, 'owner');
    assert.equal(ownerPerms.canDownload, true);
    assert.equal(ownerPerms.canCopy, true);
    assert.equal(ownerPerms.canCreateShortcut, true);

    const viewerPerms = evaluateSharePermissionsMatrix(restrictedDoc, 'viewer');
    assert.equal(viewerPerms.canDownload, false);
    assert.equal(viewerPerms.canCopy, false);
    assert.equal(viewerPerms.canCreateShortcut, true);
    assert.ok(viewerPerms.restrictedReason?.includes('unduh'));
    assert.ok(viewerPerms.restrictedReason?.includes('salin'));
  });

  it('validates VZ Forms uploads and blocks double extensions, script injections, and oversized files', () => {
    const safePdf = validateFormFileUpload({
      fileName: 'Laporan_Semester_2026.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 420 * 1024,
    });
    assert.equal(safePdf.valid, true);

    const doubleExt = validateFormFileUpload({
      fileName: 'avatar.php.png',
      mimeType: 'image/png',
      sizeBytes: 12000,
    });
    assert.equal(doubleExt.valid, false);

    const svgXss = validateFormFileUpload({
      fileName: 'diagram.svg',
      mimeType: 'image/svg+xml',
      sizeBytes: 2048,
    });
    assert.equal(svgXss.valid, false);

    const pathTraversal = validateFormFileUpload({
      fileName: '../../etc/passwd.txt',
      mimeType: 'text/plain',
      sizeBytes: 512,
    });
    assert.equal(pathTraversal.valid, false);

    const scriptContent = validateFormFileUpload({
      fileName: 'notes.txt',
      mimeType: 'text/plain',
      sizeBytes: 512,
      textSample: 'Hello <script>alert(1)</script>',
    });
    assert.equal(scriptContent.valid, false);

    const oversized = validateFormFileUpload({
      fileName: 'huge.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 8 * 1024 * 1024,
    });
    assert.equal(oversized.valid, false);
  });

  it('enforces 14-day Recycle Bin retention and typed Empty Trash confirmation', () => {
    const now = Date.parse('2026-11-27T00:00:00.000Z');
    const stamps = buildSoftDeleteTimestamps(now);
    assert.equal(isExpiredRecycleBinItem(stamps, now + 5 * 24 * 60 * 60 * 1000), false);
    assert.equal(getRecycleBinDaysRemaining(stamps, now + 5 * 24 * 60 * 60 * 1000), 9);
    assert.equal(isExpiredRecycleBinItem(stamps, now + RECYCLE_BIN_RETENTION_MS + 1000), true);

    assert.equal(isValidEmptyTrashConfirmation('HAPUS SEMUA'), true);
    assert.equal(isValidEmptyTrashConfirmation('delete all'), true);
    assert.equal(isValidEmptyTrashConfirmation('HAPUS  SEMUA'), false);
    assert.equal(isValidEmptyTrashConfirmation('hapus'), false);
    assert.equal(isValidEmptyTrashConfirmation(''), false);

    // Payload extraction supports confirmText, legacy confirmation, and query fallback
    assert.equal(
      isValidEmptyTrashConfirmation(extractEmptyTrashConfirmation({ confirmText: 'HAPUS SEMUA' }, null)),
      true
    );
    assert.equal(
      isValidEmptyTrashConfirmation(extractEmptyTrashConfirmation({ confirmation: 'DELETE ALL' }, null)),
      true
    );
    assert.equal(
      isValidEmptyTrashConfirmation(extractEmptyTrashConfirmation({}, 'HAPUS SEMUA')),
      true
    );
    assert.equal(
      isValidEmptyTrashConfirmation(extractEmptyTrashConfirmation({ confirmText: 'HAPUS  SEMUA' }, null)),
      false
    );
  });

  it('authorizes Shared Bucket (Ember Bersama) access via direct email or owner-scoped groups only', () => {
    const bucket: SharedBucket = {
      id: 'bkt-1',
      name: 'Proyek Riset',
      description: 'Ember riset',
      color: '#2563EB',
      ownerSub: 'auth0|owner',
      ownerName: 'Owner',
      ownerEmail: 'owner@vz.gay',
      memberEmails: ['member@vz.gay'],
      memberGroupIds: ['grp-lab'],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const ownerGroups = makeDoc({
      id: 'g-1',
      type: 'groups',
      ownerSub: 'auth0|owner',
      ownerEmail: 'owner@vz.gay',
      groupsData: {
        groups: [
          {
            id: 'grp-lab',
            name: 'Lab',
            handle: '@lab',
            description: '',
            defaultRole: 'editor',
            members: [{ name: 'Riset', email: 'riset@vz.gay', role: 'editor' }],
          },
        ],
      },
    });

    assert.equal(isUserInSharedBucket(bucket, { email: 'member@vz.gay' }, [ownerGroups]), true);
    assert.equal(isUserInSharedBucket(bucket, { email: 'riset@vz.gay' }, [ownerGroups]), true);
    assert.equal(isUserInSharedBucket(bucket, { email: 'stranger@vz.gay' }, [ownerGroups]), false);
  });

  it('encrypts & decrypts VZ Chat/Groups/Contacts at rest with AES-256-GCM and rejects wrong key or tampered docId', async () => {
    const secret = 'test-at-rest-secret-material-2026';
    const chatDoc = makeDoc({
      id: 'chat-room-99',
      type: 'chat',
      chatData: {
        channels: [
          {
            id: 'ch-1',
            name: 'Rahasia Tim',
            topic: 'Evaluasi',
            messages: [
              {
                id: 'm1',
                senderName: 'Alice',
                senderEmail: 'alice@vz.gay',
                text: 'Pesan rahasia rapat evaluasi.',
                sentAt: new Date().toISOString(),
              },
            ],
          },
        ],
      },
    });

    const protectedDoc = await protectCommDocumentForStorage(chatDoc, secret);
    assert.equal(protectedDoc.commEncrypted, true);
    assert.equal(isEncryptedCommEnvelope(protectedDoc.chatData), true);
    assert.equal(JSON.stringify(protectedDoc).includes('Pesan rahasia rapat evaluasi.'), false);

    const restored = await unprotectCommDocumentFromStorage(protectedDoc, secret);
    assert.equal(restored.chatData?.channels[0]?.messages[0]?.text, 'Pesan rahasia rapat evaluasi.');

    const env = await encryptCommPayloadAtRest({ hello: 'world' }, 'doc-A', secret);
    const wrongDocId = await decryptCommPayloadAtRest(env, 'doc-B', secret);
    const wrongSecret = await decryptCommPayloadAtRest(env, 'doc-A', 'wrong-secret');
    assert.equal(wrongDocId, null);
    assert.equal(wrongSecret, null);
  });
});
