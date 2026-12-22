import { getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  inMemoryPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth as mainAuth } from './firebase';

export const YOUTUBE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/youtube.upload',
] as const;

export interface ConnectedYouTubeChannel {
  channelId: string;
  title: string;
  customUrl?: string;
  avatarUrl?: string;
  subscriberCount?: string;
  email?: string;
}

// Secondary in-memory-only Firebase Auth instance so connecting ANY YouTube channel email
// never overwrites or signs out the admin's main CubeRush login session.
const YT_APP_NAME = 'cuberush-youtube-connector';

function getYouTubeAuth() {
  const existing = getApps().find((a) => a.name === YT_APP_NAME);
  const ytApp = existing ?? initializeApp(firebaseConfig, YT_APP_NAME);
  const ytAuth = getAuth(ytApp);
  void setPersistence(ytAuth, inMemoryPersistence).catch(() => {});
  return ytAuth;
}

// Strict in-memory token cache (never stored in localStorage or sessionStorage)
let cachedAccessToken: string | null = null;
let cachedChannel: ConnectedYouTubeChannel | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

// Clear cached YouTube token automatically whenever the main CubeRush user signs out
onAuthStateChanged(mainAuth, (user) => {
  if (!user && (cachedAccessToken || cachedChannel)) {
    cachedAccessToken = null;
    cachedChannel = null;
    try {
      void signOut(getYouTubeAuth()).catch(() => {});
    } catch {
      // ignore
    }
    notifyListeners();
  }
});

export function subscribeYouTubeConnection(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function getYouTubeAccessToken(): string | null {
  return cachedAccessToken;
}

export function getConnectedYouTubeChannel(): ConnectedYouTubeChannel | null {
  return cachedChannel;
}

export async function connectYouTubeWithGoogle(): Promise<ConnectedYouTubeChannel> {
  const ytAuth = getYouTubeAuth();
  await setPersistence(ytAuth, inMemoryPersistence).catch(() => {});

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  for (const scope of YOUTUBE_SCOPES) {
    provider.addScope(scope);
  }

  const result = await signInWithPopup(ytAuth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const token = credential?.accessToken;
  if (!token) {
    throw new Error('Could not get YouTube permission from Google. Please try again and allow access.');
  }

  // Fetch the user's YouTube channel automatically using the selected account
  const chResp = await fetch(
    'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true',
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );

  if (chResp.status === 401 || chResp.status === 403) {
    const errBody = (await chResp.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(
      errBody.error?.message ||
        'YouTube access was not enabled for this Google account. Please try again and allow YouTube access.'
    );
  }

  if (!chResp.ok) {
    throw new Error('Could not load your YouTube channel right now. Please try again.');
  }

  const data = (await chResp.json()) as {
    items?: Array<{
      id: string;
      snippet?: {
        title?: string;
        customUrl?: string;
        thumbnails?: { default?: { url?: string }; medium?: { url?: string } };
      };
      statistics?: { subscriberCount?: string };
    }>;
  };

  const first = data.items?.[0];
  if (!first) {
    throw new Error(
      'No YouTube channel was found on this Google email. Sign in with the email that owns your channel.'
    );
  }

  const channel: ConnectedYouTubeChannel = {
    channelId: first.id,
    title: first.snippet?.title || 'YouTube Channel',
    customUrl: first.snippet?.customUrl,
    avatarUrl: first.snippet?.thumbnails?.medium?.url || first.snippet?.thumbnails?.default?.url,
    subscriberCount: first.statistics?.subscriberCount,
    email: result.user.email || undefined,
  };

  cachedAccessToken = token;
  cachedChannel = channel;
  notifyListeners();
  return channel;
}

export async function disconnectYouTube(): Promise<void> {
  cachedAccessToken = null;
  cachedChannel = null;
  try {
    await signOut(getYouTubeAuth());
  } catch {
    // ignore
  }
  notifyListeners();
}

/**
 * Direct browser fallback upload to YouTube Data API v3 (works even on static web hosting).
 */
export async function uploadVideoDirectToYouTube(params: {
  videoBlob: Blob;
  title: string;
  description: string;
  tags: string[];
  privacyStatus: 'public' | 'unlisted' | 'private';
  thumbnailDataUrl?: string;
}): Promise<{ id: string; url: string }> {
  const token = cachedAccessToken;
  if (!token) {
    throw new Error('Please connect your YouTube account first.');
  }

  const mimeType = params.videoBlob.type || 'video/webm';
  const initResp = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(params.videoBlob.size),
        'X-Upload-Content-Type': mimeType,
      },
      body: JSON.stringify({
        snippet: {
          title: params.title.slice(0, 100),
          description: params.description.slice(0, 4900),
          tags: params.tags.slice(0, 15),
          categoryId: '20',
        },
        status: {
          privacyStatus: params.privacyStatus,
          selfDeclaredMadeForKids: false,
        },
      }),
    }
  );

  if (initResp.status === 401) {
    cachedAccessToken = null;
    cachedChannel = null;
    notifyListeners();
    throw new Error('Your YouTube session expired. Please reconnect your channel and try again.');
  }

  if (!initResp.ok) {
    const body = await initResp.text().catch(() => '');
    throw new Error(`YouTube upload could not start (${initResp.status}): ${body.slice(0, 140)}`);
  }

  const uploadUrl = initResp.headers.get('location');
  if (!uploadUrl) {
    throw new Error('YouTube did not provide an upload address.');
  }

  const putResp = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': mimeType,
    },
    body: params.videoBlob,
  });

  const putData = (await putResp.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string };
  };
  if (!putResp.ok || !putData.id) {
    throw new Error(putData.error?.message || `YouTube upload failed (${putResp.status}).`);
  }

  // Optional thumbnail upload
  if (params.thumbnailDataUrl) {
    try {
      const thumbBlob = await fetch(params.thumbnailDataUrl).then((r) => r.blob());
      if (thumbBlob.size > 0 && thumbBlob.size <= 2 * 1024 * 1024) {
        await fetch(
          `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(putData.id)}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'image/png',
            },
            body: thumbBlob,
          }
        );
      }
    } catch {
      // Non-fatal if channel lacks custom thumbnail permission
    }
  }

  return {
    id: putData.id,
    url: `https://youtu.be/${putData.id}`,
  };
}
