import {
  DASH_COOLDOWN,
  DASH_DURATION,
  DASH_SPEED,
  HITSTOP_CAUGHT,
  HITSTOP_STEAL,
  PLAYER_ACCEL,
  PLAYER_FRICTION,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  TILE,
  WET_PAINT_SLOW,
  WET_TRAIL_DURATION,
} from './constants.js';
import {
  abilityFlags,
  isStolen,
  maskFromStateParam,
  resolveColor,
  stealColor,
  stolenCount,
} from './palette.js';
import {
  computeRating,
  dist,
  guardCanSee,
  tickDetection,
  visionRangeFor,
} from './detection.js';
import {
  blockedByHazards,
  createRooms,
  hitsWall,
  onRedZone,
  pointInRect,
  r3ObjectiveFor,
  roomPixelSize,
  wetPaintAt,
} from './rooms.js';
import { createAudio } from './audio.js';
import { CAPTION_DURATION, captionIdFor, curatorLine } from './curator.js';
import { createInput } from './input.js';
import { createParticles } from './particles.js';
import { createRenderer } from './render.js';
import { clearSave, hasSave, loadSave, writeSave } from './save.js';

const CAUGHT_LINES = [
  '“You lost the hue!”',
  '“Nice try, blank canvas.”',
  '“The gallery remembers.”',
  '“Wet paint, wet feet.”',
];

/**
 * @param {HTMLCanvasElement} canvas
 */
export function createGame(canvas) {
  const rooms = createRooms();
  const input = createInput();
  const audio = createAudio();
  const particles = createParticles();
  const renderer = createRenderer(canvas);

  const params = new URLSearchParams(location.search);
  const screenshotMode = params.get('state');
  const autotest = params.get('autotest') === '1';
  const qaMode = params.get('qa') === '1';

  /** @type {'title'|'play'|'win'} */
  let mode = screenshotMode ? 'play' : 'title';
  let paused = false;
  /** Freeze sim for clean store hero shots (?state=) — no pause overlay. */
  let frozen = !!screenshotMode;
  let paletteMask = screenshotMode ? maskFromStateParam(screenshotMode) : 0;
  let roomId = 'r1';
  let room = deepCloneRoom(rooms[roomId]);

  const player = {
    x: room.spawn.x,
    y: room.spawn.y,
    facing: 0,
    vx: 0,
    vy: 0,
    dashT: 0,
    dashCd: 0,
    dashDx: 0,
    dashDy: 0,
  };

  /** @type {object[]} */
  let guards = [];
  let detection = 0;
  let timeSec = 0;
  let caught = 0;
  let vineGrown = false;
  /** @type {{x:number,y:number,r:number,age:number}|null} */
  let sproutBush = null;
  let hasPrism = false;
  let alarmActive = false;
  /** @type {Record<string, boolean>} */
  let stolenPaintings = {};
  let footstepAcc = 0;
  let wetTrailT = 0;
  let wetTrailColor = 'red';
  let wetPrintAcc = 0;
  /** @type {{x:number,y:number,color:string,age:number}[]} */
  let wetPrints = [];
  let caughtFlash = /** @type {string|null} */ (null);
  let caughtFlashT = 0;
  let prompt = '';
  /** @type {{x:number,y:number,text:string}|null} */
  let worldPrompt = null;
  /** @type {{x:number,y:number}|null} */
  let stealFrom = null;
  let winStats = { timeSec: 0, colors: 0, caught: 0, rating: '' };
  let lastSaveAt = 0;
  let objectiveOverride = '';
  /** @type {{text:string,t:number}|null} */
  let abilityToast = null;
  let hitstopT = 0;
  let dashGhostAcc = 0;
  let helpOpen = false;
  let titleCueDone = false;
  /** @type {{id:string,text:string,t:number}|null} */
  let caption = null;

  function showCaption(id) {
    const text = curatorLine(id);
    if (!text) return;
    caption = { id, text, t: CAPTION_DURATION[id] ?? 3.2 };
    audio.curator(id);
  }

  function tickCaption(dt) {
    if (!caption) return;
    caption.t -= dt;
    if (caption.t <= 0) caption = null;
  }

  function syncScore(extra = {}) {
    audio.setScore(paletteMask, {
      alarm: extra.alarm ?? alarmActive,
      win: extra.win ?? mode === 'win',
    });
  }

  function syncR3Objective() {
    if (roomId !== 'r3') return;
    objectiveOverride = r3ObjectiveFor(paletteMask, vineGrown);
  }

  function resetGuards() {
    guards = (room.guards || []).map((g) => ({
      ...g,
      x: g.waypoints[0].x,
      y: g.waypoints[0].y,
      facing: 0,
      wp: 0,
      alert: 0,
      speed: alarmActive && g.alarmSpeed ? g.alarmSpeed : g.speed || 70,
      active: !g.alarmOnly || alarmActive,
    }));
  }

  function deepCloneRoom(src) {
    return JSON.parse(JSON.stringify(src));
  }

  function enterRoom(id, x, y) {
    roomId = id;
    room = deepCloneRoom(rooms[id]);
    // restore burned seals / vine from run state if same session progress
    if (room.seals) {
      for (const s of room.seals) {
        if (runFlags.burnedSeals.has(s.id)) s.burned = true;
      }
    }
    player.x = x ?? room.spawn.x;
    player.y = y ?? room.spawn.y;
    vineGrown = runFlags.vineGrown && roomId === 'r3';
    alarmActive = roomId === 'r4' && hasPrism;
    detection = 0;
    sproutBush = null;
    wetTrailT = 0;
    wetPrints = [];
    resetGuards();
    if (roomId === 'r3') {
      syncR3Objective();
    } else if (alarmActive) {
      objectiveOverride =
        'ALARM! Burn seal [F], dash gap [Shift], sprout cover [F], reach cart!';
    } else {
      objectiveOverride = '';
    }
    persist();
  }

  const runFlags = {
    burnedSeals: /** @type {Set<string>} */ (new Set()),
    vineGrown: false,
  };

  function startNew(fromSave = false) {
    audio.start();
    if (fromSave) {
      const s = loadSave();
      if (s) {
        paletteMask = s.paletteMask || 0;
        timeSec = s.timeSec || 0;
        caught = s.caught || 0;
        hasPrism = !!s.hasPrism;
        runFlags.burnedSeals = new Set(s.burnedSeals || []);
        runFlags.vineGrown = !!s.vineGrown;
        // mark paintings stolen based on mask
        for (const rid of Object.keys(rooms)) {
          for (const p of rooms[rid].paintings || []) {
            if (isStolen(paletteMask, p.color)) stolenPaintings[p.id] = true;
          }
        }
        const targetRoom = s.roomId && rooms[s.roomId] ? s.roomId : 'r1';
        enterRoom(targetRoom, s.x, s.y);
        mode = 'play';
        paused = false;
        helpOpen = false;
        syncScore();
        return;
      }
    }
    paletteMask = 0;
    timeSec = 0;
    caught = 0;
    hasPrism = false;
    stolenPaintings = {};
    runFlags.burnedSeals.clear();
    runFlags.vineGrown = false;
    vineGrown = false;
    enterRoom('r1');
    mode = 'play';
    paused = false;
    helpOpen = false;
    syncScore({ alarm: false, win: false });
  }

  function persist() {
    writeSave({
      paletteMask,
      roomId,
      x: player.x,
      y: player.y,
      burnedSeals: [...runFlags.burnedSeals],
      vineGrown: runFlags.vineGrown,
      hasPrism,
      timeSec,
      caught,
    });
  }

  function tryMove(dx, dy) {
    const flags = abilityFlags(paletteMask);
    const inGapNow = (room.gaps || []).some(
      (g) =>
        player.x + PLAYER_RADIUS > g.x &&
        player.x - PLAYER_RADIUS < g.x + g.w &&
        player.y + PLAYER_RADIUS > g.y &&
        player.y - PLAYER_RADIUS < g.y + g.h
    );
    const extras = {
      dashing: player.dashT > 0 || inGapNow,
      vineGrown,
    };
    const nx = player.x + dx;
    const ny = player.y + dy;
    const r = PLAYER_RADIUS;

    // axis slide
    if (
      !hitsWall(room, nx, player.y, r) &&
      !blockedByHazards(room, nx, player.y, r, flags, extras) &&
      !coverBlock(nx, player.y, r)
    ) {
      player.x = nx;
    }
    if (
      !hitsWall(room, player.x, ny, r) &&
      !blockedByHazards(room, player.x, ny, r, flags, extras) &&
      !coverBlock(player.x, ny, r)
    ) {
      player.y = ny;
    }
  }

  function coverBlock(x, y, r) {
    for (const c of room.covers || []) {
      if (dist(x, y, c.x, c.y) < r + c.r * 0.55) return true;
    }
    return false;
  }

  function coversList() {
    /** @type {{x:number,y:number,r:number}[]} */
    const list = (room.covers || []).map((c) => ({ x: c.x, y: c.y, r: c.r }));
    for (const p of room.plants || []) {
      if (!abilityFlags(paletteMask).plantsWithered) list.push({ x: p.x, y: p.y, r: p.r });
    }
    if (sproutBush) list.push({ x: sproutBush.x, y: sproutBush.y, r: sproutBush.r });
    return list;
  }

  function inSproutCover() {
    if (!sproutBush) return false;
    return dist(player.x, player.y, sproutBush.x, sproutBush.y) < sproutBush.r * 0.85;
  }

  function nearestPainting() {
    let best = null;
    let bestD = 56;
    for (const p of room.paintings || []) {
      if (stolenPaintings[p.id] || isStolen(paletteMask, p.color)) continue;
      const d = dist(player.x, player.y, p.x, p.y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  function nearestSeal() {
    for (const s of room.seals || []) {
      if (s.burned) continue;
      if (dist(player.x, player.y, s.x, s.y) < 48) return s;
    }
    return null;
  }

  function nearCart() {
    if (!room.cart) return false;
    return dist(player.x, player.y, room.cart.x, room.cart.y) < 48;
  }

  function nearPrism() {
    if (!room.prism || hasPrism) return false;
    return dist(player.x, player.y, room.prism.x, room.prism.y) < 48;
  }

  function nearChasm() {
    for (const c of room.chasms || []) {
      if (!c.vine) continue;
      const cx = c.x + c.w / 2;
      const cy = c.y + c.h / 2;
      if (dist(player.x, player.y, cx, cy) < 80) return c;
    }
    return null;
  }

  function stealPainting(p) {
    if (stolenPaintings[p.id]) return;
    stolenPaintings[p.id] = true;
    paletteMask = stealColor(paletteMask, p.color);
    stealFrom = { x: p.x, y: p.y };
    renderer.beginStealAnim(p.color);
    renderer.setPulse(1.35);
    renderer.setShake(0.55);
    renderer.setStealFlash(p.color);
    particles.burst(p.x, p.y, resolveColor(0, p.color), 42, 190);
    particles.slashBurst(p.x, p.y, player.x, player.y, resolveColor(0, p.color), 16);
    // bleed toward player
    for (let i = 0; i < 24; i++) {
      particles.spawn({
        x: p.x,
        y: p.y,
        vx: (player.x - p.x) * (0.45 + Math.random() * 0.9),
        vy: (player.y - p.y) * (0.45 + Math.random() * 0.9),
        life: 0.75,
        size: 3,
        color: resolveColor(0, p.color),
        shape: 'stroke',
      });
    }
    audio.stealChime(p.color);
    syncScore();
    showCaption(captionIdFor('steal', p.color));
    const unlocked =
      p.color === 'red'
        ? 'EMBER unlocked [F]'
        : p.color === 'blue'
          ? 'TIDE STEP unlocked [Shift]'
          : p.color === 'green'
            ? 'SPROUT unlocked [F]'
            : 'LANTERN unlocked';
    abilityToast = { text: unlocked, t: 2.4 };
    audio.unlockAbility();
    hitstopT = Math.max(hitstopT, HITSTOP_STEAL);
    syncR3Objective();
    persist();
  }

  function useAbility() {
    const flags = abilityFlags(paletteMask);

    // ember: burn seal
    const seal = nearestSeal();
    if (seal && flags.ember) {
      seal.burned = true;
      runFlags.burnedSeals.add(seal.id);
      particles.melt(seal.x, seal.y, resolveColor(0, 'red'));
      renderer.setPulse(0.5);
      audio.burn();
      persist();
      return;
    }

    // sprout: bush or vine bridge
    if (flags.sprout) {
      const chasm = nearChasm();
      if (chasm && !vineGrown) {
        vineGrown = true;
        runFlags.vineGrown = true;
        particles.vineGrow(chasm.x + chasm.w / 2, chasm.y + chasm.h / 2);
        audio.sprout();
        syncR3Objective();
        persist();
        return;
      }
      sproutBush = { x: player.x, y: player.y, r: 28, age: 0 };
      particles.vineGrow(player.x, player.y);
      audio.sprout();
    }
  }

  function interact() {
    const painting = nearestPainting();
    if (painting) {
      stealPainting(painting);
      return;
    }
    if (nearPrism()) {
      hasPrism = true;
      alarmActive = true;
      for (const g of guards) {
        if (g.alarmOnly) g.active = true;
        if (g.alarmSpeed) g.speed = g.alarmSpeed;
      }
      renderer.setPulse(1.2);
      renderer.setShake(0.4);
      renderer.setStealFlash('ivory');
      objectiveOverride = 'ALARM! Burn seal [F], dash gap [Shift], sprout cover [F], reach cart!';
      particles.burst(room.prism.x, room.prism.y, resolveColor(0, 'ivory'), 32, 160);
      audio.stealChime('ivory');
      audio.alarmCue();
      syncScore({ alarm: true });
      showCaption('alarm');
      abilityToast = { text: 'ALARM — escape with the prism!', t: 2.6 };
      persist();
      return;
    }
    if (nearCart()) {
      onCart();
    }
  }

  function onCart() {
    // R1: need red stolen + seal burned
    if (roomId === 'r1') {
      const sealOk = !room.seals?.length || room.seals.every((s) => s.burned);
      if (!isStolen(paletteMask, 'red') || !sealOk) {
        objectiveOverride = 'Burn the wax seal first, then the cart.';
        return;
      }
      // slice escape → advance to R2 (save at cart)
      persist();
      enterRoom('r2');
      return;
    }
    if (roomId === 'r2') {
      if (!isStolen(paletteMask, 'blue')) {
        objectiveOverride = 'Steal ultramarine before the cart.';
        return;
      }
      persist();
      enterRoom('r2b');
      return;
    }
    if (roomId === 'r2b') {
      const sealOk = !room.seals?.length || room.seals.every((s) => s.burned);
      if (!isStolen(paletteMask, 'red') || !isStolen(paletteMask, 'blue') || !sealOk) {
        objectiveOverride = 'Burn the wax seal first, then reach the cart.';
        return;
      }
      persist();
      enterRoom('r3');
      return;
    }
    if (roomId === 'r3') {
      if (!isStolen(paletteMask, 'green') || !isStolen(paletteMask, 'ivory')) {
        syncR3Objective();
        return;
      }
      persist();
      enterRoom('r4');
      return;
    }
    if (roomId === 'r4') {
      if (!hasPrism) {
        objectiveOverride = 'Pick up the prism first.';
        return;
      }
      // WIN
      winStats = {
        timeSec,
        colors: stolenCount(paletteMask),
        caught,
        rating: computeRating(timeSec, caught, stolenCount(paletteMask)),
      };
      const prev = loadSave();
      writeSave({
        bestTime:
          prev?.bestTime == null ? timeSec : Math.min(prev.bestTime, timeSec),
      });
      particles.confetti(player.x, player.y);
      mode = 'win';
      syncScore({ alarm: false, win: true });
      audio.win();
      showCaption('win');
    }
  }

  function doCaught() {
    caught += 1;
    detection = 0;
    renderer.setShake(1.35);
    renderer.setPulse(0.6);
    audio.caught();
    caughtFlash = CAUGHT_LINES[caught % CAUGHT_LINES.length];
    caughtFlashT = 1.55;
    hitstopT = Math.max(hitstopT, HITSTOP_CAUGHT);
    player.vx = 0;
    player.vy = 0;
    // cheap respawn at room door / spawn
    player.x = room.spawn.x;
    player.y = room.spawn.y;
    player.dashT = 0;
    sproutBush = null;
    // Finale: return prism to pedestal & reset alarm (no softlock)
    if (roomId === 'r4') {
      hasPrism = false;
      alarmActive = false;
      objectiveOverride = '';
      resetGuards();
    }
    persist();
  }

  function checkDoors() {
    for (const d of room.doors || []) {
      if (pointInRect(player.x, player.y, d)) {
        // require cart progress conceptually — allow backtrack freely; forward needs colors
        if (d.to === 'r2' && roomId === 'r1') {
          // exit blocked until seal burned (physical barrier already); after burn may walk door OR cart
          const sealOk = !room.seals?.length || room.seals.every((s) => s.burned);
          if (!isStolen(paletteMask, 'red') || !sealOk) continue;
        }
        if (d.to === 'r2b' && roomId === 'r2' && !isStolen(paletteMask, 'blue')) continue;
        if (d.to === 'r3' && roomId === 'r2b') {
          const sealOk = !room.seals?.length || room.seals.every((s) => s.burned);
          if (!isStolen(paletteMask, 'red') || !isStolen(paletteMask, 'blue') || !sealOk) continue;
        }
        if (d.to === 'r4' && roomId === 'r3') {
          if (!isStolen(paletteMask, 'green') || !isStolen(paletteMask, 'ivory')) continue;
        }
        enterRoom(d.to, d.spawnX, d.spawnY);
        return;
      }
    }
  }

  function updatePrompt() {
    prompt = '';
    worldPrompt = null;
    const p = nearestPainting();
    if (p) {
      prompt = `Cut the ${p.color} [E]`;
      worldPrompt = { x: p.x, y: p.y, text: `[E] Cut the ${p.color}` };
      return;
    }
    const seal = nearestSeal();
    if (seal && abilityFlags(paletteMask).ember) {
      prompt = 'Burn wax seal [F]';
      worldPrompt = { x: seal.x, y: seal.y, text: '[F] Burn seal' };
      return;
    }
    if (nearPrism()) {
      prompt = 'Take the prism [E]';
      worldPrompt = { x: room.prism.x, y: room.prism.y, text: '[E] Take prism' };
      return;
    }
    if (nearCart()) {
      prompt = 'Reach cart [E]';
      worldPrompt = { x: room.cart.x, y: room.cart.y, text: '[E] Cart escape' };
      return;
    }
    if (abilityFlags(paletteMask).sprout && nearChasm() && !vineGrown) {
      const ch = nearChasm();
      prompt = 'Grow vine bridge [F]';
      worldPrompt = {
        x: ch.x + ch.w / 2,
        y: ch.y + ch.h / 2,
        text: '[F] Grow vine',
      };
      return;
    }
    if (abilityFlags(paletteMask).tideStep) {
      for (const g of room.gaps || []) {
        if (dist(player.x, player.y, g.x + g.w / 2, g.y + g.h / 2) < 50) {
          prompt = 'Tide dash [Shift]';
          worldPrompt = { x: g.x + g.w / 2, y: g.y, text: '[Shift] Tide dash' };
          return;
        }
      }
    }
  }

  /**
   * @param {number} dt
   */
  function update(dt) {
    // global keys
    if (input.consume('mute')) {
      audio.start();
      audio.toggleMute();
    }

    if (input.consume('help') && !screenshotMode) {
      helpOpen = !helpOpen;
      audio.ui();
    }

    if (mode === 'title') {
      tickCaption(dt);
      if (input.consume('confirm') || input.consume('interact')) {
        helpOpen = false;
        startNew(hasSave());
      }
      if (input.consume('restart')) {
        clearSave();
        helpOpen = false;
        startNew(false);
      }
      return;
    }

    if (mode === 'win') {
      tickCaption(dt);
      if (input.consume('restart') || input.consume('confirm')) {
        helpOpen = false;
        clearSave();
        stolenPaintings = {};
        startNew(false);
      }
      return;
    }

    if (input.consume('pause') && !screenshotMode) paused = !paused;

    if (frozen || paused || helpOpen) {
      tickCaption(dt);
      if (!frozen && !helpOpen && input.consume('restart')) {
        enterRoom(roomId);
        detection = 0;
      }
      // still refresh prompt pose for screenshot composure
      if (frozen) updatePrompt();
      return;
    }

    if (input.consume('restart')) {
      if (roomId === 'r4') {
        hasPrism = false;
        alarmActive = false;
      }
      enterRoom(roomId);
      detection = 0;
    }

    // Hitstop: render keeps running (caller still draws); sim freezes briefly
    if (hitstopT > 0) {
      hitstopT -= dt;
      if (abilityToast) {
        abilityToast.t -= dt;
        if (abilityToast.t <= 0) abilityToast = null;
      }
      particles.update(dt * 0.35);
      updatePrompt();
      return;
    }

    timeSec += dt;
    tickCaption(dt);
    if (caughtFlashT > 0) {
      caughtFlashT -= dt;
      if (caughtFlashT <= 0) caughtFlash = null;
    }
    if (abilityToast) {
      abilityToast.t -= dt;
      if (abilityToast.t <= 0) abilityToast = null;
    }

    if (sproutBush) {
      sproutBush.age += dt;
      if (sproutBush.age > 8) sproutBush = null;
    }

    const flags = abilityFlags(paletteMask);
    const wet = wetPaintAt(room, player.x, player.y, paletteMask, isStolen);
    if (wet) {
      wetTrailT = WET_TRAIL_DURATION;
      wetTrailColor = wet.color;
    } else if (wetTrailT > 0) {
      wetTrailT = Math.max(0, wetTrailT - dt);
    }
    for (let i = wetPrints.length - 1; i >= 0; i--) {
      wetPrints[i].age += dt;
      if (wetPrints[i].age > 4) wetPrints.splice(i, 1);
    }
    let speed = PLAYER_SPEED;
    if (wet) speed *= WET_PAINT_SLOW;

    // dash
    if (player.dashCd > 0) player.dashCd -= dt;
    if (player.dashT > 0) {
      player.dashT -= dt;
      player.vx = 0;
      player.vy = 0;
      tryMove(player.dashDx * DASH_SPEED * dt, player.dashDy * DASH_SPEED * dt);
      particles.splash(player.x, player.y, resolveColor(paletteMask, 'blueLight'));
      dashGhostAcc += dt;
      if (dashGhostAcc > 0.035) {
        dashGhostAcc = 0;
        particles.afterimage(player.x, player.y, resolveColor(0, 'blueLight'));
      }
    } else {
      dashGhostAcc = 0;
      const mv = input.moveVector();
      const maxSp = speed;
      if (mv.x !== 0 || mv.y !== 0) {
        player.facing = Math.atan2(mv.y, mv.x);
        // Accelerate toward desired velocity — same top speed, weighted start
        const tx = mv.x * maxSp;
        const ty = mv.y * maxSp;
        const ax = tx - player.vx;
        const ay = ty - player.vy;
        const alen = Math.hypot(ax, ay);
        if (alen > 0.001) {
          const step = Math.min(alen, PLAYER_ACCEL * dt);
          player.vx += (ax / alen) * step;
          player.vy += (ay / alen) * step;
        }
        // Clamp to max
        const sp = Math.hypot(player.vx, player.vy);
        if (sp > maxSp) {
          player.vx = (player.vx / sp) * maxSp;
          player.vy = (player.vy / sp) * maxSp;
        }
        tryMove(player.vx * dt, player.vy * dt);
        footstepAcc += dt * (wet ? 2 : 1) * (sp / Math.max(1, maxSp));
        if (wetTrailT > 0) {
          wetPrintAcc += dt;
          if (wetPrintAcc > 0.16 && wetPrints.length < 30) {
            wetPrintAcc = 0;
            wetPrints.push({ x: player.x, y: player.y, color: wetTrailColor, age: 0 });
          }
        }
        if (footstepAcc > 0.26) {
          footstepAcc = 0;
          particles.dust(player.x, player.y);
          audio.footstep();
        }
      } else {
        // Friction stop
        const sp = Math.hypot(player.vx, player.vy);
        if (sp > 0.001) {
          const drop = Math.min(sp, PLAYER_FRICTION * dt);
          player.vx -= (player.vx / sp) * drop;
          player.vy -= (player.vy / sp) * drop;
          tryMove(player.vx * dt, player.vy * dt);
        } else {
          player.vx = 0;
          player.vy = 0;
        }
      }
      if (flags.tideStep && input.consume('dash') && player.dashCd <= 0) {
        const dir = input.moveVector();
        let dx = dir.x;
        let dy = dir.y;
        if (dx === 0 && dy === 0) {
          dx = Math.cos(player.facing);
          dy = Math.sin(player.facing);
        }
        player.dashDx = dx;
        player.dashDy = dy;
        player.dashT = DASH_DURATION;
        player.dashCd = DASH_COOLDOWN;
        player.vx = 0;
        player.vy = 0;
        renderer.setPulse(0.45);
        audio.dash();
        particles.afterimage(player.x, player.y, resolveColor(0, 'blue'));
      }
    }

    if (input.consume('interact')) {
      audio.start();
      interact();
    }
    if (input.consume('ability')) {
      audio.start();
      useAbility();
    }

    // guards
    const covers = coversList();
    const redZone = onRedZone(room, player.x, player.y);
    const hidden = inSproutCover() || (flags.redBlind && redZone);
    let anySee = false;
    let seeDist = 9999;
    let seeRange = visionRangeFor(paletteMask);

    for (const g of guards) {
      if (g.active === false) continue;
      // Check sight before patrolling so an alerted guard holds & tracks instead of walking past the player
      let canSee = guardCanSee(g, player, covers, paletteMask, redZone, inSproutCover());
      if (!canSee) {
        // patrol
        const wp = g.waypoints[g.wp % g.waypoints.length];
        const d = dist(g.x, g.y, wp.x, wp.y);
        if (d < 6) {
          g.wp = (g.wp + 1) % g.waypoints.length;
        } else {
          const ang = Math.atan2(wp.y - g.y, wp.x - g.x);
          g.facing = ang;
          g.x += Math.cos(ang) * g.speed * dt;
          g.y += Math.sin(ang) * g.speed * dt;
        }
        canSee = guardCanSee(g, player, covers, paletteMask, redZone, inSproutCover());
      }

      if (canSee) {
        anySee = true;
        const dd = dist(g.x, g.y, player.x, player.y);
        if (dd < seeDist) {
          seeDist = dd;
          seeRange = visionRangeFor(paletteMask);
        }
        g.alert = Math.min(1, g.alert + dt * 2);
        // face player when seeing
        g.facing = Math.atan2(player.y - g.y, player.x - g.x);
      } else {
        g.alert = Math.max(0, g.alert - dt * 0.8);
      }
    }

    detection = tickDetection({
      meter: detection,
      canSee: anySee,
      distance: seeDist,
      range: seeRange,
      dt,
      onWetPaint: !!wet || wetTrailT > 0,
      hidden,
    });
    audio.setDetection(detection);

    for (const g of guards) {
      if (!anySee) continue;
      // sync alert to meter loosely
      g.alert = Math.max(g.alert, detection);
    }

    if (detection >= 1) doCaught();

    checkDoors();
    updatePrompt();

    // ambient dust motes (cheap juice, capped)
    if (particles.list.length < 40 && Math.random() < 0.04) {
      particles.spawn({
        x: player.x + (Math.random() - 0.5) * 280,
        y: player.y + (Math.random() - 0.5) * 180,
        vx: (Math.random() - 0.5) * 8,
        vy: -6 - Math.random() * 10,
        life: 2.5,
        size: 1.2,
        color: flags.darkWorld ? '#5a5850' : '#d4c4a0',
      });
    }

    particles.update(dt);

    if (timeSec - lastSaveAt > 5) {
      lastSaveAt = timeSec;
      persist();
    }
  }

  function draw(dt) {
    const size = roomPixelSize(room);
    renderer.render({
      dt,
      mode,
      room,
      mask: paletteMask,
      player,
      guards: guards.filter((g) => g.active !== false),
      particles,
      hasSave: hasSave(),
      caughtFlash: caughtFlashT > 0 ? caughtFlash : null,
      win: winStats,
      state: {
        time: timeSec,
        stolenPaintings,
        vineGrown,
        sproutBush,
        hasPrism,
        alarmActive,
        stealFrom,
        worldPrompt,
        wetTrailT,
        wetPrints,
        abilityToast,
        caption,
        helpOpen,
      },
      hud: {
        mask: paletteMask,
        room,
        detection,
        objective: objectiveOverride || room.objective,
        paused,
        cleanShot: !!screenshotMode,
        muted: audio.isMuted(),
        timeSec,
        prompt,
        alarmActive,
        abilityToast,
        caption,
        helpOpen,
        curatorVoice: audio.hasCuratorVoice(),
      },
    });
    void size;
  }

  // --- public test hooks ---
  const api = {
    steal(color) {
      paletteMask = stealColor(paletteMask, color);
      for (const p of room.paintings || []) {
        if (p.color === color) stolenPaintings[p.id] = true;
      }
      syncScore();
      return abilityFlags(paletteMask);
    },
    state() {
      return {
        mode,
        roomId,
        paletteMask,
        flags: abilityFlags(paletteMask),
        x: player.x,
        y: player.y,
        detection,
        hasPrism,
        alarmActive,
        vineGrown,
        won: mode === 'win',
        timeSec,
        caught,
        wetTrailT,
        objective: objectiveOverride || room.objective,
        sproutBush: sproutBush ? { x: sproutBush.x, y: sproutBush.y, r: sproutBush.r } : null,
        burnedSeals: [...runFlags.burnedSeals],
        hiddenMarksVisible: abilityFlags(paletteMask).lantern && (room.hiddenMarks?.length || 0) > 0,
        caption: caption ? { id: caption.id, text: caption.text } : null,
        helpOpen,
        curatorVoice: audio.hasCuratorVoice(),
        score: audio.getScore(),
        guards: guards
          .filter((g) => g.active !== false)
          .map((g) => ({ id: g.id, x: g.x, y: g.y, facing: g.facing, alert: g.alert })),
      };
    },
    teleport(rid, x, y) {
      if (rooms[rid]) enterRoom(rid, x, y);
    },
    setPalette(mask) {
      paletteMask = mask | 0;
      syncScore();
    },
    win() {
      hasPrism = true;
      roomId = 'r4';
      room = deepCloneRoom(rooms.r4);
      onCart();
    },
  };

  if (qaMode) {
    api.qa = {
      startNew,
      persist,
      setFrozen(v) {
        frozen = !!v;
      },
      setGuardPose(idx, x, y, facing) {
        const g = guards[idx];
        if (!g) return;
        g.x = x;
        g.y = y;
        g.facing = facing;
        g.waypoints = [{ x, y }];
        g.wp = 0;
      },
      guards() {
        return guards.map((g) => ({ id: g.id, x: g.x, y: g.y, facing: g.facing, alert: g.alert }));
      },
      resetDetection() {
        detection = 0;
      },
    };
  }

  // screenshot / autotest boot — clean composed hero frames (identical pose, mask only differs)
  if (screenshotMode) {
    mode = 'play';
    paused = false;
    frozen = true;
    paletteMask = maskFromStateParam(screenshotMode);
    room = deepCloneRoom(rooms.r1);
    roomId = 'r1';
    for (const p of room.paintings || []) {
      if (isStolen(paletteMask, p.color)) stolenPaintings[p.id] = true;
    }
    // Identical composition across full / nored / mono:
    // red painting + player prompt + guard cone + carpet + plants/decor all framed.
    const redPaint = room.paintings?.find((p) => p.color === 'red') || room.paintings?.[0];
    if (redPaint) {
      player.x = redPaint.x + 8;
      player.y = redPaint.y + 56;
    } else {
      player.x = 8 * TILE;
      player.y = 4.5 * TILE;
    }
    resetGuards();
    if (guards[0]) {
      // Guard on carpet approach so cone + carpet + plants all read in every mask state
      guards[0].x = 15.2 * TILE;
      guards[0].y = 7.2 * TILE;
      guards[0].facing = Math.atan2(player.y - guards[0].y, player.x - guards[0].x);
      guards[0].alert = 0.22;
      guards[0].waypoints = [{ x: guards[0].x, y: guards[0].y }];
      guards[0].wp = 0;
    }
    detection = screenshotMode === 'mono' ? 0.35 : 0.08;
    updatePrompt();
  }

  if (autotest) {
    // headless-ish quick path for browser smoke
    startNew(false);
    api.steal('red');
    if (room.seals) for (const s of room.seals) {
      s.burned = true;
      runFlags.burnedSeals.add(s.id);
    }
    api.steal('blue');
    api.steal('green');
    api.steal('ivory');
    hasPrism = true;
    enterRoom('r4', rooms.r4.cart.x - 20, rooms.r4.cart.y);
    onCart();
    console.info('[autotest]', api.state());
  }

  renderer.resize();
  window.addEventListener('resize', () => renderer.resize());

  let last = performance.now();
  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.05) dt = 0.05; // clamp
    update(dt);
    draw(dt);
    input.endFrame();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // first input starts audio
  const kick = () => {
    audio.start();
    if (mode === 'title' && !titleCueDone) {
      titleCueDone = true;
      audio.titleSting();
      showCaption('title');
    }
    window.removeEventListener('pointerdown', kick);
    window.removeEventListener('keydown', kick);
  };
  window.addEventListener('pointerdown', kick);
  window.addEventListener('keydown', kick);

  return api;
}
