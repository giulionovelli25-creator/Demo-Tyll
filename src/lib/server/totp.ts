// Time-based one-time codes (RFC 6238, the standard every authenticator app reads: Google and Microsoft Authenticator,
// 1Password, Authy and others). Six digits, a new code every 30 seconds, SHA-1, built with Node's own crypto.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const TOTP = { digits: 6, periodSeconds: 30, /** Codes one step either side are accepted, for clocks a little out. */ window: 1 } as const;

export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | ALPHABET.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** A new secret: 160 random bits, written in base32 as authenticator apps expect. */
export const newTotpSecret = () => base32Encode(randomBytes(20));

/** The step number a moment falls in. */
export const stepAt = (ms: number) => Math.floor(ms / 1000 / TOTP.periodSeconds);

/** The code for one step (RFC 4226 HOTP over the step number). */
export function codeAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  const n = ((mac[offset] & 127) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(n % 10 ** TOTP.digits).padStart(TOTP.digits, "0");
}

/**
 * The step a typed code belongs to, or null if it is wrong. A code is refused when its step is not later than `after`,
 * the last step already used, so a code seen over someone's shoulder cannot be used a second time.
 */
export function matchCode(secret: string, typed: string, now = Date.now(), after = -1): number | null {
  const code = typed.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return null;
  const here = stepAt(now);
  for (let d = -TOTP.window; d <= TOTP.window; d++) {
    const step = here + d;
    if (step <= after) continue;
    if (timingSafeEqual(Buffer.from(codeAt(secret, step)), Buffer.from(code))) return step;
  }
  return null;
}

/** The address an authenticator app reads (as a link on a phone, or typed in by its key). */
export function otpauthUri(secret: string, account: string, issuer = "Tyll"): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${TOTP.digits}&period=${TOTP.periodSeconds}`;
}
