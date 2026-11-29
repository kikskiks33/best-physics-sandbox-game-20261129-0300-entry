// Tumble Yard — every number the game cares about lives here, so a later
// tuning pass only has to open this one file. Lengths are canvas pixels,
// times are seconds, the physics step is fixed at 60Hz.

export const TUNE = {
  // the sim
  step: 1 / 60,
  gravity: 1500, // px/s^2, a normal day
  moonGravity: 520, // px/s^2, the floaty mode
  airDrag: 0.999, // velocity kept per step (1 = no drag at all)
  constraintPasses: 5, // how hard sticks hold together each step
  // Extra stick-only passes after the interleaved ones (see physics.js).
  // Cheap — sticks are O(n), contacts are O(n²) — and what makes a long
  // plank hold a cart instead of folding under it. Fifteen, because a
  // load in the middle of a 14-cell plank only reaches its supports a
  // cell or two per pass, and five left a bridge draped over the pit.
  stickPasses: 15,
  maxStepsPerFrame: 3,

  // the yard
  groundY: 720, // the main floor
  worldWidth: 1280,
  worldHeight: 800,
  gap: { from: 830, to: 1030 }, // the hole the bridge challenge spans

  // parts
  plank: { minLen: 50, maxLen: 280, thick: 10,
    // A plank gives at 45% stretch. Long ones sag and groan, and a bomb
    // or a hard landing still snaps them — but they no longer eat
    // themselves just settling onto each other. At 22% the solver's own
    // leftover stretch was snapping sticks on fresh planks.
    breakStrain: 0.45,
    // Points along a plank sit this far apart. 16px leaves a 6px gap
    // between their edges — tighter than the smallest thing that rests on
    // a plank (a wheel rim point is 8px across), so wheels and crates sit
    // ON a plank instead of slipping between its points and falling
    // through. 40px used to let a whole cart drop through a bridge.
    spacing: 16 },
  ball: { radius: 16, bounce: 0.55 },
  wheel: { radius: 22, bounce: 0.3 },
  crate: { size: 44, breakStrain: 0.3 },
  rope: { link: 18, maxLinks: 14, breakStrain: 0.35 },
  spring: { minLen: 40, maxLen: 220, softness: 0.12 },
  bomb: { fuse: 1.4, blastRadius: 230, blastPush: 1150 },
  fan: { reach: 300, push: 900, cone: 0.6 },

  // The perch the knock-down targets sit on. It lives here with the rest
  // of the tuning because the scenes place targets against it. Wide
  // enough that all three sit flat with room to spare — a target whose
  // corner hangs past the edge tips off on its own, and a challenge that
  // wins itself is no challenge at all.
  perch: { x: 1120, y: 560, w: 190, h: 14 },

  // The cart: wind-up, it putters right on its own. accel is px/s^2 of
  // motor push, applied verlet-style by shoving every cart point's
  // previous position backwards; topSpeed caps it. 1200 climbs out of a
  // sagging bridge's dip; 900 crawled there, and 1500 rammed the bridge
  // end hard enough to wedge the cart against it.
  cart: { accel: 1200, topSpeed: 130 },

  // challenges
  star: { x: 640, y: 235, r: 30 },
  knockTargets: 3,
  // The gale: the longer you tinker without winning anything, the harder
  // the wind blows. One level every galeStepSeconds, up to galeMaxLevel;
  // each new level fires a gust from the other side, stronger than the
  // last. Winning any challenge calms it back to still air.
  galeStepSeconds: 20,
  galeMaxLevel: 5,
  galeBasePush: 300,
  galePerLevel: 250,
  // Skyline counts a build "tall" at 350px above the ground; a wheel
  // counts as a long roll at 300px from where it was dropped; a crossing
  // counts as fast under 60 seconds, and featherweight on 3 planks or
  // fewer. All four are meant to be reachable, not heroic.
  skylineHeight: 350,
  rollerDistance: 300,
  quickSeconds: 60,
  lightPlanks: 3,

  // juice
  maxParticles: 420,
  confettiBurst: 90,
};

// Colours for the yard. A warm afternoon: wood and steel, nothing neon.
export const PALETTE = {
  skyTop: '#7fb8dd',
  skyBottom: '#e9f4f8',
  sun: '#ffd76a',
  cloud: 'rgba(255,255,255,0.85)',
  hillFar: '#a8c48a',
  hillNear: '#8fb573',
  dirt: '#8a6b4a',
  dirtDark: '#75593d',
  grass: '#69a854',
  grassLight: '#7fbf67',
  wood: '#b07a3f',
  woodDark: '#8a5f2e',
  woodLight: '#cf9a58',
  metal: '#7d8a99',
  metalDark: '#5c6875',
  rubber: '#33393f',
  rope: '#d9c08a',
  spring: '#c94f4f',
  bomb: '#26262b',
  target: '#e07840',
  star: '#ffd23e',
  cart: '#4f8fd0',
  ink: '#2e2a26',
  panel: 'rgba(255,251,240,0.94)',
  panelEdge: '#d8c9a8',
};

// What the toolbar offers, in order. key is the keyboard shortcut, label
// is the button text, hint is the line shown at the bottom while it is picked.
export const TOOLS = [
  { id: 'plank', key: '1', label: 'Plank', hint: 'Drag to lay a plank — long ones sag, short ones hold.' },
  { id: 'ball', key: '2', label: 'Ball', hint: 'Click to drop a bouncy ball. Great for knocking things over.' },
  { id: 'wheel', key: '3', label: 'Wheel', hint: 'Click to drop a wheel. It rolls, obviously.' },
  { id: 'crate', key: '4', label: 'Crate', hint: 'Click to drop a crate. Stack them, then regret it.' },
  { id: 'rope', key: '5', label: 'Rope', hint: 'Drag between two points to string a rope. Swings included.' },
  { id: 'spring', key: '6', label: 'Spring', hint: 'Drag to stretch a spring. It boings. You knew that.' },
  { id: 'bomb', key: '7', label: 'Bomb', hint: 'Click to plant a bomb. It goes off in a moment. Stand back.' },
  { id: 'fan', key: '8', label: 'Fan', hint: 'Click, then drag, to aim a fan. Wind pushes light things.' },
  { id: 'grab', key: '9', label: 'Grab', hint: 'Drag any part around. Hold a tower up while you build it.' },
  { id: 'erase', key: '0', label: 'Erase', hint: 'Click a part to remove it. No refunds.' },
];

// The twelve things to aim for. Each one has its own win check in
// challenges.js; the panel lists them numbered, in this order, and the
// top bar counts the stars out of twelve. The first three are the
// originals — reach the star, bridge the gap, knock them down — and the
// rest reuse the same tools with a constraint each: a height, a timer,
// a plank budget, a long span, a tall stack, a bomb count, a long roll.
export const CHALLENGES = [
  {
    id: 'star',
    title: 'Reach the star',
    text: 'Touch the star.',
    reward: 'Tall builder',
  },
  {
    id: 'bridge',
    title: 'Bridge the gap',
    text: 'Cart across the hole.',
    reward: 'Bridge crew',
  },
  {
    id: 'knock',
    title: 'Knock them down',
    text: 'Topple all 3 targets.',
    reward: 'Demolition',
  },
  {
    id: 'skyline',
    title: 'Halfway to the sky',
    text: 'Build 350px tall.',
    reward: 'High-rise',
  },
  {
    id: 'moonstar',
    title: 'Moonshot',
    text: 'Star in moon gravity.',
    reward: 'Moonwalker',
  },
  {
    id: 'clean',
    title: 'Clean crossing',
    text: 'Cross, no bombs used.',
    reward: 'Careful',
  },
  {
    id: 'quick',
    title: 'Fast hands',
    text: 'Cross in under 60s.',
    reward: 'Speedy',
  },
  {
    id: 'light',
    title: 'Featherweight',
    text: 'Cross on ≤3 planks.',
    reward: 'Minimalist',
  },
  {
    id: 'longspan',
    title: 'One long span',
    text: 'One plank over the gap.',
    reward: 'Long beam',
  },
  {
    id: 'fiver',
    title: 'Five high',
    text: 'Five crates, one column.',
    reward: 'Stacker',
  },
  {
    id: 'bombs3',
    title: 'Demolition derby',
    text: 'Set off three bombs.',
    reward: 'Boom crew',
  },
  {
    id: 'roller',
    title: 'Long roll',
    text: 'Roll a wheel 300px.',
    reward: 'Roller',
  },
];
