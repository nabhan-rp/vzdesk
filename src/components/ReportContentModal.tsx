import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Flag, ShieldBan, X } from 'lucide-react';
import type {
  AbuseReportCategory,
  AbuseReportRecord,
  AbuseReportTargetType,
  AuthUser,
  Language,
} from '../types/desk';

export interface ReportContentTarget {
  targetType: AbuseReportTargetType;
  targetDocId?: string;
  targetDocTitle?: string;
  targetItemId?: string;
  targetSnippet?: string;
  targetUrl?: string;
  reportedEmail?: string;
  reportedName?: string;
}

interface ReportContentModalProps {
  isOpen: boolean;
  lang: Language;
  target: ReportContentTarget | null;
  authUser?: AuthUser | null;
  bearerToken?: string | null;
  getAuth0AccessToken?: () => Promise<string | null>;
  canAlsoBlock?: boolean;
  onBlockUser?: (email: string, options?: { blockedName?: string; reason?: string }) => Promise<unknown>;
  onReported?: (report: AbuseReportRecord, blockedAlso: boolean) => void;
  onClose: () => void;
}

const REPORT_CATEGORIES: Array<{
  value: AbuseReportCategory;
  labelId: string;
  labelEn: string;
  descId: string;
  descEn: string;
}> = [
  {
    value: 'li_phishing_spam',
    labelId: 'Spam, Phishing, atau Penipuan',
    labelEn: 'Spam, Phishing, or Scam',
    descId: 'Tautan berbahaya, penipuan, atau pesan sampah berulang.',
    descEn: 'Malicious links, impersonation, or unsolicited spam.',
  },
  {
    value: 'gay_rights',
    labelId: 'Pelecehan, Ancaman, atau Ujaran Kebencian',
    labelEn: 'Harassment, Threats, or Hate Speech',
    descId: 'Intimidasi, doxxing, perundungan, atau ujaran kebencian.',
    descEn: 'Intimidation, doxxing, bullying, or hateful attacks.',
  },
  {
    value: 'dmca_copyright',
    labelId: 'Pelanggaran Hak Cipta (DMCA)',
    labelEn: 'Copyright Infringement (DMCA)',
    descId: 'Penggunaan konten berhak cipta tanpa izin.',
    descEn: 'Unauthorized use of copyrighted material.',
  },
  {
    value: 'uu_pdp_privacy',
    labelId: 'Pelanggaran Privasi / Data Pribadi (UU PDP)',
    labelEn: 'Privacy / Personal Data Violation',
    descId: 'Penyebaran informasi pribadi sensitif tanpa persetujuan.',
    descEn: 'Unconsented exposure of private or personal data.',
  },
  {
    value: 'other',
    labelId: 'Pelanggaran Lainnya',
    labelEn: 'Other Violation',
    descId: 'Pelanggaran ketentuan layanan VZ Desk lainnya.',
    descEn: 'Other breach of VZ Desk terms of service.',
  },
];

export function ReportContentModal({
  isOpen,
  lang,
  target,
  authUser,
  bearerToken,
  getAuth0AccessToken,
  canAlsoBlock = false,
  onBlockUser,
  onReported,
  onClose,
}: ReportContentModalProps) {
  const isId = lang === 'id';
  const [category, setCategory] = useState<AbuseReportCategory>('li_phishing_spam');
  const [reporterName, setReporterName] = useState('');
  const [reporterEmail, setReporterEmail] = useState('');
  const [details, setDetails] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedTicket, setSubmittedTicket] = useState<AbuseReportRecord | null>(null);
  const [blockedOnSubmit, setBlockedOnSubmit] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setCategory('li_phishing_spam');
    setReporterName(authUser?.name || '');
    setReporterEmail(authUser?.email || '');
    setDetails('');
    setAlsoBlock(false);
    setError(null);
    setSubmittedTicket(null);
    setBlockedOnSubmit(false);
  }, [isOpen, authUser?.email, authUser?.name, target?.targetDocId, target?.targetItemId]);

  if (!isOpen || !target) return null;

  const canOfferBlock = Boolean(
    canAlsoBlock &&
      onBlockUser &&
      authUser &&
      target.reportedEmail &&
      target.reportedEmail.toLowerCase() !== authUser.email.toLowerCase() &&
      !target.reportedEmail.toLowerCase().endsWith('@chat.vz.gay') &&
      target.reportedEmail.toLowerCase() !== 'published@vz.gay'
  );

  const targetTypeLabel =
    target.targetType === 'chat_message'
      ? isId
        ? 'Pesan VZ Chat'
        : 'VZ Chat Message'
      : target.targetType === 'public_comment'
      ? isId
        ? 'Komentar Tautan Rahasia'
        : 'Secret Link Comment'
      : target.targetType === 'user'
      ? isId
        ? 'Akun Pengguna'
        : 'User Account'
      : isId
      ? 'Dokumen / Publikasi'
      : 'Document / Publication';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = reporterEmail.trim();
    const cleanDetails = details.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError(
        isId
          ? 'Masukkan alamat email yang valid agar tim moderasi dapat mengirim konfirmasi tiket.'
          : 'Please enter a valid email address so moderation can send ticket confirmation.'
      );
      return;
    }
    if (cleanDetails.length < 15) {
      setError(
        isId
          ? 'Mohon jelaskan laporan minimal 15 karakter agar tim moderasi dapat menindaklanjuti.'
          : 'Please provide at least 15 characters describing the issue.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const token = bearerToken || (getAuth0AccessToken ? await getAuth0AccessToken() : null);
      if (token) headers.Authorization = `Bearer ${token}`;

      const fallbackUrl =
        target.targetUrl ||
        (typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.href)
          ? window.location.href
          : undefined);

      const res = await fetch('/api/legal/abuse-report', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          category,
          reporterName: reporterName.trim() || undefined,
          reporterEmail: cleanEmail,
          details: cleanDetails,
          targetUrl: fallbackUrl,
          targetType: target.targetType,
          targetDocId: target.targetDocId,
          targetDocTitle: target.targetDocTitle,
          targetItemId: target.targetItemId,
          targetSnippet: target.targetSnippet,
          reportedEmail: target.reportedEmail,
          reportedName: target.reportedName,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        report?: AbuseReportRecord;
        error?: string;
      };
      if (!res.ok || !data.report) {
        setError(data.error || (isId ? 'Gagal mengirim laporan.' : 'Failed to submit report.'));
        return;
      }

      let didBlock = false;
      if (alsoBlock && canOfferBlock && onBlockUser && target.reportedEmail) {
        try {
          await onBlockUser(target.reportedEmail, {
            blockedName: target.reportedName,
            reason: cleanDetails.slice(0, 180),
          });
          didBlock = true;
        } catch {
          // Report still succeeded; surface block failure quietly if needed
        }
      }

      setSubmittedTicket(data.report);
      setBlockedOnSubmit(didBlock);
      onReported?.(data.report, didBlock);
    } catch {
      setError(
        isId
          ? 'Gagal terhubung ke server. Coba beberapa saat lagi.'
          : 'Could not reach server. Please try again shortly.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print"
      data-testid="report-content-modal"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-content-modal-title"
        className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Flag className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <div className="min-w-0">
              <h2
                id="report-content-modal-title"
                className="font-display text-base font-semibold text-slate-900 dark:text-white truncate"
              >
                {isId ? 'Laporkan Penyalahgunaan' : 'Report Abuse'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {targetTypeLabel}
                {target.targetDocTitle ? ` · ${target.targetDocTitle}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {submittedTicket ? (
          <div className="p-6 space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1.5 min-w-0">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isId
                    ? 'Laporan Anda telah diterima oleh tim moderasi'
                    : 'Your report has been received by moderation'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {isId
                    ? 'Tiket laporan tersimpan di Kotak Moderasi pemilik untuk ditinjau (termasuk opsi Takedown konten atau Ban akun).'
                    : 'Your ticket is logged in the owner Moderation Queue for review and enforcement.'}
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] space-y-1 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  {isId ? 'Nomor Tiket' : 'Ticket ID'}
                </span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                  {submittedTicket.ticketId}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  {isId ? 'Eskalasi' : 'Escalation'}
                </span>
                <span className="font-mono text-slate-700 dark:text-slate-300">
                  {submittedTicket.escalationEmail}
                </span>
              </div>
              {blockedOnSubmit && target.reportedEmail && (
                <div className="pt-2 mt-2 border-t border-slate-200 dark:border-[#232732] flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-medium">
                  <ShieldBan className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isId
                      ? `Akun ${target.reportedEmail} juga telah diblokir.`
                      : `${target.reportedEmail} has also been blocked.`}
                  </span>
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium hover:bg-slate-800 dark:hover:bg-slate-100 transition-colors cursor-pointer"
              >
                {isId ? 'Tutup' : 'Close'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Target summary */}
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] space-y-1 text-xs">
              <div className="text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {targetTypeLabel}
                </span>
                {target.reportedName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{target.reportedName}</span>
                  </>
                )}
                {target.reportedEmail && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[11px]">{target.reportedEmail}</span>
                  </>
                )}
              </div>
              {target.targetSnippet && (
                <p className="text-slate-600 dark:text-slate-400 line-clamp-2 italic">
                  &ldquo;{target.targetSnippet}&rdquo;
                </p>
              )}
            </div>

            {/* Category */}
            <div className="space-y-1.5">
              <label
                htmlFor="report-category-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {isId ? 'Alasan Laporan' : 'Report Reason'}
              </label>
              <select
                id="report-category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value as AbuseReportCategory)}
                className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/40"
              >
                {REPORT_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {isId ? c.labelId : c.labelEn}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {(() => {
                  const found = REPORT_CATEGORIES.find((c) => c.value === category);
                  return found ? (isId ? found.descId : found.descEn) : '';
                })()}
              </p>
            </div>

            {/* Reporter Email & Name */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="report-email-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {isId ? 'Email Pelapor *' : 'Your Email *'}
                </label>
                <input
                  id="report-email-input"
                  type="email"
                  required
                  value={reporterEmail}
                  onChange={(e) => setReporterEmail(e.target.value)}
                  placeholder="nama@contoh.com"
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="report-name-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {isId ? 'Nama (opsional)' : 'Name (optional)'}
                </label>
                <input
                  id="report-name-input"
                  type="text"
                  value={reporterName}
                  onChange={(e) => setReporterName(e.target.value)}
                  maxLength={80}
                  placeholder={isId ? 'Nama Anda' : 'Your name'}
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                />
              </div>
            </div>

            {/* Details */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="report-details-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {isId ? 'Rincian Pelanggaran *' : 'Details *'}
                </label>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {details.trim().length}/2000
                </span>
              </div>
              <textarea
                id="report-details-input"
                rows={4}
                required
                minLength={15}
                maxLength={2000}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder={
                  isId
                    ? 'Jelaskan mengapa konten atau akun ini melanggar kebijakan (minimal 15 karakter)...'
                    : 'Describe why this content or account violates policy (minimum 15 characters)...'
                }
                className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/40 resize-none"
              />
            </div>

            {/* Optional simultaneous block checkbox */}
            {canOfferBlock && target.reportedEmail && (
              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50/60 dark:bg-rose-500/10 border border-rose-200/80 dark:border-rose-500/25 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alsoBlock}
                  onChange={(e) => setAlsoBlock(e.target.checked)}
                  className="mt-0.5 rounded border-rose-300 text-rose-600 focus:ring-rose-500"
                />
                <div className="space-y-0.5 text-xs">
                  <div className="font-semibold text-rose-800 dark:text-rose-200">
                    {isId
                      ? `Sekaligus blokir akun ${target.reportedEmail}`
                      : `Also block ${target.reportedEmail}`}
                  </div>
                  <p className="text-[11px] text-rose-700/80 dark:text-rose-300/80">
                    {isId
                      ? 'Sembunyikan berkas & pesan mereka di akun Anda, serta tolak undangan berbagi baru dari akun ini.'
                      : 'Hide their shared files & chat messages from your view and reject future shares from them.'}
                  </p>
                </div>
              </label>
            )}

            {/* Footer */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-[#232732]">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1A1F2A] transition-colors cursor-pointer"
              >
                {isId ? 'Batal' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={submitting}
                data-testid="submit-report-content-btn"
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                {submitting
                  ? isId
                    ? 'Mengirim...'
                    : 'Submitting...'
                  : isId
                  ? 'Kirim Laporan'
                  : 'Submit Report'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
