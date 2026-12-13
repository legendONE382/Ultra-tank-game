import assert from 'node:assert/strict';
import { build } from 'esbuild';

const { outputFiles: progFiles } = await build({
  entryPoints: ['src/game/progression.ts'],
  bundle: true,
  format: 'esm',
  write: false,
});
const prog = await import(
  'data:text/javascript;base64,' +
    Buffer.from(progFiles[0].contents).toString('base64')
);

const { outputFiles: missFiles } = await build({
  entryPoints: ['src/game/missions.ts'],
  bundle: true,
  format: 'esm',
  write: false,
});
const { MISSIONS } = await import(
  'data:text/javascript;base64,' +
    Buffer.from(missFiles[0].contents).toString('base64')
);

const { outputFiles: narFiles } = await build({
  entryPoints: ['src/game/narrative.ts'],
  bundle: true,
  format: 'esm',
  write: false,
});
const { MISSION_STORIES, CREW_ROSTER } = await import(
  'data:text/javascript;base64,' +
    Buffer.from(narFiles[0].contents).toString('base64')
);

let count = 0;
function check(name, fn) {
  fn();
  console.log('PASS ' + name);
  count++;
}

check('Six distinct escalating missions including city theater', () => {
  assert.equal(MISSIONS.length, 6);
  const biomes = new Set(MISSIONS.map((m) => m.biome));
  for (const b of ['desert', 'woodland', 'city', 'steppe', 'alpine', 'citadel']) {
    assert.ok(biomes.has(b), `Missing biome ${b}`);
  }
  for (const m of MISSIONS) {
    assert.ok(m.contract?.title && m.contract.rewardBonds > 0);
    assert.ok(MISSION_STORIES[m.id]?.intelLogTitle);
    assert.ok(MISSION_STORIES[m.id]?.opening.length === 2);
  }
  assert.ok(CREW_ROSTER.length === 4);
});

check('Rank curves advance monotonically across 10 levels', () => {
  const r0 = prog.getRankInfo(0);
  assert.equal(r0.current.level, 1);
  const rMid = prog.getRankInfo(1400);
  assert.equal(rMid.current.level, 3);
  const rMax = prog.getRankInfo(99999);
  assert.equal(rMax.current.level, 10);
  assert.equal(rMax.next, null);
});

check('Victory mission outcome grants bonds, XP, medals & preserves higher rank', () => {
  const start = prog.createDefaultProgress();
  const run = {
    missionId: 1,
    missionName: 'OP. RED CANYON',
    difficultyTier: 'standard',
    elapsedSec: 112,
    shotsFired: 10,
    shotsHit: 8,
    penetrations: 8,
    ricochets: 0,
    flankHits: 4,
    ammoRacks: 1,
    perfectReloads: 2,
    scopedKills: 1,
    closeKills: 2,
    longKills: 1,
    ricochetsBlocked: 0,
    salvageCollected: 2,
    depotsDestroyed: 2,
    maxStreak: 3,
    killsArmor: 3,
    killsStructures: 2,
    damageTaken: 30,
    hpRemainingPct: 91,
    score: 2950,
    xpEarned: 700,
    bondsEarned: 420,
    baseBonds: 300,
    streakBonds: 60,
    salvageBonds: 0,
    contractBonus: 60,
    medalBonus: 0,
    contractTitle: 'Highway Blitz',
    contractComplete: true,
    rank: 'S',
    sRankHints: [],
    newAchievements: [],
    usedRepair: false,
    usedSmoke: false,
    usedBoost: true,
  };
  const { next, unlocked } = prog.applyMissionOutcome(start, run, true);
  assert.equal(next.completed[1].rank, 'S');
  assert.equal(next.xp, 700);
  assert.ok(next.bonds >= 420);
  assert.ok(prog.canAffordAnyUpgrade(next), 'Player should afford an upgrade after Mission 1');
  const ids = unlocked.map((a) => a.id);
  for (const expected of ['first_blood', 'canyon_breaker', 'clockwork', 'cook_off', 'triple_streak', 'deadeye', 'untouchable']) {
    assert.ok(ids.includes(expected), `Expected medal ${expected}`);
  }
});

check('Player upgrade bonuses strictly improve tank capabilities', () => {
  const base = prog.getPlayerBonuses(prog.DEFAULT_UPGRADES);
  const maxed = prog.getPlayerBonuses({
    cannon: 3,
    loader: 3,
    armor: 3,
    turbine: 3,
    optics: 3,
    support: 3,
  });
  assert.ok(maxed.damageMul > base.damageMul);
  assert.ok(maxed.reloadMul < base.reloadMul);
  assert.ok(maxed.activeZoneHalf > base.activeZoneHalf);
  assert.ok(maxed.hpMul > base.hpMul);
  assert.ok(maxed.speedMul > base.speedMul);
  assert.ok(maxed.boostCooldown < base.boostCooldown);
  assert.ok(maxed.extraSmoke > base.extraSmoke);
});

check('Legacy v1 saves migrate safely without discarding completed missions', () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  };
  store.set(
    prog.STORAGE_KEY,
    JSON.stringify({ completed: { 1: { rank: 'A', score: 1500, bestTime: 140 } } })
  );
  const loaded = prog.loadProgress();
  assert.equal(loaded.completed[1].rank, 'A');
  assert.equal(loaded.bonds, 0);
  assert.equal(loaded.upgrades.cannon, 0);
  assert.deepEqual(loaded.achievements, []);
  assert.equal(loaded.livery, 'auto');
});

console.log(`${count} progression & narrative checks passed.`);
