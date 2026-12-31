// Camera mode: the phone's camera becomes the street, and twisting the phone works the throttle.
// The video only goes to the <video> element on this page. It is never recorded or uploaded.
import { TwistGrip } from './sim.js';

const video = document.getElementById('camera');
let stream = null;
let facing = 'environment';
let grip = null;
let lastReading = 0;

export const camera = {
  on: false,
  twisting: false,
  hasTwist: false,

  // Call straight from a tap: iPhones only show the motion prompt inside one.
  async start() {
    const motion = askForMotion();
    await openStream();
    this.on = true;
    if (await motion) listenForTwist();
  },

  async flip() {
    const before = facing;
    facing = facing === 'environment' ? 'user' : 'environment';
    try {
      await openStream();
    } catch (error) {
      facing = before;
      await openStream();
    }
  },

  stop() {
    this.on = this.twisting = this.hasTwist = false;
    window.removeEventListener('deviceorientation', onTilt);
    closeStream();
    video.hidden = true;
  },
};

export function cameraProblem(error) {
  if (!navigator.mediaDevices) return 'This browser can\'t open the camera. Open the page in Chrome or Safari.';
  if (error.name === 'NotAllowedError') return 'Camera is blocked. Allow it in your browser settings, then try again.';
  if (error.name === 'NotFoundError') return 'No camera found on this device.';
  if (error.name === 'NotReadableError') return 'Another app is using the camera. Close it, then try again.';
  return 'The camera didn\'t open. Try again, or play the street game instead.';
}

function closeStream() {
  if (stream) stream.getTracks().forEach((track) => track.stop());
  stream = null;
  video.srcObject = null;
}

async function openStream() {
  if (!navigator.mediaDevices) throw new Error('no camera support');
  closeStream(); // many phones can't open the second camera while the first is running
  stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  video.srcObject = stream;
  video.classList.toggle('mirror', facing === 'user');
  video.hidden = false;
  await video.play();
}

async function askForMotion() {
  if (typeof DeviceOrientationEvent === 'undefined') return false;
  if (!DeviceOrientationEvent.requestPermission) return true;
  try {
    return (await DeviceOrientationEvent.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

function listenForTwist() {
  grip = new TwistGrip();
  lastReading = performance.now();
  window.addEventListener('deviceorientation', onTilt);
}

function onTilt(event) {
  if (event.beta === null || event.gamma === null) return; // laptops report empty readings
  const now = performance.now();
  const angle = screen.orientation ? screen.orientation.angle : (window.orientation + 360) % 360;
  camera.hasTwist = true;
  camera.twisting = grip.update(TwistGrip.pitch(event.beta, event.gamma, angle), Math.min(0.1, (now - lastReading) / 1000));
  lastReading = now;
}
