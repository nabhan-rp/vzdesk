import type {
  CraftData,
  CraftPrimitive,
  DiaryData,
  MathData,
  MotionData,
  MotionEasing,
  SheetData,
} from '../types/desk';
import { downloadBlobFile, downloadTextFile, slugifyFilename } from './download';
import {
  prepareSvgXmlForRasterization,
  resolveActualCanvasFormat,
  selectBestVideoRecordingConfig,
} from './browserCompat';
import { splitSlides } from './markdownEngine';
import { evaluateScientificExpr } from './quantEngine';
import { colIndexToLetter, evaluateSheet, formatCellRef } from './sheetEngine';

function escapeXml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Pentest Hardening (CWE-1236): Prevent CSV Formula Injection on untrusted user inputs
 * (such as public form responses or external contact fields).
 */
export function sanitizeCsvCell(raw: string): string {
  const str = String(raw ?? '');
  const trimmed = str.trimStart();
  const guarded =
    trimmed.startsWith('=') ||
    trimmed.startsWith('+') ||
    trimmed.startsWith('@') ||
    (trimmed.startsWith('-') && !/^-\d+(\.\d+)?$/.test(trimmed))
      ? `'${str}`
      : str;
  if (/[",\n\r]/.test(guarded)) {
    return `"${guarded.replace(/"/g, '""')}"`;
  }
  return guarded;
}

// ============================================================================
// 1. OpenDocument Text (.odt / Flat ODT XML), MS Word (.doc) & Rich Text Format (.rtf)
// ============================================================================
import type { DocRichSettings } from '../types/desk';
import {
  applyMailMergeToMarkdown,
  buildFormattedBibliographyMarkdown,
} from './citationEngine';
import { formatDocPageNumber } from './pdfPrintEngine';

function buildFullRichMarkdownForExport(
  title: string,
  markdown: string,
  settings?: DocRichSettings
): string {
  const blocks: string[] = [];

  if (settings?.coverPage?.enabled) {
    const cov = settings.coverPage;
    blocks.push(
      `# ${cov.title || title}`,
      cov.subtitle ? `## ${cov.subtitle}` : '',
      cov.author ? `**Penulis / Penyusun:** ${cov.author}` : '',
      cov.institution ? `**Institusi / Organisasi:** ${cov.institution}` : '',
      cov.date ? `**Tanggal:** ${cov.date}` : '',
      '---'
    );
  }

  const layout = settings?.pageLayout;
  const pageNumPos = layout?.pageNumberPosition || 'none';
  const pageNumFmt = layout?.pageNumberFormat || 'page_x_of_y';
  const titlePlace = layout?.printTitlePlacement ?? 'footer';
  const samplePageNum =
    pageNumPos !== 'none' ? formatDocPageNumber(1, 1, pageNumFmt, 'id') : '';

  const headerParts = [
    layout?.headerText?.trim() || (titlePlace === 'header' ? title : ''),
    pageNumPos.startsWith('top-') ? samplePageNum : '',
  ].filter(Boolean);
  if (headerParts.length > 0) {
    blocks.push(`> [Header] ${headerParts.join(' · ')}`);
  }

  const mergedBody = applyMailMergeToMarkdown(markdown || '', settings?.mailMerge);
  blocks.push(mergedBody);

  if (
    settings?.citations &&
    settings.citations.autoAppendBibliography &&
    settings.citations.items.length > 0 &&
    !/##\s+(Daftar Pustaka|References)/i.test(mergedBody)
  ) {
    blocks.push('', buildFormattedBibliographyMarkdown(settings.citations.items, settings.citations.style, 'id'));
  }

  const footerParts = [
    layout?.footerText?.trim() || (titlePlace === 'footer' ? title : ''),
    pageNumPos.startsWith('bottom-') ? samplePageNum : '',
  ].filter(Boolean);
  if (footerParts.length > 0) {
    blocks.push('', `> [Footer] ${footerParts.join(' · ')}`);
  }

  return blocks.filter((b) => b !== '').join('\n\n');
}

export function markdownToOdtXml(
  title: string,
  markdown: string,
  settings?: DocRichSettings
): string {
  const fullMarkdown = buildFullRichMarkdownForExport(title, markdown, settings);
  const lines = (fullMarkdown || '').replace(/\r\n/g, '\n').split('\n');
  const bodyBlocks: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      bodyBlocks.push('<text:p text:style-name="Standard"/>');
      continue;
    }
    if (line.startsWith('### ')) {
      bodyBlocks.push(
        `<text:h text:style-name="Heading_20_3" text:outline-level="3">${escapeXml(
          line.slice(4)
        )}</text:h>`
      );
    } else if (line.startsWith('## ')) {
      bodyBlocks.push(
        `<text:h text:style-name="Heading_20_2" text:outline-level="2">${escapeXml(
          line.slice(3)
        )}</text:h>`
      );
    } else if (line.startsWith('# ')) {
      bodyBlocks.push(
        `<text:h text:style-name="Heading_20_1" text:outline-level="1">${escapeXml(
          line.slice(2)
        )}</text:h>`
      );
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      bodyBlocks.push(
        `<text:list><text:list-item><text:p text:style-name="Standard">• ${escapeXml(
          line.slice(2)
        )}</text:p></text:list-item></text:list>`
      );
    } else if (line.startsWith('> ')) {
      bodyBlocks.push(
        `<text:p text:style-name="Quotations">${escapeXml(line.slice(2))}</text:p>`
      );
    } else {
      const cleaned = line.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1');
      bodyBlocks.push(`<text:p text:style-name="Standard">${escapeXml(cleaned)}</text:p>`);
    }
  }

  const pageWidth =
    settings?.pageLayout?.orientation === 'landscape' ? '29.7cm' : '21cm';
  const pageHeight =
    settings?.pageLayout?.orientation === 'landscape' ? '21cm' : '29.7cm';
  const marginVal =
    settings?.pageLayout?.margins === 'narrow'
      ? '1.27cm'
      : settings?.pageLayout?.margins === 'wide'
      ? '3.18cm'
      : '2.54cm';

  return `<?xml version="1.0" encoding="UTF-8"?>
<office:document
  xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"
  xmlns:dc="http://purl.org/dc/elements/1.1/"
  office:version="1.3"
  office:mimetype="application/vnd.oasis.opendocument.text">
  <office:meta>
    <dc:title>${escapeXml(title)}</dc:title>
    <dc:creator>VZ Desk (desk.vz.gay · cite.vz.gay)</dc:creator>
  </office:meta>
  <office:styles>
    <style:page-layout style:name="pm1">
      <style:page-layout-properties fo:page-width="${pageWidth}" fo:page-height="${pageHeight}" fo:margin-top="${marginVal}" fo:margin-bottom="${marginVal}" fo:margin-left="${marginVal}" fo:margin-right="${marginVal}"/>
    </style:page-layout>
    <style:style style:name="Standard" style:family="paragraph">
      <style:text-properties fo:font-size="11pt" style:font-name="Liberation Sans"/>
    </style:style>
    <style:style style:name="Heading_20_1" style:family="paragraph">
      <style:text-properties fo:font-size="18pt" fo:font-weight="bold"/>
    </style:style>
    <style:style style:name="Heading_20_2" style:family="paragraph">
      <style:text-properties fo:font-size="14pt" fo:font-weight="bold"/>
    </style:style>
    <style:style style:name="Heading_20_3" style:family="paragraph">
      <style:text-properties fo:font-size="12pt" fo:font-weight="bold"/>
    </style:style>
    <style:style style:name="Quotations" style:family="paragraph">
      <style:text-properties fo:font-size="10.5pt" fo:font-style="italic" fo:color="#475569"/>
    </style:style>
  </office:styles>
  <office:body>
    <office:text>
      ${bodyBlocks.join('\n      ')}
    </office:text>
  </office:body>
</office:document>`;
}

export function markdownToRtf(
  title: string,
  markdown: string,
  settings?: DocRichSettings
): string {
  const escapeRtf = (str: string) =>
    str
      .replace(/\\/g, '\\\\')
      .replace(/\{/g, '\\{')
      .replace(/\}/g, '\\}')
      .replace(/[^\x00-\x7F]/g, (ch) => `\\u${ch.charCodeAt(0)}?`);

  const fullMarkdown = buildFullRichMarkdownForExport(title, markdown, settings);
  const lines = (fullMarkdown || '').replace(/\r\n/g, '\n').split('\n');
  const paragraphs: string[] = [`{\\b\\fs32 ${escapeRtf(title)}\\par}\\par`];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      paragraphs.push('\\par');
      continue;
    }
    if (line.startsWith('# ')) {
      paragraphs.push(`{\\b\\fs28 ${escapeRtf(line.slice(2))}\\par}`);
    } else if (line.startsWith('## ')) {
      paragraphs.push(`{\\b\\fs24 ${escapeRtf(line.slice(3))}\\par}`);
    } else if (line.startsWith('### ')) {
      paragraphs.push(`{\\b\\fs22 ${escapeRtf(line.slice(4))}\\par}`);
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      paragraphs.push(`\\bullet  ${escapeRtf(line.slice(2))}\\par`);
    } else {
      const clean = line.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1');
      paragraphs.push(`${escapeRtf(clean)}\\par`);
    }
  }

  return `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}}\\f0\\fs22\n${paragraphs.join('\n')}\n}`;
}

export function richDocToWordHtml(
  title: string,
  renderedBodyHtml: string,
  settings?: DocRichSettings
): string {
  const safeTitle = escapeXml(String(title ?? '').replace(/[\r\n]+/g, ' ').trim());
  const layout = settings?.pageLayout;
  const pageSizeCss =
    layout?.paperSize === 'letter'
      ? layout.orientation === 'landscape'
        ? '11in 8.5in'
        : '8.5in 11in'
      : layout?.paperSize === 'legal'
      ? layout.orientation === 'landscape'
        ? '14in 8.5in'
        : '8.5in 14in'
      : layout?.orientation === 'landscape'
      ? '297mm 210mm'
      : '210mm 297mm';
  const marginCss =
    layout?.margins === 'narrow'
      ? '12.7mm'
      : layout?.margins === 'wide'
      ? '31.8mm'
      : '25.4mm';

  const coverHtml = settings?.coverPage?.enabled
    ? `<div style="page-break-after:always;border:2px solid ${escapeXml(
        settings.coverPage.accentColor || '#2563EB'
      )};border-radius:12px;padding:48px 36px;margin-bottom:32px;text-align:center;">
        <div style="font-family:Consolas,monospace;font-size:10pt;color:${escapeXml(
          settings.coverPage.accentColor || '#2563EB'
        )};text-transform:uppercase;letter-spacing:1.5px;">${escapeXml(
          settings.coverPage.institution || 'VZ Desk Academic & Enterprise Suite'
        )}</div>
        <h1 style="font-size:26pt;margin:24px 0 10px;color:#0f172a;">${escapeXml(
          settings.coverPage.title || title
        )}</h1>
        ${
          settings.coverPage.subtitle
            ? `<h2 style="font-size:14pt;font-weight:normal;color:#475569;margin:0 0 28px;">${escapeXml(
                settings.coverPage.subtitle
              )}</h2>`
            : ''
        }
        <div style="margin-top:48px;font-size:11pt;color:#1e293b;">
          <div><strong>${escapeXml(settings.coverPage.author || '')}</strong></div>
          <div style="color:#64748b;margin-top:4px;">${escapeXml(
            settings.coverPage.date || ''
          )}</div>
        </div>
      </div>`
    : '';

  const pageNumPos = layout?.pageNumberPosition || 'none';
  const pageNumFmt = layout?.pageNumberFormat || 'page_x_of_y';
  const titlePlace = layout?.printTitlePlacement ?? 'footer';
  const pageNumLabel =
    pageNumPos !== 'none' ? escapeXml(formatDocPageNumber(1, 1, pageNumFmt, 'id')) : '';

  const headerTitleText = escapeXml(
    layout?.headerText?.trim() || (titlePlace === 'header' ? title : '')
  );
  const footerTitleText = escapeXml(
    layout?.footerText?.trim() || (titlePlace === 'footer' ? title : '')
  );

  const headerHtml =
    headerTitleText || pageNumPos.startsWith('top-')
      ? `<div style="border-bottom:1px solid #cbd5e1;padding-bottom:6px;margin-bottom:18px;font-size:9.5pt;color:#64748b;display:flex;justify-content:space-between;align-items:center;">
        <span>${pageNumPos === 'top-left' ? pageNumLabel : headerTitleText}</span>
        <span>${pageNumPos === 'top-center' ? pageNumLabel : ''}</span>
        <span>${pageNumPos === 'top-right' ? pageNumLabel : pageNumPos === 'top-left' ? headerTitleText : ''}</span>
      </div>`
      : '';

  const footerHtml =
    footerTitleText || pageNumPos.startsWith('bottom-')
      ? `<div style="border-top:1px solid #cbd5e1;padding-top:6px;margin-top:24px;font-size:9.5pt;color:#64748b;display:flex;justify-content:space-between;align-items:center;">
          <span>${pageNumPos === 'bottom-left' ? pageNumLabel : footerTitleText}</span>
          <span>${pageNumPos === 'bottom-center' ? pageNumLabel : ''}</span>
          <span>${pageNumPos === 'bottom-right' ? pageNumLabel : pageNumPos === 'bottom-left' ? footerTitleText : ''}</span>
        </div>`
      : '';

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8">
  <title>${safeTitle}</title>
  <style>
    @page { size: ${pageSizeCss}; margin: ${marginCss}; }
    body { font-family: 'Calibri', 'Plus Jakarta Sans', sans-serif; color: #0f172a; line-height: 1.65; max-width: 780px; margin: 24px auto; ${
      layout?.columns === 2 ? 'column-count: 2; column-gap: 28px;' : ''
    } }
  </style>
</head>
<body>
  ${coverHtml}
  ${headerHtml}
  ${renderedBodyHtml}
  ${footerHtml}
</body>
</html>`;
}

// ============================================================================
// 2. OpenDocument Spreadsheet (.ods / Flat ODS XML) for LibreOffice Calc
// ============================================================================
export function sheetToOdsXml(
  title: string,
  sheetOrRows: SheetData | (string | number)[][]
): string {
  if (Array.isArray(sheetOrRows)) {
    const headers = (sheetOrRows[0] || []).map((c) => String(c ?? ''));
    const body = sheetOrRows.slice(1);
    return rowsToOdsXml(title, headers, body);
  }
  const sheet = sheetOrRows;
  const evaluated = evaluateSheet(sheet);
  const rowsXml: string[] = [];

  for (let r = 0; r < sheet.rows; r++) {
    const cellsXml: string[] = [];
    for (let c = 0; c < sheet.columns; c++) {
      const ref = formatCellRef(c, r);
      const raw = sheet.cells[ref] ?? '';
      const ev = evaluated[ref];
      if (!raw && !ev?.display) {
        cellsXml.push('<table:table-cell/>');
        continue;
      }
      const isNum = ev && ev.numeric !== null && !ev.error;
      const valAttr = isNum
        ? `office:value-type="float" office:value="${ev.numeric}"`
        : 'office:value-type="string"';
      const formulaAttr =
        raw.trim().startsWith('=') ? ` table:formula="of:${escapeXml(raw.trim())}"` : '';
      cellsXml.push(
        `<table:table-cell ${valAttr}${formulaAttr}><text:p>${escapeXml(
          ev ? ev.display : raw
        )}</text:p></table:table-cell>`
      );
    }
    rowsXml.push(`<table:table-row>${cellsXml.join('')}</table:table-row>`);
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<office:document
  xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  xmlns:dc="http://purl.org/dc/elements/1.1/"
  office:version="1.3"
  office:mimetype="application/vnd.oasis.opendocument.spreadsheet">
  <office:meta>
    <dc:title>${escapeXml(title)}</dc:title>
    <dc:creator>VZ Sheets (${colIndexToLetter(0)}1:${colIndexToLetter(
    Math.max(0, sheet.columns - 1)
  )}${sheet.rows})</dc:creator>
  </office:meta>
  <office:body>
    <office:spreadsheet>
      <table:table table:name="${escapeXml(title.slice(0, 31) || 'Sheet1')}">
        ${rowsXml.join('\n        ')}
      </table:table>
    </office:spreadsheet>
  </office:body>
</office:document>`;
}

export function rowsToOdsXml(
  title: string,
  headers: string[],
  rows: (string | number)[][]
): string {
  const headerCells = headers
    .map(
      (h) =>
        `<table:table-cell office:value-type="string"><text:p>${escapeXml(
          h
        )}</text:p></table:table-cell>`
    )
    .join('');
  const bodyRows = rows
    .map((row) => {
      const cells = row
        .map((cell) => {
          if (typeof cell === 'number' && Number.isFinite(cell)) {
            return `<table:table-cell office:value-type="float" office:value="${cell}"><text:p>${cell}</text:p></table:table-cell>`;
          }
          return `<table:table-cell office:value-type="string"><text:p>${escapeXml(
            String(cell ?? '')
          )}</text:p></table:table-cell>`;
        })
        .join('');
      return `<table:table-row>${cells}</table:table-row>`;
    })
    .join('\n        ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<office:document
  xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  xmlns:dc="http://purl.org/dc/elements/1.1/"
  office:version="1.3"
  office:mimetype="application/vnd.oasis.opendocument.spreadsheet">
  <office:meta>
    <dc:title>${escapeXml(title)}</dc:title>
  </office:meta>
  <office:body>
    <office:spreadsheet>
      <table:table table:name="${escapeXml(title.slice(0, 31) || 'Dataset')}">
        <table:table-row>${headerCells}</table:table-row>
        ${bodyRows}
      </table:table>
    </office:spreadsheet>
  </office:body>
</office:document>`;
}

// ============================================================================
// 3. OpenDocument Presentation (.odp) & OpenDocument Drawing (.odg) & Formula (.odf)
// ============================================================================
export function presentationToOdpXml(
  title: string,
  markdownOrSlides: string | Array<{ title?: string; markdown: string }>
): string {
  const slides =
    typeof markdownOrSlides === 'string'
      ? splitSlides(markdownOrSlides)
      : markdownOrSlides;
  const pagesXml = slides
    .map((s, idx) => {
      const lines = s.markdown
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const paragraphs = lines
        .map((l) => `<text:p>${escapeXml(l.replace(/^#+\s*/, ''))}</text:p>`)
        .join('');
      return `<draw:page draw:name="Slide ${idx + 1}">
        <draw:frame svg:width="24cm" svg:height="14cm" svg:x="2cm" svg:y="2cm">
          <draw:text-box>${paragraphs}</draw:text-box>
        </draw:frame>
      </draw:page>`;
    })
    .join('\n      ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<office:document
  xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
  xmlns:dc="http://purl.org/dc/elements/1.1/"
  office:version="1.3"
  office:mimetype="application/vnd.oasis.opendocument.presentation">
  <office:meta>
    <dc:title>${escapeXml(title)}</dc:title>
    <dc:creator>VZ Presentations (presentations.vz.gay)</dc:creator>
  </office:meta>
  <office:body>
    <office:presentation>
      ${pagesXml}
    </office:presentation>
  </office:body>
</office:document>`;
}

export function utf8ToBase64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function svgToOdgXml(
  title: string,
  svgMarkup: string,
  widthPx = 800,
  heightPx = 450
): string {
  const encodedSvg = utf8ToBase64(svgMarkup);
  return `<?xml version="1.0" encoding="UTF-8"?>
<office:document
  xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"
  xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
  xmlns:dc="http://purl.org/dc/elements/1.1/"
  office:version="1.3"
  office:mimetype="application/vnd.oasis.opendocument.graphics">
  <office:meta>
    <dc:title>${escapeXml(title)}</dc:title>
    <dc:creator>VZ Desk Visual Studio</dc:creator>
  </office:meta>
  <office:body>
    <office:drawing>
      <draw:page draw:name="Canvas 1">
        <draw:frame svg:width="${(widthPx / 37.8).toFixed(2)}cm" svg:height="${(
    heightPx / 37.8
  ).toFixed(2)}cm" svg:x="1cm" svg:y="1cm">
          <draw:image draw:mime-type="image/svg+xml">
            <office:binary-data>${encodedSvg}</office:binary-data>
          </draw:image>
        </draw:frame>
      </draw:page>
    </office:drawing>
  </office:body>
</office:document>`;
}

export function mathToOdfXml(title: string, data: MathData): string {
  const rows = data.blocks.map((b) => {
    const res = evaluateScientificExpr(b.expression);
    const val = res.ok ? Number(res.value.toFixed(6)) : 'ERR';
    return `<mrow><mtext>${escapeXml(b.label)}: </mtext><mi>${escapeXml(
      b.expression
    )}</mi><mo>=</mo><mn>${escapeXml(String(val))}</mn></mrow>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<math xmlns="http://www.w3.org/1998/Math/MathML" display="block">
  <semantics>
    <mrow>
      <mtext>${escapeXml(title)} — f(x) = ${escapeXml(data.plotExpression)}</mtext>
      ${rows.join('\n      ')}
    </mrow>
    <annotation encoding="StarMath 5.0">${escapeXml(data.plotExpression)}</annotation>
  </semantics>
</math>`;
}

export function mathToOdfMathMl(
  title: string,
  blocks: Array<{ label: string; expression: string; result: string }>,
  plotExpression = 'sin(x)'
): string {
  const rows = blocks.map(
    (b) =>
      `<mrow><mtext>${escapeXml(b.label)}: </mtext><mi>${escapeXml(
        b.expression
      )}</mi><mo>=</mo><mn>${escapeXml(b.result)}</mn></mrow>`
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<math xmlns="http://www.w3.org/1998/Math/MathML" display="block">
  <semantics>
    <mrow>
      <mtext>${escapeXml(title)} — f(x) = ${escapeXml(plotExpression)}</mtext>
      ${rows.join('\n      ')}
    </mrow>
    <annotation encoding="StarMath 5.0">${escapeXml(plotExpression)}</annotation>
  </semantics>
</math>`;
}

// ============================================================================
// 4. VZ Diary Exporters: Microsoft OneNote (.one.html & .mht), ODT, and Print PDF
// ============================================================================
export function diaryToOneNoteHtml(title: string, diary: DiaryData): string {
  const entriesHtml = diary.entries
    .map(
      (e) => `
      <div class="onenote-page" style="border:1px solid #cbd5e1;border-radius:10px;padding:20px;margin-bottom:22px;background:#ffffff;page-break-inside:avoid;">
        <div style="font-family:Consolas,monospace;font-size:11px;color:#2563eb;margin-bottom:4px;">
          ${escapeXml(e.date)} · Mood: ${escapeXml(e.mood.toUpperCase())} · Tags: ${escapeXml(
        e.tags.map((t) => `#${t}`).join(' ') || '#journal'
      )}
        </div>
        <h2 style="font-family:'Calibri','Plus Jakarta Sans',sans-serif;font-size:18pt;margin:4px 0 12px;color:#0f172a;">
          ${escapeXml(e.title)}
        </h2>
        <div style="font-family:'Calibri','DM Sans',sans-serif;font-size:11.5pt;line-height:1.65;color:#1e293b;white-space:pre-wrap;">${escapeXml(
          e.body
        )}</div>
      </div>`
    )
    .join('\n');

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40"
      lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="ProgId" content="OneNote.File" />
  <meta name="Generator" content="Microsoft OneNote / VZ Diary (diary.vz.gay)" />
  <title>${escapeXml(String(title ?? '').replace(/[\r\n]+/g, ' ').trim())}</title>
</head>
<body style="font-family:'Calibri',sans-serif;max-width:780px;margin:28px auto;padding:0 16px;background:#f8fafc;color:#0f172a;">
  <header style="border-bottom:2px solid #2563eb;padding-bottom:12px;margin-bottom:24px;">
    <div style="font-family:Consolas,monospace;font-size:11px;color:#2563eb;">VZ DIARY · MICROSOFT ONENOTE NOTEBOOK EXPORT · diary.vz.gay</div>
    <h1 style="font-size:22pt;margin:6px 0 2px;">${escapeXml(diary.notebookName || title)}</h1>
    <div style="font-size:10pt;color:#64748b;">Total Entri: ${diary.entries.length}</div>
  </header>
  ${entriesHtml}
</body>
</html>`;
}

export function diaryToOneNoteMht(title: string, diary: DiaryData): string {
  const html = diaryToOneNoteHtml(title, diary);
  const safeSubject =
    String(title ?? '')
      .replace(/[\r\n\x00-\x1f\x7f]+/g, ' ')
      .trim()
      .slice(0, 140) || 'VZ Diary';
  const boundary = '----=_NextPart_VZDiary_OneNote_2026';
  return [
    'From: <Saved by VZ Diary (diary.vz.gay) for Microsoft OneNote>',
    `Subject: ${safeSubject}`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/related; type="text/html"; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="utf-8"',
    'Content-Transfer-Encoding: 8bit',
    'Content-Location: file:///C:/VZDiary/notebook.htm',
    '',
    html,
    `--${boundary}--`,
  ].join('\r\n');
}

export function diaryToOdtXml(title: string, diary: DiaryData): string {
  const md = [
    `# ${diary.notebookName || title}`,
    '',
    ...diary.entries.flatMap((e) => [
      `## ${e.date} — ${e.title}`,
      `*Suasana: ${e.mood} | Tag: ${e.tags.map((t) => `#${t}`).join(' ')}*`,
      '',
      e.body,
      '',
    ]),
  ].join('\n');
  return markdownToOdtXml(title, md);
}

// ============================================================================
// 5. VZ Craft 3D Mesh Exporters: Wavefront .OBJ, 3D Print ASCII .STL, Stanford .PLY
// ============================================================================
interface MeshTriangle {
  v1: [number, number, number];
  v2: [number, number, number];
  v3: [number, number, number];
  color: string;
  groupName: string;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = (hex || '#2563eb').replace('#', '').trim();
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16) || 0x2563eb;
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function generatePrimitiveTriangles(p: CraftPrimitive): MeshTriangle[] {
  const tris: MeshTriangle[] = [];
  const hx = p.sx / 2;
  const hy = p.sy / 2;
  const hz = p.sz / 2;
  const rx = ((p.rx || 0) * Math.PI) / 180;
  const ry = ((p.ry || 0) * Math.PI) / 180;
  const rz = ((p.rz || 0) * Math.PI) / 180;

  const transform = (lx: number, ly: number, lz: number): [number, number, number] => {
    // Rotate X
    const y1 = ly * Math.cos(rx) - lz * Math.sin(rx);
    const z1 = ly * Math.sin(rx) + lz * Math.cos(rx);
    // Rotate Y
    const x2 = lx * Math.cos(ry) + z1 * Math.sin(ry);
    const z2 = -lx * Math.sin(ry) + z1 * Math.cos(ry);
    // Rotate Z
    const x3 = x2 * Math.cos(rz) - y1 * Math.sin(rz);
    const y3 = x2 * Math.sin(rz) + y1 * Math.cos(rz);
    return [
      Number((p.x + x3).toFixed(4)),
      Number((p.y + y3).toFixed(4)),
      Number((p.z + z2).toFixed(4)),
    ];
  };

  if (p.kind === 'pyramid' || p.kind === 'cone') {
    const b0 = transform(-hx, -hy, -hz);
    const b1 = transform(hx, -hy, -hz);
    const b2 = transform(hx, -hy, hz);
    const b3 = transform(-hx, -hy, hz);
    const apex = transform(0, hy, 0);
    tris.push(
      { v1: b0, v2: b1, v3: apex, color: p.color, groupName: p.name },
      { v1: b1, v2: b2, v3: apex, color: p.color, groupName: p.name },
      { v1: b2, v2: b3, v3: apex, color: p.color, groupName: p.name },
      { v1: b3, v2: b0, v3: apex, color: p.color, groupName: p.name },
      { v1: b0, v2: b2, v3: b1, color: p.color, groupName: p.name },
      { v1: b0, v2: b3, v3: b2, color: p.color, groupName: p.name }
    );
    return tris;
  }

  // Default 12-triangle closed box/prism approximation for box/sphere/cylinder/torus/capsule/plane
  const corners: [number, number, number][] = [
    transform(-hx, -hy, -hz),
    transform(hx, -hy, -hz),
    transform(hx, hy, -hz),
    transform(-hx, hy, -hz),
    transform(-hx, -hy, hz),
    transform(hx, -hy, hz),
    transform(hx, hy, hz),
    transform(-hx, hy, hz),
  ];
  const quads: [number, number, number, number][] = [
    [0, 1, 2, 3],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [2, 3, 7, 6],
    [0, 3, 7, 4],
    [1, 2, 6, 5],
  ];
  for (const [a, b, c, d] of quads) {
    tris.push(
      { v1: corners[a], v2: corners[b], v3: corners[c], color: p.color, groupName: p.name },
      { v1: corners[a], v2: corners[c], v3: corners[d], color: p.color, groupName: p.name }
    );
  }
  return tris;
}

export function craftToWavefrontObj(title: string, data: CraftData): string {
  const lines: string[] = [
    `# VZ Craft (craft.vz.gay) Wavefront OBJ Export — ${title}`,
    `# Primitives: ${data.primitives.length}`,
  ];
  let vIndex = 1;
  for (const p of data.primitives) {
    lines.push(`o ${p.name.replace(/\s+/g, '_')}`);
    const tris = generatePrimitiveTriangles(p);
    for (const tri of tris) {
      lines.push(`v ${tri.v1[0]} ${tri.v1[1]} ${tri.v1[2]}`);
      lines.push(`v ${tri.v2[0]} ${tri.v2[1]} ${tri.v2[2]}`);
      lines.push(`v ${tri.v3[0]} ${tri.v3[1]} ${tri.v3[2]}`);
      lines.push(`f ${vIndex} ${vIndex + 1} ${vIndex + 2}`);
      vIndex += 3;
    }
  }
  return lines.join('\n');
}

export function craftToAsciiStl(title: string, data: CraftData): string {
  const solidName = title.replace(/[^a-zA-Z0-9_-]/g, '_') || 'vz_craft_model';
  const lines: string[] = [`solid ${solidName}`];
  for (const p of data.primitives) {
    const tris = generatePrimitiveTriangles(p);
    for (const tri of tris) {
      const ux = tri.v2[0] - tri.v1[0];
      const uy = tri.v2[1] - tri.v1[1];
      const uz = tri.v2[2] - tri.v1[2];
      const vx = tri.v3[0] - tri.v1[0];
      const vy = tri.v3[1] - tri.v1[1];
      const vz = tri.v3[2] - tri.v1[2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      lines.push(
        `  facet normal ${(nx / len).toFixed(4)} ${(ny / len).toFixed(4)} ${(nz / len).toFixed(4)}`
      );
      lines.push('    outer loop');
      lines.push(`      vertex ${tri.v1[0]} ${tri.v1[1]} ${tri.v1[2]}`);
      lines.push(`      vertex ${tri.v2[0]} ${tri.v2[1]} ${tri.v2[2]}`);
      lines.push(`      vertex ${tri.v3[0]} ${tri.v3[1]} ${tri.v3[2]}`);
      lines.push('    endloop');
      lines.push('  endfacet');
    }
  }
  lines.push(`endsolid ${solidName}`);
  return lines.join('\n');
}

export function craftToPly(title: string, data: CraftData): string {
  const allTris = data.primitives.flatMap((p) => generatePrimitiveTriangles(p));
  const vertexLines: string[] = [];
  const faceLines: string[] = [];
  let vIdx = 0;

  for (const tri of allTris) {
    const [r, g, b] = hexToRgbTuple(tri.color);
    for (const v of [tri.v1, tri.v2, tri.v3]) {
      vertexLines.push(`${v[0]} ${v[1]} ${v[2]} ${r} ${g} ${b}`);
    }
    faceLines.push(`3 ${vIdx} ${vIdx + 1} ${vIdx + 2}`);
    vIdx += 3;
  }

  return [
    'ply',
    'format ascii 1.0',
    `comment VZ Craft (craft.vz.gay) — ${title}`,
    `element vertex ${vertexLines.length}`,
    'property float x',
    'property float y',
    'property float z',
    'property uchar red',
    'property uchar green',
    'property uchar blue',
    `element face ${faceLines.length}`,
    'property list uchar int vertex_indices',
    'end_header',
    ...vertexLines,
    ...faceLines,
  ].join('\n');
}

// ============================================================================
// 6. VZ Motion Easing, Canvas Renderer, Pure GIF89a Encoder & Multi-Format Video
// ============================================================================
export function applyMotionEasing(t: number, easing: MotionEasing = 'easeInOut'): number {
  const clamped = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'linear':
      return clamped;
    case 'easeIn':
      return clamped * clamped;
    case 'easeOut':
      return 1 - (1 - clamped) * (1 - clamped);
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      let x = clamped;
      if (x < 1 / d1) return n1 * x * x;
      if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
      if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
      return n1 * (x -= 2.625 / d1) * x + 0.984375;
    }
    case 'easeInOut':
    default:
      return clamped < 0.5
        ? 2 * clamped * clamped
        : 1 - Math.pow(-2 * clamped + 2, 2) / 2;
  }
}

export function renderMotionFrameToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  data: MotionData,
  tNorm: number
): void {
  ctx.save();
  ctx.fillStyle = data.background || '#0B0D11';
  ctx.fillRect(0, 0, width, height);

  const scaleX = width / 760;
  const scaleY = height / 360;

  for (const tr of data.tracks) {
    const eased = applyMotionEasing(tNorm, tr.easing || 'easeInOut');
    const x = (tr.startX + (tr.endX - tr.startX) * eased) * scaleX;
    const y = (tr.startY + (tr.endY - tr.startY) * eased) * scaleY;
    const sc = tr.startScale + (tr.endScale - tr.startScale) * eased;
    const rotRad = ((tr.startRotate + (tr.endRotate - tr.startRotate) * eased) * Math.PI) / 180;
    const op = tr.startOpacity + (tr.endOpacity - tr.startOpacity) * eased;
    const sz = tr.size * Math.min(scaleX, scaleY);

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotRad);
    ctx.scale(sc, sc);
    ctx.globalAlpha = Math.max(0, Math.min(1, op));
    ctx.fillStyle = tr.color || '#3B82F6';

    if (tr.shape === 'circle') {
      ctx.beginPath();
      ctx.arc(0, 0, sz, 0, Math.PI * 2);
      ctx.fill();
    } else if (tr.shape === 'pill') {
      const w = sz * 2.2;
      const h = sz;
      const r = sz / 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, r);
      ctx.fill();
    } else if (tr.shape === 'star') {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const radius = i % 2 === 0 ? sz : sz * 0.45;
        const angle = (i * Math.PI) / 5 - Math.PI / 2;
        const px = Math.cos(angle) * radius;
        const py = Math.sin(angle) * radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    } else if (tr.shape === 'text') {
      ctx.font = `bold ${Math.max(14, Math.round(sz * 0.75))}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tr.text || tr.name, 0, 0);
    } else {
      ctx.beginPath();
      ctx.roundRect(-sz / 2, -sz / 2, sz, sz, 8);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

/**
 * Pure TypeScript GIF89a animated image encoder with 256-color 3-3-2 RGB global palette
 * and LZW variable-width bit stream compression.
 */
export function encodeAnimatedGif89a(
  framesOrWidth:
    | { rgba: Uint8ClampedArray; width: number; height: number; delayCs: number }[]
    | number,
  maybeHeight?: number,
  maybeRgbaFrames?: Uint8ClampedArray[],
  maybeDelayCs = 10
): Uint8Array {
  const frames: { rgba: Uint8ClampedArray; width: number; height: number; delayCs: number }[] =
    typeof framesOrWidth === 'number'
      ? (maybeRgbaFrames || []).map((rgba) => ({
          rgba,
          width: framesOrWidth,
          height: maybeHeight || framesOrWidth,
          delayCs: maybeDelayCs,
        }))
      : framesOrWidth;
  if (frames.length === 0) return new Uint8Array(0);
  const width = frames[0].width;
  const height = frames[0].height;
  const bytes: number[] = [];

  const writeStr = (s: string) => {
    for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
  };
  const writeU16 = (v: number) => {
    bytes.push(v & 0xff, (v >> 8) & 0xff);
  };

  // 1. Header GIF89a + Logical Screen Descriptor (Global Color Table 256 colors)
  writeStr('GIF89a');
  writeU16(width);
  writeU16(height);
  bytes.push(0xf7, 0x00, 0x00);

  // 2. 256-color Global Color Table (3-3-2 RGB quantization)
  for (let i = 0; i < 256; i++) {
    const r = Math.round(((i >> 5) & 0x07) * (255 / 7));
    const g = Math.round(((i >> 2) & 0x07) * (255 / 7));
    const b = Math.round((i & 0x03) * (255 / 3));
    bytes.push(r, g, b);
  }

  // 3. Netscape 2.0 Application Extension for infinite looping
  bytes.push(0x21, 0xff, 0x0b);
  writeStr('NETSCAPE2.0');
  bytes.push(0x03, 0x01, 0x00, 0x00, 0x00);

  // LZW compressor for 8-bit indexed pixels
  const lzwEncode = (indexedPixels: Uint8Array): number[] => {
    const minCodeSize = 8;
    const clearCode = 256;
    const eoiCode = 257;
    const out: number[] = [minCodeSize];

    let bitBuf = 0;
    let bitCount = 0;
    const subBlock: number[] = [];

    const flushSubBlock = () => {
      if (subBlock.length > 0) {
        out.push(subBlock.length, ...subBlock);
        subBlock.length = 0;
      }
    };

    const emitCode = (code: number, size: number) => {
      bitBuf |= code << bitCount;
      bitCount += size;
      while (bitCount >= 8) {
        subBlock.push(bitBuf & 0xff);
        if (subBlock.length === 255) flushSubBlock();
        bitBuf >>= 8;
        bitCount -= 8;
      }
    };

    let codeSize = 9;
    let nextCode = 258;
    let dict = new Map<number, number>();
    emitCode(clearCode, codeSize);

    if (indexedPixels.length > 0) {
      let prefix = indexedPixels[0];
      for (let i = 1; i < indexedPixels.length; i++) {
        const k = indexedPixels[i];
        const key = (prefix << 8) | k;
        const hit = dict.get(key);
        if (hit !== undefined) {
          prefix = hit;
        } else {
          emitCode(prefix, codeSize);
          if (nextCode < 4096) {
            dict.set(key, nextCode++);
            if (nextCode > 1 << codeSize && codeSize < 12) {
              codeSize++;
            }
          } else {
            emitCode(clearCode, codeSize);
            dict = new Map<number, number>();
            codeSize = 9;
            nextCode = 258;
          }
          prefix = k;
        }
      }
      emitCode(prefix, codeSize);
    }

    emitCode(eoiCode, codeSize);
    if (bitCount > 0) {
      subBlock.push(bitBuf & 0xff);
    }
    flushSubBlock();
    out.push(0x00); // Block terminator
    return out;
  };

  // 4. Encode each frame
  for (const frame of frames) {
    // Graphic Control Extension
    bytes.push(0x21, 0xf9, 0x04, 0x00);
    writeU16(Math.max(2, frame.delayCs));
    bytes.push(0x00, 0x00);

    // Image Descriptor
    bytes.push(0x2c);
    writeU16(0);
    writeU16(0);
    writeU16(width);
    writeU16(height);
    bytes.push(0x00);

    // Map RGBA to 3-3-2 palette index
    const pixelCount = width * height;
    const indexed = new Uint8Array(pixelCount);
    for (let p = 0; p < pixelCount; p++) {
      const r = frame.rgba[p * 4] >> 5;
      const g = frame.rgba[p * 4 + 1] >> 5;
      const b = frame.rgba[p * 4 + 2] >> 6;
      indexed[p] = (r << 5) | (g << 2) | b;
    }

    const compressed = lzwEncode(indexed);
    for (let i = 0; i < compressed.length; i++) {
      bytes.push(compressed[i]);
    }
  }

  // 5. GIF Trailer
  bytes.push(0x3b);
  return new Uint8Array(bytes);
}

export function exportMotionAsGif(title: string, data: MotionData): void {
  const width = 480;
  const height = 228;
  const frameCount = Math.min(36, Math.max(12, Math.round(data.durationSec * 10)));
  const delayCs = Math.max(4, Math.round((data.durationSec * 100) / frameCount));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const frames: { rgba: Uint8ClampedArray; width: number; height: number; delayCs: number }[] = [];
  for (let i = 0; i < frameCount; i++) {
    const tNorm = frameCount <= 1 ? 0 : i / (frameCount - 1);
    renderMotionFrameToCanvas(ctx, width, height, data, tNorm);
    const imgData = ctx.getImageData(0, 0, width, height);
    frames.push({
      rgba: new Uint8ClampedArray(imgData.data),
      width,
      height,
      delayCs,
    });
  }

  const gifBytes = encodeAnimatedGif89a(frames);
  downloadBlobFile(slugifyFilename(title, 'gif'), gifBytes, 'image/gif');
}

export async function exportMotionAsVideo(
  title: string,
  data: MotionData,
  format: 'mp4' | 'mpeg' | '3gp' | 'webm'
): Promise<void> {
  // 3GP uses QCIF/CIF friendly dimensions; MP4/MPEG/WebM use 760x360 HD stage
  const width = format === '3gp' ? 352 : 760;
  const height = format === '3gp' ? 288 : 360;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const recordingConfig = selectBestVideoRecordingConfig(format);

  if (
    recordingConfig &&
    typeof MediaRecorder !== 'undefined' &&
    typeof canvas.captureStream === 'function'
  ) {
    let stream: MediaStream | null = null;
    try {
      // Draw initial frame before captureStream so Firefox/Safari never record a blank first keyframe
      renderMotionFrameToCanvas(ctx, width, height, data, 0);
      stream = canvas.captureStream(Math.min(60, Math.max(15, data.fps || 30)));
      const recorder = new MediaRecorder(stream, { mimeType: recordingConfig.mimeType });
      const chunks: BlobPart[] = [];
      let recorderFailed = false;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<void>((resolve) => {
        recorder.onerror = () => {
          recorderFailed = true;
          resolve();
        };
        recorder.onstop = () => {
          if (recorderFailed || chunks.length === 0) {
            exportMotionAsGif(title, data);
            resolve();
            return;
          }
          const blob = new Blob(chunks, { type: recordingConfig.outputMime });
          downloadBlobFile(
            slugifyFilename(title, recordingConfig.extension),
            blob,
            recordingConfig.outputMime
          );
          resolve();
        };
      });

      recorder.start();
      const totalMs = Math.min(5000, Math.max(1000, data.durationSec * 1000));
      const start = performance.now();

      await new Promise<void>((resolve) => {
        const step = (now: number) => {
          const elapsed = now - start;
          const tNorm = Math.min(1, elapsed / totalMs);
          renderMotionFrameToCanvas(ctx, width, height, data, tNorm);
          if (elapsed < totalMs) {
            requestAnimationFrame(step);
          } else {
            resolve();
          }
        };
        requestAnimationFrame(step);
      });

      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      await donePromise;
      return;
    } catch {
      // Fall through cleanly to universal GIF89a export on restricted browsers/WebViews
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
    }
  }

  // Fallback for environments without MediaRecorder or unsupported codecs: export animated GIF89a
  exportMotionAsGif(title, data);
}

// ============================================================================
// 7. Raster Image Exporter (.png, .jpg, .webp) from SVG Element
// ============================================================================
export function exportSvgElementAsRaster(
  svgEl: SVGSVGElement | null,
  title: string,
  format: 'png' | 'jpg' | 'webp',
  width = 1600,
  height = 900,
  background = '#FFFFFF'
): void {
  if (!svgEl) return;
  const rawXml = new XMLSerializer().serializeToString(svgEl);
  const xml = prepareSvgXmlForRasterization(rawXml, width, height);
  const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const img = new window.Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const requestedMime =
          format === 'jpg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
        if (typeof canvas.toBlob === 'function') {
          canvas.toBlob(
            (outBlob) => {
              if (!outBlob) return;
              const resolved = resolveActualCanvasFormat(format, outBlob.type || requestedMime);
              downloadBlobFile(slugifyFilename(title, resolved.ext), outBlob, resolved.mime);
            },
            requestedMime,
            0.94
          );
        } else {
          const dataUrl = canvas.toDataURL(requestedMime, 0.94);
          const resolved = resolveActualCanvasFormat(format, dataUrl);
          const link = document.createElement('a');
          link.href = dataUrl;
          link.download = slugifyFilename(title, resolved.ext);
          link.rel = 'noopener';
          link.style.display = 'none';
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }
      }
    } finally {
      URL.revokeObjectURL(url);
    }
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
  };
  img.src = url;
}

export function downloadOdt(
  title: string,
  markdown: string,
  settings?: DocRichSettings
): void {
  downloadTextFile(
    slugifyFilename(title, 'odt'),
    markdownToOdtXml(title, markdown, settings),
    'application/vnd.oasis.opendocument.text;charset=utf-8'
  );
}

export function downloadRtf(
  title: string,
  markdown: string,
  settings?: DocRichSettings
): void {
  downloadTextFile(
    slugifyFilename(title, 'rtf'),
    markdownToRtf(title, markdown, settings),
    'application/rtf;charset=utf-8'
  );
}

export function downloadOds(title: string, sheet: SheetData): void {
  downloadTextFile(
    slugifyFilename(title, 'ods'),
    sheetToOdsXml(title, sheet),
    'application/vnd.oasis.opendocument.spreadsheet;charset=utf-8'
  );
}

export function downloadRowsOds(
  title: string,
  headers: string[],
  rows: (string | number)[][]
): void {
  downloadTextFile(
    slugifyFilename(title, 'ods'),
    rowsToOdsXml(title, headers, rows),
    'application/vnd.oasis.opendocument.spreadsheet;charset=utf-8'
  );
}

export function downloadOdp(title: string, markdown: string): void {
  downloadTextFile(
    slugifyFilename(title, 'odp'),
    presentationToOdpXml(title, markdown),
    'application/vnd.oasis.opendocument.presentation;charset=utf-8'
  );
}

export function downloadOdgFromSvg(
  title: string,
  svgEl: SVGSVGElement | null,
  width = 800,
  height = 450
): void {
  if (!svgEl) return;
  const xml = new XMLSerializer().serializeToString(svgEl);
  downloadTextFile(
    slugifyFilename(title, 'odg'),
    svgToOdgXml(title, xml, width, height),
    'application/vnd.oasis.opendocument.graphics;charset=utf-8'
  );
}

/**
 * Portable open `.diary` global journal format (UTF-8 JSON specification v1.0).
 * Preserves notebook title, entries, ISO dates, mood metadata, tags, and full body text
 * for cross-device / cross-app portability.
 */
export function diaryToDotDiary(title: string, diary: DiaryData): string {
  const payload = {
    format: 'global-diary-v1',
    spec: 'https://diary.vz.gay/spec/v1',
    generator: 'VZ Diary (diary.vz.gay)',
    exportedAt: new Date().toISOString(),
    title: title || diary.notebookName || 'VZ Diary',
    notebookName: diary.notebookName || title || 'VZ Diary',
    entries: (diary.entries || []).map((entry) => ({
      id: entry.id,
      date: entry.date,
      title: entry.title,
      mood: entry.mood,
      tags: Array.isArray(entry.tags) ? entry.tags : [],
      body: entry.body || '',
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function downloadDotDiary(title: string, diary: DiaryData): void {
  downloadTextFile(
    slugifyFilename(title || diary.notebookName || 'diary', 'diary'),
    diaryToDotDiary(title, diary),
    'application/x-diary+json;charset=utf-8'
  );
}

