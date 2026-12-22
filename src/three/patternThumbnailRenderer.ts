import * as THREE from 'three';
import { applyMovesToStickers, createSolvedStickers, getStickerColorAt } from '../cube/cubeEngine';
import { COLOR_HEX, type PaintedColor, type Vec3 } from '../cube/types';

const THUMB_DB_NAME = 'cuberush_thumb_cache';
const THUMB_STORE_NAME = 'pattern_3d_v3';
const THUMB_SIZE = 176;
const CELL = 1.012;
const BODY_SIZE = 0.968;
const TILE_SIZE = 0.835;

const PAINTED_COLORS: PaintedColor[] = ['W', 'Y', 'G', 'B', 'R', 'O'];

interface RenderJob {
  key: string;
  alg: string;
  highPriority: boolean;
  callbacks: Array<(dataUrl: string) => void>;
}

interface StickerSlot {
  pos: Vec3;
  normal: Vec3;
  mesh: THREE.Mesh;
}

function createRoundedSquareShape(size: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const h = size / 2;
  const r = Math.min(radius, h * 0.45);
  s.moveTo(-h + r, -h);
  s.lineTo(h - r, -h);
  s.quadraticCurveTo(h, -h, h, -h + r);
  s.lineTo(h, h - r);
  s.quadraticCurveTo(h, h, h - r, h);
  s.lineTo(-h + r, h);
  s.quadraticCurveTo(-h, h, -h, h - r);
  s.lineTo(-h, -h + r);
  s.quadraticCurveTo(-h, -h, -h + r, -h);
  return s;
}

function openThumbDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(THUMB_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(THUMB_STORE_NAME)) {
          db.createObjectStore(THUMB_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

class PatternThumbnailRenderer {
  private memoryCache = new Map<string, string>();
  private jobs = new Map<string, RenderJob>();
  private queue: RenderJob[] = [];
  private rafPending = false;
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private preloadedDb = false;

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private tileMats: Record<PaintedColor, THREE.MeshStandardMaterial> | null = null;
  private blankMat: THREE.MeshStandardMaterial | null = null;
  private stickerSlots: StickerSlot[] = [];
  private webglDisabled = false;

  private getDb(): Promise<IDBDatabase | null> {
    if (!this.dbPromise) {
      this.dbPromise = openThumbDb();
    }
    return this.dbPromise;
  }

  public getCachedSync(key: string): string | null {
    return this.memoryCache.get(key) ?? null;
  }

  private async readFromIdb(key: string): Promise<string | null> {
    try {
      const db = await this.getDb();
      if (!db) return null;
      return await new Promise((resolve) => {
        const tx = db.transaction(THUMB_STORE_NAME, 'readonly');
        const req = tx.objectStore(THUMB_STORE_NAME).get(key);
        req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  private async writeToIdb(key: string, dataUrl: string): Promise<void> {
    try {
      const db = await this.getDb();
      if (!db) return;
      await new Promise<void>((resolve) => {
        const tx = db.transaction(THUMB_STORE_NAME, 'readwrite');
        tx.objectStore(THUMB_STORE_NAME).put(dataUrl, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // Ignore IDB quota/private-mode failures silently
    }
  }

  /** Preload persisted 3D pattern snapshots into memory once so gallery opens in 0ms */
  public async warmFromCache(): Promise<void> {
    if (this.preloadedDb) return;
    this.preloadedDb = true;
    try {
      const db = await this.getDb();
      if (!db) return;
      await new Promise<void>((resolve) => {
        const tx = db.transaction(THUMB_STORE_NAME, 'readonly');
        const store = tx.objectStore(THUMB_STORE_NAME);
        const req = store.openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) {
            resolve();
            return;
          }
          if (typeof cursor.key === 'string' && typeof cursor.value === 'string') {
            this.memoryCache.set(cursor.key, cursor.value);
          }
          cursor.continue();
        };
        req.onerror = () => resolve();
      });
    } catch {
      // Ignore IDB read issues
    }
  }

  private ensureGlScene(): boolean {
    if (this.webglDisabled) return false;
    if (this.renderer && this.scene && this.camera && this.tileMats && this.blankMat) {
      return true;
    }

    try {
      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'default',
        failIfMajorPerformanceCaveat: false,
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.NeutralToneMapping;
      renderer.toneMappingExposure = 1.02;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(THUMB_SIZE, THUMB_SIZE, false);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
      // Strictly 2-side view: White Top (+Y) & Red Front (+Z)
      camera.position.set(0, 4.35, 6.45);
      camera.lookAt(0, -0.05, 0);

      const hemi = new THREE.HemisphereLight(0xffffff, 0x94a3b8, 0.78);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xffffff, 1.05);
      keyLight.position.set(5.5, 9.2, 6.2);
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0xeef4ff, 0.36);
      rimLight.position.set(-5.5, 4.2, -5.0);
      scene.add(rimLight);

      const fillBottom = new THREE.DirectionalLight(0xffffff, 0.25);
      fillBottom.position.set(0, -5.0, 4.0);
      scene.add(fillBottom);

      const bevel = 0.08;
      const innerSize = BODY_SIZE - bevel * 2;
      const bodyGeo = new THREE.ExtrudeGeometry(createRoundedSquareShape(innerSize, 0.08), {
        depth: innerSize,
        bevelEnabled: true,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 2,
        curveSegments: 4,
      });
      bodyGeo.center();

      const tileBevel = 0.01;
      const tileGeo = new THREE.ExtrudeGeometry(
        createRoundedSquareShape(TILE_SIZE - tileBevel * 2, 0.11),
        {
          depth: 0.012,
          bevelEnabled: true,
          bevelThickness: tileBevel,
          bevelSize: tileBevel,
          bevelSegments: 1,
          curveSegments: 4,
        }
      );
      tileGeo.center();

      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0x161920,
        roughness: 0.56,
        metalness: 0.06,
      });

      const tileMats = {} as Record<PaintedColor, THREE.MeshStandardMaterial>;
      for (const c of PAINTED_COLORS) {
        tileMats[c] = new THREE.MeshStandardMaterial({
          color: COLOR_HEX[c],
          roughness: 0.36,
          metalness: 0.02,
        });
      }
      const blankMat = new THREE.MeshStandardMaterial({
        color: 0xf2f5fc,
        roughness: 0.5,
        metalness: 0,
      });

      const root = new THREE.Group();
      const tileOffset = BODY_SIZE / 2 + 0.004;
      const slots: StickerSlot[] = [];

      const faces: Array<{ key: 'x' | 'y' | 'z'; val: number; normal: Vec3 }> = [
        { key: 'y', val: 1, normal: { x: 0, y: 1, z: 0 } },
        { key: 'z', val: 1, normal: { x: 0, y: 0, z: 1 } },
        { key: 'x', val: 1, normal: { x: 1, y: 0, z: 0 } },
        { key: 'x', val: -1, normal: { x: -1, y: 0, z: 0 } },
        { key: 'y', val: -1, normal: { x: 0, y: -1, z: 0 } },
        { key: 'z', val: -1, normal: { x: 0, y: 0, z: -1 } },
      ];

      for (let x = -1; x <= 1; x++) {
        for (let y = -1; y <= 1; y++) {
          for (let z = -1; z <= 1; z++) {
            if (x === 0 && y === 0 && z === 0) continue;
            const cubie = new THREE.Group();
            cubie.position.set(x * CELL, y * CELL, z * CELL);
            cubie.add(new THREE.Mesh(bodyGeo, bodyMat));

            for (const f of faces) {
              const coord = f.key === 'x' ? x : f.key === 'y' ? y : z;
              if (coord !== f.val) continue;
              const nVec = new THREE.Vector3(f.normal.x, f.normal.y, f.normal.z);
              const sticker = new THREE.Mesh(tileGeo, tileMats.W);
              sticker.position.copy(nVec).multiplyScalar(tileOffset);
              sticker.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), nVec);
              cubie.add(sticker);
              slots.push({
                pos: { x, y, z },
                normal: f.normal,
                mesh: sticker,
              });
            }
            root.add(cubie);
          }
        }
      }

      scene.add(root);
      this.renderer = renderer;
      this.scene = scene;
      this.camera = camera;
      this.tileMats = tileMats;
      this.blankMat = blankMat;
      this.stickerSlots = slots;
      return true;
    } catch {
      this.webglDisabled = true;
      return false;
    }
  }

  private renderNow(alg: string): string | null {
    if (!this.ensureGlScene() || !this.renderer || !this.scene || !this.camera || !this.tileMats || !this.blankMat) {
      return null;
    }

    const stickers = applyMovesToStickers(createSolvedStickers(), alg);
    for (const slot of this.stickerSlots) {
      const col = getStickerColorAt(stickers, slot.pos, slot.normal);
      slot.mesh.material = col === 'BLANK' ? this.blankMat : this.tileMats[col];
    }

    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    try {
      const webp = this.renderer.domElement.toDataURL('image/webp', 0.9);
      if (webp.startsWith('data:image/webp')) return webp;
    } catch {
      // Fallback to PNG below
    }
    try {
      return this.renderer.domElement.toDataURL('image/png');
    } catch {
      return null;
    }
  }

  private scheduleProcess() {
    if (this.rafPending || this.queue.length === 0) return;
    this.rafPending = true;
    requestAnimationFrame(() => {
      this.rafPending = false;
      const start = performance.now();
      let processed = 0;

      // Render up to 3 thumbnails or max ~9ms per frame so scroll stays 60fps smooth
      while (this.queue.length > 0 && processed < 3 && performance.now() - start < 9) {
        const job = this.queue.shift()!;
        this.jobs.delete(job.key);

        let url = this.memoryCache.get(job.key) ?? null;
        if (!url) {
          url = this.renderNow(job.alg);
          if (url) {
            this.memoryCache.set(job.key, url);
            void this.writeToIdb(job.key, url);
          }
        }
        if (url) {
          for (const cb of job.callbacks) cb(url);
        }
        processed++;
      }

      if (this.queue.length > 0) {
        this.scheduleProcess();
      }
    });
  }

  public requestThumbnail(
    patternId: string,
    alg: string,
    highPriority: boolean,
    onReady: (dataUrl: string) => void
  ): () => void {
    const key = `${patternId}::${alg.trim()}`;
    const mem = this.memoryCache.get(key);
    if (mem) {
      onReady(mem);
      return () => {};
    }

    let cancelled = false;
    const safeCb = (url: string) => {
      if (!cancelled) onReady(url);
    };

    void this.readFromIdb(key).then((cached) => {
      if (cancelled) return;
      if (cached) {
        this.memoryCache.set(key, cached);
        safeCb(cached);
        return;
      }

      const existing = this.jobs.get(key);
      if (existing) {
        existing.callbacks.push(safeCb);
        if (highPriority && !existing.highPriority) {
          existing.highPriority = true;
          const idx = this.queue.indexOf(existing);
          if (idx > 0) {
            this.queue.splice(idx, 1);
            this.queue.unshift(existing);
          }
        }
      } else {
        const job: RenderJob = {
          key,
          alg,
          highPriority,
          callbacks: [safeCb],
        };
        this.jobs.set(key, job);
        if (highPriority) {
          this.queue.unshift(job);
        } else {
          this.queue.push(job);
        }
        this.scheduleProcess();
      }
    });

    return () => {
      cancelled = true;
    };
  }
}

export const patternThumbnailRenderer = new PatternThumbnailRenderer();
