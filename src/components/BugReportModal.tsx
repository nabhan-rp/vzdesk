import React, { useState } from 'react';
import { Bug, X, CheckCircle2, Send } from 'lucide-react';
import type { BugReportCategory, DeskDocType, Language } from '../types/desk';

interface BugReportModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
  defaultEmail?: string;
  defaultName?: string;
  activeAppType?: DeskDocType | 'hub' | 'cite' | 'vault' | 'data';
}

export const BugReportModal: React.FC<BugReportModalProps> = ({
  open,
  onClose,
  lang,
  defaultEmail = '',
  defaultName = '',
  activeAppType = 'hub',
}) => {
  const [category, setCategory] = useState<BugReportCategory>('bug_editor');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [steps, setSteps] = useState('');
  const [email, setEmail] = useState(defaultEmail);
  const [name, setName] = useState(defaultName);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticketId, setTicketId] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/support/bug-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          appType: activeAppType,
          pageUrl: typeof window !== 'undefined' ? window.location.href : '',
          reporterName: name,
          reporterEmail: email,
          title,
          details,
          stepsToReproduce: steps,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mengirim laporan bug.');
      }
      setTicketId(data.report?.ticketId || 'VZ-BUG-OK');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim laporan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Bug className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {lang === 'id' ? 'Laporkan Bug & Bantuan Pengguna' : 'Report a Bug & User Support'}
              </h2>
              <p className="text-xs text-slate-500">
                {lang === 'id'
                  ? 'Tiket masuk langsung ke Panel Moderasi & Dukungan Pengembang VZ Desk.'
                  : 'Submitted directly to the VZ Desk Developer Support & Moderation Panel.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup formulir laporan bug"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5">
          {ticketId ? (
            <div className="text-center py-6 space-y-3">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {lang === 'id' ? 'Laporan Berhasil Dikirim!' : 'Report Submitted!'}
              </h3>
              <p className="text-xs text-slate-500">
                Nomor Tiket Anda: <strong className="font-mono text-slate-800 dark:text-slate-200">{ticketId}</strong>
              </p>
              <button
                type="button"
                onClick={() => {
                  setTicketId(null);
                  setTitle('');
                  setDetails('');
                  setSteps('');
                  onClose();
                }}
                className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold"
              >
                {lang === 'id' ? 'Selesai' : 'Done'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {lang === 'id' ? 'Kategori' : 'Category'}
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as BugReportCategory)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  >
                    <option value="bug_editor">Bug Editor / Format</option>
                    <option value="bug_ui">Tampilan UI / Responsif</option>
                    <option value="bug_sync">Sinkronisasi / Auto-save / SSO</option>
                    <option value="bug_export_print">Ekspor / Cetak / PDF</option>
                    <option value="feature_request">Saran Fitur Baru</option>
                    <option value="support_help">Bantuan Penggunaan</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {lang === 'id' ? 'Email Pelapor' : 'Reporter Email'}
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {lang === 'id' ? 'Nama Anda (opsional)' : 'Your Name (optional)'}
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Nama pelapor"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {lang === 'id' ? 'Judul Ringkas' : 'Short Title'}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={4}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Contoh: Rumus VLOOKUP di VZ Sheets..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {lang === 'id' ? 'Detail Kendala / Pertanyaan' : 'Issue Details'}
                </label>
                <textarea
                  required
                  minLength={10}
                  rows={3}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder="Jelaskan apa yang terjadi dan hasil yang diharapkan..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {lang === 'id' ? 'Langkah Reproduksi (opsional)' : 'Steps to Reproduce (optional)'}
                </label>
                <textarea
                  rows={2}
                  value={steps}
                  onChange={(e) => setSteps(e.target.value)}
                  placeholder="1. Buka VZ Docs -> 2. Klik..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>

              {error && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-600 dark:text-rose-400">
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  {lang === 'id' ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Mengirim...' : lang === 'id' ? 'Kirim Laporan' : 'Submit Report'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
