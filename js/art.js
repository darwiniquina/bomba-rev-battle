// All drawing. Coordinates are "street units": main.js scales them to the screen.
import { SWEET, FRENZY_COMBO } from './sim.js';

const TAU = Math.PI * 2;
export const SIGN_FONT = '"Bungee", Impact, sans-serif';
export const BODY_FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function seeded(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function poly(g, pts, fill) {
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}

function line(g, pts, color, width) {
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = 'round';
  g.stroke();
}

function disc(g, x, y, r, fill) {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fillStyle = fill;
  g.fill();
}

// Soft lights are drawn once per colour and stamped, which is much cheaper than shadowBlur.
const glowCache = {};
export function glow(g, x, y, r, rgb, alpha) {
  if (alpha <= 0.01 || r <= 0) return;
  let c = glowCache[rgb];
  if (!c) {
    c = glowCache[rgb] = document.createElement('canvas');
    c.width = c.height = 128;
    const cg = c.getContext('2d');
    const grad = cg.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, `rgba(${rgb},1)`);
    grad.addColorStop(0.35, `rgba(${rgb},.38)`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    cg.fillStyle = grad;
    cg.fillRect(0, 0, 128, 128);
  }
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = Math.min(1, alpha);
  g.drawImage(c, x - r, y - r, r * 2, r * 2);
  g.restore();
}

// ---------- Street ----------
// First-person view down the road. z is depth: things at z = 1 are drawn at normal size, z = 2 at half.

const EYE = 100; // rider's eye height, just under a standing adult's
export const project = (view, x, y, z) => ({ x: view.cx + x / z, y: view.hy + (EYE - y) / z, s: 1 / z });

const WALLS = ['#3d4a6b', '#5b3f58', '#2f5a5e', '#6a4a3c', '#46406e', '#3f5a45'];
const SIGNS = ['ALING BEBANG', 'VULCANIZING', 'LOAD NA DITO', 'PISO WIFI', 'ICE TUBIG'];
const MARGIN = 90; // spare edge so shaking and ducking never show a gap
const POSTS = [0.95, 1.75, 2.9];

// Paints everything that never moves onto one canvas; returns the lights that do change.
export function buildStreet(W, H, hy, half, scale) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((W + MARGIN * 2) * scale);
  canvas.height = Math.ceil((H + MARGIN * 2) * scale);
  const g = canvas.getContext('2d');
  g.scale(scale, scale);
  g.translate(MARGIN, MARGIN);
  const rnd = seeded(4711);
  const view = { cx: W / 2, hy };
  const quad = (pts, fill) => poly(g, pts.flatMap(([x, y, z]) => { const p = project(view, x, y, z); return [p.x, p.y]; }), fill);
  const wire = (a, b, sag, color, width) => {
    const p = project(view, ...a), q = project(view, ...b);
    g.beginPath();
    g.moveTo(p.x, p.y);
    g.quadraticCurveTo((p.x + q.x) / 2, (p.y + q.y) / 2 + sag, q.x, q.y);
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke();
  };

  const sky = g.createLinearGradient(0, -MARGIN, 0, hy);
  sky.addColorStop(0, '#0a0b26');
  sky.addColorStop(0.55, '#241a4d');
  sky.addColorStop(1, '#8a3f62');
  g.fillStyle = sky;
  g.fillRect(-MARGIN, -MARGIN, W + MARGIN * 2, H + MARGIN * 2);
  for (let i = 0; i < 80; i++) {
    g.globalAlpha = 0.2 + rnd() * 0.6;
    disc(g, rnd() * W, rnd() * (hy - 60), 0.6 + rnd() * 1.1, '#fff');
  }
  g.globalAlpha = 1;
  disc(g, view.cx + 74, hy - 205, 20, '#ffeec2');
  disc(g, view.cx + 66, hy - 209, 18, '#1b1541');

  // Road
  const road = g.createLinearGradient(0, hy, 0, H);
  road.addColorStop(0, '#5a4a6b');
  road.addColorStop(0.25, '#3a3352');
  road.addColorStop(1, '#17142c');
  g.fillStyle = road;
  g.fillRect(-MARGIN, hy + 20, W + MARGIN * 2, H);
  for (let i = 0; i < 60; i++) {
    const p = project(view, (rnd() * 2 - 1) * half, 0, 0.32 + rnd() ** 2 * 3);
    g.globalAlpha = 0.16;
    g.beginPath();
    g.ellipse(p.x, p.y, (14 + rnd() * 34) * p.s, (1.5 + rnd() * 3) * p.s, 0, 0, TAU);
    g.fillStyle = i % 3 ? '#0b0920' : '#8d84a8';
    g.fill();
  }
  g.globalAlpha = 1;

  // House closing the far end of the street
  quad([[-half - 60, 0, 4.4], [-half - 60, 210, 4.4], [half + 60, 210, 4.4], [half + 60, 0, 4.4]], '#2a2148');
  quad([[-half - 80, 208, 4.4], [0, 330, 4.4], [half + 80, 208, 4.4]], '#3a2c55');

  // Houses down both sides, far to near
  const windows = [];
  for (let i = 12; i >= 0; i--) {
    for (const side of [-1, 1]) {
      const near = 0.32 + i * 0.32, far = near + 0.315;
      const at = (f) => near + (far - near) * f;
      const x = side * half, lip = side * (half - 24);
      const h = 168 + rnd() * 78;
      const n = i * 2 + (side > 0 ? 1 : 0);
      quad([[x, 0, near], [x, h, near], [x, h, far], [x, 0, far]], WALLS[n % WALLS.length]);
      quad([[x, 0, near], [x, 70, near], [x, 70, far], [x, 0, far]], 'rgba(20,18,40,.38)');
      for (let r = 1; r < 5; r++) {
        const a = project(view, x, r * 14, near), b = project(view, x, r * 14, far);
        line(g, [a.x, a.y, b.x, b.y], 'rgba(255,255,255,.06)', 1);
      }
      for (const f of [0.14, 0.58]) {
        const frame = (pad) => [[x, h - 66 - pad, at(f) - pad / 900], [x, h - 30 + pad, at(f) - pad / 900], [x, h - 30 + pad, at(f + 0.28) + pad / 900], [x, h - 66 - pad, at(f + 0.28) + pad / 900]];
        quad(frame(3), '#14122c');
        const c = project(view, x, h - 48, at(f + 0.14));
        windows.push({
          pts: frame(0).flatMap((q) => { const p = project(view, ...q); return [p.x, p.y]; }),
          x: c.x, y: c.y, s: c.s, wakeAt: rnd() * 0.75, warm: rnd() > 0.35,
        });
      }
      if (n % 3 === 1) {
        // Sari-sari store: lit opening, sachets and an awning
        quad([[x, 18, at(0.1)], [x, 62, at(0.1)], [x, 62, at(0.9)], [x, 18, at(0.9)]], '#ffd98a');
        const snacks = ['#e2483d', '#2f9e6b', '#f2a72e', '#3b7dd8', '#e86fa4'];
        for (let k = 0; k < 10; k++) quad([[x, 46, at(0.13 + k * 0.075)], [x, 60, at(0.13 + k * 0.075)], [x, 60, at(0.18 + k * 0.075)], [x, 46, at(0.18 + k * 0.075)]], snacks[k % 5]);
        quad([[x, 86, at(0.05)], [lip, 66, at(0.05)], [lip, 66, at(0.95)], [x, 86, at(0.95)]], '#d8342b');
      } else {
        quad([[x, 0, at(0.38)], [x, 62, at(0.38)], [x, 62, at(0.62)], [x, 0, at(0.62)]], n % 2 ? '#2f6f73' : '#8a4b33');
      }
      // Yero eaves hanging over the street
      quad([[x, h + 16, near], [lip, h - 6, near], [lip, h - 6, far], [x, h + 16, far]], n % 2 ? '#7a4634' : '#56607c');
      quad([[lip, h - 6, near], [lip, h - 11, near], [lip, h - 11, far], [lip, h - 6, far]], 'rgba(10,8,26,.7)');
      if (i > 0 && i < 7 && (i + (side > 0 ? 1 : 0)) % 2) {
        // Shop sign facing the rider
        const p = project(view, side * (half - 30), 118, near);
        g.save();
        g.translate(p.x, p.y);
        g.scale(p.s, p.s);
        g.fillStyle = ['#d8342b', '#1d4fd7', '#17905f'][n % 3];
        g.fillRect(-32, -13, 64, 26);
        g.strokeStyle = '#ffd23f';
        g.lineWidth = 2;
        g.strokeRect(-32, -13, 64, 26);
        g.fillStyle = '#fff3c9';
        g.textAlign = 'center';
        g.font = `10px ${SIGN_FONT}`;
        g.fillText(SIGNS[n % SIGNS.length], 0, 4, 58);
        g.restore();
      }
    }
  }

  // Posts and the famous spaghetti wires
  const lamps = [];
  for (const side of [-1, 1]) {
    const px = side * (half - 14);
    for (let k = POSTS.length - 1; k >= 0; k--) {
      const z = POSTS[k];
      const foot = project(view, px, 0, z), top = project(view, px, 262, z);
      line(g, [foot.x, foot.y, top.x, top.y], '#1a1631', 9 * foot.s);
      line(g, [top.x - 26 * top.s, top.y + 12 * top.s, top.x + 26 * top.s, top.y + 12 * top.s], '#1a1631', 6 * top.s);
      lamps.push(project(view, px - side * 22, 246, z));
    }
    for (let k = 0; k < 9; k++) {
      const y = 262 - k * 7;
      const stops = [0.3, ...POSTS, 4.3];
      for (let j = 1; j < stops.length; j++) wire([px, y, stops[j - 1]], [px, y, stops[j]], (12 + rnd() * 26) / stops[j - 1], '#120f26', 1 + 0.8 / stops[j]);
    }
  }
  for (let k = 0; k < 5; k++) {
    wire([-half + 14, 255 - k * 9, 0.95], [half - 14, 250 - rnd() * 30, 1.75], 26 + rnd() * 20, '#120f26', 1.6);
  }

  // Banderitas strung across the road
  const flags = ['#ff4d4d', '#ffd23f', '#3ddc97', '#4aa8ff', '#ff7ac6'];
  [3.2, 2.3, 1.6, 1.1, 0.78].forEach((z, row) => {
    const y = (t) => 222 - Math.sin(t * Math.PI) * 34;
    wire([-half, 222, z], [half, 222, z], 68 / z, 'rgba(255,255,255,.4)', 1);
    const n = Math.floor(half / 11);
    for (let i = 1; i < n; i++) {
      const t = i / n, p = project(view, -half + t * half * 2, y(t), z);
      poly(g, [p.x - 7 * p.s, p.y, p.x + 7 * p.s, p.y, p.x, p.y + 17 * p.s], flags[(i + row) % flags.length]);
    }
  });

  return { canvas, windows, lamps, scale };
}

export function drawStreet(g, street, hype, time) {
  const { canvas, windows, lamps, scale } = street;
  g.drawImage(canvas, -MARGIN, -MARGIN, canvas.width / scale, canvas.height / scale);
  for (const w of windows) {
    const lit = clamp01((hype - w.wakeAt) * 9);
    if (!lit) continue;
    g.globalAlpha = lit;
    poly(g, w.pts, w.warm ? '#ffcf70' : '#a9e4ff');
    g.globalAlpha = 1;
    glow(g, w.x, w.y, 46 * w.s, w.warm ? '255,190,90' : '120,200,255', lit * 0.3);
  }
  for (const l of lamps) {
    glow(g, l.x, l.y, 125 * l.s, '255,160,70', 0.46 + Math.sin(time * 23) * 0.015);
    disc(g, l.x, l.y, 5 * l.s, '#fff0c8');
  }
}

// A parol (star lantern) hung over the middle of the street.
export function drawParol(g, x, y, r, time) {
  const colors = ['#ff4d6d', '#ffd23f', '#3ddc97', '#4aa8ff', '#ff8c42'];
  line(g, [x, y - r - 30, x, y - r], '#120f26', 1.5);
  glow(g, x, y, r * 3, '255,180,120', 0.4 + 0.12 * Math.sin(time * 4));
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * TAU) / 5, b = TAU / 10;
    const color = colors[(i + Math.floor(time * 3)) % 5];
    poly(g, [
      x, y,
      x + Math.cos(a - b) * r * 0.45, y + Math.sin(a - b) * r * 0.45,
      x + Math.cos(a) * r, y + Math.sin(a) * r,
      x + Math.cos(a + b) * r * 0.45, y + Math.sin(a + b) * r * 0.45,
    ], color);
  }
  disc(g, x, y, r * 0.2, '#fff6d8');
}

// ---------- People ----------

const SKIN = ['#a86b43', '#8f5836', '#c08457', '#b47648', '#75472c'];
const SHIRTS = ['#ff5d5d', '#ffd23f', '#3ddc97', '#4aa8ff', '#ff7ac6', '#f2f0ea', '#ff9142', '#9d7bff'];
const SHORTS = ['#26305c', '#7c2f3f', '#2a5148', '#3a3a48', '#5a4a80'];

export function makePerson(rnd = Math.random) {
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const kid = rnd() < 0.18;
  return {
    skin: pick(SKIN), shirt: pick(SHIRTS), shorts: pick(SHORTS),
    hair: rnd() < 0.15 ? '#c98b3a' : '#17121f',
    look: kid ? 'kid' : pick(['jersey', 'sando', 'shirt', 'long', 'shirtOnHead', 'cap']),
    size: (kid ? 0.68 : 0.94) + rnd() * 0.12,
    films: rnd() < 0.68,
    phase: rnd() * TAU,
    number: Math.floor(rnd() * 30) + 1,
  };
}

// state: { x, y, walking (-1, 0, 1), filming, excited 0..1, laughing, flash 0..1 }
export function drawPerson(g, p, s, time) {
  const k = p.size;
  const step = s.walking ? Math.sin(time * 11 + p.phase) : 0;
  const jump = s.excited > 0.3 && !s.walking ? Math.abs(Math.sin(time * 9 + p.phase)) * 11 * s.excited : 0;
  const bounce = Math.sin(time * 5 + p.phase) * 1.2;
  g.fillStyle = 'rgba(8,6,24,.35)';
  g.beginPath();
  g.ellipse(s.x, s.y, 17 * k, 4 * k, 0, 0, TAU);
  g.fill();
  g.save();
  g.translate(s.x, s.y - jump);
  g.scale(k, k);
  g.rotate(s.walking * 0.05);

  line(g, [-6, -36, -7 + step * 9, -3], p.skin, 7);
  line(g, [6, -36, 7 - step * 9, -3], p.skin, 7);
  line(g, [-10 + step * 9, -1, -3 + step * 9, -1], '#1f8fd6', 3.5);
  line(g, [4 - step * 9, -1, 11 - step * 9, -1], '#1f8fd6', 3.5);
  poly(g, [-12, -48, 12, -48, 13 - step * 3, -23, 1, -23, 0, -32, -1, -23, -13 - step * 3, -23], p.shorts);

  const by = bounce;
  poly(g, [-13, -82 + by, 13, -82 + by, 12, -42, -12, -42], p.shirt);
  if (p.look === 'jersey') {
    g.fillStyle = 'rgba(255,255,255,.9)';
    g.font = `15px ${SIGN_FONT}`;
    g.textAlign = 'center';
    g.fillText(p.number, 0, -57 + by);
  } else if (p.look === 'sando') {
    poly(g, [-6, -83 + by, 6, -83 + by, 0, -72 + by], p.skin);
  }
  const sleeve = p.look === 'jersey' || p.look === 'sando' ? p.skin : p.shirt;

  // Arms
  const wave = Math.sin(time * 10 + p.phase) * 5;
  const phoneY = -108 + by;
  if (s.filming) {
    line(g, [-12, -77 + by, -20, -90 + by, -7, phoneY + 4], p.skin, 6);
    line(g, [12, -77 + by, 21, -90 + by, 8, phoneY + 4], p.skin, 6);
  } else if (s.laughing) {
    line(g, [-12, -77 + by, -20, -62, -4, -56], p.skin, 6);
    line(g, [12, -77 + by, 26, -84, 38, -88 + wave], p.skin, 6);
  } else if (s.excited > 0.3) {
    line(g, [-12, -77 + by, -21, -94, -19 + wave, -116], p.skin, 6);
    line(g, [12, -77 + by, 21, -94, 19 + wave, -116], p.skin, 6);
  } else {
    line(g, [-12, -77 + by, -17, -61, -14 - step * 7, -46], p.skin, 6);
    line(g, [12, -77 + by, 17, -61, 14 + step * 7, -46], p.skin, 6);
  }
  line(g, [-12, -78 + by, -15, -71 + by], sleeve, 8);
  line(g, [12, -78 + by, 15, -71 + by], sleeve, 8);

  // Head
  const hy = -95 + by;
  if (p.look === 'long') poly(g, [-12, hy - 6, 12, hy - 6, 14, hy + 20, -14, hy + 20], p.hair);
  g.fillStyle = p.skin;
  g.fillRect(-4, hy + 6, 8, 9);
  disc(g, 0, hy, 12, p.skin);
  g.beginPath();
  g.arc(0, hy - 1, 12.6, Math.PI, TAU);
  g.fillStyle = p.hair;
  g.fill();
  if (p.look === 'cap') {
    g.beginPath();
    g.arc(0, hy - 3, 13, Math.PI, TAU);
    g.fillStyle = '#e2483d';
    g.fill();
    g.fillRect(-15, hy - 5, 30, 4);
  } else if (p.look === 'shirtOnHead') {
    g.beginPath();
    g.arc(0, hy - 2, 14, Math.PI * 0.95, TAU * 1.025);
    g.fillStyle = '#f2f0ea';
    g.fill();
    poly(g, [10, hy - 6, 20, hy + 12, 12, hy + 12], '#d9d6cf');
  }
  disc(g, -4, hy + 1, 1.6, '#1b1220');
  disc(g, 4, hy + 1, 1.6, '#1b1220');
  g.beginPath();
  if (s.laughing || s.excited > 0.3) g.ellipse(0, hy + 6, 4, 3.4, 0, 0, TAU);
  else g.ellipse(0, hy + 6, 2.6, 1, 0, 0, TAU);
  g.fillStyle = '#4a1620';
  g.fill();

  if (s.filming) {
    g.fillStyle = '#0d0b18';
    g.fillRect(-13, phoneY - 8, 26, 15);
    disc(g, 8, phoneY - 1, 2.6, '#fff');
  }
  g.restore();
  if (s.filming) glow(g, s.x + 8 * k, s.y - jump + (phoneY - 1) * k, 20 + s.flash * 75, '225,238,255', 0.75 + s.flash * 0.25);
}

// ---------- Bikes ----------

export const PLAYER_SKIN = { skin: '#a86b43', skinDark: '#8a5433' };
export const RIVAL_BIKES = {
  hothead: { main: '#ff8a1f', trim: '#2b1a10', glow: '255,70,40', shirt: '#27242f', skin: '#8f5836', cap: '#e2483d' },
  bluffer: { main: '#17b890', trim: '#f4f1e8', glow: '40,255,170', shirt: '#9d7bff', skin: '#c08457', cap: null },
  reader: { main: '#7a3cff', trim: '#ff5fd2', glow: '220,60,255', shirt: '#ff5d5d', skin: '#75472c', cap: '#111018' },
};

export const RIVAL_PIPE = { x: 40, y: -44 };

// A rival seen head-on. The origin is the ground under the front wheel.
export function drawRival(g, look, s, time) {
  const { rpm, heat, duck } = s;
  const buzz = rpm * 1.1;
  g.fillStyle = 'rgba(5,4,18,.5)';
  g.beginPath();
  g.ellipse(0, 0, 46, 7, 0, 0, TAU);
  g.fill();
  glow(g, 0, -4, 62 + rpm * 26, look.glow, 0.5 + rpm * 0.45);
  g.save();
  g.translate(Math.sin(time * 91) * buzz, Math.cos(time * 77) * buzz);

  // Rear tyre and pipe behind everything
  g.fillStyle = '#0c0a18';
  g.fillRect(-9, -44, 18, 42);
  line(g, [14, -30, RIVAL_PIPE.x, RIVAL_PIPE.y], '#a7abc0', 12);
  disc(g, RIVAL_PIPE.x, RIVAL_PIPE.y, 9, heat > 0.5 ? '#ff5a2c' : '#c9cbd8');
  disc(g, RIVAL_PIPE.x, RIVAL_PIPE.y, 5, '#0c0a18');

  // Rider
  const low = duck * 24, nod = rpm > 0.6 ? Math.sin(time * 34) * 1.4 : 0;
  for (const k of [-1, 1]) {
    line(g, [k * 9, -66, k * 31, -57], '#2b3566', 15);
    line(g, [k * 31, -55, k * 30, -8], look.skin, 8);
    line(g, [k * 28, -3, k * 34, -2], '#ffd23f', 6);
  }
  poly(g, [-23, -113 + low, 23, -113 + low, 15, -60, -15, -60], look.shirt);
  for (const k of [-1, 1]) {
    line(g, [k * 21, -109 + low, k * 40, -98 + low * 0.5], look.shirt, 11);
    line(g, [k * 40, -98 + low * 0.5, k * 37, -88], look.skin, 8);
  }
  const hy = -130 + low * 1.3 + nod;
  g.fillStyle = look.skin;
  g.fillRect(-5, hy + 9, 10, 11);
  disc(g, 0, hy, 14, look.skin);
  g.beginPath();
  g.arc(0, hy - 2, 14.8, Math.PI, TAU);
  g.fillStyle = look.cap ?? '#17121f';
  g.fill();
  if (!look.cap) poly(g, [-11, hy - 11, -5, hy - 26, 0, hy - 15, 6, hy - 25, 11, hy - 11], '#c98b3a');
  else line(g, [-7, hy - 5, 7, hy - 5], '#fff', 1.5);
  line(g, [-10, hy, 10, hy], '#0c0a18', 7);
  line(g, [-8, hy - 1.5, -3, hy - 1.5], '#ff7ac6', 1.6);
  line(g, [4, hy - 1.5, 8, hy - 1.5], '#ff7ac6', 1.6);
  if (rpm > 0.65) {
    g.beginPath();
    g.ellipse(0, hy + 8, 5, 3.4, 0, 0, TAU);
    g.fillStyle = '#4a1620';
    g.fill();
    line(g, [-3, hy + 6.4, 3, hy + 6.4], '#fff', 1.6);
  } else line(g, [-3, hy + 8, 5, hy + 6.5], '#4a1620', 1.8);

  // Front of the bike
  poly(g, [-18, -72, -31, -60, -24, -24, -10, -30], look.main);
  poly(g, [18, -72, 31, -60, 24, -24, 10, -30], look.main);
  poly(g, [-21, -66, -27, -59, -22, -36, -16, -40], look.trim);
  poly(g, [21, -66, 27, -59, 22, -36, 16, -40], look.trim);
  line(g, [-10, -70, -9, -18], '#c9cbd8', 4);
  line(g, [10, -70, 9, -18], '#c9cbd8', 4);
  g.fillStyle = '#0c0a18';
  g.beginPath();
  g.roundRect(-6.5, -48, 13, 48, 6);
  g.fill();
  poly(g, [-9, -34, -7, -52, 7, -52, 9, -34, 0, -38], look.main);
  line(g, [-38, -88, 38, -88], '#c9cbd8', 4);
  for (const k of [-1, 1]) {
    disc(g, k * 37, -88, 6, look.skin);
    line(g, [k * 27, -89, k * 33, -106], '#c9cbd8', 2);
    g.beginPath();
    g.ellipse(k * 35, -109, 8, 5, k * 0.2, 0, TAU);
    g.fillStyle = '#dfe6ff';
    g.fill();
    disc(g, k * 25, -76, 3, '#ffb000');
  }
  poly(g, [0, -56, -20, -70, -16, -95, 16, -95, 20, -70], look.main);
  poly(g, [-11, -95, 0, -103, 11, -95], look.trim);
  g.beginPath();
  g.ellipse(0, -78, 11, 9, 0, 0, TAU);
  g.fillStyle = '#fffbe0';
  g.fill();
  g.restore();
  glow(g, 0, -78, 34 + rpm * 46, '255,245,200', 0.7 + rpm * 0.3);
}

// Your own bike from the saddle: mirrors, bars, hands and tank. The gauge is drawn on top.
export function drawCockpit(g, box, look, s, time) {
  const { W, H, cy, reach } = box;
  const cx = W / 2;
  const { rpm, twist, blast, hype, stalled } = s;
  const buzz = rpm * 2.4;
  g.save();
  g.translate(Math.sin(time * 97) * buzz, Math.cos(time * 83) * buzz);

  for (const k of [-1, 1]) {
    // Mirror: the crowd behind you, and your own exhaust when it bangs
    const mx = cx + k * reach * 0.84, my = cy - 128;
    line(g, [cx + k * reach * 0.56, cy - 34, mx - k * 8, my + 26], '#15121f', 8);
    g.save();
    g.beginPath();
    g.ellipse(mx, my, 56, 33, k * 0.12, 0, TAU);
    g.fillStyle = '#15121f';
    g.fill();
    g.beginPath();
    g.ellipse(mx, my, 50, 27, k * 0.12, 0, TAU);
    g.fillStyle = '#2c2450';
    g.fill();
    g.clip();
    g.fillStyle = '#1b1734';
    g.fillRect(mx - 60, my + 6, 120, 40);
    const people = Math.round(hype * 7);
    for (let i = 0; i < people; i++) {
      const px = mx - 42 + ((i * 37) % 84), hop = Math.abs(Math.sin(time * 6 + i)) * 2;
      disc(g, px, my - 3 - hop, 5, '#0d0a1e');
      g.fillRect(px - 6, my + 2 - hop, 12, 22);
      if (i % 2) glow(g, px + 4, my - 10 - hop, 10, '225,238,255', 0.9);
    }
    if (blast > 0) {
      glow(g, mx + k * 6, my + 12, 74 * blast + 14, '255,110,25', blast);
      glow(g, mx + k * 6, my + 12, 40 * blast + 6, '255,215,110', blast);
    }
    line(g, [mx - 34, my + 18, mx - 6, my - 24], 'rgba(255,255,255,.12)', 7);
    g.restore();
  }

  // Thighs and tank
  for (const k of [-1, 1]) line(g, [cx + k * 215, H + 70, cx + k * 128, cy + 118], '#2b3566', 92);
  g.beginPath();
  g.moveTo(cx - 74, cy + 40);
  g.bezierCurveTo(cx - 150, cy + 90, cx - 150, cy + 190, cx - 96, H + 90);
  g.lineTo(cx + 96, H + 90);
  g.bezierCurveTo(cx + 150, cy + 190, cx + 150, cy + 90, cx + 74, cy + 40);
  g.fillStyle = look.dark;
  g.fill();
  g.beginPath();
  g.moveTo(cx - 60, cy + 40);
  g.bezierCurveTo(cx - 122, cy + 96, cx - 118, cy + 190, cx - 70, H + 90);
  g.lineTo(cx + 70, H + 90);
  g.bezierCurveTo(cx + 118, cy + 190, cx + 122, cy + 96, cx + 60, cy + 40);
  g.fillStyle = look.main;
  g.fill();
  poly(g, [cx - 26, cy + 60, cx - 12, cy + 60, cx - 14, H + 90, cx - 34, H + 90], look.trim);
  poly(g, [cx + 26, cy + 60, cx + 12, cy + 60, cx + 14, H + 90, cx + 34, H + 90], look.trim);

  // Bars and hands
  for (const k of [-1, 1]) {
    const gripIn = cx + k * (reach - 74), gripOut = cx + k * (reach + 14);
    const turn = k > 0 ? twist : 0;
    line(g, [cx + k * 60, cy - 6, cx + k * reach * 0.55, cy - 36, gripIn, cy - 26, gripOut, cy - 14], '#b9bdd0', 13);
    line(g, [gripIn + k * 6, cy - 48, cx + k * reach * 0.93, cy - 54, gripOut + k * 6, cy - 40], '#d5d8e6', 6); // lever
    line(g, [gripIn, cy - 26, gripOut, cy - 14], '#15121f', 27);
    const handX = cx + k * (reach - 30), handY = cy - 18;
    line(g, [cx + k * (reach + 96), H + 60, handX + k * 14, handY + 30 + turn * 12], look.skin, 50);
    g.save();
    g.translate(handX, handY + turn * 6);
    g.rotate(k * 0.14);
    g.fillStyle = look.skin;
    g.beginPath();
    g.roundRect(-33, -14, 66, 46, 18);
    g.fill();
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.roundRect(-33 + i * 16.5, -24 + turn * 11, 15, 32, 7);
      g.fillStyle = i % 2 ? look.skin : look.skinDark;
      g.fill();
    }
    line(g, [-k * 30, 14, -k * 46, 8 + turn * 6], look.skin, 15); // thumb
    g.restore();
  }

  // Instrument pod
  g.beginPath();
  g.ellipse(cx, cy + 4, 118, 108, 0, 0, TAU);
  g.fillStyle = look.dark;
  g.fill();
  g.beginPath();
  g.ellipse(cx, cy, 112, 104, 0, 0, TAU);
  g.fillStyle = look.main;
  g.fill();
  g.restore();
  if (stalled) glow(g, cx, cy + 60, 130, '255,60,30', 0.4 + 0.2 * Math.sin(time * 14));
}

// ---------- Characters and props ----------

export function drawTita(g, x, y, up, time, throwing) {
  g.save();
  g.translate(x, y);
  g.fillStyle = '#14122c';
  g.fillRect(-37, -46, 74, 60);
  g.fillStyle = up > 0.05 ? '#ffcf70' : '#231d42';
  g.fillRect(-32, -41, 64, 50);
  if (up > 0.05) glow(g, 0, -14, 85, '255,190,90', 0.4 * up);
  g.save();
  g.beginPath();
  g.rect(-60, -100, 120, 109);
  g.clip();
  g.translate(Math.sin(time * 30) * up, (1 - up) * 62);
  poly(g, [-20, 24, -16, -6, 16, -6, 20, 24], '#ff7ac6');
  for (let i = 0; i < 5; i++) disc(g, -11 + i * 6, 2 + (i % 2) * 7, 1.8, '#fff');
  line(g, [-15, -2, -25, 6, -20, 14], '#b47648', 6);
  if (throwing) line(g, [15, -2, 29, -4, 34, 6], '#b47648', 6);
  else line(g, [15, -2, 28, -18, 22, -38], '#b47648', 6);
  disc(g, 0, -20, 12.5, '#b47648');
  for (let i = 0; i < 6; i++) disc(g, Math.cos(Math.PI + (i * Math.PI) / 5) * 12, -23 + Math.sin(Math.PI + (i * Math.PI) / 5) * 12, 5, i % 2 ? '#ff5d8f' : '#8a4bd8');
  line(g, [-8, -25, -2, -22], '#17121f', 2);
  line(g, [8, -25, 2, -22], '#17121f', 2);
  disc(g, -4, -19, 1.5, '#17121f');
  disc(g, 4, -19, 1.5, '#17121f');
  g.beginPath();
  g.ellipse(0, -12, 5, 3.6, 0, 0, TAU);
  g.fillStyle = '#4a1620';
  g.fill();
  g.restore();
  g.fillStyle = '#8a7ab8';
  g.fillRect(-41, 9, 82, 6);
  g.restore();
}

export function drawTsinelas(g, x, y, angle, k = 1) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(k, k);
  g.beginPath();
  g.ellipse(-8, 0, 13, 9, 0, 0, TAU);
  g.ellipse(9, 0, 13, 11, 0, 0, TAU);
  g.fillStyle = '#2d7fe0';
  g.fill();
  g.beginPath();
  g.ellipse(-8, 0, 10, 6.5, 0, 0, TAU);
  g.ellipse(9, 0, 10, 8.5, 0, 0, TAU);
  g.fillStyle = '#f4f1e8';
  g.fill();
  line(g, [-6, -8, 13, 0, -6, 8], '#2d7fe0', 4);
  g.restore();
}

// The tanod runs straight at you; the flashlight is what finally ends the night.
export function drawTanod(g, time) {
  drawPerson(g, { skin: '#a86b43', shirt: '#ff9142', shorts: '#26305c', hair: '#4b4658', look: 'shirt', size: 1.1, phase: 0 }, { x: 0, y: 0, walking: 0.4, excited: 0, flash: 0 }, time);
  g.fillStyle = '#fff6b0';
  g.fillRect(-14, -72, 28, 5);
  g.font = `8px ${SIGN_FONT}`;
  g.textAlign = 'center';
  g.fillStyle = '#17121f';
  g.fillText('TANOD', 0, -57);
  line(g, [14, -80, 26, -70, 22, -60], '#a86b43', 7);
  disc(g, 22, -62, 6, '#fff');
  glow(g, 22, -62, 95, '255,250,215', 1);
}

// ---------- Interface drawn on the canvas ----------

export function drawGauge(g, x, y, R, e, time, { maxRpm = 12000, showHeat = true } = {}) {
  const A0 = Math.PI * 0.75, SPAN = Math.PI * 1.5;
  const angle = (v) => A0 + SPAN * clamp01(v);
  const arc = (r, from, to, color, width) => {
    g.beginPath();
    g.arc(x, y, r, angle(from), angle(to));
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineCap = 'butt';
    g.stroke();
  };
  disc(g, x, y, R + 11, 'rgba(9,7,26,.92)');
  g.beginPath();
  g.arc(x, y, R + 11, 0, TAU);
  g.strokeStyle = '#3b3463';
  g.lineWidth = 3;
  g.stroke();

  if (e.frenzy > 0) {
    glow(g, x, y, R * 2.1, '255,120,20', 0.6 + 0.3 * Math.sin(time * 30));
    disc(g, x, y, R + 11, Math.sin(time * 26) > 0 ? '#5a0d08' : '#3a0a0c');
  }
  const inZone = e.throttle && e.rpm >= SWEET[0] && e.pressPeak <= SWEET[1];
  arc(R - 7, 0, SWEET[0], '#3f3868', 13);
  arc(R - 7, SWEET[0], SWEET[1], inZone ? '#fff27a' : '#ffc400', inZone ? 22 : 18);
  arc(R - 7, SWEET[1], 1, '#ff3030', 13);
  if (showHeat) arc(R - 23, 0, 1, 'rgba(255,255,255,.1)', 6);
  if (showHeat) arc(R - 23, 0, e.heat, e.heat > 0.75 ? (Math.sin(time * 22) > 0 ? '#ff3030' : '#ffd0c0') : '#ff8a3c', 6);

  // Three lamps: how many yellows in a row so far
  for (let i = 0; i < FRENZY_COMBO; i++) {
    const lit = e.frenzy > 0 || i < e.combo % FRENZY_COMBO;
    disc(g, x + (i - 1) * 17, y - R * 0.42, 5.5, lit ? '#ffc400' : 'rgba(255,255,255,.16)');
    if (lit) glow(g, x + (i - 1) * 17, y - R * 0.42, 17, '255,190,40', 0.8);
  }
  // Past the redline the needle slams against the stop
  const a = angle(e.rpm) + (e.rpm > 1 ? Math.sin(time * 70) * 0.05 : 0);
  line(g, [x - Math.cos(a) * 11, y - Math.sin(a) * 11, x + Math.cos(a) * (R - 5), y + Math.sin(a) * (R - 5)], '#fff', 4.5);
  disc(g, x, y, 8, '#ff3030');

  g.textAlign = 'center';
  g.fillStyle = e.heat > 0.75 ? '#ff8f7a' : '#cfc8ee';
  g.font = `700 14px ${BODY_FONT}`;
  g.fillText(!showHeat ? 'RPM' : e.stalled > 0 ? 'TUMIRIK!' : `INIT ${Math.round(e.heat * 100)}%`, x, y + R * 0.52);
  g.fillStyle = '#fff';
  g.font = `17px ${SIGN_FONT}`;
  g.fillText(Math.round((e.rpm * maxRpm) / 100) * 100, x, y + R * 0.8);
}

// Heat streaks rushing out from the road ahead, over a burning edge.
export function drawFrenzy(g, W, H, cx, cy, power, time) {
  const edge = g.createRadialGradient(cx, cy, Math.min(W, H) * 0.35, cx, cy, Math.hypot(W, H) * 0.6);
  edge.addColorStop(0, 'rgba(255,90,0,0)');
  edge.addColorStop(1, `rgba(255,60,0,${0.6 * power})`);
  g.fillStyle = edge;
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 26; i++) {
    const a = i * 2.399, t = (time * (1.6 + (i % 5) * 0.25) + i * 0.37) % 1;
    const from = 110 + t * W * 0.6, to = from + 50 + t * 170;
    line(g, [cx + Math.cos(a) * from, cy + Math.sin(a) * from, cx + Math.cos(a) * to, cy + Math.sin(a) * to], `rgba(255,${190 + (i % 3) * 25},90,${(1 - t) * 0.6 * power})`, 2 + t * 4);
  }
}

export function drawBubble(g, x, y, text, W) {
  g.font = `700 21px ${BODY_FONT}`;
  const w = g.measureText(text).width + 28;
  const left = Math.max(8, Math.min(W - w - 8, x - w / 2));
  g.fillStyle = '#fffdf2';
  g.beginPath();
  g.roundRect(left, y - 38, w, 36, 12);
  g.fill();
  poly(g, [x - 7, y - 4, x + 9, y - 4, x, y + 9], '#fffdf2');
  g.fillStyle = '#17121f';
  g.textAlign = 'left';
  g.fillText(text, left + 14, y - 13);
}

export function drawShout(g, s) {
  const grow = Math.min(1, s.age * 9);
  g.save();
  g.translate(s.x, s.y - s.age * 34);
  g.rotate(s.tilt);
  g.scale(lerp(0.3, 1, grow), lerp(0.3, 1, grow));
  g.globalAlpha = clamp01((s.life - s.age) * 4);
  g.font = `${s.size}px ${SIGN_FONT}`;
  g.textAlign = 'center';
  g.lineJoin = 'round';
  g.lineWidth = s.size * 0.24;
  g.strokeStyle = '#17121f';
  g.strokeText(s.text, 0, 0);
  g.fillStyle = s.color;
  g.fillText(s.text, 0, 0);
  g.restore();
}
