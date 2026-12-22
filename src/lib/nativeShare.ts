export type NativeSocialPlatform = 'youtube' | 'facebook' | 'instagram';

export interface NativeGoogleAuthPayload {
  ok: boolean;
  idToken?: string;
  cancelled?: boolean;
  fallbackToWeb?: boolean;
  code?: string;
  message?: string;
}

interface AndroidBridge {
  isAndroidApp?: () => boolean;
  supportsNativeGoogleSignIn?: () => boolean;
  startNativeGoogleSignIn?: (serverClientId: string) => void;
  clearNativeGoogleCredential?: () => void;
  getInstalledSocialApps?: () => string;
  shareVideoToApp?: (
    platform: string,
    base64Data: string,
    mimeType: string,
    captionText: string
  ) => boolean;
  openSocialApp?: (platform: string) => boolean;
}

declare global {
  interface Window {
    CubeRushAndroid?: AndroidBridge;
    __cubeRushNativeGoogleAuth?: (payload: NativeGoogleAuthPayload) => void;
  }
}

export function isAndroidNativeApp(): boolean {
  try {
    return Boolean(window.CubeRushAndroid?.isAndroidApp?.());
  } catch {
    return false;
  }
}

export function supportsNativeAndroidGoogleSignIn(): boolean {
  try {
    return Boolean(
      isAndroidNativeApp() &&
        window.CubeRushAndroid?.supportsNativeGoogleSignIn?.() &&
        typeof window.CubeRushAndroid?.startNativeGoogleSignIn === 'function'
    );
  } catch {
    return false;
  }
}

let activeNativeGoogleReject: ((payload: NativeGoogleAuthPayload) => void) | null = null;

export function signInWithNativeAndroidGoogle(
  serverClientId: string,
  timeoutMs = 90000
): Promise<NativeGoogleAuthPayload> {
  if (!supportsNativeAndroidGoogleSignIn() || !window.CubeRushAndroid?.startNativeGoogleSignIn) {
    return Promise.resolve({
      ok: false,
      fallbackToWeb: true,
      code: 'unsupported',
      message: 'Native Google account picker is not available.',
    });
  }

  // Cancel any stale waiting promise if the user taps again
  if (activeNativeGoogleReject) {
    activeNativeGoogleReject({
      ok: false,
      cancelled: true,
      fallbackToWeb: false,
      code: 'cancelled',
      message: 'Replaced by a newer sign-in request.',
    });
    activeNativeGoogleReject = null;
  }

  return new Promise<NativeGoogleAuthPayload>((resolve) => {
    let settled = false;
    const prevHandler = window.__cubeRushNativeGoogleAuth;

    const cleanup = () => {
      window.clearTimeout(timer);
      if (activeNativeGoogleReject === settle) {
        activeNativeGoogleReject = null;
      }
      if (window.__cubeRushNativeGoogleAuth === handleCallback) {
        window.__cubeRushNativeGoogleAuth = prevHandler;
      }
    };

    const settle = (payload: NativeGoogleAuthPayload) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(payload);
    };

    const handleCallback = (payload: NativeGoogleAuthPayload) => {
      settle(payload ?? { ok: false, fallbackToWeb: true, code: 'empty_response' });
    };

    const timer = window.setTimeout(() => {
      settle({
        ok: false,
        cancelled: false,
        fallbackToWeb: true,
        code: 'timeout',
        message: 'Google account picker timed out. Please try again.',
      });
    }, timeoutMs);

    activeNativeGoogleReject = settle;
    window.__cubeRushNativeGoogleAuth = handleCallback;

    try {
      window.CubeRushAndroid!.startNativeGoogleSignIn!(serverClientId);
    } catch {
      settle({
        ok: false,
        fallbackToWeb: true,
        code: 'bridge_error',
        message: 'Could not launch native Google account picker.',
      });
    }
  });
}

export function clearNativeAndroidGoogleCredential(): void {
  try {
    if (isAndroidNativeApp()) {
      window.CubeRushAndroid?.clearNativeGoogleCredential?.();
    }
  } catch {
    // Non-fatal
  }
}

export function getInstalledAndroidSocialApps(): Record<NativeSocialPlatform, boolean> {
  try {
    const raw = window.CubeRushAndroid?.getInstalledSocialApps?.();
    if (!raw) return { youtube: false, facebook: false, instagram: false };
    const parsed = JSON.parse(raw) as Partial<Record<NativeSocialPlatform, boolean>>;
    return {
      youtube: Boolean(parsed.youtube),
      facebook: Boolean(parsed.facebook),
      instagram: Boolean(parsed.instagram),
    };
  } catch {
    return { youtube: false, facebook: false, instagram: false };
  }
}

export function openInstalledSocialApp(platform: NativeSocialPlatform): boolean {
  try {
    if (window.CubeRushAndroid?.openSocialApp) {
      return Boolean(window.CubeRushAndroid.openSocialApp(platform));
    }
  } catch {
    // ignore
  }
  return false;
}

export async function shareVideoToSocialApp(params: {
  platform: NativeSocialPlatform;
  blob: Blob;
  filename: string;
  captionText: string;
}): Promise<{ ok: boolean; mode: 'android' | 'web-share' | 'clipboard'; message: string }> {
  // Always copy title/caption to clipboard so user can paste immediately if the target app ignores Intent text
  try {
    if (params.captionText.trim() && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(params.captionText);
    }
  } catch {
    // Non-fatal clipboard fallback
  }

  // 1. Inside Android APK: hand video directly to installed YouTube / Facebook / Instagram app
  if (isAndroidNativeApp() && window.CubeRushAndroid?.shareVideoToApp) {
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') {
          const comma = reader.result.indexOf(',');
          resolve(comma >= 0 ? reader.result.slice(comma + 1) : reader.result);
        } else {
          reject(new Error('Could not read video data.'));
        }
      };
      reader.onerror = () => reject(new Error('Could not read video data.'));
      reader.readAsDataURL(params.blob);
    });

    const launched = window.CubeRushAndroid.shareVideoToApp(
      params.platform,
      base64,
      params.blob.type || 'video/webm',
      params.captionText
    );
    if (launched) {
      return {
        ok: true,
        mode: 'android',
        message: `Opened ${params.platform} with your video. Caption is copied to clipboard!`,
      };
    }
  }

  // 2. Mobile browser Web Share API (shares video straight to installed apps on Android/iOS!)
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([params.blob], params.filename, {
        type: params.blob.type || 'video/webm',
      });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          text: params.captionText,
        });
        return {
          ok: true,
          mode: 'web-share',
          message: `Shared video! Caption is ready in your clipboard.`,
        };
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, mode: 'web-share', message: 'Share cancelled.' };
      }
    }
  }

  // 3. Fallback on desktop browsers: copy caption & prompt quick download
  return {
    ok: false,
    mode: 'clipboard',
    message: 'Caption copied! Download the video and open the app to post it.',
  };
}
