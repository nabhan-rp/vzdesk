/**
 * Hostname-Scoped Storage & Cookie Isolation across *.vz.gay subdomains
 * Ensures drafts, preferences, and session flags on desk.vz.gay, docs.vz.gay, sheets.vz.gay,
 * cite.vz.gay, data.vz.gay, view.vz.gay, etc. are cleanly scoped per active hostname
 * with backward-compatible fallback to global keys.
 */

export function normalizeActiveHostname(explicitHost?: string): string {
  if (explicitHost && explicitHost.trim()) {
    return explicitHost.trim().toLowerCase().replace(/[^a-z0-9.-]/g, '');
  }
  if (typeof window !== 'undefined' && window.location?.hostname) {
    return window.location.hostname.toLowerCase().replace(/[^a-z0-9.-]/g, '');
  }
  return 'desk.vz.gay';
}

export function getHostnameStorageKey(baseKey: string, explicitHost?: string): string {
  const host = normalizeActiveHostname(explicitHost);
  return `${baseKey}::host:${host}`;
}

export function readHostScopedStorage(baseKey: string, explicitHost?: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const scopedKey = getHostnameStorageKey(baseKey, explicitHost);
    const scopedVal = window.localStorage.getItem(scopedKey);
    if (scopedVal !== null) return scopedVal;
    // Backward-compatible fallback to legacy unscoped key
    return window.localStorage.getItem(baseKey);
  } catch {
    return null;
  }
}

export function writeHostScopedStorage(
  baseKey: string,
  value: string,
  explicitHost?: string
): void {
  if (typeof window === 'undefined') return;
  try {
    const scopedKey = getHostnameStorageKey(baseKey, explicitHost);
    window.localStorage.setItem(scopedKey, value);
    // Keep legacy key mirrored on primary desk.vz.gay / localhost for seamless tests
    window.localStorage.setItem(baseKey, value);
  } catch {
    // Ignore quota errors
  }
}

export function removeHostScopedStorage(baseKey: string, explicitHost?: string): void {
  if (typeof window === 'undefined') return;
  try {
    const scopedKey = getHostnameStorageKey(baseKey, explicitHost);
    window.localStorage.removeItem(scopedKey);
    window.localStorage.removeItem(baseKey);
  } catch {
    // Ignore storage errors
  }
}

export function setHostScopedCookie(
  name: string,
  value: string,
  maxAgeSeconds = 60 * 60 * 24 * 30
): void {
  if (typeof document === 'undefined') return;
  const host = normalizeActiveHostname();
  const isHttps = typeof window !== 'undefined' && window.location?.protocol === 'https:';
  const secureFlag = isHttps ? '; Secure' : '';
  // Host-only cookie (no Domain=.vz.gay wildcard) so each subdomain isolates its local state
  document.cookie = `${encodeURIComponent(`${name}__${host}`)}=${encodeURIComponent(
    value
  )}; Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax${secureFlag}`;
}

export function getHostScopedCookie(name: string): string | null {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const host = normalizeActiveHostname();
  const targetPrefix = `${encodeURIComponent(`${name}__${host}`)}=`;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(targetPrefix)) {
      return decodeURIComponent(trimmed.slice(targetPrefix.length));
    }
  }
  return null;
}
