import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileSpreadsheet,
  FolderOpen,
  GripVertical,
  Image as ImageIcon,
  LayoutTemplate,
  Link2,
  Palette,
  Plus,
  SpellCheck,
  Table2,
  Trash2,
} from 'lucide-react';
import { DESK_COPY } from '../../data/i18n';
import type {
  DeskDocument,
  FormDataModel,
  FormField,
  FormFieldType,
  FormRegexPreset,
  FormThemeConfig,
  Language,
  UserCustomFont,
  WorkspaceAssetItem,
} from '../../types/desk';
import { copyTextToClipboard } from '../../utils/browserCompat';
import {
  BUILTIN_DESK_FONTS,
  loadUserCustomFonts,
  resolveFontFamilyCss,
} from '../../utils/customFonts';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import { downloadRowsOds, sanitizeCsvCell } from '../../utils/exportFormats';
import { buildUnlistedShareUrl } from '../../utils/hybridRouter';
import {
  checkMultilingualSpelling,
  transformTextCase,
  type SpellCheckLangCode,
  type TextCaseMode,
} from '../../utils/hunspellEngine';
import type { PrintExportOptions } from '../../utils/pdfPrintEngine';
import {
  moveFormFieldByOffset,
  reorderFormFieldsById,
} from '../../utils/formFieldOrder';
import { isSafeDesignImageHref } from '../../utils/quantEngine';
import {
  resolveFormFieldRegex,
  validateFormFileUpload,
  validateFormResponseFields,
} from '../../utils/securityPolicy';
import { getWorkspaceAssetUrl } from '../../utils/workspaceAssets';
import { ColorPickerPopover } from '../ColorPickerPopover';
import { CustomFontManagerModal } from '../CustomFontManagerModal';
import { EditorRibbon } from '../EditorRibbon';
import { EditorTextStatusBar } from '../EditorTextStatusBar';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';
import {
  HunspellSpellCheckModal,
  InlineSpellErrorBar,
} from './DocsAdvancedDrawers';
import { MarkdownRenderer } from './MarkdownRenderer';
import { UniversalRichTextField } from './UniversalRichTextField';

function isSafeFormMediaHref(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  return (
    isSafeDesignImageHref(trimmed) ||
    /^data:image\/(png|jpeg|jpg|webp|gif|avif|svg\+xml);base64,/i.test(trimmed)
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
  onSubmitResponse: (respondent: string, values: Record<string, string>) => Promise<void>;
  onOpenResponsesInSheets: () => void;
  onEnablePublicFormLink?: () => Promise<string>;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}

type FormTab = 'builder' | 'preview' | 'responses';

export function FormsEditor({
  doc,
  lang,
  onChangeForm,
  onSubmitResponse,
  onOpenResponsesInSheets,
  onEnablePublicFormLink,
  onOpenPrintPreview,
}: FormsEditorProps) {
  const t = DESK_COPY[lang].editors.forms;
  const form: FormDataModel = doc.formData ?? {
    description: '',
    submitLabel: 'Submit',
    fields: [],
    responses: [],
  };

  const [tab, setTab] = useState<FormTab>('builder');
  const [respondent, setRespondent] = useState('');
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedFormLink, setCopiedFormLink] = useState(false);
  const [activatingLink, setActivatingLink] = useState(false);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [themeDrawerOpen, setThemeDrawerOpen] = useState(false);
  const [assetPickerTarget, setAssetPickerTarget] = useState<FormAssetPickerTarget>(null);
  const [customFonts, setCustomFonts] = useState<UserCustomFont[]>(() => loadUserCustomFonts());
  const [spellCheckEnabled, setSpellCheckEnabled] = useState(true);
  const [spellCheckLang, setSpellCheckLang] = useState<SpellCheckLangCode>(lang === 'id' ? 'id' : 'en');
  const [spellModalOpen, setSpellModalOpen] = useState(false);
  const [draggingFieldId, setDraggingFieldId] = useState<string | null>(null);
  const [dragOverFieldId, setDragOverFieldId] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setCustomFonts(loadUserCustomFonts());
    window.addEventListener('vz:custom-fonts-updated', sync);
    return () => window.removeEventListener('vz:custom-fonts-updated', sync);
  }, []);

  const formTheme: FormThemeConfig = form.theme || {
    accentColor: '#2563eb',
    bgColor: '',
    cardColor: '',
    textColor: '',
    fontFamily: 'sans',
  };

  const updateTheme = (patch: Partial<FormThemeConfig>) => {
    onChangeForm({ ...form, theme: { ...formTheme, ...patch } });
  };

  const formFullText = useMemo(
    () => [form.description, ...form.fields.map((f) => f.label)].join('\n'),
    [form.description, form.fields]
  );

  const formSpellIssues = useMemo(
    () => (spellCheckEnabled ? checkMultilingualSpelling(formFullText, spellCheckLang) : []),
    [spellCheckEnabled, formFullText, spellCheckLang]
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

  const addField = () => {
    const next: FormField = {
      id: `f-${Date.now().toString(36).slice(-5)}`,
      label: lang === 'id' ? `Pertanyaan ${form.fields.length + 1}` : `Question ${form.fields.length + 1}`,
      type: 'text',
      required: false,
      placeholder: '',
    };
    onChangeForm({ ...form, fields: [...form.fields, next] });
  };

  const addImageBlockField = (initialUrl = '', initialLabel?: string) => {
    const next: FormField = {
      id: `f-${Date.now().toString(36).slice(-5)}`,
      label:
        initialLabel ||
        (lang === 'id'
          ? `Ilustrasi / Gambar ${form.fields.length + 1}`
          : `Image Block ${form.fields.length + 1}`),
      type: 'image',
      required: false,
      imageUrl: initialUrl,
    };
    onChangeForm({ ...form, fields: [...form.fields, next] });
  };

  const handleSelectAssetFromGallery = (asset: WorkspaceAssetItem) => {
    if (!assetPickerTarget) return;
    const assetUrl = getWorkspaceAssetUrl(asset);
    if (assetPickerTarget.kind === 'new_image_block') {
      addImageBlockField(assetUrl, `${asset.fileName} (${asset.virtualPath})`);
    } else if (assetPickerTarget.kind === 'field_image') {
      updateField(assetPickerTarget.fieldId, {
        imageUrl: assetUrl,
      });
    } else if (assetPickerTarget.kind === 'header_banner') {
      updateTheme({ bannerImageUrl: assetUrl });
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

  const handleReorderFieldDrop = (sourceId: string, targetId: string) => {
    const nextFields = reorderFormFieldsById(form.fields, sourceId, targetId);
    if (nextFields !== form.fields) {
      onChangeForm({ ...form, fields: nextFields });
    }
    setDraggingFieldId(null);
    setDragOverFieldId(null);
  };

  const handlePreviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitMessage(null);
    const check = validateFormResponseFields(form.fields, draftValues);
    if (!check.ok) {
      setSubmitError(check.error);
      return;
    }
    setSubmitting(true);
    try {
      await onSubmitResponse(respondent, draftValues);
      setDraftValues({});
      setRespondent('');
      setSubmitMessage(t.submitSuccess);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit form');
    } finally {
      setSubmitting(false);
    }
  };

  const exportResponsesCsv = () => {
    const headers = ['Submitted At', 'Respondent', ...form.fields.map((f) => f.label)];
    const lines = [
      headers.map(sanitizeCsvCell).join(','),
      ...form.responses.map((r) =>
        [r.submittedAt, r.respondent, ...form.fields.map((f) => r.values[f.id] ?? '')]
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
      schema: 'vz-forms-response-log/v2',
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
    const headers = ['Submitted At', 'Respondent', ...form.fields.map((f) => f.label)];
    const rows = form.responses.map((r) => [
      r.submittedAt,
      r.respondent,
      ...form.fields.map((f) => r.values[f.id] ?? ''),
    ]);
    downloadRowsOds(`${doc.title}-responses`, headers, rows);
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden bg-[#FAFAFA] dark:bg-[#0B0D11]">
      {/* Unified Grouped Tabbed Ribbon (VZ Forms) */}
      <EditorRibbon
        lang={lang}
        testIdPrefix="forms-ribbon"
        defaultTabId="home"
        rightSlot={
          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#1C202B]">
            {(
              [
                { id: 'builder', label: t.builderTab },
                { id: 'preview', label: t.previewTab },
                { id: 'responses', label: `${t.responsesTab} (${form.responses.length})` },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  tab === item.id
                    ? 'bg-white dark:bg-[#262C3B] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        }
        tabs={[
          {
            id: 'home',
            labelId: 'Beranda',
            labelEn: 'Home',
            content: (
              <>
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#1C202B] sm:hidden">
                  {(
                    [
                      { id: 'builder', label: t.builderTab },
                      { id: 'preview', label: t.previewTab },
                      { id: 'responses', label: `${t.responsesTab} (${form.responses.length})` },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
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
                  onClick={() => {
                    setTab('builder');
                    addField();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.addField.replace(/^\+\s*/, '')}</span>
                </button>

                <select
                  aria-label="Form font family"
                  value={formTheme.fontFamily || 'sans'}
                  onChange={(e) => updateTheme({ fontFamily: e.target.value })}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs max-w-[140px]"
                >
                  {BUILTIN_DESK_FONTS.map((f) => (
                    <option key={f.id} value={f.id}>{f.label}</option>
                  ))}
                  {customFonts.map((f) => (
                    <option key={f.id} value={f.familyName}>{f.familyName}</option>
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
                  <option value="" disabled>Aa</option>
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
                  onClick={() => {
                    setTab('builder');
                    setThemeDrawerOpen((v) => !v);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
                    themeDrawerOpen
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Tema Formulir' : 'Form Theme'}</span>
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
                  <span>{t.responsesTab} ({form.responses.length})</span>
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
                  title={
                    isPublicFormActive
                      ? formSubdomainShareUrl
                      : lang === 'id'
                      ? 'Formulir masih privat — klik untuk mengaktifkan tautan responden forms.vz.gay/s/...'
                      : 'Form is private — click to enable respondent link forms.vz.gay/s/...'
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono font-medium cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                    isPublicFormActive
                      ? 'border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 hover:bg-blue-100/70 dark:hover:bg-blue-500/20'
                      : 'border-amber-300 dark:border-amber-500/40 bg-amber-50/80 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-100/80 dark:hover:bg-amber-500/20'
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
                        ? 'Tautan forms.vz.gay Disalin!'
                        : 'forms.vz.gay Link Copied!'
                      : isPublicFormActive
                      ? 'forms.vz.gay/s/...'
                      : lang === 'id'
                      ? 'Aktifkan & Salin forms.vz.gay'
                      : 'Enable & Copy forms.vz.gay'}
                  </span>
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
        enabled={spellCheckEnabled}
        langCode={spellCheckLang}
        issues={formSpellIssues}
        uiLang={lang}
        onReplaceWord={handleReplaceFormSpellWord}
        onAddWordToDictionary={() => {}}
        onOpenSpellModal={() => setSpellModalOpen(true)}
      />

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto touch-pan-y p-4 sm:p-8 pb-24 sm:pb-8">
        {tab === 'builder' && (
          <div className="max-w-3xl mx-auto space-y-4">
            <div className="p-4 rounded-xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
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
              <button
                type="button"
                onClick={copyFormSubdomainUrl}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Salin Tautan forms.vz.gay' : 'Copy forms.vz.gay Link'}</span>
              </button>
            </div>

            {themeDrawerOpen && (
              <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-blue-200 dark:border-blue-500/30 space-y-3">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  {lang === 'id' ? 'Kustomisasi Tema, Warna & Font Formulir' : 'Form Theme, Color & Font Customizer'}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <ColorPickerPopover label="Aksen" value={formTheme.accentColor || '#2563eb'} onChange={(accentColor) => updateTheme({ accentColor })} compact />
                  <ColorPickerPopover label="Latar" value={formTheme.bgColor || '#f8fafc'} onChange={(bgColor) => updateTheme({ bgColor })} compact />
                  <ColorPickerPopover label="Kartu" value={formTheme.cardColor || '#ffffff'} onChange={(cardColor) => updateTheme({ cardColor })} compact />
                  <ColorPickerPopover label="Teks" value={formTheme.textColor || '#0f172a'} onChange={(textColor) => updateTheme({ textColor })} compact />
                  <select
                    value={formTheme.fontFamily || 'sans'}
                    onChange={(e) => updateTheme({ fontFamily: e.target.value })}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-xs"
                  >
                    {BUILTIN_DESK_FONTS.map((f) => (
                      <option key={f.id} value={f.id}>{f.label}</option>
                    ))}
                    {customFonts.map((f) => (
                      <option key={f.id} value={f.familyName}>{f.familyName}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="url"
                    value={formTheme.bannerImageUrl || ''}
                    onChange={(e) => updateTheme({ bannerImageUrl: e.target.value })}
                    placeholder={lang === 'id' ? 'URL Gambar Banner Header (opsional, https://...)' : 'Header Banner Image URL (optional)'}
                    className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setAssetPickerTarget({ kind: 'header_banner' })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/80 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100 cursor-pointer whitespace-nowrap"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Pilih dari Galeri Aset' : 'Pick from Asset Gallery'}</span>
                  </button>
                </div>
              </div>
            )}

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

            {form.fields.map((field, index) => {
              const isDragging = draggingFieldId === field.id;
              const isDragTarget = dragOverFieldId === field.id && draggingFieldId !== field.id;
              return (
              <div
                key={field.id}
                data-testid={`form-field-card-${index}`}
                data-field-id={field.id}
                draggable
                onDragStart={(e) => {
                  setDraggingFieldId(field.id);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', field.id);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverFieldId !== field.id) setDragOverFieldId(field.id);
                }}
                onDragLeave={() => {
                  if (dragOverFieldId === field.id) setDragOverFieldId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const sourceId = e.dataTransfer.getData('text/plain') || draggingFieldId || '';
                  if (sourceId && sourceId !== field.id) {
                    handleReorderFieldDrop(sourceId, field.id);
                  } else {
                    setDraggingFieldId(null);
                    setDragOverFieldId(null);
                  }
                }}
                onDragEnd={() => {
                  setDraggingFieldId(null);
                  setDragOverFieldId(null);
                }}
                className={`p-5 rounded-xl bg-white dark:bg-[#13161C] border space-y-3 transition-all ${
                  isDragTarget
                    ? 'border-blue-500 ring-2 ring-blue-500/35 bg-blue-50/20 dark:bg-blue-500/10'
                    : 'border-slate-200 dark:border-[#232732]'
                } ${isDragging ? 'opacity-55 scale-[0.99]' : ''}`}
              >
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <span
                    title={lang === 'id' ? 'Seret untuk mengubah urutan pertanyaan' : 'Drag to reorder question'}
                    aria-label={lang === 'id' ? `Seret pertanyaan ${index + 1}` : `Drag question ${index + 1}`}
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
                      aria-label={lang === 'id' ? `Geser pertanyaan ${index + 1} ke atas` : `Move question ${index + 1} up`}
                      title={lang === 'id' ? 'Geser ke atas (^)' : 'Move up (^)'}
                      className="px-1.5 py-1 text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-500/20 hover:text-blue-600 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      data-testid={`form-field-move-down-${index}`}
                      disabled={index === form.fields.length - 1}
                      onClick={() => handleMoveField(index, 1)}
                      aria-label={lang === 'id' ? `Geser pertanyaan ${index + 1} ke bawah` : `Move question ${index + 1} down`}
                      title={lang === 'id' ? 'Geser ke bawah (v)' : 'Move down (v)'}
                      className="px-1.5 py-1 border-l border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-500/20 hover:text-blue-600 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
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
                    onChange={(e) =>
                      updateField(field.id, {
                        type: e.target.value as FormFieldType,
                        options:
                          (e.target.value === 'select' || e.target.value === 'checkbox') && !field.options?.length
                            ? ['Option A', 'Option B']
                            : field.options,
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-800 dark:text-slate-200"
                  >
                    <option value="text">Teks Singkat (Short Text)</option>
                    <option value="textarea">Paragraf (Long Text)</option>
                    <option value="email">Email</option>
                    <option value="number">Angka (Number)</option>
                    <option value="date">Tanggal (Date)</option>
                    <option value="time">Waktu (Time)</option>
                    <option value="url">Tautan (URL)</option>
                    <option value="phone">Telepon (Phone)</option>
                    <option value="select">Pilihan Dropdown</option>
                    <option value="checkbox">Kotak Centang (Checkbox)</option>
                    <option value="rating">Skala Rating (1-5)</option>
                    <option value="file">Unggah Berkas Aman (≤5 MB)</option>
                    <option value="image">Blok Gambar (Image)</option>
                  </select>
                </div>

                {(field.type === 'select' || field.type === 'checkbox') && (
                  <div>
                    <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                      Options (comma-separated)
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
                  </div>
                )}

                {field.type === 'image' && (
                  <div className="space-y-2.5 rounded-xl border border-slate-200 dark:border-[#232732] bg-slate-50/70 dark:bg-[#0F131A] p-3">
                    {/* Media Picker Bar ABOVE the URL input */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5">
                        <ImageIcon className="w-3.5 h-3.5 text-blue-600" />
                        <span>
                          {lang === 'id'
                            ? 'Sumber Gambar Blok Formulir (Tautan HTTPS atau Galeri Aset /assets)'
                            : 'Form Block Image Source (HTTPS URL or /assets Gallery)'}
                        </span>
                      </span>
                      <button
                        type="button"
                        data-testid={`form-field-pick-asset-above-${index}`}
                        onClick={() => setAssetPickerTarget({ kind: 'field_image', fieldId: field.id })}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>{lang === 'id' ? 'Pilih Media dari Galeri Aset (/assets)' : 'Pick Media from Asset Gallery'}</span>
                      </button>
                    </div>

                    {/* URL Input with Media Picker Button BESIDE it */}
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                      <input
                        type="url"
                        value={field.imageUrl || ''}
                        onChange={(e) => updateField(field.id, { imageUrl: e.target.value })}
                        placeholder={
                          lang === 'id'
                            ? 'URL Gambar untuk ditampilkan di formulir (https://... atau pilih dari Galeri Aset)'
                            : 'Image URL to display in form (https://... or pick from Asset Gallery)'
                        }
                        className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
                      />
                      <button
                        type="button"
                        data-testid={`form-field-pick-asset-beside-${index}`}
                        onClick={() => setAssetPickerTarget({ kind: 'field_image', fieldId: field.id })}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>{lang === 'id' ? 'Galeri Aset' : 'Asset Gallery'}</span>
                      </button>
                    </div>

                    {/* Live Preview inside Builder Card */}
                    {field.imageUrl && isSafeFormMediaHref(field.imageUrl) && (
                      <div className="pt-1 flex items-center justify-between gap-3">
                        <img
                          src={field.imageUrl}
                          alt={field.label}
                          className="max-h-40 rounded-lg border border-slate-200 dark:border-[#232732] object-contain bg-white dark:bg-[#13161C] p-1"
                        />
                        <button
                          type="button"
                          onClick={() => updateField(field.id, { imageUrl: '' })}
                          className="text-xs text-rose-600 hover:underline cursor-pointer"
                        >
                          {lang === 'id' ? 'Hapus Gambar' : 'Clear Image'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {field.type === 'file' && (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <input
                      type="text"
                      value={(field.allowedFileExts || ['.pdf', '.png', '.jpg', '.docx']).join(', ')}
                      onChange={(e) =>
                        updateField(field.id, {
                          allowedFileExts: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                        })
                      }
                      placeholder="Ekstensi diizinkan: .pdf, .png, .jpg"
                      className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono"
                    />
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={field.maxFileSizeMb || 5}
                      onChange={(e) => updateField(field.id, { maxFileSizeMb: Math.min(5, Math.max(1, Number(e.target.value) || 5)) })}
                      placeholder="Maks MB (≤5)"
                      className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono"
                    />
                  </div>
                )}

                {['text', 'textarea', 'email', 'phone', 'url', 'number'].includes(field.type) && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <select
                      value={field.regexPreset || 'none'}
                      onChange={(e) => updateField(field.id, { regexPreset: e.target.value as FormRegexPreset })}
                      className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                    >
                      <option value="none">Validasi Regex: Tanpa</option>
                      <option value="email">Preset: Email Valid</option>
                      <option value="phone_id">Preset: Nomor HP Indonesia (+62/08)</option>
                      <option value="url">Preset: URL (https://)</option>
                      <option value="alphanumeric">Preset: Alfanumerik</option>
                      <option value="numeric">Preset: Angka Murni</option>
                      <option value="custom">Regex Kustom...</option>
                    </select>
                    {field.regexPreset === 'custom' && (
                      <input
                        type="text"
                        value={field.regexPattern || ''}
                        onChange={(e) => updateField(field.id, { regexPattern: e.target.value })}
                        placeholder="Pola Regex, mis. ^[A-Z]{2}\\d{4}$"
                        className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono"
                      />
                    )}
                    {field.regexPreset && field.regexPreset !== 'none' && (
                      <input
                        type="text"
                        value={field.regexErrorMessage || ''}
                        onChange={(e) => updateField(field.id, { regexErrorMessage: e.target.value })}
                        placeholder="Pesan galat kustom..."
                        className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                      />
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-[#1E232D]">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={field.required}
                      onChange={(e) => updateField(field.id, { required: e.target.checked })}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    <span>{t.requiredLabel}</span>
                  </label>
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
            );
            })}
          </div>
        )}

        {tab === 'preview' && (
          <div
            style={{
              backgroundColor: formTheme.bgColor || undefined,
              fontFamily: resolveFontFamilyCss(formTheme.fontFamily || 'sans'),
            }}
            className="rounded-2xl p-2 sm:p-4"
          >
            <form
              onSubmit={handlePreviewSubmit}
              style={{
                backgroundColor: formTheme.cardColor || undefined,
                color: formTheme.textColor || undefined,
              }}
              className="max-w-2xl mx-auto p-6 sm:p-8 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-5"
            >
              {formTheme.bannerImageUrl && isSafeFormMediaHref(formTheme.bannerImageUrl) && (
                <img
                  src={formTheme.bannerImageUrl}
                  alt={doc.title}
                  className="w-full h-40 object-cover rounded-lg border border-slate-200 dark:border-[#232732]"
                />
              )}
              <div className="border-b border-slate-200 dark:border-[#232732] pb-4">
                <p className="font-mono text-xs" style={{ color: formTheme.accentColor || '#2563eb' }}>
                  forms.vz.gay
                </p>
                <h2 className="mt-1 font-display text-xl font-bold">{doc.title}</h2>
                {form.description && (
                  <div className="mt-1.5 text-sm opacity-90">
                    <MarkdownRenderer markdown={form.description} compact />
                  </div>
                )}
              </div>

              {submitMessage && (
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{submitMessage}</span>
                </div>
              )}

              {submitError && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                  {submitError}
                </div>
              )}

              <div>
                <label htmlFor="form-respondent" className="block text-xs font-medium mb-1.5">
                  Respondent
                </label>
                <input
                  id="form-respondent"
                  type="text"
                  value={respondent}
                  onChange={(e) => setRespondent(e.target.value)}
                  placeholder={t.respondentPlaceholder}
                  className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                />
              </div>

              {form.fields.map((field) => (
                <div key={field.id}>
                  <label htmlFor={`preview-${field.id}`} className="block text-xs font-medium mb-1.5">
                    {field.label}
                    {field.required && <span className="text-rose-600 ml-1">*</span>}
                  </label>

                  {field.type === 'image' ? (
                    field.imageUrl && isSafeFormMediaHref(field.imageUrl) ? (
                      <img src={field.imageUrl} alt={field.label} className="max-h-64 rounded-lg border border-slate-200" />
                    ) : (
                      <p className="text-xs text-slate-400 italic">Tambahkan URL gambar (https://) atau pilih dari Galeri Aset pada tab Builder.</p>
                    )
                  ) : field.type === 'textarea' ? (
                    <UniversalRichTextField
                      lang={lang}
                      value={draftValues[field.id] ?? ''}
                      onChange={(nextVal) => setDraftValues((prev) => ({ ...prev, [field.id]: nextVal }))}
                      placeholder={field.placeholder}
                      rows={3}
                      showFormatBar="collapsible"
                      enablePreviewToggle
                      compactPreview
                    />
                  ) : field.type === 'select' ? (
                    <select
                      id={`preview-${field.id}`}
                      required={field.required}
                      value={draftValues[field.id] ?? ''}
                      onChange={(e) => setDraftValues((prev) => ({ ...prev, [field.id]: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm text-slate-900 dark:text-white"
                    >
                      <option value="">-- Select --</option>
                      {(field.options ?? []).map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  ) : field.type === 'checkbox' ? (
                    <div className="space-y-1.5">
                      {(field.options || ['Ya']).map((opt) => {
                        const selectedList = (draftValues[field.id] || '').split(',').map((s) => s.trim()).filter(Boolean);
                        const checked = selectedList.includes(opt);
                        return (
                          <label key={opt} className="flex items-center gap-2 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? [...selectedList, opt]
                                  : selectedList.filter((x) => x !== opt);
                                setDraftValues((prev) => ({ ...prev, [field.id]: next.join(', ') }));
                              }}
                              className="rounded border-slate-300 text-blue-600"
                            />
                            <span>{opt}</span>
                          </label>
                        );
                      })}
                    </div>
                  ) : field.type === 'file' ? (
                    <input
                      id={`preview-${field.id}`}
                      type="file"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const check = validateFormFileUpload({
                          fileName: f.name,
                          sizeBytes: f.size,
                          mimeType: f.type,
                          maxSizeMb: field.maxFileSizeMb ?? field.maxFileMb ?? 5,
                        });
                        if (!check.allowed) {
                          setSubmitError(check.reason || 'Berkas ditolak.');
                          e.target.value = '';
                          return;
                        }
                        setSubmitError(null);
                        setDraftValues((prev) => ({ ...prev, [field.id]: `${f.name} (${Math.round(f.size / 1024)} KB)` }));
                      }}
                      className="w-full text-xs text-slate-600 file:mr-2 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:bg-blue-600 file:text-white"
                    />
                  ) : field.type === 'rating' ? (
                    <div className="flex items-center gap-2">
                      {['1', '2', '3', '4', '5'].map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => setDraftValues((prev) => ({ ...prev, [field.id]: num }))}
                          style={draftValues[field.id] === num ? { backgroundColor: formTheme.accentColor || '#2563eb', borderColor: formTheme.accentColor || '#2563eb' } : undefined}
                          className={`w-10 h-10 rounded-lg border font-mono text-sm font-semibold cursor-pointer transition-colors ${
                            draftValues[field.id] === num
                              ? 'text-white'
                              : 'bg-[#FAFAFA] dark:bg-[#0B0D11] border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {num}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <input
                      id={`preview-${field.id}`}
                      type={
                        field.type === 'email'
                          ? 'email'
                          : field.type === 'number'
                          ? 'number'
                          : field.type === 'date'
                          ? 'date'
                          : field.type === 'time'
                          ? 'time'
                          : field.type === 'url'
                          ? 'url'
                          : field.type === 'phone'
                          ? 'tel'
                          : 'text'
                      }
                      required={field.required}
                      pattern={resolveFormFieldRegex(field).pattern || undefined}
                      title={resolveFormFieldRegex(field).message || undefined}
                      value={draftValues[field.id] ?? ''}
                      onChange={(e) => setDraftValues((prev) => ({ ...prev, [field.id]: e.target.value }))}
                      placeholder={field.placeholder}
                      className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm text-slate-900 dark:text-white"
                    />
                  )}
                </div>
              ))}

              <button
                type="submit"
                disabled={submitting}
                style={{ backgroundColor: formTheme.accentColor || '#2563eb' }}
                className="px-5 py-2.5 rounded-lg disabled:opacity-50 text-white text-sm font-medium transition-opacity hover:opacity-90 cursor-pointer"
              >
                {submitting ? '...' : form.submitLabel}
              </button>
            </form>
          </div>
        )}

        {tab === 'responses' && (
          <div className="max-w-6xl mx-auto">
            {form.responses.length === 0 ? (
              <div className="p-8 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-center text-sm text-slate-500 dark:text-slate-400">
                {t.noResponses}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-[#191E28] border-b border-slate-200 dark:border-[#232732]">
                      <th className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        Time
                      </th>
                      <th className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        Respondent
                      </th>
                      {form.fields.map((f) => (
                        <th
                          key={f.id}
                          className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
                        >
                          {f.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {form.responses.map((resp) => (
                      <tr
                        key={resp.id}
                        className="border-b border-slate-100 dark:border-[#1E232D] last:border-b-0 hover:bg-slate-50/70 dark:hover:bg-[#181C25]"
                      >
                        <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                          {new Date(resp.submittedAt).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                          {resp.respondent}
                        </td>
                        {form.fields.map((f) => (
                          <td
                            key={f.id}
                            className="px-4 py-3 text-slate-700 dark:text-slate-300 max-w-xs truncate"
                          >
                            {resp.values[f.id] || '—'}
                          </td>
                        ))}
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
    </div>
  );
}
