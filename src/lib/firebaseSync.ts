import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Query,
  type QuerySnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import type { AlgCase, SolveRecord } from '../cube/types';
import { parseAlgorithm } from '../cube/notation';
import { BEGINNER_GUIDE_STEPS, type GuideStep } from '../data/beginnerGuide';
import { FINGER_TRICK_LESSONS, type FingerTrickLesson } from '../data/fingerTricks';
import { OLL_CASES } from '../data/ollCases';
import { CUBE_PATTERNS, type CubePattern } from '../data/patterns';
import { PLL_CASES } from '../data/pllCases';
import {
  auth,
  CATALOG_VERSION,
  db,
  handleFirestoreError,
  isOfflineError,
  logFirestoreError,
  OperationType,
} from './firebase';
import type { UserPrefs } from './storage';

const ID_RE = /^[a-zA-Z0-9_\-]+$/;
export const CATEGORY_NAME_RE = /^[a-zA-Z0-9 &\-]+$/;
const VALID_COLOR_SET = new Set(['W', 'Y', 'G', 'B', 'R', 'O']);

export function isValidCategoryName(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.length >= 1 && trimmed.length <= 40 && CATEGORY_NAME_RE.test(trimmed);
}

export function slugifyCategoryId(raw: string): string {
  const base = raw
    .trim()
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 54);
  return base ? `cat-${base}` : `cat-${Date.now().toString(36)}`;
}

export function slugifyPatternId(raw: string): string {
  const base = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = Date.now().toString(36).slice(-5);
  return base ? `custom-${base}-${suffix}` : `custom-${Date.now().toString(36)}`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function safeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 100);
  return ID_RE.test(cleaned) ? cleaned : `item-${Date.now()}`;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}

export interface PatternCategoryDoc {
  id: string;
  name: string;
  order: number;
  createdBy: string;
}

export interface CatalogMeta {
  version: number;
  patternCount: number;
  algorithmCount: number;
  fingerTrickCount: number;
  guideStepCount: number;
  updatedBy: string;
  updatedAtMs?: number;
}

export interface CatalogSnapshot {
  patterns?: CubePattern[];
  hasLegacyDbPatterns?: boolean;
  categories?: PatternCategoryDoc[];
  algorithms?: AlgCase[];
  fingerTricks?: FingerTrickLesson[];
  guideSteps?: GuideStep[];
  meta?: CatalogMeta | null;
}

export interface LocalCatalogCache {
  catalogVersion: number;
  meta: CatalogMeta | null;
  patterns: CubePattern[];
  categories: PatternCategoryDoc[];
  algorithms: AlgCase[];
  fingerTricks: FingerTrickLesson[];
  guideSteps: GuideStep[];
  cachedAtMs: number;
}

const CATALOG_CACHE_KEY = 'cuberush_catalog_cache_v1';

export function loadLocalCatalogCache(): LocalCatalogCache {
  const defaultAlgs: AlgCase[] = [...OLL_CASES, ...PLL_CASES];
  const fallback: LocalCatalogCache = {
    catalogVersion: CATALOG_VERSION,
    meta: null,
    patterns: CUBE_PATTERNS,
    categories: [],
    algorithms: defaultAlgs,
    fingerTricks: FINGER_TRICK_LESSONS,
    guideSteps: BEGINNER_GUIDE_STEPS,
    cachedAtMs: 0,
  };

  try {
    const raw = window.localStorage.getItem(CATALOG_CACHE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<LocalCatalogCache>;
    const rawPatterns = Array.isArray(parsed.patterns) ? parsed.patterns : [];
    const customPatterns = rawPatterns.filter(
      (p): p is CubePattern =>
        Boolean(p && p.isCustom && typeof p.alg === 'string' && parseAlgorithm(p.alg).length > 0)
    );

    const sameVersion = parsed.catalogVersion === CATALOG_VERSION;
    const validPatterns = sameVersion
      ? rawPatterns.filter(
          (p): p is CubePattern =>
            Boolean(p && typeof p.alg === 'string' && parseAlgorithm(p.alg).length > 0)
        )
      : [...CUBE_PATTERNS, ...customPatterns];

    return {
      catalogVersion: CATALOG_VERSION,
      meta: sameVersion ? (parsed.meta ?? null) : null,
      patterns: validPatterns.length > 0 ? validPatterns : [...CUBE_PATTERNS, ...customPatterns],
      categories: Array.isArray(parsed.categories) ? parsed.categories : [],
      algorithms:
        Array.isArray(parsed.algorithms) && parsed.algorithms.length > 0
          ? parsed.algorithms
          : defaultAlgs,
      fingerTricks:
        Array.isArray(parsed.fingerTricks) && parsed.fingerTricks.length > 0
          ? parsed.fingerTricks
          : FINGER_TRICK_LESSONS,
      guideSteps:
        Array.isArray(parsed.guideSteps) && parsed.guideSteps.length > 0
          ? parsed.guideSteps
          : BEGINNER_GUIDE_STEPS,
      cachedAtMs: Number(parsed.cachedAtMs ?? 0),
    };
  } catch {
    return fallback;
  }
}

export function saveLocalCatalogCache(cache: LocalCatalogCache): void {
  try {
    window.localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore quota errors in restricted storage environments
  }
}

export interface UserProgressDoc {
  learnedIds: string[];
  favoriteIds: string[];
  guideDone: number[];
  prefs: UserPrefs;
}

export function sanitizePrefs(p: UserPrefs): UserPrefs {
  const finish =
    p.finish === 'uv-gloss' || p.finish === 'matte' || p.finish === 'carbon'
      ? p.finish
      : 'uv-gloss';
  const theme = p.theme === 'obsidian' || p.theme === 'alabaster' ? p.theme : 'alabaster';
  const speed = clamp(Number.isFinite(p.speed) ? p.speed : 1.1, 0.2, 3.0);
  const sound = Boolean(p.sound);
  return { finish, theme, speed, sound };
}

export function getLocalCatalogTotals() {
  return {
    patterns: CUBE_PATTERNS.length,
    algorithms: OLL_CASES.length + PLL_CASES.length,
    fingerTricks: FINGER_TRICK_LESSONS.length,
    guideSteps: BEGINNER_GUIDE_STEPS.length,
  };
}

/**
 * Uploads all bundled patterns, OLL/PLL algorithms, finger tricks, guide steps,
 * and catalog_meta/status into Firestore in safe batched commits (<= 400 ops/batch).
 */
export async function uploadCatalogToFirestore(
  adminUid: string,
  onProgress?: (done: number, total: number, label: string) => void
): Promise<CatalogMeta> {
  const allAlgs: AlgCase[] = [...OLL_CASES, ...PLL_CASES];
  const ops: Array<{ path: string; id: string; data: Record<string, unknown>; label: string }> = [];

  CUBE_PATTERNS.forEach((p, idx) => {
    const id = safeId(p.id);
    ops.push({
      path: 'patterns',
      id,
      label: 'Patterns',
      data: stripUndefined({
        id,
        name: p.name.slice(0, 100),
        category: p.category,
        region: p.region,
        front: p.front.slice(0, 9),
        alg: p.alg.slice(0, 300),
        description: p.description.slice(0, 400),
        order: idx,
        updatedAt: serverTimestamp(),
      }),
    });
  });

  allAlgs.forEach((a, idx) => {
    const id = safeId(a.id);
    ops.push({
      path: 'algorithms',
      id,
      label: 'Algorithms',
      data: stripUndefined({
        id,
        group: a.group,
        category: a.category.slice(0, 80),
        name: a.name.slice(0, 100),
        alg: a.alg.slice(0, 300),
        altAlgs: a.altAlgs?.slice(0, 10),
        description: a.description.slice(0, 500),
        recognition: a.recognition.slice(0, 500),
        fingerTrickTip: a.fingerTrickTip.slice(0, 500),
        difficulty: a.difficulty,
        probability: a.probability.slice(0, 40),
        topMask: a.topMask?.slice(0, 9),
        sideMask: a.sideMask,
        pllArrows: a.pllArrows?.slice(0, 12),
        order: idx,
        updatedAt: serverTimestamp(),
      }),
    });
  });

  FINGER_TRICK_LESSONS.forEach((lesson, idx) => {
    const id = safeId(lesson.id);
    ops.push({
      path: 'finger_tricks',
      id,
      label: 'Finger Tricks',
      data: stripUndefined({
        id,
        title: lesson.title.slice(0, 120),
        category: lesson.category,
        notation: lesson.notation.slice(0, 60),
        difficulty: lesson.difficulty,
        summary: lesson.summary.slice(0, 500),
        whyItMatters: lesson.whyItMatters.slice(0, 500),
        gripNote: lesson.gripNote.slice(0, 500),
        steps: lesson.steps.slice(0, 20),
        order: idx,
        updatedAt: serverTimestamp(),
      }),
    });
  });

  BEGINNER_GUIDE_STEPS.forEach((gs) => {
    const id = safeId(`step-${gs.step}`);
    ops.push({
      path: 'guide_steps',
      id,
      label: 'Beginner Guide',
      data: stripUndefined({
        step: gs.step,
        title: gs.title.slice(0, 120),
        subtitle: gs.subtitle.slice(0, 180),
        goal: gs.goal.slice(0, 300),
        summary: gs.summary.slice(0, 1000),
        setupAlg: gs.setupAlg.slice(0, 300),
        demoAlg: gs.demoAlg.slice(0, 300),
        tips: gs.tips.slice(0, 12),
        keyAlgorithm: gs.keyAlgorithm,
        updatedAt: serverTimestamp(),
      }),
    });
  });

  const total = ops.length + 1;
  const CHUNK = 400;
  let done = 0;

  for (let i = 0; i < ops.length; i += CHUNK) {
    const slice = ops.slice(i, i + CHUNK);
    const batch = writeBatch(db);
    for (const op of slice) {
      batch.set(doc(db, op.path, op.id), op.data);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, slice[0]?.path ?? 'catalog');
    }
    done += slice.length;
    onProgress?.(done, total, slice[slice.length - 1]?.label ?? 'Uploading');
  }

  const meta: CatalogMeta = {
    version: CATALOG_VERSION,
    patternCount: CUBE_PATTERNS.length,
    algorithmCount: allAlgs.length,
    fingerTrickCount: FINGER_TRICK_LESSONS.length,
    guideStepCount: BEGINNER_GUIDE_STEPS.length,
    updatedBy: adminUid,
  };

  try {
    await setDoc(doc(db, 'catalog_meta', 'status'), {
      ...meta,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'catalog_meta/status');
  }

  onProgress?.(total, total, 'Done');
  return meta;
}

function parseCatalogMeta(raw: Record<string, unknown>): CatalogMeta {
  let updatedAtMs: number | undefined;
  const rawTs = raw.updatedAt as { toMillis?: () => number; seconds?: number } | undefined;
  if (rawTs && typeof rawTs.toMillis === 'function') {
    updatedAtMs = rawTs.toMillis();
  } else if (rawTs && typeof rawTs.seconds === 'number') {
    updatedAtMs = rawTs.seconds * 1000;
  }
  return {
    version: Number(raw.version ?? 1),
    patternCount: Number(raw.patternCount ?? 0),
    algorithmCount: Number(raw.algorithmCount ?? 0),
    fingerTrickCount: Number(raw.fingerTrickCount ?? 0),
    guideStepCount: Number(raw.guideStepCount ?? 0),
    updatedBy: String(raw.updatedBy ?? ''),
    ...(updatedAtMs ? { updatedAtMs } : {}),
  };
}

async function fetchDocsPreferServer(
  q: Query<DocumentData>
): Promise<QuerySnapshot<DocumentData>> {
  if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
    try {
      return await getDocsFromServer(q);
    } catch {
      // Fall through to IndexedDB persistentLocalCache
    }
  }
  return await getDocs(q);
}

/**
 * Watches only the tiny `catalog_meta/status` doc in realtime (~1 read) instead of
 * downloading all ~160 catalog docs on every launch. Whenever remote metadata changes
 * (e.g. admin adds/deletes a pattern or pushes a catalog update), only the changed
 * collections are silently downloaded in the background and saved to local cache.
 */
export function subscribeCatalog(
  onUpdate: (patch: CatalogSnapshot) => void,
  onStatus?: (connected: boolean, error?: string | null) => void
): () => void {
  const unsubs: Unsubscribe[] = [];
  let disposed = false;
  let syncingDelta = false;
  let cached = loadLocalCatalogCache();
  let lastSyncedKey = cached.meta
    ? `${cached.meta.version}:${cached.meta.patternCount}:${cached.meta.algorithmCount}:${cached.meta.fingerTrickCount}:${cached.meta.guideStepCount}:${cached.meta.updatedAtMs ?? 0}`
    : '';

  const builtinIds = new Set(CUBE_PATTERNS.map((p) => safeId(p.id)));

  const runBackgroundDeltaDownload = async (remoteMeta: CatalogMeta | null) => {
    if (disposed || syncingDelta) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const remoteKey = remoteMeta
      ? `${remoteMeta.version}:${remoteMeta.patternCount}:${remoteMeta.algorithmCount}:${remoteMeta.fingerTrickCount}:${remoteMeta.guideStepCount}:${remoteMeta.updatedAtMs ?? 0}`
      : 'no-meta';

    // Already completely up-to-date on this device — zero extra reads!
    if (
      remoteMeta &&
      cached.catalogVersion === CATALOG_VERSION &&
      remoteMeta.version >= CATALOG_VERSION &&
      remoteKey === lastSyncedKey &&
      cached.patterns.length > 0
    ) {
      return;
    }

    syncingDelta = true;
    try {
      const nextCache: LocalCatalogCache = { ...cached };
      const patch: CatalogSnapshot = { meta: remoteMeta };

      const needPatterns =
        !remoteMeta ||
        !cached.meta ||
        cached.meta.version !== remoteMeta.version ||
        cached.meta.patternCount !== remoteMeta.patternCount ||
        cached.meta.updatedAtMs !== remoteMeta.updatedAtMs ||
        cached.patterns.length === 0;

      if (needPatterns) {
        const patternsQ = query(
          collection(db, 'patterns'),
          where('order', '>=', 0),
          orderBy('order', 'asc'),
          limit(500)
        );
        const snap = await fetchDocsPreferServer(patternsQ);
        if (!disposed && !snap.empty) {
          let legacyCount = 0;
          const seenBuiltinIds = new Set<string>();
          const items: CubePattern[] = [];

          for (const d of snap.docs) {
            const raw = d.data() as Record<string, unknown>;
            const id = String(raw.id ?? d.id);
            const alg = typeof raw.alg === 'string' ? raw.alg.trim() : '';
            const hasValidAlg = alg.length > 0 && parseAlgorithm(alg).length > 0;
            const isCustom = Boolean(raw.isCustom);

            if (!hasValidAlg) {
              legacyCount++;
              continue;
            }
            if (!isCustom && !builtinIds.has(id)) {
              legacyCount++;
              continue;
            }
            if (!isCustom && builtinIds.has(id)) {
              seenBuiltinIds.add(id);
            }

            items.push({
              id,
              name: String(raw.name ?? ''),
              category: String(raw.category ?? 'Classic'),
              ...(raw.region ? { region: raw.region as CubePattern['region'] } : {}),
              front: Array.isArray(raw.front) ? (raw.front as CubePattern['front']) : [],
              alg,
              description: String(raw.description ?? ''),
              ...(isCustom ? { isCustom: true } : {}),
              ...(typeof raw.order === 'number' ? { order: raw.order } : {}),
            });
          }

          const missingBuiltin = seenBuiltinIds.size < builtinIds.size;
          patch.patterns = items;
          patch.hasLegacyDbPatterns = legacyCount > 0 || missingBuiltin;
          if (!patch.hasLegacyDbPatterns && items.length > 0) {
            nextCache.patterns = items;
          } else {
            const customOnly = items.filter((p) => p.isCustom);
            nextCache.patterns = [...CUBE_PATTERNS, ...customOnly];
          }
        }

        const categoriesQ = query(
          collection(db, 'pattern_categories'),
          where('order', '>=', 0),
          orderBy('order', 'asc'),
          limit(100)
        );
        const catSnap = await fetchDocsPreferServer(categoriesQ);
        if (!disposed) {
          const catItems: PatternCategoryDoc[] = catSnap.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            return {
              id: String(raw.id ?? d.id),
              name: String(raw.name ?? ''),
              order: Number(raw.order ?? 0),
              createdBy: String(raw.createdBy ?? ''),
            };
          });
          patch.categories = catItems;
          nextCache.categories = catItems;
        }
      }

      const needAlgs =
        remoteMeta &&
        (!cached.meta ||
          cached.meta.algorithmCount !== remoteMeta.algorithmCount ||
          cached.meta.version !== remoteMeta.version);
      if (needAlgs) {
        const algsQ = query(
          collection(db, 'algorithms'),
          where('order', '>=', 0),
          orderBy('order', 'asc'),
          limit(150)
        );
        const algSnap = await fetchDocsPreferServer(algsQ);
        if (!disposed && !algSnap.empty) {
          const algItems: AlgCase[] = algSnap.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            return {
              id: String(raw.id ?? d.id),
              group: raw.group as AlgCase['group'],
              category: String(raw.category ?? ''),
              name: String(raw.name ?? ''),
              alg: String(raw.alg ?? ''),
              ...(Array.isArray(raw.altAlgs) ? { altAlgs: raw.altAlgs as string[] } : {}),
              description: String(raw.description ?? ''),
              recognition: String(raw.recognition ?? ''),
              fingerTrickTip: String(raw.fingerTrickTip ?? ''),
              difficulty: raw.difficulty as AlgCase['difficulty'],
              probability: String(raw.probability ?? ''),
              ...(Array.isArray(raw.topMask) ? { topMask: raw.topMask as AlgCase['topMask'] } : {}),
              ...(raw.sideMask ? { sideMask: raw.sideMask as AlgCase['sideMask'] } : {}),
              ...(Array.isArray(raw.pllArrows) ? { pllArrows: raw.pllArrows as AlgCase['pllArrows'] } : {}),
            };
          });
          patch.algorithms = algItems;
          nextCache.algorithms = algItems;
        }
      }

      const needTricks =
        remoteMeta &&
        (!cached.meta ||
          cached.meta.fingerTrickCount !== remoteMeta.fingerTrickCount ||
          cached.meta.version !== remoteMeta.version);
      if (needTricks) {
        const tricksQ = query(
          collection(db, 'finger_tricks'),
          where('order', '>=', 0),
          orderBy('order', 'asc'),
          limit(50)
        );
        const trickSnap = await fetchDocsPreferServer(tricksQ);
        if (!disposed && !trickSnap.empty) {
          const trickItems: FingerTrickLesson[] = trickSnap.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            return {
              id: String(raw.id ?? d.id),
              title: String(raw.title ?? ''),
              category: raw.category as FingerTrickLesson['category'],
              notation: String(raw.notation ?? ''),
              difficulty: raw.difficulty as FingerTrickLesson['difficulty'],
              summary: String(raw.summary ?? ''),
              whyItMatters: String(raw.whyItMatters ?? ''),
              gripNote: String(raw.gripNote ?? ''),
              steps: Array.isArray(raw.steps) ? (raw.steps as FingerTrickLesson['steps']) : [],
            };
          });
          patch.fingerTricks = trickItems;
          nextCache.fingerTricks = trickItems;
        }
      }

      const needGuide =
        remoteMeta &&
        (!cached.meta ||
          cached.meta.guideStepCount !== remoteMeta.guideStepCount ||
          cached.meta.version !== remoteMeta.version);
      if (needGuide) {
        const guideQ = query(
          collection(db, 'guide_steps'),
          where('step', '>=', 1),
          orderBy('step', 'asc'),
          limit(30)
        );
        const guideSnap = await fetchDocsPreferServer(guideQ);
        if (!disposed && !guideSnap.empty) {
          const guideItems: GuideStep[] = guideSnap.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            return {
              step: Number(raw.step ?? 1),
              title: String(raw.title ?? ''),
              subtitle: String(raw.subtitle ?? ''),
              goal: String(raw.goal ?? ''),
              summary: String(raw.summary ?? ''),
              setupAlg: String(raw.setupAlg ?? ''),
              demoAlg: String(raw.demoAlg ?? ''),
              tips: Array.isArray(raw.tips) ? (raw.tips as string[]) : [],
              ...(raw.keyAlgorithm
                ? { keyAlgorithm: raw.keyAlgorithm as GuideStep['keyAlgorithm'] }
                : {}),
            };
          });
          patch.guideSteps = guideItems;
          nextCache.guideSteps = guideItems;
        }
      }

      if (!disposed) {
        nextCache.catalogVersion = CATALOG_VERSION;
        nextCache.meta = remoteMeta;
        nextCache.cachedAtMs = Date.now();
        cached = nextCache;
        lastSyncedKey = remoteKey;
        saveLocalCatalogCache(nextCache);
        onUpdate(patch);
        onStatus?.(true, null);
      }
    } catch (error) {
      if (!isOfflineError(error)) {
        const info = logFirestoreError(error, OperationType.LIST, 'catalog');
        onStatus?.(false, info.error);
      } else {
        onStatus?.(false, null);
      }
    } finally {
      syncingDelta = false;
    }
  };

  try {
    unsubs.push(
      onSnapshot(
        doc(db, 'catalog_meta', 'status'),
        (snap) => {
          onStatus?.(true, null);
          if (!snap.exists()) {
            onUpdate({ meta: null });
            void runBackgroundDeltaDownload(null);
            return;
          }
          const remoteMeta = parseCatalogMeta(snap.data() as Record<string, unknown>);
          onUpdate({ meta: remoteMeta });
          // Defer delta download slightly so initial UI & 3D animation frame stay 60fps
          window.setTimeout(() => {
            void runBackgroundDeltaDownload(remoteMeta);
          }, 250);
        },
        (error) => {
          if (isOfflineError(error)) {
            onStatus?.(false, null);
            return;
          }
          const info = logFirestoreError(error, OperationType.GET, 'catalog_meta/status');
          onStatus?.(false, info.error);
        }
      )
    );

    // When device regains internet connectivity, check metadata in background silently
    const handleOnline = () => {
      if (disposed) return;
      void getDocFromServer(doc(db, 'catalog_meta', 'status'))
        .then((snap) => {
          if (disposed || !snap.exists()) return;
          const remoteMeta = parseCatalogMeta(snap.data() as Record<string, unknown>);
          onUpdate({ meta: remoteMeta });
          void runBackgroundDeltaDownload(remoteMeta);
        })
        .catch(() => {
          // Stay offline silently
        });
    };
    window.addEventListener('online', handleOnline);
    unsubs.push(() => window.removeEventListener('online', handleOnline));
  } catch (error) {
    if (!isOfflineError(error)) {
      const info = logFirestoreError(error, OperationType.LIST, 'catalog');
      onStatus?.(false, info.error);
    } else {
      onStatus?.(false, null);
    }
  }

  return () => {
    disposed = true;
    for (const u of unsubs) u();
  };
}

async function bumpCatalogMetaPatternCount(delta: number, adminUid?: string): Promise<void> {
  const uid = adminUid ?? auth.currentUser?.uid;
  if (!uid) return;
  try {
    const totals = getLocalCatalogTotals();
    const metaRef = doc(db, 'catalog_meta', 'status');
    const snap = await getDoc(metaRef);
    const prev = snap.exists() ? snap.data() : null;
    const prevCount = Number(prev?.patternCount ?? totals.patterns);
    await setDoc(metaRef, {
      version: Math.max(CATALOG_VERSION, Number(prev?.version ?? CATALOG_VERSION)),
      patternCount: Math.max(0, prevCount + delta),
      algorithmCount: Number(prev?.algorithmCount ?? totals.algorithms),
      fingerTrickCount: Number(prev?.fingerTrickCount ?? totals.fingerTricks),
      guideStepCount: Number(prev?.guideStepCount ?? totals.guideSteps),
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal: next admin sync reconciles exact count
  }
}

export interface SaveCustomPatternInput {
  adminUid: string;
  name: string;
  category: string;
  isNewCategory: boolean;
  existingCategoryCount: number;
  region?: 'Asia' | 'Europe' | 'Americas' | 'Africa' | 'Oceania';
  front: CubePattern['front'];
  alg: string;
  description: string;
  nextOrder: number;
}

/**
 * Atomically saves a new admin-created custom pattern (and its new category
 * document if requested) into Firestore.
 */
export async function saveCustomPatternToFirestore(
  input: SaveCustomPatternInput
): Promise<{ pattern: CubePattern; createdCategory?: PatternCategoryDoc }> {
  const name = input.name.trim().slice(0, 100);
  const category = input.category.trim();
  const alg = input.alg.trim().slice(0, 300);
  const description = input.description.trim().slice(0, 400);

  if (!name) throw new Error('Pattern name is required.');
  if (!alg || parseAlgorithm(alg).length === 0) {
    throw new Error('A valid algorithm is required for every pattern.');
  }
  if (!isValidCategoryName(category)) {
    throw new Error('Category must be 1–40 characters (letters, numbers, spaces, &, or -).');
  }
  if (!Array.isArray(input.front) || input.front.length !== 9 || input.front.some((c) => !VALID_COLOR_SET.has(c))) {
    throw new Error('Invalid front-face colors.');
  }
  if (!description) throw new Error('Description is required.');

  const patternId = slugifyPatternId(name);
  const order = clamp(Math.floor(input.nextOrder), 0, 5000);
  const batch = writeBatch(db);

  let createdCategory: PatternCategoryDoc | undefined;
  if (input.isNewCategory) {
    const catId = slugifyCategoryId(category);
    const catOrder = clamp(Math.floor(input.existingCategoryCount), 0, 500);
    createdCategory = {
      id: catId,
      name: category,
      order: catOrder,
      createdBy: input.adminUid,
    };
    batch.set(doc(db, 'pattern_categories', catId), {
      id: catId,
      name: category,
      order: catOrder,
      createdBy: input.adminUid,
      updatedAt: serverTimestamp(),
    });
  }

  const patternDocData = stripUndefined({
    id: patternId,
    name,
    category,
    region: category === 'Flags' ? input.region : undefined,
    front: input.front.slice(0, 9),
    alg,
    description,
    order,
    isCustom: true,
    createdBy: input.adminUid,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'patterns', patternId), patternDocData);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `patterns/${patternId}`);
  }

  const pattern: CubePattern = {
    id: patternId,
    name,
    category,
    ...(category === 'Flags' && input.region ? { region: input.region } : {}),
    front: input.front.slice(0, 9),
    alg,
    description,
    isCustom: true,
    order,
  };

  void bumpCatalogMetaPatternCount(1, input.adminUid);

  // Immediately reflect addition in local cache too
  const curCache = loadLocalCatalogCache();
  saveLocalCatalogCache({
    ...curCache,
    patterns: [...curCache.patterns.filter((p) => p.id !== pattern.id), pattern],
    categories: createdCategory
      ? [...curCache.categories.filter((c) => c.id !== createdCategory.id), createdCategory]
      : curCache.categories,
    cachedAtMs: Date.now(),
  });

  return {
    pattern,
    createdCategory,
  };
}

export async function deletePatternFromFirestore(patternId: string): Promise<void> {
  const id = safeId(patternId);
  try {
    await deleteDoc(doc(db, 'patterns', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `patterns/${id}`);
  }
  void bumpCatalogMetaPatternCount(-1);
  const curCache = loadLocalCatalogCache();
  saveLocalCatalogCache({
    ...curCache,
    patterns: curCache.patterns.filter((p) => p.id !== id),
    cachedAtMs: Date.now(),
  });
}

/**
 * Permanently deletes all legacy non-algorithm ("Animate Drop") pattern documents
 * and obsolete built-in entries from Firestore, and syncs all 66 updated
 * White-Top / Red-Front / Blue-Left patterns plus catalog_meta/status.
 */
export async function purgeAndSyncPatternsInFirestore(adminUid: string): Promise<number> {
  const builtinIds = new Set(CUBE_PATTERNS.map((p) => safeId(p.id)));
  const CHUNK = 350;
  let deletedCount = 0;

  let existingSnap;
  try {
    existingSnap = await getDocs(
      query(collection(db, 'patterns'), where('order', '>=', 0), limit(500))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'patterns');
  }

  const deleteIds: string[] = [];
  let survivingCustomCount = 0;
  for (const d of existingSnap.docs) {
    const raw = d.data();
    const id = String(raw.id ?? d.id);
    const alg = typeof raw.alg === 'string' ? raw.alg.trim() : '';
    const hasValidAlg = alg.length > 0 && parseAlgorithm(alg).length > 0;
    const isCustom = Boolean(raw.isCustom);

    if (!hasValidAlg || (!isCustom && !builtinIds.has(id))) {
      deleteIds.push(d.id);
    } else if (isCustom) {
      survivingCustomCount++;
    }
  }

  for (let i = 0; i < deleteIds.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const id of deleteIds.slice(i, i + CHUNK)) {
      batch.delete(doc(db, 'patterns', id));
    }
    try {
      await batch.commit();
      deletedCount += Math.min(CHUNK, deleteIds.length - i);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'patterns');
    }
  }

  // Clean up any legacy Letters / Icons / built-in category docs
  try {
    const catSnap = await getDocs(
      query(collection(db, 'pattern_categories'), where('order', '>=', 0), limit(100))
    );
    const obsoleteCatNames = new Set(['all', 'classic', 'geometric', 'snakes', 'flags', 'letters', 'icons']);
    const catDeletes = catSnap.docs.filter((d) =>
      obsoleteCatNames.has(String(d.data().name ?? '').trim().toLowerCase())
    );
    if (catDeletes.length > 0) {
      const catBatch = writeBatch(db);
      for (const cd of catDeletes) {
        catBatch.delete(doc(db, 'pattern_categories', cd.id));
      }
      await catBatch.commit();
    }
  } catch (error) {
    logFirestoreError(error, OperationType.DELETE, 'pattern_categories');
  }

  // Sync all 66 updated White-Top / Red-Front patterns
  for (let i = 0; i < CUBE_PATTERNS.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (let j = i; j < Math.min(i + CHUNK, CUBE_PATTERNS.length); j++) {
      const p = CUBE_PATTERNS[j];
      const id = safeId(p.id);
      batch.set(
        doc(db, 'patterns', id),
        stripUndefined({
          id,
          name: p.name.slice(0, 100),
          category: p.category,
          region: p.region,
          front: p.front.slice(0, 9),
          alg: p.alg.slice(0, 300),
          description: p.description.slice(0, 400),
          order: j,
          updatedAt: serverTimestamp(),
        })
      );
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'patterns');
    }
  }

  const totals = getLocalCatalogTotals();
  try {
    const metaSnap = await getDoc(doc(db, 'catalog_meta', 'status'));
    const existing = metaSnap.exists() ? metaSnap.data() : null;
    await setDoc(doc(db, 'catalog_meta', 'status'), {
      version: CATALOG_VERSION,
      patternCount: CUBE_PATTERNS.length + survivingCustomCount,
      algorithmCount: Number(existing?.algorithmCount ?? totals.algorithms),
      fingerTrickCount: Number(existing?.fingerTrickCount ?? totals.fingerTricks),
      guideStepCount: Number(existing?.guideStepCount ?? totals.guideSteps),
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'catalog_meta/status');
  }

  return deletedCount;
}

/**
 * Ensures the parent `/users/{uid}` document exists (required by Master Gate rules).
 */
export async function ensureUserDoc(
  uid: string,
  initial: UserProgressDoc
): Promise<boolean> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        learnedIds: initial.learnedIds.slice(0, 120),
        favoriteIds: initial.favoriteIds.slice(0, 120),
        guideDone: initial.guideDone.slice(0, 20),
        prefs: sanitizePrefs(initial.prefs),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return true;
    }
    return false;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProgressInCloud(
  uid: string,
  patch: Partial<UserProgressDoc>
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.learnedIds) payload.learnedIds = patch.learnedIds.slice(0, 120);
    if (patch.favoriteIds) payload.favoriteIds = patch.favoriteIds.slice(0, 120);
    if (patch.guideDone) payload.guideDone = patch.guideDone.slice(0, 20);
    if (patch.prefs) payload.prefs = sanitizePrefs(patch.prefs);
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addSolveToCloud(uid: string, solve: SolveRecord): Promise<void> {
  const id = safeId(solve.id);
  const path = `users/${uid}/solves/${id}`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'solves', id),
      stripUndefined({
        id,
        ownerId: uid,
        timeMs: clamp(solve.timeMs, 0, 86400000),
        penalty: solve.penalty,
        scramble: solve.scramble.slice(0, 400),
        timestamp: solve.timestamp,
        comment: solve.comment ? solve.comment.slice(0, 200) : undefined,
        createdAt: serverTimestamp(),
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteSolveFromCloud(uid: string, solveId: string): Promise<void> {
  const id = safeId(solveId);
  const path = `users/${uid}/solves/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'solves', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearSolvesInCloud(uid: string, solveIds: string[]): Promise<void> {
  if (solveIds.length === 0) return;
  const path = `users/${uid}/solves`;
  const CHUNK = 400;
  try {
    for (let i = 0; i < solveIds.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const sid of solveIds.slice(i, i + CHUNK)) {
        batch.delete(doc(db, 'users', uid, 'solves', safeId(sid)));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeUserCloud(
  uid: string,
  callbacks: {
    onProgress: (doc: UserProgressDoc) => void;
    onSolves: (solves: SolveRecord[]) => void;
    onError?: (msg: string) => void;
  }
): () => void {
  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (!snap.exists()) return;
        const raw = snap.data();
        callbacks.onProgress({
          learnedIds: Array.isArray(raw.learnedIds) ? raw.learnedIds.map(String) : [],
          favoriteIds: Array.isArray(raw.favoriteIds) ? raw.favoriteIds.map(String) : [],
          guideDone: Array.isArray(raw.guideDone)
            ? raw.guideDone.map((n: unknown) => Number(n)).filter(Number.isFinite)
            : [],
          prefs: sanitizePrefs(raw.prefs ?? { finish: 'uv-gloss', theme: 'alabaster', speed: 1.1, sound: true }),
        });
      },
      (error) => {
        if (isOfflineError(error)) return;
        const info = logFirestoreError(error, OperationType.GET, `users/${uid}`);
        callbacks.onError?.(info.error);
      }
    )
  );

  // Single-field owner filter + client-side timestamp sort avoids composite index requirement
  const solvesQ = query(
    collection(db, 'users', uid, 'solves'),
    where('ownerId', '==', uid),
    limit(200)
  );
  unsubs.push(
    onSnapshot(
      solvesQ,
      (snap) => {
        const list: SolveRecord[] = snap.docs
          .map((d) => {
            const raw = d.data();
            return {
              id: String(raw.id ?? d.id),
              timeMs: Number(raw.timeMs ?? 0),
              penalty:
                raw.penalty === '+2' || raw.penalty === 'DNF' ? raw.penalty : ('none' as const),
              scramble: String(raw.scramble ?? ''),
              timestamp: Number(raw.timestamp ?? 0),
              ...(raw.comment ? { comment: String(raw.comment) } : {}),
            };
          })
          .sort((a, b) => b.timestamp - a.timestamp);
        callbacks.onSolves(list);
      },
      (error) => {
        if (isOfflineError(error)) return;
        const info = logFirestoreError(error, OperationType.LIST, `users/${uid}/solves`);
        callbacks.onError?.(info.error);
      }
    )
  );

  return () => {
    for (const u of unsubs) u();
  };
}
