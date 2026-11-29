// The yard's noises, all synthesized — no audio files to ship. Every
// sound is an oscillator with a quick envelope, and the audio context is
// only created after the player has touched the page, because browsers
// refuse to make noise before that first gesture.

let ctx = null;
let muted = false;

function audio() {
  if (!ctx) {
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export function unlockSound() {
  audio();
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

// One short blip: the pitch slides from `from` to `to` over `dur` seconds,
// then fades out. Everything below is just blips with different settings.
function blip(from, to, dur, type = 'sine', vol = 0.12) {
  if (muted) return;
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export const sfx = {
  // Something landing hard.
  thud(strength) {
    blip(120, 55, 0.12, 'sine', Math.min(0.2, 0.04 + strength * 0.012));
  },
  // A stick giving way: a sharp crack first, then the wood's low thud
  // under it. Two blips, because a single square blip sounds like a
  // synth and a crack sounds like something broke.
  snap() {
    blip(1500, 320, 0.06, 'square', 0.1);
    blip(320, 90, 0.14, 'sawtooth', 0.09);
  },
  // A spring letting go.
  boing() {
    blip(180, 620, 0.22, 'sine', 0.1);
  },
  // A bomb going off — a low sawtooth boom under a sine thump.
  boom() {
    blip(160, 28, 0.5, 'sawtooth', 0.22);
    blip(90, 30, 0.6, 'sine', 0.2);
  },
  // Placing a part: a friendly little pop.
  pop() {
    blip(520, 780, 0.07, 'triangle', 0.08);
  },
  // A challenge won: three notes climbing up.
  win() {
    setTimeout(() => blip(523, 523, 0.14, 'triangle', 0.12), 0);
    setTimeout(() => blip(659, 659, 0.14, 'triangle', 0.12), 130);
    setTimeout(() => blip(784, 784, 0.3, 'triangle', 0.14), 260);
  },
};
