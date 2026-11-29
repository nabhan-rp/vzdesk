/**
 * VZ Cite (`cite.vz.gay`) & Mendeley / Crossref / BibTeX / RIS Academic Reference Engine
 *
 * Designed as a legal, student-friendly alternative to commercial add-ins and LibreOffice's limited
 * built-in reference manager, with direct synergy toward `journal.vz.gay` (OJS Academic Portal).
 */
import type {
  CitationItem,
  CitationSourceKind,
  CitationStyleId,
  DeskDocument,
  DocCoverPageConfig,
  DocMailMergeConfig,
  DocPageLayoutConfig,
  DocRichSettings,
} from '../types/desk';

export const DEFAULT_DOC_PAGE_LAYOUT: DocPageLayoutConfig = {
  paperSize: 'a4',
  orientation: 'portrait',
  margins: 'normal',
  columns: 1,
  pageNumberPosition: 'bottom-right',
  pageNumberFormat: 'page_x_of_y',
  headerText: '',
  footerText: '',
  printTitlePlacement: 'none',
  lineSpacing: '1.5',
  fontFamily: 'sans',
  watermarkText: '',
  showRuler: true,
  showCosmeticGridlines: false,
  multiPageGridCols: 1,
  spellCheckEnabled: false,
  spellCheckLang: 'id',
};

export const DEFAULT_DOC_COVER_PAGE: DocCoverPageConfig = {
  enabled: false,
  title: '',
  subtitle: '',
  author: '',
  institution: '',
  date: new Date().toISOString().slice(0, 10),
  accentColor: '#2563EB',
  style: 'academic',
};

export const DEFAULT_DOC_MAIL_MERGE: DocMailMergeConfig = {
  enabled: false,
  fields: ['Nama', 'Email', 'Instansi', 'Jabatan'],
  recipients: [
    {
      Nama: 'Dr. Raka Pratama, M.Kom.',
      Email: 'raka@imy.li',
      Instansi: 'Fakultas Ilmu Komputer — Universitas Nusantara',
      Jabatan: 'Ketua Program Studi',
    },
    {
      Nama: 'Ir. Nadia Kusuma, M.T.',
      Email: 'nadia@imy.li',
      Instansi: 'Pusat Riset Sistem Terdistribusi',
      Jabatan: 'Koordinator Riset',
    },
  ],
  activeRecipientIndex: 0,
};

export const DEFAULT_DOC_RICH_SETTINGS: Required<DocRichSettings> = {
  pageLayout: { ...DEFAULT_DOC_PAGE_LAYOUT },
  coverPage: { ...DEFAULT_DOC_COVER_PAGE },
  citations: {
    style: 'apa',
    autoAppendBibliography: true,
    items: [],
  },
  mailMerge: { ...DEFAULT_DOC_MAIL_MERGE },
  reviewComments: [],
};

export function createDefaultDocRichSettings(): Required<DocRichSettings> {
  return {
    pageLayout: { ...DEFAULT_DOC_PAGE_LAYOUT },
    coverPage: { ...DEFAULT_DOC_COVER_PAGE },
    citations: {
      style: 'apa',
      autoAppendBibliography: true,
      items: [],
    },
    mailMerge: { ...DEFAULT_DOC_MAIL_MERGE },
    reviewComments: [],
  };
}

export const STARTER_MENDELEY_CITE_LIBRARY: CitationItem[] = [
  {
    id: 'cite-ojs-2026',
    bibtexKey: 'pratama2026ojs',
    kind: 'journal',
    title:
      'Open-Access Academic Publishing & Real-Time Collaborative Word Processing on Edge Networks',
    authors: ['Pratama, Raka', 'Kusuma, Nadia'],
    year: '2026',
    venue: 'VZ Journal of Open Science & Distributed Systems (journal.vz.gay)',
    volume: '14',
    issue: '2',
    pages: '112-128',
    doi: '10.5281/zenodo.2026114',
    url: 'https://journal.vz.gay',
    mendeleyId: 'mnd-98120a4f',
  },
  {
    id: 'cite-odf-2025',
    bibtexKey: 'wijaya2025opendocument',
    kind: 'conference',
    title:
      'Interoperability of OASIS OpenDocument Format 1.3 and Web-Native Office Ecosystems for Higher Education',
    authors: ['Wijaya, Arif', 'Santoso, Budi', 'Halim, Citra'],
    year: '2025',
    venue: 'Proceedings of the International Conference on Educational Technology & Open Standards',
    pages: '45-59',
    doi: '10.1145/362025.362099',
    url: 'https://cite.vz.gay',
    mendeleyId: 'mnd-74319c2e',
  },
  {
    id: 'cite-econometrics-2024',
    bibtexKey: 'wooldridge2024intro',
    kind: 'book',
    title: 'Introductory Econometrics: A Modern Quantitative Approach for Policy & Business',
    authors: ['Wooldridge, Jeffrey M.'],
    year: '2024',
    venue: 'Academic Quantitative Press',
    pages: '1-790',
    doi: '10.1007/978-3-031-2024',
    mendeleyId: 'mnd-55102b8d',
  },
  {
    id: 'cite-avif-jxl-2026',
    bibtexKey: 'sari2026nextgen',
    kind: 'journal',
    title:
      'Evaluating WebP, AVIF, and JPEG XL Compression Efficiency for Cloud Object Storage in Serverless Applications',
    authors: ['Sari, Dewi', 'Nugroho, Fajar'],
    year: '2026',
    venue: 'Journal of Web Engineering & Cloud Storage Optimization',
    volume: '9',
    issue: '1',
    pages: '19-34',
    doi: '10.1109/JWEC.2026.01934',
    mendeleyId: 'mnd-31084e1a',
  },
];

export const CITATION_STYLE_OPTIONS: { id: CitationStyleId; label: string }[] = [
  { id: 'apa', label: 'APA 7th Edition' },
  { id: 'ieee', label: 'IEEE Numeric' },
  { id: 'harvard', label: 'Harvard Author-Date' },
  { id: 'chicago', label: 'Chicago 17th' },
  { id: 'mla9', label: 'MLA 9th Edition' },
  { id: 'vancouver', label: 'Vancouver (Biomedical)' },
  { id: 'turabian', label: 'Turabian 9th' },
  { id: 'nature', label: 'Nature Journal' },
  { id: 'bibtex_latex', label: 'LaTeX / BibTeX (\\cite)' },
];

export function formatLatexCiteCommand(item: CitationItem): string {
  const safeKey = (item.bibtexKey || item.id || 'ref').replace(/[^a-zA-Z0-9_:-]/g, '');
  return `\\cite{${safeKey || 'ref'}}`;
}

export function formatInTextCitation(
  item: CitationItem,
  style: CitationStyleId,
  index1Based = 1
): string {
  const firstAuthor = (item.authors[0] || 'Anonim').split(',')[0].trim();
  const hasEtAl = item.authors.length > 2;
  const twoAuthors =
    item.authors.length === 2
      ? `${firstAuthor} & ${item.authors[1].split(',')[0].trim()}`
      : firstAuthor;
  const twoAuthorsAnd =
    item.authors.length === 2
      ? `${firstAuthor} and ${item.authors[1].split(',')[0].trim()}`
      : firstAuthor;
  const authorLabel = hasEtAl ? `${firstAuthor} et al.` : twoAuthors;
  const authorLabelAnd = hasEtAl ? `${firstAuthor} et al.` : twoAuthorsAnd;
  const year = item.year || 'n.d.';

  switch (style) {
    case 'ieee':
      return `[${index1Based}]`;
    case 'vancouver':
      return `(${index1Based})`;
    case 'nature':
      return `^${index1Based}^`;
    case 'bibtex_latex':
      return formatLatexCiteCommand(item);
    case 'mla9':
      return `(${authorLabelAnd}${item.pages ? ` ${item.pages}` : ''})`;
    case 'turabian':
      return `(${authorLabelAnd} ${year}${item.pages ? `, ${item.pages}` : ''})`;
    case 'harvard':
      return `(${authorLabel} ${year})`;
    case 'chicago':
      return `(${authorLabel} ${year}${item.pages ? `, ${item.pages}` : ''})`;
    case 'apa':
    case 'apa7':
    default:
      return `(${authorLabel}, ${year})`;
  }
}

export function formatBibliographyEntry(
  item: CitationItem,
  style: CitationStyleId,
  index1Based = 1
): string {
  const authorsJoined = item.authors.length > 0 ? item.authors.join('; ') : 'Anonymous';
  const authorsComma = item.authors.length > 0 ? item.authors.join(', ') : 'Anonymous';
  const year = item.year || 'n.d.';
  const title = item.title || 'Untitled Reference';
  const venue = item.venue || 'Academic Source';
  const volIssue = item.volume
    ? `${item.volume}${item.issue ? `(${item.issue})` : ''}`
    : '';
  const pages = item.pages ? `, ${item.pages}` : '';
  const doiClean = item.doi ? item.doi.replace(/^https?:\/\/doi\.org\//i, '') : '';
  const doiPart = doiClean ? ` https://doi.org/${doiClean}` : '';

  switch (style) {
    case 'ieee':
      return `[${index1Based}] ${authorsJoined}, "${title}," *${venue}*${
        volIssue ? `, vol. ${volIssue}` : ''
      }${item.pages ? `, pp. ${item.pages}` : ''}, ${year}.${doiPart}`;
    case 'mla9':
      return `${authorsComma}. "${title}." *${venue}*${
        item.volume ? `, vol. ${item.volume}` : ''
      }${item.issue ? `, no. ${item.issue}` : ''}, ${year}${
        item.pages ? `, pp. ${item.pages}` : ''
      }.${doiPart}`;
    case 'vancouver':
      return `${index1Based}. ${authorsComma}. ${title}. ${venue}. ${year}${
        volIssue ? `;${volIssue}` : ''
      }${item.pages ? `:${item.pages}` : ''}.${doiClean ? ` doi:${doiClean}` : ''}`;
    case 'turabian':
      return `${authorsComma}. ${year}. "${title}." *${venue}*${
        volIssue ? ` ${volIssue}` : ''
      }${item.pages ? `: ${item.pages}` : ''}.${doiPart}`;
    case 'nature':
      return `${index1Based}. ${authorsComma}. ${title}. *${venue}*${
        item.volume ? ` **${item.volume}**` : ''
      }${item.pages ? `, ${item.pages}` : ''} (${year}).${doiPart}`;
    case 'bibtex_latex': {
      const key = (item.bibtexKey || item.id || `ref${index1Based}`).replace(/[^a-zA-Z0-9_:-]/g, '');
      const entryType =
        item.kind === 'book'
          ? 'book'
          : item.kind === 'conference'
          ? 'inproceedings'
          : item.kind === 'thesis'
          ? 'phdthesis'
          : item.kind === 'webpage'
          ? 'misc'
          : 'article';
      return `@${entryType}{${key}, author={${item.authors.join(' and ') || 'Anonymous'}}, title={${title}}, journal={${venue}}, year={${year}}${
        item.volume ? `, volume={${item.volume}}` : ''
      }${item.pages ? `, pages={${item.pages}}` : ''}${doiClean ? `, doi={${doiClean}}` : ''}}`;
    }
    case 'harvard':
      return `${authorsJoined} (${year}) '${title}', *${venue}*${
        volIssue ? `, ${volIssue}` : ''
      }${pages}.${doiPart}`;
    case 'chicago':
      return `${authorsJoined}. ${year}. "${title}." *${venue}*${
        volIssue ? ` ${volIssue}` : ''
      }${pages}.${doiPart}`;
    case 'apa':
    case 'apa7':
    default:
      return `${authorsJoined} (${year}). ${title}. *${venue}*${
        volIssue ? `, ${volIssue}` : ''
      }${pages}.${doiPart}`;
  }
}

export function buildFormattedBibliographyMarkdown(
  items: CitationItem[],
  style: CitationStyleId,
  lang: 'id' | 'en' = 'id'
): string {
  if (!items || items.length === 0) return '';
  const heading =
    lang === 'id'
      ? `## Daftar Pustaka (${style.toUpperCase()})`
      : `## References (${style.toUpperCase()})`;
  const lines = items.map((item, idx) => `- ${formatBibliographyEntry(item, style, idx + 1)}`);
  return `${heading}\n\n${lines.join('\n')}`;
}

export const generateBibliographyMarkdown = buildFormattedBibliographyMarkdown;
export const formatBibliographyBlock = buildFormattedBibliographyMarkdown;

/**
 * Parses BibTeX (.bib) text into CitationItem records.
 */
export function parseBibtexToCitations(rawBibtex: string): CitationItem[] {
  const text = String(rawBibtex || '');
  const entryRegex = /@(\w+)\s*\{\s*([^,\s]+)\s*,([\s\S]*?)\n\s*\}/g;
  const items: CitationItem[] = [];

  const extractField = (body: string, fieldName: string): string => {
    const regex = new RegExp(`${fieldName}\\s*=\\s*(?:\\{([\\s\\S]*?)\\}|"([\\s\\S]*?)")`, 'i');
    const match = body.match(regex);
    return (match?.[1] ?? match?.[2] ?? '').replace(/\s+/g, ' ').trim();
  };

  let match: RegExpExecArray | null;
  while ((match = entryRegex.exec(text)) !== null) {
    const rawType = (match[1] || 'article').toLowerCase();
    const bibtexKey = (match[2] || `ref_${items.length + 1}`).trim();
    const body = match[3] || '';

    const title = extractField(body, 'title');
    if (!title) continue;
    const rawAuthor = extractField(body, 'author');
    const authors = rawAuthor
      ? rawAuthor
          .split(/\s+and\s+/i)
          .map((a) => a.trim())
          .filter(Boolean)
      : ['Anonymous'];
    const year = extractField(body, 'year') || new Date().getFullYear().toString();
    const venue =
      extractField(body, 'journal') ||
      extractField(body, 'booktitle') ||
      extractField(body, 'publisher') ||
      extractField(body, 'school') ||
      'Academic Publication';

    let kind: CitationSourceKind = 'journal';
    if (rawType.includes('inproceedings') || rawType.includes('conference')) kind = 'conference';
    else if (rawType.includes('book')) kind = 'book';
    else if (rawType.includes('thesis')) kind = 'thesis';

    items.push({
      id: `bib-${bibtexKey}-${items.length}`,
      bibtexKey,
      kind,
      title,
      authors,
      year,
      venue,
      volume: extractField(body, 'volume') || undefined,
      issue: extractField(body, 'number') || undefined,
      pages: extractField(body, 'pages') || undefined,
      doi: extractField(body, 'doi') || undefined,
      url: extractField(body, 'url') || undefined,
    });
  }

  return items;
}

/**
 * Parses RIS (.ris — Mendeley / Zotero / EndNote standard) text into CitationItem records.
 */
export function parseRisToCitations(rawRis: string): CitationItem[] {
  const blocks = String(rawRis || '')
    .replace(/\r\n/g, '\n')
    .split(/\nER\s+-\s*/i);
  const items: CitationItem[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    let ty = 'JOUR';
    let title = '';
    const authors: string[] = [];
    let year = '';
    let venue = '';
    let volume = '';
    let issue = '';
    let sp = '';
    let ep = '';
    let doi = '';
    let url = '';

    for (const line of lines) {
      const m = line.match(/^([A-Z0-9]{2})\s+-\s+(.*)$/);
      if (!m) continue;
      const tag = m[1];
      const val = m[2].trim();
      if (tag === 'TY') ty = val;
      else if (tag === 'TI' || tag === 'T1') title = title || val;
      else if (tag === 'AU' || tag === 'A1') authors.push(val);
      else if (tag === 'PY' || tag === 'Y1') year = val.slice(0, 4);
      else if (tag === 'JO' || tag === 'T2' || tag === 'JF' || tag === 'PB') venue = venue || val;
      else if (tag === 'VL') volume = val;
      else if (tag === 'IS') issue = val;
      else if (tag === 'SP') sp = val;
      else if (tag === 'EP') ep = val;
      else if (tag === 'DO') doi = val;
      else if (tag === 'UR') url = val;
    }

    if (!title) continue;
    const firstLastName = (authors[0] || 'ref')
      .split(',')[0]
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    const bibtexKey = `${firstLastName || 'ref'}${year || '2026'}`;
    let kind: CitationSourceKind = 'journal';
    if (ty.includes('CONF') || ty.includes('CPAPER')) kind = 'conference';
    else if (ty.includes('BOOK')) kind = 'book';
    else if (ty.includes('THES')) kind = 'thesis';

    items.push({
      id: `ris-${bibtexKey}-${items.length}`,
      bibtexKey,
      kind,
      title,
      authors: authors.length > 0 ? authors : ['Anonymous'],
      year: year || '2026',
      venue: venue || 'Academic Source',
      volume: volume || undefined,
      issue: issue || undefined,
      pages: sp ? (ep ? `${sp}-${ep}` : sp) : undefined,
      doi: doi || undefined,
      url: url || undefined,
    });
  }

  return items;
}

export function exportCitationsToBibtex(items: CitationItem[]): string {
  return items
    .map((item) => {
      const typeMap: Record<CitationSourceKind, string> = {
        journal: 'article',
        conference: 'inproceedings',
        book: 'book',
        thesis: 'phdthesis',
        webpage: 'misc',
      };
      const fields: string[] = [
        `  author = {${item.authors.join(' and ')}}`,
        `  title = {${item.title}}`,
        `  year = {${item.year}}`,
        item.kind === 'conference'
          ? `  booktitle = {${item.venue}}`
          : `  journal = {${item.venue}}`,
      ];
      if (item.volume) fields.push(`  volume = {${item.volume}}`);
      if (item.issue) fields.push(`  number = {${item.issue}}`);
      if (item.pages) fields.push(`  pages = {${item.pages}}`);
      if (item.doi) fields.push(`  doi = {${item.doi}}`);
      if (item.url) fields.push(`  url = {${item.url}}`);
      return `@${typeMap[item.kind] || 'article'}{${item.bibtexKey || item.id},\n${fields.join(
        ',\n'
      )}\n}`;
    })
    .join('\n\n');
}

export function exportCitationsToRis(items: CitationItem[]): string {
  return items
    .map((item) => {
      const ty =
        item.kind === 'book'
          ? 'BOOK'
          : item.kind === 'conference'
          ? 'CONF'
          : item.kind === 'thesis'
          ? 'THES'
          : 'JOUR';
      const lines: string[] = [`TY  - ${ty}`, `TI  - ${item.title}`];
      for (const au of item.authors) {
        lines.push(`AU  - ${au}`);
      }
      lines.push(`PY  - ${item.year}`);
      lines.push(`JO  - ${item.venue}`);
      if (item.volume) lines.push(`VL  - ${item.volume}`);
      if (item.issue) lines.push(`IS  - ${item.issue}`);
      if (item.pages) lines.push(`SP  - ${item.pages}`);
      if (item.doi) lines.push(`DO  - ${item.doi}`);
      if (item.url) lines.push(`UR  - ${item.url}`);
      lines.push('ER  - ');
      return lines.join('\n');
    })
    .join('\n\n');
}

export const citationsToBibtex = exportCitationsToBibtex;
export const citationsToRis = exportCitationsToRis;

/**
 * Fetches live academic reference metadata by DOI or query from Crossref REST API.
 */
export async function lookupCrossrefByDoiOrQuery(query: string): Promise<CitationItem[]> {
  const clean = query.trim();
  if (!clean) return [];

  const isDoi = /^10\.\d{4,9}\/[-._;()/:A-Z0-9]+$/i.test(
    clean.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
  );
  const cleanDoi = clean.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');

  const endpoint = isDoi
    ? `https://api.crossref.org/works/${encodeURIComponent(cleanDoi)}`
    : `https://api.crossref.org/works?query=${encodeURIComponent(clean)}&rows=5`;

  const res = await fetch(endpoint, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Gagal mengambil metadata referensi dari Crossref (${res.status}).`);
  }
  const data = (await res.json()) as {
    message?: {
      items?: Array<Record<string, unknown>>;
      title?: string[];
      author?: Array<{ given?: string; family?: string }>;
      issued?: { 'date-parts'?: number[][] };
      'container-title'?: string[];
      volume?: string;
      issue?: string;
      page?: string;
      DOI?: string;
      URL?: string;
      type?: string;
    };
  };

  const rawItems: Array<Record<string, unknown>> = isDoi
    ? data.message
      ? [data.message as unknown as Record<string, unknown>]
      : []
    : (data.message?.items as Array<Record<string, unknown>>) || [];

  return rawItems.map((work, idx) => {
    const titles = Array.isArray(work.title) ? (work.title as string[]) : [];
    const title = titles[0] || 'Untitled Crossref Work';
    const rawAuthors = Array.isArray(work.author)
      ? (work.author as Array<{ given?: string; family?: string }>)
      : [];
    const authors =
      rawAuthors.length > 0
        ? rawAuthors.map((a) =>
            a.family ? `${a.family}${a.given ? `, ${a.given}` : ''}` : a.given || 'Author'
          )
        : ['Anonymous'];
    const issued = work.issued as { 'date-parts'?: number[][] } | undefined;
    const year = String(issued?.['date-parts']?.[0]?.[0] || new Date().getFullYear());
    const containers = Array.isArray(work['container-title'])
      ? (work['container-title'] as string[])
      : [];
    const venue = containers[0] || 'Academic Journal';
    const doi = typeof work.DOI === 'string' ? work.DOI : undefined;
    const firstFamily = (authors[0] || 'ref')
      .split(',')[0]
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

    return {
      id: `cr-${Date.now().toString(36)}-${idx}`,
      bibtexKey: `${firstFamily || 'work'}${year}`,
      kind: 'journal',
      title,
      authors,
      year,
      venue,
      volume: typeof work.volume === 'string' ? work.volume : undefined,
      issue: typeof work.issue === 'string' ? work.issue : undefined,
      pages: typeof work.page === 'string' ? work.page : undefined,
      doi,
      url: typeof work.URL === 'string' ? work.URL : undefined,
    };
  });
}

/**
 * Fetches documents from a user's Mendeley library via `https://api.mendeley.com/documents`.
 */
export async function fetchMendeleyUserLibrary(accessToken: string): Promise<CitationItem[]> {
  const token = accessToken.trim();
  if (!token) {
    throw new Error('Masukkan Mendeley Personal Access Token / OAuth Bearer Token.');
  }
  const res = await fetch('https://api.mendeley.com/documents?limit=25&view=bib', {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.mendeley-document.1+json',
    },
  });
  if (!res.ok) {
    throw new Error(
      `Koneksi API Mendeley gagal (HTTP ${res.status}). Periksa masa berlaku token Mendeley Anda.`
    );
  }
  const docs = (await res.json()) as Array<{
    id?: string;
    title?: string;
    type?: string;
    authors?: Array<{ first_name?: string; last_name?: string }>;
    year?: number;
    source?: string;
    volume?: string;
    issue?: string;
    pages?: string;
    identifiers?: { doi?: string };
    websites?: string[];
  }>;

  return (docs || []).map((d, idx) => {
    const authors =
      Array.isArray(d.authors) && d.authors.length > 0
        ? d.authors.map((a) =>
            a.last_name
              ? `${a.last_name}${a.first_name ? `, ${a.first_name}` : ''}`
              : a.first_name || 'Author'
          )
        : ['Anonymous'];
    const year = String(d.year || new Date().getFullYear());
    const firstFamily = (authors[0] || 'mnd')
      .split(',')[0]
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

    return {
      id: `mnd-${d.id || idx}`,
      bibtexKey: `${firstFamily}${year}`,
      kind: d.type === 'book' ? 'book' : d.type === 'conference_proceedings' ? 'conference' : 'journal',
      title: d.title || 'Mendeley Reference',
      authors,
      year,
      venue: d.source || 'Mendeley Library',
      volume: d.volume,
      issue: d.issue,
      pages: d.pages,
      doi: d.identifiers?.doi,
      url: d.websites?.[0],
      mendeleyId: d.id,
    };
  });
}

// ============================================================================
// Smart `.md` Lock & Complex Document Detection (Google Docs / MS Word behavior)
// ============================================================================
export interface DocComplexityAnalysis {
  isComplexLockMd: boolean;
  locked: boolean;
  reasonsId: string[];
  reasonsEn: string[];
  reasons: string[];
  recommendedFormats: string[];
}

/**
 * Determines whether a document uses rich word-processor features (Cover Page, Page Numbers,
 * Headers/Footers, Multi-Column Page Layout, Structured Citations/Mendeley Library, Mail Merge,
 * or embedded compressed media) that cannot be losslessly saved as a single flat `.md` file.
 * When true, the `.md` download button is locked and the user is guided to `.odt`, `.doc`, `.rtf`, or PDF.
 */
export function analyzeDocComplexityForMdLock(
  doc: Pick<DeskDocument, 'docContent' | 'docSettings'>,
  lang: 'id' | 'en' = 'id'
): DocComplexityAnalysis {
  const settings: DocRichSettings | undefined = doc.docSettings;
  const content = doc.docContent || '';
  const reasonsId: string[] = [];
  const reasonsEn: string[] = [];

  // Fixed Simplified (.md) profile is dedicated to Markdown workflows and must NEVER lock .md export
  if (settings?.pageLayout?.docProfile === 'fixed_md') {
    return {
      isComplexLockMd: false,
      locked: false,
      reasonsId: [],
      reasonsEn: [],
      reasons: [],
      recommendedFormats: ['.md', '.txt', 'PDF'],
    };
  }

  if (settings?.coverPage?.enabled) {
    reasonsId.push('Halaman Sampul (Cover Page)');
    reasonsEn.push('Cover Page');
  }

  if (
    settings?.pageLayout &&
    (settings.pageLayout.pageNumberPosition !== 'none' ||
      Boolean(settings.pageLayout.headerText?.trim()) ||
      Boolean(settings.pageLayout.footerText?.trim()) ||
      settings.pageLayout.columns === 2 ||
      settings.pageLayout.orientation === 'landscape')
  ) {
    reasonsId.push('Tata Letak Halaman / Nomor Halaman / Header-Footer');
    reasonsEn.push('Page Layout / Page Numbers / Header-Footer');
  }

  if (settings?.citations && settings.citations.items.length > 0) {
    reasonsId.push(`Referensi & Sitasi (${settings.citations.items.length} sumber)`);
    reasonsEn.push(`Citations & References (${settings.citations.items.length} sources)`);
  }

  if (settings?.mailMerge?.enabled) {
    reasonsId.push('Surat Massal (Mailings / Mail Merge)');
    reasonsEn.push('Mail Merge (Mailings)');
  }

  if (/data:image\/[a-zA-Z0-9.+-]+;base64,/i.test(content)) {
    reasonsId.push('Media Gambar Terkompresi (WebP/AVIF/JXL)');
    reasonsEn.push('Embedded Compressed Media (WebP/AVIF/JXL)');
  }

  const locked = reasonsId.length > 0;
  return {
    isComplexLockMd: locked,
    locked,
    reasonsId,
    reasonsEn,
    reasons: lang === 'id' ? reasonsId : reasonsEn,
    recommendedFormats: ['.odt', '.doc', '.rtf', 'PDF'],
  };
}

/**
 * Applies Mail Merge variable substitution (`{{Nama}}`, `{{Instansi}}`, etc.) for preview or export.
 */
export function applyMailMergeToMarkdown(
  markdown: string,
  mailMergeOrRecord?: DocMailMergeConfig | Record<string, string>
): string {
  if (!mailMergeOrRecord) return markdown;

  let recipient: Record<string, string> = {};
  if ('recipients' in mailMergeOrRecord && Array.isArray(mailMergeOrRecord.recipients)) {
    if (!mailMergeOrRecord.enabled || mailMergeOrRecord.recipients.length === 0) {
      return markdown;
    }
    const idx = Math.max(
      0,
      Math.min(
        mailMergeOrRecord.recipients.length - 1,
        Number(mailMergeOrRecord.activeRecipientIndex || 0)
      )
    );
    recipient = mailMergeOrRecord.recipients[idx] || {};
  } else {
    recipient = mailMergeOrRecord as Record<string, string>;
    // Also map Indonesian/English standard aliases (nama/name, organisasi/instansi/org)
    if (recipient.name && !recipient.nama) recipient = { ...recipient, nama: recipient.name };
    if (recipient.org && !recipient.organisasi) {
      recipient = { ...recipient, organisasi: recipient.org, instansi: recipient.org };
    }
  }

  return (markdown || '').replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (full, key: string) => {
    const matchedKey = Object.keys(recipient).find(
      (k) => k.toLowerCase() === key.toLowerCase()
    );
    return matchedKey && recipient[matchedKey] ? recipient[matchedKey] : full;
  });
}

/**
 * Splits markdown into logical visual pages (supports explicit `<!-- pagebreak -->` or `===` page breaks
 * plus automatic ~42-line pagination when page numbers or cover page are enabled).
 */
export function paginateDocumentMarkdown(
  markdown: string,
  linesPerPage = 42
): string[] {
  const raw = String(markdown || '').replace(/\r\n/g, '\n');
  if (/<!--\s*pagebreak\s*-->|^===$/im.test(raw)) {
    return raw
      .split(/<!--\s*pagebreak\s*-->|\n===\n/i)
      .map((p) => p.trim())
      .filter(Boolean);
  }

  const lines = raw.split('\n');
  if (lines.length <= linesPerPage) {
    return [raw];
  }

  const pages: string[] = [];
  for (let i = 0; i < lines.length; i += linesPerPage) {
    pages.push(lines.slice(i, i + linesPerPage).join('\n'));
  }
  return pages.length > 0 ? pages : [''];
}
