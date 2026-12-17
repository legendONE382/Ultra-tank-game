import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';

async function load(path) {
  const { outputFiles } = await build({
    entryPoints: [path],
    bundle: true,
    write: false,
    format: 'esm',
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`
  );
}
const {
  STORY_OPERATIONS,
  openFieldOperations,
  generateBoard,
  directorTempo,
  newLedger,
  recordDispatch,
} = await load('src/game/operations.ts');
const { StageDirector } = await load('src/game/director.ts');
const { createDefaultProgress, applyMissionOutcome } = await load(
  'src/game/progression.ts'
);
const input = (extra = {}) => ({
  contacts: 0,
  pending: 0,
  inZone: false,
  escort: 0,
  breached: false,
  elapsed: 0,
  ...extra,
});

async function check(title, fn) {
  await fn();
  console.log('PASS ' + title);
}
await check(
  'Six authored chapters mix assault, defense, escort, and boss objectives',
  () => {
    assert.equal(STORY_OPERATIONS.length, 6);
    assert.ok(
      new Set(STORY_OPERATIONS.map((m) => m.operation.kind)).size >= 5
    );
    for (const mission of STORY_OPERATIONS) {
      assert.ok(mission.operation.stages.length >= 4);
      for (const [i, stage] of mission.operation.stages.entries()) {
        assert.ok(stage.title && stage.instruction);
        assert.ok(mission.enemies.filter((e) => e.wave === i).length <= 5);
      }
      assert.ok(mission.enemies.some((e) => (e.spawnAfter ?? 0) > 0));
      assert.ok(
        mission.enemies.some(
          (e) => e.behavior === 'charger' || e.behavior === 'sniper'
        )
      );
    }
    const stages = STORY_OPERATIONS.flatMap((m) => m.operation.stages);
    assert.ok(stages.some((s) => s.rule === 'survive'));
    assert.ok(stages.some((s) => (s.timeLimit ?? 0) > 0));
    assert.ok(stages.some((s) => (s.barrageEvery ?? 0) > 0));
    assert.ok(stages.some((s) => s.pressure === 3));
  }
);
await check('Every authored stage can be completed with ideal play', () => {
  for (const mission of STORY_OPERATIONS) {
    const d = new StageDirector(mission.operation);
    for (let guard = 0; guard < 600 && d.state !== 'complete'; guard++) {
      if (d.state === 'regroup') {
        d.startNext();
        continue;
      }
      const event = d.tick(1, input({ inZone: true, escort: 1 }));
      if (event === 'breach' || event === 'timeout') break;
    }
    assert.equal(d.state, 'complete', mission.code);
  }
});
await check('A pace break finishes before the next phase can activate', () => {
  const d = new StageDirector(STORY_OPERATIONS[0].operation);
  assert.equal(d.tick(2, input({ contacts: 2 })), undefined);
  assert.equal(d.tick(0, input()), 'regroup');
  assert.equal(d.tick(1, input()), undefined);
  assert.equal(d.index, 0);
  assert.equal(d.tick(20, input()), 'advance');
  assert.equal(d.index, 1);
  assert.equal(d.tick(0, input()), undefined);
  assert.equal(d.tick(0, input({ inZone: true })), 'regroup');
  assert.equal(d.startNext(), true);
  assert.equal(d.index, 2);
});
await check('Timed assault windows fail a stage that is not cleared', () => {
  const d = new StageDirector(STORY_OPERATIONS[0].operation);
  assert.equal(d.tick(46, input({ contacts: 2, elapsed: 46 })), 'timeout');
  assert.equal(d.state, 'failed');
});
await check('Reinforcements still in transit block a clear objective', () => {
  const plan = {
    kind: 'raid',
    regroup: 2,
    stages: [{ rule: 'clear', title: 'Clear', instruction: 'Clear it.' }],
  };
  const d = new StageDirector(plan);
  assert.equal(d.tick(0, input({ pending: 1 })), undefined);
  assert.equal(d.tick(0, input()), 'win');
});
await check('Survive stages reward staying alive, not clearing contacts', () => {
  const plan = {
    kind: 'defense',
    regroup: 2,
    stages: [
      {
        rule: 'survive',
        title: 'Hold',
        instruction: 'Hold the ring.',
        seconds: 30,
        zone: { x: 0, z: 0, label: 'Ring', radius: 12 },
      },
    ],
  };
  const d = new StageDirector(plan);
  assert.equal(d.tick(10, input({ contacts: 2, inZone: false })), undefined);
  assert.equal(d.tick(10, input({ contacts: 2, inZone: true })), undefined);
  assert.equal(d.tick(10, input({ contacts: 2, inZone: true })), undefined);
  assert.equal(d.tick(10, input({ contacts: 2, inZone: true })), 'win');
});
await check(
  'Holding a signal requires actual time in the circle and a clear zone',
  () => {
    const d = new StageDirector(STORY_OPERATIONS[2].operation);
    d.tick(0, input());
    d.tick(20, input());
    assert.equal(d.index, 1);
    d.tick(80, input({ inZone: true, contacts: 1 }));
    assert.equal(d.held, 18);
    assert.equal(d.tick(5, input({ inZone: true, contacts: 1 })), undefined);
    assert.equal(d.tick(0, input({ inZone: true })), 'regroup');
  }
);
await check(
  'One runner reaching the gate is a failure, not an objective clear',
  () => {
    const plan = {
      kind: 'bridge',
      regroup: 2,
      stages: [
        {
          rule: 'intercept',
          title: 'Hold the gate',
          instruction: 'Stop every runner.',
          zone: { x: 0, z: 0, label: 'Gate', radius: 12 },
        },
      ],
    };
    const d = new StageDirector(plan);
    assert.equal(d.tick(1, input({ breached: true, contacts: 1 })), 'breach');
    assert.equal(d.state, 'failed');
    assert.equal(d.tick(60, input()), undefined);
  }
);
await check(
  'Escorts require a complete route, not just destroying the guards',
  () => {
    const d = new StageDirector(STORY_OPERATIONS[1].operation);
    d.tick(0, input({ inZone: true }));
    d.tick(20, input());
    assert.equal(d.index, 1);
    assert.equal(d.tick(0, input({ escort: 0.7 })), undefined);
    assert.equal(d.tick(0, input({ escort: 1, contacts: 1 })), undefined);
    assert.equal(d.tick(0, input({ escort: 1 })), 'regroup');
  }
);
await check(
  'Operations unlock only once every authored chapter is complete',
  () => {
    assert.equal(
      openFieldOperations({ 1: {}, 2: {}, 3: {}, 5: {}, 6: {}, 7: {} }),
      false
    );
    assert.equal(
      openFieldOperations({ 1: {}, 2: {}, 3: {}, 4: {}, 5: {}, 6: {} }),
      true
    );
  }
);
await check(
  'A seeded board is reproducible, diverse, local, and always carries a new venue',
  async () => {
    const ledger = newLedger(4983),
      board = generateBoard(ledger);
    assert.deepEqual(board, generateBoard(ledger));
    assert.equal(new Set(board.map((m) => m.operation.kind)).size, 3);
    assert.equal(new Set(board.map((m) => m.location)).size, 3);
    assert.ok(board.some((m) => m.site));
    assert.notEqual(
      board[0].generated.key,
      generateBoard({ ...ledger, revision: 1 })[0].generated.key
    );
    for (const m of board) {
      await stat('public' + m.generated.art);
      await stat('public' + m.generated.thumb);
      assert.ok(
        m.operation.stages.every(
          (_, i) => m.enemies.filter((e) => e.wave === i).length <= 5
        )
      );
    }
  }
);
await check(
  'Tempo responds to results and a new board excludes your previous task and venue',
  () => {
    const ledger = newLedger(10292),
      chosen = generateBoard(ledger)[0];
    const run = {
      generated: chosen.generated,
      hpRemainingPct: 87,
      score: 3500,
    };
    const once = recordDispatch(ledger, run, true, chosen.operation.kind);
    assert.equal(directorTempo(ledger), 'Measured');
    assert.equal(directorTempo(once), 'Standard');
    const next = generateBoard(once);
    assert.ok(
      next.every(
        (m) =>
          m.operation.kind !== chosen.operation.kind &&
          m.generated.venue !== chosen.generated.venue
      )
    );
    const twice = recordDispatch(
      once,
      { ...run, generated: next[0].generated },
      true,
      next[0].operation.kind
    );
    assert.equal(directorTempo(twice), 'Intense');
    assert.equal(
      directorTempo(
        recordDispatch(
          twice,
          { ...run, hpRemainingPct: 15 },
          false,
          chosen.operation.kind
        )
      ),
      'Measured'
    );
    assert.equal(
      recordDispatch(twice, run, true, chosen.operation.kind).cleared,
      2
    );
  }
);
await check(
  'Generated rewards and records never become story completions',
  () => {
    const initial = createDefaultProgress(),
      config = generateBoard(newLedger())[0];
    const run = {
      missionId: config.id,
      generated: config.generated,
      difficultyTier: 'standard',
      elapsedSec: 55,
      shotsFired: 3,
      shotsHit: 3,
      penetrations: 3,
      ricochets: 0,
      flankHits: 0,
      ammoRacks: 0,
      perfectReloads: 0,
      scopedKills: 0,
      closeKills: 0,
      longKills: 0,
      ricochetsBlocked: 0,
      salvageCollected: 0,
      depotsDestroyed: 0,
      maxStreak: 2,
      killsArmor: 1,
      killsLight: 1,
      killsStructures: 0,
      hpRemainingPct: 90,
      score: 750,
      xpEarned: 400,
      bondsEarned: 200,
      contractComplete: false,
      newAchievements: [],
      rank: 'A',
    };
    const { next } = applyMissionOutcome(initial, run, true);
    assert.equal(Object.keys(next.completed).length, 0);
    assert.ok(next.bonds >= 200);
    assert.equal(next.stats.totalKills, 2);
    assert.equal(next.stats.armorKills, 1);
  }
);
await check(
  'Soundtrack contains two local tracks and cached audio honors range requests',
  async () => {
    const command = await readFile('public/audio/iron-assault.mp3'),
      battle = await readFile('public/audio/overwatch.mp3');
    assert.ok(command.length > 100000 && battle.length > 100000);
    assert.notDeepEqual(command, battle);
    const script = (await readFile('scripts/sw.template.js', 'utf8')).replace(
      '__PRECACHE_FILES__',
      '[]'
    );
    const range = runInNewContext(script + '\nmediaRange;', {
      self: { addEventListener() {} },
      Response,
    });
    const partial = await range(new Response(command), 'bytes=10-29');
    assert.equal(partial.status, 206);
    assert.equal(
      partial.headers.get('content-range'),
      `bytes 10-29/${command.length}`
    );
    assert.deepEqual(
      Buffer.from(await partial.arrayBuffer()),
      command.subarray(10, 30)
    );
    assert.equal(
      (await range(new Response(command), `bytes=${command.length}-`)).status,
      416
    );
  }
);
