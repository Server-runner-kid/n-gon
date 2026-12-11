/* ==========================================================================
   n-gon mod menu  (NMM)  v1.1.1 (fixed open/toggle)
   ========================================================================== */
(() => {
  "use strict";
  if (window.NMM && window.NMM.version) {
    try { window.NMM.toggle(); } catch (e) {}
    return;
  }

  const VERSION = "1.1.1";
  const STORE = "nmm.state.v1";
  const TAU = Math.PI * 2;
  const NM = (window.NMM = { version: VERSION, mods: [], byId: {}, active: [], proj: [], fps: 60 });

  /* ---------------------------------------------------------------- compat */
  const ready = () =>
    typeof m !== "undefined" && typeof b !== "undefined" && typeof simulation !== "undefined" &&
    typeof player !== "undefined" && typeof Matter !== "undefined" && typeof ctx !== "undefined";
  // Menu and hotkey only need document.body; game globals may attach later or per-run
  const pageReady = () => !!document.body;
  const hasTech = () => typeof tech !== "undefined" && Array.isArray(tech.tech);

  NM.log = (t) => {
    try {
      if (typeof simulation !== "undefined" && simulation.inGameConsole) simulation.inGameConsole(t);
      else if (typeof simulation !== "undefined" && simulation.makeTextLog) simulation.makeTextLog(t);
    } catch (e) {}
  };
  NM.dmg = () => {
    try {
      if (typeof m !== "undefined" && typeof m.damageDone === "number" && isFinite(m.damageDone)) return m.damageDone;
      if (hasTech() && typeof tech.damageFromTech === "function") return tech.damageFromTech();
      if (typeof m !== "undefined" && typeof m.dmgScale === "number") return m.dmgScale;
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
  NM.grav = () => (typeof simulation !== "undefined" && typeof simulation.g === "number" ? simulation.g : 0.0024);
  NM.scale = () => (typeof b !== "undefined" && typeof b.fireCDscale === "number" ? b.fireCDscale : 1);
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
  NM.refreshGunHUD = () => {
    try {
      if (typeof simulation !== "undefined") {
        simulation.makeGunHUD && simulation.makeGunHUD();
        simulation.updateGunHUD && simulation.updateGunHUD();
      }
    } catch (e) {}
  };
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

  /* projectiles ------------------------------------------------------- */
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
    if (!ready() || NM._wc === m.cycle) return;
    if (simulation.onTitlePage || !m.alive || ctx.globalCompositeOperation !== "source-over") return;
    NM._wc = m.cycle;
    const t = ctx.getTransform ? ctx.getTransform() : null;
    try {
      for (const mod of NM.active) if (mod.tick) run(mod, "tick");
      try { updateProj(); } catch (e) { NM.proj.length = 0; console.warn("[mod menu]", e); }
      for (const mod of NM.active) if (mod.draw) { ctx.save(); try { run(mod, "draw"); } finally { ctx.restore(); } }
      ctx.save(); try { drawProj(); } catch (e) { NM.proj.length = 0; } finally { ctx.restore(); }
    } finally {
      if (t) ctx.setTransform(t);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    }
  };
  NM.afterLook = () => { for (const mod of NM.active) if (mod.look) run(mod, "look"); };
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
  const WORLD_HOOKS = [() => [typeof b !== "undefined" ? b : null, "bulletDraw"], () => [typeof simulation !== "undefined" ? simulation : null, "drawCircle"]];
  const wrapHooks = () => {
    if (!NM.running || !NM.active.length || !ready()) return;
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
    if (!document.body) return;
    NM._synth = true;
    try {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { code, key: key || "", bubbles: true }));
      document.body.dispatchEvent(new KeyboardEvent("keyup", { code, key: key || "", bubbles: true }));
    } finally { NM._synth = false; }
  };

  /* ======================================================================
     MODS (keep your exact mod definitions from modmenu.js here)
     ====================================================================== */
  const PACK = [
    ["nanite regeneration", "<strong class='color-h'>heal</strong> <strong>1%</strong> of max health each second", 3],
    ["static discharge", "periodically <strong>zap</strong> the nearest mob you can see<br>more copies zap faster", 3],
    ["orbital shards", "<strong>2</strong> shards orbit you and cut mobs they touch", 3],
    ["kinetic boots", "landing on a mob while falling fast <strong>damages</strong> it and bounces you up", 1],
    ["momentum battery", "moving fast generates <strong class='color-f'>energy</strong>", 1],
  ];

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
    if (gp && NM.byId.gamepad) gp.style.stroke = NM.byId.gamepad.sel ? "#0b5" : "";
  };

  const setCfg = (mod, k, el) => {
    const s = mod.settings[k];
    const v = s.type === "range" ? parseFloat(el.value) : s.type === "toggle" ? el.checked : el.value;
    mod.cfg[k] = v;
    if (s.type === "range") { const o = el.parentElement.querySelector("output"); if (o) o.textContent = v; }
    mod.onSettings && run(mod, "onSettings");
    NM.save();
  };

  NM.isOpen = () => !!(root && root.classList.contains("open"));
  NM.open = () => {
    if (!root) buildUI();
    if (!root || NM.isOpen()) return;
    NM._paused = false;
    try {
      if (NM.running && NM.inWorld() && typeof simulation !== "undefined" && !simulation.paused && !simulation.isChoosing) {
        const code = (typeof input !== "undefined" && input.key && input.key.pause) || "KeyP";
        NM.press(code, "p");
        NM._paused = !!simulation.paused;
      }
    } catch (e) {}
    root.classList.add("open");
    NM.render();
    if (search) setTimeout(() => search.focus(), 30);
  };
  NM.close = () => {
    if (!NM.isOpen()) return;
    root.classList.remove("open");
    try {
      if (NM._paused && typeof simulation !== "undefined" && simulation.paused) {
        const code = (typeof input !== "undefined" && input.key && input.key.pause) || "KeyP";
        NM.press(code, "p");
      }
    } catch (e) {}
    NM._paused = false;
  };
  NM.toggle = () => (NM.isOpen() ? NM.close() : NM.open());

  const bindTab = (el) => {
    if (!el || el.__nmmBound) return;
    el.__nmmBound = true;
    el.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const details = el.closest("details");
      if (details) details.open = false;
      NM.open();
    });
  };

  const buildUI = () => {
    if (root) return;
    if (!document.getElementById("nmm-style")) {
      const st = document.createElement("style"); st.id = "nmm-style"; st.textContent = CSS; document.head.appendChild(st);
    }
    hud = document.createElement("canvas"); hud.id = "nmm-hud"; document.body.appendChild(hud); hg = hud.getContext("2d");
    toasts = document.createElement("div"); toasts.id = "nmm-toasts"; toasts.setAttribute("aria-live", "polite"); document.body.appendChild(toasts);

    tab = document.getElementById("mods-summary") || (document.getElementById("mods-details") && document.getElementById("mods-details").querySelector("summary"));
    if (!tab) {
      const info = document.getElementById("info");
      if (info) {
        const wrap = document.createElement("div");
        wrap.innerHTML = `<details id="mods-details" name="front-page-group"><summary id="mods-summary">mods</summary></details>`;
        tab = wrap.querySelector("summary");
        const mp = document.getElementById("multiplayer-details");
        if (mp && mp.parentElement && mp.parentElement.parentElement === info) mp.parentElement.after(wrap); else info.appendChild(wrap);
      }
    }
    bindTab(tab);

    const gp = document.getElementById("enable-gamepad");
    if (gp && NM.byId.gamepad) gp.onclick = () => NM.select("gamepad", !NM.byId.gamepad.sel);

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

    if (!window.__nmmKeyGuard) {
      window.__nmmKeyGuard = true;
      const keyGuard = (e) => {
        if (NM._synth || e.repeat) return;
        const isToggleKey = e.code === "Backquote" || e.key === "`";
        const inSearch = !!(e.target && e.target.matches && e.target.matches("#nmm-root input[type=search]"));
        if (isToggleKey && !inSearch) {
          if (e.type === "keydown") NM.toggle();
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        if (!NM.isOpen()) return;
        if (e.type === "keydown" && e.key === "Escape") NM.close();
        e.stopImmediatePropagation();
      };
      window.addEventListener("keydown", keyGuard, true);
      window.addEventListener("keyup", keyGuard, true);
    }
  };

  /* ---------------------------------------------------------- main loop */
  let lastT = performance.now(), acc = 0, frames = 0;
  const drawHUD = () => {
    if (!hud || !hg) return;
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

  let wrapped = false;
  const boot = () => {
    if (typeof simulation === "undefined" && typeof game !== "undefined") window.simulation = game;
    if (typeof m === "undefined" && typeof mech !== "undefined") window.m = mech;
    if (!pageReady()) return setTimeout(boot, 250);
    buildUI();
    if (!wrapped && typeof simulation !== "undefined") {
      wrapped = true;
      wrapStart(simulation, "startGame");
      if (typeof saveGame !== "undefined") wrapStart(saveGame, "continueRun");
    }
    NM.render();
    if (!window.__nmmLoop) {
      window.__nmmLoop = true;
      requestAnimationFrame(frame);
      window.addEventListener("resize", () => { try { drawHUD(); } catch (e) {} });
    }
    console.log(`%cn-gon mod menu v${VERSION} loaded: open the mods tab or press \``, "font-weight:bold");
  };
  boot();
})();