import { useState } from 'react';
import { Check, CheckCircle2, Copy, Download, FileSpreadsheet, LayoutTemplate, Link2, Plus, Table2, Trash2 } from 'lucide-react';
import { DESK_COPY } from '../../data/i18n';
import type {
  DeskDocument,
  FormDataModel,
  FormField,
  FormFieldType,
  Language,
} from '../../types/desk';
import { copyTextToClipboard } from '../../utils/browserCompat';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import { downloadRowsOds, sanitizeCsvCell } from '../../utils/exportFormats';
import { buildUnlistedShareUrl } from '../../utils/hybridRouter';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';
import type { PrintExportOptions } from '../../utils/pdfPrintEngine';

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

  const handlePreviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitMessage(null);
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
      lines.join('\n'),
      'text/csv;charset=utf-8'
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
      {/* Mode Tabs & Actions */}
      <div className="px-3 sm:px-6 py-2 bg-white dark:bg-[#13161C] border-b border-slate-200 dark:border-[#232732] mobile-toolbar-scroll flex md:flex-wrap items-center justify-between gap-2 no-print">
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#1C202B] shrink-0">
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
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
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
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {tab === 'builder' && (
            <>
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
                onClick={addField}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.addField.replace(/^\+\s*/, '')}</span>
              </button>
            </>
          )}
          {tab === 'responses' && (
            <>
              <button
                type="button"
                onClick={exportResponsesCsv}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>.csv</span>
              </button>
              <button
                type="button"
                onClick={exportResponsesOds}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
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
          )}
          <PrintExportButtons
            doc={doc}
            lang={lang}
            onOpenPrintPreview={onOpenPrintPreview}
          />
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-8">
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

            <div className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3">
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                Form Description
              </label>
              <textarea
                value={form.description}
                onChange={(e) => onChangeForm({ ...form, description: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
              />
            </div>

            {form.fields.map((field, index) => (
              <div
                key={field.id}
                className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    0{index + 1}
                  </span>
                  <input
                    type="text"
                    aria-label={`Field ${index + 1} label`}
                    value={field.label}
                    onChange={(e) => updateField(field.id, { label: e.target.value })}
                    className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                  />
                  <select
                    aria-label={`Field ${index + 1} type`}
                    value={field.type}
                    onChange={(e) =>
                      updateField(field.id, {
                        type: e.target.value as FormFieldType,
                        options:
                          e.target.value === 'select' && !field.options?.length
                            ? ['Option A', 'Option B']
                            : field.options,
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-800 dark:text-slate-200"
                  >
                    <option value="text">Short Text</option>
                    <option value="textarea">Long Text</option>
                    <option value="email">Email</option>
                    <option value="number">Number</option>
                    <option value="select">Select Dropdown</option>
                    <option value="rating">Rating (1-5)</option>
                  </select>
                </div>

                {field.type === 'select' && (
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
            ))}
          </div>
        )}

        {tab === 'preview' && (
          <form
            onSubmit={handlePreviewSubmit}
            className="max-w-2xl mx-auto p-6 sm:p-8 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-5"
          >
            <div className="border-b border-slate-200 dark:border-[#232732] pb-4">
              <p className="font-mono text-xs text-blue-600 dark:text-blue-400">forms.vz.gay</p>
              <h2 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
                {doc.title}
              </h2>
              {form.description && (
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
                  {form.description}
                </p>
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
              <label
                htmlFor="form-respondent"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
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
                <label
                  htmlFor={`preview-${field.id}`}
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  {field.label}
                  {field.required && <span className="text-rose-600 ml-1">*</span>}
                </label>

                {field.type === 'textarea' ? (
                  <textarea
                    id={`preview-${field.id}`}
                    required={field.required}
                    value={draftValues[field.id] ?? ''}
                    onChange={(e) =>
                      setDraftValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                    }
                    placeholder={field.placeholder}
                    rows={3}
                    className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                  />
                ) : field.type === 'select' ? (
                  <select
                    id={`preview-${field.id}`}
                    required={field.required}
                    value={draftValues[field.id] ?? ''}
                    onChange={(e) =>
                      setDraftValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                  >
                    <option value="">-- Select --</option>
                    {(field.options ?? []).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : field.type === 'rating' ? (
                  <div className="flex items-center gap-2">
                    {['1', '2', '3', '4', '5'].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() =>
                          setDraftValues((prev) => ({ ...prev, [field.id]: num }))
                        }
                        className={`w-10 h-10 rounded-lg border font-mono text-sm font-semibold cursor-pointer transition-colors ${
                          draftValues[field.id] === num
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'bg-[#FAFAFA] dark:bg-[#0B0D11] border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-300 hover:border-blue-500'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                ) : (
                  <input
                    id={`preview-${field.id}`}
                    type={field.type === 'email' ? 'email' : field.type === 'number' ? 'number' : 'text'}
                    required={field.required}
                    value={draftValues[field.id] ?? ''}
                    onChange={(e) =>
                      setDraftValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                    }
                    placeholder={field.placeholder}
                    className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                  />
                )}
              </div>
            ))}

            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              {submitting ? '...' : form.submitLabel}
            </button>
          </form>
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
    </div>
  );
}
