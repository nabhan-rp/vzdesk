import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { ALL_DESK_DOC_TYPES, type DeskDocument, type WorkspaceAssetItem } from '../types/desk';
import {
  buildDedicatedSubdomainDocUrl,
  buildPwaFileHandlersSpec,
  buildVzCloudShortcut,
  buildVzNativePackage,
  computeVzDocumentDiffSummary,
  getScopedVzFilePickerDescriptor,
  getVzFileFormat,
  getVzFileInputAcceptString,
  isAllowedPwaOsLaunchFileName,
  isSupportedVzEcosystemFileName,
  parseVzEcosystemFile,
  partitionPwaOsLaunchFiles,
  validateVzImportForHostContext,
  VZ_FILE_FORMATS,
  VZ_PACKAGE_SCHEMA,
  VZ_PACKAGE_SCHEMA_VERSION,
  VZ_SHORTCUT_EXTENSION,
} from './vzFileEcosystem';
import { resolveHostContext } from './hybridRouter';
import { buildSubdomainWebManifest } from './seoManager';
import {
  decryptUniversalVault,
  encryptBytesToAnf,
  serializeDeskDocumentPackageForAnf,
} from './vaultCrypto';

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function makeDoc(overrides: Partial<DeskDocument>): DeskDocument {
  const now = new Date().toISOString();
  return {
    id: 'doc-eco-1',
    type: 'docs',
    title: 'Laporan Strategi 2026',
    folder: 'Workspace',
    starred: false,
    version: 3,
    ownerName: 'Tester',
    ownerEmail: 'tester@vz.gay',
    createdAt: now,
    updatedAt: now,
    sharing: {
      visibility: 'private',
      allowedEmails: [],
      allowedGroupIds: [],
      unlistedToken: 'secret-tok',
      unlistedCanEdit: false,
    },
    ...overrides,
  };
}

describe('VZ Desk 17-Extension Native File Ecosystem (ZIP v2 + .vzdesk)', () => {
  it('defines 17 unique descriptive .vz* extensions and MIME types matching all 17 DeskDocTypes', () => {
    assert.equal(VZ_FILE_FORMATS.length, 17);
    const extSet = new Set(VZ_FILE_FORMATS.map((f) => f.extension));
    const mimeSet = new Set(VZ_FILE_FORMATS.map((f) => f.mimeType));
    assert.equal(extSet.size, 17);
    assert.equal(mimeSet.size, 17);

    for (const dt of ALL_DESK_DOC_TYPES) {
      const fmt = getVzFileFormat(dt);
      assert.equal(fmt.docType, dt);
      assert.equal(fmt.extension.startsWith('.vz'), true);
      assert.equal(fmt.mimeType.endsWith('+zip'), true);
      assert.equal(isSupportedVzEcosystemFileName(`sample${fmt.extension}`), true);
    }

    assert.equal(getVzFileFormat('docs').extension, '.vzdoc');
    assert.equal(getVzFileFormat('sheets').extension, '.vzsheet');
    assert.equal(getVzFileFormat('presentations').extension, '.vzslide');
    assert.equal(getVzFileFormat('diary').extension, '.vzdiary');
    assert.equal(isSupportedVzEcosystemFileName('tautan.vzdesk'), true);
    assert.equal(isSupportedVzEcosystemFileName('lama.vzdoc.json'), true);
    assert.equal(isSupportedVzEcosystemFileName('package.json'), false);
    assert.equal(isSupportedVzEcosystemFileName('tsconfig.json'), false);
  });

  it('packs & unpacks VZ Open Package v2 ZIP with manifest, SHA-256, docSettings, and binary embedded assets', async () => {
    const sampleAsset: WorkspaceAssetItem = {
      id: 'asset-1',
      fileName: 'diagram-arsitektur.webp',
      virtualPath: '/assets/diagram-arsitektur.webp',
      mimeType: 'image/png',
      format: 'png',
      sizeBytes: 68,
      sha256: 'deadbeef',
      dataUrl: TINY_PNG_DATA_URL,
      remoteUrl: '/api/assets/file/diagram-arsitektur.webp',
      storageBackend: 'r2',
      uploadedAt: new Date().toISOString(),
    };

    const doc = makeDoc({
      type: 'docs',
      title: 'Dokumen Arsitektur Lengkap',
      docContent: '# Pendahuluan\n\n![Diagram](/api/assets/file/diagram-arsitektur.webp)\n',
      docSettings: {
        pageLayout: {
          paperSize: 'a4',
          orientation: 'portrait',
          margins: 'normal',
          columns: 1,
          pageNumberPosition: 'bottom-center',
          pageNumberFormat: 'page_x_of_y',
          headerText: 'Header Resmi VZ',
          footerText: 'Footer Resmi VZ',
          docProfile: 'fixed_complex',
        },
      },
    });

    const pkg = await buildVzNativePackage(doc, { extraAssets: [sampleAsset] });
    assert.equal(pkg.fileName, 'dokumen-arsitektur-lengkap.vzdoc');
    assert.equal(pkg.manifest.schema, VZ_PACKAGE_SCHEMA);
    assert.equal(pkg.manifest.schemaVersion, VZ_PACKAGE_SCHEMA_VERSION);
    assert.equal(pkg.manifest.embeddedAssets.length, 1);

    // Content-first detection even when renamed to arbitrary filename
    const parsed = await parseVzEcosystemFile(pkg.bytes, 'berkas-diganti-nama.bin');
    assert.equal(parsed.kind, 'package');
    assert.equal(parsed.checksumVerified, true);
    assert.equal(parsed.restoredDoc.type, 'docs');
    assert.equal(parsed.restoredDoc.title, 'Dokumen Arsitektur Lengkap');
    assert.equal(
      parsed.restoredDoc.patch.docSettings?.pageLayout?.headerText,
      'Header Resmi VZ'
    );
    assert.equal(parsed.restoredAssets.length, 1);
    assert.equal(parsed.restoredAssets[0].originalRef, '/api/assets/file/diagram-arsitektur.webp');
  });

  it('rejects plain renamed ZIP files and tampered content.json failing SHA-256 verification', async () => {
    // Plain ZIP without manifest.json
    const plainZip = new JSZip();
    plainZip.file('hello.txt', 'just a zip');
    const plainBytes = await plainZip.generateAsync({ type: 'uint8array' });
    await assert.rejects(() => parseVzEcosystemFile(plainBytes, 'fake.vzdoc'));

    // Tampered content.json inside a real .vzdoc package
    const pkg = await buildVzNativePackage(makeDoc({ type: 'docs', docContent: 'Asli' }));
    const tamperedZip = await JSZip.loadAsync(pkg.bytes);
    tamperedZip.file(
      'content.json',
      JSON.stringify({ schema: VZ_PACKAGE_SCHEMA, type: 'docs', title: 'Modified', payload: { docContent: 'Diubah' } })
    );
    const tamperedBytes = await tamperedZip.generateAsync({ type: 'uint8array' });
    await assert.rejects(() => parseVzEcosystemFile(tamperedBytes, 'tampered.vzdoc'));
  });

  it('builds universal .vzdesk cloud shortcuts targeting dedicated *.vz.gay app subdomains (never desk.vz.gay)', async () => {
    const diaryDoc = makeDoc({ id: 'diary-99', type: 'diary', title: 'Buku Catatan Kuliah' });
    const built = buildVzCloudShortcut(diaryDoc);
    assert.equal(built.fileName, `buku-catatan-kuliah${VZ_SHORTCUT_EXTENSION}`);
    assert.equal(built.shortcut.subdomain, 'diary.vz.gay');
    assert.equal(built.shortcut.url, 'https://diary.vz.gay/?doc=diary-99');
    assert.equal(built.shortcut.url.includes('desk.vz.gay'), false);

    const parsed = await parseVzEcosystemFile(built.bytes, built.fileName);
    assert.equal(parsed.kind, 'shortcut');
    assert.equal(parsed.shortcut.docId, 'diary-99');
    assert.equal(parsed.shortcut.appType, 'diary');
    assert.equal(parsed.shortcut.subdomain, 'diary.vz.gay');

    // Also test unlisted token & published publicUrl
    const pubDoc = makeDoc({
      id: 'sheet-7',
      type: 'sheets',
      sharing: {
        visibility: 'published',
        allowedEmails: [],
        allowedGroupIds: [],
        unlistedToken: 'tok',
        unlistedCanEdit: false,
        publish: {
          slug: 'anggaran-2026',
          seoTitle: 'Anggaran',
          seoDescription: 'Desc',
          category: 'Finance',
          canonicalHost: 'view.vz.gay',
          aliasHost: 'pub.vz.gay',
          publishedAt: new Date().toISOString(),
          viewCount: 0,
        },
      },
    });
    const urlInfo = buildDedicatedSubdomainDocUrl(pubDoc);
    assert.equal(urlInfo.subdomain, 'sheets.vz.gay');
    assert.equal(urlInfo.url, 'https://sheets.vz.gay/?doc=sheet-7');
    assert.equal(urlInfo.publicUrl, 'https://view.vz.gay/anggaran-2026');

    // Reject untrusted external domain in .vzdesk shortcut
    const evilShortcut = new TextEncoder().encode(
      JSON.stringify({
        schema: 'vz-desk-shortcut-v1',
        kind: 'cloud_shortcut',
        docId: 'x',
        appType: 'docs',
        url: 'https://evil.example.com/?doc=x',
      })
    );
    await assert.rejects(() => parseVzEcosystemFile(evilShortcut, 'evil.vzdesk'));
  });

  it('maintains full backward compatibility with legacy .vzdoc.json (v1) and upgrades .anf Vault output to native .vz* ZIP v2', async () => {
    const legacyV1 = new TextEncoder().encode(
      JSON.stringify({
        envelope: 'vz-desk-doc-payload-v1',
        type: 'diary',
        title: 'Buku Catatan Lama',
        folder: 'Workspace',
        payload: {
          diaryData: {
            notebookName: 'Lama',
            entries: [],
          },
        },
      })
    );
    const parsedLegacy = await parseVzEcosystemFile(legacyV1, 'buku-catatan-lama.vzdoc.json');
    assert.equal(parsedLegacy.kind, 'legacy_v1');
    assert.equal(parsedLegacy.restoredDoc.type, 'diary');
    assert.equal(parsedLegacy.format.extension, '.vzdiary');

    // .anf Vault encryption using serializeDeskDocumentPackageForAnf
    const diaryDoc = makeDoc({
      type: 'diary',
      title: 'Jurnal Terenkripsi',
      diaryData: {
        notebookName: 'Jurnal Rahasia',
        entries: [
          {
            id: 'e1',
            date: '2026-11-28',
            title: 'Catatan Hari Ini',
            mood: 'focused',
            tags: ['vz'],
            body: 'Isi aman.',
          },
        ],
      },
    });
    const serialized = await serializeDeskDocumentPackageForAnf(diaryDoc);
    assert.equal(serialized.fileName, 'jurnal-terenkripsi.vzdiary');
    const encrypted = await encryptBytesToAnf(serialized.bytes, 'Kunci-Super-2026', {
      fileName: serialized.fileName,
      mimeType: serialized.mimeType,
      mode: 'standard',
      vzDocType: serialized.vzDocType,
      vzDocTitle: serialized.vzDocTitle,
    });
    const decrypted = await decryptUniversalVault(encrypted.bytes, 'Kunci-Super-2026');
    assert.equal(decrypted.fileName, 'jurnal-terenkripsi.vzdiary');
    assert.equal(decrypted.restoredDeskDoc?.type, 'diary');
    assert.equal(decrypted.restoredDeskDoc?.patch.diaryData?.notebookName, 'Jurnal Rahasia');
  });

  it('registers all 17 .vz* extensions, .vzcite, and .vzdesk in PWA manifest file_handlers WITHOUT claiming .json, .vzdoc.json, .vzcite.json, or .vdoc.json', () => {
    const viteCfg = readFileSync(new URL('../../vite.config.ts', import.meta.url), 'utf8');
    assert.equal(viteCfg.includes('file_handlers:'), true);
    for (const fmt of VZ_FILE_FORMATS) {
      assert.equal(
        viteCfg.includes(`'${fmt.extension}'`),
        true,
        `Missing PWA file_handler for ${fmt.extension}`
      );
    }
    assert.equal(viteCfg.includes("'.vzcite'"), true);
    assert.equal(viteCfg.includes(`'${VZ_SHORTCUT_EXTENSION}'`), true);
    // Crucial: must NOT register application/json or any .json extension in PWA file_handlers
    assert.equal(viteCfg.includes("'application/json'"), false);
    assert.equal(viteCfg.includes("'text/json'"), false);
    assert.equal(viteCfg.includes("'.json'"), false);
    assert.equal(viteCfg.includes("'.vzdoc.json'"), false);
    assert.equal(viteCfg.includes("'.vzcite.json'"), false);
    assert.equal(viteCfg.includes("'.vdoc.json'"), false);

    const spec = buildPwaFileHandlersSpec();
    assert.equal('application/json' in spec[0].accept, false);
    assert.equal('text/json' in spec[0].accept, false);
    const allRegisteredExts = Object.values(spec[0].accept).flat();
    assert.equal(allRegisteredExts.includes('.vzcite'), true);
    for (const ext of allRegisteredExts) {
      assert.equal(
        ext.toLowerCase().endsWith('.json'),
        false,
        `PWA file_handler must never claim .json extension: ${ext}`
      );
    }
  });

  it('blocks .json, .vzdoc.json, .vzcite.json, and .vdoc.json from PWA OS launchQueue double-click while allowing .vz*, .vzcite, and .vzdesk (and preserving in-app Import)', () => {
    for (const fmt of VZ_FILE_FORMATS) {
      assert.equal(
        isAllowedPwaOsLaunchFileName(`contoh${fmt.extension}`),
        true,
        `Expected OS launch allowed for ${fmt.extension}`
      );
    }
    assert.equal(isAllowedPwaOsLaunchFileName('pustaka.vzcite'), true);
    assert.equal(isAllowedPwaOsLaunchFileName('pintasan.vzdesk'), true);

    // Explicitly blocked from OS double-click (zero conflict with developer JSON workflows)
    assert.equal(isAllowedPwaOsLaunchFileName('package.json'), false);
    assert.equal(isAllowedPwaOsLaunchFileName('tsconfig.json'), false);
    assert.equal(isAllowedPwaOsLaunchFileName('catatan.vzdoc.json'), false);
    assert.equal(isAllowedPwaOsLaunchFileName('pustaka.vzcite.json'), false);
    assert.equal(isAllowedPwaOsLaunchFileName('catatan.vdoc.json'), false);
    assert.equal(isAllowedPwaOsLaunchFileName('ARCHIVE.VZDOC.JSON'), false);
    assert.equal(isAllowedPwaOsLaunchFileName('LIBRARY.VZCITE.JSON'), false);
    assert.equal(isAllowedPwaOsLaunchFileName('DRAFT.VDOC.JSON'), false);

    // Still supported for explicit in-app Import button
    assert.equal(isSupportedVzEcosystemFileName('catatan.vzdoc.json'), true);
    assert.equal(isSupportedVzEcosystemFileName('pustaka.vzcite.json'), true);
    assert.equal(isSupportedVzEcosystemFileName('pustaka.vzcite'), true);

    const partitioned = partitionPwaOsLaunchFiles([
      { name: 'laporan.vzdoc' },
      { name: 'pustaka.vzcite' },
      { name: 'pintasan.vzdesk' },
      { name: 'arsip-lama.vzdoc.json' },
      { name: 'pustaka-lama.vzcite.json' },
      { name: 'draft.vdoc.json' },
      { name: 'package.json' },
      { name: 'notes.txt' },
    ]);
    assert.deepEqual(
      partitioned.allowed.map((f) => f.name),
      ['laporan.vzdoc', 'pustaka.vzcite', 'pintasan.vzdesk']
    );
    assert.deepEqual(
      partitioned.blockedJson.map((f) => f.name),
      ['arsip-lama.vzdoc.json', 'pustaka-lama.vzcite.json', 'draft.vdoc.json', 'package.json']
    );
    assert.deepEqual(
      partitioned.unsupported.map((f) => f.name),
      ['notes.txt']
    );
  });

  it('packs & unpacks native .vzcite ZIP v2 citation packages and supports legacy .vzcite.json backward compatibility', async () => {
    const {
      buildVzCitationLibraryPackage,
      parseCitationImportBytes,
      VZ_CITE_EXTENSION,
      VZ_CITE_MIME_TYPE,
      VZ_CITE_SUBDOMAIN,
    } = await import('./vzFileEcosystem');

    const pkg = await buildVzCitationLibraryPackage({
      title: 'Pustaka Sitasi Tesis',
      style: 'ieee',
      items: [
        {
          id: 'c1',
          bibtexKey: 'pratama2026',
          kind: 'journal',
          title: 'Arsitektur Kolaborasi Terbuka',
          authors: ['Pratama, Raka', 'Kusuma, Nadia'],
          year: '2026',
          venue: 'VZ Journal of Open Science',
          doi: '10.5281/zenodo.2026114',
        },
      ],
    });
    assert.equal(pkg.fileName, `pustaka-sitasi-tesis${VZ_CITE_EXTENSION}`);
    assert.equal(pkg.manifest.extension, VZ_CITE_EXTENSION);
    assert.equal(pkg.manifest.mimeType, VZ_CITE_MIME_TYPE);
    assert.equal(pkg.manifest.subdomain, VZ_CITE_SUBDOMAIN);

    // Parse via unified ecosystem parser (Global Open / Drag-and-Drop / PWA LaunchQueue)
    const ecoParsed = await parseVzEcosystemFile(pkg.bytes, pkg.fileName);
    assert.equal(ecoParsed.kind, 'package');
    assert.equal(ecoParsed.format.extension, '.vzcite');
    assert.equal(ecoParsed.restoredDoc.patch.docSettings?.citations?.style, 'ieee');
    assert.equal(ecoParsed.restoredDoc.patch.docSettings?.citations?.items.length, 1);

    // Parse via VZ Cite / Citation Manager dual-format parser
    const citeZipParsed = await parseCitationImportBytes(pkg.bytes, pkg.fileName);
    assert.equal(citeZipParsed.sourceKind, 'vzcite_zip');
    assert.equal(citeZipParsed.style, 'ieee');
    assert.equal(citeZipParsed.items.length, 1);

    // Backward-compatible legacy .vzcite.json parsing
    const legacyJsonBytes = new TextEncoder().encode(
      JSON.stringify({
        format: 'vz-cite-library',
        version: 1,
        style: 'harvard',
        items: [
          {
            id: 'c2',
            bibtexKey: 'santoso2025',
            kind: 'book',
            title: 'Metodologi Riset',
            authors: ['Santoso, Budi'],
            year: '2025',
            venue: 'Penerbit Akademik',
          },
        ],
      })
    );
    const citeJsonParsed = await parseCitationImportBytes(legacyJsonBytes, 'lama.vzcite.json');
    assert.equal(citeJsonParsed.sourceKind, 'vzcite_json');
    assert.equal(citeJsonParsed.style, 'harvard');
    assert.equal(citeJsonParsed.items.length, 1);
  });

  it('computes detailed side-by-side diff summary between cloud workspace doc and imported local .vz* package', async () => {
    const cloudDoc = makeDoc({
      id: 'doc-diff-1',
      type: 'docs',
      title: 'Laporan Q3',
      version: 2,
      docContent: '<p>Isi awal laporan kuartal ketiga di cloud.</p>',
    });
    const localDoc = makeDoc({
      id: 'doc-diff-1',
      type: 'docs',
      title: 'Laporan Q3 (Revisi Lokal)',
      version: 5,
      docContent: '<p>Isi baru hasil revisi lokal yang lebih panjang dengan tambahan paragraf evaluasi.</p>',
    });
    const pkg = await buildVzNativePackage(localDoc);
    const parsed = await parseVzEcosystemFile(pkg.bytes, pkg.fileName);
    assert.equal(parsed.kind, 'package');

    const diff = computeVzDocumentDiffSummary(cloudDoc, parsed);
    assert.equal(diff.titleChanged, true);
    assert.equal(diff.cloudVersion, 2);
    assert.equal(diff.localVersion, 5);
    assert.equal(diff.changedFields.length >= 2, true);
    assert.equal(diff.localSnippet.includes('revisi lokal'), true);
  });

  it('scopes UI labels, file picker <input accept>, and PWA manifest file_handlers per subdomain while keeping .vzdesk universal', () => {
    // 1. Check all 17 dedicated app subdomains
    for (const fmt of VZ_FILE_FORMATS) {
      const ctx = resolveHostContext(fmt.subdomain, '/', '');
      const descId = getScopedVzFilePickerDescriptor(ctx, 'id');
      const descEn = getScopedVzFilePickerDescriptor(ctx, 'en');

      assert.equal(descId.isScoped, true);
      assert.equal(descId.acceptString, `${fmt.extension},.vzdesk`);
      assert.equal(getVzFileInputAcceptString(ctx), `${fmt.extension},.vzdesk`);
      assert.equal(descId.sidebarFullLabel, `Buka ${fmt.extension} / .vzdesk`);
      assert.equal(descId.topbarFullLabel, `Buka ${fmt.extension}`);
      assert.equal(descId.toolbarLabel, `Impor ${fmt.extension} / .vzdesk`);
      assert.equal(descId.overlayBadgeText, `${fmt.extension} · .vzdesk`);
      assert.equal(descId.sidebarFullLabel.includes('.vz*'), false);
      assert.equal(descEn.sidebarFullLabel, `Open ${fmt.extension} / .vzdesk`);
      assert.equal(descEn.topbarFullLabel, `Open ${fmt.extension}`);
      assert.equal(descEn.toolbarLabel, `Import ${fmt.extension} / .vzdesk`);

      const pwaManifest = buildSubdomainWebManifest(ctx);
      const handlerAccept = (
        pwaManifest.file_handlers as Array<{ accept: Record<string, string[]> }>
      )[0].accept;
      assert.deepEqual(Object.values(handlerAccept).flat().sort(), ['.vzdesk', fmt.extension].sort());
    }

    // 2. Check cite.vz.gay and anf.vz.gay
    const citeCtx = resolveHostContext('cite.vz.gay', '/', '');
    const citeDesc = getScopedVzFilePickerDescriptor(citeCtx, 'id');
    assert.equal(citeDesc.acceptString, '.vzcite,.vzdesk');
    assert.equal(citeDesc.sidebarFullLabel, 'Buka .vzcite / .vzdesk');
    assert.equal(citeDesc.topbarFullLabel, 'Buka .vzcite');
    assert.equal(citeDesc.toolbarLabel, 'Impor .vzcite / .vzdesk');

    const anfCtx = resolveHostContext('anf.vz.gay', '/', '');
    const anfDesc = getScopedVzFilePickerDescriptor(anfCtx, 'id');
    assert.equal(anfDesc.acceptString, '.anf,.vzdesk');
    assert.equal(anfDesc.sidebarFullLabel, 'Buka .anf / .vzdesk');
    assert.equal(anfDesc.topbarFullLabel, 'Buka .anf');
    assert.equal(anfDesc.toolbarLabel, 'Impor .anf / .vzdesk');

    // 3. Hub (desk.vz.gay) and VZ Data (data.vz.gay) accept all 17 .vz* + .vzcite + .vzdesk
    for (const hubHost of ['desk.vz.gay', 'data.vz.gay']) {
      const hubCtx = resolveHostContext(hubHost, '/', '');
      const hubDesc = getScopedVzFilePickerDescriptor(hubCtx, 'id');
      assert.equal(hubDesc.isScoped, false);
      assert.equal(hubDesc.sidebarFullLabel, 'Buka Berkas .vz* / .vzdesk');
      assert.equal(hubDesc.topbarFullLabel, 'Buka .vz*');
      assert.equal(hubDesc.toolbarLabel, 'Impor .vz* / .vzdesk');
      for (const fmt of VZ_FILE_FORMATS) {
        assert.equal(hubDesc.acceptString.includes(fmt.extension), true);
      }
      assert.equal(hubDesc.acceptString.includes('.vzdesk'), true);
    }
  });

  it('rejects cross-app .vz* offline packages on dedicated subdomains while auto-redirecting cross-app .vzdesk shortcuts', async () => {
    const formsCtx = resolveHostContext('forms.vz.gay', '/', '');
    const hubCtx = resolveHostContext('desk.vz.gay', '/', '');

    const formDoc = makeDoc({ id: 'form-1', type: 'forms', title: 'Survei Kepuasan' });
    const sheetDoc = makeDoc({ id: 'sheet-1', type: 'sheets', title: 'Anggaran 2026' });

    const formPkg = await buildVzNativePackage(formDoc);
    const parsedFormPkg = await parseVzEcosystemFile(formPkg.bytes, formPkg.fileName);

    const sheetPkg = await buildVzNativePackage(sheetDoc);
    const parsedSheetPkg = await parseVzEcosystemFile(sheetPkg.bytes, sheetPkg.fileName);

    const sheetShortcut = buildVzCloudShortcut(sheetDoc);
    const parsedSheetShortcut = await parseVzEcosystemFile(
      sheetShortcut.bytes,
      sheetShortcut.fileName
    );

    // Matching .vzform on forms.vz.gay -> allowed with no redirect
    const formOnForms = validateVzImportForHostContext(parsedFormPkg, formsCtx, 'id');
    assert.equal(formOnForms.allowed, true);
    if (formOnForms.allowed) {
      assert.equal(formOnForms.redirectShortcutUrl, undefined);
    }

    // Cross-app .vzsheet on forms.vz.gay -> rejected with targetSubdomain 'sheets.vz.gay'
    const sheetOnForms = validateVzImportForHostContext(parsedSheetPkg, formsCtx, 'id');
    assert.equal(sheetOnForms.allowed, false);
    if (!sheetOnForms.allowed) {
      assert.equal(sheetOnForms.targetSubdomain, 'sheets.vz.gay');
      assert.equal(sheetOnForms.expectedExtension, '.vzform');
      assert.equal(sheetOnForms.actualExtension, '.vzsheet');
      assert.equal(sheetOnForms.reason.includes('sheets.vz.gay'), true);
    }

    // Cross-app .vzsheet on desk.vz.gay Hub -> allowed
    const sheetOnHub = validateVzImportForHostContext(parsedSheetPkg, hubCtx, 'id');
    assert.equal(sheetOnHub.allowed, true);

    // Cross-app .vzdesk shortcut (pointing to sheets.vz.gay) opened on forms.vz.gay -> allowed with automatic redirect to sheets.vz.gay
    const shortcutOnForms = validateVzImportForHostContext(parsedSheetShortcut, formsCtx, 'id');
    assert.equal(shortcutOnForms.allowed, true);
    if (shortcutOnForms.allowed) {
      assert.equal(shortcutOnForms.redirectSubdomain, 'sheets.vz.gay');
      assert.equal(shortcutOnForms.redirectShortcutUrl?.startsWith('https://sheets.vz.gay/?doc=sheet-1'), true);
    }
  });
});
