import { useRef } from 'react';
import {
  ArrowUpRight,
  ChevronRight,
  FileArchive,
  FileUp,
  Link2,
  MonitorCheck,
  ShieldCheck,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import { VZ_DESK_SUITE_APPS } from '../data/suiteApps';
import type { DeskDocType, Language, VzDeskGroupId } from '../types/desk';
import {
  getVzFileFormat,
  getVzFileInputAcceptString,
  VZ_FILE_FORMATS,
  VZ_PACKAGE_SCHEMA_VERSION,
  VZ_SHORTCUT_EXTENSION,
  VZ_SHORTCUT_MIME_TYPE,
} from '../utils/vzFileEcosystem';
import { ServiceIcon } from './ServiceIcon';

interface SuiteHubViewProps {
  lang: Language;
  onLaunchIntegrated: (type: DeskDocType, appTitle: string) => void;
  onSwitchSubdomain: (domain: string) => void;
  onOpenCite?: () => void;
  onImportVzFiles?: (files: FileList | File[]) => void;
}

const GROUP_ORDER: VzDeskGroupId[] = [
  'documents_publishing',
  'visual_3d',
  'analytics_math',
  'communication',
];

export function SuiteHubView({
  lang,
  onLaunchIntegrated,
  onSwitchSubdomain,
  onOpenCite,
  onImportVzFiles,
}: SuiteHubViewProps) {
  const t = DESK_COPY[lang].suite;
  const catalogImportRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-10">
      <div className="max-w-3xl">
        <p className="font-mono text-xs text-blue-600 dark:text-blue-400">
          desk.vz.gay · 17/17 Hybrid Apps · Dedicated *.vz.gay Subdomains
        </p>
        <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
          {t.title}
        </h1>
        <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
          {t.subtitle}
        </p>
      </div>

      <div className="space-y-10">
        {GROUP_ORDER.map((groupId) => {
          const apps = VZ_DESK_SUITE_APPS.filter((a) => a.group === groupId);
          const groupMeta = t.groups[groupId];

          return (
            <section key={groupId} className="space-y-4">
              <div className="border-b border-slate-200 dark:border-[#232732] pb-2.5 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                      {groupMeta.title}
                    </h2>
                    {groupId === 'communication' && (
                      <span
                        data-testid="suite-hub-comm-encryption-badge"
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                      >
                        <span>🔒</span>
                        <span>
                          {lang === 'id'
                            ? 'Terenkripsi Tambahan (AES-256-GCM)'
                            : 'Additional Encryption (AES-256-GCM)'}
                        </span>
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                    {groupMeta.subtitle}
                  </p>
                  {groupId === 'communication' && (
                    <p className="mt-1.5 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
                      {lang === 'id'
                        ? 'Perlindungan Privasi Tim: Data VZ Chat, VZ Groups, dan VZ Contacts dienkripsi otomatis menggunakan AES-256-GCM (PBKDF2-SHA256) saat disimpan di server & Cloudflare D1, serta mendukung ekspor brankas .anf.'
                        : 'Team Privacy Protection: VZ Chat, VZ Groups, and VZ Contacts payloads are automatically encrypted with AES-256-GCM (PBKDF2-SHA256) at rest on server & Cloudflare D1, and support .anf vault export.'}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {apps.map((app) => (
                  <div
                    key={app.id}
                    className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-[#1C202B] text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                          <ServiceIcon name={app.iconName} className="w-4 h-4" />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span
                            data-testid={`suite-ext-badge-${app.docType}`}
                            className="px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-500/15 border border-sky-200/80 dark:border-sky-500/30 font-mono text-[11px] font-semibold text-sky-700 dark:text-sky-300"
                          >
                            {getVzFileFormat(app.docType).extension}
                          </span>
                          <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
                            {t.integratedLabel}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                          {app.name[lang]}
                        </h3>
                        <span className="font-mono text-xs text-blue-600 dark:text-blue-400">
                          {app.domain}
                        </span>
                      </div>

                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {app.reference[lang]}
                      </p>
                      <p className="mt-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {app.description[lang]}
                      </p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-[#1E232D] flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => onLaunchIntegrated(app.docType, app.name[lang])}
                        className="inline-flex items-center gap-1 font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>{t.openBuiltIn}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onSwitchSubdomain(app.domain)}
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>{t.launchSubdomain}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      <div className="pt-4 border-t border-slate-200 dark:border-[#232732] space-y-4">
        <div>
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            {lang === 'id'
              ? 'Ekosistem Akademik & Publikasi Ilmiah vz.gay'
              : 'vz.gay Academic & Scientific Publishing Ecosystem'}
          </span>
          <h2 className="mt-1 font-display text-lg font-semibold text-slate-900 dark:text-white">
            {lang === 'id'
              ? 'Integrasi Sitasi Ilmiah (cite.vz.gay), Mendeley API & Portal Jurnal OJS (journal.vz.gay)'
              : 'Academic Citation Integration (cite.vz.gay), Mendeley API & OJS Journal Portal (journal.vz.gay)'}
          </h2>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {lang === 'id'
              ? 'Dirancang sebagai alternatif legal dan gratis bagi mahasiswa, dosen, serta peneliti tanpa lisensi Office komersial.'
              : 'Designed as a legal, zero-cost alternative for students, faculty, and researchers without commercial Office licenses.'}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-indigo-200 dark:border-indigo-500/30 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                  cite.vz.gay
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-mono text-[10px] font-semibold">
                  {lang === 'id' ? 'Aktif di Editor VZ Desk' : 'Active in VZ Desk Editors'}
                </span>
              </div>
              <h3 className="mt-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                {lang === 'id'
                  ? 'VZ Cite — Manajer Referensi & Integrasi API Mendeley'
                  : 'VZ Cite — Reference Manager & Mendeley API Integration'}
              </h3>
              <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {lang === 'id'
                  ? 'Sisipkan sitasi in-text dan daftar pustaka otomatis (APA 7th, IEEE, Harvard, Chicago), impor pustaka Mendeley Cloud API / .ris / BibTeX (.bib), serta pencarian DOI langsung via Crossref.'
                  : 'Insert in-text citations and auto-bibliographies (APA 7th, IEEE, Harvard, Chicago), import Mendeley Cloud API / .ris / BibTeX (.bib) libraries, and lookup DOIs live via Crossref.'}
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-[#1E232D] flex flex-wrap items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() =>
                  onOpenCite
                    ? onOpenCite()
                    : onSwitchSubdomain('cite.vz.gay')
                }
                className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                <span>
                  {lang === 'id'
                    ? 'Buka Manajer Referensi VZ Cite'
                    : 'Open VZ Cite Reference Manager'}
                </span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onSwitchSubdomain('cite.vz.gay')}
                className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
              >
                <span>cite.vz.gay</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-amber-200 dark:border-amber-500/30 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-amber-600 dark:text-amber-400">
                  journal.vz.gay
                </span>
                <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 font-mono text-[10px] font-semibold">
                  COMING SOON · OJS Ecosystem
                </span>
              </div>
              <h3 className="mt-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                {lang === 'id'
                  ? 'VZ Journal — Portal Publikasi Ilmiah & Open Journal Systems (OJS)'
                  : 'VZ Journal — Scientific Publishing & Open Journal Systems (OJS) Portal'}
              </h3>
              <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {lang === 'id'
                  ? 'Portal jurnal ilmiah terintegrasi dalam daftar layanan vz.gay. Naskah IMRAD dan metadata sitasi dari VZ Docs & cite.vz.gay dirancang kompatibel langsung dengan alur submisi OJS journal.vz.gay.'
                  : 'Integrated scientific journal portal in the vz.gay service lineup. IMRAD manuscripts and citation metadata from VZ Docs & cite.vz.gay are built for direct compatibility with journal.vz.gay OJS submission workflows.'}
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-[#1E232D] flex items-center justify-between text-xs">
              <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
                {lang === 'id'
                  ? 'Terdaftar di Peta Layanan vz.gay (Segera Hadir)'
                  : 'Listed on vz.gay Service Roadmap (Coming Soon)'}
              </span>
              <span className="font-mono text-[11px] text-slate-400">OJS · Crossref · Open Access</span>
            </div>
          </div>
        </div>
      </div>

      {/* Official VZ Desk 17-Extension File Ecosystem & .vzdesk Cloud Shortcut Catalog */}
      <section
        id="vz-file-ecosystem"
        data-testid="suite-vz-file-ecosystem-catalog"
        className="pt-6 border-t border-slate-200 dark:border-[#232732] space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
              VZ Open Package v{VZ_PACKAGE_SCHEMA_VERSION} · 17 Native ZIP Extensions + {VZ_SHORTCUT_EXTENSION}
            </span>
            <h2 className="mt-1 font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
              {lang === 'id'
                ? 'Katalog Resmi Ekosistem Ekstensi Berkas VZ Desk'
                : 'Official VZ Desk File Extension Ecosystem Catalog'}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
              {lang === 'id'
                ? 'Setiap aplikasi VZ Desk memiliki ekstensi berkas offline terkompresi ZIP mandiri (seperti OpenDocument/Office modern) plus satu ekstensi pintasan cloud universal .vzdesk (seperti .gdoc) yang langsung mengarah ke subdomain khusus tiap aplikasi.'
                : 'Every VZ Desk app ships with its own self-contained ZIP offline file extension (like modern OpenDocument/Office formats) plus one universal .vzdesk cloud shortcut extension pointing directly to each app’s dedicated subdomain.'}
            </p>
          </div>
          {onImportVzFiles && (
            <div className="shrink-0">
              <input
                ref={catalogImportRef}
                type="file"
                multiple
                accept={getVzFileInputAcceptString()}
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onImportVzFiles(e.target.files);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                data-testid="suite-catalog-import-vz-btn"
                onClick={() => catalogImportRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <FileUp className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Impor Berkas .vz* / .vzdesk' : 'Import .vz* / .vzdesk File'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Format Architecture Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-2">
            <div className="flex items-center gap-2 text-sky-600 dark:text-sky-400">
              <FileArchive className="w-4 h-4 shrink-0" />
              <h3 className="text-xs font-bold uppercase tracking-wide">
                {lang === 'id' ? '1. Paket Offline Penuh (17 .vz*)' : '1. Full Offline Package (17 .vz*)'}
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {lang === 'id'
                ? 'Kontainer ZIP v2 dengan kompresi selektif: mimetype (STORE), manifest.json + content.json (DEFLATE), dan aset media biner di assets/ (Level 0 STORE) lengkap dengan checksum SHA-256.'
                : 'ZIP v2 container with selective compression: uncompressed mimetype, DEFLATE manifest.json + content.json, and Level-0 STORE binary media inside assets/ verified by SHA-256.'}
            </p>
            <pre className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono text-[11px] text-slate-700 dark:text-slate-300 overflow-x-auto leading-relaxed">
{`dokumen.vzdoc (ZIP v2)
├─ mimetype          # STORE (ISO style)
├─ manifest.json     # schema 2.0.0 + SHA-256
├─ content.json      # Payload penuh aplikasi
├─ assets/           # Media biner (STORE)
└─ README.txt`}
            </pre>
          </div>

          <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-2">
            <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
              <Link2 className="w-4 h-4 shrink-0" />
              <h3 className="text-xs font-bold uppercase tracking-wide">
                {lang === 'id'
                  ? `2. Pintasan Cloud Universal (${VZ_SHORTCUT_EXTENSION})`
                  : `2. Universal Cloud Shortcut (${VZ_SHORTCUT_EXTENSION})`}
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {lang === 'id'
                ? 'Satu ekstensi ringan untuk seluruh 17 aplikasi (mirip .gdoc). Meskipun dokumen dibuat dari desk.vz.gay, tautan pintasan selalu mengarah langsung ke subdomain aplikasi khusus (docs.vz.gay, sheets.vz.gay, diary.vz.gay, dst.).'
                : 'One lightweight extension across all 17 apps (.gdoc style). Even when created on desk.vz.gay, shortcut URLs always point straight to each app’s dedicated *.vz.gay subdomain.'}
            </p>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono text-[11px] text-slate-700 dark:text-slate-300 space-y-1">
              <div>
                <span className="text-slate-400">MIME:</span> {VZ_SHORTCUT_MIME_TYPE}
              </div>
              <div>
                <span className="text-slate-400">URL:</span> https://&lt;app&gt;.vz.gay/?doc=&lt;id&gt;
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-2">
            <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400">
              <MonitorCheck className="w-4 h-4 shrink-0" />
              <h3 className="text-xs font-bold uppercase tracking-wide">
                {lang === 'id' ? '3. PWA File Handlers & Kompatibilitas' : '3. PWA File Handlers & Legacy Support'}
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {lang === 'id'
                ? 'Saat VZ Desk dipasang sebagai PWA (desktop maupun mobile), klik ganda di File Explorer, Finder, atau File Manager hanya aktif untuk 17 ekstensi .vz* dan .vzdesk. Berkas .json, .vzdoc.json, dan .vdoc.json sengaja tidak didaftarkan agar tidak pernah bentrok dengan berkas JSON milik developer.'
                : 'When installed as a desktop or mobile PWA, OS file-manager double-click strictly binds only the 17 .vz* extensions and .vzdesk. Generic .json, .vzdoc.json, and .vdoc.json files are intentionally excluded so developer JSON files are never hijacked.'}
            </p>
            <div className="flex items-start gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 pt-1">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                {lang === 'id'
                  ? 'Arsip lama .vzdoc.json (v1) & Brankas .anf tetap bisa dibuka khusus lewat tombol Impor in-app (non-klik ganda OS)'
                  : 'Legacy .vzdoc.json (v1) & .anf Vault remain supported via in-app Import only (never OS double-click)'}
              </span>
            </div>
          </div>
        </div>

        {/* Official 17-Extension Specification Table */}
        <div className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#0F1218] border-b border-slate-200 dark:border-[#232732] text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">{lang === 'id' ? 'Aplikasi' : 'Application'}</th>
                  <th className="px-4 py-2.5 font-semibold">{lang === 'id' ? 'Ekstensi Offline' : 'Offline Ext'}</th>
                  <th className="px-4 py-2.5 font-semibold">{lang === 'id' ? 'Subdomain Pintasan (.vzdesk)' : 'Shortcut Subdomain'}</th>
                  <th className="px-4 py-2.5 font-semibold">MIME Type</th>
                  <th className="px-4 py-2.5 font-semibold">{lang === 'id' ? 'Isi Paket' : 'Package Contents'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1F2430]">
                {VZ_FILE_FORMATS.map((fmt) => (
                  <tr
                    key={fmt.docType}
                    className="hover:bg-slate-50/70 dark:hover:bg-[#171B24] transition-colors"
                  >
                    <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {fmt.appName[lang]}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-500/15 border border-sky-200/70 dark:border-sky-500/30 font-mono text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                        {fmt.extension}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                      https://{fmt.subdomain}/?doc=...
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {fmt.mimeType}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300 min-w-[220px]">
                      {fmt.description[lang]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}

