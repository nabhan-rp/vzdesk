import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  FileSpreadsheet,
  FolderOpen,
  GripVertical,
  Image as ImageIcon,
  LayoutTemplate,
  Link2,
  ListChecks,
  MessageSquareText,
  MonitorPlay,
  Palette,
  Paperclip,
  Plus,
  Printer,
  RefreshCw,
  Settings2,
  Sliders,
  SpellCheck,
  Table2,
  Trash2,
  User,
} from 'lucide-react';
import { DESK_COPY } from '../../data/i18n';
import type {
  DeskDocument,
  FormAttachedFilePayload,
  FormDataModel,
  FormField,
  FormFieldType,
  FormPreferencesConfig,
  FormRegexPreset,
  FormResponseRecord,
  FormSettingsConfig,
  FormThemeConfig,
  Language,
  UserCustomFont,
  WorkspaceAssetItem,
} from '../../types/desk';
import { copyTextToClipboard } from '../../utils/browserCompat';
import {
  normalizeShortenUrlReturn,
  type ShortenUrlReturn,
} from '../../utils/shortlinkDedup';
import {
  BUILTIN_DESK_FONTS,
  loadUserCustomFonts,
} from '../../utils/customFonts';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import { downloadRowsOds, sanitizeCsvCell } from '../../utils/exportFormats';
import {
  computeFormResponseAnalytics,
  createDefaultFormField,
  fetchUserFormPreferencesFromServer,
  FORM_FIELD_CATALOG,
  isAnswerableFormField,
  normalizeFormPreferences,
  normalizeFormSettings,
  normalizeFormTheme,
  saveUserFormPreferencesToServer,
} from '../../utils/formEngine';
import {
  moveFormFieldByOffset,
  reorderFormFieldsByInsertion,
} from '../../utils/formFieldOrder';
import {
  checkMultilingualSpelling,
  transformTextCase,
  type SpellCheckLangCode,
  type TextCaseMode,
} from '../../utils/hunspellEngine';
import { buildUnlistedShareUrl } from '../../utils/hybridRouter';
import type { PrintExportOptions } from '../../utils/pdfPrintEngine';
import { isSafeDesignImageHref } from '../../utils/quantEngine';
import { getWorkspaceAssetUrl } from '../../utils/workspaceAssets';
import { CustomFontManagerModal } from '../CustomFontManagerModal';
import { EditorRibbon } from '../EditorRibbon';
import { EditorTextStatusBar } from '../EditorTextStatusBar';
import { PrintExportButtons } from '../PrintExportButtons';
import { PrintPreviewModal } from '../PrintPreviewModal';
import { TemplatesModal } from '../TemplatesModal';
import {
  HunspellSpellCheckModal,
  InlineSpellErrorBar,
} from './DocsAdvancedDrawers';
import { FormIndividualResponseView } from './FormIndividualResponseView';
import { FormPresentModal } from './FormPresentModal';
import {
  FormRespondentView,
  type FormSubmitPayload,
  type FormSubmitResult,
} from './FormRespondentView';
import {
  FormPreferencesPanel,
  FormSettingsPanel,
} from './FormSettingsPanels';
import { FormStylePanel } from './FormStylePanel';
import { UniversalRichTextField } from './UniversalRichTextField';

function isSafeFormMediaHref(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  return (
    isSafeDesignImageHref(trimmed) ||
    /^data:image\/(png|jpeg|jpg|webp|gif|avif|svg\+xml);(?:base64|charset=utf-8),/i.test(trimmed)
  );
}

type FormAssetPickerTarget =
  | { kind: 'new_image_block' }
  | { kind: 'field_image'; fieldId: string }
  | { kind: 'header_banner' }
  | null;

interface FormsEditorProps {
  doc: DeskDocument;
  lang: Language;
  onChangeForm: (form: FormDataModel) => void;
  onSubmitResponse: (
    respondent: string,
    values: Record<string, string>,
    extra?: {
      attachments?: Record<string, FormAttachedFilePayload>;
      respondentEmail?: string;
      personalKey?: string;
    }
  ) => Promise<FormSubmitResult | void>;
  onOpenResponsesInSheets: () => void;
  onRefreshResponses?: () => Promise<number | null>;
  onEnablePublicFormLink?: () => Promise<string>;
  onShortenUrl?: (targetUrl: string, title: string) => Promise<ShortenUrlReturn>;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}

type FormTab = 'builder' | 'style' | 'settings' | 'preferences' | 'preview' | 'responses';

const QUICK_ADD_TYPES: Array<{ type: FormFieldType; labelId: string; labelEn: string }> = [
  { type: 'radio', labelId: 'Pilihan Ganda', labelEn: 'Multiple Choice' },
  { type: 'text', labelId: 'Jawaban Singkat', labelEn: 'Short Text' },
  { type: 'checkbox', labelId: 'Kotak Centang', labelEn: 'Checkboxes' },
  { type: 'linear_scale', labelId: 'Skala Linier', labelEn: 'Linear Scale' },
  { type: 'rating', labelId: 'Rating Bintang', labelEn: 'Star Rating' },
  { type: 'mc_grid', labelId: 'Kisi Likert', labelEn: 'Likert Grid' },
  { type: 'file', labelId: 'Upload File', labelEn: 'File Upload' },
  { type: 'page_break', labelId: 'Pemisah Halaman', labelEn: 'Page Break' },
];

const FIELD_GROUPS: Array<{
  category: 'choice' | 'text' | 'scale' | 'grid' | 'datetime' | 'media' | 'layout';
  labelId: string;
  labelEn: string;
}> = [
  { category: 'choice', labelId: 'Pilihan & Keputusan', labelEn: 'Choices & Decisions' },
  { category: 'text', labelId: 'Teks, Email & Angka', labelEn: 'Text, Email & Numbers' },
  { category: 'scale', labelId: 'Skala & Penilaian', labelEn: 'Scales & Ratings' },
  { category: 'grid', labelId: 'Kisi & Urutan', labelEn: 'Grids & Ranking' },
  { category: 'datetime', labelId: 'Tanggal & Waktu', labelEn: 'Date & Time' },
  { category: 'media', labelId: 'Berkas & Gambar', labelEn: 'File & Media' },
  { category: 'layout', labelId: 'Bagian & Halaman', labelEn: 'Section & Page Break' },
];

export function FormsEditor({
  doc,
  lang,
  onChangeForm,
  onSubmitResponse,
  onOpenResponsesInSheets,
  onRefreshResponses,
  onEnablePublicFormLink,
  onShortenUrl,
  onOpenPrintPreview,
}: FormsEditorProps) {
  const t = DESK_COPY[lang].editors.forms;
  const form: FormDataModel = doc.formData ?? {
    description: '',
    submitLabel: lang === 'id' ? 'Kirim Formulir' : 'Submit',
    fields: [],
    responses: [],
  };

  const settings = useMemo(() => normalizeFormSettings(form), [form]);
  const [accountPreferences, setAccountPreferences] = useState<FormPreferencesConfig>(() =>
    normalizeFormPreferences(form)
  );
  const [prefsSyncState, setPrefsSyncState] = useState<'idle' | 'loading' | 'saving' | 'saved' | 'error'>('loading');
  const preferences = accountPreferences;
  const formTheme = useMemo(() => normalizeFormTheme(form), [form]);

  useEffect(() => {
    let cancelled = false;
    setFormShortlinkUrl(null);
    setFormShortlinkReused(false);
    setShortlinkError(null);
    setPrefsSyncState('loading');
    void fetchUserFormPreferencesFromServer().then((serverPrefs) => {
      if (cancelled) return;
      if (serverPrefs) {
        setAccountPreferences(serverPrefs);
        setPrefsSyncState('saved');
      } else {
        setAccountPreferences(normalizeFormPreferences(form));
        setPrefsSyncState('idle');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [doc.id]);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<FormTab>('builder');
  const [responsesViewMode, setResponsesViewMode] = useState<'table' | 'summary' | 'individual'>('table');
  const [selectedResponseIndex, setSelectedResponseIndex] = useState(0);
  const [localPrintPreviewOverrides, setLocalPrintPreviewOverrides] = useState<Partial<PrintExportOptions> | null>(null);
  const [copiedFormLink, setCopiedFormLink] = useState(false);
  const [activatingLink, setActivatingLink] = useState(false);
  const [shorteningFormLink, setShorteningFormLink] = useState(false);
  const [formShortlinkUrl, setFormShortlinkUrl] = useState<string | null>(null);
  const [formShortlinkReused, setFormShortlinkReused] = useState(false);
  const [copiedShortlink, setCopiedShortlink] = useState(false);
  const [shortlinkError, setShortlinkError] = useState<string | null>(null);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [presentModalOpen, setPresentModalOpen] = useState(false);
  const [assetPickerTarget, setAssetPickerTarget] = useState<FormAssetPickerTarget>(null);
  const [customFonts, setCustomFonts] = useState<UserCustomFont[]>(() => loadUserCustomFonts());
  const [spellCheckEnabled, setSpellCheckEnabled] = useState(true);
  const [spellCheckLang, setSpellCheckLang] = useState<SpellCheckLangCode>(lang === 'id' ? 'id' : 'en');
  const [spellModalOpen, setSpellModalOpen] = useState(false);
  const [refreshingResponses, setRefreshingResponses] = useState(false);
  const [lastResponsesSyncedAt, setLastResponsesSyncedAt] = useState<string | null>(null);
  const refreshingRef = useRef(false);
  const lastRefreshMsRef = useRef(0);
  const onRefreshResponsesRef = useRef(onRefreshResponses);
  const formRef = useRef(form);
  const onChangeFormRef = useRef(onChangeForm);

  onRefreshResponsesRef.current = onRefreshResponses;
  formRef.current = form;
  onChangeFormRef.current = onChangeForm;

  useEffect(() => {
    if (form.responses.length === 0) {
      if (selectedResponseIndex !== 0) setSelectedResponseIndex(0);
    } else if (selectedResponseIndex >= form.responses.length) {
      setSelectedResponseIndex(form.responses.length - 1);
    }
  }, [form.responses.length, selectedResponseIndex]);

  const handlePrintSingleResponse = useCallback(
    (resp: FormResponseRecord) => {
      const overrides: Partial<PrintExportOptions> = {
        singleFormResponseId: resp.id,
      };
      if (onOpenPrintPreview) {
        onOpenPrintPreview(doc, overrides);
      } else {
        setLocalPrintPreviewOverrides(overrides);
      }
    },
    [doc, onOpenPrintPreview]
  );

  const handleDeleteSingleResponse = useCallback(
    async (resp: FormResponseRecord) => {
      try {
        await fetch(
          `/api/documents/${encodeURIComponent(doc.id)}/responses/${encodeURIComponent(resp.id)}`,
          { method: 'DELETE' }
        );
      } catch {
        // Offline or preview fallback: still remove from local form state
      }
      const nextResponses = formRef.current.responses.filter((item) => item.id !== resp.id);
      onChangeFormRef.current({
        ...formRef.current,
        responses: nextResponses,
      });
      setSelectedResponseIndex((prev) =>
        nextResponses.length === 0 ? 0 : Math.min(prev, nextResponses.length - 1)
      );
    },
    [doc.id]
  );

  const handleRefreshResponses = useCallback(
    async (mode: 'auto' | 'manual' = 'manual') => {
      if (refreshingRef.current) return;
      const nowMs = Date.now();
      if (mode === 'auto' && nowMs - lastRefreshMsRef.current < 3000) {
        return;
      }
      refreshingRef.current = true;
      lastRefreshMsRef.current = nowMs;
      if (mode === 'manual') {
        setRefreshingResponses(true);
      }
      try {
        const refreshCb = onRefreshResponsesRef.current;
        if (refreshCb) {
          await refreshCb();
        } else {
          const res = await fetch(`/api/documents/${encodeURIComponent(doc.id)}`, {
            cache: 'no-store',
          });
          if (res.ok) {
            const data = (await res.json()) as { document?: DeskDocument };
            if (data.document?.formData) {
              onChangeFormRef.current({
                ...formRef.current,
                responses: data.document.formData.responses,
              });
            }
          }
        }
        lastRefreshMsRef.current = Date.now();
        setLastResponsesSyncedAt(
          new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        );
      } catch {
        // ignore transient network errors
      } finally {
        refreshingRef.current = false;
        if (mode === 'manual') {
          setRefreshingResponses(false);
        }
      }
    },
    [doc.id]
  );

  // Automatically sync responses once (silently) when entering the Responses tab or switching doc
  useEffect(() => {
    if (tab === 'responses') {
      void handleRefreshResponses('auto');
    }
  }, [tab, doc.id, handleRefreshResponses]);

  // Automatically sync responses silently (with 3s cooldown) when returning to the workspace tab/window
  useEffect(() => {
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void handleRefreshResponses('auto');
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [handleRefreshResponses]);

  // Smooth drag-and-drop state with gap insertion line (`__________________`)
  const [draggingFieldId, setDraggingFieldId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    targetId: string;
    position: 'before' | 'after';
  } | null>(null);

  useEffect(() => {
    const sync = () => setCustomFonts(loadUserCustomFonts());
    window.addEventListener('vz:custom-fonts-updated', sync);
    return () => window.removeEventListener('vz:custom-fonts-updated', sync);
  }, []);

  const updateTheme = (patch: Partial<FormThemeConfig>) => {
    onChangeForm({ ...form, theme: { ...formTheme, ...patch } });
  };

  const updateSettings = (patch: Partial<FormSettingsConfig>) => {
    onChangeForm({ ...form, settings: { ...settings, ...patch } });
  };

  const updatePreferences = (patch: Partial<FormPreferencesConfig>) => {
    const nextPrefs = normalizeFormPreferences({ ...accountPreferences, ...patch });
    setAccountPreferences(nextPrefs);
    setPrefsSyncState('saving');
    void saveUserFormPreferencesToServer(nextPrefs).then((saved) => {
      if (saved) {
        setAccountPreferences(saved);
        setPrefsSyncState('saved');
      } else {
        setPrefsSyncState('error');
      }
    });
  };

  const applyPreferencesToCurrentForm = () => {
    onChangeForm({
      ...form,
      preferences: { ...accountPreferences },
      settings: {
        ...settings,
        collectEmail: accountPreferences.defaultCollectEmail,
        allowSaveDraft: accountPreferences.defaultAllowSaveDraft,
        visualizationMode: accountPreferences.defaultVisualizationMode,
        chatTypingDelayMode: accountPreferences.defaultChatTypingDelayMode,
        chatTypingDelayMs: accountPreferences.defaultChatTypingDelayMs,
      },
    });
  };

  const formFullText = useMemo(
    () =>
      [
        form.description,
        ...form.fields.map((f) => `${f.label} ${f.description || ''}`),
      ].join('\n'),
    [form.description, form.fields]
  );

  // Pause synchronous Hunspell checks while dragging a card so upward drag never lags or sticks!
  const formSpellIssues = useMemo(
    () =>
      spellCheckEnabled && !draggingFieldId
        ? checkMultilingualSpelling(formFullText, spellCheckLang)
        : [],
    [spellCheckEnabled, draggingFieldId, formFullText, spellCheckLang]
  );

  const handleReplaceFormSpellWord = (wrongWord: string, suggestion: string) => {
    const escaped = wrongWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
    onChangeForm({
      ...form,
      description: form.description.replace(regex, suggestion),
      fields: form.fields.map((f) => ({
        ...f,
        label: f.label.replace(regex, suggestion),
        description: f.description ? f.description.replace(regex, suggestion) : f.description,
      })),
    });
  };

  const handleFormCaseTransform = (mode: TextCaseMode) => {
    onChangeForm({
      ...form,
      description: transformTextCase(form.description, mode),
      fields: form.fields.map((f) => ({
        ...f,
        label: transformTextCase(f.label, mode),
      })),
    });
  };

  const isPublicFormActive =
    doc.sharing.visibility === 'unlisted' || doc.sharing.visibility === 'published';

  const formSubdomainShareUrl = buildUnlistedShareUrl(
    'forms',
    doc.sharing.unlistedToken || `tok_${doc.id}`
  );

  const copyFormSubdomainUrl = async () => {
    let urlToCopy = formSubdomainShareUrl;
    if (!isPublicFormActive && onEnablePublicFormLink) {
      setActivatingLink(true);
      try {
        const activeToken = await onEnablePublicFormLink();
        if (activeToken) {
          urlToCopy = buildUnlistedShareUrl('forms', activeToken);
        }
      } catch {
        setActivatingLink(false);
        return;
      } finally {
        setActivatingLink(false);
      }
    }
    await copyTextToClipboard(urlToCopy);
    setCopiedFormLink(true);
    window.setTimeout(() => setCopiedFormLink(false), 1800);
  };

  const shortenFormSubdomainUrl = async () => {
    if (!onShortenUrl || shorteningFormLink) return;
    setShortlinkError(null);
    setShorteningFormLink(true);
    try {
      let targetUrl = formSubdomainShareUrl;
      if (!isPublicFormActive && onEnablePublicFormLink) {
        const activeToken = await onEnablePublicFormLink();
        if (activeToken) {
          targetUrl = buildUnlistedShareUrl('forms', activeToken);
        }
      }
      const rawResult = await onShortenUrl(targetUrl, doc.title);
      const { shortUrl, deduplicated } = normalizeShortenUrlReturn(rawResult);
      setFormShortlinkUrl(shortUrl);
      setFormShortlinkReused(deduplicated);
      await copyTextToClipboard(shortUrl);
      setCopiedShortlink(true);
      window.setTimeout(() => setCopiedShortlink(false), 2200);
    } catch (err) {
      setShortlinkError(
        err instanceof Error
          ? err.message
          : lang === 'id'
            ? 'Gagal membuat tautan pendek imy.li.'
            : 'Failed to create imy.li shortlink.'
      );
    } finally {
      setShorteningFormLink(false);
    }
  };

  const addFieldOfType = (type: FormFieldType = 'radio') => {
    const next = createDefaultFormField(type, preferences, lang, settings.quizMode);
    onChangeForm({ ...form, fields: [...form.fields, next] });
  };

  const addImageBlockField = (initialUrl = '', initialLabel?: string) => {
    const next = createDefaultFormField('image', preferences, lang, settings.quizMode);
    next.label =
      initialLabel ||
      (lang === 'id'
        ? `Ilustrasi / Gambar ${form.fields.length + 1}`
        : `Image Block ${form.fields.length + 1}`);
    next.imageUrl = initialUrl;
    onChangeForm({ ...form, fields: [...form.fields, next] });
  };

  const handleSelectAssetFromGallery = (asset: WorkspaceAssetItem) => {
    if (!assetPickerTarget) return;
    const assetUrl = getWorkspaceAssetUrl(asset);
    if (assetPickerTarget.kind === 'new_image_block') {
      addImageBlockField(assetUrl, `${asset.fileName} (${asset.virtualPath})`);
    } else if (assetPickerTarget.kind === 'field_image') {
      updateField(assetPickerTarget.fieldId, { imageUrl: assetUrl });
    } else if (assetPickerTarget.kind === 'header_banner') {
      updateTheme({ headerMode: 'image', bannerImageUrl: assetUrl });
    }
    setAssetPickerTarget(null);
  };

  const updateField = (id: string, patch: Partial<FormField>) => {
    onChangeForm({
      ...form,
      fields: form.fields.map((f) => (f.id === id ? { ...f, ...patch } : f)),
    });
  };

  const removeField = (id: string) => {
    onChangeForm({
      ...form,
      fields: form.fields.filter((f) => f.id !== id),
    });
  };

  const handleMoveField = (index: number, delta: -1 | 1) => {
    const nextFields = moveFormFieldByOffset(form.fields, index, delta);
    if (nextFields !== form.fields) {
      onChangeForm({ ...form, fields: nextFields });
    }
  };

  const handleReorderFieldDrop = (
    sourceId: string,
    targetId: string,
    position: 'before' | 'after'
  ) => {
    const nextFields = reorderFormFieldsByInsertion(form.fields, sourceId, targetId, position);
    if (nextFields !== form.fields) {
      onChangeForm({ ...form, fields: nextFields });
    }
    setDraggingFieldId(null);
    setDropIndicator(null);
  };

  const handlePreviewSubmitPayload = async (
    payload: FormSubmitPayload
  ): Promise<FormSubmitResult | void> => {
    return onSubmitResponse(payload.respondent, payload.values, {
      attachments: payload.attachments,
      respondentEmail: payload.respondentEmail,
      personalKey: payload.personalKey,
    });
  };

  const downloadEmbeddedAttachment = (att: FormAttachedFilePayload) => {
    const a = document.createElement('a');
    a.href = att.dataUrl;
    a.download = att.fileName || 'lampiran-formulir';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const answerableFields = useMemo(
    () => form.fields.filter((f) => isAnswerableFormField(f)),
    [form.fields]
  );

  const responseAnalytics = useMemo(
    () => computeFormResponseAnalytics(form.fields, form.responses),
    [form.fields, form.responses]
  );

  const exportResponsesCsv = () => {
    const headers = [
      'Submitted At',
      'Respondent',
      ...(settings.quizMode ? ['Quiz Score', 'Result Segment'] : []),
      ...answerableFields.map((f) => f.label),
    ];
    const lines = [
      headers.map(sanitizeCsvCell).join(','),
      ...form.responses.map((r) =>
        [
          r.submittedAt,
          r.respondentEmail || r.respondent,
          ...(settings.quizMode
            ? [
                r.quizScore !== undefined ? `${r.quizScore}/${r.quizMaxScore ?? 0}` : '',
                r.resultSegmentName || '',
              ]
            : []),
          ...answerableFields.map((f) => r.values[f.id] ?? ''),
        ]
          .map(sanitizeCsvCell)
          .join(',')
      ),
    ];
    downloadTextFile(
      slugifyFilename(`${doc.title}-responses`, 'csv'),
      `\uFEFF${lines.join('\n')}`,
      'text/csv;charset=utf-8',
      {
        category: 'log_archive',
        sourceFeature: 'forms',
        docId: doc.id,
        docTitle: doc.title,
        docType: 'forms',
        recordCount: form.responses.length,
        summaryNote: `${form.responses.length} form responses (.csv)`,
      }
    );
  };

  const exportResponsesJson = () => {
    const payload = {
      schema: 'vz-forms-response-log/v3',
      exportedAt: new Date().toISOString(),
      documentId: doc.id,
      formTitle: doc.title,
      storageStrategy: 'append_only',
      fieldCount: form.fields.length,
      responseCount: form.responses.length,
      fields: form.fields.map((f) => ({ id: f.id, label: f.label, type: f.type })),
      responses: form.responses,
    };
    downloadTextFile(
      slugifyFilename(`${doc.title}-responses-log`, 'json'),
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8',
      {
        category: 'log_archive',
        sourceFeature: 'forms',
        docId: doc.id,
        docTitle: doc.title,
        docType: 'forms',
        recordCount: form.responses.length,
        summaryNote: `${form.responses.length} form responses (.json)`,
      }
    );
  };

  const exportResponsesOds = () => {
    const headers = [
      'Submitted At',
      'Respondent',
      ...(settings.quizMode ? ['Quiz Score', 'Result Segment'] : []),
      ...answerableFields.map((f) => f.label),
    ];
    const rows = form.responses.map((r) => [
      r.submittedAt,
      r.respondentEmail || r.respondent,
      ...(settings.quizMode
        ? [
            r.quizScore !== undefined ? `${r.quizScore}/${r.quizMaxScore ?? 0}` : '',
            r.resultSegmentName || '',
          ]
        : []),
      ...answerableFields.map((f) => r.values[f.id] ?? ''),
    ]);
    downloadRowsOds(`${doc.title}-responses`, headers, rows);
  };

  const topTabs: Array<{ id: FormTab; label: string }> = [
    { id: 'builder', label: t.builderTab },
    { id: 'style', label: lang === 'id' ? 'Gaya' : 'Style' },
    { id: 'settings', label: lang === 'id' ? 'Setelan' : 'Settings' },
    { id: 'preferences', label: lang === 'id' ? 'Preferensi' : 'Preferences' },
    { id: 'preview', label: t.previewTab },
    { id: 'responses', label: `${t.responsesTab} (${form.responses.length})` },
  ];

  const renderDropLine = (labelText: string) => (
    <div
      data-testid="form-drag-insertion-line"
      className="flex items-center gap-2 py-1.5 pointer-events-none select-none"
    >
      <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0" />
      <div className="flex-1 h-0.5 bg-blue-600 rounded-full" />
      <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 px-1.5">
        {labelText}
      </span>
      <div className="flex-1 h-0.5 bg-blue-600 rounded-full" />
      <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0" />
    </div>
  );

  return (
    <div className="flex flex-col h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden bg-[#FAFAFA] dark:bg-[#0B0D11]">
      {/* Unified Grouped Tabbed Ribbon (VZ Forms) */}
      <EditorRibbon
        lang={lang}
        testIdPrefix="forms-ribbon"
        defaultTabId="home"
        rightSlot={
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex flex-wrap items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#1C202B]">
              {topTabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`forms-tab-${item.id}`}
                  onClick={() => setTab(item.id)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    tab === item.id
                      ? 'bg-white dark:bg-[#262C3B] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              data-testid="forms-present-btn"
              onClick={() => setPresentModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-sky-600 text-white text-[11px] font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
            >
              <MonitorPlay className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Presentasi' : 'Present'}</span>
            </button>
          </div>
        }
        tabs={[
          {
            id: 'home',
            labelId: 'Beranda',
            labelEn: 'Home',
            content: (
              <>
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#1C202B] sm:hidden overflow-x-auto">
                  {topTabs.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id)}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        tab === item.id
                          ? 'bg-white dark:bg-[#262C3B] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  data-testid="forms-add-question-btn"
                  onClick={() => {
                    setTab('builder');
                    addFieldOfType('radio');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Tambah Pertanyaan' : 'Add Question'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTab('style')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Gaya & Tema' : 'Style'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTab('settings')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Setelan' : 'Settings'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTab('preferences')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Preferensi' : 'Preferences'}</span>
                </button>

                <select
                  aria-label="Form font family"
                  value={formTheme.fontFamily || 'Inter, system-ui, sans-serif'}
                  onChange={(e) => updateTheme({ fontFamily: e.target.value })}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs max-w-[140px]"
                >
                  {BUILTIN_DESK_FONTS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                  {customFonts.map((f) => (
                    <option key={f.id} value={f.familyName}>
                      {f.familyName}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Form text capitalization"
                  defaultValue=""
                  onChange={(e) => {
                    const mode = e.target.value as TextCaseMode;
                    if (mode) handleFormCaseTransform(mode);
                    e.target.value = '';
                  }}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs font-semibold"
                >
                  <option value="" disabled>
                    Aa
                  </option>
                  <option value="uppercase">UPPERCASE</option>
                  <option value="lowercase">lowercase</option>
                  <option value="titlecase">Title Case</option>
                  <option value="sentencecase">Sentence case</option>
                </select>

                <button
                  type="button"
                  onClick={() => setSpellModalOpen(true)}
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <SpellCheck className="w-3.5 h-3.5" />
                  <span>Hunspell ({formSpellIssues.length})</span>
                </button>
              </>
            ),
          },
          {
            id: 'questions',
            labelId: 'Pertanyaan & Tema',
            labelEn: 'Questions & Theme',
            content: (
              <>
                <button
                  type="button"
                  onClick={() => setTab('style')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Gaya Header/Footer/Latar' : 'Header/Footer/Bg Style'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTemplatesModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-500/20 cursor-pointer whitespace-nowrap"
                >
                  <LayoutTemplate className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
                </button>
                <button
                  type="button"
                  data-testid="forms-ribbon-add-media-gallery"
                  onClick={() => {
                    setTab('builder');
                    setAssetPickerTarget({ kind: 'new_image_block' });
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/80 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100 dark:hover:bg-indigo-500/20 cursor-pointer whitespace-nowrap"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? '+ Media dari Galeri Aset' : '+ Media from Asset Gallery'}</span>
                </button>
              </>
            ),
          },
          {
            id: 'responses',
            labelId: 'Respons & Analitik',
            labelEn: 'Responses & Analytics',
            content: (
              <>
                <button
                  type="button"
                  onClick={() => setTab('responses')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <span>
                    {t.responsesTab} ({form.responses.length})
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="forms-ribbon-individual-responses-btn"
                  onClick={() => {
                    setTab('responses');
                    setResponsesViewMode('individual');
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 cursor-pointer whitespace-nowrap"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Individual (1:1)' : 'Individual (1:1)'}</span>
                </button>
                <button
                  type="button"
                  data-testid="forms-ribbon-refresh-responses-btn"
                  disabled={refreshingResponses}
                  onClick={() => void handleRefreshResponses()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-500/20 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${refreshingResponses ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {refreshingResponses
                      ? lang === 'id'
                        ? 'Menyinkronkan...'
                        : 'Syncing...'
                      : lang === 'id'
                        ? 'Muat Ulang Respons'
                        : 'Refresh Responses'}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="forms-export-csv-btn"
                  onClick={exportResponsesCsv}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>.csv</span>
                </button>
                <button
                  type="button"
                  data-testid="forms-export-json-btn"
                  onClick={exportResponsesJson}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Log .json</span>
                </button>
                <button
                  type="button"
                  onClick={exportResponsesOds}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>.ods (LibreOffice)</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenResponsesInSheets}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-blue-500 cursor-pointer whitespace-nowrap"
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>{t.openInSheets}</span>
                </button>
              </>
            ),
          },
          {
            id: 'publish',
            labelId: 'Publikasi & Cetak',
            labelEn: 'Publish & Print',
            content: (
              <>
                <button
                  type="button"
                  disabled={activatingLink}
                  onClick={() => void copyFormSubdomainUrl()}
                  title={formSubdomainShareUrl}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono font-medium cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                    isPublicFormActive
                      ? 'border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300'
                      : 'border-amber-300 dark:border-amber-500/40 bg-amber-50/80 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {copiedFormLink ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {activatingLink
                      ? lang === 'id'
                        ? 'Mengaktifkan tautan...'
                        : 'Activating link...'
                      : copiedFormLink
                        ? lang === 'id'
                          ? 'Tautan Disalin!'
                          : 'Link Copied!'
                        : isPublicFormActive
                          ? 'forms.vz.gay/s/...'
                          : lang === 'id'
                            ? 'Aktifkan & Salin forms.vz.gay'
                            : 'Enable & Copy forms.vz.gay'}
                  </span>
                </button>
                {onShortenUrl && (
                  <button
                    type="button"
                    disabled={shorteningFormLink || activatingLink}
                    onClick={() => void shortenFormSubdomainUrl()}
                    data-testid="forms-ribbon-shortlink-btn"
                    title={formShortlinkUrl || 'Shortlink imy.li'}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    {copiedShortlink ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Link2 className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {shorteningFormLink
                        ? lang === 'id'
                          ? 'Membuat imy.li...'
                          : 'Creating imy.li...'
                        : copiedShortlink
                          ? formShortlinkReused
                            ? lang === 'id'
                              ? 'imy.li Sudah Ada & Disalin!'
                              : 'Existing imy.li Copied!'
                            : lang === 'id'
                              ? 'imy.li Disalin!'
                              : 'imy.li Copied!'
                          : 'Shortlink imy.li'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPresentModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <MonitorPlay className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Presentasi QR & Live' : 'QR Live Present'}</span>
                </button>
                <PrintExportButtons
                  doc={doc}
                  lang={lang}
                  onOpenPrintPreview={onOpenPrintPreview}
                />
              </>
            ),
          },
        ]}
      />

      {/* Red Wavy Auto-Spell Inline Error Bar */}
      <InlineSpellErrorBar
        enabled={spellCheckEnabled && !draggingFieldId}
        langCode={spellCheckLang}
        issues={formSpellIssues}
        uiLang={lang}
        onReplaceWord={handleReplaceFormSpellWord}
        onAddWordToDictionary={() => {}}
        onOpenSpellModal={() => setSpellModalOpen(true)}
      />

      {/* Main Content Workspace */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto touch-pan-y pb-24 sm:pb-8"
      >
        {tab === 'builder' && (
          <div className="max-w-3xl mx-auto p-4 sm:p-8 space-y-4">
            {/* Public Link Bar */}
            <div className="p-4 rounded-xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <div className="font-semibold text-blue-900 dark:text-blue-200">
                    {lang === 'id'
                      ? 'Tautan Responden Subdomain Khusus VZ Forms'
                      : 'Dedicated VZ Forms Subdomain Respondent Link'}
                  </div>
                  <div className="font-mono text-blue-700 dark:text-blue-300 truncate">
                    {formSubdomainShareUrl}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setTab('preview')}
                    className="px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/40 bg-white dark:bg-[#13161C] text-blue-700 dark:text-blue-300 font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Pratinjau' : 'Preview'}</span>
                  </button>
                  {onShortenUrl && (
                    <button
                      type="button"
                      disabled={shorteningFormLink || activatingLink}
                      onClick={() => void shortenFormSubdomainUrl()}
                      data-testid="forms-builder-shortlink-btn"
                      className="px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-100 dark:hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-200 font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {copiedShortlink ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Link2 className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {shorteningFormLink
                          ? lang === 'id'
                            ? 'Membuat...'
                            : 'Shortening...'
                          : copiedShortlink
                            ? formShortlinkReused
                              ? lang === 'id'
                                ? 'Sudah Ada · Disalin!'
                                : 'Reused · Copied!'
                              : lang === 'id'
                                ? 'imy.li Disalin!'
                                : 'imy.li Copied!'
                            : 'Shortlink imy.li'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={copyFormSubdomainUrl}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Salin Tautan' : 'Copy Link'}</span>
                  </button>
                </div>
              </div>
              {formShortlinkUrl && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/90 dark:bg-[#13161C] border border-indigo-200 dark:border-indigo-500/30">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 shrink-0">
                      imy.li:
                    </span>
                    <span className="font-mono text-xs text-slate-800 dark:text-slate-100 truncate">
                      {formShortlinkUrl}
                    </span>
                    {formShortlinkReused && (
                      <span className="text-[11px] text-emerald-700 dark:text-emerald-400 shrink-0">
                        · {lang === 'id' ? 'tautan sudah ada' : 'existing link reused'}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void copyTextToClipboard(formShortlinkUrl);
                      setCopiedShortlink(true);
                      window.setTimeout(() => setCopiedShortlink(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-medium cursor-pointer shrink-0"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{lang === 'id' ? 'Salin' : 'Copy'}</span>
                  </button>
                </div>
              )}
              {shortlinkError && (
                <div className="text-[11px] text-rose-600 dark:text-rose-400">{shortlinkError}</div>
              )}
            </div>

            {/* Active Mode Quick Status Line (Zero-Pill Clean Typography) */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  {lang === 'id' ? 'Tampilan:' : 'Layout:'}{' '}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {settings.visualizationMode === 'chat_bubble'
                      ? 'Bubble Chat'
                      : settings.visualizationMode === 'one_by_one'
                        ? '1:1 Typeform'
                        : settings.visualizationMode === 'paged'
                          ? lang === 'id'
                            ? 'Multi-Halaman'
                            : 'Multi-Page'
                          : lang === 'id'
                            ? 'Satu Halaman'
                            : 'One Page'}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  {lang === 'id' ? 'Auto-Save Draf:' : 'Auto-Save Draft:'}{' '}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {settings.allowSaveDraft
                      ? lang === 'id'
                        ? 'Aktif'
                        : 'On'
                      : lang === 'id'
                        ? 'Nonaktif'
                        : 'Off'}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  {lang === 'id' ? 'Email:' : 'Email:'}{' '}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {settings.collectEmail
                      ? lang === 'id'
                        ? 'Dikumpulkan'
                        : 'Collected'
                      : lang === 'id'
                        ? 'Anonim (Tersembunyi)'
                        : 'Hidden'}
                  </strong>
                </span>
                {settings.quizMode && (
                  <>
                    <span>·</span>
                    <span className="text-amber-700 dark:text-amber-400 font-semibold inline-flex items-center gap-1">
                      <Award className="w-3.5 h-3.5" />
                      {lang === 'id' ? 'Mode Kuis Aktif' : 'Quiz Mode ON'}
                    </span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setTab('settings')}
                className="text-blue-600 dark:text-blue-400 font-semibold hover:underline cursor-pointer"
              >
                {lang === 'id' ? 'Ubah Setelan' : 'Edit Settings'}
              </button>
            </div>

            {/* Form Description Card */}
            <div className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3">
              <UniversalRichTextField
                lang={lang}
                label={lang === 'id' ? 'Deskripsi Formulir' : 'Form Description'}
                value={form.description}
                onChange={(nextVal) => onChangeForm({ ...form, description: nextVal })}
                rows={3}
                showFormatBar="collapsible"
                enablePreviewToggle
                compactPreview
              />
            </div>

            {/* Question Cards List with Smooth Gap Insertion Line (`__________________`) */}
            {form.fields.length === 0 ? (
              <div className="p-6 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-4">
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {lang === 'id' ? 'Mulai cepat dengan jenis pertanyaan' : 'Quick start with a question type'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'id'
                      ? 'Pilih salah satu tipe pertanyaan di bawah untuk mulai menyusun formulir kosong Anda.'
                      : 'Choose a question type below to start building your blank form.'}
                  </p>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {QUICK_ADD_TYPES.map((q) => (
                    <button
                      key={q.type}
                      type="button"
                      onClick={() => addFieldOfType(q.type)}
                      className="flex items-center gap-2 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer text-left transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span className="truncate">{lang === 'id' ? q.labelId : q.labelEn}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {form.fields.map((field, index) => {
                  const isDragging = draggingFieldId === field.id;
                  const showBeforeLine =
                    dropIndicator?.targetId === field.id &&
                    dropIndicator.position === 'before' &&
                    draggingFieldId !== field.id;
                  const showAfterLine =
                    dropIndicator?.targetId === field.id &&
                    dropIndicator.position === 'after' &&
                    draggingFieldId !== field.id;
                  const answerable = isAnswerableFormField(field);
                  const hasOptions = ['radio', 'select', 'checkbox', 'ranking', 'yesno'].includes(
                    field.type
                  );
                  const hasScale = ['linear_scale', 'rating', 'nps'].includes(field.type);
                  const hasGrid = ['mc_grid', 'checkbox_grid'].includes(field.type);
                  const supportsRegex = [
                    'text',
                    'textarea',
                    'email',
                    'phone',
                    'url',
                    'number',
                    'integer',
                  ].includes(field.type);

                  return (
                    <div key={field.id} className="relative">
                      {showBeforeLine &&
                        renderDropLine(
                          lang === 'id' ? 'Sisipkan di atas' : 'Insert above'
                        )}

                      <div
                        data-testid={`form-field-card-${index}`}
                        data-field-id={field.id}
                        draggable
                        onDragStart={(e) => {
                          const targetEl = e.target as HTMLElement | null;
                          if (
                            targetEl &&
                            targetEl.closest('input, textarea, select, button, [contenteditable="true"]')
                          ) {
                            e.preventDefault();
                            return;
                          }
                          setDraggingFieldId(field.id);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', field.id);
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';

                          // Gentle auto-scroll when dragging near top or bottom of scroll viewport
                          const scroller = scrollContainerRef.current;
                          if (scroller) {
                            const sRect = scroller.getBoundingClientRect();
                            if (e.clientY - sRect.top < 72) {
                              scroller.scrollTop -= 14;
                            } else if (sRect.bottom - e.clientY < 72) {
                              scroller.scrollTop += 14;
                            }
                          }

                          if (draggingFieldId === field.id) {
                            if (dropIndicator) setDropIndicator(null);
                            return;
                          }
                          const rect = e.currentTarget.getBoundingClientRect();
                          const pos: 'before' | 'after' =
                            e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                          if (
                            dropIndicator?.targetId !== field.id ||
                            dropIndicator?.position !== pos
                          ) {
                            setDropIndicator({ targetId: field.id, position: pos });
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const sourceId =
                            e.dataTransfer.getData('text/plain') || draggingFieldId || '';
                          const rect = e.currentTarget.getBoundingClientRect();
                          const pos: 'before' | 'after' =
                            dropIndicator?.targetId === field.id
                              ? dropIndicator.position
                              : e.clientY < rect.top + rect.height / 2
                                ? 'before'
                                : 'after';
                          if (sourceId && sourceId !== field.id) {
                            handleReorderFieldDrop(sourceId, field.id, pos);
                          } else {
                            setDraggingFieldId(null);
                            setDropIndicator(null);
                          }
                        }}
                        onDragEnd={() => {
                          setDraggingFieldId(null);
                          setDropIndicator(null);
                        }}
                        className={`p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3 transition-opacity ${
                          isDragging ? 'opacity-45 border-dashed border-blue-500' : ''
                        } ${field.type === 'page_break' ? 'bg-slate-50/90 dark:bg-[#10141D]' : ''}`}
                      >
                        {/* Card Top Controls */}
                        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                          <span
                            data-testid={`form-field-drag-handle-${index}`}
                            title={
                              lang === 'id'
                                ? 'Seret untuk memindahkan ke sela atas/bawah'
                                : 'Drag to reorder between questions'
                            }
                            aria-label={
                              lang === 'id'
                                ? `Seret pertanyaan ${index + 1}`
                                : `Drag question ${index + 1}`
                            }
                            className="p-1 -ml-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-grab active:cursor-grabbing shrink-0"
                          >
                            <GripVertical className="w-4 h-4" />
                          </span>

                          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] overflow-hidden shrink-0">
                            <button
                              type="button"
                              data-testid={`form-field-move-up-${index}`}
                              disabled={index === 0}
                              onClick={() => handleMoveField(index, -1)}
                              aria-label={`Move question ${index + 1} up`}
                              className="px-1.5 py-1 text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-500/20 hover:text-blue-600 disabled:opacity-30 cursor-pointer"
                            >
                              <ChevronUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              data-testid={`form-field-move-down-${index}`}
                              disabled={index === form.fields.length - 1}
                              onClick={() => handleMoveField(index, 1)}
                              aria-label={`Move question ${index + 1} down`}
                              className="px-1.5 py-1 border-l border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-500/20 hover:text-blue-600 disabled:opacity-30 cursor-pointer"
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <span className="font-mono text-xs text-slate-400 tabular-nums">
                            {String(index + 1).padStart(2, '0')}
                          </span>

                          <input
                            type="text"
                            aria-label={`Field ${index + 1} label`}
                            value={field.label}
                            onChange={(e) => updateField(field.id, { label: e.target.value })}
                            className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                          />

                          <select
                            aria-label={`Field ${index + 1} type`}
                            value={field.type}
                            onChange={(e) => {
                              const nextType = e.target.value as FormFieldType;
                              const patch: Partial<FormField> = { type: nextType };
                              if (
                                ['radio', 'select', 'checkbox', 'ranking'].includes(nextType) &&
                                !field.options?.length
                              ) {
                                patch.options =
                                  lang === 'id' ? ['Opsi 1', 'Opsi 2'] : ['Option 1', 'Option 2'];
                              } else if (nextType === 'yesno') {
                                patch.options = lang === 'id' ? ['Ya', 'Tidak'] : ['Yes', 'No'];
                              } else if (nextType === 'linear_scale') {
                                patch.scaleMin = field.scaleMin ?? 1;
                                patch.scaleMax = field.scaleMax ?? 5;
                              } else if (nextType === 'nps') {
                                patch.scaleMin = 0;
                                patch.scaleMax = 10;
                              } else if (
                                (nextType === 'mc_grid' || nextType === 'checkbox_grid') &&
                                !field.gridRows?.length
                              ) {
                                patch.gridRows = ['Baris 1', 'Baris 2'];
                                patch.gridCols = ['Kurang', 'Cukup', 'Baik'];
                              }
                              updateField(field.id, patch);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-800 dark:text-slate-200 max-w-[210px]"
                          >
                            {FIELD_GROUPS.map((grp) => (
                              <optgroup
                                key={grp.category}
                                label={lang === 'id' ? grp.labelId : grp.labelEn}
                              >
                                {FORM_FIELD_CATALOG.filter((c) => c.category === grp.category).map(
                                  (c) => (
                                    <option key={c.type} value={c.type}>
                                      {lang === 'id' ? c.labelId : c.labelEn}
                                    </option>
                                  )
                                )}
                              </optgroup>
                            ))}
                          </select>
                        </div>

                        {/* Optional Per-Question Description */}
                        {(field.showDescription || field.type === 'section_text') && (
                          <input
                            type="text"
                            value={field.description || ''}
                            onChange={(e) => updateField(field.id, { description: e.target.value })}
                            placeholder={
                              lang === 'id'
                                ? 'Tambahkan keterangan atau petunjuk singkat untuk pertanyaan ini...'
                                : 'Add optional helper description or instructions...'
                            }
                            className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs text-slate-600 dark:text-slate-300"
                          />
                        )}

                        {/* Options Editor (radio, select, checkbox, ranking, yesno) */}
                        {hasOptions && (
                          <div className="space-y-2">
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {lang === 'id'
                                ? 'Daftar Opsi (pisahkan dengan koma)'
                                : 'Options (comma-separated)'}
                            </label>
                            <input
                              type="text"
                              value={(field.options ?? []).join(', ')}
                              onChange={(e) =>
                                updateField(field.id, {
                                  options: e.target.value
                                    .split(',')
                                    .map((s) => s.trim())
                                    .filter(Boolean),
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs text-slate-800 dark:text-slate-200"
                            />
                            {(field.type === 'radio' || field.type === 'checkbox') && (
                              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(field.allowOtherOption)}
                                  onChange={(e) =>
                                    updateField(field.id, { allowOtherOption: e.target.checked })
                                  }
                                  className="rounded border-slate-300 text-blue-600"
                                />
                                <span>
                                  {lang === 'id'
                                    ? 'Tambahkan opsi "Lainnya..." (input bebas)'
                                    : 'Add "Other..." free-text option'}
                                </span>
                              </label>
                            )}
                          </div>
                        )}

                        {/* Scale Settings (linear_scale, rating, nps) */}
                        {hasScale && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                            <input
                              type="number"
                              min={0}
                              max={5}
                              value={field.scaleMin ?? (field.type === 'nps' ? 0 : 1)}
                              onChange={(e) =>
                                updateField(field.id, { scaleMin: Number(e.target.value) })
                              }
                              placeholder="Min"
                              className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] tabular-nums"
                            />
                            <input
                              type="number"
                              min={2}
                              max={10}
                              value={field.scaleMax ?? (field.type === 'nps' ? 10 : 5)}
                              onChange={(e) =>
                                updateField(field.id, {
                                  scaleMax: Math.max(2, Math.min(10, Number(e.target.value) || 5)),
                                })
                              }
                              placeholder="Max"
                              className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] tabular-nums"
                            />
                            <input
                              type="text"
                              value={field.scaleMinLabel || ''}
                              onChange={(e) =>
                                updateField(field.id, { scaleMinLabel: e.target.value })
                              }
                              placeholder={lang === 'id' ? 'Label kiri (opsional)' : 'Left label'}
                              className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                            />
                            <input
                              type="text"
                              value={field.scaleMaxLabel || ''}
                              onChange={(e) =>
                                updateField(field.id, { scaleMaxLabel: e.target.value })
                              }
                              placeholder={lang === 'id' ? 'Label kanan (opsional)' : 'Right label'}
                              className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                            />
                          </div>
                        )}

                        {/* Grid / Likert Rows & Columns */}
                        {hasGrid && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                            <div className="space-y-1">
                              <label className="text-[11px] font-medium text-slate-500">
                                {lang === 'id'
                                  ? 'Baris Pernyataan (pisahkan koma)'
                                  : 'Rows (comma-separated)'}
                              </label>
                              <input
                                type="text"
                                value={(field.gridRows ?? []).join(', ')}
                                onChange={(e) =>
                                  updateField(field.id, {
                                    gridRows: e.target.value
                                      .split(',')
                                      .map((s) => s.trim())
                                      .filter(Boolean),
                                  })
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-[11px] font-medium text-slate-500">
                                {lang === 'id'
                                  ? 'Kolom Pilihan (pisahkan koma)'
                                  : 'Columns (comma-separated)'}
                              </label>
                              <input
                                type="text"
                                value={(field.gridCols ?? []).join(', ')}
                                onChange={(e) =>
                                  updateField(field.id, {
                                    gridCols: e.target.value
                                      .split(',')
                                      .map((s) => s.trim())
                                      .filter(Boolean),
                                  })
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                              />
                            </div>
                          </div>
                        )}

                        {/* Image Block Editor */}
                        {field.type === 'image' && (
                          <div className="space-y-2.5 rounded-xl border border-slate-200 dark:border-[#232732] bg-slate-50/70 dark:bg-[#0F131A] p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5">
                                <ImageIcon className="w-3.5 h-3.5 text-blue-600" />
                                <span>
                                  {lang === 'id'
                                    ? 'Sumber Gambar Blok Formulir'
                                    : 'Form Block Image Source'}
                                </span>
                              </span>
                              <button
                                type="button"
                                data-testid={`form-field-pick-asset-above-${index}`}
                                onClick={() =>
                                  setAssetPickerTarget({ kind: 'field_image', fieldId: field.id })
                                }
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                              >
                                <FolderOpen className="w-3.5 h-3.5" />
                                <span>{lang === 'id' ? 'Pilih dari /assets' : 'Pick from /assets'}</span>
                              </button>
                            </div>
                            <input
                              type="url"
                              value={field.imageUrl || ''}
                              onChange={(e) => updateField(field.id, { imageUrl: e.target.value })}
                              placeholder="https://..."
                              className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
                            />
                            {field.imageUrl && isSafeFormMediaHref(field.imageUrl) && (
                              <div className="pt-1 flex items-center justify-between gap-3">
                                <img
                                  src={field.imageUrl}
                                  alt={field.label}
                                  className="max-h-36 rounded-lg border border-slate-200 dark:border-[#232732] object-contain bg-white p-1"
                                />
                                <button
                                  type="button"
                                  onClick={() => updateField(field.id, { imageUrl: '' })}
                                  className="text-xs text-rose-600 hover:underline cursor-pointer"
                                >
                                  {lang === 'id' ? 'Hapus Gambar' : 'Clear'}
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Anonymous File Upload Config */}
                        {field.type === 'file' && (
                          <div className="space-y-2 text-xs">
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="text"
                                value={(
                                  field.allowedFileExts || ['.pdf', '.png', '.jpg', '.docx']
                                ).join(', ')}
                                onChange={(e) =>
                                  updateField(field.id, {
                                    allowedFileExts: e.target.value
                                      .split(',')
                                      .map((s) => s.trim())
                                      .filter(Boolean),
                                  })
                                }
                                placeholder="Ekstensi: .pdf, .png, .jpg"
                                className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono"
                              />
                              <input
                                type="number"
                                min={1}
                                max={5}
                                value={field.maxFileSizeMb || 5}
                                onChange={(e) =>
                                  updateField(field.id, {
                                    maxFileSizeMb: Math.min(5, Math.max(1, Number(e.target.value) || 5)),
                                  })
                                }
                                placeholder="Maks MB (≤5)"
                                className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono"
                              />
                            </div>
                            <p className="text-[11px] text-slate-500">
                              {lang === 'id'
                                ? 'Responden anonim dapat mengunggah berkas tanpa login; file tersemat langsung di respons dan dapat diunduh di tab Respons (tidak masuk ke /assets).'
                                : 'Anonymous respondents can upload files without login; files stay embedded in responses (never added to /assets).'}
                            </p>
                          </div>
                        )}

                        {/* Regex Validation */}
                        {supportsRegex && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                            <select
                              value={field.regexPreset || 'none'}
                              onChange={(e) =>
                                updateField(field.id, {
                                  regexPreset: e.target.value as FormRegexPreset,
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                            >
                              <option value="none">Validasi Regex: Tanpa</option>
                              <option value="email">Preset: Email Valid</option>
                              <option value="phone_id">Preset: Nomor HP (+62/08)</option>
                              <option value="url">Preset: URL (https://)</option>
                              <option value="alphanumeric">Preset: Alfanumerik</option>
                              <option value="numeric">Preset: Angka Murni</option>
                              <option value="custom">Regex Kustom...</option>
                            </select>
                            {field.regexPreset === 'custom' && (
                              <input
                                type="text"
                                value={field.regexPattern || ''}
                                onChange={(e) =>
                                  updateField(field.id, { regexPattern: e.target.value })
                                }
                                placeholder="Pola Regex..."
                                className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono"
                              />
                            )}
                            {field.regexPreset && field.regexPreset !== 'none' && (
                              <input
                                type="text"
                                value={field.regexErrorMessage || ''}
                                onChange={(e) =>
                                  updateField(field.id, { regexErrorMessage: e.target.value })
                                }
                                placeholder="Pesan galat kustom..."
                                className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                              />
                            )}
                          </div>
                        )}

                        {/* Quiz Mode Answer Key & Points Editor */}
                        {settings.quizMode && answerable && (
                          <div className="rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/50 p-3 space-y-2 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-amber-900 dark:text-amber-300 inline-flex items-center gap-1.5">
                                <Award className="w-3.5 h-3.5" />
                                {lang === 'id' ? 'Kunci Jawaban & Poin Kuis' : 'Quiz Answer Key & Points'}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <span className="text-[11px] text-amber-800 dark:text-amber-300">
                                  {lang === 'id' ? 'Poin:' : 'Pts:'}
                                </span>
                                <input
                                  type="number"
                                  min={0}
                                  max={1000}
                                  value={field.points ?? preferences.defaultQuizPoints}
                                  onChange={(e) =>
                                    updateField(field.id, {
                                      points: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                  className="w-16 px-2 py-1 rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-[#0B0D11] tabular-nums font-semibold"
                                />
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {['radio', 'select', 'yesno'].includes(field.type) &&
                              (field.options?.length || 0) > 0 ? (
                                <select
                                  value={field.correctAnswer || ''}
                                  onChange={(e) =>
                                    updateField(field.id, { correctAnswer: e.target.value })
                                  }
                                  className="px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-[#0B0D11]"
                                >
                                  <option value="">
                                    {lang === 'id'
                                      ? '-- Pilih kunci jawaban benar --'
                                      : '-- Select correct answer --'}
                                  </option>
                                  {(field.options || []).map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  type="text"
                                  value={field.correctAnswer || ''}
                                  onChange={(e) =>
                                    updateField(field.id, { correctAnswer: e.target.value })
                                  }
                                  placeholder={
                                    field.type === 'checkbox'
                                      ? lang === 'id'
                                        ? 'Kunci jawaban (pisahkan koma)'
                                        : 'Correct answers (comma-separated)'
                                      : lang === 'id'
                                        ? 'Kunci jawaban benar...'
                                        : 'Correct answer...'
                                  }
                                  className="px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-[#0B0D11]"
                                />
                              )}
                              <input
                                type="text"
                                value={field.answerFeedback || ''}
                                onChange={(e) =>
                                  updateField(field.id, { answerFeedback: e.target.value })
                                }
                                placeholder={
                                  lang === 'id'
                                    ? 'Penjelasan / umpan balik otomatis (opsional)'
                                    : 'Auto answer feedback (optional)'
                                }
                                className="px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-[#0B0D11]"
                              />
                            </div>
                          </div>
                        )}

                        {/* Card Footer Actions */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-[#1E232D]">
                          <div className="flex items-center gap-4">
                            {answerable && (
                              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={field.required}
                                  onChange={(e) =>
                                    updateField(field.id, { required: e.target.checked })
                                  }
                                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                                />
                                <span>{t.requiredLabel}</span>
                              </label>
                            )}

                            {answerable && (
                              <label
                                title={
                                  settings.allowSaveDraft
                                    ? lang === 'id'
                                      ? 'Simpan otomatis draf jawaban untuk pertanyaan ini'
                                      : 'Auto-save respondent draft for this question'
                                    : lang === 'id'
                                      ? 'Aktifkan Auto-Save di tab Setelan terlebih dahulu'
                                      : 'Enable Auto-Save in Settings tab first'
                                }
                                className={`inline-flex items-center gap-2 text-xs ${
                                  settings.allowSaveDraft
                                    ? 'text-slate-600 dark:text-slate-300 cursor-pointer'
                                    : 'text-slate-400 dark:text-slate-500 cursor-not-allowed'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  data-testid={`field-autosave-toggle-${field.id}`}
                                  disabled={!settings.allowSaveDraft}
                                  checked={settings.allowSaveDraft && field.allowAutoSave !== false}
                                  onChange={(e) =>
                                    updateField(field.id, { allowAutoSave: e.target.checked })
                                  }
                                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-600 disabled:opacity-50"
                                />
                                <span>{lang === 'id' ? 'Auto-simpan' : 'Auto-save'}</span>
                              </label>
                            )}

                            {field.type !== 'section_text' && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateField(field.id, {
                                    showDescription: !field.showDescription,
                                  })
                                }
                                className={`inline-flex items-center gap-1 text-xs font-medium cursor-pointer ${
                                  field.showDescription
                                    ? 'text-blue-600 dark:text-blue-400'
                                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                                }`}
                              >
                                <MessageSquareText className="w-3.5 h-3.5" />
                                <span>
                                  {field.showDescription
                                    ? lang === 'id'
                                      ? 'Sembunyikan Deskripsi'
                                      : 'Hide Description'
                                    : lang === 'id'
                                      ? '+ Deskripsi'
                                      : '+ Description'}
                                </span>
                              </button>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => removeField(field.id)}
                            aria-label={`Remove ${field.label}`}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {showAfterLine &&
                        renderDropLine(
                          lang === 'id' ? 'Sisipkan di bawah' : 'Insert below'
                        )}
                    </div>
                  );
                })}

                {/* Quick Add Strip below questions */}
                <div className="pt-2 flex flex-wrap items-center gap-2">
                  {QUICK_ADD_TYPES.map((q) => (
                    <button
                      key={q.type}
                      type="button"
                      onClick={() => addFieldOfType(q.type)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      <Plus className="w-3 h-3 text-blue-600" />
                      <span>{lang === 'id' ? q.labelId : q.labelEn}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'style' && (
          <FormStylePanel
            form={form}
            lang={lang}
            onUpdateTheme={updateTheme}
            onUpdateSettings={updateSettings}
          />
        )}

        {tab === 'settings' && (
          <FormSettingsPanel
            form={form}
            publicUrl={formSubdomainShareUrl}
            lang={lang}
            onUpdateSettings={updateSettings}
            onUpdateSubmitLabel={(submitLabel) => onChangeForm({ ...form, submitLabel })}
          />
        )}

        {tab === 'preferences' && (
          <FormPreferencesPanel
            form={form}
            accountPreferences={accountPreferences}
            syncState={prefsSyncState}
            lang={lang}
            onUpdatePreferences={updatePreferences}
            onApplyDefaultsToCurrentForm={applyPreferencesToCurrentForm}
          />
        )}

        {tab === 'preview' && (
          <FormRespondentView
            docId={doc.id}
            title={doc.title}
            form={form}
            lang={lang}
            publicUrl={formSubdomainShareUrl}
            isPreview
            isAuthenticated
            isPubliclyPublished={isPublicFormActive}
            onSubmit={handlePreviewSubmitPayload}
          />
        )}

        {tab === 'responses' && (
          <div className="max-w-6xl mx-auto p-4 sm:p-8 space-y-4">
            {/* Responses Header Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#1C202B]">
                <button
                  type="button"
                  data-testid="forms-responses-mode-table"
                  onClick={() => setResponsesViewMode('table')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                    responsesViewMode === 'table'
                      ? 'bg-white dark:bg-[#262C3B] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <ListChecks className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Tabel Respons' : 'Responses Table'}</span>
                </button>
                <button
                  type="button"
                  data-testid="forms-responses-mode-summary"
                  onClick={() => setResponsesViewMode('summary')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                    responsesViewMode === 'summary'
                      ? 'bg-white dark:bg-[#262C3B] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Ringkasan Grafik' : 'Summary Charts'}</span>
                </button>
                <button
                  type="button"
                  data-testid="forms-responses-mode-individual"
                  onClick={() => setResponsesViewMode('individual')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                    responsesViewMode === 'individual'
                      ? 'bg-white dark:bg-[#262C3B] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Individual' : 'Individual'}</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {lastResponsesSyncedAt && (
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {lang === 'id' ? 'Sinkron' : 'Synced'} {lastResponsesSyncedAt}
                  </span>
                )}
                <button
                  type="button"
                  data-testid="forms-refresh-responses-btn"
                  disabled={refreshingResponses}
                  onClick={() => void handleRefreshResponses()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 hover:bg-blue-100 dark:hover:bg-blue-500/20 text-blue-700 dark:text-blue-300 text-xs font-semibold disabled:opacity-60 cursor-pointer whitespace-nowrap transition-colors"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${refreshingResponses ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {refreshingResponses
                      ? lang === 'id'
                        ? 'Menyinkronkan...'
                        : 'Syncing...'
                      : lang === 'id'
                        ? 'Muat Ulang Respons'
                        : 'Refresh Responses'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={exportResponsesCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>.csv</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenResponsesInSheets}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>{t.openInSheets}</span>
                </button>
              </div>
            </div>

            {form.responses.length === 0 ? (
              <div className="p-8 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-center space-y-3">
                <div className="text-sm text-slate-600 dark:text-slate-300">{t.noResponses}</div>
                <button
                  type="button"
                  data-testid="forms-empty-refresh-responses-btn"
                  disabled={refreshingResponses}
                  onClick={() => void handleRefreshResponses()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#191E28] hover:bg-slate-100 dark:hover:bg-[#222836] text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-60 cursor-pointer transition-colors"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${refreshingResponses ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {refreshingResponses
                      ? lang === 'id'
                        ? 'Memeriksa server...'
                        : 'Checking server...'
                      : lang === 'id'
                        ? 'Muat Ulang Respons dari Server'
                        : 'Reload Responses from Server'}
                  </span>
                </button>
              </div>
            ) : responsesViewMode === 'individual' ? (
              <FormIndividualResponseView
                title={doc.title}
                form={form}
                lang={lang}
                selectedIndex={selectedResponseIndex}
                onSelectIndex={setSelectedResponseIndex}
                onPrintSingleResponse={handlePrintSingleResponse}
                onDeleteSingleResponse={handleDeleteSingleResponse}
                onDownloadAttachment={downloadEmbeddedAttachment}
              />
            ) : responsesViewMode === 'summary' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {responseAnalytics.map((stat) => (
                  <div
                    key={stat.fieldId}
                    className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                        {stat.label}
                      </h4>
                      <span className="text-xs text-slate-500 tabular-nums shrink-0">
                        {stat.answeredCount} {lang === 'id' ? 'jawaban' : 'answers'}
                      </span>
                    </div>
                    {stat.averageNumeric !== undefined && (
                      <div className="text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                        {lang === 'id' ? 'Rata-rata:' : 'Average:'} {stat.averageNumeric}
                      </div>
                    )}
                    {stat.optionCounts.length > 0 ? (
                      <div className="space-y-2">
                        {stat.optionCounts.map((o) => (
                          <div key={o.label} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-slate-700 dark:text-slate-300 truncate pr-2">
                                {o.label}
                              </span>
                              <span className="font-semibold tabular-nums text-slate-500 shrink-0">
                                {o.count} ({o.percent}%)
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${o.percent}%`,
                                  backgroundColor: formTheme.accentColor,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {stat.recentTexts.map((txt, idx) => (
                          <div
                            key={`${idx}_${txt.slice(0, 10)}`}
                            className="text-xs px-2.5 py-1.5 rounded bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300"
                          >
                            {txt}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-[#191E28] border-b border-slate-200 dark:border-[#232732]">
                      <th className="px-3 py-3 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap w-12">
                        #
                      </th>
                      <th className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {lang === 'id' ? 'Waktu' : 'Time'}
                      </th>
                      <th className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {lang === 'id' ? 'Responden' : 'Respondent'}
                      </th>
                      {settings.quizMode && (
                        <th className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                          {lang === 'id' ? 'Skor Kuis' : 'Quiz Score'}
                        </th>
                      )}
                      {answerableFields.map((f) => (
                        <th
                          key={f.id}
                          className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
                        >
                          {f.label}
                        </th>
                      ))}
                      <th className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap text-right">
                        {lang === 'id' ? 'Aksi' : 'Actions'}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {form.responses.map((resp, rowIdx) => (
                      <tr
                        key={resp.id}
                        data-testid={`forms-response-table-row-${resp.id}`}
                        onClick={() => {
                          setSelectedResponseIndex(rowIdx);
                          setResponsesViewMode('individual');
                        }}
                        title={
                          lang === 'id'
                            ? 'Klik untuk membuka tampilan Individual (1:1)'
                            : 'Click to open Individual (1:1) view'
                        }
                        className="border-b border-slate-100 dark:border-[#1E232D] last:border-b-0 hover:bg-blue-50/40 dark:hover:bg-[#181C25] cursor-pointer transition-colors"
                      >
                        <td className="px-3 py-3 font-mono text-xs font-bold tabular-nums text-blue-600 dark:text-blue-400 whitespace-nowrap">
                          #{rowIdx + 1}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                          {new Date(resp.submittedAt).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                          {resp.respondentEmail || resp.respondent}
                        </td>
                        {settings.quizMode && (
                          <td className="px-4 py-3 whitespace-nowrap">
                            {resp.quizScore !== undefined ? (
                              <div className="space-y-0.5">
                                <div className="font-bold tabular-nums text-slate-900 dark:text-white">
                                  {resp.quizScore} / {resp.quizMaxScore ?? 0}
                                </div>
                                {resp.resultSegmentName && (
                                  <div className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                                    {resp.resultSegmentName}
                                  </div>
                                )}
                              </div>
                            ) : (
                              '—'
                            )}
                          </td>
                        )}
                        {answerableFields.map((f) => {
                          const att = resp.attachments?.[f.id];
                          return (
                            <td
                              key={f.id}
                              className="px-4 py-3 text-slate-700 dark:text-slate-300 max-w-xs"
                            >
                              {att ? (
                                <button
                                  type="button"
                                  data-testid={`download-response-attachment-${resp.id}-${f.id}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    downloadEmbeddedAttachment(att);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-semibold hover:bg-blue-100 cursor-pointer"
                                >
                                  <Paperclip className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate max-w-[160px]">{att.fileName}</span>
                                  <Download className="w-3 h-3 shrink-0" />
                                </button>
                              ) : (
                                <span className="block truncate">{resp.values[f.id] || '—'}</span>
                              )}
                            </td>
                          );
                        })}
                        <td
                          className="px-4 py-3 whitespace-nowrap text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              data-testid={`forms-response-row-open-individual-${resp.id}`}
                              onClick={() => {
                                setSelectedResponseIndex(rowIdx);
                                setResponsesViewMode('individual');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#191E28] hover:bg-slate-100 dark:hover:bg-[#222836] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              <User className="w-3 h-3" />
                              <span>1:1</span>
                            </button>
                            <button
                              type="button"
                              data-testid={`forms-response-row-print-${resp.id}`}
                              onClick={() => handlePrintSingleResponse(resp)}
                              title={lang === 'id' ? 'Cetak Satuan' : 'Print Response'}
                              className="inline-flex items-center justify-center p-1.5 rounded-md border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:bg-slate-100 dark:hover:bg-[#1C202B] text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      <EditorTextStatusBar
        doc={doc}
        lang={lang}
        contextLabel={`${form.fields.length} ${lang === 'id' ? 'pertanyaan' : 'fields'} · ${form.responses.length} ${lang === 'id' ? 'respons' : 'responses'}`}
        spellCheckEnabled={spellCheckEnabled}
        spellCheckLang={spellCheckLang}
        spellIssueCount={formSpellIssues.length}
        onToggleSpellCheck={() => setSpellCheckEnabled((v) => !v)}
        onChangeSpellCheckLang={setSpellCheckLang}
        onOpenManualSpellCheck={() => setSpellModalOpen(true)}
      />

      <HunspellSpellCheckModal
        open={spellModalOpen}
        lang={lang}
        spellLang={spellCheckLang}
        issues={formSpellIssues}
        onChangeSpellLang={setSpellCheckLang}
        onReplaceWord={handleReplaceFormSpellWord}
        onDictionaryChanged={() => {}}
        onClose={() => setSpellModalOpen(false)}
      />

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="forms"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={(tpl) => {
          if (tpl.payload.formData) {
            onChangeForm({
              ...tpl.payload.formData,
              responses: form.responses,
            });
          }
        }}
      />

      <CustomFontManagerModal
        open={assetPickerTarget !== null}
        onClose={() => setAssetPickerTarget(null)}
        lang={lang}
        initialSubTab="assets"
        onSelectAsset={handleSelectAssetFromGallery}
        onSelectFont={(fontFamilyName) => {
          updateTheme({ fontFamily: fontFamilyName });
          setAssetPickerTarget(null);
        }}
      />

      {presentModalOpen && (
        <FormPresentModal
          title={doc.title}
          form={form}
          publicUrl={formSubdomainShareUrl}
          lang={lang}
          onClose={() => setPresentModalOpen(false)}
        />
      )}

      {localPrintPreviewOverrides !== null && (
        <PrintPreviewModal
          open
          doc={doc}
          lang={lang}
          initialOverrides={localPrintPreviewOverrides}
          onClose={() => setLocalPrintPreviewOverrides(null)}
        />
      )}
    </div>
  );
}
