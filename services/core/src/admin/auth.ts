import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Admin sessions: a signed, expiring token in an HttpOnly cookie. The signing
 * key is derived from the admin password, so changing the password logs
 * everyone out. No server-side session store is needed.
 */

export const ADMIN_COOKIE = 'fp_admin';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function signingKey(password: string): Buffer {
  return createHash('sha256').update(`freepotato-admin-session:${password}`).digest();
}

function signature(password: string, expiresAt: number): string {
  return createHmac('sha256', signingKey(password)).update(String(expiresAt)).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  // Hashing first gives equal lengths, so the comparison time does not leak them.
  const hash = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(a), hash(b));
}

export function passwordMatches(expected: string, given: string): boolean {
  return expected !== '' && safeEqual(expected, given);
}

export function createSessionToken(password: string, now = Date.now()): string {
  const expiresAt = now + SESSION_TTL_MS;
  return `${expiresAt}.${signature(password, expiresAt)}`;
}

export function verifySessionToken(
  password: string,
  token: string | undefined,
  now = Date.now(),
): boolean {
  if (!password || !token) return false;
  const [expires, signed, ...rest] = token.split('.');
  if (!expires || !signed || rest.length > 0 || !/^\d+$/.test(expires)) return false;
  const expiresAt = Number(expires);
  return expiresAt > now && safeEqual(signed, signature(password, expiresAt));
}

export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() === name) {
      return decodeURIComponent(part.slice(separator + 1).trim());
    }
  }
  return undefined;
}

/** Cookie for `/api/admin` only; `SameSite=Strict` also guards against CSRF. */
export function sessionCookie(token: string, maxAgeMs = SESSION_TTL_MS): string {
  return `${ADMIN_COOKIE}=${encodeURIComponent(token)}; Path=/api/admin; Max-Age=${Math.floor(
    maxAgeMs / 1000,
  )}; HttpOnly; SameSite=Strict`;
}

export function clearedSessionCookie(): string {
  return `${ADMIN_COOKIE}=; Path=/api/admin; Max-Age=0; HttpOnly; SameSite=Strict`;
}

/** Limits failed logins per client address within a sliding window. */
export class LoginThrottle {
  readonly #maxFailures: number;
  readonly #windowMs: number;
  readonly #failures = new Map<string, number[]>();

  constructor(maxFailures = 10, windowMs = 10 * 60 * 1000) {
    this.#maxFailures = maxFailures;
    this.#windowMs = windowMs;
  }

  #recent(client: string, now: number): number[] {
    const recent = (this.#failures.get(client) ?? []).filter((at) => now - at < this.#windowMs);
    if (recent.length > 0) this.#failures.set(client, recent);
    else this.#failures.delete(client);
    return recent;
  }

  allowed(client: string, now = Date.now()): boolean {
    return this.#recent(client, now).length < this.#maxFailures;
  }

  fail(client: string, now = Date.now()): void {
    // Forget stale clients now and then so the map cannot grow without bound.
    if (this.#failures.size > 1000) {
      for (const known of [...this.#failures.keys()]) this.#recent(known, now);
    }
    this.#failures.set(client, [...this.#recent(client, now), now]);
  }

  reset(client: string): void {
    this.#failures.delete(client);
  }
}
