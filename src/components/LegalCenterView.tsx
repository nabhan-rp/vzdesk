import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Database,
  ExternalLink,
  FileText,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import { LEGAL_CONTACTS, LEGAL_CONTENT, type LegalSectionItem } from '../data/legalContent';
import type { AbuseReportCategory, AbuseReportRecord, Language, LegalTab } from '../types/desk';
import { copyTextToClipboard } from '../utils/browserCompat';

interface LegalCenterViewProps {
  lang: Language;
  activeTab: LegalTab;
  onChangeTab: (tab: LegalTab) => void;
  onBackWorkspace: () => void;
  isOwner?: boolean;
  onOpenModeration?: () => void;
}

export function LegalCenterView({
  lang,
  activeTab,
  onChangeTab,
  onBackWorkspace,
  isOwner = false,
  onOpenModeration,
}: LegalCenterViewProps) {
  const t = DESK_COPY[lang].legal;
  const content = LEGAL_CONTENT[lang];

  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
  const [category, setCategory] = useState<AbuseReportCategory>('gay_rights');
  const [targetUrl, setTargetUrl] = useState('');
  const [reporterName, setReporterName] = useState('');
  const [reporterEmail, setReporterEmail] = useState('');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedTicket, setSubmittedTicket] = useState<AbuseReportRecord | null>(null);

  const activeCategoryMeta =
    content.abuseCategories.find((c) => c.id === category) || content.abuseCategories[0];

  const handleCopyEmail = async (email: string) => {
    const ok = await copyTextToClipboard(email);
    if (ok) {
      setCopiedEmail(email);
      window.setTimeout(() => setCopiedEmail(null), 1800);
    }
  };

  const handleSubmitAbuse = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/legal/abuse-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          targetUrl: targetUrl.trim() || undefined,
          reporterName: reporterName.trim() || undefined,
          reporterEmail: reporterEmail.trim(),
          details: details.trim(),
        }),
      });
      const data = (await res.json()) as { report?: AbuseReportRecord; error?: string };
      if (!res.ok || !data.report) {
        setFormError(data.error || 'Gagal mengirim laporan. Periksa kembali data yang diisi.');
        return;
      }
      setSubmittedTicket(data.report);
      setTargetUrl('');
      setDetails('');
    } catch {
      setFormError(
        lang === 'id'
          ? 'Terjadi gangguan koneksi. Anda juga dapat mengirim laporan langsung melalui email resmi di bawah.'
          : 'Network error while submitting report. You may also escalate directly using the official emails below.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const renderSections = (sections: LegalSectionItem[]) => (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left Quick-Jump TOC */}
      <aside className="lg:col-span-4 xl:col-span-3 lg:sticky lg:top-20 no-print">
        <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t.tocTitle}
          </div>
          <nav aria-label="Legal sections" className="space-y-1">
            {sections.map((sec) => (
              <a
                key={sec.id}
                href={`#${sec.id}`}
                className="flex items-start gap-2 px-2 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400 tabular-nums shrink-0 mt-0.5">
                  {sec.code}
                </span>
                <span className="leading-snug">{sec.title}</span>
              </a>
            ))}
          </nav>
        </div>
      </aside>

      {/* Main Editorial Clauses */}
      <div className="lg:col-span-8 xl:col-span-9 space-y-6">
        {sections.map((sec) => (
          <article
            key={sec.id}
            id={sec.id}
            className="scroll-mt-20 p-6 sm:p-7 rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-4"
          >
            <div className="space-y-1 border-b border-slate-200 dark:border-[#232732] pb-4">
              <div className="font-mono text-xs text-blue-600 dark:text-blue-400 tabular-nums">
                {lang === 'id' ? `PASAL ${sec.code}` : `SECTION ${sec.code}`}
              </div>
              <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                {sec.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">{sec.summary}</p>
            </div>

            <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-[74ch]">
              {sec.paragraphs.map((p, idx) => (
                <p key={idx}>{p}</p>
              ))}
            </div>

            {sec.bullets && sec.bullets.length > 0 && (
              <ul className="space-y-2 pt-1 text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-[74ch] list-disc pl-5">
                {sec.bullets.map((b, idx) => (
                  <li key={idx}>{b}</li>
                ))}
              </ul>
            )}

            {sec.externalLinks && sec.externalLinks.length > 0 && (
              <div className="pt-2 flex flex-wrap gap-3">
                {sec.externalLinks.map((lnk) => (
                  <a
                    key={lnk.href}
                    href={lnk.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <span>{lnk.label}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </a>
                ))}
              </div>
            )}
          </article>
        ))}
      </div>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-[#232732] pb-6">
        <div className="space-y-2 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
            <span className="text-blue-600 dark:text-blue-400 font-semibold">
              {content.operatorName} ({content.operatorShort})
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {t.lastUpdatedLabel}: {content.lastUpdated}
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
            {t.pageTitle}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {t.pageSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 shrink-0" />
            <span>{t.printDoc}</span>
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

      {/* 4-Tab Legal Navigation */}
      <div
        role="tablist"
        aria-label="Legal document sections"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 no-print"
      >
        {(
          [
            { id: 'terms', label: t.tabs.terms, icon: FileText },
            { id: 'privacy', label: t.tabs.privacy, icon: ShieldCheck },
            { id: 'storage', label: t.tabs.storage, icon: Database },
            { id: 'abuse', label: t.tabs.abuse, icon: AlertTriangle },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChangeTab(id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'bg-white dark:bg-[#13161C] border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === 'terms' && renderSections(content.termsSections)}

      {activeTab === 'privacy' && renderSections(content.privacySections)}

      {activeTab === 'storage' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-4">
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-[78ch]">
              {content.storageIntro}
            </p>

            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-[#232732]">
              <table className="w-full min-w-[780px] table-fixed text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-[#161A23] border-b border-slate-200 dark:border-[#232732] text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-3.5 font-semibold w-[19%]">{t.storageCols.provider}</th>
                    <th className="py-3 px-3.5 font-semibold w-[16%]">{t.storageCols.role}</th>
                    <th className="py-3 px-3.5 font-semibold w-[26%]">{t.storageCols.data}</th>
                    <th className="py-3 px-3.5 font-semibold w-[23%]">{t.storageCols.retention}</th>
                    <th className="py-3 px-3.5 font-semibold w-[16%]">{t.storageCols.policy}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#232732]">
                  {content.storageRows.map((row) => (
                    <tr
                      key={row.id}
                      className="align-top hover:bg-slate-50/70 dark:hover:bg-[#181C25]/70 transition-colors"
                    >
                      <td className="py-3.5 px-3.5 font-semibold text-slate-900 dark:text-white">
                        <div>{row.provider}</div>
                        <div className="mt-0.5 font-normal font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {row.jurisdiction}
                        </div>
                      </td>
                      <td className="py-3.5 px-3.5 text-slate-700 dark:text-slate-300 leading-relaxed">
                        {row.role}
                      </td>
                      <td className="py-3.5 px-3.5 text-slate-600 dark:text-slate-300 leading-relaxed">
                        {row.dataStored}
                      </td>
                      <td className="py-3.5 px-3.5 text-slate-600 dark:text-slate-300 leading-relaxed">
                        {row.retention}
                      </td>
                      <td className="py-3.5 px-3.5 space-y-1.5">
                        <a
                          href={row.policyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-start gap-1 font-medium text-blue-600 dark:text-blue-400 hover:underline leading-snug"
                        >
                          <span>{row.policyLabel}</span>
                          <ExternalLink className="w-3 h-3 shrink-0 mt-0.5" />
                        </a>
                        {row.termsUrl && (
                          <div>
                            <a
                              href={row.termsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"
                            >
                              <span>Terms / Portal</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pt-2 space-y-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-[82ch]">
              {content.storageNotes.map((note, idx) => (
                <p key={idx}>{note}</p>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'abuse' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main Report Form */}
          <div className="lg:col-span-8 p-6 sm:p-7 rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-5">
            <div className="space-y-1 border-b border-slate-200 dark:border-[#232732] pb-4">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                {t.abuseForm.heading}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {t.abuseForm.subtitle}
              </p>
            </div>

            {submittedTicket ? (
              <div className="p-5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 space-y-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-1.5">
                    <h3 className="font-display text-sm font-bold text-emerald-900 dark:text-emerald-200">
                      {t.abuseForm.successTitle}
                    </h3>
                    <div className="text-xs text-emerald-800 dark:text-emerald-300 space-y-1 font-mono tabular-nums">
                      <div>
                        {t.abuseForm.successTicketLabel}:{' '}
                        <strong className="font-bold">{submittedTicket.ticketId}</strong>
                      </div>
                      <div>
                        {t.abuseForm.successEscalationLabel}: {submittedTicket.escalationEmail}
                      </div>
                    </div>
                    <p className="text-xs text-emerald-800/90 dark:text-emerald-200/90 leading-relaxed pt-1">
                      {submittedTicket.emailDelivery?.moderationSent ||
                      submittedTicket.emailDelivery?.receiptSent
                        ? t.abuseForm.successEmailSentNote
                        : t.abuseForm.successEmailQueuedNote}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSubmittedTicket(null)}
                    className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium cursor-pointer whitespace-nowrap"
                  >
                    {t.abuseForm.submitAnother}
                  </button>
                  {isOwner && onOpenModeration && (
                    <button
                      type="button"
                      onClick={onOpenModeration}
                      className="px-3.5 py-2 rounded-lg border border-emerald-600/40 dark:border-emerald-400/40 text-emerald-900 dark:text-emerald-200 text-xs font-medium hover:bg-emerald-100/60 dark:hover:bg-emerald-500/20 cursor-pointer whitespace-nowrap"
                    >
                      {t.abuseForm.openOwnerInboxBtn}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitAbuse} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="abuse-category"
                    className="block text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    {t.abuseForm.categoryLabel}
                  </label>
                  <select
                    id="abuse-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as AbuseReportCategory)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                  >
                    {content.abuseCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {activeCategoryMeta.hint}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="abuse-target-url"
                    className="block text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    {t.abuseForm.targetUrlLabel}
                  </label>
                  <input
                    id="abuse-target-url"
                    type="url"
                    value={targetUrl}
                    onChange={(e) => setTargetUrl(e.target.value)}
                    placeholder={t.abuseForm.targetUrlPlaceholder}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="abuse-reporter-name"
                      className="block text-xs font-semibold text-slate-800 dark:text-slate-200"
                    >
                      {t.abuseForm.reporterNameLabel}
                    </label>
                    <input
                      id="abuse-reporter-name"
                      type="text"
                      value={reporterName}
                      onChange={(e) => setReporterName(e.target.value)}
                      placeholder={t.abuseForm.reporterNamePlaceholder}
                      maxLength={80}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="abuse-reporter-email"
                      className="block text-xs font-semibold text-slate-800 dark:text-slate-200"
                    >
                      {t.abuseForm.reporterEmailLabel} *
                    </label>
                    <input
                      id="abuse-reporter-email"
                      type="email"
                      required
                      value={reporterEmail}
                      onChange={(e) => setReporterEmail(e.target.value)}
                      placeholder={t.abuseForm.reporterEmailPlaceholder}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="abuse-details"
                    className="block text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    {t.abuseForm.detailsLabel} *
                  </label>
                  <textarea
                    id="abuse-details"
                    required
                    minLength={15}
                    maxLength={2000}
                    rows={5}
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    placeholder={t.abuseForm.detailsPlaceholder}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                  />
                </div>

                {formError && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300"
                  >
                    {formError}
                  </div>
                )}

                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {lang === 'id' ? 'Eskalasi:' : 'Escalation:'} {activeCategoryMeta.escalationEmail}
                  </span>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {submitting ? t.abuseForm.submittingBtn : t.abuseForm.submitBtn}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Direct Official Escalation Contacts */}
          <aside className="lg:col-span-4 p-6 rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-4">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              {t.abuseForm.directEscalationTitle}
            </h3>

            <div className="space-y-3">
              {(
                [
                  {
                    email: LEGAL_CONTACTS.abuse,
                    titleId: 'Abuse, Phishing & Kebijakan .gay / .li',
                    titleEn: 'Abuse, Phishing & .gay / .li Registry',
                  },
                  {
                    email: LEGAL_CONTACTS.legal,
                    titleId: 'Hukum RI, DMCA & Instansi PSE Komdigi',
                    titleEn: 'Indonesian Law, DMCA & PSE Authority',
                  },
                  {
                    email: LEGAL_CONTACTS.privacy,
                    titleId: 'Privasi & Hak Subjek Data UU PDP',
                    titleEn: 'Privacy & UU PDP Data Subject Rights',
                  },
                ] as const
              ).map((item) => (
                <div
                  key={item.email}
                  className="p-3.5 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {lang === 'id' ? item.titleId : item.titleEn}
                    </div>
                    <a
                      href={`mailto:${item.email}`}
                      className="font-mono text-xs font-semibold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 truncate block"
                    >
                      {item.email}
                    </a>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyEmail(item.email)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedEmail === item.email ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span>{t.copied}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>{t.copyEmail}</span>
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
