const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

export interface LocalKeyBundle {
  keyPair: CryptoKeyPair;
  publicJwk: JsonWebKey;
  publicRaw: Uint8Array;
}

export interface EncryptedResult {
  ivB64: string;
  ciphertextB64: string;
  ivHex: string;
  ciphertextPreview: string;
  byteSize: number;
}

export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function fromBase64Url(str: string): Uint8Array {
  const normalized = str.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join('');
}

export async function generateEcdhKeyBundle(): Promise<LocalKeyBundle> {
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveKey', 'deriveBits']
  );

  const publicJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const publicRawBuf = await crypto.subtle.exportKey('raw', keyPair.publicKey);

  return {
    keyPair,
    publicJwk,
    publicRaw: new Uint8Array(publicRawBuf),
  };
}

export async function importRemoteEcdhPublicKey(jwk: JsonWebKey): Promise<{
  key: CryptoKey;
  raw: Uint8Array;
}> {
  const key = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  );
  const rawBuf = await crypto.subtle.exportKey('raw', key);
  return { key, raw: new Uint8Array(rawBuf) };
}

export async function deriveAesGcmSharedKey(
  localPrivateKey: CryptoKey,
  remotePublicKey: CryptoKey
): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: remotePublicKey },
    localPrivateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Generates a deterministic SHA-256 Safety Fingerprint (SAS) by sorting both
 * peers' raw ECDH public keys lexicographically so both sides see identical blocks.
 */
export async function computeSafetyFingerprint(
  localRaw: Uint8Array,
  remoteRaw: Uint8Array
): Promise<string> {
  const cmp = compareBytes(localRaw, remoteRaw);
  const first = cmp <= 0 ? localRaw : remoteRaw;
  const second = cmp <= 0 ? remoteRaw : localRaw;

  const combined = new Uint8Array(first.length + second.length);
  combined.set(first, 0);
  combined.set(second, first.length);

  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', combined));
  const hex = bytesToHex(hash.slice(0, 8)); // 16 hex chars -> 4 blocks of 4
  return `${hex.slice(0, 4)} · ${hex.slice(4, 8)} · ${hex.slice(8, 12)} · ${hex.slice(12, 16)}`;
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

export async function encryptUtf8(
  aesKey: CryptoKey,
  plaintext: string
): Promise<EncryptedResult> {
  const raw = TEXT_ENCODER.encode(plaintext);
  return encryptBytes(aesKey, raw);
}

export async function encryptBytes(
  aesKey: CryptoKey,
  rawBytes: Uint8Array
): Promise<EncryptedResult> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const copy = new Uint8Array(rawBytes.byteLength);
  copy.set(rawBytes);

  const encryptedBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    copy
  );
  const ctBytes = new Uint8Array(encryptedBuf);
  const ctHex = bytesToHex(ctBytes.slice(0, 10));

  return {
    ivB64: toBase64Url(iv),
    ciphertextB64: toBase64Url(ctBytes),
    ivHex: bytesToHex(iv),
    ciphertextPreview: `${ctHex}…`,
    byteSize: ctBytes.byteLength,
  };
}

export async function decryptToUtf8(
  aesKey: CryptoKey,
  ivB64: string,
  ciphertextB64: string
): Promise<string> {
  const bytes = await decryptToBytes(aesKey, ivB64, ciphertextB64);
  return TEXT_DECODER.decode(bytes);
}

export async function decryptToBytes(
  aesKey: CryptoKey,
  ivB64: string,
  ciphertextB64: string
): Promise<Uint8Array> {
  const iv = fromBase64Url(ivB64);
  const ciphertext = fromBase64Url(ciphertextB64);

  const ivCopy = new Uint8Array(iv.byteLength);
  ivCopy.set(iv);
  const ctCopy = new Uint8Array(ciphertext.byteLength);
  ctCopy.set(ciphertext);

  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ivCopy },
    aesKey,
    ctCopy
  );
  return new Uint8Array(plainBuf);
}

export async function encodeHandshakeToken(payload: unknown): Promise<string> {
  const jsonBytes = TEXT_ENCODER.encode(JSON.stringify(payload));
  if (typeof CompressionStream !== 'undefined') {
    try {
      const stream = new Blob([jsonBytes])
        .stream()
        .pipeThrough(new CompressionStream('deflate-raw'));
      const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
      return `AEGIS1Z:${toBase64Url(compressed)}`;
    } catch {
      // Fallback below
    }
  }
  return `AEGIS1J:${toBase64Url(jsonBytes)}`;
}

export function buildShareableQrUrl(
  token: string,
  kind: 'offer' | 'answer'
): string {
  const param = kind === 'offer' ? 'invite' : 'answer';
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#${param}=${encodeURIComponent(token)}`;
}

export function extractAegisToken(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (trimmed.startsWith('AEGIS1Z:') || trimmed.startsWith('AEGIS1J:')) {
    return trimmed;
  }

  // Try extracting from URL hash or query string (#invite=..., #answer=..., ?invite=...)
  const match = trimmed.match(/(?:#|&|\?)(?:invite|answer)=([^&\s]+)/i);
  if (match && match[1]) {
    const decoded = decodeURIComponent(match[1]).trim();
    if (decoded.startsWith('AEGIS1Z:') || decoded.startsWith('AEGIS1J:')) {
      return decoded;
    }
  }

  return trimmed;
}

export async function decodeHandshakeToken<T>(rawToken: string): Promise<T> {
  const trimmed = extractAegisToken(rawToken);
  if (trimmed.startsWith('AEGIS1Z:')) {
    const encoded = trimmed.slice('AEGIS1Z:'.length);
    const compressed = fromBase64Url(encoded);
    const copy = new Uint8Array(compressed.byteLength);
    copy.set(compressed);
    const stream = new Blob([copy])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    const decompressed = new Uint8Array(await new Response(stream).arrayBuffer());
    return JSON.parse(TEXT_DECODER.decode(decompressed)) as T;
  }
  if (trimmed.startsWith('AEGIS1J:')) {
    const encoded = trimmed.slice('AEGIS1J:'.length);
    const bytes = fromBase64Url(encoded);
    return JSON.parse(TEXT_DECODER.decode(bytes)) as T;
  }
  throw new Error('Ungültiges Handshake-Token-Format (AEGIS1 erwartet).');
}
