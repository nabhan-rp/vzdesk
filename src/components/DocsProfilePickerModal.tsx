import React from 'react';
import { FileCode2, FileText, Layers, Sparkles, X } from 'lucide-react';
import type { DocProfileMode, Language } from '../types/desk';

interface DocsProfilePickerModalProps {
  open: boolean;
  lang: Language;
  onClose: () => void;
  onSelectProfile: (profile: DocProfileMode) => void;
}

export const DOC_PROFILES_META: {
  id: DocProfileMode;
  badge: { id: string; en: string };
  title: { id: string; en: string };
  subtitle: { id: string; en: string };
  bullets: { id: string[]; en: string[] };
}[] = [
  {
    id: 'flexi',
    badge: { id: 'Direkomendasikan · 3 Mode', en: 'Recommended · 3 Modes' },
    title: {
      id: 'a. VZ Docs Flexi (Hybrid 3-Mode)',
      en: 'a. VZ Docs Flexi (Hybrid 3-Mode)',
    },
    subtitle: {
      id: 'Bebas berpindah antara Kertas Pintar Auto-MD, Kertas Bersih Murni, dan Kode Markdown (.md) di toolbar.',
      en: 'Switch freely between Smart Auto-MD Paper, Pure Clean Paper, and Raw Markdown (.md) in the toolbar.',
    },
    bullets: {
      id: [
        'Mode 1 (Kertas Pintar Auto-MD): Ketik # + Spasi otomatis jadi Heading 1, ## jadi Heading 2, - jadi daftar poin di atas kertas bersih.',
        'Mode 2 (Kertas Bersih Murni): Matikan auto-tagging kapan saja saat ingin menulis simbol # atau * secara literal.',
        'Mode 3 (Kode .md): Lihat & sunting sumber Markdown mentah berdampingan.',
      ],
      en: [
        'Mode 1 (Smart Auto-MD Paper): Type # + Space to auto-convert into Heading 1, ## into Heading 2, - into bullet list on clean paper.',
        'Mode 2 (Pure Clean Paper): Disable auto-tagging anytime to type literal # or * characters.',
        'Mode 3 (Raw .md Code): View & edit raw Markdown source side-by-side.',
      ],
    },
  },
  {
    id: 'fixed_md',
    badge: { id: 'Khusus Markdown (.md)', en: 'Dedicated Markdown (.md)' },
    title: {
      id: 'b. VZ Docs Fixed Simplified (.md)',
      en: 'b. VZ Docs Fixed Simplified (.md)',
    },
    subtitle: {
      id: 'Ringkas, cepat, dan ramah penulis/developer yang terbiasa mengetik pintasan Markdown.',
      en: 'Streamlined, fast, and tailored for writers/developers accustomed to Markdown shortcuts.',
    },
    bullets: {
      id: [
        'Auto-tagging Markdown (# Heading, ## Subheading, - List, > Quote, **Bold**) selalu aktif.',
        'Fokus pada pemformatan bersih & portabilitas berkas .md tanpa fitur tata letak kompleks yang mengunci Markdown.',
      ],
      en: [
        'Markdown auto-tagging (# Heading, ## Subheading, - List, > Quote, **Bold**) is always active.',
        'Focused on clean formatting & 100% .md portability without complex layout locks.',
      ],
    },
  },
  {
    id: 'fixed_complex',
    badge: { id: 'Pengolah Kata Kompleks (Non-.md)', en: 'Complex Word Processor (Non-.md)' },
    title: {
      id: 'c. VZ Docs Fixed Complex (Kertas Murni Non-.md)',
      en: 'c. VZ Docs Fixed Complex (Pure Rich Paper Non-.md)',
    },
    subtitle: {
      id: 'Seperti Google Docs / MS Word / LibreOffice Writer murni tanpa intervensi sintaks Markdown.',
      en: 'Like pure Google Docs / MS Word / LibreOffice Writer without Markdown syntax interference.',
    },
    bullets: {
      id: [
        'Auto-tagging Markdown dinonaktifkan permanen (#1 atau *catatan* selalu tertulis apa adanya).',
        'Seluruh fitur kompleks aktif: Multi-Kolom, Halaman Sampul, Mail Merge, Sitasi Akademik, dan Header/Footer penuh.',
      ],
      en: [
        'Markdown auto-tagging is permanently disabled (#1 or *note* always stays literal).',
        'Full complex features active: Multi-Column, Cover Page, Mail Merge, Academic Citations, and Headers/Footers.',
      ],
    },
  },
];

export const DocsProfilePickerModal: React.FC<DocsProfilePickerModalProps> = ({
  open,
  lang,
  onClose,
  onSelectProfile,
}) => {
  if (!open) return null;

  return (
    <div
      data-testid="docs-profile-picker-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {lang === 'id'
                  ? 'Pilih Jenis Dokumen VZ Docs Sebelum Membuat Berkas'
                  : 'Choose VZ Docs Document Profile Before Creating'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'id'
                  ? 'Pilih perilaku auto-tagging Markdown (# jadi Heading) dan kompleksitas tata letak dokumen.'
                  : 'Select Markdown auto-tagging behavior (# to Heading) and document layout complexity.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 max-h-[75dvh] overflow-y-auto">
          {DOC_PROFILES_META.map((item) => {
            const Icon =
              item.id === 'flexi'
                ? Sparkles
                : item.id === 'fixed_md'
                ? FileCode2
                : Layers;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`select-docs-profile-${item.id}`}
                onClick={() => {
                  onSelectProfile(item.id);
                  onClose();
                }}
                className={`w-full text-left rounded-xl border p-4 transition-all hover:border-blue-500 dark:hover:border-blue-400 ${
                  item.id === 'flexi'
                    ? 'border-blue-300 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 sm:gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                        item.id === 'flexi'
                          ? 'bg-blue-600 text-white'
                          : item.id === 'fixed_md'
                          ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400'
                          : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                        {item.title[lang]}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        {item.subtitle[lang]}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0 pl-10 sm:pl-0">
                    {item.badge[lang]}
                  </span>
                </div>

                <ul className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-300 pl-5 sm:pl-10 list-disc">
                  {item.bullets[lang].map((b, idx) => (
                    <li key={idx}>{b}</li>
                  ))}
                </ul>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
