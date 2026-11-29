// Tumble Yard — the game itself. It owns the world, the parts in it, the
// particles, the challenges, and the frame loop. Everything the other
// files do — physics, parts, drawing, input, challenges — plugs in here.
//
// A note on the cart: it is one part in `parts` (kind 'cart'), but the
// physics world holds its chassis and wheels as separate part ids,
// because the wheels need to spin free. The renderer draws the cart
// whole; the wheels are marked hidden so they are not drawn twice.

import { TUNE, TOOLS, CHALLENGES, FEATS } from './config.js';
import { World } from './physics.js';
import {
  makePlank, makeBall, makeWheel, makeCrate, makeRope,
  makeSpring, makeBomb, makeFan, makeTarget, makeCart,
} from './parts.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { Challenges } from './challenges.js';
import { scenes } from './scenes.js';
import { sfx, unlockSound, toggleMute } from './sound.js';
import { mulberry32 } from './rng.js';

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.world = new World();
    this.renderer = new Renderer(canvas);
    this.challenges = new Challenges(this);
    this.parts = []; // every part, for drawing and for the challenges
    this.targets = [];
    this.fans = [];
    this.bombs = [];
    this.cart = null;
    this.particles = [];
    this.tool = 'plank';
    this.cartGo = false; // the cart's motor: off until the player sends it
    this.tools = TOOLS;
    this.paused = false;
    this.showPauseMenu = false; // the feats menu, only for a player's pause
    this.moon = false;
    this.slowmo = false; // hold S (or the turtle button): the yard at quarter speed
    this.timeScale = 1;
    this.popups = []; // floating "+150" score popups, drawn by the renderer
    this.feats = new Set(); // feat ids earned this yard
    this.toast = null; // { text, until } — the little feat toast at the bottom
    this.ghost = null;
    this.ghostPlank = null;
    this.rng = mulberry32(7);
    this.sceneName = 'yard';
    this.leftover = 0; // sim time waiting to be stepped, in seconds
    this.lastFrame = 0;

    // A snapped stick puffs splinters and cracks; a hard landing thuds.
    // Splinters match what broke — wood brown for a plank, rope tan for
    // a rope — so a snapping rope reads as a rope, not a plank.
    this.world.onBreak = (stick) => {
      const mx = (stick.a.x + stick.b.x) / 2;
      const my = (stick.a.y + stick.b.y) / 2;
      const color = stick.kind === 'rope' ? '#d9c08a' : '#b07a3f';
      this.burst(mx, my, 8, color, 60);
      sfx.snap();
    };
    this.world.onImpact = (point, speed) => {
      if (speed > 9) sfx.thud(speed);
    };

    this.input = new Input(this, canvas);
    this.input.attach();
  }

  // --- starting up ---

  // `scene` comes from the page's ?scene= parameter: yard by default, the
  // shot scenes for screenshots. Unknown names fall back to the yard.
  loadScene(name) {
    this.sceneName = scenes[name] ? name : 'yard';
    this.clearYardState();
    this.parkYard();
    scenes[this.sceneName](this);
    // Building a scene places planks and ropes through the same methods
    // a player's clicks call, so the scene itself "earns" feats and pops
    // a toast. A staged yard starts with none of that: the feats belong
    // to play, not to the set-up. (Score popups from a scene's win()
    // stay — the result shot wants its "+150" visible.)
    this.feats = new Set();
    this.toast = null;
    // The build shot keeps its next plank as a ghost, so the screenshot
    // shows a player mid-placement.
    if (this.ghostPlank) this.ghost = { kind: 'plank', ...this.ghostPlank };
  }

  // Empty the yard back to nothing: no parts, no targets, no fans, no
  // bombs, no cart, no particles, no popups, no toast, no feats, no
  // slow-mo, no ghost. A fresh yard starts with nothing earned and
  // nothing placed; the feats belong to the yard you played them in.
  clearYardState() {
    this.world.clear();
    this.parts = [];
    this.targets = [];
    this.fans = [];
    this.bombs = [];
    this.cart = null;
    this.particles = [];
    this.popups = [];
    this.toast = null;
    this.feats = new Set();
    if (this.slowmo) this.setSlowmo(false);
    this.ghost = null;
    this.ghostPlank = null;
    this.challenges = new Challenges(this);
  }

  // Park the yard: calm air, normal gravity, cart parked. The wind from
  // a gust and a rolling cart do not carry over, or the new yard's
  // targets get blown off their perch before the player has touched
  // anything. Same for gravity: moon mode belongs to the yard you were
  // playing, not the next one — and a staged screenshot scene starts on
  // normal gravity unless it asks for the moon itself.
  parkYard() {
    this.world.wind = 0;
    this.moon = false;
    this.world.gravity = TUNE.gravity;
    const grav = document.getElementById('gravityBtn');
    if (grav) grav.textContent = '🌍 Gravity: NORMAL';
    this.cartGo = false;
    const go = document.getElementById('goBtn');
    if (go) go.textContent = '▶ Send cart';
  }

  start() {
    const params = new URLSearchParams(location.search);
    // ?freeze=1 holds the sim still from the first frame: the screenshot
    // scenes are stepped by hand from there, so the same scene always
    // renders the same frame. Normal play ignores it entirely.
    if (params.get('freeze')) this.paused = true;
    // Toolbar first, scene second: picking the default tool clears the
    // ghost preview, and the build scene sets one — the other way round
    // the toolbar wiped it before the screenshot was ever taken.
    this.buildToolbar();
    this.buildChallengePanel();
    this.loadScene(params.get('scene') || 'yard');
    this.wireButtons();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.lastFrame = performance.now();
    requestAnimationFrame((now) => this.tick(now));
  }

  // One frame: step the sim forward by the real time since the last
  // frame (capped, so a tab that slept doesn't jump), draw the yard,
  // and ask for the next frame. Slow-mo only stretches real time: the
  // sim still steps in fixed 1/60s chunks, just fewer of them per
  // frame, so a slow-mo run and a full-speed run end in exactly the
  // same place.
  tick(now) {
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    if (!this.paused) {
      this.leftover += dt * this.timeScale;
      let n = 0;
      while (this.leftover >= TUNE.step && n < TUNE.maxStepsPerFrame) {
        this.step(TUNE.step);
        this.leftover -= TUNE.step;
        n++;
      }
      // A slow frame that still owes more than three steps just drops
      // the rest: the sim would rather lose a little time than spiral.
      if (n === TUNE.maxStepsPerFrame) this.leftover = 0;
    }
    this.renderer.draw(this);
    requestAnimationFrame((t) => this.tick(t));
  }

  resize() {
    this.renderer.resize(window.innerWidth, window.innerHeight);
  }

  // One fixed physics step, plus everything that runs once a step: fans
  // blowing, bombs ticking, the cart puttering, the challenges checking.
  step(dt) {
    this.blowFans(dt);

    this.driveCart();

    this.tickBombs(dt);

    // The global wind gust fades back to still air.
    if (Math.abs(this.world.wind) > 1) {
      this.world.wind *= 0.985;
    }

    this.world.step(dt);
    this.updateParticles(dt);
    // Popups float up and fade on sim time, so a stepped screenshot
    // catches them mid-rise instead of wherever the wall clock left them.
    this.popups = this.popups.filter((p) => this.world.time < p.until);
    if (this.toast && this.world.time > this.toast.until) this.toast = null;
    this.challenges.check();
    // Feats that watch the yard rather than a single click: height is
    // checked every step, the hat-trick the moment the third contract lands.
    if (this.challenges.bestHeight >= 300) this.earnFeat('high-rise');
    if (this.challenges.stars === 3) this.earnFeat('hat-trick');
  }

  // Fans push whatever is in front of them, inside a cone along the
  // direction they aim. The push falls off with distance, and it is
  // applied the verlet way — straight onto the point's position — so it
  // plays nicely with the solver instead of fighting it.
  blowFans(dt) {
    for (const fan of this.fans) {
      if (!fan.on) continue;
      const base = fan.points[0];
      const reach = TUNE.fan.reach;
      const cone = reach * TUNE.fan.cone;
      for (const p of this.world.points) {
        if (p.pinned || p === base) continue;
        const dx = p.x - base.x;
        const dy = p.y - base.y;
        const along = dx * fan.aimX + dy * fan.aimY;
        const side = Math.abs(dx * fan.aimY - dy * fan.aimX);
        if (along <= 0 || along >= reach || side >= cone) continue;
        const f = (1 - along / reach) * TUNE.fan.push * dt * dt;
        p.x += fan.aimX * f;
        p.y += fan.aimY * f;
      }
      fan.spin += dt;
    }
  }

  // The cart putters right, gently, but only once the player sends it:
  // it sits parked with its handbrake on until then, so it never rolls
  // itself into the gap while the player is still building. The motor
  // works the verlet way — shove every cart point's previous position
  // backwards and the whole cart gains forward speed, up to the top
  // speed. Pushing only the wheel hubs never worked: the sleeping
  // stack-damping on the rim points touching the floor ate it, and the
  // cart crawled at a few pixels a second.
  driveCart() {
    if (!this.cart || !this.cartGo) return;
    const c = this.cartCenter();
    // The motor only drives while the cart is down near the ground:
    // it rides at about groundY-74 on the ground and groundY-94 on a
    // plank, and under moon gravity it bounces a good way above that,
    // so groundY-140 leaves room for the bounce and only cuts the
    // motor while it is properly airborne.
    if (!c || c.y <= TUNE.groundY - 140) return;
    const hub = this.cart.wheels[0].points[0];
    const speed = (hub.x - hub.ox) / TUNE.step;
    if (speed >= TUNE.cart.topSpeed) return;
    const shove = TUNE.cart.accel * TUNE.step * TUNE.step;
    for (const p of this.cart.points) p.ox -= shove;
  }

  // Bombs tick down, then go off: a blast in the world, a burst of
  // particles, a boom, and the bomb itself is gone.
  tickBombs(dt) {
    for (const bomb of [...this.bombs]) {
      bomb.fuseLeft -= dt;
      if (bomb.fuseLeft > 0) continue;
      const p = bomb.points[0];
      this.world.explode(p.x, p.y, TUNE.bomb.blastRadius, TUNE.bomb.blastPush);
      this.burst(p.x, p.y, 40, '#ff9a3d', 260);
      this.burst(p.x, p.y, 24, '#5a5a5a', 140);
      this.burst(p.x, p.y, 12, '#ffd23e', 320);
      sfx.boom();
      this.removePart(bomb);
      this.bombs = this.bombs.filter((b) => b !== bomb);
      this.challenges.bombsUsed++;
      this.earnFeat('big-bang');
    }
  }

  // A floating score popup where something was won: "+150 — Contract 2
  // done!" drifting up for a couple of seconds, then gone.
  popup(text, x, y) {
    this.popups.push({ text, x, y, born: this.world.time, until: this.world.time + 2.2 });
  }

  // Feats toast once — the Set makes sure of that — and the pause menu
  // lists the whole set, earned or not, so a player can chase them.
  earnFeat(id) {
    if (this.feats.has(id)) return;
    this.feats.add(id);
    const def = FEATS.find((f) => f.id === id);
    if (def) {
      this.toast = { text: `Feat! ${def.label}`, until: this.world.time + 3 };
      sfx.pop();
    }
  }

  // --- placing and removing parts ---

  addPart(part) {
    this.parts.push(part);
    this.challenges.partsPlaced++;
    sfx.pop();
    return part;
  }

  placePlank(x1, y1, x2, y2) {
    const part = this.addPart(makePlank(this.world, x1, y1, x2, y2));
    this.earnFeat('first-plank');
    return part;
  }
  placeBall(x, y) { return this.addPart(makeBall(this.world, x, y)); }
  placeWheel(x, y) { return this.addPart(makeWheel(this.world, x, y)); }
  placeCrate(x, y) { return this.addPart(makeCrate(this.world, x, y)); }
  placeRope(x1, y1, x2, y2) {
    const part = this.addPart(makeRope(this.world, x1, y1, x2, y2));
    this.earnFeat('rope-rigger');
    return part;
  }
  placeSpring(x1, y1, x2, y2) {
    const part = this.addPart(makeSpring(this.world, x1, y1, x2, y2));
    sfx.boing();
    return part;
  }
  placeBomb(x, y) {
    const part = this.addPart(makeBomb(this.world, x, y));
    this.bombs.push(part);
    return part;
  }
  placeFan(x, y, ax, ay) {
    const part = this.addPart(makeFan(this.world, x, y, ax, ay));
    part.on = true;
    this.fans.push(part);
    return part;
  }
  placeTarget(x, y) {
    const part = this.addPart(makeTarget(this.world, x, y));
    this.targets.push(part);
    return part;
  }

  placeCart(x, y) {
    const cart = makeCart(this.world, x, y);
    // Hide the cart's own wheels from the parts list — the renderer draws
    // them as part of the cart, so listing them twice would double-draw.
    cart.wheels.forEach((w) => { w.hidden = true; });
    this.parts.push(cart);
    this.cart = cart;
    sfx.pop();
    return cart;
  }

  erasePart(part) {
    this.removePart(part);
    this.burst(this.partCenter(part)?.x ?? 0, this.partCenter(part)?.y ?? 0,
      6, '#999', 50);
  }

  removePart(part) {
    this.world.removePart(part.id);
    this.parts = this.parts.filter((p) => p !== part);
    if (part.kind === 'cart') {
      // The cart's wheels live under their own ids in the world.
      for (const wheel of part.wheels) this.world.removePart(wheel.id);
      if (this.cart === part) this.cart = null;
    }
    if (part.kind === 'target') this.targets = this.targets.filter((t) => t !== part);
    if (part.kind === 'fan') this.fans = this.fans.filter((f) => f !== part);
    if (part.kind === 'bomb') this.bombs = this.bombs.filter((b) => b !== part);
  }

  // --- lookups the input and the challenges share ---

  nearestPoint(x, y, maxDist) {
    let best = null;
    let bestD = maxDist;
    for (const p of this.world.points) {
      if (p.pinned) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  partAt(x, y) {
    // The nearest point of any part, so clicking a plank's end erases it
    // just as well as clicking its middle.
    let best = null;
    let bestD = 30;
    for (const part of this.parts) {
      if (part.hidden) continue;
      for (const p of part.points) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestD) { bestD = d; best = part; }
      }
    }
    return best;
  }

  partCenter(part) {
    if (!part.points.length) return null;
    let x = 0;
    let y = 0;
    for (const p of part.points) { x += p.x; y += p.y; }
    return { x: x / part.points.length, y: y / part.points.length };
  }

  cartCenter() {
    return this.cart ? this.partCenter(this.cart.chassis) : null;
  }

  // Particles: dust, splinters, confetti. They are just dots with a
  // velocity and a lifetime; the renderer draws them, updateParticles
  // moves them.

  burst(x, y, n, color, speed) {
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= TUNE.maxParticles) return;
      const a = this.rng() * Math.PI * 2;
      const v = (0.3 + this.rng() * 0.7) * speed;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - speed * 0.25,
        life: 0.6 + this.rng() * 0.7,
        maxLife: 1.3,
        size: 3 + this.rng() * 6,
        color,
        shape: this.rng() > 0.5 ? 'rect' : 'dot',
        rot: this.rng() * Math.PI,
        spin: (this.rng() - 0.5) * 8,
      });
    }
  }

  celebrate(kind) {
    const colors = ['#ffd23e', '#e23b3b', '#4f8fd0', '#69a854', '#ff8f6b'];
    for (let i = 0; i < TUNE.confettiBurst; i++) {
      if (this.particles.length >= TUNE.maxParticles) break;
      this.particles.push({
        x: 300 + this.rng() * 680,
        y: 120 + this.rng() * 120,
        vx: (this.rng() - 0.5) * 120,
        vy: 40 + this.rng() * 120,
        life: 1.6 + this.rng(),
        maxLife: 2.6,
        size: 5 + this.rng() * 6,
        color: colors[i % colors.length],
        shape: 'rect',
        rot: this.rng() * Math.PI,
        spin: (this.rng() - 0.5) * 10,
      });
    }
    sfx.win();
  }

  updateParticles(dt) {
    for (const pt of this.particles) {
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 500 * dt; // confetti and splinters fall, too
      pt.rot += pt.spin * dt;
    }
    this.particles = this.particles.filter((pt) => pt.life > 0);
  }

  // --- the buttons and toggles ---

  setTool(id) {
    this.tool = id;
    this.ghost = null;
    document.querySelectorAll('#toolbar button').forEach((b) => {
      b.classList.toggle('active', b.dataset.tool === id);
    });
    const hint = TOOLS.find((t) => t.id === id);
    const hintEl = document.getElementById('hint');
    if (hintEl && hint) hintEl.textContent = `${hint.label} — ${hint.hint}`;
  }

  togglePause() {
    this.paused = !this.paused;
    // The menu follows the button, not the flag: the screenshot driver
    // freezes the yard by setting paused directly, and its pictures must
    // show the yard, not a menu.
    this.showPauseMenu = this.paused;
    const btn = document.getElementById('pauseBtn');
    if (btn) btn.textContent = this.paused ? '▶ Play' : '⏸ Pause';
  }

  toggleGravity() {
    this.moon = !this.moon;
    this.world.gravity = this.moon ? TUNE.moonGravity : TUNE.gravity;
    const btn = document.getElementById('gravityBtn');
    // The button is the gravity pill: it always says which gravity the
    // yard is running under, moon icon and all, so a screenshot can show it.
    if (btn) btn.textContent = this.moon ? '🌙 Gravity: MOON' : '🌍 Gravity: NORMAL';
    if (this.moon) this.earnFeat('moonwalk');
  }

  // Slow-mo, on or off. The button toggles it for mouse players; holding
  // S does the same while the key is down (see input.js).
  setSlowmo(on) {
    this.slowmo = on;
    this.timeScale = on ? TUNE.slowmoScale : 1;
    const btn = document.getElementById('slowmoBtn');
    if (btn) {
      btn.textContent = on ? '🐢 Slow-mo: ON (×0.25)' : '🐢 Slow-mo (S)';
      btn.classList.toggle('active', on);
    }
    const pill = document.getElementById('slowmoPill');
    if (pill) pill.style.display = on ? '' : 'none';
  }

  toggleMute() {
    const muted = toggleMute();
    const btn = document.getElementById('muteBtn');
    if (btn) btn.textContent = muted ? '🔇 Muted' : '🔊 Sound on';
  }

  gust() {
    // A gust from the left: strong enough to matter, gone in a few seconds.
    this.world.wind = 900;
    this.burst(60, 300, 20, 'rgba(255,255,255,0.9)', 200);
    this.earnFeat('gusty');
  }

  // Send the cart on its way, or stop it where it is. The button in the
  // top bar and a click on the cart itself both do this.
  toggleCart() {
    if (!this.cart) return;
    this.cartGo = !this.cartGo;
    const btn = document.getElementById('goBtn');
    if (btn) btn.textContent = this.cartGo ? '✋ Stop cart' : '▶ Send cart';
    // The motor's points skip the physics sleep while it runs (see
    // physics.js): the sleep would eat the motor's push before the cart
    // ever got rolling. Parked, they sleep like everything else.
    for (const p of this.cart.points) p.motor = this.cartGo;
    if (this.cartGo) {
      sfx.pop();
      this.earnFeat('cart-driver');
    }
  }

  clearYard() {
    this.loadScene('yard');
    const btn = document.getElementById('clearBtn');
    if (btn) {
      btn.textContent = 'Cleared!';
      setTimeout(() => { btn.textContent = '🧹 Clear'; }, 900);
    }
  }

  unlockSound() {
    unlockSound();
  }

  // --- the DOM around the canvas ---

  buildToolbar() {
    const bar = document.getElementById('toolbar');
    for (const tool of TOOLS) {
      const b = document.createElement('button');
      b.dataset.tool = tool.id;
      b.innerHTML = `<span class="key">${tool.key}</span> ${tool.label}`;
      b.title = tool.hint;
      b.addEventListener('click', () => { this.setTool(tool.id); b.blur(); });
      bar.appendChild(b);
    }
    this.setTool('plank');
  }

  buildChallengePanel() {
    const panel = document.getElementById('challenges');
    CHALLENGES.forEach((c, i) => {
      const div = document.createElement('div');
      div.className = 'challenge';
      div.id = `challenge-${c.id}`;
      div.innerHTML = `<b>Contract ${i + 1}: ${c.title}</b><span>${c.text}</span><i>${c.reward} · ${c.score} pts</i>`;
      panel.appendChild(div);
    });
    this.refreshChallenges();
  }

  refreshChallenges() {
    this.updateStats();
    // Refresh a few times a second; cheap, and the panel stays honest.
    setTimeout(() => this.refreshChallenges(), 400);
  }

  // The stats line in the top bar, written right now — the screenshot
  // driver calls this after stepping, so the numbers in the picture are
  // the numbers the sim just produced, not whatever the last 400ms timer
  // happened to catch.
  updateStats() {
    for (const c of CHALLENGES) {
      const el = document.getElementById(`challenge-${c.id}`);
      if (el) el.classList.toggle('done', !!this.challenges.won[c.id]);
    }
    const stars = document.getElementById('stars');
    if (stars) stars.textContent = `Contracts ${this.challenges.stars}/3 · ${this.challenges.score} pts`;
    const parts = document.getElementById('partsCount');
    if (parts) parts.textContent = `${this.challenges.partsPlaced} parts`;
    const height = document.getElementById('bestHeight');
    if (height) {
      const h = Math.round(this.challenges.bestHeight);
      height.textContent = h > 0 ? `Tallest: ${h}px` : 'Tallest: —';
    }
  }

  wireButtons() {
    const bind = (id, fn) => {
      const el = document.getElementById(id);
      // Blur after the click: a focused button eats the keyboard, and
      // the number keys and C/G/W/M shortcuts go dead until the player
      // clicks the canvas again. Nothing should keep focus here.
      if (el) el.addEventListener('click', () => { fn(); el.blur(); });
    };
    bind('pauseBtn', () => this.togglePause());
    bind('gravityBtn', () => this.toggleGravity());
    bind('slowmoBtn', () => this.setSlowmo(!this.slowmo));
    bind('muteBtn', () => this.toggleMute());
    bind('windBtn', () => this.gust());
    bind('clearBtn', () => this.clearYard());
    bind('cartBtn', () => {
      // A fresh cart, parked left of the gap, whenever the player wants one.
      if (this.cart) this.removePart(this.cart);
      this.cartGo = false;
      const go = document.getElementById('goBtn');
      if (go) go.textContent = '▶ Send cart';
      this.placeCart(760, TUNE.groundY - TUNE.wheel.radius);
    });
    bind('goBtn', () => this.toggleCart());
  }

  // --- the hook the screenshot driver and the play-test use ---
  // Step the sim exactly n fixed steps with no rendering in between, so a
  // screenshot catches a deterministic moment: a tower mid-topple, a ball
  // mid-flight, confetti mid-air.
  stepFrames(n) {
    for (let i = 0; i < n; i++) this.step(TUNE.step);
    this.updateStats();
    this.renderer.draw(this);
  }
}
