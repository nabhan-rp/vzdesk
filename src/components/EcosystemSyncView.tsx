import { useCallback, useEffect, useState } from 'react';
import {
  ExternalLink,
  FileUp,
  FolderArchive,
  Link2,
  Mail,
  Plus,
  RefreshCw,
  Send,
} from 'lucide-react';
import type {
  EcosystemFileRecord,
  EcosystemMailPacket,
  EcosystemShortlink,
  EcosystemSyncResponse,
  EcosystemTab,
  Language,
} from '../types/desk';
import { copyTextToClipboard } from '../utils/browserCompat';

interface EcosystemSyncViewProps {
  lang: Language;
  initialTab: EcosystemTab;
  bearerToken: string | null;
  getAuth0AccessToken?: () => Promise<string | null>;
  onImportFileToDocs: (file: EcosystemFileRecord) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function EcosystemSyncView({
  lang,
  initialTab,
  bearerToken,
  getAuth0AccessToken,
  onImportFileToDocs,
}: EcosystemSyncViewProps) {
  const [tab, setTab] = useState<EcosystemTab>(initialTab);
  const [linksData, setLinksData] = useState<EcosystemSyncResponse<EcosystemShortlink> | null>(null);
  const [filesData, setFilesData] = useState<EcosystemSyncResponse<EcosystemFileRecord> | null>(null);
  const [mailData, setMailData] = useState<EcosystemSyncResponse<EcosystemMailPacket> | null>(null);
  const [loading, setLoading] = useState(false);

  // Quick Shortlink form
  const [targetUrl, setTargetUrl] = useState('https://view.vz.gay/panduan-memulai-vz-desk');
  const [customSlug, setCustomSlug] = useState('');
  const [shortenBusy, setShortenBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Quick Mail Compose
  const [mailTo, setMailTo] = useState('');
  const [mailSubject, setMailSubject] = useState('');
  const [mailBody, setMailBody] = useState('');
  const [sendingMail, setSendingMail] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const resolveAuthHeaders = useCallback(
    async (extra: Record<string, string> = {}): Promise<Record<string, string>> => {
      let token = bearerToken;
      if (!token && getAuth0AccessToken) {
        try {
          token = await getAuth0AccessToken();
        } catch {
          token = null;
        }
      }
      const headers: Record<string, string> = { ...extra };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      return headers;
    },
    [bearerToken, getAuth0AccessToken]
  );

  const fetchTab = useCallback(
    async (activeTab: EcosystemTab) => {
      setLoading(true);
      try {
        const headers = await resolveAuthHeaders();
        const res = await fetch(`/api/ecosystem/${activeTab}`, { headers });
        if (!res.ok) return;
        const json = await res.json();
        if (activeTab === 'links') setLinksData(json);
        if (activeTab === 'files') setFilesData(json);
        if (activeTab === 'mail') setMailData(json);
      } finally {
        setLoading(false);
      }
    },
    [resolveAuthHeaders]
  );

  useEffect(() => {
    void fetchTab(tab);
  }, [tab, fetchTab]);

  const handleCreateShortlink = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setShortenBusy(true);
    try {
      const headers = await resolveAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/ecosystem/links/shorten', {
        method: 'POST',
        headers,
        body: JSON.stringify({ targetUrl, customSlug, title: 'Created from VZ Desk' }),
      });
      const data = (await res.json()) as {
        shortlink?: EcosystemShortlink;
        deduplicated?: boolean;
        error?: string;
      };
      if (!res.ok || !data.shortlink) {
        setFeedback(data.error || 'Gagal membuat tautan pendek.');
        return;
      }
      setCustomSlug('');
      void copyTextToClipboard(data.shortlink.shortUrl);
      setFeedback(
        data.deduplicated
          ? lang === 'id'
            ? `Shortlink imy.li sudah ada & langsung disalin: ${data.shortlink.shortUrl}`
            : `Existing imy.li shortlink reused & copied: ${data.shortlink.shortUrl}`
          : lang === 'id'
            ? `Shortlink baru dibuat & disalin: ${data.shortlink.shortUrl}`
            : `New shortlink created & copied: ${data.shortlink.shortUrl}`
      );
      await fetchTab('links');
    } finally {
      setShortenBusy(false);
    }
  };

  const handleSendMail = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSendingMail(true);
    try {
      const headers = await resolveAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/ecosystem/mail/send', {
        method: 'POST',
        headers,
        body: JSON.stringify({ to: mailTo, subject: mailSubject, text: mailBody }),
      });
      const data = (await res.json()) as { queued?: boolean; via?: string; error?: string };
      if (!res.ok) {
        setFeedback(data.error || 'Gagal mengirim pesan.');
        return;
      }
      setMailTo('');
      setMailSubject('');
      setMailBody('');
      setFeedback(
        lang === 'id'
          ? `Pesan berhasil dikirim melalui relay VZ Mail${data.via === 'brevo-relay' ? ' (SMTP Relay)' : ' (mail.vz.gay)'}.`
          : `Message sent via VZ Mail relay${data.via === 'brevo-relay' ? ' (SMTP Relay)' : ' (mail.vz.gay)'}.`
      );
      await fetchTab('mail');
    } finally {
      setSendingMail(false);
    }
  };

  const sourceLabel = (src?: string) => {
    if (src === 'd1-binding' || src === 'service-binding' || src === 'api-proxy') {
      return lang === 'id' ? 'Tersinkron Langsung · Galbay SSO' : 'Live Sync Active · Galbay SSO';
    }
    return lang === 'id' ? 'Mode Pratinjau · Galbay SSO' : 'Preview Mode · Galbay SSO';
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="font-mono text-xs text-blue-600 dark:text-blue-400">
            Ekosistem vz.gay · Galbay SSO
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {lang === 'id'
              ? 'Sinkronisasi VZ Mail, VZ Links & VZ Files'
              : 'VZ Mail, VZ Links & VZ Files Sync Hub'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            {lang === 'id'
              ? 'Akses tautan pendek VZ Links, riwayat berkas VZ Files, dan pesan VZ Mail langsung dari ruang kerja VZ Desk dengan satu akun Galbay SSO.'
              : 'Access your VZ Links shortlinks, VZ Files transfer history, and VZ Mail messages directly inside VZ Desk using one Galbay SSO account.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchTab(tab)}
          className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer self-start md:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{lang === 'id' ? 'Segarkan Sinkronisasi' : 'Refresh Sync'}</span>
        </button>
      </div>

      {/* Segmented Service Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#161A23] w-fit">
        {(
          [
            { id: 'links', label: 'VZ Links (links.vz.gay)', icon: Link2 },
            { id: 'files', label: 'VZ Files (files.vz.gay)', icon: FolderArchive },
            { id: 'mail', label: 'VZ Mail (mail.vz.gay)', icon: Mail },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
              setFeedback(null);
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
              tab === id
                ? 'bg-white dark:bg-[#242A37] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 text-xs font-mono text-blue-700 dark:text-blue-300">
          {feedback}
        </div>
      )}

      {/* TAB 1: VZ LINKS */}
      {tab === 'links' && (
        <div className="space-y-5">
          <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5">
              <div className="font-mono text-slate-900 dark:text-white font-semibold">
                {sourceLabel(linksData?.source)}
              </div>
              {linksData?.note && <div className="text-slate-500">{linksData.note}</div>}
            </div>
            <a
              href="https://links.vz.gay"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-medium hover:underline"
            >
              <span>Buka links.vz.gay</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <form
            onSubmit={handleCreateShortlink}
            className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] grid grid-cols-1 md:grid-cols-[1.8fr_1fr_auto] gap-2.5"
          >
            <input
              type="url"
              required
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://view.vz.gay/..."
              className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-mono"
            />
            <input
              type="text"
              value={customSlug}
              onChange={(e) => setCustomSlug(e.target.value)}
              placeholder="Slug opsional (imy.li/s/...)"
              className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-mono"
            />
            <button
              type="submit"
              disabled={shortenBusy}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Buat Shortlink' : 'Create Shortlink'}</span>
            </button>
          </form>

          <div className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#161A23] text-slate-500">
                  <th className="py-2.5 px-4">Shortlink (imy.li)</th>
                  <th className="py-2.5 px-3">Tujuan</th>
                  <th className="py-2.5 px-3 text-right">Klik</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1E232D]">
                {(linksData?.items || []).map((item) => (
                  <tr key={item.slug}>
                    <td className="py-2.5 px-4 font-mono text-blue-600 dark:text-blue-400 font-medium whitespace-nowrap">
                      {item.shortUrl}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900 dark:text-white">{item.title || item.slug}</div>
                      <div className="font-mono text-[11px] text-slate-500 truncate max-w-md">{item.targetUrl}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {item.clicks.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: VZ FILES */}
      {tab === 'files' && (
        <div className="space-y-5">
          <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5">
              <div className="font-mono text-slate-900 dark:text-white font-semibold">
                {sourceLabel(filesData?.source)} · files.vz.gay
              </div>
              {filesData?.note && <div className="text-slate-500">{filesData.note}</div>}
            </div>
            <a
              href="https://files.vz.gay"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-medium hover:underline"
            >
              <span>Buka files.vz.gay</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#161A23] text-slate-500">
                  <th className="py-2.5 px-4">Berkas (VZ Files)</th>
                  <th className="py-2.5 px-3">Profil Brankas</th>
                  <th className="py-2.5 px-3 text-right">Ukuran</th>
                  <th className="py-2.5 px-4 text-right">Integrasi Desk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1E232D]">
                {(filesData?.items || []).map((f) => (
                  <tr key={f.hash}>
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">{f.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {f.hash} · {f.sourceType}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                      {f.profileLabel || 'Default Vault'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatBytes(f.size)}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onImportFileToDocs(f)}
                        className="px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 hover:bg-blue-100 font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <FileUp className="w-3.5 h-3.5" />
                        <span>{lang === 'id' ? 'Buat Catatan Docs' : 'Attach to Doc'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: VZ MAIL */}
      {tab === 'mail' && (
        <div className="space-y-5">
          <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5">
              <div className="font-mono text-slate-900 dark:text-white font-semibold">
                {sourceLabel(mailData?.source)} · @imy.li Ephemeral Transit
              </div>
              {mailData?.note && <div className="text-slate-500">{mailData.note}</div>}
            </div>
            <a
              href="https://mail.vz.gay"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-medium hover:underline"
            >
              <span>Buka mail.vz.gay</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] divide-y divide-slate-100 dark:divide-[#1E232D]">
              <div className="px-4 py-3 text-xs font-semibold text-slate-900 dark:text-white">
                {lang === 'id' ? 'Antrean Transit VZ Mail (72j TTL)' : 'VZ Mail Ephemeral Transit Queue'}
              </div>
              {(mailData?.items || []).map((pkt) => (
                <div key={pkt.id} className="p-4 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">{pkt.from}</span>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      TTL {pkt.ttlHours}h
                    </span>
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white">{pkt.subject}</div>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{pkt.snippet}</p>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleSendMail}
              className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3 text-xs"
            >
              <div className="font-semibold text-slate-900 dark:text-white">
                {lang === 'id' ? 'Kirim Undangan / Tautan Dokumen via VZ Mail' : 'Send Document Link via VZ Mail'}
              </div>
              <input
                type="email"
                required
                value={mailTo}
                onChange={(e) => setMailTo(e.target.value)}
                placeholder="tujuan@domain.com"
                className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono"
              />
              <input
                type="text"
                required
                value={mailSubject}
                onChange={(e) => setMailSubject(e.target.value)}
                placeholder={lang === 'id' ? 'Subjek email...' : 'Email subject...'}
                className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
              />
              <textarea
                rows={4}
                required
                value={mailBody}
                onChange={(e) => setMailBody(e.target.value)}
                placeholder={lang === 'id' ? 'Tulis pesan atau tempel tautan view.vz.gay...' : 'Write message or paste view.vz.gay URL...'}
                className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
              />
              <button
                type="submit"
                disabled={sendingMail}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Kirim via VZ Mail Relay' : 'Send via VZ Mail Relay'}</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
