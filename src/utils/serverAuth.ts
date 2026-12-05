import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const SESSION_ID_BYTES = 32;
const PASSWORD_HASH_BYTES = 64;

export interface AuthSessionStore {
  createSession(sessionId: string, expiresAt: number, createdAt: number): void;
  getSessionExpiry(sessionId: string): number | undefined;
  deleteSession(sessionId: string): void;
  deleteExpiredSessions(now: number): void;
}

export class SessionAuthenticator {
  private readonly configuredUsername: Buffer;
  private readonly configuredPasswordHash: Buffer;
  private readonly sessions = new Map<string, number>();
  private readonly sessionStore?: AuthSessionStore;

  constructor(username: string, password: string, sessionStore?: AuthSessionStore) {
    this.configuredUsername = Buffer.from(username);
    this.configuredPasswordHash = scryptSync(password, 'panini-admin-auth-v1', PASSWORD_HASH_BYTES);
    this.sessionStore = sessionStore;
  }

  login(username: string, password: string, now = Date.now()): string | null {
    const suppliedUsername = Buffer.from(username);
    const suppliedPasswordHash = scryptSync(
      password,
      'panini-admin-auth-v1',
      PASSWORD_HASH_BYTES
    );
    const usernameMatches =
      suppliedUsername.length === this.configuredUsername.length &&
      timingSafeEqual(suppliedUsername, this.configuredUsername);
    const passwordMatches = timingSafeEqual(suppliedPasswordHash, this.configuredPasswordHash);

    if (!usernameMatches || !passwordMatches) return null;

    this.removeExpiredSessions(now);
    if (this.sessionStore) this.sessionStore.deleteExpiredSessions(now);
    if (!this.sessionStore && this.sessions.size >= 1000) return null;

    const sessionId = randomBytes(SESSION_ID_BYTES).toString('base64url');
    const expiresAt = now + SESSION_TTL_MS;
    if (this.sessionStore) this.sessionStore.createSession(sessionId, expiresAt, now);
    else this.sessions.set(sessionId, expiresAt);
    return sessionId;
  }

  isAuthenticated(sessionId: string | undefined, now = Date.now()): boolean {
    if (!sessionId) return false;
    const expiresAt = this.sessionStore
      ? this.sessionStore.getSessionExpiry(sessionId)
      : this.sessions.get(sessionId);
    if (!expiresAt) return false;
    if (expiresAt <= now) {
      if (this.sessionStore) this.sessionStore.deleteSession(sessionId);
      else this.sessions.delete(sessionId);
      return false;
    }
    return true;
  }

  logout(sessionId: string | undefined): void {
    if (sessionId) {
      if (this.sessionStore) this.sessionStore.deleteSession(sessionId);
      else this.sessions.delete(sessionId);
    }
  }

  private removeExpiredSessions(now: number): void {
    for (const [sessionId, expiresAt] of this.sessions) {
      if (expiresAt <= now) this.sessions.delete(sessionId);
    }
  }
}

/**
 * Normalizes a server bind host (e.g., PANINI_BIND_HOST) so values mistakenly
 * supplied as full URLs like "http://127.0.0.1" or "https://127.0.0.1:3000/"
 * resolve cleanly to a valid bind hostname ("127.0.0.1") instead of throwing
 * `getaddrinfo ENOTFOUND`.
 */
export function normalizeBindHost(rawHost: string | undefined, fallback = '0.0.0.0'): string {
  const trimmed = (rawHost || '').trim();
  if (!trimmed) return fallback;

  // Handle raw IPv6 literals like "::1" or "::" without a scheme
  if (/^[0-9a-fA-F:]+$/.test(trimmed) && trimmed.includes(':')) {
    return trimmed;
  }

  let candidate = trimmed;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    try {
      candidate = new URL(candidate).hostname;
    } catch {
      return fallback;
    }
  } else if (candidate.includes('/') || candidate.includes(':')) {
    try {
      candidate = new URL(`http://${candidate}`).hostname;
    } catch {
      return fallback;
    }
  }

  // URL.hostname keeps brackets around IPv6 addresses (e.g. "[::1]")
  if (candidate.startsWith('[') && candidate.endsWith(']')) {
    candidate = candidate.slice(1, -1);
  }

  if (!candidate || !/^[a-zA-Z0-9._:-]+$/.test(candidate)) {
    return fallback;
  }
  return candidate;
}

