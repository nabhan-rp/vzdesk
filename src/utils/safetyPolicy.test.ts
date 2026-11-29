import assert from 'node:assert/strict';
import test from 'node:test';
import type { DeskDocument, PlatformBanRecord, UserBlockRecord } from '../types/desk';
import { createDefaultSharePolicy, validateAbuseReportPayload } from './hybridRouter';
import {
  buildBlockedEmailSet,
  filterDocumentsForBlocker,
  findActivePlatformBan,
  findRecipientsWhoBlockedSender,
  hasUserBlockedCaller,
  isDocumentTakenDown,
  isEmailBlocked,
  normalizeSafetyEmail,
  validateUserBlockRequest,
} from './safetyPolicy';

function makeDoc(overrides: Partial<DeskDocument> = {}): DeskDocument {
  const now = new Date().toISOString();
  return {
    id: overrides.id || 'doc-1',
    type: overrides.type || 'docs',
    title: overrides.title || 'Sample Doc',
    folder: 'Workspace',
    ownerName: overrides.ownerName || 'Owner User',
    ownerEmail: overrides.ownerEmail || 'owner@example.com',
    ownerSub: overrides.ownerSub || 'auth0|owner',
    starred: false,
    version: 1,
    createdAt: now,
    updatedAt: now,
    sharing: overrides.sharing || createDefaultSharePolicy('doc-1'),
    ...overrides,
  };
}

test('validateUserBlockRequest accepts valid email and rejects self-block & invalid format', () => {
  const ok = validateUserBlockRequest({
    blockerEmail: 'alice@example.com',
    blockedEmail: '  BOB@Example.com ',
    blockedName: 'Bob',
    reason: 'Spam berulang',
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.blockedEmail, 'bob@example.com');
    assert.equal(ok.blockedName, 'Bob');
    assert.equal(ok.reason, 'Spam berulang');
  }

  const selfBlock = validateUserBlockRequest({
    blockerEmail: 'alice@example.com',
    blockedEmail: 'ALICE@example.com',
  });
  assert.equal(selfBlock.ok, false);

  const invalid = validateUserBlockRequest({
    blockerEmail: 'alice@example.com',
    blockedEmail: 'not-an-email',
  });
  assert.equal(invalid.ok, false);
});

test('filterDocumentsForBlocker hides blocked owners while always keeping caller own documents', () => {
  const blocks: UserBlockRecord[] = [
    {
      id: 'blk-1',
      blockerSub: 'auth0|alice',
      blockerEmail: 'alice@example.com',
      blockedEmail: 'spammer@example.com',
      createdAt: '2026-11-01T00:00:00.000Z',
    },
  ];
  const docs = [
    makeDoc({ id: 'd-own', ownerEmail: 'alice@example.com', ownerSub: 'auth0|alice' }),
    makeDoc({ id: 'd-spam', ownerEmail: 'spammer@example.com', ownerSub: 'auth0|spammer' }),
    makeDoc({ id: 'd-friend', ownerEmail: 'friend@example.com', ownerSub: 'auth0|friend' }),
  ];

  const blockedSet = buildBlockedEmailSet(blocks);
  assert.equal(isEmailBlocked('SPAMMER@example.com', blockedSet), true);
  assert.equal(isEmailBlocked('friend@example.com', blockedSet), false);
  assert.equal(isEmailBlocked('friend@example.com', undefined), false);

  const filtered = filterDocumentsForBlocker(
    docs,
    { email: 'alice@example.com', sub: 'auth0|alice' },
    blockedSet
  );
  assert.deepEqual(
    filtered.map((d) => d.id),
    ['d-own', 'd-friend']
  );
});

test('findRecipientsWhoBlockedSender & hasUserBlockedCaller detect full-block rules', () => {
  const allBlocks: UserBlockRecord[] = [
    {
      id: 'blk-1',
      blockerSub: 'auth0|bob',
      blockerEmail: 'bob@example.com',
      blockedEmail: 'alice@example.com',
      createdAt: '2026-11-01T00:00:00.000Z',
    },
  ];

  const rejected = findRecipientsWhoBlockedSender(
    ['bob@example.com', 'carol@example.com'],
    'ALICE@example.com',
    allBlocks
  );
  assert.deepEqual(rejected, ['bob@example.com']);

  assert.equal(
    hasUserBlockedCaller('bob@example.com', 'alice@example.com', allBlocks),
    true
  );
  assert.equal(
    hasUserBlockedCaller('carol@example.com', 'alice@example.com', allBlocks),
    false
  );
});

test('findActivePlatformBan and isDocumentTakenDown detect active enforcement states', () => {
  const bans: PlatformBanRecord[] = [
    {
      id: 'ban-1',
      bannedEmail: 'abuser@example.com',
      reason: 'Phishing berulang',
      bannedByEmail: 'owner@vz.gay',
      createdAt: '2026-11-01T00:00:00.000Z',
    },
  ];

  assert.equal(normalizeSafetyEmail(' ABUSER@Example.com '), 'abuser@example.com');
  const activeBan = findActivePlatformBan({ email: 'ABUSER@example.com' }, bans);
  assert.ok(activeBan);
  assert.equal(activeBan.reason, 'Phishing berulang');
  assert.equal(findActivePlatformBan({ email: 'clean@example.com' }, bans), null);

  const normalDoc = makeDoc({ id: 'd-ok' });
  const takenDownDoc = makeDoc({
    id: 'd-td',
    moderation: {
      status: 'taken_down',
      reason: 'DMCA Takedown',
      takenDownAt: '2026-11-01T00:00:00.000Z',
      takenDownBy: 'owner@vz.gay',
    },
  });
  assert.equal(isDocumentTakenDown(normalDoc), false);
  assert.equal(isDocumentTakenDown(takenDownDoc), true);
});

test('validateAbuseReportPayload sanitizes contextual target metadata while preserving backward compatibility', () => {
  const res = validateAbuseReportPayload({
    category: 'li_phishing_spam',
    reporterEmail: 'reporter@example.com',
    reporterName: 'Reporter',
    targetUrl: 'https://view.vz.gay/demo-doc',
    details: 'Dokumen ini berisi tautan phishing yang menipu pengguna.',
    targetType: 'public_comment',
    targetDocId: 'doc-123',
    targetDocTitle: 'Dokumen Publik',
    targetItemId: 'cmt-456',
    targetSnippet: 'Klik tautan hadiah gratis ini segera!',
    reportedEmail: '  SCAMMER@Example.com ',
    reportedName: 'Scammer',
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.data.targetType, 'public_comment');
    assert.equal(res.data.targetDocId, 'doc-123');
    assert.equal(res.data.targetItemId, 'cmt-456');
    assert.equal(res.data.reportedEmail, 'scammer@example.com');
    assert.equal(res.data.reportedName, 'Scammer');
  }

  const invalidType = validateAbuseReportPayload({
    category: 'other',
    reporterEmail: 'reporter@example.com',
    details: 'Laporan standar tanpa metadata target yang valid.',
    targetType: 'unknown_kind' as never,
  });
  assert.equal(invalidType.ok, true);
  if (invalidType.ok) {
    assert.equal(invalidType.data.targetType, undefined);
  }
});
