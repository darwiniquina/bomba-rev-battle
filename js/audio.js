// Every sound is synthesised here, so there are no audio files to load or license.

const CYCLES = 24; // engine cycles in each loop, so it doesn't sound like a repeating sample

const FRENZY_BOOST = 2.2; // higher is louder, but flattens every pipe into the same buzz

let ctx, master, boost, echo, noise, crowdGain;
let muted = false;

function noiseBuffer(seconds) {
  const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

// A loop of exhaust pulses, each slightly different from the last. See pipes.js for the settings.
function engineLoop(sound) {
  const sr = ctx.sampleRate;
  const len = Math.floor((sr * CYCLES) / sound.base);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  for (let c = 0; c < CYCLES; c++) {
    for (const [position, strength] of sound.pattern) {
      const start = Math.floor(((c + position + (Math.random() - 0.5) * 0.09 / sound.pattern.length) / CYCLES) * len);
      const amp = strength * (0.75 + Math.random() * 0.35);
      for (let i = 0; i < sr * 0.1; i++) {
        const t = i / sr;
        const v =
          Math.sin(2 * Math.PI * sound.body * t) * Math.exp(-t * sound.decay) +
          Math.sin(2 * Math.PI * sound.ring * t) * Math.exp(-t * sound.decay * 1.8) * 0.8 +
          (Math.random() * 2 - 1) * Math.exp(-t * sound.decay * 2.7) * sound.hiss;
        d[(start + i + len) % len] += v * amp * 0.5;
      }
    }
  }
  return buf;
}

function driveCurve(amount) {
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) curve[i] = Math.tanh((i / 511.5 - 1) * amount);
  return curve;
}

export function initAudio() {
  if (ctx) {
    ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  ctx.resume();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.75;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  // Frenzy pushes everything into this stage. It rounds off the peaks, so it gets
  // much louder but can never go past full scale.
  boost = ctx.createGain();
  boost.gain.value = 1 / 4;
  const ceiling = ctx.createWaveShaper();
  const curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / 2048 - 1) * 4, a = Math.abs(x);
    curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28));
  }
  ceiling.curve = curve;
  master.connect(limiter).connect(boost).connect(ceiling).connect(ctx.destination);

  // Short slapback: sound bouncing off the houses.
  echo = ctx.createDelay(0.5);
  echo.delayTime.value = 0.13;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.25;
  const wet = ctx.createGain();
  wet.gain.value = 0.3;
  echo.connect(feedback).connect(echo);
  echo.connect(wet).connect(master);

  noise = noiseBuffer(2);
  const crowd = ctx.createBufferSource();
  crowd.buffer = noise;
  crowd.loop = true;
  crowd.playbackRate.value = 0.6;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 650;
  band.Q.value = 1.1;
  crowdGain = ctx.createGain();
  crowdGain.gain.value = 0;
  crowd.connect(band).connect(crowdGain).connect(master);
  crowd.start();
}

export function setMuted(value) {
  muted = value;
  if (ctx) master.gain.setTargetAtTime(muted ? 0 : 0.75, ctx.currentTime, 0.02);
}

export function setFrenzyVolume(on) {
  if (ctx) boost.gain.setTargetAtTime((on ? FRENZY_BOOST : 1) / 4, ctx.currentTime, on ? 0.12 : 0.05);
}

export function pauseAudio(paused) {
  if (ctx) paused ? ctx.suspend() : ctx.resume();
}

export class EngineSound {
  constructor(sound, pitch = 1, pan = 0) {
    if (!ctx) return;
    this.sound = sound;
    this.pitch = pitch;
    this.src = ctx.createBufferSource();
    this.src.buffer = engineLoop(sound);
    this.src.loop = true;
    this.scream = ctx.createOscillator();
    this.scream.type = 'sawtooth';
    this.screamGain = ctx.createGain();
    this.screamGain.gain.value = 0;
    this.shaper = ctx.createWaveShaper();
    this.shaper.curve = driveCurve(sound.drive);
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    const honk = ctx.createBiquadFilter();
    honk.type = 'peaking';
    honk.frequency.value = sound.honk[0] * pitch;
    honk.gain.value = sound.honk[1];
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.src.connect(this.shaper);
    this.scream.connect(this.screamGain).connect(this.shaper);
    this.shaper.connect(this.tone).connect(honk).connect(this.gain);
    let out = this.gain;
    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      out = this.gain.connect(panner);
    }
    out.connect(master);
    out.connect(echo);
    this.src.start();
    this.scream.start();
  }

  set(rpm, throttle, volume = 1) {
    if (!this.src) return;
    const now = ctx.currentTime;
    const s = this.sound;
    const hz = (s.idle + rpm * s.range) * this.pitch;
    this.src.playbackRate.setTargetAtTime(hz / s.base, now, 0.015);
    this.scream.frequency.setTargetAtTime(hz * s.whine, now, 0.015);
    this.screamGain.gain.setTargetAtTime(Math.max(0, rpm - 0.35) * s.scream, now, 0.02);
    this.tone.frequency.setTargetAtTime(s.dark + rpm * (s.bright - s.dark) * (throttle ? 1 : 0.5), now, 0.03);
    const loud = rpm < 0.05 ? 0 : 0.07 + 0.6 * Math.min(rpm, 1) ** 1.7;
    this.gain.gain.setTargetAtTime(loud * volume * s.volume, now, 0.02);
  }

  stop() {
    if (!this.src) return;
    this.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    this.src.stop(ctx.currentTime + 0.6);
    this.scream.stop(ctx.currentTime + 0.6);
    this.src = null;
  }
}

function burst({ type = 'bandpass', from, to = from, q = 1, gain, time, delay = 0, wet = true }) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + time);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + time);
  src.connect(f).connect(g).connect(master);
  if (wet) g.connect(echo);
  src.start(t, Math.random());
  src.stop(t + time);
}

function tone({ type = 'sine', from, to = from, gain, time, delay = 0, attack = 0.005 }) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + time);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.001, t + time);
  o.connect(g).connect(master);
  g.connect(echo);
  o.start(t);
  o.stop(t + time);
}

export const sfx = {
  crowd(level) {
    if (ctx) crowdGain.gain.setTargetAtTime(level * 0.16, ctx.currentTime, 0.3);
  },
  pop(perfect, bang = { pitch: 1, gain: 1, crackles: 2 }) {
    const loud = bang.gain * (perfect ? 1.3 : 0.9);
    burst({ type: 'lowpass', from: 5200 * bang.pitch, to: 300 * bang.pitch, gain: loud, time: 0.22 });
    tone({ from: 150 * bang.pitch, to: 42 * bang.pitch, gain: loud * 0.77, time: 0.24 });
    const crackles = perfect ? Math.ceil(bang.crackles * 1.6) : bang.crackles;
    for (let i = 0; i < crackles; i++) {
      burst({ from: (1500 + Math.random() * 1500) * bang.pitch, gain: 0.5 * bang.gain, time: 0.05, delay: 0.1 + i * 0.06 + Math.random() * 0.03 });
    }
  },
  frenzy() {
    tone({ type: 'sawtooth', from: 180, to: 1400, gain: 0.3, time: 0.6, attack: 0.05 });
    burst({ from: 400, to: 6000, q: 0.8, gain: 0.7, time: 0.7 });
  },
  stall() {
    tone({ type: 'sawtooth', from: 160, to: 28, gain: 0.35, time: 0.7 });
    burst({ from: 3500, to: 5500, q: 0.7, gain: 0.35, time: 1.8, delay: 0.2 });
  },
  cheer(size = 1) {
    burst({ from: 700, to: 1500, q: 0.9, gain: 0.35 * size, time: 1.4 });
    for (let i = 0; i < 5; i++) {
      const f = 260 + Math.random() * 260;
      tone({ type: 'triangle', from: f, to: f * 1.5, gain: 0.07 * size, time: 0.8 + Math.random() * 0.5, delay: Math.random() * 0.25, attack: 0.15 });
    }
  },
  laugh() {
    for (let v = 0; v < 3; v++) {
      const f = 230 + v * 90;
      for (let i = 0; i < 5; i++) {
        tone({ type: 'triangle', from: f * 1.25, to: f * 0.85, gain: 0.09, time: 0.12, delay: 0.35 + v * 0.07 + i * 0.16, attack: 0.02 });
      }
    }
  },
  horn() {
    for (const delay of [0, 0.17]) {
      tone({ type: 'square', from: 415, gain: 0.13, time: delay ? 0.42 : 0.12, delay });
      tone({ type: 'square', from: 523, gain: 0.13, time: delay ? 0.42 : 0.12, delay });
    }
  },
  count(final) {
    tone({ type: 'square', from: final ? 880 : 440, gain: 0.14, time: final ? 0.4 : 0.14 });
  },
  warn() {
    tone({ type: 'triangle', from: 620, to: 1100, gain: 0.25, time: 0.3 });
  },
  whoosh() {
    burst({ from: 500, to: 2600, q: 2, gain: 0.35, time: 0.35, wet: false });
  },
  slap() {
    burst({ from: 2300, to: 700, q: 0.8, gain: 1.2, time: 0.09 });
    tone({ from: 320, to: 120, gain: 0.4, time: 0.09 });
  },
  whistle() {
    for (const delay of [0, 0.45]) {
      for (let i = 0; i < 9; i++) {
        tone({ from: 2850, to: 2550, gain: 0.14, time: 0.045, delay: delay + i * 0.038 });
      }
    }
  },
};
