import type { DeskDocType } from '../types/desk';

export type EditorContextIconKey =
  | 'cut'
  | 'copy'
  | 'paste'
  | 'paste_plain'
  | 'select_all'
  | 'bold'
  | 'italic'
  | 'underline'
  | 'clear_format'
  | 'table_add'
  | 'row_add'
  | 'col_add'
  | 'row_delete'
  | 'col_delete'
  | 'table_delete'
  | 'eraser'
  | 'border_all'
  | 'border_none'
  | 'sort_asc'
  | 'sort_desc'
  | 'ruler'
  | 'page_breaks'
  | 'printer'
  | 'help';

export interface EditorContextMenuItem {
  id: string;
  actionId: string;
  labelId: string;
  labelEn: string;
  shortcut?: string;
  icon: EditorContextIconKey;
  danger?: boolean;
  disabled?: boolean;
  dividerBefore?: boolean;
}

export interface EditorContextSnapshot {
  appType: DeskDocType;
  hasSelection: boolean;
  selectedText: string;
  isEditableTarget: boolean;
  insideTable: boolean;
  sheetCellRef?: string | null;
  targetTagName?: string;
}

export const ALL_17_DESK_APP_TYPES: readonly DeskDocType[] = [
  'docs',
  'sheets',
  'presentations',
  'forms',
  'diary',
  'press',
  'flowcharts',
  'draw',
  'craft',
  'design',
  'motion',
  'math',
  'ekonometrics',
  'metrics',
  'chat',
  'groups',
  'contacts',
] as const;

/**
 * Pure builder for the internal VZ Desk right-click context menu across all 17 apps.
 * Replaces native browser menus (Reload / Inspect / Browser Paste) with app-aware tools.
 */
export function buildEditorContextMenuItems(
  snapshot: EditorContextSnapshot
): EditorContextMenuItem[] {
  const { appType, hasSelection, isEditableTarget, insideTable, sheetCellRef } = snapshot;

  const items: EditorContextMenuItem[] = [
    {
      id: 'cut',
      actionId: 'clipboard_cut',
      labelId: 'Potong',
      labelEn: 'Cut',
      shortcut: 'Ctrl+X',
      icon: 'cut',
      disabled: !isEditableTarget && appType !== 'sheets',
    },
    {
      id: 'copy',
      actionId: 'clipboard_copy',
      labelId: 'Salin',
      labelEn: 'Copy',
      shortcut: 'Ctrl+C',
      icon: 'copy',
      disabled: !hasSelection && appType !== 'sheets',
    },
    {
      id: 'paste',
      actionId: 'clipboard_paste',
      labelId: 'Tempel',
      labelEn: 'Paste',
      shortcut: 'Ctrl+V',
      icon: 'paste',
      disabled: !isEditableTarget && appType !== 'sheets',
    },
    {
      id: 'paste_plain',
      actionId: 'clipboard_paste_plain',
      labelId: 'Tempel Teks Biasa',
      labelEn: 'Paste Plain Text',
      shortcut: 'Ctrl+Shift+V',
      icon: 'paste_plain',
      disabled: !isEditableTarget && appType !== 'sheets',
    },
  ];

  switch (appType) {
    case 'docs': {
      items.push(
        {
          id: 'docs_bold',
          actionId: 'docs_bold',
          labelId: 'Tebal (Bold)',
          labelEn: 'Bold',
          shortcut: 'Ctrl+B',
          icon: 'bold',
          dividerBefore: true,
        },
        {
          id: 'docs_italic',
          actionId: 'docs_italic',
          labelId: 'Miring (Italic)',
          labelEn: 'Italic',
          shortcut: 'Ctrl+I',
          icon: 'italic',
        },
        {
          id: 'docs_underline',
          actionId: 'docs_underline',
          labelId: 'Garis Bawah',
          labelEn: 'Underline',
          shortcut: 'Ctrl+U',
          icon: 'underline',
        },
        {
          id: 'docs_clear_format',
          actionId: 'docs_clear_format',
          labelId: 'Bersihkan Format',
          labelEn: 'Clear Formatting',
          icon: 'clear_format',
        }
      );

      if (insideTable) {
        items.push(
          {
            id: 'docs_add_row',
            actionId: 'docs_add_row',
            labelId: 'Tambah Baris Tabel',
            labelEn: 'Insert Table Row',
            icon: 'row_add',
            dividerBefore: true,
          },
          {
            id: 'docs_add_col',
            actionId: 'docs_add_col',
            labelId: 'Tambah Kolom Tabel',
            labelEn: 'Insert Table Column',
            icon: 'col_add',
          },
          {
            id: 'docs_delete_row',
            actionId: 'docs_delete_row',
            labelId: 'Hapus Baris Tabel',
            labelEn: 'Delete Table Row',
            icon: 'row_delete',
            danger: true,
          },
          {
            id: 'docs_delete_col',
            actionId: 'docs_delete_col',
            labelId: 'Hapus Kolom Tabel',
            labelEn: 'Delete Table Column',
            icon: 'col_delete',
            danger: true,
          },
          {
            id: 'docs_delete_table',
            actionId: 'docs_delete_table',
            labelId: 'Hapus Seluruh Tabel',
            labelEn: 'Delete Entire Table',
            icon: 'table_delete',
            danger: true,
          }
        );
      } else {
        items.push({
          id: 'docs_insert_table',
          actionId: 'docs_insert_table',
          labelId: 'Sisipkan Tabel (3×3)',
          labelEn: 'Insert Table (3×3)',
          icon: 'table_add',
          dividerBefore: true,
        });
      }

      items.push(
        {
          id: 'select_all',
          actionId: 'select_all',
          labelId: 'Pilih Semua',
          labelEn: 'Select All',
          shortcut: 'Ctrl+A',
          icon: 'select_all',
          dividerBefore: true,
        },
        {
          id: 'print_preview',
          actionId: 'open_print_preview',
          labelId: 'Pratinjau Cetak / PDF',
          labelEn: 'Print / PDF Preview',
          icon: 'printer',
        }
      );
      break;
    }

    case 'sheets': {
      const refSuffix = sheetCellRef ? ` (${sheetCellRef})` : '';
      items.push(
        {
          id: 'sheets_add_row',
          actionId: 'sheets_add_row',
          labelId: 'Tambah Baris Baru',
          labelEn: 'Insert Row',
          icon: 'row_add',
          dividerBefore: true,
        },
        {
          id: 'sheets_add_col',
          actionId: 'sheets_add_col',
          labelId: 'Tambah Kolom Baru',
          labelEn: 'Insert Column',
          icon: 'col_add',
        },
        {
          id: 'sheets_delete_rows',
          actionId: 'sheets_delete_rows',
          labelId: `Hapus Baris Terpilih${refSuffix}`,
          labelEn: `Delete Selected Row(s)${refSuffix}`,
          icon: 'row_delete',
          danger: true,
        },
        {
          id: 'sheets_delete_cols',
          actionId: 'sheets_delete_cols',
          labelId: `Hapus Kolom Terpilih${refSuffix}`,
          labelEn: `Delete Selected Column(s)${refSuffix}`,
          icon: 'col_delete',
          danger: true,
        },
        {
          id: 'sheets_clear_content',
          actionId: 'sheets_clear_content',
          labelId: 'Kosongkan Isi Sel',
          labelEn: 'Clear Cell Content',
          shortcut: 'Del',
          icon: 'eraser',
          dividerBefore: true,
        },
        {
          id: 'sheets_clear_both',
          actionId: 'sheets_clear_both',
          labelId: 'Bersihkan Isi & Format Sel',
          labelEn: 'Clear Content & Formatting',
          icon: 'clear_format',
        },
        {
          id: 'sheets_reset_table',
          actionId: 'sheets_reset_table',
          labelId: 'Hapus / Reset Seluruh Tabel',
          labelEn: 'Delete / Reset Entire Table',
          icon: 'table_delete',
          danger: true,
        },
        {
          id: 'sheets_toggle_bold',
          actionId: 'sheets_toggle_bold',
          labelId: 'Tebal (Bold)',
          labelEn: 'Toggle Bold',
          shortcut: 'Ctrl+B',
          icon: 'bold',
          dividerBefore: true,
        },
        {
          id: 'sheets_border_all',
          actionId: 'sheets_border_all',
          labelId: 'Beri Garis Tepi Semua',
          labelEn: 'Apply All Borders',
          icon: 'border_all',
        },
        {
          id: 'sheets_border_none',
          actionId: 'sheets_border_none',
          labelId: 'Hapus Garis Tepi',
          labelEn: 'Clear Borders',
          icon: 'border_none',
        },
        {
          id: 'sheets_sort_asc',
          actionId: 'sheets_sort_asc',
          labelId: 'Urutkan Kolom A → Z',
          labelEn: 'Sort Column A → Z',
          icon: 'sort_asc',
          dividerBefore: true,
        },
        {
          id: 'sheets_sort_desc',
          actionId: 'sheets_sort_desc',
          labelId: 'Urutkan Kolom Z → A',
          labelEn: 'Sort Column Z → A',
          icon: 'sort_desc',
        },
        {
          id: 'sheets_toggle_pagebreaks',
          actionId: 'sheets_toggle_pagebreaks',
          labelId: 'Tampilkan/Sembunyikan Garis Batas Cetak',
          labelEn: 'Toggle Print Page Breaks',
          icon: 'page_breaks',
          dividerBefore: true,
        },
        {
          id: 'sheets_toggle_ruler',
          actionId: 'sheets_toggle_ruler',
          labelId: 'Tampilkan/Sembunyikan Mistar',
          labelEn: 'Toggle Ruler',
          icon: 'ruler',
        },
        {
          id: 'sheets_select_all',
          actionId: 'sheets_select_all',
          labelId: 'Pilih Semua Sel Tabel',
          labelEn: 'Select All Table Cells',
          shortcut: 'Ctrl+A',
          icon: 'select_all',
          dividerBefore: true,
        },
        {
          id: 'sheets_print_preview',
          actionId: 'sheets_print_preview',
          labelId: 'Pratinjau Cetak / PDF',
          labelEn: 'Print / PDF Preview',
          icon: 'printer',
        }
      );
      break;
    }

    case 'diary':
    case 'press':
    case 'presentations': {
      items.push(
        {
          id: 'rich_bold',
          actionId: 'rich_bold',
          labelId: 'Tebal (Bold)',
          labelEn: 'Bold',
          shortcut: 'Ctrl+B',
          icon: 'bold',
          dividerBefore: true,
          disabled: !isEditableTarget,
        },
        {
          id: 'rich_italic',
          actionId: 'rich_italic',
          labelId: 'Miring (Italic)',
          labelEn: 'Italic',
          shortcut: 'Ctrl+I',
          icon: 'italic',
          disabled: !isEditableTarget,
        },
        {
          id: 'rich_underline',
          actionId: 'rich_underline',
          labelId: 'Garis Bawah',
          labelEn: 'Underline',
          shortcut: 'Ctrl+U',
          icon: 'underline',
          disabled: !isEditableTarget,
        },
        {
          id: 'rich_clear_format',
          actionId: 'rich_clear_format',
          labelId: 'Bersihkan Format',
          labelEn: 'Clear Formatting',
          icon: 'clear_format',
          disabled: !isEditableTarget,
        },
        {
          id: 'select_all',
          actionId: 'select_all',
          labelId: 'Pilih Semua',
          labelEn: 'Select All',
          shortcut: 'Ctrl+A',
          icon: 'select_all',
          dividerBefore: true,
        },
        {
          id: 'print_preview',
          actionId: 'open_print_preview',
          labelId: 'Pratinjau Cetak / PDF',
          labelEn: 'Print / PDF Preview',
          icon: 'printer',
        },
        {
          id: 'app_help',
          actionId: 'open_app_help',
          labelId: 'Panduan Aplikasi',
          labelEn: 'App Guide',
          icon: 'help',
        }
      );
      break;
    }

    case 'forms':
    case 'flowcharts':
    case 'draw':
    case 'craft':
    case 'design':
    case 'motion':
    case 'math':
    case 'ekonometrics':
    case 'metrics':
    case 'chat':
    case 'groups':
    case 'contacts': {
      items.push(
        {
          id: 'select_all',
          actionId: 'select_all',
          labelId: 'Pilih Semua',
          labelEn: 'Select All',
          shortcut: 'Ctrl+A',
          icon: 'select_all',
          dividerBefore: true,
        },
        {
          id: 'print_preview',
          actionId: 'open_print_preview',
          labelId: 'Pratinjau Cetak / PDF',
          labelEn: 'Print / PDF Preview',
          icon: 'printer',
        },
        {
          id: 'app_help',
          actionId: 'open_app_help',
          labelId: 'Panduan Aplikasi',
          labelEn: 'App Guide',
          icon: 'help',
        }
      );
      break;
    }
  }

  return items;
}
