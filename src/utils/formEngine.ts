import type { CSSProperties } from 'react';
import type {
  FormAttachedFilePayload,
  FormChatTypingDelayMode,
  FormDataModel,
  FormField,
  FormFieldType,
  FormPersonalKey,
  FormPreferencesConfig,
  FormQuizSegment,
  FormResponseRecord,
  FormSettingsConfig,
  FormSurfaceMode,
  FormThemeConfig,
  FormVisualizationMode,
} from '../types/desk';
import { resolveFormFieldRegex, validateFormFileUpload } from './securityPolicy';

// ============================================================================
// Defaults & Normalization
// ============================================================================

export const DEFAULT_FORM_PREFERENCES: FormPreferencesConfig = {
  defaultCollectEmail: false,
  defaultQuestionRequired: true,
  defaultQuizPoints: 10,
  defaultShowQuestionDescription: false,
  defaultVisualizationMode: 'single_page',
  defaultChatTypingDelayMode: 'auto',
  defaultChatTypingDelayMs: 1200,
  defaultAllowSaveDraft: true,
};

export const DEFAULT_FORM_SETTINGS: FormSettingsConfig = {
  visualizationMode: 'single_page',
  chatTypingDelayMode: 'auto',
  chatTypingDelayMs: 1200,
  collectEmail: false,
  requireLogin: false,
  limitOneResponse: false,
  acceptResponses: true,
  maxTotalResponses: undefined,
  startDate: undefined,
  endDate: undefined,
  timeDurationMinutes: undefined,
  shuffleQuestions: false,
  hideQuestionNumbers: false,
  showProgressBar: true,
  quizMode: false,
  showQuizScoreImmediately: true,
  quizResultFormat: 'points_out_of_max',
  quizSegments: [
    {
      id: 'seg_low',
      minPoints: 0,
      maxPoints: 50,
      name: 'Perlu Pendalaman',
      description: 'Terima kasih telah mengerjakan kuis. Pelajari kembali materi utama untuk meningkatkan skor.',
    },
    {
      id: 'seg_high',
      minPoints: 51,
      maxPoints: 100,
      name: 'Sangat Baik',
      description: 'Luar biasa! Pemahaman Anda terhadap materi sudah sangat kuat.',
    },
  ],
  submitButtonLabel: '',
  forwardButtonLabel: '',
  backButtonLabel: '',
  thankYouTitle: '',
  thankYouMessage: '',
  redirectUrl: '',
  redirectButtonLabel: '',
  hideSubmitAnother: false,
  allowEditAfterSubmit: false,
  allowSaveDraft: true,
  showResultSummaryToRespondents: false,
  showShareSectionAfterSubmit: true,
  emailNotifyOnResponse: false,
  sendCopyToRespondent: false,
  personalKeysEnabled: false,
  personalKeys: [],
};

export const DEFAULT_FORM_THEME: FormThemeConfig = {
  accentColor: '#2563eb',
  bgColor: '#f8fafc',
  backgroundColor: '#f8fafc',
  cardColor: '#ffffff',
  textColor: '#0f172a',
  fontFamily: 'Inter, system-ui, sans-serif',
  cardLayout: 'classic',
  headerMode: 'color',
  headerColor: '#2563eb',
  headerArtId: 'art_ocean',
  headerTextureId: 'tex_dots',
  headerTitleAlign: 'left',
  footerMode: 'none',
  footerText: '',
  footerColor: '#f1f5f9',
  footerArtId: 'art_slate',
  footerTextureId: 'tex_grid',
  bgMode: 'color',
  bgArtId: 'art_mist',
  bgTextureId: 'tex_grid',
};

function normalizeVisualizationMode(raw: unknown, fallback: FormVisualizationMode): FormVisualizationMode {
  if (
    raw === 'single_page' ||
    raw === 'paged' ||
    raw === 'one_by_one' ||
    raw === 'chat_bubble'
  ) {
    return raw;
  }
  return fallback;
}

function normalizeChatTypingDelayMode(
  raw: unknown,
  fallback: FormChatTypingDelayMode
): FormChatTypingDelayMode {
  if (raw === 'auto' || raw === 'short' || raw === 'normal' || raw === 'custom') {
    return raw;
  }
  return fallback;
}

function normalizeChatTypingDelayMs(raw: unknown, fallback: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(300, Math.min(5000, Math.round(raw)));
  }
  return fallback;
}

export function normalizeFormPreferences(
  formOrPrefs?: Partial<FormDataModel> | Partial<FormPreferencesConfig> | null
): FormPreferencesConfig {
  const maybeModel = formOrPrefs as Partial<FormDataModel> | null | undefined;
  const raw: Partial<FormPreferencesConfig> =
    maybeModel && typeof maybeModel === 'object' && 'preferences' in maybeModel
      ? maybeModel.preferences || {}
      : ((formOrPrefs as Partial<FormPreferencesConfig>) || {});
  return {
    defaultCollectEmail: Boolean(raw.defaultCollectEmail ?? DEFAULT_FORM_PREFERENCES.defaultCollectEmail),
    defaultQuestionRequired:
      typeof raw.defaultQuestionRequired === 'boolean'
        ? raw.defaultQuestionRequired
        : DEFAULT_FORM_PREFERENCES.defaultQuestionRequired,
    defaultQuizPoints:
      typeof raw.defaultQuizPoints === 'number' && Number.isFinite(raw.defaultQuizPoints)
        ? Math.max(0, Math.min(1000, Math.round(raw.defaultQuizPoints)))
        : DEFAULT_FORM_PREFERENCES.defaultQuizPoints,
    defaultShowQuestionDescription: Boolean(
      raw.defaultShowQuestionDescription ?? DEFAULT_FORM_PREFERENCES.defaultShowQuestionDescription
    ),
    defaultVisualizationMode: normalizeVisualizationMode(
      raw.defaultVisualizationMode,
      DEFAULT_FORM_PREFERENCES.defaultVisualizationMode
    ),
    defaultChatTypingDelayMode: normalizeChatTypingDelayMode(
      raw.defaultChatTypingDelayMode,
      DEFAULT_FORM_PREFERENCES.defaultChatTypingDelayMode
    ),
    defaultChatTypingDelayMs: normalizeChatTypingDelayMs(
      raw.defaultChatTypingDelayMs,
      DEFAULT_FORM_PREFERENCES.defaultChatTypingDelayMs
    ),
    defaultAllowSaveDraft:
      typeof raw.defaultAllowSaveDraft === 'boolean'
        ? raw.defaultAllowSaveDraft
        : DEFAULT_FORM_PREFERENCES.defaultAllowSaveDraft,
  };
}

export function applyUserFormPreferencesToNewForm(
  baseForm: FormDataModel,
  userPrefs?: Partial<FormPreferencesConfig> | null
): FormDataModel {
  const prefs = normalizeFormPreferences(userPrefs);
  return {
    ...baseForm,
    preferences: { ...prefs },
    settings: {
      ...(baseForm.settings || {}),
      collectEmail: prefs.defaultCollectEmail,
      visualizationMode: prefs.defaultVisualizationMode,
      chatTypingDelayMode: prefs.defaultChatTypingDelayMode,
      chatTypingDelayMs: prefs.defaultChatTypingDelayMs,
      allowSaveDraft: prefs.defaultAllowSaveDraft,
    },
  };
}

export function normalizeFormSettings(form?: Partial<FormDataModel> | null): FormSettingsConfig {
  const prefs = normalizeFormPreferences(form);
  const raw = form?.settings || {};
  const mode = normalizeVisualizationMode(raw.visualizationMode, prefs.defaultVisualizationMode);

  return {
    ...DEFAULT_FORM_SETTINGS,
    ...raw,
    visualizationMode: mode,
    chatTypingDelayMode: normalizeChatTypingDelayMode(
      raw.chatTypingDelayMode,
      prefs.defaultChatTypingDelayMode
    ),
    chatTypingDelayMs: normalizeChatTypingDelayMs(
      raw.chatTypingDelayMs,
      prefs.defaultChatTypingDelayMs
    ),
    collectEmail:
      typeof raw.collectEmail === 'boolean' ? raw.collectEmail : prefs.defaultCollectEmail,
    acceptResponses:
      typeof raw.acceptResponses === 'boolean' ? raw.acceptResponses : true,
    showProgressBar:
      typeof raw.showProgressBar === 'boolean' ? raw.showProgressBar : true,
    showQuizScoreImmediately:
      typeof raw.showQuizScoreImmediately === 'boolean' ? raw.showQuizScoreImmediately : true,
    allowSaveDraft:
      typeof raw.allowSaveDraft === 'boolean' ? raw.allowSaveDraft : prefs.defaultAllowSaveDraft,
    showShareSectionAfterSubmit:
      typeof raw.showShareSectionAfterSubmit === 'boolean'
        ? raw.showShareSectionAfterSubmit
        : true,
    quizSegments: Array.isArray(raw.quizSegments)
      ? raw.quizSegments
      : DEFAULT_FORM_SETTINGS.quizSegments,
    personalKeys: Array.isArray(raw.personalKeys) ? raw.personalKeys : [],
  };
}

export function normalizeFormTheme(form?: Partial<FormDataModel> | null): FormThemeConfig {
  const raw = form?.theme || ({} as Partial<FormThemeConfig>);
  const accent = raw.accentColor || DEFAULT_FORM_THEME.accentColor;
  const bgColor = raw.bgColor || raw.backgroundColor || DEFAULT_FORM_THEME.bgColor;
  return {
    ...DEFAULT_FORM_THEME,
    ...raw,
    accentColor: accent,
    bgColor,
    backgroundColor: bgColor,
    headerMode: raw.bannerImageUrl && !raw.headerMode ? 'image' : raw.headerMode || 'color',
    headerColor: raw.headerColor || accent,
    headerTitleAlign:
      raw.headerTitleAlign === 'center' || raw.headerTitleAlign === 'right'
        ? raw.headerTitleAlign
        : 'left',
    bgMode: raw.bgImageUrl && !raw.bgMode ? 'image' : raw.bgMode || 'color',
    footerMode: raw.footerMode || 'none',
  };
}

// ============================================================================
// Rich-Text Sanitization (Fixes Raw HTML Leak in Form & Question Descriptions)
// ============================================================================

/**
 * Normalizes rich-text/HTML fragments stored inside VZ Forms descriptions or
 * question subtitles so `MarkdownRenderer` renders styled typography cleanly
 * and NEVER leaks raw `<span ...>`, `<p>`, `<div>`, or `<br>` tags to respondents.
 */
export function normalizeFormRichText(raw: string | undefined | null): string {
  if (!raw) return '';
  let text = String(raw).replace(/\r\n/g, '\n');

  // Decode double-escaped entity spans if any legacy payload encoded them
  text = text
    .replace(/&lt;(\/?(?:span|mark|u|sup|sub|b|strong|i|em|br|p|div)\b[^&]*?)&gt;/gi, '<$1>');

  // Convert common pasted HTML tags to clean Markdown equivalents
  text = text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
    .replace(/<\/div>\s*<div[^>]*>/gi, '\n')
    .replace(/<\/?(?:p|div)[^>]*>/gi, '')
    .replace(/<(?:strong|b)(?:\s[^>]*)?>([\s\S]*?)<\/(?:strong|b)>/gi, '**$1**')
    .replace(/<(?:em|i)(?:\s[^>]*)?>([\s\S]*?)<\/(?:em|i)>/gi, '*$1*')
    .replace(/<(?:del|s|strike)(?:\s[^>]*)?>([\s\S]*?)<\/(?:del|strike|s)>/gi, '~~$1~~');

  // Strip dangerous or unknown raw HTML tags while preserving MarkdownRenderer's
  // supported inline tags (<span>, <mark>, <u>, <sup>, <sub>)
  text = text.replace(/<\/?(?!(?:span|mark|u|sup|sub)\b)[a-z][a-z0-9-]*(?:\s[^>]*)?>/gi, '');

  // Clean up any malformed unclosed angle-bracket attribute leftovers
  return text.trim();
}

/**
 * Strips all HTML tags & markdown syntax for plain-text excerpts (e.g. CSV headers or meta descriptions).
 */
export function stripFormRichTextToPlain(raw: string | undefined | null): string {
  return normalizeFormRichText(raw)
    .replace(/<\/?(?:span|mark|u|sup|sub)(?:\s[^>]*)?>/gi, '')
    .replace(/(\*\*|~~|~~~|\*|`)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ============================================================================
// Question Type Catalog & Layout Helpers
// ============================================================================

export interface FormFieldCatalogItem {
  type: FormFieldType;
  category: 'choice' | 'text' | 'scale' | 'grid' | 'datetime' | 'media' | 'layout';
  labelId: string;
  labelEn: string;
  defaultLabelId: string;
  defaultLabelEn: string;
}

export const FORM_FIELD_CATALOG: FormFieldCatalogItem[] = [
  // Pilihan & Keputusan
  { type: 'radio', category: 'choice', labelId: 'Pilihan Ganda (1 Jawaban)', labelEn: 'Multiple Choice', defaultLabelId: 'Pertanyaan pilihan ganda', defaultLabelEn: 'Multiple choice question' },
  { type: 'checkbox', category: 'choice', labelId: 'Kotak Centang (Banyak Jawaban)', labelEn: 'Checkboxes', defaultLabelId: 'Pilih semua yang sesuai', defaultLabelEn: 'Select all that apply' },
  { type: 'select', category: 'choice', labelId: 'Dropdown (Daftar Tarik-Turun)', labelEn: 'Dropdown', defaultLabelId: 'Pilih salah satu opsi', defaultLabelEn: 'Choose an option' },
  { type: 'yesno', category: 'choice', labelId: 'Ya / Tidak', labelEn: 'Yes / No', defaultLabelId: 'Apakah Anda setuju?', defaultLabelEn: 'Do you agree?' },
  // Teks & Identitas
  { type: 'text', category: 'text', labelId: 'Jawaban Singkat', labelEn: 'Short Answer', defaultLabelId: 'Jawaban singkat', defaultLabelEn: 'Short answer' },
  { type: 'textarea', category: 'text', labelId: 'Paragraf / Teks Panjang', labelEn: 'Paragraph', defaultLabelId: 'Jelaskan pendapat Anda', defaultLabelEn: 'Long answer' },
  { type: 'email', category: 'text', labelId: 'Alamat Email', labelEn: 'Email Address', defaultLabelId: 'Alamat Email', defaultLabelEn: 'Email Address' },
  { type: 'phone', category: 'text', labelId: 'Nomor Telepon', labelEn: 'Phone Number', defaultLabelId: 'Nomor Telepon / WhatsApp', defaultLabelEn: 'Phone Number' },
  { type: 'url', category: 'text', labelId: 'Tautan / Website', labelEn: 'Website / URL', defaultLabelId: 'Tautan Website / Portofolio', defaultLabelEn: 'Website URL' },
  { type: 'number', category: 'text', labelId: 'Angka (Desimal)', labelEn: 'Number', defaultLabelId: 'Masukkan angka', defaultLabelEn: 'Enter a number' },
  { type: 'integer', category: 'text', labelId: 'Bilangan Bulat (Integer)', labelEn: 'Integer', defaultLabelId: 'Masukkan bilangan bulat', defaultLabelEn: 'Enter an integer' },
  // Skala & Peringkat
  { type: 'linear_scale', category: 'scale', labelId: 'Skala Linier (1–5 / 1–10)', labelEn: 'Linear Scale', defaultLabelId: 'Seberapa puas Anda?', defaultLabelEn: 'How satisfied are you?' },
  { type: 'rating', category: 'scale', labelId: 'Rating Bintang (1–5)', labelEn: 'Star Rating', defaultLabelId: 'Berikan penilaian bintang', defaultLabelEn: 'Rate your experience' },
  { type: 'nps', category: 'scale', labelId: 'Net Promoter Score (0–10)', labelEn: 'Net Promoter Score (0–10)', defaultLabelId: 'Seberapa besar kemungkinan Anda merekomendasikan kami?', defaultLabelEn: 'How likely are you to recommend us?' },
  // Kisi & Urutan
  { type: 'ranking', category: 'grid', labelId: 'Peringkat / Urutkan Opsi', labelEn: 'Ranking', defaultLabelId: 'Urutkan berdasarkan prioritas', defaultLabelEn: 'Rank in order of preference' },
  { type: 'mc_grid', category: 'grid', labelId: 'Kisi Pilihan Ganda / Likert', labelEn: 'Multiple Choice Grid / Likert', defaultLabelId: 'Nilai setiap pernyataan berikut', defaultLabelEn: 'Rate each statement below' },
  { type: 'checkbox_grid', category: 'grid', labelId: 'Kisi Kotak Centang', labelEn: 'Checkbox Grid', defaultLabelId: 'Centang semua kombinasi yang sesuai', defaultLabelEn: 'Check all matching combinations' },
  // Tanggal & Waktu
  { type: 'date', category: 'datetime', labelId: 'Tanggal', labelEn: 'Date', defaultLabelId: 'Pilih Tanggal', defaultLabelEn: 'Select Date' },
  { type: 'time', category: 'datetime', labelId: 'Waktu / Jam', labelEn: 'Time', defaultLabelId: 'Pilih Waktu', defaultLabelEn: 'Select Time' },
  { type: 'datetime', category: 'datetime', labelId: 'Tanggal & Waktu', labelEn: 'Date & Time', defaultLabelId: 'Tanggal dan Jam', defaultLabelEn: 'Date & Time' },
  // Media & Berkas
  { type: 'file', category: 'media', labelId: 'Upload File (Anonim)', labelEn: 'File Upload (Anonymous)', defaultLabelId: 'Unggah Berkas Pendukung', defaultLabelEn: 'Upload Supporting File' },
  { type: 'image', category: 'media', labelId: 'Blok Gambar / Ilustrasi', labelEn: 'Image Block', defaultLabelId: 'Gambar Pendukung', defaultLabelEn: 'Reference Image' },
  // Tata Letak & Halaman
  { type: 'section_text', category: 'layout', labelId: 'Judul & Teks Bagian', labelEn: 'Title & Description Block', defaultLabelId: 'Bagian Baru', defaultLabelEn: 'Section Header' },
  { type: 'page_break', category: 'layout', labelId: 'Pemisah Halaman (Break Page)', labelEn: 'Page Break', defaultLabelId: 'Halaman Berikutnya', defaultLabelEn: 'Next Page' },
];

export function isAnswerableFormField(field: Pick<FormField, 'type'>): boolean {
  return field.type !== 'image' && field.type !== 'section_text' && field.type !== 'page_break';
}

export function createDefaultFormField(
  type: FormFieldType,
  prefs: FormPreferencesConfig,
  lang: 'id' | 'en',
  quizMode: boolean
): FormField {
  const catalog = FORM_FIELD_CATALOG.find((c) => c.type === type);
  const id = `fld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const answerable = isAnswerableFormField({ type });
  const base: FormField = {
    id,
    label: lang === 'id' ? catalog?.defaultLabelId || 'Pertanyaan Baru' : catalog?.defaultLabelEn || 'New Question',
    type,
    required: answerable ? prefs.defaultQuestionRequired : false,
    description: '',
    showDescription: prefs.defaultShowQuestionDescription || type === 'section_text',
    points: quizMode && answerable ? prefs.defaultQuizPoints : undefined,
  };

  if (type === 'radio' || type === 'select' || type === 'checkbox' || type === 'ranking') {
    base.options = lang === 'id' ? ['Opsi 1', 'Opsi 2', 'Opsi 3'] : ['Option 1', 'Option 2', 'Option 3'];
  } else if (type === 'yesno') {
    base.options = lang === 'id' ? ['Ya', 'Tidak'] : ['Yes', 'No'];
  } else if (type === 'linear_scale') {
    base.scaleMin = 1;
    base.scaleMax = 5;
    base.scaleMinLabel = lang === 'id' ? 'Sangat Tidak Setuju' : 'Strongly Disagree';
    base.scaleMaxLabel = lang === 'id' ? 'Sangat Setuju' : 'Strongly Agree';
  } else if (type === 'rating') {
    base.scaleMin = 1;
    base.scaleMax = 5;
  } else if (type === 'nps') {
    base.scaleMin = 0;
    base.scaleMax = 10;
    base.scaleMinLabel = lang === 'id' ? 'Sangat Tidak Mungkin' : 'Not at all likely';
    base.scaleMaxLabel = lang === 'id' ? 'Sangat Mungkin' : 'Extremely likely';
  } else if (type === 'mc_grid' || type === 'checkbox_grid') {
    base.gridRows = lang === 'id' ? ['Pernyataan 1', 'Pernyataan 2'] : ['Statement 1', 'Statement 2'];
    base.gridCols = lang === 'id' ? ['Kurang', 'Cukup', 'Baik', 'Sangat Baik'] : ['Poor', 'Fair', 'Good', 'Excellent'];
  } else if (type === 'file') {
    base.maxFileSizeMb = 5;
    base.maxFileMb = 5;
  }

  return base;
}

// ============================================================================
// Page Splitting (Single Page vs Multi-Page Break vs 1:1 Typeform Focus)
// ============================================================================

export interface FormPageGroup {
  index: number;
  title?: string;
  description?: string;
  fields: FormField[];
}

export function splitFieldsIntoPages(
  fields: FormField[],
  mode: FormVisualizationMode
): FormPageGroup[] {
  if (fields.length === 0) {
    return [{ index: 0, fields: [] }];
  }

  if (mode === 'single_page') {
    return [
      {
        index: 0,
        fields: fields.filter((f) => f.type !== 'page_break'),
      },
    ];
  }

  if (mode === 'one_by_one' || mode === 'chat_bubble') {
    const pages: FormPageGroup[] = [];
    let pendingContext: FormField[] = [];
    for (const f of fields) {
      if (f.type === 'page_break') continue;
      if (!isAnswerableFormField(f)) {
        pendingContext.push(f);
        continue;
      }
      pages.push({
        index: pages.length,
        fields: [...pendingContext, f],
      });
      pendingContext = [];
    }
    if (pendingContext.length > 0) {
      pages.push({ index: pages.length, fields: pendingContext });
    }
    return pages.length > 0 ? pages : [{ index: 0, fields: [] }];
  }

  // mode === 'paged' (split at every `page_break`)
  const pages: FormPageGroup[] = [];
  let current: FormPageGroup = { index: 0, fields: [] };
  for (const f of fields) {
    if (f.type === 'page_break') {
      if (current.fields.length > 0 || pages.length === 0) {
        pages.push(current);
      }
      current = {
        index: pages.length,
        title: f.label,
        description: f.description,
        fields: [],
      };
    } else {
      current.fields.push(f);
    }
  }
  if (current.fields.length > 0 || pages.length === 0) {
    pages.push(current);
  }
  return pages;
}

// ============================================================================
// Interactive Chat Bubble Helpers (Typing Delay & Step Validation)
// ============================================================================

export function computeChatBubbleTypingDelayMs(
  field: Pick<FormField, 'label' | 'description'> | null | undefined,
  settings: Pick<FormSettingsConfig, 'chatTypingDelayMode' | 'chatTypingDelayMs'>
): number {
  const mode = normalizeChatTypingDelayMode(settings.chatTypingDelayMode, 'auto');
  if (mode === 'short') return 800;
  if (mode === 'normal') return 1500;
  if (mode === 'custom') {
    return normalizeChatTypingDelayMs(settings.chatTypingDelayMs, 1200);
  }
  // Auto mode scales naturally with the length of the next question text
  const plain = `${stripFormRichTextToPlain(field?.label)} ${stripFormRichTextToPlain(field?.description)}`.trim();
  const computed = Math.round(620 + plain.length * 14);
  return Math.max(650, Math.min(2200, computed));
}

export function isMinimalChatSkipToken(value: string): boolean {
  const trimmed = String(value || '').trim();
  return trimmed === '.' || trimmed === '-';
}

/**
 * Validates a respondent's answer for a single step in Interactive Chat Bubble mode.
 * - Optional questions may be skipped cleanly via `{ skip: true }` (recording an empty value `""`).
 * - Any non-empty typed answer is strictly validated against field type rules AND preset/custom Regex.
 */
export function validateChatBubbleStepAnswer(
  field: FormField,
  rawValue: string | undefined,
  attachment: FormAttachedFilePayload | undefined,
  lang: 'id' | 'en',
  options?: { skip?: boolean }
): { ok: true; value: string; skipped?: boolean } | { ok: false; error: string } {
  const trimmed = String(rawValue || '').trim();

  if (options?.skip) {
    if (!field.required) {
      return { ok: true, value: '', skipped: true };
    }
    return {
      ok: false,
      error:
        lang === 'id'
          ? 'Pertanyaan ini wajib diisi dan tidak dapat dilewati.'
          : 'This question is required and cannot be skipped.',
    };
  }

  if (field.type === 'file') {
    if (attachment) {
      const check = validateFormFileUpload({
        fileName: attachment.fileName,
        mimeType: attachment.mimeType || '',
        sizeBytes: Number(attachment.sizeBytes || 1),
        maxSizeMb: Math.min(5, Math.max(1, field.maxFileSizeMb ?? field.maxFileMb ?? 5)),
      });
      if (!check.valid) {
        return {
          ok: false,
          error:
            check.reason ||
            (lang === 'id'
              ? 'Berkas tidak memenuhi kebijakan keamanan.'
              : 'File rejected by security policy.'),
        };
      }
      return { ok: true, value: trimmed || attachment.fileName };
    }
    return {
      ok: false,
      error: field.required
        ? lang === 'id'
          ? 'Unggah berkas terlebih dahulu sebelum mengirim jawaban.'
          : 'Please attach a file before sending your reply.'
        : lang === 'id'
          ? 'Unggah berkas terlebih dahulu atau klik tombol Lewati untuk melewati pertanyaan opsional ini.'
          : 'Attach a file first or click Skip to skip this optional question.',
    };
  }

  if (field.type === 'mc_grid' || field.type === 'checkbox_grid') {
    const rows = field.gridRows || [];
    let parsed: Record<string, string | string[]> = {};
    try {
      const obj = JSON.parse(trimmed || '{}');
      if (obj && typeof obj === 'object') parsed = obj;
    } catch {
      parsed = {};
    }
    const answeredRows = rows.filter((row) => {
      const cell = parsed[row];
      return Array.isArray(cell) ? cell.length > 0 : Boolean(String(cell || '').trim());
    });
    if (field.required && rows.length > 0 && answeredRows.length < rows.length) {
      return {
        ok: false,
        error:
          lang === 'id'
            ? 'Mohon pilih jawaban untuk setiap baris pernyataan.'
            : 'Please select an answer for every row.',
      };
    }
    if (answeredRows.length === 0) {
      return {
        ok: false,
        error: field.required
          ? lang === 'id'
            ? 'Mohon pilih jawaban pada tabel sebelum melanjutkan.'
            : 'Please select an answer in the grid before continuing.'
          : lang === 'id'
            ? 'Pilih minimal satu baris atau klik tombol Lewati untuk melanjutkan percakapan.'
            : 'Select at least one row or click Skip to continue the conversation.',
      };
    }
    return { ok: true, value: trimmed };
  }

  if (!trimmed) {
    return {
      ok: false,
      error: field.required
        ? lang === 'id'
          ? 'Pertanyaan ini wajib diisi sebelum melanjutkan percakapan.'
          : 'This question is required before continuing.'
        : lang === 'id'
          ? 'Ketik jawaban Anda atau klik tombol Lewati untuk melewati pertanyaan opsional ini.'
          : 'Enter a reply or click Skip to skip this optional question.',
    };
  }

  if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return {
      ok: false,
      error: lang === 'id' ? 'Format alamat email tidak valid.' : 'Invalid email address format.',
    };
  }

  if (field.type === 'url' && !/^https?:\/\/\S+$/i.test(trimmed)) {
    return {
      ok: false,
      error:
        lang === 'id'
          ? 'URL harus diawali dengan http:// atau https://'
          : 'URL must start with http:// or https://',
    };
  }

  if (field.type === 'number' && Number.isNaN(Number(trimmed))) {
    return {
      ok: false,
      error: lang === 'id' ? 'Masukkan angka yang valid.' : 'Please enter a valid number.',
    };
  }

  if (field.type === 'integer' && !/^-?\d+$/.test(trimmed)) {
    return {
      ok: false,
      error: lang === 'id' ? 'Masukkan bilangan bulat yang valid.' : 'Please enter a valid integer.',
    };
  }

  // Enforce preset and custom Regex validation immediately on every chat-bubble reply
  const resolvedRx = resolveFormFieldRegex(field);
  if (resolvedRx.pattern && resolvedRx.pattern.length <= 160) {
    try {
      const rx = new RegExp(resolvedRx.pattern);
      if (!rx.test(trimmed)) {
        return { ok: false, error: resolvedRx.message };
      }
    } catch {
      // Ignore malformed custom regex
    }
  }

  return { ok: true, value: trimmed };
}

export function formatChatBubbleAnswerDisplay(
  field: FormField,
  rawValue: string,
  attachment?: FormAttachedFilePayload,
  lang: 'id' | 'en' = 'id'
): string {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed && !attachment && !field.required) {
    return lang === 'id' ? 'Dilewati' : 'Skipped';
  }
  if (field.type === 'file' && attachment) {
    return `📎 ${attachment.fileName} (${Math.max(1, Math.round(attachment.sizeBytes / 1024))} KB)`;
  }
  if ((field.type === 'mc_grid' || field.type === 'checkbox_grid') && trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, string | string[]>;
      const lines = Object.entries(parsed)
        .map(([row, val]) => {
          const text = Array.isArray(val) ? val.join(', ') : String(val || '');
          return text ? `${row}: ${text}` : '';
        })
        .filter(Boolean);
      if (lines.length > 0) return lines.join('\n');
    } catch {
      // fall through
    }
  }
  if (field.type === 'rating' && /^\d+$/.test(trimmed)) {
    const count = Math.min(10, Math.max(0, Number(trimmed)));
    return `${'★'.repeat(count)} (${count}/${field.scaleMax ?? 5})`;
  }
  if (field.type === 'linear_scale' && /^\d+$/.test(trimmed)) {
    return `${trimmed} / ${field.scaleMax ?? 5}`;
  }
  if (field.type === 'nps' && /^\d+$/.test(trimmed)) {
    return `${trimmed} / 10`;
  }
  return trimmed || '—';
}

// ============================================================================
// Quiz Mode Grading & Yandex-Style Score Segments
// ============================================================================

export interface QuizFieldGradeResult {
  fieldId: string;
  earned: number;
  maxPoints: number;
  correct: boolean | null;
  feedback?: string;
}

export interface QuizGradeSummary {
  score: number;
  maxScore: number;
  percentage: number;
  segment: FormQuizSegment | null;
  perField: Record<string, QuizFieldGradeResult>;
}

function normalizeAnswerToken(val: string): string {
  return String(val || '').trim().toLowerCase();
}

export function gradeFormSubmission(
  fields: FormField[],
  values: Record<string, string>,
  settings: FormSettingsConfig
): QuizGradeSummary {
  let score = 0;
  let maxScore = 0;
  const perField: Record<string, QuizFieldGradeResult> = {};

  if (!settings.quizMode) {
    return { score: 0, maxScore: 0, percentage: 0, segment: null, perField };
  }

  for (const field of fields) {
    if (!isAnswerableFormField(field)) continue;
    const pts = typeof field.points === 'number' && Number.isFinite(field.points) ? Math.max(0, field.points) : 0;
    const hasKey =
      Boolean(field.correctAnswer && field.correctAnswer.trim()) ||
      Boolean(field.correctAnswers && field.correctAnswers.length > 0);
    if (pts <= 0 || !hasKey) continue;

    maxScore += pts;
    const rawResp = String(values[field.id] || '').trim();
    let isCorrect = false;

    if (field.type === 'checkbox') {
      const expected = (field.correctAnswers && field.correctAnswers.length > 0
        ? field.correctAnswers
        : (field.correctAnswer || '').split(',')
      )
        .map(normalizeAnswerToken)
        .filter(Boolean)
        .sort();
      const given = rawResp
        .split(',')
        .map(normalizeAnswerToken)
        .filter(Boolean)
        .sort();
      isCorrect =
        expected.length > 0 &&
        expected.length === given.length &&
        expected.every((v, idx) => v === given[idx]);
    } else if (field.type === 'number' || field.type === 'integer') {
      const expectedNum = Number(field.correctAnswer);
      const givenNum = Number(rawResp);
      isCorrect =
        rawResp !== '' &&
        Number.isFinite(expectedNum) &&
        Number.isFinite(givenNum) &&
        Math.abs(expectedNum - givenNum) < 1e-9;
    } else {
      const acceptedList =
        field.correctAnswers && field.correctAnswers.length > 0
          ? field.correctAnswers.map(normalizeAnswerToken)
          : [normalizeAnswerToken(field.correctAnswer || '')];
      isCorrect = rawResp !== '' && acceptedList.includes(normalizeAnswerToken(rawResp));
    }

    const earned = isCorrect ? pts : 0;
    score += earned;
    perField[field.id] = {
      fieldId: field.id,
      earned,
      maxPoints: pts,
      correct: isCorrect,
      feedback: field.answerFeedback,
    };
  }

  const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
  const matchedSegment =
    (settings.quizSegments || []).find(
      (seg) => score >= Number(seg.minPoints) && score <= Number(seg.maxPoints)
    ) || null;

  return {
    score,
    maxScore,
    percentage,
    segment: matchedSegment,
    perField,
  };
}

// ============================================================================
// Acceptance Gate (Schedule, Max Responses, Personal One-Time Keys)
// ============================================================================

export type FormGateResult =
  | { allowed: true; matchedPersonalKey?: FormPersonalKey }
  | {
      allowed: false;
      reasonCode:
        | 'closed'
        | 'not_started'
        | 'ended'
        | 'max_responses'
        | 'login_required'
        | 'already_submitted'
        | 'personal_key_required'
        | 'personal_key_invalid'
        | 'personal_key_used';
      messageId: string;
      messageEn: string;
    };

export function evaluateFormAcceptanceGate(
  form: FormDataModel,
  options: {
    nowMs?: number;
    personalKey?: string | null;
    isAuthenticated?: boolean;
    hasSubmittedBefore?: boolean;
    isPubliclyPublished?: boolean;
  } = {}
): FormGateResult {
  const settings = normalizeFormSettings(form);
  const nowMs = options.nowMs ?? Date.now();
  const keyClean = String(options.personalKey || '').trim();

  // Check personal keys if provided or required on a non-public form
  let matchedKey: FormPersonalKey | undefined;
  if (keyClean) {
    matchedKey = (settings.personalKeys || []).find((k) => k.key === keyClean);
    if (!matchedKey) {
      return {
        allowed: false,
        reasonCode: 'personal_key_invalid',
        messageId: 'Tautan personal (key) tidak valid atau telah dicabut oleh pemilik formulir.',
        messageEn: 'This personal link key is invalid or has been revoked.',
      };
    }
    if (matchedKey.usedAt) {
      return {
        allowed: false,
        reasonCode: 'personal_key_used',
        messageId: 'Tautan personal sekali-pakai ini sudah pernah digunakan untuk mengirim respons.',
        messageEn: 'This one-time personal link has already been used.',
      };
    }
  } else if (settings.personalKeysEnabled && options.isPubliclyPublished === false) {
    return {
      allowed: false,
      reasonCode: 'personal_key_required',
      messageId: 'Formulir ini hanya dapat diakses menggunakan tautan personal sekali-pakai.',
      messageEn: 'This form requires a valid one-time personal link.',
    };
  }

  if (!settings.acceptResponses) {
    return {
      allowed: false,
      reasonCode: 'closed',
      messageId: 'Formulir ini sedang ditutup dan tidak lagi menerima respons baru.',
      messageEn: 'This form is closed and no longer accepting responses.',
    };
  }

  if (settings.startDate) {
    const startMs = Date.parse(settings.startDate);
    if (!Number.isNaN(startMs) && nowMs < startMs) {
      return {
        allowed: false,
        reasonCode: 'not_started',
        messageId: `Formulir baru dibuka pada ${new Date(startMs).toLocaleString('id-ID')}.`,
        messageEn: `This form opens on ${new Date(startMs).toLocaleString('en-US')}.`,
      };
    }
  }

  if (settings.endDate) {
    const endMs = Date.parse(settings.endDate);
    if (!Number.isNaN(endMs) && nowMs > endMs) {
      return {
        allowed: false,
        reasonCode: 'ended',
        messageId: 'Batas waktu pengisian formulir telah berakhir.',
        messageEn: 'The submission deadline for this form has passed.',
      };
    }
  }

  if (
    typeof settings.maxTotalResponses === 'number' &&
    settings.maxTotalResponses > 0 &&
    (form.responses?.length || 0) >= settings.maxTotalResponses
  ) {
    return {
      allowed: false,
      reasonCode: 'max_responses',
      messageId: `Kuota maksimal ${settings.maxTotalResponses} respons telah terpenuhi.`,
      messageEn: `The maximum quota of ${settings.maxTotalResponses} responses has been reached.`,
    };
  }

  if (settings.requireLogin && !options.isAuthenticated && !matchedKey) {
    return {
      allowed: false,
      reasonCode: 'login_required',
      messageId: 'Formulir ini mewajibkan responden untuk masuk dengan akun SSO vz.gay.',
      messageEn: 'You must sign in to submit this form.',
    };
  }

  if (settings.limitOneResponse && options.hasSubmittedBefore && !matchedKey) {
    return {
      allowed: false,
      reasonCode: 'already_submitted',
      messageId: 'Anda sudah mengirimkan respons untuk formulir ini (dibatasi 1 jawaban).',
      messageEn: 'You have already responded to this form (limited to 1 response).',
    };
  }

  return { allowed: true, matchedPersonalKey: matchedKey };
}

export function generatePersonalLinkKeys(
  count: number,
  existingKeys: FormPersonalKey[],
  labelPrefix = 'Undangan'
): FormPersonalKey[] {
  const safeCount = Math.max(1, Math.min(100, Math.round(count || 1)));
  const seen = new Set(existingKeys.map((k) => k.key));
  const generated: FormPersonalKey[] = [];
  const nowIso = new Date().toISOString();
  const baseIdx = existingKeys.length;

  for (let i = 0; i < safeCount; i++) {
    let key = '';
    do {
      const partA = Math.random().toString(36).slice(2, 8);
      const partB = Math.random().toString(36).slice(2, 8);
      key = `pk_${partA}${partB}`;
    } while (seen.has(key));
    seen.add(key);
    generated.push({
      key,
      label: `${labelPrefix} #${baseIdx + i + 1}`,
      createdAt: nowIso,
    });
  }

  return [...existingKeys, ...generated];
}

// ============================================================================
// Response Analytics Summary (For Responses Tab, Summary View, & Present Mode)
// ============================================================================

export interface FormFieldAnalytics {
  fieldId: string;
  label: string;
  type: FormFieldType;
  answeredCount: number;
  optionCounts: Array<{ label: string; count: number; percent: number }>;
  averageNumeric?: number;
  recentTexts: string[];
}

export function computeFormResponseAnalytics(
  fields: FormField[],
  responses: FormResponseRecord[]
): FormFieldAnalytics[] {
  return fields
    .filter((f) => isAnswerableFormField(f))
    .map((field) => {
      const rawValues = responses
        .map((r) => String(r.values[field.id] || '').trim())
        .filter(Boolean);
      const answeredCount = rawValues.length;
      const counts = new Map<string, number>();

      if (
        field.type === 'radio' ||
        field.type === 'select' ||
        field.type === 'yesno' ||
        field.type === 'checkbox'
      ) {
        const seedOptions = field.options || (field.type === 'yesno' ? ['Ya', 'Tidak'] : []);
        seedOptions.forEach((opt) => counts.set(opt, 0));
        for (const val of rawValues) {
          const items =
            field.type === 'checkbox'
              ? val.split(',').map((s) => s.trim()).filter(Boolean)
              : [val];
          for (const item of items) {
            counts.set(item, (counts.get(item) || 0) + 1);
          }
        }
      } else if (field.type === 'rating' || field.type === 'linear_scale' || field.type === 'nps') {
        const min = field.scaleMin ?? (field.type === 'nps' ? 0 : 1);
        const max = field.scaleMax ?? (field.type === 'nps' ? 10 : 5);
        for (let n = min; n <= max; n++) counts.set(String(n), 0);
        for (const val of rawValues) {
          counts.set(val, (counts.get(val) || 0) + 1);
        }
      }

      const optionCounts = Array.from(counts.entries()).map(([label, count]) => ({
        label,
        count,
        percent: answeredCount > 0 ? Math.round((count / answeredCount) * 100) : 0,
      }));

      let averageNumeric: number | undefined;
      if (
        field.type === 'rating' ||
        field.type === 'linear_scale' ||
        field.type === 'nps' ||
        field.type === 'number' ||
        field.type === 'integer'
      ) {
        const nums = rawValues.map(Number).filter((n) => Number.isFinite(n));
        if (nums.length > 0) {
          averageNumeric = Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2));
        }
      }

      return {
        fieldId: field.id,
        label: field.label,
        type: field.type,
        answeredCount,
        optionCounts,
        averageNumeric,
        recentTexts: rawValues.slice(-6).reverse(),
      };
    });
}

// ============================================================================
// Built-in Visual Presets (Art Gradients, SVG Textures, System Pictures)
// ============================================================================

export interface FormArtPreset {
  id: string;
  name: string;
  gradient: string;
  isDark: boolean;
}

export const FORM_ART_PRESETS: FormArtPreset[] = [
  { id: 'art_ocean', name: 'Samudra Biru', gradient: 'linear-gradient(135deg, #0f172a 0%, #1d4ed8 55%, #06b6d4 100%)', isDark: true },
  { id: 'art_emerald', name: 'Hutan Zamrud', gradient: 'linear-gradient(135deg, #064e3b 0%, #059669 55%, #34d399 100%)', isDark: true },
  { id: 'art_sunset', name: 'Senja Hangat', gradient: 'linear-gradient(135deg, #7c2d12 0%, #ea580c 50%, #f59e0b 100%)', isDark: true },
  { id: 'art_aurora', name: 'Aurora Indigo', gradient: 'linear-gradient(135deg, #1e1b4b 0%, #4338ca 50%, #0ea5e9 100%)', isDark: true },
  { id: 'art_mist', name: 'Kabut Pagi', gradient: 'linear-gradient(135deg, #f8fafc 0%, #e0f2fe 50%, #ecfeff 100%)', isDark: false },
  { id: 'art_sand', name: 'Pasir Kertas', gradient: 'linear-gradient(135deg, #fafaf9 0%, #fef3c7 50%, #ffedd5 100%)', isDark: false },
  { id: 'art_mint', name: 'Mint Segar', gradient: 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 50%, #ccfbf1 100%)', isDark: false },
  { id: 'art_slate', name: 'Batu Tulis', gradient: 'linear-gradient(135deg, #0f172a 0%, #334155 100%)', isDark: true },
];

export interface FormTexturePreset {
  id: string;
  name: string;
  backgroundImage: string;
  backgroundSize: string;
}

export const FORM_TEXTURE_PRESETS: FormTexturePreset[] = [
  {
    id: 'tex_dots',
    name: 'Titik Halus',
    backgroundImage: 'radial-gradient(rgba(15, 23, 42, 0.14) 1px, transparent 1px)',
    backgroundSize: '18px 18px',
  },
  {
    id: 'tex_grid',
    name: 'Kisi Teknik',
    backgroundImage:
      'linear-gradient(to right, rgba(15, 23, 42, 0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(15, 23, 42, 0.08) 1px, transparent 1px)',
    backgroundSize: '24px 24px',
  },
  {
    id: 'tex_diagonal',
    name: 'Garis Diagonal',
    backgroundImage:
      'repeating-linear-gradient(45deg, rgba(15, 23, 42, 0.06), rgba(15, 23, 42, 0.06) 8px, transparent 8px, transparent 16px)',
    backgroundSize: 'auto',
  },
  {
    id: 'tex_waves',
    name: 'Gelombang Topografi',
    backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns='http://www.w3.org/2000/svg' width='80' height='40' viewBox='0 0 80 40'><path d='M0 20 Q20 5 40 20 T80 20' fill='none' stroke='rgba(15,23,42,0.12)' stroke-width='1.5'/></svg>`
    )}")`,
    backgroundSize: '80px 40px',
  },
  {
    id: 'tex_paper',
    name: 'Serat Kertas',
    backgroundImage:
      'radial-gradient(rgba(100,116,139,0.10) 1px, transparent 0), radial-gradient(rgba(100,116,139,0.06) 1px, transparent 0)',
    backgroundSize: '14px 14px',
  },
];

export interface FormSystemPicturePreset {
  id: string;
  name: string;
  dataUrl: string;
}

function makeSvgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

export const FORM_SYSTEM_PICTURES: FormSystemPicturePreset[] = [
  {
    id: 'pic_arch',
    name: 'Arsitektur Biru',
    dataUrl: makeSvgDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 400" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#0f172a"/>
            <stop offset="55%" stop-color="#1e3a8a"/>
            <stop offset="100%" stop-color="#0284c7"/>
          </linearGradient>
        </defs>
        <rect width="1200" height="400" fill="url(#g1)"/>
        <path d="M0 320 L300 180 L620 290 L940 120 L1200 240 L1200 400 L0 400 Z" fill="#ffffff" fill-opacity="0.09"/>
        <path d="M0 360 L380 230 L760 330 L1200 170 L1200 400 L0 400 Z" fill="#38bdf8" fill-opacity="0.14"/>
        <circle cx="960" cy="95" r="56" fill="#bae6fd" fill-opacity="0.22"/>
      </svg>
    `),
  },
  {
    id: 'pic_botanical',
    name: 'Botani Minimalis',
    dataUrl: makeSvgDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 400" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="g2" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#ecfdf5"/>
            <stop offset="100%" stop-color="#d1fae5"/>
          </linearGradient>
        </defs>
        <rect width="1200" height="400" fill="url(#g2)"/>
        <ellipse cx="140" cy="360" rx="220" ry="120" fill="#10b981" fill-opacity="0.18"/>
        <ellipse cx="1060" cy="60" rx="240" ry="140" fill="#059669" fill-opacity="0.14"/>
        <path d="M880 400 C920 260 1010 180 1160 140 C1050 240 1020 310 990 400 Z" fill="#047857" fill-opacity="0.22"/>
        <path d="M80 400 C110 290 190 230 290 200 C210 280 180 340 165 400 Z" fill="#059669" fill-opacity="0.2"/>
      </svg>
    `),
  },
  {
    id: 'pic_academic',
    name: 'Akademik & Seminar',
    dataUrl: makeSvgDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 400" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="g3" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#1e293b"/>
            <stop offset="100%" stop-color="#334155"/>
          </linearGradient>
        </defs>
        <rect width="1200" height="400" fill="url(#g3)"/>
        <g stroke="#94a3b8" stroke-opacity="0.22" stroke-width="1.5" fill="none">
          <rect x="60" y="40" width="220" height="140" rx="16"/>
          <rect x="310" y="80" width="260" height="170" rx="16"/>
          <rect x="610" y="30" width="240" height="160" rx="16"/>
          <rect x="890" y="90" width="250" height="180" rx="16"/>
        </g>
        <circle cx="1020" cy="180" r="90" fill="#f59e0b" fill-opacity="0.16"/>
      </svg>
    `),
  },
  {
    id: 'pic_warm_studio',
    name: 'Studio Hangat',
    dataUrl: makeSvgDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 400" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="g4" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#fff7ed"/>
            <stop offset="60%" stop-color="#ffedd5"/>
            <stop offset="100%" stop-color="#fed7aa"/>
          </linearGradient>
        </defs>
        <rect width="1200" height="400" fill="url(#g4)"/>
        <circle cx="190" cy="90" r="140" fill="#fb923c" fill-opacity="0.18"/>
        <circle cx="990" cy="310" r="190" fill="#ea580c" fill-opacity="0.15"/>
        <path d="M0 320 Q400 220 800 310 T1200 260 L1200 400 L0 400 Z" fill="#c2410c" fill-opacity="0.10"/>
      </svg>
    `),
  },
];

export function resolveFormSurfaceStyle(options: {
  mode: FormSurfaceMode;
  color?: string;
  artId?: string;
  textureId?: string;
  imageUrl?: string;
}): CSSProperties {
  if (options.mode === 'none') return {};
  if (options.mode === 'art') {
    const preset = FORM_ART_PRESETS.find((a) => a.id === options.artId) || FORM_ART_PRESETS[0];
    return { backgroundImage: preset.gradient };
  }
  if (options.mode === 'texture') {
    const tex = FORM_TEXTURE_PRESETS.find((t) => t.id === options.textureId) || FORM_TEXTURE_PRESETS[0];
    return {
      backgroundColor: options.color || '#f8fafc',
      backgroundImage: tex.backgroundImage,
      backgroundSize: tex.backgroundSize,
    };
  }
  if (options.mode === 'image' && options.imageUrl) {
    return {
      backgroundColor: options.color || '#0f172a',
      backgroundImage: `url("${options.imageUrl.replace(/"/g, '\\"')}")`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  }
  return { backgroundColor: options.color || '#f8fafc' };
}

// ============================================================================
// Server & Worker Shared Helpers (Attachments & Public Form Sanitization)
// ============================================================================

const MAX_TOTAL_EMBEDDED_DATAURL_CHARS = 7_200_000; // ~5.2 MB raw base64

export function sanitizeEmbeddedFormAttachments(
  rawAttachments: unknown,
  fields: FormField[]
):
  | { ok: true; attachments?: Record<string, FormAttachedFilePayload> }
  | { ok: false; error: string } {
  if (!rawAttachments || typeof rawAttachments !== 'object') {
    return { ok: true, attachments: undefined };
  }
  const input = rawAttachments as Record<string, unknown>;
  const fieldMap = new Map(fields.map((f) => [f.id, f]));
  const result: Record<string, FormAttachedFilePayload> = {};
  let totalChars = 0;

  for (const [fieldId, entry] of Object.entries(input)) {
    const field = fieldMap.get(fieldId);
    if (!field || field.type !== 'file') continue;
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Partial<FormAttachedFilePayload>;
    const fileName = String(item.fileName || '').trim();
    const mimeType = String(item.mimeType || 'application/octet-stream').trim();
    const sizeBytes = Number(item.sizeBytes || 0);
    const dataUrl = String(item.dataUrl || '').trim();

    if (!fileName || !dataUrl.startsWith('data:')) {
      return { ok: false, error: `Lampiran pada "${field.label}" tidak valid.` };
    }
    if (/^data:(?:text\/html|image\/svg\+xml|application\/javascript)/i.test(dataUrl)) {
      return { ok: false, error: 'Lampiran bertipe skrip/HTML/SVG ditolak demi keamanan.' };
    }

    const maxSizeMb = Math.min(5, Math.max(1, field.maxFileSizeMb ?? field.maxFileMb ?? 5));
    const check = validateFormFileUpload({
      fileName,
      mimeType,
      sizeBytes,
      maxSizeMb,
    });
    if (!check.valid) {
      return { ok: false, error: check.reason || 'Lampiran berkas ditolak oleh filter keamanan.' };
    }

    totalChars += dataUrl.length;
    if (totalChars > MAX_TOTAL_EMBEDDED_DATAURL_CHARS) {
      return {
        ok: false,
        error: 'Total ukuran berkas tersemat pada satu respons melebihi batas keamanan (maks 5 MB).',
      };
    }

    result[fieldId] = {
      fileName: check.sanitizedFileName || fileName,
      mimeType,
      sizeBytes,
      dataUrl,
    };
  }

  return {
    ok: true,
    attachments: Object.keys(result).length > 0 ? result : undefined,
  };
}

/**
 * Sanitizes FormDataModel before returning it to public/unlisted respondents:
 * - Strips unused personal link keys so others cannot steal invite links
 * - Strips quiz answer keys so respondents cannot cheat via DevTools
 * - Strips private responses (unless showResultSummaryToRespondents is enabled,
 *   in which case only anonymized aggregate values without emails/attachments/editTokens are kept)
 */
export function sanitizeFormDataForPublic(
  formData: FormDataModel,
  activePersonalKey?: string | null
): FormDataModel {
  const settings = normalizeFormSettings(formData);
  const sanitizedFields = (formData.fields || []).map((f) => {
    const { correctAnswer: _ca, correctAnswers: _cas, ...safeField } = f;
    return safeField;
  });

  const anonymizedResponses: FormResponseRecord[] = settings.showResultSummaryToRespondents
    ? (formData.responses || []).map((r) => ({
        id: r.id,
        submittedAt: r.submittedAt,
        respondent: 'Anonim',
        values: r.values,
      }))
    : [];

  const cleanActiveKey = String(activePersonalKey || '').trim();
  const matchedOnly = cleanActiveKey
    ? (settings.personalKeys || []).filter((k) => k.key === cleanActiveKey)
    : [];

  return {
    ...formData,
    fields: sanitizedFields,
    responses: anonymizedResponses,
    settings: {
      ...formData.settings,
      personalKeys: matchedOnly,
    },
  };
}

// ============================================================================
// Account-Level DB-Synced VZ Forms Preferences Client (NO localStorage!)
// ============================================================================

let formPreferencesAuthTokenProvider: ((forceRefresh?: boolean) => Promise<string | null>) | null =
  null;

export function setFormPreferencesAuthTokenProvider(
  provider: ((forceRefresh?: boolean) => Promise<string | null>) | null
): void {
  formPreferencesAuthTokenProvider = provider;
}

async function buildFormPreferencesHeaders(json = false): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (json) headers['Content-Type'] = 'application/json';
  if (formPreferencesAuthTokenProvider) {
    try {
      const token = await formPreferencesAuthTokenProvider(false);
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      // ignore token refresh failure
    }
  }
  return headers;
}

export async function fetchUserFormPreferencesFromServer(): Promise<FormPreferencesConfig | null> {
  try {
    const headers = await buildFormPreferencesHeaders(false);
    const res = await fetch('/api/forms/user-preferences', { headers });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as {
      preferences?: Partial<FormPreferencesConfig>;
    };
    if (!data.preferences) return null;
    return normalizeFormPreferences(data.preferences);
  } catch {
    return null;
  }
}

export async function saveUserFormPreferencesToServer(
  patch: Partial<FormPreferencesConfig>
): Promise<FormPreferencesConfig | null> {
  try {
    const headers = await buildFormPreferencesHeaders(true);
    const res = await fetch('/api/forms/user-preferences', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ preferences: patch }),
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as {
      preferences?: Partial<FormPreferencesConfig>;
    };
    return data.preferences ? normalizeFormPreferences(data.preferences) : null;
  } catch {
    return null;
  }
}


