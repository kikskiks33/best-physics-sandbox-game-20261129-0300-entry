// The physics: plain verlet points and sticks, no library. A point
// remembers where it was, so velocity is just "where it is minus where
// it was" — cheap, stable, and forgiving when a tower gets chaotic.
// Sticks hold two points at a fixed distance; stretch one too far and it
// snaps, which is how structures collapse instead of bending like rubber.
//
// Every step is fixed (1/60s) so the same inputs always give the same
// yard, which is what makes the screenshot scenes repeatable.

import { TUNE } from './config.js';

let nextPointId = 1;
let nextStickId = 1;
let nextPartId = 1;

export function newPartId() {
  return nextPartId++;
}

// A point in the world. r is its collision radius, bounce how springy
// it is off the ground, pinned means it never moves (anchors, fan bases).
export function makePoint(x, y, opts = {}) {
  return {
    id: nextPointId++,
    x, y, ox: x, oy: y,
    r: opts.r ?? 3,
    bounce: opts.bounce ?? 0.2,
    pinned: !!opts.pinned,
    part: opts.part ?? 0,
    kind: opts.kind ?? 'dot',
    // how heavy this point feels in a constraint. A ball counts double,
    // a rope link counts for less, so a rope does not drag a plank down.
    weight: opts.weight ?? 1,
  };
}

// A stick between two points. stiff 1 is a rigid beam, lower values sag
// and wobble (springs live around 0.12). breakAt is the strain past which
// it snaps: 0.22 means it gives at 22% stretch.
export function makeStick(a, b, opts = {}) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    id: nextStickId++,
    a, b,
    rest: Math.hypot(dx, dy),
    stiff: opts.stiff ?? 1,
    breakAt: opts.breakAt ?? Infinity,
    kind: opts.kind ?? 'beam',
    part: opts.part ?? 0,
    dead: false,
    // How stretched this stick is right now, as a ratio past its rest
    // length. The world refreshes it every step, before the solver pulls
    // everything tight again, and the renderer tints by it.
    strain: 0,
  };
}

export class World {
  constructor() {
    this.points = [];
    this.sticks = [];
    // The ground is a few flat segments, so the yard can have a gap in
    // it. The gap edges are just where the floor segments stop. The pit
    // has a floor of its own at the bottom of the yard, so something that
    // falls in lands somewhere visible instead of dropping out of the
    // world and driving along invisibly underneath it — and walls on both
    // sides, so it stays a trap. Without them a cart could drive along
    // the pit floor, catch the far edge's corner, and climb out the other
    // side, which would hand it the bridge star for no bridge at all.
    this.ground = [
      { x1: -40, y1: TUNE.groundY, x2: TUNE.gap.from, y2: TUNE.groundY },
      { x1: TUNE.gap.to, y1: TUNE.groundY, x2: 1320, y2: TUNE.groundY },
      { x1: TUNE.gap.from, y1: TUNE.worldHeight, x2: TUNE.gap.to, y2: TUNE.worldHeight },
      { x1: TUNE.gap.from, y1: TUNE.groundY, x2: TUNE.gap.from, y2: TUNE.worldHeight },
      { x1: TUNE.gap.to, y1: TUNE.groundY, x2: TUNE.gap.to, y2: TUNE.worldHeight },
    ];
    // A perch for the knock-down targets, up on the right. Its size comes
    // from TUNE so the scenes and the physics agree on where it is.
    this.perch = { ...TUNE.perch };
    this.gravity = TUNE.gravity;
    this.wind = 0; // global wind accel, px/s^2; gusts push it around
    this.time = 0;
    this.onBreak = null; // (stick) => void, the game hooks splinters + sound here
    this.onImpact = null; // (point, speed) => void, for thuds
  }

  addPoint(p) { this.points.push(p); return p; }
  addStick(s) { this.sticks.push(s); return s; }

  removePart(partId) {
    this.points = this.points.filter((p) => p.part !== partId);
    this.sticks = this.sticks.filter((s) => s.part !== partId);
  }

  clear() {
    this.points = [];
    this.sticks = [];
    this.time = 0;
  }

  // One fixed step: fall, pull sticks tight, then collide with the floor.
  step(dt = TUNE.step) {
    this.time += dt;
    const g = this.gravity * dt * dt;
    const w = this.wind * dt * dt;
    for (const p of this.points) {
      p.supported = false; // set again below, by whatever holds this point up
      if (p.pinned) continue;
      const vx = (p.x - p.ox) * TUNE.airDrag;
      const vy = (p.y - p.oy) * TUNE.airDrag;
      // Never let a point travel further in one step than the smallest
      // collision radius: a fast point would otherwise jump clean over the
      // floor line, or clean past another point, between two steps — the
      // classic verlet tunnel. 8px a step is still 480px a second, plenty
      // fast for a falling crate or a bomb blast.
      let dx = vx + w;
      let dy = vy + g;
      const travel = Math.hypot(dx, dy);
      const maxTravel = 8;
      if (travel > maxTravel) {
        dx *= maxTravel / travel;
        dy *= maxTravel / travel;
      }
      p.ox = p.x;
      p.oy = p.y;
      p.x += dx;
      p.y += dy;
    }

    // How stretched is each stick right now, before the solver pulls it
    // tight again? That stretch is the load the beam is carrying this
    // step: a plank holding a cart stretches a little every step, an idle
    // one does not stretch at all. The renderer reads s.strain to tint a
    // beam yellow, then red, before it snaps — the yard warns you first.
    for (const s of this.sticks) {
      if (s.dead) { s.strain = 0; continue; }
      const sdx = s.b.x - s.a.x;
      const sdy = s.b.y - s.a.y;
      const slen = Math.hypot(sdx, sdy) || 0.0001;
      s.strain = Math.abs(slen - s.rest) / s.rest;
    }

    // Sticks and collisions take turns, five rounds each: a contact that is
    // only enforced once per step is far weaker than a stick enforced five
    // times, and a stack of crates would sink straight through itself.
    // Interleaving them makes a resting contact as stiff as a beam.
    for (let pass = 0; pass < TUNE.constraintPasses; pass++) {
      for (const s of this.sticks) {
        if (s.dead) continue;
        this.solveStick(s);
      }
      this.collide();
    }

    // Then a few stick-only passes, no collisions in between. A load in
    // the middle of a long plank only reaches its supports a cell or two
    // per pass, so five passes leave a bridge folding under a cart while
    // its sticks are still intact — the cart just rides the sag down into
    // the pit. Sticks are cheap to solve (O(n), against contacts' O(n²)),
    // so five more passes make a beam behave like a beam. Springs sit
    // this one out: a spring that converges fully is just a rod, and the
    // boing is the point of it.
    for (let pass = 0; pass < TUNE.stickPasses; pass++) {
      for (const s of this.sticks) {
        if (s.dead || s.kind === 'spring') continue;
        this.solveStick(s);
      }
    }

    // One last collision pass, because the stick-only passes just dragged
    // points around with nothing holding them to the floor: a plank end
    // resting on the ground would end the step sunk below the floor line,
    // and next step the floor would read it as belonging underneath.
    this.collide();

    // A resting stack would otherwise keep the little downward speed
    // gravity adds every step, and sink a fraction of a pixel at a time:
    // nothing ever takes that speed back out. So a point something is
    // holding up, moving slowly, has most of its speed taken away here —
    // it sleeps. A rolling ball or a swinging rope is moving too fast for
    // this to touch, and a point nothing holds up is not supported at all.
    // Points the cart motor is driving skip this: the motor feeds them
    // speed a fraction at a time, and the sleep would swallow it before
    // the cart ever got rolling — the cart used to crawl at a few pixels
    // a second with the motor on full. Parked, the cart sleeps like
    // everything else (see toggleCart in main.js).
    for (const p of this.points) {
      if (!p.supported || p.pinned || p.motor) continue;
      const vx = p.x - p.ox;
      const vy = p.y - p.oy;
      const sp = Math.hypot(vx, vy);
      if (sp < 1.5 && sp > 0.001) {
        p.ox = p.x - vx * 0.2;
        p.oy = p.y - vy * 0.2;
      }
    }

    // Snap the ones that were pulled past their limit.
    for (const s of this.sticks) {
      if (s.dead || s.breakAt === Infinity) continue;
      const dx = s.b.x - s.a.x;
      const dy = s.b.y - s.a.y;
      const len = Math.hypot(dx, dy) || 0.0001;
      const strain = Math.abs(len - s.rest) / s.rest;
      if (strain > s.breakAt) {
        s.dead = true;
        if (this.onBreak) this.onBreak(s);
      }
    }

    this.collide();

    // Ropes get a second look after the final collision, on the strain
    // they end the step with. The solver re-tightens a rope every step,
    // so the check above never sees a rope's load at all: a rope holding
    // a ball measures stretched before the solver and ~0 after, and no
    // load however heavy ever broke one — the rope-break feature was
    // dead. The final collision is what presses the load into the rope,
    // so a rope whose links are still stretched past their limit after
    // it has had its say gives way. Only ropes: a plank's strain after
    // the final collision runs past its limit under the cart, and a
    // bridge that snapped under its own cart would be no bridge at all.
    for (const s of this.sticks) {
      if (s.dead || s.kind !== 'rope' || s.breakAt === Infinity) continue;
      const dx = s.b.x - s.a.x;
      const dy = s.b.y - s.a.y;
      const len = Math.hypot(dx, dy) || 0.0001;
      const strain = Math.abs(len - s.rest) / s.rest;
      if (strain > s.breakAt) {
        s.dead = true;
        if (this.onBreak) this.onBreak(s);
      }
    }
  }

  solveStick(s) {
    const { a, b } = s;
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 0.0001;
    const diff = ((len - s.rest) / len) * s.stiff;
    dx *= diff;
    dy *= diff;
    // Heavier points move less: weight is a rough mass.
    const wa = a.pinned ? 0 : 1 / a.weight;
    const wb = b.pinned ? 0 : 1 / b.weight;
    const sum = wa + wb;
    if (sum === 0) return;
    a.x += dx * (wa / sum);
    a.y += dy * (wa / sum);
    b.x -= dx * (wb / sum);
    b.y -= dy * (wb / sum);
  }

  collide() {
    // Points first, floor second: a point the push-apart shoves below the
    // floor line is caught by the floor pass in the same step, so nothing
    // ends a step underground.
    this.collidePoints();
    for (const p of this.points) {
      if (p.pinned) continue;
      // The floor segments.
      for (const g of this.ground) {
        this.collideSegment(p, g.x1, g.y1, g.x2, g.y2);
      }
      // The perch the targets sit on.
      this.collideSegment(p, this.perch.x - this.perch.w / 2, this.perch.y,
        this.perch.x + this.perch.w / 2, this.perch.y);
      // The walls, so nothing escapes the yard.
      if (p.x < p.r) { p.x = p.r; }
      if (p.x > TUNE.worldWidth - p.r) { p.x = TUNE.worldWidth - p.r; }
      if (p.y > TUNE.worldHeight + 200) {
        // Fell out the bottom somehow (through the gap is fine, it lands
        // on the pit floor below). Keep it in the world.
        p.y = TUNE.worldHeight + 200;
        p.oy = p.y;
      }
    }
  }

  collidePoints() {
    // Points push each other apart, so crates can stack, planks can rest
    // on planks, and a dropped ball can shove a tower. Only points from
    // different parts collide, and never two points a stick already joins
    // (a wheel's rim passes its own chassis by design — the axle holds it,
    // not a collision). Pinned points never move. The push is the overlap
    // itself, split by weight: never the (min-d)/d ratio, which explodes
    // when two points land exactly on top of each other.
    //
    // The pair loop is O(n²), so the cheap test comes first: most pairs
    // are nowhere near each other, and they should cost a few arithmetic
    // ops, not a pair of string keys and half a dozen map lookups. The
    // linked check and the part-centre work only run for pairs close
    // enough to touch. (Linked pairs are keyed numerically — a string key
    // per pair per pass was the slowest thing in the yard.)
    const linked = new Set();
    for (const s of this.sticks) {
      if (s.dead) continue;
      linked.add(s.a.id * 100000 + s.b.id);
      linked.add(s.b.id * 100000 + s.a.id);
    }
    // Each part's centre, for the stacking rule below: when two points land
    // almost exactly on top of each other there is no direction to push
    // along, so the higher part goes up and the lower part goes down.
    const centerX = new Map();
    const centerY = new Map();
    const counts = new Map();
    for (const p of this.points) {
      centerX.set(p.part, (centerX.get(p.part) ?? 0) + p.x);
      centerY.set(p.part, (centerY.get(p.part) ?? 0) + p.y);
      counts.set(p.part, (counts.get(p.part) ?? 0) + 1);
    }
    for (const [k, v] of centerX) centerX.set(k, v / counts.get(k));
    for (const [k, v] of centerY) centerY.set(k, v / counts.get(k));
    for (let i = 0; i < this.points.length; i++) {
      const a = this.points[i];
      for (let j = i + 1; j < this.points.length; j++) {
        const b = this.points[j];
        if (a.part === b.part) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const min = a.r + b.r;
        // A point counts as touching a little before it overlaps: resting
        // contacts sit exactly min apart, and without the skin they would
        // get no friction at all and slide like ball bearings.
        const skin = min + 3;
        // Cheap reject: out of reach on either axis, or further than the
        // skin in a straight line while outside the skin square — same
        // pairs the old code skipped, just found sooner. The square case
        // (close on both axes but far corner-to-corner) still goes through,
        // because that is where the stacking rule below lives.
        const d2 = dx * dx + dy * dy;
        if (d2 >= skin * skin && (Math.abs(dx) >= skin || Math.abs(dy) >= skin)) continue;
        if (linked.has(a.id * 100000 + b.id)) continue;
        // Stacked parts — one part's centre mostly above the other's, close
        // by: the contact is really between two flat faces, so separate
        // them vertically. Along the point-to-point line, two stacked crates
        // push each other sideways like ball bearings and the tower walks
        // itself apart. "Mostly" vertical, not strictly: a plank resting on
        // two crates has its centre 40px sideways of each crate's. Long
        // parts (a plank, a rope) count only when the centres are close, so
        // a ball at a plank's end still uses the point-to-point line.
        const dcx = (centerX.get(b.part) ?? b.x) - (centerX.get(a.part) ?? a.x);
        const dcy = (centerY.get(b.part) ?? b.y) - (centerY.get(a.part) ?? a.y);
        const stacked = Math.abs(dcy) > 0.7 * Math.abs(dcx) && Math.abs(dcy) > 8
          && Math.hypot(dcx, dcy) < 120;
        let nx;
        let ny;
        let overlap;
        if (stacked) {
          if (Math.abs(dy) >= skin || Math.abs(dx) >= skin) continue;
          nx = 0;
          ny = dcy < 0 ? -1 : 1;
          overlap = Math.max(0, min - Math.abs(dy));
        } else {
          // Pairs past the skin in a straight line do not touch, even
          // when both axes sit inside the skin square — that square case
          // belongs to the stacking branch above, not this one.
          if (d2 >= skin * skin) continue;
          // Nearly coincident: no centre line to push along, so split them
          // vertically by which part sits higher.
          if (d2 > 4) {
            const d = Math.sqrt(d2);
            nx = dx / d;
            ny = dy / d;
            overlap = Math.max(0, min - d);
          } else {
            nx = 0;
            const aHigher = (centerY.get(a.part) ?? a.y) <= (centerY.get(b.part) ?? b.y);
            ny = aHigher ? 1 : -1;
            overlap = min;
          }
        }
        const wa = a.pinned ? 0 : 1 / a.weight;
        const wb = b.pinned ? 0 : 1 / b.weight;
        const sum = wa + wb;
        if (sum === 0) continue;
        if (overlap > 0) {
          // Resolve the overlap a little at a time: two points that spawn
          // exactly on top of each other overlap by their whole diameter,
          // and shoving them the full 10px apart in one pass would fling
          // them off each other at 5px a step. Two pixels a pass, over the
          // five passes, separates them without the bounce.
          const push = Math.min(overlap, 2);
          const shareA = wa / sum;
          const shareB = wb / sum;
          a.x -= nx * push * shareA;
          a.y -= ny * push * shareA;
          b.x += nx * push * shareB;
          b.y += ny * push * shareB;
          // The push moves the previous positions by the same amount, so
          // separating does not invent velocity: the points keep whatever
          // speed they arrived with, and the closing correction below
          // takes the approach speed out of that separately.
          a.ox -= nx * push * shareA;
          a.oy -= ny * push * shareA;
          b.ox += nx * push * shareB;
          b.oy += ny * push * shareB;
        }
        // The point the contact lifts is the one being held up. This runs
        // for every touching pair, not just overlapping ones: a resting
        // contact sits exactly min apart, with no overlap to push.
        if (ny < 0) b.supported = true;
        else if (ny > 0) a.supported = true;
        // The push above moves positions only, and in verlet the velocity
        // lives in (position - previous position): without touching the
        // previous positions, a resting contact keeps the downward velocity
        // its sticks keep feeding it, and the upper crate ratchets down
        // through the lower one a fraction of a pixel per step. So cancel
        // the part of the relative velocity that is closing the gap: a
        // resting contact ends with no approach speed left.
        const rvx = (a.x - a.ox) - (b.x - b.ox);
        const rvy = (a.y - a.oy) - (b.y - b.oy);
        const closing = rvx * nx + rvy * ny;
        if (closing > 0) {
          // a's previous position moves with the push, b's against it, so
          // their relative speed along the contact normal ends at zero:
          // the pair stops closing and moves together instead.
          a.ox += nx * closing * (wa / sum);
          a.oy += ny * closing * (wa / sum);
          b.ox -= nx * closing * (wb / sum);
          b.oy -= ny * closing * (wb / sum);
        }
        // Friction: two points touching should not slide past each other
        // like ball bearings, or no crate would ever stay stacked on
        // another. Damp their relative slide along the contact by moving
        // their previous positions, which is how velocity lives in verlet.
        // It applies inside the skin, not just on overlap, so a resting
        // stack stays put instead of slowly drifting apart.
        const tx = -ny;
        const ty = nx;
        const slide = rvx * tx + rvy * ty;
        const grip = 0.35 * slide;
        a.ox += tx * grip * (wa / sum);
        a.oy += ty * grip * (wa / sum);
        b.ox -= tx * grip * (wb / sum);
        b.oy -= ty * grip * (wb / sum);
      }
    }
  }

  // Push a point out of a floor segment, with a bit of bounce and friction.
  collideSegment(p, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy || 1;
    // tRaw says where the point's centre sits along the segment before
    // clamping: inside [0, 1] it is over the segment, outside it it has
    // gone past the end. The old code tested the clamped t against 0.05
    // and 0.95, which left a dead zone at each end — a plank end resting
    // 10px from the gap edge got no tunnelling protection at all, and
    // once dragged below the line it was read as belonging underneath.
    const tRaw = ((p.x - x1) * dx + (p.y - y1) * dy) / len2;
    let t = tRaw;
    t = Math.max(0, Math.min(1, t));
    const cx = x1 + dx * t;
    const cy = y1 + dy * t;
    let nx = p.x - cx;
    let ny = p.y - cy;
    const dist = Math.hypot(nx, ny) || 0.0001;
    if (dist >= p.r) {
      // It ended out of reach, but it may have crossed the line on its way
      // here: the sticks can drag a point further in one step than its own
      // fall. If it was on the other side last step, and the crossing is
      // through the middle of the segment (not past its end, where things
      // are allowed to fall off into the gap), put it back on its own side.
      const pvx = p.ox - cx;
      const pvy = p.oy - cy;
      const prevDist = Math.hypot(pvx, pvy);
      if (tRaw >= 0 && tRaw <= 1 && prevDist > 0.01 && prevDist < 24
        && (nx * pvx + ny * pvy) < 0) {
        const ux = pvx / prevDist;
        const uy = pvy / prevDist;
        const vx = p.x - p.ox;
        const vy = p.y - p.oy;
        const vn = vx * ux + vy * uy;
        p.x = cx + ux * p.r;
        p.y = cy + uy * p.r;
        // Keep the slide along the line, drop the part that went through it.
        p.ox = p.x - (vx - vn * ux);
        p.oy = p.y - (vy - vn * uy);
        if (uy < 0) p.supported = true; // pushed up: something holds it
      }
      return;
    }
    // Which side it belongs to is where it was last step, not where it is
    // now: a point that just crossed the line sits below it, and pushing
    // along its current offset would shove it through the floor (to
    // cy + r) instead of back out of it (to cy - r). When it spawns
    // exactly on the line, last step tells nothing — then its motion does:
    // it came from the way opposite its velocity, and a still point goes up.
    const pvx = p.ox - cx;
    const pvy = p.oy - cy;
    const prevDist = Math.hypot(pvx, pvy);
    let ux = nx / dist;
    let uy = ny / dist;
    if (prevDist > 0.01 && (nx * pvx + ny * pvy) < 0) {
      ux = pvx / prevDist;
      uy = pvy / prevDist;
    } else if (prevDist <= 0.01) {
      const mvx = p.x - p.ox;
      const mvy = p.y - p.oy;
      const speed = Math.hypot(mvx, mvy);
      if (speed > 0.01) {
        ux = -mvx / speed;
        uy = -mvy / speed;
      } else {
        ux = 0;
        uy = -1;
      }
    }
    // How fast it was coming in, for the thud sound.
    const vx = p.x - p.ox;
    const vy = p.y - p.oy;
    const into = -(vx * ux + vy * uy);
    p.x = cx + ux * p.r;
    p.y = cy + uy * p.r;
    // Bounce back a little, scrub the sideways slide a touch. The bounce
    // is v' = v + (1+e) * into * n, where into is how fast it was coming
    // in along the normal: the plus sign matters, a minus would fling it
    // through the floor instead of off it.
    const rest = p.bounce;
    p.ox = p.x - (vx + (1 + rest) * into * ux) * 0.985;
    p.oy = p.y - (vy + (1 + rest) * into * uy);
    if (uy < 0) p.supported = true; // pushed up: something holds it
    if (into > 6 && this.onImpact) this.onImpact(p, into);
  }

  // Blow everything inside a circle away from its centre. Bombs use this.
  explode(x, y, radius, push) {
    for (const p of this.points) {
      if (p.pinned) continue;
      const dx = p.x - x;
      const dy = p.y - y;
      const d = Math.hypot(dx, dy);
      if (d > radius || d < 0.01) continue;
      const f = (1 - d / radius) * push * TUNE.step;
      p.x += (dx / d) * f;
      p.y += (dy / d) * f - f * 0.25;
    }
    for (const s of this.sticks) {
      if (s.dead) continue;
      const mx = (s.a.x + s.b.x) / 2;
      const my = (s.a.y + s.b.y) / 2;
      if (Math.hypot(mx - x, my - y) < radius * 0.75) {
        s.dead = true;
        if (this.onBreak) this.onBreak(s);
      }
    }
  }
}
