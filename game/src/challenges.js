// The three challenges, plus the little scoreboard that keeps them
// honest. A challenge is won once and stays won — the game celebrates,
// hands out a star, and remembers it in the tally.

import { TUNE } from './config.js';

export class Challenges {
  constructor(game) {
    this.game = game;
    this.won = { star: false, bridge: false, knock: false };
    this.stars = 0;
    this.partsPlaced = 0;
    this.bombsUsed = 0;
    this.bestHeight = 0; // highest any player point has reached, in px above the ground
    this.banner = null; // { title, sub, until } — whatever the big banner is showing
    this.winOrder = [];
  }

  // Cheap enough to run every frame, but there is no need to shout about
  // a win twice, so each check only fires while its challenge is still open.
  check() {
    const g = this.game;
    const now = g.world.time;

    // How high has anything the player built reached?
    for (const p of g.world.points) {
      if (p.pinned) continue;
      const h = TUNE.groundY - p.y;
      if (h > this.bestHeight) this.bestHeight = h;
    }

    if (!this.won.star) {
      // Anything at all touching the star counts — a plank tip, a ball, a
      // wheel that got flung up there. Building is building.
      for (const p of g.world.points) {
        if (p.pinned) continue;
        const d = Math.hypot(p.x - TUNE.star.x, p.y - TUNE.star.y);
        if (d < TUNE.star.r + p.r + 6) {
          this.win('star', 'Star reached!', 'Something you built touched the star.');
          break;
        }
      }
    }

    if (!this.won.bridge && g.cart) {
      // The cart's chassis centre has to be past the far edge of the gap,
      // and still up near ground level. "Near" is generous on purpose: a
      // plank bridge sags under the cart, so a cart that crossed on a
      // sagging bridge rides 30-50px low — that is still a crossing, not
      // a fall. A cart that fell in the pit and drove along underneath
      // sits far lower (its centre near y 940), so 800 still keeps the
      // pit out.
      const c = g.cartCenter();
      if (c && c.x > TUNE.gap.to + 20 && c.y < TUNE.groundY + 80) {
        this.win('bridge', 'Bridge crossed!', 'The little cart made it over the gap.');
      }
    }

    if (!this.won.knock && g.targets.length > 0) {
      // Every target has left its perch — fallen off, or knocked flying.
      const down = g.targets.every((t) => {
        const c = g.partCenter(t);
        return !c || Math.abs(c.x - t.homeX) > 70 || c.y > 600;
      });
      if (down) this.win('knock', 'Targets down!', 'All three targets are off their perch.');
    }
  }

  win(id, title, sub) {
    this.won[id] = true;
    this.stars++;
    this.winOrder.push(id);
    this.banner = { title, sub, until: this.game.world.time + 4 };
    this.game.celebrate(id);
  }
}
