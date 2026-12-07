import * as Crypto from 'expo-crypto';

/**
 * Generates a RFC-4122 v4 UUID using expo-crypto when available,
 * with a Node/Web crypto fallback for Jest & non-native environments.
 */
export function generateUUID(): string {
  try {
    if (typeof Crypto?.randomUUID === 'function') {
      return Crypto.randomUUID();
    }
  } catch {
    // Fallback below
  }
  const g = globalThis as unknown as { crypto?: { randomUUID?: () => string } };
  if (typeof g?.crypto?.randomUUID === 'function') {
    return g.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Computes a deterministic SHA-256 hex digest for record conflict detection.
 */
export async function computeChecksum(input: string): Promise<string> {
  try {
    if (typeof Crypto?.digestStringAsync === 'function') {
      return await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input);
    }
  } catch {
    // Fallback to pure JS hash when running in pure Node Jest without native module
  }
  // FNV-1a + djb2 deterministic fallback for non-native unit test environments
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((h2 << 6) + (h2 >> 2));
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}
