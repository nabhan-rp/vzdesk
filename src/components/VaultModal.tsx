import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, CloudUpload, Download, KeyRound, Lock, ShieldCheck, Unlock, Upload, X } from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import type { useAnfVault } from '../hooks/useAnfVault';
import type { DeskDocument, Language } from '../types/desk';
import { downloadBlobFile } from '../utils/download';
import {
  ANF_CLOUD_BACKUP_MAX_BYTES,
  decryptUniversalVault,
  encodeAnfBytesToBase64,
  encryptBytesToAnf,
  inspectEncryptedBytes,
  serializeDeskDocumentPackageForAnf,
  VAULT_PIN_MAX_ATTEMPTS,
  type AnfContainerMode,
  type DetectedContainerInfo,
  type RestoredDeskDocument,
} from '../utils/vaultCrypto';

type VaultHandle = ReturnType<typeof useAnfVault>;

interface VaultModalProps {
  isOpen: boolean;
  initialTab?: 'encrypt' | 'decrypt';
  lang: Language;
  activeDoc: DeskDocument | null;
  vault: VaultHandle;
  bearerToken?: string | null;
  getAuth0AccessToken?: () => Promise<string | null>;
  onClose: () => void;
  onRestoreDeskDocument: (restored: RestoredDeskDocument) => Promise<void>;
  onOpenFullVault: () => void;
}

export function VaultModal({
  isOpen,
  initialTab = 'encrypt',
  lang,
  activeDoc,
  vault,
  bearerToken,
  getAuth0AccessToken,
  onClose,
  onRestoreDeskDocument,
  onOpenFullVault,
}: VaultModalProps) {
  const t = DESK_COPY[lang].vault;
  const docCopy = DESK_COPY[lang].docTypes;
  const isId = lang === 'id';

  const [tab, setTab] = useState<'encrypt' | 'decrypt'>(activeDoc ? initialTab : 'decrypt');
  const [keySource, setKeySource] = useState<'mnemonic' | 'custom'>(
    vault.status === 'unlocked' ? 'mnemonic' : 'custom'
  );
  const [mode, setMode] = useState<AnfContainerMode>('standard');
  const [passphrase, setPassphrase] = useState('');
  const [fileBuffer, setFileBuffer] = useState<ArrayBuffer | null>(null);
  const [fileName, setFileName] = useState('');
  const [detected, setDetected] = useState<DetectedContainerInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [accessPinInput, setAccessPinInput] = useState('');
  const [unlockPinInput, setUnlockPinInput] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTab(activeDoc ? initialTab : 'decrypt');
    setKeySource(vault.status === 'unlocked' ? 'mnemonic' : 'custom');
    setError(null);
    setStatus(null);
    setAccessPinInput('');
    setUnlockPinInput('');
  }, [isOpen, initialTab, activeDoc, vault.status]);

  if (!isOpen) return null;

  const resolveKey = (): string => {
    if (keySource === 'mnemonic') {
      if (!vault.vaultPassphrase) {
        throw new Error(
          isId
            ? 'Brankas 12-kata masih terkunci. Buka lewat halaman Brankas .anf atau pilih Passphrase Kustom.'
            : '12-word vault is locked. Unlock it in the .anf Vault page or switch to Custom Passphrase.'
        );
      }
      return vault.vaultPassphrase;
    }
    if (passphrase.trim().length < 4) {
      throw new Error(
        isId ? 'Kata sandi minimal 4 karakter.' : 'Passphrase must be at least 4 characters.'
      );
    }
    return passphrase.trim();
  };

  const verifySensitivePinIfNeeded = async (): Promise<boolean> => {
    if (!vault.requiresSensitivePinGate) return true;
    if (!/^\d{4,6}$/.test(accessPinInput.trim())) {
      setError(
        isId
          ? 'Mode 2 aktif: masukkan PIN Brankas (4–6 angka) untuk melanjutkan.'
          : 'Mode 2 active: enter your 4–6 digit Vault PIN to continue.'
      );
      return false;
    }
    const res = await vault.verifyAccessPin(accessPinInput.trim());
    setAccessPinInput('');
    if (!res.ok) {
      setError(
        res.autoResetTriggered
          ? isId
            ? '5 kali PIN salah. Kunci PIN & brankas lokal direset otomatis.'
            : '5 failed PIN attempts. Local PIN lock and vault were automatically reset.'
          : isId
          ? `PIN Brankas salah. Sisa percobaan: ${res.remainingAttempts}/${VAULT_PIN_MAX_ATTEMPTS}.`
          : `Incorrect Vault PIN. Remaining attempts: ${res.remainingAttempts}/${VAULT_PIN_MAX_ATTEMPTS}.`
      );
      return false;
    }
    return true;
  };

  const handleModalUnlockFullLock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await vault.verifyAccessPin(unlockPinInput.trim());
    setUnlockPinInput('');
    if (!res.ok) {
      setError(
        res.autoResetTriggered
          ? isId
            ? '5 kali PIN salah berturut-turut. Kunci PIN & brankas lokal direset otomatis.'
            : '5 consecutive failed attempts. Local PIN lock and vault were reset.'
          : isId
          ? `PIN salah. Sisa percobaan: ${res.remainingAttempts}/${VAULT_PIN_MAX_ATTEMPTS}.`
          : `Incorrect PIN. Remaining attempts: ${res.remainingAttempts}/${VAULT_PIN_MAX_ATTEMPTS}.`
      );
    }
  };

  const handleEncrypt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDoc) return;
    setError(null);
    setStatus(null);

    if (!(await verifySensitivePinIfNeeded())) return;

    let key: string;
    try {
      key = resolveKey();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Key required');
      return;
    }

    setBusy(true);
    try {
      const serialized = await serializeDeskDocumentPackageForAnf(activeDoc);
      const result = await encryptBytesToAnf(serialized.bytes, key, {
        fileName: serialized.fileName,
        mimeType: serialized.mimeType,
        mode,
        vzDocType: serialized.vzDocType,
        vzDocTitle: serialized.vzDocTitle,
      });
      downloadBlobFile(result.outputFileName, result.bytes, 'application/octet-stream');
      setStatus(
        isId
          ? `Berkas ${result.outputFileName} (${mode === 'polyglot' ? 'Polyglot' : 'Standar'}) berhasil diunduh ke perangkat Anda.`
          : `Encrypted ${result.outputFileName} (${mode}) downloaded to your device.`
      );
      setPassphrase('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Encryption failed');
    } finally {
      setBusy(false);
    }
  };

  const handleEncryptToCloudBackup = async () => {
    if (!activeDoc) return;
    setError(null);
    setStatus(null);

    if (!(await verifySensitivePinIfNeeded())) return;

    let key: string;
    try {
      key = resolveKey();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Key required');
      return;
    }

    setBusy(true);
    try {
      const serialized = await serializeDeskDocumentPackageForAnf(activeDoc);
      const result = await encryptBytesToAnf(serialized.bytes, key, {
        fileName: serialized.fileName,
        mimeType: serialized.mimeType,
        mode,
        vzDocType: serialized.vzDocType,
        vzDocTitle: serialized.vzDocTitle,
      });

      if (result.bytes.byteLength > ANF_CLOUD_BACKUP_MAX_BYTES) {
        throw new Error(
          isId
            ? 'Ukuran berkas .anf melebihi batas cadangan cloud (maks 2 MB). Silakan unduh .anf secara lokal ke perangkat Anda.'
            : 'Encrypted .anf file exceeds cloud backup limit (max 2 MB). Please download locally instead.'
        );
      }

      const token =
        bearerToken || (getAuth0AccessToken ? await getAuth0AccessToken() : null);
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch('/api/vault/backups', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          fileName: result.outputFileName,
          vzDocType: activeDoc.type,
          vzDocTitle: activeDoc.title,
          mode,
          anfBase64: encodeAnfBytesToBase64(result.bytes),
        }),
      });
      const data = (await res.json()) as { error?: string; backup?: { fileName: string } };
      if (!res.ok) {
        throw new Error(
          data.error ||
            (isId
              ? 'Gagal menyimpan cadangan .anf terenkripsi ke cloud.'
              : 'Failed to save encrypted .anf backup to cloud.')
        );
      }

      setStatus(
        isId
          ? `Cadangan terenkripsi "${result.outputFileName}" tersimpan di Cloud (Zero-Knowledge). Server maupun developer tidak dapat membacanya — tetap simpan salinan lokal .anf dan passphrase Anda.`
          : `Zero-knowledge encrypted backup "${result.outputFileName}" saved to Cloud. Neither the server nor developers can read it — we still recommend keeping a local .anf copy.`
      );
      setPassphrase('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cloud backup failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDecrypt = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatus(null);
    if (!fileBuffer) {
      setError(
        isId
          ? 'Pilih berkas .anf, .cvp, atau .enc terlebih dahulu.'
          : 'Select a .anf, .cvp, or .enc file first.'
      );
      return;
    }

    if (!(await verifySensitivePinIfNeeded())) return;

    let key: string;
    try {
      key = resolveKey();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Key required');
      return;
    }

    setBusy(true);
    try {
      const result = await decryptUniversalVault(fileBuffer, key);
      if (result.restoredDeskDoc) {
        await onRestoreDeskDocument(result.restoredDeskDoc);
        setPassphrase('');
        setFileBuffer(null);
        setFileName('');
        setDetected(null);
        onClose();
      } else {
        downloadBlobFile(result.fileName, result.bytes, result.mimeType);
        setStatus(
          isId
            ? `Berkas biner "${result.fileName}" berhasil didekripsi & diunduh.`
            : `Binary file "${result.fileName}" decrypted and downloaded.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decryption failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="vault-modal-title"
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between gap-2">
          <div>
            <h2 id="vault-modal-title" className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {t.title}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{t.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close vault modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[82dvh] overflow-y-auto">
          {vault.isFullLockActive ? (
            <form onSubmit={handleModalUnlockFullLock} className="space-y-4">
              <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20 text-xs text-blue-800 dark:text-blue-200">
                {isId
                  ? 'Mode 1 aktif: VZ Vault terkunci PIN. Masukkan PIN 4–6 angka untuk melanjutkan enkripsi/dekripsi.'
                  : 'Mode 1 active: VZ Vault is PIN-locked. Enter your 4–6 digit PIN to continue.'}
              </div>
              {error && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}
              <div>
                <label
                  htmlFor="vault-modal-full-pin"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  {isId ? 'PIN Akses VZ Vault (4–6 angka)' : 'VZ Vault Access PIN (4–6 digits)'}
                </label>
                <input
                  id="vault-modal-full-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={unlockPinInput}
                  onChange={(e) => setUnlockPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••••"
                  className="w-full px-3 py-2.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono tracking-widest text-sm text-center text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={vault.busy || unlockPinInput.length < 4}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Unlock className="w-4 h-4" />
                <span>{isId ? 'Buka Kunci PIN' : 'Unlock Vault PIN'}</span>
              </button>
              {vault.passkeySupported && vault.passkeyEnabled && (
                <button
                  type="button"
                  disabled={vault.busy}
                  onClick={async () => {
                    setError(null);
                    try {
                      await vault.unlockWithPasskey();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Passkey unlock failed');
                    }
                  }}
                  className="w-full py-2 px-4 rounded-lg border border-indigo-300 dark:border-indigo-500/40 bg-indigo-50/70 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{isId ? 'Buka dengan Biometrik / Passkey' : 'Unlock with Biometrics / Passkey'}</span>
                </button>
              )}
            </form>
          ) : (
          <>
          {/* Encrypt / Decrypt Switcher */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#1C202B]">
            <button
              type="button"
              disabled={!activeDoc}
              onClick={() => {
                setTab('encrypt');
                setError(null);
              }}
              className={`py-1.5 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                tab === 'encrypt'
                  ? 'bg-white dark:bg-[#262C3B] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.encryptTab}
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('decrypt');
                setError(null);
              }}
              className={`py-1.5 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                tab === 'decrypt'
                  ? 'bg-white dark:bg-[#262C3B] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.decryptTab}
            </button>
          </div>

          {/* Key Source Switcher (12-Word Vault vs Custom Passphrase) */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setKeySource('mnemonic')}
              className={`py-1.5 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                keySource === 'mnemonic'
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-400'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{isId ? '12-Kata Brankas' : '12-Word Vault'}</span>
            </button>
            <button
              type="button"
              onClick={() => setKeySource('custom')}
              className={`py-1.5 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                keySource === 'custom'
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-400'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{isId ? 'Passphrase Kustom' : 'Custom Passphrase'}</span>
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {status && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
              {status}
            </div>
          )}

          {vault.requiresSensitivePinGate && (
            <div className="p-3 rounded-lg bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 space-y-1.5">
              <label
                htmlFor="vault-modal-sensitive-pin"
                className="block text-[11px] font-semibold text-blue-800 dark:text-blue-200"
              >
                {isId
                  ? 'Mode 2 · Verifikasi PIN Aksi Sensitif (4–6 angka)'
                  : 'Mode 2 · Sensitive Action PIN Check (4–6 digits)'}
              </label>
              <input
                id="vault-modal-sensitive-pin"
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={accessPinInput}
                onChange={(e) => setAccessPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#0B0D11] border border-blue-200 dark:border-blue-500/30 font-mono tracking-widest text-xs text-slate-900 dark:text-white"
              />
            </div>
          )}

          {tab === 'encrypt' && activeDoc ? (
            <form onSubmit={handleEncrypt} className="space-y-3.5">
              <div className="p-3 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="text-slate-500 dark:text-slate-400">
                    {docCopy[activeDoc.type].label}
                  </div>
                  <div className="mt-0.5 font-semibold text-slate-900 dark:text-white truncate">
                    {activeDoc.title}
                  </div>
                </div>
                <span className="font-mono text-[11px] text-blue-700 dark:text-blue-400 shrink-0">
                  → .anf
                </span>
              </div>

              {/* Standard vs Polyglot Mode */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setMode('standard')}
                  className={`py-1.5 px-2.5 rounded-lg border text-xs font-medium cursor-pointer ${
                    mode === 'standard'
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {isId ? 'Mode Standar .anf' : 'Standard .anf'}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('polyglot')}
                  className={`py-1.5 px-2.5 rounded-lg border text-xs font-medium cursor-pointer ${
                    mode === 'polyglot'
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {isId ? 'Polyglot Stealth .anf' : 'Polyglot Stealth .anf'}
                </button>
              </div>

              {keySource === 'custom' ? (
                <div>
                  <label
                    htmlFor="vault-pass-enc"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t.passphraseLabel}
                  </label>
                  <input
                    id="vault-pass-enc"
                    type="password"
                    required
                    minLength={4}
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder={t.passphrasePlaceholder}
                    className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                  />
                </div>
              ) : vault.status === 'unlocked' ? (
                <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    {isId
                      ? 'Menggunakan kunci 12-kata brankas yang aktif.'
                      : 'Using your unlocked 12-word vault key.'}
                  </span>
                </div>
              ) : (
                <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-200">
                  {isId
                    ? 'Brankas 12-kata belum terbuka. Klik "Buka Halaman Brankas .anf" di bawah untuk membuka dengan PIN.'
                    : '12-word vault is locked. Open the full .anf Vault page below to unlock with PIN.'}
                </div>
              )}

              <div className="space-y-2">
                <button
                  type="submit"
                  disabled={busy}
                  data-testid="vault-download-anf-btn"
                  className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {isId
                      ? 'Unduh .anf ke Perangkat (Direkomendasikan)'
                      : 'Download .anf to Device (Recommended)'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  data-testid="vault-cloud-backup-anf-btn"
                  onClick={() => void handleEncryptToCloudBackup()}
                  className="w-full py-2 px-4 rounded-lg border border-slate-300 dark:border-[#343B4C] hover:bg-slate-50 dark:hover:bg-[#1C202B] disabled:opacity-50 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CloudUpload className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>
                    {isId
                      ? 'Simpan Cadangan Terenkripsi ke Cloud (Zero-Knowledge)'
                      : 'Save Encrypted Backup to Cloud (Zero-Knowledge)'}
                  </span>
                </button>

                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {isId
                    ? 'Terenkripsi AES-256-GCM di perangkat Anda — kunci/passphrase tidak pernah dikirim ke server sehingga tidak dapat dibaca oleh server maupun developer. Cadangan cloud hanya untuk dokumen 17 aplikasi VZ Desk (maks 2 MB/berkas, 10 berkas). Kami tetap menganjurkan mengunduh berkas .anf secara lokal.'
                    : 'Encrypted client-side with AES-256-GCM — your key/passphrase never leaves your device, so neither the server nor developers can read it. Cloud backups are strictly for VZ Desk 17-app files (max 2 MB/file, 10 files). Downloading .anf locally is strongly recommended.'}
                </p>
              </div>
            </form>
          ) : (
            <form onSubmit={handleDecrypt} className="space-y-3.5">
              <div>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".anf,.cvp,.enc,*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setError(null);
                    setStatus(null);
                    setFileName(file.name);
                    void file.arrayBuffer().then((buf) => {
                      setFileBuffer(buf);
                      setDetected(inspectEncryptedBytes(buf));
                    });
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="w-full py-3 px-4 rounded-lg border border-dashed border-slate-300 dark:border-[#343B4C] text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-blue-500 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span className="truncate">{fileName || t.selectEncFile}</span>
                </button>
              </div>

              {detected && (
                <div className="p-2.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-slate-900 dark:text-white">
                    {detected.vzDocTitle || detected.fileName}
                  </span>
                  <span className="font-mono text-[11px] text-blue-700 dark:text-blue-400 shrink-0">
                    {detected.kind}
                  </span>
                </div>
              )}

              {keySource === 'custom' && (
                <div>
                  <label
                    htmlFor="vault-pass-dec"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t.passphraseLabel}
                  </label>
                  <input
                    id="vault-pass-dec"
                    type="password"
                    required
                    minLength={4}
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder={t.passphrasePlaceholder}
                    className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={busy || !fileBuffer}
                className="w-full py-2.5 px-4 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {detected?.vzDocType ? <Unlock className="w-4 h-4" /> : <Download className="w-4 h-4" />}
                <span>{t.decryptAndOpen}</span>
              </button>
            </form>
          )}

          {/* Link to full Brankas .anf page */}
          <div className="pt-3 border-t border-slate-200 dark:border-[#232732]">
            <button
              type="button"
              onClick={onOpenFullVault}
              className="w-full py-2 px-3 rounded-lg border border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#1C202B] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center justify-between cursor-pointer transition-colors"
            >
              <span>
                {isId
                  ? 'Buka Halaman Brankas .anf (Multi-File · ZIP Ganda · 12-Kata)'
                  : 'Open Full .anf Vault (Multi-File · Double-ZIP · 12-Word Key)'}
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
          </>
          )}
        </div>
      </div>
    </div>
  );
}
