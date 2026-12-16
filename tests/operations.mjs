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
  inZone: false,
  escort: 0,
  breached: false,
  ...extra,
});

async function check(title, fn) {
  await fn();
  console.log('PASS ' + title);
}
await check(
  'Six authored chapters use six mission types, not six tank sweeps',
  () => {
    assert.equal(
      new Set(STORY_OPERATIONS.map((m) => m.operation.kind)).size,
      6
    );
    assert.ok(STORY_OPERATIONS[0].enemies.every((e) => e.kind !== 'mbt'));
    assert.ok(STORY_OPERATIONS[2].enemies.find((e) => e.kind === 'command'));
    assert.ok(
      STORY_OPERATIONS[4].enemies.every((e) => Array.isArray(e.runner))
    );
    for (const mission of STORY_OPERATIONS)
      for (const [i, stage] of mission.operation.stages.entries()) {
        assert.ok(stage.title && stage.instruction);
        assert.ok(mission.enemies.filter((e) => e.wave === i).length <= 2);
      }
  }
);
await check('A pace break finishes before the next phase can activate', () => {
  const d = new StageDirector(STORY_OPERATIONS[0].operation);
  assert.equal(d.tick(2, input({ contacts: 2 })), undefined);
  assert.equal(d.tick(0, input()), 'regroup');
  assert.equal(d.tick(1, input()), undefined);
  assert.equal(d.index, 0);
  assert.equal(d.tick(20, input()), 'advance');
  assert.equal(d.index, 1);
  assert.equal(d.tick(0, input()), 'regroup');
  assert.equal(d.startNext(), true);
  assert.equal(d.tick(1, input()), undefined);
  assert.equal(d.tick(0, input({ inZone: true })), 'win');
});
await check(
  'Holding a signal requires actual time in the circle and a clear zone',
  () => {
    const d = new StageDirector(STORY_OPERATIONS[3].operation);
    d.tick(0, input({ inZone: true }));
    d.startNext();
    d.tick(80, input({ contacts: 1 }));
    assert.equal(d.held, 0);
    d.tick(10, input({ inZone: true, contacts: 1 }));
    assert.equal(d.held, 10);
    assert.equal(d.tick(5, input({ inZone: true, contacts: 1 })), undefined);
    assert.equal(d.tick(0, input()), 'regroup');
  }
);
await check(
  'One runner reaching the gate is a failure, not an objective clear',
  () => {
    const d = new StageDirector(STORY_OPERATIONS[4].operation);
    d.tick(0, input({ inZone: true }));
    d.startNext();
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
    d.startNext();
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
          (_, i) => m.enemies.filter((e) => e.wave === i).length <= 3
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
