import * as THREE from 'three';
import {
  AchievementToast,
  DamageIndicator,
  EnemySpawnSpec,
  EnemyUnitKind,
  GamePhase,
  HitFeedback,
  HudSnapshot,
  MissionConfig,
  MissionLoadout,
  MissionStats,
  ObjectiveSnapshot,
  RadioMessage,
  ReloadState,
  ShellType,
  TargetMarker,
  ThermalMode,
} from './types';
import { STORY_OPERATIONS } from './operations';
import { StageDirector } from './director';
import { buildFieldUnit } from './fieldUnits';
import { TerrainSystem } from './terrain';
import { buildMissionEnvironment, getParticleTexture } from './textures';
import { buildEnemyUnit, buildPlayerTank, TankRig } from './tankBuilder';
import { buildWorld, BuiltWorld, DestructibleProp } from './worldBuilder';
import { TankAudioEngine } from './audio';
import { boxCollider, segmentContact, separation } from './collision';
import type { Collider, Hull, Point3 } from './collision';
import { applyRenderBudget, disposeObjects, optimizeRig } from './batching';
import type { Settings } from './settings';
import { FieldTraining, TRAINING_KEY } from './fieldTraining';
import { isTouchPlay, isRotatedPlay, localDelta, localPoint } from './viewport';
import {
  ACHIEVEMENTS,
  DEFAULT_STATS,
  DEFAULT_UPGRADES,
  getDifficultySpec,
  getPlayerBonuses,
} from './progression';
import { MISSION_STORIES, pickBark, RadioLine } from './narrative';

interface SalvageDrop {
  mesh: THREE.Group;
  ring: THREE.Mesh;
  kind: 'hull' | 'ammo' | 'bonds';
  x: number;
  y: number;
  z: number;
  age: number;
}

interface EnemyEntity {
  id: string;
  kind: EnemyUnitKind;
  label: string;
  wave: number;
  spawned: boolean;
  alive: boolean;
  isStructure: boolean;
  isBoss: boolean;
  rig: TankRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  maxSpeed: number;
  turnRate: number;
  turretWorldYaw: number;
  turretRate: number;
  gunPitch: number;
  recoil: number;
  hp: number;
  maxHp: number;
  frontArmor: number;
  sideArmor: number;
  rearArmor: number;
  damage: number;
  reloadTime: number;
  reloadTimer: number;
  patrol: Array<[number, number]>;
  patrolIdx: number;
  runner?: Array<[number, number]>;
  runnerIndex: number;
  aiState: 'patrol' | 'engage' | 'flank';
  behavior: 'standard' | 'charger' | 'sniper';
  spawnAfter: number;
  telegraphing: boolean;
  telegraphAt: number;
  bossPhase: number;
  flankDir: number;
  stateTimer: number;
  nextSteerCheck: number;
  avoidanceYaw: number | null;
  spottedTimer: number;
  lastRutX: number;
  lastRutZ: number;
  smokeAccum: number;
  barrelHeat: number;
  hitRadius: number;
  hitHeight: number;
  canFire: boolean;
}

interface Projectile {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fromPlayer: boolean;
  shellType: ShellType | 'mg' | 'enemy';
  damage: number;
  pen: number;
  splashRadius: number;
  gravity: number;
  age: number;
  maxAge: number;
  ricocheted: boolean;
}

interface Particle {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  vel: THREE.Vector3;
  age: number;
  life: number;
  sizeStart: number;
  sizeEnd: number;
  alphaStart: number;
  gravity: number;
  drag: number;
  rotSpeed: number;
}

interface FlyingTurret {
  obj: THREE.Object3D;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  settled: boolean;
}

interface Shockwave {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  maxScale: number;
}

interface FlashLight {
  light: THREE.PointLight;
  age: number;
  life: number;
  startIntensity: number;
}

interface SmokeCloud {
  x: number;
  y: number;
  z: number;
  radius: number;
  life: number;
  maxLife: number;
  emitTimer: number;
}

interface BarrageStrike {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  x: number;
  y: number;
  z: number;
  radius: number;
  delay: number;
  shells: number;
  shellTimer: number;
  hostile: boolean;
  age: number;
  fired: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function moveTowardAngle(
  current: number,
  target: number,
  maxDelta: number
): number {
  const diff = wrapAngle(target - current);
  if (Math.abs(diff) <= maxDelta) return target;
  return current + Math.sign(diff) * maxDelta;
}

function getUnitStats(kind: EnemyUnitKind, diffLevel: number) {
  const hpMul = 0.92 + (diffLevel - 1) * 0.08;
  switch (kind) {
    case 'sentry':
      return {
        hp: 70,
        maxSpeed: 3.3,
        turnRate: 1.55,
        turretRate: 1.8,
        frontArmor: 24,
        sideArmor: 18,
        rearArmor: 18,
        damage: 7 + diffLevel,
        reload: 4.5,
        hitRadius: 1.15,
        hitHeight: 1.96,
        isStructure: false,
        isBoss: false,
        canFire: true,
      };
    case 'scout':
      return {
        hp: 105,
        maxSpeed: 7.2,
        turnRate: 1.25,
        turretRate: 1.25,
        frontArmor: 44,
        sideArmor: 26,
        rearArmor: 24,
        damage: 12 + diffLevel,
        reload: 4.8,
        hitRadius: 2,
        hitHeight: 2.13,
        isStructure: false,
        isBoss: false,
        canFire: true,
      };
    case 'command':
      return {
        hp: 295,
        maxSpeed: 0,
        turnRate: 0,
        turretRate: 0,
        frontArmor: 88,
        sideArmor: 88,
        rearArmor: 88,
        damage: 0,
        reload: 99,
        hitRadius: 6.4,
        hitHeight: 4.3,
        isStructure: true,
        isBoss: false,
        canFire: false,
      };
    case 'ifv':
      return {
        hp: Math.round(135 * hpMul),
        maxSpeed: 13.5,
        turnRate: 1.05,
        turretRate: 1.4,
        frontArmor: 70,
        sideArmor: 45,
        rearArmor: 35,
        damage: 16 + diffLevel * 2,
        reload: 3.1,
        hitRadius: 3.0,
        hitHeight: 2.3,
        isStructure: false,
        isBoss: false,
        canFire: true,
      };
    case 'mbt':
      return {
        hp: Math.round(240 * hpMul),
        maxSpeed: 10.5,
        turnRate: 0.78,
        turretRate: 0.95,
        frontArmor: 132,
        sideArmor: 80,
        rearArmor: 55,
        damage: 28 + diffLevel * 3.5,
        reload: 4.3,
        hitRadius: 3.45,
        hitHeight: 2.55,
        isStructure: false,
        isBoss: false,
        canFire: true,
      };
    case 'heavy':
      return {
        hp: Math.round(470 * hpMul),
        maxSpeed: 8.2,
        turnRate: 0.58,
        turretRate: 0.82,
        frontArmor: 178,
        sideArmor: 108,
        rearArmor: 72,
        damage: 42 + diffLevel * 4,
        reload: 4.8,
        hitRadius: 4.35,
        hitHeight: 3.35,
        isStructure: false,
        isBoss: true,
        canFire: true,
      };
    case 'bunker':
      return {
        hp: Math.round(265 * hpMul),
        maxSpeed: 0,
        turnRate: 0,
        turretRate: 0.75,
        frontArmor: 125,
        sideArmor: 125,
        rearArmor: 100,
        damage: 30 + diffLevel * 3,
        reload: 4.2,
        hitRadius: 4.1,
        hitHeight: 3.4,
        isStructure: true,
        isBoss: false,
        canFire: true,
      };
    case 'radar':
      return {
        hp: Math.round(145 * hpMul),
        maxSpeed: 0,
        turnRate: 0,
        turretRate: 0,
        frontArmor: 50,
        sideArmor: 50,
        rearArmor: 50,
        damage: 0,
        reload: 99,
        hitRadius: 3.2,
        hitHeight: 4.5,
        isStructure: true,
        isBoss: false,
        canFire: false,
      };
    case 'depot':
      return {
        hp: Math.round(115 * hpMul),
        maxSpeed: 0,
        turnRate: 0,
        turretRate: 0,
        frontArmor: 35,
        sideArmor: 35,
        rearArmor: 35,
        damage: 0,
        reload: 99,
        hitRadius: 4.1,
        hitHeight: 3.2,
        isStructure: true,
        isBoss: false,
        canFire: false,
      };
  }
}

export class TankGameEngine {
  private training = new FieldTraining();
  private analogForward = 0;
  private analogTurn = 0;
  private aimObstructed = false;
  private serviceTimer = 0;
  private serviced = false;
  private touchMode = isTouchPlay();
  private viewportObserver: ResizeObserver | null = null;
  private readonly options: Settings;
  private fireQueued = false;
  private preparing = true;
  private deploymentInFlight = false;
  private disposed = false;
  private slowFrames = 0;
  private touchStart: {
    x: number;
    y: number;
    moved: number;
    id: number;
  } | null = null;
  private readonly container: HTMLElement;
  private readonly onHud: (snap: HudSnapshot) => void;
  private readonly minimapCanvasRef: { current: HTMLCanvasElement | null };

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly audio: TankAudioEngine;

  private sunLight: THREE.DirectionalLight | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;
  private envTex: THREE.Texture | null = null;
  private terrain: TerrainSystem | null = null;
  private world: BuiltWorld | null = null;
  private dynamicGroup = new THREE.Group();
  private decalGroup = new THREE.Group();

  private mission: MissionConfig = STORY_OPERATIONS[0];
  private director = new StageDirector(STORY_OPERATIONS[0].operation!);
  private objectiveRing: THREE.Mesh | null = null;
  private escortRig: TankRig | null = null;
  private routeMeters = 0;
  private routeProgress = 0;
  private breachReached = false;
  private stageContactCount = 0;
  private stageGrace = 0;
  private stageElapsed = 0;
  private stageBarrageTimer = 0;
  private attackOwners = new Set<EnemyEntity>();
  private nextVolleyAt = 0;
  private maxAttackers = 2;
  private failureReason: string | undefined;
  private stageSignal = '';
  private stageSignalUntil = 0;
  private practiceUnit: EnemyEntity | null = null;
  private phase: GamePhase = 'title';
  private rafId = 0;
  private lastTime = 0;
  private simTime = 0;
  private elapsedSec = 0;
  private hudTimer = 0;
  private briefingTimer = 0;
  private hitstopTimer = 0;

  // Player tank state
  private playerRig!: TankRig;
  private pX = 0;
  private pY = 0;
  private pZ = 0;
  private pYaw = 0;
  private pSpeed = 0;
  private pTurnVel = 0;
  private pPitch = 0;
  private pRoll = 0;
  private pRecoil = 0;
  private pChassisKick = 0;
  private pTurretWorldYaw = 0;
  private pTurretAngularVel = 0;
  private pGunPitch = 0;
  private pBarrelHeat = 0;
  private pHp = 350;
  private pMaxHp = 350;
  private loadout: MissionLoadout = {
    upgrades: { ...DEFAULT_UPGRADES },
    livery: 'auto',
    difficultyTier: 'standard',
    unlockedAchievements: [],
    lifetimeStats: { ...DEFAULT_STATS },
  };
  private pReloadTime = 2.95;
  private pReloadDuration = 2.95;
  private pReloadTimer = 0;
  private pReloadJustReady = false;
  private pReloadJammed = false;
  private pReloadAttempted = false;
  private pOvercharged = false;
  private pBoostTimer = 0;
  private readonly pBoostDuration = 3.5;
  private pBoostCooldown = 0;
  private pBoostMaxCooldown = 14.0;
  private pShell: ShellType = 'apfsds';
  private pAmmoAp = 28;
  private pAmmoHe = 18;
  private pMgCooldown = 0;
  private pMgHeat = 0;
  private pSmokeCharges = 3;
  private pSmokeCooldown = 0;
  private pArtilleryCharges = 2;
  private pArtilleryCooldown = 0;
  private readonly pArtilleryMaxCooldown = 30;
  private pRepairCharges = 2;
  private pRepairTimer = 0;
  private readonly pRepairDuration = 3.2;
  private pTrackDamagedTimer = 0;
  private pLastRutX = 0;
  private pLastRutZ = 0;
  private pDustTimer = 0;
  private pExhaustTimer = 0;
  private pInSmoke = false;
  private pAntPitch = 0;
  private pAntRoll = 0;

  // Camera & aiming
  private camYaw = 0;
  private camPitch = -0.14;
  private camShake = 0;
  private camRecoilKick = 0;
  private scoped = false;
  private zoomLevel: 1 | 3 | 8 = 1;
  private thermal: ThermalMode = 'off';
  private pointerLocked = false;
  private pointerX = 640;
  private pointerY = 360;
  private draggingOrbit = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private keys = new Set<string>();
  private mouseDownLeft = false;

  // Aim telemetry
  private aimWorld = new THREE.Vector3();
  private aimScreenX = 0;
  private aimScreenY = 0;
  private boreScreenX = 0;
  private boreScreenY = 0;
  private boreAligned = false;
  private aimRange = 120;
  private aimTargetName: string | null = null;
  private aimPenChance: 'high' | 'medium' | 'low' | 'none' = 'none';

  // World entities & VFX
  private enemies: EnemyEntity[] = [];
  private projectiles: Projectile[] = [];
  private particles: Particle[] = [];
  private flyingTurrets: FlyingTurret[] = [];
  private shockwaves: Shockwave[] = [];
  private flashLights: FlashLight[] = [];
  private smokeClouds: SmokeCloud[] = [];
  private barrageStrikes: BarrageStrike[] = [];
  private rutInstances: THREE.InstancedMesh | null = null;
  private rutCursor = 0;
  private craterDecals: THREE.Mesh[] = [];
  private dustMotes: THREE.Points | null = null;
  private charredMat = new THREE.MeshStandardMaterial({
    color: 0x1b1917,
    roughness: 0.94,
    metalness: 0.25,
  });

  // Shared geometries/materials for VFX
  private smokeTex = getParticleTexture('smoke');
  private fireTex = getParticleTexture('fire');
  private flashTex = getParticleTexture('flash');
  private craterTex = getParticleTexture('crater');
  private rutTex = getParticleTexture('rut');
  private rutGeo = new THREE.PlaneGeometry(0.76, 1.85);
  private craterGeo = new THREE.PlaneGeometry(1, 1);
  private ringGeo = new THREE.RingGeometry(0.72, 1.0, 28);
  private tracerGeo = new THREE.CylinderGeometry(0.08, 0.08, 4.2, 8);
  private mgTracerGeo = new THREE.CylinderGeometry(0.032, 0.032, 2.6, 6);
  private raycaster = new THREE.Raycaster();
  private tmpV1 = new THREE.Vector3();
  private tmpV2 = new THREE.Vector3();
  private tmpV3 = new THREE.Vector3();
  private tmpNdc = new THREE.Vector2();
  private tmpQuat = new THREE.Quaternion();
  private tmpQuat2 = new THREE.Quaternion();
  private tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  // Stats & Feedback
  private feedbackSeq = 1;
  private hitFeedback: HitFeedback | null = null;

  private damageArcs: DamageIndicator[] = [];
  private shotsFired = 0;
  private shotsHit = 0;
  private penetrations = 0;
  private ricochets = 0;
  private killsArmor = 0;
  private killsLight = 0;
  private killsStructures = 0;
  private damageTaken = 0;
  private flankHits = 0;
  private ammoRacks = 0;
  private perfectReloads = 0;
  private scopedKills = 0;
  private closeKills = 0;
  private longKills = 0;
  private ricochetsBlocked = 0;
  private salvageCollected = 0;
  private depotsDestroyed = 0;
  private streak = 0;
  private maxStreak = 0;
  private streakTimer = 0;
  private readonly streakWindow = 18.0;
  private scoreLive = 0;
  private streakBonds = 0;
  private salvageBonds = 0;
  private contractDone = false;
  private usedRepair = false;
  private usedSmoke = false;
  private usedBoost = false;
  private lowHullSpoken = false;
  private lastBarkTime = -10;
  private openingStep = 0;
  private radioCurrent: RadioMessage | null = null;
  private radioQueue: Array<{ line: RadioLine; durationMs: number }> = [];
  private salvageDrops: SalvageDrop[] = [];
  private sessionUnlocked = new Set<string>();
  private newAchievements: string[] = [];
  private toastQueue: AchievementToast[] = [];
  private activeToast: { toast: AchievementToast; expiresAt: number } | null =
    null;
  private killFeedRich: Array<{
    id: number;
    text: string;
    isBoss?: boolean;
    isGold?: boolean;
  }> = [];
  private lastStats: MissionStats | null = null;

  constructor(
    container: HTMLElement,
    onHud: (snap: HudSnapshot) => void,
    minimapCanvasRef: { current: HTMLCanvasElement | null },
    options: Settings,
    loadout?: MissionLoadout
  ) {
    this.options = options;
    if (loadout) this.loadout = loadout;
    this.container = container;
    this.onHud = onHud;
    this.minimapCanvasRef = minimapCanvasRef;

    this.rutGeo.rotateX(-Math.PI / 2);
    this.craterGeo.rotateX(-Math.PI / 2);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.tracerGeo.rotateX(Math.PI / 2);
    this.mgTracerGeo.rotateX(Math.PI / 2);

    this.renderer = new THREE.WebGLRenderer({
      antialias: options.quality === 'high',
      powerPreference: 'high-performance',
    });
    const gl = this.renderer.getContext(),
      info = gl.getExtension('WEBGL_debug_renderer_info');
    if (
      options.quality === 'balanced' &&
      info &&
      /swiftshader|llvmpipe|software/i.test(
        gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
      )
    ) {
      this.options = { ...options, quality: 'performance' };
      options = this.options;
    }
    this.renderer.setPixelRatio(
      Math.min(
        window.devicePixelRatio || 1,
        options.quality === 'high'
          ? 1.5
          : options.quality === 'performance'
            ? 0.8
            : 1,
        1800 / Math.max(1, container.clientWidth)
      )
    );
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );
    this.renderer.shadowMap.enabled = options.quality !== 'performance';
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      46,
      (container.clientWidth || window.innerWidth) /
        Math.max(1, container.clientHeight || window.innerHeight),
      0.35,
      1400
    );

    this.scene.add(this.decalGroup);
    this.scene.add(this.dynamicGroup);

    this.audio = new TankAudioEngine();
    this.audio.setMuted(options.muted);

    this.pointerX = (container.clientWidth || window.innerWidth) * 0.5;
    this.pointerY = (container.clientHeight || window.innerHeight) * 0.44;

    this.bindEvents();
    this.viewportObserver = new ResizeObserver(this.handleResize);
    this.viewportObserver.observe(container);

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public getCanvasElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public setLoadout(loadout: MissionLoadout): void {
    this.loadout = loadout;
  }

  public enableTraining() {
    this.training.begin();
  }

  public finishTraining(skip = false) {
    if (!this.training.active || (!skip && this.training.step < 5)) return;
    this.training.end();
    if (this.practiceUnit) {
      this.practiceUnit.rig.root.removeFromParent();
      disposeObjects([this.practiceUnit.rig.root]);
      this.enemies = this.enemies.filter((e) => e !== this.practiceUnit);
      this.practiceUnit = null;
    }
    this.stageGrace = 5.2;
    this.attackOwners.clear();
    this.nextVolleyAt = 0;
    try {
      localStorage.setItem(TRAINING_KEY, skip ? 'skipped' : 'complete');
    } catch {
      /* Training still works without storage. */
    }
    // Practice never spends campaign supplies or advances a contract.
    const bonuses = getPlayerBonuses(this.loadout.upgrades),
      spawn = this.mission.playerSpawn;
    this.pX = spawn.x;
    this.pZ = spawn.z;
    this.pY = this.terrain!.getHeight(spawn.x, spawn.z);
    this.pYaw = this.pTurretWorldYaw = this.camYaw = spawn.yaw;
    this.pSpeed = this.pTurnVel = this.analogForward = this.analogTurn = 0;
    this.camPitch = -0.14;
    this.pGunPitch = this.pRecoil = this.camShake = this.camRecoilKick = 0;
    this.pReloadTimer =
      this.pSmokeCooldown =
      this.pRepairTimer =
      this.pMgHeat =
      this.pMgCooldown =
        0;
    this.pBoostTimer =
      this.pBoostCooldown =
      this.pTrackDamagedTimer =
      this.pBarrelHeat =
        0;
    this.pHp = this.pMaxHp;
    this.pAmmoAp = 36 + bonuses.extraAp;
    this.pAmmoHe = 24 + bonuses.extraHe;
    this.pSmokeCharges = 3 + bonuses.extraSmoke;
    this.pArtilleryCharges = 2;
    this.pArtilleryCooldown = 0;
    this.pRepairCharges = 2 + bonuses.extraRepair;
    this.pOvercharged =
      this.pReloadAttempted =
      this.pReloadJammed =
      this.usedBoost =
      this.usedSmoke =
      this.usedRepair =
        false;
    this.pReloadDuration = this.pReloadTime;
    this.pReloadJustReady = true;
    this.shotsFired = this.shotsHit = this.scoreLive = this.perfectReloads = 0;
    this.pShell = 'apfsds';
    this.scoped = false;
    this.zoomLevel = 1;
    this.thermal = 'off';
    this.applyThermalMaterials();
    this.pInSmoke = false;
    this.smokeClouds = [];
    this.playerRig.root.visible = true;
    while (this.projectiles.length)
      this.removeProjectile(this.projectiles.length - 1);
    for (const p of this.particles) {
      p.sprite.removeFromParent();
      p.mat.dispose();
    }
    this.particles = [];
    for (const sw of this.shockwaves) {
      sw.mesh.removeFromParent();
      sw.mat.dispose();
    }
    this.shockwaves = [];
    this.hitFeedback = null;
    this.killFeedRich = [];
    this.keys.clear();
    this.fireQueued = this.mouseDownLeft = false;
    this.touchStart = null;
    this.elapsedSec = 0;
    this.briefingTimer = 2.5;
    this.openingStep = 0;
    this.rutCursor = 0;
    if (this.rutInstances) this.rutInstances.count = 0;
    this.lastTime = performance.now();
    if (this.director.stage.zone && this.objectiveRing)
      this.objectiveRing.visible = true;
    if (this.escortRig) this.escortRig.root.visible = true;
    this.updatePlayer(0.001);
    this.emitHud();
  }

  public setDriveAxes(forward: number, turn: number) {
    if (this.phase !== 'playing') {
      this.analogForward = this.analogTurn = 0;
      return;
    }
    this.analogForward = clamp(forward, -1, 1);
    this.analogTurn = clamp(turn, -1, 1);
  }

  public touchFire() {
    if (this.phase !== 'playing' || this.preparing) return;
    this.audio.unlock();
    if (this.pReloadTimer > 0) this.attemptActiveReload();
    else this.fireQueued = true;
  }

  public attemptActiveReload(): boolean {
    if (this.phase !== 'playing') return false;
    if (this.pReloadTimer <= 0 || this.pReloadAttempted || this.pReloadJammed)
      return false;
    const progress = clamp(1 - this.pReloadTimer / this.pReloadDuration, 0, 1);
    if (progress < 0.2) return false; // Safety window right after firing shot
    this.pReloadAttempted = true;
    const { zStart, zEnd } = this.getActiveReloadWindow();
    if (progress >= zStart && progress <= zEnd) {
      this.pReloadTimer = 0;
      this.pReloadJustReady = true;
      this.pOvercharged = true;
      this.perfectReloads++;
      this.scoreLive += 90;
      this.audio.playActiveReloadSuccess();
      this.setHitFeedback(
        'overcharge',
        'OVERCHARGE LOCK',
        '+28% DMG · +20% PEN'
      );
      if (this.perfectReloads === 1 || Math.random() < 0.45) {
        this.queueBark(pickBark('perfectReload'));
      }
      this.checkContractAndMedals();
      this.emitHud();
      return true;
    } else {
      // Mistimed snap slips the breech momentarily
      this.pReloadJammed = true;
      this.pReloadTimer += 0.52;
      this.pReloadDuration = Math.max(this.pReloadDuration, this.pReloadTimer);
      this.audio.playActiveReloadFail();
      this.setHitFeedback('ricochet', 'BREECH SLIP', '+0.5S RECOVERY');
      this.emitHud();
      return false;
    }
  }

  public triggerBoost(): void {
    if (this.phase !== 'playing') return;
    if (this.pBoostTimer > 0 || this.pBoostCooldown > 0) return;
    this.pBoostTimer = this.pBoostDuration;
    this.pBoostCooldown = this.pBoostMaxCooldown;
    this.usedBoost = true;
    this.audio.playTurbineBoost();
    this.camShake = Math.min(0.65, this.camShake + 0.25);
    this.emitHud();
  }

  public callArtillery(): void {
    if (this.phase !== 'playing' || this.training.active) return;
    if (this.pArtilleryCharges <= 0 || this.pArtilleryCooldown > 0) return;
    const dx = this.aimWorld.x - this.pX;
    const dz = this.aimWorld.z - this.pZ;
    const dist = Math.hypot(dx, dz);
    const range = clamp(dist || 55, 20, 95);
    const lim = this.terrain ? this.terrain.playableHalf - 12 : 240;
    const x = clamp(this.pX + (dx / (dist || 1)) * range, -lim, lim);
    const z = clamp(this.pZ + (dz / (dist || 1)) * range, -lim, lim);
    this.spawnBarrageStrike(x, z, 14, 2.35, 7, false);
    this.pArtilleryCharges--;
    this.pArtilleryCooldown = this.pArtilleryMaxCooldown;
    this.stageSignal = 'BARRAGE INBOUND';
    this.stageSignalUntil = this.elapsedSec + 2.2;
    this.audio.playRadioSquelch();
    this.queueBark(pickBark('barrage'));
    this.emitHud();
  }

  private getActiveReloadWindow(): { zStart: number; zEnd: number } {
    const bonus = getPlayerBonuses(this.loadout.upgrades);
    const center = 0.62;
    return {
      zStart: center - bonus.activeZoneHalf,
      zEnd: center + bonus.activeZoneHalf,
    };
  }

  public async startMission(
    request?: number | MissionConfig,
    onStage?: (label: string) => void
  ): Promise<void> {
    if (this.deploymentInFlight || this.disposed) return;
    this.deploymentInFlight = true;
    try {
      this.preparing = true;
      this.audio.unlock();
      this.audio.playClick(640);
      const mission =
        typeof request === 'number'
          ? (STORY_OPERATIONS.find((m) => m.id === request) ??
            STORY_OPERATIONS[0])
          : (request ?? this.mission);
      if (this.training.active) this.training.begin();
      this.loadMission(mission, 'playing');
      this.updatePlayer(0.001);
      this.scene.updateMatrixWorld(true);
      onStage?.('Finalizing the battlefield renderer...');
      if (this.renderer.extensions.has('KHR_parallel_shader_compile'))
        await this.renderer.compileAsync(this.scene, this.camera);
      else this.renderer.compile(this.scene, this.camera);
      if (this.disposed) return;
      this.preparing = false;
      this.lastTime = performance.now();
      this.emitHud();
    } finally {
      this.deploymentInFlight = false;
    }
  }

  public restartMission(): void {
    void this.startMission(this.mission);
  }

  public nextMission(): void {
    const idx = STORY_OPERATIONS.findIndex((m) => m.id === this.mission.id);
    if (idx >= 0 && idx + 1 < STORY_OPERATIONS.length)
      void this.startMission(STORY_OPERATIONS[idx + 1]);
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.mouseDownLeft = false;
      this.keys.clear();
      this.analogForward = this.analogTurn = 0;
      this.fireQueued = false;
      this.touchStart = null;
      this.audio.setActive(false);
      this.exitPointerLockSafe();
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.audio.setActive(true);
      this.emitHud();
    }
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.emitHud();
  }

  public setShellType(shell: ShellType): void {
    if (this.phase !== 'playing') return;
    if (this.pShell === shell) return;
    if (shell === 'apfsds' && this.pAmmoAp <= 0) return;
    if (shell === 'he' && this.pAmmoHe <= 0) return;
    this.pShell = shell;
    this.audio.playClick(shell === 'apfsds' ? 880 : 540);
    this.emitHud();
  }

  public toggleScope(): void {
    if (this.phase !== 'playing') return;
    this.scoped = !this.scoped;
    if (this.scoped) this.training.report('scope');
    if (this.scoped) {
      this.zoomLevel = this.zoomLevel === 8 ? 8 : 3;
      this.camYaw = this.pTurretWorldYaw;
      this.camPitch = this.pGunPitch;
    } else {
      this.zoomLevel = 1;
      this.camPitch = clamp(this.camPitch, -0.45, 0.25);
    }
    this.audio.playClick(this.scoped ? 920 : 620);
    this.emitHud();
  }

  public cycleThermal(): void {
    if (this.phase !== 'playing') return;
    this.thermal =
      this.thermal === 'off'
        ? 'white'
        : this.thermal === 'white'
          ? 'green'
          : 'off';
    this.applyThermalMaterials();
    this.audio.playClick(this.thermal === 'off' ? 480 : 1120);
    this.emitHud();
  }

  public deploySmoke(): void {
    if (this.phase !== 'playing') return;
    if (this.pSmokeCharges <= 0 || this.pSmokeCooldown > 0) return;
    this.pSmokeCharges--;
    this.pSmokeCooldown = 8.0;
    this.usedSmoke = true;
    this.training.report('smoke');
    this.audio.playSmokeLaunch();

    const fwdX = -Math.sin(this.pTurretWorldYaw);
    const fwdZ = -Math.cos(this.pTurretWorldYaw);
    const rightX = Math.cos(this.pTurretWorldYaw);
    const rightZ = -Math.sin(this.pTurretWorldYaw);

    // Launch 5 dense tactical smoke clouds in a protective forward arc
    for (let i = -2; i <= 2; i++) {
      const dist = 15 + (2 - Math.abs(i)) * 3.5;
      const spread = i * 5.8;
      const sx = this.pX + fwdX * dist + rightX * spread;
      const sz = this.pZ + fwdZ * dist + rightZ * spread;
      const sy = this.terrain ? this.terrain.getHeight(sx, sz) : this.pY;
      this.smokeClouds.push({
        x: sx,
        y: sy + 1.5,
        z: sz,
        radius: 9.2,
        life: 11.5,
        maxLife: 11.5,
        emitTimer: 0,
      });
      for (let k = 0; k < 5; k++) {
        this.spawnParticle({
          kind: 'smoke',
          x: sx + (Math.random() - 0.5) * 4.5,
          y: sy + 1.2 + Math.random() * 2.2,
          z: sz + (Math.random() - 0.5) * 4.5,
          vx: (Math.random() - 0.5) * 1.4,
          vy: 0.9 + Math.random() * 1.1,
          vz: (Math.random() - 0.5) * 1.4,
          life: 6.5 + Math.random() * 3.5,
          sizeStart: 5.5,
          sizeEnd: 14.5,
          alpha: 0.72,
          color: 0xe2e4e0,
          gravity: -0.1,
          drag: 0.94,
        });
      }
    }
    this.emitHud();
  }

  public triggerRepair(): void {
    if (this.phase !== 'playing') return;
    if (this.pRepairCharges <= 0 || this.pRepairTimer > 0) return;
    if (this.pHp >= this.pMaxHp * 0.98 && this.pTrackDamagedTimer <= 0) return;
    this.pRepairCharges--;
    this.pRepairTimer = this.pRepairDuration;
    this.usedRepair = true;
    this.audio.playClick(740);
    this.emitHud();
  }

  private requestPointerLockSafe(): void {
    try {
      const el = this.renderer.domElement as HTMLCanvasElement & {
        requestPointerLock?: () => Promise<void> | void;
      };
      if (el.requestPointerLock) {
        const res = el.requestPointerLock();
        if (res && typeof (res as Promise<void>).catch === 'function') {
          (res as Promise<void>).catch(() => {});
        }
      }
    } catch {
      // Fallback cursor aiming stays seamlessly active
    }
  }

  private exitPointerLockSafe(): void {
    try {
      if (document.pointerLockElement && document.exitPointerLock) {
        document.exitPointerLock();
      }
    } catch {
      // ignore
    }
  }

  private clearMissionScene(): void {
    if (this.terrain) {
      this.scene.remove(this.terrain.mesh);
      this.scene.remove(this.terrain.distantMesh);
      this.terrain.dispose();
      this.terrain = null;
    }
    if (this.world) {
      disposeObjects([this.world.group, this.world.skyMesh]);
      this.scene.remove(this.world.group);
      this.scene.remove(this.world.skyMesh);
      this.world = null;
    }
    if (this.sunLight) {
      this.sunLight.shadow.dispose();
      this.scene.remove(this.sunLight);
      this.scene.remove(this.sunLight.target);
      this.sunLight = null;
    }
    if (this.hemiLight) {
      this.scene.remove(this.hemiLight);
      this.hemiLight = null;
    }
    if (this.envTex) {
      this.envTex.userData.release?.();
      this.envTex.dispose();
      this.scene.environment = null;
      this.envTex = null;
    }
    if (this.dustMotes) {
      this.scene.remove(this.dustMotes);
      this.dustMotes.geometry.dispose();
      (this.dustMotes.material as THREE.Material).dispose();
      this.dustMotes = null;
    }

    disposeObjects([
      this.dynamicGroup,
      this.decalGroup,
      ...this.enemies.filter((e) => !e.spawned).map((e) => e.rig.root),
    ]);
    for (const rig of [this.playerRig, ...this.enemies.map((e) => e.rig)]) {
      rig?.leftTrackTex?.dispose();
      rig?.rightTrackTex?.dispose();
    }
    while (this.dynamicGroup.children.length > 0) {
      this.dynamicGroup.remove(this.dynamicGroup.children[0]);
    }
    while (this.decalGroup.children.length > 0) {
      this.decalGroup.remove(this.decalGroup.children[0]);
    }

    this.enemies = [];
    this.objectiveRing = null;
    this.escortRig = null;
    this.practiceUnit = null;
    this.attackOwners.clear();
    this.projectiles = [];
    this.particles = [];
    this.flyingTurrets = [];
    this.shockwaves = [];
    this.flashLights = [];
    this.smokeClouds = [];
    this.barrageStrikes = [];
    this.rutInstances = null;
    this.rutCursor = 0;
    this.craterDecals = [];
    this.salvageDrops = [];
  }

  private loadMission(m: MissionConfig, targetPhase: GamePhase): void {
    this.clearMissionScene();
    this.mission = m;
    this.director = new StageDirector(m.operation!);
    this.routeMeters = this.routeProgress = 0;
    this.breachReached = false;
    this.stageContactCount = 0;
    this.stageGrace = 0;
    this.stageElapsed = 0;
    this.stageBarrageTimer = 0;
    this.nextVolleyAt = 0;
    this.maxAttackers = getDifficultySpec(this.loadout.difficultyTier).maxAttackers;
    this.attackOwners.clear();
    this.failureReason = undefined;
    this.stageSignal = '';
    this.stageSignalUntil = 0;
    this.phase = targetPhase;

    // Renderer & atmosphere
    this.renderer.toneMappingExposure = m.exposure;
    this.scene.fog = new THREE.FogExp2(m.fogColor, m.fogDensity);
    this.scene.background = new THREE.Color(m.fogColor);

    this.envTex =
      this.options.quality === 'high'
        ? buildMissionEnvironment(this.renderer, m)
        : null;
    this.scene.environment = this.envTex;

    // Lighting rig
    this.hemiLight = new THREE.HemisphereLight(
      m.hemiSkyColor,
      m.hemiGroundColor,
      m.hemiIntensity * (this.envTex ? 1 : 1.5)
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(m.sunColor, m.sunIntensity);
    this.sunLight.castShadow = true;
    const resolution = this.options.quality === 'high' ? 1536 : 1024;
    this.sunLight.shadow.mapSize.set(resolution, resolution);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 360;
    const d = 88;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00055;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
    if (this.options.quality !== 'performance') {
      const light = new THREE.PointLight(0xffc487, 0, 36, 2);
      this.dynamicGroup.add(light);
      this.flashLights.push({ light, age: 1, life: 1, startIntensity: 0 });
    }

    // Terrain & World
    this.terrain = new TerrainSystem(m);
    this.scene.add(this.terrain.mesh);
    this.scene.add(this.terrain.distantMesh);

    this.world = buildWorld(m, this.terrain);
    this.scene.add(this.world.skyMesh);
    this.scene.add(this.world.group);

    // Ambient blowing atmospheric dust/snow particles
    this.buildAmbientDust(m);

    // Player M1A2 SEPv3 Heavy MBT with chosen Armory livery & installed upgrades
    const bonuses = getPlayerBonuses(this.loadout.upgrades);
    const chosenCamo =
      this.loadout.livery === 'auto' ? m.playerCamo : this.loadout.livery;
    this.playerRig = optimizeRig(
      buildPlayerTank(
        chosenCamo,
        m.generated
          ? `S-${String(m.generated.number).slice(-2).padStart(2, '0')}`
          : `A-1${m.id}`
      )
    );
    this.dynamicGroup.add(this.playerRig.root);

    this.pX = m.playerSpawn.x;
    this.pZ = m.playerSpawn.z;
    this.pY = this.terrain.getHeight(this.pX, this.pZ);
    this.pYaw = m.playerSpawn.yaw;
    this.pSpeed = 0;
    this.pTurnVel = 0;
    this.pPitch = 0;
    this.pRoll = 0;
    this.pRecoil = 0;
    this.pChassisKick = 0;
    this.pTurretWorldYaw = m.playerSpawn.yaw;
    this.pTurretAngularVel = 0;
    this.pGunPitch = 0;
    this.pBarrelHeat = 0;
    this.pMaxHp = Math.round(360 * m.playerArmorBonus * bonuses.hpMul);
    this.pHp = this.pMaxHp;
    this.pReloadTime = Number((2.95 * bonuses.reloadMul).toFixed(2));
    this.pReloadDuration = this.pReloadTime;
    this.keys.clear();
    this.mouseDownLeft = false;
    this.fireQueued = false;
    this.hitstopTimer = 0;
    this.pAntPitch = 0;
    this.pAntRoll = 0;
    this.pointerX = this.renderer.domElement.clientWidth * 0.5;
    this.pointerY = this.renderer.domElement.clientHeight * 0.43;
    this.pReloadTimer = 0;
    this.pReloadJustReady = false;
    this.pReloadJammed = false;
    this.pReloadAttempted = false;
    this.pOvercharged = false;
    this.pBoostTimer = 0;
    this.pBoostCooldown = 0;
    this.pBoostMaxCooldown = bonuses.boostCooldown;
    this.pShell = 'apfsds';
    this.pAmmoAp = 36 + bonuses.extraAp;
    this.pAmmoHe = 24 + bonuses.extraHe;
    this.pMgCooldown = 0;
    this.pMgHeat = 0;
    this.pSmokeCharges = 3 + bonuses.extraSmoke;
    this.pSmokeCooldown = 0;
    this.pRepairCharges = 2 + bonuses.extraRepair;
    this.pRepairTimer = 0;
    this.pTrackDamagedTimer = 0;
    this.pLastRutX = this.pX;
    this.pLastRutZ = this.pZ;
    this.pInSmoke = false;

    this.camYaw = m.playerSpawn.yaw;
    this.camPitch = -0.14;
    this.camShake = 0;
    this.camRecoilKick = 0;
    this.scoped = false;
    this.zoomLevel = 1;
    this.analogForward = this.analogTurn = 0;
    this.aimObstructed = false;
    this.serviceTimer = 0;
    this.serviced = false;
    this.thermal = 'off';

    m.enemies.forEach((spec, idx) => {
      this.enemies.push(this.createEnemyEntity(spec, idx, m));
    });

    // Reset mission stats, streak, story radio & live medal tracker
    this.elapsedSec = 0;
    this.briefingTimer = targetPhase === 'playing' ? 2.4 : 0;
    this.shotsFired = 0;
    this.killsArmor = 0;
    this.killsLight = 0;
    this.killsStructures = 0;
    this.damageTaken = 0;
    this.shotsHit = 0;
    this.penetrations = 0;
    this.ricochets = 0;
    this.flankHits = 0;
    this.ammoRacks = 0;
    this.perfectReloads = 0;
    this.scopedKills = 0;
    this.closeKills = 0;
    this.longKills = 0;
    this.ricochetsBlocked = 0;
    this.salvageCollected = 0;
    this.depotsDestroyed = 0;
    this.streak = 0;
    this.maxStreak = 0;
    this.streakTimer = 0;
    this.scoreLive = 0;
    this.streakBonds = 0;
    this.salvageBonds = 0;
    this.contractDone = false;
    this.usedRepair = false;
    this.usedSmoke = false;
    this.usedBoost = false;
    this.lowHullSpoken = false;
    this.lastBarkTime = -10;
    this.openingStep = 0;
    this.radioCurrent = null;
    this.radioQueue = [];
    this.sessionUnlocked = new Set(this.loadout.unlockedAchievements);
    this.newAchievements = [];
    this.toastQueue = [];
    this.activeToast = null;
    this.lastStats = null;
    this.hitFeedback = null;
    this.killFeedRich = [];
    this.damageArcs = [];
    this.prepareStage(true);
    if (this.training.active && this.stageContactCount === 0) {
      const practice = this.createEnemyEntity(
        {
          kind: 'sentry',
          id: 'range-sentry',
          label: 'PRACTICE SENTRY',
          x: this.pX + 6,
          z: this.pZ - 25,
          yaw: Math.PI,
        },
        this.enemies.length,
        m
      );
      this.practiceUnit = practice;
      this.enemies.push(practice);
      this.spawnStageUnit(practice);
    }

    this.syncTankToTerrain(
      this.playerRig,
      this.pX,
      this.pZ,
      this.pYaw,
      0,
      0,
      0,
      0.016,
      true
    );
    applyRenderBudget(this.scene, this.options.quality);
    for (const e of this.enemies)
      if (!e.spawned) applyRenderBudget(e.rig.root, this.options.quality);
    this.updateSunShadowPosition();
    this.applyThermalMaterials();
    this.audio.setActive(targetPhase === 'playing');
    this.emitHud();
  }

  private createEnemyEntity(
    spec: EnemySpawnSpec,
    idx: number,
    m: MissionConfig
  ): EnemyEntity {
    const st = getUnitStats(spec.kind, m.difficultyLevel);
    const decalNum =
      spec.kind === 'heavy' ? `0${idx + 1}` : `${200 + m.id * 10 + idx}`;
    const rig = optimizeRig(
      buildEnemyUnit(spec.kind, m.enemyCamo, decalNum),
      true
    );
    const scale =
      spec.kind === 'ifv'
        ? 1.45
        : spec.kind === 'mbt'
          ? 1.5
          : spec.kind === 'heavy'
            ? 1.55
            : 1;
    rig.root.scale.setScalar(scale);
    rig.hullHalfWidth *= scale;
    rig.hullHalfLength *= scale;
    rig.turretHeight *= scale;
    const y = this.terrain ? this.terrain.getHeight(spec.x, spec.z) : 0;

    return {
      id: spec.id,
      kind: spec.kind,
      label: spec.label ?? spec.kind.toUpperCase(),
      wave: spec.wave ?? 0,
      spawned: false,
      alive: true,
      isStructure: st.isStructure,
      isBoss: st.isBoss,
      rig,
      x: spec.x,
      y,
      z: spec.z,
      yaw: spec.yaw,
      speed: 0,
      maxSpeed: st.maxSpeed,
      turnRate: st.turnRate,
      turretWorldYaw: spec.yaw,
      turretRate: st.turretRate,
      gunPitch: 0,
      recoil: 0,
      hp: Math.round(
        st.hp * getDifficultySpec(this.loadout.difficultyTier).enemyHpMul
      ),
      maxHp: Math.round(
        st.hp * getDifficultySpec(this.loadout.difficultyTier).enemyHpMul
      ),
      frontArmor: st.frontArmor,
      sideArmor: st.sideArmor,
      rearArmor: st.rearArmor,
      damage: Math.round(
        st.damage * getDifficultySpec(this.loadout.difficultyTier).enemyDmgMul
      ),
      reloadTime:
        st.reload *
        m.aiReloadMul *
        getDifficultySpec(this.loadout.difficultyTier).enemyReloadMul,
      reloadTimer: 5.4 + Math.random() * 2.2,
      patrol: spec.patrol ?? [],
      patrolIdx: 0,
      runner: spec.runner?.map(([x, z]) => [x, z]),
      runnerIndex: 1,
      aiState: 'patrol',
      behavior: spec.behavior ?? 'standard',
      spawnAfter: spec.spawnAfter ?? 0,
      telegraphing: false,
      telegraphAt: 0,
      bossPhase: 0,
      flankDir: idx % 2 === 0 ? 1 : -1,
      stateTimer: 3 + Math.random() * 4,
      nextSteerCheck: 0,
      avoidanceYaw: null,
      spottedTimer: 0,
      lastRutX: spec.x,
      lastRutZ: spec.z,
      smokeAccum: 0,
      barrelHeat: 0,
      hitRadius: st.hitRadius * scale,
      hitHeight: st.hitHeight * scale,
      canFire: st.canFire && !spec.runner,
    };
  }

  private buildAmbientDust(m: MissionConfig): void {
    const count =
      this.options.quality === 'performance'
        ? 60
        : m.biome === 'alpine'
          ? 420
          : 260;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 140;
      positions[i * 3 + 1] = Math.random() * 28;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 140;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: m.biome === 'alpine' ? 0xffffff : m.fogColor,
      size: m.biome === 'alpine' ? 0.12 : 0.045,
      transparent: true,
      opacity: m.biome === 'alpine' ? 0.65 : 0.34,
      depthWrite: false,
    });
    this.dustMotes = new THREE.Points(geo, mat);
    this.scene.add(this.dustMotes);
  }

  private applyThermalMaterials(): void {
    const isThermal = this.thermal !== 'off';
    for (const e of this.enemies) {
      if (!e.alive) continue;
      for (const mat of e.rig.thermalMaterials) {
        if (isThermal) {
          mat.emissive.setHex(0xffffff);
          mat.emissiveIntensity = e.isBoss ? 1.55 : 1.3;
        } else {
          mat.emissive.setHex(
            mat === e.rig.barrelGlowMat ? 0xff4400 : 0x000000
          );
          mat.emissiveIntensity =
            mat === e.rig.barrelGlowMat ? e.barrelHeat : 0;
        }
      }
    }
    if (this.scene.fog && this.scene.fog instanceof THREE.FogExp2) {
      // Thermal cuts slightly further through atmospheric dust/fog
      this.scene.fog.density = isThermal
        ? this.mission.fogDensity * 0.52
        : this.mission.fogDensity;
    }
  }

  private updateSunShadowPosition(): void {
    if (!this.sunLight) return;
    const dir = this.tmpV1.set(...this.mission.sunDirection).normalize();
    this.sunLight.target.position.set(this.pX, this.pY, this.pZ);
    this.sunLight.position.set(
      this.pX + dir.x * 135,
      this.pY + dir.y * 135 + 15,
      this.pZ + dir.z * 135
    );
    this.sunLight.target.updateMatrixWorld();
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (
      this.preparing ||
      this.phase === 'paused' ||
      this.phase === 'title' ||
      document.hidden
    )
      return;
    this.slowFrames =
      rawDt > 0.055 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 1);
    if (this.slowFrames > 24 && this.options.quality !== 'high') {
      const ratio = this.renderer.getPixelRatio();
      if (ratio > 0.64)
        this.renderer.setPixelRatio(Math.max(0.64, ratio * 0.9));
      this.slowFrames = 0;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.renderer.render(this.scene, this.camera);
      return;
    }

    this.simTime += dt;
    if (this.world) {
      this.world.skyUniforms.uTime.value = this.simTime;
      this.world.animate(this.simTime);
      this.world.skyMesh.position.copy(this.camera.position);
    }

    this.updateAmbientDust(dt);

    if (this.phase === 'playing') {
      if (!this.training.active) this.elapsedSec += dt;
      if (this.briefingTimer > 0)
        this.briefingTimer = Math.max(0, this.briefingTimer - dt);

      if (this.streakTimer > 0) {
        this.streakTimer = Math.max(0, this.streakTimer - dt);
        if (this.streakTimer === 0) this.streak = 0;
      }
      if (!this.training.active) this.updateStoryRadio();
      this.updatePlayer(dt);
      if (!this.training.active) this.updateEnemies(dt);
      this.updateProjectiles(dt);
      this.updateSalvageDrops(dt);
      this.updateFieldService(dt);
      if (!this.training.active) this.updateStageBarrage(dt);
      if (!this.training.active) this.checkWaveAndVictory(dt);
    } else {
      // Victory / defeat dramatic orbit camera while explosions and smoke continue to settle
      this.updateProjectiles(dt);
      this.updateEndCamera(dt);
      this.audio.updateContinuous(0, 0, 0);
    }

    this.updateSmokeClouds(dt);
    this.updateBarrageStrikes(dt);
    this.updateFlyingTurrets(dt);
    this.updateParticles(dt);
    this.updateShockwaves(dt);
    this.updateFlashLights(dt);
    this.updateWreckSmoke(dt);
    this.updateSunShadowPosition();

    this.renderer.render(this.scene, this.camera);

    this.hudTimer += dt;
    if (this.hudTimer >= 1 / 24) {
      if (this.phase === 'playing') this.renderMinimap();
      this.hudTimer = 0;
      this.emitHud();
    }
  };

  private updateEndCamera(dt: number): void {
    this.camYaw += dt * 0.18;
    const dist = 16.5;
    const cx = this.pX + Math.sin(this.camYaw) * dist;
    const cz = this.pZ + Math.cos(this.camYaw) * dist;
    const gy = this.terrain ? this.terrain.getHeight(cx, cz) : this.pY;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 44, dt * 4);
    this.camera.updateProjectionMatrix();
    this.camera.position.set(cx, Math.max(gy + 2.5, this.pY + 5.8), cz);
    this.camera.lookAt(this.pX, this.pY + 1.8, this.pZ);
  }

  private updatePlayer(dt: number): void {
    const forward = clamp(
      this.analogForward +
        (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
        (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0),
      -1,
      1
    );
    const turn = clamp(
      this.analogTurn +
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) -
        (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0),
      -1,
      1
    );

    // Optional keyboard camera yaw (Q / E)
    if (this.keys.has('KeyQ')) this.camYaw += 1.55 * dt;
    if (this.keys.has('KeyE') && this.pReloadTimer <= 0)
      this.camYaw -= 1.55 * dt;

    // Non-pointer-lock gentle edge-panning & hull-follow
    const w = this.renderer.domElement.clientWidth || window.innerWidth;
    const h = this.renderer.domElement.clientHeight || window.innerHeight;
    if (!this.touchMode && !this.pointerLocked && !this.draggingOrbit) {
      const nx = this.pointerX / Math.max(1, w);
      if (nx < 0.14) this.camYaw += ((0.14 - nx) / 0.14) * 1.45 * dt;
      else if (nx > 0.86) this.camYaw -= ((nx - 0.86) / 0.14) * 1.45 * dt;
    }

    // Track damage slowdown
    if (this.pTrackDamagedTimer > 0)
      this.pTrackDamagedTimer = Math.max(0, this.pTrackDamagedTimer - dt);
    const trackMul = this.pTrackDamagedTimer > 0 ? 0.52 : 1.0;

    const pBonus = getPlayerBonuses(this.loadout.upgrades);

    // Gas-turbine surge boost timers
    if (this.pBoostTimer > 0) {
      this.pBoostTimer = Math.max(0, this.pBoostTimer - dt);
    } else if (this.pBoostCooldown > 0) {
      this.pBoostCooldown = Math.max(0, this.pBoostCooldown - dt);
    }
    if (this.pArtilleryCooldown > 0)
      this.pArtilleryCooldown = Math.max(0, this.pArtilleryCooldown - dt);
    const boostMul = this.pBoostTimer > 0 ? 1.46 : 1.0;

    // Repair kit active
    if (this.pRepairTimer > 0) {
      this.pRepairTimer -= dt;
      if (this.pRepairTimer <= 0) {
        this.pRepairTimer = 0;
        this.pHp = Math.min(
          this.pMaxHp,
          this.pHp + this.pMaxHp * pBonus.repairHealPct
        );
        this.pTrackDamagedTimer = 0;
        if (this.pHp >= this.pMaxHp * 0.4) this.lowHullSpoken = false;
        this.audio.playReloadReady();
        this.pushKillFeed(
          `FIELD REPAIR COMPLETE · +${Math.round(pBonus.repairHealPct * 100)}% HULL`
        );
      }
    }

    // Realistic heavy 68-ton MBT acceleration & braking physics scaled by Turbine upgrades & Surge
    const maxFwd = 15.2 * trackMul * pBonus.speedMul * boostMul;
    const maxRev =
      -8.5 * trackMul * pBonus.speedMul * (boostMul > 1 ? 1.25 : 1);
    const slopePenalty = clamp(1 - Math.max(0, this.pPitch) * 1.4, 0.55, 1.15);
    const targetSpeed =
      (forward > 0 ? maxFwd * slopePenalty : forward < 0 ? maxRev : 0) *
      (this.pRepairTimer > 0 ? 0.3 : 1) *
      Math.abs(forward);
    const accel = forward !== 0 ? 7.8 : 9.6;
    const prevSpeed = this.pSpeed;
    this.pSpeed = THREE.MathUtils.lerp(
      this.pSpeed,
      targetSpeed,
      Math.min(1, accel * dt * 0.55)
    );
    if (Math.abs(forward) === 0 && Math.abs(this.pSpeed) < 0.08)
      this.pSpeed = 0;

    // Differential track steering (neutral pivot when stationary!)
    const steerRate =
      (Math.abs(this.pSpeed) < 1.5 ? 1.12 : 0.92) *
      trackMul *
      (0.95 + pBonus.speedMul * 0.1) *
      (this.pBoostTimer > 0 ? 1.32 : 1.0);
    const targetTurn = turn * steerRate;
    this.pTurnVel = THREE.MathUtils.lerp(
      this.pTurnVel,
      targetTurn,
      Math.min(1, 7.5 * dt)
    );
    this.pYaw = wrapAngle(this.pYaw + this.pTurnVel * dt);

    // Move player tank along local -Z forward vector
    const fwdX = -Math.sin(this.pYaw);
    const fwdZ = -Math.cos(this.pYaw);
    let nx = this.pX + fwdX * this.pSpeed * dt;
    let nz = this.pZ + fwdZ * this.pSpeed * dt;

    // Clamp inside battlefield canyon perimeter
    if (this.terrain) {
      const lim = this.terrain.playableHalf - 10;
      nx = clamp(nx, -lim, lim);
      nz = clamp(nz, -lim, lim);
    }

    // Resolve collisions with world structures, rocks, enemies & crush destructibles
    const resolved = this.resolveCollisions(nx, nz, null);
    const projected =
      (resolved.x - this.pX) * fwdX + (resolved.z - this.pZ) * fwdZ;
    if (Math.abs(projected) < Math.abs(this.pSpeed * dt) * 0.9)
      this.pSpeed = projected / dt;
    this.training.report(
      'drive',
      Math.hypot(resolved.x - this.pX, resolved.z - this.pZ)
    );
    this.pX = resolved.x;
    this.pZ = resolved.z;
    this.pY = this.terrain ? this.terrain.getHeight(this.pX, this.pZ) : 0;

    // Suspension squat on acceleration + cannon recoil rock
    const accelDelta = (this.pSpeed - prevSpeed) / Math.max(0.016, dt);
    this.pChassisKick = THREE.MathUtils.lerp(
      this.pChassisKick,
      0,
      Math.min(1, 6.5 * dt)
    );
    const squatPitch =
      clamp(accelDelta * 0.0028, -0.04, 0.04) + this.pChassisKick;

    // Independent left/right track linear velocities
    const leftVel = this.pSpeed - this.pTurnVel * 1.62;
    const rightVel = this.pSpeed + this.pTurnVel * 1.62;

    this.syncTankToTerrain(
      this.playerRig,
      this.pX,
      this.pZ,
      this.pYaw,
      leftVel,
      rightVel,
      squatPitch,
      dt,
      true
    );

    // Whip antenna spring inertia
    const targetAntP = clamp(
      this.pSpeed * 0.016 + this.pChassisKick * 3.2,
      -0.35,
      0.35
    );
    const targetAntR = clamp(this.pTurnVel * 0.14, -0.28, 0.28);
    this.pAntPitch = THREE.MathUtils.lerp(
      this.pAntPitch,
      targetAntP,
      Math.min(1, 6 * dt)
    );
    this.pAntRoll = THREE.MathUtils.lerp(
      this.pAntRoll,
      targetAntR,
      Math.min(1, 6 * dt)
    );
    this.playerRig.antennas.forEach((a, idx) => {
      a.rotation.x =
        this.pAntPitch + Math.sin(this.simTime * 5.2 + idx) * 0.025;
      a.rotation.z = this.pAntRoll + Math.cos(this.simTime * 4.4 + idx) * 0.02;
    });

    // CITV independent panoramic optic subtle sweep
    if (this.playerRig.citvNode) {
      this.playerRig.citvNode.rotation.y = Math.sin(this.simTime * 0.9) * 0.65;
    }

    // Track ruts left permanently on ground
    if (
      Math.hypot(this.pX - this.pLastRutX, this.pZ - this.pLastRutZ) >= 1.55
    ) {
      this.spawnTrackRutPair(this.pX, this.pZ, this.pYaw, 1.62);
      this.pLastRutX = this.pX;
      this.pLastRutZ = this.pZ;
    }

    // Tread dust / snow spray & turbine exhaust haze
    const moveMag = Math.abs(this.pSpeed) + Math.abs(this.pTurnVel) * 4.5;
    this.pDustTimer -= dt;
    if (moveMag > 1.8 && this.pDustTimer <= 0) {
      this.pDustTimer = clamp(0.16 - moveMag * 0.007, 0.045, 0.16);
      this.spawnTreadDust(
        this.pX,
        this.pZ,
        this.pYaw,
        1.62,
        3.65,
        this.pSpeed >= 0 ? 1 : -1,
        Math.min(1, moveMag / 12)
      );
    }
    this.pExhaustTimer -= dt;
    if (this.pExhaustTimer <= 0) {
      this.pExhaustTimer = moveMag > 2 ? 0.07 : 0.18;
      for (const n of this.playerRig.exhaustNodes) {
        n.getWorldPosition(this.tmpV1);
        this.spawnParticle({
          kind: 'smoke',
          x: this.tmpV1.x,
          y: this.tmpV1.y,
          z: this.tmpV1.z,
          vx: -fwdX * 1.4 + (Math.random() - 0.5) * 0.5,
          vy: 0.7 + Math.random() * 0.45,
          vz: -fwdZ * 1.4 + (Math.random() - 0.5) * 0.5,
          life: 1.2 + Math.random() * 0.6,
          sizeStart: 0.45,
          sizeEnd: 1.9 + Math.min(1, moveMag / 12) * 0.9,
          alpha: 0.14 + Math.min(0.18, moveMag * 0.012),
          color: this.pHp < this.pMaxHp * 0.35 ? 0x2e2b29 : 0x8d8d88,
          gravity: -0.08,
          drag: 0.94,
        });
      }
    }

    // Check smoke screen concealment
    this.pInSmoke = this.isPointInSmoke(this.pX, this.pZ, 11.5);
    if (this.pSmokeCooldown > 0)
      this.pSmokeCooldown = Math.max(0, this.pSmokeCooldown - dt);

    // Camera positioning (3rd person commander vs 1st person gunner sight)
    this.camShake = Math.max(0, this.camShake - dt * 2.8);
    this.camRecoilKick = THREE.MathUtils.lerp(
      this.camRecoilKick,
      0,
      Math.min(1, 10 * dt)
    );

    if (!this.options.shake) {
      this.camShake = 0;
      this.camRecoilKick = 0;
    }
    const shakeX = (Math.random() - 0.5) * this.camShake * 0.45;
    const shakeY = (Math.random() - 0.5) * this.camShake * 0.45;

    if (this.scoped) {
      const targetFov = this.zoomLevel === 8 ? 11.5 : 23;
      this.camera.fov = THREE.MathUtils.lerp(
        this.camera.fov,
        targetFov,
        Math.min(1, 16 * dt)
      );
      this.camera.updateProjectionMatrix();

      // Gunner's Primary Sight positioned right beside the cannon on top of turret roof
      const sYaw = this.camYaw;
      const sPitch = clamp(this.camPitch, -0.28, 0.36);
      this.camPitch = sPitch;
      const rightX = Math.cos(sYaw);
      const rightZ = -Math.sin(sYaw);
      const lookX = -Math.sin(sYaw) * Math.cos(sPitch);
      const lookY = Math.sin(sPitch);
      const lookZ = -Math.cos(sYaw) * Math.cos(sPitch);

      this.camera.position.set(
        this.pX +
          rightX * 0.62 -
          lookX * (0.2 + this.camRecoilKick * 0.6) +
          shakeX * 0.25,
        this.pY + 2.82 + shakeY * 0.25,
        this.pZ + rightZ * 0.62 - lookZ * (0.2 + this.camRecoilKick * 0.6)
      );
      this.camera.lookAt(
        this.camera.position.x + lookX * 100,
        this.camera.position.y + lookY * 100,
        this.camera.position.z + lookZ * 100
      );
    } else {
      this.camera.fov = THREE.MathUtils.lerp(
        this.camera.fov,
        46,
        Math.min(1, 12 * dt)
      );
      this.camera.updateProjectionMatrix();

      this.camPitch = clamp(this.camPitch, -0.52, 0.24);
      const dist = 17.6 + this.camRecoilKick * 1.0;
      const pivotY = this.pY + 3.6;
      const hDist = Math.cos(-this.camPitch) * dist;
      const vOff = Math.sin(-this.camPitch) * dist + 1.85;

      const cx = this.pX + Math.sin(this.camYaw) * hDist + shakeX;
      const cz = this.pZ + Math.cos(this.camYaw) * hDist;
      const groundH = this.terrain ? this.terrain.getHeight(cx, cz) : this.pY;
      const cy = Math.max(groundH + 1.35, pivotY + vOff) + shakeY;

      const anchor = this.tmpV1.set(this.pX, pivotY, this.pZ);
      const desired = this.tmpV2.set(cx, cy, cz);
      let blocked = Math.min(
        this.world?.grid.trace(anchor, desired, 0.3) ?? Infinity,
        this.terrain?.trace(anchor, desired, 0.45) ?? Infinity
      );
      for (const e of this.enemies)
        if (e.spawned)
          blocked = Math.min(
            blocked,
            segmentContact(
              anchor,
              desired,
              boxCollider(this.hull(e.x, e.z, e), e.y, e.hitHeight),
              0.25
            )
          );
      this.camera.position
        .copy(anchor)
        .lerp(desired, Math.min(1, Math.max(0.06, blocked - 0.025)));
      const lookFwd = 19;
      this.camera.lookAt(
        this.pX - Math.sin(this.camYaw) * lookFwd,
        this.pY + 2.55 + Math.sin(this.camPitch) * lookFwd * 0.55,
        this.pZ - Math.cos(this.camYaw) * lookFwd
      );
    }

    // Compute 3D aim world point & live target/penetration indicator
    this.playerRig.root.visible =
      !this.scoped &&
      Math.hypot(
        this.camera.position.x - this.pX,
        this.camera.position.z - this.pZ
      ) > 3.4;
    if (this.touchMode || this.pointerLocked || this.scoped) {
      this.aimScreenX = w * 0.5;
      this.aimScreenY = this.scoped ? h * 0.5 : h * 0.43;
    } else {
      this.aimScreenX = this.pointerX;
      this.aimScreenY = this.pointerY;
    }

    this.updateAimAndTurret(dt, w, h);

    // Barrel recoil recovery & thermal cooling
    this.pRecoil = THREE.MathUtils.lerp(this.pRecoil, 0, Math.min(1, 7.5 * dt));
    this.playerRig.recoilGroup.position.z = this.pRecoil;
    this.pBarrelHeat = Math.max(0, this.pBarrelHeat - dt * 0.22);
    if (this.playerRig.barrelGlowMat) {
      this.playerRig.barrelGlowMat.emissiveIntensity = this.pBarrelHeat * 1.4;
    }

    // 120mm cannon reload cycle
    if (this.pReloadTimer > 0) {
      this.pReloadTimer = Math.max(0, this.pReloadTimer - dt);
      if (this.pReloadTimer === 0 && !this.pReloadJustReady) {
        this.pReloadJustReady = true;
        this.pReloadJammed = false;
        this.pReloadAttempted = false;
        this.audio.playReloadReady();
      }
    }

    // Main gun firing
    if ((this.mouseDownLeft || this.fireQueued) && this.pReloadTimer <= 0) {
      this.firePlayerCannon();
    }

    this.fireQueued = false;

    // Roof/coaxial .50 Cal HMG (Space or F)
    if (this.pMgCooldown > 0) this.pMgCooldown -= dt;
    const firingMg = this.keys.has('Space') || this.keys.has('KeyF');
    if (firingMg && this.pMgCooldown <= 0 && this.pMgHeat < 0.98) {
      this.firePlayerMg();
    } else if (!firingMg) {
      this.pMgHeat = Math.max(0, this.pMgHeat - dt * 0.42);
    }

    // Update continuous engine + track + turret hydraulic audio
    this.audio.updateContinuous(
      this.pSpeed / 15.2,
      this.pTurnVel,
      Math.abs(this.pTurretAngularVel) / 1.25
    );
  }

  private updateFieldService(dt: number) {
    const bay = this.world?.station;
    if (!bay || this.training.active || this.serviced) return;
    if (
      Math.hypot(this.pX - bay.x, this.pZ - bay.z) > 5.5 ||
      Math.abs(this.pSpeed) > 0.7
    ) {
      this.serviceTimer = 0;
      return;
    }
    this.serviceTimer = Math.min(2.5, this.serviceTimer + dt);
    if (this.serviceTimer < 2.5) return;
    this.serviced = true;
    bay.lamp.color.setHex(0x55624d);
    this.pAmmoAp += 8;
    this.pAmmoHe += 4;
    this.pHp = Math.min(this.pMaxHp, this.pHp + this.pMaxHp * 0.2);
    this.pTrackDamagedTimer = 0;
    this.audio.playSalvagePickup();
    this.pushKillFeed(
      'FIELD SUPPLY RECEIVED: HULL +20%, AP +8, HE +4',
      false,
      true
    );
  }

  private updateAimAndTurret(dt: number, w: number, h: number): void {
    this.tmpNdc.set(
      (this.aimScreenX / Math.max(1, w)) * 2 - 1,
      -(this.aimScreenY / Math.max(1, h)) * 2 + 1
    );
    this.camera.updateMatrixWorld(true);
    this.raycaster.setFromCamera(this.tmpNdc, this.camera);

    const ray = this.raycaster.ray;
    let bestDist = 420;
    let aimedEnemy: EnemyEntity | null = null;

    const far = this.tmpV3.copy(ray.origin).addScaledVector(ray.direction, 420);
    bestDist =
      Math.min(
        1,
        this.terrain?.trace(ray.origin, far) ?? Infinity,
        this.world?.grid.trace(ray.origin, far) ?? Infinity
      ) * 420;
    for (const prop of this.world?.destructibles ?? [])
      if (prop.alive && prop.collider) {
        bestDist = Math.min(
          bestDist,
          segmentContact(ray.origin, far, prop.collider) * 420
        );
      }
    for (const e of this.enemies) {
      if (!e.spawned) continue;
      const hit = this.unitContact(ray.origin, far, e) * 420;
      if (hit < bestDist) {
        bestDist = hit;
        aimedEnemy = e.alive ? e : null;
      }
    }

    this.aimWorld.copy(ray.origin).addScaledVector(ray.direction, bestDist);

    // Distance from player turret pivot to aim point
    this.playerRig.gunPivot.getWorldPosition(this.tmpV1);
    const pivotX = this.tmpV1.x,
      pivotY = this.tmpV1.y,
      pivotZ = this.tmpV1.z;
    const dx = this.aimWorld.x - pivotX;
    const dy = this.aimWorld.y - pivotY;
    const dz = this.aimWorld.z - pivotZ;
    this.aimObstructed =
      !!aimedEnemy &&
      Math.min(
        this.world?.grid.trace(this.tmpV1, this.aimWorld) ?? Infinity,
        this.terrain?.trace(this.tmpV1, this.aimWorld) ?? Infinity
      ) < 0.98;
    const horizDist = Math.max(1, Math.hypot(dx, dz));
    this.aimRange = Math.round(Math.hypot(dx, dy, dz));

    if (aimedEnemy) {
      this.aimTargetName = aimedEnemy.label;
      aimedEnemy.spottedTimer = Math.max(aimedEnemy.spottedTimer, 4.0);
      // Estimate armor penetration indicator based on shell type & angle!
      const incX = dx / horizDist;
      const incZ = dz / horizDist;
      const efX = -Math.sin(aimedEnemy.yaw);
      const efZ = -Math.cos(aimedEnemy.yaw);
      const dot = incX * efX + incZ * efZ; // -1 = dead-on front, 0 = side, +1 = rear
      const armor =
        dot < -0.58
          ? aimedEnemy.frontArmor
          : dot > 0.58
            ? aimedEnemy.rearArmor
            : aimedEnemy.sideArmor;
      const pb = getPlayerBonuses(this.loadout.upgrades);
      const pen =
        (this.pShell === 'apfsds' ? 158 : 78) *
        pb.penMul *
        (this.pOvercharged ? 1.2 : 1);
      if (aimedEnemy.isStructure && this.pShell === 'he') {
        this.aimPenChance = 'high';
      } else if (pen >= armor * 1.12) {
        this.aimPenChance = 'high';
      } else if (pen >= armor * 0.85) {
        this.aimPenChance = 'medium';
      } else {
        this.aimPenChance = 'low';
      }
    } else {
      this.aimTargetName = null;
      this.aimPenChance = 'none';
    }

    // Desired turret world yaw (local -Z is forward -> yaw = atan2(-dx, -dz))
    const desiredYaw = Math.atan2(-dx, -dz);
    const maxYawStep =
      (this.scoped ? 1.55 : 1.32) *
      getPlayerBonuses(this.loadout.upgrades).turretMul *
      dt;
    const prevYaw = this.pTurretWorldYaw;
    this.pTurretWorldYaw = moveTowardAngle(
      this.pTurretWorldYaw,
      desiredYaw,
      maxYawStep
    );
    this.pTurretAngularVel =
      wrapAngle(this.pTurretWorldYaw - prevYaw) / Math.max(0.001, dt);
    this.playerRig.turretGroup.rotation.y = wrapAngle(
      this.pTurretWorldYaw - this.pYaw
    );

    // Desired gun pitch with modern M1A2 digital fire-control ballistic drop lead
    const shellSpeed = this.pShell === 'apfsds' ? 270 : 185;
    const shellGrav = this.pShell === 'apfsds' ? 9.8 : 16.5;
    const flightT = clamp(horizDist / shellSpeed, 0, 2.2);
    const dropComp = 0.5 * shellGrav * flightT * flightT * 0.92;
    const desiredPitch = clamp(
      Math.atan2(dy + dropComp, horizDist),
      -0.17,
      0.38
    );
    const maxPitchStep = 1.65 * dt;
    const dp = desiredPitch - this.pGunPitch;
    this.pGunPitch += clamp(dp, -maxPitchStep, maxPitchStep);
    this.playerRig.gunPivot.rotation.x = this.pGunPitch;

    // Project actual gun-bore impact point onto screen for authentic dual-reticle!
    const boreDirX = -Math.sin(this.pTurretWorldYaw) * Math.cos(this.pGunPitch);
    const boreDirY = Math.sin(this.pGunPitch);
    const boreDirZ = -Math.cos(this.pTurretWorldYaw) * Math.cos(this.pGunPitch);
    const projDist = Math.max(15, this.aimRange);
    this.tmpV3.set(
      pivotX + boreDirX * projDist,
      pivotY + boreDirY * projDist - dropComp,
      pivotZ + boreDirZ * projDist
    );
    this.tmpV3.project(this.camera);
    if (this.tmpV3.z > 1) {
      this.boreScreenX = this.aimScreenX;
      this.boreScreenY = this.aimScreenY;
      this.boreAligned = false;
    } else {
      this.boreScreenX = (this.tmpV3.x * 0.5 + 0.5) * w;
      this.boreScreenY = (-this.tmpV3.y * 0.5 + 0.5) * h;
      this.boreAligned =
        Math.hypot(
          this.boreScreenX - this.aimScreenX,
          this.boreScreenY - this.aimScreenY
        ) < 16;
    }
  }

  private firePlayerCannon(): void {
    const isAp = this.pShell === 'apfsds';
    if (isAp && this.pAmmoAp <= 0) {
      if (this.pAmmoHe > 0) this.pShell = 'he';
      else return;
    }
    if (!isAp && this.pAmmoHe <= 0) {
      if (this.pAmmoAp > 0) this.pShell = 'apfsds';
      else return;
    }

    const useAp = this.pShell === 'apfsds';
    if (useAp) this.pAmmoAp--;
    else this.pAmmoHe--;

    const hotRound = this.pOvercharged;
    const pb = getPlayerBonuses(this.loadout.upgrades);
    this.pOvercharged = false;
    this.pReloadJammed = false;
    this.pReloadAttempted = false;
    this.pReloadDuration = this.pReloadTime;
    this.pReloadTimer = this.pReloadTime;
    this.pReloadJustReady = false;
    this.pRecoil = hotRound ? 0.62 : 0.54;
    this.pChassisKick = hotRound ? 0.056 : 0.048;
    this.camShake = Math.min(1, this.camShake + (hotRound ? 0.78 : 0.65));
    this.camRecoilKick = hotRound ? 0.96 : 0.85;
    this.pBarrelHeat = Math.min(1, this.pBarrelHeat + 0.34);
    this.shotsFired++;
    this.training.report('fire');

    this.playerRig.root.updateMatrixWorld(true);
    const muzzlePos = new THREE.Vector3();
    this.playerRig.muzzleNode.getWorldPosition(muzzlePos);

    const dir = new THREE.Vector3(
      -Math.sin(this.pTurretWorldYaw) * Math.cos(this.pGunPitch),
      Math.sin(this.pGunPitch),
      -Math.cos(this.pTurretWorldYaw) * Math.cos(this.pGunPitch)
    ).normalize();

    const speed = (useAp ? 270 : 185) * (hotRound ? 1.12 : 1);
    // Resolve third-person parallax from the actual muzzle once the visible sight has settled.
    if (
      this.boreAligned &&
      !this.aimObstructed &&
      this.aimWorld.distanceTo(muzzlePos) > 2
    ) {
      dir.copy(this.aimWorld).sub(muzzlePos);
      const time = Math.min(2, Math.hypot(dir.x, dir.z) / speed);
      dir.y += 0.5 * (useAp ? 9.8 : 16.5) * time * time;
      dir.normalize();
    }
    this.spawnProjectile({
      pos: muzzlePos,
      vel: dir.clone().multiplyScalar(speed),
      fromPlayer: true,
      shellType: useAp ? 'apfsds' : 'he',
      damage: Math.round(
        (useAp ? 112 : 138) * pb.damageMul * (hotRound ? 1.28 : 1)
      ),
      pen: Math.round((useAp ? 158 : 78) * pb.penMul * (hotRound ? 1.2 : 1)),
      splashRadius: useAp ? 2.6 : hotRound ? 15.8 : 13.5,
      gravity: useAp ? 9.8 : 16.5,
      color: hotRound ? 0xfff7b8 : useAp ? 0xffe48a : 0xff9438,
    });

    this.spawnMuzzleBlast(muzzlePos, dir, hotRound ? 1.5 : 1.25);
    this.audio.playCannonFire(true, 0, false);
  }

  private firePlayerMg(): void {
    if (!this.playerRig.mgMuzzleNode) return;
    this.pMgCooldown = 0.11;
    this.pMgHeat = Math.min(1, this.pMgHeat + 0.042);

    this.playerRig.root.updateMatrixWorld(true);
    const pos = new THREE.Vector3();
    this.playerRig.mgMuzzleNode.getWorldPosition(pos);

    const dir = new THREE.Vector3(
      -Math.sin(this.pTurretWorldYaw) * Math.cos(this.pGunPitch) +
        (Math.random() - 0.5) * 0.014,
      Math.sin(this.pGunPitch) + (Math.random() - 0.5) * 0.012,
      -Math.cos(this.pTurretWorldYaw) * Math.cos(this.pGunPitch) +
        (Math.random() - 0.5) * 0.014
    ).normalize();

    this.spawnProjectile({
      pos,
      vel: dir.multiplyScalar(320),
      fromPlayer: true,
      shellType: 'mg',
      damage: 9,
      pen: 42,
      splashRadius: 0,
      gravity: 6.5,
      color: 0xff5a22,
    });

    this.spawnParticle({
      kind: 'flash',
      x: pos.x,
      y: pos.y,
      z: pos.z,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0.06,
      sizeStart: 0.9,
      sizeEnd: 0.3,
      alpha: 0.9,
      color: 0xffd288,
      gravity: 0,
      drag: 1,
    });

    this.audio.playMgShot();
  }

  private updateEnemies(dt: number): void {
    for (const owner of this.attackOwners) {
      if (!owner.alive || !owner.spawned) {
        owner.telegraphing = false;
        this.attackOwners.delete(owner);
      }
    }
    for (const e of this.enemies) {
      if (!e.spawned || !e.alive) continue;

      if (e.rig.radarDish) {
        e.rig.radarDish.rotation.y += dt * 1.45;
      }
      if (e.rig.beaconMat) {
        e.rig.beaconMat.emissiveIntensity =
          1.15 + Math.sin(this.simTime * 5.2 + e.x) * 0.65;
      }
      if (e.spottedTimer > 0) e.spottedTimer = Math.max(0, e.spottedTimer - dt);
      if (e.isBoss && e.alive) this.checkBossPhase(e);

      // Damaged smoke trail on wounded enemy tanks
      if (e.hp < e.maxHp * 0.55) {
        e.smokeAccum += dt;
        if (e.smokeAccum >= 0.14) {
          e.smokeAccum = 0;
          this.spawnParticle({
            kind: 'smoke',
            x: e.x + (Math.random() - 0.5) * 1.4,
            y: e.y + 1.8,
            z: e.z + (Math.random() - 0.5) * 1.4,
            vx: (Math.random() - 0.5) * 0.8 + 0.5,
            vy: 2.1 + Math.random() * 1.2,
            vz: (Math.random() - 0.5) * 0.8,
            life: 2.6,
            sizeStart: 1.4,
            sizeEnd: 4.6,
            alpha: 0.45,
            color: e.hp < e.maxHp * 0.28 ? 0x22201e : 0x55524f,
            gravity: -0.15,
            drag: 0.96,
          });
        }
      }

      e.recoil = THREE.MathUtils.lerp(e.recoil, 0, Math.min(1, 7 * dt));
      e.rig.recoilGroup.position.z = e.recoil;
      e.barrelHeat = Math.max(0, e.barrelHeat - dt * 0.25);

      const dx = this.pX - e.x;
      const dz = this.pZ - e.z;
      const dist = Math.hypot(dx, dz);
      const smokeBlocked =
        this.pInSmoke || this.isSegmentSmokeBlocked(e.x, e.z, this.pX, this.pZ);
      const effectiveDetect = smokeBlocked
        ? this.mission.aiDetectRange * 0.25
        : this.mission.aiDetectRange;
      const hasLOS =
        dist < effectiveDetect &&
        this.hasLineOfSight(
          e.x,
          e.y + e.rig.turretHeight,
          e.z,
          this.pX,
          this.pY + 1.9,
          this.pZ
        );

      if (hasLOS || dist < 135) {
        e.spottedTimer = Math.max(e.spottedTimer, 2.5);
      }

      let leftVel = 0;
      let rightVel = 0;

      if (e.maxSpeed > 0) {
        e.stateTimer -= dt;
        if (hasLOS) {
          if (e.behavior === 'charger' || e.behavior === 'sniper') {
            e.aiState = 'engage';
          } else if (e.aiState === 'patrol' || e.stateTimer <= 0) {
            e.aiState =
              Math.random() < this.mission.aiAggression ? 'flank' : 'engage';
            e.stateTimer = 4.5 + Math.random() * 4.5;
            if (Math.random() < 0.45) e.flankDir *= -1;
          }
        } else if (e.stateTimer <= 0) {
          e.aiState = 'patrol';
          e.stateTimer = 4.0;
        }

        let goalX = e.x;
        let goalZ = e.z;
        let wantMove = false;

        if (e.runner) {
          const route = e.runner;
          let wp = route[Math.min(e.runnerIndex, route.length - 1)];
          if (
            e.runnerIndex < route.length - 1 &&
            Math.hypot(e.x - wp[0], e.z - wp[1]) < 4
          ) {
            e.runnerIndex++;
            wp = route[e.runnerIndex];
          }
          goalX = wp[0];
          goalZ = wp[1];
          wantMove = true;
          const finish = route[route.length - 1];
          if (e.z >= finish[1] - 0.65 && Math.abs(e.x - finish[0]) < 13)
            this.breachReached = true;
        } else if (e.aiState === 'patrol' && e.patrol.length > 0) {
          const wp = e.patrol[e.patrolIdx % e.patrol.length];
          goalX = wp[0];
          goalZ = wp[1];
          wantMove = true;
          if (Math.hypot(goalX - e.x, goalZ - e.z) < 7.5) {
            e.patrolIdx = (e.patrolIdx + 1) % e.patrol.length;
          }
        } else if (e.aiState === 'engage') {
          const idealDist =
            e.behavior === 'charger'
              ? 9
              : e.behavior === 'sniper'
                ? 92
                : e.kind === 'heavy'
                  ? 48
                  : 36;
          if (e.behavior === 'sniper' && dist < idealDist - 24) {
            goalX = e.x - dx;
            goalZ = e.z - dz;
            wantMove = true;
          } else if (
            dist > idealDist + (e.behavior === 'charger' ? 5 : 18)
          ) {
            goalX = this.pX;
            goalZ = this.pZ;
            wantMove = true;
          } else if (dist < 14 && e.behavior !== 'charger') {
            goalX = e.x - dx;
            goalZ = e.z - dz;
            wantMove = true;
          }
        } else if (e.aiState === 'flank') {
          const angToPlayer = Math.atan2(-dx, -dz);
          const flankAng =
            angToPlayer + e.flankDir * (dist > 135 ? 0.55 : 1.18);
          goalX = e.x - Math.sin(flankAng) * 35;
          goalZ = e.z - Math.cos(flankAng) * 35;
          wantMove = true;
        }

        if (wantMove) {
          let desiredYaw = Math.atan2(-(goalX - e.x), -(goalZ - e.z));
          if (this.simTime >= e.nextSteerCheck && this.world) {
            e.nextSteerCheck = this.simTime + 0.45;
            const from = { x: e.x, y: e.y + 0.55, z: e.z };
            e.avoidanceYaw = null;
            for (const angle of [0, 0.55, -0.55, 1.1, -1.1, 1.6, -1.6]) {
              const candidate = desiredYaw + angle;
              const distance = e.rig.hullHalfLength + 6;
              const to = {
                x: e.x - Math.sin(candidate) * distance,
                y: from.y,
                z: e.z - Math.cos(candidate) * distance,
              };
              if (
                this.world.grid.trace(from, to, e.rig.hullHalfWidth * 0.85) > 1
              ) {
                e.avoidanceYaw = angle ? candidate : null;
                break;
              }
            }
          }
          desiredYaw = e.avoidanceYaw ?? desiredYaw;
          const diff = wrapAngle(desiredYaw - e.yaw);
          const turnStep = clamp(diff, -e.turnRate * dt, e.turnRate * dt);
          e.yaw = wrapAngle(e.yaw + turnStep);
          const moveScale = Math.abs(diff) < 0.85 ? 1 : 0.25;
          const speedMul = e.runner
            ? 0.57
            : e.behavior === 'charger'
              ? 0.86
              : e.behavior === 'sniper'
                ? 0.34
                : e.aiState === 'patrol'
                  ? 0.48
                  : 0.56;
          e.speed = THREE.MathUtils.lerp(
            e.speed,
            e.maxSpeed * speedMul * moveScale,
            Math.min(1, 3.5 * dt)
          );

          let nx = e.x - Math.sin(e.yaw) * e.speed * dt;
          let nz = e.z - Math.cos(e.yaw) * e.speed * dt;
          if (this.terrain) {
            const lim = this.terrain.playableHalf - 16;
            nx = clamp(nx, -lim, lim);
            nz = clamp(nz, -lim, lim);
          }
          const res = this.resolveCollisions(nx, nz, e);
          e.x = res.x;
          e.z = res.z;
          leftVel = e.speed - (turnStep / dt) * 1.4;
          rightVel = e.speed + (turnStep / dt) * 1.4;

          if (
            e.kind !== 'sentry' &&
            Math.hypot(e.x - e.lastRutX, e.z - e.lastRutZ) >= 2.2
          ) {
            this.spawnTrackRutPair(e.x, e.z, e.yaw, e.rig.hullHalfWidth * 0.78);
            e.lastRutX = e.x;
            e.lastRutZ = e.z;
          }
        } else {
          e.speed = THREE.MathUtils.lerp(e.speed, 0, Math.min(1, 4 * dt));
          // Angle frontal armor toward player!
          const faceYaw = Math.atan2(-dx, -dz);
          e.yaw = moveTowardAngle(e.yaw, faceYaw, e.turnRate * 0.7 * dt);
        }

        e.y = this.terrain ? this.terrain.getHeight(e.x, e.z) : 0;
        this.syncTankToTerrain(
          e.rig,
          e.x,
          e.z,
          e.yaw,
          leftVel,
          rightVel,
          0,
          dt,
          false
        );
        e.rig.root.userData.animateUnit?.(this.simTime, e.speed);
      }

      // Enemy turret tracking & ballistic firing
      if (e.canFire) {
        e.reloadTimer = Math.max(0, e.reloadTimer - dt);
        if (hasLOS && !smokeBlocked) {
          // Lead prediction based on player velocity
          const shellSpeed =
            e.kind === 'heavy' ? 187 : e.kind === 'sentry' ? 106 : 146;
          const flightT = dist / shellSpeed;
          const leadScale = 0.25 + this.mission.aiAccuracy * 0.65;
          const predX =
            this.pX - Math.sin(this.pYaw) * this.pSpeed * flightT * leadScale;
          const predZ =
            this.pZ - Math.cos(this.pYaw) * this.pSpeed * flightT * leadScale;
          const predY = this.pY + 1.55;

          const tdx = predX - e.x;
          const tdz = predZ - e.z;
          const tdy = predY - (e.y + e.rig.turretHeight);
          const hDist = Math.max(1, Math.hypot(tdx, tdz));

          const targetYaw = Math.atan2(-tdx, -tdz);
          e.turretWorldYaw = moveTowardAngle(
            e.turretWorldYaw,
            targetYaw,
            e.turretRate * dt
          );
          e.rig.turretGroup.rotation.y = wrapAngle(e.turretWorldYaw - e.yaw);

          const grav = 11.5;
          const drop = 0.5 * grav * flightT * flightT;
          const targetPitch = clamp(Math.atan2(tdy + drop, hDist), -0.15, 0.35);
          e.gunPitch = THREE.MathUtils.lerp(
            e.gunPitch,
            targetPitch,
            Math.min(1, 5 * dt)
          );
          e.rig.gunPivot.rotation.x = e.gunPitch;

          const yawErr = Math.abs(wrapAngle(targetYaw - e.turretWorldYaw));
          if (e.telegraphing) {
            if (yawErr > 0.24) {
              e.telegraphing = false;
              this.attackOwners.delete(e);
              this.nextVolleyAt = this.elapsedSec + 0.4;
            } else if (this.elapsedSec >= e.telegraphAt) {
              this.fireEnemyCannon(e, dist, shellSpeed, grav);
              e.telegraphing = false;
              this.attackOwners.delete(e);
              this.nextVolleyAt =
                this.elapsedSec +
                Math.max(0.5, this.director.plan.volleyGap * 0.18);
            }
          } else if (
            this.attackOwners.size < this.maxAttackers &&
            e.reloadTimer <= 0 &&
            yawErr < 0.083 &&
            this.elapsedSec >= this.nextVolleyAt &&
            this.elapsedSec >= this.stageGrace
          ) {
            // Several gunners can wind up at once; each shot still has a readable tell.
            e.telegraphing = true;
            e.telegraphAt = this.elapsedSec + 1.32;
            this.attackOwners.add(e);
            this.audio.playClick(484);
          }
        } else {
          if (e.telegraphing) {
            e.telegraphing = false;
            this.attackOwners.delete(e);
            this.nextVolleyAt = this.elapsedSec + 0.5;
          }
          // Return turret slowly toward hull forward
          e.turretWorldYaw = moveTowardAngle(
            e.turretWorldYaw,
            e.yaw,
            e.turretRate * 0.35 * dt
          );
          e.rig.turretGroup.rotation.y = wrapAngle(e.turretWorldYaw - e.yaw);
        }
      }
    }
  }

  private checkBossPhase(e: EnemyEntity): void {
    const ratio = e.hp / Math.max(1, e.maxHp);
    if (e.bossPhase === 0 && ratio <= 0.62) {
      e.bossPhase = 1;
      e.maxSpeed *= 1.2;
      e.turretRate *= 1.15;
      e.reloadTime *= 0.78;
      this.spawnBossAdds(e, 2, 'sentry');
      this.stageSignal = `${e.label} · PHASE 2`;
      this.stageSignalUntil = this.elapsedSec + 3.2;
      this.queueBark(pickBark('bossPhase'));
      this.audio.playRadioAlert();
      this.camShake = Math.min(1, this.camShake + 0.35);
    } else if (e.bossPhase === 1 && ratio <= 0.3) {
      e.bossPhase = 2;
      e.maxSpeed *= 1.15;
      e.turretRate *= 1.2;
      e.reloadTime *= 0.7;
      e.damage = Math.round(e.damage * 1.2);
      this.spawnBossAdds(e, 2, 'scout');
      this.stageSignal = `${e.label} · ENRAGED`;
      this.stageSignalUntil = this.elapsedSec + 3.2;
      this.queueBark(pickBark('bossPhase'));
      this.audio.playRadioAlert();
      this.camShake = Math.min(1, this.camShake + 0.5);
    }
  }

  private spawnBossAdds(
    boss: EnemyEntity,
    count: number,
    kind: EnemyUnitKind
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spec: EnemySpawnSpec = {
        id: `${boss.id}-add-${boss.bossPhase}-${i}`,
        kind,
        x: boss.x + Math.cos(angle) * 18,
        z: boss.z + Math.sin(angle) * 18,
        yaw: boss.yaw + Math.PI,
        label: kind === 'scout' ? 'WARDEN ESCORT' : 'GUARD DRONE',
        wave: this.director.index,
        behavior: kind === 'scout' ? 'charger' : 'standard',
      };
      const add = this.createEnemyEntity(spec, this.enemies.length, this.mission);
      this.enemies.push(add);
      this.spawnStageUnit(add);
    }
    this.stageContactCount = this.stageContacts();
  }

  private fireEnemyCannon(
    e: EnemyEntity,
    dist: number,
    speed: number,
    gravity: number
  ): void {
    e.reloadTimer = e.reloadTime * (0.9 + Math.random() * 0.25);
    e.recoil = e.isBoss ? 0.62 : 0.44;
    e.barrelHeat = Math.min(1, e.barrelHeat + 0.4);

    e.rig.root.updateMatrixWorld(true);
    const mPos = new THREE.Vector3();
    e.rig.muzzleNode.getWorldPosition(mPos);

    // Realistic dispersion based on mission difficulty, selected tier & distance
    const effAcc = clamp(
      this.mission.aiAccuracy +
        getDifficultySpec(this.loadout.difficultyTier).enemyAccAdd,
      0.2,
      0.95
    );
    let spread = (1 - effAcc) * 0.048 + 0.008;
    if (e.behavior === 'sniper') spread *= 0.55;
    else if (e.behavior === 'charger') spread *= 1.15;
    const yaw = e.turretWorldYaw + (Math.random() - 0.5) * spread;
    const pitch = e.gunPitch + (Math.random() - 0.5) * spread * 0.6;

    const dir = new THREE.Vector3(
      -Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(yaw) * Math.cos(pitch)
    ).normalize();

    this.spawnProjectile({
      pos: mPos,
      vel: dir.clone().multiplyScalar(speed),
      fromPlayer: false,
      shellType: 'enemy',
      damage: e.damage,
      pen: e.isBoss ? 150 : e.kind === 'mbt' ? 120 : 85,
      splashRadius: e.isBoss ? 5.5 : 3.2,
      gravity,
      color: e.isBoss ? 0xff3b18 : 0xff6e2a,
    });

    this.spawnMuzzleBlast(
      mPos,
      dir,
      e.kind === 'sentry'
        ? 0.27
        : e.kind === 'scout'
          ? 0.47
          : e.isBoss
            ? 1.55
            : 0.95
    );
    if (e.kind === 'sentry' || e.kind === 'scout') this.audio.playClick(275);
    else this.audio.playCannonFire(false, dist, e.isBoss);
  }

  private spawnProjectile(opts: {
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    fromPlayer: boolean;
    shellType: ShellType | 'mg' | 'enemy';
    damage: number;
    pen: number;
    splashRadius: number;
    gravity: number;
    color: number;
  }): void {
    if (opts.fromPlayer && this.world) {
      const origin = this.playerRig.gunPivot.getWorldPosition(this.tmpV2);
      const blocked = Math.min(
        this.world.grid.trace(origin, opts.pos),
        this.terrain?.trace(origin, opts.pos) ?? Infinity
      );
      if (blocked <= 1) {
        const contact = new THREE.Vector3(origin.x, origin.y, origin.z).lerp(
          opts.pos,
          blocked
        );
        this.spawnSparks(contact, 6, 0xdfb780);
        if (opts.shellType !== 'mg') this.spawnExplosion(contact, 0.48, false);
        return;
      }
    }
    const g = new THREE.Group();
    const isMg = opts.shellType === 'mg';
    const mat = new THREE.MeshBasicMaterial({ color: opts.color });
    const core = new THREE.Mesh(isMg ? this.mgTracerGeo : this.tracerGeo, mat);
    g.add(core);

    if (!isMg) {
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.flashTex,
          color: opts.color,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      glow.scale.set(1.8, 1.8, 1);
      g.add(glow);
    }

    g.position.copy(opts.pos);
    this.tmpV1.copy(opts.pos).add(opts.vel);
    g.lookAt(this.tmpV1);
    this.dynamicGroup.add(g);

    this.projectiles.push({
      mesh: g,
      pos: opts.pos.clone(),
      vel: opts.vel.clone(),
      fromPlayer: opts.fromPlayer,
      shellType: opts.shellType,
      damage: opts.damage,
      pen: opts.pen,
      splashRadius: opts.splashRadius,
      gravity: opts.gravity,
      age: 0,
      maxAge: isMg ? 1.2 : 3.4,
      ricocheted: false,
    });
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.removeProjectile(i);
        continue;
      }
      const start = p.pos.clone();
      p.vel.y -= p.gravity * dt;
      const end = p.pos.clone().addScaledVector(p.vel, dt);
      let t = Math.min(
        this.terrain?.trace(start, end) ?? Infinity,
        this.world?.grid.trace(start, end) ?? Infinity
      );
      let target: EnemyEntity | null = null,
        playerHit = false,
        prop: DestructibleProp | null = null;
      if (!p.ricocheted) {
        for (const e of this.enemies) {
          if (!e.spawned || (!p.fromPlayer && e.alive)) continue;
          const hit = this.unitContact(start, end, e);
          if (hit < t) {
            t = hit;
            target = e.alive ? e : null;
          }
        }
        if (!p.fromPlayer && this.phase === 'playing') {
          const hit = this.unitContact(start, end, null);
          if (hit < t) {
            t = hit;
            playerHit = true;
            target = null;
          }
        }
        for (const d of this.world?.destructibles ?? []) {
          if (!d.alive || !d.collider) continue;
          const hit = segmentContact(start, end, d.collider);
          if (hit < t) {
            t = hit;
            prop = d;
            target = null;
            playerHit = false;
          }
        }
      }
      p.pos.copy(start).lerp(end, Math.min(1, t));
      if (t <= 1) {
        if (prop) this.destroyProp(prop);
        if (target) {
          if (this.handleEnemyHit(target, p)) {
            p.ricocheted = true;
            p.vel.y = Math.abs(p.vel.y) + 38;
            p.maxAge = p.age + 0.65;
            p.mesh.position.copy(p.pos);
            continue;
          }
        } else if (playerHit) this.handlePlayerHit(p);
        else this.handleGroundImpact(p);
        this.removeProjectile(i);
        continue;
      }
      p.mesh.position.copy(p.pos);
      p.mesh.lookAt(this.tmpV1.copy(p.pos).add(p.vel));
    }
  }

  private removeProjectile(idx: number): void {
    const p = this.projectiles[idx];
    this.dynamicGroup.remove(p.mesh);
    p.mesh.traverse((o) => {
      const mat = (o as THREE.Mesh).material;
      if (mat && !Array.isArray(mat)) mat.dispose();
    });
    this.projectiles.splice(idx, 1);
  }

  private handleGroundImpact(p: Projectile): void {
    if (this.training.active) {
      this.spawnSparks(p.pos, 6, 0xd3b68f);
      return;
    }
    const dist = Math.hypot(p.pos.x - this.pX, p.pos.z - this.pZ);
    if (p.shellType === 'mg') {
      this.spawnSparks(p.pos, 3, 0xd4b483);
      return;
    }

    const isHe = p.shellType === 'he';
    this.spawnExplosion(p.pos, isHe ? 1.25 : 0.65, isHe);
    this.spawnCrater(p.pos.x, p.pos.z, isHe ? 5.2 : 2.6);
    this.audio.playExplosion(dist, isHe ? 0.95 : 0.52);

    if (p.splashRadius > 2.5) {
      this.applySplashDamage(
        p.pos,
        p.splashRadius,
        p.damage * (isHe ? 0.72 : 0.35),
        p.fromPlayer
      );
    }
  }

  private handleEnemyHit(e: EnemyEntity, p: Projectile): boolean {
    if (this.training.active) {
      this.spawnSparks(p.pos, 6, 0xffcd74);
      this.setHitFeedback('pen', 'PRACTICE HIT');
      return false;
    }
    const dist = Math.hypot(e.x - this.pX, e.z - this.pZ);
    const light = e.kind === 'sentry' || e.kind === 'scout';
    if (p.shellType === 'mg') {
      const dmg =
        light || e.kind === 'depot' || e.kind === 'radar' || e.kind === 'ifv'
          ? p.damage
          : 1.8;
      this.spawnSparks(p.pos, 4, 0xffb84d);
      e.hp -= dmg;
      if (e.hp <= 0) {
        this.destroyEnemy(e);
      }
      return false;
    }

    this.shotsHit++;

    // Determine exact impact angle & armor zone (FRONT, SIDE, REAR)
    const vLen = Math.hypot(p.vel.x, p.vel.z) || 1;
    const incX = p.vel.x / vLen;
    const incZ = p.vel.z / vLen;
    const efX = -Math.sin(e.yaw);
    const efZ = -Math.cos(e.yaw);
    const dot = incX * efX + incZ * efZ; // -1 = front, 0 = side, +1 = rear

    const zone: 'FRONT' | 'SIDE' | 'REAR' =
      dot < -0.56 ? 'FRONT' : dot > 0.56 ? 'REAR' : 'SIDE';
    const zoneArmor =
      zone === 'FRONT'
        ? e.frontArmor
        : zone === 'REAR'
          ? e.rearArmor
          : e.sideArmor;

    // Oblique angle ricochet chance on thick composite frontal armor
    const isHe = p.shellType === 'he';
    if (
      !e.isStructure &&
      !isHe &&
      zone === 'FRONT' &&
      zoneArmor > p.pen * 0.95 &&
      Math.random() < (e.isBoss ? 0.42 : 0.16)
    ) {
      this.ricochets++;
      // Even a heavy glancing blow deals slight spall damage so player never feels cheated
      e.hp = Math.max(1, e.hp - Math.round(p.damage * 0.16));
      this.spawnSparks(p.pos, 18, 0xffe49e);
      this.audio.playRicochet();
      this.setHitFeedback(
        'ricochet',
        'RICOCHET',
        `${zone} ARMOR · FLANK TARGET`
      );
      if (Math.random() < 0.55) this.queueBark(pickBark('ricochetEnemy'));
      return true;
    }

    this.penetrations++;
    const isFlank =
      !e.isStructure && !light && (zone === 'SIDE' || zone === 'REAR');
    let dmg = p.damage;
    if (e.isStructure) {
      dmg *= isHe ? 1.45 : 0.92;
    } else if (isHe) {
      dmg *= e.kind === 'ifv' || light ? 1.15 : zone === 'FRONT' ? 0.48 : 0.78;
    } else {
      // APFSDS sabot rewards side and rear flank shots!
      dmg *=
        zone === 'REAR'
          ? 1.65
          : zone === 'SIDE'
            ? 1.32
            : e.isBoss
              ? 0.74
              : 0.95;
    }

    // Variable-reward catastrophic ammo-rack cook-off on well-placed flank sabot strikes!
    const pb = getPlayerBonuses(this.loadout.upgrades);
    const rackChance =
      isFlank && !isHe && e.hp <= e.maxHp * 0.85
        ? (zone === 'REAR' ? 0.36 : 0.18) + pb.ammoRackBonus
        : 0;
    const isAmmoRack = rackChance > 0 && Math.random() < rackChance;
    if (isAmmoRack) {
      dmg *= 1.95;
      this.ammoRacks++;
      this.scoreLive += 180;
    }

    if (isFlank) {
      this.flankHits++;
      this.scoreLive += 55;
      this.checkContractAndMedals();
    }

    dmg = Math.round(dmg * (0.94 + Math.random() * 0.12));

    e.hp -= dmg;
    const isCrit =
      isAmmoRack ||
      (!e.isStructure && (zone === 'REAR' || (zone === 'SIDE' && !isHe)));

    this.spawnSparks(
      p.pos,
      isAmmoRack ? 34 : isCrit ? 22 : 14,
      isAmmoRack ? 0xfff0a0 : 0xffb347
    );
    this.spawnExplosion(
      p.pos,
      isAmmoRack ? 1.85 : isHe ? 1.15 : 0.62,
      isHe || isAmmoRack
    );
    if (isAmmoRack) {
      this.audio.playAmmoRack();
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);
    }
    this.audio.playPenetrationHit(isCrit);
    this.audio.playExplosion(dist, isAmmoRack ? 1.35 : isHe ? 0.95 : 0.55);

    if (isHe && p.splashRadius > 3) {
      this.applySplashDamage(p.pos, p.splashRadius, p.damage * 0.5, true, e);
    }

    if (e.hp <= 0) {
      this.destroyEnemy(e, isAmmoRack);
    } else if (isAmmoRack) {
      this.setHitFeedback(
        'ammo_rack',
        'AMMO RACK BLAST',
        `${e.label} · ${zone} · -${dmg}`
      );
      this.queueBark(pickBark('ammoRack'));
    } else {
      this.setHitFeedback(
        isCrit ? 'crit' : 'pen',
        isCrit ? 'FLANK CRITICAL' : isHe ? 'HE IMPACT' : 'PENETRATION',
        `${e.label} · ${zone} · -${dmg}`
      );
      if (isCrit && Math.random() < 0.45) this.queueBark(pickBark('flankCrit'));
    }
    return false;
  }

  private handlePlayerHit(p: Projectile): void {
    // Player frontal armor angling also matters!
    const vLen = Math.hypot(p.vel.x, p.vel.z) || 1;
    const incX = p.vel.x / vLen;
    const incZ = p.vel.z / vLen;
    const pfX = -Math.sin(this.pYaw);
    const pfZ = -Math.cos(this.pYaw);
    const dot = incX * pfX + incZ * pfZ;

    // Direction of incoming shot relative to camera forward for HUD red arc
    const fromYaw = Math.atan2(incX, incZ);
    const relAngle = wrapAngle(fromYaw - this.camYaw);
    this.damageArcs.push({
      id: this.feedbackSeq++,
      angle: relAngle,
      timestamp: performance.now(),
      strength: 1,
    });

    const isFront = dot < -0.58;
    const isRear = dot > 0.58;
    const armorMul = isFront ? 0.68 : isRear ? 1.32 : 1.0;

    // Dramatic ricochet off player's thick angled M1A2 frontal composite glacis!
    if (isFront && p.pen < 142 && Math.random() < 0.26) {
      this.ricochetsBlocked++;
      this.scoreLive += 65;
      this.spawnSparks(p.pos, 18, 0xffe49e);
      this.audio.playRicochet();
      this.camShake = Math.min(1, this.camShake + 0.32);
      this.setHitFeedback(
        'ricochet',
        'ARMOR DEFLECTED',
        'FRONT GLACIS · 0 DMG'
      );
      this.queueBark(pickBark('ricochetPlayerHit'));
      this.checkContractAndMedals();
      return;
    }

    const dmg = Math.round(p.damage * armorMul * (0.9 + Math.random() * 0.2));
    this.pHp = Math.max(0, this.pHp - dmg);
    this.damageTaken += dmg;
    this.camShake = Math.min(1.2, this.camShake + 0.85);
    this.pChassisKick = (Math.random() - 0.5) * 0.06;

    if (this.pHp > 0 && this.pHp < this.pMaxHp * 0.3 && !this.lowHullSpoken) {
      this.lowHullSpoken = true;
      this.enqueueRadio(pickBark('lowHull'), 5200, true);
    }

    // Side hits can briefly damage tracks
    if (!isFront && Math.random() < 0.28) {
      this.pTrackDamagedTimer = 5.0;
    }

    this.spawnSparks(p.pos, 14, 0xff9933);
    this.spawnExplosion(p.pos, 0.55, false);
    this.audio.playPlayerHit(dmg > 32);

    if (this.pHp <= 0) {
      this.triggerDefeat();
    }
  }

  private applySplashDamage(
    center: THREE.Vector3,
    radius: number,
    maxDmg: number,
    fromPlayer: boolean,
    ignore?: EnemyEntity
  ): void {
    // Destroy nearby explosive barrels / crates
    if (this.world) {
      for (const d of this.world.destructibles) {
        if (!d.alive) continue;
        if (Math.hypot(center.x - d.x, center.z - d.z) < radius + d.radius) {
          this.destroyProp(d);
        }
      }
    }

    if (fromPlayer) {
      for (const e of this.enemies) {
        if (!e.spawned || !e.alive || e === ignore) continue;
        const dist = Math.hypot(center.x - e.x, center.z - e.z);
        if (dist <= radius + e.hitRadius) {
          const falloff = clamp(1 - dist / (radius + e.hitRadius + 1), 0.18, 1);
          const dmg = Math.round(maxDmg * falloff);
          e.hp -= dmg;
          if (e.hp <= 0) {
            this.destroyEnemy(e);
          } else if (!ignore) {
            this.setHitFeedback(
              'splash',
              'SPLASH DAMAGE',
              `${e.label} · -${dmg}`
            );
          }
        }
      }
    }
  }

  private destroyProp(d: DestructibleProp): void {
    if (this.training.active) return;
    if (!d.alive) return;
    d.alive = false;
    d.mesh.visible = false;
    const pos = new THREE.Vector3(d.x, d.y + 0.6, d.z);
    const dist = Math.hypot(d.x - this.pX, d.z - this.pZ);

    if (d.explosive) {
      this.spawnExplosion(pos, 1.45, true);
      this.spawnCrater(d.x, d.z, 5.5);
      this.audio.playExplosion(dist, 1.15);
      this.applySplashDamage(pos, 14.5, 98, true);
      if (dist < 13 && this.phase === 'playing') {
        this.pHp = Math.max(1, this.pHp - 24);
        this.camShake = Math.min(1, this.camShake + 0.7);
      }
    } else {
      for (let i = 0; i < 6; i++) {
        this.spawnParticle({
          kind: 'smoke',
          x: d.x + (Math.random() - 0.5) * 2,
          y: d.y + 0.8,
          z: d.z + (Math.random() - 0.5) * 2,
          vx: (Math.random() - 0.5) * 4,
          vy: 2 + Math.random() * 2.5,
          vz: (Math.random() - 0.5) * 4,
          life: 1.4,
          sizeStart: 1.2,
          sizeEnd: 3.4,
          alpha: 0.55,
          color: 0x8a7554,
          gravity: 1.5,
          drag: 0.92,
        });
      }
      this.audio.playClick(210);
    }
  }

  private destroyEnemy(e: EnemyEntity, ammoRack = false): void {
    if (!e.alive) return;
    e.alive = false;
    const light = e.kind === 'sentry' || e.kind === 'scout';
    e.hp = 0;
    if (e.isStructure) this.killsStructures++;
    else if (light) this.killsLight++;
    else this.killsArmor++;
    if (e.kind === 'depot') this.depotsDestroyed++;

    const pos = new THREE.Vector3(e.x, e.y + 1.4, e.z);
    const dist = Math.hypot(e.x - this.pX, e.z - this.pZ);
    const bigScale = ammoRack
      ? 2.25
      : e.kind === 'depot'
        ? 2.15
        : e.isBoss
          ? 2.1
          : 1.5;

    // Range & optic telemetry for mastery contracts & medals
    if (this.scoped) this.scopedKills++;
    if (dist <= 60) this.closeKills++;
    if (dist >= 145) this.longKills++;

    // Rising momentum killstreak & dopamine confirmation chime
    this.streak++;
    if (this.streak > this.maxStreak) this.maxStreak = this.streak;
    this.streakTimer = this.streakWindow;
    const mul = 1 + Math.min(2, (this.streak - 1) * 0.4);
    const basePts = e.isBoss ? 650 : e.isStructure ? 280 : 380;
    this.scoreLive += Math.round(basePts * mul);
    if (this.streak >= 2) {
      this.streakBonds += 20 + this.streak * 10;
    }
    this.audio.playKillChime(this.streak);

    this.spawnExplosion(pos, light ? 0.52 : bigScale, !light);
    if (!light) this.spawnCrater(e.x, e.z, e.kind === 'depot' ? 9.5 : 6.4);
    this.audio.playExplosion(
      dist,
      light ? 0.46 : e.isBoss || e.kind === 'depot' ? 1.45 : 1.15
    );
    this.camShake = Math.min(1.1, this.camShake + (dist < 90 ? 0.65 : 0.28));
    this.hitstopTimer = e.isBoss ? 0.055 : 0.028;

    // Char hull to blackened burnt steel wreck
    for (const part of e.rig.charredParts) {
      part.material = this.charredMat;
    }
    if (e.rig.beaconMat) {
      e.rig.beaconMat.emissiveIntensity = 0;
    }

    // Catastrophic ammo-rack turret toss on destroyed tanks!
    if (light) {
      e.rig.hullGroup.rotation.z = 0.19;
      e.rig.hullGroup.position.y = -0.08;
    } else if (e.kind === 'command') {
      e.rig.hullGroup.scale.y = 0.38;
      e.hitHeight *= 0.38;
    } else if (!e.isStructure) {
      this.dynamicGroup.attach(e.rig.turretGroup);

      this.flyingTurrets.push({
        obj: e.rig.turretGroup,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * (ammoRack ? 13 : 9),
          (ammoRack ? 21 : 13.5) + Math.random() * 6.5,
          (Math.random() - 0.5) * (ammoRack ? 13 : 9)
        ),
        angVel: new THREE.Vector3(
          (Math.random() - 0.5) * 5.5,
          (Math.random() - 0.5) * 4.5,
          (Math.random() - 0.5) * 5.5
        ),
        settled: false,
      });
    } else if (e.kind === 'depot') {
      // Fuel depot secondary chain-reaction blast damages nearby enemies!
      e.rig.hullGroup.scale.y = 0.42;
      this.applySplashDamage(pos, 22, 135, true, e);
    } else if (e.rig.radarDish) {
      e.rig.radarDish.visible = false;
    }

    // Physical combat salvage drop (encourages aggressive forward pushes out of cover)
    if (
      e.kind === 'depot' ||
      (!e.isStructure && !light && Math.random() < 0.58)
    ) {
      this.spawnSalvageDrop(e.x, e.z, e.kind === 'depot' ? 'hull' : undefined);
    }

    const streakTag = this.streak >= 2 ? ` · ×${this.streak} STREAK` : '';
    this.setHitFeedback(
      ammoRack ? 'ammo_rack' : 'kill',
      ammoRack ? 'AMMO RACK COOK-OFF' : 'TARGET DESTROYED',
      `${e.label} · ${Math.round(dist)}M${streakTag}`
    );
    this.pushKillFeed(
      `${e.label} ${ammoRack ? 'COOK-OFF' : 'DESTROYED'} (${Math.round(dist)}M)${streakTag}`,
      e.isBoss,
      ammoRack
    );

    if (ammoRack) this.queueBark(pickBark('ammoRack'));
    else if (this.streak === 3) this.queueBark(pickBark('streak'));

    this.checkContractAndMedals();
  }

  private stageContacts() {
    return this.enemies.filter(
      (e) =>
        e !== this.practiceUnit &&
        e.wave === this.director.index &&
        e.spawned &&
        e.alive
    ).length;
  }

  private stagePending() {
    return this.enemies.filter(
      (e) =>
        e !== this.practiceUnit &&
        e.wave === this.director.index &&
        !e.spawned &&
        e.alive
    ).length;
  }

  private withdrawEnemy(e: EnemyEntity): void {
    e.spawned = false;
    e.alive = false;
    e.telegraphing = false;
    this.attackOwners.delete(e);
    e.rig.root.removeFromParent();
  }

  private updateStageReinforcements(): void {
    const ready = this.enemies.filter(
      (e) =>
        e !== this.practiceUnit &&
        e.wave === this.director.index &&
        !e.spawned &&
        e.alive &&
        e.spawnAfter > 0 &&
        this.stageElapsed >= e.spawnAfter
    );
    if (!ready.length) return;
    for (const e of ready) this.spawnStageUnit(e);
    this.stageContactCount = this.stageContacts();
    this.stageSignal = 'REINFORCEMENTS INBOUND';
    this.stageSignalUntil = this.elapsedSec + 2.4;
    this.queueBark(pickBark('reinforcements'));
    this.audio.playRadioAlert();
  }

  private spawnStageUnit(e: EnemyEntity) {
    const terrain = this.terrain!;
    const origin = { x: e.x, z: e.z };
    for (let i = 0; i < 20; i++) {
      const x = origin.x + (i ? Math.cos(i * 2.4) * (5 + i * 0.83) : 0),
        z = origin.z + (i ? Math.sin(i * 2.4) * (5 + i * 0.83) : 0);
      const pos = this.resolveCollisions(x, z, e);
      if (Math.hypot(pos.x - this.pX, pos.z - this.pZ) < (e.runner ? 22 : 18))
        continue;
      if (Math.hypot(pos.x - x, pos.z - z) > 2.6) continue;
      e.x = pos.x;
      e.z = pos.z;
      break;
    }
    if (Math.hypot(e.x - this.pX, e.z - this.pZ) < 14) {
      const ahead = origin.z >= this.pZ ? 1 : -1;
      const pos = this.resolveCollisions(e.x, this.pZ + ahead * 27, e);
      e.x = pos.x;
      e.z = pos.z;
    }
    if (e.runner) e.runner[0] = [e.x, e.z];
    e.y = terrain.getHeight(e.x, e.z);
    e.lastRutX = e.x;
    e.lastRutZ = e.z;
    e.spawned = true;
    e.spottedTimer = 7;
    e.reloadTimer = 2.7 + e.wave * 0.57;
    this.dynamicGroup.add(e.rig.root);
    this.syncTankToTerrain(e.rig, e.x, e.z, e.yaw, 0, 0, 0, 0.016, false);
  }

  private prepareStage(first = false) {
    this.routeMeters = this.routeProgress = 0;
    this.breachReached = false;
    this.attackOwners.clear();
    this.nextVolleyAt = this.elapsedSec + 0.4;
    this.stageElapsed = 0;
    this.stageGrace = this.elapsedSec + (first ? 5.2 : 3.7);
    const stage = this.director.stage;
    this.stageBarrageTimer = stage.barrageEvery ?? 0;
    this.maxAttackers =
      stage.pressure ?? getDifficultySpec(this.loadout.difficultyTier).maxAttackers;
    for (const e of this.enemies)
      if (e.wave < this.director.index && e.spawned) this.withdrawEnemy(e);
    const units = this.enemies.filter(
      (e) =>
        e.wave === this.director.index &&
        !e.spawned &&
        e.alive &&
        e.spawnAfter <= 0
    );
    for (const e of units) this.spawnStageUnit(e);
    this.stageContactCount = this.stageContacts();
    if (!this.objectiveRing) {
      const geometry = new THREE.RingGeometry(0.972, 1, 72);
      geometry.rotateX(-Math.PI / 2);
      this.objectiveRing = new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({
          color: 0xcce3a0,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.77,
          depthWrite: false,
        })
      );
      this.decalGroup.add(this.objectiveRing);
    }
    if (stage.zone) {
      this.objectiveRing.position.set(
        stage.zone.x,
        this.terrain!.getHeight(stage.zone.x, stage.zone.z) + 0.21,
        stage.zone.z
      );
      this.objectiveRing.scale.setScalar(stage.zone.radius);
    }
    this.objectiveRing.visible = !!stage.zone && !this.training.active;
    const route =
      stage.route ??
      (stage.rule === 'reach' && this.director.plan.kind === 'escort'
        ? this.director.plan.stages[this.director.index + 1]?.route
        : undefined);
    if (route) {
      if (!this.escortRig) {
        this.escortRig = optimizeRig(buildFieldUnit('friendly'), true);
        this.dynamicGroup.add(this.escortRig.root);
      }
      const [x, z] = route[0],
        [nx, nz] = route[1];
      this.escortRig.root.position.set(x, this.terrain!.getHeight(x, z), z);
      this.escortRig.root.rotation.y = Math.atan2(x - nx, z - nz);
      this.escortRig.root.visible = !this.training.active;
    } else if (this.escortRig) this.escortRig.root.visible = false;
    if (!first) {
      this.applyThermalMaterials();
      this.audio.playRadioSquelch();
      this.stageSignal = stage.title;
      this.stageSignalUntil = this.elapsedSec + 3.1;
    }
  }

  private updateConvoy(dt: number, contacts: number) {
    const route = this.director.stage.route,
      rover = this.escortRig?.root;
    if (!route || !rover || contacts > 0 || this.director.state !== 'active')
      return;
    if (Math.hypot(rover.position.x - this.pX, rover.position.z - this.pZ) > 29)
      return;
    let distance = 0;
    for (let i = 1; i < route.length; i++)
      distance += Math.hypot(
        route[i][0] - route[i - 1][0],
        route[i][1] - route[i - 1][1]
      );
    this.routeMeters = Math.min(distance, this.routeMeters + dt * 7.1);
    this.routeProgress = this.routeMeters / distance;
    let segmentRemaining = this.routeMeters;
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1],
        b = route[i],
        len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (segmentRemaining <= len || i === route.length - 1) {
        const t = Math.min(1, segmentRemaining / len),
          x = a[0] + (b[0] - a[0]) * t,
          z = a[1] + (b[1] - a[1]) * t;
        rover.position.set(x, this.terrain!.getHeight(x, z), z);
        rover.rotation.y = Math.atan2(a[0] - b[0], a[1] - b[1]);
        break;
      }
      segmentRemaining -= len;
    }
  }

  private checkWaveAndVictory(dt = 0): void {
    if (this.phase !== 'playing' || this.training.active) return;
    this.stageElapsed += dt;
    this.updateStageReinforcements();
    const stage = this.director.stage,
      contacts = this.stageContacts(),
      pending = this.stagePending();
    this.updateConvoy(dt, contacts);
    const inZone =
      !!stage.zone &&
      Math.hypot(stage.zone.x - this.pX, stage.zone.z - this.pZ) <=
        stage.zone.radius;
    const event = this.director.tick(dt, {
      contacts,
      pending,
      inZone,
      escort: this.routeProgress,
      breached: this.breachReached,
      elapsed: this.stageElapsed,
    });
    if (event === 'advance') this.prepareStage();
    else if (event === 'regroup') {
      this.attackOwners.clear();
      this.stageSignal = 'Phase complete';
      this.stageSignalUntil = this.elapsedSec + 2.5;
      this.audio.playReloadReady();
      if (this.objectiveRing) this.objectiveRing.visible = false;
    } else if (event === 'win') this.triggerVictory();
    else if (event === 'breach') {
      this.failureReason =
        'A runner crossed the checkpoint. Stop each marked vehicle before it reaches the line.';
      this.triggerDefeat();
    } else if (event === 'timeout') {
      this.failureReason =
        'The assault window closed. Hit the marked targets before the timer runs out.';
      this.triggerDefeat();
    }
  }

  public advanceOperation() {
    if (
      this.phase === 'playing' &&
      !this.training.active &&
      this.director.startNext()
    ) {
      this.prepareStage();
      this.emitHud();
    }
  }

  private objectiveSnapshot(w: number, h: number): ObjectiveSnapshot {
    const d = this.director,
      s = d.stage;
    const convoy =
      s.rule === 'escort' && this.escortRig
        ? this.escortRig.root.position
        : null;
    const zone = convoy ?? s.zone;
    let distance: number | null = null,
      marker: ObjectiveSnapshot['marker'] = null;
    if (zone && d.state === 'active' && !this.training.active) {
      distance = Math.round(Math.hypot(zone.x - this.pX, zone.z - this.pZ));
      const point = this.tmpV3
        .set(
          zone.x,
          (this.terrain?.getHeight(zone.x, zone.z) ?? 0) +
            (convoy ? 2.85 : 1.75),
          zone.z
        )
        .project(this.camera);
      marker = {
        x: (point.x * 0.5 + 0.5) * w,
        y: (0.5 - point.y * 0.5) * h,
        visible:
          point.z > -1 &&
          point.z < 1 &&
          Math.abs(point.x) < 0.91 &&
          Math.abs(point.y) < 0.84,
        bearing: wrapAngle(
          Math.atan2(this.pX - zone.x, this.pZ - zone.z) - this.camYaw
        ),
      };
    }
    return {
      step: d.index + 1,
      total: d.plan.stages.length,
      title: s.title,
      instruction: s.instruction,
      rule: s.rule,
      state: d.state,
      remaining:
        d.state === 'regroup'
          ? Math.ceil(d.rest)
          : s.rule === 'hold' || s.rule === 'survive'
            ? Math.ceil(Math.max(0, s.seconds! - d.held))
            : 0,
      contacts: this.stageContacts(),
      pending: this.stagePending(),
      progress: d.progress,
      distance,
      timeLimit: s.timeLimit ?? null,
      timeLeft:
        s.timeLimit !== undefined
          ? Math.max(0, Math.ceil(s.timeLimit - this.stageElapsed))
          : null,
      marker,
    };
  }

  private triggerVictory(): void {
    this.playerRig.root.visible = true;
    this.phase = 'victory';
    this.scoped = false;
    this.thermal = 'off';
    this.applyThermalMaterials();
    this.mouseDownLeft = false;
    this.exitPointerLockSafe();
    this.audio.setActive(false);
    this.audio.playRadioAlert();
    this.attackOwners.clear();

    const hpPct = Math.round((this.pHp / this.pMaxHp) * 100);
    const acc = this.shotsFired > 0 ? this.shotsHit / this.shotsFired : 1;
    const tierSpec = getDifficultySpec(this.loadout.difficultyTier);

    // Final evaluation of time/integrity tactical bonus contracts
    const c = this.mission.contract;
    if (c.kind === 'speed_clear' && this.elapsedSec <= c.target) {
      this.contractDone = true;
    } else if (c.kind === 'hull_integrity' && hpPct >= c.target) {
      this.contractDone = true;
    }

    const timeBonus = Math.max(
      0,
      Math.round((this.mission.parTimeSec - this.elapsedSec) * 8)
    );
    const score = Math.round(
      (this.scoreLive +
        hpPct * 12 +
        Math.round(acc * 600) +
        timeBonus +
        this.mission.difficultyLevel * 420) *
        tierSpec.rewardMul
    );

    const rank: 'S' | 'A' | 'B' | 'C' =
      hpPct >= 65 && this.elapsedSec <= this.mission.parTimeSec && acc >= 0.55
        ? 'S'
        : hpPct >= 40 && this.elapsedSec <= this.mission.parTimeSec * 1.3
          ? 'A'
          : hpPct >= 20
            ? 'B'
            : 'C';

    const sRankHints: string[] = [];
    if (rank !== 'S') {
      if (this.elapsedSec > this.mission.parTimeSec) {
        sRankHints.push(
          `Clear ${Math.ceil(this.elapsedSec - this.mission.parTimeSec)}s faster`
        );
      }
      if (hpPct < 65) {
        sRankHints.push(`Preserve +${65 - hpPct}% more hull`);
      }
      if (acc < 0.55) {
        sRankHints.push(`Lift accuracy by +${Math.ceil((0.55 - acc) * 100)}%`);
      }
    }

    const rewardStep = this.mission.generated
      ? Math.min(6, 2 + this.mission.difficultyLevel)
      : this.mission.id;
    const rankBondBonus =
      rank === 'S' ? 140 : rank === 'A' ? 85 : rank === 'B' ? 40 : 0;
    const baseBonds = Math.round(
      (165 + rewardStep * 55 + rankBondBonus) * tierSpec.rewardMul
    );
    const contractBonus = this.contractDone
      ? Math.round(c.rewardBonds * tierSpec.rewardMul)
      : 0;
    const medalBonus = this.newAchievements.reduce((sum, id) => {
      const def = ACHIEVEMENTS.find((a) => a.id === id);
      return sum + (def?.rewardBonds ?? 0);
    }, 0);
    const bondsEarned =
      baseBonds +
      this.streakBonds +
      this.salvageBonds +
      contractBonus +
      medalBonus;
    const xpEarned = Math.round(
      (420 +
        rewardStep * 165 +
        (rank === 'S' ? 280 : rank === 'A' ? 140 : 0) +
        (this.contractDone ? 180 : 0)) *
        tierSpec.rewardMul
    );

    const story = MISSION_STORIES[this.mission.id];
    if (story) this.enqueueRadio(story.victoryLine, 8000, true);

    this.lastStats = this.buildMissionStats({
      hpPct,
      score,
      rank,
      xpEarned,
      bondsEarned,
      baseBonds,
      contractBonus,
      medalBonus,
      sRankHints,
    });
    this.emitHud();
  }

  private triggerDefeat(): void {
    this.playerRig.root.visible = true;
    this.phase = 'defeat';
    this.scoped = false;
    this.thermal = 'off';
    this.applyThermalMaterials();
    this.mouseDownLeft = false;
    this.exitPointerLockSafe();
    this.audio.setActive(false);

    this.attackOwners.clear();
    if (this.pHp <= 0) {
      const pos = new THREE.Vector3(this.pX, this.pY + 1.5, this.pZ);
      this.spawnExplosion(pos, 1.9, true);
      this.spawnCrater(this.pX, this.pZ, 7);
      this.audio.playExplosion(0, 1.35);
      for (const part of this.playerRig.charredParts)
        part.material = this.charredMat;
    }

    // Valiant salvage payoff even on defeat so players keep progressing toward their next Armory upgrade
    const totalDown = this.killsArmor + this.killsStructures + this.killsLight;
    const baseBonds = Math.round(
      totalDown * 26 + this.flankHits * 8 + this.perfectReloads * 12
    );
    const medalBonus = this.newAchievements.reduce((sum, id) => {
      const def = ACHIEVEMENTS.find((a) => a.id === id);
      return sum + (def?.rewardBonds ?? 0);
    }, 0);
    const bondsEarned =
      baseBonds +
      Math.round(this.streakBonds * 0.6) +
      this.salvageBonds +
      medalBonus;
    const xpEarned = 110 + totalDown * 55 + this.perfectReloads * 20;

    const story = MISSION_STORIES[this.mission.id];
    if (story) this.enqueueRadio(story.defeatLine, 8000, true);

    this.lastStats = this.buildMissionStats({
      hpPct: Math.round((this.pHp / this.pMaxHp) * 100),
      score: Math.max(
        this.scoreLive,
        this.killsArmor * 250 + this.killsStructures * 180
      ),
      rank: 'C',
      xpEarned,
      bondsEarned,
      baseBonds,
      contractBonus: 0,
      medalBonus,
      sRankHints: [
        'Angle frontal armor, time [LMB/E] active reloads, or upgrade in Armory',
      ],
    });
    this.emitHud();
  }

  private buildMissionStats(opts: {
    hpPct: number;
    score: number;
    rank: 'S' | 'A' | 'B' | 'C';
    xpEarned: number;
    bondsEarned: number;
    baseBonds: number;
    contractBonus: number;
    medalBonus: number;
    sRankHints: string[];
  }): MissionStats {
    return {
      generated: this.mission.generated,
      failureReason: this.failureReason,
      missionId: this.mission.id,
      missionName: this.mission.name,
      difficultyTier: this.loadout.difficultyTier,
      elapsedSec: Math.round(this.elapsedSec),
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      penetrations: this.penetrations,
      ricochets: this.ricochets,
      flankHits: this.flankHits,
      ammoRacks: this.ammoRacks,
      perfectReloads: this.perfectReloads,
      scopedKills: this.scopedKills,
      closeKills: this.closeKills,
      longKills: this.longKills,
      ricochetsBlocked: this.ricochetsBlocked,
      salvageCollected: this.salvageCollected,
      depotsDestroyed: this.depotsDestroyed,
      maxStreak: this.maxStreak,
      killsArmor: this.killsArmor,
      killsLight: this.killsLight,
      killsStructures: this.killsStructures,
      damageTaken: this.damageTaken,
      hpRemainingPct: opts.hpPct,
      score: opts.score,
      xpEarned: opts.xpEarned,
      bondsEarned: opts.bondsEarned,
      baseBonds: opts.baseBonds,
      streakBonds: this.streakBonds,
      salvageBonds: this.salvageBonds,
      contractBonus: opts.contractBonus,
      medalBonus: opts.medalBonus,
      contractTitle: this.mission.contract.title,
      contractComplete: this.contractDone,
      rank: opts.rank,
      sRankHints: opts.sRankHints,
      newAchievements: [...this.newAchievements],
      usedRepair: this.usedRepair,
      usedSmoke: this.usedSmoke,
      usedBoost: this.usedBoost,
    };
  }

  // === SALVAGE DROPS, CREW RADIO & LIVE ACHIEVEMENT ENGINE ===
  private spawnSalvageDrop(
    x: number,
    z: number,
    forced?: 'hull' | 'ammo' | 'bonds'
  ): void {
    const lowHpBias = this.pHp < this.pMaxHp * 0.65;
    const lowAmmoBias = this.pAmmoAp < 12;
    const kind: 'hull' | 'ammo' | 'bonds' =
      forced ??
      (lowHpBias && Math.random() < 0.58
        ? 'hull'
        : lowAmmoBias
          ? 'ammo'
          : Math.random() < 0.52
            ? 'bonds'
            : Math.random() < 0.6
              ? 'hull'
              : 'ammo');

    const ox = (Math.random() - 0.5) * 6.5;
    const oz = (Math.random() - 0.5) * 6.5;
    const sx = x + ox;
    const sz = z + oz;
    const sy = this.terrain ? this.terrain.getHeight(sx, sz) : 0;

    const color =
      kind === 'hull' ? 0x34d399 : kind === 'ammo' ? 0x38bdf8 : 0xfbbf24;

    const g = new THREE.Group();
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(1.55, 1.05, 1.25),
      new THREE.MeshBasicMaterial({ color })
    );
    crate.position.y = 0.95;
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(1.64, 0.24, 1.34),
      new THREE.MeshBasicMaterial({ color: 0x161918 })
    );
    band.position.y = 0.95;
    const ring = new THREE.Mesh(
      this.ringGeo,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.position.y = 0.14;
    ring.scale.set(2.2, 1, 2.2);
    g.add(crate, band, ring);
    g.position.set(sx, sy, sz);
    this.dynamicGroup.add(g);

    this.salvageDrops.push({
      mesh: g,
      ring,
      kind,
      x: sx,
      y: sy,
      z: sz,
      age: 0,
    });
  }

  private updateSalvageDrops(dt: number): void {
    for (let i = this.salvageDrops.length - 1; i >= 0; i--) {
      const s = this.salvageDrops[i];
      s.age += dt;
      if (s.age > 55) {
        this.removeSalvage(i);
        continue;
      }
      const crate = s.mesh.children[0];
      const band = s.mesh.children[1];
      const bob = 0.95 + Math.sin(this.simTime * 3.4 + i) * 0.22;
      crate.position.y = bob;
      band.position.y = bob;
      crate.rotation.y += dt * 1.4;
      band.rotation.y += dt * 1.4;
      const pulse = 2.0 + Math.sin(this.simTime * 4.6 + i) * 0.45;
      s.ring.scale.set(pulse, 1, pulse);

      if (Math.hypot(this.pX - s.x, this.pZ - s.z) < 7.8) {
        this.salvageCollected++;
        this.scoreLive += 110;
        let label = '';
        if (s.kind === 'hull') {
          const heal = Math.round(this.pMaxHp * 0.22);
          this.pHp = Math.min(this.pMaxHp, this.pHp + heal);
          this.pTrackDamagedTimer = 0;
          label = '+22% HULL ARMOR';
        } else if (s.kind === 'ammo') {
          this.pAmmoAp += 5;
          this.pAmmoHe += 3;
          label = '+5 SABOT · +3 HE';
        } else {
          this.salvageBonds += 85;
          label = '+85 WAR BONDS';
        }
        this.audio.playSalvagePickup();
        this.setHitFeedback('salvage', 'SALVAGE RECOVERED', label);
        this.pushKillFeed(`SALVAGE · ${label}`, false, true);
        this.queueBark(pickBark('salvage'));
        this.removeSalvage(i);
        this.checkContractAndMedals();
      }
    }
  }

  private removeSalvage(idx: number): void {
    const s = this.salvageDrops[idx];
    this.dynamicGroup.remove(s.mesh);
    s.mesh.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.material && !Array.isArray(m.material)) m.material.dispose();
    });
    this.salvageDrops.splice(idx, 1);
  }

  private enqueueRadio(
    line: RadioLine,
    durationMs = 4800,
    priority = false
  ): void {
    const now = performance.now();
    if (priority || !this.radioCurrent || now >= this.radioCurrent.expiresAt) {
      this.radioCurrent = {
        ...line,
        id: this.feedbackSeq++,
        expiresAt: now + durationMs,
      };
      this.audio.playRadioSquelch(line.tone === 'enemy');
    } else if (this.radioQueue.length < 2) {
      this.radioQueue.push({ line, durationMs });
    }
  }

  private queueBark(line: RadioLine): void {
    if (this.elapsedSec - this.lastBarkTime < 6.5) return;
    if (this.radioCurrent && performance.now() < this.radioCurrent.expiresAt)
      return;
    this.lastBarkTime = this.elapsedSec;
    this.enqueueRadio(line, 4000, false);
  }

  private updateStoryRadio(): void {
    const now = performance.now();
    const story = MISSION_STORIES[this.mission.id];
    if (story) {
      if (
        this.openingStep === 0 &&
        this.elapsedSec >= 0.8 &&
        story.opening[0]
      ) {
        this.openingStep = 1;
        this.enqueueRadio(story.opening[0], 4800, true);
      } else if (
        this.openingStep === 1 &&
        this.elapsedSec >= 6.1 &&
        story.opening[1]
      ) {
        this.openingStep = 2;
        this.enqueueRadio(story.opening[1], 5000, false);
      }
    }
    if (this.radioCurrent && now >= this.radioCurrent.expiresAt) {
      const next = this.radioQueue.shift();
      if (next) {
        this.radioCurrent = {
          ...next.line,
          id: this.feedbackSeq++,
          expiresAt: now + next.durationMs,
        };
        this.audio.playRadioSquelch(next.line.tone === 'enemy');
      } else {
        this.radioCurrent = null;
      }
    }
    if (this.activeToast && now >= this.activeToast.expiresAt) {
      const nextToast = this.toastQueue.shift();
      this.activeToast = nextToast
        ? { toast: nextToast, expiresAt: now + 3800 }
        : null;
    } else if (!this.activeToast && this.toastQueue.length > 0) {
      this.activeToast = {
        toast: this.toastQueue.shift()!,
        expiresAt: now + 3800,
      };
    }
  }

  private getContractProgress(): number {
    const c = this.mission.contract;
    switch (c.kind) {
      case 'speed_clear':
        return Math.max(0, c.target - Math.floor(this.elapsedSec));
      case 'flank_hits':
        return this.flankHits;
      case 'close_kills':
        return this.closeKills;
      case 'perfect_reloads':
        return this.perfectReloads;
      case 'scoped_kills':
        return this.scopedKills;
      case 'hull_integrity':
        return Math.round((this.pHp / Math.max(1, this.pMaxHp)) * 100);
    }
  }

  private checkContractAndMedals(): void {
    if (this.training.active) return;
    const c = this.mission.contract;
    if (
      !this.contractDone &&
      c.kind !== 'speed_clear' &&
      c.kind !== 'hull_integrity' &&
      this.getContractProgress() >= c.target
    ) {
      this.contractDone = true;
      this.scoreLive += 400;
      this.audio.playMedalUnlock();
      this.pushKillFeed(
        `CONTRACT COMPLETE · ${c.title.toUpperCase()} (+${c.rewardBonds})`,
        false,
        true
      );
      this.enqueueRadio(pickBark('contractDone'), 4600, false);
    }

    // Live cumulative combat/mastery medal checks for immediate mid-battle reward popups
    const base = this.loadout.lifetimeStats;
    const simulated = {
      completed: {},
      xp: 0,
      bonds: 0,
      upgrades: this.loadout.upgrades,
      livery: this.loadout.livery,
      achievements: Array.from(this.sessionUnlocked),
      stats: {
        ...base,
        totalKills:
          base.totalKills +
          this.killsArmor +
          this.killsStructures +
          this.killsLight,
        armorKills: base.armorKills + this.killsArmor,
        structureKills: base.structureKills + this.killsStructures,
        flankHits: base.flankHits + this.flankHits,
        ammoRacks: base.ammoRacks + this.ammoRacks,
        perfectReloads: base.perfectReloads + this.perfectReloads,
        ricochetsBlocked: base.ricochetsBlocked + this.ricochetsBlocked,
        longRangeKills: base.longRangeKills + this.longKills,
        closeRangeKills: base.closeRangeKills + this.closeKills,
        scopedKills: base.scopedKills + this.scopedKills,
        salvageCollected: base.salvageCollected + this.salvageCollected,
        bestStreak: Math.max(base.bestStreak, this.maxStreak),
        chainDepotsDestroyed: base.chainDepotsDestroyed + this.depotsDestroyed,
      },
    };
    for (const def of ACHIEVEMENTS) {
      if (def.category === 'campaign' || def.category === 'engineering')
        continue;
      if (def.id === 'untouchable' || this.sessionUnlocked.has(def.id))
        continue;
      if (def.getProgress(simulated) >= def.target) {
        this.sessionUnlocked.add(def.id);
        this.newAchievements.push(def.id);
        this.toastQueue.push({
          id: def.id,
          title: def.title,
          rewardBonds: def.rewardBonds,
          tier: def.tier,
        });
        this.audio.playMedalUnlock();
        this.pushKillFeed(
          `MEDAL · ${def.title.toUpperCase()} (+${def.rewardBonds})`,
          false,
          true
        );
      }
    }
  }

  private syncTankToTerrain(
    rig: TankRig,
    x: number,
    z: number,
    yaw: number,
    leftVel: number,
    rightVel: number,
    extraPitch: number,
    dt: number,
    isPlayer: boolean
  ): void {
    if (!this.terrain) return;
    const y = this.terrain.getHeight(x, z);
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    const hl = rig.hullHalfLength * 0.72;
    const hw = rig.hullHalfWidth * 0.78;
    const hF = this.terrain.getHeight(x + fwdX * hl, z + fwdZ * hl);
    const hB = this.terrain.getHeight(x - fwdX * hl, z - fwdZ * hl);
    const hR = this.terrain.getHeight(x + rightX * hw, z + rightZ * hw);
    const hL = this.terrain.getHeight(x - rightX * hw, z - rightZ * hw);

    const targetPitch =
      clamp(Math.atan2(hF - hB, hl * 2), -0.35, 0.35) + extraPitch;
    const targetRoll = clamp(Math.atan2(hR - hL, hw * 2), -0.32, 0.32);

    if (isPlayer) {
      this.pPitch = THREE.MathUtils.lerp(
        this.pPitch,
        targetPitch,
        Math.min(1, 9 * dt)
      );
      this.pRoll = THREE.MathUtils.lerp(
        this.pRoll,
        targetRoll,
        Math.min(1, 9 * dt)
      );
      rig.root.position.set(x, y, z);
      rig.root.rotation.y = yaw;
      rig.hullGroup.rotation.x = this.pPitch;
      rig.hullGroup.rotation.z = this.pRoll;
    } else {
      rig.root.position.set(x, y, z);
      rig.root.rotation.y = yaw;
      rig.hullGroup.rotation.x = THREE.MathUtils.lerp(
        rig.hullGroup.rotation.x,
        targetPitch,
        Math.min(1, 8 * dt)
      );
      rig.hullGroup.rotation.z = THREE.MathUtils.lerp(
        rig.hullGroup.rotation.z,
        targetRoll,
        Math.min(1, 8 * dt)
      );
    }

    // Independent road wheel suspension articulation & rotation!
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    for (const w of rig.leftWheels) {
      const wx = x + (w.localX * cosY + w.localZ * sinY) * rig.root.scale.x;
      const wz = z + (-w.localX * sinY + w.localZ * cosY) * rig.root.scale.x;
      const wy = this.terrain.getHeight(wx, wz);
      const offset = clamp(((wy - y) / rig.root.scale.x) * 0.55, -0.16, 0.2);
      w.mesh.position.y = w.baseY + offset;
      w.mesh.rotation.x -= (leftVel / w.radius) * dt;
    }
    for (const w of rig.rightWheels) {
      const wx = x + (w.localX * cosY + w.localZ * sinY) * rig.root.scale.x;
      const wz = z + (-w.localX * sinY + w.localZ * cosY) * rig.root.scale.x;
      const wy = this.terrain.getHeight(wx, wz);
      const offset = clamp(((wy - y) / rig.root.scale.x) * 0.55, -0.16, 0.2);
      w.mesh.position.y = w.baseY + offset;
      w.mesh.rotation.x -= (rightVel / w.radius) * dt;
    }
    for (const dw of rig.leftDriveWheels)
      dw.rotation.x -= (leftVel / 0.35) * dt;
    for (const dw of rig.rightDriveWheels)
      dw.rotation.x -= (rightVel / 0.35) * dt;

    rig.root.userData.syncWheels?.();

    // Scroll left/right track textures independently so bottom tread pads stay locked to the ground!
    if (rig.leftTrackTex) rig.leftTrackTex.offset.y -= leftVel * dt * 0.62;
    if (rig.rightTrackTex) rig.rightTrackTex.offset.y -= rightVel * dt * 0.62;
  }

  private hull(x: number, z: number, enemy: EnemyEntity | null): Hull {
    const rig = enemy?.rig ?? this.playerRig;
    return {
      x,
      z,
      yaw: enemy?.yaw ?? this.pYaw,
      halfWidth: rig.hullHalfWidth,
      halfLength: rig.hullHalfLength,
    };
  }

  private unitContact(a: Point3, b: Point3, e: EnemyEntity | null) {
    const x = e?.x ?? this.pX,
      z = e?.z ?? this.pZ,
      y = e?.y ?? this.pY,
      h = e?.hitHeight ?? 2.72;
    const body = this.hull(x, z, e);
    const base = segmentContact(
      a,
      b,
      boxCollider(body, y, e?.isStructure ? h : h * 0.6)
    );
    if (e?.isStructure || (e && !e.alive)) return base;
    const top = boxCollider(
      {
        ...body,
        halfWidth: body.halfWidth * 0.84,
        halfLength: body.halfLength * 0.65,
        yaw: e?.turretWorldYaw ?? this.pTurretWorldYaw,
      },
      y + h * 0.56,
      h * 0.44
    );
    return Math.min(base, segmentContact(a, b, top));
  }

  private resolveCollisions(x: number, z: number, self: EnemyEntity | null) {
    const body = this.hull(x, z, self),
      r = Math.hypot(body.halfWidth, body.halfLength);
    const solids: Collider[] =
      this.world?.grid.query(x - r - 2, z - r - 2, x + r + 2, z + r + 2) ?? [];
    for (const e of this.enemies)
      if (e.spawned && e !== self)
        solids.push(boxCollider(this.hull(e.x, e.z, e), e.y, e.hitHeight));
    if (self)
      solids.push(
        boxCollider(this.hull(this.pX, this.pZ, null), this.pY, 2.72)
      );
    const limit = (this.terrain?.playableHalf ?? 220) - r;
    const base = this.terrain?.getHeight(x, z) ?? 0;
    for (let iteration = 0; iteration < 6; iteration++) {
      let moved = false;
      for (const solid of solids) {
        if (
          (solid.baseY ?? 0) > base + (self?.hitHeight ?? 2.72) ||
          (solid.baseY ?? 0) + solid.height < base - 0.05
        )
          continue;
        const shift = separation(body, solid);
        if (shift) {
          body.x += shift.x;
          body.z += shift.z;
          moved = true;
        }
      }
      body.x = clamp(body.x, -limit, limit);
      body.z = clamp(body.z, -limit, limit);
      if (!moved) break;
    }
    if (!self && this.world)
      for (const prop of this.world.destructibles) {
        if (prop.alive && prop.collider && separation(body, prop.collider))
          this.destroyProp(prop);
      }
    return { x: body.x, z: body.z };
  }

  private hasLineOfSight(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number
  ) {
    const a = this.tmpV1.set(x1, y1, z1),
      b = this.tmpV2.set(x2, y2, z2);
    return (
      (this.world?.grid.trace(a, b) ?? Infinity) > 1 &&
      (this.terrain?.trace(a, b, 0.08) ?? Infinity) > 1
    );
  }

  private isPointInSmoke(x: number, z: number, extraR = 0): boolean {
    for (const sc of this.smokeClouds) {
      if (Math.hypot(x - sc.x, z - sc.z) < sc.radius + extraR) return true;
    }
    return false;
  }

  private isSegmentSmokeBlocked(
    x1: number,
    z1: number,
    x2: number,
    z2: number
  ): boolean {
    for (const sc of this.smokeClouds) {
      const abx = x2 - x1;
      const abz = z2 - z1;
      const lenSq = abx * abx + abz * abz;
      if (lenSq < 1) continue;
      const t = clamp(((sc.x - x1) * abx + (sc.z - z1) * abz) / lenSq, 0, 1);
      const d = Math.hypot(sc.x - (x1 + abx * t), sc.z - (z1 + abz * t));
      if (d < sc.radius) return true;
    }
    return false;
  }

  private spawnTrackRutPair(
    x: number,
    z: number,
    yaw: number,
    halfWidth: number
  ): void {
    if (!this.terrain) return;
    const capacity = 240;
    if (!this.rutInstances) {
      const material = new THREE.MeshBasicMaterial({
        map: this.rutTex,
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      this.rutInstances = new THREE.InstancedMesh(
        this.rutGeo,
        material,
        capacity
      );
      this.rutInstances.count = 0;
      this.rutInstances.frustumCulled = false;
      this.decalGroup.add(this.rutInstances);
    }
    const rx = Math.cos(yaw),
      rz = -Math.sin(yaw),
      matrix = new THREE.Matrix4();
    for (const side of [-1, 1]) {
      const px = x + rx * side * halfWidth,
        pz = z + rz * side * halfWidth;
      const n = this.terrain.getNormal(px, pz, this.tmpV1);
      this.tmpQuat.setFromUnitVectors(this.tmpV2.set(0, 1, 0), n);
      this.tmpQuat.multiply(
        this.tmpQuat2.setFromEuler(this.tmpEuler.set(0, yaw, 0))
      );
      matrix.compose(
        this.tmpV1.set(px, this.terrain.getHeight(px, pz) + 0.04, pz),
        this.tmpQuat,
        this.tmpV2.set(halfWidth / 1.62, 1, 1)
      );
      this.rutInstances.setMatrixAt(this.rutCursor, matrix);
      this.rutCursor = (this.rutCursor + 1) % capacity;
      this.rutInstances.count = Math.min(capacity, this.rutInstances.count + 1);
    }
    this.rutInstances.instanceMatrix.needsUpdate = true;
  }

  private spawnCrater(x: number, z: number, size: number): void {
    if (!this.terrain) return;
    const y = this.terrain.getHeight(x, z) + 0.08;
    const mat = new THREE.MeshBasicMaterial({
      map: this.craterTex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const m = new THREE.Mesh(this.craterGeo, mat);
    m.scale.set(size, 1, size);
    const n = this.terrain.getNormal(x, z, this.tmpV1);
    m.quaternion.setFromUnitVectors(this.tmpV2.set(0, 1, 0), n);
    m.position.set(x, y, z);
    this.decalGroup.add(m);
    this.craterDecals.push(m);
    if (this.craterDecals.length > 55) {
      const old = this.craterDecals.shift()!;
      this.decalGroup.remove(old);
      (old.material as THREE.Material).dispose();
    }
  }

  private spawnTreadDust(
    x: number,
    z: number,
    yaw: number,
    halfW: number,
    rearOffset: number,
    dirSign: number,
    intensity: number
  ): void {
    if (!this.terrain) return;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const col =
      this.mission.biome === 'alpine'
        ? 0xe8eff5
        : this.mission.biome === 'desert'
          ? 0xc4a274
          : this.mission.biome === 'citadel'
            ? 0x7c5e48
            : 0x8a7d66;

    for (const side of [-1, 1]) {
      const px = x + rx * side * halfW - fx * rearOffset * dirSign;
      const pz = z + rz * side * halfW - fz * rearOffset * dirSign;
      const py = this.terrain.getHeight(px, pz) + 0.35;
      this.spawnParticle({
        kind: 'smoke',
        x: px,
        y: py,
        z: pz,
        vx:
          -fx * dirSign * (1.2 + intensity * 1.5) + (Math.random() - 0.5) * 1.1,
        vy: 0.85 + Math.random() * 1.0,
        vz:
          -fz * dirSign * (1.2 + intensity * 1.5) + (Math.random() - 0.5) * 1.1,
        life: 1.1 + Math.random() * 0.7,
        sizeStart: 1.0 + intensity * 0.6,
        sizeEnd: 3.6 + intensity * 1.8,
        alpha: 0.28 + intensity * 0.22,
        color: col,
        gravity: 0.12,
        drag: 0.93,
      });
    }
  }

  private spawnMuzzleBlast(
    pos: THREE.Vector3,
    dir: THREE.Vector3,
    scale: number
  ): void {
    // Blinding additive muzzle flash + propellant cone + ground shock dust!
    this.spawnParticle({
      kind: 'flash',
      x: pos.x + dir.x * 0.8,
      y: pos.y + dir.y * 0.8,
      z: pos.z + dir.z * 0.8,
      vx: dir.x * 4,
      vy: dir.y * 4,
      vz: dir.z * 4,
      life: 0.12,
      sizeStart: 3.4 * scale,
      sizeEnd: 1.4 * scale,
      alpha: 1.0,
      color: 0xffe49e,
      gravity: 0,
      drag: 0.85,
    });
    for (let i = 0; i < 6; i++) {
      this.spawnParticle({
        kind: i < 2 ? 'fire' : 'smoke',
        x: pos.x + dir.x * (0.6 + i * 0.45),
        y: pos.y + dir.y * (0.6 + i * 0.45),
        z: pos.z + dir.z * (0.6 + i * 0.45),
        vx: dir.x * (5 + i * 1.8) + (Math.random() - 0.5) * 2.4,
        vy: dir.y * 3 + 0.6 + Math.random() * 1.4,
        vz: dir.z * (5 + i * 1.8) + (Math.random() - 0.5) * 2.4,
        life: i < 2 ? 0.22 : 1.35 + Math.random() * 0.7,
        sizeStart: (i < 2 ? 1.8 : 1.4) * scale,
        sizeEnd: (i < 2 ? 3.2 : 5.2) * scale,
        alpha: i < 2 ? 0.9 : 0.48,
        color: i < 2 ? 0xffaa44 : 0xd0cbc0,
        gravity: -0.15,
        drag: 0.9,
      });
    }
    // Realistic ground dust/snow overpressure plume kicked up directly beneath the muzzle!
    if (this.terrain) {
      const gx = pos.x + dir.x * 1.6;
      const gz = pos.z + dir.z * 1.6;
      const gy = this.terrain.getHeight(gx, gz);
      const dustCol =
        this.mission.biome === 'alpine'
          ? 0xebf2f7
          : this.mission.biome === 'desert'
            ? 0xc8a474
            : 0x8a7d66;
      for (let k = 0; k < 4; k++) {
        this.spawnParticle({
          kind: 'smoke',
          x: gx + (Math.random() - 0.5) * 2.4,
          y: gy + 0.35,
          z: gz + (Math.random() - 0.5) * 2.4,
          vx: dir.x * 3.2 + (Math.random() - 0.5) * 5.0,
          vy: 1.1 + Math.random() * 1.2,
          vz: dir.z * 3.2 + (Math.random() - 0.5) * 5.0,
          life: 1.45 + Math.random() * 0.55,
          sizeStart: 1.6 * scale,
          sizeEnd: 5.4 * scale,
          alpha: 0.42,
          color: dustCol,
          gravity: 0.15,
          drag: 0.91,
        });
      }
    }
    this.spawnFlashLight(pos, 0xffaa44, 24 * scale, 26, 0.14);
  }

  private spawnExplosion(
    pos: THREE.Vector3,
    scale: number,
    withShockwave: boolean
  ): void {
    // Fiery inner core
    const fireCount = Math.round(7 * scale);
    for (let i = 0; i < fireCount; i++) {
      this.spawnParticle({
        kind: 'fire',
        x: pos.x + (Math.random() - 0.5) * 1.8 * scale,
        y: pos.y + 0.5 + Math.random() * 1.6 * scale,
        z: pos.z + (Math.random() - 0.5) * 1.8 * scale,
        vx: (Math.random() - 0.5) * 6.5 * scale,
        vy: (2.8 + Math.random() * 5.5) * scale,
        vz: (Math.random() - 0.5) * 6.5 * scale,
        life: 0.45 + Math.random() * 0.45,
        sizeStart: 2.4 * scale,
        sizeEnd: 6.2 * scale,
        alpha: 0.96,
        color: i % 2 === 0 ? 0xffcf6e : 0xff6d1f,
        gravity: 0.5,
        drag: 0.91,
      });
    }
    // Dark billowing soot & dirt plume
    const smokeCount = Math.round(9 * scale);
    for (let i = 0; i < smokeCount; i++) {
      this.spawnParticle({
        kind: 'smoke',
        x: pos.x + (Math.random() - 0.5) * 2.4 * scale,
        y: pos.y + 0.8 + Math.random() * 2.2 * scale,
        z: pos.z + (Math.random() - 0.5) * 2.4 * scale,
        vx: (Math.random() - 0.5) * 5.5 * scale,
        vy: (3.2 + Math.random() * 6.2) * scale,
        vz: (Math.random() - 0.5) * 5.5 * scale,
        life: 2.2 + Math.random() * 2.0,
        sizeStart: 2.2 * scale,
        sizeEnd: 9.2 * scale,
        alpha: 0.72,
        color: i % 3 === 0 ? 0x5c4b3a : 0x242220,
        gravity: -0.22,
        drag: 0.92,
      });
    }

    this.spawnSparks(pos, Math.round(12 * scale), 0xffc04d);
    this.spawnFlashLight(pos, 0xff7b22, 42 * scale, 48 * scale, 0.35);

    if (withShockwave) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd28a,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.position.set(pos.x, pos.y + 0.25, pos.z);
      this.dynamicGroup.add(mesh);
      this.shockwaves.push({
        mesh,
        mat,
        age: 0,
        life: 0.42,
        maxScale: 13 * scale,
      });
    }
  }

  private spawnSparks(pos: THREE.Vector3, count: number, color: number): void {
    for (let i = 0; i < count; i++) {
      this.spawnParticle({
        kind: 'flash',
        x: pos.x,
        y: pos.y + 0.2,
        z: pos.z,
        vx: (Math.random() - 0.5) * 19,
        vy: 3.5 + Math.random() * 12,
        vz: (Math.random() - 0.5) * 19,
        life: 0.28 + Math.random() * 0.36,
        sizeStart: 0.55,
        sizeEnd: 0.08,
        alpha: 1,
        color,
        gravity: 22,
        drag: 0.96,
      });
    }
  }

  private spawnFlashLight(
    pos: THREE.Vector3,
    color: number,
    intensity: number,
    dist: number,
    life: number
  ): void {
    const flash = this.flashLights[0];
    if (!flash) return;
    flash.age = 0;
    flash.life = life;
    flash.startIntensity = intensity;
    flash.light.position.copy(pos);
    flash.light.position.y += 1.2;
    flash.light.color.setHex(color);
    flash.light.distance = dist;
    flash.light.intensity = intensity;
  }

  private spawnParticle(opts: {
    kind: 'smoke' | 'fire' | 'flash';
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    life: number;
    sizeStart: number;
    sizeEnd: number;
    alpha: number;
    color: number;
    gravity: number;
    drag: number;
  }): void {
    const budget =
      this.options.quality === 'performance'
        ? 72
        : this.options.quality === 'balanced'
          ? 120
          : 200;
    if (this.particles.length >= budget) {
      const old = this.particles.shift()!;
      this.dynamicGroup.remove(old.sprite);
      old.mat.dispose();
    }
    const tex =
      opts.kind === 'smoke'
        ? this.smokeTex
        : opts.kind === 'fire'
          ? this.fireTex
          : this.flashTex;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      color: opts.color,
      transparent: true,
      opacity: opts.alpha,
      depthWrite: false,
      blending:
        opts.kind === 'smoke' ? THREE.NormalBlending : THREE.AdditiveBlending,
      rotation: Math.random() * Math.PI * 2,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(opts.x, opts.y, opts.z);
    sprite.scale.set(opts.sizeStart, opts.sizeStart, 1);
    this.dynamicGroup.add(sprite);

    this.particles.push({
      sprite,
      mat,
      vel: new THREE.Vector3(opts.vx, opts.vy, opts.vz),
      age: 0,
      life: opts.life,
      sizeStart: opts.sizeStart,
      sizeEnd: opts.sizeEnd,
      alphaStart: opts.alpha,
      gravity: opts.gravity,
      drag: opts.drag,
      rotSpeed: (Math.random() - 0.5) * 1.4,
    });
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.dynamicGroup.remove(p.sprite);
        p.mat.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const t = p.age / p.life;
      p.vel.y -= p.gravity * dt;
      const d = Math.pow(p.drag, dt * 60);
      p.vel.multiplyScalar(d);
      p.sprite.position.addScaledVector(p.vel, dt);
      const sz = p.sizeStart + (p.sizeEnd - p.sizeStart) * Math.pow(t, 0.7);
      p.sprite.scale.set(sz, sz, 1);
      p.mat.opacity = p.alphaStart * (1 - t * t);
      p.mat.rotation += p.rotSpeed * dt;
    }
  }

  private updateFlyingTurrets(dt: number): void {
    for (const ft of this.flyingTurrets) {
      if (ft.settled) continue;
      ft.vel.y -= 20 * dt;
      ft.obj.position.addScaledVector(ft.vel, dt);
      ft.obj.rotation.x += ft.angVel.x * dt;
      ft.obj.rotation.y += ft.angVel.y * dt;
      ft.obj.rotation.z += ft.angVel.z * dt;

      const gy = this.terrain
        ? this.terrain.getHeight(ft.obj.position.x, ft.obj.position.z)
        : 0;
      if (ft.obj.position.y <= gy + 0.55) {
        ft.obj.position.y = gy + 0.55;
        if (Math.abs(ft.vel.y) > 4.5) {
          ft.vel.y *= -0.28;
          ft.vel.x *= 0.45;
          ft.vel.z *= 0.45;
          ft.angVel.multiplyScalar(0.4);
          this.spawnExplosion(ft.obj.position, 0.42, false);
        } else {
          ft.settled = true;
        }
      }
    }
  }

  private updateShockwaves(dt: number): void {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      if (sw.age >= sw.life) {
        this.dynamicGroup.remove(sw.mesh);
        sw.mat.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const t = sw.age / sw.life;
      const s = 1 + (sw.maxScale - 1) * (1 - Math.pow(1 - t, 3));
      sw.mesh.scale.set(s, 1, s);
      sw.mat.opacity = 0.72 * (1 - t);
    }
  }

  private updateFlashLights(dt: number): void {
    for (let i = this.flashLights.length - 1; i >= 0; i--) {
      const fl = this.flashLights[i];
      fl.age += dt;
      if (fl.age >= fl.life) {
        fl.light.intensity = 0;
        continue;
      }
      fl.light.intensity = fl.startIntensity * (1 - fl.age / fl.life);
    }
  }

  private updateSmokeClouds(dt: number): void {
    for (let i = this.smokeClouds.length - 1; i >= 0; i--) {
      const sc = this.smokeClouds[i];
      sc.life -= dt;
      if (sc.life <= 0) {
        this.smokeClouds.splice(i, 1);
        continue;
      }
      sc.emitTimer -= dt;
      if (sc.emitTimer <= 0 && sc.life > 1.8) {
        sc.emitTimer = 0.45;
        this.spawnParticle({
          kind: 'smoke',
          x: sc.x + (Math.random() - 0.5) * 6,
          y: sc.y + Math.random() * 1.8,
          z: sc.z + (Math.random() - 0.5) * 6,
          vx: (Math.random() - 0.5) * 1.1 + 0.5,
          vy: 0.75 + Math.random() * 0.7,
          vz: (Math.random() - 0.5) * 1.1,
          life: 3.6,
          sizeStart: 5.2,
          sizeEnd: 12.8,
          alpha: 0.62,
          color: 0xe3e5e2,
          gravity: -0.06,
          drag: 0.95,
        });
      }
    }
  }

  private spawnBarrageStrike(
    x: number,
    z: number,
    radius: number,
    delay: number,
    shells: number,
    hostile: boolean
  ): void {
    const y = this.terrain ? this.terrain.getHeight(x, z) : 0;
    const mat = new THREE.MeshBasicMaterial({
      color: hostile ? 0xff3b18 : 0xffc247,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    const geometry = new THREE.RingGeometry(0.93, 1, 64);
    geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(x, y + 0.24, z);
    mesh.scale.setScalar(radius);
    this.decalGroup.add(mesh);
    this.barrageStrikes.push({
      mesh,
      mat,
      x,
      y,
      z,
      radius,
      delay,
      shells,
      shellTimer: 0,
      hostile,
      age: 0,
      fired: 0,
    });
    this.audio.playClick(hostile ? 320 : 760);
  }

  private updateBarrageStrikes(dt: number): void {
    for (let i = this.barrageStrikes.length - 1; i >= 0; i--) {
      const s = this.barrageStrikes[i];
      s.age += dt;
      s.mat.opacity = 0.34 + 0.34 * Math.abs(Math.sin(s.age * 7));
      s.mesh.scale.setScalar(s.radius * (1 + 0.035 * Math.sin(s.age * 9)));
      if (s.age >= s.delay) {
        s.shellTimer -= dt;
        if (s.shellTimer <= 0 && s.fired < s.shells) {
          s.shellTimer = 0.19;
          s.fired++;
          this.detonateBarrageShell(s);
        }
      }
      if (s.fired >= s.shells && s.age >= s.delay + s.shells * 0.19 + 0.4) {
        s.mesh.removeFromParent();
        s.mesh.geometry.dispose();
        s.mat.dispose();
        this.barrageStrikes.splice(i, 1);
      }
    }
  }

  private detonateBarrageShell(s: BarrageStrike): void {
    const angle = Math.random() * Math.PI * 2;
    const spread = Math.sqrt(Math.random()) * s.radius;
    const x = s.x + Math.cos(angle) * spread;
    const z = s.z + Math.sin(angle) * spread;
    const y = this.terrain ? this.terrain.getHeight(x, z) : 0;
    const pos = new THREE.Vector3(x, y + 0.5, z);
    this.spawnExplosion(pos, 1.4, true);
    this.spawnCrater(x, z, 4.4);
    this.audio.playExplosion(Math.hypot(x - this.pX, z - this.pZ), 1.05);
    if (!s.hostile) {
      this.applySplashDamage(pos, 9, 130, true);
      return;
    }
    const dist = Math.hypot(x - this.pX, z - this.pZ);
    if (dist < 11 && this.phase === 'playing') {
      const dmg = Math.round(30 * clamp(1 - dist / 13, 0.22, 1));
      this.pHp = Math.max(0, this.pHp - dmg);
      this.damageTaken += dmg;
      this.camShake = Math.min(1.25, this.camShake + 0.85);
      this.damageArcs.push({
        id: this.feedbackSeq++,
        angle: 0,
        timestamp: performance.now(),
        strength: 1,
      });
      this.setHitFeedback('splash', 'ARTILLERY IMPACT', `-${dmg} HULL`);
      this.audio.playPlayerHit(dmg > 24);
      if (this.pHp <= 0) this.triggerDefeat();
    }
  }

  private updateStageBarrage(dt: number): void {
    const stage = this.director.stage;
    if (
      !stage.barrageEvery ||
      this.director.state !== 'active' ||
      this.stageElapsed < 5
    )
      return;
    this.stageBarrageTimer -= dt;
    if (this.stageBarrageTimer > 0) return;
    this.stageBarrageTimer = stage.barrageEvery;
    const lim = this.terrain ? this.terrain.playableHalf - 16 : 240;
    const angle = Math.random() * Math.PI * 2;
    const distance = 12 + Math.random() * 17;
    const x = clamp(this.pX + Math.cos(angle) * distance, -lim, lim);
    const z = clamp(this.pZ + Math.sin(angle) * distance, -lim, lim);
    this.spawnBarrageStrike(x, z, 13, 2.0, 4, true);
    this.stageSignal = 'ARTILLERY INBOUND';
    this.stageSignalUntil = this.elapsedSec + 2.0;
    this.audio.playRadioAlert();
  }

  private updateWreckSmoke(dt: number): void {
    for (const e of this.enemies) {
      if (!e.spawned || e.alive) continue;
      e.smokeAccum += dt;
      if (e.smokeAccum >= 0.34) {
        e.smokeAccum = 0;
        this.spawnParticle({
          kind: 'smoke',
          x: e.x + (Math.random() - 0.5) * 1.8,
          y: e.y + 1.6,
          z: e.z + (Math.random() - 0.5) * 1.8,
          vx: 1.1 + (Math.random() - 0.5) * 0.6,
          vy: 2.6 + Math.random() * 1.4,
          vz: (Math.random() - 0.5) * 0.6,
          life: 4.4,
          sizeStart: 1.8,
          sizeEnd: 7.4,
          alpha: 0.44,
          color: 0x1e1d1c,
          gravity: -0.18,
          drag: 0.97,
        });
        // Flickering amber fire inside burning turret ring / destroyed depot
        if (Math.random() < 0.65) {
          this.spawnParticle({
            kind: 'fire',
            x: e.x + (Math.random() - 0.5) * 1.1,
            y: e.y + 1.35,
            z: e.z + (Math.random() - 0.5) * 1.1,
            vx: (Math.random() - 0.5) * 0.6,
            vy: 1.6 + Math.random() * 1.2,
            vz: (Math.random() - 0.5) * 0.6,
            life: 0.55 + Math.random() * 0.25,
            sizeStart: 1.5,
            sizeEnd: 0.6,
            alpha: 0.82,
            color: 0xff8a2b,
            gravity: -0.2,
            drag: 0.95,
          });
        }
      }
    }
  }

  private updateAmbientDust(dt: number): void {
    if (!this.dustMotes) return;
    this.dustMotes.position.set(this.pX, this.pY, this.pZ);
    const pos = this.dustMotes.geometry.attributes
      .position as THREE.BufferAttribute;
    const isSnow = this.mission.biome === 'alpine';
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i) + (isSnow ? 1.8 : 2.8) * dt;
      let y = pos.getY(i) + (isSnow ? -2.4 : 0.25) * dt;
      let z = pos.getZ(i) + 0.9 * dt;
      if (x > 70) x = -70;
      if (z > 70) z = -70;
      if (y < 0) y = 28;
      if (y > 28) y = 0.5;
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
  }

  private setHitFeedback(
    type: HitFeedback['type'],
    text: string,
    detail?: string
  ): void {
    this.hitFeedback = {
      id: this.feedbackSeq++,
      type,
      text,
      detail,
      timestamp: performance.now(),
    };
  }

  private pushKillFeed(text: string, isBoss = false, isGold = false): void {
    const entry = { id: this.feedbackSeq++, text, isBoss, isGold };
    this.killFeedRich = [entry, ...this.killFeedRich].slice(0, 4);
  }

  private renderMinimap(): void {
    const canvas = this.minimapCanvasRef.current;
    if (!canvas || !this.terrain) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const half = this.terrain.worldSize * 0.5;
    const toMap = (v: number) => ((v + half) / this.terrain!.worldSize) * size;

    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(this.terrain.minimapCanvas, 0, 0, size, size);
    if (this.director.state === 'active' && !this.training.active) {
      const point = this.director.stage.route
        ? this.escortRig?.root.position
        : this.director.stage.zone;
      if (point) {
        ctx.strokeStyle = '#cce39c';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(toMap(point.x), toMap(point.z), 5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    if (this.world) {
      const bay = this.world.station;
      ctx.fillStyle = this.serviced ? '#687260' : '#d2e9a4';
      const x = toMap(bay.x),
        y = toMap(bay.z);
      ctx.fillRect(x - 4, y - 1, 8, 2);
      ctx.fillRect(x - 1, y - 4, 2, 8);
    }

    // Smoke clouds
    for (const sc of this.smokeClouds) {
      const mx = toMap(sc.x);
      const my = toMap(sc.z);
      ctx.fillStyle = 'rgba(220,230,225,0.38)';
      ctx.beginPath();
      ctx.arc(mx, my, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Physical salvage crates on minimap
    for (const s of this.salvageDrops) {
      const mx = toMap(s.x);
      const my = toMap(s.z);
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle =
        s.kind === 'hull'
          ? '#34d399'
          : s.kind === 'ammo'
            ? '#38bdf8'
            : '#fbbf24';
      ctx.fillRect(-2.6, -2.6, 5.2, 5.2);
      ctx.restore();
    }

    // Enemies
    for (const e of this.enemies) {
      if (!e.spawned) continue;
      const mx = toMap(e.x);
      const my = toMap(e.z);
      if (!e.alive) {
        ctx.fillStyle = 'rgba(130,130,130,0.45)';
        ctx.fillRect(mx - 2, my - 2, 4, 4);
        continue;
      }
      ctx.save();
      ctx.translate(mx, my);
      if (e.isStructure) {
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(-3.5, -3.5, 7, 7);
      } else if (e.isBoss) {
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#ff2a2a';
        ctx.fillRect(-4.5, -4.5, 9, 9);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1;
        ctx.strokeRect(-4.5, -4.5, 9, 9);
      } else {
        ctx.rotate(-e.yaw);
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(3.6, 4);
        ctx.lineTo(-3.6, 4);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Player camera FOV wedge & tank arrow
    const px = toMap(this.pX);
    const py = toMap(this.pZ);

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-this.camYaw);
    ctx.fillStyle = 'rgba(130, 240, 175, 0.14)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 34, -Math.PI / 2 - 0.38, -Math.PI / 2 + 0.38);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-this.pYaw);
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(-3, -4.5, 6, 9);
    ctx.restore();

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-this.pTurretWorldYaw);
    ctx.strokeStyle = '#eafff2';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -10);
    ctx.stroke();
    ctx.restore();
  }

  private emitHud(): void {
    if (this.preparing || this.disposed) return;
    const now = performance.now();
    const w = this.renderer.domElement.clientWidth || window.innerWidth;
    const h = this.renderer.domElement.clientHeight || window.innerHeight;

    // Clean stale feedback & damage arcs
    if (this.hitFeedback && now - this.hitFeedback.timestamp > 1600) {
      this.hitFeedback = null;
    }
    this.damageArcs = this.damageArcs.filter((a) => now - a.timestamp < 1100);

    // Project 3D target brackets for active enemies
    const markers: TargetMarker[] = [];
    if (this.phase === 'playing') {
      for (const e of this.enemies) {
        if (!e.spawned || !e.alive) continue;
        const dist = Math.round(Math.hypot(e.x - this.pX, e.z - this.pZ));
        const dx = e.x - this.pX;
        const dz = e.z - this.pZ;
        const bearing = Math.atan2(-dx, -dz);
        const bearingDiff = wrapAngle(bearing - this.camYaw);

        this.tmpV1.set(e.x, e.y + e.hitHeight + 0.95, e.z);
        this.tmpV1.project(this.camera);
        let inView =
          this.tmpV1.z < 1 &&
          Math.abs(this.tmpV1.x) < 0.96 &&
          Math.abs(this.tmpV1.y) < 0.94;
        if (inView) {
          const target = this.tmpV2.set(e.x, e.y + e.hitHeight * 0.83, e.z);
          let cover = Math.min(
            this.terrain?.trace(this.camera.position, target) ?? Infinity,
            this.world?.grid.trace(this.camera.position, target) ?? Infinity
          );
          for (const p of this.world?.destructibles ?? [])
            if (p.alive && p.collider)
              cover = Math.min(
                cover,
                segmentContact(this.camera.position, target, p.collider)
              );
          inView = cover >= 0.997;
        }
        const sx = (this.tmpV1.x * 0.5 + 0.5) * w;
        const sy = (-this.tmpV1.y * 0.5 + 0.5) * h;

        markers.push({
          id: e.id,
          label: e.label,
          kind: e.kind,
          x: sx,
          y: sy,
          dist,
          hpRatio: clamp(e.hp / e.maxHp, 0, 1),
          isPrimary: e.isStructure || e.isBoss,
          isBoss: e.isBoss,
          inView,
          bearingDiff,
          spotted:
            e.spottedTimer > 0 ||
            dist <
              getDifficultySpec(this.loadout.difficultyTier).spotRangeLimit ||
            this.thermal !== 'off',
        });
      }
    }

    const armorList = this.enemies.filter((e) => !e.isStructure);
    const structList = this.enemies.filter((e) => e.isStructure);
    const reloadProg =
      this.pReloadTimer <= 0
        ? 1
        : clamp(
            1 - this.pReloadTimer / Math.max(0.1, this.pReloadDuration),
            0,
            1
          );
    const reloadState: ReloadState =
      this.pReloadTimer <= 0
        ? this.pOvercharged
          ? 'overcharged'
          : 'ready'
        : this.pReloadJammed
          ? 'jammed'
          : 'loading';
    const { zStart, zEnd } = this.getActiveReloadWindow();
    const speedKmh = Math.round(Math.abs(this.pSpeed) * 3.6);
    const gear: 'F' | 'N' | 'R' =
      this.pSpeed > 0.35 ? 'F' : this.pSpeed < -0.35 ? 'R' : 'N';

    let activeBoss: EnemyEntity | null = null;
    for (const e of this.enemies)
      if (e.spawned && e.alive && e.isBoss) activeBoss = e;
    const gunner = this.attackOwners.values().next().value as
      | EnemyEntity
      | undefined;
    let barrageIn: number | null = null;
    for (const s of this.barrageStrikes) {
      if (!s.hostile) continue;
      const left = Math.max(0, s.delay - s.age);
      barrageIn = barrageIn === null ? left : Math.min(barrageIn, left);
    }
    let threatCue: HudSnapshot['threatCue'] = null;
    if (gunner?.alive && this.phase === 'playing') {
      const v = this.tmpV2
        .set(gunner.x, gunner.y + gunner.hitHeight + 0.74, gunner.z)
        .project(this.camera);
      threatCue = {
        x: (v.x * 0.5 + 0.5) * w,
        y: (0.5 - v.y * 0.5) * h,
        visible:
          v.z > -1 && v.z < 1 && Math.abs(v.x) < 0.93 && Math.abs(v.y) < 0.89,
      };
    }

    const contract = this.mission.contract;
    const contractProg = this.getContractProgress();
    const contractLiveDone =
      this.contractDone ||
      (contract.kind === 'hull_integrity' && contractProg >= contract.target);

    this.onHud({
      objective: this.objectiveSnapshot(w, h),
      threatCue,
      trainingStep: this.training.active ? this.training.step : null,
      aimObstructed: this.aimObstructed,
      fieldService:
        !this.training.active &&
        this.world &&
        Math.hypot(
          this.world.station.x - this.pX,
          this.world.station.z - this.pZ
        ) < 19
          ? {
              used: this.serviced,
              progress: Math.min(1, this.serviceTimer / 2.5),
            }
          : null,
      phase: this.phase,
      missionId: this.mission.id,
      missionCode: this.mission.code,
      missionName: this.mission.name,
      difficultyLevel: this.mission.difficultyLevel,
      difficultyTier: this.loadout.difficultyTier,
      hp: Math.round(this.pHp),
      maxHp: this.pMaxHp,
      speedKmh,
      gear,
      hullYaw: this.pYaw,
      turretYaw: this.pTurretWorldYaw,
      cameraYaw: this.camYaw,
      gunPitchDeg:
        Math.round(THREE.MathUtils.radToDeg(this.pGunPitch) * 10) / 10,
      reloadProgress: reloadProg,
      reloadRemaining: Math.round(this.pReloadTimer * 10) / 10,
      reloadState,
      reloadZoneStart: zStart,
      reloadZoneEnd: zEnd,
      activeReloadAvailable:
        this.pReloadTimer > 0 &&
        !this.pReloadAttempted &&
        !this.pReloadJammed &&
        reloadProg >= 0.2,
      overcharged: this.pOvercharged,
      shellType: this.pShell,
      ammoAp: this.pAmmoAp,
      ammoHe: this.pAmmoHe,
      mgHeat: this.pMgHeat,
      smokeCharges: this.pSmokeCharges,
      smokeCooldown: Math.ceil(this.pSmokeCooldown),
      repairCharges: this.pRepairCharges,
      repairProgress:
        this.pRepairTimer > 0
          ? clamp(1 - this.pRepairTimer / this.pRepairDuration, 0, 1)
          : 0,
      boostActive: this.pBoostTimer > 0,
      boostActivePct:
        this.pBoostTimer > 0
          ? clamp(this.pBoostTimer / this.pBoostDuration, 0, 1)
          : 0,
      boostCooldownSec: Math.ceil(this.pBoostCooldown),
      boostReady: this.pBoostTimer <= 0 && this.pBoostCooldown <= 0,
      artilleryCharges: this.pArtilleryCharges,
      artilleryCooldownSec: Math.ceil(this.pArtilleryCooldown),
      artilleryReady:
        this.pArtilleryCharges > 0 && this.pArtilleryCooldown <= 0,
      barrageIn,
      bossPhase: activeBoss?.bossPhase ?? 0,
      scoped: this.scoped,
      zoomLevel: this.zoomLevel,
      thermal: this.thermal,
      pointerLocked: this.pointerLocked,
      aimX: this.aimScreenX,
      aimY: this.aimScreenY,
      boreX: this.boreScreenX,
      boreY: this.boreScreenY,
      boreAligned: this.boreAligned,
      rangeMeters: this.aimRange,
      aimTargetName: this.aimTargetName,
      aimPenChance: this.aimPenChance,
      armorAlive: armorList.filter((e) => e.alive).length,
      armorTotal: armorList.length,
      structAlive: structList.filter((e) => e.alive).length,
      structTotal: structList.length,
      reinforcementIncoming: this.director.state === 'regroup',
      reinforcementBanner:
        this.stageSignalUntil > this.elapsedSec ? this.stageSignal : null,
      contractTitle: contract.title,
      contractDescription: contract.description,
      contractProgress: contractProg,
      contractTarget: contract.target,
      contractDone: contractLiveDone,
      streak: this.streak,
      streakPct:
        this.streak > 0 ? clamp(this.streakTimer / this.streakWindow, 0, 1) : 0,
      multiplier: Number(
        (1 + Math.min(2, Math.max(0, this.streak - 1) * 0.4)).toFixed(1)
      ),
      scoreLive: this.scoreLive,
      bondsLive: this.streakBonds + this.salvageBonds,
      bossLabel: activeBoss ? activeBoss.label : null,
      bossHpRatio: activeBoss
        ? clamp(activeBoss.hp / Math.max(1, activeBoss.maxHp), 0, 1)
        : 0,
      incomingWarning: !!threatCue,
      salvageCount: this.salvageDrops.length,
      radio: this.radioCurrent,
      achievementToast: this.activeToast ? this.activeToast.toast : null,
      markers,
      hitFeedback: this.hitFeedback,
      killFeed: this.killFeedRich,
      damageArcs: this.damageArcs,
      elapsedSec: Math.floor(this.elapsedSec),
      muted: this.audio.isMuted(),
      inSmoke: this.pInSmoke,
      trackDamaged: this.pTrackDamagedTimer > 0,
      lowHp: this.pHp < this.pMaxHp * 0.28,
      stats: this.lastStats,
      briefingAlpha:
        this.briefingTimer > 0.8 ? 1 : clamp(this.briefingTimer / 0.8, 0, 1),
    });
  }

  // === INPUT HANDLERS ===
  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.pointerX = w * 0.5;
    this.pointerY = h * 0.43;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (
      this.phase === 'playing' &&
      [
        'Space',
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'Tab',
      ].includes(e.code)
    ) {
      e.preventDefault();
    }
    this.keys.add(e.code);

    if (e.repeat) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.phase === 'playing' || this.phase === 'paused') {
        this.togglePause();
      }
    } else if (this.phase === 'playing') {
      if (e.code === 'Digit1') this.setShellType('apfsds');
      else if (e.code === 'Digit2') this.setShellType('he');
      else if (e.code === 'Tab')
        this.setShellType(this.pShell === 'apfsds' ? 'he' : 'apfsds');
      else if (
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight' ||
        e.code === 'KeyV'
      )
        this.toggleScope();
      else if (e.code === 'KeyT') this.cycleThermal();
      else if (e.code === 'KeyG') this.deploySmoke();
      else if (e.code === 'KeyB') this.callArtillery();
      else if (e.code === 'KeyR') this.triggerRepair();
      else if (e.code === 'KeyC') this.triggerBoost();
      else if (
        e.code === 'KeyX' ||
        (e.code === 'KeyE' && this.pReloadTimer > 0)
      )
        this.attemptActiveReload();
      else if (e.code === 'KeyM') this.toggleMute();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    if (
      this.touchMode ||
      (!this.pointerLocked &&
        (e.target as HTMLElement)?.closest?.('button,[data-ui]'))
    )
      return;
    this.training.report('look', Math.hypot(e.movementX, e.movementY));
    const sens =
      this.options.sensitivity *
      (this.scoped ? (this.zoomLevel === 8 ? 0.00095 : 0.0017) : 0.0026);

    if (this.pointerLocked) {
      this.camYaw = wrapAngle(this.camYaw - e.movementX * sens);
      this.camPitch = clamp(
        this.camPitch - e.movementY * sens * 0.85,
        -0.52,
        0.36
      );
    } else if (this.draggingOrbit) {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.camYaw = wrapAngle(this.camYaw - dx * sens * 1.3);
      this.camPitch = clamp(this.camPitch - dy * sens * 1.1, -0.52, 0.36);
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    } else {
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.pointerX = e.clientX - rect.left;
      this.pointerY = e.clientY - rect.top;
      if (this.scoped) {
        this.camYaw = wrapAngle(this.camYaw - e.movementX * sens);
        this.camPitch = clamp(
          this.camPitch - e.movementY * sens * 0.85,
          -0.28,
          0.36
        );
      }
    }
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing' || this.touchMode) return;
    if (!this.pointerLocked && !this.scoped) {
      const p = localPoint(
        e.clientX,
        e.clientY,
        this.renderer.domElement.getBoundingClientRect(),
        false
      );
      this.pointerX = p.x;
      this.pointerY = p.y;
    }
    // Ignore clicks on UI buttons
    if ((e.target as HTMLElement)?.closest('button')) return;
    this.audio.unlock();

    if (e.button === 0) {
      if (this.pReloadTimer > 0) {
        this.attemptActiveReload();
      } else {
        this.mouseDownLeft = true;
        this.fireQueued = true;
      }
    } else if (e.button === 2) {
      this.toggleScope();
    } else if (e.button === 1) {
      e.preventDefault();
      this.draggingOrbit = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.mouseDownLeft = false;
    if (e.button === 1) this.draggingOrbit = false;
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing') return;
    e.preventDefault();
    if (e.deltaY < 0) {
      if (!this.scoped) {
        this.scoped = true;
        this.training.report('scope');
        this.zoomLevel = 3;
        this.camYaw = this.pTurretWorldYaw;
        this.camPitch = this.pGunPitch;
        this.audio.playClick(920);
      } else if (this.zoomLevel === 3) {
        this.zoomLevel = 8;
        this.audio.playClick(1080);
      }
    } else {
      if (this.scoped && this.zoomLevel === 8) {
        this.zoomLevel = 3;
        this.audio.playClick(840);
      } else if (this.scoped) {
        this.scoped = false;
        this.zoomLevel = 1;
        this.audio.playClick(620);
      }
    }
    this.emitHud();
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handlePointerLockChange = (): void => {
    const wasLocked = this.pointerLocked;
    this.pointerLocked =
      document.pointerLockElement === this.renderer.domElement;
    if (wasLocked && !this.pointerLocked && this.phase === 'playing') {
      this.togglePause();
      return;
    }
    this.emitHud();
  };

  private handleBlur = (): void => {
    this.analogForward = this.analogTurn = 0;
    this.fireQueued = false;
    this.touchStart = null;
    this.keys.clear();
    this.mouseDownLeft = false;
    this.draggingOrbit = false;
    if (this.phase === 'playing') this.togglePause();
  };

  public touchDrive(key: string, down: boolean) {
    if (this.phase !== 'playing') return;
    if (down) this.keys.add(key);
    else this.keys.delete(key);
  }
  private touchDown = (event: PointerEvent) => {
    if (event.pointerType === 'mouse' || this.phase !== 'playing') return;
    if (this.touchStart) return;
    this.touchMode = true;
    this.touchStart = {
      x: event.clientX,
      y: event.clientY,
      id: event.pointerId,
      moved: 0,
    };
    this.renderer.domElement.setPointerCapture(event.pointerId);
    this.audio.unlock();
    event.preventDefault();
  };
  private touchMove = (event: PointerEvent) => {
    const t = this.touchStart;
    if (!t || t.id !== event.pointerId) return;
    const { x: dx, y: dy } = localDelta(
      event.clientX - t.x,
      event.clientY - t.y,
      isRotatedPlay()
    );
    t.x = event.clientX;
    t.y = event.clientY;
    t.moved += Math.hypot(dx, dy);
    this.training.report('look', Math.hypot(dx, dy));
    this.camYaw -= dx * 0.003 * this.options.sensitivity;
    this.camPitch = clamp(this.camPitch - dy * 0.002, -0.52, 0.3);
  };
  private touchUp = (event: PointerEvent) => {
    const t = this.touchStart;
    if (!t || t.id !== event.pointerId) return;
    this.touchStart = null;
  };
  private bindEvents(): void {
    this.renderer.domElement.addEventListener('dblclick', this.captureMouse);
    this.renderer.domElement.addEventListener('pointerdown', this.touchDown);
    this.renderer.domElement.addEventListener('pointermove', this.touchMove);
    this.renderer.domElement.addEventListener('pointerup', this.touchUp);
    this.renderer.domElement.addEventListener('pointercancel', this.touchUp);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener(
      'pointerlockchange',
      this.handlePointerLockChange
    );
    this.renderer.domElement.addEventListener(
      'mousedown',
      this.handleMouseDown
    );
    this.renderer.domElement.addEventListener('wheel', this.handleWheel, {
      passive: false,
    });
    this.renderer.domElement.addEventListener(
      'contextmenu',
      this.handleContextMenu
    );
  }

  private captureMouse = () => {
    if (this.phase === 'playing' && !matchMedia('(pointer:coarse)').matches)
      this.requestPointerLockSafe();
  };

  public dispose(): void {
    this.disposed = true;
    this.audio.setActive(false);
    cancelAnimationFrame(this.rafId);
    this.viewportObserver?.disconnect();
    this.exitPointerLockSafe();
    this.renderer.domElement.removeEventListener('dblclick', this.captureMouse);
    this.renderer.domElement.removeEventListener('pointerdown', this.touchDown);
    this.renderer.domElement.removeEventListener('pointermove', this.touchMove);
    this.renderer.domElement.removeEventListener('pointerup', this.touchUp);
    this.renderer.domElement.removeEventListener('pointercancel', this.touchUp);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener(
      'pointerlockchange',
      this.handlePointerLockChange
    );
    this.renderer.domElement.removeEventListener(
      'mousedown',
      this.handleMouseDown
    );
    this.renderer.domElement.removeEventListener('wheel', this.handleWheel);
    this.renderer.domElement.removeEventListener(
      'contextmenu',
      this.handleContextMenu
    );
    this.clearMissionScene();
    this.audio.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
