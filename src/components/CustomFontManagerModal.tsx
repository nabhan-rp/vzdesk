import React from 'react';
import { FolderOpen, X } from 'lucide-react';
import type { Language, WorkspaceAssetItem } from '../types/desk';
import { WorkspaceAssetsFontsPanel } from './WorkspaceAssetsFontsPanel';

interface CustomFontManagerModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
  initialSubTab?: 'assets' | 'fonts';
  onSelectAsset?: (asset: WorkspaceAssetItem) => void;
  onSelectFont?: (fontFamilyName: string) => void;
  onOpenRecycleBin?: () => void;
}

export const CustomFontManagerModal: React.FC<CustomFontManagerModalProps> = ({
  open,
  onClose,
  lang,
  initialSubTab = 'fonts',
  onSelectAsset,
  onSelectFont,
  onOpenRecycleBin,
}) => {
  if (!open) return null;

  return (
    <div
      data-testid="assets-fonts-manager-modal"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[90dvh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <FolderOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                {lang === 'id'
                  ? 'Pustaka Aset Gambar & Font Kustom Bersama (/assets & /fonts)'
                  : 'Shared Image Assets & Custom Fonts Library (/assets & /fonts)'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'id'
                  ? 'Gunakan ulang aset & font di seluruh 17 aplikasi VZ Desk dengan validasi hash SHA-256 dan proteksi Recycle Bin.'
                  : 'Reuse assets & fonts across all 17 VZ Desk apps with SHA-256 deduplication and Recycle Bin protection.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengelola aset dan font"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          <WorkspaceAssetsFontsPanel
            lang={lang}
            initialSubTab={initialSubTab}
            onSelectAsset={
              onSelectAsset
                ? (asset) => {
                    onSelectAsset(asset);
                    onClose();
                  }
                : undefined
            }
            onSelectFont={
              onSelectFont
                ? (font) => {
                    onSelectFont(font);
                    onClose();
                  }
                : undefined
            }
            onOpenRecycleBin={
              onOpenRecycleBin
                ? () => {
                    onClose();
                    onOpenRecycleBin();
                  }
                : undefined
            }
          />
        </div>
      </div>
    </div>
  );
};
