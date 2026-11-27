import { useState } from 'react';
import { BookOpen, Download, FileDown, LayoutTemplate, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { getTemplatesForDocType } from '../../data/templatesGallery';
import type {
  DeskDocument,
  DiaryData,
  DiaryEntry,
  Language,
  PressData,
  PressSection,
} from '../../types/desk';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import {
  diaryToOdtXml,
  diaryToOneNoteHtml,
  diaryToOneNoteMht,
  downloadOdt,
  downloadRtf,
} from '../../utils/exportFormats';
import { MarkdownRenderer } from './MarkdownRenderer';

interface DiaryEditorProps {
  doc: DeskDocument;
  lang: Language;
  onChangeDiary: (data: DiaryData) => void;
}

const MOOD_LABELS: Record<DiaryEntry['mood'], { id: string; en: string }> = {
  focused: { id: 'Fokus', en: 'Focused' },
  calm: { id: 'Tenang', en: 'Calm' },
  energized: { id: 'Berenergi', en: 'Energized' },
  reflective: { id: 'Reflektif', en: 'Reflective' },
};

export function DiaryEditor({ doc, lang, onChangeDiary }: DiaryEditorProps) {
  const data: DiaryData = doc.diaryData ?? {
    notebookName: doc.title,
    entries: [],
  };
  const [selectedId, setSelectedId] = useState<string>(data.entries[0]?.id ?? '');
  const [previewMode, setPreviewMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const templates = getTemplatesForDocType('diary');

  const filteredEntries = data.entries.filter((entry) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return (
      entry.title.toLowerCase().includes(q) ||
      entry.body.toLowerCase().includes(q) ||
      entry.date.includes(q) ||
      entry.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  const activeEntry =
    data.entries.find((e) => e.id === selectedId) ??
    filteredEntries[0] ??
    data.entries[0] ??
    null;

  const updateEntry = (id: string, patch: Partial<DiaryEntry>) => {
    onChangeDiary({
      ...data,
      entries: data.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    });
  };

  const addEntry = () => {
    const entry: DiaryEntry = {
      id: `ent-${Date.now().toString(36)}`,
      date: new Date().toISOString().slice(0, 10),
      title: lang === 'id' ? 'Catatan Baru' : 'New Journal Entry',
      mood: 'focused',
      tags: ['vz-diary'],
      body:
        lang === 'id'
          ? 'Tulis refleksi, catatan rapat, atau ide baru di sini...'
          : 'Write your notes or ideas here...',
    };
    onChangeDiary({ ...data, entries: [entry, ...data.entries] });
    setSelectedId(entry.id);
  };

  const deleteEntry = (id: string) => {
    const next = data.entries.filter((e) => e.id !== id);
    onChangeDiary({ ...data, entries: next });
    if (selectedId === id) setSelectedId(next[0]?.id ?? '');
  };

  const applyTemplate = () => {
    const tpl = templates[0];
    if (tpl?.payload.diaryData) {
      onChangeDiary(tpl.payload.diaryData);
      setSelectedId(tpl.payload.diaryData.entries[0]?.id ?? '');
    }
  };

  const handleExportMd = () => {
    const md = data.entries
      .map(
        (e) =>
          `---\ndate: ${e.date}\nmood: ${e.mood}\ntags: [${e.tags.join(', ')}]\n---\n\n# ${
            e.title
          }\n\n${e.body}\n`
      )
      .join('\n---\n\n');
    downloadTextFile(slugifyFilename(doc.title, 'md'), md, 'text/markdown;charset=utf-8');
  };

  const handleExportOneNoteHtml = () => {
    const html = diaryToOneNoteHtml(doc.title, data);
    downloadTextFile(
      slugifyFilename(doc.title, 'one.html'),
      html,
      'text/html;charset=utf-8'
    );
  };

  const handleExportOneNoteMht = () => {
    const mht = diaryToOneNoteMht(doc.title, data);
    downloadTextFile(
      slugifyFilename(doc.title, 'mht'),
      mht,
      'message/rfc822;charset=utf-8'
    );
  };

  const handleExportOdt = () => {
    const xml = diaryToOdtXml(doc.title, data);
    downloadTextFile(
      slugifyFilename(doc.title, 'odt'),
      xml,
      'application/vnd.oasis.opendocument.text;charset=utf-8'
    );
  };

  return (
    <div className="flex flex-col min-h-[calc(100dvh-3.5rem)] lg:h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden">
      <div className="px-3 sm:px-6 py-2 bg-white dark:bg-[#13161C] border-b border-slate-200 dark:border-[#232732] mobile-toolbar-scroll flex md:flex-wrap items-center justify-between gap-2 no-print">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={addEntry}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Entri Jurnal' : 'New Entry'}</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewMode((v) => !v)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
          >
            {previewMode
              ? lang === 'id'
                ? 'Mode Tulis'
                : 'Write Mode'
              : lang === 'id'
              ? 'Pratinjau'
              : 'Preview'}
          </button>
          {templates.length > 0 && (
            <button
              type="button"
              onClick={applyTemplate}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <LayoutTemplate className="w-3.5 h-3.5" />
              <span>Template</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums mr-1 whitespace-nowrap">
            {data.entries.length} {lang === 'id' ? 'entri' : 'entries'}
          </span>

          <button
            type="button"
            onClick={handleExportOneNoteHtml}
            title="Ekspor paket buku catatan Microsoft OneNote (.one.html)"
            className="px-2.5 py-1.5 rounded-lg border border-purple-200 dark:border-purple-500/30 bg-purple-50/70 dark:bg-purple-500/10 text-xs font-medium text-purple-800 dark:text-purple-200 hover:bg-purple-100 dark:hover:bg-purple-500/20 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>MS OneNote (.one.html)</span>
          </button>

          <button
            type="button"
            onClick={handleExportOneNoteMht}
            title="Ekspor arsip Microsoft OneNote (.mht)"
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>OneNote .mht</span>
          </button>

          <button
            type="button"
            onClick={handleExportOdt}
            title="Ekspor OpenDocument Text (.odt) untuk LibreOffice Writer"
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>.odt</span>
          </button>

          <button
            type="button"
            onClick={handleExportMd}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.md</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-blue-500 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Unduh / Cetak PDF' : 'Save / Print PDF'}</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[270px_1fr]">
        <aside className="max-h-56 md:max-h-none border-b md:border-b-0 md:border-r border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117] overflow-y-auto p-3 space-y-2.5 no-print">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={lang === 'id' ? 'Cari catatan / tag...' : 'Search entries / tags...'}
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
            />
          </div>

          {filteredEntries.length === 0 ? (
            <p className="text-xs text-slate-500 p-3">
              {lang === 'id'
                ? 'Belum ada catatan yang cocok. Klik Entri Jurnal untuk mulai.'
                : 'No matching entries yet.'}
            </p>
          ) : (
            filteredEntries.map((entry) => (
              <div
                key={entry.id}
                className={`p-3 rounded-xl border transition-colors ${
                  activeEntry?.id === entry.id
                    ? 'bg-white dark:bg-[#161B24] border-blue-500'
                    : 'bg-white/70 dark:bg-[#13161C] border-slate-200 dark:border-[#232732]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedId(entry.id)}
                    className="text-left flex-1 min-w-0 cursor-pointer"
                  >
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {entry.date} · {MOOD_LABELS[entry.mood][lang]}
                    </div>
                    <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {entry.title}
                    </div>
                    {entry.tags.length > 0 && (
                      <div className="mt-1 font-mono text-[10px] text-blue-600 dark:text-blue-400 truncate">
                        {entry.tags.map((t) => `#${t}`).join(' ')}
                      </div>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteEntry(entry.id)}
                    aria-label={`Delete ${entry.title}`}
                    className="p-1 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </aside>

        <section className="overflow-y-auto bg-white dark:bg-[#0B0D11] p-5 sm:p-8">
          {activeEntry ? (
            <div className="max-w-3xl mx-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 no-print">
                <input
                  type="date"
                  aria-label="Entry date"
                  value={activeEntry.date}
                  onChange={(e) => updateEntry(activeEntry.id, { date: e.target.value })}
                  className="px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-mono text-slate-800 dark:text-slate-100"
                />
                <select
                  aria-label="Entry mood"
                  value={activeEntry.mood}
                  onChange={(e) =>
                    updateEntry(activeEntry.id, { mood: e.target.value as DiaryEntry['mood'] })
                  }
                  className="px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs text-slate-800 dark:text-slate-100"
                >
                  {(Object.keys(MOOD_LABELS) as DiaryEntry['mood'][]).map((m) => (
                    <option key={m} value={m}>
                      {MOOD_LABELS[m][lang]}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  aria-label="Frontmatter tags"
                  value={activeEntry.tags.join(', ')}
                  onChange={(e) =>
                    updateEntry(activeEntry.id, {
                      tags: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="tag1, tag2"
                  className="px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-mono text-slate-800 dark:text-slate-100"
                />
              </div>

              <input
                type="text"
                aria-label="Entry title"
                value={activeEntry.title}
                onChange={(e) => updateEntry(activeEntry.id, { title: e.target.value })}
                className="w-full bg-transparent font-display text-2xl font-bold text-slate-900 dark:text-white focus:outline-none border-b border-slate-200 dark:border-[#232732] pb-2"
              />

              {previewMode ? (
                <div className="pt-2">
                  <MarkdownRenderer markdown={activeEntry.body} />
                </div>
              ) : (
                <textarea
                  aria-label="Journal entry content"
                  value={activeEntry.body}
                  onChange={(e) => updateEntry(activeEntry.id, { body: e.target.value })}
                  rows={14}
                  className="w-full p-4 rounded-xl bg-[#FAFAFA] dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-sm leading-relaxed text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                />
              )}
            </div>
          ) : (
            <div className="text-center py-16 text-sm text-slate-500">
              {lang === 'id'
                ? 'Pilih atau buat entri jurnal baru.'
                : 'Select or create a journal entry.'}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

interface PressEditorProps {
  doc: DeskDocument;
  lang: Language;
  onChangePress: (data: PressData) => void;
}

export function PressEditor({ doc, lang, onChangePress }: PressEditorProps) {
  const data: PressData = doc.pressData ?? {
    format: 'newsletter',
    columns: 2,
    masthead: 'VZ PRESS',
    issueLabel: 'Issue #1',
    leadTitle: doc.title,
    leadSummary: '',
    sections: [],
  };

  const templates = getTemplatesForDocType('press');

  const addSection = () => {
    const sec: PressSection = {
      id: `sec-${Date.now().toString(36)}`,
      kicker: lang === 'id' ? 'Rubrik Baru' : 'New Column',
      heading: lang === 'id' ? 'Judul Artikel' : 'Article Heading',
      body:
        lang === 'id'
          ? 'Tulis isi kolom buletin atau brosur cetak Anda di sini.'
          : 'Write your print layout column body here.',
    };
    onChangePress({ ...data, sections: [...data.sections, sec] });
  };

  const updateSection = (id: string, patch: Partial<PressSection>) => {
    onChangePress({
      ...data,
      sections: data.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const removeSection = (id: string) => {
    onChangePress({ ...data, sections: data.sections.filter((s) => s.id !== id) });
  };

  const pressToMarkdown = () =>
    [
      `# ${data.leadTitle}`,
      `**${data.masthead}** · ${data.issueLabel}`,
      '',
      data.leadSummary,
      '',
      ...data.sections.flatMap((s) => [`## ${s.kicker} — ${s.heading}`, '', s.body, '']),
    ].join('\n');

  const colsClass =
    data.columns === 3
      ? 'md:grid-cols-3'
      : data.columns === 2
      ? 'md:grid-cols-2'
      : 'grid-cols-1';

  return (
    <div className="flex flex-col min-h-[calc(100dvh-3.5rem)] xl:h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden">
      <div className="px-3 sm:px-6 py-2 bg-white dark:bg-[#13161C] border-b border-slate-200 dark:border-[#232732] mobile-toolbar-scroll flex md:flex-wrap items-center justify-between gap-2 no-print">
        <div className="flex items-center gap-1.5 shrink-0">
          <select
            aria-label="Print layout format"
            value={data.format}
            onChange={(e) =>
              onChangePress({ ...data, format: e.target.value as PressData['format'] })
            }
            className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-medium"
          >
            <option value="newsletter">Newsletter</option>
            <option value="a4">A4 Editorial</option>
            <option value="brochure">Brochure</option>
          </select>

          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#1C202B] shrink-0">
            {([1, 2, 3] as const).map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => onChangePress({ ...data, columns: col })}
                className={`px-2.5 py-1 rounded-md text-xs font-mono cursor-pointer whitespace-nowrap ${
                  data.columns === col
                    ? 'bg-white dark:bg-[#262C3B] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {col} col
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={addSection}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Tambah Rubrik' : 'Add Section'}</span>
          </button>

          {templates.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (templates[0]?.payload.pressData) {
                  onChangePress(templates[0].payload.pressData);
                }
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <LayoutTemplate className="w-3.5 h-3.5" />
              <span>Template A4</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => downloadOdt(doc.title, pressToMarkdown())}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>.odt</span>
          </button>
          <button
            type="button"
            onClick={() => downloadRtf(doc.title, pressToMarkdown())}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>.rtf</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-blue-500 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Cetak PDF A4' : 'Print A4 PDF'}</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-[360px_1fr]">
        <div className="border-r border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117] overflow-y-auto p-4 space-y-4 no-print">
          <div className="space-y-2.5">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Masthead & Issue
              <input
                type="text"
                value={data.masthead}
                onChange={(e) => onChangePress({ ...data, masthead: e.target.value })}
                className="mt-1 w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-mono"
              />
            </label>
            <input
              type="text"
              aria-label="Issue label"
              value={data.issueLabel}
              onChange={(e) => onChangePress({ ...data, issueLabel: e.target.value })}
              className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs"
            />
            <input
              type="text"
              aria-label="Lead headline"
              value={data.leadTitle}
              onChange={(e) => onChangePress({ ...data, leadTitle: e.target.value })}
              className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-sm font-semibold"
            />
            <textarea
              aria-label="Lead summary"
              rows={3}
              value={data.leadSummary}
              onChange={(e) => onChangePress({ ...data, leadSummary: e.target.value })}
              className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs"
            />
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-[#232732]">
            {data.sections.map((sec) => (
              <div
                key={sec.id}
                className="p-3 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    aria-label="Section kicker"
                    value={sec.kicker}
                    onChange={(e) => updateSection(sec.id, { kicker: e.target.value })}
                    className="flex-1 text-xs font-mono text-blue-600 dark:text-blue-400 bg-transparent focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => removeSection(sec.id)}
                    aria-label={`Remove ${sec.heading}`}
                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  type="text"
                  aria-label="Section heading"
                  value={sec.heading}
                  onChange={(e) => updateSection(sec.id, { heading: e.target.value })}
                  className="w-full px-2 py-1 rounded bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-semibold"
                />
                <textarea
                  aria-label="Section body"
                  rows={3}
                  value={sec.body}
                  onChange={(e) => updateSection(sec.id, { body: e.target.value })}
                  className="w-full px-2 py-1 rounded bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="overflow-y-auto p-6 sm:p-10 bg-slate-100/70 dark:bg-[#0B0D11]">
          <article className="max-w-[820px] mx-auto bg-white text-slate-900 border border-slate-200 shadow-sm p-8 sm:p-12 space-y-6">
            <header className="border-b-2 border-slate-900 pb-4 flex items-end justify-between gap-4">
              <div>
                <div className="font-mono text-xs tracking-wider text-slate-500">{data.masthead}</div>
                <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900 text-balance">
                  {data.leadTitle}
                </h1>
              </div>
              <div className="font-mono text-xs text-slate-500 text-right shrink-0">
                <div>{data.issueLabel}</div>
                <div>press.vz.gay · {data.format.toUpperCase()}</div>
              </div>
            </header>

            {data.leadSummary && (
              <p className="text-base text-slate-700 leading-relaxed border-b border-slate-200 pb-5">
                {data.leadSummary}
              </p>
            )}

            <div className={`grid gap-6 ${colsClass}`}>
              {data.sections.map((sec) => (
                <div key={sec.id} className="space-y-1.5">
                  <div className="font-mono text-[11px] text-blue-700">{sec.kicker}</div>
                  <h2 className="font-display text-lg font-bold text-slate-900">{sec.heading}</h2>
                  <p className="text-sm text-slate-700 leading-relaxed">{sec.body}</p>
                </div>
              ))}
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
