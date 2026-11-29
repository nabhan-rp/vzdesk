import { useMemo, useState } from 'react';
import { ChevronRight, FilePlus2, ListTree, RefreshCw, Search, X } from 'lucide-react';
import type { Language } from '../types/desk';
import type { TocHeadingItem } from '../utils/tocAndMetricsEngine';

interface DynamicTocSidebarProps {
  lang: Language;
  editorType: 'docs' | 'press';
  headings: TocHeadingItem[];
  activeHeadingId?: string | null;
  onSelectHeading: (item: TocHeadingItem) => void;
  onClose: () => void;
  hasAutoToc?: boolean;
  onInsertAutoToc?: () => void;
  onInsertManualToc?: () => void;
}

export function DynamicTocSidebar({
  lang,
  editorType,
  headings,
  activeHeadingId,
  onSelectHeading,
  onClose,
  hasAutoToc = false,
  onInsertAutoToc,
  onInsertManualToc,
}: DynamicTocSidebarProps) {
  const [filterQuery, setFilterQuery] = useState('');

  const filteredHeadings = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return headings;
    return headings.filter(
      (h) =>
        h.text.toLowerCase().includes(q) ||
        (h.kicker && h.kicker.toLowerCase().includes(q))
    );
  }, [headings, filterQuery]);

  return (
    <aside
      data-testid={`dynamic-toc-sidebar-${editorType}`}
      aria-label={lang === 'id' ? 'Daftar Isi Dokumen (TOC)' : 'Document Table of Contents'}
      className="w-60 sm:w-64 shrink-0 flex flex-col border-r border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0F1218] overflow-hidden no-print"
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ListTree className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
            {lang === 'id' ? 'Daftar Isi (TOC)' : 'Table of Contents'}
          </span>
          <span
            data-testid="toc-heading-count"
            className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400"
          >
            · {headings.length}
          </span>
        </div>
        <button
          type="button"
          data-testid="toc-close-btn"
          onClick={onClose}
          aria-label={lang === 'id' ? 'Tutup Daftar Isi' : 'Close Table of Contents'}
          title={lang === 'id' ? 'Tutup Daftar Isi' : 'Close Table of Contents'}
          className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-[#1C202B] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Quick Filter Input */}
      {headings.length > 2 && (
        <div className="px-3 py-2 border-b border-slate-200/80 dark:border-[#232732]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              data-testid="toc-filter-input"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder={
                lang === 'id' ? 'Cari bab atau subjudul...' : 'Filter headings...'
              }
              className="w-full pl-8 pr-2.5 py-1 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>
        </div>
      )}

      {/* Heading List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-0.5 editor-scroll-guard">
        {headings.length === 0 ? (
          <div className="p-3 text-xs text-slate-500 dark:text-slate-400 leading-relaxed space-y-1.5">
            <p className="font-medium text-slate-700 dark:text-slate-300">
              {lang === 'id' ? 'Belum ada subbab terdeteksi' : 'No headings detected yet'}
            </p>
            <p>
              {editorType === 'docs'
                ? lang === 'id'
                  ? 'Gunakan Heading 1–4 (#, ##, ###, ####) pada dokumen untuk membangun struktur Daftar Isi otomatis.'
                  : 'Add Heading 1–4 (#, ##, ###, ####) in your document to build an automatic Table of Contents.'
                : lang === 'id'
                ? 'Tambahkan judul utama atau rubrik pada VZ Press untuk menampilkan navigasi bagian otomatis.'
                : 'Add a lead headline or sections in VZ Press to build automatic section navigation.'}
            </p>
          </div>
        ) : filteredHeadings.length === 0 ? (
          <p className="p-3 text-xs text-slate-500 dark:text-slate-400">
            {lang === 'id'
              ? 'Tidak ada judul bagian yang cocok dengan pencarian.'
              : 'No section headings match your filter.'}
          </p>
        ) : (
          filteredHeadings.map((item) => {
            const isActive = activeHeadingId === item.id;
            const indentPx = (item.level - 1) * 12 + 8;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`toc-item-${item.headingOrderIndex}`}
                onClick={() => onSelectHeading(item)}
                style={{ paddingLeft: `${indentPx}px` }}
                className={`group w-full text-left py-1.5 pr-2.5 rounded-lg text-xs transition-colors flex items-start gap-1.5 cursor-pointer ${
                  isActive
                    ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-[#1C202B] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ChevronRight
                  className={`w-3.5 h-3.5 mt-0.5 shrink-0 transition-transform ${
                    isActive
                      ? 'text-blue-600 dark:text-blue-400 translate-x-0.5'
                      : 'text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  {item.kicker && (
                    <div className="font-mono text-[10px] text-slate-400 dark:text-slate-500 truncate">
                      {item.kicker}
                    </div>
                  )}
                  <div
                    className={`truncate ${
                      item.level === 1
                        ? 'font-semibold text-slate-900 dark:text-white'
                        : item.level === 2
                        ? 'font-medium'
                        : 'text-[11px] text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {item.text}
                  </div>
                </div>
                <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 shrink-0 mt-0.5">
                  H{item.level}
                </span>
              </button>
            );
          })
        )}
      </div>

      {/* Insert TOC into Document Page Controls (VZ Docs) */}
      {editorType === 'docs' && (onInsertAutoToc || onInsertManualToc) && (
        <div className="p-2.5 border-t border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] space-y-1.5">
          {onInsertAutoToc && (
            <button
              type="button"
              data-testid="toc-sidebar-insert-auto-btn"
              onClick={onInsertAutoToc}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold cursor-pointer transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {hasAutoToc
                  ? lang === 'id'
                    ? 'Perbarui Daftar Isi Otomatis'
                    : 'Update Auto TOC on Page'
                  : lang === 'id'
                  ? 'Sisipkan Daftar Isi Otomatis'
                  : 'Insert Auto TOC to Page'}
              </span>
            </button>
          )}
          {onInsertManualToc && (
            <button
              type="button"
              data-testid="toc-sidebar-insert-manual-btn"
              onClick={onInsertManualToc}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#1C202B] hover:border-blue-500 text-slate-700 dark:text-slate-200 text-[11px] font-medium cursor-pointer transition-colors"
            >
              <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {lang === 'id' ? 'Sisipkan Daftar Isi Manual' : 'Insert Manual TOC'}
              </span>
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
