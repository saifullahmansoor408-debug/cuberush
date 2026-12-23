import { auth } from './firebase';

export type SocialProvider = 'youtube' | 'facebook' | 'instagram';

export interface VideoPlan {
  title: string;
  hook: string;
  subtitle: string;
  badge: string;
  moves: string[];
  algString: string;
  summary: string;
  accentColor: string;
  youtube: {
    title: string;
    description: string;
    tags: string[];
  };
  facebook: {
    title: string;
    description: string;
    hashtags: string[];
  };
  instagram: {
    caption: string;
    hashtags: string[];
  };
}

export interface PlanVideoResponse {
  provider: 'gemini' | 'groq';
  fallbackUsed: boolean;
  fallbackReason?: string;
  plan: VideoPlan;
}

export interface ProviderStatusInfo {
  configured: boolean;
  missingKeys: string[];
  connected: boolean;
  accountName?: string;
  detail?: string;
  avatarUrl?: string;
  callbackUrl: string;
  pages?: Array<{
    pageId: string;
    pageName: string;
    igUserId?: string;
    igUsername?: string;
  }>;
  selectedPageId?: string;
  selectedIgUserId?: string;
}

export interface OAuthStatusResponse {
  appUrl: string;
  providers: Record<SocialProvider, ProviderStatusInfo>;
}

export interface DailyResearchSource {
  title: string;
  url: string;
}

export interface DailyVideoIdea {
  id: string;
  category: string;
  title: string;
  hook: string;
  researchAngle: string;
  prompt: string;
  suggestedPatternName: string;
  aspectHint: '9:16' | '16:9';
  durationLabel: string;
  accentColor: string;
}

export interface DailyIdeasResponse {
  cached?: boolean;
  dateKey: string;
  generatedAt: string;
  researchSummary: string;
  provider: 'gemini' | 'groq';
  fallbackUsed: boolean;
  groundedWithSearch: boolean;
  sources: DailyResearchSource[];
  ideas: DailyVideoIdea[];
}

const DAILY_IDEAS_STORAGE_KEY = 'cuberush_daily_ai_ideas_v1';
const FALLBACK_BACKEND_API_ORIGIN =
  'https://ais-pre-uxxhlff3e435eybn3gefev-576480860395.asia-east1.run.app';

function isStaticHostedFrontend(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host === 'appassets.androidplatform.net' ||
    host === 'cuberush.wuaze.com' ||
    host.endsWith('.wuaze.com') ||
    host.endsWith('.infinityfreeapp.com') ||
    host.endsWith('.github.io')
  );
}

function resolveAiEndpoint(apiPath: string): { url: string; crossOrigin: boolean } {
  if (isStaticHostedFrontend()) {
    const customBase = (
      (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.[
        'VITE_API_BASE_URL'
      ] || FALLBACK_BACKEND_API_ORIGIN
    ).replace(/\/+$/, '');
    return { url: `${customBase}${apiPath}`, crossOrigin: true };
  }
  return { url: apiPath, crossOrigin: false };
}

export function getLocalDateKey(date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function readCachedDailyIdeas(dateKey = getLocalDateKey()): DailyIdeasResponse | null {
  try {
    const raw = localStorage.getItem(DAILY_IDEAS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DailyIdeasResponse;
    if (
      parsed &&
      parsed.dateKey === dateKey &&
      Array.isArray(parsed.ideas) &&
      parsed.ideas.length === 3
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeCachedDailyIdeas(payload: DailyIdeasResponse): void {
  try {
    localStorage.setItem(DAILY_IDEAS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

async function getAdminHeaders(extra?: Record<string, string>): Promise<Headers> {
  const headers = new Headers(extra);
  const currentUser = auth.currentUser;
  if (currentUser) {
    const token = await currentUser.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  }
  return headers;
}

async function parseError(resp: Response, fallback: string): Promise<string> {
  try {
    const data = (await resp.json()) as { error?: string };
    if (data?.error) return data.error;
  } catch {
    // ignore non-JSON body
  }
  return `${fallback} (HTTP ${resp.status})`;
}

export async function fetchDailyVideoIdeas(options?: {
  forceRefresh?: boolean;
  patternNames?: string[];
  excludeTitles?: string[];
}): Promise<DailyIdeasResponse> {
  const dateKey = getLocalDateKey();
  const forceRefresh = Boolean(options?.forceRefresh);

  if (!forceRefresh) {
    const localHit = readCachedDailyIdeas(dateKey);
    if (localHit) {
      return { ...localHit, cached: true };
    }
  }

  const headers = await getAdminHeaders({ 'Content-Type': 'application/json' });
  const { url, crossOrigin } = resolveAiEndpoint('/api/ai/daily-ideas');
  const resp = await fetch(url, {
    method: 'POST',
    headers,
    credentials: crossOrigin ? 'omit' : 'include',
    body: JSON.stringify({
      dateKey,
      forceRefresh,
      patternNames: options?.patternNames ?? [],
      excludeTitles: options?.excludeTitles ?? [],
    }),
  });
  if (!resp.ok) {
    throw new Error(await parseError(resp, 'Failed to research daily video ideas'));
  }
  const data = (await resp.json()) as DailyIdeasResponse;
  if (Array.isArray(data.ideas) && data.ideas.length === 3) {
    writeCachedDailyIdeas(data);
  }
  return data;
}

export async function planAiVideo(payload: {
  idea: string;
  imageBase64?: string;
  imageMimeType?: string;
  selectedPattern?: {
    id: string;
    name: string;
    category: string;
    alg?: string;
    description?: string;
  };
}): Promise<PlanVideoResponse> {
  const headers = await getAdminHeaders({ 'Content-Type': 'application/json' });
  const { url, crossOrigin } = resolveAiEndpoint('/api/ai/plan-video');
  const resp = await fetch(url, {
    method: 'POST',
    headers,
    credentials: crossOrigin ? 'omit' : 'include',
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    throw new Error(await parseError(resp, 'Failed to create video plan'));
  }
  return (await resp.json()) as PlanVideoResponse;
}

export async function regeneratePlatformMetadata(payload: {
  title: string;
  algString: string;
  idea: string;
}): Promise<{
  provider: 'gemini' | 'groq';
  fallbackUsed: boolean;
  metadata: Pick<VideoPlan, 'youtube' | 'facebook' | 'instagram'>;
}> {
  const headers = await getAdminHeaders({ 'Content-Type': 'application/json' });
  const { url, crossOrigin } = resolveAiEndpoint('/api/ai/generate-metadata');
  const resp = await fetch(url, {
    method: 'POST',
    headers,
    credentials: crossOrigin ? 'omit' : 'include',
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    throw new Error(await parseError(resp, 'Failed to regenerate metadata'));
  }
  return (await resp.json()) as {
    provider: 'gemini' | 'groq';
    fallbackUsed: boolean;
    metadata: Pick<VideoPlan, 'youtube' | 'facebook' | 'instagram'>;
  };
}

export async function fetchOAuthStatus(): Promise<OAuthStatusResponse> {
  const headers = await getAdminHeaders();
  const resp = await fetch('/api/oauth/status', {
    method: 'GET',
    headers,
    credentials: 'include',
  });
  if (!resp.ok) {
    throw new Error(await parseError(resp, 'Could not load connection status'));
  }
  return (await resp.json()) as OAuthStatusResponse;
}

export async function fetchOAuthConnectUrl(provider: SocialProvider): Promise<string> {
  const headers = await getAdminHeaders();
  const resp = await fetch(`/api/oauth/${provider}/url`, {
    method: 'GET',
    headers,
    credentials: 'include',
  });
  if (!resp.ok) {
    throw new Error(await parseError(resp, `Could not start ${provider} sign-in`));
  }
  const data = (await resp.json()) as { url: string };
  return data.url;
}

export async function selectMetaTargetPage(
  provider: 'facebook' | 'instagram',
  pageId: string
): Promise<void> {
  const headers = await getAdminHeaders({ 'Content-Type': 'application/json' });
  const resp = await fetch(`/api/oauth/${provider}/select-target`, {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify({ pageId }),
  });
  if (!resp.ok) {
    throw new Error(await parseError(resp, 'Could not switch selected Page'));
  }
}

export async function disconnectSocialProvider(provider: SocialProvider): Promise<void> {
  const headers = await getAdminHeaders();
  const resp = await fetch(`/api/oauth/${provider}/disconnect`, {
    method: 'POST',
    headers,
    credentials: 'include',
  });
  if (!resp.ok) {
    throw new Error(await parseError(resp, `Could not disconnect ${provider}`));
  }
}

export async function publishToSocialPlatform(
  provider: SocialProvider,
  payload: {
    videoBase64: string;
    videoMimeType: string;
    thumbnailBase64?: string;
    title?: string;
    description?: string;
    tags?: string[];
    hashtags?: string[];
    caption?: string;
    privacyStatus?: 'public' | 'unlisted' | 'private';
  },
  youtubeAccessToken?: string | null
): Promise<{ ok: true; provider: SocialProvider; id: string; url: string }> {
  const extra: Record<string, string> = { 'Content-Type': 'application/json' };
  if (provider === 'youtube' && youtubeAccessToken) {
    extra['X-YouTube-Access-Token'] = youtubeAccessToken;
  }
  const headers = await getAdminHeaders(extra);
  const resp = await fetch(`/api/publish/${provider}`, {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    throw new Error(await parseError(resp, `Upload to ${provider} failed`));
  }
  return (await resp.json()) as { ok: true; provider: SocialProvider; id: string; url: string };
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode media file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read media file.'));
    reader.readAsDataURL(blob);
  });
}
