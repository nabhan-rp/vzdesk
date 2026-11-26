import { ExternalLink, Globe, Share2 } from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import type { DeskDocument, Language } from '../types/desk';
import { UGC_ALIAS_HOST, UGC_CANONICAL_HOST } from '../utils/hybridRouter';

interface UgcDirectoryViewProps {
  lang: Language;
  documents: DeskDocument[];
  onPreviewUgc: (slug: string, asAlias?: boolean) => void;
  onOpenShareModal: (doc: DeskDocument) => void;
}

export function UgcDirectoryView({
  lang,
  documents,
  onPreviewUgc,
  onOpenShareModal,
}: UgcDirectoryViewProps) {
  const t = DESK_COPY[lang];
  const published = documents.filter(
    (d) => d.sharing.visibility === 'published' && d.sharing.publish?.slug
  );

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="font-mono text-xs text-blue-600 dark:text-blue-400">
            {UGC_CANONICAL_HOST} (Kanonis) · {UGC_ALIAS_HOST} (Alias Addon) · Indexable SEO
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {lang === 'id'
              ? 'Publikasi UGC Terindeks (17 Tipe Berkas)'
              : 'Search-Indexed UGC Publishing (All 17 File Types)'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            {lang === 'id'
              ? 'Seluruh artikel, dataset, diagram, presentasi, hingga model 3D yang Anda publikasikan disajikan secara terisolasi di view.vz.gay dan pub.vz.gay lengkap dengan OpenGraph, JSON-LD, dan sitemap.xml otomatis.'
              : 'All published articles, datasets, diagrams, slides, and 3D models are served cleanly on view.vz.gay and pub.vz.gay with OpenGraph, Schema.org JSON-LD, and live sitemap.xml.'}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono">
          <a
            href="/sitemap.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:border-blue-500"
          >
            <span>/sitemap.xml</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="/robots.txt"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:border-blue-500"
          >
            <span>/robots.txt</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {published.length === 0 ? (
        <div className="p-10 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-center text-sm text-slate-500">
          {lang === 'id'
            ? 'Belum ada dokumen yang dipublikasikan. Buka dokumen mana pun lalu klik tombol Bagikan -> Publikasi UGC.'
            : 'No published UGC documents yet. Open any document and click Share -> Publish UGC.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {published.map((doc) => {
            const pub = doc.sharing.publish!;
            return (
              <div
                key={doc.id}
                className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-blue-600 dark:text-blue-400">
                      {t.docTypes[doc.type].label}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {(pub.viewCount || 1).toLocaleString()} views
                    </span>
                  </div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    {pub.seoTitle || doc.title}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {pub.seoDescription}
                  </p>
                  <div className="pt-1 font-mono text-[11px] text-slate-500 space-y-0.5">
                    <div>Kanonis: https://{UGC_CANONICAL_HOST}/{pub.slug}</div>
                    <div>Alias: https://{UGC_ALIAS_HOST}/{pub.slug}</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-[#1E232D]">
                  <button
                    type="button"
                    onClick={() => onPreviewUgc(pub.slug, false)}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>view.vz.gay</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onPreviewUgc(pub.slug, true)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    pub.vz.gay
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenShareModal(doc)}
                    className="ml-auto px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>SEO / ACL</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
