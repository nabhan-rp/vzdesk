import type {
  DeskDocType,
  DeskDocument,
  DiaryEntry,
  DrawShape,
  FlowEdge,
  FlowNode,
  FormField,
  Language,
  MathBlock,
  MotionTrack,
  PressSection,
  DesignLayer,
} from '../types/desk';
import { sheetToCsv } from './sheetEngine';

export type AiProviderKind = 'workers-ai' | 'gemini-server';
export type AiModelGroupId = 'workers-ai-fast' | 'workers-ai-reasoning' | 'gemini-server';
export type AiReasoningMode = 'fast' | 'deep' | 'audit' | 'editorial';
export type AiContextScope = 'active_doc' | 'workspace';
export type GeminiThinkingSupport = 'none' | 'minimal_to_high' | 'low_to_xhigh';

export interface AiReasoningModelOption {
  id: string;
  label: string;
  shortLabel: string;
  provider: AiProviderKind;
  group: AiModelGroupId;
  neuronTier: 'low' | 'high' | 'server_key';
  billingNoteId: string;
  billingNoteEn: string;
  supportsCotTags: boolean;
  geminiThinkingSupport: GeminiThinkingSupport;
  recommendedForId: string;
  recommendedForEn: string;
}

export interface AiReasoningModeOption {
  id: AiReasoningMode;
  labelId: string;
  labelEn: string;
  shortId: string;
  shortEn: string;
  descriptionId: string;
  descriptionEn: string;
}

export interface WorkspaceCitedDocument {
  id: string;
  title: string;
  type: DeskDocType;
  folder: string;
  snippet: string;
  score: number;
  isActive: boolean;
  isPublished: boolean;
  publishSlug?: string;
  citationCount: number;
}

export interface WorkspaceAiContextBundle {
  serializedContext: string;
  matchedDocs: WorkspaceCitedDocument[];
  totalScannedDocs: number;
  totalCitationsIndexed: number;
  totalPublishedIndexed: number;
}

export interface AiThinkResponsePayload {
  text: string;
  reasoningTrace?: string | null;
  model: string;
  requestedModel?: string;
  provider: AiProviderKind;
  reasoningMode: AiReasoningMode;
  cached: boolean;
  cacheTtlSeconds?: number;
  fallbackUsed?: boolean;
  fallbackReason?: string | null;
  latencyMs?: number;
  error?: string;
}

export const DEFAULT_AI_REASONING_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';
export const FALLBACK_WORKERS_AI_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';
export const FALLBACK_GEMINI_SERVER_MODEL = 'gemini-3.1-flash-lite';
export const AI_THINK_CACHE_TTL_SECONDS = 600; // 10 minutes in DESK_KV

export const AI_REASONING_MODELS: AiReasoningModelOption[] = [
  // Group 1: Cloudflare Workers AI — Fast & Low-Neuron (Included in 10,000 free Neurons/day; overage $0.011/1k Neurons on Workers Paid)
  {
    id: '@cf/meta/llama-3.1-8b-instruct-fast',
    label: 'Llama 3.1 8B Fast (Default)',
    shortLabel: 'Llama 3.1 8B Fast',
    provider: 'workers-ai',
    group: 'workers-ai-fast',
    neuronTier: 'low',
    billingNoteId: 'Hemat Neuron · 10rb gratis/hari',
    billingNoteEn: 'Low Neurons · 10k free/day',
    supportsCotTags: false,
    geminiThinkingSupport: 'none',
    recommendedForId: 'Default cepat & hemat kuota untuk ringkasan, draf, dan pencarian lintas berkas.',
    recommendedForEn: 'Fast, low-neuron default for summaries, drafts, and workspace synthesis.',
  },
  {
    id: '@cf/google/gemma-3-12b-it',
    label: 'Gemma 3 12B IT',
    shortLabel: 'Gemma 3 12B IT',
    provider: 'workers-ai',
    group: 'workers-ai-fast',
    neuronTier: 'low',
    billingNoteId: 'Hemat Neuron · 10rb gratis/hari',
    billingNoteEn: 'Low Neurons · 10k free/day',
    supportsCotTags: false,
    geminiThinkingSupport: 'none',
    recommendedForId: 'Kualitas bahasa Indonesia & editorial halus langsung di Workers AI.',
    recommendedForEn: 'Polished multilingual writing and analysis directly on Workers AI.',
  },
  {
    id: '@cf/google/gemma-7b-it-lora',
    label: 'Gemma 7B IT',
    shortLabel: 'Gemma 7B IT',
    provider: 'workers-ai',
    group: 'workers-ai-fast',
    neuronTier: 'low',
    billingNoteId: 'Hemat Neuron · 10rb gratis/hari',
    billingNoteEn: 'Low Neurons · 10k free/day',
    supportsCotTags: false,
    geminiThinkingSupport: 'none',
    recommendedForId: 'Ringan untuk catatan cepat, revisi paragraf, dan poin presentasi.',
    recommendedForEn: 'Lightweight for quick notes, edits, and slide bullet generation.',
  },
  {
    id: '@cf/meta/llama-3.2-3b-instruct',
    label: 'Llama 3.2 3B Instruct',
    shortLabel: 'Llama 3.2 3B',
    provider: 'workers-ai',
    group: 'workers-ai-fast',
    neuronTier: 'low',
    billingNoteId: 'Ultra Hemat Neuron',
    billingNoteEn: 'Ultra-Low Neurons',
    supportsCotTags: false,
    geminiThinkingSupport: 'none',
    recommendedForId: 'Konsumsi neuron terendah untuk klasifikasi cepat & draf singkat.',
    recommendedForEn: 'Lowest neuron usage for rapid classification and short drafts.',
  },
  {
    id: '@cf/mistral/mistral-7b-instruct-v0.2',
    label: 'Mistral 7B Instruct v0.2',
    shortLabel: 'Mistral 7B v0.2',
    provider: 'workers-ai',
    group: 'workers-ai-fast',
    neuronTier: 'low',
    billingNoteId: 'Hemat Neuron · 10rb gratis/hari',
    billingNoteEn: 'Low Neurons · 10k free/day',
    supportsCotTags: false,
    geminiThinkingSupport: 'none',
    recommendedForId: 'Terstruktur untuk garis besar laporan, SOP, dan diagram alir.',
    recommendedForEn: 'Structured output for reports, SOPs, and flowchart steps.',
  },
  {
    id: '@cf/qwen/qwen1.5-7b-chat-awq',
    label: 'Qwen 1.5 7B Chat AWQ',
    shortLabel: 'Qwen 1.5 7B AWQ',
    provider: 'workers-ai',
    group: 'workers-ai-fast',
    neuronTier: 'low',
    billingNoteId: 'Hemat Neuron · 10rb gratis/hari',
    billingNoteEn: 'Low Neurons · 10k free/day',
    supportsCotTags: false,
    geminiThinkingSupport: 'none',
    recommendedForId: 'Cepat untuk olah tabel CSV, rumus dasar, dan tanya-jawab ringkas.',
    recommendedForEn: 'Snappy for CSV tables, basic formulas, and concise Q&A.',
  },

  // Group 2: Cloudflare Workers AI — Deep Reasoning & STEM (Shares 10k free daily Neurons, higher neuron consumption per token -> pay-as-you-go $0.011/1k over 10k/day)
  {
    id: '@cf/deepseek-ai/deepseek-r1-distill-qwen-32b',
    label: 'DeepSeek R1 Distill Qwen 32B (CoT)',
    shortLabel: 'DeepSeek R1 32B',
    provider: 'workers-ai',
    group: 'workers-ai-reasoning',
    neuronTier: 'high',
    billingNoteId: 'Neuron Tinggi · 10rb gratis/hari lalu PAYG',
    billingNoteEn: 'Higher Neurons · 10k free/day then PAYG',
    supportsCotTags: true,
    geminiThinkingSupport: 'none',
    recommendedForId: 'Penalaran bertahap (Chain-of-Thought) untuk audit argumen & analisis mendalam.',
    recommendedForEn: 'Chain-of-Thought step-by-step reasoning for deep audits and analysis.',
  },
  {
    id: '@cf/qwen/qwq-32b',
    label: 'Qwen QwQ 32B (STEM & Logika)',
    shortLabel: 'Qwen QwQ 32B',
    provider: 'workers-ai',
    group: 'workers-ai-reasoning',
    neuronTier: 'high',
    billingNoteId: 'Neuron Tinggi · 10rb gratis/hari lalu PAYG',
    billingNoteEn: 'Higher Neurons · 10k free/day then PAYG',
    supportsCotTags: true,
    geminiThinkingSupport: 'none',
    recommendedForId: 'Spesialis penalaran VZ Math, VZ Ekonometrics, rumus Sheets, dan logika.',
    recommendedForEn: 'Specialized for VZ Math, VZ Ekonometrics, formulas, and logic.',
  },
  {
    id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    label: 'Llama 3.3 70B FP8 Fast (Sintesis)',
    shortLabel: 'Llama 3.3 70B FP8',
    provider: 'workers-ai',
    group: 'workers-ai-reasoning',
    neuronTier: 'high',
    billingNoteId: 'Neuron Tinggi · 10rb gratis/hari lalu PAYG',
    billingNoteEn: 'Higher Neurons · 10k free/day then PAYG',
    supportsCotTags: false,
    geminiThinkingSupport: 'none',
    recommendedForId: 'Sintesis mendalam lintas banyak berkas 17 aplikasi dan naskah panjang.',
    recommendedForEn: 'High-accuracy synthesis across multiple workspace documents.',
  },

  // Group 3: Google Gemini / Gemma Lite Server (Uses GEMINI_API_KEY secret on server; no expensive flagship models)
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite',
    shortLabel: 'Gemini 3.1 Flash Lite',
    provider: 'gemini-server',
    group: 'gemini-server',
    neuronTier: 'server_key',
    billingNoteId: 'Kuota GEMINI_API_KEY Server',
    billingNoteEn: 'Server GEMINI_API_KEY Quota',
    supportsCotTags: false,
    geminiThinkingSupport: 'minimal_to_high',
    recommendedForId: 'Model Google super ringan & responsif untuk penyuntingan dan ringkasan.',
    recommendedForEn: 'Ultra-lightweight Google model for snappy editing and summaries.',
  },
  {
    id: 'gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash Lite',
    shortLabel: 'Gemini 2.5 Flash Lite',
    provider: 'gemini-server',
    group: 'gemini-server',
    neuronTier: 'server_key',
    billingNoteId: 'Kuota GEMINI_API_KEY Server',
    billingNoteEn: 'Server GEMINI_API_KEY Quota',
    supportsCotTags: false,
    geminiThinkingSupport: 'none',
    recommendedForId: 'Alternatif ringan stabil untuk tugas harian berbiaya rendah.',
    recommendedForEn: 'Stable low-cost lite model for everyday workspace queries.',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (Flash)',
    shortLabel: 'Gemini 4 Hydrogen',
    provider: 'gemini-server',
    group: 'gemini-server',
    neuronTier: 'server_key',
    billingNoteId: 'Kuota GEMINI_API_KEY Server',
    billingNoteEn: 'Server GEMINI_API_KEY Quota',
    supportsCotTags: false,
    geminiThinkingSupport: 'low_to_xhigh',
    recommendedForId: 'Penalaran multimodal & konteks luas dengan kedalaman berpikir adaptif.',
    recommendedForEn: 'Balanced reasoning with adaptive thinking depth and large context.',
  },
  {
    id: 'gemma-3-12b-it',
    label: 'Gemma 3 12B IT (Server)',
    shortLabel: 'Gemma 3 12B Server',
    provider: 'gemini-server',
    group: 'gemini-server',
    neuronTier: 'server_key',
    billingNoteId: 'Kuota GEMINI_API_KEY Server',
    billingNoteEn: 'Server GEMINI_API_KEY Quota',
    supportsCotTags: false,
    geminiThinkingSupport: 'none',
    recommendedForId: 'Model terbuka Gemma 3 12B lewat endpoint Google GenAI server.',
    recommendedForEn: 'Open Gemma 3 12B served through the server Google GenAI endpoint.',
  },
];

export const AI_MODEL_GROUP_META: Record<
  AiModelGroupId,
  { labelId: string; labelEn: string; captionId: string; captionEn: string }
> = {
  'workers-ai-fast': {
    labelId: 'Cloudflare Workers AI · Cepat & Hemat Neuron',
    labelEn: 'Cloudflare Workers AI · Fast & Low-Neuron',
    captionId: 'Termasuk 10.000 Neuron gratis/hari (Workers Paid PAYG $0,011/1rb jika lewat kuota).',
    captionEn: 'Included in 10,000 free Neurons/day ($0.011/1k Neurons overage on Workers Paid).',
  },
  'workers-ai-reasoning': {
    labelId: 'Cloudflare Workers AI · Penalaran CoT & STEM',
    labelEn: 'Cloudflare Workers AI · Deep Reasoning & STEM',
    captionId: 'Berbagi kuota 10.000 Neuron gratis/hari, namun konsumsi neuron/token lebih besar (PAYG jika lewat).',
    captionEn: 'Shares the 10,000 free daily Neurons pool with higher neuron burn per token (PAYG overage).',
  },
  'gemini-server': {
    labelId: 'Google Gemini / Gemma Lite Server',
    labelEn: 'Google Gemini / Gemma Lite Server',
    captionId: 'Memakai GEMINI_API_KEY server (auto-fallback ke Workers AI bila tidak tersedia).',
    captionEn: 'Uses server GEMINI_API_KEY (auto-falls back to Workers AI if unavailable).',
  },
};

export const AI_REASONING_MODES: AiReasoningModeOption[] = [
  {
    id: 'fast',
    labelId: 'Cepat & Ringkas',
    labelEn: 'Fast & Concise',
    shortId: 'Cepat',
    shortEn: 'Fast',
    descriptionId: 'Ringkasan eksekutif & jawaban langsung hemat kuota neuron.',
    descriptionEn: 'Executive summary and direct answers conserving neuron quota.',
  },
  {
    id: 'deep',
    labelId: 'Penalaran Mendalam (CoT)',
    labelEn: 'Deep Reasoning (CoT)',
    shortId: 'Mendalam',
    shortEn: 'Deep CoT',
    descriptionId: 'Analisis berlapis langkah demi langkah dengan argumen & sintesis kritis.',
    descriptionEn: 'Layered step-by-step reasoning with critical synthesis.',
  },
  {
    id: 'audit',
    labelId: 'Audit Data, Formula & Sitasi',
    labelEn: 'Audit Data & Citations',
    shortId: 'Audit',
    shortEn: 'Audit',
    descriptionId: 'Verifikasi angka, rumus Sheets/Math/Ekonometrics, konsistensi logika & VZ Cite.',
    descriptionEn: 'Verify numbers, formulas, logical consistency, and VZ Cite references.',
  },
  {
    id: 'editorial',
    labelId: 'Editorial & Publikasi',
    labelEn: 'Editorial & Publish',
    shortId: 'Editorial',
    shortEn: 'Editorial',
    descriptionId: 'Polesan gaya bahasa, struktur publikasi view.vz.gay, dan naskah siap terbit.',
    descriptionEn: 'Refine prose, view.vz.gay publishing structure, and ready-to-insert copy.',
  },
];

const MODEL_BY_ID = new Map<string, AiReasoningModelOption>(
  AI_REASONING_MODELS.map((m) => [m.id, m])
);

const VALID_MODES = new Set<AiReasoningMode>(['fast', 'deep', 'audit', 'editorial']);

export function resolveAuthorizedAiModel(requestedModel?: string | null): AiReasoningModelOption {
  const clean = (requestedModel || '').trim();
  if (clean && MODEL_BY_ID.has(clean)) {
    return MODEL_BY_ID.get(clean)!;
  }
  return MODEL_BY_ID.get(DEFAULT_AI_REASONING_MODEL)!;
}

export function isAuthorizedAiModelId(modelId?: string | null): boolean {
  const clean = (modelId || '').trim();
  return Boolean(clean && MODEL_BY_ID.has(clean));
}

export function normalizeAiReasoningMode(mode?: string | null): AiReasoningMode {
  const clean = (mode || '').trim().toLowerCase() as AiReasoningMode;
  return VALID_MODES.has(clean) ? clean : 'fast';
}

export function normalizeAiContextScope(scope?: string | null): AiContextScope {
  return scope === 'workspace' ? 'workspace' : 'active_doc';
}

export function resolveGeminiThinkingLevelForMode(
  model: AiReasoningModelOption,
  mode: AiReasoningMode
): 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH' | null {
  if (model.geminiThinkingSupport === 'none') return null;
  if (model.geminiThinkingSupport === 'minimal_to_high') {
    if (mode === 'fast') return 'MINIMAL';
    if (mode === 'editorial') return 'LOW';
    if (mode === 'audit') return 'MEDIUM';
    return 'HIGH';
  }
  // low_to_xhigh (e.g. gemini-4-hydrogen — MINIMAL is prohibited and returns 400)
  if (mode === 'fast') return 'LOW';
  if (mode === 'editorial') return 'MEDIUM';
  return 'HIGH';
}

export function buildAiReasoningSystemInstruction(
  mode: AiReasoningMode,
  lang: Language,
  scope: AiContextScope,
  docType?: DeskDocType
): string {
  const langRule =
    lang === 'en'
      ? 'Respond clearly in well-structured English using clean Markdown.'
      : 'Jawab dengan jelas, terstruktur, dan siap pakai dalam Bahasa Indonesia menggunakan Markdown yang rapi.';

  const scopeRule =
    scope === 'workspace'
      ? 'You are reasoning across multiple files in the user’s VZ Desk 17-app workspace (including VZ Cite bibliography entries and view.vz.gay published articles). Explicitly cite matching document titles in bold when synthesizing findings across files.'
      : `You are reasoning on the active VZ Desk file (app type: ${docType || 'docs'}). Tailor formatting so the user can directly apply or insert your output into ${docType || 'docs'}.`;

  let modeRule = '';
  switch (mode) {
    case 'fast':
      modeRule =
        'Mode: Fast & Concise. Give a crisp, high-signal answer with key bullet points or ready-to-use output without filler.';
      break;
    case 'deep':
      modeRule =
        'Mode: Deep Step-by-Step Reasoning. Break the problem into explicit reasoning steps, compare trade-offs, verify assumptions, and conclude with an actionable recommendation.';
      break;
    case 'audit':
      modeRule =
        'Mode: Data, Formula & Citation Audit. Rigorously check calculations, spreadsheet/math/econometric formulas, missing variables, logical contradictions, and bibliography/citation completeness. Flag exact issues and provide corrected formulas or text.';
      break;
    case 'editorial':
      modeRule =
        'Mode: Editorial & Publishing Polish. Improve clarity, narrative flow, executive tone, headings, and SEO readiness for view.vz.gay publication while preserving factual accuracy.';
      break;
  }

  const appFormatHint =
    docType === 'sheets'
      ? 'When proposing tabular data, format it as a clean Markdown table so it can be inserted directly into VZ Sheets cells.'
      : docType === 'forms'
      ? 'When proposing survey/quiz questions, list them as numbered lines (1. ..., 2. ...) with optional choices in parentheses like "(pilihan: A, B, C)".'
      : docType === 'flowcharts'
      ? 'When proposing a process or diagram, list sequential steps as numbered lines (1. ..., 2. ...) so they can be converted directly into VZ Flowcharts nodes.'
      : docType === 'presentations'
      ? 'When proposing slides, start with a clear slide heading (## Title) followed by 3-5 concise bullets.'
      : docType === 'math'
      ? 'Include clean mathematical expressions or LaTeX formulas (e.g. `f(x) = ...` or `$$...$$`) so they can be inserted into VZ Math blocks.'
      : '';

  return [
    'You are VZ Desk Penalaran AI for desk.vz.gay (17-app hybrid Cloudflare Workers office suite with VZ Cite, view.vz.gay UGC publishing, AES-256 .anf Vault, and Galbay SSO ecosystem).',
    scopeRule,
    modeRule,
    appFormatHint,
    langRule,
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * Fast, synchronous, platform-independent 64-bit FNV-1a hex digest used for deterministic cache keys
 * in both browsers, Node.js, and Cloudflare Workers without needing async crypto in pure helpers.
 */
export function computeDeterministicHashHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function buildAiThinkCacheKey(params: {
  modelId: string;
  reasoningMode: AiReasoningMode;
  scope: AiContextScope;
  lang: string;
  docType?: string;
  prompt: string;
  context: string;
}): string {
  const normalizedPrompt = params.prompt.trim().replace(/\s+/g, ' ').toLowerCase();
  const normalizedContext = params.context.trim().slice(0, 12000);
  const fingerprint = computeDeterministicHashHex(
    [
      params.modelId.trim(),
      params.reasoningMode,
      params.scope,
      params.lang || 'id',
      params.docType || 'docs',
      normalizedPrompt,
      normalizedContext,
    ].join('\u001f')
  );
  return `ai_think:v2:${fingerprint}`;
}

/**
 * Separates `<think>...</think>` or `<thought>...</thought>` Chain-of-Thought blocks
 * emitted by DeepSeek R1 / QwQ models from the final user-facing answer.
 */
export function extractReasoningTrace(rawText: string): {
  answer: string;
  reasoningTrace: string | null;
} {
  const text = (rawText || '').trim();
  if (!text) return { answer: '', reasoningTrace: null };

  const traces: string[] = [];
  const cleaned = text
    .replace(/<(?:think|thought)>([\s\S]*?)<\/(?:think|thought)>/gi, (_match, inner: string) => {
      const piece = (inner || '').trim();
      if (piece) traces.push(piece);
      return '';
    })
    // Handle truncated/unclosed leading <think> tag if model hit output limit mid-thought
    .replace(/^<(?:think|thought)>([\s\S]*)$/i, (_match, inner: string) => {
      const piece = (inner || '').trim();
      if (piece) traces.push(piece);
      return '';
    })
    .trim();

  const reasoningTrace = traces.length > 0 ? traces.join('\n\n') : null;
  if (!cleaned && reasoningTrace) {
    return { answer: reasoningTrace, reasoningTrace: null };
  }
  return { answer: cleaned, reasoningTrace };
}

/**
 * Extracts text content (and optional reasoning_content) from heterogeneous Cloudflare Workers AI responses.
 */
export function extractWorkersAiResponseText(aiResult: unknown): {
  rawText: string;
  separateReasoning?: string;
} {
  if (!aiResult) return { rawText: '' };
  if (typeof aiResult === 'string') return { rawText: aiResult.trim() };
  if (typeof aiResult !== 'object') return { rawText: String(aiResult) };

  const obj = aiResult as Record<string, unknown>;
  // REST envelope `{ result: { ... } }`
  if (obj.result && typeof obj.result === 'object') {
    return extractWorkersAiResponseText(obj.result);
  }
  // OpenAI-compatible choices array (used by DeepSeek R1, QwQ, Llama 3.3, Gemma 3)
  if (Array.isArray(obj.choices) && obj.choices.length > 0) {
    const first = obj.choices[0] as Record<string, unknown>;
    const msg = (first.message || first) as Record<string, unknown>;
    const content = typeof msg.content === 'string' ? msg.content : '';
    const reasoning =
      typeof msg.reasoning_content === 'string'
        ? msg.reasoning_content
        : typeof msg.reasoning === 'string'
        ? msg.reasoning
        : undefined;
    return {
      rawText: content.trim(),
      separateReasoning: reasoning?.trim() || undefined,
    };
  }
  // Standard Cloudflare Workers AI `{ response: string }`
  if (typeof obj.response === 'string') {
    return { rawText: obj.response.trim() };
  }
  if (typeof obj.text === 'string') {
    return { rawText: obj.text.trim() };
  }
  return { rawText: '' };
}

export function serializeDocumentForAi(doc: DeskDocument | null, maxChars = 6000): string {
  if (!doc) return '';
  const sections: string[] = [];

  if (doc.sharing?.visibility === 'published' && doc.sharing.publish) {
    sections.push(
      `[view.vz.gay Published] slug: /${doc.sharing.publish.slug} · category: ${doc.sharing.publish.category} · SEO: ${doc.sharing.publish.seoTitle}`
    );
  }

  const citations = doc.docSettings?.citations?.items ?? [];
  if (citations.length > 0) {
    const citeSummary = citations
      .slice(0, 12)
      .map(
        (c) =>
          `- ${(c.authors || []).join(', ')} (${c.year}). ${c.title}${c.venue ? `. ${c.venue}` : ''}${c.doi ? ` DOI:${c.doi}` : ''}`
      )
      .join('\n');
    sections.push(`[VZ Cite References (${citations.length})]\n${citeSummary}`);
  }

  let bodyText = '';
  if (doc.type === 'docs') {
    bodyText = doc.docContent ?? '';
  } else if (doc.type === 'presentations') {
    bodyText = doc.presentationData?.markdown ?? '';
  } else if (doc.type === 'sheets' && doc.sheetData) {
    bodyText = sheetToCsv(doc.sheetData, false);
  } else if (doc.type === 'forms' && doc.formData) {
    const fieldsSummary = doc.formData.fields
      .map((f, i) => `${i + 1}. [${f.type}${f.required ? '*' : ''}] ${f.label}${f.options?.length ? ` (${f.options.join(', ')})` : ''}`)
      .join('\n');
    bodyText = `Description: ${doc.formData.description}\nFields (${doc.formData.fields.length}):\n${fieldsSummary}\nResponses count: ${doc.formData.responses.length}`;
  } else if (doc.type === 'diary' && doc.diaryData) {
    bodyText = doc.diaryData.entries
      .slice(0, 8)
      .map((e) => `### ${e.date} — ${e.title} (${e.mood})\n${e.body}`)
      .join('\n\n');
  } else if (doc.type === 'press' && doc.pressData) {
    bodyText = [
      `${doc.pressData.masthead} · ${doc.pressData.issueLabel}`,
      `# ${doc.pressData.leadTitle}`,
      doc.pressData.leadSummary,
      ...doc.pressData.sections.map((s) => `## ${s.heading}\n${s.body}`),
    ].join('\n\n');
  } else if (doc.type === 'flowcharts' && doc.flowchartData) {
    const nodes = doc.flowchartData.nodes.map((n) => `- [${n.kind}] ${n.id}: ${n.label}`).join('\n');
    const edges = doc.flowchartData.edges
      .map((e) => `- ${e.from} -> ${e.to}${e.label ? ` (${e.label})` : ''}`)
      .join('\n');
    bodyText = `Nodes:\n${nodes}\nEdges:\n${edges}`;
  } else if (doc.type === 'math' && doc.mathData) {
    bodyText = [
      ...doc.mathData.blocks.map((b) => `- ${b.label}: ${b.expression}${b.latex ? ` | LaTeX: ${b.latex}` : ''}${b.note ? ` (${b.note})` : ''}`),
      doc.mathData.plotExpression ? `Plot: ${doc.mathData.plotExpression} [${doc.mathData.xMin}, ${doc.mathData.xMax}]` : '',
      doc.mathData.notes ? `Notes: ${doc.mathData.notes}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  } else if (doc.type === 'ekonometrics' && doc.ekonometricsData) {
    const rows = doc.ekonometricsData.rows
      .slice(0, 20)
      .map((r) => `${r.label}: X=${r.x}, Y=${r.y}${r.x2 !== undefined ? `, X2=${r.x2}` : ''}`)
      .join('\n');
    bodyText = `Model: ${doc.ekonometricsData.modelType || 'ols'} | X=${doc.ekonometricsData.xLabel}, Y=${doc.ekonometricsData.yLabel}\nRows:\n${rows}\nNotes: ${doc.ekonometricsData.notes}`;
  } else if (doc.type === 'metrics' && doc.metricsData) {
    const top = doc.metricsData.topPages
      .slice(0, 8)
      .map((p) => `- ${p.title} (${p.docType}): ${p.views} views, avg ${p.avgDurationSec}s`)
      .join('\n');
    bodyText = `Domain: ${doc.metricsData.siteDomain} (${doc.metricsData.period})\nTop Pages:\n${top}${doc.metricsData.notes ? `\nNotes: ${doc.metricsData.notes}` : ''}`;
  } else if (doc.type === 'chat' && doc.chatData) {
    bodyText = doc.chatData.channels
      .slice(0, 5)
      .map((ch) => {
        const msgs = ch.messages
          .filter((m) => !m.isDeleted)
          .slice(-8)
          .map((m) => `  - ${m.senderName}: ${m.text}`)
          .join('\n');
        return `#${ch.name} (${ch.topic})\n${msgs}`;
      })
      .join('\n\n');
  } else if (doc.type === 'groups' && doc.groupsData) {
    bodyText = doc.groupsData.groups
      .map(
        (g) =>
          `- ${g.name} (@${g.handle}): ${g.description} (${g.members.length} members)${g.rules ? ` | Rules: ${g.rules}` : ''}`
      )
      .join('\n');
  } else if (doc.type === 'contacts' && doc.contactsData) {
    bodyText = doc.contactsData.contacts
      .slice(0, 20)
      .map((c) => `- ${c.name} <${c.ssoEmail}> · ${c.org} (${c.role})${c.notes ? ` — ${c.notes}` : ''}`)
      .join('\n');
  } else {
    const structured =
      doc.drawData ?? doc.craftData ?? doc.designData ?? doc.motionData;
    bodyText = structured ? JSON.stringify(structured, null, 2) : '';
  }

  if (bodyText.trim()) {
    sections.push(bodyText.trim());
  }

  const combined = sections.join('\n\n').trim();
  return combined.length > maxChars ? `${combined.slice(0, maxChars)}\n…[truncated]` : combined;
}

function tokenizeQuery(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/[^a-z0-9\u00c0-\u024f\s_-]/gi, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2);
}

/**
 * Builds a ranked, token-budgeted context bundle for either the active document
 * or cross-workspace synthesis across all 17 VZ Desk apps, VZ Cite entries, and view.vz.gay articles.
 */
export function buildWorkspaceAiContextBundle(params: {
  query: string;
  documents: DeskDocument[];
  activeDoc: DeskDocument | null;
  scope: AiContextScope;
  maxTotalChars?: number;
}): WorkspaceAiContextBundle {
  const maxTotalChars = params.maxTotalChars ?? 11500;
  const liveDocs = params.documents.filter((d) => !d.deletedAt);
  const totalCitationsIndexed = liveDocs.reduce(
    (sum, d) => sum + (d.docSettings?.citations?.items?.length ?? 0),
    0
  );
  const totalPublishedIndexed = liveDocs.filter(
    (d) => d.sharing?.visibility === 'published'
  ).length;

  if (params.scope === 'active_doc' && params.activeDoc) {
    const serialized = serializeDocumentForAi(params.activeDoc, maxTotalChars);
    return {
      serializedContext: serialized,
      matchedDocs: [
        {
          id: params.activeDoc.id,
          title: params.activeDoc.title,
          type: params.activeDoc.type,
          folder: params.activeDoc.folder,
          snippet: serialized.slice(0, 160).replace(/\s+/g, ' ').trim(),
          score: 100,
          isActive: true,
          isPublished: params.activeDoc.sharing?.visibility === 'published',
          publishSlug: params.activeDoc.sharing?.publish?.slug,
          citationCount: params.activeDoc.docSettings?.citations?.items?.length ?? 0,
        },
      ],
      totalScannedDocs: 1,
      totalCitationsIndexed: params.activeDoc.docSettings?.citations?.items?.length ?? 0,
      totalPublishedIndexed: params.activeDoc.sharing?.visibility === 'published' ? 1 : 0,
    };
  }

  const queryTokens = tokenizeQuery(params.query);
  const scored = liveDocs.map((doc) => {
    const excerpt = serializeDocumentForAi(doc, 1600);
    const haystack = [
      doc.title,
      doc.type,
      doc.folder,
      ...(doc.tags || []),
      doc.sharing?.publish?.slug || '',
      doc.sharing?.publish?.category || '',
      excerpt,
    ]
      .join(' ')
      .toLowerCase();

    let score = 0;
    if (params.activeDoc && doc.id === params.activeDoc.id) score += 40;
    if (doc.starred) score += 6;
    if (doc.sharing?.visibility === 'published') score += 4;
    if ((doc.docSettings?.citations?.items?.length ?? 0) > 0) score += 3;

    const titleLower = doc.title.toLowerCase();
    const citationsText = (doc.docSettings?.citations?.items ?? [])
      .map((c) => `${(c.authors || []).join(' ')} ${c.title} ${c.year} ${c.venue || ''} ${c.bibtexKey || ''}`)
      .join(' ')
      .toLowerCase();
    for (const token of queryTokens) {
      if (titleLower.includes(token)) score += 18;
      if (citationsText && citationsText.includes(token)) score += 14;
      if (doc.type.toLowerCase() === token) score += 15;
      if ((doc.tags || []).some((tag) => tag.toLowerCase().includes(token))) score += 12;
      if (haystack.includes(token)) score += 5;
    }

    // Small recency boost
    const updatedMs = Date.parse(doc.updatedAt || '');
    if (Number.isFinite(updatedMs)) {
      score += Math.min(4, Math.max(0, (updatedMs - 1_700_000_000_000) / 1e11));
    }

    return { doc, excerpt, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const selected = scored.slice(0, 7);

  const matchedDocs: WorkspaceCitedDocument[] = [];
  const contextParts: string[] = [
    `[VZ DESK WORKSPACE SUMMARY: ${liveDocs.length} active files across 17 apps · ${totalPublishedIndexed} published on view.vz.gay · ${totalCitationsIndexed} VZ Cite references]`,
  ];

  let remainingChars = maxTotalChars - contextParts[0].length;
  for (const item of selected) {
    if (remainingChars < 240) break;
    const perDocBudget = Math.min(1800, remainingChars - 120);
    const snippetFull = item.excerpt.slice(0, Math.max(160, perDocBudget));
    const header = `=== FILE: "${item.doc.title}" | app: ${item.doc.type} | folder: ${item.doc.folder}${item.doc.sharing?.visibility === 'published' ? ` | published: view.vz.gay/${item.doc.sharing.publish?.slug || ''}` : ''} ===`;
    const block = `${header}\n${snippetFull}`;
    contextParts.push(block);
    remainingChars -= block.length + 2;

    matchedDocs.push({
      id: item.doc.id,
      title: item.doc.title,
      type: item.doc.type,
      folder: item.doc.folder,
      snippet: item.excerpt.slice(0, 140).replace(/\s+/g, ' ').trim(),
      score: Math.round(item.score * 10) / 10,
      isActive: Boolean(params.activeDoc && item.doc.id === params.activeDoc.id),
      isPublished: item.doc.sharing?.visibility === 'published',
      publishSlug: item.doc.sharing?.publish?.slug,
      citationCount: item.doc.docSettings?.citations?.items?.length ?? 0,
    });
  }

  return {
    serializedContext: contextParts.join('\n\n'),
    matchedDocs,
    totalScannedDocs: liveDocs.length,
    totalCitationsIndexed,
    totalPublishedIndexed,
  };
}

export function getSmartApplyActionMeta(
  docType: DeskDocType,
  lang: Language
): { label: string; description: string } {
  const map: Record<DeskDocType, { id: [string, string]; en: [string, string] }> = {
    docs: {
      id: ['Sisipkan ke VZ Docs', 'Tambahkan hasil ke akhir dokumen'],
      en: ['Insert into VZ Docs', 'Append result to document body'],
    },
    sheets: {
      id: ['Terapkan Baris ke VZ Sheets', 'Ekstrak tabel/baris ke sel kosong berikutnya'],
      en: ['Apply Rows to VZ Sheets', 'Insert parsed table/rows into next empty cells'],
    },
    presentations: {
      id: ['Tambah Slide ke VZ Presentations', 'Sisipkan sebagai slide baru di dek presentasi'],
      en: ['Add Slide to Presentations', 'Append as a new slide in your deck'],
    },
    forms: {
      id: ['Tambah Pertanyaan ke VZ Forms', 'Ubah daftar hasil menjadi butir pertanyaan formulir'],
      en: ['Add Questions to VZ Forms', 'Convert numbered items into form questions'],
    },
    diary: {
      id: ['Simpan Entri ke VZ Diary', 'Tambahkan sebagai entri jurnal baru hari ini'],
      en: ['Add Entry to VZ Diary', 'Save as a new journal entry for today'],
    },
    press: {
      id: ['Tambah Bagian ke VZ Press', 'Sisipkan sebagai blok/kolom artikel tata letak'],
      en: ['Add Section to VZ Press', 'Insert as a new editorial layout section'],
    },
    flowcharts: {
      id: ['Tambah Simpul ke VZ Flowcharts', 'Bangun simpul & panah alur kerja otomatis'],
      en: ['Add Nodes to Flowcharts', 'Generate connected flowchart nodes automatically'],
    },
    draw: {
      id: ['Sisipkan Catatan ke VZ Draw', 'Tambahkan kotak anotasi teks ke kanvas gambar'],
      en: ['Insert Callout in VZ Draw', 'Place an annotation box onto the canvas'],
    },
    craft: {
      id: ['Simpan Spesifikasi ke VZ Craft 3D', 'Tambahkan catatan desain 3D ke adegan'],
      en: ['Save Spec to VZ Craft 3D', 'Append 3D scene specification notes'],
    },
    design: {
      id: ['Tambah Lapisan Teks ke VZ Design', 'Buat layer teks baru di kanvas grafis'],
      en: ['Add Text Layer to VZ Design', 'Create a new text layer on the canvas'],
    },
    motion: {
      id: ['Tambah Trek Teks ke VZ Motion', 'Buat trek animasi keyframe baru di lini masa'],
      en: ['Add Text Track to VZ Motion', 'Create a new keyframed text track'],
    },
    math: {
      id: ['Sisipkan Rumus ke VZ Math', 'Tambahkan blok ekspresi / LaTeX ke lembar hitung'],
      en: ['Insert Formula to VZ Math', 'Append expression / LaTeX blocks'],
    },
    ekonometrics: {
      id: ['Simpan Analisis ke VZ Ekonometrics', 'Tambahkan interpretasi statistik & model'],
      en: ['Add Analysis to Ekonometrics', 'Append econometric interpretation notes'],
    },
    metrics: {
      id: ['Simpan Insight ke VZ Metrics', 'Tambahkan catatan kueri & analitik dasbor'],
      en: ['Save Insight to VZ Metrics', 'Append dashboard query & metric notes'],
    },
    chat: {
      id: ['Kirim Ringkasan ke VZ Chat', 'Bagikan hasil penalaran ke kanal aktif'],
      en: ['Post Summary to VZ Chat', 'Share reasoning summary to active channel'],
    },
    groups: {
      id: ['Tambahkan ke Kebijakan VZ Groups', 'Simpan ringkasan ke aturan grup tim'],
      en: ['Add to VZ Groups Policy', 'Append summary to team group rules'],
    },
    contacts: {
      id: ['Simpan Catatan ke VZ Contacts', 'Tambahkan catatan ringkasan ke buku kontak'],
      en: ['Save Notes to VZ Contacts', 'Append summary note to contact directory'],
    },
  };

  const entry = map[docType][lang];
  return { label: entry[0], description: entry[1] };
}

function colIndexToSheetLetter(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function parseTabularRowsFromAiText(aiText: string): string[][] {
  const lines = aiText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // 1. Prefer Markdown pipe tables
  const pipeLines = lines.filter((l) => l.includes('|') && !/^\|?[\s:-]+\|[\s|:-]*$/.test(l));
  if (pipeLines.length >= 2) {
    return pipeLines
      .map((line) =>
        line
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((cell) => cell.trim())
      )
      .filter((row) => row.some((c) => c.length > 0));
  }

  // 2. Fallback: CSV / semicolon / tab separated lines
  const csvLines = lines.filter((l) => !l.startsWith('```') && (l.includes(',') || l.includes('\t')));
  if (csvLines.length >= 2) {
    return csvLines
      .slice(0, 25)
      .map((line) => line.split(line.includes('\t') ? '\t' : ',').map((c) => c.trim().replace(/^"|"$/g, '')));
  }

  // 3. Fallback: bullet or numbered items as 2-column rows (Item | Detail) or 1-column rows
  const itemLines = lines
    .filter((l) => /^(\d+[.)]|[-*•])\s+/.test(l))
    .map((l) => l.replace(/^(\d+[.)]|[-*•])\s+/, '').trim())
    .slice(0, 20);
  if (itemLines.length > 0) {
    return itemLines.map((item) => {
      const colonIdx = item.indexOf(':');
      if (colonIdx > 1 && colonIdx < 48) {
        return [item.slice(0, colonIdx).replace(/\*\*/g, '').trim(), item.slice(colonIdx + 1).trim()];
      }
      return [item.replace(/\*\*/g, '').trim()];
    });
  }

  return [[aiText.slice(0, 320).replace(/\s+/g, ' ').trim()]];
}

function extractListItemsFromAiText(aiText: string, maxItems = 8): string[] {
  const lines = aiText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const numberedOrBulleted = lines
    .filter((l) => /^(\d+[.)]|[-*•])\s+/.test(l))
    .map((l) => l.replace(/^(\d+[.)]|[-*•])\s+/, '').replace(/\*\*/g, '').trim())
    .filter((l) => l.length >= 3);

  if (numberedOrBulleted.length > 0) {
    return numberedOrBulleted.slice(0, maxItems);
  }

  return lines
    .filter((l) => !l.startsWith('#') && l.length >= 5)
    .map((l) => l.replace(/\*\*/g, '').trim())
    .slice(0, Math.min(4, maxItems));
}

/**
 * Smart Apply transformer covering ALL 17 VZ Desk hybrid applications.
 * Pure function returning a partial DeskDocument patch ready for `patchActiveDocument`.
 */
export function applyAiOutputToDocument(
  doc: DeskDocument,
  aiText: string,
  options?: { actorName?: string; actorEmail?: string; nowIso?: string }
): { patch: Partial<DeskDocument>; summaryId: string; summaryEn: string } | null {
  const clean = (aiText || '').trim();
  if (!clean) return null;

  const nowIso = options?.nowIso || new Date().toISOString();
  const datePart = nowIso.slice(0, 10);
  const uid = computeDeterministicHashHex(`${doc.id}:${nowIso}:${clean.slice(0, 64)}`).slice(0, 8);

  switch (doc.type) {
    case 'docs': {
      const next = `${(doc.docContent ?? '').trim()}\n\n${clean}\n`;
      return {
        patch: { docContent: next },
        summaryId: 'Hasil penalaran AI disisipkan ke dokumen VZ Docs.',
        summaryEn: 'AI reasoning output inserted into VZ Docs.',
      };
    }

    case 'sheets': {
      const base = doc.sheetData ?? { columns: 6, rows: 12, cells: {} };
      const parsedRows = parseTabularRowsFromAiText(clean);
      let maxUsedRow = 0;
      for (const key of Object.keys(base.cells)) {
        const match = /^[A-Z]+(\d+)$/.exec(key);
        if (match && (base.cells[key] || '').trim() !== '') {
          maxUsedRow = Math.max(maxUsedRow, Number(match[1]));
        }
      }
      const startRow = maxUsedRow + 1;
      const nextCells: Record<string, string> = { ...base.cells };
      let maxCols = base.columns;

      parsedRows.forEach((rowVals, rOffset) => {
        maxCols = Math.max(maxCols, rowVals.length);
        rowVals.forEach((val, cOffset) => {
          const ref = `${colIndexToSheetLetter(cOffset)}${startRow + rOffset}`;
          nextCells[ref] = val;
        });
      });

      return {
        patch: {
          sheetData: {
            ...base,
            columns: Math.max(base.columns, maxCols),
            rows: Math.max(base.rows, startRow + parsedRows.length + 2),
            cells: nextCells,
          },
        },
        summaryId: `${parsedRows.length} baris diterapkan ke sel VZ Sheets mulai baris ${startRow}.`,
        summaryEn: `Applied ${parsedRows.length} rows into VZ Sheets starting at row ${startRow}.`,
      };
    }

    case 'presentations': {
      const base = doc.presentationData ?? { markdown: '', theme: 'editorial' as const };
      const nextMarkdown = base.markdown.trim()
        ? `${base.markdown.trim()}\n\n---\n\n${clean}`
        : clean;
      return {
        patch: {
          presentationData: { ...base, markdown: nextMarkdown },
        },
        summaryId: 'Slide baru ditambahkan ke dek VZ Presentations.',
        summaryEn: 'New slide appended to VZ Presentations.',
      };
    }

    case 'forms': {
      const base = doc.formData ?? {
        description: '',
        submitLabel: 'Kirim',
        fields: [],
        responses: [],
      };
      const items = extractListItemsFromAiText(clean, 8);
      const newFields: FormField[] = items.map((raw, idx) => {
        const optMatch = /\((?:pilihan|options?|opsi)\s*:\s*([^)]+)\)/i.exec(raw);
        const label = raw.replace(/\((?:pilihan|options?|opsi)\s*:\s*[^)]+\)/i, '').trim();
        const optionsList = optMatch
          ? optMatch[1]
              .split(/[,;/]/)
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined;
        return {
          id: `fld_ai_${uid}_${idx + 1}`,
          label: label.slice(0, 180),
          type: optionsList && optionsList.length >= 2 ? 'radio' : label.length > 70 ? 'textarea' : 'text',
          required: false,
          ...(optionsList && optionsList.length >= 2 ? { options: optionsList } : {}),
        };
      });
      return {
        patch: {
          formData: {
            ...base,
            fields: [...base.fields, ...newFields],
          },
        },
        summaryId: `${newFields.length} pertanyaan baru ditambahkan ke VZ Forms.`,
        summaryEn: `Added ${newFields.length} new questions to VZ Forms.`,
      };
    }

    case 'diary': {
      const base = doc.diaryData ?? { notebookName: doc.title, entries: [] };
      const firstLine = clean.split(/\r?\n/)[0].replace(/^#+\s*/, '').replace(/\*\*/g, '').trim();
      const newEntry: DiaryEntry = {
        id: `diary_ai_${uid}`,
        date: datePart,
        title: firstLine.slice(0, 72) || 'Catatan Penalaran AI',
        mood: 'reflective',
        tags: ['penalaran-ai'],
        body: clean,
      };
      return {
        patch: {
          diaryData: {
            ...base,
            entries: [newEntry, ...base.entries],
          },
        },
        summaryId: 'Entri baru dari Penalaran AI ditambahkan ke VZ Diary.',
        summaryEn: 'New AI reasoning entry added to VZ Diary.',
      };
    }

    case 'press': {
      const base = doc.pressData ?? {
        format: 'a4' as const,
        columns: 2 as const,
        masthead: doc.title,
        issueLabel: datePart,
        leadTitle: doc.title,
        leadSummary: '',
        sections: [],
      };
      const lines = clean.split(/\r?\n/).filter(Boolean);
      const heading = (lines[0] || 'Bagian Editorial AI').replace(/^#+\s*/, '').replace(/\*\*/g, '').slice(0, 84);
      const body = lines.length > 1 ? lines.slice(1).join('\n').trim() : clean;
      const newSection: PressSection = {
        id: `press_ai_${uid}`,
        kicker: 'Sintesis Penalaran AI',
        heading,
        body,
      };
      return {
        patch: {
          pressData: {
            ...base,
            sections: [...base.sections, newSection],
          },
        },
        summaryId: 'Bagian artikel baru disisipkan ke tata letak VZ Press.',
        summaryEn: 'New editorial section inserted into VZ Press.',
      };
    }

    case 'flowcharts': {
      const base = doc.flowchartData ?? { nodes: [], edges: [] };
      const steps = extractListItemsFromAiText(clean, 6);
      const maxY = base.nodes.reduce((acc, n) => Math.max(acc, n.y), 40);
      const startY = base.nodes.length > 0 ? maxY + 120 : 80;
      const newNodes: FlowNode[] = steps.map((step, idx) => ({
        id: `node_ai_${uid}_${idx + 1}`,
        label: step.slice(0, 56),
        kind: idx === 0 && base.nodes.length === 0 ? 'start' : step.includes('?') ? 'decision' : 'process',
        x: 180 + (idx % 3) * 230,
        y: startY + Math.floor(idx / 3) * 120,
      }));
      const newEdges: FlowEdge[] = [];
      if (base.nodes.length > 0 && newNodes.length > 0) {
        newEdges.push({
          id: `edge_ai_${uid}_0`,
          from: base.nodes[base.nodes.length - 1].id,
          to: newNodes[0].id,
        });
      }
      for (let i = 0; i < newNodes.length - 1; i++) {
        newEdges.push({
          id: `edge_ai_${uid}_${i + 1}`,
          from: newNodes[i].id,
          to: newNodes[i + 1].id,
        });
      }
      return {
        patch: {
          flowchartData: {
            ...base,
            nodes: [...base.nodes, ...newNodes],
            edges: [...base.edges, ...newEdges],
          },
        },
        summaryId: `${newNodes.length} simpul diagram ditambahkan ke VZ Flowcharts.`,
        summaryEn: `Added ${newNodes.length} nodes to VZ Flowcharts.`,
      };
    }

    case 'draw': {
      const base = doc.drawData ?? { width: 960, height: 600, background: '#ffffff', shapes: [] };
      const offset = (base.shapes.length % 5) * 24;
      const newShape: DrawShape = {
        id: `draw_ai_${uid}`,
        kind: 'callout',
        x: 64 + offset,
        y: 64 + offset,
        w: 320,
        h: 120,
        stroke: '#2563eb',
        fill: '#eff6ff',
        strokeWidth: 2,
        text: clean.slice(0, 220),
        fontSize: 13,
        textColor: '#0f172a',
      };
      return {
        patch: {
          drawData: {
            ...base,
            shapes: [...base.shapes, newShape],
          },
        },
        summaryId: 'Kotak anotasi AI ditambahkan ke kanvas VZ Draw.',
        summaryEn: 'AI callout annotation added to VZ Draw canvas.',
      };
    }

    case 'craft': {
      const base = doc.craftData ?? {
        yaw: 35,
        pitch: 24,
        wireframe: false,
        primitives: [],
      };
      const nextNotes = base.notes?.trim()
        ? `${base.notes.trim()}\n\n[Penalaran AI · ${datePart}]\n${clean}`
        : `[Penalaran AI · ${datePart}]\n${clean}`;
      return {
        patch: {
          craftData: { ...base, notes: nextNotes },
        },
        summaryId: 'Catatan & spesifikasi AI disimpan ke proyek VZ Craft 3D.',
        summaryEn: 'AI 3D design notes saved to VZ Craft.',
      };
    }

    case 'design': {
      const base = doc.designData ?? {
        preset: '16:9' as const,
        width: 1280,
        height: 720,
        background: '#0f172a',
        layers: [],
      };
      const firstLine = clean.split(/\r?\n/)[0].replace(/^#+\s*/, '').replace(/\*\*/g, '').trim();
      const newLayer: DesignLayer = {
        id: `layer_ai_${uid}`,
        name: `Teks AI: ${firstLine.slice(0, 28)}`,
        kind: 'text',
        x: 72,
        y: 80 + (base.layers.length % 5) * 36,
        w: Math.min(540, Math.max(260, base.width - 144)),
        h: 96,
        fill: 'transparent',
        textColor: '#f8fafc',
        text: clean.slice(0, 240),
        fontSize: 20,
        fontWeight: 'semibold',
        opacity: 1,
      };
      return {
        patch: {
          designData: {
            ...base,
            layers: [...base.layers, newLayer],
          },
        },
        summaryId: 'Lapisan teks baru ditambahkan ke kanvas VZ Design.',
        summaryEn: 'New text layer added to VZ Design canvas.',
      };
    }

    case 'motion': {
      const base = doc.motionData ?? {
        durationSec: 5,
        fps: 30,
        background: '#090b10',
        tracks: [],
      };
      const headline = clean.split(/\r?\n/)[0].replace(/^#+\s*/, '').replace(/\*\*/g, '').trim().slice(0, 64);
      const newTrack: MotionTrack = {
        id: `track_ai_${uid}`,
        name: `Teks AI (${headline.slice(0, 22)})`,
        shape: 'text',
        text: headline || 'Penalaran AI',
        color: '#38bdf8',
        size: 28,
        easing: 'easeOut',
        startX: 120,
        startY: 160 + (base.tracks.length % 4) * 56,
        endX: 460,
        endY: 160 + (base.tracks.length % 4) * 56,
        startScale: 0.9,
        endScale: 1,
        startRotate: 0,
        endRotate: 0,
        startOpacity: 0,
        endOpacity: 1,
        textColor: '#ffffff',
        fontSize: 24,
        bold: true,
      };
      return {
        patch: {
          motionData: {
            ...base,
            tracks: [...base.tracks, newTrack],
          },
        },
        summaryId: 'Trek animasi teks baru ditambahkan ke VZ Motion.',
        summaryEn: 'New keyframed text track added to VZ Motion.',
      };
    }

    case 'math': {
      const base = doc.mathData ?? {
        blocks: [],
        plotExpression: 'sin(x)',
        xMin: -10,
        xMax: 10,
      };
      const latexMatches = Array.from(clean.matchAll(/\$\$([\s\S]+?)\$\$|\$([^$\n]+)\$/g))
        .map((m) => (m[1] || m[2] || '').trim())
        .filter(Boolean)
        .slice(0, 5);

      const newBlocks: MathBlock[] =
        latexMatches.length > 0
          ? latexMatches.map((expr, idx) => ({
              id: `math_ai_${uid}_${idx + 1}`,
              label: `Rumus AI #${idx + 1}`,
              expression: expr,
              latex: expr,
              domain: 'math' as const,
            }))
          : [
              {
                id: `math_ai_${uid}_1`,
                label: 'Ringkasan Penalaran AI',
                expression: clean.split(/\r?\n/)[0].slice(0, 96),
                note: clean.slice(0, 400),
                domain: 'math' as const,
              },
            ];

      const nextNotes = base.notes?.trim()
        ? `${base.notes.trim()}\n\n[Penalaran AI]\n${clean}`
        : `[Penalaran AI]\n${clean}`;

      return {
        patch: {
          mathData: {
            ...base,
            blocks: [...base.blocks, ...newBlocks],
            notes: nextNotes,
          },
        },
        summaryId: `${newBlocks.length} blok rumus & catatan ditambahkan ke VZ Math.`,
        summaryEn: `Inserted ${newBlocks.length} formula block(s) and notes into VZ Math.`,
      };
    }

    case 'ekonometrics': {
      const base = doc.ekonometricsData ?? {
        xLabel: 'X',
        yLabel: 'Y',
        notes: '',
        rows: [],
      };
      const nextNotes = base.notes?.trim()
        ? `${base.notes.trim()}\n\n[Interpretasi Penalaran AI · ${datePart}]\n${clean}`
        : `[Interpretasi Penalaran AI · ${datePart}]\n${clean}`;
      return {
        patch: {
          ekonometricsData: {
            ...base,
            notes: nextNotes,
          },
        },
        summaryId: 'Interpretasi ekonometrika disimpan ke catatan VZ Ekonometrics.',
        summaryEn: 'Econometric interpretation saved to VZ Ekonometrics notes.',
      };
    }

    case 'metrics': {
      const base = doc.metricsData ?? {
        siteDomain: 'desk.vz.gay',
        period: '30d' as const,
        series: [],
        topPages: [],
        referrers: [],
      };
      const nextNotes = base.notes?.trim()
        ? `${base.notes.trim()}\n\n[Insight Penalaran AI · ${datePart}]\n${clean}`
        : `[Insight Penalaran AI · ${datePart}]\n${clean}`;
      return {
        patch: {
          metricsData: {
            ...base,
            notes: nextNotes,
          },
        },
        summaryId: 'Insight & kueri analitik disimpan ke catatan VZ Metrics.',
        summaryEn: 'Analytical insight saved to VZ Metrics notes.',
      };
    }

    case 'chat': {
      const base = doc.chatData ?? { channels: [] };
      const channels = base.channels.length
        ? base.channels.map((c) => ({ ...c, messages: [...c.messages] }))
        : [{ id: 'general', name: 'umum', topic: 'Diskusi Ruang', messages: [] }];
      channels[0].messages.push({
        id: `msg_ai_${uid}`,
        senderName: options?.actorName ? `${options.actorName} · Penalaran AI` : 'Penalaran AI',
        senderEmail: options?.actorEmail || doc.ownerEmail || 'ai@desk.vz.gay',
        text: clean,
        sentAt: nowIso,
      });
      return {
        patch: {
          chatData: {
            ...base,
            channels,
          },
        },
        summaryId: `Ringkasan Penalaran AI dikirim ke kanal #${channels[0].name} di VZ Chat.`,
        summaryEn: `AI reasoning summary posted to #${channels[0].name} in VZ Chat.`,
      };
    }

    case 'groups': {
      const base = doc.groupsData ?? { groups: [] };
      const groups = base.groups.map((g) => ({ ...g }));
      if (groups.length > 0) {
        groups[0].rules = groups[0].rules?.trim()
          ? `${groups[0].rules.trim()}\n\n[Ringkasan AI · ${datePart}]\n${clean}`
          : `[Ringkasan AI · ${datePart}]\n${clean}`;
      } else {
        groups.push({
          id: `grp_ai_${uid}`,
          name: 'Grup Inti',
          handle: 'inti',
          description: 'Direktori grup tim',
          defaultRole: 'viewer',
          rules: clean,
          members: [],
        });
      }
      return {
        patch: {
          groupsData: {
            ...base,
            groups,
          },
        },
        summaryId: `Ringkasan AI ditambahkan ke aturan grup ${groups[0].name} di VZ Groups.`,
        summaryEn: `AI summary appended to ${groups[0].name} rules in VZ Groups.`,
      };
    }

    case 'contacts': {
      const base = doc.contactsData ?? { contacts: [] };
      const contacts = base.contacts.map((c) => ({ ...c }));
      if (contacts.length > 0) {
        contacts[0].notes = contacts[0].notes?.trim()
          ? `${contacts[0].notes.trim()}\n\n[Catatan AI · ${datePart}]\n${clean}`
          : `[Catatan AI · ${datePart}]\n${clean}`;
      } else {
        contacts.push({
          id: `ct_ai_${uid}`,
          name: 'Catatan Direktori AI',
          ssoEmail: doc.ownerEmail || 'owner@vz.gay',
          org: 'VZ Desk',
          role: 'Catatan',
          groupTag: 'AI',
          notes: clean,
        });
      }
      return {
        patch: {
          contactsData: {
            ...base,
            contacts,
          },
        },
        summaryId: `Catatan AI disimpan pada kontak ${contacts[0].name} di VZ Contacts.`,
        summaryEn: `AI note saved to contact ${contacts[0].name} in VZ Contacts.`,
      };
    }
  }
}
