
import crypto from 'crypto';
import { env } from '../../config/env';

/**
 * Enkripsi PIN Penghuni menggunakan AES-256-GCM.
 *
 * PIN baru SELALU dienkripsi dengan PIN_KEY utama.
 * PIN_KEY_LEGACY hanya digunakan untuk mendekripsi
 * ciphertext lama hasil migrasi RSI.
 */

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const PIN_LENGTH = 6;

function deriveEncryptionKey(keyValue: string): Buffer {
  if (/^[0-9a-fA-F]{64}$/.test(keyValue)) {
    return Buffer.from(keyValue, 'hex');
  }

  return crypto.createHash('sha256').update(keyValue).digest();
}

/**
 * Kunci utama untuk seluruh enkripsi PIN baru.
 */
function getEncryptionKey(): Buffer {
  return deriveEncryptionKey(env.PIN_KEY);
}

/**
 * Daftar kunci yang boleh digunakan untuk dekripsi:
 * 1. PIN_KEY utama.
 * 2. PIN_KEY_LEGACY jika tersedia.
 */
function getDecryptionKeys(): Buffer[] {
  const currentKey = getEncryptionKey();
  const keys = [currentKey];

  if (env.PIN_KEY_LEGACY) {
    const legacyKey = deriveEncryptionKey(env.PIN_KEY_LEGACY);

    if (legacyKey.equals(currentKey)) {
      legacyKey.fill(0);
    } else {
      keys.push(legacyKey);
    }
  }

  return keys;
}

/**
 * Format ciphertext:
 * ivHex:authTagHex:encryptedHex
 *
 * Enkripsi baru hanya memakai PIN_KEY utama.
 */
export function encryptPin(pin6Digit: string): string {
  if (!/^\d{6}$/.test(pin6Digit)) {
    throw new Error('PIN harus tepat 6 digit angka');
  }

  const key = getEncryptionKey();

  try {
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

    let encrypted = cipher.update(pin6Digit, 'utf8', 'hex');
    encrypted += cipher.final('hex');

    const authTag = cipher.getAuthTag();

    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
  } finally {
    key.fill(0);
  }
}

/**
 * Mencoba dekripsi dengan PIN_KEY utama.
 * Jika gagal, mencoba PIN_KEY_LEGACY.
 *
 * PIN plaintext tidak pernah dicatat ke log.
 */
export function decryptPin(encryptedPayload: string): string {
  const parts = encryptedPayload.split(':');

  if (parts.length !== 3) {
    throw new Error('Gagal mendekripsi PIN (format tidak valid)');
  }

  const [ivHex, authTagHex, encryptedHex] = parts;

  if (
    !/^[0-9a-fA-F]{24}$/.test(ivHex) ||
    !/^[0-9a-fA-F]{32}$/.test(authTagHex) ||
    !/^[0-9a-fA-F]{12}$/.test(encryptedHex)
  ) {
    throw new Error('Gagal mendekripsi PIN (format tidak valid)');
  }

  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const ciphertext = Buffer.from(encryptedHex, 'hex');

  const keys = getDecryptionKeys();

  try {
    for (const key of keys) {
      try {
        const decipher = crypto.createDecipheriv(
          ALGORITHM,
          key,
          iv
        );

        decipher.setAuthTag(authTag);

        const decrypted = Buffer.concat([
          decipher.update(ciphertext),
          decipher.final()
        ]);

        const pin = decrypted.toString('utf8');
        decrypted.fill(0);

        if (/^\d{6}$/.test(pin)) {
          return pin;
        }
      } catch {
        // Jika autentikasi GCM gagal, coba kunci berikutnya.
      }
    }

    throw new Error('Gagal mendekripsi PIN (kunci salah atau data rusak)');
  } finally {
    for (const key of keys) {
      key.fill(0);
    }

    iv.fill(0);
    authTag.fill(0);
    ciphertext.fill(0);
  }
}

/**
 * Perbandingan waktu-konstan untuk login penghuni.
 */
export function verifyPinTimingSafe(
  inputPin: string,
  encryptedPayload: string
): boolean {
  try {
    const decrypted = decryptPin(encryptedPayload);

    const inputBuf = Buffer.from(inputPin, 'utf8');
    const decBuf = Buffer.from(decrypted, 'utf8');

    if (inputBuf.length !== decBuf.length) {
      return false;
    }

    return crypto.timingSafeEqual(inputBuf, decBuf);
  } catch {
    return false;
  }
}
