import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import modBalance from './mod-balance.js';
const {
  pickChainTargets,
  computeGlaiveBounceDmg,
  computeCryoSplinters,
  evalWhipGeometry,
  calcTetherForce,
  calcResonanceStandingWave,
  calcVortexSuction,
  calcQuantumCollapse,
  calcFlailKinematics,
  WEAPON_TECH_MAP,
  ALL_WEAPON_KEYS,
  ALL_FIELD_KEYS,
  verifyWeaponUpgradesCoverage,
} = modBalance;

test('all 65 mod, cursed technique, and class weapons have at least 3 dedicated upgrades', () => {
  assert.equal(ALL_WEAPON_KEYS.length, 65);
  const res = verifyWeaponUpgradesCoverage(ALL_WEAPON_KEYS);
  assert.equal(res.ok, true, `Missing upgrades for: ${res.missing.join(', ')}`);
  for (const w of ALL_WEAPON_KEYS) {
    assert.ok(WEAPON_TECH_MAP[w].length >= 3, `Expected at least 3 upgrades for ${w}`);
  }
});

test('all 13 mod and class fields are registered in canonical field list', () => {
  assert.equal(ALL_FIELD_KEYS.length, 13);
  assert.ok(ALL_FIELD_KEYS.includes('phase-shift field'));
  assert.ok(ALL_FIELD_KEYS.includes('polarity field'));
  assert.ok(ALL_FIELD_KEYS.includes('entropy field'));
  assert.ok(ALL_FIELD_KEYS.includes('resonance field'));
  assert.ok(ALL_FIELD_KEYS.includes('stasis field'));
  assert.ok(ALL_FIELD_KEYS.includes('casual dodge'));
  assert.ok(ALL_FIELD_KEYS.includes('shutter gate'));
  assert.ok(ALL_FIELD_KEYS.includes('positional play'));
  assert.ok(ALL_FIELD_KEYS.includes('transform'));
  assert.ok(ALL_FIELD_KEYS.includes('laser eyes'));
  assert.ok(ALL_FIELD_KEYS.includes('ki ascension'));
});

test('pickChainTargets selects closest ray hit and chains nearby unblocked mobs with falloff', () => {
  const mobs = [
    { alive: true, radius: 22, position: { x: 200, y: 0 } },
    { alive: true, radius: 20, position: { x: 340, y: 20 } },
    { alive: true, radius: 20, position: { x: 480, y: 40 } },
    { alive: true, radius: 20, position: { x: 1200, y: 40 } },
  ];
  const hits = pickChainTargets({ x: 0, y: 0 }, { x: 600, y: 0 }, mobs, {
    maxJumps: 3,
    jumpRange: 200,
    falloff: 0.78,
  });
  assert.equal(hits.length, 3);
  assert.equal(hits[0].mob, mobs[0]);
  assert.equal(hits[0].mult, 1);
  assert.equal(hits[1].mob, mobs[1]);
  assert.ok(Math.abs(hits[1].mult - 0.78) < 1e-6);
  assert.equal(hits[2].mob, mobs[2]);
  assert.ok(Math.abs(hits[2].mult - 0.78 * 0.78) < 1e-6);
});

test('computeGlaiveBounceDmg caps bonus at +60% when Elastic Edge is active', () => {
  assert.equal(computeGlaiveBounceDmg(5, 3, false), 5);
  assert.ok(Math.abs(computeGlaiveBounceDmg(5, 2, true) - 6.2) < 1e-6);
  assert.ok(Math.abs(computeGlaiveBounceDmg(5, 10, true) - 8) < 1e-6);
});

test('computeCryoSplinters creates centered 3-splinter cone', () => {
  const splinters = computeCryoSplinters({ x: 100, y: 50 }, 0, 3, 0.5);
  assert.equal(splinters.length, 3);
  assert.ok(Math.abs(splinters[0].angle - (-0.25)) < 1e-6);
  assert.ok(Math.abs(splinters[1].angle - 0) < 1e-6);
  assert.ok(Math.abs(splinters[2].angle - 0.25) < 1e-6);
});

test('evalWhipGeometry peaks reach and opens crack window at midpoint', () => {
  const mid = evalWhipGeometry({ x: 0, y: 0 }, 0, 0.5, 290, 1);
  const start = evalWhipGeometry({ x: 0, y: 0 }, 0, 0.05, 290, 1);
  assert.equal(mid.isCrackWindow, true);
  assert.equal(start.isCrackWindow, false);
  assert.ok(mid.len > start.len);
  assert.equal(mid.pts.length, 7);
});

test('calcTetherForce scales with distance exceeding rest length up to maxForce', () => {
  const p1 = { x: 0, y: 0 };
  const p2 = { x: 200, y: 0 };
  const slack = calcTetherForce(p1, p2, 250, 0.1, 20);
  assert.equal(slack.fx, 0);
  assert.equal(slack.tension, 0);

  const taut = calcTetherForce(p1, p2, 100, 0.1, 20);
  assert.ok(taut.fx > 5);
  assert.ok(taut.tension <= 1.0);
});

test('calcResonanceStandingWave generates evenly spaced harmonic nodes', () => {
  const nodes = calcResonanceStandingWave({ x: 0, y: 0 }, 0, 400, 4);
  assert.equal(nodes.length, 4);
  assert.equal(nodes[0].x, 100);
  assert.equal(nodes[3].x, 400);
  assert.ok(nodes[0].amplitude > nodes[3].amplitude);
});

test('calcVortexSuction pulls toward center with quadratic falloff', () => {
  const v = { x: 300, y: 0 };
  const close = calcVortexSuction(v, { x: 280, y: 0 }, 150, 10);
  const far = calcVortexSuction(v, { x: 170, y: 0 }, 150, 10);
  const outOfRange = calcVortexSuction(v, { x: 100, y: 0 }, 150, 10);

  assert.equal(outOfRange.inRange, false);
  assert.equal(outOfRange.fx, 0);
  assert.equal(close.inRange, true);
  assert.equal(far.inRange, true);
  assert.ok(close.fx > far.fx);
});

test('calcQuantumCollapse returns valid states and respects probability bias', () => {
  const biased = calcQuantumCollapse(42, true);
  assert.ok(['shock', 'frost', 'hyperslug'].includes(biased.type));
  assert.ok(biased.dmgMult >= 1.25);

  const normal = calcQuantumCollapse(1, false);
  assert.ok(['standard', 'shock', 'frost', 'hyperslug'].includes(normal.type));
});

test('calcFlailKinematics constructs smooth continuous chain segments', () => {
  const flail = calcFlailKinematics({ x: 0, y: 0 }, 0, Math.PI * 0.5, 120, 4);
  assert.equal(flail.segs.length, 4);
  assert.ok(flail.head.x > 0);
});




function createGameSandbox() {
  const emitted = [];
  const elements = new Map();
  const makeEl = (tag = 'div') => {
    const el = {
      tagName: String(tag).toUpperCase(),
      id: '',
      className: '',
      innerHTML: '',
      textContent: '',
      value: '',
      checked: false,
      style: {},
      dataset: {},
      children: [],
      attributes: new Map(),
      classList: {
        _set: new Set(),
        add(...cls) { for (const c of cls) this._set.add(c); },
        remove(...cls) { for (const c of cls) this._set.delete(c); },
        toggle(c, force) {
          if (force === undefined) {
            if (this._set.has(c)) { this._set.delete(c); return false; }
            this._set.add(c); return true;
          }
          if (force) { this._set.add(c); return true; }
          this._set.delete(c); return false;
        },
        contains(c) { return this._set.has(c); },
      },
      appendChild(child) { this.children.push(child); child.parentElement = this; return child; },
      remove() {},
      querySelector() { return makeEl('div'); },
      querySelectorAll() { return []; },
      closest() { return null; },
      after() {},
      focus() {},
      setAttribute(k, v) { this.attributes.set(k, v); },
      hasAttribute(k) { return this.attributes.has(k); },
      addEventListener() {},
      dispatchEvent() {},
      getContext() {
        return {
          save() {}, restore() {}, setTransform() {}, clearRect() {},
          beginPath() {}, closePath() {}, clip() {}, roundRect() {}, moveTo() {}, lineTo() {}, arc() {}, ellipse() {},
          quadraticCurveTo() {}, rect() {}, fillRect() {}, strokeRect() {}, fillText() {}, strokeText() {},
          fill() {}, stroke() {}, translate() {}, rotate() {}, scale() {}, setLineDash() {},
          createRadialGradient() { return { addColorStop() {} }; },
          createLinearGradient() { return { addColorStop() {} }; },
          measureText() { return { width: 20 }; },
          getTransform() { return {}; },
        };
      },
      get firstChild() { return this.children[0] || null; },
    };
    return el;
  };
  const bodyEl = makeEl('body');
  const headEl = makeEl('head');
  const doc = {
    body: bodyEl,
    head: headEl,
    fullscreenElement: null,
    createElement(tag) { return makeEl(tag); },
    getElementById(id) {
      if (!elements.has(id)) {
        const el = makeEl('div');
        el.id = id;
        elements.set(id, el);
      }
      return elements.get(id);
    },
  };

  const ctx = makeEl('canvas').getContext('2d');
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;

  const store = new Map();
  const storage = {
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
  };

  const simulation = {
    cycle: 100,
    delta: 16.666,
    paused: false,
    isPaused: false,
    isChoosing: false,
    onTitlePage: false,
    difficulty: 2,
    difficultyMode: 2,
    difficultyOptions: {
      isHalfDamage: true,
      isMobTier23: true,
      isMobTier4: false,
      isSecondBoss: false,
      isNextTierMobs: false,
      isDoubleMobs: false,
      isStrongerConstraints: false,
      isDoubleDamageTaken: false,
      isExtraDoubleDamageTaken: false,
    },
    g: 0.0024,
    zoom: 1,
    accelScale: 1,
    healScale: 1,
    isTimeSkipping: false,
    drawTime: 8,
    drawList: [],
    ephemera: [],
    playerDmgColor: 'rgba(255,0,0,0.4)',
    removeEphemera(item) {
      const idx = this.ephemera.indexOf(item);
      if (idx !== -1) this.ephemera.splice(idx, 1);
    },
    runEphemera() {
      for (let i = this.ephemera.length - 1; i >= 0; i--) {
        if (this.ephemera[i] && typeof this.ephemera[i].do === 'function') this.ephemera[i].do();
      }
    },
    mouseInGame: { x: 250, y: 0 },
    levelsCleared: 0,
    startGame() {},
    drawCircle() {},
    inGameConsole() {},
    makeTextLog() {},
    makeGunHUD() {},
    updateGunHUD() {},
    switchGun() {
      if (typeof sandbox.b !== 'undefined' && sandbox.b.inventory.length > 0) {
        sandbox.b.activeGun = sandbox.b.inventory[sandbox.b.inventoryGun] ?? sandbox.b.inventory[0];
      }
    },
    updateTechHUD() {},
    updateHealthBar() {},
    energyGenGraphic() {},
    dmgNumbers() {},
  };

  const peers = [];
  const ngonMP = {
    S: { id: 'p1', inGame: true, solo: false, isHost: true },
    ghosts: new Map(),
    getPeers() { return peers; },
    emit(ch, ev, data) { emitted.push({ ch, ev, data }); },
    registerSync() {},
    setState() {},
  };

  const input = {
    fire: false,
    altFire: false,
    field: false,
    pickup: false,
    up: false,
    down: false,
    left: false,
    right: false,
    key: { fire: 'KeyF', altFire: 'KeyR', field: 'Space', pickup: 'KeyG', pause: 'KeyP' },
  };

  const sandbox = {
    window: null,
    globalThis: null,
    document: doc,
    localStorage: storage,
    navigator: { userAgent: 'node' },
    performance: { now: () => 1000 },
    requestAnimationFrame() { return 1; },
    setTimeout,
    clearTimeout,
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    console,
    Math,
    Map,
    Set,
    Array,
    Object,
    Number,
    String,
    Boolean,
    JSON,
    Infinity,
    NaN,
    addEventListener() {},
    removeEventListener() {},
    KeyboardEvent: class KeyboardEvent { constructor(t, o) { this.type = t; Object.assign(this, o); } },
    simulation,
    body: [],
    cons: [],
    consBB: [],
    powerUp: [],
    map: [],
    cat: { map: 1, player: 2, bullet: 4, mobBullet: 8, mob: 16, body: 32, mobShield: 64 },
    color: { bullet: '#000', mobBullet: '#000', block: '#444' },
    level: { onLevel: 0, levelsCleared: 0, levels: ['test'], isSlowBots: false, isReducedRegen: 1, exit: { x: 0, y: 0 }, isLineOfSight: true },
    levelEditor: { isActive: false, isInvincible: false },
    localSettings: { isTrainingNotAttempted: true, isHideHUD: false, showDmgNumbers: true, loreCount: 0 },
    lore: { techCount: 0 },
    build: { unPauseGrid() {}, populateGrid() {} },
    saveGame: { clearAutosave() {} },
    mouseMove: { lock() {}, unlock() {} },
    canvas: { width: 1280, height: 720 },
    input,
    ctx,
    ngonMP,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  vm.runInContext(fs.readFileSync('lib/matter.min.js', 'utf8'), sandbox, { filename: 'lib/matter.min.js' });
  vm.runInContext(`
    var { Engine, World, Bodies, Body, Composite, Constraint, Query, Vector, Vertices, Bounds, Collision } = Matter;
    var engine = Engine.create();
    Math.seed = 12345;
    Math.seededRandom = function (min = 0, max = 1) {
      Math.seed = (Math.seed * 9301 + 49297) % 233280;
      return min + (Math.seed / 233280) * (max - min);
    };
    function seededShuffle(array) {
      var currentIndex = array.length, temporaryValue, randomIndex;
      while (0 !== currentIndex) {
        randomIndex = Math.floor(Math.seededRandom(0, currentIndex));
        currentIndex -= 1;
        temporaryValue = array[currentIndex];
        array[currentIndex] = array[randomIndex];
        array[randomIndex] = temporaryValue;
      }
      return array;
    }
    function vertexCollision(v1, v1End, domains, minHitDistance2 = 0) {
      let best = { x: null, y: null, dist2: Infinity, who: null, v1: null, v2: null };
      const rayX = v1End.x - v1.x;
      const rayY = v1End.y - v1.y;
      const rayMinX = v1.x < v1End.x ? v1.x : v1End.x;
      const rayMaxX = v1.x > v1End.x ? v1.x : v1End.x;
      const rayMinY = v1.y < v1End.y ? v1.y : v1End.y;
      const rayMaxY = v1.y > v1End.y ? v1.y : v1End.y;
      for (let j = 0; j < domains.length; j++) {
        let domain = domains[j];
        for (let i = 0; i < domain.length; ++i) {
          const bounds = domain[i].bounds;
          if (!bounds || rayMaxX < bounds.min.x || bounds.max.x < rayMinX || rayMaxY < bounds.min.y || bounds.max.y < rayMinY) continue;
          if (domain[i].mob && !domain[i].alive) continue;
          let vertices = domain[i].vertices;
          if (!vertices || !vertices.length) continue;
          const len = vertices.length - 1;
          for (let k = 0; k <= len; k++) {
            const pA = vertices[k];
            const pB = vertices[k === len ? 0 : k + 1];
            const edgeX = pB.x - pA.x;
            const edgeY = pB.y - pA.y;
            const denominator = edgeY * rayX - edgeX * rayY;
            if (denominator !== 0) {
              const offsetY = v1.y - pA.y;
              const offsetX = v1.x - pA.x;
              const a = (edgeX * offsetY - edgeY * offsetX) / denominator;
              const b = (rayX * offsetY - rayY * offsetX) / denominator;
              if (!(a > 0 && a < 1 && b > 0 && b < 1)) continue;
              const x = v1.x + a * rayX;
              const y = v1.y + a * rayY;
              const dx = v1.x - x;
              const dy = v1.y - y;
              const dist2 = dx * dx + dy * dy;
              if (dist2 >= minHitDistance2 && dist2 < best.dist2) {
                best = { x, y, dist2, who: domain[i], v1: pA, v2: pB };
              }
            }
          }
        }
      }
      return best;
    }
  `, sandbox);

  for (const file of [
    'js/query-ray-any.js',
    'js/mod-balance.js',
    'js/immersion-mods.js',
    'js/mods.js',
    'js/player.js',
    'js/powerup.js',
    'js/tech.js',
    'js/bullet.js',
    'js/mob.js',
    'js/spawn.js',
    'js/modmenu.js',
  ]) {
    vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
  }
  vm.runInContext('Object.assign(globalThis, { m, powerUp, powerUps, tech, b, bullet, mob, mobs, spawn });', sandbox);

  sandbox.map.push(sandbox.Bodies.rectangle(800, 0, 80, 600, { isStatic: true }));
  sandbox.m.setFillColors();
  sandbox.m.spawn();
  vm.runInContext('Object.assign(globalThis, { player, playerBody, playerHead });', sandbox);
  sandbox.Body.setPosition(sandbox.player, { x: 0, y: 0 });
  sandbox.m.pos = sandbox.player.position;
  sandbox.m.alive = true;
  sandbox.tech.healMaxEnergyBonus = 0;
  sandbox.tech.resetAllTech();
  sandbox.b.zeroBotCount();
  sandbox.m.setField(0);
  sandbox.m.setMaxHealth();
  sandbox.m.energy = sandbox.m.maxEnergy || 1;
  sandbox.b.setFireMethod();
  sandbox.spawn.setMobTypeSpawnOrder();

  const makeMockMob = (x = 0, y = 0, radius = 22, fill = '#999') => ({
    alive: true,
    isBoss: false,
    isMobBullet: false,
    isStatic: false,
    radius,
    mass: 4,
    health: 1,
    damageReduction: 1,
    fill,
    position: { x, y },
    positionPrev: { x, y },
    velocity: { x: 0, y: 0 },
    speed: 0,
    force: { x: 0, y: 0 },
    status: [],
    vertices: [
      { x: x - radius, y: y - radius },
      { x: x + radius, y: y - radius },
      { x: x + radius, y: y + radius },
      { x: x - radius, y: y + radius },
    ],
    seePlayer: { yes: false, recall: 0, position: { x: 0, y: 0 } },
    damageCalls: 0,
    dmgTotal: 0,
    damage(d) {
      this.damageCalls += 1;
      this.lastDmg = d;
      this.dmgTotal += d;
      this.health = Math.max(0, this.health - d);
      if (this.health <= 0.01) this.alive = false;
    },
    foundPlayer() {},
    locatePlayer() {},
    checkStatus() {},
    seePlayerCheck() {},
    attraction() {},
    do() {},
    replace() {},
  });

  const stepFrame = (steps = 1) => {
    for (let s = 0; s < steps; s++) {
      sandbox.simulation.cycle++;
      sandbox.m.cycle++;
      sandbox.b.altFire();
      sandbox.b.doPersistentGuns();
      sandbox.mobs.loop();
      sandbox.mobs.drawModOverlays();
      sandbox.tech.loopModTechs();
      sandbox.tech.drawModTechWorld();
      sandbox.m.classSystem.tick();
      sandbox.m.classSystem.draw();
      sandbox.simulation.runEphemera();
      sandbox.tech.drawModTechHUD();
      sandbox.m.classSystem.drawHUD();
      sandbox.window.NMM.world();
    }
  };

  return {
    sandbox,
    NM: sandbox.window.NMM,
    m: sandbox.m,
    b: sandbox.b,
    tech: sandbox.tech,
    mobs: sandbox.mobs,
    spawn: sandbox.spawn,
    simulation,
    player: sandbox.player,
    input,
    mobsList: sandbox.mob,
    bodiesList: sandbox.body,
    powerUpList: sandbox.powerUp,
    bulletsList: sandbox.bullet,
    peers,
    emitted,
    makeMockMob,
    stepFrame,
  };
}

test('control configuration maps right-click to altFire and removes right-click from field', () => {
  const indexJs = fs.readFileSync('js/index.js', 'utf8');
  const html = fs.readFileSync('index.html', 'utf8');
  const titleJs = fs.readFileSync('js/title.js', 'utf8');

  assert.match(indexJs, /altFire:\s*false/);
  assert.match(indexJs, /altFire:\s*"KeyR"/);
  assert.match(indexJs, /if\s*\(e\.button === 2\)\s*\{\s*input\.altFire = false;/);
  assert.match(indexJs, /if\s*\(e\.button === 2\)\s*\{\s*input\.altFire = true;/);
  assert.doesNotMatch(indexJs, /if\s*\(e\.button === 2\)\s*\{\s*input\.field/);

  assert.match(titleJs, /"altFire"/);
  assert.match(titleJs, /event\.button === 2[\s\S]*titlePage\.press\("altFire"/);

  assert.match(html, /<th>ALT FIRE<\/th>[\s\S]*?<td id='key-alt-fire' class='key-input'>R<\/td>[\s\S]*?<td class='key-used'>MouseRight<\/td>/);
  assert.doesNotMatch(html, /id="splash-mouse"/);
  assert.doesNotMatch(html, /<th>FIELD<\/th>[\s\S]*?MouseRight/);
});

test('Mod Menu removes left sidebar, uses 2-column grid, combines More Player Content with 4 sections, and toggles 36 Weapons mods in one section', () => {
  const modmenuJs = fs.readFileSync('js/modmenu.js', 'utf8');
  assert.doesNotMatch(modmenuJs, /\.nmm-rail/);
  assert.match(modmenuJs, /\.nmm-list\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(modmenuJs, /\.nmm-row\.is-open\{grid-column:1\/-1\}/);
  assert.match(modmenuJs, /\.nmm-sub\.is-sub-open\{grid-column:1\/-1\}/);

  const env = createGameSandbox();
  const { NM } = env;
  const mpc = NM.packById.more_player_content;
  assert.ok(mpc, 'more_player_content pack should exist');
  assert.deepEqual(Array.from(mpc.sections.map((s) => s.title)), ['Techs', 'Fields', 'Weapons', 'Classes']);
  assert.equal(mpc.sections.map((s) => s.id).join(','), 'tech,fields,weapons,classes');

  const weaponMods = NM.mods.filter((x) => x.cat === 'weapons');
  assert.equal(weaponMods.length, 36, 'expected 30 custom weapons + base_altfire + 5 cursed techniques');
  assert.ok(NM.byId.base_altfire, 'base_altfire mod should be registered in weapons');

  NM._setPackAllSub(mpc, true, 'weapons');
  assert.equal(weaponMods.every((x) => x.sel), true);

  NM.selectPack('more_player_content', true, true);
  assert.equal(mpc.sel, true);
  assert.equal(NM.CLASS_ITEMS.every((c) => NM.isClassEnabled(c.id)), true);
  NM.byId.class_skins.cfg.cls_tank = false;
  assert.equal(NM.isClassEnabled('tank'), false);
  assert.equal(NM.isClassEnabled('medic'), true);
});

test('all 35 modded weapons execute fire, right-click altFire, tick, and draw safely', () => {
  const env = createGameSandbox();
  const { NM, b, input, mobsList, makeMockMob, stepFrame } = env;
  NM.selectPack('more_player_content', true, true);
  NM.applySelection();

  const CLASS_EXCLUSIVE_ABILITIES = new Set([
    'reversal red', 'blue', 'hollow purple', 'unlimited void',
    'normal punch', 'consecutive normal punches', 'serious punch', 'serious sneeze',
    'pachinko ball', 'slot spin', 'riichi reach', 'idle death gamble',
    "knight's gambit", 'baby magnus gambit', "bishop's diagonal", "rook's castle", 'checkmate',
    'cannon', 'treads', 'barrage', 'siege mode',
    'stop distracting me!', 'you should watch the sindarov vs gukesh game!', 'stalemate', 'free will is a illusion', 'i hate chess',
    'ki blast', 'kamehameha', 'instant transmission', 'spirit bomb',
  ]);
  for (const key of ALL_WEAPON_KEYS.filter((k) => !CLASS_EXCLUSIVE_ABILITIES.has(k))) {
    assert.equal(NM.isWeaponEnabled(key), true, `weapon mod for ${key} should be active`);
    mobsList.length = 0;
    mobsList.push(makeMockMob(160, 0), makeMockMob(340, 20));
    NM.giveGun(key);
    const gun = b.guns.find((g) => g.name === key);
    assert.ok(gun, `gun ${key} should be registered`);
    assert.equal(gun.isNativeModGun, true, `gun ${key} should be native in bullet.js`);

    gun.fire();
    input.altFire = false;
    stepFrame(1);

    input.altFire = true;
    stepFrame(1);
    input.altFire = false;
    stepFrame(4);
  }
});

test('Frost Lance performs close-range melee thrust/lunge while Crossbow shoots long-range bolts', () => {
  const env = createGameSandbox();
  const { NM, b, bulletsList, input, mobsList, makeMockMob, stepFrame } = env;
  NM.select('cryo_lance', true, true);
  NM.select('chrono_crossbow', true, true);
  NM.applySelection();

  const closeMob = makeMockMob(200, 0, 22);
  closeMob.health = 25;
  const farMob = makeMockMob(700, 0, 22);
  farMob.health = 25;
  mobsList.push(closeMob, farMob);

  NM.giveGun('frost lance');
  const cryoGun = b.guns.find((g) => g.name === 'frost lance');
  cryoGun.fire();
  assert.ok(cryoGun._s.t > 0, 'frost lance should start a melee thrust timer');
  assert.equal(bulletsList.length, 0, 'frost lance must not launch projectile javelins on primary fire');
  stepFrame(16);
  assert.ok(closeMob.dmgTotal > 0, 'frost lance thrust should hit close-range mob');
  assert.equal(closeMob.isSlowed, true, 'frost lance thrust should chill close-range mob');
  assert.equal(farMob.dmgTotal, 0, 'frost lance melee thrust must not reach far 700px mob');

  // Right-click Glacial Lunge
  input.altFire = true; stepFrame(1); input.altFire = false;
  assert.equal(cryoGun._s.lunge, true, 'frost lance right-click should activate Glacial Lunge');

  // Crossbow fires long-range traveling bolts and collapses domes on right-click
  NM.giveGun('crossbow');
  const chronoIdx = b.guns.findIndex((g) => g.name === 'crossbow');
  const chronoGun = b.guns[chronoIdx];
  b.inventoryGun = b.inventory.indexOf(chronoIdx);
  env.simulation.switchGun();
  chronoGun.fire();
  assert.equal(chronoGun._s.bolts.length, 1);
  assert.ok(chronoGun._s.bolts[0].vx >= 35, 'crossbow should launch high-velocity long-range bolt');
  stepFrame(15);
  assert.ok(chronoGun._s.zones.length >= 1, 'crossbow bolt impact should deploy slow-time zone');

  input.altFire = true; stepFrame(1); input.altFire = false;
  stepFrame(1);
  assert.equal(chronoGun._s.zones.length, 0, 'crossbow right-click should immediately collapse active domes');
});

test('Tether uses Left=Side A / Right=Side B, slams mobs/blocks, and safely pulls multiplayer peers', () => {
  const env = createGameSandbox();
  const { NM, sandbox, b, input, mobsList, bodiesList, peers, emitted, makeMockMob, stepFrame } = env;
  NM.select('bio_tether', true, true);
  NM.applySelection();
  NM.giveGun('tether');
  const btGun = b.guns.find((g) => g.name === 'tether');

  // Mob at x=120, dynamic block at x=220
  const mobTarget = makeMockMob(120, 0, 24);
  mobTarget.health = 50;
  mobTarget.mass = 5;
  const blockTarget = sandbox.Bodies.rectangle(220, 0, 50, 50, { isStatic: false, mass: 6 });
  mobsList.push(mobTarget);
  bodiesList.push(blockTarget);

  // Left-click fires Side A
  btGun.fire();
  assert.equal(btGun._s.darts[0].side, 'A');
  stepFrame(4);
  assert.equal(btGun._s.targetA, mobTarget);

  // Clear mob out of ray path or place block closer to test Side B attaching to block
  mobTarget.position.y = 200;
  stepFrame(20);
  input.altFire = true;
  stepFrame(1);
  input.altFire = false;
  const dartB = btGun._s.darts.find((d) => d.side === 'B');
  assert.ok(dartB, 'right-click should shoot Side B dart');

  stepFrame(8);
  assert.ok(btGun._s.targetB && btGun._s.targetB._body === blockTarget, 'Side B dart should latch onto physics block');
  assert.ok(btGun._s.tetherT > 0, 'active tether should engage between mob and block');

  // Step tether ticks until slam collision occurs
  mobTarget.position = { x: 205, y: 0 };
  const dmgBeforeSlam = mobTarget.dmgTotal;
  stepFrame(1);
  assert.ok(mobTarget.dmgTotal > dmgBeforeSlam + 4, 'mob-to-block tether slam should inflict balanced mass-weighted crush damage (> 2.6 base)');

  // Test peer-safe pull: Side A on peer, Side B on wall/mob => emits tetherPull and deals 0 damage to peer
  mobsList.length = 0;
  bodiesList.length = 0;
  emitted.length = 0;
  let peerDamaged = false;
  peers.push({
    id: 'p2', name: 'Ally', alive: true, dead: false, paused: false,
    cur: { x: 160, y: 0, vx: 0, vy: 0 },
    damage() { peerDamaged = true; },
  });

  btGun.fire(); // Side A hits peer at x=160
  stepFrame(6);
  assert.ok(btGun._s.targetA && btGun._s.targetA.isPeerAnchor && btGun._s.targetA.id === 'p2');

  // Right-click Side B toward wall at x=800 (move peer aside temporarily so ray passes)
  peers[0].cur.y = -120;
  stepFrame(20);
  input.altFire = true; stepFrame(1); input.altFire = false;
  stepFrame(25);
  assert.ok(btGun._s.targetB && btGun._s.targetB.isWallAnchor, 'Side B should anchor to wall');
  const pullEvs = emitted.filter((e) => e.ev === 'tetherPull');
  assert.ok(pullEvs.length > 0 && pullEvs[0].data.to === 'p2', 'tether should emit safe tetherPull impulse for peer');
  assert.equal(peerDamaged, false, 'tether must never inflict damage on multiplayer allies');
});

test('Base Weapons Alt Fire handles all 12 core n-gon guns safely on right-click', () => {
  const env = createGameSandbox();
  const { NM, b, sandbox, input, mobsList, bulletsList, makeMockMob, stepFrame } = env;
  NM.select('base_altfire', true, true);
  NM.applySelection();

  mobsList.push(makeMockMob(180, 0, 22));
  const droneBody = sandbox.Bodies.circle(40, 0, 8, { isDrone: true });
  const expBody = sandbox.Bodies.circle(60, 0, 8, { explodeRad: 80, endCycle: 500 });
  expBody.do = () => {};
  const mineBody = sandbox.Bodies.circle(80, 0, 8, { bulletType: 'mine', isArmed: false, endCycle: 500 });
  const lamBody = sandbox.Bodies.circle(90, 0, 8, { isLaminar: true, target: mobsList[0], endCycle: 500 });
  bulletsList.push(droneBody, expBody, mineBody, lamBody);

  const coreGuns = ['nail gun', 'shotgun', 'super balls', 'wave', 'missiles', 'spores', 'drones', 'foam', 'harpoon', 'laser', 'mine', 'grenades'];
  for (let i = 0; i < coreGuns.length; i++) {
    const idx = b.guns.findIndex((g) => g.name === coreGuns[i]);
    assert.ok(idx >= 0, `core gun ${coreGuns[i]} missing`);
    b.guns[idx].have = true;
    b.guns[idx].ammo = 50;
    b.activeGun = idx;
    stepFrame(60);
    env.m.fireCDcycle = 0;
    env.m.energy = 1;
    input.altFire = true;
    stepFrame(1);
    input.altFire = false;
    stepFrame(1);
  }
});

test('Co-op Boss evaluateWeakPointSync requires 2 different players when >=2 alive and falls back cleanly for 1 survivor', () => {
  const env = createGameSandbox();
  const { mobs } = env;
  const now = 10000;
  assert.equal(mobs.evaluateWeakPointSync({ t: 9800, by: 'p1' }, { t: 9850, by: 'p2' }, now, 900, 2).synced, true);
  assert.equal(mobs.evaluateWeakPointSync({ t: 9800, by: 'p1' }, { t: 9850, by: 'p1' }, now, 900, 2).synced, false);
  assert.equal(mobs.evaluateWeakPointSync({ t: 8000, by: 'p1' }, { t: 9850, by: 'p2' }, now, 900, 2).synced, false);
  // Single survivor grace fallback prevents softlocks
  assert.equal(mobs.evaluateWeakPointSync({ t: 9500, by: 'p1' }, { t: 9850, by: 'p1' }, now, 900, 1).synced, true);
});

test('Class Skins enforce max 1 class, Chaos Tech swaps guns + techs, and Overclock cycles heat stalls cleanly', () => {
  const env = createGameSandbox();
  const { m, tech } = env;
  assert.equal(m.classSystem.CLASS_DEFS.length, 14);
  let cls = m.classSystem.selectClassExclusive(null, 'glass_cannon');
  assert.equal(cls, 'glass_cannon');
  cls = m.classSystem.selectClassExclusive(cls, 'tank');
  assert.equal(cls, 'tank');

  const swap = tech.rollChaosSwap('shotgun', ['shotgun'], ['shotgun', 'laser', 'prism'], [
    { name: 'choke', isGunTech: true, requires: 'shotgun, not prism', count: 1 },
    { name: 'pulse', isGunTech: true, requires: 'laser', count: 0 },
    { name: 'beamfocus', isGunTech: true, requires: 'laser', count: 0 },
    { name: 'refract', isGunTech: true, requires: 'prism', count: 0 },
  ], () => 0.1);
  assert.notEqual(swap.nextGun, 'shotgun');
  assert.deepEqual(Array.from(swap.techsToRemove), ['choke']);
  assert.equal(swap.techsToAdd.length, 1);

  // Zero owned gun techs => zero free gun techs added on swap
  const zeroSwap = tech.rollChaosSwap('shotgun', ['shotgun'], ['shotgun', 'laser'], [
    { name: 'choke', isGunTech: true, requires: 'shotgun', count: 0 },
    { name: 'pulse', isGunTech: true, requires: 'laser', count: 0 },
  ], () => 0.2);
  assert.equal(zeroSwap.nextGun, 'laser');
  assert.equal(zeroSwap.techsToRemove.length, 0);
  assert.equal(zeroSwap.techsToAdd.length, 0);

  let oc = { heat: 95, overheated: false, stallLeft: 0 };
  oc = tech.stepOverclockHeat(oc, true, 0.25, {});
  assert.equal(oc.overheated, true);
  assert.ok(oc.stallLeft > 0);
  for (let i = 0; i < 40; i++) oc = tech.stepOverclockHeat(oc, false, 0.1, {});
  assert.equal(oc.overheated, false);
  assert.equal(oc.heat, 0);
});

test('New Mobs, Co-op Bosses, Tech Packs, and Class Skins register and execute cleanly in sandbox', () => {
  const env = createGameSandbox();
  const { NM, stepFrame } = env;
  for (const id of ['new_mobs', 'coop_bosses', 'mp_tech', 'synergy_tech', 'chaos_tech', 'overclock_tech', 'class_skins']) {
    assert.ok(NM.byId[id], `mod ${id} should be registered`);
    NM.select(id, true, true);
  }
  NM.applySelection();
  stepFrame(6);
  for (const id of ['new_mobs', 'coop_bosses', 'mp_tech', 'synergy_tech', 'chaos_tech', 'overclock_tech', 'class_skins']) {
    assert.equal(NM.byId[id].err, 0, `mod ${id} had ${NM.byId[id].err} runtime error(s)`);
  }
});

test('Level 0 Class Selection Orb integration, #choose-grid picker, and preset override behavior', () => {
  const levelJs = fs.readFileSync('js/level.js', 'utf8');
  const powerupJs = fs.readFileSync('js/powerup.js', 'utf8');
  assert.match(levelJs, /shouldSpawnClassOrb[\s\S]*directSpawn\([^)]*"classOrb"/);
  assert.match(powerupJs, /drawClassOrb\s*\(/);
  assert.match(powerupJs, /classOrb:\s*\{[\s\S]*onClassOrbPickup/);
  assert.match(powerupJs, /if\s*\(type === "classOrb"\)\s*isCanceled\s*=\s*false/);

  const env = createGameSandbox();
  const { NM, sandbox } = env;
  NM.select('class_skins', true, true);
  NM.applySelection();

  const api = sandbox.m.classSystem;
  assert.equal(api.shouldSpawnClassOrb(), true, 'should spawn Class Orb on Level 0 when preset is none');

  // After pickup, shouldSpawnClassOrb flips false and selecting a class applies cleanly
  api.onClassOrbPickup();
  assert.equal(api.shouldSpawnClassOrb(), false, 'should not respawn Class Orb after pickup in same run');
  const grid = sandbox.document.getElementById('choose-grid');
  assert.match(grid.innerHTML, /class-picker-card/, 'pickup opens card picker inside #choose-grid');

  api.selectClass('tank');
  assert.equal(api.getActiveClassId(), 'tank');
  assert.equal(api.getMaxHealthMult(), 1);
  assert.equal(sandbox.m.fieldMode, 23);
  assert.equal(sandbox.b.guns.some((g) => g && g.name === 'cannon' && g.have), false, 'Tank starts with 0 weapons until Room 1 orb');
  assert.equal(sandbox.b.guns.some((g) => g && g.name === 'treads' && g.have), false);

  // Level 1+ should not spawn orb
  api.resetRunState();
  sandbox.level.levelsCleared = 1;
  assert.equal(api.shouldSpawnClassOrb(), false, 'Level 1+ never spawns Class Orb');
});

test('All 8 Playstyle Classes execute distinct combat, movement, defense, and utility mechanics', () => {
  const playerJs = fs.readFileSync('js/player.js', 'utf8');
  const bulletJs = fs.readFileSync('js/bullet.js', 'utf8');
  const mobJs = fs.readFileSync('js/mob.js', 'utf8');
  assert.match(playerJs, /onBeforeTakeDamage/);
  assert.match(playerJs, /getMaxHealthMult/);
  assert.match(playerJs, /getSpeedMult/);
  assert.match(playerJs, /getPlayerAlphaMult/);
  assert.match(bulletJs, /isWeaponsLocked/);
  assert.match(bulletJs, /getBulletSpeedMult/);
  assert.match(mobJs, /modifyOutgoingHit/);
  assert.match(mobJs, /onDamageDealt/);
  assert.match(mobJs, /__isRealMobDamage/);

  const env = createGameSandbox();
  const { NM, sandbox, m, b, simulation, input, emitted, makeMockMob, stepFrame } = env;
  NM.select('class_skins', true, true);
  NM.applySelection();
  const api = sandbox.m.classSystem;

  // 1. Glass Cannon: 0.35x HP, 2.65x dmg, 1.08x speed
  api.selectClass('glass_cannon');
  assert.ok(Math.abs(m.maxHealth - 0.35) < 1e-6);
  assert.ok(Math.abs(api.getSpeedMult() - 1.08) < 1e-6);
  const gcMob = makeMockMob(120, 0);
  gcMob.health = 10;
  b.hitMob(gcMob, 2);
  assert.ok(Math.abs(gcMob.lastDmg - 5.3) < 1e-6, 'Glass Cannon multiplies outgoing hit by 2.65x');

  // 2. Swarm of Drones: hard-locks weapons + alt-fire and deploys 7 real vanilla bots with +45% stat boost
  api.selectClass('drone_swarm');
  assert.equal(api.isWeaponsLocked(), true);
  assert.equal(NM.isWeaponsLocked(), true);
  b.giveGuns('nail gun');
  b.fireCDcycle = 0;
  input.fire = true;
  const bulletsBeforeLock = sandbox.bullet.length;
  b.fire();
  assert.equal(sandbox.bullet.length, bulletsBeforeLock, 'b.fire blocks firing while Drone Swarm is active');
  input.fire = false;
  input.altFire = true;
  stepFrame(1);
  assert.equal(b.altDown(), false, 'b.altDown returns false when weapons are locked');
  assert.equal(b.altJustPressed(), false, 'b.altJustPressed returns false when weapons are locked');
  assert.equal(NM.altDown(), false, 'NM.altDown returns false when weapons are locked');
  assert.equal(NM.altJustPressed(), false, 'NM.altJustPressed returns false when weapons are locked');
  input.altFire = false;

  assert.equal(sandbox.tech.nailBotCount, 2, 'Swarm grants 2 vanilla nail bots');
  assert.equal(sandbox.tech.laserBotCount, 1, 'Swarm grants 1 vanilla laser bot');
  assert.equal(sandbox.tech.soundBotCount, 1, 'Swarm grants 1 vanilla sound bot');
  assert.equal(sandbox.tech.boomBotCount, 1, 'Swarm grants 1 vanilla boom bot');
  assert.equal(sandbox.tech.orbitBotCount, 1, 'Swarm grants 1 vanilla orbit bot');
  assert.equal(sandbox.tech.dynamoBotCount, 1, 'Swarm grants 1 vanilla dynamo bot');
  assert.equal(sandbox.b.totalBots(), 7, 'Swarm physically spawns 7 vanilla permanent bots');
  const swarmBoost = api.getSwarmBoost();
  assert.ok(swarmBoost && swarmBoost.active);
  assert.ok(Math.abs(swarmBoost.damageMult - 1.45) < 1e-6);
  assert.ok(Math.abs(swarmBoost.fireRateMult - 1.45) < 1e-6);
  assert.ok(Math.abs(swarmBoost.rangeMult - 1.25) < 1e-6);
  assert.ok(Math.abs(swarmBoost.speedMult - 1.25) < 1e-6);

  // 3. Tank (Reworked morph tank): revokes Swarm bots, Heavy Plating DR, +10% difficulty, Transform field morphs body cleanly
  api.selectClass('tank');
  assert.equal(sandbox.b.totalBots(), 0, 'Switching away from Swarm revokes granted vanilla bots');
  assert.equal(sandbox.tech.nailBotCount, 0);
  assert.equal(api.getSwarmBoost(), null);
  assert.equal(m.fieldMode, 23);
  assert.ok(api.getDamageTakenMult() < 1, 'Tank Heavy Plating reduces incoming damage');
  assert.ok(Math.abs(api.getSpawnDifficultyMult() - 1.10) < 1e-6, 'Tank applies +10% spawn difficulty');
  assert.ok(Math.abs(api.getEnemyDamageDifficultyMult() - 1.10) < 1e-6, 'Tank applies +10% enemy damage difficulty');
  // Toggle Transform ON -> transformT advances toward 1 and unlocks Cannon firing
  m.energy = 1;
  stepFrame(1);
  input.field = true;
  m.hold();
  input.field = false;
  m.hold();
  stepFrame(65);
  assert.ok(api.getTankTransformT() >= 0.65, 'Transform field smoothly morphs Tank body to >= 0.65');
  assert.ok(api.getSpeedMult() < 1, 'Morphed Tank chassis trades speed for armor & firepower');

  // 4. Vampire: 0.8x HP and 3.5% lifesteal on damage dealt
  api.selectClass('vampire');
  assert.ok(Math.abs(m.maxHealth - 0.8) < 1e-6);
  m.health = 0.40;
  const vMob = makeMockMob(100, 0);
  vMob.health = 5;
  b.hitMob(vMob, 2);
  assert.ok(m.health > 0.45, `Vampire should siphon HP on hit (got ${m.health})`);

  // 5. Ghost: 0.55 alpha and pre-damage PHASE dodge when roll < 0.28
  api.selectClass('ghost');
  assert.equal(api.getPlayerAlphaMult(), 0.55);
  const origRandom = Math.random;
  Math.random = () => 0.1;
  try {
    const hpGhost = m.health;
    m.takeDamage(0.5, false);
    assert.equal(m.health, hpGhost, 'Ghost phase dodge prevents HP loss');
    assert.ok(simulation.ephemera.some((e) => e.text === 'PHASE'), 'Ghost phase dodge spawns PHASE label');
  } finally {
    Math.random = origRandom;
  }

  // 6. Gambler: 0.5x-2.8x per-hit variance with JACKPOT floating label
  api.selectClass('gambler');
  Math.random = () => 0.99;
  try {
    const gMob = makeMockMob(120, 0);
    gMob.health = 10;
    b.hitMob(gMob, 2);
    assert.ok(Math.abs(gMob.lastDmg - 5.6) < 1e-6, 'Gambler top roll inflicts 2.8x jackpot damage');
    assert.ok(simulation.ephemera.some((e) => typeof e.text === 'string' && e.text.includes('JACKPOT')), 'Gambler jackpot pushes JACKPOT ephemera');
  } finally {
    Math.random = origRandom;
  }

  // 7. Sniper: 1.75x bullet speed & distance-scaled damage up to +90%
  api.selectClass('sniper');
  assert.equal(api.getBulletSpeedMult(), 1.75);
  NM.proj.length = 0;
  NM.shoot({ x: 0, y: 0, vx: 10, vy: 0, dmg: 1 });
  assert.ok(Math.abs(NM.proj[0].vx - 17.5) < 1e-6, 'Sniper boosts projectile velocity by 1.75x');
  const nearMob = makeMockMob(100, 0);
  nearMob.health = 10;
  const farMob = makeMockMob(1000, 0);
  farMob.health = 10;
  b.hitMob(nearMob, 2);
  b.hitMob(farMob, 2);
  assert.ok(farMob.lastDmg >= 3.7 && farMob.lastDmg > nearMob.lastDmg * 1.7, 'Sniper deals up to +90% bonus damage at long range');

  // 8. Medic: 1.1x HP, 1.1s revive timing, and self/ally pulse healing
  api.selectClass('medic');
  assert.equal(api.isMedic(), true);
  assert.equal(api.getReviveTimeSec(), 1.1);
  env.peers.push({ id: 'p2', alive: true, dead: false, cur: { x: 80, y: 0 } });
  m.health = 0.5;
  simulation.cycle = 89; m.cycle = 89;
  stepFrame(1); // advances to 90 (90 % 45 === 0)
  assert.ok(m.health > 0.5, 'Medic aura pulse heals injured player');
  assert.ok(emitted.some((e) => e.ev === 'medicPulse'), 'Medic pulse broadcasts MP aura event');
  env.peers.pop();
});

test('Pre-spawn 1-for-1 replacement keeps wave & boss totals exact (~25% swap) and preserves Level 0 boss gates', () => {
  const env = createGameSandbox();
  const { NM, sandbox, mobsList, powerUpList } = env;
  NM.select('new_mobs', true, true);
  NM.select('coop_bosses', true, true);
  NM.applySelection();

  // 100 regular wave spawns => exactly 100 non-shield wave mobs total (zero wave count inflation)
  mobsList.length = 0;
  for (let i = 0; i < 100; i++) {
    sandbox.spawn.randomMob(i * 10, 0, Infinity);
  }
  assert.equal(mobsList.filter((mb) => !mb.shield).length, 100, 'randomMob pre-spawn replacement preserves exact 1-for-1 mob count');
  const variants = mobsList.filter((mb) => mb._mt === 'nmVariant').length;
  assert.ok(variants >= 10 && variants <= 45, `Expected ~25% custom variants across 100 spawns, got ${variants}`);

  // Disabled new_mobs spawns 0 variants
  NM.select('new_mobs', false, true);
  mobsList.length = 0;
  for (let i = 0; i < 20; i++) sandbox.spawn.randomMob(i * 10, 0, Infinity);
  assert.equal(mobsList.filter((mb) => !mb.shield).length, 20);
  assert.equal(mobsList.filter((mb) => mb._mt === 'nmVariant').length, 0);

  // Level 0 / Difficulty 1 boss gate drops powerUp, never nmCoopBoss
  mobsList.length = 0;
  sandbox.simulation.difficultyMode = 1;
  sandbox.level.levelsCleared = 0;
  powerUpList.length = 0;
  for (let i = 0; i < 20; i++) sandbox.spawn.randomLevelBoss(0, 0);
  assert.equal(mobsList.length, 0, 'Difficulty 1 Level 0 randomLevelBoss spawns no boss');
  assert.ok(powerUpList.length >= 20);

  // Boss-eligible level mixes ~35% 1-for-1 Mobs Plus pool bosses without mutating vanilla bosses
  sandbox.simulation.difficultyMode = 2;
  sandbox.level.levelsCleared = 3;
  mobsList.length = 0;
  for (let i = 0; i < 100; i++) sandbox.spawn.randomLevelBoss(i * 20, 0, ['blockBoss']);
  assert.equal(mobsList.filter((mb) => !mb.shield).length, 100, 'randomLevelBoss pre-spawn replacement preserves exact 1-for-1 boss count');
  const customBosses = mobsList.filter((mb) => mb.isCustomBoss).length;
  assert.ok(customBosses >= 15 && customBosses <= 60, `Expected ~35% Mobs Plus pool bosses across 100 boss spawns, got ${customBosses}`);
});

test('All 5 redesigned Mobs Plus variants (Splitter, Healer, Cloaker, Mimic, Reflector) use custom visuals and unique projectiles', () => {
  const env = createGameSandbox();
  const { NM, sandbox, mobsList, bulletsList, simulation, makeMockMob, stepFrame } = env;
  NM.select('new_mobs', true, true);
  NM.applySelection();

  const splitter = sandbox.spawn.nmVariant('splitter', 100, 0);
  const healer = sandbox.spawn.nmVariant('healer', 200, 0);
  const cloaker = sandbox.spawn.nmVariant('cloaker', 500, 0);
  const mimic = sandbox.spawn.nmVariant('mimic', 260, 0);
  const reflector = sandbox.spawn.nmVariant('reflector', 180, 0);

  for (const mb of [splitter, healer, cloaker, mimic, reflector]) {
    assert.equal(mb._nmCustomVisual, true, 'Redesigned variants suppress plain polygon fill via _nmCustomVisual');
    assert.equal(mb.fill, 'transparent');
  }

  // 1. Splitter divides at <=0.52 HP
  splitter.health = 0.45;
  // 2. Healer heals lowest-HP injured nearby ally at cycle % 54 === 0
  const injured = makeMockMob(240, 0);
  injured.health = 0.3;
  mobsList.push(injured);
  // 3. Reflector bounces front bullet
  const frontBullet = sandbox.Bodies.circle(145, 0, 5);
  frontBullet.isMobBullet = false;
  sandbox.Body.setVelocity(frontBullet, { x: 12, y: 0 });
  bulletsList.push(frontBullet);

  simulation.cycle = 53;
  env.m.cycle = 53;
  env.m.immuneCycle = 10000;
  stepFrame(1); // cycle 54: cloaker beyond 205px is cloaked before firing
  const cloakerRole = sandbox.mobs.getRoleForMob(cloaker);
  assert.equal(cloakerRole.cloaked, true, 'Cloaker cloaks when beyond 205px');

  stepFrame(75); // allow all variants to fire unique projectiles
  assert.equal(cloakerRole.cloaked, false, 'Cloaker uncloaks briefly when firing ricochetNeedle');
  assert.ok(mobsList.length > 6, 'Splitter spawns splitling children when damaged below 52% HP');
  assert.ok(injured.health > 0.3, 'Healer repairs nearby lowest-HP injured mob');
  assert.ok(frontBullet.velocity.x < 0, 'Reflector reverses incoming player bullet velocity');
  assert.ok(sandbox.mobs._mimicShots.some((ms) => ['wedge', 'siphonRing', 'ricochetNeedle', 'beamBolt', 'glaiveShard', 'emberDiamond', 'arcBomb', 'chevronDart', 'crescentArc'].includes(ms.kind)), 'Redesigned variants fire unique custom projectiles');
  assert.equal(mimic._mt, 'nmVariant');
  assert.equal(reflector._mt, 'nmVariant');
});

test('Unified Mobs Plus pack merges new_mobs & coop_bosses and adds 4 distinct geometric bosses to pool', () => {
  const env = createGameSandbox();
  const { NM, sandbox, mobsList, simulation, m, stepFrame } = env;
  const pack = NM.packs.find((p) => p.id === 'mobs_plus');
  assert.ok(pack, 'Mobs Plus pack should exist');
  assert.equal(NM.packs.some((p) => p.id === 'bosses_plus'), false, 'Legacy separate bosses_plus pack must be removed');
  assert.equal(NM.byId.new_mobs.cat, 'mobs_plus');
  assert.equal(NM.byId.coop_bosses.cat, 'mobs_plus');

  const modmenuJs = fs.readFileSync('js/modmenu.js', 'utf8');
  assert.match(modmenuJs, /id:\s*"mobs_plus"[\s\S]*name:\s*"New Enemy Content"/);
  assert.doesNotMatch(modmenuJs, /id:\s*"bosses",\s*name:/);

  NM.select('coop_bosses', true, true);
  NM.applySelection();

  assert.deepEqual(Array.from(sandbox.spawn.mobsPlusBossList), [
    'chronoWardenBoss',
    'prismArchitectBoss',
    'magnetSovereignBoss',
    'swarmNexusBoss',
  ]);

  const spawnedBosses = sandbox.spawn.mobsPlusBossList.map((name, idx) => sandbox.spawn[name](280 + idx * 80, 0));
  for (const boss of spawnedBosses) {
    assert.ok(boss && boss.isBoss && boss.isCustomBoss && boss._nmCustomVisual);
    assert.equal(boss.fill, 'transparent');
  }

  // Advance enough cycles to observe each boss's signature ability
  simulation.cycle = 0;
  m.cycle = 0;
  m.immuneCycle = 10000;
  let sawChrono = false, sawPrismTelegraph = false, sawPrismFire = false, sawMagnetPulse = false;
  for (let f = 0; f < 170; f++) {
    stepFrame(1);
    if (sandbox.mobs._chronoZones.length > 0) sawChrono = true;
    if (sandbox.mobs._prismBeams.some((b) => !b.fire)) sawPrismTelegraph = true;
    if (sandbox.mobs._prismBeams.some((b) => b.fire)) sawPrismFire = true;
    if (sandbox.mobs._magnetPulses.length > 0) sawMagnetPulse = true;
  }
  assert.ok(sawChrono, 'Time Keeper deploys dilation chronospheres');
  assert.ok(sawPrismTelegraph && sawPrismFire, 'Prism Splitter telegraphs and fires prism lasers');
  assert.ok(sawMagnetPulse, 'Magnet Manipulator emits magnetic polarity pulses');
  assert.ok(mobsList.some((mb) => mb._isSwarmBomber), 'Drone Hive deploys swarmBomber delta-wing drones');

  // Existing vanilla boss must remain unmodified when custom boss pack is enabled
  const beforeVanilla = mobsList.length;
  sandbox.spawn.shooterBoss(400, 0);
  const vanillaBoss = mobsList.slice(beforeVanilla).find((mb) => mb && mb.isBoss) || mobsList.slice(beforeVanilla)[0];
  assert.ok(vanillaBoss && vanillaBoss.isBoss);
  stepFrame(4);
  assert.ok(!vanillaBoss.isCustomBoss && !vanillaBoss.isCoopSentinel, 'Vanilla bosses are never converted into shield-wrapped variants');
});

test('Extra 7 Weapons and Tech Packs (Chaos, Overclock, Synergy, MP Tech) run cleanly in sandbox', () => {
  const env = createGameSandbox();
  const { NM, b, input, mobsList, m, makeMockMob, stepFrame } = env;
  const extraWeapons = [
    'chain_lightning', 'black_hole_launcher', 'turret_deployer',
    'blueprint_gun', 'flamethrower', 'summon_gun', 'magnet_gun',
  ];
  for (const id of [...extraWeapons, 'chaos_tech', 'overclock_tech', 'synergy_tech', 'mp_tech']) {
    NM.select(id, true, true);
  }
  NM.applySelection();
  const target = makeMockMob(160, 0, 26);
  target.health = 40;
  mobsList.push(target);

  for (const id of extraWeapons) {
    const def = NM.byId[id];
    const gName = def.equip && def.equip.gun;
    NM.giveGun(gName);
    const gun = b.guns.find((g) => g.name === gName);
    assert.ok(gun, `Extra weapon gun ${gName} should exist`);
    input.fire = true;
    m.fireCDcycle = 0;
    gun.fire && gun.fire();
    stepFrame(4);
    input.altFire = true; stepFrame(1); input.altFire = false;
    input.fire = false;
  }
  assert.equal(NM.byId.chaos_tech.err, 0);
  assert.equal(NM.byId.overclock_tech.err, 0);
  assert.equal(NM.byId.synergy_tech.err, 0);
  assert.equal(NM.byId.mp_tech.err, 0);
});

test('Real js/bullet.js permanent bots receive Drone Swarm stat boosts', () => {
  const noop = () => {};
  const makePolygon = (x, y, sides, r, opts) => ({
    position: { x, y },
    velocity: { x: 0, y: 0 },
    force: { x: 0, y: 0 },
    mass: 1,
    inertia: 1,
    vertices: [{ x, y }],
    ...opts,
  });
  let boostRef = null;
  const botSandbox = {
    window: null,
    console,
    Math,
    Infinity,
    Number,
    Bodies: {
      polygon: makePolygon,
      rectangle: (x, y, w, h, opts) => makePolygon(x, y, 4, w, opts),
    },
    Composite: { add() {}, remove() {} },
    Matter: { Body: { setAngle: noop, setAngularVelocity: noop, setPosition: noop, setVelocity: noop }, Query: { region: () => [], rayAny: () => false } },
    Vector: { add: (a, b2) => ({ x: a.x + b2.x, y: a.y + b2.y }), sub: (a, b2) => ({ x: a.x - b2.x, y: a.y - b2.y }), mult: (a, s) => ({ x: a.x * s, y: a.y * s }), normalise: (a) => a, magnitude: () => 10, magnitudeSquared: () => 100, angle: () => 0, perp: (a) => a, rotate: (a) => a },
    cat: { bullet: 4, map: 1, body: 2, mob: 8, mobBullet: 16, mobShield: 32 },
    engine: { world: {} },
    player: { position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } },
    m: { angle: 0, pos: { x: 0, y: 0 }, cycle: 10, immuneCycle: 0, energy: 1, isCloak: false, fieldCDcycle: 0, addEnergy: noop, history: [] },
    mob: [],
    map: [],
    body: [],
    simulation: { cycle: 10, drawTime: 8, drawList: [], ephemera: [], difficultyOptions: { isStrongerConstraints: false } },
    level: { isSlowBots: false, isReducedRegen: 1 },
    tech: {
      dynamoBotCount: 0, nailBotCount: 0, laserBotCount: 0, foamBotCount: 0, soundBotCount: 0, boomBotCount: 0, orbitBotCount: 0, plasmaBotCount: 0, missileBotCount: 0,
      isDynamoBotUpgrade: false, isNailBotUpgrade: false, isLaserBotUpgrade: false, isFoamBotUpgrade: false, isSoundBotUpgrade: false, isBoomBotUpgrade: false, isOrbitBotUpgrade: false,
      bulletsLastLonger: 1, isPlasmaRange: 1, laserDrain: 1, laserDamage: 1, wavePacketDamage: 1, explosiveRadius: 1,
      isEnergyHealth: false, isElectronvolt: false, isSoliton: false, isCrit: false, isBulletTeleport: false,
    },
    ctx: {},
    color: { bullet: '#000' },
  };
  botSandbox.window = {
    ngonTechClasses: {
      getSwarmBoost: () => boostRef,
    },
  };
  vm.createContext(botSandbox);
  const bulletSrc = fs.readFileSync('js/bullet.js', 'utf8');
  vm.runInContext(bulletSrc + '\n;this.b = b; this.bullet = bullet;', botSandbox, { filename: 'js/bullet.js' });

  const bReal = botSandbox.b;
  const origRand = Math.random;
  Math.random = () => 0.5;
  try {
    // Baseline bots (no Swarm boost)
    boostRef = null;
    bReal.nailBot({ x: 0, y: 0 }, true);
    bReal.laserBot({ x: 0, y: 0 }, true);
    bReal.dynamoBot({ x: 0, y: 0 }, true);
    bReal.orbitBot({ x: 0, y: 0 }, true);
    const [baseNail, baseLaser, baseDynamo, baseOrbit] = botSandbox.bullet.slice();

    // Boosted Swarm bots
    botSandbox.bullet.length = 0;
    boostRef = { active: true, damageMult: 1.45, fireRateMult: 1.45, rangeMult: 1.25, speedMult: 1.25, energyScaleMult: 1.4, drainMult: 0.55 };
    bReal.nailBot({ x: 0, y: 0 }, true);
    bReal.laserBot({ x: 0, y: 0 }, true);
    bReal.dynamoBot({ x: 0, y: 0 }, true);
    bReal.orbitBot({ x: 0, y: 0 }, true);
    const [swNail, swLaser, swDynamo, swOrbit] = botSandbox.bullet.slice();

    assert.ok(swNail.delay < baseNail.delay, 'Swarm boosts nailBot fire rate (lower delay)');
    assert.ok(swNail.acceleration > baseNail.acceleration, 'Swarm boosts nailBot flight speed');
    assert.ok(Math.abs(swNail.swarmDmg - 1.45) < 1e-6, 'Swarm boosts nailBot projectile damage');
    assert.ok(swLaser.laserDamage > baseLaser.laserDamage * 1.4, 'Swarm boosts laserBot laserDamage');
    assert.ok(swLaser.drain < baseLaser.drain * 0.6, 'Swarm lowers laserBot energy drain');
    assert.ok(swLaser.range > baseLaser.range * 1.2, 'Swarm increases laserBot range');
    assert.ok(Math.abs(swDynamo.energyScale - 1.4) < 1e-6, 'Swarm boosts dynamoBot energy generation');
    assert.ok(swOrbit.dmgScale > baseOrbit.dmgScale * 1.4, 'Swarm boosts orbitBot damage');
    assert.ok(swOrbit.orbitalSpeed > baseOrbit.orbitalSpeed * 1.2, 'Swarm boosts orbitBot orbital speed');
  } finally {
    Math.random = origRand;
  }
});

test('Modded Mobs & Co-op Bosses use valid chassis, tier-scaled damage, and active splitling AI', () => {
  const env = createGameSandbox();
  const { NM, sandbox, mobsList, stepFrame } = env;
  const mobsApi = sandbox.mobs;
  NM.select('new_mobs', true, true);
  NM.select('coop_bosses', true, true);
  NM.applySelection();

  const spawnedKinds = [];
  for (const kind of ['shooter', 'striker', 'beamer', 'hopper', 'grower', 'focuser', 'laser', 'stabber', 'pulsar']) {
    const orig = sandbox.spawn[kind];
    sandbox.spawn[kind] = function (...args) {
      spawnedKinds.push(kind);
      return orig.apply(this, args);
    };
  }
  const origMobsSpawn = mobsApi.spawn;
  const spawnedExtras = [];
  mobsApi.spawn = function (...args) {
    spawnedExtras.push(args);
    return origMobsSpawn.apply(this, args);
  };

  let sp = null;
  for (const role of ['splitter', 'healer', 'cloaker', 'mimic', 'reflector']) {
    const mb = sandbox.spawn.nmVariant(role, 200, 0);
    assert.ok(mb, `${role} should spawn cleanly`);
    assert.equal(mb._mt, 'nmVariant');
    if (role === 'splitter') sp = mb;
  }
  assert.equal(spawnedKinds.length, 5, 'All 5 roles should dispatch to existing vanilla spawn constructors (never non-existent cell/blocker)');

  // Splitlings created from splitter must have mobile AI (do) and zero extra powerup drops
  const beforeSplitCount = mobsList.length;
  sp.health = 0.4;
  env.simulation.cycle = 19;
  env.m.cycle = 19;
  stepFrame(1);
  const children = mobsList.slice(beforeSplitCount);
  assert.ok(children.length >= 2, 'Splitter should spawn splitling children');
  for (const child of children) {
    assert.equal(typeof child.do, 'function', 'Splitling child must have an active .do() AI loop');
    assert.equal(child.isDropPowerUp, false, 'Splitlings should not drop extra powerups');
  }

  // Mobs Plus Bosses render tier health bars and use tier-appropriate DR
  sandbox.level.levelsCleared = 3;
  sandbox.simulation.difficultyOptions.isMobTier23 = false;
  const boss = sandbox.spawn.nmCoopBoss(300, 0);
  assert.ok(boss && boss.isBoss && boss.isCustomBoss);
  assert.ok(boss.damageReduction <= 0.25 && boss.damageReduction >= 0.16);
  let drewHealthBar = false;
  boss.seePlayer = { yes: true, recall: 60, position: { x: 0, y: 0 } };
  boss.healthBar1 = () => { drewHealthBar = true; };
  boss.do();
  assert.equal(drewHealthBar, true, 'Mobs Plus Boss should render healthBar1 in its do() loop');
});

test('#choose-grid Cancel button stays visible and clickable across Level 0 and all draft widths', () => {
  const cssText = fs.readFileSync('style.css', 'utf8');
  assert.match(cssText, /\.research-cancel\s*\{[^}]*display:\s*flex;/);
  assert.match(cssText, /\.cancel-card\s*\{[^}]*flex:\s*0 0 auto;/);
  assert.match(cssText, /\.research-card\s*\{[^}]*flex:\s*1 1 0;[^}]*min-width:\s*0;/);

  const gridEl = {
    style: {},
    classList: {
      _set: new Set(['choose-grid-no-images']),
      add(...cls) { cls.forEach((c) => this._set.add(c)); },
      remove(...cls) { cls.forEach((c) => this._set.delete(c)); },
      contains(c) { return this._set.has(c); },
    },
  };
  const pSandbox = {
    console,
    Math,
    localSettings: { isTrainingNotAttempted: true, isHideHUD: false },
    canvas: { width: 1280, height: 720 },
    document: {
      body: { style: {} },
      fullscreenElement: null,
      getElementById(id) { return id === 'choose-grid' ? gridEl : { style: {} }; },
    },
    m: { alive: true, fieldMode: 0, fieldUpgrades: [{ name: 'emitter' }], pos: { x: 0, y: 0 }, cycle: 10, immuneCycle: 0 },
    b: { inventory: [], guns: [] },
    tech: {
      isSuperDeterminism: false,
      isCancelTech: false,
      cancelTechCount: 0,
      isJunkResearch: false,
      isResearchReality: false,
      extraChoices: 0,
      isInPilot: false,
      isDeterminism: false,
      isExtraBotOption: false,
      tech: [],
    },
    level: { levelsCleared: 0, fewerChoices: 0, blurryChoices: false },
    simulation: { paused: false, isChoosing: false, difficultyOptions: { isStrongerConstraints: false } },
    build: { unPauseGrid() {} },
    mouseMove: { lock() {}, unlock() {} },
    requestAnimationFrame() {},
    setTimeout() {},
  };
  vm.createContext(pSandbox);
  vm.runInContext(fs.readFileSync('js/powerup.js', 'utf8') + '\n;this.powerUps = powerUps;', pSandbox, { filename: 'js/powerup.js' });

  pSandbox.powerUps.research.count = 12;
  for (const width of [1280, 1800, 2000]) {
    pSandbox.canvas.width = width;
    for (const type of ['gun', 'field', 'tech']) {
      const html = pSandbox.powerUps.buildColumns(3, type);
      assert.match(html, /class='cancel-card' onclick='powerUps\.endDraft\(/, `Cancel button missing or unclickable for ${type} at width ${width}`);
      assert.doesNotMatch(html, /visibility:\s*hidden/, 'Cancel button must never be hidden on Level 0');
      assert.doesNotMatch(html, /width:\s*275px|width:\s*95px/, 'Hardcoded pixel widths that overflow narrow columns must not be emitted');
    }
  }
  assert.equal(pSandbox.powerUps.researchAndCancelText('constraint'), '', 'Constraint header should return empty string cleanly');
  assert.doesNotMatch(pSandbox.powerUps.cancelText('tech'), /visibility:\s*hidden/);
  pSandbox.powerUps.endDraft('classOrb', false);
  assert.equal(gridEl.classList.contains('choose-grid-no-images'), true, 'Closing classOrb preserves choose-grid-no-images styling for later drafts');
});

test('Mod HUD anchors below #guns, Class status moves read-only to pause menu, host mods sync without clobbering guest storage, and weapon alt-fires behave distinctly', () => {
  const env = createGameSandbox();
  const { NM, sandbox, tech, m } = env;
  const fillCalls = [];
  const origFillRect = sandbox.ctx.fillRect.bind(sandbox.ctx);
  sandbox.ctx.fillRect = (x, y, w, h) => {
    fillCalls.push({ x, y, w, h });
    return origFillRect(x, y, w, h);
  };
  const gunsEl = sandbox.document.getElementById('guns');
  gunsEl.getBoundingClientRect = () => ({ top: 20, bottom: 150, height: 130, left: 16, width: 120 });

  NM.select('overclock_tech', true, true);
  NM.select('chaos_tech', true, true);
  NM.select('class_skins', true, true);
  NM.applySelection();
  tech.giveTech('overclocked chamber');
  tech.giveTech('chaos protocol');

  // Before selecting a class, status summary shows enabled + None selected
  let clsSummary = m.classSystem.getStatusSummary();
  assert.equal(clsSummary.enabled, true);
  assert.equal(clsSummary.id, null);
  assert.equal(clsSummary.name, 'None selected');

  m.classSystem.selectClass('tank');
  tech.modTechState.chaosBanner = 'CHAOS: LASER';
  tech.modTechState.chaosBannerT = 60;
  tech.drawModTechHUD();
  const afterTechY = sandbox.window.__ngonHudStackY;
  assert.ok(afterTechY > 160, 'Overclock + Chaos HUDs stack strictly below #guns bottom (150)');
  const fillsAfterTech = fillCalls.length;

  // Class status is no longer rendered onto gameplay canvas
  m.classSystem.drawHUD();
  assert.equal(fillCalls.length, fillsAfterTech, 'm.classSystem.drawHUD must not draw onto the live gameplay canvas');
  assert.equal(sandbox.window.__ngonHudStackY, afterTechY, 'm.classSystem.drawHUD must not advance HUD stack cursor');

  const yPositions = fillCalls.filter((c) => c.h >= 24).map((c) => c.y);
  assert.equal(yPositions[0], 160);
  for (let i = 1; i < yPositions.length; i++) {
    assert.ok(yPositions[i] >= yPositions[i - 1] + 28, `HUD panels overlap at y=${yPositions[i - 1]} -> ${yPositions[i]}`);
  }

  // Class status summary reflects active Tank and Drone Swarm details cleanly
  clsSummary = m.classSystem.getStatusSummary();
  assert.equal(clsSummary.id, 'tank');
  assert.match(clsSummary.name, /Tank/);
  assert.match(clsSummary.statusLine, /Morph|Heavy Plating/i);

  m.classSystem.selectClass('drone_swarm');
  clsSummary = m.classSystem.getStatusSummary();
  assert.equal(clsSummary.id, 'drone_swarm');
  assert.match(clsSummary.statusLine, /Active Bots:\s*7/i);

  // Verify pause menu renders read-only #pause-class card using getStatusSummary()
  const indexJs = fs.readFileSync('js/index.js', 'utf8');
  const simulationJs = fs.readFileSync('js/simulation.js', 'utf8');
  assert.doesNotMatch(simulationJs, /classSystem\.drawHUD\s*\(/, 'simulation.js must not invoke classSystem.drawHUD');
  assert.match(indexJs, /getStatusSummary\(\)[\s\S]*?id="pause-class"[\s\S]*?clsInfo\.statusLine/, 'js/index.js must render read-only #pause-class from getStatusSummary()');
  assert.doesNotMatch(indexJs, /id="pause-class"[\s\S]{0,400}(<button|<select|selectClass\()/i, '#pause-class must remain read-only with no switching controls');

  // Verify applying host mods during an active run activates them without overwriting guest localStorage
  NM.save();
  const savedGuestRaw = sandbox.localStorage.getItem('nmm.state.v2');
  assert.ok(savedGuestRaw, 'NM.save writes nmm.state.v2');
  NM.applyHostConfig({
    mods: ['overclock_tech', 'chaos_tech', 'new_mobs'],
    modCfg: { overclock_tech: { heatRate: 1.5 } },
    techFlags: { shieldBoost: true },
  });
  assert.equal(NM.byId.new_mobs.sel, true);
  assert.equal(NM.byId.new_mobs.on, true, 'active-run applyHostConfig turns host mods on immediately');
  assert.equal(sandbox.localStorage.getItem('nmm.state.v2'), savedGuestRaw, 'applyHostConfig must not clobber guest localStorage');

  // Verify rail arc piercing lance, enlarged black holes, and harpoon refund in source
  const bulletJs = fs.readFileSync('js/bullet.js', 'utf8');
  assert.match(bulletJs, /piercing Tesla rail-lance/);
  assert.match(bulletJs, /b\.harpoon\(muzzle,\s*null,\s*angle,\s*1\.15,\s*true,\s*24,\s*true,\s*0\.2\)/);
  assert.match(bulletJs, /r:\s*ev\s*\?\s*42\s*:\s*34/);
  assert.match(bulletJs, /pullR\s*=\s*\(ev\s*\?\s*430\s*:\s*340\)/);
});

test('Reworked weapons (nanite, vortex, scattergun, chain lightning, turret deployer, summon gun) have distinct mechanics & MP fixes are wired', () => {
  const bulletJs = fs.readFileSync('js/bullet.js', 'utf8');
  const mpJs = fs.readFileSync('js/multiplayer.js', 'utf8');
  const playerJs = fs.readFileSync('js/player.js', 'utf8');
  const levelJs = fs.readFileSync('js/level.js', 'utf8');

  // Reworked weapon mechanics in bullet.js
  assert.match(bulletJs, /hex-cutter swarms[\s\S]*lattice implosion/);
  assert.match(bulletJs, /cyclonic wind-blade discs[\s\S]*updraft shear/);
  assert.match(bulletJs, /double-helix quantum waves[\s\S]*phase-slug/);
  assert.match(bulletJs, /forked Tesla arcs[\s\S]*storm pylons/);
  assert.match(bulletJs, /magnetic turrets[\s\S]*intercept pulse/);
  assert.match(bulletJs, /Void-Glyph Archons[\s\S]*converging slash/);

  // Multiplayer fixes: unticked Exit Match save checkbox, held block mask phasing, exit door ripple/charge sync, shared Experiment Mode
  assert.match(mpJs, /okLabel:\s*host\s*\?\s*'End match'\s*:\s*'Leave',\s*checked:\s*false/);
  assert.match(mpJs, /renderExpHeader\s*\(\)/);
  assert.match(mpJs, /launchSharedExperiment\s*\(/);
  assert.match(mpJs, /getExitVisualState/);
  assert.match(mpJs, /getExitActors/);
  assert.match(playerJs, /holdingTarget[\s\S]*collisionFilter\.mask/);
  assert.match(levelJs, /getExitVisualState/);
  assert.match(levelJs, /getExitActors/);
});

test('all 77 guns and 26 fields resolve distinct bespoke SVG icons via ngonIcons', () => {
  const iconSandbox = { window: null, globalThis: null, console };
  iconSandbox.window = iconSandbox;
  iconSandbox.globalThis = iconSandbox;
  vm.createContext(iconSandbox);
  vm.runInContext(fs.readFileSync('js/ui-icons.js', 'utf8'), iconSandbox, { filename: 'js/ui-icons.js' });

  const baseGuns = [
    'nail gun', 'shotgun', 'super balls', 'wave', 'missiles', 'spores',
    'drones', 'foam', 'harpoon', 'laser', 'mine', 'grenades',
  ];
  const baseFields = [
    'field emitter', 'standing wave', 'perfect diamagnetism', 'negative mass',
    'molecular assembler', 'plasma torch', 'time dilation', 'metamaterial cloaking',
    'pilot wave', 'wormhole', 'grappling hook', 'portal',
  ];
  const allGuns = [...baseGuns, ...ALL_WEAPON_KEYS];
  const allFields = [...baseFields, ...ALL_FIELD_KEYS, 'infinity'];
  assert.equal(allGuns.length, 77);
  assert.equal(allFields.length, 26);

  const fallbackSentinel = iconSandbox.ngonIcons.gunSvg('__unknown_sentinel__');
  const gunSvgs = new Set();
  for (const name of allGuns) {
    const svg = iconSandbox.ngonIcons.gunSvg(name);
    assert.match(svg, /viewBox="0 0 32 32"/, `gun icon missing 32x32 viewBox for ${name}`);
    assert.notEqual(svg, fallbackSentinel);
    assert.doesNotMatch(svg, /<circle cx="16" cy="16" r="10" fill="none" stroke="var\(--ui-accent,#0891b2\)" stroke-width="2"\/>/, `gun ${name} should use bespoke icon, not hash fallback`);
    gunSvgs.add(svg);
  }
  assert.equal(gunSvgs.size, 77, 'every one of the 77 guns must have a distinct silhouette');

  const fieldSvgs = new Set();
  for (const name of allFields) {
    const svg = iconSandbox.ngonIcons.fieldSvg(name);
    assert.match(svg, /viewBox="0 0 32 32"/, `field icon missing 32x32 viewBox for ${name}`);
    assert.doesNotMatch(svg, /<polygon points="16\.0,6\.0/, `field ${name} should use bespoke icon, not hash fallback`);
    fieldSvgs.add(svg);
  }
  assert.equal(fieldSvgs.size, 26, 'every one of the 26 fields must have a distinct silhouette');

  // Verify hyphenated aliases resolve identically to canonical gun/field names
  for (const [alias, canonical] of [
    ['cryo-lance', 'frost lance'],
    ['chrono-crossbow', 'crossbow'],
    ['bio-tether', 'tether'],
    ['plasma-whip', 'plasma whip'],
    ['portal', 'portal gun'],
    ['phase shift field', 'phase-shift field'],
    ['tachyon', 'tachyonic field'],
    ['singularity', 'singularity field'],
  ]) {
    if (ALL_WEAPON_KEYS.includes(canonical) || baseGuns.includes(canonical)) {
      assert.equal(iconSandbox.ngonIcons.gunSvg(alias), iconSandbox.ngonIcons.gunSvg(canonical), `gun alias ${alias}`);
    } else {
      assert.equal(iconSandbox.ngonIcons.fieldSvg(alias), iconSandbox.ngonIcons.fieldSvg(canonical), `field alias ${alias}`);
    }
  }
});

test('UI Overhaul lives in Mods menu as localOnly (not Settings), HUD Editor is draggable/collapsible, and circular minimap border extrudes cleanly', () => {
  const modsJs = fs.readFileSync('js/mods.js', 'utf8');
  const html = fs.readFileSync('index.html', 'utf8');
  const indexJs = fs.readFileSync('js/index.js', 'utf8');

  assert.match(modsJs, /id:\s*"ui_overhaul"[\s\S]*?localOnly:\s*true/);
  assert.doesNotMatch(html, /id="ui-overhaul-toggle"/);
  assert.doesNotMatch(html, /id="ui-overhaul-customize"/);
  assert.doesNotMatch(indexJs, /id="pause-ui-overhaul"/);

  const env = createGameSandbox();
  const { NM, sandbox } = env;
  assert.ok(NM.byId.ui_overhaul, 'ui_overhaul must exist inside ngonMods');
  assert.equal(NM.byId.ui_overhaul.localOnly, true, 'ui_overhaul must be localOnly');
  assert.ok(NM.packs.some((p) => p.id === 'ui_overhaul'), 'UI Overhaul pack exists in Mods menu');

  sandbox.localStorage.setItem('ngon_ui_overhaul_v2', JSON.stringify({
    enabled: true,
    idleFade: false,
    panels: { minimap: { scale: 115 } },
  }));

  const makeDomEl = (tag = 'div') => {
    const el = {
      tagName: String(tag).toUpperCase(),
      id: '',
      className: '',
      value: '',
      checked: false,
      title: '',
      innerHTML: '',
      textContent: '',
      style: {},
      dataset: {},
      children: [],
      listeners: {},
      offsetWidth: 200,
      offsetHeight: 60,
      getBoundingClientRect() { return { left: 100, top: 20, width: 200, height: 60 }; },
      classList: {
        _set: new Set(),
        add(...c) { c.forEach((x) => this._set.add(x)); },
        remove(...c) { c.forEach((x) => this._set.delete(x)); },
        toggle(x, f) {
          if (f === undefined) {
            if (this._set.has(x)) { this._set.delete(x); return false; }
            this._set.add(x); return true;
          }
          if (f) { this._set.add(x); return true; }
          this._set.delete(x); return false;
        },
        contains(x) { return this._set.has(x); },
      },
      appendChild(ch) { this.children.push(ch); ch.parentNode = this; return ch; },
      addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
      querySelector(sel) {
        if (sel.startsWith('#')) {
          return findById(this, sel.slice(1)) || makeDomEl('div');
        }
        return makeDomEl('div');
      },
      querySelectorAll() { return []; },
      closest() { return null; },
      focus() {},
      blur() {},
      getContext() {
        return {
          setTransform() {}, clearRect() {}, save() {}, restore() {},
          beginPath() {}, closePath() {}, clip() {}, arc() {}, moveTo() {}, lineTo() {},
          fill() {}, stroke() {},
          createRadialGradient() { return { addColorStop() {} }; },
        };
      },
    };
    return el;
  };
  const byId = new Map();
  const findById = (root, id) => {
    if (root.id === id) return root;
    for (const ch of root.children || []) {
      const f = findById(ch, id);
      if (f) return f;
    }
    return null;
  };
  const uiDoc = {
    readyState: 'complete',
    body: makeDomEl('body'),
    head: makeDomEl('head'),
    createElement(tag) { return makeDomEl(tag); },
    getElementById(id) {
      if (!byId.has(id)) {
        const el = makeDomEl('div');
        el.id = id;
        byId.set(id, el);
      }
      return byId.get(id);
    },
  };
  for (const id of ['choose-grid', 'pause-grid-left']) uiDoc.getElementById(id);

  const uiSandbox = {
    window: null,
    globalThis: null,
    document: uiDoc,
    localStorage: sandbox.localStorage,
    ngonMods: NM,
    console,
    Math, Number, String, Boolean, Array, Object, Set, Map, JSON, Infinity,
    innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
    performance: { now: () => 2000 },
    requestAnimationFrame() { return 1; },
    setTimeout, clearTimeout, setInterval() { return 1; },
    addEventListener() {},
    getComputedStyle: () => ({ width: '200px', height: '60px' }),
    simulation: { onTitlePage: false, paused: false, isChoosing: false },
    level: { levelsCleared: 0, exit: { x: 100, y: 0 } },
    map: [], body: [], mob: [], powerUp: [],
    m: { health: 1, maxHealth: 1, energy: 1, maxEnergy: 1, fieldMode: 0, fieldUpgrades: [{ name: 'field emitter' }], pos: { x: 0, y: 0 }, defense: () => 1 },
    b: { inventory: [], guns: [], activeGun: 0 },
  };
  uiSandbox.window = uiSandbox;
  uiSandbox.globalThis = uiSandbox;
  vm.createContext(uiSandbox);
  vm.runInContext(fs.readFileSync('js/ui-icons.js', 'utf8'), uiSandbox, { filename: 'js/ui-icons.js' });
  vm.runInContext(fs.readFileSync('js/ui-overhaul.js', 'utf8'), uiSandbox, { filename: 'js/ui-overhaul.js' });

  // Migrated enabled=true into NM.byId.ui_overhaul when nmm.localOnly.v1 had no explicit ui_overhaul entry
  assert.equal(uiSandbox.ngonUI.isEnabled(), true);
  assert.equal(NM.byId.ui_overhaul.sel, true);

  // Verify circular bezel CSS & no rectangular outline on minimap during editing
  const uiCss = fs.readFileSync('js/ui-overhaul.js', 'utf8');
  assert.match(uiCss, /#ui-zone-minimap\s*\{[\s\S]*?width:\s*148px;[\s\S]*?height:\s*148px;[\s\S]*?padding:\s*4px;[\s\S]*?border-radius:\s*50%;[\s\S]*?border:\s*2px solid #334155/);
  assert.match(uiCss, /#ui-minimap-canvas\s*\{[\s\S]*?width:\s*136px;[\s\S]*?height:\s*136px;[\s\S]*?border-radius:\s*50%/);
  assert.match(uiCss, /#ngon-ui-root\.editing #ui-zone-minimap\s*\{[^}]*outline:\s*none/);
  assert.match(uiCss, /id="ui-ed-grip"/);
  assert.match(uiCss, /id="ui-ed-collapse"/);
  assert.match(uiCss, /#ngon-editor-bar\.is-collapsed \.ui-ed-controls\s*\{\s*display:\s*none;\s*\}/);

  // Pause & upgrade screens still suppress vanilla HUD while hiding Overhaul HUD
  uiSandbox.simulation.paused = true;
  uiSandbox.ngonUI.setEnabled(true);
  assert.equal(uiDoc.body.classList.contains('ngon-ui-overhaul-active'), true);
  assert.equal(uiSandbox.ngonUI.isActive(), false);

  uiSandbox.simulation.paused = false;
  uiSandbox.simulation.isChoosing = true;
  uiSandbox.ngonUI.syncFromMod(true);
  assert.equal(uiDoc.body.classList.contains('ngon-ui-overhaul-active'), true);
  assert.equal(uiSandbox.ngonUI.isActive(), false);

  uiSandbox.simulation.isChoosing = false;
  uiSandbox.ngonUI.syncFromMod(true);
  assert.equal(uiSandbox.ngonUI.isActive(), true);

  uiSandbox.ngonUI.setEnabled(false);
  assert.equal(NM.byId.ui_overhaul.sel, false, 'setEnabled(false) pushes back to NM.byId.ui_overhaul');
  assert.equal(uiDoc.body.classList.contains('ngon-ui-overhaul-active'), false);
});

test('Deleted utility/cheat/cosmetic mods are pruned, Motion Trail & Skin Painter are standalone cards, and utilities live in Settings', () => {
  const env = createGameSandbox();
  const { NM } = env;
  for (const gone of ['sp_minimap', 'stopwatch', 'fps', 'hpbars', 'dmgnums', 'aim', 'gamepad', 'god', 'infammo', 'infenergy', 'rapid', 'gravity', 'speed', 'sandbox', 'crosshair']) {
    assert.equal(NM.byId[gone], undefined, `removed mod ${gone} must not exist`);
  }
  for (const gonePack of ['hud_plus', 'controls_plus', 'cheats_plus', 'cosmetic_plus', 'weapons_plus', 'fields_plus', 'classes_plus', 'tech_plus']) {
    assert.equal(NM.packById[gonePack], undefined, `removed pack ${gonePack} must not exist`);
  }
  assert.deepEqual(Array.from(NM.packs.map((p) => p.id)), ['more_player_content', 'mobs_plus', 'immersion_fx', 'tactical_physics', 'ui_overhaul', 'trail', 'skin']);
  assert.equal(NM.packById.trail.standaloneModId, 'trail');
  assert.equal(NM.packById.skin.standaloneModId, 'skin');
  assert.equal(NM.packById.ui_overhaul.standaloneModId, 'ui_overhaul');

  const html = fs.readFileSync('index.html', 'utf8');
  const indexJs = fs.readFileSync('js/index.js', 'utf8');
  const simJs = fs.readFileSync('js/simulation.js', 'utf8');
  const playerJs = fs.readFileSync('js/player.js', 'utf8');

  assert.match(html, /id="speedrun-timer"/);
  assert.match(html, /id="aim-assist"/);
  assert.match(html, /id="gamepad-support"/);
  assert.doesNotMatch(html, /id="enable-gamepad"/);
  assert.match(indexJs, /id="pause-speedrun-timer"/);
  assert.match(indexJs, /id="pause-aim-assist"/);
  assert.match(indexJs, /id="pause-gamepad-support"/);
  assert.match(indexJs, /_utilModsMigrated[\s\S]*_legacyUtilMigration/);
  assert.match(simJs, /drawSpeedrunTimer\s*\(/);
  assert.match(simJs, /pollGamepad\s*\(/);
  assert.match(playerJs, /localSettings\.aimAssist/);
});

test('New Enemy Content renames Mobs/Bosses cleanly and filters per-boss spawns via NM.isBossEnabled', () => {
  const env = createGameSandbox();
  const { NM } = env;
  const mobsPack = NM.packById.mobs_plus;
  assert.equal(mobsPack.name, 'New Enemy Content');
  assert.equal(NM.byId.new_mobs.name, 'Mobs');
  assert.equal(NM.byId.coop_bosses.name, 'Bosses');
  assert.equal(NM.BOSS_ITEMS.length, 4);

  assert.equal(NM.isCoopBossEnabled(), false);
  NM.select('coop_bosses', true, true);
  assert.equal(NM.isCoopBossEnabled(), true);
  assert.equal(NM.isBossEnabled('chronoWardenBoss'), true);

  NM.byId.coop_bosses.cfg.chronoWardenBoss = false;
  assert.equal(NM.isBossEnabled('chronoWardenBoss'), false);
  assert.equal(NM.isBossEnabled('prismArchitectBoss'), true);
  assert.equal(NM.isCoopBossEnabled(), true);

  for (const [bossId] of NM.BOSS_ITEMS) NM.byId.coop_bosses.cfg[bossId] = false;
  assert.equal(NM.isCoopBossEnabled(), false, 'all bosses toggled off disables boss spawns even if coop_bosses is checked');

  const spawnJs = fs.readFileSync('js/spawn.js', 'utf8');
  assert.match(spawnJs, /window\.ngonMods\.isBossEnabled\s*\(/);
});

test('Main Menu Scroll Wheel removes Multiplayer/badges/descriptions/W-S hijacking, Create Lobby has Username & Mods above DM z-index, and title guards missing splash mouse', () => {
  const mpJs = fs.readFileSync('js/multiplayer.js', 'utf8');
  const titleJs = fs.readFileSync('js/title.js', 'utf8');
  const menuJs = fs.readFileSync('js/ui-menu.js', 'utf8');

  // Multiplayer DM/banner z-indexes exceed #ngon-lobby-overlay (10030) and setName helper exists
  assert.match(mpJs, /#mp-dm\{[^}]*z-index:10060/);
  assert.match(mpJs, /#mp-dmt\{[^}]*z-index:10065/);
  assert.match(mpJs, /#mp-notice\{[^}]*z-index:10070/);
  assert.match(mpJs, /z-index:10055/);
  assert.match(mpJs, /setName\s*\(/);

  // Title guards removed splash-mouse SVG
  assert.match(titleJs, /const mouseEl = document\.getElementById\("splash-mouse"\)[\s\S]*mouseEl \? mouseEl\.getBoundingClientRect\(\) : null/);

  // Menu CSS hides floating #mp-dmb when on title wheel and removes foot description styles/keys W/S
  assert.match(menuJs, /body\.ngon-menu-active #mp-dmb[\s\S]*display:\s*none\s*!important/);
  assert.doesNotMatch(menuJs, /getOnlineBadge/);
  assert.doesNotMatch(menuJs, /e\.code === "KeyW"|e\.code === "KeyS"/);
  assert.doesNotMatch(menuJs, /id:\s*"multiplayer"/);

  // Simulate menu wheel order, ArrowUp/Down vs W/S behavior, and Create Lobby DOM
  const listeners = {};
  const els = new Map();
  const mk = (tag = 'div') => ({
    tagName: String(tag).toUpperCase(),
    id: '',
    className: '',
    value: '',
    checked: false,
    innerHTML: '',
    textContent: '',
    style: {},
    dataset: {},
    children: [],
    classList: {
      _set: new Set(),
      add(...c) { c.forEach((x) => this._set.add(x)); },
      remove(...c) { c.forEach((x) => this._set.delete(x)); },
      toggle(x, f) {
        if (f === undefined) {
          if (this._set.has(x)) { this._set.delete(x); return false; }
          this._set.add(x); return true;
        }
        if (f) { this._set.add(x); return true; }
        this._set.delete(x); return false;
      },
      contains(x) { return this._set.has(x); },
    },
    setAttribute() {},
    appendChild(c) { this.children.push(c); return c; },
    addEventListener(ev, fn) { (listeners[ev] ||= []).push(fn); },
    querySelector(sel) {
      if (sel === '#ngon-mw-list') return this._mwList || (this._mwList = mk('div'));
      if (sel === '#ngon-sub-title') return this._st || (this._st = mk('span'));
      if (sel === '#ngon-sub-body') return this._sb || (this._sb = mk('div'));
      return mk('div');
    },
    querySelectorAll() { return []; },
  });
  const doc = {
    readyState: 'complete',
    body: mk('body'),
    head: mk('head'),
    createElement(t) { return mk(t); },
    getElementById(id) {
      if (!els.has(id)) { const e = mk('div'); e.id = id; els.set(id, e); }
      return els.get(id);
    },
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };
  let setNameCalledWith = null;
  let dmOpened = false;
  const winListeners = {};
  const menuSandbox = {
    window: null,
    globalThis: null,
    document: doc,
    console,
    Math,
    String,
    Array,
    Number,
    innerHeight: 900,
    setTimeout,
    clearTimeout,
    setInterval() { return 1; },
    clearInterval() {},
    MutationObserver: class { observe() {} },
    getComputedStyle: () => ({ display: 'none' }),
    addEventListener(ev, fn) { (winListeners[ev] ||= []).push(fn); },
    simulation: { onTitlePage: true, startGame() {} },
    levelEditor: { open() {} },
    NMM: { open() {} },
    ngonMP: {
      S: { id: 'p1', name: 'Pilot', baseName: 'Pilot', room: { mode: 'coop', max: 8, ask: false, share: true, scaleWithPlayers: false }, pvp: false, isHost: true },
      core: { MP_MODES: [{ id: 'coop', label: 'Co-op' }], getModeConfig: () => ({ pvp: false, desc: '' }) },
      hasPeers: () => false,
      getPeers: () => [],
      setRoom() {},
      lobby: {
        getSeed: () => '',
        communityOn: () => false,
        getDirectory: () => [],
        openDMs: () => { dmOpened = true; },
        setName: (v) => { setNameCalledWith = v; },
      },
    },
  };
  menuSandbox.window = menuSandbox;
  menuSandbox.globalThis = menuSandbox;
  vm.createContext(menuSandbox);
  vm.runInContext(fs.readFileSync('js/ui-menu.js', 'utf8'), menuSandbox, { filename: 'js/ui-menu.js' });

  const labels = Array.from(doc.body.children[0]._mwList.innerHTML.matchAll(/<span>([^<]+)<\/span>/g)).map((m) => m[1]);
  assert.deepEqual(labels, ['Play', 'Multiplayer', 'Mods', 'Messages', 'Training', 'Experiment', 'Level Editor', 'Settings', 'Controls', 'Updates', 'About', 'Music']);
  assert.equal(labels.indexOf('Mods'), labels.indexOf('Multiplayer') + 1, 'Mods sits immediately below Multiplayer');
  assert.equal(labels.includes('Messages'), true);
  assert.equal(labels.includes('Create Lobby'), false);

  // KeyW/KeyS do not move the wheel; ArrowDown moves it cleanly
  const kd = winListeners.keydown || [];
  let preventedW = false;
  kd.forEach((fn) => fn({ key: 'w', code: 'KeyW', target: doc.body, preventDefault() { preventedW = true; }, stopPropagation() {} }));
  assert.equal(preventedW, false, 'W key must not be hijacked by wheel');
  const activeBeforeArrow = doc.body.children[0]._mwList.innerHTML.match(/is-active"[^>]*>\s*<span>([^<]+)<\/span>/)[1];
  assert.equal(activeBeforeArrow, 'Play');

  kd.forEach((fn) => fn({ key: 'ArrowDown', code: 'ArrowDown', target: doc.body, preventDefault() {}, stopPropagation() {} }));
  const activeAfterArrow = doc.body.children[0]._mwList.innerHTML.match(/is-active"[^>]*>\s*<span>([^<]+)<\/span>/)[1];
  assert.equal(activeAfterArrow, 'Multiplayer');

  menuSandbox.ngonMenu.openLobby();
  const lobbyHtml = doc.body.children[2].innerHTML;
  assert.match(lobbyHtml, /id="lb-username"/, 'Create Lobby includes Username field');
  assert.match(lobbyHtml, /id="lb-mods-btn">Mods<\/button>/, 'Create Lobby includes Mods button');
  menuSandbox.ngonMP.lobby.setName('Nova');
  menuSandbox.ngonMP.lobby.openDMs();
  assert.equal(setNameCalledWith, 'Nova');
  assert.equal(dmOpened, true);
});

test('Mods menu uses Config buttons, modded bosses use simplified names, and Enemy Names setting draws nameplates above mobs', () => {
  const modmenuJs = fs.readFileSync('js/modmenu.js', 'utf8');
  const modsJs = fs.readFileSync('js/mods.js', 'utf8');
  const uiJs = fs.readFileSync('js/ui-overhaul.js', 'utf8');
  const html = fs.readFileSync('index.html', 'utf8');
  const indexJs = fs.readFileSync('js/index.js', 'utf8');

  // 1. "Tune" buttons replaced with "Config"
  assert.doesNotMatch(modmenuJs, /"Tune"|click Tune|List\/Tune/);
  assert.match(modmenuJs, /data-act="sub-settings">[^>]*Config/);
  assert.match(modmenuJs, /pack\.localOnly \? "Customize" : "Config"/);

  // 2. Simplified boss names across mods.js & ui-overhaul.js
  for (const oldName of ['Chrono-Warden', 'Prism Architect', 'Magnet Sovereign', 'Swarm Nexus']) {
    assert.equal(modsJs.includes(oldName), false, `Old boss name ${oldName} should not remain in js/mods.js`);
    assert.equal(uiJs.includes(oldName), false, `Old boss name ${oldName} should not remain in js/ui-overhaul.js`);
  }
  for (const newName of ['Time Keeper', 'Prism Splitter', 'Magnet Manipulator', 'Drone Hive']) {
    assert.equal(modsJs.includes(newName), true, `Simplified boss name ${newName} should exist in js/mods.js`);
  }
  assert.match(uiJs, /Time Keeper defeated!/);

  // 3. Enemy Names toggle exists in both Settings and Pause Settings
  assert.match(html, /id="show-enemy-names"[\s\S]*?Enemy Names/);
  assert.match(indexJs, /showEnemyNames\s*\(\)/);
  assert.match(indexJs, /id="pause-show-enemy-names"[\s\S]*?Enemy Names/);

  // 4. Sandbox verification of boss/mob display names & nameplate canvas drawing
  const env = createGameSandbox();
  const { NM, sandbox, mobsList } = env;
  const drawnLabels = [];
  const origFillText = sandbox.ctx.fillText;
  sandbox.ctx.fillText = function (text, x, y) {
    drawnLabels.push({ text, x, y, fillStyle: sandbox.ctx.fillStyle });
    if (origFillText) origFillText.call(this, text, x, y);
  };

  NM.select('coop_bosses', true, true);
  NM.select('new_mobs', true, true);
  NM.applySelection();

  const bossNames = sandbox.spawn.mobsPlusBossList.map((id) => {
    const bMob = sandbox.spawn[id](300, 0);
    return sandbox.mobs.getDisplayName(bMob);
  });
  assert.deepEqual(Array.from(bossNames), ['Time Keeper', 'Prism Splitter', 'Magnet Manipulator', 'Drone Hive']);

  sandbox.spawn.starter(120, 0);
  const starter = mobsList[mobsList.length - 1];
  const beforeBoss = mobsList.length;
  sandbox.spawn.shooterBoss(220, 0);
  const shooterBoss = mobsList.slice(beforeBoss).find((mb) => mb && !mb.shield);
  const splitter = sandbox.spawn.nmVariant('splitter', 180, 0);
  const cloaker = sandbox.spawn.nmVariant('cloaker', 420, 0);
  const cloakerRole = sandbox.mobs.getRoleForMob(cloaker);
  cloakerRole.cloaked = true;

  assert.equal(sandbox.mobs.getDisplayName(starter), 'Starter');
  assert.equal(sandbox.mobs.getDisplayName(shooterBoss), 'Shooter Boss');
  assert.equal(sandbox.mobs.getDisplayName(splitter), 'Splitter');

  // Off by default: draws nothing even during drawModOverlays()
  sandbox.localSettings.showEnemyNames = false;
  sandbox.mobs.drawModOverlays();
  assert.equal(drawnLabels.length, 0, 'drawEnemyNames must draw nothing when showEnemyNames is false');

  // Enabled: draws living visible mob/boss names above bounds, skips cloaked cloaker & shields
  sandbox.localSettings.showEnemyNames = true;
  sandbox.mobs.drawModOverlays();
  const texts = drawnLabels.map((d) => d.text);
  assert.equal(texts.includes('Time Keeper'), true);
  assert.equal(texts.includes('Prism Splitter'), true);
  assert.equal(texts.includes('Magnet Manipulator'), true);
  assert.equal(texts.includes('Drone Hive'), true);
  assert.equal(texts.includes('Starter'), true);
  assert.equal(texts.includes('Shooter Boss'), true);
  assert.equal(texts.includes('Splitter'), true);
  assert.equal(texts.includes('Cloaker'), false, 'Cloaked cloaker must not leak its position via nameplate');
  assert.ok(mobsList.length > 0);
});

test('Magnet Gun extends grab/launch range, ignores player collision while held/thrown, and weapon ranges are balanced', () => {
  const env = createGameSandbox();
  const { NM, sandbox, m, b, input, player, bodiesList, mobsList, stepFrame } = env;
  NM.select('weapons_plus', true, true);
  NM.applySelection();

  const mgIdx = b.guns.findIndex((g) => g && g.modId === 'magnet_gun');
  assert.equal(mgIdx, 41);
  const mg = b.guns[mgIdx];
  b.giveGuns('magnet gun');
  b.activeGun = mgIdx;
  m.angle = 0;
  sandbox.Body.setPosition(player, { x: 0, y: 0 });
  m.pos = player.position;

  // Block at 480px (beyond old 290px, inside new 560px) and block at 680px (inside 760px with Flux Capacitor)
  const nearBlock = sandbox.Bodies.rectangle(480, 0, 32, 32, {
    collisionFilter: {
      category: sandbox.cat.body,
      mask: sandbox.cat.player | sandbox.cat.map | sandbox.cat.body | sandbox.cat.bullet | sandbox.cat.mob | sandbox.cat.mobBullet,
    },
  });
  const farBlock = sandbox.Bodies.rectangle(680, 0, 32, 32, {
    collisionFilter: {
      category: sandbox.cat.body,
      mask: sandbox.cat.player | sandbox.cat.map | sandbox.cat.body | sandbox.cat.bullet | sandbox.cat.mob | sandbox.cat.mobBullet,
    },
  });
  bodiesList.push(nearBlock, farBlock);

  input.fire = true;
  mg.tickDraw(false);
  assert.equal(mg._s.held.includes(nearBlock), true, 'Magnet Gun grabs blocks out to 560px');
  assert.equal(mg._s.held.includes(farBlock), false, 'Block at 680px waits until Flux Capacitor increases range to 760px');
  assert.equal(nearBlock.collisionFilter.mask & sandbox.cat.player, 0, 'Held block clears cat.player so it cannot collide with player');

  // With Flux Capacitor, farBlock at 680px is also grabbed and loses cat.player while orbiting
  sandbox.tech.giveTech('flux capacitor');
  mg.tickDraw(false);
  assert.equal(mg._s.held.includes(farBlock), true, 'Flux Capacitor extends Magnet Gun grab range to 760px');
  assert.equal(farBlock.collisionFilter.mask & sandbox.cat.player, 0, 'Orbiting farBlock clears cat.player');

  // Release fire -> launches blocks toward mouseInGame without instantly hitting player, then solidifies past 100px
  sandbox.simulation.mouseInGame = { x: 900, y: 0 };
  input.fire = false;
  mg.tickDraw(false);
  assert.equal(mg._s.held.length, 0, 'Releasing fire launches all held blocks');
  assert.equal(nearBlock.isPlayerThrow, true);
  assert.equal(nearBlock.collisionFilter.mask & sandbox.cat.player, 0, 'Launched block stays player-phasing immediately on throw');

  // Move launched blocks >100px away and advance ephemera cycles so solidifyThrownBlock restores cat.player
  sandbox.Body.setPosition(nearBlock, { x: 250, y: 0 });
  sandbox.Body.setPosition(farBlock, { x: 280, y: 0 });
  stepFrame(16);
  assert.equal(nearBlock.collisionFilter.mask & sandbox.cat.player, sandbox.cat.player, 'solidifyThrownBlock restores cat.player after clearing 100px');
  assert.equal(farBlock.collisionFilter.mask & sandbox.cat.player, sandbox.cat.player, 'solidifyThrownBlock restores cat.player on all launched blocks');

  // Swapping weapons while holding cleanly releases held blocks via solidifyThrownBlock
  bodiesList.splice(bodiesList.indexOf(farBlock), 1);
  sandbox.Body.setPosition(nearBlock, { x: 200, y: 0 });
  input.fire = true;
  mg.tickDraw(false);
  assert.equal(mg._s.held.length, 1);
  assert.equal(nearBlock.collisionFilter.mask & sandbox.cat.player, 0);
  b.activeGun = 0;
  mg.tickDraw(false);
  assert.equal(mg._s.held.length, 0, 'Swapping away releases held blocks');
  stepFrame(16);
  assert.equal(nearBlock.collisionFilter.mask & sandbox.cat.player, sandbox.cat.player);

  // Alt-fire repulse burst reaches 290px
  b.activeGun = mgIdx;
  sandbox.spawn.starter(270, 0);
  const target = mobsList[mobsList.length - 1];
  const hpBefore = target.health;
  m.cycle = 100;
  mg.altFire(true);
  assert.ok(target.health < hpBefore, 'Magnet Gun repulse burst damages mobs out to 290px');

  // Vortex disc vertical launch matches horizontal speed (21, not 14)
  const vxIdx = b.guns.findIndex((g) => g && g.modId === 'vortex_cannon');
  b.giveGuns('vortex');
  b.activeGun = vxIdx;
  m.angle = Math.PI / 2;
  b.guns[vxIdx].fire();
  const disc = b.guns[vxIdx]._s.rings[b.guns[vxIdx]._s.rings.length - 1];
  assert.ok(disc, 'Vortex fires a disc projectile');
  assert.ok(Math.abs(disc.vy - 21) < 0.01, `Vortex vertical launch speed should match horizontal 21, got ${disc.vy}`);

  // Verify updated reasonable ranges in bullet.js
  const bulletJs = fs.readFileSync('js/bullet.js', 'utf8');
  assert.match(bulletJs, /const range = 480 \* \(focused/);
  assert.match(bulletJs, /const novaR = 320 \*/);
  assert.match(bulletJs, /b\.rayCast\(player\.position\.x, player\.position\.y, m\.angle, 1250\)/);
  assert.match(bulletJs, /const jumpRange = Math\.round\(360 \* \(hv \? 1\.35 : 1\)\);/);
  assert.match(bulletJs, /const maxLen = Math\.round\(420 \*/);
  assert.match(bulletJs, /b\.rayCast\(player\.position\.x, player\.position\.y, m\.angle, 500\)/);
  assert.match(bulletJs, /const range = \(doppler && movingForward\) \? 1150 : 920;/);
  assert.match(bulletJs, /const restR = S\.lungeT > 0 \? 270 :/);
  assert.match(bulletJs, /const maxLen = S\.lungeT > 0 \? 310 :/);
  assert.match(bulletJs, /const coneRange = 540 \* \(forked \? 1\.25 : 1\);/);
  assert.match(bulletJs, /const spawnHit = b\.rayCast\(m\.pos\.x, m\.pos\.y, m\.angle, 560, 8\);/);
  assert.match(bulletJs, /const range = 650 \* \(matrix \? 1\.35 : 1\);/);
  assert.match(bulletJs, /const maxR = 460;/);
  assert.match(bulletJs, /const grabR = flux \? 760 : 560;/);
  assert.match(bulletJs, /b\.rayCast\(m\.pos\.x, m\.pos\.y, m\.angle, 780, 12\)/);
});

test('Modded weapons and fields have balanced damage and do not one-shot Tier 1 bosses', () => {
  const env = createGameSandbox();
  const { NM, sandbox, m, b, input, player, mobsList } = env;
  NM.select('weapons_plus', true, true);
  NM.select('fields_plus', true, true);
  NM.applySelection();

  const spawnFreshT1Boss = (x = 90, y = 0) => {
    const startIdx = mobsList.length;
    sandbox.spawn.shooterBoss(x, y);
    const boss = mobsList.slice(startIdx).find((mb) => mb && !mb.shield);
    assert.ok(boss, 'T1 shooterBoss spawned');
    return boss;
  };

  // Every modded field activation + release (12..18) leaves a T1 boss well above 0 HP
  sandbox.Body.setPosition(player, { x: 0, y: 0 });
  m.pos = player.position;
  for (let fieldIdx = 12; fieldIdx <= 18; fieldIdx++) {
    const boss = spawnFreshT1Boss(65, 0);
    m.setField(fieldIdx);
    m.energy = 1;
    m.coupling = 0;
    const fObj = m.fieldUpgrades[fieldIdx];
    fObj.charge = 1; // test worst-case peak charge
    input.field = true;
    m.cycle += 20;
    m.hold();
    if (fObj.charge !== undefined) fObj.charge = 1;
    input.field = false;
    m.cycle += 1;
    m.hold();
    assert.equal(boss.alive, true, `Modded field ${fObj.name} must not one-shot a T1 boss (hp=${boss.health})`);
    assert.ok(boss.health > 0.45, `Modded field ${fObj.name} single hit left boss too low: hp=${boss.health}`);
    boss.alive = false;
  }

  // Charged sniper shot & glaive bounce math do not one-shot a T1 boss
  const sniperIdx = b.guns.findIndex((g) => g && g.modId === 'sniper');
  b.giveGuns('sniper');
  b.activeGun = sniperIdx;
  const sniperBoss = spawnFreshT1Boss(260, 0);
  const sniperBossStartHp = sniperBoss.health;
  m.angle = 0;
  input.fire = true;
  b.guns[sniperIdx].fire();
  b.guns[sniperIdx]._s.c = b.guns[sniperIdx]._s.maxC;
  b.guns[sniperIdx].do();
  input.fire = false;
  b.guns[sniperIdx].do();
  assert.ok(sniperBoss.health < sniperBossStartHp, 'Full-charge sniper release must actually hit T1 boss');
  assert.equal(sniperBoss.alive, true, `Full-charge sniper shot must not one-shot T1 boss (hp=${sniperBoss.health})`);
  assert.ok(sniperBoss.health > 0.4, `Full-charge sniper left boss at ${sniperBoss.health}`);

  assert.ok(sandbox.window.ngonModBalance.computeGlaiveBounceDmg(1.5, 4, true) < 4.5, 'Glaive bounce damage remains bounded');

  // Verify Community Original / Weapons+ modded weapons and modded fields stay within base damage caps
  const bulletJs = fs.readFileSync('js/bullet.js', 'utf8');
  const moddedWeaponsSection = bulletJs.slice(bulletJs.indexOf('{ //12: sword'), bulletJs.indexOf('{ //42: reversal red'));
  for (const line of moddedWeaponsSection.split('\n')) {
    if (!line.includes('b.hitMob(')) continue;
    // Match numeric literal used directly as base damage argument: b.hitMob(target, <NUM>
    const mHit = line.match(/b\.hitMob\(\s*[^,]+,\s*(\d+(?:\.\d+)?)\s*(?:,|\*|\))/);
    if (mHit) {
      const baseDmg = Number(mHit[1]);
      assert.ok(baseDmg <= 4.5, `Modded weapon base hitMob damage too high (${baseDmg}) on line: ${line.trim()}`);
    }
  }

  const playerJs = fs.readFileSync('js/player.js', 'utf8');
  const moddedFieldsSection = playerJs.slice(playerJs.indexOf('name: "tachyonic field"'));
  for (const line of moddedFieldsSection.split('\n')) {
    const mFld = line.match(/mb\.damage\(\s*(\d+(?:\.\d+)?)/);
    if (mFld) {
      assert.ok(Number(mFld[1]) < 5, `Modded field pulse damage too high (${mFld[1]}) on line: ${line.trim()}`);
    }
  }
});

test('Spear phalanx combo, Rebar pin-grid/drag, Flank thruster/pincer, Sniper lock/ricochet, and Black Hole/weapon VFX execute cleanly', () => {
  const env = createGameSandbox();
  const { NM, sandbox, b, m, input, player, mobsList, makeMockMob, stepFrame } = env;
  NM.select('weapons_plus', true, true);
  NM.select('extra_weapons_plus', true, true);
  NM.applySelection();

  // 1. Spear: 3-step sweeping phalanx combo & RMB shield sweep + 3-spear volley (no harpoon tether)
  const spearIdx = b.guns.findIndex((g) => g && g.modId === 'spear');
  const spear = b.guns[spearIdx];
  b.giveGuns('spear');
  b.activeGun = spearIdx;
  m.angle = 0;
  sandbox.Body.setPosition(player, { x: 0, y: 0 });
  const spearTarget = makeMockMob(180, 0, 22);
  spearTarget.health = 50;
  mobsList.push(spearTarget);
  spear.fire();
  assert.equal(spear._s.step, 0);
  assert.notEqual(spear._s.sweepStart, spear._s.sweepEnd, 'Spear step 0 uses a wide sweeping arc');
  assert.equal(spear._s.thrown, undefined, 'Spear should not carry old harpoon tether state');
  stepFrame(18);
  assert.ok(spearTarget.dmgTotal > 0, 'Spear phalanx sweep damages mob in reach');

  spear.fire();
  assert.equal(spear._s.step, 1);
  assert.ok(spear._s.sweepStart > spear._s.sweepEnd, 'Spear step 1 reverses sweep direction');
  stepFrame(18);

  spear.fire();
  assert.equal(spear._s.step, 2);
  assert.ok(spear._s.sweepR > 260, 'Spear step 2 finisher extends reach');
  stepFrame(20);

  m.cycle += 40;
  spear.altFire(true);
  assert.ok(spear._s.shieldT > 0, 'Spear RMB activates frontal shield sweep');
  assert.equal(spear._s.volleys.length, 3, 'Spear RMB launches 3 piercing phalanx spears');
  stepFrame(3);

  // 2. Rebar: impales & drags mobs into walls, forms electric pin tripwires, and RMB yanks + blasts
  spear.onClear();
  mobsList.length = 0;
  sandbox.Body.setPosition(player, { x: 0, y: 0 });
  sandbox.Body.setVelocity(player, { x: 0, y: 0 });
  const rebarIdx = b.guns.findIndex((g) => g && g.modId === 'rebar');
  const rebar = b.guns[rebarIdx];
  b.giveGuns('rebar');
  b.activeGun = rebarIdx;
  rebar.onClear();
  const wall = sandbox.Bodies.rectangle(360, 0, 60, 300, { isStatic: true });
  sandbox.map.push(wall);
  const dragMob = makeMockMob(180, 0, 22);
  dragMob.health = 60;
  mobsList.push(dragMob);
  rebar.fire();
  stepFrame(4);
  assert.equal(rebar._s.rods[0].drag, dragMob, 'Rebar rod impales and begins dragging non-boss mob');
  stepFrame(10);
  assert.ok(rebar._s.pins.length >= 1, 'Rebar embeds live electric pin into wall');

  // Test pin-to-pin electric tripwire + RMB magnetic yank
  rebar._s.pins.push({ x: 300, y: -120, a: 0, t: 180, maxT: 200 }, { x: 300, y: 120, a: 0, t: 180, maxT: 200 });
  const wireMob = makeMockMob(300, 0, 22);
  wireMob.health = 40;
  mobsList.push(wireMob);
  sandbox.simulation.cycle = 8;
  rebar.tickDraw(false);
  assert.ok(wireMob.dmgTotal > 0, 'Two nearby rebar pins shock enemies crossing their electric tripwire');
  assert.equal(wireMob.isSlowed, true, 'Rebar pin tripwire slows shocked targets');

  const hpBeforeYank = wireMob.health;
  m.cycle += 40;
  rebar.altFire(true);
  assert.equal(rebar._s.pins.length, 0, 'Rebar RMB consumes embedded pins');
  assert.ok(rebar._s.yanks.length >= 2, 'Rebar RMB emits magnetic yank rings');
  assert.ok(wireMob.health < hpBeforeYank, 'Rebar RMB magnetic yank damages nearby mobs');

  // 3. Flank: forward mobility thruster backblast + RMB curved pincer volley
  const flankIdx = b.guns.findIndex((g) => g && g.modId === 'flank');
  const flank = b.guns[flankIdx];
  b.giveGuns('flank');
  b.activeGun = flankIdx;
  flank.onClear();
  sandbox.Body.setVelocity(player, { x: 0, y: 0 });
  m.angle = 0;
  flank.fire();
  assert.ok(player.velocity.x > 2.5, 'Flank LMB rear thruster backblast propels player forward');
  assert.ok(flank._s.vents.length >= 1, 'Flank LMB emits rear deflective thruster backblast');
  assert.equal(flank._s.shots.length, 5, 'Flank LMB fires 3 forward flechettes + 2 angled rear ricochet casings');
  flank.onClear();
  m.cycle += 40;
  sandbox.simulation.mouseInGame = { x: 320, y: 0 };
  flank.altFire(true);
  assert.equal(flank._s.shots.length, 4, 'Flank RMB fires 4 curved pincer flechettes');
  assert.ok(flank._s.shots.every((s) => s.pincer === true));
  stepFrame(6);

  // 4. Sniper: telescopic weakpoint lock painting, Mach sabot, and RMB banked ricochet snap shot
  const sniperIdx = b.guns.findIndex((g) => g && g.modId === 'sniper');
  const sniper = b.guns[sniperIdx];
  b.giveGuns('sniper');
  b.activeGun = sniperIdx;
  sniper.onClear();
  const lockMob = makeMockMob(220, 0, 24);
  lockMob.health = 50;
  lockMob.isShielded = true;
  mobsList.push(lockMob);
  m.angle = 0;
  input.fire = true;
  sniper.fire();
  for (let i = 0; i < 14; i++) sniper.do();
  assert.ok((sniper._s.locks.get(lockMob) || 0) >= 0.45, 'Sniper charging paints weakpoint lock onto target in aim line');
  input.fire = false;
  sniper.do();
  assert.equal(lockMob.isShielded, false, 'Locked Sniper sabot strips mob shield');
  assert.ok(sniper._s.machs.length >= 1, 'Sniper sabot leaves supersonic Mach-cone rings');
  sniper.tickDraw(false);

  m.cycle += 60;
  sniper.altFire(true);
  assert.ok(sniper._s.beams.some((bm) => bm.gold === true), 'Sniper RMB fires banked gold ricochet snap shot');
  stepFrame(3);

  // 5. Black Hole Launcher & full VFX overhaul execute cleanly across all overhauled guns
  const bhIdx = b.guns.findIndex((g) => g && g.modId === 'black_hole_launcher');
  const bh = b.guns[bhIdx];
  b.giveGuns('black hole launcher');
  b.activeGun = bhIdx;
  bh.onClear();
  bh.fire();
  assert.equal(bh._s.holes.length, 1);
  assert.equal(bh._s.holes[0].motes.length, 18, 'Black Hole spawns 18 spiraling accretion motes');
  const r0 = bh._s.holes[0].motes[0].dist;
  stepFrame(2);
  assert.notEqual(bh._s.holes[0].motes[0].dist, r0, 'Black Hole motes spiral inward during stepFrame');
  m.cycle += 40;
  bh.altFire(true);
  assert.equal(bh._s.bursts.length, 1, 'Black Hole collapse triggers multi-stage collapse burst');
  stepFrame(3);

  for (const modId of ['blast', 'portal', 'ferro', 'cryo_lance', 'resonator', 'chain_lightning', 'blueprint_gun', 'flamethrower']) {
    const idx = b.guns.findIndex((g) => g && g.modId === modId);
    assert.ok(idx >= 0, `gun ${modId} exists`);
    const g = b.guns[idx];
    b.giveGuns(g.name);
    b.activeGun = idx;
    g.fire();
    stepFrame(2);
    m.cycle += 50;
    g.altFire(true);
    stepFrame(3);
  }
});

test('Gojo class: Six Eyes energy scaling, Infinity 4-hit stall/block + 30s CD, strict Red->Blue->Purple->Void unlocks, movement lock, Shifted Balance, and dual-mode cooldown HUD', () => {
  const env = createGameSandbox();
  const { NM, sandbox, m, b, mobs, spawn, simulation, player, input, mobsList, peers, makeMockMob, stepFrame } = env;
  NM.select('class_skins', true, true);
  NM.applySelection();

  // Non-Gojo cannot obtain Gojo abilities
  assert.equal(m.classSystem.isGojoActive(), false);
  b.giveGuns('reversal red');
  assert.equal(b.guns.some((g) => g && g.isGojoAbility && g.have), false);
  assert.equal(m.classSystem.getShiftedBalanceSpawnMult(), 1);
  assert.equal(m.classSystem.getShiftedBalanceDamageMult(), 1);

  // Select Gojo -> Six Eyes, Infinity (fieldMode 19), NO Red at start (unlocked from orb!), Shifted Balance active
  m.classSystem.selectClass('gojo');
  assert.equal(m.classSystem.isGojoActive(), true);
  assert.equal(m.fieldMode, 19);
  assert.equal(m.classSystem.isGojoWeaponUnlocked('reversal red'), false, 'Gojo starts without Reversal Red until picked up from weapon orb');
  assert.equal(m.classSystem.isGojoWeaponUnlocked('blue'), false);
  assert.equal(m.classSystem.isGojoWeaponUnlocked('hollow purple'), false);
  assert.equal(m.classSystem.isGojoWeaponUnlocked('unlimited void'), false);
  assert.equal(m.classSystem.getGojoNextUnlockName(), 'reversal red');
  assert.deepEqual(Array.from(b.inventory.map((idx) => b.guns[idx].name)), []);

  // Normal guns blocked; early Blue/Purple/Void blocked prior to Red unlock
  assert.equal(b.giveGuns('shotgun'), false);
  assert.equal(b.giveGuns('blue'), false);
  assert.equal(b.giveGuns('hollow purple'), false);
  assert.equal(b.giveGuns('unlimited void'), false);
  assert.equal(b.replaceGunAt(0, 'laser'), false);
  assert.equal(b.replaceGunAt(0, 'hollow purple'), false);
  b.giveGuns('all');
  assert.deepEqual(Array.from(b.inventory.map((idx) => b.guns[idx].name)), []);

  // Shifted Balance (+40% spawns, +35% enemy damage)
  assert.ok(Math.abs(m.classSystem.getShiftedBalanceSpawnMult() - 1.4) < 1e-6);
  assert.ok(Math.abs(m.classSystem.getShiftedBalanceDamageMult() - 1.35) < 1e-6);
  sandbox.level.levelsCleared = 4;
  assert.ok(Math.abs(spawn.dmgToPlayerByLevelsCleared() - (0.5 * 4 * 1.35)) < 1e-6);

  // Six Eyes 0.6x central energy multiplier
  m.energy = 1.0;
  m.spendEnergy(0.2);
  assert.ok(Math.abs(m.energy - (1.0 - 0.2 * 0.6)) < 1e-6, 'Six Eyes reduces energy consumption to 0.6x');

  // Infinity barrier stalls mobs, blocks 10 hits across direct/explosion, toggles on/off with Space clicks, then enters 30s CD
  m.energy = 1.0;
  m.health = 1.0;
  const attacker = makeMockMob(80, 0, 20);
  attacker.velocity = { x: -12, y: 0 };
  mobsList.push(attacker);
  input.field = true;
  m.fieldUpgrades[19].effect();
  m.hold();
  input.field = false; // releasing Space keeps Infinity toggled ON!
  for (let i = 0; i < 11; i++) m.hold();
  assert.equal(m.classSystem.isInfinityBlocking(), true, 'Infinity remains active after releasing Space click');
  assert.ok(attacker.velocity.x >= -1.5, `Infinity stalls inward mob velocity at barrier edge (got ${attacker.velocity.x})`);
  assert.equal(m.classSystem.getGojoState().infinityHits, 9, 'Barrier stall against attacker consumes 1 of 10 hits');
  for (let h = 2; h <= 10; h++) {
    simulation.cycle += 20;
    m.cycle += 20;
    const hitRes = m.takeDamage(0.25, true, { tag: `hit_${h}` });
    assert.equal(hitRes, false, `Hit ${h} blocked by Infinity`);
  }
  assert.equal(m.health, 1.0);
  assert.equal(m.classSystem.getGojoState().infinityHits, 0);
  assert.equal(m.classSystem.getGojoState().infinityCd, m.classSystem.GOJO_CONFIG.infinity.cooldownFrames);
  assert.equal(m.classSystem.isInfinityBlocking(), false);
  // After 10 hits break Infinity, the next hit deals damage
  assert.equal(m.takeDamage(0.1, true, { tag: 'after_break' }), true);
  assert.ok(m.health < 1.0);
  // Dual-mode Cooldown HUD test (UI Overhaul OFF vs ON) while 30s CD is active
  sandbox.window.ngonUI = { isEnabled: () => false };
  m.classSystem.updateGojoCooldownHud();
  const fieldEl = sandbox.document.getElementById('field');
  assert.ok(fieldEl.textContent.includes('30.0s'), `Expected numeric countdown when UI Overhaul OFF, got: ${fieldEl.textContent}`);
  sandbox.window.ngonUI = { isEnabled: () => true };
  const hudOn = m.classSystem.getGojoHudState();
  assert.ok(Math.abs(hudOn.infinity.cdRatio - 1) < 1e-6);

  // Click-toggle ON / OFF check after resetting CD
  m.classSystem.getGojoState().infinityCd = 0;
  m.classSystem.getGojoState().infinityHits = 10;
  input.field = true;
  m.hold();
  input.field = false;
  m.hold();
  assert.equal(m.classSystem.isInfinityBlocking(), true, 'First Space click toggles Infinity ON');
  input.field = true;
  m.hold();
  input.field = false;
  m.hold();
  assert.equal(m.classSystem.isInfinityBlocking(), false, 'Second Space click toggles Infinity OFF');
  m.health = 1.0;

  // Strict unlock progression via real Weapon Orb pickups (gun powerUps): Red -> Blue -> Hollow Purple -> Unlimited Void
  sandbox.simulation.warmShaders = sandbox.simulation.warmShaders || (() => {});
  sandbox.simulation.draw = sandbox.simulation.draw || {};
  sandbox.simulation.boldActiveGunHUD = sandbox.simulation.boldActiveGunHUD || (() => {});
  sandbox.cycle = sandbox.cycle || (() => {});
  m.energy = 1.0;
  m.angle = Math.PI * 0.5;
  sandbox.powerUps.boost.duration = 600;
  assert.equal(m.classSystem.getGojoNextUnlockName(), 'reversal red');
  for (const expectedName of ['reversal red', 'blue', 'hollow purple', 'unlimited void']) {
    sandbox.simulation.paused = false;
    sandbox.simulation.isChoosing = false;
    const orb = sandbox.powerUps.directSpawn(m.pos.x + 12, m.pos.y + 42, 'gun', false);
    assert.ok(orb, `Spawned gun orb for ${expectedName}`);
    sandbox.Body.setVelocity(player, { x: 0, y: 0 });
    input.field = true;
    for (let f = 0; f < 16 && sandbox.powerUp.length > 0; f++) {
      sandbox.Engine.update(sandbox.engine, sandbox.simulation.delta);
      sandbox.powerUps.do();
      m.hold();
    }
    input.field = false;
    m.hold();
    assert.equal(sandbox.powerUp.length, 0, `Weapon orb for ${expectedName} was collected & removed cleanly`);
    assert.ok(player.velocity.y > -2.5, `Collecting ${expectedName} orb does not launch player upward (vy=${player.velocity.y})`);
    assert.equal(sandbox.simulation.isChoosing, true, `Draft modal opened for ${expectedName}`);
    const grid = sandbox.document.getElementById('choose-grid');
    assert.ok(grid.innerHTML.includes(sandbox.ngonModBalance.formatTitleCase(expectedName)), `Draft modal offers ${expectedName} in Title Case`);
    const idx = b.guns.findIndex((g) => g && g.name === expectedName);
    assert.ok(idx >= 0);
    assert.equal(b.guns[idx].descriptionFunction(), b.guns[idx].description);
    sandbox.powerUps.choose('gun', idx);
    assert.equal(m.classSystem.isGojoWeaponUnlocked(expectedName), true);
  }
  assert.equal(b.giveGuns('unlimited void'), true);
  assert.equal(m.classSystem.getGojoNextUnlockName(), null);
  assert.deepEqual(Array.from(b.inventory.map((idx) => b.guns[idx].name)), ['reversal red', 'blue', 'hollow purple', 'unlimited void']);

  // 5th weapon orb after unlocking all 4 Gojo techniques (with no Cursed Techniques enabled) grants boost instead of empty/ammo draft
  sandbox.simulation.paused = false;
  sandbox.simulation.isChoosing = false;
  sandbox.powerUps.directSpawn(m.pos.x + 10, m.pos.y + 40, 'gun', false);
  input.field = true;
  for (let f = 0; f < 16 && sandbox.powerUp.length > 0; f++) {
    sandbox.Engine.update(sandbox.engine, sandbox.simulation.delta);
    sandbox.powerUps.do();
    m.hold();
  }
  input.field = false;
  m.hold();
  assert.equal(sandbox.powerUp.length, 0, 'Extra weapon orb after all 4 abilities collected cleanly');
  assert.equal(sandbox.simulation.isChoosing, false, 'Extra weapon orb grants boost instead of opening empty/ammo draft');
  m.angle = 0;
  sandbox.Body.setPosition(player, { x: 0, y: 0 });
  sandbox.Body.setVelocity(player, { x: 0, y: 0 });
  m.pos.x = 0;
  m.pos.y = 0;

  // Reversal Red: 2.5s max charge (1x -> 1.8x dmg), freezes movement while charging, sets shoulder-level redTipPos, releases on fire
  const redIdx = b.guns.findIndex((g) => g && g.name === 'reversal red');
  const redGun = b.guns[redIdx];
  b.activeGun = redIdx;
  m.energy = 1.0;
  m.cycle += 40;
  simulation.cycle += 40;
  input.fire = true;
  redGun.do();
  m.classSystem.draw();
  const redTip = m.classSystem.getGojoState().redTipPos;
  assert.ok(redTip && redTip.y >= 15, `Reversal Red finger tip aligns at shoulder height, not head (tipY=${redTip && redTip.y})`);
  assert.equal(m.classSystem.isMovementLocked(), true);
  for (let i = 0; i < 149; i++) redGun.do();
  assert.equal(m.classSystem.getGojoState().redCharge, m.classSystem.GOJO_CONFIG.red.fullChargeFrames);
  input.fire = false;
  redGun.do();
  assert.equal(m.classSystem.isMovementLocked(), false);
  assert.equal(redGun._s.orbs.length, 1);
  assert.ok(Math.abs(redGun._s.orbs[0].dmg - (m.classSystem.GOJO_CONFIG.red.baseDamage * m.classSystem.GOJO_CONFIG.red.maxChargeScale)) < 1e-6);
  redGun.onClear();

  // Blue: points straight upward from fingertip (blueTipPos above shoulder), starts at hand and travels toward cursor ignoring wall at x=800 with no tether line, pull deals 0 dmg, release detonates
  const blueIdx = b.guns.findIndex((g) => g && g.name === 'blue');
  const blueGun = b.guns[blueIdx];
  b.activeGun = blueIdx;
  m.energy = 1.0;
  simulation.mouseInGame = { x: 950, y: -320 }; // past the static wall at x=800!
  input.fire = true;
  blueGun.do();
  m.classSystem.draw();
  const blueTip = m.classSystem.getGojoState().blueTipPos;
  assert.ok(blueTip && blueTip.y < 10, `Blue raised index finger points upward above shoulder (tipY=${blueTip && blueTip.y})`);
  assert.ok(blueGun._s.focus && Math.hypot(blueGun._s.focus.x - blueTip.x, blueGun._s.focus.y - blueTip.y) < 35, 'Blue starts from raised hand before traveling toward cursor');
  const drawnLines = [];
  const origBlueCtx = sandbox.ctx;
  let lastMove = null;
  const lineSpyCtx = Object.assign({}, origBlueCtx, {
    moveTo(x, y) { lastMove = { x, y }; },
    lineTo(x, y) { if (lastMove) drawnLines.push({ x1: lastMove.x, y1: lastMove.y, x2: x, y2: y }); },
    createRadialGradient() { return { addColorStop() {} }; },
  });
  for (let i = 0; i < 45; i++) {
    blueGun.do();
    sandbox.ctx = lineSpyCtx;
    blueGun.tickDraw(false);
    sandbox.ctx = origBlueCtx;
    stepFrame(1);
  }
  assert.ok(Math.abs(blueGun._s.focus.x - 950) < 1e-6 && Math.abs(blueGun._s.focus.y - (-320)) < 1e-6, 'Blue travels from hand to cursor anywhere on screen, ignoring walls');
  assert.equal(drawnLines.length, 0, 'Blue draws vortex arcs only with no line connecting hand to orb');
  blueGun.onClear();

  simulation.mouseInGame = { x: 180, y: 0 };
  const pullMob = makeMockMob(180, 0, 20);
  pullMob.health = 10;
  mobsList.push(pullMob);
  const dmgBefore = pullMob.health;
  input.fire = true;
  for (let i = 0; i < 10; i++) blueGun.do();
  assert.equal(m.classSystem.isMovementLocked(), true);
  assert.equal(pullMob.health, dmgBefore, 'Blue pull deals zero pull damage');
  input.fire = false;
  blueGun.do();
  assert.equal(m.classSystem.isMovementLocked(), false);
  assert.ok(pullMob.health < dmgBefore, 'Blue detonation damages mobs in radius');
  blueGun.onClear();

  // Hollow Purple: ~1.3s charge locks movement, fires piercing orb, starts 25s cooldown
  const purpleIdx = b.guns.findIndex((g) => g && g.name === 'hollow purple');
  const purpleGun = b.guns[purpleIdx];
  b.activeGun = purpleIdx;
  m.energy = 1.0;
  input.fire = true;
  for (let i = 0; i < 40; i++) {
    purpleGun.do();
    stepFrame(1);
  }
  assert.equal(m.classSystem.isMovementLocked(), true);
  for (let i = 0; i < 42; i++) {
    purpleGun.do();
    stepFrame(1);
  }
  input.fire = false;
  assert.equal(purpleGun._s.orbs.length, 1, 'Hollow Purple fires upon completing faster ~1.3s charge');
  assert.ok(m.classSystem.getGojoState().purpleCd > 1400);
  purpleGun.onClear();

  // Unlimited Void: startup -> freezes alive mobs + DoT, 120s cooldown
  const voidIdx = b.guns.findIndex((g) => g && g.name === 'unlimited void');
  const voidGun = b.guns[voidIdx];
  b.activeGun = voidIdx;
  m.energy = 1.0;
  let mobDoCalled = 0;
  const voidTarget = makeMockMob(220, 0, 22);
  voidTarget.health = 5;
  voidTarget.do = () => { mobDoCalled++; };
  voidTarget.velocity = { x: 8, y: -4 };
  mobsList.push(voidTarget);
  input.fire = true;
  voidGun.do();
  input.fire = false;
  assert.ok(m.classSystem.getGojoState().domainCd === m.classSystem.GOJO_CONFIG.domain.cooldownFrames);
  stepFrame(m.classSystem.GOJO_CONFIG.domain.startupFrames + 2);
  assert.equal(m.classSystem.isUnlimitedVoidActive(), true);
  const callsBefore = mobDoCalled;
  mobs.loop();
  assert.equal(mobDoCalled, callsBefore, 'Alive mobs are frozen during Unlimited Void');
  assert.equal(voidTarget.velocity.x, 0);
  assert.equal(voidTarget.velocity.y, 0);
  const hpBeforeVoid = voidTarget.health;
  stepFrame(32);
  assert.ok(voidTarget.health < hpBeforeVoid, 'Unlimited Void inflicts steady DoT to frozen mobs');

  // Clean cancellation on class change & MP peer Shifted Balance check
  m.classSystem.selectClass(null);
  assert.equal(m.classSystem.isGojoActive(), false);
  assert.equal(m.classSystem.isUnlimitedVoidActive(), false);
  assert.equal(m.classSystem.isMovementLocked(), false);
  assert.equal(m.fieldMode, 0);
  assert.equal(b.guns.some((g) => g && g.isGojoAbility && g.have), false);
  peers.push({ id: 'p2', classSkinId: 'gojo' });
  assert.ok(Math.abs(m.classSystem.getShiftedBalanceSpawnMult() - 1.4) < 1e-6, 'MP peer Gojo activates Shifted Balance globally');
  assert.ok(Math.abs(m.classSystem.getShiftedBalanceDamageMult() - 1.35) < 1e-6);
});

test('Experiment Mode exposes Gojo abilities and Infinity without needing the Gojo class', () => {
  const env = createGameSandbox();
  const { sandbox, m, b, input, simulation, stepFrame } = env;

  assert.equal(m.classSystem.isGojoActive(), false);
  // Outside Experiment Mode without Gojo, abilities and Infinity remain disabled
  assert.equal(m.fieldUpgrades[19].isEnabled(), false);
  const blueGun = b.guns.find((g) => g && g.name === 'blue');
  const redGun = b.guns.find((g) => g && g.name === 'reversal red');
  const purpleGun = b.guns.find((g) => g && g.name === 'hollow purple');
  const voidGun = b.guns.find((g) => g && g.name === 'unlimited void');
  assert.equal(redGun.isEnabled(), false);
  assert.equal(blueGun.isEnabled(), false);
  assert.equal(purpleGun.isEnabled(), false);
  assert.equal(voidGun.isEnabled(), false);

  // Even inside Experiment Mode, Gojo abilities stay disabled while class_skins mod is OFF
  sandbox.build.isExperimentSelection = true;
  sandbox.build.isExperimentRun = true;
  assert.equal(m.fieldUpgrades[19].isEnabled(), false);
  assert.equal(redGun.isEnabled(), false);

  // With class_skins mod ON in Experiment Mode (without Gojo class selected), all 4 abilities + Infinity are enabled and usable
  env.NM.select('class_skins', true, true);
  env.NM.applySelection();
  assert.equal(m.fieldUpgrades[19].isEnabled(), true);
  assert.equal(redGun.isEnabled(), true);
  assert.equal(blueGun.isEnabled(), true);
  assert.equal(purpleGun.isEnabled(), true);
  assert.equal(voidGun.isEnabled(), true);

  m.setField(19);
  assert.equal(m.fieldMode, 19);
  b.giveGuns('blue');
  assert.equal(blueGun.have, true);
  const blueIdx = b.guns.indexOf(blueGun);
  b.activeGun = blueIdx;
  m.energy = 1.0;
  simulation.mouseInGame = { x: 980, y: -220 };
  input.fire = true;
  blueGun.do();
  m.classSystem.draw();
  assert.ok(m.classSystem.getGojoState().blueTipPos !== null, 'Experiment Mode draws Gojo hand pose without Gojo class');
  for (let i = 0; i < 45; i++) {
    blueGun.do();
    stepFrame(1);
  }
  assert.ok(Math.abs(blueGun._s.focus.x - 980) < 1e-6, 'Experiment Mode Blue travels smoothly from hand to cursor');
  input.fire = false;
  blueGun.onClear();

  // Infinity click-toggles ON and blocks incoming damage without Gojo class in Experiment Mode
  input.field = true;
  m.fieldUpgrades[19].effect();
  m.hold();
  input.field = false;
  m.hold();
  assert.equal(m.classSystem.isInfinityBlocking(), true);
  m.health = 1.0;
  assert.equal(m.takeDamage(0.3, true, { tag: 'exp_hit' }), false);
  assert.equal(m.health, 1.0);
  input.field = true;
  m.hold();
  input.field = false;
  m.hold();
  assert.equal(m.classSystem.isInfinityBlocking(), false);
  sandbox.build.isExperimentSelection = false;
  sandbox.build.isExperimentRun = false;
});

test('All 5 Cursed Techniques and 27 Gojo/Cursed techs work across non-Gojo and Gojo characters with shoulder-anchored poses', () => {
  const env = createGameSandbox();
  const { NM, m, b, tech, input, simulation, mobsList, makeMockMob, stepFrame } = env;
  NM.selectPack('more_player_content', true, true);
  NM.applySelection();

  // Verify every tech registered in WEAPON_TECH_MAP for the 9 Gojo/Cursed weapons exists in tech.tech
  const newWeaponKeys = [
    'reversal red', 'blue', 'hollow purple', 'unlimited void',
    'straw doll', 'divergent fist', 'piercing blood', 'cursed speech', 'boogie woogie',
  ];
  for (const w of newWeaponKeys) {
    for (const techName of WEAPON_TECH_MAP[w]) {
      const idx = tech.tech.findIndex((t) => t && t.name === techName);
      assert.ok(idx >= 0, `Tech "${techName}" for "${w}" should exist in tech.js`);
      assert.equal(tech.tech[idx].isGunTech, true, `Tech "${techName}" should be marked isGunTech`);
      assert.equal(tech.tech[idx].requires, w, `Tech "${techName}" should require "${w}"`);
    }
  }

  // Test all 5 Cursed Techniques on standard non-Gojo player
  assert.equal(m.classSystem.isGojoActive(), false);
  m.pos.x = 0;
  m.pos.y = 0;
  m.angle = 0;

  // 1) Straw Doll: hammer cursed nails into mobs & walls + Hairpin / Resonance detonation
  NM.giveGun('straw doll');
  assert.equal(NM.hasGun('straw doll'), true);
  const strawGun = b.guns.find((g) => g.name === 'straw doll');
  b.activeGun = b.guns.indexOf(strawGun);
  mobsList.length = 0;
  const nailMob = makeMockMob(220, 0, 26);
  nailMob.health = 35;
  mobsList.push(nailMob);
  m.energy = 1.0;
  strawGun.fire();
  stepFrame(1);
  let anchors = m.classSystem.getCursedPoseAnchors();
  assert.ok(anchors && Number.isFinite(anchors.hammerX), 'Straw Doll draws hammer + nail shoulder hand pose');
  stepFrame(10);
  assert.ok(strawGun._s.embedded.length > 0, 'Straw Doll fired nail embeds into enemy target');
  // Test wall embedding natively without Hairpin tech
  const origIsWall = b.isWall;
  b.isWall = (x) => x > 320;
  m.fireCDcycle = 0;
  strawGun.fire();
  stepFrame(10);
  b.isWall = origIsWall;
  assert.ok(strawGun._s.embedded.some((em) => em && em.mb === null), 'Straw Doll nails embed natively into terrain walls');
  const hpBeforeRes = nailMob.health;
  input.altFire = true;
  stepFrame(1);
  input.altFire = false;
  assert.ok(strawGun._s.spikes.length > 0, 'Straw Doll Hairpin erupts barbed spikes from embedded nails');
  assert.ok(nailMob.health < hpBeforeRes, 'Straw Doll Hairpin + Resonance detonates embedded nails onto target');
  strawGun.onClear();

  // 2) Divergent Fist: extended blue reach on 1st hit + right-click 2nd hit & timed Black Flash
  NM.giveGun('divergent fist');
  assert.equal(NM.hasGun('divergent fist'), true);
  const dfGun = b.guns.find((g) => g.name === 'divergent fist');
  b.activeGun = b.guns.indexOf(dfGun);
  mobsList.length = 0;
  const punchMob = makeMockMob(168, 0, 26); // extended blue cursed-energy reach > 150px
  punchMob.health = 60;
  mobsList.push(punchMob);
  m.energy = 1.0;
  dfGun.fire();
  stepFrame(1);
  anchors = m.classSystem.getCursedPoseAnchors();
  assert.ok(anchors && Number.isFinite(anchors.tipX), 'Divergent Fist draws shoulder-anchored fist pose');
  const hpAfterFirstHit = punchMob.health;
  assert.ok(hpAfterFirstHit < 60, 'Divergent Fist extended blue cursed-energy 1st hit lands at ~168px');
  assert.ok(dfGun._s.bfWindowEnd >= m.cycle, 'Divergent Fist opens Black Flash timing spark cue window after 1st hit');
  // Right-click during the Black Flash spark window triggers red-and-black Black Flash
  input.altFire = true;
  stepFrame(1);
  input.altFire = false;
  assert.equal(dfGun._s.blackFlashes, 1, 'Timed right-click during spark cue window triggers Black Flash');
  assert.ok(punchMob.health < hpAfterFirstHit - 20, 'Black Flash inflicts massive crimson-black impact damage');
  // Test delayed non-Black-Flash 2nd hit when right-clicking after the spark window closes
  m.fireCDcycle = 0;
  b.altFireCD = 0;
  dfGun.fire();
  stepFrame(65); // after 1s Black Flash spark window closes, still inside 3s combo window
  const hpBeforeDelayedSecond = punchMob.health;
  input.altFire = true;
  stepFrame(1);
  input.altFire = false;
  stepFrame(1);
  assert.equal(dfGun._s.secondHits, 1, 'Right-click after spark window triggers normal second cursed impact');
  assert.ok(punchMob.health < hpBeforeDelayedSecond, 'Second cursed impact damages target');
  dfGun.onClear();

  // 3) Piercing Blood: two-handed convergence charge -> beam + Flowing Red Scale overdrive
  NM.giveGun('piercing blood');
  assert.equal(NM.hasGun('piercing blood'), true);
  const pbGun = b.guns.find((g) => g.name === 'piercing blood');
  b.activeGun = b.guns.indexOf(pbGun);
  mobsList.length = 0;
  const bloodMob = makeMockMob(320, 0, 26);
  bloodMob.health = 55;
  mobsList.push(bloodMob);
  m.energy = 1.0;
  b.altFireCD = 0;
  input.altFire = true;
  stepFrame(1);
  input.altFire = false;
  assert.ok(pbGun._s.redScaleUntil > m.cycle, 'Piercing Blood right-click activates Flowing Red Scale overdrive');
  input.fire = true;
  for (let i = 0; i < 16; i++) {
    pbGun.do();
    stepFrame(1);
  }
  assert.ok(m.classSystem.getCursedPoseAnchors(), 'Piercing Blood draws two-handed convergence pose while charging');
  input.fire = false;
  pbGun.do();
  stepFrame(1);
  assert.ok(bloodMob.health < 55, 'Piercing Blood beam slices across aligned targets');
  assert.ok(pbGun._s.shrapnel.length >= 2, 'Flowing Red Scale fires twin blood needles with Piercing Blood release');
  pbGun.onClear();

  // 4) Cursed Speech: left-click "Don't Move" freezes enemies trembling in place, right-click "Blast Away" launches them
  NM.giveGun('cursed speech');
  assert.equal(NM.hasGun('cursed speech'), true);
  const csGun = b.guns.find((g) => g.name === 'cursed speech');
  b.activeGun = b.guns.indexOf(csGun);
  mobsList.length = 0;
  const speechMob = makeMockMob(190, 0, 24);
  speechMob.health = 60;
  speechMob.velocity = { x: 4.5, y: -2.0 };
  mobsList.push(speechMob);
  m.energy = 1.0;
  simulation.mouseInGame = { x: 190, y: 0 };
  const energyBeforeFreeze = m.energy;
  csGun.fire();
  assert.ok(m.energy <= energyBeforeFreeze - 0.23, 'Cursed Speech primary pays increased energy cost (0.24)');
  assert.ok(speechMob._cursedFrozenUntil > simulation.cycle, 'Cursed Speech left-click freezes enemy with "Don\'t Move"');
  assert.equal(speechMob.velocity.x, 0, 'Cursed Speech zeroes velocity immediately on freeze');
  assert.equal(speechMob.velocity.y, 0, 'Cursed Speech zeroes vertical velocity immediately on freeze');
  assert.equal(csGun._s.commands[0]?.text, "DON'T MOVE", 'Cursed Speech emits DON\'T MOVE command');
  speechMob.velocity = { x: 6, y: 6 }; // simulate motion attempt while frozen
  stepFrame(3);
  assert.equal(speechMob.position.x, 190, 'Frozen enemy stays locked at _cursedFreezePos in mobs.loop');
  assert.equal(speechMob.velocity.x, 0, 'mobs.loop keeps frozen enemy velocity zeroed');
  csGun._s.cd = 0;
  b.altFireCD = 0;
  const wallSpy = b.isWall;
  b.isWall = (x) => x > 235;
  const hpBeforeBlast = speechMob.health;
  input.altFire = true;
  stepFrame(1);
  input.altFire = false;
  stepFrame(1);
  b.isWall = wallSpy;
  assert.equal(speechMob._cursedFrozenUntil, 0, 'Cursed Speech Blast Away releases freeze lock');
  assert.ok(speechMob.velocity.x > 10, 'Cursed Speech Blast Away hurls enemy backward forcefully');
  assert.ok(speechMob.health < hpBeforeBlast - 25, 'Cursed Speech Blast Away inflicts blast + wall crush damage');
  csGun.onClear();

  // 5) Boogie Woogie: clap swaps player & aimed target; right-click throws cursed debris or swaps enemy onto debris
  NM.giveGun('boogie woogie');
  assert.equal(NM.hasGun('boogie woogie'), true);
  const bwGun = b.guns.find((g) => g.name === 'boogie woogie');
  b.activeGun = b.guns.indexOf(bwGun);
  mobsList.length = 0;
  // Right-click open air spawns cursed debris stones for swapping
  b.altFireCD = 0;
  simulation.mouseInGame = { x: 260, y: 0 };
  input.altFire = true;
  stepFrame(1);
  input.altFire = false;
  stepFrame(1);
  assert.ok(bwGun._s.debris.length > 0, 'Boogie Woogie right-click throws cursed debris stones when no swap pair exists');
  const firstDebris = bwGun._s.debris[0];
  firstDebris.x = 460;
  firstDebris.y = 0;
  // Right-click with single enemy + debris swaps the enemy onto the debris position
  const swapMob = makeMockMob(280, 0, 24);
  swapMob.health = 50;
  mobsList.push(swapMob);
  b.altFireCD = 0;
  simulation.mouseInGame = { x: 280, y: 0 };
  input.altFire = true;
  stepFrame(1);
  input.altFire = false;
  stepFrame(1);
  assert.ok(Math.abs(swapMob.position.x - 460) < 10, `Boogie Woogie swaps single enemy onto cursed debris (got x=${swapMob.position.x})`);
  // Left-click swaps player with aimed enemy
  const swapTarget = makeMockMob(280, 0, 24);
  mobsList.push(swapTarget);
  simulation.mouseInGame = { x: 280, y: 0 };
  m.energy = 1.0;
  bwGun.fire();
  stepFrame(1);
  assert.ok(Math.abs(m.pos.x - 280) < 5, `Boogie Woogie clap swaps player to target position (got x=${m.pos.x})`);
  assert.ok(Math.abs(swapTarget.position.x) < 5, `Boogie Woogie clap swaps target to player position (got x=${swapTarget.position.x})`);
  bwGun.onClear();

  // Tech integration: verify Gojo & Cursed techs toggle via tech.giveTech / b.hasGunTech
  m.classSystem.selectClass('gojo');
  m.classSystem.unlockGojoExperimentWeapon('reversal red');
  m.classSystem.unlockGojoExperimentWeapon('unlimited void');
  const maxRedIdx = tech.tech.findIndex((t) => t && t.name === 'maximum output: red');
  const domain02Idx = tech.tech.findIndex((t) => t && t.name === '0.2 second domain');
  tech.giveTech(maxRedIdx);
  tech.giveTech(domain02Idx);
  assert.equal(b.hasGunTech('reversal red', 'maximum output: red'), true);
  assert.equal(b.hasGunTech('unlimited void', '0.2 second domain'), true);

  // Gojo can also pick up & wield Cursed Techniques alongside Gojo abilities
  b.giveGuns('straw doll');
  assert.equal(NM.hasGun('straw doll'), true, 'Gojo can equip Cursed Techniques alongside Gojo abilities');
  m.classSystem.selectClass(null);
});

test('Boss anti-one-shot prevents Black Hole Launcher and high-burst alt-fires from one-shotting bosses, and enemy names scale readably', () => {
  const env = createGameSandbox();
  const { NM, sandbox, m, b, spawn, mobs, simulation, player, mobsList, stepFrame } = env;
  NM.selectPack('more_player_content', true, true);
  NM.applySelection();
  sandbox.level.levelsCleared = 3;

  // Test high-burst boss scenario with Black Hole Launcher dual collapse + shards
  const bhIdx = b.guns.findIndex((g) => g && g.modId === 'black_hole_launcher');
  const bh = b.guns[bhIdx];
  b.giveGuns('black hole launcher');
  b.activeGun = bhIdx;
  m.angle = 0;
  sandbox.Body.setPosition(player, { x: 0, y: 0 });
  m.pos = player.position;

  mobsList.length = 0;
  spawn.shooterBoss(260, 0); // real Tier 1 boss
  const boss = mobsList.find((x) => x && x.isBoss);
  assert.ok(boss, 'Spawned real Tier 1 boss');
  boss.health = 1.0;
  boss.maxHealth = 1.0;

  // Spawn two black holes at the boss and collapse them simultaneously
  bh.onClear();
  bh.fire();
  bh.fire();
  for (const h of bh._s.holes) {
    h.x = boss.position.x;
    h.y = boss.position.y;
    h.absorbed = 12;
  }
  m.cycle += 50;
  bh.altFire(true);
  stepFrame(3);
  assert.equal(boss.alive, true, `Black Hole collapse must not one-shot a healthy boss (hp=${boss.health})`);
  assert.ok(boss.health >= 0.65, `Boss 5-cycle burst cap keeps healthy boss at >= 0.65 HP after one burst (hp=${boss.health})`);

  // Sustained subsequent bursts across >5-cycle windows DO cleanly kill the boss
  for (let round = 0; round < 6 && boss.alive; round++) {
    simulation.cycle += 10;
    m.cycle += 10;
    boss.damage(50);
  }
  assert.ok(boss.health <= 0 || !boss.alive, 'Sustained hits across separate windows still kill bosses cleanly');

  // Verify zoom-compensated readable enemy nameplates
  mobsList.length = 0;
  sandbox.spawn.starter(180, 0);
  assert.ok(mobsList.length > 0, 'Spawned starter mob for nameplate test');

  const fontLog = [];
  const fillCalls = [];
  const origCtx = sandbox.ctx;
  const prevFillText = origCtx.fillText;
  const prevFill = origCtx.fill;
  const prevFillRect = origCtx.fillRect;
  const prevMeasure = origCtx.measureText;
  origCtx.measureText = (txt) => ({ width: String(txt || '').length * 14 });
  origCtx.fill = function () {
    fillCalls.push(origCtx.fillStyle);
    if (typeof prevFill === 'function') return prevFill.apply(this, arguments);
  };
  origCtx.fillRect = function () {
    fillCalls.push(origCtx.fillStyle);
    if (typeof prevFillRect === 'function') return prevFillRect.apply(this, arguments);
  };
  origCtx.fillText = function () {
    fontLog.push(origCtx.font);
    if (typeof prevFillText === 'function') return prevFillText.apply(this, arguments);
  };
  try {
    sandbox.localSettings.showEnemyNames = true;
    simulation.zoom = 0.5;
    mobs.drawEnemyNames();
  } finally {
    origCtx.fillText = prevFillText;
    origCtx.fill = prevFill;
    origCtx.fillRect = prevFillRect;
    origCtx.measureText = prevMeasure;
  }
  assert.ok(fontLog.length > 0, 'drawEnemyNames sets font');
  const pxMatch = fontLog[0].match(/(\d+)px/);
  assert.ok(pxMatch && Number(pxMatch[1]) >= 28, `Zoom-compensated font at zoom=0.5 should be >= 28px for readability (got ${fontLog[0]})`);
  assert.ok(fillCalls.some((c) => String(c).includes('rgba(15, 23, 42')), 'Enemy nameplate renders high-contrast dark backing');
});

test('Gojo alt-fires, contoured Infinity silhouette, faster Piercing Blood, and buffed Gojo techs work cleanly', () => {
  const env = createGameSandbox();
  const { NM, sandbox, m, b, tech, input, simulation, mobsList, makeMockMob, stepFrame } = env;
  NM.selectPack('more_player_content', true, true);
  NM.applySelection();

  m.classSystem.selectClass('gojo');
  m.classSystem.unlockGojoExperimentWeapon('reversal red');
  m.classSystem.unlockGojoExperimentWeapon('blue');
  m.classSystem.unlockGojoExperimentWeapon('hollow purple');
  m.classSystem.unlockGojoExperimentWeapon('unlimited void');
  b.giveGuns('reversal red');
  b.giveGuns('blue');
  b.giveGuns('hollow purple');
  b.giveGuns('unlimited void');

  // Verify Infinity renders multi-point silhouette path and NEVER stretches across the screen to stale tip coordinates
  const redGun0 = b.guns.find((g) => g.name === 'reversal red');
  b.activeGun = b.guns.indexOf(redGun0);
  m.energy = 1.0;
  input.fire = true;
  redGun0.do();
  m.classSystem.draw();
  input.fire = false;
  redGun0.do();
  redGun0.onClear();
  // Move player far away from (0, 0) where Red was cast
  sandbox.Body.setPosition(env.player, { x: 640, y: 420 });
  m.pos.x = 640;
  m.pos.y = 420;
  let qCurveCount = 0;
  let maxInfinityDist = 0;
  const origCtx = sandbox.ctx;
  sandbox.ctx = Object.assign({}, origCtx, {
    quadraticCurveTo(cpx, cpy, x, y) {
      qCurveCount++;
      maxInfinityDist = Math.max(maxInfinityDist, Math.hypot(cpx - m.pos.x, cpy - m.pos.y), Math.hypot(x - m.pos.x, y - m.pos.y));
    },
    createRadialGradient() { return { addColorStop() {} }; },
    createLinearGradient() { return { addColorStop() {} }; },
  });
  m.energy = 1.0;
  input.field = true;
  m.fieldUpgrades[19].effect();
  m.hold();
  input.field = false;
  m.hold();
  m.classSystem.draw();
  assert.ok(qCurveCount >= 40, `Infinity barrier renders contoured silhouette curves around character (quadraticCurveTo=${qCurveCount})`);
  assert.ok(maxInfinityDist < 175, `Infinity silhouette stays tightly bound around player without stretching blob (maxDist=${maxInfinityDist})`);
  sandbox.ctx = origCtx;
  sandbox.Body.setPosition(env.player, { x: 0, y: 0 });
  m.pos.x = 0;
  m.pos.y = 0;

  // 1) Reversal Red altFire: snap orb + second altFire remote detonation
  const redGun = b.guns.find((g) => g.name === 'reversal red');
  b.activeGun = b.guns.indexOf(redGun);
  mobsList.length = 0;
  const redMob = makeMockMob(220, 0, 24);
  redMob.health = 20;
  mobsList.push(redMob);
  m.angle = 0;
  m.energy = 1.0;
  b.altFireCD = 0;
  input.altFire = true;
  stepFrame(1);
  input.altFire = false;
  stepFrame(1);
  assert.ok(redGun._s.orbs.length >= 1, 'Reversal Red RMB launches snap pulse orb barrage');
  redGun._s.orbs[0].x = 220;
  redGun._s.orbs[0].y = 0;
  m.cycle += 35;
  b.altFireCD = 0;
  input.altFire = true;
  stepFrame(1);
  input.altFire = false;
  stepFrame(1);
  assert.equal(redGun._s.orbs.length, 0, 'Second Reversal Red RMB remote-detonates in-flight orbs');
  assert.ok(redMob.health < 20, 'Remote-detonated Reversal Red damages enemies in radius');
  redGun.onClear();

  // 2) Blue altFire: azure blink & implosion crush
  const blueGun = b.guns.find((g) => g.name === 'blue');
  b.activeGun = b.guns.indexOf(blueGun);
  m.pos.x = 0;
  m.pos.y = 0;
  mobsList.length = 0;
  const blueMob = makeMockMob(200, 0, 24);
  blueMob.health = 20;
  mobsList.push(blueMob);
  simulation.mouseInGame = { x: 200, y: 0 };
  m.energy = 1.0;
  b.altFireCD = 0;
  input.altFire = true;
  stepFrame(1);
  input.altFire = false;
  stepFrame(1);
  assert.ok(blueMob.health < 20, 'Blue RMB triggers azure blink & implosion crush');
  assert.ok(m.pos.x > 50, `Blue RMB blinks player toward cursor (x=${m.pos.x})`);
  blueGun.onClear();

  // 3) Hollow Purple altFire: Hollow Nuke forms in sky above player with two-hand raise, then plunges to cursor for wide AoE (lower dmg than normal Purple)
  m.pos.x = 0;
  m.pos.y = 0;
  sandbox.Body.setPosition(env.player, { x: 0, y: 0 });
  const purpleGun = b.guns.find((g) => g.name === 'hollow purple');
  b.activeGun = b.guns.indexOf(purpleGun);
  mobsList.length = 0;
  const pMob = makeMockMob(280, 0, 24);
  pMob.health = 20;
  const pMob2 = makeMockMob(460, 0, 24);
  pMob2.health = 20;
  mobsList.push(pMob, pMob2);
  simulation.mouseInGame = { x: 120, y: 0 };
  m.energy = 1.0;
  b.altFireCD = 0;
  purpleGun._s.altCd = 0;
  const pCfg = m.classSystem.GOJO_CONFIG.purple;
  assert.ok(pCfg.nukeDamage < pCfg.tickDamage, 'Hollow Nuke AoE damage is calibrated below normal Hollow Purple tick damage');
  input.altFire = true;
  stepFrame(1);
  input.altFire = false;
  assert.equal(purpleGun._s.nukes.length, 1, 'Hollow Purple RMB conjures Hollow Nuke above player');
  assert.equal(purpleGun._s.nukes[0].phase, 'raise');
  assert.ok(purpleGun._s.nukes[0].y < m.pos.y - 100, `Hollow Nuke starts in sky above player (nukeY=${purpleGun._s.nukes[0].y})`);
  assert.equal(m.classSystem.getGojoState().pose, 'purple_nuke_raise', 'Player plays two-hand raise pose while charging Hollow Nuke');
  // Move cursor onto enemy cluster right before windup ends
  simulation.mouseInGame = { x: 340, y: 0 };
  stepFrame(pCfg.nukeWindupFrames + 18);
  assert.equal(purpleGun._s.nukes.length, 0, 'Hollow Nuke completes plunge and detonates');
  assert.ok(pMob.health < 20 && pMob2.health < 20, 'Hollow Nuke big explosion hits multiple enemies across wide AoE');
  purpleGun.onClear();
  stepFrame(1);

  // 4) Unlimited Void altFire: localized sensory overload microZone stun without triggering full 120s domain CD
  const voidGun = b.guns.find((g) => g.name === 'unlimited void');
  b.activeGun = b.guns.indexOf(voidGun);
  mobsList.length = 0;
  const vMob = makeMockMob(200, 0, 24);
  vMob.health = 20;
  mobsList.push(vMob);
  simulation.mouseInGame = { x: 200, y: 0 };
  m.energy = 1.0;
  b.altFireCD = 0;
  voidGun._s.altCd = 0;
  const prevDomainCd = m.classSystem.getGojoState().domainCd;
  input.altFire = true;
  stepFrame(1);
  input.altFire = false;
  assert.equal(voidGun._s.microZones.length, 1, 'Unlimited Void RMB deploys localized micro-domain stun zone');
  assert.equal(m.classSystem.getGojoState().domainCd, prevDomainCd, 'Unlimited Void RMB does not consume 120s Domain Expansion cooldown');
  stepFrame(2);
  assert.ok(vMob.health < 20, 'Micro-domain stuns and damages enemies inside radius');
  voidGun.onClear();

  // 5) Faster Piercing Blood charge (reaches full 20-frame charge) & sensory overload description
  b.giveGuns('piercing blood');
  const pbGun = b.guns.find((g) => g.name === 'piercing blood');
  b.activeGun = b.guns.indexOf(pbGun);
  m.energy = 1.0;
  m.fireCDcycle = 0;
  input.fire = true;
  for (let i = 0; i < 20; i++) {
    pbGun.do();
    stepFrame(1);
  }
  assert.equal(pbGun._s.charge, 20, `Piercing Blood reaches full charge within 20 frames (got ${pbGun._s.charge})`);
  input.fire = false;
  pbGun.do();
  pbGun.onClear();

  const sensoryTech = tech.tech.find((t) => t && t.name === 'sensory overload');
  assert.ok(sensoryTech && sensoryTech.description.includes('75%'), 'Sensory overload tech buffed to +75% DoT');

  // 6) Buffed Gojo & Cursed Technique weapons chunk a real starting Tier 1 boss meaningfully without one-shotting
  mobsList.length = 0;
  sandbox.Body.setPosition(env.player, { x: 0, y: 0 });
  m.pos.x = 0;
  m.pos.y = 0;
  m.angle = 0;
  sandbox.spawn.shooterBoss(220, 0);
  const t1Boss = mobsList.find((x) => x && x.isBoss && !x.shield);
  assert.ok(t1Boss, 'Spawned starting Tier 1 shooterBoss');
  t1Boss.health = 1.0;
  t1Boss.maxHealth = 1.0;

  // Purple orb hit against T1 boss deals substantial top-tier gun damage while anti-one-shot keeps boss alive
  b.activeGun = b.guns.indexOf(purpleGun);
  m.energy = 1.0;
  m.classSystem.getGojoState().purpleCd = 0;
  m.classSystem.getGojoState().purpleCharging = false;
  input.fire = true;
  for (let i = 0; i < pCfg.chargeFrames + 12; i++) {
    purpleGun.do();
    stepFrame(1);
  }
  input.fire = false;
  assert.equal(t1Boss.alive, true, `Hollow Purple does not one-shot healthy T1 boss (hp=${t1Boss.health})`);
  assert.ok(t1Boss.health < 0.82, `Hollow Purple deals significant damage to starting T1 boss (hp=${t1Boss.health})`);
  purpleGun.onClear();

  // Piercing Blood full beam against fresh T1 boss chunks meaningfully without one-shotting
  mobsList.length = 0;
  sandbox.spawn.shooterBoss(220, 0);
  const pbBoss = mobsList.find((x) => x && x.isBoss && !x.shield);
  pbBoss.health = 1.0;
  pbBoss.maxHealth = 1.0;
  b.activeGun = b.guns.indexOf(pbGun);
  m.energy = 1.0;
  m.fireCDcycle = 0;
  simulation.cycle += 10;
  m.cycle += 10;
  input.fire = true;
  for (let i = 0; i < 20; i++) {
    pbGun.do();
    stepFrame(1);
  }
  input.fire = false;
  pbGun.do();
  stepFrame(1);
  assert.equal(pbBoss.alive, true, `Piercing Blood does not one-shot healthy T1 boss (hp=${pbBoss.health})`);
  assert.ok(pbBoss.health < 0.85, `Piercing Blood deals strong damage to starting T1 boss (hp=${pbBoss.health})`);
  pbGun.onClear();

  m.classSystem.selectClass(null);
});

test('Minimap renderers in UI Overhaul and MP Modes recover from NaN glitches, level changes, and malformed bodies', () => {
  const env = createGameSandbox();
  const { NM, sandbox } = env;

  const makeEl = (tag = 'div') => {
    const el = {
      tagName: String(tag).toUpperCase(),
      id: '',
      className: '',
      value: '',
      checked: false,
      title: '',
      innerHTML: '',
      textContent: '',
      style: {},
      dataset: {},
      children: [],
      offsetWidth: 148,
      offsetHeight: 148,
      classList: {
        _set: new Set(),
        add(...c) { c.forEach((x) => this._set.add(x)); },
        remove(...c) { c.forEach((x) => this._set.delete(x)); },
        toggle(x, f) {
          if (f === undefined) {
            if (this._set.has(x)) { this._set.delete(x); return false; }
            this._set.add(x); return true;
          }
          if (f) { this._set.add(x); return true; }
          this._set.delete(x); return false;
        },
        contains(x) { return this._set.has(x); },
      },
      appendChild(ch) { this.children.push(ch); ch.parentNode = this; return ch; },
      addEventListener() {},
      querySelector(sel) {
        if (sel.startsWith('#')) return findById(this, sel.slice(1)) || makeEl('div');
        return makeEl('div');
      },
      querySelectorAll() { return []; },
      closest() { return null; },
      focus() {},
      blur() {},
      getContext() {
        return {
          saveCount: 0,
          setTransform() {}, clearRect() {},
          save() { this.saveCount++; },
          restore() { this.saveCount--; },
          beginPath() {}, closePath() {}, clip() {}, arc() {}, moveTo() {}, lineTo() {},
          fill() {}, stroke() {},
          createRadialGradient() { return { addColorStop() {} }; },
        };
      },
    };
    return el;
  };
  const byId = new Map();
  const findById = (root, id) => {
    if (root.id === id) return root;
    for (const ch of root.children || []) {
      const f = findById(ch, id);
      if (f) return f;
    }
    return null;
  };
  const uiDoc = {
    readyState: 'complete',
    body: makeEl('body'),
    head: makeEl('head'),
    createElement: (tag) => makeEl(tag),
    getElementById(id) {
      if (!byId.has(id)) { const el = makeEl('div'); el.id = id; byId.set(id, el); }
      return byId.get(id);
    },
  };
  for (const id of ['choose-grid', 'pause-grid-left']) uiDoc.getElementById(id);

  sandbox.localStorage.setItem('ngon_ui_overhaul_v2', JSON.stringify({ enabled: true, idleFade: false }));
  const uiSandbox = {
    window: null,
    globalThis: null,
    document: uiDoc,
    localStorage: sandbox.localStorage,
    ngonMods: NM,
    console,
    Math, Number, String, Boolean, Array, Object, Set, Map, JSON, Infinity,
    innerWidth: 1280, innerHeight: 720, devicePixelRatio: 2,
    performance: { now: () => 5000 },
    requestAnimationFrame() { return 1; },
    setTimeout, clearTimeout, setInterval() { return 1; },
    addEventListener() {},
    getComputedStyle: () => ({ width: '148px', height: '148px' }),
    simulation: { onTitlePage: false, paused: false, isChoosing: false },
    level: { levelsCleared: 0, exit: { x: 120, y: 40 } },
    map: [
      null,
      { bounds: { min: { x: -50, y: -50 }, max: { x: 50, y: 50 } }, vertices: [{ x: -50, y: -50 }, { x: 50, y: -50 }, { x: 50, y: 50 }] },
      { bounds: { min: { x: 0, y: 0 }, max: { x: 40, y: 40 } }, vertices: [{ x: NaN, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 40 }] },
      { parts: [{}, { vertices: [{ x: 10, y: 10 }, { x: 20, y: 10 }, { x: 20, y: 20 }] }] },
    ],
    body: [undefined, { vertices: [] }],
    mob: [null, { alive: true, position: { x: NaN, y: 0 } }, { alive: true, isBoss: true, position: { x: 80, y: 20 } }],
    powerUp: [null, { position: null }, { position: { x: 60, y: -20 }, color: '#38bdf8' }],
    m: { health: 1, maxHealth: 1, energy: 1, maxEnergy: 1, fieldMode: 0, fieldUpgrades: [{ name: 'field emitter' }], pos: { x: 100, y: 200 }, defense: () => 1 },
    player: { position: { x: 100, y: 200 } },
    b: { inventory: [], guns: [], activeGun: 0 },
  };
  uiSandbox.window = uiSandbox;
  uiSandbox.globalThis = uiSandbox;
  vm.createContext(uiSandbox);
  vm.runInContext(fs.readFileSync('js/ui-icons.js', 'utf8'), uiSandbox, { filename: 'js/ui-icons.js' });
  vm.runInContext(fs.readFileSync('js/ui-overhaul.js', 'utf8'), uiSandbox, { filename: 'js/ui-overhaul.js' });

  uiSandbox.ngonUI.setEnabled(true);
  uiSandbox.ngonUI._renderForTest(5100, 0.016, true);
  let cam = uiSandbox.ngonUI._getMmCam();
  assert.equal(cam.x, 100);
  assert.equal(cam.y, 200);

  // Transient NaN in m.pos must fall back cleanly and NEVER poison mmCam
  uiSandbox.m.pos = { x: NaN, y: NaN };
  uiSandbox.player.position = { x: 250, y: 310 };
  uiSandbox.ngonUI._renderForTest(5200, 0.016, true);
  cam = uiSandbox.ngonUI._getMmCam();
  assert.ok(Number.isFinite(cam.x) && Number.isFinite(cam.y), 'Minimap mmCam stays finite when m.pos turns NaN');

  // Level transition snaps mmCam immediately to new spawn
  uiSandbox.m.pos = { x: 420, y: -150 };
  uiSandbox.level.levelsCleared = 1;
  uiSandbox.ngonUI._renderForTest(5300, 0.016, true);
  cam = uiSandbox.ngonUI._getMmCam();
  assert.equal(cam.x, 420, 'Level transition immediately snaps minimap camera X to new spawn');
  assert.equal(cam.y, -150, 'Level transition immediately snaps minimap camera Y to new spawn');
});

test('Experiment Mode grid enforces equal-height rows, flex-wrapped titles, and no inline height:auto overrides', () => {
  const css = fs.readFileSync('style.css', 'utf8');
  const indexJs = fs.readFileSync('js/index.js', 'utf8');
  const expBuilders = indexJs.slice(indexJs.indexOf('techText(i) {'), indexJs.indexOf('updateExperimentText(isAllowed = false) {'));
  const expPopulate = indexJs.slice(indexJs.indexOf('populateGrid() {'), indexJs.indexOf('nameLink(text)'));

  assert.match(css, /#experiment-grid\s*\{[^}]*align-items:\s*stretch/);
  assert.match(css, /\.experiment-grid-module\s*\{[^}]*height:\s*100%/);
  assert.match(css, /#experiment-grid\s+\.card-background\s*\{[^}]*height:\s*100%/);
  assert.match(css, /#experiment-grid\s+\.card-text\s*\{[^}]*height:\s*100%/);
  assert.match(css, /#experiment-grid\s+\.card-text\s*\{[^}]*overflow-wrap:\s*anywhere/);
  assert.match(css, /\.grid-title-aligned\s*\{[^}]*display:\s*flex/);
  assert.doesNotMatch(expBuilders, /height\s*:\s*auto/);
  assert.doesNotMatch(expPopulate, /height\s*:\s*auto/);
  assert.match(expBuilders, /class="grid-title grid-title-aligned"/);
  assert.match(expPopulate, /class="grid-title grid-title-aligned"/);
  assert.match(expPopulate, /class="experiment-start-actions"/);
});

test('All 5 new classes: difficulty scaling, readable picker cards, zero-start orb gating rules, Title Case, and Experiment Mode support', () => {
  const css = fs.readFileSync('style.css', 'utf8');
  const indexJs = fs.readFileSync('js/index.js', 'utf8');
  assert.match(css, /\.class-picker-desc/);
  assert.match(css, /\.class-picker-line/);
  // Ensure apostrophes in weapon names are escaped inside speechHandler.speech('...') HTML attributes
  assert.doesNotMatch(indexJs, /speechHandler\.speech\('\$\{b\.guns\[[^\]]+\]\.name\}'\)/);

  const env = createGameSandbox();
  const { NM, sandbox, m, b, input, stepFrame } = env;
  NM.select('class_skins', true, true);
  NM.applySelection();
  const cs = m.classSystem;

  // Title Case helper & custom hotbar labels preserve lowercase IDs while formatting UI cleanly
  assert.equal(sandbox.ngonModBalance.formatTitleCase('you should watch the sindarov vs gukesh game!'), 'You Should Watch the Sindarov vs. Gukesh Game!');
  assert.equal(sandbox.ngonModBalance.getHotbarDisplayName('you should watch the sindarov vs gukesh game!'), 'Sindarov vs. Gukesh');
  assert.equal(sandbox.ngonModBalance.getHotbarDisplayName('consecutive normal punches'), 'Consec. Punches');

  // Difficulty multipliers: +10% Hakari/Magnus/Tank, +20% Goku, +25% Saitama, +75% Jayden
  const expectedDiff = {
    hakari: 1.10,
    magnus: 1.10,
    tank: 1.10,
    goku: 1.20,
    saitama: 1.25,
    jayden: 1.75,
  };
  for (const [cid, mult] of Object.entries(expectedDiff)) {
    cs.selectClass(cid);
    assert.equal(b.inventory.length, 0, `${cid} starts with zero weapons until Room 1 orb`);
    assert.ok(Math.abs(cs.getSpawnDifficultyMult() - mult) < 1e-6, `${cid} spawn mult should be ${mult}`);
    assert.ok(Math.abs(cs.getEnemyDamageDifficultyMult() - mult) < 1e-6, `${cid} damage mult should be ${mult}`);
  }

  // Picker UI renders scannable multi-line descriptions without cramped inline text
  cs.selectClass(null);
  cs.openClassPicker();
  const grid = sandbox.document.getElementById('choose-grid');
  assert.match(grid.innerHTML, /class-picker-desc/);
  assert.match(grid.innerHTML, /class-picker-line/);
  assert.match(grid.innerHTML, /Saitama/);
  assert.match(grid.innerHTML, /Hakari/);
  assert.match(grid.innerHTML, /Magnus Carlsen/);
  assert.match(grid.innerHTML, /Jayden Angulo/);
  assert.match(grid.innerHTML, /Goku/);

  // Orb progression: Saitama / Hakari / Magnus / Goku start with 0 weapons and ONLY unlock their own gated class abilities
  for (const [cid, expectedOrder] of [
    ['saitama', ['normal punch', 'consecutive normal punches', 'serious punch', 'serious sneeze']],
    ['hakari', ['pachinko ball', 'slot spin', 'riichi reach', 'idle death gamble']],
    ['magnus', ["knight's gambit", "bishop's diagonal", "rook's castle", 'checkmate', 'baby magnus gambit']],
    ['goku', ['ki blast', 'kamehameha', 'instant transmission', 'spirit bomb']],
  ]) {
    cs.selectClass(cid);
    assert.equal(b.inventory.length, 0, `${cid} starts with 0 weapons`);
    assert.equal(cs.isClassExclusiveOrbClass(), true);
    assert.equal(cs.shouldOfferStandardWeapons(), false);
    for (const wName of expectedOrder) {
      assert.equal(cs.getClassOrbNextUnlockName(), wName, `${cid} next orb should be ${wName}`);
      assert.equal(b.giveGuns('random'), true, `${cid} unlocks ${wName}`);
      assert.equal(b.guns.find((g) => g.name === wName).have, true);
    }
    assert.equal(cs.getClassOrbNextUnlockName(), null);
    assert.equal(b.giveGuns('random'), false, `${cid} refuses standard guns after finishing class abilities`);
  }

  // Jayden Angulo: zero start -> abilities first ('stop distracting me!' -> 'you should watch the sindarov vs gukesh game!' -> 'stalemate' -> 'free will is a illusion' -> 'i hate chess'), THEN standard n-gon weapons
  cs.selectClass('jayden');
  assert.equal(b.inventory.length, 0, 'Jayden starts with 0 weapons');
  assert.equal(cs.isAbilitiesFirstClass(), true);
  assert.equal(cs.isClassExclusiveOrbClass(), false);
  assert.equal(cs.shouldOfferStandardWeapons(), false);
  for (const wName of ['stop distracting me!', 'you should watch the sindarov vs gukesh game!', 'stalemate', 'free will is a illusion', 'i hate chess']) {
    assert.equal(cs.getClassOrbNextUnlockName(), wName);
    assert.equal(b.giveGuns('random'), true);
    assert.equal(b.guns.find((g) => g.name === wName).have, true);
  }
  assert.equal(cs.getClassOrbNextUnlockName(), null);
  assert.equal(cs.shouldOfferStandardWeapons(), true, 'Jayden allows standard weapons after abilities');
  b.giveGuns('random');
  assert.ok(b.inventory.some((idx) => b.guns[idx] && !cs.isClassAbilityWeapon(b.guns[idx])), 'Jayden receives a standard weapon after class abilities');

  // Untransformed Tank: reset standard gun from previous Jayden test -> zero start -> abilities first ('cannon' -> 'treads' -> 'barrage' -> 'siege mode'), THEN standard guns
  b.inventory.forEach((idx) => { if (b.guns[idx]) b.guns[idx].have = false; });
  b.inventory.length = 0;
  cs.selectClass('tank');
  assert.equal(b.inventory.length, 0, 'Tank starts with 0 weapons');
  assert.equal(cs.isTankTransformed(), false);
  assert.equal(cs.isAbilitiesFirstClass(), true);
  for (const wName of ['cannon', 'treads', 'barrage', 'siege mode']) {
    assert.equal(cs.getClassOrbNextUnlockName(), wName);
    assert.equal(b.giveGuns('random'), true);
    assert.equal(b.guns.find((g) => g.name === wName).have, true);
  }
  assert.equal(cs.shouldOfferStandardWeapons(), true);
  b.giveGuns('nail gun');
  assert.equal(b.guns.find((g) => g.name === 'nail gun').have, true);
  // Morph Tank -> transformed Tank reports exclusive orb mode while keeping nail gun intact!
  m.energy = 1;
  stepFrame(1);
  input.field = true;
  m.hold();
  input.field = false;
  m.hold();
  stepFrame(65);
  assert.equal(cs.isTankTransformed(), true);
  assert.equal(cs.shouldOfferStandardWeapons(), false);
  assert.equal(b.guns.find((g) => g.name === 'nail gun').have, true, 'Transforming keeps already-earned standard weapons');

  // Experiment Mode exposes all 5 new fields and all 21 new class weapons (with altFire) when class=null
  cs.selectClass(null);
  sandbox.build.isExperimentSelection = true;
  sandbox.build.isExperimentRun = true;
  for (let f = 20; f <= 24; f++) {
    assert.equal(m.fieldUpgrades[f].isEnabled(), true, `Experiment field ${f} should be enabled`);
  }
  const new22 = [
    'normal punch', 'consecutive normal punches', 'serious punch', 'serious sneeze',
    'pachinko ball', 'slot spin', 'riichi reach', 'idle death gamble',
    "knight's gambit", 'baby magnus gambit', "bishop's diagonal", "rook's castle", 'checkmate',
    'cannon', 'treads', 'barrage', 'siege mode',
    'stop distracting me!', 'you should watch the sindarov vs gukesh game!', 'stalemate', 'free will is a illusion', 'i hate chess',
  ];
  for (const wName of new22) {
    const gun = b.guns.find((g) => g && g.name === wName);
    assert.ok(gun, `Weapon ${wName} must exist in b.guns`);
    assert.equal(gun.isEnabled(), true, `Experiment weapon ${wName} should be enabled`);
    assert.equal(typeof gun.altFire, 'function', `Weapon ${wName} must expose unique right-click altFire`);
  }
  b.giveGuns('normal punch');
  assert.equal(b.guns.find((g) => g.name === 'normal punch').have, true);
  b.giveGuns("knight's gambit");
  assert.equal(b.guns.find((g) => g.name === "knight's gambit").have, true);
  sandbox.build.isExperimentSelection = false;
  sandbox.build.isExperimentRun = false;
});

test('Saitama, Hakari, Magnus, Tank, and Jayden mechanics: dodge, gamble odds, Grandmaster Ascent Baby Magnus ultimate, Sindarov laptop pacify, boss caps, and ultimate callouts', () => {
  const env = createGameSandbox();
  const { NM, sandbox, m, b, mobs, input, simulation, mobsList, makeMockMob, stepFrame } = env;
  NM.select('class_skins', true, true);
  NM.applySelection();
  const cs = m.classSystem;

  // 1) Saitama: Hero Hobby stats, Casual Dodge blocks 3 hits + 20s CD, Normal Punch + Serious Sneeze boss cap + callout
  cs.selectClass('saitama');
  assert.ok(Math.abs(cs.getMaxHealthMult() - 0.75) < 1e-6);
  assert.ok(cs.getEnergyRegenMult() > 1.3);
  assert.ok(cs.getKnockbackTakenMult() < 0.5);
  m.health = 0.75;
  for (let hit = 0; hit < 3; hit++) {
    assert.equal(m.takeDamage(0.2, true, { tag: 's' + hit }), false, `Casual Dodge blocks hit ${hit + 1}`);
  }
  assert.equal(cs.getClassState('saitama').dodgeHits, 0);
  assert.ok(cs.getClassState('saitama').dodgeCd > 1000, 'Casual Dodge enters ~20s cooldown after 3 dodges');
  assert.equal(m.takeDamage(0.2, true, { tag: 's4' }), true, '4th hit takes damage while Casual Dodge is on CD');

  const boss = makeMockMob(140, 0, 42);
  boss.isBoss = true;
  boss.maxHealth = 100;
  boss.health = 100;
  mobsList.length = 0;
  mobsList.push(boss);
  cs.unlockNextClassWeapon('normal punch');
  cs.unlockNextClassWeapon('consecutive normal punches');
  cs.unlockNextClassWeapon('serious punch');
  cs.unlockNextClassWeapon('serious sneeze');
  const sneezeGun = b.guns.find((g) => g.name === 'serious sneeze');
  b.activeGun = b.guns.indexOf(sneezeGun);
  m.energy = 1;
  input.fire = true;
  sneezeGun.do();
  input.fire = false;
  for (let i = 0; i < 30; i++) {
    sneezeGun.do();
    stepFrame(1);
  }
  assert.equal(cs.SAITAMA_CONFIG.seriousSneeze.cooldownFrames, 4500, 'Serious Sneeze cooldown is trimmed to 75s (4500 frames)');
  assert.equal(boss.dmgTotal, 0, 'Serious Sneeze deals zero HP damage');
  assert.ok(Math.hypot(boss.velocity.x, boss.velocity.y) > 10, 'Serious Sneeze deals high radial knockback');
  assert.ok(cs.getClassState('saitama').sneezeTextT > 0 || simulation.ephemera.some((e) => String(e.text || '').includes('ACHOO')), 'Serious Sneeze triggers ACHOO effect');

  // 2) Hakari: Shutter Gate blocks projectiles/damage, 1/239 tunable odds, 4 consecutive guarantee -> Jackpot unlimited energy
  cs.selectClass('hakari');
  assert.ok(Math.abs(cs.HAKARI_CONFIG.idleDeathGamble.baseJackpotOdds - 1 / 239) < 1e-6);
  stepFrame(1);
  input.field = true;
  m.hold();
  input.field = false;
  m.hold();
  assert.equal(cs.getClassState('hakari').shutterActive, true);
  assert.equal(m.takeDamage(0.2, true, { tag: 'hk1' }), false, 'Shutter Gate blocks incoming hit');

  cs.unlockNextClassWeapon('pachinko ball');
  cs.unlockNextClassWeapon('slot spin');
  cs.unlockNextClassWeapon('riichi reach');
  cs.unlockNextClassWeapon('idle death gamble');
  const gambleGun = b.guns.find((g) => g.name === 'idle death gamble');
  b.activeGun = b.guns.indexOf(gambleGun);
  const hk = cs.getClassState('hakari');
  hk.luck = 0;
  hk.domainCd = 0;
  m.energy = 1;
  const origRand = Math.random;
  Math.random = () => 0.99;
  try {
    hk.consecutiveEffects = 0;
    hk.shutterActive = false;
    hk.shutterHeld = false;
    input.fire = true;
    gambleGun.do();
    input.fire = false;
    for (let i = 0; i < 200; i++) stepFrame(1);
    assert.ok(hk.jackpotT > 0 || hk.jackpotFailDrainT > 0, 'Idle Death Gamble resolves into either Jackpot or fail energy drain');
    hk.domainCd = 0;
    hk.jackpotT = 0;
    hk.jackpotFailDrainT = 0;
    hk.consecutiveEffects = 3;
    hk.luck = 1;
    Math.random = () => 0.0;
    m.energy = 1;
    input.fire = true;
    gambleGun.do();
    input.fire = false;
    for (let i = 0; i < 300; i++) stepFrame(1);
    assert.ok(hk.jackpotT > 0, 'Idle Death Gamble enters Jackpot state');
    assert.equal(cs.isUnlimitedEnergyActive(), true, 'Jackpot grants unlimited energy');
  } finally {
    Math.random = origRand;
  }

  // 3) Magnus Carlsen: Checkmate (4th, no dark domain overlay) & Baby Magnus Gambit (5th 2m-CD Grandmaster Ascent ultimate + callout)
  cs.selectClass('magnus');
  const mg = cs.getClassState('magnus');
  assert.ok(Math.abs(cs.MAGNUS_CONFIG.chessPiecePx - 52) < 6, 'Chess pieces match player size (~52px)');
  cs.unlockNextClassWeapon("knight's gambit");
  cs.unlockNextClassWeapon("bishop's diagonal");
  cs.unlockNextClassWeapon("rook's castle");
  cs.unlockNextClassWeapon('checkmate');
  cs.unlockNextClassWeapon('baby magnus gambit');

  const cmGun = b.guns.find((g) => g.name === 'checkmate');
  b.activeGun = b.guns.indexOf(cmGun);
  mobsList.length = 0;
  const cmVictim = makeMockMob(120, 0, 22);
  cmVictim.health = 50;
  mobsList.push(cmVictim);
  m.energy = 1.0;
  input.fire = true;
  cmGun.do();
  input.fire = false;
  assert.equal(mg.checkmateOverlayT, 0, 'Checkmate no longer triggers a dark domain screen overlay');
  stepFrame(cs.MAGNUS_CONFIG.checkmate.windupFrames + 2);
  assert.ok(cmVictim.dmgTotal > 0, 'Checkmate deals king-strike damage after windup');

  const babyGun = b.guns.find((g) => g.name === 'baby magnus gambit');
  assert.equal(babyGun.have, true);
  b.activeGun = b.guns.indexOf(babyGun);
  mobsList.length = 0;
  const gVictim = makeMockMob(80, 0, 22);
  gVictim.health = 100;
  mobsList.push(gVictim);
  m.energy = 1.0;
  simulation.mouseInGame = { x: 140, y: 0 };
  input.fire = true;
  babyGun.do();
  input.fire = false;
  assert.ok(m.energy < 1.0, 'Baby Magnus Gambit pays upfront energy sacrifice');
  assert.ok(mg.babyAscentT > 0 && mg.babyCompanion, 'Baby Magnus Gambit deploys autonomous baby Magnus companion');
  for (let i = 0; i < cs.MAGNUS_CONFIG.babyMagnus.ascentFrames + 2; i++) stepFrame(1);
  assert.ok(gVictim.dmgTotal > 0, 'Baby Magnus Gambit Grandmaster Slam delivers colossal AoE payoff');
  assert.equal(mg.stumbleT, 0, 'Landing Baby Magnus Gambit slam does not stumble');
  assert.ok(simulation.ephemera.some((e) => String(e.text || '').includes('GAMBIT')), 'Baby Magnus Gambit emits GAMBIT text popup');
  // Whiff penalty test (0 targets hit in slam radius -> stumbles)
  mobsList.length = 0;
  mg.babyCd = 0;
  mg.stumbleT = 0;
  m.energy = 1.0;
  input.fire = true;
  babyGun.do();
  input.fire = false;
  for (let i = 0; i < cs.MAGNUS_CONFIG.babyMagnus.ascentFrames + 4; i++) stepFrame(1);
  assert.ok(mg.stumbleT > 0, 'Missing Baby Magnus Gambit slam triggers stumble penalty');

  // 4) Jayden Angulo: pure Easily Distracted debuff + Sindarov vs Gukesh laptop pacifies mobs
  cs.selectClass('jayden');
  const jd = cs.getClassState('jayden');
  assert.equal(cs.JAYDEN_CONFIG.easilyDistracted.energyGift, undefined, 'Easily Distracted does not gift energy');
  assert.equal(jd.distractBuffT, undefined, 'Easily Distracted does not track any damage buff');
  cs.unlockNextClassWeapon('stop distracting me!');
  cs.unlockNextClassWeapon('you should watch the sindarov vs gukesh game!');
  const lapGun = b.guns.find((g) => g.name === 'you should watch the sindarov vs gukesh game!');
  b.activeGun = b.guns.indexOf(lapGun);
  mobsList.length = 0;
  let watchMobDo = 0;
  const watchMob = makeMockMob(120, 0, 22);
  watchMob.do = () => { watchMobDo++; };
  watchMob.velocity = { x: 8, y: -3 };
  mobsList.push(watchMob);
  simulation.mouseInGame = { x: 100, y: 0 };
  m.energy = 1.0;
  input.fire = true;
  lapGun.do();
  input.fire = false;
  assert.ok(jd.laptopT > 0 && jd.laptopPos, 'Sindarov vs. Gukesh places animated laptop');
  stepFrame(2);
  assert.ok(watchMob._laptopCharmedUntil > simulation.cycle, 'Laptop charms nearby enemies');
  watchMob.seePlayer = { recall: 100 };
  const prevDoCalls = watchMobDo;
  mobs.loop();
  assert.equal(watchMobDo, prevDoCalls, 'Charmed enemies stop attacking to watch Sindarov vs. Gukesh');
  assert.equal(watchMob.seePlayer.recall, 0, 'Charmed enemy loses player aggro recall');
  assert.ok(Math.abs(watchMob.velocity.x) < 6, `Charmed enemy decelerates velocity toward idle watch (vx=${watchMob.velocity.x})`);

  // 5) Tank morph vertex builder interpolates smoothly from normal hull to tank chassis
  const v0 = cs.buildMorphTankVertices(0, 0, 0);
  const v1 = cs.buildMorphTankVertices(1, 0, 0);
  assert.equal(v0.hull.length, v1.hull.length);
  assert.ok(v1.trackWidth > 20 && v1.barrelLen > 20, 'Morphed tank vertex geometry builds treads and barrel');
  assert.ok(v0.hull.some((p, idx) => Math.hypot(p.x - v1.hull[idx].x, p.y - v1.hull[idx].y) > 5), 'Morph target differs cleanly from untransformed polygon');

  // 6) Draw loop executes chess pieces & all class visuals without throwing
  assert.doesNotThrow(() => {
    cs.drawChessPiece(null, 'knight', 0, 0, { height: 52, hopPhase: 0.5 });
  });
});

test('Tank morph visibility fix (no double translation + alt skin hook), Jayden Laser Eyes + meme flash, Bobby Fischer pose, Free Will ally combat, diagonal-front pawns, and full-body action animations', () => {
  const env = createGameSandbox();
  const { NM, sandbox, m, b, mobs, input, simulation, mobsList, makeMockMob, stepFrame } = env;
  NM.select('class_skins', true, true);
  NM.applySelection();
  const cs = m.classSystem;

  // 1) Tank transform renders cleanly without double translation & works under alternate skin
  cs.selectClass('tank');
  m.pos.x = 240;
  m.pos.y = 120;
  m.energy = 1;
  input.field = true;
  m.hold();
  input.field = false;
  m.hold();
  stepFrame(40);
  assert.ok(cs.getTankTransformT() > 0.5, 'Tank transforms smoothly past 0.5');

  const translates = [];
  const origTranslate = sandbox.ctx.translate;
  sandbox.ctx.translate = function (x, y) {
    translates.push([x, y]);
    return origTranslate.call(this, x, y);
  };
  try {
    translates.length = 0;
    m.isAltSkin = false;
    m.draw();
    const posTranslatesDefault = translates.filter(([x, y]) => Math.abs(x - 240) < 1 && Math.abs(y - 120) < 1);
    assert.equal(posTranslatesDefault.length, 1, 'Default skin Tank translates to m.pos exactly ONCE (no double translation invisibility)');

    translates.length = 0;
    m.isAltSkin = true;
    cs.drawMorphedTankPlayer(cs.getTankTransformT(), true);
    const posTranslatesAlt = translates.filter(([x, y]) => Math.abs(x - 240) < 1 && Math.abs(y - 120) < 1);
    assert.equal(posTranslatesAlt.length, 1, 'Alternate skin Tank worldSpace draw translates to m.pos once');
    const tankGeom = cs.buildMorphTankVertices(1.0, 120, 0, false, false);
    assert.ok(tankGeom.trackWidth >= 90 && tankGeom.barrelLen >= 80, 'Transformed Tank is massive (~200px wide treads & long cannon)');
    assert.ok(tankGeom.trackY + tankGeom.trackHeight * 0.5 >= tankGeom.floorRelY - 1, 'Transformed Tank treads rest flush on the physical floor instead of floating');
    const simSrc = fs.readFileSync('js/simulation.js', 'utf8');
    assert.match(simSrc, /m\.isAltSkin.*getTankTransformT\(\)\s*>\s*0\.01.*drawMorphedTankPlayer/s, 'simulation.js routes transformed alt-skin Tank rendering to drawMorphedTankPlayer');
  } finally {
    sandbox.ctx.translate = origTranslate;
    m.isAltSkin = false;
    m.pos.x = 0;
    m.pos.y = 0;
  }

  // 2) Jayden Laser Eyes field + 0.5s (30-frame) GothamChess meme flash + beam pierce
  cs.selectClass('jayden');
  const jd = cs.getClassState('jayden');
  assert.equal(m.fieldUpgrades[24].name, 'laser eyes');
  mobsList.length = 0;
  const laserTarget = makeMockMob(220, -10, 22);
  laserTarget.health = 100;
  mobsList.push(laserTarget);
  m.energy = 1.0;
  m.angle = 0;
  input.field = true;
  m.hold();
  input.field = false;
  m.hold();
  assert.equal(cs.isJaydenLaserActive(), true, 'Toggling Laser Eyes field activates eye lasers');
  assert.equal(jd.memeFlashT, 30, 'Activating Laser Eyes triggers a 0.5s (30-frame) GothamChess meme flash');
  for (let k = 0; k < 22; k++) {
    stepFrame(1);
    m.hold();
  }
  assert.ok(laserTarget.dmgTotal > 0, 'Laser Eyes beam sweeps and damages enemies ahead');
  input.field = true;
  m.hold();
  input.field = false;
  m.hold();
  assert.equal(cs.isJaydenLaserActive(), false, 'Second toggle turns Laser Eyes off');

  // 3) Jayden "stop distracting me!" pawn moves strictly left/right & only hits enemies ahead / diagonal ahead
  cs.unlockNextClassWeapon('stop distracting me!');
  const pawnGun = b.guns.find((g) => g.name === 'stop distracting me!');
  b.activeGun = b.guns.indexOf(pawnGun);
  m.pos.x = 0; m.pos.y = 0;
  m.angle = 0.45; // aimed slightly down-right -> pawn still moves strictly RIGHT (vy = 0)
  m.energy = 1;
  mobsList.length = 0;
  const behindMob = makeMockMob(-32, 0, 14);
  const aboveMob = makeMockMob(26, -82, 14); // perpendicular / not in forward diagonal cone
  const diagFrontMob = makeMockMob(66, -34, 14); // 45-deg forward diagonal ahead
  mobsList.push(behindMob, aboveMob, diagFrontMob);
  input.fire = true;
  pawnGun.do();
  input.fire = false;
  assert.equal(pawnGun._s.pawns.length, 1);
  assert.equal(pawnGun._s.pawns[0].vy, 0, 'Pawn moves strictly horizontally (vy === 0)');
  assert.ok(pawnGun._s.pawns[0].vx > 0, 'Pawn moves right when aimed right');
  stepFrame(8);
  assert.equal(behindMob.dmgTotal, 0, 'Pawn never hits enemies behind it');
  assert.equal(aboveMob.dmgTotal, 0, 'Pawn ignores enemies perpendicular outside forward-diagonal cone');
  assert.ok(diagFrontMob.dmgTotal > 0, 'Pawn hits enemies in front & diagonally ahead');

  // 4) Jayden "free will is a illusion" converts nearest mob to fight hostile enemies & spares player
  cs.unlockNextClassWeapon('you should watch the sindarov vs gukesh game!');
  cs.unlockNextClassWeapon('stalemate');
  cs.unlockNextClassWeapon('free will is a illusion');
  const fwGun = b.guns.find((g) => g.name === 'free will is a illusion');
  b.activeGun = b.guns.indexOf(fwGun);
  mobsList.length = 0;
  const puppet = makeMockMob(90, 0, 22);
  puppet.health = 50;
  puppet.maxHealth = 50;
  let puppetAttacks = 0;
  puppet.do = () => {
    puppetAttacks++;
    m.takeDamage(0.25, true, puppet); // attempted mob attack should be suppressed against player
  };
  const enemyFoe = makeMockMob(122, 0, 22);
  enemyFoe.health = 60;
  enemyFoe.maxHealth = 60;
  mobsList.push(puppet, enemyFoe);
  m.energy = 1;
  m.health = m.maxHealth;
  input.fire = true;
  fwGun.do();
  input.fire = false;
  assert.ok(puppet._jaydenAllyUntil > m.cycle, 'Free Will converts nearest eligible mob into an ally');
  const hpBefore = m.health;
  for (let s = 0; s < 14; s++) stepFrame(1);
  assert.ok(puppetAttacks > 0, 'Converted ally continues executing AI behavior');
  assert.equal(m.health, hpBefore, 'Converted ally never damages the player');
  assert.ok(enemyFoe.dmgTotal > 0, 'Converted ally fights and damages hostile mobs');

  // 5) Jayden "i hate chess" Bobby Fischer wall & slumped pose
  cs.unlockNextClassWeapon('i hate chess');
  const hateGun = b.guns.find((g) => g.name === 'i hate chess');
  b.activeGun = b.guns.indexOf(hateGun);
  m.energy = 1;
  input.fire = true;
  hateGun.do();
  input.fire = false;
  assert.equal(cs.shouldHideBasePlayerDraw(), true, 'I Hate Chess switches Jayden into Bobby Fischer wall+pose draw mode');
  assert.doesNotThrow(() => cs.drawBobbyFischerWallAndPose(true));

  // 6) Full-body action animation rig triggers distinct stances & torso leans for standard weapons
  cs.selectClass(null);
  b.giveGuns('shotgun');
  cs.triggerWeaponActionPose('shotgun', false, { angle: 0 });
  const shotPose = cs.getActionPoseTransform();
  assert.ok(shotPose && shotPose.legStance === 'brace' && shotPose.torsoLean !== 0, 'Heavy guns produce recoil torso lean & braced legs');
  b.giveGuns('sword');
  cs.triggerWeaponActionPose('sword', false, { angle: 0 });
  const swordPose = cs.getActionPoseTransform();
  assert.ok(swordPose && swordPose.legStance === 'lunge' && swordPose.style === 'melee_slash', 'Melee weapons produce forward slash lunge pose');
});

test('alt pickup bind (G / input.pickup) is wired in Controls and picks up / throws blocks without activating field abilities', () => {
  const indexJs = fs.readFileSync('js/index.js', 'utf8');
  const html = fs.readFileSync('index.html', 'utf8');

  assert.match(indexJs, /pickup:\s*false/);
  assert.match(indexJs, /pickup:\s*"KeyG"/);
  assert.match(indexJs, /case\s+"key-pickup":/);
  assert.match(indexJs, /case\s+input\.key\.pickup:\s*input\.pickup\s*=\s*true/);
  assert.match(indexJs, /case\s+input\.key\.pickup:\s*input\.pickup\s*=\s*false/);
  assert.match(html, /<th>PICKUP<\/th>[\s\S]*?<td id='key-pickup' class='key-input'>G<\/td>/);

  const env = createGameSandbox();
  const { m, input, sandbox, stepFrame } = env;
  m.throwBlock = m.throwBlockDefault;

  const makeBlock = (x, y) => sandbox.Matter.Bodies.rectangle(x, y, 30, 30, {
    classType: 'body',
    collisionFilter: { category: sandbox.cat.body, mask: sandbox.cat.map },
  });

  // 1) Field Emitter (0): pickup key grabs & throws block without draining field energy
  m.setField(0);
  m.energy = 1;
  m.angle = 0;
  sandbox.body.length = 0;
  const blk0 = makeBlock(60, 0);
  sandbox.body.push(blk0);

  input.pickup = true;
  m.hold();
  assert.equal(m.holdingTarget, blk0, 'holding G targets block in range');
  assert.ok(m.energy >= 1, 'holding G does not drain field energy');

  input.pickup = false;
  m.hold();
  assert.equal(m.isHolding, true, 'releasing G picks up targeted block');

  input.pickup = true;
  stepFrame(2);
  m.hold();
  assert.ok(m.throwCharge > 0, 'holding G while holding block charges throw');

  input.pickup = false;
  m.hold();
  assert.equal(m.isHolding, false, 'releasing G throws the held block');

  // 2) Wormhole (9) & Grappling Hook (10) & Infinity (19): G picks up & throws blocks without firing field ability
  for (const fieldIdx of [9, 10, 19]) {
    m.setField(fieldIdx);
    m.fieldCDcycle = 0;
    m.energy = 1;
    m.angle = 0;
    sandbox.body.length = 0;
    const blk = makeBlock(60, 0);
    sandbox.body.push(blk);
    const startBullets = sandbox.bullet.length;

    input.pickup = true;
    m.hold();
    assert.equal(m.holdingTarget, blk, `field ${fieldIdx}: holding G targets block`);
    assert.equal(sandbox.bullet.length, startBullets, `field ${fieldIdx}: G does not fire grapple/bullets`);
    if (fieldIdx === 9) assert.equal(m.hole.isReady, false, 'wormhole does not arm while holding G');

    input.pickup = false;
    m.hold();
    assert.equal(m.isHolding, true, `field ${fieldIdx}: releasing G picks up block`);

    input.pickup = true;
    m.hold();
    assert.ok(m.throwCharge > 0, `field ${fieldIdx}: holding G charges throw`);

    input.pickup = false;
    m.hold();
    assert.equal(m.isHolding, false, `field ${fieldIdx}: releasing G throws block`);
  }
});

test('all 10 immersion & tactical mods register cleanly, remain off by default, enforce caps/pooling, and fire hooks cleanly', () => {
  const indexJs = fs.readFileSync('js/index.js', 'utf8');
  const html = fs.readFileSync('index.html', 'utf8');
  const simJs = fs.readFileSync('js/simulation.js', 'utf8');
  const dtJs = fs.readFileSync('js/destructible-terrain.js', 'utf8');
  const mpJs = fs.readFileSync('js/multiplayer.js', 'utf8');

  // Ping keybind & wiring assertions
  assert.match(html, /<th>PING<\/th>[\s\S]*?<td id='key-ping' class='key-input'>V<\/td>/);
  assert.match(indexJs, /ping:\s*"KeyV"/);
  assert.match(indexJs, /case\s+"key-ping":/);
  assert.match(indexJs, /window\.ngonImmersion\.triggerPing/);
  assert.match(simJs, /addCameraShake\s*\(/);
  assert.match(dtJs, /onTileBroken\s*\(/);
  assert.match(dtJs, /isTileBroken:/);
  assert.match(mpJs, /bd\.isCorpseDebris/);

  const env = createGameSandbox();
  const { NM, sandbox, m, b, mobsList, makeMockMob } = env;
  const imm = sandbox.ngonImmersion;
  const cfg = sandbox.IMMERSION_CONFIG;
  assert.ok(imm && cfg && cfg.CAPS && cfg.LIFETIMES && cfg.FADE_TIMES && cfg.RECOIL && cfg.LIGHTING && cfg.DUST && cfg.FALL_IMPACT);

  assert.equal(NM.byId.ping_markers, undefined, 'ping_markers is always active and not a separate mod');
  assert.ok(NM.byId.destructible_walls && NM.byId.destructible_walls.cat === 'tactical', 'destructible_walls registered in tactical physics pack');
  assert.equal(NM.byId.destructible_walls.on, false, 'destructible_walls defaults off');

  const ids = [
    'death_chunks', 'bullet_decals', 'blood_goo', 'shell_casings', 'dynamic_lighting',
    'wind_dust', 'corpse_debris', 'recoil_knockback', 'fall_impact',
  ];
  for (const id of ids) {
    assert.ok(NM.byId[id], `mod ${id} is registered`);
    assert.equal(NM.byId[id].on, false, `mod ${id} defaults off`);
  }
  assert.equal(Object.keys(NM.byId.recoil_knockback.cfg || {}).length, 0, 'recoil_knockback has no player-adjustable config sliders');

  // Verify base behavior untouched when mods are OFF (except Ping, which is always on)
  const wall = sandbox.Bodies.rectangle(300, 100, 120, 40, { isStatic: true });
  wall.tileId = 'tile-A';
  sandbox.map.push(wall);
  const deadMob = makeMockMob(220, 80, 26, '#e11d48');
  deadMob.stroke = '#881337';
  imm.onMobDamage(deadMob, 3.5, { x: 220, y: 80 });
  imm.onMobDeath(deadMob);
  imm.onBulletWallHit({ position: { x: 300, y: 90 }, velocity: { x: 10, y: 0 }, dmg: 2, mass: 1 }, wall, { x: 300, y: 90 });
  imm.onExplosion({ x: 300, y: 100 }, 90, '#f97316', false);
  assert.equal(imm.getActivePings().length, 0);

  // Turn all 9 remaining immersion/tactical mods ON (destructible_walls tested separately)
  for (const id of ids) NM.select(id, true, true);
  NM.applySelection();
  for (const id of ids) assert.equal(imm.isModOn(id), true, `mod ${id} active after applySelection`);

  // 1 & 3) Death chunks + blood splatters + tile break cleanup
  imm.onMobDeath(deadMob);
  imm.tick();
  imm.drawWorld();

  // 2) Bullet decals & scorch marks + moving wall tracking + tile break removal + cap check
  for (let i = 0; i < cfg.CAPS.DECALS + 20; i++) {
    imm.onBulletWallHit({ position: { x: 300, y: 100 }, velocity: { x: 12, y: 0 }, dmg: 2, mass: 1 }, wall, { x: 300, y: 100 });
  }
  imm.onExplosion({ x: 300, y: 100 }, 110, '#fb923c', false);
  imm.onTileBroken('tile-A'); // clears decals & blood tied to broken tile without error

  // 4 & 5 & 9) Shell casings + dynamic lighting + recoil & knockback
  const shotGun = b.guns.find((g) => g.name === 'shotgun') || b.guns[0];
  b.activeGun = b.guns.indexOf(shotGun);
  m.angle = 0;
  sandbox.Body.setVelocity(env.player, { x: 0, y: 0 });
  const startB = sandbox.bullet.length;
  imm.onGunFired(shotGun, startB);
  assert.ok(env.player.velocity.x < 0, 'recoil pushes player backward opposite aim angle');

  const kMob = makeMockMob(240, 0, 22);
  imm.onBulletMobHit({ dmg: 2.2, mass: 1.5, velocity: { x: 20, y: 0 } }, kMob);
  assert.ok(kMob.velocity.x > 0, 'knockback pushes hit mob along bullet vector');

  // 6 & 10) Wind dust + fall impact dust + camera shake
  sandbox.simulation.addCameraShake = (mag, frames) => {
    sandbox.simulation.shakeMag = mag;
    sandbox.simulation.shakeTime = frames;
  };
  imm.onFallImpact({ x: 0, y: 0 }, 24);
  assert.ok(sandbox.simulation.shakeTime > 0 && sandbox.simulation.shakeMag > 0, 'hard landing triggers camera shake');

  // 7) Corpse debris cap enforcement
  for (let i = 0; i < cfg.CAPS.CORPSES + 5; i++) {
    const bd = sandbox.Bodies.rectangle(50 + i * 5, 50, 20, 20, { classType: 'body' });
    bd.isCorpseDebris = true;
    bd._corpseBornAt = i + 1;
    bd._corpseLifeMs = cfg.LIFETIMES.CORPSE_MS;
    sandbox.body.push(bd);
  }
  imm.enforceCorpseCap();
  const corpseCount = sandbox.body.filter((x) => x.isCorpseDebris).length;
  assert.equal(corpseCount, cfg.CAPS.CORPSES, 'corpse count capped to CAPS.CORPSES removing oldest first');

  // 8) Ping markers local & MP compact payload
  sandbox.simulation.onTitlePage = false;
  sandbox.simulation.paused = false;
  sandbox.simulation.isChoosing = false;
  sandbox.simulation.mouseInGame = { x: 420, y: 180 };
  sandbox.ngonMP.S.inGame = true;
  sandbox.ngonMP.S.solo = false;
  const sentPings = [];
  sandbox.ngonMP.emit = (mod, ev, d) => sentPings.push({ mod, ev, d });
  imm.ensureMpPingSync();
  assert.equal(imm.triggerPing(), true);
  assert.equal(imm.getActivePings().length, 1);
  assert.equal(sentPings.length, 1);
  assert.deepEqual(Object.keys(sentPings[0].d).sort(), ['t', 'x', 'y']);

  // Reset & run tick/drawWorld cleanly
  assert.doesNotThrow(() => {
    imm.tick();
    imm.drawWorld();
    imm.drawHUD(sandbox.ctx, 1280, 720);
    imm.resetLevel();
  });
});

test('upgraded Voronoi wall destruction: always-on ping, mod gate, materials/cracks, debris persistence, mob impact, 15s regen guard, and client-only perf options', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const indexJs = fs.readFileSync('js/index.js', 'utf8');
  const mpJs = fs.readFileSync('js/multiplayer.js', 'utf8');
  const bulletJs = fs.readFileSync('js/bullet.js', 'utf8');
  const engineJs = fs.readFileSync('js/engine.js', 'utf8');
  const simJs = fs.readFileSync('js/simulation.js', 'utf8');

  // UI + MP isolation assertions
  assert.match(html, /id="destruction-perf-details"/);
  assert.match(html, /id="dp-preset"/);
  assert.doesNotMatch(mpJs, /destructionPerf/);
  assert.match(mpJs, /bd\.isDestructibleDebris/);
  assert.match(engineJs, /!obj\.isDestructibleDebris/);
  assert.match(simJs, /destructibleTerrain\.drawFragments/);
  assert.match(bulletJs, /destructibleTerrain\.breakWall\s*\(/);
  assert.match(bulletJs, /isNailBullet\s*=\s*true/);
  assert.match(indexJs, /destructionPerfKeys/);

  const dtJs = fs.readFileSync('js/destructible-terrain.js', 'utf8');
  const env = createGameSandbox();
  const { NM, sandbox, makeMockMob } = env;
  sandbox.Bodies.fromVertices = (x, y, verts, opts) => {
    const pts = Array.isArray(verts[0]) ? verts[0] : verts;
    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxY = Math.max(...pts.map((p) => p.y));
    const bd = sandbox.Bodies.rectangle(x, y, Math.max(8, maxX - minX), Math.max(8, maxY - minY), opts);
    bd.vertices = pts.map((p) => ({ x: p.x, y: p.y }));
    return bd;
  };
  sandbox.simulation.addCameraShake = (mag, frames) => {
    sandbox.simulation.shakeMag = mag;
    sandbox.simulation.shakeTime = frames;
  };
  sandbox.simulation.onTitlePage = false;
  sandbox.simulation.paused = false;
  sandbox.simulation.isChoosing = false;
  sandbox.simulation.mouseInGame = { x: 140, y: 240 };

  vm.runInContext(dtJs, sandbox);
  const dt = sandbox.destructibleTerrain;
  const DC = sandbox.DESTRUCTION_CONFIG;
  assert.ok(dt && DC && DC.REGEN_TOTAL_MS === 32000 && DC.LARGE_FRAGMENT_LIFE_MS === 15000 && DC.PLAYER_REGEN_GUARD_RADIUS === 260);
  assert.equal(dt.isEnabled(), false, 'destruction disabled when destructible_walls mod is OFF');
  assert.equal(dt._test.getPerfConfig().preset, 'medium', 'default destruction quality preset is medium');

  // Ping works even with ALL mods OFF
  assert.equal(sandbox.ngonImmersion.triggerPing(), true, 'ping works even with all mods OFF');
  assert.equal(sandbox.ngonImmersion.getActivePings().length, 1);

  // Enable destructible_walls mod & verify material thickness & tile subdivision
  const thinWall = sandbox.Bodies.rectangle(200, 120, 44, 180, { isStatic: true });
  const thickWall = sandbox.Bodies.rectangle(600, 200, 320, 240, { isStatic: true });
  sandbox.map.push(thinWall, thickWall);
  NM.select('destructible_walls', true, true);
  NM.applySelection();
  dt.initLevel();
  assert.equal(dt.isEnabled(), true);
  assert.ok(dt.getTileCount() > 2, 'thick wall subdivided into destructible tiles');
  assert.equal(dt._test.computeMaterial(44, 180), 'thin');
  assert.equal(dt._test.computeMaterial(320, 240), 'thick');

  // Weak hit adds visible crack segments without removing tile
  const targetTile = sandbox.map.find((t) => t._material === 'thick');
  assert.ok(targetTile);
  const hpBefore = targetTile._hp;
  const brokeWeak = dt.breakWall(targetTile.position, 22, 0.35, 'nail');
  assert.equal(brokeWeak, 0, 'weak nail hit accumulates damage without instantly breaking thick tile');
  assert.ok(targetTile._hp < hpBefore && Array.isArray(targetTile._cracks) && targetTile._cracks.length > 0, 'weak hit records visible crack line segments');

  // Large explosion shatters multiple Voronoi shards, triggers shake + dust particles
  sandbox.simulation.shakeMag = 0;
  sandbox.simulation.shakeTime = 0;
  const brokenExp = dt.breakWall(targetTile.position, 130, 14, 'explosion', { immediate: true });
  assert.ok(brokenExp >= 1, 'explosion shatters thick wall');
  assert.ok(dt.getParticleCount() > 0, 'spawns cosmetic dust/chip particles');
  assert.ok(sandbox.simulation.shakeMag > 0 && sandbox.simulation.shakeMag <= DC.SHAKE_MAX, 'applies capped camera shake');

  const debris = sandbox.body.filter((b) => b.isDestructibleDebris);
  assert.ok(debris.length >= 2, 'Voronoi shatter creates multiple physical debris fragments');
  for (const d of debris) {
    assert.ok(d.vertices.length <= DC.VERTEX_CAP, 'vertexCapConvex caps fragment vertices <= VERTEX_CAP');
    assert.ok(d._debrisLifeMs >= DC.FRAGMENT_LIFE_MIN_MS && (d._debrisLifeMs <= DC.FRAGMENT_LIFE_MAX_MS || d._debrisLifeMs === DC.LARGE_FRAGMENT_LIFE_MS));
  }

  // Test large fast debris damages mob with short per-mob cooldown
  const mobTarget = makeMockMob(500, 500, 28, '#ef4444');
  mobTarget.collisionFilter = { category: sandbox.cat.mob };
  const hpMobStart = mobTarget.health;
  const bigShard = debris[0];
  bigShard._debrisSize = Math.max(bigShard._debrisSize || 0, DC.MIN_MOB_DAMAGE_SIZE + 8);
  sandbox.Body.setVelocity(bigShard, { x: 20, y: 0 });
  dt.onCollisionStart({
    pairs: [{ bodyA: bigShard, bodyB: mobTarget, activeContacts: [{ vertex: { x: 500, y: 500 } }] }],
  });
  const hpMobAfter1 = mobTarget.health;
  assert.ok(hpMobAfter1 < hpMobStart, 'fast large debris damages mob on collision');
  dt.onCollisionStart({
    pairs: [{ bodyA: bigShard, bodyB: mobTarget, activeContacts: [{ vertex: { x: 500, y: 500 } }] }],
  });
  assert.equal(mobTarget.health, hpMobAfter1, 'per-mob cooldown prevents duplicate damage same instant');

  // Test 15s regeneration + pause while player is in/near broken tile
  const brokenCount = dt.getBrokenCount();
  assert.ok(brokenCount >= 1);
  sandbox.player.position.x = targetTile.position.x;
  sandbox.player.position.y = targetTile.position.y;
  dt.update();
  assert.equal(dt._test.isPlayerNearTile(targetTile, DC.PLAYER_REGEN_GUARD_RADIUS), true, 'detects player near broken tile to pause regeneration');
  const snapNear = dt.exportBrokenState();
  assert.ok(snapNear.length >= 1 && snapNear[0][1] >= DC.REGEN_TOTAL_MS - 200, 'regeneration does not advance while player is inside or near broken tile');

  // Toggle all 10 perf options OFF & switch preset to low/high cleanly
  sandbox.localSettings.destructionPerf = {
    preset: 'low',
    prebakedPatterns: false,
    batchedRendering: false,
    offscreenCulling: false,
    frameBudgetedFracture: false,
    objectPooling: false,
    geometryCaching: false,
    boundingBoxPrecheck: false,
    staticConversion: false,
    tinyDebrisFilter: false,
    vertexCapConvex: false,
  };
  assert.equal(dt._test.getPerfConfig().preset, 'low');
  assert.doesNotThrow(() => {
    dt.breakWall({ x: 200, y: 120 }, 65, 8, 'bullet');
    dt.update();
    dt.drawFragments();
    dt.drawRegenHints();
  });

  // Dynamic body[] blocks take damage and shatter when broken
  const dynBlock = sandbox.Bodies.rectangle(420, 260, 56, 56, { classType: 'body' });
  sandbox.body.push(dynBlock);
  const dmgBlockRes = dt.damageBlocksInRadius(dynBlock.position, 90, 25, 'explosion');
  assert.ok(dmgBlockRes >= 1 && !sandbox.body.includes(dynBlock), 'dynamic body[] blocks take explosion damage and shatter');

  // Turning destructible_walls OFF restores broken tiles and cleans up debris
  NM.select('destructible_walls', false, true);
  NM.applySelection();
  assert.equal(dt.isEnabled(), false);
  assert.equal(dt.getBrokenCount(), 0);
  assert.equal(sandbox.body.filter((b) => b.isDestructibleDebris).length, 0);
});

test('alt pickup (G / input.pickup) pulls and collects powerUp orbs across fields without breaking cloak or draining energy', () => {
  const env = createGameSandbox();
  const { m, input, sandbox, stepFrame } = env;
  m.throwBlock = m.throwBlockDefault;
  sandbox.powerUps.onPickUp = () => {};

  const spawnOrb = (x, y) => {
    const orb = sandbox.Matter.Bodies.circle(x, y, 12, { isSensor: true });
    orb.name = 'ammo';
    orb.cycle = 20;
    orb.size = 12;
    orb.color = '#fff';
    orb.picked = false;
    orb.effect = () => { orb.picked = true; };
    sandbox.powerUp.push(orb);
    return orb;
  };

  // 1) Field Emitter (0): G pulls distant orbs and collects close orbs without draining energy
  m.setField(0);
  m.energy = 1;
  m.angle = 0;
  m.pos.x = 0;
  m.pos.y = 0;
  sandbox.powerUp.length = 0;
  const orbFar = spawnOrb(180, 0);
  input.pickup = true;
  m.hold();
  assert.ok(orbFar.force.x < 0, 'G applies attractive pull force toward player on orbs in range');
  assert.ok(m.energy >= 1, 'G does not drain field energy while pulling orbs');

  sandbox.powerUp.length = 0;
  const orbClose = spawnOrb(40, 0);
  m.hold();
  assert.equal(orbClose.picked, true, 'G collects close powerUp orb on field emitter');
  assert.equal(sandbox.powerUp.length, 0);
  assert.ok(m.energy >= 1, 'G does not drain field energy while picking up orbs');
  input.pickup = false;

  // 2) Wormhole (9), Plasma Torch (5), Phase-Shift (14), Laser Eyes (24): G pulls/collects orbs without firing field
  for (const fieldIdx of [5, 9, 14, 24]) {
    m.setField(fieldIdx);
    m.fieldCDcycle = 0;
    m.energy = 1;
    m.angle = 0;
    m.pos.x = 0;
    m.pos.y = 0;
    sandbox.powerUp.length = 0;
    const orb = spawnOrb(35, 0);
    input.pickup = true;
    m.hold();
    assert.equal(orb.picked, true, `field ${fieldIdx}: G collects orb`);
    input.pickup = false;
  }

  // 3) Metamaterial Cloaking (7): picking up orbs with G does not reset fireCDcycle or break cloak
  m.setField(7);
  m.fieldCDcycle = 0;
  m.fireCDcycle = 0;
  m.cycle = 100;
  m.isCloak = true;
  m.angle = 0;
  m.pos.x = 0;
  m.pos.y = 0;
  sandbox.powerUp.length = 0;
  const cloakOrb = spawnOrb(35, 0);
  input.pickup = true;
  m.hold();
  assert.equal(cloakOrb.picked, true, 'metamaterial cloaking: G collects orb');
  assert.equal(m.isCloak, true, 'metamaterial cloaking: G does not break cloak');
  assert.equal(m.fireCDcycle, 0, 'metamaterial cloaking: G does not modify fireCDcycle');
  input.pickup = false;
  stepFrame(1);
});

test('damaging fields break destructible walls and dynamic blocks', () => {
  const playerJs = fs.readFileSync('js/player.js', 'utf8');
  const bulletJs = fs.readFileSync('js/bullet.js', 'utf8');

  // Verify destructibleTerrain hooks exist on all damaging fields & lasers
  assert.match(playerJs, /radiate\(where\)[\s\S]*?destructibleTerrain\.breakWall/);
  assert.match(playerJs, /isWormholeDamage[\s\S]*?destructibleTerrain\.damageSegment/);
  assert.match(playerJs, /name:\s*"entropy field"[\s\S]*?onMobDeath\(dead\)[\s\S]*?destructibleTerrain\.breakWall/);
  assert.match(playerJs, /name:\s*"entropy field"[\s\S]*?destructibleTerrain\.damageSegment/);
  assert.match(playerJs, /shatterDome\s*=\s*\(\)\s*=>[\s\S]*?destructibleTerrain\.breakWall/);
  assert.match(playerJs, /stepLaserEyesField[\s\S]*?destructibleTerrain\.damageSegment/);
  assert.match(bulletJs, /extruder[\s\S]*?destructibleTerrain\.(damageTile|damageBlock)/);
  assert.match(bulletJs, /b\.laser[\s\S]*?destructibleTerrain\.damageBlock/);

  // Runtime check on plasmaBall.explode breaking walls via sandbox
  const env = createGameSandbox();
  const { m, sandbox } = env;
  const calls = { breakWall: [], damageSegment: [] };
  sandbox.destructibleTerrain = {
    breakWall: (pos, radius, dmg, type) => { calls.breakWall.push({ pos, radius, dmg, type }); return 1; },
    damageSegment: (a, b, r, dmg, opts) => { calls.damageSegment.push({ a, b, r, dmg, opts }); return 1; },
    damageTile: () => 1,
    damageBlock: () => 1,
  };
  m.setField(5);
  if (m.plasmaBall && typeof m.plasmaBall.explode === 'function') {
    m.plasmaBall.explode(120, 80, 90, 2);
    assert.ok(calls.breakWall.length >= 1, 'plasmaBall.explode calls destructibleTerrain.breakWall');
  }

  // Runtime check on entropy field active beam calling damageSegment
  m.setField(16);
  m.energy = 1;
  m.cycle = 10;
  m.fieldCDcycle = 0;
  env.input.field = true;
  m.hold();
  env.input.field = false;
  assert.ok(calls.damageSegment.length >= 1, 'entropy field active beam calls destructibleTerrain.damageSegment');
});

test('multiplayer UI selectors and /mode temporarily hide non-coop options while keeping mode code intact', () => {
  const mpJs = fs.readFileSync('js/multiplayer.js', 'utf8');
  const uiMenuJs = fs.readFileSync('js/ui-menu.js', 'utf8');
  const mpModesJs = fs.readFileSync('js/mp-modes.js', 'utf8');
  const mpCoreJs = fs.readFileSync('js/mp-core.js', 'utf8');

  // Mode definitions & handlers remain intact
  assert.match(mpCoreJs, /pvp_arena/);
  assert.match(mpCoreJs, /boss_rush/);
  assert.match(mpModesJs, /boss_rush/);
  assert.match(mpModesJs, /pvp_arena/);

  // UI selectors filter to coop only
  assert.match(mpJs, /if \(md\.id !== 'coop'\) continue;\s*\/\/ Temporarily hide other multiplayer modes/);
  assert.match(uiMenuJs, /const modes = allModes\.filter\(\(md\) => md && md\.id === "coop"\)/);
  assert.match(mpModesJs, /const aliases = \{ coop: 'coop' \};/);
});

test('shell casings eject strictly for cartridge firearms and skip energy, melee, and class abilities', () => {
  const env = createGameSandbox();
  const { NM, sandbox, b, m } = env;
  NM.select('shell_casings', true, true);
  NM.select('more_player_content', true, true);
  NM.applySelection();

  const imm = sandbox.ngonImmersion;
  const ctx = sandbox.ctx;
  let fillRectCalls = 0;
  const origFillRect = ctx.fillRect;
  ctx.fillRect = function (...args) {
    fillRectCalls++;
    return origFillRect.apply(this, args);
  };

  try {
    // Cartridge firearms -> eject casings (visible in drawWorld)
    for (const firearm of ['nail gun', 'shotgun', 'sniper', 'cannon']) {
      imm.clearPool('shell_casings');
      const gun = b.guns.find((g) => g && g.name === firearm);
      assert.ok(gun, `firearm ${firearm} exists`);
      m.angle = 0;
      imm.onGunFired(gun, sandbox.bullet.length);
      fillRectCalls = 0;
      imm.drawWorld();
      assert.ok(fillRectCalls > 0, `cartridge firearm "${firearm}" should eject visible shell casings`);
    }

    // Energy, beam, foam, melee, cursed techniques & non-cannon class abilities -> 0 casings
    for (const nonFirearm of ['laser', 'wave', 'foam', 'sword', 'cursed speech', 'normal punch', "knight's gambit"]) {
      imm.clearPool('shell_casings');
      const gun = b.guns.find((g) => g && g.name === nonFirearm);
      assert.ok(gun, `weapon ${nonFirearm} exists`);
      imm.onGunFired(gun, sandbox.bullet.length);
      fillRectCalls = 0;
      imm.drawWorld();
      assert.equal(fillRectCalls, 0, `non-firearm "${nonFirearm}" must not eject shell casings`);
    }
  } finally {
    ctx.fillRect = origFillRect;
  }
});

test('attack-driven mob fracture splits polygons by attack kind (slash/beam/explosion/bullet) and enforces debris cap', () => {
  const env = createGameSandbox();
  const { NM, sandbox, mobs, stepFrame } = env;
  sandbox.Bodies.fromVertices = sandbox.Matter.Bodies.fromVertices = (x, y, verts, opts) => {
    const pts = Array.isArray(verts[0]) ? verts[0] : verts;
    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxY = Math.max(...pts.map((p) => p.y));
    const bd = sandbox.Bodies.rectangle(x, y, Math.max(8, maxX - minX), Math.max(8, maxY - minY), opts);
    bd.vertices = pts.map((p) => ({ x: p.x, y: p.y }));
    return bd;
  };
  NM.select('corpse_debris', true, true);
  NM.applySelection();

  // Verify real mob template uses attack-signature death handler in js/mob.js
  const mobSrc = fs.readFileSync('js/mob.js', 'utf8');
  assert.match(mobSrc, /stampHit\s*\(/);
  assert.match(mobSrc, /hitKind === "slash" \|\| hitKind === "beam"/);
  assert.match(mobSrc, /hitKind === "explosion"/);
  assert.match(mobSrc, /destructibleTerrain\.trimExcessDebris/);

  sandbox.mob.length = 0;
  sandbox.spawn.starter(120, 0, 26);
  const realMob = sandbox.mob[0];
  assert.ok(realMob && typeof realMob.death === 'function');
  mobs.stampHit(realMob, 'slash', 0, { x: 0, y: 0 });
  assert.equal(realMob._lastHitKind, 'slash');
  assert.equal(realMob._lastHitAngle, 0);

  sandbox.body.length = 0;
  realMob.death();
  stepFrame(1);
  const slashPieces = sandbox.body.filter((bd) => bd.isCorpseDebris);
  assert.equal(slashPieces.length, 2, 'slash kill bisects polygonal mob cleanly into 2 opposing halves');
  // Opposing halves separate across perpendicular Y axis when hitAngle === 0
  assert.ok(slashPieces[0].velocity.y * slashPieces[1].velocity.y < 0, 'slash halves fly apart perpendicular to cut');

  // Explosion fracture produces >= 2 radially blasted shards
  sandbox.mob.length = 0;
  sandbox.body.length = 0;
  sandbox.spawn.starter(200, 0, 28);
  const expMob = sandbox.mob[0];
  mobs.stampHit(expMob, 'explosion', 0.4, { x: 140, y: 0 });
  expMob.death();
  stepFrame(1);
  const expPieces = sandbox.body.filter((bd) => bd.isCorpseDebris);
  assert.ok(expPieces.length >= 2, 'explosion kill shatters mob into multiple outward shards');

  assert.doesNotThrow(() => {
    mobs.stampHit(null, 'bullet', 0, { x: 0, y: 0 });
  });
});

test('Cursed Speech enforces rebalanced energy costs and enlarged callout typography', () => {
  const env = createGameSandbox();
  const { NM, b, m, mobsList, makeMockMob, stepFrame } = env;
  NM.select('cursed_speech', true, true);
  NM.applySelection();
  NM.giveGun('cursed speech');
  const csGun = b.guns.find((g) => g.name === 'cursed speech');
  b.activeGun = b.guns.indexOf(csGun);

  const target = makeMockMob(140, 0, 24);
  target.health = 50;
  mobsList.push(target);

  // Insufficient energy blocks DON'T MOVE (requires 0.24 base)
  m.energy = 0.15;
  m.fireCDcycle = 0;
  csGun.fire();
  assert.equal(target.dmgTotal, 0, 'DON\'T MOVE refuses to cast below 0.24 energy');
  assert.equal(m.energy, 0.15, 'failed cast does not spend energy');

  // Sufficient energy casts DON'T MOVE and spends 0.24
  m.energy = 1.0;
  m.fireCDcycle = 0;
  csGun.fire();
  assert.ok(Math.abs(m.energy - 0.76) < 1e-6, `DON'T MOVE spends 0.24 energy (left=${m.energy})`);
  assert.ok(target.dmgTotal > 0);
  assert.ok(csGun._s.commands.some((c) => c.text === "DON'T MOVE"));

  // Insufficient energy blocks BLAST AWAY (requires 0.28 base)
  m.energy = 0.20;
  b.altFireCD = 0;
  const dmgBefore = target.dmgTotal;
  csGun.altFire(true);
  assert.equal(target.dmgTotal, dmgBefore, 'BLAST AWAY refuses to cast below 0.28 energy');

  // Sufficient energy casts BLAST AWAY and spends 0.28
  m.energy = 1.0;
  b.altFireCD = 0;
  csGun.altFire(true);
  assert.ok(Math.abs(m.energy - 0.72) < 1e-6, `BLAST AWAY spends 0.28 energy (left=${m.energy})`);
  assert.ok(csGun._s.commands.some((c) => c.text === 'BLAST AWAY'));

  const bulletSrc = fs.readFileSync('js/bullet.js', 'utf8');
  assert.match(bulletSrc, /ctx\.font = "900 28px Arial, sans-serif"/, 'Cursed Speech command callout renders at 28px bold');
  stepFrame(2);
});

test('destructible terrain omits broken gap grid overlays, evicts oldest debris proactively, and Serious Sneeze breaks walls/blocks', () => {
  const dtJs = fs.readFileSync('js/destructible-terrain.js', 'utf8');
  const env = createGameSandbox();
  const { NM, sandbox, m, b, input, mobsList, makeMockMob, stepFrame } = env;
  vm.runInContext(dtJs, sandbox);
  const dt = sandbox.destructibleTerrain;

  // 1) Broken walls/floors draw zero dashed grid overlays in drawRegenHints
  const wall = sandbox.Bodies.rectangle(300, 120, 192, 128, { isStatic: true });
  sandbox.map.push(wall);
  NM.select('destructible_walls', true, true);
  NM.applySelection();
  dt.initLevel();
  const someTile = sandbox.map.find((t) => t && t.tileId);
  assert.ok(someTile);
  dt.breakTile(someTile, someTile.position, 10, { immediate: true });
  assert.ok(dt.getBrokenCount() >= 1);

  let dashedCalls = 0;
  let strokeRectCalls = 0;
  const origSetLineDash = sandbox.ctx.setLineDash;
  const origStrokeRect = sandbox.ctx.strokeRect;
  sandbox.ctx.setLineDash = function (...a) { dashedCalls++; return origSetLineDash.apply(this, a); };
  sandbox.ctx.strokeRect = function (...a) { strokeRectCalls++; return origStrokeRect.apply(this, a); };
  try {
    dt.drawRegenHints();
    assert.equal(dashedCalls, 0, 'broken gaps must not render dashed tile grids');
    assert.equal(strokeRectCalls, 0, 'broken gaps must not stroke tile grid boxes');
  } finally {
    sandbox.ctx.setLineDash = origSetLineDash;
    sandbox.ctx.strokeRect = origStrokeRect;
  }

  // 2) Proactive oldest-first debris eviction trims oldest fragments down to softTarget
  sandbox.body.length = 0;
  for (let i = 1; i <= 16; i++) {
    const d = sandbox.Bodies.rectangle(i * 10, 0, 20, 20, { isStatic: false });
    d.isDestructibleDebris = true;
    d._debrisBornAt = i * 100;
    sandbox.body.push(d);
  }
  dt.trimExcessDebris(12, 8);
  const remaining = sandbox.body.filter((x) => x.isDestructibleDebris);
  assert.equal(remaining.length, 8, 'trimExcessDebris evicts down to softTarget');
  assert.equal(Math.min(...remaining.map((x) => x._debrisBornAt)), 900, 'oldest debris (100..800) evicted first');

  // 3) Serious Sneeze breaks surrounding walls/blocks while dealing 0 HP damage to mobs
  NM.select('class_skins', true, true);
  NM.applySelection();
  const cs = m.classSystem;
  cs.selectClass('saitama');
  cs.unlockNextClassWeapon('normal punch');
  cs.unlockNextClassWeapon('consecutive normal punches');
  cs.unlockNextClassWeapon('serious punch');
  cs.unlockNextClassWeapon('serious sneeze');
  const sneezeGun = b.guns.find((g) => g.name === 'serious sneeze');
  b.activeGun = b.guns.indexOf(sneezeGun);

  const dynBlock = sandbox.Bodies.rectangle(90, 0, 48, 48, { classType: 'body' });
  sandbox.body.push(dynBlock);
  const mobNear = makeMockMob(110, 0, 22);
  mobNear.health = 50;
  mobsList.length = 0;
  mobsList.push(mobNear);

  let breakWallCalls = 0;
  const origBreakWall = dt.breakWall;
  dt.breakWall = function (...args) {
    breakWallCalls++;
    return origBreakWall.apply(this, args);
  };
  m.pos.x = 0;
  m.pos.y = 0;
  m.energy = 1;
  input.fire = true;
  sneezeGun.do();
  input.fire = false;
  for (let i = 0; i < 30; i++) {
    sneezeGun.do();
    stepFrame(1);
  }
  assert.ok(breakWallCalls >= 1, 'Serious Sneeze calls destructibleTerrain.breakWall to shatter surrounding walls/blocks');
  assert.equal(mobNear.dmgTotal, 0, 'Serious Sneeze deals 0 HP damage');
});

test('multiplayer excludes static tileId terrain from map snapshots/movers, suppresses idle body resends, and uses terrain delta ops', () => {
  const mpJs = fs.readFileSync('js/multiplayer.js', 'utf8');
  assert.match(mpJs, /if\s*\(!bd\s*\|\|\s*!bd\.position\s*\|\|\s*bd\.tileId\)\s*continue;/, 'assignMapIds & scanMapMovers skip static tileId terrain');
  assert.match(mpJs, /tileOpsQ\.push\(\['b',\s*tileId,\s*remainingMs\]\)/, 'terrain break queues compact delta op');
  assert.match(mpJs, /tileOpsQ\.push\(\['r',\s*tileId\]\)/, 'terrain restore queues compact delta op');
  assert.match(mpJs, /bd\._mpLast\s*=\s*\[x,\s*y,\s*a\];\s*bd\._rest\s*=\s*!mv\s*&&\s*!changed;/, 'idle bodies set _rest and skip redundant broadcasts');
  assert.match(mpJs, /const needsBudget = \(pObj\) => !!\(pObj\.vm \|\| pObj\.bp \|\| \(pObj\.bk && pObj\.bk\.length >= 16\)/, 'enforcePktBudget pre-gates light packets');
});

test('performance optimizations: terrain spatial grid + Path2D dirty cache, hybrid corpse chips, glow sprite cache, and MP sync/batching', () => {
  const dtJs = fs.readFileSync('js/destructible-terrain.js', 'utf8');
  const immJs = fs.readFileSync('js/immersion-mods.js', 'utf8');
  const simJs = fs.readFileSync('js/simulation.js', 'utf8');
  const env = createGameSandbox();
  const { NM, sandbox, m } = env;
  vm.runInContext(dtJs, sandbox);
  vm.runInContext(immJs, sandbox);
  const dt = sandbox.destructibleTerrain;
  const immersion = sandbox.window?.ngonImmersion || sandbox.ngonImmersion;

  // 1) Destructible terrain uniform spatial grid queries & Path2D dirty-only rebuild
  NM.select('destructible_walls', true, true);
  NM.applySelection();
  const wallA = sandbox.Bodies.rectangle(100, 100, 256, 128, { isStatic: true });
  const wallB = sandbox.Bodies.rectangle(2400, 1800, 256, 128, { isStatic: true });
  sandbox.map.length = 0;
  sandbox.map.push(wallA, wallB);
  dt.initLevel();
  const totalTiles = dt.getTileCount();
  assert.ok(totalTiles >= 8, 'both walls subdivide into tiles');

  const localQuery = dt.queryWallsInAABB(0, 0, 260, 220, true);
  assert.ok(localQuery.length > 0 && localQuery.length < totalTiles, 'AABB spatial query returns only nearby tiles');
  assert.equal(dt.hasWallAtPoint(100, 100), true, 'hasWallAtPoint detects intact tile in spatial hash');
  assert.equal(dt.hasWallAtPoint(1000, 1000), false, 'hasWallAtPoint returns false in empty space');

  // Calling populateMapPath twice reuses cached group paths when intact and rebuilds on break/restore
  class MockPath2D {
    constructor() { this.ops = []; }
    moveTo(x, y) { this.ops.push(['M', x, y]); }
    lineTo(x, y) { this.ops.push(['L', x, y]); }
    closePath() { this.ops.push(['Z']); }
    addPath(sub) { if (sub && sub.ops) this.ops.push(...sub.ops); }
  }
  sandbox.Path2D = MockPath2D;
  const pathObj1 = new MockPath2D();
  assert.equal(dt.populateMapPath(pathObj1), true);
  assert.ok(pathObj1.ops.length > 0);
  const pathObj2 = new MockPath2D();
  assert.equal(dt.populateMapPath(pathObj2), true);
  assert.equal(pathObj2.ops.length, pathObj1.ops.length, 'cached group subpaths replay cleanly across frames');
  dt.breakWall({ x: 100, y: 100 }, 80, 12, 'explosion');
  assert.ok(dt.getBrokenCount() >= 1, 'breakWall destroys nearby tiles via spatial lookup');
  const rayWalls = dt.queryWallsRay({ x: 2200, y: 1700 }, { x: 2600, y: 1900 });
  assert.ok(rayWalls.length >= 1, 'queryWallsRay fetches tiles intersecting ray envelope');

  // 2) Real simulation.js radial glow sprite cache & batched drawCircle viewport culling
  let beginPathCount = 0;
  let drawImageCount = 0;
  const simCtx = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    beginPath() { beginPathCount++; },
    moveTo() {},
    lineTo() {},
    closePath() {},
    arc() {},
    fill() {},
    stroke() {},
    drawImage() { drawImageCount++; },
    createRadialGradient() { return { addColorStop() {} }; },
  };
  const simSandbox = vm.createContext({
    console,
    Math,
    Map,
    Set,
    Number,
    Array,
    Object,
    String,
    canvas: { width: 1280, height: 720, width2: 640, height2: 360 },
    ctx: simCtx,
    m: { pos: { x: 0, y: 0 } },
    map: [],
    body: [],
    cons: [],
    consBB: [],
    document: sandbox.document,
    window: {},
    localStorage: sandbox.localStorage,
    Path2D: MockPath2D,
    destructibleTerrain: dt,
  });
  vm.runInContext(simJs + '\nthis.__sim = simulation;', simSandbox);
  const realSim = simSandbox.__sim;
  assert.equal(typeof realSim.fx.drawGlow, 'function');
  assert.equal(typeof realSim.getViewBounds, 'function');
  realSim.cycle = 200;
  const vp = realSim.getViewBounds(200);
  assert.ok(Number.isFinite(vp.minX) && Number.isFinite(vp.maxX));
  assert.equal(realSim.fx.drawGlow(simCtx, 10, 10, 48, 239, 68, 68, 0.8), true);
  assert.equal(realSim.fx.drawGlow(simCtx, 20, 20, 32, 239, 68, 68, 0.5), true);
  assert.equal(drawImageCount, 2, 'drawGlow blits cached offscreen glow sprite via drawImage');
  assert.equal(realSim.fx._glowCache.size, 1, 'repeated glows with same RGB share one cached offscreen sprite');

  beginPathCount = 0;
  realSim.drawList.length = 0;
  for (let i = 0; i < 6; i++) {
    realSim.drawList.push({ x: i * 10, y: 0, radius: 18, color: '#38bdf8', time: 6 });
  }
  // Off-screen circle should be culled without breaking batch
  realSim.drawList.push({ x: 9000, y: 9000, radius: 18, color: '#38bdf8', time: 6 });
  realSim.drawCircle();
  assert.equal(beginPathCount, 1, 'same-color circles in drawList batch into a single beginPath call');

  // 3) Hybrid corpse fracture routes tiny excess shards to visual pool & avoids async setTimeout loops
  const mobJs = fs.readFileSync('js/mob.js', 'utf8');
  assert.ok(!/setTimeout\(shrink,\s*20\)/.test(mobJs), 'mob.js must not spawn recursive setTimeout Matter.Body.scale timers');
  assert.match(mobJs, /spawnCorpseChip/, 'mob.js routes tiny/excess corpse shards to immersion.spawnCorpseChip');

  assert.equal(typeof immersion.spawnCorpseChip, 'function');
  immersion.spawnCorpseChip(100, 100, 2, -2, 8, '#64748b', '#1e293b', 1);

  // 4) Multiplayer tightens VM fallback caps, omits shadowBlur recording, batches peer circles & caches map Set
  const mpJs = fs.readFileSync('js/multiplayer.js', 'utf8');
  assert.match(mpJs, /c\.ops\.length\s*>=\s*180/, 'VM ops per phase capped at 180');
  assert.match(mpJs, /size\s*\+\s*g\.s\.length\s*>\s*14000/, 'VM packet budget capped at 14000 bytes');
  assert.ok(!/prop\('shadowBlur',\s*'l'/.test(mpJs), 'VM recorder skips expensive shadowBlur serialization');
  assert.match(mpJs, /function emitFx\(kind,\s*opts\)/, 'multiplayer exposes compact native FX emitter');
  assert.match(mpJs, /function getMapBodySet\(\)/, 'scanMapMovers uses O(1) Set lookup instead of map.indexOf');
  assert.match(mpJs, /destructibleTerrain\.queryWallsRay/, 'paused-peer raycast queries spatial terrain index');

  // 5) Title page stays isolated from destructibleTerrain and guards empty body[0]
  const titleJs = fs.readFileSync('js/title.js', 'utf8');
  assert.match(titleJs, /if \(!m\.isHolding && body\[0\] && \(body\[0\]\.position\.x/, 'titlePage.step guards body[0] before reading position');
  sandbox.simulation.onTitlePage = true;
  const wallC = sandbox.Bodies.rectangle(100, 100, 48, 48, { isStatic: true });
  wallC.tileId = 't-title-guard';
  assert.equal(dt.damageTile(wallC, 50, { x: 100, y: 100 }, 10), false, 'destructibleTerrain must not damage walls while simulation.onTitlePage is true');
  sandbox.simulation.onTitlePage = false;
});

test('zero-visual-loss optimizations: viewport draw culling, distant mob AI throttling, and multiplayer sync slicing + catch-up cap', () => {
  const env = createGameSandbox();
  const { sandbox, simulation, m, b, mobs, mobsList, bulletsList, powerUpList, makeMockMob } = env;

  // Provide realistic viewport bounds around player (0, 0)
  simulation.getViewBounds = (pad = 0) => ({
    minX: m.pos.x - 640 - pad,
    maxX: m.pos.x + 640 + pad,
    minY: m.pos.y - 360 - pad,
    maxY: m.pos.y + 360 + pad,
  });

  // Track canvas draw calls
  let moveToCalls = 0;
  let arcCalls = 0;
  let fillCalls = 0;
  const origMoveTo = sandbox.ctx.moveTo;
  const origArc = sandbox.ctx.arc;
  const origFill = sandbox.ctx.fill;
  sandbox.ctx.moveTo = function (...a) { moveToCalls++; return origMoveTo.apply(this, a); };
  sandbox.ctx.arc = function (...a) { arcCalls++; return origArc.apply(this, a); };
  sandbox.ctx.fill = function (...a) { fillCalls++; return origFill.apply(this, a); };

  try {
    // 1) Off-screen mobs are skipped in drawDefault while on-screen & boss mobs draw normally
    const nearMob = makeMockMob(120, 0, 22);
    nearMob.bounds = { min: { x: 98, y: -22 }, max: { x: 142, y: 22 } };
    const farMob = makeMockMob(5000, 0, 22);
    farMob.bounds = { min: { x: 4978, y: -22 }, max: { x: 5022, y: 22 } };

    mobsList.length = 0;
    mobsList.push(farMob);
    moveToCalls = 0;
    mobs.drawDefault();
    assert.equal(moveToCalls, 0, 'off-screen mob skips drawDefault stroke/fill');

    mobsList.push(nearMob);
    moveToCalls = 0;
    mobs.drawDefault();
    assert.ok(moveToCalls >= 1, 'on-screen mob draws normally');

    // 2) Off-screen local bullets skip drawing in b.bulletDraw while on-screen bullets draw
    const farBullet = sandbox.Bodies.circle(5000, 0, 6);
    bulletsList.length = 0;
    bulletsList.push(farBullet);
    moveToCalls = 0;
    b.bulletDraw();
    assert.equal(moveToCalls, 0, 'off-screen bullet skips bulletDraw path vertices');

    const nearBullet = sandbox.Bodies.circle(80, 0, 6);
    bulletsList.push(nearBullet);
    moveToCalls = 0;
    b.bulletDraw();
    assert.ok(moveToCalls >= 1, 'on-screen bullet renders in bulletDraw');

    // 3) Off-screen power-ups still increment cycle++ so grow-in never stalls, while skipping ctx.arc/fill
    powerUpList.length = 0;
    powerUpList.push({
      position: { x: 5000, y: 0 },
      cycle: 4,
      size: 20,
      color: '#38bdf8',
      isDuplicated: false,
    });
    arcCalls = 0;
    fillCalls = 0;
    sandbox.powerUps.drawCircle();
    assert.equal(powerUpList[0].cycle, 5, 'off-screen power-up continues advancing grow-in cycle');
    assert.equal(arcCalls, 0, 'off-screen power-up skips ctx.arc');
    assert.equal(fillCalls, 0, 'off-screen power-up skips ctx.fill');

    powerUpList.push({
      position: { x: 100, y: 0 },
      cycle: 10,
      size: 20,
      color: '#38bdf8',
      isDuplicated: false,
    });
    sandbox.powerUps.drawCircle();
    assert.equal(arcCalls, 1, 'on-screen power-up draws arc while off-screen power-up is culled');
  } finally {
    sandbox.ctx.moveTo = origMoveTo;
    sandbox.ctx.arc = origArc;
    sandbox.ctx.fill = origFill;
  }

  // 4) Distant off-screen enemies (>2500px from all players) run AI on 1/6 cadence and wake instantly when near
  mobsList.length = 0;
  let farDoCalls = 0;
  let nearDoCalls = 0;
  let bossDoCalls = 0;
  const farEnemy = makeMockMob(3400, 0, 22);
  farEnemy.id = 1;
  farEnemy.do = () => { farDoCalls++; };
  const nearEnemy = makeMockMob(400, 0, 22);
  nearEnemy.id = 2;
  nearEnemy.do = () => { nearDoCalls++; };
  const farBoss = makeMockMob(3600, 0, 48);
  farBoss.id = 3;
  farBoss.isBoss = true;
  farBoss.do = () => { bossDoCalls++; };

  mobsList.push(farEnemy, nearEnemy, farBoss);
  simulation.cycle = 0;
  for (let i = 0; i < 12; i++) {
    simulation.cycle++;
    mobs.loop();
  }
  assert.equal(nearDoCalls, 12, 'nearby enemy runs AI every tick');
  assert.equal(bossDoCalls, 12, 'boss always runs AI every tick regardless of distance');
  assert.equal(farDoCalls, 2, 'distant normal enemy >2500px throttles AI to 1/6 ticks (2 of 12)');

  // Moving distant enemy inside 2500px immediately restores 100% full-rate AI
  farDoCalls = 0;
  farEnemy.position.x = 1200;
  for (let i = 0; i < 6; i++) {
    simulation.cycle++;
    mobs.loop();
  }
  assert.equal(farDoCalls, 6, 'enemy wakes immediately to full AI rate when entering 2500px zone');

  // 5) Multiplayer sync & frame pacing invariants
  const mpJs = fs.readFileSync('js/multiplayer.js', 'utf8');
  assert.match(mpJs, /while\s*\(accumulator\s*\+\s*0\.001\s*>=\s*FIXED_STEP_MS\s*&&\s*steps\s*<\s*3/, 'fixed-rate loop caps catch-up at 3 steps per frame');
  assert.match(mpJs, /mp\.impDiffPass/, 'puppets use single impDiffPass per cycle instead of per-phase scans');
  assert.match(mpJs, /CORE\.filterPeerStateSlice\(/, 'sendState applies 2500px per-peer spatial packet slicing');
  assert.match(mpJs, /theyHear\s*<\s*1200[\s\S]*p\.forceEv\s*=\s*false/, 'watchLinks clears forceEv once packet health recovers');
});

test('tactical modded weapon energy & ammo rebalance gates spam while preserving class synergies', () => {
  const env = createGameSandbox();
  const { NM, b, m, tech, input, mobsList, makeMockMob, stepFrame } = env;
  NM.selectPack('more_player_content', true, true);
  NM.select('cursed_technique', true, true);
  NM.select('class_skins', true, true);
  NM.applySelection();

  // 1) Boogie Woogie: swap costs 0.18, miss refunds 0.08, insufficient energy blocks swap
  NM.giveGun('boogie woogie');
  const bw = b.guns.find((g) => g.name === 'boogie woogie');
  b.activeGun = b.guns.indexOf(bw);
  m.pos.x = 0; m.pos.y = 0;
  mobsList.length = 0;
  m.energy = 0.05;
  const target = makeMockMob(220, 0, 22);
  mobsList.push(target);
  env.simulation.mouseInGame = { x: 220, y: 0 };
  bw.fire();
  assert.equal(m.pos.x, 0, 'Boogie Woogie refuses swap below 0.18 energy');
  assert.equal(target.position.x, 220);

  m.energy = 1.0;
  m.fireCDcycle = 0;
  bw.fire();
  assert.ok(Math.abs(m.energy - 0.82) < 1e-6, `Boogie Woogie swap spends 0.18 energy (left=${m.energy})`);
  assert.ok(Math.abs(m.pos.x - 220) < 2);

  // Miss swap (empty space far away) refunds 0.08 -> net 0.10
  mobsList.length = 0;
  m.energy = 1.0;
  m.fireCDcycle = 0;
  env.simulation.mouseInGame = { x: 2500, y: 0 };
  bw.fire();
  assert.ok(Math.abs(m.energy - 0.90) < 1e-6, `Boogie Woogie miss refunds 0.08 energy (left=${m.energy})`);
  bw.onClear();

  // 2) Straw Doll: primary nails cost 0.045, Hairpin altFire costs 0.12+, blocks low energy
  NM.giveGun('straw doll');
  const sd = b.guns.find((g) => g.name === 'straw doll');
  b.activeGun = b.guns.indexOf(sd);
  m.energy = 0.02;
  m.fireCDcycle = 0;
  sd.fire();
  assert.equal(sd._s.nails.length, 0, 'Straw Doll refuses nail fire below 0.045 energy');
  m.energy = 1.0;
  m.fireCDcycle = 0;
  sd.fire();
  assert.ok(sd._s.nails.length > 0 && Math.abs(m.energy - 0.955) < 1e-6, 'Straw Doll primary spends 0.045 energy');
  m.energy = 0.05;
  b.altFireCD = 0;
  sd.altFire(true);
  assert.equal(sd._s.effigies.length, 0, 'Straw Doll altFire refuses below 0.12 energy');
  m.energy = 1.0;
  b.altFireCD = 0;
  sd.altFire(true);
  assert.equal(sd._s.effigies.length, 1);
  assert.ok(Math.abs(m.energy - 0.88) < 1e-6, `Straw Doll Hairpin spends 0.12 base energy (left=${m.energy})`);
  sd.onClear();

  // 3) Divergent Fist & Piercing Blood energy gates
  NM.giveGun('divergent fist');
  const df = b.guns.find((g) => g.name === 'divergent fist');
  b.activeGun = b.guns.indexOf(df);
  m.energy = 0.02;
  df.fire();
  assert.equal(df._s.swings.length, 0, 'Divergent Fist refuses below 0.04 energy');
  m.energy = 1.0;
  df.fire();
  assert.ok(df._s.swings.length === 1 && Math.abs(m.energy - 0.96) < 1e-6);
  df.onClear();

  NM.giveGun('piercing blood');
  const pb = b.guns.find((g) => g.name === 'piercing blood');
  b.activeGun = b.guns.indexOf(pb);
  m.energy = 1.0;
  b.altFireCD = 0;
  pb.altFire(true);
  assert.ok(Math.abs(m.energy - 0.88) < 1e-6, `Flowing Red Scale spends 0.12 energy (left=${m.energy})`);
  pb.onClear();

  // 4) Heavy Infinite Tech weapons (Portal Gun, Black Hole Launcher, Turret Deployer, Chain Lightning)
  NM.giveGun('portal gun');
  const pg = b.guns.find((g) => g.name === 'portal gun');
  b.activeGun = b.guns.indexOf(pg);
  m.energy = 0.02;
  pg.fire();
  assert.equal(m.energy, 0.02, 'Portal Gun refuses below 0.04 energy');
  m.energy = 1.0;
  m.fireCDcycle = 0;
  pg.fire();
  assert.ok(Math.abs(m.energy - 0.96) < 1e-6, `Portal Gun primary spends 0.04 energy (left=${m.energy})`);
  pg.onClear();

  NM.giveGun('black hole launcher');
  const bhl = b.guns.find((g) => g.name === 'black hole launcher');
  b.activeGun = b.guns.indexOf(bhl);
  m.energy = 1.0;
  m.fireCDcycle = 0;
  bhl.fire();
  assert.ok(Math.abs(m.energy - 0.76) < 1e-6, `Black Hole Launcher primary spends 0.24 energy (left=${m.energy})`);
  bhl.onClear();

  NM.giveGun('turret deployer');
  const td = b.guns.find((g) => g.name === 'turret deployer');
  b.activeGun = b.guns.indexOf(td);
  m.energy = 1.0;
  m.fireCDcycle = 0;
  td.fire();
  assert.ok(Math.abs(m.energy - 0.86) < 1e-6, `Turret Deployer spends 0.14 energy (left=${m.energy})`);
  td.onClear();

  // 5) Finite-ammo re-tiering spot check
  assert.equal(b.guns.find((g) => g.name === 'sniper')?.ammoPack, 6);
  assert.equal(b.guns.find((g) => g.name === 'scythe')?.ammoPack, 8);
  assert.equal(b.guns.find((g) => g.name === 'rail arc')?.ammoPack, 12);
  assert.equal(b.guns.find((g) => g.name === 'needler')?.ammoPack, 28);

  // 6) Class synergies: Gojo Six Eyes (0.6x energy cost) & Hakari Jackpot Unlimited Energy bypass
  m.classSystem.selectClass('gojo');
  const hasSixEyes = !!m.classSystem.GOJO_CONFIG?.sixEyes;
  assert.equal(hasSixEyes, true);
  b.activeGun = b.guns.indexOf(bhl);
  m.energy = 1.0;
  m.fireCDcycle = 0;
  bhl.fire();
  assert.ok(Math.abs(m.energy - (1.0 - 0.24 * m.classSystem.GOJO_CONFIG.sixEyes.energyCostMult)) < 1e-6,
    `Gojo Six Eyes scales modded weapon cost cleanly (left=${m.energy})`);
  bhl.onClear();

  m.classSystem.selectClass('hakari');
  const hkState = m.classSystem.getClassState('hakari');
  hkState.jackpotT = 600;
  assert.equal(m.classSystem.isUnlimitedEnergyActive(), true);
  b.activeGun = b.guns.indexOf(sd);
  m.energy = 0.01;
  m.fireCDcycle = 0;
  sd.fire();
  assert.ok(sd._s.nails.length > 0, 'Hakari Jackpot unlimited energy bypasses Straw Doll energy gate');
  sd.onClear();
  m.classSystem.selectClass(null);
});

test('Disabled mods hide modded weapons, fields, and techs (even in Experiment Mode), and multiplayer techs never unlock in singleplayer', () => {
  const env = createGameSandbox();
  const { NM, sandbox, m, b, tech, peers, stepFrame } = env;

  // Ensure all mods and classes are OFF
  for (const mod of NM.mods) mod.sel = false;
  NM.applySelection();
  m.classSystem.selectClass(null);

  const moddedGuns = b.guns.slice(12).filter(Boolean);
  const moddedFields = m.fieldUpgrades.slice(12).filter(Boolean);
  const modTechs = tech.tech.filter((t) => t && t.isNativeModTech);
  assert.ok(moddedGuns.length >= 64, `expected all modded weapons 12..76 (got ${moddedGuns.length})`);
  assert.equal(moddedFields.length, 14, 'expected all 14 modded fields 12..25');
  assert.equal(modTechs.length, 209, 'expected all 209 modded techs');

  // 1) Both outside AND inside Experiment Mode, off-mod weapons, fields, and techs stay completely disabled/hidden
  for (const [expSel, expRun] of [[false, false], [true, false], [false, true], [true, true]]) {
    sandbox.build.isExperimentSelection = expSel;
    sandbox.build.isExperimentRun = expRun;
    for (const gun of moddedGuns) {
      assert.equal(gun.isEnabled(), false, `Off-mod weapon "${gun.name}" must stay disabled (expSel=${expSel}, expRun=${expRun})`);
    }
    for (const field of moddedFields) {
      assert.equal(field.isEnabled(), false, `Off-mod field "${field.name}" must stay disabled (expSel=${expSel}, expRun=${expRun})`);
    }
    for (const t of modTechs) {
      assert.equal(typeof t.isModEnabled === 'function' ? t.isModEnabled() : true, false, `Off-mod tech "${t.name}" must report isModEnabled()=false`);
      assert.equal(t.allowed(), false, `Off-mod tech "${t.name}" must not be allowed when mod is off`);
    }
  }
  sandbox.build.isExperimentSelection = false;
  sandbox.build.isExperimentRun = false;

  // 2) Enabling specific mods exposes ONLY those weapons, fields, and techs in Experiment Mode
  NM.select('sword', true, true);
  NM.select('tachyon', true, true);
  NM.select('straw_doll', true, true);
  NM.select('techpack', true, true);
  NM.select('class_skins', true, true);
  NM.byId.class_skins.cfg.cls_tank = false; // Disable Tank specifically while Gojo stays ON
  NM.applySelection();

  sandbox.build.isExperimentSelection = true;
  assert.equal(b.guns.find((g) => g.name === 'sword').isEnabled(), true);
  assert.equal(b.guns.find((g) => g.name === 'straw doll').isEnabled(), true);
  assert.equal(b.guns.find((g) => g.name === 'scythe').isEnabled(), false);
  assert.equal(m.fieldUpgrades[12].isEnabled(), true, 'Tachyonic Field enabled when tachyon mod is ON');
  assert.equal(m.fieldUpgrades[13].isEnabled(), false, 'Singularity Field hidden when singularity mod is OFF');
  assert.equal(m.fieldUpgrades[19].isEnabled(), true, 'Gojo Infinity enabled when class_skins + cls_gojo are ON');
  assert.equal(m.fieldUpgrades[23].isEnabled(), false, 'Tank Transform hidden when cls_tank is OFF');
  assert.equal(b.guns.find((g) => g.name === 'reversal red').isEnabled(), true);
  assert.equal(b.guns.find((g) => g.name === 'cannon').isEnabled(), false);

  b.giveGuns('sword');
  b.giveGuns('straw doll');
  b.giveGuns('scythe'); // force-equipped in inventory should still respect off-mod
  const greatsword = tech.tech.find((t) => t.name === 'greatsword' && t.requires === 'sword');
  const hairpin = tech.tech.find((t) => t.name === 'hairpin' && t.requires === 'straw doll');
  const twinCrescent = tech.tech.find((t) => t.name === 'twin crescent' && t.requires === 'scythe');
  const nanite = tech.tech.find((t) => t.name === 'nanite regeneration');
  const bunkerBuster = tech.tech.find((t) => t.name === 'bunker buster');
  const redMax = tech.tech.find((t) => t.name === 'maximum output: red');
  assert.equal(greatsword.isModEnabled(), true);
  assert.equal(greatsword.allowed(), true);
  assert.equal(hairpin.isModEnabled(), true);
  assert.equal(hairpin.allowed(), true);
  assert.equal(twinCrescent.isModEnabled(), false);
  assert.equal(twinCrescent.allowed(), false);
  assert.equal(nanite.isModEnabled(), true);
  assert.equal(bunkerBuster.isModEnabled(), false);
  assert.equal(redMax.isModEnabled(), true);
  sandbox.build.isExperimentSelection = false;

  // 3) Multiplayer techs (mp_tech) stay disabled and are never granted in singleplayer
  NM.select('mp_tech', true, true);
  NM.applySelection();
  const mpTechNames = ['shared shield', 'energy link', 'squad strength'];

  // Singleplayer (peers=[]): never enabled, never allowed, never eligible for random/orb pools
  peers.length = 0;
  sandbox.ngonMP.S.solo = false;
  sandbox.saveGame.isRewindable = () => false;
  for (const name of mpTechNames) {
    const t = tech.tech.find((x) => x.name === name);
    assert.equal(t.isModEnabled(), false, `Singleplayer must hide MP tech "${name}"`);
    assert.equal(t.allowed(), false, `Singleplayer must never allow MP tech "${name}"`);
  }
  const spPool = tech.tech.filter((t) => t && t.count < t.maxCount && !t.isJunk && !t.isLore && !t.isBadRandomOption && t.allowed());
  for (const name of mpTechNames) {
    assert.equal(spPool.some((t) => t.name === name), false, `Singleplayer tech pool must exclude "${name}"`);
  }
  assert.equal(spPool.some((t) => t.name === 'twin crescent'), false, 'Singleplayer/run tech pool must exclude disabled weapon techs');

  // Solo toggle in lobby (S.solo = true even if peers non-empty): still blocked
  peers.push({ id: 'p2', alive: true, dead: false, downed: false, cur: { x: 80, y: 0 } });
  sandbox.ngonMP.S.solo = true;
  for (const name of mpTechNames) {
    const t = tech.tech.find((x) => x.name === name);
    assert.equal(t.isModEnabled(), false, `Solo mode must hide MP tech "${name}"`);
    assert.equal(t.allowed(), false, `Solo mode must disallow MP tech "${name}"`);
  }
  stepFrame(2);
  assert.equal(tech.modSquadBonusMult, 1, 'Squad bonus stays neutral in solo/singleplayer');

  // Active multiplayer session (!S.solo && peers.length > 0) with mp_tech ON: enabled & allowed
  sandbox.ngonMP.S.solo = false;
  for (const name of mpTechNames) {
    const t = tech.tech.find((x) => x.name === name);
    assert.equal(t.isModEnabled(), true, `Multiplayer with mp_tech ON exposes "${name}"`);
    assert.equal(t.allowed(), true, `Multiplayer with mp_tech ON allows "${name}"`);
  }
  // Turning mp_tech OFF in multiplayer hides & disallows them again
  NM.select('mp_tech', false, true);
  NM.applySelection();
  for (const name of mpTechNames) {
    const t = tech.tech.find((x) => x.name === name);
    assert.equal(t.isModEnabled(), false);
    assert.equal(t.allowed(), false);
  }

  // 4) js/index.js populateGrid skips !isModEnabled() techs and updateExperimentText guards null DOM cards
  const indexJs = fs.readFileSync('js/index.js', 'utf8');
  assert.match(indexJs, /if\s*\(tech\.tech\[i\]\.isModEnabled\s*&&\s*!tech\.tech\[i\]\.isModEnabled\(\)\)\s*continue/);
  assert.match(indexJs, /const techID = document\.getElementById\("tech-" \+ i\)\s*\n\s*if \(!techID\) continue;/);
});

test('Goku class: 1.5x max & starting energy, Ki Ascension Super Saiyan -> Ultra Instinct transformations, max-energy tech frequency boost, 4 signature weapons, and mod gating', () => {
  const env = createGameSandbox();
  const { NM, sandbox, m, b, tech, input, mobsList, makeMockMob, stepFrame } = env;
  NM.select('class_skins', true, true);
  NM.applySelection();
  const cs = m.classSystem;

  // 1) Equip Goku: 1.5x maxEnergy & starting energy, 1.45x energy regen, +20% diff, Field 25 ("ki ascension")
  cs.selectClass('goku');
  assert.equal(cs.isGokuActive(), true);
  assert.equal(m.fieldMode, 25);
  assert.ok(Math.abs(cs.getMaxEnergyMult() - 1.5) < 1e-6);
  assert.ok(m.maxEnergy >= 1.5, 'Goku has >= 1.5x max energy');
  assert.ok(m.energy >= 1.5, 'Goku starts with 1.5x starting energy');
  assert.ok(Math.abs(cs.getEnergyRegenMult() - 1.45) < 1e-6);
  assert.ok(Math.abs(cs.getSpawnDifficultyMult() - 1.2) < 1e-6);
  assert.ok(Math.abs(cs.getEnemyDamageDifficultyMult() - 1.2) < 1e-6);

  // Max-energy techs get 3x frequency weighting for Goku
  const overchargeTech = tech.tech.find((t) => t && t.name === 'overcharge');
  assert.equal(cs.getGokuMaxEnergyTechFreqMult(overchargeTech), 3);

  // 2) Holding Field ascends from Base -> SSJ1 cleanly using starting energy, and CANNOT reach SSJ2 or MUI from start
  const gk = cs.getClassState('goku');
  assert.equal(gk.tier, 0);
  m.fieldUpgrades[25].effect();
  input.field = true;
  for (let i = 0; i < 80; i++) {
    m.hold();
    stepFrame(1);
  }
  assert.ok(gk.meter >= 0.2, 'Holding Field fills Ki Ascension meter to >= 0.20 (SSJ1)');
  assert.equal(gk.tier, 1, 'Goku ascends to SSJ1 from starting energy');
  assert.ok(m.energy > 0.2 && m.energy < 0.7, 'SSJ1 transformation consumes ~105 energy leaving partial bar');
  assert.ok(cs.getDamageDealtMult() >= 1.15, 'SSJ1 boosts damage output');
  assert.ok(cs.getSpeedMult() > 1.0, 'SSJ1 boosts movement speed');
  assert.ok(cs.getFireRateMult() < 1.0, 'SSJ1 speeds up fire rate');

  // Even after replenishing energy, starting maxEnergy (1.50) blocks SSJ2 and MUI
  for (let i = 0; i < 180; i++) {
    m.energy = m.maxEnergy;
    m.hold();
    stepFrame(1);
  }
  assert.equal(gk.tier, 1, 'Cannot reach SSJ2 or MUI at starting 1.50 maxEnergy');

  // Raise maxEnergy via upgrades (2x overcharge + healMaxEnergyBonus -> >= 4.50) and invest energy/time to reach MUI
  overchargeTech.effect();
  overchargeTech.effect();
  tech.healMaxEnergyBonus = (tech.healMaxEnergyBonus || 0) + 0.5;
  m.setMaxEnergy(false);
  assert.ok(m.maxEnergy >= 4.5, 'Max-energy upgrades unlock MUI threshold (>= 4.50)');
  m.energy = m.maxEnergy;
  for (let i = 0; i < 720; i++) {
    m.energy = m.maxEnergy;
    m.hold();
    stepFrame(1);
  }
  assert.equal(gk.tier, 5, 'Holding through SSJ2 -> SSJ3 -> SSJ Blue -> MUI with sufficient maxEnergy reaches MUI (tier 5)');
  assert.ok(cs.getDamageDealtMult() >= 1.7, 'MUI applies top tier damage multiplier');

  // Ultra Instinct dodge hook fires deterministically when RNG rolls below 0.45
  input.field = false;
  m.hold();
  const origRandom = Math.random;
  Math.random = () => 0.1;
  try {
    const blocked = cs.onBeforeTakeDamage(0.2, true, null);
    assert.equal(blocked, false, 'Ultra Instinct auto-dodges incoming damage');
    assert.ok(gk.uiDodgeCd > 0, 'Ultra Instinct dodge enters brief cooldown');
  } finally {
    Math.random = origRandom;
  }

  // Crouch + Field powers down cleanly to Base
  input.down = true;
  input.field = true;
  m.hold();
  assert.equal(gk.tier, 0, 'Crouch + Field powers down to Base');
  assert.equal(gk.meter, 0);
  input.down = false;
  input.field = false;

  // 3) Unlock all 4 Goku exclusive weapons & verify primary + alt fires against live mobs
  for (const wName of ['ki blast', 'kamehameha', 'instant transmission', 'spirit bomb']) {
    assert.equal(b.giveGuns('random'), true);
    assert.equal(b.guns.find((g) => g.name === wName).have, true);
  }
  assert.equal(b.giveGuns('random'), false, 'No standard weapons offered after unlocking all 4 Goku moves');

  const foe = makeMockMob(220, 0, 22);
  foe.health = 80;
  foe.maxHealth = 80;
  mobsList.push(foe);
  m.energy = m.maxEnergy;
  sandbox.simulation.mouseInGame = { x: 220, y: 0 };
  m.angle = 0;

  // Ki Blast primary & Right-click Homing Ki Volley
  const kiGun = b.guns.find((g) => g.name === 'ki blast');
  input.fire = true;
  kiGun.do();
  assert.ok(kiGun._s.bolts.length >= 1, 'Ki Blast spawns projectile');
  input.fire = false;
  kiGun.altFire(true);
  assert.ok(kiGun._s.bolts.length >= 6, 'Ki Volley alt-fire spawns 5 homing orbs');
  stepFrame(12);
  assert.ok(foe.health < 80, 'Ki Blasts damage target mob');

  // Instant Transmission blink + Empowered buff + Ki Decoy alt-fire
  const itGun = b.guns.find((g) => g.name === 'instant transmission');
  gk.itCd = 0;
  gk.itDecoyCd = 0;
  const foe2 = makeMockMob(360, 0, 24);
  foe2.health = 90;
  foe2.maxHealth = 90;
  mobsList.push(foe2);
  sandbox.simulation.mouseInGame = { x: 350, y: 0 };
  input.fire = true;
  itGun.do();
  assert.ok(gk.empoweredT > 0, 'Instant Transmission grants empowered next-hit window');
  assert.ok(foe2.health < 90, 'Instant Transmission arrival shockwave damages nearby mobs');
  input.fire = false;
  b.altFireCD = 0;
  itGun.altFire(true);
  assert.equal(itGun._s.decoys.length, 1, 'Instant Transmission alt-fire drops Ki Decoy');

  // Kamehameha charge/release & Warp Kamehameha alt-fire
  const kameGun = b.guns.find((g) => g.name === 'kamehameha');
  gk.kameCd = 0;
  gk.kameWarpCd = 0;
  b.altFireCD = 0;
  kameGun.altFire(true);
  assert.ok(kameGun._s.beams.length >= 1, 'Warp Kamehameha fires compressed beam');

  // Spirit Bomb charge/release & Super Spirit Bomb hurl alt-fire
  const sbGun = b.guns.find((g) => g.name === 'spirit bomb');
  gk.spiritCd = 0;
  gk.spiritHurlCd = 0;
  b.altFireCD = 0;
  m.energy = m.maxEnergy;
  sbGun.altFire(true);
  assert.equal(sbGun._s.orbs.length, 1, 'Super Spirit Bomb alt-fire launches genki sphere');

  // 4) Mod gating: disabling cls_goku hides field, all 4 weapons, and all 12 techs (even in Experiment Mode)
  NM.byId.class_skins.cfg.cls_goku = false;
  NM.applySelection();
  sandbox.build.isExperimentSelection = true;
  assert.equal(m.fieldUpgrades[25].isEnabled(), false, 'Ki Ascension hidden when cls_goku is OFF');
  for (const wName of ['ki blast', 'kamehameha', 'instant transmission', 'spirit bomb']) {
    assert.equal(b.guns.find((g) => g.name === wName).isEnabled(), false, `${wName} hidden when cls_goku is OFF`);
  }
  const kaiokenTech = tech.tech.find((t) => t && t.name === 'kaioken beam');
  assert.equal(kaiokenTech.isModEnabled(), false, 'Goku tech hidden when cls_goku is OFF');
  assert.equal(kaiokenTech.allowed(), false, 'Goku tech disallowed when cls_goku is OFF');
  sandbox.build.isExperimentSelection = false;
});
