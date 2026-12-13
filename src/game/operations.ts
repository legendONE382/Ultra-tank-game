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

const bridge = zone(-10, 103, 'Span checkpoint', 13);
const story: MissionConfig[] = [
  operation(
    MISSIONS[0],
    'recon',
    'Clear two unmanned scouts, disable the canyon relay, then drive to the viaduct rally point.',
    [
      {
        rule: 'clear',
        title: 'Clear the scouts',
        instruction:
          'Two light sentries are ahead. Finish this patrol before moving on.',
        units: [unit('sentry', -4, 131), unit('scout', -24, 119)],
      },
      {
        rule: 'demolish',
        title: 'Disable the canyon relay',
        instruction:
          'Follow the highway to the marked relay. It cannot fire back.',
        units: [unit('radar', 9, 87, 'CANYON RELAY')],
      },
      {
        rule: 'reach',
        title: 'Rally under the viaduct',
        instruction: 'Drive into the marked rally zone. No contacts remain.',
        zone: zone(2, 52, 'Viaduct rally'),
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
    'Rendezvous with a supply rover and escort it across the wind farm in two short legs.',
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
        title: 'Escort through the forest',
        instruction:
          'Clear the patrol, then stay within range of the supply rover as it moves.',
        route: [
          [10, 142],
          [3, 124],
          [-5, 105],
          [-5, 89],
        ],
        units: [unit('scout', 15, 107), unit('sentry', -16, 105)],
      },
      {
        rule: 'escort',
        title: 'Deliver the rover',
        instruction:
          'Clear the last guard and stay with the rover until it reaches the depot.',
        route: [
          [-5, 89],
          [-14, 71],
          [-22, 53],
          [-23, 37],
        ],
        units: [unit('ifv', -10, 60)],
      },
    ],
    7.5,
    3.9
  ),
  operation(
    MISSIONS[2],
    'raid',
    'Clear the boulevard patrol, knock out the relay and demolish the command building at Kestrel Plaza.',
    [
      {
        rule: 'clear',
        title: 'Clear the boulevard',
        instruction:
          'Disable the two unmanned ground sentries covering the avenue.',
        units: [unit('sentry', 9, 133), unit('sentry', -9, 118)],
      },
      {
        rule: 'demolish',
        title: 'Cut the plaza relay',
        instruction:
          'Only the marked relay needs to go. Move down the main avenue.',
        units: [unit('radar', -10, 83, 'PLAZA RELAY')],
      },
      {
        rule: 'demolish',
        title: 'Destroy the command building',
        instruction: 'The command building is exposed. It is the final target.',
        units: [unit('command', 20, 44, 'KESTREL COMMAND')],
      },
    ],
    7,
    3.65
  ),
  operation(
    MISSIONS[3],
    'signal',
    'Reach the rail relay, then stay in range through two short transmissions.',
    [
      {
        rule: 'reach',
        title: 'Find the signal site',
        instruction: 'Drive to the relay circle near the loading rails.',
        zone: zone(4, 120, 'Rail relay', 18),
      },
      {
        rule: 'hold',
        title: 'Upload the survey',
        instruction:
          'Stay inside the relay ring while the upload runs. Clear the scout pair.',
        zone: zone(4, 120, 'Rail relay', 18),
        seconds: 15,
        units: [unit('scout', 14, 85), unit('sentry', -12, 93)],
      },
      {
        rule: 'hold',
        title: 'Confirm the signal',
        instruction:
          'Stay in the ring until the confirmation completes and the guard is down.',
        zone: zone(4, 120, 'Rail relay', 18),
        seconds: 12,
        units: [unit('mbt', 1, 80)],
      },
    ],
    8,
    3.4
  ),
  operation(
    MISSIONS[4],
    'bridge',
    'Guard the frozen span. Stop every runner in two separated waves before it reaches the checkpoint.',
    [
      {
        rule: 'reach',
        title: 'Take the bridge approach',
        instruction:
          'Move to the marked checkpoint. No hostile fire until you arrive.',
        zone: zone(-10, 132, 'Bridge overwatch', 16),
      },
      {
        rule: 'intercept',
        title: 'Stop the scout crossing',
        instruction:
          'Follow the runner markers. Neither vehicle can reach the far checkpoint.',
        zone: bridge,
        units: [
          runner('scout', -8, 40, bridge),
          runner('scout', 3, 33, bridge),
        ],
      },
      {
        rule: 'intercept',
        title: 'Stop the armored crossing',
        instruction:
          'One carrier and one rover are on the move. Hold the bridge line.',
        zone: bridge,
        units: [runner('scout', 1, 29, bridge), runner('ifv', -10, 34, bridge)],
      },
    ],
    9,
    3.4,
    bridge
  ),
  operation(
    MISSIONS[5],
    'finale',
    'Break the refinery screen, stop one heavy vehicle at a time, and shut down the control building.',
    [
      {
        rule: 'demolish',
        title: 'Break the outer screen',
        instruction: 'Clear the ground guard and disable the refinery relay.',
        units: [
          unit('sentry', 8, 163),
          unit('radar', -21, 145, 'REFINERY RELAY'),
        ],
      },
      {
        rule: 'clear',
        title: 'Stop the reserve armor',
        instruction:
          'One heavy vehicle is advancing. The final yard is still quiet.',
        units: [unit('heavy', -9, 109, 'ALPHA HEAVY')],
      },
      {
        rule: 'demolish',
        title: 'Shut down Black Sun',
        instruction:
          'Disable the last guard and demolish the refinery control building.',
        units: [
          unit('ifv', 15, 74),
          unit('command', -9, 46, 'REFINERY CONTROL'),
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
              'Disable the patrol. The command post is not yet exposed.',
            units: [
              unit('sentry', shift + 7 * side, start - 31),
              unit('scout', shift - 11 * side, start - 46),
            ],
          },
          {
            rule: 'demolish',
            title: 'Cut the field relay',
            instruction:
              'The marked relay is the only objective in this phase.',
            units: [unit('radar', shift + 12 * side, 88, 'POWER RELAY')],
          },
          {
            rule: 'demolish',
            title: 'Demolish the command post',
            instruction:
              'The command post is exposed. Finish the marked building and its guard.',
            units: [
              unit('command', shift + 20 * side, 50),
              unit(tempo === 'Intense' ? 'mbt' : 'ifv', shift - 10 * side, 56),
            ],
          },
        ];
        if (alternate)
          stages.push({
            rule: 'reach',
            title: 'Extract to the rally point',
            instruction:
              'The post is offline. Return to the marker with your crew.',
            zone: zone(shift - 4 * side, 126, 'Extraction'),
          });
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
              'You have the manifest. Disable the patrol before returning.',
            units: [
              unit('sentry', shift + 16 * side, 74),
              unit(
                tempo === 'Intense' ? 'ifv' : 'scout',
                shift - 15 * side,
                124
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
