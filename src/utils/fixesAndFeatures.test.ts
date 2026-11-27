import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BUILT_IN_TEMPLATES } from '../data/templatesGallery';
import type { DeskDocument, DiaryData } from '../types/desk';
import {
  isDraftNewerThanDoc,
  mergeServerSaveAck,
  serializeDraftKey,
  shouldApplyRemoteSync,
} from './autosaveGuard';
import {
  filterMailPacketsForUser,
  filterShortlinksForUser,
  pickOwnerColumnFromPragma,
} from './ecosystemOwnership';
import { diaryToDotDiary } from './exportFormats';
import {
  ALL_DESK_DOC_TYPES,
  CITE_SUBDOMAIN_HOST,
  parseLegalOrChangelogPath,
  resolveHostContext,
} from './hybridRouter';
import { parseDotDiaryText } from './officeConverter';
import { buildSubdomainSeoMeta } from './seoManager';
import {
  ANF_CLOUD_BACKUP_MAX_BYTES,
  encryptBytesToAnf,
  serializeDeskDocumentForAnf,
  validateDeskGeneratedAnfForCloudBackup,
} from './vaultCrypto';

function makeMockDoc(overrides: Partial<DeskDocument> = {}): DeskDocument {
  return {
    id: 'doc-test-1',
    type: 'docs',
    title: 'Dokumen Uji',
    folder: 'Umum',
    starred: false,
    ownerName: 'User A',
    ownerEmail: 'usera@vz.gay',
    createdAt: '2026-11-27T04:00:00.000Z',
    updatedAt: '2026-11-27T05:00:00.000Z',
    version: 3,
    sharing: {
      visibility: 'private',
      unlistedToken: 'tok-123',
      allowedEmails: [],
      allowedGroupIds: [],
      unlistedCanEdit: false,
    },
    activityLog: [],
    docContent: '# Hello\n\nParagraf tengah asli.',
    ...overrides,
  };
}

describe('Security: Per-account ecosystem ownership filtering (VZ Links & VZ Mail)', () => {
  it('filters shortlinks strictly to the authenticated user and fails closed on unowned rows', () => {
    const links = [
      { id: '1', slug: 'mine-sub', shortUrl: 'https://links.vz.gay/mine-sub', targetUrl: 'https://a.test', clicks: 2, createdAt: '2026-11-27', ownerSub: 'auth0|alice' },
      { id: '2', slug: 'mine-email', shortUrl: 'https://links.vz.gay/mine-email', targetUrl: 'https://b.test', clicks: 5, createdAt: '2026-11-27', ownerEmail: 'Alice@vz.gay' },
      { id: '3', slug: 'other-user', shortUrl: 'https://links.vz.gay/other-user', targetUrl: 'https://c.test', clicks: 99, createdAt: '2026-11-27', ownerSub: 'auth0|bob', ownerEmail: 'bob@vz.gay' },
      { id: '4', slug: 'unowned-legacy', shortUrl: 'https://links.vz.gay/unowned', targetUrl: 'https://d.test', clicks: 1, createdAt: '2026-11-27' },
    ];

    const aliceLinks = filterShortlinksForUser(links, { sub: 'auth0|alice', email: 'alice@vz.gay' });
    assert.deepEqual(
      aliceLinks.map((l) => l.id),
      ['1', '2']
    );

    const bobLinks = filterShortlinksForUser(links, { sub: 'auth0|bob', email: 'bob@vz.gay' });
    assert.deepEqual(
      bobLinks.map((l) => l.id),
      ['3']
    );

    const strangerLinks = filterShortlinksForUser(links, { sub: 'auth0|charlie', email: 'charlie@vz.gay' });
    assert.equal(strangerLinks.length, 0);
  });

  it('filters VZ Mail packets per account and detects SQLite owner column from PRAGMA', () => {
    const col = pickOwnerColumnFromPragma([
      { name: 'id' },
      { name: 'slug' },
      { name: 'user_sub' },
      { name: 'target_url' },
    ]);
    assert.deepEqual(col, { column: 'user_sub', matchBy: 'sub' });

    const mails = [
      { id: 'm1', subject: 'A', to: 'x@test', from: 'alice@vz.gay', snippet: '', status: 'sent' as const, sentAt: '2026-11-27', expiresAt: '2026-11-30', ownerEmail: 'alice@vz.gay' },
      { id: 'm2', subject: 'B', to: 'y@test', from: 'bob@vz.gay', snippet: '', status: 'sent' as const, sentAt: '2026-11-27', expiresAt: '2026-11-30', ownerEmail: 'bob@vz.gay' },
    ];
    const aliceMail = filterMailPacketsForUser(mails, { sub: 'auth0|alice', email: 'alice@vz.gay' });
    assert.deepEqual(
      aliceMail.map((m) => m.id),
      ['m1']
    );
  });
});

describe('Cursor-Safe Auto-Save & Remote Sync Guard', () => {
  it('never clobbers newer local text when an older server PUT acknowledgement returns', () => {
    const localDoc = makeMockDoc({
      docContent: '# Hello\n\nParagraf tengah BARU yang sedang diketik user.',
      version: 3,
    });
    const staleServerAck = makeMockDoc({
      docContent: '# Hello\n\nParagraf tengah lama.',
      version: 4,
      updatedAt: '2026-11-27T05:00:05.000Z',
    });

    const merged = mergeServerSaveAck(localDoc, staleServerAck, 10, 12);
    assert.equal(merged.docContent, localDoc.docContent);
    assert.equal(merged.version, 4);
  });

  it('blocks incoming remote sync while user is actively typing or save is in flight', () => {
    assert.equal(
      shouldApplyRemoteSync({
        isActiveDocument: true,
        hasPendingLocalEdits: true,
        isSaveInFlight: false,
        msSinceLastLocalEdit: 5000,
        incomingVersion: 9,
        localVersion: 8,
      }),
      false
    );
    assert.equal(
      shouldApplyRemoteSync({
        isActiveDocument: true,
        hasPendingLocalEdits: false,
        isSaveInFlight: false,
        msSinceLastLocalEdit: 400,
        incomingVersion: 9,
        localVersion: 8,
      }),
      false
    );
    assert.equal(
      shouldApplyRemoteSync({
        isActiveDocument: true,
        hasPendingLocalEdits: false,
        isSaveInFlight: false,
        msSinceLastLocalEdit: 3000,
        incomingVersion: 9,
        localVersion: 8,
      }),
      true
    );
  });

  it('detects newer local crash-recovery drafts accurately', () => {
    const doc = makeMockDoc({ updatedAt: '2026-11-27T05:00:00.000Z' });
    assert.equal(serializeDraftKey(doc.id), 'vz_desk_draft_v1:doc-test-1');
    assert.equal(
      isDraftNewerThanDoc(
        { docId: doc.id, savedAt: '2026-11-27T05:00:05.000Z', patch: { docContent: 'draft' } },
        doc
      ),
      true
    );
    assert.equal(
      isDraftNewerThanDoc(
        { docId: doc.id, savedAt: '2026-11-27T04:59:50.000Z', patch: { docContent: 'old' } },
        doc
      ),
      false
    );
  });
});

describe('VZ Cite Dedicated Subdomain (cite.vz.gay)', () => {
  it('routes cite.vz.gay host & /cite path to cite mode and emits tailored SEO meta', () => {
    const ctx = resolveHostContext(CITE_SUBDOMAIN_HOST, '/', '');
    assert.equal(ctx.mode, 'cite');
    assert.equal(ctx.hostname, 'cite.vz.gay');

    const localOverride = resolveHostContext('localhost', '/', '?host=cite.vz.gay');
    assert.equal(localOverride.mode, 'cite');

    const parsedPath = parseLegalOrChangelogPath('/cite');
    assert.deepEqual(parsedPath, { view: 'cite' });

    const seo = buildSubdomainSeoMeta(ctx);
    assert.match(seo.title, /VZ Cite/i);
    assert.equal(seo.canonicalUrl, 'https://cite.vz.gay/');
  });
});

describe('VZ Diary .diary Global Format & Zero-Knowledge Desk-Only .anf Cloud Backup', () => {
  it('exports and parses global .diary format cleanly without losing entries or tags', () => {
    const diary: DiaryData = {
      notebookName: 'Catatan Harian Riset',
      entries: [
        {
          id: 'e1',
          date: '2026-11-27',
          title: 'Progres VZ Desk',
          mood: 'focused',
          tags: ['riset', 'skripsi'],
          body: 'Hari ini berhasil menyelesaikan integrasi cite.vz.gay.',
        },
      ],
    };

    const raw = diaryToDotDiary('Catatan Harian Riset', diary);
    const parsed = parseDotDiaryText(raw, 'catatan.diary');
    assert.equal(parsed.notebookName, 'Catatan Harian Riset');
    assert.equal(parsed.entries.length, 1);
    assert.equal(parsed.entries[0].title, 'Progres VZ Desk');
    assert.equal(parsed.entries[0].mood, 'focused');
    assert.deepEqual(parsed.entries[0].tags, ['riset', 'skripsi']);
    assert.match(parsed.entries[0].body, /cite\.vz\.gay/);
  });

  it('allows Desk-generated .anf containers for cloud backup and rejects manual non-Desk uploads', async () => {
    const diaryDoc = makeMockDoc({
      type: 'diary',
      title: 'Diary Rahasia',
      diaryData: {
        notebookName: 'Diary Rahasia',
        entries: [
          {
            id: 'd1',
            date: '2026-11-27',
            title: 'Entri Pribadi',
            mood: 'calm',
            tags: ['private'],
            body: 'Terenkripsi zero-knowledge.',
          },
        ],
      },
    });

    const serialized = serializeDeskDocumentForAnf(diaryDoc);
    const deskAnf = await encryptBytesToAnf(serialized.bytes, 'Rahasia-Kuat-2026', {
      fileName: serialized.fileName,
      mimeType: serialized.mimeType,
      mode: 'standard',
      vzDocType: serialized.vzDocType,
      vzDocTitle: serialized.vzDocTitle,
    });

    const validCheck = validateDeskGeneratedAnfForCloudBackup(deskAnf.bytes);
    assert.equal(validCheck.ok, true);
    if (validCheck.ok) {
      assert.equal(validCheck.info.vzDocType, 'diary');
    }

    // Manual external file encrypted without vzDocType MUST be rejected from cloud backup
    const externalAnf = await encryptBytesToAnf(
      new TextEncoder().encode('movie-or-arbitrary-upload'),
      'Rahasia-Kuat-2026',
      {
        fileName: 'external-file.bin',
        mimeType: 'application/octet-stream',
        mode: 'standard',
      }
    );
    const rejectedExternal = validateDeskGeneratedAnfForCloudBackup(externalAnf.bytes);
    assert.equal(rejectedExternal.ok, false);

    // Oversized payload > 2 MB MUST be rejected
    const oversized = new Uint8Array(ANF_CLOUD_BACKUP_MAX_BYTES + 16);
    const rejectedSize = validateDeskGeneratedAnfForCloudBackup(oversized);
    assert.equal(rejectedSize.ok, false);
  });
});

describe('Templates Gallery Coverage Across All 17 VZ Desk Apps', () => {
  it('provides at least 3 rich templates for every single one of the 17 VZ Desk apps', () => {
    for (const docType of ALL_DESK_DOC_TYPES) {
      const count = BUILT_IN_TEMPLATES.filter((t) => t.docType === docType).length;
      assert.ok(
        count >= 3,
        `Expected >= 3 templates for "${docType}", but found only ${count}`
      );
    }
    assert.ok(BUILT_IN_TEMPLATES.length >= 51, `Expected >= 51 total templates, found ${BUILT_IN_TEMPLATES.length}`);
  });
});
