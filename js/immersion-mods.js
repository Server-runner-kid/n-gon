/* ==========================================================================
   n-gon Immersion, Visual Effects & Physics Mods (window.ngonImmersion)
   Self-contained optional mods registered through window.ngonMods (NMM).
   All caps, lifetimes, fade times, lighting, dust, fall impact, and tuned
   recoil/knockback constants live in IMMERSION_CONFIG below.
   ========================================================================== */
(function (root) {
  "use strict";

  const TAU = Math.PI * 2;

  /* ========================================================================
     TUNABLE CONSTANTS (caps, lifetimes, fade times, recoil, lighting, dust)
     ======================================================================== */
  const IMMERSION_CONFIG = {
    CAPS: {
      DECALS: 72,          // max bullet holes + scorch marks (oldest removed first)
      BLOOD_SPLATS: 64,    // max persistent blood/goo splatters
      CASINGS: 48,         // max ejected shell casings
      DEATH_CHUNKS: 72,    // max mob death shatter chunks
      DYNAMIC_LIGHTS: 20,  // max active muzzle/explosion glow blooms
      AMBIENT_DUST: 48,    // max ambient wind dust motes
      FALL_DUST: 36,       // max fall-impact dust puffs
      CORPSES: 14,         // max physical mob corpse shards
      PINGS: 10,           // max active ping / map markers
    },
    LIFETIMES: {
      DECAL_BULLET_MS: 16000,
      DECAL_SCORCH_MS: 20000,
      BLOOD_MS: 16000,
      CASING_MS: 7500,
      DEATH_CHUNK_MS: 3200,
      LIGHT_MUZZLE_MS: 95,
      LIGHT_EXPLOSION_MS: 250,
      FALL_DUST_MS: 680,
      CORPSE_MS: 7500,
      PING_MS: 7500,
    },
    FADE_TIMES: {
      DECAL_FADE_MS: 3200,
      BLOOD_FADE_MS: 3500,
      CASING_FADE_MS: 1600,
      DEATH_CHUNK_FADE_MS: 1100,
      CORPSE_FADE_MS: 1800,
      PING_FADE_MS: 1400,
    },
    LIGHTING: {
      MUZZLE_RADIUS_BASE: 105,
      MUZZLE_RADIUS_PER_DMG: 20,
      MUZZLE_RADIUS_PER_SIZE: 28,
      MUZZLE_MAX_RADIUS: 290,
      MUZZLE_ALPHA: 0.25,
      EXPLOSION_RADIUS_SCALE: 1.75,
      EXPLOSION_MAX_RADIUS: 520,
      EXPLOSION_ALPHA: 0.36,
    },
    DUST: {
      AMBIENT_COUNT: 52,
      VIEW_SPAN_X: 1650,
      VIEW_SPAN_Y: 1100,
      WIND_BASE_X: 0.24,
      WIND_GUST_AMP: 0.18,
      WIND_FREQ: 0.0011,
      PLAYER_WAKE_RADIUS: 115,
      PLAYER_WAKE_FORCE: 0.16,
      EXPLOSION_GUST_RADIUS_MULT: 2.4,
      EXPLOSION_GUST_FORCE: 3.8,
    },
    FALL_IMPACT: {
      MIN_VY: 11.5,
      MAX_VY: 34,
      DUST_MIN_COUNT: 5,
      DUST_MAX_COUNT: 15,
      SHAKE_SCALE: 0.24,
      SHAKE_MIN_FRAMES: 5,
      SHAKE_MAX_FRAMES: 11,
    },
    RECOIL: {
      // Tuned once for crisp feel without disrupting movement or aiming
      GROUND_SCALE: 0.46,
      AIR_SCALE: 0.32,
      BASE_KICK: 0.22,
      DMG_FACTOR: 0.28,
      SIZE_FACTOR: 0.15,
      MAX_KICK_PER_SHOT: 2.75,
      VERTICAL_DAMP: 0.40,
      KNOCKBACK_TO_MOB_SCALE: 0.35,
      MAX_MOB_KNOCK: 7.5,
    },
  };

  /* ---------------------------------------------------------------- helpers */
  function isModOn(id) {
    const NM = root.ngonMods;
    const mod = NM && NM.byId && NM.byId[id];
    return !!(mod && mod.on);
  }

  function isHostOrSolo() {
    const mp = root.ngonMP;
    if (!mp || !mp.S || !mp.S.inGame || mp.S.solo) return true;
    return !!mp.S.isHost;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function nowMs() {
    return typeof performance !== "undefined" ? performance.now() : Date.now();
  }

  function isTileBroken(tileId) {
    if (!tileId || typeof destructibleTerrain === "undefined") return false;
    return typeof destructibleTerrain.isTileBroken === "function"
      ? destructibleTerrain.isTileBroken(tileId)
      : false;
  }

  function bodyExistsInMap(bd) {
    if (!bd) return false;
    if (bd.tileId && isTileBroken(bd.tileId)) return false;
    return true;
  }

  function hasWallAt(x, y) {
    if (typeof destructibleTerrain !== "undefined" && typeof destructibleTerrain.hasWallAtPoint === "function") {
      return destructibleTerrain.hasWallAtPoint(x, y);
    }
    if (typeof map !== "undefined" && typeof Matter !== "undefined" && Matter.Query && typeof Matter.Query.point === "function") {
      _tmpPt.x = x;
      _tmpPt.y = y;
      return Matter.Query.point(map, _tmpPt).length > 0;
    }
    return false;
  }

  function queryWallAt(x, y) {
    if (typeof destructibleTerrain !== "undefined" && typeof destructibleTerrain.queryWallsInAABB === "function" && typeof Matter !== "undefined" && Matter.Query) {
      const cands = destructibleTerrain.queryWallsInAABB(x - 4, y - 4, x + 4, y + 4, false);
      if (!cands.length) return null;
      _tmpPt.x = x;
      _tmpPt.y = y;
      const hits = Matter.Query.point(cands, _tmpPt);
      return hits && hits.length ? hits[0] : null;
    }
    if (typeof map !== "undefined" && typeof Matter !== "undefined" && Matter.Query && typeof Matter.Query.point === "function") {
      _tmpPt.x = x;
      _tmpPt.y = y;
      const hits = Matter.Query.point(map, _tmpPt);
      return hits && hits.length ? hits[0] : null;
    }
    return null;
  }

  function parseColorRgb(col, fallbackR, fallbackG, fallbackB) {
    if (typeof col !== "string" || !col) return [fallbackR, fallbackG, fallbackB];
    const s = col.trim();
    if (s[0] === "#") {
      if (s.length === 4) {
        return [
          parseInt(s[1] + s[1], 16) || fallbackR,
          parseInt(s[2] + s[2], 16) || fallbackG,
          parseInt(s[3] + s[3], 16) || fallbackB,
        ];
      }
      if (s.length >= 7) {
        return [
          parseInt(s.slice(1, 3), 16) || fallbackR,
          parseInt(s.slice(3, 5), 16) || fallbackG,
          parseInt(s.slice(5, 7), 16) || fallbackB,
        ];
      }
    }
    const m = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);
    if (m) {
      return [
        clamp(Math.round(Number(m[1]) || 0), 0, 255),
        clamp(Math.round(Number(m[2]) || 0), 0, 255),
        clamp(Math.round(Number(m[3]) || 0), 0, 255),
      ];
    }
    const hm = /hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%/i.exec(s);
    if (hm) {
      const h = (((Number(hm[1]) || 0) % 360) + 360) % 360 / 360;
      const sat = clamp((Number(hm[2]) || 0) / 100, 0, 1);
      const lig = clamp((Number(hm[3]) || 0) / 100, 0, 1);
      if (sat === 0) {
        const g = Math.round(lig * 255);
        return [g, g, g];
      }
      const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
      const p = 2 * lig - q;
      const hue2rgb = (t) => {
        let tt = t;
        if (tt < 0) tt += 1;
        if (tt > 1) tt -= 1;
        if (tt < 1 / 6) return p + (q - p) * 6 * tt;
        if (tt < 1 / 2) return q;
        if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
        return p;
      };
      return [
        Math.round(hue2rgb(h + 1 / 3) * 255),
        Math.round(hue2rgb(h) * 255),
        Math.round(hue2rgb(h - 1 / 3) * 255),
      ];
    }
    return [fallbackR, fallbackG, fallbackB];
  }

  // Ring-buffer object pool: pre-allocates slots once, overwrites oldest first, zero loop allocations.
  function createPool(capacity, makeSlot) {
    const items = new Array(capacity);
    for (let i = 0; i < capacity; i++) items[i] = makeSlot();
    let head = 0;
    return {
      items,
      capacity,
      acquire() {
        const slot = items[head];
        head = (head + 1) % capacity;
        slot.active = true;
        return slot;
      },
      clear() {
        head = 0;
        for (let i = 0; i < capacity; i++) items[i].active = false;
      },
    };
  }

  function toBodyLocal(bd, wx, wy, out) {
    if (!bd || !bd.position) {
      out.lx = wx;
      out.ly = wy;
      return;
    }
    const dx = wx - bd.position.x;
    const dy = wy - bd.position.y;
    const a = -(bd.angle || 0);
    const c = Math.cos(a);
    const s = Math.sin(a);
    out.lx = dx * c - dy * s;
    out.ly = dx * s + dy * c;
  }

  function toWorldFromBody(bd, lx, ly, out) {
    if (!bd || !bd.position) {
      out.x = lx;
      out.y = ly;
      return;
    }
    const a = bd.angle || 0;
    const c = Math.cos(a);
    const s = Math.sin(a);
    out.x = bd.position.x + lx * c - ly * s;
    out.y = bd.position.y + lx * s + ly * c;
  }

  const _tmpLocal = { lx: 0, ly: 0 };
  const _tmpWorld = { x: 0, y: 0 };
  const _tmpPt = { x: 0, y: 0 };

  /* ------------------------------------------------------------- pools */
  const decalPool = createPool(IMMERSION_CONFIG.CAPS.DECALS, () => ({
    active: false,
    kind: 0, // 0 = bullet hole, 1 = scorch mark
    x: 0,
    y: 0,
    lx: 0,
    ly: 0,
    angle: 0,
    radius: 4,
    bornAt: 0,
    lifeMs: 20000,
    fadeMs: 4000,
    bodyRef: null,
    tileId: null,
    baseAngle: 0,
  }));

  const bloodPool = createPool(IMMERSION_CONFIG.CAPS.BLOOD_SPLATS, () => ({
    active: false,
    x: 0,
    y: 0,
    lx: 0,
    ly: 0,
    rx: 8,
    ry: 4,
    angle: 0,
    color: "rgb(180,25,35)",
    alpha: 0.72,
    bornAt: 0,
    lifeMs: 22000,
    fadeMs: 4500,
    bodyRef: null,
    tileId: null,
    baseAngle: 0,
  }));

  const casingPool = createPool(IMMERSION_CONFIG.CAPS.CASINGS, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    spin: 0,
    w: 6,
    h: 2.5,
    kind: 0, // 0=brass_sm, 1=hull_red, 2=brass_lg, 3=ordnance, 4=cell_cyan
    settled: false,
    bornAt: 0,
    lifeMs: 10000,
    fadeMs: 2000,
  }));

  const chunkPool = createPool(IMMERSION_CONFIG.CAPS.DEATH_CHUNKS, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    spin: 0,
    size: 8,
    sides: 4,
    fill: "#888",
    stroke: "#222",
    settled: false,
    bornAt: 0,
    lifeMs: 4500,
    fadeMs: 1400,
  }));

  const lightPool = createPool(IMMERSION_CONFIG.CAPS.DYNAMIC_LIGHTS, () => ({
    active: false,
    x: 0,
    y: 0,
    radius: 140,
    r: 255,
    g: 195,
    b: 110,
    alpha: 0.25,
    bornAt: 0,
    lifeMs: 120,
  }));

  const ambientDustPool = createPool(IMMERSION_CONFIG.CAPS.AMBIENT_DUST, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    r: 1.5,
    alpha: 0.25,
    phase: 0,
  }));

  const fallDustPool = createPool(IMMERSION_CONFIG.CAPS.FALL_DUST, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    r: 3,
    bornAt: 0,
    lifeMs: 760,
  }));

  const pingPool = createPool(IMMERSION_CONFIG.CAPS.PINGS, () => ({
    active: false,
    x: 0,
    y: 0,
    bornAt: 0,
    lifeMs: IMMERSION_CONFIG.LIFETIMES.PING_MS,
    fadeMs: IMMERSION_CONFIG.FADE_TIMES.PING_FADE_MS,
    color: "#0284c7",
    isRemote: false,
  }));

  const corpseChipPool = createPool(48, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    spin: 0,
    size: 8,
    sides: 3,
    fill: "#8892a0",
    stroke: "#1e293b",
    settled: false,
    bornAt: 0,
    lifeMs: 4200,
    fadeMs: 1200,
  }));

  let dustSeeded = false;
  let mpSyncRegistered = false;

  /* --------------------------------------------------- weapon classifications */
  // 0 = brass_sm, 1 = hull_red, 2 = brass_lg, 3 = ordnance (strictly cartridge/ordnance firearms)
  const CASING_BY_GUN = {
    "nail gun": 0,
    "flank": 0,
    "shotgun": 1,
    "sniper": 2,
    "missiles": 3,
    "grenades": 3,
    "cannon": 3,
  };

  const ENERGY_GLOW_GUNS = new Set([
    "super balls",
    "foam",
    "portal gun",
    "rail arc",
    "prism",
    "chain lightning",
    "laser",
    "wave",
    "scattergun",
    "resonator",
  ]);

  const RECOIL_PROFILE_BY_GUN = {
    "nail gun": 0.45,
    "needler": 0.4,
    "nanite": 0.4,
    "flank": 0.95,
    "shotgun": 1.65,
    "scattergun": 1.55,
    "blast": 1.5,
    "sniper": 1.75,
    "rebar": 1.55,
    "resonator": 1.15,
    "magma": 1.25,
    "missiles": 1.35,
    "grenades": 1.3,
    "mine": 0.7,
    "black hole launcher": 1.85,
    "super balls": 0.85,
    "wave": 0.65,
    "foam": 0.55,
    "harpoon": 1.0,
    "laser": 0.35,
    "rail arc": 1.4,
    "prism": 0.75,
    "crossbow": 0.9,
    "chain lightning": 0.6,
    "flamethrower": 0.35,
    "portal gun": 0.45,
  };

  const NO_RECOIL_GUNS = new Set([
    "sword",
    "scythe",
    "spear",
    "glaive",
    "frost lance",
    "plasma whip",
    "ferrofluid",
    "vortex",
    "tether",
    "flail",
    "spores",
    "drones",
    "turret deployer",
    "blueprint gun",
    "summon gun",
    "magnet gun",
    "pachinko",
  ]);

  /* --------------------------------------------------- 1. Death Effects */
  function spawnDeathChunks(mb) {
    if (!isModOn("death_chunks") || !mb || !mb.position) return;
    if (mb.isMobBullet || mb.isBossShield || mb.isGhost) return;
    const now = nowMs();
    const rad = clamp(mb.radius || 20, 8, 95);
    const dmg = Number.isFinite(mb._lastHitDmg) ? clamp(mb._lastHitDmg, 0.2, 25) : 1;
    const count = clamp(Math.round(3 + rad * 0.14 + Math.sqrt(dmg) * 1.6), 4, 18);
    const baseSpeed = clamp(2.8 + Math.sqrt(dmg) * 2.1 + rad * 0.04, 3, 14);
    const fill = typeof mb.fill === "string" && mb.fill ? mb.fill : "#777";
    const stroke = typeof mb.stroke === "string" && mb.stroke ? mb.stroke : "#222";
    const verts = Array.isArray(mb.vertices) ? mb.vertices : null;
    const vLen = verts ? verts.length : 0;

    for (let i = 0; i < count; i++) {
      const c = chunkPool.acquire();
      const ang = (i / count) * TAU + (Math.random() - 0.5) * 0.6;
      const spd = baseSpeed * (0.45 + Math.random() * 0.75);
      let sx = mb.position.x + Math.cos(ang) * rad * 0.35;
      let sy = mb.position.y + Math.sin(ang) * rad * 0.35;
      if (vLen >= 3) {
        const vt = verts[i % vLen];
        sx = (mb.position.x + vt.x) * 0.5;
        sy = (mb.position.y + vt.y) * 0.5;
      }
      c.x = sx;
      c.y = sy;
      c.vx = Math.cos(ang) * spd + (mb.velocity ? mb.velocity.x * 0.45 : 0);
      c.vy = Math.sin(ang) * spd - 1.2 - Math.random() * 2.5 + (mb.velocity ? mb.velocity.y * 0.45 : 0);
      c.angle = Math.random() * TAU;
      c.spin = (Math.random() - 0.5) * 0.32;
      c.size = clamp(rad * (0.18 + Math.random() * 0.18), 3.5, 16);
      c.sides = vLen >= 3 && vLen <= 6 ? vLen : (3 + (i % 3));
      c.fill = fill;
      c.stroke = stroke;
      c.settled = false;
      c.bornAt = now;
      c.lifeMs = IMMERSION_CONFIG.LIFETIMES.DEATH_CHUNK_MS;
      c.fadeMs = IMMERSION_CONFIG.FADE_TIMES.DEATH_CHUNK_FADE_MS;
    }
  }

  function spawnCorpseChip(x, y, vx, vy, size, fill, stroke, spin = 0) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const c = corpseChipPool.acquire();
    c.x = x;
    c.y = y;
    c.vx = Number.isFinite(vx) ? vx : 0;
    c.vy = Number.isFinite(vy) ? vy : 0;
    c.angle = Math.random() * TAU;
    c.spin = Number.isFinite(spin) ? spin : (Math.random() - 0.5) * 0.2;
    c.size = clamp(Number(size) || 8, 4, 16);
    c.sides = 3 + ((Math.random() * 2) | 0);
    c.fill = fill || "#8892a0";
    c.stroke = stroke || "#1e293b";
    c.settled = false;
    c.bornAt = nowMs();
    c.lifeMs = 4200;
    c.fadeMs = 1200;
  }

  /* --------------------------------------------------- 2. Decals & Scorch */
  function addDecal(wx, wy, kind, radius, angle, mapBody) {
    if (!isModOn("bullet_decals")) return;
    if (!Number.isFinite(wx) || !Number.isFinite(wy)) return;
    let bodyRef = mapBody || queryWallAt(wx, wy);
    if (!bodyRef) bodyRef = findNearestMapBody(wx, wy, 12);
    if (!bodyRef) return;
    const d = decalPool.acquire();
    d.kind = kind;
    d.x = wx;
    d.y = wy;
    d.angle = angle;
    d.radius = radius;
    d.bornAt = nowMs();
    d.lifeMs = kind === 1 ? IMMERSION_CONFIG.LIFETIMES.DECAL_SCORCH_MS : IMMERSION_CONFIG.LIFETIMES.DECAL_BULLET_MS;
    d.fadeMs = IMMERSION_CONFIG.FADE_TIMES.DECAL_FADE_MS;
    d.bodyRef = bodyRef;
    d.tileId = bodyRef.tileId || null;
    d.baseAngle = bodyRef.angle || 0;
    toBodyLocal(bodyRef, wx, wy, _tmpLocal);
    d.lx = _tmpLocal.lx;
    d.ly = _tmpLocal.ly;
  }

  function findNearestMapBody(wx, wy, maxDist) {
    const list = (typeof destructibleTerrain !== "undefined" && typeof destructibleTerrain.queryWallsInAABB === "function")
      ? destructibleTerrain.queryWallsInAABB(wx - maxDist, wy - maxDist, wx + maxDist, wy + maxDist, false)
      : (typeof map !== "undefined" && Array.isArray(map) ? map : null);
    if (!list || !list.length) return null;
    const maxD2 = maxDist * maxDist;
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < list.length; i++) {
      const bd = list[i];
      if (!bd || !bd.bounds) continue;
      if (
        wx < bd.bounds.min.x - maxDist ||
        wx > bd.bounds.max.x + maxDist ||
        wy < bd.bounds.min.y - maxDist ||
        wy > bd.bounds.max.y + maxDist
      ) {
        continue;
      }
      const cx = clamp(wx, bd.bounds.min.x, bd.bounds.max.x);
      const cy = clamp(wy, bd.bounds.min.y, bd.bounds.max.y);
      const dx = wx - cx;
      const dy = wy - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 <= maxD2 && d2 < bestScore) {
        bestScore = d2;
        best = bd;
      }
    }
    return best;
  }

  function onTileBroken(tileId) {
    if (!tileId) return;
    for (let i = 0; i < decalPool.capacity; i++) {
      const d = decalPool.items[i];
      if (d.active && d.tileId === tileId) d.active = false;
    }
    for (let i = 0; i < bloodPool.capacity; i++) {
      const b = bloodPool.items[i];
      if (b.active && b.tileId === tileId) b.active = false;
    }
  }

  /* --------------------------------------------------- 3. Blood / Goo */
  function spawnBloodSplatter(mb) {
    if (!isModOn("blood_goo") || !mb || !mb.position) return;
    if (mb.isMobBullet || mb.isBossShield || mb.isGhost) return;
    if (typeof map === "undefined" || typeof Matter === "undefined") return;
    const rgb = parseColorRgb(mb.fill || mb.stroke, 185, 32, 42);
    const colStr = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
    const now = nowMs();
    const rad = clamp(mb.radius || 22, 10, 80);
    const probes = clamp(Math.round(3 + rad * 0.08), 3, 6);
    const reach = 70 + rad * 1.3;
    const localWalls = (typeof destructibleTerrain !== "undefined" && typeof destructibleTerrain.queryWallsInAABB === "function")
      ? destructibleTerrain.queryWallsInAABB(mb.position.x - reach - 8, mb.position.y - reach - 8, mb.position.x + reach + 8, mb.position.y + reach + 8, false)
      : map;
    if (!localWalls || !localWalls.length) return;

    for (let i = 0; i < probes; i++) {
      const a = (i / probes) * TAU + Math.random() * 0.7;
      // Bias downward slightly so gore lands on floors and nearby walls naturally
      const dx = Math.cos(a);
      const dy = Math.sin(a) * 0.75 + 0.35;
      const dLen = Math.hypot(dx, dy) || 1;
      const ux = dx / dLen;
      const uy = dy / dLen;
      let hitBody = null;
      let hx = mb.position.x;
      let hy = mb.position.y;
      for (let step = 14; step <= reach; step += 20) {
        _tmpPt.x = mb.position.x + ux * step;
        _tmpPt.y = mb.position.y + uy * step;
        const q = Matter.Query.point(localWalls, _tmpPt);
        if (q && q.length) {
          hitBody = q[0];
          // Step back slightly to sit right on the surface edge
          hx = _tmpPt.x - ux * 5;
          hy = _tmpPt.y - uy * 5;
          break;
        }
      }
      if (!hitBody) continue;
      const s = bloodPool.acquire();
      s.x = hx;
      s.y = hy;
      s.angle = Math.atan2(uy, ux) + Math.PI * 0.5;
      s.rx = clamp(6 + rad * 0.22 + Math.random() * 6, 6, 24);
      s.ry = clamp(3 + rad * 0.1 + Math.random() * 3, 3, 10);
      s.color = colStr;
      s.alpha = 0.65 + Math.random() * 0.2;
      s.bornAt = now;
      s.lifeMs = IMMERSION_CONFIG.LIFETIMES.BLOOD_MS;
      s.fadeMs = IMMERSION_CONFIG.FADE_TIMES.BLOOD_FADE_MS;
      s.bodyRef = hitBody;
      s.tileId = hitBody.tileId || null;
      s.baseAngle = hitBody.angle || 0;
      toBodyLocal(hitBody, hx, hy, _tmpLocal);
      s.lx = _tmpLocal.lx;
      s.ly = _tmpLocal.ly;
    }
  }

  /* --------------------------------------------------- 4. Shell Casings */
  function spawnCasing(gun) {
    if (!isModOn("shell_casings") || !gun || typeof m === "undefined") return;
    if (gun.isCursedTechnique || (gun.classAbilityId && gun.name !== "cannon")) return;
    const kind = CASING_BY_GUN[gun.name];
    if (kind === undefined || kind < 0) return;

    const count = gun.name === "shotgun" ? 2 : 1;
    const now = nowMs();
    const backX = -Math.cos(m.angle);
    const backY = -Math.sin(m.angle);
    const sideX = -Math.sin(m.angle);
    const sideY = Math.cos(m.angle);
    const dirSign = Math.cos(m.angle) >= 0 ? -1 : 1;

    for (let i = 0; i < count; i++) {
      const c = casingPool.acquire();
      c.x = m.pos.x + Math.cos(m.angle) * 14;
      c.y = m.pos.y + Math.sin(m.angle) * 14 - 4;
      const spd = 2.6 + Math.random() * 2.2;
      c.vx = backX * spd * 0.6 + sideX * dirSign * spd * 0.45 + (Math.random() - 0.5) * 1.4;
      c.vy = -2.4 - Math.random() * 2.4 + backY * 0.5 + sideY * dirSign * 0.3;
      c.angle = m.angle + (Math.random() - 0.5) * 0.8;
      c.spin = (Math.random() < 0.5 ? -1 : 1) * (0.22 + Math.random() * 0.28);
      c.kind = kind;
      if (kind === 1) { c.w = 8; c.h = 3.4; }
      else if (kind === 2) { c.w = 8.5; c.h = 2.6; }
      else if (kind === 3) { c.w = 10; c.h = 4.2; }
      else if (kind === 4) { c.w = 7; c.h = 3.2; }
      else { c.w = 5.5; c.h = 2.2; }
      c.settled = false;
      c.bornAt = now;
      c.lifeMs = IMMERSION_CONFIG.LIFETIMES.CASING_MS;
      c.fadeMs = IMMERSION_CONFIG.FADE_TIMES.CASING_FADE_MS;
    }
  }

  /* --------------------------------------------------- 5. Dynamic Lighting */
  function addLight(wx, wy, radius, r, g, bCol, alpha, lifeMs) {
    if (!isModOn("dynamic_lighting")) return;
    if (!Number.isFinite(wx) || !Number.isFinite(wy) || radius <= 8) return;
    const l = lightPool.acquire();
    l.x = wx;
    l.y = wy;
    l.radius = radius;
    l.r = r;
    l.g = g;
    l.b = bCol;
    l.alpha = alpha;
    l.bornAt = nowMs();
    l.lifeMs = lifeMs;
  }

  /* --------------------------------------------------- 6. Wind & Dust */
  function seedAmbientDust() {
    if (dustSeeded || typeof m === "undefined" || !m.pos) return;
    dustSeeded = true;
    const n = Math.min(IMMERSION_CONFIG.DUST.AMBIENT_COUNT, IMMERSION_CONFIG.CAPS.AMBIENT_DUST);
    const spanX = IMMERSION_CONFIG.DUST.VIEW_SPAN_X;
    const spanY = IMMERSION_CONFIG.DUST.VIEW_SPAN_Y;
    for (let i = 0; i < n; i++) {
      const d = ambientDustPool.items[i];
      d.active = true;
      d.x = m.pos.x + (Math.random() - 0.5) * spanX;
      d.y = m.pos.y + (Math.random() - 0.5) * spanY;
      d.vx = (Math.random() - 0.5) * 0.25;
      d.vy = (Math.random() - 0.5) * 0.2;
      d.r = 1.0 + Math.random() * 1.8;
      d.alpha = 0.14 + Math.random() * 0.22;
      d.phase = Math.random() * TAU;
    }
  }

  /* --------------------------------------------------- 8. Ping Markers (always-on keybind) */
  function spawnPing(wx, wy, isRemote, color) {
    if (!Number.isFinite(wx) || !Number.isFinite(wy)) return;
    const p = pingPool.acquire();
    p.x = wx;
    p.y = wy;
    p.bornAt = nowMs();
    p.lifeMs = IMMERSION_CONFIG.LIFETIMES.PING_MS;
    p.fadeMs = IMMERSION_CONFIG.FADE_TIMES.PING_FADE_MS;
    p.isRemote = !!isRemote;
    p.color = color || (isRemote ? "#0ea5e9" : "#f59e0b");
  }

  function triggerPing() {
    ensureMpPingSync();
    if (typeof simulation === "undefined" || simulation.onTitlePage || simulation.paused || simulation.isChoosing) return false;
    if (typeof m === "undefined" || !m.alive) return false;
    const target = simulation.mouseInGame && Number.isFinite(simulation.mouseInGame.x)
      ? simulation.mouseInGame
      : m.pos;
    if (!target) return false;
    const x = Math.round(target.x);
    const y = Math.round(target.y);
    spawnPing(x, y, false, "#f59e0b");
    const mp = root.ngonMP;
    if (mp && mp.S && mp.S.inGame && !mp.S.solo && typeof mp.emit === "function") {
      mp.emit("immersion", "p", { x, y, t: Date.now() });
    }
    return true;
  }

  /* --------------------------------------------------- 9. Recoil & Knockback */
  function applyWeaponRecoil(gun, startCount) {
    if (!isModOn("recoil_knockback") || !gun || typeof player === "undefined" || typeof m === "undefined") return;
    if (m.isTimeDilated || NO_RECOIL_GUNS.has(gun.name)) return;
    if (typeof m.classSystem === "object" && m.classSystem && typeof m.classSystem.isWeaponsLocked === "function" && m.classSystem.isWeaponsLocked()) return;

    let dmgEst = 0;
    let sizeEst = 0;
    if (typeof bullet !== "undefined" && bullet.length > startCount) {
      const cnt = bullet.length - startCount;
      for (let i = startCount; i < bullet.length; i++) {
        const bt = bullet[i];
        if (!bt) continue;
        dmgEst += (bt.dmg || 0) + (bt.explodeRad ? bt.explodeRad * 0.015 : 0);
        sizeEst = Math.max(sizeEst, Math.sqrt(Math.max(0.1, bt.mass || 0.4)));
      }
      if (cnt > 1) dmgEst *= 0.65;
    } else {
      // Raycast / hitscan weapons that do not spawn entries in bullet[]
      dmgEst = gun.name === "sniper" ? 3.2 : gun.name === "rail arc" ? 1.9 : gun.name === "laser" ? 0.35 : 0.9;
      sizeEst = gun.name === "sniper" ? 1.4 : gun.name === "rail arc" ? 1.1 : 0.75;
    }
    const profile = RECOIL_PROFILE_BY_GUN[gun.name] ?? 0.65;
    const cfg = IMMERSION_CONFIG.RECOIL;
    const raw = (cfg.BASE_KICK + dmgEst * cfg.DMG_FACTOR + sizeEst * cfg.SIZE_FACTOR) * profile;
    const surfaceScale = m.onGround ? cfg.GROUND_SCALE : cfg.AIR_SCALE;
    const kick = clamp(raw * surfaceScale, 0.08, cfg.MAX_KICK_PER_SHOT);
    const kx = -Math.cos(m.angle) * kick;
    const ky = -Math.sin(m.angle) * kick * cfg.VERTICAL_DAMP;
    Matter.Body.setVelocity(player, {
      x: clamp(player.velocity.x + kx, -32, 32),
      y: clamp(player.velocity.y + ky, -32, 32),
    });
  }

  function onBulletMobHit(bulletObj, mobObj) {
    if (!isModOn("recoil_knockback") || !bulletObj || !mobObj || !mobObj.alive || mobObj.isStatic) return;
    if (mobObj.isInvulnerable || !mobObj.velocity || typeof Matter === "undefined") return;
    const cfg = IMMERSION_CONFIG.RECOIL;
    const dmg = Math.max(0.1, bulletObj.dmg || 0.25);
    const sz = Math.sqrt(Math.max(0.1, bulletObj.mass || 0.25));
    const spd = Math.hypot(bulletObj.velocity?.x || 0, bulletObj.velocity?.y || 0) || 1;
    const ux = (bulletObj.velocity?.x || 0) / spd;
    const uy = (bulletObj.velocity?.y || 0) / spd;
    const mScale = 1 / Math.max(0.75, Math.sqrt((mobObj.mass || 1) * 0.45));
    const push = clamp((dmg * 1.15 + sz * 0.85) * cfg.KNOCKBACK_TO_MOB_SCALE * mScale, 0.1, cfg.MAX_MOB_KNOCK);
    Matter.Body.setVelocity(mobObj, {
      x: mobObj.velocity.x + ux * push,
      y: mobObj.velocity.y + uy * push,
    });
  }

  /* --------------------------------------------------- 10. Fall Impact */
  function onFallImpact(pos, impactVy) {
    if (!isModOn("fall_impact") || !pos || !Number.isFinite(impactVy)) return;
    const cfg = IMMERSION_CONFIG.FALL_IMPACT;
    if (impactVy < cfg.MIN_VY) return;
    const t = clamp((impactVy - cfg.MIN_VY) / (cfg.MAX_VY - cfg.MIN_VY), 0, 1);
    const count = Math.round(cfg.DUST_MIN_COUNT + t * (cfg.DUST_MAX_COUNT - cfg.DUST_MIN_COUNT));
    const now = nowMs();
    const footY = pos.y + (typeof m !== "undefined" ? (m.yOff || 49) * 0.42 : 20);

    for (let i = 0; i < count; i++) {
      const p = fallDustPool.acquire();
      const side = (i % 2 === 0 ? -1 : 1);
      p.x = pos.x + (Math.random() - 0.5) * 26;
      p.y = footY + (Math.random() - 0.5) * 6;
      p.vx = side * (1.2 + Math.random() * 2.8) * (0.6 + t * 0.9);
      p.vy = -0.6 - Math.random() * (1.6 + t * 1.8);
      p.r = 2.6 + Math.random() * (3.2 + t * 3.0);
      p.bornAt = now;
      p.lifeMs = IMMERSION_CONFIG.LIFETIMES.FALL_DUST_MS;
    }

    if (typeof simulation !== "undefined" && typeof simulation.addCameraShake === "function") {
      const mag = clamp((impactVy - cfg.MIN_VY) * cfg.SHAKE_SCALE, 1.2, 6.5);
      const frames = Math.round(cfg.SHAKE_MIN_FRAMES + t * (cfg.SHAKE_MAX_FRAMES - cfg.SHAKE_MIN_FRAMES));
      simulation.addCameraShake(mag, frames);
    }
  }

  /* --------------------------------------------------- 7. Corpse Debris Helpers */
  function enforceCorpseCap(extraRoom = 0) {
    if (typeof body === "undefined" || !Array.isArray(body)) return;
    const maxCorpses = IMMERSION_CONFIG.CAPS.CORPSES;
    const dt = root.destructibleTerrain;
    const externalDebris = (dt && typeof dt.getFragmentCount === "function") ? dt.getFragmentCount() : 0;
    const targetCap = Math.max(4, maxCorpses - Math.max(0, extraRoom) - Math.max(0, Math.floor(externalDebris * 0.25)));
    let count = 0;
    for (let i = 0; i < body.length; i++) {
      if (body[i] && body[i].isCorpseDebris) count++;
    }
    while (count > targetCap) {
      let oldestIdx = -1;
      let oldestTime = Infinity;
      for (let i = 0; i < body.length; i++) {
        const bd = body[i];
        if (!bd || !bd.isCorpseDebris) continue;
        const bt = bd._corpseBornAt || 0;
        if (bt < oldestTime) {
          oldestTime = bt;
          oldestIdx = i;
        }
      }
      if (oldestIdx === -1) break;
      const deadBd = body[oldestIdx];
      if (typeof m !== "undefined" && m.holdingTarget === deadBd) m.drop();
      if (typeof Composite !== "undefined" && typeof engine !== "undefined") {
        Composite.remove(engine.world, deadBd);
      }
      body.splice(oldestIdx, 1);
      count--;
    }
  }

  function updateCorpses(now) {
    if (typeof body === "undefined" || !Array.isArray(body)) return;
    if (!isHostOrSolo()) return;
    for (let i = body.length - 1; i >= 0; i--) {
      const bd = body[i];
      if (!bd || !bd.isCorpseDebris) continue;
      if (!bd._corpseBornAt) bd._corpseBornAt = now;
      const life = bd._corpseLifeMs || IMMERSION_CONFIG.LIFETIMES.CORPSE_MS;
      if (now - bd._corpseBornAt >= life) {
        if (typeof m !== "undefined" && m.holdingTarget === bd) m.drop();
        if (typeof Composite !== "undefined" && typeof engine !== "undefined") {
          Composite.remove(engine.world, bd);
        }
        body.splice(i, 1);
      }
    }
  }

  /* --------------------------------------------------- unified hooks */
  function onGunFired(gun, startCount) {
    if (!gun) return;
    if (isModOn("shell_casings")) spawnCasing(gun);
    if (isModOn("dynamic_lighting") && typeof m !== "undefined" && m.pos) {
      let dmg = 0.5;
      let sz = 1;
      if (typeof bullet !== "undefined" && bullet.length > startCount && bullet[startCount]) {
        const bt = bullet[startCount];
        dmg = Math.max(0.2, bt.dmg || 0.5);
        sz = Math.sqrt(Math.max(0.25, bt.mass || 0.5));
      }
      const cfg = IMMERSION_CONFIG.LIGHTING;
      const rad = clamp(
        cfg.MUZZLE_RADIUS_BASE + dmg * cfg.MUZZLE_RADIUS_PER_DMG + sz * cfg.MUZZLE_RADIUS_PER_SIZE,
        80,
        cfg.MUZZLE_MAX_RADIUS
      );
      const isEnergy = ENERGY_GLOW_GUNS.has(gun.name);
      const r = isEnergy ? 110 : 255;
      const g = isEnergy ? 225 : 195;
      const bCol = isEnergy ? 255 : 105;
      addLight(
        m.pos.x + Math.cos(m.angle) * 28,
        m.pos.y + Math.sin(m.angle) * 28,
        rad,
        r,
        g,
        bCol,
        cfg.MUZZLE_ALPHA,
        IMMERSION_CONFIG.LIFETIMES.LIGHT_MUZZLE_MS
      );
    }
    if (isModOn("recoil_knockback")) applyWeaponRecoil(gun, startCount);
  }

  function onBulletWallHit(bulletObj, mapBody, hitPos) {
    if (!isModOn("bullet_decals") || !bulletObj || !mapBody) return;
    if (bulletObj.isMobBullet && (bulletObj.mass || 0) < 0.8) return;
    const wx = hitPos ? hitPos.x : bulletObj.position.x;
    const wy = hitPos ? hitPos.y : bulletObj.position.y;
    const dmg = Math.max(0.2, bulletObj.dmg || (bulletObj.mass || 0.3) * 1.4);
    const rad = clamp(2.8 + Math.sqrt(dmg) * 3.1, 2.8, 11);
    const ang = bulletObj.velocity ? Math.atan2(bulletObj.velocity.y, bulletObj.velocity.x) : 0;
    addDecal(wx, wy, 0, rad, ang, mapBody);
  }

  function onRayWallHit(hitPos, mapBody, dmgEstimate) {
    if (!isModOn("bullet_decals") || !hitPos) return;
    const rad = clamp(3.4 + Math.sqrt(Math.max(0.2, dmgEstimate || 0.8)) * 3.2, 3.2, 12);
    addDecal(hitPos.x, hitPos.y, 0, rad, Math.random() * TAU, mapBody || null);
  }

  function onExplosion(where, radius, color, isKnockbackOnly) {
    if (!where || !Number.isFinite(where.x) || !Number.isFinite(where.y)) return;
    const r = Math.max(20, Number(radius) || 80);

    if (isModOn("bullet_decals") && !isKnockbackOnly) {
      const hostBody = findNearestMapBody(where.x, where.y, r * 0.95);
      if (hostBody) {
        const scorchR = clamp(r * 0.42, 16, 78);
        addDecal(where.x, where.y, 1, scorchR, Math.random() * TAU, hostBody);
      }
    }

    if (isModOn("dynamic_lighting")) {
      const cfg = IMMERSION_CONFIG.LIGHTING;
      const rgb = parseColorRgb(color, 255, 160, 65);
      const lightR = clamp(r * cfg.EXPLOSION_RADIUS_SCALE, 90, cfg.EXPLOSION_MAX_RADIUS);
      addLight(
        where.x,
        where.y,
        lightR,
        rgb[0],
        rgb[1],
        rgb[2],
        cfg.EXPLOSION_ALPHA,
        IMMERSION_CONFIG.LIFETIMES.LIGHT_EXPLOSION_MS
      );
    }

    if (isModOn("wind_dust")) {
      const gustR = r * IMMERSION_CONFIG.DUST.EXPLOSION_GUST_RADIUS_MULT;
      const gustR2 = gustR * gustR;
      const force = IMMERSION_CONFIG.DUST.EXPLOSION_GUST_FORCE;
      for (let i = 0; i < ambientDustPool.capacity; i++) {
        const d = ambientDustPool.items[i];
        if (!d.active) continue;
        const dx = d.x - where.x;
        const dy = d.y - where.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > 1 && d2 < gustR2) {
          const dist = Math.sqrt(d2);
          const falloff = 1 - dist / gustR;
          d.vx += (dx / dist) * force * falloff;
          d.vy += (dy / dist) * force * falloff;
        }
      }
    }
  }

  function onMobDamage(mb, dmg, where) {
    if (!mb) return;
    if (Number.isFinite(dmg) && dmg > 0) mb._lastHitDmg = dmg;
    if (where && Number.isFinite(where.x) && Number.isFinite(where.y)) {
      mb._lastHitX = where.x;
      mb._lastHitY = where.y;
    }
  }

  function onMobDeath(mb) {
    if (!mb) return;
    if (isModOn("death_chunks")) spawnDeathChunks(mb);
    if (isModOn("blood_goo")) spawnBloodSplatter(mb);
  }

  /* --------------------------------------------------- per-frame tick & draw */
  function tick() {
    ensureMpPingSync();
    if (typeof simulation === "undefined" || simulation.onTitlePage) return;
    const paused = !!(simulation.paused || simulation.isChoosing);
    const now = nowMs();

    if (!paused) {
      const grav = typeof simulation.g === "number" ? simulation.g * 145 : 0.34;
      const hasMap = typeof map !== "undefined" && typeof Matter !== "undefined";

      // Update shell casings (using O(1) spatial grid wall check)
      if (isModOn("shell_casings")) {
        for (let i = 0; i < casingPool.capacity; i++) {
          const c = casingPool.items[i];
          if (!c.active) continue;
          if (now - c.bornAt >= c.lifeMs) { c.active = false; continue; }
          if (c.settled) continue;
          c.vy += grav;
          const nx = c.x + c.vx;
          const ny = c.y + c.vy;
          if (hasMap && hasWallAt(nx, ny)) {
            if (hasWallAt(nx, c.y)) c.vx *= -0.45;
            else c.x = nx;
            if (hasWallAt(c.x, ny)) {
              if (Math.abs(c.vy) < 1.25 && Math.abs(c.vx) < 0.45) {
                c.vx = 0;
                c.vy = 0;
                c.spin = 0;
                c.settled = true;
              } else {
                c.vy *= -0.42;
                c.vx *= 0.72;
                c.spin *= 0.6;
              }
            } else {
              c.y = ny;
            }
          } else {
            c.x = nx;
            c.y = ny;
          }
          c.angle += c.spin;
        }
      }

      // Update death chunks
      if (isModOn("death_chunks")) {
        for (let i = 0; i < chunkPool.capacity; i++) {
          const ch = chunkPool.items[i];
          if (!ch.active) continue;
          if (now - ch.bornAt >= ch.lifeMs) { ch.active = false; continue; }
          if (ch.settled) continue;
          ch.vy += grav;
          ch.vx *= 0.992;
          const nx = ch.x + ch.vx;
          const ny = ch.y + ch.vy;
          if (hasMap && hasWallAt(nx, ny)) {
            if (hasWallAt(nx, ch.y)) ch.vx *= -0.35;
            else ch.x = nx;
            if (hasWallAt(ch.x, ny)) {
              if (Math.abs(ch.vy) < 1.1 && Math.abs(ch.vx) < 0.4) {
                ch.vx = 0;
                ch.vy = 0;
                ch.spin = 0;
                ch.settled = true;
              } else {
                ch.vy *= -0.35;
                ch.vx *= 0.68;
                ch.spin *= 0.55;
              }
            } else {
              ch.y = ny;
            }
          } else {
            ch.x = nx;
            ch.y = ny;
          }
          ch.angle += ch.spin;
        }
      }

      // Update lightweight visual corpse chips
      for (let i = 0; i < corpseChipPool.capacity; i++) {
        const ch = corpseChipPool.items[i];
        if (!ch.active) continue;
        if (now - ch.bornAt >= ch.lifeMs) { ch.active = false; continue; }
        if (ch.settled) continue;
        ch.vy += grav;
        ch.vx *= 0.99;
        const nx = ch.x + ch.vx;
        const ny = ch.y + ch.vy;
        if (hasMap && hasWallAt(nx, ny)) {
          if (hasWallAt(nx, ch.y)) ch.vx *= -0.35;
          else ch.x = nx;
          if (hasWallAt(ch.x, ny)) {
            if (Math.abs(ch.vy) < 1.1 && Math.abs(ch.vx) < 0.4) {
              ch.vx = 0;
              ch.vy = 0;
              ch.spin = 0;
              ch.settled = true;
            } else {
              ch.vy *= -0.35;
              ch.vx *= 0.68;
              ch.spin *= 0.55;
            }
          } else {
            ch.y = ny;
          }
        } else {
          ch.x = nx;
          ch.y = ny;
        }
        ch.angle += ch.spin;
      }

      // Update ambient wind dust
      if (isModOn("wind_dust") && typeof m !== "undefined" && m.pos) {
        if (!dustSeeded) seedAmbientDust();
        const cfg = IMMERSION_CONFIG.DUST;
        const windX = cfg.WIND_BASE_X + Math.sin(now * cfg.WIND_FREQ) * cfg.WIND_GUST_AMP;
        const spanX = cfg.VIEW_SPAN_X;
        const spanY = cfg.VIEW_SPAN_Y;
        const halfX = spanX * 0.5;
        const halfY = spanY * 0.5;
        const pSpd = (typeof player !== "undefined" && player.speed) ? player.speed : 0;
        const pWake = pSpd > 6;
        const wakeR = cfg.PLAYER_WAKE_RADIUS;
        const wakeR2 = wakeR * wakeR;
        const pvx = (typeof player !== "undefined" && player.velocity) ? player.velocity.x : 0;
        const pvy = (typeof player !== "undefined" && player.velocity) ? player.velocity.y : 0;

        for (let i = 0; i < ambientDustPool.capacity; i++) {
          const d = ambientDustPool.items[i];
          if (!d.active) continue;
          d.vx = d.vx * 0.94 + (windX + Math.sin(now * 0.002 + d.phase) * 0.08) * 0.06;
          d.vy = d.vy * 0.94 + Math.cos(now * 0.0017 + d.phase) * 0.03;
          if (pWake) {
            const dx = d.x - m.pos.x;
            const dy = d.y - m.pos.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < wakeR2) {
              const dist = Math.sqrt(d2) || 1;
              const f = (1 - dist / wakeR) * cfg.PLAYER_WAKE_FORCE;
              d.vx += pvx * f * 0.35 + (dx / dist) * f * 1.4;
              d.vy += pvy * f * 0.35 + (dy / dist) * f * 1.4;
            }
          }
          d.x += d.vx;
          d.y += d.vy;
          // Wrap cleanly around camera center so dust follows the player everywhere
          if (d.x < m.pos.x - halfX) d.x += spanX;
          else if (d.x > m.pos.x + halfX) d.x -= spanX;
          if (d.y < m.pos.y - halfY) d.y += spanY;
          else if (d.y > m.pos.y + halfY) d.y -= spanY;
        }
      }

      // Update fall impact dust
      if (isModOn("fall_impact")) {
        for (let i = 0; i < fallDustPool.capacity; i++) {
          const fd = fallDustPool.items[i];
          if (!fd.active) continue;
          if (now - fd.bornAt >= fd.lifeMs) { fd.active = false; continue; }
          fd.vx *= 0.92;
          fd.vy = fd.vy * 0.94 + 0.04;
          fd.x += fd.vx;
          fd.y += fd.vy;
        }
      }

      // Expire corpses on host/solo
      if (isModOn("corpse_debris")) updateCorpses(now);
    }

    // Expire decals, blood, lights, and pings regardless of pause tick so timers stay clean
    if (isModOn("bullet_decals")) {
      for (let i = 0; i < decalPool.capacity; i++) {
        const d = decalPool.items[i];
        if (!d.active) continue;
        if (now - d.bornAt >= d.lifeMs || !bodyExistsInMap(d.bodyRef)) d.active = false;
      }
    }
    if (isModOn("blood_goo")) {
      for (let i = 0; i < bloodPool.capacity; i++) {
        const b = bloodPool.items[i];
        if (!b.active) continue;
        if (now - b.bornAt >= b.lifeMs || !bodyExistsInMap(b.bodyRef)) b.active = false;
      }
    }
    if (isModOn("dynamic_lighting")) {
      for (let i = 0; i < lightPool.capacity; i++) {
        const l = lightPool.items[i];
        if (l.active && now - l.bornAt >= l.lifeMs) l.active = false;
      }
    }
    for (let i = 0; i < pingPool.capacity; i++) {
      const p = pingPool.items[i];
      if (p.active && now - p.bornAt >= p.lifeMs) p.active = false;
    }
  }

  function inViewport(x, y, vp, pad = 40) {
    if (!vp) return true;
    return x + pad >= vp.minX && x - pad <= vp.maxX && y + pad >= vp.minY && y - pad <= vp.maxY;
  }

  function drawWorld() {
    if (typeof ctx === "undefined" || typeof simulation === "undefined" || simulation.onTitlePage) return;
    const now = nowMs();
    const vp = typeof simulation.getViewBounds === "function" ? simulation.getViewBounds(160) : null;

    // 1. Decals & Scorch Marks (anchored to wall tiles)
    if (isModOn("bullet_decals")) {
      for (let i = 0; i < decalPool.capacity; i++) {
        const d = decalPool.items[i];
        if (!d.active) continue;
        if (!bodyExistsInMap(d.bodyRef)) { d.active = false; continue; }
        const age = now - d.bornAt;
        if (age >= d.lifeMs) { d.active = false; continue; }
        toWorldFromBody(d.bodyRef, d.lx, d.ly, _tmpWorld);
        if (!inViewport(_tmpWorld.x, _tmpWorld.y, vp, d.radius * 2 + 12)) continue;
        const rem = d.lifeMs - age;
        const alpha = rem < d.fadeMs ? rem / d.fadeMs : 1;
        if (d.kind === 1) {
          ctx.fillStyle = "#14161a";
          ctx.globalAlpha = 0.42 * alpha;
          ctx.beginPath();
          ctx.arc(_tmpWorld.x, _tmpWorld.y, d.radius, 0, TAU);
          ctx.fill();
          ctx.globalAlpha = 0.24 * alpha;
          ctx.beginPath();
          ctx.arc(_tmpWorld.x, _tmpWorld.y, d.radius * 1.45, 0, TAU);
          ctx.fill();
        } else {
          ctx.save();
          ctx.translate(_tmpWorld.x, _tmpWorld.y);
          ctx.rotate(d.angle + ((d.bodyRef.angle || 0) - d.baseAngle));
          ctx.globalAlpha = 0.72 * alpha;
          ctx.fillStyle = "#18181b";
          ctx.beginPath();
          ctx.ellipse(0, 0, d.radius, d.radius * 0.72, 0, 0, TAU);
          ctx.fill();
          ctx.globalAlpha = 0.32 * alpha;
          ctx.strokeStyle = "#52525b";
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
    }

    // 2. Persistent Blood / Goo Splatters
    if (isModOn("blood_goo")) {
      for (let i = 0; i < bloodPool.capacity; i++) {
        const s = bloodPool.items[i];
        if (!s.active) continue;
        if (!bodyExistsInMap(s.bodyRef)) { s.active = false; continue; }
        const age = now - s.bornAt;
        if (age >= s.lifeMs) { s.active = false; continue; }
        toWorldFromBody(s.bodyRef, s.lx, s.ly, _tmpWorld);
        if (!inViewport(_tmpWorld.x, _tmpWorld.y, vp, s.rx + 16)) continue;
        const rem = s.lifeMs - age;
        const fade = rem < s.fadeMs ? rem / s.fadeMs : 1;
        ctx.save();
        ctx.translate(_tmpWorld.x, _tmpWorld.y);
        ctx.rotate(s.angle + ((s.bodyRef.angle || 0) - s.baseAngle));
        ctx.globalAlpha = s.alpha * fade;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, s.rx, s.ry, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }

    // 3. Shell Casings
    if (isModOn("shell_casings")) {
      for (let i = 0; i < casingPool.capacity; i++) {
        const c = casingPool.items[i];
        if (!c.active) continue;
        const age = now - c.bornAt;
        if (age >= c.lifeMs) { c.active = false; continue; }
        if (!inViewport(c.x, c.y, vp, 24)) continue;
        const rem = c.lifeMs - age;
        const alpha = rem < c.fadeMs ? rem / c.fadeMs : 1;
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.angle);
        ctx.globalAlpha = 0.9 * alpha;
        if (c.kind === 1) {
          ctx.fillStyle = "#dc2626";
          ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w * 0.72, c.h);
          ctx.fillStyle = "#eab308";
          ctx.fillRect(c.w * 0.22, -c.h * 0.5, c.w * 0.28, c.h);
        } else if (c.kind === 3) {
          ctx.fillStyle = "#475569";
          ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
          ctx.fillStyle = "#94a3b8";
          ctx.fillRect(c.w * 0.25, -c.h * 0.5, c.w * 0.25, c.h);
        } else if (c.kind === 4) {
          ctx.fillStyle = "#0ea5e9";
          ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
          ctx.fillStyle = "#bae6fd";
          ctx.fillRect(-c.w * 0.2, -c.h * 0.3, c.w * 0.4, c.h * 0.6);
        } else {
          ctx.fillStyle = c.kind === 2 ? "#ca8a04" : "#eab308";
          ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
        }
        ctx.strokeStyle = "rgba(15,23,42,0.45)";
        ctx.lineWidth = 0.7;
        ctx.strokeRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
        ctx.restore();
      }
    }

    // 4. Mob Death Chunks
    if (isModOn("death_chunks")) {
      for (let i = 0; i < chunkPool.capacity; i++) {
        const ch = chunkPool.items[i];
        if (!ch.active) continue;
        const age = now - ch.bornAt;
        if (age >= ch.lifeMs) { ch.active = false; continue; }
        if (!inViewport(ch.x, ch.y, vp, ch.size + 12)) continue;
        const rem = ch.lifeMs - age;
        const alpha = rem < ch.fadeMs ? rem / ch.fadeMs : 1;
        ctx.save();
        ctx.translate(ch.x, ch.y);
        ctx.rotate(ch.angle);
        ctx.globalAlpha = 0.92 * alpha;
        ctx.beginPath();
        for (let k = 0; k < ch.sides; k++) {
          const a = (k / ch.sides) * TAU;
          const vx = Math.cos(a) * ch.size;
          const vy = Math.sin(a) * ch.size;
          if (k === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.fillStyle = ch.fill;
        ctx.fill();
        ctx.strokeStyle = ch.stroke;
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 4b. Lightweight Corpse Chips
    for (let i = 0; i < corpseChipPool.capacity; i++) {
      const ch = corpseChipPool.items[i];
      if (!ch.active) continue;
      const age = now - ch.bornAt;
      if (age >= ch.lifeMs) { ch.active = false; continue; }
      if (!inViewport(ch.x, ch.y, vp, ch.size + 12)) continue;
      const rem = ch.lifeMs - age;
      const alpha = rem < ch.fadeMs ? rem / ch.fadeMs : 1;
      ctx.save();
      ctx.translate(ch.x, ch.y);
      ctx.rotate(ch.angle);
      ctx.globalAlpha = 0.92 * alpha;
      ctx.beginPath();
      for (let k = 0; k < ch.sides; k++) {
        const a = (k / ch.sides) * TAU;
        const vx = Math.cos(a) * ch.size;
        const vy = Math.sin(a) * ch.size;
        if (k === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fillStyle = ch.fill;
      ctx.fill();
      ctx.strokeStyle = ch.stroke;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    // 5. Fall Impact Dust
    if (isModOn("fall_impact")) {
      ctx.fillStyle = "#64748b";
      for (let i = 0; i < fallDustPool.capacity; i++) {
        const fd = fallDustPool.items[i];
        if (!fd.active) continue;
        const age = now - fd.bornAt;
        if (age >= fd.lifeMs) { fd.active = false; continue; }
        if (!inViewport(fd.x, fd.y, vp, fd.r * 2 + 8)) continue;
        const prog = age / fd.lifeMs;
        ctx.globalAlpha = (1 - prog) * 0.42;
        ctx.beginPath();
        ctx.arc(fd.x, fd.y, fd.r * (0.8 + prog * 0.8), 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // 6. Ambient Wind Dust (single batched fill pass)
    if (isModOn("wind_dust")) {
      ctx.fillStyle = "#475569";
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      for (let i = 0; i < ambientDustPool.capacity; i++) {
        const d = ambientDustPool.items[i];
        if (!d.active) continue;
        if (!inViewport(d.x, d.y, vp, 16)) continue;
        ctx.moveTo(d.x + d.r, d.y);
        ctx.arc(d.x, d.y, d.r, 0, TAU);
      }
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // 7. Dynamic Lighting (pre-rendered additive glow sprites)
    if (isModOn("dynamic_lighting")) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const fxDraw = typeof simulation.fx !== "undefined" && typeof simulation.fx.drawGlow === "function" ? simulation.fx.drawGlow : null;
      for (let i = 0; i < lightPool.capacity; i++) {
        const l = lightPool.items[i];
        if (!l.active) continue;
        const age = now - l.bornAt;
        if (age >= l.lifeMs) { l.active = false; continue; }
        const fade = 1 - age / l.lifeMs;
        const rad = l.radius * (0.85 + 0.15 * fade);
        if (!inViewport(l.x, l.y, vp, rad)) continue;
        if (fxDraw) {
          fxDraw(ctx, l.x, l.y, rad, l.r, l.g, l.b, l.alpha * fade);
        } else {
          const grad = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, rad);
          grad.addColorStop(0, `rgba(${l.r},${l.g},${l.b},${(l.alpha * fade).toFixed(3)})`);
          grad.addColorStop(0.45, `rgba(${l.r},${l.g},${l.b},${(l.alpha * 0.45 * fade).toFixed(3)})`);
          grad.addColorStop(1, `rgba(${l.r},${l.g},${l.b},0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(l.x, l.y, rad, 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 8. World-space Ping Markers (always-on keybind)
    for (let i = 0; i < pingPool.capacity; i++) {
      const p = pingPool.items[i];
      if (!p.active) continue;
      const age = now - p.bornAt;
      if (age >= p.lifeMs) { p.active = false; continue; }
      const rem = p.lifeMs - age;
      const fade = rem < p.fadeMs ? rem / p.fadeMs : 1;
      const pulse = (age % 1100) / 1100;

      ctx.save();
      ctx.translate(p.x, p.y);
      // Expanding faint sonar ring
      ctx.globalAlpha = (1 - pulse) * 0.45 * fade;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 10 + pulse * 26, 0, TAU);
      ctx.stroke();

      // Crisp diamond beacon
      ctx.globalAlpha = 0.85 * fade;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(9, 0);
      ctx.lineTo(0, 9);
      ctx.lineTo(-9, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  // Screen-space off-screen directional ping indicators
  function drawHUD(hg, W, H) {
    if (!hg || typeof simulation === "undefined" || typeof m === "undefined") return;
    const now = nowMs();
    const zoom = (simulation.zoom || 1) / (simulation.edgeZoomOutSmooth || 1);
    const ox = (typeof canvas !== "undefined" ? canvas.width2 : W * 0.5) - (m.transX || 0);
    const oy = (typeof canvas !== "undefined" ? canvas.height2 : H * 0.5) - (m.transY || 0);
    const cx = W * 0.5;
    const cy = H * 0.5;
    const pad = 28;

    for (let i = 0; i < pingPool.capacity; i++) {
      const p = pingPool.items[i];
      if (!p.active) continue;
      const age = now - p.bornAt;
      if (age >= p.lifeMs) { p.active = false; continue; }
      const rem = p.lifeMs - age;
      const fade = rem < p.fadeMs ? rem / p.fadeMs : 1;
      const sx = cx + (p.x - ox) * zoom;
      const sy = cy + (p.y - oy) * zoom;
      if (sx >= 12 && sx <= W - 12 && sy >= 12 && sy <= H - 12) continue;

      const ang = Math.atan2(sy - cy, sx - cx);
      const ex = clamp(sx, pad, W - pad);
      const ey = clamp(sy, pad, H - pad);

      hg.save();
      hg.translate(ex, ey);
      hg.rotate(ang);
      hg.globalAlpha = 0.72 * fade;
      hg.fillStyle = p.color;
      hg.beginPath();
      hg.moveTo(10, 0);
      hg.lineTo(-6, -6);
      hg.lineTo(-3, 0);
      hg.lineTo(-6, 6);
      hg.closePath();
      hg.fill();
      hg.strokeStyle = "#ffffff";
      hg.lineWidth = 1.2;
      hg.stroke();
      hg.restore();
    }
  }

  function getActivePings() {
    const out = [];
    const now = nowMs();
    for (let i = 0; i < pingPool.capacity; i++) {
      const p = pingPool.items[i];
      if (!p.active) continue;
      const age = now - p.bornAt;
      if (age >= p.lifeMs) { p.active = false; continue; }
      out.push(p);
    }
    return out;
  }

  function resetLevel() {
    decalPool.clear();
    bloodPool.clear();
    casingPool.clear();
    chunkPool.clear();
    corpseChipPool.clear();
    lightPool.clear();
    fallDustPool.clear();
    pingPool.clear();
    dustSeeded = false;
  }

  function resetAll() {
    resetLevel();
    ambientDustPool.clear();
  }

  function ensureMpPingSync() {
    if (mpSyncRegistered || !root.ngonMP || typeof root.ngonMP.registerSync !== "function") return;
    mpSyncRegistered = true;
    root.ngonMP.registerSync("immersion", {
      onEvent(peer, ev, d) {
        if (ev !== "p" || !d || typeof d !== "object") return;
        const x = Number(d.x);
        const y = Number(d.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        spawnPing(x, y, true, "#0ea5e9");
      },
    });
  }

  root.IMMERSION_CONFIG = IMMERSION_CONFIG;
  root.ngonImmersion = {
    CONFIG: IMMERSION_CONFIG,
    isModOn,
    tick,
    drawWorld,
    drawHUD,
    onGunFired,
    onBulletWallHit,
    onRayWallHit,
    onExplosion,
    onMobDamage,
    onMobDeath,
    onBulletMobHit,
    onTileBroken,
    onFallImpact,
    spawnCorpseChip,
    triggerPing,
    getActivePings,
    enforceCorpseCap,
    resetLevel,
    resetAll,
    ensureMpPingSync,
    clearPool(name) {
      if (name === "bullet_decals") decalPool.clear();
      else if (name === "blood_goo") bloodPool.clear();
      else if (name === "shell_casings") casingPool.clear();
      else if (name === "death_chunks") chunkPool.clear();
      else if (name === "dynamic_lighting") lightPool.clear();
      else if (name === "wind_dust") { ambientDustPool.clear(); dustSeeded = false; }
      else if (name === "fall_impact") fallDustPool.clear();
      else if (name === "ping_markers") pingPool.clear();
    },
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
