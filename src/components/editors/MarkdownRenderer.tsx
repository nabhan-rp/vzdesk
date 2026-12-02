import { Fragment, type ReactNode } from 'react';
import { parseInlineTokens, parseMarkdownBlocks } from '../../utils/markdownEngine';

interface MarkdownRendererProps {
  markdown: string;
  inverted?: boolean;
  compact?: boolean;
}

const BULLET_GLYPHS: Record<string, string> = {
  arrow: '→',
  square: '■',
  triangle: '▸',
  check: '✓',
  diamond: '◆',
};

function renderInline(text: string, inverted?: boolean, depth = 0): ReactNode {
  if (depth > 4) return text;
  const tokens = parseInlineTokens(text);
  return tokens.map((tok, i) => {
    if (tok.type === 'bold') {
      return (
        <strong
          key={i}
          className={inverted ? 'font-semibold text-white' : 'font-semibold text-slate-900 dark:text-white'}
        >
          {renderInline(tok.value, inverted, depth + 1)}
        </strong>
      );
    }
    if (tok.type === 'italic') {
      return <em key={i}>{renderInline(tok.value, inverted, depth + 1)}</em>;
    }
    if (tok.type === 'underline') {
      return <u key={i}>{renderInline(tok.value, inverted, depth + 1)}</u>;
    }
    if (tok.type === 'strike') {
      return (
        <del key={i} className="opacity-80">
          {renderInline(tok.value, inverted, depth + 1)}
        </del>
      );
    }
    if (tok.type === 'doubleStrike') {
      return (
        <span key={i} className="line-through decoration-double">
          {renderInline(tok.value, inverted, depth + 1)}
        </span>
      );
    }
    if (tok.type === 'sup') {
      return (
        <sup key={i} className="text-[0.74em] align-super leading-none">
          {renderInline(tok.value, inverted, depth + 1)}
        </sup>
      );
    }
    if (tok.type === 'sub') {
      return (
        <sub key={i} className="text-[0.74em] align-sub leading-none">
          {renderInline(tok.value, inverted, depth + 1)}
        </sub>
      );
    }
    if (tok.type === 'highlight') {
      return (
        <mark
          key={i}
          style={{ backgroundColor: tok.color }}
          className="px-1 rounded-xs text-slate-900"
        >
          {renderInline(tok.value, false, depth + 1)}
        </mark>
      );
    }
    if (tok.type === 'color') {
      return (
        <span key={i} style={{ color: tok.color }}>
          {renderInline(tok.value, inverted, depth + 1)}
        </span>
      );
    }
    if (tok.type === 'fontSize') {
      return (
        <span key={i} style={{ fontSize: `${tok.sizePt}pt`, lineHeight: 1.45 }}>
          {renderInline(tok.value, inverted, depth + 1)}
        </span>
      );
    }
    if (tok.type === 'fontFamily') {
      return (
        <span key={i} style={{ fontFamily: tok.font }}>
          {renderInline(tok.value, inverted, depth + 1)}
        </span>
      );
    }
    if (tok.type === 'latex') {
      return (
        <span
          key={i}
          className={`inline-block px-2 py-0.5 my-0.5 rounded-md font-mono text-[0.9em] border ${
            inverted
              ? 'bg-white/10 border-white/25 text-white'
              : 'bg-slate-100 dark:bg-[#1C202B] border-slate-200 dark:border-[#2A303E] text-slate-900 dark:text-slate-100'
          }`}
        >
          ∑ {tok.value}
        </span>
      );
    }
    if (tok.type === 'cite') {
      return (
        <span
          key={i}
          className={`inline-block px-1.5 py-0.5 rounded font-mono text-[0.82em] border ${
            inverted
              ? 'bg-blue-400/20 border-blue-300/30 text-blue-100'
              : 'bg-blue-50 dark:bg-blue-500/15 border-blue-200 dark:border-blue-500/30 text-blue-700 dark:text-blue-300'
          }`}
        >
          [{tok.key}]
        </span>
      );
    }
    if (tok.type === 'code') {
      return (
        <code
          key={i}
          className={`px-1.5 py-0.5 rounded font-mono text-[0.86em] ${
            inverted
              ? 'bg-white/15 text-blue-200'
              : 'bg-slate-100 dark:bg-[#1C202B] text-blue-700 dark:text-blue-300'
          }`}
        >
          {tok.value}
        </code>
      );
    }
    if (tok.type === 'link') {
      return (
        <a
          key={i}
          href={tok.href}
          target="_blank"
          rel="noopener noreferrer"
          className={
            inverted
              ? 'underline underline-offset-2 text-blue-300 hover:text-white'
              : 'underline underline-offset-2 text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300'
          }
        >
          {tok.label}
        </a>
      );
    }
    return <Fragment key={i}>{tok.value}</Fragment>;
  });
}

export function MarkdownRenderer({ markdown, inverted = false, compact = false }: MarkdownRendererProps) {
  const blocks = parseMarkdownBlocks(markdown || '');

  if (blocks.length === 0) {
    return (
      <p className={inverted ? 'text-white/60 text-sm' : 'text-slate-400 dark:text-slate-500 text-sm'}>
        Empty document...
      </p>
    );
  }

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-4'}>
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'heading': {
            const cls =
              block.level === 1
                ? compact
                  ? 'font-display text-2xl sm:text-3xl font-bold tracking-tight text-balance'
                  : 'font-display text-2xl sm:text-3xl font-bold tracking-tight pb-2 border-b border-slate-200 dark:border-[#232732] text-balance'
                : block.level === 2
                ? 'font-display text-xl font-semibold tracking-tight pt-2 text-balance'
                : 'font-display text-base font-semibold pt-1';
            const color = inverted ? 'text-white' : 'text-slate-900 dark:text-white';
            if (block.level === 1) return <h1 key={idx} className={`${cls} ${color}`}>{renderInline(block.text, inverted)}</h1>;
            if (block.level === 2) return <h2 key={idx} className={`${cls} ${color}`}>{renderInline(block.text, inverted)}</h2>;
            if (block.level === 3) return <h3 key={idx} className={`${cls} ${color}`}>{renderInline(block.text, inverted)}</h3>;
            return <h4 key={idx} className={`text-sm font-semibold ${color}`}>{renderInline(block.text, inverted)}</h4>;
          }
          case 'paragraph': {
            const alignStyle = block.align ? { textAlign: block.align } : undefined;
            const indentStyle = block.indent ? { paddingLeft: `${block.indent * 24}px` } : undefined;
            return (
              <p
                key={idx}
                style={alignStyle || indentStyle ? { ...alignStyle, ...indentStyle } : undefined}
                className={`leading-relaxed ${
                  compact ? 'text-sm sm:text-base' : 'text-[15px]'
                } ${inverted ? 'text-white/90' : 'text-slate-700 dark:text-slate-300'}`}
              >
                {renderInline(block.text, inverted)}
              </p>
            );
          }
          case 'blockquote':
            return (
              <blockquote
                key={idx}
                className={`px-4 py-3 rounded-lg text-sm leading-relaxed border ${
                  inverted
                    ? 'bg-white/10 border-white/20 text-white/90'
                    : 'bg-slate-50 dark:bg-[#191E28] border-slate-200 dark:border-[#2A303E] text-slate-700 dark:text-slate-300'
                }`}
              >
                {renderInline(block.text, inverted)}
              </blockquote>
            );
          case 'code':
            return (
              <pre
                key={idx}
                className={`p-3.5 rounded-lg overflow-x-auto font-mono text-xs leading-relaxed border ${
                  inverted
                    ? 'bg-black/30 border-white/15 text-slate-100'
                    : 'bg-slate-900 text-slate-100 border-slate-800'
                }`}
              >
                <code>{block.code}</code>
              </pre>
            );
          case 'ul': {
            const customGlyph = block.bulletStyle ? BULLET_GLYPHS[block.bulletStyle] : undefined;
            if (customGlyph) {
              return (
                <ul
                  key={idx}
                  className={`list-none pl-1 space-y-1.5 ${
                    compact ? 'text-sm sm:text-base' : 'text-[15px]'
                  } ${inverted ? 'text-white/90' : 'text-slate-700 dark:text-slate-300'}`}
                >
                  {block.items.map((item, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span aria-hidden="true" className="font-mono text-sky-600 dark:text-sky-400 shrink-0 select-none">
                        {customGlyph}
                      </span>
                      <span className="flex-1 min-w-0">{renderInline(item, inverted)}</span>
                    </li>
                  ))}
                </ul>
              );
            }
            return (
              <ul
                key={idx}
                className={`list-disc pl-5 space-y-1.5 ${
                  compact ? 'text-sm sm:text-base' : 'text-[15px]'
                } ${inverted ? 'text-white/90' : 'text-slate-700 dark:text-slate-300'}`}
              >
                {block.items.map((item, i) => (
                  <li key={i}>{renderInline(item, inverted)}</li>
                ))}
              </ul>
            );
          }
          case 'ol': {
            const listStyleType =
              block.numStyle === 'lower-alpha'
                ? 'lower-alpha'
                : block.numStyle === 'upper-alpha'
                ? 'upper-alpha'
                : block.numStyle === 'lower-roman'
                ? 'lower-roman'
                : block.numStyle === 'upper-roman'
                ? 'upper-roman'
                : 'decimal';
            return (
              <ol
                key={idx}
                style={{ listStyleType }}
                className={`pl-5 space-y-1.5 ${
                  compact ? 'text-sm sm:text-base' : 'text-[15px]'
                } ${inverted ? 'text-white/90' : 'text-slate-700 dark:text-slate-300'}`}
              >
                {block.items.map((item, i) => (
                  <li key={i}>{renderInline(item, inverted)}</li>
                ))}
              </ol>
            );
          }
          case 'table':
            return (
              <div key={idx} className="overflow-x-auto rounded-lg border border-slate-200 dark:border-[#232732]">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className={inverted ? 'bg-white/10' : 'bg-slate-50 dark:bg-[#191E28]'}>
                      {block.headers.map((header, hIdx) => (
                        <th
                          key={hIdx}
                          className={`px-3 py-2 font-semibold border-b ${
                            inverted
                              ? 'border-white/15 text-white'
                              : 'border-slate-200 dark:border-[#232732] text-slate-900 dark:text-white'
                          }`}
                        >
                          {renderInline(header, inverted)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className={
                          inverted
                            ? 'border-b border-white/10 last:border-b-0'
                            : 'border-b border-slate-100 dark:border-[#1E232D] last:border-b-0'
                        }
                      >
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={`px-3 py-2 ${
                              inverted ? 'text-white/90' : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {renderInline(cell, inverted)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case 'hr':
            return (
              <hr
                key={idx}
                className={inverted ? 'border-white/20' : 'border-slate-200 dark:border-[#232732]'}
              />
            );
          case 'rawHtmlBlock':
            return (
              <p
                key={idx}
                className={`text-xs font-mono ${inverted ? 'text-white/75' : 'text-slate-500 dark:text-slate-400'}`}
              >
                {block.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}
              </p>
            );
        }
      })}
    </div>
  );
}
