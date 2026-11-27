import React, { useEffect, useState } from 'react';
import { Type, Upload, Trash2, X, CheckCircle2 } from 'lucide-react';
import type { Language, UserCustomFont } from '../types/desk';
import {
  addUserCustomFontFile,
  deleteUserCustomFont,
  loadUserCustomFonts,
  MAX_CUSTOM_FONTS_PER_USER,
} from '../utils/customFonts';
import { formatStorageBytes } from '../utils/storageMeter';

interface CustomFontManagerModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
}

export const CustomFontManagerModal: React.FC<CustomFontManagerModalProps> = ({
  open,
  onClose,
  lang,
}) => {
  const [fonts, setFonts] = useState<UserCustomFont[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setFonts(loadUserCustomFonts());
      setError(null);
      setSuccess(null);
    }
  }, [open]);

  if (!open) return null;

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setSuccess(null);
    try {
      const added = await addUserCustomFontFile(file);
      setFonts(loadUserCustomFonts());
      setSuccess(
        lang === 'id'
          ? `Font "${added.familyName}" berhasil dipasang dan tersedia di seluruh 17 aplikasi VZ Desk.`
          : `Font "${added.familyName}" installed and available across all 17 VZ Desk apps.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunggah berkas font.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <Type className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {lang === 'id' ? 'Folder Font Kustom Bersama' : 'Shared Custom Fonts Folder'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'id'
                  ? `Unggah .woff2, .ttf, atau .otf (maks 1,5 MB) untuk dipakai di semua 17 aplikasi.`
                  : `Upload .woff2, .ttf, or .otf (max 1.5 MB) to use across all 17 apps.`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengelola font"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <label className="flex flex-col items-center justify-center gap-2 p-5 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 cursor-pointer bg-slate-50/70 dark:bg-slate-800/40 transition-colors">
            <Upload className="w-5 h-5 text-blue-600" />
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              {lang === 'id'
                ? 'Pilih berkas font (.woff2 / .ttf / .otf)'
                : 'Choose font file (.woff2 / .ttf / .otf)'}
            </span>
            <span className="text-[11px] text-slate-400">
              {fonts.length}/{MAX_CUSTOM_FONTS_PER_USER} slot terpakai
            </span>
            <input
              type="file"
              accept=".woff2,.ttf,.otf"
              onChange={handleUpload}
              className="hidden"
            />
          </label>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
          {success && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          <div className="space-y-2 max-h-60 overflow-y-auto">
            {fonts.length === 0 ? (
              <p className="text-center text-xs text-slate-400 py-6">
                {lang === 'id'
                  ? 'Belum ada font kustom terpasang. Font bawaan (Inter, Georgia, JetBrains Mono, Times New Roman, Arial) selalu aktif.'
                  : 'No custom fonts installed yet. Built-in fonts are always active.'}
              </p>
            ) : (
              fonts.map((font) => (
                <div
                  key={font.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40"
                >
                  <div className="min-w-0">
                    <div
                      className="text-sm font-semibold text-slate-900 dark:text-white truncate"
                      style={{ fontFamily: `'${font.familyName}', sans-serif` }}
                    >
                      {font.familyName} — Contoh Teks 123
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {font.fileName} · .{font.format} · {formatStorageBytes(font.sizeBytes)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFonts(deleteUserCustomFont(font.id))}
                    aria-label={`Hapus font ${font.familyName}`}
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
