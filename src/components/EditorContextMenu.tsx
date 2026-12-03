import { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownZA,
  ArrowUpAZ,
  Bold,
  CheckSquare,
  Clipboard,
  ClipboardType,
  Columns2,
  Copy,
  Eraser,
  Grid3x3,
  HelpCircle,
  Italic,
  Printer,
  Rows2,
  Ruler,
  Scissors,
  Table2,
  Trash2,
  Underline,
} from 'lucide-react';
import type { DeskDocType, Language } from '../types/desk';
import {
  buildEditorContextMenuItems,
  type EditorContextIconKey,
  type EditorContextMenuItem,
  type EditorContextSnapshot,
} from '../utils/editorContextMenu';

export interface ActiveEditorContextMenuState {
  x: number;
  y: number;
  snapshot: EditorContextSnapshot;
  targetEl: HTMLElement | null;
  tableCellEl: HTMLTableCellElement | null;
}

interface EditorContextMenuProps {
  menu: ActiveEditorContextMenuState | null;
  lang: Language;
  appType: DeskDocType;
  onClose: () => void;
  onOpenPrintPreview?: () => void;
  onOpenAppHelp?: () => void;
  onNotify?: (message: string) => void;
}

// In-memory clipboard fallback for sandboxed iframes where navigator.clipboard.readText may be blocked
let fallbackClipboardBuffer = '';

function renderMenuIcon(icon: EditorContextIconKey, danger?: boolean) {
  const cls = `w-3.5 h-3.5 shrink-0 ${
    danger ? 'text-rose-500 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'
  }`;
  switch (icon) {
    case 'cut':
      return <Scissors className={cls} />;
    case 'copy':
      return <Copy className={cls} />;
    case 'paste':
      return <Clipboard className={cls} />;
    case 'paste_plain':
      return <ClipboardType className={cls} />;
    case 'select_all':
      return <CheckSquare className={cls} />;
    case 'bold':
      return <Bold className={cls} />;
    case 'italic':
      return <Italic className={cls} />;
    case 'underline':
      return <Underline className={cls} />;
    case 'clear_format':
    case 'eraser':
      return <Eraser className={cls} />;
    case 'table_add':
      return <Table2 className={cls} />;
    case 'row_add':
      return <Rows2 className={cls} />;
    case 'col_add':
      return <Columns2 className={cls} />;
    case 'row_delete':
    case 'col_delete':
    case 'table_delete':
      return <Trash2 className={cls} />;
    case 'border_all':
    case 'border_none':
      return <Grid3x3 className={cls} />;
    case 'sort_asc':
      return <ArrowUpAZ className={cls} />;
    case 'sort_desc':
      return <ArrowDownZA className={cls} />;
    case 'ruler':
      return <Ruler className={cls} />;
    case 'page_breaks':
    case 'printer':
      return <Printer className={cls} />;
    case 'help':
      return <HelpCircle className={cls} />;
  }
}

function getAppDisplayLabel(appType: DeskDocType): string {
  const map: Record<DeskDocType, string> = {
    docs: 'VZ Docs',
    sheets: 'VZ Sheets',
    presentations: 'VZ Presentations',
    forms: 'VZ Forms',
    diary: 'VZ Diary',
    press: 'VZ Press',
    flowcharts: 'VZ Flowcharts',
    draw: 'VZ Draw',
    craft: 'VZ Craft',
    design: 'VZ Design',
    motion: 'VZ Motion',
    math: 'VZ Math',
    ekonometrics: 'VZ Ekonometrics',
    metrics: 'VZ Metrics',
    chat: 'VZ Chat',
    groups: 'VZ Groups',
    contacts: 'VZ Contacts',
  };
  return map[appType] || 'VZ Desk';
}

function insertPlainTextIntoTarget(targetEl: HTMLElement | null, text: string): boolean {
  if (!targetEl) return false;
  if (targetEl instanceof HTMLInputElement || targetEl instanceof HTMLTextAreaElement) {
    targetEl.focus();
    const start = targetEl.selectionStart ?? targetEl.value.length;
    const end = targetEl.selectionEnd ?? targetEl.value.length;
    const nextValue = targetEl.value.slice(0, start) + text + targetEl.value.slice(end);
    const nativeSetter = Object.getOwnPropertyDescriptor(
      targetEl instanceof HTMLTextAreaElement
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype,
      'value'
    )?.set;
    if (nativeSetter) {
      nativeSetter.call(targetEl, nextValue);
    } else {
      targetEl.value = nextValue;
    }
    targetEl.dispatchEvent(new Event('input', { bubbles: true }));
    const caret = start + text.length;
    try {
      targetEl.setSelectionRange(caret, caret);
    } catch {
      // ignore non-selectable input types
    }
    return true;
  }
  const editableRoot = targetEl.closest('[contenteditable="true"]') as HTMLElement | null;
  if (editableRoot) {
    editableRoot.focus();
    document.execCommand('insertText', false, text);
    editableRoot.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }
  return false;
}

function readSelectedTextFromTarget(targetEl: HTMLElement | null, fallbackText: string): string {
  if (targetEl instanceof HTMLInputElement || targetEl instanceof HTMLTextAreaElement) {
    const start = targetEl.selectionStart ?? 0;
    const end = targetEl.selectionEnd ?? 0;
    if (end > start) {
      return targetEl.value.slice(start, end);
    }
    return targetEl.value;
  }
  const winSel = window.getSelection()?.toString() || '';
  if (winSel) return winSel;
  if (fallbackText) return fallbackText;
  const sheetCell = targetEl?.closest('[data-sheet-ref]') as HTMLElement | null;
  if (sheetCell) {
    const input = sheetCell.querySelector('input');
    if (input) return input.value;
    return (sheetCell.textContent || '').replace(/Hal \d+|Pg \d+/g, '').trim();
  }
  return '';
}

export function EditorContextMenu({
  menu,
  lang,
  appType,
  onClose,
  onOpenPrintPreview,
  onOpenAppHelp,
  onNotify,
}: EditorContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);

  const items = useMemo(() => {
    if (!menu) return [];
    return buildEditorContextMenuItems(menu.snapshot);
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleScroll = () => onClose();
    const handleBlur = () => onClose();

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('blur', handleBlur);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('blur', handleBlur);
    };
  }, [menu, onClose]);

  if (!menu || typeof document === 'undefined') return null;

  const estimatedWidth = 260;
  const dividerCount = items.filter((i) => i.dividerBefore).length;
  const estimatedHeight = Math.min(
    window.innerHeight - 20,
    items.length * 32 + dividerCount * 9 + 46
  );
  const clampedLeft = Math.max(
    8,
    Math.min(menu.x, window.innerWidth - estimatedWidth - 8)
  );
  const clampedTop = Math.max(
    8,
    Math.min(menu.y, window.innerHeight - estimatedHeight - 10)
  );

  const executeItem = async (item: EditorContextMenuItem) => {
    if (item.disabled) return;
    const { targetEl, tableCellEl, snapshot } = menu;
    onClose();

    // 1. Clipboard actions
    if (item.actionId === 'clipboard_copy' || item.actionId === 'clipboard_cut') {
      const text = readSelectedTextFromTarget(targetEl, snapshot.selectedText);
      if (text) {
        fallbackClipboardBuffer = text;
        try {
          await navigator.clipboard?.writeText(text);
        } catch {
          // fallback buffer already populated
        }
      }
      if (item.actionId === 'clipboard_cut') {
        if (appType === 'sheets' && !snapshot.isEditableTarget) {
          window.dispatchEvent(
            new CustomEvent('vz:sheets-context-action', {
              detail: { actionId: 'sheets_clear_content' },
            })
          );
        } else if (targetEl instanceof HTMLInputElement || targetEl instanceof HTMLTextAreaElement) {
          insertPlainTextIntoTarget(targetEl, '');
        } else {
          document.execCommand('delete');
        }
      }
      return;
    }

    if (item.actionId === 'clipboard_paste' || item.actionId === 'clipboard_paste_plain') {
      let clipText = fallbackClipboardBuffer;
      try {
        const read = await navigator.clipboard?.readText();
        if (typeof read === 'string' && read.length > 0) {
          clipText = read;
          fallbackClipboardBuffer = read;
        }
      } catch {
        // Use fallbackClipboardBuffer in restricted iframe environments
      }
      if (!clipText) {
        onNotify?.(
          lang === 'id'
            ? 'Clipboard kosong — gunakan Ctrl+V atau salin teks terlebih dahulu.'
            : 'Clipboard is empty — use Ctrl+V or copy text first.'
        );
        return;
      }
      if (appType === 'sheets' && !snapshot.isEditableTarget) {
        window.dispatchEvent(
          new CustomEvent('vz:sheets-context-action', {
            detail: { actionId: 'sheets_paste_text', payload: clipText },
          })
        );
      } else {
        insertPlainTextIntoTarget(targetEl, clipText);
      }
      return;
    }

    // 2. Select all
    if (item.actionId === 'select_all') {
      if (targetEl instanceof HTMLInputElement || targetEl instanceof HTMLTextAreaElement) {
        targetEl.focus();
        targetEl.select();
        return;
      }
      const editableRoot = targetEl?.closest('[contenteditable="true"]') as HTMLElement | null;
      if (editableRoot) {
        editableRoot.focus();
        const range = document.createRange();
        range.selectNodeContents(editableRoot);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        return;
      }
      document.execCommand('selectAll');
      return;
    }

    // 3. VZ Sheets specific actions
    if (item.actionId.startsWith('sheets_')) {
      window.dispatchEvent(
        new CustomEvent('vz:sheets-context-action', {
          detail: { actionId: item.actionId },
        })
      );
      return;
    }

    // 4. VZ Docs specific actions (formatting + table CRUD)
    if (item.actionId.startsWith('docs_')) {
      window.dispatchEvent(
        new CustomEvent('vz:docs-context-action', {
          detail: {
            actionId: item.actionId,
            tableCell: tableCellEl,
          },
        })
      );
      return;
    }

    // 5. Generic rich text actions for Diary / Press / Presentations
    if (item.actionId.startsWith('rich_')) {
      const editableRoot = targetEl?.closest('[contenteditable="true"]') as HTMLElement | null;
      if (editableRoot) {
        editableRoot.focus();
        if (item.actionId === 'rich_bold') document.execCommand('bold');
        if (item.actionId === 'rich_italic') document.execCommand('italic');
        if (item.actionId === 'rich_underline') document.execCommand('underline');
        if (item.actionId === 'rich_clear_format') document.execCommand('removeFormat');
        editableRoot.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return;
    }

    // 6. Print preview & App Help
    if (item.actionId === 'open_print_preview') {
      onOpenPrintPreview?.();
      return;
    }
    if (item.actionId === 'open_app_help') {
      onOpenAppHelp?.();
    }
  };

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={lang === 'id' ? `Menu Konteks ${getAppDisplayLabel(appType)}` : `${getAppDisplayLabel(appType)} Context Menu`}
      data-testid="vz-internal-context-menu"
      data-app-type={appType}
      onContextMenu={(e) => e.preventDefault()}
      style={{ top: `${clampedTop}px`, left: `${clampedLeft}px` }}
      className="fixed z-[160] w-[256px] max-h-[82vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-[#2A3142] bg-white/98 dark:bg-[#13161C]/98 shadow-2xl backdrop-blur-xs py-1.5 text-xs select-none no-print"
    >
      <div className="px-3 py-1 mb-0.5 flex items-center justify-between border-b border-slate-100 dark:border-[#232732]">
        <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
          {getAppDisplayLabel(appType)}
        </span>
        {menu.snapshot.sheetCellRef && (
          <span className="font-mono text-[10px] text-slate-400">
            {menu.snapshot.sheetCellRef}
          </span>
        )}
        {menu.snapshot.insideTable && appType === 'docs' && (
          <span className="font-mono text-[10px] text-slate-400">
            {lang === 'id' ? 'Tabel' : 'Table'}
          </span>
        )}
      </div>

      {items.map((item) => (
        <div key={item.id}>
          {item.dividerBefore && (
            <div className="my-1 h-px bg-slate-100 dark:bg-[#232732]" />
          )}
          <button
            type="button"
            role="menuitem"
            data-testid={`vz-ctx-item-${item.id}`}
            disabled={item.disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => void executeItem(item)}
            className={`w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left transition-colors ${
              item.disabled
                ? 'opacity-40 cursor-not-allowed text-slate-400 dark:text-slate-600'
                : item.danger
                ? 'text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer font-medium'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              {renderMenuIcon(item.icon, item.danger)}
              <span className="truncate">
                {lang === 'id' ? item.labelId : item.labelEn}
              </span>
            </span>
            {item.shortcut && (
              <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 shrink-0">
                {item.shortcut}
              </span>
            )}
          </button>
        </div>
      ))}
    </div>,
    document.body
  );
}
