// The tambutsos you can fit in camera mode. Add one here and it shows up in the picker.
//
// sound:
//   pattern   when each cylinder fires within one engine cycle: [position 0..1, strength]
//   base      cycles per second the loop is built at; idle and range set the real speed
//   body/ring low thump and metallic ring of each firing, in Hz; decay is how fast they die
//   hiss      raw exhaust noise; drive is distortion
//   scream    high whine on top, at `whine` times the cycle speed
//   dark/bright  muffling at idle and at full throttle, in Hz
//   honk      the pipe's own resonance: [Hz, dB]
// bang: pitch and volume of the backfire, and how many crackles follow it
export const PIPES = [
  {
    id: 'open', name: 'Open pipe', maxRpm: 12000, power: 1,
    look: { main: '#e8262f', dark: '#a3121d', trim: '#ffd23f' },
    sound: { pattern: [[0, 1]], base: 40, idle: 9, range: 88, body: 82, ring: 235, decay: 48, hiss: 0.7, drive: 3.2, scream: 0.5, whine: 2, dark: 500, bright: 5700, honk: [950, 7], volume: 1 },
    bang: { pitch: 1, gain: 1, crackles: 2 },
  },
  {
    id: 'stock', name: 'Stock', maxRpm: 9000, power: 0.25,
    look: { main: '#8d95a8', dark: '#565d70', trim: '#e9ecf5' },
    sound: { pattern: [[0, 1]], base: 40, idle: 10, range: 66, body: 95, ring: 190, decay: 62, hiss: 0.22, drive: 1.3, scream: 0.1, whine: 2, dark: 240, bright: 1100, honk: [420, 3], volume: 0.8 },
    bang: { pitch: 1.3, gain: 0.3, crackles: 0 },
  },
  {
    id: 'two', name: '2-stroke', maxRpm: 11000, power: 0.8,
    look: { main: '#f2a516', dark: '#a86a00', trim: '#17121f' },
    sound: { pattern: [[0, 1]], base: 90, idle: 21, range: 165, body: 210, ring: 640, decay: 120, hiss: 0.95, drive: 4.2, scream: 0.45, whine: 1, dark: 900, bright: 8000, honk: [1850, 11], volume: 0.85 },
    bang: { pitch: 1.6, gain: 0.7, crackles: 3 },
  },
  {
    id: 'big', name: 'Big bike', maxRpm: 14000, power: 1.1,
    look: { main: '#1d6fe0', dark: '#0f3f8a', trim: '#f4f1e8' },
    sound: { pattern: [[0, 1], [0.25, 0.84], [0.5, 0.95], [0.75, 0.78]], base: 40, idle: 11, range: 106, body: 260, ring: 720, decay: 230, hiss: 0.4, drive: 2.6, scream: 0.6, whine: 4, dark: 650, bright: 7600, honk: [1250, 6], volume: 1 },
    bang: { pitch: 1.15, gain: 1.05, crackles: 7 },
  },
  {
    id: 'vtwin', name: 'V-twin', maxRpm: 6500, power: 1.3,
    look: { main: '#2b2933', dark: '#121118', trim: '#ff8a1f' },
    sound: { pattern: [[0, 1], [0.4375, 0.9]], base: 20, idle: 6, range: 40, body: 56, ring: 180, decay: 30, hiss: 0.5, drive: 3, scream: 0.12, whine: 2, dark: 600, bright: 2800, honk: [330, 7], volume: 1.15 },
    bang: { pitch: 0.7, gain: 1.2, crackles: 1 },
  },
];

export const OPEN_PIPE = PIPES[0];
