import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileText,
  Loader2,
  Lock,
  Mail,
  Paperclip,
  Printer,
  Star,
  Trash2,
  User,
  X,
  XCircle,
} from 'lucide-react';
import type {
  FormAttachedFilePayload,
  FormDataModel,
  FormField,
  FormResponseRecord,
  Language,
} from '../../types/desk';
import {
  isAnswerableFormField,
  normalizeFormRichText,
  normalizeFormSettings,
  normalizeFormTheme,
  resolveFormSurfaceStyle,
} from '../../utils/formEngine';
import { isSafeDesignImageHref } from '../../utils/quantEngine';
import { MarkdownRenderer } from './MarkdownRenderer';

function isSafeFormMediaUrl(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  return (
    isSafeDesignImageHref(trimmed) ||
    /^data:image\/(png|jpeg|jpg|webp|gif|avif|svg\+xml);(?:base64|charset=utf-8),/i.test(trimmed)
  );
}

function safeParseGridJson(raw: string | undefined): Record<string, string | string[]> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export interface FormIndividualResponseViewProps {
  title: string;
  form: FormDataModel;
  lang: Language;
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  onPrintSingleResponse: (response: FormResponseRecord) => void;
  onDeleteSingleResponse: (response: FormResponseRecord) => Promise<void>;
  onDownloadAttachment: (attachment: FormAttachedFilePayload) => void;
}

export const FormIndividualResponseView: React.FC<FormIndividualResponseViewProps> = ({
  title,
  form,
  lang,
  selectedIndex,
  onSelectIndex,
  onPrintSingleResponse,
  onDeleteSingleResponse,
  onDownloadAttachment,
}) => {
  const responses = form.responses || [];
  const totalCount = responses.length;
  const clampedIndex = Math.max(0, Math.min(Math.max(0, totalCount - 1), selectedIndex));
  const activeResponse: FormResponseRecord | undefined = responses[clampedIndex];

  const settings = useMemo(() => normalizeFormSettings(form), [form]);
  const theme = useMemo(() => normalizeFormTheme(form), [form]);

  const [pageInputText, setPageInputText] = useState(() => String(clampedIndex + 1));
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setPageInputText(String(clampedIndex + 1));
  }, [clampedIndex]);

  const fieldNumberMap = useMemo(() => {
    const map = new Map<string, number>();
    let n = 1;
    for (const f of form.fields || []) {
      if (isAnswerableFormField(f)) {
        map.set(f.id, n++);
      }
    }
    return map;
  }, [form.fields]);

  const headerStyle = useMemo(
    () =>
      resolveFormSurfaceStyle({
        mode: theme.headerMode || 'color',
        color: theme.headerColor || theme.accentColor || '#2563eb',
        artId: theme.headerArtId,
        textureId: theme.headerTextureId,
        imageUrl: theme.bannerImageUrl,
      }),
    [theme]
  );

  const cleanFormDescription = useMemo(
    () => normalizeFormRichText(form.description),
    [form.description]
  );

  if (!activeResponse || totalCount === 0) {
    return null;
  }

  const respondentLabel =
    activeResponse.respondentEmail ||
    activeResponse.respondent ||
    (lang === 'id' ? 'Anonim' : 'Anonymous');

  const submittedDateStr = new Date(activeResponse.submittedAt).toLocaleString(
    lang === 'id' ? 'id-ID' : 'en-US'
  );

  const commitPageInput = () => {
    const parsed = Number(pageInputText);
    if (!Number.isFinite(parsed)) {
      setPageInputText(String(clampedIndex + 1));
      return;
    }
    const targetIdx = Math.max(0, Math.min(totalCount - 1, Math.floor(parsed) - 1));
    onSelectIndex(targetIdx);
    setPageInputText(String(targetIdx + 1));
  };

  const handleConfirmDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await onDeleteSingleResponse(activeResponse);
      setConfirmDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  const renderReadOnlyFieldAnswer = (field: FormField) => {
    const rawVal = (activeResponse.values[field.id] ?? '').trim();
    const attached = activeResponse.attachments?.[field.id];
    const hasAnswer = Boolean(rawVal || attached);

    // 1. Multiple Choice / Radio / Yes-No / Dropdown Select (1:1 Option List)
    if (
      (field.type === 'radio' || field.type === 'select' || field.type === 'yesno') &&
      (field.options?.length ?? 0) > 0
    ) {
      const opts = field.options || [];
      let matchedStandard = false;
      for (const opt of opts) {
        if (rawVal === opt) {
          matchedStandard = true;
          break;
        }
      }
      const hasCustomOther = Boolean(rawVal && !matchedStandard);

      return (
        <div className="space-y-2">
          {opts.map((opt) => {
            const selected = rawVal === opt;
            return (
              <div
                key={opt}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg border text-sm transition-colors ${
                  selected
                    ? 'border-blue-500/70 bg-blue-50/80 dark:bg-blue-500/15 text-slate-900 dark:text-white font-semibold'
                    : 'border-slate-200 dark:border-[#232732] bg-slate-50/40 dark:bg-[#0E1117]/60 text-slate-600 dark:text-slate-400'
                }`}
                style={
                  selected
                    ? {
                        borderColor: theme.accentColor,
                        backgroundColor: `${theme.accentColor}14`,
                      }
                    : undefined
                }
              >
                <span
                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                    selected
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-[#13161C]'
                  }`}
                  style={
                    selected
                      ? { borderColor: theme.accentColor, backgroundColor: theme.accentColor }
                      : undefined
                  }
                >
                  {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                </span>
                <span className="flex-1 break-words">{opt}</span>
                {field.type === 'select' && selected && (
                  <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300">
                    {lang === 'id' ? 'Dipilih' : 'Selected'}
                  </span>
                )}
              </div>
            );
          })}

          {(field.allowOtherOption || hasCustomOther) && (
            <div
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg border text-sm ${
                hasCustomOther
                  ? 'border-blue-500/70 bg-blue-50/80 dark:bg-blue-500/15 text-slate-900 dark:text-white font-semibold'
                  : 'border-slate-200 dark:border-[#232732] bg-slate-50/40 dark:bg-[#0E1117]/60 text-slate-500 dark:text-slate-400'
              }`}
            >
              <span
                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                  hasCustomOther
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-[#13161C]'
                }`}
              >
                {hasCustomOther && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
              </span>
              <span>
                {lang === 'id' ? 'Lainnya:' : 'Other:'}{' '}
                <span className={hasCustomOther ? 'underline decoration-dotted' : 'italic'}>
                  {hasCustomOther ? rawVal : '—'}
                </span>
              </span>
            </div>
          )}
        </div>
      );
    }

    // 2. Checkboxes (Multi-select 1:1 Option List)
    if (field.type === 'checkbox' && (field.options?.length ?? 0) > 0) {
      const opts = field.options || [];
      const selectedItems = rawVal
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const selectedSet = new Set(selectedItems);
      const customOthers = selectedItems.filter((item) => !opts.includes(item));

      return (
        <div className="space-y-2">
          {opts.map((opt) => {
            const checked = selectedSet.has(opt);
            return (
              <div
                key={opt}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg border text-sm ${
                  checked
                    ? 'border-blue-500/70 bg-blue-50/80 dark:bg-blue-500/15 text-slate-900 dark:text-white font-semibold'
                    : 'border-slate-200 dark:border-[#232732] bg-slate-50/40 dark:bg-[#0E1117]/60 text-slate-600 dark:text-slate-400'
                }`}
                style={
                  checked
                    ? {
                        borderColor: theme.accentColor,
                        backgroundColor: `${theme.accentColor}14`,
                      }
                    : undefined
                }
              >
                <span
                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                    checked
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-[#13161C]'
                  }`}
                  style={
                    checked
                      ? { borderColor: theme.accentColor, backgroundColor: theme.accentColor }
                      : undefined
                  }
                >
                  {checked && <Check className="w-3 h-3 stroke-[3]" />}
                </span>
                <span className="flex-1 break-words">{opt}</span>
              </div>
            );
          })}

          {(field.allowOtherOption || customOthers.length > 0) && (
            <div
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg border text-sm ${
                customOthers.length > 0
                  ? 'border-blue-500/70 bg-blue-50/80 dark:bg-blue-500/15 text-slate-900 dark:text-white font-semibold'
                  : 'border-slate-200 dark:border-[#232732] bg-slate-50/40 dark:bg-[#0E1117]/60 text-slate-500 dark:text-slate-400'
              }`}
            >
              <span
                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                  customOthers.length > 0
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-[#13161C]'
                }`}
              >
                {customOthers.length > 0 && <Check className="w-3 h-3 stroke-[3]" />}
              </span>
              <span>
                {lang === 'id' ? 'Lainnya:' : 'Other:'}{' '}
                <span className={customOthers.length > 0 ? 'underline decoration-dotted' : 'italic'}>
                  {customOthers.length > 0 ? customOthers.join(', ') : '—'}
                </span>
              </span>
            </div>
          )}
        </div>
      );
    }

    // 3. Star Rating
    if (field.type === 'rating') {
      const maxStars = Math.max(3, Math.min(10, field.scaleMax ?? 5));
      const currentRating = Number(rawVal) || 0;
      return (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {Array.from({ length: maxStars }, (_, i) => i + 1).map((starNum) => {
            const active = starNum <= currentRating;
            return (
              <div
                key={starNum}
                className={`inline-flex flex-col items-center gap-1 px-2.5 py-1.5 rounded-lg border ${
                  active
                    ? 'border-amber-300 dark:border-amber-500/50 bg-amber-50/80 dark:bg-amber-500/10'
                    : 'border-slate-200 dark:border-[#232732] bg-slate-50/40 dark:bg-[#0E1117]/50 opacity-60'
                }`}
              >
                <Star
                  className={`w-5 h-5 ${
                    active ? 'fill-amber-400 text-amber-500' : 'text-slate-300 dark:text-slate-600'
                  }`}
                />
                <span className="text-[11px] font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                  {starNum}
                </span>
              </div>
            );
          })}
          <span className="ml-2 text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
            {currentRating > 0
              ? `${currentRating} / ${maxStars}`
              : lang === 'id'
                ? 'Tidak dijawab'
                : 'Not answered'}
          </span>
        </div>
      );
    }

    // 4. Linear Scale & NPS
    if (field.type === 'linear_scale' || field.type === 'nps') {
      const min = field.scaleMin ?? (field.type === 'nps' ? 0 : 1);
      const max = field.scaleMax ?? (field.type === 'nps' ? 10 : 5);
      const nums: number[] = [];
      for (let n = min; n <= max; n++) nums.push(n);

      return (
        <div className="space-y-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {nums.map((n) => {
              const active = rawVal === String(n);
              return (
                <div
                  key={n}
                  className={`min-w-[38px] h-9 px-2.5 rounded-lg border text-xs font-bold tabular-nums flex items-center justify-center ${
                    active
                      ? 'text-white shadow-xs'
                      : 'border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#0E1117] text-slate-600 dark:text-slate-400'
                  }`}
                  style={
                    active
                      ? { backgroundColor: theme.accentColor, borderColor: theme.accentColor }
                      : undefined
                  }
                >
                  {n}
                </div>
              );
            })}
          </div>
          {(field.scaleMinLabel || field.scaleMaxLabel) && (
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{field.scaleMinLabel || ''}</span>
              <span>{field.scaleMaxLabel || ''}</span>
            </div>
          )}
        </div>
      );
    }

    // 5. Ranking
    if (field.type === 'ranking') {
      const ranked = rawVal
        ? rawVal
            .split(' | ')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
      if (ranked.length === 0) {
        return (
          <div className="px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-slate-50/60 dark:bg-[#0E1117] text-sm italic text-slate-400">
            {lang === 'id' ? '— Tidak dijawab —' : '— No answer provided —'}
          </div>
        );
      }
      return (
        <div className="space-y-1.5">
          {ranked.map((opt, idx) => (
            <div
              key={`${opt}_${idx}`}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-slate-50/70 dark:bg-[#0E1117]"
            >
              <span
                className="w-6 h-6 rounded-md text-white text-xs font-bold flex items-center justify-center tabular-nums shrink-0"
                style={{ backgroundColor: theme.accentColor }}
              >
                {idx + 1}
              </span>
              <span className="text-sm font-medium text-slate-800 dark:text-slate-200">{opt}</span>
            </div>
          ))}
        </div>
      );
    }

    // 6. Likert / Multiple Choice Grid & Checkbox Grid
    if (field.type === 'mc_grid' || field.type === 'checkbox_grid') {
      const rows = field.gridRows || [];
      const cols = field.gridCols || [];
      const parsed = safeParseGridJson(rawVal);

      return (
        <div className="overflow-x-auto border border-slate-200 dark:border-[#232732] rounded-lg">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-[#191E28] border-b border-slate-200 dark:border-[#232732]">
                <th className="text-left p-2.5 font-semibold text-slate-600 dark:text-slate-300 min-w-[140px]" />
                {cols.map((col) => (
                  <th
                    key={col}
                    className="p-2.5 text-center font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row}
                  className="border-b border-slate-100 dark:border-[#1E232D] last:border-b-0"
                >
                  <td className="p-2.5 font-medium text-slate-800 dark:text-slate-200">{row}</td>
                  {cols.map((col) => {
                    const isChecked =
                      field.type === 'mc_grid'
                        ? parsed[row] === col
                        : Array.isArray(parsed[row]) && (parsed[row] as string[]).includes(col);
                    return (
                      <td key={col} className="p-2.5 text-center">
                        <span
                          className={`inline-flex w-4 h-4 items-center justify-center ${
                            field.type === 'mc_grid' ? 'rounded-full' : 'rounded'
                          } border ${
                            isChecked
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-[#13161C]'
                          }`}
                          style={
                            isChecked
                              ? {
                                  borderColor: theme.accentColor,
                                  backgroundColor: theme.accentColor,
                                }
                              : undefined
                          }
                        >
                          {isChecked &&
                            (field.type === 'mc_grid' ? (
                              <span className="w-1.5 h-1.5 rounded-full bg-white" />
                            ) : (
                              <Check className="w-3 h-3 stroke-[3]" />
                            ))}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    // 7. File Upload Attachment
    if (field.type === 'file') {
      if (attached) {
        return (
          <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/30">
            <div className="flex items-center gap-2.5 min-w-0">
              <Paperclip className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {attached.fileName}
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {attached.mimeType} · {(attached.sizeBytes / 1024).toFixed(1)} KB
                </div>
              </div>
            </div>
            <button
              type="button"
              data-testid={`individual-download-attachment-${activeResponse.id}-${field.id}`}
              onClick={() => onDownloadAttachment(attached)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Unduh Berkas' : 'Download File'}</span>
            </button>
          </div>
        );
      }
      return (
        <div className="px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-slate-50/60 dark:bg-[#0E1117] text-sm italic text-slate-400">
          {rawVal || (lang === 'id' ? '— Tidak ada berkas diunggah —' : '— No file uploaded —')}
        </div>
      );
    }

    // 8. Text / Paragraph / Number / Email / Date / Time / URL / Phone
    return (
      <div
        className={`px-3.5 py-2.5 rounded-lg border ${
          hasAnswer
            ? 'border-slate-300 dark:border-[#2C3240] bg-slate-50/70 dark:bg-[#0E1117] text-slate-900 dark:text-slate-100'
            : 'border-slate-200 dark:border-[#232732] bg-slate-50/40 dark:bg-[#0E1117]/50 text-slate-400 dark:text-slate-500 italic'
        } text-sm whitespace-pre-wrap break-words ${
          field.type === 'textarea' ? 'min-h-[68px]' : ''
        }`}
      >
        {hasAnswer
          ? rawVal
          : lang === 'id'
            ? '— Tidak dijawab —'
            : '— No answer provided —'}
      </div>
    );
  };

  return (
    <div data-testid="forms-individual-response-view" className="space-y-4">
      {/* Google Forms-style Individual Response Navigation & Action Bar */}
      <div
        data-testid="forms-individual-toolbar"
        className="p-3 sm:px-4 sm:py-3 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-xs flex flex-wrap items-center justify-between gap-3"
      >
        {/* Left: Respondent Selector Dropdown */}
        <div className="flex items-center gap-2 min-w-0 flex-1 sm:flex-initial">
          <User className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
          <select
            data-testid="forms-individual-respondent-select"
            aria-label={lang === 'id' ? 'Pilih responden' : 'Select respondent'}
            value={clampedIndex}
            onChange={(e) => onSelectIndex(Number(e.target.value) || 0)}
            className="w-full sm:w-auto max-w-[320px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-xs font-semibold text-slate-900 dark:text-slate-100 truncate cursor-pointer"
          >
            {responses.map((resp, idx) => {
              const rName =
                resp.respondentEmail ||
                resp.respondent ||
                (lang === 'id' ? 'Anonim' : 'Anonymous');
              const rTime = new Date(resp.submittedAt).toLocaleString(
                lang === 'id' ? 'id-ID' : 'en-US'
              );
              return (
                <option key={resp.id} value={idx}>
                  #{idx + 1} — {rName} ({rTime})
                </option>
              );
            })}
          </select>
        </div>

        {/* Center: < [ X ] dari N > Pager */}
        <div
          data-testid="forms-individual-pager"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
        >
          <button
            type="button"
            data-testid="forms-individual-prev-btn"
            disabled={clampedIndex <= 0}
            onClick={() => onSelectIndex(Math.max(0, clampedIndex - 1))}
            title={lang === 'id' ? 'Respons sebelumnya' : 'Previous response'}
            aria-label={lang === 'id' ? 'Respons sebelumnya' : 'Previous response'}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0E1117] hover:bg-slate-100 dark:hover:bg-[#1C202B] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="inline-flex items-center gap-1.5 px-1">
            <input
              type="number"
              min={1}
              max={totalCount}
              data-testid="forms-individual-index-input"
              aria-label={lang === 'id' ? 'Nomor urutan respons' : 'Response index number'}
              value={pageInputText}
              onChange={(e) => setPageInputText(e.target.value)}
              onBlur={commitPageInput}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                  commitPageInput();
                }
              }}
              className="w-12 px-1.5 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-center font-mono font-bold text-xs text-slate-900 dark:text-slate-100 tabular-nums"
            />
            <span className="text-slate-500 dark:text-slate-400">
              {lang === 'id' ? 'dari' : 'of'}
            </span>
            <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
              {totalCount}
            </span>
          </div>

          <button
            type="button"
            data-testid="forms-individual-next-btn"
            disabled={clampedIndex >= totalCount - 1}
            onClick={() => onSelectIndex(Math.min(totalCount - 1, clampedIndex + 1))}
            title={lang === 'id' ? 'Respons berikutnya' : 'Next response'}
            aria-label={lang === 'id' ? 'Respons berikutnya' : 'Next response'}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0E1117] hover:bg-slate-100 dark:hover:bg-[#1C202B] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Right: Print Individual Response & Delete Individual Response */}
        <div className="flex items-center gap-2 ml-auto sm:ml-0">
          <button
            type="button"
            data-testid="forms-individual-print-btn"
            onClick={() => onPrintSingleResponse(activeResponse)}
            title={
              lang === 'id'
                ? 'Pratinjau Cetak & Unduh PDF Satuan'
                : 'Print Preview & Save Single Response PDF'
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/80 dark:bg-blue-500/10 hover:bg-blue-100 dark:hover:bg-blue-500/20 text-blue-700 dark:text-blue-300 text-xs font-semibold cursor-pointer transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Cetak Satuan' : 'Print Response'}</span>
          </button>

          <button
            type="button"
            data-testid="forms-individual-delete-btn"
            onClick={() => setConfirmDeleteOpen(true)}
            title={lang === 'id' ? 'Hapus respons ini' : 'Delete this response'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50/80 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-xs font-semibold cursor-pointer transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Hapus Satuan' : 'Delete'}</span>
          </button>
        </div>
      </div>

      {/* Read-Only Metadata Strip ("Jawaban tidak dapat diedit") */}
      <div className="px-4 py-2.5 rounded-xl bg-slate-100/90 dark:bg-[#161A23] border border-slate-200/80 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
        <div className="inline-flex items-center gap-2 italic text-slate-500 dark:text-slate-400">
          <Lock className="w-3.5 h-3.5 shrink-0 not-italic text-slate-400" />
          <span>
            {lang === 'id' ? 'Jawaban tidak dapat diedit' : 'Responses cannot be edited'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
            {activeResponse.respondentEmail ? (
              <Mail className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            ) : (
              <User className="w-3.5 h-3.5 text-slate-500" />
            )}
            <span>{respondentLabel}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            <Clock className="w-3.5 h-3.5" />
            <span>
              {lang === 'id' ? 'Dikirim' : 'Submitted'} {submittedDateStr}
            </span>
          </span>
        </div>
      </div>

      {/* 1:1 Form Sheet Container */}
      <div
        data-testid="forms-individual-sheet"
        className="max-w-3xl mx-auto space-y-4 pb-6"
        style={{ fontFamily: theme.fontFamily }}
      >
        {/* Form Title & Header Card (1:1 with FormRespondentView) */}
        <div className="rounded-2xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] shadow-xs overflow-hidden">
          {theme.headerMode === 'image' && isSafeFormMediaUrl(theme.bannerImageUrl) ? (
            <div className="h-36 sm:h-44 w-full overflow-hidden bg-slate-100">
              <img
                src={theme.bannerImageUrl}
                alt={title}
                className="w-full h-full object-cover"
              />
            </div>
          ) : (
            <div className="h-3 w-full" style={headerStyle} />
          )}

          <div className="p-5 sm:p-7 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white leading-snug">
                {title}
              </h2>
              <span className="px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/60 text-blue-700 dark:text-blue-300 text-xs font-mono font-bold tabular-nums shrink-0">
                #{clampedIndex + 1} / {totalCount}
              </span>
            </div>

            {cleanFormDescription && (
              <div className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                <MarkdownRenderer markdown={cleanFormDescription} />
              </div>
            )}

            {/* Quiz Score Summary Banner inside 1:1 Header if Quiz Mode is active */}
            {(settings.quizMode || activeResponse.quizScore !== undefined) && (
              <div className="mt-3 p-3.5 rounded-xl border border-amber-200 dark:border-amber-800/50 bg-amber-50/70 dark:bg-amber-950/20 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-300">
                  <Award className="w-4 h-4 text-amber-600" />
                  <span>{lang === 'id' ? 'Skor Kuis Responden' : 'Respondent Quiz Score'}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="text-sm font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                    {activeResponse.quizScore ?? 0} / {activeResponse.quizMaxScore ?? 0}{' '}
                    {lang === 'id' ? 'poin' : 'pts'}
                  </span>
                  {activeResponse.resultSegmentName && (
                    <span className="px-2 py-0.5 rounded bg-amber-200/80 dark:bg-amber-800/60 text-amber-900 dark:text-amber-200 text-[11px] font-semibold">
                      {activeResponse.resultSegmentName}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 1:1 Form Fields & Respondent Answers */}
        {(form.fields || []).map((field) => {
          // Section Break / Section Text Card
          if (field.type === 'page_break' || field.type === 'section_text') {
            return (
              <div
                key={field.id}
                className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] overflow-hidden shadow-2xs"
              >
                <div className="h-1.5" style={{ backgroundColor: theme.accentColor }} />
                <div className="p-5 space-y-1.5">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {field.label}
                  </h3>
                  {field.description && (
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      <MarkdownRenderer markdown={normalizeFormRichText(field.description)} />
                    </div>
                  )}
                </div>
              </div>
            );
          }

          // Standalone Image Block
          if (field.type === 'image') {
            return (
              <div
                key={field.id}
                className="p-5 rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] space-y-3 shadow-2xs"
              >
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">{field.label}</h4>
                {field.description && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">{field.description}</p>
                )}
                {field.imageUrl && isSafeFormMediaUrl(field.imageUrl) && (
                  <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#0E1117] p-2 flex justify-center">
                    <img
                      src={field.imageUrl}
                      alt={field.label}
                      className="max-h-72 object-contain rounded"
                    />
                  </div>
                )}
              </div>
            );
          }

          const qNumber = fieldNumberMap.get(field.id);
          const rawAns = (activeResponse.values[field.id] ?? '').trim();
          const hasCorrectKey = Boolean(settings.quizMode && field.correctAnswer?.trim());
          const isQuizCorrect =
            hasCorrectKey &&
            rawAns.toLowerCase() === (field.correctAnswer || '').trim().toLowerCase();

          return (
            <div
              key={field.id}
              data-testid={`individual-question-card-${field.id}`}
              className="p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] space-y-3 shadow-2xs"
            >
              {/* Question Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white leading-snug">
                    {qNumber !== undefined && (
                      <span className="mr-1.5 text-slate-500 dark:text-slate-400 tabular-nums">
                        {qNumber}.
                      </span>
                    )}
                    <span>{field.label}</span>
                    {field.required && <span className="text-rose-500 ml-1">*</span>}
                  </div>
                  {field.description && (
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      <MarkdownRenderer markdown={normalizeFormRichText(field.description)} />
                    </div>
                  )}
                </div>

                {/* Points / Quiz Status Badge */}
                {settings.quizMode && field.points !== undefined && (
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold tabular-nums shrink-0 ${
                      hasCorrectKey
                        ? isQuizCorrect
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60'
                          : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60'
                        : 'bg-slate-100 dark:bg-[#1C202B] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {hasCorrectKey
                      ? `${isQuizCorrect ? field.points : 0} / ${field.points} ${lang === 'id' ? 'poin' : 'pts'}`
                      : `${field.points} ${lang === 'id' ? 'poin' : 'pts'}`}
                  </span>
                )}
              </div>

              {/* 1:1 Rendered Answer Area */}
              {renderReadOnlyFieldAnswer(field)}

              {/* Optional Quiz Answer Key & Feedback */}
              {hasCorrectKey && (
                <div
                  className={`mt-2 p-3 rounded-lg border text-xs flex items-start gap-2 ${
                    isQuizCorrect
                      ? 'border-emerald-200 dark:border-emerald-800/50 bg-emerald-50/60 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300'
                      : 'border-amber-200 dark:border-amber-800/50 bg-amber-50/60 dark:bg-amber-950/20 text-amber-900 dark:text-amber-300'
                  }`}
                >
                  {isQuizCorrect ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-0.5">
                    <div className="font-semibold">
                      {isQuizCorrect
                        ? lang === 'id'
                          ? 'Jawaban Benar'
                          : 'Correct Answer'
                        : `${lang === 'id' ? 'Kunci Jawaban:' : 'Correct Answer:'} ${field.correctAnswer}`}
                    </div>
                    {field.answerFeedback && (
                      <div className="text-[11px] opacity-90">{field.answerFeedback}</div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Permanent Single-Response Delete Confirmation Modal */}
      {confirmDeleteOpen && (
        <div
          data-testid="forms-individual-delete-confirm-modal"
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-bold text-sm">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'id'
                    ? 'Hapus Respons Satuan Secara Permanen?'
                    : 'Permanently Delete Individual Response?'}
                </span>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <p>
                {lang === 'id'
                  ? `Anda akan menghapus respons #${clampedIndex + 1} dari "${respondentLabel}" (${submittedDateStr}).`
                  : `You are about to delete response #${clampedIndex + 1} from "${respondentLabel}" (${submittedDateStr}).`}
              </p>
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 text-rose-800 dark:text-rose-200 font-medium">
                {lang === 'id'
                  ? 'Tindakan ini bersifat permanen. Respons akan dihapus dari berkas formulir dan tabel database D1 sehingga tidak dapat dipulihkan kembali.'
                  : 'This action is permanent. The response will be removed from both the form document and the D1 database table.'}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#0E1117] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                data-testid="forms-individual-cancel-delete-btn"
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
              >
                {lang === 'id' ? 'Batal' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={deleting}
                data-testid="forms-individual-confirm-delete-btn"
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                {deleting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>{lang === 'id' ? 'Ya, Hapus Permanen' : 'Yes, Delete Permanently'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
