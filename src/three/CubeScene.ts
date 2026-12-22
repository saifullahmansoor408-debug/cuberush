import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { parseMove } from '../cube/notation';
import {
  COLOR_HEX,
  type CubeColor,
  type CubeFinish,
  type FingerTrickStep,
  type MoveSpec,
  type PaintedColor,
  type StickerState,
  type StudioTheme,
} from '../cube/types';
import { cubeAudio } from '../lib/audio';
import {
  createCarbonTexture,
  createCenterLogoTextures,
  createContactShadowTexture,
  type CenterTextureSet,
} from './proceduralTextures';

const CELL = 1.012;
const BODY_SIZE = 0.968;
const TILE_SIZE = 0.835;
const TILE_DEPTH = 0.012;

// Reusable scratch math objects (zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _hitNormal = new THREE.Vector3();
const _ndc = new THREE.Vector2();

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

function createRoundedCubieGeometry(): THREE.ExtrudeGeometry {
  const bevel = 0.085;
  const innerSize = BODY_SIZE - bevel * 2;
  const shape = createRoundedSquareShape(innerSize, 0.09);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerSize,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 5,
  });
  geo.center();
  return geo;
}

/** Clean, simple flat rounded-square sticker tile */
function createStickerTileGeometry(): THREE.ExtrudeGeometry {
  const bevel = 0.01;
  const shape = createRoundedSquareShape(TILE_SIZE - bevel * 2, 0.12);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: TILE_DEPTH,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    curveSegments: 5,
  });
  geo.center();

  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const half = TILE_SIZE / 2;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) + half) / TILE_SIZE, (pos.getY(i) + half) / TILE_SIZE);
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** Helical spring TubeGeometry for internal speedcube spider core */
function createSpringGeometry(): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const turns = 5.5;
  const segs = 44;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const angle = t * Math.PI * 2 * turns;
    pts.push(new THREE.Vector3(Math.cos(angle) * 0.13, t * 0.42, Math.sin(angle) * 0.13));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 44, 0.024, 6, false);
}

interface CubieEntry {
  group: THREE.Group;
  origHomePos: THREE.Vector3; // immutable build-time grid coord matching st.localNormal
  homePos: THREE.Vector3; // current integer grid coord in {-1, 0, 1}
  isCenter: boolean;
  stickers: Array<{
    mesh: THREE.Mesh;
    localNormal: THREE.Vector3;
    isCenterCap: boolean;
  }>;
}

interface ActiveTurn {
  spec: MoveSpec;
  cubies: CubieEntry[];
  elapsed: number;
  duration: number;
  currentAngle: number;
  targetAngle: number;
  silent?: boolean;
  onComplete?: () => void;
}

export interface CubeSceneCallbacks {
  onMoveApplied?: (move: string) => void;
  onQueueEmpty?: () => void;
  onStickerPicked?: (pos: { x: number; y: number; z: number }, normal: { x: number; y: number; z: number }) => void;
  onBlastStateChange?: (state: { active: boolean; placed: number; total: number }) => void;
  onBlastComplete?: () => void;
}

interface DropAnimEntry {
  cubie: CubieEntry;
  delay: number;
  elapsed: number;
  duration: number;
  startYOffset: number;
  startTiltX: number;
  startTiltZ: number;
  targetQuat: THREE.Quaternion;
  landed: boolean;
}

interface BlastPieceState {
  cubie: CubieEntry;
  targetPos: THREE.Vector3;
  targetQuat: THREE.Quaternion;
  floorQuat: THREE.Quaternion;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  placed: boolean;
  bounces: number;
  snapPop: number;
  shadowMesh: THREE.Mesh;
  rebuildStartPos?: THREE.Vector3;
  rebuildStartQuat?: THREE.Quaternion;
  rebuildStartScale?: number;
}

interface ConfettiParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  baseScale: THREE.Vector3;
  drag: number;
  wobblePhase: number;
  wobbleFreq: number;
  wobbleAmp: number;
  life: number;
  maxLife: number;
}

const PAINTED_COLORS: PaintedColor[] = ['W', 'Y', 'G', 'B', 'R', 'O'];
const BLAST_WORLD_FLOOR_Y = -2.28;
const BLAST_CUBE_ROOT_Y = 1.48;
const BLAST_FLOOR_REST_LOCAL_Y = BLAST_WORLD_FLOOR_Y - BLAST_CUBE_ROOT_Y + BODY_SIZE * 0.5;

export class CubeScene {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;

  private cubeRoot = new THREE.Group();
  private pivotGroup = new THREE.Group();
  private spiderCore = new THREE.Group();
  private fingerGuideGroup = new THREE.Group();
  private shadowMesh!: THREE.Mesh;
  private proxyCube!: THREE.Mesh;

  private cubies: CubieEntry[] = [];
  private bodyMat!: THREE.MeshPhysicalMaterial;
  private tileMats: Record<CubeColor, THREE.MeshPhysicalMaterial> = {} as Record<CubeColor, THREE.MeshPhysicalMaterial>;
  private centerTileMats: Record<PaintedColor, THREE.MeshPhysicalMaterial> = {} as Record<PaintedColor, THREE.MeshPhysicalMaterial>;
  private centerTexSet!: CenterTextureSet;
  private carbonTex!: THREE.CanvasTexture;
  private shadowTex!: THREE.CanvasTexture;
  private disposables: Array<{ dispose: () => void }> = [];

  private activeTurn: ActiveTurn | null = null;
  private moveQueue: Array<{
    move: string;
    speedMult?: number;
    silent?: boolean;
    onStart?: () => void;
    onComplete?: () => void;
  }> = [];
  private speedSetting = 1.1;
  private theme: StudioTheme = 'alabaster';
  private finish: CubeFinish = 'uv-gloss';
  private interactiveMode: 'play' | 'paint' | 'view' = 'play';
  private callbacks: CubeSceneCallbacks;

  // Camera smooth preset interpolation
  private camTargetPos: THREE.Vector3 | null = null;
  private camTargetLook = new THREE.Vector3(0, 0, 0);

  // Drag-to-turn state
  private raycaster = new THREE.Raycaster();
  private draggingSlice = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragHitPoint = new THREE.Vector3();
  private dragHitNormal = new THREE.Vector3();
  private dragCubiePos = new THREE.Vector3();
  private dragLockedAxis: 'x' | 'y' | 'z' | null = null;
  private dragLockedMove: MoveSpec | null = null;
  private dragLayerCubies: CubieEntry[] = [];
  private dragScreenTangent = new THREE.Vector2();
  private dragAngle = 0;

  // Finger trick animation state
  private currentTrick: FingerTrickStep | null = null;
  private trickDot!: THREE.Mesh;
  private trickCurve: THREE.CatmullRomCurve3 | null = null;
  private trickPhase = 0;

  // Piece-by-piece drop-in assembly animation state
  private dropActive = false;
  private dropEntries: DropAnimEntry[] = [];
  private dropElapsed = 0;
  private dropSoundPlayed: Record<number, boolean> = {};
  private dropOnComplete: (() => void) | null = null;

  // Piece-by-piece lift-out outro animation state
  private liftActive = false;
  private liftHoldingEmpty = false;
  private liftEntries: DropAnimEntry[] = [];
  private liftElapsed = 0;
  private liftSoundPlayed: Record<number, boolean> = {};
  private liftOnComplete: (() => void) | null = null;
  private liftHoldTimer: number | null = null;

  // HD recording mode flag
  private recordingMode = false;

  // Full preview framing mode (pulls camera slightly back to leave room for edge triggers)
  private fullPreviewMode = false;

  // Blast Explosion & Floor Drag-to-Rebuild Game state
  private blastActive = false;
  private blastRebuilding = false;
  private blastRebuildElapsed = 0;
  private blastPieces: BlastPieceState[] = [];
  private blastDraggingPiece: BlastPieceState | null = null;
  private blastSnapReady = false;
  private blastFloorAuraMesh!: THREE.Mesh;
  private blastFloorPieceShadows = new THREE.Group();
  private blastShadowGeo!: THREE.PlaneGeometry;
  private blastCageMesh!: THREE.LineSegments;
  private blastCageMat!: THREE.LineBasicMaterial;
  private blastShockwaveMesh!: THREE.Mesh;
  private blastShockwaveMat!: THREE.MeshBasicMaterial;
  private blastShockElapsed = -1;
  private blastSnapPulseMesh!: THREE.Mesh;
  private blastSnapPulseMat!: THREE.MeshBasicMaterial;
  private blastSnapPulseElapsed = -1;
  private blastShakeTimer = 0;
  private blastGhostGroup = new THREE.Group();
  private blastGhostFillMat!: THREE.MeshBasicMaterial;
  private blastGhostLineMat!: THREE.LineBasicMaterial;
  private blastGuideLine!: THREE.Line;
  private blastGuideGeo!: THREE.BufferGeometry;
  private blastGuideMat!: THREE.LineBasicMaterial;
  private blastDragPlane = new THREE.Plane();
  private blastDragPickupWorld = new THREE.Vector3();
  private blastDragTargetWorld = new THREE.Vector3();
  private blastDragSy0 = -0.35;
  private blastDragSy1 = 0.25;
  private blastXBound = 3.0;
  private blastZMin = -1.6;
  private blastZMax = 1.85;
  private blastSoundCooldown = 0;

  // Party Popper Confetti Burst state
  private confettiGroup = new THREE.Group();
  private confettiParticles: ConfettiParticle[] = [];
  private confettiGeos: THREE.BufferGeometry[] = [];
  private confettiMats: THREE.MeshBasicMaterial[] = [];

  // Subtle idle breathing float when solved / idle
  private elapsedClock = 0;
  private lastFrameTime = performance.now();
  private frameId = 0;
  private disposed = false;

  // Lights
  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;

  private contextLost = false;
  private paused = false;
  private resizeObserver: ResizeObserver | null = null;
  private lastAspect = 1.6;

  private getTargetPixelRatio(): number {
    if (this.isSoftwareGl) return 1;
    const rawDpr = window.devicePixelRatio || 1;
    const isMobile =
      typeof navigator !== 'undefined' &&
      (navigator.maxTouchPoints > 0 || window.innerWidth < 900);
    return Math.min(rawDpr, isMobile ? 1.5 : 2);
  }

  constructor(container: HTMLElement, callbacks: CubeSceneCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    this.lastAspect = width / height;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xe7ecf5);
    this.scene.fog = new THREE.FogExp2(0xe7ecf5, 0.024);

    this.camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 80);
    const initDist = this.getResponsiveDistMult(width, height);
    // Strictly 2-side default framing: Top (White) and Front (Red) only (x = 0)
    this.camera.position.set(0, 5.2 * initDist, 7.7 * initDist);

    // Create a single WebGLRenderer directly (alpha enabled for seamless recording backdrop compositing)
    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'default',
        failIfMajorPerformanceCaveat: false,
      });
    } catch {
      this.renderer = new THREE.WebGLRenderer({
        antialias: false,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'default',
        failIfMajorPerformanceCaveat: false,
      });
    }

    this.isSoftwareGl = (() => {
      try {
        const gl = this.renderer.getContext();
        if (!gl) return false;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        if (!ext) return false;
        const gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
        return /SwiftShader|llvmpipe|softpipe|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.setPixelRatio(this.getTargetPixelRatio());
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(width, height);

    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';

    // Handle WebGL context loss/restore safely
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    // Low-intensity studio RoomEnvironment so saturated colors never wash out (guarded for older mobile GPUs)
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = envTex;
      this.scene.environmentIntensity = 0.22;
      this.disposables.push(envTex);
      pmrem.dispose();
    } catch {
      this.scene.environment = null;
    }

    // Damped OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.075;
    this.controls.enablePan = false;
    this.controls.minDistance = 4.6;
    this.controls.maxDistance = 24;
    this.controls.maxPolarAngle = Math.PI * 0.98;
    this.controls.addEventListener('start', () => {
      this.camTargetPos = null;
    });

    this.setupLighting();
    this.setupStage();
    this.setupMaterials();
    this.buildSpiderCore();
    this.buildCube();
    this.buildFingerGuideShell();
    this.buildBlastGameVisuals();

    this.scene.add(this.cubeRoot);
    this.cubeRoot.add(this.pivotGroup);
    this.cubeRoot.add(this.fingerGuideGroup);
    this.cubeRoot.add(this.blastCageMesh);
    this.cubeRoot.add(this.blastGhostGroup);
    this.cubeRoot.add(this.blastGuideLine);
    this.cubeRoot.add(this.blastShockwaveMesh);
    this.cubeRoot.add(this.blastSnapPulseMesh);
    this.scene.add(this.confettiGroup);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.lastFrameTime = performance.now();
    this.frameId = requestAnimationFrame(this.tick);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = () => {
    this.contextLost = false;
    this.lastFrameTime = performance.now();
    this.tick();
  };

  private setupLighting() {
    // Pure neutral white/slate hemisphere fill so colors stay true to their exact hex
    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0x9aa8bc, 0.62);
    this.scene.add(this.hemiLight);

    // Clean neutral key light from upper-right
    const isMobileShadow =
      typeof navigator !== 'undefined' &&
      (navigator.maxTouchPoints > 0 || window.innerWidth < 900);
    const shadowSize = isMobileShadow ? 512 : 1024;
    this.keyLight = new THREE.DirectionalLight(0xffffff, 0.96);
    this.keyLight.position.set(7.5, 9.8, 5.2);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 26;
    const d = 4.6;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    // Gentle neutral rim light for clean silhouette separation
    this.rimLight = new THREE.DirectionalLight(0xeef4ff, 0.36);
    this.rimLight.position.set(-7.5, 4.8, -6.8);
    this.scene.add(this.rimLight);

    // Clean neutral under-fill so lower faces stay bright and color-accurate
    const fillBottom = new THREE.DirectionalLight(0xffffff, 0.28);
    fillBottom.position.set(-4.5, -5.5, 4);
    this.scene.add(fillBottom);
  }

  private setupStage() {
    this.shadowTex = createContactShadowTexture();
    this.disposables.push(this.shadowTex);

    // Soft translucent contact shadow only (no solid plate blocking underside views/painting)
    const shadowGeo = new THREE.PlaneGeometry(5.0, 5.0);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      opacity: 0.36,
    });
    this.shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.shadowMesh.position.y = -2.55;
    this.scene.add(this.shadowMesh);

    this.disposables.push(shadowGeo, shadowMat);
  }

  private setupMaterials() {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.carbonTex = createCarbonTexture(maxAniso);
    this.centerTexSet = createCenterLogoTextures(maxAniso);
    this.disposables.push(this.carbonTex);

    // Clean deep matte-black cubie plastic frame matching classic sticker-on-black look
    this.bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x161920,
      roughness: 0.62,
      metalness: 0.04,
      clearcoat: 0.0,
      sheen: 0.0,
    });
    this.disposables.push(this.bodyMat);

    for (const c of PAINTED_COLORS) {
      this.tileMats[c] = new THREE.MeshPhysicalMaterial({
        color: COLOR_HEX[c],
        roughness: 0.48,
        metalness: 0.0,
        clearcoat: 0.0,
        reflectivity: 0.16,
        sheen: 0.0,
      });
      this.centerTileMats[c] = new THREE.MeshPhysicalMaterial({
        map: this.centerTexSet.textures[c],
        color: 0xffffff,
        roughness: 0.48,
        metalness: 0.0,
        clearcoat: 0.0,
        reflectivity: 0.16,
        sheen: 0.0,
      });
      this.disposables.push(this.tileMats[c], this.centerTileMats[c]);
    }

    // Crisp white sticker material for unpainted Solver pieces
    this.tileMats.BLANK = new THREE.MeshPhysicalMaterial({
      color: 0xf2f5fc,
      roughness: 0.56,
      metalness: 0.0,
      clearcoat: 0.0,
      reflectivity: 0.14,
      sheen: 0.0,
    });
    this.disposables.push(this.tileMats.BLANK);
  }

  /** Internal 6-axis machined speedcube core revealed in Exploded view */
  private buildSpiderCore() {
    const hubGeo = new THREE.SphereGeometry(0.36, 24, 24);
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd99b26,
      metalness: 0.88,
      roughness: 0.24,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.92,
      roughness: 0.2,
    });
    const nylonCoreMat = new THREE.MeshStandardMaterial({
      color: 0x1f242e,
      metalness: 0.12,
      roughness: 0.48,
    });

    const hub = new THREE.Mesh(hubGeo, nylonCoreMat);
    this.spiderCore.add(hub);

    const stalkGeo = new THREE.CylinderGeometry(0.08, 0.1, 0.85, 16);
    const headGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.08, 16);
    const springGeo = createSpringGeometry();

    const dirs = [
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, -1, 0),
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 0, -1),
    ];

    for (const dir of dirs) {
      const arm = new THREE.Group();
      arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

      const stalk = new THREE.Mesh(stalkGeo, brassMat);
      stalk.position.y = 0.45;
      arm.add(stalk);

      const spring = new THREE.Mesh(springGeo, steelMat);
      spring.position.y = 0.28;
      arm.add(spring);

      const cap = new THREE.Mesh(headGeo, steelMat);
      cap.position.y = 0.84;
      arm.add(cap);

      this.spiderCore.add(arm);
    }

    this.spiderCore.scale.setScalar(0.95);
    this.cubeRoot.add(this.spiderCore);
    this.disposables.push(hubGeo, stalkGeo, headGeo, springGeo, brassMat, steelMat, nylonCoreMat);
  }

  private buildCube() {
    const bodyGeo = createRoundedCubieGeometry();
    const tileGeo = createStickerTileGeometry();
    const magGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.032, 12);
    const magMat = new THREE.MeshStandardMaterial({
      color: 0xd4dde8,
      metalness: 0.96,
      roughness: 0.14,
    });
    this.disposables.push(bodyGeo, tileGeo, magGeo, magMat);

    // Simplified invisible proxy cube strictly for ultra-fast slice raycasting
    const proxySize = CELL * 3;
    const proxyGeo = new THREE.BoxGeometry(proxySize, proxySize, proxySize);
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    this.proxyCube = new THREE.Mesh(proxyGeo, proxyMat);
    this.cubeRoot.add(this.proxyCube);
    this.disposables.push(proxyGeo, proxyMat);

    const tileOffset = BODY_SIZE / 2 + 0.004;

    const addSticker = (
      entry: CubieEntry,
      normal: THREE.Vector3,
      color: PaintedColor,
      isCenterCap: boolean
    ) => {
      const mat = isCenterCap ? this.centerTileMats[color] : this.tileMats[color];
      const mesh = new THREE.Mesh(tileGeo, mat);
      mesh.position.copy(normal).multiplyScalar(tileOffset);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = !this.isSoftwareGl;
      mesh.userData = { cubie: entry, localNormal: normal.clone(), color };
      entry.group.add(mesh);
      entry.stickers.push({ mesh, localNormal: normal.clone(), isCenterCap });
    };

    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (let z = -1; z <= 1; z++) {
          if (x === 0 && y === 0 && z === 0) continue; // core sits at origin

          const group = new THREE.Group();
          group.position.set(x * CELL, y * CELL, z * CELL);

          const body = new THREE.Mesh(bodyGeo, this.bodyMat);
          body.castShadow = !this.isSoftwareGl;
          body.receiveShadow = !this.isSoftwareGl;
          group.add(body);

          // Tiny neodymium magnets tucked on inner mating faces (visible when exploded!)
          const nonZero = (x !== 0 ? 1 : 0) + (y !== 0 ? 1 : 0) + (z !== 0 ? 1 : 0);
          if (nonZero >= 2) {
            if (x !== 0) {
              const m = new THREE.Mesh(magGeo, magMat);
              m.rotation.z = Math.PI / 2;
              m.position.set(-x * (BODY_SIZE * 0.48), 0, 0);
              group.add(m);
            }
            if (y !== 0) {
              const m = new THREE.Mesh(magGeo, magMat);
              m.position.set(0, -y * (BODY_SIZE * 0.48), 0);
              group.add(m);
            }
          }

          const isCenter = nonZero === 1;
          const entry: CubieEntry = {
            group,
            origHomePos: new THREE.Vector3(x, y, z),
            homePos: new THREE.Vector3(x, y, z),
            isCenter,
            stickers: [],
          };

          if (y === 1) addSticker(entry, new THREE.Vector3(0, 1, 0), 'Y', isCenter);
          if (y === -1) addSticker(entry, new THREE.Vector3(0, -1, 0), 'W', isCenter);
          if (z === 1) addSticker(entry, new THREE.Vector3(0, 0, 1), 'G', isCenter);
          if (z === -1) addSticker(entry, new THREE.Vector3(0, 0, -1), 'B', isCenter);
          if (x === 1) addSticker(entry, new THREE.Vector3(1, 0, 0), 'R', isCenter);
          if (x === -1) addSticker(entry, new THREE.Vector3(-1, 0, 0), 'O', isCenter);

          this.cubies.push(entry);
          this.cubeRoot.add(group);
        }
      }
    }
  }

  private buildFingerGuideShell() {
    this.fingerGuideGroup.visible = false;
    const dotGeo = new THREE.SphereGeometry(0.16, 20, 20);
    const dotMat = new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.1,
      transparent: true,
      opacity: 0.92,
    });
    this.trickDot = new THREE.Mesh(dotGeo, dotMat);
    this.fingerGuideGroup.add(this.trickDot);
    this.disposables.push(dotGeo, dotMat);
  }

  private buildBlastGameVisuals() {
    // Seamless studio floor aura shadow (no rectangular tray — pieces rest directly on the open studio floor!)
    const auraGeo = new THREE.PlaneGeometry(11.5, 7.8);
    const auraMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.22,
    });
    this.blastFloorAuraMesh = new THREE.Mesh(auraGeo, auraMat);
    this.blastFloorAuraMesh.rotation.x = -Math.PI / 2;
    this.blastFloorAuraMesh.position.set(0, BLAST_WORLD_FLOOR_Y - 0.02, 0.15);
    this.blastFloorAuraMesh.visible = false;
    this.scene.add(this.blastFloorAuraMesh);

    this.blastShadowGeo = new THREE.PlaneGeometry(1.32, 1.32);
    this.blastFloorPieceShadows.visible = false;
    this.scene.add(this.blastFloorPieceShadows);
    this.disposables.push(auraGeo, auraMat, this.blastShadowGeo);

    // Subtle holographic 3x3 cube assembly silhouette around upper core during Blast Game
    const cageGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(CELL * 3, CELL * 3, CELL * 3));
    this.blastCageMat = new THREE.LineBasicMaterial({
      color: 0x64748b,
      transparent: true,
      opacity: 0.18,
    });
    this.blastCageMesh = new THREE.LineSegments(cageGeo, this.blastCageMat);
    this.blastCageMesh.visible = false;
    this.disposables.push(cageGeo, this.blastCageMat);

    // Expanding shockwave ring on detonation
    const shockGeo = new THREE.RingGeometry(0.75, 1.0, 40);
    this.blastShockwaveMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.blastShockwaveMesh = new THREE.Mesh(shockGeo, this.blastShockwaveMat);
    this.blastShockwaveMesh.rotation.x = -Math.PI / 2.6;
    this.blastShockwaveMesh.visible = false;
    this.disposables.push(shockGeo, this.blastShockwaveMat);

    // Crisp emerald snap confirmation pulse ring when a piece locks home
    const snapRingGeo = new THREE.RingGeometry(0.52, 0.72, 28);
    this.blastSnapPulseMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.0,
      depthTest: false,
      depthWrite: false,
    });
    this.blastSnapPulseMesh = new THREE.Mesh(snapRingGeo, this.blastSnapPulseMat);
    this.blastSnapPulseMesh.renderOrder = 21;
    this.blastSnapPulseMesh.visible = false;
    this.disposables.push(snapRingGeo, this.blastSnapPulseMat);

    // X-ray Glowing Target Slot Block shown in upper cube when user drags a piece
    const ghostGeo = new THREE.BoxGeometry(BODY_SIZE * 0.98, BODY_SIZE * 0.98, BODY_SIZE * 0.98);
    this.blastGhostFillMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.28,
      depthTest: false,
      depthWrite: false,
    });
    const ghostFill = new THREE.Mesh(ghostGeo, this.blastGhostFillMat);
    ghostFill.renderOrder = 19;
    this.blastGhostGroup.add(ghostFill);

    const edgesGeo = new THREE.EdgesGeometry(ghostGeo);
    this.blastGhostLineMat = new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.98,
      depthTest: false,
    });
    const ghostEdges = new THREE.LineSegments(edgesGeo, this.blastGhostLineMat);
    ghostEdges.renderOrder = 20;
    this.blastGhostGroup.add(ghostEdges);

    const innerCoreGeo = new THREE.BoxGeometry(BODY_SIZE * 0.42, BODY_SIZE * 0.42, BODY_SIZE * 0.42);
    const innerCore = new THREE.Mesh(innerCoreGeo, this.blastGhostFillMat);
    innerCore.renderOrder = 19;
    this.blastGhostGroup.add(innerCore);

    this.blastGhostGroup.visible = false;
    this.disposables.push(ghostGeo, edgesGeo, innerCoreGeo, this.blastGhostFillMat, this.blastGhostLineMat);

    // Target tether line connecting dragged piece to its target block
    this.blastGuideGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(0, 1, 0),
    ]);
    this.blastGuideMat = new THREE.LineBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.58,
      depthTest: false,
    });
    this.blastGuideLine = new THREE.Line(this.blastGuideGeo, this.blastGuideMat);
    this.blastGuideLine.renderOrder = 18;
    this.blastGuideLine.visible = false;
    this.disposables.push(this.blastGuideGeo, this.blastGuideMat);

    // Varied confetti geometries: classic flake, slim ribbon, crisp diamond foil
    const flakeGeo = new THREE.PlaneGeometry(0.11, 0.17);
    const ribbonGeo = new THREE.PlaneGeometry(0.055, 0.34);
    const diamondGeo = new THREE.CircleGeometry(0.085, 4);
    this.confettiGeos = [flakeGeo, ribbonGeo, diamondGeo];
    const confColors = [
      0xf59e0b, // gold
      0xfbbf24, // champagne gold
      0xfef3c7, // foil highlight
      0xe2e8f0, // silver
      0xef4444, // cube red
      0x22c55e, // cube green
      0x2563eb, // cube blue
      0xf97316, // cube orange
      0xec4899, // festive pink
      0x8b5cf6, // violet
    ];
    for (const col of confColors) {
      const mat = new THREE.MeshBasicMaterial({
        color: col,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.confettiMats.push(mat);
      this.disposables.push(mat);
    }
    this.disposables.push(flakeGeo, ribbonGeo, diamondGeo);
    this.confettiGroup.visible = false;
  }

  public triggerConfettiBurst() {
    this.confettiGroup.visible = true;
    for (const cp of this.confettiParticles) {
      this.confettiGroup.remove(cp.mesh);
    }
    this.confettiParticles = [];

    const count = 110;
    for (let i = 0; i < count; i++) {
      const mat = this.confettiMats[Math.floor(Math.random() * this.confettiMats.length)];
      const geo = this.confettiGeos[i % this.confettiGeos.length];
      const mesh = new THREE.Mesh(geo, mat);

      // Shoot from two clean angled flanks around the cube (left & right popper cannons)
      const side = i % 2 === 0 ? -1 : 1;
      const startX = side * THREE.MathUtils.lerp(1.4, 2.0, Math.random());
      const startY = THREE.MathUtils.lerp(-0.9, -0.2, Math.random());
      const startZ = THREE.MathUtils.lerp(-0.6, 0.8, Math.random());
      mesh.position.set(startX, startY, startZ);
      mesh.rotation.set(
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2
      );

      const speed = THREE.MathUtils.lerp(6.5, 11.8, Math.random());
      const upwardBias = THREE.MathUtils.lerp(0.68, 0.96, Math.random());
      const inwardX = -side * THREE.MathUtils.lerp(0.18, 0.58, Math.random()) * speed;
      const vy = upwardBias * speed;
      const vz = (Math.random() - 0.5) * 4.4;

      const s = THREE.MathUtils.lerp(0.68, 1.32, Math.random());
      const baseScale = new THREE.Vector3(s, s, s);
      mesh.scale.copy(baseScale);
      this.confettiGroup.add(mesh);

      this.confettiParticles.push({
        mesh,
        vel: new THREE.Vector3(inwardX, vy, vz),
        angVel: new THREE.Vector3(
          (Math.random() - 0.5) * 12,
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 12
        ),
        baseScale,
        drag: THREE.MathUtils.lerp(1.75, 2.55, Math.random()),
        wobblePhase: Math.random() * Math.PI * 2,
        wobbleFreq: THREE.MathUtils.lerp(3.5, 7.0, Math.random()),
        wobbleAmp: THREE.MathUtils.lerp(0.8, 2.1, Math.random()),
        life: 0,
        maxLife: THREE.MathUtils.lerp(1.9, 3.0, Math.random()),
      });
    }
  }

  public setFingerTrickGuide(step: FingerTrickStep | null) {
    // Clear old arrow meshes cleanly
    for (let i = this.fingerGuideGroup.children.length - 1; i >= 0; i--) {
      const child = this.fingerGuideGroup.children[i];
      if (child !== this.trickDot) {
        this.fingerGuideGroup.remove(child);
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
          if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
          else child.material.dispose();
        }
      }
    }

    this.currentTrick = step;
    this.trickCurve = null;
    this.trickPhase = 0;

    if (!step) {
      this.fingerGuideGroup.visible = false;
      return;
    }

    this.fingerGuideGroup.visible = true;
    const accent = step.hand === 'R' ? 0xf59e0b : 0x38bdf8;
    const mat = this.trickDot.material as THREE.MeshPhysicalMaterial;
    mat.color.setHex(accent);
    mat.emissive.setHex(accent);

    const start = new THREE.Vector3(
      step.startSticker.x * CELL + step.startNormal.x * 0.72,
      step.startSticker.y * CELL + step.startNormal.y * 0.72,
      step.startSticker.z * CELL + step.startNormal.z * 0.72
    );
    const dir = new THREE.Vector3(step.direction.x, step.direction.y, step.direction.z).normalize();
    const mid = start
      .clone()
      .addScaledVector(dir, 0.85)
      .addScaledVector(new THREE.Vector3(step.startNormal.x, step.startNormal.y, step.startNormal.z), 0.14);
    const end = start.clone().addScaledVector(dir, 1.55);

    this.trickCurve = new THREE.CatmullRomCurve3([start, mid, end]);

    const tubeGeo = new THREE.TubeGeometry(this.trickCurve, 28, 0.052, 10, false);
    const tubeMat = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.78,
    });
    const tube = new THREE.Mesh(tubeGeo, tubeMat);
    this.fingerGuideGroup.add(tube);

    // Arrowhead cone at tip
    const coneGeo = new THREE.ConeGeometry(0.14, 0.34, 14);
    const coneMat = new THREE.MeshBasicMaterial({ color: accent });
    const cone = new THREE.Mesh(coneGeo, coneMat);
    const tangent = this.trickCurve.getTangent(1).normalize();
    cone.position.copy(end);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    this.fingerGuideGroup.add(cone);

    // Glowing anchor pad ring right on the sticker
    const ringGeo = new THREE.TorusGeometry(0.32, 0.032, 10, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.9,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(
      step.startSticker.x * CELL + step.startNormal.x * 0.56,
      step.startSticker.y * CELL + step.startNormal.y * 0.56,
      step.startSticker.z * CELL + step.startNormal.z * 0.56
    );
    ring.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(step.startNormal.x, step.startNormal.y, step.startNormal.z)
    );
    this.fingerGuideGroup.add(ring);
  }

  /**
   * Snap an arbitrary quaternion to the nearest exact right-handed 90° SO(3) orientation.
   * Unlike element-wise Matrix4 rounding, selecting mutually orthogonal dominant axes
   * guarantees determinant +1 and can never produce sheared, degenerate, or crooked cubies.
   */
  private snapQuaternionToGrid(q: THREE.Quaternion, target: THREE.Quaternion = new THREE.Quaternion()): THREE.Quaternion {
    const m = new THREE.Matrix4().makeRotationFromQuaternion(q);
    const xAxis = new THREE.Vector3();
    const yAxis = new THREE.Vector3();
    const zAxis = new THREE.Vector3();
    m.extractBasis(xAxis, yAxis, zAxis);

    const axes = [
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, -1, 0),
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 0, -1),
    ];

    // Pick closest cardinal axis for local X
    let bestX = axes[0];
    let bestXDot = -Infinity;
    for (const a of axes) {
      const d = xAxis.dot(a);
      if (d > bestXDot) {
        bestXDot = d;
        bestX = a;
      }
    }

    // Pick closest orthogonal cardinal axis for local Y
    let bestY = axes[2];
    let bestYDot = -Infinity;
    for (const a of axes) {
      if (Math.abs(a.dot(bestX)) > 0.1) continue;
      const d = yAxis.dot(a);
      if (d > bestYDot) {
        bestYDot = d;
        bestY = a;
      }
    }

    // Derive Z via cross product so basis is strictly right-handed orthonormal
    const bestZ = new THREE.Vector3().crossVectors(bestX, bestY);
    m.makeBasis(bestX, bestY, bestZ);
    return target.setFromRotationMatrix(m).normalize();
  }

  private snapCubieToGrid(c: CubieEntry, explicitQuat?: THREE.Quaternion) {
    if (c.group.parent !== this.cubeRoot) {
      this.cubeRoot.attach(c.group);
    }
    c.homePos.set(
      THREE.MathUtils.clamp(Math.round(c.homePos.x), -1, 1),
      THREE.MathUtils.clamp(Math.round(c.homePos.y), -1, 1),
      THREE.MathUtils.clamp(Math.round(c.homePos.z), -1, 1)
    );
    c.group.position.copy(c.homePos).multiplyScalar(CELL);
    this.snapQuaternionToGrid(explicitQuat ?? c.group.quaternion, c.group.quaternion);
    c.group.scale.setScalar(1);
    c.group.visible = true;
  }

  private cancelSliceDrag() {
    if (this.draggingSlice) {
      this.draggingSlice = false;
      this.dragLockedAxis = null;
      this.dragLockedMove = null;
      this.dragLayerCubies = [];
      this.dragAngle = 0;
      this.controls.enabled = true;
    }
    // Revert pivotGroup to identity BEFORE moving children back so mid-drag angles are discarded cleanly
    this.pivotGroup.rotation.set(0, 0, 0);
    this.pivotGroup.quaternion.identity();
    this.pivotGroup.updateMatrixWorld(true);
    if (this.pivotGroup.children.length > 0) {
      const children = [...this.pivotGroup.children];
      for (const ch of children) {
        this.cubeRoot.attach(ch);
      }
    }
    for (const c of this.cubies) {
      if (c.group.parent !== this.cubeRoot) {
        this.cubeRoot.attach(c.group);
      }
    }
  }

  private ensureCanonicalGridPose() {
    this.pivotGroup.rotation.set(0, 0, 0);
    this.pivotGroup.quaternion.identity();
    this.pivotGroup.updateMatrixWorld(true);
    for (const c of this.cubies) {
      // Trust authoritative c.homePos instead of re-rounding world position (prevents mid-tilt collisions)
      this.snapCubieToGrid(c);
    }
  }

  private cancelDropIn() {
    if (!this.dropActive) return;
    this.dropActive = false;
    this.dropOnComplete = null;
    for (const entry of this.dropEntries) {
      this.snapCubieToGrid(entry.cubie, entry.targetQuat);
    }
    this.dropEntries = [];
    this.spiderCore.visible = false;
  }

  private cancelLiftOut(restoreVisible = true) {
    if (this.liftHoldTimer !== null) {
      window.clearTimeout(this.liftHoldTimer);
      this.liftHoldTimer = null;
    }
    const wasActive = this.liftActive || this.liftHoldingEmpty;
    this.liftActive = false;
    this.liftHoldingEmpty = false;
    this.liftOnComplete = null;

    if (restoreVisible && wasActive) {
      for (const entry of this.liftEntries) {
        this.snapCubieToGrid(entry.cubie, entry.targetQuat);
      }
      const sm = this.shadowMesh.material as THREE.MeshBasicMaterial;
      sm.opacity = this.theme === 'obsidian' ? 0.58 : 0.36;
      this.shadowMesh.scale.setScalar(1);
      this.spiderCore.visible = false;
    }
    this.liftEntries = [];
  }

  private clearBlastPieceShadows() {
    for (const bp of this.blastPieces) {
      this.blastFloorPieceShadows.remove(bp.shadowMesh);
      (bp.shadowMesh.material as THREE.Material).dispose();
    }
  }

  private exitBlastMode(restorePoses = true) {
    if (!this.blastActive && !this.blastRebuilding) return;
    this.blastActive = false;
    this.blastRebuilding = false;
    this.blastDraggingPiece = null;
    this.blastSnapReady = false;
    this.blastShockElapsed = -1;
    this.blastSnapPulseElapsed = -1;
    this.blastShakeTimer = 0;
    this.blastFloorAuraMesh.visible = false;
    this.blastFloorPieceShadows.visible = false;
    this.blastCageMesh.visible = false;
    this.blastShockwaveMesh.visible = false;
    this.blastSnapPulseMesh.visible = false;
    this.blastGhostGroup.visible = false;
    this.blastGuideLine.visible = false;
    this.controls.enabled = true;
    this.cubeRoot.position.set(0, 0, 0);
    this.pivotGroup.rotation.set(0, 0, 0);
    this.pivotGroup.quaternion.identity();

    this.clearBlastPieceShadows();

    if (restorePoses) {
      for (const bp of this.blastPieces) {
        if (bp.cubie.group.parent !== this.cubeRoot) {
          this.cubeRoot.attach(bp.cubie.group);
        }
        bp.cubie.homePos.set(
          THREE.MathUtils.clamp(Math.round(bp.targetPos.x / CELL), -1, 1),
          THREE.MathUtils.clamp(Math.round(bp.targetPos.y / CELL), -1, 1),
          THREE.MathUtils.clamp(Math.round(bp.targetPos.z / CELL), -1, 1)
        );
        this.snapCubieToGrid(bp.cubie, bp.targetQuat);
      }
    }
    this.blastPieces = [];
    this.spiderCore.visible = false;
    const sm = this.shadowMesh.material as THREE.MeshBasicMaterial;
    sm.opacity = this.theme === 'obsidian' ? 0.58 : 0.36;
    this.callbacks.onBlastStateChange?.({ active: false, placed: 0, total: 26 });
  }

  public isBlastActive(): boolean {
    return this.blastActive;
  }

  public triggerBlast() {
    this.cancelLiftOut(true);
    this.cancelDropIn();
    this.finishActiveTurnImmediately();
    this.cancelSliceDrag();
    this.moveQueue = [];
    // CRITICAL: restore any previous blast/rebuild pose FIRST so targetQuat is never captured mid-tumble
    this.exitBlastMode(true);
    this.ensureCanonicalGridPose();

    this.clearBlastPieceShadows();
    this.blastActive = true;
    this.blastRebuilding = false;
    this.blastDraggingPiece = null;
    this.blastSnapReady = false;
    this.blastSoundCooldown = 0;
    this.blastShockElapsed = 0;
    this.blastSnapPulseElapsed = -1;
    this.blastShakeTimer = 0.26;
    this.blastGhostGroup.visible = false;
    this.blastGuideLine.visible = false;
    this.blastSnapPulseMesh.visible = false;
    this.blastFloorAuraMesh.visible = true;
    this.blastFloorPieceShadows.visible = true;
    this.blastCageMesh.visible = true;
    this.blastShockwaveMesh.visible = true;
    this.blastShockwaveMesh.scale.setScalar(0.5);
    this.blastShockwaveMat.opacity = 0.85;
    this.spiderCore.visible = true;
    this.cubeRoot.position.set(0, BLAST_CUBE_ROOT_Y, 0);

    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const aspect = width / height;
    const mult = this.getResponsiveDistMult(width, height);
    this.blastXBound = aspect < 0.85 ? 2.15 : aspect < 1.2 ? 2.85 : 3.65;
    this.blastZMin = -1.65;
    this.blastZMax = 1.95;

    this.camTargetLook.set(0, -0.38, 0);
    this.camTargetPos = new THREE.Vector3(0, 3.65 * mult, 11.4 * mult);

    const sm = this.shadowMesh.material as THREE.MeshBasicMaterial;
    sm.opacity = 0;

    // Scatter targets naturally in a staggered radial fan across the floor (never cramped in a grid box!)
    this.blastPieces = this.cubies.map((c, idx) => {
      if (c.group.parent !== this.cubeRoot) {
        this.cubeRoot.attach(c.group);
      }
      const targetPos = c.homePos.clone().multiplyScalar(CELL);
      const targetQuat = this.snapQuaternionToGrid(c.group.quaternion);
      c.group.quaternion.copy(targetQuat);
      c.group.position.copy(targetPos);
      c.group.visible = true;
      c.group.scale.setScalar(1);

      // Golden-angle spiral scatter across elliptical floor arena so every piece lands separated & readable
      const goldenAngle = idx * 2.3999632 + 0.35;
      const radialFrac = Math.sqrt((idx + 0.7) / this.cubies.length);
      const rx = THREE.MathUtils.lerp(0.95, this.blastXBound, radialFrac);
      const rz = THREE.MathUtils.lerp(0.65, 1.82, radialFrac);
      const aimX = THREE.MathUtils.clamp(Math.cos(goldenAngle) * rx, -this.blastXBound, this.blastXBound);
      const aimZ = THREE.MathUtils.clamp(Math.sin(goldenAngle) * rz + 0.15, this.blastZMin, this.blastZMax);

      const flightT = 0.56 + (idx % 6) * 0.055;
      const vx = (aimX - targetPos.x) / flightT;
      const vz = (aimZ - targetPos.z) / flightT;
      const vy = (BLAST_FLOOR_REST_LOCAL_Y - targetPos.y + 0.5 * 21.0 * flightT * flightT) / flightT;

      const shadowMat = new THREE.MeshBasicMaterial({
        map: this.shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.48,
      });
      const shadowMesh = new THREE.Mesh(this.blastShadowGeo, shadowMat);
      shadowMesh.rotation.x = -Math.PI / 2;
      shadowMesh.position.set(targetPos.x, BLAST_WORLD_FLOOR_Y + 0.01, targetPos.z);
      this.blastFloorPieceShadows.add(shadowMesh);

      return {
        cubie: c,
        targetPos,
        targetQuat,
        floorQuat: targetQuat.clone(),
        pos: targetPos.clone(),
        vel: new THREE.Vector3(vx, Math.min(8.4, Math.max(2.2, vy)), vz),
        angVel: new THREE.Vector3(
          Math.sin(idx * 3.1) * 9.5,
          Math.cos(idx * 2.4) * 8.5,
          Math.sin(idx * 4.7) * 9.5
        ),
        placed: false,
        bounces: 0,
        snapPop: 0,
        shadowMesh,
      };
    });

    this.callbacks.onBlastStateChange?.({ active: true, placed: 0, total: this.blastPieces.length });
  }

  public rebuildFromBlast() {
    if (!this.blastActive || this.blastRebuilding || this.blastPieces.length === 0) return;
    this.blastDraggingPiece = null;
    this.blastSnapReady = false;
    this.blastGhostGroup.visible = false;
    this.blastGuideLine.visible = false;
    this.controls.enabled = true;
    this.blastRebuilding = true;
    this.blastRebuildElapsed = 0;

    for (const bp of this.blastPieces) {
      if (!bp.placed) {
        bp.rebuildStartPos = bp.cubie.group.position.clone();
        bp.rebuildStartQuat = bp.cubie.group.quaternion.clone().normalize();
        bp.rebuildStartScale = bp.cubie.group.scale.x;
        // Re-assert exact orthogonal target pose before slerping home
        this.snapQuaternionToGrid(bp.targetQuat, bp.targetQuat);
      } else {
        this.snapCubieToGrid(bp.cubie, bp.targetQuat);
      }
    }
    cubeAudio.playRebuildSweep();
  }

  /** Restore cubies cleanly on screen after the outro completes and recording stops */
  public restoreAfterLiftOut() {
    this.cancelLiftOut(true);
  }

  /** Play crisp sequential piece-by-piece drop-in assembly: slow initial drops that speed up sequentially */
  public playDropIn(onComplete?: () => void) {
    this.exitBlastMode(true);
    this.cancelLiftOut(true);
    this.cancelDropIn();
    this.finishActiveTurnImmediately();
    this.cancelSliceDrag();
    this.ensureCanonicalGridPose();
    this.moveQueue = [];
    this.dropActive = true;
    this.dropElapsed = 0;
    this.dropSoundPlayed = {};
    this.dropOnComplete = onComplete ?? null;
    this.spiderCore.visible = false;

    // Strictly sequential single-piece order:
    // bottom center first -> spiral each ring piece by piece -> top center cap last
    const ordered = [...this.cubies].sort((a, b) => {
      if (a.homePos.y !== b.homePos.y) return a.homePos.y - b.homePos.y;
      const distA = Math.abs(a.homePos.x) + Math.abs(a.homePos.z);
      const distB = Math.abs(b.homePos.x) + Math.abs(b.homePos.z);
      // On bottom & middle put center/inner first; on top layer drop center cap very last
      if (a.homePos.y === 1) {
        if (distA === 0 && distB !== 0) return 1;
        if (distB === 0 && distA !== 0) return -1;
      } else if (distA !== distB && (distA === 0 || distB === 0)) {
        return distA - distB;
      }
      const angA = Math.atan2(a.homePos.z, a.homePos.x);
      const angB = Math.atan2(b.homePos.z, b.homePos.x);
      return angA - angB;
    });

    const total = Math.max(1, ordered.length - 1);
    let cumulativeDelay = 0;

    this.dropEntries = ordered.map((c, idx) => {
      const progress = idx / total;
      const delay = cumulativeDelay;
      // Start noticeably slow (0.52s fall, 0.22s spacing) and accelerate piece-by-piece to snappy cascade (0.17s fall, 0.033s spacing)
      const duration = 0.52 - 0.35 * Math.pow(progress, 0.72);
      const stepGap = 0.22 * (1 - 0.85 * Math.pow(progress, 0.78));
      cumulativeDelay += stepGap;

      const startYOffset = 6.0 + (idx % 3) * 0.42;
      const tiltSeed = c.homePos.x * 3.1 + c.homePos.z * 2.3 + c.homePos.y * 1.7 + idx * 0.4;
      const startTiltX = Math.sin(tiltSeed) * 0.34;
      const startTiltZ = Math.cos(tiltSeed * 1.3) * 0.34;

      const targetQuat = this.snapQuaternionToGrid(c.group.quaternion);

      // Hide until it's this individual piece's turn to drop from above
      const targetPos = c.homePos.clone().multiplyScalar(CELL);
      c.group.visible = false;
      c.group.position.set(targetPos.x, targetPos.y + startYOffset, targetPos.z);
      c.group.scale.setScalar(0.8);
      _quat.setFromEuler(new THREE.Euler(startTiltX, 0, startTiltZ));
      c.group.quaternion.copy(targetQuat).multiply(_quat);

      return {
        cubie: c,
        delay,
        elapsed: 0,
        duration,
        startYOffset,
        startTiltX,
        startTiltZ,
        targetQuat,
        landed: false,
      };
    });
  }

  /** Play sequential piece-by-piece lift-up outro animation, firing onComplete once all pieces rise out */
  public playLiftOut(onComplete?: () => void) {
    this.exitBlastMode(true);
    this.cancelLiftOut(true);
    this.cancelDropIn();
    this.finishActiveTurnImmediately();
    this.cancelSliceDrag();
    this.ensureCanonicalGridPose();
    this.moveQueue = [];

    this.liftActive = true;
    this.liftHoldingEmpty = false;
    this.liftElapsed = 0;
    this.liftSoundPlayed = {};
    this.liftOnComplete = onComplete ?? null;
    this.spiderCore.visible = false;

    // Exact reverse of drop-in: top center cap lifts first -> top ring -> middle -> bottom center last
    const ordered = [...this.cubies]
      .sort((a, b) => {
        if (a.homePos.y !== b.homePos.y) return a.homePos.y - b.homePos.y;
        const distA = Math.abs(a.homePos.x) + Math.abs(a.homePos.z);
        const distB = Math.abs(b.homePos.x) + Math.abs(b.homePos.z);
        if (a.homePos.y === 1) {
          if (distA === 0 && distB !== 0) return 1;
          if (distB === 0 && distA !== 0) return -1;
        } else if (distA !== distB && (distA === 0 || distB === 0)) {
          return distA - distB;
        }
        const angA = Math.atan2(a.homePos.z, a.homePos.x);
        const angB = Math.atan2(b.homePos.z, b.homePos.x);
        return angA - angB;
      })
      .reverse();

    const total = Math.max(1, ordered.length - 1);
    let cumulativeDelay = 0;

    this.liftEntries = ordered.map((c, idx) => {
      const progress = idx / total;
      const delay = cumulativeDelay;
      // Deliberate initial lifts accelerating smoothly while keeping final pieces clearly visible flying upward
      const duration = 0.48 - 0.16 * Math.pow(progress, 0.72);
      const stepGap = 0.12 * (1 - 0.72 * Math.pow(progress, 0.75));
      cumulativeDelay += stepGap;

      // Lift high enough so even the bottom center piece exits the top of frame cleanly on all aspect ratios
      const startYOffset = 8.8 + (idx % 3) * 0.55;
      const tiltSeed = c.homePos.x * 2.7 + c.homePos.z * 3.1 + c.homePos.y * 1.9 + idx * 0.45;
      const startTiltX = Math.sin(tiltSeed) * 0.34;
      const startTiltZ = Math.cos(tiltSeed * 1.25) * 0.34;
      const targetQuat = this.snapQuaternionToGrid(c.group.quaternion);

      c.group.visible = true;
      c.group.position.copy(c.homePos).multiplyScalar(CELL);
      c.group.scale.setScalar(1);

      return {
        cubie: c,
        delay,
        elapsed: 0,
        duration,
        startYOffset,
        startTiltX,
        startTiltZ,
        targetQuat,
        landed: false,
      };
    });
  }

  /** Sync 3D cube sticker materials instantaneously to match logical StickerState[] */
  public syncStickers(stickers: StickerState[]) {
    // Cancel any active animation or pointer slice drag cleanly
    this.exitBlastMode(true);
    this.cancelLiftOut(false);
    this.cancelDropIn();
    this.finishActiveTurnImmediately();
    this.cancelSliceDrag();
    this.moveQueue = [];
    this.spiderCore.visible = false;

    // Reset all cubies back to canonical build-time grid so st.localNormal aligns 100%
    for (const c of this.cubies) {
      if (c.group.parent !== this.cubeRoot) {
        this.cubeRoot.attach(c.group);
      }
      c.homePos.copy(c.origHomePos);
      c.group.visible = true;
      c.group.quaternion.identity();
      c.group.scale.setScalar(1);
      c.group.position.copy(c.origHomePos).multiplyScalar(CELL);

      const ox = Math.round(c.origHomePos.x);
      const oy = Math.round(c.origHomePos.y);
      const oz = Math.round(c.origHomePos.z);

      for (const st of c.stickers) {
        const nx = Math.round(st.localNormal.x);
        const ny = Math.round(st.localNormal.y);
        const nz = Math.round(st.localNormal.z);
        const match = stickers.find(
          (s) =>
            s.pos.x === ox &&
            s.pos.y === oy &&
            s.pos.z === oz &&
            s.normal.x === nx &&
            s.normal.y === ny &&
            s.normal.z === nz
        );
        const color = match ? match.color : 'BLANK';
        st.mesh.material =
          st.isCenterCap && color !== 'BLANK'
            ? (this.centerTileMats[color] ?? this.tileMats.BLANK)
            : (this.tileMats[color] ?? this.tileMats.BLANK);
        st.mesh.userData.color = color;
        st.mesh.visible = true;
        st.mesh.matrixWorldNeedsUpdate = true;
      }
    }
  }

  public setTheme(theme: StudioTheme) {
    this.theme = theme;
    const isDark = theme === 'obsidian';
    const bgHex = isDark ? 0x0e1014 : 0xe7ecf5;
    this.scene.background = new THREE.Color(bgHex);
    (this.scene.fog as THREE.FogExp2).color.setHex(bgHex);
    (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = this.blastActive
      ? 0
      : isDark
      ? 0.58
      : 0.36;
    if (this.blastFloorAuraMesh) {
      (this.blastFloorAuraMesh.material as THREE.MeshBasicMaterial).opacity = isDark ? 0.42 : 0.22;
    }
    if (this.blastCageMat) {
      this.blastCageMat.color.setHex(isDark ? 0x94a3b8 : 0x64748b);
    }
    this.hemiLight.groundColor.setHex(isDark ? 0x1a1e28 : 0x9aa8bc);
    this.hemiLight.intensity = isDark ? 0.52 : 0.62;
    this.keyLight.intensity = isDark ? 1.12 : 0.96;
    this.rimLight.intensity = isDark ? 0.44 : 0.36;
    this.scene.environmentIntensity = isDark ? 0.2 : 0.22;
    this.renderer.toneMappingExposure = isDark ? 0.98 : 0.96;
  }

  public setFinish(finish: CubeFinish) {
    this.finish = finish;

    for (const c of PAINTED_COLORS) {
      const m1 = this.tileMats[c];
      const m2 = this.centerTileMats[c];
      for (const m of [m1, m2]) {
        if (finish === 'uv-gloss') {
          m.roughness = 0.48;
          m.metalness = 0.0;
          m.clearcoat = 0.0;
          m.reflectivity = 0.16;
          m.sheen = 0.0;
          m.bumpMap = null;
        } else if (finish === 'matte') {
          m.roughness = 0.68;
          m.metalness = 0.0;
          m.clearcoat = 0.0;
          m.reflectivity = 0.12;
          m.sheen = 0.0;
          m.bumpMap = null;
        } else {
          m.roughness = 0.44;
          m.metalness = 0.12;
          m.clearcoat = 0.12;
          m.clearcoatRoughness = 0.42;
          m.reflectivity = 0.25;
          m.sheen = 0.0;
          m.bumpMap = this.carbonTex;
          m.bumpScale = 0.012;
        }
        m.needsUpdate = true;
      }
    }
    this.bodyMat.roughness = finish === 'carbon' ? 0.45 : 0.62;
    this.bodyMat.metalness = finish === 'carbon' ? 0.18 : 0.04;
  }

  public setSpeed(speed: number) {
    this.speedSetting = THREE.MathUtils.clamp(speed, 0.35, 3.0);
  }

  public setInteractiveMode(mode: 'play' | 'paint' | 'view') {
    this.interactiveMode = mode;
  }

  public setFullPreviewMode(active: boolean) {
    if (this.fullPreviewMode === active) return;
    this.fullPreviewMode = active;
    if (!this.blastActive && !this.draggingSlice && !this.blastDraggingPiece) {
      this.setCameraPreset('iso');
    }
  }

  private getResponsiveDistMult(width: number, height: number): number {
    const aspect = width / Math.max(height, 1);
    const previewMult = this.fullPreviewMode && !this.blastActive ? 1.28 : 1.0;
    // Pull camera smoothly back on narrow/short mobile containers so the entire cube stays framed
    if (aspect < 1.05) {
      return THREE.MathUtils.clamp(1.06 + (1.05 - aspect) * 0.65, 1.06, 1.48) * previewMult;
    }
    if (height < 360) {
      return 1.24 * previewMult;
    }
    return 1.0 * previewMult;
  }

  public setCameraPreset(preset: 'iso' | 'front' | 'top' | 'back-left' | 'bottom') {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const mult = this.getResponsiveDistMult(width, height);
    switch (preset) {
      case 'iso':
        // Strictly 2-side default view: White Top (+Y) and Red Front (+Z) only
        this.camTargetPos = new THREE.Vector3(0, 5.2, 7.7).multiplyScalar(mult);
        break;
      case 'front':
        this.camTargetPos = new THREE.Vector3(0, 0.0, 8.6).multiplyScalar(mult);
        break;
      case 'top':
        this.camTargetPos = new THREE.Vector3(0, 8.6, 1.8).multiplyScalar(mult);
        break;
      case 'back-left':
        this.camTargetPos = new THREE.Vector3(-5.8, 3.8, -5.8).multiplyScalar(mult);
        break;
      case 'bottom':
        this.camTargetPos = new THREE.Vector3(0, -5.2, 7.7).multiplyScalar(mult);
        break;
    }
  }

  public enqueueMove(
    move: string,
    opts?: { speedMult?: number; silent?: boolean; onStart?: () => void; onComplete?: () => void }
  ) {
    const spec = parseMove(move);
    if (!spec) return;
    this.moveQueue.push({ move: spec.raw, ...opts });
  }

  public enqueueMoves(moves: string[], opts?: { speedMult?: number; silent?: boolean }) {
    for (const m of moves) {
      this.enqueueMove(m, opts);
    }
  }

  public clearQueue() {
    this.moveQueue = [];
  }

  private startNextQueuedMove(initialElapsed = 0) {
    if (this.activeTurn || this.moveQueue.length === 0) return;
    const item = this.moveQueue.shift()!;
    const spec = parseMove(item.move);
    if (!spec) return;

    const layerCubies = this.cubies.filter((c) =>
      spec.layers.includes(Math.round(c.homePos[spec.axis]))
    );

    this.pivotGroup.rotation.set(0, 0, 0);
    this.pivotGroup.quaternion.identity();
    for (const c of layerCubies) {
      this.pivotGroup.attach(c.group);
    }

    const baseDur = Math.abs(spec.turns) === 2 ? 0.29 : 0.21;
    const duration = Math.max(0.055, baseDur / (this.speedSetting * (item.speedMult ?? 1)));
    const elapsed = initialElapsed > 0 ? Math.min(initialElapsed, duration * 0.4) : 0;

    this.activeTurn = {
      spec,
      cubies: layerCubies,
      elapsed,
      duration,
      currentAngle: 0,
      targetAngle: spec.angle,
      silent: item.silent,
      onComplete: item.onComplete,
    };

    if (elapsed > 0) {
      const p = Math.min(1, elapsed / duration);
      const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      _axis.set(spec.axis === 'x' ? 1 : 0, spec.axis === 'y' ? 1 : 0, spec.axis === 'z' ? 1 : 0);
      this.pivotGroup.quaternion.setFromAxisAngle(_axis, spec.angle * eased);
    }

    item.onStart?.();

    if (!item.silent) {
      cubeAudio.playTurn(Math.abs(spec.turns) === 2 ? 1.25 : 0.95);
    }
  }

  private finalizeTurn(spec: MoveSpec, layerCubies: CubieEntry[], angle: number) {
    _axis.set(
      spec.axis === 'x' ? 1 : 0,
      spec.axis === 'y' ? 1 : 0,
      spec.axis === 'z' ? 1 : 0
    );
    this.pivotGroup.quaternion.setFromAxisAngle(_axis, angle);
    this.pivotGroup.updateMatrixWorld(true);

    for (const c of layerCubies) {
      this.cubeRoot.attach(c.group);
      // Re-quantize home grid coordinate cleanly to eliminate floating-point drift
      c.homePos.set(
        THREE.MathUtils.clamp(Math.round(c.group.position.x / CELL), -1, 1),
        THREE.MathUtils.clamp(Math.round(c.group.position.y / CELL), -1, 1),
        THREE.MathUtils.clamp(Math.round(c.group.position.z / CELL), -1, 1)
      );
      this.snapCubieToGrid(c);
    }

    this.pivotGroup.rotation.set(0, 0, 0);
    this.pivotGroup.quaternion.identity();
  }

  private finishActiveTurnImmediately() {
    if (!this.activeTurn) return;
    const t = this.activeTurn;
    this.finalizeTurn(t.spec, t.cubies, t.targetAngle);
    this.activeTurn = null;
  }

  // ---- Interactive Drag-to-Turn Raycasting ----
  private updateNDC(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private onPointerDown = (e: PointerEvent) => {
    if (
      e.button !== 0 ||
      this.dropActive ||
      this.liftActive ||
      this.liftHoldingEmpty ||
      this.blastRebuilding ||
      this.activeTurn ||
      this.moveQueue.length > 0
    ) {
      return;
    }

    this.updateNDC(e);
    this.raycaster.setFromCamera(_ndc, this.camera);

    // Interactive Blast Game Mode: grab any scattered piece on the floor!
    if (this.blastActive) {
      const unplacedMeshes: THREE.Object3D[] = [];
      const meshToPiece = new Map<THREE.Object3D, BlastPieceState>();
      for (const bp of this.blastPieces) {
        if (bp.placed) continue;
        bp.cubie.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            unplacedMeshes.push(obj);
            meshToPiece.set(obj, bp);
          }
        });
      }
      const hits = this.raycaster.intersectObjects(unplacedMeshes, false);
      if (hits.length > 0) {
        const hitPiece = meshToPiece.get(hits[0].object) ?? null;
        if (hitPiece) {
          this.blastDraggingPiece = hitPiece;
          this.blastSnapReady = false;
          hitPiece.vel.set(0, 0, 0);
          hitPiece.angVel.set(0, 0, 0);
          hitPiece.floorQuat.copy(hitPiece.cubie.group.quaternion);
          hitPiece.pos.y = Math.max(hitPiece.pos.y, BLAST_FLOOR_REST_LOCAL_Y + 0.38);
          hitPiece.cubie.group.position.copy(hitPiece.pos);
          hitPiece.cubie.group.scale.setScalar(1.08);

          // Show glowing X-ray target slot block in upper cube section for this piece
          this.blastGhostGroup.visible = true;
          this.blastGhostGroup.position.copy(hitPiece.targetPos);
          this.blastGhostGroup.quaternion.copy(hitPiece.targetQuat);
          this.blastGhostFillMat.color.setHex(0xf59e0b);
          this.blastGhostLineMat.color.setHex(0xfbbf24);
          this.blastGuideMat.color.setHex(0xf59e0b);
          this.blastGuideLine.visible = true;

          // Compute adaptive depth drag anchors from piece pickup world pos to target slot world pos
          this.blastDragPickupWorld.copy(hitPiece.pos).add(this.cubeRoot.position);
          this.blastDragTargetWorld.copy(hitPiece.targetPos).add(this.cubeRoot.position);
          const pScreen = this.blastDragPickupWorld.clone().project(this.camera);
          const tScreen = this.blastDragTargetWorld.clone().project(this.camera);
          this.blastDragSy0 = pScreen.y;
          this.blastDragSy1 = tScreen.y;

          this.controls.enabled = false;
          this.camTargetPos = null;
          this.renderer.domElement.setPointerCapture(e.pointerId);
          cubeAudio.playPieceLand(0.45, false);
          e.stopPropagation();
        }
      }
      return;
    }

    if (this.interactiveMode === 'paint') {
      const allStickers: THREE.Object3D[] = [];
      for (const c of this.cubies) {
        for (const st of c.stickers) allStickers.push(st.mesh);
      }
      const hits = this.raycaster.intersectObjects(allStickers, false);
      if (hits.length > 0) {
        const mesh = hits[0].object as THREE.Mesh;
        const cubie = mesh.userData.cubie as CubieEntry;
        const localNormal = mesh.userData.localNormal as THREE.Vector3;
        // Convert local normal to world axis normal on cubeRoot
        _quat.copy(cubie.group.quaternion);
        _hitNormal.copy(localNormal).applyQuaternion(_quat);
        const worldNormal = {
          x: Math.round(_hitNormal.x),
          y: Math.round(_hitNormal.y),
          z: Math.round(_hitNormal.z),
        };
        const pos = {
          x: Math.round(cubie.homePos.x),
          y: Math.round(cubie.homePos.y),
          z: Math.round(cubie.homePos.z),
        };
        this.callbacks.onStickerPicked?.(pos, worldNormal);
        e.stopPropagation();
      }
      return;
    }

    if (this.interactiveMode !== 'play') return;

    const hits = this.raycaster.intersectObject(this.proxyCube, false);
    if (hits.length === 0) return;

    const hit = hits[0];
    if (!hit.face) return;

    this.draggingSlice = true;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.dragHitPoint.copy(hit.point);
    this.dragHitNormal.copy(hit.face.normal).round();
    this.dragLockedAxis = null;
    this.dragLockedMove = null;
    this.dragLayerCubies = [];
    this.dragAngle = 0;

    // Identify nearest cubie grid coord from hit point
    const inv = this.dragHitPoint.clone().divideScalar(CELL);
    this.dragCubiePos.set(
      THREE.MathUtils.clamp(Math.round(inv.x), -1, 1),
      THREE.MathUtils.clamp(Math.round(inv.y), -1, 1),
      THREE.MathUtils.clamp(Math.round(inv.z), -1, 1)
    );
    // Keep face coordinate locked to outer layer
    if (Math.abs(this.dragHitNormal.x) > 0.5) this.dragCubiePos.x = Math.sign(this.dragHitNormal.x);
    if (Math.abs(this.dragHitNormal.y) > 0.5) this.dragCubiePos.y = Math.sign(this.dragHitNormal.y);
    if (Math.abs(this.dragHitNormal.z) > 0.5) this.dragCubiePos.z = Math.sign(this.dragHitNormal.z);

    this.controls.enabled = false;
    this.camTargetPos = null;
    this.renderer.domElement.setPointerCapture(e.pointerId);
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.blastActive && this.blastDraggingPiece) {
      this.updateNDC(e);
      this.raycaster.setFromCamera(_ndc, this.camera);

      // Interpolate drag plane depth smoothly from floor pickup toward the upper target slot as user drags up
      const dySpan = Math.max(0.08, this.blastDragSy1 - this.blastDragSy0);
      const depthT = THREE.MathUtils.clamp((_ndc.y - this.blastDragSy0) / dySpan, 0, 1);
      _v1.lerpVectors(this.blastDragPickupWorld, this.blastDragTargetWorld, depthT);

      const camForward = _v2.copy(this.camera.position).sub(_v1).normalize();
      this.blastDragPlane.setFromNormalAndCoplanarPoint(camForward, _v1);

      if (this.raycaster.ray.intersectPlane(this.blastDragPlane, _v3)) {
        _v3.sub(this.cubeRoot.position);
        const bp = this.blastDraggingPiece;
        bp.pos.x = THREE.MathUtils.clamp(_v3.x, -this.blastXBound * 1.25, this.blastXBound * 1.25);
        bp.pos.y = THREE.MathUtils.clamp(_v3.y, BLAST_FLOOR_REST_LOCAL_Y + 0.12, 2.8);
        bp.pos.z = THREE.MathUtils.clamp(_v3.z, -2.4, 2.6);

        // Check both 3D proximity and visual screen alignment for effortless snap into target block
        const dist3D = bp.pos.distanceTo(bp.targetPos);
        const pieceNdc = bp.pos.clone().add(this.cubeRoot.position).project(this.camera);
        const targetNdc = this.blastDragTargetWorld.clone().project(this.camera);
        const distNdc = Math.hypot(pieceNdc.x - targetNdc.x, pieceNdc.y - targetNdc.y);

        const isNearSlot =
          bp.pos.y > BLAST_FLOOR_REST_LOCAL_Y + 0.65 &&
          (dist3D < 1.48 || (distNdc < 0.16 && depthT > 0.45));
        this.blastSnapReady = isNearSlot;

        if (isNearSlot) {
          bp.cubie.group.position.lerpVectors(bp.pos, bp.targetPos, 0.78);
          bp.cubie.group.quaternion.slerp(bp.targetQuat, 0.65);
          bp.cubie.group.scale.setScalar(1.02);
          this.blastGhostFillMat.color.setHex(0x22c55e);
          this.blastGhostLineMat.color.setHex(0x4ade80);
          this.blastGuideMat.color.setHex(0x22c55e);
        } else {
          bp.cubie.group.position.copy(bp.pos);
          bp.cubie.group.quaternion.slerpQuaternions(bp.floorQuat, bp.targetQuat, depthT * 0.85);
          bp.cubie.group.scale.setScalar(1.08);
          this.blastGhostFillMat.color.setHex(0xf59e0b);
          this.blastGhostLineMat.color.setHex(0xfbbf24);
          this.blastGuideMat.color.setHex(0xf59e0b);
        }
      }
      return;
    }

    if (!this.draggingSlice) return;
    const dx = e.clientX - this.dragStartX;
    const dy = e.clientY - this.dragStartY;
    const dist = Math.hypot(dx, dy);

    if (!this.dragLockedAxis && dist > 9) {
      // Compute the two tangent axes orthogonal to the hit face normal
      const axes: Array<'x' | 'y' | 'z'> = ['x', 'y', 'z'];
      const tangentAxes = axes.filter((ax) => Math.abs(this.dragHitNormal[ax]) < 0.5);

      _camRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
      _camUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);

      // Find which tangent axis best matches mouse drag vector in screen space
      let bestScore = -1;
      let chosenMoveTangent: 'x' | 'y' | 'z' = tangentAxes[0];
      let chosenRotAxis: 'x' | 'y' | 'z' = tangentAxes[1];

      for (let i = 0; i < 2; i++) {
        const moveAx = tangentAxes[i];
        const rotAx = tangentAxes[1 - i];
        _v1.set(moveAx === 'x' ? 1 : 0, moveAx === 'y' ? 1 : 0, moveAx === 'z' ? 1 : 0);
        const sx = _v1.dot(_camRight);
        const sy = -_v1.dot(_camUp);
        const len = Math.hypot(sx, sy) || 1;
        const score = Math.abs((dx / dist) * (sx / len) + (dy / dist) * (sy / len));
        if (score > bestScore) {
          bestScore = score;
          chosenMoveTangent = moveAx;
          chosenRotAxis = rotAx;
          this.dragScreenTangent.set(sx / len, sy / len);
        }
      }

      // Compute exact right-hand rotation sign when dragging +moveTangent at dragHitNormal
      _v1.set(
        chosenMoveTangent === 'x' ? 1 : 0,
        chosenMoveTangent === 'y' ? 1 : 0,
        chosenMoveTangent === 'z' ? 1 : 0
      );
      _v2.crossVectors(this.dragHitNormal, _v1); // r x v = angular velocity axis direction
      _v3.set(
        chosenRotAxis === 'x' ? 1 : 0,
        chosenRotAxis === 'y' ? 1 : 0,
        chosenRotAxis === 'z' ? 1 : 0
      );
      const sign = Math.sign(_v2.dot(_v3)) || 1;
      const layer = Math.round(this.dragCubiePos[chosenRotAxis]);

      this.dragLockedAxis = chosenRotAxis;
      this.dragLockedMove = {
        raw: '',
        base: '',
        axis: chosenRotAxis,
        layers: [layer],
        turns: sign,
        angle: (Math.PI / 2) * sign,
      };
      this.dragLayerCubies = this.cubies.filter((c) => Math.round(c.homePos[chosenRotAxis]) === layer);
      this.pivotGroup.rotation.set(0, 0, 0);
      this.pivotGroup.quaternion.identity();
      for (const c of this.dragLayerCubies) this.pivotGroup.attach(c.group);
    }

    if (this.dragLockedAxis && this.dragLockedMove) {
      const proj = dx * this.dragScreenTangent.x + dy * this.dragScreenTangent.y;
      const rotRad = (proj / 135) * (Math.PI / 2) * this.dragLockedMove.turns;
      this.dragAngle = THREE.MathUtils.clamp(rotRad, -Math.PI * 0.85, Math.PI * 0.85);
      _axis.set(
        this.dragLockedAxis === 'x' ? 1 : 0,
        this.dragLockedAxis === 'y' ? 1 : 0,
        this.dragLockedAxis === 'z' ? 1 : 0
      );
      this.pivotGroup.quaternion.setFromAxisAngle(_axis, this.dragAngle);
    }
  };

  private resolveMoveName(axis: 'x' | 'y' | 'z', layer: number, quarterTurns: number): string {
    const q = quarterTurns >= 0 ? 1 : -1;
    if (axis === 'x') {
      if (layer === 1) return q === -1 ? 'R' : "R'";
      if (layer === -1) return q === 1 ? 'L' : "L'";
      return q === 1 ? 'M' : "M'";
    }
    if (axis === 'y') {
      if (layer === 1) return q === -1 ? 'U' : "U'";
      if (layer === -1) return q === 1 ? 'D' : "D'";
      return q === 1 ? 'E' : "E'";
    }
    if (layer === 1) return q === -1 ? 'F' : "F'";
    if (layer === -1) return q === 1 ? 'B' : "B'";
    return q === -1 ? 'S' : "S'";
  }

  private onPointerUp = (e: PointerEvent) => {
    if (this.blastActive && this.blastDraggingPiece) {
      const bp = this.blastDraggingPiece;
      this.blastDraggingPiece = null;
      this.blastGhostGroup.visible = false;
      this.blastGuideLine.visible = false;
      this.controls.enabled = true;
      try {
        this.renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if already released
      }

      if (this.blastSnapReady) {
        this.blastSnapReady = false;
        bp.placed = true;
        bp.snapPop = 1;
        bp.pos.copy(bp.targetPos);
        bp.vel.set(0, 0, 0);
        bp.angVel.set(0, 0, 0);
        bp.cubie.group.position.copy(bp.targetPos);
        bp.cubie.group.quaternion.copy(bp.targetQuat);
        bp.cubie.group.scale.setScalar(1.18);
        bp.shadowMesh.visible = false;

        // Flash celebratory snap pulse ring at the placed slot
        this.blastSnapPulseElapsed = 0;
        this.blastSnapPulseMesh.visible = true;
        this.blastSnapPulseMesh.position.copy(bp.targetPos);
        this.blastSnapPulseMesh.quaternion.copy(this.camera.quaternion);
        this.blastSnapPulseMesh.scale.setScalar(0.65);
        this.blastSnapPulseMat.opacity = 0.92;

        const placedCount = this.blastPieces.filter((p) => p.placed).length;
        const total = this.blastPieces.length;
        cubeAudio.playPieceLand(placedCount / Math.max(1, total), placedCount === total);
        this.callbacks.onBlastStateChange?.({ active: true, placed: placedCount, total });

        if (placedCount >= total) {
          cubeAudio.playSolvedChord();
          cubeAudio.playPartyPopper();
          this.triggerConfettiBurst();
          this.callbacks.onBlastComplete?.();
          this.exitBlastMode(true);
          this.setCameraPreset('iso');
        }
      } else {
        // Release gently onto the floor at dragged location so user can slide/arrange pieces
        bp.cubie.group.scale.setScalar(1);
        bp.vel.set(0, -1.8, 0);
        bp.angVel.set(0, 0, 0);
        bp.pos.x = THREE.MathUtils.clamp(bp.pos.x, -this.blastXBound, this.blastXBound);
        bp.pos.z = THREE.MathUtils.clamp(bp.pos.z, this.blastZMin, this.blastZMax);
      }
      return;
    }

    if (!this.draggingSlice) return;
    this.draggingSlice = false;
    this.controls.enabled = true;
    try {
      this.renderer.domElement.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }

    if (this.dragLockedAxis && this.dragLockedMove && this.dragLayerCubies.length > 0) {
      const snappedSteps = Math.abs(this.dragAngle) > 0.28 ? Math.sign(this.dragAngle) : 0;
      const targetAngle = snappedSteps * (Math.PI / 2);
      const axis = this.dragLockedAxis;
      const layer = this.dragLockedMove.layers[0];
      const spec: MoveSpec = {
        raw: snappedSteps !== 0 ? this.resolveMoveName(axis, layer, snappedSteps) : '',
        base: '',
        axis,
        layers: [layer],
        turns: snappedSteps,
        angle: targetAngle,
      };

      this.activeTurn = {
        spec,
        cubies: this.dragLayerCubies,
        elapsed: 0,
        duration: 0.14,
        currentAngle: this.dragAngle,
        targetAngle,
        silent: true,
      };
      if (snappedSteps !== 0) {
        cubeAudio.playTurn(1.0);
        this.callbacks.onMoveApplied?.(spec.raw);
      }
    }

    this.dragLockedAxis = null;
    this.dragLockedMove = null;
    this.dragLayerCubies = [];
  };

  private applyRendererSize() {
    if (this.disposed) return;
    if (this.container.clientWidth === 0 || this.container.clientHeight === 0) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    if (this.recordingMode) {
      // Upscale internal WebGL drawing buffer to Full HD (1080p+) while keeping CSS 100% layout
      const minSide = 1080;
      const maxLongSide = 2560;
      let targetW: number;
      let targetH: number;
      if (aspect >= 1) {
        targetH = minSide;
        targetW = Math.round(targetH * aspect);
        if (targetW > maxLongSide) {
          targetW = maxLongSide;
          targetH = Math.round(targetW / aspect);
        }
      } else {
        targetW = minSide;
        targetH = Math.round(targetW / aspect);
        if (targetH > maxLongSide) {
          targetH = maxLongSide;
          targetW = Math.round(targetH * aspect);
        }
      }
      targetW = Math.max(2, targetW - (targetW % 2));
      targetH = Math.max(2, targetH - (targetH % 2));
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(targetW, targetH, false);
    } else {
      this.renderer.setPixelRatio(this.getTargetPixelRatio());
      this.renderer.setSize(width, height, false);
    }
  }

  public setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
      this.frameId = 0;
    } else if (!this.disposed && !this.contextLost && document.visibilityState !== 'hidden') {
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
      this.lastFrameTime = performance.now();
      this.onResize();
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private onVisibilityChange = () => {
    if (this.disposed) return;
    if (document.visibilityState === 'hidden') {
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
      this.frameId = 0;
    } else if (!this.paused && !this.contextLost && this.frameId === 0) {
      this.lastFrameTime = performance.now();
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public setRecordingMode(active: boolean) {
    this.recordingMode = active;
    if (active) {
      this.scene.background = null;
      this.scene.fog = null;
      this.renderer.setClearColor(0x000000, 0);
    } else {
      const isDark = this.theme === 'obsidian';
      const bgHex = isDark ? 0x0e1014 : 0xe7ecf5;
      this.scene.fog = new THREE.FogExp2(bgHex, 0.024);
      this.setTheme(this.theme);
    }
    this.applyRendererSize();
    if (!this.contextLost && !this.disposed) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private onResize = () => {
    if (this.disposed) return;
    if (this.container.clientWidth === 0 || this.container.clientHeight === 0) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    const aspect = width / height;
    this.applyRendererSize();

    // Re-frame camera gently when switching between desktop landscape and mobile container
    if (Math.abs(aspect - this.lastAspect) > 0.2 && !this.draggingSlice && !this.blastDraggingPiece) {
      if (this.blastActive) {
        const mult = this.getResponsiveDistMult(width, height);
        this.blastXBound = aspect < 0.85 ? 2.15 : aspect < 1.2 ? 2.85 : 3.65;
        this.camTargetLook.set(0, -0.38, 0);
        this.camTargetPos = new THREE.Vector3(0, 3.65 * mult, 11.4 * mult);
      } else {
        this.setCameraPreset('iso');
      }
    }
    this.lastAspect = aspect;
  };

  private bindEvents() {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.onResize());
      this.resizeObserver.observe(this.container);
    }
    requestAnimationFrame(() => this.onResize());
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('pointercancel', this.onPointerUp);
  }

  private tick = () => {
    if (this.disposed || this.paused) {
      this.frameId = 0;
      return;
    }
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      this.frameId = 0;
      return;
    }
    if (this.container.clientWidth === 0 || this.container.clientHeight === 0) {
      this.frameId = window.setTimeout(this.tick, 180);
      return;
    }
    const now = performance.now();
    const dt = Math.min((now - this.lastFrameTime) / 1000, 0.05);
    this.lastFrameTime = now;
    this.elapsedClock += dt;

    // Gentle hover levitation (pause softly during drop-in, lift-out, or Blast Game)
    if (this.blastActive) {
      if (this.blastShakeTimer > 0) {
        this.blastShakeTimer = Math.max(0, this.blastShakeTimer - dt);
        const amp = (this.blastShakeTimer / 0.26) * 0.14;
        this.cubeRoot.position.set(
          Math.sin(this.elapsedClock * 58) * amp,
          BLAST_CUBE_ROOT_Y + Math.cos(this.elapsedClock * 64) * amp,
          0
        );
      } else {
        this.cubeRoot.position.x = THREE.MathUtils.damp(this.cubeRoot.position.x, 0, 14, dt);
        this.cubeRoot.position.y = THREE.MathUtils.damp(this.cubeRoot.position.y, BLAST_CUBE_ROOT_Y, 12, dt);
      }

      this.blastSoundCooldown = Math.max(0, this.blastSoundCooldown - dt);

      // Animate blast shockwave ring
      if (this.blastShockElapsed >= 0) {
        this.blastShockElapsed += dt;
        const sp = Math.min(1, this.blastShockElapsed / 0.42);
        this.blastShockwaveMesh.scale.setScalar(THREE.MathUtils.lerp(0.6, 8.8, 1 - Math.pow(1 - sp, 3)));
        this.blastShockwaveMat.opacity = 0.85 * (1 - sp);
        if (sp >= 1) {
          this.blastShockElapsed = -1;
          this.blastShockwaveMesh.visible = false;
        }
      }

      // Animate emerald snap confirmation pulse ring
      if (this.blastSnapPulseElapsed >= 0) {
        this.blastSnapPulseElapsed += dt;
        const sp = Math.min(1, this.blastSnapPulseElapsed / 0.28);
        this.blastSnapPulseMesh.scale.setScalar(THREE.MathUtils.lerp(0.65, 1.9, 1 - Math.pow(1 - sp, 2)));
        this.blastSnapPulseMat.opacity = 0.92 * (1 - sp);
        if (sp >= 1) {
          this.blastSnapPulseElapsed = -1;
          this.blastSnapPulseMesh.visible = false;
        }
      }

      if (this.blastRebuilding) {
        this.blastRebuildElapsed += dt;
        const p = Math.min(1, this.blastRebuildElapsed / 0.56);
        const eased = 1 - Math.pow(1 - p, 3);
        for (const bp of this.blastPieces) {
          if (bp.placed) {
            if (bp.snapPop > 0) {
              bp.snapPop = Math.max(0, bp.snapPop - dt * 8);
              bp.cubie.group.scale.setScalar(1 + bp.snapPop * 0.18);
            }
            continue;
          }
          if (bp.rebuildStartPos && bp.rebuildStartQuat) {
            bp.cubie.group.position.lerpVectors(bp.rebuildStartPos, bp.targetPos, eased);
            bp.cubie.group.quaternion.slerpQuaternions(bp.rebuildStartQuat, bp.targetQuat, eased);
            const startS = bp.rebuildStartScale ?? 1;
            bp.cubie.group.scale.setScalar(THREE.MathUtils.lerp(startS, 1, eased));
            (bp.shadowMesh.material as THREE.MeshBasicMaterial).opacity = 0.45 * (1 - eased);
          }
          if (p >= 1) {
            bp.placed = true;
            bp.pos.copy(bp.targetPos);
            this.snapCubieToGrid(bp.cubie, bp.targetQuat);
            bp.shadowMesh.visible = false;
          }
        }
        if (p >= 1) {
          cubeAudio.playSolvedChord();
          cubeAudio.playPartyPopper();
          this.triggerConfettiBurst();
          this.callbacks.onBlastComplete?.();
          this.exitBlastMode(true);
          this.setCameraPreset('iso');
        }
      } else {
        const GRAVITY = -21.0;
        for (let i = 0; i < this.blastPieces.length; i++) {
          const bp = this.blastPieces[i];
          if (bp.placed) {
            if (bp.snapPop > 0) {
              bp.snapPop = Math.max(0, bp.snapPop - dt * 6.5);
              bp.cubie.group.scale.setScalar(1 + bp.snapPop * 0.18);
            }
            continue;
          }

          if (bp !== this.blastDraggingPiece) {
            bp.vel.y += GRAVITY * dt;
            bp.pos.addScaledVector(bp.vel, dt);

            if (bp.pos.x < -this.blastXBound) {
              bp.pos.x = -this.blastXBound;
              bp.vel.x = Math.abs(bp.vel.x) * 0.45;
            } else if (bp.pos.x > this.blastXBound) {
              bp.pos.x = this.blastXBound;
              bp.vel.x = -Math.abs(bp.vel.x) * 0.45;
            }
            if (bp.pos.z < this.blastZMin) {
              bp.pos.z = this.blastZMin;
              bp.vel.z = Math.abs(bp.vel.z) * 0.45;
            } else if (bp.pos.z > this.blastZMax) {
              bp.pos.z = this.blastZMax;
              bp.vel.z = -Math.abs(bp.vel.z) * 0.45;
            }

            if (bp.pos.y <= BLAST_FLOOR_REST_LOCAL_Y) {
              bp.pos.y = BLAST_FLOOR_REST_LOCAL_Y;
              if (Math.abs(bp.vel.y) > 1.45) {
                bp.vel.y = -bp.vel.y * 0.34;
                bp.vel.x *= 0.7;
                bp.vel.z *= 0.7;
                bp.angVel.multiplyScalar(0.5);
                if (bp.bounces < 1 && this.blastSoundCooldown <= 0) {
                  bp.bounces++;
                  this.blastSoundCooldown = 0.045;
                  cubeAudio.playPieceLand(0.15 + (i % 6) * 0.08, false);
                }
              } else {
                bp.vel.y = 0;
                const dampXZ = Math.exp(-9 * dt);
                bp.vel.x *= dampXZ;
                bp.vel.z *= dampXZ;
                bp.angVel.multiplyScalar(Math.exp(-10 * dt));
              }
            }

            bp.cubie.group.position.copy(bp.pos);
            if (bp.angVel.lengthSq() > 0.002) {
              _quat.setFromEuler(
                new THREE.Euler(bp.angVel.x * dt, bp.angVel.y * dt, bp.angVel.z * dt)
              );
              bp.cubie.group.quaternion.multiply(_quat).normalize();
            }
          }

          // Keep soft ground contact shadow synchronized directly under this piece on the studio floor
          const heightAboveFloor = Math.max(0, bp.pos.y - BLAST_FLOOR_REST_LOCAL_Y);
          const shadowFade = THREE.MathUtils.clamp(1 - heightAboveFloor * 0.38, 0, 1);
          bp.shadowMesh.visible = shadowFade > 0.02;
          bp.shadowMesh.position.set(bp.pos.x, BLAST_WORLD_FLOOR_Y + 0.01, bp.pos.z);
          bp.shadowMesh.scale.setScalar(1.0 + heightAboveFloor * 0.14);
          (bp.shadowMesh.material as THREE.MeshBasicMaterial).opacity =
            (this.theme === 'obsidian' ? 0.62 : 0.42) * shadowFade;
        }

        // Gentle XZ floor collision & separation so floor pieces spread cleanly and bump naturally
        for (let i = 0; i < this.blastPieces.length; i++) {
          const a = this.blastPieces[i];
          if (a.placed || a.pos.y > BLAST_FLOOR_REST_LOCAL_Y + 0.55) continue;
          for (let j = i + 1; j < this.blastPieces.length; j++) {
            const b = this.blastPieces[j];
            if (b.placed || b.pos.y > BLAST_FLOOR_REST_LOCAL_Y + 0.55) continue;
            const dx = b.pos.x - a.pos.x;
            const dz = b.pos.z - a.pos.z;
            const distSq = dx * dx + dz * dz;
            const minSep = 1.08;
            if (distSq > 0.0001 && distSq < minSep * minSep) {
              const dist = Math.sqrt(distSq);
              const push = ((minSep - dist) / dist) * 0.32;
              if (a !== this.blastDraggingPiece) {
                a.pos.x = THREE.MathUtils.clamp(a.pos.x - dx * push, -this.blastXBound, this.blastXBound);
                a.pos.z = THREE.MathUtils.clamp(a.pos.z - dz * push, this.blastZMin, this.blastZMax);
              }
              if (b !== this.blastDraggingPiece) {
                b.pos.x = THREE.MathUtils.clamp(b.pos.x + dx * push, -this.blastXBound, this.blastXBound);
                b.pos.z = THREE.MathUtils.clamp(b.pos.z + dz * push, this.blastZMin, this.blastZMax);
              }
            }
          }
        }

        // Pulse target block outline & update guide tether line while dragging
        if (this.blastDraggingPiece && this.blastGhostGroup.visible) {
          const pulse = 1 + Math.sin(this.elapsedClock * 8.5) * 0.05;
          this.blastGhostGroup.scale.setScalar(pulse);
          const posAttr = this.blastGuideGeo.attributes.position as THREE.BufferAttribute;
          const dp = this.blastDraggingPiece.cubie.group.position;
          const tp = this.blastDraggingPiece.targetPos;
          posAttr.setXYZ(0, dp.x, dp.y, dp.z);
          posAttr.setXYZ(1, tp.x, tp.y, tp.z);
          posAttr.needsUpdate = true;
        }
      }
    } else if (this.liftActive) {
      this.cubeRoot.position.y = THREE.MathUtils.damp(this.cubeRoot.position.y, 0, 12, dt);
      this.liftElapsed += dt;
      const total = Math.max(1, this.liftEntries.length - 1);
      let allLifted = true;
      let liftedCount = 0;

      for (let i = 0; i < this.liftEntries.length; i++) {
        const entry = this.liftEntries[i];
        if (entry.landed) {
          liftedCount++;
          continue;
        }
        const localT = this.liftElapsed - entry.delay;
        if (localT <= 0) {
          allLifted = false;
          entry.cubie.group.visible = true;
          entry.cubie.group.position.copy(entry.cubie.homePos).multiplyScalar(CELL);
          entry.cubie.group.quaternion.copy(entry.targetQuat);
          entry.cubie.group.scale.setScalar(1);
          continue;
        }

        if (!this.liftSoundPlayed[i]) {
          this.liftSoundPlayed[i] = true;
          cubeAudio.playPieceLift(i / total, i === 0);
        }

        const p = Math.min(1, localT / entry.duration);
        let yFactor: number;
        if (p < 0.14) {
          const ap = p / 0.14;
          yFactor = -Math.sin(ap * Math.PI) * 0.025;
        } else {
          const up = (p - 0.14) / 0.86;
          yFactor = Math.pow(up, 2.35);
        }

        const liftEase = p < 0.14 ? 0 : Math.pow((p - 0.14) / 0.86, 1.8);
        const s = THREE.MathUtils.lerp(1.0, 0.76, liftEase);
        entry.cubie.group.visible = p < 1;
        entry.cubie.group.position.set(
          entry.cubie.homePos.x * CELL,
          entry.cubie.homePos.y * CELL + entry.startYOffset * yFactor,
          entry.cubie.homePos.z * CELL
        );
        entry.cubie.group.scale.setScalar(s);

        _quat.setFromEuler(
          new THREE.Euler(entry.startTiltX * liftEase, 0, entry.startTiltZ * liftEase)
        );
        entry.cubie.group.quaternion.copy(entry.targetQuat).multiply(_quat);

        if (p >= 1) {
          entry.landed = true;
          entry.cubie.group.visible = false;
          liftedCount++;
        } else {
          allLifted = false;
        }
      }

      const remainProgress = 1 - liftedCount / Math.max(1, this.liftEntries.length);
      this.shadowMesh.scale.setScalar(0.32 + remainProgress * 0.68);
      const sm = this.shadowMesh.material as THREE.MeshBasicMaterial;
      const targetShadowOp = this.theme === 'obsidian' ? 0.65 : 0.42;
      sm.opacity = targetShadowOp * remainProgress;

      if (allLifted) {
        this.liftActive = false;
        this.liftHoldingEmpty = true;
        sm.opacity = 0;
        const done = this.liftOnComplete;
        this.liftOnComplete = null;
        this.liftHoldTimer = window.setTimeout(() => {
          this.liftHoldTimer = null;
          done?.();
        }, 260);
      }
    } else if (this.liftHoldingEmpty) {
      // Hold empty stage briefly while final outro frames flush into video encoder
    } else if (this.dropActive) {
      this.cubeRoot.position.y = THREE.MathUtils.damp(this.cubeRoot.position.y, 0, 12, dt);
      this.dropElapsed += dt;
      let allLanded = true;
      let landedCount = 0;

      for (let i = 0; i < this.dropEntries.length; i++) {
        const entry = this.dropEntries[i];
        if (entry.landed) {
          landedCount++;
          continue;
        }
        const localT = this.dropElapsed - entry.delay;
        if (localT <= 0) {
          allLanded = false;
          entry.cubie.group.visible = false;
          continue;
        }

        entry.cubie.group.visible = true;
        const p = Math.min(1, localT / entry.duration);
        let yFactor: number;
        if (p < 0.72) {
          const fp = p / 0.72;
          yFactor = 1 - fp * fp * fp;
        } else {
          const sp = (p - 0.72) / 0.28;
          yFactor = -Math.sin(sp * Math.PI) * 0.048 * (1 - sp * 0.55);
          if (!this.dropSoundPlayed[i]) {
            this.dropSoundPlayed[i] = true;
            const total = Math.max(1, this.dropEntries.length - 1);
            cubeAudio.playPieceLand(i / total, i === this.dropEntries.length - 1);
          }
        }

        const settleEase = 1 - Math.pow(1 - Math.min(1, p / 0.78), 3);
        const s = THREE.MathUtils.lerp(0.8, 1.0, settleEase);
        entry.cubie.group.position.set(
          entry.cubie.homePos.x * CELL,
          entry.cubie.homePos.y * CELL + entry.startYOffset * yFactor,
          entry.cubie.homePos.z * CELL
        );
        entry.cubie.group.scale.setScalar(s);

        const tiltRemain = 1 - settleEase;
        _quat.setFromEuler(
          new THREE.Euler(entry.startTiltX * tiltRemain, 0, entry.startTiltZ * tiltRemain)
        );
        entry.cubie.group.quaternion.copy(entry.targetQuat).multiply(_quat);

        if (p >= 1) {
          entry.landed = true;
          landedCount++;
          entry.cubie.group.visible = true;
          entry.cubie.group.position.copy(entry.cubie.homePos).multiplyScalar(CELL);
          entry.cubie.group.quaternion.copy(entry.targetQuat);
          entry.cubie.group.scale.setScalar(1);
        } else {
          allLanded = false;
        }
      }

      const shadowProgress = landedCount / Math.max(1, this.dropEntries.length);
      this.shadowMesh.scale.setScalar(0.35 + shadowProgress * 0.65);
      const sm = this.shadowMesh.material as THREE.MeshBasicMaterial;
      const targetShadowOp = this.theme === 'obsidian' ? 0.65 : 0.42;
      sm.opacity = targetShadowOp * (0.14 + shadowProgress * 0.86);

      if (allLanded) {
        this.dropActive = false;
        this.dropEntries = [];
        sm.opacity = targetShadowOp;
        const doneCb = this.dropOnComplete;
        this.dropOnComplete = null;
        if (doneCb) {
          doneCb();
        }
      }
    } else {
      this.cubeRoot.position.y = Math.sin(this.elapsedClock * 1.45) * 0.068;
      const shadowScale = 1 - Math.sin(this.elapsedClock * 1.45) * 0.032;
      this.shadowMesh.scale.setScalar(shadowScale);
    }

    if (!this.blastActive) {
      this.spiderCore.visible = false;
    }

    // Animate 3D Confetti Particles with air drag, fluttering drift, and smooth per-particle scale fade
    if (this.confettiGroup.visible && this.confettiParticles.length > 0) {
      const GRAVITY = -5.8;
      let activeCount = 0;
      for (const cp of this.confettiParticles) {
        cp.life += dt;
        if (cp.life >= cp.maxLife) {
          cp.mesh.visible = false;
          continue;
        }
        activeCount++;
        const damp = Math.exp(-cp.drag * dt);
        cp.vel.multiplyScalar(damp);
        cp.vel.y += GRAVITY * dt;
        cp.wobblePhase += cp.wobbleFreq * dt;

        cp.mesh.position.x += (cp.vel.x + Math.sin(cp.wobblePhase) * cp.wobbleAmp) * dt;
        cp.mesh.position.y += cp.vel.y * dt;
        cp.mesh.position.z += (cp.vel.z + Math.cos(cp.wobblePhase * 0.8) * cp.wobbleAmp * 0.5) * dt;
        cp.mesh.rotation.x += cp.angVel.x * dt;
        cp.mesh.rotation.y += cp.angVel.y * dt;
        cp.mesh.rotation.z += cp.angVel.z * dt;

        const progress = cp.life / cp.maxLife;
        const shrink = progress > 0.7 ? Math.max(0.01, 1 - (progress - 0.7) / 0.3) : 1;
        cp.mesh.scale.copy(cp.baseScale).multiplyScalar(shrink);
      }
      if (activeCount === 0) {
        this.confettiGroup.visible = false;
      }
    }

    // Smooth camera preset transition
    if (this.camTargetPos) {
      this.camera.position.lerp(this.camTargetPos, 1 - Math.exp(-7 * dt));
      this.controls.target.lerp(this.camTargetLook, 1 - Math.exp(-7 * dt));
      if (this.camera.position.distanceTo(this.camTargetPos) < 0.03) {
        this.camTargetPos = null;
      }
    }

    // Start next queued move if idle
    if (
      !this.blastActive &&
      !this.dropActive &&
      !this.liftActive &&
      !this.liftHoldingEmpty &&
      !this.activeTurn &&
      !this.draggingSlice &&
      this.moveQueue.length > 0
    ) {
      this.startNextQueuedMove();
    }

    // Advance active turn animation with smooth continuous easing
    if (this.activeTurn) {
      const t = this.activeTurn;
      t.elapsed += dt;
      const p = Math.min(1, t.elapsed / t.duration);
      const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      const ang = THREE.MathUtils.lerp(t.currentAngle, t.targetAngle, eased);

      _axis.set(
        t.spec.axis === 'x' ? 1 : 0,
        t.spec.axis === 'y' ? 1 : 0,
        t.spec.axis === 'z' ? 1 : 0
      );
      this.pivotGroup.quaternion.setFromAxisAngle(_axis, ang);

      if (p >= 1) {
        const overflow = Math.max(0, t.elapsed - t.duration);
        this.finalizeTurn(t.spec, t.cubies, t.targetAngle);
        const cb = t.onComplete;
        const wasSilent = t.silent;
        const raw = t.spec.raw;
        this.activeTurn = null;
        if (!wasSilent && raw) {
          this.callbacks.onMoveApplied?.(raw);
        }
        cb?.();
        if (
          this.moveQueue.length > 0 &&
          !this.dropActive &&
          !this.liftActive &&
          !this.liftHoldingEmpty &&
          !this.draggingSlice
        ) {
          this.startNextQueuedMove(overflow);
        } else if (this.moveQueue.length === 0) {
          this.callbacks.onQueueEmpty?.();
        }
      }
    }

    // Animate 3D finger trick guide dot sliding cleanly along curved path
    if (this.trickCurve && this.fingerGuideGroup.visible) {
      this.trickPhase = (this.trickPhase + dt * 0.92) % 1;
      const easedPhase = this.trickPhase < 0.85 ? this.trickPhase / 0.85 : 1;
      this.trickCurve.getPoint(easedPhase, _v1);
      this.trickDot.position.copy(_v1);
      const s = this.trickPhase > 0.85 ? 1 - (this.trickPhase - 0.85) / 0.15 : 1;
      this.trickDot.scale.setScalar(Math.max(0.01, s));
    }

    if (this.contextLost) return;

    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (gl && !gl.isContextLost() && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (sync) {
          gl.flush();
          const poll = () => {
            if (this.disposed || this.contextLost || gl.isContextLost()) {
              gl.deleteSync(sync);
              return;
            }
            const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (state === gl.UNSIGNALED) {
              this.frameId = window.setTimeout(poll, 5);
            } else {
              gl.deleteSync(sync);
              this.frameId = window.setTimeout(this.tick, 80);
            }
          };
          this.frameId = window.setTimeout(poll, 5);
          return;
        }
      }
      this.frameId = window.setTimeout(this.tick, 80);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public dispose() {
    this.disposed = true;
    this.clearBlastPieceShadows();
    this.cancelLiftOut(false);
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('orientationchange', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.removeEventListener('pointercancel', this.onPointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.controls.dispose();
    this.centerTexSet.dispose();
    this.disposables.forEach((d) => d.dispose());
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
