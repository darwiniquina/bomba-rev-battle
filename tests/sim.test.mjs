// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine, Rival, STYLES, BATTLE_TIME, KNOCKOUT_LEAD, SWEET, IDLE, ROUND_SKILL, TwistGrip } from '../js/sim.js';

const DT = 1 / 60;
const FIGHTS = 400;

function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A simulated person: aims for the zone, misses by `error`, rests when hot.
function person(error, rng) {
  let hold = false, aim = 0.88, wait = 0.3, resting = false;
  return (e) => {
    if (e.heat > 0.85) resting = true;
    if (e.heat < 0.6) resting = false;
    wait -= DT;
    if (hold && e.rpm >= Math.min(aim, 0.954)) { hold = false; wait = 0.35 + rng() * 0.2; }
    else if (!hold && !resting && wait <= 0 && e.rpm < 0.5) {
      hold = true;
      aim = 0.88 + (rng() + rng() + rng() + rng() - 2) * error;
    }
    return hold;
  };
}

function fight(style, skill, makePlayer, seed) {
  const rng = seeded(seed);
  const p = new Engine(), r = new Engine();
  const ai = new Rival(style, skill, rng), play = makePlayer(rng);
  for (let t = BATTLE_TIME; t > 0; t -= DT) {
    p.update(DT, play(p));
    r.update(DT, ai.think(DT, r, p, r.points - p.points, t));
    if (Math.abs(p.points - r.points) >= KNOCKOUT_LEAD) break;
  }
  return p.points > r.points;
}

function winRate(style, skill, makePlayer) {
  let wins = 0;
  for (let i = 0; i < FIGHTS; i++) wins += fight(style, skill, makePlayer, i * 7919 + 1);
  return wins / FIGHTS;
}


test('difficulty table', () => {
  const players = {
    sharp: (r) => person(0.05, r),
    casual: (r) => person(0.13, r),
    holdForever: () => () => true,
    idle: () => () => false,
  };
  for (const style of Object.keys(STYLES)) {
    const rows = {};
    for (const [name, make] of Object.entries(players)) {
      rows[name] = ROUND_SKILL.map((s) => winRate(style, s, make));
    }
    console.log(style, JSON.stringify(rows));
    assert.ok(rows.sharp[0] > 0.75, 'a sharp player should usually beat round 1');
    assert.ok(rows.sharp[2] > 0.3, 'round 3 must be beatable');
    assert.ok(rows.casual[0] > 0.35, 'round 1 should be fair to casual players');
    assert.ok(rows.casual[2] < rows.casual[0], 'round 3 should be harder than round 1');
    assert.ok(Math.max(...rows.holdForever) < 0.25, 'holding the throttle must not be a winning plan');
    assert.ok(Math.max(...rows.idle) === 0, 'doing nothing must lose');
  }
});

test('releasing in the zone pops, overshooting does not', () => {
  const pressUntil = (target) => {
    const e = new Engine();
    while (e.rpm < target) e.update(DT, true);
    return e.update(DT, false).map((x) => x.type);
  };
  assert.deepEqual(pressUntil((SWEET[0] + SWEET[1]) / 2), ['pop']);
  assert.deepEqual(pressUntil(0.96), ['late']);
  assert.deepEqual(pressUntil(0.7), ['early']);
});

test('the limiter bounce cannot be farmed for pops', () => {
  const e = new Engine();
  for (let i = 0; i < 90; i++) e.update(DT, true);
  assert.deepEqual(e.update(DT, false).map((x) => x.type), ['late']);
});

test('overheating stalls the engine, then it restarts', () => {
  const e = new Engine();
  const seen = [];
  for (let i = 0; i < 60 * 8 && !seen.includes('restart'); i++) {
    for (const x of e.update(DT, !seen.includes('stall'))) seen.push(x.type);
  }
  assert.deepEqual(seen, ['stall', 'restart']);
  assert.equal(e.rpm, IDLE);
});

test('twist grip: twist to rev, twist back to release, ignore drift', () => {
  const grip = new TwistGrip();
  const move = (from, to, seconds) => {
    const n = Math.round(seconds / DT);
    for (let i = 1; i <= n; i++) grip.update(from + ((to - from) * i) / n, DT);
    return grip.on;
  };
  assert.equal(move(80, 80, 0.5), false);
  assert.equal(move(80, 105, 0.2), true);
  assert.equal(move(105, 105, 1), true, 'holding the twist keeps revving');
  assert.equal(move(105, 82, 0.2), false);
  assert.equal(move(82, 107, 0.2), true, 'works again right away');
  assert.equal(move(107, 80, 0.2), false);
  assert.equal(move(80, 100, 6), false, 'slow drift must not rev');
});

test('twist pitch reads the same in portrait and both landscapes', () => {
  assert.ok(Math.abs(TwistGrip.pitch(90, 0, 0) - 90) < 0.01);
  assert.ok(Math.abs(TwistGrip.pitch(60, 0, 0) - 60) < 0.01);
  assert.ok(Math.abs(TwistGrip.pitch(0, -60, 90) - 60) < 0.01);
  assert.ok(Math.abs(TwistGrip.pitch(0, 60, 270) - 60) < 0.01);
});
