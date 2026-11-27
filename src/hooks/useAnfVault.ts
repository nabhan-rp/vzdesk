import { useCallback, useState } from 'react';
import {
  decryptMnemonicWithPin,
  encryptMnemonicWithPin,
  generateMnemonic,
  normalizeMnemonicInput,
  type EncryptedLocalVaultRecord,
} from '../utils/vaultCrypto';
import { safeStorageGet, safeStorageRemove, safeStorageSet } from '../utils/browserCompat';

const STORAGE_KEY = 'vz_desk_anf_pin_vault_v1';

export type LocalVaultStatus = 'uninitialized' | 'locked' | 'unlocked';

function loadEncryptedVaultRecord(): EncryptedLocalVaultRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = safeStorageGet(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<EncryptedLocalVaultRecord>;
    if (
      parsed.format === 'vz-anf-pin-vault-v1' &&
      typeof parsed.salt === 'string' &&
      typeof parsed.iv === 'string' &&
      typeof parsed.ciphertext === 'string'
    ) {
      return parsed as EncryptedLocalVaultRecord;
    }
  } catch {
    // Corrupted storage entry — treat as uninitialized
  }
  return null;
}

export function useAnfVault() {
  const [record, setRecord] = useState<EncryptedLocalVaultRecord | null>(() =>
    loadEncryptedVaultRecord()
  );
  // Decrypted 12-word phrase is kept strictly in React memory (never persisted in plaintext)
  const [mnemonic, setMnemonic] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  const status: LocalVaultStatus = !record
    ? 'uninitialized'
    : mnemonic
    ? 'unlocked'
    : 'locked';

  const setupNewVault = useCallback(async (pin: string) => {
    setBusy(true);
    try {
      const words = generateMnemonic(12);
      const encrypted = await encryptMnemonicWithPin(words, pin);
      safeStorageSet(STORAGE_KEY, JSON.stringify(encrypted));
      setRecord(encrypted);
      setMnemonic(words);
      return words;
    } finally {
      setBusy(false);
    }
  }, []);

  const importMnemonicVault = useCallback(async (pin: string, rawPhrase: string) => {
    const words = normalizeMnemonicInput(rawPhrase);
    if (words.length !== 12) {
      throw new Error('Frasa pemulihan harus terdiri dari tepat 12 kata (dipisahkan spasi).');
    }
    setBusy(true);
    try {
      const encrypted = await encryptMnemonicWithPin(words, pin);
      safeStorageSet(STORAGE_KEY, JSON.stringify(encrypted));
      setRecord(encrypted);
      setMnemonic(words);
      return words;
    } finally {
      setBusy(false);
    }
  }, []);

  const unlockVault = useCallback(
    async (pin: string) => {
      if (!record) throw new Error('Brankas belum diinisialisasi.');
      setBusy(true);
      try {
        const words = await decryptMnemonicWithPin(record, pin);
        setMnemonic(words);
        return words;
      } finally {
        setBusy(false);
      }
    },
    [record]
  );

  const lockVault = useCallback(() => {
    setMnemonic(null);
  }, []);

  const resetVault = useCallback(() => {
    safeStorageRemove(STORAGE_KEY);
    setRecord(null);
    setMnemonic(null);
  }, []);

  return {
    status,
    mnemonic,
    vaultPassphrase: mnemonic ? mnemonic.join(' ') : null,
    createdAt: record?.createdAt ?? null,
    busy,
    setupNewVault,
    importMnemonicVault,
    unlockVault,
    lockVault,
    resetVault,
  };
}
