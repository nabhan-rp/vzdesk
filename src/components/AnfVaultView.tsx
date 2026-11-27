import { useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileKey2,
  FolderOpen,
  KeyRound,
  Lock,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import type { useAnfVault } from '../hooks/useAnfVault';
import type { DeskDocument, Language } from '../types/desk';
import { copyTextToClipboard } from '../utils/browserCompat';
import { downloadBlobFile } from '../utils/download';
import {
  ANF_EXTENSION,
  decryptUniversalVault,
  encryptBytesToAnf,
  encryptMultipleToDoubleZipAnf,
  extractAndDecryptZipArchive,
  inspectEncryptedBytes,
  serializeDeskDocumentForAnf,
  type AnfContainerMode,
  type DecryptedVaultResult,
  type DetectedContainerInfo,
  type RestoredDeskDocument,
} from '../utils/vaultCrypto';

type VaultHandle = ReturnType<typeof useAnfVault>;
type VaultViewTab = 'encrypt' | 'decrypt' | 'keys';

interface EncryptedOutputItem {
  id: string;
  outputFileName: string;
  originalLabel: string;
  mode: AnfContainerMode;
  isDoubleArchive: boolean;
  innerCount?: number;
  size: number;
  bytes: Uint8Array;
}

interface AnfVaultViewProps {
  lang: Language;
  documents: DeskDocument[];
  vault: VaultHandle;
  onRestoreDeskDocument: (restored: RestoredDeskDocument) => Promise<void>;
  onBackWorkspace: () => void;
}

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

function formatKindLabel(kind: DetectedContainerInfo['kind'], lang: Language): string {
  switch (kind) {
    case 'vz-anf-standard':
      return lang === 'id' ? 'VZ .anf Standar (v1)' : 'VZ .anf Standard (v1)';
    case 'vz-anf-polyglot':
      return lang === 'id' ? 'VZ .anf Polyglot Stealth (v1)' : 'VZ .anf Polyglot Stealth (v1)';
    case 'legacy-cvp-standard':
      return lang === 'id' ? 'CipherVault Pro .cvp Standar (Legacy)' : 'CipherVault Pro .cvp Standard (Legacy)';
    case 'legacy-cvp-polyglot':
      return lang === 'id' ? 'CipherVault Pro .cvp Polyglot (Legacy)' : 'CipherVault Pro .cvp Polyglot (Legacy)';
    case 'legacy-enc-v1':
      return lang === 'id' ? 'VZ Desk .enc v1 (Legacy)' : 'VZ Desk .enc v1 (Legacy)';
  }
}

export function AnfVaultView({
  lang,
  documents,
  vault,
  onRestoreDeskDocument,
  onBackWorkspace,
}: AnfVaultViewProps) {
  const docCopy = DESK_COPY[lang].docTypes;
  const isId = lang === 'id';

  const [activeTab, setActiveTab] = useState<VaultViewTab>('encrypt');

  // --- Encrypt State ---
  const [encKeySource, setEncKeySource] = useState<'mnemonic' | 'custom'>(
    vault.status === 'unlocked' ? 'mnemonic' : 'custom'
  );
  const [encPassphrase, setEncPassphrase] = useState('');
  const [showEncPass, setShowEncPass] = useState(false);
  const [encMode, setEncMode] = useState<AnfContainerMode>('standard');
  const [doubleZipArchive, setDoubleZipArchive] = useState(false);
  const [archiveName, setArchiveName] = useState('vz-desk-arsip');
  const [docSearch, setDocSearch] = useState('');
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [externalFiles, setExternalFiles] = useState<File[]>([]);
  const [encBusy, setEncBusy] = useState(false);
  const [encProgress, setEncProgress] = useState(0);
  const [encError, setEncError] = useState<string | null>(null);
  const [encOutputs, setEncOutputs] = useState<EncryptedOutputItem[]>([]);
  const extFileInputRef = useRef<HTMLInputElement | null>(null);

  // --- Decrypt State ---
  const [decKeySource, setDecKeySource] = useState<'mnemonic' | 'custom'>(
    vault.status === 'unlocked' ? 'mnemonic' : 'custom'
  );
  const [decPassphrase, setDecPassphrase] = useState('');
  const [showDecPass, setShowDecPass] = useState(false);
  const [decFileName, setDecFileName] = useState('');
  const [decBuffer, setDecBuffer] = useState<ArrayBuffer | null>(null);
  const [detectedInfo, setDetectedInfo] = useState<DetectedContainerInfo | null>(null);
  const [decBusy, setDecBusy] = useState(false);
  const [decError, setDecError] = useState<string | null>(null);
  const [decResult, setDecResult] = useState<DecryptedVaultResult | null>(null);
  const [archiveItems, setArchiveItems] = useState<DecryptedVaultResult[] | null>(null);
  const [extractingArchive, setExtractingArchive] = useState(false);
  const [restoringKey, setRestoringKey] = useState<string | null>(null);
  const [decNotice, setDecNotice] = useState<string | null>(null);
  const decFileInputRef = useRef<HTMLInputElement | null>(null);

  // --- Keys & PIN State ---
  const [keyActionMode, setKeyActionMode] = useState<'pin' | 'import'>('pin');
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [importPhrase, setImportPhrase] = useState('');
  const [revealWords, setRevealWords] = useState(false);
  const [copiedWords, setCopiedWords] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [keySuccess, setKeySuccess] = useState<string | null>(null);

  const filteredDocs = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.folder.toLowerCase().includes(q) ||
        docCopy[d.type].label.toLowerCase().includes(q)
    );
  }, [documents, docSearch, docCopy]);

  const totalSelectedItems = selectedDocIds.length + externalFiles.length;

  const toggleDocSelection = (docId: string) => {
    setSelectedDocIds((prev) => {
      const next = prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId];
      if (next.length + externalFiles.length >= 2) {
        setDoubleZipArchive(true);
      }
      return next;
    });
  };

  const handleAddExternalFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const incoming = Array.from(files);
    setExternalFiles((prev) => {
      const next = [...prev, ...incoming];
      if (selectedDocIds.length + next.length >= 2) {
        setDoubleZipArchive(true);
      }
      return next;
    });
  };

  const resolveActivePassphrase = (source: 'mnemonic' | 'custom', customValue: string): string => {
    if (source === 'mnemonic') {
      if (!vault.vaultPassphrase) {
        throw new Error(
          isId
            ? 'Brankas 12-kata sedang terkunci. Buka kunci dengan PIN di tab "Kunci 12-Kata & PIN" atau pilih Passphrase Kustom.'
            : '12-word vault is locked. Unlock with PIN in the "12-Word Key & PIN" tab or switch to Custom Passphrase.'
        );
      }
      return vault.vaultPassphrase;
    }
    const clean = customValue.trim();
    if (clean.length < 4) {
      throw new Error(
        isId
          ? 'Masukkan passphrase kustom minimal 4 karakter.'
          : 'Enter a custom passphrase of at least 4 characters.'
      );
    }
    return clean;
  };

  const handleRunEncryption = async (e: React.FormEvent) => {
    e.preventDefault();
    setEncError(null);
    if (totalSelectedItems === 0) {
      setEncError(
        isId
          ? 'Pilih minimal 1 dokumen VZ Desk atau unggah berkas eksternal.'
          : 'Select at least 1 VZ Desk document or upload an external file.'
      );
      return;
    }

    let activePass: string;
    try {
      activePass = resolveActivePassphrase(encKeySource, encPassphrase);
    } catch (err) {
      setEncError(err instanceof Error ? err.message : 'Invalid key');
      return;
    }

    setEncBusy(true);
    setEncProgress(8);
    try {
      const entries: Array<{
        bytes: Uint8Array;
        fileName: string;
        mimeType: string;
        vzDocType?: DeskDocument['type'];
        vzDocTitle?: string;
        displayLabel: string;
      }> = [];

      for (const id of selectedDocIds) {
        const doc = documents.find((d) => d.id === id);
        if (!doc) continue;
        const serialized = serializeDeskDocumentForAnf(doc);
        entries.push({
          bytes: serialized.bytes,
          fileName: serialized.fileName,
          mimeType: serialized.mimeType,
          vzDocType: serialized.vzDocType,
          vzDocTitle: serialized.vzDocTitle,
          displayLabel: `${doc.title} (${docCopy[doc.type].label})`,
        });
      }

      for (const file of externalFiles) {
        const buf = await file.arrayBuffer();
        entries.push({
          bytes: new Uint8Array(buf),
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          displayLabel: file.name,
        });
      }

      const created: EncryptedOutputItem[] = [];
      if (doubleZipArchive) {
        const archive = await encryptMultipleToDoubleZipAnf(entries, activePass, {
          archiveName: archiveName.trim() || 'vz-desk-arsip',
          mode: encMode,
          onProgress: (pct) => setEncProgress(pct),
        });
        created.push({
          id: `anf-${Date.now()}-zip`,
          outputFileName: archive.outputFileName,
          originalLabel: isId
            ? `Arsip ZIP Ganda (${archive.innerFiles.length} berkas)`
            : `Double-Encrypted ZIP (${archive.innerFiles.length} files)`,
          mode: encMode,
          isDoubleArchive: true,
          innerCount: archive.innerFiles.length,
          size: archive.bytes.byteLength,
          bytes: archive.bytes,
        });
      } else {
        for (let i = 0; i < entries.length; i++) {
          const item = entries[i];
          const res = await encryptBytesToAnf(item.bytes, activePass, {
            fileName: item.fileName,
            mimeType: item.mimeType,
            mode: encMode,
            vzDocType: item.vzDocType,
            vzDocTitle: item.vzDocTitle,
          });
          created.push({
            id: `anf-${Date.now()}-${i}`,
            outputFileName: res.outputFileName,
            originalLabel: item.displayLabel,
            mode: encMode,
            isDoubleArchive: false,
            size: res.bytes.byteLength,
            bytes: res.bytes,
          });
          setEncProgress(Math.round(((i + 1) / entries.length) * 100));
        }
      }

      setEncOutputs((prev) => [...created, ...prev]);
    } catch (err) {
      setEncError(err instanceof Error ? err.message : 'Encryption failed');
    } finally {
      setEncBusy(false);
    }
  };

  const handleSelectDecryptFile = async (file: File | null) => {
    if (!file) return;
    setDecError(null);
    setDecNotice(null);
    setDecResult(null);
    setArchiveItems(null);
    setDecFileName(file.name);
    const buffer = await file.arrayBuffer();
    setDecBuffer(buffer);
    const info = inspectEncryptedBytes(buffer);
    setDetectedInfo(info);
    if (!info) {
      setDecError(
        isId
          ? 'Header kontainer tidak dikenali. Pastikan berkas adalah .anf, .cvp, atau .enc yang valid.'
          : 'Unrecognized container header. Please select a valid .anf, .cvp, or .enc file.'
      );
    }
  };

  const handleRunDecryption = async (e: React.FormEvent) => {
    e.preventDefault();
    setDecError(null);
    setDecNotice(null);
    setArchiveItems(null);

    if (!decBuffer) {
      setDecError(
        isId
          ? 'Pilih berkas .anf, .cvp, atau .enc terlebih dahulu.'
          : 'Select a .anf, .cvp, or .enc file first.'
      );
      return;
    }

    let activePass: string;
    try {
      activePass = resolveActivePassphrase(decKeySource, decPassphrase);
    } catch (err) {
      setDecError(err instanceof Error ? err.message : 'Invalid key');
      return;
    }

    setDecBusy(true);
    try {
      const result = await decryptUniversalVault(decBuffer, activePass);
      setDecResult(result);
    } catch (err) {
      setDecError(err instanceof Error ? err.message : 'Decryption failed');
    } finally {
      setDecBusy(false);
    }
  };

  const handleExtractArchive = async () => {
    if (!decResult || !decResult.isDoubleArchive) return;
    setDecError(null);
    let activePass: string;
    try {
      activePass = resolveActivePassphrase(decKeySource, decPassphrase);
    } catch (err) {
      setDecError(err instanceof Error ? err.message : 'Invalid key');
      return;
    }
    setExtractingArchive(true);
    try {
      const inner = await extractAndDecryptZipArchive(decResult.bytes, activePass);
      setArchiveItems(inner);
      setDecNotice(
        isId
          ? `${inner.length} berkas di dalam arsip ZIP ganda berhasil diekstrak & didekripsi.`
          : `Extracted and decrypted ${inner.length} inner files from the archive.`
      );
    } catch (err) {
      setDecError(
        err instanceof Error
          ? err.message
          : isId
          ? 'Gagal mengekstrak isi arsip terenkripsi.'
          : 'Failed to extract encrypted archive.'
      );
    } finally {
      setExtractingArchive(false);
    }
  };

  const handleRestoreDoc = async (restored: RestoredDeskDocument, key: string) => {
    setRestoringKey(key);
    try {
      await onRestoreDeskDocument(restored);
    } finally {
      setRestoringKey(null);
    }
  };

  // --- PIN & Mnemonic Handlers ---
  const handleSetupVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setKeyError(null);
    setKeySuccess(null);
    if (!/^\d{4,6}$/.test(pinInput.trim())) {
      setKeyError(isId ? 'PIN harus terdiri dari 4 sampai 6 angka.' : 'PIN must be 4 to 6 digits.');
      return;
    }
    if (keyActionMode === 'pin' && pinInput.trim() !== pinConfirm.trim()) {
      setKeyError(isId ? 'Konfirmasi PIN tidak cocok.' : 'PIN confirmation does not match.');
      return;
    }

    try {
      if (keyActionMode === 'import') {
        await vault.importMnemonicVault(pinInput.trim(), importPhrase);
        setKeySuccess(
          isId
            ? 'Frasa 12-kata dipulihkan dan dienkripsi dengan PIN lokal.'
            : '12-word phrase imported and encrypted with your local PIN.'
        );
      } else {
        await vault.setupNewVault(pinInput.trim());
        setRevealWords(true);
        setKeySuccess(
          isId
            ? 'Brankas 12-kata berhasil dibuat. Catat frasa pemulihan Anda di tempat aman.'
            : '12-word vault initialized. Store your recovery phrase offline.'
        );
      }
      setPinInput('');
      setPinConfirm('');
      setImportPhrase('');
      setEncKeySource('mnemonic');
      setDecKeySource('mnemonic');
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Vault setup failed');
    }
  };

  const handleUnlockVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setKeyError(null);
    setKeySuccess(null);
    try {
      await vault.unlockVault(pinInput.trim());
      setPinInput('');
      setEncKeySource('mnemonic');
      setDecKeySource('mnemonic');
      setKeySuccess(
        isId ? 'Brankas 12-kata aktif di memori sesi.' : '12-word vault unlocked in session memory.'
      );
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Unlock failed');
    }
  };

  const handleCopyMnemonic = async () => {
    if (!vault.vaultPassphrase) return;
    const ok = await copyTextToClipboard(vault.vaultPassphrase);
    if (ok) {
      setCopiedWords(true);
      window.setTimeout(() => setCopiedWords(false), 2000);
    } else {
      setKeyError(isId ? 'Clipboard diblokir browser.' : 'Clipboard access blocked.');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-6 border-b border-slate-200 dark:border-[#232732]">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={onBackWorkspace}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isId ? 'Kembali ke Ruang Kerja' : 'Back to Workspace'}</span>
          </button>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isId
              ? 'Brankas Enkripsi Universal .anf'
              : 'Universal .anf Cryptographic Vault'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
            {isId
              ? 'Standar kontainer Advanced/Archival Neural File (.anf) berbasis AES-256-GCM + PBKDF2-SHA256 (200.000 iterasi) langsung di perangkat Anda untuk seluruh 17 jenis dokumen VZ Desk, arsip ZIP ganda, dan mode Polyglot. Tetap kompatibel mendekripsi .cvp dan .enc lama.'
              : 'Client-side Advanced/Archival Neural File (.anf) standard powered by AES-256-GCM + PBKDF2-SHA256 (200,000 iterations) for all 17 VZ Desk apps, double-encrypted ZIP archives, and Polyglot stealth containers. Fully decrypts legacy .cvp and .enc files.'}
          </p>
        </div>

        {/* Local Vault Status Summary */}
        <div className="shrink-0 flex items-center gap-2.5 p-3 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
          <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-[#1C202B] flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
            {vault.status === 'unlocked' ? (
              <ShieldCheck className="w-4 h-4" />
            ) : (
              <KeyRound className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              {vault.status === 'unlocked'
                ? isId
                  ? 'Brankas 12-Kata Terbuka'
                  : '12-Word Vault Unlocked'
                : vault.status === 'locked'
                ? isId
                  ? 'Brankas Terkunci (PIN)'
                  : 'Vault Locked (PIN)'
                : isId
                ? 'Brankas Lokal Belum Dibuat'
                : 'Local Vault Not Initialized'}
            </div>
            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              AES-256-GCM · {ANF_EXTENSION}
            </div>
          </div>
          {vault.status === 'unlocked' ? (
            <button
              type="button"
              onClick={() => {
                vault.lockVault();
                setRevealWords(false);
              }}
              className="ml-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
            >
              {isId ? 'Kunci' : 'Lock'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveTab('keys')}
              className="ml-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              {vault.status === 'locked'
                ? isId
                  ? 'Buka PIN'
                  : 'Unlock'
                : isId
                ? 'Atur Kunci'
                : 'Setup'}
            </button>
          )}
        </div>
      </div>

      {/* Primary Segmented Navigation */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
        {(
          [
            {
              id: 'encrypt' as const,
              label: isId ? '1. Enkripsi ke .anf' : '1. Encrypt to .anf',
              icon: Lock,
            },
            {
              id: 'decrypt' as const,
              label: isId ? '2. Dekripsi (.anf · .cvp · .enc)' : '2. Decrypt (.anf · .cvp · .enc)',
              icon: Unlock,
            },
            {
              id: 'keys' as const,
              label: isId ? '3. Kunci 12-Kata & PIN Lokal' : '3. 12-Word Key & Local PIN',
              icon: KeyRound,
            },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`py-2.5 px-4 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              activeTab === id
                ? 'bg-white dark:bg-[#1C202B] text-slate-900 dark:text-white border border-slate-200/80 dark:border-[#2B3242]'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* =================================================================== */}
      {/* TAB 1: ENCRYPT TO .anf                                              */}
      {/* =================================================================== */}
      {activeTab === 'encrypt' && (
        <form onSubmit={handleRunEncryption} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: File & 17-App Document Picker */}
          <div className="lg:col-span-7 space-y-5">
            {/* VZ Desk 17-App Documents */}
            <section className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {isId ? 'Dokumen Ruang Kerja VZ Desk (17 Aplikasi)' : 'VZ Desk Workspace Files (17 Apps)'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {selectedDocIds.length} / {documents.length}{' '}
                    {isId ? 'dipilih · struktur penuh dipertahankan saat dekripsi' : 'selected · full structure preserved'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const allIds = filteredDocs.map((d) => d.id);
                      setSelectedDocIds(allIds);
                      if (allIds.length + externalFiles.length >= 2) setDoubleZipArchive(true);
                    }}
                    className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1C202B] cursor-pointer"
                  >
                    {isId ? 'Pilih Semua' : 'Select All'}
                  </button>
                  {selectedDocIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedDocIds([])}
                      className="px-2.5 py-1 rounded-md text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      {isId ? 'Bersihkan' : 'Clear'}
                    </button>
                  )}
                </div>
              </div>

              <div className="p-3 border-b border-slate-200 dark:border-[#232732]">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={docSearch}
                    onChange={(e) => setDocSearch(e.target.value)}
                    placeholder={
                      isId
                        ? 'Filter 17 jenis dokumen (Docs, Sheets, Craft, Ekonometrics...)'
                        : 'Filter all 17 app documents...'
                    }
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                  />
                </div>
              </div>

              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1F2430]">
                {filteredDocs.map((doc) => {
                  const checked = selectedDocIds.includes(doc.id);
                  return (
                    <label
                      key={doc.id}
                      className={`flex items-center justify-between gap-3 px-4 py-2.5 text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'bg-blue-50/60 dark:bg-blue-500/10'
                          : 'hover:bg-slate-50 dark:hover:bg-[#171B24]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDocSelection(doc.id)}
                          className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600"
                        />
                        <span className="truncate font-medium text-slate-900 dark:text-white">
                          {doc.title}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                        {docCopy[doc.type].short} · v{doc.version}
                      </span>
                    </label>
                  );
                })}
                {filteredDocs.length === 0 && (
                  <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    {isId ? 'Tidak ada dokumen yang cocok.' : 'No matching documents.'}
                  </div>
                )}
              </div>
            </section>

            {/* External Binary / ZIP Files Upload */}
            <section className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {isId ? 'Unggah Berkas Eksternal (Apa Saja → .anf)' : 'Upload External Files (Any Format → .anf)'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isId
                      ? 'Mendukung PDF, ZIP, gambar, audio, dokumen kantor, hingga arsip proyek. Semua keluaran berekstensi .anf.'
                      : 'Supports PDF, ZIP, images, audio, office files, or archives. Every output uses the .anf extension.'}
                  </p>
                </div>
                <input
                  ref={extFileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    handleAddExternalFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => extFileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isId ? 'Tambah Berkas' : 'Add Files'}</span>
                </button>
              </div>

              {externalFiles.length > 0 && (
                <div className="divide-y divide-slate-100 dark:divide-[#1F2430] border border-slate-200 dark:border-[#232732] rounded-lg overflow-hidden">
                  {externalFiles.map((f, idx) => (
                    <div
                      key={`${f.name}-${f.size}-${idx}`}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs bg-[#FAFAFA] dark:bg-[#0B0D11]"
                    >
                      <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                        {f.name}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                          {formatBytes(f.size)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setExternalFiles((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label={`Remove ${f.name}`}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right Column: Key Source, Mode, Double-Encrypt ZIP, Execute & Outputs */}
          <div className="lg:col-span-5 space-y-5">
            <section className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {isId ? 'Parameter Enkripsi .anf' : '.anf Encryption Settings'}
              </h2>

              {/* Key Source */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {isId ? 'Sumber Kunci Kriptografi' : 'Cryptographic Key Source'}
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEncKeySource('mnemonic')}
                    className={`py-2 px-3 rounded-lg border text-xs font-medium cursor-pointer text-left transition-colors ${
                      encKeySource === 'mnemonic'
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {isId ? 'Kunci 12-Kata Brankas' : '12-Word Vault Key'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEncKeySource('custom')}
                    className={`py-2 px-3 rounded-lg border text-xs font-medium cursor-pointer text-left transition-colors ${
                      encKeySource === 'custom'
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {isId ? 'Passphrase Kustom' : 'Custom Passphrase'}
                  </button>
                </div>

                {encKeySource === 'mnemonic' ? (
                  vault.status === 'unlocked' ? (
                    <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
                      <span>
                        {isId ? 'Kunci 12-kata aktif di memori lokal.' : '12-word master key ready in memory.'}
                      </span>
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
                      <span>
                        {isId
                          ? 'Brankas 12-kata belum dibuka.'
                          : '12-word vault is not unlocked yet.'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('keys')}
                        className="font-semibold underline cursor-pointer shrink-0"
                      >
                        {isId ? 'Buka Tab Kunci' : 'Open Key Tab'}
                      </button>
                    </div>
                  )
                ) : (
                  <div className="relative">
                    <input
                      type={showEncPass ? 'text' : 'password'}
                      value={encPassphrase}
                      onChange={(e) => setEncPassphrase(e.target.value)}
                      placeholder={
                        isId
                          ? 'Masukkan passphrase rahasia (min. 4 karakter)...'
                          : 'Enter secret passphrase (min. 4 chars)...'
                      }
                      className="w-full pl-3 pr-9 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEncPass((v) => !v)}
                      aria-label="Toggle passphrase visibility"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showEncPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                )}
              </div>

              {/* Container Mode: Standard vs Polyglot */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {isId ? 'Mode Kontainer .anf' : '.anf Container Mode'}
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEncMode('standard')}
                    className={`p-2.5 rounded-lg border text-left cursor-pointer transition-colors ${
                      encMode === 'standard'
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-500/10'
                        : 'border-slate-200 dark:border-[#232732]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      {isId ? 'Standar .anf' : 'Standard .anf'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {isId ? 'Paket JSON AES-256-GCM terverifikasi.' : 'Verified JSON AES-256-GCM bundle.'}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEncMode('polyglot')}
                    className={`p-2.5 rounded-lg border text-left cursor-pointer transition-colors ${
                      encMode === 'polyglot'
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-500/10'
                        : 'border-slate-200 dark:border-[#232732]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      {isId ? 'Polyglot Stealth .anf' : 'Polyglot Stealth .anf'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {isId ? 'Header biner PDF/ZIP + trailer rahasia.' : 'Decoy PDF/ZIP binary header + trailer.'}
                    </div>
                  </button>
                </div>
              </div>

              {/* Double-Encrypt ZIP Archive Option */}
              <div className="p-3 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-2.5">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={doubleZipArchive}
                    onChange={(e) => setDoubleZipArchive(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600"
                  />
                  <span className="text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                      <Archive className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      {isId
                        ? 'Double-Encrypt Arsip ZIP → satu .anf'
                        : 'Double-Encrypt ZIP Archive → single .anf'}
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {isId
                        ? 'Setiap berkas dienkripsi menjadi .anf, dikemas ke ZIP, lalu ZIP dienkripsi ulang menjadi satu berkas .anf.'
                        : 'Each file is encrypted to .anf, packed into a ZIP, then re-encrypted into a single .anf container.'}
                    </span>
                  </span>
                </label>

                {doubleZipArchive && (
                  <div>
                    <label
                      htmlFor="anf-archive-name"
                      className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                    >
                      {isId ? 'Nama Arsip Keluaran (otomatis .anf)' : 'Output Archive Name (always .anf)'}
                    </label>
                    <input
                      id="anf-archive-name"
                      type="text"
                      value={archiveName}
                      onChange={(e) => setArchiveName(e.target.value)}
                      placeholder="vz-desk-arsip"
                      className="w-full px-2.5 py-1.5 rounded-md bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                    />
                  </div>
                )}
              </div>

              {encError && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                  {encError}
                </div>
              )}

              {encBusy && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span>{isId ? 'Memproses AES-256-GCM...' : 'Encrypting with AES-256-GCM...'}</span>
                    <span className="font-mono tabular-nums">{encProgress}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-200 dark:bg-[#232732] overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all duration-150"
                      style={{ width: `${encProgress}%` }}
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={encBusy || totalSelectedItems === 0}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>
                  {doubleZipArchive
                    ? isId
                      ? `Enkripsi Ganda (${totalSelectedItems}) → .anf`
                      : `Double-Encrypt (${totalSelectedItems}) → .anf`
                    : isId
                    ? `Enkripsi ${totalSelectedItems || ''} Berkas → .anf`
                    : `Encrypt ${totalSelectedItems || ''} File(s) → .anf`}
                </span>
              </button>
            </section>

            {/* Output List */}
            {encOutputs.length > 0 && (
              <section className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-white tabular-nums">
                    {isId ? `Hasil Enkripsi .anf (${encOutputs.length})` : `.anf Outputs (${encOutputs.length})`}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEncOutputs([])}
                    className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    {isId ? 'Bersihkan Daftar' : 'Clear List'}
                  </button>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-[#1F2430]">
                  {encOutputs.map((out) => (
                    <div key={out.id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {out.outputFileName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                          {out.originalLabel} · {out.mode === 'polyglot' ? 'Polyglot' : 'Standard'} ·{' '}
                          {formatBytes(out.size)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          downloadBlobFile(out.outputFileName, out.bytes, 'application/octet-stream')
                        }
                        className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isId ? 'Unduh .anf' : 'Download'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </form>
      )}

      {/* =================================================================== */}
      {/* TAB 2: UNIVERSAL DECRYPT (.anf · .cvp · .enc)                       */}
      {/* =================================================================== */}
      {activeTab === 'decrypt' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleRunDecryption}
            className="lg:col-span-6 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] p-5 space-y-4"
          >
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {isId
                  ? 'Buka Kontainer .anf, .cvp (CipherVault Pro), atau .enc'
                  : 'Open .anf, legacy .cvp (CipherVault Pro), or .enc Container'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isId
                  ? 'Deteksi otomatis mode Standar & Polyglot. Seluruh proses dekripsi berjalan lokal di browser.'
                  : 'Auto-detects Standard & Polyglot containers. All decryption happens locally in your browser.'}
              </p>
            </div>

            <div>
              <input
                ref={decFileInputRef}
                type="file"
                accept=".anf,.cvp,.enc,*"
                className="hidden"
                onChange={(e) => {
                  void handleSelectDecryptFile(e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => decFileInputRef.current?.click()}
                className="w-full py-6 px-4 rounded-xl border border-dashed border-slate-300 dark:border-[#343B4C] hover:border-blue-600 dark:hover:border-blue-500 bg-[#FAFAFA] dark:bg-[#0B0D11] text-center space-y-1.5 cursor-pointer transition-colors"
              >
                <FileKey2 className="w-5 h-5 mx-auto text-blue-600 dark:text-blue-400" />
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  {decFileName ||
                    (isId ? 'Pilih berkas .anf / .cvp / .enc dari perangkat' : 'Choose a .anf / .cvp / .enc file')}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isId ? 'Mendukung kontainer Standar, Polyglot, dan Arsip ZIP Ganda' : 'Supports Standard, Polyglot, and Double-ZIP containers'}
                </div>
              </button>
            </div>

            {detectedInfo && (
              <div className="p-3 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isId ? 'Format Terdeteksi' : 'Detected Format'}
                  </span>
                  <span className="font-mono font-medium text-blue-700 dark:text-blue-400">
                    {formatKindLabel(detectedInfo.kind, lang)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isId ? 'Nama Asli' : 'Original Name'}
                  </span>
                  <span className="font-mono text-slate-900 dark:text-white truncate max-w-[260px]">
                    {detectedInfo.vzDocTitle || detectedInfo.fileName}
                  </span>
                </div>
                {detectedInfo.vzDocType && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">
                      {isId ? 'Aplikasi VZ Desk' : 'VZ Desk App'}
                    </span>
                    <span className="font-medium text-slate-900 dark:text-white">
                      {docCopy[detectedInfo.vzDocType].label}
                    </span>
                  </div>
                )}
                {detectedInfo.isDoubleArchive && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">
                      {isId ? 'Tipe Arsip' : 'Archive Type'}
                    </span>
                    <span className="font-medium text-slate-900 dark:text-white tabular-nums">
                      {isId
                        ? `Arsip ZIP Ganda${detectedInfo.innerCount ? ` (${detectedInfo.innerCount} berkas)` : ''}`
                        : `Double-Encrypt ZIP${detectedInfo.innerCount ? ` (${detectedInfo.innerCount} files)` : ''}`}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Key source for decryption */}
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setDecKeySource('mnemonic')}
                  className={`py-2 px-3 rounded-lg border text-xs font-medium cursor-pointer text-left ${
                    decKeySource === 'mnemonic'
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {isId ? 'Kunci 12-Kata Brankas' : '12-Word Vault Key'}
                </button>
                <button
                  type="button"
                  onClick={() => setDecKeySource('custom')}
                  className={`py-2 px-3 rounded-lg border text-xs font-medium cursor-pointer text-left ${
                    decKeySource === 'custom'
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {isId ? 'Passphrase Kustom' : 'Custom Passphrase'}
                </button>
              </div>

              {decKeySource === 'custom' ? (
                <div className="relative">
                  <input
                    type={showDecPass ? 'text' : 'password'}
                    value={decPassphrase}
                    onChange={(e) => setDecPassphrase(e.target.value)}
                    placeholder={
                      isId
                        ? 'Passphrase atau 12 kata dipisah spasi...'
                        : 'Passphrase or space-separated 12 words...'
                    }
                    className="w-full pl-3 pr-9 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                  />
                  <button
                    type="button"
                    onClick={() => setShowDecPass((v) => !v)}
                    aria-label="Toggle decrypt passphrase visibility"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showDecPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              ) : vault.status !== 'unlocked' ? (
                <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
                  <span>{isId ? 'Buka PIN brankas 12-kata terlebih dahulu.' : 'Unlock your 12-word vault first.'}</span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('keys')}
                    className="font-semibold underline cursor-pointer shrink-0"
                  >
                    {isId ? 'Buka PIN' : 'Unlock'}
                  </button>
                </div>
              ) : null}
            </div>

            {decError && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                {decError}
              </div>
            )}

            <button
              type="submit"
              disabled={decBusy || !decBuffer || !detectedInfo}
              className="w-full py-2.5 px-4 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Unlock className="w-4 h-4" />
              <span>{decBusy ? (isId ? 'Mendekripsi...' : 'Decrypting...') : isId ? 'Dekripsi Kontainer' : 'Decrypt Container'}</span>
            </button>
          </form>

          {/* Right Column: Decrypted Result & Archive Inspector */}
          <div className="lg:col-span-6 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {isId ? 'Hasil Dekripsi & Pemulihan' : 'Decrypted Output & Restoration'}
            </h2>

            {!decResult ? (
              <div className="py-12 text-center space-y-2 border border-dashed border-slate-200 dark:border-[#232732] rounded-xl">
                <Shield className="w-6 h-6 mx-auto text-slate-400" />
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                  {isId
                    ? 'Unggah berkas .anf, .cvp, atau .enc lalu masukkan kunci yang sesuai untuk memulihkan berkas asli atau membukanya di editor VZ Desk.'
                    : 'Upload any .anf, .cvp, or .enc container and decrypt it to restore the original file or open directly in VZ Desk.'}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                      {isId ? 'Integritas GCM Terverifikasi' : 'AES-GCM Integrity Verified'}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-emerald-700 dark:text-emerald-300">
                      {formatBytes(decResult.bytes.byteLength)}
                    </span>
                  </div>
                  <div className="font-mono text-sm font-semibold text-slate-900 dark:text-white break-all">
                    {decResult.restoredDeskDoc?.title || decResult.fileName}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    {formatKindLabel(decResult.sourceFormat, lang)} · {decResult.mimeType}
                  </div>
                </div>

                {decNotice && (
                  <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 text-xs text-blue-800 dark:text-blue-200">
                    {decNotice}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  {decResult.restoredDeskDoc && (
                    <button
                      type="button"
                      disabled={restoringKey === 'primary'}
                      onClick={() => void handleRestoreDoc(decResult.restoredDeskDoc!, 'primary')}
                      className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>
                        {isId
                          ? `Buka di ${docCopy[decResult.restoredDeskDoc.type].label}`
                          : `Open in ${docCopy[decResult.restoredDeskDoc.type].label}`}
                      </span>
                    </button>
                  )}

                  {decResult.isDoubleArchive && (
                    <button
                      type="button"
                      disabled={extractingArchive}
                      onClick={() => void handleExtractArchive()}
                      className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      <span>
                        {extractingArchive
                          ? isId
                            ? 'Mengekstrak...'
                            : 'Extracting...'
                          : isId
                          ? 'Ekstrak & Dekripsi Isi Arsip'
                          : 'Extract & Decrypt Inner Files'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      downloadBlobFile(decResult.fileName, decResult.bytes, decResult.mimeType)
                    }
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isId ? 'Unduh Berkas Asli' : 'Download Restored File'}</span>
                  </button>
                </div>

                {/* Extracted Double-Encrypted ZIP Inner Items */}
                {archiveItems && archiveItems.length > 0 && (
                  <div className="border border-slate-200 dark:border-[#232732] rounded-xl overflow-hidden">
                    <div className="px-3.5 py-2.5 bg-[#FAFAFA] dark:bg-[#0B0D11] border-b border-slate-200 dark:border-[#232732] text-xs font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                      {isId
                        ? `Isi Arsip Terdekripsi (${archiveItems.length} berkas)`
                        : `Decrypted Archive Entries (${archiveItems.length})`}
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-[#1F2430] max-h-72 overflow-y-auto">
                      {archiveItems.map((item, idx) => (
                        <div
                          key={`${item.fileName}-${idx}`}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 dark:text-white truncate">
                              {item.restoredDeskDoc?.title || item.fileName}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {item.restoredDeskDoc
                                ? docCopy[item.restoredDeskDoc.type].label
                                : item.mimeType}{' '}
                              · {formatBytes(item.bytes.byteLength)}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {item.restoredDeskDoc && (
                              <button
                                type="button"
                                disabled={restoringKey === `inner-${idx}`}
                                onClick={() =>
                                  void handleRestoreDoc(item.restoredDeskDoc!, `inner-${idx}`)
                                }
                                className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium cursor-pointer"
                              >
                                {isId ? 'Buka Editor' : 'Open'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                downloadBlobFile(item.fileName, item.bytes, item.mimeType)
                              }
                              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#232732] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                            >
                              {isId ? 'Unduh' : 'Save'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: 12-WORD MNEMONIC & LOCAL PIN VAULT                           */}
      {/* =================================================================== */}
      {activeTab === 'keys' && (
        <div className="max-w-2xl mx-auto rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] p-6 space-y-5">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {isId ? 'Kunci Master 12-Kata & PIN Lokal' : '12-Word Master Phrase & Local PIN'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isId
                ? 'Frasa 12-kata Anda dienkripsi menggunakan PIN lokal (AES-256-GCM + 150.000 iterasi PBKDF2) sebelum disimpan di perangkat. Tidak ada frasa plaintext yang pernah ditulis ke storage atau dikirim ke server.'
                : 'Your 12-word recovery phrase is encrypted with your local PIN (AES-256-GCM + 150,000 PBKDF2 iterations) before local storage. Plaintext phrases are never written to disk or sent to any server.'}
            </p>
          </div>

          {keyError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
              {keyError}
            </div>
          )}

          {keySuccess && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
              {keySuccess}
            </div>
          )}

          {/* STATE A: UNLOCKED */}
          {vault.status === 'unlocked' && vault.mnemonic && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  {isId ? 'Frasa Pemulihan 12-Kata Anda' : 'Your 12-Word Recovery Phrase'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRevealWords((v) => !v)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {revealWords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{revealWords ? (isId ? 'Sembunyikan' : 'Hide') : isId ? 'Tampilkan' : 'Reveal'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyMnemonic()}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedWords ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedWords ? (isId ? 'Disalin' : 'Copied') : isId ? 'Salin 12 Kata' : 'Copy Phrase'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {vault.mnemonic.map((word, idx) => (
                  <div
                    key={`${idx}-${word}`}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                  >
                    <span className="font-mono text-[11px] tabular-nums text-slate-400 w-4">
                      {idx + 1}.
                    </span>
                    <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white select-all">
                      {revealWords ? word : '••••••'}
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    vault.lockVault();
                    setRevealWords(false);
                    setKeySuccess(
                      isId
                        ? 'Brankas dikunci dan kunci 12-kata dihapus dari memori.'
                        : 'Vault locked and 12-word phrase cleared from memory.'
                    );
                  }}
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{isId ? 'Kunci Brankas Sekarang' : 'Lock Vault Now'}</span>
                </button>

                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="px-3 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{isId ? 'Reset Brankas Lokal' : 'Reset Local Vault'}</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                      {isId ? 'Hapus kunci lokal?' : 'Erase local key?'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        vault.resetVault();
                        setConfirmReset(false);
                        setRevealWords(false);
                        setKeySuccess(
                          isId ? 'Brankas lokal telah direset.' : 'Local vault reset.'
                        );
                      }}
                      className="px-2.5 py-1 rounded-md bg-rose-600 text-white text-xs font-medium cursor-pointer"
                    >
                      {isId ? 'Ya, Reset' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#232732] text-xs cursor-pointer"
                    >
                      {isId ? 'Batal' : 'Cancel'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STATE B: LOCKED */}
          {vault.status === 'locked' && (
            <div className="space-y-4">
              {keyActionMode === 'pin' ? (
                <form onSubmit={handleUnlockVault} className="space-y-4">
                  <div>
                    <label
                      htmlFor="anf-unlock-pin"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {isId ? 'Masukkan PIN Lokal (4–6 angka)' : 'Enter Local PIN (4–6 digits)'}
                    </label>
                    <input
                      id="anf-unlock-pin"
                      type="password"
                      inputMode="numeric"
                      pattern="[0-9]{4,6}"
                      maxLength={6}
                      required
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="••••••"
                      className="w-full px-3 py-2.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono tracking-widest text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="submit"
                      disabled={vault.busy || pinInput.length < 4}
                      className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      <span>{isId ? 'Buka Brankas 12-Kata' : 'Unlock 12-Word Vault'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setKeyActionMode('import');
                        setKeyError(null);
                      }}
                      className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                    >
                      {isId ? 'Lupa PIN? Pulihkan dengan 12 Kata' : 'Forgot PIN? Restore 12-Word Phrase'}
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleSetupVault} className="space-y-4">
                  <div>
                    <label
                      htmlFor="anf-import-phrase"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {isId ? 'Frasa Pemulihan 12 Kata (dipisah spasi)' : '12-Word Recovery Phrase (space separated)'}
                    </label>
                    <textarea
                      id="anf-import-phrase"
                      rows={3}
                      required
                      value={importPhrase}
                      onChange={(e) => setImportPhrase(e.target.value)}
                      placeholder="abandon ability able about above absent absorb abstract absurd abuse access accident"
                      className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="anf-import-pin"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {isId ? 'Atur PIN Lokal Baru (4–6 angka)' : 'Set New Local PIN (4–6 digits)'}
                    </label>
                    <input
                      id="anf-import-pin"
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="••••••"
                      className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono tracking-widest text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="submit"
                      disabled={vault.busy}
                      className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      {isId ? 'Pulihkan & Simpan Terenkripsi' : 'Restore & Encrypt with PIN'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setKeyActionMode('pin')}
                      className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      {isId ? 'Kembali ke PIN' : 'Back to PIN'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* STATE C: UNINITIALIZED */}
          {vault.status === 'uninitialized' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-[#1C202B]">
                <button
                  type="button"
                  onClick={() => {
                    setKeyActionMode('pin');
                    setKeyError(null);
                  }}
                  className={`py-1.5 px-3 rounded-md text-xs font-medium cursor-pointer ${
                    keyActionMode === 'pin'
                      ? 'bg-white dark:bg-[#262C3B] text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {isId ? 'Buat 12-Kata Baru + PIN' : 'Generate New 12 Words + PIN'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setKeyActionMode('import');
                    setKeyError(null);
                  }}
                  className={`py-1.5 px-3 rounded-md text-xs font-medium cursor-pointer ${
                    keyActionMode === 'import'
                      ? 'bg-white dark:bg-[#262C3B] text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {isId ? 'Impor 12-Kata Lama' : 'Import Existing 12 Words'}
                </button>
              </div>

              <form onSubmit={handleSetupVault} className="space-y-4">
                {keyActionMode === 'import' && (
                  <div>
                    <label
                      htmlFor="anf-init-phrase"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {isId ? 'Masukkan 12 Kata Pemulihan' : 'Enter Your 12 Recovery Words'}
                    </label>
                    <textarea
                      id="anf-init-phrase"
                      rows={3}
                      required
                      value={importPhrase}
                      onChange={(e) => setImportPhrase(e.target.value)}
                      placeholder="abandon ability able about above absent absorb abstract absurd abuse access accident"
                      className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="anf-new-pin"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {isId ? 'PIN Lokal (4–6 angka)' : 'Local PIN (4–6 digits)'}
                    </label>
                    <input
                      id="anf-new-pin"
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="••••••"
                      className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono tracking-widest text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                    />
                  </div>
                  {keyActionMode === 'pin' && (
                    <div>
                      <label
                        htmlFor="anf-confirm-pin"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        {isId ? 'Ulangi PIN Lokal' : 'Confirm Local PIN'}
                      </label>
                      <input
                        id="anf-confirm-pin"
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={pinConfirm}
                        onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="••••••"
                        className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono tracking-widest text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                      />
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={vault.busy}
                  className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {keyActionMode === 'import'
                      ? isId
                        ? 'Impor & Kunci dengan PIN'
                        : 'Import & Lock with PIN'
                      : isId
                      ? 'Buat Brankas 12-Kata Sekarang'
                      : 'Initialize 12-Word Vault'}
                  </span>
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
