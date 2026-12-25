import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCheck,
  CornerUpLeft,
  MessageCircle,
  Paperclip,
  Pencil,
  Send,
  SkipForward,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type {
  FormAttachedFilePayload,
  FormDataModel,
  FormField,
  FormSettingsConfig,
  FormThemeConfig,
} from '../../types/desk';
import {
  computeChatBubbleTypingDelayMs,
  formatChatBubbleAnswerDisplay,
  isAnswerableFormField,
  normalizeFormRichText,
  validateChatBubbleStepAnswer,
} from '../../utils/formEngine';
import { validateFormFileUpload } from '../../utils/securityPolicy';
import { MarkdownRenderer } from './MarkdownRenderer';

const EMAIL_STEP_ID = '__vz_chat_email__';

interface ChatStepItem {
  key: string;
  kind: 'email' | 'field';
  field?: FormField;
  questionNumber?: number;
  contextBlocks: FormField[];
}

interface ChatAnswerBubble {
  id: string;
  stepKey: string;
  fieldId?: string;
  value: string;
  displayText: string;
  attachment?: FormAttachedFilePayload;
  timestamp: string;
  edited?: boolean;
  superseded?: boolean;
  skipped?: boolean;
  quotedLabel?: string;
  quotedNumber?: number;
}

type ChatTimelineEntry =
  | { id: string; kind: 'question'; stepKey: string }
  | { id: string; kind: 'answer'; bubble: ChatAnswerBubble };

type ComposerMode =
  | { kind: 'active' }
  | { kind: 'quote_reply'; stepKey: string; quotedLabel: string; quotedNumber?: number }
  | { kind: 'edit_bubble'; bubbleId: string; stepKey: string; label: string; number?: number };

interface FormChatBubbleRespondentProps {
  title: string;
  form: FormDataModel;
  orderedFields: FormField[];
  fieldNumberMap: Map<string, number>;
  settings: FormSettingsConfig;
  theme: FormThemeConfig;
  lang: 'id' | 'en';
  values: Record<string, string>;
  setValues: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  attachments: Record<string, FormAttachedFilePayload>;
  setAttachments: React.Dispatch<React.SetStateAction<Record<string, FormAttachedFilePayload>>>;
  respondentEmail: string;
  setRespondentEmail: React.Dispatch<React.SetStateAction<string>>;
  submitting: boolean;
  isEditingSubmitted: boolean;
  secondsLeft: number | null;
  errorMsg: string | null;
  setErrorMsg: React.Dispatch<React.SetStateAction<string | null>>;
  onTriggerFinalSubmit: () => void;
  hasRestoredDraft?: boolean;
  initialChatDraftText?: string;
  onChatDraftTextChange?: (text: string) => void;
}

function formatNowTime(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas unggahan.'));
    reader.readAsDataURL(file);
  });
}

function safeParseJsonObject(raw: string | undefined): Record<string, string | string[]> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export const FormChatBubbleRespondent: React.FC<FormChatBubbleRespondentProps> = ({
  title,
  form,
  orderedFields,
  fieldNumberMap,
  settings,
  theme,
  lang,
  values,
  setValues,
  attachments,
  setAttachments,
  respondentEmail,
  setRespondentEmail,
  submitting,
  isEditingSubmitted,
  secondsLeft,
  errorMsg,
  setErrorMsg,
  onTriggerFinalSubmit,
  hasRestoredDraft = false,
  initialChatDraftText = '',
  onChatDraftTextChange,
}) => {
  // Build linear chat steps: optional email step first, then each answerable field paired with preceding context blocks
  const steps = useMemo<ChatStepItem[]>(() => {
    const list: ChatStepItem[] = [];
    if (settings.collectEmail) {
      list.push({
        key: EMAIL_STEP_ID,
        kind: 'email',
        contextBlocks: [],
      });
    }
    let pendingContext: FormField[] = [];
    for (const f of orderedFields) {
      if (f.type === 'page_break') continue;
      if (!isAnswerableFormField(f)) {
        pendingContext.push(f);
        continue;
      }
      list.push({
        key: f.id,
        kind: 'field',
        field: f,
        questionNumber: fieldNumberMap.get(f.id),
        contextBlocks: pendingContext,
      });
      pendingContext = [];
    }
    return list;
  }, [orderedFields, fieldNumberMap, settings.collectEmail]);

  const stepMap = useMemo(() => new Map(steps.map((s) => [s.key, s])), [steps]);

  // Unified append-only chronological timeline:
  // Questions and answers (including Quote Replies) stay locked in the exact chronological order
  // they were revealed or sent, so earlier Quote Replies never float below newer questions.
  const [timelineEntries, setTimelineEntries] = useState<ChatTimelineEntry[]>(() => {
    if (steps.length === 0) return [];
    if (!isEditingSubmitted && !hasRestoredDraft) {
      return [{ id: `q_${steps[0].key}`, kind: 'question', stepKey: steps[0].key }];
    }
    const initial: ChatTimelineEntry[] = [];
    const nowTime = formatNowTime();
    for (const s of steps) {
      initial.push({ id: `q_${s.key}`, kind: 'question', stepKey: s.key });
      if (s.kind === 'email') {
        const emailVal = respondentEmail.trim();
        if (emailVal) {
          initial.push({
            id: `bub_init_email`,
            kind: 'answer',
            bubble: {
              id: `bub_init_email`,
              stepKey: EMAIL_STEP_ID,
              value: emailVal,
              displayText: emailVal,
              timestamp: nowTime,
            },
          });
        } else if (!isEditingSubmitted) {
          // Stop at first unanswered step when hydrating a saved draft
          break;
        }
      } else if (s.kind === 'field' && s.field) {
        const val = values[s.field.id] || '';
        const att = attachments[s.field.id];
        if (val || att) {
          initial.push({
            id: `bub_init_${s.field.id}`,
            kind: 'answer',
            bubble: {
              id: `bub_init_${s.field.id}`,
              stepKey: s.key,
              fieldId: s.field.id,
              value: val,
              displayText: formatChatBubbleAnswerDisplay(s.field, val, att, lang),
              attachment: att,
              skipped: false,
              timestamp: nowTime,
            },
          });
        } else if (isEditingSubmitted && !s.field.required) {
          initial.push({
            id: `bub_init_${s.field.id}`,
            kind: 'answer',
            bubble: {
              id: `bub_init_${s.field.id}`,
              stepKey: s.key,
              fieldId: s.field.id,
              value: '',
              displayText: formatChatBubbleAnswerDisplay(s.field, '', undefined, lang),
              skipped: true,
              timestamp: nowTime,
            },
          });
        } else if (!isEditingSubmitted) {
          // Stop at first unanswered question so user resumes right here
          break;
        }
      }
    }
    return initial;
  });

  const [isTypingNext, setIsTypingNext] = useState(false);
  const [composerMode, setComposerMode] = useState<ComposerMode>({ kind: 'active' });
  const [draftValue, setDraftValue] = useState(() => (hasRestoredDraft ? initialChatDraftText : ''));
  const [draftOtherText, setDraftOtherText] = useState('');
  const [draftAttachment, setDraftAttachment] = useState<FormAttachedFilePayload | undefined>(undefined);
  const [localError, setLocalError] = useState<string | null>(null);
  const initialDraftConsumedRef = useRef(false);

  const typingTimerRef = useRef<number | null>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);

  // Clean up timer on unmount
  useEffect(() => {
    return () => {
      if (typingTimerRef.current !== null) {
        window.clearTimeout(typingTimerRef.current);
      }
    };
  }, []);

  // Keep timeline in sync if fields are edited in live preview
  useEffect(() => {
    setTimelineEntries((prev) => {
      if (steps.length === 0) return prev.length === 0 ? prev : [];
      const validKeys = new Set(steps.map((s) => s.key));
      const filtered = prev.filter((entry) =>
        entry.kind === 'question' ? validKeys.has(entry.stepKey) : validKeys.has(entry.bubble.stepKey)
      );
      const hasAnyQuestion = filtered.some((e) => e.kind === 'question');
      if (!hasAnyQuestion) {
        return [{ id: `q_${steps[0].key}`, kind: 'question', stepKey: steps[0].key }];
      }
      return filtered.length === prev.length ? prev : filtered;
    });
  }, [steps]);

  const revealedStepKeys = useMemo(() => {
    const set = new Set<string>();
    for (const entry of timelineEntries) {
      if (entry.kind === 'question') set.add(entry.stepKey);
    }
    return set;
  }, [timelineEntries]);

  // Which steps have an active (non-superseded) answer bubble
  const answeredStepKeys = useMemo(() => {
    const set = new Set<string>();
    for (const entry of timelineEntries) {
      if (entry.kind === 'answer' && !entry.bubble.superseded) {
        set.add(entry.bubble.stepKey);
      }
    }
    return set;
  }, [timelineEntries]);

  const allStepsAnswered = steps.length > 0 && steps.every((s) => answeredStepKeys.has(s.key));

  // Determine the currently active unanswered revealed step
  const activeStep: ChatStepItem | null = useMemo(() => {
    if (steps.length === 0 || allStepsAnswered) return null;
    for (let i = timelineEntries.length - 1; i >= 0; i--) {
      const entry = timelineEntries[i];
      if (entry.kind === 'question' && !answeredStepKeys.has(entry.stepKey)) {
        const found = stepMap.get(entry.stepKey);
        if (found) return found;
      }
    }
    return steps.find((s) => !answeredStepKeys.has(s.key)) || null;
  }, [steps, allStepsAnswered, timelineEntries, answeredStepKeys, stepMap]);

  // Determine which step the bottom composer is currently targeting
  const targetStep: ChatStepItem | null = useMemo(() => {
    if (composerMode.kind === 'quote_reply' || composerMode.kind === 'edit_bubble') {
      return stepMap.get(composerMode.stepKey) || null;
    }
    return activeStep;
  }, [composerMode, stepMap, activeStep]);

  // Reset draft whenever active target step changes in normal active mode
  useEffect(() => {
    if (composerMode.kind !== 'active') return;
    setLocalError(null);
    setDraftOtherText('');
    setDraftAttachment(undefined);
    if (!initialDraftConsumedRef.current && hasRestoredDraft && initialChatDraftText) {
      initialDraftConsumedRef.current = true;
      setDraftValue(initialChatDraftText);
      return;
    }
    initialDraftConsumedRef.current = true;
    const prefilledVal =
      targetStep?.kind === 'field' && targetStep.field ? values[targetStep.field.id] || '' : '';
    if (prefilledVal) {
      setDraftValue(prefilledVal);
    } else if (targetStep?.kind === 'field' && targetStep.field?.type === 'ranking') {
      const opts = targetStep.field.options || [];
      setDraftValue(opts.join(' > '));
    } else {
      setDraftValue('');
    }
  }, [targetStep?.key, composerMode.kind]);

  // Report live active composer text back to parent so unsent chat text is auto-saved too
  useEffect(() => {
    if (!onChatDraftTextChange) return;
    if (composerMode.kind !== 'active') return;
    if (targetStep?.kind === 'field' && targetStep.field?.allowAutoSave === false) {
      onChatDraftTextChange('');
      return;
    }
    onChatDraftTextChange(draftValue);
  }, [draftValue, composerMode.kind, targetStep?.key, targetStep?.field?.allowAutoSave, onChatDraftTextChange]);

  // Auto-scroll smoothly when new bubbles or typing indicator appear
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [timelineEntries.length, isTypingNext, allStepsAnswered]);

  const startQuoteReply = (step: ChatStepItem) => {
    if (isTypingNext) return;
    setLocalError(null);
    setErrorMsg(null);
    const label =
      step.kind === 'email'
        ? lang === 'id'
          ? 'Alamat Email Responden'
          : 'Respondent Email Address'
        : step.field?.label || '';
    setComposerMode({
      kind: 'quote_reply',
      stepKey: step.key,
      quotedLabel: label,
      quotedNumber: step.questionNumber,
    });
    if (step.kind === 'field' && step.field?.type === 'ranking') {
      setDraftValue(values[step.field.id] || (step.field.options || []).join(' > '));
    } else {
      setDraftValue('');
    }
    setDraftOtherText('');
    setDraftAttachment(undefined);
  };

  const startEditBubble = (bubble: ChatAnswerBubble) => {
    if (isTypingNext) return;
    const step = stepMap.get(bubble.stepKey);
    if (!step) return;
    setLocalError(null);
    setErrorMsg(null);
    const label =
      step.kind === 'email'
        ? lang === 'id'
          ? 'Alamat Email Responden'
          : 'Respondent Email Address'
        : step.field?.label || '';
    setComposerMode({
      kind: 'edit_bubble',
      bubbleId: bubble.id,
      stepKey: step.key,
      label,
      number: step.questionNumber,
    });
    setDraftValue(bubble.value);
    setDraftAttachment(bubble.attachment);
    setDraftOtherText('');
  };

  const cancelSpecialMode = () => {
    setComposerMode({ kind: 'active' });
    setLocalError(null);
    setDraftValue('');
    setDraftOtherText('');
    setDraftAttachment(undefined);
  };

  const handleFileAttach = async (field: FormField, file: File | null) => {
    if (!file) return;
    setLocalError(null);
    const maxMb = Math.min(5, Math.max(1, field.maxFileSizeMb ?? field.maxFileMb ?? 5));
    const check = validateFormFileUpload({
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      maxSizeMb: maxMb,
    });
    if (!check.valid) {
      setLocalError(
        check.reason ||
          (lang === 'id' ? 'Berkas tidak memenuhi kebijakan keamanan.' : 'File rejected by security policy.')
      );
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const safeName = check.sanitizedFileName || file.name;
      const payload: FormAttachedFilePayload = {
        fileName: safeName,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        dataUrl,
      };
      setDraftAttachment(payload);
      setDraftValue(`${safeName} (${(file.size / 1024).toFixed(1)} KB · ${payload.mimeType})`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Gagal membaca berkas.');
    }
  };

  const handleSendReply = (overrideValue?: string, options?: { skip?: boolean }) => {
    if (!targetStep || isTypingNext) return;
    setLocalError(null);
    setErrorMsg(null);

    const isSkipAction = Boolean(options?.skip);
    const effectiveRaw = isSkipAction
      ? ''
      : overrideValue !== undefined
        ? overrideValue
        : draftValue;

    // Validate email step vs regular field step
    let finalValue = '';
    let finalDisplay = '';
    let finalAttachment: FormAttachedFilePayload | undefined = undefined;
    let finalSkipped = false;

    if (targetStep.kind === 'email') {
      const cleanEmail = effectiveRaw.trim();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
        setLocalError(
          lang === 'id'
            ? 'Masukkan alamat email yang valid sebelum mengirim.'
            : 'Please enter a valid email address before sending.'
        );
        return;
      }
      finalValue = cleanEmail;
      finalDisplay = cleanEmail;
    } else if (targetStep.field) {
      const check = validateChatBubbleStepAnswer(
        targetStep.field,
        effectiveRaw,
        isSkipAction ? undefined : draftAttachment,
        lang,
        { skip: isSkipAction }
      );
      if (!check.ok) {
        setLocalError(check.error);
        return;
      }
      finalValue = check.value;
      finalSkipped = Boolean(check.skipped);
      finalAttachment =
        !finalSkipped && targetStep.field.type === 'file' && draftAttachment
          ? draftAttachment
          : undefined;
      finalDisplay = formatChatBubbleAnswerDisplay(
        targetStep.field,
        finalValue,
        finalAttachment,
        lang
      );
    }

    // Commit value to parent FormRespondentView state
    if (targetStep.kind === 'email') {
      setRespondentEmail(finalValue);
    } else if (targetStep.field) {
      const fid = targetStep.field.id;
      setValues((prev) => ({ ...prev, [fid]: finalValue }));
      if (targetStep.field.type === 'file') {
        setAttachments((prev) => {
          const next = { ...prev };
          if (finalAttachment) {
            next[fid] = finalAttachment;
          } else {
            delete next[fid];
          }
          return next;
        });
      }
    }

    const nowTime = formatNowTime();

    if (composerMode.kind === 'edit_bubble') {
      // In-place quick edit of the right-side bubble (keeps its exact chronological position)
      setTimelineEntries((prev) =>
        prev.map((entry) =>
          entry.kind === 'answer' && entry.bubble.id === composerMode.bubbleId
            ? {
                ...entry,
                bubble: {
                  ...entry.bubble,
                  value: finalValue,
                  displayText: finalDisplay,
                  attachment: finalAttachment,
                  skipped: finalSkipped,
                  edited: true,
                },
              }
            : entry
        )
      );
      setComposerMode({ kind: 'active' });
      setDraftValue('');
      setDraftAttachment(undefined);
      return;
    }

    if (composerMode.kind === 'quote_reply') {
      // Quote-reply appends a new right-side bubble at the CURRENT chronological timestamp
      // and supersedes the previous answer; future questions/answers will append BELOW this bubble.
      const newBubble: ChatAnswerBubble = {
        id: `bub_qr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        stepKey: targetStep.key,
        fieldId: targetStep.field?.id,
        value: finalValue,
        displayText: finalDisplay,
        attachment: finalAttachment,
        skipped: finalSkipped,
        timestamp: nowTime,
        quotedLabel: composerMode.quotedLabel,
        quotedNumber: composerMode.quotedNumber,
      };
      setTimelineEntries((prev) => [
        ...prev.map((entry) =>
          entry.kind === 'answer' &&
          entry.bubble.stepKey === targetStep.key &&
          !entry.bubble.superseded
            ? { ...entry, bubble: { ...entry.bubble, superseded: true } }
            : entry
        ),
        { id: newBubble.id, kind: 'answer', bubble: newBubble },
      ]);
      setComposerMode({ kind: 'active' });
      setDraftValue('');
      setDraftAttachment(undefined);
      return;
    }

    // Standard active step reply -> append right-side bubble chronologically, then show typing indicator before appending next question
    const newBubble: ChatAnswerBubble = {
      id: `bub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      stepKey: targetStep.key,
      fieldId: targetStep.field?.id,
      value: finalValue,
      displayText: finalDisplay,
      attachment: finalAttachment,
      skipped: finalSkipped,
      timestamp: nowTime,
    };
    setTimelineEntries((prev) => [...prev, { id: newBubble.id, kind: 'answer', bubble: newBubble }]);
    setDraftValue('');
    setDraftOtherText('');
    setDraftAttachment(undefined);

    const currentStepIdx = steps.findIndex((s) => s.key === targetStep.key);
    const nextStep =
      currentStepIdx >= 0 && currentStepIdx + 1 < steps.length
        ? steps[currentStepIdx + 1]
        : steps.find((s) => s.key !== targetStep.key && !revealedStepKeys.has(s.key));

    if (nextStep && !revealedStepKeys.has(nextStep.key)) {
      const delayMs = computeChatBubbleTypingDelayMs(nextStep.field, settings);
      setIsTypingNext(true);
      if (typingTimerRef.current !== null) {
        window.clearTimeout(typingTimerRef.current);
      }
      typingTimerRef.current = window.setTimeout(() => {
        setIsTypingNext(false);
        setTimelineEntries((prev) => {
          if (prev.some((e) => e.kind === 'question' && e.stepKey === nextStep.key)) {
            return prev;
          }
          return [...prev, { id: `q_${nextStep.key}`, kind: 'question', stepKey: nextStep.key }];
        });
        typingTimerRef.current = null;
      }, delayMs);
    }
  };

  const renderRightBubble = (bubble: ChatAnswerBubble) => {
    const isSuperseded = Boolean(bubble.superseded);
    const isSkipped = Boolean(bubble.skipped);
    return (
      <div
        key={bubble.id}
        data-testid={`chat-answer-bubble-${bubble.stepKey}`}
        data-bubble-id={bubble.id}
        data-superseded={isSuperseded ? 'true' : 'false'}
        data-skipped={isSkipped ? 'true' : 'false'}
        className="flex justify-end"
      >
        <div className="max-w-[85%] sm:max-w-[78%] flex flex-col items-end gap-1">
          <div
            className={`rounded-2xl rounded-tr-sm px-4 py-2.5 text-sm shadow-sm transition-opacity ${
              isSuperseded ? 'opacity-55' : 'opacity-100'
            } ${isSkipped ? 'bg-slate-200/90 text-slate-700 border border-slate-300/80' : ''}`}
            style={
              isSkipped
                ? undefined
                : {
                    backgroundColor: theme.accentColor,
                    color: '#ffffff',
                  }
            }
          >
            {bubble.quotedLabel && (
              <div
                data-testid={`chat-bubble-quote-header-${bubble.id}`}
                className={`mb-2 rounded-lg border-l-2 px-2.5 py-1.5 text-[11px] leading-snug ${
                  isSkipped
                    ? 'bg-slate-300/50 border-slate-500 text-slate-700'
                    : 'bg-black/15 border-white/80'
                }`}
              >
                <div className="font-bold opacity-95">
                  {lang === 'id' ? 'Membalas' : 'Replying to'}{' '}
                  {bubble.quotedNumber !== undefined ? `#${bubble.quotedNumber}` : ''}
                </div>
                <div className="opacity-85 line-clamp-2">{bubble.quotedLabel}</div>
              </div>
            )}

            <div className={`whitespace-pre-wrap break-words leading-relaxed ${isSkipped ? 'italic' : ''}`}>
              {bubble.displayText}
            </div>

            <div
              className={`mt-1.5 flex items-center justify-end gap-1.5 text-[10px] ${
                isSkipped ? 'text-slate-500' : 'text-white/80'
              }`}
            >
              {isSuperseded && (
                <span className="italic">
                  {lang === 'id' ? 'Digantikan' : 'Superseded'} ·
                </span>
              )}
              {bubble.edited && (
                <span data-testid={`chat-bubble-edited-tag-${bubble.id}`} className="italic">
                  {lang === 'id' ? '(diedit)' : '(edited)'}
                </span>
              )}
              <span className="tabular-nums">{bubble.timestamp}</span>
              <CheckCheck className="w-3.5 h-3.5" />
            </div>
          </div>

          {!isSuperseded && !isTypingNext && (
            <button
              type="button"
              data-testid={`chat-bubble-edit-btn-${bubble.stepKey}`}
              onClick={() => startEditBubble(bubble)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors cursor-pointer"
            >
              <Pencil className="w-3 h-3" />
              <span>{lang === 'id' ? 'Edit jawaban' : 'Edit reply'}</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderComposerInput = () => {
    if (!targetStep) return null;

    // Email step composer
    if (targetStep.kind === 'email') {
      return (
        <div className="flex items-center gap-2">
          <input
            type="email"
            data-testid="chat-composer-text-input"
            value={draftValue}
            onChange={(e) => setDraftValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSendReply();
              }
            }}
            placeholder="nama@domain.com"
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2"
            style={{ ['--tw-ring-color' as string]: theme.accentColor }}
          />
          <button
            type="button"
            data-testid="chat-composer-send-btn"
            onClick={() => handleSendReply()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-white shadow-sm hover:opacity-95 shrink-0 cursor-pointer"
            style={{ backgroundColor: theme.accentColor }}
          >
            <Send className="w-4 h-4" />
            <span>{composerMode.kind === 'edit_bubble' ? (lang === 'id' ? 'Simpan' : 'Save') : (lang === 'id' ? 'Kirim' : 'Send')}</span>
          </button>
        </div>
      );
    }

    const field = targetStep.field!;
    const isOptional = !field.required;
    const sendLabel =
      composerMode.kind === 'edit_bubble'
        ? lang === 'id'
          ? 'Simpan Edit'
          : 'Save Edit'
        : composerMode.kind === 'quote_reply'
          ? lang === 'id'
            ? 'Kirim Balasan'
            : 'Send Reply'
          : lang === 'id'
            ? 'Kirim'
            : 'Send';

    const skipButton = isOptional ? (
      <button
        type="button"
        data-testid="chat-composer-skip-btn"
        onClick={() => handleSendReply('', { skip: true })}
        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-sm font-semibold shrink-0 transition-colors cursor-pointer"
      >
        <SkipForward className="w-4 h-4" />
        <span>{lang === 'id' ? 'Lewati' : 'Skip'}</span>
      </button>
    ) : null;

    const optionalSkipHint = isOptional ? (
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>
          {lang === 'id'
            ? 'Pertanyaan opsional: isi jawaban lalu klik Kirim, atau klik tombol Lewati.'
            : 'Optional question: enter a reply and click Send, or click Skip.'}
        </span>
      </div>
    ) : null;

    // Text-like single-line inputs
    if (
      field.type === 'text' ||
      field.type === 'email' ||
      field.type === 'phone' ||
      field.type === 'url' ||
      field.type === 'number' ||
      field.type === 'integer'
    ) {
      const inputType =
        field.type === 'email'
          ? 'text'
          : field.type === 'phone'
            ? 'tel'
            : field.type === 'url'
              ? 'text'
              : 'text';
      return (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <input
              type={inputType}
              data-testid="chat-composer-text-input"
              value={draftValue}
              onChange={(e) => {
                setDraftValue(e.target.value);
                if (localError) setLocalError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSendReply();
                }
              }}
              placeholder={
                field.placeholder ||
                (isOptional
                  ? lang === 'id'
                    ? 'Ketik jawaban Anda (opsional, atau klik Lewati)...'
                    : 'Type your reply (optional, or click Skip)...'
                  : lang === 'id'
                    ? 'Ketik jawaban Anda lalu tekan Kirim...'
                    : 'Type your answer and press Send...')
              }
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2"
              style={{ ['--tw-ring-color' as string]: theme.accentColor }}
            />
            {skipButton}
            <button
              type="button"
              data-testid="chat-composer-send-btn"
              onClick={() => handleSendReply()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-white shadow-sm hover:opacity-95 shrink-0 cursor-pointer"
              style={{ backgroundColor: theme.accentColor }}
            >
              <Send className="w-4 h-4" />
              <span>{sendLabel}</span>
            </button>
          </div>
          {optionalSkipHint}
        </div>
      );
    }

    // Multi-line paragraph
    if (field.type === 'textarea') {
      return (
        <div className="space-y-2">
          <div className="flex items-end gap-2">
            <textarea
              rows={3}
              data-testid="chat-composer-text-input"
              value={draftValue}
              onChange={(e) => {
                setDraftValue(e.target.value);
                if (localError) setLocalError(null);
                const el = e.currentTarget;
                el.style.height = 'auto';
                el.style.height = `${Math.min(200, Math.max(76, el.scrollHeight + 2))}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  handleSendReply();
                }
              }}
              placeholder={
                field.placeholder ||
                (isOptional
                  ? lang === 'id'
                    ? 'Tulis jawaban panjang (opsional, atau klik Lewati)...'
                    : 'Write your answer (optional, or click Skip)...'
                  : lang === 'id'
                    ? 'Tulis jawaban Anda di sini...'
                    : 'Write your answer here...')
              }
              className="block flex-1 min-w-0 min-h-[76px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-base sm:text-sm leading-relaxed appearance-none resize-y overflow-y-auto focus:outline-none focus:ring-2"
              style={{
                minHeight: '76px',
                ['--tw-ring-color' as string]: theme.accentColor,
              }}
            />
            {skipButton}
            <button
              type="button"
              data-testid="chat-composer-send-btn"
              onClick={() => handleSendReply()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-white shadow-sm hover:opacity-95 shrink-0 cursor-pointer"
              style={{ backgroundColor: theme.accentColor }}
            >
              <Send className="w-4 h-4" />
              <span>{sendLabel}</span>
            </button>
          </div>
          {optionalSkipHint}
        </div>
      );
    }

    // Radio / YesNo choice chips
    if (field.type === 'radio' || field.type === 'yesno') {
      const opts =
        field.options && field.options.length > 0
          ? field.options
          : field.type === 'yesno'
            ? lang === 'id'
              ? ['Ya', 'Tidak']
              : ['Yes', 'No']
            : [];
      const isOther =
        Boolean(field.allowOtherOption) &&
        Boolean(draftValue) &&
        !opts.includes(draftValue) &&
        draftValue !== '.' &&
        draftValue !== '-';

      return (
        <div className="space-y-2.5">
          <div className="flex flex-wrap gap-2">
            {opts.map((opt) => {
              const selected = draftValue === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  data-testid={`chat-option-${opt}`}
                  onClick={() => setDraftValue(opt)}
                  className={`px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-medium transition-all cursor-pointer ${
                    selected
                      ? 'text-white shadow-sm'
                      : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                  }`}
                  style={
                    selected
                      ? { backgroundColor: theme.accentColor, borderColor: theme.accentColor }
                      : undefined
                  }
                >
                  {opt}
                </button>
              );
            })}
            {field.allowOtherOption && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={isOther ? draftValue : draftOtherText}
                  onChange={(e) => {
                    setDraftOtherText(e.target.value);
                    setDraftValue(e.target.value);
                  }}
                  placeholder={lang === 'id' ? 'Lainnya...' : 'Other...'}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900"
                />
              </div>
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex-1">{optionalSkipHint}</div>
            <div className="flex items-center gap-2 shrink-0">
              {skipButton}
              <button
                type="button"
                data-testid="chat-composer-send-btn"
                onClick={() => handleSendReply()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold text-white shadow-sm hover:opacity-95 shrink-0 cursor-pointer"
                style={{ backgroundColor: theme.accentColor }}
              >
                <Send className="w-4 h-4" />
                <span>{sendLabel}</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    // Checkbox multi-select chips
    if (field.type === 'checkbox') {
      const opts = field.options || [];
      const selectedList = draftValue
        ? draftValue
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
      const toggleOpt = (opt: string) => {
        const next = selectedList.includes(opt)
          ? selectedList.filter((x) => x !== opt)
          : [...selectedList, opt];
        setDraftValue(next.join(', '));
      };
      return (
        <div className="space-y-2.5">
          <div className="flex flex-wrap gap-2">
            {opts.map((opt) => {
              const checked = selectedList.includes(opt);
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => toggleOpt(opt)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium transition-all cursor-pointer ${
                    checked
                      ? 'text-white shadow-sm'
                      : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                  }`}
                  style={
                    checked
                      ? { backgroundColor: theme.accentColor, borderColor: theme.accentColor }
                      : undefined
                  }
                >
                  {checked && <Check className="w-3.5 h-3.5" />}
                  <span>{opt}</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex-1">{optionalSkipHint}</div>
            <div className="flex items-center gap-2 shrink-0">
              {skipButton}
              <button
                type="button"
                data-testid="chat-composer-send-btn"
                onClick={() => handleSendReply()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold text-white shadow-sm hover:opacity-95 shrink-0 cursor-pointer"
                style={{ backgroundColor: theme.accentColor }}
              >
                <Send className="w-4 h-4" />
                <span>{sendLabel}</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    // Dropdown select
    if (field.type === 'select') {
      return (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <select
              value={draftValue}
              onChange={(e) => setDraftValue(e.target.value)}
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm"
            >
              <option value="">{lang === 'id' ? '-- Pilih opsi --' : '-- Choose option --'}</option>
              {(field.options || []).map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
            {skipButton}
            <button
              type="button"
              data-testid="chat-composer-send-btn"
              onClick={() => handleSendReply()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-white shadow-sm hover:opacity-95 shrink-0 cursor-pointer"
              style={{ backgroundColor: theme.accentColor }}
            >
              <Send className="w-4 h-4" />
              <span>{sendLabel}</span>
            </button>
          </div>
          {optionalSkipHint}
        </div>
      );
    }

    // Star rating
    if (field.type === 'rating') {
      const maxStars = Math.min(10, Math.max(3, field.scaleMax ?? 5));
      const current = Number(draftValue || 0);
      return (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {Array.from({ length: maxStars }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setDraftValue(String(n))}
                  className="p-1.5 rounded-lg hover:bg-amber-50 transition-transform hover:scale-110 cursor-pointer"
                  aria-label={`${n} stars`}
                >
                  <Star
                    className={`w-6 h-6 ${
                      n <= current ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                    }`}
                  />
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {skipButton}
              <button
                type="button"
                data-testid="chat-composer-send-btn"
                onClick={() => handleSendReply()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold text-white shadow-sm hover:opacity-95 shrink-0 cursor-pointer"
                style={{ backgroundColor: theme.accentColor }}
              >
                <Send className="w-4 h-4" />
                <span>{sendLabel}</span>
              </button>
            </div>
          </div>
          {optionalSkipHint}
        </div>
      );
    }

    // Linear scale & NPS
    if (field.type === 'linear_scale' || field.type === 'nps') {
      const min = field.type === 'nps' ? 0 : (field.scaleMin ?? 1);
      const max = field.type === 'nps' ? 10 : (field.scaleMax ?? 5);
      const nums = Array.from({ length: Math.max(1, max - min + 1) }, (_, i) => min + i);
      return (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {nums.map((n) => {
              const selected = draftValue === String(n);
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => setDraftValue(String(n))}
                  className={`w-9 h-9 rounded-lg border text-xs font-bold tabular-nums transition-all cursor-pointer ${
                    selected
                      ? 'text-white shadow-sm'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                  style={
                    selected
                      ? { backgroundColor: theme.accentColor, borderColor: theme.accentColor }
                      : undefined
                  }
                >
                  {n}
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex-1">{optionalSkipHint}</div>
            <div className="flex items-center gap-2 shrink-0">
              {skipButton}
              <button
                type="button"
                data-testid="chat-composer-send-btn"
                onClick={() => handleSendReply()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold text-white shadow-sm hover:opacity-95 shrink-0 cursor-pointer"
                style={{ backgroundColor: theme.accentColor }}
              >
                <Send className="w-4 h-4" />
                <span>{sendLabel}</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    // Ranking
    if (field.type === 'ranking') {
      const baseOptions = field.options || [];
      const currentOrder = draftValue
        ? draftValue
            .split(' > ')
            .map((s) => s.trim())
            .filter((s) => baseOptions.includes(s))
        : [];
      const ordered =
        currentOrder.length === baseOptions.length ? currentOrder : [...baseOptions];
      const moveRank = (idx: number, dir: -1 | 1) => {
        const nextIdx = idx + dir;
        if (nextIdx < 0 || nextIdx >= ordered.length) return;
        const next = [...ordered];
        [next[idx], next[nextIdx]] = [next[nextIdx], next[idx]];
        setDraftValue(next.join(' > '));
      };
      return (
        <div className="space-y-2">
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {ordered.map((item, idx) => (
              <div
                key={item}
                className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
              >
                <span className="font-medium text-slate-800">
                  {idx + 1}. {item}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveRank(idx, -1)}
                    className="p-1 rounded border border-slate-200 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === ordered.length - 1}
                    onClick={() => moveRank(idx, 1)}
                    className="p-1 rounded border border-slate-200 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex-1">{optionalSkipHint}</div>
            <div className="flex items-center gap-2 shrink-0">
              {skipButton}
              <button
                type="button"
                data-testid="chat-composer-send-btn"
                onClick={() => handleSendReply(ordered.join(' > '))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold text-white shadow-sm hover:opacity-95 shrink-0 cursor-pointer"
                style={{ backgroundColor: theme.accentColor }}
              >
                <Send className="w-4 h-4" />
                <span>{sendLabel}</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    // Grids (MC Grid & Checkbox Grid)
    if (field.type === 'mc_grid' || field.type === 'checkbox_grid') {
      const rows = field.gridRows || [];
      const cols = field.gridCols || [];
      const parsed = safeParseJsonObject(draftValue);
      const isCheckbox = field.type === 'checkbox_grid';
      return (
        <div className="space-y-2">
          <div className="overflow-x-auto max-h-48 border border-slate-200 rounded-xl bg-white">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="text-left py-1.5 px-2.5 font-semibold text-slate-600" />
                  {cols.map((col) => (
                    <th key={col} className="text-center py-1.5 px-2 font-semibold text-slate-700">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const rowVal = parsed[row];
                  const rowArr = Array.isArray(rowVal) ? rowVal : [];
                  return (
                    <tr key={row}>
                      <td className="py-1.5 px-2.5 font-medium text-slate-800">{row}</td>
                      {cols.map((col) => {
                        const checked = isCheckbox ? rowArr.includes(col) : rowVal === col;
                        return (
                          <td key={col} className="text-center py-1.5 px-2">
                            <input
                              type={isCheckbox ? 'checkbox' : 'radio'}
                              name={`chat_grid_${field.id}_${row}`}
                              checked={checked}
                              onChange={() => {
                                if (isCheckbox) {
                                  const nextArr = checked
                                    ? rowArr.filter((c) => c !== col)
                                    : [...rowArr, col];
                                  setDraftValue(JSON.stringify({ ...parsed, [row]: nextArr }));
                                } else {
                                  setDraftValue(JSON.stringify({ ...parsed, [row]: col }));
                                }
                              }}
                              className="w-3.5 h-3.5"
                              style={{ accentColor: theme.accentColor }}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex-1">{optionalSkipHint}</div>
            <div className="flex items-center gap-2 shrink-0">
              {skipButton}
              <button
                type="button"
                data-testid="chat-composer-send-btn"
                onClick={() => handleSendReply()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold text-white shadow-sm hover:opacity-95 shrink-0 cursor-pointer"
                style={{ backgroundColor: theme.accentColor }}
              >
                <Send className="w-4 h-4" />
                <span>{sendLabel}</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    // Date / Time / DateTime
    if (field.type === 'date' || field.type === 'time' || field.type === 'datetime') {
      const htmlType = field.type === 'datetime' ? 'datetime-local' : field.type;
      return (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <input
              type={htmlType}
              value={draftValue}
              onChange={(e) => setDraftValue(e.target.value)}
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm"
            />
            {skipButton}
            <button
              type="button"
              data-testid="chat-composer-send-btn"
              onClick={() => handleSendReply()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-white shadow-sm hover:opacity-95 shrink-0 cursor-pointer"
              style={{ backgroundColor: theme.accentColor }}
            >
              <Send className="w-4 h-4" />
              <span>{sendLabel}</span>
            </button>
          </div>
          {optionalSkipHint}
        </div>
      );
    }

    // File Upload
    if (field.type === 'file') {
      return (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {draftAttachment ? (
              <div className="flex-1 flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-xs text-emerald-900">
                <div className="flex items-center gap-2 min-w-0">
                  <Paperclip className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="truncate font-semibold">{draftAttachment.fileName}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDraftAttachment(undefined);
                    setDraftValue('');
                  }}
                  className="p-1 text-rose-600 hover:bg-rose-100 rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <label className="flex-1 flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border border-dashed border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                <Paperclip className="w-4 h-4 text-slate-500" />
                <span>
                  {lang === 'id' ? 'Pilih berkas untuk dilampirkan...' : 'Choose file to attach...'}
                </span>
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => void handleFileAttach(field, e.target.files?.[0] || null)}
                />
              </label>
            )}
            {skipButton}
            <button
              type="button"
              data-testid="chat-composer-send-btn"
              onClick={() => handleSendReply()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-white shadow-sm hover:opacity-95 shrink-0 cursor-pointer"
              style={{ backgroundColor: theme.accentColor }}
            >
              <Send className="w-4 h-4" />
              <span>{sendLabel}</span>
            </button>
          </div>
          {optionalSkipHint}
        </div>
      );
    }

    return null;
  };

  if (steps.length === 0) {
    return (
      <div
        className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500"
        style={{ backgroundColor: theme.cardColor || '#ffffff' }}
      >
        {lang === 'id'
          ? 'Belum ada pertanyaan pada formulir ini.'
          : 'No questions added to this form yet.'}
      </div>
    );
  }

  return (
    <div
      data-testid="form-chat-bubble-container"
      className="rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden flex flex-col"
      style={{ backgroundColor: theme.cardColor || '#ffffff' }}
    >
      {/* Subtle Chat Conversation Top Bar */}
      <div className="px-4 sm:px-5 py-3 border-b border-slate-200/80 bg-slate-50/90 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-full flex items-center justify-center text-white shrink-0 shadow-xs"
            style={{ backgroundColor: theme.accentColor }}
          >
            <MessageCircle className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">{title}</div>
            <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>
                {isTypingNext
                  ? lang === 'id'
                    ? 'Sedang mengetik pertanyaan berikutnya...'
                    : 'Typing next question...'
                  : allStepsAnswered
                    ? lang === 'id'
                      ? 'Semua pertanyaan selesai dijawab · Siap dikirim'
                      : 'All questions answered · Ready to submit'
                    : lang === 'id'
                      ? `Percakapan interaktif · ${answeredStepKeys.size}/${steps.length} terjawab`
                      : `Interactive chat · ${answeredStepKeys.size}/${steps.length} answered`}
              </span>
            </div>
          </div>
        </div>
        <span className="text-[11px] font-semibold tabular-nums text-slate-500 shrink-0">
          {answeredStepKeys.size} / {steps.length}
        </span>
      </div>

      {/* Chat Stream Viewport */}
      <div
        data-testid="form-chat-bubble-stream"
        className="p-4 sm:p-5 space-y-4 max-h-[540px] overflow-y-auto bg-slate-50/50"
      >
        {/* Intro Host Bubble */}
        <div className="flex items-start gap-2.5">
          <div
            className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 mt-0.5"
            style={{ backgroundColor: theme.accentColor }}
          >
            VZ
          </div>
          <div className="max-w-[85%] sm:max-w-[78%] rounded-2xl rounded-tl-sm bg-white border border-slate-200/90 px-4 py-2.5 shadow-xs text-xs sm:text-sm text-slate-700 leading-relaxed">
            {lang === 'id'
              ? 'Halo! Jawab pertanyaan satu per satu melalui kolom di bawah. Anda dapat membalas/mengutip gelembung sebelumnya untuk mengganti jawaban atau menekan Edit pada gelembung jawaban Anda.'
              : 'Hello! Reply to each question one by one below. You can quote-reply any previous question to overwrite your answer, or click Edit on your reply bubble.'}
          </div>
        </div>

        {/* Unified Chronological Timeline Stream (Questions + Answers + Quote Replies in Exact Send Order) */}
        {timelineEntries.map((entry) => {
          if (entry.kind === 'answer') {
            return renderRightBubble(entry.bubble);
          }

          const step = stepMap.get(entry.stepKey);
          if (!step) return null;
          const isEmail = step.kind === 'email';
          const field = step.field;
          const isAnswered = answeredStepKeys.has(step.key);
          const cleanFieldDesc =
            field && (field.showDescription || field.type === 'section_text')
              ? normalizeFormRichText(field.description)
              : '';

          return (
            <React.Fragment key={entry.id}>
              {/* Preceding Context Blocks (Section Text / Image) as Left Host Bubbles */}
              {step.contextBlocks.map((ctx) => (
                <div key={ctx.id} className="flex items-start gap-2.5">
                  <div
                    className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 mt-0.5"
                    style={{ backgroundColor: theme.accentColor }}
                  >
                    VZ
                  </div>
                  <div className="max-w-[85%] sm:max-w-[78%] rounded-2xl rounded-tl-sm bg-white border border-slate-200/90 px-4 py-3 shadow-xs space-y-2">
                    {ctx.label && (
                      <div className="text-xs sm:text-sm font-bold text-slate-900">{ctx.label}</div>
                    )}
                    {ctx.description && (
                      <div className="text-xs text-slate-600">
                        <MarkdownRenderer
                          markdown={normalizeFormRichText(ctx.description)}
                          compact
                          lightSurface
                        />
                      </div>
                    )}
                    {ctx.type === 'image' && ctx.imageUrl && (
                      <img
                        src={ctx.imageUrl}
                        alt={ctx.label || 'Form illustration'}
                        className="rounded-lg max-h-56 object-contain border border-slate-200"
                      />
                    )}
                  </div>
                </div>
              ))}

              {/* Left Question Bubble */}
              <div
                data-testid={`chat-question-bubble-${step.key}`}
                className="flex items-start gap-2.5"
              >
                <div
                  className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 mt-0.5"
                  style={{ backgroundColor: theme.accentColor }}
                >
                  {isEmail ? '@' : step.questionNumber ?? 'Q'}
                </div>
                <div className="max-w-[85%] sm:max-w-[78%] space-y-1">
                  <div className="rounded-2xl rounded-tl-sm bg-white border border-slate-200/90 px-4 py-3 shadow-xs space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-semibold text-slate-900 leading-snug">
                        {!isEmail && !settings.hideQuestionNumbers && step.questionNumber !== undefined && (
                          <span
                            className="mr-1.5 font-bold tabular-nums"
                            style={{ color: theme.accentColor }}
                          >
                            {step.questionNumber}.
                          </span>
                        )}
                        <span>
                          {isEmail
                            ? lang === 'id'
                              ? 'Apa alamat email Anda?'
                              : 'What is your email address?'
                            : field?.label}
                        </span>
                        {(isEmail || field?.required) && (
                          <span className="text-rose-500 ml-1">*</span>
                        )}
                      </div>
                      {!isEmail &&
                        settings.quizMode &&
                        typeof field?.points === 'number' &&
                        field.points > 0 && (
                          <span className="text-[11px] font-semibold tabular-nums text-slate-500 shrink-0">
                            {field.points} {lang === 'id' ? 'poin' : 'pts'}
                          </span>
                        )}
                    </div>

                    {cleanFieldDesc && (
                      <div className="text-xs text-slate-500 leading-relaxed">
                        <MarkdownRenderer markdown={cleanFieldDesc} compact lightSurface />
                      </div>
                    )}

                    {!isEmail && field && !field.required && (
                      <div className="text-[11px] text-slate-400">
                        {lang === 'id'
                          ? 'Opsional · Klik tombol Lewati jika tidak ingin mengisi'
                          : 'Optional · Click Skip if you prefer to leave this blank'}
                      </div>
                    )}
                  </div>

                  {/* Quote/Reply trigger on answered questions (WhatsApp/Telegram/LINE style) */}
                  {isAnswered && !isTypingNext && (
                    <button
                      type="button"
                      data-testid={`chat-bubble-reply-btn-${step.key}`}
                      onClick={() => startQuoteReply(step)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors cursor-pointer"
                    >
                      <CornerUpLeft className="w-3 h-3" />
                      <span>
                        {lang === 'id' ? 'Balas / Kutip (timpa jawaban)' : 'Quote Reply (overwrite)'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </React.Fragment>
          );
        })}

        {/* Typing Indicator Animation Bubble */}
        {isTypingNext && (
          <div
            data-testid="chat-bubble-typing-indicator"
            className="flex items-start gap-2.5"
          >
            <div
              className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 mt-0.5"
              style={{ backgroundColor: theme.accentColor }}
            >
              VZ
            </div>
            <div className="rounded-2xl rounded-tl-sm bg-white border border-slate-200/90 px-4 py-3 shadow-xs inline-flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full animate-bounce"
                style={{ backgroundColor: theme.accentColor, animationDelay: '0ms' }}
              />
              <span
                className="w-2 h-2 rounded-full animate-bounce"
                style={{ backgroundColor: theme.accentColor, animationDelay: '150ms' }}
              />
              <span
                className="w-2 h-2 rounded-full animate-bounce"
                style={{ backgroundColor: theme.accentColor, animationDelay: '300ms' }}
              />
            </div>
          </div>
        )}

        {/* Completion Host Bubble when all steps are answered */}
        {allStepsAnswered && !isTypingNext && (
          <div className="flex items-start gap-2.5">
            <div
              className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 mt-0.5"
              style={{ backgroundColor: theme.accentColor }}
            >
              ✓
            </div>
            <div className="max-w-[85%] sm:max-w-[78%] rounded-2xl rounded-tl-sm bg-emerald-50 border border-emerald-200 px-4 py-3 shadow-xs text-xs sm:text-sm text-emerald-900 leading-relaxed">
              {lang === 'id'
                ? 'Semua pertanyaan sudah terjawab! Periksa kembali percakapan di atas (Anda masih bisa klik Balas/Kutip atau Edit jawaban), lalu tekan tombol kirim di bawah untuk menyimpan respons.'
                : 'All questions are answered! Review your replies above (you can still Quote Reply or Edit any answer), then press the submit button below.'}
            </div>
          </div>
        )}

        <div ref={chatBottomRef} />
      </div>

      {/* Bottom Interactive Composer / Final Submit Bar */}
      <div className="border-t border-slate-200/90 bg-white p-3.5 sm:p-4 space-y-2.5">
        {/* Quote-Reply or Quick-Edit Context Banner */}
        {composerMode.kind === 'quote_reply' && (
          <div
            data-testid="chat-composer-quote-banner"
            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-blue-50 border-l-4 text-xs text-slate-700"
            style={{ borderLeftColor: theme.accentColor }}
          >
            <div className="min-w-0">
              <div className="font-bold text-slate-900">
                {lang === 'id'
                  ? `Membalas (Quote Reply) ${
                      composerMode.quotedNumber !== undefined ? `#${composerMode.quotedNumber}` : ''
                    } — menimpa jawaban sebelumnya`
                  : `Quote Replying ${
                      composerMode.quotedNumber !== undefined ? `#${composerMode.quotedNumber}` : ''
                    } — overwrites previous answer`}
              </div>
              <div className="truncate text-[11px] text-slate-600">{composerMode.quotedLabel}</div>
            </div>
            <button
              type="button"
              onClick={cancelSpecialMode}
              className="p-1 rounded-lg hover:bg-blue-100 text-slate-500 cursor-pointer shrink-0"
              aria-label="Cancel quote reply"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {composerMode.kind === 'edit_bubble' && (
          <div
            data-testid="chat-composer-edit-banner"
            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50 border-l-4 border-amber-500 text-xs text-amber-950"
          >
            <div className="min-w-0">
              <div className="font-bold">
                {lang === 'id'
                  ? `Mengedit jawaban ${
                      composerMode.number !== undefined ? `#${composerMode.number}` : ''
                    }`
                  : `Editing reply ${
                      composerMode.number !== undefined ? `#${composerMode.number}` : ''
                    }`}
              </div>
              <div className="truncate text-[11px] text-amber-800">{composerMode.label}</div>
            </div>
            <button
              type="button"
              onClick={cancelSpecialMode}
              className="p-1 rounded-lg hover:bg-amber-100 text-amber-700 cursor-pointer shrink-0"
              aria-label="Cancel edit"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {(localError || errorMsg) && (
          <div
            data-testid="chat-composer-error"
            className="flex items-center gap-2 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{localError || errorMsg}</span>
          </div>
        )}

        {isTypingNext ? (
          <div className="text-center py-2 text-xs text-slate-500 font-medium">
            {lang === 'id'
              ? 'Menyiapkan pertanyaan berikutnya...'
              : 'Preparing the next question...'}
          </div>
        ) : targetStep ? (
          renderComposerInput()
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-600">
              {lang === 'id'
                ? 'Siap mengirim semua jawaban ke formulir?'
                : 'Ready to submit all your answers?'}
            </span>
            <button
              type="button"
              data-testid="chat-bubble-final-submit-btn"
              disabled={submitting || secondsLeft === 0}
              onClick={onTriggerFinalSubmit}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: theme.accentColor }}
            >
              <Send className="w-4 h-4" />
              <span>
                {submitting
                  ? lang === 'id'
                    ? 'Mengirim...'
                    : 'Submitting...'
                  : isEditingSubmitted
                    ? lang === 'id'
                      ? 'Simpan Perubahan Respons'
                      : 'Update Response'
                    : settings.submitButtonLabel?.trim() ||
                      form.submitLabel ||
                      (lang === 'id' ? 'Kirim Formulir' : 'Submit Form')}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
