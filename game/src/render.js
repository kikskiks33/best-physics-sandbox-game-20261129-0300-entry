// Drawing the yard. Everything is canvas 2D — no images, no fonts from
// the network. The sky, the hills, the wood grain and the clouds are all
// drawn from code, so the game looks the same offline as it does here.
//
// The renderer reads the world and the game's particles and draws them in
// layers: sky, sun and clouds, hills, ground and the gap, the star, the
// parts themselves, then particles, then the ghost preview of the part the
// player is about to place.

import { TUNE, PALETTE, FEATS } from './config.js';

// How hard a part is working, from its sticks' stretch: 0 idle, 1 about
// to snap. A part's worst stick sets its colour.
function partStrain(part) {
  let worst = 0;
  for (const s of part.sticks) {
    if (!s.dead && s.strain > worst) worst = s.strain;
  }
  return worst;
}

// Yellow when a beam is working hard, red when it is about to give.
// Returns null when the part is relaxed and keeps its normal colours.
function stressTint(strain) {
  if (strain >= TUNE.stressRed) return 'rgba(224, 57, 30, 0.5)';
  if (strain >= TUNE.stressYellow) return 'rgba(255, 196, 0, 0.45)';
  return null;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    // Clouds drift on sim time, not wall-clock time, so a stepped scene
    // renders identically every time.
    this.clouds = [
      { x: 140, y: 90, s: 1.0, v: 6 },
      { x: 480, y: 150, s: 0.7, v: 9 },
      { x: 830, y: 70, s: 1.2, v: 5 },
      { x: 1150, y: 170, s: 0.8, v: 8 },
    ];
  }

  resize(w, h) {
    this.canvas.width = w;
    this.canvas.height = h;
  }

  draw(game) {
    const c = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const t = game.world.time;

    // --- sky ---
    const sky = c.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, PALETTE.skyTop);
    sky.addColorStop(0.75, PALETTE.skyBottom);
    sky.addColorStop(1, '#f6ecd2');
    c.fillStyle = sky;
    c.fillRect(0, 0, W, H);

    // Sun, top right, with a soft halo.
    const sunX = W - 150;
    const sunY = 90;
    const halo = c.createRadialGradient(sunX, sunY, 10, sunX, sunY, 90);
    halo.addColorStop(0, 'rgba(255, 215, 106, 0.9)');
    halo.addColorStop(1, 'rgba(255, 215, 106, 0)');
    c.fillStyle = halo;
    c.fillRect(sunX - 90, sunY - 90, 180, 180);
    c.fillStyle = PALETTE.sun;
    c.beginPath();
    c.arc(sunX, sunY, 34, 0, Math.PI * 2);
    c.fill();

    // Clouds drift slowly to the right and wrap around.
    c.fillStyle = PALETTE.cloud;
    for (const cl of this.clouds) {
      const cx = ((cl.x + t * cl.v) % (W + 260)) - 130;
      this.cloud(c, cx, cl.y, 52 * cl.s);
    }

    // --- hills, two layers for a bit of depth ---
    c.fillStyle = PALETTE.hillFar;
    c.beginPath();
    c.moveTo(0, TUNE.groundY);
    c.quadraticCurveTo(220, TUNE.groundY - 150, 520, TUNE.groundY);
    c.quadraticCurveTo(820, TUNE.groundY - 110, 1120, TUNE.groundY);
    c.quadraticCurveTo(1220, TUNE.groundY - 60, W, TUNE.groundY);
    c.lineTo(W, H);
    c.lineTo(0, H);
    c.closePath();
    c.fill();
    c.fillStyle = PALETTE.hillNear;
    c.beginPath();
    c.moveTo(0, TUNE.groundY);
    c.quadraticCurveTo(300, TUNE.groundY - 70, 640, TUNE.groundY);
    c.quadraticCurveTo(980, TUNE.groundY - 90, W, TUNE.groundY);
    c.lineTo(W, H);
    c.lineTo(0, H);
    c.closePath();
    c.fill();

    // --- ground, with the gap left open ---
    const gy = TUNE.groundY;
    c.fillStyle = PALETTE.dirt;
    c.fillRect(0, gy, TUNE.gap.from, H - gy);
    c.fillRect(TUNE.gap.to, gy, W - TUNE.gap.to, H - gy);
    // The pit under the gap, dark so it reads as a hole.
    c.fillStyle = '#4a3826';
    c.fillRect(TUNE.gap.from, gy, TUNE.gap.to - TUNE.gap.from, H - gy);
    // Grass on top.
    c.fillStyle = PALETTE.grass;
    c.fillRect(0, gy, TUNE.gap.from, 10);
    c.fillRect(TUNE.gap.to, gy, W - TUNE.gap.to, 10);
    c.fillStyle = PALETTE.grassLight;
    c.fillRect(0, gy, TUNE.gap.from, 4);
    c.fillRect(TUNE.gap.to, gy, W - TUNE.gap.to, 4);
    // Grass tufts, seeded so they sit still.
    c.strokeStyle = PALETTE.grassLight;
    c.lineWidth = 2;
    for (let x = 30; x < W; x += 47) {
      if (x > TUNE.gap.from - 20 && x < TUNE.gap.to + 20) continue;
      const sway = Math.sin(t * 1.2 + x) * 2;
      c.beginPath();
      c.moveTo(x, gy);
      c.lineTo(x - 3 + sway, gy - 9);
      c.moveTo(x + 5, gy);
      c.lineTo(x + 8 + sway, gy - 7);
      c.stroke();
    }
    // Little warning chevrons at the gap edges.
    this.gapSign(c, TUNE.gap.from - 14, gy - 26);
    this.gapSign(c, TUNE.gap.to + 14, gy - 26);

    // --- the perch the targets sit on ---
    const perch = game.world.perch;
    c.fillStyle = PALETTE.woodDark;
    c.fillRect(perch.x - perch.w / 2, perch.y, perch.w, perch.h);
    c.fillStyle = PALETTE.wood;
    c.fillRect(perch.x - perch.w / 2, perch.y, perch.w, 4);
    c.fillStyle = PALETTE.woodDark;
    c.fillRect(perch.x - perch.w / 2 + 8, perch.y + perch.h, 6, TUNE.groundY - perch.y - perch.h);
    c.fillRect(perch.x + perch.w / 2 - 14, perch.y + perch.h, 6, TUNE.groundY - perch.y - perch.h);

    // --- the star, bobbing gently ---
    const star = TUNE.star;
    const bob = Math.sin(t * 1.5) * 6;
    const won = game.challenges.won.star;
    this.drawStar(c, star.x, star.y + bob, star.r, won ? '#fff3b0' : PALETTE.star);
    if (!won) {
      c.fillStyle = 'rgba(46,42,38,0.75)';
      c.font = 'bold 13px sans-serif';
      c.textAlign = 'center';
      c.fillText('REACH ME!', star.x, star.y + bob + 52);
    }

    // --- parts (the cart's own wheels are hidden: the cart draws them) ---
    for (const part of game.parts) {
      if (part.hidden) continue;
      this.drawPart(c, game, part);
    }

    // --- particles: dust, splinters, confetti ---
    for (const pt of game.particles) {
      c.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      c.fillStyle = pt.color;
      if (pt.shape === 'rect') {
        c.save();
        c.translate(pt.x, pt.y);
        c.rotate(pt.rot);
        c.fillRect(-pt.size / 2, -pt.size / 4, pt.size, pt.size / 2);
        c.restore();
      } else {
        c.beginPath();
        c.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.globalAlpha = 1;

    // --- wind gust: streaks racing sideways while the air moves ---
    // Only while a gust is actually blowing; a still yard has no streaks.
    if (Math.abs(game.world.wind) > 60) {
      const w = game.world.wind;
      const dir = Math.sign(w);
      c.strokeStyle = `rgba(255,255,255,${Math.min(0.5, Math.abs(w) / 1800)})`;
      c.lineWidth = 2;
      for (let i = 0; i < 14; i++) {
        const y = 40 + ((i * 97 + 53) % 720);
        const x = ((i * 173 + t * w * 0.12) % 1400 + 1400) % 1400 - 60;
        const len = 40 + (i % 4) * 14;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + dir * len, y + (i % 3) * 2);
        c.stroke();
      }
    }

    // --- fan wind: faint streaks so the push is visible ---
    for (const fan of game.fans) {
      if (!fan.on) continue;
      c.strokeStyle = 'rgba(255,255,255,0.5)';
      c.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const d = 40 + i * 55 + ((t * 160 + i * 40) % 55);
        const px = fan.points[0].x + fan.aimX * d;
        const py = fan.points[0].y + fan.aimY * d - i * 6;
        c.beginPath();
        c.moveTo(px, py);
        c.lineTo(px + fan.aimX * 26, py + fan.aimY * 26);
        c.stroke();
      }
    }

    // --- ghost preview of the part being placed ---
    if (game.ghost) this.drawGhost(c, game.ghost);

    // --- floating score popups: "+150 — Contract 2 done!" rising and fading ---
    for (const p of game.popups) {
      const age = t - p.born;
      const rise = age * 34;
      c.globalAlpha = Math.max(0, 1 - age / 2.2);
      c.font = 'bold 20px sans-serif';
      c.textAlign = 'center';
      c.lineWidth = 4;
      c.strokeStyle = 'rgba(46,42,38,0.85)';
      c.strokeText(p.text, p.x, p.y - rise);
      c.fillStyle = '#ffd23e';
      c.fillText(p.text, p.x, p.y - rise);
    }
    c.globalAlpha = 1;

    // --- feat toast: one line at the bottom, for a few seconds ---
    if (game.toast && t < game.toast.until) {
      c.globalAlpha = Math.min(1, (game.toast.until - t) / 0.5);
      c.font = 'bold 17px sans-serif';
      c.textAlign = 'center';
      const tw = c.measureText(game.toast.text).width + 36;
      c.fillStyle = 'rgba(46,42,38,0.85)';
      c.beginPath();
      c.roundRect((W - tw) / 2, H - 104, tw, 36, 10);
      c.fill();
      c.fillStyle = '#ffd23e';
      c.fillText(game.toast.text, W / 2, H - 80);
      c.globalAlpha = 1;
    }

    // --- slow-mo tag, so a screenshot can show the yard at quarter speed ---
    if (game.slowmo) {
      c.font = 'bold 16px sans-serif';
      c.textAlign = 'center';
      c.fillStyle = 'rgba(46,42,38,0.8)';
      c.fillText('🐢 SLOW-MO ×0.25', W / 2, 78);
    }

    // --- pause menu: the yard frozen, with the feat list to chase ---
    // Only when the player paused with the button or Space: the
    // screenshot driver freezes with g.paused directly, and its pictures
    // must show the yard, not this menu.
    if (game.showPauseMenu) {
      c.fillStyle = 'rgba(46,42,38,0.55)';
      c.fillRect(0, 0, W, H);
      const pw = 420;
      const ph = 58 + FEATS.length * 30;
      const px = (W - pw) / 2;
      const py = (H - ph) / 2;
      c.fillStyle = 'rgba(255,251,240,0.97)';
      c.beginPath();
      c.roundRect(px, py, pw, ph, 14);
      c.fill();
      c.fillStyle = '#2e2a26';
      c.font = 'bold 22px sans-serif';
      c.textAlign = 'center';
      c.fillText('Paused — feats to chase', W / 2, py + 36);
      c.font = '15px sans-serif';
      c.textAlign = 'left';
      FEATS.forEach((f, i) => {
        const done = game.feats.has(f.id);
        c.fillStyle = done ? '#4d8a3d' : '#8a7a5e';
        c.fillText(`${done ? '✓' : '○'}  ${f.label}`, px + 26, py + 66 + i * 30);
      });
    }

    // --- the win banner ---
    const banner = game.challenges.banner;
    if (banner && t < banner.until) {
      const fade = Math.min(1, (banner.until - t) / 0.6);
      c.globalAlpha = fade;
      c.fillStyle = 'rgba(46,42,38,0.82)';
      // Wide enough for the longest contract title at 30px bold:
      // "Contract 2 complete! +150" runs about 470px.
      const bw = 520;
      const bh = 92;
      const bx = (W - bw) / 2;
      const by = 110;
      c.beginPath();
      c.roundRect(bx, by, bw, bh, 16);
      c.fill();
      c.fillStyle = '#ffd23e';
      c.font = 'bold 30px sans-serif';
      c.textAlign = 'center';
      c.fillText(banner.title, W / 2, by + 42);
      c.fillStyle = '#fff8e6';
      c.font = '16px sans-serif';
      c.fillText(banner.sub, W / 2, by + 70);
      c.globalAlpha = 1;
    }
  }

  cloud(c, x, y, s) {
    c.beginPath();
    c.arc(x, y, s * 0.55, 0, Math.PI * 2);
    c.arc(x + s * 0.5, y - s * 0.12, s * 0.45, 0, Math.PI * 2);
    c.arc(x - s * 0.5, y - s * 0.08, s * 0.42, 0, Math.PI * 2);
    c.arc(x + s * 0.15, y + s * 0.18, s * 0.5, 0, Math.PI * 2);
    c.fill();
  }

  gapSign(c, x, y) {
    c.fillStyle = '#e8b23a';
    c.beginPath();
    c.moveTo(x, y - 12);
    c.lineTo(x + 11, y + 8);
    c.lineTo(x - 11, y + 8);
    c.closePath();
    c.fill();
    c.fillStyle = '#2e2a26';
    c.font = 'bold 13px sans-serif';
    c.textAlign = 'center';
    c.fillText('!', x, y + 5);
  }

  drawStar(c, x, y, r, color) {
    c.fillStyle = color;
    c.strokeStyle = '#d9a400';
    c.lineWidth = 2;
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const rr = i % 2 === 0 ? r : r * 0.45;
      const px = x + Math.cos(a) * rr;
      const py = y + Math.sin(a) * rr;
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.closePath();
    c.fill();
    c.stroke();
  }

  // One part, drawn by kind. Sticks are the structure; the points are
  // only shown where a part needs a visible joint (balls, wheels, rope ends).
  drawPart(c, game, part) {
    const live = part.sticks.filter((s) => !s.dead);
    switch (part.kind) {
      case 'plank': {
        // The plank is a filled quad between its first and last point rows.
        const top = part.points.slice(0, Math.ceil(part.points.length / 2));
        const bot = part.points.slice(Math.ceil(part.points.length / 2));
        if (top.length < 2 || bot.length < 2) break;
        // Trace the quad once, fill it twice: wood first, then the stress
        // tint over the top — yellow when the beam is working hard, red
        // when it is about to give. The tint is the warning, not paint:
        // an unloaded plank keeps its plain wood.
        const tracePlank = () => {
          c.beginPath();
          c.moveTo(top[0].x, top[0].y);
          for (const p of top) c.lineTo(p.x, p.y);
          for (let i = bot.length - 1; i >= 0; i--) c.lineTo(bot[i].x, bot[i].y);
          c.closePath();
        };
        tracePlank();
        c.fillStyle = PALETTE.wood;
        c.fill();
        c.strokeStyle = PALETTE.woodDark;
        c.lineWidth = 2;
        c.stroke();
        const tint = stressTint(partStrain(part));
        if (tint) {
          tracePlank();
          c.fillStyle = tint;
          c.fill();
        }
        // Wood grain: a line down the middle, following the plank.
        c.strokeStyle = 'rgba(138, 95, 46, 0.6)';
        c.lineWidth = 1.5;
        c.beginPath();
        for (let i = 0; i < top.length; i++) {
          const mx = (top[i].x + bot[i].x) / 2;
          const my = (top[i].y + bot[i].y) / 2;
          if (i === 0) c.moveTo(mx, my);
          else c.lineTo(mx, my);
        }
        c.stroke();
        break;
      }
      case 'crate':
      case 'target': {
        const pts = part.points.slice(0, 4);
        c.beginPath();
        c.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < 4; i++) c.lineTo(pts[i].x, pts[i].y);
        c.closePath();
        c.fillStyle = part.kind === 'target' ? PALETTE.target : '#c99a5b';
        c.fill();
        c.strokeStyle = part.kind === 'target' ? '#a34d1c' : PALETTE.woodDark;
        c.lineWidth = 2;
        c.stroke();
        // Cross planks, like a real crate.
        c.strokeStyle = 'rgba(90, 60, 25, 0.55)';
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(pts[0].x, pts[0].y);
        c.lineTo(pts[2].x, pts[2].y);
        c.moveTo(pts[1].x, pts[1].y);
        c.lineTo(pts[3].x, pts[3].y);
        c.stroke();
        if (part.kind === 'target') {
          c.fillStyle = '#fff';
          c.font = 'bold 22px sans-serif';
          c.textAlign = 'center';
          const cx = (pts[0].x + pts[2].x) / 2;
          const cy = (pts[0].y + pts[2].y) / 2;
          c.fillText('!', cx, cy + 8);
        }
        break;
      }
      case 'ball': {
        const p = part.points[0];
        const grad = c.createRadialGradient(
          p.x - 5, p.y - 6, 2, p.x, p.y, part.radius);
        grad.addColorStop(0, '#ff8f6b');
        grad.addColorStop(1, '#d94f2b');
        c.fillStyle = grad;
        c.beginPath();
        c.arc(p.x, p.y, part.radius, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = '#a83a1e';
        c.lineWidth = 2;
        c.stroke();
        // A shine dot, so it reads as a ball and not a flat circle.
        c.fillStyle = 'rgba(255,255,255,0.7)';
        c.beginPath();
        c.arc(p.x - 5, p.y - 6, 3.5, 0, Math.PI * 2);
        c.fill();
        break;
      }
      case 'wheel': {
        const hub = part.points[0];
        c.fillStyle = PALETTE.rubber;
        c.beginPath();
        c.arc(hub.x, hub.y, part.radius, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = PALETTE.metal;
        c.beginPath();
        c.arc(hub.x, hub.y, part.radius * 0.55, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = PALETTE.metalDark;
        c.lineWidth = 2;
        // Spokes, from the hub to the rim points.
        for (let i = 1; i < part.points.length; i++) {
          const r = part.points[i];
          c.beginPath();
          c.moveTo(hub.x, hub.y);
          c.lineTo(r.x, r.y);
          c.stroke();
        }
        c.fillStyle = PALETTE.metalDark;
        c.beginPath();
        c.arc(hub.x, hub.y, 5, 0, Math.PI * 2);
        c.fill();
        break;
      }
      case 'rope': {
        // A rope under load goes yellow, then red, the same as a plank:
        // a rope about to snap should say so before it does.
        const strain = partStrain(part);
        c.strokeStyle = strain >= TUNE.stressRed ? '#d9381e'
          : strain >= TUNE.stressYellow ? '#e0a800' : PALETTE.rope;
        c.lineWidth = strain >= TUNE.stressRed ? 4 : 3;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(part.points[0].x, part.points[0].y);
        for (let i = 1; i < part.points.length; i++) {
          c.lineTo(part.points[i].x, part.points[i].y);
        }
        c.stroke();
        // Knots at the ends.
        c.fillStyle = '#b89a5e';
        for (const end of [part.points[0], part.points[part.points.length - 1]]) {
          c.beginPath();
          c.arc(end.x, end.y, 4.5, 0, Math.PI * 2);
          c.fill();
        }
        break;
      }
      case 'spring': {
        // A zigzag between the two ends, red so it stands out.
        const a = part.points[0];
        const b = part.points[1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const coils = 7;
        c.strokeStyle = PALETTE.spring;
        c.lineWidth = 3;
        c.lineJoin = 'round';
        c.beginPath();
        c.moveTo(a.x, a.y);
        for (let i = 1; i < coils; i++) {
          const t = i / coils;
          const off = (i % 2 === 0 ? 1 : -1) * 9;
          c.lineTo(a.x + dx * t + nx * off, a.y + dy * t + ny * off);
        }
        c.lineTo(b.x, b.y);
        c.stroke();
        c.fillStyle = PALETTE.metalDark;
        for (const p of [a, b]) {
          c.beginPath();
          c.arc(p.x, p.y, 5, 0, Math.PI * 2);
          c.fill();
        }
        break;
      }
      case 'bomb': {
        const p = part.points[0];
        // Flashes faster as the fuse runs down.
        const urgent = part.fuseLeft < 0.5;
        const flash = urgent && Math.floor(game.world.time * 12) % 2 === 0;
        c.fillStyle = flash ? '#e23b3b' : PALETTE.bomb;
        c.beginPath();
        c.arc(p.x, p.y, 14, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = '#000';
        c.lineWidth = 2;
        c.stroke();
        // The fuse, sparking.
        const spark = Math.sin(game.world.time * 30) * 2;
        c.strokeStyle = '#d9c08a';
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(p.x, p.y - 14);
        c.quadraticCurveTo(p.x + 6, p.y - 24, p.x + 2 + spark, p.y - 26);
        c.stroke();
        c.fillStyle = '#ffd23e';
        c.beginPath();
        c.arc(p.x + 2 + spark, p.y - 26, 3, 0, Math.PI * 2);
        c.fill();
        break;
      }
      case 'fan': {
        const p = part.points[0];
        c.fillStyle = PALETTE.metalDark;
        c.beginPath();
        c.arc(p.x, p.y, 13, 0, Math.PI * 2);
        c.fill();
        // Three blades, spinning on sim time.
        const spin = game.world.time * 9;
        c.fillStyle = '#aeb9c6';
        for (let i = 0; i < 3; i++) {
          const a = spin + (i / 3) * Math.PI * 2;
          c.save();
          c.translate(p.x, p.y);
          c.rotate(a);
          c.beginPath();
          c.ellipse(0, -14, 6, 13, 0, 0, Math.PI * 2);
          c.fill();
          c.restore();
        }
        c.fillStyle = PALETTE.metal;
        c.beginPath();
        c.arc(p.x, p.y, 5, 0, Math.PI * 2);
        c.fill();
        // A little arrow showing where it blows.
        c.strokeStyle = 'rgba(46,42,38,0.6)';
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(p.x + part.aimX * 20, p.y + part.aimY * 20);
        c.lineTo(p.x + part.aimX * 34, p.y + part.aimY * 34);
        c.stroke();
        break;
      }
      case 'cart': {
        // The cart is a chassis plank plus two wheels; draw the wheels
        // first so the body sits on top of them.
        for (const wheel of part.wheels) {
          this.drawPart(c, game, wheel);
        }
        const ch = part.chassis;
        const top = ch.points.slice(0, Math.ceil(ch.points.length / 2));
        const bot = ch.points.slice(Math.ceil(ch.points.length / 2));
        c.beginPath();
        c.moveTo(top[0].x, top[0].y);
        for (const p of top) c.lineTo(p.x, p.y);
        for (let i = bot.length - 1; i >= 0; i--) c.lineTo(bot[i].x, bot[i].y);
        c.closePath();
        c.fillStyle = PALETTE.cart;
        c.fill();
        c.strokeStyle = '#2f5d8f';
        c.lineWidth = 2;
        c.stroke();
        // A tiny flag, so you can spot your cart in a crowd.
        const mid = top[Math.floor(top.length / 2)];
        c.strokeStyle = '#2e2a26';
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(mid.x, mid.y);
        c.lineTo(mid.x, mid.y - 22);
        c.stroke();
        c.fillStyle = '#e23b3b';
        c.beginPath();
        c.moveTo(mid.x, mid.y - 22);
        c.lineTo(mid.x + 16, mid.y - 17);
        c.lineTo(mid.x, mid.y - 12);
        c.closePath();
        c.fill();
        break;
      }
      default: {
        // Anything else: just its sticks, so it never goes invisible.
        c.strokeStyle = '#666';
        c.lineWidth = 3;
        for (const s of live) {
          c.beginPath();
          c.moveTo(s.a.x, s.a.y);
          c.lineTo(s.b.x, s.b.y);
          c.stroke();
        }
      }
    }
  }

  // The ghost: a see-through outline of the part the mouse is about to
  // place, so the player can aim before they commit.
  drawGhost(c, ghost) {
    c.save();
    c.globalAlpha = 0.45;
    if (ghost.kind === 'plank') {
      // Dashed, so it reads as "where the next plank goes" and not as a
      // plank that is already there. Two passes — a dark outline first,
      // then the wood — so it stands out against sky and pit alike.
      c.lineCap = 'round';
      c.setLineDash([14, 10]);
      c.globalAlpha = 0.55;
      c.strokeStyle = PALETTE.woodDark;
      c.lineWidth = TUNE.plank.thick + 5;
      c.beginPath();
      c.moveTo(ghost.x1, ghost.y1);
      c.lineTo(ghost.x2, ghost.y2);
      c.stroke();
      c.globalAlpha = 0.85;
      c.strokeStyle = PALETTE.wood;
      c.lineWidth = TUNE.plank.thick;
      c.beginPath();
      c.moveTo(ghost.x1, ghost.y1);
      c.lineTo(ghost.x2, ghost.y2);
      c.stroke();
      c.setLineDash([]);
    } else if (ghost.kind === 'rope' || ghost.kind === 'spring') {
      c.strokeStyle = ghost.kind === 'rope' ? PALETTE.rope : PALETTE.spring;
      c.lineWidth = 3;
      c.setLineDash([6, 5]);
      c.beginPath();
      c.moveTo(ghost.x1, ghost.y1);
      c.lineTo(ghost.x2, ghost.y2);
      c.stroke();
      c.setLineDash([]);
    } else if (ghost.kind === 'ball' || ghost.kind === 'wheel' || ghost.kind === 'crate') {
      const r = ghost.kind === 'ball' ? TUNE.ball.radius
        : ghost.kind === 'wheel' ? TUNE.wheel.radius : TUNE.crate.size / 2;
      c.strokeStyle = '#2e2a26';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(ghost.x, ghost.y, r, 0, Math.PI * 2);
      c.stroke();
    } else if (ghost.kind === 'bomb') {
      c.fillStyle = PALETTE.bomb;
      c.beginPath();
      c.arc(ghost.x, ghost.y, 14, 0, Math.PI * 2);
      c.fill();
    } else if (ghost.kind === 'fan') {
      c.strokeStyle = PALETTE.metalDark;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(ghost.x, ghost.y, 13, 0, Math.PI * 2);
      c.stroke();
      c.beginPath();
      c.moveTo(ghost.x, ghost.y);
      c.lineTo(ghost.x + ghost.ax * 30, ghost.y + ghost.ay * 30);
      c.stroke();
    }
    c.restore();
  }
}
