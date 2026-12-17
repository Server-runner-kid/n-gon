(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ngonModBalance = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

  const TAU = Math.PI * 2;

  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  /**
   * Selects chain-lightning targets starting from the primary ray-closest mob,
   * chaining up to maxJumps times with exponential damage falloff.
   */
  function pickChainTargets(origin, endPos, mobsList, opts) {
    const o = opts || {};
    const maxJumps = Math.max(1, (o.maxJumps | 0) || 3);
    const jumpRange = Math.max(60, Number(o.jumpRange) || 230);
    const hitTol = Math.max(8, Number(o.hitTol) || 18);
    const falloff = Math.max(0.4, Math.min(0.95, Number(o.falloff) || 0.78));
    const isBlocked = typeof o.isBlocked === 'function' ? o.isBlocked : () => false;

    let first = null;
    let firstScore = Infinity;
    for (let i = 0; i < mobsList.length; i++) {
      const mb = mobsList[i];
      if (!mb || !mb.alive || mb.isBadTarget || mb.isMobBullet || !mb.position) continue;
      const dSeg = segDist(mb.position.x, mb.position.y, origin.x, origin.y, endPos.x, endPos.y);
      if (dSeg > (mb.radius || 20) + hitTol) continue;
      const dist = Math.hypot(mb.position.x - origin.x, mb.position.y - origin.y);
      if (dist < firstScore) {
        firstScore = dist;
        first = mb;
      }
    }
    if (!first) return [];

    const out = [{ mob: first, from: origin, to: first.position, mult: 1, jump: 0 }];
    const seen = new Set([first]);
    let cur = first;

    for (let j = 1; j < maxJumps; j++) {
      let best = null;
      let bestDist = Infinity;
      for (let i = 0; i < mobsList.length; i++) {
        const mb = mobsList[i];
        if (!mb || !mb.alive || mb.isBadTarget || mb.isMobBullet || seen.has(mb) || !mb.position) continue;
        const d = Math.hypot(mb.position.x - cur.position.x, mb.position.y - cur.position.y);
        if (d <= jumpRange + (mb.radius || 0) && d < bestDist && !isBlocked(cur.position, mb.position)) {
          bestDist = d;
          best = mb;
        }
      }
      if (!best) break;
      seen.add(best);
      out.push({
        mob: best,
        from: cur.position,
        to: best.position,
        mult: Math.pow(falloff, j),
        jump: j,
      });
      cur = best;
    }
    return out;
  }

  /**
   * Computes balanced glaive damage after wall bounces (capped at +60%).
   */
  function computeGlaiveBounceDmg(baseDmg, bounces, hasElasticEdge) {
    const dmg = Math.max(0, Number(baseDmg) || 0);
    if (!hasElasticEdge || bounces <= 0) return dmg;
    const bonus = Math.min(0.6, Math.max(0, bounces | 0) * 0.12);
    return dmg * (1 + bonus);
  }

  /**
   * Computes secondary ice splinter velocities for Frost Lance's Brittle Fracture.
   */
  function computeCryoSplinters(hitPos, baseAngle, count, spread) {
    const n = Math.max(1, (count | 0) || 3);
    const arc = Number.isFinite(spread) ? spread : 0.44;
    const out = [];
    for (let i = 0; i < n; i++) {
      const frac = n === 1 ? 0 : (i / (n - 1)) - 0.5;
      const a = baseAngle + frac * arc;
      out.push({
        x: hitPos.x,
        y: hitPos.y,
        angle: a,
        vx: Math.cos(a) * 24,
        vy: Math.sin(a) * 24,
      });
    }
    return out;
  }

  /**
   * Evaluates a dynamic quadratic Bezier plasma whip geometry and tip position
   * from extension progress p in [0, 1].
   */
  function evalWhipGeometry(origin, angle, p, maxLen, dirSign) {
    const prog = Math.max(0, Math.min(1, Number(p) || 0));
    const extend = Math.sin(Math.PI * prog);
    const len = (55 + (maxLen - 55) * extend);
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const px = -sa * (dirSign >= 0 ? 1 : -1);
    const py = ca * (dirSign >= 0 ? 1 : -1);
    const bend = Math.sin(prog * Math.PI * 2) * len * 0.28;
    const start = { x: origin.x + ca * 18, y: origin.y + sa * 18 };
    const ctrl = { x: origin.x + ca * len * 0.52 + px * bend, y: origin.y + sa * len * 0.52 + py * bend };
    const tip = { x: origin.x + ca * len, y: origin.y + sa * len };

    const pts = [];
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      pts.push({
        x: u * u * start.x + 2 * u * t * ctrl.x + t * t * tip.x,
        y: u * u * start.y + 2 * u * t * ctrl.y + t * t * tip.y,
      });
    }
    return { start, ctrl, tip, pts, len, isCrackWindow: prog >= 0.34 && prog <= 0.68 };
  }

  /**
   * Computes elastic snap force between two tethered entities (Tether).
   */
  function calcTetherForce(p1, p2, restLen, k, maxForce) {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const dist = Math.hypot(dx, dy) || 0.001;
    const delta = Math.max(0, dist - restLen);
    const force = Math.min(maxForce || 18, delta * (k || 0.08));
    const nx = dx / dist;
    const ny = dy / dist;
    return { fx: nx * force, fy: ny * force, dist, tension: force / (maxForce || 18) };
  }

  /**
   * Computes harmonic standing wave nodes along an acoustic beam (Resonator).
   */
  function calcResonanceStandingWave(origin, angle, totalRange, nodeCount) {
    const nodes = [];
    const count = Math.max(2, nodeCount | 0 || 4);
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const step = totalRange / count;
    for (let i = 1; i <= count; i++) {
      const dist = i * step;
      nodes.push({
        x: origin.x + ca * dist,
        y: origin.y + sa * dist,
        radius: 28 + (i % 2) * 16,
        amplitude: 1 - (i / count) * 0.25,
      });
    }
    return nodes;
  }

  /**
   * Computes suction vector toward a vortex ring (Vortex).
   */
  function calcVortexSuction(vortexPos, targetPos, maxRadius, strength) {
    const dx = vortexPos.x - targetPos.x;
    const dy = vortexPos.y - targetPos.y;
    const dist = Math.hypot(dx, dy) || 0.001;
    if (dist > maxRadius) return { fx: 0, fy: 0, inRange: false };
    const falloff = 1 - (dist / maxRadius);
    const mag = falloff * falloff * (strength || 12);
    return { fx: (dx / dist) * mag, fy: (dy / dist) * mag, inRange: true, dist };
  }

  /**
   * Computes quantum collapse state deterministically (Scattergun).
   */
  function calcQuantumCollapse(seed, hasProbabilityBias) {
    const roll = Math.abs(Math.sin(seed * 12.9898 + 78.233)) % 1;
    if (hasProbabilityBias) {
      // 0: shock (emp/arc), 1: frost (slow/shatter), 2: hyperslug (critical kinetic)
      if (roll < 0.45) return { type: 'shock', color: '#38bdf8', dmgMult: 1.25 };
      if (roll < 0.75) return { type: 'frost', color: '#818cf8', dmgMult: 1.35 };
      return { type: 'hyperslug', color: '#f43f5e', dmgMult: 1.85 };
    }
    if (roll < 0.38) return { type: 'standard', color: '#e2e8f0', dmgMult: 1.0 };
    if (roll < 0.68) return { type: 'shock', color: '#38bdf8', dmgMult: 1.2 };
    if (roll < 0.88) return { type: 'frost', color: '#818cf8', dmgMult: 1.25 };
    return { type: 'hyperslug', color: '#f43f5e', dmgMult: 1.6 };
  }

  /**
   * Computes segmented flail kinematics (Flail).
   */
  function calcFlailKinematics(origin, angle, spinAngle, length, segmentCount) {
    const segs = [];
    const count = Math.max(3, segmentCount | 0 || 5);
    const segLen = length / count;
    let cx = origin.x;
    let cy = origin.y;
    for (let i = 1; i <= count; i++) {
      const frac = i / count;
      const blendA = angle + Math.sin(spinAngle + frac * Math.PI) * 0.45;
      const nx = cx + Math.cos(blendA) * segLen;
      const ny = cy + Math.sin(blendA) * segLen;
      segs.push({ x: nx, y: ny });
      cx = nx;
      cy = ny;
    }
    return { segs, head: segs[segs.length - 1] };
  }

  /**
   * Canonical list of upgrades per mod weapon so tests can verify mod weapons
   * have at least 3 distinct, balanced upgrades.
   */
  const WEAPON_TECH_MAP = {
    sword: ['greatsword', 'longsword', "cantor's theorem"],
    scythe: ['twin crescent', 'apex saw', 'harvest pull'],
    spear: ['barbed point', 'vaulting thrust', 'phalanx reach'],
    rebar: ['magnetic rail', 'shatterpin', 'overpressure breech'],
    blast: ['concussive baffle', 'mirror shock', 'focused bore'],
    flank: ['crosswind choke', 'ricochet casings', 'dual-feed drum'],
    sniper: ['capacitor bleed', 'refraction beam', 'overclocked rails'],
    'portal gun': ['kinetic sling', 'portal turret', 'spatial anchor'],
    ferrofluid: ['cohesive swarm', 'ferro spikes', 'magnetized shield'],
    'rail arc': ['high-voltage arc', 'ionization surge', 'supercapacitor'],
    glaive: ['roche limit', 'elastic edge', 'orbital return'],
    'frost lance': ['permafrost core', 'brittle fracture', 'sub-zero velocity'],
    'plasma whip': ['snap crack', 'afterburn lash', 'twin coil'],
    crossbow: ['event horizon', 'tachyon quiver', 'temporal reversal'],
    nanite: ['synaptic web', 'harvest protocol', 'barbed lattice'],
    resonator: ['harmonic resonance', 'shatter pitch', 'doppler focus'],
    vortex: ['accretion core', 'singular wake', 'pressure collapse'],
    prism: ['total internal reflection', 'chromatic overload', 'refractive shell'],
    magma: ['caldera eruption', 'obsidian shards', 'thermal convection'],
    needler: ['supercombine cascade', 'silicon razor', 'micro detonators'],
    tether: ['kinetic rebound', 'parasitic leech', 'anchored guillotine'],
    scattergun: ['entangled pairs', 'probability bias', "schrodinger's shell"],
    flail: ['centrifugal spikes', 'concussive slam', 'kinetic battery'],
    'chain lightning': ['forked arc', 'superconductor', 'static cascade'],
    'black hole launcher': ['event horizon', 'hawking radiation', 'gravitational lens'],
    'turret deployer': ['dual barrels', 'targeting matrix', 'self repair'],
    'blueprint gun': ['reinforced alloy', 'phase barrier', 'rapid fabricator'],
    flamethrower: ['napalm gel', 'thermal updraft', 'backdraft'],
    'summon gun': ['pack tactics', 'heavy chassis', 'swarm call'],
    'magnet gun': ['flux capacitor', 'kinetic sling', 'ferromagnetic core'],
    'reversal red': ['maximum output: red', 'point-blank discharge', 'crimson aftershock'],
    'blue': ['maximum output: blue', 'azure orbit', 'spatial compression'],
    'hollow purple': ['200% hollow purple', 'unlimited hollow', 'rapid convergence'],
    'unlimited void': ['0.2 second domain', 'sensory overload', 'barrier refinement'],
    'straw doll': ['hairpin', 'resonance link', 'rapid hammering'],
    'divergent fist': ['black flash', 'echoing lag', 'cursed momentum'],
    'piercing blood': ['crimson convergence', 'slicing exorcism', 'flowing red scale'],
    'cursed speech': ['throat medicine', 'amplified edict', 'cursed echo'],
    'boogie woogie': ['vibraslap', 'disorienting cadence', 'cursed decoy'],
    'normal punch': ['killing move', 'bored follow-up', 'shockwave stretch'],
    'consecutive normal punches': ['afterimage barrage', 'effortless stamina', 'heavy finishers'],
    'serious punch': ['serious series mastery', 'split the sky', 'table flip wake'],
    'serious sneeze': ['zero-atmosphere blast', 'cold snap', 'allergy season'],
    'pachinko ball': ['silver ball storm', 'high-tension spring', 'train door ricochet'],
    'slot spin': ['loaded reels', 'fever payout', 'quick lever'],
    'riichi reach': ['probability shift', 'express cut-in', 'double reach'],
    'idle death gamble': ['rigged cabinet', 'continuing fever', 'restless gambler'],
    "knight's gambit": ['smothered mate', 'twin knights', 'grandmaster flick'],
    'baby magnus gambit': ['accepted gambit', 'calculated sacrifice', 'poisoned pawn'],
    "bishop's diagonal": ['long diagonal', 'fianchetto', 'color-complex'],
    "rook's castle": ['castling kingside', 'open file', 'fortress endgame'],
    'checkmate': ['zeitnot', 'perpetual check', 'winning endgame'],
    'cannon': ['ap-he shells', 'autoloader', 'shrapnel canister'],
    'treads': ['spiked rollers', 'overdrive gearbox', 'bulldozer plow'],
    'barrage': ['carpet bombardment', 'thermobaric warheads', 'stabilized suspension'],
    'siege mode': ['bunker buster', 'siege hydraulics', 'scorched turret'],
    'stop distracting me!': ['en passant', 'underpromotion', 'quick flick'],
    'you should watch the sindarov vs gukesh game!': ['live commentary', 'blunder watch', 'grandmaster crowd'],
    'stalemate': ['repetition draw', 'fortress draw', 'agreement'],
    'free will is a illusion': ['mass hypnosis', 'puppet overdrive', 'borrowed time'],
    'i hate chess': ['64-square stampede', 'flipped board', 'grandmaster tilt'],
    'ki blast': ['twin ki volley', 'ki siphon', 'hyper barrage'],
    'kamehameha': ['super kamehameha', 'father-son focus', 'kaioken beam'],
    'instant transmission': ['aftershock blink', 'zanzoken mastery', 'kai-to-kai warp'],
    'spirit bomb': ['planetary genki', 'universal spirit bomb', 'gravity well'],
  };

  const TITLE_UPPER_WORDS = new Set(['bfg', 'emp', 'ap-he', 'dps', 'hp', 'cd', 'aoe', 'hud', 'ai']);
  const TITLE_LOWER_WORDS = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'vs', 'vs.']);

  function formatTitleCase(str) {
    if (str == null) return '';
    const raw = String(str).trim();
    if (!raw) return '';
    const tokens = raw.split(/\s+/);
    const lastIdx = tokens.length - 1;
    return tokens.map((tok, idx) => {
      const lowerTok = tok.toLowerCase();
      if (lowerTok === 'vs' || lowerTok === 'vs.') return 'vs.';
      return tok.split(/(-)/).map((part) => {
        if (part === '-') return '-';
        const m = part.match(/^([^A-Za-z0-9]*)([A-Za-z0-9'.]+)([^A-Za-z0-9]*)$/);
        if (!m) return part;
        const pre = m[1], core = m[2], post = m[3];
        const lc = core.toLowerCase();
        if (TITLE_UPPER_WORDS.has(lc)) return pre + lc.toUpperCase() + post;
        if (idx > 0 && idx < lastIdx && TITLE_LOWER_WORDS.has(lc) && pre === '') {
          return pre + lc + post;
        }
        return pre + lc.charAt(0).toUpperCase() + lc.slice(1) + post;
      }).join('');
    }).join(' ');
  }

  const HOTBAR_SHORT_NAMES = {
    'you should watch the sindarov vs gukesh game!': 'Sindarov vs. Gukesh',
    'baby magnus gambit': 'Baby Magnus',
    'consecutive normal punches': 'Consec. Punches',
    'stop distracting me!': 'Stop Distracting',
    'free will is a illusion': 'Free Will',
    "bishop's diagonal": "Bishop's Diag.",
    'idle death gamble': 'Idle Death',
    'black hole launcher': 'Black Hole',
    'turret deployer': 'Turret Dep.',
    'chain lightning': 'Chain Light.',
    'instant transmission': 'Inst. Trans.',
  };

  function getHotbarDisplayName(gunOrName) {
    const raw = typeof gunOrName === 'string'
      ? gunOrName
      : (gunOrName && (gunOrName.shortName || gunOrName.name)) || '';
    const key = String(raw).trim().toLowerCase();
    if (!key) return '';
    if (HOTBAR_SHORT_NAMES[key]) return HOTBAR_SHORT_NAMES[key];
    return formatTitleCase(raw);
  }

  const ALL_WEAPON_KEYS = Object.keys(WEAPON_TECH_MAP);

  const ALL_FIELD_KEYS = [
    'tachyonic field',
    'singularity field',
    'phase-shift field',
    'polarity field',
    'entropy field',
    'resonance field',
    'stasis field',
    'casual dodge',
    'shutter gate',
    'positional play',
    'transform',
    'laser eyes',
    'ki ascension',
  ];

  function verifyWeaponUpgradesCoverage(weaponNames) {
    const missing = [];
    const namesToCheck = Array.isArray(weaponNames) && weaponNames.length ? weaponNames : ALL_WEAPON_KEYS;
    for (const name of namesToCheck) {
      const list = WEAPON_TECH_MAP[String(name).toLowerCase()];
      if (!Array.isArray(list) || list.length < 3) missing.push(name);
    }
    return { ok: missing.length === 0, missing, totalWeapons: namesToCheck.length };
  }

  return {
    TAU,
    segDist,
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
    formatTitleCase,
    getHotbarDisplayName,
  };
}));
