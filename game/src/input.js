// Mouse and keyboard. The canvas takes pointer events; the toolbar is
// DOM buttons wired up in main.js. A drag means different things per
// tool: planks, ropes and springs are drawn from press to release, balls
// and wheels drop where you click, grab drags a point around, erase
// deletes whatever part you click on.

import { TUNE } from './config.js';

export class Input {
  constructor(game, canvas) {
    this.game = game;
    this.canvas = canvas;
    this.mouse = { x: 0, y: 0, down: false };
    this.dragFrom = null; // { x, y } where the current drag began
    this.heldPoint = null; // the point grab is holding, while it holds it
    this.onToolUsed = null;
  }

  attach() {
    const cv = this.canvas;
    cv.addEventListener('pointerdown', (e) => this.press(e));
    cv.addEventListener('pointermove', (e) => this.move(e));
    cv.addEventListener('pointerup', (e) => this.release(e));
    cv.addEventListener('pointerleave', () => {
      this.mouse.down = false;
      this.dragFrom = null;
      this.heldPoint = null;
      this.game.ghost = null;
    });
    window.addEventListener('keydown', (e) => this.key(e));
    // Slow-mo is a hold: S down slows the yard, S up lets it go again.
    window.addEventListener('keyup', (e) => {
      if (e.key.toLowerCase() === 's') this.game.setSlowmo(false);
    });
  }

  pos(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  press(e) {
    const game = this.game;
    const p = this.pos(e);
    this.mouse = { ...p, down: true };
    this.dragFrom = p;
    // First touch wakes the sound up (browsers insist on a gesture).
    game.unlockSound();
    const tool = game.tool;

    // Clicking the cart sends it on its way (or stops it). Everything
    // else the player clicks is a part to build with, grab, or erase.
    if (tool !== 'erase' && tool !== 'grab') {
      const clicked = game.partAt(p.x, p.y);
      if (clicked && clicked.kind === 'cart') {
        game.toggleCart();
        return;
      }
    }

    if (tool === 'grab') {
      this.heldPoint = game.nearestPoint(p.x, p.y, 60);
      if (this.heldPoint) this.heldPoint.pinned = true;
      return;
    }
    if (tool === 'erase') {
      const part = game.partAt(p.x, p.y);
      if (part) game.erasePart(part);
      return;
    }
    // Placement tools that drop on click do it right away; the drag ones
    // wait for the release so the player can aim.
    if (tool === 'ball') game.placeBall(p.x, p.y);
    else if (tool === 'wheel') game.placeWheel(p.x, p.y);
    else if (tool === 'crate') game.placeCrate(p.x, p.y);
    else if (tool === 'bomb') game.placeBomb(p.x, p.y);
  }

  move(e) {
    const game = this.game;
    const p = this.pos(e);
    this.mouse = { ...p, down: this.mouse.down };
    const tool = game.tool;

    if (this.heldPoint) {
      // Drag the held point with the mouse, gently: pin it to the cursor
      // and let the sticks do the rest.
      this.heldPoint.x = p.x;
      this.heldPoint.y = p.y;
      return;
    }

    // The ghost preview follows the mouse for the drag tools.
    if (this.dragFrom && ['plank', 'rope', 'spring', 'fan'].includes(tool)) {
      const s = this.dragFrom;
      if (tool === 'fan') {
        game.ghost = { kind: 'fan', x: s.x, y: s.y, ax: p.x - s.x, ay: p.y - s.y };
      } else {
        game.ghost = { kind: tool, x1: s.x, y1: s.y, x2: p.x, y2: p.y };
      }
    } else if (['ball', 'wheel', 'crate', 'bomb'].includes(tool)) {
      game.ghost = { kind: tool, x: p.x, y: p.y };
    } else {
      game.ghost = null;
    }
  }

  release(e) {
    const game = this.game;
    const p = this.pos(e);
    this.mouse.down = false;
    if (this.heldPoint) {
      this.heldPoint.pinned = false;
      this.heldPoint = null;
      return;
    }
    if (!this.dragFrom) return;
    const s = this.dragFrom;
    this.dragFrom = null;
    game.ghost = null;
    const tool = game.tool;
    const dist = Math.hypot(p.x - s.x, p.y - s.y);
    if (tool === 'plank' && dist > 20) game.placePlank(s.x, s.y, p.x, p.y);
    else if (tool === 'rope' && dist > 20) game.placeRope(s.x, s.y, p.x, p.y);
    else if (tool === 'spring' && dist > 20) game.placeSpring(s.x, s.y, p.x, p.y);
    else if (tool === 'fan' && dist > 10) game.placeFan(s.x, s.y, p.x - s.x, p.y - s.y);
    else if (tool === 'fan') game.placeFan(s.x, s.y, 1, -0.2);
  }

  key(e) {
    const game = this.game;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
      // Let the player type in peace; the canvas shortcuts stay out of it.
      return;
    }
    const k = e.key.toLowerCase();
    // Number keys pick tools, in toolbar order.
    const toolKeys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
    const idx = toolKeys.indexOf(k);
    if (idx >= 0) {
      game.setTool(game.tools[idx].id);
      return;
    }
    if (k === ' ') { game.togglePause(); e.preventDefault(); }
    else if (k === 'c') game.clearYard();
    else if (k === 'g') game.toggleGravity();
    else if (k === 'w') game.gust();
    else if (k === 'm') game.toggleMute();
    else if (k === 's') game.setSlowmo(true);
  }
}
