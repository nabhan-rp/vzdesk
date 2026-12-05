import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileDown,
  FileText,
  Loader2,
  Palette,
  Printer,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  DeskDocument,
  DocMarginPreset,
  DocPageOrientation,
  DocPaperSize,
  ExportHistoryEntry,
  Language,
  MeasurementUnit,
  PdfTemplateConfig,
  PdfTemplateId,
} from '../types/desk';
import {
  formatLengthFromMm,
  formatPaperDimensions,
  formatPaperSizeOptionLabel,
  getUnitInputStep,
  getUnitShortLabel,
  mmToUnit,
  unitToMm,
  useMeasurementUnit,
} from '../utils/measurementUnit';
import {
  buildIsolatedPrintDocument,
  captureVisualElementAsDataUrl,
  DEFAULT_PDF_TEMPLATE_CONFIG,
  detectVisiblePrintPreviewPage,
  downloadDocumentAsPdf,
  getDefaultPrintOptions,
  paginatePrintPreviewIframe,
  printDocumentViaIsolatedIframe,
  resolveEffectiveMarginBoxMm,
  resolvePaperDimensionsMm,
  resolvePdfTemplateConfig,
  scrollToPrintPreviewPage,
  type PrintExportOptions,
} from '../utils/pdfPrintEngine';

interface PrintPreviewModalProps {
  open: boolean;
  doc: DeskDocument | null;
  lang: Language;
  initialOverrides?: Partial<PrintExportOptions>;
  onExportRecorded?: (entry: Omit<ExportHistoryEntry, 'id' | 'exportedAt'>) => void;
  onClose: () => void;
}

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  open,
  doc,
  lang,
  initialOverrides,
  onExportRecorded,
  onClose,
}) => {
  const [options, setOptions] = useState<PrintExportOptions>(() =>
    doc
      ? getDefaultPrintOptions(doc, initialOverrides)
      : {
          paperSize: 'a4',
          orientation: 'portrait',
          margin: 'normal',
          showPageNumbers: true,
          includeSpeakerNotes: true,
          diaryScope: 'all',
          includeFormResponses: true,
        }
  );
  const [unit, setUnit] = useMeasurementUnit();
  const [capturingVisual, setCapturingVisual] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [measuredPageCount, setMeasuredPageCount] = useState<number | null>(null);
  const [activePage, setActivePage] = useState(1);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const iframeCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!open || !doc) return;
    let cancelled = false;
    const base = getDefaultPrintOptions(doc, initialOverrides);
    setOptions(base);
    setStatusMsg(null);

    const needsVisual =
      !base.visualSnapshotDataUrl &&
      (doc.type === 'flowcharts' ||
        doc.type === 'draw' ||
        doc.type === 'craft' ||
        doc.type === 'design' ||
        doc.type === 'motion' ||
        doc.type === 'math' ||
        doc.type === 'ekonometrics' ||
        doc.type === 'metrics');

    if (needsVisual) {
      setCapturingVisual(true);
      void captureVisualElementAsDataUrl(doc).then((dataUrl) => {
        if (!cancelled) {
          if (dataUrl) {
            setOptions((prev) => ({ ...prev, visualSnapshotDataUrl: dataUrl }));
          }
          setCapturingVisual(false);
        }
      });
    } else {
      setCapturingVisual(false);
    }

    return () => {
      cancelled = true;
    };
  }, [open, doc, initialOverrides]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const previewDoc = useMemo(() => {
    if (!doc) return null;
    return buildIsolatedPrintDocument(doc, options, lang);
  }, [doc, options, lang]);

  useEffect(() => {
    setMeasuredPageCount(null);
    setActivePage(1);
    return () => {
      iframeCleanupRef.current?.();
      iframeCleanupRef.current = null;
    };
  }, [previewDoc]);

  const handlePreviewIframeLoad = useCallback(() => {
    iframeCleanupRef.current?.();
    iframeCleanupRef.current = null;

    if (!previewDoc) return;
    const iframe = iframeRef.current;
    const iframeDoc = iframe?.contentDocument;
    const iframeWin = iframe?.contentWindow;
    if (!iframeDoc || !iframeWin) return;

    let disposed = false;
    let rafPaginateId = 0;
    let rafScrollId = 0;

    const runPagination = () => {
      if (disposed) return;
      try {
        const { pageCount } = paginatePrintPreviewIframe(iframeDoc, previewDoc.previewMeta);
        setMeasuredPageCount(pageCount);
        setActivePage((prev) => {
          const detected = detectVisiblePrintPreviewPage(iframeDoc);
          const next = Math.max(1, Math.min(pageCount, detected || prev));
          return next;
        });
      } catch {
        // Fallback safely to estimatedPages if iframe document is detached
      }
    };

    const schedulePagination = () => {
      if (disposed) return;
      if (rafPaginateId) cancelAnimationFrame(rafPaginateId);
      rafPaginateId = requestAnimationFrame(() => {
        rafPaginateId = 0;
        runPagination();
      });
    };

    const onScroll = () => {
      if (disposed || rafScrollId) return;
      rafScrollId = requestAnimationFrame(() => {
        rafScrollId = 0;
        if (disposed) return;
        try {
          setActivePage(detectVisiblePrintPreviewPage(iframeDoc));
        } catch {
          // Ignore detached frame scroll
        }
      });
    };

    const onResize = () => {
      schedulePagination();
    };

    // Initial pagination pass immediately on iframe load
    runPagination();

    // Re-paginate whenever any image finishes loading or fails to load
    const imgs = Array.from(iframeDoc.querySelectorAll('img'));
    const imgCleanups: Array<() => void> = [];
    for (const img of imgs) {
      if (!img.complete) {
        const onImgReady = () => schedulePagination();
        img.addEventListener('load', onImgReady, { once: true });
        img.addEventListener('error', onImgReady, { once: true });
        imgCleanups.push(() => {
          img.removeEventListener('load', onImgReady);
          img.removeEventListener('error', onImgReady);
        });
      }
    }

    // Re-paginate once web fonts settle (if supported)
    if (iframeDoc.fonts?.ready) {
      void iframeDoc.fonts.ready.then(() => {
        if (!disposed) schedulePagination();
      });
    }

    iframeWin.addEventListener('scroll', onScroll, { passive: true });
    iframeWin.addEventListener('resize', onResize, { passive: true });

    iframeCleanupRef.current = () => {
      disposed = true;
      if (rafPaginateId) cancelAnimationFrame(rafPaginateId);
      if (rafScrollId) cancelAnimationFrame(rafScrollId);
      iframeWin.removeEventListener('scroll', onScroll);
      iframeWin.removeEventListener('resize', onResize);
      imgCleanups.forEach((fn) => fn());
    };
  }, [previewDoc]);

  const displayPageCount = Math.max(1, measuredPageCount ?? previewDoc?.estimatedPages ?? 1);

  const handleJumpToPage = useCallback(
    (targetPage: number) => {
      const clamped = Math.max(1, Math.min(displayPageCount, Math.floor(targetPage)));
      setActivePage(clamped);
      const iframeDoc = iframeRef.current?.contentDocument;
      if (iframeDoc) {
        scrollToPrintPreviewPage(iframeDoc, clamped);
      }
    },
    [displayPageCount]
  );

  if (!open || !doc || !previewDoc) return null;

  const isPresentation = doc.type === 'presentations';
  const isDiary = doc.type === 'diary';
  const isForms = doc.type === 'forms';
  const activeTemplate: PdfTemplateConfig = resolvePdfTemplateConfig(
    doc,
    options.pdfTemplate,
    lang
  );

  const updatePdfTemplate = (patch: Partial<PdfTemplateConfig>) => {
    setOptions((prev) => ({
      ...prev,
      pdfTemplate: {
        ...DEFAULT_PDF_TEMPLATE_CONFIG,
        ...(prev.pdfTemplate || {}),
        ...patch,
      },
    }));
  };

  const selectTemplatePreset = (templateId: PdfTemplateId) => {
    const resolvedDefaults = resolvePdfTemplateConfig(doc, { templateId }, lang);
    setOptions((prev) => ({
      ...prev,
      pdfTemplate: {
        ...resolvedDefaults,
        // Preserve user's watermark when switching templates
        watermarkText: prev.pdfTemplate?.watermarkText || '',
        watermarkOpacity: prev.pdfTemplate?.watermarkOpacity ?? 0.09,
      },
    }));
  };

  const handleDownloadBinaryPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    setStatusMsg(null);
    try {
      const res = await downloadDocumentAsPdf(doc, options, lang);
      const resolvedTpl = resolvePdfTemplateConfig(doc, options.pdfTemplate, lang);
      const { visualSnapshotDataUrl: _dropImg, ...serializableOptions } = options;
      onExportRecorded?.({
        docId: doc.id,
        docTitle: doc.title,
        docType: doc.type,
        fileName: res.fileName,
        pageCount: res.pageCount,
        templateId: resolvedTpl.templateId,
        paperSize: options.paperSize.toUpperCase(),
        orientation: options.orientation,
        watermarkText: resolvedTpl.watermarkText?.trim() || undefined,
        printOptions: serializableOptions as Record<string, unknown>,
        docSnapshot: doc,
      });
      setStatusMsg(
        lang === 'id'
          ? `Berkas ${res.fileName} (${res.pageCount} halaman) berhasil diunduh & dicatat ke Riwayat Ekspor.`
          : `Downloaded ${res.fileName} (${res.pageCount} pages) & logged to Export History.`
      );
    } catch {
      setStatusMsg(
        lang === 'id'
          ? 'Gagal membuat berkas PDF. Silakan coba lagi.'
          : 'Failed to generate PDF file. Please try again.'
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handleTriggerBrowserPrint = async () => {
    if (printing) return;
    setPrinting(true);
    setStatusMsg(null);
    try {
      const ok = await printDocumentViaIsolatedIframe(doc, options, lang);
      if (!ok) {
        setStatusMsg(
          lang === 'id'
            ? 'Browser membatasi dialog cetak langsung. Gunakan tombol Unduh .pdf di samping.'
            : 'Browser blocked direct printing. Use the Save .pdf button instead.'
        );
      }
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div
      data-testid="print-preview-modal"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'id' ? 'Pratinjau Cetak & Ekspor PDF' : 'Print Preview & PDF Export'}
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 bg-slate-950/65 backdrop-blur-[2px] no-print"
    >
      <div className="w-full max-w-5xl h-[92dvh] max-h-[860px] rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              {lang === 'id' ? 'Pratinjau Cetak & Ekspor PDF' : 'Print Preview & PDF Export'}
            </h2>
            <p
              data-testid="print-preview-page-summary"
              className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums"
            >
              {doc.title} ·{' '}
              {isPresentation
                ? `${displayPageCount} slide (16:9)`
                : lang === 'id'
                ? `${measuredPageCount !== null ? `${displayPageCount} halaman` : `Estimasi ${displayPageCount} halaman`} · Bebas ribbon & navigasi`
                : `${measuredPageCount !== null ? `${displayPageCount} ${displayPageCount === 1 ? 'page' : 'pages'}` : `Est. ${displayPageCount} pages`} · Clean isolated sheet`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'id' ? 'Tutup pratinjau cetak' : 'Close print preview'}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body: Settings Sidebar + Live Isolated Preview Frame */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Print Options Controls */}
          <aside className="max-h-[38vh] lg:max-h-none lg:w-80 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117] p-3.5 sm:p-4 overflow-y-auto space-y-3.5 sm:space-y-4">
            {/* Template-Based PDF Export Engine Selector */}
            {!isPresentation && (
              <div className="space-y-2.5 pb-3 border-b border-slate-200 dark:border-[#232732]">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                  <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>{lang === 'id' ? 'Template Gaya PDF' : 'PDF Style Template'}</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      {
                        id: 'standard',
                        idTitle: 'Standar',
                        enTitle: 'Standard',
                        idSub: 'Tata letak asli',
                        enSub: 'Original layout',
                      },
                      {
                        id: 'academic_paper',
                        idTitle: 'Makalah Akademik',
                        enTitle: 'Academic Paper',
                        idSub: 'Serif · IEEE/APA',
                        enSub: 'Serif · IEEE/APA',
                      },
                      {
                        id: 'business_report',
                        idTitle: 'Laporan Bisnis',
                        enTitle: 'Business Report',
                        idSub: 'Banner eksekutif',
                        enSub: 'Executive banner',
                      },
                      {
                        id: 'formal_letter',
                        idTitle: 'Surat Resmi',
                        enTitle: 'Formal Letter',
                        idSub: 'Kop & Nomor Surat',
                        enSub: 'Letterhead & Ref',
                      },
                    ] as const
                  ).map((tplOpt) => {
                    const active = activeTemplate.templateId === tplOpt.id;
                    return (
                      <button
                        key={tplOpt.id}
                        type="button"
                        data-testid={`pdf-template-btn-${tplOpt.id}`}
                        onClick={() => selectTemplatePreset(tplOpt.id)}
                        className={`text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'border-blue-600 bg-blue-50 dark:bg-blue-500/15 text-blue-800 dark:text-blue-200'
                            : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-[#343B4C]'
                        }`}
                      >
                        <div className="text-[11px] font-semibold leading-tight">
                          {lang === 'id' ? tplOpt.idTitle : tplOpt.enTitle}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {lang === 'id' ? tplOpt.idSub : tplOpt.enSub}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Contextual Template Fields */}
                {activeTemplate.templateId !== 'standard' && (
                  <div className="space-y-2 pt-1">
                    <div>
                      <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                        {activeTemplate.templateId === 'formal_letter'
                          ? lang === 'id'
                            ? 'Kop / Nama Instansi'
                            : 'Letterhead / Institution'
                          : lang === 'id'
                          ? 'Institusi / Organisasi'
                          : 'Institution / Organization'}
                      </label>
                      <input
                        type="text"
                        data-testid="pdf-template-institution-input"
                        value={activeTemplate.institution || ''}
                        onChange={(e) => updatePdfTemplate({ institution: e.target.value })}
                        placeholder={lang === 'id' ? 'Nama institusi / perusahaan...' : 'Institution name...'}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                        {activeTemplate.templateId === 'formal_letter'
                          ? lang === 'id'
                            ? 'Nama Penandatangan'
                            : 'Signatory Name'
                          : lang === 'id'
                          ? 'Penulis / Penyusun'
                          : 'Author / Prepared By'}
                      </label>
                      <input
                        type="text"
                        data-testid="pdf-template-author-input"
                        value={activeTemplate.author || ''}
                        onChange={(e) => updatePdfTemplate({ author: e.target.value })}
                        placeholder={lang === 'id' ? 'Nama penulis...' : 'Author name...'}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    {activeTemplate.templateId === 'formal_letter' && (
                      <>
                        <div>
                          <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                            {lang === 'id' ? 'Nomor Surat' : 'Reference Number'}
                          </label>
                          <input
                            type="text"
                            data-testid="pdf-template-letter-number-input"
                            value={activeTemplate.letterNumber || ''}
                            onChange={(e) => updatePdfTemplate({ letterNumber: e.target.value })}
                            placeholder="042/VZ-DESK/XI/2026"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-mono text-slate-900 dark:text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                            {lang === 'id' ? 'Penerima (Kepada Yth.)' : 'Recipient'}
                          </label>
                          <input
                            type="text"
                            data-testid="pdf-template-recipient-input"
                            value={activeTemplate.recipient || ''}
                            onChange={(e) => updatePdfTemplate({ recipient: e.target.value })}
                            placeholder={lang === 'id' ? 'Yth. Pimpinan Divisi...' : 'To: Division Lead...'}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      </>
                    )}

                    {activeTemplate.templateId === 'academic_paper' && (
                      <label className="flex items-center gap-2 pt-0.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          data-testid="pdf-template-academic-2col-toggle"
                          checked={Boolean(activeTemplate.academicTwoColumn)}
                          onChange={(e) =>
                            updatePdfTemplate({ academicTwoColumn: e.target.checked })
                          }
                          className="rounded border-slate-300"
                        />
                        <span>
                          {lang === 'id' ? 'Tata Letak 2-Kolom (IEEE / Jurnal)' : '2-Column Academic Layout'}
                        </span>
                      </label>
                    )}

                    {/* Accent Color Presets + Custom Picker */}
                    <div className="space-y-1">
                      <label className="flex items-center gap-1.5 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                        <Palette className="w-3 h-3" />
                        <span>{lang === 'id' ? 'Warna Aksen Template' : 'Template Accent Color'}</span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        {['#1e40af', '#0f172a', '#0f766e', '#991b1b', '#6d28d9'].map((swatch) => (
                          <button
                            key={swatch}
                            type="button"
                            aria-label={`Accent color ${swatch}`}
                            onClick={() => updatePdfTemplate({ accentColor: swatch })}
                            style={{ backgroundColor: swatch }}
                            className={`w-5 h-5 rounded-md border-2 cursor-pointer ${
                              activeTemplate.accentColor?.toLowerCase() === swatch
                                ? 'border-blue-400 ring-2 ring-blue-500/40'
                                : 'border-white dark:border-slate-800'
                            }`}
                          />
                        ))}
                        <input
                          type="color"
                          aria-label={lang === 'id' ? 'Pilih warna aksen kustom' : 'Custom accent color'}
                          value={activeTemplate.accentColor || '#1e40af'}
                          onChange={(e) => updatePdfTemplate({ accentColor: e.target.value })}
                          className="w-6 h-6 rounded border border-slate-200 dark:border-[#232732] bg-transparent cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Watermark Controls (available on all templates) */}
                <div className="space-y-1.5 pt-1">
                  <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    {lang === 'id' ? 'Watermark Halaman (Opsional)' : 'Page Watermark (Optional)'}
                  </label>
                  <input
                    type="text"
                    data-testid="pdf-template-watermark-input"
                    value={activeTemplate.watermarkText || ''}
                    onChange={(e) => updatePdfTemplate({ watermarkText: e.target.value })}
                    placeholder={lang === 'id' ? 'Contoh: RAHASIA, DRAF, INTERNAL' : 'e.g. CONFIDENTIAL, DRAFT'}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                  {activeTemplate.watermarkText && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        {lang === 'id' ? 'Opasitas' : 'Opacity'}:{' '}
                        {Math.round((activeTemplate.watermarkOpacity ?? 0.09) * 100)}%
                      </span>
                      <input
                        type="range"
                        aria-label="Watermark opacity"
                        min={4}
                        max={25}
                        value={Math.round((activeTemplate.watermarkOpacity ?? 0.09) * 100)}
                        onChange={(e) =>
                          updatePdfTemplate({ watermarkOpacity: Number(e.target.value) / 100 })
                        }
                        className="w-28 accent-blue-600"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>{lang === 'id' ? 'Pengaturan Halaman' : 'Page Setup'}</span>
              </div>
              <div
                data-testid="print-unit-switcher"
                className="inline-flex rounded-md border border-slate-200 dark:border-[#232732] overflow-hidden bg-white dark:bg-[#13161C]"
              >
                {(['cm', 'mm', 'in'] as MeasurementUnit[]).map((u) => (
                  <button
                    key={u}
                    type="button"
                    data-testid={`print-unit-${u}`}
                    onClick={() => setUnit(u)}
                    className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold cursor-pointer transition-colors ${
                      unit === u
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>

            {!isPresentation && (
              <>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {lang === 'id' ? 'Ukuran Kertas' : 'Paper Size'}
                  </label>
                  <select
                    value={options.paperSize}
                    onChange={(e) =>
                      setOptions((prev) => ({
                        ...prev,
                        paperSize: e.target.value as DocPaperSize,
                      }))
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                  >
                    {(['a4', 'f4', 'letter', 'legal', 'a3', 'a5', 'b5', 'custom'] as DocPaperSize[]).map(
                      (ps) => (
                        <option key={ps} value={ps}>
                          {formatPaperSizeOptionLabel(ps, unit, lang)}
                        </option>
                      )
                    )}
                  </select>
                  {options.paperSize === 'custom' && (
                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      <div>
                        <span className="block text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">
                          {lang === 'id' ? `Lebar (${getUnitShortLabel(unit)})` : `Width (${getUnitShortLabel(unit)})`}
                        </span>
                        <input
                          type="number"
                          step={getUnitInputStep(unit)}
                          value={mmToUnit(options.customWidthMm ?? 210, unit)}
                          onChange={(e) => {
                            const mm = unitToMm(Number(e.target.value) || 0, unit);
                            setOptions((prev) => ({
                              ...prev,
                              customWidthMm: Math.max(100, Math.min(420, mm || 210)),
                            }));
                          }}
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                        />
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">
                          {lang === 'id' ? `Tinggi (${getUnitShortLabel(unit)})` : `Height (${getUnitShortLabel(unit)})`}
                        </span>
                        <input
                          type="number"
                          step={getUnitInputStep(unit)}
                          value={mmToUnit(options.customHeightMm ?? 297, unit)}
                          onChange={(e) => {
                            const mm = unitToMm(Number(e.target.value) || 0, unit);
                            setOptions((prev) => ({
                              ...prev,
                              customHeightMm: Math.max(120, Math.min(594, mm || 297)),
                            }));
                          }}
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {lang === 'id' ? 'Orientasi' : 'Orientation'}
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['portrait', 'landscape'] as DocPageOrientation[]).map((ori) => (
                      <button
                        key={ori}
                        type="button"
                        data-testid={`print-orient-${ori}`}
                        onClick={() => setOptions((prev) => ({ ...prev, orientation: ori }))}
                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                          options.orientation === ori
                            ? 'border-blue-600 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                            : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {ori === 'portrait'
                          ? lang === 'id'
                            ? 'Potret'
                            : 'Portrait'
                          : lang === 'id'
                          ? 'Lanskap'
                          : 'Landscape'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {lang === 'id' ? `Margin Halaman (${getUnitShortLabel(unit)})` : `Margins (${getUnitShortLabel(unit)})`}
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['narrow', 'normal', 'wide', 'custom'] as DocMarginPreset[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        data-testid={`print-margin-${m}`}
                        onClick={() =>
                          setOptions((prev) => ({
                            ...prev,
                            margin: m,
                            customMarginsMm:
                              m === 'custom'
                                ? prev.customMarginsMm ||
                                  resolveEffectiveMarginBoxMm(doc, prev.margin, prev.customMarginsMm)
                                : prev.customMarginsMm,
                          }))
                        }
                        className={`px-2 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                          options.margin === m
                            ? 'border-blue-600 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                            : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {m === 'narrow'
                          ? lang === 'id'
                            ? 'Sempit'
                            : 'Narrow'
                          : m === 'wide'
                          ? lang === 'id'
                            ? 'Lebar'
                            : 'Wide'
                          : m === 'custom'
                          ? lang === 'id'
                            ? 'Mistar (Kustom)'
                            : 'Ruler (Custom)'
                          : 'Normal'}
                      </button>
                    ))}
                  </div>
                  {options.margin === 'custom' && (() => {
                    const activeBox = resolveEffectiveMarginBoxMm(doc, 'custom', options.customMarginsMm);
                    const sides: { key: 'top' | 'bottom' | 'left' | 'right'; id: string; en: string }[] = [
                      { key: 'top', id: 'Atas', en: 'Top' },
                      { key: 'bottom', id: 'Bawah', en: 'Bottom' },
                      { key: 'left', id: 'Kiri', en: 'Left' },
                      { key: 'right', id: 'Kanan', en: 'Right' },
                    ];
                    return (
                      <div
                        data-testid="print-custom-margins-editor"
                        className="grid grid-cols-2 gap-1.5 pt-1 p-2 rounded-lg border border-blue-200/80 dark:border-blue-500/30 bg-blue-50/50 dark:bg-blue-950/20"
                      >
                        {sides.map((s) => (
                          <label key={s.key} className="block">
                            <span className="block text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">
                              {lang === 'id' ? s.id : s.en} ({getUnitShortLabel(unit)})
                            </span>
                            <input
                              type="number"
                              step={getUnitInputStep(unit)}
                              data-testid={`print-custom-margin-${s.key}`}
                              value={mmToUnit(activeBox[s.key], unit)}
                              onChange={(e) => {
                                const mm = Math.max(4, Math.min(85, unitToMm(Number(e.target.value) || 0, unit)));
                                setOptions((prev) => ({
                                  ...prev,
                                  margin: 'custom',
                                  customMarginsMm: {
                                    ...resolveEffectiveMarginBoxMm(doc, 'custom', prev.customMarginsMm),
                                    [s.key]: mm,
                                  },
                                }));
                              }}
                              className="w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                            />
                          </label>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              </>
            )}

            {isPresentation && (
              <div className="p-3 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] space-y-2">
                <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  {lang === 'id' ? 'Format Slide Lanskap 16:9' : '16:9 Landscape Slide Deck'}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {lang === 'id'
                    ? 'Seluruh slide dirender 1 slide per halaman penuh tanpa terpotong.'
                    : 'Every slide renders as one full landscape page without clipping.'}
                </p>
                <label className="flex items-center gap-2 pt-1 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="print-toggle-speaker-notes"
                    checked={options.includeSpeakerNotes}
                    onChange={(e) =>
                      setOptions((prev) => ({ ...prev, includeSpeakerNotes: e.target.checked }))
                    }
                    className="rounded border-slate-300"
                  />
                  <span>
                    {lang === 'id'
                      ? 'Sertakan Catatan Pembicara'
                      : 'Include Speaker Notes'}
                  </span>
                </label>
              </div>
            )}

            {isDiary && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {lang === 'id' ? 'Cakupan Entri Diary' : 'Diary Scope'}
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setOptions((prev) => ({ ...prev, diaryScope: 'all' }))}
                    className={`px-2 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                      options.diaryScope === 'all'
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {lang === 'id' ? 'Semua Entri' : 'All Entries'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOptions((prev) => ({ ...prev, diaryScope: 'active' }))}
                    className={`px-2 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                      options.diaryScope === 'active'
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {lang === 'id' ? 'Entri Aktif' : 'Active Entry'}
                  </button>
                </div>
              </div>
            )}

            {isForms && (
              <div className="space-y-2">
                {options.singleFormResponseId ? (
                  <div
                    data-testid="print-preview-single-response-box"
                    className="p-2.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-blue-800 dark:text-blue-200">
                        {lang === 'id' ? 'Mode Cetak Respons Satuan (1:1)' : 'Single Response Print Mode (1:1)'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setOptions((prev) => ({ ...prev, singleFormResponseId: undefined }))}
                        className="text-[10px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        {lang === 'id' ? 'Cetak Semua' : 'Print Full Form'}
                      </button>
                    </div>
                    {doc.formData?.responses && doc.formData.responses.length > 0 && (
                      <select
                        data-testid="print-preview-single-response-select"
                        value={options.singleFormResponseId}
                        onChange={(e) =>
                          setOptions((prev) => ({
                            ...prev,
                            singleFormResponseId: e.target.value || undefined,
                          }))
                        }
                        className="w-full px-2 py-1 rounded border border-blue-200 dark:border-blue-500/40 bg-white dark:bg-[#13161C] text-xs text-slate-900 dark:text-slate-100"
                      >
                        {doc.formData.responses.map((r, i) => (
                          <option key={r.id} value={r.id}>
                            #{i + 1} — {r.respondentEmail || r.respondent} ({new Date(r.submittedAt).toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-US')})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                ) : (
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={options.includeFormResponses}
                      onChange={(e) =>
                        setOptions((prev) => ({ ...prev, includeFormResponses: e.target.checked }))
                      }
                      className="rounded border-slate-300"
                    />
                    <span>
                      {lang === 'id'
                        ? 'Sertakan ringkasan respons'
                        : 'Include response summary'}
                    </span>
                  </label>
                )}
              </div>
            )}

            {!isPresentation && (
              <div className="space-y-3 pt-1 border-t border-slate-200 dark:border-[#232732]">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {lang === 'id' ? 'Judul Dokumen di Cetak' : 'Document Title Placement'}
                  </label>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'header', idLbl: 'Header', enLbl: 'Header' },
                        { id: 'footer', idLbl: 'Footer', enLbl: 'Footer' },
                        { id: 'none', idLbl: 'Tanpa', enLbl: 'None' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`print-title-placement-${opt.id}`}
                        onClick={() =>
                          setOptions((prev) => ({ ...prev, titlePlacement: opt.id }))
                        }
                        className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer ${
                          (options.titlePlacement || 'footer') === opt.id
                            ? 'border-blue-600 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                            : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {lang === 'id' ? opt.idLbl : opt.enLbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {lang === 'id' ? 'Posisi Nomor Halaman' : 'Page Number Placement'}
                  </label>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'header', idLbl: 'Header', enLbl: 'Header' },
                        { id: 'footer', idLbl: 'Footer', enLbl: 'Footer' },
                        { id: 'none', idLbl: 'Tanpa', enLbl: 'None' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`print-number-placement-${opt.id}`}
                        onClick={() =>
                          setOptions((prev) => ({
                            ...prev,
                            pageNumberPlacement: opt.id,
                            showPageNumbers: opt.id !== 'none',
                          }))
                        }
                        className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer ${
                          (options.pageNumberPlacement ?? (options.showPageNumbers ? 'footer' : 'none')) === opt.id
                            ? 'border-blue-600 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                            : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {lang === 'id' ? opt.idLbl : opt.enLbl}
                      </button>
                    ))}
                  </div>
                </div>

                {(options.pageNumberPlacement ?? (options.showPageNumbers ? 'footer' : 'none')) !== 'none' && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {lang === 'id' ? 'Gaya Nomor Halaman' : 'Page Number Style'}
                    </label>
                    <select
                      data-testid="print-page-number-format-select"
                      value={options.pageNumberFormat || 'page_x_of_y'}
                      onChange={(e) =>
                        setOptions((prev) => ({
                          ...prev,
                          pageNumberFormat: e.target.value as PrintExportOptions['pageNumberFormat'],
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="page_x_of_y">
                        {lang === 'id' ? 'Halaman 1 dari 3' : 'Page 1 of 3'}
                      </option>
                      <option value="x_slash_y">1 / 3</option>
                      <option value="number">1, 2, 3</option>
                      <option value="roman">i, ii, iii (Romawi)</option>
                      <option value="dash_x_dash">- 1 -</option>
                      <option value="alpha">A, B, C</option>
                    </select>
                  </div>
                )}
              </div>
            )}

            {isPresentation && (
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  data-testid="print-toggle-page-numbers"
                  checked={options.showPageNumbers}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, showPageNumbers: e.target.checked }))
                  }
                  className="rounded border-slate-300"
                />
                <span>
                  {lang === 'id' ? 'Tampilkan nomor slide' : 'Show slide numbers'}
                </span>
              </label>
            )}

            {statusMsg && (
              <div className="p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 text-[11px] text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{statusMsg}</span>
              </div>
            )}
          </aside>

          {/* Isolated Live Multi-Page Preview Canvas */}
          <div className="flex-1 min-h-0 bg-slate-200/80 dark:bg-[#0B0D11] relative flex flex-col">
            {(() => {
              const dim = resolvePaperDimensionsMm(options);
              const wMm = options.orientation === 'landscape' ? dim.h : dim.w;
              const hMm = options.orientation === 'landscape' ? dim.w : dim.h;
              const mb = resolveEffectiveMarginBoxMm(doc, options.margin, options.customMarginsMm);
              return (
                <div
                  data-testid="print-preview-geometry-bar"
                  className="px-3.5 py-1.5 bg-white/95 dark:bg-[#13161C] border-b border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0"
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 min-w-0">
                    {isPresentation ? (
                      <span>
                        {lang === 'id' ? 'Slide 16:9 · Lanskap' : '16:9 Slides · Landscape'}
                      </span>
                    ) : (
                      <>
                        <span>
                          {options.paperSize.toUpperCase()} ·{' '}
                          {options.orientation === 'landscape'
                            ? lang === 'id'
                              ? 'Lanskap'
                              : 'Landscape'
                            : lang === 'id'
                            ? 'Potret'
                            : 'Portrait'}{' '}
                          ({formatPaperDimensions(wMm, hMm, unit)})
                        </span>
                        <span className="hidden sm:inline text-slate-500 dark:text-slate-400">
                          Margin: A {formatLengthFromMm(mb.top, unit)} · B {formatLengthFromMm(mb.bottom, unit)} · Ki{' '}
                          {formatLengthFromMm(mb.left, unit)} · Ka {formatLengthFromMm(mb.right, unit)}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Multi-page jump navigation controls */}
                  <div
                    data-testid="print-preview-page-nav"
                    className="inline-flex items-center gap-1 font-sans shrink-0 ml-auto"
                  >
                    <button
                      type="button"
                      data-testid="print-preview-prev-page"
                      disabled={activePage <= 1}
                      onClick={() => handleJumpToPage(activePage - 1)}
                      aria-label={
                        isPresentation
                          ? lang === 'id'
                            ? 'Slide sebelumnya'
                            : 'Previous slide'
                          : lang === 'id'
                          ? 'Halaman sebelumnya'
                          : 'Previous page'
                      }
                      className="p-1 rounded-md border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0E1117] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="hidden sm:inline">
                        {isPresentation
                          ? 'Slide'
                          : lang === 'id'
                          ? 'Hal.'
                          : 'Pg.'}
                      </span>
                      <select
                        data-testid="print-preview-page-select"
                        aria-label={
                          isPresentation
                            ? lang === 'id'
                              ? 'Lompat ke slide'
                              : 'Jump to slide'
                            : lang === 'id'
                            ? 'Lompat ke halaman'
                            : 'Jump to page'
                        }
                        value={Math.min(activePage, displayPageCount)}
                        onChange={(e) => handleJumpToPage(Number(e.target.value) || 1)}
                        className="px-1.5 py-0.5 rounded-md border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0E1117] text-[11px] font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums cursor-pointer"
                      >
                        {Array.from({ length: displayPageCount }, (_, idx) => idx + 1).map((pageNum) => (
                          <option key={pageNum} value={pageNum}>
                            {pageNum}
                          </option>
                        ))}
                      </select>
                      <span className="font-mono text-slate-500 dark:text-slate-400">
                        / {displayPageCount}
                      </span>
                    </label>
                    <button
                      type="button"
                      data-testid="print-preview-next-page"
                      disabled={activePage >= displayPageCount}
                      onClick={() => handleJumpToPage(activePage + 1)}
                      aria-label={
                        isPresentation
                          ? lang === 'id'
                            ? 'Slide berikutnya'
                            : 'Next slide'
                          : lang === 'id'
                          ? 'Halaman berikutnya'
                          : 'Next page'
                      }
                      className="p-1 rounded-md border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0E1117] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })()}
            {capturingVisual && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/75 dark:bg-[#0B0D11]/75 text-xs text-slate-600 dark:text-slate-300 gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                <span>
                  {lang === 'id'
                    ? 'Menangkap kanvas resolusi tinggi...'
                    : 'Capturing high-resolution canvas...'}
                </span>
              </div>
            )}
            <iframe
              ref={iframeRef}
              onLoad={handlePreviewIframeLoad}
              title={lang === 'id' ? 'Pratinjau Dokumen Cetak' : 'Printable Document Preview'}
              data-testid="print-preview-iframe"
              sandbox="allow-same-origin"
              srcDoc={previewDoc.html}
              className="w-full flex-1 min-h-0 border-0 bg-slate-200/80"
            />
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-3.5 sm:px-6 py-3 border-t border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0">
          <p className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400">
            {lang === 'id'
              ? 'Gunakan Unduh .pdf untuk file biner langsung, atau Cetak untuk dialog cetak bawaan browser.'
              : 'Use Save .pdf for a direct binary file, or Print for your browser native print dialog.'}
          </p>
          <div className="w-full sm:w-auto flex items-center justify-end gap-2 sm:ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="hidden sm:inline-flex items-center justify-center px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
            >
              {lang === 'id' ? 'Tutup' : 'Close'}
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadBinaryPdf()}
              disabled={exportingPdf}
              data-testid="modal-download-pdf-btn"
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg border border-blue-200 dark:border-blue-500/40 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-blue-500/25 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {exportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <FileDown className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{lang === 'id' ? 'Unduh .pdf' : 'Save .pdf'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleTriggerBrowserPrint()}
              disabled={printing}
              data-testid="modal-trigger-print-btn"
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {printing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Printer className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{lang === 'id' ? 'Cetak Sekarang' : 'Print Now'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
