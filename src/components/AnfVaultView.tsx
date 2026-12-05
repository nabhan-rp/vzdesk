import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Check,
  Clock,
  Cloud,
  CloudDownload,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileKey2,
  FolderOpen,
  KeyRound,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import type { useAnfVault } from '../hooks/useAnfVault';
import type { CloudAnfBackupItem, DeskDocument, Language } from '../types/desk';
import { copyTextToClipboard } from '../utils/browserCompat';
import { downloadBlobFile } from '../utils/download';
import {
  exportStructuredLogAsCsv,
  exportStructuredLogAsJson,
  sanitizeVaultAuditMeta,
} from '../utils/logExportEngine';
import {
  ANF_CLOUD_BACKUP_MAX_ITEMS,
  ANF_CLOUD_BACKUP_MAX_TOTAL_BYTES,
  ANF_EXTENSION,
  decodeAnfBase64ToBytes,
  decryptUniversalVault,
  encryptBytesToAnf,
  encryptMultipleToDoubleZipAnf,
  extractAndDecryptZipArchive,
  inspectEncryptedBytes,
  serializeDeskDocumentPackageForAnf,
  VAULT_PIN_MAX_ATTEMPTS,
  type AnfContainerMode,
  type DecryptedVaultResult,
  type DetectedContainerInfo,
  type RestoredDeskDocument,
  type VaultAutoLockMinutes,
  type VaultPinMode,
} from '../utils/vaultCrypto';

type VaultHandle = ReturnType<typeof useAnfVault>;
type VaultViewTab = 'encrypt' | 'decrypt' | 'cloud' | 'keys';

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
  bearerToken?: string | null;
  getAuth0AccessToken?: () => Promise<string | null>;
  externalTab?: VaultViewTab;
  onTabChange?: (tab: VaultViewTab) => void;
  isDedicatedAnfHost?: boolean;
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
  bearerToken,
  getAuth0AccessToken,
  externalTab,
  onTabChange,
  isDedicatedAnfHost = false,
  onRestoreDeskDocument,
  onBackWorkspace,
}: AnfVaultViewProps) {
  const docCopy = DESK_COPY[lang].docTypes;
  const isId = lang === 'id';

  const [activeTab, setActiveTabState] = useState<VaultViewTab>(externalTab || 'encrypt');
  const setActiveTab = useCallback(
    (next: VaultViewTab) => {
      setActiveTabState(next);
      onTabChange?.(next);
    },
    [onTabChange]
  );

  useEffect(() => {
    if (externalTab && externalTab !== activeTab) {
      setActiveTabState(externalTab);
    }
  }, [externalTab, activeTab]);

  // --- Cloud .anf Zero-Knowledge Backups State ---
  const [cloudBackups, setCloudBackups] = useState<CloudAnfBackupItem[]>([]);
  const [cloudTotalBytes, setCloudTotalBytes] = useState(0);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudBusyId, setCloudBusyId] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);
  const [cloudDecryptPass, setCloudDecryptPass] = useState('');

  const resolveVaultAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const token = bearerToken || (getAuth0AccessToken ? await getAuth0AccessToken() : null);
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, [bearerToken, getAuth0AccessToken]);

  const fetchCloudBackups = useCallback(async () => {
    setCloudLoading(true);
    setCloudError(null);
    try {
      const headers = await resolveVaultAuthHeaders();
      const res = await fetch('/api/vault/backups', { headers });
      const data = (await res.json()) as {
        backups?: CloudAnfBackupItem[];
        totalBytes?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(
          data.error ||
            (isId ? 'Gagal memuat daftar cadangan cloud .anf.' : 'Failed to load cloud .anf backups.')
        );
      }
      setCloudBackups(Array.isArray(data.backups) ? data.backups : []);
      setCloudTotalBytes(Number(data.totalBytes || 0));
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Failed to load cloud backups');
    } finally {
      setCloudLoading(false);
    }
  }, [isId, resolveVaultAuthHeaders]);

  useEffect(() => {
    if (activeTab === 'cloud') {
      void fetchCloudBackups();
    }
  }, [activeTab, fetchCloudBackups]);

  const handleDownloadCloudBackup = async (item: CloudAnfBackupItem) => {
    setCloudBusyId(item.id);
    setCloudError(null);
    setCloudNotice(null);
    try {
      const headers = await resolveVaultAuthHeaders();
      const res = await fetch(`/api/vault/backups/${encodeURIComponent(item.id)}/download`, {
        headers,
      });
      const data = (await res.json()) as {
        anfBase64?: string;
        fileName?: string;
        error?: string;
      };
      if (!res.ok || !data.anfBase64) {
        throw new Error(data.error || 'Gagal mengunduh berkas .anf dari cloud.');
      }
      const bytes = decodeAnfBase64ToBytes(data.anfBase64);
      downloadBlobFile(data.fileName || item.fileName, bytes, 'application/octet-stream');
      setCloudNotice(
        isId
          ? `Berkas terenkripsi "${data.fileName || item.fileName}" berhasil diunduh ke perangkat.`
          : `Encrypted file "${data.fileName || item.fileName}" downloaded to your device.`
      );
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setCloudBusyId(null);
    }
  };

  const handleDecryptCloudBackupToDesk = async (item: CloudAnfBackupItem) => {
    setCloudBusyId(item.id);
    setCloudError(null);
    setCloudNotice(null);
    try {
      const key =
        cloudDecryptPass.trim() ||
        (vault.status === 'unlocked' && vault.vaultPassphrase ? vault.vaultPassphrase : '');
      if (key.length < 4) {
        throw new Error(
          isId
            ? 'Masukkan passphrase dekripsi di kolom di atas (atau buka Brankas 12-kata) sebelum memulihkan.'
            : 'Enter your decryption passphrase above (or unlock 12-word vault) before restoring.'
        );
      }
      const headers = await resolveVaultAuthHeaders();
      const res = await fetch(`/api/vault/backups/${encodeURIComponent(item.id)}/download`, {
        headers,
      });
      const data = (await res.json()) as { anfBase64?: string; error?: string };
      if (!res.ok || !data.anfBase64) {
        throw new Error(data.error || 'Gagal mengambil payload terenkripsi.');
      }
      const bytes = decodeAnfBase64ToBytes(data.anfBase64);
      const buffer = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength
      ) as ArrayBuffer;
      const decrypted = await decryptUniversalVault(buffer, key);
      if (decrypted.restoredDeskDoc) {
        await onRestoreDeskDocument(decrypted.restoredDeskDoc);
      } else {
        downloadBlobFile(decrypted.fileName, decrypted.bytes, decrypted.mimeType);
      }
      setCloudDecryptPass('');
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Decryption failed');
    } finally {
      setCloudBusyId(null);
    }
  };

  const handleDeleteCloudBackup = async (item: CloudAnfBackupItem) => {
    setCloudBusyId(item.id);
    setCloudError(null);
    setCloudNotice(null);
    try {
      const headers = await resolveVaultAuthHeaders();
      const res = await fetch(`/api/vault/backups/${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
        headers,
      });
      if (!res.ok) {
        throw new Error(isId ? 'Gagal menghapus cadangan cloud.' : 'Failed to delete cloud backup.');
      }
      setCloudBackups((prev) => prev.filter((b) => b.id !== item.id));
      setCloudTotalBytes((prev) => Math.max(0, prev - item.sizeBytes));
      setCloudNotice(
        isId
          ? `Cadangan cloud "${item.fileName}" dihapus dari server.`
          : `Cloud backup "${item.fileName}" deleted from server.`
      );
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setCloudBusyId(null);
    }
  };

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

  // --- Opt-In 3-Mode Vault Access PIN Policy UI State ---
  const [fullLockPinInput, setFullLockPinInput] = useState('');
  const [fullLockError, setFullLockError] = useState<string | null>(null);

  const [pendingSensitiveAction, setPendingSensitiveAction] = useState<{
    label: string;
    run: () => void | Promise<void>;
  } | null>(null);
  const [sensitivePinInput, setSensitivePinInput] = useState('');
  const [sensitivePinError, setSensitivePinError] = useState<string | null>(null);

  const [policySetupMode, setPolicySetupMode] = useState<VaultPinMode>(
    vault.pinConfig.enabled ? vault.pinConfig.mode : 'full_lock'
  );
  const [policyAutoLock, setPolicyAutoLock] = useState<VaultAutoLockMinutes>(
    vault.pinConfig.autoLockMinutes
  );
  const [policyLockTabSwitch, setPolicyLockTabSwitch] = useState<boolean>(
    vault.pinConfig.lockOnTabSwitch
  );
  const [policyNewPin, setPolicyNewPin] = useState('');
  const [policyConfirmPin, setPolicyConfirmPin] = useState('');
  const [policyCurrentPin, setPolicyCurrentPin] = useState('');
  const [policyError, setPolicyError] = useState<string | null>(null);
  const [policySuccess, setPolicySuccess] = useState<string | null>(null);

  const runWithSensitivePinGate = (label: string, action: () => void | Promise<void>) => {
    if (vault.requiresSensitivePinGate) {
      setSensitivePinInput('');
      setSensitivePinError(null);
      setPendingSensitiveAction({ label, run: action });
      return;
    }
    void action();
  };

  const handleConfirmSensitivePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingSensitiveAction) return;
    setSensitivePinError(null);
    const res = await vault.verifyAccessPin(sensitivePinInput.trim());
    if (res.ok) {
      const nextRun = pendingSensitiveAction.run;
      setPendingSensitiveAction(null);
      setSensitivePinInput('');
      await nextRun();
      return;
    }
    setSensitivePinInput('');
    if (res.autoResetTriggered) {
      setPendingSensitiveAction(null);
      setRevealWords(false);
    } else {
      setSensitivePinError(
        isId
          ? `PIN salah. Sisa percobaan: ${res.remainingAttempts}/${VAULT_PIN_MAX_ATTEMPTS}.`
          : `Incorrect PIN. Remaining attempts: ${res.remainingAttempts}/${VAULT_PIN_MAX_ATTEMPTS}.`
      );
    }
  };

  const handleUnlockFullLock = async (e: React.FormEvent) => {
    e.preventDefault();
    setFullLockError(null);
    const res = await vault.verifyAccessPin(fullLockPinInput.trim());
    if (res.ok) {
      setFullLockPinInput('');
      return;
    }
    setFullLockPinInput('');
    if (res.autoResetTriggered) {
      setRevealWords(false);
      setFullLockError(
        isId
          ? '5 kali PIN salah berturut-turut. Kunci PIN & brankas lokal direset otomatis.'
          : '5 consecutive failed attempts. Local PIN lock and vault were automatically reset.'
      );
    } else {
      setFullLockError(
        isId
          ? `PIN salah (${vault.pinConfig.failedAttempts + 1}/${VAULT_PIN_MAX_ATTEMPTS}). Sisa ${res.remainingAttempts} percobaan sebelum auto-reset.`
          : `Incorrect PIN (${vault.pinConfig.failedAttempts + 1}/${VAULT_PIN_MAX_ATTEMPTS}). ${res.remainingAttempts} attempts left before auto-reset.`
      );
    }
  };

  const handleEnableAccessPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPolicyError(null);
    setPolicySuccess(null);
    if (!/^\d{4,6}$/.test(policyNewPin.trim())) {
      setPolicyError(isId ? 'PIN akses harus 4–6 angka.' : 'Access PIN must be 4–6 digits.');
      return;
    }
    if (policyNewPin.trim() !== policyConfirmPin.trim()) {
      setPolicyError(isId ? 'Konfirmasi PIN tidak cocok.' : 'PIN confirmation does not match.');
      return;
    }
    try {
      await vault.setupAccessPin(
        policyNewPin.trim(),
        policySetupMode,
        policyAutoLock,
        policyLockTabSwitch
      );
      setPolicyNewPin('');
      setPolicyConfirmPin('');
      setPolicySuccess(
        isId
          ? 'Kunci PIN Brankas aktif (PBKDF2-SHA256 · 150.000 iterasi · auto-reset 5x gagal).'
          : 'Vault Access PIN enabled (PBKDF2-SHA256 · 150,000 iterations · 5-fail auto-reset).'
      );
    } catch (err) {
      setPolicyError(err instanceof Error ? err.message : 'Failed to enable PIN');
    }
  };

  const handleUpdateAccessPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setPolicyError(null);
    setPolicySuccess(null);
    if (!/^\d{4,6}$/.test(policyCurrentPin.trim())) {
      setPolicyError(
        isId ? 'Masukkan PIN aktif saat ini (4–6 angka).' : 'Enter your current PIN (4–6 digits).'
      );
      return;
    }
    if (policyNewPin.trim() && !/^\d{4,6}$/.test(policyNewPin.trim())) {
      setPolicyError(isId ? 'PIN baru harus 4–6 angka.' : 'New PIN must be 4–6 digits.');
      return;
    }
    if (policyNewPin.trim() && policyNewPin.trim() !== policyConfirmPin.trim()) {
      setPolicyError(isId ? 'Konfirmasi PIN baru tidak cocok.' : 'New PIN confirmation mismatch.');
      return;
    }
    try {
      await vault.updateAccessPinPolicy(policyCurrentPin.trim(), {
        mode: policySetupMode,
        autoLockMinutes: policyAutoLock,
        lockOnTabSwitch: policyLockTabSwitch,
        newPin: policyNewPin.trim() || undefined,
      });
      setPolicyCurrentPin('');
      setPolicyNewPin('');
      setPolicyConfirmPin('');
      setPolicySuccess(
        isId ? 'Kebijakan PIN Brankas diperbarui.' : 'Vault PIN policy updated.'
      );
    } catch (err) {
      setPolicyCurrentPin('');
      setPolicyError(err instanceof Error ? err.message : 'Failed to update PIN policy');
    }
  };

  const handleDisableAccessPin = async () => {
    setPolicyError(null);
    setPolicySuccess(null);
    if (!/^\d{4,6}$/.test(policyCurrentPin.trim())) {
      setPolicyError(
        isId
          ? 'Masukkan PIN saat ini di kolom verifikasi untuk menonaktifkan kunci PIN.'
          : 'Enter your current PIN above to disable PIN protection.'
      );
      return;
    }
    try {
      await vault.disableAccessPin(policyCurrentPin.trim());
      setPolicyCurrentPin('');
      setPolicyNewPin('');
      setPolicyConfirmPin('');
      setPolicySuccess(
        isId ? 'Kunci PIN Brankas dinonaktifkan.' : 'Vault Access PIN disabled.'
      );
    } catch (err) {
      setPolicyCurrentPin('');
      setPolicyError(err instanceof Error ? err.message : 'Failed to disable PIN');
    }
  };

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

  const executeEncryption = async (activePass: string) => {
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
        const serialized = await serializeDeskDocumentPackageForAnf(doc);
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

  const handleRunEncryption = (e: React.FormEvent) => {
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

    runWithSensitivePinGate(
      isId ? 'Enkripsi & Ekspor Berkas .anf' : 'Encrypt & Export .anf File',
      () => executeEncryption(activePass)
    );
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

  const executeDecryption = async (activePass: string) => {
    if (!decBuffer) return;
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

  const handleRunDecryption = (e: React.FormEvent) => {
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

    runWithSensitivePinGate(
      isId ? 'Dekripsi & Impor Berkas Brankas' : 'Decrypt & Import Vault File',
      () => executeDecryption(activePass)
    );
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

  const handleCopyMnemonic = () => {
    if (!vault.vaultPassphrase) return;
    runWithSensitivePinGate(
      isId ? 'Salin Frasa Pemulihan 12-Kata' : 'Copy 12-Word Recovery Phrase',
      async () => {
        if (!vault.vaultPassphrase) return;
        const ok = await copyTextToClipboard(vault.vaultPassphrase);
        if (ok) {
          setCopiedWords(true);
          window.setTimeout(() => setCopiedWords(false), 2000);
        } else {
          setKeyError(isId ? 'Clipboard diblokir browser.' : 'Clipboard access blocked.');
        }
      }
    );
  };

  const handleToggleRevealWords = () => {
    if (revealWords) {
      setRevealWords(false);
      return;
    }
    runWithSensitivePinGate(
      isId ? 'Tampilkan Frasa Pemulihan 12-Kata' : 'Reveal 12-Word Recovery Phrase',
      () => setRevealWords(true)
    );
  };

  // MODE 1: Full Vault PIN Lock Screen
  if (vault.isFullLockActive) {
    const failed = vault.pinConfig.failedAttempts;
    const remaining = Math.max(0, VAULT_PIN_MAX_ATTEMPTS - failed);
    return (
      <div className="max-w-md mx-auto px-4 py-12 space-y-5">
        <button
          type="button"
          onClick={onBackWorkspace}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{isId ? 'Kembali ke Ruang Kerja' : 'Back to Workspace'}</span>
        </button>

        <div
          data-testid="vault-full-pin-lock"
          className="rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] p-6 shadow-sm space-y-5"
        >
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {isId ? 'VZ Vault Terkunci PIN' : 'VZ Vault PIN Locked'}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {isId
                  ? `Masukkan PIN 4–6 angka untuk membuka Brankas .anf. Auto-lock aktif (${vault.pinConfig.autoLockMinutes} menit${vault.pinConfig.lockOnTabSwitch ? ' · pindah tab' : ''}).`
                  : `Enter your 4–6 digit PIN to open the .anf Vault. Auto-lock enabled (${vault.pinConfig.autoLockMinutes} min${vault.pinConfig.lockOnTabSwitch ? ' · tab switch' : ''}).`}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-400">
            <span>PBKDF2-SHA256 · 150k</span>
            <span className="tabular-nums">
              {isId
                ? `Percobaan: ${failed}/${VAULT_PIN_MAX_ATTEMPTS} (sisa ${remaining})`
                : `Attempts: ${failed}/${VAULT_PIN_MAX_ATTEMPTS} (${remaining} left)`}
            </span>
          </div>

          {fullLockError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300"
            >
              {fullLockError}
            </div>
          )}

          <form onSubmit={handleUnlockFullLock} className="space-y-4">
            <div>
              <label
                htmlFor="vault-full-lock-pin"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {isId ? 'PIN Akses VZ Vault (4–6 angka)' : 'VZ Vault Access PIN (4–6 digits)'}
              </label>
              <input
                id="vault-full-lock-pin"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                required
                value={fullLockPinInput}
                onChange={(e) => setFullLockPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono tracking-widest text-base text-center text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
              />
            </div>

            <button
              type="submit"
              disabled={vault.busy || fullLockPinInput.length < 4}
              className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Unlock className="w-4 h-4" />
              <span>{isId ? 'Buka VZ Vault' : 'Unlock VZ Vault'}</span>
            </button>

            {vault.passkeySupported && vault.passkeyEnabled && (
              <button
                type="button"
                disabled={vault.busy}
                onClick={async () => {
                  setFullLockError(null);
                  try {
                    await vault.unlockWithPasskey();
                  } catch (err) {
                    setFullLockError(err instanceof Error ? err.message : 'Passkey unlock failed');
                  }
                }}
                className="w-full py-2.5 px-4 rounded-lg border border-indigo-300 dark:border-indigo-500/40 bg-indigo-50/70 dark:bg-indigo-500/15 hover:bg-indigo-100 dark:hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-200 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>{isId ? 'Buka dengan Biometrik / Passkey' : 'Unlock with Biometrics / Passkey'}</span>
              </button>
            )}
          </form>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            {isId
              ? 'Demi keamanan perangkat bersama, 5 kali kesalahan PIN berturut-turut akan mereset kunci PIN dan brankas lokal secara otomatis. Berkas .anf Anda tetap aman dan dapat didekripsi kembali dengan frasa 12-kata.'
              : 'For shared-device protection, 5 consecutive failed PIN attempts automatically reset the local PIN lock and local mnemonic cache. Your .anf files remain safe and decryptable with your 12-word phrase.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-6 border-b border-slate-200 dark:border-[#232732]">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBackWorkspace}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>
                {isDedicatedAnfHost
                  ? isId
                    ? 'Kembali ke Hub (desk.vz.gay)'
                    : 'Back to Hub (desk.vz.gay)'
                  : isId
                  ? 'Kembali ke Ruang Kerja'
                  : 'Back to Workspace'}
              </span>
            </button>
            {isDedicatedAnfHost && (
              <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
                · anf.vz.gay · vz_anf_db (Internal VZ Desk)
              </span>
            )}
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isDedicatedAnfHost
              ? isId
                ? 'VZ ANF — Brankas Enkripsi .anf Internal VZ Desk'
                : 'VZ ANF — Internal VZ Desk .anf Cryptographic Vault'
              : isId
              ? 'Brankas Enkripsi Universal .anf'
              : 'Universal .anf Cryptographic Vault'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
            {isDedicatedAnfHost
              ? isId
                ? 'ANF (Advanced/Archival Neural File) adalah format kontainer enkripsi kriptografis internal ekosistem VZ Desk di anf.vz.gay — terpisah dari vault.vz.gay yang beroperasi di luar VZ Desk. Enkripsi AES-256-GCM + PBKDF2-SHA256 (200.000 iterasi) berjalan lokal di peramban (mode Standar, Polyglot Stealth, dan arsip ZIP ganda) dengan cadangan cloud modular pada vz_anf_db serta mendukung dekripsi .cvp dan .enc lama.'
                : "ANF (Advanced/Archival Neural File) is VZ Desk's internal cryptographic container format at anf.vz.gay — distinct from external vault.vz.gay outside the VZ Desk ecosystem. Client-side AES-256-GCM + PBKDF2-SHA256 (200,000 iterations) encryption across Standard, Polyglot Stealth, and double-encrypted ZIP modes with modular cloud backups on vz_anf_db and legacy .cvp/.enc decryption support."
              : isId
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
          <div className="flex items-center gap-1.5 ml-1">
            {vault.pinConfig.enabled && (
              <button
                type="button"
                onClick={() => {
                  vault.lockAccessNow();
                  setRevealWords(false);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{isId ? 'Kunci Sekarang' : 'Lock Now'}</span>
              </button>
            )}
            {vault.status === 'unlocked' ? (
              <button
                type="button"
                onClick={() => {
                  vault.lockVault();
                  setRevealWords(false);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
              >
                {isId ? 'Kunci 12-Kata' : 'Lock Key'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('keys')}
                className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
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
      </div>

      {/* Standalone VZ Vault Offer for Non-VZ Desk Files */}
      <div
        data-testid="vault-standalone-external-offer"
        className="p-3.5 sm:p-4 rounded-xl bg-sky-50/80 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0 mt-0.5">
            <Shield className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              {isId
                ? 'Ingin mengenkripsi berkas di luar dokumen VZ Desk?'
                : 'Want to encrypt files outside VZ Desk documents?'}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              {isId
                ? 'Untuk mengenkripsi berkas umum di perangkat Anda (foto, video, arsip, PDF, atau dokumen non-VZ Desk lainnya) secara mandiri, gunakan layanan khusus VZ Vault di vault.vz.gay.'
                : 'To encrypt general local files (photos, videos, archives, PDFs, or other non-VZ Desk files) in a dedicated standalone vault, open VZ Vault at vault.vz.gay.'}
            </p>
          </div>
        </div>
        <a
          href="https://vault.vz.gay"
          target="_blank"
          rel="noopener noreferrer"
          data-testid="vault-open-standalone-link"
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors shrink-0 whitespace-nowrap"
        >
          <span>{isId ? 'Buka vault.vz.gay' : 'Open vault.vz.gay'}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* Auto-Reset Security Alert (triggered after 5 consecutive failed PIN attempts) */}
      {vault.autoResetNotice && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200"
        >
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div>
            <span className="font-semibold">
              {isId ? 'Auto-Reset Keamanan Aktif: ' : 'Security Auto-Reset Triggered: '}
            </span>
            {isId
              ? 'Terdeteksi 5 kali PIN salah berturut-turut. Kunci PIN dan cache kunci lokal telah dihapus otomatis. Anda dapat membuat PIN baru atau memulihkan frasa 12-kata di tab Kunci & PIN.'
              : '5 consecutive failed PIN attempts detected. The local PIN verifier and cached key were automatically wiped. You can configure a new PIN or restore your 12-word phrase in the Keys & PIN tab.'}
          </div>
        </div>
      )}

      {/* MODE 3: Opt-In First-Run PIN Setup Guide */}
      {vault.showFirstRunPinGuide && (
        <section
          data-testid="vault-first-run-pin-guide"
          className="rounded-xl bg-white dark:bg-[#13161C] border border-blue-200 dark:border-blue-500/30 p-5 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-500/10 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="space-y-0.5">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isId
                    ? 'Lindungi VZ Vault dengan Kunci PIN Lokal (Opt-In 3 Mode)'
                    : 'Protect VZ Vault with a Local PIN Lock (3 Opt-In Modes)'}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {isId
                    ? 'Cegah akses tidak sah di perangkat bersama. PIN disimpan hanya sebagai verifier PBKDF2-SHA256 (150.000 iterasi) dengan auto-reset setelah 5 kali salah.'
                    : 'Prevent unauthorized access on shared devices. Your PIN is stored strictly as a salted PBKDF2-SHA256 verifier (150,000 iterations) with automatic reset after 5 failed attempts.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={vault.dismissFirstRunPinGuide}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {isId ? 'Nanti Saja (Opt-In)' : 'Maybe Later'}
            </button>
          </div>

          {policyError && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
              {policyError}
            </div>
          )}

          <form onSubmit={handleEnableAccessPin} className="space-y-3.5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              {(
                [
                  {
                    id: 'full_lock' as const,
                    title: isId ? 'Mode 1 · Kunci Penuh + Auto-Lock' : 'Mode 1 · Full Lock + Auto-Lock',
                    desc: isId
                      ? 'Layar kunci PIN penuh saat membuka VZ Vault dengan kunci otomatis.'
                      : 'Full PIN lock screen on entering VZ Vault with idle & tab auto-lock.',
                  },
                  {
                    id: 'sensitive_only' as const,
                    title: isId ? 'Mode 2 · Khusus Aksi Sensitif' : 'Mode 2 · Sensitive Actions Only',
                    desc: isId
                      ? 'Minta PIN khusus saat ekspor .anf, impor/dekripsi, atau melihat 12 kata.'
                      : 'Require PIN only for .anf export, import/decrypt, and 12-word phrase.',
                  },
                  {
                    id: 'first_run_prompt' as const,
                    title: isId ? 'Mode 3 · Wajib Buat PIN Awal' : 'Mode 3 · Mandatory First-Run PIN',
                    desc: isId
                      ? 'Aktifkan PIN awal langsung dengan penguncian penuh + kunci pindah tab.'
                      : 'Immediately enforce initial PIN setup with full lock + tab-switch lock.',
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPolicySetupMode(opt.id)}
                  className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                    policySetupMode === opt.id
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-500/10'
                      : 'border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {opt.title}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                    {opt.desc}
                  </div>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
              <div>
                <label
                  htmlFor="first-run-pin-new"
                  className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  {isId ? 'Buat PIN (4–6 angka)' : 'Create PIN (4–6 digits)'}
                </label>
                <input
                  id="first-run-pin-new"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={policyNewPin}
                  onChange={(e) => setPolicyNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••••"
                  className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono tracking-widest text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="first-run-pin-confirm"
                  className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  {isId ? 'Konfirmasi PIN' : 'Confirm PIN'}
                </label>
                <input
                  id="first-run-pin-confirm"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={policyConfirmPin}
                  onChange={(e) => setPolicyConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••••"
                  className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono tracking-widest text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="first-run-autolock"
                  className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  {isId ? 'Auto-Lock' : 'Auto-Lock'}
                </label>
                <select
                  id="first-run-autolock"
                  value={policyAutoLock}
                  onChange={(e) => setPolicyAutoLock(Number(e.target.value) as VaultAutoLockMinutes)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white"
                >
                  <option value={1}>{isId ? '1 menit' : '1 minute'}</option>
                  <option value={5}>{isId ? '5 menit' : '5 minutes'}</option>
                  <option value={15}>{isId ? '15 menit' : '15 minutes'}</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={vault.busy || policyNewPin.length < 4}
                className="py-2 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{isId ? 'Aktifkan PIN' : 'Enable PIN'}</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Primary Segmented Navigation */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
        {(
          [
            {
              id: 'encrypt' as const,
              label: isId ? '1. Enkripsi ke .anf' : '1. Encrypt to .anf',
              icon: Lock,
            },
            {
              id: 'decrypt' as const,
              label: isId ? '2. Dekripsi (.anf · .cvp)' : '2. Decrypt (.anf · .cvp)',
              icon: Unlock,
            },
            {
              id: 'cloud' as const,
              label: isId ? '3. Cadangan Cloud .anf' : '3. Cloud .anf Backups',
              icon: Cloud,
            },
            {
              id: 'keys' as const,
              label: isId ? '4. Kunci 12-Kata & PIN' : '4. 12-Word Key & PIN',
              icon: KeyRound,
            },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            data-testid={`vault-tab-${id}`}
            onClick={() => setActiveTab(id)}
            className={`py-2.5 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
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
                      ? 'Mendukung PDF, ZIP, gambar, audio, dokumen kantor, hingga arsip proyek. Semua keluaran berekstensi .anf. Untuk enkripsi berkas non-VZ Desk secara terpisah, Anda juga dapat memakai '
                      : 'Supports PDF, ZIP, images, audio, office files, or archives. Every output uses the .anf extension. For standalone encryption of non-VZ Desk files, you can also use '}
                    <a
                      href="https://vault.vz.gay"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-0.5"
                    >
                      <span>vault.vz.gay</span>
                      <ExternalLink className="w-3 h-3 inline" />
                    </a>
                    .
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
                    onClick={handleToggleRevealWords}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {revealWords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{revealWords ? (isId ? 'Sembunyikan' : 'Hide') : isId ? 'Tampilkan' : 'Reveal'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyMnemonic}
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

          {/* OPT-IN 3-MODE VAULT ACCESS PIN POLICY SETTINGS */}
          <div className="pt-5 border-t border-slate-200 dark:border-[#232732] space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>
                    {isId
                      ? 'Kebijakan Kunci PIN VZ Vault (Opt-In 3 Mode)'
                      : 'VZ Vault PIN Lock Policy (3 Opt-In Modes)'}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isId
                    ? 'Verifier PBKDF2-SHA256 (150.000 iterasi) tanpa menyimpan PIN plaintext. Auto-reset otomatis setelah 5 kali salah.'
                    : 'Salted PBKDF2-SHA256 verifier (150,000 iterations) with zero plaintext PIN storage and 5-failure auto-reset.'}
                </p>
              </div>
              <span
                className={`text-[11px] font-mono px-2 py-0.5 rounded-md border ${
                  vault.pinConfig.enabled
                    ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-100 dark:bg-[#1C202B] border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-400'
                }`}
              >
                {vault.pinConfig.enabled
                  ? vault.pinConfig.mode === 'full_lock'
                    ? isId
                      ? 'Aktif · Mode 1 (Penuh)'
                      : 'Active · Mode 1 (Full)'
                    : isId
                    ? 'Aktif · Mode 2 (Sensitif)'
                    : 'Active · Mode 2 (Sensitive)'
                  : isId
                  ? 'Nonaktif (Opt-In)'
                  : 'Off (Opt-In)'}
              </span>
            </div>

            {policyError && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                {policyError}
              </div>
            )}
            {policySuccess && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
                {policySuccess}
              </div>
            )}

            <form
              onSubmit={vault.pinConfig.enabled ? handleUpdateAccessPolicy : handleEnableAccessPin}
              className="space-y-3.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPolicySetupMode('full_lock')}
                  className={`p-3 rounded-lg border text-left cursor-pointer ${
                    policySetupMode === 'full_lock' || policySetupMode === 'first_run_prompt'
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-500/10'
                      : 'border-slate-200 dark:border-[#232732]'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {isId ? 'Mode 1 · Layar Kunci Penuh + Auto-Lock' : 'Mode 1 · Full Lock + Auto-Lock'}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {isId
                      ? 'Kunci seluruh VZ Vault saat dibuka, idle, atau pindah tab.'
                      : 'Lock the entire VZ Vault on open, idle timeout, or tab switch.'}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setPolicySetupMode('sensitive_only')}
                  className={`p-3 rounded-lg border text-left cursor-pointer ${
                    policySetupMode === 'sensitive_only'
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-500/10'
                      : 'border-slate-200 dark:border-[#232732]'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {isId ? 'Mode 2 · Khusus Aksi Sensitif' : 'Mode 2 · Sensitive Actions Gate'}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {isId
                      ? 'Minta PIN saat ekspor .anf, impor/dekripsi, dan lihat/salin 12-kata.'
                      : 'Prompt PIN on .anf export, import/decrypt, and 12-word reveal/copy.'}
                  </div>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="policy-autolock-select"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {isId ? 'Durasi Auto-Lock Idle' : 'Idle Auto-Lock Timeout'}
                    </span>
                  </label>
                  <select
                    id="policy-autolock-select"
                    value={policyAutoLock}
                    onChange={(e) => setPolicyAutoLock(Number(e.target.value) as VaultAutoLockMinutes)}
                    className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white"
                  >
                    <option value={1}>{isId ? '1 menit' : '1 minute'}</option>
                    <option value={5}>{isId ? '5 menit' : '5 minutes'}</option>
                    <option value={15}>{isId ? '15 menit' : '15 minutes'}</option>
                  </select>
                </div>

                <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] cursor-pointer self-end">
                  <input
                    type="checkbox"
                    checked={policyLockTabSwitch}
                    onChange={(e) => setPolicyLockTabSwitch(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-300">
                    {isId ? 'Kunci otomatis saat pindah tab' : 'Auto-lock when switching tabs'}
                  </span>
                </label>
              </div>

              {vault.pinConfig.enabled && (
                <div>
                  <label
                    htmlFor="policy-current-pin"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {isId
                      ? 'Verifikasi PIN Saat Ini (wajib untuk ubah/nonaktifkan)'
                      : 'Current PIN Verification (required to update/disable)'}
                  </label>
                  <input
                    id="policy-current-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={policyCurrentPin}
                    onChange={(e) => setPolicyCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono tracking-widest text-sm text-slate-900 dark:text-white"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="policy-new-pin"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {vault.pinConfig.enabled
                      ? isId
                        ? 'PIN Baru (opsional, 4–6 angka)'
                        : 'New PIN (optional, 4–6 digits)'
                      : isId
                      ? 'PIN Akses Baru (4–6 angka)'
                      : 'New Access PIN (4–6 digits)'}
                  </label>
                  <input
                    id="policy-new-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    required={!vault.pinConfig.enabled}
                    value={policyNewPin}
                    onChange={(e) => setPolicyNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono tracking-widest text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="policy-confirm-pin"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {isId ? 'Konfirmasi PIN' : 'Confirm PIN'}
                  </label>
                  <input
                    id="policy-confirm-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    required={!vault.pinConfig.enabled || policyNewPin.length > 0}
                    value={policyConfirmPin}
                    onChange={(e) => setPolicyConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono tracking-widest text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="submit"
                  disabled={vault.busy}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    {vault.pinConfig.enabled
                      ? isId
                        ? 'Simpan Kebijakan PIN'
                        : 'Save PIN Policy'
                      : isId
                      ? 'Aktifkan Kunci PIN Brankas'
                      : 'Enable Vault PIN Lock'}
                  </span>
                </button>

                {vault.pinConfig.enabled && (
                  <button
                    type="button"
                    disabled={vault.busy}
                    onClick={() => void handleDisableAccessPin()}
                    className="px-3 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                  >
                    {isId ? 'Nonaktifkan Kunci PIN' : 'Disable PIN Lock'}
                  </button>
                )}
              </div>
            </form>

            {/* Opt-in Biometric / Passkey Quick Unlock (WebAuthn) */}
            <div className="pt-4 mt-4 border-t border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  {isId ? 'Buka Cepat Biometrik / Passkey (WebAuthn — Opt-In)' : 'Biometric / Passkey Quick Unlock (WebAuthn — Opt-In)'}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {vault.passkeySupported
                    ? isId
                      ? 'Gunakan sidik jari, Face ID, atau Windows Hello lokal perangkat sebagai alternatif cepat PIN Brankas.'
                      : 'Use device fingerprint, Face ID, or Windows Hello as a fast local alternative to the Vault PIN.'
                    : isId
                    ? 'Peramban/perangkat saat ini belum mendukung WebAuthn Passkey lokal.'
                    : 'This browser/device does not expose local WebAuthn Passkey support.'}
                </p>
              </div>
              {vault.passkeySupported && (
                <div className="flex items-center gap-2">
                  {vault.passkeyEnabled ? (
                    <button
                      type="button"
                      onClick={() => {
                        vault.disableVaultPasskey();
                        setPolicySuccess(
                          isId ? 'Passkey Biometrik dinonaktifkan.' : 'Biometric Passkey disabled.'
                        );
                      }}
                      className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-500/40 text-rose-600 dark:text-rose-400 text-xs font-medium cursor-pointer"
                    >
                      {isId ? 'Nonaktifkan Passkey' : 'Disable Passkey'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={vault.busy}
                      onClick={async () => {
                        setPolicyError(null);
                        setPolicySuccess(null);
                        try {
                          await vault.registerVaultPasskey();
                          setPolicySuccess(
                            isId
                              ? 'Biometrik / Passkey berhasil didaftarkan untuk perangkat ini.'
                              : 'Biometric Passkey registered for this device.'
                          );
                        } catch (err) {
                          setPolicyError(err instanceof Error ? err.message : 'Passkey registration failed');
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                    >
                      {isId ? 'Aktifkan Biometrik / Passkey' : 'Enable Biometric / Passkey'}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: ZERO-KNOWLEDGE CLOUD .anf BACKUPS (DESK-GENERATED ONLY)      */}
      {/* =================================================================== */}
      {activeTab === 'cloud' && (
        <div data-testid="vault-cloud-backups-panel" className="space-y-4">
          <div className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 max-w-3xl">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Cloud className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>
                    {isId
                      ? 'Cadangan Cloud .anf Terenkripsi (Zero-Knowledge · Khusus 17 Aplikasi VZ Desk)'
                      : 'Encrypted Cloud .anf Backups (Zero-Knowledge · VZ Desk 17 Apps Only)'}
                  </span>
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {isId
                    ? 'Seluruh berkas .anf dienkripsi AES-256-GCM di perangkat Anda sebelum dikirim. Kunci/passphrase hanya ada di sisi klien sehingga tidak dapat dibaca oleh server maupun developer. Untuk mencegah penyalahgunaan penyimpanan, server hanya menerima .anf yang dibuat langsung dari 17 aplikasi VZ Desk (bukan unggahan berkas eksternal manual). Kami tetap menekankan agar Anda mengunduh salinan lokal .anf.'
                    : 'All .anf files are encrypted client-side with AES-256-GCM before upload. Neither the server nor developers can read them. To prevent storage abuse, only .anf containers generated from VZ Desk’s 17 native apps are accepted (manual external uploads are blocked). Local .anf downloads remain strongly recommended.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono text-[11px] text-slate-700 dark:text-slate-300 tabular-nums">
                  {cloudBackups.length}/{ANF_CLOUD_BACKUP_MAX_ITEMS}{' '}
                  {isId ? 'berkas' : 'files'} · {formatBytes(cloudTotalBytes)} /{' '}
                  {formatBytes(ANF_CLOUD_BACKUP_MAX_TOTAL_BYTES)}
                </div>
                <button
                  type="button"
                  data-testid="vault-export-audit-csv-btn"
                  onClick={() => {
                    const cleanRecords = cloudBackups.map((b) =>
                      sanitizeVaultAuditMeta({
                        backupId: b.id,
                        fileName: b.fileName,
                        containerMode: b.mode,
                        vzDocType: b.vzDocType,
                        vzDocTitle: b.vzDocTitle,
                        sizeBytes: b.sizeBytes,
                        action: 'cloud_backup_stored',
                        status: 'success',
                      })
                    );
                    exportStructuredLogAsCsv({
                      fileBaseName: 'vz-vault-anf-audit',
                      reportTitle: isId
                        ? 'Log Audit Brankas .anf (Zero-Knowledge · Tanpa Kunci)'
                        : 'VZ .anf Vault Audit Log (Zero-Knowledge · No Keys)',
                      sourceFeature: 'vault_anf',
                      headers: ['Created At', 'Backup ID', 'File Name', 'Mode', 'VZ App Type', 'Document Title', 'Size (Bytes)'],
                      rows: cloudBackups.map((b) => [
                        b.createdAt,
                        b.id,
                        b.fileName,
                        b.mode,
                        b.vzDocType,
                        b.vzDocTitle,
                        b.sizeBytes,
                      ]),
                      jsonRecords: cleanRecords,
                      lang,
                      metaSummary: 'Zero-Knowledge Metadata Only (0 passphrases, 0 keys)',
                    });
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{isId ? 'Audit .csv' : 'Audit .csv'}</span>
                </button>
                <button
                  type="button"
                  data-testid="vault-export-audit-json-btn"
                  onClick={() => {
                    const cleanRecords = cloudBackups.map((b) => ({
                      createdAt: b.createdAt,
                      ...sanitizeVaultAuditMeta({
                        backupId: b.id,
                        fileName: b.fileName,
                        containerMode: b.mode,
                        vzDocType: b.vzDocType,
                        vzDocTitle: b.vzDocTitle,
                        sizeBytes: b.sizeBytes,
                        action: 'cloud_backup_stored',
                        status: 'success',
                      }),
                    }));
                    exportStructuredLogAsJson({
                      fileBaseName: 'vz-vault-anf-audit',
                      reportTitle: isId
                        ? 'Log Audit Brankas .anf (Zero-Knowledge · Tanpa Kunci)'
                        : 'VZ .anf Vault Audit Log (Zero-Knowledge · No Keys)',
                      sourceFeature: 'vault_anf',
                      headers: [],
                      rows: [],
                      jsonRecords: cleanRecords,
                      lang,
                      metaSummary: 'Zero-Knowledge Metadata Only (0 passphrases, 0 keys)',
                    });
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>.json</span>
                </button>
                <button
                  type="button"
                  onClick={() => void fetchCloudBackups()}
                  disabled={cloudLoading}
                  className="p-2 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1C202B] cursor-pointer"
                  title={isId ? 'Muat ulang daftar cadangan' : 'Refresh backups'}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${cloudLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-[#1E232D] flex flex-col sm:flex-row sm:items-center gap-2.5">
              <label
                htmlFor="cloud-decrypt-pass"
                className="text-xs font-medium text-slate-700 dark:text-slate-300 shrink-0"
              >
                {isId ? 'Passphrase dekripsi (opsional jika 12-kata terbuka):' : 'Decryption passphrase:'}
              </label>
              <input
                id="cloud-decrypt-pass"
                type="password"
                value={cloudDecryptPass}
                onChange={(e) => setCloudDecryptPass(e.target.value)}
                placeholder={
                  vault.status === 'unlocked'
                    ? isId
                      ? 'Kosongkan untuk memakai kunci 12-kata aktif...'
                      : 'Leave empty to use unlocked 12-word key...'
                    : isId
                    ? 'Masukkan passphrase saat membuat .anf...'
                    : 'Enter the passphrase used when encrypting...'
                }
                className="flex-1 px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white"
              />
            </div>

            {cloudError && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                {cloudError}
              </div>
            )}
            {cloudNotice && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
                {cloudNotice}
              </div>
            )}

            {cloudLoading && cloudBackups.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {isId ? 'Memuat cadangan cloud terenkripsi...' : 'Loading encrypted cloud backups...'}
              </div>
            ) : cloudBackups.length === 0 ? (
              <div className="py-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-[#232732] space-y-1.5">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {isId
                    ? 'Belum ada cadangan .anf di cloud.'
                    : 'No cloud .anf backups stored yet.'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isId
                    ? 'Buka dokumen Diary atau salah satu dari 17 aplikasi VZ Desk, lalu klik tombol .anf untuk mengunduh lokal atau menyimpan cadangan cloud terenkripsi.'
                    : 'Open a Diary or any of the 17 VZ Desk apps and click the .anf button to download locally or save an encrypted cloud backup.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#1E232D] border border-slate-200 dark:border-[#232732] rounded-xl overflow-hidden">
                {cloudBackups.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#13161C]"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {item.vzDocTitle}
                        </span>
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 uppercase">
                          {item.vzDocType}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          {item.mode} · {formatBytes(item.sizeBytes)}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.fileName} · {new Date(item.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={cloudBusyId === item.id}
                        onClick={() => void handleDownloadCloudBackup(item)}
                        className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <CloudDownload className="w-3.5 h-3.5" />
                        <span>{isId ? 'Unduh .anf' : 'Download .anf'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={cloudBusyId === item.id}
                        onClick={() => void handleDecryptCloudBackupToDesk(item)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#1C202B] disabled:opacity-50 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        <span>{isId ? 'Dekripsi ke Desk' : 'Decrypt to Desk'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={cloudBusyId === item.id}
                        onClick={() => void handleDeleteCloudBackup(item)}
                        className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                        title={isId ? 'Hapus dari cloud' : 'Delete from cloud'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODE 2: Sensitive-Action PIN Verification Modal */}
      {pendingSensitiveAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="sensitive-pin-modal-title"
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-500/10 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h3
                    id="sensitive-pin-modal-title"
                    className="text-sm font-semibold text-slate-900 dark:text-white"
                  >
                    {isId ? 'Verifikasi PIN Aksi Sensitif' : 'Sensitive Action PIN Check'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {pendingSensitiveAction.label}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingSensitiveAction(null);
                  setSensitivePinInput('');
                  setSensitivePinError(null);
                }}
                aria-label="Close PIN prompt"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {sensitivePinError && (
              <div
                role="alert"
                className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-1.5"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{sensitivePinError}</span>
              </div>
            )}

            <form onSubmit={handleConfirmSensitivePin} className="space-y-3">
              <div>
                <label
                  htmlFor="sensitive-action-pin-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  {isId ? 'Masukkan PIN Brankas (4–6 angka)' : 'Enter Vault PIN (4–6 digits)'}
                </label>
                <input
                  id="sensitive-action-pin-input"
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={6}
                  required
                  value={sensitivePinInput}
                  onChange={(e) => setSensitivePinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••••"
                  className="w-full px-3 py-2.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono tracking-widest text-sm text-center text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPendingSensitiveAction(null);
                    setSensitivePinInput('');
                    setSensitivePinError(null);
                  }}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  {isId ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={vault.busy || sensitivePinInput.length < 4}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  {isId ? 'Verifikasi & Lanjutkan' : 'Verify & Continue'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
