import { MISSIONS, getMissionArt } from './missions';
import type {
  CampaignProgress,
  EnemySpawnSpec,
  EnemyUnitKind,
  MissionConfig,
  MissionStats,
  ObjectiveZone,
  OperationKind,
  OperationStage,
  StructureSpawnSpec,
} from './types';

export const OPERATION_LABELS: Record<OperationKind, string> = {
  recon: 'Recon sweep',
  escort: 'Convoy escort',
  raid: 'Base assault',
  signal: 'Signal hold',
  bridge: 'Bridge defense',
  recovery: 'Field recovery',
  hunt: 'Hunter-killer',
  defense: 'Defense line',
  finale: 'Command shutdown',
};

const zone = (
  x: number,
  z: number,
  label: string,
  radius = 11
): ObjectiveZone => ({ x, z, label, radius });
const unit = (
  kind: EnemyUnitKind,
  x: number,
  z: number,
  label?: string
): EnemySpawnSpec => ({
  id: '',
  kind,
  x,
  z,
  yaw: Math.PI,
  label:
    label ??
    {
      sentry: 'GROUND SENTRY',
      scout: 'SCOUT ROVER',
      command: 'COMMAND POST',
      radar: 'SIGNAL RELAY',
      depot: 'SUPPLY DEPOT',
      ifv: 'ARMORED CARRIER',
      mbt: 'GUARD ARMOR',
      heavy: 'HEAVY ARMOR',
      bunker: 'GUARD TURRET',
    }[kind],
});
const runner = (
  kind: EnemyUnitKind,
  x: number,
  z: number,
  gate: ObjectiveZone
): EnemySpawnSpec => ({
  ...unit(kind, x, z, 'BREACH RUNNER'),
  runner: [
    [x, z],
    [gate.x + x * 0.14, (z + gate.z) * 0.5],
    [gate.x + x * 0.2, gate.z + 2],
  ],
});
const delayed = (
  after: number,
  spec: EnemySpawnSpec
): EnemySpawnSpec => ({ ...spec, spawnAfter: after });
const charger = (
  kind: EnemyUnitKind,
  x: number,
  z: number,
  label?: string
): EnemySpawnSpec => ({ ...unit(kind, x, z, label), behavior: 'charger' });
const sniper = (
  kind: EnemyUnitKind,
  x: number,
  z: number,
  label?: string
): EnemySpawnSpec => ({ ...unit(kind, x, z, label), behavior: 'sniper' });
type Stage = OperationStage & { units?: EnemySpawnSpec[] };
function operation(
  m: MissionConfig,
  kind: OperationKind,
  summary: string,
  stages: Stage[],
  regroup = 7,
  volleyGap = 3.3,
  bridge?: ObjectiveZone
): MissionConfig {
  return {
    ...m,
    objectiveSummary: summary,
    enemies: stages.flatMap((stage, wave) =>
      (stage.units ?? []).map((e, i) => ({
        ...e,
        id: `${m.code}-${wave}-${i}`,
        wave,
      }))
    ),
    operation: {
      kind,
      regroup,
      volleyGap,
      bridge,
      stages: stages.map(({ units: _units, ...stage }) => stage),
    },
  };
}

const story: MissionConfig[] = [
  operation(
    MISSIONS[0],
    'hunt',
    'Ambush the lead armored column, run the artillery gauntlet, crack the fuel depot, then destroy the Canyon Warden.',
    [
      {
        rule: 'clear',
        title: 'Spring the ambush',
        instruction:
          'The lead column is strung out along Highway 9. Kill all three vehicles before the survivors scatter.',
        timeLimit: 45,
        units: [
          unit('sentry', -4, 131),
          charger('scout', -24, 119, 'SCOUT ROVER'),
          unit('scout', 18, 120),
          delayed(12, charger('scout', 30, 104, 'FLEEING SCOUT')),
        ],
      },
      {
        rule: 'reach',
        title: 'Run the canyon gauntlet',
        instruction:
          'Artillery is walking the canyon. Keep the hull moving between impacts and clear the ridge watchers.',
        zone: zone(2, 52, 'Viaduct rally', 14),
        barrageEvery: 12,
        units: [
          unit('sentry', 18, 82),
          sniper('sentry', -22, 68, 'RIDGE WATCHER'),
          charger('scout', -38, 60, 'SCOUT ROVER'),
          delayed(10, charger('sentry', 24, 58, 'RIDGE WATCHER')),
        ],
      },
      {
        rule: 'demolish',
        title: 'Crack the fuel depot',
        instruction:
          'The depot is exposed. Burn through its guards and level the tanks before the clock runs out.',
        timeLimit: 55,
        units: [
          unit('depot', 56, -8, 'FUEL DEPOT'),
          unit('ifv', 42, -20),
          unit('sentry', 70, 10),
          delayed(12, charger('scout', -6, 4, 'FLANKING SCOUT')),
        ],
      },
      {
        rule: 'clear',
        title: 'Destroy the Canyon Warden',
        instruction:
          'A super-heavy is blocking the pass. Its frontal plate is thick—flank it, and expect drone escorts when it enrages.',
        units: [
          unit('heavy', -12, -70, 'CANYON WARDEN'),
          unit('sentry', -30, -60),
          unit('sentry', 6, -82),
        ],
      },
    ],
    7.5,
    4.4
  ),
  operation(
    {
      ...MISSIONS[1],
      contract: {
        id: 'c2-escort',
        title: 'Safe delivery',
        description: 'Deliver the convoy with at least 75% hull',
        kind: 'hull_integrity',
        target: 75,
        rewardBonds: 140,
      },
    },
    'escort',
    'Rendezvous with a supply rover, fight through two ambush belts, then hold the forward depot against a counterattack.',
    [
      {
        rule: 'reach',
        title: 'Meet the supply rover',
        instruction:
          'Drive to the green rally point. The convoy is waiting for you.',
        zone: zone(10, 142, 'Convoy rally'),
      },
      {
        rule: 'escort',
        title: 'Escort through the wind farm',
        instruction:
          'Clear the ambush, then stay within range of the rover as it moves. A second element is trailing the first.',
        route: [
          [10, 142],
          [3, 124],
          [-5, 105],
          [-5, 89],
        ],
        units: [
          charger('scout', 18, 120, 'AMBUSH SCOUT'),
          unit('sentry', -16, 112),
          delayed(10, unit('ifv', 24, 95)),
        ],
      },
      {
        rule: 'escort',
        title: 'Cross the valley floor',
        instruction:
          'The rover will not move while contacts are alive. Break the armor screen and keep pace.',
        route: [
          [-5, 89],
          [-14, 71],
          [-22, 53],
          [-23, 37],
        ],
        units: [
          unit('mbt', -10, 60),
          unit('sentry', -38, 70),
          delayed(12, charger('ifv', -40, 40, 'PURSUIT CARRIER')),
        ],
      },
      {
        rule: 'survive',
        title: 'Hold the forward depot',
        instruction:
          'The rover is inside. Hold the ring for 40 seconds while the QRF arrives in waves.',
        zone: zone(-23, 37, 'Forward depot', 20),
        seconds: 40,
        units: [
          unit('ifv', -10, 30),
          charger('scout', 2, 40, 'QRF SCOUT'),
          delayed(8, unit('mbt', -35, 20)),
          delayed(20, unit('sentry', -15, 15)),
          delayed(28, charger('scout', -40, 35, 'QRF SCOUT')),
        ],
      },
    ],
    7.5,
    3.9
  ),
  operation(
    MISSIONS[2],
    'raid',
    'Fight through the boulevard, hold the central intersection, cut the plaza relay, survive the QRF, and demolish Kestrel Command.',
    [
      {
        rule: 'clear',
        title: 'Clear the boulevard',
        instruction:
          'Two sentries and a rover are covering the avenue. Break them before the timer expires.',
        timeLimit: 45,
        units: [
          unit('sentry', 9, 133),
          unit('sentry', -9, 118),
          charger('scout', 16, 112, 'STREET SCOUT'),
          delayed(12, charger('scout', -18, 105, 'STREET SCOUT')),
        ],
      },
      {
        rule: 'hold',
        title: 'Hold the central intersection',
        instruction:
          'Park inside the ring while the route clears. A carrier is moving up the side street.',
        zone: zone(0, 74, 'Central intersection', 18),
        seconds: 18,
        units: [
          unit('sentry', -16, 74),
          unit('sentry', 16, 70),
          delayed(10, unit('ifv', -20, 50)),
        ],
      },
      {
        rule: 'demolish',
        title: 'Cut the plaza relay',
        instruction:
          'The relay is the only objective. Its guards are dug into the plaza mouth.',
        units: [
          unit('radar', -12, 20, 'PLAZA RELAY'),
          unit('ifv', -24, 10),
          unit('sentry', 14, 8),
          delayed(12, charger('scout', 0, -10, 'RELAY GUARD')),
        ],
      },
      {
        rule: 'survive',
        title: 'Survive the QRF',
        instruction:
          'The city garrison is answering. Hold the kill box for 35 seconds—armor is coming from both ends of the avenue.',
        zone: zone(0, -40, 'QRF kill box', 22),
        seconds: 35,
        units: [
          unit('mbt', 0, -70),
          unit('ifv', -30, -50),
          delayed(12, unit('mbt', 30, -70)),
        ],
      },
      {
        rule: 'clear',
        title: 'Demolish Kestrel Command',
        instruction:
          'The command post is exposed behind the plaza bunker. Finish the garrison and level it.',
        units: [
          unit('command', 20, -140, 'KESTREL COMMAND'),
          unit('bunker', 24, -74),
          unit('ifv', 44, -120),
        ],
      },
    ],
    7,
    3.65
  ),
  operation(
    MISSIONS[3],
    'defense',
    'Breach the fortified wire, cross the open ground under artillery, level the munitions stores, hold the ridge, and silence Ridge Command.',
    [
      {
        rule: 'clear',
        title: 'Breach the wire',
        instruction:
          'The outer screen is light but fast. Clear it before the ridge garrison can organize.',
        timeLimit: 50,
        units: [
          unit('ifv', 9, 148),
          unit('sentry', -16, 140),
          unit('sentry', 18, 132),
        ],
      },
      {
        rule: 'reach',
        title: 'Cross the open ground',
        instruction:
          'Two bunkers own the ridge. Artillery is ranging the open ground—use smoke and move between impacts.',
        zone: zone(-6, 30, 'Ridge breach', 18),
        barrageEvery: 10,
        units: [
          unit('bunker', -46, 36),
          unit('bunker', 52, 24),
          sniper('sentry', 0, 50, 'RIDGE SPOTTER'),
        ],
      },
      {
        rule: 'demolish',
        title: 'Level the munitions stores',
        instruction:
          'The depot is behind the industrial line. Expect a fast reaction force from the loading bay.',
        units: [
          unit('depot', -54, -104, 'MUNITIONS STORE'),
          unit('mbt', -40, -80),
          unit('sentry', -70, -90),
          delayed(12, charger('ifv', -20, -110, 'REACTION CARRIER')),
        ],
      },
      {
        rule: 'survive',
        title: 'Hold the ridge',
        instruction:
          'The ridge is yours—now keep it. Hold the ring for 45 seconds against the counterattack.',
        zone: zone(16, -134, 'Ridge line', 22),
        seconds: 45,
        units: [
          unit('mbt', 48, -84),
          unit('ifv', 30, -120),
          delayed(12, unit('mbt', 0, -160)),
          delayed(25, unit('sentry', 40, -150)),
        ],
      },
      {
        rule: 'clear',
        title: 'Silence Ridge Command',
        instruction:
          'The command post is dug into the rear slope. Break the last bunker and finish it.',
        units: [
          unit('command', -16, -168, 'RIDGE COMMAND'),
          unit('bunker', 52, -140),
        ],
      },
    ],
    8,
    3.4
  ),
  operation(
    MISSIONS[4],
    'hunt',
    'Run the whiteout approach, break the alpine garrison, escort the relay, hold the pass, and kill the Whiteout Warden.',
    [
      {
        rule: 'reach',
        title: 'Run the whiteout approach',
        instruction:
          'Two ridge snipers are watching the pass. Close the distance and reach the rally before the timer expires.',
        zone: zone(-10, 130, 'Pass approach', 16),
        timeLimit: 40,
        units: [
          sniper('sentry', -30, 150, 'RIDGE SNIPER'),
          sniper('sentry', 30, 140, 'RIDGE SNIPER'),
          charger('scout', 0, 140, 'SNOW SCOUT'),
        ],
      },
      {
        rule: 'clear',
        title: 'Break the alpine garrison',
        instruction:
          'The pass is blocked by a mixed armor team. Flank the MBT and keep the carrier off your rear.',
        timeLimit: 55,
        units: [
          unit('mbt', -24, 120),
          unit('ifv', 2, 156),
          unit('sentry', 30, 110),
        ],
      },
      {
        rule: 'escort',
        title: 'Escort the relay',
        instruction:
          'The relay rover must reach the pass line. Clear each ambush and stay close.',
        route: [
          [-5, 89],
          [-20, 60],
          [-35, 30],
          [-45, 0],
        ],
        units: [
          unit('mbt', -64, -20),
          unit('sentry', -20, 40),
          delayed(12, charger('ifv', -50, 10, 'PURSUIT CARRIER')),
        ],
      },
      {
        rule: 'survive',
        title: 'Hold the whiteout line',
        instruction:
          'The pass is zero-visibility and the artillery is active. Hold the ring for 40 seconds.',
        zone: zone(-45, 0, 'Whiteout line', 22),
        seconds: 40,
        barrageEvery: 11,
        units: [
          unit('mbt', 48, -8),
          unit('ifv', -64, -30),
          delayed(15, unit('mbt', 20, -30)),
        ],
      },
      {
        rule: 'clear',
        title: 'Kill the Whiteout Warden',
        instruction:
          'The command radar is guarded by a super-heavy. Kill the Warden, then level the radar.',
        units: [
          unit('radar', 56, -116, 'CMD RADAR'),
          unit('heavy', 8, -120, 'WHITEOUT WARDEN'),
          unit('ifv', -20, -110),
        ],
      },
    ],
    9,
    3.4
  ),
  operation(
    MISSIONS[5],
    'finale',
    'Break the outer screen, level the refinery, survive the counterattack, kill Black Sun Prime, and extract under fire.',
    [
      {
        rule: 'clear',
        title: 'Break the outer screen',
        instruction:
          'Two guard MBTs are holding the refinery road. Kill them before the QRF arrives.',
        timeLimit: 50,
        units: [
          unit('mbt', 9, 162),
          unit('mbt', -17, 126),
          delayed(15, charger('ifv', 30, 110, 'QRF CARRIER')),
        ],
      },
      {
        rule: 'demolish',
        title: 'Level the refinery',
        instruction:
          'The fuel depot feeds the whole complex. Crack the bunker screen and burn it.',
        units: [
          unit('depot', -54, -98, 'FUEL DEPOT'),
          unit('bunker', -66, -8),
          unit('ifv', -30, -40),
          delayed(12, charger('scout', -70, -60, 'REFINERY SCOUT')),
        ],
      },
      {
        rule: 'survive',
        title: 'Survive the counterattack',
        instruction:
          'The refinery yard is the kill zone. Hold for 55 seconds while artillery and armor try to break you.',
        zone: zone(0, -40, 'Refinery yard', 24),
        seconds: 55,
        barrageEvery: 13,
        units: [
          unit('ifv', 40, -20),
          unit('mbt', -40, -30),
          delayed(15, unit('mbt', 60, -50)),
          delayed(30, unit('sentry', -60, -40)),
        ],
      },
      {
        rule: 'clear',
        title: 'Kill Black Sun Prime',
        instruction:
          'The 152mm dreadnought is awake. Its escorts will screen the flanks—hit the rear and expect two enrage phases.',
        pressure: 3,
        units: [
          unit('heavy', 0, -162, 'BLACK SUN PRIME'),
          unit('mbt', -74, -156),
          unit('mbt', 74, -156),
        ],
      },
      {
        rule: 'reach',
        title: 'Extract under fire',
        instruction:
          'The complex is collapsing. Reach the extraction zone before the artillery closes the road.',
        zone: zone(0, -188, 'Extraction', 18),
        timeLimit: 35,
        barrageEvery: 8,
        units: [
          unit('ifv', -20, -180),
          unit('sentry', 20, -180),
        ],
      },
    ],
    8,
    3.15
  ),
];

export const STORY_OPERATIONS = story;
export const openFieldOperations = (completed: CampaignProgress['completed']) =>
  MISSIONS.every((m) => Boolean(completed[m.id]));

const VENUES = [
  {
    key: 'salt',
    base: 0,
    location: 'Salt Basin',
    site: 'salt' as const,
    art: '/images/salt-basin.webp',
    thumb: '/images/salt-thumb.webp',
  },
  {
    key: 'harbor',
    base: 3,
    location: 'Breakwater Yard',
    site: 'harbor' as const,
    art: '/images/breakwater.webp',
    thumb: '/images/breakwater-thumb.webp',
  },
  { key: 'canyon', base: 0, location: 'Red Canyon' },
  { key: 'valley', base: 1, location: 'Iron Valley' },
  { key: 'metro', base: 2, location: 'Kestrel Metro' },
  { key: 'pass', base: 4, location: 'Frostbite Pass' },
] as const;
const ROTATION = ['raid', 'bridge', 'signal', 'escort', 'recovery'] as const;
const NAMES: Record<(typeof ROTATION)[number], string[]> = {
  raid: ['Silent Foundry', 'Last Relay', 'Dustline Break', 'Signal Black'],
  bridge: ['Span Watch', 'Narrow Crossing', 'Holdfast', 'Stone Gate'],
  signal: ['White Signal', 'Dead Air', 'Quiet Frequency', 'High Relay'],
  escort: ['Copper Convoy', 'Long Haul', 'Safe Passage', 'Road Lantern'],
  recovery: [
    'Lost Manifest',
    'Cold Cache',
    'The Return Route',
    'Missing Signal',
  ],
};
const DIRECTIONS = [1, -1];

function terrainProps(
  site: 'salt' | 'harbor',
  shift: number
): StructureSpawnSpec[] {
  const structures: StructureSpawnSpec[] = [];
  for (let i = 0; i < 5; i++) {
    const z = 137 - i * 45;
    for (const side of DIRECTIONS) {
      structures.push({
        kind: site === 'harbor' ? 'container' : i % 2 ? 'compound' : 'silo',
        x: side * (37 + (i % 2) * 9) + shift,
        z: z + side * 8,
        yaw: i * 0.14 + side * 0.15,
        scale: site === 'harbor' ? 1.55 : 1.05,
        color: i % 2 ? '#6e4739' : '#39535a',
      });
      structures.push({
        kind: i % 2 ? 'barrier_line' : 'crate_cluster',
        x: side * 24 + shift,
        z: z + 17,
        yaw: side * 0.6,
      });
    }
  }
  return structures;
}

export interface DispatchLog {
  key: string;
  venue: string;
  kind: OperationKind;
  won: boolean;
  hull: number;
}
export interface FieldLedger {
  seed: number;
  cleared: number;
  attempts: number;
  bestScore: number;
  revision: number;
  recent: DispatchLog[];
}
export const FIELD_KEY = 'ironfront_operations_v1';
export const newLedger = (seed = 294721): FieldLedger => ({
  seed,
  cleared: 0,
  attempts: 0,
  bestScore: 0,
  revision: 0,
  recent: [],
});
export function readLedger() {
  try {
    const raw = localStorage.getItem(FIELD_KEY);
    if (!raw)
      return newLedger(
        (Date.now() ^ Math.floor(Math.random() * 2147483647)) >>> 0
      );
    const value = JSON.parse(raw) as Partial<FieldLedger>;
    const number = (n: unknown, fallback = 0) =>
      typeof n === 'number' && Number.isFinite(n)
        ? Math.max(0, Math.floor(n))
        : fallback;
    return {
      seed: number(value.seed, 294721),
      cleared: number(value.cleared),
      attempts: number(value.attempts),
      bestScore: number(value.bestScore),
      revision: number(value.revision),
      recent: Array.isArray(value.recent)
        ? value.recent
            .filter(
              (r) => r && typeof r.key === 'string' && Number.isFinite(r.hull)
            )
            .slice(0, 5)
        : [],
    };
  } catch {
    return newLedger();
  }
}
export function saveLedger(ledger: FieldLedger) {
  try {
    localStorage.setItem(FIELD_KEY, JSON.stringify(ledger));
  } catch {
    /* Local play still works. */
  }
}
export function recordDispatch(
  ledger: FieldLedger,
  run: MissionStats,
  won: boolean,
  kind: OperationKind
): FieldLedger {
  if (!run.generated) return ledger;
  const key = run.generated.key;
  const clearedBefore =
    run.generated.number <= ledger.cleared ||
    ledger.recent.some((r) => r.key === key && r.won);
  return {
    ...ledger,
    attempts: ledger.attempts + 1,
    cleared: ledger.cleared + (won && !clearedBefore ? 1 : 0),
    bestScore: won ? Math.max(ledger.bestScore, run.score) : ledger.bestScore,
    recent: [
      { key, venue: run.generated.venue, kind, won, hull: run.hpRemainingPct },
      ...ledger.recent,
    ].slice(0, 5),
  };
}
export function directorTempo(
  ledger: FieldLedger
): 'Measured' | 'Standard' | 'Intense' {
  const recent = ledger.recent.slice(0, 3);
  if (
    !recent.length ||
    !recent[0].won ||
    recent.slice(0, 2).some((r) => r.hull < 30)
  )
    return 'Measured';
  if (
    recent.length >= 2 &&
    recent.slice(0, 2).every((r) => r.won && r.hull >= 72)
  )
    return 'Intense';
  return 'Standard';
}
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function generateBoard(ledger: FieldLedger): MissionConfig[] {
  const n = ledger.cleared + 1,
    offset = n + ledger.revision,
    last = ledger.recent[0];
  const tempo = directorTempo(ledger);
  const difficulty = tempo === 'Measured' ? 2 : tempo === 'Intense' ? 4 : 3;
  const reserved = new Set<string>();
  const rotated = ROTATION.map(
    (_, i) => ROTATION[(offset + i + ROTATION.length - 1) % ROTATION.length]
  );
  const kinds = rotated.filter((k) => k !== last?.kind).slice(0, 3);
  return kinds.map((kind, slot) => {
    const budgetSeed =
      (ledger.seed +
        Math.imul(n, 4177) +
        Math.imul(ledger.revision + 1, 13807) +
        slot * 8713) >>>
      0;
    const random = rng(budgetSeed);
    const candidates = VENUES.filter(
      (v) =>
        !reserved.has(v.key) &&
        v.location !== last?.venue &&
        (kind !== 'bridge' || v.key !== 'metro')
    );
    const fresh = candidates.filter((v) => 'site' in v);
    const pool = slot === 0 && fresh.length ? fresh : candidates;
    const venue = pool[Math.floor(random() * pool.length)];
    reserved.add(venue.key);
    const base = MISSIONS[venue.base];
    const site = 'site' in venue ? venue.site : undefined;
    const side = random() > 0.5 ? 1 : -1;
    const shift = (Math.floor(random() * 3) - 1) * 4;
    const start = 153 + Math.floor(random() * 19);
    const gate = zone(
      shift,
      94 + (random() > 0.5 ? 8 : 0),
      'Bridge checkpoint',
      13
    );
    const ref = zone(shift + 5 * side, 112, 'Signal circle', 17);
    const weather = random() > 0.5;
    const alternate = slot === 1 || random() > 0.54;
    const art = 'art' in venue ? venue : getMissionArt(base.id);
    const slug =
      NAMES[kind][
        (Math.floor(random() * NAMES[kind].length) + offset) %
          NAMES[kind].length
      ];
    const code = `FO-${String(n).padStart(2, '0')}${String.fromCharCode(65 + slot)}`;
    const config: MissionConfig = {
      ...base,
      id: 10000 + n * 10 + slot,
      code,
      name: slug.toUpperCase(),
      location: venue.location.toUpperCase(),
      theaterId: base.id,
      site,
      seed: budgetSeed,
      generated: {
        key: `${code}-${budgetSeed.toString(36)}`,
        number: n,
        venue: venue.location,
        tempo,
        art: 'hero' in art ? art.hero : art.art,
        thumb: art.thumb,
      },
      playerSpawn: { x: shift, z: start, yaw: 0 },
      difficultyLevel: difficulty,
      difficultyLabel: tempo,
      aiAccuracy: tempo === 'Intense' ? 0.63 : 0.35,
      aiDetectRange: tempo === 'Measured' ? 116 : 165,
      aiAggression: 0.26,
      aiReloadMul: tempo === 'Measured' ? 1.55 : 1.21,
      playerArmorBonus: 1.08,
      rockCount: site ? 28 : base.rockCount,
      treeCount: site ? 0 : base.treeCount,
      bushCount: site ? 11 : base.bushCount,
      structures: site
        ? terrainProps(site, shift)
        : base.structures.filter((s) => !(Math.abs(s.x) < 20 && s.z > 20)),
      roadPoints: site
        ? [
            [shift, 235],
            [shift, 90],
            [shift, 0],
            [shift - 15, -110],
            [shift, -220],
          ]
        : base.roadPoints,
      crossRoads: site
        ? [
            [
              [-210, 44],
              [0, 44],
              [210, 44],
            ],
            [
              [-210, -76],
              [0, -76],
              [210, -76],
            ],
          ]
        : base.crossRoads,
      timeOfDay: weather ? '06:40 · LOW CLOUD' : '16:20 · CLEARING',
      sunIntensity: weather ? base.sunIntensity * 0.69 : base.sunIntensity,
      hemiIntensity: base.hemiIntensity * (weather ? 1.16 : 1),
      fogDensity: base.fogDensity * (weather ? 1.22 : 0.91),
      exposure: base.exposure * (weather ? 0.97 : 1.06),
      contract: {
        id: `${code}-hull`,
        title: 'Steady hands',
        description: 'Finish with at least 65% hull',
        kind: 'hull_integrity',
        target: 65,
        rewardBonds: 170,
      },
      parTimeSec: 155,
    };
    let stages: Stage[], summary: string;
    switch (kind) {
      case 'bridge': {
        summary =
          'Hold the span. Intercept each crossing wave before a runner reaches the checkpoint.';
        stages = [
          {
            rule: 'reach',
            title: 'Reach bridge overwatch',
            instruction: 'Move into the marked position to open the watch.',
            zone: zone(shift, 132, 'Overwatch', 15),
          },
          {
            rule: 'intercept',
            title: 'Stop the scout wave',
            instruction:
              'The marked runners are moving toward your checkpoint. Stop both.',
            zone: gate,
            units: [
              runner('scout', shift + 5, 31, gate),
              runner('scout', shift - 7, 23, gate),
            ],
          },
          {
            rule: 'intercept',
            title: 'Hold the final crossing',
            instruction:
              'Keep the checkpoint clear. Do not let a single runner through.',
            zone: gate,
            units: [
              runner('ifv', shift - 5, 25, gate),
              runner('scout', shift + 6, 16, gate),
              ...(tempo === 'Intense'
                ? [runner('scout', shift + 11, 1, gate)]
                : []),
            ],
          },
        ];
        if (alternate) {
          stages[2].title = 'Stop the carrier wave';
          stages.push({
            rule: 'intercept',
            title: 'Stop the final runner',
            instruction: 'One last rover is approaching the checkpoint.',
            zone: gate,
            units: [runner('scout', shift + 8, 17, gate)],
          });
        }
        break;
      }
      case 'raid':
        summary =
          'Clear the perimeter sentries, isolate the relay, and dismantle the enemy command post.';
        stages = [
          {
            rule: 'clear',
            title: 'Open the perimeter',
            instruction:
              'Disable the patrol before the QRF scrambles. A rover is already rolling.',
            timeLimit: 48,
            units: [
              unit('sentry', shift + 7 * side, start - 31),
              unit('scout', shift - 11 * side, start - 46),
              delayed(
                10,
                charger('scout', shift + 18 * side, start - 58, 'QRF SCOUT')
              ),
            ],
          },
          {
            rule: 'demolish',
            title: 'Cut the field relay',
            instruction:
              'The marked relay is the only objective in this phase.',
            units: [
              unit('radar', shift + 12 * side, 88, 'POWER RELAY'),
              delayed(
                8,
                charger('sentry', shift - 14 * side, 78, 'RELAY GUARD')
              ),
            ],
          },
          {
            rule: 'demolish',
            title: 'Demolish the command post',
            instruction:
              'The command post is exposed. Finish the marked building and its guard.',
            timeLimit: 65,
            units: [
              unit('command', shift + 20 * side, 50),
              unit(tempo === 'Intense' ? 'mbt' : 'ifv', shift - 10 * side, 56),
              delayed(
                12,
                charger('ifv', shift + 8 * side, 40, 'REACTION CARRIER')
              ),
            ],
          },
        ];
        if (alternate) {
          if (tempo === 'Intense')
            stages.push({
              rule: 'survive',
              title: 'Hold the captured post',
              instruction:
                'The QRF is converging. Hold the command post for 30 seconds, then break contact.',
              zone: zone(shift + 8 * side, 54, 'Command post', 20),
              seconds: 30,
              units: [
                unit('mbt', shift - 8 * side, 42),
                delayed(
                  8,
                  charger('scout', shift + 18 * side, 64, 'QRF SCOUT')
                ),
                delayed(18, unit('ifv', shift - 20 * side, 50)),
              ],
            });
          stages.push({
            rule: 'reach',
            title: 'Extract to the rally point',
            instruction:
              'The post is offline. Return to the marker with your crew.',
            zone: zone(shift - 4 * side, 126, 'Extraction'),
          });
        }
        break;
      case 'signal':
        summary =
          'Reach the uplink and remain inside the marked ring during the two transmission windows.';
        stages = [
          {
            rule: 'reach',
            title: 'Locate the uplink',
            instruction:
              'Drive into the signal circle to initialize the connection.',
            zone: ref,
          },
          {
            rule: 'hold',
            title: 'Send the packet',
            instruction:
              'Stay in the ring while the transmission runs. Clear the scout pair.',
            zone: ref,
            seconds: 12 + Math.floor(random() * 9),
            units: [
              unit('sentry', shift + 12 * side, 83),
              unit('scout', shift - 12 * side, 77),
              delayed(
                10,
                charger('sentry', shift - 16 * side, 70, 'SIGNAL GUARD')
              ),
            ],
          },
          {
            rule: 'hold',
            title: 'Confirm receipt',
            instruction: 'Finish the last transmission in the same ring.',
            zone: ref,
            seconds: 9 + Math.floor(random() * 7),
            units: [
              unit(tempo === 'Intense' ? 'mbt' : 'ifv', shift + 6 * side, 64),
              delayed(
                8,
                charger('scout', shift + 14 * side, 60, 'SIGNAL GUARD')
              ),
            ],
          },
        ];
        if (alternate)
          stages[2] = {
            ...stages[2],
            title: 'Switch to the backup uplink',
            instruction:
              'Move to the second ring to finish the confirmation. The guard is already marked.',
            zone: zone(shift - 6 * side, 88, 'Backup uplink', 16),
            seconds: 10,
          };
        break;
      case 'escort':
        summary =
          'Meet a moving supply rover, clear a path, and see it to the forward depot.';
        stages = [
          {
            rule: 'reach',
            title: 'Meet the rover',
            instruction: 'Approach the rally marker. The rover starts here.',
            zone: zone(shift, 135, 'Rover rally'),
          },
          {
            rule: 'escort',
            title: 'Guide the rover through',
            instruction:
              'The rover waits while there are contacts. Clear the route and stay within 29 m.',
            route: [
              [shift, 135],
              [shift + 4 * side, 113],
              [shift + 2 * side, 94],
            ],
            units: [
              unit('scout', shift - 15 * side, 107),
              unit('sentry', shift + 14 * side, 94),
              delayed(
                10,
                charger('scout', shift - 20 * side, 100, 'TRAILING SCOUT')
              ),
            ],
          },
          {
            rule: 'escort',
            title: alternate
              ? 'Guide the rover to the side depot'
              : 'Deliver the convoy',
            instruction:
              'Stay beside the rover until it reaches the marked depot.',
            route: [
              [shift + 2 * side, 94],
              [shift - 4 * side, 73],
              [shift + (alternate ? 12 * side : 0), 48],
            ],
            units: [
              unit(tempo === 'Intense' ? 'mbt' : 'ifv', shift + 13 * side, 58),
              delayed(
                10,
                charger('ifv', shift - 18 * side, 50, 'PURSUIT CARRIER')
              ),
            ],
          },
        ];
        break;
      default:
        summary =
          'Collect the missing field manifest, survive the response patrol, and return to the rally point.';
        stages = [
          {
            rule: 'reach',
            title: 'Recover the field manifest',
            instruction:
              'Drive into the marked cache circle to collect the manifest.',
            zone: zone(shift + 8 * side, 95, 'Manifest cache'),
          },
          {
            rule: 'clear',
            title: 'Clear the response patrol',
            instruction:
              'You have the manifest. Disable the patrol before the timer expires.',
            timeLimit: 50,
            units: [
              unit('sentry', shift + 16 * side, 74),
              unit(
                tempo === 'Intense' ? 'ifv' : 'scout',
                shift - 15 * side,
                124
              ),
              delayed(
                10,
                charger('scout', shift + 20 * side, 90, 'RESPONSE SCOUT')
              ),
            ],
          },
          {
            rule: 'reach',
            title: 'Return to friendly lines',
            instruction: 'Bring the manifest to the marked extraction zone.',
            zone: zone(shift, start + 7, 'Extraction'),
          },
        ];
        if (alternate)
          stages[0] = {
            rule: 'hold',
            title: 'Decode the manifest',
            instruction:
              'Park in the cache ring until the manifest finishes decoding.',
            zone: zone(shift + 8 * side, 95, 'Manifest cache', 14),
            seconds: 8,
          };
    }
    return operation(
      config,
      kind,
      summary,
      stages,
      tempo === 'Measured' ? 9.5 : tempo === 'Intense' ? 6 : 8,
      tempo === 'Measured' ? 4.4 : tempo === 'Intense' ? 2.6 : 3.5,
      kind === 'bridge' ? gate : undefined
    );
  });
}
