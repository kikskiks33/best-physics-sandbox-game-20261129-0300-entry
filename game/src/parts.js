// The parts a player can build with. Each factory drops a little cluster
// of points and sticks into the world and hands back a part record the
// game keeps: its id, what kind it is, where its points are, and anything
// extra the renderer or the challenges need to know (a bomb's fuse, a
// fan's aim).
//
// A part is just points + sticks, so everything in the yard — a plank, a
// wheel, a whole cart — breaks, rolls and flies by the same rules.

import { TUNE, PALETTE } from './config.js';
import { makePoint, makeStick, newPartId } from './physics.js';

function registerPart(world, points, sticks, kind, extra = {}) {
  const id = newPartId();
  for (const p of points) { p.part = id; world.addPoint(p); }
  for (const s of sticks) { s.part = id; world.addStick(s); }
  return { id, kind, points, sticks, ...extra };
}

// A plank between two dragged points: a little ladder of points, two
// rows along its length with rungs between them, so nothing slips through
// the middle of it. Stiff edges, both diagonals, and it snaps when stressed.
export function makePlank(world, x1, y1, x2, y2) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const clamped = Math.max(TUNE.plank.minLen, Math.min(TUNE.plank.maxLen, len));
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const ux = Math.cos(ang);
  const uy = Math.sin(ang);
  const nx = -uy * (TUNE.plank.thick / 2);
  const ny = ux * (TUNE.plank.thick / 2);
  // One point pair every ~16px along the plank (see TUNE.plank.spacing),
  // so nothing it is meant to hold up can thread between the points. A
  // wheel's rim points used to slip straight through a 40px ladder and a
  // whole cart would drop through its own bridge. Plank points are light
  // (0.6) on purpose: a bridge is planks resting on planks, and at full
  // weight each one dragged the next down with it until the chain slid
  // into the pit.
  const segs = Math.max(1, Math.round(clamped / TUNE.plank.spacing));
  const top = [];
  const bottom = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs - 0.5;
    const cx = mx + ux * clamped * t;
    const cy = my + uy * clamped * t;
    top.push(makePoint(cx + nx, cy + ny, { r: 5, bounce: 0.15, weight: 0.6 }));
    bottom.push(makePoint(cx - nx, cy - ny, { r: 5, bounce: 0.15, weight: 0.6 }));
  }
  const points = [...top, ...bottom];
  const sticks = [];
  const wood = { breakAt: TUNE.plank.breakStrain, kind: 'wood' };
  // The rungs are the beam's internal bracing: they hold its shape, they
  // do not carry the load, so they do not snap. A cart's wheel grinding
  // over a plank end used to pop them — a 10px rung breaks on a 5px
  // shove — and the beam came apart under a perfectly ordinary crossing.
  // The beam still breaks when it is really overloaded, through its edge
  // and diagonal sticks.
  const rung = { breakAt: Infinity, kind: 'wood' };
  for (let i = 0; i < segs; i++) {
    sticks.push(makeStick(top[i], top[i + 1], wood));
    sticks.push(makeStick(bottom[i], bottom[i + 1], wood));
    sticks.push(makeStick(top[i], bottom[i], rung));
    sticks.push(makeStick(top[i], bottom[i + 1], wood));
    sticks.push(makeStick(top[i + 1], bottom[i], wood));
  }
  sticks.push(makeStick(top[segs], bottom[segs], rung));
  return registerPart(world, points, sticks, 'plank', { angle: ang, len: clamped });
}

// A single bouncy ball. One point, a big radius, and a lot of bounce.
export function makeBall(world, x, y) {
  const p = makePoint(x, y, {
    r: TUNE.ball.radius, bounce: TUNE.ball.bounce, kind: 'ball', weight: 2,
  });
  return registerPart(world, [p], [], 'ball', { radius: TUNE.ball.radius });
}

// A wheel: a hub, eight rim points, spokes and a rim ring. It rolls
// because the rim is round and the hub is free to spin inside it. The
// hub's collision radius is small on purpose — a fat hub catches on the
// square end of a plank the wheel is trying to climb onto, and a wheel
// whose centre is jammed cannot roll anywhere. The rim does the rolling.
export function makeWheel(world, x, y) {
  const hub = makePoint(x, y, { r: 3, bounce: 0.3, kind: 'wheel-hub', weight: 1.5 });
  const rim = [];
  const sticks = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    rim.push(makePoint(x + Math.cos(a) * TUNE.wheel.radius,
      y + Math.sin(a) * TUNE.wheel.radius, { r: 4, bounce: TUNE.wheel.bounce, kind: 'wheel-rim' }));
  }
  for (let i = 0; i < 8; i++) {
    sticks.push(makeStick(hub, rim[i], { breakAt: 0.5, kind: 'spoke' }));
    sticks.push(makeStick(rim[i], rim[(i + 1) % 8], { breakAt: 0.5, kind: 'rim' }));
  }
  return registerPart(world, [hub, ...rim], sticks, 'wheel', { radius: TUNE.wheel.radius });
}

// A crate: a square box with a midpoint on each edge, so balls cannot
// slip through its sides, and diagonals so it keeps its shape.
export function makeCrate(world, x, y) {
  const s = TUNE.crate.size / 2;
  const corners = [
    makePoint(x - s, y - s, { r: 5, bounce: 0.1 }),
    makePoint(x + s, y - s, { r: 5, bounce: 0.1 }),
    makePoint(x + s, y + s, { r: 5, bounce: 0.1 }),
    makePoint(x - s, y + s, { r: 5, bounce: 0.1 }),
  ];
  const mids = [
    makePoint(x, y - s, { r: 5, bounce: 0.1 }),
    makePoint(x + s, y, { r: 5, bounce: 0.1 }),
    makePoint(x, y + s, { r: 5, bounce: 0.1 }),
    makePoint(x - s, y, { r: 5, bounce: 0.1 }),
  ];
  const points = [...corners, ...mids];
  const sticks = [];
  const wood = { breakAt: TUNE.crate.breakStrain, kind: 'wood' };
  for (let i = 0; i < 4; i++) {
    sticks.push(makeStick(corners[i], mids[i], wood));
    sticks.push(makeStick(mids[i], corners[(i + 1) % 4], wood));
  }
  sticks.push(makeStick(corners[0], corners[2], wood));
  sticks.push(makeStick(corners[1], corners[3], wood));
  return registerPart(world, points, sticks, 'crate', { size: TUNE.crate.size });
}

// A rope between two dragged points: a chain of small links, each one a
// stick. The ends are not pinned — they just hang. Pin them by grabbing
// if you want them held. Simple is better here.
export function makeRope(world, x1, y1, x2, y2) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const links = Math.max(2, Math.min(TUNE.rope.maxLinks, Math.round(len / TUNE.rope.link)));
  const points = [];
  const sticks = [];
  for (let i = 0; i <= links; i++) {
    const t = i / links;
    points.push(makePoint(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t,
      { r: 3, bounce: 0.1, kind: 'rope', weight: 0.5 }));
  }
  for (let i = 0; i < links; i++) {
    sticks.push(makeStick(points[i], points[i + 1],
      { breakAt: TUNE.rope.breakStrain, kind: 'rope' }));
  }
  return registerPart(world, points, sticks, 'rope', {});
}

// A spring between two dragged points: one soft stick that stretches and
// boings back. It pulls, it never quite sits still, and that is the fun.
export function makeSpring(world, x1, y1, x2, y2) {
  const a = makePoint(x1, y1, { r: 5, bounce: 0.2, kind: 'spring-end' });
  const b = makePoint(x2, y2, { r: 5, bounce: 0.2, kind: 'spring-end' });
  const stick = makeStick(a, b, { stiff: TUNE.spring.softness, kind: 'spring' });
  return registerPart(world, [a, b], [stick], 'spring', {});
}

// A bomb: a heavy ball with a fuse. The game watches fuseLeft and calls
// world.explode when it runs out.
export function makeBomb(world, x, y) {
  const p = makePoint(x, y, { r: 14, bounce: 0.25, kind: 'bomb', weight: 2.5 });
  return registerPart(world, [p], [], 'bomb', { fuseLeft: TUNE.bomb.fuse, x, y });
}

// A fan: a pinned base with a spinning blade. It never moves, it just
// pushes the air in front of it. aim is a unit vector.
export function makeFan(world, x, y, aimX, aimY) {
  const len = Math.hypot(aimX, aimY) || 1;
  const base = makePoint(x, y, { r: 10, pinned: true, kind: 'fan-base' });
  return registerPart(world, [base], [], 'fan',
    { aimX: aimX / len, aimY: aimY / len, spin: 0 });
}

// An orange target crate for the knock-down challenge. Same build as a
// crate, painted orange, and the challenge watches where it ends up.
export function makeTarget(world, x, y) {
  const part = makeCrate(world, x, y);
  part.kind = 'target';
  part.homeX = x;
  part.homeY = y;
  return part;
}

// The little wind-up cart: a plank chassis on two wheels, with a motor
// that putters it to the right. The bridge challenge is about getting it across.
export function makeCart(world, x, y) {
  const parts = [];
  // The chassis rides high enough that the wheels' top rim points clear
  // it: a wheel that rubs its own cart would judder instead of rolling.
  // With 28px wheels the chassis sits at y-42, so the rim tops (y-28)
  // still clear its underside (y-37) by a few pixels.
  const chassis = makePlank(world, x - 34, y - 42, x + 34, y - 42);
  const wheelL = makeWheel(world, x - 22, y);
  const wheelR = makeWheel(world, x + 22, y);
  // Loose axle sticks so the wheels stay under the cart but can spin.
  // Each axle runs from the chassis end above its wheel straight down
  // to the hub. The right one used to hang off the second point of the
  // top row — a long diagonal from the left end — so the front wheel
  // could tuck itself under the chassis instead of rolling, and on a
  // bridge it dropped into the gap while the rear wheel stayed up top.
  // The top row is the first half of the chassis points, so its last
  // point is the right end.
  const topCount = chassis.points.length / 2;
  const axleL = makeStick(chassis.points[0], wheelL.points[0], { stiff: 0.15, kind: 'axle' });
  const axleR = makeStick(chassis.points[topCount - 1], wheelR.points[0], { stiff: 0.15, kind: 'axle' });
  axleL.part = chassis.id;
  axleR.part = chassis.id;
  world.addStick(axleL);
  world.addStick(axleR);
  chassis.sticks.push(axleL, axleR);
  return {
    id: chassis.id,
    kind: 'cart',
    points: [...chassis.points, ...wheelL.points, ...wheelR.points],
    sticks: [...chassis.sticks, ...wheelL.sticks, ...wheelR.sticks],
    wheels: [wheelL, wheelR],
    chassis,
    x, y,
  };
}
