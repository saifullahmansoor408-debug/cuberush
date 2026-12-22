import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Compass,
  Download,
  ExternalLink,
  Facebook,
  Globe,
  ImagePlus,
  Instagram,
  LayoutGrid,
  Link2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Scissors,
  Search,
  Share2,
  Sparkles,
  Upload,
  Wand2,
  X,
  Youtube,
} from 'lucide-react';
import {
  blobToBase64,
  fetchDailyVideoIdeas,
  fetchOAuthStatus,
  getLocalDateKey,
  publishToSocialPlatform,
  readCachedDailyIdeas,
  regeneratePlatformMetadata,
  type DailyIdeasResponse,
  type DailyVideoIdea,
  type OAuthStatusResponse,
  type SocialProvider,
  type VideoPlan,
} from '../lib/adminApi';
import { parseAlgorithm } from '../cube/notation';
import { PATTERN_CATEGORIES, type CubePattern } from '../data/patterns';
import { Pattern3DCube } from './Pattern3DCube';
import { shareVideoToSocialApp } from '../lib/nativeShare';
import {
  triggerStudioDownload,
  type StudioAspect,
  type StudioRecordedAsset,
  type StudioThumbnailAsset,
} from '../lib/useStudioRecorder';
import {
  getConnectedYouTubeChannel,
  getYouTubeAccessToken,
  subscribeYouTubeConnection,
  uploadVideoDirectToYouTube,
  type ConnectedYouTubeChannel,
} from '../lib/youtubeAuth';

export type StudioStage = 'input' | 'running' | 'review' | 'publish';

export type StudioRunPhase = 'planning' | 'intro' | 'performing' | 'thumbnail' | 'outro';

interface PlatformUploadState {
  status: 'idle' | 'uploading' | 'done' | 'error';
  url?: string;
  error?: string;
}

interface CreateVideoPanelProps {
  stage: StudioStage;
  runPhase: StudioRunPhase;
  aspect: StudioAspect;
  onChangeAspect: (aspect: StudioAspect) => void;
  idea: string;
  onChangeIdea: (value: string) => void;
  imagePreview: string | null;
  imageName: string | null;
  onSelectImage: (file: File | null) => void;
  patterns: CubePattern[];
  customCategories: string[];
  selectedPattern: CubePattern | null;
  onSelectPattern: (pattern: CubePattern | null) => void;
  error: string | null;
  aiProvider: 'gemini' | 'groq' | null;
  fallbackUsed: boolean;
  plan: VideoPlan | null;
  activeMoveIdx: number | null;
  completedMoves: number;
  recordedVideo: StudioRecordedAsset | null;
  thumbnail: StudioThumbnailAsset | null;
  onStartCreate: () => void;
  onCancelRun: () => void;
  onApproveVideo: () => void;
  onRedoVideo: () => void;
  onUpdatePlan: (next: VideoPlan) => void;
  onOpenEditor: () => void;
  onOpenConnections: () => void;
  onResetStudio: () => void;
}

const PHASE_LABELS: Array<{ id: StudioRunPhase; label: string }> = [
  { id: 'planning', label: 'AI planning moves & script' },
  { id: 'intro', label: 'Intro title screen & drop-in' },
  { id: 'performing', label: 'Performing moves & recording' },
  { id: 'thumbnail', label: 'Generating thumbnail' },
  { id: 'outro', label: 'Lift-out outro & finalizing' },
];

export function CreateVideoPanel({
  stage,
  runPhase,
  aspect,
  onChangeAspect,
  idea,
  onChangeIdea,
  imagePreview,
  imageName,
  onSelectImage,
  patterns,
  customCategories,
  selectedPattern,
  onSelectPattern,
  error,
  aiProvider,
  fallbackUsed,
  plan,
  activeMoveIdx,
  completedMoves,
  recordedVideo,
  thumbnail,
  onStartCreate,
  onCancelRun,
  onApproveVideo,
  onRedoVideo,
  onUpdatePlan,
  onOpenEditor,
  onOpenConnections,
  onResetStudio,
}: CreateVideoPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [oauthStatus, setOauthStatus] = useState<OAuthStatusResponse | null>(null);
  const [ytChannel, setYtChannel] = useState<ConnectedYouTubeChannel | null>(() =>
    getConnectedYouTubeChannel()
  );
  const [patternPickerOpen, setPatternPickerOpen] = useState(false);
  const [patternSearch, setPatternSearch] = useState('');
  const [patternCategory, setPatternCategory] = useState<string>('All');
  const [regenBusy, setRegenBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  const [ytPrivacy, setYtPrivacy] = useState<'unlisted' | 'public' | 'private'>('unlisted');
  const [uploads, setUploads] = useState<Record<SocialProvider, PlatformUploadState>>({
    youtube: { status: 'idle' },
    facebook: { status: 'idle' },
    instagram: { status: 'idle' },
  });

  // Daily 3 AI-researched cube video ideas
  const [dailyData, setDailyData] = useState<DailyIdeasResponse | null>(() => readCachedDailyIdeas());
  const [dailyLoading, setDailyLoading] = useState(false);
  const [dailyError, setDailyError] = useState<string | null>(null);
  const [selectedDailyId, setSelectedDailyId] = useState<string | null>(null);
  const [dailyExpanded, setDailyExpanded] = useState(true);
  const dailyFetchInFlightRef = useRef(false);

  const algPatterns = useMemo(
    () => patterns.filter((p) => Boolean(p.alg && parseAlgorithm(p.alg).length > 0)),
    [patterns]
  );

  const loadDailyIdeas = async (forceRefresh = false) => {
    if (dailyFetchInFlightRef.current) return;
    dailyFetchInFlightRef.current = true;
    setDailyLoading(true);
    setDailyError(null);
    try {
      const res = await fetchDailyVideoIdeas({
        forceRefresh,
        patternNames: algPatterns.map((p) => p.name).slice(0, 40),
        excludeTitles: forceRefresh ? dailyData?.ideas.map((item) => item.title) ?? [] : [],
      });
      setDailyData(res);
    } catch (err) {
      setDailyError(
        err instanceof Error ? err.message : 'Unable to load today’s 3 AI cube video ideas.'
      );
    } finally {
      setDailyLoading(false);
      dailyFetchInFlightRef.current = false;
    }
  };

  useEffect(() => {
    if (stage !== 'input') return;
    const todayKey = getLocalDateKey();
    if (dailyData?.dateKey === todayKey && dailyData.ideas.length === 3) return;
    void loadDailyIdeas(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  const findMatchingPattern = (suggestedName: string): CubePattern | null => {
    const query = suggestedName.trim().toLowerCase();
    if (!query) return null;
    const exact = algPatterns.find((p) => p.name.trim().toLowerCase() === query);
    if (exact) return exact;
    return (
      algPatterns.find(
        (p) =>
          p.name.toLowerCase().includes(query) || query.includes(p.name.trim().toLowerCase())
      ) ?? null
    );
  };

  const handleApplyDailyIdea = (item: DailyVideoIdea) => {
    setSelectedDailyId(item.id);
    onChangeIdea(item.prompt);
    onChangeAspect(item.aspectHint);
    const matched = findMatchingPattern(item.suggestedPatternName);
    onSelectPattern(matched);
    setLocalError(null);
  };

  const formattedTodayLabel = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date());
    } catch {
      return getLocalDateKey();
    }
  }, []);

  const availableCategories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const push = (val: string) => {
      const trimmed = val.trim();
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      list.push(trimmed);
    };
    PATTERN_CATEGORIES.forEach(push);
    customCategories.forEach(push);
    algPatterns.forEach((p) => push(p.category));
    return list;
  }, [customCategories, algPatterns]);

  const filteredPatterns = useMemo(() => {
    const q = patternSearch.trim().toLowerCase();
    return algPatterns.filter((p) => {
      if (patternCategory !== 'All' && p.category.toLowerCase() !== patternCategory.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.description && p.description.toLowerCase().includes(q))
      );
    });
  }, [patternCategory, patternSearch, algPatterns]);

  const countPatternMoves = (alg?: string): number => {
    if (!alg) return 0;
    return parseAlgorithm(alg).length;
  };

  useEffect(() => {
    return subscribeYouTubeConnection(() => {
      setYtChannel(getConnectedYouTubeChannel());
    });
  }, []);

  useEffect(() => {
    if (stage !== 'publish') return;
    setLocalError(null);
    setShareNotice(null);
    void fetchOAuthStatus()
      .then((res) => setOauthStatus(res))
      .catch(() => {
        // Keep UI graceful if status check fails (e.g. standalone HTML/APK)
      });
  }, [stage]);

  // Reset per-platform upload results whenever a fresh video is created
  useEffect(() => {
    if (stage === 'input' || stage === 'running') {
      setUploads({
        youtube: { status: 'idle' },
        facebook: { status: 'idle' },
        instagram: { status: 'idle' },
      });
      setLocalError(null);
    }
  }, [stage]);

  const handleRegenerateCopy = async () => {
    if (!plan) return;
    setRegenBusy(true);
    setLocalError(null);
    try {
      const res = await regeneratePlatformMetadata({
        title: plan.title,
        algString: plan.algString,
        idea,
      });
      onUpdatePlan({
        ...plan,
        youtube: res.metadata.youtube,
        facebook: res.metadata.facebook,
        instagram: res.metadata.instagram,
      });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not regenerate platform copy.');
    } finally {
      setRegenBusy(false);
    }
  };

  const handleUploadSingle = async (provider: SocialProvider) => {
    if (!recordedVideo || !plan) return;
    setLocalError(null);
    setUploads((prev) => ({
      ...prev,
      [provider]: { status: 'uploading' },
    }));

    try {
      const videoBase64 = await blobToBase64(recordedVideo.blob);
      const thumbnailBase64 = thumbnail ? thumbnail.dataUrl : undefined;

      const payload =
        provider === 'youtube'
          ? {
              videoBase64,
              videoMimeType: recordedVideo.mimeType,
              thumbnailBase64,
              title: plan.youtube.title,
              description: plan.youtube.description,
              tags: plan.youtube.tags,
              privacyStatus: ytPrivacy,
            }
          : provider === 'facebook'
          ? {
              videoBase64,
              videoMimeType: recordedVideo.mimeType,
              title: plan.facebook.title,
              description: plan.facebook.description,
              hashtags: plan.facebook.hashtags,
            }
          : {
              videoBase64,
              videoMimeType: recordedVideo.mimeType,
              caption: plan.instagram.caption,
              hashtags: plan.instagram.hashtags,
            };

      if (provider === 'youtube') {
        const ytToken = getYouTubeAccessToken();
        if (ytToken) {
          // Upload directly using the admin's one-click Google-connected YouTube account
          const directRes = await uploadVideoDirectToYouTube({
            videoBlob: recordedVideo.blob,
            title: plan.youtube.title,
            description: plan.youtube.description,
            tags: plan.youtube.tags,
            privacyStatus: ytPrivacy,
            thumbnailDataUrl: thumbnail?.dataUrl,
          });
          setUploads((prev) => ({
            ...prev,
            youtube: { status: 'done', url: directRes.url },
          }));
          return;
        }
      }

      const res = await publishToSocialPlatform(
        provider,
        payload,
        provider === 'youtube' ? getYouTubeAccessToken() : null
      );
      setUploads((prev) => ({
        ...prev,
        [provider]: { status: 'done', url: res.url },
      }));
    } catch (err) {
      setUploads((prev) => ({
        ...prev,
        [provider]: {
          status: 'error',
          error: err instanceof Error ? err.message : `Upload to ${provider} failed.`,
        },
      }));
    }
  };

  const handleShareToApp = async (provider: SocialProvider) => {
    if (!recordedVideo || !plan) return;
    setLocalError(null);
    setShareNotice(null);
    const captionText =
      provider === 'youtube'
        ? `${plan.youtube.title}\n\n${plan.youtube.description}`
        : provider === 'facebook'
        ? `${plan.facebook.title}\n\n${plan.facebook.description}\n\n${plan.facebook.hashtags.join(' ')}`
        : `${plan.instagram.caption}\n\n${plan.instagram.hashtags.join(' ')}`;
    const result = await shareVideoToSocialApp({
      platform: provider,
      blob: recordedVideo.blob,
      filename: recordedVideo.filename,
      captionText,
    });
    if (result.ok) {
      setShareNotice(result.message);
    } else if (result.mode === 'clipboard') {
      setShareNotice(result.message);
    } else {
      setLocalError(result.message);
    }
  };

  const isProviderConnected = (p: SocialProvider): boolean => {
    if (p === 'youtube') {
      return Boolean(ytChannel || oauthStatus?.providers?.youtube?.connected);
    }
    return Boolean(oauthStatus?.providers?.[p]?.connected);
  };

  const handleUploadAllConnected = async () => {
    const targets = (['youtube', 'facebook', 'instagram'] as SocialProvider[]).filter((p) =>
      isProviderConnected(p)
    );
    if (targets.length === 0) {
      setLocalError('Connect at least one account in the Connections tab first.');
      return;
    }
    for (const p of targets) {
      await handleUploadSingle(p);
    }
  };

  const activePhaseIdx = PHASE_LABELS.findIndex((p) => p.id === runPhase);
  const connectedCount = (['youtube', 'facebook', 'instagram'] as SocialProvider[]).filter((p) =>
    isProviderConnected(p)
  ).length;

  return (
    <aside className="clay-panel flex-1 min-h-0 lg:flex-none lg:w-[430px] xl:w-[460px] flex flex-col overflow-hidden z-20">
      {/* Panel Header */}
      <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-[#94A3C2]/20 shrink-0 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-2xl cr-badge-amber flex items-center justify-center shadow-[0_4px_12px_rgba(245,148,24,0.3)] shrink-0">
            <Clapperboard className="w-4.5 h-4.5 text-[#3A1F00]" strokeWidth={2.4} />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-[17px] font-extrabold text-[#1F2937] leading-tight truncate">
              AI Video Studio
            </h2>
            <p className="text-[11.5px] text-[#526179] truncate">
              {stage === 'input'
                ? 'Paste an idea or upload a pattern image'
                : stage === 'running'
                ? 'Directing & recording live 3D video...'
                : stage === 'review'
                ? 'Review your finished video & thumbnail'
                : 'Customize copy & upload to your channels'}
            </p>
          </div>
        </div>

        {aiProvider && (
          <span
            className="text-[10.5px] font-extrabold px-2.5 py-1 rounded-full shrink-0 bg-[#FEF3C7] text-[#B45309]"
            title={fallbackUsed ? 'Switched automatically to Groq fallback' : 'Generated with Gemini'}
          >
            {aiProvider === 'gemini' ? 'Gemini' : 'Groq Fallback'}
          </span>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-4 flex flex-col gap-4">
        {(error || localError) && (
          <div className="clay-card-sm p-3 border border-[#EF4444]/30 bg-[#FEF2F2] text-[#B91C1C] flex items-start gap-2 text-[12.5px] font-medium">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error || localError}</span>
          </div>
        )}
        {shareNotice && (
          <div className="clay-card-sm p-3 border border-[#10B981]/30 bg-[#ECFDF5] text-[#047857] flex items-start gap-2 text-[12.5px] font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{shareNotice}</span>
          </div>
        )}

        {/* STEP 1: IDEA & PATTERN IMAGE INPUT */}
        {stage === 'input' && (
          <>
            {/* DAILY 3 AI RESEARCHED CUBE VIDEO IDEAS */}
            <section className="cr-daily-shell p-3.5 flex flex-col gap-3" aria-label="Daily 3 AI Cube Video Ideas">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl cr-badge-amber flex items-center justify-center shrink-0 shadow-[0_3px_10px_rgba(245,148,24,0.3)]">
                    <Compass className="w-4 h-4 text-[#3A1F00]" strokeWidth={2.4} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="font-display text-[13.5px] font-extrabold text-[#1F2937] leading-tight">
                        Daily AI Research
                      </h3>
                      <span className="cr-count-active text-[10px] font-extrabold px-2 py-0.5 rounded-md">
                        3 Ideas • {formattedTodayLabel}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#526179] truncate">
                      {dailyData?.groundedWithSearch
                        ? 'Researched live from cubing trends today'
                        : 'Curated daily cubing & speedcube topics'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void loadDailyIdeas(true)}
                    disabled={dailyLoading}
                    title="Research 3 fresh cube ideas for today"
                    aria-label="Refresh daily AI cube ideas"
                    className="clay-btn w-8 h-8 flex items-center justify-center text-[#B45A00] cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${dailyLoading ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDailyExpanded((prev) => !prev)}
                    aria-label={dailyExpanded ? 'Collapse daily ideas' : 'Expand daily ideas'}
                    className="clay-btn w-8 h-8 flex items-center justify-center text-[#526179] cursor-pointer"
                  >
                    {dailyExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {dailyExpanded && (
                <>
                  {dailyLoading && !dailyData && (
                    <div className="flex flex-col gap-2">
                      {[1, 2, 3].map((idx) => (
                        <div key={idx} className="cr-daily-skeleton p-3 flex flex-col gap-2 animate-pulse">
                          <div className="flex items-center justify-between gap-2">
                            <div className="h-3 w-24 rounded bg-[#CBD5E1]" />
                            <div className="h-3 w-14 rounded bg-[#CBD5E1]" />
                          </div>
                          <div className="h-4 w-3/4 rounded bg-[#CBD5E1]" />
                          <div className="h-3 w-full rounded bg-[#D7E0EE]" />
                        </div>
                      ))}
                      <div className="text-[11px] font-semibold text-[#526179] text-center pt-0.5">
                        Researching today’s 3 trending Rubik’s cube video ideas...
                      </div>
                    </div>
                  )}

                  {dailyError && (
                    <div className="cr-daily-error p-3 flex items-center justify-between gap-2 text-[12px] font-medium">
                      <span className="min-w-0">{dailyError}</span>
                      <button
                        type="button"
                        onClick={() => void loadDailyIdeas(true)}
                        disabled={dailyLoading}
                        className="clay-btn px-2.5 py-1 text-[11px] font-extrabold text-[#B91C1C] shrink-0 cursor-pointer"
                      >
                        Retry
                      </button>
                    </div>
                  )}

                  {dailyData && dailyData.ideas.length > 0 && (
                    <div className="flex flex-col gap-2">
                      {dailyData.researchSummary && (
                        <p className="text-[11px] font-medium text-[#526179] leading-snug px-0.5">
                          {dailyData.researchSummary}
                        </p>
                      )}

                      {dailyData.ideas.slice(0, 3).map((item, idx) => {
                        const isSelected = selectedDailyId === item.id;
                        const matchedPattern = findMatchingPattern(item.suggestedPatternName);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleApplyDailyIdea(item)}
                            className={`w-full text-left p-3 cursor-pointer flex flex-col gap-1.5 ${
                              isSelected ? 'cr-daily-card-selected' : 'cr-daily-card'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className="w-5 h-5 rounded-md text-[10.5px] font-extrabold text-white flex items-center justify-center shrink-0"
                                  style={{ backgroundColor: item.accentColor || '#F59E0B' }}
                                >
                                  0{idx + 1}
                                </span>
                                <span className="cr-daily-cat-badge text-[10px] font-extrabold px-2 py-0.5 rounded-md truncate">
                                  {item.category}
                                </span>
                              </div>
                              <span className="text-[10.5px] font-bold text-[#64748B] shrink-0">
                                {item.aspectHint} • {item.durationLabel}
                              </span>
                            </div>

                            <div className="font-display text-[13.5px] font-extrabold text-[#1F2937] leading-snug">
                              {item.title}
                            </div>

                            <div className="text-[11.5px] text-[#475569] leading-snug">
                              {item.hook}
                            </div>

                            <div className="text-[11px] text-[#64748B] leading-snug">
                              {item.researchAngle}
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-1">
                              <span className="text-[10.5px] font-bold text-[#526179] truncate">
                                {matchedPattern ? `Links pattern: ${matchedPattern.name}` : 'Custom AI 3D story'}
                              </span>
                              <span
                                className={`text-[10.5px] font-extrabold px-2.5 py-1 rounded-lg inline-flex items-center gap-1 shrink-0 ${
                                  isSelected ? 'cr-daily-use-pill-active' : 'cr-daily-use-pill'
                                }`}
                              >
                                {isSelected ? (
                                  <>
                                    <Check className="w-3 h-3" strokeWidth={2.6} />
                                    Selected
                                  </>
                                ) : (
                                  <>
                                    Use Idea
                                    <ArrowRight className="w-3 h-3" strokeWidth={2.4} />
                                  </>
                                )}
                              </span>
                            </div>
                          </button>
                        );
                      })}

                      {dailyData.sources && dailyData.sources.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap pt-0.5 px-0.5">
                          <Globe className="w-3 h-3 text-[#64748B] shrink-0" />
                          <span className="text-[10px] font-bold text-[#64748B]">Sources:</span>
                          {dailyData.sources.slice(0, 4).map((src) => (
                            <a
                              key={src.url}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] font-semibold text-[#2563EB] underline hover:opacity-80 truncate max-w-[130px]"
                            >
                              {src.title}
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </section>

            <div className="flex flex-col gap-2">
              <span className="text-[11.5px] font-extrabold uppercase tracking-wider text-[#526179]">
                Video Format
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(['16:9', '9:16'] as StudioAspect[]).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => onChangeAspect(ratio)}
                    className={`py-2.5 px-3 rounded-2xl text-[12.5px] font-bold cursor-pointer transition-all ${
                      aspect === ratio ? 'clay-card-active text-[#B45A00]' : 'clay-btn text-[#334155]'
                    }`}
                  >
                    {ratio === '16:9' ? '16:9 YouTube HD' : '9:16 Shorts / Reels'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label
                htmlFor="studio-idea-input"
                className="text-[11.5px] font-extrabold uppercase tracking-wider text-[#526179]"
              >
                Content Idea
              </label>
              <textarea
                id="studio-idea-input"
                value={idea}
                onChange={(e) => onChangeIdea(e.target.value)}
                rows={4}
                placeholder="e.g. Create a satisfying Cube in a Cube pattern video with a hook about how easy it is to learn in 15 moves..."
                className="clay-input w-full px-3.5 py-3 text-[13.5px] leading-relaxed resize-none"
              />
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-[11.5px] font-extrabold uppercase tracking-wider text-[#526179]">
                Pattern Image (Optional)
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  onSelectImage(file);
                  e.target.value = '';
                }}
              />
              {imagePreview ? (
                <div className="clay-card-sm p-2.5 flex items-center gap-3">
                  <img
                    src={imagePreview}
                    alt="Uploaded pattern reference"
                    className="w-16 h-16 rounded-xl object-cover shrink-0 border border-white"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-bold text-[#1F2937] truncate">
                      {imageName || 'Pattern image'}
                    </div>
                    <div className="text-[11px] text-[#526179]">
                      AI will analyze this pattern for your video
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectImage(null)}
                    aria-label="Remove uploaded image"
                    className="clay-btn p-2 rounded-xl cursor-pointer text-[#64748B] hover:text-[#DC2626]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="clay-inset p-5 rounded-2xl border-2 border-dashed border-[#94A3C2]/50 hover:border-[#F59E0B]/70 transition-colors flex flex-col items-center justify-center gap-1.5 cursor-pointer text-center"
                >
                  <ImagePlus className="w-6 h-6 text-[#D97706]" />
                  <span className="text-[13px] font-bold text-[#1F2937]">
                    Upload Pattern Screenshot
                  </span>
                  <span className="text-[11.5px] text-[#64748B]">PNG, JPG, or WebP (max 5 MB)</span>
                </button>
              )}
            </div>

            {/* PATTERN SELECTOR (from built-in & admin-added library) */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-extrabold uppercase tracking-wider text-[#526179]">
                  Select Pattern (Optional)
                </span>
                <span className="text-[11px] font-semibold text-[#64748B]">
                  {algPatterns.length} in library
                </span>
              </div>

              {selectedPattern ? (
                <div className="clay-card-active p-2.5 flex items-center gap-3">
                  <Pattern3DCube
                    patternId={selectedPattern.id}
                    alg={selectedPattern.alg}
                    front={selectedPattern.front}
                    className="w-12 h-12"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-extrabold text-[#1F2937] truncate">
                      {selectedPattern.name}
                    </div>
                    <div className="text-[11px] text-[#526179] truncate">
                      {selectedPattern.category} • {countPatternMoves(selectedPattern.alg)} moves
                      {selectedPattern.isCustom ? ' • Custom' : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPatternPickerOpen((prev) => !prev)}
                    className="clay-btn px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-[#B45A00] cursor-pointer shrink-0"
                  >
                    {patternPickerOpen ? 'Hide' : 'Change'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectPattern(null);
                      setPatternPickerOpen(false);
                    }}
                    aria-label="Clear selected pattern"
                    className="clay-btn p-2 rounded-xl cursor-pointer text-[#64748B] hover:text-[#DC2626] shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setPatternPickerOpen((prev) => !prev)}
                  className="clay-btn px-3.5 py-3 rounded-2xl flex items-center justify-between gap-2.5 cursor-pointer text-left"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <LayoutGrid className="w-4.5 h-4.5 text-[#D97706] shrink-0" />
                    <span className="text-[13px] font-bold text-[#1F2937] truncate">
                      Choose from Pattern Library
                    </span>
                  </span>
                  {patternPickerOpen ? (
                    <ChevronUp className="w-4 h-4 text-[#64748B] shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#64748B] shrink-0" />
                  )}
                </button>
              )}

              {patternPickerOpen && (
                <div className="clay-card-sm p-2.5 flex flex-col gap-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={patternSearch}
                      onChange={(e) => setPatternSearch(e.target.value)}
                      placeholder="Search patterns or custom names..."
                      className="clay-input w-full pl-8 pr-3 py-1.5 text-[12px]"
                    />
                  </div>

                  <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                    {availableCategories.map((cat) => {
                      const active = patternCategory.toLowerCase() === cat.toLowerCase();
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setPatternCategory(cat)}
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-bold shrink-0 cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#F59E0B] text-[#3A1F00]'
                              : 'bg-[#E2E8F0] text-[#475569] hover:bg-[#CBD5E1]'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>

                  <div className="max-h-[210px] overflow-y-auto flex flex-col gap-1.5 pr-0.5">
                    {filteredPatterns.length === 0 ? (
                      <div className="text-[12px] text-[#64748B] text-center py-4">
                        No matching patterns found.
                      </div>
                    ) : (
                      filteredPatterns.map((pattern) => {
                        const isSelected = selectedPattern?.id === pattern.id;
                        const moveCount = countPatternMoves(pattern.alg);
                        return (
                          <button
                            key={pattern.id}
                            type="button"
                            onClick={() => {
                              onSelectPattern(pattern);
                              setPatternPickerOpen(false);
                            }}
                            className={`w-full p-2 rounded-xl flex items-center gap-2.5 text-left cursor-pointer transition-all ${
                              isSelected
                                ? 'bg-[#FEF3C7] ring-1 ring-[#F59E0B]/60'
                                : 'cr-pattern-item'
                            }`}
                          >
                            <Pattern3DCube
                              patternId={pattern.id}
                              alg={pattern.alg}
                              front={pattern.front}
                              className="w-11 h-11"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-[12.5px] font-bold text-[#1F2937] truncate">
                                {pattern.name}
                              </div>
                              <div className="text-[11px] text-[#526179] truncate">
                                {pattern.category} • {moveCount} moves
                                {pattern.isCustom ? ' • Custom' : ''}
                              </div>
                            </div>
                            {isSelected && (
                              <Check className="w-4 h-4 text-[#D97706] shrink-0" />
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="clay-inset p-3.5 rounded-2xl text-[12px] text-[#526179] leading-relaxed flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
              <span>
                After clicking <strong>Create Video</strong>, our AI plans the algorithm, runs the drop-in intro, performs every turn live with an on-video algorithm bar, generates a thumbnail, and writes custom copy for YouTube, Facebook & Instagram.
              </span>
            </div>

            <button
              type="button"
              onClick={onStartCreate}
              disabled={!idea.trim() && !imagePreview && !selectedPattern}
              className="clay-btn-primary w-full py-3 text-[14px] font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Wand2 className="w-4 h-4" strokeWidth={2.5} />
              Create Video
            </button>
          </>
        )}

        {/* STEP 2: AI DIRECTOR & LIVE RECORDING */}
        {stage === 'running' && (
          <div className="flex flex-col gap-4">
            <div className="clay-card-sm p-4 flex flex-col gap-3">
              {PHASE_LABELS.map((step, i) => {
                const done = i < activePhaseIdx;
                const active = i === activePhaseIdx;
                return (
                  <div key={step.id} className="flex items-center gap-2.5">
                    {done ? (
                      <CheckCircle2 className="w-4.5 h-4.5 text-[#16A34A] shrink-0" />
                    ) : active ? (
                      <Loader2 className="w-4.5 h-4.5 text-[#D97706] animate-spin shrink-0" />
                    ) : (
                      <span className="w-4.5 h-4.5 rounded-full border-2 border-[#CBD5E1] shrink-0" />
                    )}
                    <span
                      className={`text-[13px] font-semibold ${
                        active ? 'text-[#1F2937] font-bold' : done ? 'text-[#15803D]' : 'text-[#64748B]'
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>

            {plan && (
              <div className="clay-card-sm p-4 flex flex-col gap-2.5">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#B45309]">
                  {plan.badge}
                </div>
                <div className="font-display text-[16px] font-extrabold text-[#1F2937]">
                  {plan.title}
                </div>
                <div className="text-[12px] text-[#526179]">{plan.hook}</div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {plan.moves.map((mv, idx) => {
                    const isAct = idx === activeMoveIdx;
                    const isDone = idx < completedMoves;
                    return (
                      <span
                        key={`${mv}-${idx}`}
                        className={`font-mono text-[12px] font-bold px-2 py-1 rounded-lg transition-all ${
                          isAct
                            ? 'bg-[#F59E0B] text-[#3A1F00] scale-105 shadow-sm'
                            : isDone
                            ? 'bg-[#DCFCE7] text-[#15803D]'
                            : 'bg-[#E2E8F0] text-[#334155]'
                        }`}
                      >
                        {mv}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 3: REVIEW GATE */}
        {stage === 'review' && recordedVideo && plan && (
          <div className="flex flex-col gap-4">
            <div className="clay-inset p-2 rounded-2xl bg-[#0F172A] overflow-hidden">
              <video
                src={recordedVideo.url}
                controls
                autoPlay
                playsInline
                loop
                className="w-full max-h-[250px] rounded-xl object-contain bg-[#0F172A]"
              />
            </div>

            {thumbnail && (
              <div className="clay-card-sm p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-extrabold uppercase tracking-wider text-[#526179]">
                    Generated Thumbnail / Cover
                  </span>
                  <button
                    type="button"
                    onClick={() => triggerStudioDownload(thumbnail.url, thumbnail.filename)}
                    className="clay-btn px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    PNG
                  </button>
                </div>
                <img
                  src={thumbnail.url}
                  alt="Generated video thumbnail"
                  className="w-full rounded-xl object-cover max-h-[160px] border border-white/60"
                />
              </div>
            )}

            <div className="clay-card-sm p-3.5 flex items-center justify-between gap-2 flex-wrap text-[12px]">
              <span className="font-semibold text-[#526179]">
                {recordedVideo.width}×{recordedVideo.height} • {recordedVideo.durationSec}s •{' '}
                {plan.moves.length} moves
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onOpenEditor}
                  className="clay-btn-primary px-3 py-1.5 text-[11.5px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  Open in Editor
                </button>
                <button
                  type="button"
                  onClick={() => triggerStudioDownload(recordedVideo.url, recordedVideo.filename)}
                  className="clay-btn px-2.5 py-1.5 text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Save Video
                </button>
              </div>
            </div>

            <div className="clay-card-active p-4 rounded-2xl flex flex-col gap-3">
              <div>
                <h3 className="font-display text-[15.5px] font-extrabold text-[#1F2937]">
                  Is this video perfect?
                </h3>
                <p className="text-[12px] text-[#526179] mt-0.5">
                  Customize overlays & timeline in the Editor, approve to publish, or redo for a fresh cut.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={onRedoVideo}
                  className="clay-btn py-2.5 px-3 text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Redo Video
                </button>
                <button
                  type="button"
                  onClick={onOpenEditor}
                  className="clay-btn-primary py-2.5 px-3 text-[12px] font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  Open in Editor
                </button>
                <button
                  type="button"
                  onClick={onApproveVideo}
                  className="clay-btn-green py-2.5 px-3 text-[12px] font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Looks Perfect
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STEP 4: MULTI-PLATFORM METADATA & PUBLISH */}
        {stage === 'publish' && plan && recordedVideo && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={onOpenEditor}
                  className="clay-btn-primary px-3 py-1.5 text-[12px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  Open in Editor
                </button>
                <button
                  type="button"
                  onClick={() => void handleRegenerateCopy()}
                  disabled={regenBusy}
                  className="clay-btn px-3 py-1.5 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {regenBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  Rewrite Copy (AI)
                </button>
              </div>
              <button
                type="button"
                onClick={onOpenConnections}
                className="clay-btn px-3 py-1.5 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                Manage Links ({connectedCount}/3)
              </button>
            </div>

            {/* YouTube Card */}
            <div className="clay-card-sm p-3.5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-display font-extrabold text-[#1F2937] text-[14px]">
                  <Youtube className="w-4.5 h-4.5 text-[#DC2626]" />
                  YouTube
                </div>
                <select
                  value={ytPrivacy}
                  onChange={(e) => setYtPrivacy(e.target.value as 'unlisted' | 'public' | 'private')}
                  className="clay-input px-2 py-1 text-[11.5px] font-bold cursor-pointer"
                >
                  <option value="unlisted">Unlisted</option>
                  <option value="public">Public</option>
                  <option value="private">Private</option>
                </select>
              </div>
              <input
                type="text"
                value={plan.youtube.title}
                onChange={(e) =>
                  onUpdatePlan({ ...plan, youtube: { ...plan.youtube, title: e.target.value } })
                }
                placeholder="YouTube title"
                className="clay-input px-3 py-2 text-[12.5px] font-semibold"
              />
              <textarea
                rows={3}
                value={plan.youtube.description}
                onChange={(e) =>
                  onUpdatePlan({ ...plan, youtube: { ...plan.youtube, description: e.target.value } })
                }
                placeholder="YouTube description"
                className="clay-input px-3 py-2 text-[12px] resize-none"
              />
              <input
                type="text"
                value={plan.youtube.tags.join(', ')}
                onChange={(e) =>
                  onUpdatePlan({
                    ...plan,
                    youtube: {
                      ...plan.youtube,
                      tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean),
                    },
                  })
                }
                placeholder="Tags separated by commas"
                className="clay-input px-3 py-1.5 text-[11.5px] font-mono"
              />
              <PlatformActionFooter
                provider="youtube"
                connected={isProviderConnected('youtube')}
                state={uploads.youtube}
                onUpload={() => void handleUploadSingle('youtube')}
                onShareApp={() => void handleShareToApp('youtube')}
                onConnect={onOpenConnections}
              />
            </div>

            {/* Facebook Card */}
            <div className="clay-card-sm p-3.5 flex flex-col gap-2.5">
              <div className="flex items-center gap-2 font-display font-extrabold text-[#1F2937] text-[14px]">
                <Facebook className="w-4.5 h-4.5 text-[#1877F2]" />
                Facebook
              </div>
              <input
                type="text"
                value={plan.facebook.title}
                onChange={(e) =>
                  onUpdatePlan({ ...plan, facebook: { ...plan.facebook, title: e.target.value } })
                }
                placeholder="Facebook post title"
                className="clay-input px-3 py-2 text-[12.5px] font-semibold"
              />
              <textarea
                rows={3}
                value={plan.facebook.description}
                onChange={(e) =>
                  onUpdatePlan({ ...plan, facebook: { ...plan.facebook, description: e.target.value } })
                }
                placeholder="Facebook description"
                className="clay-input px-3 py-2 text-[12px] resize-none"
              />
              <input
                type="text"
                value={plan.facebook.hashtags.join(' ')}
                onChange={(e) =>
                  onUpdatePlan({
                    ...plan,
                    facebook: {
                      ...plan.facebook,
                      hashtags: e.target.value.split(/\s+/).filter(Boolean),
                    },
                  })
                }
                placeholder="#rubikscube #cuberush"
                className="clay-input px-3 py-1.5 text-[11.5px] font-mono"
              />
              <PlatformActionFooter
                provider="facebook"
                connected={isProviderConnected('facebook')}
                state={uploads.facebook}
                onUpload={() => void handleUploadSingle('facebook')}
                onShareApp={() => void handleShareToApp('facebook')}
                onConnect={onOpenConnections}
              />
            </div>

            {/* Instagram Card */}
            <div className="clay-card-sm p-3.5 flex flex-col gap-2.5">
              <div className="flex items-center gap-2 font-display font-extrabold text-[#1F2937] text-[14px]">
                <Instagram className="w-4.5 h-4.5 text-[#E1306C]" />
                Instagram Reels
              </div>
              <textarea
                rows={3}
                value={plan.instagram.caption}
                onChange={(e) =>
                  onUpdatePlan({ ...plan, instagram: { ...plan.instagram, caption: e.target.value } })
                }
                placeholder="Instagram caption"
                className="clay-input px-3 py-2 text-[12px] resize-none"
              />
              <input
                type="text"
                value={plan.instagram.hashtags.join(' ')}
                onChange={(e) =>
                  onUpdatePlan({
                    ...plan,
                    instagram: {
                      ...plan.instagram,
                      hashtags: e.target.value.split(/\s+/).filter(Boolean),
                    },
                  })
                }
                placeholder="#speedcubing #cubeart"
                className="clay-input px-3 py-1.5 text-[11.5px] font-mono"
              />
              <PlatformActionFooter
                provider="instagram"
                connected={isProviderConnected('instagram')}
                state={uploads.instagram}
                onUpload={() => void handleUploadSingle('instagram')}
                onShareApp={() => void handleShareToApp('instagram')}
                onConnect={onOpenConnections}
              />
            </div>
          </div>
        )}
      </div>

      {/* Footer CTA for active/review/publish stages */}
      {stage !== 'input' && (
        <div className="px-4 sm:px-5 py-3.5 border-t border-[#94A3C2]/20 shrink-0 flex items-center gap-2.5">
          {stage === 'running' && (
            <button
              type="button"
              onClick={onCancelRun}
              className="clay-btn-danger w-full py-2.5 text-[13.5px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <X className="w-4 h-4" />
              Stop & Cancel
            </button>
          )}

          {stage === 'review' && (
            <button
              type="button"
              onClick={onResetStudio}
              className="clay-btn w-full py-2.5 text-[13px] font-bold cursor-pointer"
            >
              Start New Video
            </button>
          )}

          {stage === 'publish' && (
            <>
              <button
                type="button"
                onClick={onResetStudio}
                className="clay-btn px-4 py-2.5 text-[12.5px] font-bold cursor-pointer shrink-0"
              >
                New
              </button>
              <button
                type="button"
                onClick={() => void handleUploadAllConnected()}
                disabled={connectedCount === 0}
                className="clay-btn-primary flex-1 py-2.5 text-[13px] font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                {connectedCount > 0 ? `Upload All (${connectedCount})` : 'Connect Accounts First'}
              </button>
            </>
          )}
        </div>
      )}
    </aside>
  );
}

function PlatformActionFooter({
  provider,
  connected,
  state,
  onUpload,
  onShareApp,
  onConnect,
}: {
  provider: SocialProvider;
  connected: boolean;
  state: PlatformUploadState;
  onUpload: () => void;
  onShareApp: () => void;
  onConnect: () => void;
}) {
  const label = provider.charAt(0).toUpperCase() + provider.slice(1);
  if (state.status === 'done') {
    return (
      <div className="flex items-center justify-between gap-2 text-[12px] font-bold text-[#15803D] pt-1">
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4" />
          Uploaded to {label}
        </span>
        {state.url && (
          <a
            href={state.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 underline hover:opacity-80"
          >
            View <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1.5 pt-1">
      {state.status === 'error' && state.error && (
        <span className="text-[11px] font-medium text-[#B91C1C]">{state.error}</span>
      )}
      <div className="grid grid-cols-2 gap-2">
        {connected ? (
          <button
            type="button"
            onClick={onUpload}
            disabled={state.status === 'uploading'}
            className="clay-btn-primary py-2 text-[11.5px] font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {state.status === 'uploading' ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Uploading...
              </>
            ) : (
              <>
                <Upload className="w-3.5 h-3.5" />
                Auto Upload
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={onConnect}
            className="clay-btn py-2 text-[11.5px] font-bold text-[#526179] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            Connect
          </button>
        )}
        <button
          type="button"
          onClick={onShareApp}
          className="clay-btn py-2 text-[11.5px] font-bold text-[#1F2937] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          title={`Send video directly to ${label} app with caption copied`}
        >
          <Share2 className="w-3.5 h-3.5" />
          Share to App
        </button>
      </div>
    </div>
  );
}
