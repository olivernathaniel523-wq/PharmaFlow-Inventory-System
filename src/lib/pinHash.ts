export interface SaltedPinHash {
  saltHex: string;
  hashHex: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function computeSha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    return bytesToHex(new Uint8Array(digest));
  }
  throw new Error('Secure Web Crypto API is unavailable in this browser context.');
}

export async function createSaltedPinHash(pin: string): Promise<SaltedPinHash> {
  const clean = pin.trim();
  if (!/^\d{4,6}$/.test(clean)) {
    throw new Error('Quick-Lock PIN must be 4 to 6 numeric digits.');
  }
  const salt = new Uint8Array(16);
  window.crypto.getRandomValues(salt);
  const saltHex = bytesToHex(salt);
  const hashHex = await computeSha256Hex(`${saltHex}:${clean}`);
  return { saltHex, hashHex };
}

export async function verifySaltedPin(
  pin: string,
  record: SaltedPinHash
): Promise<boolean> {
  const clean = pin.trim();
  if (!/^\d{4,6}$/.test(clean)) return false;
  const candidateHex = await computeSha256Hex(`${record.saltHex}:${clean}`);
  if (candidateHex.length !== record.hashHex.length) return false;
  let diff = 0;
  for (let i = 0; i < candidateHex.length; i++) {
    diff |= candidateHex.charCodeAt(i) ^ record.hashHex.charCodeAt(i);
  }
  return diff === 0;
}
