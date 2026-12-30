import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GameAudio } from './audio';
import { PlatformerCameraController } from './camera';
import { CollectibleSystem, HAT_NAMES_AZ } from './collectibles';
import {
  ColliderRegistry,
  STEP_HEIGHT,
  SafeGroundTracker,
  WALKABLE_TERRAIN_SLOPE_DEGREES,
  evaluateSlopeSlide,
} from './collision';
import { EnemySystem } from './enemies';
import { FrogTowerPlayer, type CosmeticHatId } from './frogPlayer';
import { buildUnifiedIsland, type UnifiedIslandController } from './island';
import { createMaterialLibrary, type MaterialLibrary } from './materials';
import { NpcSystem, type NpcId } from './npcs';
import { triggerMushroomBounce } from './props';
import { createAtmosphericSkyMaterial, type AtmosphericSkyUniforms } from './shaders';
import {
  GOLEM_UNLOCK_DURATION,
  LANTERN_CINEMATIC_DURATION,
  MAX_HEARTS,
  TOTAL_BUGS,
  TOTAL_CHESTS,
  TOTAL_FLIES,
  TOTAL_VISTAS,
  VISTA_CINEMATIC_DURATION,
  ZONE_NAMES_AZ,
  allThreeLanternsLit,
  applyDamage,
  computeWarmth,
  countLitLanterns,
  detectZone,
  evaluateAchievements,
  evaluateGolemSealStage,
  findNearbyVista,
  fitsUnderCeiling,
  getCameraSensitivityMultiplier,
  getGraphicsPreset,
  getSurfaceDustColorHex,
  getTortoiseDialogue,
  getVistaProgressSummary,
  isLavaStoneSafe,
  selectTongueTarget,
  type WaystoneRouteId,
} from './rules';
import {
  clearSavedRun,
  loadCameraSensitivity,
  loadGraphicsQuality,
  loadSavedRun,
  summarizeSavedRun,
  writeCameraSensitivity,
  writeGraphicsQuality,
  writeSavedRun,
} from './saveState';
import {
  LANDMARKS,
  SEA_LEVEL,
  WATER_POOLS,
  getPathMask,
  getSlopeDegrees,
  getTerrainHeight,
} from './terrain';
import type {
  AchievementId,
  BugCollectible,
  CameraSensitivity,
  CheckpointData,
  CinematicState,
  GamePhase,
  GolemSealStage,
  GraphicsQuality,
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

function rayIntersectAabb(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  box: PlatformBox,
): number | null {
  let tmin = 0;
  let tmax = maxDist;

  if (Math.abs(dx) < 1e-6) {
    if (ox < box.minX || ox > box.maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (box.minX - ox) * inv;
    let t2 = (box.maxX - ox) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dy) < 1e-6) {
    if (oy < box.minY || oy > box.maxY) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (box.minY - oy) * inv;
    let t2 = (box.maxY - oy) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dz) < 1e-6) {
    if (oz < box.minZ || oz > box.maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (box.minZ - oz) * inv;
    let t2 = (box.maxZ - oz) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  return tmin > 0.25 && tmin <= maxDist ? tmin : null;
}

function rayIntersectVerticalCylinder(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  cx: number,
  cz: number,
  radius: number,
  minY: number,
  maxY: number,
): number | null {
  const rx = ox - cx;
  const rz = oz - cz;
  const a = dx * dx + dz * dz;
  if (a < 1e-6) return null;
  const b = 2 * (rx * dx + rz * dz);
  const c = rx * rx + rz * rz - radius * radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const t = (-b - sqrtD) / (2 * a);
  if (t <= 0.25 || t > maxDist) return null;
  const hitY = oy + dy * t;
  if (hitY < minY || hitY > maxY) return null;
  return t;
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
  private readonly rimLight: THREE.DirectionalLight;
  private readonly sunDirection = new THREE.Vector3(34, 42, 24).normalize();
  private readonly audio: GameAudio;
  private readonly mats: MaterialLibrary;
  private readonly colliders: ColliderRegistry;
  private readonly safeGround: SafeGroundTracker;
  private readonly cameraCtrl: PlatformerCameraController;
  private readonly island: UnifiedIslandController;
  private readonly hub: HubController;
  private readonly ch1: Chapter1Controller;
  private readonly ch2: Chapter2Controller;
  private readonly ch3: Chapter3Controller;
  private readonly ch4: Chapter4Controller;
  private readonly enemies: EnemySystem;
  private readonly npcs: NpcSystem;
  private readonly collectibles: CollectibleSystem;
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
  private graphicsQuality: GraphicsQuality = 'high';
  private cameraSensitivity: CameraSensitivity = 'normal';
  private readonly discoveredVistaIds = new Set<string>();
  private readonly unlockedAchievements = new Set<AchievementId>();
  private achievementToastAz: string | null = null;
  private achievementToastTimer = 0;
  private activeHat: CosmeticHatId = 'none';
  private ventHazardCooldown = 0;
  private ch1LanternWarnCooldown = 0;
  private slowFrameAccum = 0;
  private autoFpsSteppedDown = false;
  private ch4SealOpened = false;
  private golemUnlockStarted = false;
  private golemUnlockTimer = 0;
  private golemSealStage: GolemSealStage = 'sealed';
  private cinematic: CinematicState | null = null;
  private readonly _cinematicStartPos = new THREE.Vector3();
  private readonly _cinematicEndPos = new THREE.Vector3();
  private readonly _cinematicStartLook = new THREE.Vector3();
  private readonly _cinematicEndLook = new THREE.Vector3();
  private elapsedPlaySec = 0;
  private totalTime = 0;
  private hitstopTimer = 0;
  private timedHintText: string | null = null;
  private timedHintTimer = 0;
  private wasSteamActive = false;
  private footstepDustTimer = 0;
  private footprintTimer = 0;
  private waterRippleTimer = 0;
  private speedStreakTimer = 0;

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
  private orbitPointerType = 'mouse';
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
  private readonly _rayDir = new THREE.Vector3();
  private readonly _fogColorCool = new THREE.Color(0x5f829e);
  private readonly _fogColorWarm = new THREE.Color(0xb08f6e);
  private readonly _fogColorCanyon = new THREE.Color(0x4c738a);
  private readonly _fogColorCave = new THREE.Color(0x071019);
  private readonly _fogColorVolcano = new THREE.Color(0x2c1310);
  private readonly _fogColorCur = new THREE.Color(0x5f829e);
  private readonly _sunCool = new THREE.Color(0xffc97d);
  private readonly _sunWarm = new THREE.Color(0xffb352);
  private readonly _rimForest = new THREE.Color(0x699cc4);
  private readonly _rimWarm = new THREE.Color(0xffc97a);
  private readonly _rimCanyon = new THREE.Color(0x56a8be);
  private readonly _rimCave = new THREE.Color(0x2ec7ba);
  private readonly _rimVolcano = new THREE.Color(0xff6428);
  private readonly _rimTarget = new THREE.Color(0x699cc4);

  constructor(container: HTMLElement, onHudChange: (snapshot: HudSnapshot) => void, autostart = false) {
    this.container = container;
    this.onHudChange = onHudChange;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.graphicsQuality = loadGraphicsQuality(this.isTouchDevice() ? 'medium' : 'high');
    this.cameraSensitivity = loadCameraSensitivity('normal');

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    const initPreset = getGraphicsPreset(this.graphicsQuality);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, initPreset.maxDpr),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && initPreset.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = this._fogColorCur.clone();
    this.fog = new THREE.FogExp2(0x5f829e, 0.00215);
    this.scene.fog = this.fog;

    // Atmospheric GLSL Sky Dome (Golden twilight sapphire zenith -> apricot-gold horizon)
    const skyGeo = new THREE.SphereGeometry(880, 24, 18);
    this.skyUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: this.sunDirection.clone() },
      uZenithColor: { value: new THREE.Color(0x163864) },
      uMidSkyColor: { value: new THREE.Color(0x3a6c99) },
      uHorizonColor: { value: new THREE.Color(0xd99962) },
      uOpacity: { value: 1 },
    };
    this.skyDomeMat = createAtmosphericSkyMaterial(this.skyUniforms);
    this.scene.add(new THREE.Mesh(skyGeo, this.skyDomeMat));

    // Restrained PBR reflections via RoomEnvironment (prevents washing out shadows & dark caves)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environmentIntensity = 0.24;
    roomEnv.dispose();
    pmrem.dispose();

    const rect = container.getBoundingClientRect();
    const w = Math.max(rect.width, 320);
    const h = Math.max(rect.height, 240);
    this.renderer.setSize(w, h, false);

    this.camera = new THREE.PerspectiveCamera(52, w / h, 0.15, 1350);
    this.cameraCtrl = new PlatformerCameraController(0, 0.22);
    this.cameraCtrl.snapToPlayer(LANDMARKS.hub.spawn);
    this.camera.position.copy(this.cameraCtrl.currentPos);
    this.camera.lookAt(this.cameraCtrl.currentLookAt);

    // High-threshold cinematic HDR Bloom (only lanterns, crystals, bugs & lava bloom — never frogs or flowers)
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
        0.16, // restrained cinematic halo strength
        0.36, // tight soft glow radius
        1.18, // high threshold so sunlit surfaces, white frogs & flowers never blow out
      );
      bloom.enabled = initPreset.bloomEnabled;
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      this.composer = composer;
      this.bloomPass = bloom;
    }

    // Golden Twilight Fairy-Tale Key + Deep Cool Sky/Moss Shadow Fill + Subtle Rim Light
    this.hemiLight = new THREE.HemisphereLight(0x5c8fc2, 0x16241b, 0.42);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffc97d, 1.88);
    this.sunLight.position.set(34, 42, 24);
    this.sunLight.castShadow = !this.isSoftwareGl && initPreset.shadowsEnabled;
    this.sunLight.shadow.mapSize.width = initPreset.shadowMapSize;
    this.sunLight.shadow.mapSize.height = initPreset.shadowMapSize;
    this.sunLight.shadow.radius = 3.2;
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 165;
    const shadowHalf = 36;
    this.sunLight.shadow.camera.left = -shadowHalf;
    this.sunLight.shadow.camera.right = shadowHalf;
    this.sunLight.shadow.camera.top = shadowHalf;
    this.sunLight.shadow.camera.bottom = -shadowHalf;
    this.sunLight.shadow.bias = -0.0003;
    this.sunLight.shadow.normalBias = 0.022;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x699cc4, 0.34);
    this.rimLight.position.set(-24, 18, -26);
    this.scene.add(this.rimLight);

    // Core subsystems
    this.audio = new GameAudio();
    this.mats = createMaterialLibrary(this.renderer);
    this.colliders = new ColliderRegistry();
    this.safeGround = new SafeGroundTracker();
    this.island = buildUnifiedIsland(this.scene, {
      castShadows: !this.isSoftwareGl,
      terrainSegments: this.isSoftwareGl ? 140 : 210,
      maxAnisotropy: Math.min(this.renderer.capabilities.getMaxAnisotropy(), 8),
      maxGrassCount: this.isSoftwareGl ? 1200 : 3200,
      colliders: this.colliders,
    });
    this.island.setGraphicsQuality(this.graphicsQuality);
    this.hub = buildHubZone(this.scene, this.mats, this.colliders);
    this.ch1 = buildChapter1Zone(this.scene, this.mats, this.colliders);
    this.ch2 = buildChapter2Zone(this.scene, this.mats, this.colliders);
    this.ch3 = buildChapter3Zone(this.scene, this.mats, this.colliders);
    this.ch4 = buildChapter4Zone(this.scene, this.mats, this.colliders);
    this.enemies = new EnemySystem(this.scene, this.mats);
    this.npcs = new NpcSystem(this.scene, this.mats, this.colliders);
    this.collectibles = new CollectibleSystem(this.scene, this.mats, this.colliders);
    this.player = new FrogTowerPlayer(this.scene, this.mats);

    const spawn = LANDMARKS.hub.spawn;
    this.player.position.set(spawn.x, spawn.y, spawn.z);
    this.safeGround.reset(spawn);

    this.allPlatforms.push(
      ...this.island.platforms,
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
        for (const vid of this.savedRun.discoveredVistaIds ?? []) {
          this.discoveredVistaIds.add(vid);
        }
        for (const aid of this.savedRun.unlockedAchievements ?? []) {
          this.unlockedAchievements.add(aid);
        }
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
      if (code === 'KeyV') {
        this.triggerNearbyVista();
        return;
      }
      if (code === 'KeyH') {
        this.cycleCosmeticHat();
        return;
      }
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
    if (e.target !== this.renderer.domElement) return;
    this.audio.unlock();
    if (e.pointerType !== 'touch' && document.pointerLockElement === this.renderer.domElement) {
      if (e.button === 0) this.tongueJustPressed = true;
      return;
    }
    if (e.pointerType !== 'touch' && e.button === 0) {
      this.tryRequestPointerLock();
    }
    if (this.orbitPointerId === null) {
      this.orbitPointerId = e.pointerId;
      this.orbitPointerType = e.pointerType || 'mouse';
      this.isDraggingOrbit = true;
      this.dragMovedPx = 0;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.pointerDownButton = e.button;
    }
  };

  private readonly onLockedMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing' || document.pointerLockElement !== this.renderer.domElement) return;
    const sens = getCameraSensitivityMultiplier(this.cameraSensitivity);
    const dx = THREE.MathUtils.clamp(e.movementX || 0, -240, 240);
    const dy = THREE.MathUtils.clamp(e.movementY || 0, -240, 240);
    this.cameraCtrl.applyManualLook(-dx * 0.0024 * sens, dy * 0.0024 * sens);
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
    const dx = THREE.MathUtils.clamp(e.clientX - this.lastPointerX, -140, 140);
    const dy = THREE.MathUtils.clamp(e.clientY - this.lastPointerY, -140, 140);
    this.dragMovedPx += Math.hypot(dx, dy);
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    const isTouch = this.orbitPointerType === 'touch' || e.pointerType === 'touch';
    if (isTouch || this.dragMovedPx > 2 || this.pointerDownButton === 2) {
      const sens = getCameraSensitivityMultiplier(this.cameraSensitivity);
      const yawScale = (isTouch ? 0.0078 : 0.0062) * sens;
      const pitchScale = (isTouch ? 0.0054 : 0.0045) * sens;
      this.cameraCtrl.applyManualLook(-dx * yawScale, dy * pitchScale);
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (!this.isDraggingOrbit || e.pointerId !== this.orbitPointerId) return;
    const wasQuickLeftClick = this.pointerDownButton === 0 && this.dragMovedPx < 7;
    this.isDraggingOrbit = false;
    this.orbitPointerId = null;
    this.orbitPointerType = 'mouse';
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
      collectedFlyIds: this.collectibles.getCollectedFlyIds(),
      openedChestIds: this.collectibles.getOpenedChestIds(),
      unlockedHats: this.collectibles.getUnlockedHats(),
      activeHat: this.activeHat,
      completedQuestIds: this.npcs.getHudState().completedQuestIds,
      discoveredVistaIds: Array.from(this.discoveredVistaIds),
      unlockedAchievements: Array.from(this.unlockedAchievements),
      puzzles: {
        ch1BridgeDropped: this.lanternsLit[0],
        ch2BridgeDropped: this.ch2.bridgeDropped || this.lanternsLit[1],
        ch3DoorOpen: this.ch3.doorOpened || this.lanternsLit[2],
        ch4SealOpen: this.ch4SealOpened || allThreeLanternsLit(this.lanternsLit),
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

  private checkAchievements(announce = true): void {
    const bugsCollected = this.allBugs.filter((b) => b.collected).length;
    const vistasDiscovered = getVistaProgressSummary(Array.from(this.discoveredVistaIds)).count;
    const res = evaluateAchievements({
      lanternsLit: this.lanternsLit,
      finalBeaconLit: this.finalBeaconLit,
      bugsCollected,
      vistasDiscovered,
      alreadyUnlocked: Array.from(this.unlockedAchievements),
    });
    for (const id of res.all) {
      this.unlockedAchievements.add(id);
    }
    if (announce && res.newlyUnlocked.length > 0) {
      this.audio.playAchievementUnlock();
      this.achievementToastAz = res.newlyUnlocked[0].titleAz;
      this.achievementToastTimer = 4.6;
      this.saveProgress();
    }
  }

  public cycleCosmeticHat(): void {
    const unlocked = this.collectibles.getUnlockedHats();
    if (unlocked.length === 0) {
      this.showHint('Papaq açmaq üçün gizli kəşfiyyat sandıqlarını tap! (0/4)', 2.8);
      return;
    }
    const order: CosmeticHatId[] = ['none', ...unlocked];
    const curIdx = order.indexOf(this.activeHat);
    const nextHat = order[(curIdx + 1) % order.length];
    this.activeHat = nextHat;
    this.player.setCosmeticHat(nextHat);
    this.audio.playSwitchOrCrystal();
    this.showHint(`Papaq dəyişdirildi: ${HAT_NAMES_AZ[nextHat]}`, 2.4);
    this.saveProgress();
    this.emitHud(true);
  }

  private resetWorldEntities(): void {
    this.hearts = MAX_HEARTS;
    this.lanternsLit = [false, false, false];
    this.finalBeaconLit = false;
    this.freeExplore = false;
    this.discoveredVistaIds.clear();
    this.unlockedAchievements.clear();
    this.achievementToastAz = null;
    this.achievementToastTimer = 0;
    this.activeHat = 'none';
    this.ventHazardCooldown = 0;
    this.ch1LanternWarnCooldown = 0;
    this.ch4SealOpened = false;
    this.golemUnlockStarted = false;
    this.golemUnlockTimer = 0;
    this.golemSealStage = 'sealed';
    this.cinematic = null;
    this.elapsedPlaySec = 0;
    this.timedHintText = null;
    this.timedHintTimer = 0;
    this.wasSteamActive = false;
    this.footstepDustTimer = 0;
    this.footprintTimer = 0;
    this.waterRippleTimer = 0;

    this.ch1.reset();
    this.ch2.reset();
    this.ch3.reset();
    this.ch4.reset();
    this.npcs.reset();
    this.collectibles.reset();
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

    this.player.abilities.longTongue = false;
    this.player.abilities.lilyGlide = false;
    this.player.abilities.heatResist = false;
    this.player.setCosmeticHat('none');
    this.player.setAnchor(null);
    this.player.setCoolingShield(0);
    this.ch3.setAnchored(false);

    const spawn = LANDMARKS.hub.spawn;
    this.player.position.set(spawn.x, spawn.y, spawn.z);
    this.player.velocity.set(0, 0, 0);
    this.player.yaw = Math.PI;
    this.player.topFrogHugging = false;
    this.safeGround.reset(spawn);
    this.cameraCtrl.resetLook(0, 0.22);
    this.cameraCtrl.snapToPlayer(spawn);
  }

  public startGame(requestLock = true): void {
    this.audio.unlock();
    this.phase = 'playing';
    this.keysDown.clear();
    this.isDraggingOrbit = false;
    this.orbitPointerId = null;
    this.player.yaw = Math.PI;
    this.cameraCtrl.resetLook(0, 0.22);
    this.cameraCtrl.snapToPlayer(this.player.position);
    this.camera.position.copy(this.cameraCtrl.currentPos);
    this.camera.lookAt(this.cameraCtrl.currentLookAt);
    const zoneNow = detectZone(this.player.position.x, this.player.position.z);
    this.audio.setZone(zoneNow);
    this.player.updateVisuals(0.016, this.totalTime, this.player.position.y, null, zoneNow === 'chapter3');
    this.updateAtmosphere(1.0, zoneNow);
    this.island.update(0.016, this.totalTime, this.lanternsLit, this.finalBeaconLit, {
      playerPos: this.player.position,
      zone: zoneNow,
      sunDir: this.sunDirection,
      skyColor: this.skyUniforms.uMidSkyColor.value,
      horizonColor: this.skyUniforms.uHorizonColor.value,
      fogColor: this.fog.color,
      fogDensity: this.fog.density,
      discoveredVistaIds: this.discoveredVistaIds,
    });
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.syncBodyState();
    this.showHint('Qoca Müdrik Qurbağaya (E) yaxınlaş və ya Qərbdəki Meşə Cığırına yollan!', 5);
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

    // Restore lanterns, abilities & chapter shortcuts
    if (save.lanternsLit[0]) {
      this.ch1.igniteLantern(false);
      this.lanternsLit[0] = true;
      this.player.abilities.longTongue = true;
    }
    if (save.puzzles.ch2BridgeDropped) {
      this.ch2.dropRottedBridge();
    }
    if (save.lanternsLit[1]) {
      this.ch2.igniteLantern();
      this.lanternsLit[1] = true;
      this.player.abilities.lilyGlide = true;
    }
    if (save.puzzles.ch3DoorOpen) {
      this.ch3.forceOpenDoor();
    }
    if (save.lanternsLit[2]) {
      this.ch3.igniteLantern();
      this.lanternsLit[2] = true;
      this.player.abilities.heatResist = true;
    }
    const litCount = countLitLanterns(this.lanternsLit);
    if (save.finalBeaconLit && litCount >= 3) {
      this.ch4.forceIgniteFinalBeacon(litCount);
      this.finalBeaconLit = true;
    }
    if (
      allThreeLanternsLit(this.lanternsLit) &&
      (save.finalBeaconLit || save.checkpointId === 'cp_ch4')
    ) {
      this.ch4SealOpened = true;
      this.golemUnlockStarted = true;
      this.golemUnlockTimer = GOLEM_UNLOCK_DURATION;
      this.golemSealStage = 'open';
      this.ch4.forceOpenSeal(litCount);
    }

    // Restore collectibles, cosmetic hats & completed NPC side quests
    this.collectibles.restoreState(save.collectedFlyIds, save.openedChestIds, save.unlockedHats);
    this.npcs.restoreCompletedQuests(save.completedQuestIds);
    if (save.activeHat && save.activeHat !== 'none') {
      this.activeHat = save.activeHat;
      this.player.setCosmeticHat(save.activeHat);
    }

    // Restore discovered scenic vistas & unlocked achievements
    for (const vid of save.discoveredVistaIds ?? []) {
      this.discoveredVistaIds.add(vid);
    }
    for (const aid of save.unlockedAchievements ?? []) {
      this.unlockedAchievements.add(aid);
    }

    // Restore collected bugs
    const bugSet = new Set(save.collectedBugIds);
    for (const b of this.allBugs) {
      if (bugSet.has(b.id)) {
        b.collected = true;
        if (b.mesh) b.mesh.visible = false;
      }
    }
    this.checkAchievements(false);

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
    this.safeGround.reset(this.player.position);

    this.cameraCtrl.resetLook(0, 0.22);
    this.cameraCtrl.snapToPlayer(this.player.position);
    this.camera.position.copy(this.cameraCtrl.currentPos);
    this.camera.lookAt(this.cameraCtrl.currentLookAt);
    this.phase = 'playing';
    this.keysDown.clear();
    this.isDraggingOrbit = false;
    this.orbitPointerId = null;
    this.audio.setPaused(false);
    const resumedZone = detectZone(this.player.position.x, this.player.position.z);
    this.audio.setZone(resumedZone);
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
      discoveredVistaIds: this.discoveredVistaIds,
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
    this.showHint('Sərbəst kəşfiyyat açıldı — qalan milçəkləri, sandıqları və mənzərələri tap!', 5);
    this.emitHud(true);
    this.tryRequestPointerLock();
  }

  public restartGame(): void {
    this.audio.unlock();
    clearSavedRun();
    this.savedRun = null;
    this.resetWorldEntities();

    this.cameraCtrl.resetLook(0, 0.22);
    this.cameraCtrl.snapToPlayer(this.player.position);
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
    // Re-sync title showcase lanterns, vistas & achievements if saved progress exists
    const save = this.savedRun ?? loadSavedRun();
    this.savedRun = save;
    if (save) {
      this.lanternsLit = [save.lanternsLit[0], save.lanternsLit[1], save.lanternsLit[2]];
      this.finalBeaconLit = save.finalBeaconLit;
      for (const vid of save.discoveredVistaIds ?? []) {
        this.discoveredVistaIds.add(vid);
      }
      for (const aid of save.unlockedAchievements ?? []) {
        this.unlockedAchievements.add(aid);
      }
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

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    this.autoFpsSteppedDown = false;
    this.slowFrameAccum = 0;
    writeGraphicsQuality(quality);
    const preset = getGraphicsPreset(quality);

    if (!this.isSoftwareGl) {
      const pr = Math.min(window.devicePixelRatio || 1, preset.maxDpr);
      this.renderer.setPixelRatio(pr);
      this.composer?.setPixelRatio(pr);

      this.renderer.shadowMap.enabled = preset.shadowsEnabled;
      this.sunLight.castShadow = preset.shadowsEnabled;
      if (
        this.sunLight.shadow.mapSize.width !== preset.shadowMapSize ||
        this.sunLight.shadow.mapSize.height !== preset.shadowMapSize
      ) {
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
        this.sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      }
      this.renderer.shadowMap.needsUpdate = true;

      if (this.bloomPass) {
        this.bloomPass.enabled = preset.bloomEnabled;
      }
      this.handleResize();
    }

    this.island.setGraphicsQuality(quality);
    this.emitHud(true);
  }

  public setCameraSensitivity(sens: CameraSensitivity): void {
    this.cameraSensitivity = sens;
    writeCameraSensitivity(sens);
    this.emitHud(true);
  }

  public triggerNearbyVista(): void {
    if (this.phase !== 'playing' || this.cinematic) return;
    const vista = findNearbyVista(this.player.position.x, this.player.position.z, 5.6);
    if (!vista) return;

    this.audio.unlock();
    this.audio.playVistaDiscover();

    const isNew = !this.discoveredVistaIds.has(vista.id);
    if (isNew) {
      this.discoveredVistaIds.add(vista.id);
      this.checkAchievements(true);
      this.saveProgress();
    }

    const vy = getTerrainHeight(vista.x, vista.z);
    this.spawnParticles({ x: vista.x, y: vy + 2.2, z: vista.z }, 18, 0xffe484, 4.4, 3.8);

    const summary = getVistaProgressSummary(Array.from(this.discoveredVistaIds));
    const captionAz = isNew
      ? summary.allDiscovered
        ? `${vista.labelAz} · 4/4 Bütün Mənzərələr Kəşf Edildi!`
        : `${vista.labelAz} · Mənzərə Kəşf Edildi! (${summary.count}/${TOTAL_VISTAS})`
      : `${vista.labelAz} · Panoramik Baxış`;

    // Panoramic 3-second sweep overlooking the lookout's forward direction
    const fwdX = -Math.sin(vista.yaw);
    const fwdZ = -Math.cos(vista.yaw);
    const rightX = Math.cos(vista.yaw);
    const rightZ = -Math.sin(vista.yaw);

    this._cinematicStartPos.set(
      vista.x - fwdX * 3.8 - rightX * 3.2,
      vy + 4.4,
      vista.z - fwdZ * 3.8 - rightZ * 3.2,
    );
    this._cinematicEndPos.set(
      vista.x - fwdX * 2.6 + rightX * 3.6,
      vy + 6.0,
      vista.z - fwdZ * 2.6 + rightZ * 3.6,
    );
    this._cinematicStartLook.set(
      vista.x + fwdX * 26 - rightX * 7,
      vy + 4.6,
      vista.z + fwdZ * 26 - rightZ * 7,
    );
    this._cinematicEndLook.set(
      vista.x + fwdX * 30 + rightX * 7,
      vy + 5.6,
      vista.z + fwdZ * 30 + rightZ * 7,
    );

    this.cinematic = {
      kind: 'vista',
      elapsed: 0,
      duration: VISTA_CINEMATIC_DURATION,
      captionAz,
      targetId: vista.id,
    };

    if (isNew) {
      this.showHint(
        summary.allDiscovered
          ? 'Bütün 4/4 Mənzərə Kəşf Edildi — adanın ən gözəl bucaqlarını gördün!'
          : `${vista.labelAz} kəşf edildi! (${summary.count}/${TOTAL_VISTAS} Mənzərə)`,
        4.6,
      );
    }
    this.emitHud(true);
  }

  private startGolemUnlockCinematic(): void {
    const seal = this.ch4.sealGatePos;
    this.golemUnlockStarted = true;
    this.golemUnlockTimer = 0;
    this.golemSealStage = 'unlocking';
    this.audio.playGolemUnlock();
    this.island.triggerRuneWave('chapter4');
    this.cameraCtrl.addTrauma(0.35);
    this.spawnParticles({ x: seal.x, y: seal.y + 3.7, z: seal.z + 2.6 }, 26, 0xffe066, 5.2, 4.4);

    this._cinematicStartPos.set(seal.x - 2.6, seal.y + 4.5, seal.z + 12.2);
    this._cinematicEndPos.set(seal.x + 2.8, seal.y + 5.4, seal.z + 10.6);
    this._cinematicStartLook.set(seal.x, seal.y + 3.2, seal.z + 1.8);
    this._cinematicEndLook.set(seal.x + 1.2, seal.y + 2.6, seal.z + 0.2);

    this.cinematic = {
      kind: 'golem_unlock',
      elapsed: 0,
      duration: GOLEM_UNLOCK_DURATION,
      captionAz: 'Qıfıllı Lava Qolemi kilidi açır və hörmətlə kənara çəkilir!',
    };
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
    const maxTongueRange = this.player.getTongueMaxRange();
    for (const b of this.allBugs) {
      if (!b.collected) {
        out.push({
          id: `bug:${b.id}`,
          kind: 'bug',
          position: b.position,
          labelAz: 'Parıldayan Böcək · Tut',
          active: true,
          range: Math.min(maxTongueRange, 16.5),
        });
      }
    }
    const chapterCands = [
      ...this.ch1.getTongueCandidates(),
      ...this.ch2.getTongueCandidates(),
      ...this.ch3.getTongueCandidates(),
      ...this.ch4.getTongueCandidates(),
    ];
    for (const cand of chapterCands) {
      out.push({
        ...cand,
        range:
          this.player.abilities.longTongue && cand.kind !== 'lantern'
            ? Math.max(cand.range ?? 13.5, maxTongueRange)
            : cand.range,
      });
    }
    out.push(
      ...this.enemies.getTongueCandidates(),
      ...this.collectibles.getTongueCandidates(maxTongueRange),
      ...this.npcs.getTongueCandidates(),
    );
    return out;
  }

  private handleNpcInteract(npcId: NpcId): void {
    const res = this.npcs.interact(npcId, {
      lanternsLit: this.lanternsLit,
      finalBeaconLit: this.finalBeaconLit,
      fliesCollected: this.collectibles.getFlyCount(),
      totalFlies: TOTAL_FLIES,
      chestsOpened: this.collectibles.getChestCount(),
      totalChests: TOTAL_CHESTS,
    });
    if (res.message) {
      this.showHint(res.message, res.sfx === 'quest_complete' ? 5.2 : 4.2);
    }
    if (res.sfx === 'quest_complete') {
      this.audio.playAchievementUnlock();
      this.spawnParticles(this.player.position, 20, 0xffe46b, 4.8, 4.5);
      this.saveProgress();
    } else if (res.sfx === 'quest_start') {
      this.audio.playSwitchOrCrystal();
    } else {
      this.audio.playSwitchOrCrystal();
    }
    this.emitHud(true);
  }

  private performTongueAction(): void {
    const target = this.currentTarget;

    // Proximity interact fallback for chests & NPCs when pressing E/F nearby without direct lock-on
    if (!target) {
      const nearbyChest = this.collectibles.findNearestUnopenedChest(this.player.position, 4.4);
      if (nearbyChest) {
        const opened = this.collectibles.openChestById(nearbyChest);
        if (opened) {
          this.audio.playAchievementUnlock();
          this.activeHat = opened.hat;
          this.player.setCosmeticHat(opened.hat);
          this.spawnParticles(opened.pos, 24, 0xffd166, 4.8, 4.6);
          this.showHint(`${opened.labelAz} açıldı! Yeni papaq: ${HAT_NAMES_AZ[opened.hat]} (H ilə dəyiş)`, 5.2);
          this.saveProgress();
          this.emitHud(true);
          return;
        }
      }
      const nearbyNpc = this.npcs.findNearestNpc(this.player.position, 4.4);
      if (nearbyNpc) {
        this.handleNpcInteract(nearbyNpc);
        return;
      }
    }

    this.audio.playTongue();
    if (!target) {
      this.player.getForwardVector(this._fwd);
      const reach = this.player.abilities.longTongue ? 7.6 : 5.2;
      this.player.fireTongue(
        {
          x: this.player.position.x + this._fwd.x * reach,
          y: this.player.position.y + 1.4,
          z: this.player.position.z + this._fwd.z * reach,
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

    if (target.kind === 'npc') {
      this.handleNpcInteract(target.id as NpcId);
      return;
    }

    if (target.kind === 'chest') {
      this.player.fireTongue(target.position, false);
      if (target.id.startsWith('chest:')) {
        const opened = this.collectibles.openChestById(target.id);
        if (opened) {
          this.audio.playAchievementUnlock();
          this.activeHat = opened.hat;
          this.player.setCosmeticHat(opened.hat);
          this.spawnParticles(opened.pos, 24, 0xffd166, 4.8, 4.6);
          this.showHint(`${opened.labelAz} açıldı! Yeni papaq: ${HAT_NAMES_AZ[opened.hat]} (H ilə dəyiş)`, 5.2);
          this.saveProgress();
          this.emitHud(true);
        }
      } else {
        const qRes = this.npcs.handleQuestItemAction(target.id);
        if (qRes) {
          this.audio.playBugCollect();
          this.spawnParticles(target.position, 16, 0xd088ff, 4.2, 3.6);
          this.showHint(qRes.message, 4.6);
          this.emitHud(true);
        }
      }
      return;
    }

    if (target.kind === 'grapple') {
      this.player.fireTongue(target.position, true);
      if (target.id.startsWith('c2_')) {
        const msg = this.ch2.handleTongueAction(target.id);
        if (msg) this.showHint(msg, 3.6);
      } else if (target.id.startsWith('c4_')) {
        const res = this.ch4.handleTongueAction(target.id);
        if (res.message) this.showHint(res.message, 3.2);
      }
      const len = Math.hypot(dx, dz) || 1;
      const pullSpd = this.player.abilities.longTongue ? 13.6 : 12.2;
      const pullVy = target.id.startsWith('c4_') ? 13.4 : 11.4;
      this.player.velocity.set((dx / len) * pullSpd, pullVy, (dz / len) * pullSpd);
      this.player.onGround = false;
      this.spawnParticles(target.position, 8, 0xffd166, 3, 2);
      return;
    }

    this.player.fireTongue(target.position, false);

    if (target.kind === 'bug') {
      if (target.id.startsWith('fly:')) {
        const collected = this.collectibles.collectFlyById(target.id);
        if (collected) {
          this.audio.playBugCollect();
          this.spawnParticles(collected.pos, 16, 0xffe45e, 4.4, 3.8);
          this.saveProgress();
          this.showHint(`Qızıl Milçək tapıldı! (${collected.count}/${TOTAL_FLIES})`, 2.8);
          this.emitHud(true);
        }
        return;
      }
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

    if (target.kind === 'crystal_pillar' || target.id === 'c3_shelf_key') {
      const msg = this.ch3.handleTongueAction(target.id);
      if (msg) this.showHint(msg, 3.8);
      this.audio.playSwitchOrCrystal();
      this.spawnParticles(target.position, 12, 0x8cefff, 3.8, 3);
      return;
    }

    if (target.id === 'c2_plug_1' || target.id === 'c2_plug_2' || target.id === 'c2_canyon_bell') {
      const msg = this.ch2.handleTongueAction(target.id);
      if (msg) this.showHint(msg, 4.4);
      this.audio.playSwitchOrCrystal();
      this.cameraCtrl.addTrauma(target.id === 'c2_canyon_bell' ? 0.35 : 0.2);
      this.spawnParticles(target.position, 16, target.id === 'c2_canyon_bell' ? 0xffe46b : 0x72efdd, 4.4, 3.4);
      this.saveProgress();
      return;
    }

    if (target.kind === 'switch' || target.kind === 'ember_boulder' || target.kind === 'volcano_plug') {
      const litCount = countLitLanterns(this.lanternsLit);
      if ((target.kind === 'volcano_plug' || target.id === 'c4_summit_beacon') && litCount < 3) {
        this.audio.playGolemWarning();
        this.showHint(`Əvvəlcə 3 fəsil fənərini yandır! (${litCount}/3)`, 4.5);
        return;
      }
      const res = this.ch4.handleTongueAction(target.id, litCount);
      if (res.message) this.showHint(res.message, 4.5);
      if (res.victoryTriggered) {
        if (litCount < 3) {
          this.showHint(`Əvvəlcə 3 fəsil fənərini yandır! (${litCount}/3)`, 4.5);
        } else {
          this.triggerFinalVictory();
        }
      } else {
        this.audio.playSwitchOrCrystal();
        this.spawnParticles(target.position, 14, 0x5ce2e6, 4.2, 3.2);
      }
      return;
    }

    const hitRes = this.enemies.handleTongueHit(target.id, this.player.position);
    if (hitRes.hit) {
      this.hitstopTimer = 0.045;
      this.cameraCtrl.addTrauma(0.35);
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
    this.checkAchievements(true);
    this.saveProgress();
    this.showHint(`Parıldayan böcək tapıldı! (${count}/${TOTAL_BUGS})`, 2.6);
    this.emitHud(true);
  }

  private igniteChapterLantern(index: 0 | 1 | 2): void {
    let litNow = false;
    let pos: THREE.Vector3 = this.player.position;
    if (index === 0) {
      litNow = this.ch1.igniteLantern(this.player.isSquashed);
      if (!litNow && !this.lanternsLit[0] && this.player.isSquashed) {
        const hint = this.ch1.consumePendingHint();
        if (hint && this.ch1LanternWarnCooldown <= 0) {
          this.ch1LanternWarnCooldown = 2.0;
          this.showHint(hint, 3.6);
        }
        return;
      }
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
    // Unlock signature Chapter Ability!
    if (index === 0) this.player.abilities.longTongue = true;
    else if (index === 1) this.player.abilities.lilyGlide = true;
    else if (index === 2) this.player.abilities.heatResist = true;

    const routeKeys: ReadonlyArray<WaystoneRouteId> = ['chapter1', 'chapter2', 'chapter3'];
    this.island.triggerRuneWave(routeKeys[index]);
    if (allThreeLanternsLit(this.lanternsLit)) {
      this.island.triggerRuneWave('chapter4');
    }

    this.audio.playLanternLit(false);
    this.hitstopTimer = 0.055;
    this.cameraCtrl.addTrauma(0.42);
    this.spawnParticles({ x: pos.x, y: pos.y + 3, z: pos.z }, 24, 0xffd166, 5.5, 5);

    const abilityNamesAz = [
      'Uzun Dil açıldı (20m)!',
      'Nilufər Süzülməsi açıldı!',
      'İsti Müqaviməti açıldı!',
    ];

    // 1.8s lantern ignition mini-cinematic framing the glowing lantern and rune waystone pulse
    const toPlayerX = this.player.position.x - pos.x;
    const toPlayerZ = this.player.position.z - pos.z;
    const len = Math.hypot(toPlayerX, toPlayerZ) || 1;
    const nx = toPlayerX / len;
    const nz = toPlayerZ / len;
    const rx = -nz;
    const rz = nx;
    this._cinematicStartPos.set(pos.x + nx * 6.4 - rx * 2.2, pos.y + 3.4, pos.z + nz * 6.4 - rz * 2.2);
    this._cinematicEndPos.set(pos.x + nx * 7.8 + rx * 2.6, pos.y + 5.2, pos.z + nz * 7.8 + rz * 2.6);
    this._cinematicStartLook.set(pos.x, pos.y + 2.3, pos.z);
    this._cinematicEndLook.set(pos.x, pos.y + 3.2, pos.z);
    this.cinematic = {
      kind: 'lantern',
      elapsed: 0,
      duration: LANTERN_CINEMATIC_DURATION,
      captionAz: `${index + 1}-ci Qədim Fənər Yandı! ${abilityNamesAz[index]}`,
    };

    if (allThreeLanternsLit(this.lanternsLit)) {
      this.showHint(
        `3 fənər yandı! ${abilityNamesAz[index]} Şimaldakı Möhür Qapısına get!`,
        6,
      );
    } else {
      this.showHint(
        `${index + 1}-ci Fənər yandı! ${abilityNamesAz[index]}`,
        5.2,
      );
    }
    this.checkAchievements(true);
    this.saveProgress();
    this.emitHud(true);
  }

  private triggerFinalVictory(): void {
    const litCount = countLitLanterns(this.lanternsLit);
    if (litCount < 3) {
      this.showHint(`Əvvəlcə 3 fəsil fənərini yandır! (${litCount}/3)`, 4.5);
      return;
    }
    this.finalBeaconLit = true;
    this.audio.playLanternLit(true);
    this.cameraCtrl.addTrauma(0.65);
    const bp = LANDMARKS.chapter4.finalBeacon;
    this.spawnParticles({ x: bp.x, y: bp.y + 5.5, z: bp.z }, 36, 0xfff09e, 7.5, 7);
    const count = this.allBugs.filter((b) => b.collected).length;
    this.bestBugs = writeBestBugs(count);
    this.checkAchievements(true);
    this.saveProgress();
    if (!this.freeExplore) {
      this.phase = 'victory';
      this.tryExitPointerLock();
      this.syncBodyState();
      this.emitHud(true);
    }
  }

  private applyPlayerDamage(preferSafeGround = false): void {
    if (this.player.invulnTimer > 0 || this.phase !== 'playing') return;
    this.audio.playHurt();
    this.player.triggerHurtFlash();
    this.hitstopTimer = 0.06;
    this.cameraCtrl.addTrauma(0.58);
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
      const target = preferSafeGround
        ? this.safeGround.getSafeReturnPoint(this.activeCheckpoint.position)
        : this.activeCheckpoint.position;
      this.player.position.set(target.x, target.y + 0.55, target.z);
      this.player.velocity.set(0, 0, 0);
      this.showHint(
        res.topFrogHugging
          ? '1 ürək qaldı! Üst qurbağa bərk sarıldı — diqqətli ol!'
          : preferSafeGround
            ? 'Təhlükəsiz yerə qayıtdın!'
            : 'Son keçid daşına qayıtdın.',
        3.2,
      );
    }
    this.emitHud(true);
  }

  private lastSupportedByPlatform = false;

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

    this.cameraCtrl.getForwardXZ(this._fwd);
    this.cameraCtrl.getRightXZ(this._right);
    this._move.set(0, 0, 0).addScaledVector(this._right, inX).addScaledVector(this._fwd, -inZ);

    const squashHeld =
      this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight') || this.mobileSquashHeld;
    const jumpHeld = this.keysDown.has('Space') || this.mobileJumpHeld;
    const lowCeiling = this.hasLowCeilingAbove(p.position.x, p.position.z, p.position.y);
    const wantsSquash = squashHeld || lowCeiling;

    // Chapter 3 Bottom-Frog Anchor toggle on Shift near pressure plate
    const plateDist = Math.hypot(
      p.position.x - this.ch3.platePosition.x,
      p.position.z - this.ch3.platePosition.z,
    );
    if (this.squashJustPressed) {
      this.audio.playSquash();
      if (p.isTowerSplit || this.ch3.plateAnchored) {
        if (plateDist < 3.8 || this.player.isTowerSplit) {
          this.ch3.setAnchored(false);
          p.setAnchor(null);
          this.showHint('Qüllə yenidən birləşdi!', 2.4);
          this.squashJustPressed = false;
        }
      } else if (plateDist < 3.4 && Math.abs(p.position.y - this.ch3.platePosition.y) < 2.2) {
        this.ch3.setAnchored(true);
        p.setAnchor(this.ch3.platePosition);
        this.showHint('Alt qurbağa düyməni basır — indi kiçik qurbağa ilə yuxarı qalx! (Shift: birləş)', 4.2);
        this.squashJustPressed = false;
      }
    }

    if (this.squashJustPressed) {
      if (p.onGround) {
        p.triggerSquashImpulse(-3.6);
      } else {
        p.velocity.y = Math.min(p.velocity.y, -15.5);
        p.isSlamming = true;
      }
      this.squashJustPressed = false;
    }
    p.isSquashed = wantsSquash && p.onGround && !p.isTowerSplit;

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

    // 35-degree slope anti-hop & downhill slide enforcement
    const slope = evaluateSlopeSlide(p.position.x, p.position.z, this.lastSupportedByPlatform);

    const speed = p.isSquashed
      ? SQUASH_SPEED
      : p.isGliding && p.abilities.lilyGlide
        ? MOVE_SPEED * 1.12
        : MOVE_SPEED;
    const accel = p.onGround ? 14 : p.isGliding && p.abilities.lilyGlide ? 8.0 : 6.2;
    if (!p.tongue.isGrappling) {
      p.velocity.x = THREE.MathUtils.damp(p.velocity.x, this._move.x * speed, accel, dt);
      p.velocity.z = THREE.MathUtils.damp(p.velocity.z, this._move.z * speed, accel, dt);
    }

    if (slope.isSliding && p.onGround && !this.lastSupportedByPlatform) {
      p.velocity.x = THREE.MathUtils.damp(p.velocity.x, slope.slideVx, 10, dt);
      p.velocity.z = THREE.MathUtils.damp(p.velocity.z, slope.slideVz, 10, dt);
    }

    if (this._move.lengthSq() > 0.02) {
      let diff = Math.atan2(this._move.x, this._move.z) - p.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.yaw += diff * (1 - Math.exp(-13 * dt));
    }

    if (p.jumpBufferTimer > 0 && p.coyoteTimer > 0 && !lowCeiling) {
      if (!slope.canJump) {
        p.jumpBufferTimer = 0;
        p.coyoteTimer = 0;
      } else {
        p.velocity.y = JUMP_VY;
        p.onGround = false;
        p.coyoteTimer = 0;
        p.jumpBufferTimer = 0;
        p.isSquashed = false;
        p.triggerSquashImpulse(4.4);
        this.audio.playJump();
        this.spawnParticles(p.position, 6, 0xc9db9f, 2.4, 1.4);
      }
    }

    if (!jumpHeld && p.velocity.y > 4.2 && !p.tongue.isGrappling) {
      p.velocity.y *= Math.exp(-9.0 * dt);
    }

    p.isGliding = !p.onGround && jumpHeld && p.velocity.y < 0.2 && !p.isSlamming;
    p.velocity.y -= GRAVITY * dt;
    const glideCap = p.abilities.lilyGlide ? -1.9 : GLIDE_FALL_VY;
    if (p.isGliding && p.velocity.y < glideCap) {
      p.velocity.y = THREE.MathUtils.damp(p.velocity.y, glideCap, 12, dt);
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

    // Horizontal AABB collision (skip `col_*` auto-generated boxes so circular trees/rocks use ColliderRegistry slide!)
    const nextX = p.position.x + p.velocity.x * dt;
    const nextZ = p.position.z + p.velocity.z * dt;
    const radius = 0.62;
    const curHeight = p.getCurrentHeight();
    let blockedX = false;
    let blockedZ = false;

    for (const plat of this.allPlatforms) {
      if (!plat.active) continue;
      if (plat.id.startsWith('col_')) continue;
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

      if (plat.maxY > p.position.y + STEP_HEIGHT && plat.minY < p.position.y + curHeight) {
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

    // Natural steep-cliff barrier: trails (pathMask > 0.2) & platforms are always walkable;
    // normal terrain is walkable up to 46°; only steeper off-trail rock walls block walking uphill.
    const hasWalkablePlatformAt = (cx: number, cz: number): boolean => {
      for (const plat of this.allPlatforms) {
        if (
          !plat.active ||
          plat.id.startsWith('col_') ||
          plat.kind === 'ceiling' ||
          plat.kind === 'steam_updraft' ||
          plat.kind === 'water_hazard' ||
          plat.kind === 'lava_hazard'
        ) {
          continue;
        }
        if (
          cx + radius * 0.65 >= plat.minX &&
          cx - radius * 0.65 <= plat.maxX &&
          cz + radius * 0.65 >= plat.minZ &&
          cz - radius * 0.65 <= plat.maxZ &&
          plat.maxY >= p.position.y - 1.35 &&
          plat.maxY <= p.position.y + STEP_HEIGHT
        ) {
          return true;
        }
      }
      return false;
    };

    if (
      !blockedX &&
      !hasWalkablePlatformAt(nextX, p.position.z) &&
      getPathMask(nextX, p.position.z) <= 0.2
    ) {
      const nextTerrY = getTerrainHeight(nextX, p.position.z);
      if (
        nextTerrY > p.position.y + STEP_HEIGHT * 0.45 &&
        getSlopeDegrees(nextX, p.position.z) > WALKABLE_TERRAIN_SLOPE_DEGREES
      ) {
        blockedX = true;
      }
    }
    if (
      !blockedZ &&
      !hasWalkablePlatformAt(p.position.x, nextZ) &&
      getPathMask(p.position.x, nextZ) <= 0.2
    ) {
      const nextTerrY = getTerrainHeight(p.position.x, nextZ);
      if (
        nextTerrY > p.position.y + STEP_HEIGHT * 0.45 &&
        getSlopeDegrees(p.position.x, nextZ) > WALKABLE_TERRAIN_SLOPE_DEGREES
      ) {
        blockedZ = true;
      }
    }

    if (blockedX) p.velocity.x = 0;
    else p.position.x = nextX;

    if (blockedZ) p.velocity.z = 0;
    else p.position.z = nextZ;

    // Global smooth solid cylinder/box/sphere slide resolution (prevents passing through ANY solid prop!)
    const slideRes = this.colliders.resolveHorizontalSlide(
      p.position.x,
      p.position.y,
      p.position.z,
      radius,
      curHeight,
      18,
    );
    if (slideRes.collided) {
      p.position.x = slideRes.x;
      p.position.z = slideRes.z;
    }

    // Vertical resolution (auto step-up up to STEP_HEIGHT = 0.85m for stairs, curbs & bridge decks)
    const prevY = p.position.y;
    p.position.y += p.velocity.y * dt;

    let supportY = -999;
    let supportPlat: PlatformBox | null = null;
    for (const plat of this.allPlatforms) {
      if (!plat.active || plat.id.startsWith('col_') || plat.kind === 'ceiling' || plat.kind === 'steam_updraft') continue;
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
          this.applyPlayerDamage(true);
          return 0;
        }
        continue;
      }
      if (plat.maxY <= prevY + STEP_HEIGHT && plat.maxY > supportY) {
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
        this.showHint('Lava yolu çox istidir! 46m Soyuq Su Hövzəsindəki Su Bəndini aç!', 3.6);
        this.applyPlayerDamage(true);
        return supportY;
      }
      if (supportPlat && supportPlat.kind === 'trampoline') {
        const slamBonus = p.isSlamming ? 2.4 : 0;
        p.velocity.y = (supportPlat.bounceVy ?? 14.5) + slamBonus;
        p.onGround = false;
        p.isSlamming = false;
        p.triggerSquashImpulse(slamBonus > 0 ? 6.4 : 5.4);
        const ch1Msg = this.ch1.triggerMushroomBounceById(supportPlat.id);
        if (ch1Msg) {
          this.showHint(ch1Msg, 3.6);
        } else if (supportPlat.mesh instanceof THREE.Group) {
          triggerMushroomBounce(supportPlat.mesh, slamBonus > 0 ? 1.35 : 1.0);
        }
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
        const landWaterY = this.getWaterRippleSurfaceY(p.position.x, p.position.y, p.position.z);
        if (landWaterY !== null) {
          this.island.spawnWaterRipple(p.position.x, landWaterY, p.position.z, isHard ? 3.2 : 2.3);
        }
        if (isHard) {
          this.cameraCtrl.addTrauma(0.18);
        }
      }
      p.velocity.y = 0;
      p.onGround = true;
      p.isSlamming = false;
      this.lastSupportedByPlatform = supportPlat !== null;

      // Record safe flat ground spot for smooth water/lava recovery
      const inLavaDanger =
        (supportPlat?.kind === 'lava_stone' && !isLavaStoneSafe(supportPlat.coolTimer ?? 0)) ||
        this.ch4.isVentErupting(p.position);
      this.safeGround.recordIfSafe(p.position, this.lastSupportedByPlatform, inLavaDanger);

      // Biome-aware running footstep dust puffs, trail footprints & shallow water ripples
      const runSpeed = Math.hypot(p.velocity.x, p.velocity.z);
      if (runSpeed > 1.8 && !p.isSquashed) {
        const zoneNow = detectZone(p.position.x, p.position.z);
        const pathMask = getPathMask(p.position.x, p.position.z);
        const dustColor = getSurfaceDustColorHex(zoneNow, pathMask > 0.35);

        const waterY = this.getWaterRippleSurfaceY(p.position.x, p.position.y, p.position.z);
        if (waterY !== null) {
          this.waterRippleTimer -= dt;
          if (this.waterRippleTimer <= 0) {
            this.waterRippleTimer = Math.max(0.18, 0.36 - runSpeed * 0.018);
            this.island.spawnWaterRipple(p.position.x, waterY, p.position.z, 1.95);
          }
        } else if (pathMask > 0.2 || zoneNow === 'chapter4') {
          this.footprintTimer -= dt;
          if (this.footprintTimer <= 0) {
            this.footprintTimer = Math.max(0.19, 0.36 - runSpeed * 0.016);
            this.island.spawnFootprint(p.position.x, p.position.y, p.position.z, p.yaw, dustColor);
          }
        }

        if (runSpeed > 2.4) {
          this.footstepDustTimer -= dt;
          if (this.footstepDustTimer <= 0) {
            this.footstepDustTimer = Math.max(0.16, 0.34 - runSpeed * 0.018);
            this.spawnParticles(
              { x: p.position.x, y: p.position.y + 0.12, z: p.position.z },
              2,
              dustColor,
              1.6,
              1.1,
            );
          }
        }
      }
    } else {
      p.onGround = false;
      this.lastSupportedByPlatform = false;
    }

    // Chapter 4 erupting steam vents hazard (mitigated by Heat Resist ability!)
    if (this.ventHazardCooldown > 0) {
      this.ventHazardCooldown = Math.max(0, this.ventHazardCooldown - dt);
    } else if (this.ch4.isVentErupting(p.position)) {
      this.ventHazardCooldown = 1.65;
      if (p.abilities.heatResist) {
        p.velocity.y = Math.max(p.velocity.y, 9.2);
        p.onGround = false;
        this.audio.playSteamBurst();
        this.spawnParticles(p.position, 12, 0x9cf0ff, 3.6, 3.2);
        this.showHint('İsti Müqaviməti səni qızmar buxardan qorudu!', 2.6);
      } else {
        this.showHint('Buxar püskürməsi! 3-cü fənərin İsti Müqaviməti kömək edir.', 3.2);
        this.applyPlayerDamage(true);
        return supportY > -500 ? supportY : p.position.y;
      }
    }

    if (p.position.y < SEA_LEVEL - 0.8) {
      this.island.spawnWaterRipple(p.position.x, SEA_LEVEL + 0.08, p.position.z, 3.0);
      this.applyPlayerDamage(true);
      return SEA_LEVEL;
    }
    return supportY > -500 ? supportY : p.position.y - 3;
  }

  private getWaterRippleSurfaceY(x: number, y: number, z: number): number | null {
    // Shallow coastal shoreline around island perimeter & sandy coves
    if (y <= SEA_LEVEL + 0.92 && y >= SEA_LEVEL - 0.5) {
      return SEA_LEVEL + 0.08;
    }
    // Dynamic check across all multi-tier carved diorama water pools (Lotus Pond, Creek, Cascades, Cold Pool)
    for (let i = 0; i < WATER_POOLS.length; i++) {
      const wp = WATER_POOLS[i];
      const nd = Math.hypot((x - wp.x) / (wp.radiusX + 1.0), (z - wp.z) / (wp.radiusZ + 1.0));
      if (nd <= 1.0 && y <= wp.surfaceY + 0.55 && y >= wp.bedY - 0.4) {
        return wp.surfaceY + 0.05;
      }
    }
    return null;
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

  private resolveSpringArmHitDist(pivot: THREE.Vector3, desired: THREE.Vector3): number | null {
    this._rayDir.subVectors(desired, pivot);
    const maxDist = this._rayDir.length();
    if (maxDist < 0.05) return null;
    this._rayDir.divideScalar(maxDist);

    const ox = pivot.x;
    const oy = pivot.y;
    const oz = pivot.z;
    const dx = this._rayDir.x;
    const dy = this._rayDir.y;
    const dz = this._rayDir.z;

    let closestHit: number | null = null;
    const consider = (t: number | null) => {
      if (t !== null && (closestHit === null || t < closestHit)) {
        closestHit = t;
      }
    };

    // 1. Terrain height ray-march (catches cliffs, hills, canyon walls, volcano slopes & cave rim)
    const steps = 14;
    let prevT = maxDist * 0.12;
    let prevClearance = oy + dy * prevT - (getTerrainHeight(ox + dx * prevT, oz + dz * prevT) + 0.72);
    for (let i = 1; i <= steps; i++) {
      const t = maxDist * (0.12 + (0.88 * i) / steps);
      const sx = ox + dx * t;
      const sy = oy + dy * t;
      const sz = oz + dz * t;
      const clearance = sy - (getTerrainHeight(sx, sz) + 0.72);
      if (clearance < 0) {
        const denom = prevClearance - clearance;
        const frac = denom > 1e-4 ? Math.max(0, Math.min(1, prevClearance / denom)) : 0.5;
        consider(prevT + (t - prevT) * frac);
        break;
      }
      prevT = t;
      prevClearance = clearance;
    }

    // 2. Active solid & ceiling platform boxes (Hollow Log Tunnel, Cave Shrine walls, Seal Gate, Ancient Tree AABBs)
    const searchLimit = closestHit ?? maxDist;
    for (let i = 0; i < this.allPlatforms.length; i++) {
      const plat = this.allPlatforms[i];
      if (!plat.active) continue;
      if (plat.kind !== 'solid' && plat.kind !== 'ceiling') continue;
      if (plat.maxY - plat.minY < 0.65) continue;
      consider(rayIntersectAabb(ox, oy, oz, dx, dy, dz, searchLimit, plat));
    }

    // 3. Major cylindrical landmarks (Hub Ancient Tree trunk & Chapter 4 Seal Gateway towers)
    const tree = LANDMARKS.hub.ancientTree;
    consider(
      rayIntersectVerticalCylinder(ox, oy, oz, dx, dy, dz, closestHit ?? maxDist, tree.x, tree.z, 3.3, tree.y - 1, tree.y + 16),
    );
    const bridge = LANDMARKS.chapter4.redBridgeStart;
    consider(
      rayIntersectVerticalCylinder(
        ox,
        oy,
        oz,
        dx,
        dy,
        dz,
        closestHit ?? maxDist,
        bridge.x - 5.2,
        bridge.z,
        1.25,
        bridge.y - 1,
        bridge.y + 7.6,
      ),
    );
    consider(
      rayIntersectVerticalCylinder(
        ox,
        oy,
        oz,
        dx,
        dy,
        dz,
        closestHit ?? maxDist,
        bridge.x + 5.2,
        bridge.z,
        1.25,
        bridge.y - 1,
        bridge.y + 7.6,
      ),
    );

    // 4. Chapter 3 open-sky circular stone amphitheater wall containment when inside the arena
    const cave = LANDMARKS.chapter3.caveCenter;
    const pivotCaveDist = Math.hypot(ox - cave.x, oz - cave.z);
    if (pivotCaveDist < 17.5) {
      const capSteps = 10;
      const limit = closestHit ?? maxDist;
      for (let i = 1; i <= capSteps; i++) {
        const t = limit * (i / capSteps);
        const sx = ox + dx * t;
        const sy = oy + dy * t;
        const sz = oz + dz * t;
        const inOpenWestMouth = sx < cave.x - 5 && Math.abs(sz - (cave.z + 3.5)) < 6.8;
        const r = Math.hypot(sx - cave.x, sz - cave.z);
        if (!inOpenWestMouth && r > 16.2 && sy < cave.y + 8.6) {
          consider(t);
          break;
        }
      }
    }

    return closestHit;
  }

  private computeExtraCameraHitDist(pivot: THREE.Vector3, desired: THREE.Vector3): number | null {
    // Additional check for Chapter 3 circular amphitheater containment & structural AABBs
    this._rayDir.subVectors(desired, pivot);
    const maxDist = this._rayDir.length();
    if (maxDist < 0.05) return null;
    this._rayDir.divideScalar(maxDist);
    const ox = pivot.x;
    const oy = pivot.y;
    const oz = pivot.z;
    const dx = this._rayDir.x;
    const dy = this._rayDir.y;
    const dz = this._rayDir.z;

    let closest: number | null = null;
    const consider = (t: number | null) => {
      if (t !== null && (closest === null || t < closest)) closest = t;
    };

    for (let i = 0; i < this.allPlatforms.length; i++) {
      const plat = this.allPlatforms[i];
      if (!plat.active || plat.id.startsWith('col_')) continue;
      if (plat.kind !== 'solid' && plat.kind !== 'ceiling') continue;
      if (plat.maxY - plat.minY < 0.7) continue;
      consider(rayIntersectAabb(ox, oy, oz, dx, dy, dz, closest ?? maxDist, plat));
    }

    const cave = LANDMARKS.chapter3.caveCenter;
    if (Math.hypot(ox - cave.x, oz - cave.z) < 17.5) {
      const limit = closest ?? maxDist;
      for (let i = 1; i <= 10; i++) {
        const t = limit * (i / 10);
        const sx = ox + dx * t;
        const sy = oy + dy * t;
        const sz = oz + dz * t;
        const inOpenWestMouth = sx < cave.x - 5 && Math.abs(sz - (cave.z + 3.5)) < 6.8;
        if (!inOpenWestMouth && Math.hypot(sx - cave.x, sz - cave.z) > 16.2 && sy < cave.y + 8.6) {
          consider(t);
          break;
        }
      }
    }
    return closest;
  }

  private updateCamera(dt: number): void {
    const px = this.player.position.x;
    const py = this.player.position.y;
    const pz = this.player.position.z;

    if (this.phase === 'title') {
      this.cameraCtrl.updateTitle(this.camera, dt, this.totalTime, LANDMARKS.hub.spawn);
      return;
    }

    if (this.cinematic && this.phase === 'playing') {
      const rawT = Math.max(0, Math.min(1, this.cinematic.elapsed / Math.max(0.1, this.cinematic.duration)));
      this.cameraCtrl.updateCinematic(this.camera, dt, {
        startPos: this._cinematicStartPos,
        endPos: this._cinematicEndPos,
        startLook: this._cinematicStartLook,
        endLook: this._cinematicEndLook,
        progress01: rawT,
        targetFov: this.cinematic.kind === 'vista' ? 60 : 54,
      });
      this.sunLight.position.set(px + 28, py + 46, pz + 22);
      this.sunLight.target.position.set(px, py, pz);
      return;
    }

    // Estimate extra occlusion hit from structural non-`col_` platform boxes & amphitheater wall
    const desiredDist = this.player.isGliding || this.player.tongue.isGrappling ? 5.6 : 4.3;
    const hd = Math.cos(this.cameraCtrl.pitch) * desiredDist;
    const vo = Math.sin(this.cameraCtrl.pitch) * desiredDist;
    this._targetLook.set(px, py + 1.25, pz);
    this._desiredCam.set(
      px + Math.sin(this.cameraCtrl.yaw) * hd,
      py + 1.25 + vo,
      pz + Math.cos(this.cameraCtrl.yaw) * hd,
    );
    const extraRayHitDist = this.computeExtraCameraHitDist(this._targetLook, this._desiredCam);

    this.cameraCtrl.updateGameplay(this.camera, dt, {
      playerPos: this.player.position,
      playerYaw: this.player.yaw,
      playerVel: this.player.velocity,
      onGround: this.player.onGround,
      isGrappling: this.player.tongue.isGrappling,
      isGliding: this.player.isGliding,
      colliders: this.colliders,
      extraRayHitDist,
      autoFollowEnabled: true,
    });

    this.sunLight.position.set(px + 28, py + 46, pz + 22);
    this.sunLight.target.position.set(px, py, pz);
  }

  private updateAtmosphere(dt: number, zone: ZoneId): void {
    const warmth = computeWarmth(this.lanternsLit, this.finalBeaconLit);
    const targetFog = this._fogColorCur;
    if (zone === 'chapter3') {
      targetFog.copy(this._fogColorCave).lerp(this._fogColorCool, 0.42);
    } else if (zone === 'chapter4' && !this.finalBeaconLit) {
      targetFog.copy(this._fogColorVolcano);
    } else if (zone === 'chapter2') {
      targetFog.copy(this._fogColorCanyon).lerp(this._fogColorWarm, warmth * 0.45);
    } else {
      targetFog.copy(this._fogColorCool).lerp(this._fogColorWarm, warmth);
    }
    (this.scene.background as THREE.Color).lerp(targetFog, 1 - Math.exp(-3 * dt));
    this.fog.color.copy(this.scene.background as THREE.Color);

    const targetSkyOpacity = zone === 'chapter3' ? 0.85 : zone === 'chapter4' && !this.finalBeaconLit ? 0.35 : 1;
    this.skyUniforms.uTime.value = this.totalTime;
    this.skyUniforms.uOpacity.value = THREE.MathUtils.damp(this.skyUniforms.uOpacity.value, targetSkyOpacity, 3, dt);
    this.skyUniforms.uHorizonColor.value.lerp(targetFog, 1 - Math.exp(-2.5 * dt));

    const targetDensity =
      zone === 'chapter3'
        ? 0.0038
        : zone === 'chapter2'
          ? 0.00235 - warmth * 0.00032
          : zone === 'chapter4' && !this.finalBeaconLit
            ? 0.00265
            : this.finalBeaconLit
              ? 0.00145
              : 0.00215 - warmth * 0.00042;
    this.fog.density = THREE.MathUtils.damp(this.fog.density, targetDensity, 2.5, dt);

    const targetEnv =
      zone === 'chapter3' ? 0.18 : zone === 'chapter4' && !this.finalBeaconLit ? 0.16 : 0.24;
    this.scene.environmentIntensity = THREE.MathUtils.damp(this.scene.environmentIntensity, targetEnv, 3, dt);

    const targetSun = zone === 'chapter3' ? 1.05 : zone === 'chapter4' && !this.finalBeaconLit ? 1.52 : 1.88 + warmth * 0.28;
    this.sunLight.intensity = THREE.MathUtils.damp(this.sunLight.intensity, targetSun, 3, dt);
    this.sunLight.color.lerpColors(this._sunCool, this._sunWarm, warmth);

    // Keep soft shadow frustum tightly centered on the frog tower across the compact diorama island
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

    const targetHemi = zone === 'chapter3' ? 0.36 : zone === 'chapter4' && !this.finalBeaconLit ? 0.34 : 0.42 + warmth * 0.08;
    this.hemiLight.intensity = THREE.MathUtils.damp(this.hemiLight.intensity, targetHemi, 3, dt);

    // Biome-aware opposing rim/fill light for animated-film silhouette separation
    let targetRimIntensity = 0.34 + warmth * 0.1;
    if (zone === 'chapter3') {
      this._rimTarget.copy(this._rimCave);
      targetRimIntensity = 0.32;
    } else if (zone === 'chapter4' && !this.finalBeaconLit) {
      this._rimTarget.copy(this._rimVolcano);
      targetRimIntensity = 0.52;
    } else if (zone === 'chapter2') {
      this._rimTarget.copy(this._rimCanyon);
      targetRimIntensity = 0.36;
    } else {
      this._rimTarget.copy(this._rimForest).lerp(this._rimWarm, warmth * 0.7);
    }
    this.rimLight.color.lerp(this._rimTarget, 1 - Math.exp(-3 * dt));
    this.rimLight.intensity = THREE.MathUtils.damp(this.rimLight.intensity, targetRimIntensity, 3, dt);
    this.rimLight.target.position.set(
      this.player.position.x,
      this.player.position.y,
      this.player.position.z,
    );
    this.rimLight.position.set(
      this.player.position.x - this.sunDirection.x * 50,
      this.player.position.y + 26,
      this.player.position.z - this.sunDirection.z * 50,
    );

    // Subtle cinematic bloom only on bright emissives (lanterns, crystals, bugs & lava)
    if (this.bloomPass) {
      const targetBloom = zone === 'chapter3' ? 0.18 : zone === 'chapter4' ? 0.24 : 0.16;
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
    const fliesCollected = this.collectibles.getFlyCount();
    const chestsOpened = this.collectibles.getChestCount();
    const npcHud = this.npcs.getHudState();
    const nearbyVista = findNearbyVista(this.player.position.x, this.player.position.z, 5.4);
    const vistaSummary = getVistaProgressSummary(Array.from(this.discoveredVistaIds));
    let hintText = this.timedHintTimer > 0 ? this.timedHintText : null;
    if (!hintText && zone === 'hub' && this.player.position.distanceTo(this.hub.tortoisePos) < 6.4) {
      hintText = getTortoiseDialogue(this.lanternsLit, this.finalBeaconLit, bugsCollected);
    }
    if (!hintText && !allThreeLanternsLit(this.lanternsLit)) {
      const seal = LANDMARKS.chapter4.redBridgeStart;
      if (Math.hypot(this.player.position.x - seal.x, this.player.position.z - (seal.z + 2.5)) < 11.5) {
        hintText = 'Qıfıllı Lava Qolemi qapını qoruyur — kilidi açmaq üçün 3 qədim fənəri yandır!';
      }
    }
    if (!hintText && nearbyVista) {
      hintText = `Mənzərə Nöqtəsi · ${nearbyVista.labelAz}`;
    }

    let activeObjectiveAz: string | null = null;
    if (npcHud.activeQuestLabelAz) {
      activeObjectiveAz = npcHud.activeQuestLabelAz;
    } else if (zone === 'chapter1' && !this.lanternsLit[0]) {
      activeObjectiveAz = this.ch1.activeObjectiveAz;
    } else if (zone === 'chapter2' && !this.lanternsLit[1]) {
      activeObjectiveAz = this.ch2.activeObjectiveAz;
    } else if (zone === 'chapter3' && !this.lanternsLit[2]) {
      activeObjectiveAz = this.ch3.activeObjectiveAz;
    } else if (zone === 'chapter4' && !this.finalBeaconLit) {
      activeObjectiveAz = this.ch4.activeObjectiveAz;
    } else if (!this.lanternsLit[0]) {
      activeObjectiveAz = this.ch1.activeObjectiveAz;
    } else if (!this.lanternsLit[1]) {
      activeObjectiveAz = this.ch2.activeObjectiveAz;
    } else if (!this.lanternsLit[2]) {
      activeObjectiveAz = this.ch3.activeObjectiveAz;
    } else if (!this.finalBeaconLit) {
      activeObjectiveAz = this.ch4.activeObjectiveAz;
    } else {
      activeObjectiveAz = `Sərbəst Kəşfiyyat · ${fliesCollected}/${TOTAL_FLIES} Milçək`;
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
      fliesCollected,
      totalFlies: TOTAL_FLIES,
      chestsOpened,
      totalChests: TOTAL_CHESTS,
      vistasDiscovered: vistaSummary.count,
      totalVistas: TOTAL_VISTAS,
      nearbyVistaId: nearbyVista ? nearbyVista.id : null,
      nearbyVistaLabelAz: nearbyVista ? nearbyVista.labelAz : null,
      nearbyVistaDiscovered: nearbyVista ? this.discoveredVistaIds.has(nearbyVista.id) : false,
      graphicsQuality: this.graphicsQuality,
      cameraSensitivity: this.cameraSensitivity,
      unlockedAchievements: Array.from(this.unlockedAchievements),
      achievementToastAz: this.achievementToastTimer > 0 ? this.achievementToastAz : null,
      cinematicActive: this.cinematic !== null,
      cinematicCaptionAz: this.cinematic ? this.cinematic.captionAz : null,
      golemSealStage: this.golemSealStage,
      savedRun: summarizeSavedRun(this.savedRun),
      zone,
      zoneNameAz: ZONE_NAMES_AZ[zone],
      activeObjectiveAz,
      activeQuestLabelAz: npcHud.activeQuestLabelAz,
      raceTimerSec: npcHud.raceTimerSec,
      raceCheckpointsDone: npcHud.raceCheckpointsDone,
      raceCheckpointsTotal: npcHud.raceCheckpointsTotal,
      abilities: {
        longTongue: this.player.abilities.longTongue,
        lilyGlide: this.player.abilities.lilyGlide,
        heatResist: this.player.abilities.heatResist,
      },
      activeHat: this.activeHat,
      unlockedHats: this.collectibles.getUnlockedHats(),
      hintText,
      targetLabelAz: this.currentTarget ? this.currentTarget.labelAz : null,
      muted: this.audio.muted,
      elapsedSec: Math.round(this.elapsedPlaySec),
      freeExplore: this.freeExplore,
      isSquashed: this.player.isSquashed,
      isGliding: this.player.isGliding,
      isAnchored: this.player.isTowerSplit || this.ch3.plateAnchored,
      lavaCoolRemaining: Math.ceil(this.ch4.getLavaCoolRemaining()),
      waterCoolRemaining: Math.ceil(this.ch4.getWaterCoolRemaining()),
      compassYaw: -this.cameraCtrl.yaw,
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
      snap.fliesCollected,
      snap.chestsOpened,
      snap.vistasDiscovered,
      snap.nearbyVistaId,
      snap.nearbyVistaDiscovered,
      snap.graphicsQuality,
      snap.cameraSensitivity,
      snap.unlockedAchievements,
      snap.achievementToastAz,
      snap.cinematicActive,
      snap.cinematicCaptionAz,
      snap.golemSealStage,
      snap.savedRun?.lanternsLitCount ?? null,
      snap.savedRun?.bugsCollected ?? null,
      snap.savedRun?.vistasDiscovered ?? null,
      snap.savedRun?.zone ?? null,
      snap.zone,
      snap.activeObjectiveAz,
      snap.activeQuestLabelAz,
      snap.raceTimerSec != null ? Math.round(snap.raceTimerSec * 10) : null,
      snap.raceCheckpointsDone,
      snap.abilities,
      snap.activeHat,
      snap.hintText,
      snap.targetLabelAz,
      snap.muted,
      snap.isSquashed,
      snap.isGliding,
      snap.isAnchored,
      snap.lavaCoolRemaining,
      snap.waterCoolRemaining,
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
    this.audio.setZone(activeZone);
    this.island.update(dt, this.totalTime, this.lanternsLit, this.finalBeaconLit, {
      playerPos: this.player.position,
      zone: activeZone,
      sunDir: this.sunDirection,
      skyColor: this.skyUniforms.uMidSkyColor.value,
      horizonColor: this.skyUniforms.uHorizonColor.value,
      fogColor: this.fog.color,
      fogDensity: this.fog.density,
      discoveredVistaIds: this.discoveredVistaIds,
    });

    if (this.phase === 'playing') {
      this.elapsedPlaySec += dt;
      if (this.timedHintTimer > 0) {
        this.timedHintTimer = Math.max(0, this.timedHintTimer - dt);
      }
      if (this.ch1LanternWarnCooldown > 0) {
        this.ch1LanternWarnCooldown = Math.max(0, this.ch1LanternWarnCooldown - dt);
      }
      if (this.achievementToastTimer > 0) {
        this.achievementToastTimer = Math.max(0, this.achievementToastTimer - dt);
        if (this.achievementToastTimer === 0) {
          this.achievementToastAz = null;
          this.emitHud(true);
        }
      }

      // Lightweight Auto-FPS Mobile Guard: gently cap DPR if sustained <24fps on High quality
      if (!this.isSoftwareGl && !this.autoFpsSteppedDown && this.graphicsQuality === 'high') {
        if (rawDt > 0.042) {
          this.slowFrameAccum += dt;
          if (this.slowFrameAccum > 3.5) {
            this.autoFpsSteppedDown = true;
            this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.1));
            this.handleResize();
          }
        } else {
          this.slowFrameAccum = Math.max(0, this.slowFrameAccum - dt * 0.5);
        }
      }

      if (this.cinematic) {
        this.cinematic.elapsed += dt;
        if (this.cinematic.elapsed >= this.cinematic.duration) {
          this.cinematic = null;
          this.emitHud(true);
        }
      }

      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      } else {
        let groundY = getTerrainHeight(this.player.position.x, this.player.position.z);
        if (!this.cinematic) {
          groundY = this.updatePlayerPhysics(dt);
        } else {
          this.player.velocity.x *= Math.max(0, 1 - dt * 10);
          this.player.velocity.z *= Math.max(0, 1 - dt * 10);
        }

        this.player.getForwardVector(this._fwd);
        const candidates = this.collectAllTongueCandidates();
        this.currentTarget = this.cinematic
          ? null
          : selectTongueTarget(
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
        if (
          !this.cinematic &&
          (this.player.isGliding || this.player.tongue.isGrappling || (!this.player.onGround && airSpeed > 11.5))
        ) {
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
          if (!this.cinematic) {
            this.performTongueAction();
          }
        }

        // Padlock Lava Golem Seal Gate state progression
        const allLit = allThreeLanternsLit(this.lanternsLit);
        const seal = this.ch4.sealGatePos;
        const gateDist = Math.hypot(this.player.position.x - seal.x, this.player.position.z - (seal.z + 2.5));
        const nearGate = gateDist < 12.5;

        if (allLit && !this.ch4SealOpened) {
          if (!this.golemUnlockStarted && gateDist < 17.5 && !this.cinematic) {
            this.startGolemUnlockCinematic();
          }
          if (this.golemUnlockStarted) {
            this.golemUnlockTimer = Math.min(GOLEM_UNLOCK_DURATION, this.golemUnlockTimer + dt);
            if (this.golemUnlockTimer >= GOLEM_UNLOCK_DURATION) {
              this.ch4SealOpened = true;
              this.saveProgress();
              this.showHint('Möhür Qapısı açıldı — Qırmızı Daş Körpüdən Vulkan Zirvəsinə qalx!', 5.2);
            }
          }
        }

        const golemUnlockProgress = this.ch4SealOpened
          ? 1
          : this.golemUnlockStarted
            ? Math.min(1, this.golemUnlockTimer / GOLEM_UNLOCK_DURATION)
            : 0;
        this.golemSealStage = allLit
          ? this.ch4SealOpened
            ? 'open'
            : this.golemUnlockStarted
              ? evaluateGolemSealStage(true, nearGate, this.golemUnlockTimer, GOLEM_UNLOCK_DURATION)
              : 'sealed'
          : evaluateGolemSealStage(false, nearGate, 0, GOLEM_UNLOCK_DURATION);

        this.hub.update(dt, this.totalTime, this.lanternsLit, this.finalBeaconLit);
        this.ch1.update(dt, this.totalTime, this.player.position, this.player.isSquashed);
        const ch1Hint = this.ch1.consumePendingHint();
        if (ch1Hint) this.showHint(ch1Hint, 3.8);

        this.ch2.update(dt, this.totalTime, this.player.position);

        const wasCh3DoorOpen = this.ch3.doorOpened;
        this.ch3.update(
          dt,
          this.totalTime,
          this.enemies.isCrystalCrabBlocking(),
          this.player.position,
          this.player.isTowerSplit || this.ch3.plateAnchored,
        );
        if (!wasCh3DoorOpen && this.ch3.doorOpened) {
          this.audio.playSwitchOrCrystal();
          this.cameraCtrl.addTrauma(0.25);
          this.showHint('Daş qapı açıldı — 3-cü Qədim Fənər səni gözləyir!', 4.8);
          this.saveProgress();
        }

        this.ch4.update(
          dt,
          this.totalTime,
          this.ch4SealOpened,
          golemUnlockProgress,
          this.lanternsLit,
          this.player.position,
        );
        this.player.setCoolingShield(this.ch4.lavaBridgeSolidified ? 1 : 0);
        const ch4Hint = this.ch4.consumeHint();
        if (ch4Hint) this.showHint(ch4Hint, 4.4);

        this.npcs.update(dt, this.totalTime, this.player.position);
        const npcMsg = this.npcs.consumePendingMessage();
        if (npcMsg) {
          this.audio.playSwitchOrCrystal();
          this.showHint(npcMsg, 4.0);
          this.emitHud(true);
        }

        this.collectibles.update(
          dt,
          this.totalTime,
          this.player.position,
          (flyInfo) => {
            this.audio.playBugCollect();
            this.spawnParticles(flyInfo.pos, 16, 0xffe45e, 4.4, 3.8);
            this.saveProgress();
            this.showHint(`Qızıl Milçək tapıldı! (${flyInfo.count}/${TOTAL_FLIES})`, 2.8);
            this.emitHud(true);
          },
          (sparklePos, shouldChime) => {
            this.spawnParticles(sparklePos, 2, 0xffe97d, 1.8, 1.6);
            if (shouldChime) {
              this.audio.playBugCollect();
            }
          },
        );

        const steamActiveNow = this.ch4.lavaBridgeSolidified;
        if (steamActiveNow && !this.wasSteamActive) {
          this.audio.playSteamBurst();
          this.cameraCtrl.addTrauma(0.24);
          this.spawnParticles(LANDMARKS.chapter4.coldWaterPool, 22, 0x7df6ff, 5.2, 4.4);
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
          () => this.applyPlayerDamage(false),
          () => {
            if (this.ch2.dropRottedBridge()) {
              this.cameraCtrl.addTrauma(0.55);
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
          this.ch4SealOpened,
          this.golemSealStage,
          golemUnlockProgress,
          () => {
            this.audio.playGolemWarning();
            this.cameraCtrl.addTrauma(0.16);
            const gPos = this.enemies.getGolemPosition();
            if (gPos) {
              this.spawnParticles({ x: gPos.x, y: gPos.y + 0.6, z: gPos.z + 0.5 }, 10, 0xff922b, 3.2, 2.2);
            }
            this.showHint('Qıfıllı Lava Qolemi xəbərdarlıq edir — kilidi açmaq üçün 3 qədim fənəri yandır!', 4.2);
          },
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
      this.npcs.update(dt, this.totalTime, this.player.position);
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
    this.npcs.dispose();
    this.collectibles.dispose();
    this.island.dispose();
    this.audio.dispose();
    this.mats.dispose();
    this.renderer.dispose();
    if (el.parentNode === this.container) {
      this.container.removeChild(el);
    }
  }
}
