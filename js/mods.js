/* ==========================================================================
   n-gon Central Mod Registry & Configuration (window.ngonMods / window.NMM)
   Loaded BEFORE core game scripts so simulation, player, bullet, tech,
   powerup, mob, spawn, level, save, index, and multiplayer can query mod
   toggles and settings directly without external gameplay injection scripts.
   ========================================================================== */
(function (root) {
  "use strict";

  const VERSION = "2.0.0";
  const STORE = "nmm.state.v2";
  const LOCAL_STORE = "nmm.localOnly.v1";
  const LEGACY_STORE = "nmm.state.v1";
  const TAU = Math.PI * 2;

  const NM = (root.NMM = root.ngonMods = {
    version: VERSION,
    mods: [],
    byId: {},
    byGunName: {},
    byFieldName: {},
    packs: [],
    packById: {},
    active: [],
    proj: [],
    fps: 60,
    running: false,
    _wc: -1,
    _prevAlt: false,
    _curAlt: false,
  });

  /* ---------------------------------------------------------------- helpers */
  const ready = () =>
    typeof m !== "undefined" &&
    typeof b !== "undefined" &&
    typeof simulation !== "undefined" &&
    typeof player !== "undefined" &&
    typeof Matter !== "undefined" &&
    typeof ctx !== "undefined";

  const hasTech = () => typeof tech !== "undefined" && Array.isArray(tech.tech);
  const mpHasPeers = () =>
    !!(
      root.ngonMP &&
      root.ngonMP.S &&
      root.ngonMP.S.inGame &&
      !root.ngonMP.S.solo &&
      typeof root.ngonMP.getPeers === "function" &&
      root.ngonMP.getPeers().length > 0
    );
  const mpEmit = (ev, data) => {
    if (mpHasPeers() && typeof root.ngonMP.emit === "function") {
      root.ngonMP.emit("modmenu", ev, data);
    }
  };

  NM.log = (t) => {
    try {
      if (typeof simulation !== "undefined") {
        if (simulation.inGameConsole) simulation.inGameConsole(t);
        else if (simulation.makeTextLog) simulation.makeTextLog(t);
      }
    } catch (e) {}
  };

  NM.dmg = () => {
    try {
      if (hasTech() && typeof tech.damageAdjustments === "function") return tech.damageAdjustments();
      if (typeof m !== "undefined" && typeof m.damageDone === "number" && isFinite(m.damageDone)) return m.damageDone;
      if (hasTech() && typeof tech.damageFromTech === "function") return tech.damageFromTech();
      if (typeof m !== "undefined" && typeof m.dmgScale === "number") return m.dmgScale;
    } catch (e) {}
    return 1;
  };
  NM.bSize = () => (hasTech() && typeof tech.bulletSize === "number" && isFinite(tech.bulletSize) ? tech.bulletSize : 1);
  NM.bLife = () => (hasTech() && typeof tech.bulletsLastLonger === "number" && isFinite(tech.bulletsLastLonger) ? tech.bulletsLastLonger : 1);
  NM.dup = () => (hasTech() && typeof tech.duplicationChance === "function" ? tech.duplicationChance() : 0);
  NM.expRange = () => {
    try {
      if (typeof b !== "undefined" && typeof b.explosionRange === "function") return b.explosionRange();
      if (hasTech() && typeof tech.explosiveRadius === "number") return tech.explosiveRadius;
    } catch (e) {}
    return 1;
  };
  NM.paused = () => typeof simulation !== "undefined" && (simulation.paused || simulation.isChoosing || simulation.onTitlePage);
  NM.heal = (x) => {
    if (x <= 0 || typeof m === "undefined") return;
    if (hasTech() && tech.isEnergyHealth) {
      if (typeof m.addEnergy === "function") m.addEnergy(x);
      else m.energy = Math.min(m.maxEnergy || 1, m.energy + x);
      return;
    }
    if (typeof m.addHealth === "function") m.addHealth(x);
    else {
      m.health = Math.min(m.maxHealth, m.health + x);
      m.displayHealth && m.displayHealth();
    }
  };
  NM.hurtSelf = (x) => {
    if (x <= 0 || typeof m === "undefined") return;
    if (hasTech() && tech.isEnergyHealth) {
      m.energy = Math.max(0.01, m.energy - x * 2);
      return;
    }
    m.health = Math.max(0.01, m.health - x);
    m.displayHealth && m.displayHealth();
  };
  NM.mobs = () => (typeof mob !== "undefined" ? mob : []);
  NM.inWorld = () => ready() && m.alive && !simulation.onTitlePage;
  NM.grav = () => (typeof simulation !== "undefined" && typeof simulation.g === "number" ? simulation.g : 0.0024);
  NM.scale = () => (typeof b !== "undefined" && typeof b.fireCDscale === "number" && isFinite(b.fireCDscale) ? b.fireCDscale : 1);
  NM.cd = (frames) => {
    if (typeof m !== "undefined") m.fireCDcycle = m.cycle + Math.max(1, Math.floor(frames * NM.scale()));
  };
  NM.isWall = (x, y) => typeof map !== "undefined" && typeof Matter !== "undefined" && Matter.Query.point(map, { x, y }).length > 0;
  NM.blocked = (p, q) => typeof map !== "undefined" && typeof Matter !== "undefined" && Matter.Query.ray(map, p, q).length > 0;
  NM.ray = (x, y, a, max = 3000, step = 10) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    let d = 0;
    for (; d < max; d += step) if (NM.isWall(x + c * d, y + s * d)) break;
    if (d < max && step > 2) {
      let lo = Math.max(0, d - step),
        hi = d;
      for (let i = 0; i < 4; i++) {
        const mid = (lo + hi) * 0.5;
        if (NM.isWall(x + c * mid, y + s * mid)) hi = mid;
        else lo = mid;
      }
      d = hi;
    }
    return { x: x + c * d, y: y + s * d, d, hit: d < max };
  };
  NM.rayPenetrate = (x, y, a, max = 3500, wallBudget = 0) => {
    const ca = Math.cos(a),
      sa = Math.sin(a);
    const sx = x,
      sy = y,
      ex = x + ca * max,
      ey = y + sa * max;
    const minX = Math.min(sx, ex),
      maxX = Math.max(sx, ex),
      minY = Math.min(sy, ey),
      maxY = Math.max(sy, ey);
    const ts = [0, 1];
    if (typeof map !== "undefined") {
      for (let i = 0; i < map.length; i++) {
        const bd = map[i],
          bnd = bd.bounds;
        if (bnd.max.x < minX || bnd.min.x > maxX || bnd.max.y < minY || bnd.min.y > maxY) continue;
        const parts = bd.parts && bd.parts.length > 1 ? bd.parts.slice(1) : [bd];
        for (const part of parts) {
          const v = part.vertices;
          for (let j = 0; j < v.length; j++) {
            const p1 = v[j],
              p2 = v[(j + 1) % v.length];
            const fx = p2.x - p1.x,
              fy = p2.y - p1.y;
            const denom = (ex - sx) * fy - (ey - sy) * fx;
            if (Math.abs(denom) < 1e-9) continue;
            const t = ((p1.x - sx) * fy - (p1.y - sy) * fx) / denom;
            const u = ((p1.x - sx) * (ey - sy) - (p1.y - sy) * (ex - sx)) / denom;
            if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
          }
        }
      }
    }
    ts.sort((p, q) => p - q);
    let spent = 0,
      stopDist = max;
    const entries = [];
    for (let i = 0; i < ts.length - 1; i++) {
      const t0 = ts[i],
        t1 = ts[i + 1];
      if (t1 - t0 < 1e-6) continue;
      const midT = (t0 + t1) * 0.5;
      const mx = sx + (ex - sx) * midT,
        my = sy + (ey - sy) * midT;
      if (NM.isWall(mx, my)) {
        const segLen = (t1 - t0) * max;
        if (spent + segLen > wallBudget) {
          const remain = Math.max(0, wallBudget - spent);
          stopDist = t0 * max + remain;
          entries.push({ x: sx + ca * (t0 * max), y: sy + sa * (t0 * max) });
          break;
        }
        spent += segLen;
        entries.push({ x: sx + ca * (t0 * max), y: sy + sa * (t0 * max) });
      }
    }
    return { x: sx + ca * stopDist, y: sy + sa * stopDist, d: stopDist, wallEntries: entries, hit: stopDist < max };
  };
  NM.segDist = (px, py, ax, ay, bx, by) => {
    const dx = bx - ax,
      dy = by - ay,
      l = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l));
    return Math.hypot(ax + t * dx - px, ay + t * dy - py);
  };
  NM.isWeaponsLocked = () =>
    !!(
      (typeof b !== "undefined" && typeof b.isWeaponsLocked === "function" && b.isWeaponsLocked()) ||
      (root.ngonTechClasses && typeof root.ngonTechClasses.isWeaponsLocked === "function" && root.ngonTechClasses.isWeaponsLocked())
    );

  NM.hitMob = (mb, dmg, push, opts = {}) => {
    if (!mb || !mb.alive || typeof mb.damage !== "function") return false;
    if (mb.isShielded && !opts.bypassShield) return false;
    let outDmg = dmg;
    if (!opts.skipStunCrit && hasTech() && tech.isCrit && mb.isStunned) outDmg *= 4;
    if (opts.critMult) outDmg *= opts.critMult;
    const where = opts.where || mb.position;
    if (opts.elemental && hasTech() && typeof mobs !== "undefined") {
      if (tech.isIrradiated && mobs.statusDoT) mobs.statusDoT(mb, outDmg * 0.32, tech.isLongRadiation ? 715392000 : 180, !!opts.bypassShield);
      if (tech.isIceCrystals && mobs.statusSlow) mobs.statusSlow(mb, b.guns[0] && b.guns[0].iceFreezeTime ? b.guns[0].iceFreezeTime() : 120);
      if (tech.isStun && mobs.statusStun) mobs.statusStun(mb, 30);
    }
    const isRealMobDamage = !!mb.damage.__isRealMobDamage;
    if (!isRealMobDamage) {
      outDmg *= NM.dmg();
      if (root.ngonTechClasses && typeof root.ngonTechClasses.modifyOutgoingHit === "function") {
        outDmg = root.ngonTechClasses.modifyOutgoingHit(outDmg, mb, where);
      }
    }
    const prevHp = mb.health;
    mb.damage(outDmg, !!opts.bypassShield, where, opts.showText !== false);
    if (!isRealMobDamage && outDmg > 0 && root.ngonTechClasses && typeof root.ngonTechClasses.onDamageDealt === "function") {
      const dealt = Math.max(0, Number.isFinite(prevHp) && Number.isFinite(mb.health) ? prevHp - mb.health : outDmg);
      root.ngonTechClasses.onDamageDealt(dealt, mb, where);
    }
    if ((mb.damageReduction || 0) > 0 && outDmg > 0 && typeof simulation !== "undefined" && simulation.drawList) {
      simulation.drawList.push({
        x: where.x,
        y: where.y,
        radius: Math.log(Math.max(0.1, outDmg) + 1.1) * 40 * (mb.damageReduction || 1) + 3,
        color: opts.flashColor || simulation.playerDmgColor || "rgba(255,0,0,0.4)",
        time: simulation.drawTime || 8,
      });
    }
    if (push && mb.velocity && !mb.isStatic && typeof Matter !== "undefined") {
      const mScale = 1 / Math.max(0.6, Math.sqrt((mb.mass || 1) * 0.35));
      Matter.Body.setVelocity(mb, { x: mb.velocity.x + push.x * mScale, y: mb.velocity.y + push.y * mScale });
    }
    if (mb.alive) {
      if (mb.foundPlayer) mb.foundPlayer();
      else if (mb.locatePlayer) mb.locatePlayer();
    }
    return true;
  };

  NM.deflectMobBullets = (x, y, radius, opts = {}) => {
    let count = 0;
    for (const mb of NM.mobs()) {
      if (!mb.alive || !mb.isMobBullet) continue;
      if (opts.seg) {
        if (NM.segDist(mb.position.x, mb.position.y, opts.seg.ax, opts.seg.ay, opts.seg.bx, opts.seg.by) > mb.radius + radius) continue;
      } else {
        const dx = mb.position.x - x,
          dy = mb.position.y - y,
          d = Math.hypot(dx, dy);
        if (d > mb.radius + radius) continue;
        if (opts.cone) {
          let da = Math.atan2(dy, dx) - opts.cone.a;
          da = Math.atan2(Math.sin(da), Math.cos(da));
          if (Math.abs(da) > opts.cone.halfArc) continue;
        }
      }
      if (typeof simulation !== "undefined" && simulation.drawList) {
        simulation.drawList.push({ x: mb.position.x, y: mb.position.y, radius: Math.max(18, mb.radius * 2), color: opts.color || "rgba(255,255,255,0.65)", time: 6 });
      }
      if (
        opts.reflect &&
        !mb.isInvulnerable &&
        mb.mass < 10 &&
        typeof m !== "undefined" &&
        typeof m.bulletsToBlocks === "function" &&
        typeof body !== "undefined" &&
        typeof mobs !== "undefined" &&
        body.length < mobs.maxMobBody
      ) {
        m.bulletsToBlocks(mb);
      } else {
        mb.damage(Infinity, true);
      }
      count++;
    }
    return count;
  };

  NM.nearestMob = (range, from) => {
    const orig = from || (typeof m !== "undefined" ? m.pos : { x: 0, y: 0 });
    let best = null,
      bd = range;
    for (const mb of NM.mobs()) {
      if (!mb.alive || mb.isBadTarget) continue;
      const d = Math.hypot(mb.position.x - orig.x, mb.position.y - orig.y);
      if (d < bd && !NM.blocked(orig, mb.position)) {
        bd = d;
        best = mb;
      }
    }
    return best;
  };

  /* --------------------------------------------------- legacy gun/tech/field bridges */
  NM.refreshGunHUD = () => {
    try {
      if (typeof simulation !== "undefined") {
        simulation.makeGunHUD && simulation.makeGunHUD();
        simulation.updateGunHUD && simulation.updateGunHUD();
      }
    } catch (e) {}
  };
  NM.addGun = (def) => {
    if (typeof b === "undefined" || !Array.isArray(b.guns) || b.guns.some((g) => g.name === def.name)) return;
    const g = Object.assign({ have: false, ammo: Infinity, ammoPack: Infinity, isEasyToAim: false, do() {}, chooseFireMethod() {} }, def);
    if (typeof g.fire === "function") {
      const origFire = g.fire;
      g.fire = function () {
        if (NM.isWeaponsLocked()) return;
        return origFire.apply(this, arguments);
      };
    }
    g.defaultAmmoPack = g.ammoPack;
    if (!g.descriptionFunction) g.descriptionFunction = () => g.description;
    b.guns.push(g);
  };
  NM.removeGun = (name) => {
    if (typeof b === "undefined" || !Array.isArray(b.guns)) return;
    const idx = b.guns.findIndex((g) => g.name === name);
    if (idx < 0) return;
    if (b.guns[idx] && b.guns[idx].isNativeModGun) {
      b.removeGun(name);
      return;
    }
    for (let i = b.inventory.length - 1; i >= 0; i--) {
      if (b.inventory[i] === idx) b.inventory.splice(i, 1);
      else if (b.inventory[i] > idx) b.inventory[i]--;
    }
    b.guns.splice(idx, 1);
    if (b.activeGun === idx) b.activeGun = b.inventory.length ? b.inventory[0] : null;
    else if (b.activeGun > idx) b.activeGun--;
    if ("inventoryGun" in b) b.inventoryGun = Math.max(0, b.inventory.indexOf(b.activeGun));
    NM.refreshGunHUD();
  };
  NM.gunActive = (name) => typeof b !== "undefined" && b.activeGun !== null && b.activeGun !== undefined && b.guns[b.activeGun] && b.guns[b.activeGun].name === name;
  NM.hasGun = (name) => typeof b !== "undefined" && Array.isArray(b.guns) && b.guns.some((g) => g.name === name && g.have);
  NM.giveGun = (name) => {
    if (typeof b === "undefined" || NM.hasGun(name)) return;
    try {
      b.giveGuns(name);
    } catch (e) {
      b.giveGuns(b.guns.findIndex((g) => g.name === name));
    }
    NM.refreshGunHUD();
  };

  NM.addTech = (def) => {
    if (!hasTech() || tech.tech.some((t) => t.name === def.name)) return;
    const t = Object.assign({ maxCount: 1, count: 0, frequency: 1, allowed: () => true, requires: "", effect() {}, remove() {} }, def);
    t.frequencyDefault = t.frequency;
    if (!t.descriptionFunction) t.descriptionFunction = () => t.description;
    tech.tech.push(t);
  };
  NM.removeTech = (name) => {
    if (!hasTech()) return;
    const i = tech.tech.findIndex((t) => t.name === name);
    if (i < 0) return;
    const t = tech.tech[i];
    if (t.isNativeModTech) {
      if (t.count > 0 && typeof tech.removeTech === "function") tech.removeTech(i);
      return;
    }
    if (t.count > 0) {
      try { t.remove(); } catch (e) {}
      t.count = 0;
    }
    tech.tech.splice(i, 1);
    try { simulation.updateTechHUD && simulation.updateTechHUD(); } catch (e) {}
  };
  NM.tc = (name) => {
    if (!hasTech()) return 0;
    const t = tech.tech.find((x) => x.name === name);
    return t ? t.count : 0;
  };
  NM.giveTech = (name) => {
    if (!hasTech()) return;
    try {
      tech.giveTech(name);
      simulation.updateTechHUD && simulation.updateTechHUD();
    } catch (e) {}
  };

  NM.addField = (def) => {
    if (typeof m === "undefined" || !Array.isArray(m.fieldUpgrades) || m.fieldUpgrades.some((f) => f.name === def.name)) return;
    const f = Object.assign({}, def);
    if (!f.descriptionFunction) f.descriptionFunction = () => f.description;
    m.fieldUpgrades.push(f);
  };
  NM.removeField = (name) => {
    if (typeof m === "undefined" || !Array.isArray(m.fieldUpgrades)) return;
    const i = m.fieldUpgrades.findIndex((f) => f.name === name);
    if (i < 0) return;
    const f = m.fieldUpgrades[i];
    if (f && f.isNativeModField) {
      if (m.fieldMode === i) m.setField(0);
      return;
    }
    if (m.fieldMode === i) {
      try { f.onExit && f.onExit(); } catch (e) {}
      m.setField(0);
    }
    m.fieldUpgrades.splice(i, 1);
    if (m.fieldMode > i) m.fieldMode--;
  };
  NM.fieldOn = (name) => typeof m !== "undefined" && m.fieldUpgrades[m.fieldMode] && m.fieldUpgrades[m.fieldMode].name === name;
  NM.equipField = (name) => {
    if (typeof m === "undefined") return;
    const i = m.fieldUpgrades.findIndex((f) => f.name === name);
    if (i >= 0) m.setField(i);
  };
  NM.fieldBase = (active, onInactive) => {
    if (typeof m === "undefined") return;
    if (m.isHolding) {
      m.drawHold && m.drawHold(m.holdingTarget);
      m.holding && m.holding();
      m.throwBlock && m.throwBlock();
    } else if (typeof input !== "undefined" && input.field && m.fieldCDcycle < m.cycle) {
      m.grabPowerUp && m.grabPowerUp();
      m.lookForBlock && m.lookForBlock();
      active();
    } else if (typeof input !== "undefined" && input.pickup && m.fieldCDcycle < m.cycle) {
      m.lookForBlock && m.lookForBlock();
      onInactive && onInactive();
    } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) {
      m.pickUp && m.pickUp();
    } else {
      m.holdingTarget = null;
      onInactive && onInactive();
    }
    m.drawRegenEnergy && m.drawRegenEnergy();
  };

  NM.shoot = (o) => {
    const p = Object.assign(
      {
        x: typeof m !== "undefined" ? m.pos.x : 0,
        y: typeof m !== "undefined" ? m.pos.y : 0,
        vx: 0,
        vy: 0,
        r: 4,
        dmg: 1,
        life: 120,
        pierce: 0,
        knock: 0,
        g: 0,
        color: "#000",
        len: 0.6,
        hit: new Set(),
      },
      o
    );
    const spdMult =
      root.ngonTechClasses && typeof root.ngonTechClasses.getBulletSpeedMult === "function" ? root.ngonTechClasses.getBulletSpeedMult() : 1;
    if (spdMult !== 1) {
      if (Number.isFinite(p.vx)) p.vx *= spdMult;
      if (Number.isFinite(p.vy)) p.vy *= spdMult;
    }
    return NM.proj.push(p);
  };
  NM._updateProj = () => {
    const list = NM.proj,
      mobsList = NM.mobs();
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      const steps = Math.max(1, Math.ceil(Math.hypot(p.vx, p.vy) / 12));
      let dead = false;
      for (let s = 0; s < steps && !dead; s++) {
        p.x += p.vx / steps;
        p.y += p.vy / steps;
        if (NM.isWall(p.x, p.y)) {
          dead = true;
          break;
        }
        for (const mb of mobsList) {
          if (!mb.alive || p.hit.has(mb)) continue;
          if (Math.hypot(mb.position.x - p.x, mb.position.y - p.y) < mb.radius + p.r) {
            p.hit.add(mb);
            NM.hitMob(mb, p.dmg, p.knock ? { x: p.vx * p.knock, y: p.vy * p.knock } : null, { elemental: true, where: { x: p.x, y: p.y } });
            if (p.pierce-- <= 0) {
              dead = true;
              break;
            }
          }
        }
      }
      p.vy += p.g;
      if (--p.life <= 0) dead = true;
      if (dead) list.splice(i, 1);
    }
  };
  NM._drawProj = () => {
    if (typeof ctx === "undefined") return;
    for (const p of NM.proj) {
      ctx.beginPath();
      ctx.moveTo(p.x - p.vx * p.len, p.y - p.vy * p.len);
      ctx.lineTo(p.x, p.y);
      ctx.lineWidth = p.r * 2;
      ctx.lineCap = "round";
      ctx.strokeStyle = p.color;
      ctx.stroke();
    }
  };

  /* --------------------------------------------------- persistence & config */
  const REMOVED_LEGACY_MOD_IDS = new Set([
    "sp_minimap", "stopwatch", "fps", "hpbars", "dmgnums",
    "aim", "gamepad",
    "god", "infammo", "infenergy", "rapid", "gravity", "speed", "sandbox",
    "crosshair",
  ]);
  const LEGACY_UTIL_MOD_SNAPSHOT = {};
  let saved = {};
  let localSaved = {};
  let hasSavedPacks = false;
  let hasLocalPacks = false;
  try {
    const rawV2 = typeof localStorage !== "undefined" ? localStorage.getItem(STORE) : null;
    if (rawV2) {
      saved = JSON.parse(rawV2) || {};
      hasSavedPacks = !!(saved && saved._packs);
    } else if (typeof localStorage !== "undefined") {
      const legacy = JSON.parse(localStorage.getItem(LEGACY_STORE) || "null");
      if (legacy && typeof legacy === "object") {
        for (const [k, v] of Object.entries(legacy)) {
          if (k !== "_packs" && v && typeof v === "object" && v.cfg) saved[k] = { sel: false, cfg: v.cfg };
        }
      }
    }
  } catch (e) {}
  for (const utilId of ["stopwatch", "aim", "gamepad"]) {
    if (saved && saved[utilId] && typeof saved[utilId] === "object") {
      LEGACY_UTIL_MOD_SNAPSHOT[utilId] = saved[utilId];
    }
  }
  NM._legacyUtilMigration = LEGACY_UTIL_MOD_SNAPSHOT;
  for (const deadId of REMOVED_LEGACY_MOD_IDS) {
    if (saved && deadId in saved) delete saved[deadId];
  }
  try {
    const rawLocal = typeof localStorage !== "undefined" ? localStorage.getItem(LOCAL_STORE) : null;
    if (rawLocal) {
      localSaved = JSON.parse(rawLocal) || {};
      hasLocalPacks = !!(localSaved && localSaved._packs);
    }
  } catch (e) {}

  NM.isInMatch = () =>
    !!(
      NM.running ||
      (typeof simulation !== "undefined" && !simulation.onTitlePage) ||
      (root.ngonMP && root.ngonMP.S && root.ngonMP.S.inGame)
    );
  NM.isGuestLocked = () =>
    !!(
      root.ngonMP &&
      root.ngonMP.S &&
      !root.ngonMP.S.solo &&
      typeof root.ngonMP.getPeers === "function" &&
      root.ngonMP.getPeers().length > 0 &&
      !root.ngonMP.S.isHost
    );
  NM._syncOut = () => {
    try {
      if (NM._applyingRemote || NM.isGuestLocked()) return;
      if (root.ngonMP && typeof root.ngonMP.broadcastModConfig === "function") {
        root.ngonMP.broadcastModConfig();
      }
    } catch (e) {}
  };
  NM.save = (opts = {}) => {
    try {
      if (typeof localStorage === "undefined") return;
      const localObj = { _packs: {} };
      for (const mod of NM.mods) if (mod.localOnly) localObj[mod.id] = { sel: !!mod.sel, cfg: mod.cfg };
      for (const pack of NM.packs) if (pack.localOnly) localObj._packs[pack.id] = { sel: !!pack.sel, disabled: Array.from(pack.disabled) };
      localStorage.setItem(LOCAL_STORE, JSON.stringify(localObj));
      if (opts.localOnlyOnly) return;
      if (NM._applyingRemote || NM.isGuestLocked()) return;
      const o = { _packs: {} };
      for (const mod of NM.mods) if (!mod.localOnly) o[mod.id] = { sel: !!mod.sel, cfg: mod.cfg };
      for (const pack of NM.packs) if (!pack.localOnly) o._packs[pack.id] = { sel: !!pack.sel, disabled: Array.from(pack.disabled) };
      localStorage.setItem(STORE, JSON.stringify(o));
    } catch (e) {}
  };

  NM._defaults = (mod) => {
    const c = {};
    for (const [k, s] of Object.entries(mod.settings || {})) if (s.type !== "button") c[k] = s.def;
    return c;
  };
  NM._run = (mod, fn, ...a) => {
    try {
      return mod[fn].call(mod, mod.cfg, ...a);
    } catch (e) {
      mod.err = (mod.err || 0) + 1;
      console.warn("[mod menu]", mod.id, fn, e);
      if (mod.err > 20) {
        NM.setOn(mod.id, false, true);
        NM.toast && NM.toast(`${mod.name} was turned off after repeated errors: ${e.message}`, true);
      }
    }
  };

  NM.register = (def) => {
    const existing = NM.byId[def.id];
    if (existing) {
      // Merge lifecycle hooks & settings cleanly without losing pre-registered sel/cfg
      if (def.name && !existing.name) existing.name = def.name;
      if (def.desc && !existing.desc) existing.desc = def.desc;
      if (def.src && !existing.src) existing.src = def.src;
      if (def.localOnly) existing.localOnly = true;
      if (def.settings) existing.settings = Object.assign({}, existing.settings, def.settings);
      if (def.conflicts) {
        for (const cid of def.conflicts) if (!existing.conflicts.includes(cid)) existing.conflicts.push(cid);
      }
      if (def.equip) existing.equip = def.equip;
      if (def.s && !Object.keys(existing.s || {}).length) existing.s = def.s;
      for (const fn of ["onEnable", "onDisable", "tick", "draw", "hud", "look", "poll", "onLevel", "onSettings", "onSelect"]) {
        if (typeof def[fn] === "function") existing[fn] = def[fn];
      }
      const nextDefaults = NM._defaults(existing);
      const mergedCfg = Object.assign(nextDefaults, existing.cfg);
      const sv = existing.localOnly ? (localSaved[existing.id] || saved[existing.id]) : saved[existing.id];
      if (sv && sv.cfg) for (const k in sv.cfg) if (k in mergedCfg) mergedCfg[k] = sv.cfg[k];
      existing.cfg = mergedCfg;
      if (existing.gunName) NM.byGunName[existing.gunName] = existing;
      if (existing.fieldName) NM.byFieldName[existing.fieldName] = existing;
      return existing;
    }

    const mod = Object.assign({ settings: {}, conflicts: [], on: false, err: 0, s: {} }, def);
    mod.cfg = NM._defaults(mod);
    const sv = mod.localOnly ? (localSaved[mod.id] || saved[mod.id]) : saved[mod.id];
    if (sv && sv.cfg) for (const k in sv.cfg) if (k in mod.cfg) mod.cfg[k] = sv.cfg[k];
    mod.sel = !!(sv && (sv.sel || sv.on));
    NM.mods.push(mod);
    NM.byId[mod.id] = mod;
    if (mod.gunName) NM.byGunName[mod.gunName] = mod;
    if (mod.fieldName) NM.byFieldName[mod.fieldName] = mod;
    return mod;
  };

  NM.setOn = (id, on, quiet) => {
    const mod = NM.byId[id];
    if (!mod || mod.on === on) return;
    if (on) {
      if (mod.needsTech && !hasTech()) {
        NM.toast && NM.toast(`${mod.name} needs a version of n-gon with tech`, true);
        return;
      }
      for (const cid of mod.conflicts) {
        const o = NM.byId[cid];
        if (o && o.on) {
          NM.setOn(cid, false, true);
          NM.toast && NM.toast(`Turned off ${o.name} because it conflicts with ${mod.name}`);
        }
      }
      try {
        mod.s = {};
        mod.err = 0;
        mod.onEnable && mod.onEnable.call(mod, mod.cfg);
        mod.on = true;
      } catch (e) {
        console.error(e);
        try { mod.onDisable && mod.onDisable.call(mod, mod.cfg); } catch (_) {}
        mod.on = false;
        NM.toast && NM.toast(`${mod.name} could not start: ${e.message}`, true);
      }
    } else {
      try { mod.onDisable && mod.onDisable.call(mod, mod.cfg); } catch (e) { console.error(e); }
      mod.on = false;
    }
    NM.active = NM.mods.filter((x) => x.on);
    if (!quiet && NM.toast) NM.toast(`${mod.name} ${mod.on ? "on" : "off"}`);
    if (!NM._applyingRemote) NM.save({ localOnlyOnly: !!mod.localOnly });
    NM.render && NM.render();
  };

  NM.select = (id, sel, quiet) => {
    const mod = NM.byId[id];
    if (!mod) return;
    if (!mod.localOnly && NM.isGuestLocked() && !NM._applyingRemote) {
      if (!quiet && NM.toast) NM.toast("Only the host can change mods in multiplayer", true);
      return;
    }
    if (mod.sel === sel) return;
    if (sel) {
      for (const cid of mod.conflicts) {
        const o = NM.byId[cid];
        if (o && o.sel) {
          NM.select(cid, false, true);
          if (NM.toast) NM.toast(`Unselected ${o.name} because it conflicts with ${mod.name}`);
        }
      }
    }
    mod.sel = sel;
    if (mod.onSelect) NM._run(mod, "onSelect", sel);
    if (NM.running) NM.setOn(id, sel, true);
    if (!quiet && NM.toast) NM.toast(`${mod.name} ${sel ? "selected" : "unselected"}${NM.running ? "" : sel ? ". It turns on when you start a run" : ""}`);
    if (!NM._applyingRemote) NM.save({ localOnlyOnly: !!mod.localOnly });
    NM.render && NM.render();
    if (!quiet && !mod.localOnly) NM._syncOut();
  };

  NM.altDown = () => !NM.isWeaponsLocked() && !!(typeof input !== "undefined" && input.altFire);
  NM.altJustPressed = () => !NM.isWeaponsLocked() && !!(NM._curAlt && !NM._prevAlt);
  NM.myPeerId = () => (root.ngonMP && root.ngonMP.S && root.ngonMP.S.id) || null;
  NM.peers = () => {
    if (!root.ngonMP || !root.ngonMP.S || !root.ngonMP.S.inGame || root.ngonMP.S.solo) return [];
    if (typeof root.ngonMP.getPeers !== "function") return [];
    const out = [];
    for (const p of root.ngonMP.getPeers()) {
      if (!p || !p.alive || p.dead) continue;
      const g = root.ngonMP.ghosts && root.ngonMP.ghosts.get ? root.ngonMP.ghosts.get(p.id) : null;
      const pos = (g && g.position) || p.cur;
      if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) continue;
      out.push({
        id: p.id,
        name: p.name || "ally",
        paused: !!p.paused,
        position: { x: pos.x, y: pos.y },
        velocity: {
          x: (g && g.velocity && g.velocity.x) || (p.cur && p.cur.vx) || 0,
          y: (g && g.velocity && g.velocity.y) || (p.cur && p.cur.vy) || 0,
        },
        radius: 30,
        isPeerAnchor: true,
        alive: true,
      });
    }
    return out;
  };
  NM.tetherPullPeer = (peerId, fx, fy) => {
    if (!peerId) return;
    mpEmit("tetherPull", { to: peerId, fx: +Number(fx || 0).toFixed(2), fy: +Number(fy || 0).toFixed(2) });
  };

  NM.applySelection = () => {
    if (NM.isOpen && NM.isOpen()) NM.close();
    NM.running = true;
    NM._wc = -1;
    NM._prevAlt = false;
    NM._curAlt = false;
    NM.proj.length = 0;
    for (const mod of NM.mods) if (mod.on) NM.setOn(mod.id, false, true);
    let n = 0;
    for (const mod of NM.mods) {
      if (mod.sel) {
        NM.setOn(mod.id, true, true);
        if (mod.on) n++;
      }
    }
    if (n) NM.log(`<em>//${n} mod${n > 1 ? "s" : ""} on</em>`);
    NM.render && NM.render();
  };

  NM.teardown = () => {
    NM.running = false;
    NM._wc = -1;
    NM._prevAlt = false;
    NM._curAlt = false;
    for (const mod of NM.mods) if (mod.on) NM.setOn(mod.id, false, true);
    NM.proj.length = 0;
    NM.render && NM.render();
  };

  NM.levelName = () => {
    try {
      const n = level.levels[level.onLevel];
      return typeof n === "string" ? n : `level ${level.onLevel}`;
    } catch (e) {
      return "level";
    }
  };
  NM.press = (code, key) => {
    NM._synth = true;
    try {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { code, key: key || "", bubbles: true }));
      document.body.dispatchEvent(new KeyboardEvent("keyup", { code, key: key || "", bubbles: true }));
    } finally {
      NM._synth = false;
    }
  };

  /* --------------------------------------------------- core game query APIs */
  NM.isEnabled = (id) => !!(NM.byId[id] && NM.byId[id].sel);
  NM.isWeaponEnabled = (idOrGunName) => {
    const mod = NM.byId[idOrGunName] || NM.byGunName[idOrGunName];
    return !!(mod && mod.sel);
  };
  NM.isBaseAltFireEnabled = () => !!(NM.byId.base_altfire && NM.byId.base_altfire.sel);
  NM.isFieldEnabled = (idOrFieldName) => {
    const mod = NM.byId[idOrFieldName] || NM.byFieldName[idOrFieldName];
    return !!(mod && mod.sel);
  };
  NM.getFieldCfg = (idOrFieldName) => {
    const mod = NM.byId[idOrFieldName] || NM.byFieldName[idOrFieldName];
    return (mod && mod.cfg) || {};
  };
  NM.isTechModuleEnabled = (id) => !!(NM.byId[id] && NM.byId[id].sel);
  NM.isTechPackItemEnabled = (keyOrTechName) => {
    const tp = NM.byId.techpack;
    if (!tp || !tp.sel) return false;
    const item = NM.TECH_PACK_ITEMS.find((p) => p[0] === keyOrTechName || p[3] === keyOrTechName);
    const key = item ? item[3] : keyOrTechName;
    return tp.cfg[key] !== false;
  };
  NM.getTechPackDmgScale = () => {
    const tp = NM.byId.techpack;
    return (tp && tp.cfg && Number(tp.cfg.dmg)) || 1;
  };
  NM.getTechCfg = (id) => (NM.byId[id] && NM.byId[id].cfg) || {};
  NM.isNewMobsEnabled = () => !!(NM.byId.new_mobs && NM.byId.new_mobs.sel);
  NM.isMobRoleEnabled = (role) => {
    const mod = NM.byId.new_mobs;
    return !!(mod && mod.sel && mod.cfg[role] !== false);
  };
  NM.getMobSwapChance = () => {
    const mod = NM.byId.new_mobs;
    const pct = mod && mod.cfg && Number.isFinite(mod.cfg.chance) ? mod.cfg.chance : 25;
    return Math.max(0.05, Math.min(1, pct / 100));
  };
  NM.isCoopBossEnabled = () => {
    const mod = NM.byId.coop_bosses;
    if (!mod || !mod.sel) return false;
    return NM.BOSS_ITEMS.some(([id]) => mod.cfg[id] !== false);
  };
  NM.isBossEnabled = (bossType) => {
    const mod = NM.byId.coop_bosses;
    return !!(mod && mod.sel && mod.cfg[bossType] !== false);
  };
  NM.getNewBossRate = () => {
    const mod = NM.byId.coop_bosses;
    const pct = mod && mod.cfg && Number.isFinite(mod.cfg.bossRate) ? mod.cfg.bossRate : 35;
    return Math.max(0.15, Math.min(1, pct / 100));
  };
  NM.getBossSyncConfig = () => {
    const mod = NM.byId.coop_bosses;
    return {
      syncWindowMs: (mod && mod.cfg && Number(mod.cfg.syncWindowMs)) || 900,
      phaseThreshold: (mod && mod.cfg && Number(mod.cfg.phaseThreshold)) || 2,
      bossRate: NM.getNewBossRate(),
    };
  };
  NM.isClassesEnabled = () => {
    const mod = NM.byId.class_skins;
    if (!mod || !mod.sel) return false;
    return NM.CLASS_ITEMS.some(([, , , key]) => mod.cfg[key] !== false);
  };
  NM.isClassEnabled = (classId) => {
    const mod = NM.byId.class_skins;
    if (!mod) return true;
    const item = NM.CLASS_ITEMS.find((c) => c[0] === classId || c[3] === classId);
    const key = item ? item[3] : `cls_${classId}`;
    return !mod.cfg || mod.cfg[key] !== false;
  };
  NM.getEnabledClasses = () => {
    if (!NM.isClassesEnabled()) return [];
    return NM.CLASS_ITEMS.filter(([id]) => NM.isClassEnabled(id)).map(([id]) => id);
  };
  NM.getPresetClass = () => {
    const mod = NM.byId.class_skins;
    if (!mod || !mod.sel) return "none";
    const preset = (mod.cfg && mod.cfg.presetClass) || "none";
    if (preset === "none") return "none";
    return NM.isClassEnabled(preset) ? preset : "none";
  };

  /* --------------------------------------------------- pre-registered core gameplay mods */
  NM.TECH_PACK_ITEMS = [
    ["nanite regeneration", "<strong class='color-h'>heal</strong> <strong>1%</strong> of max health each second", 3, "t_nanite", "Nanite Regeneration"],
    ["static discharge", "periodically <strong>zap</strong> and <strong>stun</strong> nearby visible mobs<br>more copies zap more targets faster", 3, "t_static", "Static Discharge"],
    ["orbital shards", "<strong>2</strong> blades orbit you, cutting mobs and chipping bullets", 3, "t_shards", "Orbital Shards"],
    ["kinetic boots", "landing fast on a mob slams it with a <strong>shockwave</strong> and bounces you up", 1, "t_boots", "Kinetic Boots"],
    ["momentum battery", "moving fast generates <strong class='color-f'>energy</strong>", 1, "t_battery", "Momentum Battery"],
  ];

  NM.CLASS_ITEMS = [
    ["glass_cannon", "Glass Cannon", "Stats: 35% Max HP, +165% Damage, +8% Move Speed", "cls_glass_cannon", "Burst Class"],
    ["drone_swarm", "Swarm of Drones", "Swarm: Weapons disabled · 7 bots with +45% DMG/RoF & +25% Speed/Range", "cls_drone_swarm", "Swarm Class"],
    ["tank", "Tank", "Passive: Heavy Plating (25% DR, -15% Speed) · Field: Transform morph · Kit: Cannon, Treads, Barrage, Siege Mode · Diff: +10%", "cls_tank", "Armor Morph"],
    ["vampire", "Vampire", "Siphon: Lifesteals 3.5% of damage dealt, +15% Damage, -20% Max HP", "cls_vampire", "Siphon Class"],
    ["ghost", "Ghost", "Evade: 28% Pre-Hit Phase Dodge, +18% Move Speed, Spectral Alpha", "cls_ghost", "Evade Class"],
    ["gambler", "Gambler", "Crit: Per-hit 0.5x to 2.8x roll readouts, golden jackpots & lucky drops", "cls_gambler", "Crit Class"],
    ["sniper", "Sniper", "Range: +75% Bullet Speed & up to +90% Long-Range Damage", "cls_sniper", "Range Class"],
    ["medic", "Medic", "Support: 1.1s Ally Revives & AoE Healing/Energy Pulse Ring (320px)", "cls_medic", "Support Class"],
    ["gojo", "Gojo", "Passive: Six Eyes (0.6x energy cost) · Field: Infinity · Kit: Red, Blue, Hollow Purple, Unlimited Void · Diff: +40%/+35%", "cls_gojo", "Special Grade"],
    ["saitama", "Saitama", "Passives: Too strong (+25% Diff) & Hero Hobby (+45% Regen, -60% KB, 75% HP) · Field: Casual Dodge · Kit: Normal/Consecutive/Serious Punch, Serious Sneeze", "cls_saitama", "One-Punch"],
    ["hakari", "Hakari", "Passive: Gambler's Luck · Field: Shutter Gate · Kit: Pachinko Ball, Slot Spin, Riichi Reach, Idle Death Gamble · Diff: +10%", "cls_hakari", "Fever Class"],
    ["magnus", "Magnus Carlsen", "Passive: Calculation · Field: Positional Play · Kit: Knight's & Baby Magnus Gambit, Bishop, Rook, Checkmate · Diff: +10%", "cls_magnus", "Grandmaster"],
    ["jayden", "Jayden Angulo", "Passives: I'm not playing chess! (+75% Diff) & Easily Distracted · Field: Chess Obsession · Kit: Stop Distracting Me!, Fork, Stalemate, \"I hate chess\"", "cls_jayden", "Chaos Chess"],
    ["goku", "Goku", "Passives: Balanced Martial Artist (+20% Diff, 1.45x Ki Regen, 1.5x Max/Start Energy) · Field: Ki Ascension (SSJ1–UI) · Kit: Ki Blast, Kamehameha, Instant Transmission, Spirit Bomb", "cls_goku", "Saiyan Ki"],
  ];

  NM.BOSS_ITEMS = [
    ["chronoWardenBoss", "Time Keeper (time dilation & chrono-bombs)"],
    ["prismArchitectBoss", "Prism Splitter (triple splitting lasers)"],
    ["magnetSovereignBoss", "Magnet Manipulator (magnetic pull/repel shockwaves)"],
    ["swarmNexusBoss", "Drone Hive (webbing drones & swarm bombers)"],
  ];

  const CORE_WEAPONS = [
    { id: "sword", gunName: "sword", name: "Sword", src: "n-scythe", desc: "Swing a sharp blade that lifesteals and deflects bullets. Right-click spins a 360° Blade Parry." },
    { id: "scythe", gunName: "scythe", name: "Scythe", src: "n-scythe", desc: "Throw returning crescent scythes that shred mobs. Right-click triggers Whip Recall." },
    { id: "spear", gunName: "spear", name: "Spear", src: "n-scythe", desc: "3-hit sweeping phalanx polearm combo. Right-click performs a Shield Sweep & 3-spear volley." },
    { id: "rebar", gunName: "rebar", name: "Rebar", src: "c-gon", desc: "Superheated rods that drag mobs into walls & link electric pin grids. Right-click triggers magnetic yank & shrapnel." },
    { id: "blast", gunName: "blast", name: "Blast", src: "c-gon", desc: "Discharge a wide concussive shockwave that reflects enemy fire. Right-click emits a 360° nova." },
    { id: "flank", gunName: "flank", name: "Flank", src: "c-gon", desc: "Forward flechette burst with thruster backblast dash & rear casings. Right-click fires a curved pincer volley." },
    { id: "sniper", gunName: "sniper", name: "Sniper", src: "n-gon enhanced", desc: "Hold fire to paint weakpoint locks & fire a Mach sabot. Right-click fires a banked ricochet snap shot." },
    { id: "portal", gunName: "portal gun", name: "Portal Gun", src: "kgurchiek", desc: "Fire linked Cyan (left-click) and Orange (right-click) spatial portals onto walls." },
    { id: "ferro", gunName: "ferrofluid", name: "Ferrofluid", src: "n-scythe", desc: "Command an orbiting magnetic ferrofluid swarm. Right-click fires magnetized Iron Spike Nova." },
    { id: "rail_arc", gunName: "rail arc", name: "Rail Arc", src: "Community Original", desc: "High-voltage arc carbine leaping between foes. Right-click emits a 240px Overload Pulse." },
    { id: "glaive", gunName: "glaive", name: "Glaive", src: "Community Original", desc: "Bouncing gravity disc with clean wall ricochet. Right-click activates Gravity Recall & suction wells." },
    { id: "cryo_lance", gunName: "frost lance", name: "Frost Lance", src: "Community Original", desc: "Melee glacial lance that thrusts forward to freeze enemies and shatter chilled foes. Right-click performs a Glacial Lunge." },
    { id: "plasma_whip", gunName: "plasma whip", name: "Plasma Whip", src: "Community Original", desc: "Snap a flexible Bezier plasma lash with a high-crit tip crack. Right-click performs a Snap Yank hook." },
    { id: "chrono_crossbow", gunName: "crossbow", name: "Crossbow", src: "Community Original", desc: "Long-range temporal crossbow launching fast bolts that deploy slow-time implosion domes. Right-click collapses all domes immediately." },
    { id: "nanite_swarm", gunName: "nanite", name: "Nanite", src: "Community Original", desc: "Spray aerosol clouds of micro-drones linking nearby foes. Right-click detonates active infections." },
    { id: "resonator", gunName: "resonator", name: "Resonator", src: "Community Original", desc: "Project standing acoustic wave nodes that amplify resonance. Right-click pulses a Harmonic Ring." },
    { id: "vortex_cannon", gunName: "vortex", name: "Vortex", src: "Community Original", desc: "Fires spinning vacuum rings that pull mobs and absorb bullets. Right-click triggers Reverse Polarity." },
    { id: "prism_caster", gunName: "prism", name: "Prism", src: "Community Original", desc: "Deploy optical prisms (right-click or crouch+fire) and split beams into triple spectral rays." },
    { id: "magma_mortar", gunName: "magma", name: "Magma", src: "Community Original", desc: "Lob bouncing basalt bombs that leave magma pools. Right-click triggers mid-flight Airburst." },
    { id: "needle_carbine", gunName: "needler", name: "Needler", src: "Community Original", desc: "Rapid crystalline needle driver; 5 needles trigger Supercombine. Right-click force-detonates embedded needles." },
    { id: "bio_tether", gunName: "tether", name: "Tether", src: "Community Original", desc: "Left-click fires Side A (emerald), right-click fires Side B (cyan). Slams mobs & blocks together; pulls allies safely without damage." },
    { id: "quantum_scatter", gunName: "scattergun", name: "Scattergun", src: "Community Original", desc: "Fires probability quanta that collapse on impact. Right-click fires a guaranteed Collapsed Hyperslug." },
    { id: "chain_flail", gunName: "flail", name: "Flail", src: "Community Original", desc: "Physics flail spun with mouse to deflect bullets & snapped outward. Right-click performs an Anchor Spin Slam." },
    { id: "chain_lightning", gunName: "chain lightning", name: "Chain Lightning", src: "Community Original", desc: "Fires arcing lightning that jumps between nearby mobs while draining energy. Right-click plants a Tesla Surge Node." },
    { id: "black_hole_launcher", gunName: "black hole launcher", name: "Black Hole Launcher", src: "Community Original", desc: "Fires gravity singularities that pull in blocks, enemy bullets, and mobs before collapsing. Right-click collapses early." },
    { id: "turret_deployer", gunName: "turret deployer", name: "Turret Deployer", src: "Community Original", desc: "Deploys short-lived autonomous ally turrets that shoot visible mobs. Right-click overcharges active turrets." },
    { id: "blueprint_gun", gunName: "blueprint gun", name: "Blueprint Gun", src: "Community Original", desc: "Fabricates temporary solid platforms or vertical walls in midair. Right-click toggles Platform / Wall orientation." },
    { id: "flamethrower", gunName: "flamethrower", name: "Flamethrower", src: "Community Original", desc: "Sprays blazing streams that ignite mobs and blocks, spreading fire to nearby targets. Right-click unleashes an Airblast." },
    { id: "summon_gun", gunName: "summon gun", name: "Summon Gun", src: "Community Original", desc: "Summons temporary combat sentinels that hunt mobs autonomously. Right-click rallies all sentinels to charge." },
    { id: "magnet_gun", gunName: "magnet gun", name: "Magnet Gun", src: "Community Original", desc: "Pulls nearby dynamic blocks into a magnetic cluster and launches them cleanly at mobs. Right-click fires a Magnet Pulse." },
    { id: "straw_doll", gunName: "straw doll", name: "Straw Doll", src: "Cursed Technique", desc: "Hammer cursed nails into enemies and walls. Right-click triggers Hairpin & Resonance to erupt barbed spatial spikes from every pinned nail." },
    { id: "divergent_fist", gunName: "divergent fist", name: "Divergent Fist", src: "Cursed Technique", desc: "Extended-reach strike fueled by blue cursed energy. Right-click delivers a second cursed impact — time it right as the spark cues for Black Flash." },
    { id: "piercing_blood", gunName: "piercing blood", name: "Piercing Blood", src: "Cursed Technique", desc: "Hold to compress blood at your palms and release a supersonic crimson beam. Right-click activates Flowing Red Scale overdrive." },
    { id: "cursed_speech", gunName: "cursed speech", name: "Cursed Speech", src: "Cursed Technique", desc: "Command \"Don't Move\" to freeze enemies trembling in place. Right-click commands \"Blast Away\" to hurl foes with wall-crush impact." },
    { id: "boogie_woogie", gunName: "boogie woogie", name: "Boogie Woogie", src: "Cursed Technique", desc: "Clap to swap places with aimed enemies, blocks, or debris. Right-click swaps two targets or hurls cursed debris stones into the arena." },
  ];
  for (const w of CORE_WEAPONS) {
    NM.register({
      id: w.id,
      name: w.name,
      gunName: w.gunName,
      cat: "weapons",
      src: w.src,
      desc: w.desc,
      settings: {},
      equip: { gun: w.gunName },
      onDisable() {
        if (typeof b !== "undefined" && typeof b.removeGun === "function") b.removeGun(w.gunName);
        if (typeof b !== "undefined" && Array.isArray(b.guns)) {
          const gun = b.guns.find((g) => g.name === w.gunName);
          if (gun && typeof gun.onClear === "function") gun.onClear({ refund: false });
        }
        if (typeof tech !== "undefined" && Array.isArray(tech.tech) && typeof tech.removeTech === "function") {
          for (let i = tech.tech.length - 1; i >= 0; i--) {
            if (tech.tech[i].requires === w.gunName && tech.tech[i].count > 0) {
              tech.removeTech(i, false);
            }
          }
        }
      },
    });
  }

  NM.register({
    id: "base_altfire",
    name: "Alt Fire (Base Weapons)",
    cat: "weapons",
    src: "Base Arsenal",
    desc: "Adds right-click / Alt Fire secondary abilities to all 12 core n-gon guns (slugs, tractor waves, micro-rockets, remote detonation, and more).",
    settings: {},
  });

  const CORE_FIELDS = [
    {
      id: "tachyon",
      fieldName: "tachyonic field",
      name: "Tachyonic Field",
      src: "n-scythe",
      desc: "Warp dash toward your cursor with cyan afterimages that shred nearby mobs, cleave walls, and clear incoming fire.",
      settings: { power: { type: "range", label: "Dash force", min: 0.7, max: 1.8, step: 0.1, def: 1 } },
    },
    {
      id: "singularity",
      fieldName: "singularity field",
      name: "Singularity Field",
      src: "Community Original",
      desc: "Deploy a lingering 4.5s gravity well that clusters enemies, blocks, and bullets while leaving you free to fight.",
      settings: { strength: { type: "range", label: "Pull strength", min: 0.6, max: 1.8, step: 0.1, def: 1 } },
    },
    {
      id: "phase_field",
      fieldName: "phase-shift field",
      name: "Phase-Shift Field",
      src: "Community Original",
      desc: "Ghost-walk cleanly through walls, mobs, and bullets; passing through enemies marks them for 3x ambush damage.",
      settings: {},
    },
    {
      id: "polarity_field",
      fieldName: "polarity field",
      name: "Polarity Field",
      src: "Community Original",
      desc: "Magnetically orbit nearby blocks and debris as a rotating kinetic shield, launching them like a railgun volley on release.",
      settings: {},
    },
    {
      id: "entropy_field",
      fieldName: "entropy field",
      name: "Entropy Field",
      src: "Community Original",
      desc: "Project a 360px corrosive decay beam that strips shields, boosts all damage taken (+35%), and detonates afflicted foes on death.",
      settings: {},
    },
    {
      id: "resonance_field",
      fieldName: "resonance field",
      name: "Resonance Field",
      src: "Community Original",
      desc: "Aimed golden harmonic shield that reflects bullets forward and lets you shoot through it with +35% fire rate and sonic echoes.",
      settings: {},
    },
    {
      id: "stasis_field",
      fieldName: "stasis field",
      name: "Stasis Field",
      src: "Community Original",
      desc: "Drop a 5s Chrono-Dome that freezes enemies and bullets in midair, storing all damage dealt inside for a massive delayed shatter.",
      settings: {},
    },
  ];
  for (const f of CORE_FIELDS) {
    NM.register({
      id: f.id,
      name: f.name,
      fieldName: f.fieldName,
      cat: "fields",
      src: f.src,
      desc: f.desc,
      settings: f.settings,
      equip: { field: f.fieldName },
    });
  }

  NM.register({
    id: "techpack",
    name: "Community Tech Pack",
    cat: "tech",
    src: "built on the addTech helper from landgreen/n-gon #411",
    needsTech: true,
    desc: "Adds 5 tech to the pool: nanite regeneration, static discharge, orbital shards, kinetic boots and momentum battery.",
    settings: {
      dmg: { type: "range", label: "Damage", min: 0.5, max: 3, step: 0.1, def: 1 },
      t_nanite: { type: "toggle", label: "Nanite Regeneration", def: true, hidden: true },
      t_static: { type: "toggle", label: "Static Discharge", def: true, hidden: true },
      t_shards: { type: "toggle", label: "Orbital Shards", def: true, hidden: true },
      t_boots: { type: "toggle", label: "Kinetic Boots", def: true, hidden: true },
      t_battery: { type: "toggle", label: "Momentum Battery", def: true, hidden: true },
    },
    equip: { tech: NM.TECH_PACK_ITEMS.map((p) => p[0]) },
    onSettings() {
      if (typeof tech !== "undefined" && typeof tech.removeModTechs === "function") {
        const disabledNames = NM.TECH_PACK_ITEMS.filter((p) => this.cfg[p[3]] === false).map((p) => p[0]);
        if (disabledNames.length) tech.removeModTechs(disabledNames);
      }
    },
    onDisable() {
      if (typeof tech !== "undefined" && typeof tech.removeModTechs === "function") {
        tech.removeModTechs(NM.TECH_PACK_ITEMS.map((p) => p[0]));
      }
    },
  });

  NM.register({
    id: "mp_tech",
    name: "Multiplayer Tech",
    cat: "tech",
    src: "Squad Synergy Techs",
    needsTech: true,
    desc: "Adds 3 multiplayer squad techs to the pool: Shared Shield, Energy Link, and Squad Strength.",
    settings: {},
    equip: { tech: ["shared shield", "energy link", "squad strength"] },
    onDisable() {
      if (typeof tech !== "undefined") {
        tech.modSquadBonusMult = 1;
        if (tech.modTechState) {
          tech.modTechState.shieldLinks.length = 0;
          tech.modTechState.energyLinks.length = 0;
        }
        if (typeof tech.removeModTechs === "function") {
          tech.removeModTechs(["shared shield", "energy link", "squad strength"]);
        }
      }
    },
  });

  NM.register({
    id: "synergy_tech",
    name: "Synergy Tech",
    cat: "tech",
    src: "Cross-Weapon Combos",
    needsTech: true,
    desc: "Adds cross-weapon combo techs that combine two guns (Nail Gun + Mine, Laser + Prism, Shotgun + Flamethrower, Missiles + Black Hole).",
    settings: {},
    equip: { tech: ["nail gun + mine", "laser + prism", "shotgun + flamethrower", "missiles + black hole"] },
    onDisable() {
      if (typeof tech !== "undefined") {
        if (tech.modTechState) {
          tech.modTechState.synBursts.length = 0;
          tech.modTechState.synBeams.length = 0;
        }
        if (typeof tech.removeModTechs === "function") {
          tech.removeModTechs(["nail gun + mine", "laser + prism", "shotgun + flamethrower", "missiles + black hole"]);
        }
      }
    },
  });

  NM.register({
    id: "chaos_tech",
    name: "Chaos Tech",
    cat: "tech",
    src: "Timed Arsenal Randomizer",
    needsTech: true,
    desc: "Adds Chaos Protocol tech (or Always On toggle): on countdown expiry, randomly swaps your gun, strips old weapon techs, and grants 2-3 techs for the new weapon.",
    settings: {
      alwaysActive: { type: "toggle", label: "Always active (no tech draft needed)", def: false },
      intervalSec: { type: "range", label: "Swap countdown (sec)", min: 10, max: 40, step: 2, def: 22 },
    },
    onEnable(c) {
      if (typeof tech !== "undefined" && tech.modTechState) {
        tech.modTechState.chaosTimerSec = Number(c && c.intervalSec) || 22;
        tech.modTechState.chaosBanner = "";
        tech.modTechState.chaosBannerT = 0;
      }
    },
    onDisable() {
      if (typeof tech !== "undefined") {
        if (tech.modTechState) tech.modTechState.chaosBannerT = 0;
        if (typeof tech.removeModTechs === "function") tech.removeModTechs(["chaos protocol"]);
      }
    },
  });

  NM.register({
    id: "overclock_tech",
    name: "Overclock",
    cat: "tech",
    src: "Thermal Fire-Rate Boost",
    needsTech: true,
    desc: "Increases fire rate by +35% while generating weapon heat. Firing continuously to 100% triggers a brief 1.8s overheat stall.",
    settings: {
      alwaysActive: { type: "toggle", label: "Always active (no tech draft needed)", def: false },
    },
    onEnable() {
      if (typeof tech !== "undefined" && tech.modTechState) {
        tech.modTechState.overclock = { heat: 0, overheated: false, stallLeft: 0 };
      }
    },
    onDisable() {
      if (typeof tech !== "undefined") {
        if (tech.modTechState) tech.modTechState.overclock = { heat: 0, overheated: false, stallLeft: 0 };
        if (typeof tech.removeModTechs === "function") tech.removeModTechs(["overclocked chamber"]);
      }
    },
  });

  NM.register({
    id: "new_mobs",
    name: "Mobs",
    cat: "mobs_plus",
    src: "5 Tactical Enemies",
    desc: "Replaces ~25% of wave spawns 1-for-1 with visually distinct Splitter, Healer, Cloaker, Gun Mimic, or Reflector Brute variants and unique attacks.",
    settings: {
      splitter: { type: "toggle", label: "Splitter (fractured pentagon · splitting shards)", def: true },
      healer: { type: "toggle", label: "Healer (triage cross-prism · siphon rings)", def: true },
      cloaker: { type: "toggle", label: "Cloaker (phantom tri-fin · ricochet lances)", def: true },
      mimic: { type: "toggle", label: "Gun Mimic (prism chameleon · weapon-matched shots)", def: true },
      reflector: { type: "toggle", label: "Reflector Brute (parabolic shield · returning crescents)", def: true },
      chance: { type: "range", label: "Variant spawn rate (%)", min: 10, max: 65, step: 5, def: 25 },
    },
    onDisable() {
      if (typeof mobs !== "undefined" && typeof mobs.onNewMobsDisable === "function") mobs.onNewMobsDisable();
    },
  });

  NM.register({
    id: "coop_bosses",
    name: "Bosses",
    cat: "mobs_plus",
    src: "4 Pool Bosses",
    desc: "Mixes 4 brand-new geometric bosses (Time Keeper, Prism Splitter, Magnet Manipulator, Drone Hive) directly into the normal level boss pool without converting existing bosses.",
    settings: {
      chronoWardenBoss: { type: "toggle", label: "Time Keeper (time dilation & chrono-bombs)", def: true },
      prismArchitectBoss: { type: "toggle", label: "Prism Splitter (triple splitting lasers)", def: true },
      magnetSovereignBoss: { type: "toggle", label: "Magnet Manipulator (magnetic pull/repel shockwaves)", def: true },
      swarmNexusBoss: { type: "toggle", label: "Drone Hive (webbing drones & swarm bombers)", def: true },
      bossRate: { type: "range", label: "New boss pool weight (%)", min: 15, max: 100, step: 5, def: 35 },
    },
    onDisable() {
      if (typeof mobs !== "undefined" && typeof mobs.onCoopBossDisable === "function") mobs.onCoopBossDisable();
    },
  });

  NM.register({
    id: "class_skins",
    name: "Classes",
    cat: "classes",
    src: "14 Playstyle Classes (Max 1)",
    desc: "Spawns a Level-0 Class Selection Orb letting each player pick at most 1 transformative class.",
    settings: {
      cls_glass_cannon: { type: "toggle", label: "Glass Cannon", def: true, hidden: true },
      cls_drone_swarm: { type: "toggle", label: "Swarm of Drones", def: true, hidden: true },
      cls_tank: { type: "toggle", label: "Tank", def: true, hidden: true },
      cls_vampire: { type: "toggle", label: "Vampire", def: true, hidden: true },
      cls_ghost: { type: "toggle", label: "Ghost", def: true, hidden: true },
      cls_gambler: { type: "toggle", label: "Gambler", def: true, hidden: true },
      cls_sniper: { type: "toggle", label: "Sniper", def: true, hidden: true },
      cls_medic: { type: "toggle", label: "Medic", def: true, hidden: true },
      cls_gojo: { type: "toggle", label: "Gojo", def: true, hidden: true },
      cls_saitama: { type: "toggle", label: "Saitama", def: true, hidden: true },
      cls_hakari: { type: "toggle", label: "Hakari", def: true, hidden: true },
      cls_magnus: { type: "toggle", label: "Magnus Carlsen", def: true, hidden: true },
      cls_jayden: { type: "toggle", label: "Jayden Angulo", def: true, hidden: true },
      cls_goku: { type: "toggle", label: "Goku", def: true, hidden: true },
      presetClass: {
        type: "select",
        label: "Lobby Class Override",
        options: ["none", "glass_cannon", "drone_swarm", "tank", "vampire", "ghost", "gambler", "sniper", "medic", "gojo", "saitama", "hakari", "magnus", "jayden", "goku"],
        def: "none",
      },
    },
    onEnable() {
      if (typeof m !== "undefined" && m.classSystem && typeof m.classSystem.onEnable === "function") m.classSystem.onEnable();
    },
    onSettings() {
      if (typeof m !== "undefined" && m.classSystem && typeof m.classSystem.onSettings === "function") m.classSystem.onSettings();
    },
    onDisable() {
      if (typeof m !== "undefined" && m.classSystem && typeof m.classSystem.onDisable === "function") m.classSystem.onDisable();
    },
  });

  NM.register({
    id: "ui_overhaul",
    name: "UI Overhaul",
    cat: "ui",
    src: "Local-Only · 6-Zone HUD & Radar",
    localOnly: true,
    desc: "Replaces the legacy HUD with 6 frosted-slate zones (Teammates, Match Info + Chat, Alerts, Status, 6-Slot Hotbar, Circular Radar Minimap) and a snap-grid Layout Editor.",
    settings: {
      openEditor: {
        type: "button",
        label: "Customize HUD Layout",
        alwaysActive: true,
        close: true,
        run() {
          if (root.ngonUI && typeof root.ngonUI.openLayoutEditor === "function") root.ngonUI.openLayoutEditor();
        },
      },
      idleFade: { type: "toggle", label: "Fade HUD when idle", def: true },
      groupStatusHotbar: { type: "toggle", label: "Group Status + Hotbar when dragging", def: true },
      resetHud: {
        type: "button",
        label: "Reset HUD Positions",
        alwaysActive: true,
        run() {
          if (root.ngonUI && typeof root.ngonUI.resetLayout === "function") root.ngonUI.resetLayout();
        },
      },
    },
    onSelect(c, sel) {
      if (root.ngonUI && typeof root.ngonUI.syncFromMod === "function") {
        root.ngonUI.syncFromMod(!!sel, c);
      }
    },
    onEnable(c) {
      if (root.ngonUI && typeof root.ngonUI.syncFromMod === "function") {
        root.ngonUI.syncFromMod(true, c);
      }
    },
    onSettings(c) {
      if (root.ngonUI && typeof root.ngonUI.syncFromMod === "function") {
        root.ngonUI.syncFromMod(!!NM.byId.ui_overhaul.sel, c);
      }
    },
    onDisable(c) {
      if (root.ngonUI && typeof root.ngonUI.syncFromMod === "function" && NM.byId.ui_overhaul && !NM.byId.ui_overhaul.sel) {
        root.ngonUI.syncFromMod(false, c);
      }
    },
  });

  /* --------------------------------------- immersion & tactical optional mods */
  NM.register({
    id: "death_chunks",
    name: "Better Death Effects",
    cat: "immersion",
    src: "Client-Side FX",
    localOnly: true,
    desc: "Mobs shatter into color- and shape-matched chunks scaled by mob size and killing blow damage.",
    onDisable() { if (root.ngonImmersion) root.ngonImmersion.clearPool("death_chunks"); },
  });
  NM.register({
    id: "bullet_decals",
    name: "Bullet Holes & Scorch Marks",
    cat: "immersion",
    src: "Client-Side FX",
    localOnly: true,
    desc: "Weapons leave bullet holes and explosions leave soot marks on walls that disappear if destructible terrain breaks.",
    onDisable() { if (root.ngonImmersion) root.ngonImmersion.clearPool("bullet_decals"); },
  });
  NM.register({
    id: "blood_goo",
    name: "Persistent Blood / Goo",
    cat: "immersion",
    src: "Client-Side FX",
    localOnly: true,
    desc: "Dead mobs splatter color-matched remains onto nearby floors and walls before slowly fading.",
    onDisable() { if (root.ngonImmersion) root.ngonImmersion.clearPool("blood_goo"); },
  });
  NM.register({
    id: "shell_casings",
    name: "Shell Casings",
    cat: "immersion",
    src: "Client-Side FX",
    localOnly: true,
    desc: "Projectile weapons eject matching brass casings, shotgun hulls, ordnance shells, or energy cells that bounce and settle.",
    onDisable() { if (root.ngonImmersion) root.ngonImmersion.clearPool("shell_casings"); },
  });
  NM.register({
    id: "dynamic_lighting",
    name: "Dynamic Lighting",
    cat: "immersion",
    src: "Client-Side FX",
    localOnly: true,
    desc: "Muzzle flashes and explosions emit subtle additive light blooms scaled by weapon size and damage.",
    onDisable() { if (root.ngonImmersion) root.ngonImmersion.clearPool("dynamic_lighting"); },
  });
  NM.register({
    id: "wind_dust",
    name: "Wind & Ambient Dust",
    cat: "immersion",
    src: "Client-Side FX",
    localOnly: true,
    desc: "Drifting ambient dust motes that swirl around fast movement and scatter from nearby explosions.",
    onDisable() { if (root.ngonImmersion) root.ngonImmersion.clearPool("wind_dust"); },
  });
  NM.register({
    id: "fall_impact",
    name: "Fall Impact",
    cat: "immersion",
    src: "Client-Side FX",
    localOnly: true,
    desc: "Hard landings kick up floor dust and apply a subtle camera shake scaled by landing speed.",
    onDisable() { if (root.ngonImmersion) root.ngonImmersion.clearPool("fall_impact"); },
  });

  NM.register({
    id: "corpse_debris",
    name: "Mob Corpses as Debris",
    cat: "tactical",
    src: "Physics & Cover",
    desc: "Dead mobs become physical bodies you can push, shoot, or use as cover before they fade out.",
  });
  NM.register({
    id: "destructible_walls",
    name: "Destructible Walls",
    cat: "tactical",
    src: "Voronoi Shatter",
    desc: "All weapons crack, chip, and shatter walls with Voronoi debris, impact damage, and 15s regeneration.",
    onEnable() {
      if (root.destructibleTerrain) {
        root.destructibleTerrain.setEnabled(true);
        if (typeof simulation !== "undefined" && !simulation.onTitlePage && typeof map !== "undefined" && map.length) {
          root.destructibleTerrain.initLevel();
        }
      }
    },
    onDisable() {
      if (root.destructibleTerrain) {
        root.destructibleTerrain.reset(true);
      }
    },
  });
  NM.register({
    id: "recoil_knockback",
    name: "Recoil & Knockback",
    cat: "tactical",
    src: "Weapon Feel",
    desc: "Weapons apply tuned backward recoil and impact knockback scaled by damage and projectile size.",
  });

  /* --------------------------------------------------- category packs & standalone cards */
  const PACK_DEFS = [
    {
      id: "more_player_content",
      name: "More Player Content",
      cat: "weapons",
      cats: ["tech", "fields", "weapons", "classes"],
      sections: [
        { id: "tech", title: "Techs" },
        { id: "fields", title: "Fields" },
        { id: "weapons", title: "Weapons" },
        { id: "classes", title: "Classes" },
      ],
      src: "Techs · Fields · Weapons · Classes",
      desc: "Unified player expansion pack containing modded Techs, Fields, Weapons, and Classes — click List to inspect or toggle individual items per section.",
    },
    {
      id: "mobs_plus",
      name: "New Enemy Content",
      cat: "mobs_plus",
      cats: ["mobs_plus"],
      src: "5 Tactical Enemies · 4 Pool Bosses",
      desc: "Enables custom enemy variants across waves and mixes 4 brand-new geometric bosses into the normal level boss pool.",
    },
    {
      id: "immersion_fx",
      name: "Visual Immersion & Effects",
      cat: "immersion",
      cats: ["immersion"],
      localOnly: true,
      src: "Local-Only · 7 Cosmetic Mods",
      desc: "Client-side death chunks, bullet decals & scorch marks, blood/goo splatters, shell casings, dynamic lighting, wind dust, and fall impact.",
    },
    {
      id: "tactical_physics",
      name: "Tactical & Physics Mods",
      cat: "tactical",
      cats: ["tactical"],
      src: "3 Physics & Combat Mods",
      desc: "Voronoi destructible walls, physical mob corpses as cover, and tuned weapon recoil & knockback. (Ping Markers are always enabled on V.)",
    },
    {
      id: "ui_overhaul",
      name: "UI Overhaul",
      cat: "ui",
      standaloneModId: "ui_overhaul",
      localOnly: true,
      src: "Local-Only · 6-Zone HUD",
      desc: "Client-side 6-zone frosted HUD, integrated chat, circular radar minimap, and draggable snap-grid Layout Editor.",
    },
    {
      id: "trail",
      name: "Motion Trail",
      cat: "trail",
      standaloneModId: "trail",
      src: "Cosmetic Effect",
      desc: "Leaves a fading kinetic ribbon trail behind you as you move.",
    },
    {
      id: "skin",
      name: "Skin Painter",
      cat: "skin",
      standaloneModId: "skin",
      src: "Cosmetic Effect",
      desc: "Recolor your player with a fixed custom color or smooth rainbow cycle.",
    },
  ];

  // Legacy pack migration into More Player Content & New Enemy Content
  if (hasSavedPacks && saved._packs) {
    if (saved._packs.bosses_plus) {
      const bp = saved._packs.bosses_plus;
      const mp = (saved._packs.mobs_plus = saved._packs.mobs_plus || { sel: false, disabled: [] });
      if (bp.sel) mp.sel = true;
      else if (!mp.disabled.includes("coop_bosses")) mp.disabled.push("coop_bosses");
      delete saved._packs.bosses_plus;
    }
    const legacyPlayerKeys = ["weapons_plus", "fields_plus", "tech_plus", "classes_plus"];
    if (!saved._packs.more_player_content && legacyPlayerKeys.some((k) => saved._packs[k])) {
      const mergedSel = legacyPlayerKeys.some((k) => saved._packs[k] && saved._packs[k].sel);
      const mergedDisabled = [];
      for (const k of legacyPlayerKeys) {
        const lp = saved._packs[k];
        if (!lp) continue;
        if (lp.sel && Array.isArray(lp.disabled)) {
          for (const d of lp.disabled) if (!mergedDisabled.includes(d)) mergedDisabled.push(d);
        } else if (!lp.sel) {
          if (k === "weapons_plus") {
            for (const w of CORE_WEAPONS) mergedDisabled.push(w.id);
            mergedDisabled.push("base_altfire");
          } else if (k === "fields_plus") {
            for (const f of CORE_FIELDS) mergedDisabled.push(f.id);
          } else if (k === "tech_plus") {
            for (const [, , , key] of NM.TECH_PACK_ITEMS) mergedDisabled.push(key);
            mergedDisabled.push("mp_tech", "synergy_tech", "chaos_tech", "overclock_tech");
          } else if (k === "classes_plus") {
            for (const [, , , key] of NM.CLASS_ITEMS) mergedDisabled.push(key);
          }
        }
      }
      saved._packs.more_player_content = { sel: mergedSel, disabled: mergedDisabled };
    }
    for (const deadPack of ["weapons_plus", "fields_plus", "tech_plus", "classes_plus", "hud_plus", "controls_plus", "cheats_plus", "cosmetic_plus"]) {
      delete saved._packs[deadPack];
    }
  }
  if (localSaved && !localSaved.ui_overhaul && saved && saved.ui_overhaul) {
    localSaved.ui_overhaul = saved.ui_overhaul;
    delete saved.ui_overhaul;
  }

  NM.packs = PACK_DEFS.map((d) => {
    const sp = d.localOnly
      ? (hasLocalPacks && localSaved._packs && localSaved._packs[d.id])
      : (hasSavedPacks && saved._packs && saved._packs[d.id]);
    const p = Object.assign({ sel: false, disabled: new Set() }, d);
    if (sp) {
      p.sel = !!sp.sel;
      p.disabled = new Set(Array.isArray(sp.disabled) ? sp.disabled : []);
    }
    NM.packById[p.id] = p;
    return p;
  });

  const packCats = (pack) => {
    if (pack.standaloneModId) return [];
    if (Array.isArray(pack.cats) && pack.cats.length) return pack.cats;
    return pack.cat ? [pack.cat] : [];
  };
  const packMods = (pack) => {
    if (pack.standaloneModId) {
      const m0 = NM.byId[pack.standaloneModId];
      return m0 ? [m0] : [];
    }
    const cs = packCats(pack);
    return NM.mods.filter((x) => cs.includes(x.cat));
  };
  const packSubItems = (pack) => {
    if (pack.standaloneModId) {
      const mod = NM.byId[pack.standaloneModId];
      return mod ? [{
        kind: "mod",
        id: mod.id,
        section: pack.cat,
        name: mod.name,
        desc: mod.desc,
        src: mod.src,
        checked: !!mod.sel,
        mod,
      }] : [];
    }
    const items = [];
    for (const catId of packCats(pack)) {
      if (catId === "tech") {
        if (NM.byId.techpack) {
          const tp = NM.byId.techpack;
          for (const [techName, techDesc, , key, label] of NM.TECH_PACK_ITEMS) {
            items.push({
              kind: "tech",
              section: "tech",
              id: key,
              name: label,
              desc: techDesc.replace(/<[^>]+>/g, ""),
              src: "Tech",
              checked: tp.sel && tp.cfg[key] !== false,
              mod: tp,
              techName,
            });
          }
        }
        for (const mod of NM.mods.filter((x) => x.cat === "tech" && x.id !== "techpack")) {
          items.push({
            kind: "mod",
            section: "tech",
            id: mod.id,
            name: mod.name,
            desc: mod.desc,
            src: mod.src,
            checked: !!mod.sel,
            mod,
          });
        }
      } else if (catId === "classes") {
        if (NM.byId.class_skins) {
          const csMod = NM.byId.class_skins;
          for (const [cid, cname, cdesc, ckey, csrc] of NM.CLASS_ITEMS) {
            items.push({
              kind: "class",
              section: "classes",
              id: ckey,
              classId: cid,
              name: cname,
              desc: cdesc,
              src: csrc,
              checked: csMod.sel && csMod.cfg[ckey] !== false,
              mod: csMod,
            });
          }
        }
      } else {
        for (const mod of NM.mods.filter((x) => x.cat === catId)) {
          items.push({
            kind: "mod",
            section: catId,
            id: mod.id,
            name: mod.name,
            desc: mod.desc,
            src: mod.src,
            checked: !!mod.sel,
            mod,
          });
        }
      }
    }
    return items;
  };
  NM._packSubItems = packSubItems;

  NM.syncPacksFromMods = () => {
    for (const pack of NM.packs) {
      if (pack.standaloneModId) {
        const mod = NM.byId[pack.standaloneModId];
        pack.sel = !!(mod && mod.sel);
        pack.disabled.clear();
        continue;
      }
      const ms = packMods(pack);
      const cats = packCats(pack);
      const anyOn = ms.some((x) => x.sel);
      pack.sel = anyOn;
      if (anyOn) {
        pack.disabled.clear();
        if (cats.includes("tech")) {
          const tp = NM.byId.techpack;
          if (tp) {
            for (const [, , , key] of NM.TECH_PACK_ITEMS) if (!tp.sel || tp.cfg[key] === false) pack.disabled.add(key);
          }
        }
        if (cats.includes("classes")) {
          const cs = NM.byId.class_skins;
          if (cs) {
            for (const [, , , key] of NM.CLASS_ITEMS) if (!cs.sel || cs.cfg[key] === false) pack.disabled.add(key);
          }
        }
        for (const mod of ms) {
          if (mod.id === "techpack" || mod.id === "class_skins") continue;
          if (!mod.sel) pack.disabled.add(mod.id);
        }
      }
    }
  };

  NM.selectPack = (packId, on, quiet) => {
    const pack = NM.packById[packId];
    if (!pack) return;
    if (!pack.localOnly && NM.isGuestLocked() && !NM._applyingRemote) {
      if (!quiet && NM.toast) NM.toast("Only the host can change mods in multiplayer", true);
      return;
    }
    if (pack.standaloneModId) {
      const mod = NM.byId[pack.standaloneModId];
      if (!mod) return;
      pack.sel = !!on;
      NM.select(mod.id, !!on, quiet);
      return;
    }
    const ms = packMods(pack);
    const cats = packCats(pack);
    pack.sel = !!on;
    const tp = cats.includes("tech") ? NM.byId.techpack : null;
    const cs = cats.includes("classes") ? NM.byId.class_skins : null;
    const otherMods = ms.filter((x) => x.id !== "techpack" && x.id !== "class_skins");

    if (on) {
      const eligibleTp = tp ? NM.TECH_PACK_ITEMS.filter(([, , , k]) => !pack.disabled.has(k)) : [];
      const eligibleCs = cs ? NM.CLASS_ITEMS.filter(([, , , k]) => !pack.disabled.has(k)) : [];
      const eligibleOther = otherMods.filter((x) => !pack.disabled.has(x.id));
      if (!eligibleTp.length && !eligibleCs.length && !eligibleOther.length) pack.disabled.clear();

      if (tp) {
        const anyTpItem = NM.TECH_PACK_ITEMS.some(([, , , k]) => !pack.disabled.has(k));
        for (const [, , , k] of NM.TECH_PACK_ITEMS) tp.cfg[k] = !pack.disabled.has(k);
        NM.select(tp.id, anyTpItem, true);
        if (tp.on && tp.onSettings) tp.onSettings();
      }
      if (cs) {
        const anyCsItem = NM.CLASS_ITEMS.some(([, , , k]) => !pack.disabled.has(k));
        for (const [, , , k] of NM.CLASS_ITEMS) cs.cfg[k] = !pack.disabled.has(k);
        NM.select(cs.id, anyCsItem, true);
        if (cs.on && cs.onSettings) cs.onSettings();
      }
      for (const mod of otherMods) {
        const want = !pack.disabled.has(mod.id);
        const conflictInPack = want && mod.conflicts.some((cid) => ms.some((o) => o.id === cid && o.sel));
        if (conflictInPack) continue;
        if (mod.sel !== want) NM.select(mod.id, want, true);
      }
    } else {
      if (tp && tp.sel) NM.select(tp.id, false, true);
      if (cs && cs.sel) NM.select(cs.id, false, true);
      for (const mod of otherMods) if (mod.sel) NM.select(mod.id, false, true);
    }
    NM.save({ localOnlyOnly: !!pack.localOnly });
    NM.render && NM.render();
    if (!quiet) {
      const activeCount = packSubItems(pack).filter((s) => s.checked).length;
      if (NM.toast) NM.toast(`${pack.name} ${on ? `enabled (${activeCount})` : "disabled"}`);
      if (!pack.localOnly) NM._syncOut();
    }
  };

  NM._togglePackSubItem = (pack, itemId, on) => {
    if (!pack.localOnly && NM.isGuestLocked() && !NM._applyingRemote) {
      NM.toast && NM.toast("Only the host can change mods in multiplayer", true);
      return;
    }
    const cats = packCats(pack);
    const isPackKey = cats.includes("tech") && NM.byId.techpack && NM.TECH_PACK_ITEMS.some(([, , , k]) => k === itemId);
    const isClassKey = cats.includes("classes") && NM.byId.class_skins && NM.CLASS_ITEMS.some(([, , , k]) => k === itemId);

    if (isPackKey) {
      const tp = NM.byId.techpack;
      if (on) {
        pack.disabled.delete(itemId);
        tp.cfg[itemId] = true;
        if (!tp.sel) {
          for (const [, , , k] of NM.TECH_PACK_ITEMS) {
            if (k !== itemId) {
              tp.cfg[k] = false;
              pack.disabled.add(k);
            }
          }
          NM.select(tp.id, true, true);
        } else if (tp.on && tp.onSettings) {
          tp.onSettings();
        }
        pack.sel = true;
      } else {
        pack.disabled.add(itemId);
        tp.cfg[itemId] = false;
        if (tp.on && tp.onSettings) tp.onSettings();
        const anyTpLeft = NM.TECH_PACK_ITEMS.some(([, , , k]) => tp.cfg[k] !== false);
        if (!anyTpLeft && tp.sel) NM.select(tp.id, false, true);
        pack.sel = packMods(pack).some((x) => x.sel);
      }
    } else if (isClassKey) {
      const cs = NM.byId.class_skins;
      if (on) {
        pack.disabled.delete(itemId);
        cs.cfg[itemId] = true;
        if (!cs.sel) {
          for (const [, , , k] of NM.CLASS_ITEMS) {
            if (k !== itemId) {
              cs.cfg[k] = false;
              pack.disabled.add(k);
            }
          }
          NM.select(cs.id, true, true);
        } else if (cs.on && cs.onSettings) {
          cs.onSettings();
        }
        pack.sel = true;
      } else {
        pack.disabled.add(itemId);
        cs.cfg[itemId] = false;
        if (cs.on && cs.onSettings) cs.onSettings();
        const anyCsLeft = NM.CLASS_ITEMS.some(([, , , k]) => cs.cfg[k] !== false);
        if (!anyCsLeft && cs.sel) NM.select(cs.id, false, true);
        pack.sel = packMods(pack).some((x) => x.sel);
      }
    } else {
      const mod = NM.byId[itemId];
      if (!mod) return;
      if (on) {
        pack.disabled.delete(mod.id);
        for (const cid of mod.conflicts) {
          const peer = NM.byId[cid];
          if (peer && peer.sel) {
            NM.select(peer.id, false, true);
            if (packCats(pack).includes(peer.cat)) pack.disabled.add(peer.id);
          }
        }
        NM.select(mod.id, true, true);
        pack.sel = true;
      } else {
        pack.disabled.add(mod.id);
        NM.select(mod.id, false, true);
        pack.sel = packMods(pack).some((x) => x.sel);
      }
    }
    NM.save({ localOnlyOnly: !!pack.localOnly });
    NM.render && NM.render();
    if (!pack.localOnly) NM._syncOut();
  };

  NM._setPackAllSub = (pack, on, sectionId) => {
    if (!pack.localOnly && NM.isGuestLocked() && !NM._applyingRemote) {
      NM.toast && NM.toast("Only the host can change mods in multiplayer", true);
      return;
    }
    if (!sectionId) {
      pack.disabled.clear();
      const cats = packCats(pack);
      if (cats.includes("tech") && NM.byId.techpack) {
        for (const [, , , k] of NM.TECH_PACK_ITEMS) NM.byId.techpack.cfg[k] = !!on;
      }
      if (cats.includes("classes") && NM.byId.class_skins) {
        for (const [, , , k] of NM.CLASS_ITEMS) NM.byId.class_skins.cfg[k] = !!on;
      }
      NM.selectPack(pack.id, !!on, true);
      NM.save({ localOnlyOnly: !!pack.localOnly });
      NM.render && NM.render();
      if (!pack.localOnly) NM._syncOut();
      return;
    }
    const items = packSubItems(pack).filter((it) => it.section === sectionId);
    for (const it of items) {
      if (on) pack.disabled.delete(it.id);
      else pack.disabled.add(it.id);
    }
    if (sectionId === "tech") {
      const tp = NM.byId.techpack;
      if (tp) {
        for (const [, , , k] of NM.TECH_PACK_ITEMS) tp.cfg[k] = !!on;
        NM.select(tp.id, !!on, true);
        if (tp.on && tp.onSettings) tp.onSettings();
      }
      for (const mod of NM.mods.filter((x) => x.cat === "tech" && x.id !== "techpack")) {
        if (mod.sel !== !!on) NM.select(mod.id, !!on, true);
      }
    } else if (sectionId === "classes") {
      const cs = NM.byId.class_skins;
      if (cs) {
        for (const [, , , k] of NM.CLASS_ITEMS) cs.cfg[k] = !!on;
        NM.select(cs.id, !!on, true);
        if (cs.on && cs.onSettings) cs.onSettings();
      }
    } else {
      for (const mod of NM.mods.filter((x) => x.cat === sectionId)) {
        if (mod.sel !== !!on) NM.select(mod.id, !!on, true);
      }
    }
    pack.sel = packMods(pack).some((x) => x.sel);
    NM.save({ localOnlyOnly: !!pack.localOnly });
    NM.render && NM.render();
    if (!pack.localOnly) NM._syncOut();
  };

  NM.captureConfig = () => {
    const activeMods = NM.mods.filter((m) => m.sel && !m.localOnly).map((m) => m.id);
    const tp = NM.byId.techpack;
    const cs = NM.byId.class_skins;
    const techFlags = tp ? Object.fromEntries(NM.TECH_PACK_ITEMS.map(([, , , k]) => [k, tp.cfg[k] !== false])) : null;
    const classFlags = cs ? Object.fromEntries(NM.CLASS_ITEMS.map(([, , , k]) => [k, cs.cfg[k] !== false])) : null;
    const cfgs = {};
    for (const mod of NM.mods) if (!mod.localOnly) cfgs[mod.id] = Object.assign({}, mod.cfg);
    const packsDisabled = {};
    for (const p of NM.packs) if (!p.localOnly) packsDisabled[p.id] = Array.from(p.disabled);
    return { v: (NM._cfgVer = (NM._cfgVer || 0) + 1), mods: activeMods, techFlags, classFlags, cfgs, packsDisabled };
  };

  NM.applyHostConfig = (cfg, opts = {}) => {
    if (!cfg || typeof cfg !== "object") return;
    if (!opts.skipBackup && !NM._personalBackup) {
      NM._personalBackup = NM.captureConfig();
    }
    NM._applyingRemote = true;
    try {
      if (cfg.cfgs && typeof cfg.cfgs === "object") {
        for (const mod of NM.mods) {
          if (mod.localOnly) continue;
          const remoteCfg = cfg.cfgs[mod.id];
          if (!remoteCfg || typeof remoteCfg !== "object") continue;
          let changed = false;
          for (const [k, s] of Object.entries(mod.settings || {})) {
            if (s.type === "button" || !(k in remoteCfg)) continue;
            const raw = remoteCfg[k];
            let next = mod.cfg[k];
            if (s.type === "range" && typeof raw === "number" && isFinite(raw)) {
              next = Math.max(s.min, Math.min(s.max, raw));
            } else if (s.type === "toggle") {
              next = !!raw;
            } else if (s.type === "select" && Array.isArray(s.options) && s.options.includes(raw)) {
              next = raw;
            } else if (s.type === "color" && typeof raw === "string" && /^#[0-9a-fA-F]{3,8}$/.test(raw)) {
              next = raw;
            }
            if (mod.cfg[k] !== next) {
              mod.cfg[k] = next;
              changed = true;
            }
          }
          if (changed && mod.on && mod.onSettings) NM._run(mod, "onSettings");
        }
      }
      if (cfg.techFlags && NM.byId.techpack) {
        const tp = NM.byId.techpack;
        let tpChanged = false;
        for (const [, , , k] of NM.TECH_PACK_ITEMS) {
          if (k in cfg.techFlags) {
            const wantFlag = !!cfg.techFlags[k];
            if (tp.cfg[k] !== wantFlag) { tp.cfg[k] = wantFlag; tpChanged = true; }
          }
        }
        if (tpChanged && tp.on && tp.onSettings) tp.onSettings();
      }
      if (cfg.classFlags && NM.byId.class_skins) {
        const cs = NM.byId.class_skins;
        let csChanged = false;
        for (const [, , , k] of NM.CLASS_ITEMS) {
          if (k in cfg.classFlags) {
            const wantFlag = !!cfg.classFlags[k];
            if (cs.cfg[k] !== wantFlag) { cs.cfg[k] = wantFlag; csChanged = true; }
          }
        }
        if (csChanged && cs.on && cs.onSettings) cs.onSettings();
      }
      if (Array.isArray(cfg.mods)) {
        for (const mod of NM.mods) {
          if (mod.localOnly) continue;
          const shouldBeSel = cfg.mods.includes(mod.id);
          if (mod.sel !== shouldBeSel) NM.select(mod.id, shouldBeSel, true);
          else if (NM.running && mod.sel && !mod.on) NM.setOn(mod.id, true, true);
        }
        NM.syncPacksFromMods();
      }
      if (cfg.packsDisabled && typeof cfg.packsDisabled === "object") {
        for (const p of NM.packs) {
          if (p.localOnly) continue;
          if (Array.isArray(cfg.packsDisabled[p.id])) {
            p.disabled = new Set(cfg.packsDisabled[p.id].map(String));
          }
        }
      }
    } finally {
      NM._applyingRemote = false;
    }
    if (opts.skipBackup) NM.save();
    NM.render && NM.render();
  };

  NM.restorePersonalConfig = () => {
    if (!NM._personalBackup) {
      NM.render && NM.render();
      return;
    }
    const snap = NM._personalBackup;
    NM._personalBackup = null;
    NM.applyHostConfig(snap, { skipBackup: true });
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
