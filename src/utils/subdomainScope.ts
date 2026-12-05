import { VZ_DESK_SUITE_APPS } from '../data/suiteApps';
import type { DeskDocType, DeskDocument, HostContext, Language } from '../types/desk';
import {
  ANF_SUBDOMAIN_HOST,
  CITE_SUBDOMAIN_HOST,
  DATA_SUBDOMAIN_HOST,
  DESK_HUB_HOST,
  UGC_CANONICAL_HOST,
} from './hybridRouter';

export type IsolatedServiceKey = DeskDocType | 'cite' | 'data' | 'anf';

export interface ScopedCollectionResult<T> {
  scoped: T[];
  otherAppsCount: number;
  isScoped: boolean;
  scopedDocType: DeskDocType | null;
}

export interface ScopedServiceIdentity {
  key: IsolatedServiceKey | 'hub' | 'ugc' | 'unlisted';
  isIsolated: boolean;
  isDedicatedApp: boolean;
  docType?: DeskDocType;
  name: string;
  domain: string;
  tagline: string;
  dbShardName: string;
  accentBgClass: string;
  accentTextClass: string;
  accentBorderClass: string;
  createLabel: string;
  trashTitle: string;
  trashDisclaimer: string;
  sharedTitle: string;
  sharedDisclaimer: string;
  /** Non-empty note for anf.vz.gay clarifying distinction from external vault.vz.gay */
  ecosystemNote?: string;
}

const APP_ACCENT_STYLES: Record<
  IsolatedServiceKey,
  { bg: string; text: string; border: string }
> = {
  docs: { bg: 'bg-blue-600', text: 'text-blue-600 dark:text-blue-400', border: 'border-blue-500/30' },
  sheets: { bg: 'bg-emerald-600', text: 'text-emerald-600 dark:text-emerald-400', border: 'border-emerald-500/30' },
  presentations: { bg: 'bg-orange-600', text: 'text-orange-600 dark:text-orange-400', border: 'border-orange-500/30' },
  forms: { bg: 'bg-purple-600', text: 'text-purple-600 dark:text-purple-400', border: 'border-purple-500/30' },
  diary: { bg: 'bg-teal-600', text: 'text-teal-600 dark:text-teal-400', border: 'border-teal-500/30' },
  press: { bg: 'bg-rose-600', text: 'text-rose-600 dark:text-rose-400', border: 'border-rose-500/30' },
  flowcharts: { bg: 'bg-sky-600', text: 'text-sky-600 dark:text-sky-400', border: 'border-sky-500/30' },
  draw: { bg: 'bg-amber-600', text: 'text-amber-600 dark:text-amber-400', border: 'border-amber-500/30' },
  craft: { bg: 'bg-indigo-600', text: 'text-indigo-600 dark:text-indigo-400', border: 'border-indigo-500/30' },
  design: { bg: 'bg-pink-600', text: 'text-pink-600 dark:text-pink-400', border: 'border-pink-500/30' },
  motion: { bg: 'bg-violet-600', text: 'text-violet-600 dark:text-violet-400', border: 'border-violet-500/30' },
  math: { bg: 'bg-emerald-700', text: 'text-emerald-700 dark:text-emerald-400', border: 'border-emerald-500/30' },
  ekonometrics: { bg: 'bg-blue-700', text: 'text-blue-700 dark:text-blue-400', border: 'border-blue-500/30' },
  metrics: { bg: 'bg-cyan-600', text: 'text-cyan-600 dark:text-cyan-400', border: 'border-cyan-500/30' },
  chat: { bg: 'bg-blue-600', text: 'text-blue-600 dark:text-blue-400', border: 'border-blue-500/30' },
  groups: { bg: 'bg-indigo-600', text: 'text-indigo-600 dark:text-indigo-400', border: 'border-indigo-500/30' },
  contacts: { bg: 'bg-teal-600', text: 'text-teal-600 dark:text-teal-400', border: 'border-teal-500/30' },
  cite: { bg: 'bg-violet-600', text: 'text-violet-600 dark:text-violet-400', border: 'border-violet-500/30' },
  data: { bg: 'bg-sky-600', text: 'text-sky-600 dark:text-sky-400', border: 'border-sky-500/30' },
  anf: { bg: 'bg-amber-600', text: 'text-amber-600 dark:text-amber-400', border: 'border-amber-500/30' },
};

/**
 * Returns true when the current hostname represents a dedicated, isolated service subdomain
 * (any of the 17 app subdomains, cite.vz.gay, data.vz.gay, or anf.vz.gay).
 * The unified portal Hub (desk.vz.gay) always returns false.
 */
export function isIsolatedSubdomainMode(hostContext: HostContext): boolean {
  return (
    (hostContext.mode === 'app' && Boolean(hostContext.appType)) ||
    hostContext.mode === 'cite' ||
    hostContext.mode === 'data' ||
    hostContext.mode === 'anf'
  );
}

/**
 * Returns the locked DeskDocType when operating inside one of the 17 app subdomains.
 * Returns null on Hub (desk.vz.gay) or non-document subdomains (cite, data, anf, ugc).
 */
export function getScopedDocType(hostContext: HostContext): DeskDocType | null {
  if (hostContext.mode === 'app' && hostContext.appType) {
    return hostContext.appType;
  }
  return null;
}

/**
 * Filters active (non-trashed) documents strictly by the active subdomain's file type.
 * On Hub (desk.vz.gay) and VZ Data (data.vz.gay), all documents remain visible.
 */
export function filterDocumentsForHostContext(
  documents: DeskDocument[],
  hostContext: HostContext
): ScopedCollectionResult<DeskDocument> {
  const scopedDocType = getScopedDocType(hostContext);
  if (!scopedDocType) {
    return {
      scoped: documents,
      otherAppsCount: 0,
      isScoped: false,
      scopedDocType: null,
    };
  }
  const scoped: DeskDocument[] = [];
  let otherAppsCount = 0;
  for (const doc of documents) {
    if (doc.type === scopedDocType) {
      scoped.push(doc);
    } else {
      otherAppsCount += 1;
    }
  }
  return {
    scoped,
    otherAppsCount,
    isScoped: true,
    scopedDocType,
  };
}

/**
 * Filters Recycle Bin documents strictly for the active subdomain.
 * E.g. on docs.vz.gay, trashed VZ Sheets files are hidden and counted in otherAppsCount.
 */
export function filterTrashedDocumentsForHostContext(
  trashedDocuments: DeskDocument[],
  hostContext: HostContext
): ScopedCollectionResult<DeskDocument> {
  return filterDocumentsForHostContext(trashedDocuments, hostContext);
}

/**
 * Filters Shared With Me documents strictly for the active subdomain.
 * E.g. on sheets.vz.gay, shared VZ Docs files are hidden and counted in otherAppsCount.
 */
export function filterSharedDocumentsForHostContext(
  sharedDocuments: DeskDocument[],
  hostContext: HostContext
): ScopedCollectionResult<DeskDocument> {
  return filterDocumentsForHostContext(sharedDocuments, hostContext);
}

/**
 * Resolves branding, D1 shard label, and localized scoped disclaimers for any HostContext.
 */
export function getScopedServiceIdentity(
  hostContext: HostContext,
  lang: Language = 'id'
): ScopedServiceIdentity {
  if (hostContext.mode === 'app' && hostContext.appType) {
    const docType = hostContext.appType;
    const spec = VZ_DESK_SUITE_APPS.find((a) => a.docType === docType);
    const name = spec?.name[lang] || `VZ ${docType}`;
    const domain = spec?.domain || `${docType}.vz.gay`;
    const tagline = spec?.reference[lang] || domain;
    const style = APP_ACCENT_STYLES[docType];

    return {
      key: docType,
      isIsolated: true,
      isDedicatedApp: true,
      docType,
      name,
      domain,
      tagline,
      dbShardName: `vz_${docType}_db`,
      accentBgClass: style.bg,
      accentTextClass: style.text,
      accentBorderClass: style.border,
      createLabel: lang === 'id' ? `Buat ${name} Baru` : `New ${name} File`,
      trashTitle: lang === 'id' ? `Tempat Sampah ${name}` : `${name} Recycle Bin`,
      trashDisclaimer:
        lang === 'id'
          ? `Tempat Sampah ini hanya menampilkan file ${name} yang dihapus. File yang dihapus dari aplikasi lain tersimpan terpisah dan dapat dilihat di Hub desk.vz.gay.`
          : `This Recycle Bin only displays deleted ${name} files. Deleted files from other apps remain separate and can be viewed in the desk.vz.gay Hub.`,
      sharedTitle: lang === 'id' ? `${name} Dibagikan ke Saya` : `${name} Shared with Me`,
      sharedDisclaimer:
        lang === 'id'
          ? `Halaman Dibagikan ke Saya ini hanya menampilkan file ${name} yang dibagikan kepada akun Anda. File kolaborasi dari aplikasi lain dapat diakses di Hub desk.vz.gay.`
          : `This Shared with Me view only displays ${name} files shared with your account. Shared files from other apps are available in the desk.vz.gay Hub.`,
    };
  }

  if (hostContext.mode === 'anf') {
    const style = APP_ACCENT_STYLES.anf;
    return {
      key: 'anf',
      isIsolated: true,
      isDedicatedApp: false,
      name: 'VZ ANF',
      domain: ANF_SUBDOMAIN_HOST,
      tagline:
        lang === 'id'
          ? 'Brankas Enkripsi .anf (Advanced/Archival Neural File) Internal VZ Desk'
          : 'Internal VZ Desk .anf (Advanced/Archival Neural File) Vault',
      dbShardName: 'vz_anf_db',
      accentBgClass: style.bg,
      accentTextClass: style.text,
      accentBorderClass: style.border,
      createLabel: lang === 'id' ? 'Enkripsi Berkas .anf' : 'Encrypt .anf File',
      trashTitle: lang === 'id' ? 'Tempat Sampah Brankas .anf' : '.anf Vault Recycle Bin',
      trashDisclaimer:
        lang === 'id'
          ? 'Brankas .anf internal beroperasi pada database modular vz_anf_db. Untuk melihat tempat sampah dokumen 17 aplikasi, buka Hub desk.vz.gay.'
          : 'Internal .anf Vault runs on the modular vz_anf_db shard. Open the desk.vz.gay Hub to inspect trashed files across all 17 apps.',
      sharedTitle: lang === 'id' ? 'Dibagikan di Ekosistem VZ Desk' : 'Shared in VZ Desk',
      sharedDisclaimer:
        lang === 'id'
          ? 'Berkas .anf terenkripsi dibuka secara lokal dengan kunci pribadi Anda. Untuk melihat dokumen bersama lintas aplikasi, buka Hub desk.vz.gay.'
          : 'Encrypted .anf files are unlocked locally with your key. Open desk.vz.gay Hub to view shared documents across apps.',
      ecosystemNote:
        lang === 'id'
          ? 'ANF adalah singkatan dari Advanced/Archival Neural File. Subdomain internal VZ Desk (anf.vz.gay) ini terpisah dari vault.vz.gay yang melayani brankas publik di luar VZ Desk.'
          : 'ANF stands for Advanced/Archival Neural File. This internal VZ Desk subdomain (anf.vz.gay) is separate from external vault.vz.gay outside VZ Desk.',
    };
  }

  if (hostContext.mode === 'cite') {
    const style = APP_ACCENT_STYLES.cite;
    return {
      key: 'cite',
      isIsolated: true,
      isDedicatedApp: false,
      name: 'VZ Cite',
      domain: CITE_SUBDOMAIN_HOST,
      tagline:
        lang === 'id'
          ? 'Manajer Referensi & Sitasi Akademik (DOI, BibTeX, Mendeley)'
          : 'Academic Reference & Citation Manager (DOI, BibTeX, Mendeley)',
      dbShardName: 'vz_cite_db',
      accentBgClass: style.bg,
      accentTextClass: style.text,
      accentBorderClass: style.border,
      createLabel: lang === 'id' ? 'Tambah Referensi' : 'Add Reference',
      trashTitle: lang === 'id' ? 'Tempat Sampah VZ Cite' : 'VZ Cite Recycle Bin',
      trashDisclaimer:
        lang === 'id'
          ? 'VZ Cite menyimpan pustaka referensi di database modular vz_cite_db. Untuk tempat sampah dokumen 17 aplikasi, buka Hub desk.vz.gay.'
          : 'VZ Cite stores reference libraries in vz_cite_db. Open desk.vz.gay Hub for the 17-app document Recycle Bin.',
      sharedTitle: lang === 'id' ? 'Sitasi & Berkas Bersama' : 'Shared References & Files',
      sharedDisclaimer:
        lang === 'id'
          ? 'Pustaka sitasi ini khusus untuk VZ Cite. Untuk dokumen bersama dari 17 aplikasi lain, buka Hub desk.vz.gay.'
          : 'This view is dedicated to VZ Cite. Open desk.vz.gay Hub for shared files from the 17 workspace apps.',
    };
  }

  if (hostContext.mode === 'data') {
    const style = APP_ACCENT_STYLES.data;
    return {
      key: 'data',
      isIsolated: true,
      isDedicatedApp: false,
      name: 'VZ Data',
      domain: DATA_SUBDOMAIN_HOST,
      tagline:
        lang === 'id'
          ? 'Drive Ruang Kerja, Ember Bersama & Indeks Aset R2'
          : 'Workspace Drive, Shared Buckets & R2 Asset Index',
      dbShardName: 'vz_data_db',
      accentBgClass: style.bg,
      accentTextClass: style.text,
      accentBorderClass: style.border,
      createLabel: lang === 'id' ? 'Unggah / Kelola Aset' : 'Upload / Manage Assets',
      trashTitle: lang === 'id' ? 'Tempat Sampah Drive VZ Data' : 'VZ Data Recycle Bin',
      trashDisclaimer:
        lang === 'id'
          ? 'Menampilkan tempat sampah berkas dan aset ruang kerja yang terindeks pada VZ Data.'
          : 'Shows trashed files and workspace assets indexed in VZ Data.',
      sharedTitle: lang === 'id' ? 'Ember Bersama & Berkas Dibagikan' : 'Shared Buckets & Files',
      sharedDisclaimer:
        lang === 'id'
          ? 'Menampilkan berkas bersama dan Ember Bersama di ruang kerja VZ Data.'
          : 'Shows shared files and Shared Buckets in VZ Data.',
    };
  }

  return {
    key: hostContext.mode === 'ugc' ? 'ugc' : hostContext.mode === 'unlisted' ? 'unlisted' : 'hub',
    isIsolated: false,
    isDedicatedApp: false,
    name: hostContext.mode === 'ugc' ? 'VZ View' : 'VZ Desk',
    domain: hostContext.mode === 'ugc' ? UGC_CANONICAL_HOST : DESK_HUB_HOST,
    tagline:
      lang === 'id'
        ? 'Portal Hub 17 Aplikasi Ruang Kerja & Layanan Modular'
        : '17-App Workspace Hub & Modular Services Portal',
    dbShardName: 'vz_desk_db',
    accentBgClass: 'bg-blue-600',
    accentTextClass: 'text-blue-600 dark:text-blue-400',
    accentBorderClass: 'border-blue-500/30',
    createLabel: lang === 'id' ? 'Buat Berkas Baru' : 'New File',
    trashTitle: lang === 'id' ? 'Tempat Sampah (Semua Aplikasi)' : 'Recycle Bin (All Apps)',
    trashDisclaimer:
      lang === 'id'
        ? 'Menampilkan seluruh berkas yang dihapus dari 17 aplikasi di Hub desk.vz.gay.'
        : 'Displays all deleted files across all 17 apps in the desk.vz.gay Hub.',
    sharedTitle: lang === 'id' ? 'Dibagikan ke Saya (Semua Aplikasi)' : 'Shared with Me (All Apps)',
    sharedDisclaimer:
      lang === 'id'
        ? 'Menampilkan seluruh dokumen yang dibagikan kepada Anda di seluruh aplikasi VZ Desk.'
        : 'Displays all documents shared with you across the VZ Desk suite.',
  };
}
