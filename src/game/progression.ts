import type {
  CampaignProgress,
  DifficultyTier,
  LifetimeStats,
  LiveryChoice,
  MissionCompletionRecord,
  MissionStats,
  UpgradeKey,
  UpgradeLevels,
} from './types';

export const STORAGE_KEY = 'ironfront_campaign_v1';

export const DEFAULT_UPGRADES: UpgradeLevels = {
  cannon: 0,
  loader: 0,
  armor: 0,
  turbine: 0,
  optics: 0,
  support: 0,
};

export const DEFAULT_STATS: LifetimeStats = {
  totalKills: 0,
  armorKills: 0,
  structureKills: 0,
  flankHits: 0,
  ammoRacks: 0,
  perfectReloads: 0,
  ricochetsBlocked: 0,
  longRangeKills: 0,
  closeRangeKills: 0,
  scopedKills: 0,
  salvageCollected: 0,
  bestStreak: 0,
  contractsCompleted: 0,
  hardcoreClears: 0,
  aceClears: 0,
  missionsPlayed: 0,
  chainDepotsDestroyed: 0,
};

export function createDefaultProgress(): CampaignProgress {
  return {
    completed: {},
    xp: 0,
    bonds: 0,
    upgrades: { ...DEFAULT_UPGRADES },
    livery: 'auto',
    achievements: [],
    stats: { ...DEFAULT_STATS },
  };
}

export function loadProgress(): CampaignProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProgress();
    const parsed = JSON.parse(raw) as Partial<CampaignProgress>;
    const completed: Record<number, MissionCompletionRecord> =
      parsed.completed && typeof parsed.completed === 'object'
        ? parsed.completed
        : {};
    return {
      completed,
      xp:
        typeof parsed.xp === 'number' && Number.isFinite(parsed.xp)
          ? parsed.xp
          : 0,
      bonds:
        typeof parsed.bonds === 'number' && Number.isFinite(parsed.bonds)
          ? parsed.bonds
          : 0,
      upgrades: {
        cannon: clampTier(parsed.upgrades?.cannon),
        loader: clampTier(parsed.upgrades?.loader),
        armor: clampTier(parsed.upgrades?.armor),
        turbine: clampTier(parsed.upgrades?.turbine),
        optics: clampTier(parsed.upgrades?.optics),
        support: clampTier(parsed.upgrades?.support),
      },
      livery: isValidLivery(parsed.livery) ? parsed.livery : 'auto',
      achievements: Array.isArray(parsed.achievements)
        ? parsed.achievements.filter((a): a is string => typeof a === 'string')
        : [],
      stats: { ...DEFAULT_STATS, ...(parsed.stats ?? {}) },
    };
  } catch {
    return createDefaultProgress();
  }
}

export function saveProgress(progress: CampaignProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // ignore storage limits / private browsing
  }
}

function clampTier(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(3, Math.floor(v)));
}

const VALID_LIVERIES: LiveryChoice[] = [
  'auto',
  'desert_carc',
  'nato_woodland',
  'urban_slate',
  'winter_alpine',
  'opfor_elite',
];

function isValidLivery(v: unknown): v is LiveryChoice {
  return typeof v === 'string' && VALID_LIVERIES.includes(v as LiveryChoice);
}

// === COMMANDER RANKS ===
export interface CommanderRank {
  level: number;
  abbr: string;
  title: string;
  minXp: number;
}

export const COMMANDER_RANKS: CommanderRank[] = [
  { level: 1, abbr: 'CPL', title: 'Corporal', minXp: 0 },
  { level: 2, abbr: 'SGT', title: 'Sergeant', minXp: 550 },
  { level: 3, abbr: 'SSG', title: 'Staff Sergeant', minXp: 1300 },
  { level: 4, abbr: 'SFC', title: 'Platoon Sergeant', minXp: 2300 },
  { level: 5, abbr: '2LT', title: 'Second Lieutenant', minXp: 3600 },
  { level: 6, abbr: '1LT', title: 'First Lieutenant', minXp: 5200 },
  { level: 7, abbr: 'CPT', title: 'Armor Captain', minXp: 7200 },
  { level: 8, abbr: 'MAJ', title: 'Battalion Major', minXp: 9600 },
  { level: 9, abbr: 'COL', title: 'Regiment Colonel', minXp: 12600 },
  { level: 10, abbr: 'GEN', title: 'Iron Marshal', minXp: 16500 },
];

export function getRankInfo(xp: number) {
  let current = COMMANDER_RANKS[0];
  let next: CommanderRank | null = COMMANDER_RANKS[1];
  for (let i = 0; i < COMMANDER_RANKS.length; i++) {
    if (xp >= COMMANDER_RANKS[i].minXp) {
      current = COMMANDER_RANKS[i];
      next = COMMANDER_RANKS[i + 1] ?? null;
    }
  }
  const span = next ? next.minXp - current.minXp : 1;
  const into = next ? xp - current.minXp : span;
  return {
    current,
    next,
    pct: Math.max(0, Math.min(1, into / span)),
    xpToNext: next ? Math.max(0, next.minXp - xp) : 0,
  };
}

// === ARMORY UPGRADE CATALOG ===
export interface UpgradeSpec {
  key: UpgradeKey;
  name: string;
  subtitle: string;
  costs: [number, number, number];
  tierLabels: [string, string, string];
  effectSummary: (tier: number) => string;
}

export const UPGRADE_CATALOG: UpgradeSpec[] = [
  {
    key: 'cannon',
    name: '120mm L/55 Rifling',
    subtitle: 'Higher muzzle velocity & tungsten sabot penetration',
    costs: [160, 340, 580],
    tierLabels: ['+12% DMG / PEN', '+24% DMG / PEN', '+38% DMG / PEN'],
    effectSummary: (t) => `+${[0, 12, 24, 38][t]}% damage & armor pen`,
  },
  {
    key: 'loader',
    name: 'Assisted Breech Loader',
    subtitle: 'Shorter reload cycles & wider active-reload sweet spot',
    costs: [150, 320, 540],
    tierLabels: ['-10% RELOAD', '-19% RELOAD', '-27% RELOAD'],
    effectSummary: (t) => `-${[0, 10, 19, 27][t]}% reload time`,
  },
  {
    key: 'armor',
    name: 'Chobham ERA Matrix',
    subtitle: 'Reinforced depleted-uranium mesh & side skirt plates',
    costs: [150, 320, 560],
    tierLabels: ['+15% HULL', '+32% HULL', '+50% HULL'],
    effectSummary: (t) => `+${[0, 15, 32, 50][t]}% armor integrity`,
  },
  {
    key: 'turbine',
    name: 'AGT-1500 Gas Turbine',
    subtitle: 'Faster speed, pivot turning & quicker Turbine Surge',
    costs: [140, 290, 500],
    tierLabels: ['+10% MOBILITY', '+20% MOBILITY', '+30% MOBILITY'],
    effectSummary: (t) => `+${[0, 10, 20, 30][t]}% speed & surge rate`,
  },
  {
    key: 'optics',
    name: 'Hunter-Killer FCS',
    subtitle: 'Brisk turret slew, extra shells & higher ammo-rack rate',
    costs: [140, 280, 490],
    tierLabels: [
      '+14% SLEW / +6 AP',
      '+28% SLEW / +12 AP',
      '+42% SLEW / CRIT+',
    ],
    effectSummary: (t) => `+${[0, 14, 28, 42][t]}% turret slew & ammo`,
  },
  {
    key: 'support',
    name: 'Crew Survival Kit',
    subtitle: 'Additional smoke salvos, repair kits & stronger welds',
    costs: [130, 270, 470],
    tierLabels: [
      '+1 SMOKE / +8% FIX',
      '+1 REPAIR / +14% FIX',
      '+2 BOTH / +22% FIX',
    ],
    effectSummary: (t) =>
      t === 0
        ? 'Standard 3 smoke / 2 repair'
        : t === 1
          ? '4 smoke · 2 repair (+46%)'
          : t === 2
            ? '4 smoke · 3 repair (+52%)'
            : '5 smoke · 4 repair (+60%)',
  },
];

export function getPlayerBonuses(u: UpgradeLevels) {
  return {
    damageMul: [1, 1.12, 1.24, 1.38][u.cannon],
    penMul: [1, 1.1, 1.22, 1.34][u.cannon],
    reloadMul: [1, 0.9, 0.81, 0.73][u.loader],
    activeZoneHalf: [0.095, 0.115, 0.135, 0.16][u.loader],
    hpMul: [1, 1.15, 1.32, 1.5][u.armor],
    speedMul: [1, 1.1, 1.2, 1.3][u.turbine],
    boostCooldown: [14, 12, 10.2, 8.5][u.turbine],
    turretMul: [1, 1.14, 1.28, 1.42][u.optics],
    extraAp: [0, 6, 12, 18][u.optics],
    extraHe: [0, 4, 8, 14][u.optics],
    ammoRackBonus: [0, 0.08, 0.16, 0.26][u.optics],
    extraSmoke: [0, 1, 1, 2][u.support],
    extraRepair: [0, 0, 1, 2][u.support],
    repairHealPct: [0.38, 0.46, 0.52, 0.6][u.support],
  };
}

export function canAffordAnyUpgrade(progress: CampaignProgress): boolean {
  return UPGRADE_CATALOG.some((spec) => {
    const lvl = progress.upgrades[spec.key];
    return lvl < 3 && progress.bonds >= spec.costs[lvl];
  });
}

// === DIFFICULTY TIERS ===
export interface DifficultyTierSpec {
  id: DifficultyTier;
  label: string;
  shortLabel: string;
  rewardMul: number;
  rewardTag: string;
  enemyHpMul: number;
  enemyDmgMul: number;
  enemyAccAdd: number;
  enemyReloadMul: number;
  spotRangeLimit: number;
  maxAttackers: number;
  summary: string;
}

export const DIFFICULTY_TIERS: DifficultyTierSpec[] = [
  {
    id: 'standard',
    label: 'Standard',
    shortLabel: 'STD',
    rewardMul: 1.0,
    rewardTag: '1.0× BONDS',
    enemyHpMul: 1.0,
    enemyDmgMul: 1.0,
    enemyAccAdd: 0,
    enemyReloadMul: 1.0,
    spotRangeLimit: 240,
    maxAttackers: 2,
    summary: 'Full crew telemetry and tactical battlefield pacing.',
  },
  {
    id: 'hardcore',
    label: 'Hardcore',
    shortLabel: 'HARD',
    rewardMul: 1.45,
    rewardTag: '1.45× BONDS',
    enemyHpMul: 1.18,
    enemyDmgMul: 1.28,
    enemyAccAdd: 0.1,
    enemyReloadMul: 0.86,
    spotRangeLimit: 130,
    maxAttackers: 2,
    summary: 'Harder-hitting armor, sharper enemy gunners, tighter spotting.',
  },
  {
    id: 'ace',
    label: 'Ace Ironman',
    shortLabel: 'ACE',
    rewardMul: 1.9,
    rewardTag: '1.9× BONDS',
    enemyHpMul: 1.32,
    enemyDmgMul: 1.52,
    enemyAccAdd: 0.18,
    enemyReloadMul: 0.76,
    spotRangeLimit: 95,
    maxAttackers: 3,
    summary:
      'Lethal armored duel. Flank, angle armor, and time every breech snap.',
  },
];

export function getDifficultySpec(tier: DifficultyTier): DifficultyTierSpec {
  return DIFFICULTY_TIERS.find((d) => d.id === tier) ?? DIFFICULTY_TIERS[0];
}

// === CAMO LIVERIES ===
export interface LiverySpec {
  id: LiveryChoice;
  name: string;
  swatch: [string, string, string];
  unlockText: string;
  isUnlocked: (p: CampaignProgress) => boolean;
}

export const LIVERIES: LiverySpec[] = [
  {
    id: 'auto',
    name: 'Theater Match',
    swatch: ['#9f8b67', '#49533b', '#4b5154'],
    unlockText: 'Default',
    isUnlocked: () => true,
  },
  {
    id: 'desert_carc',
    name: 'Sand Viper',
    swatch: ['#b09d79', '#8c7755', '#6b5a40'],
    unlockText: 'Default',
    isUnlocked: () => true,
  },
  {
    id: 'nato_woodland',
    name: 'Fulda Forest',
    swatch: ['#49533b', '#4d3c2e', '#262825'],
    unlockText: 'Clear 1 operation',
    isUnlocked: (p) => Object.keys(p.completed).length >= 1,
  },
  {
    id: 'urban_slate',
    name: 'Kestrel Phantom',
    swatch: ['#5a6166', '#33383b', '#202427'],
    unlockText: 'Clear Kestrel Metro',
    isUnlocked: (p) => Boolean(p.completed[3]),
  },
  {
    id: 'winter_alpine',
    name: 'Glacier Ghost',
    swatch: ['#dce3e8', '#8d98a1', '#3f4746'],
    unlockText: 'Unlock 6 medals',
    isUnlocked: (p) => p.achievements.length >= 6,
  },
  {
    id: 'opfor_elite',
    name: 'Kraken Obsidian',
    swatch: ['#2c3034', '#1a1d20', '#7c2b22'],
    unlockText: 'Finish Black Sun',
    isUnlocked: (p) => Boolean(p.completed[6]),
  },
];

// === 16 ACHIEVEMENTS & SERVICE MEDALS ===
export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  category: 'combat' | 'mastery' | 'campaign' | 'engineering';
  tier: 'bronze' | 'silver' | 'gold' | 'obsidian';
  rewardBonds: number;
  target: number;
  getProgress: (p: CampaignProgress, run?: MissionStats) => number;
}

const completedCount = (p: CampaignProgress) => Object.keys(p.completed).length;
const sRankCount = (p: CampaignProgress) =>
  Object.values(p.completed).filter((c) => c.rank === 'S').length;
const totalUpgradeTiers = (p: CampaignProgress) =>
  Object.values(p.upgrades).reduce((a, b) => a + b, 0);

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_blood',
    title: 'First Blood',
    description: 'Destroy your first hostile vehicle or installation.',
    category: 'combat',
    tier: 'bronze',
    rewardBonds: 75,
    target: 1,
    getProgress: (p) => p.stats.totalKills,
  },
  {
    id: 'canyon_breaker',
    title: 'Highway 9 Breaker',
    description: 'Complete Operation Red Canyon in the desert.',
    category: 'campaign',
    tier: 'bronze',
    rewardBonds: 100,
    target: 1,
    getProgress: (p) => (p.completed[1] ? 1 : 0),
  },
  {
    id: 'clockwork',
    title: 'Hot Breech',
    description: 'Hit a Perfect Active Reload to overcharge a 120mm round.',
    category: 'mastery',
    tier: 'bronze',
    rewardBonds: 90,
    target: 1,
    getProgress: (p) => p.stats.perfectReloads,
  },
  {
    id: 'flank_hunter',
    title: 'Predator Angle',
    description: 'Score 8 side or rear flanking penetrations.',
    category: 'mastery',
    tier: 'bronze',
    rewardBonds: 120,
    target: 8,
    getProgress: (p) => p.stats.flankHits,
  },
  {
    id: 'cook_off',
    title: 'Turret Tosser',
    description: 'Trigger a catastrophic Ammo-Rack Detonation.',
    category: 'combat',
    tier: 'silver',
    rewardBonds: 140,
    target: 1,
    getProgress: (p) => p.stats.ammoRacks,
  },
  {
    id: 'urban_wolf',
    title: 'Rubble & Steel',
    description: 'Secure the shattered avenues of Kestrel Metro (M-03).',
    category: 'campaign',
    tier: 'silver',
    rewardBonds: 160,
    target: 1,
    getProgress: (p) => (p.completed[3] ? 1 : 0),
  },
  {
    id: 'triple_streak',
    title: 'Shock & Awe',
    description: 'Chain a ×3 Iron Streak without breaking momentum.',
    category: 'combat',
    tier: 'silver',
    rewardBonds: 150,
    target: 3,
    getProgress: (p) => p.stats.bestStreak,
  },
  {
    id: 'deadeye',
    title: 'Over-the-Horizon',
    description: 'Destroy a hostile target from beyond 145 meters.',
    category: 'mastery',
    tier: 'silver',
    rewardBonds: 150,
    target: 1,
    getProgress: (p) => p.stats.longRangeKills,
  },
  {
    id: 'iron_wall',
    title: 'Glacis Deflector',
    description: 'Ricochet 3 enemy cannon shells off your frontal armor.',
    category: 'mastery',
    tier: 'silver',
    rewardBonds: 140,
    target: 3,
    getProgress: (p) => p.stats.ricochetsBlocked,
  },
  {
    id: 'scavenger',
    title: 'Battlefield Salvager',
    description: 'Recover 5 supply salvage crates dropped in combat.',
    category: 'combat',
    tier: 'bronze',
    rewardBonds: 110,
    target: 5,
    getProgress: (p) => p.stats.salvageCollected,
  },
  {
    id: 'master_gunner',
    title: 'Rhythm of Steel',
    description: 'Land 12 Perfect Active Reloads across your career.',
    category: 'mastery',
    tier: 'gold',
    rewardBonds: 220,
    target: 12,
    getProgress: (p) => p.stats.perfectReloads,
  },
  {
    id: 'armor_reaper',
    title: 'Tank Ace',
    description: 'Destroy 30 enemy armored vehicles total.',
    category: 'combat',
    tier: 'gold',
    rewardBonds: 260,
    target: 30,
    getProgress: (p) => p.stats.armorKills,
  },
  {
    id: 'untouchable',
    title: 'Scratchless Steel',
    description: 'Win any operation with at least 85% hull integrity.',
    category: 'mastery',
    tier: 'gold',
    rewardBonds: 240,
    target: 1,
    getProgress: (p, run) =>
      p.achievements.includes('untouchable') ||
      (run && run.hpRemainingPct >= 85)
        ? 1
        : 0,
  },
  {
    id: 'field_mechanic',
    title: 'Overhauled Spearhead',
    description: 'Install 6 tank upgrades inside the Armory.',
    category: 'engineering',
    tier: 'gold',
    rewardBonds: 250,
    target: 6,
    getProgress: (p) => totalUpgradeTiers(p),
  },
  {
    id: 'kraken_slayer',
    title: 'Fall of Black Sun',
    description: 'Complete all 6 operations and defeat Col. Varga.',
    category: 'campaign',
    tier: 'obsidian',
    rewardBonds: 450,
    target: 6,
    getProgress: (p) => completedCount(p),
  },
  {
    id: 'iron_marshal',
    title: 'Iron Legend',
    description: 'Earn 3 S-Ranks or clear an operation on Ace Ironman.',
    category: 'campaign',
    tier: 'obsidian',
    rewardBonds: 500,
    target: 1,
    getProgress: (p) => (sRankCount(p) >= 3 || p.stats.aceClears >= 1 ? 1 : 0),
  },
];

export function evaluateNewAchievements(
  progress: CampaignProgress,
  run?: MissionStats
): AchievementDef[] {
  const unlocked = new Set(progress.achievements);
  const newly: AchievementDef[] = [];
  for (const def of ACHIEVEMENTS) {
    if (unlocked.has(def.id)) continue;
    if (def.getProgress(progress, run) >= def.target) {
      newly.push(def);
    }
  }
  return newly;
}

const RANK_ORDER: Record<'S' | 'A' | 'B' | 'C', number> = {
  S: 4,
  A: 3,
  B: 2,
  C: 1,
};

const TIER_ORDER: Record<DifficultyTier, number> = {
  standard: 1,
  hardcore: 2,
  ace: 3,
};

export function applyMissionOutcome(
  prev: CampaignProgress,
  run: MissionStats,
  victory: boolean
): { next: CampaignProgress; unlocked: AchievementDef[] } {
  const stats: LifetimeStats = {
    totalKills:
      prev.stats.totalKills +
      run.killsArmor +
      (run.killsLight ?? 0) +
      run.killsStructures,
    armorKills: prev.stats.armorKills + run.killsArmor,
    structureKills: prev.stats.structureKills + run.killsStructures,
    flankHits: prev.stats.flankHits + run.flankHits,
    ammoRacks: prev.stats.ammoRacks + run.ammoRacks,
    perfectReloads: prev.stats.perfectReloads + run.perfectReloads,
    ricochetsBlocked: prev.stats.ricochetsBlocked + run.ricochetsBlocked,
    longRangeKills: prev.stats.longRangeKills + run.longKills,
    closeRangeKills: prev.stats.closeRangeKills + run.closeKills,
    scopedKills: prev.stats.scopedKills + run.scopedKills,
    salvageCollected: prev.stats.salvageCollected + run.salvageCollected,
    bestStreak: Math.max(prev.stats.bestStreak, run.maxStreak),
    contractsCompleted:
      prev.stats.contractsCompleted + (victory && run.contractComplete ? 1 : 0),
    hardcoreClears:
      prev.stats.hardcoreClears +
      (victory &&
      (run.difficultyTier === 'hardcore' || run.difficultyTier === 'ace')
        ? 1
        : 0),
    aceClears:
      prev.stats.aceClears + (victory && run.difficultyTier === 'ace' ? 1 : 0),
    missionsPlayed: prev.stats.missionsPlayed + 1,
    chainDepotsDestroyed: prev.stats.chainDepotsDestroyed + run.depotsDestroyed,
  };

  const completed = { ...prev.completed };
  if (victory && !run.generated) {
    const cur = completed[run.missionId];
    completed[run.missionId] = {
      rank:
        !cur || RANK_ORDER[run.rank] > RANK_ORDER[cur.rank]
          ? run.rank
          : cur.rank,
      score: Math.max(cur?.score ?? 0, run.score),
      bestTime: cur ? Math.min(cur.bestTime, run.elapsedSec) : run.elapsedSec,
      contractDone: Boolean(cur?.contractDone || run.contractComplete),
      highestTier:
        !cur?.highestTier ||
        TIER_ORDER[run.difficultyTier] > TIER_ORDER[cur.highestTier]
          ? run.difficultyTier
          : cur.highestTier,
    };
  }

  const candidate: CampaignProgress = {
    ...prev,
    completed,
    stats,
    xp: prev.xp + run.xpEarned,
    bonds: prev.bonds + run.bondsEarned,
  };

  const unlocked = evaluateNewAchievements(
    candidate,
    victory ? run : undefined
  );
  const extraBonds = unlocked.reduce((sum, a) => sum + a.rewardBonds, 0);
  const alreadyAwardedIds = new Set(run.newAchievements);
  // Only add extra bonds for achievements unlocked right at victory/debrief that weren't already tallied into run.bondsEarned
  const deltaBonds = unlocked
    .filter((a) => !alreadyAwardedIds.has(a.id))
    .reduce((sum, a) => sum + a.rewardBonds, 0);

  const next: CampaignProgress = {
    ...candidate,
    bonds:
      candidate.bonds +
      (deltaBonds > 0
        ? deltaBonds
        : extraBonds > 0 && alreadyAwardedIds.size === 0
          ? extraBonds
          : 0),
    achievements: [...prev.achievements, ...unlocked.map((a) => a.id)],
  };

  return { next, unlocked };
}
