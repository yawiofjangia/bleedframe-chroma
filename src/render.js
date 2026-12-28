import { COLOR_META, COLORS, PLAYER_RADIUS, TILE, VISION_FOV } from './constants.js';
import { abilityFlags, isStolen, resolveColor } from './palette.js';
import { visionRangeFor } from './detection.js';

/** Visual size multiplier (collision radius stays PLAYER_RADIUS). */
const SPRITE_SCALE = 1.85;

/**
 * Canvas 2D renderer — thick-paint gallery look, palette via precomputed map.
 */
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let dpr = 1;
  let viewW = 0;
  let viewH = 0;
  let shake = 0;
  let pulse = 0;
  let stealProgress = 0; // 0..1 during drain animation
  /** @type {string|null} */
  let stealColor = null;
  let stealFlashT = 0;
  /** @type {string|null} */
  let stealFlashColor = null;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function setShake(v) {
    shake = Math.max(shake, v);
  }

  function setPulse(v) {
    pulse = Math.max(pulse, v);
  }

  function setStealFlash(color) {
    stealFlashColor = color;
    stealFlashT = 0.45;
  }

  function beginStealAnim(color) {
    stealColor = color;
    stealProgress = 0.001;
  }

  /**
   * @param {number} dt
   */
  function tickFx(dt) {
    if (shake > 0) shake = Math.max(0, shake - dt * 3.2);
    if (pulse > 0) pulse = Math.max(0, pulse - dt * 1.5);
    if (stealFlashT > 0) {
      stealFlashT = Math.max(0, stealFlashT - dt);
      if (stealFlashT <= 0) stealFlashColor = null;
    }
    if (stealProgress > 0) {
      stealProgress += dt / 0.75;
      if (stealProgress >= 1) {
        stealProgress = 0;
        stealColor = null;
      }
    }
  }

  /**
   * Gallery-wall letterbox (never pure black).
   * @param {number} mask
   */
  function drawBackdrop(mask) {
    const flags = abilityFlags(mask);
    const base = flags.darkWorld ? '#1c1a16' : '#2a2218';
    const mid = flags.darkWorld ? '#28241e' : '#3a3026';
    const accent = flags.darkWorld ? '#343028' : '#4a3c2e';
    const g = ctx.createLinearGradient(0, 0, 0, viewH);
    g.addColorStop(0, mid);
    g.addColorStop(0.5, base);
    g.addColorStop(1, mid);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, viewW, viewH);

    // subtle plaster / panel lines
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1;
    const step = 48;
    for (let x = 0; x < viewW; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, viewH);
      ctx.stroke();
    }
    for (let y = 0; y < viewH; y += step * 1.4) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(viewW, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // soft vignette on letterbox only — keeps room readable
    const vg = ctx.createRadialGradient(
      viewW / 2,
      viewH / 2,
      Math.min(viewW, viewH) * 0.35,
      viewW / 2,
      viewH / 2,
      Math.max(viewW, viewH) * 0.75
    );
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, flags.darkWorld ? 'rgba(0,0,0,0.45)' : 'rgba(20,12,8,0.35)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  /**
   * Fit whole room in viewport with small margin; preserve aspect; center.
   * @param {number} roomW
   * @param {number} roomH
   */
  function worldFit(roomW, roomH) {
    const margin = 0.92;
    const scale = Math.min(viewW / roomW, viewH / roomH) * margin;
    const ox = (viewW - roomW * scale) * 0.5;
    const oy = (viewH - roomH * scale) * 0.5;
    return { scale, ox, oy };
  }

  /**
   * Procedural brush-stroke painting in gilt frame.
   * @param {number} x
   * @param {number} y
   * @param {string} colorId
   * @param {number} mask
   * @param {boolean} stolen
   * @param {number} [scale=1]
   */
  function drawPainting(x, y, colorId, mask, stolen, scale = 1) {
    const meta = COLOR_META[colorId];
    const flags = abilityFlags(mask);
    const frame = resolveColor(mask, 'frame');
    const frameDark = resolveColor(mask, 'frameDark');
    const paint = resolveColor(mask, colorId);
    const paintDark = resolveColor(mask, `${colorId}Dark`);
    const s = scale;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);

    // soft light pool under painting (vanishes when ivory is stolen)
    if (!stolen && !flags.darkWorld) {
      const lg = ctx.createRadialGradient(0, 28, 0, 0, 28, 50);
      lg.addColorStop(0, 'rgba(255,244,210,0.22)');
      lg.addColorStop(1, 'rgba(255,244,210,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.ellipse(0, 36, 42, 22, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(-28, -20, 62, 54);

    // gilt frame
    ctx.fillStyle = frame;
    ctx.fillRect(-30, -24, 60, 48);
    ctx.fillStyle = frameDark;
    ctx.fillRect(-26, -20, 52, 40);
    // gold highlight edge
    ctx.fillStyle = resolveColor(mask, 'gold');
    ctx.globalAlpha = 0.55;
    ctx.fillRect(-30, -24, 60, 3);
    ctx.globalAlpha = 1;

    // canvas
    ctx.fillStyle = stolen ? resolveColor(mask, 'wallShadow') : resolveColor(mask, 'ivoryLight');
    ctx.fillRect(-22, -16, 44, 32);

    if (!stolen) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(-22, -16, 44, 32);
      ctx.clip();
      for (let i = 0; i < 8; i++) {
        ctx.strokeStyle = i % 2 ? paint : paintDark;
        ctx.lineWidth = 3 + (i % 3);
        ctx.lineCap = 'round';
        ctx.beginPath();
        const y0 = -12 + i * 4;
        ctx.moveTo(-18, y0 + Math.sin(i) * 2);
        ctx.bezierCurveTo(-6, y0 - 4, 6, y0 + 5, 18, y0);
        ctx.stroke();
      }
      drawPatternCue(ctx, 0, 0, meta.pattern, paint);
      ctx.restore();
    } else {
      ctx.globalAlpha = 0.45;
      drawColorIcon(ctx, 0, -2, colorId, flags.darkWorld ? '#c8c0b4' : resolveColor(mask, colorId));
      ctx.globalAlpha = 1;
      ctx.fillStyle = flags.darkWorld ? '#e8e0d2' : resolveColor(mask, 'ink');
      ctx.font = 'bold 9px Georgia';
      ctx.textAlign = 'center';
      ctx.fillText('CUT', 0, 14);
    }

    drawColorIcon(ctx, 22, -20, colorId, paint);
    ctx.restore();
  }

  /**
   * @param {CanvasRenderingContext2D} c
   * @param {number} x
   * @param {number} y
   * @param {string} pattern
   * @param {string} color
   */
  function drawPatternCue(c, x, y, pattern, color) {
    c.strokeStyle = color;
    c.fillStyle = color;
    c.globalAlpha = 0.5;
    if (pattern === 'stripes') {
      c.lineWidth = 2;
      for (let i = -2; i < 3; i++) {
        c.beginPath();
        c.moveTo(x - 16 + i * 6, y - 14);
        c.lineTo(x - 4 + i * 6, y + 14);
        c.stroke();
      }
    } else if (pattern === 'waves') {
      c.lineWidth = 2;
      for (let row = 0; row < 3; row++) {
        c.beginPath();
        for (let i = 0; i < 8; i++) {
          const px = x - 16 + i * 4;
          const py = y - 6 + row * 6 + Math.sin(i * 0.9) * 3;
          if (i === 0) c.moveTo(px, py);
          else c.lineTo(px, py);
        }
        c.stroke();
      }
    } else if (pattern === 'dots') {
      for (let i = 0; i < 12; i++) {
        c.beginPath();
        c.arc(x - 10 + (i % 4) * 7, y - 8 + Math.floor(i / 4) * 8, 2, 0, Math.PI * 2);
        c.fill();
      }
    } else if (pattern === 'rings') {
      c.lineWidth = 1.5;
      for (let i = 1; i <= 3; i++) {
        c.beginPath();
        c.arc(x, y, 4 + i * 4, 0, Math.PI * 2);
        c.stroke();
      }
    }
    c.globalAlpha = 1;
  }

  /**
   * Shape icons survive hue loss.
   */
  function drawColorIcon(c, x, y, colorId, fill) {
    c.fillStyle = fill;
    c.strokeStyle = fill;
    c.lineWidth = 1.5;
    const icon = COLOR_META[colorId]?.icon;
    if (icon === 'triangle') {
      c.beginPath();
      c.moveTo(x, y - 6);
      c.lineTo(x + 6, y + 5);
      c.lineTo(x - 6, y + 5);
      c.closePath();
      c.fill();
    } else if (icon === 'droplet') {
      c.beginPath();
      c.moveTo(x, y - 6);
      c.quadraticCurveTo(x + 6, y, x, y + 6);
      c.quadraticCurveTo(x - 6, y, x, y - 6);
      c.fill();
    } else if (icon === 'leaf') {
      c.beginPath();
      c.ellipse(x, y, 4, 7, 0.5, 0, Math.PI * 2);
      c.fill();
    } else if (icon === 'star') {
      c.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
        const r = i % 2 === 0 ? 7 : 3;
        const px = x + Math.cos(a) * r;
        const py = y + Math.sin(a) * r;
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.closePath();
      c.fill();
    }
  }

  /**
   * Non-stealable gallery decor (vase, banner, books, wall paint).
   */
  function drawDecor(d, mask) {
    const color = d.color || 'gold';
    if (d.kind === 'vase') {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(d.x + 2, d.y + 14, 10, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = resolveColor(mask, 'wood');
      ctx.fillRect(d.x - 10, d.y + 6, 20, 8);
      ctx.fillStyle = resolveColor(mask, color);
      ctx.beginPath();
      ctx.moveTo(d.x - 8, d.y + 6);
      ctx.quadraticCurveTo(d.x - 12, d.y - 4, d.x - 5, d.y - 14);
      ctx.lineTo(d.x + 5, d.y - 14);
      ctx.quadraticCurveTo(d.x + 12, d.y - 4, d.x + 8, d.y + 6);
      ctx.closePath();
      ctx.fill();
      // neck highlight
      const lightRole =
        color === 'blue' ? 'blueLight' : color === 'green' ? 'greenLight' : color === 'red' ? 'redLight' : 'ivoryLight';
      ctx.fillStyle = resolveColor(mask, lightRole);
      ctx.globalAlpha = 0.45;
      ctx.fillRect(d.x - 3, d.y - 16, 6, 8);
      ctx.globalAlpha = 1;
    } else if (d.kind === 'banner') {
      const fill = resolveColor(mask, color);
      ctx.fillStyle = resolveColor(mask, 'wood');
      ctx.fillRect(d.x - 14, d.y - 4, 28, 4);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(d.x - 12, d.y);
      ctx.lineTo(d.x + 12, d.y);
      ctx.lineTo(d.x + 10, d.y + 36);
      ctx.lineTo(d.x, d.y + 44);
      ctx.lineTo(d.x - 10, d.y + 36);
      ctx.closePath();
      ctx.fill();
      // pattern cue survives mono
      drawPatternCue(ctx, d.x, d.y + 18, COLOR_META[color]?.pattern || 'stripes', resolveColor(mask, `${color}Dark`));
    } else if (d.kind === 'books') {
      const spines = [
        resolveColor(mask, 'red'),
        resolveColor(mask, 'blue'),
        resolveColor(mask, 'green'),
        resolveColor(mask, 'gold'),
        resolveColor(mask, 'ivory'),
      ];
      ctx.fillStyle = resolveColor(mask, 'wood');
      ctx.fillRect(d.x - 22, d.y - 2, 44, 16);
      for (let i = 0; i < spines.length; i++) {
        ctx.fillStyle = spines[i];
        ctx.fillRect(d.x - 20 + i * 8, d.y - 18, 7, 16);
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.fillRect(d.x - 20 + i * 8, d.y - 18, 1, 16);
      }
    } else if (d.kind === 'wallPaint') {
      // smaller non-stealable accent painting
      drawPainting(d.x, d.y, color, mask, false, 0.72);
    }
  }

  /**
   * Floating interact prompt in world space.
   */
  function drawWorldPrompt(x, y, text, timeSec = 0) {
    if (!text) return;
    ctx.font = 'bold 13px Georgia';
    ctx.textAlign = 'center';
    const tw = ctx.measureText(text).width + 22;
    const bob = Math.sin((timeSec || 0) * 5) * 3;
    const py = y - 38 + bob;
    ctx.fillStyle = 'rgba(18,12,8,0.88)';
    roundRect(ctx, x - tw / 2, py - 13, tw, 24, 7);
    ctx.fill();
    ctx.strokeStyle = '#d4a84a';
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.85 + Math.sin((timeSec || 0) * 5) * 0.15;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#f0e6d0';
    ctx.fillText(text, x, py + 4);
  }

  /**
   * @param {object} room
   * @param {number} mask
   * @param {object} state runtime extras
   */
  function drawRoom(room, mask, state) {
    const flags = abilityFlags(mask);
    const floor = resolveColor(mask, 'floor');
    const floorLight = resolveColor(mask, 'floorLight');
    const wall = resolveColor(mask, 'wall');
    const wallShadow = resolveColor(mask, 'wallShadow');
    const wood = resolveColor(mask, 'wood');
    const roomW = room.w * TILE;
    const roomH = room.h * TILE;

    // warm wood planks — value contrast (not hue) so grain survives mono
    ctx.fillStyle = floor;
    ctx.fillRect(0, 0, roomW, roomH);
    const plankDark = resolveColor(mask, 'wood');
    const plankLight = resolveColor(mask, 'floorLight');
    for (let y = 0; y < roomH; y += 18) {
      const row = y / 18;
      // alternate plank value bands (readable without hue)
      if (row % 2 === 0) {
        ctx.fillStyle = plankLight;
        ctx.globalAlpha = flags.darkWorld ? 0.18 : 0.14;
        ctx.fillRect(0, y, roomW, 18);
      } else if (row % 3 === 0) {
        ctx.fillStyle = plankDark;
        ctx.globalAlpha = flags.darkWorld ? 0.22 : 0.16;
        ctx.fillRect(0, y, roomW, 18);
      }
      ctx.globalAlpha = flags.darkWorld ? 0.5 : 0.62;
      ctx.strokeStyle = plankLight;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(roomW, y);
      ctx.stroke();
      for (let x = row % 2 === 0 ? 0 : 48; x < roomW; x += 96) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, Math.min(roomH, y + 18));
        ctx.stroke();
      }
    }
    // brush grain strokes — darker ink for mono silhouette of floor texture
    ctx.globalAlpha = flags.darkWorld ? 0.22 : 0.14;
    ctx.strokeStyle = plankDark;
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 36; i++) {
      const gx = (i * 97) % roomW;
      const gy = (i * 53) % roomH;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.quadraticCurveTo(gx + 28, gy + 7, gx + 52, gy + 1);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Soft floor edge darkening — depth without a lighting pass
    const ao = ctx.createRadialGradient(
      roomW * 0.5,
      roomH * 0.5,
      Math.min(roomW, roomH) * 0.28,
      roomW * 0.5,
      roomH * 0.5,
      Math.max(roomW, roomH) * 0.72
    );
    ao.addColorStop(0, 'rgba(0,0,0,0)');
    ao.addColorStop(1, flags.darkWorld ? 'rgba(0,0,0,0.38)' : 'rgba(40,24,12,0.22)');
    ctx.fillStyle = ao;
    ctx.fillRect(0, 0, roomW, roomH);

    // carpets
    for (const c of room.carpets || []) {
      ctx.fillStyle = resolveColor(mask, 'carpet');
      ctx.fillRect(c.x, c.y, c.w, c.h);
      // diagonal stripes for red-blind readability (clipped to carpet rect, survives mono)
      ctx.save();
      ctx.beginPath();
      ctx.rect(c.x, c.y, c.w, c.h);
      ctx.clip();
      ctx.strokeStyle = flags.darkWorld ? '#9a9088' : resolveColor(mask, 'redDark');
      ctx.globalAlpha = flags.darkWorld ? 0.55 : 0.45;
      ctx.lineWidth = 3;
      for (let i = -c.h; i < c.w; i += 14) {
        ctx.beginPath();
        ctx.moveTo(c.x + i, c.y);
        ctx.lineTo(c.x + i + c.h, c.y + c.h);
        ctx.stroke();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // wet paint puddles (softer — accent, with dashed border & pattern cue for mono)
    for (const p of room.wetPaint || []) {
      const stolen = isStolen(mask, p.color);
      const shimmer = 0.06 * Math.sin((state.time || 0) * 4 + p.x * 0.01);
      ctx.fillStyle = stolen ? resolveColor(mask, p.color) : resolveColor(0, p.color);
      ctx.globalAlpha = (stolen ? 0.2 : 0.4) + shimmer;
      ctx.beginPath();
      ctx.ellipse(p.x + p.w / 2, p.y + p.h / 2, p.w / 2, p.h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = stolen ? '#8a8278' : resolveColor(0, `${p.color}Dark`);
      ctx.globalAlpha = stolen ? 0.45 : 0.7;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
      // pattern cue for mono readability
      ctx.globalAlpha = stolen ? 0.35 : 0.5;
      drawPatternCue(
        ctx,
        p.x + p.w / 2,
        p.y + p.h / 2,
        COLOR_META[p.color]?.pattern || 'stripes',
        stolen ? '#a8a098' : resolveColor(0, p.color)
      );
      if (!stolen) {
        ctx.fillStyle = '#f0e6d0';
        ctx.globalAlpha = 0.75;
        ctx.font = 'bold 8px Georgia';
        ctx.textAlign = 'center';
        ctx.fillText('WET', p.x + p.w / 2, p.y + p.h / 2 + 3);
      }
      ctx.globalAlpha = 1;
    }

    // wet-paint footprints trail
    for (const fp of state.wetPrints || []) {
      const alpha = Math.max(0, 1 - fp.age / 4) * 0.65;
      ctx.fillStyle = isStolen(mask, fp.color) ? '#9a9288' : resolveColor(0, fp.color);
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(fp.x - 3, fp.y, 3, 0, Math.PI * 2);
      ctx.arc(fp.x + 3, fp.y + 3, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // water
    for (const w of room.water || []) {
      const deep = w.deep && !flags.waterWalkable;
      ctx.fillStyle = deep ? resolveColor(mask, 'water') : resolveColor(mask, 'waterShallow');
      ctx.globalAlpha = deep ? 0.85 : 0.55;
      roundRect(ctx, w.x, w.y, w.w, w.h, 8);
      ctx.fill();
      ctx.strokeStyle = resolveColor(mask, 'blueLight');
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = 2;
      for (let row = 0; row < 4; row++) {
        ctx.beginPath();
        for (let i = 0; i <= 10; i++) {
          const px = w.x + 8 + (i / 10) * (w.w - 16);
          const py = w.y + 12 + row * 12 + Math.sin(i * 0.8 + state.time * 2) * 3;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (deep) {
        ctx.fillStyle = resolveColor(mask, 'ink');
        ctx.font = '11px Georgia';
        ctx.textAlign = 'center';
        ctx.globalAlpha = 0.5;
        ctx.fillText('DEEP', w.x + w.w / 2, w.y + w.h / 2);
        ctx.globalAlpha = 1;
      }
    }

    // gaps
    for (const g of room.gaps || []) {
      ctx.fillStyle = '#0e0c0a';
      ctx.fillRect(g.x, g.y, g.w, g.h);
      ctx.strokeStyle = resolveColor(mask, 'wood');
      ctx.strokeRect(g.x, g.y, g.w, g.h);
      ctx.fillStyle = '#fff';
      ctx.globalAlpha = 0.25;
      ctx.font = '10px Georgia';
      ctx.textAlign = 'center';
      ctx.fillText(flags.tideStep ? 'DASH' : 'GAP', g.x + g.w / 2, g.y + g.h / 2 + 3);
      ctx.globalAlpha = 1;
    }

    // chasms / vine bridges
    for (const c of room.chasms || []) {
      ctx.fillStyle = '#0e0c0a';
      ctx.fillRect(c.x, c.y, c.w, c.h);
      if (state.vineGrown && c.vine) {
        ctx.strokeStyle = resolveColor(mask, 'plant');
        ctx.lineWidth = 4;
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.moveTo(c.x + 4, c.y + 6 + i * 6);
          ctx.bezierCurveTo(
            c.x + c.w * 0.35,
            c.y + i * 5,
            c.x + c.w * 0.65,
            c.y + c.h - i * 4,
            c.x + c.w - 4,
            c.y + 10 + i * 5
          );
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = '#fff';
        ctx.globalAlpha = 0.25;
        ctx.font = '10px Georgia';
        ctx.textAlign = 'center';
        ctx.fillText('CHASM', c.x + c.w / 2, c.y + c.h / 2 + 3);
        ctx.globalAlpha = 1;
      }
    }

    // plants
    for (const p of room.plants || []) {
      const withered = flags.plantsWithered;
      ctx.fillStyle = withered ? resolveColor(mask, 'plantDead') : resolveColor(mask, 'plant');
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (withered ? 0.55 : 1), 0, Math.PI * 2);
      ctx.fill();
      if (!withered) {
        ctx.fillStyle = resolveColor(mask, 'greenLight');
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.ellipse(
            p.x + Math.cos(a) * p.r * 0.45,
            p.y + Math.sin(a) * p.r * 0.45,
            5,
            10,
            a,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      }
    }

    // sprout bush
    if (state.sproutBush) {
      const b = state.sproutBush;
      const grow = Math.min(1, b.age / 0.35);
      ctx.fillStyle = resolveColor(mask, 'plant');
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * grow, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = resolveColor(mask, 'greenLight');
      ctx.globalAlpha = 0.7;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + state.time;
        ctx.beginPath();
        ctx.ellipse(b.x + Math.cos(a) * b.r * 0.4 * grow, b.y + Math.sin(a) * b.r * 0.4 * grow, 4, 8, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // walls with ivory wainscot / shadow
    for (const w of room.walls || []) {
      ctx.fillStyle = wall;
      ctx.fillRect(w.x, w.y, w.w, w.h);
      // wainscot band on vertical-ish walls
      if (w.h > w.w && w.h > 40) {
        ctx.fillStyle = wallShadow;
        ctx.globalAlpha = flags.darkWorld ? 0.35 : 0.55;
        ctx.fillRect(w.x, w.y + w.h * 0.55, w.w, w.h * 0.45);
        ctx.globalAlpha = 1;
        ctx.fillStyle = resolveColor(mask, 'frame');
        ctx.globalAlpha = 0.35;
        ctx.fillRect(w.x, w.y + w.h * 0.55 - 2, w.w, 2);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = wallShadow;
      ctx.fillRect(w.x, w.y + w.h - 4, w.w, 4);
      ctx.fillStyle = resolveColor(mask, 'ivory');
      ctx.globalAlpha = flags.darkWorld ? 0.12 : 0.45;
      ctx.fillRect(w.x, w.y, w.w, 3);
      ctx.globalAlpha = 1;
    }

    // lights (safe pools) — vanish with ivory
    if (!flags.darkWorld) {
      for (const L of room.lights || []) {
        const g = ctx.createRadialGradient(L.x, L.y, 0, L.x, L.y, L.r);
        g.addColorStop(0, 'rgba(255,244,210,0.32)');
        g.addColorStop(1, 'rgba(255,244,210,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(L.x, L.y, L.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // decor (after lights so objects sit in pools)
    for (const d of room.decor || []) {
      drawDecor(d, mask);
    }

    // hidden marks (lantern)
    if (flags.lantern) {
      for (const m of room.hiddenMarks || []) {
        const flicker = 0.6 + Math.sin(state.time * 8 + m.x) * 0.2;
        ctx.globalAlpha = flicker;
        ctx.strokeStyle = resolveColor(0, 'ivoryLight');
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(m.x, m.y, 8, 0, Math.PI * 2);
        ctx.stroke();
        drawColorIcon(ctx, m.x, m.y, 'ivory', resolveColor(0, 'ivory'));
        ctx.globalAlpha = 1;
      }
    }

    // covers / exhibits
    for (const c of room.covers || []) {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(c.x + 3, c.y + c.r * 0.7, c.r * 0.9, c.r * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = wood;
      ctx.fillRect(c.x - 12, c.y + 4, 24, 14);
      ctx.fillStyle = resolveColor(mask, 'woodLight');
      ctx.fillRect(c.x - 14, c.y + 2, 28, 5);
      if (c.kind === 'statue') {
        // ivory body with highlight
        ctx.fillStyle = resolveColor(mask, 'ivory');
        ctx.beginPath();
        ctx.moveTo(c.x, c.y - 22);
        ctx.lineTo(c.x + 10, c.y + 4);
        ctx.lineTo(c.x - 10, c.y + 4);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.arc(c.x, c.y - 18, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = resolveColor(mask, 'ivoryLight');
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.arc(c.x - 2, c.y - 20, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = resolveColor(mask, 'gold');
        ctx.beginPath();
        ctx.arc(c.x, c.y - 6, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = resolveColor(mask, 'frameDark');
        ctx.beginPath();
        ctx.arc(c.x, c.y - 6, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // paintings (slightly larger for store / play readability)
    for (const p of room.paintings || []) {
      const stolen = !!(state.stolenPaintings && state.stolenPaintings[p.id]) || isStolen(mask, p.color);
      drawPainting(p.x, p.y, p.color, mask, stolen, 1.2);
    }

    // wax seals
    for (const s of room.seals || []) {
      if (s.burned) {
        ctx.fillStyle = resolveColor(mask, 'wood');
        ctx.globalAlpha = 0.4;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = resolveColor(mask, 'wax');
        ctx.beginPath();
        ctx.arc(s.x, s.y, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = resolveColor(mask, 'redDark');
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 7, 0, Math.PI * 2);
        ctx.stroke();
        drawPatternCue(ctx, s.x, s.y, 'stripes', resolveColor(mask, 'redDark'));
      }
    }

    // prism (finale)
    if (room.prism && !state.hasPrism) {
      const pr = room.prism;
      const glow = 0.5 + Math.sin(state.time * 4) * 0.3;
      const g = ctx.createRadialGradient(pr.x, pr.y, 0, pr.x, pr.y, 40);
      g.addColorStop(0, `rgba(240,230,200,${0.45 * glow})`);
      g.addColorStop(1, 'rgba(240,230,200,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, 40, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = resolveColor(0, 'ivory');
      ctx.beginPath();
      ctx.moveTo(pr.x, pr.y - 16);
      ctx.lineTo(pr.x + 12, pr.y);
      ctx.lineTo(pr.x, pr.y + 16);
      ctx.lineTo(pr.x - 12, pr.y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = resolveColor(0, 'gold');
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // cart
    if (room.cart) {
      const c = room.cart;
      ctx.fillStyle = wood;
      ctx.fillRect(c.x - 18, c.y - 12, 36, 28);
      ctx.fillStyle = resolveColor(mask, 'woodLight');
      ctx.fillRect(c.x - 16, c.y - 20, 32, 10);
      ctx.fillStyle = resolveColor(mask, 'ink');
      ctx.beginPath();
      ctx.arc(c.x - 10, c.y + 16, 5, 0, Math.PI * 2);
      ctx.arc(c.x + 10, c.y + 16, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = resolveColor(mask, 'gold');
      ctx.font = '9px Georgia';
      ctx.textAlign = 'center';
      ctx.fillText('CART', c.x, c.y + 2);
    }

    // signs — high-contrast light plaque + dark text + border/rivet cue survives ivory theft
    for (const s of room.signs || []) {
      ctx.fillStyle = resolveColor(mask, 'wood');
      ctx.fillRect(s.x - 4, s.y - 2, 8, 18);
      ctx.font = 'bold 10px Georgia';
      ctx.textAlign = 'center';
      const tw = Math.max(72, Math.min(180, ctx.measureText(s.text).width + 18));
      const sx = s.x - tw / 2;
      const sy = s.y - 19;
      ctx.fillStyle = flags.darkWorld ? '#dcd4c4' : '#f2ebe0';
      roundRect(ctx, sx, sy, tw, 18, 3);
      ctx.fill();
      ctx.strokeStyle = flags.darkWorld ? '#7a7268' : resolveColor(mask, 'frameDark');
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // small diamond rivet cue on left/right edges
      ctx.fillStyle = '#1a1410';
      ctx.fillRect(sx + 3, sy + 8, 2, 2);
      ctx.fillRect(sx + tw - 5, sy + 8, 2, 2);
      ctx.fillText(s.text, s.x, s.y - 6);
    }

    // world-space interact prompt
    if (state.worldPrompt) {
      drawWorldPrompt(
        state.worldPrompt.x,
        state.worldPrompt.y,
        state.worldPrompt.text,
        state.time || 0
      );
    }
  }

  function drawGuard(g, mask, alert, alarmActive = false) {
    const range = visionRangeFor(mask);
    const flags = abilityFlags(mask);
    const R = 13 * SPRITE_SCALE;
    const alarmHot = alarmActive || alert > 0.55;

    // vision cone — amber normally; restrained crimson shift under alarm
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.facing);
    const grad = ctx.createRadialGradient(0, 0, 8, 0, 0, range);
    if (alarmHot) {
      grad.addColorStop(0, 'rgba(200,55,40,0.36)');
      grad.addColorStop(1, 'rgba(200,55,40,0)');
    } else {
      grad.addColorStop(0, 'rgba(230,180,70,0.32)');
      grad.addColorStop(1, 'rgba(230,180,70,0)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, range, -VISION_FOV / 2, VISION_FOV / 2);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = alarmHot ? 'rgba(220,70,45,0.6)' : 'rgba(255,210,100,0.55)';
    ctx.lineWidth = alarmActive ? 2.6 : 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, range, -VISION_FOV / 2, VISION_FOV / 2);
    ctx.closePath();
    ctx.stroke();

    if (!flags.redBlind) {
      ctx.fillStyle = 'rgba(180,40,30,0.14)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, range * 0.45, -VISION_FOV / 2, VISION_FOV / 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(g.x + 2, g.y + R * 0.85, R * 0.95, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // uniformed body — wider shoulders + peaked cap = guard silhouette vs hooded thief
    ctx.fillStyle = resolveColor(mask, 'guard');
    ctx.beginPath();
    ctx.ellipse(g.x, g.y + 2, R * 0.78, R * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();
    // squared shoulder bar (reads in mono as uniform, not cloak)
    ctx.fillStyle = resolveColor(mask, 'ink');
    ctx.globalAlpha = 0.45;
    ctx.fillRect(g.x - R * 0.95, g.y - 3, R * 1.9, 6);
    ctx.globalAlpha = 1;
    // head
    ctx.fillStyle = resolveColor(mask, 'wall');
    ctx.beginPath();
    ctx.arc(g.x, g.y - R * 0.35, R * 0.4, 0, Math.PI * 2);
    ctx.fill();
    // peaked cap (tall block silhouette distinct from player hood)
    ctx.fillStyle = resolveColor(mask, 'ink');
    ctx.beginPath();
    ctx.ellipse(g.x, g.y - R * 0.72, R * 0.58, R * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(g.x - R * 0.38, g.y - R * 1.12, R * 0.76, R * 0.48);
    // brass button row
    ctx.fillStyle = resolveColor(mask, 'gold');
    ctx.beginPath();
    ctx.arc(g.x, g.y + 2, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(g.x, g.y + 8, 2.2, 0, Math.PI * 2);
    ctx.fill();

    if (alert > 0.15) {
      ctx.fillStyle = alert > 0.7 ? '#c23a2b' : '#d4a84a';
      ctx.font = 'bold 18px Georgia';
      ctx.textAlign = 'center';
      ctx.fillText(alert > 0.7 ? '!' : '?', g.x, g.y - R - 10);
    }
  }

  function drawPlayer(p, mask, state) {
    const flags = abilityFlags(mask);
    const R = PLAYER_RADIUS * SPRITE_SCALE;

    // Personal foot light — lifts flat floor around the thief
    if (!flags.darkWorld) {
      const lg = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, 52);
      lg.addColorStop(0, 'rgba(255,236,200,0.16)');
      lg.addColorStop(1, 'rgba(255,236,200,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 52, 0, Math.PI * 2);
      ctx.fill();
    }

    // lantern aura
    if (flags.lantern) {
      const flicker = 0.85 + Math.sin(state.time * 10) * 0.15;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 90);
      g.addColorStop(0, `rgba(255,240,200,${0.35 * flicker})`);
      g.addColorStop(1, 'rgba(255,240,200,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 90, 0, Math.PI * 2);
      ctx.fill();
    }

    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(p.x + 2, p.y + R * 0.85, R * 0.9, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // thief cloak body — tapered hood silhouette (vs guard's squared uniform)
    ctx.fillStyle = resolveColor(mask, 'player');
    ctx.beginPath();
    ctx.moveTo(p.x - R * 0.85, p.y + R * 0.85);
    ctx.quadraticCurveTo(p.x - R * 1.05, p.y, p.x - R * 0.55, p.y - R * 0.35);
    ctx.quadraticCurveTo(p.x, p.y - R * 0.15, p.x + R * 0.55, p.y - R * 0.35);
    ctx.quadraticCurveTo(p.x + R * 1.05, p.y, p.x + R * 0.85, p.y + R * 0.85);
    ctx.closePath();
    ctx.fill();

    // scarf / palette that gains stolen colors — long trailing shape cue in mono
    const stolen = COLORS.filter((c) => isStolen(mask, c));
    if (stolen.length === 0) {
      ctx.strokeStyle = resolveColor(mask, 'ivoryDark');
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(p.x - 4, p.y - 2);
      ctx.quadraticCurveTo(p.x + 12, p.y + 6, p.x + 8, p.y + 18);
      ctx.stroke();
    } else {
      for (let i = 0; i < stolen.length; i++) {
        const c = stolen[i];
        ctx.strokeStyle = resolveColor(0, c);
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        const ox = (i - (stolen.length - 1) / 2) * 3;
        ctx.moveTo(p.x - 2 + ox, p.y - 4);
        ctx.quadraticCurveTo(p.x + 12 + ox, p.y + 2, p.x + 8 + ox * 0.5, p.y + 18);
        ctx.stroke();
      }
    }

    // head / pointed hood (distinct from guard peaked cap)
    ctx.fillStyle = resolveColor(mask, 'ivory');
    ctx.beginPath();
    ctx.arc(p.x - 1, p.y - R * 0.32, R * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = resolveColor(mask, 'player');
    ctx.beginPath();
    ctx.moveTo(p.x - R * 0.55, p.y - R * 0.4);
    ctx.lineTo(p.x - 1, p.y - R * 1.15);
    ctx.lineTo(p.x + R * 0.5, p.y - R * 0.4);
    ctx.closePath();
    ctx.fill();

    // palette knife — long blade silhouette always readable
    ctx.strokeStyle = resolveColor(mask, 'gold');
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p.x + R * 0.35, p.y - 2);
    ctx.lineTo(p.x + R * 1.25, p.y - R * 0.65);
    ctx.stroke();
    ctx.fillStyle = resolveColor(mask, 'ivory');
    ctx.beginPath();
    ctx.moveTo(p.x + R * 1.1, p.y - R * 0.8);
    ctx.lineTo(p.x + R * 1.45, p.y - R * 0.4);
    ctx.lineTo(p.x + R * 1.0, p.y - R * 0.28);
    ctx.closePath();
    ctx.fill();

    // stolen color orbs
    let i = 0;
    for (const c of COLORS) {
      if (!isStolen(mask, c)) continue;
      const a = state.time * 2 + i * (Math.PI / 2);
      const ox = p.x + Math.cos(a) * (R + 8);
      const oy = p.y + Math.sin(a) * (R + 8);
      drawColorIcon(ctx, ox, oy, c, resolveColor(0, c));
      i += 1;
    }

    if (state.hasPrism) {
      ctx.fillStyle = resolveColor(0, 'ivory');
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - R - 8);
      ctx.lineTo(p.x + 6, p.y - R + 2);
      ctx.lineTo(p.x - 6, p.y - R + 2);
      ctx.closePath();
      ctx.fill();
    }
  }

  /**
   * Detection eye — clear icon that fills / reddens with meter.
   */
  function drawDetectionEye(eyeX, eyeY, detection, mask) {
    const fill = Math.min(1, Math.max(0, detection));
    const badge = 30;
    ctx.fillStyle = 'rgba(20,14,10,0.82)';
    ctx.beginPath();
    ctx.arc(eyeX, eyeY, badge, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = fill > 0.5 ? '#c23a2b' : resolveColor(mask, 'gold');
    ctx.lineWidth = 2;
    ctx.stroke();

    // sclera (eye shape)
    ctx.fillStyle = '#f0e6d0';
    ctx.beginPath();
    ctx.ellipse(eyeX, eyeY, 18, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    // iris fills with red as detection rises
    const irisR = 5.5 + fill * 6;
    const irisCol =
      fill < 0.01
        ? resolveColor(mask, 'ink')
        : fill < 0.5
          ? `rgb(${Math.floor(40 + fill * 280)},${Math.floor(40 - fill * 20)},${Math.floor(30 - fill * 20)})`
          : '#c23a2b';
    ctx.fillStyle = irisCol;
    ctx.beginPath();
    ctx.arc(eyeX, eyeY, irisR, 0, Math.PI * 2);
    ctx.fill();

    // pupil
    ctx.fillStyle = fill > 0.7 ? '#1a0808' : '#0a0806';
    ctx.beginPath();
    ctx.arc(eyeX, eyeY, 2.8 + fill * 2.2, 0, Math.PI * 2);
    ctx.fill();

    // eyelid / outline
    ctx.strokeStyle = fill > 0.5 ? '#c23a2b' : resolveColor(mask, 'gold');
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(eyeX, eyeY, 18, 11, 0, 0, Math.PI * 2);
    ctx.stroke();

    // meter ring
    if (fill > 0.01) {
      ctx.strokeStyle = '#c23a2b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, badge, -Math.PI / 2, -Math.PI / 2 + fill * Math.PI * 2);
      ctx.stroke();
    }
  }

  /**
   * @param {object} args
   */
  function drawHUD(args) {
    const { mask, room, detection, objective, paused, muted, timeSec, prompt, cleanShot } = args;
    const pad = 14;

    // swatches
    COLORS.forEach((c, i) => {
      const x = pad + i * 46;
      const y = pad;
      const stolen = isStolen(mask, c);
      ctx.fillStyle = 'rgba(20,14,10,0.7)';
      roundRect(ctx, x - 4, y - 4, 40, 40, 6);
      ctx.fill();
      ctx.fillStyle = stolen ? resolveColor(mask, c) : resolveColor(0, c);
      roundRect(ctx, x, y, 32, 32, 4);
      ctx.fill();
      if (stolen) {
        ctx.strokeStyle = resolveColor(0, c);
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      drawColorIcon(ctx, x + 16, y + 16, c, stolen ? resolveColor(0, c) : '#1a1410');
      if (stolen) {
        ctx.fillStyle = '#fff';
        ctx.font = '8px Georgia';
        ctx.textAlign = 'center';
        ctx.fillText(COLOR_META[c].ability.slice(0, 5), x + 16, y + 44);
      }
    });

    // room name (always high contrast even in mono)
    ctx.fillStyle = 'rgba(20,14,10,0.72)';
    roundRect(ctx, viewW / 2 - 96, pad - 2, 192, 28, 6);
    ctx.fill();
    ctx.fillStyle = '#f0e6d0';
    ctx.font = '14px Georgia';
    ctx.textAlign = 'center';
    ctx.fillText(room.name, viewW / 2, pad + 17);

    drawDetectionEye(viewW - 52, pad + 22, detection, mask);

    // objective (always high contrast even in mono)
    ctx.fillStyle = 'rgba(20,14,10,0.75)';
    roundRect(ctx, pad, viewH - 52, Math.min(540, viewW - pad * 2 - 64), 38, 6);
    ctx.fill();
    ctx.fillStyle = '#f0e6d0';
    ctx.font = '13px Georgia';
    ctx.textAlign = 'left';
    ctx.fillText(objective || room.objective || '', pad + 12, viewH - 28);

    // bottom prompt (backup when no world prompt)
    if (prompt && !args.hasWorldPrompt) {
      ctx.fillStyle = 'rgba(20,14,10,0.75)';
      const tw = ctx.measureText(prompt).width + 20;
      roundRect(ctx, viewW / 2 - tw / 2, viewH - 90, tw, 26, 6);
      ctx.fill();
      ctx.fillStyle = resolveColor(0, 'gold');
      ctx.font = '13px Georgia';
      ctx.textAlign = 'center';
      ctx.fillText(prompt, viewW / 2, viewH - 72);
    }

    // time
    ctx.fillStyle = 'rgba(240,230,208,0.85)';
    ctx.font = '12px Georgia';
    ctx.textAlign = 'right';
    const m = Math.floor(timeSec / 60);
    const s = Math.floor(timeSec % 60)
      .toString()
      .padStart(2, '0');
    ctx.fillText(`${m}:${s}`, viewW - pad, viewH - 18);

    // Ability unlock / beat toast
    const toast = args.abilityToast;
    if (toast && toast.t > 0 && !cleanShot) {
      const a = toast.t > 2.0 ? (2.4 - toast.t) / 0.4 : toast.t < 0.4 ? toast.t / 0.4 : 1;
      ctx.globalAlpha = Math.max(0, Math.min(1, a));
      ctx.font = 'bold 16px Georgia';
      ctx.textAlign = 'center';
      const tw = ctx.measureText(toast.text).width + 36;
      ctx.fillStyle = 'rgba(20,14,10,0.88)';
      roundRect(ctx, viewW / 2 - tw / 2, 58, tw, 34, 8);
      ctx.fill();
      ctx.strokeStyle = '#d4a84a';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#f0e6d0';
      ctx.fillText(toast.text, viewW / 2, 80);
      ctx.globalAlpha = 1;
    }

    if (muted) {
      ctx.fillStyle = '#c23a2b';
      ctx.font = '12px Georgia';
      ctx.textAlign = 'left';
      ctx.fillText('MUTED', pad, viewH - 60);
    }

    // Screenshot mode: never show Paused dim/overlay
    if (paused && !cleanShot) {
      ctx.fillStyle = 'rgba(10,8,6,0.55)';
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.fillStyle = resolveColor(0, 'ivory');
      ctx.font = '36px Georgia';
      ctx.textAlign = 'center';
      ctx.fillText('Paused', viewW / 2, viewH / 2 - 10);
      ctx.font = '14px Georgia';
      ctx.fillText('[P] resume · [R] restart room · [H] credits · [M] mute', viewW / 2, viewH / 2 + 24);
    }
  }

  function drawCaption(cap, yOverride) {
    if (!cap || !cap.text) return;
    const padX = 22;
    ctx.font = '15px Georgia';
    ctx.textAlign = 'center';
    const tw = Math.min(viewW - 48, ctx.measureText(cap.text).width + padX * 2);
    const x = viewW / 2 - tw / 2;
    const y = yOverride ?? viewH - 96;
    ctx.fillStyle = 'rgba(12,9,7,0.82)';
    roundRect(ctx, x, y, tw, 36, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(212,168,74,0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#f0e6d0';
    ctx.fillText(cap.text, viewW / 2, y + 24);
  }

  function drawCredits(curatorVoice) {
    ctx.fillStyle = 'rgba(10,8,6,0.82)';
    ctx.fillRect(0, 0, viewW, viewH);
    const panelW = Math.min(640, viewW - 48);
    const panelH = Math.min(520, viewH - 48);
    const px = (viewW - panelW) / 2;
    const py = (viewH - panelH) / 2;
    ctx.fillStyle = 'rgba(26,20,16,0.96)';
    roundRect(ctx, px, py, panelW, panelH, 12);
    ctx.fill();
    ctx.strokeStyle = '#d4a84a';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#f0e6d0';
    ctx.font = 'bold 28px Georgia';
    ctx.fillText('Bleedframe', viewW / 2, py + 42);
    ctx.fillStyle = '#d4a84a';
    ctx.font = '14px Georgia';
    ctx.fillText('Made for Chroma Awards Season 2', viewW / 2, py + 66);

    ctx.fillStyle = '#c8b89a';
    ctx.font = 'italic 15px Georgia';
    ctx.fillText('Steal a color. The world forgets it.', viewW / 2, py + 96);

    const left = px + 36;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#d4a84a';
    ctx.font = 'bold 14px Georgia';
    ctx.fillText('Controls', left, py + 130);
    ctx.fillStyle = '#e8dcc8';
    ctx.font = '14px Georgia';
    const controls = [
      'WASD / Arrows — move',
      'E — cut / interact / cart / prism',
      'F — ability (burn wax / sprout vine or cover)',
      'Shift — tide dash (after stealing blue)',
      'P pause · M mute · H credits · R restart',
      'Enter — start / continue',
    ];
    controls.forEach((line, i) => {
      ctx.fillText(line, left, py + 152 + i * 20);
    });

    ctx.fillStyle = '#d4a84a';
    ctx.font = 'bold 14px Georgia';
    ctx.fillText('AI tools (honest)', left, py + 292);
    ctx.fillStyle = '#e8dcc8';
    ctx.font = '14px Georgia';
    const ai = [
      'Muse + Cursor — design, code, and art direction',
      'WebAudio synth — adaptive four-layer score (no sample library)',
      curatorVoice
        ? 'ElevenLabs — curator voice (files present in this build)'
        : 'ElevenLabs — optional curator voice (no files in this build)',
      'Originally made for OpenGame Game Jam #1.',
    ];
    ai.forEach((line, i) => {
      ctx.fillText(line, left, py + 314 + i * 20);
    });

    ctx.textAlign = 'center';
    ctx.fillStyle = '#c8b89a';
    ctx.font = '14px Georgia';
    ctx.fillText('[H] close', viewW / 2, py + panelH - 22);
  }

  function drawTitle(hasSave) {
    // deep gallery hall — high-contrast brand
    const g = ctx.createLinearGradient(0, 0, 0, viewH);
    g.addColorStop(0, '#1a1410');
    g.addColorStop(0.45, '#2a2018');
    g.addColorStop(1, '#0e0b08');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, viewW, viewH);

    // ivory wall plane
    const wallY = viewH * 0.28;
    const wallH = viewH * 0.38;
    ctx.fillStyle = '#f2ebe0';
    ctx.fillRect(0, wallY, viewW, wallH);
    // soft shadow band / wainscot
    ctx.fillStyle = 'rgba(74,50,32,0.2)';
    ctx.fillRect(0, wallY, viewW, 32);
    ctx.fillStyle = '#d4c4a8';
    ctx.fillRect(0, wallY + wallH - 28, viewW, 28);
    ctx.fillStyle = '#4a3220';
    ctx.fillRect(0, wallY + wallH, viewW, 18);
    ctx.fillStyle = '#3d2a1c';
    ctx.fillRect(0, wallY + wallH + 18, viewW, viewH);

    // brand: ivory/gold on deep top band
    ctx.fillStyle = '#f0e6d0';
    ctx.font = `bold ${Math.min(84, viewW * 0.055)}px Georgia`;
    ctx.textAlign = 'center';
    ctx.fillText('Bleedframe', viewW / 2, viewH * 0.14);
    ctx.fillStyle = '#d4a84a';
    ctx.font = `${Math.min(22, viewW * 0.016)}px Georgia`;
    ctx.fillText('Steal a color. The world forgets it.', viewW / 2, viewH * 0.2);

    // four enlarged paintings including ivory
    const py = wallY + wallH * 0.48;
    const paintScale = Math.min(2.1, viewW / 700);
    const slots = [0.18, 0.39, 0.61, 0.82];
    const colors = /** @type {const} */ (['red', 'blue', 'green', 'ivory']);
    for (let i = 0; i < 4; i++) {
      drawPainting(viewW * slots[i], py, colors[i], 0, false, paintScale);
    }

    ctx.fillStyle = '#e8dcc8';
    ctx.font = '15px Georgia';
    const controls = [
      'WASD / Arrows — move',
      'E — cut / interact    F — ability    Shift — tide dash',
      'P pause · M mute · H credits · R restart room',
    ];
    controls.forEach((line, i) => {
      ctx.fillText(line, viewW / 2, viewH * 0.74 + i * 22);
    });

    // prominent Start CTA
    const cta = hasSave ? '[Enter] Continue' : '[Enter] Start';
    ctx.font = 'bold 24px Georgia';
    const ctw = ctx.measureText(cta).width + 48;
    const cty = viewH * 0.88;
    ctx.fillStyle = '#d4a84a';
    roundRect(ctx, viewW / 2 - ctw / 2, cty - 22, ctw, 44, 10);
    ctx.fill();
    ctx.fillStyle = '#1a1410';
    ctx.textAlign = 'center';
    ctx.fillText(cta, viewW / 2, cty + 6);
    ctx.fillStyle = '#c8b89a';
    ctx.font = '14px Georgia';
    ctx.fillText(hasSave ? '[R] Reset save & Start    [H] Credits' : '[H] Credits', viewW / 2, cty + 36);
  }

  function drawWin(stats) {
    ctx.fillStyle = 'rgba(10,8,6,0.72)';
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.fillStyle = '#f0e6d0';
    ctx.font = 'bold 48px Georgia';
    ctx.textAlign = 'center';
    ctx.fillText('Color Escaped', viewW / 2, viewH * 0.28);
    ctx.fillStyle = '#d4a84a';
    ctx.font = `${Math.min(20, viewW * 0.018)}px Georgia`;
    ctx.fillText('You carry the last color out. The gallery is a sketch now.', viewW / 2, viewH * 0.36);
    ctx.fillStyle = '#c8b89a';
    ctx.font = '16px Georgia';
    ctx.fillText('What remains is the frame — and the hue you refused to leave behind.', viewW / 2, viewH * 0.41);
    ctx.fillStyle = '#f0e6d0';
    ctx.font = '18px Georgia';
    ctx.fillText(`Time ${fmtTime(stats.timeSec)} · Colors ${stats.colors}/4 · Caught ${stats.caught}`, viewW / 2, viewH * 0.5);
    ctx.fillStyle = '#d4a84a';
    ctx.font = '28px Georgia';
    ctx.fillText(stats.rating, viewW / 2, viewH * 0.58);
    ctx.fillStyle = '#f0e6d0';
    ctx.font = '16px Georgia';
    ctx.fillText('[R] Play again    [H] Credits', viewW / 2, viewH * 0.68);
  }

  function drawCaughtFlash(line) {
    ctx.fillStyle = 'rgba(70,18,14,0.55)';
    ctx.fillRect(0, 0, viewW, viewH);
    const band = Math.max(22, Math.min(viewW, viewH) * 0.05);
    ctx.fillStyle = 'rgba(180,40,30,0.35)';
    ctx.fillRect(0, 0, viewW, band);
    ctx.fillRect(0, viewH - band, viewW, band);
    ctx.fillStyle = '#f0e6d0';
    ctx.font = 'bold 24px Georgia';
    ctx.textAlign = 'center';
    ctx.fillText(line || '“You lost the hue!”', viewW / 2, viewH * 0.45);
  }

  function vignette(mask) {
    const flags = abilityFlags(mask);
    const dark = flags.darkWorld ? 0.55 : 0.28;
    const g = ctx.createRadialGradient(
      viewW / 2,
      viewH / 2,
      Math.min(viewW, viewH) * 0.3,
      viewW / 2,
      viewH / 2,
      Math.max(viewW, viewH) * 0.78
    );
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(10,8,6,${dark})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  /** Restrained alarm edge pulse — no harsh strobe; reads instantly with objective banner. */
  function alarmEdgePulse(timeSec) {
    const breath = 0.5 + 0.5 * Math.sin((timeSec || 0) * 2.4);
    const a = 0.12 + breath * 0.1;
    const band = Math.max(18, Math.min(viewW, viewH) * 0.04);
    ctx.fillStyle = `rgba(180,40,30,${a})`;
    ctx.fillRect(0, 0, viewW, band);
    ctx.fillRect(0, viewH - band, viewW, band);
    ctx.fillRect(0, 0, band, viewH);
    ctx.fillRect(viewW - band, 0, band, viewH);
  }

  /**
   * Full frame.
   */
  function render(frame) {
    const {
      mode,
      room,
      mask,
      player,
      guards,
      particles,
      state,
      hud,
      win,
      caughtFlash,
      hasSave,
    } = frame;

    tickFx(frame.dt || 0);

    let sox = 0;
    let soy = 0;
    if (shake > 0) {
      sox = (Math.random() - 0.5) * shake * 14;
      soy = (Math.random() - 0.5) * shake * 14;
    }

    ctx.save();
    ctx.clearRect(0, 0, viewW, viewH);

    if (mode === 'title') {
      drawTitle(hasSave);
      if (hud?.caption) drawCaption(hud.caption, viewH * 0.22);
      if (hud?.helpOpen && !hud.cleanShot) drawCredits(!!hud.curatorVoice);
      ctx.restore();
      return;
    }

    drawBackdrop(mask);

    const roomW = room.w * TILE;
    const roomH = room.h * TILE;
    const fit = worldFit(roomW, roomH);

    ctx.save();
    ctx.translate(fit.ox + sox, fit.oy + soy);
    ctx.scale(fit.scale, fit.scale);
    if (pulse > 0) {
      const s = 1 + pulse * 0.075;
      ctx.translate(player.x, player.y);
      ctx.scale(s, s);
      ctx.translate(-player.x, -player.y);
    }

    drawRoom(room, mask, state);

    const alarmOn = !!(state.alarmActive || hud.alarmActive);
    for (const g of guards) drawGuard(g, mask, g.alert || 0, alarmOn);
    drawPlayer(player, mask, state);
    particles.draw(ctx);

    if (stealProgress > 0 && stealColor && state.stealFrom) {
      const t = Math.min(1, stealProgress);
      const from = state.stealFrom;
      const px = from.x + (player.x - from.x) * t;
      const py = from.y + (player.y - from.y) * t;
      ctx.fillStyle = resolveColor(0, stealColor);
      ctx.globalAlpha = 1 - t;
      ctx.beginPath();
      ctx.arc(px, py, 10 * (1 - t * 0.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    ctx.restore();

    vignette(mask);
    if (alarmOn) alarmEdgePulse(state.time ?? hud.timeSec ?? 0);

    // Rising detection edge warning (before catch)
    const det = hud.detection || 0;
    if (det > 0.35 && !alarmOn) {
      const a = (det - 0.35) * 0.35;
      const band = Math.max(14, Math.min(viewW, viewH) * 0.028);
      ctx.fillStyle = `rgba(160,30,24,${a})`;
      ctx.fillRect(0, 0, viewW, band);
      ctx.fillRect(0, viewH - band, viewW, band);
      ctx.fillRect(0, 0, band, viewH);
      ctx.fillRect(viewW - band, 0, band, viewH);
    }

    // Steal color wash — one-frame-readable confirmation
    if (stealFlashT > 0 && stealFlashColor) {
      const a = Math.min(1, stealFlashT / 0.45) * 0.22;
      const col = resolveColor(0, stealFlashColor);
      // parse hex-ish roughly via canvas — use known palette roles
      ctx.fillStyle = col;
      ctx.globalAlpha = a;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.globalAlpha = 1;
    }

    drawHUD({ ...hud, hasWorldPrompt: !!state.worldPrompt });

    if (caughtFlash) drawCaughtFlash(caughtFlash);
    if (mode === 'win') drawWin(win);
    if (hud?.caption) drawCaption(hud.caption);
    if (hud?.helpOpen && !hud.cleanShot) drawCredits(!!hud.curatorVoice);

    ctx.restore();
  }

  return {
    resize,
    render,
    setShake,
    setPulse,
    setStealFlash,
    beginStealAnim,
    get size() {
      return { w: viewW, h: viewH, dpr };
    },
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60)
    .toString()
    .padStart(2, '0');
  return `${m}:${s}`;
}
