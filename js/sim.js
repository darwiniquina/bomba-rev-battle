// Game rules with no drawing or sound, so they can be tested in Node.
// The player and the rivals use the same Engine: a rival can only win by revving better.

export const SWEET = [0.8, 0.95];
export const PERFECT = [0.865, 0.925];
export const IDLE = 0.14;
// Frenzy: this many yellows in a row removes the rev limiter for a while.
export const FRENZY_COMBO = 3;
export const FRENZY_TIME = 4;
const FRENZY_COAST = 1.2; // endless frenzy ends this long after letting go
const FRENZY_RPM = 1.75;

export const BATTLE_TIME = 14;
export const KNOCKOUT_LEAD = 12;
// Rival skill per round. Each win or loss nudges the next rival by SKILL_NUDGE.
export const ROUND_SKILL = [0.24, 0.38, 0.5];
export const SKILL_NUDGE = 0.07;

export class Engine {
  // frenzy: 'none' (rivals), 'timed' (street battles) or 'endless' (camera mode: lasts while you keep revving)
  constructor(frenzyMode = 'none') {
    this.frenzyMode = frenzyMode;
    this.frenzy = 0; // seconds left
    this.rpm = IDLE;
    this.heat = 0;
    this.stalled = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.points = 0;
    this.throttle = false;
    this.pressPeak = 0;
    this.armed = true;
    this.sincePop = 9;
  }

  // Advances the engine and returns what happened: pop, early, late, stall, restart.
  update(dt, throttle) {
    const events = [];
    this.sincePop += dt;
    if (this.sincePop > 3) this.combo = 0;

    if (this.stalled > 0) {
      this.stalled -= dt;
      this.rpm = Math.max(0, this.rpm - 2.5 * dt);
      this.heat = Math.max(0.3, this.heat - 0.3 * dt);
      this.throttle = false;
      if (this.stalled <= 0) {
        this.stalled = 0;
        this.rpm = IDLE;
        this.armed = true;
        events.push({ type: 'restart' });
      }
      return events;
    }

    if (this.frenzy > 0) return this.updateFrenzy(dt, throttle, events);

    if (throttle && !this.throttle) this.pressPeak = this.rpm;
    if (!throttle && this.throttle) this.release(events);
    this.throttle = throttle;

    if (throttle) {
      this.rpm += (1.08 - this.rpm) * 2.6 * dt;
      this.pressPeak = Math.max(this.pressPeak, this.rpm);
      if (this.rpm >= 1) {
        this.rpm = 0.955; // rev limiter bounce
        this.heat += 0.016;
      }
    } else {
      this.rpm += (IDLE - this.rpm) * 2.4 * dt;
      this.heat -= 0.075 * dt;
    }
    if (this.rpm < 0.6) this.armed = true;

    this.heat = Math.max(0, this.heat + Math.max(0, this.rpm - 0.55) * 0.42 * dt);
    this.points += Math.max(0, this.rpm - 0.6) * 2 * dt;

    if (this.heat >= 1) {
      this.heat = 1;
      this.stalled = 2.4;
      this.combo = 0;
      events.push({ type: 'stall' });
    }
    return events;
  }

  updateFrenzy(dt, throttle, events) {
    this.throttle = throttle;
    this.sincePop = 0; // the combo survives the frenzy
    this.armed = false; // and letting go of it never counts as a miss
    this.rpm += throttle ? (FRENZY_RPM - this.rpm) * 1.5 * dt : (IDLE - this.rpm) * 1.6 * dt;
    this.heat = Math.max(0, this.heat - 0.15 * dt);
    this.points += Math.max(0, this.rpm - 0.6) * 2 * dt;
    if (throttle && this.frenzyMode === 'endless') this.frenzy = FRENZY_COAST;
    else this.frenzy -= dt;
    if (this.frenzy <= 0) {
      this.frenzy = 0;
      this.rpm = Math.min(this.rpm, 0.955);
      events.push({ type: 'frenzyEnd' });
    }
    return events;
  }

  release(events) {
    if (!this.armed) return;
    const peak = this.pressPeak;
    if (peak > SWEET[1]) {
      this.combo = 0;
      this.armed = false;
      events.push({ type: 'late' });
    } else if (peak >= SWEET[0]) {
      const perfect = peak >= PERFECT[0] && peak <= PERFECT[1];
      this.combo += 1;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      this.sincePop = 0;
      this.armed = false;
      this.heat += 0.045;
      const value = (1 + Math.min(this.combo - 1, 6) * 0.2) * (perfect ? 1.5 : 1);
      this.points += value;
      events.push({ type: 'pop', perfect, value, combo: this.combo });
      if (this.frenzyMode !== 'none' && this.combo % FRENZY_COMBO === 0) {
        this.frenzy = FRENZY_TIME;
        events.push({ type: 'frenzy' });
      }
    } else if (peak > 0.62) {
      this.combo = 0;
      events.push({ type: 'early' });
    }
  }

  // A tsinelas to the head: lose revs and rhythm.
  hit() {
    this.rpm = Math.min(this.rpm, 0.3);
    this.combo = 0;
    this.frenzy = 0;
    this.throttle = false;
  }
}

export const STYLES = {
  hothead: {
    name: 'BOY KALAMPAG',
    heatLimit: 0.93,
    intro: 'Hoy! Motor ba \'yan o blender?',
    win: 'Uwi ka na, boy!',
    lose: 'Mainit lang makina ko!',
  },
  bluffer: {
    name: 'TOTOY TAHIMIK',
    heatLimit: 0.78,
    intro: 'Sige lang... ikaw muna.',
    win: 'Sabi ko sa \'yo eh.',
    lose: 'Hindi ako ready nun.',
  },
  reader: {
    name: 'KUYA REDLINE',
    heatLimit: 0.8,
    intro: 'Kanina pa kita pinapakinggan.',
    win: 'Basa ko na galaw mo.',
    lose: 'Lakas mo, idol!',
  },
};

const gauss = (rng) => (rng() + rng() + rng() + rng() - 2) * 1.0;

// Rival brain. Each frame it looks at both engines, the lead and the clock,
// picks a mood, then works the throttle with human-like timing errors.
export class Rival {
  constructor(style, skill, rng = Math.random) {
    this.styleKey = style;
    this.style = STYLES[style];
    this.skill = skill;
    this.rng = rng;
    this.mood = 'pace';
    this.wait = 0.2 + rng() * 0.4;
    this.holding = false;
    this.redlineHold = 0;
    this.said = {};
    this.say = null; // set for one frame when the rival trash-talks
    this.aim();
  }

  bark(key, text) {
    if (this.said[key]) return;
    this.said[key] = true;
    this.say = text;
  }

  aim() {
    const sigma = (1 - this.skill) * (this.mood === 'push' ? 0.17 : 0.13);
    this.releaseAt = 0.885 + gauss(this.rng) * sigma;
  }

  chooseMood(me, foe, lead, timeLeft) {
    let limit = this.style.heatLimit;
    if (lead < -4) limit += 0.08;
    if (timeLeft < 3) limit = 1.1;

    if (this.mood === 'cool' && me.heat > limit - 0.3 && timeLeft > 3) return 'cool';
    if (me.heat > limit) return 'cool';
    if (foe.stalled > 0) {
      this.bark('stall', 'HAHAHA tumirik!');
      return 'push';
    }
    if (lead < -5) {
      this.bark('behind', 'Teka, seryoso na \'to!');
      return 'push';
    }
    if (this.styleKey === 'bluffer') {
      if (timeLeft > BATTLE_TIME * 0.6) return 'bluff';
      this.bark('surge', 'NGAYON NA!');
      return 'push';
    }
    if (this.styleKey === 'reader') {
      if (foe.heat > 0.75) {
        this.bark('read', 'Umiinit ka na, boss.');
        return 'pace';
      }
      return foe.combo >= 3 ? 'push' : 'pace';
    }
    return 'push';
  }

  think(dt, me, foe, lead, timeLeft) {
    this.say = null;
    if (me.stalled > 0) {
      this.holding = false;
      return false;
    }
    this.mood = this.chooseMood(me, foe, lead, timeLeft);

    if (this.holding) {
      if (me.rpm >= Math.min(this.releaseAt, 0.954)) {
        // Overshot aims sit on the limiter for a moment, like a late human release.
        this.redlineHold += dt;
        if (this.releaseAt < 0.954 || this.redlineHold > 0.2) this.letGo();
      }
    } else {
      this.wait -= dt;
      if (this.mood === 'cool') return false;
      if (this.wait <= 0 && me.rpm < 0.5) {
        this.holding = true;
        this.redlineHold = 0;
        this.aim();
      }
    }
    return this.holding;
  }

  letGo() {
    this.holding = false;
    const gap = { push: 0.32, pace: 0.5, bluff: 0.95, cool: 0.5 }[this.mood];
    this.wait = gap + this.rng() * (1 - this.skill) * 0.7;
  }
}

export const viewersFor = (hype) => Math.floor(8 * 10 ** (hype * 4.08));

export function rankFor(wins, peakViewers) {
  if (wins === 3 && peakViewers > 50000) return 'HARI NG KAMOTE';
  if (wins === 3) return 'ALAMAT NG BARANGAY';
  if (wins === 2) return 'SIKAT SA KANTO';
  if (wins === 1) return 'PWEDE NA';
  return 'TUMIRIK LANG';
}

// Turns twisting the phone (top edge toward you) into a throttle.
// It looks for changes of direction, so it needs no calibration and works at any holding angle.
export class TwistGrip {
  constructor() {
    this.on = false;
    this.turn = null; // furthest angle reached since the last change
  }

  // beta and gamma come from a deviceorientation event, screenAngle from screen.orientation.
  static pitch(beta, gamma, screenAngle) {
    const r = Math.PI / 180;
    const x = -Math.cos(beta * r) * Math.sin(gamma * r);
    const y = Math.sin(beta * r);
    const z = Math.cos(beta * r) * Math.cos(gamma * r);
    const up = y * Math.cos(screenAngle * r) + x * Math.sin(screenAngle * r);
    return Math.atan2(up, z) / r;
  }

  update(pitch, dt) {
    if (this.turn === null) this.turn = pitch;
    const moved = ((pitch - this.turn + 540) % 360) - 180;
    if (this.on) {
      if (moved > 0) this.turn = pitch;
      else if (moved < -6) this.flip(pitch);
    } else if (moved < 0) {
      this.turn = pitch;
    } else if (moved > 11) {
      this.flip(pitch);
    } else {
      this.turn += Math.min(moved, 5 * dt); // forget slow drift from walking around
    }
    return this.on;
  }

  flip(pitch) {
    this.on = !this.on;
    this.turn = pitch;
  }
}
