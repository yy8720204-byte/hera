import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const VERSION = 'v1';

function getMasterKey(): Buffer {
  const raw = process.env.HERA_ENCRYPTION_KEY;

  if (!raw) {
    throw new Error('HERA_ENCRYPTION_KEY is not set. Provider keys cannot be encrypted or decrypted.');
  }

  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }

  const decoded = Buffer.from(raw, 'base64');

  if (decoded.length === 32) {
    return decoded;
  }

  // Derive a stable 32-byte key from an arbitrary passphrase (documented in .env.example).
  return createHash('sha256').update(raw, 'utf8').digest();
}

/** Encrypts a secret at rest with AES-256-GCM. Output: v1.<iv>.<authTag>.<ciphertext> (base64url). */
export function encryptSecret(plaintext: string): string {
  const key = getMasterKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [VERSION, iv.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join('.');
}

export function decryptSecret(payload: string): string {
  const parts = payload.split('.');

  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error('Unsupported encrypted secret format');
  }

  const key = getMasterKey();
  const iv = Buffer.from(parts[1], 'base64url');
  const tag = Buffer.from(parts[2], 'base64url');
  const ciphertext = Buffer.from(parts[3], 'base64url');
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);

  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);

  return plaintext.toString('utf8');
}

export function lastFour(value: string): string {
  return value.slice(-4);
}

/** Removes secret-looking values from error messages before returning them to clients. */
export function redactSecrets(message: string): string {
  return message
    .replace(/\b(sk|pk|gsk|AIza|or|anthropic)[-_A-Za-z0-9]{8,}\b/g, '[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer [redacted]')
    .replace(/key=([A-Za-z0-9_\-]+)/gi, 'key=[redacted]');
}
