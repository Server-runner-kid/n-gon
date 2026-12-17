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
  const NM = (window.NMM = window.ngonMods);
  if (!NM) return;
  if (NM._uiLoaded) { try { NM.toggle(); } catch (e) {} return; }
  NM._uiLoaded = true;

  const VERSION = NM.version || "2.0.0";
  const TAU = Math.PI * 2;
  const ready = () =>
    typeof m !== "undefined" && typeof b !== "undefined" && typeof simulation !== "undefined" &&
    typeof player !== "undefined" && typeof Matter !== "undefined" && typeof ctx !== "undefined";
  const pageReady = () => typeof simulation !== "undefined" && typeof m !== "undefined" && !!document.body;
  const hasTech = () => typeof tech !== "undefined" && Array.isArray(tech.tech);
  const run = NM._run;
  const defaults = NM._defaults;
  const updateProj = NM._updateProj;
  const drawProj = NM._drawProj;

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
      if (!simulation.paused && !simulation.isChoosing) {
        NM._prevAlt = NM._curAlt;
        NM._curAlt = !!(typeof input !== "undefined" && input.altFire);
        for (const mod of NM.active) if (mod.tick) run(mod, "tick");
        try { updateProj(); } catch (e) { NM.proj.length = 0; console.warn("[mod menu]", e); }
      }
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

  /* -------------------------------------------------- multiplayer sync */
  const mpRemote = new Map();
  const getRm = (p) => {
    let r = mpRemote.get(p.id);
    if (!r || r.lc !== p.lc) {
      r = { lc: p.lc, _cyc: -1, sword: null, scythes: [], spear: null, waves: [], beams: [], portalShots: [], portalEnds: null, ferro: [], tachyon: [], sing: null, bolts: [], slams: [], trail: [], railArcs: [], cryoBursts: [], cryoThrust: null, whip: null };
      mpRemote.set(p.id, r);
    }
    return r;
  };
  let mpReg = false, mpLastStateJson = "", mpStateTick = 0;
  const mpHasPeers = () => !!(window.ngonMP && window.ngonMP.S && window.ngonMP.S.inGame && !window.ngonMP.S.solo && typeof window.ngonMP.getPeers === "function" && window.ngonMP.getPeers().length > 0);
  const mpEmit = (ev, data) => { if (mpHasPeers()) window.ngonMP.emit("modmenu", ev, data); };
  const gatherMpState = () => {
    const tr = NM.byId.trail, tp = NM.byId.techpack;
    const sn = b.guns && b.guns[18], po = b.guns && b.guns[19], fr = b.guns && b.guns[20], gl = b.guns && b.guns[22], bt = b.guns && b.guns[32], cf = b.guns && b.guns[34];
    const st = {};
    if (po && po.have && po._s && po._s.portals) {
      const e = po._s.portals.ends;
      if (e[0].isPlaced || e[1].isPlaced) {
        st.pe = [
          e[0].isPlaced ? Math.round(e[0].position.x) : null, e[0].isPlaced ? Math.round(e[0].position.y) : null, +e[0].unit.x.toFixed(3), +e[0].unit.y.toFixed(3),
          e[1].isPlaced ? Math.round(e[1].position.x) : null, e[1].isPlaced ? Math.round(e[1].position.y) : null, +e[1].unit.x.toFixed(3), +e[1].unit.y.toFixed(3),
          po._s.size || 1
        ];
      }
    }
    if (sn && b.activeGun === 18 && sn._s && sn._s.c > 0) {
      const max = Math.max(12, sn._s.maxC || 45);
      st.sc = +(Math.min(1, sn._s.c / max)).toFixed(2);
    }
    if (fr && b.activeGun === 20 && fr._s) {
      const mi = simulation.mouseInGame || m.pos;
      st.fr = { n: fr._s.p ? fr._s.p.length : 28, f: !!(input.fire && m.energy > 0.02), x: Math.round(mi.x), y: Math.round(mi.y), sz: +NM.bSize().toFixed(2) };
    }
    if (gl && gl._s && Array.isArray(gl._s.discs) && gl._s.discs.length) {
      const active = [];
      for (let i = 0; i < gl._s.discs.length && active.length < 6; i++) {
        const g = gl._s.discs[i];
        if (g && g.endCycle > simulation.cycle && g.position) {
          active.push([Math.round(g.position.x), Math.round(g.position.y), +(g.angle || 0).toFixed(2), +(g.glRadius || 15).toFixed(1), g.glRoche ? 1 : 0]);
        }
      }
      if (active.length) st.gl = active;
    }
    if (cf && b.activeGun === 34 && cf._s && cf._s.hx != null) {
      st.cf = [Math.round(cf._s.hx), Math.round(cf._s.hy), cf._s.lungeT > 0 ? 1 : 0, cf._s.charge || 0];
    }
    if (bt && bt._s) {
      const aPos = bt._s.targetA && bt._s.targetA.position;
      const bPos = bt._s.targetB && bt._s.targetB.position;
      if (aPos || bPos) {
        st.bt = {
          ax: aPos ? Math.round(aPos.x) : null, ay: aPos ? Math.round(aPos.y) : null,
          bx: bPos ? Math.round(bPos.x) : null, by: bPos ? Math.round(bPos.y) : null,
          on: !!(bt._s.tetherT > 0 && aPos && bPos),
        };
      }
    }
    const fu12 = m.fieldUpgrades && m.fieldUpgrades[12];
    const fu13 = m.fieldUpgrades && m.fieldUpgrades[13];
    const fu14 = m.fieldUpgrades && m.fieldUpgrades[14];
    const fu15 = m.fieldUpgrades && m.fieldUpgrades[15];
    const fu16 = m.fieldUpgrades && m.fieldUpgrades[16];
    const fu17 = m.fieldUpgrades && m.fieldUpgrades[17];
    const fu18 = m.fieldUpgrades && m.fieldUpgrades[18];
    if (m.fieldMode === 12 && fu12 && m.cycle - (fu12.dashCycle || -99) < 4) st.td = 1;
    if (m.fieldMode === 13 && fu13 && m.cycle - (fu13.onCycle || -99) <= 2 && fu13.at) st.sg = { x: Math.round(fu13.at.x), y: Math.round(fu13.at.y) };
    if (m.fieldMode === 14 && fu14 && fu14.phased) st.ph = 1;
    if (m.fieldMode === 15 && fu15 && fu15.isActive) st.pl = 1;
    if (m.fieldMode === 16 && fu16 && fu16.isActive) st.en = 1;
    if (m.fieldMode === 17 && fu17 && (fu17.isActive || fu17.charge > 0.05)) st.rs = Math.max(fu17.isActive ? 0.05 : 0, +(fu17.charge || 0).toFixed(2));
    if (m.fieldMode === 18 && fu18 && fu18.bubble) st.ss = { x: Math.round(fu18.bubble.x), y: Math.round(fu18.bubble.y), r: Math.round(fu18.bubble.r) };
    if (tp && tp.on && NM.tc("orbital shards") > 0) st.os = { n: NM.tc("orbital shards") * 2, sz: +NM.bSize().toFixed(2) };
    if (tr && tr.on) st.tr = { c: tr.cfg.color, l: tr.cfg.len };
    const tcCls = typeof window !== "undefined" ? window.ngonTechClasses : null;
    const activeCls = tcCls && typeof tcCls.getActiveClassId === "function" ? tcCls.getActiveClassId() : null;
    if (activeCls) {
      st.cs = activeCls;
      if (activeCls === "tank" && typeof tcCls.getTankShieldState === "function") {
        const tss = tcCls.getTankShieldState();
        if (tss && tss.max > 0) st.ts = +Math.max(0, Math.min(1, tss.shield / tss.max)).toFixed(2);
      }
    }
    return st;
  };
  const tickMpState = () => {
    if (!mpHasPeers()) { mpLastStateJson = ""; return; }
    mpStateTick++;
    if (mpStateTick % 3 !== 0) return;
    const st = gatherMpState();
    const raw = JSON.stringify(st);
    if (raw !== mpLastStateJson) {
      mpLastStateJson = raw;
      window.ngonMP.setState("modmenu", st);
    }
  };
  const ensureMpSync = () => {
    if (mpReg || !window.ngonMP || typeof window.ngonMP.registerSync !== "function") return;
    mpReg = true;
    window.ngonMP.registerSync("modmenu", {
      onState(p, st) {
        const rm = getRm(p);
        if (st && Array.isArray(st.pe)) rm.portalEnds = st.pe;
        else if (st) rm.portalEnds = null;
      },
      onEvent(p, ev, d) {
        if (!d || typeof d !== "object") return;
        const rm = getRm(p);
        if (ev === "swordSwing") {
          rm.sword = { t: d.tot || 15, tot: d.tot || 15, dir: d.dir || 1, len: d.len || 190, a: d.a || 0, echo: d.ec ? (d.tot || 15) : 0 };
        } else if (ev === "scythe") {
          rm.scythes.push({ x: d.x, y: d.y, vx: d.vx, vy: d.vy, rot: d.rot || 0, R: d.R || 58, t: 0, maxT: d.maxT || 320 });
          if (rm.scythes.length > 16) rm.scythes.shift();
        } else if (ev === "spearThrust") {
          rm.spear = { t: d.tot || 15, tot: d.tot || 15, reach: d.r || 1, sz: d.sz || 1, c: !!d.c, echo: d.ec ? (d.tot || 15) : 0 };
        } else if (ev === "blastWave") {
          rm.waves.push({ x: d.x, y: d.y, a: d.a, halfArc: d.ha || 0.66, R: d.R || 350, t: 12, maxT: 12 });
        } else if (ev === "sniperBeam") {
          rm.beams.push({ x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, w: d.w || 6, cr: !!d.cr, t: 14, maxT: 14 });
        } else if (ev === "portalShot") {
          rm.portalShots.push({ x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, col: d.col || "0,195,255", t: 10, ok: !!d.ok });
          if (Array.isArray(d.pe)) rm.portalEnds = d.pe;
        } else if (ev === "singBurst") {
          rm.singBurst = { x: d.x, y: d.y, R: d.R || 200, t: 12, maxT: 12 };
        } else if (ev === "bolt") {
          rm.bolts.push({ x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, t: 9 });
          if (rm.bolts.length > 16) rm.bolts.shift();
        } else if (ev === "slam") {
          rm.slams.push({ x: d.x, y: d.y, R: d.R || 140, t: 10, maxT: 10 });
        } else if (ev === "railArc") {
          rm.railArcs.push({ segs: Array.isArray(d.segs) ? d.segs : [], surge: !!d.surge, t: d.t || 11, maxT: d.t || 11 });
          if (rm.railArcs.length > 14) rm.railArcs.shift();
        } else if (ev === "cryoBurst") {
          rm.cryoBursts.push({ x: d.x, y: d.y, R: d.R || 140, t: 12, maxT: 12 });
          if (rm.cryoBursts.length > 12) rm.cryoBursts.shift();
        } else if (ev === "cryoThrust") {
          rm.cryoThrust = { t: d.tot || 14, tot: d.tot || 14, reach: d.r || 290, lunge: !!d.lg };
        } else if (ev === "whipLash") {
          rm.whip = { t: d.tot || 16, tot: d.tot || 16, dir: d.dir || 1, len: d.len || 310, a: d.a || 0, twin: !!d.twin, burn: !!d.burn };
        } else if (ev === "tetherPull") {
          const myId = NM.myPeerId();
          if (d.to && myId && d.to === myId && typeof player !== "undefined" && m && m.alive && !simulation.paused && !simulation.isChoosing) {
            const maxImp = 8.5;
            const fx = Math.max(-maxImp, Math.min(maxImp, Number(d.fx) || 0));
            const fy = Math.max(-maxImp, Math.min(maxImp, Number(d.fy) || 0));
            Matter.Body.setVelocity(player, {
              x: Math.max(-28, Math.min(28, player.velocity.x + fx)),
              y: Math.max(-28, Math.min(28, player.velocity.y + fy)),
            });
          }
        }
      },
      onFrame(g, p, s) {
        const rm = getRm(p);
        const st = (p.modState && p.modState.modmenu) || {};
        const step = rm._cyc !== simulation.cycle;
        if (step) rm._cyc = simulation.cycle;

        // 0. Remote Class Aura & Tank Morph Silhouette
        if (st.cs) {
          const clsColMap = {
            glass_cannon: "rgba(244,63,94,0.65)",
            drone_swarm: "rgba(56,189,248,0.65)",
            tank: "rgba(100,116,139,0.72)",
            vampire: "rgba(220,38,38,0.65)",
            ghost: "rgba(165,180,252,0.55)",
            gambler: "rgba(234,179,8,0.65)",
            sniper: "rgba(34,211,238,0.65)",
            medic: "rgba(16,185,129,0.65)",
            gojo: "rgba(56,189,248,0.75)",
            saitama: "rgba(250,204,21,0.75)",
            hakari: "rgba(16,185,129,0.75)",
            magnus: "rgba(226,232,240,0.8)",
            jayden: "rgba(249,115,22,0.75)",
            goku: "rgba(249,115,22,0.8)",
          };
          const col = clsColMap[st.cs];
          if (col) {
            g.save();
            g.beginPath(); g.arc(s.x, s.y, 38, 0, TAU);
            g.strokeStyle = col; g.lineWidth = 2; g.setLineDash([7, 5]); g.stroke();
            g.restore();
          }
          if (st.cs === "tank" && (st.tt || 0) > 0.05) {
            const mt = Math.max(0, Math.min(1.4, st.tt));
            g.save();
            g.translate(s.x, s.y);
            g.fillStyle = `rgba(71,85,105,${0.28 * Math.min(1, mt)})`;
            g.strokeStyle = "#334155";
            g.lineWidth = 2;
            g.beginPath();
            g.roundRect ? g.roundRect(-28 - 10 * mt, 4, 56 + 20 * mt, 22, 6) : g.rect(-28 - 10 * mt, 4, 56 + 20 * mt, 22);
            g.fill();
            g.stroke();
            g.rotate(s.a || 0);
            g.fillRect(10, -5, 36 * Math.min(1.2, mt), 10);
            g.strokeRect(10, -5, 36 * Math.min(1.2, mt), 10);
            g.restore();
          }
          if (st.cs === "hakari" && st.hj) {
            g.save();
            g.beginPath();
            g.arc(s.x, s.y, 44 + Math.sin(simulation.cycle * 0.25) * 4, 0, TAU);
            g.strokeStyle = `hsla(${(simulation.cycle * 8) % 360}, 90%, 60%, 0.78)`;
            g.lineWidth = 2.6;
            g.stroke();
            g.restore();
          }
        }

        // 1. Motion trail
        if (st.tr) {
          if (step) {
            rm.trail.push({ x: s.x, y: s.y });
            while (rm.trail.length > (st.tr.l || 22)) rm.trail.shift();
          }
          for (let i = 0; i < rm.trail.length; i++) {
            g.beginPath(); g.arc(rm.trail[i].x, rm.trail[i].y, 6 + (24 * i) / Math.max(1, rm.trail.length), 0, TAU);
            g.globalAlpha = (i / Math.max(1, rm.trail.length)) * 0.22; g.fillStyle = st.tr.c || "#00aaff"; g.fill();
          }
          g.globalAlpha = 1;
        } else if (rm.trail.length) rm.trail.length = 0;

        // 2. Tachyonic field afterimage & Mach shockwake
        if (step && st.td) rm.tachyon.push({ x: s.x, y: s.y, a: s.a || 0, t: 16, maxT: 16 });
        for (let i = rm.tachyon.length - 1; i >= 0; i--) {
          const tk = rm.tachyon[i];
          if (step && --tk.t <= 0) { rm.tachyon.splice(i, 1); continue; }
          const al = Math.max(0, tk.t / (tk.maxT || 16));
          g.save(); g.translate(tk.x, tk.y); g.rotate(tk.a || 0);
          g.beginPath();
          g.moveTo(22 * al, 0); g.lineTo(-16, -22 * (0.7 + 0.3 * al)); g.lineTo(-6, 0); g.lineTo(-16, 22 * (0.7 + 0.3 * al)); g.closePath();
          g.fillStyle = `rgba(0,175,255,${0.26 * al})`; g.fill();
          g.strokeStyle = `rgba(125,249,255,${0.7 * al})`; g.lineWidth = 2; g.stroke();
          g.restore();
        }

        // 3. Singularity gravity well & implosion + modded field visuals
        if (rm.singBurst && rm.singBurst.t > 0) {
          const B = rm.singBurst;
          if (step) B.t--;
          const pr = B.t / B.maxT;
          g.beginPath(); g.arc(B.x, B.y, B.R * (1 - 0.5 * pr), 0, TAU);
          g.fillStyle = `rgba(140,0,255,${0.28 * pr})`; g.fill();
          g.lineWidth = 3; g.strokeStyle = `rgba(210,120,255,${0.8 * pr})`; g.stroke();
        }
        if (st.sg) {
          const tt = simulation.cycle * 0.08;
          g.save(); g.translate(st.sg.x, st.sg.y);
          for (let arm = 0; arm < 3; arm++) {
            g.beginPath();
            for (let k = 0; k <= 14; k++) {
              const frac = k / 14;
              const rr = 18 + frac * 118;
              const ang = tt + (arm * TAU) / 3 + frac * 2.1;
              const px = Math.cos(ang) * rr, py = Math.sin(ang) * rr;
              if (k === 0) g.moveTo(px, py); else g.lineTo(px, py);
            }
            g.strokeStyle = "rgba(168,85,247,0.48)"; g.lineWidth = 2; g.stroke();
          }
          g.beginPath(); g.arc(0, 0, 22, 0, TAU); g.strokeStyle = "rgba(233,213,255,0.65)"; g.lineWidth = 2; g.stroke();
          g.beginPath(); g.arc(0, 0, 15, 0, TAU); g.fillStyle = "#090214"; g.fill();
          g.strokeStyle = "#c084fc"; g.lineWidth = 2; g.stroke();
          g.restore();
        }
        if (st.ph) {
          const tt = simulation.cycle * 0.09;
          g.save(); g.translate(s.x, s.y);
          for (let layer = 0; layer < 2; layer++) {
            g.save(); g.rotate(layer === 0 ? tt : -tt * 0.8);
            g.beginPath();
            const rr = layer === 0 ? 40 : 47;
            for (let k = 0; k < 8; k++) {
              const a = (k / 8) * TAU;
              const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
              if (k === 0) g.moveTo(px, py); else g.lineTo(px, py);
            }
            g.closePath();
            if (layer === 0) { g.fillStyle = "rgba(56,189,248,0.14)"; g.fill(); }
            g.strokeStyle = layer === 0 ? "#38bdf8" : "rgba(168,85,247,0.65)";
            g.lineWidth = layer === 0 ? 2 : 1.4; g.stroke();
            g.restore();
          }
          g.restore();
        }
        if (st.pl) {
          const R = Math.max(90, (p.fr || 140) * 1.1);
          g.save(); g.translate(s.x, s.y);
          g.beginPath(); g.arc(0, 0, R, Math.PI * 1.08, Math.PI * 1.92);
          g.strokeStyle = "rgba(245,158,11,0.68)"; g.lineWidth = 2.8; g.stroke();
          g.beginPath(); g.arc(0, 0, R, Math.PI * 0.08, Math.PI * 0.92);
          g.strokeStyle = "rgba(56,189,248,0.6)"; g.lineWidth = 2.4; g.stroke();
          for (let sx = -1; sx <= 1; sx += 2) {
            g.beginPath();
            g.moveTo(sx * R * 0.45, R * 0.72);
            g.quadraticCurveTo(sx * R * 0.85, 0, sx * R * 0.45, -R * 0.72);
            g.strokeStyle = "rgba(245,158,11,0.34)"; g.lineWidth = 1.6; g.stroke();
          }
          g.restore();
        }
        if (st.en) {
          const R = Math.max(100, (p.fr || 140));
          const tt = simulation.cycle * 0.06;
          g.save(); g.translate(s.x, s.y);
          g.beginPath();
          for (let k = 0; k <= 16; k++) {
            const a = (k / 16) * TAU;
            const jag = R * (k % 2 === 0 ? 1 : 0.91);
            const px = Math.cos(a + tt * 0.25) * jag, py = Math.sin(a + tt * 0.25) * jag;
            if (k === 0) g.moveTo(px, py); else g.lineTo(px, py);
          }
          g.closePath();
          g.fillStyle = "rgba(239,68,68,0.08)"; g.fill();
          g.strokeStyle = "rgba(239,68,68,0.68)"; g.lineWidth = 2.2; g.stroke();
          g.restore();
        }
        if (st.rs > 0) {
          const R = 44 + st.rs * 50;
          const tt = simulation.cycle * 0.1;
          g.save(); g.translate(s.x, s.y);
          g.beginPath();
          for (let k = 0; k <= 48; k++) {
            const a = (k / 48) * TAU;
            const rr = R + (4 + st.rs * 10) * Math.cos(a * 6 + tt);
            const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
            if (k === 0) g.moveTo(px, py); else g.lineTo(px, py);
          }
          g.closePath();
          g.strokeStyle = `rgba(234,179,8,${0.38 + st.rs * 0.55})`; g.lineWidth = 2.6; g.stroke();
          g.restore();
        }
        if (st.ss) {
          const R = st.ss.r || 135;
          const tt = simulation.cycle * 0.025;
          g.save(); g.translate(st.ss.x, st.ss.y);
          g.beginPath(); g.arc(0, 0, R, 0, TAU);
          g.fillStyle = "rgba(20,184,166,0.1)"; g.fill();
          g.strokeStyle = "rgba(20,184,166,0.6)"; g.lineWidth = 2; g.stroke();
          g.save(); g.rotate(tt);
          g.beginPath();
          for (let k = 0; k < 4; k++) {
            const a = (k / 4) * TAU;
            const px = Math.cos(a) * R * 0.94, py = Math.sin(a) * R * 0.94;
            if (k === 0) g.moveTo(px, py); else g.lineTo(px, py);
          }
          g.closePath();
          g.strokeStyle = "rgba(94,234,212,0.55)"; g.lineWidth = 1.6; g.stroke();
          g.restore(); g.restore();
        }

        // 4. Orbital shards, Static Discharge bolts, Kinetic Boots slams
        if (st.os && st.os.n > 0) {
          const os = st.os.n, k = st.os.sz || 1, orbitR = 95 * (0.85 + 0.15 * k);
          for (let i = 0; i < os; i++) {
            const a = simulation.cycle * 0.065 + (i * TAU) / os, sx = s.x + Math.cos(a) * orbitR, sy = s.y + Math.sin(a) * orbitR;
            g.save(); g.translate(sx, sy); g.rotate(a);
            g.beginPath(); g.moveTo(-11 * k, 0); g.lineTo(0, -5.5 * k); g.lineTo(11 * k, 0); g.lineTo(0, 5.5 * k); g.closePath();
            g.fillStyle = "#bde"; g.fill(); g.lineWidth = 1.5; g.strokeStyle = "#000"; g.stroke(); g.restore();
          }
        }
        for (let i = rm.slams.length - 1; i >= 0; i--) {
          const W = rm.slams[i];
          if (step && --W.t <= 0) { rm.slams.splice(i, 1); continue; }
          const pr = W.t / W.maxT;
          g.beginPath(); g.arc(W.x, W.y, W.R * (1 - 0.55 * pr), 0, TAU);
          g.fillStyle = `rgba(255,160,0,${0.25 * pr})`; g.fill();
        }
        for (let i = rm.bolts.length - 1; i >= 0; i--) {
          const B = rm.bolts[i];
          if (step && --B.t <= 0) { rm.bolts.splice(i, 1); continue; }
          g.beginPath(); g.moveTo(B.x1, B.y1);
          for (let j = 1; j < 6; j++) g.lineTo(B.x1 + ((B.x2 - B.x1) * j) / 6 + (Math.random() - 0.5) * 20, B.y1 + ((B.y2 - B.y1) * j) / 6 + (Math.random() - 0.5) * 20);
          g.lineTo(B.x2, B.y2); g.lineWidth = 2.5; g.strokeStyle = `rgba(0,180,255,${B.t / 9})`; g.stroke();
        }

        // 5. Portal gun placed portals & shots
        const pe = st.pe || rm.portalEnds;
        if (pe && pe.length >= 8) {
          const pSize = (pe[8] || 1) * 40;
          const drawModEnd = (x, y, ux, uy, col) => {
            if (x == null || y == null) return;
            const ang = Math.atan2(uy || 0, ux || 1);
            g.save(); g.translate(x, y); g.rotate(ang);
            g.beginPath(); g.ellipse(0, 0, 7, pSize, 0, 0, TAU);
            g.fillStyle = col; g.globalAlpha = 0.25; g.fill();
            g.globalAlpha = 0.9; g.lineWidth = 3.5; g.strokeStyle = col; g.stroke();
            g.restore();
          };
          drawModEnd(pe[0], pe[1], pe[2], pe[3], "#00d8ff");
          drawModEnd(pe[4], pe[5], pe[6], pe[7], "#ff7a00");
        }
        for (let i = rm.portalShots.length - 1; i >= 0; i--) {
          const sh = rm.portalShots[i];
          if (step && --sh.t <= 0) { rm.portalShots.splice(i, 1); continue; }
          g.beginPath(); g.moveTo(sh.x1, sh.y1); g.lineTo(sh.x2, sh.y2);
          g.lineWidth = sh.ok ? 4 : 2; if (!sh.ok) g.setLineDash([8, 12]);
          g.strokeStyle = `rgba(${sh.col},${sh.t / 14})`; g.stroke(); g.setLineDash([]);
        }

        // 6. Sword full swing animation
        if (rm.sword && (rm.sword.t > 0 || rm.sword.echo > 0)) {
          const sw = rm.sword;
          p._skipBaseWeapon = true;
          const drawSw = (tVal, dirSign, alpha) => {
            const pr = 1 - tVal / Math.max(1, sw.tot), e = 1 - Math.pow(1 - pr, 3);
            const ang = s.a + dirSign * (-1.45 + 2.9 * e), L = sw.len, a0 = ang - dirSign * 0.75;
            g.save(); g.globalAlpha = alpha;
            g.beginPath(); g.moveTo(s.x, s.y); g.arc(s.x, s.y, L, Math.min(a0, ang), Math.max(a0, ang)); g.closePath();
            g.fillStyle = "rgba(0,0,0,0.08)"; g.fill();
            g.translate(s.x, s.y); g.rotate(ang);
            g.beginPath(); g.moveTo(25, -5); g.lineTo(L - 22, -6); g.lineTo(L, 0); g.lineTo(L - 22, 6); g.lineTo(25, 5); g.closePath();
            g.fillStyle = "#e9eef1"; g.fill(); g.lineWidth = 2; g.strokeStyle = "#000"; g.stroke();
            g.fillStyle = "#333"; g.fillRect(18, -12, 6, 24); g.restore();
          };
          if (sw.t > 0) { if (step) sw.t--; drawSw(sw.t, sw.dir, 1); }
          if (sw.echo > 0) { if (step) sw.echo--; drawSw(sw.echo, -sw.dir, 0.45); }
        }

        // 7. Spear full thrust animation (fluted ash & steel war-pike with crimson tassel)
        if (rm.spear && (rm.spear.t > 0 || rm.spear.echo > 0)) {
          const sp = rm.spear;
          p._skipBaseWeapon = true;
          const drawSp = (tVal, angOff, alpha) => {
            const pr = 1 - tVal / Math.max(1, sp.tot);
            const len = (80 + 210 * Math.sin(Math.PI * pr)) * sp.reach * (0.8 + 0.2 * sp.sz) * (sp.c ? 1.15 : 1);
            g.save(); g.globalAlpha = alpha; g.translate(s.x, s.y); g.rotate(s.a + angOff);
            g.beginPath(); g.moveTo(10, 0); g.lineTo(len - 30, 0); g.lineWidth = 5.5; g.strokeStyle = "#6b4423"; g.stroke();
            g.fillStyle = "#334155"; g.fillRect(len - 36, -6, 6, 12);
            g.beginPath(); g.moveTo(len - 34, 2); g.lineTo(len - 50, 10); g.lineTo(len - 45, 3); g.closePath();
            g.fillStyle = "#dc2626"; g.fill();
            g.beginPath(); g.moveTo(len - 33, -9); g.lineTo(len, 0); g.lineTo(len - 33, 9); g.lineTo(len - 28, 0); g.closePath();
            g.fillStyle = "#f1f5f9"; g.fill(); g.lineWidth = 2; g.strokeStyle = "#0f172a"; g.stroke();
            g.beginPath(); g.moveTo(len - 28, 0); g.lineTo(len - 7, 0); g.strokeStyle = "#64748b"; g.lineWidth = 1.4; g.stroke();
            g.restore();
          };
          if (sp.t > 0) { if (step) sp.t--; drawSp(sp.t, 0, 1); }
          if (sp.echo > 0) { if (step) sp.echo--; drawSp(sp.echo, 0.09, 0.45); }
        }

        // 8. Scythe thrown spinning boomerangs
        for (let i = rm.scythes.length - 1; i >= 0; i--) {
          const sc = rm.scythes[i];
          if (step) {
            sc.t++; sc.rot += 0.48;
            if (sc.t <= 16) { sc.vx *= 0.96; sc.vy *= 0.96; }
            else if (sc.t <= 28) { sc.vx *= 0.86; sc.vy *= 0.86; }
            else {
              const dx = s.x - sc.x, dy = s.y - sc.y, d = Math.hypot(dx, dy) || 1;
              sc.vx += (dx / d) * 2.4; sc.vy += (dy / d) * 2.4;
              const spd = Math.hypot(sc.vx, sc.vy); if (spd > 34) { sc.vx *= 34 / spd; sc.vy *= 34 / spd; }
              if (d < 45 || sc.t > sc.maxT) { rm.scythes.splice(i, 1); continue; }
            }
            sc.x += sc.vx; sc.y += sc.vy;
          }
          const R = sc.R;
          g.save(); g.translate(sc.x, sc.y); g.rotate(sc.rot);
          g.beginPath(); g.moveTo(0, 0); g.lineTo(-R * 0.55, R * 0.7); g.lineWidth = 5; g.strokeStyle = "#5b3f23"; g.stroke();
          g.beginPath(); g.arc(0, 0, R, -0.3, Math.PI * 0.9);
          g.arc(R * 0.22, -R * 0.12, R * 0.8, Math.PI * 0.88, -0.25, true); g.closePath();
          g.fillStyle = "#2b2b2b"; g.fill(); g.lineWidth = 1.5; g.strokeStyle = "#000"; g.stroke(); g.restore();
        }

        // 9. Blast shockwave cones
        for (let i = rm.waves.length - 1; i >= 0; i--) {
          const w = rm.waves[i];
          if (step && --w.t <= 0) { rm.waves.splice(i, 1); continue; }
          const pr = 1 - w.t / w.maxT;
          g.beginPath(); g.moveTo(w.x, w.y); g.arc(w.x, w.y, w.R * (0.25 + 0.85 * pr), w.a - w.halfArc, w.a + w.halfArc); g.closePath();
          g.fillStyle = `rgba(255,140,0,${(w.t / w.maxT) * 0.42})`; g.fill();
          g.lineWidth = 2; g.strokeStyle = `rgba(255,80,0,${(w.t / w.maxT) * 0.7})`; g.stroke();
        }

        // 10. Sniper charge sight & rail-beams
        if (st.sc > 0) {
          const h = NM.rayPenetrate(s.x, s.y, s.a, 3600, st.sc >= 0.4 ? Math.floor(80 * st.sc) : 0);
          g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(h.x, h.y);
          g.lineWidth = 1 + 1.5 * st.sc;
          g.strokeStyle = st.sc >= 0.72 ? `rgba(0,210,255,${0.35 + 0.5 * st.sc})` : `rgba(255,0,60,${0.2 + 0.6 * st.sc})`;
          g.stroke();
        }
        for (let i = rm.beams.length - 1; i >= 0; i--) {
          const B = rm.beams[i];
          if (step && --B.t <= 0) { rm.beams.splice(i, 1); continue; }
          const a = B.t / B.maxT;
          g.beginPath(); g.moveTo(B.x1, B.y1); g.lineTo(B.x2, B.y2);
          g.lineWidth = B.w * a * 1.45;
          g.strokeStyle = B.cr ? `rgba(56,225,255,${0.45 * a})` : `rgba(59,130,246,${0.42 * a})`;
          g.stroke();
          g.beginPath(); g.moveTo(B.x1, B.y1); g.lineTo(B.x2, B.y2);
          g.lineWidth = Math.max(1.2, B.w * a * 0.45);
          g.strokeStyle = `rgba(255,255,255,${0.92 * a})`;
          g.stroke();
          const bAng = Math.atan2(B.y2 - B.y1, B.x2 - B.x1), bLen = Math.hypot(B.x2 - B.x1, B.y2 - B.y1);
          const nx = -Math.sin(bAng), ny = Math.cos(bAng);
          for (const frac of [0.12, 0.28, 0.46]) {
            if (bLen * frac > 240) continue;
            const px = B.x1 + Math.cos(bAng) * bLen * frac, py = B.y1 + Math.sin(bAng) * bLen * frac;
            const rw = (9 + (1 - a) * 14) * (B.cr ? 1.25 : 1);
            g.beginPath(); g.moveTo(px - nx * rw, py - ny * rw); g.lineTo(px + nx * rw, py + ny * rw);
            g.lineWidth = 1.6; g.strokeStyle = `rgba(186,230,253,${0.7 * a})`; g.stroke();
          }
        }

        // 11. Ferrofluid cohesive droplet swarm
        if (st.fr) {
          const fr = st.fr, want = Math.min(60, fr.n || 30), r = 9 * (fr.sz || 1);
          while (rm.ferro.length < want) rm.ferro.push({ x: s.x + (Math.random() - 0.5) * 40, y: s.y + (Math.random() - 0.5) * 40, vx: 0, vy: 0, o: (rm.ferro.length * TAU) / Math.max(1, want) });
          rm.ferro.length = want;
          if (step) {
            for (const fp of rm.ferro) {
              const tx = fr.f ? fr.x : s.x + Math.cos(simulation.cycle * 0.065 + fp.o) * 65;
              const ty = fr.f ? fr.y : s.y + Math.sin(simulation.cycle * 0.065 + fp.o) * 65;
              fp.vx = (fp.vx + (tx - fp.x) * (fr.f ? 0.036 : 0.045) + (Math.random() - 0.5) * 0.9) * 0.87;
              fp.vy = (fp.vy + (ty - fp.y) * (fr.f ? 0.036 : 0.045) + (Math.random() - 0.5) * 0.9) * 0.87;
              fp.x += fp.vx; fp.y += fp.vy;
            }
          }
          g.beginPath();
          for (const fp of rm.ferro) { g.moveTo(fp.x + r, fp.y); g.arc(fp.x, fp.y, r, 0, TAU); }
          g.fillStyle = "#1b1030"; g.fill();
          g.beginPath();
          for (const fp of rm.ferro) { g.moveTo(fp.x - r * 0.12, fp.y - r * 0.32); g.arc(fp.x - r * 0.32, fp.y - r * 0.32, Math.max(1.5, r * 0.22), 0, TAU); }
          g.fillStyle = "rgba(170,140,255,0.85)"; g.fill();
        } else if (rm.ferro.length) rm.ferro.length = 0;

        // 12. Rail-arc dual-strand chain lightning
        for (let i = rm.railArcs.length - 1; i >= 0; i--) {
          const A = rm.railArcs[i];
          if (step && --A.t <= 0) { rm.railArcs.splice(i, 1); continue; }
          const al = A.t / A.maxT;
          for (let j = 0; j < A.segs.length; j++) {
            const sg = A.segs[j];
            if (!sg || sg.length < 4) continue;
            g.beginPath(); g.moveTo(sg[0], sg[1]);
            for (let k = 1; k < 6; k++) {
              g.lineTo(sg[0] + ((sg[2] - sg[0]) * k) / 6 + (Math.random() - 0.5) * 18, sg[1] + ((sg[3] - sg[1]) * k) / 6 + (Math.random() - 0.5) * 18);
            }
            g.lineTo(sg[2], sg[3]);
            g.lineWidth = j === 0 ? 3.5 : 2.2;
            g.strokeStyle = j === 0 ? `rgba(56,225,255,${al})` : `rgba(125,249,255,${al * 0.85})`;
            g.stroke();
            g.beginPath(); g.moveTo(sg[0], sg[1]);
            for (let k = 1; k < 5; k++) {
              g.lineTo(sg[0] + ((sg[2] - sg[0]) * k) / 5 + (Math.random() - 0.5) * 26, sg[1] + ((sg[3] - sg[1]) * k) / 5 + (Math.random() - 0.5) * 26);
            }
            g.lineTo(sg[2], sg[3]);
            g.lineWidth = 1.4;
            g.strokeStyle = `rgba(224,242,254,${al * 0.75})`;
            g.stroke();
            g.beginPath(); g.arc(sg[2], sg[3], 5 * al, 0, TAU);
            g.fillStyle = `rgba(186,230,253,${0.8 * al})`; g.fill();
          }
        }

        // 13. Gravity-glaive 3-blade triskelion discs
        if (Array.isArray(st.gl)) {
          for (const d of st.gl) {
            const r = d[3] || 15;
            g.save(); g.translate(d[0], d[1]); g.rotate(d[2] || 0);
            if (d[4]) {
              g.beginPath(); g.arc(0, 0, r * 2.4, 0, TAU);
              g.setLineDash([6, 6]);
              g.strokeStyle = "rgba(167,139,250,0.4)"; g.lineWidth = 1.8; g.stroke();
              g.setLineDash([]);
            }
            for (let k = 0; k < 3; k++) {
              g.save(); g.rotate((k * TAU) / 3);
              g.beginPath();
              g.moveTo(4, -3);
              g.quadraticCurveTo(r * 0.78, -r * 0.65, r * 1.15, -r * 0.12);
              g.quadraticCurveTo(r * 0.68, r * 0.18, 4, 4);
              g.closePath();
              g.fillStyle = "#4f46e5"; g.fill();
              g.lineWidth = 1.7; g.strokeStyle = "#e0e7ff"; g.stroke();
              g.restore();
            }
            g.beginPath(); g.arc(0, 0, r * 0.34, 0, TAU);
            g.fillStyle = "#090418"; g.fill();
            g.lineWidth = 1.8; g.strokeStyle = "#c4b5fd"; g.stroke();
            g.restore();
          }
        }

        // 14. Cryo-lance frost shatter bursts
        for (let i = rm.cryoBursts.length - 1; i >= 0; i--) {
          const C = rm.cryoBursts[i];
          if (step && --C.t <= 0) { rm.cryoBursts.splice(i, 1); continue; }
          const pr = C.t / C.maxT;
          g.beginPath(); g.arc(C.x, C.y, C.R * (1 - 0.45 * pr), 0, TAU);
          g.fillStyle = `rgba(125,211,252,${0.24 * pr})`; g.fill();
          g.lineWidth = 2.5; g.strokeStyle = `rgba(56,189,248,${0.8 * pr})`; g.stroke();
        }

        // 15. Plasma-whip dynamic Bezier lash
        if (rm.whip && rm.whip.t > 0) {
          const W = rm.whip;
          p._skipBaseWeapon = true;
          const pr = 1 - W.t / Math.max(1, W.tot);
          const evalGeo = window.ngonModBalance && window.ngonModBalance.evalWhipGeometry;
          if (evalGeo) {
            const drawLash = (dirSign, alpha) => {
              const geo = evalGeo(s, s.a, pr, W.len, dirSign);
              g.save(); g.globalAlpha = alpha;
              g.beginPath(); g.moveTo(geo.start.x, geo.start.y);
              g.quadraticCurveTo(geo.ctrl.x, geo.ctrl.y, geo.tip.x, geo.tip.y);
              g.lineWidth = geo.isCrackWindow ? 6 : 4;
              g.strokeStyle = W.burn ? "#fb7185" : "#e879f9";
              g.stroke();
              g.beginPath(); g.arc(geo.tip.x, geo.tip.y, geo.isCrackWindow ? 11 : 6, 0, TAU);
              g.fillStyle = geo.isCrackWindow ? "#fde047" : "#f0abfc"; g.fill();
              g.restore();
            };
            drawLash(W.dir, 0.95);
            if (W.twin) drawLash(-W.dir, 0.78);
          }
          if (step) W.t--;
        }

        // 16. Chain-flail remote physics head & chain
        if (Array.isArray(st.cf) && st.cf.length >= 2) {
          p._skipBaseWeapon = true;
          const hx = st.cf[0], hy = st.cf[1], lunge = !!st.cf[2], chg = st.cf[3] || 0;
          g.save();
          const segs = 5;
          for (let k = 1; k <= segs; k++) {
            const f0 = (k - 1) / segs, f1 = k / segs;
            g.beginPath();
            g.moveTo(s.x + (hx - s.x) * f0, s.y + (hy - s.y) * f0);
            g.lineTo(s.x + (hx - s.x) * f1, s.y + (hy - s.y) * f1);
            g.strokeStyle = k % 2 ? "#475569" : "#94a3b8";
            g.lineWidth = 4; g.stroke();
          }
          g.beginPath(); g.arc(hx, hy, lunge ? 16 : 13, 0, TAU);
          g.fillStyle = chg > 0 ? "#0284c7" : "#334155"; g.fill();
          g.strokeStyle = chg > 0 ? "#7dd3fc" : "#e2e8f0"; g.lineWidth = 2.2; g.stroke();
          g.restore();
        }

        // 17. Cryo-lance melee faceted glacial halberd thrust
        if (rm.cryoThrust && rm.cryoThrust.t > 0) {
          const ct = rm.cryoThrust;
          p._skipBaseWeapon = true;
          const pr = Math.sin((1 - ct.t / Math.max(1, ct.tot)) * Math.PI);
          const len = (95 + pr * (ct.reach - 95)) * (ct.lunge ? 1.15 : 1);
          g.save(); g.translate(s.x, s.y); g.rotate(s.a);
          g.beginPath(); g.moveTo(14, 0); g.lineTo(len - 42, 0);
          g.lineWidth = 6.5; g.strokeStyle = "#0ea5e9"; g.stroke();
          g.beginPath(); g.moveTo(18, 0); g.lineTo(len - 42, 0);
          g.lineWidth = 2; g.strokeStyle = "#e0f2fe"; g.stroke();
          for (const rx of [len - 90, len - 64]) {
            if (rx < 22) continue;
            g.beginPath(); g.moveTo(rx, -9); g.lineTo(rx + 6, 0); g.lineTo(rx, 9); g.lineTo(rx - 6, 0); g.closePath();
            g.strokeStyle = "#7dd3fc"; g.lineWidth = 1.6; g.stroke();
          }
          g.beginPath();
          g.moveTo(len - 46, -5); g.lineTo(len - 54, -17); g.lineTo(len - 28, -9);
          g.lineTo(len, 0); g.lineTo(len - 28, 9); g.lineTo(len - 54, 17); g.lineTo(len - 46, 5);
          g.closePath();
          g.fillStyle = "#e0f2fe"; g.fill(); g.lineWidth = 2; g.strokeStyle = "#0284c7"; g.stroke();
          g.restore();
          if (step) ct.t--;
        }

        // 18. Bio-Tether remote anchors & braided double-helix strand
        if (st.bt) {
          const drawBioClamp = (cx, cy, col) => {
            g.save(); g.translate(cx, cy);
            for (let sgn = -1; sgn <= 1; sgn += 2) {
              g.beginPath(); g.arc(0, 0, 14, sgn > 0 ? -0.9 : Math.PI - 0.9, sgn > 0 ? 0.9 : Math.PI + 0.9);
              g.strokeStyle = col; g.lineWidth = 2.6; g.stroke();
            }
            g.restore();
          };
          if (st.bt.ax != null && st.bt.ay != null) drawBioClamp(st.bt.ax, st.bt.ay, "#22c55e");
          if (st.bt.bx != null && st.bt.by != null) drawBioClamp(st.bt.bx, st.bt.by, "#06b6d4");
          if (st.bt.on && st.bt.ax != null && st.bt.bx != null) {
            const dx = st.bt.bx - st.bt.ax, dy = st.bt.by - st.bt.ay, dist = Math.hypot(dx, dy) || 1;
            const nx = -dy / dist, ny = dx / dist, phase = simulation.cycle * 0.28;
            for (const sgn of [1, -1]) {
              g.beginPath();
              for (let k = 0; k <= 12; k++) {
                const f = k / 12, wave = Math.sin(f * Math.PI * 4 + phase) * 5.5 * sgn * Math.sin(f * Math.PI);
                const px = st.bt.ax + dx * f + nx * wave, py = st.bt.ay + dy * f + ny * wave;
                if (k === 0) g.moveTo(px, py); else g.lineTo(px, py);
              }
              g.strokeStyle = sgn > 0 ? "#22c55e" : "#06b6d4"; g.lineWidth = 2.4; g.stroke();
            }
          }
        }
      }
    });
  };
  /* ======================================================================
     MODS
     ====================================================================== */

  /* Weapons, fields, tech modules, mobs, bosses, and classes are registered natively in js/mods.js and core scripts */

  /* ---------------- standalone cosmetic mods ---------------- */
  NM.register({
    id: "trail", name: "Motion Trail", cat: "trail", src: "Cosmetic Effect",
    desc: "Leaves a fading kinetic trail behind you as you move.",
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
    id: "skin", name: "Skin Painter", cat: "skin", src: "Cosmetic Effect",
    desc: "Recolor your player with a fixed color or a rainbow cycle. Your original color comes back when you turn it off.",
    settings: {
      mode: { type: "select", label: "Mode", options: ["rainbow", "custom"], def: "rainbow" },
      color: { type: "color", label: "Custom color", def: "#ff3366" },
      speed: { type: "range", label: "Rainbow speed", min: 0.5, max: 8, step: 0.5, def: 2 },
    },
    onEnable() { this.s.orig = m.color ? Object.assign({}, m.color) : null; },
    onDisable() { if (this.s.orig && m.color) { Object.assign(m.color, this.s.orig); m.setFillColors && m.setFillColors(); } if (mpHasPeers()) window.ngonMP.setState("modmenu", gatherMpState()); },
    tick(c) {
      if (!m.color || !m.setFillColors) return;
      const want = c.mode === "rainbow" ? { hue: (m.cycle * c.speed) % 360, sat: 90, light: 60 } : hexToHsl(c.color);
      const key = `${Math.round(want.hue)}|${Math.round(want.sat)}|${Math.round(want.light)}`;
      if (key === this.s.key) return;
      this.s.key = key;
      Object.assign(m.color, want);
      m.setFillColors();
      if (mpHasPeers() && (c.mode !== "rainbow" || m.cycle % 8 === 0)) window.ngonMP.setState("modmenu", gatherMpState());
    },
  });

  for (const mod of NM.mods) for (const cid of mod.conflicts) { const o = NM.byId[cid]; if (o && !o.conflicts.includes(mod.id)) o.conflicts.push(mod.id); }

  const packSubItems = NM._packSubItems;
  const togglePackSubItem = NM._togglePackSubItem;
  const setPackAllSub = NM._setPackAllSub;
  NM.syncPacksFromMods();

  /* ======================================================================
     UI
     ====================================================================== */
  const CATS = [
    { id: "weapons", name: "Weapons", n: 3, color: "#0a6fb3" },
    { id: "fields", name: "Fields", n: 4, color: "#7a2ee0" },
    { id: "tech", name: "Tech", n: 5, color: "#d9480f" },
    { id: "mobs_plus", name: "New Enemy Content", n: 10, color: "#ea580c" },
    { id: "classes", name: "Classes", n: 12, color: "#ca8a04" },
    { id: "ui", name: "UI Overhaul", n: 6, color: "#0891b2" },
    { id: "immersion", name: "Visual Immersion", n: 8, color: "#0d9488" },
    { id: "tactical", name: "Tactical & Physics", n: 5, color: "#4f46e5" },
    { id: "trail", name: "Motion Trail", n: 9, color: "#0284c7" },
    { id: "skin", name: "Skin Painter", n: 7, color: "#c2185b" },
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
.nmm-body{display:grid;grid-template-columns:1fr;min-height:0}
.nmm-list{overflow:auto;padding:14px 16px 20px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-content:start}
.nmm-row{border:1px solid #d8dde2;background:#fff;transition:background-color .15s,border-color .15s;min-width:0}
.nmm-row:hover{background:#fafbfc;border-color:#94a3b8}
.nmm-row.sel{border-color:#000;background:color-mix(in srgb,var(--c) 7%,#fff)}
.nmm-row.is-open{grid-column:1/-1}
.nmm-pack-head{display:grid;grid-template-columns:48px 1fr auto;gap:4px 10px;padding:12px 14px 12px 10px;align-items:start;cursor:pointer}
.nmm-pick{display:flex;flex-direction:column;align-items:center;gap:1px;cursor:pointer;font-size:11px;color:#555;user-select:none}
.nmm-pick input{position:absolute;opacity:0;width:1px;height:1px}
.nmm-pick svg{width:34px;height:34px;fill:#fff;stroke:#000;stroke-width:2.2;transition:transform .3s,fill .2s}
.nmm-pick:hover svg{stroke-width:3}
.nmm-pick input:checked+svg{fill:var(--c);transform:rotate(var(--r))}
.nmm-pick input:focus-visible+svg{outline:2px solid #0a6fb3;outline-offset:2px}
.nmm-name{font-weight:bold;font-size:15px}
.nmm-src{font-size:12px;color:#6b7075;margin-left:8px;font-variant-numeric:tabular-nums}
.nmm-desc{grid-column:2/4;color:#30353a;max-width:60ch;margin-top:2px;overflow-wrap:break-word;font-size:13px}
.nmm-meta{grid-column:2/4;font-size:12px;color:#6b7075;margin-top:2px;font-variant-numeric:tabular-nums}
.nmm-acts{display:flex;gap:6px;grid-row:1;grid-column:3;align-self:center}
.nmm-btn{padding:5px 10px;border:1.5px solid #000;background:#fff;cursor:pointer;white-space:nowrap}
.nmm-btn:hover:not(:disabled){background:#000;color:#fff}
.nmm-btn:disabled{opacity:.35;cursor:default}
.nmm-btn-sm{padding:2px 8px;font-size:12px}
.nmm-drawer{padding:12px 16px 16px;border-top:1px solid #e5e7eb;background:#f8fafc}
.nmm-drawer-bar{display:flex;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap}
.nmm-drawer-stat{font-size:12px;color:#475569;margin-right:auto;font-variant-numeric:tabular-nums}
.nmm-subgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:6px 12px}
.nmm-sub{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:2px 8px;padding:6px 8px;background:#fff;border:1px solid #d1d5db;min-width:0}
.nmm-sub.on{border-color:#000}
.nmm-sub.is-sub-open{grid-column:1/-1}
.nmm-sub-lbl{display:flex;align-items:center;gap:7px;cursor:pointer;font-size:13px;font-weight:600;min-width:0}
.nmm-sub-lbl input{width:15px;height:15px;accent-color:var(--c);flex:none;cursor:pointer}
.nmm-sub-lbl span{white-space:normal;overflow-wrap:break-word;line-height:1.25}
.nmm-sub-meta{grid-column:2;font-size:11px;color:#64748b;white-space:normal;overflow-wrap:break-word;line-height:1.25}
.nmm-sub-desc{grid-column:1/-1;font-size:11.5px;color:#334155;line-height:1.38;margin-top:4px;white-space:normal;overflow-wrap:break-word}
.nmm-sub-acts{display:flex;gap:4px;grid-column:3;grid-row:1/3}
.nmm-sub-set{grid-column:1/-1;border-top:1px solid #e5e7eb;margin-top:6px;padding-top:8px;min-width:0}
.nmm-sec{margin-top:14px;padding-top:12px;border-top:1px solid #dbe2ea}
.nmm-sec:first-of-type{margin-top:4px;padding-top:0;border-top:none}
.nmm-sec-head{display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap}
.nmm-sec-title{margin:0;font-size:13px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:#0f172a}
.nmm-sec-stat{font-size:12px;color:#64748b;margin-right:auto;font-variant-numeric:tabular-nums}
.nmm-sec-acts{display:flex;gap:6px;flex-wrap:wrap}
.nmm-sec-extra{margin-top:10px;padding:8px 10px;background:#fff;border:1px solid #d1d5db}
.nmm-standalone-set{padding:2px 0}
.nmm-set{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px 18px;padding:6px 0 2px}
.nmm-set label{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 8px;font-size:13px;align-items:center;min-width:0}
.nmm-set label span{min-width:0;overflow-wrap:anywhere;white-space:normal}
.nmm-set input[type=range]{grid-column:1/3;width:100%;accent-color:var(--c)}
.nmm-set output{font-variant-numeric:tabular-nums;color:#444}
.nmm-set select{grid-column:1/3;padding:4px;border:1.5px solid #000;background:#fff;max-width:100%}
.nmm-set input[type=color]{width:44px;height:24px;border:1.5px solid #000;padding:0;background:#fff}
.nmm-set input[type=checkbox]{width:18px;height:18px;accent-color:var(--c)}
.nmm-btns{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px}
.nmm-empty{grid-column:1/-1;padding:40px 18px;color:#555}
.nmm-foot{display:flex;align-items:center;gap:10px;padding:10px 16px;border-top:2px solid #000;font-size:13px}
.nmm-foot .nmm-count{font-weight:bold;font-variant-numeric:tabular-nums}
.nmm-foot .nmm-hint{color:#666;margin-right:auto}
.nmm-foot label{display:flex;gap:6px;align-items:center}
#nmm-root.nmm-locked .nmm-pick,#nmm-root.nmm-locked .nmm-sub-lbl{cursor:default}
#nmm-root.nmm-locked .nmm-pack-head{cursor:default}
.nmm-lock-bar{display:none;padding:7px 16px;background:#fef3c7;border-bottom:1.5px solid #d97706;color:#92400e;font-size:12.5px;font-weight:600}
#nmm-root.nmm-locked .nmm-lock-bar{display:block}
#nmm-toasts{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:100001;display:flex;flex-direction:column;gap:6px;align-items:center;pointer-events:none}
.nmm-toast{background:#fff;border:1.5px solid #000;padding:7px 14px;font:13px Arial,Helvetica,sans-serif;box-shadow:4px 4px 0 rgba(0,0,0,.1);transition:opacity .3s}
.nmm-toast.bad{border-color:#c00;color:#900}
#nmm-hud{position:fixed;inset:0;z-index:5;pointer-events:none}
@media (max-width:760px){.nmm-list{grid-template-columns:1fr}.nmm-pack-head{grid-template-columns:46px 1fr}.nmm-acts{grid-column:2;grid-row:auto;margin-top:6px}.nmm-drawer{padding:12px}.nmm-subgrid{grid-template-columns:1fr}}
@media (prefers-reduced-motion:reduce){.nmm-logo,.nmm-pick svg,.nmm-toast{transition:none}}
`;

  let root, list, search, countEl, hintEl, tab, hud, hg, toasts;
  const ui = { q: "", open: new Set(), subOpen: new Set() };

  NM.toast = (msg, bad) => {
    if (!toasts) { console.log("[mod menu]", msg); return; }
    const t = document.createElement("div");
    t.className = "nmm-toast" + (bad ? " bad" : "");
    t.textContent = msg;
    toasts.appendChild(t);
    while (toasts.children.length > 4) toasts.firstChild.remove();
    setTimeout(() => { t.style.opacity = "0"; setTimeout(() => t.remove(), 300); }, bad ? 4500 : 2200);
  };

  const ctlHTML = (mod, includeHidden = false, locked = NM.isGuestLocked()) => {
    const dis = locked ? " disabled" : "";
    const parts = [], btns = [];
    for (const [k, s] of Object.entries(mod.settings)) {
      if (s.hidden && !includeHidden) continue;
      const v = mod.cfg[k];
      if (s.type === "range") parts.push(`<label><span>${esc(s.label)}</span><output>${esc(v)}</output><input type="range" data-mod="${mod.id}" data-set="${k}" min="${s.min}" max="${s.max}" step="${s.step}" value="${v}"${dis}></label>`);
      else if (s.type === "toggle") parts.push(`<label><span>${esc(s.label)}</span><input type="checkbox" data-mod="${mod.id}" data-set="${k}" ${v ? "checked" : ""}${dis}></label>`);
      else if (s.type === "select") parts.push(`<label><span>${esc(s.label)}</span><span></span><select data-mod="${mod.id}" data-set="${k}"${dis}>${s.options.map((o) => `<option ${o === v ? "selected" : ""}>${esc(o)}</option>`).join("")}</select></label>`);
      else if (s.type === "color") parts.push(`<label><span>${esc(s.label)}</span><input type="color" data-mod="${mod.id}" data-set="${k}" value="${esc(v)}"${dis}></label>`);
      else if (s.type === "button" && !locked) btns.push(`<button class="nmm-btn" data-mod="${mod.id}" data-run="${k}" ${(s.alwaysActive || (mod.on && NM.running)) ? "" : "disabled"} title="${s.alwaysActive ? esc(s.label) : (mod.on && NM.running ? "" : "Works during a run")}">${esc(s.label)}</button>`);
    }
    if (btns.length) parts.push(`<div class="nmm-btns">${btns.join("")}</div>`);
    const hasDefaults = !locked && Object.values(mod.settings).some((s) => !s.hidden && s.type !== "button");
    if (hasDefaults) parts.push(`<div class="nmm-btns"><button class="nmm-btn" data-mod="${mod.id}" data-act="defaults">Reset to Defaults</button></div>`);
    return parts.join("");
  };

  const subRowHTML = (pack, item, locked) => {
    const mod = item.mod;
    const isOpen = ui.subOpen.has(item.id);
    const visibleSettings = item.kind === "mod" ? Object.values(mod.settings).filter((s) => !s.hidden).length > 0 : false;
    const acts = [];
    if (visibleSettings) {
      acts.push(`<button class="nmm-btn nmm-btn-sm" data-sub="${item.id}" data-act="sub-settings">${isOpen ? "Hide" : (locked ? "View" : "Config")}</button>`);
    }
    return `<div class="nmm-sub${item.checked ? " on" : ""}${isOpen && visibleSettings ? " is-sub-open" : ""}${item.kind === "class" ? " nmm-sub-class" : ""}" data-subrow="${item.id}" title="${esc(item.desc)}">
      <label class="nmm-sub-lbl"><input type="checkbox" data-sub-pick="${item.id}" ${item.checked ? "checked" : ""}${locked ? " disabled" : ""}><span>${esc(item.name)}</span></label>
      <div class="nmm-sub-acts">${acts.join("")}</div>
      <div class="nmm-sub-meta">${esc(item.src)}</div>
      ${item.kind === "class" && item.desc ? `<div class="nmm-sub-desc">${esc(item.desc)}</div>` : ""}
      ${isOpen && visibleSettings ? `<div class="nmm-sub-set"><div class="nmm-set">${ctlHTML(mod, false, locked)}</div></div>` : ""}
    </div>`;
  };

  const sectionExtraHTML = (secId, rowLocked) => {
    if (secId === "tech" && NM.byId.techpack) {
      const html = ctlHTML(NM.byId.techpack, false, rowLocked);
      if (html) return `<div class="nmm-sec-extra"><div class="nmm-set">${html}</div></div>`;
    }
    if (secId === "classes" && NM.byId.class_skins) {
      const html = ctlHTML(NM.byId.class_skins, false, rowLocked);
      if (html) return `<div class="nmm-sec-extra"><div class="nmm-set">${html}</div></div>`;
    }
    return "";
  };

  const packRowHTML = (pack, q, locked) => {
    const rowLocked = locked && !pack.localOnly;
    const c = CAT[pack.cat] || { id: pack.cat, name: pack.name, n: 6, color: "#0a6fb3" };

    if (pack.standaloneModId) {
      const mod = NM.byId[pack.standaloneModId];
      if (!mod) return "";
      const hay = `${pack.name} ${pack.desc} ${pack.src} ${mod.desc || ""}`.toLowerCase();
      if (q && !hay.includes(q)) return "";
      const isOpen = ui.open.has(pack.id);
      const settingsHtml = ctlHTML(mod, false, rowLocked);
      const statusLabel = pack.sel ? "On" : "Off";
      const openBtnLabel = isOpen ? "Hide" : (pack.localOnly ? "Customize" : "Config");
      return `<div class="nmm-row is-standalone${pack.sel ? " sel" : ""}${isOpen ? " is-open" : ""}" data-pack="${pack.id}" style="--c:${c.color};--r:${180 / c.n}deg">
        <div class="nmm-pack-head">
          <label class="nmm-pick"><input type="checkbox" id="nmm-p-${pack.id}" data-pack-pick ${pack.sel ? "checked" : ""}${rowLocked ? " disabled" : ""} aria-label="Use ${esc(pack.name)}">${shape(c.n)}<span>${statusLabel}</span></label>
          <div><span class="nmm-name">${esc(pack.name)}</span><span class="nmm-src">${esc(pack.src)}</span></div>
          <div class="nmm-acts">${settingsHtml ? `<button class="nmm-btn nmm-btn-sm" data-act="pack-open">${openBtnLabel}</button>` : ""}</div>
          <div class="nmm-desc">${esc(pack.desc)}</div>
          <div class="nmm-meta">${rowLocked ? "Host-controlled — read-only" : (pack.localOnly ? "Local-only · click Customize to configure panels & Layout Editor" : "Standalone mod · click Config to adjust settings")}</div>
        </div>
        ${isOpen && settingsHtml ? `<div class="nmm-drawer"><div class="nmm-standalone-set"><div class="nmm-set">${settingsHtml}</div></div></div>` : ""}
      </div>`;
    }

    const allItems = packSubItems(pack);
    const activeCount = allItems.filter((x) => x.checked).length;
    const matchingItems = q
      ? allItems.filter((x) => `${x.name} ${x.desc} ${x.src}`.toLowerCase().includes(q))
      : allItems;
    const packDirectMatch = !q || `${pack.name} ${pack.desc} ${pack.src}`.toLowerCase().includes(q);
    if (q && !packDirectMatch && matchingItems.length === 0) return "";
    const shownItems = (q && !packDirectMatch) ? matchingItems : allItems;
    const isOpen = ui.open.has(pack.id) || (!!q && !packDirectMatch && matchingItems.length > 0);
    const acts = [];
    acts.push(`<button class="nmm-btn nmm-btn-sm" data-act="pack-open">${isOpen ? "Hide" : (pack.localOnly ? "Customize" : "List")}</button>`);
    const statusLabel = !pack.sel ? "Off" : activeCount === allItems.length ? "On" : `${activeCount}/${allItems.length}`;

    let drawerBody = "";
    if (isOpen) {
      if (Array.isArray(pack.sections) && pack.sections.length) {
        drawerBody = pack.sections.map((sec) => {
          const secItems = shownItems.filter((it) => it.section === sec.id);
          if (q && !packDirectMatch && secItems.length === 0) return "";
          const allSec = allItems.filter((it) => it.section === sec.id);
          const secActive = allSec.filter((it) => it.checked).length;
          return `<section class="nmm-sec" data-section="${esc(sec.id)}">
            <div class="nmm-sec-head">
              <h4 class="nmm-sec-title">${esc(sec.title)}</h4>
              <span class="nmm-sec-stat">${secActive} of ${allSec.length} active</span>
              ${rowLocked ? "" : `<div class="nmm-sec-acts"><button class="nmm-btn nmm-btn-sm" data-act="sec-all-on" data-sec="${esc(sec.id)}">Enable All</button><button class="nmm-btn nmm-btn-sm" data-act="sec-all-off" data-sec="${esc(sec.id)}">Disable All</button></div>`}
            </div>
            <div class="nmm-subgrid">${secItems.map((it) => subRowHTML(pack, it, rowLocked)).join("")}</div>
            ${sectionExtraHTML(sec.id, rowLocked)}
          </section>`;
        }).join("");
      } else {
        drawerBody = `<div class="nmm-subgrid">${shownItems.map((it) => subRowHTML(pack, it, rowLocked)).join("")}</div>`;
      }
    }

    return `<div class="nmm-row${pack.sel ? " sel" : ""}${isOpen ? " is-open" : ""}" data-pack="${pack.id}" style="--c:${c.color};--r:${180 / c.n}deg">
      <div class="nmm-pack-head">
        <label class="nmm-pick"><input type="checkbox" id="nmm-p-${pack.id}" data-pack-pick ${pack.sel ? "checked" : ""}${rowLocked ? " disabled" : ""} aria-label="Use ${esc(pack.name)}">${shape(c.n)}<span>${statusLabel}</span></label>
        <div><span class="nmm-name">${esc(pack.name)}</span><span class="nmm-src">${activeCount} of ${allItems.length} · ${esc(pack.src)}</span></div>
        <div class="nmm-acts">${acts.join("")}</div>
        <div class="nmm-desc">${esc(pack.desc)}</div>
        <div class="nmm-meta">${rowLocked ? "Host-controlled — click List to inspect active mods and settings" : "Click List to toggle individual items or tune settings"}</div>
      </div>
      ${isOpen ? `<div class="nmm-drawer">
        <div class="nmm-drawer-bar">
          <span class="nmm-drawer-stat">${activeCount} of ${allItems.length} active</span>
          ${rowLocked || pack.localOnly ? "" : `<button class="nmm-btn nmm-btn-sm" data-act="sub-all-on">Enable All</button><button class="nmm-btn nmm-btn-sm" data-act="sub-all-off">Disable All</button>`}
        </div>
        ${drawerBody}
      </div>` : ""}
    </div>`;
  };

  NM.render = () => {
    if (!root) return;
    const locked = NM.isGuestLocked();
    root.classList.toggle("nmm-locked", locked);
    const q = ui.q.trim().toLowerCase();
    const html = NM.packs.map((p) => packRowHTML(p, q, locked)).join("");
    list.innerHTML = html || `<div class="nmm-empty">No mods match “${esc(ui.q)}”. Try a weapon, field, or feature name.</div>`;
    const allItems = NM.packs.flatMap(packSubItems);
    const selItems = allItems.filter((x) => x.checked).length;
    const selPacks = NM.packs.filter((p) => p.sel).length;
    countEl.textContent = `${selPacks} of ${NM.packs.length} mods · ${selItems} active`;
    hintEl.textContent = locked ? "Host mods synced in multiplayer." : "Click cards to toggle · List/Config to customize.";
    const allOnBtn = root.querySelector('[data-act="allon"]'), allOffBtn = root.querySelector('[data-act="alloff"]');
    if (allOnBtn) { allOnBtn.disabled = locked; allOnBtn.style.display = locked ? "none" : ""; }
    if (allOffBtn) { allOffBtn.disabled = locked; allOffBtn.style.display = locked ? "none" : ""; }
    if (tab) tab.textContent = selItems ? `Mods (${selItems})` : "Mods";
  };

  const setCfg = (mod, k, el) => {
    if (!mod.localOnly && NM.isGuestLocked() && !NM._applyingRemote) { NM.toast("Only the host can tune mods in multiplayer", true); NM.render(); return; }
    const s = mod.settings[k];
    let v = s.type === "range" ? parseFloat(el.value) : s.type === "toggle" ? el.checked : el.value;
    mod.cfg[k] = v;
    if (s.type === "range") { const o = el.parentElement.querySelector("output"); if (o) o.textContent = v; }
    mod.onSettings && run(mod, "onSettings");
    NM.save({ localOnlyOnly: !!mod.localOnly });
    if (!mod.localOnly) NM._syncOut();
  };

  NM.isOpen = () => root && root.classList.contains("open");
  NM.open = () => {
    if (!root || NM.isOpen()) return;
    if (NM.isInMatch()) return;
    NM._paused = false;
    root.classList.add("open");
    NM.render();
    setTimeout(() => search.focus(), 30);
  };
  NM.close = () => {
    if (!NM.isOpen()) return;
    root.classList.remove("open");
    NM._paused = false;
  };
  NM.toggle = () => (NM.isOpen() ? NM.close() : NM.open());

  const buildUI = () => {
    const st = document.createElement("style"); st.id = "nmm-style"; st.textContent = CSS; document.head.appendChild(st);
    hud = document.createElement("canvas"); hud.id = "nmm-hud"; document.body.appendChild(hud); hg = hud.getContext("2d");
    toasts = document.createElement("div"); toasts.id = "nmm-toasts"; toasts.setAttribute("aria-live", "polite"); document.body.appendChild(toasts);
    tab = document.getElementById("mods-summary") || (document.getElementById("mods-details") && document.getElementById("mods-details").querySelector("summary"));
    if (!tab) {
      const info = document.getElementById("info");
      if (info) {
        const wrap = document.createElement("div");
        wrap.innerHTML = `<details id="mods-details" name="front-page-group"><summary id="mods-summary">Mods</summary></details>`;
        tab = wrap.querySelector("summary");
        tab.addEventListener("click", (e) => { e.preventDefault(); NM.open(); });
        const mp = document.getElementById("multiplayer-details");
        if (mp && mp.parentElement && mp.parentElement.parentElement === info) mp.parentElement.after(wrap); else info.appendChild(wrap);
      }
    }

    root = document.createElement("div"); root.id = "nmm-root";
    root.innerHTML = `<div class="nmm-panel" role="dialog" aria-modal="true" aria-labelledby="nmm-t">
      <div class="nmm-head"><svg class="nmm-logo" viewBox="0 0 34 34" aria-hidden="true"><polygon points="${poly(6, 15)}"/><polygon points="${poly(3, 8)}"/></svg>
        <h2 class="nmm-title" id="nmm-t">n-gon Mods<small>v${VERSION}</small></h2>
        <input class="nmm-search" type="search" placeholder="Search packs, weapons, or alt fire..." aria-label="Search mods">
        <button class="nmm-x" data-act="close" aria-label="Close">×</button></div>
      <div class="nmm-lock-bar">Joined multiplayer session — viewing host's active mods and settings (read-only).</div>
      <div class="nmm-body"><main class="nmm-list"></main></div>
      <div class="nmm-foot"><span class="nmm-count"></span><span class="nmm-hint"></span>
        <button class="nmm-btn" data-act="allon">Enable All</button>
        <button class="nmm-btn" data-act="alloff">Clear Selection</button>
        <button class="nmm-btn" data-act="close">Done</button></div></div>`;
    document.body.appendChild(root);
    list = root.querySelector(".nmm-list"); search = root.querySelector(".nmm-search"); countEl = root.querySelector(".nmm-count"); hintEl = root.querySelector(".nmm-hint");

    root.addEventListener("mousedown", (e) => { if (e.target === root) NM.close(); });
    search.addEventListener("input", () => { ui.q = search.value; NM.render(); });
    root.addEventListener("contextmenu", (e) => {
      const inDrawer = e.target.closest(".nmm-drawer");
      if (inDrawer) {
        e.preventDefault();
        const subRow = e.target.closest(".nmm-sub");
        if (subRow && subRow.dataset.subrow) {
          const mod = NM.byId[subRow.dataset.subrow];
          if (mod && Object.values(mod.settings).some((s) => !s.hidden)) {
            ui.subOpen.has(mod.id) ? ui.subOpen.delete(mod.id) : ui.subOpen.add(mod.id);
            NM.render();
          }
        }
        return;
      }
      const row = e.target.closest(".nmm-row[data-pack]");
      if (row) {
        e.preventDefault();
        const pid = row.dataset.pack;
        ui.open.has(pid) ? ui.open.delete(pid) : ui.open.add(pid);
        NM.render();
      }
    });
    root.addEventListener("click", (e) => {
      const locked = NM.isGuestLocked();
      const runBtn = e.target.closest("[data-run]");
      if (runBtn && runBtn.dataset.mod) {
        const mod = NM.byId[runBtn.dataset.mod];
        if (locked && !(mod && mod.localOnly)) { NM.toast("Only the host can use mod actions in multiplayer", true); return; }
        if (mod) {
          const s = mod.settings[runBtn.dataset.run];
          if (s.close) NM.close();
          try { s.run(mod); NM.toast(`${s.label}: done`); } catch (err) { NM.toast(`${s.label} failed: ${err.message}`, true); }
        }
        return;
      }
      const row = e.target.closest(".nmm-row[data-pack]"), pack = row && NM.packById[row.dataset.pack];
      const act = e.target.closest("[data-act]");
      if (act) {
        const a = act.dataset.act;
        if (a === "close") return NM.close();
        if (a === "alloff") {
          if (locked) return NM.toast("Only the host can change mods in multiplayer", true);
          NM.packs.forEach((p) => { if (p.sel && !p.localOnly) NM.selectPack(p.id, false, true); });
          NM.toast("All packs disabled");
          NM.render();
          NM._syncOut();
          return;
        }
        if (a === "allon") {
          if (locked) return NM.toast("Only the host can change mods in multiplayer", true);
          NM.packs.forEach((p) => { if (!p.localOnly) NM.selectPack(p.id, true, true); });
          NM.toast("All gameplay mod packs enabled");
          NM.render();
          NM._syncOut();
          return;
        }
        if (!pack) return;
        if (a === "pack-open") {
          ui.open.has(pack.id) ? ui.open.delete(pack.id) : ui.open.add(pack.id);
          return NM.render();
        }
        if (a === "sub-all-on") { if (locked && !pack.localOnly) return NM.toast("Only the host can change mods in multiplayer", true); setPackAllSub(pack, true); return NM.toast(`All ${pack.name} enabled`); }
        if (a === "sub-all-off") { if (locked && !pack.localOnly) return NM.toast("Only the host can change mods in multiplayer", true); setPackAllSub(pack, false); return NM.toast(`All ${pack.name} disabled`); }
        if (a === "sec-all-on" || a === "sec-all-off") {
          if (locked && !pack.localOnly) return NM.toast("Only the host can change mods in multiplayer", true);
          const secId = act.dataset.sec;
          const on = a === "sec-all-on";
          setPackAllSub(pack, on, secId);
          const secObj = pack.sections && pack.sections.find((s) => s.id === secId);
          return NM.toast(`${(secObj && secObj.title) || secId} ${on ? "enabled" : "disabled"}`);
        }
        if (a === "sub-settings") {
          const sid = act.dataset.sub;
          if (sid) { ui.subOpen.has(sid) ? ui.subOpen.delete(sid) : ui.subOpen.add(sid); NM.render(); }
          return;
        }
        if (a === "defaults") {
          const mod = NM.byId[act.dataset.mod];
          if (locked && !(mod && mod.localOnly)) return NM.toast("Only the host can tune mods in multiplayer", true);
          if (mod) {
            const keptFlags = {};
            for (const [k, s] of Object.entries(mod.settings)) if (s.hidden) keptFlags[k] = mod.cfg[k];
            mod.cfg = Object.assign(defaults(mod), keptFlags);
            mod.onSettings && run(mod, "onSettings");
            NM.save({ localOnlyOnly: !!mod.localOnly }); NM.render(); NM.toast(`${mod.name} settings reset`);
            if (!mod.localOnly) NM._syncOut();
          }
          return;
        }
      }
      // Left-clicking the pack header (outside buttons/labels/inputs) toggles the entire pack in one click
      const head = e.target.closest(".nmm-pack-head");
      if (head && pack && !e.target.closest(".nmm-pick, button, input, label")) {
        if (locked && !pack.localOnly) return;
        NM.selectPack(pack.id, !pack.sel);
      }
    });
    root.addEventListener("input", (e) => {
      const el = e.target;
      const row = el.closest(".nmm-row[data-pack]"), pack = row && NM.packById[row.dataset.pack];
      if (!pack) return;
      if (el.hasAttribute("data-pack-pick")) { NM.selectPack(pack.id, el.checked); return; }
      if (el.hasAttribute("data-sub-pick")) { togglePackSubItem(pack, el.dataset.subPick, el.checked); return; }
      if (el.dataset.set && el.dataset.mod) {
        const mod = NM.byId[el.dataset.mod];
        if (mod) setCfg(mod, el.dataset.set, el);
      }
    });
    // keyboard: while open, keys never reach the game; block opening mod menu in-game
    const keyGuard = (e) => {
      if (NM._synth) return;
      if (e.code === "Backquote" && !(e.target && e.target.matches && e.target.matches("input[type=search]"))) {
        if (NM.isInMatch()) {
          if (NM.isOpen()) NM.close();
          return;
        }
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
    if (window.ngonImmersion && typeof window.ngonImmersion.drawHUD === "function") {
      hg.save();
      try { window.ngonImmersion.drawHUD(hg, W, H); } catch (e) {}
      hg.restore();
    }
  };
  const frame = (t) => {
    requestAnimationFrame(frame);
    acc += t - lastT; lastT = t; frames++;
    if (acc > 500) { NM.fps = Math.round((1000 * frames) / acc); acc = 0; frames = 0; }
    if (!ready()) return;
    ensureMpSync();
    if (window.ngonImmersion && typeof window.ngonImmersion.ensureMpPingSync === "function") {
      window.ngonImmersion.ensureMpPingSync();
    }
    if (NM.running && simulation.onTitlePage) NM.teardown();
    wrapHooks();
    const k = levelKey();
    if (k !== NM._lk) {
      if (NM._lk !== undefined) {
        NM.proj.length = 0;
        for (const mod of NM.active) if (mod.onLevel) run(mod, "onLevel");
      }
      NM._lk = k;
    }
    for (const mod of NM.active) if (mod.poll) run(mod, "poll");
    if (NM.running && !simulation.onTitlePage) tickMpState();
    drawHUD();
  };

  const boot = () => {
    // aliases for very old n-gon builds
    if (typeof simulation === "undefined" && typeof game !== "undefined") window.simulation = game;
    if (typeof m === "undefined" && typeof mech !== "undefined") window.m = mech;
    if (!pageReady()) return setTimeout(boot, 250);
    buildUI();
    wrapStart(simulation, "startGame");
    if (typeof saveGame !== "undefined") wrapStart(saveGame, "continueRun");
    NM.render();
    requestAnimationFrame(frame);
    window.addEventListener("resize", () => { try { drawHUD(); } catch (e) {} });
    console.log(`%cn-gon mod menu v${VERSION} loaded: open the mods tab or press \``, "font-weight:bold");
  };
  boot();
})();
