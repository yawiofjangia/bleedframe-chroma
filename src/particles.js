/**
 * Lightweight particle pool for steal bursts, dust, splash, confetti, etc.
 */
export function createParticles() {
  /** @type {object[]} */
  const list = [];

  /**
   * @param {object} p
   */
  function spawn(p) {
    list.push({
      x: p.x,
      y: p.y,
      vx: p.vx ?? 0,
      vy: p.vy ?? 0,
      life: p.life ?? 0.6,
      maxLife: p.life ?? 0.6,
      size: p.size ?? 3,
      color: p.color ?? '#fff',
      shape: p.shape ?? 'circle',
      gravity: p.gravity ?? 0,
      drag: p.drag ?? 0.98,
    });
  }

  function burst(x, y, color, n = 24, speed = 120) {
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n + Math.random() * 0.2;
      const s = speed * (0.4 + Math.random() * 0.8);
      spawn({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0.5 + Math.random() * 0.7,
        size: 2 + Math.random() * 4,
        color,
        shape: Math.random() > 0.5 ? 'stroke' : 'circle',
      });
    }
  }

  function dust(x, y) {
    spawn({
      x: x + (Math.random() - 0.5) * 10,
      y: y + 8,
      vx: (Math.random() - 0.5) * 20,
      vy: -10 - Math.random() * 20,
      life: 0.3,
      size: 2,
      color: '#8a7050',
    });
  }

  function splash(x, y, color = '#5a8aba') {
    for (let i = 0; i < 12; i++) {
      spawn({
        x,
        y,
        vx: (Math.random() - 0.5) * 140,
        vy: -40 - Math.random() * 80,
        life: 0.45,
        size: 2 + Math.random() * 3,
        color,
        gravity: 220,
      });
    }
  }

  function melt(x, y, color) {
    for (let i = 0; i < 10; i++) {
      spawn({
        x: x + (Math.random() - 0.5) * 8,
        y: y + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 30,
        vy: 20 + Math.random() * 40,
        life: 0.6,
        size: 3,
        color,
        gravity: 40,
      });
    }
  }

  function vineGrow(x, y, color = '#3a7a48') {
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.2;
      spawn({
        x,
        y,
        vx: Math.cos(a) * (20 + Math.random() * 40),
        vy: Math.sin(a) * (40 + Math.random() * 60),
        life: 0.7,
        size: 3,
        color,
        shape: 'leaf',
      });
    }
  }

  function confetti(cx, cy) {
    const colors = ['#c23a2b', '#2a4f9a', '#2f6b45', '#f0e6d0', '#d4a84a'];
    for (let i = 0; i < 60; i++) {
      spawn({
        x: cx + (Math.random() - 0.5) * 80,
        y: cy - 40,
        vx: (Math.random() - 0.5) * 200,
        vy: -80 - Math.random() * 160,
        life: 1.2 + Math.random(),
        size: 3 + Math.random() * 4,
        color: colors[i % colors.length],
        gravity: 180,
        shape: 'stroke',
      });
    }
  }

  /** Dash ghost / afterimage — short-lived translucent body. */
  function afterimage(x, y, color = '#3a4a6a') {
    spawn({
      x,
      y,
      vx: 0,
      vy: 0,
      life: 0.22,
      size: 11,
      color,
      shape: 'ghost',
      drag: 1,
    });
  }

  /** Sharp steal sparks + slash streaks toward the player. */
  function slashBurst(x, y, tx, ty, color, n = 14) {
    const ang = Math.atan2(ty - y, tx - x);
    for (let i = 0; i < n; i++) {
      const a = ang + (Math.random() - 0.5) * 1.1;
      const s = 90 + Math.random() * 180;
      spawn({
        x: x + (Math.random() - 0.5) * 8,
        y: y + (Math.random() - 0.5) * 8,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0.25 + Math.random() * 0.35,
        size: 2 + Math.random() * 5,
        color,
        shape: Math.random() > 0.4 ? 'stroke' : 'circle',
        drag: 0.92,
      });
    }
  }

  /**
   * @param {number} dt
   */
  function update(dt) {
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life -= dt;
      if (p.life <= 0) {
        list.splice(i, 1);
        continue;
      }
      p.vx *= p.drag;
      p.vy *= p.drag;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   */
  function draw(ctx) {
    for (const p of list) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.color;
      if (p.shape === 'stroke') {
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x - p.size, p.y);
        ctx.lineTo(p.x + p.size, p.y + p.size * 0.5);
        ctx.stroke();
      } else if (p.shape === 'leaf') {
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size * 0.6, p.size, 0.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'ghost') {
        ctx.globalAlpha = a * 0.35;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size * 0.7, p.size, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  return { spawn, burst, dust, splash, melt, vineGrow, confetti, afterimage, slashBurst, update, draw, list };
}
