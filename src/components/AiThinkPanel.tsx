import { useState } from 'react';
import { ArrowDownToLine, BrainCircuit, Check, Copy, Loader2, Send, X } from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import type { DeskDocument, Language } from '../types/desk';
import { copyTextToClipboard } from '../utils/browserCompat';
import { sheetToCsv } from '../utils/sheetEngine';
import { MarkdownRenderer } from './editors/MarkdownRenderer';

interface AiThinkPanelProps {
  isOpen: boolean;
  lang: Language;
  activeDoc: DeskDocument | null;
  bearerToken?: string | null;
  onClose: () => void;
  onInsertText: (text: string) => void;
}

function serializeDocumentContext(doc: DeskDocument | null): string {
  if (!doc) return '';
  if (doc.type === 'docs') return doc.docContent ?? '';
  if (doc.type === 'presentations') return doc.presentationData?.markdown ?? '';
  if (doc.type === 'sheets' && doc.sheetData) return sheetToCsv(doc.sheetData, false);
  const structured =
    doc.flowchartData ??
    doc.formData ??
    doc.diaryData ??
    doc.pressData ??
    doc.drawData ??
    doc.craftData ??
    doc.designData ??
    doc.motionData ??
    doc.mathData ??
    doc.ekonometricsData ??
    doc.metricsData ??
    doc.chatData ??
    doc.groupsData ??
    doc.contactsData;
  return structured ? JSON.stringify(structured, null, 2) : '';
}

export function AiThinkPanel({
  isOpen,
  lang,
  activeDoc,
  bearerToken,
  onClose,
  onInsertText,
}: AiThinkPanelProps) {
  const t = DESK_COPY[lang].ai;
  const [prompt, setPrompt] = useState('');
  const [result, setResult] = useState<string>('');
  const [modelUsed, setModelUsed] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const quickPrompts =
    (activeDoc && t.quickPrompts[activeDoc.type]) || t.quickPrompts.default || t.quickPrompts.docs || [];

  const runAnalysis = async (queryText: string) => {
    const clean = queryText.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    setResult('');

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
      const res = await fetch('/api/ai/think', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prompt: clean,
          docTitle: activeDoc?.title ?? 'Workspace',
          docType: activeDoc?.type ?? 'docs',
          context: serializeDocumentContext(activeDoc),
          lang,
        }),
      });
      const data = (await res.json()) as { text?: string; model?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'AI analysis failed');
      }
      setResult(data.text || '');
      setModelUsed(data.model || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI assistant');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runAnalysis(prompt);
  };

  const handleCopy = () => {
    if (!result) return;
    void copyTextToClipboard(result).then((ok) => {
      if (ok) {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      }
    });
  };

  const canInsert =
    activeDoc &&
    (activeDoc.type === 'docs' ||
      activeDoc.type === 'presentations' ||
      activeDoc.type === 'diary');

  return (
    <aside
      aria-label={t.title}
      className="fixed inset-y-0 right-0 z-40 w-full sm:w-[420px] bg-white dark:bg-[#13161C] border-l border-slate-200 dark:border-[#232732] shadow-xl flex flex-col no-print"
    >
      <div className="h-14 px-4 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <BrainCircuit className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
            {t.title}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Deep Thinking panel"
          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{t.subtitle}</p>

        {/* Context-Aware Quick Actions */}
        <div className="space-y-2">
          {quickPrompts.map((qp) => (
            <button
              key={qp.label}
              type="button"
              disabled={loading}
              onClick={() => {
                setPrompt(qp.prompt);
                void runAnalysis(qp.prompt);
              }}
              className="w-full text-left px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] hover:border-blue-500 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
            >
              {qp.label}
            </button>
          ))}
        </div>

        {loading && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#191E28] border border-slate-200 dark:border-[#232732] flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400 shrink-0" />
            <span>{t.thinking}</span>
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
            {error}
          </div>
        )}

        {result && (
          <div className="space-y-3">
            <div className="p-4 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]">
              <MarkdownRenderer markdown={result} compact />
            </div>

            <div className="flex items-center justify-between gap-2">
              {modelUsed && (
                <span className="font-mono text-[11px] text-slate-400 truncate">
                  {modelUsed} · high-thinking
                </span>
              )}
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? t.copied : t.copyResult}</span>
                </button>
                {canInsert && (
                  <button
                    type="button"
                    onClick={() => onInsertText(result)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                    <span>{t.insertIntoDoc}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-slate-200 dark:border-[#232732] flex items-end gap-2 shrink-0"
      >
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={t.placeholder}
          rows={2}
          className="flex-1 px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40 resize-none"
        />
        <button
          type="submit"
          disabled={loading || !prompt.trim()}
          className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 h-10"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{t.send}</span>
        </button>
      </form>
    </aside>
  );
}
