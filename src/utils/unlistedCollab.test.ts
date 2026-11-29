import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ALL_DESK_DOC_TYPES, createDefaultSharePolicy } from './hybridRouter';
import {
  describeSavedSharingSummary,
  patchContainsInlineImageDataUrl,
  sanitizeGuestDisplayName,
  sanitizeUnlistedEditorPatch,
  UNLISTED_EDITABLE_DOC_KEYS,
} from './unlistedCollabPolicy';

test('sanitizeUnlistedEditorPatch strips privileged fields and keeps all 17-app content keys', () => {
  const maliciousPatch: Record<string, unknown> = {
    id: 'hacked-id',
    type: 'sheets',
    ownerSub: 'auth0|attacker',
    ownerEmail: 'attacker@evil.example',
    ownerName: 'Attacker',
    deletedAt: '2026-11-29T00:00:00Z',
    purgeAt: '2026-12-13T00:00:00Z',
    sharing: { visibility: 'published' },
    activityLog: [],
    revisions: [],
    sharedBucketId: 'bkt-evil',
    title: '  Judul Kolaboratif Baru  ',
    docContent: '# Halo Dunia',
    sheetData: { activeSheet: 0, sheets: [] },
    craftData: { objects: [] },
    motionData: { clips: [] },
  };

  const clean = sanitizeUnlistedEditorPatch(maliciousPatch);

  assert.equal(clean.title, 'Judul Kolaboratif Baru');
  assert.equal(clean.docContent, '# Halo Dunia');
  assert.ok(clean.sheetData);
  assert.ok(clean.craftData);
  assert.ok(clean.motionData);

  // Privileged keys MUST be absent
  assert.equal('id' in clean, false);
  assert.equal('type' in clean, false);
  assert.equal('ownerSub' in clean, false);
  assert.equal('ownerEmail' in clean, false);
  assert.equal('ownerName' in clean, false);
  assert.equal('deletedAt' in clean, false);
  assert.equal('purgeAt' in clean, false);
  assert.equal('sharing' in clean, false);
  assert.equal('activityLog' in clean, false);
  assert.equal('revisions' in clean, false);
  assert.equal('sharedBucketId' in clean, false);

  // Verify all 17 app payload keys are whitelisted
  assert.ok(UNLISTED_EDITABLE_DOC_KEYS.includes('docContent'));
  assert.ok(UNLISTED_EDITABLE_DOC_KEYS.includes('sheetData'));
  assert.ok(UNLISTED_EDITABLE_DOC_KEYS.includes('presentationData'));
  assert.ok(UNLISTED_EDITABLE_DOC_KEYS.includes('flowchartData'));
  assert.ok(UNLISTED_EDITABLE_DOC_KEYS.includes('formData'));
  assert.ok(UNLISTED_EDITABLE_DOC_KEYS.includes('diaryData'));
  assert.ok(UNLISTED_EDITABLE_DOC_KEYS.includes('pressData'));
  assert.ok(UNLISTED_EDITABLE_DOC_KEYS.includes('drawData'));
  assert.ok(UNLISTED_EDITABLE_DOC_KEYS.includes('craftData'));
  assert.ok(UNLISTED_EDITABLE_DOC_KEYS.includes('designData'));
  assert.ok(UNLISTED_EDITABLE_DOC_KEYS.includes('motionData'));
  assert.ok(UNLISTED_EDITABLE_DOC_KEYS.includes('mathData'));
  assert.ok(UNLISTED_EDITABLE_DOC_KEYS.includes('ekonometricsData'));
  assert.ok(UNLISTED_EDITABLE_DOC_KEYS.includes('metricsData'));
  assert.ok(UNLISTED_EDITABLE_DOC_KEYS.includes('chatData'));
  assert.ok(UNLISTED_EDITABLE_DOC_KEYS.includes('groupsData'));
  assert.ok(UNLISTED_EDITABLE_DOC_KEYS.includes('contactsData'));
});

test('patchContainsInlineImageDataUrl detects nested base64 images and allows R2 URLs', () => {
  assert.equal(
    patchContainsInlineImageDataUrl({
      docContent: '# Docs\n![img](data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==)',
    }),
    true
  );

  assert.equal(
    patchContainsInlineImageDataUrl({
      designData: {
        elements: [{ id: 'el1', imageUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQ' }],
      },
    }),
    true
  );

  assert.equal(
    patchContainsInlineImageDataUrl({
      presentationData: {
        slides: [{ id: 's1', notes: 'ok', bg: 'DATA:IMAGE/JPEG;BASE64,/9j/4AAQ' }],
      },
    }),
    true
  );

  // R2 asset URLs and plain text are allowed for guests
  assert.equal(
    patchContainsInlineImageDataUrl({
      docContent: '# Docs\n![foto](/api/assets/file/ast_1234567890ab_deadbeef)',
      designData: {
        elements: [{ id: 'el1', imageUrl: '/api/assets/file/ast_abcdef123456_00112233' }],
      },
    }),
    false
  );
});

test('sanitizeGuestDisplayName removes control chars and angle brackets and enforces max length', () => {
  assert.equal(sanitizeGuestDisplayName('  <b>Rina\x00   Putri</b>  '), 'bRina Putri/b');
  assert.equal(sanitizeGuestDisplayName('   '), '');
  assert.equal(sanitizeGuestDisplayName(null), '');
  assert.equal(sanitizeGuestDisplayName('A'.repeat(80)).length, 48);
});

test('describeSavedSharingSummary returns accurate confirmation text across all 4 tiers and 3 unlisted roles', () => {
  const base = createDefaultSharePolicy('tok_1234567890abcdef');

  assert.match(
    describeSavedSharingSummary({ ...base, visibility: 'private' }, 'id'),
    /tersimpan ke database.*Privat/i
  );

  assert.match(
    describeSavedSharingSummary(
      {
        ...base,
        visibility: 'restricted',
        allowedEmails: [{ email: 'a@example.com', role: 'editor', addedAt: '2026-11-29T00:00:00Z' }],
        allowedGroupIds: ['grp-1'],
      },
      'id'
    ),
    /1 email, 1 grup/i
  );

  assert.match(
    describeSavedSharingSummary(
      { ...base, visibility: 'unlisted', unlistedRole: 'editor', unlistedCanEdit: true },
      'id'
    ),
    /Editor \(Kolaboratif\)/i
  );

  assert.match(
    describeSavedSharingSummary(
      { ...base, visibility: 'unlisted', unlistedRole: 'commenter', unlistedCanEdit: false },
      'id'
    ),
    /Commenter/i
  );

  assert.match(
    describeSavedSharingSummary(
      { ...base, visibility: 'unlisted', unlistedRole: 'viewer', unlistedCanEdit: false },
      'en'
    ),
    /Viewer \(Read-Only\)/i
  );

  assert.match(
    describeSavedSharingSummary(
      {
        ...base,
        visibility: 'published',
        publish: {
          slug: 'panduan-vz',
          seoTitle: 'Panduan VZ',
          seoDescription: 'Deskripsi',
          category: 'Dokumen',
          canonicalHost: 'view.vz.gay',
          aliasHost: 'pub.vz.gay',
          publishedAt: '2026-11-29T00:00:00Z',
          viewCount: 1,
        },
      },
      'id'
    ),
    /view\.vz\.gay\/panduan-vz/i
  );
});

test('17-app audit: UniversalDocumentEditor and PublicViewerPage cover all 17 DeskDocType apps', () => {
  const universalEditorSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/UniversalDocumentEditor.tsx'),
    'utf8'
  );
  const publicViewerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PublicViewerPage.tsx'),
    'utf8'
  );

  assert.equal(ALL_DESK_DOC_TYPES.length, 17);

  for (const appType of ALL_DESK_DOC_TYPES) {
    assert.ok(
      universalEditorSrc.includes(`doc.type === '${appType}'`),
      `UniversalDocumentEditor must handle doc.type === '${appType}'`
    );
    assert.ok(
      publicViewerSrc.includes(`item.type === '${appType}'`),
      `PublicViewerPage read preview must handle item.type === '${appType}'`
    );
  }
});
