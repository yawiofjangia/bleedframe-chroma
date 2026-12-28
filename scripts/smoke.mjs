/**
 * Node smoke tests — pure logic only (palette, detection, rooms, win path).
 */
import assert from 'node:assert/strict';
import {
  abilityFlags,
  buildPaletteMap,
  isMonochrome,
  isStolen,
  maskFromStateParam,
  resolveColor,
  stealColor,
  stolenCount,
} from '../src/palette.js';
import {
  computeRating,
  guardCanSee,
  inVisionCone,
  isRedBlindHidden,
  tickDetection,
  visionRangeFor,
} from '../src/detection.js';
import {
  blockedByHazards,
  createRooms,
  hitsWall,
  onRedZone,
  pointInRect,
  r3ObjectiveFor,
  R3_OBJECTIVES,
} from '../src/rooms.js';
import {
  clearSave,
  hasSave,
  loadSave,
  writeSave,
} from '../src/save.js';
import {
  ALL_STOLEN,
  COLOR_BITS,
  COLORS,
  DASH_DURATION,
  DASH_SPEED,
  SAVE_KEY,
  VISION_RANGE,
  VISION_RANGE_DARK,
} from '../src/constants.js';
import { LAYER_ROLES, RESTORED_WIN_LAYER, presentLayerIds, scoreState } from '../src/score.js';
import {
  CAPTION_DURATION,
  CURATOR_IDS,
  captionIdFor,
  curatorLine,
  parseCuratorManifest,
} from '../src/curator.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log('Bleedframe smoke tests\n');

test('load rooms r1–r4 including r2b', () => {
  const rooms = createRooms();
  assert.ok(rooms.r1);
  assert.ok(rooms.r2);
  assert.ok(rooms.r2b);
  assert.ok(rooms.r3);
  assert.ok(rooms.r4);
  assert.equal(rooms.r1.paintings[0].color, 'red');
  assert.ok(rooms.r1.cart);
  assert.ok(rooms.r2b.cart);
  assert.ok(rooms.r4.prism);
  // door graph: r2 -> r2b -> r3 and backtrack doors
  assert.ok(rooms.r2.doors.some((d) => d.to === 'r2b'));
  assert.ok(rooms.r2b.doors.some((d) => d.to === 'r2'));
  assert.ok(rooms.r2b.doors.some((d) => d.to === 'r3'));
  assert.ok(rooms.r3.doors.some((d) => d.to === 'r2b'));
});

test('steal red → drained role + red-blind + wax burnable', () => {
  let mask = 0;
  mask = stealColor(mask, 'red');
  assert.ok(isStolen(mask, 'red'));
  const flags = abilityFlags(mask);
  assert.equal(flags.ember, true);
  assert.equal(flags.redBlind, true);
  assert.equal(flags.tideStep, false);

  const map = buildPaletteMap(mask);
  assert.notEqual(map.red, buildPaletteMap(0).red);
  assert.equal(resolveColor(mask, 'red'), map.red);
  assert.equal(resolveColor(mask, 'carpet'), map.carpet);

  // wax burnable = ember flag (game gates F on ember)
  assert.ok(flags.ember);

  // red-blind hide on carpet
  assert.equal(isRedBlindHidden(mask, true), true);
  assert.equal(isRedBlindHidden(mask, false), false);
  assert.equal(isRedBlindHidden(0, true), false);
});

test('simulate reaching cart → win flag path', () => {
  const rooms = createRooms();
  let mask = 0;
  for (const c of ['red', 'blue', 'green', 'ivory']) mask = stealColor(mask, c);
  assert.ok(isMonochrome(mask));
  assert.equal(stolenCount(mask), 4);

  // finale: carrying prism to cart = win condition inputs
  const cart = rooms.r4.cart;
  const player = { x: cart.x - 10, y: cart.y, hasPrism: true };
  const near = pointInRect(player.x, player.y, {
    x: cart.x - 40,
    y: cart.y - 40,
    w: 80,
    h: 80,
  });
  assert.ok(near);
  const won = player.hasPrism && near && isMonochrome(mask);
  assert.equal(won, true);

  const rating = computeRating(180, 1, 4);
  assert.ok(typeof rating === 'string' && rating.length > 0);
});

test('steal all 4 → mono palette', () => {
  const mask = ALL_STOLEN;
  assert.ok(isMonochrome(mask));
  const map = buildPaletteMap(mask);
  // walls darkened by ivory theft
  assert.notEqual(map.wall, buildPaletteMap(0).wall);
  assert.ok(abilityFlags(mask).lantern);
  assert.ok(abilityFlags(mask).darkWorld);
  assert.equal(visionRangeFor(mask), VISION_RANGE_DARK);
  assert.equal(visionRangeFor(0), VISION_RANGE);
});

test('detection math sanity', () => {
  let m = 0;
  m = tickDetection({
    meter: m,
    canSee: true,
    distance: 40,
    range: 160,
    dt: 0.5,
  });
  assert.ok(m > 0 && m < 1);

  const close = tickDetection({
    meter: 0,
    canSee: true,
    distance: 20,
    range: 160,
    dt: 0.5,
  });
  const far = tickDetection({
    meter: 0,
    canSee: true,
    distance: 140,
    range: 160,
    dt: 0.5,
  });
  assert.ok(close > far);

  const wet = tickDetection({
    meter: 0,
    canSee: true,
    distance: 40,
    range: 160,
    dt: 0.5,
    onWetPaint: true,
  });
  assert.ok(wet > m);

  const hidden = tickDetection({
    meter: 0.5,
    canSee: true,
    distance: 20,
    range: 160,
    dt: 0.5,
    hidden: true,
  });
  assert.ok(hidden < 0.5);

  assert.ok(inVisionCone(0, 0, 50, 0, 0));
  assert.ok(!inVisionCone(0, 0, -50, 0, 0));
});

test('room collision helpers', () => {
  const rooms = createRooms();
  const r1 = rooms.r1;
  assert.ok(hitsWall(r1, 10, 10, 12)); // near corner wall
  assert.ok(onRedZone(r1, r1.carpets[0].x + 10, r1.carpets[0].y + 10));

  const flags = abilityFlags(0);
  assert.ok(
    blockedByHazards(rooms.r2, rooms.r2.water[0].x + 20, rooms.r2.water[0].y + 20, 12, flags, {})
  );
  const afterBlue = abilityFlags(COLOR_BITS.blue);
  assert.ok(
    !blockedByHazards(
      rooms.r2,
      rooms.r2.water[0].x + 20,
      rooms.r2.water[0].y + 20,
      12,
      afterBlue,
      {}
    )
  );
});

test('palette map is cached / stable', () => {
  const a = buildPaletteMap(COLOR_BITS.red);
  const b = buildPaletteMap(COLOR_BITS.red);
  assert.equal(a, b);
});

test('save/load round-trip & corrupt fallback', () => {
  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  assert.equal(hasSave(mockStorage), false);
  assert.equal(loadSave(mockStorage), null);

  const payload = {
    paletteMask: COLOR_BITS.red | COLOR_BITS.blue,
    roomId: 'r2',
    x: 312,
    y: 280,
    burnedSeals: ['seal1'],
    vineGrown: false,
    hasPrism: false,
    timeSec: 42.5,
    caught: 1,
  };
  assert.equal(writeSave(payload, mockStorage), true);
  assert.equal(hasSave(mockStorage), true);
  const loaded = loadSave(mockStorage);
  assert.deepEqual(loaded, payload);

  // corrupt JSON falls back cleanly to null
  store.set(SAVE_KEY, '{not-valid-json');
  assert.equal(loadSave(mockStorage), null);
  assert.equal(hasSave(mockStorage), false);

  // non-object JSON falls back cleanly to null
  store.set(SAVE_KEY, '12345');
  assert.equal(loadSave(mockStorage), null);
  store.set(SAVE_KEY, '["bad"]');
  assert.equal(loadSave(mockStorage), null);

  clearSave(mockStorage);
  assert.equal(hasSave(mockStorage), false);
});

test('blue gap dash distance clears r2 gap & chasm requires vine', () => {
  const rooms = createRooms();
  const gap = rooms.r2.gaps[0];
  const dashDist = DASH_SPEED * DASH_DURATION;
  // must clear gap width + player diameter (24px)
  assert.ok(dashDist > gap.w + 24, `dashDist ${dashDist} must exceed gap ${gap.w} + 24`);

  const flags = abilityFlags(COLOR_BITS.blue);
  assert.ok(blockedByHazards(rooms.r2, gap.x + 10, gap.y + 10, 12, flags, { dashing: false }));
  assert.ok(!blockedByHazards(rooms.r2, gap.x + 10, gap.y + 10, 12, flags, { dashing: true }));

  const chasm = rooms.r3.chasms[0];
  const greenFlags = abilityFlags(COLOR_BITS.green);
  assert.ok(blockedByHazards(rooms.r3, chasm.x + 20, chasm.y + 20, 12, greenFlags, { vineGrown: false }));
  assert.ok(!blockedByHazards(rooms.r3, chasm.x + 20, chasm.y + 20, 12, greenFlags, { vineGrown: true }));
});

test('detection fairness: brief exposure safe, sustained caught, sprout cover hides', () => {
  // brief exposure (<0.5s) at close range does not catch
  let m = 0;
  for (let i = 0; i < 8; i++) {
    m = tickDetection({ meter: m, canSee: true, distance: 30, range: VISION_RANGE, dt: 0.05 });
  }
  assert.ok(m > 0 && m < 1, `0.4s exposure should be in (0,1), got ${m}`);

  // sustained exposure catches within 2.5s
  let t = 0;
  m = 0;
  while (m < 1 && t < 3.0) {
    m = tickDetection({ meter: m, canSee: true, distance: 80, range: VISION_RANGE, dt: 0.05 });
    t += 0.05;
  }
  assert.ok(m >= 1 && t <= 2.5, `sustained exposure should catch <=2.5s, got m=${m} t=${t}`);

  // sprout cover breaks guard sight
  const guard = { x: 100, y: 100, facing: 0 };
  const player = { x: 180, y: 100 };
  assert.equal(guardCanSee(guard, player, [], 0, false, false), true);
  assert.equal(guardCanSee(guard, player, [], 0, false, true), false);

  // dark world reduces guard vision range
  const farPlayer = { x: 230, y: 100 }; // dist 130: in lit range (160), out of dark range (95)
  assert.equal(guardCanSee(guard, farPlayer, [], 0, false, false), true);
  assert.equal(guardCanSee(guard, farPlayer, [], COLOR_BITS.ivory, false, false), false);
});

test('r2b Flooded Annex: RED+BLUE pair hazards, carpet, seal, save whitelist', () => {
  const rooms = createRooms();
  const r2b = rooms.r2b;
  assert.ok(r2b.water.length >= 1);
  assert.ok(r2b.gaps.length >= 1);
  assert.ok(r2b.seals.length >= 1);
  assert.ok(r2b.carpets.length >= 1);
  assert.ok(r2b.guards.length >= 1);
  assert.ok(r2b.wetPaint.length >= 1);

  const dashDist = DASH_SPEED * DASH_DURATION;
  assert.ok(dashDist > r2b.gaps[0].w + 24, `dashDist ${dashDist} must clear r2b gap`);

  const redBlueFlags = abilityFlags(COLOR_BITS.red | COLOR_BITS.blue);
  // shallow water walkable, gap blocked unless dashing, seal blocked until burned
  assert.ok(!blockedByHazards(r2b, r2b.water[0].x + 20, r2b.water[0].y + 20, 12, redBlueFlags, {}));
  assert.ok(blockedByHazards(r2b, r2b.gaps[0].x + 10, r2b.gaps[0].y + 10, 12, redBlueFlags, { dashing: false }));
  assert.ok(!blockedByHazards(r2b, r2b.gaps[0].x + 10, r2b.gaps[0].y + 10, 12, redBlueFlags, { dashing: true }));
  assert.ok(blockedByHazards(r2b, r2b.seals[0].x, r2b.seals[0].y, 12, redBlueFlags, {}));
  r2b.seals[0].burned = true;
  assert.ok(!blockedByHazards(r2b, r2b.seals[0].x, r2b.seals[0].y, 12, redBlueFlags, {}));
  assert.ok(onRedZone(r2b, r2b.carpets[0].x + 10, r2b.carpets[0].y + 10));
});

test('r4 Monochrome Ruin finale: alarm guards + all 4 abilities on escape', () => {
  const rooms = createRooms();
  const r4 = rooms.r4;
  assert.ok(r4.prism);
  assert.ok(r4.seals.length >= 1, 'r4 requires ember wax seal');
  assert.ok(r4.gaps.length >= 1, 'r4 requires tide dash gap');
  assert.ok(r4.hiddenMarks.length >= 3, 'r4 requires lantern hidden marks');
  assert.ok(r4.guards.some((g) => g.alarmSpeed > g.speed), 'r4 primary guard speeds up on alarm');
  assert.ok(r4.guards.some((g) => g.alarmOnly === true), 'r4 alarm guard activates on prism');

  const dashDist = DASH_SPEED * DASH_DURATION;
  assert.ok(dashDist > r4.gaps[0].w + 24, `dashDist ${dashDist} must clear r4 gap`);

  const allFlags = abilityFlags(ALL_STOLEN);
  assert.ok(blockedByHazards(r4, r4.seals[0].x, r4.seals[0].y, 12, allFlags, {}));
  assert.ok(blockedByHazards(r4, r4.gaps[0].x + 10, r4.gaps[0].y + 10, 12, allFlags, { dashing: false }));
  assert.ok(!blockedByHazards(r4, r4.gaps[0].x + 10, r4.gaps[0].y + 10, 12, allFlags, { dashing: true }));
});

test('r3 sticky staged objectives A→B→C→D never regress', () => {
  const rooms = createRooms();
  assert.equal(rooms.r3.objective, R3_OBJECTIVES.A);
  assert.equal(r3ObjectiveFor(0, false), R3_OBJECTIVES.A);
  // red+blue only still Stage A
  assert.equal(r3ObjectiveFor(COLOR_BITS.red | COLOR_BITS.blue, false), R3_OBJECTIVES.A);
  const afterGreen = COLOR_BITS.red | COLOR_BITS.blue | COLOR_BITS.green;
  assert.equal(r3ObjectiveFor(afterGreen, false), R3_OBJECTIVES.B);
  // vine without green must not skip — green gate first
  assert.equal(r3ObjectiveFor(COLOR_BITS.red | COLOR_BITS.blue, true), R3_OBJECTIVES.A);
  assert.equal(r3ObjectiveFor(afterGreen, true), R3_OBJECTIVES.C);
  assert.equal(r3ObjectiveFor(ALL_STOLEN, true), R3_OBJECTIVES.D);
  // ivory without vine stays at B (sticky — vine is the B→C gate)
  assert.equal(r3ObjectiveFor(ALL_STOLEN, false), R3_OBJECTIVES.B);
  // sign order = teaching order along traversal x
  const signs = rooms.r3.signs;
  assert.equal(signs.length, 5);
  for (let i = 1; i < signs.length; i++) {
    assert.ok(signs[i].x >= signs[i - 1].x - 20, `sign ${i} should follow traversal order`);
  }
  assert.match(signs[0].text, /viridian/i);
  assert.match(signs[1].text, /[Ss]prout/);
  assert.match(signs[2].text, /[Vv]ine/);
  assert.match(signs[3].text, /ivory/i);
  assert.match(signs[4].text, /[Ll]antern/);
});

test('r3 alternate-route geometry: north & south lines reach chasm', () => {
  const rooms = createRooms();
  const r3 = rooms.r3;
  const flags = abilityFlags(COLOR_BITS.red | COLOR_BITS.blue | COLOR_BITS.green);
  const chasm = r3.chasms[0];
  const westApproachY = chasm.y + chasm.h / 2;
  // North direct lane: wet-paint band then into divider gap (y≈6.4*T, top of open band)
  const northSamples = [
    [9 * 40, 5.8 * 40],
    [11 * 40, 6.4 * 40],
    [12.2 * 40, 6.6 * 40],
  ];
  for (const [nx, ny] of northSamples) {
    assert.ok(!hitsWall(r3, nx, ny, 12), `north lane wall-clear at (${nx},${ny})`);
    assert.ok(
      !blockedByHazards(r3, nx, ny, 12, flags, { vineGrown: false }),
      `north lane hazard-clear at (${nx},${ny})`
    );
  }
  // South cover/carpet lane samples, then rejoin mid gap at chasm
  const southSamples = [
    [7 * 40, 11.2 * 40],
    [10 * 40, 11 * 40],
    [11.5 * 40, 9.5 * 40],
    [12.2 * 40, 8.5 * 40],
  ];
  for (const [sx, sy] of southSamples) {
    assert.ok(!hitsWall(r3, sx, sy, 12), `south lane wall-clear at (${sx},${sy})`);
    assert.ok(
      !blockedByHazards(r3, sx, sy, 12, flags, { vineGrown: false }),
      `south lane hazard-clear at (${sx},${sy})`
    );
  }
  // Both lanes share the same chasm gate
  assert.ok(blockedByHazards(r3, chasm.x + 20, westApproachY, 12, flags, { vineGrown: false }));
  assert.ok(!blockedByHazards(r3, chasm.x + 20, westApproachY, 12, flags, { vineGrown: true }));
  // Alternate route assets present
  assert.ok(r3.covers.length >= 4, 'east+west covers for stealth decisions');
  assert.ok(r3.carpets?.length >= 1, 'south red-blind carpet alternate');
  assert.ok(r3.plants.length >= 3, 'south plant lane');
  assert.ok(r3.wetPaint.some((w) => w.y < 7 * 40), 'wet paint threatens north shortcut');
  assert.ok(r3.guards.find((g) => g.id === 'g3a').waypoints.length >= 3);
  assert.ok(r3.guards.find((g) => g.id === 'g3b').waypoints.length >= 3);
  // Two-way doors preserved
  assert.ok(r3.doors.some((d) => d.to === 'r2b'));
  assert.ok(r3.doors.some((d) => d.to === 'r4'));
});

test('hero pose states: r1 composition has painting, carpet, plants, decor', () => {
  const rooms = createRooms();
  const r1 = rooms.r1;
  assert.ok(r1.paintings.some((p) => p.color === 'red'));
  assert.ok(r1.carpets.length >= 1);
  assert.ok(r1.plants.length >= 2);
  assert.ok(r1.decor?.length >= 3);
  assert.ok(r1.guards.length >= 1);
  assert.equal(maskFromStateParam('full'), 0);
  assert.equal(maskFromStateParam('nored'), COLOR_BITS.red);
  assert.equal(maskFromStateParam('mono'), ALL_STOLEN);
});

test('adaptive score: each steal removes/detunes one layer; finale heartbeat; win restores ivory', () => {
  const full = scoreState(0);
  assert.equal(presentLayerIds(full).length, 4);
  for (const c of COLORS) {
    assert.equal(full.layers[c].present, true);
    assert.equal(full.layers[c].detuned, false);
    assert.equal(full.layers[c].role, LAYER_ROLES[c]);
    assert.equal(full.layers[c].gain, 1);
  }
  assert.equal(full.heartbeat, false);
  assert.equal(full.nearSilence, false);

  let mask = 0;
  const order = /** @type {const} */ (['red', 'blue', 'green', 'ivory']);
  for (let i = 0; i < order.length; i++) {
    mask = stealColor(mask, order[i]);
    const s = scoreState(mask);
    assert.equal(s.stolen, i + 1);
    assert.equal(s.layers[order[i]].present, false);
    assert.equal(s.layers[order[i]].detuned, true);
    assert.equal(s.layers[order[i]].detuneCents, -40);
    assert.equal(s.layers[order[i]].gain, 0);
    for (let j = i + 1; j < order.length; j++) {
      assert.equal(s.layers[order[j]].present, true);
    }
  }
  const finale = scoreState(ALL_STOLEN, { alarm: true });
  assert.equal(finale.nearSilence, true);
  assert.equal(finale.heartbeat, true);
  assert.ok(finale.heartbeatHz > 1);
  assert.equal(presentLayerIds(finale).length, 0);

  const won = scoreState(ALL_STOLEN, { win: true });
  assert.equal(won.restoredLayer, RESTORED_WIN_LAYER);
  assert.equal(won.layers.ivory.present, true);
  assert.equal(won.layers.ivory.restored, true);
  assert.equal(won.layers.ivory.detuned, false);
  assert.equal(won.layers.red.present, false);
  assert.equal(won.heartbeat, false);
  assert.equal(won.nearSilence, false);
  assert.deepEqual(presentLayerIds(won), ['ivory']);
});

test('curator captions map to title / each steal / alarm / win', () => {
  assert.equal(CURATOR_IDS.length, 7);
  assert.equal(captionIdFor('title'), 'title');
  assert.equal(captionIdFor('steal', 'red'), 'steal-red');
  assert.equal(captionIdFor('steal', 'blue'), 'steal-blue');
  assert.equal(captionIdFor('steal', 'green'), 'steal-green');
  assert.equal(captionIdFor('steal', 'ivory'), 'steal-ivory');
  assert.equal(captionIdFor('alarm'), 'alarm');
  assert.equal(captionIdFor('win'), 'win');
  for (const id of CURATOR_IDS) {
    assert.ok(curatorLine(id).length > 0, `missing line for ${id}`);
    assert.ok(CAPTION_DURATION[id] > 0, `missing duration for ${id}`);
  }
  assert.match(curatorLine('title'), /world forgets/i);
  assert.equal(parseCuratorManifest(null).size, 0);
  assert.equal(parseCuratorManifest({ available: [] }).size, 0);
  assert.equal(parseCuratorManifest({ available: ['title', 'nope'] }).has('title'), true);
  assert.equal(parseCuratorManifest({ available: ['title', 'nope'] }).has('nope'), false);
  assert.equal(parseCuratorManifest({ available: 'title' }).size, 0);
});

console.log(`\n${passed} tests passed.`);
