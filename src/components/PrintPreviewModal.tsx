import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileDown,
  Loader2,
  Printer,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  DeskDocument,
  DocMarginPreset,
  DocPageOrientation,
  DocPaperSize,
  Language,
} from '../types/desk';
import {
  buildIsolatedPrintDocument,
  captureVisualElementAsDataUrl,
  downloadDocumentAsPdf,
  getDefaultPrintOptions,
  printDocumentViaIsolatedIframe,
  type PrintExportOptions,
} from '../utils/pdfPrintEngine';

interface PrintPreviewModalProps {
  open: boolean;
  doc: DeskDocument | null;
  lang: Language;
  initialOverrides?: Partial<PrintExportOptions>;
  onClose: () => void;
}

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  open,
  doc,
  lang,
  initialOverrides,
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
  const [capturingVisual, setCapturingVisual] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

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

  if (!open || !doc || !previewDoc) return null;

  const isPresentation = doc.type === 'presentations';
  const isDiary = doc.type === 'diary';
  const isForms = doc.type === 'forms';

  const handleDownloadBinaryPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    setStatusMsg(null);
    try {
      const res = await downloadDocumentAsPdf(doc, options, lang);
      setStatusMsg(
        lang === 'id'
          ? `Berkas ${res.fileName} (${res.pageCount} halaman) berhasil diunduh.`
          : `Downloaded ${res.fileName} (${res.pageCount} pages).`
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
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
              {doc.title} ·{' '}
              {isPresentation
                ? `${previewDoc.estimatedPages} slide (16:9)`
                : lang === 'id'
                ? `Estimasi ${previewDoc.estimatedPages} halaman · Bebas ribbon & navigasi`
                : `Est. ${previewDoc.estimatedPages} pages · Clean isolated sheet`}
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
          <aside className="max-h-[34vh] lg:max-h-none lg:w-72 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117] p-3.5 sm:p-4 overflow-y-auto space-y-3.5 sm:space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>{lang === 'id' ? 'Pengaturan Halaman' : 'Page Setup'}</span>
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
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="a4">A4 (210 × 297 mm)</option>
                    <option value="f4">F4 / Folio (215 × 330 mm)</option>
                    <option value="letter">Letter (216 × 279 mm)</option>
                    <option value="legal">Legal (216 × 356 mm)</option>
                    <option value="a3">A3 (297 × 420 mm)</option>
                    <option value="a5">A5 (148 × 210 mm)</option>
                    <option value="b5">B5 (176 × 250 mm)</option>
                    <option value="custom">Custom (mm)</option>
                  </select>
                  {options.paperSize === 'custom' && (
                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      <div>
                        <span className="block text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">
                          {lang === 'id' ? 'Lebar (mm)' : 'Width (mm)'}
                        </span>
                        <input
                          type="number"
                          min={100}
                          max={420}
                          value={options.customWidthMm ?? 210}
                          onChange={(e) =>
                            setOptions((prev) => ({
                              ...prev,
                              customWidthMm: Math.max(100, Math.min(420, Number(e.target.value) || 210)),
                            }))
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">
                          {lang === 'id' ? 'Tinggi (mm)' : 'Height (mm)'}
                        </span>
                        <input
                          type="number"
                          min={120}
                          max={594}
                          value={options.customHeightMm ?? 297}
                          onChange={(e) =>
                            setOptions((prev) => ({
                              ...prev,
                              customHeightMm: Math.max(120, Math.min(594, Number(e.target.value) || 297)),
                            }))
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs text-slate-900 dark:text-slate-100"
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
                    {lang === 'id' ? 'Margin Halaman' : 'Margins'}
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['narrow', 'normal', 'wide'] as DocMarginPreset[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setOptions((prev) => ({ ...prev, margin: m }))}
                        className={`px-2 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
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
                          : 'Normal'}
                      </button>
                    ))}
                  </div>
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
          <div className="flex-1 min-h-0 bg-slate-100 dark:bg-[#0B0D11] relative flex flex-col">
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
              title={lang === 'id' ? 'Pratinjau Dokumen Cetak' : 'Printable Document Preview'}
              data-testid="print-preview-iframe"
              sandbox="allow-same-origin"
              srcDoc={previewDoc.html}
              className="w-full h-full border-0 bg-slate-100"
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
