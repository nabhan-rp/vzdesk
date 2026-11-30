import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  Crown,
  Loader2,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type {
  AuthUser,
  ContactEntry,
  DeskDocument,
  Language,
  TransferOwnershipPayload,
} from '../types/desk';
import {
  normalizeOwnerEmail,
  validateOwnershipTransfer,
} from '../utils/ownershipAndTags';

interface TransferOwnershipPanelProps {
  doc: DeskDocument;
  lang: Language;
  currentUser: AuthUser | null;
  isAdmin?: boolean;
  contacts?: ContactEntry[];
  onTransferOwnership: (
    docId: string,
    payload: TransferOwnershipPayload
  ) => Promise<DeskDocument>;
  onTransferred?: (updatedDoc: DeskDocument) => void;
}

export function TransferOwnershipPanel({
  doc,
  lang,
  currentUser,
  isAdmin = false,
  contacts = [],
  onTransferOwnership,
  onTransferred,
}: TransferOwnershipPanelProps) {
  const isId = lang === 'id';
  const [expanded, setExpanded] = useState(false);
  const [targetEmail, setTargetEmail] = useState('');
  const [targetName, setTargetName] = useState('');
  const [keepAsEditor, setKeepAsEditor] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const callerEmail = normalizeOwnerEmail(currentUser?.email);
  const ownerEmail = normalizeOwnerEmail(doc.ownerEmail);
  const isCurrentOwner =
    Boolean(isAdmin) ||
    (Boolean(currentUser?.sub) && Boolean(doc.ownerSub) && currentUser?.sub === doc.ownerSub) ||
    (Boolean(callerEmail) && Boolean(ownerEmail) && callerEmail === ownerEmail);

  const quickCandidates = useMemo(() => {
    const seen = new Set<string>([ownerEmail]);
    const list: { email: string; name: string; source: 'collaborator' | 'contact' }[] = [];

    for (const grant of doc.sharing.allowedEmails || []) {
      const em = normalizeOwnerEmail(grant.email);
      if (!em || seen.has(em)) continue;
      seen.add(em);
      const matchedContact = contacts.find((c) => normalizeOwnerEmail(c.ssoEmail) === em);
      list.push({
        email: em,
        name: matchedContact?.name || em.split('@')[0] || em,
        source: 'collaborator',
      });
    }

    for (const contact of contacts) {
      const em = normalizeOwnerEmail(contact.ssoEmail);
      if (!em || seen.has(em)) continue;
      seen.add(em);
      list.push({
        email: em,
        name: contact.name || em.split('@')[0] || em,
        source: 'contact',
      });
      if (list.length >= 8) break;
    }

    return list.slice(0, 8);
  }, [contacts, doc.sharing.allowedEmails, ownerEmail]);

  const handleRequestConfirm = () => {
    setError(null);
    setSuccessMsg(null);
    const check = validateOwnershipTransfer({
      doc,
      callerEmail: currentUser?.email,
      callerSub: currentUser?.sub,
      isAdmin,
      targetEmail,
    });
    if (!check.ok) {
      setError(isId ? check.errorId : check.errorEn);
      setConfirming(false);
      return;
    }
    setTargetEmail(check.normalizedTarget);
    setConfirming(true);
  };

  const handleConfirmTransfer = async () => {
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const updated = await onTransferOwnership(doc.id, {
        targetEmail: normalizeOwnerEmail(targetEmail),
        targetName: targetName.trim() || undefined,
        keepPreviousOwnerAsEditor: keepAsEditor,
      });
      setConfirming(false);
      setTargetEmail('');
      setTargetName('');
      setSuccessMsg(
        isId
          ? `Kepemilikan berhasil ditransfer ke ${updated.ownerName} (${updated.ownerEmail}).`
          : `Ownership successfully transferred to ${updated.ownerName} (${updated.ownerEmail}).`
      );
      onTransferred?.(updated);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isId
          ? 'Gagal mentransfer kepemilikan berkas.'
          : 'Failed to transfer file ownership.'
      );
      setConfirming(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      data-testid="transfer-ownership-panel"
      className="rounded-xl border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/15 p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Crown className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <span>{isId ? 'Kepemilikan Berkas & Transfer' : 'File Ownership & Transfer'}</span>
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
              {isId ? 'Pemilik saat ini:' : 'Current owner:'}{' '}
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {doc.ownerName}
              </span>{' '}
              <span className="font-mono text-[10px]">({doc.ownerEmail || 'SSO'})</span>
            </p>
          </div>
        </div>

        {isCurrentOwner ? (
          <button
            type="button"
            data-testid="transfer-ownership-toggle-btn"
            onClick={() => {
              setExpanded((prev) => !prev);
              setError(null);
              setConfirming(false);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-amber-300 dark:border-amber-800 bg-white dark:bg-[#13161C] text-amber-800 dark:text-amber-300 hover:bg-amber-100/70 dark:hover:bg-amber-900/30 transition-colors cursor-pointer"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>
              {expanded
                ? isId
                  ? 'Tutup Panel Transfer'
                  : 'Hide Transfer Panel'
                : isId
                ? 'Transfer Kepemilikan'
                : 'Transfer Ownership'}
            </span>
          </button>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5" />
            {isId ? 'Khusus pemilik' : 'Owner only'}
          </span>
        )}
      </div>

      {successMsg && (
        <div
          data-testid="transfer-ownership-success"
          className="flex items-start gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200"
        >
          <Check className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {error && (
        <div
          data-testid="transfer-ownership-error"
          className="flex items-start gap-2 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {expanded && isCurrentOwner && (
        <div className="pt-2 border-t border-amber-200/70 dark:border-amber-900/40 space-y-3">
          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            {isId
              ? 'Pindahkan hak pemilik penuh (seperti Google Drive) ke akun SSO VZ Desk lain. Pemilik baru dapat mengatur berbagi, publikasi, penghapusan, maupun transfer lanjutan.'
              : 'Transfer full ownership (just like Google Drive) to another VZ Desk SSO account. The new owner gains full sharing, publishing, deletion, and transfer control.'}
          </p>

          {quickCandidates.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {isId ? 'Pilih cepat kolaborator / VZ Contacts' : 'Quick-pick collaborators / VZ Contacts'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {quickCandidates.map((cand) => {
                  const selected = normalizeOwnerEmail(targetEmail) === cand.email;
                  return (
                    <button
                      key={cand.email}
                      type="button"
                      onClick={() => {
                        setTargetEmail(cand.email);
                        setTargetName(cand.name);
                        setConfirming(false);
                        setError(null);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-[#232732] hover:border-amber-400'
                      }`}
                    >
                      <UserCheck className="w-3 h-3" />
                      <span className="truncate max-w-[180px]">{cand.email}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                {isId ? 'Email SSO Pemilik Baru *' : 'New Owner SSO Email *'}
              </label>
              <input
                type="email"
                data-testid="transfer-owner-email-input"
                value={targetEmail}
                onChange={(e) => {
                  setTargetEmail(e.target.value);
                  setConfirming(false);
                  setError(null);
                }}
                placeholder="rekan@vz.gay"
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-[#2A3040] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                {isId ? 'Nama Tampilan Penerima (opsional)' : 'Recipient Display Name (optional)'}
              </label>
              <input
                type="text"
                data-testid="transfer-owner-name-input"
                value={targetName}
                onChange={(e) => setTargetName(e.target.value)}
                placeholder={isId ? 'Mis. Tim Riset VZ' : 'e.g. VZ Research Team'}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-[#2A3040] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              data-testid="transfer-keep-editor-checkbox"
              checked={keepAsEditor}
              onChange={(e) => setKeepAsEditor(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 text-amber-600 focus:ring-amber-500"
            />
            <span>
              {isId
                ? 'Pertahankan saya sebagai Editor setelah transfer (disarankan, seperti Google Drive)'
                : 'Keep me as an Editor after transfer (recommended, like Google Drive)'}
            </span>
          </label>

          {!confirming ? (
            <div className="flex justify-end">
              <button
                type="button"
                data-testid="transfer-owner-request-btn"
                disabled={!targetEmail.trim() || submitting}
                onClick={handleRequestConfirm}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white transition-colors cursor-pointer"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>{isId ? 'Lanjut Konfirmasi Transfer' : 'Continue to Confirmation'}</span>
              </button>
            </div>
          ) : (
            <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-100/70 dark:bg-amber-950/50 p-3 space-y-2.5">
              <div className="flex items-start gap-2 text-xs text-amber-950 dark:text-amber-100">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div>
                  <div className="font-semibold">
                    {isId ? 'Konfirmasi Transfer Kepemilikan' : 'Confirm Ownership Transfer'}
                  </div>
                  <p className="text-[11px] opacity-90 mt-0.5">
                    {isId
                      ? `Jadikan ${targetEmail} sebagai pemilik baru "${doc.title}"? ${
                          keepAsEditor
                            ? 'Anda akan tetap memiliki akses sebagai Editor.'
                            : 'Anda tidak lagi memiliki akses pemilik atau editor langsung.'
                        }`
                      : `Make ${targetEmail} the new owner of "${doc.title}"? ${
                          keepAsEditor
                            ? 'You will remain an Editor on this file.'
                            : 'You will no longer have direct owner or editor access.'
                        }`}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setConfirming(false)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {isId ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="button"
                  data-testid="transfer-owner-confirm-btn"
                  disabled={submitting}
                  onClick={() => void handleConfirmTransfer()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Crown className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {submitting
                      ? isId
                        ? 'Mentransfer...'
                        : 'Transferring...'
                      : isId
                      ? 'Ya, Jadikan Pemilik Baru'
                      : 'Yes, Transfer Ownership'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
