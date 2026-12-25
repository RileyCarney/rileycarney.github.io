import { TABLE_H, TABLE_W } from './config.js';
import { getFlipperTip } from './physics.js';

export const CANVAS_W = 460;
export const CANVAS_H = 800;

export function project(x, y) {
  const t = y / TABLE_H;
  const scaleX = 0.78 + t * 0.28;
  const py = 12 + Math.pow(t, 1.055) * (CANVAS_H - 22);
  const px = CANVAS_W * 0.5 + (x - TABLE_W * 0.5) * scaleX;
  return { x: px, y: py, s: scaleX };
}

export class PinballRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
    this.canvas.width = Math.round(CANVAS_W * this.dpr);
    this.canvas.height = Math.round(CANVAS_H * this.dpr);
    this.bgCache = new Map();
    this.debug = false;
    this.reducedMotion = false;
    try {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = mq.matches;
      mq.addEventListener?.('change', (e) => { this.reducedMotion = e.matches; });
    } catch {
      this.reducedMotion = false;
    }
  }

  _buildTableCache(table) {
    // 1. Flat 400x800 procedural artwork + static walls
    const flat = document.createElement('canvas');
    flat.width = TABLE_W;
    flat.height = TABLE_H;
    const fctx = flat.getContext('2d');

    table.theme.art(fctx, TABLE_W, TABLE_H);

    // Darken plunger lane chute slightly
    fctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    fctx.fillRect(348, 210, 36, 540);
    fctx.strokeStyle = table.theme.railAccent;
    fctx.lineWidth = 1.5;
    fctx.setLineDash([6, 6]);
    fctx.beginPath();
    fctx.moveTo(366, 230);
    fctx.lineTo(366, 700);
    fctx.stroke();
    fctx.setLineDash([]);

    // Draw cabinet outer frame
    fctx.strokeStyle = '#6f7382';
    fctx.lineWidth = 10;
    fctx.beginPath();
    fctx.arc(200, 200, 189, -Math.PI, 0);
    fctx.moveTo(11, 200);
    fctx.lineTo(11, 770);
    fctx.moveTo(389, 200);
    fctx.lineTo(389, 770);
    fctx.stroke();

    // Draw static walls
    fctx.lineCap = 'round';
    fctx.lineJoin = 'round';
    for (const w of table.walls) {
      if (w.oneWay) {
        fctx.strokeStyle = 'rgba(255, 223, 115, 0.72)';
        fctx.lineWidth = 3;
        fctx.setLineDash([4, 3]);
      } else {
        fctx.strokeStyle = table.theme.rail;
        fctx.lineWidth = 5;
        fctx.setLineDash([]);
      }
      fctx.beginPath();
      if (w.type === 'line') {
        fctx.moveTo(w.x1, w.y1);
        fctx.lineTo(w.x2, w.y2);
      } else if (w.type === 'arc') {
        fctx.arc(w.cx, w.cy, w.r, w.start, w.end);
      }
      fctx.stroke();
      if (!w.oneWay) {
        fctx.strokeStyle = table.theme.railAccent;
        fctx.lineWidth = 1.4;
        fctx.stroke();
      }
    }
    fctx.setLineDash([]);

    // Draw slingshot filled triangles
    for (const sl of table.slings) {
      const cornerX = sl.x1;
      const cornerY = 622;
      fctx.fillStyle = 'rgba(30, 18, 48, 0.85)';
      fctx.strokeStyle = table.theme.sling;
      fctx.lineWidth = 2.5;
      fctx.beginPath();
      fctx.moveTo(sl.x1, sl.y1);
      fctx.lineTo(cornerX, cornerY);
      fctx.lineTo(sl.x2, sl.y2);
      fctx.closePath();
      fctx.fill();
      fctx.stroke();
    }

    // Draw static posts
    for (const p of table.posts || []) {
      fctx.fillStyle = '#bfc5d6';
      fctx.strokeStyle = '#333';
      fctx.lineWidth = 1.5;
      fctx.beginPath();
      fctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      fctx.fill();
      fctx.stroke();
    }

    // 2. Project flat canvas onto DPR-scaled perspective canvas using horizontal strip blitting
    const out = document.createElement('canvas');
    out.width = Math.round(CANVAS_W * this.dpr);
    out.height = Math.round(CANVAS_H * this.dpr);
    const octx = out.getContext('2d');
    octx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    octx.fillStyle = '#000';
    octx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Draw trapezoidal cabinet outer bevel
    const tl = project(6, 0);
    const tr = project(TABLE_W - 6, 0);
    const bl = project(0, TABLE_H);
    const br = project(TABLE_W, TABLE_H);
    octx.fillStyle = '#1b1d26';
    octx.beginPath();
    octx.moveTo(tl.x, tl.y);
    octx.lineTo(tr.x, tr.y);
    octx.lineTo(br.x, br.y);
    octx.lineTo(bl.x, bl.y);
    octx.closePath();
    octx.fill();

    const stripH = 2;
    for (let sy = 0; sy < TABLE_H; sy += stripH) {
      const pL = project(0, sy);
      const pR = project(TABLE_W, sy);
      const pNext = project(0, Math.min(TABLE_H, sy + stripH));
      const dw = pR.x - pL.x;
      const dh = Math.max(1.5, pNext.y - pL.y + 0.6);
      octx.drawImage(flat, 0, sy, TABLE_W, stripH, pL.x, pL.y, dw, dh);
    }

    // Outer glass edge highlight
    octx.strokeStyle = '#6f7486';
    octx.lineWidth = 4;
    octx.beginPath();
    octx.moveTo(tl.x, tl.y);
    octx.lineTo(tr.x, tr.y);
    octx.lineTo(br.x, br.y);
    octx.lineTo(bl.x, bl.y);
    octx.closePath();
    octx.stroke();

    return out;
  }

  getCachedBg(table) {
    if (!this.bgCache.has(table.id)) {
      this.bgCache.set(table.id, this._buildTableCache(table));
    }
    return this.bgCache.get(table.id);
  }

  renderThumbnail(canvas, table) {
    const ctx = canvas.getContext('2d');
    const bg = this.getCachedBg(table);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bg, 0, 0, canvas.width, canvas.height);
  }

  renderPanelArt(canvas, table) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Theme-specific card art
    const g = ctx.createLinearGradient(0, 0, w, h);
    if (table.id === 'cosmic') {
      g.addColorStop(0, '#07091c');
      g.addColorStop(1, '#26144d');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 45; i += 1) {
        const sx = (i * 73) % w;
        const sy = (i * 41) % h;
        ctx.fillStyle = i % 3 === 0 ? '#a8c8ff' : '#fff';
        ctx.fillRect(sx, sy, 2, 2);
      }
      // Planet & saucer silhouette
      ctx.fillStyle = '#3c8f52';
      ctx.beginPath();
      ctx.arc(62, 138, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b4b8c8';
      ctx.beginPath();
      ctx.ellipse(225, 118, 56, 22, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#738bff';
      ctx.beginPath();
      ctx.arc(225, 102, 20, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#ff7b47';
      ctx.beginPath();
      ctx.moveTo(280, 112);
      ctx.lineTo(310, 102);
      ctx.lineTo(298, 122);
      ctx.closePath();
      ctx.fill();
    } else if (table.id === 'saloon') {
      g.addColorStop(0, '#5a1e0e');
      g.addColorStop(0.55, '#a84f1f');
      g.addColorStop(1, '#30170a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffd975';
      ctx.beginPath();
      ctx.arc(160, 120, 48, 0, Math.PI * 2);
      ctx.fill();
      // Cactus silhouettes
      ctx.fillStyle = '#261108';
      ctx.fillRect(58, 96, 12, 94);
      ctx.fillRect(42, 122, 16, 10);
      ctx.fillRect(42, 108, 10, 22);
      ctx.fillRect(254, 110, 10, 80);
      // Sheriff star
      ctx.save();
      ctx.translate(230, 118);
      ctx.fillStyle = '#e0a943';
      ctx.beginPath();
      for (let i = 0; i < 10; i += 1) {
        const r = i % 2 === 0 ? 28 : 12;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      g.addColorStop(0, '#070512');
      g.addColorStop(0.6, '#1e1038');
      g.addColorStop(1, '#0d261d');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#b4ffd0';
      ctx.beginPath();
      ctx.arc(240, 104, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#090612';
      // Manor roofline silhouette
      ctx.beginPath();
      ctx.moveTo(20, h);
      ctx.lineTo(20, 120);
      ctx.lineTo(64, 92);
      ctx.lineTo(108, 120);
      ctx.lineTo(108, 105);
      ctx.lineTo(136, 76);
      ctx.lineTo(164, 105);
      ctx.lineTo(164, h);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#6dff9b';
      ctx.fillRect(58, 128, 10, 14);
      ctx.fillRect(130, 118, 10, 14);
    }
  }

  render(game) {
    const ctx = this.ctx;
    const table = game.table;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Subtle screen shake (disabled under prefers-reduced-motion)
    if (!this.reducedMotion && game.shakeTimer > 0) {
      const m = game.shakeIntensity * (game.shakeTimer / 0.25);
      ctx.translate((Math.random() - 0.5) * m * 2, (Math.random() - 0.5) * m * 2);
    }

    // Cached perspective background
    ctx.drawImage(this.getCachedBg(table), 0, 0, CANVAS_W, CANVAS_H);

    // Rollover lights
    for (const ro of table.rollovers || []) {
      const p = project(ro.x, ro.y);
      const lit = !!game.tableState.litRollovers?.[ro.id];
      const flash = (game.flashes[ro.id] || 0) > 0;
      ctx.beginPath();
      ctx.arc(p.x, p.y, ro.r * p.s, 0, Math.PI * 2);
      ctx.fillStyle = flash ? '#ffffff' : lit ? '#ffdf73' : 'rgba(255, 223, 115, 0.22)';
      ctx.fill();
      ctx.strokeStyle = lit ? '#ffffff' : table.theme.railAccent;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      if (ro.label) {
        ctx.fillStyle = lit ? '#141414' : '#ffffff';
        ctx.font = `bold ${Math.round(11 * p.s)}px monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ro.label, p.x, p.y + 0.5);
      }
    }

    // Ball-save center light near drain
    if (game.ballSaveTimer > 0) {
      const blink = this.reducedMotion || Math.sin(performance.now() * 0.018) > -0.2;
      if (blink) {
        const sp = project(182, 650);
        ctx.fillStyle = '#6dff9b';
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 11 * sp.s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#061a0e';
        ctx.font = 'bold 8px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('SAVE', sp.x, sp.y);
      }
    }

    // Kickers / capture holes
    for (const kk of table.kickers || []) {
      const p = project(kk.x, kk.y);
      const flash = (game.flashes[kk.id] || 0) > 0;
      const open = kk.id === 'vault' ? !!game.tableState.vaultOpen : true;
      ctx.beginPath();
      ctx.arc(p.x, p.y, kk.r * p.s, 0, Math.PI * 2);
      ctx.fillStyle = flash ? '#fff' : open ? 'rgba(95, 255, 165, 0.35)' : 'rgba(15, 15, 20, 0.8)';
      ctx.fill();
      ctx.strokeStyle = open ? table.theme.accent : '#888';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#eef4ff';
      ctx.font = `bold ${Math.round(9 * p.s)}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(kk.label || '', p.x, p.y + (kk.r + 9) * p.s);
    }

    // Ramp sensors
    for (const rm of table.ramps || []) {
      const p1 = project(rm.x1, rm.y1);
      const p2 = project(rm.x2, rm.y2);
      const flash = (game.flashes[rm.id] || 0) > 0;
      ctx.strokeStyle = flash ? '#ffffff' : 'rgba(255, 223, 115, 0.65)';
      ctx.lineWidth = flash ? 5 : 3;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }

    // Spinners (Saloon doors)
    for (const sp of table.spinners || []) {
      const p1 = project(sp.x1, sp.y1);
      const p2 = project(sp.x2, sp.y2);
      const cx = (p1.x + p2.x) * 0.5;
      const cy = (p1.y + p2.y) * 0.5;
      const openScale = Math.abs(Math.cos(game.spinnerAngle));
      ctx.strokeStyle = '#ffdf73';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx - (p2.x - cx) * openScale, cy);
      ctx.lineTo(cx + (p2.x - cx) * openScale, cy);
      ctx.stroke();
    }

    // Drop targets
    for (const tg of table.targets || []) {
      const isDown = !!game.tableState.targetsDown?.[tg.id];
      const p1 = project(tg.x1, tg.y1);
      const p2 = project(tg.x2, tg.y2);
      const flash = (game.flashes[tg.id] || 0) > 0;
      ctx.lineCap = 'round';
      if (isDown) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 3;
      } else {
        ctx.strokeStyle = flash ? '#ffffff' : '#ffdf73';
        ctx.lineWidth = 7;
      }
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }

    // Pop bumpers
    for (const bmp of table.bumpers || []) {
      const p = project(bmp.x, bmp.y);
      const flash = (game.flashes[bmp.id] || 0) > 0;
      const r = bmp.r * p.s * (flash ? 1.12 : 1.0);

      // Shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.beginPath();
      ctx.arc(p.x + 2, p.y + 4, r, 0, Math.PI * 2);
      ctx.fill();

      // Ring
      ctx.fillStyle = flash ? '#ffdf73' : table.theme.bumperRing;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();

      // Cap
      const capG = ctx.createRadialGradient(p.x - r * 0.25, p.y - r * 0.25, 2, p.x, p.y, r * 0.8);
      capG.addColorStop(0, '#ffffff');
      capG.addColorStop(1, flash ? '#ffdf73' : table.theme.bumperPrimary);
      ctx.fillStyle = capG;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.72, 0, Math.PI * 2);
      ctx.fill();

      // Inner star ring
      ctx.strokeStyle = table.theme.bumperRing;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.42, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Slingshot flash highlight
    for (const sl of table.slings || []) {
      if ((game.flashes[sl.id] || 0) > 0) {
        const p1 = project(sl.x1, sl.y1);
        const p2 = project(sl.x2, sl.y2);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
    }

    // Plunger spring
    if (table.plunger) {
      const pull = game.plungerCharge * 34;
      const top = project(table.plunger.ballX, table.plunger.restY + pull);
      const bot = project(table.plunger.ballX, 765);
      ctx.strokeStyle = '#d9dee8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      const coils = 6;
      ctx.moveTo(top.x, top.y);
      for (let i = 1; i <= coils; i += 1) {
        const cy = top.y + ((bot.y - top.y) * i) / coils;
        const cx = top.x + (i % 2 === 0 ? -8 : 8);
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();

      ctx.fillStyle = table.theme.railAccent;
      ctx.fillRect(top.x - 11, top.y - 4, 22, 6);
    }

    // Flippers
    this._drawFlipper(ctx, game.flippers.left, table.theme.flipper);
    this._drawFlipper(ctx, game.flippers.right, table.theme.flipper);

    // Chrome steel ball(s)
    for (const b of game.balls) {
      if (!b.inPlay) continue;
      const p = project(b.x, b.y);
      const r = b.r * p.s;

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.beginPath();
      ctx.ellipse(p.x + 2, p.y + 4, r * 0.95, r * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();

      // Chrome radial gradient
      const bg = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.35, r * 0.1, p.x, p.y, r);
      bg.addColorStop(0, '#ffffff');
      bg.addColorStop(0.42, '#cfd8ef');
      bg.addColorStop(0.85, '#59617a');
      bg.addColorStop(1, '#222638');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Floating score popups
    for (const pop of game.popups) {
      const p = project(pop.x, pop.y);
      const alpha = Math.max(0, 1 - pop.age / pop.life);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = 'bold 16px VT323, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000';
      ctx.fillText(pop.text, p.x + 1, p.y + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, p.x, p.y);
      ctx.restore();
    }

    // Optional debug collision overlay (toggle with D key or ?debug=1)
    if (this.debug) {
      this._drawDebugOverlay(ctx, table);
    }

    ctx.restore();
  }

  _drawFlipper(ctx, f, color) {
    const p1 = project(f.x, f.y);
    const tip = getFlipperTip(f);
    const p2 = project(tip.x, tip.y);

    // Shadow
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.lineCap = 'round';
    ctx.lineWidth = f.r * 2 * p1.s;
    ctx.beginPath();
    ctx.moveTo(p1.x + 2, p1.y + 4);
    ctx.lineTo(p2.x + 2, p2.y + 4);
    ctx.stroke();

    // Outer metallic body
    ctx.strokeStyle = '#eef2ff';
    ctx.lineWidth = f.r * 2 * p1.s;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();

    // Colored rubber core
    ctx.strokeStyle = color;
    ctx.lineWidth = f.r * 1.25 * p1.s;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();

    // Pivot cap
    ctx.fillStyle = '#202433';
    ctx.beginPath();
    ctx.arc(p1.x, p1.y, f.r * 0.6 * p1.s, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawDebugOverlay(ctx, table) {
    ctx.strokeStyle = '#00ff88';
    ctx.lineWidth = 1;
    for (const w of table.walls || []) {
      if (w.type === 'line') {
        const a = project(w.x1, w.y1);
        const b = project(w.x2, w.y2);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = '#ff4444';
    for (const b of table.bumpers || []) {
      const p = project(b.x, b.y);
      ctx.beginPath();
      ctx.arc(p.x, p.y, b.r * p.s, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
