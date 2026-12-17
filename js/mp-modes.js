(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const KNOCKDOWN_SECONDS = 30;
  const REVIVE_RADIUS = 95;
  const REVIVE_TIME_NORMAL = 2.5;
  const REVIVE_TIME_MEDIC = 1.1;
  const ARENA_MATCH_SECONDS = 240;
  const BOSS_RUSH_TOTAL_WAVES = 5;

  let B = null; // bridge from multiplayer.js
  const KF = []; // kill feed entries
  const STATS = new Map(); // id -> { id, name, team, dmg, kills, deaths, knocks, revives, lc, finishedAt, survived }
  let matchEnded = false;
  let matchStartedAt = 0;
  let statsOverlay = null;
  let specBar = null;
  let respawnTimer = null;
  let revChannel = 0;
  let revChannelTarget = null;
  let lastStatSync = 0;
  let pendingStatsPayload = null;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const currentGunName = () => {
    try {
      if (typeof b !== 'undefined' && Array.isArray(b.guns) && b.guns[b.activeGun]) return String(b.guns[b.activeGun].name || 'weapon');
    } catch (e) {}
    return 'weapon';
  };

  const getMode = () => {
    const base = (B && B.CORE.getModeConfig(B.S.room.mode)) || { id: 'coop', label: 'Co-op', pvp: false, teams: false, knockdown: true, fastRespawnMs: 0, scoreLimit: 0, independentExits: false };
    const st = B && B.S && B.S.room && B.S.room.settings ? B.S.room.settings : null;
    if (!st) return base;
    const out = { ...base };
    if (st.scoreLimit > 0 && (out.id === 'pvp_arena' || out.id === 'tdm')) out.scoreLimit = st.scoreLimit | 0;
    if (out.fastRespawnMs > 0 && st.respawnMs >= 1000) out.fastRespawnMs = st.respawnMs | 0;
    return out;
  };
  const getSettings = () => (B && B.S && B.S.room && B.S.room.settings) || {
    gunPicks: 2, fieldPicks: 1, techPicks: 4, scoreLimit: 0, matchSeconds: ARENA_MATCH_SECONDS,
    respawnMs: 3000, pvpTtkMultiplier: 1.0, bossWaves: BOSS_RUSH_TOTAL_WAVES, losShrinkSpeed: 1.0, destructibleTerrain: true
  };
  const isBanned = (kind, name) => !!(B && B.CORE && B.CORE.isItemBanned(B.S.room && B.S.room.bans, kind, name));

  const hasMedicClass = () => {
    try {
      if (typeof window !== 'undefined' && window.ngonTechClasses && typeof window.ngonTechClasses.isMedic === 'function' && window.ngonTechClasses.isMedic()) return true;
      return typeof tech !== 'undefined' && Array.isArray(tech.tech) && tech.tech.some((t) => t && t.count > 0 && t.name === 'class: medic');
    } catch (e) { return false; }
  };

  const ensureStat = (id, name, team) => {
    if (!id) return null;
    let st = STATS.get(id);
    if (!st) {
      st = {
        id,
        name: String(name || 'player').slice(0, 20),
        team: team || null,
        dmg: 0,
        kills: 0,
        deaths: 0,
        knocks: 0,
        revives: 0,
        lc: B ? B.LC() : 0,
        finishedAt: 0,
        survived: true,
      };
      STATS.set(id, st);
    } else {
      if (name) st.name = String(name).slice(0, 20);
      if (team !== undefined) st.team = team;
    }
    return st;
  };

  const syncStatsFromPeers = () => {
    if (!B) return;
    const S = B.S;
    const me = ensureStat(S.id, S.name, S.team || null);
    if (me) {
      me.lc = B.LC();
      me.survived = !S.dead;
    }
    for (const p of B.openPeers()) {
      const ps = ensureStat(p.id, p.name, p.team || (S.room.teams && S.room.teams[p.id]) || null);
      if (ps) {
        ps.lc = Math.max(0, p.lc | 0);
        ps.survived = !p.dead;
      }
    }
  };

  const sendStatDelta = (force) => {
    if (!B || !B.hasPeers()) return;
    const now = B.now();
    if (!force && now - lastStatSync < 650) return;
    lastStatSync = now;
    const me = ensureStat(B.S.id, B.S.name, B.S.team || null);
    if (!me) return;
    B.sendEv({
      t: 'stat',
      d: {
        dmg: Math.round(me.dmg),
        kills: me.kills | 0,
        deaths: me.deaths | 0,
        knocks: me.knocks | 0,
        revives: me.revives | 0,
        lc: B.LC(),
        fin: me.finishedAt | 0,
        surv: me.survived ? 1 : 0,
      },
    });
  };

  const pushKillFeed = (killer, weapon, victim, kind, broadcast) => {
    const item = {
      id: Date.now() + ':' + Math.random().toString(36).slice(2, 6),
      killer: String(killer || 'Unknown').slice(0, 20),
      weapon: String(weapon || 'attack').slice(0, 24),
      victim: String(victim || 'target').slice(0, 24),
      kind: kind || 'mob',
      born: performance.now(),
    };
    KF.unshift(item);
    if (KF.length > 5) KF.length = 5;
    if (['boss', 'pvp', 'down', 'revive', 'death'].includes(item.kind) && window.ngonUI && typeof window.ngonUI.pushSystemEvent === 'function') {
      let msg = `${item.killer} · ${item.victim}`;
      if (item.kind === 'boss') msg = `${item.killer} defeated ${item.victim} (${item.weapon})`;
      else if (item.kind === 'pvp') msg = `${item.killer} eliminated ${item.victim} (${item.weapon})`;
      else if (item.kind === 'down') msg = `${item.victim} was knocked down`;
      else if (item.kind === 'revive') msg = `${item.killer} revived ${item.victim}`;
      else if (item.kind === 'death') msg = `${item.victim} died`;
      window.ngonUI.pushSystemEvent(item.kind, msg, { alert: true });
    }
    if (broadcast && B && B.hasPeers()) {
      B.sendEv({ t: 'kf', k: item.killer, w: item.weapon, v: item.victim, kd: item.kind });
    }
  };

  let lastLocalPvpWeapon = 'weapon';
  let lastLocalPvpWeaponAt = 0;
  const recordDamage = (amount, targetId) => {
    if (!B || !Number.isFinite(amount) || amount <= 0) return;
    const me = ensureStat(B.S.id, B.S.name, B.S.team || null);
    if (me) me.dmg += amount;
    if (targetId && B.S.pvp && typeof b !== 'undefined') {
      lastLocalPvpWeapon = currentGunName();
      lastLocalPvpWeaponAt = performance.now();
    }
  };
  const setLastPvpWeapon = (w) => {
    lastLocalPvpWeapon = String(w || 'weapon').slice(0, 32);
    lastLocalPvpWeaponAt = performance.now();
  };
  const getRecentPvpWeapon = () => (performance.now() - lastLocalPvpWeaponAt < 300) ? lastLocalPvpWeapon : null;

  // ---- Mob count & HP scaling ----
  const applyMobScaling = (mo) => {
    if (!B || !mo || mo.isGhost || mo._local || mo.isMobBullet || mo._mpScaled) return;
    const S = B.S;
    if (!S.room.scaleWithPlayers || !S.isHost || S.solo || !B.hasPeers()) return;
    const sc = B.CORE.computeDifficultyScaling(B.openPeers().length + 1, true);
    if (sc.hpScale <= 1) return;
    mo._mpScaled = true;
    const div = mo.isBoss ? sc.bossHpScale : sc.hpScale;
    mo.damageReduction = (Number.isFinite(mo.damageReduction) ? mo.damageReduction : 1) / div;
  };

  const scaleAllHostMobs = () => {
    if (!B || typeof mob === 'undefined') return;
    for (let i = 0; i < mob.length; i++) applyMobScaling(mob[i]);
  };

  const onSpawnHook = (key, origFn, args, beforeLen) => {
    if (!B || typeof mob === 'undefined') return;
    const S = B.S;
    let sawNonBoss = false;
    for (let i = beforeLen; i < mob.length; i++) {
      const mo = mob[i];
      if (!mo || mo.isGhost || mo._local) continue;
      applyMobScaling(mo);
      if (!mo.isBoss && !mo.isShielded && !mo.isMobBullet && !/boss|shield|orb|cell|turret|drone/i.test(key)) {
        sawNonBoss = true;
      }
    }
    if (sawNonBoss && !S.scalingClone && !S.replay && !S.inPuppet && S.room.scaleWithPlayers && S.isHost && !S.solo && B.hasPeers() && B.S.room.mode !== 'race' && B.S.room.mode !== 'boss_rush') {
      const sc = B.CORE.computeDifficultyScaling(B.openPeers().length + 1, true);
      if (sc.extraPerSpawn > 0 && args.length >= 2 && Number.isFinite(Number(args[0])) && Number.isFinite(Number(args[1]))) {
        S.scaleAcc = (S.scaleAcc || 0) + sc.extraPerSpawn;
        while (S.scaleAcc >= 1) {
          S.scaleAcc -= 1;
          S.scalingClone = true;
          try {
            const jx = (Math.random() - 0.5) * 44;
            const jy = (Math.random() - 0.5) * 20;
            origFn.call(spawn, Number(args[0]) + jx, Number(args[1]) + jy, ...args.slice(2));
          } catch (e) {} finally {
            S.scalingClone = false;
          }
        }
      }
    }
  };

  // ---- TDM Team assignment ----
  const assignTeams = () => {
    if (!B) return;
    const S = B.S;
    if (!S.room.teams) S.room.teams = {};
    if (S.isHost) {
      const ids = [S.id, ...B.openPeers().map((p) => p.id)].filter(Boolean).sort();
      let redCount = 0;
      let blueCount = 0;
      for (const id of ids) {
        const cur = S.room.teams[id];
        if (cur === 'red') redCount++;
        else if (cur === 'blue') blueCount++;
      }
      for (const id of ids) {
        if (S.room.teams[id] !== 'red' && S.room.teams[id] !== 'blue') {
          if (redCount <= blueCount) { S.room.teams[id] = 'red'; redCount++; }
          else { S.room.teams[id] = 'blue'; blueCount++; }
        }
      }
    }
    if (S.id && S.room.teams[S.id]) S.team = S.room.teams[S.id];
    else if (!S.team) S.team = 'red';
  };

  const toggleMyTeam = () => {
    if (!B) return;
    const S = B.S;
    if (S.room.mode !== 'tdm') return;
    const next = S.team === 'red' ? 'blue' : 'red';
    S.team = next;
    if (!S.room.teams) S.room.teams = {};
    S.room.teams[S.id] = next;
    ensureStat(S.id, S.name, next);
    if (S.isHost) B.sendRoom();
    else B.sendEv({ t: 'teamReq', team: next });
    B.ui.refresh();
  };

  // ---- Match lifecycle & Modes ----
  const resetMatchState = () => {
    matchEnded = false;
    pendingStatsPayload = null;
    matchStartedAt = Date.now();
    STATS.clear();
    KF.length = 0;
    revChannel = 0;
    revChannelTarget = null;
    if (respawnTimer) { clearTimeout(respawnTimer); respawnTimer = null; }
    if (B) {
      B.S.downed = false;
      B.S.downedLeft = 0;
      B.S.revProg = 0;
      B.S.specTargetId = null;
      B.S.bossRushWave = 0;
      B.S.bossRushCooldownAt = 0;
      B.S.bossRushCleared = false;
      B.S.raceFinishedAt = 0;
      B.S.raceCpIdx = 0;
      B.S.lastArenaDropAt = 0;
      B.S.staging = null;
      if (B.S.room.mode === 'tdm') assignTeams();
      ensureStat(B.S.id, B.S.name, B.S.team || null);
      for (const p of B.openPeers()) ensureStat(p.id, p.name, p.team || (B.S.room.teams && B.S.room.teams[p.id]) || null);
    }
    closePedestalModal();
    hideStatsModal();
    updateSpecBar();
  };

  const MODE_MAP_ID = {
    pvp_arena: 'mp_pvp_arena',
    tdm: 'mp_tdm_arena',
    boss_rush: 'mp_boss_coliseum',
    race: 'mp_race_gauntlet',
    los: 'mp_los_crucible',
  };

  const onPopulateLevels = () => {
    if (!B) return false;
    const S = B.S;
    const mode = S.room.mode || 'coop';
    const customMap = MODE_MAP_ID[mode];
    if (customMap && typeof level !== 'undefined' && level.maps && typeof level.maps[customMap] === 'function') {
      level.levels = [customMap];
      simulation.isHorizontalFlipped = false;
      return true;
    }
    if (mode === 'pvp_arena' || mode === 'tdm' || mode === 'los') {
      const candidates = ['arena', 'rooftops', 'towers', 'aerie', 'courtyard', 'warehouse', 'vault'];
      const avail = candidates.filter((n) => typeof level !== 'undefined' && level.maps && typeof level.maps[n] === 'function');
      const pool = avail.length ? avail : (typeof level !== 'undefined' ? level.playableLevels.slice() : ['arena']);
      level.levels = [pool[0]];
      simulation.isHorizontalFlipped = false;
      return true;
    }
    if (mode === 'boss_rush') {
      const candidates = ['level1', 'rooftops', 'towers', 'factory', 'final'];
      const avail = candidates.filter((n) => typeof level !== 'undefined' && level.maps && typeof level.maps[n] === 'function');
      level.levels = avail.length ? avail : ['level1', 'final'];
      simulation.isHorizontalFlipped = false;
      return true;
    }
    return false;
  };

  // ---- Physical Staging Room, Pedestals & Ready Gate ----
  let pedestalModal = null;
  let tabHeld = false;
  let losLastDamageAt = 0;

  function closePedestalModal() {
    if (pedestalModal) {
      pedestalModal.remove();
      pedestalModal = null;
    }
  }

  function isInStaging() {
    return !!(B && B.S.staging && B.S.staging.active && !B.S.staging.launched);
  }

  function getStagingState() {
    if (!B) return null;
    if (!B.S.staging) {
      B.S.staging = {
        active: false,
        launched: false,
        ready: false,
        readyPeers: {},
        gunPicks: 0,
        fieldPicks: 0,
        techPicks: 0,
        classPicked: false,
        gateDwell: 0,
        nearPedestal: null,
        nearGate: false,
      };
    }
    return B.S.staging;
  }

  function getStagingHudState() {
    const st = getStagingState();
    const mapSt = typeof level !== 'undefined' ? level.mpStaging : null;
    if (!st || !st.active || st.launched || !mapSt || !mapSt.active) return null;
    const set = getSettings();
    const allIds = [B.S.id, ...B.openPeers().map((p) => p.id)].filter(Boolean);
    let readyCount = 0;
    for (const id of allIds) {
      if (id === B.S.id ? st.ready : !!st.readyPeers[id]) readyCount++;
    }
    let clsName = 'None';
    try {
      const cls = window.ngonTechClasses && window.ngonTechClasses.getActiveClass ? window.ngonTechClasses.getActiveClass() : null;
      if (cls && cls.name) clsName = cls.name;
    } catch (e) {}
    let promptText = '';
    if (st.nearGate) {
      promptText = st.ready ? 'READY! [G] Unready' : 'Enter Ready Gate [G]';
    } else if (st.nearPedestal) {
      promptText = `[G] Open ${st.nearPedestal.label} Pedestal`;
    }
    return {
      localReady: !!st.ready,
      readyCount,
      totalCount: Math.max(1, allIds.length),
      nearGate: !!st.nearGate,
      nearPedestal: st.nearPedestal,
      promptText,
      limits: {
        gunPicks: set.gunPicks,
        fieldPicks: set.fieldPicks,
        techPicks: set.techPicks,
      },
      counts: {
        gun: st.gunPicks | 0,
        field: st.fieldPicks | 0,
        tech: st.techPicks | 0,
        className: clsName,
      },
    };
  }

  function pickSafeRespawn(mode, team) {
    const fallback = (typeof level !== 'undefined' && level.enter) ? { x: level.enter.x + 50, y: level.enter.y - 40 } : { x: 0, y: -120 };
    let candidates = [];
    if (mode === 'race' && typeof level !== 'undefined' && Array.isArray(level.mpRaceCheckpoints) && level.mpRaceCheckpoints.length) {
      const idx = Math.max(0, Math.min(level.mpRaceCheckpoints.length - 1, (B && B.S.raceCpIdx) | 0));
      const cp = level.mpRaceCheckpoints[idx];
      candidates = [{ x: cp.x, y: cp.y }];
    } else if (mode === 'tdm' && typeof level !== 'undefined' && level.mpTeamSpawns) {
      const tm = team === 'blue' ? 'blue' : 'red';
      if (Array.isArray(level.mpTeamSpawns[tm]) && level.mpTeamSpawns[tm].length) {
        candidates = level.mpTeamSpawns[tm];
      }
    }
    if (!candidates.length && typeof level !== 'undefined' && Array.isArray(level.mpArenaSpawns) && level.mpArenaSpawns.length) {
      candidates = level.mpArenaSpawns;
    }
    if (!candidates.length) candidates = [fallback];

    // Filter LOS points inside shrinking zone when possible
    if (mode === 'los' && typeof level !== 'undefined' && level.mpLosZone) {
      const z = level.mpLosZone;
      const inside = candidates.filter((pt) => pt.x >= z.minX + 60 && pt.x <= z.maxX - 60);
      if (inside.length) candidates = inside;
    }

    const threats = [];
    if (B) {
      for (const p of B.openPeers()) {
        if (!p.hello || p.dead || !p.alive || !p.cur || !Number.isFinite(p.cur.x)) continue;
        if (mode === 'tdm' && team && p.team === team) continue;
        threats.push({ x: p.cur.x, y: p.cur.y });
      }
    }

    let chosen;
    if (!threats.length || candidates.length === 1) {
      chosen = candidates[Math.floor(Math.random() * candidates.length)];
    } else {
      const scored = candidates.map((pt) => {
        let minD = Infinity;
        for (const t of threats) {
          const d = Math.hypot(pt.x - t.x, pt.y - t.y);
          if (d < minD) minD = d;
        }
        return { pt, minD };
      }).sort((a, b) => b.minD - a.minD);
      const safeEnough = scored.filter((s) => s.minD >= 300);
      const pool = safeEnough.length ? safeEnough : scored.slice(0, Math.max(1, Math.ceil(scored.length / 2)));
      chosen = pool[Math.floor(Math.random() * pool.length)].pt;
    }

    const pt = { x: chosen.x + (Math.random() - 0.5) * 32, y: chosen.y };
    try {
      if (typeof destructibleTerrain !== 'undefined' && typeof destructibleTerrain.ensurePointHasFloor === 'function') {
        destructibleTerrain.ensurePointHasFloor(pt, 120);
      }
    } catch (e) {}
    return pt;
  }

  function ensureStarterLoadoutIfEmpty() {
    if (typeof b === 'undefined' || !Array.isArray(b.guns)) return;
    if (Array.isArray(b.inventory) && b.inventory.length > 0) return;
    if (window.ngonTechClasses && window.ngonTechClasses.isWeaponsLocked && window.ngonTechClasses.isWeaponsLocked()) return;
    const avail = [];
    for (let i = 0; i < b.guns.length; i++) {
      const g = b.guns[i];
      if (!g || (g.isEnabled && !g.isEnabled()) || isBanned('gun', g.name)) continue;
      if (window.ngonTechClasses && window.ngonTechClasses.isClassAbilityWeapon && window.ngonTechClasses.isClassAbilityWeapon(g)) continue;
      avail.push(i);
    }
    if (avail.length) {
      const pick = avail[Math.floor(Math.random() * avail.length)];
      b.giveGuns(pick);
      if (b.inventory.length) {
        b.activeGun = b.inventory[0];
        b.inventoryGun = 0;
        simulation.makeGunHUD && simulation.makeGunHUD();
      }
    }
  }

  function launchFromStaging(fromNetwork) {
    if (!B) return;
    const S = B.S;
    const st = getStagingState();
    if (!st || st.launched) return;
    st.launched = true;
    st.active = false;
    closePedestalModal();
    if (simulation.paused) {
      simulation.paused = false;
      simulation.isChoosing = false;
      try { build.unPauseGrid && build.unPauseGrid(); } catch (e) {}
      try { document.body.style.cursor = 'none'; } catch (e) {}
    }

    ensureStarterLoadoutIfEmpty();
    const modeCfg = getMode();
    S.pvp = !!modeCfg.pvp;
    matchStartedAt = Date.now();
    losLastDamageAt = performance.now();

    const pt = pickSafeRespawn(modeCfg.id, S.team);
    try {
      Matter.Body.setPosition(player, pt);
      Matter.Body.setVelocity(player, { x: 0, y: 0 });
      m.pos.x = pt.x; m.pos.y = pt.y;
      m.health = m.maxHealth;
      if (typeof m.maxEnergy === 'number') m.energy = Math.max(m.energy || 0, m.maxEnergy);
      m.displayHealth && m.displayHealth();
      m.immuneCycle = m.cycle + 90;
    } catch (e) {}

    B.say('Match started!');
    if (!fromNetwork && S.isHost && B.hasPeers()) {
      B.sendEv({ t: 'stGo', ts: matchStartedAt });
    }
    if (modeCfg.id === 'boss_rush' && S.isHost && !S.bossRushWave) {
      setTimeout(() => {
        if (S.inGame && !S.solo && S.room.mode === 'boss_rush' && !matchEnded) {
          spawnBossRushWave(1);
        }
      }, 650);
    }
  }

  function toggleStagingReady(forceVal) {
    if (!B) return;
    const st = getStagingState();
    if (!st || !st.active || st.launched) return;
    const next = forceVal !== undefined ? !!forceVal : !st.ready;
    if (st.ready === next) return;
    st.ready = next;
    st.readyPeers[B.S.id] = next;
    if (B.hasPeers()) B.sendEv({ t: 'stReady', r: next ? 1 : 0 });
    checkAllStagingReady();
  }

  function checkAllStagingReady() {
    if (!B || !B.S.isHost) return;
    const st = getStagingState();
    if (!st || !st.active || st.launched) return;
    const allIds = [B.S.id, ...B.openPeers().map((p) => p.id)].filter(Boolean);
    if (!allIds.length) return;
    const allReady = allIds.every((id) => (id === B.S.id ? st.ready : !!st.readyPeers[id]));
    if (allReady) launchFromStaging(false);
  }

  function openPedestalModal(kind) {
    if (!B || pedestalModal) return;
    const st = getStagingState();
    const set = getSettings();
    const S = B.S;

    const ov = document.createElement('div');
    ov.id = 'mp-pedestal-modal';
    ov.style.cssText = 'position:fixed;inset:0;z-index:2147481000;background:rgba(15,23,42,.72);display:flex;align-items:center;justify-content:center;padding:18px;font:14px/1.4 Arial,Helvetica,sans-serif';
    for (const ev of ['keydown', 'keyup', 'keypress', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'wheel', 'click']) {
      ov.addEventListener(ev, (e) => {
        if (ev === 'keydown' && e.code === 'Escape') { closePedestalModal(); return; }
        e.stopPropagation();
      });
    }
    ov.onclick = (e) => { if (e.target === ov) closePedestalModal(); };

    const card = document.createElement('div');
    card.style.cssText = 'width:min(820px,100%);max-height:84vh;display:flex;flex-direction:column;background:#0f172a;color:#f8fafc;border:1.5px solid #334155;border-radius:10px;padding:18px;box-shadow:0 22px 54px rgba(0,0,0,.55)';

    const hdr = document.createElement('div');
    hdr.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px;flex:none';
    const titleEl = document.createElement('h3');
    titleEl.style.cssText = 'margin:0;font-size:18px;font-weight:700';
    const closeBtn = document.createElement('button');
    closeBtn.textContent = 'Close [Esc]';
    closeBtn.style.cssText = 'background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:6px;padding:5px 12px;font:600 12.5px Arial,sans-serif;cursor:pointer';
    closeBtn.onclick = () => closePedestalModal();
    hdr.append(titleEl, closeBtn);
    card.appendChild(hdr);

    const search = document.createElement('input');
    search.type = 'search';
    search.placeholder = 'Filter by name...';
    search.style.cssText = 'width:100%;box-sizing:border-box;padding:7px 10px;margin-bottom:10px;background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:6px;font:13px Arial,sans-serif;flex:none';
    card.appendChild(search);

    const grid = document.createElement('div');
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(195px,1fr));gap:8px;overflow:auto;padding-right:4px';
    card.appendChild(grid);

    const buildItems = () => {
      grid.textContent = '';
      const q = search.value.trim().toLowerCase();

      if (kind === 'gun' && typeof b !== 'undefined' && Array.isArray(b.guns)) {
        const rem = Math.max(0, set.gunPicks - (st.gunPicks | 0));
        titleEl.textContent = `Armory Weapons (${st.gunPicks | 0} / ${set.gunPicks} picked)`;
        for (let i = 0; i < b.guns.length; i++) {
          const g = b.guns[i];
          if (!g || (g.isEnabled && !g.isEnabled()) || isBanned('gun', g.name)) continue;
          if (q && !String(g.name).toLowerCase().includes(q)) continue;
          const btn = document.createElement('button');
          btn.style.cssText = 'text-align:left;padding:10px;border-radius:7px;cursor:pointer;border:1.5px solid ' + (g.have ? '#10b981' : '#334155') + ';background:' + (g.have ? 'rgba(16,185,129,.16)' : '#1e293b') + ';color:#f8fafc';
          btn.disabled = !!g.have || rem <= 0;
          if (btn.disabled) btn.style.opacity = '0.55';
          btn.innerHTML = `<div style="font-weight:700;font-size:13.5px;margin-bottom:3px;color:#fb923c">${esc(g.name)}${g.have ? ' (Equipped)' : ''}</div>`;
          btn.onclick = () => {
            if (g.have || (st.gunPicks | 0) >= set.gunPicks) return;
            b.giveGuns(i);
            if (b.inventory.length) {
              b.activeGun = b.inventory[b.inventory.length - 1];
              b.inventoryGun = b.inventory.length - 1;
              simulation.makeGunHUD && simulation.makeGunHUD();
            }
            st.gunPicks = (st.gunPicks | 0) + 1;
            if (st.gunPicks >= set.gunPicks) closePedestalModal();
            else buildItems();
          };
          grid.appendChild(btn);
        }
      } else if (kind === 'field' && typeof m !== 'undefined' && Array.isArray(m.fieldUpgrades)) {
        titleEl.textContent = `Armory Field (${st.fieldPicks | 0} / ${set.fieldPicks} max)`;
        for (let i = 1; i < m.fieldUpgrades.length; i++) {
          const f = m.fieldUpgrades[i];
          if (!f || f.isLoreField || (f.isEnabled && !f.isEnabled()) || isBanned('field', f.name)) continue;
          if (q && !String(f.name).toLowerCase().includes(q)) continue;
          const active = m.fieldMode === i;
          const btn = document.createElement('button');
          btn.style.cssText = 'text-align:left;padding:10px;border-radius:7px;cursor:pointer;border:1.5px solid ' + (active ? '#38bdf8' : '#334155') + ';background:' + (active ? 'rgba(56,189,248,.16)' : '#1e293b') + ';color:#f8fafc';
          btn.disabled = set.fieldPicks <= 0;
          btn.innerHTML = `<div style="font-weight:700;font-size:13.5px;color:#38bdf8">${esc(f.name)}${active ? ' (Active)' : ''}</div>`;
          btn.onclick = () => {
            if (set.fieldPicks <= 0) return;
            m.setField(i);
            st.fieldPicks = 1;
            closePedestalModal();
          };
          grid.appendChild(btn);
        }
      } else if (kind === 'tech' && typeof tech !== 'undefined' && Array.isArray(tech.tech)) {
        const rem = Math.max(0, set.techPicks - (st.techPicks | 0));
        titleEl.textContent = `Armory Tech (${st.techPicks | 0} / ${set.techPicks} picked)`;
        for (let i = 0; i < tech.tech.length; i++) {
          const t = tech.tech[i];
          if (!t || t.isJunk || t.isLore || t.isBadRandomOption || t.isInstant) continue;
          if (t.count >= t.maxCount || (t.allowed && !t.allowed()) || isBanned('tech', t.name)) continue;
          if (q && !String(t.name).toLowerCase().includes(q)) continue;
          const btn = document.createElement('button');
          btn.style.cssText = 'text-align:left;padding:10px;border-radius:7px;cursor:pointer;border:1.5px solid #334155;background:#1e293b;color:#f8fafc';
          btn.disabled = rem <= 0;
          if (btn.disabled) btn.style.opacity = '0.55';
          btn.innerHTML = `<div style="font-weight:700;font-size:13px;color:#c084fc">${esc(t.name)}${t.count > 0 ? ' x' + t.count : ''}</div>`;
          btn.onclick = () => {
            if ((st.techPicks | 0) >= set.techPicks) return;
            tech.giveTech(i);
            st.techPicks = (st.techPicks | 0) + 1;
            if (st.techPicks >= set.techPicks) closePedestalModal();
            else buildItems();
          };
          grid.appendChild(btn);
        }
      } else if (kind === 'class') {
        titleEl.textContent = 'Armory Class Selection';
        const cs = window.ngonTechClasses;
        const noneBtn = document.createElement('button');
        const curClsId = cs && cs.getActiveClassId ? cs.getActiveClassId() : null;
        noneBtn.style.cssText = 'text-align:left;padding:10px;border-radius:7px;cursor:pointer;border:1.5px solid ' + (!curClsId ? '#10b981' : '#334155') + ';background:#1e293b;color:#f8fafc';
        noneBtn.innerHTML = '<div style="font-weight:700;font-size:13.5px;color:#cbd5e1">No Class (Standard)</div>';
        noneBtn.onclick = () => {
          if (cs && cs.selectClass) cs.selectClass(null);
          st.classPicked = false;
          closePedestalModal();
        };
        grid.appendChild(noneBtn);
        const defs = (cs && Array.isArray(cs.CLASS_DEFS)) ? cs.CLASS_DEFS : [];
        for (const c of defs) {
          if (!c || (cs.isClassAllowed && !cs.isClassAllowed(c.id))) continue;
          if (isBanned('class', c.id) || isBanned('class', c.name)) continue;
          if (q && !String(c.name).toLowerCase().includes(q)) continue;
          const active = curClsId === c.id;
          const btn = document.createElement('button');
          btn.style.cssText = 'text-align:left;padding:10px;border-radius:7px;cursor:pointer;border:1.5px solid ' + (active ? '#10b981' : '#334155') + ';background:' + (active ? 'rgba(16,185,129,.16)' : '#1e293b') + ';color:#f8fafc';
          btn.innerHTML = `<div style="font-weight:700;font-size:13.5px;color:${esc(c.color || '#34d399')}">${esc(c.name)}</div><div style="font-size:11.5px;color:#94a3b8;margin-top:2px">${esc(c.role || '')}</div>`;
          btn.onclick = () => {
            if (cs && cs.selectClass) cs.selectClass(c.id);
            st.classPicked = true;
            closePedestalModal();
          };
          grid.appendChild(btn);
        }
      }
      if (!grid.children.length) {
        const empty = document.createElement('div');
        empty.textContent = 'No eligible unbanned options available.';
        empty.style.cssText = 'color:#94a3b8;padding:12px 4px;grid-column:1/-1';
        grid.appendChild(empty);
      }
    };

    search.oninput = buildItems;
    buildItems();
    ov.appendChild(card);
    document.body.appendChild(ov);
    pedestalModal = ov;
    try { document.exitPointerLock && document.exitPointerLock(); } catch (e) {}
    setTimeout(() => { try { search.focus(); } catch (e) {} }, 20);
  }

  const spawnBossRushWave = (waveNum) => {
    if (!B || !B.S.isHost || B.S.solo) return;
    if (typeof spawn === 'undefined' || typeof mob === 'undefined') return;
    const S = B.S;
    const totalWaves = getSettings().bossWaves || BOSS_RUSH_TOTAL_WAVES;
    S.bossRushWave = waveNum;
    const anchor = (typeof level !== 'undefined' && level.mpBossAnchor) ? level.mpBossAnchor : null;
    const px = anchor ? anchor.x : ((typeof level !== 'undefined' && level.exit && Number.isFinite(level.exit.x) && level.exit.x < 1e6) ? (level.exit.x + (level.enter ? level.enter.x : 0)) * 0.5 : m.pos.x + 260);
    const py = anchor ? anchor.y : ((typeof level !== 'undefined' && level.enter && Number.isFinite(level.enter.y)) ? level.enter.y - 180 : m.pos.y - 160);
    const bossTiers = [1, 2, 3, 4];
    const tIdx = Math.min(3, Math.max(0, waveNum - 1));
    try {
      if (waveNum >= totalWaves && typeof spawn.finalBoss === 'function') {
        spawn.finalBoss(px, py);
      } else if (typeof spawn.randomLevelBoss === 'function') {
        spawn.randomLevelBoss(px, py, bossTiers[tIdx]);
      } else if (Array.isArray(spawn.bossTier) && Array.isArray(spawn.bossTier[tIdx + 1]) && spawn.bossTier[tIdx + 1].length) {
        const list = spawn.bossTier[tIdx + 1];
        const pick = list[waveNum % list.length];
        if (typeof spawn[pick] === 'function') spawn[pick](px, py);
      }
    } catch (e) { console.warn('[MP-Modes] boss rush wave spawn error', e); }
    scaleAllHostMobs();
    B.say('Boss Rush — Wave ' + waveNum + ' / ' + totalWaves);
    B.sendEv({ t: 'brWave', w: waveNum });
  };

  const onLevelStart = () => {
    if (!B) return;
    const S = B.S;
    if (S.solo || !B.hasPeers()) return;
    const mode = S.room.mode || 'coop';
    if (mode === 'tdm') assignTeams();
    ensureStat(S.id, S.name, S.team || null);
    syncStatsFromPeers();
    sendStatDelta(true);
    scaleAllHostMobs();
    if (typeof destructibleTerrain !== 'undefined' && typeof destructibleTerrain.setEnabled === 'function') {
      destructibleTerrain.setEnabled(getSettings().destructibleTerrain !== false);
    }

    const mapSt = typeof level !== 'undefined' ? level.mpStaging : null;
    if (mapSt && mapSt.active) {
      const st = getStagingState();
      if (!st.launched) {
        st.active = true;
        st.ready = false;
        st.readyPeers = {};
        st.gunPicks = 0;
        st.fieldPicks = 0;
        st.techPicks = 0;
        st.classPicked = false;
        st.gateDwell = 0;
        S.pvp = false; // no friendly or hostile damage inside armory staging
        try {
          Matter.Body.setPosition(player, mapSt.spawnPt);
          Matter.Body.setVelocity(player, { x: 0, y: 0 });
          m.pos.x = mapSt.spawnPt.x;
          m.pos.y = mapSt.spawnPt.y;
        } catch (e) {}
      } else {
        // Late-joiner joining an active match: skip staging room straight into combat
        st.active = false;
        S.pvp = !!getMode().pvp;
        ensureStarterLoadoutIfEmpty();
        const pt = pickSafeRespawn(mode, S.team);
        try {
          Matter.Body.setPosition(player, pt);
          Matter.Body.setVelocity(player, { x: 0, y: 0 });
          m.pos.x = pt.x; m.pos.y = pt.y;
          m.immuneCycle = m.cycle + 90;
        } catch (e) {}
      }
      if (mode === 'boss_rush' && S.isHost && typeof mob !== 'undefined') {
        for (let i = mob.length - 1; i >= 0; i--) {
          const mo = mob[i];
          if (mo && !mo.isGhost && !mo._local && !mo.isBoss && typeof mo.death === 'function') {
            mo.isDropPowerUp = false; mo.leaveBody = false; mo.alive = false;
            try { Matter.Composite.remove(engine.world, mo); } catch (e) {}
            mob.splice(i, 1);
          }
        }
      }
      return;
    }

    if (mode === 'pvp_arena' || mode === 'tdm' || mode === 'los') {
      S.pvp = true;
      ensureStarterLoadoutIfEmpty();
    } else if (mode === 'boss_rush') {
      if (S.isHost) {
        if (typeof mob !== 'undefined') {
          for (let i = mob.length - 1; i >= 0; i--) {
            const mo = mob[i];
            if (mo && !mo.isGhost && !mo._local && !mo.isBoss && typeof mo.death === 'function') {
              mo.isDropPowerUp = false; mo.leaveBody = false; mo.alive = false;
              try { Matter.Composite.remove(engine.world, mo); } catch (e) {}
              mob.splice(i, 1);
            }
          }
        }
        const wave = Math.max(1, (S.bossRushWave | 0) || 1);
        setTimeout(() => {
          if (S.inGame && !S.solo && S.room.mode === 'boss_rush' && !matchEnded) {
            spawnBossRushWave(wave);
          }
        }, 700);
      }
    }
  };

  // ---- Knocked-down (30s prone) & Revive ----
  const livingNonDownedOthers = () => {
    if (!B) return [];
    return B.openPeers().filter((p) => p.hello && p.alive && !p.dead && !p.downed);
  };

  const enterDowned = () => {
    if (!B) return;
    const S = B.S;
    S.downed = true;
    S.downedLeft = KNOCKDOWN_SECONDS;
    S.revProg = 0;
    try { m.drop(); } catch (e) {}
    try {
      m.health = Math.max(0.05, m.maxHealth * 0.12);
      m.displayHealth && m.displayHealth();
    } catch (e) {}
    m.crouch = true;
    m.immuneCycle = m.cycle + 30;
    try { input.fire = false; input.field = false; input.up = false; } catch (e) {}
    const st = ensureStat(S.id, S.name, S.team || null);
    if (st) { st.knocks++; st.deaths++; }
    sendStatDelta(true);
    B.ui.banner('KNOCKED DOWN — crawl to safety! Teammates have 30s to revive you.');
    pushKillFeed('Hostiles', 'Knockdown', S.name, 'down', true);
  };

  const wakeFromDowned = (byName) => {
    if (!B) return;
    const S = B.S;
    if (!S.downed) return;
    S.downed = false;
    S.downedLeft = 0;
    S.revProg = 0;
    m.crouch = false;
    try {
      m.health = Math.max(m.health, m.maxHealth * 0.55);
      m.displayHealth && m.displayHealth();
    } catch (e) {}
    m.immuneCycle = m.cycle + 150;
    B.ui.banner(null);
    B.say('Revived by ' + (byName || 'teammate'));
  };

  const triggerEndMatch = (title, subtitle, broadcast = true) => {
    if (!B || matchEnded) return;
    matchEnded = true;
    syncStatsFromPeers();
    const durationSec = Math.max(1, Math.round((Date.now() - matchStartedAt) / 1000));
    const rows = B.CORE.computeMatchPlacements([...STATS.values()], B.S.room.mode);
    const payload = { mode: B.S.room.mode, title, subtitle, rows, durationSec };
    if (broadcast && B.hasPeers()) B.sendEv({ t: 'mstats', ...payload });
    showStatsModal(payload);
  };

  const onLocalDeath = (origDeath, args) => {
    if (!B) return undefined;
    const S = B.S;
    if (S.forceDeath) { S.forceDeath = false; return origDeath.apply(m, args); }
    if (S.solo || !B.hasPeers() || simulation.isTraining || (typeof levelEditor !== 'undefined' && levelEditor && levelEditor.isActive)) {
      return origDeath.apply(m, args);
    }
    if (S.dead) return undefined;
    if (S.loading || simulation.clearNow || (S.lvGraceUntil && B.now() < S.lvGraceUntil)) {
      try { if (m.health <= 0) { m.health = Math.max(0.05, m.maxHealth * 0.25); m.displayHealth(); } } catch (e) {}
      return undefined;
    }
    if (tech.isImmortal || (tech.isEigenstate && m.eigen && m.eigen.deathCount === 0)) {
      return origDeath.apply(m, args);
    }

    const modeCfg = getMode();
    const st = ensureStat(S.id, S.name, S.team || null);
    if ((S.pvp || modeCfg.pvp) && S.lastPvpHit && B.now() - S.lastPvpHit.at < 4500) {
      const kh = S.lastPvpHit;
      S.lastPvpHit = null;
      B.sendEv({ t: 'pvpKill', w: kh.w || 'weapon', vic: S.name }, kh.id);
      pushKillFeed(kh.name, kh.w || 'weapon', S.name, 'pvp', true);
    }

    // Co-op / Boss Rush: 30s prone knockdown if another non-downed player is still up
    if (modeCfg.knockdown) {
      if (S.downed) return undefined;
      if (livingNonDownedOthers().length > 0) {
        enterDowned();
        return undefined;
      }
      // Team wipe
      if (st) st.deaths++;
      S.dead = true;
      S.deadAt = B.now();
      sendStatDelta(true);
      if (B.S.isHost) triggerEndMatch('Run Ended', 'All squad members went down.', true);
      else B.sendEv({ t: 'wipeReq' });
      return undefined;
    }

    // Last One Standing: eliminate immediately without respawn; check survivor
    if (modeCfg.id === 'los') {
      if (st) { st.deaths++; st.survived = false; }
      sendStatDelta(true);
      B.eliminate();
      B.ui.banner('ELIMINATED — Spectating Last One Standing.');
      if (B.S.isHost) checkLosWinner();
      return undefined;
    }

    // PvP Arena, TDM, Level Race: safe random respawn
    if (st) st.deaths++;
    sendStatDelta(true);
    B.eliminate();
    if (modeCfg.fastRespawnMs > 0) {
      B.ui.banner('Respawning in ' + (modeCfg.fastRespawnMs / 1000).toFixed(1).replace(/\.0$/, '') + 's...');
      if (respawnTimer) clearTimeout(respawnTimer);
      respawnTimer = setTimeout(() => {
        respawnTimer = null;
        if (!B.S.inGame || matchEnded) return;
        B.S.dead = false;
        B.S.downed = false;
        try {
          m.health = m.maxHealth;
          if (typeof m.maxEnergy === 'number') m.energy = Math.max(m.energy || 0, m.maxEnergy);
          m.displayHealth && m.displayHealth();
          const pt = pickSafeRespawn(modeCfg.id, B.S.team);
          Matter.Body.setPosition(player, pt);
          Matter.Body.setVelocity(player, { x: 0, y: 0 });
          m.pos.x = pt.x; m.pos.y = pt.y;
          m.immuneCycle = m.cycle + 120;
        } catch (e) {}
        B.ui.banner(null);
        B.sendEv({ t: 'revived', lc: B.LC() });
        updateSpecBar();
      }, modeCfg.fastRespawnMs);
    }
    return undefined;
  };

  const checkLosWinner = () => {
    if (!B || !B.S.isHost || B.S.room.mode !== 'los' || matchEnded || isInStaging()) return;
    const living = [];
    if (!B.S.dead && m.alive) living.push({ id: B.S.id, name: B.S.name });
    for (const p of B.openPeers()) if (p.hello && p.alive && !p.dead) living.push({ id: p.id, name: p.name });
    if (B.openPeers().length >= 1 && living.length <= 1) {
      const winner = living[0];
      triggerEndMatch(winner ? (winner.name + ' Wins!') : 'Draw', 'Last One Standing victor', true);
    }
  };

  const checkArenaScoreWinner = () => {
    if (!B || !B.S.isHost || matchEnded || isInStaging()) return;
    const mode = B.S.room.mode;
    if (mode !== 'pvp_arena' && mode !== 'tdm') return;
    const limit = getMode().scoreLimit;
    const matchDuration = getSettings().matchSeconds || ARENA_MATCH_SECONDS;
    if (mode === 'pvp_arena') {
      for (const st of STATS.values()) {
        if ((st.kills | 0) >= limit) {
          triggerEndMatch(st.name + ' Wins PvP Arena!', 'Reached ' + limit + ' eliminations', true);
          return;
        }
      }
    } else if (mode === 'tdm') {
      let red = 0, blue = 0;
      for (const st of STATS.values()) {
        const tm = st.team || (B.S.room.teams && B.S.room.teams[st.id]);
        if (tm === 'red') red += st.kills | 0;
        else if (tm === 'blue') blue += st.kills | 0;
      }
      if (red >= limit || blue >= limit) {
        const winTeam = red >= limit ? 'Red Squad' : 'Blue Squad';
        triggerEndMatch(winTeam + ' Wins Team Deathmatch!', `Score ${red} - ${blue}`, true);
        return;
      }
    }
    const elapsed = (Date.now() - matchStartedAt) / 1000;
    if (elapsed >= matchDuration) {
      if (mode === 'tdm') {
        let red = 0, blue = 0;
        for (const st of STATS.values()) {
          const tm = st.team || (B.S.room.teams && B.S.room.teams[st.id]);
          if (tm === 'red') red += st.kills | 0;
          else if (tm === 'blue') blue += st.kills | 0;
        }
        const win = red === blue ? 'Draw' : (red > blue ? 'Red Squad Wins!' : 'Blue Squad Wins!');
        triggerEndMatch(win, `Time limit (${red} - ${blue})`, true);
      } else {
        const top = B.CORE.computeMatchPlacements([...STATS.values()], mode)[0];
        triggerEndMatch(top ? (top.name + ' Wins PvP Arena!') : 'Time Up', 'Arena timer ended', true);
      }
    }
  };

  // ---- Spectator cycling ----
  const getLivingTargets = () => {
    if (!B) return [];
    return B.openPeers()
      .filter((p) => p.hello && p.alive && !p.dead && p.cur && Number.isFinite(p.cur.x))
      .sort((a, b) => (a.id < b.id ? -1 : 1));
  };

  const getSpectateTarget = () => {
    const list = getLivingTargets();
    if (!list.length || !B) return null;
    const found = B.S.specTargetId ? list.find((p) => p.id === B.S.specTargetId) : null;
    if (found) return found;
    B.S.specTargetId = list[0].id;
    return list[0];
  };

  const cycleSpectator = (dir) => {
    const list = getLivingTargets();
    if (!list.length || !B) return;
    const idx = list.findIndex((p) => p.id === B.S.specTargetId);
    const nextIdx = idx < 0 ? 0 : (idx + (dir >= 0 ? 1 : -1) + list.length) % list.length;
    B.S.specTargetId = list[nextIdx].id;
    updateSpecBar();
  };

  const updateSpecBar = () => {
    const show = !!(B && B.S.dead && B.S.inGame && !B.S.solo && B.hasPeers() && !matchEnded);
    if (!show) {
      if (specBar) specBar.style.display = 'none';
      return;
    }
    if (!specBar) {
      specBar = document.createElement('div');
      specBar.id = 'mp-spec-bar';
      specBar.style.cssText = 'position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:9500;display:flex;align-items:center;gap:10px;padding:7px 14px;background:rgba(15,23,42,.92);color:#f8fafc;border:1.5px solid #334155;border-radius:8px;font:600 13px Arial,sans-serif;font-variant-numeric:tabular-nums;box-shadow:0 6px 20px rgba(0,0,0,.35)';
      for (const ev of ['mousedown', 'mouseup', 'click']) specBar.addEventListener(ev, (e) => e.stopPropagation());
      document.body.appendChild(specBar);
    }
    const tgt = getSpectateTarget();
    const n = getLivingTargets().length;
    specBar.textContent = '';
    const mkBtn = (txt, d) => {
      const bt = document.createElement('button');
      bt.textContent = txt;
      bt.style.cssText = 'background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:5px;padding:4px 9px;font:600 12px Arial,sans-serif;cursor:pointer';
      bt.onclick = () => cycleSpectator(d);
      return bt;
    };
    if (n > 1) specBar.appendChild(mkBtn('< Prev [Q]', -1));
    const lbl = document.createElement('span');
    lbl.textContent = tgt ? ('Spectating: ' + tgt.name) : 'Spectating';
    specBar.appendChild(lbl);
    if (n > 1) specBar.appendChild(mkBtn('Next [E] >', 1));
    specBar.style.display = 'flex';
  };

  // ---- Per-frame physics/tick inside engine.beforeUpdate & worldTick ----
  let lastPhysicsStepMs = performance.now();
  const onPhysicsTick = () => {
    const nowT = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (nowT - lastPhysicsStepMs) / 1000));
    lastPhysicsStepMs = nowT;
    if (!B || !B.S.inGame || B.S.solo || !B.hasPeers() || simulation.paused || matchEnded) return;
    const S = B.S;

    // Staging Armory interactions (pedestals + Ready Gate)
    const mapSt = typeof level !== 'undefined' ? level.mpStaging : null;
    if (mapSt && mapSt.active && S.staging && S.staging.active && !S.staging.launched) {
      S.pvp = false;
      m.immuneCycle = Math.max(m.immuneCycle || 0, m.cycle + 12);
      m.health = m.maxHealth;
      let nearP = null;
      let bestPD = 78;
      for (let i = 0; i < mapSt.pedestals.length; i++) {
        const ped = mapSt.pedestals[i];
        const d = Math.hypot(m.pos.x - ped.x, m.pos.y - (ped.y - 45));
        if (d < bestPD) { bestPD = d; nearP = ped; }
      }
      S.staging.nearPedestal = nearP;
      const rg = mapSt.readyGate;
      const inGate = m.pos.x >= rg.x - 10 && m.pos.x <= rg.x + rg.width + 10 && m.pos.y >= rg.y - rg.height - 20 && m.pos.y <= rg.y + 30;
      S.staging.nearGate = inGate;
      if (inGate && !S.staging.ready) {
        S.staging.gateDwell = (S.staging.gateDwell || 0) + dt;
        if (S.staging.gateDwell >= 0.4) toggleStagingReady(true);
      } else {
        S.staging.gateDwell = 0;
      }
    }

    // Track Level Race checkpoint progress
    if (S.room.mode === 'race' && (!S.staging || !S.staging.active) && typeof level !== 'undefined' && Array.isArray(level.mpRaceCheckpoints)) {
      for (let i = (S.raceCpIdx | 0) + 1; i < level.mpRaceCheckpoints.length; i++) {
        if (m.pos.x >= level.mpRaceCheckpoints[i].x - 36) S.raceCpIdx = i;
      }
    }

    // Shrinking LOS storm zone
    if (S.room.mode === 'los' && (!S.staging || !S.staging.active) && typeof level !== 'undefined' && level.mpLosZone && !S.dead && m.alive) {
      const z = level.mpLosZone;
      const spd = 32 * (getSettings().losShrinkSpeed || 1.0);
      const center = (z.initialMinX + z.initialMaxX) * 0.5;
      const half = Math.max(z.minHalfWidth || 240, (z.maxX - z.minX) * 0.5 - spd * dt);
      z.minX = center - half;
      z.maxX = center + half;
      if ((m.pos.x < z.minX || m.pos.x > z.maxX) && nowT - losLastDamageAt > 450) {
        losLastDamageAt = nowT;
        m.takeDamage && m.takeDamage(0.05, false);
      }
    }

    if (S.downed && !S.dead) {
      try { input.fire = false; input.field = false; input.up = false; } catch (e) {}
      m.crouch = true;
      m.fireCDcycle = m.cycle + 10;
      m.fieldCDcycle = m.cycle + 10;
      m.immuneCycle = Math.max(m.immuneCycle || 0, m.cycle + 20);
      if (Math.abs(player.velocity.x) > 2.8) {
        Matter.Body.setVelocity(player, { x: Math.sign(player.velocity.x) * 2.8, y: player.velocity.y });
      }
      S.downedLeft = Math.max(0, (S.downedLeft || 0) - dt);
      if (!livingNonDownedOthers().length) {
        // Every remaining teammate is also knocked down -> wipe
        if (B.S.isHost) triggerEndMatch('Run Ended', 'Entire squad was knocked down.', true);
        else B.sendEv({ t: 'wipeReq' });
        return;
      }
      if (S.downedLeft <= 0) {
        S.downed = false;
        S.downedLeft = 0;
        B.eliminate();
        updateSpecBar();
        return;
      }
    }

    // Channel revive on nearby knocked-down teammate
    if (!S.dead && !S.downed && m.alive) {
      let near = null;
      let bestD = REVIVE_RADIUS;
      for (const p of B.openPeers()) {
        if (!p.downed || p.dead || p.lc !== B.LC() || !p.cur) continue;
        const d = Math.hypot(p.cur.x - m.pos.x, p.cur.y - m.pos.y);
        if (d <= bestD) { bestD = d; near = p; }
      }
      if (near) {
        if (revChannelTarget !== near.id) { revChannel = 0; revChannelTarget = near.id; }
        const revDur = hasMedicClass() ? REVIVE_TIME_MEDIC : REVIVE_TIME_NORMAL;
        revChannel += dt / revDur;
        if (simulation.cycle % 4 === 0) B.sendEv({ t: 'revCh', to: near.id, p: Math.min(1, +revChannel.toFixed(2)) }, near.id);
        if (revChannel >= 1) {
          revChannel = 0;
          revChannelTarget = null;
          near.downed = false;
          const st = ensureStat(S.id, S.name, S.team || null);
          if (st) st.revives++;
          sendStatDelta(true);
          B.sendEv({ t: 'revOk', to: near.id, by: S.id, byName: S.name });
          pushKillFeed(S.name, 'Revive', near.name, 'revive', true);
        }
      } else {
        revChannel = 0;
        revChannelTarget = null;
      }
    }
  };

  const onSlowTick = () => {
    if (!B || !B.S.inGame || B.S.solo || !B.hasPeers() || matchEnded) return;
    const S = B.S;
    syncStatsFromPeers();
    sendStatDelta(false);
    updateSpecBar();
    if (isInStaging()) {
      if (S.isHost) checkAllStagingReady();
      return;
    }

    if (S.isHost) {
      const mode = S.room.mode || 'coop';
      const totalWaves = getSettings().bossWaves || BOSS_RUSH_TOTAL_WAVES;
      if (mode === 'pvp_arena' || mode === 'tdm') {
        checkArenaScoreWinner();
        // Periodic arena supply drops
        if (B.now() - (S.lastArenaDropAt || 0) > 18000 && typeof powerUps !== 'undefined' && typeof powerUp !== 'undefined' && powerUp.length < 8) {
          S.lastArenaDropAt = B.now();
          const dropPt = pickSafeRespawn(mode, null);
          const kind = ['heal', 'ammo', 'tech', 'gun'][Math.floor(Math.random() * 4)];
          try { powerUps.directSpawn(dropPt.x, dropPt.y - 80, kind, true); } catch (e) {}
        }
      } else if (mode === 'los') {
        checkLosWinner();
      } else if (mode === 'boss_rush' && S.bossRushWave > 0 && !S.bossRushCleared && !S.loading) {
        const anyBoss = typeof mob !== 'undefined' && mob.some((mo) => mo && mo.alive && !mo.isGhost && !mo._local && !mo.isMobBullet && mo.isBoss);
        if (!anyBoss) {
          if (!S.bossRushCooldownAt) {
            S.bossRushCooldownAt = B.now();
            if (S.bossRushWave >= totalWaves) {
              S.bossRushCleared = true;
              triggerEndMatch('Boss Rush Victory!', 'All ' + totalWaves + ' boss waves cleared', true);
              return;
            }
            B.say('Wave ' + S.bossRushWave + ' cleared! Supplies dropped.');
            if (typeof powerUps !== 'undefined') {
              try {
                powerUps.directSpawn(m.pos.x - 40, m.pos.y - 80, 'heal', true);
                powerUps.directSpawn(m.pos.x + 40, m.pos.y - 80, 'ammo', true);
                powerUps.directSpawn(m.pos.x, m.pos.y - 110, (S.bossRushWave % 2) ? 'tech' : 'gun', true);
              } catch (e) {}
            }
          } else if (B.now() - S.bossRushCooldownAt > 3600) {
            S.bossRushCooldownAt = 0;
            spawnBossRushWave(S.bossRushWave + 1);
          }
        } else {
          S.bossRushCooldownAt = 0;
        }
      }
    }
  };

  // ---- Screen-space overlays (Downed indicators, Kill Feed, Scoreboard, Built-in MP Minimap) ----
  const drawWorldSpace = () => {
    if (!B || !B.S.inGame || B.S.solo || !B.hasPeers() || typeof ctx === 'undefined') return;
    const S = B.S;
    // Draw team circle around local player in TDM
    if (S.room.mode === 'tdm' && S.team && !S.dead && m.alive) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(m.pos.x, m.pos.y, 44, 0, TAU);
      ctx.strokeStyle = S.team === 'red' ? 'rgba(239,68,68,0.65)' : 'rgba(59,130,246,0.65)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }
    // Draw revive progress ring around local downed player
    if (S.downed && !S.dead) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(m.pos.x, m.pos.y, REVIVE_RADIUS, 0, TAU);
      ctx.strokeStyle = 'rgba(245,158,11,0.55)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
      if (S.revProg > 0) {
        ctx.beginPath();
        ctx.arc(m.pos.x, m.pos.y, 42, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, S.revProg));
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 5;
        ctx.stroke();
      }
      ctx.restore();
    }
    // Draw world revive ring on knocked-down teammates + revChannel progress
    for (const p of B.openPeers()) {
      if (!p.downed || p.dead || p.lc !== B.LC() || !p.cur) continue;
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.cur.x, p.cur.y, REVIVE_RADIUS, 0, TAU);
      ctx.strokeStyle = 'rgba(239,68,68,0.55)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
      if (revChannelTarget === p.id && revChannel > 0) {
        ctx.beginPath();
        ctx.arc(p.cur.x, p.cur.y, 44, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, revChannel));
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 5;
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  const worldToScreen = (wx, wy) => {
    const W = canvas.width;
    const H = canvas.height;
    const zoom = (typeof simulation !== 'undefined' && Number.isFinite(simulation.zoom)) ? simulation.zoom : 1;
    const edge = (typeof simulation !== 'undefined' && Number.isFinite(simulation.edgeZoomOutSmooth)) ? simulation.edgeZoomOutSmooth : 1;
    const scale = zoom / (edge || 1);
    const sx = canvas.width2 + (wx + m.transX - canvas.width2) * scale;
    const sy = canvas.height2 + (wy + m.transY - canvas.height2) * scale;
    return { x: sx, y: sy, onScreen: sx >= 24 && sx <= W - 24 && sy >= 24 && sy <= H - 24 };
  };

  const drawMinimap = (W, H) => {
    const posSrc = (typeof m !== 'undefined' && m && m.pos && Number.isFinite(m.pos.x) && Number.isFinite(m.pos.y))
      ? m.pos
      : (typeof player !== 'undefined' && player && player.position && Number.isFinite(player.position.x) && Number.isFinite(player.position.y)
        ? player.position
        : null);
    if (!posSrc) return;
    const S = B.S;
    const SIZE = 168;
    const PAD = 16;
    const x0 = W - SIZE - PAD;
    const y0 = H - SIZE - PAD;
    const cx = x0 + SIZE / 2;
    const cy = y0 + SIZE / 2;
    const px = posSrc.x;
    const py = posSrc.y;
    const sc = 0.055;
    const halfWorld = SIZE / 2 / sc;
    const tx = (x) => cx + (x - px) * sc;
    const ty = (y) => cy + (y - py) * sc;
    const vis = (bd) => bd && (!bd.bounds || !bd.bounds.min || !bd.bounds.max || !(bd.bounds.max.x < px - halfWorld || bd.bounds.min.x > px + halfWorld || bd.bounds.max.y < py - halfWorld || bd.bounds.min.y > py + halfWorld));

    ctx.save();
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x0, y0, SIZE, SIZE, 6) : ctx.rect(x0, y0, SIZE, SIZE);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x0 + 1, y0 + 1, SIZE - 2, SIZE - 2, 5) : ctx.rect(x0 + 1, y0 + 1, SIZE - 2, SIZE - 2);
    ctx.clip();

    const appendVerts = (verts) => {
      if (!Array.isArray(verts) || verts.length < 3) return false;
      for (let k = 0; k < verts.length; k++) {
        if (!verts[k] || !Number.isFinite(verts[k].x) || !Number.isFinite(verts[k].y)) return false;
      }
      ctx.moveTo(tx(verts[0].x), ty(verts[0].y));
      for (let j = 1; j < verts.length; j++) ctx.lineTo(tx(verts[j].x), ty(verts[j].y));
      ctx.closePath();
      return true;
    };
    const drawBodies = (arr, fill) => {
      if (!Array.isArray(arr) || !arr.length) return;
      ctx.beginPath();
      let hasPath = false;
      for (let i = 0; i < arr.length; i++) {
        const bd = arr[i];
        if (!vis(bd)) continue;
        if (Array.isArray(bd.parts) && bd.parts.length > 1) {
          for (let pi = 1; pi < bd.parts.length; pi++) {
            if (bd.parts[pi] && appendVerts(bd.parts[pi].vertices)) hasPath = true;
          }
        } else if (appendVerts(bd.vertices)) {
          hasPath = true;
        }
      }
      if (!hasPath) return;
      ctx.fillStyle = fill;
      ctx.fill();
    };

    if (typeof map !== 'undefined') drawBodies(map, '#475569');
    if (typeof body !== 'undefined') drawBodies(body, '#94a3b8');

    // Powerups
    if (typeof powerUp !== 'undefined' && Array.isArray(powerUp)) {
      for (let i = 0; i < powerUp.length; i++) {
        const p = powerUp[i];
        if (!p || !p.position || !Number.isFinite(p.position.x) || !Number.isFinite(p.position.y)) continue;
        ctx.beginPath();
        ctx.arc(tx(p.position.x), ty(p.position.y), 2.5, 0, TAU);
        ctx.fillStyle = p.color || '#38bdf8';
        ctx.fill();
      }
    }

    // Enemies / bosses
    if (typeof mob !== 'undefined' && Array.isArray(mob)) {
      for (let i = 0; i < mob.length; i++) {
        const mb = mob[i];
        if (!mb || !mb.alive || mb.isGhost || mb._local || mb.isMobBullet || !mb.position) continue;
        if (!Number.isFinite(mb.position.x) || !Number.isFinite(mb.position.y)) continue;
        ctx.beginPath();
        ctx.arc(tx(mb.position.x), ty(mb.position.y), Math.max(mb.isBoss ? 4.5 : 2.3, (mb.radius || 20) * sc), 0, TAU);
        ctx.fillStyle = mb.isBoss ? '#f43f5e' : '#ef4444';
        ctx.fill();
      }
    }

    // Exit marker inside radar
    if (typeof level !== 'undefined' && level.exit && Number.isFinite(level.exit.x) && Number.isFinite(level.exit.y)) {
      const ex = tx(level.exit.x + 50);
      const ey = ty(level.exit.y);
      ctx.beginPath();
      ctx.arc(ex, ey, 5, 0, TAU);
      ctx.fillStyle = '#0ea5e9';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }

    // In-radar teammates
    const offscreenPeers = [];
    for (const p of B.openPeers()) {
      if (!p.hello || p.dead || p.lc !== B.LC() || !p.cur || !Number.isFinite(p.cur.x)) continue;
      const mx = tx(p.cur.x);
      const my = ty(p.cur.y);
      if (mx >= x0 + 6 && mx <= x0 + SIZE - 6 && my >= y0 + 6 && my <= y0 + SIZE - 6) {
        const col = p.downed ? '#f59e0b' : (S.room.mode === 'tdm' ? (p.team === 'red' ? '#ef4444' : '#3b82f6') : '#22c55e');
        ctx.beginPath();
        ctx.arc(mx, my, 4, 0, TAU);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = '#0f172a';
        ctx.stroke();
      } else {
        offscreenPeers.push({ p, ang: Math.atan2(p.cur.y - py, p.cur.x - px) });
      }
    }

    // Local player arrow
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(m.angle);
    ctx.beginPath();
    ctx.moveTo(6.5, 0);
    ctx.lineTo(-4.5, -4);
    ctx.lineTo(-4.5, 4);
    ctx.closePath();
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.restore();
    ctx.restore(); // end clip

    // Offscreen exit arrow on minimap border
    if (typeof level !== 'undefined' && level.exit && Number.isFinite(level.exit.x) && Number.isFinite(level.exit.y)) {
      const ex = tx(level.exit.x + 50);
      const ey = ty(level.exit.y);
      if (ex < x0 + 6 || ex > x0 + SIZE - 6 || ey < y0 + 6 || ey > y0 + SIZE - 6) {
        const ang = Math.atan2(level.exit.y - py, (level.exit.x + 50) - px);
        const ax = Math.max(x0 + 7, Math.min(x0 + SIZE - 7, cx + Math.cos(ang) * (SIZE * 0.47)));
        const ay = Math.max(y0 + 7, Math.min(y0 + SIZE - 7, cy + Math.sin(ang) * (SIZE * 0.47)));
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(6, 0); ctx.lineTo(-4, -3.8); ctx.lineTo(-4, 3.8); ctx.closePath();
        ctx.fillStyle = '#38bdf8';
        ctx.fill();
        ctx.restore();
      }
    }

    // Offscreen teammate arrows on minimap border
    for (const { p, ang } of offscreenPeers) {
      const col = p.downed ? '#f59e0b' : (S.room.mode === 'tdm' ? (p.team === 'red' ? '#ef4444' : '#3b82f6') : '#22c55e');
      const ax = Math.max(x0 + 7, Math.min(x0 + SIZE - 7, cx + Math.cos(ang) * (SIZE * 0.47)));
      const ay = Math.max(y0 + 7, Math.min(y0 + SIZE - 7, cy + Math.sin(ang) * (SIZE * 0.47)));
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(6.5, 0); ctx.lineTo(-4.5, -4); ctx.lineTo(-4.5, 4); ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  };

  const drawDownedIndicators = (W, H) => {
    for (const p of B.openPeers()) {
      // ONLY show while knocked down (never alive, never fully spectating)
      if (!p.hello || !p.downed || p.dead || p.lc !== B.LC() || !p.cur || !Number.isFinite(p.cur.x)) continue;
      const sc = worldToScreen(p.cur.x, p.cur.y - 52);
      const sec = Math.max(0, Math.ceil(p.downedLeft || 0));
      const label = `${p.name} · ${sec}s`;

      ctx.save();
      ctx.font = 'bold 12px Arial, sans-serif';
      const tw = ctx.measureText(label).width;
      const bw = tw + 18;
      const bh = 22;
      const px = Math.max(bw / 2 + 12, Math.min(W - bw / 2 - 12, sc.x));
      const py = Math.max(bh + 14, Math.min(H - bh - 14, sc.y));

      ctx.fillStyle = 'rgba(127, 29, 29, 0.92)';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(px - bw / 2, py - bh / 2, bw, bh, 4) : ctx.rect(px - bw / 2, py - bh / 2, bw, bh);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef3c7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, px, py);

      if (!sc.onScreen) {
        const ang = Math.atan2(sc.y - H / 2, sc.x - W / 2);
        ctx.translate(px + Math.cos(ang) * (bw / 2 + 10), py + Math.sin(ang) * (bh / 2 + 10));
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(6, 0); ctx.lineTo(-4, -4); ctx.lineTo(-4, 4); ctx.closePath();
        ctx.fillStyle = '#fbbf24';
        ctx.fill();
      }
      ctx.restore();
    }
  };

  const drawKillFeed = (W) => {
    const nowT = performance.now();
    for (let i = KF.length - 1; i >= 0; i--) {
      if (nowT - KF[i].born > 6500) KF.splice(i, 1);
    }
    if (!KF.length) return;
    ctx.save();
    ctx.font = '600 12px Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    let y = 18;
    for (let i = 0; i < KF.length; i++) {
      const e = KF[i];
      const age = nowT - e.born;
      const alpha = age > 5500 ? Math.max(0, (6500 - age) / 1000) : 1;
      const txt = `${e.killer} [${e.weapon}] ${e.victim}`;
      const w = ctx.measureText(txt).width + 18;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(W - 16 - w, y, w, 22, 4) : ctx.rect(W - 16 - w, y, w, 22);
      ctx.fill();
      ctx.fillStyle = e.kind === 'pvp' ? '#fca5a5' : (e.kind === 'revive' ? '#86efac' : (e.kind === 'down' ? '#fde68a' : '#f1f5f9'));
      ctx.fillText(txt, W - 24, y + 11);
      y += 26;
    }
    ctx.restore();
  };

  const drawModeScoreboard = (W) => {
    const S = B.S;
    const mode = S.room.mode || 'coop';
    const sHud = getStagingHudState();
    if (sHud) {
      const hdr = `STAGING ARMORY · Weapons ${sHud.counts.gun}/${sHud.limits.gunPicks} · Field ${sHud.counts.field}/${sHud.limits.fieldPicks} · Tech ${sHud.counts.tech}/${sHud.limits.techPicks} · Ready ${sHud.readyCount}/${sHud.totalCount}${sHud.localReady ? ' (READY)' : ''}`;
      ctx.save();
      ctx.font = 'bold 13px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const w = ctx.measureText(hdr).width + 28;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(W / 2 - w / 2, 10, w, 28, 5) : ctx.rect(W / 2 - w / 2, 10, w, 28);
      ctx.fill();
      ctx.strokeStyle = sHud.localReady ? '#10b981' : '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(hdr, W / 2, 24);
      ctx.restore();
      return;
    }

    if (mode === 'coop') return;
    const set = getSettings();
    const modeCfg = getMode();

    if (mode === 'tdm') {
      let red = 0, blue = 0;
      for (const st of STATS.values()) {
        const tm = st.team || (S.room.teams && S.room.teams[st.id]);
        if (tm === 'red') red += st.kills | 0;
        else if (tm === 'blue') blue += st.kills | 0;
      }
      const limit = modeCfg.scoreLimit || 15;
      const matchSec = set.matchSeconds || ARENA_MATCH_SECONDS;
      const rem = Math.max(0, Math.ceil(matchSec - (Date.now() - matchStartedAt) / 1000));
      const clockStr = `${Math.floor(rem / 60)}:${String(rem % 60).padStart(2, '0')}`;
      const cx = W / 2;

      ctx.save();
      // Center frame
      ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(cx - 178, 8, 356, 44, 6) : ctx.rect(cx - 178, 8, 356, 44);
      ctx.fill();
      ctx.stroke();

      // Red squad block (left)
      ctx.fillStyle = red > blue ? 'rgba(220, 38, 38, 0.92)' : 'rgba(153, 27, 27, 0.85)';
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(cx - 174, 12, 108, 36, 4) : ctx.rect(cx - 174, 12, 108, 36);
      ctx.fill();
      if (S.team === 'red') {
        ctx.strokeStyle = '#fca5a5';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Blue squad block (right)
      ctx.fillStyle = blue > red ? 'rgba(37, 99, 235, 0.92)' : 'rgba(30, 64, 175, 0.85)';
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(cx + 66, 12, 108, 36, 4) : ctx.rect(cx + 66, 12, 108, 36);
      ctx.fill();
      if (S.team === 'blue') {
        ctx.strokeStyle = '#93c5fd';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fee2e2';
      ctx.font = '700 11px Arial, sans-serif';
      ctx.fillText(red > blue ? '★ RED' : 'RED', cx - 164, 24);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 20px Arial, sans-serif';
      ctx.fillText(String(red), cx - 76, 30);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#dbeafe';
      ctx.font = '700 11px Arial, sans-serif';
      ctx.fillText(blue > red ? 'BLUE ★' : 'BLUE', cx + 164, 24);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 20px Arial, sans-serif';
      ctx.fillText(String(blue), cx + 76, 30);

      // Center target + clock + progress tug bar
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 14px Arial, sans-serif';
      ctx.fillText(clockStr, cx, 22);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 10.5px Arial, sans-serif';
      ctx.fillText(`FIRST TO ${limit}`, cx, 35);

      const totalKills = Math.max(1, red + blue);
      const redPct = (red + blue) === 0 ? 0.5 : (red / totalKills);
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(cx - 56, 43, 112, 4);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(cx - 56, 43, 112 * redPct, 4);

      ctx.restore();
      return;
    }

    let text = '';
    if (mode === 'pvp_arena') {
      const rem = Math.max(0, Math.ceil((set.matchSeconds || ARENA_MATCH_SECONDS) - (Date.now() - matchStartedAt) / 1000));
      const myKills = (STATS.get(S.id) && STATS.get(S.id).kills) | 0;
      const leader = B.CORE.computeMatchPlacements([...STATS.values()], 'pvp_arena')[0];
      text = `PvP Arena · First to ${modeCfg.scoreLimit || 10} · You: ${myKills} · Lead: ${leader ? leader.name + ' (' + leader.kills + ')' : '0'} · ${Math.floor(rem / 60)}:${String(rem % 60).padStart(2, '0')}`;
    } else if (mode === 'boss_rush') {
      const totalW = set.bossWaves || BOSS_RUSH_TOTAL_WAVES;
      text = `Boss Rush · Wave ${Math.max(1, S.bossRushWave | 0)} / ${totalW}`;
    } else if (mode === 'race') {
      const parts = [{ name: S.name, x: Math.round(m.pos.x) }, ...B.openPeers().map((p) => ({ name: p.name, x: p.cur ? Math.round(p.cur.x) : 0 }))]
        .sort((a, b) => b.x - a.x)
        .slice(0, 4)
        .map((x, idx) => `#${idx + 1} ${x.name}`);
      text = `Level Race · ${parts.join('  |  ')}`;
    } else if (mode === 'los') {
      let aliveCount = (!S.dead && m.alive) ? 1 : 0;
      for (const p of B.openPeers()) if (p.hello && p.alive && !p.dead) aliveCount++;
      const zoneW = (typeof level !== 'undefined' && level.mpLosZone) ? Math.round(level.mpLosZone.maxX - level.mpLosZone.minX) : 0;
      text = `Last One Standing · ${aliveCount} Alive` + (zoneW > 0 ? ` · Zone ${zoneW}px` : '');
    }
    if (!text) return;
    ctx.save();
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + 24;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(W / 2 - w / 2, 10, w, 26, 5) : ctx.rect(W / 2 - w / 2, 10, w, 26);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(text, W / 2, 23);
    ctx.restore();
  };

  const drawTabScoreboard = (W, H) => {
    if (!tabHeld) return;
    const S = B.S;
    const mode = S.room.mode || 'coop';
    const rows = B.CORE.computeMatchPlacements([...STATS.values()], mode);
    if (!rows.length) return;
    const w = Math.min(540, W - 40);
    const rowH = 26;
    const h = 58 + rows.length * rowH;
    const x0 = W / 2 - w / 2;
    const y0 = Math.max(66, H * 0.22);

    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x0, y0, w, h, 8) : ctx.rect(x0, y0, w, h);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 14px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(getMode().label + ' — Live Standings', x0 + 16, y0 + 22);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 11px Arial, sans-serif';
    ctx.fillText('PLAYER', x0 + 16, y0 + 44);
    if (mode === 'tdm') ctx.fillText('TEAM', x0 + 200, y0 + 44);
    ctx.textAlign = 'right';
    ctx.fillText('KILLS', x0 + w - 160, y0 + 44);
    ctx.fillText('DEATHS', x0 + w - 90, y0 + 44);
    ctx.fillText('DMG', x0 + w - 18, y0 + 44);

    let ry = y0 + 66;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r.id === S.id) {
        ctx.fillStyle = 'rgba(14, 165, 233, 0.16)';
        ctx.fillRect(x0 + 8, ry - 14, w - 16, rowH - 2);
      }
      ctx.textAlign = 'left';
      ctx.fillStyle = '#f8fafc';
      ctx.font = r.id === S.id ? '700 12.5px Arial, sans-serif' : '600 12.5px Arial, sans-serif';
      ctx.fillText(`${i + 1}. ${r.name}`, x0 + 16, ry);
      if (mode === 'tdm') {
        ctx.fillStyle = r.team === 'red' ? '#f87171' : '#60a5fa';
        ctx.fillText((r.team || '-').toUpperCase(), x0 + 200, ry);
      }
      ctx.textAlign = 'right';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(String(r.kills | 0), x0 + w - 160, ry);
      ctx.fillText(String(r.deaths | 0), x0 + w - 90, ry);
      ctx.fillText(String(Math.round(r.dmg || 0)), x0 + w - 18, ry);
      ry += rowH;
    }
    ctx.restore();
  };

  const drawScreenOverlay = () => {
    if (!B || !B.S.inGame || B.S.solo || !B.hasPeers() || typeof ctx === 'undefined' || typeof canvas === 'undefined') return;
    const W = canvas.width;
    const H = canvas.height;
    const uiActive = !!(window.ngonUI && typeof window.ngonUI.isActive === 'function' && window.ngonUI.isActive());
    if (!uiActive) {
      drawModeScoreboard(W);
      drawKillFeed(W);
      drawTabScoreboard(W, H);
    }
    drawDownedIndicators(W, H);
    if (!uiActive) {
      drawMinimap(W, H);
    }
  };

  // ---- Post-game Stats Modal ----
  const hideStatsModal = () => {
    if (statsOverlay) { statsOverlay.remove(); statsOverlay = null; }
  };

  const showStatsModal = (payload) => {
    hideStatsModal();
    if (!payload) return;
    const ov = document.createElement('div');
    ov.id = 'mp-stats-modal';
    ov.style.cssText = 'position:fixed;inset:0;z-index:2147482000;background:rgba(15,23,42,.72);display:flex;align-items:center;justify-content:center;font:14px/1.4 Arial,Helvetica,sans-serif;padding:16px';
    for (const ev of ['keydown', 'keyup', 'keypress', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'wheel', 'click']) ov.addEventListener(ev, (e) => e.stopPropagation());

    const card = document.createElement('div');
    card.style.cssText = 'width:min(680px,100%);background:#0f172a;color:#f8fafc;border:1.5px solid #334155;border-radius:10px;padding:20px;box-shadow:0 20px 50px rgba(0,0,0,.5);font-variant-numeric:tabular-nums';
    const modeObj = B ? B.CORE.getModeConfig(payload.mode) : { label: payload.mode };

    const hdr = document.createElement('div');
    hdr.style.cssText = 'display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:6px';
    const h2 = document.createElement('h2');
    h2.textContent = payload.title || 'Match Summary';
    h2.style.cssText = 'margin:0;font-size:20px;font-weight:700;color:#f8fafc';
    const meta = document.createElement('span');
    const sec = payload.durationSec | 0;
    meta.textContent = `${modeObj.label} · ${Math.floor(sec / 60)}m ${sec % 60}s`;
    meta.style.cssText = 'font-size:12px;color:#94a3b8';
    hdr.append(h2, meta);
    card.appendChild(hdr);

    if (payload.subtitle) {
      const sub = document.createElement('div');
      sub.textContent = payload.subtitle;
      sub.style.cssText = 'color:#cbd5e1;font-size:13px;margin-bottom:14px';
      card.appendChild(sub);
    }

    const tbl = document.createElement('table');
    tbl.style.cssText = 'width:100%;border-collapse:collapse;margin-bottom:16px;font-size:13px';
    const thead = document.createElement('thead');
    thead.innerHTML = `<tr style="border-bottom:1px solid #334155;color:#94a3b8;text-align:left">
      <th style="padding:7px 8px">#</th>
      <th style="padding:7px 8px">Player</th>
      ${payload.mode === 'tdm' ? '<th style="padding:7px 8px">Team</th>' : ''}
      <th style="padding:7px 8px;text-align:right">Kills</th>
      <th style="padding:7px 8px;text-align:right">Damage</th>
      <th style="padding:7px 8px;text-align:right">Downs</th>
      <th style="padding:7px 8px;text-align:right">Revives</th>
    </tr>`;
    tbl.appendChild(thead);

    const tbody = document.createElement('tbody');
    const rows = Array.isArray(payload.rows) ? payload.rows : [];
    rows.forEach((r, idx) => {
      const tr = document.createElement('tr');
      tr.style.cssText = 'border-bottom:1px solid #1e293b;' + (idx === 0 ? 'background:rgba(14,165,233,.12)' : '');
      const tmCell = payload.mode === 'tdm' ? `<td style="padding:7px 8px;color:${r.team === 'red' ? '#f87171' : '#60a5fa'};font-weight:600">${esc(r.team || '-')}</td>` : '';
      tr.innerHTML = `<td style="padding:7px 8px;color:#94a3b8">${idx + 1}</td>
        <td style="padding:7px 8px;font-weight:700">${esc(r.name)}</td>
        ${tmCell}
        <td style="padding:7px 8px;text-align:right">${r.kills | 0}</td>
        <td style="padding:7px 8px;text-align:right">${Math.round(r.dmg || 0)}</td>
        <td style="padding:7px 8px;text-align:right">${r.deaths | 0}</td>
        <td style="padding:7px 8px;text-align:right">${r.revives | 0}</td>`;
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    card.appendChild(tbl);

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:10px;justify-content:flex-end';
    const bTitle = document.createElement('button');
    bTitle.textContent = 'Return to Title';
    bTitle.style.cssText = 'background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:6px;padding:8px 16px;font:600 13px Arial,sans-serif;cursor:pointer';
    bTitle.onclick = () => {
      hideStatsModal();
      if (B) {
        if (B.S.isHost && B.hasPeers()) B.sendEv({ t: 'end', by: B.S.baseName });
        B.exitToTitle();
      }
    };
    actions.appendChild(bTitle);

    if (B && B.S.isHost) {
      const bAgain = document.createElement('button');
      bAgain.textContent = 'Play Again';
      bAgain.style.cssText = 'background:#0891b2;color:#fff;border:1px solid #0e7490;border-radius:6px;padding:8px 16px;font:600 13px Arial,sans-serif;cursor:pointer';
      bAgain.onclick = () => {
        hideStatsModal();
        B.exitToTitle();
        setTimeout(() => { try { simulation.startGame(); } catch (e) {} }, 180);
      };
      actions.appendChild(bAgain);
    }

    card.appendChild(actions);
    ov.appendChild(card);
    document.body.appendChild(ov);
    statsOverlay = ov;
    try { document.exitPointerLock && document.exitPointerLock(); } catch (e) {}
  };

  // ---- Host-only chat commands ----
  const findPeerByQuery = (qStr) => {
    if (!B || !qStr) return null;
    const low = qStr.toLowerCase();
    for (const p of B.openPeers()) if (p.name.toLowerCase() === low) return p;
    for (const p of B.openPeers()) if (p.name.toLowerCase().includes(low)) return p;
    return null;
  };

  const handleCommand = (rawText) => {
    if (!B) return false;
    const parsed = B.CORE.parseChatCommand(rawText);
    if (!parsed) return false;
    const S = B.S;
    if (!S.isHost && B.hasPeers()) {
      B.say('Host-only: only the match host can run chat commands.');
      return true;
    }
    const { cmd, args } = parsed;
    if (cmd === 'help') {
      B.say('Commands: /tp <name|all>, /seed <val>, /kick <name>, /heal [name], /revive [name], /mode <coop|pvp|tdm|boss|race|los>, /pvp <on|off>, /end');
      return true;
    }
    if (cmd === 'tp') {
      if (!args.length) { B.say('Usage: /tp <name|all> or /tp <from> <to>'); return true; }
      if (args[0].toLowerCase() === 'all') {
        B.sendEv({ t: 'tp', x: m.pos.x, y: m.pos.y });
        B.say('Teleported all players to you.');
        return true;
      }
      if (args.length >= 2) {
        const pA = args[0].toLowerCase() === S.name.toLowerCase() ? { isHost: true, pos: m.pos } : findPeerByQuery(args[0]);
        const pB = args[1].toLowerCase() === S.name.toLowerCase() ? { isHost: true, pos: m.pos } : findPeerByQuery(args[1]);
        const dst = pB && (pB.pos || (pB.cur && { x: pB.cur.x, y: pB.cur.y }));
        if (!pA || !dst) { B.say('Player not found.'); return true; }
        if (pA.isHost) {
          Matter.Body.setPosition(player, dst);
          m.pos.x = dst.x; m.pos.y = dst.y;
        } else {
          B.sendEv({ t: 'tp', x: dst.x, y: dst.y }, pA.id);
        }
        B.say('Teleported ' + args[0] + ' to ' + args[1]);
        return true;
      }
      const p = findPeerByQuery(args[0]);
      if (!p || !p.cur) { B.say('Player not found: ' + args[0]); return true; }
      Matter.Body.setPosition(player, { x: p.cur.x, y: p.cur.y });
      Matter.Body.setVelocity(player, { x: 0, y: 0 });
      m.pos.x = p.cur.x; m.pos.y = p.cur.y;
      B.say('Teleported to ' + p.name);
      return true;
    }
    if (cmd === 'seed') {
      const val = args.join(' ').trim();
      if (!val) { B.say('Usage: /seed <value>'); return true; }
      B.setSeed(val);
      B.sendEv({ t: 'seed', seed: val });
      B.say('Seed set to ' + val + (S.inGame ? ' (applies next run)' : ''));
      return true;
    }
    if (cmd === 'kick') {
      const p = findPeerByQuery(args.join(' '));
      if (!p) { B.say('Player not found.'); return true; }
      B.sendEv({ t: 'kicked', reason: 'Removed by the host.' }, p.id);
      setTimeout(() => B.kickPeer(p.id), 120);
      B.say('Kicked ' + p.name);
      return true;
    }
    if (cmd === 'heal') {
      const q = args.join(' ');
      if (!q || q.toLowerCase() === 'all') {
        m.health = m.maxHealth; m.displayHealth && m.displayHealth();
        B.sendEv({ t: 'hcmd', op: 'heal' });
        B.say('Healed all players.');
      } else if (q.toLowerCase() === S.name.toLowerCase()) {
        m.health = m.maxHealth; m.displayHealth && m.displayHealth();
        B.say('Healed ' + S.name);
      } else {
        const p = findPeerByQuery(q);
        if (!p) { B.say('Player not found.'); return true; }
        B.sendEv({ t: 'hcmd', op: 'heal' }, p.id);
        B.say('Healed ' + p.name);
      }
      return true;
    }
    if (cmd === 'revive') {
      const q = args.join(' ');
      const revSelf = () => { if (S.downed) wakeFromDowned(S.name); if (S.dead) B.revive(); };
      if (!q || q.toLowerCase() === 'all') {
        revSelf();
        B.sendEv({ t: 'hcmd', op: 'revive' });
        B.say('Revived all players.');
      } else if (q.toLowerCase() === S.name.toLowerCase()) {
        revSelf();
      } else {
        const p = findPeerByQuery(q);
        if (!p) { B.say('Player not found.'); return true; }
        B.sendEv({ t: 'hcmd', op: 'revive' }, p.id);
        B.say('Revived ' + p.name);
      }
      return true;
    }
    if (cmd === 'mode') {
      const mArg = (args[0] || '').toLowerCase();
      const aliases = { coop: 'coop' }; // Other modes temporarily hidden: pvp_arena, tdm, boss_rush, race, los
      const target = aliases[mArg];
      if (!target) { B.say('Modes: coop (other modes temporarily disabled)'); return true; }
      S.room.mode = target;
      S.pvp = B.CORE.getModeConfig(target).pvp;
      if (target === 'tdm') assignTeams();
      B.sendRoom();
      B.ui.refresh();
      B.say('Mode set to ' + B.CORE.getModeConfig(target).label + (S.inGame ? ' (takes full effect next match)' : ''));
      return true;
    }
    if (cmd === 'pvp') {
      const v = (args[0] || '').toLowerCase();
      S.pvp = v === 'on' || v === '1' || v === 'true';
      B.sendRoom();
      B.ui.refresh();
      B.say('PvP ' + (S.pvp ? 'enabled' : 'disabled'));
      return true;
    }
    if (cmd === 'end') {
      triggerEndMatch('Match Ended', 'Ended by host', true);
      return true;
    }
    B.say('Unknown command: /' + cmd + ' (type /help)');
    return true;
  };

  // ---- Network handlers registered on B.H ----
  const registerHandlers = (bridge) => {
    B = bridge;
    const H = B.H;
    const S = B.S;

    H.kf = (p, d) => {
      if (!S.peers.has(p.id)) return;
      pushKillFeed(d.k || p.name, d.w || 'attack', d.v || 'target', d.kd || 'mob', false);
    };
    H.stat = (p, d) => {
      if (!S.peers.has(p.id) || !d || !d.d) return;
      const st = ensureStat(p.id, p.name, p.team || (S.room.teams && S.room.teams[p.id]) || null);
      if (!st) return;
      const s = d.d;
      if (Number.isFinite(s.dmg)) st.dmg = Math.max(st.dmg, s.dmg);
      if (Number.isFinite(s.kills)) st.kills = Math.max(st.kills, s.kills | 0);
      if (Number.isFinite(s.deaths)) st.deaths = Math.max(st.deaths, s.deaths | 0);
      if (Number.isFinite(s.knocks)) st.knocks = Math.max(st.knocks, s.knocks | 0);
      if (Number.isFinite(s.revives)) st.revives = Math.max(st.revives, s.revives | 0);
      if (Number.isFinite(s.lc)) st.lc = s.lc | 0;
      if (Number.isFinite(s.fin) && s.fin > 0) st.finishedAt = s.fin;
      st.survived = s.surv === 1;
      if (S.isHost && !matchEnded && (S.room.mode === 'pvp_arena' || S.room.mode === 'tdm')) checkArenaScoreWinner();
    };
    H.pvpKill = (p, d) => {
      if (!S.peers.has(p.id)) return;
      const st = ensureStat(S.id, S.name, S.team || null);
      if (st) st.kills++;
      sendStatDelta(true);
      if (S.isHost && !matchEnded && (S.room.mode === 'pvp_arena' || S.room.mode === 'tdm')) checkArenaScoreWinner();
    };
    H.revCh = (p, d) => {
      if (!S.peers.has(p.id) || d.to !== S.id || !S.downed) return;
      S.revProg = Math.max(0, Math.min(1, Number(d.p) || 0));
    };
    H.revOk = (p, d) => {
      if (!S.peers.has(p.id)) return;
      if (d.to === S.id && S.downed) {
        wakeFromDowned(d.byName || p.name);
      } else {
        const tgt = S.peers.get(d.to);
        if (tgt) tgt.downed = false;
      }
    };
    H.wipeReq = () => {
      if (!S.isHost || matchEnded) return;
      triggerEndMatch('Run Ended', 'Entire squad went down.', true);
    };
    H.mstats = (p, d) => {
      if (!B.isHostPeer(p) || S.isHost) return;
      matchEnded = true;
      showStatsModal(d);
    };
    H.tp = (p, d) => {
      if (!B.isHostPeer(p) || !Number.isFinite(d.x) || !Number.isFinite(d.y)) return;
      try {
        Matter.Body.setPosition(player, { x: d.x, y: d.y });
        Matter.Body.setVelocity(player, { x: 0, y: 0 });
        m.pos.x = d.x; m.pos.y = d.y;
        m.immuneCycle = Math.max(m.immuneCycle || 0, m.cycle + 60);
        B.say('Teleported by ' + p.name);
      } catch (e) {}
    };
    H.kicked = (p, d) => {
      if (!B.isHostPeer(p)) return;
      B.exitToTitle();
      setTimeout(() => B.ui.notify('Disconnected', d.reason || 'Removed by host.'), 100);
    };
    H.hcmd = (p, d) => {
      if (!B.isHostPeer(p)) return;
      if (d.op === 'heal') {
        m.health = m.maxHealth; m.displayHealth && m.displayHealth();
        B.say('Healed by host');
      } else if (d.op === 'revive') {
        if (S.downed) wakeFromDowned(p.name);
        if (S.dead) B.revive();
      }
    };
    H.teamReq = (p, d) => {
      if (!S.isHost || !S.peers.has(p.id)) return;
      const t = d.team === 'blue' ? 'blue' : 'red';
      if (!S.room.teams) S.room.teams = {};
      S.room.teams[p.id] = t;
      p.team = t;
      B.sendRoom();
      B.ui.refresh();
    };
    H.brWave = (p, d) => {
      if (!B.isHostPeer(p)) return;
      S.bossRushWave = d.w | 0;
      const totalW = getSettings().bossWaves || BOSS_RUSH_TOTAL_WAVES;
      B.say('Boss Rush — Wave ' + S.bossRushWave + ' / ' + totalW);
    };
    H.stReady = (p, d) => {
      if (!S.peers.has(p.id)) return;
      const st = getStagingState();
      if (!st) return;
      st.readyPeers[p.id] = d.r === 1;
      if (S.isHost) checkAllStagingReady();
    };
    H.stGo = (p, d) => {
      if (!B.isHostPeer(p)) return;
      if (Number.isFinite(d.ts)) matchStartedAt = d.ts;
      launchFromStaging(true);
    };
    H.raceFin = (p, d) => {
      if (!S.peers.has(p.id)) return;
      const st = ensureStat(p.id, p.name, null);
      if (st) st.finishedAt = d.ts || Date.now();
      if (S.isHost && !matchEnded) {
        triggerEndMatch(p.name + ' Wins the Level Race!', 'Finished the course first', true);
      }
    };

    // Keyboard shortcuts: Spectator Cycling [Q]/[E], Staging [G], Scoreboard [Tab]
    window.addEventListener('keydown', (e) => {
      if (!B || !B.S.inGame || B.S.solo || !B.hasPeers() || matchEnded) return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.code === 'Tab') { e.preventDefault(); tabHeld = true; return; }
      if (B.S.dead) {
        if (e.code === 'KeyQ' || e.code === 'ArrowLeft') cycleSpectator(-1);
        else if (e.code === 'KeyE' || e.code === 'ArrowRight') cycleSpectator(1);
        return;
      }
      if (!e.repeat && (e.code === 'KeyG' || (typeof input !== 'undefined' && input.key && e.code === input.key.pickup))) {
        const st = getStagingState();
        if (st && st.active && !st.launched && !simulation.paused) {
          if (st.nearGate) { e.preventDefault(); toggleStagingReady(); }
          else if (st.nearPedestal) { e.preventDefault(); openPedestalModal(st.nearPedestal.kind); }
        }
      }
    }, true);
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Tab') tabHeld = false;
    }, true);

    // Track physics ticks cleanly
    Matter.Events.on(engine, 'beforeUpdate', onPhysicsTick);

    // Wrap simulation.drawCursor for crisp post-restore screen HUD overlay
    if (typeof simulation !== 'undefined' && typeof simulation.drawCursor === 'function' && !simulation.drawCursor._mpm) {
      const origCursor = simulation.drawCursor;
      const wCursor = function () {
        try { drawScreenOverlay(); } catch (e) {}
        return origCursor.apply(this, arguments);
      };
      wCursor._mpm = true;
      simulation.drawCursor = wCursor;
    }

    // Wrap b.bulletDraw (called inside world camera transform) for world-space rings
    if (typeof b !== 'undefined' && typeof b.bulletDraw === 'function' && !b.bulletDraw._mpm) {
      const origBD = b.bulletDraw;
      const wBD = function () {
        const r = origBD.apply(this, arguments);
        try { drawWorldSpace(); } catch (e) {}
        return r;
      };
      wBD._mpm = true;
      b.bulletDraw = wBD;
    }

    // Intercept spawn.winRun for Co-op / Race victory stats screen
    if (typeof spawn !== 'undefined' && typeof spawn.winRun === 'function' && !spawn.winRun._mpm) {
      const origWin = spawn.winRun;
      const wWin = function () {
        if (B && B.S.inGame && !B.S.solo && B.hasPeers() && !matchEnded) {
          const mode = B.S.room.mode || 'coop';
          if (mode === 'race') {
            const st = ensureStat(B.S.id, B.S.name, null);
            const ts = Date.now();
            if (st) st.finishedAt = ts;
            B.sendEv({ t: 'raceFin', ts });
            if (B.S.isHost) triggerEndMatch(B.S.name + ' Wins the Level Race!', 'Completed the seeded course first', true);
            return;
          }
          if (B.S.isHost) {
            triggerEndMatch('Run Victory!', 'Final encounter defeated', true);
            return;
          }
        }
        return origWin.apply(this, arguments);
      };
      wWin._mpm = true;
      spawn.winRun = wWin;
    }
  };

  const exportSyncState = () => {
    if (!B) return null;
    const S = B.S;
    const z = typeof level !== 'undefined' ? level.mpLosZone : null;
    const statsArr = [];
    for (const st of STATS.values()) {
      statsArr.push({ id: st.id, name: st.name, team: st.team || null, k: st.kills | 0, d: st.deaths | 0, dmg: Math.round(st.dmg || 0), surv: !!st.survived });
    }
    return {
      matchStartedAt,
      bossWave: S.bossRushWave | 0,
      stagingLaunched: !!(S.staging && S.staging.launched),
      readyPeers: S.staging ? { ...S.staging.readyPeers, [S.id]: !!S.staging.ready } : {},
      losMinX: z ? z.minX : null,
      losMaxX: z ? z.maxX : null,
      stats: statsArr,
    };
  };

  const applySyncState = (ms) => {
    if (!B || !ms || typeof ms !== 'object') return;
    if (Number.isFinite(ms.matchStartedAt) && ms.matchStartedAt > 0) matchStartedAt = ms.matchStartedAt;
    if (Number.isFinite(ms.bossWave)) B.S.bossRushWave = ms.bossWave | 0;
    const st = getStagingState();
    if (st) {
      if (ms.readyPeers && typeof ms.readyPeers === 'object') Object.assign(st.readyPeers, ms.readyPeers);
      if (ms.stagingLaunched && !st.launched) {
        launchFromStaging(true);
      }
    }
    if (typeof level !== 'undefined' && level.mpLosZone && Number.isFinite(ms.losMinX) && Number.isFinite(ms.losMaxX)) {
      level.mpLosZone.minX = ms.losMinX;
      level.mpLosZone.maxX = ms.losMaxX;
    }
    if (Array.isArray(ms.stats)) {
      for (const r of ms.stats) {
        if (!r || !r.id) continue;
        const entry = ensureStat(r.id, r.name, r.team);
        if (entry) {
          entry.kills = Math.max(entry.kills | 0, r.k | 0);
          entry.deaths = Math.max(entry.deaths | 0, r.d | 0);
          entry.dmg = Math.max(entry.dmg || 0, Number(r.dmg) || 0);
          entry.survived = r.surv !== false;
        }
      }
    }
  };

  window.ngonMPModes = {
    registerHandlers,
    resetMatchState,
    onPopulateLevels,
    onLevelStart,
    onSpawnHook,
    scaleAllHostMobs,
    onLocalDeath,
    onSlowTick,
    getSpectateTarget,
    cycleSpectator,
    updateSpecBar,
    toggleMyTeam,
    assignTeams,
    handleCommand,
    pushKillFeed,
    recordDamage,
    triggerEndMatch,
    hideStatsModal,
    getMode,
    getModeLabel: () => (B && B.CORE ? B.CORE.getModeConfig(B.S.room.mode || 'coop').label : 'Co-op'),
    STATS,
    hasMedicClass,
    isLocalDowned: () => !!(B && B.S && B.S.downed),
    getLastPvpWeapon: () => lastLocalPvpWeapon,
    getRecentPvpWeapon,
    setLastPvpWeapon,
    isInStaging,
    getStagingHudState,
    toggleStagingReady,
    launchFromStaging,
    openPedestalModal,
    closePedestalModal,
    pickSafeRespawn,
    exportSyncState,
    applySyncState,
    onLocalKill(mo, attackerName, weaponName, kind) {
      if (!B || !B.S.inGame || B.S.solo || !B.hasPeers()) return;
      const st = ensureStat(B.S.id, B.S.name, B.S.team || null);
      if (st) st.kills++;
      sendStatDelta(true);
      const vic = mo ? (mo.isBoss ? 'Boss' : 'Mob') : 'Opponent';
      pushKillFeed(attackerName || B.S.name, weaponName || currentGunName(), vic, kind || (mo && mo.isBoss ? 'boss' : 'mob'), true);
    },
    onRemoteMobKill(killerId, killerName, weaponName, mo) {
      if (!B || !B.S.inGame || B.S.solo || !B.hasPeers()) return;
      const st = ensureStat(killerId, killerName, B.S.room.teams && B.S.room.teams[killerId]);
      if (st) st.kills++;
      sendStatDelta(true);
      pushKillFeed(killerName || 'Teammate', weaponName || 'weapon', (mo && mo.isBoss) ? 'Boss' : 'Mob', (mo && mo.isBoss) ? 'boss' : 'mob', true);
    },
    onPvpKill(killerName, weaponName, victimName) {
      if (!B || !B.S.inGame || B.S.solo || !B.hasPeers()) return;
      const st = ensureStat(B.S.id, B.S.name, B.S.team || null);
      if (st) st.kills++;
      sendStatDelta(true);
      pushKillFeed(killerName || B.S.name, weaponName || currentGunName(), victimName || 'Player', 'pvp', true);
    },
  };
})();
