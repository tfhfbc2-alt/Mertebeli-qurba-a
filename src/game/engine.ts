import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GameAudio } from './audio';
import { EnemySystem } from './enemies';
import { FrogTowerPlayer } from './frogPlayer';
import { buildUnifiedIsland, type UnifiedIslandController } from './island';
import { createMaterialLibrary, type MaterialLibrary } from './materials';
import { createAtmosphericSkyMaterial, type AtmosphericSkyUniforms } from './shaders';
import {
  MAX_HEARTS,
  TOTAL_BUGS,
  ZONE_NAMES_AZ,
  allThreeLanternsLit,
  applyDamage,
  computeWarmth,
  detectZone,
  fitsUnderCeiling,
  getSurfaceDustColorHex,
  getTortoiseDialogue,
  isLavaStoneSafe,
  selectTongueTarget,
} from './rules';
import {
  clearSavedRun,
  loadSavedRun,
  summarizeSavedRun,
  writeSavedRun,
} from './saveState';
import { LANDMARKS, SEA_LEVEL, VISTA_LOOKOUTS, getPathMask, getTerrainHeight } from './terrain';
import type {
  BugCollectible,
  CheckpointData,
  GamePhase,
  HudSnapshot,
  PlatformBox,
  SavedRunState,
  TongueCandidate,
  Vec3Like,
  ZoneId,
} from './types';
import { buildChapter1Zone, type Chapter1Controller } from './zones/chapter1';
import { buildChapter2Zone, type Chapter2Controller } from './zones/chapter2';
import { buildChapter3Zone, type Chapter3Controller } from './zones/chapter3';
import { buildChapter4Zone, type Chapter4Controller } from './zones/chapter4';
import { buildHubZone, type HubController } from './zones/hub';

const PARTICLE_POOL_SIZE = 150;
const GRAVITY = 28;
const JUMP_VY = 11.4;
const GLIDE_FALL_VY = -2.7;
const MOVE_SPEED = 7.9;
const SQUASH_SPEED = 4.4;
const BEST_BUGS_STORAGE_KEY = 'frogs_best_bugs';

interface PooledParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
}

function detectSoftwareWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererStr = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return true;
  }
}

function readBestBugs(): number {
  try {
    const raw = Number(localStorage.getItem(BEST_BUGS_STORAGE_KEY) || '0');
    return Number.isFinite(raw) && raw > 0 ? Math.min(TOTAL_BUGS, Math.floor(raw)) : 0;
  } catch {
    return 0;
  }
}

function writeBestBugs(count: number): number {
  const prev = readBestBugs();
  const next = Math.max(prev, Math.min(TOTAL_BUGS, Math.floor(count)));
  try {
    if (next > prev) {
      localStorage.setItem(BEST_BUGS_STORAGE_KEY, String(next));
    }
  } catch {
    // storage unavailable
  }
  return next;
}

export class FrogGameEngine {
  private readonly container: HTMLElement;
  private readonly onHudChange: (snapshot: HudSnapshot) => void;
  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer | null = null;
  private readonly bloomPass: UnrealBloomPass | null = null;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly fog: THREE.FogExp2;
  private readonly skyUniforms: AtmosphericSkyUniforms;
  private readonly skyDomeMat: THREE.ShaderMaterial;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly sunDirection = new THREE.Vector3(28, 48, 22).normalize();
  private readonly audio: GameAudio;
  private readonly mats: MaterialLibrary;
  private readonly island: UnifiedIslandController;
  private readonly hub: HubController;
  private readonly ch1: Chapter1Controller;
  private readonly ch2: Chapter2Controller;
  private readonly ch3: Chapter3Controller;
  private readonly ch4: Chapter4Controller;
  private readonly enemies: EnemySystem;
  private readonly player: FrogTowerPlayer;
  private readonly lockOnIndicator: THREE.Group;
  private readonly particleMesh: THREE.InstancedMesh;
  private readonly resizeObserver: ResizeObserver;

  private readonly allPlatforms: PlatformBox[] = [];
  private readonly allBugs: BugCollectible[] = [];
  private readonly checkpoints: CheckpointData[] = [];
  private activeCheckpoint: CheckpointData;
  private currentTarget: TongueCandidate | null = null;
  private readonly particles: PooledParticle[] = [];
  private particleCursor = 0;
  private readonly _dummyObj = new THREE.Object3D();

  private phase: GamePhase = 'title';
  private hearts = MAX_HEARTS;
  private lanternsLit: [boolean, boolean, boolean] = [false, false, false];
  private finalBeaconLit = false;
  private freeExplore = false;
  private bestBugs = readBestBugs();
  private savedRun: SavedRunState | null = loadSavedRun();
  private elapsedPlaySec = 0;
  private totalTime = 0;
  private hitstopTimer = 0;
  private cameraTrauma = 0;
  private timedHintText: string | null = null;
  private timedHintTimer = 0;
  private wasSteamActive = false;
  private footstepDustTimer = 0;
  private speedStreakTimer = 0;

  private camYaw = 0;
  private camPitch = 0.21;
  private camDist = 5.5;
  private currentFov = 58;
  private readonly camCurrentPos = new THREE.Vector3(
    LANDMARKS.hub.spawn.x + 4.1,
    LANDMARKS.hub.spawn.y + 2.6,
    LANDMARKS.hub.spawn.z + 6.0,
  );
  private readonly camLookAt = new THREE.Vector3(
    LANDMARKS.hub.spawn.x - 0.9,
    LANDMARKS.hub.spawn.y + 2.1,
    LANDMARKS.hub.spawn.z - 6.8,
  );

  private readonly keysDown = new Set<string>();
  private jumpJustPressed = false;
  private squashJustPressed = false;
  private tongueJustPressed = false;
  private mobileMoveX = 0;
  private mobileMoveZ = 0;
  private mobileJumpHeld = false;
  private mobileSquashHeld = false;

  private isDraggingOrbit = false;
  private orbitPointerId: number | null = null;
  private wasPointerLocked = false;
  private dragMovedPx = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerDownButton = -1;

  private frameId = 0;
  private destroyed = false;
  private lastFrameMs = performance.now();
  private lastHudEmitMs = 0;
  private lastHudKey = '';

  // Scratch vectors & colors (zero allocation in render loop)
  private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _move = new THREE.Vector3();
  private readonly _desiredCam = new THREE.Vector3();
  private readonly _targetLook = new THREE.Vector3();
  private readonly _fogColorCool = new THREE.Color(0xb3dcf0);
  private readonly _fogColorWarm = new THREE.Color(0xd1ead6);
  private readonly _fogColorCave = new THREE.Color(0x131a29);
  private readonly _fogColorVolcano = new THREE.Color(0x472822);
  private readonly _fogColorCur = new THREE.Color(0xb3dcf0);
  private readonly _sunCool = new THREE.Color(0xfff1cc);
  private readonly _sunWarm = new THREE.Color(0xffdfa0);

  constructor(container: HTMLElement, onHudChange: (snapshot: HudSnapshot) => void, autostart = false) {
    this.container = container;
    this.onHudChange = onHudChange;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = this._fogColorCur.clone();
    this.fog = new THREE.FogExp2(0xb3dcf0, 0.00145);
    this.scene.fog = this.fog;

    // Atmospheric GLSL Sky Dome (Sun disc + Mie scattering halo + drifting procedural clouds)
    const skyGeo = new THREE.SphereGeometry(880, 24, 18);
    this.skyUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: this.sunDirection.clone() },
      uZenithColor: { value: new THREE.Color(0x3f91ce) },
      uMidSkyColor: { value: new THREE.Color(0x82cae7) },
      uHorizonColor: { value: new THREE.Color(0xf3ead6) },
      uOpacity: { value: 1 },
    };
    this.skyDomeMat = createAtmosphericSkyMaterial(this.skyUniforms);
    this.scene.add(new THREE.Mesh(skyGeo, this.skyDomeMat));

    // Studio PBR reflections via RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmrem.dispose();

    const rect = container.getBoundingClientRect();
    const w = Math.max(rect.width, 320);
    const h = Math.max(rect.height, 240);
    this.renderer.setSize(w, h, false);

    this.camera = new THREE.PerspectiveCamera(58, w / h, 0.15, 1350);
    this.camera.position.copy(this.camCurrentPos);
    this.camera.lookAt(this.camLookAt);

    // HDR Emissive Bloom + ACES Filmic Output pipeline on GPU (bypassed on software WebGL)
    if (!this.isSoftwareGl) {
      const pr = this.renderer.getPixelRatio();
      const rt = new THREE.WebGLRenderTarget(Math.round(w * pr), Math.round(h * pr), {
        type: THREE.HalfFloatType,
        samples: 2,
      });
      const composer = new EffectComposer(this.renderer, rt);
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
      composer.addPass(new RenderPass(this.scene, this.camera));
      const bloom = new UnrealBloomPass(
        new THREE.Vector2(Math.max(160, Math.floor(w * 0.5)), Math.max(120, Math.floor(h * 0.5))),
        0.34, // subtle magical emissive bloom strength
        0.52, // soft glow radius
        0.92, // high threshold so only lanterns, crystals, bugs & lava bloom
      );
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      this.composer = composer;
      this.bloomPass = bloom;
    }

    // Warm key + cool hemisphere fill + rim directional light with 2048px soft shadows
    this.hemiLight = new THREE.HemisphereLight(0xcbebff, 0x567852, 1.15);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0cc, 1.9);
    this.sunLight.position.set(28, 48, 22);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.radius = 3.2;
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 165;
    const shadowHalf = 42;
    this.sunLight.shadow.camera.left = -shadowHalf;
    this.sunLight.shadow.camera.right = shadowHalf;
    this.sunLight.shadow.camera.top = shadowHalf;
    this.sunLight.shadow.camera.bottom = -shadowHalf;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.028;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rimLight = new THREE.DirectionalLight(0x9be0ed, 0.48);
    rimLight.position.set(-22, 16, -24);
    this.scene.add(rimLight);

    // Core subsystems
    this.audio = new GameAudio();
    this.mats = createMaterialLibrary(this.renderer);
    this.island = buildUnifiedIsland(this.scene, {
      castShadows: !this.isSoftwareGl,
      terrainSegments: this.isSoftwareGl ? 140 : 210,
      maxAnisotropy: Math.min(this.renderer.capabilities.getMaxAnisotropy(), 8),
    });
    this.hub = buildHubZone(this.scene, this.mats);
    this.ch1 = buildChapter1Zone(this.scene, this.mats);
    this.ch2 = buildChapter2Zone(this.scene, this.mats);
    this.ch3 = buildChapter3Zone(this.scene, this.mats);
    this.ch4 = buildChapter4Zone(this.scene, this.mats);
    this.enemies = new EnemySystem(this.scene, this.mats);
    this.player = new FrogTowerPlayer(this.scene, this.mats);

    const spawn = LANDMARKS.hub.spawn;
    this.player.position.set(spawn.x, spawn.y, spawn.z);

    this.allPlatforms.push(
      ...this.hub.platforms,
      ...this.ch1.platforms,
      ...this.ch2.platforms,
      ...this.ch3.platforms,
      ...this.ch4.platforms,
    );
    this.allBugs.push(
      ...this.hub.bugs,
      ...this.ch1.bugs,
      ...this.ch2.bugs,
      ...this.ch3.bugs,
      ...this.ch4.bugs,
    );
    this.checkpoints.push(
      this.hub.checkpoint,
      this.ch1.checkpoint,
      this.ch2.checkpoint,
      this.ch3.checkpoint,
      this.ch4.checkpoint,
    );
    this.activeCheckpoint = this.hub.checkpoint;

    // 3D Lock-on indicator
    this.lockOnIndicator = new THREE.Group();
    const lockRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.06, 6, 20),
      new THREE.MeshBasicMaterial({ color: 0xff9ec4, transparent: true, opacity: 0.92 }),
    );
    this.lockOnIndicator.add(lockRing);
    const lockDiamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshBasicMaterial({ color: 0xfff0a3 }),
    );
    this.lockOnIndicator.add(lockDiamond);
    this.lockOnIndicator.visible = false;
    this.scene.add(this.lockOnIndicator);

    // Zero-GC pooled particle ring buffer
    const pGeo = new THREE.IcosahedronGeometry(0.18, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, PARTICLE_POOL_SIZE);
    this.particleMesh.frustumCulled = false;
    this._dummyObj.scale.setScalar(0);
    this._dummyObj.updateMatrix();
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        scale: 1,
        color: new THREE.Color(0xffffff),
      });
      this.particleMesh.setMatrixAt(i, this._dummyObj.matrix);
      this.particleMesh.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particleMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    if (autostart) {
      this.startGame(false);
    } else {
      if (this.savedRun) {
        this.lanternsLit = [
          this.savedRun.lanternsLit[0],
          this.savedRun.lanternsLit[1],
          this.savedRun.lanternsLit[2],
        ];
        this.finalBeaconLit = this.savedRun.finalBeaconLit;
      }
      this.player.yaw = 0.45;
      this.syncBodyState();
      this.emitHud(true);
    }

    this.lastFrameMs = performance.now();
    this.scheduleNextFrame();
  }

  private readonly onContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private readonly onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private readonly onContextRestored = (): void => {
    this.handleResize();
    this.renderer.render(this.scene, this.camera);
  };

  private readonly onPointerLockChange = (): void => {
    if (document.pointerLockElement === this.renderer.domElement) {
      this.wasPointerLocked = true;
      this.isDraggingOrbit = false;
      this.orbitPointerId = null;
    } else if (this.wasPointerLocked) {
      this.wasPointerLocked = false;
      if (this.phase === 'playing') {
        this.setPaused(true);
      }
    }
  };

  private readonly onWindowBlur = (): void => {
    this.keysDown.clear();
    this.isDraggingOrbit = false;
    this.orbitPointerId = null;
  };

  private readonly onVisibilityChange = (): void => {
    if (document.hidden) {
      this.keysDown.clear();
      this.isDraggingOrbit = false;
      this.orbitPointerId = null;
    }
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }
    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        if (this.savedRun) {
          this.continueSavedGame();
        } else {
          this.startNewGame();
        }
      }
      return;
    }
    if (code === 'Escape' || code === 'KeyP') {
      if (this.phase === 'playing') {
        this.setPaused(true);
      } else if (this.phase === 'paused') {
        this.setPaused(false);
      }
      return;
    }
    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }
    if (this.phase === 'playing') {
      if (!this.keysDown.has(code)) {
        if (code === 'Space') this.jumpJustPressed = true;
        if (code === 'ShiftLeft' || code === 'ShiftRight') this.squashJustPressed = true;
        if (code === 'KeyE' || code === 'KeyF') this.tongueJustPressed = true;
      }
      this.keysDown.add(code);
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    if (e.pointerType !== 'touch' && document.pointerLockElement === this.renderer.domElement) {
      if (e.button === 0) this.tongueJustPressed = true;
      return;
    }
    if (e.pointerType !== 'touch' && e.button === 0 && e.target === this.renderer.domElement) {
      this.tryRequestPointerLock();
    }
    if (this.orbitPointerId === null) {
      this.orbitPointerId = e.pointerId;
      this.isDraggingOrbit = true;
      this.dragMovedPx = 0;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.pointerDownButton = e.button;
    }
  };

  private readonly onLockedMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing' || document.pointerLockElement !== this.renderer.domElement) return;
    const dx = THREE.MathUtils.clamp(e.movementX || 0, -240, 240);
    const dy = THREE.MathUtils.clamp(e.movementY || 0, -240, 240);
    this.camYaw -= dx * 0.0024;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0024, 0.08, 0.78);
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (
      document.pointerLockElement === this.renderer.domElement ||
      !this.isDraggingOrbit ||
      this.phase !== 'playing' ||
      e.pointerId !== this.orbitPointerId
    ) {
      return;
    }
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.dragMovedPx += Math.hypot(dx, dy);
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    if (this.dragMovedPx > 5 || this.pointerDownButton === 2) {
      this.camYaw -= dx * 0.0062;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0045, 0.08, 0.78);
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (!this.isDraggingOrbit || e.pointerId !== this.orbitPointerId) return;
    const wasQuickLeftClick = this.pointerDownButton === 0 && this.dragMovedPx < 7;
    this.isDraggingOrbit = false;
    this.orbitPointerId = null;
    this.pointerDownButton = -1;
    if (
      e.type !== 'pointercancel' &&
      e.pointerType !== 'touch' &&
      wasQuickLeftClick &&
      this.phase === 'playing' &&
      e.target === this.renderer.domElement
    ) {
      this.tongueJustPressed = true;
    }
  };

  private isTouchDevice(): boolean {
    return (
      window.matchMedia('(pointer: coarse)').matches ||
      (navigator.maxTouchPoints > 0 && window.innerWidth <= 960)
    );
  }

  private tryRequestPointerLock(): void {
    if (this.isTouchDevice()) return;
    const el = this.renderer.domElement;
    if (!el || typeof el.requestPointerLock !== 'function' || document.pointerLockElement === el) return;
    try {
      const promise = el.requestPointerLock() as unknown as Promise<void> | undefined;
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {});
      }
    } catch {
      // ignore pointer lock rejection
    }
  }

  private tryExitPointerLock(): void {
    try {
      if (document.pointerLockElement === this.renderer.domElement) {
        this.wasPointerLocked = false;
        document.exitPointerLock?.();
      }
    } catch {
      // ignore
    }
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('mousemove', this.onLockedMouseMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    el.addEventListener('contextmenu', this.onContextMenu);
    el.addEventListener('webglcontextlost', this.onContextLost);
    el.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  private handleResize(): void {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(rect.width, 320);
    const h = Math.max(rect.height, 240);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(Math.max(160, Math.floor(w * 0.5)), Math.max(120, Math.floor(h * 0.5)));
    }
  }

  private syncBodyState(): void {
    const attr = this.phase === 'victory' || this.phase === 'defeat' ? 'gameover' : this.phase;
    document.body.dataset.state = attr;
  }

  private buildCurrentSave(): SavedRunState {
    const collectedBugIds = this.allBugs.filter((b) => b.collected).map((b) => b.id);
    return {
      version: 1,
      checkpointId: this.activeCheckpoint.id,
      lanternsLit: [this.lanternsLit[0], this.lanternsLit[1], this.lanternsLit[2]],
      finalBeaconLit: this.finalBeaconLit,
      collectedBugIds,
      puzzles: {
        ch1BridgeDropped: this.lanternsLit[0],
        ch2BridgeDropped: this.ch2.bridgeDropped || this.lanternsLit[1],
        ch3DoorOpen: this.ch3.doorOpened || this.lanternsLit[2],
        ch4SealOpen: allThreeLanternsLit(this.lanternsLit),
      },
      hearts: Math.max(1, this.hearts),
      elapsedPlaySec: this.elapsedPlaySec,
      freeExplore: this.freeExplore,
      savedAt: Date.now(),
    };
  }

  private saveProgress(): void {
    const snapshot = this.buildCurrentSave();
    if (writeSavedRun(snapshot)) {
      this.savedRun = snapshot;
    }
  }

  private resetWorldEntities(): void {
    this.hearts = MAX_HEARTS;
    this.lanternsLit = [false, false, false];
    this.finalBeaconLit = false;
    this.freeExplore = false;
    this.elapsedPlaySec = 0;
    this.timedHintText = null;
    this.timedHintTimer = 0;
    this.wasSteamActive = false;
    this.footstepDustTimer = 0;

    this.ch1.reset();
    this.ch2.reset();
    this.ch3.reset();
    this.ch4.reset();
    this.enemies.resetAll();

    for (const b of this.allBugs) {
      b.collected = false;
      if (b.mesh) b.mesh.visible = true;
    }
    this.checkpoints.forEach((cp, idx) => {
      cp.activated = idx === 0;
      if (cp.gemMat) cp.gemMat.emissiveIntensity = idx === 0 ? 0.85 : 0.15;
    });
    this.activeCheckpoint = this.hub.checkpoint;

    const spawn = LANDMARKS.hub.spawn;
    this.player.position.set(spawn.x, spawn.y, spawn.z);
    this.player.velocity.set(0, 0, 0);
    this.player.yaw = Math.PI;
    this.player.topFrogHugging = false;
  }

  public startGame(requestLock = true): void {
    this.audio.unlock();
    this.phase = 'playing';
    this.keysDown.clear();
    this.isDraggingOrbit = false;
    this.orbitPointerId = null;
    this.camYaw = 0;
    this.camPitch = 0.21;
    this.camDist = 5.5;
    this.player.yaw = Math.PI;
    this.syncBodyState();
    this.showHint('Qoca Tısbağaya yaxınlaş və ya Qərbdəki Meşə Cığırına yollan!', 5);
    this.emitHud(true);
    if (requestLock) this.tryRequestPointerLock();
  }

  public startNewGame(requestLock = true): void {
    clearSavedRun();
    this.savedRun = null;
    this.resetWorldEntities();
    this.startGame(requestLock);
  }

  public continueSavedGame(requestLock = true): void {
    const save = this.savedRun ?? loadSavedRun();
    if (!save) {
      this.startNewGame(requestLock);
      return;
    }

    this.audio.unlock();
    this.resetWorldEntities();

    // Restore lanterns & chapter shortcuts
    if (save.lanternsLit[0]) {
      this.ch1.igniteLantern();
      this.lanternsLit[0] = true;
    }
    if (save.puzzles.ch2BridgeDropped) {
      this.ch2.dropRottedBridge();
    }
    if (save.lanternsLit[1]) {
      this.ch2.igniteLantern();
      this.lanternsLit[1] = true;
    }
    if (save.puzzles.ch3DoorOpen) {
      this.ch3.forceOpenDoor();
    }
    if (save.lanternsLit[2]) {
      this.ch3.igniteLantern();
      this.lanternsLit[2] = true;
    }
    if (save.finalBeaconLit) {
      this.ch4.forceIgniteFinalBeacon();
      this.finalBeaconLit = true;
    }

    // Restore collected bugs
    const bugSet = new Set(save.collectedBugIds);
    for (const b of this.allBugs) {
      if (bugSet.has(b.id)) {
        b.collected = true;
        if (b.mesh) b.mesh.visible = false;
      }
    }

    // Restore active checkpoint & spawn position
    const targetCp = this.checkpoints.find((cp) => cp.id === save.checkpointId) ?? this.hub.checkpoint;
    this.activeCheckpoint = targetCp;
    for (const cp of this.checkpoints) {
      const isCurrent = cp.id === targetCp.id;
      cp.activated = cp.id === 'cp_hub' || isCurrent;
      if (cp.gemMat) cp.gemMat.emissiveIntensity = isCurrent ? 1.1 : cp.activated ? 0.85 : 0.15;
    }

    this.hearts = this.phase === 'defeat' ? MAX_HEARTS : Math.max(1, Math.min(MAX_HEARTS, save.hearts));
    this.player.topFrogHugging = this.hearts === 1;
    this.elapsedPlaySec = save.elapsedPlaySec;
    this.freeExplore = save.freeExplore || save.finalBeaconLit;

    const spawnX = targetCp.position.x;
    const spawnZ = targetCp.position.z + (targetCp.id === 'cp_hub' ? 0 : 1.4);
    const spawnGroundY = targetCp.id === 'cp_hub' ? targetCp.position.y : getTerrainHeight(spawnX, spawnZ) + 0.04;
    this.player.position.set(spawnX, spawnGroundY, spawnZ);
    this.player.velocity.set(0, 0, 0);
    this.player.yaw = Math.PI;

    this.camYaw = 0;
    this.camPitch = 0.22;
    this.camDist = 5.5;
    this.camCurrentPos.set(
      this.player.position.x,
      this.player.position.y + 3.2,
      this.player.position.z + 6.4,
    );
    this.camLookAt.set(
      this.player.position.x,
      this.player.position.y + 1.4,
      this.player.position.z,
    );
    this.camera.position.copy(this.camCurrentPos);
    this.camera.lookAt(this.camLookAt);
    this.phase = 'playing';
    this.keysDown.clear();
    this.isDraggingOrbit = false;
    this.orbitPointerId = null;
    this.audio.setPaused(false);
    const resumedZone = detectZone(this.player.position.x, this.player.position.z);
    this.player.updateVisuals(0.016, this.totalTime, spawnGroundY, null, resumedZone === 'chapter3');
    this.updateAtmosphere(1.0, resumedZone);
    this.island.update(0.016, this.totalTime, this.lanternsLit, this.finalBeaconLit, {
      playerPos: this.player.position,
      zone: resumedZone,
      sunDir: this.sunDirection,
      skyColor: this.skyUniforms.uMidSkyColor.value,
      horizonColor: this.skyUniforms.uHorizonColor.value,
      fogColor: this.fog.color,
      fogDensity: this.fog.density,
    });
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.syncBodyState();
    this.showHint('Yaddaşdan davam edildi — səyahət qaldığı yerdən başlayır!', 4.2);
    this.emitHud(true);
    if (requestLock) this.tryRequestPointerLock();
  }

  public setPaused(paused: boolean): void {
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    this.phase = paused ? 'paused' : 'playing';
    this.keysDown.clear();
    this.isDraggingOrbit = false;
    this.orbitPointerId = null;
    this.audio.setPaused(paused);
    if (paused) {
      this.saveProgress();
      this.tryExitPointerLock();
    } else {
      this.tryRequestPointerLock();
    }
    this.syncBodyState();
    this.emitHud(true);
  }

  public enterFreeExplore(): void {
    this.freeExplore = true;
    this.phase = 'playing';
    this.keysDown.clear();
    this.saveProgress();
    this.syncBodyState();
    this.showHint('Sərbəst kəşfiyyat açıldı — qalan parıldayan böcəkləri tap!', 5);
    this.emitHud(true);
    this.tryRequestPointerLock();
  }

  public restartGame(): void {
    this.audio.unlock();
    clearSavedRun();
    this.savedRun = null;
    this.resetWorldEntities();

    this.camYaw = 0;
    this.camPitch = 0.21;
    this.camDist = 5.5;
    this.phase = 'playing';
    this.keysDown.clear();
    this.audio.setPaused(false);
    this.syncBodyState();
    this.emitHud(true);
    this.tryRequestPointerLock();
  }

  public returnToTitle(): void {
    if (this.phase === 'playing' || this.phase === 'paused' || this.phase === 'victory') {
      this.saveProgress();
    }
    this.tryExitPointerLock();
    this.resetWorldEntities();
    // Re-sync title showcase lanterns if saved progress exists
    const save = this.savedRun ?? loadSavedRun();
    this.savedRun = save;
    if (save) {
      this.lanternsLit = [save.lanternsLit[0], save.lanternsLit[1], save.lanternsLit[2]];
      this.finalBeaconLit = save.finalBeaconLit;
    }
    this.phase = 'title';
    this.player.yaw = 0.45;
    this.syncBodyState();
    this.emitHud(true);
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.toggleMute();
    this.emitHud(true);
  }

  public setMobileStick(x: number, z: number): void {
    this.mobileMoveX = x;
    this.mobileMoveZ = z;
  }

  public setMobileJump(held: boolean): void {
    if (held && !this.mobileJumpHeld) {
      this.audio.unlock();
      this.jumpJustPressed = true;
    }
    this.mobileJumpHeld = held;
  }

  public setMobileSquash(held: boolean): void {
    if (held && !this.mobileSquashHeld) {
      this.audio.unlock();
      this.squashJustPressed = true;
    }
    this.mobileSquashHeld = held;
  }

  public triggerMobileTongue(): void {
    this.audio.unlock();
    this.tongueJustPressed = true;
  }

  private showHint(text: string, duration = 4.2): void {
    this.timedHintText = text;
    this.timedHintTimer = duration;
  }

  private spawnParticles(
    origin: Vec3Like,
    count: number,
    colorHex: number,
    spreadSpeed = 4.2,
    upSpeed = 2.8,
  ): void {
    for (let i = 0; i < count; i++) {
      const idx = this.particleCursor;
      const p = this.particles[idx];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
      p.active = true;
      p.pos.set(origin.x, origin.y, origin.z);
      const a = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.65) * spreadSpeed;
      p.vel.set(Math.cos(a) * spd, upSpeed * (0.5 + Math.random() * 0.8), Math.sin(a) * spd);
      p.life = 0;
      p.maxLife = 0.35 + Math.random() * 0.4;
      p.scale = 0.6 + Math.random() * 0.7;
      p.color.setHex(colorHex);
      this.particleMesh.setColorAt(idx, p.color);
    }
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private collectAllTongueCandidates(): TongueCandidate[] {
    const out: TongueCandidate[] = [];
    for (const b of this.allBugs) {
      if (!b.collected) {
        out.push({
          id: `bug:${b.id}`,
          kind: 'bug',
          position: b.position,
          labelAz: 'Parıldayan Böcək · Tut',
          active: true,
          range: 11.5,
        });
      }
    }
    out.push(
      ...this.ch1.getTongueCandidates(),
      ...this.ch2.getTongueCandidates(),
      ...this.ch3.getTongueCandidates(),
      ...this.ch4.getTongueCandidates(),
      ...this.enemies.getTongueCandidates(),
    );
    return out;
  }

  private performTongueAction(): void {
    const target = this.currentTarget;
    this.audio.playTongue();
    if (!target) {
      this.player.getForwardVector(this._fwd);
      this.player.fireTongue(
        {
          x: this.player.position.x + this._fwd.x * 5.2,
          y: this.player.position.y + 1.4,
          z: this.player.position.z + this._fwd.z * 5.2,
        },
        false,
      );
      return;
    }

    const dx = target.position.x - this.player.position.x;
    const dz = target.position.z - this.player.position.z;
    if (Math.hypot(dx, dz) > 0.2) {
      this.player.yaw = Math.atan2(dx, dz);
    }

    if (target.kind === 'grapple') {
      this.player.fireTongue(target.position, true);
      const len = Math.hypot(dx, dz) || 1;
      this.player.velocity.set((dx / len) * 12.2, 11.2, (dz / len) * 12.2);
      this.player.onGround = false;
      this.spawnParticles(target.position, 8, 0xffd166, 3, 2);
      return;
    }

    this.player.fireTongue(target.position, false);

    if (target.kind === 'bug') {
      const bugId = target.id.replace('bug:', '');
      const bug = this.allBugs.find((b) => b.id === bugId);
      if (bug && !bug.collected) {
        this.collectBug(bug);
      }
      return;
    }

    if (target.kind === 'lantern') {
      if (target.id === 'c1_lantern') this.igniteChapterLantern(0);
      else if (target.id === 'c2_lantern') this.igniteChapterLantern(1);
      else if (target.id === 'c3_lantern') this.igniteChapterLantern(2);
      return;
    }

    if (target.kind === 'pull_log') {
      const msg = this.ch1.handleTongueAction(target.id);
      if (msg) this.showHint(msg, 4);
      this.audio.playSwitchOrCrystal();
      this.spawnParticles(target.position, 10, 0xd4a373, 3.2, 2.4);
      return;
    }

    if (target.kind === 'crystal_pillar') {
      const msg = this.ch3.handleTongueAction(target.id);
      if (msg) this.showHint(msg, 3.6);
      this.audio.playSwitchOrCrystal();
      this.spawnParticles(target.position, 12, 0x8cefff, 3.8, 3);
      return;
    }

    if (target.kind === 'switch' || target.kind === 'ember_boulder' || target.kind === 'volcano_plug') {
      const res = this.ch4.handleTongueAction(target.id);
      if (res.message) this.showHint(res.message, 4.5);
      if (res.victoryTriggered) {
        this.triggerFinalVictory();
      } else {
        this.audio.playSwitchOrCrystal();
        this.spawnParticles(target.position, 14, 0x5ce2e6, 4.2, 3.2);
      }
      return;
    }

    const hitRes = this.enemies.handleTongueHit(target.id, this.player.position);
    if (hitRes.hit) {
      this.hitstopTimer = 0.045;
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.35);
      this.audio.playEnemyHit();
      this.spawnParticles(hitRes.pos, 14, 0xff9ec4, 4.8, 3.4);
      if (hitRes.label) this.showHint(hitRes.label, 4.2);
    }
  }

  private collectBug(bug: BugCollectible): void {
    bug.collected = true;
    if (bug.mesh) bug.mesh.visible = false;
    this.audio.playBugCollect();
    this.spawnParticles(bug.position, 14, 0xffe47a, 4, 3.5);
    const count = this.allBugs.filter((b) => b.collected).length;
    this.bestBugs = writeBestBugs(count);
    this.saveProgress();
    this.showHint(`Parıldayan böcək tapıldı! (${count}/${TOTAL_BUGS})`, 2.6);
    this.emitHud(true);
  }

  private igniteChapterLantern(index: 0 | 1 | 2): void {
    let litNow = false;
    let pos: THREE.Vector3 = this.player.position;
    if (index === 0) {
      litNow = this.ch1.igniteLantern();
      pos = this.ch1.lanternPos;
    } else if (index === 1) {
      litNow = this.ch2.igniteLantern();
      pos = this.ch2.lanternPos;
    } else {
      litNow = this.ch3.igniteLantern();
      pos = this.ch3.lanternPos;
    }
    if (!litNow) return;

    this.lanternsLit[index] = true;
    this.audio.playLanternLit(false);
    this.hitstopTimer = 0.055;
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.42);
    this.spawnParticles({ x: pos.x, y: pos.y + 3, z: pos.z }, 24, 0xffd166, 5.5, 5);

    if (allThreeLanternsLit(this.lanternsLit)) {
      this.showHint('3 qədim fənər yandı! Şimaldakı Qırmızı Daş Körpü və sehrli yol daşları Vulkan Zirvəsinə açıldı!', 6);
    } else {
      const shortcutNames = ['Yıxılan ağac körpüsü', 'Sarmaşıq enişi', 'Mağara çıxışı'];
      this.showHint(`${index + 1}-ci Qədim Fənər yandı! Sehrli yol daşları işıqlandı və ${shortcutNames[index]} açıldı.`, 5.2);
    }
    this.saveProgress();
    this.emitHud(true);
  }

  private triggerFinalVictory(): void {
    this.finalBeaconLit = true;
    this.audio.playLanternLit(true);
    this.cameraTrauma = 0.65;
    const bp = LANDMARKS.chapter4.finalBeacon;
    this.spawnParticles({ x: bp.x, y: bp.y + 5.5, z: bp.z }, 36, 0xfff09e, 7.5, 7);
    const count = this.allBugs.filter((b) => b.collected).length;
    this.bestBugs = writeBestBugs(count);
    this.saveProgress();
    if (!this.freeExplore) {
      this.phase = 'victory';
      this.tryExitPointerLock();
      this.syncBodyState();
      this.emitHud(true);
    }
  }

  private applyPlayerDamage(): void {
    if (this.player.invulnTimer > 0 || this.phase !== 'playing') return;
    this.audio.playHurt();
    this.player.triggerHurtFlash();
    this.hitstopTimer = 0.06;
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.58);
    this.spawnParticles(this.player.position, 16, 0xff595e, 5, 4);

    const res = applyDamage(this.hearts);
    this.hearts = res.hearts;
    this.player.topFrogHugging = res.topFrogHugging;

    if (res.defeated) {
      this.phase = 'defeat';
      this.keysDown.clear();
      this.tryExitPointerLock();
      this.syncBodyState();
      this.emitHud(true);
      return;
    }

    if (res.shouldRespawnAtCheckpoint) {
      this.player.position.set(
        this.activeCheckpoint.position.x,
        this.activeCheckpoint.position.y + 0.6,
        this.activeCheckpoint.position.z,
      );
      this.player.velocity.set(0, 0, 0);
      this.showHint(
        res.topFrogHugging
          ? '1 ürək qaldı! Üst qurbağa bərk sarıldı — diqqətli ol!'
          : 'Son keçid daşına qayıtdın.',
        3.2,
      );
    }
    this.emitHud(true);
  }

  private updatePlayerPhysics(dt: number): number {
    const p = this.player;
    let inX = this.mobileMoveX;
    let inZ = this.mobileMoveZ;
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) inX -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) inX += 1;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) inZ -= 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) inZ += 1;

    const mag = Math.hypot(inX, inZ);
    if (mag > 1) {
      inX /= mag;
      inZ /= mag;
    }

    this._fwd.set(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw)).normalize();
    this._right.set(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw)).normalize();
    this._move.set(0, 0, 0).addScaledVector(this._right, inX).addScaledVector(this._fwd, -inZ);

    const squashHeld =
      this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight') || this.mobileSquashHeld;
    const jumpHeld = this.keysDown.has('Space') || this.mobileJumpHeld;
    const lowCeiling = this.hasLowCeilingAbove(p.position.x, p.position.z, p.position.y);
    const wantsSquash = squashHeld || lowCeiling;

    if (this.squashJustPressed) {
      this.audio.playSquash();
      if (p.onGround) {
        p.triggerSquashImpulse(-3.6);
      } else {
        p.velocity.y = Math.min(p.velocity.y, -15.5);
        p.isSlamming = true;
      }
      this.squashJustPressed = false;
    }
    p.isSquashed = wantsSquash && p.onGround;

    if (this.jumpJustPressed) {
      p.jumpBufferTimer = 0.13;
      this.jumpJustPressed = false;
    } else if (p.jumpBufferTimer > 0) {
      p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);
    }

    if (p.onGround) {
      p.coyoteTimer = 0.11;
    } else if (p.coyoteTimer > 0) {
      p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
    }

    const speed = p.isSquashed ? SQUASH_SPEED : MOVE_SPEED;
    const accel = p.onGround ? 14 : 6.2;
    if (!p.tongue.isGrappling) {
      p.velocity.x = THREE.MathUtils.damp(p.velocity.x, this._move.x * speed, accel, dt);
      p.velocity.z = THREE.MathUtils.damp(p.velocity.z, this._move.z * speed, accel, dt);
    }

    if (this._move.lengthSq() > 0.02) {
      let diff = Math.atan2(this._move.x, this._move.z) - p.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.yaw += diff * (1 - Math.exp(-13 * dt));
    }

    if (p.jumpBufferTimer > 0 && p.coyoteTimer > 0 && !lowCeiling) {
      p.velocity.y = JUMP_VY;
      p.onGround = false;
      p.coyoteTimer = 0;
      p.jumpBufferTimer = 0;
      p.isSquashed = false;
      p.triggerSquashImpulse(4.4);
      this.audio.playJump();
      this.spawnParticles(p.position, 6, 0xc9db9f, 2.4, 1.4);
    }

    if (!jumpHeld && p.velocity.y > 4.2 && !p.tongue.isGrappling) {
      p.velocity.y *= 0.86;
    }

    p.isGliding = !p.onGround && jumpHeld && p.velocity.y < 0.2 && !p.isSlamming;
    p.velocity.y -= GRAVITY * dt;
    if (p.isGliding && p.velocity.y < GLIDE_FALL_VY) {
      p.velocity.y = THREE.MathUtils.damp(p.velocity.y, GLIDE_FALL_VY, 12, dt);
    }

    // Steam updraft lift
    for (const plat of this.allPlatforms) {
      if (plat.kind !== 'steam_updraft' || !plat.active) continue;
      if (
        p.position.x >= plat.minX &&
        p.position.x <= plat.maxX &&
        p.position.z >= plat.minZ &&
        p.position.z <= plat.maxZ &&
        p.position.y >= plat.minY - 0.5 &&
        p.position.y <= plat.maxY
      ) {
        const targetVy = jumpHeld ? 13.5 : 8.5;
        p.velocity.y = THREE.MathUtils.damp(p.velocity.y, targetVy, 7, dt);
        p.onGround = false;
        p.isGliding = true;
      }
    }

    // Horizontal AABB collision
    const nextX = p.position.x + p.velocity.x * dt;
    const nextZ = p.position.z + p.velocity.z * dt;
    const radius = 0.62;
    const curHeight = p.getCurrentHeight();
    let blockedX = false;
    let blockedZ = false;

    for (const plat of this.allPlatforms) {
      if (!plat.active) continue;
      if (plat.kind === 'water_hazard' || plat.kind === 'lava_hazard' || plat.kind === 'steam_updraft') {
        continue;
      }
      if (plat.kind === 'ceiling') {
        if (!fitsUnderCeiling(p.isSquashed, plat.minY - p.position.y)) {
          if (
            nextX + radius > plat.minX &&
            nextX - radius < plat.maxX &&
            p.position.z + radius > plat.minZ &&
            p.position.z - radius < plat.maxZ
          ) {
            blockedX = true;
          }
          if (
            p.position.x + radius > plat.minX &&
            p.position.x - radius < plat.maxX &&
            nextZ + radius > plat.minZ &&
            nextZ - radius < plat.maxZ
          ) {
            blockedZ = true;
          }
        }
        continue;
      }

      if (plat.maxY > p.position.y + 0.65 && plat.minY < p.position.y + curHeight) {
        if (
          nextX + radius > plat.minX &&
          nextX - radius < plat.maxX &&
          p.position.z + radius > plat.minZ &&
          p.position.z - radius < plat.maxZ
        ) {
          blockedX = true;
        }
        if (
          p.position.x + radius > plat.minX &&
          p.position.x - radius < plat.maxX &&
          nextZ + radius > plat.minZ &&
          nextZ - radius < plat.maxZ
        ) {
          blockedZ = true;
        }
      }
    }

    if (blockedX) p.velocity.x = 0;
    else p.position.x = nextX;

    if (blockedZ) p.velocity.z = 0;
    else p.position.z = nextZ;

    // Vertical resolution
    const prevY = p.position.y;
    p.position.y += p.velocity.y * dt;

    let supportY = -999;
    let supportPlat: PlatformBox | null = null;
    for (const plat of this.allPlatforms) {
      if (!plat.active || plat.kind === 'ceiling' || plat.kind === 'steam_updraft') continue;
      if (
        p.position.x + radius * 0.65 < plat.minX ||
        p.position.x - radius * 0.65 > plat.maxX ||
        p.position.z + radius * 0.65 < plat.minZ ||
        p.position.z - radius * 0.65 > plat.maxZ
      ) {
        continue;
      }
      if (plat.kind === 'water_hazard' || plat.kind === 'lava_hazard') {
        if (p.position.y <= plat.maxY) {
          this.applyPlayerDamage();
          return 0;
        }
        continue;
      }
      if (plat.maxY <= prevY + 0.65 && plat.maxY > supportY) {
        supportY = plat.maxY;
        supportPlat = plat;
      }
    }

    const terrainY = getTerrainHeight(p.position.x, p.position.z);
    if (terrainY > supportY) {
      supportY = terrainY;
      supportPlat = null;
    }

    const wasOnGround = p.onGround;
    const snapTolerance = wasOnGround ? 0.42 : 0.08;
    if (supportY > -500 && p.position.y <= supportY + snapTolerance && p.velocity.y <= 0.35) {
      p.position.y = supportY;
      if (supportPlat && supportPlat.kind === 'lava_stone' && !isLavaStoneSafe(supportPlat.coolTimer ?? 0)) {
        this.showHint('Lava daşı çox istidir! Uzaqdan açara dillə vurub soyut.', 3.2);
        this.applyPlayerDamage();
        return supportY;
      }
      if (supportPlat && supportPlat.kind === 'trampoline') {
        const slamBonus = p.isSlamming ? 2.4 : 0;
        p.velocity.y = (supportPlat.bounceVy ?? 14.5) + slamBonus;
        p.onGround = false;
        p.isSlamming = false;
        p.triggerSquashImpulse(slamBonus > 0 ? 6.4 : 5.4);
        this.audio.playBounce();
        this.spawnParticles(p.position, slamBonus > 0 ? 15 : 10, 0xffe484, 4, 3.4);
        return supportY;
      }
      if (!wasOnGround) {
        const impact = Math.abs(p.velocity.y);
        const zoneNow = detectZone(p.position.x, p.position.z);
        const dustColor = getSurfaceDustColorHex(zoneNow, getPathMask(p.position.x, p.position.z) > 0.35);
        const isHard = p.isSlamming || impact > 13.5;
        p.triggerSquashImpulse(-Math.min(impact * 0.32, 4.8));
        this.audio.playLand(isHard);
        this.spawnParticles(p.position, isHard ? 16 : 6, dustColor, isHard ? 4.8 : 2.9, isHard ? 2.1 : 1.3);
        if (isHard) {
          this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.18);
        }
      }
      p.velocity.y = 0;
      p.onGround = true;
      p.isSlamming = false;

      // Biome-aware running footstep dust puffs
      const runSpeed = Math.hypot(p.velocity.x, p.velocity.z);
      if (runSpeed > 2.4 && !p.isSquashed) {
        this.footstepDustTimer -= dt;
        if (this.footstepDustTimer <= 0) {
          this.footstepDustTimer = Math.max(0.16, 0.34 - runSpeed * 0.018);
          const zoneNow = detectZone(p.position.x, p.position.z);
          const dustColor = getSurfaceDustColorHex(zoneNow, getPathMask(p.position.x, p.position.z) > 0.35);
          this.spawnParticles(
            { x: p.position.x, y: p.position.y + 0.12, z: p.position.z },
            2,
            dustColor,
            1.6,
            1.1,
          );
        }
      }
    } else {
      p.onGround = false;
    }

    if (p.position.y < SEA_LEVEL - 0.8) {
      this.applyPlayerDamage();
      return SEA_LEVEL;
    }
    return supportY > -500 ? supportY : p.position.y - 3;
  }

  private hasLowCeilingAbove(x: number, z: number, y: number): boolean {
    for (const plat of this.allPlatforms) {
      if (!plat.active || plat.kind !== 'ceiling') continue;
      if (
        x >= plat.minX - 0.5 &&
        x <= plat.maxX + 0.5 &&
        z >= plat.minZ - 0.5 &&
        z <= plat.maxZ + 0.5 &&
        plat.minY - y < 2.6 &&
        plat.minY - y > 0.2
      ) {
        return true;
      }
    }
    return false;
  }

  private updateParticles(dt: number): void {
    let dirty = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this._dummyObj.scale.setScalar(0);
        this._dummyObj.updateMatrix();
        this.particleMesh.setMatrixAt(i, this._dummyObj.matrix);
        continue;
      }
      p.pos.addScaledVector(p.vel, dt);
      p.vel.y -= 9.5 * dt;
      const remain = 1 - p.life / p.maxLife;
      this._dummyObj.position.copy(p.pos);
      this._dummyObj.scale.setScalar(p.scale * remain);
      this._dummyObj.rotation.set(p.life * 4, p.life * 3, 0);
      this._dummyObj.updateMatrix();
      this.particleMesh.setMatrixAt(i, this._dummyObj.matrix);
    }
    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateCamera(dt: number): void {
    if (this.phase === 'title') {
      const sway = Math.sin(this.totalTime * 0.32) * 1.1;
      const sp = LANDMARKS.hub.spawn;
      this._desiredCam.set(sp.x + 4.1 + sway, sp.y + 2.6, sp.z + 6.0);
      this._targetLook.set(sp.x - 0.9, sp.y + 2.1, sp.z - 6.8);
      const alpha = 1 - Math.exp(-3.5 * dt);
      this.camCurrentPos.lerp(this._desiredCam, alpha);
      this.camLookAt.lerp(this._targetLook, alpha);
      this.camera.position.copy(this.camCurrentPos);
      this.camera.lookAt(this.camLookAt);
      this.currentFov = THREE.MathUtils.damp(this.currentFov, 58, 5, dt);
      if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    const px = this.player.position.x;
    const py = this.player.position.y;
    const pz = this.player.position.z;
    const targetDist = this.player.isGliding || this.player.tongue.isGrappling ? 6.9 : 5.5;
    this.camDist = THREE.MathUtils.damp(this.camDist, targetDist, 5.2, dt);

    const horizDist = Math.cos(this.camPitch) * this.camDist;
    const vertOffset = Math.sin(this.camPitch) * this.camDist + 1.32;
    const cx = px + Math.sin(this.camYaw) * horizDist;
    const cz = pz + Math.cos(this.camYaw) * horizDist;
    const minCamY = Math.max(SEA_LEVEL + 1.35, getTerrainHeight(cx, cz) + 1.35);
    this._desiredCam.set(cx, Math.max(py + vertOffset, minCamY), cz);
    this._targetLook.set(px, py + 1.38, pz);

    const alpha = 1 - Math.exp(-9.5 * dt);
    this.camCurrentPos.lerp(this._desiredCam, alpha);
    this.camLookAt.lerp(this._targetLook, alpha);

    const horizSpd = Math.hypot(this.player.velocity.x, this.player.velocity.z);
    let targetFov = 58;
    if (this.player.tongue.isGrappling) targetFov = 64;
    else if (this.player.isGliding) targetFov = 62.5;
    else if (!this.player.onGround && (this.player.velocity.y > 7.5 || horizSpd > 8.6)) targetFov = 61.5;

    this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 5.5, dt);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    let shakeX = 0;
    let shakeY = 0;
    if (this.cameraTrauma > 0) {
      const mag = this.cameraTrauma * this.cameraTrauma * 0.42;
      shakeX = (Math.random() * 2 - 1) * mag;
      shakeY = (Math.random() * 2 - 1) * mag;
      this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 2.2);
    }
    this.camera.position.set(this.camCurrentPos.x + shakeX, this.camCurrentPos.y + shakeY, this.camCurrentPos.z);
    this.camera.lookAt(this.camLookAt);

    this.sunLight.position.set(px + 28, py + 46, pz + 22);
    this.sunLight.target.position.set(px, py, pz);
  }

  private updateAtmosphere(dt: number, zone: ZoneId): void {
    const warmth = computeWarmth(this.lanternsLit, this.finalBeaconLit);
    const targetFog = this._fogColorCur;
    if (zone === 'chapter3') {
      targetFog.copy(this._fogColorCave);
    } else if (zone === 'chapter4' && !this.finalBeaconLit) {
      targetFog.copy(this._fogColorVolcano);
    } else {
      targetFog.copy(this._fogColorCool).lerp(this._fogColorWarm, warmth);
    }
    (this.scene.background as THREE.Color).lerp(targetFog, 1 - Math.exp(-3 * dt));
    this.fog.color.copy(this.scene.background as THREE.Color);

    const targetSkyOpacity = zone === 'chapter3' ? 0 : zone === 'chapter4' && !this.finalBeaconLit ? 0.24 : 1;
    this.skyUniforms.uTime.value = this.totalTime;
    this.skyUniforms.uOpacity.value = THREE.MathUtils.damp(this.skyUniforms.uOpacity.value, targetSkyOpacity, 3, dt);
    this.skyUniforms.uHorizonColor.value.lerp(targetFog, 1 - Math.exp(-2.5 * dt));

    const targetDensity = zone === 'chapter3' ? 0.015 : this.finalBeaconLit ? 0.00105 : 0.00142 - warmth * 0.00036;
    this.fog.density = THREE.MathUtils.damp(this.fog.density, targetDensity, 2.5, dt);

    const targetSun = zone === 'chapter3' ? 0.34 : 1.82 + warmth * 0.42;
    this.sunLight.intensity = THREE.MathUtils.damp(this.sunLight.intensity, targetSun, 3, dt);
    this.sunLight.color.lerpColors(this._sunCool, this._sunWarm, warmth);

    // Keep soft shadow frustum tightly centered on the frog tower across the 440m island
    this.sunLight.target.position.set(
      this.player.position.x,
      this.player.position.y,
      this.player.position.z,
    );
    this.sunLight.position.set(
      this.player.position.x + this.sunDirection.x * 68,
      this.player.position.y + this.sunDirection.y * 68,
      this.player.position.z + this.sunDirection.z * 68,
    );

    const targetHemi = zone === 'chapter3' ? 0.34 : 1.12 + warmth * 0.22;
    this.hemiLight.intensity = THREE.MathUtils.damp(this.hemiLight.intensity, targetHemi, 3, dt);

    // Subtly boost emissive bloom inside bioluminescent cave & volcanic finale
    if (this.bloomPass) {
      const targetBloom = zone === 'chapter3' ? 0.48 : zone === 'chapter4' ? 0.44 : 0.32;
      this.bloomPass.strength = THREE.MathUtils.damp(this.bloomPass.strength, targetBloom, 2.5, dt);
    }
  }

  private computeObjectiveBearing(): number | null {
    const px = this.player.position.x;
    const pz = this.player.position.z;
    const targets: Vec3Like[] = [];
    if (!this.lanternsLit[0]) targets.push(this.ch1.lanternPos);
    if (!this.lanternsLit[1]) targets.push(this.ch2.lanternPos);
    if (!this.lanternsLit[2]) targets.push(this.ch3.lanternPos);
    if (targets.length === 0 && !this.finalBeaconLit) {
      targets.push(LANDMARKS.chapter4.finalBeacon);
    }
    if (targets.length === 0) return null;

    let nearest = targets[0];
    let bestSq = Infinity;
    for (const t of targets) {
      const dx = t.x - px;
      const dz = t.z - pz;
      const sq = dx * dx + dz * dz;
      if (sq < bestSq) {
        bestSq = sq;
        nearest = t;
      }
    }
    return Math.atan2(nearest.x - px, -(nearest.z - pz));
  }

  private buildHudSnapshot(): HudSnapshot {
    const zone = detectZone(this.player.position.x, this.player.position.z);
    const bugsCollected = this.allBugs.filter((b) => b.collected).length;
    let hintText = this.timedHintTimer > 0 ? this.timedHintText : null;
    if (!hintText && zone === 'hub' && this.player.position.distanceTo(this.hub.tortoisePos) < 6.4) {
      hintText = getTortoiseDialogue(this.lanternsLit, this.finalBeaconLit, bugsCollected);
    }
    if (!hintText && !allThreeLanternsLit(this.lanternsLit)) {
      const seal = LANDMARKS.chapter4.redBridgeStart;
      if (Math.hypot(this.player.position.x - seal.x, this.player.position.z - (seal.z + 2.5)) < 11) {
        hintText = 'Kilidli Lava Qolemi qapını qoruyur — kilidi açmaq üçün 3 qədim fənəri yandır!';
      }
    }
    if (!hintText) {
      for (const v of VISTA_LOOKOUTS) {
        if (Math.hypot(this.player.position.x - v.x, this.player.position.z - v.z) < 4.6) {
          hintText = `Mənzərə Nöqtəsi · ${v.labelAz}`;
          break;
        }
      }
    }

    return {
      phase: this.phase,
      hearts: this.hearts,
      maxHearts: MAX_HEARTS,
      lanternsLit: [this.lanternsLit[0], this.lanternsLit[1], this.lanternsLit[2]],
      finalBeaconLit: this.finalBeaconLit,
      bugsCollected,
      totalBugs: TOTAL_BUGS,
      bestBugs: this.bestBugs,
      savedRun: summarizeSavedRun(this.savedRun),
      zone,
      zoneNameAz: ZONE_NAMES_AZ[zone],
      hintText,
      targetLabelAz: this.currentTarget ? this.currentTarget.labelAz : null,
      muted: this.audio.muted,
      elapsedSec: Math.round(this.elapsedPlaySec),
      freeExplore: this.freeExplore,
      isSquashed: this.player.isSquashed,
      isGliding: this.player.isGliding,
      lavaCoolRemaining: Math.ceil(this.ch4.getLavaCoolRemaining()),
      compassYaw: -this.camYaw,
      objectiveBearing: this.computeObjectiveBearing(),
    };
  }

  private emitHud(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastHudEmitMs < 65) return;
    const snap = this.buildHudSnapshot();
    const key = JSON.stringify([
      snap.phase,
      snap.hearts,
      snap.lanternsLit,
      snap.finalBeaconLit,
      snap.bugsCollected,
      snap.bestBugs,
      snap.savedRun?.lanternsLitCount ?? null,
      snap.savedRun?.bugsCollected ?? null,
      snap.savedRun?.zone ?? null,
      snap.zone,
      snap.hintText,
      snap.targetLabelAz,
      snap.muted,
      snap.isSquashed,
      snap.isGliding,
      snap.lavaCoolRemaining,
      Math.round(snap.compassYaw * 24),
      snap.objectiveBearing != null ? Math.round(snap.objectiveBearing * 24) : null,
    ]);
    if (!force && key === this.lastHudKey) return;
    this.lastHudKey = key;
    this.lastHudEmitMs = now;
    this.onHudChange(snap);
  }

  private readonly tick = (): void => {
    if (this.destroyed) return;
    const now = performance.now();
    const rawDt = (now - this.lastFrameMs) / 1000;
    this.lastFrameMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.totalTime += dt;
    const activeZone: ZoneId =
      this.phase === 'title' ? 'hub' : detectZone(this.player.position.x, this.player.position.z);
    this.island.update(dt, this.totalTime, this.lanternsLit, this.finalBeaconLit, {
      playerPos: this.player.position,
      zone: activeZone,
      sunDir: this.sunDirection,
      skyColor: this.skyUniforms.uMidSkyColor.value,
      horizonColor: this.skyUniforms.uHorizonColor.value,
      fogColor: this.fog.color,
      fogDensity: this.fog.density,
    });

    if (this.phase === 'playing') {
      this.elapsedPlaySec += dt;
      if (this.timedHintTimer > 0) {
        this.timedHintTimer = Math.max(0, this.timedHintTimer - dt);
      }

      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      } else {
        const groundY = this.updatePlayerPhysics(dt);
        this.player.getForwardVector(this._fwd);
        const candidates = this.collectAllTongueCandidates();
        this.currentTarget = selectTongueTarget(
          {
            x: this.player.position.x,
            y: this.player.position.y + 1.35,
            z: this.player.position.z,
          },
          this._fwd,
          candidates,
        );

        // Stylized crisp air-stream speed streaks during glides, grapples & trampoline launches
        const airSpeed = Math.hypot(this.player.velocity.x, this.player.velocity.y, this.player.velocity.z);
        if (this.player.isGliding || this.player.tongue.isGrappling || (!this.player.onGround && airSpeed > 11.5)) {
          this.speedStreakTimer -= dt;
          if (this.speedStreakTimer <= 0) {
            this.speedStreakTimer = 0.055;
            this.spawnParticles(
              {
                x: this.player.position.x + (Math.random() - 0.5) * 1.4,
                y: this.player.position.y + 0.8 + Math.random() * 1.2,
                z: this.player.position.z + (Math.random() - 0.5) * 1.4,
              },
              1,
              0xeafaff,
              1.4,
              0.4,
            );
          }
        }

        if (this.tongueJustPressed) {
          this.tongueJustPressed = false;
          this.performTongueAction();
        }

        this.hub.update(dt, this.totalTime, this.lanternsLit, this.finalBeaconLit);
        this.ch1.update(dt, this.totalTime, this.player.position);
        this.ch2.update(dt, this.totalTime);
        this.ch3.update(dt, this.totalTime, this.enemies.isCrystalCrabBlocking());
        this.ch4.update(dt, this.totalTime, allThreeLanternsLit(this.lanternsLit));

        const steamPlat = this.ch4.platforms.find((pl) => pl.id === 'c4_steam_updraft');
        const steamActiveNow = Boolean(steamPlat?.active);
        if (steamActiveNow && !this.wasSteamActive) {
          this.audio.playSteamBurst();
          this.showHint('Buxar qaldırıcısı açıldı — üzərində Space tutub zirvəyə qalx!', 4.5);
        }
        this.wasSteamActive = steamActiveNow;

        this.enemies.update(
          dt,
          this.totalTime,
          this.player.position,
          this.player.velocity,
          this.player.onGround,
          () => {
            this.player.velocity.y = 10.5;
            this.hitstopTimer = 0.04;
            this.audio.playEnemyHit();
            this.spawnParticles(this.player.position, 12, 0xd9c9a0, 4, 2.8);
          },
          () => this.applyPlayerDamage(),
          () => {
            if (this.ch2.dropRottedBridge()) {
              this.cameraTrauma = 0.55;
              this.audio.playLand(true);
              this.showHint('Çürük dirək qırıldı — kanyon körpüsü düşdü!', 4.2);
              this.spawnParticles(this.ch2.rottedPillarPos, 18, 0x8a5d3c, 5.2, 4.5);
              this.saveProgress();
            }
          },
          (origin) => {
            this.ch4.spawnEmberBoulder(origin);
            this.showHint('Lava Qolemi köz daşı atdı — dillə soyuq su hovuzuna yönəlt!', 4.2);
          },
          this.finalBeaconLit,
          allThreeLanternsLit(this.lanternsLit),
        );

        let nearestBug: Vec3Like | null = null;
        let nearestBugDist = Infinity;
        for (const bug of this.allBugs) {
          if (bug.collected || !bug.mesh) continue;
          bug.mesh.position.y = bug.baseY + Math.sin(this.totalTime * 3.1 + bug.phase) * 0.25;
          bug.mesh.rotation.y = this.totalTime * 1.4 + bug.phase;
          const wingL = bug.mesh.getObjectByName('wingL');
          const wingR = bug.mesh.getObjectByName('wingR');
          if (wingL && wingR) {
            wingL.rotation.z = 0.35 + Math.sin(this.totalTime * 24 + bug.phase) * 0.35;
            wingR.rotation.z = -0.35 - Math.sin(this.totalTime * 24 + bug.phase) * 0.35;
          }
          const d = Math.hypot(
            bug.position.x - this.player.position.x,
            bug.position.y - (this.player.position.y + 1.2),
            bug.position.z - this.player.position.z,
          );
          if (d < 1.55) {
            this.collectBug(bug);
          } else if (d < nearestBugDist) {
            nearestBugDist = d;
            nearestBug = bug.position;
          }
        }

        if (!this.lanternsLit[0] && this.player.position.distanceTo(this.ch1.lanternPos) < 3.4) {
          this.igniteChapterLantern(0);
        }
        if (!this.lanternsLit[1] && this.player.position.distanceTo(this.ch2.lanternPos) < 3.4) {
          this.igniteChapterLantern(1);
        }
        if (!this.lanternsLit[2] && this.player.position.distanceTo(this.ch3.lanternPos) < 3.4) {
          this.igniteChapterLantern(2);
        }

        for (const cp of this.checkpoints) {
          if (
            Math.hypot(cp.position.x - this.player.position.x, cp.position.z - this.player.position.z) < 4.5 &&
            this.activeCheckpoint.id !== cp.id
          ) {
            this.activeCheckpoint = cp;
            if (!cp.activated) {
              cp.activated = true;
              if (cp.gemMat) cp.gemMat.emissiveIntensity = 1.1;
              this.audio.playSwitchOrCrystal();
              this.spawnParticles({ x: cp.position.x, y: cp.position.y + 2, z: cp.position.z }, 10, 0x2ec4b6, 3, 2.5);
              this.showHint('Keçid daşı aktivləşdi — irəliləyiş yadda saxlanıldı.', 3.2);
            }
            this.saveProgress();
          }
        }

        const zone = detectZone(this.player.position.x, this.player.position.z);
        this.player.updateVisuals(
          dt,
          this.totalTime,
          groundY,
          nearestBug,
          zone === 'chapter3',
          this.currentTarget ? this.currentTarget.position : null,
        );
        this.updateAtmosphere(dt, zone);
      }

      if (this.currentTarget) {
        this.lockOnIndicator.visible = true;
        this.lockOnIndicator.position.set(
          this.currentTarget.position.x,
          this.currentTarget.position.y + 0.9,
          this.currentTarget.position.z,
        );
        this.lockOnIndicator.rotation.y = this.totalTime * 2.8;
        this.lockOnIndicator.scale.setScalar(1 + Math.sin(this.totalTime * 6.5) * 0.12);
      } else {
        this.lockOnIndicator.visible = false;
      }
    } else if (this.phase === 'title') {
      this.player.yaw = THREE.MathUtils.damp(this.player.yaw, 0.58 + Math.sin(this.totalTime * 0.6) * 0.12, 5, dt);
      this.hub.update(dt, this.totalTime, this.lanternsLit, this.finalBeaconLit);
      const groundY = getTerrainHeight(this.player.position.x, this.player.position.z);
      this.player.updateVisuals(dt, this.totalTime, groundY, null, false);
      this.updateAtmosphere(dt, 'hub');
      this.lockOnIndicator.visible = false;
    }

    this.updateParticles(dt);
    this.updateCamera(dt);
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    if (this.phase === 'playing') {
      this.emitHud(false);
    }
    this.scheduleNextFrame();
  };

  private scheduleNextFrame(): void {
    if (this.destroyed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (this.destroyed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (status === gl.UNSIGNALED) {
            this.frameId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync(sync);
            this.frameId = window.setTimeout(this.tick, 80);
          }
        };
        this.frameId = window.setTimeout(poll, 6);
        return;
      }
      this.frameId = window.setTimeout(this.tick, 90);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  public dispose(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('mousemove', this.onLockedMouseMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    el.removeEventListener('contextmenu', this.onContextMenu);
    el.removeEventListener('webglcontextlost', this.onContextLost);
    el.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.tryExitPointerLock();
    this.composer?.dispose();
    this.island.dispose();
    this.audio.dispose();
    this.mats.dispose();
    this.renderer.dispose();
    if (el.parentNode === this.container) {
      this.container.removeChild(el);
    }
  }
}
