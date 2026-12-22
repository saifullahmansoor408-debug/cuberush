import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ExternalLink,
  Facebook,
  Instagram,
  Link2,
  Loader2,
  RefreshCw,
  Smartphone,
  Unlink,
  Youtube,
} from 'lucide-react';
import {
  disconnectSocialProvider,
  fetchOAuthConnectUrl,
  fetchOAuthStatus,
  selectMetaTargetPage,
  type OAuthStatusResponse,
  type ProviderStatusInfo,
  type SocialProvider,
} from '../lib/adminApi';
import {
  getInstalledAndroidSocialApps,
  isAndroidNativeApp,
  openInstalledSocialApp,
  type NativeSocialPlatform,
} from '../lib/nativeShare';
import { isTrustedOAuthOrigin } from '../lib/oauthOrigin';
import {
  connectYouTubeWithGoogle,
  disconnectYouTube,
  getConnectedYouTubeChannel,
  subscribeYouTubeConnection,
  type ConnectedYouTubeChannel,
} from '../lib/youtubeAuth';

interface PlatformMeta {
  id: SocialProvider;
  name: string;
  tagline: string;
  icon: typeof Youtube;
  cardAccent: string;
  badgeGrad: string;
  ringColor: string;
}

const PLATFORMS: PlatformMeta[] = [
  {
    id: 'youtube',
    name: 'YouTube',
    tagline: 'Pick your Google email — channel connects automatically',
    icon: Youtube,
    cardAccent: 'text-[#DC2626]',
    badgeGrad: 'from-[#FF4E50] to-[#DC2626]',
    ringColor: 'ring-[#DC2626]/40',
  },
  {
    id: 'facebook',
    name: 'Facebook',
    tagline: 'Sign in and choose any Page from your list',
    icon: Facebook,
    cardAccent: 'text-[#1877F2]',
    badgeGrad: 'from-[#3B82F6] to-[#1D4ED8]',
    ringColor: 'ring-[#1877F2]/40',
  },
  {
    id: 'instagram',
    name: 'Instagram',
    tagline: 'Auto-fetch and link your Instagram account',
    icon: Instagram,
    cardAccent: 'text-[#E1306C]',
    badgeGrad: 'from-[#F59E0B] via-[#E1306C] to-[#833AB4]',
    ringColor: 'ring-[#E1306C]/40',
  },
];

function formatSubscribers(raw?: string): string | null {
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M subscribers`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K subscribers`;
  return `${n} subscribers`;
}

export function ConnectionsView() {
  const [selected, setSelected] = useState<SocialProvider>('youtube');
  const [ytChannel, setYtChannel] = useState<ConnectedYouTubeChannel | null>(() =>
    getConnectedYouTubeChannel()
  );
  const [metaStatus, setMetaStatus] = useState<OAuthStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<SocialProvider | null>(null);
  const [busyProvider, setBusyProvider] = useState<SocialProvider | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState<SocialProvider | null>(null);

  const isAndroid = isAndroidNativeApp();
  const [installedApps] = useState<Record<NativeSocialPlatform, boolean>>(() =>
    isAndroid ? getInstalledAndroidSocialApps() : { youtube: false, facebook: false, instagram: false }
  );

  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => {
    return subscribeYouTubeConnection(() => {
      setYtChannel(getConnectedYouTubeChannel());
    });
  }, []);

  const loadMetaStatus = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const data = await fetchOAuthStatus();
      setMetaStatus(data);
    } catch {
      // Static web / offline APK modes run cleanly without backend status
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMetaStatus();
  }, [loadMetaStatus]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(null);
        setError(null);
        const prov = String(event.data.provider || 'Account');
        setNotice(`${prov.charAt(0).toUpperCase() + prov.slice(1)} connected!`);
        void loadMetaStatus(true);
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(null);
        setError(event.data.error || 'Could not finish signing in. Please try again.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      stopPolling();
    };
  }, [loadMetaStatus, stopPolling]);

  const handleConnectYouTube = async () => {
    setError(null);
    setNotice(null);
    setConnecting('youtube');
    try {
      const channel = await connectYouTubeWithGoogle();
      setYtChannel(channel);
      setNotice(`YouTube channel "${channel.title}" connected automatically!`);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('Google sign-in was cancelled.');
      } else if (code === 'auth/popup-blocked') {
        setError('Popup was blocked. Please allow popups and try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not connect YouTube channel.');
      }
    } finally {
      setConnecting(null);
    }
  };

  const handleConnectMeta = async (provider: 'facebook' | 'instagram') => {
    setError(null);
    setNotice(null);
    setConnecting(provider);
    try {
      const authUrl = await fetchOAuthConnectUrl(provider);
      const popup = window.open(authUrl, `cuberush_oauth_${provider}`, 'width=600,height=720');
      if (!popup) {
        setConnecting(null);
        setError('Please allow popups so you can sign in to your account.');
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(null);
        void loadMetaStatus(true);
      }, 500);
    } catch {
      setConnecting(null);
      setError(
        `One-click ${provider === 'facebook' ? 'Facebook' : 'Instagram'} login needs Meta approval before direct background uploads work on web. On mobile, you can still tap Share to App directly from Create Video!`
      );
    }
  };

  const handleDisconnectConfirmed = async (provider: SocialProvider) => {
    setConfirmDisconnect(null);
    setError(null);
    setNotice(null);
    setBusyProvider(provider);
    try {
      if (provider === 'youtube') {
        await disconnectYouTube();
        setYtChannel(null);
        setNotice('YouTube disconnected.');
      } else {
        await disconnectSocialProvider(provider);
        setNotice(`${provider.charAt(0).toUpperCase() + provider.slice(1)} disconnected.`);
        await loadMetaStatus(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not disconnect right now.');
    } finally {
      setBusyProvider(null);
    }
  };

  const handleSelectMetaPage = async (provider: 'facebook' | 'instagram', pageId: string) => {
    setError(null);
    setNotice(null);
    setBusyProvider(provider);
    try {
      await selectMetaTargetPage(provider, pageId);
      setNotice(
        provider === 'facebook'
          ? 'Facebook Page selected for uploading!'
          : 'Instagram account selected for uploading!'
      );
      await loadMetaStatus(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not select this account.');
    } finally {
      setBusyProvider(null);
    }
  };

  const getConnectedState = (provider: SocialProvider): boolean => {
    if (provider === 'youtube') return Boolean(ytChannel);
    return Boolean(metaStatus?.providers?.[provider]?.connected);
  };

  const getAccountSummary = (provider: SocialProvider): string => {
    if (provider === 'youtube') {
      return ytChannel?.title || (isAndroid && installedApps.youtube ? 'App installed • ready to share' : 'Click to sign in with Google');
    }
    const info = metaStatus?.providers?.[provider];
    if (info?.connected && info.accountName) return info.accountName;
    if (isAndroid && installedApps[provider]) return 'App installed • ready to share';
    return PLATFORMS.find((p) => p.id === provider)?.tagline || '';
  };

  const activeMeta = PLATFORMS.find((p) => p.id === selected) ?? PLATFORMS[0];
  const activeInfo: ProviderStatusInfo | undefined =
    selected !== 'youtube' ? metaStatus?.providers?.[selected] : undefined;
  const isConnected = getConnectedState(selected);
  const ActiveIcon = activeMeta.icon;
  const subText = formatSubscribers(ytChannel?.subscriberCount);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 py-6 bg-[#E7ECF5]">
      <div className="max-w-5xl mx-auto flex flex-col gap-6">
        {/* Clean Header */}
        <div className="flex items-start sm:items-center justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#FFC152] to-[#F59418] flex items-center justify-center shadow-[0_6px_14px_rgba(245,148,24,0.3)]">
                <Link2 className="w-5 h-5 text-[#3A1F00]" strokeWidth={2.4} />
              </div>
              <h1 className="font-display text-2xl sm:text-[26px] font-extrabold tracking-tight text-[#1F2937]">
                Connections
              </h1>
            </div>
            <p className="text-[13.5px] text-[#526179] mt-1.5">
              Tap a platform below to sign in and connect your channel, Page, or Instagram account in one click.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadMetaStatus()}
            disabled={loading}
            className="clay-btn px-3.5 py-2 text-[12.5px] font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Android direct app banner */}
        {isAndroid && (
          <div className="clay-card-sm p-4 rounded-2xl bg-gradient-to-r from-[#EFF6FF] to-[#F5F8FD] border border-[#3B82F6]/20 flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#1877F2]/10 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5 text-[#1877F2]" />
            </div>
            <div className="text-[13px] text-[#1F2937]">
              <div className="font-bold">Direct Mobile App Sharing Ready</div>
              <p className="text-[#526179] mt-0.5 text-[12.5px] leading-snug">
                Android keeps installed app logins private, so when you create a video on your phone you can send it straight into YouTube, Facebook, or Instagram in one tap — caption already copied, no login needed.
              </p>
            </div>
          </div>
        )}

        {/* Notices */}
        {error && (
          <div className="clay-card-sm p-3.5 border border-[#EF4444]/30 bg-[#FEF2F2] text-[#B91C1C] flex items-start gap-2.5 text-[13px] font-medium">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="clay-card-sm p-3.5 border border-[#10B981]/30 bg-[#ECFDF5] text-[#047857] flex items-start gap-2.5 text-[13px] font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {/* 3 Interactive Horizontal Rounded Platform Boxes */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {PLATFORMS.map((platform) => {
            const Icon = platform.icon;
            const isSelected = selected === platform.id;
            const linked = getConnectedState(platform.id);
            const appReady = isAndroid && installedApps[platform.id];

            return (
              <button
                key={platform.id}
                type="button"
                onClick={() => {
                  setSelected(platform.id);
                  setError(null);
                  setConfirmDisconnect(null);
                }}
                className={`text-left rounded-[26px] p-5 transition-all cursor-pointer flex flex-col gap-3.5 relative overflow-hidden ${
                  isSelected
                    ? `clay-card-active ring-2 ${platform.ringColor} -translate-y-1`
                    : 'clay-card clay-card-hover'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div
                    className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${platform.badgeGrad} flex items-center justify-center text-white shadow-[0_8px_18px_rgba(15,23,42,0.18)] shrink-0`}
                  >
                    <Icon className="w-6 h-6" strokeWidth={2.2} />
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full ${
                      linked
                        ? 'bg-[#DCFCE7] text-[#15803D]'
                        : appReady
                        ? 'bg-[#DBEAFE] text-[#1D4ED8]'
                        : 'bg-[#FEF3C7] text-[#B45309]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        linked ? 'bg-[#16A34A]' : appReady ? 'bg-[#2563EB]' : 'bg-[#D97706]'
                      }`}
                    />
                    {linked ? 'Connected' : appReady ? 'App Installed' : 'Connect'}
                  </span>
                </div>

                <div>
                  <h2 className="font-display text-lg font-extrabold text-[#1F2937]">
                    {platform.name}
                  </h2>
                  <p className="text-[12.5px] text-[#526179] mt-0.5 leading-snug line-clamp-2">
                    {getAccountSummary(platform.id)}
                  </p>
                </div>

                <div className="mt-auto pt-1 flex items-center justify-between text-[12px] font-bold">
                  <span className={isSelected ? platform.cardAccent : 'text-[#526179]'}>
                    {isSelected ? 'Selected' : 'Tap to manage →'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Clean Selected Platform Action Card (Zero Redirect URLs / Zero Secrets!) */}
        <div className="clay-card p-5 sm:p-7 rounded-[28px] flex flex-col gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div
                className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${activeMeta.badgeGrad} flex items-center justify-center text-white shadow-[0_10px_22px_rgba(15,23,42,0.18)] shrink-0`}
              >
                <ActiveIcon className="w-7 h-7" strokeWidth={2.2} />
              </div>
              <div>
                <h3 className="font-display text-xl font-extrabold text-[#1F2937]">
                  {activeMeta.name}
                </h3>
                <p className="text-[13px] text-[#526179] mt-0.5">
                  {selected === 'youtube'
                    ? ytChannel
                      ? `Connected to ${ytChannel.title}`
                      : 'Choose the Google email that owns your YouTube channel — we fetch it automatically.'
                    : isConnected
                    ? activeInfo?.detail || `Connected to ${activeInfo?.accountName}`
                    : selected === 'facebook'
                    ? 'Sign in with Facebook, then pick which Page you want to upload videos to.'
                    : 'Sign in to automatically find and link your Instagram account.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap shrink-0">
              {isAndroid && installedApps[selected] && (
                <button
                  type="button"
                  onClick={() => openInstalledSocialApp(selected)}
                  className="clay-btn px-4 py-2.5 text-[13px] font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Smartphone className="w-4 h-4" />
                  Open App
                </button>
              )}

              {isConnected ? (
                <button
                  type="button"
                  onClick={() => setConfirmDisconnect(selected)}
                  disabled={busyProvider === selected}
                  className="clay-btn px-4 py-2.5 text-[13px] font-bold text-[#DC2626] inline-flex items-center gap-2 cursor-pointer"
                >
                  {busyProvider === selected ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Unlink className="w-4 h-4" />
                  )}
                  Disconnect
                </button>
              ) : selected === 'youtube' ? (
                <button
                  type="button"
                  onClick={() => void handleConnectYouTube()}
                  disabled={connecting === 'youtube'}
                  className="bg-white hover:bg-[#F8FAFC] active:scale-[0.98] text-[#1F2937] border border-[#CBD5E1] shadow-[0_6px_16px_rgba(15,23,42,0.08)] px-5 py-2.5 rounded-2xl text-[13.5px] font-bold inline-flex items-center gap-2.5 cursor-pointer transition-all"
                >
                  {connecting === 'youtube' ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#DC2626]" />
                  ) : (
                    <svg viewBox="0 0 48 48" className="w-4.5 h-4.5 shrink-0" aria-hidden="true">
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                  )}
                  <span>
                    {connecting === 'youtube' ? 'Connecting...' : 'Sign in with Google'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleConnectMeta(selected)}
                  disabled={connecting === selected}
                  className="clay-btn-primary px-5 py-2.5 text-[13.5px] font-extrabold inline-flex items-center gap-2 cursor-pointer"
                >
                  {connecting === selected ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ExternalLink className="w-4 h-4" />
                  )}
                  {connecting === selected ? 'Signing in...' : `Connect ${activeMeta.name}`}
                </button>
              )}
            </div>
          </div>

          {/* Connected YouTube Channel Profile Card */}
          {selected === 'youtube' && ytChannel && (
            <div className="clay-inset p-4 rounded-2xl flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-3.5">
                {ytChannel.avatarUrl ? (
                  <img
                    src={ytChannel.avatarUrl}
                    alt={ytChannel.title}
                    className="w-12 h-12 rounded-full object-cover border-2 border-white shadow"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-[#FEE2E2] flex items-center justify-center">
                    <Youtube className="w-6 h-6 text-[#DC2626]" />
                  </div>
                )}
                <div>
                  <div className="font-display text-[16px] font-extrabold text-[#1F2937]">
                    {ytChannel.title}
                  </div>
                  <div className="text-[12.5px] text-[#526179] flex items-center gap-2 flex-wrap">
                    {ytChannel.customUrl && <span>{ytChannel.customUrl}</span>}
                    {subText && <span>• {subText}</span>}
                    {ytChannel.email && <span>• {ytChannel.email}</span>}
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#15803D] bg-[#DCFCE7] px-3 py-1.5 rounded-full">
                <CheckCircle2 className="w-4 h-4" />
                Ready to Upload
              </span>
            </div>
          )}

          {/* Connected Facebook / Instagram Visual Page Picker Cards */}
          {(selected === 'facebook' || selected === 'instagram') &&
            activeInfo?.connected &&
            activeInfo.pages &&
            activeInfo.pages.length > 0 && (
              <div className="flex flex-col gap-3">
                <span className="text-[12px] font-extrabold uppercase tracking-wider text-[#526179]">
                  {selected === 'facebook'
                    ? 'Choose a Facebook Page to Connect'
                    : 'Choose an Instagram Account to Connect'}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeInfo.pages.map((pg) => {
                    const active = activeInfo.selectedPageId === pg.pageId;
                    const disabledIg = selected === 'instagram' && !pg.igUserId;
                    return (
                      <button
                        key={pg.pageId}
                        type="button"
                        disabled={busyProvider === selected || disabledIg}
                        onClick={() => void handleSelectMetaPage(selected, pg.pageId)}
                        className={`p-4 rounded-2xl text-left transition-all flex items-center justify-between gap-3 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
                          active ? 'clay-card-active ring-2 ring-[#F59E0B]/50' : 'clay-card-sm clay-card-hover'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-[14px] font-extrabold text-[#1F2937] truncate">
                            {selected === 'instagram'
                              ? pg.igUsername
                                ? `@${pg.igUsername}`
                                : pg.pageName
                              : pg.pageName}
                          </div>
                          <div className="text-[11.5px] text-[#526179] truncate mt-0.5">
                            {selected === 'instagram'
                              ? pg.igUserId
                                ? `Linked to ${pg.pageName}`
                                : 'No Instagram account linked to this Page'
                              : 'Facebook Page'}
                          </div>
                        </div>
                        {active && (
                          <span className="w-7 h-7 rounded-full bg-[#16A34A] text-white flex items-center justify-center shrink-0">
                            <Check className="w-4 h-4" strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

          {/* Disconnect Confirmation Bar */}
          {confirmDisconnect === selected && (
            <div className="clay-inset p-4 rounded-2xl flex items-center justify-between gap-3 flex-wrap bg-[#FEF2F2]">
              <span className="text-[13px] font-bold text-[#991B1B]">
                Disconnect {activeMeta.name} from CubeRush?
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDisconnect(null)}
                  className="clay-btn px-3.5 py-1.5 text-[12px] font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleDisconnectConfirmed(selected)}
                  className="clay-btn-danger px-3.5 py-1.5 text-[12px] font-bold cursor-pointer"
                >
                  Yes, Disconnect
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
