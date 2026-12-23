import 'dotenv/config';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteProviderCredential,
  deleteTempMedia,
  getAppUrl,
  getProviderCredential,
  getRedirectUri,
  isAllowedRequestOrigin,
  isSocialProvider,
  readTempMedia,
  renderOAuthCallbackHtml,
  saveProviderCredential,
  storeTempMedia,
  type MetaPageOption,
  type SocialProvider,
} from './server/oauthHelpers.ts';

const FIREBASE_PROJECT_ID = 'gen-lang-client-0512543173';
const FIREBASE_ISSUER = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

const ADMIN_EMAILS = new Set([
  'cuberushadmin2027@gmail.com',
  'saifullahmansoor308@gmail.com',
]);

const YOUTUBE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const YOUTUBE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const YOUTUBE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
].join(' ');

const META_GRAPH_VERSION = 'v21.0';
const META_AUTHORIZE_URL = `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth`;
const META_TOKEN_URL = `https://graph.facebook.com/${META_GRAPH_VERSION}/oauth/access_token`;
const FACEBOOK_SCOPES = 'pages_show_list,pages_manage_posts,pages_read_engagement';
const INSTAGRAM_SCOPES = 'pages_show_list,pages_read_engagement,instagram_basic,instagram_content_publish';

const ALLOWED_MOVES_RE = /^([RLUDFBEMSrludfbxyz]w?)(2'|2|')?$/;

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

interface AuthedRequest extends Request {
  adminUser?: { uid: string; email: string };
}

interface VideoPlanPayload {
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

const VIDEO_PLAN_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    hook: { type: 'string' },
    subtitle: { type: 'string' },
    badge: { type: 'string' },
    moves: { type: 'array', items: { type: 'string' } },
    summary: { type: 'string' },
    accentColor: { type: 'string' },
    youtube: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['title', 'description', 'tags'],
    },
    facebook: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
        hashtags: { type: 'array', items: { type: 'string' } },
      },
      required: ['title', 'description', 'hashtags'],
    },
    instagram: {
      type: 'object',
      properties: {
        caption: { type: 'string' },
        hashtags: { type: 'array', items: { type: 'string' } },
      },
      required: ['caption', 'hashtags'],
    },
  },
  required: ['title', 'hook', 'subtitle', 'badge', 'moves', 'summary', 'accentColor', 'youtube', 'facebook', 'instagram'],
};

const METADATA_SCHEMA = {
  type: 'object',
  properties: {
    youtube: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['title', 'description', 'tags'],
    },
    facebook: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
        hashtags: { type: 'array', items: { type: 'string' } },
      },
      required: ['title', 'description', 'hashtags'],
    },
    instagram: {
      type: 'object',
      properties: {
        caption: { type: 'string' },
        hashtags: { type: 'array', items: { type: 'string' } },
      },
      required: ['caption', 'hashtags'],
    },
  },
  required: ['youtube', 'facebook', 'instagram'],
};

interface DailyResearchSource {
  title: string;
  url: string;
}

interface DailyVideoIdeaItem {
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

interface DailyIdeasResponsePayload {
  dateKey: string;
  generatedAt: string;
  researchSummary: string;
  provider: 'gemini' | 'groq';
  fallbackUsed: boolean;
  groundedWithSearch: boolean;
  sources: DailyResearchSource[];
  ideas: DailyVideoIdeaItem[];
}

const DAILY_IDEAS_SCHEMA = {
  type: 'object',
  properties: {
    researchSummary: { type: 'string' },
    ideas: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: { type: 'string' },
          title: { type: 'string' },
          hook: { type: 'string' },
          researchAngle: { type: 'string' },
          prompt: { type: 'string' },
          suggestedPatternName: { type: 'string' },
          aspectHint: { type: 'string', enum: ['9:16', '16:9'] },
          durationLabel: { type: 'string' },
          accentColor: { type: 'string' },
        },
        required: [
          'category',
          'title',
          'hook',
          'researchAngle',
          'prompt',
          'suggestedPatternName',
          'aspectHint',
          'durationLabel',
          'accentColor',
        ],
      },
    },
  },
  required: ['researchSummary', 'ideas'],
};

const dailyIdeasGlobal = globalThis as typeof globalThis & {
  __cuberushDailyVideoIdeas?: Map<string, DailyIdeasResponsePayload>;
};
const dailyIdeasCache = (dailyIdeasGlobal.__cuberushDailyVideoIdeas ??= new Map());


async function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Admin sign-in required.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }
  try {
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: FIREBASE_ISSUER,
      audience: FIREBASE_PROJECT_ID,
    });
    const email = typeof payload['email'] === 'string' ? payload['email'].trim().toLowerCase() : '';
    const emailVerified = payload['email_verified'] === true;
    const uid = typeof payload.sub === 'string' ? payload.sub : '';
    if (!uid || !emailVerified || !ADMIN_EMAILS.has(email)) {
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
    req.adminUser = { uid, email };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired sign-in token. Please sign in again.' });
  }
}

function sanitizeMoves(rawMoves: unknown, maxLen = 28): string[] {
  const list: string[] = [];
  const source = Array.isArray(rawMoves)
    ? rawMoves.filter((x): x is string => typeof x === 'string')
    : typeof rawMoves === 'string'
    ? rawMoves.split(/\s+/)
    : [];

  for (const item of source) {
    const cleaned = item
      .replace(/[()[\],·]/g, ' ')
      .replace(/[’`]/g, "'")
      .trim();
    if (!cleaned) continue;
    for (const tok of cleaned.split(/\s+/)) {
      if (ALLOWED_MOVES_RE.test(tok)) {
        list.push(tok.replace(/2'$/, '2'));
      }
      if (list.length >= maxLen) break;
    }
    if (list.length >= maxLen) break;
  }

  // Fallback only if model returned zero parseable tokens — keep it minimal and valid
  if (list.length === 0) {
    return ['R', 'L', 'U2', 'D2', 'F', 'B'];
  }
  return list;
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(unfenced) as Record<string, unknown>;
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(unfenced.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error('AI returned unreadable JSON format.');
  }
}

function normalizeTagList(input: unknown, prefixHash: boolean): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    if (typeof raw !== 'string') continue;
    let val = raw.trim().replace(/\s+/g, prefixHash ? '' : ' ');
    if (!val) continue;
    if (prefixHash) {
      val = val.replace(/^#+/, '');
      if (!val) continue;
      val = `#${val}`;
    } else {
      val = val.replace(/^#+/, '');
    }
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(val.slice(0, 48));
    if (out.length >= 15) break;
  }
  return out;
}

function normalizeVideoPlan(
  raw: Record<string, unknown>,
  forcedMoves?: string[]
): VideoPlanPayload {
  const moves = forcedMoves && forcedMoves.length > 0 ? forcedMoves : sanitizeMoves(raw['moves']);
  const yt = (raw['youtube'] && typeof raw['youtube'] === 'object' ? raw['youtube'] : {}) as Record<string, unknown>;
  const fb = (raw['facebook'] && typeof raw['facebook'] === 'object' ? raw['facebook'] : {}) as Record<string, unknown>;
  const ig = (raw['instagram'] && typeof raw['instagram'] === 'object' ? raw['instagram'] : {}) as Record<string, unknown>;
  const accentRaw = typeof raw['accentColor'] === 'string' ? raw['accentColor'].trim() : '';
  const accentColor = /^#[0-9a-fA-F]{6}$/.test(accentRaw) ? accentRaw : '#F59E0B';
  const title = (typeof raw['title'] === 'string' && raw['title'].trim()) || 'CubeRush 3D Pattern Showcase';

  return {
    title: title.slice(0, 70),
    hook: ((typeof raw['hook'] === 'string' && raw['hook'].trim()) || 'Watch this clean 3D cube sequence').slice(0, 90),
    subtitle: ((typeof raw['subtitle'] === 'string' && raw['subtitle'].trim()) || `${moves.length} clean moves`).slice(0, 80),
    badge: ((typeof raw['badge'] === 'string' && raw['badge'].trim()) || '3D CUBE STUDIO').slice(0, 26).toUpperCase(),
    moves,
    algString: moves.join(' '),
    summary: ((typeof raw['summary'] === 'string' && raw['summary'].trim()) || 'Step-by-step cube performance').slice(0, 220),
    accentColor,
    youtube: {
      title: ((typeof yt['title'] === 'string' && yt['title'].trim()) || title).slice(0, 100),
      description: ((typeof yt['description'] === 'string' && yt['description'].trim()) || `${title}\n\nAlgorithm: ${moves.join(' ')}`).slice(0, 4800),
      tags: normalizeTagList(yt['tags'], false),
    },
    facebook: {
      title: ((typeof fb['title'] === 'string' && fb['title'].trim()) || title).slice(0, 100),
      description: ((typeof fb['description'] === 'string' && fb['description'].trim()) || `${title} — Alg: ${moves.join(' ')}`).slice(0, 2000),
      hashtags: normalizeTagList(fb['hashtags'], true),
    },
    instagram: {
      caption: ((typeof ig['caption'] === 'string' && ig['caption'].trim()) || `${title}\n\nAlg: ${moves.join(' ')}`).slice(0, 2100),
      hashtags: normalizeTagList(ig['hashtags'], true),
    },
  };
}

function normalizeMetadata(raw: Record<string, unknown>, fallbackTitle: string, algString: string) {
  const yt = (raw['youtube'] && typeof raw['youtube'] === 'object' ? raw['youtube'] : {}) as Record<string, unknown>;
  const fb = (raw['facebook'] && typeof raw['facebook'] === 'object' ? raw['facebook'] : {}) as Record<string, unknown>;
  const ig = (raw['instagram'] && typeof raw['instagram'] === 'object' ? raw['instagram'] : {}) as Record<string, unknown>;
  return {
    youtube: {
      title: ((typeof yt['title'] === 'string' && yt['title'].trim()) || fallbackTitle).slice(0, 100),
      description: ((typeof yt['description'] === 'string' && yt['description'].trim()) || `${fallbackTitle}\n\nAlgorithm: ${algString}`).slice(0, 4800),
      tags: normalizeTagList(yt['tags'], false),
    },
    facebook: {
      title: ((typeof fb['title'] === 'string' && fb['title'].trim()) || fallbackTitle).slice(0, 100),
      description: ((typeof fb['description'] === 'string' && fb['description'].trim()) || `${fallbackTitle} — ${algString}`).slice(0, 2000),
      hashtags: normalizeTagList(fb['hashtags'], true),
    },
    instagram: {
      caption: ((typeof ig['caption'] === 'string' && ig['caption'].trim()) || `${fallbackTitle}\n\nAlg: ${algString}`).slice(0, 2100),
      hashtags: normalizeTagList(ig['hashtags'], true),
    },
  };
}

function getGeminiApiKey(): string {
  return (process.env['GEMINI_API_KEY'] || '').trim();
}

function getGroqApiKey(): string {
  return (process.env['GROQ_API_KEY'] || '').trim();
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  const isVertexExpress = apiKey.startsWith('AQ.');
  return new GoogleGenAI({
    apiKey,
    ...(isVertexExpress ? { vertexai: true } : {}),
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function callGeminiJson(params: {
  systemInstruction: string;
  promptText: string;
  imageBase64?: string;
  imageMimeType?: string;
  schema: Record<string, unknown>;
}): Promise<Record<string, unknown>> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }

  const ai = createGeminiClient(apiKey);

  const inputPayload =
    params.imageBase64 && params.imageMimeType
      ? [
          { type: 'text' as const, text: params.promptText },
          {
            type: 'image' as const,
            data: params.imageBase64,
            mime_type: params.imageMimeType,
          },
        ]
      : params.promptText;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: inputPayload,
    system_instruction: params.systemInstruction,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: params.schema,
    },
    store: false,
  });

  const outputs = (interaction as unknown as { outputs?: Array<{ type?: string; text?: string }> }).outputs ?? [];
  const textOut = outputs
    .filter((o) => o && (o.type === 'text' || typeof o.text === 'string'))
    .map((o) => o.text ?? '')
    .join('\n')
    .trim();

  if (!textOut) {
    throw new Error('Gemini returned an empty response.');
  }
  return extractJsonObject(textOut);
}

async function callGeminiSearchResearchJson(params: {
  systemInstruction: string;
  promptText: string;
}): Promise<{
  json: Record<string, unknown>;
  sources: DailyResearchSource[];
}> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }

  const ai = createGeminiClient(apiKey);

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: params.promptText,
    system_instruction: params.systemInstruction,
    tools: [{ type: 'google_search' }],
    store: false,
  });

  const rawInteraction = interaction as unknown as {
    output_text?: string;
    outputs?: Array<{ type?: string; text?: string }>;
    steps?: Array<{
      type?: string;
      content?: Array<{
        type?: string;
        text?: string;
        annotations?: Array<{ type?: string; url?: string; title?: string }>;
      }>;
    }>;
  };

  const outputsText = (rawInteraction.outputs ?? [])
    .filter((o) => o && (o.type === 'text' || typeof o.text === 'string'))
    .map((o) => o.text ?? '')
    .join('\n')
    .trim();
  const textOut = (outputsText || rawInteraction.output_text || '').trim();

  if (!textOut) {
    throw new Error('Gemini search returned an empty response.');
  }

  const seenUrls = new Set<string>();
  const sources: DailyResearchSource[] = [];
  for (const step of rawInteraction.steps ?? []) {
    if (step?.type !== 'model_output') continue;
    for (const block of step.content ?? []) {
      if (block?.type !== 'text') continue;
      for (const ann of block.annotations ?? []) {
        if (ann?.type === 'url_citation' && typeof ann.url === 'string' && ann.url.startsWith('http')) {
          if (seenUrls.has(ann.url)) continue;
          seenUrls.add(ann.url);
          sources.push({
            title:
              typeof ann.title === 'string' && ann.title.trim()
                ? ann.title.trim().slice(0, 70)
                : (() => {
                    try {
                      return new URL(ann.url).hostname.replace(/^www\./, '');
                    } catch {
                      return 'Web Source';
                    }
                  })(),
            url: ann.url,
          });
          if (sources.length >= 6) break;
        }
      }
      if (sources.length >= 6) break;
    }
    if (sources.length >= 6) break;
  }

  return {
    json: extractJsonObject(textOut),
    sources,
  };
}

const DAILY_IDEA_PALETTE = ['#F59E0B', '#2563EB', '#10B981', '#E11D48', '#7C3AED', '#0EA5E9'];

function normalizeDailyIdeasPayload(params: {
  raw: Record<string, unknown>;
  dateKey: string;
  provider: 'gemini' | 'groq';
  fallbackUsed: boolean;
  groundedWithSearch: boolean;
  sources: DailyResearchSource[];
}): DailyIdeasResponsePayload {
  const rawIdeas = Array.isArray(params.raw['ideas']) ? params.raw['ideas'] : [];
  const normalized: DailyVideoIdeaItem[] = [];

  for (let i = 0; i < rawIdeas.length && normalized.length < 3; i++) {
    const item = rawIdeas[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const title = typeof obj['title'] === 'string' ? obj['title'].trim().slice(0, 80) : '';
    const prompt = typeof obj['prompt'] === 'string' ? obj['prompt'].trim().slice(0, 500) : '';
    if (!title || !prompt) continue;

    const accentRaw = typeof obj['accentColor'] === 'string' ? obj['accentColor'].trim() : '';
    const accentColor = /^#[0-9a-fA-F]{6}$/.test(accentRaw)
      ? accentRaw
      : DAILY_IDEA_PALETTE[normalized.length % DAILY_IDEA_PALETTE.length];

    const aspectHint: '9:16' | '16:9' = obj['aspectHint'] === '16:9' ? '16:9' : '9:16';

    normalized.push({
      id: `${params.dateKey}-${normalized.length + 1}`,
      category: ((typeof obj['category'] === 'string' && obj['category'].trim()) || 'Cubing Trend').slice(0, 26),
      title,
      hook: ((typeof obj['hook'] === 'string' && obj['hook'].trim()) || title).slice(0, 140),
      researchAngle: (
        (typeof obj['researchAngle'] === 'string' && obj['researchAngle'].trim()) ||
        'Trending Rubik’s cube topic researched for today.'
      ).slice(0, 160),
      prompt,
      suggestedPatternName:
        typeof obj['suggestedPatternName'] === 'string'
          ? obj['suggestedPatternName'].trim().slice(0, 60)
          : '',
      aspectHint,
      durationLabel: (
        (typeof obj['durationLabel'] === 'string' && obj['durationLabel'].trim()) ||
        (aspectHint === '16:9' ? '45s YouTube' : '30s Short')
      ).slice(0, 24),
      accentColor,
    });
  }

  if (normalized.length < 3) {
    throw new Error('AI returned fewer than 3 valid daily cube video ideas.');
  }

  const researchSummary = (
    (typeof params.raw['researchSummary'] === 'string' && params.raw['researchSummary'].trim()) ||
    'Researched fresh Rubik’s cube patterns, speedcubing topics, and viral tricks for today.'
  ).slice(0, 200);

  return {
    dateKey: params.dateKey,
    generatedAt: new Date().toISOString(),
    researchSummary,
    provider: params.provider,
    fallbackUsed: params.fallbackUsed,
    groundedWithSearch: params.groundedWithSearch,
    sources: params.sources,
    ideas: normalized.slice(0, 3),
  };
}

const GROQ_TEXT_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'];
const GROQ_VISION_MODELS = ['qwen/qwen3.8-27b'];

async function fetchLiveGroqModelIds(groqKey: string, wantVision: boolean): Promise<string[]> {
  try {
    const resp = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${groqKey}` },
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as { data?: Array<{ id?: string; active?: boolean }> };
    const excludedRe = /whisper|tts|guard|safeguard|prompt-guard|orpheus|playai|distil|compound/i;
    const ids = (data.data ?? [])
      .filter((m) => m && typeof m.id === 'string' && m.active !== false && !excludedRe.test(m.id))
      .map((m) => m.id as string);
    if (wantVision) {
      return ids.filter((id) => /qwen3\.8|vision|vl|muse|multimodal/i.test(id));
    }
    return ids;
  } catch {
    return [];
  }
}

async function requestGroqCompletion(params: {
  groqKey: string;
  model: string;
  systemInstruction: string;
  userContent: string | Array<Record<string, unknown>>;
}): Promise<{ ok: true; content: string } | { ok: false; status: number; errText: string }> {
  const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.groqKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: params.model,
      temperature: 0.45,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: params.systemInstruction },
        { role: 'user', content: params.userContent },
      ],
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    return { ok: false, status: resp.status, errText };
  }

  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content?.trim() ?? '';
  if (!content) {
    return { ok: false, status: 502, errText: 'Groq returned an empty response.' };
  }
  return { ok: true, content };
}

async function callGroqJson(params: {
  systemInstruction: string;
  promptText: string;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<Record<string, unknown>> {
  const groqKey = getGroqApiKey();
  if (!groqKey) {
    throw new Error('GROQ_API_KEY is not configured');
  }

  const hasImage = Boolean(params.imageBase64 && params.imageMimeType);
  const candidates = [...(hasImage ? GROQ_VISION_MODELS : GROQ_TEXT_MODELS)];

  const userContent = hasImage
    ? [
        { type: 'text', text: params.promptText },
        {
          type: 'image_url',
          image_url: { url: `data:${params.imageMimeType};base64,${params.imageBase64}` },
        },
      ]
    : params.promptText;

  const tried = new Set<string>();
  let lastError = 'Groq request failed.';

  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    if (tried.has(model)) continue;
    tried.add(model);

    const res = await requestGroqCompletion({
      groqKey,
      model,
      systemInstruction: params.systemInstruction,
      userContent,
    });

    if (res.ok) {
      return extractJsonObject(res.content);
    }

    lastError = `Groq API error (${res.status}) on ${model}: ${res.errText.slice(0, 180)}`;
    const isModelUnavailable =
      res.status === 404 ||
      /model_not_found|decommissioned|not supported|does not exist/i.test(res.errText);

    if (isModelUnavailable && i === candidates.length - 1) {
      const liveModels = await fetchLiveGroqModelIds(groqKey, hasImage);
      for (const liveId of liveModels) {
        if (!tried.has(liveId)) candidates.push(liveId);
      }
    } else if (!isModelUnavailable && res.status >= 400 && res.status < 500 && res.status !== 429) {
      break;
    }
  }

  throw new Error(lastError);
}

async function runAiJsonWithFallback(params: {
  systemInstruction: string;
  promptText: string;
  imageBase64?: string;
  imageMimeType?: string;
  schema: Record<string, unknown>;
}): Promise<{
  json: Record<string, unknown>;
  provider: 'gemini' | 'groq';
  fallbackUsed: boolean;
  fallbackReason?: string;
}> {
  const hasGemini = Boolean(getGeminiApiKey());
  const hasGroq = Boolean(getGroqApiKey());

  if (!hasGemini && !hasGroq) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }

  let geminiErrMsg = '';
  if (hasGemini) {
    try {
      const json = await callGeminiJson(params);
      return { json, provider: 'gemini', fallbackUsed: false };
    } catch (err) {
      geminiErrMsg = err instanceof Error ? err.message : 'Gemini request failed';
      if (!hasGroq) {
        throw new Error(geminiErrMsg);
      }
    }
  } else {
    geminiErrMsg = 'GEMINI_API_KEY is not configured; used Groq.';
  }

  try {
    const json = await callGroqJson(params);
    return {
      json,
      provider: 'groq',
      fallbackUsed: true,
      fallbackReason: geminiErrMsg.slice(0, 160),
    };
  } catch (groqErr) {
    const groqMsg = groqErr instanceof Error ? groqErr.message : 'Groq request failed';
    throw new Error(
      hasGemini
        ? `Gemini failed (${geminiErrMsg.slice(0, 120)}) and Groq fallback failed (${groqMsg.slice(0, 120)}).`
        : groqMsg
    );
  }
}

function getProviderClientStatus(provider: SocialProvider): { configured: boolean; missingKeys: string[] } {
  if (provider === 'youtube') {
    const missing: string[] = [];
    if (!process.env['YOUTUBE_CLIENT_ID']?.trim()) missing.push('YOUTUBE_CLIENT_ID');
    if (!process.env['YOUTUBE_CLIENT_SECRET']?.trim()) missing.push('YOUTUBE_CLIENT_SECRET');
    return { configured: missing.length === 0, missingKeys: missing };
  }
  const missing: string[] = [];
  if (!process.env['META_APP_ID']?.trim()) missing.push('META_APP_ID');
  if (!process.env['META_APP_SECRET']?.trim()) missing.push('META_APP_SECRET');
  return { configured: missing.length === 0, missingKeys: missing };
}

function decodeBase64Payload(raw: string): Buffer {
  const commaIdx = raw.indexOf(',');
  const cleaned = commaIdx >= 0 && raw.startsWith('data:') ? raw.slice(commaIdx + 1) : raw;
  return Buffer.from(cleaned, 'base64');
}

const app = express();
app.set('trust proxy', 1);
app.use(cookieParser());

// Keep default body limit tight for standard & AI image routes
const standardJson = express.json({ limit: '10mb' });
const publishJson = express.json({ limit: '65mb' });

app.use((req, res, next) => {
  if (req.path.startsWith('/api/publish/')) {
    publishJson(req, res, next);
  } else {
    standardJson(req, res, next);
  }
});

const ALLOWED_CROSS_ORIGIN_AI_ORIGINS = new Set([
  'https://appassets.androidplatform.net',
  'https://cuberush.wuaze.com',
  'http://cuberush.wuaze.com',
]);

// Allow Android APK WebView & hosted static CubeRush web bundle on Bearer-auth /api/ai routes
app.use('/api/ai', (req, res, next) => {
  const origin = req.headers.origin;
  if (
    typeof origin === 'string' &&
    (ALLOWED_CROSS_ORIGIN_AI_ORIGINS.has(origin) || isAllowedRequestOrigin(origin))
  ) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

// ---- AI Director Routes (Admin Only) ----
app.post('/api/ai/daily-ideas', requireAdmin, async (req: AuthedRequest, res: Response) => {
  const rawDate = typeof req.body?.dateKey === 'string' ? req.body.dateKey.trim() : '';
  const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : new Date().toISOString().slice(0, 10);
  const forceRefresh = Boolean(req.body?.forceRefresh);
  const excludeTitles = Array.isArray(req.body?.excludeTitles)
    ? req.body.excludeTitles
        .filter((x: unknown): x is string => typeof x === 'string')
        .map((x: string) => x.trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 12)
    : [];

  const cached = dailyIdeasCache.get(dateKey);
  if (!forceRefresh && cached) {
    res.json({ cached: true, ...cached });
    return;
  }

  const availablePatterns = Array.isArray(req.body?.patternNames)
    ? req.body.patternNames
        .filter((x: unknown): x is string => typeof x === 'string')
        .map((x: string) => x.trim().slice(0, 48))
        .filter(Boolean)
        .slice(0, 40)
    : [];

  const systemInstruction = `You are a senior Rubik's Cube & Speedcubing Content Researcher for CubeRush AI Video Studio.
Every day you research the cubing community (speedcubing world records, WCA events, classic 3x3 cube art patterns, F2L/OLL/PLL tricks, finger-trick hacks, cubing optical illusions, parity & cube math secrets, blindfolded cubing, smart cubes, hardware trends) and pitch EXACTLY 3 distinct, high-retention video ideas for today.
Your output MUST cover 3 DIFFERENT sub-fields of cubing (for example: #1 Pattern Art or Visual Illusion, #2 Speedcubing / Record / Hardware / Algorithm Science, #3 Trick, Hack, Challenge, or Beginner Brain-Teaser).
Respond ONLY with a valid JSON object (no markdown commentary) with:
{
  "researchSummary": "1 concise sentence summarizing today's researched cube trends",
  "ideas": [
    {
      "category": "2-word niche tag like Pattern Art / WCA Record / Speed Hack / Illusion / Finger Tricks / Cube Math",
      "title": "Punchy 5-9 word video title",
      "hook": "Compelling 1-sentence opening hook viewers can't scroll past",
      "researchAngle": "1 brief sentence explaining the real cubing insight or trend behind this idea",
      "prompt": "Ready-to-use creative brief (2-3 sentences) for our 3D Rubik's Cube AI Video Director specifying the visual cube story, move/pattern vibe, and pacing",
      "suggestedPatternName": "Exact pattern name from provided list if a specific classic 3x3 pattern fits best, or empty string",
      "aspectHint": "9:16" or "16:9",
      "durationLabel": "e.g. 28s Reel or 45s Short or 60s HD",
      "accentColor": "#F59E0B" (or another vivid 6-digit hex like "#2563EB", "#10B981", "#E11D48", "#7C3AED")
    }
  ]
}
CRITICAL: "ideas" MUST contain EXACTLY 3 distinct objects.`;

  const promptText = [
    `Date for today's daily research batch: ${dateKey}.`,
    'Research current and timeless high-performing Rubik’s cube topics, viral speedcubing concepts, world records, optical illusions, and cube algorithm tricks.',
    availablePatterns.length > 0
      ? `Built-in 3D pattern library names you may optionally pair with a video idea when relevant: ${availablePatterns.join(', ')}.`
      : '',
    excludeTitles.length > 0
      ? `Do NOT repeat or closely paraphrase these previously shown titles: ${excludeTitles.join(' | ')}.`
      : '',
    'Produce EXACTLY 3 diverse, engaging cube video ideas for today as strictly valid JSON.',
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    let finalPayload: DailyIdeasResponsePayload | null = null;

    if (getGeminiApiKey()) {
      try {
        const searchResult = await callGeminiSearchResearchJson({
          systemInstruction,
          promptText,
        });
        finalPayload = normalizeDailyIdeasPayload({
          raw: searchResult.json,
          dateKey,
          provider: 'gemini',
          fallbackUsed: false,
          groundedWithSearch: true,
          sources: searchResult.sources,
        });
      } catch {
        // Fall through cleanly to structured Gemini/Groq fallback
      }
    }

    if (!finalPayload) {
      const fallbackResult = await runAiJsonWithFallback({
        systemInstruction,
        promptText,
        schema: DAILY_IDEAS_SCHEMA,
      });
      finalPayload = normalizeDailyIdeasPayload({
        raw: fallbackResult.json,
        dateKey,
        provider: fallbackResult.provider,
        fallbackUsed: fallbackResult.fallbackUsed,
        groundedWithSearch: false,
        sources: [],
      });
    }

    // Prune old cache days (keep max 14 days)
    while (dailyIdeasCache.size >= 14) {
      const oldestKey = dailyIdeasCache.keys().next().value;
      if (!oldestKey) break;
      dailyIdeasCache.delete(oldestKey);
    }
    dailyIdeasCache.set(dateKey, finalPayload);

    res.json({ cached: false, ...finalPayload });
  } catch (err) {
    res.status(502).json({
      error:
        err instanceof Error
          ? err.message
          : 'Could not complete today’s AI cube research right now.',
    });
  }
});

app.post('/api/ai/plan-video', requireAdmin, async (req: AuthedRequest, res: Response) => {
  const idea = typeof req.body?.idea === 'string' ? req.body.idea.trim().slice(0, 1200) : '';
  const imageBase64Raw =
    typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
  const imageMimeType =
    typeof req.body?.imageMimeType === 'string' ? req.body.imageMimeType.trim().toLowerCase() : '';

  const rawSel =
    req.body?.selectedPattern && typeof req.body.selectedPattern === 'object'
      ? (req.body.selectedPattern as Record<string, unknown>)
      : null;
  const selName = typeof rawSel?.['name'] === 'string' ? rawSel['name'].trim().slice(0, 80) : '';
  const selCategory =
    typeof rawSel?.['category'] === 'string' ? rawSel['category'].trim().slice(0, 50) : '';
  const selDesc =
    typeof rawSel?.['description'] === 'string' ? rawSel['description'].trim().slice(0, 300) : '';
  const selAlgRaw = typeof rawSel?.['alg'] === 'string' ? rawSel['alg'].trim().slice(0, 400) : '';
  const hasSelectedPattern = Boolean(selName);
  const forcedPatternMoves = selAlgRaw ? sanitizeMoves(selAlgRaw, 60) : undefined;

  if (!idea && !imageBase64Raw && !hasSelectedPattern) {
    res.status(400).json({
      error: 'Please paste a content idea, upload a pattern image, or select a pattern.',
    });
    return;
  }

  let cleanBase64: string | undefined;
  let validMime: string | undefined;
  if (imageBase64Raw) {
    const allowedMimes = new Set(['image/png', 'image/jpeg', 'image/webp']);
    if (!allowedMimes.has(imageMimeType)) {
      res.status(400).json({ error: 'Image must be PNG, JPEG, or WebP.' });
      return;
    }
    const stripped = imageBase64Raw.includes(',')
      ? imageBase64Raw.slice(imageBase64Raw.indexOf(',') + 1)
      : imageBase64Raw;
    if (stripped.length > 7_500_000) {
      res.status(400).json({ error: 'Image is too large. Please upload an image under 5 MB.' });
      return;
    }
    cleanBase64 = stripped;
    validMime = imageMimeType;
  }

  const systemInstruction = `You are the CubeRush 3D Rubik's Cube AI Video Director.
You produce short, engaging, visually exciting 3x3 Rubik's cube videos for YouTube, Facebook, and Instagram.
ALWAYS respond with strictly valid JSON matching the requested schema.
For "moves", output an array of 6 to 20 legal WCA 3x3 Rubik's cube moves ONLY from: R, R', R2, L, L', L2, U, U', U2, D, D', D2, F, F', F2, B, B', B2, M, M', M2, E, E', E2, S, S', S2, x, y, z.
Well-known classic patterns you can use when relevant:
- Checkerboard: ["R2","L2","U2","D2","F2","B2"]
- Superflip: ["U","R2","F","B","R","B2","R","U2","L","B2","R","U'","D'","R2","F","R'","L","B2","U2","F2"]
- Dot / Flower: ["M","E","M'","E'"]
- Cube in a Cube: ["F","L","F","U'","R","U","F2","L2","U'","L'","B","D'","B'","L2","U"]
- Cross / Plus-Minus: ["U2","R2","L2","U2","R2","L2"]
- Anaconda: ["L","U","B'","U'","R","L'","B","R'","F","B'","D","R","D'","F'"]
- Vertical Stripes: ["F","U","F","R","L2","B","D'","R","D2","L","D'","B","R2","L","F","U","F"]
- Six T's: ["F2","R2","U2","F'","B","D2","L2","F","B"]
If the user uploads an image of a cube pattern, identify it closely and pick the cleanest 3x3 algorithm that showcases it.
If the user explicitly selects a library pattern with a verified algorithm, write the title, hook, badge, subtitle, accentColor, and platform copy specifically for that exact pattern and keep its exact moves.
Make platform copy distinct and tailored:
- YouTube: searchable SEO title, structured description with algorithm + chapters/CTA, 8-12 keyword tags (no #).
- Facebook: punchy conversational title, engaging story description encouraging shares/comments, 5-8 hashtags (with #).
- Instagram: hook-first Reels caption with line breaks + algorithm line + save/follow CTA, 10-14 targeted hashtags (with #).
Use "accentColor" as a 6-digit hex color (e.g. "#F59E0B", "#2563EB", "#EF4444", "#10B981") matching the pattern mood.`;

  const promptText = [
    idea
      ? `Content idea from admin:\n${idea}`
      : hasSelectedPattern
      ? `Create an engaging viral 3D Rubik's cube showcase video for the "${selName}" pattern.`
      : 'Create an engaging viral 3D Rubik’s cube showcase video based on the attached pattern image.',
    hasSelectedPattern
      ? `Selected library pattern:\n- Name: ${selName}${selCategory ? `\n- Category: ${selCategory}` : ''}${selDesc ? `\n- Description: ${selDesc}` : ''}${
          selAlgRaw
            ? `\n- Verified algorithm (use these exact moves): ${forcedPatternMoves!.join(' ')}`
            : '\n- Type: 3D display showcase preset (cube starts showing the finished design and rotates smoothly to reveal it)'
        }`
      : '',
    cleanBase64
      ? 'A reference pattern image is attached — analyze it carefully and craft the video around it.'
      : '',
    'Return ONLY JSON matching the schema.',
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const result = await runAiJsonWithFallback({
      systemInstruction,
      promptText,
      imageBase64: cleanBase64,
      imageMimeType: validMime,
      schema: VIDEO_PLAN_SCHEMA,
    });
    const plan = normalizeVideoPlan(result.json, forcedPatternMoves);
    res.json({
      provider: result.provider,
      fallbackUsed: result.fallbackUsed,
      fallbackReason: result.fallbackReason,
      plan,
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to generate AI video plan right now.',
    });
  }
});

app.post('/api/ai/generate-metadata', requireAdmin, async (req: AuthedRequest, res: Response) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : 'CubeRush 3D Showcase';
  const algString = typeof req.body?.algString === 'string' ? req.body.algString.trim().slice(0, 300) : '';
  const idea = typeof req.body?.idea === 'string' ? req.body.idea.trim().slice(0, 800) : '';

  const systemInstruction = `You write high-retention social media metadata for CubeRush 3D Rubik's Cube videos.
Return strictly valid JSON with separate optimized copy for YouTube (title, description, tags[] without #), Facebook (title, description, hashtags[] with #), and Instagram (caption, hashtags[] with #).`;

  const promptText = `Video title: ${title}\nAlgorithm performed: ${algString}\nExtra context: ${idea || 'Clean 3D animated cube studio video with intro and outro.'}\nGenerate fresh, distinct platform copy for YouTube, Facebook, and Instagram.`;

  try {
    const result = await runAiJsonWithFallback({
      systemInstruction,
      promptText,
      schema: METADATA_SCHEMA,
    });
    res.json({
      provider: result.provider,
      fallbackUsed: result.fallbackUsed,
      metadata: normalizeMetadata(result.json, title, algString),
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to regenerate metadata.',
    });
  }
});

// ---- Ephemeral Media Endpoint for Instagram Graph API Reels Fetch ----
app.get('/api/media/:token', (req: Request, res: Response) => {
  const token = String(req.params['token'] || '');
  const entry = readTempMedia(token);
  if (!entry) {
    res.status(404).send('Not found');
    return;
  }
  res.setHeader('Content-Type', entry.mimeType);
  res.setHeader('Content-Length', String(entry.buffer.length));
  res.setHeader('Cache-Control', 'no-store');
  res.send(entry.buffer);
});

// ---- OAuth 2.0 Connection Routes (Admin Only) ----
app.get('/api/oauth/status', requireAdmin, (req: AuthedRequest, res: Response) => {
  const ownerUid = req.adminUser!.uid;
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const providers: SocialProvider[] = ['youtube', 'facebook', 'instagram'];

  const status: Record<
    SocialProvider,
    {
      configured: boolean;
      missingKeys: string[];
      connected: boolean;
      accountName?: string;
      detail?: string;
      avatarUrl?: string;
      callbackUrl: string;
      pages?: Array<{ pageId: string; pageName: string; igUserId?: string; igUsername?: string }>;
      selectedPageId?: string;
      selectedIgUserId?: string;
    }
  > = {} as never;

  for (const p of providers) {
    const cfg = getProviderClientStatus(p);
    const cred = getProviderCredential(sid, ownerUid, p);
    status[p] = {
      configured: cfg.configured,
      missingKeys: cfg.missingKeys,
      connected: Boolean(cred),
      accountName: cred?.accountName,
      detail: cred?.detail,
      avatarUrl: cred?.avatarUrl,
      callbackUrl: getRedirectUri(p),
      pages: cred?.pages?.map((pg) => ({
        pageId: pg.pageId,
        pageName: pg.pageName,
        igUserId: pg.igUserId,
        igUsername: pg.igUsername,
      })),
      selectedPageId: cred?.selectedPageId,
      selectedIgUserId: cred?.selectedIgUserId,
    };
  }

  res.json({ appUrl: getAppUrl(), providers: status });
});

app.get('/api/oauth/:provider/url', requireAdmin, (req: AuthedRequest, res: Response) => {
  const providerParam = String(req.params['provider'] || '').toLowerCase();
  if (!isSocialProvider(providerParam)) {
    res.status(400).json({ error: 'Unknown platform provider.' });
    return;
  }

  const cfg = getProviderClientStatus(providerParam);
  if (!cfg.configured) {
    res.status(500).json({
      error: `Missing ${cfg.missingKeys.join(', ')} in Settings > Secrets.`,
    });
    return;
  }

  const { state, nonce } = createOAuthState(providerParam, req.adminUser!.uid);
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const redirectUri = getRedirectUri(providerParam);

  if (providerParam === 'youtube') {
    const params = new URLSearchParams({
      client_id: process.env['YOUTUBE_CLIENT_ID']!.trim(),
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: YOUTUBE_SCOPES,
      access_type: 'offline',
      prompt: 'consent',
      state,
    });
    res.json({ url: `${YOUTUBE_AUTHORIZE_URL}?${params.toString()}` });
    return;
  }

  const scope = providerParam === 'facebook' ? FACEBOOK_SCOPES : INSTAGRAM_SCOPES;
  const params = new URLSearchParams({
    client_id: process.env['META_APP_ID']!.trim(),
    redirect_uri: redirectUri,
    response_type: 'code',
    scope,
    state,
  });
  res.json({ url: `${META_AUTHORIZE_URL}?${params.toString()}` });
});

async function handleOAuthCallback(req: Request, res: Response): Promise<void> {
  const providerParam = String(req.params['provider'] || '').toLowerCase();
  if (!isSocialProvider(providerParam)) {
    res.status(400).type('html').send(renderOAuthCallbackHtml('youtube', false, 'Invalid provider'));
    return;
  }

  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  const stateEntry = consumeOAuthState(state, stateNonce, providerParam);
  if (error || !code || !stateEntry) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(providerParam, false, error || 'Invalid or expired OAuth state'));
    return;
  }

  const existingSid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const redirectUri = getRedirectUri(providerParam);

  try {
    if (providerParam === 'youtube') {
      const tokenResp = await fetch(YOUTUBE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: process.env['YOUTUBE_CLIENT_ID'] || '',
          client_secret: process.env['YOUTUBE_CLIENT_SECRET'] || '',
          code,
          redirect_uri: redirectUri,
        }),
      });
      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        error_description?: string;
        error?: string;
      };
      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || tokenData.error || 'YouTube token exchange failed');
      }

      let channelName = 'YouTube Channel';
      let channelId: string | undefined;
      let avatarUrl: string | undefined;
      let detail = 'Ready for video uploads';

      try {
        const chResp = await fetch(
          'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
          { headers: { Authorization: `Bearer ${tokenData.access_token}` } }
        );
        if (chResp.ok) {
          const chData = (await chResp.json()) as {
            items?: Array<{
              id?: string;
              snippet?: { title?: string; customUrl?: string; thumbnails?: { default?: { url?: string } } };
            }>;
          };
          const first = chData.items?.[0];
          if (first) {
            channelId = first.id;
            channelName = first.snippet?.title || channelName;
            detail = first.snippet?.customUrl || detail;
            avatarUrl = first.snippet?.thumbnails?.default?.url;
          }
        }
      } catch {
        // Non-fatal profile lookup failure
      }

      const sid = saveProviderCredential(existingSid, stateEntry.ownerUid, {
        provider: 'youtube',
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        expiresAt: tokenData.expires_in ? Date.now() + tokenData.expires_in * 1000 : undefined,
        accountName: channelName,
        accountId: channelId,
        detail,
        avatarUrl,
        connectedAt: Date.now(),
      });

      res.cookie(SESSION_COOKIE_NAME, sid, {
        ...BASE_COOKIE_OPTIONS,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      res.type('html').send(renderOAuthCallbackHtml('youtube', true));
      return;
    }

    // Facebook or Instagram via Meta OAuth
    const tokenParams = new URLSearchParams({
      client_id: process.env['META_APP_ID'] || '',
      client_secret: process.env['META_APP_SECRET'] || '',
      redirect_uri: redirectUri,
      code,
    });
    const tokenResp = await fetch(`${META_TOKEN_URL}?${tokenParams.toString()}`);
    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      expires_in?: number;
      error?: { message?: string };
    };
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error?.message || 'Meta token exchange failed');
    }

    let userToken = tokenData.access_token;
    // Upgrade to long-lived user token when available
    try {
      const llParams = new URLSearchParams({
        grant_type: 'fb_exchange_token',
        client_id: process.env['META_APP_ID'] || '',
        client_secret: process.env['META_APP_SECRET'] || '',
        fb_exchange_token: userToken,
      });
      const llResp = await fetch(`${META_TOKEN_URL}?${llParams.toString()}`);
      if (llResp.ok) {
        const llData = (await llResp.json()) as { access_token?: string };
        if (llData.access_token) userToken = llData.access_token;
      }
    } catch {
      // Keep short-lived token
    }

    const pagesResp = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&access_token=${encodeURIComponent(userToken)}`
    );
    const pagesData = (await pagesResp.json()) as {
      data?: Array<{
        id: string;
        name: string;
        access_token: string;
        instagram_business_account?: { id: string; username?: string };
      }>;
    };

    const pages: MetaPageOption[] = (pagesData.data ?? []).map((pg) => ({
      pageId: pg.id,
      pageName: pg.name,
      pageAccessToken: pg.access_token,
      igUserId: pg.instagram_business_account?.id,
      igUsername: pg.instagram_business_account?.username,
    }));

    const selectedPage =
      providerParam === 'instagram'
        ? pages.find((p) => Boolean(p.igUserId)) ?? pages[0]
        : pages[0];

    const accountName =
      providerParam === 'instagram'
        ? selectedPage?.igUsername
          ? `@${selectedPage.igUsername}`
          : selectedPage?.pageName || 'Instagram Account'
        : selectedPage?.pageName || 'Facebook Account';

    const detail =
      providerParam === 'instagram'
        ? selectedPage?.igUserId
          ? `Linked via ${selectedPage.pageName}`
          : 'No linked Instagram Business Account found on your Pages yet.'
        : selectedPage
        ? `${pages.length} Page${pages.length === 1 ? '' : 's'} connected`
        : 'No Facebook Pages found on this account yet.';

    const sid = saveProviderCredential(existingSid, stateEntry.ownerUid, {
      provider: providerParam,
      accessToken: userToken,
      expiresAt: tokenData.expires_in ? Date.now() + tokenData.expires_in * 1000 : undefined,
      accountName,
      accountId: providerParam === 'instagram' ? selectedPage?.igUserId : selectedPage?.pageId,
      detail,
      pages,
      selectedPageId: selectedPage?.pageId,
      selectedIgUserId: selectedPage?.igUserId,
      connectedAt: Date.now(),
    });

    res.cookie(SESSION_COOKIE_NAME, sid, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(providerParam, true));
  } catch (err) {
    console.error('OAuth callback error:', err);
    // Avoid 502/503/504 (intercepted by AI Studio proxy warmup.html)
    res
      .status(500)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          providerParam,
          false,
          err instanceof Error ? err.message : 'Token exchange failed'
        )
      );
  }
}

app.get(['/auth/callback/:provider', '/auth/callback/:provider/'], handleOAuthCallback);

app.post('/api/oauth/:provider/select-target', requireAdmin, (req: AuthedRequest, res: Response) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const providerParam = String(req.params['provider'] || '').toLowerCase();
  if (providerParam !== 'facebook' && providerParam !== 'instagram') {
    res.status(400).json({ error: 'Target selection is for Facebook or Instagram only.' });
    return;
  }
  const pageId = typeof req.body?.pageId === 'string' ? req.body.pageId.trim() : '';
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const cred = getProviderCredential(sid, req.adminUser!.uid, providerParam);
  if (!cred || !cred.pages) {
    res.status(404).json({ error: 'Account not connected.' });
    return;
  }
  const chosen = cred.pages.find((pg) => pg.pageId === pageId);
  if (!chosen) {
    res.status(400).json({ error: 'Selected Page was not found.' });
    return;
  }
  cred.selectedPageId = chosen.pageId;
  cred.selectedIgUserId = chosen.igUserId;
  if (providerParam === 'instagram') {
    cred.accountName = chosen.igUsername ? `@${chosen.igUsername}` : chosen.pageName;
    cred.accountId = chosen.igUserId;
    cred.detail = chosen.igUserId
      ? `Linked via ${chosen.pageName}`
      : 'This Page has no Instagram Business Account linked.';
  } else {
    cred.accountName = chosen.pageName;
    cred.accountId = chosen.pageId;
  }
  res.json({ ok: true, accountName: cred.accountName, detail: cred.detail });
});

app.post('/api/oauth/:provider/disconnect', requireAdmin, (req: AuthedRequest, res: Response) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const providerParam = String(req.params['provider'] || '').toLowerCase();
  if (!isSocialProvider(providerParam)) {
    res.status(400).json({ error: 'Unknown platform provider.' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteProviderCredential(sid, req.adminUser!.uid, providerParam);
  res.json({ ok: true });
});

// ---- Social Publishing Routes (Admin Only) ----
app.post('/api/publish/:provider', requireAdmin, async (req: AuthedRequest, res: Response) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const providerParam = String(req.params['provider'] || '').toLowerCase();
  if (!isSocialProvider(providerParam)) {
    res.status(400).json({ error: 'Unknown platform provider.' });
    return;
  }

  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const headerYtToken =
    providerParam === 'youtube' && typeof req.headers['x-youtube-access-token'] === 'string'
      ? req.headers['x-youtube-access-token'].trim()
      : '';
  const cred = getProviderCredential(sid, req.adminUser!.uid, providerParam);
  const youtubeToken = headerYtToken || (providerParam === 'youtube' ? cred?.accessToken ?? '' : '');

  if (providerParam === 'youtube' ? !youtubeToken : !cred) {
    res.status(401).json({
      error: `${providerParam} is not connected yet. Open the Connections tab to link your account.`,
    });
    return;
  }

  const videoBase64 = typeof req.body?.videoBase64 === 'string' ? req.body.videoBase64 : '';
  const videoMimeType =
    typeof req.body?.videoMimeType === 'string' && req.body.videoMimeType.startsWith('video/')
      ? req.body.videoMimeType
      : 'video/webm';
  const thumbnailBase64 =
    typeof req.body?.thumbnailBase64 === 'string' ? req.body.thumbnailBase64 : '';

  if (!videoBase64) {
    res.status(400).json({ error: 'Recorded video data is missing.' });
    return;
  }

  const videoBuffer = decodeBase64Payload(videoBase64);
  if (videoBuffer.length === 0) {
    res.status(400).json({ error: 'Video file appears to be empty.' });
    return;
  }

  try {
    if (providerParam === 'youtube') {
      const title =
        (typeof req.body?.title === 'string' && req.body.title.trim().slice(0, 100)) ||
        'CubeRush 3D Showcase';
      const description =
        typeof req.body?.description === 'string' ? req.body.description.slice(0, 4900) : '';
      const tags = normalizeTagList(req.body?.tags, false);
      const privacyRaw = typeof req.body?.privacyStatus === 'string' ? req.body.privacyStatus : 'unlisted';
      const privacyStatus =
        privacyRaw === 'public' || privacyRaw === 'private' ? privacyRaw : 'unlisted';

      // Step 1: Initialize YouTube Data API v3 resumable upload
      const initResp = await fetch(
        'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${youtubeToken}`,
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Upload-Content-Length': String(videoBuffer.length),
            'X-Upload-Content-Type': videoMimeType,
          },
          body: JSON.stringify({
            snippet: { title, description, tags, categoryId: '20' },
            status: { privacyStatus, selfDeclaredMadeForKids: false },
          }),
        }
      );

      if (!initResp.ok) {
        const errText = await initResp.text().catch(() => '');
        throw new Error(`YouTube rejected upload init (${initResp.status}): ${errText.slice(0, 180)}`);
      }
      const uploadLocation = initResp.headers.get('location');
      if (!uploadLocation) {
        throw new Error('YouTube did not return an upload URL.');
      }

      // Step 2: Upload video bytes
      const putResp = await fetch(uploadLocation, {
        method: 'PUT',
        headers: {
          'Content-Type': videoMimeType,
          'Content-Length': String(videoBuffer.length),
        },
        body: new Uint8Array(videoBuffer),
      });
      const putData = (await putResp.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string };
      };
      if (!putResp.ok || !putData.id) {
        throw new Error(putData.error?.message || `YouTube upload failed (${putResp.status})`);
      }

      // Step 3: Optionally attach custom thumbnail
      if (thumbnailBase64) {
        try {
          const thumbBuf = decodeBase64Payload(thumbnailBase64);
          if (thumbBuf.length > 0 && thumbBuf.length <= 2 * 1024 * 1024) {
            await fetch(
              `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(putData.id)}`,
              {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${youtubeToken}`,
                  'Content-Type': 'image/png',
                },
                body: new Uint8Array(thumbBuf),
              }
            );
          }
        } catch {
          // Non-fatal if channel lacks custom thumbnail permission
        }
      }

      res.json({
        ok: true,
        provider: 'youtube',
        id: putData.id,
        url: `https://youtu.be/${putData.id}`,
      });
      return;
    }

    if (!cred) {
      res.status(401).json({
        error: `${providerParam} is not connected yet. Open the Connections tab to link your account.`,
      });
      return;
    }

    if (providerParam === 'facebook') {
      const selectedPage = cred.pages?.find((p) => p.pageId === cred.selectedPageId) ?? cred.pages?.[0];
      if (!selectedPage) {
        throw new Error('No Facebook Page is linked to this account.');
      }
      const title =
        (typeof req.body?.title === 'string' && req.body.title.trim().slice(0, 100)) ||
        'CubeRush 3D Showcase';
      const description = typeof req.body?.description === 'string' ? req.body.description : '';
      const hashtags = normalizeTagList(req.body?.hashtags, true);
      const fullDescription = [description, hashtags.join(' ')].filter(Boolean).join('\n\n').slice(0, 2200);

      const form = new FormData();
      form.append('title', title);
      form.append('description', fullDescription);
      form.append('access_token', selectedPage.pageAccessToken);
      const ext = videoMimeType.includes('mp4') ? 'mp4' : 'webm';
      form.append('source', new Blob([new Uint8Array(videoBuffer)], { type: videoMimeType }), `cuberush.${ext}`);

      const fbResp = await fetch(
        `https://graph-video.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(selectedPage.pageId)}/videos`,
        { method: 'POST', body: form }
      );
      const fbData = (await fbResp.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string };
      };
      if (!fbResp.ok || !fbData.id) {
        throw new Error(fbData.error?.message || `Facebook upload failed (${fbResp.status})`);
      }
      res.json({
        ok: true,
        provider: 'facebook',
        id: fbData.id,
        url: `https://www.facebook.com/${selectedPage.pageId}/videos/${fbData.id}`,
      });
      return;
    }

    // Instagram Graph API Reels publish via ephemeral public media URL
    const selectedPage =
      cred.pages?.find((p) => p.pageId === cred.selectedPageId && p.igUserId) ??
      cred.pages?.find((p) => Boolean(p.igUserId));
    if (!selectedPage || !selectedPage.igUserId) {
      throw new Error('No Instagram Business Account is linked to your connected Facebook Page.');
    }

    const caption = typeof req.body?.caption === 'string' ? req.body.caption : '';
    const hashtags = normalizeTagList(req.body?.hashtags, true);
    const fullCaption = [caption, hashtags.join(' ')].filter(Boolean).join('\n\n').slice(0, 2200);

    const mediaToken = storeTempMedia(videoBuffer, videoMimeType.includes('mp4') ? 'video/mp4' : videoMimeType);
    const mediaUrl = `${getAppUrl()}/api/media/${mediaToken}`;

    try {
      const containerResp = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(selectedPage.igUserId)}/media`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            media_type: 'REELS',
            video_url: mediaUrl,
            caption: fullCaption,
            share_to_feed: 'true',
            access_token: selectedPage.pageAccessToken,
          }),
        }
      );
      const containerData = (await containerResp.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string };
      };
      if (!containerResp.ok || !containerData.id) {
        throw new Error(
          containerData.error?.message ||
            'Instagram could not fetch this video. Instagram Reels requires MP4 (H.264) on a publicly reachable URL.'
        );
      }

      // Poll container readiness briefly (up to ~35s)
      let ready = false;
      for (let attempt = 0; attempt < 12; attempt++) {
        await new Promise((r) => setTimeout(r, 2800));
        const stResp = await fetch(
          `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(containerData.id)}?fields=status_code&access_token=${encodeURIComponent(selectedPage.pageAccessToken)}`
        );
        const stData = (await stResp.json().catch(() => ({}))) as { status_code?: string };
        if (stData.status_code === 'FINISHED') {
          ready = true;
          break;
        }
        if (stData.status_code === 'ERROR') {
          throw new Error('Instagram rejected the video format while processing. Try downloading MP4/WebM and uploading manually.');
        }
      }

      if (!ready) {
        throw new Error('Instagram is still processing your Reel. Please check your Instagram drafts in a moment.');
      }

      const publishResp = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(selectedPage.igUserId)}/media_publish`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            creation_id: containerData.id,
            access_token: selectedPage.pageAccessToken,
          }),
        }
      );
      const publishData = (await publishResp.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string };
      };
      if (!publishResp.ok || !publishData.id) {
        throw new Error(publishData.error?.message || 'Instagram publish failed.');
      }

      res.json({
        ok: true,
        provider: 'instagram',
        id: publishData.id,
        url: selectedPage.igUsername
          ? `https://www.instagram.com/${selectedPage.igUsername}/`
          : 'https://www.instagram.com/',
      });
    } finally {
      deleteTempMedia(mediaToken);
    }
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : `Failed to publish to ${providerParam}.`,
    });
  }
});

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  const legalDir = process.env['NODE_ENV'] === 'production' ? path.resolve('dist') : path.resolve('public');

  app.get(['/privacy-policy', '/privacy-policy.html', '/privacy'], (_req, res) => {
    res.sendFile(path.join(legalDir, 'privacy-policy.html'));
  });
  app.get(['/terms-of-service', '/terms-of-service.html', '/terms'], (_req, res) => {
    res.sendFile(path.join(legalDir, 'terms-of-service.html'));
  });

  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
  app.listen(port, '0.0.0.0', () => {
    console.log(`CubeRush server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
