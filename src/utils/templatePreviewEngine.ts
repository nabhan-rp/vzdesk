/**
 * Pure, safe template analyzer for TemplatesModal Expandable Preview.
 * Extracts visual layout miniature specs and concise structural summaries across all 17 VZ Desk apps
 * without executing scripts or rendering raw HTML.
 */
import type { BuiltInTemplate } from '../data/templatesGallery';
import type { DeskDocType, Language } from '../types/desk';

export interface PreviewOutlineItem {
  primary: string;
  secondary?: string;
}

export type TemplatePreviewVisual =
  | {
      kind: 'document';
      hasCover: boolean;
      columns: 1 | 2 | 3;
      accentColor: string;
      blocks: { kind: 'h1' | 'h2' | 'p' | 'table' | 'quote'; text: string }[];
    }
  | {
      kind: 'sheet';
      headers: string[];
      rows: string[][];
      formulaCount: number;
      formulaCells: { row: number; col: number }[];
    }
  | {
      kind: 'slides';
      theme: 'editorial' | 'slate' | 'blueprint';
      accentColor?: string;
      slides: { index: number; title: string; subtitle?: string }[];
    }
  | {
      kind: 'form';
      accentColor: string;
      fields: { label: string; type: string; required: boolean }[];
    }
  | {
      kind: 'diagram';
      nodes: { id: string; label: string; kind: string; x: number; y: number }[];
      edges: { from: string; to: string }[];
    }
  | {
      kind: 'canvas';
      background: string;
      width: number;
      height: number;
      shapes: {
        kind: string;
        x: number;
        y: number;
        w: number;
        h: number;
        fill: string;
        stroke?: string;
        label?: string;
      }[];
    }
  | {
      kind: 'craft3d';
      wireframe: boolean;
      primitives: { name: string; kind: string; x: number; y: number; z: number; color: string }[];
    }
  | {
      kind: 'motion';
      durationSec: number;
      fps: number;
      background: string;
      tracks: { name: string; color: string; startX: number; endX: number; shape: string }[];
    }
  | {
      kind: 'chart';
      mode: 'line' | 'scatter' | 'bars';
      xLabel: string;
      yLabel: string;
      points: { label: string; x: number; y: number }[];
      formulaPreview?: string;
    }
  | {
      kind: 'directory';
      mode: 'chat' | 'groups' | 'contacts';
      rows: { title: string; subtitle: string; meta: string }[];
    };

export interface TemplatePreviewSummary {
  docType: DeskDocType;
  metrics: string[];
  outlineTitle: string;
  items: PreviewOutlineItem[];
  visual: TemplatePreviewVisual;
}

function stripMarkdownAndHtml(raw: string): string {
  return String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_`~[\]]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function countWords(text: string): number {
  const clean = stripMarkdownAndHtml(text);
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
}

function colIndexToLetter(index: number): string {
  let n = index;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

function parseCellRef(ref: string): { col: number; row: number } | null {
  const match = /^([A-Z]+)(\d+)$/i.exec(ref.trim());
  if (!match) return null;
  const colStr = match[1].toUpperCase();
  let col = 0;
  for (let i = 0; i < colStr.length; i++) {
    col = col * 26 + (colStr.charCodeAt(i) - 64);
  }
  return { col: col - 1, row: Math.max(0, Number(match[2]) - 1) };
}

function summarizeDocsTemplate(tpl: BuiltInTemplate, lang: Language): TemplatePreviewSummary {
  const content = tpl.payload.docContent || '';
  const settings = tpl.payload.docSettings;
  const lines = content.split(/\r?\n/);

  const blocks: { kind: 'h1' | 'h2' | 'p' | 'table' | 'quote'; text: string }[] = [];
  const headings: string[] = [];
  let tableCount = 0;
  let inTable = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      inTable = false;
      continue;
    }
    if (/^#{1}\s+/.test(line)) {
      const text = stripMarkdownAndHtml(line);
      headings.push(text);
      if (blocks.length < 7) blocks.push({ kind: 'h1', text });
      inTable = false;
    } else if (/^#{2,3}\s+/.test(line)) {
      const text = stripMarkdownAndHtml(line);
      headings.push(text);
      if (blocks.length < 7) blocks.push({ kind: 'h2', text });
      inTable = false;
    } else if (line.startsWith('|') && line.includes('|', 1)) {
      if (!inTable) {
        tableCount += 1;
        inTable = true;
        if (blocks.length < 7) {
          blocks.push({
            kind: 'table',
            text: stripMarkdownAndHtml(line.replace(/\|/g, ' · ')),
          });
        }
      }
    } else if (line.startsWith('>')) {
      if (blocks.length < 7) blocks.push({ kind: 'quote', text: stripMarkdownAndHtml(line) });
      inTable = false;
    } else if (!/^[-*_]{3,}$/.test(line)) {
      if (blocks.length < 7 && !blocks.some((b) => b.kind === 'p')) {
        blocks.push({ kind: 'p', text: stripMarkdownAndHtml(line).slice(0, 90) });
      }
      inTable = false;
    }
  }

  // Fallback for HTML-authored doc templates
  if (headings.length === 0 && /<h[1-3][^>]*>/i.test(content)) {
    const matches = content.matchAll(/<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi);
    for (const m of matches) {
      const text = stripMarkdownAndHtml(m[2]);
      if (text) {
        headings.push(text);
        if (blocks.length < 7) {
          blocks.push({ kind: m[1] === '1' ? 'h1' : 'h2', text });
        }
      }
    }
    const htmlTables = content.match(/<table\b/gi);
    if (htmlTables) tableCount += htmlTables.length;
  }

  const words = countWords(content);
  const citationsCount = settings?.citations?.items?.length || 0;
  const mailMergeCount = settings?.mailMerge?.recipients?.length || 0;
  const paper = (settings?.pageLayout?.paperSize || 'a4').toUpperCase();
  const cols = settings?.pageLayout?.columns || 1;
  const hasCover = Boolean(settings?.coverPage?.enabled);

  const metrics: string[] = [
    lang === 'id' ? `${headings.length || 1} Bagian` : `${headings.length || 1} Sections`,
    lang === 'id' ? `${words} Kata` : `${words} Words`,
    `${paper} · ${cols} ${lang === 'id' ? 'Kolom' : cols > 1 ? 'Cols' : 'Col'}`,
  ];
  if (tableCount > 0) {
    metrics.push(lang === 'id' ? `${tableCount} Tabel` : `${tableCount} Tables`);
  }
  if (citationsCount > 0) {
    metrics.push(lang === 'id' ? `${citationsCount} Sitasi` : `${citationsCount} Citations`);
  }
  if (mailMergeCount > 0) {
    metrics.push(`Mail Merge (${mailMergeCount})`);
  }

  const items: PreviewOutlineItem[] =
    headings.length > 0
      ? headings.slice(0, 5).map((h, i) => ({
          primary: h,
          secondary: i === 0 && hasCover ? (lang === 'id' ? 'Sampul + Tajuk Utama' : 'Cover + Main Title') : undefined,
        }))
      : [{ primary: tpl.name[lang], secondary: stripMarkdownAndHtml(content).slice(0, 72) }];

  return {
    docType: 'docs',
    metrics,
    outlineTitle: lang === 'id' ? 'Struktur Bagian Dokumen' : 'Document Section Outline',
    items,
    visual: {
      kind: 'document',
      hasCover,
      columns: cols,
      accentColor: settings?.coverPage?.accentColor || '#2563EB',
      blocks: blocks.length > 0 ? blocks : [{ kind: 'h1', text: tpl.name[lang] }],
    },
  };
}

function summarizeSheetsTemplate(tpl: BuiltInTemplate, lang: Language): TemplatePreviewSummary {
  const sheet = tpl.payload.sheetData;
  const cells = sheet?.cells || {};
  const entries = Object.entries(cells);

  let maxCol = 0;
  let maxRow = 0;
  const formulaNames = new Set<string>();
  const formulaCells: { row: number; col: number }[] = [];

  for (const [ref, val] of entries) {
    const pos = parseCellRef(ref);
    if (!pos) continue;
    if (pos.col > maxCol) maxCol = pos.col;
    if (pos.row > maxRow) maxRow = pos.row;
    if (typeof val === 'string' && val.trim().startsWith('=')) {
      formulaCells.push(pos);
      const fnMatches = val.matchAll(/([A-Z][A-Z0-9._]+)\s*\(/gi);
      for (const fm of fnMatches) {
        formulaNames.add(`=${fm[1].toUpperCase()}`);
      }
    }
  }

  const displayCols = Math.min(Math.max(maxCol + 1, 3), 5);
  const displayRows = Math.min(Math.max(maxRow + 1, 4), 5);

  const headers: string[] = [];
  for (let c = 0; c < displayCols; c++) {
    const letter = colIndexToLetter(c);
    headers.push(String(cells[`${letter}1`] || letter).slice(0, 18));
  }

  const rows: string[][] = [];
  for (let r = 1; r < displayRows; r++) {
    const rowVals: string[] = [];
    for (let c = 0; c < displayCols; c++) {
      const ref = `${colIndexToLetter(c)}${r + 1}`;
      rowVals.push(String(cells[ref] || '').slice(0, 18));
    }
    rows.push(rowVals);
  }

  const usedCols = maxCol + 1;
  const usedRows = maxRow + 1;
  const formulaList = Array.from(formulaNames).slice(0, 3);
  const metrics = [
    lang === 'id' ? `${usedCols} Kolom · ${usedRows} Baris` : `${usedCols} Cols · ${usedRows} Rows`,
    lang === 'id'
      ? `${formulaCells.length} Sel Rumus`
      : `${formulaCells.length} Formula Cells`,
    sheet?.formulaDialect ? sheet.formulaDialect.toUpperCase() : 'EXCEL/ODS',
  ];

  const items: PreviewOutlineItem[] = headers.map((h, idx) => ({
    primary: `${colIndexToLetter(idx)}: ${h}`,
    secondary: rows[0]?.[idx] ? `${rows[0][idx]}` : undefined,
  }));
  if (formulaList.length > 0) {
    items.push({
      primary: lang === 'id' ? 'Fungsi Aktif' : 'Active Functions',
      secondary: formulaList.join(', '),
    });
  }

  return {
    docType: 'sheets',
    metrics,
    outlineTitle: lang === 'id' ? 'Kolom Utama & Rumus' : 'Key Columns & Formulas',
    items: items.slice(0, 5),
    visual: {
      kind: 'sheet',
      headers,
      rows,
      formulaCount: formulaCells.length,
      formulaCells: formulaCells
        .filter((fc) => fc.row > 0 && fc.row < displayRows && fc.col < displayCols)
        .map((fc) => ({ row: fc.row - 1, col: fc.col })),
    },
  };
}

function summarizePresentationsTemplate(
  tpl: BuiltInTemplate,
  lang: Language
): TemplatePreviewSummary {
  const pres = tpl.payload.presentationData;
  const rawSlides = (pres?.markdown || '')
    .split(/\r?\n---\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const slides = rawSlides.map((chunk, idx) => {
    const lines = chunk
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const titleLine = lines.find((l) => l.startsWith('#')) || lines[0] || `Slide ${idx + 1}`;
    const subLine = lines.find((l) => l !== titleLine && !l.startsWith('![')) || '';
    return {
      index: idx + 1,
      title: stripMarkdownAndHtml(titleLine).slice(0, 48),
      subtitle: stripMarkdownAndHtml(subLine).slice(0, 56),
    };
  });

  const theme = pres?.theme || 'editorial';
  const metrics = [
    `${slides.length || 1} Slide`,
    `${lang === 'id' ? 'Tema' : 'Theme'} ${theme}`,
    pres?.transition ? `${lang === 'id' ? 'Transisi' : 'Transition'} ${pres.transition}` : '16:9 Widescreen',
  ];

  return {
    docType: 'presentations',
    metrics,
    outlineTitle: lang === 'id' ? 'Urutan Slide Deck' : 'Slide Deck Sequence',
    items: slides.slice(0, 5).map((s) => ({
      primary: `${s.index}. ${s.title}`,
      secondary: s.subtitle || undefined,
    })),
    visual: {
      kind: 'slides',
      theme,
      accentColor: pres?.accentColor,
      slides: slides.slice(0, 4),
    },
  };
}

function summarizeFormsTemplate(tpl: BuiltInTemplate, lang: Language): TemplatePreviewSummary {
  const form = tpl.payload.formData;
  const fields = form?.fields || [];
  const requiredCount = fields.filter((f) => f.required).length;
  const regexCount = fields.filter((f) => f.regexPreset && f.regexPreset !== 'none').length;

  const metrics = [
    lang === 'id' ? `${fields.length} Pertanyaan` : `${fields.length} Questions`,
    lang === 'id' ? `${requiredCount} Wajib Diisi` : `${requiredCount} Required`,
  ];
  if (regexCount > 0) {
    metrics.push(lang === 'id' ? `${regexCount} Validasi Regex` : `${regexCount} Regex Rules`);
  }

  return {
    docType: 'forms',
    metrics,
    outlineTitle: lang === 'id' ? 'Daftar Pertanyaan Formulir' : 'Form Question Fields',
    items: fields.slice(0, 5).map((f) => ({
      primary: f.label,
      secondary: `${f.type.toUpperCase()}${f.required ? ' · *' : ''}`,
    })),
    visual: {
      kind: 'form',
      accentColor: form?.theme?.accentColor || '#2563EB',
      fields: fields.slice(0, 4).map((f) => ({
        label: f.label,
        type: f.type,
        required: f.required,
      })),
    },
  };
}

function summarizeDiaryTemplate(tpl: BuiltInTemplate, lang: Language): TemplatePreviewSummary {
  const diary = tpl.payload.diaryData;
  const entries = diary?.entries || [];
  const tagCount = new Set(entries.flatMap((e) => e.tags || [])).size;

  return {
    docType: 'diary',
    metrics: [
      diary?.notebookName || 'Notebook',
      lang === 'id' ? `${entries.length} Entri` : `${entries.length} Entries`,
      `${tagCount} Tag`,
    ],
    outlineTitle: lang === 'id' ? 'Halaman & Catatan Jurnal' : 'Notebook Pages & Entries',
    items: entries.slice(0, 5).map((e) => ({
      primary: e.title,
      secondary: `${e.date} · ${e.mood}`,
    })),
    visual: {
      kind: 'document',
      hasCover: false,
      columns: 1,
      accentColor: '#059669',
      blocks: entries.slice(0, 4).flatMap((e) => [
        { kind: 'h2' as const, text: `${e.date} — ${e.title}` },
        { kind: 'p' as const, text: stripMarkdownAndHtml(e.body).slice(0, 72) },
      ]),
    },
  };
}

function summarizePressTemplate(tpl: BuiltInTemplate, lang: Language): TemplatePreviewSummary {
  const press = tpl.payload.pressData;
  const sections = press?.sections || [];
  const totalWords =
    countWords(press?.leadTitle || '') +
    countWords(press?.leadSummary || '') +
    sections.reduce((acc, s) => acc + countWords(s.heading) + countWords(s.body), 0);

  return {
    docType: 'press',
    metrics: [
      `${(press?.format || 'a4').toUpperCase()} · ${press?.columns || 2} ${
        lang === 'id' ? 'Kolom' : 'Cols'
      }`,
      lang === 'id' ? `${sections.length} Artikel/Rubrik` : `${sections.length} Sections`,
      lang === 'id' ? `${totalWords} Kata` : `${totalWords} Words`,
    ],
    outlineTitle: lang === 'id' ? 'Susunan Tata Letak Publikasi' : 'Publication Editorial Layout',
    items: [
      ...(press?.leadTitle
        ? [{ primary: press.leadTitle, secondary: press.masthead || press.issueLabel }]
        : []),
      ...sections.slice(0, 4).map((s) => ({
        primary: s.heading,
        secondary: s.kicker || undefined,
      })),
    ],
    visual: {
      kind: 'document',
      hasCover: true,
      columns: press?.columns || 2,
      accentColor: press?.accentColor || '#1D4ED8',
      blocks: [
        { kind: 'h1', text: press?.leadTitle || tpl.name[lang] },
        ...sections.slice(0, 4).map((s) => ({
          kind: s.pullQuote ? ('quote' as const) : ('h2' as const),
          text: s.heading,
        })),
      ],
    },
  };
}

function summarizeFlowchartTemplate(tpl: BuiltInTemplate, lang: Language): TemplatePreviewSummary {
  const flow = tpl.payload.flowchartData;
  const nodes = flow?.nodes || [];
  const edges = flow?.edges || [];

  return {
    docType: 'flowcharts',
    metrics: [
      lang === 'id' ? `${nodes.length} Simpul` : `${nodes.length} Nodes`,
      lang === 'id' ? `${edges.length} Alur Koneksi` : `${edges.length} Edges`,
      (flow?.layoutMode || 'vertical').toUpperCase(),
    ],
    outlineTitle: lang === 'id' ? 'Alur Simpul Diagram' : 'Diagram Node Flow',
    items: nodes.slice(0, 5).map((n) => ({
      primary: n.label,
      secondary: n.sublabel || n.kind,
    })),
    visual: {
      kind: 'diagram',
      nodes: nodes.slice(0, 10).map((n) => ({
        id: n.id,
        label: n.label,
        kind: n.kind,
        x: n.x,
        y: n.y,
      })),
      edges: edges.slice(0, 14).map((e) => ({ from: e.from, to: e.to })),
    },
  };
}

function summarizeDrawTemplate(tpl: BuiltInTemplate, lang: Language): TemplatePreviewSummary {
  const draw = tpl.payload.drawData;
  const shapes = draw?.shapes || [];
  return {
    docType: 'draw',
    metrics: [
      `${draw?.width || 900}×${draw?.height || 520} px`,
      lang === 'id' ? `${shapes.length} Bentuk Vektor` : `${shapes.length} Vector Shapes`,
      draw?.showGrid ? 'Grid Aktif' : 'Kanvas Bebas',
    ],
    outlineTitle: lang === 'id' ? 'Elemen Kanvas Vektor' : 'Vector Canvas Elements',
    items: shapes.slice(0, 5).map((s, idx) => ({
      primary: s.text || `${s.kind.toUpperCase()} #${idx + 1}`,
      secondary: `${Math.round(s.w)}×${Math.round(s.h)} px`,
    })),
    visual: {
      kind: 'canvas',
      background: draw?.background || '#FFFFFF',
      width: draw?.width || 900,
      height: draw?.height || 520,
      shapes: shapes.slice(0, 12).map((s) => ({
        kind: s.kind,
        x: s.x,
        y: s.y,
        w: Math.max(20, s.w || 80),
        h: Math.max(16, s.h || 40),
        fill: s.fill && s.fill !== 'transparent' ? s.fill : '#DBEAFE',
        stroke: s.stroke || '#2563EB',
        label: s.text,
      })),
    },
  };
}

function summarizeCraftTemplate(tpl: BuiltInTemplate, lang: Language): TemplatePreviewSummary {
  const craft = tpl.payload.craftData;
  const primitives = craft?.primitives || [];
  return {
    docType: 'craft',
    metrics: [
      lang === 'id' ? `${primitives.length} Objek 3D` : `${primitives.length} 3D Primitives`,
      craft?.shading ? craft.shading.toUpperCase() : craft?.wireframe ? 'WIREFRAME' : 'SOLID',
      `Yaw ${craft?.yaw ?? 30}°`,
    ],
    outlineTitle: lang === 'id' ? 'Hierarki Primitif 3D' : '3D Scene Hierarchy',
    items: primitives.slice(0, 5).map((p) => ({
      primary: p.name,
      secondary: `${p.kind} (${p.sx}×${p.sy}×${p.sz})`,
    })),
    visual: {
      kind: 'craft3d',
      wireframe: Boolean(craft?.wireframe),
      primitives: primitives.slice(0, 8).map((p) => ({
        name: p.name,
        kind: p.kind,
        x: p.x,
        y: p.y,
        z: p.z,
        color: p.color || '#3B82F6',
      })),
    },
  };
}

function summarizeDesignTemplate(tpl: BuiltInTemplate, lang: Language): TemplatePreviewSummary {
  const design = tpl.payload.designData;
  const layers = design?.layers || [];
  return {
    docType: 'design',
    metrics: [
      `${(design?.preset || '16:9').toUpperCase()} (${design?.width || 1200}×${
        design?.height || 675
      })`,
      lang === 'id' ? `${layers.length} Lapisan Desain` : `${layers.length} Layers`,
    ],
    outlineTitle: lang === 'id' ? 'Susunan Lapisan Grafis' : 'Graphic Layer Stack',
    items: layers.slice(0, 5).map((l) => ({
      primary: l.text || l.name,
      secondary: `${l.kind.toUpperCase()} · ${Math.round(l.w)}×${Math.round(l.h)}`,
    })),
    visual: {
      kind: 'canvas',
      background: design?.background || '#0F172A',
      width: design?.width || 1200,
      height: design?.height || 675,
      shapes: layers.slice(0, 12).map((l) => ({
        kind: l.kind === 'circle' ? 'ellipse' : l.kind,
        x: l.x,
        y: l.y,
        w: l.w,
        h: l.h,
        fill: l.fill || '#3B82F6',
        stroke: l.stroke,
        label: l.text,
      })),
    },
  };
}

function summarizeMotionTemplate(tpl: BuiltInTemplate, lang: Language): TemplatePreviewSummary {
  const motion = tpl.payload.motionData;
  const tracks = motion?.tracks || [];
  return {
    docType: 'motion',
    metrics: [
      `${motion?.durationSec || 4}s @ ${motion?.fps || 60} FPS`,
      lang === 'id' ? `${tracks.length} Track Keyframe` : `${tracks.length} Keyframe Tracks`,
      motion?.enable3D ? '3D Transform' : '2D Motion',
    ],
    outlineTitle: lang === 'id' ? 'Linimasa Track Animasi' : 'Animation Timeline Tracks',
    items: tracks.slice(0, 5).map((tr) => ({
      primary: tr.name,
      secondary: `${tr.shape} · ${tr.easing || 'easeInOut'}`,
    })),
    visual: {
      kind: 'motion',
      durationSec: motion?.durationSec || 4,
      fps: motion?.fps || 60,
      background: motion?.background || '#0F172A',
      tracks: tracks.slice(0, 5).map((tr) => ({
        name: tr.name,
        color: tr.color || '#3B82F6',
        startX: tr.startX,
        endX: tr.endX,
        shape: tr.shape,
      })),
    },
  };
}

function summarizeMathTemplate(tpl: BuiltInTemplate, lang: Language): TemplatePreviewSummary {
  const math = tpl.payload.mathData;
  const blocks = math?.blocks || [];
  const xMin = math?.xMin ?? -5;
  const xMax = math?.xMax ?? 5;
  const samplePoints: { label: string; x: number; y: number }[] = [];
  for (let i = 0; i <= 10; i++) {
    const x = xMin + ((xMax - xMin) * i) / 10;
    // Safe smooth synthetic preview curve based on domain range
    const y = Math.sin(x * 0.8) * 1.4 + (x / Math.max(1, Math.abs(xMax))) * 0.8;
    samplePoints.push({ label: x.toFixed(1), x, y });
  }

  return {
    docType: 'math',
    metrics: [
      lang === 'id' ? `${blocks.length} Blok Persamaan` : `${blocks.length} Equation Blocks`,
      `x ∈ [${xMin}, ${xMax}]`,
      (math?.angleUnit || 'rad').toUpperCase(),
    ],
    outlineTitle: lang === 'id' ? 'Ekspresi & Rumus Ilmiah' : 'Scientific Expressions',
    items: blocks.slice(0, 5).map((b) => ({
      primary: b.label,
      secondary: b.expression,
    })),
    visual: {
      kind: 'chart',
      mode: 'line',
      xLabel: 'x',
      yLabel: 'f(x)',
      points: samplePoints,
      formulaPreview: math?.plotExpression || blocks[0]?.expression,
    },
  };
}

function summarizeEkonometricsTemplate(
  tpl: BuiltInTemplate,
  lang: Language
): TemplatePreviewSummary {
  const eko = tpl.payload.ekonometricsData;
  const rows = eko?.rows || [];
  return {
    docType: 'ekonometrics',
    metrics: [
      (eko?.modelType || 'ols').toUpperCase(),
      lang === 'id' ? `${rows.length} Observasi` : `${rows.length} Observations`,
      `${eko?.xLabel || 'X'} → ${eko?.yLabel || 'Y'}`,
    ],
    outlineTitle: lang === 'id' ? 'Sampel Data & Model Regresi' : 'Regression Sample & Model',
    items: rows.slice(0, 5).map((r) => ({
      primary: r.label,
      secondary: `X=${r.x} · Y=${r.y}`,
    })),
    visual: {
      kind: 'chart',
      mode: 'scatter',
      xLabel: eko?.xLabel || 'X',
      yLabel: eko?.yLabel || 'Y',
      points: rows.slice(0, 12).map((r) => ({ label: r.label, x: r.x, y: r.y })),
      formulaPreview: eko?.notes?.slice(0, 64),
    },
  };
}

function summarizeMetricsTemplate(tpl: BuiltInTemplate, lang: Language): TemplatePreviewSummary {
  const metrics = tpl.payload.metricsData;
  const series = metrics?.series || [];
  const topPages = metrics?.topPages || [];
  const referrers = metrics?.referrers || [];
  const totalViews = series.reduce((sum, p) => sum + (p.views || 0), 0);

  const items: PreviewOutlineItem[] =
    topPages.length > 0
      ? topPages.slice(0, 5).map((p) => ({
          primary: p.title,
          secondary: `${p.views.toLocaleString()} views · /${p.slug}`,
        }))
      : referrers.length > 0
      ? referrers.slice(0, 5).map((r) => ({
          primary: r.source,
          secondary: `${r.count.toLocaleString()} ${lang === 'id' ? 'kunjungan' : 'visits'}`,
        }))
      : series.slice(-5).map((pt) => ({
          primary: pt.date,
          secondary: `${pt.views.toLocaleString()} views · ${pt.visitors.toLocaleString()} ${
            lang === 'id' ? 'pengunjung' : 'visitors'
          }`,
        }));

  return {
    docType: 'metrics',
    metrics: [
      metrics?.siteDomain || 'view.vz.gay',
      `${metrics?.period || '30d'}`,
      `${totalViews.toLocaleString()} ${lang === 'id' ? 'Tayangan' : 'Views'}`,
    ],
    outlineTitle:
      topPages.length > 0
        ? lang === 'id'
          ? 'Halaman Teratas & Tren'
          : 'Top Pages & Trend'
        : lang === 'id'
        ? 'Rangkaian Tren Kunjungan'
        : 'Traffic Time Series',
    items: items.length > 0 ? items : [{ primary: metrics?.siteDomain || 'view.vz.gay' }],
    visual: {
      kind: 'chart',
      mode: 'bars',
      xLabel: metrics?.period || '30d',
      yLabel: 'Views',
      points: series.slice(-8).map((pt, idx) => ({
        label: pt.date,
        x: idx,
        y: pt.views,
      })),
    },
  };
}

function summarizeChatTemplate(tpl: BuiltInTemplate, lang: Language): TemplatePreviewSummary {
  const chat = tpl.payload.chatData;
  const channels = chat?.channels || [];
  const totalMsgs = channels.reduce((sum, c) => sum + (c.messages?.length || 0), 0);

  return {
    docType: 'chat',
    metrics: [
      lang === 'id' ? `${channels.length} Kanal Diskusi` : `${channels.length} Channels`,
      lang === 'id' ? `${totalMsgs} Pesan Awal` : `${totalMsgs} Seed Messages`,
      'E2EE Ready',
    ],
    outlineTitle: lang === 'id' ? 'Daftar Kanal Ruang Kerja' : 'Workspace Channels',
    items: channels.slice(0, 5).map((c) => ({
      primary: `#${c.name}`,
      secondary: c.topic,
    })),
    visual: {
      kind: 'directory',
      mode: 'chat',
      rows: channels.slice(0, 4).map((c) => ({
        title: `#${c.name}`,
        subtitle: c.messages?.[0]?.text || c.topic,
        meta: `${c.messages?.length || 0} msg`,
      })),
    },
  };
}

function summarizeGroupsTemplate(tpl: BuiltInTemplate, lang: Language): TemplatePreviewSummary {
  const groupsData = tpl.payload.groupsData;
  const groups = groupsData?.groups || [];
  const totalMembers = groups.reduce((sum, g) => sum + (g.members?.length || 0), 0);

  return {
    docType: 'groups',
    metrics: [
      lang === 'id' ? `${groups.length} Grup ACL` : `${groups.length} ACL Groups`,
      lang === 'id' ? `${totalMembers} Anggota` : `${totalMembers} Members`,
      'RBAC SSO',
    ],
    outlineTitle: lang === 'id' ? 'Daftar Grup & Peran' : 'Groups & Default Roles',
    items: groups.slice(0, 5).map((g) => ({
      primary: g.name,
      secondary: `@${g.handle} · ${g.defaultRole}`,
    })),
    visual: {
      kind: 'directory',
      mode: 'groups',
      rows: groups.slice(0, 4).map((g) => ({
        title: g.name,
        subtitle: g.description,
        meta: `${g.members.length} · ${g.defaultRole}`,
      })),
    },
  };
}

function summarizeContactsTemplate(tpl: BuiltInTemplate, lang: Language): TemplatePreviewSummary {
  const contactsData = tpl.payload.contactsData;
  const contacts = contactsData?.contacts || [];
  const orgCount = new Set(contacts.map((c) => c.org).filter(Boolean)).size;

  return {
    docType: 'contacts',
    metrics: [
      lang === 'id' ? `${contacts.length} Kontak` : `${contacts.length} Contacts`,
      lang === 'id' ? `${orgCount} Organisasi` : `${orgCount} Organizations`,
      'vCard 4.0',
    ],
    outlineTitle: lang === 'id' ? 'Direktori Kontak Awal' : 'Included Directory Contacts',
    items: contacts.slice(0, 5).map((c) => ({
      primary: c.name,
      secondary: `${c.role} · ${c.org}`,
    })),
    visual: {
      kind: 'directory',
      mode: 'contacts',
      rows: contacts.slice(0, 4).map((c) => ({
        title: c.name,
        subtitle: c.ssoEmail,
        meta: c.groupTag || c.role,
      })),
    },
  };
}

export function buildTemplatePreviewSummary(
  tpl: BuiltInTemplate,
  lang: Language
): TemplatePreviewSummary {
  switch (tpl.docType) {
    case 'docs':
      return summarizeDocsTemplate(tpl, lang);
    case 'sheets':
      return summarizeSheetsTemplate(tpl, lang);
    case 'presentations':
      return summarizePresentationsTemplate(tpl, lang);
    case 'forms':
      return summarizeFormsTemplate(tpl, lang);
    case 'diary':
      return summarizeDiaryTemplate(tpl, lang);
    case 'press':
      return summarizePressTemplate(tpl, lang);
    case 'flowcharts':
      return summarizeFlowchartTemplate(tpl, lang);
    case 'draw':
      return summarizeDrawTemplate(tpl, lang);
    case 'craft':
      return summarizeCraftTemplate(tpl, lang);
    case 'design':
      return summarizeDesignTemplate(tpl, lang);
    case 'motion':
      return summarizeMotionTemplate(tpl, lang);
    case 'math':
      return summarizeMathTemplate(tpl, lang);
    case 'ekonometrics':
      return summarizeEkonometricsTemplate(tpl, lang);
    case 'metrics':
      return summarizeMetricsTemplate(tpl, lang);
    case 'chat':
      return summarizeChatTemplate(tpl, lang);
    case 'groups':
      return summarizeGroupsTemplate(tpl, lang);
    case 'contacts':
      return summarizeContactsTemplate(tpl, lang);
  }
}
