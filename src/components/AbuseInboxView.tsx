import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Inbox,
  Mail,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import type { AbuseReportCategory, AbuseReportRecord, Language } from '../types/desk';
import { copyTextToClipboard } from '../utils/browserCompat';

interface AbuseInboxViewProps {
  lang: Language;
  isOwner: boolean;
  bearerToken: string | null;
  getAuth0AccessToken: () => Promise<string | null>;
  onBackWorkspace: () => void;
  onOpenAbuseForm: () => void;
}

const CATEGORY_KEYS: AbuseReportCategory[] = [
  'gay_rights',
  'li_phishing_spam',
  'dmca_copyright',
  'uu_pdp_privacy',
  'other',
];

export function AbuseInboxView({
  lang,
  isOwner,
  bearerToken,
  getAuth0AccessToken,
  onBackWorkspace,
  onOpenAbuseForm,
}: AbuseInboxViewProps) {
  const t = DESK_COPY[lang].moderation;
  const [reports, setReports] = useState<AbuseReportRecord[]>([]);
  const [brevoConfigured, setBrevoConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | AbuseReportCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const fetchReports = useCallback(async () => {
    if (!isOwner) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const token = bearerToken || (await getAuth0AccessToken());
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/admin/abuse-reports', { headers });
      const data = (await res.json()) as {
        reports?: AbuseReportRecord[];
        brevoConfigured?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Failed to load abuse moderation queue.');
        return;
      }
      setReports(Array.isArray(data.reports) ? data.reports : []);
      setBrevoConfigured(Boolean(data.brevoConfigured));
    } catch {
      setError(
        lang === 'id'
          ? 'Gagal memuat daftar tiket moderasi. Periksa koneksi jaringan Anda.'
          : 'Unable to load moderation tickets. Please check your network connection.'
      );
    } finally {
      setLoading(false);
    }
  }, [bearerToken, getAuth0AccessToken, isOwner, lang]);

  useEffect(() => {
    void fetchReports();
  }, [fetchReports]);

  const handleCopy = async (key: string, value: string) => {
    const ok = await copyTextToClipboard(value);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    }
  };

  const handleDeleteTicket = async (ticketId: string) => {
    setDeletingId(ticketId);
    setError(null);
    try {
      const token = bearerToken || (await getAuth0AccessToken());
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`/api/admin/abuse-reports/${encodeURIComponent(ticketId)}`, {
        method: 'DELETE',
        headers,
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || 'Failed to delete ticket.');
        return;
      }
      setReports((prev) => prev.filter((r) => r.ticketId !== ticketId));
      setConfirmDeleteId(null);
    } catch {
      setError(
        lang === 'id'
          ? 'Gagal menghapus tiket laporan.'
          : 'Failed to delete abuse report ticket.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<'all' | AbuseReportCategory, number> = {
      all: reports.length,
      gay_rights: 0,
      li_phishing_spam: 0,
      dmca_copyright: 0,
      uu_pdp_privacy: 0,
      other: 0,
    };
    for (const r of reports) {
      if (r.category in counts) {
        counts[r.category] += 1;
      }
    }
    return counts;
  }, [reports]);

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reports.filter((r) => {
      if (categoryFilter !== 'all' && r.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        r.ticketId.toLowerCase().includes(q) ||
        r.reporterEmail.toLowerCase().includes(q) ||
        (r.reporterName || '').toLowerCase().includes(q) ||
        (r.targetUrl || '').toLowerCase().includes(q) ||
        r.escalationEmail.toLowerCase().includes(q) ||
        r.details.toLowerCase().includes(q)
      );
    });
  }, [reports, categoryFilter, searchQuery]);

  if (!isOwner) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-mono text-rose-600 dark:text-rose-400">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>403 · OWNER SSO REQUIRED</span>
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            {t.accessDeniedTitle}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {t.accessDeniedBody}
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onBackWorkspace}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium hover:bg-slate-800 dark:hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t.backToWorkspace}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-[#232732] pb-6">
        <div className="space-y-2 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>{t.ownerOnlyBadge}</span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  brevoConfigured ? 'bg-emerald-500' : 'bg-blue-500'
                }`}
                aria-hidden="true"
              />
              <span>{brevoConfigured ? t.brevoActiveLabel : t.brevoQueueOnlyLabel}</span>
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
            {t.pageTitle}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {t.pageSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void fetchReports()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.refreshBtn}</span>
          </button>

          <button
            type="button"
            onClick={onOpenAbuseForm}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer whitespace-nowrap"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>{t.openAbuseForm}</span>
          </button>

          <button
            type="button"
            onClick={onBackWorkspace}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium hover:bg-slate-800 dark:hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
            <span>{t.backToWorkspace}</span>
          </button>
        </div>
      </div>

      {/* Summary Counters Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
            categoryFilter === 'all'
              ? 'bg-blue-50/80 dark:bg-blue-500/10 border-blue-500/50 text-blue-700 dark:text-blue-300'
              : 'bg-white dark:bg-[#13161C] border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#181C25]'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
            {t.statTotal}
          </div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {categoryCounts.all}
          </div>
        </button>

        {CATEGORY_KEYS.map((cat) => {
          const active = categoryFilter === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                active
                  ? 'bg-blue-50/80 dark:bg-blue-500/10 border-blue-500/50 text-blue-700 dark:text-blue-300'
                  : 'bg-white dark:bg-[#13161C] border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#181C25]'
              }`}
            >
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                {t.categories[cat]}
              </div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                {categoryCounts[cat]}
              </div>
            </button>
          );
        })}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
          />
        </div>

        <div className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
          {filteredReports.length} / {reports.length}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {/* Tickets List */}
      {loading ? (
        <div className="p-12 rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-center text-xs font-mono text-slate-500 dark:text-slate-400">
          {lang === 'id' ? 'Memuat antrean tiket moderasi...' : 'Loading moderation queue...'}
        </div>
      ) : filteredReports.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-center space-y-2">
          <Inbox className="w-8 h-8 mx-auto text-slate-400 dark:text-slate-500" />
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            {t.emptyTitle}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
            {t.emptySubtitle}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredReports.map((ticket) => {
            const isConfirming = confirmDeleteId === ticket.ticketId;
            const isDeleting = deletingId === ticket.ticketId;
            const emailSent = Boolean(
              ticket.emailDelivery?.moderationSent || ticket.emailDelivery?.receiptSent
            );

            return (
              <article
                key={ticket.ticketId}
                className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-4"
              >
                {/* Top Ticket Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-[#232732] pb-3.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                      {ticket.ticketId}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(`id:${ticket.ticketId}`, ticket.ticketId)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-[#232732] text-[11px] font-mono text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                    >
                      {copiedKey === `id:${ticket.ticketId}` ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span>{t.copiedBtn}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>{t.copyBtn}</span>
                        </>
                      )}
                    </button>

                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#1C202B] text-xs font-medium text-slate-700 dark:text-slate-200">
                      {t.categories[ticket.category] || ticket.category}
                    </span>

                    <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      <Mail className="w-3 h-3 shrink-0" />
                      <span>{emailSent ? t.emailSentLabel : t.emailQueuedLabel}</span>
                    </span>
                  </div>

                  <div className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {t.receivedAtLabel}: {new Date(ticket.receivedAt).toLocaleString()}
                  </div>
                </div>

                {/* Metadata Grid */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200/80 dark:border-[#232732] space-y-1">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t.reporterLabel}
                    </div>
                    <div className="font-medium text-slate-900 dark:text-white truncate">
                      {ticket.reporterName || '—'}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <a
                        href={`mailto:${ticket.reporterEmail}?subject=${encodeURIComponent(
                          `Re: [${ticket.ticketId}] VZ Desk Compliance`
                        )}`}
                        className="font-mono text-blue-600 dark:text-blue-400 hover:underline truncate"
                      >
                        {ticket.reporterEmail}
                      </a>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(`email:${ticket.ticketId}`, ticket.reporterEmail)
                        }
                        className="text-[11px] font-mono text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
                      >
                        {copiedKey === `email:${ticket.ticketId}` ? t.copiedBtn : t.copyBtn}
                      </button>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200/80 dark:border-[#232732] space-y-1">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t.targetUrlLabel}
                    </div>
                    {ticket.targetUrl ? (
                      <a
                        href={ticket.targetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-blue-600 dark:text-blue-400 hover:underline break-all"
                      >
                        <span>{ticket.targetUrl}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    ) : (
                      <div className="font-mono text-slate-400">—</div>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200/80 dark:border-[#232732] space-y-1">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t.escalationLabel}
                    </div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-white">
                      {ticket.escalationEmail}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      abuse@imy.li · legal@vz.gay
                    </div>
                  </div>
                </div>

                {/* Details Body */}
                <div className="p-4 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200/80 dark:border-[#232732] text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed max-w-[85ch]">
                  {ticket.details}
                </div>

                {/* Actions Footer */}
                <div className="flex items-center justify-end gap-2 pt-1">
                  {isConfirming ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        disabled={isDeleting}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                      >
                        {t.cancelDeleteBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteTicket(ticket.ticketId)}
                        disabled={isDeleting}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-medium transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{isDeleting ? t.deletingBtn : t.confirmDeleteBtn}</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(ticket.ticketId)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-500/30 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t.deleteBtn}</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
