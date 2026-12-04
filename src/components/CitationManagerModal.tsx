import { useState } from 'react';
import {
  BookOpen,
  Check,
  Download,
  ExternalLink,
  FileCode2,
  Globe,
  Link2,
  Plus,
  Quote,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  CitationItem,
  CitationSourceKind,
  CitationStyleId,
  DocCitationsConfig,
  Language,
} from '../types/desk';
import {
  buildFormattedBibliographyMarkdown,
  CITATION_STYLE_OPTIONS,
  exportCitationsToBibtex,
  exportCitationsToRis,
  fetchMendeleyUserLibrary,
  formatBibliographyEntry,
  formatInTextCitation,
  formatLatexCiteCommand,
  lookupCrossrefByDoiOrQuery,
  STARTER_MENDELEY_CITE_LIBRARY,
} from '../utils/citationEngine';
import { downloadTextFile, slugifyFilename } from '../utils/download';
import {
  downloadVzCitationLibraryPackage,
  parseCitationImportBytes,
} from '../utils/vzFileEcosystem';

interface CitationManagerModalProps {
  isOpen: boolean;
  lang: Language;
  docTitle?: string;
  citationsConfig?: DocCitationsConfig;
  onChangeCitationsConfig?: (next: DocCitationsConfig) => void;
  style?: CitationStyleId;
  autoAppendBibliography?: boolean;
  items?: CitationItem[];
  onChangeStyle?: (style: CitationStyleId) => void;
  onToggleAutoBibliography?: (enabled?: boolean) => void;
  onUpdateItems?: (items: CitationItem[]) => void;
  onInsertInTextCitation?: (
    item: CitationItem,
    index: number,
    formattedInText: string
  ) => void;
  onInsertBibliographyBlock?: (formattedBibMarkdown: string) => void;
  onClose: () => void;
}

type CiteTab = 'library' | 'mendeley' | 'doi_lookup' | 'manual';

export function CitationManagerModal({
  isOpen,
  lang,
  docTitle = 'vz-cite-library',
  citationsConfig,
  onChangeCitationsConfig,
  style,
  autoAppendBibliography,
  items,
  onChangeStyle,
  onToggleAutoBibliography,
  onUpdateItems,
  onInsertInTextCitation,
  onInsertBibliographyBlock,
  onClose,
}: CitationManagerModalProps) {
  const [localConfig, setLocalConfig] = useState<DocCitationsConfig>({
    style: 'apa',
    autoAppendBibliography: true,
    items: STARTER_MENDELEY_CITE_LIBRARY,
  });

  const activeConfig: DocCitationsConfig = citationsConfig ?? {
    style: style ?? localConfig.style,
    autoAppendBibliography: autoAppendBibliography ?? localConfig.autoAppendBibliography,
    items: items ?? localConfig.items,
  };
  const updateConfig = (next: DocCitationsConfig) => {
    setLocalConfig(next);
    onChangeCitationsConfig?.(next);
    if (next.style !== activeConfig.style) {
      onChangeStyle?.(next.style);
    }
    if (next.autoAppendBibliography !== activeConfig.autoAppendBibliography) {
      onToggleAutoBibliography?.(next.autoAppendBibliography);
    }
    if (next.items !== activeConfig.items) {
      onUpdateItems?.(next.items);
    }
  };

  const [tab, setTab] = useState<CiteTab>('library');
  const [mendeleyToken, setMendeleyToken] = useState('');
  const [mendeleyLoading, setMendeleyLoading] = useState(false);
  const [doiQuery, setDoiQuery] = useState('10.1145/362025.362099');
  const [crossrefResults, setCrossrefResults] = useState<CitationItem[]>([]);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Manual Entry Form
  const [manualTitle, setManualTitle] = useState('');
  const [manualAuthors, setManualAuthors] = useState('');
  const [manualYear, setManualYear] = useState('2026');
  const [manualVenue, setManualVenue] = useState('journal.vz.gay — VZ Journal of Open Science');
  const [manualDoi, setManualDoi] = useState('');
  const [manualKind, setManualKind] = useState<CitationSourceKind>('journal');

  if (!isOpen) return null;

  const mergeIncomingItems = (incoming: CitationItem[], sourceLabel: string) => {
    if (incoming.length === 0) {
      setErrorMessage(
        lang === 'id'
          ? `Tidak ditemukan entri referensi valid dari ${sourceLabel}.`
          : `No valid reference entries found from ${sourceLabel}.`
      );
      return;
    }
    const existingKeys = new Set(
      activeConfig.items.map((i) => (i.doi || i.title).toLowerCase())
    );
    const deduped = incoming.filter(
      (i) => !existingKeys.has((i.doi || i.title).toLowerCase())
    );
    const merged = [...deduped, ...activeConfig.items];
    updateConfig({
      ...activeConfig,
      items: merged,
    });
    setErrorMessage(null);
    setStatusMessage(
      lang === 'id'
        ? `Berhasil menambahkan ${deduped.length} referensi dari ${sourceLabel} ke Pustaka cite.vz.gay.`
        : `Successfully added ${deduped.length} references from ${sourceLabel} to cite.vz.gay Library.`
    );
    setTab('library');
  };

  const handleImportBibOrRisFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const buf = await file.arrayBuffer();
      const { items: parsed, sourceKind } = await parseCitationImportBytes(
        new Uint8Array(buf),
        file.name
      );
      const sourceLabel =
        sourceKind === 'vzcite_zip'
          ? 'VZ Cite Package (.vzcite)'
          : sourceKind === 'vzcite_json'
          ? 'VZ Cite Library (.vzcite.json)'
          : sourceKind === 'ris'
          ? 'Mendeley RIS (.ris)'
          : 'BibTeX (.bib)';
      mergeIncomingItems(parsed, sourceLabel);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : lang === 'id'
          ? 'Gagal membaca berkas referensi.'
          : 'Failed to read reference file.'
      );
    }
    e.target.value = '';
  };

  const handleExportVzCiteFromModal = async () => {
    setErrorMessage(null);
    try {
      const res = await downloadVzCitationLibraryPackage({
        items: activeConfig.items,
        style: activeConfig.style,
        title: docTitle || 'vz-cite-library',
      });
      setStatusMessage(
        lang === 'id'
          ? `Paket ${res.fileName} berhasil diunduh (${(res.byteSize / 1024).toFixed(1)} KB).`
          : `Downloaded ${res.fileName} (${(res.byteSize / 1024).toFixed(1)} KB).`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : lang === 'id'
          ? 'Gagal mengemas pustaka .vzcite.'
          : 'Failed to package .vzcite library.'
      );
    }
  };

  const handleConnectMendeleyApi = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    setMendeleyLoading(true);
    try {
      const items = await fetchMendeleyUserLibrary(mendeleyToken);
      mergeIncomingItems(items, 'Mendeley Cloud API');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal menghubungi API Mendeley.'
      );
    } finally {
      setMendeleyLoading(false);
    }
  };

  const handleCrossrefLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    setLookupLoading(true);
    try {
      const results = await lookupCrossrefByDoiOrQuery(doiQuery);
      setCrossrefResults(results);
      if (results.length === 0) {
        setErrorMessage(
          lang === 'id'
            ? 'DOI atau judul tidak ditemukan di indeks Crossref.'
            : 'DOI or title not found in Crossref index.'
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal mencari DOI di Crossref.'
      );
    } finally {
      setLookupLoading(false);
    }
  };

  const handleAddManualCitation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTitle.trim()) return;
    const authors = manualAuthors
      .split(';')
      .map((a) => a.trim())
      .filter(Boolean);
    const firstFamily = (authors[0] || 'penulis')
      .split(',')[0]
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    const newItem: CitationItem = {
      id: `man-${Date.now().toString(36)}`,
      bibtexKey: `${firstFamily}${manualYear || '2026'}`,
      kind: manualKind,
      title: manualTitle.trim(),
      authors: authors.length > 0 ? authors : ['Anonim'],
      year: manualYear.trim() || '2026',
      venue: manualVenue.trim() || 'journal.vz.gay',
      doi: manualDoi.trim() || undefined,
    };
    mergeIncomingItems([newItem], lang === 'id' ? 'Entri Manual' : 'Manual Entry');
    setManualTitle('');
    setManualAuthors('');
    setManualDoi('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/60 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
      aria-label="VZ Cite & Mendeley Reference Manager"
    >
      <div className="w-full max-w-5xl max-h-[90dvh] rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                  VZ Cite — Reference & Mendeley Manager
                </h2>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300">
                  cite.vz.gay
                </span>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  Synergy: journal.vz.gay (OJS)
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {lang === 'id'
                  ? 'Solusi sitasi ilmiah legal bagi mahasiswa & peneliti — Mendeley API, Crossref DOI, .vzcite, BibTeX (.bib) & RIS (.ris)'
                  : 'Legal academic citation manager for students & researchers — Mendeley API, Crossref DOI, .vzcite, BibTeX (.bib) & RIS (.ris)'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close citation manager"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Citation Style & Action Strip */}
        <div className="px-4 sm:px-6 py-2.5 bg-[#FAFAFA] dark:bg-[#0E1117] border-b border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'library', label: lang === 'id' ? `Pustaka Sitasi (${activeConfig.items.length})` : `Library (${activeConfig.items.length})` },
                { id: 'mendeley', label: 'Mendeley API & .RIS/.BIB/.VZCITE' },
                { id: 'doi_lookup', label: 'Cari DOI / Crossref' },
                { id: 'manual', label: lang === 'id' ? '+ Tambah Manual' : '+ Manual Entry' },
              ] as const
            ).map((tItem) => (
              <button
                key={tItem.id}
                type="button"
                onClick={() => setTab(tItem.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  tab === tItem.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:border-blue-500'
                }`}
              >
                {tItem.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              <span>{lang === 'id' ? 'Gaya Sitasi:' : 'Citation Style:'}</span>
              <select
                value={activeConfig.style}
                onChange={(e) =>
                  updateConfig({
                    ...activeConfig,
                    style: e.target.value as CitationStyleId,
                  })
                }
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-xs font-semibold text-slate-900 dark:text-white"
              >
                {CITATION_STYLE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              data-testid="modal-export-vzcite-btn"
              onClick={() => void handleExportVzCiteFromModal()}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-mono text-slate-700 dark:text-slate-200 hover:border-blue-500 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              title={
                lang === 'id'
                  ? 'Unduh paket asli VZ Cite (.vzcite · ZIP Open Package v2)'
                  : 'Download native VZ Cite package (.vzcite · ZIP Open Package v2)'
              }
            >
              <Download className="w-3.5 h-3.5 text-blue-600" />
              <span>.vzcite</span>
            </button>

            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  slugifyFilename(docTitle, 'bib'),
                  exportCitationsToBibtex(activeConfig.items),
                  'application/x-bibtex;charset=utf-8'
                )
              }
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-mono text-slate-700 dark:text-slate-200 hover:border-blue-500 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>.bib</span>
            </button>

            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  slugifyFilename(docTitle, 'ris'),
                  exportCitationsToRis(activeConfig.items),
                  'application/x-research-info-systems;charset=utf-8'
                )
              }
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-mono text-slate-700 dark:text-slate-200 hover:border-blue-500 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>.ris (Mendeley)</span>
            </button>
          </div>
        </div>

        {/* Notifications */}
        {(statusMessage || errorMessage) && (
          <div className="px-4 sm:px-6 pt-3">
            {statusMessage && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>{statusMessage}</span>
              </div>
            )}
            {errorMessage && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-800 dark:text-rose-200">
                {errorMessage}
              </div>
            )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {tab === 'library' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <div className="font-semibold text-blue-900 dark:text-blue-200">
                    {lang === 'id'
                      ? 'Integrasi Naskah Ilmiah & Daftar Pustaka Otomatis'
                      : 'Academic Manuscript & Automatic Bibliography Integration'}
                  </div>
                  <div className="text-blue-700 dark:text-blue-300">
                    {lang === 'id'
                      ? 'Klik "Sisipkan Sitasi" untuk menyisipkan kutipan dalam teks, atau "Sisipkan Daftar Pustaka" untuk membuat bagian referensi lengkap.'
                      : 'Click "Insert Citation" for in-text reference, or "Insert Bibliography" to generate the full references section.'}
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-800 dark:text-blue-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeConfig.autoAppendBibliography}
                      onChange={(e) =>
                        updateConfig({
                          ...activeConfig,
                          autoAppendBibliography: e.target.checked,
                        })
                      }
                      className="rounded border-blue-400 text-blue-600"
                    />
                    <span>
                      {lang === 'id'
                        ? 'Sertakan Daftar Pustaka di Pratinjau & Ekspor'
                        : 'Auto-append Bibliography in Preview & Export'}
                    </span>
                  </label>

                  {onInsertBibliographyBlock && activeConfig.items.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const md = buildFormattedBibliographyMarkdown(
                          activeConfig.items,
                          activeConfig.style,
                          lang
                        );
                        onInsertBibliographyBlock(md);
                        onClose();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'id'
                          ? 'Sisipkan Daftar Pustaka ke Dokumen'
                          : 'Insert Bibliography into Document'}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {activeConfig.items.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  {lang === 'id'
                    ? 'Belum ada referensi. Impor dari Mendeley (.ris/.bib) atau cari lewat DOI Crossref.'
                    : 'No references yet. Import from Mendeley (.ris/.bib) or search via Crossref DOI.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activeConfig.items.map((item, idx) => {
                    const inText = formatInTextCitation(item, activeConfig.style, idx + 1);
                    const fullBib = formatBibliographyEntry(item, activeConfig.style, idx + 1);
                    return (
                      <div
                        key={item.id}
                        className="p-4 rounded-xl bg-[#FAFAFA] dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                              {inText}
                            </span>
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-[#1C202B] text-slate-600 dark:text-slate-300">
                              @{item.bibtexKey}
                            </span>
                            {item.doi && (
                              <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                                DOI: {item.doi}
                              </span>
                            )}
                          </div>
                          <div className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                            {item.title}
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-400">
                            {fullBib.replace(/\*/g, '')}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                          {onInsertInTextCitation && (
                            <button
                              type="button"
                              onClick={() => {
                                onInsertInTextCitation(item, idx + 1, inText);
                                onClose();
                              }}
                              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                            >
                              <Quote className="w-3.5 h-3.5" />
                              <span>
                                {lang === 'id' ? `Sisipkan ${inText}` : `Insert ${inText}`}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const latex = formatLatexCiteCommand(item);
                              if (onInsertInTextCitation) {
                                onInsertInTextCitation(item, idx + 1, latex);
                                onClose();
                              } else {
                                navigator.clipboard?.writeText(latex).catch(() => {});
                                setStatusMessage(`Disalin: ${latex}`);
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/40 bg-indigo-50/70 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-mono cursor-pointer whitespace-nowrap"
                            title="LaTeX \\cite"
                          >
                            {formatLatexCiteCommand(item)}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              updateConfig({
                                ...activeConfig,
                                items: activeConfig.items.filter((x) => x.id !== item.id),
                              })
                            }
                            aria-label={`Remove ${item.title}`}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'mendeley' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Direct Mendeley API Connection */}
              <form
                onSubmit={handleConnectMendeleyApi}
                className="p-5 rounded-xl bg-[#FAFAFA] dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] space-y-3.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                    api.mendeley.com/documents
                  </span>
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300">
                    OAuth 2.0 Bearer
                  </span>
                </div>
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  {lang === 'id'
                    ? 'Sinkronisasi Langsung Pustaka Mendeley Cloud'
                    : 'Direct Mendeley Cloud Library Sync'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {lang === 'id'
                    ? 'Masukkan Access Token Mendeley Anda untuk menarik daftar jurnal dan buku langsung dari akun Mendeley tanpa perlu menginstal plugin desktop berbayar.'
                    : 'Enter your Mendeley Access Token to pull your journals and books directly from Mendeley Cloud without installing paid desktop add-ins.'}
                </p>
                <input
                  type="password"
                  value={mendeleyToken}
                  onChange={(e) => setMendeleyToken(e.target.value)}
                  placeholder="Mendeley OAuth Bearer / Personal Access Token..."
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-mono"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={mendeleyLoading}
                    className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>
                      {mendeleyLoading
                        ? lang === 'id'
                          ? 'Menghubungi Mendeley...'
                          : 'Connecting Mendeley...'
                        : lang === 'id'
                        ? 'Tarik Pustaka Mendeley'
                        : 'Fetch Mendeley Library'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      mergeIncomingItems(STARTER_MENDELEY_CITE_LIBRARY, 'Pustaka Akademik Mendeley Starter')
                    }
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 cursor-pointer"
                  >
                    {lang === 'id' ? 'Muat Sampel Mendeley' : 'Load Mendeley Sample'}
                  </button>
                </div>
              </form>

              {/* Mendeley RIS / BibTeX / VZ Cite File Import & OJS journal.vz.gay Card */}
              <div className="p-5 rounded-xl bg-[#FAFAFA] dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] space-y-3.5 flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      .VZCITE · .RIS (Mendeley / Zotero) · .BIB (BibTeX)
                    </span>
                  </div>
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    {lang === 'id'
                      ? 'Impor Berkas Sitasi (.vzcite / .ris / .bib)'
                      : 'Import Citation File (.vzcite / .ris / .bib)'}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {lang === 'id'
                      ? 'Buka paket pustaka .vzcite atau ekspor koleksi dari Mendeley Desktop/Web dan Google Scholar dalam format .ris atau .bib untuk konversi otomatis ke cite.vz.gay.'
                      : 'Open a .vzcite library package or export your collection from Mendeley or Google Scholar as .ris or .bib for instant conversion into cite.vz.gay.'}
                  </p>

                  <label className="w-full py-2.5 px-4 rounded-xl border border-dashed border-blue-400 dark:border-blue-500/50 bg-blue-50/50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-blue-100/60">
                    <Upload className="w-4 h-4" />
                    <span>
                      {lang === 'id'
                        ? 'Pilih Berkas Referensi .VZCITE, .RIS, atau .BIB'
                        : 'Select .VZCITE, .RIS, or .BIB Reference File'}
                    </span>
                    <input
                      type="file"
                      accept=".vzcite,.vzcite.json,.ris,.bib,.json,text/plain"
                      onChange={handleImportBibOrRisFile}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="p-3 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-blue-600" />
                      <span>Sinergi Portal Jurnal OJS (journal.vz.gay)</span>
                    </span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300">
                      Coming Soon
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {lang === 'id'
                      ? 'Pustaka sitasi di cite.vz.gay dirancang selaras dengan standar metadata Open Journal Systems (OJS) di journal.vz.gay.'
                      : 'Your citation library in cite.vz.gay aligns directly with Open Journal Systems (OJS) metadata standards on journal.vz.gay.'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {tab === 'doi_lookup' && (
            <div className="space-y-4">
              <form onSubmit={handleCrossrefLookup} className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={doiQuery}
                    onChange={(e) => setDoiQuery(e.target.value)}
                    placeholder={
                      lang === 'id'
                        ? 'Masukkan DOI (mis. 10.1145/362025.362099) atau judul paper ilmiah...'
                        : 'Enter DOI (e.g. 10.1145/362025.362099) or academic paper title...'
                    }
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] text-xs sm:text-sm font-mono"
                  />
                </div>
                <button
                  type="submit"
                  disabled={lookupLoading}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>
                    {lookupLoading
                      ? lang === 'id'
                        ? 'Mencari DOI...'
                        : 'Looking up DOI...'
                      : lang === 'id'
                      ? 'Cari di Crossref'
                      : 'Search Crossref'}
                  </span>
                </button>
              </form>

              {crossrefResults.length > 0 && (
                <div className="space-y-2.5">
                  {crossrefResults.map((resItem) => (
                    <div
                      key={resItem.id}
                      className="p-4 rounded-xl bg-[#FAFAFA] dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                          {resItem.title}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          {resItem.authors.join('; ')} ({resItem.year}) · {resItem.venue}
                        </div>
                        {resItem.doi && (
                          <div className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                            https://doi.org/{resItem.doi}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => mergeIncomingItems([resItem], 'Crossref DOI')}
                        className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{lang === 'id' ? 'Simpan ke Pustaka' : 'Add to Library'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'manual' && (
            <form
              onSubmit={handleAddManualCitation}
              className="p-5 rounded-xl bg-[#FAFAFA] dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] space-y-3.5"
            >
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {lang === 'id'
                  ? 'Tambah Referensi Ilmiah Baru Secara Manual'
                  : 'Add New Academic Reference Manually'}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs text-slate-500 mb-1">
                    {lang === 'id' ? 'Judul Artikel / Buku / Skripsi' : 'Article / Book / Thesis Title'}
                  </label>
                  <input
                    type="text"
                    required
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    placeholder="Contoh: Analisis Sistem Kolaborasi Dokumen Terbuka..."
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">
                    {lang === 'id'
                      ? 'Penulis (pisahkan dengan titik koma ; )'
                      : 'Authors (separate with semicolon ; )'}
                  </label>
                  <input
                    type="text"
                    value={manualAuthors}
                    onChange={(e) => setManualAuthors(e.target.value)}
                    placeholder="Pratama, Raka; Kusuma, Nadia"
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">
                      {lang === 'id' ? 'Tahun' : 'Year'}
                    </label>
                    <input
                      type="text"
                      value={manualYear}
                      onChange={(e) => setManualYear(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">
                      {lang === 'id' ? 'Jenis Sumber' : 'Source Kind'}
                    </label>
                    <select
                      value={manualKind}
                      onChange={(e) => setManualKind(e.target.value as CitationSourceKind)}
                      className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs"
                    >
                      <option value="journal">Journal Article</option>
                      <option value="conference">Conference Paper</option>
                      <option value="book">Book</option>
                      <option value="thesis">Thesis / Skripsi</option>
                      <option value="webpage">Web / OJS Portal</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">
                    {lang === 'id' ? 'Nama Jurnal / Prosiding / Penerbit' : 'Journal / Venue / Publisher'}
                  </label>
                  <input
                    type="text"
                    value={manualVenue}
                    onChange={(e) => setManualVenue(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">DOI (Opsional)</label>
                  <input
                    type="text"
                    value={manualDoi}
                    onChange={(e) => setManualDoi(e.target.value)}
                    placeholder="10.5281/zenodo.2026114"
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-mono"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Tambahkan ke Pustaka Sitasi' : 'Add to Citation Library'}</span>
              </button>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div className="inline-flex items-center gap-2 font-mono">
            <FileCode2 className="w-3.5 h-3.5 text-blue-600" />
            <span>cite.vz.gay · Mendeley API · Crossref DOI · BibTeX · RIS</span>
          </div>
          <div className="inline-flex items-center gap-3">
            <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400">
              <span>journal.vz.gay (Portal Jurnal OJS — Coming Soon)</span>
              <ExternalLink className="w-3 h-3" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
