import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSanitizedCsv,
  classifyExportFile,
  escapeHtmlForPrint,
  sanitizeCsvCell,
  sanitizeVaultAuditMeta,
} from './logExportEngine';
import {
  enqueuePendingLogEvent,
  mergeUnifiedLogEvents,
} from './exportHistoryStore';
import type { UnifiedAuditLogEvent } from '../types/desk';

test('sanitizeCsvCell neutralizes spreadsheet formula injection prefixes', () => {
  assert.equal(sanitizeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
  assert.equal(sanitizeCsvCell('+1+1'), `"'` + `+1+1"`);
  assert.equal(sanitizeCsvCell('-2+3'), `"'-2+3"`);
  assert.equal(sanitizeCsvCell('@SUM(A1:A2)'), `"'@SUM(A1:A2)"`);
  assert.equal(sanitizeCsvCell('\tmalicious'), `"'` + `\tmalicious"`);
  assert.equal(sanitizeCsvCell('Normal text, with comma'), `"Normal text, with comma"`);
});

test('buildSanitizedCsv includes UTF-8 BOM and safely quotes all rows', () => {
  const csv = buildSanitizedCsv(['Actor', 'Note'], [['Admin', '=HYPERLINK("http://evil")']]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes(`"'=HYPERLINK(""http://evil"")"`));
});

test('escapeHtmlForPrint escapes HTML special characters', () => {
  assert.equal(
    escapeHtmlForPrint('<script>alert("xss")</script>'),
    '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'
  );
});

test('classifyExportFile accurately classifies all VZ Desk export formats', () => {
  assert.deepEqual(classifyExportFile('laporan-q4.pdf'), { category: 'pdf', format: 'pdf' });
  assert.deepEqual(classifyExportFile('proposal.docx'), { category: 'office', format: 'docx' });
  assert.deepEqual(classifyExportFile('data.ods'), { category: 'office', format: 'ods' });
  assert.deepEqual(classifyExportFile('paket-arsip.vzdesk'), {
    category: 'vz_native',
    format: 'vzdesk',
  });
  assert.deepEqual(classifyExportFile('naskah.vzdoc'), {
    category: 'vz_native',
    format: 'vzdoc',
  });
  assert.deepEqual(classifyExportFile('model-3d.stl'), { category: 'media_3d', format: 'stl' });
  assert.deepEqual(classifyExportFile('daftar-pustaka.bib'), {
    category: 'citation',
    format: 'bib',
  });
  assert.deepEqual(classifyExportFile('pustaka.vzcite'), {
    category: 'citation',
    format: 'vzcite',
  });
  assert.deepEqual(classifyExportFile('library.vzcite.json'), {
    category: 'citation',
    format: 'vzcite.json',
  });
  assert.deepEqual(classifyExportFile('rahasia.anf'), { category: 'vault_anf', format: 'anf' });
  assert.deepEqual(classifyExportFile('vz-desk-audit-log.csv'), {
    category: 'log_archive',
    format: 'csv',
  });
});

test('sanitizeVaultAuditMeta strictly strips passphrases, PINs, keys, and ciphertexts', () => {
  const sanitized = sanitizeVaultAuditMeta({
    action: 'cloud_upload',
    fileName: 'kontrak.anf',
    containerMode: 'polyglot',
    vzDocType: 'docs',
    sizeBytes: 2048,
    passphrase: 'super-secret-password',
    pin: '123456',
    encryptionKey: '0xdeadbeef',
    ciphertextBase64: 'AAAA...',
    authToken: 'Bearer xyz',
    body: 'private content',
  });

  assert.deepEqual(sanitized, {
    action: 'cloud_upload',
    fileName: 'kontrak.anf',
    containerMode: 'polyglot',
    vzDocType: 'docs',
    sizeBytes: 2048,
  });
  assert.equal('passphrase' in sanitized, false);
  assert.equal('pin' in sanitized, false);
  assert.equal('encryptionKey' in sanitized, false);
  assert.equal('ciphertextBase64' in sanitized, false);
});

test('mergeUnifiedLogEvents deduplicates offline queue against server-synced events', () => {
  const e1: UnifiedAuditLogEvent = {
    id: 'evt_1',
    masterId: 'm1',
    ownerSub: 'auth0|u1',
    domain: 'export',
    actionCode: 'export_pdf',
    storageStrategy: 'cow_symlink',
    title: 'Doc 1',
    actorName: 'Budi',
    createdAt: '2026-11-30T05:00:00.000Z',
  };
  const e2: UnifiedAuditLogEvent = {
    ...e1,
    id: 'evt_2',
    title: 'Doc 2 Offline',
    createdAt: '2026-11-30T06:00:00.000Z',
  };

  const queue = enqueuePendingLogEvent(enqueuePendingLogEvent([], e1), e2);
  const merged = mergeUnifiedLogEvents([e1], queue);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'evt_2');
  assert.equal(merged[0].syncStatus, 'queued_offline');
  assert.equal(merged[1].id, 'evt_1');
  assert.equal(merged[1].syncStatus, 'synced');
});
