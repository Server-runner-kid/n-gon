/* ==========================================================================
   n-gon mod menu  (NMM)  v1.0.0
   One file. Load it after n-gon's own scripts (or paste it in the console).
   Open it from the "mods" tab on the main menu (or press ` at any time).
   Tick the mods you want: they switch on when you start a run, and any
   change you make during a run applies right away.

   Every mod below is a self-contained rewrite that only talks to n-gon
   through a small compatibility layer (NM.*), so mods can be switched on
   and off at any time, in any combination, without touching base files.

   Credits for the original ideas:
     sword, scythe, spear, ferrofluid, tachyonic field, minimap, AI aim
       - n-scythe by Whyisthisnotavalable
     rebar, blast, flank - c-gon by coaldeficit
     sniper - n-gon enhanced
     portal gun, stopwatch, controller - kgurchiek (n-gon-portal-gun,
       n-gon-stopwatch, n-gon-controller)
     addTech helper - landgreen/n-gon discussion #411
   ========================================================================== */
(() => {
  "use strict";
  // Reuse an already booted instance, but do not let a half-initialized copy
  // prevent this script from rebuilding the menu.
  if (window.NMM && window.NMM.version && window.NMM.booted && typeof window.NMM.toggle === "function") {
    try { window.NMM.toggle(); } catch (e) {}
    return;
  }
  if (window.NMM && !window.NMM.booted) {
    try { delete window.NMM; } catch (e) { window.NMM = undefined; }
  }

  const VERSION = "1.1.1";
  const STORE = "nmm.state.v1";
  const TAU = Math.PI * 2;
  const NM = (window.NMM = { version: VERSION, mods: [], byId: {}, active: [], proj: [], fps: 60 });

  /* ---------------------------------------------------------------- compat */
  const ready = () =>
    typeof m !== "undefined" && typeof b !== "undefined" && typeof simulation !== "undefined" &&
    typeof player !== "undefined" && typeof Matter !== "undefined" && typeof ctx !== "undefined";
  // the menu itself only needs the page; n-gon only creates `player` once the title page or a run starts
  const pageReady = () => typeof simulation !== "undefined" && typeof m !== "undefined" && !!document.body;
  const hasTech = () => typeof tech !== "undefined" && Array.isArray(tech.tech);

  NM.log = (t) => {
    try {
      if (simulation.inGameConsole) simulation.inGameConsole(t);
      else if (simulation.makeTextLog) simulation.makeTextLog(t);
    } catch (e) {}
  };
  NM.dmg = () => {
    try {
      if (typeof m.damageDone === "number" && isFinite(m.damageDone)) return m.damageDone; // current n-gon
      if (hasTech() && typeof tech.damageFromTech === "function") return tech.damageFromTech();
      if (typeof m.dmgScale === "number") return m.dmgScale;
    } catch (e) {}
    return 1;
  };
  NM.heal = (x) => {
    if (typeof m.addHealth === "function") m.addHealth(x);
    else { m.health = Math.min(m.maxHealth, m.health + x); m.displayHealth && m.displayHealth(); }
  };
  NM.hurtSelf = (x) => { m.health = Math.max(0.01, m.health - x); m.displayHealth && m.displayHealth(); };
  NM.mobs = () => (typeof mob !== "undefined" ? mob : []);
  NM.inWorld = () => ready() && m.alive && !simulation.onTitlePage;
  NM.grav = () => (typeof simulation.g === "number" ? simulation.g : 0.0024);
  NM.scale = () => (typeof b.fireCDscale === "number" ? b.fireCDscale : 1);
  NM.cd = (frames) => { m.fireCDcycle = m.cycle + Math.max(1, Math.floor(frames * NM.scale())); };
  NM.isWall = (x, y) => typeof map !== "undefined" && Matter.Query.point(map, { x, y }).length > 0;
  NM.blocked = (p, q) => typeof map !== "undefined" && Matter.Query.ray(map, p, q).length > 0;
  NM.ray = (x, y, a, max = 3000, step = 14) => {
    const c = Math.cos(a), s = Math.sin(a);
    let d = 0;
    for (; d < max; d += step) if (NM.isWall(x + c * d, y + s * d)) break;
    return { x: x + c * d, y: y + s * d, d };
  };
  NM.segDist = (px, py, ax, ay, bx, by) => {
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l));
    return Math.hypot(ax + t * dx - px, ay + t * dy - py);
  };
  NM.hitMob = (mb, dmg, push) => {
    if (!mb || !mb.alive || typeof mb.damage !== "function") return;
    mb.damage(dmg * NM.dmg());
    if (push && mb.velocity) Matter.Body.setVelocity(mb, { x: mb.velocity.x + push.x, y: mb.velocity.y + push.y });
    if (mb.locatePlayer) mb.locatePlayer();
  };
  NM.nearestMob = (range, from = m.pos) => {
    let best = null, bd = range;
    for (const mb of NM.mobs()) {
      if (!mb.alive) continue;
      const d = Math.hypot(mb.position.x - from.x, mb.position.y - from.y);
      if (d < bd && !NM.blocked(from, mb.position)) { bd = d; best = mb; }
    }
    return best;
  };

  /* guns -------------------------------------------------------------- */
  NM.refreshGunHUD = () => { try { simulation.makeGunHUD && simulation.makeGunHUD(); simulation.updateGunHUD && simulation.updateGunHUD(); } catch (e) {} };
  NM.addGun = (def) => {
    if (b.guns.some((g) => g.name === def.name)) return;
    const g = Object.assign({ have: false, ammo: Infinity, ammoPack: Infinity, isEasyToAim: false, do() {}, chooseFireMethod() {} }, def);
    g.defaultAmmoPack = g.ammoPack;
    if (!g.descriptionFunction) g.descriptionFunction = () => g.description;
    b.guns.push(g);
  };
  NM.removeGun = (name) => {
    const idx = b.guns.findIndex((g) => g.name === name);
    if (idx < 0) return;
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
  NM.gunActive = (name) => b.activeGun !== null && b.activeGun !== undefined && b.guns[b.activeGun] && b.guns[b.activeGun].name === name;
  NM.hasGun = (name) => b.guns.some((g) => g.name === name && g.have);
  NM.giveGun = (name) => {
    if (NM.hasGun(name)) return;
    try { b.giveGuns(name); } catch (e) { b.giveGuns(b.guns.findIndex((g) => g.name === name)); }
    NM.refreshGunHUD();
  };

  /* tech -------------------------------------------------------------- */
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
    if (t.count > 0) { try { t.remove(); } catch (e) {} t.count = 0; }
    tech.tech.splice(i, 1);
    try { simulation.updateTechHUD && simulation.updateTechHUD(); } catch (e) {}
  };
  NM.tc = (name) => { if (!hasTech()) return 0; const t = tech.tech.find((x) => x.name === name); return t ? t.count : 0; };
  NM.giveTech = (name) => { try { tech.giveTech(name); simulation.updateTechHUD && simulation.updateTechHUD(); } catch (e) {} };

  /* fields ------------------------------------------------------------ */
  NM.addField = (def) => {
    if (m.fieldUpgrades.some((f) => f.name === def.name)) return;
    const f = Object.assign({}, def);
    if (!f.descriptionFunction) f.descriptionFunction = () => f.description;
    m.fieldUpgrades.push(f);
  };
  NM.removeField = (name) => {
    const i = m.fieldUpgrades.findIndex((f) => f.name === name);
    if (i < 0) return;
    if (m.fieldMode === i) m.setField(0);
    m.fieldUpgrades.splice(i, 1);
    if (m.fieldMode > i) m.fieldMode--;
  };
  NM.fieldOn = (name) => m.fieldUpgrades[m.fieldMode] && m.fieldUpgrades[m.fieldMode].name === name;
  NM.equipField = (name) => { const i = m.fieldUpgrades.findIndex((f) => f.name === name); if (i >= 0) m.setField(i); };
  // the standard "hold blocks / grab power ups / regen energy" behaviour every field shares
  NM.fieldBase = (active) => {
    if (m.isHolding) {
      m.drawHold && m.drawHold(m.holdingTarget);
      m.holding && m.holding();
      m.throwBlock && m.throwBlock();
    } else if (input.field && m.fieldCDcycle < m.cycle) {
      m.grabPowerUp && m.grabPowerUp();
      active();
    } else {
      m.holdingTarget = null;
    }
    m.drawRegenEnergy && m.drawRegenEnergy();
  };

  /* projectiles (engine-free, so they never collide with other mods) --- */
  NM.shoot = (o) => NM.proj.push(Object.assign({ x: m.pos.x, y: m.pos.y, vx: 0, vy: 0, r: 4, dmg: 0.1, life: 120, pierce: 0, knock: 0, g: 0, color: "#000", len: 0.6, hit: new Set() }, o));
  const updateProj = () => {
    const list = NM.proj, mobs = NM.mobs();
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      const steps = Math.max(1, Math.ceil(Math.hypot(p.vx, p.vy) / 12));
      let dead = false;
      for (let s = 0; s < steps && !dead; s++) {
        p.x += p.vx / steps; p.y += p.vy / steps;
        if (NM.isWall(p.x, p.y)) { dead = true; break; }
        for (const mb of mobs) {
          if (!mb.alive || p.hit.has(mb)) continue;
          if (Math.hypot(mb.position.x - p.x, mb.position.y - p.y) < mb.radius + p.r) {
            p.hit.add(mb);
            NM.hitMob(mb, p.dmg, p.knock ? { x: p.vx * p.knock, y: p.vy * p.knock } : null);
            if (p.pierce-- <= 0) { dead = true; break; }
          }
        }
      }
      p.vy += p.g;
      if (--p.life <= 0) dead = true;
      if (dead) list.splice(i, 1);
    }
  };
  const drawProj = () => {
    for (const p of NM.proj) {
      ctx.beginPath();
      ctx.moveTo(p.x - p.vx * p.len, p.y - p.vy * p.len);
      ctx.lineTo(p.x, p.y);
      ctx.lineWidth = p.r * 2; ctx.lineCap = "round"; ctx.strokeStyle = p.color; ctx.stroke();
    }
  };

  /* ------------------------------------------------------- mod registry */
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) {}
  NM.save = () => {
    try {
      const o = {};
      for (const mod of NM.mods) o[mod.id] = { sel: !!mod.sel, cfg: mod.cfg };
      localStorage.setItem(STORE, JSON.stringify(o));
    } catch (e) {}
  };
  const defaults = (mod) => { const c = {}; for (const [k, s] of Object.entries(mod.settings)) if (s.type !== "button") c[k] = s.def; return c; };
  NM.register = (def) => {
    const mod = Object.assign({ settings: {}, conflicts: [], on: false, err: 0, s: {} }, def);
    mod.cfg = defaults(mod);
    const sv = saved[mod.id];
    if (sv && sv.cfg) for (const k in sv.cfg) if (k in mod.cfg) mod.cfg[k] = sv.cfg[k];
    mod.sel = !!(sv && (sv.sel || sv.on));
    NM.mods.push(mod); NM.byId[mod.id] = mod;
    return mod;
  };
  const run = (mod, fn, ...a) => {
    try { return mod[fn].call(mod, mod.cfg, ...a); } catch (e) {
      mod.err++;
      console.warn("[mod menu]", mod.id, fn, e);
      if (mod.err > 20) { NM.setOn(mod.id, false, true); NM.toast(`${mod.name} was turned off after repeated errors: ${e.message}`, true); }
    }
  };
  NM.setOn = (id, on, quiet) => {
    const mod = NM.byId[id];
    if (!mod || mod.on === on) return;
    if (on) {
      if (mod.needsTech && !hasTech()) { NM.toast(`${mod.name} needs a version of n-gon with tech`, true); return; }
      for (const cid of mod.conflicts) {
        const o = NM.byId[cid];
        if (o && o.on) { NM.setOn(cid, false, true); NM.toast(`Turned off ${o.name} because it conflicts with ${mod.name}`); }
      }
      try { mod.s = {}; mod.err = 0; mod.onEnable && mod.onEnable.call(mod, mod.cfg); mod.on = true; }
      catch (e) {
        console.error(e);
        try { mod.onDisable && mod.onDisable.call(mod, mod.cfg); } catch (_) {}
        mod.on = false;
        NM.toast(`${mod.name} could not start: ${e.message}`, true);
      }
    } else {
      try { mod.onDisable && mod.onDisable.call(mod, mod.cfg); } catch (e) { console.error(e); }
      mod.on = false;
    }
    NM.active = NM.mods.filter((x) => x.on);
    if (!quiet) NM.toast(`${mod.name} ${mod.on ? "on" : "off"}`);
    NM.save();
    NM.render && NM.render();
  };

  /* ---------------------------------------------------------- selection */
  // mods are only *selected* on the title screen; they switch on when a run starts
  NM.running = false;
  NM.select = (id, sel, quiet) => {
    const mod = NM.byId[id];
    if (!mod || mod.sel === sel) return;
    if (sel) for (const cid of mod.conflicts) {
      const o = NM.byId[cid];
      if (o && o.sel) { NM.select(cid, false, true); NM.toast(`Unselected ${o.name} because it conflicts with ${mod.name}`); }
    }
    mod.sel = sel;
    if (NM.running) NM.setOn(id, sel, true);
    if (!quiet) NM.toast(`${mod.name} ${sel ? "selected" : "unselected"}${NM.running ? "" : sel ? ". It turns on when you start a run" : ""}`);
    NM.save();
    NM.render && NM.render();
  };
  NM.applySelection = () => {
    NM.running = true;
    NM.proj.length = 0;
    for (const mod of NM.mods) if (mod.on) NM.setOn(mod.id, false, true);
    let n = 0;
    for (const mod of NM.mods) if (mod.sel) { NM.setOn(mod.id, true, true); if (mod.on) n++; }
    if (n) NM.log(`<em>//${n} mod${n > 1 ? "s" : ""} on</em>`);
    NM.render && NM.render();
  };
  // back on the title page: switch every mod off so nothing touches the title world, selections are kept for the next run
  NM.teardown = () => {
    NM.running = false;
    for (const mod of NM.mods) if (mod.on) NM.setOn(mod.id, false, true);
    NM.proj.length = 0;
    NM.render && NM.render();
  };
  const wrapStart = (obj, key) => {
    if (!obj || typeof obj[key] !== "function" || obj[key].__nmm) return;
    const o = obj[key];
    const w = function () {
      const r = o.apply(this, arguments);
      const go = () => { try { NM.applySelection(); } catch (e) { console.error("[mod menu]", e); } };
      if (r && typeof r.then === "function") r.then(go, go); else go();
      return r;
    };
    w.__nmm = true;
    obj[key] = w;
  };

  /* -------------------------------------------------------------- hooks */
  NM.world = () => {
    if (NM._wc === m.cycle) return;
    // only in the real game frame: not on the title page, not in n-gon's damage after-image loop (which calls m.draw many times)
    if (simulation.onTitlePage || !m.alive || ctx.globalCompositeOperation !== "source-over") return;
    NM._wc = m.cycle;
    const t = ctx.getTransform ? ctx.getTransform() : null;
    try {
      for (const mod of NM.active) if (mod.tick) run(mod, "tick");
      try { updateProj(); } catch (e) { NM.proj.length = 0; console.warn("[mod menu]", e); }
      for (const mod of NM.active) if (mod.draw) { ctx.save(); try { run(mod, "draw"); } finally { ctx.restore(); } }
      ctx.save(); try { drawProj(); } catch (e) { NM.proj.length = 0; } finally { ctx.restore(); }
    } finally {
      // whatever a mod did, hand the camera transform back exactly as n-gon set it
      if (t) ctx.setTransform(t);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    }
  };
  NM.afterLook = () => { for (const mod of NM.active) if (mod.look) run(mod, "look"); };
  // Hooks. Rules that keep this compatible with other mods (multiplayer.js defines m.draw / m.hold / b.fire as accessor
  // properties whose setter swaps an internal function: wrapping those with `const o = m.draw; m.draw = wrapper` makes the two
  // wrappers call each other forever = "Maximum call stack size exceeded" every frame = blank screen).
  //  1. only ever wrap plain data properties that hold a function; never an accessor
  //  2. mark our wrapper and re-apply it when n-gon or a tech swaps the function back out
  //  3. nothing we run may throw into the game's own code
  const plainFn = (obj, key) => {
    if (!obj) return false;
    const d = Object.getOwnPropertyDescriptor(obj, key);
    return !!d && typeof d.value === "function" && d.writable !== false;
  };
  const hookOnce = (obj, key, after) => {
    if (!plainFn(obj, key)) return false;
    const o = obj[key];
    if (o.__nmm) return true;
    const w = function () {
      let r;
      try { r = o.apply(this, arguments); } finally { try { after.call(this); } catch (e) { console.warn("[mod menu]", e); } }
      return r;
    };
    w.__nmm = true;
    obj[key] = w;
    return true;
  };
  // the per-frame hook runs inside the camera transform after the map, bullets and player are drawn.
  // b.bulletDraw runs once per normal frame in every n-gon version; drawCircle is the fallback
  const WORLD_HOOKS = [() => [b, "bulletDraw"], () => [simulation, "drawCircle"]];
  const wrapHooks = () => {
    if (!NM.running || !NM.active.length) return;
    let ok = false;
    for (const get of WORLD_HOOKS) {
      const [obj, key] = get();
      if (obj && obj[key] && obj[key].__nmm) { ok = true; break; }
    }
    if (!ok) for (const get of WORLD_HOOKS) { const [obj, key] = get(); if (hookOnce(obj, key, function () { if (NM.running) NM.world(); })) break; }
    if (NM.active.some((x) => x.look) && typeof m.look === "function" && !m.look.__nmm) {
      hookOnce(m, "look", function () { if (NM.running && !simulation.onTitlePage) NM.afterLook(); });
    }
  };
  const levelKey = () => { try { return `${level.onLevel}|${level.levelsCleared}`; } catch (e) { return ""; } };
  NM.levelName = () => {
    try { const n = level.levels[level.onLevel]; return typeof n === "string" ? n : `level ${level.onLevel}`; } catch (e) { return "level"; }
  };
  NM.press = (code, key) => {
    NM._synth = true;
    try {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { code, key: key || "", bubbles: true }));
      document.body.dispatchEvent(new KeyboardEvent("keyup", { code, key: key || "", bubbles: true }));
    } finally { NM._synth = false; }
  };

  /* ======================================================================
     MODS
     ====================================================================== */

  /* ---------------- weapons ---------------- */
  NM.register({
    id: "sword", name: "Sword", cat: "weapons", src: "n-scythe by Whyisthisnotavalable", needsTech: false,
    desc: "Swing a sword that heals you on every hit. Each swing costs a sliver of health instead of ammo. Adds gun tech: greatsword, longsword and cantor's theorem.",
    settings: {
      dmg: { type: "range", label: "Damage", min: 0.5, max: 3, step: 0.1, def: 1 },
      steal: { type: "range", label: "Lifesteal", min: 0, max: 3, step: 0.1, def: 1 },
    },
    equip: { gun: "sword" },
    onEnable() {
      const S = this.s;
      S.t = 0; S.dir = 1; S.hit = new Set();
      S.dur = () => Math.round(16 / (NM.tc("greatsword") ? 0.75 : 1) / (NM.tc("longsword") ? 0.6 : 1));
      NM.addGun({
        name: "sword",
        description: "swing a <strong>sword</strong> that <strong class='color-h'>lifesteals</strong><br>costs a little <strong class='color-h'>health</strong> per swing instead of ammo",
        fire() {
          if (S.t > 0) return;
          S.t = S.total = S.dur(); S.dir *= -1; S.hit.clear();
          NM.hurtSelf(0.004 * (m.maxHealth || 1));
          NM.cd(S.total + 3);
        },
      });
      const gt = (name, description, not) => NM.addTech({
        name, description, isGunTech: true, frequency: 2,
        allowed: () => NM.hasGun("sword") && !not.some((n) => NM.tc(n)),
        requires: "sword" + (not.length ? ", not " + not.join(", ") : ""),
      });
      gt("greatsword", "<strong>2x</strong> sword damage<br><strong>0.75x</strong> swing speed", ["longsword"]);
      gt("longsword", "<strong>1.7x</strong> sword length and damage<br><strong>0.6x</strong> swing speed", ["greatsword"]);
      gt("cantor's theorem", "sword length scales with your current <strong class='color-h'>health</strong>", []);
    },
    onDisable() { NM.removeGun("sword"); ["greatsword", "longsword", "cantor's theorem"].forEach(NM.removeTech); },
    tick(c) {
      const S = this.s;
      if (!NM.gunActive("sword")) { S.t = 0; return; }
      if (S.t <= 0) return;
      S.t--;
      const p = 1 - S.t / S.total, e = 1 - Math.pow(1 - p, 3);
      S.ang = m.angle + S.dir * (-1.4 + 2.8 * e);
      let len = 150 * (NM.tc("longsword") ? 1.7 : 1);
      if (NM.tc("cantor's theorem")) len *= 0.5 + m.health / Math.max(m.maxHealth, 0.01);
      S.len = len;
      const ca = Math.cos(S.ang), sa = Math.sin(S.ang);
      const ax = m.pos.x + ca * 25, ay = m.pos.y + sa * 25, bx = m.pos.x + ca * len, by = m.pos.y + sa * len;
      const dmg = 0.17 * c.dmg * (NM.tc("greatsword") ? 2 : 1) * (NM.tc("longsword") ? 1.7 : 1);
      for (const mb of NM.mobs()) {
        if (!mb.alive || S.hit.has(mb)) continue;
        if (NM.segDist(mb.position.x, mb.position.y, ax, ay, bx, by) < mb.radius + 8) {
          S.hit.add(mb);
          NM.hitMob(mb, dmg, { x: Math.cos(m.angle) * 6, y: Math.sin(m.angle) * 6 });
          NM.heal(0.012 * c.steal);
        }
      }
    },
    draw() {
      const S = this.s;
      if (S.t <= 0 || !NM.gunActive("sword")) return;
      const x = m.pos.x, y = m.pos.y, L = S.len, a0 = S.ang - S.dir * 0.7;
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.arc(x, y, L, Math.min(a0, S.ang), Math.max(a0, S.ang)); ctx.closePath();
      ctx.fillStyle = "rgba(0,0,0,0.06)"; ctx.fill();
      ctx.translate(x, y); ctx.rotate(S.ang);
      ctx.beginPath(); ctx.moveTo(25, -5); ctx.lineTo(L - 22, -6); ctx.lineTo(L, 0); ctx.lineTo(L - 22, 6); ctx.lineTo(25, 5); ctx.closePath();
      ctx.fillStyle = "#e9eef1"; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "#000"; ctx.stroke();
      ctx.fillStyle = "#333"; ctx.fillRect(18, -12, 6, 24);
    },
  });

  NM.register({
    id: "scythe", name: "Scythe", cat: "weapons", src: "n-scythe by Whyisthisnotavalable",
    desc: "Throw a spinning scythe that passes through walls, cuts every mob on its path and flies back to you.",
    settings: {
      dmg: { type: "range", label: "Damage", min: 0.5, max: 3, step: 0.1, def: 1 },
      size: { type: "range", label: "Size", min: 0.6, max: 2, step: 0.1, def: 1 },
    },
    equip: { gun: "scythe" },
    onEnable() {
      const S = this.s;
      S.list = [];
      NM.addGun({
        name: "scythe", ammo: 24, ammoPack: 6,
        description: "throw a spinning <strong>scythe</strong> that returns to you<br>passes through walls",
        fire() {
          const a = m.angle;
          S.list.push({ x: m.pos.x + Math.cos(a) * 30, y: m.pos.y + Math.sin(a) * 30, vx: Math.cos(a) * 26 + player.velocity.x * 0.5, vy: Math.sin(a) * 26 + player.velocity.y * 0.5, rot: a, t: 0, cd: new Map() });
          NM.cd(35);
        },
      });
    },
    onDisable() { NM.removeGun("scythe"); },
    onLevel() { this.s.list = []; },
    tick(c) {
      const S = this.s, R = 55 * c.size;
      for (let i = S.list.length - 1; i >= 0; i--) {
        const s = S.list[i];
        s.t++; s.rot += 0.45;
        if (s.t > 16) {
          const dx = m.pos.x - s.x, dy = m.pos.y - s.y, d = Math.hypot(dx, dy) || 1;
          s.vx += (dx / d) * 2; s.vy += (dy / d) * 2;
          const sp = Math.hypot(s.vx, s.vy);
          if (sp > 30) { s.vx *= 30 / sp; s.vy *= 30 / sp; }
          if (d < 45 || s.t > 300) { S.list.splice(i, 1); continue; }
        } else { s.vx *= 0.98; s.vy *= 0.98; }
        s.x += s.vx; s.y += s.vy;
        for (const mb of NM.mobs()) {
          if (!mb.alive || (s.cd.get(mb) || 0) > m.cycle) continue;
          if (Math.hypot(mb.position.x - s.x, mb.position.y - s.y) < mb.radius + R * 0.8) {
            s.cd.set(mb, m.cycle + 10);
            NM.hitMob(mb, 0.11 * c.dmg, { x: s.vx * 0.15, y: s.vy * 0.15 });
          }
        }
      }
    },
    draw(c) {
      const R = 55 * c.size;
      for (const s of this.s.list) {
        ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.rot);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-R * 0.55, R * 0.7);
        ctx.lineWidth = 5; ctx.strokeStyle = "#5b3f23"; ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, R, -0.3, Math.PI * 0.9);
        ctx.arc(R * 0.22, -R * 0.12, R * 0.8, Math.PI * 0.88, -0.25, true); ctx.closePath();
        ctx.fillStyle = "#2b2b2b"; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = "#000"; ctx.stroke();
        ctx.restore();
      }
    },
  });

  NM.register({
    id: "spear", name: "Spear", cat: "weapons", src: "n-scythe by Whyisthisnotavalable",
    desc: "Thrust a long spear for heavy single-target damage. Lunges you forward when you attack in mid-air. No ammo.",
    settings: {
      dmg: { type: "range", label: "Damage", min: 0.5, max: 3, step: 0.1, def: 1 },
      reach: { type: "range", label: "Reach", min: 0.6, max: 2, step: 0.1, def: 1 },
    },
    equip: { gun: "spear" },
    onEnable() {
      const S = this.s;
      S.t = 0; S.hit = new Set();
      NM.addGun({
        name: "spear",
        description: "thrust a <strong>spear</strong> for heavy damage<br>lunge forward in mid-air, no ammo",
        fire() {
          if (S.t > 0) return;
          S.t = 14; S.hit.clear(); NM.cd(26);
          if (!m.onGround) Matter.Body.setVelocity(player, { x: player.velocity.x + Math.cos(m.angle) * 5, y: player.velocity.y + Math.sin(m.angle) * 5 });
        },
      });
    },
    onDisable() { NM.removeGun("spear"); },
    tick(c) {
      const S = this.s;
      if (!NM.gunActive("spear")) { S.t = 0; return; }
      if (S.t <= 0) return;
      S.t--;
      const p = 1 - S.t / 14;
      S.len = (70 + 190 * Math.sin(Math.PI * p)) * c.reach;
      const a = m.angle, ca = Math.cos(a), sa = Math.sin(a);
      if (p > 0.65) return;
      for (const mb of NM.mobs()) {
        if (!mb.alive || S.hit.has(mb)) continue;
        if (NM.segDist(mb.position.x, mb.position.y, m.pos.x + ca * 20, m.pos.y + sa * 20, m.pos.x + ca * S.len, m.pos.y + sa * S.len) < mb.radius + 6) {
          S.hit.add(mb);
          NM.hitMob(mb, 0.4 * c.dmg, { x: ca * 10, y: sa * 10 });
        }
      }
    },
    draw() {
      const S = this.s;
      if (S.t <= 0 || !NM.gunActive("spear")) return;
      ctx.translate(m.pos.x, m.pos.y); ctx.rotate(m.angle);
      ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(S.len - 26, 0);
      ctx.lineWidth = 5; ctx.strokeStyle = "#6b4a2b"; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(S.len - 30, -8); ctx.lineTo(S.len, 0); ctx.lineTo(S.len - 30, 8); ctx.closePath();
      ctx.fillStyle = "#dfe5e8"; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "#000"; ctx.stroke();
    },
  });

  NM.register({
    id: "rebar", name: "Rebar", cat: "weapons", src: "c-gon by coaldeficit",
    desc: "Fire heavy steel rods that pierce through up to 3 mobs and knock them back. Strong recoil.",
    settings: { dmg: { type: "range", label: "Damage", min: 0.5, max: 3, step: 0.1, def: 1 } },
    equip: { gun: "rebar" },
    onEnable() {
      const M = this;
      NM.addGun({
        name: "rebar", ammo: 16, ammoPack: 4,
        description: "fire <strong>rebar</strong> that pierces <strong>3</strong> mobs<br>strong knockback and recoil",
        fire() {
          const a = m.angle, c = Math.cos(a), s = Math.sin(a);
          NM.shoot({ x: m.pos.x + c * 30, y: m.pos.y + s * 30, vx: c * 48, vy: s * 48, r: 4, dmg: 0.6 * M.cfg.dmg, pierce: 2, knock: 0.18, g: 0.12, life: 90, color: "#555", len: 0.9 });
          Matter.Body.setVelocity(player, { x: player.velocity.x - c * 3, y: player.velocity.y - s * 3 });
          NM.cd(42);
        },
      });
    },
    onDisable() { NM.removeGun("rebar"); },
  });

  NM.register({
    id: "blast", name: "Blast", cat: "weapons", src: "c-gon by coaldeficit",
    desc: "A short-range shockwave cone. Deals more damage up close, flings mobs and pushes you backward.",
    settings: {
      dmg: { type: "range", label: "Damage", min: 0.5, max: 3, step: 0.1, def: 1 },
      range: { type: "range", label: "Range", min: 150, max: 500, step: 10, def: 300 },
    },
    equip: { gun: "blast" },
    onEnable() {
      const M = this, S = this.s;
      S.f = null;
      NM.addGun({
        name: "blast", ammo: 10, ammoPack: 3,
        description: "release a short-range <strong>shockwave</strong><br>more damage up close",
        fire() {
          const a = m.angle, R = M.cfg.range;
          S.f = { a, t: 10, x: m.pos.x, y: m.pos.y, R };
          for (const mb of NM.mobs()) {
            if (!mb.alive) continue;
            const dx = mb.position.x - m.pos.x, dy = mb.position.y - m.pos.y, d = Math.hypot(dx, dy);
            if (d - mb.radius > R) continue;
            let da = Math.atan2(dy, dx) - a; da = Math.atan2(Math.sin(da), Math.cos(da));
            if (Math.abs(da) > 0.6 || NM.blocked(m.pos, mb.position)) continue;
            const f = 1 - Math.max(0, d - mb.radius) / R;
            NM.hitMob(mb, 0.55 * M.cfg.dmg * (0.4 + 0.6 * f), { x: Math.cos(a) * 16 * f, y: Math.sin(a) * 16 * f });
          }
          Matter.Body.setVelocity(player, { x: player.velocity.x - Math.cos(a) * 7, y: player.velocity.y - Math.sin(a) * 7 });
          NM.cd(55);
        },
      });
    },
    onDisable() { NM.removeGun("blast"); },
    draw() {
      const f = this.s.f;
      if (!f || f.t <= 0) return;
      f.t--;
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.arc(f.x, f.y, f.R * (1.1 - f.t / 12), f.a - 0.6, f.a + 0.6); ctx.closePath();
      ctx.fillStyle = `rgba(255,140,0,${(f.t / 10) * 0.35})`; ctx.fill();
    },
  });

  NM.register({
    id: "flank", name: "Flank", cat: "weapons", src: "c-gon by coaldeficit",
    desc: "Rapid fire that shoots forward and backward at once, so nothing sneaks up behind you.",
    settings: { dmg: { type: "range", label: "Damage", min: 0.5, max: 3, step: 0.1, def: 1 } },
    equip: { gun: "flank" },
    onEnable() {
      const M = this;
      NM.addGun({
        name: "flank", ammo: 120, ammoPack: 40,
        description: "rapidly fire bullets <strong>forward</strong> and <strong>backward</strong>",
        fire() {
          for (const off of [0, Math.PI]) {
            const a = m.angle + off + (Math.random() - 0.5) * 0.08, c = Math.cos(a), s = Math.sin(a);
            NM.shoot({ x: m.pos.x + c * 25, y: m.pos.y + s * 25, vx: c * 30, vy: s * 30, r: 3, dmg: 0.07 * M.cfg.dmg, life: 70, color: "#000", len: 0.4 });
          }
          NM.cd(8);
        },
      });
    },
    onDisable() { NM.removeGun("flank"); },
  });

  NM.register({
    id: "sniper", name: "Sniper", cat: "weapons", src: "n-gon enhanced",
    desc: "Hold fire to charge, release to shoot a beam that pierces every mob in a line. Uses energy instead of ammo.",
    settings: {
      dmg: { type: "range", label: "Damage", min: 0.5, max: 3, step: 0.1, def: 1 },
      charge: { type: "range", label: "Charge time (s)", min: 0.3, max: 2, step: 0.1, def: 1 },
    },
    equip: { gun: "sniper" },
    onEnable() {
      const S = this.s;
      S.c = 0; S.beam = null;
      NM.addGun({
        name: "sniper",
        description: "hold fire to <strong>charge</strong>, release to fire a piercing beam<br>uses <strong class='color-f'>energy</strong>",
        fire() { m.fireCDcycle = m.cycle + 1; },
      });
    },
    onDisable() { NM.removeGun("sniper"); },
    tick(c) {
      const S = this.s, max = Math.round(c.charge * 60);
      if (!NM.gunActive("sniper")) { S.c = 0; return; }
      if (input.fire && m.energy > 0.05) { S.c = Math.min(max, S.c + 1); return; }
      if (S.c > 6) {
        const f = S.c / max, cost = 0.05 + 0.25 * f;
        if (m.energy >= 0.05) {
          m.energy = Math.max(0, m.energy - cost);
          const h = NM.ray(m.pos.x, m.pos.y, m.angle, 3500, 12);
          for (const mb of NM.mobs()) {
            if (mb.alive && NM.segDist(mb.position.x, mb.position.y, m.pos.x, m.pos.y, h.x, h.y) < mb.radius + 4) {
              NM.hitMob(mb, (0.2 + 1.8 * f * f) * c.dmg, { x: Math.cos(m.angle) * 8 * f, y: Math.sin(m.angle) * 8 * f });
            }
          }
          S.beam = { x1: m.pos.x, y1: m.pos.y, x2: h.x, y2: h.y, t: 12, w: 2 + 8 * f };
          Matter.Body.setVelocity(player, { x: player.velocity.x - Math.cos(m.angle) * 5 * f, y: player.velocity.y - Math.sin(m.angle) * 5 * f });
        }
      }
      S.c = 0;
    },
    draw(c) {
      const S = this.s;
      if (S.c > 0 && NM.gunActive("sniper")) {
        const h = NM.ray(m.pos.x, m.pos.y, m.angle, 3500, 20), f = S.c / Math.round(c.charge * 60);
        ctx.beginPath(); ctx.moveTo(m.pos.x, m.pos.y); ctx.lineTo(h.x, h.y);
        ctx.lineWidth = 1 + f; ctx.strokeStyle = `rgba(255,0,60,${0.15 + 0.6 * f})`; ctx.stroke();
      }
      if (S.beam && S.beam.t > 0) {
        const B = S.beam;
        B.t--;
        ctx.beginPath(); ctx.moveTo(B.x1, B.y1); ctx.lineTo(B.x2, B.y2);
        ctx.lineWidth = B.w * (B.t / 12); ctx.strokeStyle = "rgba(0,200,255,0.85)"; ctx.stroke();
      }
    },
  });

  NM.register({
    id: "portal", name: "Portal gun", cat: "weapons", src: "n-gon portal gun by kgurchiek",
    desc: "Shoot walls to place a blue and an orange portal. Walk into one to come out of the other with your speed kept.",
    settings: {
      blocks: { type: "toggle", label: "Blocks can use portals", def: true },
      clear: { type: "button", label: "Clear portals", run(mod) { mod.s.A = mod.s.B = null; } },
    },
    equip: { gun: "portal gun" },
    onEnable() {
      const S = this.s;
      S.A = S.B = null; S.next = 0; S.cd = 0;
      NM.addGun({
        name: "portal gun",
        description: "place linked <strong>portals</strong> on walls<br>move through one to exit the other",
        fire() {
          NM.cd(15);
          const h = NM.ray(m.pos.x, m.pos.y, m.angle, 2500, 8);
          if (h.d >= 2500) return;
          // estimate the surface normal by probing around the hit point
          let nx = 0, ny = 0;
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * TAU;
            if (NM.isWall(h.x + Math.cos(a) * 22, h.y + Math.sin(a) * 22)) { nx -= Math.cos(a); ny -= Math.sin(a); }
          }
          let d = Math.hypot(nx, ny);
          if (d < 0.01) { nx = -Math.cos(m.angle); ny = -Math.sin(m.angle); d = 1; }
          nx /= d; ny /= d;
          const P = { x: h.x + nx * 12, y: h.y + ny * 12, nx, ny };
          if (S.next === 0) S.A = P; else S.B = P;
          S.next ^= 1;
        },
      });
    },
    onDisable() { NM.removeGun("portal gun"); },
    onLevel() { this.s.A = this.s.B = null; },
    tick(c) {
      const S = this.s;
      if (S.cd > 0) S.cd--;
      if (!S.A || !S.B) return;
      const send = (bd, P, Q) => {
        const sp = Math.max(Math.hypot(bd.velocity.x, bd.velocity.y), 6);
        Matter.Body.setPosition(bd, { x: Q.x + Q.nx * 55, y: Q.y + Q.ny * 55 });
        Matter.Body.setVelocity(bd, { x: Q.nx * sp, y: Q.ny * sp });
      };
      for (const [P, Q] of [[S.A, S.B], [S.B, S.A]]) {
        if (S.cd <= 0 && Math.hypot(player.position.x - P.x, player.position.y - P.y) < 50) { send(player, P, Q); S.cd = 25; }
        if (c.blocks && typeof body !== "undefined") {
          for (const bd of body) {
            if ((bd.__nmmPortal || 0) > m.cycle || bd === m.holdingTarget) continue;
            if (Math.hypot(bd.position.x - P.x, bd.position.y - P.y) < 45) { send(bd, P, Q); bd.__nmmPortal = m.cycle + 25; }
          }
        }
      }
    },
    draw() {
      const S = this.s;
      for (const [P, col] of [[S.A, "#1e90ff"], [S.B, "#ff8c00"]]) {
        if (!P) continue;
        ctx.beginPath(); ctx.ellipse(P.x, P.y, 9, 42, Math.atan2(P.ny, P.nx), 0, TAU);
        ctx.fillStyle = col + "55"; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = col; ctx.stroke();
      }
    },
  });

  NM.register({
    id: "ferro", name: "Ferrofluid", cat: "weapons", src: "n-scythe fluid.js / n-gon upgraded MRFF",
    desc: "A swarm of magnetic fluid orbits you. Hold fire to send it flowing toward your cursor, where it shreds mobs. Drains energy while firing.",
    settings: {
      dmg: { type: "range", label: "Damage", min: 0.5, max: 3, step: 0.1, def: 1 },
      count: { type: "range", label: "Droplets", min: 10, max: 60, step: 5, def: 30 },
    },
    equip: { gun: "ferrofluid" },
    onEnable() {
      this.s.p = [];
      NM.addGun({
        name: "ferrofluid",
        description: "control a swarm of <strong>magnetic fluid</strong><br>hold fire to send it to your cursor, drains <strong class='color-f'>energy</strong>",
        fire() { m.fireCDcycle = m.cycle + 1; },
      });
    },
    onDisable() { NM.removeGun("ferrofluid"); },
    onLevel() { this.s.p = []; },
    tick(c) {
      const S = this.s;
      if (!NM.gunActive("ferrofluid")) { S.p = []; return; }
      while (S.p.length < c.count) S.p.push({ x: m.pos.x + (Math.random() - 0.5) * 40, y: m.pos.y + (Math.random() - 0.5) * 40, vx: 0, vy: 0, o: Math.random() * TAU });
      S.p.length = c.count;
      const firing = input.fire && m.energy > 0.02;
      if (firing) m.energy -= 0.004;
      const tgt = firing ? simulation.mouseInGame : null;
      const mobs = NM.mobs();
      for (const p of S.p) {
        const tx = tgt ? tgt.x : m.pos.x + Math.cos(m.cycle * 0.05 + p.o) * 70;
        const ty = tgt ? tgt.y : m.pos.y + Math.sin(m.cycle * 0.05 + p.o) * 70;
        p.vx = (p.vx + (tx - p.x) * 0.02 + (Math.random() - 0.5) * 1.5) * 0.9;
        p.vy = (p.vy + (ty - p.y) * 0.02 + (Math.random() - 0.5) * 1.5) * 0.9;
        if (NM.isWall(p.x + p.vx, p.y + p.vy)) { p.vx *= -0.4; p.vy *= -0.4; } else { p.x += p.vx; p.y += p.vy; }
        if (!firing) continue;
        for (const mb of mobs) {
          if (mb.alive && Math.hypot(mb.position.x - p.x, mb.position.y - p.y) < mb.radius + 8) { NM.hitMob(mb, 0.0045 * c.dmg); break; }
        }
      }
    },
    draw() {
      const S = this.s;
      if (!S.p.length) return;
      ctx.beginPath();
      for (const p of S.p) { ctx.moveTo(p.x + 9, p.y); ctx.arc(p.x, p.y, 9, 0, TAU); }
      ctx.fillStyle = "#1b1030"; ctx.fill();
      ctx.beginPath();
      for (const p of S.p) { ctx.moveTo(p.x - 1, p.y - 3); ctx.arc(p.x - 3, p.y - 3, 2, 0, TAU); }
      ctx.fillStyle = "rgba(170,140,255,0.8)"; ctx.fill();
    },
  });

  /* ---------------- fields ---------------- */
  NM.register({
    id: "tachyon", name: "Tachyonic field", cat: "fields", src: "n-scythe by Whyisthisnotavalable",
    desc: "Hold field to dash faster than light in the direction you press (or toward your cursor). You are intangible while dashing and slice through mobs.",
    settings: {
      speed: { type: "range", label: "Dash speed", min: 0.5, max: 2, step: 0.1, def: 1 },
      cost: { type: "range", label: "Energy cost", min: 0.3, max: 2, step: 0.1, def: 1 },
    },
    equip: { field: "tachyonic field" },
    onEnable() {
      const M = this, S = this.s;
      S.trail = []; S.dash = -99; S.cd = new Map();
      NM.addField({
        name: "tachyonic field",
        description: "hold field to <strong>dash</strong> faster than light<br>you are <strong>intangible</strong> while dashing and cut through mobs<br>drains <strong class='color-f'>energy</strong>",
        effect() {
          m.fieldMeterColor = "#0af";
          m.eyeFillColor = m.fieldMeterColor;
          m.hold = function () {
            NM.fieldBase(() => {
              if (m.energy < 0.03) return;
              let dx = (input.right ? 1 : 0) - (input.left ? 1 : 0), dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
              if (!dx && !dy) { dx = Math.cos(m.angle); dy = Math.sin(m.angle); }
              const d = Math.hypot(dx, dy); dx /= d; dy /= d;
              const sp = 24 * M.cfg.speed;
              Matter.Body.setVelocity(player, { x: player.velocity.x * 0.7 + dx * sp * 0.3, y: player.velocity.y * 0.7 + dy * sp * 0.3 });
              player.force.y -= player.mass * NM.grav();
              m.immuneCycle = Math.max(m.immuneCycle || 0, m.cycle + 4);
              m.energy -= 0.013 * M.cfg.cost;
              S.dash = m.cycle;
              for (const mb of NM.mobs()) {
                if (!mb.alive || (S.cd.get(mb) || 0) > m.cycle) continue;
                if (Math.hypot(mb.position.x - player.position.x, mb.position.y - player.position.y) < mb.radius + 40) {
                  S.cd.set(mb, m.cycle + 15); NM.hitMob(mb, 0.12);
                }
              }
            });
          };
        },
      });
    },
    onDisable() { NM.removeField("tachyonic field"); },
    tick() {
      const S = this.s;
      if (m.cycle - S.dash < 2) S.trail.push({ x: player.position.x, y: player.position.y, t: 14 });
      for (let i = S.trail.length - 1; i >= 0; i--) if (--S.trail[i].t <= 0) S.trail.splice(i, 1);
    },
    draw() {
      for (const p of this.s.trail) {
        ctx.beginPath(); ctx.arc(p.x, p.y, 30, 0, TAU);
        ctx.fillStyle = `rgba(0,170,255,${p.t / 60})`; ctx.fill();
      }
    },
  });

  NM.register({
    id: "singularity", name: "Singularity field", cat: "fields", src: "mod menu original",
    desc: "Hold field to open a gravity well at your cursor that drags in mobs and blocks and crushes anything at its center.",
    settings: { pull: { type: "range", label: "Pull strength", min: 0.3, max: 3, step: 0.1, def: 1 } },
    equip: { field: "singularity field" },
    onEnable() {
      const M = this, S = this.s;
      S.on = -99; S.at = { x: 0, y: 0 };
      NM.addField({
        name: "singularity field",
        description: "hold field to open a <strong>gravity well</strong> at your cursor<br>pulls in mobs and blocks, crushes them at the center<br>drains <strong class='color-f'>energy</strong>",
        effect() {
          m.fieldMeterColor = "#606";
          m.eyeFillColor = m.fieldMeterColor;
          m.hold = function () {
            NM.fieldBase(() => {
              if (m.energy < 0.03) return;
              const mi = simulation.mouseInGame;
              let dx = mi.x - m.pos.x, dy = mi.y - m.pos.y;
              const d = Math.hypot(dx, dy), max = 600;
              if (d > max) { dx *= max / d; dy *= max / d; }
              const P = { x: m.pos.x + dx, y: m.pos.y + dy };
              S.at = P; S.on = m.cycle;
              m.energy -= 0.008;
              const pull = (bd, k) => {
                const ex = P.x - bd.position.x, ey = P.y - bd.position.y, e = Math.hypot(ex, ey);
                if (e > 420 || e < 1) return e;
                const f = 0.0012 * M.cfg.pull * k * (1 - e / 420) * bd.mass;
                bd.force.x += (ex / e) * f; bd.force.y += (ey / e) * f;
                return e;
              };
              for (const mb of NM.mobs()) if (mb.alive && pull(mb, 1) < mb.radius + 50) NM.hitMob(mb, 0.01);
              if (typeof body !== "undefined") for (const bd of body) if (bd !== m.holdingTarget) pull(bd, 1.5);
            });
          };
        },
      });
    },
    onDisable() { NM.removeField("singularity field"); },
    draw() {
      const S = this.s;
      if (m.cycle - S.on > 1) return;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath(); ctx.arc(S.at.x, S.at.y, 20 + ((m.cycle * 2 + i * 40) % 120), 0, TAU);
        ctx.strokeStyle = "rgba(100,0,100,0.35)"; ctx.lineWidth = 2; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(S.at.x, S.at.y, 14, 0, TAU); ctx.fillStyle = "#000"; ctx.fill();
    },
  });

  /* ---------------- tech pack ---------------- */
  const PACK = [
    ["nanite regeneration", "<strong class='color-h'>heal</strong> <strong>1%</strong> of max health each second", 3],
    ["static discharge", "periodically <strong>zap</strong> the nearest mob you can see<br>more copies zap faster", 3],
    ["orbital shards", "<strong>2</strong> shards orbit you and cut mobs they touch", 3],
    ["kinetic boots", "landing on a mob while falling fast <strong>damages</strong> it and bounces you up", 1],
    ["momentum battery", "moving fast generates <strong class='color-f'>energy</strong>", 1],
  ];
  NM.register({
    id: "techpack", name: "Community tech pack", cat: "tech", src: "built on the addTech helper from landgreen/n-gon #411", needsTech: true,
    desc: "Adds 5 tech to the pool: nanite regeneration, static discharge, orbital shards, kinetic boots and momentum battery.",
    settings: { dmg: { type: "range", label: "Damage", min: 0.5, max: 3, step: 0.1, def: 1 } },
    equip: { tech: PACK.map((p) => p[0]) },
    onEnable() {
      const S = this.s;
      S.bolts = []; S.cd = new Map();
      for (const [name, description, maxCount] of PACK) NM.addTech({ name, description, maxCount, frequency: 2 });
    },
    onDisable() { PACK.forEach((p) => NM.removeTech(p[0])); },
    tick(c) {
      const S = this.s, mobs = NM.mobs();
      const nr = NM.tc("nanite regeneration");
      if (nr && m.cycle % 60 === 0 && m.health < m.maxHealth) NM.heal(0.01 * nr * m.maxHealth);
      const sd = NM.tc("static discharge");
      if (sd && m.cycle % Math.round(90 / sd) === 0) {
        const t = NM.nearestMob(450);
        if (t) { NM.hitMob(t, 0.1 * c.dmg); S.bolts.push({ x1: m.pos.x, y1: m.pos.y, x2: t.position.x, y2: t.position.y, t: 8 }); }
      }
      const os = NM.tc("orbital shards") * 2;
      S.shards = [];
      for (let i = 0; i < os; i++) {
        const a = m.cycle * 0.06 + (i * TAU) / os, x = m.pos.x + Math.cos(a) * 90, y = m.pos.y + Math.sin(a) * 90;
        S.shards.push({ x, y, a });
        for (const mb of mobs) {
          if (!mb.alive || (S.cd.get(mb) || 0) > m.cycle) continue;
          if (Math.hypot(mb.position.x - x, mb.position.y - y) < mb.radius + 10) { S.cd.set(mb, m.cycle + 10); NM.hitMob(mb, 0.04 * c.dmg); }
        }
      }
      if (NM.tc("kinetic boots") && player.velocity.y > 9) {
        for (const mb of mobs) {
          if (!mb.alive) continue;
          const dx = Math.abs(mb.position.x - player.position.x), dy = mb.position.y - player.position.y;
          if (dx < mb.radius + 20 && dy > 0 && dy < mb.radius + 50) {
            NM.hitMob(mb, 0.025 * player.velocity.y * c.dmg);
            Matter.Body.setVelocity(player, { x: player.velocity.x, y: -12 });
            break;
          }
        }
      }
      if (NM.tc("momentum battery")) {
        const sp = Math.hypot(player.velocity.x, player.velocity.y);
        if (sp > 7 && m.energy < m.maxEnergy) m.energy = Math.min(m.maxEnergy, m.energy + (sp - 7) * 0.0006);
      }
      for (let i = S.bolts.length - 1; i >= 0; i--) if (--S.bolts[i].t <= 0) S.bolts.splice(i, 1);
    },
    draw() {
      const S = this.s;
      for (const B of S.bolts) {
        ctx.beginPath(); ctx.moveTo(B.x1, B.y1);
        for (let i = 1; i < 6; i++) ctx.lineTo(B.x1 + ((B.x2 - B.x1) * i) / 6 + (Math.random() - 0.5) * 24, B.y1 + ((B.y2 - B.y1) * i) / 6 + (Math.random() - 0.5) * 24);
        ctx.lineTo(B.x2, B.y2);
        ctx.lineWidth = 2; ctx.strokeStyle = `rgba(0,180,255,${B.t / 8})`; ctx.stroke();
      }
      for (const s of S.shards || []) {
        ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.a);
        ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(0, -5); ctx.lineTo(10, 0); ctx.lineTo(0, 5); ctx.closePath();
        ctx.fillStyle = "#bde"; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = "#000"; ctx.stroke(); ctx.restore();
      }
    },
  });

  /* ---------------- HUD ---------------- */
  NM.register({
    id: "minimap", name: "Minimap", cat: "hud", src: "n-scythe minmap.js",
    desc: "A small map of the area around you with walls, blocks, power ups and mobs.",
    settings: {
      size: { type: "range", label: "Size (px)", min: 120, max: 320, step: 10, def: 190 },
      zoom: { type: "range", label: "World units per pixel", min: 6, max: 30, step: 1, def: 14 },
      corner: { type: "select", label: "Corner", options: ["bottom-right", "bottom-left", "top-right"], def: "bottom-right" },
    },
    hud(c, g, W, H) {
      const S = c.size, sc = 1 / c.zoom, pad = 14;
      const x0 = c.corner === "bottom-left" ? pad : W - S - pad;
      const y0 = c.corner === "top-right" ? 120 : H - S - (c.corner === "bottom-right" ? 60 : 60);
      const cx = x0 + S / 2, cy = y0 + S / 2, px = m.pos.x, py = m.pos.y, half = S / 2 / sc;
      const tx = (x) => cx + (x - px) * sc, ty = (y) => cy + (y - py) * sc;
      const vis = (bd) => bd.bounds && !(bd.bounds.max.x < px - half || bd.bounds.min.x > px + half || bd.bounds.max.y < py - half || bd.bounds.min.y > py + half);
      const shapes = (arr, fill) => {
        g.beginPath();
        for (const bd of arr) {
          if (!vis(bd)) continue;
          const v = bd.vertices;
          g.moveTo(tx(v[0].x), ty(v[0].y));
          for (let i = 1; i < v.length; i++) g.lineTo(tx(v[i].x), ty(v[i].y));
          g.closePath();
        }
        g.fillStyle = fill; g.fill();
      };
      g.save();
      g.beginPath(); g.rect(x0, y0, S, S);
      g.fillStyle = "rgba(255,255,255,0.85)"; g.fill(); g.lineWidth = 2; g.strokeStyle = "#000"; g.stroke();
      g.clip();
      if (typeof map !== "undefined") shapes(map, "#3a3a3a");
      if (typeof body !== "undefined") shapes(body, "#9aa0a6");
      if (typeof powerUp !== "undefined") for (const p of powerUp) { g.beginPath(); g.arc(tx(p.position.x), ty(p.position.y), 3, 0, TAU); g.fillStyle = p.color || "#0af"; g.fill(); }
      g.fillStyle = "#e0243a";
      for (const mb of NM.mobs()) { if (!mb.alive) continue; g.beginPath(); g.arc(tx(mb.position.x), ty(mb.position.y), Math.max(2, mb.radius * sc), 0, TAU); g.fill(); }
      g.translate(cx, cy); g.rotate(m.angle);
      g.beginPath(); g.moveTo(7, 0); g.lineTo(-5, -5); g.lineTo(-5, 5); g.closePath(); g.fillStyle = "#000"; g.fill();
      g.restore();
    },
  });

  NM.register({
    id: "stopwatch", name: "Speedrun timer", cat: "hud", src: "n-stopwatch by kgurchiek",
    desc: "Shows total run time and the current level's time, with splits for the levels you just cleared. Counts game frames, so pausing doesn't count.",
    settings: { splits: { type: "range", label: "Splits shown", min: 0, max: 8, step: 1, def: 3 } },
    onEnable() { this.s = { start: m.cycle, lvl: m.cycle, splits: [], last: m.cycle, name: NM.levelName() }; },
    onLevel() {
      const S = this.s;
      S.splits.unshift({ name: S.name, t: m.cycle - S.lvl });
      S.splits.length = Math.min(S.splits.length, 12);
      S.lvl = m.cycle; S.name = NM.levelName();
    },
    hud(c, g, W) {
      const S = this.s;
      if (m.cycle < S.last) { S.start = S.lvl = m.cycle; S.splits = []; S.name = NM.levelName(); }
      S.last = m.cycle;
      const fmt = (f) => { const s = f / 60, mm = Math.floor(s / 60); return `${mm}:${(s % 60).toFixed(2).padStart(5, "0")}`; };
      g.save(); g.textAlign = "center"; g.textBaseline = "top";
      g.font = "bold 22px Arial, Helvetica, sans-serif"; g.fillStyle = "#000";
      g.fillText(fmt(m.cycle - S.start), W / 2, 10);
      g.font = "14px Arial, Helvetica, sans-serif"; g.fillStyle = "#333";
      g.fillText(`${S.name}  ${fmt(m.cycle - S.lvl)}`, W / 2, 36);
      g.fillStyle = "#777";
      S.splits.slice(0, c.splits).forEach((sp, i) => g.fillText(`${sp.name}  ${fmt(sp.t)}`, W / 2, 56 + i * 17));
      g.restore();
    },
  });

  NM.register({
    id: "fps", name: "Performance readout", cat: "hud", src: "mod menu original",
    desc: "Frames per second plus how many mobs, blocks and bullets are alive. Handy for spotting lag.",
    settings: {},
    hud(c, g, W) {
      g.save(); g.font = "12px Arial, Helvetica, sans-serif"; g.textAlign = "right"; g.textBaseline = "top";
      g.fillStyle = NM.fps < 45 ? "#c00" : "#333";
      const nb = typeof body !== "undefined" ? body.length : 0, nu = typeof bullet !== "undefined" ? bullet.length : 0;
      g.fillText(`${NM.fps} fps`, W - 12, 8);
      g.fillStyle = "#555";
      g.fillText(`${NM.mobs().length} mobs, ${nb} blocks, ${nu + NM.proj.length} bullets`, W - 12, 24);
      g.restore();
    },
  });

  NM.register({
    id: "hpbars", name: "Mob health bars", cat: "hud", src: "mod menu original",
    desc: "Draws a health bar above every mob.",
    settings: { always: { type: "toggle", label: "Show on undamaged mobs", def: false } },
    draw(c) {
      for (const mb of NM.mobs()) {
        if (!mb.alive || (!c.always && mb.health >= 1)) continue;
        const h = Math.max(0, Math.min(1, mb.health)), w = Math.max(30, mb.radius * 1.6);
        const x = mb.position.x - w / 2, y = mb.position.y - mb.radius - 18;
        ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fillRect(x - 1, y - 1, w + 2, 7);
        ctx.fillStyle = `hsl(${h * 120},85%,45%)`; ctx.fillRect(x, y, w * h, 5);
      }
    },
  });

  NM.register({
    id: "dmgnums", name: "Damage numbers", cat: "hud", src: "mod menu original",
    desc: "Floating numbers show how much of a mob's health each hit removed, in percent. Works with every gun, field and tech.",
    settings: { size: { type: "range", label: "Text size", min: 12, max: 32, step: 1, def: 18 } },
    onEnable() { this.s = { last: new WeakMap(), nums: [], recent: new WeakMap() }; },
    tick() {
      const S = this.s;
      for (const mb of NM.mobs()) {
        const prev = S.last.get(mb);
        if (prev !== undefined && mb.health < prev - 0.0005) {
          const v = (prev - Math.max(0, mb.health)) * 100, r = S.recent.get(mb);
          if (r && r.life > 32) { r.v += v; r.x = mb.position.x; }
          else { const n = { x: mb.position.x + (Math.random() - 0.5) * 20, y: mb.position.y - mb.radius, v, life: 45 }; S.nums.push(n); S.recent.set(mb, n); }
        }
        S.last.set(mb, mb.health);
      }
      for (let i = S.nums.length - 1; i >= 0; i--) { const n = S.nums[i]; n.y -= 1.2; if (--n.life <= 0) S.nums.splice(i, 1); }
    },
    draw(c) {
      ctx.font = `bold ${c.size}px Arial, Helvetica, sans-serif`; ctx.textAlign = "center";
      for (const n of this.s.nums) {
        ctx.globalAlpha = Math.min(1, n.life / 20);
        const t = n.v >= 10 ? Math.round(n.v) : n.v.toFixed(1);
        ctx.lineWidth = 3; ctx.strokeStyle = "#fff"; ctx.strokeText(t, n.x, n.y);
        ctx.fillStyle = n.v >= 25 ? "#d4000f" : "#000"; ctx.fillText(t, n.x, n.y);
      }
      ctx.globalAlpha = 1;
    },
  });

  /* ---------------- controls ---------------- */
  NM.register({
    id: "gamepad", name: "Gamepad support", cat: "controls", src: "n-controller by kgurchiek",
    desc: "Play with a controller. Left stick moves, A jumps, right stick aims, RT fires, LT uses your field, LB and RB switch guns, Start pauses.",
    conflicts: ["aim"],
    settings: {
      dead: { type: "range", label: "Stick dead zone", min: 0.1, max: 0.6, step: 0.05, def: 0.3 },
      aim: { type: "range", label: "Aim distance (px)", min: 100, max: 500, step: 20, def: 260 },
    },
    onEnable() { this.s = { prev: {}, btn: {} }; },
    poll(c) {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const gp = Array.from(pads || []).find((p) => p && p.connected);
      if (!gp) return;
      const S = this.s, ax = (i) => gp.axes[i] || 0, bt = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
      const set = (k, v) => { if (S.prev[k] !== v) { input[k] = v; S.prev[k] = v; } };
      const edge = (i) => { const now = bt(i), was = S.btn[i]; S.btn[i] = now; return now && !was; };
      if (!simulation.paused) {
        set("left", ax(0) < -c.dead); set("right", ax(0) > c.dead);
        set("up", bt(0) || ax(1) < -0.7); set("down", ax(1) > 0.7);
        set("fire", bt(7)); set("field", bt(6) || bt(1));
        const rx = ax(2), ry = ax(3);
        if (Math.hypot(rx, ry) > c.dead && simulation.mouse) {
          simulation.mouse.x = innerWidth / 2 + rx * c.aim;
          simulation.mouse.y = innerHeight / 2 + ry * c.aim;
        }
      }
      const k = input.key || {};
      if (edge(4)) NM.press(k.previousGun || "KeyE");
      if (edge(5)) NM.press(k.nextGun || "KeyQ");
      if (edge(9)) NM.press(k.pause || "KeyP", "p");
    },
    onDisable() { for (const k of ["left", "right", "up", "down", "fire", "field"]) if (this.s.prev && this.s.prev[k]) input[k] = false; },
  });

  NM.register({
    id: "aim", name: "Aim assist", cat: "controls", src: "n-scythe ai.js",
    desc: "Snaps your aim toward the nearest mob you can see. Can be limited to while you hold fire.",
    conflicts: ["gamepad"],
    settings: {
      firing: { type: "toggle", label: "Only while firing", def: true },
      strength: { type: "range", label: "Strength", min: 0.1, max: 1, step: 0.05, def: 0.6 },
      range: { type: "range", label: "Range", min: 300, max: 2000, step: 50, def: 900 },
    },
    look(c) {
      if (!m.alive || (c.firing && !input.fire)) return;
      const t = NM.nearestMob(c.range);
      if (!t) return;
      const want = Math.atan2(t.position.y - m.pos.y, t.position.x - m.pos.x);
      let d = want - m.angle; d = Math.atan2(Math.sin(d), Math.cos(d));
      m.angle += d * c.strength;
    },
  });

  /* ---------------- sandbox & cheats ---------------- */
  NM.register({
    id: "god", name: "God mode", cat: "cheats", src: "mod menu original",
    desc: "You can't take damage and your health stays full.",
    tick() {
      m.immuneCycle = Math.max(m.immuneCycle || 0, m.cycle + 10);
      if (m.health < m.maxHealth) { m.health = m.maxHealth; m.displayHealth && m.displayHealth(); }
    },
  });
  NM.register({
    id: "infammo", name: "Infinite ammo", cat: "cheats", src: "mod menu original",
    desc: "Guns you're carrying never run below 99 ammo.",
    tick() {
      if (m.cycle % 20) return;
      let ch = false;
      for (const i of b.inventory) { const g = b.guns[i]; if (g && Number.isFinite(g.ammo) && g.ammo < 99) { g.ammo = 99; ch = true; } }
      if (ch) simulation.updateGunHUD && simulation.updateGunHUD();
    },
  });
  NM.register({
    id: "infenergy", name: "Infinite energy", cat: "cheats", src: "mod menu original",
    desc: "Your field energy is always full.",
    tick() { if (m.energy < m.maxEnergy) m.energy = m.maxEnergy; },
  });
  NM.register({
    id: "rapid", name: "Fire rate", cat: "cheats", src: "mod menu original",
    desc: "Divides every gun's cooldown, including guns from other mods.",
    settings: { mult: { type: "range", label: "Fire rate multiplier", min: 1.25, max: 6, step: 0.25, def: 2 } },
    tick(c) {
      const S = this.s;
      if (m.fireCDcycle > m.cycle && m.fireCDcycle !== S.last) {
        m.fireCDcycle = m.cycle + Math.ceil((m.fireCDcycle - m.cycle) / c.mult);
        S.last = m.fireCDcycle;
      }
    },
  });
  NM.register({
    id: "gravity", name: "Low gravity", cat: "cheats", src: "mod menu original",
    desc: "Scales gravity for you (and optionally blocks) without changing the level.",
    settings: {
      scale: { type: "range", label: "Gravity", min: 0, max: 1, step: 0.05, def: 0.5 },
      blocks: { type: "toggle", label: "Affect blocks", def: false },
    },
    tick(c) {
      const k = NM.grav() * (1 - c.scale);
      player.force.y -= player.mass * k;
      if (c.blocks && typeof body !== "undefined") for (const bd of body) bd.force.y -= bd.mass * k;
    },
  });
  NM.register({
    id: "speed", name: "Speed boost", cat: "cheats", src: "mod menu original",
    desc: "Makes you run faster.",
    settings: { mult: { type: "range", label: "Speed", min: 1.1, max: 3, step: 0.1, def: 1.6 } },
    tick(c) {
      const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      if (dir && Math.abs(player.velocity.x) < 9 * c.mult) Matter.Body.setVelocity(player, { x: player.velocity.x + dir * 0.35 * (c.mult - 1), y: player.velocity.y });
    },
  });
  const spawnAt = () => ({ x: m.pos.x + Math.cos(m.angle) * 80, y: m.pos.y - 50 });
  const pu = (type) => ({ type: "button", label: `Spawn ${type}`, run() { const p = spawnAt(); powerUps.spawn(p.x, p.y, type); } });
  NM.register({
    id: "sandbox", name: "Sandbox spawner", cat: "cheats", src: "mod menu original",
    desc: "Buttons to spawn power ups and mobs next to you, heal, or skip the level. Open the settings to use them.",
    settings: {
      tech: pu("tech"), gun: pu("gun"), field: pu("field"), heal: pu("heal"), ammo: pu("ammo"), research: pu("research"),
      mob: { type: "button", label: "Spawn a mob", run() { const p = spawnAt(); try { spawn.randomMob(p.x, p.y - 100, Infinity); } catch (e) { NM.toast("This n-gon version can't spawn mobs that way", true); } } },
      full: { type: "button", label: "Full heal", run() { m.health = m.maxHealth; m.energy = m.maxEnergy; m.displayHealth && m.displayHealth(); } },
      next: { type: "button", label: "Skip level", close: true, run() { level.nextLevel(); } },
    },
  });

  /* ---------------- cosmetic ---------------- */
  NM.register({
    id: "trail", name: "Motion trail", cat: "cosmetic", src: "mod menu original",
    desc: "Leaves a fading trail behind you as you move.",
    settings: {
      len: { type: "range", label: "Length", min: 5, max: 60, step: 1, def: 22 },
      color: { type: "color", label: "Color", def: "#00aaff" },
    },
    onEnable() { this.s.p = []; },
    tick(c) { const p = this.s.p; p.push({ x: player.position.x, y: player.position.y }); while (p.length > c.len) p.shift(); },
    draw(c) {
      const p = this.s.p;
      for (let i = 0; i < p.length; i++) {
        ctx.beginPath(); ctx.arc(p[i].x, p[i].y, 6 + (24 * i) / p.length, 0, TAU);
        ctx.globalAlpha = (i / p.length) * 0.22; ctx.fillStyle = c.color; ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
  });
  NM.register({
    id: "crosshair", name: "Crosshair", cat: "cosmetic", src: "mod menu original",
    desc: "Draws a crosshair at your cursor.",
    settings: { color: { type: "color", label: "Color", def: "#000000" }, size: { type: "range", label: "Size", min: 6, max: 30, step: 1, def: 12 } },
    draw(c) {
      const p = simulation.mouseInGame, s = c.size;
      if (!p) return;
      ctx.strokeStyle = c.color; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x - s * 1.6, p.y); ctx.lineTo(p.x - s * 0.5, p.y); ctx.moveTo(p.x + s * 0.5, p.y); ctx.lineTo(p.x + s * 1.6, p.y);
      ctx.moveTo(p.x, p.y - s * 1.6); ctx.lineTo(p.x, p.y - s * 0.5); ctx.moveTo(p.x, p.y + s * 0.5); ctx.lineTo(p.x, p.y + s * 1.6);
      ctx.stroke();
    },
  });
  const hexToHsl = (hex) => {
    const n = parseInt(hex.slice(1), 16), r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, bl = (n & 255) / 255;
    const mx = Math.max(r, g, bl), mn = Math.min(r, g, bl), l = (mx + mn) / 2, d = mx - mn;
    let h = 0, s = 0;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      h = mx === r ? ((g - bl) / d) % 6 : mx === g ? (bl - r) / d + 2 : (r - g) / d + 4;
      h *= 60; if (h < 0) h += 360;
    }
    return { hue: h, sat: s * 100, light: l * 100 };
  };
  NM.register({
    id: "skin", name: "Skin painter", cat: "cosmetic", src: "mod menu original",
    desc: "Recolor your player with a fixed color or a rainbow cycle. Your original color comes back when you turn it off.",
    settings: {
      mode: { type: "select", label: "Mode", options: ["rainbow", "custom"], def: "rainbow" },
      color: { type: "color", label: "Custom color", def: "#ff3366" },
      speed: { type: "range", label: "Rainbow speed", min: 0.5, max: 8, step: 0.5, def: 2 },
    },
    onEnable() { this.s.orig = m.color ? Object.assign({}, m.color) : null; },
    onDisable() { if (this.s.orig && m.color) { Object.assign(m.color, this.s.orig); m.setFillColors && m.setFillColors(); } },
    tick(c) {
      if (!m.color || !m.setFillColors) return;
      const want = c.mode === "rainbow" ? { hue: (m.cycle * c.speed) % 360, sat: 90, light: 60 } : hexToHsl(c.color);
      const key = `${Math.round(want.hue)}|${Math.round(want.sat)}|${Math.round(want.light)}`;
      if (key === this.s.key) return;
      this.s.key = key;
      Object.assign(m.color, want);
      m.setFillColors();
    },
  });

  // make every conflict two-way
  for (const mod of NM.mods) for (const cid of mod.conflicts) { const o = NM.byId[cid]; if (o && !o.conflicts.includes(mod.id)) o.conflicts.push(mod.id); }

  /* ======================================================================
     UI
     ====================================================================== */
  const CATS = [
    { id: "all", name: "All mods", n: 0, color: "#000" },
    { id: "weapons", name: "Weapons", n: 3, color: "#0a6fb3" },
    { id: "fields", name: "Fields", n: 4, color: "#7a2ee0" },
    { id: "tech", name: "Tech", n: 5, color: "#d9480f" },
    { id: "hud", name: "HUD", n: 6, color: "#0e8f5c" },
    { id: "controls", name: "Controls", n: 7, color: "#4b5563" },
    { id: "cheats", name: "Sandbox and cheats", n: 8, color: "#c2185b" },
    { id: "cosmetic", name: "Cosmetic", n: 9, color: "#a87800" },
  ];
  const CAT = Object.fromEntries(CATS.map((c) => [c.id, c]));
  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const poly = (n, r = 14, c = 17) => {
    const p = [];
    for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i * TAU) / n; p.push(`${(c + r * Math.cos(a)).toFixed(1)},${(c + r * Math.sin(a)).toFixed(1)}`); }
    return p.join(" ");
  };
  const shape = (n, cls = "") => n ? `<svg class="${cls}" viewBox="0 0 34 34" aria-hidden="true"><polygon points="${poly(n)}"/></svg>`
    : `<svg class="${cls}" viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="14"/></svg>`;

  const CSS = `
#nmm-root{position:fixed;inset:0;z-index:100000;display:none;align-items:center;justify-content:center;background:rgba(230,233,236,.7);backdrop-filter:blur(3px);font:14px/1.45 Arial,Helvetica,sans-serif;color:#000}
#nmm-root.open{display:flex}
#nmm-root *{box-sizing:border-box}
#nmm-root button,#nmm-root input,#nmm-root select{font:inherit;color:inherit}
#nmm-root :focus-visible{outline:2px solid #0a6fb3;outline-offset:2px}
.nmm-panel{width:min(1000px,96vw);height:min(700px,92vh);background:#fff;border:2px solid #000;display:grid;grid-template-rows:auto 1fr auto;box-shadow:10px 10px 0 rgba(0,0,0,.08)}
.nmm-head{display:flex;align-items:center;gap:14px;padding:12px 16px;border-bottom:2px solid #000}
.nmm-logo{width:34px;height:34px;fill:none;stroke:#000;stroke-width:2.5;transition:transform .5s}
#nmm-root.open .nmm-logo{transform:rotate(60deg)}
.nmm-title{font-size:22px;font-weight:bold;letter-spacing:-.5px;margin:0}
.nmm-title small{font-weight:normal;font-size:12px;color:#666;margin-left:6px}
.nmm-search{flex:1;max-width:360px;margin-left:auto;padding:7px 10px;border:1.5px solid #000;background:#fff}
.nmm-x{width:34px;height:34px;border:1.5px solid #000;background:#fff;cursor:pointer;font-size:18px;line-height:1}
.nmm-x:hover{background:#000;color:#fff}
.nmm-body{display:grid;grid-template-columns:210px 1fr;min-height:0}
.nmm-rail{border-right:1px solid #000;padding:8px 0;overflow:auto}
.nmm-cat{display:flex;align-items:center;gap:10px;width:100%;padding:8px 14px;border:0;background:none;cursor:pointer;text-align:left}
.nmm-cat svg{width:22px;height:22px;flex:none;fill:none;stroke:var(--c);stroke-width:3}
.nmm-cat span{flex:1}
.nmm-cat em{font-style:normal;font-size:12px;color:#666}
.nmm-cat:hover{background:#f2f4f5}
#nmm-root .nmm-cat[aria-current="true"]{background:#000;color:#fff}
.nmm-cat[aria-current="true"] svg{stroke:#fff}
.nmm-cat[aria-current="true"] em{color:#ccc}
.nmm-list{overflow:auto;padding:0 0 20px}
.nmm-group{display:flex;align-items:center;gap:8px;padding:16px 18px 6px;font-weight:bold;font-size:13px;color:var(--c)}
.nmm-group svg{width:14px;height:14px;fill:var(--c);stroke:none}
.nmm-row{display:grid;grid-template-columns:52px 1fr auto;gap:4px 10px;padding:12px 18px 12px 10px;border-bottom:1px solid #e2e5e8;align-items:start}
.nmm-row:hover{background:#fafbfc}
.nmm-pick{display:flex;flex-direction:column;align-items:center;gap:1px;cursor:pointer;font-size:11px;color:#555;user-select:none}
.nmm-pick input{position:absolute;opacity:0;width:1px;height:1px}
.nmm-pick svg{width:34px;height:34px;fill:#fff;stroke:#000;stroke-width:2.2;transition:transform .3s,fill .2s}
.nmm-pick:hover svg{stroke-width:3}
.nmm-pick input:checked+svg{fill:var(--c);transform:rotate(var(--r))}
.nmm-pick input:focus-visible+svg{outline:2px solid #0a6fb3;outline-offset:2px}
.nmm-row.sel{background:color-mix(in srgb,var(--c) 7%,#fff)}
.nmm-name label{cursor:pointer}
.nmm-name{font-weight:bold;font-size:15px}
.nmm-src{font-size:12px;color:#6b7075;margin-left:8px}
.nmm-desc{grid-column:2;color:#30353a;max-width:70ch;margin-top:2px}
.nmm-acts{display:flex;gap:6px;grid-row:1;grid-column:3}
.nmm-btn{padding:5px 10px;border:1.5px solid #000;background:#fff;cursor:pointer;white-space:nowrap}
.nmm-btn:hover:not(:disabled){background:#000;color:#fff}
.nmm-btn:disabled{opacity:.35;cursor:default}
.nmm-warn{grid-column:2;font-size:12px;color:#a33}
.nmm-set{grid-column:2/4;display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px 22px;padding:10px 0 4px}
.nmm-set label{display:grid;grid-template-columns:1fr auto;gap:2px 8px;font-size:13px;align-items:center}
.nmm-set input[type=range]{grid-column:1/3;width:100%;accent-color:var(--c)}
.nmm-set output{font-variant-numeric:tabular-nums;color:#444}
.nmm-set select{grid-column:1/3;padding:4px;border:1.5px solid #000;background:#fff}
.nmm-set input[type=color]{width:44px;height:24px;border:1.5px solid #000;padding:0;background:#fff}
.nmm-set input[type=checkbox]{width:18px;height:18px;accent-color:var(--c)}
.nmm-btns{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px}
.nmm-empty{padding:40px 18px;color:#555}
.nmm-foot{display:flex;align-items:center;gap:10px;padding:10px 16px;border-top:2px solid #000;font-size:13px}
.nmm-foot .nmm-count{font-weight:bold}
.nmm-foot .nmm-hint{color:#666;margin-right:auto}
.nmm-foot label{display:flex;gap:6px;align-items:center}
#nmm-toasts{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:100001;display:flex;flex-direction:column;gap:6px;align-items:center;pointer-events:none}
.nmm-toast{background:#fff;border:1.5px solid #000;padding:7px 14px;font:13px Arial,Helvetica,sans-serif;box-shadow:4px 4px 0 rgba(0,0,0,.1);transition:opacity .3s}
.nmm-toast.bad{border-color:#c00;color:#900}
#nmm-hud{position:fixed;inset:0;z-index:5;pointer-events:none}
@media (max-width:720px){.nmm-body{grid-template-columns:1fr}.nmm-rail{display:flex;overflow-x:auto;border-right:0;border-bottom:1px solid #000;padding:0}.nmm-cat{width:auto;white-space:nowrap}.nmm-row{grid-template-columns:46px 1fr}.nmm-acts{grid-column:2;grid-row:auto}.nmm-set{grid-column:2}}
@media (prefers-reduced-motion:reduce){.nmm-logo,.nmm-pick svg,.nmm-toast{transition:none}}
`;

  let root, list, rail, search, countEl, hintEl, tab, hud, hg, toasts;
  const ui = { cat: "all", q: "", open: new Set() };

  NM.toast = (msg, bad) => {
    if (!toasts) { console.log("[mod menu]", msg); return; }
    const t = document.createElement("div");
    t.className = "nmm-toast" + (bad ? " bad" : "");
    t.textContent = msg;
    toasts.appendChild(t);
    while (toasts.children.length > 4) toasts.firstChild.remove();
    setTimeout(() => { t.style.opacity = "0"; setTimeout(() => t.remove(), 300); }, bad ? 4500 : 2200);
  };

  const ctlHTML = (mod) => {
    const parts = [], btns = [];
    for (const [k, s] of Object.entries(mod.settings)) {
      const v = mod.cfg[k];
      if (s.type === "range") parts.push(`<label><span>${esc(s.label)}</span><output>${esc(v)}</output><input type="range" data-set="${k}" min="${s.min}" max="${s.max}" step="${s.step}" value="${v}"></label>`);
      else if (s.type === "toggle") parts.push(`<label><span>${esc(s.label)}</span><input type="checkbox" data-set="${k}" ${v ? "checked" : ""}></label>`);
      else if (s.type === "select") parts.push(`<label><span>${esc(s.label)}</span><span></span><select data-set="${k}">${s.options.map((o) => `<option ${o === v ? "selected" : ""}>${esc(o)}</option>`).join("")}</select></label>`);
      else if (s.type === "color") parts.push(`<label><span>${esc(s.label)}</span><input type="color" data-set="${k}" value="${esc(v)}"></label>`);
      else if (s.type === "button") btns.push(`<button class="nmm-btn" data-run="${k}" ${mod.on && NM.running ? "" : "disabled"} title="${mod.on && NM.running ? "" : "Works during a run"}">${esc(s.label)}</button>`);
    }
    if (btns.length) parts.push(`<div class="nmm-btns">${btns.join("")}</div>`);
    const hasDefaults = Object.values(mod.settings).some((s) => s.type !== "button");
    if (hasDefaults) parts.push(`<div class="nmm-btns"><button class="nmm-btn" data-act="defaults">Reset to defaults</button></div>`);
    return parts.join("");
  };

  const rowHTML = (mod) => {
    const c = CAT[mod.cat], live = NM.running && NM.inWorld() && mod.on;
    let equip = "";
    if (mod.equip) {
      const label = mod.equip.gun ? (NM.hasGun(mod.equip.gun) ? "Equipped" : "Equip") : mod.equip.field ? (mod.on && NM.fieldOn(mod.equip.field) ? "Equipped" : "Equip") : "Give tech";
      const done = label === "Equipped";
      equip = `<button class="nmm-btn" data-act="equip" ${live && !done ? "" : "disabled"} title="${live ? "" : "Select the mod and start a run first"}">${label}</button>`;
    }
    const hasSet = Object.keys(mod.settings).length > 0, open = ui.open.has(mod.id);
    const conf = mod.conflicts.length ? `<div class="nmm-warn">Can't be on at the same time as ${mod.conflicts.map((id) => esc(NM.byId[id].name)).join(", ")}</div>` : "";
    return `<div class="nmm-row${mod.sel ? " sel" : ""}" data-id="${mod.id}" style="--c:${c.color};--r:${180 / c.n}deg">
      <label class="nmm-pick"><input type="checkbox" id="nmm-p-${mod.id}" data-pick ${mod.sel ? "checked" : ""} aria-label="Use ${esc(mod.name)}">${shape(c.n)}<span>${mod.sel ? "on" : "off"}</span></label>
      <div><span class="nmm-name"><label for="nmm-p-${mod.id}">${esc(mod.name)}</label></span><span class="nmm-src">${esc(mod.src)}</span></div>
      <div class="nmm-acts">${equip}${hasSet ? `<button class="nmm-btn" data-act="settings" aria-expanded="${open}">${open ? "Hide settings" : "Settings"}</button>` : ""}</div>
      <div class="nmm-desc">${esc(mod.desc)}</div>${conf}
      ${open ? `<div class="nmm-set">${ctlHTML(mod)}</div>` : ""}
    </div>`;
  };

  NM.render = () => {
    if (!root) return;
    const q = ui.q.trim().toLowerCase();
    const match = (mod) => !q || `${mod.name} ${mod.desc} ${mod.src}`.toLowerCase().includes(q);
    rail.innerHTML = CATS.map((c) => {
      const ms = NM.mods.filter((x) => (c.id === "all" || x.cat === c.id));
      return `<button class="nmm-cat" data-cat="${c.id}" aria-current="${ui.cat === c.id}" style="--c:${c.color}">${shape(c.n)}<span>${esc(c.name)}</span><em>${ms.filter((x) => x.sel).length}/${ms.length}</em></button>`;
    }).join("");
    let html = "";
    const cats = ui.cat === "all" ? CATS.slice(1) : [CAT[ui.cat]];
    for (const c of cats) {
      const ms = NM.mods.filter((x) => x.cat === c.id && match(x));
      if (!ms.length) continue;
      if (ui.cat === "all") html += `<div class="nmm-group" style="--c:${c.color}">${shape(c.n)}${esc(c.name)}</div>`;
      html += ms.map(rowHTML).join("");
    }
    list.innerHTML = html || `<div class="nmm-empty">No mods match “${esc(ui.q)}”. Try a gun, field or feature name.</div>`;
    const sel = NM.mods.filter((x) => x.sel).length;
    countEl.textContent = `${sel} of ${NM.mods.length} selected`;
    hintEl.textContent = NM.running ? "Changes apply right away. Press ` to close." : "Selected mods turn on when you start a run.";
    if (tab) tab.textContent = sel ? `mods (${sel})` : "mods";
    const gp = document.getElementById("enable-gamepad");
    if (gp) gp.style.stroke = NM.byId.gamepad.sel ? "#0b5" : "";
  };

  const setCfg = (mod, k, el) => {
    const s = mod.settings[k];
    let v = s.type === "range" ? parseFloat(el.value) : s.type === "toggle" ? el.checked : el.value;
    mod.cfg[k] = v;
    if (s.type === "range") { const o = el.parentElement.querySelector("output"); if (o) o.textContent = v; }
    mod.onSettings && run(mod, "onSettings");
    NM.save();
  };

  NM.isOpen = () => root && root.classList.contains("open");
  NM.open = () => {
    if (!root || NM.isOpen()) return;
    NM._paused = false;
    try {
      if (NM.running && NM.inWorld() && !simulation.paused && !simulation.isChoosing) { NM.press((input.key && input.key.pause) || "KeyP", "p"); NM._paused = !!simulation.paused; }
    } catch (e) {}
    root.classList.add("open");
    NM.render();
    setTimeout(() => { if (search && root && root.classList.contains("open")) search.focus(); }, 30);
  };
  NM.close = () => {
    if (!NM.isOpen()) return;
    root.classList.remove("open");
    try { if (NM._paused && simulation.paused) NM.press((input.key && input.key.pause) || "KeyP", "p"); } catch (e) {}
    NM._paused = false;
  };
  NM.toggle = () => (NM.isOpen() ? NM.close() : NM.open());

  const buildUI = () => {
    const st = document.createElement("style"); st.id = "nmm-style"; st.textContent = CSS; document.head.appendChild(st);
    hud = document.createElement("canvas"); hud.id = "nmm-hud"; document.body.appendChild(hud); hg = hud.getContext("2d");
    toasts = document.createElement("div"); toasts.id = "nmm-toasts"; toasts.setAttribute("aria-live", "polite"); document.body.appendChild(toasts);
    // "mods" tab in the main menu's left column (the <details id="mods-details"> in index.html)
    tab = document.getElementById("mods-summary") || (document.getElementById("mods-details") && document.getElementById("mods-details").querySelector("summary"));
    if (!tab) {
      // fallback if index.html doesn't have the tab yet
      const info = document.getElementById("info");
      if (info) {
        const wrap = document.createElement("div");
        wrap.innerHTML = `<details id="mods-details" name="front-page-group"><summary id="mods-summary">mods</summary></details>`;
        tab = wrap.querySelector("summary");
        const mp = document.getElementById("multiplayer-details");
        if (mp && mp.parentElement && mp.parentElement.parentElement === info) mp.parentElement.after(wrap); else info.appendChild(wrap);
      }
    }
    // Always intercept the tab, including when it came from the game's own
    // index.html. Otherwise the native <details> only expands/collapses.
    if (tab) {
      tab.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const details = tab.closest("details");
        if (details) details.open = false;
        NM.open();
      });
      tab.setAttribute("role", "button");
      tab.setAttribute("aria-haspopup", "dialog");
    }
    // the built-in gamepad mod replaces the remote controller script button in settings
    const gp = document.getElementById("enable-gamepad");
    if (gp) gp.onclick = () => NM.select("gamepad", !NM.byId.gamepad.sel);

    root = document.createElement("div"); root.id = "nmm-root";
    root.innerHTML = `<div class="nmm-panel" role="dialog" aria-modal="true" aria-labelledby="nmm-t">
      <div class="nmm-head"><svg class="nmm-logo" viewBox="0 0 34 34" aria-hidden="true"><polygon points="${poly(6, 15)}"/><polygon points="${poly(3, 8)}"/></svg>
        <h2 class="nmm-title" id="nmm-t">n-gon mods<small>v${VERSION}</small></h2>
        <input class="nmm-search" type="search" placeholder="Search mods" aria-label="Search mods">
        <button class="nmm-x" data-act="close" aria-label="Close">×</button></div>
      <div class="nmm-body"><nav class="nmm-rail" aria-label="Categories"></nav><main class="nmm-list"></main></div>
      <div class="nmm-foot"><span class="nmm-count"></span><span class="nmm-hint"></span>
        <button class="nmm-btn" data-act="allon">Select all</button>
        <button class="nmm-btn" data-act="alloff">Clear selection</button>
        <button class="nmm-btn" data-act="close">Done</button></div></div>`;
    document.body.appendChild(root);
    list = root.querySelector(".nmm-list"); rail = root.querySelector(".nmm-rail"); search = root.querySelector(".nmm-search"); countEl = root.querySelector(".nmm-count"); hintEl = root.querySelector(".nmm-hint");

    root.addEventListener("mousedown", (e) => { if (e.target === root) NM.close(); });
    search.addEventListener("input", () => { ui.q = search.value; NM.render(); });
    root.addEventListener("click", (e) => {
      const cat = e.target.closest("[data-cat]");
      if (cat) { ui.cat = cat.dataset.cat; NM.render(); return; }
      const runBtn = e.target.closest("[data-run]");
      const row = e.target.closest(".nmm-row"), mod = row && NM.byId[row.dataset.id];
      if (runBtn && mod) {
        const s = mod.settings[runBtn.dataset.run];
        if (s.close) NM.close();
        try { s.run(mod); NM.toast(`${s.label}: done`); } catch (err) { NM.toast(`${s.label} failed: ${err.message}`, true); }
        return;
      }
      const act = e.target.closest("[data-act]");
      if (!act) return;
      const a = act.dataset.act;
      if (a === "close") return NM.close();
      if (a === "alloff") { NM.mods.filter((x) => x.sel).forEach((x) => NM.select(x.id, false, true)); NM.toast("Selection cleared"); return NM.render(); }
      if (a === "allon") { NM.mods.filter((x) => !x.sel && !x.conflicts.some((c) => NM.byId[c].sel)).forEach((x) => NM.select(x.id, true, true)); NM.toast("All mods selected (aim assist stays off because it conflicts with gamepad)"); return NM.render(); }
      if (!mod) return;
      if (a === "settings") { ui.open.has(mod.id) ? ui.open.delete(mod.id) : ui.open.add(mod.id); NM.render(); }
      else if (a === "defaults") { mod.cfg = defaults(mod); mod.onSettings && run(mod, "onSettings"); NM.save(); NM.render(); NM.toast(`${mod.name} settings reset`); }
      else if (a === "equip") {
        const q = mod.equip;
        if (q.gun) NM.giveGun(q.gun);
        else if (q.field) NM.equipField(q.field);
        else if (q.tech) q.tech.forEach((n) => NM.tc(n) === 0 && NM.giveTech(n));
        NM.toast(`${mod.name} equipped`); NM.render();
      }
    });
    root.addEventListener("input", (e) => {
      const el = e.target;
      const row = el.closest(".nmm-row");
      if (row && el.hasAttribute("data-pick")) { NM.select(row.dataset.id, el.checked); return; }
      if (row && el.dataset.set) setCfg(NM.byId[row.dataset.id], el.dataset.set, el);
    });
    // keyboard: backtick toggles; while open, keys never reach the game
    const keyGuard = (e) => {
      if (NM._synth) return;
      if (e.code === "Backquote" && !(e.target && e.target.matches && e.target.matches("input[type=search]"))) {
        if (e.type === "keydown") NM.toggle();
        e.preventDefault(); e.stopImmediatePropagation(); return;
      }
      if (!NM.isOpen()) return;
      if (e.type === "keydown" && e.code === "Escape") NM.close();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", keyGuard, true);
    window.addEventListener("keyup", keyGuard, true);
  };

  /* ---------------------------------------------------------- main loop */
  let lastT = performance.now(), acc = 0, frames = 0;
  const drawHUD = () => {
    const dpr = window.devicePixelRatio || 1, W = innerWidth, H = innerHeight;
    if (hud.width !== Math.round(W * dpr) || hud.height !== Math.round(H * dpr)) { hud.width = Math.round(W * dpr); hud.height = Math.round(H * dpr); hud.style.width = W + "px"; hud.style.height = H + "px"; }
    hg.setTransform(dpr, 0, 0, dpr, 0, 0);
    hg.clearRect(0, 0, W, H);
    if (!NM.running || !NM.inWorld() || simulation.paused || simulation.isChoosing) return;
    for (const mod of NM.active) if (mod.hud) { hg.save(); run(mod, "hud", hg, W, H); hg.restore(); }
  };
  const frame = (t) => {
    requestAnimationFrame(frame);
    acc += t - lastT; lastT = t; frames++;
    if (acc > 500) { NM.fps = Math.round((1000 * frames) / acc); acc = 0; frames = 0; }
    if (!ready()) return;
    if (NM.running && simulation.onTitlePage) NM.teardown();
    wrapHooks();
    const k = levelKey();
    if (k !== NM._lk) {
      if (NM._lk !== undefined) { NM.proj.length = 0; for (const mod of NM.active) if (mod.onLevel) run(mod, "onLevel"); }
      NM._lk = k;
    }
    for (const mod of NM.active) if (mod.poll) run(mod, "poll");
    drawHUD();
  };

  const boot = () => {
    // aliases for very old n-gon builds
    if (typeof simulation === "undefined" && typeof game !== "undefined") window.simulation = game;
    if (typeof m === "undefined" && typeof mech !== "undefined") window.m = mech;
    if (!pageReady()) return setTimeout(boot, 250);
    buildUI();
    NM.booted = true;
    wrapStart(simulation, "startGame");
    if (typeof saveGame !== "undefined") wrapStart(saveGame, "continueRun");
    NM.render();
    requestAnimationFrame(frame);
    window.addEventListener("resize", () => { try { drawHUD(); } catch (e) {} });
    console.log(`%cn-gon mod menu v${VERSION} loaded: open the mods tab or press \``, "font-weight:bold");
  };
  boot();
})();
