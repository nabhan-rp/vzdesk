import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookMarked,
  Check,
  CloudDownload,
  Copy,
  Crown,
  Download,
  FilePlus2,
  FileText,
  Globe2,
  Plus,
  Search,
  Share2,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  CitationItem,
  CitationSourceKind,
  CitationStyleId,
  DeskDocument,
  Language,
} from '../types/desk';
import {
  buildFormattedBibliographyMarkdown,
  CITATION_STYLE_OPTIONS,
  citationsToBibtex,
  citationsToRis,
  fetchMendeleyUserLibrary,
  formatBibliographyEntry,
  formatInTextCitation,
  formatLatexCiteCommand,
  lookupCrossrefByDoiOrQuery,
  STARTER_MENDELEY_CITE_LIBRARY,
} from '../utils/citationEngine';
import { downloadTextFile, slugifyFilename } from '../utils/download';
import { isCitationLibraryDocument } from '../utils/ownershipAndTags';
import {
  CITE_PERSONAL_LIBRARY_STORAGE_KEY,
  downloadVzCitationLibraryPackage,
  parseCitationImportBytes,
} from '../utils/vzFileEcosystem';
import { uploadCitationAssetToWorkspace } from '../utils/workspaceAssets';

const CITE_LIBRARY_STORAGE_KEY = CITE_PERSONAL_LIBRARY_STORAGE_KEY;

interface CiteWorkspaceViewProps {
  lang: Language;
  documents: DeskDocument[];
  onInsertCitationIntoDoc: (
    docId: string,
    citation: CitationItem,
    style: CitationStyleId
  ) => void;
  onCreateAcademicDocWithBibliography: (
    citations: CitationItem[],
    style: CitationStyleId
  ) => void;
  onShareCitationLibrary?: (
    citations: CitationItem[],
    style: CitationStyleId,
    title?: string
  ) => Promise<void>;
  onOpenShareModal?: (doc: DeskDocument) => void;
  onOpenDoc: (docId: string) => void;
  onBackToDesk: () => void;
}

function loadStoredLibrary(): CitationItem[] {
  try {
    const raw = window.localStorage.getItem(CITE_LIBRARY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CitationItem[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore storage read error
  }
  return STARTER_MENDELEY_CITE_LIBRARY;
}

export const CiteWorkspaceView: React.FC<CiteWorkspaceViewProps> = ({
  lang,
  documents,
  onInsertCitationIntoDoc,
  onCreateAcademicDocWithBibliography,
  onShareCitationLibrary,
  onOpenShareModal,
  onOpenDoc,
  onBackToDesk,
}) => {
  const [library, setLibrary] = useState<CitationItem[]>(() => loadStoredLibrary());
  const [style, setStyle] = useState<CitationStyleId>('apa');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'library' | 'doi' | 'mendeley' | 'manual'>('library');
  const [sharingLibrary, setSharingLibrary] = useState(false);

  // Target VZ Docs selector for 1-click insertion
  const docsList = useMemo(
    () => documents.filter((d) => d.type === 'docs'),
    [documents]
  );
  const sharedCitationFiles = useMemo(
    () => documents.filter((d) => !d.deletedAt && isCitationLibraryDocument(d)),
    [documents]
  );
  const [selectedDocId, setSelectedDocId] = useState<string>(() => docsList[0]?.id || '');

  useEffect(() => {
    if (!selectedDocId && docsList[0]) {
      setSelectedDocId(docsList[0].id);
    }
  }, [docsList, selectedDocId]);

  // Persist personal VZ Cite library in localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(CITE_LIBRARY_STORAGE_KEY, JSON.stringify(library));
    } catch {
      // ignore quota error
    }
  }, [library]);

  useEffect(() => {
    const handleExternalSync = () => {
      setLibrary(loadStoredLibrary());
    };
    window.addEventListener('vz:cite-library-updated', handleExternalSync);
    return () => window.removeEventListener('vz:cite-library-updated', handleExternalSync);
  }, []);

  // DOI Lookup state
  const [doiInput, setDoiInput] = useState('');
  const [doiLoading, setDoiLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Mendeley API state
  const [mendeleyToken, setMendeleyToken] = useState('');
  const [mendeleyQuery, setMendeleyQuery] = useState('');
  const [mendeleyLoading, setMendeleyLoading] = useState(false);
  const [mendeleyResults, setMendeleyResults] = useState<CitationItem[]>([]);

  // Manual entry state
  const [manualTitle, setManualTitle] = useState('');
  const [manualAuthors, setManualAuthors] = useState('');
  const [manualYear, setManualYear] = useState(String(new Date().getFullYear()));
  const [manualVenue, setManualVenue] = useState('');
  const [manualKind, setManualKind] = useState<CitationSourceKind>('journal');
  const [manualDoi, setManualDoi] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredLibrary = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return library;
    return library.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.authors.join(' ').toLowerCase().includes(q) ||
        item.venue.toLowerCase().includes(q) ||
        item.year.includes(q) ||
        (item.doi || '').toLowerCase().includes(q) ||
        item.bibtexKey.toLowerCase().includes(q)
    );
  }, [library, searchQuery]);

  const addCitationToLibrary = (item: CitationItem) => {
    setLibrary((prev) => {
      if (prev.some((c) => c.bibtexKey === item.bibtexKey || (item.doi && c.doi === item.doi))) {
        return prev;
      }
      return [item, ...prev];
    });
  };

  const handleLookupDoi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doiInput.trim()) return;
    setDoiLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const results = await lookupCrossrefByDoiOrQuery(doiInput.trim());
      const found = results[0];
      if (!found) {
        setErrorMsg(
          lang === 'id'
            ? 'DOI tidak ditemukan di Crossref. Periksa kembali format DOI (contoh: 10.1145/362025.362099).'
            : 'DOI not found on Crossref. Check the DOI format.'
        );
      } else {
        addCitationToLibrary(found);
        setDoiInput('');
        setStatusMsg(
          lang === 'id'
            ? `Referensi "${found.title}" berhasil ditambahkan ke pustaka cite.vz.gay.`
            : `Reference "${found.title}" added to cite.vz.gay library.`
        );
        setActiveTab('library');
      }
    } catch {
      setErrorMsg(
        lang === 'id' ? 'Gagal menghubungi API Crossref.' : 'Failed to reach Crossref API.'
      );
    } finally {
      setDoiLoading(false);
    }
  };

  const handleMendeleySync = async (e: React.FormEvent) => {
    e.preventDefault();
    setMendeleyLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const rawItems = await fetchMendeleyUserLibrary(mendeleyToken.trim());
      const q = mendeleyQuery.trim().toLowerCase();
      const filtered = q
        ? rawItems.filter(
            (item) =>
              item.title.toLowerCase().includes(q) ||
              item.authors.join(' ').toLowerCase().includes(q) ||
              item.venue.toLowerCase().includes(q)
          )
        : rawItems;
      if (filtered.length === 0) {
        setErrorMsg(
          lang === 'id'
            ? 'Tidak ada dokumen Mendeley yang cocok atau pustaka Mendeley kosong.'
            : 'No matching Mendeley documents found.'
        );
      } else {
        setMendeleyResults(filtered);
        setStatusMsg(
          lang === 'id'
            ? `Berhasil memuat ${filtered.length} referensi dari Mendeley API.`
            : `Loaded ${filtered.length} references from Mendeley API.`
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : lang === 'id'
          ? 'Gagal menyambung ke Mendeley API.'
          : 'Failed to connect to Mendeley API.'
      );
    } finally {
      setMendeleyLoading(false);
    }
  };

  const handleAddManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTitle.trim() || !manualAuthors.trim()) return;
    const authors = manualAuthors
      .split(';')
      .map((a) => a.trim())
      .filter(Boolean);
    const firstSurname = (authors[0] || 'author')
      .split(/[,\s]+/)[0]
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    const cleanYear = manualYear.trim() || String(new Date().getFullYear());
    const item: CitationItem = {
      id: `cite-${Date.now().toString(36)}`,
      bibtexKey: `${firstSurname || 'ref'}${cleanYear}${Math.floor(Math.random() * 90 + 10)}`,
      kind: manualKind,
      title: manualTitle.trim(),
      authors,
      year: cleanYear,
      venue: manualVenue.trim() || 'VZ Journal of Open Science (journal.vz.gay)',
      doi: manualDoi.trim() || undefined,
    };
    addCitationToLibrary(item);
    setManualTitle('');
    setManualAuthors('');
    setManualVenue('');
    setManualDoi('');
    setStatusMsg(
      lang === 'id'
        ? `Referensi manual "${item.title}" disimpan ke pustaka cite.vz.gay.`
        : `Manual reference "${item.title}" saved to cite.vz.gay library.`
    );
    setActiveTab('library');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const buf = await file.arrayBuffer();
      const { items: parsed, style: importedStyle } = await parseCitationImportBytes(
        new Uint8Array(buf),
        file.name
      );
      if (parsed.length === 0) {
        setErrorMsg(
          lang === 'id'
            ? 'Tidak ada entri valid ditemukan di berkas .bib / .ris / .vzcite.'
            : 'No valid entries found in the .bib / .ris / .vzcite file.'
        );
      } else {
        parsed.forEach(addCitationToLibrary);
        if (importedStyle) {
          setStyle(importedStyle);
        }
        setStatusMsg(
          lang === 'id'
            ? `Berhasil mengimpor ${parsed.length} referensi dari ${file.name}.`
            : `Imported ${parsed.length} references from ${file.name}.`
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : lang === 'id'
          ? 'Gagal membaca berkas sitasi.'
          : 'Failed to read citation file.'
      );
    }
    e.target.value = '';
  };

  const handleExportVzCitePackage = async () => {
    setErrorMsg(null);
    try {
      const res = await downloadVzCitationLibraryPackage({
        items: library,
        style,
        title: 'vz-cite-library',
      });
      setStatusMsg(
        lang === 'id'
          ? `Paket pustaka sitasi ${res.fileName} berhasil diunduh (${(res.byteSize / 1024).toFixed(1)} KB · ZIP v2 SHA-256).`
          : `Downloaded citation library package ${res.fileName} (${(res.byteSize / 1024).toFixed(1)} KB · ZIP v2 SHA-256).`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : lang === 'id'
          ? 'Gagal mengemas pustaka .vzcite.'
          : 'Failed to package .vzcite library.'
      );
    }
  };

  const handleTriggerShareLibrary = async () => {
    if (!onShareCitationLibrary || sharingLibrary) return;
    setSharingLibrary(true);
    setErrorMsg(null);
    try {
      await onShareCitationLibrary(library, style);
      setStatusMsg(
        lang === 'id'
          ? 'Berkas Pustaka Sitasi dibuat — atur berbagi 4-tier atau transfer kepemilikan di modal.'
          : 'Citation Library file created — configure 4-tier sharing or transfer ownership in the modal.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : lang === 'id'
          ? 'Gagal membuat berkas pustaka sitasi bersama.'
          : 'Failed to create shareable citation library file.'
      );
    } finally {
      setSharingLibrary(false);
    }
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      data-testid="cite-workspace-view"
      className="mx-auto max-w-6xl px-4 sm:px-6 py-6 sm:py-8 space-y-6"
    >
      {/* Subdomain Hero Banner */}
      <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900/60 bg-gradient-to-br from-indigo-50 via-white to-blue-50 dark:from-indigo-950/40 dark:via-slate-900 dark:to-slate-900 p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
              <span className="inline-flex items-center gap-1.5 font-mono">
                <BookMarked className="h-4 w-4" />
                cite.vz.gay
              </span>
              <span className="text-slate-300 dark:text-slate-600">·</span>
              <span>
                {lang === 'id'
                  ? 'Manajer Referensi & Sitasi Internal VZ Desk'
                  : 'VZ Desk Internal Reference & Citation Manager'}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              {lang === 'id'
                ? 'VZ Cite — Pustaka Sitasi Akademik, Mendeley API & Sinergi OJS'
                : 'VZ Cite — Academic Reference Library, Mendeley API & OJS Synergy'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-3xl">
              {lang === 'id'
                ? 'Alternatif gratis & legal bagi mahasiswa dan peneliti tanpa lisensi office berbayar. Impor dari Mendeley API, DOI Crossref, BibTeX (.bib), RIS (.ris), atau paket asli .vzcite, lalu sisipkan sitasi APA/IEEE/Harvard/Chicago langsung ke VZ Docs dan portal jurnal OJS journal.vz.gay.'
                : 'Free, student-friendly academic citation manager. Import via Mendeley API, Crossref DOI, BibTeX (.bib), RIS (.ris), or native .vzcite packages, and insert APA/IEEE/Harvard/Chicago citations directly into VZ Docs and journal.vz.gay.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onShareCitationLibrary && (
              <button
                type="button"
                data-testid="cite-share-library-btn"
                disabled={sharingLibrary || library.length === 0}
                onClick={() => void handleTriggerShareLibrary()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                <Share2 className="h-4 w-4" />
                {sharingLibrary
                  ? lang === 'id'
                    ? 'Menyiapkan...'
                    : 'Preparing...'
                  : lang === 'id'
                  ? 'Bagikan & Transfer Berkas Sitasi'
                  : 'Share & Transfer Citation File'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onCreateAcademicDocWithBibliography(library, style)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              <FilePlus2 className="h-4 w-4" />
              {lang === 'id' ? 'Buat Naskah Docs + Daftar Pustaka' : 'New Docs Paper + Bibliography'}
            </button>
            <a
              href="https://journal.vz.gay"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <Globe2 className="h-3.5 w-3.5 text-emerald-600" />
              journal.vz.gay (OJS)
              <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
            </a>
            <button
              type="button"
              onClick={onBackToDesk}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
            >
              {lang === 'id' ? 'Ke Hub VZ Desk' : 'Back to VZ Desk'}
            </button>
          </div>
        </div>
      </div>

      {/* Controls Bar: Style, Target VZ Docs, Import/Export */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            {lang === 'id' ? 'Gaya Sitasi:' : 'Citation Style:'}
            <select
              value={style}
              onChange={(e) => setStyle(e.target.value as CitationStyleId)}
              className="ml-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100"
            >
              {CITATION_STYLE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            {lang === 'id' ? 'Target Dokumen VZ Docs:' : 'Target VZ Docs:'}
            <select
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              className="ml-2 max-w-[240px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100"
            >
              {docsList.length === 0 ? (
                <option value="">
                  {lang === 'id' ? '(Belum ada berkas VZ Docs)' : '(No VZ Docs files yet)'}
                </option>
              ) : (
                docsList.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))
              )}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0">
            <Upload className="h-3.5 w-3.5 text-blue-600" />
            {lang === 'id' ? 'Impor .bib / .ris / .vzcite' : 'Import .bib / .ris / .vzcite'}
            <input
              type="file"
              accept=".bib,.ris,.vzcite,.vzcite.json,.json,.txt"
              onChange={handleImportFile}
              className="hidden"
            />
          </label>
          <button
            type="button"
            data-testid="cite-export-vzcite-btn"
            onClick={() => void handleExportVzCitePackage()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-mono font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            title={
              lang === 'id'
                ? 'Unduh paket asli VZ Cite (.vzcite · ZIP Open Package v2 SHA-256)'
                : 'Download native VZ Cite package (.vzcite · ZIP Open Package v2 SHA-256)'
            }
          >
            <Download className="h-3.5 w-3.5 text-blue-600" />
            .vzcite
          </button>
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                slugifyFilename('vz-cite-library', 'bib'),
                citationsToBibtex(library),
                'application/x-bibtex;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-emerald-600" />
            .bib
          </button>
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                slugifyFilename('vz-cite-library', 'ris'),
                citationsToRis(library),
                'application/x-research-info-systems;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-indigo-600" />
            .ris (Mendeley/Zotero)
          </button>
          <button
            type="button"
            data-testid="cite-save-ris-assets-btn"
            onClick={async () => {
              const res = await uploadCitationAssetToWorkspace({
                fileName: slugifyFilename('vz-cite-library', 'ris'),
                format: 'ris',
                content: citationsToRis(library),
              });
              setStatusMsg(res.message[lang]);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 cursor-pointer"
            title={
              lang === 'id'
                ? 'Simpan dataset .ris ke /assets (deduplikasi SHA-256 R2)'
                : 'Save .ris dataset to /assets (R2 SHA-256 deduplicated)'
            }
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{lang === 'id' ? 'Simpan .ris ke /assets' : 'Save .ris to /assets'}</span>
          </button>
          <button
            type="button"
            data-testid="cite-save-bib-assets-btn"
            onClick={async () => {
              const res = await uploadCitationAssetToWorkspace({
                fileName: slugifyFilename('vz-cite-library', 'bib'),
                format: 'bib',
                content: citationsToBibtex(library),
              });
              setStatusMsg(res.message[lang]);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 cursor-pointer"
            title={
              lang === 'id'
                ? 'Simpan dataset .bib ke /assets (deduplikasi SHA-256 R2)'
                : 'Save .bib dataset to /assets (R2 SHA-256 deduplicated)'
            }
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{lang === 'id' ? 'Simpan .bib ke /assets' : 'Save .bib to /assets'}</span>
          </button>
        </div>
      </div>

      {/* Shared Citation Files (4-Tier Sharing & Ownership Transfer) */}
      {sharedCitationFiles.length > 0 && (
        <div
          data-testid="cite-shared-files-panel"
          className="rounded-xl border border-blue-200/80 dark:border-blue-900/50 bg-blue-50/40 dark:bg-blue-950/20 p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
              <Share2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>
                {lang === 'id'
                  ? `Berkas Pustaka Sitasi Bersama (${sharedCitationFiles.length})`
                  : `Shared Citation Library Files (${sharedCitationFiles.length})`}
              </span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {lang === 'id'
                ? 'Mendukung Berbagi 4-Tier & Transfer Kepemilikan'
                : 'Supports 4-Tier Sharing & Ownership Transfer'}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {sharedCitationFiles.map((fileDoc) => {
              const citeCount = fileDoc.docSettings?.citations?.items?.length || 0;
              return (
                <div
                  key={fileDoc.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {fileDoc.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {citeCount} {lang === 'id' ? 'sitasi' : 'citations'} ·{' '}
                      {lang === 'id' ? 'Pemilik:' : 'Owner:'} {fileDoc.ownerName}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {citeCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const items = fileDoc.docSettings?.citations?.items || [];
                          items.forEach(addCitationToLibrary);
                          setStatusMsg(
                            lang === 'id'
                              ? `Memuat ${items.length} sitasi dari "${fileDoc.title}".`
                              : `Loaded ${items.length} citations from "${fileDoc.title}".`
                          );
                        }}
                        className="px-2 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {lang === 'id' ? 'Muat' : 'Load'}
                      </button>
                    )}
                    {onOpenShareModal && (
                      <button
                        type="button"
                        data-testid={`cite-file-share-btn-${fileDoc.id}`}
                        onClick={() => onOpenShareModal(fileDoc)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                      >
                        <Crown className="w-3 h-3" />
                        <span>{lang === 'id' ? 'Bagikan / Transfer' : 'Share / Transfer'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Feedback Banner */}
      {statusMsg && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-2.5 text-xs font-medium text-rose-800 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'library', label: lang === 'id' ? `Pustaka Saya (${library.length})` : `My Library (${library.length})` },
          { id: 'doi', label: lang === 'id' ? 'Impor Otomatis via DOI Crossref' : 'Auto-Import Crossref DOI' },
          { id: 'mendeley', label: lang === 'id' ? 'Sinkronisasi Mendeley Cloud API' : 'Mendeley Cloud API Sync' },
          { id: 'manual', label: lang === 'id' ? '+ Tambah Referensi Manual' : '+ Add Manual Reference' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as typeof activeTab)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === tab.id
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Library */}
      {activeTab === 'library' && (
        <div className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                lang === 'id'
                  ? 'Cari judul, penulis, jurnal, tahun, atau DOI...'
                  : 'Search title, author, journal, year, or DOI...'
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-3">
            {filteredLibrary.map((item, idx) => {
              const inText = formatInTextCitation(item, style, idx + 1);
              const fullRef = formatBibliographyEntry(item, style, idx + 1);
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-indigo-600 dark:text-indigo-400">
                        <span>@{item.bibtexKey}</span>
                        <span className="text-slate-300 dark:text-slate-600">·</span>
                        <span className="uppercase">{item.kind}</span>
                        <span>· {item.year}</span>
                        {item.doi && <span>· DOI: {item.doi}</span>}
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {item.authors.join('; ')} — <span className="italic">{item.venue}</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {selectedDocId && (
                        <button
                          type="button"
                          onClick={() => {
                            onInsertCitationIntoDoc(selectedDocId, item, style);
                            setStatusMsg(
                              lang === 'id'
                                ? `Sitasi ${inText} disisipkan ke dokumen VZ Docs terpilih.`
                                : `Inserted ${inText} into selected VZ Docs document.`
                            );
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-600 hover:bg-blue-700 px-2.5 py-1.5 text-xs font-semibold text-white"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          {lang === 'id' ? 'Sisipkan ke Docs' : 'Insert to Docs'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCopyText(`in-${item.id}`, inText)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {copiedId === `in-${item.id}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {inText}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyText(`latex-${item.id}`, formatLatexCiteCommand(item))}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 dark:border-indigo-700/60 bg-indigo-50/70 dark:bg-indigo-950/30 px-2.5 py-1.5 text-xs font-mono font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
                        title={lang === 'id' ? 'Salin perintah LaTeX \\cite' : 'Copy LaTeX \\cite command'}
                      >
                        {copiedId === `latex-${item.id}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {formatLatexCiteCommand(item)}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyText(`full-${item.id}`, fullRef)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {copiedId === `full-${item.id}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {lang === 'id' ? 'Salin Daftar Pustaka' : 'Copy Entry'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setLibrary((prev) => prev.filter((c) => c.id !== item.id))}
                        className="inline-flex items-center justify-center rounded-lg border border-rose-200 dark:border-rose-900/50 p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        title={lang === 'id' ? 'Hapus referensi' : 'Remove reference'}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-xs text-slate-700 dark:text-slate-300 font-serif">
                    {fullRef}
                  </div>
                </div>
              );
            })}
          </div>

          {library.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {lang === 'id'
                    ? `Pratinjau Daftar Pustaka Lengkap (${style.toUpperCase()})`
                    : `Full Bibliography Preview (${style.toUpperCase()})`}
                </h4>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(
                      'all-bib',
                      buildFormattedBibliographyMarkdown(library, style, lang)
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-white px-2.5 py-1 text-xs font-semibold text-white dark:text-slate-900"
                >
                  {copiedId === 'all-bib' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {lang === 'id' ? 'Salin Semua Daftar Pustaka' : 'Copy Full Bibliography'}
                </button>
              </div>
              <pre className="whitespace-pre-wrap text-xs text-slate-700 dark:text-slate-300 font-serif">
                {buildFormattedBibliographyMarkdown(library, style, lang)}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Crossref DOI */}
      {activeTab === 'doi' && (
        <form
          onSubmit={handleLookupDoi}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {lang === 'id'
                ? 'Ambil Metadata Artikel Ilmiah Otomatis via DOI (Crossref API)'
                : 'Fetch Academic Paper Metadata Automatically via Crossref DOI'}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {lang === 'id'
                ? 'Masukkan nomor DOI jurnal/prosiding (contoh: 10.1038/nature12373) untuk mengisi penulis, tahun, penerbit, dan halaman secara otomatis.'
                : 'Enter a journal or conference DOI (e.g. 10.1038/nature12373) to auto-populate authors, year, venue, and pages.'}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={doiInput}
              onChange={(e) => setDoiInput(e.target.value)}
              placeholder="10.1145/362025.362099 atau https://doi.org/..."
              className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={doiLoading || !doiInput.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white"
            >
              <CloudDownload className="h-4 w-4" />
              {doiLoading
                ? lang === 'id'
                  ? 'Mengambil...'
                  : 'Fetching...'
                : lang === 'id'
                ? 'Impor DOI'
                : 'Import DOI'}
            </button>
          </div>
        </form>
      )}

      {/* Tab 3: Mendeley API */}
      {activeTab === 'mendeley' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {lang === 'id'
                ? 'Integrasi Mendeley Cloud API (Alternatif Plugin Word / LibreOffice)'
                : 'Mendeley Cloud API Integration'}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {lang === 'id'
                ? 'Masukkan Access Token Mendeley OAuth2 Anda (hanya digunakan langsung dari peramban ke api.mendeley.com, tidak disimpan di server VZ Desk) untuk menarik pustaka referensi Anda.'
                : 'Enter your Mendeley OAuth2 Access Token (used client-side directly against api.mendeley.com, never persisted on VZ Desk servers) to sync your Mendeley library.'}
            </p>
          </div>
          <form onSubmit={handleMendeleySync} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="password"
              value={mendeleyToken}
              onChange={(e) => setMendeleyToken(e.target.value)}
              placeholder="Mendeley OAuth2 Access Token"
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              value={mendeleyQuery}
              onChange={(e) => setMendeleyQuery(e.target.value)}
              placeholder={lang === 'id' ? 'Filter kata kunci (opsional)...' : 'Keyword filter (optional)...'}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={mendeleyLoading || !mendeleyToken.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white"
            >
              <CloudDownload className="h-4 w-4" />
              {mendeleyLoading
                ? lang === 'id'
                  ? 'Menarik Pustaka...'
                  : 'Syncing...'
                : lang === 'id'
                ? 'Tarik dari Mendeley API'
                : 'Sync Mendeley Library'}
            </button>
          </form>

          {mendeleyResults.length > 0 && (
            <div className="space-y-2 pt-2">
              {mendeleyResults.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {item.authors.join('; ')} ({item.year}) · {item.venue}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      addCitationToLibrary(item);
                      setStatusMsg(`"${item.title}" disimpan ke pustaka cite.vz.gay.`);
                    }}
                    className="shrink-0 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white"
                  >
                    + Simpan
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Manual */}
      {activeTab === 'manual' && (
        <form
          onSubmit={handleAddManual}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
        >
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {lang === 'id' ? 'Tambah Entri Referensi Manual' : 'Add Manual Reference Entry'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={manualTitle}
              onChange={(e) => setManualTitle(e.target.value)}
              placeholder={lang === 'id' ? 'Judul karya ilmiah / buku *' : 'Paper / Book title *'}
              className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              required
              value={manualAuthors}
              onChange={(e) => setManualAuthors(e.target.value)}
              placeholder={lang === 'id' ? 'Penulis (pisahkan dengan ; contoh: Pratama, Raka; Kusuma, Nadia) *' : 'Authors (separate with ; e.g. Doe, Jane; Smith, John) *'}
              className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              value={manualVenue}
              onChange={(e) => setManualVenue(e.target.value)}
              placeholder={lang === 'id' ? 'Nama Jurnal / Penerbit / Konferensi' : 'Journal / Publisher / Conference'}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={manualYear}
                onChange={(e) => setManualYear(e.target.value)}
                placeholder="2026"
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
              <select
                value={manualKind}
                onChange={(e) => setManualKind(e.target.value as CitationSourceKind)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="journal">Journal</option>
                <option value="conference">Conference</option>
                <option value="book">Book</option>
                <option value="thesis">Thesis</option>
                <option value="webpage">Webpage</option>
              </select>
            </div>
            <input
              type="text"
              value={manualDoi}
              onChange={(e) => setManualDoi(e.target.value)}
              placeholder="DOI (opsional, contoh: 10.5281/zenodo.2026114)"
              className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-4 w-4" />
              {lang === 'id' ? 'Simpan ke Pustaka cite.vz.gay' : 'Save to cite.vz.gay Library'}
            </button>
          </div>
        </form>
      )}

      {/* Quick Open Recent Docs Strip */}
      {docsList.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
            {lang === 'id' ? 'Buka Langsung Naskah VZ Docs Anda' : 'Open Your VZ Docs Manuscripts'}
          </h4>
          <div className="flex flex-wrap gap-2">
            {docsList.slice(0, 6).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => onOpenDoc(d.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 hover:text-blue-600"
              >
                <FileText className="h-3.5 w-3.5 text-blue-600" />
                {d.title}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
