export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';

export type BiomeType =
  | 'desert'
  | 'woodland'
  | 'city'
  | 'steppe'
  | 'alpine'
  | 'citadel';

export type DifficultyTier = 'standard' | 'hardcore' | 'ace';

export type UpgradeKey =
  | 'cannon'
  | 'loader'
  | 'armor'
  | 'turbine'
  | 'optics'
  | 'support';

export type UpgradeLevels = Record<UpgradeKey, number>;

export type CamoType =
  | 'desert_carc'
  | 'nato_woodland'
  | 'winter_alpine'
  | 'urban_slate'
  | 'opfor_desert'
  | 'opfor_tritone'
  | 'opfor_winter'
  | 'opfor_elite';

export type LiveryChoice = 'auto' | CamoType;

export type ShellType = 'apfsds' | 'he';

export type ThermalMode = 'off' | 'white' | 'green';

export type EnemyUnitKind =
  | 'ifv'
  | 'mbt'
  | 'heavy'
  | 'bunker'
  | 'radar'
  | 'depot'
  | 'sentry'
  | 'scout'
  | 'command';

export interface EnemySpawnSpec {
  id: string;
  kind: EnemyUnitKind;
  x: number;
  z: number;
  yaw: number;
  patrol?: Array<[number, number]>;
  wave?: number;
  runner?: Array<[number, number]>;
  label?: string;
  behavior?: 'standard' | 'charger' | 'sniper';
  spawnAfter?: number;
}

export interface ObjectiveZone {
  x: number;
  z: number;
  radius: number;
  label: string;
}
export type ObjectiveRule =
  | 'clear'
  | 'demolish'
  | 'reach'
  | 'hold'
  | 'survive'
  | 'intercept'
  | 'escort';
export type OperationKind =
  | 'recon'
  | 'escort'
  | 'raid'
  | 'signal'
  | 'bridge'
  | 'recovery'
  | 'hunt'
  | 'defense'
  | 'finale';
export interface OperationStage {
  rule: ObjectiveRule;
  title: string;
  instruction: string;
  zone?: ObjectiveZone;
  seconds?: number;
  timeLimit?: number;
  barrageEvery?: number;
  pressure?: number;
  route?: Array<[number, number]>;
}
export interface OperationPlan {
  kind: OperationKind;
  stages: OperationStage[];
  regroup: number;
  volleyGap: number;
  bridge?: ObjectiveZone;
}
export interface GeneratedOperation {
  key: string;
  number: number;
  venue: string;
  tempo: 'Measured' | 'Standard' | 'Intense';
  art: string;
  thumb: string;
}
export interface ObjectiveSnapshot {
  step: number;
  total: number;
  title: string;
  instruction: string;
  rule: ObjectiveRule;
  state: 'active' | 'regroup' | 'complete' | 'failed';
  remaining: number;
  contacts: number;
  pending: number;
  progress: number;
  distance: number | null;
  timeLimit: number | null;
  timeLeft: number | null;
  marker: { x: number; y: number; visible: boolean; bearing: number } | null;
}

export interface StructureSpawnSpec {
  kind:
    | 'ruin_house'
    | 'warehouse'
    | 'compound'
    | 'silo'
    | 'container'
    | 'pylon'
    | 'barrier_line'
    | 'hedgehogs'
    | 'sandbags'
    | 'dragons_teeth'
    | 'wreck'
    | 'crate_cluster'
    | 'barrel_cluster'
    | 'apartment_tall'
    | 'apartment_ruin'
    | 'monument'
    | 'burned_car'
    | 'streetlamp'
    | 'rubble_pile'
    | 'smokestack'
    | 'cooling_tower';
  x: number;
  z: number;
  yaw: number;
  scale?: number;
  color?: string;
}

export interface MissionContract {
  id: string;
  title: string;
  description: string;
  kind:
    | 'speed_clear'
    | 'flank_hits'
    | 'close_kills'
    | 'perfect_reloads'
    | 'scoped_kills'
    | 'hull_integrity';
  target: number;
  rewardBonds: number;
}

export interface MissionConfig {
  operation?: OperationPlan;
  generated?: GeneratedOperation;
  theaterId?: number;
  site?: 'salt' | 'harbor';
  id: number;
  code: string;
  name: string;
  location: string;
  timeOfDay: string;
  biome: BiomeType;
  difficultyLabel: string;
  difficultyLevel: 1 | 2 | 3 | 4 | 5;
  objectiveSummary: string;
  playerCamo: CamoType;
  enemyCamo: CamoType;
  seed: number;
  worldSize: number; // total square width/depth in meters
  playerSpawn: { x: number; z: number; yaw: number };
  sunDirection: [number, number, number];
  sunColor: string;
  sunIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  fogColor: string;
  fogDensity: number;
  skyTopColor: string;
  skyHorizonColor: string;
  skyGroundColor: string;
  cloudColor: string;
  exposure: number;
  roadPoints: Array<[number, number]>;
  crossRoads?: Array<Array<[number, number]>>;
  aiAccuracy: number; // 0..1 (higher = tighter dispersion)
  aiReloadMul: number; // lower = faster firing
  aiDetectRange: number;
  aiAggression: number; // 0..1
  parTimeSec: number;
  playerArmorBonus: number;
  enemies: EnemySpawnSpec[];
  structures: StructureSpawnSpec[];
  treeCount: number;
  rockCount: number;
  bushCount: number;
  reinforcementThreshold?: number; // fraction of initial wave destroyed to trigger wave 1
  contract: MissionContract;
}

export interface RadioMessage {
  id: number;
  speaker: string;
  role: string;
  callsign: string;
  text: string;
  tone: 'commander' | 'gunner' | 'driver' | 'command' | 'enemy';
  expiresAt: number;
}

export interface AchievementToast {
  id: string;
  title: string;
  rewardBonds: number;
  tier: 'bronze' | 'silver' | 'gold' | 'obsidian';
}

export interface TargetMarker {
  id: string;
  label: string;
  kind: EnemyUnitKind;
  x: number; // screen px
  y: number; // screen px
  dist: number;
  hpRatio: number;
  isPrimary: boolean;
  isBoss: boolean;
  inView: boolean;
  bearingDiff: number; // radians relative to camera look direction (-pi..pi)
  spotted: boolean;
}

export interface HitFeedback {
  id: number;
  type:
    | 'pen'
    | 'crit'
    | 'ammo_rack'
    | 'ricochet'
    | 'kill'
    | 'splash'
    | 'mg'
    | 'overcharge'
    | 'salvage';
  text: string;
  detail?: string;
  timestamp: number;
}

export interface DamageIndicator {
  id: number;
  angle: number; // radians relative to camera forward
  timestamp: number;
  strength: number;
}

export interface LifetimeStats {
  totalKills: number;
  armorKills: number;
  structureKills: number;
  flankHits: number;
  ammoRacks: number;
  perfectReloads: number;
  ricochetsBlocked: number;
  longRangeKills: number;
  closeRangeKills: number;
  scopedKills: number;
  salvageCollected: number;
  bestStreak: number;
  contractsCompleted: number;
  hardcoreClears: number;
  aceClears: number;
  missionsPlayed: number;
  chainDepotsDestroyed: number;
}

export interface MissionCompletionRecord {
  rank: 'S' | 'A' | 'B' | 'C';
  score: number;
  bestTime: number;
  contractDone?: boolean;
  highestTier?: DifficultyTier;
}

export interface CampaignProgress {
  completed: Record<number, MissionCompletionRecord>;
  xp: number;
  bonds: number;
  upgrades: UpgradeLevels;
  livery: LiveryChoice;
  achievements: string[];
  stats: LifetimeStats;
}

export interface MissionLoadout {
  upgrades: UpgradeLevels;
  livery: LiveryChoice;
  difficultyTier: DifficultyTier;
  unlockedAchievements: string[];
  lifetimeStats: LifetimeStats;
}

export interface MissionStats {
  generated?: GeneratedOperation;
  failureReason?: string;
  missionId: number;
  missionName: string;
  difficultyTier: DifficultyTier;
  elapsedSec: number;
  shotsFired: number;
  shotsHit: number;
  penetrations: number;
  ricochets: number;
  flankHits: number;
  ammoRacks: number;
  perfectReloads: number;
  scopedKills: number;
  closeKills: number;
  longKills: number;
  ricochetsBlocked: number;
  salvageCollected: number;
  depotsDestroyed: number;
  maxStreak: number;
  killsArmor: number;
  killsLight?: number;
  killsStructures: number;
  damageTaken: number;
  hpRemainingPct: number;
  score: number;
  xpEarned: number;
  bondsEarned: number;
  baseBonds: number;
  streakBonds: number;
  salvageBonds: number;
  contractBonus: number;
  medalBonus: number;
  contractTitle: string;
  contractComplete: boolean;
  rank: 'S' | 'A' | 'B' | 'C';
  sRankHints: string[];
  newAchievements: string[];
  usedRepair: boolean;
  usedSmoke: boolean;
  usedBoost: boolean;
}

export type ReloadState = 'ready' | 'loading' | 'jammed' | 'overcharged';

export interface HudSnapshot {
  objective: ObjectiveSnapshot;
  threatCue: { x: number; y: number; visible: boolean } | null;
  trainingStep: number | null;
  aimObstructed: boolean;
  fieldService: { progress: number; used: boolean } | null;
  phase: GamePhase;
  missionId: number;
  missionCode: string;
  missionName: string;
  difficultyLevel: number;
  difficultyTier: DifficultyTier;
  hp: number;
  maxHp: number;
  speedKmh: number;
  gear: 'F' | 'N' | 'R';
  hullYaw: number;
  turretYaw: number; // world yaw
  cameraYaw: number;
  gunPitchDeg: number;
  reloadProgress: number; // 0..1 (1 = ready)
  reloadRemaining: number;
  reloadState: ReloadState;
  reloadZoneStart: number;
  reloadZoneEnd: number;
  activeReloadAvailable: boolean;
  overcharged: boolean;
  shellType: ShellType;
  ammoAp: number;
  ammoHe: number;
  mgHeat: number; // 0..1
  smokeCharges: number;
  smokeCooldown: number;
  repairCharges: number;
  repairProgress: number; // 0 = not repairing, 0..1 = active
  boostActive: boolean;
  boostActivePct: number; // 0..1
  boostCooldownSec: number;
  boostReady: boolean;
  artilleryCharges: number;
  artilleryCooldownSec: number;
  artilleryReady: boolean;
  barrageIn: number | null;
  bossPhase: number;
  scoped: boolean;
  zoomLevel: 1 | 3 | 8;
  thermal: ThermalMode;
  pointerLocked: boolean;
  // Screen-space coordinates for dual-reticle
  aimX: number;
  aimY: number;
  boreX: number;
  boreY: number;
  boreAligned: boolean;
  rangeMeters: number;
  aimTargetName: string | null;
  aimPenChance: 'high' | 'medium' | 'low' | 'none';
  // Objectives & Challenge
  armorAlive: number;
  armorTotal: number;
  structAlive: number;
  structTotal: number;
  reinforcementIncoming: boolean;
  reinforcementBanner: string | null;
  contractTitle: string;
  contractDescription: string;
  contractProgress: number;
  contractTarget: number;
  contractDone: boolean;
  // Momentum, Boss & Telemetry
  streak: number;
  streakPct: number; // 0..1 remaining decay window
  multiplier: number;
  scoreLive: number;
  bondsLive: number;
  bossLabel: string | null;
  bossHpRatio: number;
  incomingWarning: boolean;
  salvageCount: number;
  // Comms, Medals & Feed
  radio: RadioMessage | null;
  achievementToast: AchievementToast | null;
  markers: TargetMarker[];
  hitFeedback: HitFeedback | null;
  killFeed: Array<{
    id: number;
    text: string;
    isBoss?: boolean;
    isGold?: boolean;
  }>;
  damageArcs: DamageIndicator[];
  elapsedSec: number;
  muted: boolean;
  inSmoke: boolean;
  trackDamaged: boolean;
  lowHp: boolean;
  stats: MissionStats | null;
  briefingAlpha: number;
}
