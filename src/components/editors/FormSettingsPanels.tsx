import React, { useState } from 'react';
import {
  Award,
  Check,
  Copy,
  Database,
  KeyRound,
  Plus,
  Send,
  Settings2,
  Sliders,
  Trash2,
} from 'lucide-react';
import type {
  FormChatTypingDelayMode,
  FormDataModel,
  FormPreferencesConfig,
  FormQuizResultFormat,
  FormQuizSegment,
  FormSettingsConfig,
  FormVisualizationMode,
} from '../../types/desk';
import {
  generatePersonalLinkKeys,
  normalizeFormPreferences,
  normalizeFormSettings,
} from '../../utils/formEngine';

interface ToggleRowProps {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({
  label,
  description,
  checked,
  disabled,
  onChange,
}) => (
  <label
    className={`flex items-start justify-between gap-4 py-2.5 ${
      disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
    }`}
  >
    <div className="space-y-0.5 min-w-0">
      <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
        {label}
      </div>
      {description && (
        <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {description}
        </div>
      )}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors mt-0.5 ${
        checked ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
          checked ? 'translate-x-4.5' : 'translate-x-1'
        }`}
      />
    </button>
  </label>
);

interface FormSettingsPanelProps {
  form: FormDataModel;
  publicUrl: string;
  lang: 'id' | 'en';
  onUpdateSettings: (patch: Partial<FormSettingsConfig>) => void;
  onUpdateSubmitLabel: (label: string) => void;
}

export const FormSettingsPanel: React.FC<FormSettingsPanelProps> = ({
  form,
  publicUrl,
  lang,
  onUpdateSettings,
  onUpdateSubmitLabel,
}) => {
  const settings = normalizeFormSettings(form);
  const [section, setSection] = useState<'general' | 'quiz' | 'presentation' | 'submit' | 'keys'>(
    'general'
  );
  const [keyGenCount, setKeyGenCount] = useState(5);
  const [keyPrefix, setKeyPrefix] = useState(lang === 'id' ? 'Responden' : 'Respondent');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const totalQuizPoints = (form.fields || []).reduce(
    (sum, f) => sum + (typeof f.points === 'number' && f.points > 0 ? f.points : 0),
    0
  );

  const addQuizSegment = () => {
    const existing = settings.quizSegments || [];
    const lastMax = existing.length > 0 ? existing[existing.length - 1].maxPoints : 0;
    const nextSeg: FormQuizSegment = {
      id: `seg_${Date.now()}`,
      minPoints: lastMax > 0 ? lastMax + 1 : 0,
      maxPoints: lastMax + 25,
      name: lang === 'id' ? `Segmen ${existing.length + 1}` : `Segment ${existing.length + 1}`,
      description: '',
    };
    onUpdateSettings({ quizSegments: [...existing, nextSeg] });
  };

  const updateQuizSegment = (id: string, patch: Partial<FormQuizSegment>) => {
    onUpdateSettings({
      quizSegments: (settings.quizSegments || []).map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const removeQuizSegment = (id: string) => {
    onUpdateSettings({
      quizSegments: (settings.quizSegments || []).filter((s) => s.id !== id),
    });
  };

  const handleGenerateKeys = () => {
    const nextKeys = generatePersonalLinkKeys(keyGenCount, settings.personalKeys || [], keyPrefix);
    onUpdateSettings({ personalKeysEnabled: true, personalKeys: nextKeys });
  };

  const handleDeleteKey = (keyStr: string) => {
    onUpdateSettings({
      personalKeys: (settings.personalKeys || []).filter((k) => k.key !== keyStr),
    });
  };

  const buildPersonalUrl = (keyStr: string) => {
    const sep = publicUrl.includes('?') ? '&' : '?';
    return `${publicUrl}${sep}key=${encodeURIComponent(keyStr)}`;
  };

  const navItems = [
    { id: 'general' as const, label: lang === 'id' ? 'Umum & Akses' : 'General & Access', icon: Settings2 },
    { id: 'quiz' as const, label: lang === 'id' ? 'Kuis & Segmen Skor' : 'Quiz & Score Segments', icon: Award },
    { id: 'presentation' as const, label: lang === 'id' ? 'Presentasi & Navigasi' : 'Presentation & Nav', icon: Sliders },
    { id: 'submit' as const, label: lang === 'id' ? 'Pasca-Submit' : 'After Submit', icon: Send },
    { id: 'keys' as const, label: lang === 'id' ? 'Tautan Personal' : 'Personal Links', icon: KeyRound },
  ];

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-5">
      {/* Left Settings Sub-Nav */}
      <aside className="md:col-span-3 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-left transition-colors ${
                active
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </aside>

      {/* Right Active Settings Card */}
      <div className="md:col-span-9 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
        {section === 'general' && (
          <div className="space-y-4 divide-y divide-slate-100 dark:divide-slate-800">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {lang === 'id' ? 'Pengumpulan Respons & Perlindungan' : 'Response Collection & Access'}
              </h3>
              <p className="text-xs text-slate-500">
                {lang === 'id'
                  ? 'Sintesis pengaturan Google Forms, Microsoft Forms, dan Yandex Forms.'
                  : 'Unified settings inspired by Google Forms, Microsoft Forms, and Yandex Forms.'}
              </p>
            </div>

            <div className="pt-2 space-y-1">
              <ToggleRow
                label={lang === 'id' ? 'Terima respons formulir' : 'Accept responses'}
                description={
                  lang === 'id'
                    ? 'Nonaktifkan untuk menutup formulir sementara tanpa menghapus data.'
                    : 'Turn off to stop accepting new responses.'
                }
                checked={settings.acceptResponses}
                onChange={(v) => onUpdateSettings({ acceptResponses: v })}
              />

              <ToggleRow
                label={lang === 'id' ? 'Kumpulkan alamat email responden' : 'Collect email addresses'}
                description={
                  lang === 'id'
                    ? 'Jika nonaktif, kolom email/identitas responden disembunyikan sepenuhnya pada formulir publik.'
                    : 'When disabled, the email/identity field is completely hidden from respondents.'
                }
                checked={settings.collectEmail}
                onChange={(v) =>
                  onUpdateSettings({
                    collectEmail: v,
                    sendCopyToRespondent: v ? settings.sendCopyToRespondent : false,
                  })
                }
              />

              <ToggleRow
                label={
                  lang === 'id'
                    ? 'Kirim salinan jawaban ke email responden'
                    : 'Send respondents a copy of their response'
                }
                description={
                  lang === 'id'
                    ? 'Memerlukan setelan Kumpulkan alamat email dalam kondisi aktif.'
                    : 'Requires Collect email addresses to be enabled.'
                }
                checked={settings.sendCopyToRespondent}
                disabled={!settings.collectEmail}
                onChange={(v) => onUpdateSettings({ sendCopyToRespondent: v })}
              />

              <ToggleRow
                label={
                  lang === 'id'
                    ? 'Simpan otomatis draf jawaban responden (Auto-Save)'
                    : 'Auto-save respondent answer drafts'
                }
                description={
                  lang === 'id'
                    ? 'Responden yang login otomatis tersinkronisasi lintas perangkat di cloud; responden tamu tersimpan aman di perangkat (tahan refresh). Berlaku untuk semua gaya tampilan (1 halaman, multi-halaman, 1:1, dan chat bubble).'
                    : 'Signed-in respondents auto-sync drafts across devices in the cloud; guest respondents are saved durably in browser storage across refreshes. Applies to all layouts (one page, multi-page, 1:1, and chat bubbles).'
                }
                checked={settings.allowSaveDraft}
                onChange={(v) => onUpdateSettings({ allowSaveDraft: v })}
              />

              <ToggleRow
                label={lang === 'id' ? 'Perlu login SSO vz.gay' : 'Require login'}
                description={
                  lang === 'id'
                    ? 'Hanya pengguna yang masuk yang dapat mengisi (kecuali memiliki Tautan Personal).'
                    : 'Only signed-in users may respond (unless using a Personal Link).'
                }
                checked={settings.requireLogin}
                onChange={(v) => onUpdateSettings({ requireLogin: v })}
              />

              <ToggleRow
                label={lang === 'id' ? 'Batasi ke 1 jawaban per responden' : 'Limit to 1 response'}
                checked={settings.limitOneResponse}
                onChange={(v) => onUpdateSettings({ limitOneResponse: v })}
              />

              <ToggleRow
                label={
                  lang === 'id'
                    ? 'Notifikasi email untuk setiap respons masuk'
                    : 'Get email notification of each response'
                }
                checked={settings.emailNotifyOnResponse}
                onChange={(v) => onUpdateSettings({ emailNotifyOnResponse: v })}
              />
            </div>

            <div className="pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'id' ? 'Tanggal Mulai (Opsional)' : 'Start Date (Optional)'}
                </label>
                <input
                  type="datetime-local"
                  value={settings.startDate || ''}
                  onChange={(e) => onUpdateSettings({ startDate: e.target.value || undefined })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'id' ? 'Tanggal Berakhir (Opsional)' : 'End Date (Optional)'}
                </label>
                <input
                  type="datetime-local"
                  value={settings.endDate || ''}
                  onChange={(e) => onUpdateSettings({ endDate: e.target.value || undefined })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'id' ? 'Durasi Pengerjaan (Menit)' : 'Time Duration (Minutes)'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={600}
                  value={settings.timeDurationMinutes ?? ''}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    onUpdateSettings({ timeDurationMinutes: num > 0 ? num : undefined });
                  }}
                  placeholder={lang === 'id' ? 'Kosongkan = tanpa timer' : 'Empty = no timer'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'id' ? 'Batas Maksimal Total Respons' : 'Max Total Responses'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  value={settings.maxTotalResponses ?? ''}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    onUpdateSettings({ maxTotalResponses: num > 0 ? num : undefined });
                  }}
                  placeholder={lang === 'id' ? 'Kosongkan = tidak terbatas' : 'Empty = unlimited'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
                />
              </div>
            </div>
          </div>
        )}

        {section === 'quiz' && (
          <div className="space-y-5">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {lang === 'id' ? 'Mode Kuis, Kunci Jawaban & Segmen Skor' : 'Quiz Mode, Answer Keys & Score Segments'}
              </h3>
              <p className="text-xs text-slate-500">
                {lang === 'id'
                  ? 'Tetapkan poin dan kunci jawaban di setiap pertanyaan, lalu tampilkan skor beserta segmen hasil otomatis seperti Google, MS, dan Yandex Forms.'
                  : 'Assign points & answer keys per question, and display post-submit score segments automatically.'}
              </p>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              <ToggleRow
                label={lang === 'id' ? 'Jadikan formulir ini sebagai Kuis' : 'Make this a Quiz'}
                description={
                  lang === 'id'
                    ? 'Aktifkan input poin, kunci jawaban, dan umpan balik otomatis pada kartu pertanyaan.'
                    : 'Enables points, answer key, and automatic feedback editors on each question.'
                }
                checked={settings.quizMode}
                onChange={(v) => onUpdateSettings({ quizMode: v })}
              />

              <ToggleRow
                label={
                  lang === 'id'
                    ? 'Tampilkan nilai & umpan balik segera setelah pengiriman'
                    : 'Release score & feedback immediately after submission'
                }
                checked={settings.showQuizScoreImmediately}
                disabled={!settings.quizMode}
                onChange={(v) => onUpdateSettings({ showQuizScoreImmediately: v })}
              />
            </div>

            {settings.quizMode && (
              <div className="space-y-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="text-xs font-semibold text-slate-500">
                      {lang === 'id' ? 'Total Poin Kuis Saat Ini' : 'Total Quiz Points'}
                    </div>
                    <div className="text-lg font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
                      {totalQuizPoints} {lang === 'id' ? 'poin' : 'points'}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-500 block">
                      {lang === 'id' ? 'Format Tampilan Hasil' : 'Results Display Format'}
                    </label>
                    <select
                      value={settings.quizResultFormat}
                      onChange={(e) =>
                        onUpdateSettings({
                          quizResultFormat: e.target.value as FormQuizResultFormat,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    >
                      <option value="points_out_of_max">
                        {lang === 'id' ? 'Poin dari Maksimum (Contoh: 80 / 100)' : 'Points out of maximum'}
                      </option>
                      <option value="percentage">
                        {lang === 'id' ? 'Persentase (Contoh: 80%)' : 'Percentage (%)'}
                      </option>
                      <option value="segments_only">
                        {lang === 'id' ? 'Hanya Nama & Deskripsi Segmen' : 'Result segment only'}
                      </option>
                    </select>
                  </div>
                </div>

                {/* Yandex-style Result Segments */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {lang === 'id' ? 'Segmen Skor Pasca-Submit' : 'Post-Submit Score Segments'}
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        {lang === 'id'
                          ? 'Responden akan menerima nama & deskripsi segmen sesuai rentang skor yang diperoleh.'
                          : 'Respondents receive the matching segment title and description based on their score.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={addQuizSegment}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{lang === 'id' ? 'Tambah Segmen' : 'Add Segment'}</span>
                    </button>
                  </div>

                  <div className="space-y-3">
                    {(settings.quizSegments || []).map((seg, idx) => (
                      <div
                        key={seg.id}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                            {lang === 'id' ? `Segmen ${idx + 1}` : `Segment ${idx + 1}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeQuizSegment(seg.id)}
                            className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded"
                            aria-label="Hapus segmen"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                          <div className="sm:col-span-4 flex items-center gap-1.5">
                            <input
                              type="number"
                              value={seg.minPoints}
                              onChange={(e) =>
                                updateQuizSegment(seg.id, { minPoints: Number(e.target.value) || 0 })
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                              placeholder="Min"
                            />
                            <span className="text-xs text-slate-400">–</span>
                            <input
                              type="number"
                              value={seg.maxPoints}
                              onChange={(e) =>
                                updateQuizSegment(seg.id, { maxPoints: Number(e.target.value) || 0 })
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                              placeholder="Max"
                            />
                          </div>
                          <div className="sm:col-span-8">
                            <input
                              type="text"
                              value={seg.name}
                              onChange={(e) => updateQuizSegment(seg.id, { name: e.target.value })}
                              placeholder={lang === 'id' ? 'Nama segmen untuk pengguna' : 'Segment name'}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                            />
                          </div>
                        </div>
                        <textarea
                          rows={2}
                          value={seg.description}
                          onChange={(e) =>
                            updateQuizSegment(seg.id, { description: e.target.value })
                          }
                          placeholder={
                            lang === 'id'
                              ? 'Deskripsi singkat hasil untuk responden pada rentang poin ini...'
                              : 'Short description of the result for respondents in this point range...'
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {section === 'presentation' && (
          <div className="space-y-4 divide-y divide-slate-100 dark:divide-slate-800">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {lang === 'id' ? 'Presentasi Formulir & Tombol Navigasi' : 'Form Presentation & Navigation'}
              </h3>
            </div>

            <div className="pt-3 space-y-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {lang === 'id' ? 'Mode Visualisasi Pertanyaan' : 'Question Visualization Mode'}
              </label>
              <select
                value={settings.visualizationMode}
                onChange={(e) =>
                  onUpdateSettings({ visualizationMode: e.target.value as FormVisualizationMode })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                <option value="single_page">
                  {lang === 'id' ? 'Satu Halaman (Semua Pertanyaan)' : 'One Page (All Questions)'}
                </option>
                <option value="paged">
                  {lang === 'id' ? 'Multi-Halaman (Break Paging seperti Google/MS Forms)' : 'Multi-Page (Break Paging)'}
                </option>
                <option value="one_by_one">
                  {lang === 'id' ? '1:1 Fokus (Satu Pertanyaan per Layar seperti Typeform)' : '1:1 Focus (Typeform style)'}
                </option>
                <option value="chat_bubble">
                  {lang === 'id'
                    ? 'Gelembung Chat Interaktif (Pertanyaan Kiri · Jawaban Kanan)'
                    : 'Interactive Chat Bubble (Left Question · Right Reply)'}
                </option>
              </select>

              {settings.visualizationMode === 'chat_bubble' && (
                <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      {lang === 'id' ? 'Durasi Animasi Mengetik Chat' : 'Chat Typing Animation Delay'}
                    </label>
                    <select
                      value={settings.chatTypingDelayMode}
                      onChange={(e) =>
                        onUpdateSettings({
                          chatTypingDelayMode: e.target.value as FormChatTypingDelayMode,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    >
                      <option value="auto">
                        {lang === 'id' ? 'Otomatis (Ikut panjang teks)' : 'Auto (Follows text length)'}
                      </option>
                      <option value="short">
                        {lang === 'id' ? 'Singkat (~0,8 dtk)' : 'Short (~0.8s)'}
                      </option>
                      <option value="normal">
                        {lang === 'id' ? 'Normal (~1,5 dtk)' : 'Normal (~1.5s)'}
                      </option>
                      <option value="custom">
                        {lang === 'id' ? 'Kustom (ms)' : 'Custom (ms)'}
                      </option>
                    </select>
                  </div>
                  {settings.chatTypingDelayMode === 'custom' && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        {lang === 'id' ? 'Jeda Kustom (300–5000 ms)' : 'Custom Delay (300–5000 ms)'}
                      </label>
                      <input
                        type="number"
                        min={300}
                        max={5000}
                        step={100}
                        value={settings.chatTypingDelayMs}
                        onChange={(e) =>
                          onUpdateSettings({
                            chatTypingDelayMs: Math.max(
                              300,
                              Math.min(5000, Number(e.target.value) || 1200)
                            ),
                          })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="pt-2 space-y-1">
              <ToggleRow
                label={lang === 'id' ? 'Tampilkan status / bilah progres' : 'Show progress bar'}
                checked={settings.showProgressBar}
                onChange={(v) => onUpdateSettings({ showProgressBar: v })}
              />
              <ToggleRow
                label={lang === 'id' ? 'Acak urutan pertanyaan' : 'Shuffle questions'}
                description={
                  lang === 'id'
                    ? 'Mengacak urutan pertanyaan bagi responden di tiap sesi (pemisah halaman tetap terjaga).'
                    : 'Shuffles question order for respondents per session.'
                }
                checked={settings.shuffleQuestions}
                onChange={(v) => onUpdateSettings({ shuffleQuestions: v })}
              />
              <ToggleRow
                label={
                  lang === 'id'
                    ? 'Sembunyikan nomor pertanyaan untuk responden'
                    : 'Disable question numbers for respondents'
                }
                checked={settings.hideQuestionNumbers}
                onChange={(v) => onUpdateSettings({ hideQuestionNumbers: v })}
              />
            </div>

            <div className="pt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'id' ? 'Label Tombol Kirim' : 'Submit Button Label'}
                </label>
                <input
                  type="text"
                  value={settings.submitButtonLabel || form.submitLabel || ''}
                  onChange={(e) => {
                    onUpdateSettings({ submitButtonLabel: e.target.value });
                    onUpdateSubmitLabel(e.target.value);
                  }}
                  placeholder={lang === 'id' ? 'Kirim Formulir' : 'Submit'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'id' ? 'Teks Tombol Lanjutkan' : 'Forward Button Text'}
                </label>
                <input
                  type="text"
                  value={settings.forwardButtonLabel || ''}
                  onChange={(e) => onUpdateSettings({ forwardButtonLabel: e.target.value })}
                  placeholder={lang === 'id' ? 'Lanjutkan' : 'Next'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'id' ? 'Teks Tombol Kembali' : 'Back Button Text'}
                </label>
                <input
                  type="text"
                  value={settings.backButtonLabel || ''}
                  onChange={(e) => onUpdateSettings({ backButtonLabel: e.target.value })}
                  placeholder={lang === 'id' ? 'Kembali' : 'Back'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
            </div>
          </div>
        )}

        {section === 'submit' && (
          <div className="space-y-4 divide-y divide-slate-100 dark:divide-slate-800">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {lang === 'id' ? 'Layar & Aksi Setelah Pengiriman' : 'Event After Submit'}
              </h3>
            </div>

            <div className="pt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'id' ? 'Judul Konfirmasi' : 'Thank You Title'}
                </label>
                <input
                  type="text"
                  value={settings.thankYouTitle || ''}
                  onChange={(e) => onUpdateSettings({ thankYouTitle: e.target.value })}
                  placeholder={lang === 'id' ? 'Terima kasih!' : 'Thank you!'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'id' ? 'Tautan Tujuan (Opsional)' : 'Link to Site (Optional)'}
                </label>
                <input
                  type="url"
                  value={settings.redirectUrl || ''}
                  onChange={(e) => onUpdateSettings({ redirectUrl: e.target.value })}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'id' ? 'Pesan Konfirmasi Kustom' : 'Custom Thank You Message'}
                </label>
                <textarea
                  rows={2}
                  value={settings.thankYouMessage || ''}
                  onChange={(e) => onUpdateSettings({ thankYouMessage: e.target.value })}
                  placeholder={
                    lang === 'id' ? 'Jawaban Anda telah dicatat.' : 'Your response has been recorded.'
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'id' ? 'Label Tombol Tautan Tujuan' : 'Redirect Button Label'}
                </label>
                <input
                  type="text"
                  value={settings.redirectButtonLabel || ''}
                  onChange={(e) => onUpdateSettings({ redirectButtonLabel: e.target.value })}
                  placeholder={lang === 'id' ? 'Kunjungi Situs' : 'Go to site'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
            </div>

            <div className="pt-2 space-y-1">
              <ToggleRow
                label={
                  lang === 'id'
                    ? 'Sembunyikan tombol "Kirim jawaban lain"'
                    : 'Hide "Submit another response"'
                }
                checked={settings.hideSubmitAnother}
                onChange={(v) => onUpdateSettings({ hideSubmitAnother: v })}
              />
              <ToggleRow
                label={
                  lang === 'id'
                    ? 'Izinkan responden mengedit jawaban setelah dikirim'
                    : 'Allow respondents to edit their responses after submit'
                }
                checked={settings.allowEditAfterSubmit}
                onChange={(v) => onUpdateSettings({ allowEditAfterSubmit: v })}
              />
              <ToggleRow
                label={
                  lang === 'id'
                    ? 'Bagikan ringkasan grafik hasil kepada responden'
                    : 'Show results summary charts to respondents'
                }
                checked={settings.showResultSummaryToRespondents}
                onChange={(v) => onUpdateSettings({ showResultSummaryToRespondents: v })}
              />
              <ToggleRow
                label={
                  lang === 'id'
                    ? 'Tampilkan tombol bagikan formulir di layar selesai'
                    : 'Show Share section after submission'
                }
                checked={settings.showShareSectionAfterSubmit}
                onChange={(v) => onUpdateSettings({ showShareSectionAfterSubmit: v })}
              />
            </div>
          </div>
        )}

        {section === 'keys' && (
          <div className="space-y-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {lang === 'id'
                  ? 'Tautan Personal Sekali-Pakai (Keys for Personal Links)'
                  : 'One-Time Personal Links'}
              </h3>
              <p className="text-xs text-slate-500">
                {lang === 'id'
                  ? 'Buat tautan unik sekali-pakai untuk setiap responden seperti Yandex Forms. Tetap dapat diisi meski formulir tidak dibuka untuk umum, dan otomatis hangus setelah pengiriman pertama.'
                  : 'Create unique one-time links per respondent (Yandex Forms style). Works even when the form is private and expires immediately after submission.'}
              </p>
            </div>

            <ToggleRow
              label={
                lang === 'id'
                  ? 'Aktifkan sistem Kunci Tautan Personal'
                  : 'Enable Personal Links Key system'
              }
              checked={settings.personalKeysEnabled}
              onChange={(v) => onUpdateSettings({ personalKeysEnabled: v })}
            />

            <div className="flex flex-wrap items-end gap-2.5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">
                  {lang === 'id' ? 'Jumlah Tautan' : 'Key Count'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={keyGenCount}
                  onChange={(e) => setKeyGenCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                  className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                />
              </div>
              <div className="flex-1 min-w-[160px] space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">
                  {lang === 'id' ? 'Label Awalan' : 'Label Prefix'}
                </label>
                <input
                  type="text"
                  value={keyPrefix}
                  onChange={(e) => setKeyPrefix(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={handleGenerateKeys}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Buat Tautan Personal' : 'Generate Keys'}</span>
              </button>
            </div>

            {(settings.personalKeys || []).length > 0 && (
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="text-left px-3 py-2 font-semibold">{lang === 'id' ? 'Label' : 'Label'}</th>
                      <th className="text-left px-3 py-2 font-semibold">{lang === 'id' ? 'Kunci' : 'Key'}</th>
                      <th className="text-left px-3 py-2 font-semibold">{lang === 'id' ? 'Status' : 'Status'}</th>
                      <th className="text-right px-3 py-2 font-semibold">{lang === 'id' ? 'Aksi' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(settings.personalKeys || []).map((item) => {
                      const url = buildPersonalUrl(item.key);
                      const isUsed = Boolean(item.usedAt);
                      return (
                        <tr key={item.key}>
                          <td className="px-3 py-2 font-medium text-slate-800 dark:text-slate-200">
                            {item.label || 'Personal'}
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            {item.key}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`text-[11px] font-semibold ${
                                isUsed ? 'text-slate-400' : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {isUsed
                                ? lang === 'id'
                                  ? 'Terpakai'
                                  : 'Used'
                                : lang === 'id'
                                  ? 'Aktif (1x)'
                                  : 'Active (1x)'}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isUsed}
                                onClick={() => {
                                  navigator.clipboard?.writeText(url);
                                  setCopiedKey(item.key);
                                  window.setTimeout(() => setCopiedKey(null), 2000);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                              >
                                {copiedKey === item.key ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>{lang === 'id' ? 'Salin Link' : 'Copy Link'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteKey(item.key)}
                                className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded"
                                title={lang === 'id' ? 'Cabut kunci' : 'Revoke key'}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// Account-Level DB-Synced Future-Form Preferences Panel (NO localStorage!)
// ============================================================================

interface FormPreferencesPanelProps {
  form: FormDataModel;
  accountPreferences?: FormPreferencesConfig;
  syncState?: 'idle' | 'loading' | 'saving' | 'saved' | 'error';
  lang: 'id' | 'en';
  onUpdatePreferences: (patch: Partial<FormPreferencesConfig>) => void;
  onApplyDefaultsToCurrentForm: () => void;
}

export const FormPreferencesPanel: React.FC<FormPreferencesPanelProps> = ({
  form,
  accountPreferences,
  syncState = 'saved',
  lang,
  onUpdatePreferences,
  onApplyDefaultsToCurrentForm,
}) => {
  const prefs = accountPreferences || normalizeFormPreferences(form);
  const [appliedToast, setAppliedToast] = useState(false);

  return (
    <div className="max-w-3xl mx-auto p-4 sm:p-6 space-y-5" data-testid="form-preferences-panel">
      <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-4 flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <Database className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {lang === 'id'
                ? 'Preferensi Default Formulir Baru ke Depannya (Tersinkron di Basis Data Akun)'
                : 'Future New-Form Default Preferences (Synced to Account Database)'}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {lang === 'id'
                ? 'Semua konfigurasi di tab ini disimpan di basis data akun Anda (bukan localStorage) dan otomatis diterapkan untuk setiap formulir baru yang dibuat setelah perubahan ini, serta setiap pertanyaan baru yang Anda tambahkan. Formulir lama yang sudah ada tidak diubah secara otomatis.'
                : 'Preferences here are stored in your account database (never localStorage) and automatically apply to every new form created going forward plus every new question you add. Existing forms remain unchanged unless you apply manually.'}
            </p>
          </div>
        </div>
        <span
          data-testid="form-preferences-sync-badge"
          className={`shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-md border ${
            syncState === 'saving' || syncState === 'loading'
              ? 'border-blue-300 text-blue-700 bg-white dark:bg-slate-900 dark:border-blue-800 dark:text-blue-300'
              : syncState === 'error'
                ? 'border-amber-300 text-amber-700 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300'
                : 'border-emerald-300 text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
          }`}
        >
          {syncState === 'loading'
            ? lang === 'id'
              ? 'Memuat...'
              : 'Loading...'
            : syncState === 'saving'
              ? lang === 'id'
                ? 'Menyimpan...'
                : 'Saving...'
              : syncState === 'error'
                ? lang === 'id'
                  ? 'Gagal Sinkron'
                  : 'Sync Issue'
                : lang === 'id'
                  ? 'Tersinkron ke DB'
                  : 'Synced to DB'}
        </span>
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5 divide-y divide-slate-100 dark:divide-slate-800">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {lang === 'id'
              ? 'Default untuk Formulir Baru & Pertanyaan Baru'
              : 'Defaults for New Forms & New Questions'}
          </h3>
          <p className="text-xs text-slate-500">
            {lang === 'id'
              ? 'Berlaku untuk setiap formulir baru yang dibuat setelah pengaturan ini diubah, serta untuk setiap pertanyaan baru yang ditambahkan.'
              : 'Applies to every newly created form after changing these defaults, as well as newly added questions.'}
          </p>
        </div>

        <div className="pt-2 space-y-1">
          <ToggleRow
            label={
              lang === 'id'
                ? 'Kumpulkan alamat email secara default (formulir baru)'
                : 'Collect email addresses by default (new forms)'
            }
            description={
              lang === 'id'
                ? 'Setiap formulir baru yang dibuat ke depannya akan mengaktifkan kolom pengumpulan email secara otomatis.'
                : 'Every new form created going forward will enable email collection automatically.'
            }
            checked={prefs.defaultCollectEmail}
            onChange={(v) => onUpdatePreferences({ defaultCollectEmail: v })}
          />

          <ToggleRow
            label={
              lang === 'id'
                ? 'Buat pertanyaan baru wajib diisi secara default'
                : 'Make new questions required by default'
            }
            description={
              lang === 'id'
                ? 'Setiap pertanyaan baru yang ditambahkan akan otomatis bertanda Wajib (*).'
                : 'Every newly added question will be marked Required automatically.'
            }
            checked={prefs.defaultQuestionRequired}
            onChange={(v) => onUpdatePreferences({ defaultQuestionRequired: v })}
          />

          <ToggleRow
            label={
              lang === 'id'
                ? 'Aktifkan sub-deskripsi pada setiap pertanyaan baru'
                : 'Enable question subtitle/description by default'
            }
            description={
              lang === 'id'
                ? 'Membuka kolom deskripsi opsional secara otomatis saat menambah pertanyaan baru.'
                : 'Automatically shows the optional description input on new questions.'
            }
            checked={prefs.defaultShowQuestionDescription}
            onChange={(v) => onUpdatePreferences({ defaultShowQuestionDescription: v })}
          />

          <ToggleRow
            label={
              lang === 'id'
                ? 'Aktifkan simpan otomatis draf jawaban secara default (semua formulir baru)'
                : 'Enable auto-save respondent drafts by default (all new forms)'
            }
            description={
              lang === 'id'
                ? 'Menyimpan jawaban responden yang login di cloud lintas perangkat & responden tamu di perangkat lokal secara default. Tetap bisa diatur on/off per formulir maupun per pertanyaan.'
                : 'Auto-saves signed-in respondent answers in cloud sync and guest answers locally by default. Can still be toggled per form or per question.'
            }
            checked={prefs.defaultAllowSaveDraft}
            onChange={(v) => onUpdatePreferences({ defaultAllowSaveDraft: v })}
          />
        </div>

        <div className="pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {lang === 'id' ? 'Nilai Poin Kuis Default' : 'Default Quiz Point Value'}
            </label>
            <input
              type="number"
              min={0}
              max={1000}
              data-testid="form-pref-default-points"
              value={prefs.defaultQuizPoints}
              onChange={(e) =>
                onUpdatePreferences({
                  defaultQuizPoints: Math.max(0, Math.min(1000, Number(e.target.value) || 0)),
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {lang === 'id' ? 'Mode Visualisasi Default (Formulir Baru)' : 'Default Visualization Mode (New Forms)'}
            </label>
            <select
              data-testid="form-pref-default-viz-mode"
              value={prefs.defaultVisualizationMode}
              onChange={(e) =>
                onUpdatePreferences({
                  defaultVisualizationMode: e.target.value as FormVisualizationMode,
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            >
              <option value="single_page">
                {lang === 'id' ? 'Satu Halaman' : 'One Page'}
              </option>
              <option value="paged">
                {lang === 'id' ? 'Multi-Halaman (Break Paging)' : 'Multi-Page Break'}
              </option>
              <option value="one_by_one">
                {lang === 'id' ? '1:1 Fokus (Typeform)' : '1:1 Focus (Typeform)'}
              </option>
              <option value="chat_bubble">
                {lang === 'id' ? 'Gelembung Chat Interaktif' : 'Interactive Chat Bubble'}
              </option>
            </select>
          </div>
        </div>

        {prefs.defaultVisualizationMode === 'chat_bubble' && (
          <div className="pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {lang === 'id'
                  ? 'Mode Jeda Mengetik Chat Default'
                  : 'Default Chat Typing Delay Mode'}
              </label>
              <select
                data-testid="form-pref-default-chat-delay-mode"
                value={prefs.defaultChatTypingDelayMode}
                onChange={(e) =>
                  onUpdatePreferences({
                    defaultChatTypingDelayMode: e.target.value as FormChatTypingDelayMode,
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                <option value="auto">
                  {lang === 'id' ? 'Otomatis (Ikut panjang teks)' : 'Auto (Follows text length)'}
                </option>
                <option value="short">
                  {lang === 'id' ? 'Singkat (~0,8 dtk)' : 'Short (~0.8s)'}
                </option>
                <option value="normal">
                  {lang === 'id' ? 'Normal (~1,5 dtk)' : 'Normal (~1.5s)'}
                </option>
                <option value="custom">
                  {lang === 'id' ? 'Kustom (ms)' : 'Custom (ms)'}
                </option>
              </select>
            </div>
            {prefs.defaultChatTypingDelayMode === 'custom' && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'id' ? 'Durasi Jeda Kustom (ms)' : 'Custom Delay (ms)'}
                </label>
                <input
                  type="number"
                  min={300}
                  max={5000}
                  step={100}
                  data-testid="form-pref-default-chat-delay-ms"
                  value={prefs.defaultChatTypingDelayMs}
                  onChange={(e) =>
                    onUpdatePreferences({
                      defaultChatTypingDelayMs: Math.max(
                        300,
                        Math.min(5000, Number(e.target.value) || 1200)
                      ),
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
                />
              </div>
            )}
          </div>
        )}

        <div className="pt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-slate-500">
            {lang === 'id'
              ? 'Default di atas otomatis berlaku untuk formulir baru ke depannya. Ingin menerapkannya juga ke formulir yang sedang dibuka saat ini?'
              : 'Defaults above apply automatically to newly created forms going forward. Apply them to the currently open form as well?'}
          </p>
          <button
            type="button"
            data-testid="form-pref-apply-current-btn"
            onClick={() => {
              onApplyDefaultsToCurrentForm();
              setAppliedToast(true);
              window.setTimeout(() => setAppliedToast(false), 2000);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold shrink-0 hover:opacity-90 cursor-pointer"
          >
            {appliedToast ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : null}
            <span>
              {appliedToast
                ? lang === 'id'
                  ? 'Diterapkan'
                  : 'Applied'
                : lang === 'id'
                  ? 'Terapkan ke Formulir Ini'
                  : 'Apply to This Form'}
            </span>
          </button>
        </div>
      </section>
    </div>
  );
};
