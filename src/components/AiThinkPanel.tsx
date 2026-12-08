import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  BrainCircuit,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FolderSearch,
  FileText,
  Loader2,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import type { DeskDocument, Language } from '../types/desk';
import {
  AI_MODEL_GROUP_META,
  AI_REASONING_MODES,
  AI_REASONING_MODELS,
  buildWorkspaceAiContextBundle,
  DEFAULT_AI_REASONING_MODEL,
  getSmartApplyActionMeta,
  normalizeAiReasoningMode,
  resolveAuthorizedAiModel,
  type AiContextScope,
  type AiModelGroupId,
  type AiReasoningMode,
  type AiThinkResponsePayload,
  type WorkspaceCitedDocument,
} from '../utils/aiReasoningEngine';
import { copyTextToClipboard } from '../utils/browserCompat';
import { MarkdownRenderer } from './editors/MarkdownRenderer';

export interface AiPanelLaunchConfig {
  scope?: AiContextScope;
  mode?: AiReasoningMode;
  prompt?: string;
  autoRun?: boolean;
  nonce: number;
}

interface AiThinkPanelProps {
  isOpen: boolean;
  lang: Language;
  activeDoc: DeskDocument | null;
  documents?: DeskDocument[];
  bearerToken?: string | null;
  launchConfig?: AiPanelLaunchConfig | null;
  onClose: () => void;
  onInsertText: (text: string) => void;
  onOpenDocument?: (doc: DeskDocument) => void;
}

const STORAGE_MODEL_KEY = 'vz_desk_ai_model_v2';
const STORAGE_MODE_KEY = 'vz_desk_ai_mode_v2';

const MODEL_GROUP_ORDER: AiModelGroupId[] = [
  'workers-ai-fast',
  'workers-ai-reasoning',
  'gemini-server',
];

function readSavedModel(): string {
  try {
    const raw = window.localStorage.getItem(STORAGE_MODEL_KEY);
    return resolveAuthorizedAiModel(raw).id;
  } catch {
    return DEFAULT_AI_REASONING_MODEL;
  }
}

function readSavedMode(): AiReasoningMode {
  try {
    const raw = window.localStorage.getItem(STORAGE_MODE_KEY);
    return normalizeAiReasoningMode(raw);
  } catch {
    return 'fast';
  }
}

export function AiThinkPanel({
  isOpen,
  lang,
  activeDoc,
  documents = [],
  bearerToken,
  launchConfig,
  onClose,
  onInsertText,
  onOpenDocument,
}: AiThinkPanelProps) {
  const t = DESK_COPY[lang].ai;
  const [selectedModel, setSelectedModel] = useState<string>(() =>
    typeof window !== 'undefined' ? readSavedModel() : DEFAULT_AI_REASONING_MODEL
  );
  const [reasoningMode, setReasoningMode] = useState<AiReasoningMode>(() =>
    typeof window !== 'undefined' ? readSavedMode() : 'fast'
  );
  const [contextScope, setContextScope] = useState<AiContextScope>(() =>
    activeDoc ? 'active_doc' : 'workspace'
  );
  const [prompt, setPrompt] = useState('');
  const [lastSubmittedPrompt, setLastSubmittedPrompt] = useState('');
  const [responseMeta, setResponseMeta] = useState<AiThinkResponsePayload | null>(null);
  const [citedDocs, setCitedDocs] = useState<WorkspaceCitedDocument[]>([]);
  const [traceExpanded, setTraceExpanded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [appliedSuccess, setAppliedSuccess] = useState(false);

  const lastHandledNonceRef = useRef<number>(0);

  // Keep scope valid when switching between Hub (no activeDoc) and Editor
  useEffect(() => {
    if (!activeDoc && contextScope === 'active_doc') {
      setContextScope('workspace');
    }
  }, [activeDoc, contextScope]);

  const activeModelSpec = useMemo(
    () => resolveAuthorizedAiModel(selectedModel),
    [selectedModel]
  );

  const activeModeSpec = useMemo(
    () => AI_REASONING_MODES.find((m) => m.id === reasoningMode) || AI_REASONING_MODES[0],
    [reasoningMode]
  );

  const handleModelChange = (nextModelId: string) => {
    const valid = resolveAuthorizedAiModel(nextModelId).id;
    setSelectedModel(valid);
    try {
      window.localStorage.setItem(STORAGE_MODEL_KEY, valid);
    } catch {
      // ignore storage errors
    }
  };

  const handleModeChange = (nextMode: AiReasoningMode) => {
    setReasoningMode(nextMode);
    try {
      window.localStorage.setItem(STORAGE_MODE_KEY, nextMode);
    } catch {
      // ignore storage errors
    }
  };

  const runAnalysis = async (
    queryText: string,
    opts?: {
      bypassCache?: boolean;
      overrideScope?: AiContextScope;
      overrideMode?: AiReasoningMode;
      overrideModel?: string;
    }
  ) => {
    const clean = queryText.trim();
    if (!clean) return;

    const effectiveScope: AiContextScope =
      opts?.overrideScope ?? (activeDoc ? contextScope : 'workspace');
    const effectiveMode = opts?.overrideMode ?? reasoningMode;
    const effectiveModel = resolveAuthorizedAiModel(opts?.overrideModel ?? selectedModel).id;

    setLoading(true);
    setError(null);
    setAppliedSuccess(false);
    setLastSubmittedPrompt(clean);

    const bundle = buildWorkspaceAiContextBundle({
      query: clean,
      documents,
      activeDoc,
      scope: effectiveScope,
      maxTotalChars: 11500,
    });
    setCitedDocs(bundle.matchedDocs);

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
      const res = await fetch('/api/ai/think', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prompt: clean,
          docTitle:
            effectiveScope === 'workspace'
              ? lang === 'id'
                ? 'Ruang Kerja VZ Desk (17 Aplikasi)'
                : 'VZ Desk Workspace (17 Apps)'
              : activeDoc?.title ?? 'Workspace',
          docType: activeDoc?.type ?? 'docs',
          context: bundle.serializedContext,
          lang,
          model: effectiveModel,
          reasoningMode: effectiveMode,
          scope: effectiveScope,
          bypassCache: Boolean(opts?.bypassCache),
        }),
      });
      const data = (await res.json()) as AiThinkResponsePayload;
      if (!res.ok) {
        throw new Error(data.error || 'AI analysis failed');
      }
      setResponseMeta(data);
      setTraceExpanded(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : lang === 'id'
          ? 'Gagal terhubung ke layanan Penalaran AI.'
          : 'Unable to reach AI Reasoning service.'
      );
    } finally {
      setLoading(false);
    }
  };

  // Handle external Hub / search-bar launch requests cleanly
  useEffect(() => {
    if (!isOpen || !launchConfig || launchConfig.nonce === lastHandledNonceRef.current) {
      return;
    }
    lastHandledNonceRef.current = launchConfig.nonce;
    const nextScope = launchConfig.scope ?? (activeDoc ? 'active_doc' : 'workspace');
    const nextMode = launchConfig.mode ?? reasoningMode;
    setContextScope(nextScope);
    if (launchConfig.mode) {
      handleModeChange(launchConfig.mode);
    }
    if (typeof launchConfig.prompt === 'string' && launchConfig.prompt.trim()) {
      setPrompt(launchConfig.prompt);
      if (launchConfig.autoRun) {
        void runAnalysis(launchConfig.prompt, {
          overrideScope: nextScope,
          overrideMode: nextMode,
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, launchConfig?.nonce]);

  if (!isOpen) return null;

  const workspaceQuickPrompts =
    lang === 'id'
      ? [
          {
            label: 'Rangkum & hubungkan berkas terbaru lintas 17 aplikasi',
            prompt:
              'Rangkum temuan penting dari berkas-berkas terbaru di ruang kerja VZ Desk saya, sebutkan judul berkasnya, dan tunjukkan keterkaitan antar dokumen.',
            mode: 'fast' as AiReasoningMode,
          },
          {
            label: 'Audit konsistensi angka, formula & daftar sitasi VZ Cite',
            prompt:
              'Lakukan audit silang atas angka, rumus Sheets/Math/Ekonometrics, serta kelengkapan referensi VZ Cite di seluruh berkas ruang kerja saya. Tandai potensi inkonsistensi.',
            mode: 'audit' as AiReasoningMode,
          },
          {
            label: 'Evaluasi naskah & kesiapan publikasi view.vz.gay',
            prompt:
              'Tinjau artikel yang telah atau siap dipublikasikan ke view.vz.gay di ruang kerja saya, lalu berikan rekomendasi peningkatan struktur, judul SEO, dan ringkasan.',
            mode: 'editorial' as AiReasoningMode,
          },
        ]
      : [
          {
            label: 'Synthesize recent files across all 17 VZ Desk apps',
            prompt:
              'Synthesize the key insights across my recent VZ Desk workspace files, cite document titles, and highlight cross-file connections.',
            mode: 'fast' as AiReasoningMode,
          },
          {
            label: 'Cross-audit numbers, formulas & VZ Cite references',
            prompt:
              'Audit numbers, Sheets/Math/Ekonometrics formulas, and VZ Cite bibliography completeness across my workspace files. Flag any inconsistencies.',
            mode: 'audit' as AiReasoningMode,
          },
          {
            label: 'Review drafts & view.vz.gay publishing readiness',
            prompt:
              'Review published and draft articles for view.vz.gay in my workspace and recommend structure, SEO title, and summary improvements.',
            mode: 'editorial' as AiReasoningMode,
          },
        ];

  const docQuickPrompts =
    (activeDoc && t.quickPrompts[activeDoc.type]) ||
    t.quickPrompts.default ||
    t.quickPrompts.docs ||
    [];

  const quickPrompts =
    contextScope === 'workspace'
      ? workspaceQuickPrompts
      : docQuickPrompts.map((qp) => ({ ...qp, mode: reasoningMode }));

  const smartApplyMeta = activeDoc ? getSmartApplyActionMeta(activeDoc.type, lang) : null;
  const resultText = responseMeta?.text || '';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runAnalysis(prompt);
  };

  const handleCopy = () => {
    if (!resultText) return;
    void copyTextToClipboard(resultText).then((ok) => {
      if (ok) {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      }
    });
  };

  const handleSmartApply = () => {
    if (!resultText || !activeDoc) return;
    onInsertText(resultText);
    setAppliedSuccess(true);
    window.setTimeout(() => setAppliedSuccess(false), 2200);
  };

  const liveDocCount = documents.filter((d) => !d.deletedAt).length;
  const executedModelInfo = responseMeta
    ? resolveAuthorizedAiModel(responseMeta.model)
    : null;

  return (
    <aside
      aria-label={t.title}
      data-testid="ai-think-panel"
      className="fixed inset-y-0 right-0 z-40 w-full sm:w-[468px] bg-white dark:bg-[#11151E] border-l border-slate-200 dark:border-[#232836] shadow-2xl flex flex-col no-print"
    >
      {/* Header */}
      <div className="h-14 px-4 border-b border-slate-200 dark:border-[#232836] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <BrainCircuit className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
              {lang === 'id' ? 'Penalaran AI Multi-Model' : 'Multi-Model AI Reasoning'}
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={lang === 'id' ? 'Tutup panel Penalaran AI' : 'Close AI Reasoning panel'}
          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C212E] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Controls: Scope + Model Selector + Guided Reasoning Modes */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-[#232836] bg-slate-50/70 dark:bg-[#0C0F16] space-y-3 shrink-0">
        {/* Context Scope Segmented Control */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#161B26]">
          <button
            type="button"
            disabled={!activeDoc}
            data-testid="ai-scope-active-doc"
            onClick={() => setContextScope('active_doc')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              contextScope === 'active_doc' && activeDoc
                ? 'bg-white dark:bg-[#1F2533] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {lang === 'id' ? 'Dokumen Aktif' : 'Active File'}
            </span>
          </button>
          <button
            type="button"
            data-testid="ai-scope-workspace"
            onClick={() => setContextScope('workspace')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              contextScope === 'workspace' || !activeDoc
                ? 'bg-white dark:bg-[#1F2533] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <FolderSearch className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate font-mono tabular-nums">
              {lang === 'id'
                ? `Lintas Ruang Kerja (${liveDocCount})`
                : `Workspace (${liveDocCount})`}
            </span>
          </button>
        </div>

        {/* Multi-Model Selector (Workers AI Default + CoT + Gemini/Gemma Lite) */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <label htmlFor="vz-ai-model-select" className="font-medium text-slate-700 dark:text-slate-300">
              {lang === 'id' ? 'Mesin & Model AI' : 'AI Engine & Model'}
            </label>
            <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {lang === 'id' ? activeModelSpec.billingNoteId : activeModelSpec.billingNoteEn}
            </span>
          </div>
          <select
            id="vz-ai-model-select"
            data-testid="ai-model-select"
            value={selectedModel}
            onChange={(e) => handleModelChange(e.target.value)}
            className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#252B3B] text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          >
            {MODEL_GROUP_ORDER.map((groupId) => {
              const groupMeta = AI_MODEL_GROUP_META[groupId];
              const groupModels = AI_REASONING_MODELS.filter((m) => m.group === groupId);
              return (
                <optgroup
                  key={groupId}
                  label={lang === 'id' ? groupMeta.labelId : groupMeta.labelEn}
                >
                  {groupModels.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.label}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
            {lang === 'id' ? activeModelSpec.recommendedForId : activeModelSpec.recommendedForEn}
          </p>
        </div>

        {/* Guided Reasoning Mode Selector */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {lang === 'id' ? 'Mode Penalaran Terarah' : 'Guided Reasoning Mode'}
            </span>
            <span className="font-mono tabular-nums">
              {lang === 'id' ? 'Cache KV 10 mnt' : '10m KV Cache'}
            </span>
          </div>
          <div
            role="radiogroup"
            aria-label={lang === 'id' ? 'Mode Penalaran AI' : 'AI Reasoning Mode'}
            className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#161B26]"
          >
            {AI_REASONING_MODES.map((m) => {
              const active = reasoningMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`ai-mode-${m.id}`}
                  onClick={() => handleModeChange(m.id)}
                  className={`px-2 py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                    active
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {lang === 'id' ? m.shortId : m.shortEn}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
            {lang === 'id' ? activeModeSpec.descriptionId : activeModeSpec.descriptionEn}
          </p>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Quick Prompts */}
        <div className="space-y-2">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {contextScope === 'workspace'
              ? lang === 'id'
                ? 'Sintesis Cepat Lintas 17 Aplikasi, VZ Cite & view.vz.gay'
                : 'Quick Synthesis Across 17 Apps, VZ Cite & view.vz.gay'
              : lang === 'id'
              ? `Aksi Cepat untuk ${activeDoc?.title || 'Dokumen Aktif'}`
              : `Quick Actions for ${activeDoc?.title || 'Active File'}`}
          </div>
          {quickPrompts.map((qp) => (
            <button
              key={qp.label}
              type="button"
              disabled={loading}
              onClick={() => {
                setPrompt(qp.prompt);
                if (qp.mode && qp.mode !== reasoningMode) {
                  handleModeChange(qp.mode);
                }
                void runAnalysis(qp.prompt, { overrideMode: qp.mode });
              }}
              className="w-full text-left px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232836] bg-slate-50/70 dark:bg-[#0D1018] hover:border-indigo-500/70 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
            >
              {qp.label}
            </button>
          ))}
        </div>

        {/* Loading State */}
        {loading && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#161B26] border border-slate-200 dark:border-[#232836] flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600 dark:text-indigo-400 shrink-0" />
            <div className="min-w-0">
              <div className="font-medium text-slate-800 dark:text-slate-100">
                {lang === 'id'
                  ? `Menalar dengan ${activeModelSpec.shortLabel}...`
                  : `Reasoning with ${activeModelSpec.shortLabel}...`}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {contextScope === 'workspace'
                  ? lang === 'id'
                    ? `Memindai konteks dari ${liveDocCount} berkas ruang kerja`
                    : `Scanning context across ${liveDocCount} workspace files`
                  : t.thinking}
              </div>
            </div>
          </div>
        )}

        {/* Error State */}
        {error && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
            {error}
          </div>
        )}

        {/* Result Area */}
        {responseMeta && resultText && (
          <div className="space-y-3" data-testid="ai-result-container">
            {/* Collapsible Chain-of-Thought Trace (DeepSeek R1 / QwQ / Thinking) */}
            {responseMeta.reasoningTrace && (
              <div className="rounded-xl border border-slate-200 dark:border-[#232836] bg-slate-50/80 dark:bg-[#0D1018] overflow-hidden">
                <button
                  type="button"
                  aria-expanded={traceExpanded}
                  onClick={() => setTraceExpanded((prev) => !prev)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-[#161B26] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    {traceExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-indigo-500" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-indigo-500" />
                    )}
                    <span>
                      {lang === 'id'
                        ? 'Jejak Penalaran (Chain-of-Thought)'
                        : 'Reasoning Trace (Chain-of-Thought)'}
                    </span>
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-400">
                    {responseMeta.reasoningTrace.length} ch
                  </span>
                </button>
                {traceExpanded && (
                  <div className="px-3.5 pb-3 pt-1 border-t border-slate-200 dark:border-[#232836] text-xs text-slate-600 dark:text-slate-400 whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto font-mono">
                    {responseMeta.reasoningTrace}
                  </div>
                )}
              </div>
            )}

            {/* Main Markdown Answer */}
            <div className="p-4 rounded-xl bg-slate-50/70 dark:bg-[#0D1018] border border-slate-200 dark:border-[#232836]">
              <MarkdownRenderer markdown={resultText} compact />
            </div>

            {/* Clean Unboxed Metadata Line (Zero-Pill Discipline) */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                <span>{executedModelInfo?.shortLabel || responseMeta.model}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {responseMeta.provider === 'workers-ai' ? 'Workers AI' : 'Gemini Lite Server'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {responseMeta.cached
                    ? lang === 'id'
                      ? 'Cache Tepi KV (0 Neuron)'
                      : 'KV Edge Cache (0 Neurons)'
                    : lang === 'id'
                    ? 'Inferensi Langsung'
                    : 'Live Inference'}
                </span>
                {typeof responseMeta.latencyMs === 'number' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{responseMeta.latencyMs}ms</span>
                  </>
                )}
              </div>

              {responseMeta.fallbackUsed && responseMeta.fallbackReason && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400 leading-snug">
                  {responseMeta.fallbackReason}
                </p>
              )}
            </div>

            {/* Action Bar: Refresh (Bypass KV) + Copy + 17-App Smart Apply */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {lastSubmittedPrompt && (
                <button
                  type="button"
                  disabled={loading}
                  data-testid="ai-bypass-cache-btn"
                  onClick={() => void runAnalysis(lastSubmittedPrompt, { bypassCache: true })}
                  title={
                    lang === 'id'
                      ? 'Paksa penalaran ulang tanpa memakai cache KV 10 menit'
                      : 'Force fresh reasoning bypassing 10-minute KV cache'
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232836] text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C212E] cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Segarkan' : 'Bypass KV'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232836] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C212E] cursor-pointer whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? t.copied : t.copyResult}</span>
              </button>

              {activeDoc && smartApplyMeta && (
                <button
                  type="button"
                  data-testid="ai-smart-apply-btn"
                  onClick={handleSmartApply}
                  title={smartApplyMeta.description}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium cursor-pointer ml-auto whitespace-nowrap"
                >
                  {appliedSuccess ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {appliedSuccess
                      ? lang === 'id'
                        ? 'Diterapkan'
                        : 'Applied'
                      : smartApplyMeta.label}
                  </span>
                </button>
              )}
            </div>

            {/* Clickable Cited Workspace Documents */}
            {citedDocs.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-[#232836] space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {lang === 'id'
                      ? 'Dokumen Rujukan Konteks'
                      : 'Referenced Workspace Files'}
                  </span>
                  <span className="font-mono tabular-nums">{citedDocs.length}</span>
                </div>
                <div className="divide-y divide-slate-200/80 dark:divide-[#232836] border border-slate-200 dark:border-[#232836] rounded-xl overflow-hidden bg-white dark:bg-[#0D1018]">
                  {citedDocs.map((refDoc) => {
                    const matchedFullDoc = documents.find((d) => d.id === refDoc.id);
                    return (
                      <div
                        key={refDoc.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-800 dark:text-slate-100 truncate">
                            {refDoc.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span>{DESK_COPY[lang].docTypes[refDoc.type]?.label || refDoc.type}</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{refDoc.folder}</span>
                            {refDoc.citationCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {refDoc.citationCount} VZ Cite
                                </span>
                              </>
                            )}
                            {refDoc.isPublished && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>view.vz.gay</span>
                              </>
                            )}
                          </div>
                        </div>
                        {matchedFullDoc && onOpenDocument && !refDoc.isActive && (
                          <button
                            type="button"
                            onClick={() => onOpenDocument(matchedFullDoc)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-[#252B3B] text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 cursor-pointer shrink-0 whitespace-nowrap"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>{lang === 'id' ? 'Buka' : 'Open'}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Prompt Input Footer */}
      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-slate-200 dark:border-[#232836] bg-white dark:bg-[#11151E] flex items-end gap-2 shrink-0"
      >
        <textarea
          data-testid="ai-prompt-input"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void runAnalysis(prompt);
            }
          }}
          placeholder={
            contextScope === 'workspace'
              ? lang === 'id'
                ? 'Tanya lintas 17 aplikasi, VZ Cite, atau artikel view.vz.gay... (Ctrl+Enter)'
                : 'Ask across 17 apps, VZ Cite, or view.vz.gay articles... (Ctrl+Enter)'
              : t.placeholder
          }
          rows={2}
          className="flex-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#252B3B] text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-600/40 resize-none"
        />
        <button
          type="submit"
          data-testid="ai-submit-btn"
          disabled={loading || !prompt.trim()}
          className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 h-10 whitespace-nowrap"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{t.send}</span>
        </button>
      </form>
    </aside>
  );
}
