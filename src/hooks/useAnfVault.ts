import { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyVaultPinAttemptResult,
  createVaultPinVerifier,
  decryptMnemonicWithPin,
  DEFAULT_VAULT_PIN_CONFIG,
  encryptMnemonicWithPin,
  generateMnemonic,
  normalizeMnemonicInput,
  VAULT_PIN_MAX_ATTEMPTS,
  verifyVaultPin,
  type EncryptedLocalVaultRecord,
  type VaultAutoLockMinutes,
  type VaultPinConfig,
  type VaultPinMode,
} from '../utils/vaultCrypto';
import { safeStorageGet, safeStorageRemove, safeStorageSet } from '../utils/browserCompat';

const STORAGE_KEY = 'vz_desk_anf_pin_vault_v1';
const PIN_POLICY_STORAGE_KEY = 'vz_desk_vault_pin_policy_v1';
const PASSKEY_CRED_STORAGE_KEY = 'vz_desk_vault_passkey_cred_v1';

export type LocalVaultStatus = 'uninitialized' | 'locked' | 'unlocked';

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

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

function loadVaultPinConfig(): VaultPinConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_VAULT_PIN_CONFIG };
  try {
    const raw = safeStorageGet(PIN_POLICY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_VAULT_PIN_CONFIG };
    const parsed = JSON.parse(raw) as Partial<VaultPinConfig>;
    const validMode: VaultPinMode =
      parsed.mode === 'full_lock' ||
      parsed.mode === 'sensitive_only' ||
      parsed.mode === 'first_run_prompt'
        ? parsed.mode
        : DEFAULT_VAULT_PIN_CONFIG.mode;
    const validMinutes: VaultAutoLockMinutes =
      parsed.autoLockMinutes === 1 ||
      parsed.autoLockMinutes === 5 ||
      parsed.autoLockMinutes === 15
        ? parsed.autoLockMinutes
        : DEFAULT_VAULT_PIN_CONFIG.autoLockMinutes;
    const hasVerifier =
      parsed.verifier &&
      parsed.verifier.algorithm === 'PBKDF2-SHA256' &&
      typeof parsed.verifier.salt === 'string' &&
      typeof parsed.verifier.hash === 'string';

    return {
      enabled: Boolean(parsed.enabled && hasVerifier),
      mode: validMode,
      autoLockMinutes: validMinutes,
      lockOnTabSwitch:
        typeof parsed.lockOnTabSwitch === 'boolean'
          ? parsed.lockOnTabSwitch
          : DEFAULT_VAULT_PIN_CONFIG.lockOnTabSwitch,
      failedAttempts:
        typeof parsed.failedAttempts === 'number' && parsed.failedAttempts >= 0
          ? Math.min(VAULT_PIN_MAX_ATTEMPTS, Math.floor(parsed.failedAttempts))
          : 0,
      maxAttempts: VAULT_PIN_MAX_ATTEMPTS,
      verifier: hasVerifier ? parsed.verifier! : null,
      firstRunGuideDismissed: Boolean(parsed.firstRunGuideDismissed),
      lastAutoResetAt:
        typeof parsed.lastAutoResetAt === 'string' ? parsed.lastAutoResetAt : undefined,
    };
  } catch {
    return { ...DEFAULT_VAULT_PIN_CONFIG };
  }
}

function persistVaultPinConfig(config: VaultPinConfig): void {
  safeStorageSet(PIN_POLICY_STORAGE_KEY, JSON.stringify(config));
}

export function useAnfVault() {
  const [record, setRecord] = useState<EncryptedLocalVaultRecord | null>(() =>
    loadEncryptedVaultRecord()
  );
  // Decrypted 12-word phrase is kept strictly in React memory (never persisted in plaintext)
  const [mnemonic, setMnemonic] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  // Opt-in 3-Mode Vault Access PIN Policy
  const [pinConfig, setPinConfig] = useState<VaultPinConfig>(() => loadVaultPinConfig());
  const [pinSessionUnlocked, setPinSessionUnlocked] = useState<boolean>(() => {
    const initial = loadVaultPinConfig();
    return !(initial.enabled && initial.mode === 'full_lock');
  });
  const [autoResetNotice, setAutoResetNotice] = useState<boolean>(false);
  const [passkeyCredId, setPasskeyCredId] = useState<string | null>(() =>
    typeof window !== 'undefined' ? safeStorageGet(PASSKEY_CRED_STORAGE_KEY) : null
  );
  const passkeySupported =
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    Boolean(navigator?.credentials?.create) &&
    Boolean(navigator?.credentials?.get);
  const autoLockTimerRef = useRef<number | null>(null);

  const status: LocalVaultStatus = !record
    ? 'uninitialized'
    : mnemonic
    ? 'unlocked'
    : 'locked';

  const isFullLockActive =
    pinConfig.enabled && pinConfig.mode === 'full_lock' && !pinSessionUnlocked;

  const requiresSensitivePinGate =
    pinConfig.enabled && pinConfig.mode === 'sensitive_only';

  const showFirstRunPinGuide =
    !pinConfig.enabled && !pinConfig.firstRunGuideDismissed;

  const lockAccessNow = useCallback(() => {
    setMnemonic(null);
    if (pinConfig.enabled && pinConfig.mode === 'full_lock') {
      setPinSessionUnlocked(false);
    }
  }, [pinConfig.enabled, pinConfig.mode]);

  // Idle Auto-Lock Timer (1 / 5 / 15 min) + Lock on Tab Switch (visibilitychange)
  useEffect(() => {
    if (typeof window === 'undefined' || !pinConfig.enabled) return;

    const isSessionActive =
      (pinConfig.mode === 'full_lock' && pinSessionUnlocked) || mnemonic !== null;
    if (!isSessionActive) return;

    const timeoutMs = pinConfig.autoLockMinutes * 60 * 1000;

    const scheduleAutoLock = () => {
      if (autoLockTimerRef.current !== null) {
        window.clearTimeout(autoLockTimerRef.current);
      }
      autoLockTimerRef.current = window.setTimeout(() => {
        setMnemonic(null);
        if (pinConfig.mode === 'full_lock') {
          setPinSessionUnlocked(false);
        }
      }, timeoutMs);
    };

    const handleActivity = () => scheduleAutoLock();
    const handleVisibility = () => {
      if (pinConfig.lockOnTabSwitch && document.hidden) {
        setMnemonic(null);
        if (pinConfig.mode === 'full_lock') {
          setPinSessionUnlocked(false);
        }
      }
    };

    scheduleAutoLock();
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart'];
    events.forEach((evt) => window.addEventListener(evt, handleActivity, { passive: true }));
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (autoLockTimerRef.current !== null) {
        window.clearTimeout(autoLockTimerRef.current);
        autoLockTimerRef.current = null;
      }
      events.forEach((evt) => window.removeEventListener(evt, handleActivity));
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [
    pinConfig.enabled,
    pinConfig.mode,
    pinConfig.autoLockMinutes,
    pinConfig.lockOnTabSwitch,
    pinSessionUnlocked,
    mnemonic,
  ]);

  const setupAccessPin = useCallback(
    async (
      pin: string,
      mode: VaultPinMode,
      autoLockMinutes: VaultAutoLockMinutes = 5,
      lockOnTabSwitch = true
    ) => {
      setBusy(true);
      try {
        const verifier = await createVaultPinVerifier(pin);
        const effectiveMode: VaultPinMode =
          mode === 'first_run_prompt' ? 'full_lock' : mode;
        const nextConfig: VaultPinConfig = {
          enabled: true,
          mode: effectiveMode,
          autoLockMinutes,
          lockOnTabSwitch,
          failedAttempts: 0,
          maxAttempts: VAULT_PIN_MAX_ATTEMPTS,
          verifier,
          firstRunGuideDismissed: true,
        };
        persistVaultPinConfig(nextConfig);
        setPinConfig(nextConfig);
        setPinSessionUnlocked(true);
        setAutoResetNotice(false);
        return nextConfig;
      } finally {
        setBusy(false);
      }
    },
    []
  );

  const verifyAccessPin = useCallback(
    async (pin: string) => {
      if (!pinConfig.enabled || !pinConfig.verifier) {
        return { ok: true, autoResetTriggered: false, remainingAttempts: VAULT_PIN_MAX_ATTEMPTS };
      }
      setBusy(true);
      try {
        const matched = await verifyVaultPin(pin, pinConfig.verifier);
        const outcome = applyVaultPinAttemptResult(pinConfig, matched);
        persistVaultPinConfig(outcome.nextConfig);
        setPinConfig(outcome.nextConfig);

        if (matched) {
          setPinSessionUnlocked(true);
          setAutoResetNotice(false);
        } else if (outcome.autoResetTriggered) {
          // Security auto-reset after 5 consecutive failures: wipe local encrypted mnemonic & PIN verifier
          safeStorageRemove(STORAGE_KEY);
          setRecord(null);
          setMnemonic(null);
          setPinSessionUnlocked(true);
          setAutoResetNotice(true);
        }

        return {
          ok: matched,
          autoResetTriggered: outcome.autoResetTriggered,
          remainingAttempts: outcome.remainingAttempts,
        };
      } finally {
        setBusy(false);
      }
    },
    [pinConfig]
  );

  const updateAccessPinPolicy = useCallback(
    async (
      currentPin: string,
      updates: {
        mode?: VaultPinMode;
        autoLockMinutes?: VaultAutoLockMinutes;
        lockOnTabSwitch?: boolean;
        newPin?: string;
      }
    ) => {
      if (!pinConfig.enabled || !pinConfig.verifier) {
        throw new Error('Kunci PIN Brankas belum diaktifkan.');
      }
      setBusy(true);
      try {
        const matched = await verifyVaultPin(currentPin, pinConfig.verifier);
        const outcome = applyVaultPinAttemptResult(pinConfig, matched);
        if (!matched) {
          persistVaultPinConfig(outcome.nextConfig);
          setPinConfig(outcome.nextConfig);
          if (outcome.autoResetTriggered) {
            safeStorageRemove(STORAGE_KEY);
            setRecord(null);
            setMnemonic(null);
            setPinSessionUnlocked(true);
            setAutoResetNotice(true);
            throw new Error(
              '5 kali PIN salah berturut-turut. Kunci PIN & brankas lokal direset otomatis demi keamanan.'
            );
          }
          throw new Error(
            `PIN saat ini salah. Sisa percobaan: ${outcome.remainingAttempts}/${VAULT_PIN_MAX_ATTEMPTS}.`
          );
        }

        const nextVerifier = updates.newPin
          ? await createVaultPinVerifier(updates.newPin)
          : pinConfig.verifier;
        const resolvedMode: VaultPinMode =
          updates.mode && updates.mode !== 'first_run_prompt'
            ? updates.mode
            : pinConfig.mode;

        const nextConfig: VaultPinConfig = {
          ...outcome.nextConfig,
          mode: resolvedMode,
          autoLockMinutes: updates.autoLockMinutes ?? pinConfig.autoLockMinutes,
          lockOnTabSwitch:
            typeof updates.lockOnTabSwitch === 'boolean'
              ? updates.lockOnTabSwitch
              : pinConfig.lockOnTabSwitch,
          verifier: nextVerifier,
        };
        persistVaultPinConfig(nextConfig);
        setPinConfig(nextConfig);
        return nextConfig;
      } finally {
        setBusy(false);
      }
    },
    [pinConfig]
  );

  const disableAccessPin = useCallback(
    async (currentPin: string) => {
      if (!pinConfig.enabled || !pinConfig.verifier) return;
      setBusy(true);
      try {
        const matched = await verifyVaultPin(currentPin, pinConfig.verifier);
        const outcome = applyVaultPinAttemptResult(pinConfig, matched);
        if (!matched) {
          persistVaultPinConfig(outcome.nextConfig);
          setPinConfig(outcome.nextConfig);
          if (outcome.autoResetTriggered) {
            safeStorageRemove(STORAGE_KEY);
            setRecord(null);
            setMnemonic(null);
            setPinSessionUnlocked(true);
            setAutoResetNotice(true);
            throw new Error(
              '5 kali PIN salah berturut-turut. Kunci PIN & brankas lokal direset otomatis demi keamanan.'
            );
          }
          throw new Error(
            `PIN salah. Sisa percobaan: ${outcome.remainingAttempts}/${VAULT_PIN_MAX_ATTEMPTS}.`
          );
        }

        const nextConfig: VaultPinConfig = {
          ...DEFAULT_VAULT_PIN_CONFIG,
          firstRunGuideDismissed: true,
        };
        persistVaultPinConfig(nextConfig);
        setPinConfig(nextConfig);
        setPinSessionUnlocked(true);
        setAutoResetNotice(false);
      } finally {
        setBusy(false);
      }
    },
    [pinConfig]
  );

  const dismissFirstRunPinGuide = useCallback(() => {
    setPinConfig((prev) => {
      const next = { ...prev, firstRunGuideDismissed: true };
      persistVaultPinConfig(next);
      return next;
    });
  }, []);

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
    safeStorageRemove(PASSKEY_CRED_STORAGE_KEY);
    setRecord(null);
    setMnemonic(null);
    setPasskeyCredId(null);
  }, []);

  const registerVaultPasskey = useCallback(async () => {
    if (!passkeySupported) {
      throw new Error('Perangkat atau peramban ini belum mendukung WebAuthn / Passkey lokal.');
    }
    setBusy(true);
    try {
      const challenge = crypto.getRandomValues(new Uint8Array(32));
      const userId = crypto.getRandomValues(new Uint8Array(16));
      const cred = (await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: 'VZ Desk .anf Vault' },
          user: {
            id: userId,
            name: 'vz-vault-local',
            displayName: 'VZ Desk Vault Owner',
          },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 },
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'preferred',
          },
          timeout: 60000,
        },
      })) as PublicKeyCredential | null;

      if (!cred) {
        throw new Error('Pendaftaran Passkey dibatalkan.');
      }
      const credIdB64 = bytesToBase64(new Uint8Array(cred.rawId));
      safeStorageSet(PASSKEY_CRED_STORAGE_KEY, credIdB64);
      setPasskeyCredId(credIdB64);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/NotAllowedError|SecurityError|iframe|permissions/i.test(msg)) {
        throw new Error(
          'Biometrik/Passkey tidak tersedia di jendela pratinjau tertanam (iframe) atau dibatalkan. Gunakan PIN Brankas atau buka langsung di tab browser.'
        );
      }
      throw err;
    } finally {
      setBusy(false);
    }
  }, [passkeySupported]);

  const unlockWithPasskey = useCallback(async () => {
    if (!passkeySupported || !passkeyCredId) {
      throw new Error('Passkey Biometrik belum diaktifkan pada perangkat ini.');
    }
    setBusy(true);
    try {
      const challenge = crypto.getRandomValues(new Uint8Array(32));
      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge,
          allowCredentials: [
            {
              type: 'public-key',
              id: base64ToBytes(passkeyCredId) as BufferSource,
            },
          ],
          userVerification: 'preferred',
          timeout: 60000,
        },
      });
      if (!assertion) throw new Error('Verifikasi biometrik dibatalkan.');
      setPinSessionUnlocked(true);
      setAutoResetNotice(false);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/NotAllowedError|SecurityError|iframe|permissions/i.test(msg)) {
        throw new Error(
          'Verifikasi Passkey gagal/dibatalkan (atau dibatasi iframe). Silakan buka dengan PIN Brankas.'
        );
      }
      throw err;
    } finally {
      setBusy(false);
    }
  }, [passkeySupported, passkeyCredId]);

  const disableVaultPasskey = useCallback(() => {
    safeStorageRemove(PASSKEY_CRED_STORAGE_KEY);
    setPasskeyCredId(null);
  }, []);

  return {
    status,
    mnemonic,
    vaultPassphrase: mnemonic ? mnemonic.join(' ') : null,
    createdAt: record?.createdAt ?? null,
    busy,
    pinConfig,
    isFullLockActive,
    requiresSensitivePinGate,
    showFirstRunPinGuide,
    autoResetNotice,
    passkeySupported,
    passkeyEnabled: Boolean(passkeyCredId),
    registerVaultPasskey,
    unlockWithPasskey,
    disableVaultPasskey,
    setupAccessPin,
    verifyAccessPin,
    updateAccessPinPolicy,
    disableAccessPin,
    lockAccessNow,
    dismissFirstRunPinGuide,
    setupNewVault,
    importMnemonicVault,
    unlockVault,
    lockVault,
    resetVault,
  };
}

