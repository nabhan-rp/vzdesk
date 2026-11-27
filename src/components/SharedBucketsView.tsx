import React, { useMemo, useState } from 'react';
import { FolderKanban, Plus, Users, Trash2, FilePlus2, Mail, FolderOpen } from 'lucide-react';
import type { DeskDocType, DeskDocument, Language, SharedBucket, TeamGroup } from '../types/desk';

interface SharedBucketsViewProps {
  buckets: SharedBucket[];
  documents: DeskDocument[];
  availableGroups: TeamGroup[];
  lang: Language;
  onCreateBucket: (payload: {
    name: string;
    description: string;
    color: string;
    memberEmails: string[];
    memberGroupIds: string[];
  }) => Promise<void>;
  onDeleteBucket: (id: string) => Promise<void>;
  onOpenDoc: (doc: DeskDocument) => void;
  onCreateDocInBucket: (bucketId: string, type: DeskDocType) => Promise<void>;
}

const BUCKET_COLORS = ['#2563eb', '#0d9488', '#7c3aed', '#ea580c', '#db2777', '#16a34a'];

export const SharedBucketsView: React.FC<SharedBucketsViewProps> = ({
  buckets,
  documents,
  availableGroups,
  lang,
  onCreateBucket,
  onDeleteBucket,
  onOpenDoc,
  onCreateDocInBucket,
}) => {
  const [creating, setCreating] = useState(false);
  const [selectedBucketId, setSelectedBucketId] = useState<string | null>(buckets[0]?.id || null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(BUCKET_COLORS[0]);
  const [emailInput, setEmailInput] = useState('');
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const selectedBucket = useMemo(
    () => buckets.find((b) => b.id === selectedBucketId) || buckets[0] || null,
    [buckets, selectedBucketId]
  );

  const bucketDocs = useMemo(
    () =>
      selectedBucket
        ? documents.filter((d) => !d.deletedAt && d.sharedBucketId === selectedBucket.id)
        : [],
    [documents, selectedBucket]
  );

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const memberEmails = emailInput
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter((s) => s.includes('@'));
      await onCreateBucket({
        name: name.trim(),
        description: description.trim(),
        color,
        memberEmails,
        memberGroupIds: selectedGroupIds,
      });
      setName('');
      setDescription('');
      setEmailInput('');
      setSelectedGroupIds([]);
      setCreating(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <FolderKanban className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              {lang === 'id' ? 'Ember Bersama (Shared Buckets)' : 'Shared Buckets (Collaborative Drives)'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {lang === 'id'
                ? 'Ruang penyimpanan kolaboratif tim (seperti Google Shared Drive). Tambahkan anggota via email SSO atau VZ Groups.'
                : 'Collaborative team drives. Add members manually by SSO email or via VZ Groups.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{lang === 'id' ? 'Buat Ember Bersama' : 'New Shared Bucket'}</span>
        </button>
      </div>

      {creating && (
        <form
          onSubmit={handleSubmitCreate}
          className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900 rounded-2xl p-5 space-y-4 shadow-sm"
        >
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            {lang === 'id' ? 'Buat Ember Bersama Baru' : 'Create New Shared Bucket'}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {lang === 'id' ? 'Nama Ember' : 'Bucket Name'}
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Tim Riset Skripsi 2026"
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {lang === 'id' ? 'Deskripsi Singkat' : 'Short Description'}
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Dokumen & data kolaborasi lintas divisi"
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                <Mail className="w-3.5 h-3.5 inline mr-1" />
                {lang === 'id'
                  ? 'Email Anggota (pisahkan koma/spasi)'
                  : 'Member Emails (comma/space separated)'}
              </label>
              <input
                type="text"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="rekan1@gmail.com, rekan2@vz.gay"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                <Users className="w-3.5 h-3.5 inline mr-1" />
                {lang === 'id' ? 'Hubungkan Grup (VZ Groups)' : 'Attach VZ Groups'}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {availableGroups.length === 0 ? (
                  <span className="text-xs text-slate-400">
                    {lang === 'id' ? 'Belum ada grup di VZ Groups.' : 'No VZ Groups yet.'}
                  </span>
                ) : (
                  availableGroups.map((g) => {
                    const active = selectedGroupIds.includes(g.id);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() =>
                          setSelectedGroupIds((prev) =>
                            active ? prev.filter((id) => id !== g.id) : [...prev, g.id]
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {g.name} ({g.members.length})
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-1.5">
              {BUCKET_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Warna ${c}`}
                  className={`w-6 h-6 rounded-full border-2 ${
                    color === c ? 'border-slate-900 dark:border-white scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                {lang === 'id' ? 'Batal' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                {busy ? 'Menyimpan...' : lang === 'id' ? 'Simpan Ember' : 'Create Bucket'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="space-y-2.5">
          {buckets.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center">
              <p className="text-xs text-slate-500">
                {lang === 'id'
                  ? 'Belum ada Ember Bersama. Klik "Buat Ember Bersama" untuk mulai berkolaborasi.'
                  : 'No Shared Buckets yet. Click "New Shared Bucket" to start.'}
              </p>
            </div>
          ) : (
            buckets.map((bucket) => {
              const active = selectedBucket?.id === bucket.id;
              const count = documents.filter((d) => !d.deletedAt && d.sharedBucketId === bucket.id).length;
              return (
                <div
                  key={bucket.id}
                  onClick={() => setSelectedBucketId(bucket.id)}
                  className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                    active
                      ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30 shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0"
                        style={{ backgroundColor: bucket.color }}
                      />
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {bucket.name}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteBucket(bucket.id);
                      }}
                      aria-label={`Hapus ember ${bucket.name}`}
                      className="p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {bucket.description && (
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">{bucket.description}</p>
                  )}
                  <div className="flex items-center gap-3 mt-2.5 text-[11px] text-slate-500">
                    <span>{count} berkas</span>
                    <span>
                      {bucket.memberEmails.length} email · {bucket.memberGroupIds.length} grup
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          {selectedBucket ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <FolderOpen className="w-4 h-4 text-blue-600" />
                    {selectedBucket.name}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Pemilik: {selectedBucket.ownerName} · Anggota:{' '}
                    {selectedBucket.memberEmails.length > 0
                      ? selectedBucket.memberEmails.join(', ')
                      : 'Hanya pemilik & grup terhubung'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(['docs', 'sheets', 'presentations', 'forms'] as DeskDocType[]).map((dt) => (
                    <button
                      key={dt}
                      type="button"
                      onClick={() => onCreateDocInBucket(selectedBucket.id, dt)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-xs font-medium text-slate-700 dark:text-slate-200"
                    >
                      <FilePlus2 className="w-3.5 h-3.5 text-blue-600" />
                      <span className="capitalize">+ {dt}</span>
                    </button>
                  ))}
                </div>
              </div>

              {bucketDocs.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  {lang === 'id'
                    ? 'Belum ada berkas di Ember Bersama ini. Gunakan tombol di atas untuk membuat berkas kolaborasi pertama.'
                    : 'No files in this Shared Bucket yet. Use the buttons above to create the first file.'}
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {bucketDocs.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => onOpenDoc(doc)}
                      className="w-full text-left py-3 px-2 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {doc.title}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {doc.type.toUpperCase()} · Oleh {doc.ownerName} · Diperbarui{' '}
                          {new Date(doc.updatedAt).toLocaleDateString('id-ID')}
                        </div>
                      </div>
                      <span className="text-xs font-medium text-blue-600 shrink-0">Buka →</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="py-16 text-center text-xs text-slate-400">
              {lang === 'id'
                ? 'Pilih atau buat Ember Bersama di sisi kiri.'
                : 'Select or create a Shared Bucket on the left.'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
