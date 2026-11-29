import { useEffect, useState } from 'react';
import { AlertTriangle, ShieldBan, X } from 'lucide-react';
import type { Language } from '../types/desk';

export interface BlockUserTarget {
  email: string;
  name?: string;
}

interface BlockConfirmModalProps {
  isOpen: boolean;
  lang: Language;
  target: BlockUserTarget | null;
  onConfirmBlock: (email: string, options?: { blockedName?: string; reason?: string }) => Promise<unknown>;
  onClose: () => void;
}

export function BlockConfirmModal({
  isOpen,
  lang,
  target,
  onConfirmBlock,
  onClose,
}: BlockConfirmModalProps) {
  const isId = lang === 'id';
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setReason('');
    setError(null);
  }, [isOpen, target?.email]);

  if (!isOpen || !target) return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onConfirmBlock(target.email, {
        blockedName: target.name,
        reason: reason.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : isId ? 'Gagal memblokir akun.' : 'Failed to block account.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print"
      data-testid="block-confirm-modal"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="block-confirm-title"
        className="w-full max-w-md rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldBan className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <h2
              id="block-confirm-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-white truncate"
            >
              {isId ? 'Blokir Akun Pengguna' : 'Block User Account'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close block confirmation"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="p-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] space-y-1">
            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {target.name || target.email}
            </div>
            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {target.email}
            </div>
          </div>

          <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            <p className="font-medium text-slate-800 dark:text-slate-200">
              {isId ? 'Dampak pemblokiran penuh:' : 'Full block effects:'}
            </p>
            <ul className="list-disc pl-4 space-y-1">
              <li>
                {isId
                  ? 'Semua berkas yang dibagikan akun ini akan disembunyikan dari daftar "Dibagikan ke Saya".'
                  : 'All files shared by this user will be hidden from your "Shared With Me" list.'}
              </li>
              <li>
                {isId
                  ? 'Pesan mereka di ruang VZ Chat akan otomatis disembunyikan untuk Anda.'
                  : 'Their messages in VZ Chat rooms will be hidden from your view.'}
              </li>
              <li>
                {isId
                  ? 'Akun ini ditolak saat mencoba membagikan berkas baru atau mengundang Anda ke Ember Bersama.'
                  : 'They will be rejected when attempting to share new documents or buckets with you.'}
              </li>
            </ul>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="block-reason-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {isId ? 'Catatan pribadi (opsional)' : 'Personal note (optional)'}
            </label>
            <input
              id="block-reason-input"
              type="text"
              maxLength={200}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={isId ? 'Contoh: Spam berkas berulang' : 'e.g. Repeated spam shares'}
              className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/40"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-[#232732]">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1A1F2A] transition-colors cursor-pointer"
            >
              {isId ? 'Batal' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={busy}
              data-testid="confirm-block-user-btn"
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              {busy ? (isId ? 'Memblokir...' : 'Blocking...') : isId ? 'Blokir Akun' : 'Block Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
