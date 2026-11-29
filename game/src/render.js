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

    this.drawSky(c, W, H, t);

    this.drawHills(c, W, H);

    this.drawGround(c, W, H, t);

    this.drawPerch(c, game);
    this.drawStarLayer(c, game, t);

    this.drawParts(c, game);
    this.drawParticles(c, game);

    this.drawWind(c, game, t);
    this.drawFans(c, game, t);
    this.drawGhostLayer(c, game);

    this.drawPopups(c, game, t);
    this.drawToast(c, game, W, H, t);
    this.drawSlowmoTag(c, game, W, H);

    this.drawPauseMenu(c, game, W, H);
    this.drawBanner(c, game, W, H, t);
  }

  // The sky: a warm gradient, the sun with its halo, and clouds that
  // drift on sim time so a stepped scene renders the same frame twice.
  drawSky(c, W, H, t) {
    const stops = [
      [0, PALETTE.skyTop],
      [0.75, PALETTE.skyBottom],
      [1, '#f6ecd2'],
    ];
    const sky = c.createLinearGradient(0, 0, 0, H);
    for (const [at, color] of stops) sky.addColorStop(at, color);
    c.fillStyle = sky;
    c.fillRect(0, 0, W, H);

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

    c.fillStyle = PALETTE.cloud;
    for (const cl of this.clouds) {
      const cx = ((cl.x + t * cl.v) % (W + 260)) - 130;
      this.cloud(c, cx, cl.y, 52 * cl.s);
    }
  }

  // One rolling ridge: a filled shape whose top edge is a run of
  // quadratic curves through the control points given, then straight
  // down to the bottom of the canvas. The two hill layers are just two
  // ridges with different points and colours, so a bit of depth comes
  // from data rather than from two hand-written paths.
  ridge(c, W, H, points, color) {
    const gy = TUNE.groundY;
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, gy);
    for (const [cx, cy, x, y] of points) c.quadraticCurveTo(cx, cy, x, y);
    c.lineTo(W, H);
    c.lineTo(0, H);
    c.closePath();
    c.fill();
  }

  drawHills(c, W, H) {
    const gy = TUNE.groundY;
    this.ridge(c, W, H, [
      [220, gy - 150, 520, gy],
      [820, gy - 110, 1120, gy],
      [1220, gy - 60, W, gy],
    ], PALETTE.hillFar);
    this.ridge(c, W, H, [
      [300, gy - 70, 640, gy],
      [980, gy - 90, W, gy],
    ], PALETTE.hillNear);
  }

  // The ground with the gap left open, the dark pit under it, grass on
  // top, and tufts that sway on sim time. The tufts skip the gap so
  // none of them floats over the hole.
  drawGround(c, W, H, t) {
    const gy = TUNE.groundY;
    c.fillStyle = PALETTE.dirt;
    c.fillRect(0, gy, TUNE.gap.from, H - gy);
    c.fillRect(TUNE.gap.to, gy, W - TUNE.gap.to, H - gy);
    c.fillStyle = '#4a3826';
    c.fillRect(TUNE.gap.from, gy, TUNE.gap.to - TUNE.gap.from, H - gy);
    c.fillStyle = PALETTE.grass;
    c.fillRect(0, gy, TUNE.gap.from, 10);
    c.fillRect(TUNE.gap.to, gy, W - TUNE.gap.to, 10);
    c.fillStyle = PALETTE.grassLight;
    c.fillRect(0, gy, TUNE.gap.from, 4);
    c.fillRect(TUNE.gap.to, gy, W - TUNE.gap.to, 4);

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
    this.gapSign(c, TUNE.gap.from - 14, gy - 26);
    this.gapSign(c, TUNE.gap.to + 14, gy - 26);
  }

  // The perch the targets sit on: a plank on two legs down to the ground.
  drawPerch(c, game) {
    const perch = game.world.perch;
    const gy = TUNE.groundY;
    c.fillStyle = PALETTE.woodDark;
    c.fillRect(perch.x - perch.w / 2, perch.y, perch.w, perch.h);
    c.fillStyle = PALETTE.wood;
    c.fillRect(perch.x - perch.w / 2, perch.y, perch.w, 4);
    c.fillStyle = PALETTE.woodDark;
    const legH = gy - perch.y - perch.h;
    c.fillRect(perch.x - perch.w / 2 + 8, perch.y + perch.h, 6, legH);
    c.fillRect(perch.x + perch.w / 2 - 14, perch.y + perch.h, 6, legH);
  }

  // The star, bobbing gently, gold once it has been reached.
  drawStarLayer(c, game, t) {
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
  }

  // The parts themselves. A cart's wheels are hidden from this list —
  // the cart draws them itself — so nothing is drawn twice.
  drawParts(c, game) {
    for (const part of game.parts) {
      if (part.hidden) continue;
      this.drawPart(c, game, part);
    }
  }

  // Dust, splinters, confetti: dots with a velocity and a lifetime,
  // fading out as they die. Rects spin; dots just drift.
  drawParticles(c, game) {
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
  }

  // A gust in the air reads as streaks racing sideways. Only while the
  // wind is actually blowing — a still yard has no streaks at all.
  drawWind(c, game, t) {
    const w = game.world.wind;
    if (Math.abs(w) <= 60) return;
    const dir = Math.sign(w);
    const drift = t * w * 0.12;
    c.strokeStyle = `rgba(255,255,255,${Math.min(0.5, Math.abs(w) / 1800)})`;
    c.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const y = 40 + ((i * 97 + 53) % 720);
      const x = ((i * 173 + drift) % 1400 + 1400) % 1400 - 60;
      const len = 40 + (i % 4) * 14;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + dir * len, y + (i % 3) * 2);
      c.stroke();
    }
  }

  // A fan's push is faint streaks along the direction it blows, so the
  // player can see the wind before anything moves.
  drawFans(c, game, t) {
    for (const fan of game.fans) {
      if (!fan.on) continue;
      c.strokeStyle = 'rgba(255,255,255,0.5)';
      c.lineWidth = 2;
      const base = fan.points[0];
      for (let i = 0; i < 4; i++) {
        const d = 40 + i * 55 + ((t * 160 + i * 40) % 55);
        const px = base.x + fan.aimX * d;
        const py = base.y + fan.aimY * d - i * 6;
        c.beginPath();
        c.moveTo(px, py);
        c.lineTo(px + fan.aimX * 26, py + fan.aimY * 26);
        c.stroke();
      }
    }
  }

  // The ghost preview of the part the mouse is about to place.
  drawGhostLayer(c, game) {
    if (game.ghost) this.drawGhost(c, game.ghost);
  }

  // Floating score popups: "+150 — Contract 2 done!" rising and fading
  // on sim time, so a stepped screenshot catches them mid-rise.
  drawPopups(c, game, t) {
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
  }

  // The feat toast: one line at the bottom for a few seconds.
  drawToast(c, game, W, H, t) {
    if (!game.toast || t >= game.toast.until) return;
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

  // The slow-mo tag, so a screenshot can show the yard at quarter speed.
  drawSlowmoTag(c, game, W, H) {
    if (!game.slowmo) return;
    c.font = 'bold 16px sans-serif';
    c.textAlign = 'center';
    c.fillStyle = 'rgba(46,42,38,0.8)';
    c.fillText('🐢 SLOW-MO ×0.25', W / 2, 78);
  }

  // The pause menu: the yard frozen, with the feat list to chase. Only
  // when the player paused with the button or Space — the screenshot
  // driver freezes with g.paused directly, and its pictures must show
  // the yard, not this menu.
  drawPauseMenu(c, game, W, H) {
    if (!game.showPauseMenu) return;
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

  // The win banner: a contract title and subtitle, fading out.
  drawBanner(c, game, W, H, t) {
    const banner = game.challenges.banner;
    if (!banner || t >= banner.until) return;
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

  // A cloud is four overlapping puffs; the sizes and offsets are data
  // so the shape reads as one thing instead of four arc calls.
  cloud(c, x, y, s) {
    const puffs = [
      [0, 0, 0.55],
      [0.5, -0.12, 0.45],
      [-0.5, -0.08, 0.42],
      [0.15, 0.18, 0.5],
    ];
    c.beginPath();
    for (const [dx, dy, r] of puffs) c.arc(x + s * dx, y + s * dy, s * r, 0, Math.PI * 2);
    c.fill();
  }

  // A little warning chevron at a gap edge: a yellow triangle with a
  // dark exclamation mark, so the hole reads as a hole.
  gapSign(c, x, y) {
    this.tracePoly(c, [
      { x, y: y - 12 },
      { x: x + 11, y: y + 8 },
      { x: x - 11, y: y + 8 },
    ]);
    c.fillStyle = '#e8b23a';
    c.fill();
    c.fillStyle = '#2e2a26';
    c.font = 'bold 13px sans-serif';
    c.textAlign = 'center';
    c.fillText('!', x, y + 5);
  }

  // A five-pointed star: ten vertices alternating between the outer
  // radius and the inner one, starting at the top.
  drawStar(c, x, y, r, color) {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const rr = i % 2 === 0 ? r : r * 0.45;
      pts.push({ x: x + Math.cos(a) * rr, y: y + Math.sin(a) * rr });
    }
    c.fillStyle = color;
    c.strokeStyle = '#d9a400';
    c.lineWidth = 2;
    this.tracePoly(c, pts);
    c.fill();
    c.stroke();
  }

  // Trace a polygon through the points and close it. Planks, crates
  // and the cart's chassis are all quads, so one helper draws all of
  // them instead of each kind re-tracing its own outline.
  tracePoly(c, pts) {
    c.beginPath();
    c.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
    c.closePath();
  }

  // Fill the current path, and stroke it too when a stroke colour is
  // given. Most parts are a fill plus a darker outline, so this is the
  // one call they all share.
  paint(c, fill, stroke, width) {
    c.fillStyle = fill;
    c.fill();
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = width ?? 2;
      c.stroke();
    }
  }

  // A disc path at (x, y) with radius r, ready to fill or stroke.
  // Balls, wheels, bombs and knots are all discs underneath.
  disc(c, x, y, r) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
  }

  // One part, drawn by kind. Sticks are the structure; the points are
  // only shown where a part needs a visible joint (balls, wheels, rope ends).
  drawPart(c, game, part) {
    const live = part.sticks.filter((s) => !s.dead);
    switch (part.kind) {
      case 'plank': {
        // A plank is a filled quad between its two point rows.
        const half = Math.ceil(part.points.length / 2);
        const top = part.points.slice(0, half);
        const bot = part.points.slice(half);
        if (top.length < 2 || bot.length < 2) break;
        // The quad, traced once and filled twice: wood first, then the
        // stress tint over the top — yellow when the beam is working
        // hard, red when it is about to give. The tint is the warning,
        // not paint: an unloaded plank keeps its plain wood.
        const quad = top.concat(bot.slice().reverse());
        this.tracePoly(c, quad);
        this.paint(c, PALETTE.wood, PALETTE.woodDark, 2);
        const tint = stressTint(partStrain(part));
        if (tint) {
          this.tracePoly(c, quad);
          c.fillStyle = tint;
          c.fill();
        }
        // Wood grain: a line down the middle, following the plank.
        c.strokeStyle = 'rgba(138, 95, 46, 0.6)';
        c.lineWidth = 1.5;
        c.beginPath();
        top.forEach((p, i) => {
          const mx = (p.x + bot[i].x) / 2;
          const my = (p.y + bot[i].y) / 2;
          if (i === 0) c.moveTo(mx, my);
          else c.lineTo(mx, my);
        });
        c.stroke();
        break;
      }
      case 'crate':
      case 'target': {
        const pts = part.points.slice(0, 4);
        const isTarget = part.kind === 'target';
        this.tracePoly(c, pts);
        this.paint(c, isTarget ? PALETTE.target : '#c99a5b', isTarget ? '#a34d1c' : PALETTE.woodDark, 2);
        // Cross planks, like a real crate.
        c.strokeStyle = 'rgba(90, 60, 25, 0.55)';
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(pts[0].x, pts[0].y);
        c.lineTo(pts[2].x, pts[2].y);
        c.moveTo(pts[1].x, pts[1].y);
        c.lineTo(pts[3].x, pts[3].y);
        c.stroke();
        if (isTarget) {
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
        const grad = c.createRadialGradient(p.x - 5, p.y - 6, 2, p.x, p.y, part.radius);
        grad.addColorStop(0, '#ff8f6b');
        grad.addColorStop(1, '#d94f2b');
        c.fillStyle = grad;
        this.disc(c, p.x, p.y, part.radius);
        c.fill();
        c.strokeStyle = '#a83a1e';
        c.lineWidth = 2;
        c.stroke();
        // A shine dot, so it reads as a ball and not a flat circle.
        c.fillStyle = 'rgba(255,255,255,0.7)';
        this.disc(c, p.x - 5, p.y - 6, 3.5);
        c.fill();
        break;
      }
      case 'wheel': {
        const hub = part.points[0];
        c.fillStyle = PALETTE.rubber;
        this.disc(c, hub.x, hub.y, part.radius);
        c.fill();
        c.fillStyle = PALETTE.metal;
        this.disc(c, hub.x, hub.y, part.radius * 0.55);
        c.fill();
        // Spokes, from the hub out to the rim points.
        c.strokeStyle = PALETTE.metalDark;
        c.lineWidth = 2;
        for (const rim of part.points.slice(1)) {
          c.beginPath();
          c.moveTo(hub.x, hub.y);
          c.lineTo(rim.x, rim.y);
          c.stroke();
        }
        c.fillStyle = PALETTE.metalDark;
        this.disc(c, hub.x, hub.y, 5);
        c.fill();
        break;
      }
      case 'rope': {
        // A rope under load goes yellow, then red, the same as a plank:
        // a rope about to snap should say so before it does.
        const strain = partStrain(part);
        const hot = strain >= TUNE.stressRed;
        const warm = strain >= TUNE.stressYellow;
        c.strokeStyle = hot ? '#d9381e' : warm ? '#e0a800' : PALETTE.rope;
        c.lineWidth = hot ? 4 : 3;
        c.lineCap = 'round';
        c.beginPath();
        part.points.forEach((p, i) => {
          if (i === 0) c.moveTo(p.x, p.y);
          else c.lineTo(p.x, p.y);
        });
        c.stroke();
        // Knots at the ends.
        c.fillStyle = '#b89a5e';
        const ends = [part.points[0], part.points[part.points.length - 1]];
        for (const end of ends) {
          this.disc(c, end.x, end.y, 4.5);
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
          const f = i / coils;
          const off = (i % 2 === 0 ? 1 : -1) * 9;
          c.lineTo(a.x + dx * f + nx * off, a.y + dy * f + ny * off);
        }
        c.lineTo(b.x, b.y);
        c.stroke();
        c.fillStyle = PALETTE.metalDark;
        for (const p of [a, b]) {
          this.disc(c, p.x, p.y, 5);
          c.fill();
        }
        break;
      }
      case 'bomb': {
        const p = part.points[0];
        // Flashes as the fuse runs down: red on the even beats.
        const urgent = part.fuseLeft < 0.5;
        const flash = urgent && Math.floor(game.world.time * 12) % 2 === 0;
        c.fillStyle = flash ? '#e23b3b' : PALETTE.bomb;
        this.disc(c, p.x, p.y, 14);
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
        this.disc(c, p.x + 2 + spark, p.y - 26, 3);
        c.fill();
        break;
      }
      case 'fan': {
        const p = part.points[0];
        c.fillStyle = PALETTE.metalDark;
        this.disc(c, p.x, p.y, 13);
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
        this.disc(c, p.x, p.y, 5);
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
        for (const wheel of part.wheels) this.drawPart(c, game, wheel);
        const ch = part.chassis;
        const half = Math.ceil(ch.points.length / 2);
        const top = ch.points.slice(0, half);
        const bot = ch.points.slice(half);
        const quad = top.concat(bot.slice().reverse());
        this.tracePoly(c, quad);
        this.paint(c, PALETTE.cart, '#2f5d8f', 2);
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
  // place, so the player can aim before they commit. Each kind draws
  // its own outline; this method just picks one.
  drawGhost(c, ghost) {
    c.save();
    c.globalAlpha = 0.45;
    if (ghost.kind === 'plank') this.ghostPlank(c, ghost);
    else if (ghost.kind === 'rope' || ghost.kind === 'spring') this.ghostLine(c, ghost);
    else if (ghost.kind === 'ball' || ghost.kind === 'wheel' || ghost.kind === 'crate') this.ghostDisc(c, ghost);
    else if (ghost.kind === 'bomb') this.ghostBomb(c, ghost);
    else if (ghost.kind === 'fan') this.ghostFan(c, ghost);
    c.restore();
  }

  // A plank ghost is dashed, so it reads as "where the next plank goes"
  // and not as a plank that is already there. Two passes — a dark
  // outline first, then the wood — so it stands out against sky and pit
  // alike.
  ghostPlank(c, ghost) {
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
  }

  // A rope or spring ghost is a dashed line in the part's own colour.
  ghostLine(c, ghost) {
    c.strokeStyle = ghost.kind === 'rope' ? PALETTE.rope : PALETTE.spring;
    c.lineWidth = 3;
    c.setLineDash([6, 5]);
    c.beginPath();
    c.moveTo(ghost.x1, ghost.y1);
    c.lineTo(ghost.x2, ghost.y2);
    c.stroke();
    c.setLineDash([]);
  }

  // A ball, wheel or crate ghost is a ring the size of the part.
  ghostDisc(c, ghost) {
    const r = ghost.kind === 'ball' ? TUNE.ball.radius
      : ghost.kind === 'wheel' ? TUNE.wheel.radius : TUNE.crate.size / 2;
    c.strokeStyle = '#2e2a26';
    c.lineWidth = 2;
    this.disc(c, ghost.x, ghost.y, r);
    c.stroke();
  }

  // A bomb ghost is a filled disc, the size of the bomb.
  ghostBomb(c, ghost) {
    c.fillStyle = PALETTE.bomb;
    this.disc(c, ghost.x, ghost.y, 14);
    c.fill();
  }

  // A fan ghost is a ring plus an arrow for the direction it will blow.
  ghostFan(c, ghost) {
    c.strokeStyle = PALETTE.metalDark;
    c.lineWidth = 2;
    this.disc(c, ghost.x, ghost.y, 13);
    c.stroke();
    c.beginPath();
    c.moveTo(ghost.x, ghost.y);
    c.lineTo(ghost.x + ghost.ax * 30, ghost.y + ghost.ay * 30);
    c.stroke();
  }
}
