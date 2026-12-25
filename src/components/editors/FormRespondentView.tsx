import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  Copy,
  Edit3,
  ExternalLink,
  HardDrive,
  Paperclip,
  RotateCcw,
  Send,
  Star,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  FormAttachedFilePayload,
  FormDataModel,
  FormField,
  FormResponseRecord,
} from '../../types/desk';
import { MarkdownRenderer } from './MarkdownRenderer';
import { FormChatBubbleRespondent } from './FormChatBubbleRespondent';
import {
  clearFormDraftCloud,
  clearFormDraftLocal,
  fetchFormDraftCloud,
  filterAutoSavableDraftPayload,
  hasMeaningfulFormDraft,
  loadFormDraftLocal,
  mergeFormDraftSnapshots,
  saveFormDraftCloud,
  saveFormDraftLocal,
} from '../../utils/formDraftEngine';
import {
  computeFormResponseAnalytics,
  evaluateFormAcceptanceGate,
  gradeFormSubmission,
  isAnswerableFormField,
  normalizeFormRichText,
  normalizeFormSettings,
  normalizeFormTheme,
  resolveFormSurfaceStyle,
  splitFieldsIntoPages,
  type QuizGradeSummary,
} from '../../utils/formEngine';
import { validateFormFileUpload, validateFormResponseFields } from '../../utils/securityPolicy';

export interface FormSubmitPayload {
  respondent: string;
  respondentEmail?: string;
  values: Record<string, string>;
  attachments?: Record<string, FormAttachedFilePayload>;
  personalKey?: string;
}

export interface FormSubmitResult {
  response?: FormResponseRecord;
  editToken?: string;
  quizSummary?: QuizGradeSummary;
}

interface FormRespondentViewProps {
  docId?: string;
  title: string;
  form: FormDataModel;
  lang: 'id' | 'en';
  publicUrl?: string;
  personalKey?: string | null;
  isPreview?: boolean;
  isAuthenticated?: boolean;
  bearerToken?: string | null;
  getAuth0AccessToken?: (forceRefresh?: boolean) => Promise<string | null>;
  isPubliclyPublished?: boolean;
  onSubmit: (payload: FormSubmitPayload) => Promise<FormSubmitResult | void>;
  onUpdateResponse?: (
    responseId: string,
    editToken: string,
    payload: FormSubmitPayload
  ) => Promise<FormSubmitResult | void>;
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

const PARAGRAPH_MIN_HEIGHT_PX = 120;
const PARAGRAPH_MAX_AUTO_HEIGHT_PX = 420;

interface FormParagraphTextareaProps {
  fieldId: string;
  value: string;
  placeholder: string;
  accentColor: string;
  onChange: (nextValue: string) => void;
}

const FormParagraphTextarea: React.FC<FormParagraphTextareaProps> = ({
  fieldId,
  value,
  placeholder,
  accentColor,
  onChange,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(
      PARAGRAPH_MAX_AUTO_HEIGHT_PX,
      Math.max(PARAGRAPH_MIN_HEIGHT_PX, el.scrollHeight + 2)
    );
    el.style.height = `${nextHeight}px`;
  }, [value, fieldId]);

  return (
    <textarea
      ref={textareaRef}
      rows={4}
      data-testid={`form-textarea-${fieldId}`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="block w-full min-h-[120px] px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-base sm:text-sm leading-relaxed appearance-none resize-y overflow-y-auto focus:outline-none focus:ring-2"
      style={{
        minHeight: `${PARAGRAPH_MIN_HEIGHT_PX}px`,
        ['--tw-ring-color' as string]: accentColor,
      }}
    />
  );
};

export const FormRespondentView: React.FC<FormRespondentViewProps> = ({
  docId,
  title,
  form,
  lang,
  publicUrl,
  personalKey,
  isPreview = false,
  isAuthenticated = false,
  bearerToken = null,
  getAuth0AccessToken,
  isPubliclyPublished = true,
  onSubmit,
  onUpdateResponse,
}) => {
  const settings = useMemo(() => normalizeFormSettings(form), [form]);
  const theme = useMemo(() => normalizeFormTheme(form), [form]);

  // Session-stable shuffled field order when shuffleQuestions is ON
  const [shuffleSeed] = useState(() => Math.floor(Math.random() * 100000));
  const orderedFields = useMemo(() => {
    const src = form.fields || [];
    if (!settings.shuffleQuestions || isPreview) return src;
    // Shuffle answerable fields within each page segment so page breaks stay intact
    const result: FormField[] = [];
    let chunk: FormField[] = [];
    const flushChunk = () => {
      if (chunk.length <= 1) {
        result.push(...chunk);
      } else {
        const copy = [...chunk];
        let s = shuffleSeed;
        for (let i = copy.length - 1; i > 0; i--) {
          s = (s * 1664525 + 1013904223) % 4294967296;
          const j = s % (i + 1);
          [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        result.push(...copy);
      }
      chunk = [];
    };
    for (const f of src) {
      if (f.type === 'page_break' || f.type === 'section_text') {
        flushChunk();
        result.push(f);
      } else {
        chunk.push(f);
      }
    }
    flushChunk();
    return result;
  }, [form.fields, settings.shuffleQuestions, isPreview, shuffleSeed]);

  const pages = useMemo(
    () => splitFieldsIntoPages(orderedFields, settings.visualizationMode),
    [orderedFields, settings.visualizationMode]
  );

  // Numbering map for answerable questions
  const fieldNumberMap = useMemo(() => {
    const map = new Map<string, number>();
    let n = 1;
    for (const f of orderedFields) {
      if (isAnswerableFormField(f)) {
        map.set(f.id, n++);
      }
    }
    return map;
  }, [orderedFields]);

  const [respondentEmail, setRespondentEmail] = useState('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [otherInputs, setOtherInputs] = useState<Record<string, string>>({});
  const [attachments, setAttachments] = useState<Record<string, FormAttachedFilePayload>>({});
  const [pageIdx, setPageIdx] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedRecord, setSubmittedRecord] = useState<FormResponseRecord | null>(null);
  const [editToken, setEditToken] = useState<string | null>(null);
  const [isEditingSubmitted, setIsEditingSubmitted] = useState(false);
  const [localQuizSummary, setLocalQuizSummary] = useState<QuizGradeSummary | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [hasSubmittedSession, setHasSubmittedSession] = useState(false);

  // Auto-save respondent draft state (Cloud Sync for logged-in users + durable localStorage/IndexedDB for guests)
  const draftStorageKey = useMemo(() => {
    const base = docId || publicUrl || title || 'default';
    return base.replace(/[^a-zA-Z0-9:_-]/g, '_').slice(0, 120);
  }, [docId, publicUrl, title]);
  const [draftHydrated, setDraftHydrated] = useState(false);
  const [draftHydrationVersion, setDraftHydrationVersion] = useState(0);
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false);
  const [chatDraftText, setChatDraftText] = useState('');
  const [draftSaveState, setDraftSaveState] = useState<'idle' | 'saving' | 'saved_cloud' | 'saved_local'>('idle');
  const [draftLastSavedLabel, setDraftLastSavedLabel] = useState<string | null>(null);

  const resolveBearerToken = useCallback(async (): Promise<string | null> => {
    if (bearerToken) return bearerToken;
    if (getAuth0AccessToken) {
      try {
        return await getAuth0AccessToken(false);
      } catch {
        return null;
      }
    }
    return null;
  }, [bearerToken, getAuth0AccessToken]);

  const latestDraftInputRef = useRef({
    values,
    otherInputs,
    respondentEmail,
    pageIdx,
    chatDraftText,
    orderedFields,
    settings,
    isAuthenticated,
    docId,
    draftStorageKey,
    isPreview,
    submittedRecord,
    isEditingSubmitted,
  });
  latestDraftInputRef.current = {
    values,
    otherInputs,
    respondentEmail,
    pageIdx,
    chatDraftText,
    orderedFields,
    settings,
    isAuthenticated,
    docId,
    draftStorageKey,
    isPreview,
    submittedRecord,
    isEditingSubmitted,
  };

  // Hydrate saved draft once per form/auth state when auto-save is enabled
  useEffect(() => {
    if (isPreview || !settings.allowSaveDraft) {
      setDraftHydrated(true);
      setDraftSaveState('idle');
      return;
    }
    let cancelled = false;
    setDraftHydrated(false);

    const hydrate = async () => {
      const localDraft = await loadFormDraftLocal(draftStorageKey);
      let cloudDraft = null;
      if (isAuthenticated && docId) {
        const token = await resolveBearerToken();
        if (token) {
          cloudDraft = await fetchFormDraftCloud(docId, token);
        }
      }
      if (cancelled) return;

      const merged = mergeFormDraftSnapshots(localDraft, cloudDraft);
      if (merged.draft) {
        const filtered = filterAutoSavableDraftPayload(orderedFields, settings, merged.draft);
        if (hasMeaningfulFormDraft(filtered)) {
          setValues(filtered.values);
          setOtherInputs(filtered.otherInputs);
          if (settings.collectEmail && filtered.respondentEmail) {
            setRespondentEmail(filtered.respondentEmail);
          }
          setPageIdx(Math.min(Math.max(0, pages.length - 1), filtered.pageIdx || 0));
          setChatDraftText(filtered.chatDraftText || '');
          setHasRestoredDraft(true);
          setDraftHydrationVersion((v) => v + 1);
          setDraftSaveState(merged.source === 'cloud' || isAuthenticated ? 'saved_cloud' : 'saved_local');
          const ts = new Date(filtered.updatedAt || Date.now());
          setDraftLastSavedLabel(
            ts.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          );
          // Mirror cloud draft locally so offline reloads stay in sync too
          if (merged.source === 'cloud') {
            void saveFormDraftLocal(draftStorageKey, filtered);
          }
        }
      }
      setDraftHydrated(true);
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [draftStorageKey, docId, isAuthenticated, isPreview, settings.allowSaveDraft, resolveBearerToken]);

  const persistCurrentDraftNow = useCallback(async () => {
    const snap = latestDraftInputRef.current;
    if (
      snap.isPreview ||
      !snap.settings.allowSaveDraft ||
      snap.submittedRecord ||
      snap.isEditingSubmitted
    ) {
      return;
    }
    const filtered = filterAutoSavableDraftPayload(snap.orderedFields, snap.settings, {
      values: snap.values,
      otherInputs: snap.otherInputs,
      respondentEmail: snap.respondentEmail,
      pageIdx: snap.pageIdx,
      chatDraftText: snap.chatDraftText,
      updatedAt: Date.now(),
    });
    if (!hasMeaningfulFormDraft(filtered)) {
      await clearFormDraftLocal(snap.draftStorageKey);
      if (snap.isAuthenticated && snap.docId) {
        const token = await resolveBearerToken();
        if (token) {
          void clearFormDraftCloud(snap.docId, token);
        }
      }
      setDraftSaveState('idle');
      setDraftLastSavedLabel(null);
      return;
    }

    setDraftSaveState('saving');
    await saveFormDraftLocal(snap.draftStorageKey, filtered);
    let syncedCloud = false;
    if (snap.isAuthenticated && snap.docId) {
      const token = await resolveBearerToken();
      if (token) {
        syncedCloud = await saveFormDraftCloud(snap.docId, filtered, token);
      }
    }
    setDraftSaveState(syncedCloud ? 'saved_cloud' : 'saved_local');
    setDraftLastSavedLabel(
      new Date(filtered.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    );
  }, [resolveBearerToken]);

  // Debounced auto-save on any respondent answer/progress change (covers all 4 form styles)
  useEffect(() => {
    if (!draftHydrated || isPreview || !settings.allowSaveDraft || submittedRecord || isEditingSubmitted) {
      return;
    }
    const timer = window.setTimeout(() => {
      void persistCurrentDraftNow();
    }, 550);
    return () => window.clearTimeout(timer);
  }, [
    draftHydrated,
    isPreview,
    settings.allowSaveDraft,
    submittedRecord,
    isEditingSubmitted,
    values,
    otherInputs,
    respondentEmail,
    pageIdx,
    chatDraftText,
    persistCurrentDraftNow,
  ]);

  // Flush immediately to localStorage/IndexedDB before page unload or tab switch (survives Ctrl+Shift+R)
  useEffect(() => {
    if (!draftHydrated || isPreview || !settings.allowSaveDraft) return;
    const flushSyncLocal = () => {
      const snap = latestDraftInputRef.current;
      if (snap.isPreview || !snap.settings.allowSaveDraft || snap.submittedRecord || snap.isEditingSubmitted) {
        return;
      }
      const filtered = filterAutoSavableDraftPayload(snap.orderedFields, snap.settings, {
        values: snap.values,
        otherInputs: snap.otherInputs,
        respondentEmail: snap.respondentEmail,
        pageIdx: snap.pageIdx,
        chatDraftText: snap.chatDraftText,
        updatedAt: Date.now(),
      });
      if (hasMeaningfulFormDraft(filtered)) {
        void saveFormDraftLocal(snap.draftStorageKey, filtered);
      }
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') {
        flushSyncLocal();
      }
    };
    window.addEventListener('pagehide', flushSyncLocal);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('pagehide', flushSyncLocal);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [draftHydrated, isPreview, settings.allowSaveDraft]);

  const handleClearSavedDraft = useCallback(async () => {
    setValues({});
    setOtherInputs({});
    setAttachments({});
    setRespondentEmail('');
    setPageIdx(0);
    setChatDraftText('');
    setHasRestoredDraft(false);
    setDraftSaveState('idle');
    setDraftLastSavedLabel(null);
    setErrorMsg(null);
    setDraftHydrationVersion((v) => v + 1);
    await clearFormDraftLocal(draftStorageKey);
    if (isAuthenticated && docId) {
      const token = await resolveBearerToken();
      if (token) {
        await clearFormDraftCloud(docId, token);
      }
    }
  }, [draftStorageKey, isAuthenticated, docId, resolveBearerToken]);

  // Reset page index if pages shrink
  useEffect(() => {
    if (pageIdx >= pages.length) {
      setPageIdx(Math.max(0, pages.length - 1));
    }
  }, [pages.length, pageIdx]);

  // Optional countdown timer
  const [secondsLeft, setSecondsLeft] = useState<number | null>(() =>
    settings.timeDurationMinutes && settings.timeDurationMinutes > 0
      ? Math.round(settings.timeDurationMinutes * 60)
      : null
  );

  useEffect(() => {
    if (!settings.timeDurationMinutes || settings.timeDurationMinutes <= 0) {
      setSecondsLeft(null);
      return;
    }
    setSecondsLeft(Math.round(settings.timeDurationMinutes * 60));
  }, [settings.timeDurationMinutes]);

  useEffect(() => {
    if (secondsLeft === null || secondsLeft <= 0 || submittedRecord) return;
    const t = window.setInterval(() => {
      setSecondsLeft((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [secondsLeft, submittedRecord]);

  // Check acceptance gate (skip in preview mode so owner can always test)
  const gate = useMemo(() => {
    if (isPreview) return { allowed: true as const };
    return evaluateFormAcceptanceGate(form, {
      personalKey,
      isAuthenticated,
      hasSubmittedBefore: hasSubmittedSession && !isEditingSubmitted,
      isPubliclyPublished,
    });
  }, [form, isPreview, personalKey, isAuthenticated, hasSubmittedSession, isEditingSubmitted, isPubliclyPublished]);

  const totalAnswerable = useMemo(
    () => orderedFields.filter((f) => isAnswerableFormField(f)).length,
    [orderedFields]
  );

  const answeredCount = useMemo(() => {
    return orderedFields.filter((f) => {
      if (!isAnswerableFormField(f)) return false;
      return Boolean((values[f.id] || '').trim() || attachments[f.id]);
    }).length;
  }, [orderedFields, values, attachments]);

  const progressPct =
    settings.visualizationMode === 'single_page' || settings.visualizationMode === 'chat_bubble'
      ? totalAnswerable > 0
        ? Math.round((answeredCount / totalAnswerable) * 100)
        : 0
      : pages.length > 0
        ? Math.round(((pageIdx + 1) / pages.length) * 100)
        : 100;

  const cleanFormDescription = useMemo(
    () => normalizeFormRichText(form.description),
    [form.description]
  );

  const bgStyle = useMemo(
    () =>
      resolveFormSurfaceStyle({
        mode: theme.bgMode || 'color',
        color: theme.bgColor || theme.backgroundColor || '#f8fafc',
        artId: theme.bgArtId,
        textureId: theme.bgTextureId,
        imageUrl: theme.bgImageUrl,
      }),
    [theme]
  );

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

  const footerStyle = useMemo(
    () =>
      resolveFormSurfaceStyle({
        mode: theme.footerMode || 'none',
        color: theme.footerColor || '#f1f5f9',
        artId: theme.footerArtId,
        textureId: theme.footerTextureId,
        imageUrl: theme.footerImageUrl,
      }),
    [theme]
  );

  const headerIsRichVisual =
    theme.headerMode === 'image' || theme.headerMode === 'art' || theme.headerMode === 'texture';

  const currentPage = pages[pageIdx] || { index: 0, fields: [] };
  const isLastPage = pageIdx >= pages.length - 1;

  const validateCurrentPage = (): boolean => {
    setErrorMsg(null);
    if (pageIdx === 0 && settings.collectEmail && !respondentEmail.trim()) {
      setErrorMsg(
        lang === 'id'
          ? 'Alamat email responden wajib diisi.'
          : 'Respondent email address is required.'
      );
      return false;
    }
    if (
      pageIdx === 0 &&
      settings.collectEmail &&
      respondentEmail.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(respondentEmail.trim())
    ) {
      setErrorMsg(
        lang === 'id'
          ? 'Format alamat email responden tidak valid.'
          : 'Please enter a valid email address.'
      );
      return false;
    }

    const pageCheck = validateFormResponseFields(currentPage.fields, values, attachments);
    if (!pageCheck.ok) {
      setErrorMsg(pageCheck.error);
      return false;
    }
    return true;
  };

  const handleNextPage = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.preventDefault();
    if (!validateCurrentPage()) return;
    setPageIdx((p) => Math.min(pages.length - 1, p + 1));
  };

  const handlePrevPage = () => {
    setErrorMsg(null);
    setPageIdx((p) => Math.max(0, p - 1));
  };

  const handleFileSelected = async (field: FormField, file: File | null) => {
    setErrorMsg(null);
    if (!file) {
      setAttachments((prev) => {
        const next = { ...prev };
        delete next[field.id];
        return next;
      });
      setValues((prev) => ({ ...prev, [field.id]: '' }));
      return;
    }
    const maxSizeMb = field.maxFileSizeMb ?? field.maxFileMb ?? 5;
    let textSample = '';
    if (file.type.startsWith('text/') || file.size < 64 * 1024) {
      try {
        textSample = await file.slice(0, 4096).text();
      } catch {
        textSample = '';
      }
    }
    const check = validateFormFileUpload({
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      maxSizeMb,
      textSample,
    });
    if (!check.valid) {
      setErrorMsg(check.reason || 'Berkas ditolak oleh filter keamanan.');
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
      setAttachments((prev) => ({ ...prev, [field.id]: payload }));
      setValues((prev) => ({
        ...prev,
        [field.id]: `${safeName} (${(file.size / 1024).toFixed(1)} KB · ${payload.mimeType})`,
      }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca berkas.');
    }
  };

  const submitCurrentForm = async () => {
    setErrorMsg(null);

    if (settings.collectEmail) {
      if (!respondentEmail.trim()) {
        setErrorMsg(
          lang === 'id'
            ? 'Alamat email responden wajib diisi.'
            : 'Respondent email address is required.'
        );
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(respondentEmail.trim())) {
        setErrorMsg(
          lang === 'id' ? 'Format alamat email tidak valid.' : 'Invalid email address format.'
        );
        return;
      }
    }

    const fullCheck = validateFormResponseFields(orderedFields, values, attachments);
    if (!fullCheck.ok) {
      setErrorMsg(fullCheck.error);
      return;
    }

    setSubmitting(true);
    try {
      const payload: FormSubmitPayload = {
        respondent: settings.collectEmail
          ? respondentEmail.trim()
          : lang === 'id'
            ? 'Anonim'
            : 'Anonymous',
        respondentEmail: settings.collectEmail ? respondentEmail.trim() : undefined,
        values,
        attachments: Object.keys(attachments).length > 0 ? attachments : undefined,
        personalKey: personalKey || undefined,
      };

      const computedGrade = gradeFormSubmission(orderedFields, values, settings);

      let result: FormSubmitResult | void;
      if (isEditingSubmitted && submittedRecord && editToken && onUpdateResponse) {
        result = await onUpdateResponse(submittedRecord.id, editToken, payload);
      } else {
        result = await onSubmit(payload);
      }

      const finalRecord: FormResponseRecord =
        result?.response || {
          id: `resp_${Date.now()}`,
          submittedAt: new Date().toISOString(),
          respondent: payload.respondent,
          respondentEmail: payload.respondentEmail,
          values: { ...values },
          attachments: payload.attachments,
          quizScore: settings.quizMode ? computedGrade.score : undefined,
          quizMaxScore: settings.quizMode ? computedGrade.maxScore : undefined,
          resultSegmentName: settings.quizMode ? computedGrade.segment?.name : undefined,
          resultSegmentDescription: settings.quizMode
            ? computedGrade.segment?.description
            : undefined,
        };

      setSubmittedRecord(finalRecord);
      setEditToken(result?.editToken || finalRecord.editToken || editToken);
      setLocalQuizSummary(result?.quizSummary || computedGrade);
      setIsEditingSubmitted(false);
      setHasSubmittedSession(true);

      // Clear saved draft once form response is successfully submitted
      if (!isPreview) {
        setChatDraftText('');
        setHasRestoredDraft(false);
        setDraftSaveState('idle');
        setDraftLastSavedLabel(null);
        void clearFormDraftLocal(draftStorageKey);
        if (isAuthenticated && docId) {
          void resolveBearerToken().then((token) => {
            if (token) void clearFormDraftCloud(docId, token);
          });
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : lang === 'id'
            ? 'Gagal mengirim respons formulir.'
            : 'Failed to submit form response.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLastPage) {
      handleNextPage();
      return;
    }
    await submitCurrentForm();
  };

  const resetForAnotherResponse = () => {
    setValues({});
    setOtherInputs({});
    setAttachments({});
    setRespondentEmail('');
    setSubmittedRecord(null);
    setLocalQuizSummary(null);
    setErrorMsg(null);
    setPageIdx(0);
    setIsEditingSubmitted(false);
  };

  const startEditResponse = () => {
    setIsEditingSubmitted(true);
    setPageIdx(0);
    setErrorMsg(null);
  };

  const analyticsForSummary = useMemo(() => {
    if (!submittedRecord || !settings.showResultSummaryToRespondents) return [];
    const combined = form.responses.some((r) => r.id === submittedRecord.id)
      ? form.responses
      : [...form.responses, submittedRecord];
    return computeFormResponseAnalytics(orderedFields, combined);
  }, [submittedRecord, settings.showResultSummaryToRespondents, form.responses, orderedFields]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const renderFieldInput = (field: FormField) => {
    const val = values[field.id] || '';
    const setVal = (next: string) => setValues((prev) => ({ ...prev, [field.id]: next }));

    if (field.type === 'section_text') {
      return null; // Header + description already rendered by card wrapper
    }

    if (field.type === 'image') {
      return field.imageUrl ? (
        <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
          <img
            src={field.imageUrl}
            alt={field.label}
            className="w-full max-h-80 object-contain mx-auto"
          />
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-xs text-slate-500">
          {lang === 'id' ? 'Belum ada gambar terpasang.' : 'No image attached yet.'}
        </div>
      );
    }

    if (field.type === 'textarea') {
      return (
        <FormParagraphTextarea
          key={field.id}
          fieldId={field.id}
          value={val}
          onChange={setVal}
          placeholder={
            field.placeholder || (lang === 'id' ? 'Tulis jawaban lengkap Anda...' : 'Type your answer...')
          }
          accentColor={theme.accentColor}
        />
      );
    }

    if (field.type === 'radio') {
      const opts = field.options || [];
      const isCustomOther = field.allowOtherOption && val !== '' && !opts.includes(val);
      return (
        <div className="space-y-2">
          {opts.map((opt) => {
            const checked = val === opt;
            return (
              <label
                key={opt}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg border cursor-pointer transition-colors ${
                  checked
                    ? 'border-blue-500 bg-blue-50/60'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
                style={checked ? { borderColor: theme.accentColor } : undefined}
              >
                <input
                  type="radio"
                  name={`radio_${field.id}`}
                  checked={checked}
                  onChange={() => setVal(opt)}
                  className="w-4 h-4 accent-blue-600"
                />
                <span className="text-sm text-slate-800">{opt}</span>
              </label>
            );
          })}
          {field.allowOtherOption && (
            <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-lg border border-slate-200">
              <input
                type="radio"
                name={`radio_${field.id}`}
                checked={isCustomOther}
                onChange={() => setVal(otherInputs[field.id] || (lang === 'id' ? 'Lainnya' : 'Other'))}
                className="w-4 h-4 accent-blue-600"
              />
              <span className="text-xs font-medium text-slate-500 shrink-0">
                {lang === 'id' ? 'Lainnya:' : 'Other:'}
              </span>
              <input
                type="text"
                value={isCustomOther ? val : otherInputs[field.id] || ''}
                onFocus={() => {
                  if (!isCustomOther) {
                    setVal(otherInputs[field.id] || '');
                  }
                }}
                onChange={(e) => {
                  setOtherInputs((prev) => ({ ...prev, [field.id]: e.target.value }));
                  setVal(e.target.value);
                }}
                placeholder={lang === 'id' ? 'Tuliskan jawaban lain...' : 'Specify other...'}
                className="flex-1 text-sm bg-transparent border-b border-slate-300 focus:outline-none py-0.5 text-slate-800"
              />
            </div>
          )}
        </div>
      );
    }

    if (field.type === 'select') {
      return (
        <select
          value={val}
          onChange={(e) => setVal(e.target.value)}
          className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none"
        >
          <option value="">{lang === 'id' ? '-- Pilih salah satu --' : '-- Choose an option --'}</option>
          {(field.options || []).map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      );
    }

    if (field.type === 'yesno') {
      const opts = field.options && field.options.length >= 2 ? field.options.slice(0, 2) : lang === 'id' ? ['Ya', 'Tidak'] : ['Yes', 'No'];
      return (
        <div className="grid grid-cols-2 gap-3 max-w-md">
          {opts.map((opt) => {
            const active = val === opt;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => setVal(opt)}
                className={`px-4 py-2.5 rounded-lg border text-sm font-semibold transition-colors ${
                  active ? 'text-white' : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                }`}
                style={
                  active
                    ? { backgroundColor: theme.accentColor, borderColor: theme.accentColor }
                    : undefined
                }
              >
                {opt}
              </button>
            );
          })}
        </div>
      );
    }

    if (field.type === 'checkbox') {
      const selected = val
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const toggleOpt = (opt: string) => {
        const next = selected.includes(opt)
          ? selected.filter((item) => item !== opt)
          : [...selected, opt];
        setVal(next.join(', '));
      };
      const opts = field.options || [];
      return (
        <div className="space-y-2">
          {opts.map((opt) => {
            const checked = selected.includes(opt);
            return (
              <label
                key={opt}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg border cursor-pointer transition-colors ${
                  checked ? 'border-blue-500 bg-blue-50/60' : 'border-slate-200 hover:bg-slate-50'
                }`}
                style={checked ? { borderColor: theme.accentColor } : undefined}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleOpt(opt)}
                  className="w-4 h-4 rounded accent-blue-600"
                />
                <span className="text-sm text-slate-800">{opt}</span>
              </label>
            );
          })}
          {field.allowOtherOption && (
            <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-lg border border-slate-200">
              <span className="text-xs font-medium text-slate-500 shrink-0">
                {lang === 'id' ? 'Lainnya:' : 'Other:'}
              </span>
              <input
                type="text"
                value={otherInputs[field.id] || ''}
                onChange={(e) => {
                  const prevOther = otherInputs[field.id] || '';
                  const nextOther = e.target.value;
                  setOtherInputs((prev) => ({ ...prev, [field.id]: nextOther }));
                  const withoutOld = selected.filter((s) => s !== prevOther);
                  if (nextOther.trim()) {
                    setVal([...withoutOld, nextOther.trim()].join(', '));
                  } else {
                    setVal(withoutOld.join(', '));
                  }
                }}
                placeholder={lang === 'id' ? 'Tambahkan opsi lain...' : 'Add another option...'}
                className="flex-1 text-sm bg-transparent border-b border-slate-300 focus:outline-none py-0.5 text-slate-800"
              />
            </div>
          )}
        </div>
      );
    }

    if (field.type === 'rating') {
      const max = Math.max(3, Math.min(10, field.scaleMax ?? 5));
      const current = Number(val) || 0;
      return (
        <div className="flex items-center gap-2 flex-wrap">
          {Array.from({ length: max }, (_, idx) => idx + 1).map((n) => {
            const active = n <= current;
            return (
              <button
                key={n}
                type="button"
                onClick={() => setVal(String(n))}
                aria-label={`${n} / ${max}`}
                className="p-2 rounded-lg border border-slate-200 hover:border-amber-400 transition-colors bg-white"
              >
                <Star
                  className="w-6 h-6"
                  fill={active ? '#f59e0b' : 'none'}
                  stroke={active ? '#f59e0b' : '#94a3b8'}
                />
              </button>
            );
          })}
          {current > 0 && (
            <span className="text-xs font-semibold text-slate-600 tabular-nums ml-1">
              {current} / {max}
            </span>
          )}
        </div>
      );
    }

    if (field.type === 'linear_scale' || field.type === 'nps') {
      const min = field.scaleMin ?? (field.type === 'nps' ? 0 : 1);
      const max = field.scaleMax ?? (field.type === 'nps' ? 10 : 5);
      const nums: number[] = [];
      for (let n = min; n <= max; n++) nums.push(n);
      return (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {nums.map((n) => {
              const active = val === String(n);
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => setVal(String(n))}
                  className={`min-w-[38px] h-10 px-2.5 rounded-lg border text-sm font-semibold tabular-nums transition-colors ${
                    active
                      ? 'text-white'
                      : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                  }`}
                  style={
                    active
                      ? { backgroundColor: theme.accentColor, borderColor: theme.accentColor }
                      : undefined
                  }
                >
                  {n}
                </button>
              );
            })}
          </div>
          {(field.scaleMinLabel || field.scaleMaxLabel) && (
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{field.scaleMinLabel || ''}</span>
              <span>{field.scaleMaxLabel || ''}</span>
            </div>
          )}
        </div>
      );
    }

    if (field.type === 'ranking') {
      const baseOptions = field.options || [];
      const currentOrder = val
        ? val
            .split(' | ')
            .map((s) => s.trim())
            .filter(Boolean)
        : baseOptions;
      const moveRank = (idx: number, delta: -1 | 1) => {
        const target = idx + delta;
        if (target < 0 || target >= currentOrder.length) return;
        const next = [...currentOrder];
        [next[idx], next[target]] = [next[target], next[idx]];
        setVal(next.join(' | '));
      };
      return (
        <div className="space-y-1.5">
          {currentOrder.map((opt, idx) => (
            <div
              key={`${opt}_${idx}`}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/70"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-6 h-6 rounded-md bg-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center tabular-nums shrink-0">
                  {idx + 1}
                </span>
                <span className="text-sm text-slate-800 truncate">{opt}</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveRank(idx, -1)}
                  className="p-1.5 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                  aria-label="Naikkan peringkat"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === currentOrder.length - 1}
                  onClick={() => moveRank(idx, 1)}
                  className="p-1.5 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                  aria-label="Turunkan peringkat"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (field.type === 'mc_grid' || field.type === 'checkbox_grid') {
      const rows = field.gridRows || [];
      const cols = field.gridCols || [];
      const parsed = safeParseJsonObject(val);
      return (
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="text-left p-2.5 font-semibold text-slate-600 min-w-[140px]" />
                {cols.map((col) => (
                  <th key={col} className="p-2.5 text-center font-semibold text-slate-700">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row} className="border-b border-slate-100 last:border-b-0">
                  <td className="p-2.5 font-medium text-slate-800">{row}</td>
                  {cols.map((col) => {
                    if (field.type === 'mc_grid') {
                      const checked = parsed[row] === col;
                      return (
                        <td key={col} className="p-2.5 text-center">
                          <input
                            type="radio"
                            name={`grid_${field.id}_${row}`}
                            checked={checked}
                            onChange={() => {
                              const next = { ...parsed, [row]: col };
                              setVal(JSON.stringify(next));
                            }}
                            className="w-4 h-4 accent-blue-600 cursor-pointer"
                          />
                        </td>
                      );
                    }
                    const currentRowVals = Array.isArray(parsed[row])
                      ? (parsed[row] as string[])
                      : [];
                    const checked = currentRowVals.includes(col);
                    return (
                      <td key={col} className="p-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const nextRow = checked
                              ? currentRowVals.filter((c) => c !== col)
                              : [...currentRowVals, col];
                            const next = { ...parsed, [row]: nextRow };
                            setVal(JSON.stringify(next));
                          }}
                          className="w-4 h-4 rounded accent-blue-600 cursor-pointer"
                        />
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

    if (field.type === 'file') {
      const attached = attachments[field.id];
      const maxMb = field.maxFileSizeMb ?? field.maxFileMb ?? 5;
      return (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/70">
            <label className="flex items-center gap-2.5 cursor-pointer text-sm text-slate-700 font-medium min-w-0">
              <Paperclip className="w-4 h-4 text-slate-500 shrink-0" />
              <span className="truncate">
                {attached
                  ? `${attached.fileName} (${(attached.sizeBytes / 1024).toFixed(1)} KB)`
                  : lang === 'id'
                    ? 'Pilih berkas untuk dilampirkan (tanpa login)'
                    : 'Choose file to attach (no login required)'}
              </span>
              <input
                type="file"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  void handleFileSelected(field, f);
                  e.target.value = '';
                }}
              />
            </label>
            {attached && (
              <button
                type="button"
                onClick={() => void handleFileSelected(field, null)}
                className="p-1.5 rounded text-rose-600 hover:bg-rose-50 shrink-0"
                title={lang === 'id' ? 'Hapus lampiran' : 'Remove attachment'}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
          <p className="text-[11px] text-slate-500">
            {lang === 'id'
              ? `Maks ${maxMb} MB · Lampiran disimpan langsung di respons formulir ini (tidak masuk ke penyimpanan publik /assets).`
              : `Max ${maxMb} MB · Stored directly inside this form response (not added to /assets).`}
          </p>
        </div>
      );
    }

    const inputType =
      field.type === 'email'
        ? 'email'
        : field.type === 'number' || field.type === 'integer'
          ? 'number'
          : field.type === 'date'
            ? 'date'
            : field.type === 'time'
              ? 'time'
              : field.type === 'datetime'
                ? 'datetime-local'
                : field.type === 'url'
                  ? 'url'
                  : field.type === 'phone'
                    ? 'tel'
                    : 'text';

    return (
      <input
        type={inputType}
        step={field.type === 'integer' ? 1 : undefined}
        value={val}
        onChange={(e) => setVal(e.target.value)}
        placeholder={
          field.placeholder ||
          (field.type === 'url'
            ? 'https://...'
            : field.type === 'phone'
              ? '+62 812...'
              : lang === 'id'
                ? 'Masukkan jawaban Anda...'
                : 'Enter your answer...')
        }
        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2"
        style={{ ['--tw-ring-color' as string]: theme.accentColor }}
      />
    );
  };

  // Render Closed / Gate Blocked Screen
  if (!gate.allowed) {
    return (
      <div className="min-h-full py-10 px-4 flex items-center justify-center" style={bgStyle}>
        <div
          className="w-full max-w-xl rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
          style={{ backgroundColor: theme.cardColor || '#ffffff', fontFamily: theme.fontFamily }}
        >
          <div className="h-2.5" style={{ backgroundColor: theme.accentColor }} />
          <div className="p-8 text-center space-y-3">
            <AlertCircle className="w-10 h-10 mx-auto text-amber-500" />
            <h2 className="text-xl font-bold text-slate-900">{title}</h2>
            <p className="text-sm text-slate-600">
              {lang === 'id' ? gate.messageId : gate.messageEn}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Render Post-Submit Confirmation, Quiz Score, Yandex Segments, & Optional Summary
  if (submittedRecord && !isEditingSubmitted) {
    const showQuiz = settings.quizMode && settings.showQuizScoreImmediately && localQuizSummary;
    return (
      <div className="min-h-full py-10 px-4" style={bgStyle}>
        <div
          className="w-full max-w-2xl mx-auto rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
          style={{ backgroundColor: theme.cardColor || '#ffffff', fontFamily: theme.fontFamily }}
        >
          <div className="h-2.5" style={{ backgroundColor: theme.accentColor }} />
          <div className="p-7 sm:p-9 space-y-6">
            <div className="text-center space-y-2">
              <CheckCircle2 className="w-12 h-12 mx-auto text-emerald-600" />
              <h2 className="text-2xl font-bold text-slate-900">
                {settings.thankYouTitle?.trim() ||
                  (lang === 'id' ? 'Terima kasih!' : 'Thank you!')}
              </h2>
              <p className="text-sm text-slate-600 max-w-lg mx-auto">
                {settings.thankYouMessage?.trim() ||
                  (lang === 'id'
                    ? 'Jawaban Anda telah berhasil dicatat pada formulir ini.'
                    : 'Your response has been successfully recorded.')}
              </p>
            </div>

            {showQuiz && localQuizSummary && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Award className="w-5 h-5 text-amber-600" />
                    <span className="text-sm font-bold text-slate-900">
                      {lang === 'id' ? 'Hasil Penilaian Kuis' : 'Quiz Score Result'}
                    </span>
                  </div>
                  {settings.quizResultFormat !== 'segments_only' && (
                    <div className="text-xl font-extrabold tabular-nums text-slate-900">
                      {settings.quizResultFormat === 'percentage'
                        ? `${localQuizSummary.percentage}%`
                        : `${localQuizSummary.score} / ${localQuizSummary.maxScore} ${
                            lang === 'id' ? 'poin' : 'pts'
                          }`}
                    </div>
                  )}
                </div>

                {localQuizSummary.segment && (
                  <div className="rounded-lg bg-white border border-slate-200 p-4 space-y-1">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      {lang === 'id' ? 'Kategori Hasil' : 'Result Segment'}
                    </div>
                    <div className="text-base font-bold text-slate-900">
                      {localQuizSummary.segment.name}
                    </div>
                    {localQuizSummary.segment.description && (
                      <p className="text-sm text-slate-600">
                        {localQuizSummary.segment.description}
                      </p>
                    )}
                  </div>
                )}

                {Object.keys(localQuizSummary.perField).length > 0 && (
                  <div className="space-y-2 pt-1">
                    {orderedFields.map((f) => {
                      const res = localQuizSummary.perField[f.id];
                      if (!res) return null;
                      return (
                        <div
                          key={f.id}
                          className="flex items-start justify-between gap-3 text-xs bg-white border border-slate-200 rounded-lg px-3 py-2.5"
                        >
                          <div className="space-y-0.5">
                            <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                              {res.correct ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                              )}
                              <span>{f.label}</span>
                            </div>
                            {res.feedback && (
                              <p className="text-slate-500 pl-5">{res.feedback}</p>
                            )}
                          </div>
                          <span className="font-bold tabular-nums text-slate-700 shrink-0">
                            {res.earned}/{res.maxPoints}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {settings.showResultSummaryToRespondents && analyticsForSummary.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 space-y-4">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <BarChart3 className="w-4 h-4 text-blue-600" />
                  <span>{lang === 'id' ? 'Ringkasan Hasil Responden' : 'Response Summary'}</span>
                </div>
                <div className="space-y-3">
                  {analyticsForSummary.slice(0, 6).map((stat) => (
                    <div key={stat.fieldId} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-800">{stat.label}</span>
                        <span className="text-slate-500 tabular-nums">
                          {stat.averageNumeric !== undefined
                            ? `${lang === 'id' ? 'Rata-rata' : 'Avg'}: ${stat.averageNumeric}`
                            : `${stat.answeredCount} ${lang === 'id' ? 'jawaban' : 'answers'}`}
                        </span>
                      </div>
                      {stat.optionCounts.length > 0 && (
                        <div className="space-y-1">
                          {stat.optionCounts.map((o) => (
                            <div key={o.label} className="flex items-center gap-2 text-xs">
                              <span className="w-28 truncate text-slate-600">{o.label}</span>
                              <div className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${o.percent}%`,
                                    backgroundColor: theme.accentColor,
                                  }}
                                />
                              </div>
                              <span className="w-10 text-right tabular-nums text-slate-600">
                                {o.percent}%
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              {settings.redirectUrl && /^https?:\/\//i.test(settings.redirectUrl.trim()) && (
                <a
                  href={settings.redirectUrl.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-white"
                  style={{ backgroundColor: theme.accentColor }}
                >
                  <span>
                    {settings.redirectButtonLabel?.trim() ||
                      (lang === 'id' ? 'Kunjungi Situs' : 'Go to site')}
                  </span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}

              {settings.allowEditAfterSubmit && editToken && onUpdateResponse && (
                <button
                  type="button"
                  onClick={startEditResponse}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>{lang === 'id' ? 'Edit Respons Anda' : 'Edit your response'}</span>
                </button>
              )}

              {!settings.hideSubmitAnother && !personalKey && !settings.limitOneResponse && (
                <button
                  type="button"
                  onClick={resetForAnotherResponse}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>
                    {lang === 'id' ? 'Kirim Jawaban Lain' : 'Submit another response'}
                  </span>
                </button>
              )}

              {settings.showShareSectionAfterSubmit && publicUrl && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(publicUrl);
                    setCopiedShare(true);
                    window.setTimeout(() => setCopiedShare(false), 2000);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 text-sm font-medium hover:bg-slate-100"
                >
                  {copiedShare ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  <span>
                    {copiedShare
                      ? lang === 'id'
                        ? 'Tautan Disalin'
                        : 'Link Copied'
                      : lang === 'id'
                        ? 'Bagikan Formulir'
                        : 'Share Form'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-full py-6 sm:py-10 px-3 sm:px-6 transition-colors"
      style={{ ...bgStyle, fontFamily: theme.fontFamily }}
    >
      <div className="w-full max-w-3xl mx-auto space-y-4">
        {/* Form Header Card */}
        <div
          className="rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden"
          style={{ backgroundColor: theme.cardColor || '#ffffff' }}
        >
          {headerIsRichVisual ? (
            <div
              className="h-36 sm:h-44 w-full relative flex items-end p-6"
              style={headerStyle}
            >
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-slate-950/20 to-transparent" />
              <div
                className={`relative z-10 w-full ${
                  theme.headerTitleAlign === 'center'
                    ? 'text-center'
                    : theme.headerTitleAlign === 'right'
                      ? 'text-right'
                      : 'text-left'
                }`}
              >
                <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                  {title}
                </h1>
              </div>
            </div>
          ) : (
            <div className="h-2.5 w-full" style={{ backgroundColor: theme.headerColor || theme.accentColor }} />
          )}

          <div
            className={`p-6 sm:p-7 space-y-3 ${
              theme.headerTitleAlign === 'center'
                ? 'text-center'
                : theme.headerTitleAlign === 'right'
                  ? 'text-right'
                  : 'text-left'
            }`}
          >
            {!headerIsRichVisual && (
              <h1
                className="text-2xl sm:text-3xl font-extrabold tracking-tight"
                style={{ color: theme.textColor || '#0f172a' }}
              >
                {title}
              </h1>
            )}

            {cleanFormDescription && (
              <div className="text-sm text-slate-600 leading-relaxed">
                <MarkdownRenderer markdown={cleanFormDescription} compact lightSurface />
              </div>
            )}

            {/* Progress bar & optional countdown timer */}
            {(settings.showProgressBar || secondsLeft !== null) && (
              <div className="pt-2 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="tabular-nums font-medium">
                    {settings.visualizationMode === 'single_page' ||
                    settings.visualizationMode === 'chat_bubble'
                      ? `${answeredCount} / ${totalAnswerable} ${
                          lang === 'id' ? 'terjawab' : 'answered'
                        }`
                      : `${lang === 'id' ? 'Langkah' : 'Step'} ${pageIdx + 1} / ${pages.length}`}
                  </span>
                  {secondsLeft !== null && (
                    <span
                      className={`inline-flex items-center gap-1 font-mono font-semibold tabular-nums ${
                        secondsLeft < 60 ? 'text-rose-600' : 'text-slate-600'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5" />
                      {formatTimer(secondsLeft)}
                    </span>
                  )}
                </div>
                {settings.showProgressBar && (
                  <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.min(100, Math.max(4, progressPct))}%`,
                        backgroundColor: theme.accentColor,
                      }}
                    />
                  </div>
                )}
              </div>
            )}
            {/* Subtle Auto-Save Draft Status Strip */}
            {settings.allowSaveDraft && !isPreview && !isEditingSubmitted && (
              <div
                data-testid="form-autosave-status-bar"
                className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"
              >
                <div className="inline-flex items-center gap-1.5">
                  {isAuthenticated ? (
                    <Cloud className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  ) : (
                    <HardDrive className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  )}
                  <span>
                    {draftSaveState === 'saving'
                      ? lang === 'id'
                        ? 'Menyimpan draf...'
                        : 'Saving draft...'
                      : draftSaveState === 'saved_cloud'
                        ? lang === 'id'
                          ? `Draf tersimpan ke akun${draftLastSavedLabel ? ` · ${draftLastSavedLabel}` : ''}`
                          : `Draft saved to account${draftLastSavedLabel ? ` · ${draftLastSavedLabel}` : ''}`
                        : draftSaveState === 'saved_local'
                          ? lang === 'id'
                            ? `Draf tersimpan di perangkat ini${draftLastSavedLabel ? ` · ${draftLastSavedLabel}` : ''}`
                            : `Draft saved on this device${draftLastSavedLabel ? ` · ${draftLastSavedLabel}` : ''}`
                          : isAuthenticated
                            ? lang === 'id'
                              ? 'Simpan otomatis aktif (sinkron antar perangkat)'
                              : 'Auto-save active (synced across devices)'
                            : lang === 'id'
                              ? 'Simpan otomatis aktif di perangkat ini'
                              : 'Auto-save active on this device'}
                  </span>
                </div>
                {(answeredCount > 0 || respondentEmail.trim().length > 0 || chatDraftText.trim().length > 0) && (
                  <button
                    type="button"
                    data-testid="form-clear-draft-btn"
                    onClick={() => void handleClearSavedDraft()}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{lang === 'id' ? 'Bersihkan draf' : 'Clear draft'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Form Body — Interactive Chat Bubble Mode vs Classic/Paged/Typeform */}
        {settings.visualizationMode === 'chat_bubble' ? (
          <FormChatBubbleRespondent
            key={`chat-${draftHydrationVersion}`}
            title={title}
            form={form}
            orderedFields={orderedFields}
            fieldNumberMap={fieldNumberMap}
            settings={settings}
            theme={theme}
            lang={lang}
            values={values}
            setValues={setValues}
            attachments={attachments}
            setAttachments={setAttachments}
            respondentEmail={respondentEmail}
            setRespondentEmail={setRespondentEmail}
            submitting={submitting}
            isEditingSubmitted={isEditingSubmitted}
            secondsLeft={secondsLeft}
            errorMsg={errorMsg}
            setErrorMsg={setErrorMsg}
            onTriggerFinalSubmit={() => void submitCurrentForm()}
            hasRestoredDraft={hasRestoredDraft}
            initialChatDraftText={chatDraftText}
            onChatDraftTextChange={setChatDraftText}
          />
        ) : (
        <form onSubmit={handleFormSubmit} className="space-y-4">
          {/* Email collection card ONLY rendered when collectEmail is enabled */}
          {settings.collectEmail && pageIdx === 0 && (
            <div
              className="rounded-xl border border-slate-200/90 shadow-sm p-5 sm:p-6 space-y-2"
              style={{ backgroundColor: theme.cardColor || '#ffffff' }}
            >
              <label className="block text-sm font-semibold text-slate-900">
                {lang === 'id' ? 'Alamat Email Responden' : 'Respondent Email Address'}{' '}
                <span className="text-rose-500">*</span>
              </label>
              <input
                type="email"
                required
                value={respondentEmail}
                onChange={(e) => setRespondentEmail(e.target.value)}
                placeholder="nama@domain.com"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2"
                style={{ ['--tw-ring-color' as string]: theme.accentColor }}
              />
            </div>
          )}

          {/* Optional Paged Section Header */}
          {settings.visualizationMode === 'paged' && currentPage.title && (
            <div
              className="rounded-xl border border-slate-200/90 shadow-sm px-6 py-4 space-y-1"
              style={{ backgroundColor: theme.cardColor || '#ffffff' }}
            >
              <h2 className="text-lg font-bold text-slate-900">{currentPage.title}</h2>
              {currentPage.description && (
                <div className="text-xs text-slate-600">
                  <MarkdownRenderer
                    markdown={normalizeFormRichText(currentPage.description)}
                    compact
                    lightSurface
                  />
                </div>
              )}
            </div>
          )}

          {/* Question Cards for Current Page / 1:1 Step */}
          {currentPage.fields.length === 0 ? (
            <div
              className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500"
              style={{ backgroundColor: theme.cardColor || '#ffffff' }}
            >
              {lang === 'id'
                ? 'Belum ada pertanyaan pada formulir ini.'
                : 'No questions added to this form yet.'}
            </div>
          ) : (
            currentPage.fields.map((field) => {
              const qNum = fieldNumberMap.get(field.id);
              const cleanFieldDesc =
                field.showDescription || field.type === 'section_text'
                  ? normalizeFormRichText(field.description)
                  : '';
              const isOneByOne = settings.visualizationMode === 'one_by_one';

              return (
                <div
                  key={field.id}
                  className={`rounded-xl border border-slate-200/90 shadow-sm transition-all ${
                    isOneByOne ? 'p-7 sm:p-9 space-y-4' : 'p-5 sm:p-6 space-y-3'
                  }`}
                  style={{ backgroundColor: theme.cardColor || '#ffffff' }}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <label
                        className={`font-semibold text-slate-900 leading-snug ${
                          isOneByOne ? 'text-lg sm:text-xl' : 'text-sm sm:text-[15px]'
                        }`}
                      >
                        {!settings.hideQuestionNumbers && qNum !== undefined && (
                          <span
                            className="mr-2 font-bold tabular-nums"
                            style={{ color: theme.accentColor }}
                          >
                            {qNum}.
                          </span>
                        )}
                        <span>{field.label}</span>
                        {field.required && isAnswerableFormField(field) && (
                          <span className="text-rose-500 ml-1">*</span>
                        )}
                      </label>
                      {settings.quizMode &&
                        isAnswerableFormField(field) &&
                        typeof field.points === 'number' &&
                        field.points > 0 && (
                          <span className="text-xs font-semibold tabular-nums text-slate-500 shrink-0">
                            {field.points} {lang === 'id' ? 'poin' : 'pts'}
                          </span>
                        )}
                    </div>

                    {cleanFieldDesc && (
                      <div className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                        <MarkdownRenderer markdown={cleanFieldDesc} compact lightSurface />
                      </div>
                    )}
                  </div>

                  {renderFieldInput(field)}
                </div>
              );
            })
          )}

          {errorMsg && (
            <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Navigation & Submit Footer Bar */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <div>
              {pageIdx > 0 && (
                <button
                  type="button"
                  onClick={handlePrevPage}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>
                    {settings.backButtonLabel?.trim() || (lang === 'id' ? 'Kembali' : 'Back')}
                  </span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {!isLastPage ? (
                <button
                  key="vz-form-next-page-btn"
                  type="button"
                  onClick={handleNextPage}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white shadow-sm hover:opacity-95"
                  style={{ backgroundColor: theme.accentColor }}
                >
                  <span>
                    {settings.forwardButtonLabel?.trim() ||
                      (lang === 'id' ? 'Lanjutkan' : 'Next')}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  key="vz-form-submit-btn"
                  type="submit"
                  disabled={submitting || secondsLeft === 0}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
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
              )}
            </div>
          </div>
        </form>
        )}

        {/* Custom Footer Surface */}
        {theme.footerMode && theme.footerMode !== 'none' && (
          <div
            className="rounded-xl border border-slate-200/80 px-6 py-4 text-center text-xs font-medium text-slate-700 shadow-sm"
            style={footerStyle}
          >
            {theme.footerText?.trim() || `VZ Forms · ${title}`}
          </div>
        )}
      </div>
    </div>
  );
};
