// The yard's starting layouts. `yard` is what a player opens on: a few
// things already built, a cart waiting by the gap, targets on their perch,
// and the star hanging overhead. The `shot*` scenes are the same yard
// staged for the screenshots — same code, same physics, just arranged and
// left to run a fixed number of steps so the picture catches them mid-life.
//
// Every scene is built from a seed, so rebuilding it gives the same yard.
// Scenes build through the game's place* methods, the same ones a player's
// clicks call, so everything they make is a real part in the yard.

import { TUNE } from './config.js';
import { mulberry32 } from './rng.js';

// A little stack of crates with a ball balanced on top — the classic
// "please knock me over" arrangement.
function crateTower(game, x, baseY, n) {
  for (let i = 0; i < n; i++) {
    game.placeCrate(x, baseY - TUNE.crate.size * (i + 0.5));
  }
}

function perchTargets(game) {
  // Three in a row on the perch, each sitting flat with a little air on
  // both sides. They used to hang a corner past the edge and tip off by
  // themselves — a knock-down challenge that wins itself is no challenge
  // at all. 58px apart, not 48: at 48 the crates' corner points (r 5
  // each) spawn 4px apart and shove each other off the perch before the
  // player does anything. At 58 there is a 14px gap, wider than the 10px
  // two points need, so the row just sits there until somebody knocks it.
  for (let i = 0; i < TUNE.knockTargets; i++) {
    game.placeTarget(1062 + i * 58, 560 - 22);
  }
}

export const scenes = {
  // The everyday yard: something to poke at in every corner.
  yard(game) {
    const rng = mulberry32(20261129);
    // A starter tower on the left, three crates and a ball on top.
    crateTower(game, 220, TUNE.groundY, 3);
    game.placeBall(220, TUNE.groundY - 3 * TUNE.crate.size - 30);
    // A leaning plank roof over two crates, mid-left.
    game.placeCrate(380, TUNE.groundY - 22);
    game.placeCrate(460, TUNE.groundY - 22);
    game.placePlank(360, TUNE.groundY - 66, 480, TUNE.groundY - 66);
    game.placeBall(420, TUNE.groundY - 110);
    // A rope swing hanging from nothing in particular, because swings.
    game.placeRope(640, 300, 640, 430);
    game.placeBall(640, 460);
    // The cart, parked just left of the gap, ready for the bridge challenge.
    game.placeCart(760, TUNE.groundY - 22);
    // Targets on their perch, and a couple of spare balls nearby.
    perchTargets(game);
    game.placeBall(980, TUNE.groundY - 16);
    game.placeWheel(1030, TUNE.groundY - 22);
    // A fan aimed across the yard.
    game.placeFan(120, TUNE.groundY - 10, 1, -0.25);
    // A spring seesaw: a crate, one long plank, one spring underneath.
    game.placeCrate(560, TUNE.groundY - 22);
    game.placePlank(500, TUNE.groundY - 60, 620, TUNE.groundY - 60);
    game.placeSpring(560, TUNE.groundY - 55, 560, TUNE.groundY - 5);
    void rng;
  },

  // Cover shot: the yard at its busiest — tower, rolling cart, a ball in
  // the air off the fan, rope swinging, star overhead.
  cover(game) {
    crateTower(game, 250, TUNE.groundY, 4);
    game.placeBall(250, TUNE.groundY - 4 * TUNE.crate.size - 30);
    game.placeCrate(420, TUNE.groundY - 22);
    game.placePlank(380, TUNE.groundY - 66, 500, TUNE.groundY - 80);
    game.placeBall(440, TUNE.groundY - 130);
    game.placeWheel(540, TUNE.groundY - 22);
    game.placeRope(700, 280, 700, 420);
    game.placeBall(700, 450);
    game.placeCart(770, TUNE.groundY - 22);
    perchTargets(game);
    game.placeFan(120, TUNE.groundY - 10, 1, -0.35);
    // A ball caught mid-flight in the fan's wind, for the "in motion" read.
    const flyer = game.placeBall(330, 480);
    flyer.points[0].ox -= 9; // give it a running start to the right
    game.placeSpring(600, TUNE.groundY - 90, 600, TUNE.groundY - 10);
    game.placePlank(560, TUNE.groundY - 95, 640, TUNE.groundY - 95);
  },

  // Collapse shot: a tall, slightly leaning tower with a bomb at its foot
  // about to go off. The driver steps the sim until it is mid-topple.
  collapse(game) {
    // Seven crates high, each one nudged a little further right: it wants
    // to fall over, it just needs an excuse.
    for (let i = 0; i < 7; i++) {
      game.placeCrate(560 + i * 4, TUNE.groundY - TUNE.crate.size * (i + 0.5));
    }
    game.placePlank(500, TUNE.groundY - 7 * TUNE.crate.size - 20,
      640, TUNE.groundY - 7 * TUNE.crate.size - 34);
    game.placeBall(570, TUNE.groundY - 7 * TUNE.crate.size - 70);
    // A plank bridge off to the right, already sagging.
    game.placePlank(760, TUNE.groundY - 120, 900, TUNE.groundY - 100);
    game.placeCrate(830, TUNE.groundY - 150);
    const bomb = game.placeBomb(520, TUNE.groundY - 14);
    bomb.fuseLeft = 0.45; // about to blow when the screenshot is taken
    game.placeWheel(980, TUNE.groundY - 22);
    perchTargets(game);
  },

  // Build shot: a bridge half-way across the gap, a plank ghost where the
  // next one goes, the cart waiting at the edge. The driver draws the ghost.
  build(game) {
    // Two planks already laid across the gap from the left edge. They sit
    // low, their top just above the ground: a cart's wheel climbs a low
    // step, but a plank end at hub height jams the wheel's hub and the
    // cart wedges instead of rolling on.
    game.placePlank(780, TUNE.groundY - 2, 890, TUNE.groundY - 2);
    game.placePlank(860, TUNE.groundY - 2, 940, TUNE.groundY - 10);
    // A rope safety line underneath, sagging the way ropes do.
    game.placeRope(830, TUNE.groundY - 6, 960, TUNE.groundY - 6);
    game.placeCart(740, TUNE.groundY - 22);
    crateTower(game, 300, TUNE.groundY, 3);
    game.placeBall(300, TUNE.groundY - 3 * TUNE.crate.size - 30);
    game.placeWheel(480, TUNE.groundY - 22);
    perchTargets(game);
    // Where the next plank belongs: the driver draws this as a ghost.
    game.ghostPlank = { x1: 920, y1: TUNE.groundY - 4, x2: 1030, y2: TUNE.groundY - 2 };
  },

  // Result shot: the cart made it across, a tower touches the star, and
  // confetti is still in the air. The driver fires the win first.
  result(game) {
    // Ten crates straight up — a plain stack, no clever leaning, because
    // a tower that falls over before the photo is taken is just rubble.
    // Ten crates reach y 280; the ball resting on top sits close enough
    // to the star (640, 235) for the win check to count it.
    crateTower(game, 600, TUNE.groundY, 10);
    game.placeBall(600, TUNE.groundY - 10 * TUNE.crate.size - 30);
    // The cart, safe on the far side of the gap.
    game.placeCart(1100, TUNE.groundY - 22);
    game.placeWheel(1180, TUNE.groundY - 22);
    game.placeBall(1150, TUNE.groundY - 60);
    perchTargets(game);
    game.celebrate('star');
  },
};
