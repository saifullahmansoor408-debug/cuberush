export type NativeSocialPlatform = 'youtube' | 'facebook' | 'instagram';

interface AndroidBridge {
  isAndroidApp?: () => boolean;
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
  }
}

export function isAndroidNativeApp(): boolean {
  try {
    return Boolean(window.CubeRushAndroid?.isAndroidApp?.());
  } catch {
    return false;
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
