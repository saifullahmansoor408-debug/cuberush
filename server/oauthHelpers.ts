import crypto from 'node:crypto';

export type SocialProvider = 'youtube' | 'facebook' | 'instagram';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 1000;
const TEMP_MEDIA_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_TEMP_MEDIA = 10;

export interface MetaPageOption {
  pageId: string;
  pageName: string;
  pageAccessToken: string;
  igUserId?: string;
  igUsername?: string;
}

export interface ProviderCredential {
  provider: SocialProvider;
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  accountName: string;
  accountId?: string;
  detail?: string;
  avatarUrl?: string;
  pages?: MetaPageOption[];
  selectedPageId?: string;
  selectedIgUserId?: string;
  connectedAt: number;
}

interface PendingStateEntry {
  provider: SocialProvider;
  ownerUid: string;
  nonceHash: string;
  expiresAt: number;
}

interface SessionBundle {
  ownerUid: string;
  providers: Partial<Record<SocialProvider, ProviderCredential>>;
  expiresAt: number;
}

interface TempMediaEntry {
  buffer: Buffer;
  mimeType: string;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __cuberushPendingStates?: Map<string, PendingStateEntry>;
  __cuberushOAuthSessions?: Map<string, SessionBundle>;
  __cuberushTempMedia?: Map<string, TempMediaEntry>;
};

const pendingStates = (globalStore.__cuberushPendingStates ??= new Map());
const sessions = (globalStore.__cuberushOAuthSessions ??= new Map());
const tempMedia = (globalStore.__cuberushTempMedia ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export function isSocialProvider(value: string): value is SocialProvider {
  return value === 'youtube' || value === 'facebook' || value === 'instagram';
}

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    return 'http://localhost:3000';
  }
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  return originHeader === getExpectedOrigin();
}

export function getRedirectUri(provider: SocialProvider): string {
  return `${getAppUrl()}/auth/callback/${provider}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(
  provider: SocialProvider,
  ownerUid: string
): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    provider,
    ownerUid,
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
  expectedProvider: SocialProvider
): { ownerUid: string } | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return null;
  if (entry.provider !== expectedProvider) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const valid =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);
  if (!valid) return null;
  return { ownerUid: entry.ownerUid };
}

function pruneSessions(): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
}

export function ensureSessionBundle(
  existingSessionId: string | undefined,
  ownerUid: string
): { sessionId: string; bundle: SessionBundle } {
  pruneSessions();
  if (existingSessionId) {
    const existing = sessions.get(existingSessionId);
    if (existing && existing.ownerUid === ownerUid && existing.expiresAt > Date.now()) {
      existing.expiresAt = Date.now() + SESSION_TTL_MS;
      return { sessionId: existingSessionId, bundle: existing };
    }
  }
  const sessionId = crypto.randomBytes(32).toString('hex');
  const bundle: SessionBundle = {
    ownerUid,
    providers: {},
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  sessions.set(sessionId, bundle);
  return { sessionId, bundle };
}

export function getSessionBundle(
  sessionId: string | undefined,
  ownerUid: string
): SessionBundle | null {
  if (!sessionId) return null;
  const bundle = sessions.get(sessionId);
  if (!bundle) return null;
  if (bundle.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  if (bundle.ownerUid !== ownerUid) return null;
  return bundle;
}

export function saveProviderCredential(
  existingSessionId: string | undefined,
  ownerUid: string,
  cred: ProviderCredential
): string {
  const { sessionId, bundle } = ensureSessionBundle(existingSessionId, ownerUid);
  bundle.providers[cred.provider] = cred;
  bundle.expiresAt = Date.now() + SESSION_TTL_MS;
  return sessionId;
}

export function getProviderCredential(
  sessionId: string | undefined,
  ownerUid: string,
  provider: SocialProvider
): ProviderCredential | null {
  const bundle = getSessionBundle(sessionId, ownerUid);
  return bundle?.providers[provider] ?? null;
}

export function deleteProviderCredential(
  sessionId: string | undefined,
  ownerUid: string,
  provider: SocialProvider
): void {
  const bundle = getSessionBundle(sessionId, ownerUid);
  if (!bundle) return;
  delete bundle.providers[provider];
}

export function storeTempMedia(buffer: Buffer, mimeType: string): string {
  const now = Date.now();
  for (const [key, entry] of tempMedia.entries()) {
    if (entry.expiresAt <= now) tempMedia.delete(key);
  }
  while (tempMedia.size >= MAX_TEMP_MEDIA) {
    const oldestKey = tempMedia.keys().next().value;
    if (!oldestKey) break;
    tempMedia.delete(oldestKey);
  }
  const token = crypto.randomBytes(32).toString('hex');
  tempMedia.set(token, {
    buffer,
    mimeType,
    expiresAt: now + TEMP_MEDIA_TTL_MS,
  });
  return token;
}

export function readTempMedia(token: string): TempMediaEntry | null {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const entry = tempMedia.get(token);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    tempMedia.delete(token);
    return null;
  }
  return entry;
}

export function deleteTempMedia(token: string): void {
  tempMedia.delete(token);
}

export function renderOAuthCallbackHtml(
  provider: SocialProvider,
  success: boolean,
  errorMessage?: string
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', provider }
    : {
        type: 'OAUTH_AUTH_ERROR',
        provider,
        error: errorMessage || 'Authentication failed',
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Account connected! This window will close automatically.'
    : 'Connection could not be completed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>CubeRush Connection</title></head>
  <body style="font-family:system-ui,sans-serif;background:#e7ecf5;color:#1f2937;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px;text-align:center;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
