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
  // Wheels are 28px, not 22: a cart wheel has to climb the 20px step
  // onto a plank lying on the ground, and a 22px wheel meets that step
  // nearly head-on — the rear wheel ground against it forever under
  // moon gravity and never got up. At 28 the step is a climb, not a wall.
  wheel: { radius: 28, bounce: 0.3 },
  crate: { size: 44, breakStrain: 0.3 },
  // A rope's links sit 18px apart, so a crate cannot slip between them
  // — at the old cap of 14 links a 400px rope stretched to nearly 29px
  // a link, and dropped crates fell straight through the line instead of
  // loading it. 24 links covers the whole yard at 18px a link.
  rope: { link: 18, maxLinks: 24, breakStrain: 0.35 },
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
  // previous position backwards; topSpeed caps it. 2000, not 1200: at
  // 1200 the rear wheel ground against the step onto a plank for a
  // hundred steps and under moon gravity never got up at all. 2000 pops
  // it up in both gravities, and 180 top speed gets it across the gap
  // before the bridge has time to complain.
  cart: { accel: 2000, topSpeed: 180 },

  // challenges
  star: { x: 640, y: 235, r: 30 },
  knockTargets: 3,

  // juice
  maxParticles: 420,
  confettiBurst: 90,

  // Stress tint: a stick stretched past yellow is working hard, past red
  // it is about to give. The numbers are stretch ratios, so 0.25 means
  // the beam is 25% longer than it was built. Yellow sits at 0.25, not
  // 0.15, because a plank just sitting there already measures about
  // 0.19 from the solver's own leftover stretch — at 0.15 every idle
  // plank in the yard glowed yellow for doing nothing at all.
  stressYellow: 0.25,
  stressRed: 0.35,
  // Slow-mo: hold S (or the turtle button) and the yard runs at a quarter
  // speed. Same fixed steps, just fewer of them per frame, so a slow-mo
  // collapse ends in exactly the same place as a full-speed one.
  slowmoScale: 0.25,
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

// The three contracts to sign up for. Each one has its own win check and
// its own points — the bridge pays best, because it takes the most building.
export const CHALLENGES = [
  {
    id: 'star',
    title: 'Star Delivery',
    text: 'Build something tall enough to touch the star.',
    reward: 'Tall builder',
    score: 100,
  },
  {
    id: 'bridge',
    title: 'Bridge Run',
    text: 'Get the little cart across the hole in the ground.',
    reward: 'Bridge crew',
    score: 150,
  },
  {
    id: 'knock',
    title: 'Knock-Down',
    text: 'Topple all three orange targets off their perch.',
    reward: 'Demolition',
    score: 120,
  },
];

// Feats: little side-goals for poking at the yard. They toast once when
// earned and show up in the pause menu, so a player can chase them all.
export const FEATS = [
  { id: 'first-plank', label: 'First plank — lay your first plank' },
  { id: 'high-rise', label: 'High-rise — build 300px tall' },
  { id: 'moonwalk', label: 'Moonwalk — switch to moon gravity' },
  { id: 'gusty', label: 'Gusty — call a wind gust' },
  { id: 'rope-rigger', label: 'Rope rigger — string a rope' },
  { id: 'cart-driver', label: 'Cart driver — send the cart rolling' },
  { id: 'big-bang', label: 'Big bang — set off a bomb' },
  { id: 'hat-trick', label: 'Hat-trick — finish all 3 contracts' },
];
