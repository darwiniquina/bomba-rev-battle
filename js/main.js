import { Engine, Rival, STYLES, BATTLE_TIME, KNOCKOUT_LEAD, ROUND_SKILL, SKILL_NUDGE, viewersFor, rankFor } from './sim.js';
import { initAudio, setMuted, setFrenzyVolume, pauseAudio, EngineSound, sfx } from './audio.js';
import { camera, cameraProblem } from './camera.js';
import { PIPES, OPEN_PIPE } from './pipes.js';
import * as art from './art.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const g = canvas.getContext('2d');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const STEP = 1 / 60;

const CHAT = {
  idle: ['ano meron dyan?', 'yan na ba yun?', 'low bat na ako bilisan mo', 'first!', 'taga saan to?'],
  loud: ['BOMBAHIN MO PA!!', 'gising na buong barangay', 'yung tambutso mas mahal pa sa motor', 'may pasok pa ako bukas pls', 'mas malakas pa sa paputok', 'tulog na anak ko kuya', 'share ko to sa GC', 'rinig hanggang kabilang bayan', 'hindi na nakatulog si lola', 'pa-shoutout lods', 'certified kamote', 'nahulog yung pinggan namin'],
  perfect: ['SWABE!!', 'ang linis nun ah', 'ulitin mo yun lods', 'sarap sa tenga (hindi)'],
  stall: ['HAHAHAHA tumirik', 'tulak mo na yan', 'sayang load ko', 'may mekaniko ba dito'],
  rival: ['uy may humahamon!', 'LABAN NA YAN', 'pusta ko sa bagong dating', 'video mo video mo!'],
  win: ['IDOL!!!', 'uwian na, may nanalo na', 'lodi talaga'],
  lose: ['awit lods', 'bawi next life', 'nilampaso ka'],
  tita: ['HAHAHA si tita', 'pikon na si tita', 'headshot sana'],
  tanod: ['TAKBOOO', 'ay may tanod', 'wala akong nakita', 'delete ko na video'],
};
const NAMES = ['boy_tambutso', 'aling.nena', 'jepoy.mio', 'kantoboy99', 'tita_baby', 'mang.vulcanizing', 'bossing_tricycle', 'chix.ni.lakay', 'puyat101', 'kapitan_tulog'];

let W = 1280, H = 720, scale = 1, portrait = false;
let hy = 288, half = 330, dash; // horizon height, half the street's width, handlebar position
let street, G;
let crowd = [], particles = [], rings = [], shouts = [];
let time = 0, shake = 0, shownViewers = 0, twistShown = 0;
// Private browsing can block storage; the game just forgets things then.
function saved(key, value) {
  try {
    if (value !== undefined) localStorage.setItem(key, value);
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

let playerSound = null, rivalSound = null;
let pipe = PIPES.find((p) => p.id === saved('bomba-pipe')) ?? OPEN_PIPE; // picked in the menu, used in both modes

// ---------- Input ----------
const pointers = new Set(), keys = new Set();
const REV_KEYS = ['Space', 'ArrowUp', 'KeyW', 'Enter'];
const throttleHeld = () => pointers.size > 0 || keys.size > 0 || (camera.on && camera.twisting);
const playing = () => G.phase !== 'title' && G.phase !== 'end';
const riding = () => G.phase === 'ride'; // camera mode: just you and the motor

canvas.addEventListener('pointerdown', (e) => pointers.add(e.pointerId));
for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, (e) => pointers.delete(e.pointerId));
window.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('keydown', (e) => {
  if (!playing() || !REV_KEYS.includes(e.code)) return;
  e.preventDefault();
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
const letGoOfEverything = () => { pointers.clear(); keys.clear(); };
window.addEventListener('blur', letGoOfEverything);
document.addEventListener('visibilitychange', () => {
  letGoOfEverything();
  pauseAudio(document.hidden);
});

// ---------- Layout ----------
const RIVAL_Z = 0.5; // where a challenger stops, right in front of your wheel
const at = (x, y, z) => art.project({ cx: W / 2, hy }, x, y, z);

function resize() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
  portrait = w < h;
  const fit = portrait ? w / 560 : h / 720;
  W = w / fit;
  H = h / fit;
  scale = fit * dpr;
  hy = H * (portrait ? 0.37 : 0.4);
  half = portrait ? 190 : 330;
  dash = { W, H, cy: portrait ? H * 0.7 : H - 112, reach: portrait ? 222 : 330 };
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  street = art.buildStreet(W, H, hy, half, scale);
  $('hint').style.top = portrait ? `${(dash.cy + 118) * fit}px` : '66px';
  makeCrowd();
}

function makeCrowd() {
  const n = portrait ? 30 : 46;
  crowd = [];
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1;
    const behind = i % 5 < 2; // some gather behind the rival, the rest line the road
    const z = behind ? 1 + Math.random() * 0.7 : 0.5 + Math.random() ** 1.4 * 0.9;
    let spot = behind ? Math.random() * 0.8 * half : (0.5 + Math.random() * 0.38) * half;
    if (!behind) spot = Math.max(78, Math.min(spot, (W / 2 - 24) * z));
    crowd.push({
      look: art.makePerson(), side, z,
      spot: side * spot,
      wants: 0.05 + 0.85 * (i / n), // how loud it must be before this person comes out
      x: side * (half + 10),
      pace: 90 + Math.random() * 70,
      walking: 0, flash: 0,
    });
  }
  crowd.sort((a, b) => b.z - a.z);
}

// ---------- Game flow ----------
function freshGame(phase) {
  const order = Object.keys(STYLES).sort(() => Math.random() - 0.5);
  return {
    phase, t: 0, round: 0, order, wins: 0, nudge: 0,
    hype: 0.04, peak: 0, excite: 0, laugh: 0, pops: 0,
    player: new Engine(phase === 'ride' ? 'endless' : 'timed'), frenzies: 0, nextBang: 0, duck: 0, blast: 0, fire: 0,
    rival: null, tita: null, bubble: null, nextChat: 1, limiterBuzz: 0,
    clock: 0, count: 0, tanodZ: null, freeTime: 7,
  };
}

function setPhase(phase) {
  G.phase = phase;
  G.t = 0;
}

// 'free' starts a street game, 'ride' starts camera mode.
function begin(phase) {
  document.activeElement?.blur();
  letGoOfEverything();
  G = freshGame(phase);
  particles = []; rings = []; shouts = [];
  shownViewers = 0;
  playerSound?.stop();
  rivalSound?.stop();
  rivalSound = null;
  stopPreview();
  playerSound = new EngineSound(pipe.sound);
  $('title').hidden = $('end').hidden = true;
  $('hud').hidden = $('menu').hidden = false;
  $('battle').hidden = true;
  $('hud').classList.toggle('solo', riding());
  $('rideControls').hidden = !riding();
  $('hint').textContent = '';
  $('banner').classList.remove('show');
  $('comments').replaceChildren();
  navigator.wakeLock?.request('screen').catch(() => {}); // twisting never touches the screen
  makeCrowd();
}

// ---------- Tambutso picker ----------
let preview = null;

function choosePipe(next) {
  pipe = next;
  for (const button of $('pipes').children) button.setAttribute('aria-pressed', button.dataset.pipe === pipe.id);
}

function stopPreview() {
  if (!preview) return;
  clearInterval(preview.timer);
  preview.sound.stop();
  preview = null;
}

// Two quick revs and a bang, so you can hear a pipe before you ride with it.
function playPreview() {
  initAudio();
  stopPreview();
  const engine = G.player;
  const sound = new EngineSound(pipe.sound);
  let t = 0;
  preview = { sound, timer: setInterval(() => {
    t += 0.03;
    const throttle = t < 0.5 || (t > 0.85 && t < 1.4);
    engine.rpm += throttle ? (1 - engine.rpm) * 0.14 : (0.14 - engine.rpm) * 0.08;
    sound.set(engine.rpm, throttle);
    if (Math.abs(t - 1.41) < 0.015) sfx.pop(true, pipe.bang);
    if (t > 2.3) stopPreview();
  }, 30) };
}

function openMenu(message = '') {
  G = freshGame('title');
  particles = []; rings = []; shouts = [];
  $('hud').hidden = $('menu').hidden = $('rideControls').hidden = $('end').hidden = true;
  $('title').hidden = false;
  say(message);
}

// Leaves any game or ride, from the Menu button or when the camera fails.
function leaveToMenu(message = '') {
  camera.stop();
  setFrenzyVolume(false);
  playerSound?.stop();
  rivalSound?.stop();
  playerSound = rivalSound = null;
  sfx.crowd(0);
  letGoOfEverything();
  openMenu(message);
}

function banner(text, seconds = 1.4) {
  const el = $('banner');
  el.textContent = text;
  el.style.setProperty('--hold', `${seconds}s`);
  el.classList.remove('show');
  void el.offsetWidth; // restart the animation
  el.classList.add('show');
}

let recentChat = [];
function chat(kind) {
  const text = pick(CHAT[kind].filter((t) => !recentChat.includes(t))) ?? pick(CHAT[kind]);
  recentChat = [...recentChat, text].slice(-5);
  const li = document.createElement('li');
  const name = document.createElement('b');
  name.textContent = pick(NAMES);
  li.append(name, text);
  const list = $('comments');
  list.append(li);
  while (list.children.length > (innerHeight < 460 ? 3 : 4)) list.firstChild.remove();
}

function addHype(amount) {
  G.hype = clamp01(G.hype + (amount > 0 ? amount * (1.15 - G.hype) : amount));
}

function shout(x, y, text, color, size = 40) {
  shouts.push({ x: Math.max(120, Math.min(W - 120, x)), y, text, color, size, age: 0, life: 0.8, tilt: (Math.random() - 0.5) * 0.3 });
}

function bringRival() {
  const style = G.order[G.round];
  const skill = clamp01(ROUND_SKILL[G.round] + G.nudge);
  G.rival = { style, engine: new Engine(), ai: new Rival(style, skill), x: 0, z: 4.2, duck: 0, ducks: false };
  G.tita = null;
  rivalSound = new EngineSound(OPEN_PIPE.sound, [1.14, 0.88, 1.02][G.round], 0.2);
  setPhase('arrive');
  sfx.horn();
  banner('MAY HUMAHAMON!', 1.7);
  $('hint').textContent = '';
  chat('rival');
}

function startBattle() {
  setPhase('battle');
  G.clock = BATTLE_TIME;
  for (const e of [G.player, G.rival.engine]) {
    e.points = 0;
    e.stalled = 0;
    e.frenzy = 0; // everyone starts the battle fresh
    e.heat = Math.min(e.heat, 0.25);
  }
  G.titaAt = G.round > 0 ? BATTLE_TIME - 4 - Math.random() * 4 : -1;
  $('rivalName').textContent = STYLES[G.rival.style].name;
  $('battle').hidden = false;
  sfx.count(true);
  banner('BOMBA!', 0.9);
}

const lead = () => (G.phase === 'battle' ? G.player.points - G.rival.engine.points : 0);

function endBattle() {
  const won = lead() > 0;
  const knockout = Math.abs(lead()) >= KNOCKOUT_LEAD;
  setPhase('result');
  G.wins += won ? 1 : 0;
  G.nudge += won ? SKILL_NUDGE : -SKILL_NUDGE;
  addHype(won ? 0.22 : -0.14);
  G.excite = 1;
  G.bubble = { text: STYLES[G.rival.style][won ? 'lose' : 'win'], life: 2.4 };
  $('battle').hidden = true;
  banner(won ? (knockout ? 'NILAMPASO MO!' : 'PANALO KA!') : (knockout ? 'NILAMPASO KA!' : 'TALO KA!'), 2);
  sfx.cheer(won ? 1.2 : 0.7);
  if (!won) sfx.laugh();
  chat(won ? 'win' : 'lose');
  chat(won ? 'win' : 'lose');
}

function finish() {
  setPhase('end');
  setFrenzyVolume(false);
  playerSound.stop();
  rivalSound?.stop();
  sfx.crowd(0);
  const best = Number(saved('bomba-best')) || 0;
  if (G.peak > best) saved('bomba-best', G.peak);
  $('rank').textContent = rankFor(G.wins, G.peak);
  $('endViewers').textContent = G.peak.toLocaleString('en');
  $('endWins').textContent = `${G.wins} / 3`;
  $('endCombo').textContent = G.player.bestCombo;
  $('best').textContent = G.peak > best ? 'New record on this phone. Hindi proud ang mga kapitbahay.' : `Your record: ${best.toLocaleString('en')} viewers`;
  if (!navigator.userAgent.includes('Mobile')) $('best').textContent = $('best').textContent.replace('phone', 'device');
  $('hud').hidden = $('menu').hidden = true;
  $('end').hidden = false;
  $('again').focus({ preventScroll: true });
}

// ---------- Tita and her tsinelas ----------
const WIND_UP = 1.15, FLIGHT = 0.45;

function callTita(target) {
  G.tita = { t: 0, target, landed: false };
  sfx.warn();
  if (target === 'player') {
    banner('TSINELAS! BITAW!', 1.5);
    $('hint').textContent = 'Let go of the throttle to duck';
  }
}

function updateTita(dt) {
  const tita = G.tita;
  if (!tita) return;
  const before = tita.t;
  tita.t += dt;
  if (before < WIND_UP && tita.t >= WIND_UP) {
    sfx.whoosh();
    if (tita.target === 'rival') G.rival.ducks = Math.random() < 0.35 + G.rival.ai.skill;
  }
  if (!tita.landed && tita.t >= WIND_UP + FLIGHT) {
    tita.landed = true;
    const engine = tita.target === 'player' ? G.player : G.rival?.engine;
    const spot = shoutSpot(tita.target === 'player');
    if (engine?.throttle) {
      engine.hit();
      tita.hit = true;
      pointers.clear();
      keys.clear();
      sfx.slap();
      sfx.laugh();
      shout(spot.x, spot.y, 'APOY!', '#fff', 46);
      G.laugh = 1.6;
      if (tita.target === 'player') { addHype(-0.05); buzz(120); shake = 30; }
      chat('tita');
    } else {
      shout(spot.x, spot.y, 'ILAG!', '#3ddc97', 38);
      if (tita.target === 'player') addHype(0.04);
    }
    if (tita.target === 'player') $('hint').textContent = '';
  }
  if (tita.t > WIND_UP + FLIGHT + 0.9) G.tita = null;
}

// Riders drop their heads while the tsinelas is in the air, if they let go in time.
function duckTarget(target, engine) {
  const t = G.tita;
  return t && t.target === target && t.t > WIND_UP && t.t < WIND_UP + FLIGHT + 0.25 && !engine.throttle ? 1 : 0;
}

const buzz = (pattern) => { try { navigator.vibrate?.(pattern); } catch { /* not supported */ } };

// ---------- Simulation ----------
function rivalPipe() {
  const r = G.rival, p = at(r.x, 0, r.z);
  return { x: p.x + art.RIVAL_PIPE.x * p.s, y: p.y + art.RIVAL_PIPE.y * p.s, s: p.s };
}

function flame(power) {
  const p = rivalPipe();
  for (let i = 0; i < 10 + power * 14; i++) {
    const v = (110 + Math.random() * 300) * (0.6 + power * 0.5) * (p.s / 2);
    const a = -0.55 + (Math.random() - 0.5) * 0.8;
    particles.push({
      kind: 'fire', x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      size: (10 + Math.random() * 22 * (0.7 + power * 0.5)) * (p.s / 2), age: 0, life: 0.16 + Math.random() * 0.26,
    });
  }
}

function smoke(x, y, size, amount) {
  if (Math.random() > amount) return;
  particles.push({
    kind: 'smoke', x, y, vx: (Math.random() - 0.5) * 60, vy: -50 - Math.random() * 60,
    size: size * (0.7 + Math.random() * 0.6), age: 0, life: 0.9 + Math.random() * 0.9,
  });
}

// Where words pop up: yours low on the left, the rival's beside their head.
const shoutSpot = (isPlayer) => (isPlayer ? { x: W * (portrait ? 0.3 : 0.23), y: hy + (portrait ? 215 : 130) } : { x: W * (portrait ? 0.76 : 0.68), y: hy - 10 });

function react(events, isPlayer) {
  const spot = shoutSpot(isPlayer);
  for (const e of events) {
    if (e.type === 'frenzy') startFrenzy();
    if (e.type === 'pop') {
      const power = clamp01(e.value / 3);
      sfx.pop(e.perfect, isPlayer ? pipe.bang : OPEN_PIPE.bang);
      const word = isPlayer && e.combo > 2 ? `BOMBA x${e.combo}!` : e.perfect ? 'SWABE!' : pick(['BOMBA!', 'BRAAAP!', 'TAKTAK!']);
      shout(spot.x, spot.y, word, e.perfect ? '#ffd23f' : '#ff8a3c', 34 + power * 22);
      G.excite = Math.min(1, G.excite + 0.45);
      addHype(isPlayer ? 0.022 * e.value : 0.008);
      if (isPlayer) {
        shake = Math.max(shake, (9 + power * 9) * pipe.power);
        G.blast = Math.min(1, (0.7 + power * 0.3) * pipe.power);
        G.pops++;
        buzz(e.perfect ? [35, 25, 60] : 40);
        if (e.perfect && Math.random() < 0.4) chat('perfect');
        if (e.combo % 5 === 0) sfx.cheer(0.8);
      } else {
        shake = Math.max(shake, 6);
        flame(power);
      }
    } else if (e.type === 'stall') {
      sfx.stall();
      sfx.laugh();
      G.laugh = 2.2;
      shout(spot.x, spot.y, 'TUMIRIK!', '#ff5d5d', 44);
      if (isPlayer) { addHype(-0.1); chat('stall'); buzz([90, 60, 90]); }
    } else if (isPlayer && (e.type === 'late' || e.type === 'early')) {
      shout(spot.x, spot.y, e.type === 'late' ? 'SOBRA!' : 'BITIN!', '#cfc8ee', 28);
    }
  }
}

function startFrenzy() {
  G.frenzies++;
  G.nextBang = 0;
  banner('UNLI BOMBA!', 1.5);
  sfx.frenzy();
  if (!riding()) sfx.cheer(1.2);
  buzz([60, 30, 60, 30, 140]);
}

// While it lasts: louder, non-stop backfires, and the view shakes apart.
function frenzyEffects(dt) {
  const e = G.player, on = e.frenzy > 0;
  setFrenzyVolume(on);
  G.fire = ease(G.fire, on ? 0.45 + 0.55 * clamp01(e.rpm - 0.6) : 0, 7, dt);
  if (!on || !e.throttle) return;
  shake = Math.max(shake, 11);
  G.blast = Math.max(G.blast, 0.7);
  G.nextBang -= dt;
  if (G.nextBang <= 0) {
    G.nextBang = 0.16 + Math.random() * 0.22;
    G.blast = 1;
    sfx.pop(false, pipe.bang);
    buzz(45);
  }
  if (!riding()) {
    G.excite = 1;
    addHype(0.05 * dt);
  }
}

function playerEffects(dt) {
  const e = G.player;
  frenzyEffects(dt);
  shake = Math.max(shake, clamp01((e.rpm - 0.5) * 2) * 5 * pipe.power);
  G.blast = Math.max(0, G.blast - dt * 4);
  if (e.throttle && e.rpm > 0.94) G.blast = Math.max(G.blast, 0.35 * pipe.power);
  if (riding() && e.throttle && e.rpm > 0.94 && time > G.limiterBuzz) { buzz(20); G.limiterBuzz = time + 0.07; }
  if (e.stalled > 0) smoke(W / 2 + (Math.random() - 0.5) * 150, dash.cy + 70, 34, 0.4);
  else smoke(Math.random() < 0.5 ? -10 : W + 10, H * 0.8, 40, e.rpm * 0.12);
}

function rivalEffects(dt) {
  const r = G.rival, e = r.engine, p = rivalPipe();
  const loud = clamp01((e.rpm - 0.5) * 2);
  if (loud > 0 && Math.random() < loud * dt * 14) rings.push({ x: p.x, y: p.y, r: 10 * p.s, a: loud });
  if (e.stalled > 0) smoke(p.x - 40 * p.s, p.y, 14 * p.s, 0.35);
  else smoke(p.x, p.y, 7 * p.s, 0.03 + e.rpm * 0.2);
  if (e.throttle && e.rpm > 0.94 && Math.random() < 0.3) flame(-0.7);
}

const ease = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));

function step(dt) {
  time += dt;
  G.t += dt;
  G.excite = Math.max(0, G.excite - dt * 0.9);
  G.laugh = Math.max(0, G.laugh - dt);
  shake = Math.max(0, shake - dt * 38);
  updatePhase(dt);

  if (riding()) updateRide(dt);
  else if (playing()) {
    const canRev = G.phase !== 'tanod';
    react(G.player.update(dt, canRev && throttleHeld()), true);
    playerEffects(dt);
    twistShown = ease(twistShown, G.player.throttle ? 1 : 0, 24, dt);
    if (G.player.throttle && G.player.rpm > 0.94 && time > G.limiterBuzz) { buzz(20); G.limiterBuzz = time + 0.07; }
    addHype((G.player.rpm > 0.6 ? (G.player.rpm - 0.6) * 0.045 : 0) * dt);
    G.hype = Math.max(0.03, G.hype - (G.phase === 'free' && G.player.rpm < 0.4 ? 0.014 : 0.006) * dt);
    if (G.phase !== 'tanod') G.peak = Math.max(G.peak, viewersFor(G.hype));
    playerSound?.set(G.player.rpm, G.player.throttle);
    sfx.crowd(G.hype * (0.6 + G.excite * 0.7));
    G.duck = ease(G.duck, duckTarget('player', G.player), 22, dt);
    chatter(dt);
    updateTita(dt);
  }
  updateRival(dt);
  updateCrowd(dt);

  for (const p of particles) {
    p.age += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'smoke') p.size += 24 * dt;
  }
  particles = particles.filter((p) => p.age < p.life).slice(-170);
  for (const r of rings) { r.r += 430 * dt; r.a -= 1.7 * dt; }
  rings = rings.filter((r) => r.a > 0);
  for (const s of shouts) s.age += dt;
  shouts = shouts.filter((s) => s.age < s.life).slice(-5);
  if (G.bubble && (G.bubble.life -= dt) <= 0) G.bubble = null;
}

function updateRide(dt) {
  const e = G.player;
  for (const event of e.update(dt, throttleHeld())) {
    if (event.type === 'frenzy') startFrenzy();
    if (event.type !== 'pop') continue;
    G.pops++;
    sfx.pop(event.perfect, pipe.bang);
    G.blast = pipe.power * (event.perfect ? 1 : 0.75);
    shake = Math.max(shake, 13 * pipe.power);
    buzz(event.perfect ? [35, 25, 60] : 40);
  }
  e.heat = 0; // rev as long as you like
  G.hype = 0;
  playerEffects(dt);
  twistShown = ease(twistShown, e.throttle ? 1 : 0, 24, dt);
  playerSound?.set(e.rpm, e.throttle);
  $('hint').textContent = G.frenzies ? '' : G.pops ? 'Yellow 3x in a row for unli bomba' : `${camera.hasTwist ? 'Twist back' : 'Hold'} to rev, let go in the yellow`;
}

function chatter(dt) {
  G.nextChat -= dt;
  if (G.nextChat > 0) return;
  G.nextChat = 2.6 - G.hype * 1.8 + Math.random();
  chat(G.phase === 'tanod' ? 'tanod' : G.hype > 0.3 ? 'loud' : 'idle');
}

function updatePhase(dt) {
  if (G.phase === 'free') {
    if (G.round === 0 && !G.frenzies && !G.tita) {
      $('hint').textContent = G.pops ? 'Yellow 3x in a row for unli bomba' : 'Hold to rev, let go in the yellow';
    } else if (!G.tita) $('hint').textContent = '';
    if (G.round > 0 && !G.titaDone && G.t > 2.6) { G.titaDone = true; callTita('player'); }
    // Being loud attracts a challenger sooner.
    const wait = G.freeTime + (G.hype < 0.2 ? 6 : 0);
    if (G.t > wait && !G.tita) bringRival();
  } else if (G.phase === 'arrive') {
    if (G.t > 1 && !G.introDone) {
      G.introDone = true;
      G.bubble = { text: STYLES[G.rival.style].intro, life: 2.1 };
    }
    if (G.t > 2.6) { setPhase('ready'); G.count = 0; }
  } else if (G.phase === 'ready') {
    const n = Math.floor(G.t / 0.6);
    if (n >= G.count && G.count < 3) {
      banner(['ISA...', 'DALAWA...', 'TATLO...'][G.count], 0.65);
      sfx.count(false);
      G.count++;
    }
    if (G.t > 1.8) startBattle();
  } else if (G.phase === 'battle') {
    G.clock -= dt;
    if (G.titaAt > 0 && G.clock < G.titaAt) { G.titaAt = -1; callTita(Math.random() < 0.6 ? 'player' : 'rival'); }
    if (G.clock <= 0 || Math.abs(lead()) >= KNOCKOUT_LEAD) endBattle();
  } else if (G.phase === 'result' && G.t > 2.5) {
    G.round++;
    G.introDone = G.titaDone = false;
    G.tita = null;
    $('hint').textContent = '';
    if (G.round < 3) {
      setPhase('free');
      G.freeTime = 4.5 + Math.random() * 3.5;
    } else {
      setPhase('tanod');
      G.tanodZ = 3.6;
      sfx.whistle();
      banner('MAY TANOD! TAKBO!', 2.6);
    }
  } else if (G.phase === 'tanod') {
    G.tanodZ = Math.max(0.42, G.tanodZ - 0.95 * dt);
    if (G.t > 1.8 && !G.whistled) { G.whistled = true; sfx.whistle(); }
    if (G.t > 3.8) finish();
  }
}

function updateRival(dt) {
  const r = G.rival;
  if (!r) return;
  let throttle = false;
  if (G.phase === 'arrive') {
    r.z = ease(r.z, RIVAL_Z, 2.6, dt); // rides at you from the far end of the street
    throttle = Math.sin(G.t * 9) > 0.2;
  } else if (G.phase === 'ready') {
    r.z = ease(r.z, RIVAL_Z, 6, dt);
  } else if (G.phase === 'battle') {
    throttle = r.ai.think(dt, r.engine, G.player, -lead(), G.clock);
    if (r.ai.say) G.bubble = { text: r.ai.say, life: 1.7 };
    const t = G.tita;
    if (r.ducks && t?.target === 'rival' && t.t > WIND_UP + FLIGHT * 0.5 && !t.landed) throttle = false;
  } else if (G.phase !== 'result' && G.phase !== 'end') {
    r.z = Math.max(0.24, r.z - 0.34 * dt); // squeezes past you on the right
    r.x += 330 * dt;
    if (at(r.x, 0, r.z).x > W + 60 / r.z) {
      G.rival = null;
      rivalSound?.stop();
      rivalSound = null;
      return;
    }
  }
  react(G.phase === 'battle' ? r.engine.update(dt, throttle) : (r.engine.update(dt, throttle), []), false);
  rivalEffects(dt);
  r.duck = ease(r.duck, duckTarget('rival', r.engine), 22, dt);
  rivalSound?.set(G.phase === 'free' ? 0.6 : r.engine.rpm, throttle, 0.75 * Math.min(1, RIVAL_Z / r.z));
}

function updateCrowd(dt) {
  const running = G.phase === 'tanod' || G.phase === 'end';
  for (const c of crowd) {
    const here = !running && G.hype > c.wants;
    const gap = (here ? c.spot : c.side * (half + 10)) - c.x;
    c.walking = Math.abs(gap) > 3 ? Math.sign(gap) : 0;
    if (c.walking) c.x += Math.sign(gap) * Math.min(Math.abs(gap), c.pace * (running ? 2.4 : 1) * dt);
    c.filming = here && !c.walking && c.look.films && G.hype > c.wants + 0.05;
    c.flash = Math.max(0, c.flash - dt * 4);
    if (c.filming && !calm && Math.random() < dt * 0.16) c.flash = 1;
  }
}

// ---------- Drawing ----------
// Runs `draw` with the origin on the ground at that spot in the street, at the right size.
function placed(x, z, draw) {
  const p = at(x, 0, z);
  g.save();
  g.translate(p.x, p.y);
  g.scale(p.s, p.s);
  draw();
  g.restore();
}

function render(dt) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.setTransform(scale, 0, 0, scale, 0, 0);
  const power = calm ? 0 : Math.min(17, shake);
  g.save();
  // Your head: shaken by the engine, dropping when you duck
  g.translate(Math.sin(time * 83) * power, Math.cos(time * 71) * power * 0.7 - G.duck * 62);

  if (camera.on) {
    const shade = g.createLinearGradient(0, hy, 0, H);
    shade.addColorStop(0, 'rgba(10,11,38,0)');
    shade.addColorStop(1, 'rgba(10,11,38,.6)');
    g.fillStyle = shade;
    g.fillRect(-30, hy, W + 60, H);
  } else {
    art.drawStreet(g, street, G.hype, time);
    const star = at(0, 196, 1.35);
    art.drawParol(g, star.x, star.y, 20, time);
  }
  drawHeadlight();

  const tita = G.tita;
  const window = { x: W / 2 - (portrait ? 178 : 430), y: hy - (portrait ? 118 : 96), k: portrait ? 1.15 : 1.5 };
  if (tita) {
    const up = clamp01(Math.min(tita.t * 5, (WIND_UP + FLIGHT + 0.9 - tita.t) * 5));
    g.save();
    g.translate(window.x, window.y);
    g.scale(window.k, window.k);
    art.drawTita(g, 0, 0, up, time, tita.t > WIND_UP);
    g.restore();
  }

  // Far to near, so people behind the rival stay behind the rival
  const scene = (riding() ? [] : crowd)
    .filter((c) => Math.abs(c.x) < half + 8)
    .map((c) => ({ z: c.z, draw: () => {
      g.globalAlpha = clamp01((half + 8 - Math.abs(c.x)) / 26); // stepping out of a doorway
      placed(c.x, c.z, () => art.drawPerson(g, c.look, { x: 0, y: 0, walking: c.walking, filming: c.filming, flash: c.flash, excited: G.excite, laughing: G.laugh > 0 && !c.filming }, time));
      g.globalAlpha = 1;
    } }));
  if (G.rival) {
    const r = G.rival;
    scene.push({ z: r.z, draw: () => placed(r.x, r.z, () => art.drawRival(g, art.RIVAL_BIKES[r.style], { rpm: r.engine.rpm, heat: r.engine.heat, duck: r.duck }, time)) });
  }
  if (G.tanodZ !== null) scene.push({ z: G.tanodZ, draw: () => placed(0, G.tanodZ, () => art.drawTanod(g, time)) });
  scene.sort((a, b) => b.z - a.z).forEach((s) => s.draw());

  if (G.phase === 'tanod' && !calm) {
    const red = Math.floor(G.t * 5) % 2;
    art.glow(g, red ? 0 : W, hy, W * 0.7, red ? '255,40,40' : '50,90,255', 0.5);
  }
  for (const r of rings) {
    g.beginPath();
    g.arc(r.x, r.y, r.r, 0, Math.PI * 2);
    g.strokeStyle = `rgba(255,255,255,${r.a * 0.3})`;
    g.lineWidth = 5;
    g.stroke();
  }
  drawParticles('fire');
  g.restore();

  if (G.fire > 0.02) art.drawFrenzy(g, W, H, W / 2, hy, G.fire * (calm ? 0.5 : 1), time);
  if (G.blast > 0) {
    art.glow(g, W, H * 0.9, W * 0.42 + 120, '255,110,25', G.blast * 0.75);
    art.glow(g, 0, H * 0.9, W * 0.3 + 80, '255,110,25', G.blast * 0.45);
  }
  const e = G.player;
  art.drawCockpit(g, dash, { ...pipe.look, ...art.PLAYER_SKIN }, { rpm: e.rpm, twist: twistShown, blast: G.blast, hype: G.hype, stalled: e.stalled > 0 }, time);
  art.drawGauge(g, W / 2, dash.cy, 84, e, time, { maxRpm: pipe.maxRpm, showHeat: !riding() });
  drawParticles('smoke');
  if (tita) drawFlyingTsinelas(tita, window);

  for (const s of shouts) art.drawShout(g, s);
  if (G.rival && G.bubble) art.drawBubble(g, at(G.rival.x, 0, G.rival.z).x, hy - (portrait ? 118 : 100), G.bubble.text, W);
  if (G.phase === 'tanod') {
    // Flashlight in your face
    g.fillStyle = `rgba(255,252,232,${clamp01((G.t - 2.7) / 1)})`;
    g.fillRect(0, 0, W, H);
  }
  if (playing() && !riding()) updateHud(dt);
}

function drawHeadlight() {
  const top = dash.cy - 90, far = at(0, 0, 1.6).y;
  const beam = g.createLinearGradient(0, top, 0, far);
  beam.addColorStop(0, `rgba(255,248,210,${0.16 + G.player.rpm * 0.22})`);
  beam.addColorStop(1, 'rgba(255,248,210,0)');
  g.beginPath();
  g.moveTo(W / 2 - 60, top + 60);
  g.lineTo(W / 2 - 230, far);
  g.lineTo(W / 2 + 230, far);
  g.lineTo(W / 2 + 60, top + 60);
  g.fillStyle = beam;
  g.fill();
}

function drawFlyingTsinelas(tita, window) {
  const hand = { x: window.x + 22 * window.k, y: window.y - 46 * window.k };
  const t = clamp01((tita.t - WIND_UP) / FLIGHT);
  if (t === 0) return art.drawTsinelas(g, hand.x, hand.y, Math.sin(time * 26) * 0.5, window.k);
  const after = tita.t - WIND_UP - FLIGHT;
  const spin = Math.min(tita.t - WIND_UP, FLIGHT) * 13;
  if (tita.target === 'rival') {
    if (after > 0.3) return;
    const to = at(G.rival?.x ?? 0, 130, RIVAL_Z);
    return art.drawTsinelas(g, hand.x + (to.x - hand.x) * t, hand.y + (to.y - hand.y) * t - Math.sin(t * Math.PI) * 50 + Math.max(0, after) * 300, spin, 1.8);
  }
  // Coming at your face: it grows as it nears, and passes overhead if you duck
  if (after > (tita.hit ? 0.55 : 0)) return;
  const k = window.k + t ** 3 * 9;
  const over = G.duck * t ** 4 * H * 0.75;
  art.drawTsinelas(g, hand.x + (W / 2 - hand.x) * t, hand.y + (hy + 60 - hand.y) * t - over + Math.max(0, after) ** 2 * 1500, spin, k);
}

function drawParticles(kind) {
  for (const p of particles) {
    if (p.kind !== kind) continue;
    const left = 1 - p.age / p.life;
    if (kind === 'smoke') {
      g.beginPath();
      g.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      g.fillStyle = `rgba(190,184,214,${left * 0.2})`;
      g.fill();
    } else {
      art.glow(g, p.x, p.y, p.size * (0.5 + left) * 1.5, left > 0.75 ? '255,205,90' : left > 0.4 ? '255,115,25' : '230,40,15', left * 0.5);
    }
  }
}

function updateHud(dt) {
  shownViewers = ease(shownViewers, viewersFor(G.hype), 3, dt);
  $('viewers').textContent = Math.round(shownViewers).toLocaleString('en');
  if (G.phase !== 'battle') return;
  $('clock').textContent = Math.max(0, Math.ceil(G.clock));
  $('tug').style.transform = `scaleX(${clamp01(0.5 + lead() / (KNOCKOUT_LEAD * 2))})`;
}

// ---------- Buttons ----------
function say(text) {
  $('problem').textContent = text;
  $('endProblem').textContent = text;
}

async function playWithCamera(button) {
  initAudio();
  say('');
  button.disabled = true;
  try {
    if (!camera.on) await camera.start();
    begin('ride');
  } catch (error) {
    camera.stop();
    say(cameraProblem(error));
  } finally {
    button.disabled = false;
  }
}

function playInStreet() {
  initAudio();
  say('');
  begin('free');
}

$('start').addEventListener('click', playInStreet);
$('startCamera').addEventListener('click', (e) => playWithCamera(e.currentTarget));
$('again').addEventListener('click', playInStreet);
$('swap').addEventListener('click', (e) => playWithCamera(e.currentTarget));
$('menu').addEventListener('click', () => leaveToMenu());
$('toMenu').addEventListener('click', () => openMenu());
for (const p of PIPES) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.pipe = p.id;
  button.textContent = p.name;
  button.addEventListener('click', () => {
    choosePipe(p);
    saved('bomba-pipe', p.id);
    playPreview();
  });
  $('pipes').append(button);
}
$('flip').addEventListener('click', async (e) => {
  const button = e.currentTarget;
  button.blur();
  button.disabled = true;
  try {
    await camera.flip();
  } catch (error) {
    leaveToMenu(cameraProblem(error));
  } finally {
    button.disabled = false;
  }
});
$('mute').addEventListener('click', (e) => {
  const muted = e.currentTarget.getAttribute('aria-pressed') !== 'true';
  e.currentTarget.setAttribute('aria-pressed', muted);
  e.currentTarget.textContent = muted ? 'Sound off' : 'Sound on';
  e.currentTarget.blur();
  setMuted(muted);
});
const GAME_URL = 'https://darwiniquina.github.io/bomba-rev-battle/'; // must match invite-qr.svg

async function shareOrCopy(button, text, url) {
  const label = button.textContent;
  try {
    if (navigator.share) return await navigator.share({ text, url });
    await navigator.clipboard.writeText(`${text} ${url}`);
    button.textContent = 'Copied!';
  } catch (error) {
    if (error.name === 'AbortError') return;
    button.textContent = 'Sharing is blocked here';
  }
  button.disabled = true;
  setTimeout(() => { button.textContent = label; button.disabled = false; }, 1600);
}

for (const button of document.querySelectorAll('.invite')) {
  button.addEventListener('click', () => { stopPreview(); $('invite').showModal(); });
}
$('closeInvite').addEventListener('click', () => $('invite').close());
$('invite').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }); // tap outside
$('sendInvite').addEventListener('click', (e) => shareOrCopy(e.currentTarget, 'Pabilisan at palakasan ng bomba! Laro tayo:', GAME_URL));
$('share').addEventListener('click', (e) => shareOrCopy(
  e.currentTarget,
  `${rankFor(G.wins, G.peak)}! ${G.peak.toLocaleString('en')} viewers, ${G.wins}/3 panalo sa BOMBA: Rev Battle.`,
  GAME_URL,
));

// ---------- Loop ----------
let last = 0, owed = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  owed += dt;
  while (owed >= STEP) { step(STEP); owed -= STEP; }
  render(dt);
  requestAnimationFrame(frame);
}

G = freshGame('title');
choosePipe(pipe);
resize();
window.addEventListener('resize', resize);
// Fonts load in the background so slow data can't hold up the game. Repaint the store signs once they're here.
window.addEventListener('load', () => document.fonts?.load(`12px ${art.SIGN_FONT}`).then(resize, () => {}));
requestAnimationFrame((now) => { last = now; frame(now); });

// Open the page with #debug to inspect or fast-forward the game from the console.
if (location.hash === '#debug') window.bomba = { get game() { return G; }, get crowd() { return crowd; }, camera, keys, get pipe() { return pipe.id; }, get previewing() { return !!preview; }, step, render };
