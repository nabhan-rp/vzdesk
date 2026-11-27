import React, { useState } from 'react';
import { FileDown, Loader2, Printer } from 'lucide-react';
import type { DeskDocument, Language } from '../types/desk';
import {
  downloadDocumentAsPdf,
  type PrintExportOptions,
} from '../utils/pdfPrintEngine';

interface PrintExportButtonsProps {
  doc: DeskDocument;
  lang: Language;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
  defaultOverrides?: Partial<PrintExportOptions>;
  compact?: boolean;
}

/**
 * Unified separated toolbar action pair across all 17 VZ Desk applications:
 * 1) "Unduh .pdf" — instant multi-page native binary .pdf download
 * 2) "Cetak"      — opens isolated Clean Print Preview Pop-Up -> browser print dialog
 */
export const PrintExportButtons: React.FC<PrintExportButtonsProps> = ({
  doc,
  lang,
  onOpenPrintPreview,
  defaultOverrides,
  compact = false,
}) => {
  const [exportingPdf, setExportingPdf] = useState(false);

  const handleDownloadPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      await downloadDocumentAsPdf(doc, defaultOverrides, lang);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleOpenPrint = () => {
    if (onOpenPrintPreview) {
      onOpenPrintPreview(doc, defaultOverrides);
      return;
    }
    // Safe fallback if mounted standalone without modal provider
    void import('../utils/pdfPrintEngine').then((m) =>
      m.printDocumentViaIsolatedIframe(doc, defaultOverrides, lang)
    );
  };

  return (
    <div className="inline-flex items-center gap-1.5 shrink-0 no-print">
      <button
        type="button"
        onClick={() => void handleDownloadPdf()}
        disabled={exportingPdf}
        data-testid="export-pdf-direct-btn"
        title={
          lang === 'id'
            ? 'Unduh langsung file biner .pdf multi-halaman (tanpa header/ribbon)'
            : 'Directly download multi-page binary .pdf file (clean, no app chrome)'
        }
        className={`inline-flex items-center gap-1.5 ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        } rounded-lg border border-blue-200 dark:border-blue-500/40 bg-blue-50/90 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-medium hover:bg-blue-100 dark:hover:bg-blue-500/25 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0 transition-colors`}
      >
        {exportingPdf ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <FileDown className="w-3.5 h-3.5" />
        )}
        <span>{lang === 'id' ? 'Unduh .pdf' : 'Save .pdf'}</span>
      </button>

      <button
        type="button"
        onClick={handleOpenPrint}
        data-testid="open-print-preview-btn"
        title={
          lang === 'id'
            ? 'Buka Pratinjau Cetak bersih lalu cetak via dialog browser'
            : 'Open clean Print Preview modal then print via browser dialog'
        }
        className={`inline-flex items-center gap-1.5 ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        } rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium hover:bg-slate-800 dark:hover:bg-white cursor-pointer whitespace-nowrap shrink-0 transition-colors`}
      >
        <Printer className="w-3.5 h-3.5" />
        <span>{lang === 'id' ? 'Cetak' : 'Print'}</span>
      </button>
    </div>
  );
};
