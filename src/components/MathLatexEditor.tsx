import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  FilePlus2,
  Plus,
  Sigma,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { DeskDocument, Language } from '../types/desk';
import {
  LATEX_SYMBOL_PALETTE,
  mathExprToLatex,
  renderLatexToHtml,
} from '../utils/latexEngine';

interface MathLatexEditorProps {
  lang: Language;
  latex: string;
  displayMode: 'block' | 'inline';
  onChangeLatex: (next: string) => void;
  onChangeDisplayMode: (mode: 'block' | 'inline') => void;
  /** Optional callback to add the current formula into VZ Math workbook blocks */
  onAddToWorkbook?: (expression: string, latex: string) => void;
  /** Workspace docs available for direct insertion (VZ Docs / VZ Presentations) */
  documents?: DeskDocument[];
  onNotify?: (msg: string) => void;
}

export function MathLatexEditor({
  lang,
  latex,
  displayMode,
  onChangeLatex,
  onChangeDisplayMode,
  onAddToWorkbook,
  documents = [],
  onNotify,
}: MathLatexEditorProps) {
  const [activeCategory, setActiveCategory] = useState<string>(LATEX_SYMBOL_PALETTE[0].id);
  const [plainExprInput, setPlainExprInput] = useState('sqrt(x^2 + y^2) / (2 * pi)');
  const [copiedType, setCopiedType] = useState<'raw' | 'delimited' | null>(null);
  const [targetDocId, setTargetDocId] = useState('');
  const [inserting, setInserting] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const rendered = useMemo(
    () => renderLatexToHtml(latex, displayMode === 'block'),
    [latex, displayMode]
  );

  const inlineConvertedPreview = useMemo(
    () => mathExprToLatex(plainExprInput),
    [plainExprInput]
  );

  const insertableDocs = useMemo(
    () =>
      documents.filter(
        (d) => !d.deletedAt && (d.type === 'docs' || d.type === 'presentations')
      ),
    [documents]
  );

  const currentPalette = useMemo(
    () =>
      LATEX_SYMBOL_PALETTE.find((c) => c.id === activeCategory) ||
      LATEX_SYMBOL_PALETTE[0],
    [activeCategory]
  );

  const insertSnippetAtCursor = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChangeLatex(latex ? `${latex} ${snippet}` : snippet);
      return;
    }
    const start = el.selectionStart ?? latex.length;
    const end = el.selectionEnd ?? latex.length;
    const next = `${latex.slice(0, start)}${snippet}${latex.slice(end)}`;
    onChangeLatex(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleCopy = async (kind: 'raw' | 'delimited') => {
    const text =
      kind === 'raw'
        ? latex
        : displayMode === 'block'
        ? `$$\n${latex}\n$$`
        : `$${latex}$`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(kind);
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      onNotify?.(lang === 'id' ? 'Salin manual dari kotak LaTeX.' : 'Copy manually from the LaTeX box.');
    }
  };

  const handleInsertIntoDocument = async () => {
    const target = insertableDocs.find((d) => d.id === targetDocId);
    if (!target || !latex.trim() || inserting) return;
    setInserting(true);
    try {
      const formulaBlock =
        displayMode === 'block' ? `\n\n$$\n${latex.trim()}\n$$\n` : `\n\n$${latex.trim()}$\n`;
      const patch: Partial<DeskDocument> = {};
      if (target.type === 'docs') {
        patch.docContent = `${(target.docContent || '').trimEnd()}${formulaBlock}`;
      } else if (target.type === 'presentations') {
        const curr = target.presentationData?.markdown || '# Slide 1';
        patch.presentationData = {
          ...(target.presentationData || { theme: 'editorial', markdown: '' }),
          markdown: `${curr.trimEnd()}\n\n---\n\n## ${
            lang === 'id' ? 'Rumus Matematika (LaTeX)' : 'Mathematical Formula (LaTeX)'
          }${formulaBlock}`,
        };
      }
      const res = await fetch(`/api/documents/${encodeURIComponent(target.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        onNotify?.(
          lang === 'id'
            ? `Rumus LaTeX berhasil disisipkan ke "${target.title}".`
            : `LaTeX formula inserted into "${target.title}".`
        );
      } else {
        onNotify?.(
          lang === 'id'
            ? 'Gagal menyisipkan rumus ke dokumen target.'
            : 'Failed to insert formula into target document.'
        );
      }
    } finally {
      setInserting(false);
    }
  };

  return (
    <div
      data-testid="math-latex-editor-root"
      className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-4"
    >
      {/* Header + Block / Inline Display Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-[#1E232D] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <Sigma className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {lang === 'id'
                ? 'Editor Rumus LaTeX Real-Time (KaTeX)'
                : 'Real-Time LaTeX Formula Editor (KaTeX)'}
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {lang === 'id'
              ? 'Mendukung rendering Blok ($$...$$) & Inline ($...$), konversi otomatis ekspresi aljabar, serta palet simbol matematika.'
              : 'Supports Block ($$...$$) & Inline ($...$) KaTeX rendering, automatic plain-expression conversion, and math symbol palette.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#1C202B] p-0.5 text-xs">
            <button
              type="button"
              data-testid="latex-mode-block"
              onClick={() => onChangeDisplayMode('block')}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                displayMode === 'block'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {lang === 'id' ? 'Blok ($$...$$)' : 'Block ($$...$$)'}
            </button>
            <button
              type="button"
              data-testid="latex-mode-inline"
              onClick={() => onChangeDisplayMode('inline')}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                displayMode === 'inline'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {lang === 'id' ? 'Inline ($...$)' : 'Inline ($...$)'}
            </button>
          </div>
        </div>
      </div>

      {/* Inline Plain-Expression to LaTeX Converter Bar */}
      <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          <Wand2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          <span>
            {lang === 'id'
              ? 'Konverter Cepat Ekspresi Biasa → Sintaks LaTeX'
              : 'Quick Inline Converter: Plain Math Expression → LaTeX Syntax'}
          </span>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            data-testid="latex-plain-expr-input"
            aria-label={lang === 'id' ? 'Ekspresi matematika biasa' : 'Plain math expression'}
            value={plainExprInput}
            onChange={(e) => setPlainExprInput(e.target.value)}
            placeholder="sqrt(a^2 + b^2) / (2*pi), sin(theta)^2 + cos(theta)^2 = 1"
            className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
          />
          <button
            type="button"
            data-testid="latex-convert-expr-btn"
            onClick={() => {
              if (inlineConvertedPreview) onChangeLatex(inlineConvertedPreview);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Konversi ke LaTeX' : 'Convert to LaTeX'}</span>
          </button>
        </div>
        {inlineConvertedPreview && (
          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
            LaTeX: <span className="text-indigo-600 dark:text-indigo-400">{inlineConvertedPreview}</span>
          </div>
        )}
      </div>

      {/* Categorized Mathematical Symbol & Template Palette */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {LATEX_SYMBOL_PALETTE.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                activeCategory === cat.id
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-slate-100 dark:bg-[#1C202B] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#262C3B]'
              }`}
            >
              {lang === 'id' ? cat.labelId : cat.labelEn}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {currentPalette.items.map((item) => (
            <button
              key={`${currentPalette.id}-${item.label}`}
              type="button"
              data-testid={`latex-palette-btn-${item.label.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'sym'}`}
              onClick={() => insertSnippetAtCursor(item.latex)}
              title={`${lang === 'id' ? item.descId : item.descEn}: ${item.latex}`}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-500/10 text-xs font-mono font-semibold text-slate-800 dark:text-slate-200 cursor-pointer transition-colors"
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Split Source Editor + Live KaTeX Rendered Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span>{lang === 'id' ? 'Sintaks LaTeX (Sumber)' : 'LaTeX Source'}</span>
            <span className="font-mono">{latex.length} chars</span>
          </div>
          <textarea
            ref={textareaRef}
            data-testid="latex-source-textarea"
            aria-label={lang === 'id' ? 'Kode sumber LaTeX' : 'LaTeX source code'}
            value={latex}
            onChange={(e) => onChangeLatex(e.target.value)}
            rows={6}
            placeholder="\\int_{0}^{\\infty} e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}"
            className="w-full p-3 rounded-xl bg-slate-50 dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono text-xs sm:text-sm text-slate-900 dark:text-slate-100 leading-6 focus:outline-none focus:border-blue-500 resize-y"
          />
        </div>

        <div className="space-y-1.5 flex flex-col">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span>
              {lang === 'id' ? 'Pratinjau KaTeX Real-Time' : 'Real-Time KaTeX Preview'} (
              {displayMode === 'block' ? 'Block' : 'Inline'})
            </span>
            {rendered.ok ? (
              <span className="text-emerald-600 dark:text-emerald-400 font-mono">KaTeX OK</span>
            ) : (
              <span className="text-rose-600 dark:text-rose-400 font-mono">Syntax Error</span>
            )}
          </div>

          <div
            data-testid="latex-katex-preview"
            className={`flex-1 min-h-[152px] p-4 rounded-xl border flex flex-col justify-center overflow-x-auto ${
              rendered.ok
                ? 'bg-white dark:bg-[#0E1117] border-slate-200 dark:border-[#232732] text-slate-900 dark:text-slate-100'
                : 'bg-rose-50/40 dark:bg-rose-950/20 border-rose-300 dark:border-rose-700/50 text-slate-900 dark:text-slate-100'
            }`}
          >
            {latex.trim() ? (
              displayMode === 'block' ? (
                <div
                  className="text-center text-base sm:text-lg"
                  dangerouslySetInnerHTML={{ __html: rendered.html }}
                />
              ) : (
                <p className="text-sm leading-7 text-slate-700 dark:text-slate-200">
                  {lang === 'id' ? 'Contoh dalam kalimat: Nilai persamaan ' : 'Inline example: Equation value '}
                  <span
                    className="px-1.5 py-0.5 rounded bg-blue-50/80 dark:bg-blue-500/10"
                    dangerouslySetInnerHTML={{ __html: rendered.html }}
                  />
                  {lang === 'id' ? ' dihitung secara real-time oleh KaTeX.' : ' rendered inline by KaTeX.'}
                </p>
              )
            ) : (
              <div className="text-center text-xs text-slate-400">
                {lang === 'id'
                  ? 'Ketik sintaks LaTeX atau pilih simbol di atas untuk melihat hasil render KaTeX.'
                  : 'Type LaTeX syntax or click a symbol above to see live KaTeX rendering.'}
              </div>
            )}
          </div>

          {!rendered.ok && rendered.error && (
            <div
              data-testid="latex-error-diagnostic"
              className="flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 text-[11px] font-mono text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span className="break-all">{rendered.error}</span>
            </div>
          )}
        </div>
      </div>

      {/* Actions Footer: Copy LaTeX, Add to Workbook, Insert into Docs/Slides */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-[#1E232D] no-print">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleCopy('raw')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
          >
            {copiedType === 'raw' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{lang === 'id' ? 'Salin LaTeX' : 'Copy LaTeX'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy('delimited')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
          >
            {copiedType === 'delimited' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{displayMode === 'block' ? 'Salin $$...$$' : 'Salin $...$'}</span>
          </button>

          {onAddToWorkbook && (
            <button
              type="button"
              data-testid="latex-add-to-workbook-btn"
              onClick={() => {
                if (!latex.trim()) return;
                onAddToWorkbook(plainExprInput.trim() || latex.trim(), latex.trim());
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Simpan ke Blok Rumus' : 'Add to Workbook'}</span>
            </button>
          )}
        </div>

        {insertableDocs.length > 0 && (
          <div className="flex items-center gap-1.5">
            <select
              aria-label={lang === 'id' ? 'Target dokumen untuk sisipkan LaTeX' : 'Target document for LaTeX embed'}
              value={targetDocId}
              onChange={(e) => setTargetDocId(e.target.value)}
              className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-xs text-slate-700 dark:text-slate-200 max-w-[180px]"
            >
              <option value="">
                {lang === 'id' ? 'Sisipkan ke Docs / Slides...' : 'Insert into Docs / Slides...'}
              </option>
              {insertableDocs.map((d) => (
                <option key={d.id} value={d.id}>
                  [{d.type.toUpperCase()}] {d.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!targetDocId || !latex.trim() || inserting}
              onClick={() => void handleInsertIntoDocument()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Sisipkan' : 'Insert'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
