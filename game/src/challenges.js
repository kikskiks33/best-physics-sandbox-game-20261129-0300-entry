// The twelve challenges, plus the little scoreboard that keeps them
// honest. A challenge is won once and stays won — the game celebrates,
// hands out a star, and remembers it in the tally. Winning any of them
// calms the gale, so the wind is a clock you can beat, not just weather.
//
// The crossing challenges (clean, quick, featherweight, long span) are
// judged every time the cart sits past the gap, not only the first time
// it crosses: a player who bridges with five planks can still come back
// and earn the featherweight star with three.

import { TUNE, CHALLENGES } from './config.js';

export class Challenges {
  constructor(game) {
    this.game = game;
    this.won = {};
    for (const c of CHALLENGES) this.won[c.id] = false;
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

    if (!this.won.star || !this.won.moonstar) {
      // Anything at all touching the star counts — a plank tip, a ball, a
      // wheel that got flung up there. Building is building.
      for (const p of g.world.points) {
        if (p.pinned) continue;
        const d = Math.hypot(p.x - TUNE.star.x, p.y - TUNE.star.y);
        if (d < TUNE.star.r + p.r + 6) {
          if (!this.won.star) {
            this.win('star', 'Star reached!', 'Something you built touched the star.');
          }
          // The same touch in moon gravity is its own challenge: floaty
          // air makes the climb easier and the aim harder.
          if (g.moon && !this.won.moonstar) {
            this.win('moonstar', 'Moonshot!', 'The star, touched in moon gravity.');
          }
          break;
        }
      }
    }

    if (!this.won.skyline && this.bestHeight >= TUNE.skylineHeight) {
      this.win('skyline', 'Halfway to the sky!', 'Something you built stands 350px tall.');
    }

    // The cart's chassis centre has to be past the far edge of the gap,
    // and still up near ground level. "Near" is generous on purpose: a
    // plank bridge sags under the cart, so a cart that crossed on a
    // sagging bridge rides 30-50px low — that is still a crossing, not
    // a fall. A cart that fell in the pit and drove along underneath
    // sits far lower (its centre near y 940), so 800 still keeps the
    // pit out.
    const cartAcross = g.cart && (() => {
      const c = g.cartCenter();
      return c && c.x > TUNE.gap.to + 20 && c.y < TUNE.groundY + 80;
    })();

    if (cartAcross) {
      // The crossing challenges are judged on every crossing, so a
      // player can earn them one at a time across rebuilds.
      if (!this.won.clean && this.bombsUsed === 0) {
        this.win('clean', 'Clean crossing!', 'Over the gap without a single bomb.');
      }
      if (!this.won.quick && now < TUNE.quickSeconds) {
        this.win('quick', 'Fast hands!', 'Across the gap in under a minute.');
      }
      if (!this.won.light) {
        const planks = g.parts.filter((p) => p.kind === 'plank').length;
        if (planks <= TUNE.lightPlanks) {
          this.win('light', 'Featherweight!', 'Across on three planks or fewer.');
        }
      }
      if (!this.won.longspan) {
        // One plank whose own points stretch from one side of the gap to
        // the other — a single beam doing the whole job.
        const spans = g.parts.some((p) => {
          if (p.kind !== 'plank') return false;
          let minX = Infinity;
          let maxX = -Infinity;
          for (const pt of p.points) {
            if (pt.x < minX) minX = pt.x;
            if (pt.x > maxX) maxX = pt.x;
          }
          return minX < TUNE.gap.from && maxX > TUNE.gap.to;
        });
        if (spans) this.win('longspan', 'One long span!', 'A single plank over the whole gap.');
      }
      // The bridge itself last, so its banner is the one left standing.
      if (!this.won.bridge) {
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

    if (!this.won.fiver) {
      // Five crates in one column: sort the crate centres lowest-first
      // and walk up, counting a run where each next crate sits close
      // above the last, near the same x. A crate tipped on its side still
      // counts — it is in the column, holding the stack up.
      const crates = g.parts
        .filter((p) => p.kind === 'crate')
        .map((p) => g.partCenter(p))
        .filter((c) => c)
        .sort((a, b) => b.y - a.y);
      let run = 0;
      let prev = null;
      for (const c of crates) {
        if (prev && Math.abs(c.x - prev.x) < 40 && prev.y - c.y > 28 && prev.y - c.y < 62) {
          run++;
        } else {
          run = 1;
        }
        prev = c;
        if (run >= 5) {
          this.win('fiver', 'Five high!', 'Five crates stacked in one column.');
          break;
        }
      }
    }

    if (!this.won.bombs3 && this.bombsUsed >= 3) {
      this.win('bombs3', 'Demolition derby!', 'Three bombs set off.');
    }

    if (!this.won.roller) {
      // A wheel that rolled away from where it was dropped. The cart's
      // own wheels never went through placeWheel, so they carry no home
      // and are skipped — only a wheel the player dropped counts.
      for (const p of g.parts) {
        if (p.kind !== 'wheel' || p.homeX === undefined) continue;
        const c = g.partCenter(p);
        if (c && Math.abs(c.x - p.homeX) > TUNE.rollerDistance) {
          this.win('roller', 'Long roll!', 'A wheel rolled 300px from where it dropped.');
          break;
        }
      }
    }
  }

  win(id, title, sub) {
    this.won[id] = true;
    this.stars++;
    this.winOrder.push(id);
    this.banner = { title, sub, until: this.game.world.time + 4 };
    // A win buys calm air: the gale drops back to still, and the clock
    // starts over. That is the whole bargain — build fast, win often,
    // or the wind takes the tower.
    this.game.calmGale();
    this.game.celebrate(id);
  }
}
