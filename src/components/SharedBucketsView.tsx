import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  FilePlus2,
  FolderKanban,
  FolderOpen,
  Mail,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  DeskDocType,
  DeskDocument,
  DocProfileMode,
  Language,
  SharedBucket,
  TeamGroup,
} from '../types/desk';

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
  onUpdateBucket?: (
    bucketId: string,
    payload: {
      name: string;
      description: string;
      color: string;
      memberEmails: string[];
      memberGroupIds: string[];
    }
  ) => Promise<void>;
  onDeleteBucket: (id: string) => Promise<void>;
  onOpenDoc: (doc: DeskDocument) => void;
  onCreateDocInBucket: (
    bucketId: string,
    type: DeskDocType,
    docsProfile?: DocProfileMode
  ) => Promise<void>;
}

const BUCKET_COLORS = ['#2563eb', '#0d9488', '#7c3aed', '#ea580c', '#db2777', '#16a34a'];

export const SharedBucketsView: React.FC<SharedBucketsViewProps> = ({
  buckets,
  documents,
  availableGroups,
  lang,
  onCreateBucket,
  onUpdateBucket,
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

  // Edit permissions & metadata state for existing bucket
  const [editingBucketId, setEditingBucketId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editColor, setEditColor] = useState(BUCKET_COLORS[0]);
  const [editMemberEmails, setEditMemberEmails] = useState<string[]>([]);
  const [editNewEmailInput, setEditNewEmailInput] = useState('');
  const [editGroupIds, setEditGroupIds] = useState<string[]>([]);
  const [editBusy, setEditBusy] = useState(false);

  // Inline 3-profile chooser when clicking "+ Docs" inside a Shared Bucket
  const [showDocsProfileMenu, setShowDocsProfileMenu] = useState(false);

  const selectedBucket = useMemo(
    () => buckets.find((b) => b.id === selectedBucketId) || buckets[0] || null,
    [buckets, selectedBucketId]
  );

  useEffect(() => {
    if (!selectedBucket) {
      setEditingBucketId(null);
      setShowDocsProfileMenu(false);
      return;
    }
    if (editingBucketId && editingBucketId !== selectedBucket.id) {
      const target = buckets.find((b) => b.id === editingBucketId);
      if (target) {
        setEditName(target.name);
        setEditDescription(target.description);
        setEditColor(target.color);
        setEditMemberEmails([...target.memberEmails]);
        setEditGroupIds([...target.memberGroupIds]);
      }
    }
  }, [buckets, editingBucketId, selectedBucket]);

  const startEditingBucket = (bucket: SharedBucket) => {
    setSelectedBucketId(bucket.id);
    setEditingBucketId(bucket.id);
    setEditName(bucket.name);
    setEditDescription(bucket.description || '');
    setEditColor(bucket.color || BUCKET_COLORS[0]);
    setEditMemberEmails([...bucket.memberEmails]);
    setEditNewEmailInput('');
    setEditGroupIds([...bucket.memberGroupIds]);
  };

  const handleAddEditEmails = () => {
    if (!editNewEmailInput.trim()) return;
    const parsed = editNewEmailInput
      .split(/[\s,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.includes('@') && s.length >= 5);
    if (parsed.length === 0) return;
    setEditMemberEmails((prev) => Array.from(new Set([...prev, ...parsed])));
    setEditNewEmailInput('');
  };

  const handleSaveBucketEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBucketId || !onUpdateBucket || !editName.trim()) return;
    setEditBusy(true);
    try {
      const extraFromInput = editNewEmailInput
        .split(/[\s,;]+/)
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.includes('@') && s.length >= 5);
      const finalEmails = Array.from(new Set([...editMemberEmails, ...extraFromInput]));
      await onUpdateBucket(editingBucketId, {
        name: editName.trim(),
        description: editDescription.trim(),
        color: editColor,
        memberEmails: finalEmails,
        memberGroupIds: editGroupIds,
      });
      setEditNewEmailInput('');
      setEditingBucketId(null);
    } finally {
      setEditBusy(false);
    }
  };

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
        .map((s) => s.trim().toLowerCase())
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
                ? 'Ruang penyimpanan kolaboratif tim (seperti Google Shared Drive). Tambahkan atau ubah izin anggota via email SSO atau VZ Groups kapan saja.'
                : 'Collaborative team drives. Add or edit member permissions via SSO email or VZ Groups anytime.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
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
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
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
                  className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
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
                className="px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {lang === 'id' ? 'Batal' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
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
                    <div className="flex items-center gap-1 shrink-0">
                      {onUpdateBucket && (
                        <button
                          type="button"
                          data-testid={`edit-bucket-btn-${bucket.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            startEditingBucket(bucket);
                          }}
                          title={lang === 'id' ? 'Edit izin & anggota ember' : 'Edit bucket permissions & members'}
                          aria-label={`Edit izin ember ${bucket.name}`}
                          className="p-1 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteBucket(bucket.id);
                        }}
                        aria-label={`Hapus ember ${bucket.name}`}
                        className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {bucket.description && (
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">{bucket.description}</p>
                  )}
                  <div className="flex items-center justify-between gap-3 mt-2.5 text-[11px] text-slate-500">
                    <div className="flex items-center gap-3">
                      <span>{count} berkas</span>
                      <span>
                        {bucket.memberEmails.length} email · {bucket.memberGroupIds.length} grup
                      </span>
                    </div>
                    {onUpdateBucket && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          startEditingBucket(bucket);
                        }}
                        className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        {lang === 'id' ? 'Kelola Izin' : 'Permissions'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          {selectedBucket ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <FolderOpen className="w-4 h-4 text-blue-600 shrink-0" />
                      <span className="truncate">{selectedBucket.name}</span>
                    </h2>
                    {onUpdateBucket && (
                      <button
                        type="button"
                        data-testid="bucket-edit-permissions-toggle"
                        onClick={() =>
                          editingBucketId === selectedBucket.id
                            ? setEditingBucketId(null)
                            : startEditingBucket(selectedBucket)
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          editingBucketId === selectedBucket.id
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60 hover:bg-blue-100'
                        }`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>
                          {editingBucketId === selectedBucket.id
                            ? lang === 'id'
                              ? 'Tutup Editor Izin'
                              : 'Close Permissions'
                            : lang === 'id'
                            ? 'Edit Izin & Anggota'
                            : 'Edit Permissions & Members'}
                        </span>
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {lang === 'id' ? 'Pemilik' : 'Owner'}: {selectedBucket.ownerName} ·{' '}
                    {lang === 'id' ? 'Anggota Email' : 'Email Members'}:{' '}
                    {selectedBucket.memberEmails.length > 0
                      ? selectedBucket.memberEmails.join(', ')
                      : lang === 'id'
                      ? 'Hanya pemilik & grup terhubung'
                      : 'Owner & attached groups only'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 relative">
                  {/* VZ Docs button with inline 3-profile selector */}
                  <div className="relative">
                    <button
                      type="button"
                      data-testid="bucket-create-docs-btn"
                      onClick={() => setShowDocsProfileMenu((prev) => !prev)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800/60 text-xs font-semibold text-blue-700 dark:text-blue-300 cursor-pointer"
                    >
                      <FilePlus2 className="w-3.5 h-3.5 text-blue-600" />
                      <span>+ Docs (3 Mode)</span>
                    </button>
                    {showDocsProfileMenu && (
                      <div className="absolute right-0 sm:left-0 mt-1.5 w-64 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-2 z-30 space-y-1">
                        <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          {lang === 'id' ? 'Pilih Profil VZ Docs:' : 'Select VZ Docs Profile:'}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setShowDocsProfileMenu(false);
                            void onCreateDocInBucket(selectedBucket.id, 'docs', 'flexi');
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/50 text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-between cursor-pointer"
                        >
                          <span>1. VZDocs Flexi (3 Mode)</span>
                          <span className="text-[10px] font-mono text-blue-600">Recommended</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowDocsProfileMenu(false);
                            void onCreateDocInBucket(selectedBucket.id, 'docs', 'fixed_md');
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center justify-between cursor-pointer"
                        >
                          <span>2. Fixed Simplified (.md)</span>
                          <span className="text-[10px] font-mono">Auto-MD</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowDocsProfileMenu(false);
                            void onCreateDocInBucket(selectedBucket.id, 'docs', 'fixed_complex');
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-xs font-semibold text-indigo-700 dark:text-indigo-300 flex items-center justify-between cursor-pointer"
                        >
                          <span>3. Fixed Complex (Non-.md)</span>
                          <span className="text-[10px] font-mono">Rich Docs</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {(['sheets', 'presentations', 'forms'] as DeskDocType[]).map((dt) => (
                    <button
                      key={dt}
                      type="button"
                      onClick={() => void onCreateDocInBucket(selectedBucket.id, dt)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <FilePlus2 className="w-3.5 h-3.5 text-blue-600" />
                      <span className="capitalize">+ {dt}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Edit Bucket Permissions & Members Panel */}
              {editingBucketId === selectedBucket.id && onUpdateBucket && (
                <form
                  onSubmit={handleSaveBucketEdits}
                  data-testid="bucket-permissions-editor-form"
                  className="rounded-xl border border-blue-200 dark:border-blue-800/70 bg-blue-50/40 dark:bg-blue-950/20 p-4 space-y-3.5"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-blue-800 dark:text-blue-300 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4" />
                      {lang === 'id'
                        ? `Edit Izin, Anggota & Detail Ember — ${selectedBucket.name}`
                        : `Edit Bucket Permissions, Members & Details — ${selectedBucket.name}`}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setEditingBucketId(null)}
                      className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        {lang === 'id' ? 'Nama Ember' : 'Bucket Name'}
                      </label>
                      <input
                        type="text"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        {lang === 'id' ? 'Deskripsi' : 'Description'}
                      </label>
                      <input
                        type="text"
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      <Mail className="w-3.5 h-3.5 inline mr-1" />
                      {lang === 'id'
                        ? 'Daftar Email SSO Anggota (Akses Baca & Edit Kolaboratif)'
                        : 'Member SSO Emails (Collaborative Read & Edit Access)'}
                    </label>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {editMemberEmails.length === 0 ? (
                        <span className="text-[11px] text-slate-400 italic">
                          {lang === 'id'
                            ? 'Belum ada email anggota individu ditambahkan.'
                            : 'No individual member emails added yet.'}
                        </span>
                      ) : (
                        editMemberEmails.map((email) => (
                          <span
                            key={email}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-700 dark:text-slate-200"
                          >
                            <span>{email}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setEditMemberEmails((prev) => prev.filter((item) => item !== email))
                              }
                              aria-label={`Hapus ${email}`}
                              className="text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))
                      )}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        data-testid="bucket-edit-add-email-input"
                        value={editNewEmailInput}
                        onChange={(e) => setEditNewEmailInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddEditEmails();
                          }
                        }}
                        placeholder={
                          lang === 'id'
                            ? 'Ketik email SSO baru (pisahkan koma) lalu klik + Tambah Email...'
                            : 'Type new SSO email(s) and click + Add Email...'
                        }
                        className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={handleAddEditEmails}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 text-white text-xs font-semibold shrink-0 cursor-pointer"
                      >
                        {lang === 'id' ? '+ Tambah Email' : '+ Add Email'}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      <Users className="w-3.5 h-3.5 inline mr-1" />
                      {lang === 'id' ? 'Grup Terhubung (VZ Groups)' : 'Attached VZ Groups'}
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {availableGroups.length === 0 ? (
                        <span className="text-xs text-slate-400">
                          {lang === 'id' ? 'Belum ada grup di VZ Groups.' : 'No VZ Groups available.'}
                        </span>
                      ) : (
                        availableGroups.map((g) => {
                          const active = editGroupIds.includes(g.id);
                          return (
                            <button
                              key={g.id}
                              type="button"
                              onClick={() =>
                                setEditGroupIds((prev) =>
                                  active ? prev.filter((id) => id !== g.id) : [...prev, g.id]
                                )
                              }
                              className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
                                active
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {g.name} ({g.members.length})
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-1.5">
                      {BUCKET_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setEditColor(c)}
                          aria-label={`Warna ${c}`}
                          className={`w-5 h-5 rounded-full border-2 cursor-pointer ${
                            editColor === c
                              ? 'border-slate-900 dark:border-white scale-110'
                              : 'border-transparent'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingBucketId(null)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                      >
                        {lang === 'id' ? 'Batal' : 'Cancel'}
                      </button>
                      <button
                        type="submit"
                        data-testid="bucket-save-permissions-btn"
                        disabled={editBusy}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>
                          {editBusy
                            ? lang === 'id'
                              ? 'Menyimpan...'
                              : 'Saving...'
                            : lang === 'id'
                            ? 'Simpan Perubahan Izin'
                            : 'Save Permission Changes'}
                        </span>
                      </button>
                    </div>
                  </div>
                </form>
              )}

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
                      className="w-full text-left py-3 px-2 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl flex items-center justify-between gap-3 cursor-pointer"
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
