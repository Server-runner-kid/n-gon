import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const core = require('./mp-core.js');

test('lerpAngle takes shortest arc across +/- PI boundary', () => {
  const a = Math.PI - 0.1;
  const b = -Math.PI + 0.1;
  const mid = core.lerpAngle(a, b, 0.5);
  assert.ok(Math.abs(Math.abs(mid) - Math.PI) < 0.05, `expected near PI, got ${mid}`);
});

test('ClockSync keeps mapped timestamps monotonic and measures jitter without burst fast-forward', () => {
  const cs = core.createClockSync();
  const s1 = cs.push(1000, 1100);
  const s2 = cs.push(1025, 1126);
  const s3 = cs.push(1050, 1210); // network hiccup (+60ms late)
  const s4 = cs.push(1075, 1176); // caught up burst
  assert.ok(s2.t > s1.t);
  assert.ok(s3.t > s2.t);
  assert.ok(s4.t > s3.t);
  // Burst packet s4 at sender 1075 should still reflect ~25ms after s3's sender 1050, not compress backward
  assert.ok(s3.dev >= 50, `expected jitter spike measurement >= 50, got ${s3.dev}`);
  assert.ok(Math.abs((s4.t - s1.t) - 75) < 5, `expected ~75ms sender span, got ${s4.t - s1.t}`);
});

test('sampleHermite produces smooth velocity-informed midpoint between packets', () => {
  const buf = [
    { t: 100, x: 0, y: 0, vx: 10, vy: 0, a: 0 },
    { t: 128, x: 20, y: 0, vx: 10, vy: 0, a: Math.PI / 2 },
  ];
  const mid = core.sampleHermite(buf, 114, 14);
  assert.ok(Math.abs(mid.x - 10) < 0.5);
  assert.ok(Math.abs(mid.a - Math.PI / 4) < 0.01);
});

test('resolveByName prefers canonical names even when registry order shifts', () => {
  const guns = [{ name: 'shotgun' }, { name: 'minigun' }, { name: 'sword' }];
  const found = core.resolveByName(guns, 'sword');
  assert.equal(found.index, 2);
  assert.equal(found.name, 'sword');
  const caseInsensitive = core.resolveByName(guns, 'Minigun');
  assert.equal(caseInsensitive.index, 1);
  assert.equal(caseInsensitive.name, 'minigun');
  const byIndex = core.resolveByName(guns, 0);
  assert.equal(byIndex.name, 'shotgun');
});

test('classifyUpgrade enforces always-shared undefined/null/portal rules across both modes', () => {
  assert.deepEqual(core.classifyUpgrade('tech', { name: 'undefined', isLore: true }, false), {
    share: true,
    alwaysShared: true,
    reason: 'lore',
    name: 'undefined',
  });
  assert.deepEqual(core.classifyUpgrade('tech', { name: 'null', isLore: true }, false).alwaysShared, true);
  assert.equal(core.classifyUpgrade('field', { name: 'portal', isLoreField: true }, false).share, true);
  assert.equal(core.classifyUpgrade('level', { name: 'null' }, false).alwaysShared, true);

  // Junk tech never shares automatically
  assert.equal(core.classifyUpgrade('tech', { name: 'junk mod', isJunk: true }, true).share, false);

  // Normal guns/fields/tech respect shareMode toggle (both full kind and short codes)
  assert.equal(core.classifyUpgrade('gun', { name: 'sword' }, false).share, false);
  assert.equal(core.classifyUpgrade('gun', { name: 'sword' }, true).share, true);
  assert.equal(core.classifyUpgrade('g', { name: 'sword' }, false).share, false);
  assert.equal(core.classifyUpgrade('field', { name: 'plasma torch' }, false).share, false);
  assert.equal(core.classifyUpgrade('field', { name: 'plasma torch' }, true).share, true);
  assert.equal(core.classifyUpgrade('f', { name: 'portal' }, false).alwaysShared, true);
  assert.equal(core.classifyUpgrade('t', { name: 'undefined', isLore: true }, false).alwaysShared, true);
});

test('encodeLoadout and diffLoadout track weapon/field/flag/mod changes accurately', () => {
  const base = core.encodeLoadout({
    gun: 'shotgun',
    field: 'field emitter',
    guns: ['shotgun'],
    skin: { h: 180, s: 50, l: 70, alt: null },
    flags: { isHighPower: false },
    mods: { sword: { cfg: { dmg: 1 } } },
  });
  const same = core.diffLoadout(base, base);
  assert.equal(same.changed, false);

  const next = {
    ...base,
    gun: 'sword',
    field: 'plasma torch',
    flags: { isHighPower: true },
  };
  const diff = core.diffLoadout(base, next);
  assert.equal(diff.changed, true);
  assert.equal(diff.patch.gun, 'sword');
  assert.equal(diff.patch.field, 'plasma torch');
  assert.deepEqual(diff.patch.flags, { isHighPower: true });
  assert.equal(diff.patch.mods, undefined);
});

test('trimPacketBudget trims visuals first and keeps core player state intact', () => {
  const pkt = {
    t: 's',
    lc: 1,
    sq: 10,
    p: [100, 200, 0, 0, 0, 1],
    vm: new Array(20).fill([0, 'hold', 0, 0, 0, 0, 'X1,2;'.repeat(40)]),
    bp: new Array(200).fill(5),
    bl: new Array(80).fill(1),
    bk: [['b1', 1, 2, 0, 0, 0, 0], ['b2', 3, 4, 0, 0, 0, 0], ['b3', 5, 6, 0, 0, 0, 0], ['b4', 7, 8, 0, 0, 0, 0], ['b5', 9, 10, 0, 0, 0, 0]],
    mo: [['m1', 1, 2, 0, 0, 0, 1], ['m2', 1, 2, 0, 0, 0, 1]],
  };
  const droppedBk = [];
  const trimmed = core.trimPacketBudget(pkt, 450, { bk: (e) => droppedBk.push(e[0]) });
  assert.equal(trimmed, true);
  assert.ok(Array.isArray(pkt.p) && pkt.p.length === 6);
  assert.equal(pkt.bp, undefined);
  assert.ok(JSON.stringify(pkt).length <= 450);
});

test('packInviteToken and unpackInviteToken roundtrip WebRTC SDP tokens cleanly', () => {
  const sample = { k: 'offer', id: 'ngonmp-alex-123', name: 'alex', sdp: 'v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\n' };
  const token = core.packInviteToken(sample);
  assert.ok(token.startsWith('NGON1:'));
  assert.deepEqual(core.unpackInviteToken(token), sample);
  assert.equal(core.unpackInviteToken('bad-token'), null);
});

test('getModeConfig resolves all 6 multiplayer modes and defaults to coop', () => {
  assert.equal(core.MP_MODES.length, 6);
  assert.equal(core.getModeConfig('coop').knockdown, true);
  assert.equal(core.getModeConfig('pvp_arena').pvp, true);
  assert.equal(core.getModeConfig('tdm').teams, true);
  assert.equal(core.getModeConfig('boss_rush').knockdown, true);
  assert.equal(core.getModeConfig('race').independentExits, true);
  assert.equal(core.getModeConfig('los').knockdown, false);
  assert.equal(core.getModeConfig('unknown').id, 'coop');
});

test('computeDifficultyScaling scales mob health and count with player count only when enabled', () => {
  assert.deepEqual(core.computeDifficultyScaling(1, true), { players: 1, hpScale: 1, bossHpScale: 1, countScale: 1, extraPerSpawn: 0 });
  assert.deepEqual(core.computeDifficultyScaling(4, false), { players: 4, hpScale: 1, bossHpScale: 1, countScale: 1, extraPerSpawn: 0 });
  const scaled = core.computeDifficultyScaling(4, true);
  assert.equal(scaled.players, 4);
  assert.ok(scaled.countScale > 1.5);
  assert.ok(scaled.hpScale > 1.5);
  assert.ok(scaled.bossHpScale > 1.5);
  assert.ok(scaled.extraPerSpawn > 0);
});

test('parseChatCommand parses host commands and rejects plain chat messages', () => {
  assert.equal(core.parseChatCommand('hello squad'), null);
  assert.deepEqual(core.parseChatCommand('/tp Alex'), { cmd: 'tp', args: ['Alex'], raw: '/tp Alex' });
  assert.deepEqual(core.parseChatCommand('/seed 99123'), { cmd: 'seed', args: ['99123'], raw: '/seed 99123' });
  assert.deepEqual(core.parseChatCommand('/mode tdm'), { cmd: 'mode', args: ['tdm'], raw: '/mode tdm' });
  assert.deepEqual(core.parseChatCommand('/kick Griefer'), { cmd: 'kick', args: ['Griefer'], raw: '/kick Griefer' });
});

test('computeMatchPlacements ranks players accurately by mode rules', () => {
  const rows = [
    { id: 'a', name: 'Alpha', kills: 4, dmg: 1200, survived: true, lc: 3 },
    { id: 'b', name: 'Bravo', kills: 9, dmg: 900, survived: false, lc: 2 },
    { id: 'c', name: 'Charlie', kills: 9, dmg: 1600, survived: true, lc: 3 },
  ];
  const arena = core.computeMatchPlacements(rows, 'pvp_arena');
  assert.deepEqual(arena.map((r) => r.id), ['c', 'b', 'a']);
  const coop = core.computeMatchPlacements(rows, 'coop');
  assert.equal(coop[0].id, 'c');
});

test('trimPacketBudget strips kind>=10 flash VM frames first before trimming persistent visuals', () => {
  const baseOp = 'B;' + 'M0,0;'.repeat(55) + 'S';
  const flashOp = 'B;' + 'L1,1;'.repeat(60);
  const pkt = {
    t: 's',
    lc: 1,
    sq: 5,
    p: [0, 0],
    vm: [
      [0, 'hold', 0, 0, 0, 0, baseOp],
      [10, 'hold*', 0, 0, 0, 0, flashOp],
    ],
  };
  const cap = JSON.stringify({ t: 's', lc: 1, sq: 5, p: [0, 0], vm: [[0, 'hold', 0, 0, 0, 0, baseOp]] }).length + 10;
  const trimmed = core.trimPacketBudget(pkt, cap);
  assert.equal(trimmed, true);
  assert.equal(pkt.vm.length, 1);
  assert.equal(pkt.vm[0][0], 0);
});

test('smoothBlockTransform handles Matter bodies safely without NaN and normalizes av/va', () => {
  const matterBody = { position: { x: 100, y: 200 }, angle: 0.5, angularVelocity: 0.1 };
  const smoothed = core.smoothBlockTransform(matterBody, { x: 120, y: 210, a: 0.7, vx: 4, vy: -2, av: 0.2 }, 900);
  assert.equal(Number.isFinite(smoothed.x), true);
  assert.equal(Number.isFinite(smoothed.y), true);
  assert.equal(Number.isFinite(smoothed.a), true);
  assert.ok(smoothed.x > 100 && smoothed.x < 120);
  assert.ok(smoothed.y > 200 && smoothed.y < 210);
  assert.equal(smoothed.av, 0.2);
  assert.equal(smoothed.va, 0.2);

  // Supports legacy cur.va/va and snaps cleanly when current body position is NaN
  const fromNaN = core.smoothBlockTransform(
    { position: { x: Number.NaN, y: 50 }, angle: Number.NaN },
    { x: 400, y: 500, a: 1.2, vx: 0, vy: 0, va: 0.05 },
    900,
  );
  assert.equal(fromNaN.x, 400);
  assert.equal(fromNaN.y, 500);
  assert.equal(fromNaN.a, 1.2);
  assert.equal(fromNaN.av, 0.05);

  // Guards non-finite next target back to finite current coords without NaN propagation
  const badNext = core.smoothBlockTransform(matterBody, { x: Number.NaN, y: 220, a: Number.NaN }, 900);
  assert.equal(badNext.x, 100);
  assert.equal(badNext.y, 200);
  assert.equal(badNext.a, 0.5);
});

test('isValidFxColor accepts hsl/hsla/rgb/rgba/hex/named colors and rejects unsafe values', () => {
  assert.equal(core.isValidFxColor('hsla(120, 100%, 50%, 0.4)'), true);
  assert.equal(core.isValidFxColor('hsl(240, 80%, 60%)'), true);
  assert.equal(core.isValidFxColor('rgba(255, 110, 0, 0.5)'), true);
  assert.equal(core.isValidFxColor('#ff6b6b'), true);
  assert.equal(core.isValidFxColor('cyan'), true);
  assert.equal(core.isValidFxColor(''), false);
  assert.equal(core.isValidFxColor('url(javascript:alert(1))'), false);
});

test('enqueueExplosionFx coalesces dense sparks and preserves large blasts under throttling cap', () => {
  const q = [];
  // Two nearby small sparks coalesce instead of multiplying packets
  assert.equal(core.enqueueExplosionFx(q, [100, 100, 14, 'rgba(255,0,0,0.4)', 8], 10), q);
  assert.equal(core.enqueueExplosionFx(q, [110, 108, 18, 'rgba(255,0,0,0.4)', 10], 10), q);
  assert.equal(q.length, 1);
  assert.equal(q[0][2], 18);
  assert.equal(q[0][4], 10);

  // Fill remaining slots with small sparks, then push a big blast -> smallest spark evicted
  for (let i = 0; i < 9; i++) {
    core.enqueueExplosionFx(q, [200 + i * 60, 200, 12 + i, '#f00', 8], 10);
  }
  assert.equal(q.length, 10);

  core.enqueueExplosionFx(q, [900, 500, 140, 'hsla(30,100%,55%,0.7)', 18], 10);
  assert.equal(q.length, 10);
  assert.ok(q.some((item) => item[2] === 140), 'Large explosion should replace smallest micro-spark');
  assert.equal(q.some((item) => item[2] === 12), false, 'Smallest spark should be evicted first');
});

const terrain = require('./destructible-terrain.js');

test('destructibleTerrain merges intact rectangular sub-blocks into one seamless boundary loop without interior borders', () => {
  const mkMockPath = () => {
    const ops = [];
    return {
      ops,
      moveTo(x, y) { ops.push(['M', x, y]); },
      lineTo(x, y) { ops.push(['L', x, y]); },
      closePath() { ops.push(['Z']); },
    };
  };

  // Intact 3x2 grid -> exactly 1 outer loop (4 corners, 0 interior lines)
  const intactGroup = {
    cols: 3,
    rows: 2,
    xs: new Float64Array([0, 64, 128, 192]),
    ys: new Float64Array([0, 64, 128]),
    alive: new Uint8Array([1, 1, 1, 1, 1, 1]),
    brokenCount: 0,
  };
  const p1 = mkMockPath();
  terrain._test.appendRectGroupLoops(p1, intactGroup);
  const closes1 = p1.ops.filter((o) => o[0] === 'Z').length;
  assert.equal(closes1, 1, 'Intact subdivided wall must produce exactly one seamless outer outline');
  assert.equal(p1.ops.length, 5); // M + 3 L + Z

  // Remove center tile in 3x3 grid -> outer loop + inner hole loop = 2 closed paths, still zero interior grid seams
  const holeGroup = {
    cols: 3,
    rows: 3,
    xs: new Float64Array([0, 64, 128, 192]),
    ys: new Float64Array([0, 64, 128, 192]),
    alive: new Uint8Array([
      1, 1, 1,
      1, 0, 1,
      1, 1, 1,
    ]),
    brokenCount: 1,
  };
  const p2 = mkMockPath();
  terrain._test.appendRectGroupLoops(p2, holeGroup);
  const closes2 = p2.ops.filter((o) => o[0] === 'Z').length;
  assert.equal(closes2, 2, 'Ring of 8 intact tiles around 1 broken center tile must trace outer + inner loop only');

  // Fully destroyed wall -> 0 loops
  const emptyGroup = { ...holeGroup, alive: new Uint8Array(9), brokenCount: 9 };
  const p3 = mkMockPath();
  terrain._test.appendRectGroupLoops(p3, emptyGroup);
  assert.equal(p3.ops.length, 0);
});

test('destructibleTerrain clipPolyToBox clips sloped polygon to tile bounds cleanly', () => {
  const tri = [{ x: 0, y: 100 }, { x: 200, y: 0 }, { x: 200, y: 100 }];
  const clipped = terrain._test.clipPolyToBox(tri, 100, 0, 200, 100);
  assert.ok(clipped.length >= 3);
  for (const pt of clipped) {
    assert.ok(pt.x >= 99.9 && pt.x <= 200.1);
    assert.ok(pt.y >= -0.1 && pt.y <= 100.1);
  }
});

test('normalizePvpDamage enforces tactical 5-8s TTK across rapid, standard, and heavy weapons with burst throttling', () => {
  const rapid = core.normalizePvpDamage(12, 'minigun', { ttkMult: 1, recentWindowDmg: 0 });
  const std = core.normalizePvpDamage(12, 'shotgun', { ttkMult: 1, recentWindowDmg: 0 });
  const heavy = core.normalizePvpDamage(90, 'hollow purple', { ttkMult: 1, recentWindowDmg: 0 });

  assert.equal(rapid.weaponType, 'rapid');
  assert.equal(std.weaponType, 'standard');
  assert.equal(heavy.weaponType, 'heavy');
  assert.ok(rapid.dmg > 0 && rapid.dmg < std.dmg);
  assert.ok(std.dmg < heavy.dmg);
  assert.ok(heavy.dmg <= 0.22, 'Single heavy hit cannot one-shot full-HP player');

  // Sliding burst cap throttling
  const soft = core.normalizePvpDamage(90, 'harpoon', { ttkMult: 1, recentWindowDmg: 0.10 });
  assert.equal(soft.throttled, true);
  assert.ok(soft.dmg < heavy.dmg);

  const capped = core.normalizePvpDamage(90, 'harpoon', { ttkMult: 1, recentWindowDmg: 0.25 });
  assert.equal(capped.throttled, true);
  assert.equal(capped.dmg, 0);

  // 2.0x TTK multiplier halves single-shot damage
  const slowTtk = core.normalizePvpDamage(90, 'hollow purple', { ttkMult: 2.0, recentWindowDmg: 0 });
  assert.ok(Math.abs(slowTtk.dmg - heavy.dmg * 0.5) < 0.002);
});

test('sanitizeModeSettings, sanitizeBans, and isItemBanned validate bounds and match case-insensitively', () => {
  const st = core.sanitizeModeSettings({
    gunPicks: 99,
    fieldPicks: -2,
    techPicks: 6,
    scoreLimit: 25,
    matchSeconds: 10,
    respawnMs: 5000,
    pvpTtkMultiplier: 3.5,
    bossWaves: 8,
    losShrinkSpeed: 0.1,
    destructibleTerrain: false,
  });
  assert.equal(st.gunPicks, 8);
  assert.equal(st.fieldPicks, 0);
  assert.equal(st.techPicks, 6);
  assert.equal(st.scoreLimit, 25);
  assert.equal(st.matchSeconds, 60);
  assert.equal(st.respawnMs, 5000);
  assert.equal(st.pvpTtkMultiplier, 2.0);
  assert.equal(st.bossWaves, 8);
  assert.equal(st.losShrinkSpeed, 0.5);
  assert.equal(st.destructibleTerrain, false);

  const bans = core.sanitizeBans({
    gun: ['Minigun', 'minigun', '  shotgun  ', ''],
    field: ['Wormhole', 42],
    tech: ['piezoelectricity'],
    class: ['Gojo'],
  });
  assert.deepEqual(bans.gun, ['Minigun', 'shotgun']);
  assert.equal(core.isItemBanned(bans, 'gun', 'MINIGUN'), true);
  assert.equal(core.isItemBanned(bans, 'g', 'Shotgun'), true);
  assert.equal(core.isItemBanned(bans, 'field', 'wormhole'), true);
  assert.equal(core.isItemBanned(bans, 'tech', 'piezoelectricity'), true);
  assert.equal(core.isItemBanned(bans, 'class', 'gojo'), true);
  assert.equal(core.isItemBanned(bans, 'gun', 'laser'), false);
});

test('enqueueNativeFx validates kind/color/coords, coalesces dense glows, and enforces cap', () => {
  const q = [];
  // Reject invalid kinds & unsafe colors
  core.enqueueNativeFx(q, ['fx', 'unknown', 10, 20, 40, 0, '#fff', 12], 12);
  core.enqueueNativeFx(q, ['fx', 'burst', 10, 20, 40, 0, 'javascript:alert(1)', 12], 12);
  assert.equal(q.length, 0);

  // Valid small glow coalesces within 24px of same color
  core.enqueueNativeFx(q, ['fx', 'glow', 100, 100, 20, 0, '#ef4444', 10], 12);
  core.enqueueNativeFx(q, ['fx', 'glow', 110, 108, 30, 0, '#ef4444', 18], 12);
  assert.equal(q.length, 1);
  assert.equal(q[0][4], 30);
  assert.equal(q[0][7], 18);

  // Beam descriptor preserves endpoints and enforces cap
  for (let i = 0; i < 15; i++) {
    core.enqueueNativeFx(q, ['fx', 'beam', i * 50, 0, 8, 0, '#38bdf8', 12, i * 50 + 200, 40], 10);
  }
  assert.equal(q.length, 10);
  assert.equal(q[9][1], 'beam');
  assert.equal(q[9].length, 10);
});

test('isNearAnyPoint checks squared radius against finite player positions', () => {
  const pts = [{ x: 100, y: 100 }, { x: 4000, y: 200 }];
  assert.equal(core.isNearAnyPoint(2400, 100, pts, 2500), true);
  assert.equal(core.isNearAnyPoint(3900, 400, pts, 2500), true);
  assert.equal(core.isNearAnyPoint(2000, 3000, pts, 2500), false);
  assert.equal(core.isNearAnyPoint(Number.NaN, 100, pts, 2500), false);
});

test('filterPeerStateSlice filters far mobs/blocks/bullets beyond 2500px while preserving bosses, held blocks, player VM/ephemera, and sparse full ticks', () => {
  const peerPos = { x: 0, y: 0 };
  const pkt = {
    t: 's',
    lc: 2,
    sq: 44,
    p: [10, 20, 0, 0, 0, 1],
    mo: [
      [1, 300, 400, 0, 0, 0, 1],       // near
      [2, 3200, 0, 0, 0, 0, 1],        // far regular mob -> filtered
      [3, -4000, 500, 0, 0, 0, 1],     // far boss -> kept via bossIds
    ],
    bk: [
      ['b1', 5000, 2000, 0, 0, 0, 0],  // x=500, y=200 (10x quantized) -> near
      ['b2', 35000, 0, 0, 0, 0, 0],    // x=3500 -> far -> filtered
      ['b3', -35000, 0, 0, 0, 0, 0],   // x=-3500 -> held/mover -> kept via keepBlockIds
    ],
    bl: [
      200, 100, 8, 0, 0, 1, 0, 10,     // near bullet
      3100, 0, 8, 0, 0, 1, 0, 10,      // far bullet -> filtered
    ],
    bp: [
      150, 50, 0, 1, 3, 140, 40, 160, 50, 140, 60,     // near poly bullet
      3200, 50, 0, 1, 3, 3190, 40, 3210, 50, 3190, 60, // far poly bullet -> filtered
    ],
    vm: [
      [0, 'hold', 3600, 0, 0, 0, 'M0,0;'],      // baseKind=0 (player skin/hold) -> always kept
      [1, 'b0', 200, 50, 0, 0, 'M0,0;'],        // baseKind=1 near -> kept
      [1, 'b1', 3300, 50, 0, 0, 'M0,0;'],       // baseKind=1 far -> filtered
      [12, 'ep*', 3300, 50, 0, 0, 'M0,0;'],     // baseKind=2 (ephemera) -> kept
    ],
  };

  const sliced = core.filterPeerStateSlice(pkt, peerPos, {
    radius: 2500,
    sparse: false,
    bossIds: new Set([3]),
    keepBlockIds: new Set(['b3']),
  });
  assert.notEqual(sliced, pkt);
  assert.deepEqual(sliced.mo.map((e) => e[0]), [1, 3]);
  assert.deepEqual(sliced.bk.map((e) => e[0]), ['b1', 'b3']);
  assert.equal(sliced.bl.length, 8);
  assert.equal(sliced.bl[0], 200);
  assert.equal(sliced.bp.length, 11);
  assert.equal(sliced.bp[0], 150);
  assert.deepEqual(sliced.vm.map((e) => e[1]), ['hold', 'b0', 'ep*']);

  // Original pkt stays unmutated for other peers
  assert.equal(pkt.mo.length, 3);
  assert.equal(pkt.bk.length, 3);

  // Sparse tick keeps full mo & bk while still trimming far bl/bp/vm bullets
  const sparse = core.filterPeerStateSlice(pkt, peerPos, {
    radius: 2500,
    sparse: true,
    bossIds: new Set([3]),
    keepBlockIds: new Set(['b3']),
  });
  assert.equal(sparse.mo.length, 3);
  assert.equal(sparse.bk.length, 3);
  assert.equal(sparse.bl.length, 8);

  // Zero-copy fast path when everything is within range
  const allNear = {
    t: 's',
    mo: [[1, 100, 100]],
    bk: [['b1', 1000, 1000]],
    bl: [50, 50, 5, 0, 0, 1, 0, 5],
    vm: [[0, 'hold', 0, 0, 0, 0, 'M0,0;']],
  };
  assert.equal(core.filterPeerStateSlice(allNear, peerPos, { radius: 2500 }), allNear);
});

test('destructibleTerrain isPlayerNearTile guards local player and living same-level multiplayer teammates', () => {
  const prevWindow = globalThis.window;
  const prevPlayer = globalThis.player;
  const prevM = globalThis.m;
  try {
    const tile = {
      bounds: { min: { x: 1000, y: 500 }, max: { x: 1064, y: 564 } },
      position: { x: 1032, y: 532 },
    };
    globalThis.player = { position: { x: -5000, y: -5000 } };
    globalThis.m = { alive: true };
    globalThis.window = {
      ngonMP: {
        S: { inGame: true, solo: false, lc: 2 },
        peers: new Map([
          ['dead-near', { cur: { x: 1030, y: 530 }, dead: true, lc: 2 }],
          ['other-level', { cur: { x: 1030, y: 530 }, dead: false, lc: 1 }],
          ['far-peer', { cur: { x: 1600, y: 530 }, dead: false, lc: 2 }],
        ]),
      },
    };
    assert.equal(terrain._test.isPlayerNearTile(tile, 260), false);

    // Living teammate on same level whose center (y + yOff) is within 260px pauses regen
    globalThis.window.ngonMP.peers.set('near-peer', {
      cur: { x: 1200, y: 480 },
      yOff: 49,
      dead: false,
      lc: 2,
    });
    assert.equal(terrain._test.isPlayerNearTile(tile, 260), true);

    // Local player dead should NOT falsely block far away, while living teammate still blocks
    globalThis.m.alive = false;
    assert.equal(terrain._test.isPlayerNearTile(tile, 260), true);

    // Neither near once peer moves out
    globalThis.window.ngonMP.peers.delete('near-peer');
    assert.equal(terrain._test.isPlayerNearTile(tile, 260), false);
  } finally {
    globalThis.window = prevWindow;
    globalThis.player = prevPlayer;
    globalThis.m = prevM;
  }
});

test('destructibleTerrain assigns deterministic tileIds across resets and resolves network break/restore via spatial fallback', () => {
  const prevMap = globalThis.map;
  const prevBody = globalThis.body;
  const prevEngine = globalThis.engine;
  const prevComposite = globalThis.Composite;
  const prevBodies = globalThis.Bodies;
  const prevMatter = globalThis.Matter;
  const prevCat = globalThis.cat;
  const prevWindow = globalThis.window;
  try {
    const mkWall = (x, y, w, h) => ({
      isStatic: true,
      position: { x, y },
      bounds: { min: { x: x - w / 2, y: y - h / 2 }, max: { x: x + w / 2, y: y + h / 2 } },
      vertices: [
        { x: x - w / 2, y: y - h / 2 },
        { x: x + w / 2, y: y - h / 2 },
        { x: x + w / 2, y: y + h / 2 },
        { x: x - w / 2, y: y + h / 2 },
      ],
      parts: [null],
      collisionFilter: { category: 1, mask: 1 },
    });

    const w1 = mkWall(200, 300, 48, 48);
    globalThis.map = [w1];
    globalThis.body = [];
    globalThis.engine = { world: {} };
    globalThis.Composite = {
      add() {},
      remove() {},
      allBodies() { return globalThis.map; },
    };
    globalThis.Bodies = {
      rectangle(x, y, w, h, opts) { return Object.assign(mkWall(x, y, w, h), opts || {}); },
    };
    globalThis.Matter = {
      Composite: globalThis.Composite,
      Bodies: globalThis.Bodies,
      Body: { setStatic() {}, setPosition() {}, setVelocity() {}, setAngularVelocity() {} },
    };
    globalThis.cat = { map: 1, body: 2, bullet: 4, player: 8, mob: 16 };
    globalThis.window = {};

    // First initLevel after prior state resets nextTileSeq deterministically to T_1
    terrain.initLevel();
    const firstId = w1.tileId || globalThis.map[0].tileId;
    assert.equal(firstId, 'T_1');

    // Re-init on another client/reset produces the exact same T_1 ID (no levelSeq prefix drift)
    const w2 = mkWall(200, 300, 48, 48);
    globalThis.map = [w2];
    terrain.initLevel();
    assert.equal(w2.tileId || globalThis.map[0].tileId, 'T_1');

    // Network break with drifted ID falls back by spatial coordinates (cx, cy) within 72px
    const events = [];
    terrain.setListeners({
      onBreak: (...args) => events.push(['break', ...args]),
      onRestore: (...args) => events.push(['restore', ...args]),
    });
    const okBreak = terrain.applyNetworkBreak('T_999', 15000, 210, 305);
    assert.equal(okBreak, true);
    assert.equal(terrain.isTileBroken('T_1'), true);
    assert.equal(events.length, 0, 'fromNetwork break should not echo back to listeners');

    // Network restore also resolves by spatial fallback
    const okRestore = terrain.applyNetworkRestore('T_999', 210, 305);
    assert.equal(okRestore, true);
    assert.equal(terrain.isTileBroken('T_1'), false);
    assert.equal(events.length, 0, 'fromNetwork restore should not echo back to listeners');

    terrain.setListeners({});
    terrain.reset(false);
  } finally {
    globalThis.map = prevMap;
    globalThis.body = prevBody;
    globalThis.engine = prevEngine;
    globalThis.Composite = prevComposite;
    globalThis.Bodies = prevBodies;
    globalThis.Matter = prevMatter;
    globalThis.cat = prevCat;
    globalThis.window = prevWindow;
  }
});

const mobile = require('./mobile-controls.js');

test('mobileControls normalizes settings, auto-scales for phones/tablets, and clamps drag positions', () => {
  const def = mobile.defaultSettings();
  assert.equal(def.mode, 'auto');
  assert.equal(def.floatingStick, true);
  assert.equal(def.size, 1.0);
  assert.equal(def.opacity, 0.82);
  assert.ok(def.layouts.landscape.fire && def.layouts.portrait.fire);
  assert.ok(def.layouts.landscape.joystick && def.layouts.portrait.joystick);

  const norm = mobile.normalizeSettings({
    mode: 'invalid-mode',
    floatingStick: false,
    size: 9.5,
    opacity: 0.05,
    layouts: {
      landscape: { fire: { xPct: 2.5, yPct: -1 } },
      portrait: {},
    },
  });
  assert.equal(norm.mode, 'auto');
  assert.equal(norm.floatingStick, false);
  assert.equal(norm.size, 1.4);
  assert.equal(norm.opacity, 0.25);
  assert.equal(norm.layouts.landscape.fire.xPct, 0.97);
  assert.equal(norm.layouts.landscape.fire.yPct, 0.03);
  assert.ok(norm.layouts.portrait.joystick.xPct > 0);

  assert.equal(mobile.isPortrait(390, 844), true);
  assert.equal(mobile.isPortrait(844, 390), false);

  const phoneScale = mobile.computeAutoFitScale(667, 375, 1.0);
  const tabletScale = mobile.computeAutoFitScale(1024, 768, 1.0);
  assert.ok(phoneScale >= 0.65 && phoneScale <= 1.55);
  assert.ok(tabletScale > phoneScale);

  const clamped = mobile.clampControlCenter(-20, 9999, 32, 32, 800, 400);
  assert.ok(clamped.cx >= 36);
  assert.ok(clamped.cy <= 364);
});

test('mp-core enqueueNativeFx deduplicates repeated enemy beams while retaining distinct beams', () => {
  const queue = [];
  core.enqueueNativeFx(queue, ['fx', 'beam', 100, 200, 4, 0, '#ff0044', 10, 500, 200]);
  core.enqueueNativeFx(queue, ['fx', 'beam', 101, 201, 4, 0, '#ff0044', 14, 501, 200]);
  core.enqueueNativeFx(queue, ['fx', 'beam', 100, 340, 6, 0, '#00ccff', 10, 500, 340]);
  assert.equal(queue.length, 2);
  assert.equal(queue[0][7], 14);
});

test('destructibleTerrain emits and applies wall and block cracks without echo loops and exports crack snapshots', () => {
  const prevMap = globalThis.map;
  const prevBody = globalThis.body;
  const prevEngine = globalThis.engine;
  const prevComposite = globalThis.Composite;
  const prevBodies = globalThis.Bodies;
  const prevMatter = globalThis.Matter;
  const prevCat = globalThis.cat;
  const prevWindow = globalThis.window;

  try {
    const mkWall = (x, y, w, h) => ({
      isStatic: true,
      position: { x, y },
      bounds: { min: { x: x - w / 2, y: y - h / 2 }, max: { x: x + w / 2, y: y + h / 2 } },
      vertices: [
        { x: x - w / 2, y: y - h / 2 },
        { x: x + w / 2, y: y - h / 2 },
        { x: x + w / 2, y: y + h / 2 },
        { x: x - w / 2, y: y + h / 2 },
      ],
      parts: [null],
      collisionFilter: { category: 1, mask: 1 },
    });
    const mkBlock = (x, y, w, h) => ({
      isStatic: false,
      mass: 2,
      area: w * h,
      position: { x, y },
      bounds: { min: { x: x - w / 2, y: y - h / 2 }, max: { x: x + w / 2, y: y + h / 2 } },
      vertices: [
        { x: x - w / 2, y: y - h / 2 },
        { x: x + w / 2, y: y - h / 2 },
        { x: x + w / 2, y: y + h / 2 },
        { x: x - w / 2, y: y + h / 2 },
      ],
      parts: [null],
      collisionFilter: { category: 2, mask: 3 },
    });

    const w1 = mkWall(220, 260, 48, 48);
    const b1 = mkBlock(340, 260, 44, 44);
    globalThis.map = [w1];
    globalThis.body = [b1];
    globalThis.engine = { world: {} };
    globalThis.Composite = { add() {}, remove() {}, allBodies() { return globalThis.map; } };
    globalThis.Bodies = { rectangle(x, y, w, h, opts) { return Object.assign(mkWall(x, y, w, h), opts || {}); } };
    globalThis.Matter = { Composite: globalThis.Composite, Bodies: globalThis.Bodies, Body: { setStatic() {}, setPosition() {}, setVelocity() {}, setAngularVelocity() {} } };
    globalThis.cat = { map: 1, body: 2, bullet: 4, player: 8, mob: 16 };
    globalThis.window = {};

    terrain.initLevel();
    const tileObj = globalThis.map[0];
    const tId = tileObj.tileId;

    const wallCracks = [];
    const blockCracks = [];
    terrain.setListeners({
      onCrack: (...args) => wallCracks.push(args),
      onBlockCrack: (...args) => blockCracks.push(args),
    });

    terrain.damageTile(tileObj, 0.35, { x: 224, y: 256 }, 9, { seed: 4242 });
    terrain.damageBlock(b1, 0.25, { x: 342, y: 258 }, { seed: 7373 });
    assert.equal(wallCracks.length, 1);
    assert.equal(wallCracks[0][0], tId);
    assert.equal(blockCracks.length, 1);
    assert.equal(blockCracks[0][0], b1);

    const snap = terrain.exportCrackState();
    assert.ok(snap.length >= 1 && snap[0][0] === tId);

    // Network cracks apply cleanly without re-emitting to listeners
    assert.equal(terrain.applyNetworkCrack(tId, 220, 260, 228, 262, 0.4, 0.5, 9911), true);
    assert.equal(terrain.applyNetworkBlockCrack(b1, 338, 262, 0.4, 0.5, 8822), true);
    assert.equal(wallCracks.length, 1);
    assert.equal(blockCracks.length, 1);

    // Reset + applyCrackState restores wall cracks deterministically
    terrain.setListeners({});
    terrain.reset(false);
    globalThis.map = [mkWall(220, 260, 48, 48)];
    terrain.initLevel();
    terrain.applyCrackState(snap);
    assert.ok(terrain.exportCrackState().length >= 1);
  } finally {
    terrain.setListeners({});
    terrain.reset(false);
    globalThis.map = prevMap;
    globalThis.body = prevBody;
    globalThis.engine = prevEngine;
    globalThis.Composite = prevComposite;
    globalThis.Bodies = prevBodies;
    globalThis.Matter = prevMatter;
    globalThis.cat = prevCat;
    globalThis.window = prevWindow;
  }
});

test('mobileControls stick range, analog vector, v3 non-overlapping layouts, and fullscreen fallback', () => {
  const def = mobile.defaultSettings();
  assert.equal(def.stickRadius, 28);
  assert.equal(def.layoutVersion, 3);

  // Next/Prev Gun buttons are removed from CONTROL_SPECS and default layouts
  const specIds = new Set(mobile.CONTROL_SPECS.map((s) => s.id));
  assert.equal(specIds.has('prevGun'), false);
  assert.equal(specIds.has('nextGun'), false);
  assert.equal('prevGun' in def.layouts.landscape, false);
  assert.equal('nextGun' in def.layouts.landscape, false);

  // Untouched v1 and v2 layouts upgrade cleanly to v3 defaults; custom layouts stay preserved without removed keys
  const upgradedV1 = mobile.normalizeSettings({
    stickRadius: 120,
    layouts: {
      landscape: { fire: { xPct: 0.885, yPct: 0.72 }, altFire: { xPct: 0.765, yPct: 0.79 }, nextGun: { xPct: 0.8, yPct: 0.3 } },
      portrait: {},
    },
  });
  assert.equal(upgradedV1.stickRadius, 64);
  assert.equal(upgradedV1.layoutVersion, 3);
  assert.equal(upgradedV1.layouts.landscape.fire.xPct, mobile.getDefaultLayouts().landscape.fire.xPct);
  assert.equal(upgradedV1.layouts.landscape.jump.yPct, mobile.getDefaultLayouts().landscape.jump.yPct);
  assert.equal('nextGun' in upgradedV1.layouts.landscape, false);

  const upgradedV2 = mobile.normalizeSettings({
    layoutVersion: 2,
    layouts: {
      landscape: { fire: { xPct: 0.900, yPct: 0.74 }, jump: { xPct: 0.910, yPct: 0.49 }, altFire: { xPct: 0.790, yPct: 0.62 } },
      portrait: {},
    },
  });
  assert.equal(upgradedV2.layouts.landscape.jump.yPct, mobile.getDefaultLayouts().landscape.jump.yPct);
  assert.equal(upgradedV2.layouts.landscape.fire.yPct, mobile.getDefaultLayouts().landscape.fire.yPct);

  const customLayout = mobile.normalizeSettings({
    layoutVersion: 2,
    layouts: {
      landscape: { fire: { xPct: 0.81, yPct: 0.55 }, jump: { xPct: 0.91, yPct: 0.80 }, prevGun: { xPct: 0.7, yPct: 0.3 } },
      portrait: {},
    },
  });
  assert.equal(customLayout.layouts.landscape.fire.xPct, 0.81);
  assert.equal('prevGun' in customLayout.layouts.landscape, false);

  // Analog stick vector deadzone + max clamping + proportional speed
  const deadVec = mobile.computeStickVector(2, 0, 28);
  assert.equal(deadVec.moveX, 0);
  const midVec = mobile.computeStickVector(15, 0, 28);
  assert.ok(midVec.moveX > 0.3 && midVec.moveX < 0.75);
  const maxVec = mobile.computeStickVector(180, 0, 28);
  assert.ok(Math.abs(maxVec.kx - 28) < 0.01);
  assert.equal(maxVec.moveX, 1);

  // Verify zero button overlap in both landscape (844x390) and portrait (390x844) defaults
  const layouts = mobile.getDefaultLayouts();
  for (const [orient, vw, vh] of [['landscape', 844, 390], ['portrait', 390, 844]]) {
    const lay = layouts[orient];
    const scale = mobile.computeAutoFitScale(vw, vh, 1.0);
    const ids = Object.keys(lay).filter((k) => k !== 'joystick');
    const dims = {
      fire: [76, 76], altFire: [64, 64], field: [70, 70], jump: [78, 78],
      crouch: [50, 50], pickup: [52, 52], ping: [48, 42],
      pause: [54, 36], chat: [50, 36], fullscreen: [48, 36], testing: [50, 36],
    };
    assert.equal('prevGun' in lay, false);
    assert.equal('nextGun' in lay, false);
    // Jump is the bottom-right primary thumb anchor directly below Fire
    assert.ok(lay.jump.yPct > lay.fire.yPct, `${orient} jump must sit below fire`);
    assert.ok(lay.jump.xPct >= 0.85 && lay.jump.yPct >= 0.80, `${orient} jump must sit in bottom-right corner`);

    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = lay[ids[i]], b = lay[ids[j]];
        const [aw, ah] = dims[ids[i]], [bw, bh] = dims[ids[j]];
        const dx = Math.abs(a.xPct * vw - b.xPct * vw);
        const dy = Math.abs(a.yPct * vh - b.yPct * vh);
        const overlapX = (aw + bw) * 0.5 * scale - dx;
        const overlapY = (ah + bh) * 0.5 * scale - dy;
        assert.ok(overlapX <= 0 || overlapY <= 0, `${orient} overlap between ${ids[i]} and ${ids[j]}`);
      }
    }
    // Check paired action proximity: fire & altFire next to jump, pickup & field side-by-side
    assert.ok(Math.hypot((lay.fire.xPct - lay.jump.xPct) * vw, (lay.fire.yPct - lay.jump.yPct) * vh) < 160);
    assert.ok(Math.hypot((lay.altFire.xPct - lay.jump.xPct) * vw, (lay.altFire.yPct - lay.jump.yPct) * vh) < 170);
    assert.ok(Math.hypot((lay.pickup.xPct - lay.field.xPct) * vw, (lay.pickup.yPct - lay.field.yPct) * vh) < 100);
  }

  // Pseudo-fullscreen fallback when native requestFullscreen is unavailable
  const prevDoc = globalThis.document;
  try {
    const classes = new Set();
    globalThis.document = {
      fullscreenElement: null,
      documentElement: {},
      body: {
        classList: {
          toggle(cls, on) { if (on) classes.add(cls); else classes.delete(cls); },
          contains(cls) { return classes.has(cls); },
        },
      },
    };
    mobile.triggerFullscreen();
    assert.equal(mobile.isPseudoFullscreen(), true);
    assert.equal(classes.has('ngon-pseudo-fullscreen'), true);
    mobile.triggerFullscreen();
    assert.equal(mobile.isPseudoFullscreen(), false);
    assert.equal(classes.has('ngon-pseudo-fullscreen'), false);
  } finally {
    globalThis.document = prevDoc;
  }
});

test('touch hotbar supports instant pointerdown switching, duplicate click suppression, and always-tappable HUD styling', () => {
  const overhaulSrc = fs.readFileSync(path.join(repoRoot, 'js/ui-overhaul.js'), 'utf8');
  const indexSrc = fs.readFileSync(path.join(repoRoot, 'js/index.js'), 'utf8');
  const simSrc = fs.readFileSync(path.join(repoRoot, 'js/simulation.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(repoRoot, 'style.css'), 'utf8');

  // Overhaul hotbar switches on pointerdown, stops propagation, flashes active slot, and dedupes synthetic click
  assert.match(overhaulSrc, /dom\.hotbar\.addEventListener\("pointerdown"/);
  assert.match(overhaulSrc, /lastHotbarPointerSwitchMs\s*=\s*Date\.now\(\)/);
  assert.match(overhaulSrc, /Date\.now\(\)\s*-\s*lastHotbarPointerSwitchMs\s*<\s*450/);
  assert.match(overhaulSrc, /#ui-zone-hotbar\s*\{[\s\S]*?pointer-events:\s*auto;\s*\n\s*touch-action:\s*manipulation;/);
  assert.match(overhaulSrc, /hotbar:\s*dimFactor\(t\s*-\s*lastHotbarWakeMs,\s*4\.5,\s*0\.65\)/);
  assert.match(overhaulSrc, /\.ui-hb-slot\.is-tap-flash/);

  // Vanilla #guns supports pointerdown swap, deduplicates synthetic click, and preserves tap flash on HUD refresh
  assert.match(indexSrc, /gunsEl\.addEventListener\("pointerdown"/);
  assert.match(indexSrc, /lastGunsPointerSwitchMs\s*=\s*Date\.now\(\)/);
  assert.match(indexSrc, /Date\.now\(\)\s*-\s*lastGunsPointerSwitchMs\s*<\s*450/);
  assert.match(simSrc, /_gunsTapFlashId/);
  assert.match(simSrc, /is-tap-flash/);
  assert.match(cssSrc, /#guns\s*>\s*div\.is-tap-flash/);
  assert.match(cssSrc, /touch-action:\s*manipulation;/);
});

test('Roblox-style dynamic joystick scales anchor with stickRadius, lets knob go out further, and pulls anchor behind finger', () => {
  // 1) Stick Range scales the starting anchor (anchorR & baseDiam) while knobMaxR reaches much further out
  const rSmall = mobile.computeStickRadii(20, 1.0);
  const rDef = mobile.computeStickRadii(28, 1.0);
  const rLarge = mobile.computeStickRadii(60, 1.0);
  assert.ok(rLarge.baseDiam > rDef.baseDiam && rDef.baseDiam > rSmall.baseDiam, 'stickRadius directly sizes starting anchor base');
  assert.equal(rDef.anchorR, 28);
  assert.ok(rDef.knobMaxR > rDef.anchorR * 1.8, `actual stick extends well past anchor ring (${rDef.knobMaxR} vs ${rDef.anchorR})`);

  // 2) Full movement input engages at anchorR while visual knob continues traveling out to knobMaxR
  const extended = mobile.computeStickVector(54, 0, rDef.anchorR, rDef.knobMaxR);
  assert.equal(extended.moveX, 1);
  assert.ok(Math.abs(extended.kx - 54) < 0.01, `knob travels past anchorR=28 out to 54 (got ${extended.kx})`);

  const far = mobile.computeStickVector(200, 0, rDef.anchorR, rDef.knobMaxR);
  assert.equal(far.moveX, 1);
  assert.ok(Math.abs(far.kx - rDef.knobMaxR) < 0.01, `knob extends out to full knobMaxR=${rDef.knobMaxR}`);

  // 3) Dynamic anchor stays planted within knobMaxR and only nudges subtly near touch start beyond follow threshold
  const stay = mobile.computeDynamicAnchor(100, 300, 145, 300, rDef.anchorR, rDef.knobMaxR, true, 100, 300);
  assert.equal(stay.originX, 100);
  assert.equal(stay.dx, 45);

  const follow = mobile.computeDynamicAnchor(100, 300, 240, 300, rDef.anchorR, rDef.knobMaxR, true, 100, 300, { minX: 24, maxX: 500, minY: 24, maxY: 366 });
  assert.ok(follow.originX > 100, 'anchor nudges slightly forward when thumb drags far beyond knobMaxR');
  assert.ok((follow.originX - 100) <= Math.round(rDef.anchorR * 0.78) + 0.01, `anchor drift stays tightly bounded near starting point (drift=${follow.originX - 100})`);

  // Fixed/anchored mode does NOT slide origin
  const fixed = mobile.computeDynamicAnchor(100, 300, 240, 300, rDef.anchorR, rDef.knobMaxR, false, 100, 300);
  assert.equal(fixed.originX, 100);

  // 4) Dynamic zone captures lower-left movement touches while leaving right aim open
  assert.equal(mobile.isPointInDynamicStickZone(70, 330, 110, 280, 844, 390, 28, 1.0), true);
  assert.equal(mobile.isPointInDynamicStickZone(580, 250, 110, 280, 844, 390, 28, 1.0), false);
});

test('desktop HUD stays full-size in original positions across small windows while only mobile enables ngon-mobile-hud', () => {
  // Desktop laptop with mouse + touchscreen (pointer: fine & hover: hover, maxTouchPoints > 0) stays desktop until real touch
  assert.equal(mobile.detectTouchDevice({
    navigator: { maxTouchPoints: 10 },
    ontouchstart: null,
    matchMedia: (q) => ({ matches: q === '(pointer: fine)' || q === '(hover: hover)' || q === '(any-pointer: coarse)' }),
  }), false);

  // Mobile phone/tablet (pointer: coarse) is detected as mobile
  assert.equal(mobile.detectTouchDevice({
    navigator: { maxTouchPoints: 5 },
    matchMedia: (q) => ({ matches: q === '(pointer: coarse)' }),
  }), true);

  const overhaulSrc = fs.readFileSync(path.join(repoRoot, 'js/ui-overhaul.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(repoRoot, 'style.css'), 'utf8');
  const mobileSrc = fs.readFileSync(path.join(repoRoot, 'js/mobile-controls.js'), 'utf8');

  // isMobileHud must NOT trigger purely from window.innerWidth/innerHeight thresholds on desktop/iframes
  assert.doesNotMatch(overhaulSrc, /window\.innerWidth\s*<=\s*920\s*\|\|\s*window\.innerHeight\s*<=\s*540/);
  assert.match(overhaulSrc, /root\.ngonMobile\.isEnabled\(\)/);
  assert.match(mobileSrc, /classList\.toggle\("ngon-mobile-hud",\s*isEnabled\(\)\)/);

  // Vanilla HUD shrinking (#health scale 0.72, #guns compact, #text-log top-right) must be scoped to body.ngon-mobile-hud
  assert.match(cssSrc, /body\.ngon-mobile-hud\s+#health,[\s\S]*?transform:\s*scale\(0\.72\)/);
  assert.match(cssSrc, /body\.ngon-mobile-hud\s+#text-log\s*\{/);
});



