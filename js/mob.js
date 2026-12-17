"use strict";
//create array of mobs
let mob = [];
//method to populate the array above
const mobs = {
    mobDeaths: 0, //kills this run, bosses count as 10, reset in simulation
    stampHit(mb, kind, angle, origin) {
        if (!mb || typeof mb !== "object") return;
        if (kind) mb._lastHitKind = kind;
        if (Number.isFinite(angle)) mb._lastHitAngle = angle;
        if (origin && Number.isFinite(origin.x) && Number.isFinite(origin.y)) {
            mb._lastHitOrigin = { x: origin.x, y: origin.y };
        }
        mb._lastHitCycle = typeof simulation !== "undefined" ? (simulation.cycle | 0) : 0;
    },
    inferHitKindFromGun() {
        if (typeof b === "undefined" || !Array.isArray(b.guns)) return "bullet";
        const g = b.guns[b.activeGun];
        const name = (g && g.name ? String(g.name) : "").toLowerCase();
        if (!name) return "bullet";
        if (/sword|scythe|spear|glaive|plasma whip|normal punch|consecutive normal|bishop|knight|divergent|rebar|flail/.test(name)) return "slash";
        if (/laser|prism|rail arc|piercing blood|serious punch|sindarov|beam|pulse/.test(name)) return "beam";
        if (/grenade|missile|cannon|barrage|blast|explosion|black hole|hollow purple|reversal red|baby magnus|magma|straw doll|checkmate/.test(name)) return "explosion";
        return "bullet";
    },
    isPacifist() { //the pacifist run allows fewer than 3 kills per level
        return mobs.mobDeaths < 3 * level.levelsCleared
    },
    loop() {
        const cycNow = typeof simulation !== "undefined" ? simulation.cycle : 0;
        const voidFrozen = !!(typeof m !== "undefined" && m.classSystem && m.classSystem.isUnlimitedVoidActive && m.classSystem.isUnlimitedVoidActive());
        const focalPts = (typeof window !== "undefined" && window.ngonMP && typeof window.ngonMP.getActivePlayerPositions === "function")
            ? window.ngonMP.getActivePlayerPositions()
            : ((typeof m !== "undefined" && m.pos && Number.isFinite(m.pos.x)) ? [m.pos] : null);
        const FAR_MOB_R2 = 2500 * 2500;
        const isDistantFromPlayers = (mb) => {
            if (!focalPts || !focalPts.length || !mb || !mb.position) return false;
            const mx = mb.position.x, my = mb.position.y;
            let minD2 = Infinity;
            for (let p = 0; p < focalPts.length; p++) {
                const pt = focalPts[p];
                if (!pt) continue;
                const dx = mx - pt.x, dy = my - pt.y;
                const d2 = dx * dx + dy * dy;
                if (d2 < minD2) minD2 = d2;
            }
            return minD2 > FAR_MOB_R2;
        };
        const findAllyHostile = (ally, cyc) => {
            if (!ally || !ally.position) return null;
            let best = null;
            let bestD2 = Infinity;
            for (let j = 0; j < mob.length; j++) {
                const other = mob[j];
                if (!other || other === ally || !other.alive || other.isMobBullet || other.isBossShield || !other.position) continue;
                if (Number.isFinite(other._jaydenAllyUntil) && other._jaydenAllyUntil > cyc) continue;
                const dx = other.position.x - ally.position.x;
                const dy = other.position.y - ally.position.y;
                const d2 = dx * dx + dy * dy;
                if (d2 < bestD2) {
                    bestD2 = d2;
                    best = other;
                }
            }
            return best;
        };
        let i = mob.length;
        while (i--) {
            const mb = mob[i];
            if (!mb) continue;
            if (mb.alive) {
                const speechFrozen = Number.isFinite(mb._cursedFrozenUntil) && mb._cursedFrozenUntil > cycNow;
                const laptopCharmed = Number.isFinite(mb._laptopCharmedUntil) && mb._laptopCharmedUntil > cycNow && mb._laptopPos;
                const jaydenAlly = Number.isFinite(mb._jaydenAllyUntil) && mb._jaydenAllyUntil > cycNow;
                mb._jaydenAlly = jaydenAlly && !mb.isMobBullet;
                if (!jaydenAlly) mb._jaydenAllyTarget = null;
                if (voidFrozen) {
                    if (mb.velocity && !mb.isStatic && typeof Matter !== "undefined" && Matter.Body) {
                        Matter.Body.setVelocity(mb, { x: 0, y: 0 });
                    }
                } else if (speechFrozen) {
                    if (!mb.isStatic && typeof Matter !== "undefined" && Matter.Body) {
                        if (mb._cursedFreezePos && Array.isArray(mb.parts) && mb.parts.length) {
                            Matter.Body.setPosition(mb, mb._cursedFreezePos);
                        } else if (mb._cursedFreezePos && mb.position) {
                            mb.position.x = mb._cursedFreezePos.x;
                            mb.position.y = mb._cursedFreezePos.y;
                        }
                        if (mb.velocity) Matter.Body.setVelocity(mb, { x: 0, y: 0 });
                        if (Number.isFinite(mb.angularVelocity)) Matter.Body.setAngularVelocity(mb, 0);
                    }
                    if (mb.force) {
                        mb.force.x = 0;
                        mb.force.y = 0;
                    }
                } else if (laptopCharmed) {
                    // Mob is engrossed watching Sindarov vs. Gukesh — no aggro, no attacks, calmly gathers nearby
                    if (!mb.isMobBullet && mb.position && mb.velocity && !mb.isStatic && typeof Matter !== "undefined" && Matter.Body) {
                        const dx = mb._laptopPos.x - mb.position.x;
                        const dy = mb._laptopPos.y - mb.position.y;
                        const dist = Math.hypot(dx, dy) || 1;
                        const orbitR = 95 + (i % 5) * 16;
                        if (dist > orbitR) {
                            const pull = Math.min(2.6, (dist - orbitR) * 0.045);
                            Matter.Body.setVelocity(mb, {
                                x: mb.velocity.x * 0.88 + (dx / dist) * pull,
                                y: mb.velocity.y * 0.88 + (dy / dist) * pull * 0.65,
                            });
                        } else {
                            Matter.Body.setVelocity(mb, {
                                x: mb.velocity.x * 0.82,
                                y: mb.velocity.y * 0.82,
                            });
                        }
                        if (mb.seePlayer) {
                            mb.seePlayer.recall = 0;
                        }
                        if (typeof mb.healthBar1 === "function") mb.healthBar1();
                    }
                } else if (mb._jaydenAllyBullet) {
                    const hostile = findAllyHostile(mb, cycNow);
                    const origTake = (typeof m !== "undefined" && m) ? m.takeDamage : null;
                    if (origTake) m.takeDamage = () => false;
                    try {
                        if (typeof mb.do === "function") mb.do();
                    } finally {
                        if (origTake) m.takeDamage = origTake;
                    }
                    if (hostile && hostile.position && mb.position && mb.alive) {
                        const dx = hostile.position.x - mb.position.x;
                        const dy = hostile.position.y - mb.position.y;
                        const d = Math.hypot(dx, dy) || 1;
                        if (mb.velocity && !mb.isStatic && typeof Matter !== "undefined" && Matter.Body) {
                            const spd = Math.max(6, Math.hypot(mb.velocity.x, mb.velocity.y));
                            Matter.Body.setVelocity(mb, {
                                x: mb.velocity.x * 0.88 + (dx / d) * spd * 0.14,
                                y: mb.velocity.y * 0.88 + (dy / d) * spd * 0.14,
                            });
                        }
                        if (d < (mb.radius || 8) + (hostile.radius || 22) + 8) {
                            const bdmg = (mb._jaydenAllyDmg || 0.36) * (typeof m !== "undefined" && Number.isFinite(m.damageDone) ? m.damageDone : 1);
                            if (typeof hostile.damage === "function") hostile.damage(bdmg, false, mb.position, true);
                            else hostile.health -= bdmg;
                            mobs._modFlash(mb.position.x, mb.position.y, 24, "rgba(192,132,252,0.8)", 8);
                            mb.alive = false;
                        }
                    }
                } else if (jaydenAlly && !mb.isMobBullet) {
                    if (mb._cursedFreezePos) mb._cursedFreezePos = null;
                    const hostile = findAllyHostile(mb, cycNow);
                    mb._jaydenAllyTarget = hostile;
                    if (hostile && mb.seePlayer && mb.seePlayer.position) {
                        mb.seePlayer.yes = true;
                        mb.seePlayer.recall = 40;
                        mb.seePlayer.position.x = hostile.position.x;
                        mb.seePlayer.position.y = hostile.position.y;
                    } else if (mb.seePlayer) {
                        mb.seePlayer.yes = false;
                        mb.seePlayer.recall = 0;
                    }
                    const prevLen = mob.length;
                    const origTake = (typeof m !== "undefined" && m) ? m.takeDamage : null;
                    if (origTake) m.takeDamage = () => false;
                    try {
                        mb.do();
                    } finally {
                        if (origTake) m.takeDamage = origTake;
                    }
                    for (let k = prevLen; k < mob.length; k++) {
                        const spawned = mob[k];
                        if (!spawned || !spawned.isMobBullet) continue;
                        spawned._jaydenAllyBullet = true;
                        spawned._jaydenAllyUntil = mb._jaydenAllyUntil;
                        spawned._jaydenAllyDmg = 0.36 * (mb._jaydenAllyDmgScale || 1);
                        if (hostile && hostile.position && spawned.position && typeof Matter !== "undefined" && Matter.Body) {
                            const ang = Math.atan2(hostile.position.y - spawned.position.y, hostile.position.x - spawned.position.x);
                            const spd = spawned.velocity ? Math.max(7, Math.hypot(spawned.velocity.x, spawned.velocity.y)) : 9;
                            Matter.Body.setVelocity(spawned, { x: Math.cos(ang) * spd, y: Math.sin(ang) * spd });
                        }
                    }
                    if (hostile && hostile.position && mb.position) {
                        const dx = hostile.position.x - mb.position.x;
                        const dy = hostile.position.y - mb.position.y;
                        const dist = Math.hypot(dx, dy) || 1;
                        if (!mb.isStatic && mb.velocity && typeof Matter !== "undefined" && Matter.Body) {
                            const chase = Math.min(5.2, 0.35 + dist * 0.008) * (mb._jaydenSurgeT > cycNow ? 1.55 : 1);
                            Matter.Body.setVelocity(mb, {
                                x: mb.velocity.x * 0.92 + (dx / dist) * chase * 0.24,
                                y: mb.velocity.y * 0.92 + (dy / dist) * chase * 0.22,
                            });
                        }
                        const reach = (mb.radius || 22) + (hostile.radius || 22) + 12;
                        if (dist <= reach && (!Number.isFinite(mb._jaydenStrikeCd) || mb._jaydenStrikeCd <= cycNow)) {
                            mb._jaydenStrikeCd = cycNow + 18;
                            const allyDmg = (0.42 + Math.min(0.4, Math.sqrt(mb.mass || 4) * 0.08)) * (mb._jaydenAllyDmgScale || 1) * (typeof m !== "undefined" && Number.isFinite(m.damageDone) ? m.damageDone : 1);
                            if (typeof hostile.damage === "function") hostile.damage(allyDmg, false, hostile.position, true);
                            else hostile.health -= allyDmg;
                            if (hostile.velocity && !hostile.isStatic && typeof Matter !== "undefined" && Matter.Body) {
                                Matter.Body.setVelocity(hostile, {
                                    x: hostile.velocity.x + (dx / dist) * 5.2,
                                    y: hostile.velocity.y + (dy / dist) * 5.2 - 1.5,
                                });
                            }
                            mobs._modFlash(hostile.position.x, hostile.position.y, 28, "rgba(249,115,22,0.72)", 8);
                        }
                    }
                } else {
                    if (mb._cursedFreezePos) mb._cursedFreezePos = null;
                    const canThrottle = !mb._puppet && !mb.isGhost && !mb.isBoss && !mb.isCustomBoss && !mb.isMobBullet && !mb.isBossShield && !(mb.status && mb.status.length);
                    if (canThrottle && isDistantFromPlayers(mb) && ((cycNow + (mb.id | 0)) % 6) !== 0) {
                        if (!mb.isStatic && mb.velocity && typeof Matter !== "undefined" && Matter.Body && (Math.abs(mb.velocity.x) > 0.4 || Math.abs(mb.velocity.y) > 0.4)) {
                            Matter.Body.setVelocity(mb, { x: mb.velocity.x * 0.9, y: mb.velocity.y * 0.9 });
                        }
                    } else {
                        mb.do();
                    }
                }
            } else {
                mb.replace(i); //removing mob and replace with body, this is done here to avoid an array index bug with drawing I think
            }
        }
        mobs.loopMods();
    },
    draw() { },
    drawDefault() {
        const cycNow = typeof simulation !== "undefined" ? simulation.cycle : 0;
        const vp = (typeof simulation !== "undefined" && typeof simulation.getViewBounds === "function") ? simulation.getViewBounds(320) : null;
        ctx.lineWidth = 2;
        let i = mob.length;
        while (i--) {
            const mb = mob[i];
            if (!mb || mb._nmCustomVisual) continue;
            const vertices = mb.vertices;
            if (!vertices || !vertices.length) continue;
            if (vp && !mb.isBoss && mb.position) {
                const pad = Math.max(mb.radius || 48, mb.bounds ? Math.max(mb.bounds.max.x - mb.bounds.min.x, mb.bounds.max.y - mb.bounds.min.y) * 0.5 : 48);
                if (mb.position.x + pad < vp.minX || mb.position.x - pad > vp.maxX || mb.position.y + pad < vp.minY || mb.position.y - pad > vp.maxY) continue;
            }
            const speechFrozen = Number.isFinite(mb._cursedFrozenUntil) && mb._cursedFrozenUntil > cycNow;
            let jx = 0, jy = 0;
            if (speechFrozen) {
                jx = Math.sin(cycNow * 3.1 + i * 2.1) * 4.4 + (Math.random() - 0.5) * 3.6;
                jy = Math.cos(cycNow * 3.7 + i * 1.7) * 4.4 + (Math.random() - 0.5) * 3.6;
                ctx.save();
                ctx.translate(jx, jy);
            }
            ctx.beginPath();
            ctx.moveTo(vertices[0].x, vertices[0].y);
            for (let j = 1, len = vertices.length; j < len; ++j) ctx.lineTo(vertices[j].x, vertices[j].y);
            ctx.lineTo(vertices[0].x, vertices[0].y);
            ctx.fillStyle = mb.fill;
            ctx.fill();
            if (mb.stroke !== "transparent") {
                ctx.strokeStyle = mb.stroke;
                ctx.stroke();
            }
            if (speechFrozen) ctx.restore();
        }
    },
    // Native Mobs Plus Variants & Custom Bosses (toggled via window.ngonMods)
    _roleMap: new WeakMap(),
    _remoteRoles: new Map(),
    _bossStateMap: new WeakMap(),
    _customBossMap: new WeakMap(),
    _remoteCustomBosses: [],
    _chronoZones: [],
    _prismBeams: [],
    _magnetPulses: [],
    _swarmWebs: [],
    _remoteBoss: null,
    _healBeams: [],
    _mimicShots: [],
    _modSyncReg: false,
    _modLastPushJson: "",
    _modSyncTick: 0,
    _modLevelStamp: "",
    evaluateWeakPointSync(hitA, hitB, nowMs, windowMs, livingPlayers) {
        if (!hitA || !hitB) return { synced: false, reason: "missing_hit" };
        const win = Math.max(250, Number(windowMs) || 900);
        const alive = Math.max(1, livingPlayers | 0);
        const maxAge = alive >= 2 ? win : Math.round(win * 1.45);
        if ((nowMs - hitA.t) > maxAge || (nowMs - hitB.t) > maxAge) {
            return { synced: false, reason: "expired" };
        }
        if (Math.abs(hitA.t - hitB.t) > maxAge) {
            return { synced: false, reason: "out_of_window" };
        }
        if (alive >= 2 && hitA.by && hitB.by && hitA.by === hitB.by) {
            return { synced: false, reason: "same_player" };
        }
        return { synced: true, soloFallback: alive < 2 };
    },
    isNewMobsActive() {
        return !!(typeof window !== "undefined" && window.ngonMods && typeof window.ngonMods.isNewMobsEnabled === "function" && window.ngonMods.isNewMobsEnabled());
    },
    isCoopBossActive() {
        return !!(typeof window !== "undefined" && window.ngonMods && typeof window.ngonMods.isCoopBossEnabled === "function" && window.ngonMods.isCoopBossEnabled());
    },
    _modMpHasPeers() {
        return !!(typeof window !== "undefined" && window.ngonMP && window.ngonMP.S && window.ngonMP.S.inGame && !window.ngonMP.S.solo && typeof window.ngonMP.getPeers === "function" && window.ngonMP.getPeers().length > 0);
    },
    _modIsAuthority() {
        if (typeof window === "undefined" || !window.ngonMP || !window.ngonMP.S || !window.ngonMP.S.inGame || window.ngonMP.S.solo || !mobs._modMpHasPeers()) return true;
        const st = window.ngonMP.S;
        return !!(st.isHost || (st.room && st.room.mode === "race"));
    },
    isMpPuppetOrGuest() {
        if (typeof window === "undefined" || !window.ngonMP || !window.ngonMP.S || !mobs._modMpHasPeers()) return false;
        const S = window.ngonMP.S;
        if (!S.inGame || S.solo) return false;
        if (S.inPuppet && !S.replay) return true;
        return !S.isHost && (!S.room || S.room.mode !== "race") && !S.buildingLevel && !S.replay;
    },
    _modMyPeerId() {
        return (typeof window !== "undefined" && window.ngonMP && window.ngonMP.S && window.ngonMP.S.id) || "local";
    },
    _modLivingPlayersCount() {
        let count = 0;
        const mpm = typeof window !== "undefined" ? window.ngonMPModes : null;
        const localDown = mpm && typeof mpm.isLocalDowned === "function" && mpm.isLocalDowned();
        if (typeof m !== "undefined" && m.alive && !localDown) count++;
        if (mobs._modMpHasPeers()) {
            for (const p of window.ngonMP.getPeers()) {
                if (p && p.alive && !p.dead && !p.downed && !p.paused) count++;
            }
        }
        return Math.max(1, count);
    },
    _modFlash(x, y, radius, color, time = 9) {
        if (typeof simulation !== "undefined" && simulation.drawList) {
            simulation.drawList.push({ x, y, radius, color, time });
        }
    },
    _modLevelKey() {
        try { return `${level.onLevel}|${level.levelsCleared}`; } catch (e) { return "0|0"; }
    },
    _modPickNearestPlayerPos(from) {
        let best = (typeof m !== "undefined" && m.alive && typeof player !== "undefined") ? player.position : null;
        let bd = best ? Math.hypot(best.x - from.x, best.y - from.y) : Infinity;
        let gun = (typeof b !== "undefined" && b.guns && b.guns[b.activeGun]) ? b.guns[b.activeGun].name : "shotgun";
        if (mobs._modMpHasPeers()) {
            for (const p of window.ngonMP.getPeers()) {
                if (!p || !p.alive || p.dead || !p.cur) continue;
                const d = Math.hypot(p.cur.x - from.x, p.cur.y - from.y);
                if (d < bd) {
                    bd = d;
                    best = p.cur;
                    if (p.gunName) gun = p.gunName;
                }
            }
        }
        return { pos: best, dist: bd, gun: String(gun || "shotgun") };
    },
    _modScaledDmg(mb, base) {
        const dScale = (mb && typeof mb.damageScale === "function")
            ? mb.damageScale()
            : ((typeof spawn !== "undefined" && typeof spawn.dmgToPlayerByLevelsCleared === "function") ? spawn.dmgToPlayerByLevelsCleared() : 0.45);
        return base * Math.max(0.25, Number.isFinite(dScale) ? dScale : 0.45);
    },
    _modSegDist(px, py, ax, ay, bx, by) {
        const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l));
        return Math.hypot(ax + t * dx - px, ay + t * dy - py);
    },
    getEnabledVariantRoles() {
        const nm = typeof window !== "undefined" ? window.ngonMods : null;
        const all = ["splitter", "healer", "cloaker", "mimic", "reflector"];
        if (!nm || typeof nm.isMobRoleEnabled !== "function") return all;
        return all.filter((r) => nm.isMobRoleEnabled(r));
    },
    getVariantSwapChance() {
        const nm = typeof window !== "undefined" ? window.ngonMods : null;
        if (nm && typeof nm.getMobSwapChance === "function") {
            return Math.max(0.1, Math.min(0.65, nm.getMobSwapChance()));
        }
        return 0.25;
    },
    pickVariantChassis(role) {
        if (typeof spawn === "undefined" || !spawn) return null;
        const prefs = {
            splitter: ["striker", "hopper", "grower"],
            healer: ["beamer", "focuser", "laser"],
            cloaker: ["stabber", "hopper", "striker"],
            mimic: ["pulsar", "striker", "hopper"],
            reflector: ["pulsar", "striker", "focuser"],
        };
        const list = prefs[role] || ["shooter", "striker"];
        for (const k of list) if (typeof spawn[k] === "function") return k;
        if (Array.isArray(spawn.pickList)) {
            for (const k of spawn.pickList) if (typeof spawn[k] === "function") return k;
        }
        return null;
    },
    addSentinelOrb(x, y, vx, vy, col, r, life, dmg, isNet, extra = null) {
        const shot = {
            x, y, vx, vy, col, r, life, dmg,
            kind: (extra && extra.kind) || "orb",
            ang: (extra && Number.isFinite(extra.ang)) ? extra.ang : Math.atan2(vy, vx),
            spin: (extra && extra.spin) || 0,
            bounces: (extra && extra.bounces) || 0,
            g: (extra && extra.g) || 0,
            splitDist: (extra && extra.splitDist) || 0,
            ox: (extra && Number.isFinite(extra.ox)) ? extra.ox : x,
            oy: (extra && Number.isFinite(extra.oy)) ? extra.oy : y,
            traveled: 0,
            maxLife: life,
            curveRate: (extra && extra.curveRate) || 0,
        };
        mobs._mimicShots.push(shot);
        if (mobs._mimicShots.length > 96) mobs._mimicShots.shift();
        if (!isNet && mobs._modIsAuthority() && mobs._modMpHasPeers() && typeof window !== "undefined" && window.ngonMP && typeof window.ngonMP.emit === "function") {
            window.ngonMP.emit("modMobsBosses", "mimicShot", {
                x: Math.round(x), y: Math.round(y),
                vx: +vx.toFixed(2), vy: +vy.toFixed(2),
                col, r, life, dmg: +Number(dmg || 0).toFixed(4),
                k: shot.kind,
                bo: shot.bounces || 0,
                g: +(shot.g || 0).toFixed(3),
                sp: shot.splitDist || 0,
                cr: +(shot.curveRate || 0).toFixed(3),
            });
        }
        return shot;
    },
    CUSTOM_BOSS_NAMES: {
        chronoWardenBoss: "Time Keeper",
        prismArchitectBoss: "Prism Splitter",
        magnetSovereignBoss: "Magnet Manipulator",
        swarmNexusBoss: "Drone Hive",
    },
    VARIANT_ROLE_NAMES: {
        splitter: "Splitter",
        splitling: "Splitling",
        healer: "Healer",
        cloaker: "Cloaker",
        mimic: "Gun Mimic",
        reflector: "Reflector",
        swarmBomber: "Swarm Bomber",
    },
    formatMobName(raw) {
        if (!raw) return "";
        const spaced = String(raw)
            .replace(/([a-z])([A-Z])/g, "$1 $2")
            .replace(/([A-Za-z])(\d+)/g, "$1 $2")
            .replace(/[_-]+/g, " ")
            .trim();
        return spaced.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
    },
    getDisplayName(mb) {
        if (!mb) return "";
        if (mb.name) return String(mb.name);
        if (mb.displayName) return String(mb.displayName);
        if (mb.isCustomBoss && mb._nmBossType && mobs.CUSTOM_BOSS_NAMES[mb._nmBossType]) {
            return mobs.CUSTOM_BOSS_NAMES[mb._nmBossType];
        }
        const rm = (mobs._roleMap && mobs._roleMap.get(mb)) || (mb._nid && mobs._remoteRoles && mobs._remoteRoles.get(mb._nid));
        if (rm && rm.role && mobs.VARIANT_ROLE_NAMES[rm.role]) {
            return mobs.VARIANT_ROLE_NAMES[rm.role];
        }
        if (mb._isSwarmBomber) return "Swarm Bomber";
        if (mb.isFinalBoss) return "Final Boss";
        if (mb.spawnName) return mobs.formatMobName(mb.spawnName);
        if (mb._mt && mb._mt !== "nmVariant") return mobs.formatMobName(mb._mt);
        return "";
    },
    registerVariantMob(mb, role, x, y, size) {
        if (!mb) return mb;
        mb._nmChecked = true;
        mb._nmCustomVisual = true;
        mb.name = mobs.VARIANT_ROLE_NAMES[role] || mobs.formatMobName(role);
        mb.fill = "transparent";
        mb.stroke = "transparent";
        const rm = {
            role,
            splitDone: false,
            fireCd: role === "splitter" ? 65 : role === "healer" ? 85 : role === "cloaker" ? 68 : role === "reflector" ? 76 : 62,
            shieldA: 0,
            aimA: 0,
            cloaked: role === "cloaker",
            revealUntil: 0,
            mimicGun: "",
            rot: 0,
        };
        if (role === "splitter") {
            mb.damageReduction = (mb.damageReduction || 1) * 1.15;
        } else if (role === "healer") {
            mb.damageReduction = (mb.damageReduction || 1) * 1.06;
        } else if (role === "cloaker") {
            const prevOnDmg = mb.onDamage;
            mb.onDamage = function () {
                rm.revealUntil = (typeof simulation !== "undefined" ? simulation.cycle : 0) + 90;
                rm.cloaked = false;
                if (typeof prevOnDmg === "function") prevOnDmg.apply(this, arguments);
            };
        } else if (role === "mimic") {
            const tgt = mobs._modPickNearestPlayerPos(mb.position || { x, y });
            rm.mimicGun = tgt.gun;
            if (tgt.pos) rm.aimA = Math.atan2(tgt.pos.y - (mb.position ? mb.position.y : y), tgt.pos.x - (mb.position ? mb.position.x : x));
        } else if (role === "reflector") {
            mb.damageReduction = (mb.damageReduction || 1) * 0.85;
            const tgt = mobs._modPickNearestPlayerPos(mb.position || { x, y });
            if (tgt.pos) rm.shieldA = Math.atan2(tgt.pos.y - (mb.position ? mb.position.y : y), tgt.pos.x - (mb.position ? mb.position.x : x));
        }
        mobs._roleMap.set(mb, rm);
        if (mb._mt || !(typeof spawn !== "undefined" && spawn.nmVariant && spawn.nmVariant._mp)) {
            mb._mt = "nmVariant";
            mb._ma = size != null ? [role, Math.round(x), Math.round(y), Math.round(size)] : [role, Math.round(x), Math.round(y)];
        }
        return mb;
    },
    registerCustomBoss(mb, bossType) {
        if (!mb) return null;
        mb.isBoss = true;
        mb.isCustomBoss = true;
        mb._nmBossType = bossType;
        mb.name = mobs.CUSTOM_BOSS_NAMES[bossType] || mobs.formatMobName(bossType);
        mb._nmCustomVisual = true;
        mb._nmChecked = true;
        mb.fill = "transparent";
        mb.stroke = "transparent";
        const bst = {
            type: bossType,
            rot: 0,
            rot2: 0,
            cd1: 80,
            cd2: 140,
            polarity: 1, // Magnet Manipulator: 1 pull (N), -1 repel (S)
            plates: 6,
            hatchOpen: 0,
            tel: 0,
            telTarget: null,
            afterimages: [],
            enraged: false,
        };
        mobs._customBossMap.set(mb, bst);
        return bst;
    },
    registerCoopBoss(mb) {
        // Legacy compatibility shim: custom bosses do not wrap existing vanilla bosses with shields
        if (!mb) return null;
        return mobs._customBossMap.get(mb) || { phase: 0, shieldActive: false, origDr: mb.damageReduction || 0.25 };
    },
    getRoleForMob(mb) {
        return mobs._roleMap.get(mb) || null;
    },
    onNewMobsDisable() {
        mobs._healBeams.length = 0;
        mobs._mimicShots.length = 0;
        mobs._remoteRoles.clear();
    },
    onCoopBossDisable() {
        mobs._remoteBoss = null;
        mobs._remoteCustomBosses.length = 0;
        mobs._chronoZones.length = 0;
        mobs._prismBeams.length = 0;
        mobs._magnetPulses.length = 0;
        mobs._swarmWebs.length = 0;
    },
    _spawnSplitlings(mb) {
        if (!mb || !mb.position || mob.length >= 48) return;
        const r = Math.max(12, Math.min(22, Math.round((mb.radius || 24) * 0.54)));
        const accel = 0.00058 * (typeof simulation !== "undefined" && Number.isFinite(simulation.accelScale) ? simulation.accelScale : 1);
        for (let k = -1; k <= 1; k += 2) {
            const before = mob.length;
            mobs.spawn(mb.position.x + k * (r + 8), mb.position.y - 8, 4, r, "transparent");
            if (mob.length > before) {
                const child = mob[mob.length - 1];
                child._nmChecked = true;
                child._nmCustomVisual = true;
                child.name = "Splitling";
                child.fill = "transparent";
                child.stroke = "transparent";
                child.tier = mb.tier || 1;
                child.health = 0.58;
                child.damageReduction = 1.25;
                child.isDropPowerUp = false;
                child.leaveBody = false;
                child.friction = 0;
                child.frictionStatic = 0;
                child.frictionAir = 0.01;
                child.accelMag = accel;
                child.do = function () {
                    if (this.seePlayer && this.seePlayer.recall && typeof this.healthBar1 === "function") this.healthBar1();
                    if (typeof this.seePlayerByLookingAt === "function") this.seePlayerByLookingAt();
                    else if (typeof this.seePlayerCheck === "function") this.seePlayerCheck();
                    if (typeof this.checkStatus === "function") this.checkStatus();
                    if (typeof this.attraction === "function") this.attraction();
                };
                mobs._roleMap.set(child, { role: "splitling", splitDone: true, rot: 0 });
                const tgt = mobs._modPickNearestPlayerPos(child.position);
                if (tgt.pos && typeof Matter !== "undefined" && Matter.Body) {
                    const a = Math.atan2(tgt.pos.y - child.position.y, tgt.pos.x - child.position.x);
                    Matter.Body.setVelocity(child, { x: Math.cos(a) * 8.5 + k * 2.2, y: Math.sin(a) * 5.8 - 2.6 });
                }
            }
        }
    },
    onVariantDeath(mb) {
        if (!mb || !mobs.isNewMobsActive() || !mobs._modIsAuthority()) return;
        const rm = mobs._roleMap.get(mb);
        if (rm && rm.role === "splitter" && !rm.splitDone) {
            rm.splitDone = true;
            mobs._spawnSplitlings(mb);
        }
    },
    _fireMimicAttack(mb, rm, tgt) {
        if (!tgt.pos) return;
        const a = Math.atan2(tgt.pos.y - mb.position.y, tgt.pos.x - mb.position.x);
        rm.aimA = a;
        const gun = (rm.mimicGun || "shotgun").toLowerCase();
        const muzzleX = mb.position.x + Math.cos(a) * ((mb.radius || 24) + 12);
        const muzzleY = mb.position.y + Math.sin(a) * ((mb.radius || 24) + 12);
        if (gun.includes("laser") || gun.includes("sniper") || gun.includes("rail")) {
            mobs.addSentinelOrb(muzzleX, muzzleY, Math.cos(a) * 15, Math.sin(a) * 15, "#ef4444", 7, 70, mobs._modScaledDmg(mb, 0.032), false, { kind: "beamBolt", ang: a });
            rm.fireCd = 82;
        } else if (gun.includes("shotgun") || gun.includes("scatter") || gun.includes("flank")) {
            const dmg = mobs._modScaledDmg(mb, 0.014);
            for (let i = -1; i <= 1; i++) {
                const sa = a + i * 0.17;
                mobs.addSentinelOrb(muzzleX, muzzleY, Math.cos(sa) * 10.5, Math.sin(sa) * 10.5, "#facc15", 7, 58, dmg, false, { kind: "glaiveShard", ang: sa });
            }
            rm.fireCd = 92;
        } else if (gun.includes("flame")) {
            const dmg = mobs._modScaledDmg(mb, 0.011);
            for (let i = -1; i <= 1; i += 2) {
                const sa = a + i * 0.13;
                mobs.addSentinelOrb(muzzleX, muzzleY, Math.cos(sa) * 8.4, Math.sin(sa) * 8.4, "#fb923c", 7, 38, dmg, false, { kind: "emberDiamond", ang: sa });
            }
            rm.fireCd = 36;
        } else if (gun.includes("launcher") || gun.includes("missile") || gun.includes("mortar") || gun.includes("magma")) {
            mobs.addSentinelOrb(muzzleX, muzzleY, Math.cos(a) * 9.5, Math.sin(a) * 9.5 - 3.2, "#f59e0b", 8, 85, mobs._modScaledDmg(mb, 0.028), false, { kind: "arcBomb", g: 0.18, bounces: 1 });
            rm.fireCd = 96;
        } else {
            for (let side = -1; side <= 1; side += 2) {
                const sa = a + side * 0.06;
                mobs.addSentinelOrb(muzzleX, muzzleY, Math.cos(sa) * 11, Math.sin(sa) * 11, "#eab308", 6, 62, mobs._modScaledDmg(mb, 0.013), false, { kind: "chevronDart", ang: sa });
            }
            rm.fireCd = 70;
        }
    },
    _resolveModMobByNid(nid) {
        if (!nid) return null;
        if (typeof window !== "undefined" && window.ngonMP && window.ngonMP.mobMap && typeof window.ngonMP.mobMap.get === "function") {
            const found = window.ngonMP.mobMap.get(nid);
            if (found) return found;
        }
        for (const mb of mob) {
            if (mb && mb._nid === nid) return mb;
        }
        return null;
    },
    _ensureModSync() {
        if (mobs._modSyncReg || typeof window === "undefined" || !window.ngonMP || typeof window.ngonMP.registerSync !== "function") return;
        mobs._modSyncReg = true;
        window.ngonMP.registerSync("modMobsBosses", {
            onState(p, st) {
                if (!st || typeof st !== "object") return;
                if (!mobs._modIsAuthority()) {
                    if (Array.isArray(st.roles)) {
                        mobs._remoteRoles.clear();
                        for (const r of st.roles) {
                            if (r && r.nid) {
                                mobs._remoteRoles.set(r.nid, r);
                                const mb = mobs._resolveModMobByNid(r.nid);
                                if (mb) {
                                    mb._nmCustomVisual = true;
                                    mb.name = mobs.VARIANT_ROLE_NAMES[r.role] || mobs.formatMobName(r.role);
                                    mb.fill = "transparent";
                                    mb.stroke = "transparent";
                                }
                            }
                        }
                    }
                    mobs._remoteCustomBosses = Array.isArray(st.cboss) ? st.cboss : [];
                    for (const cb of mobs._remoteCustomBosses) {
                        const mb = mobs._resolveModMobByNid(cb.nid);
                        if (mb) {
                            mb._nmCustomVisual = true;
                            mb.isCustomBoss = true;
                            mb._nmBossType = cb.ty;
                            mb.name = mobs.CUSTOM_BOSS_NAMES[cb.ty] || mobs.formatMobName(cb.ty);
                            mb.fill = "transparent";
                            mb.stroke = "transparent";
                        }
                    }
                }
            },
            onEvent(p, ev, d) {
                if (!d || typeof d !== "object") return;
                if (ev === "healBeam") {
                    mobs._healBeams.push({ x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, t: 14 });
                    if (mobs._healBeams.length > 16) mobs._healBeams.shift();
                } else if (ev === "bossFx" && !mobs._modIsAuthority()) {
                    if (d.fx === "chrono") {
                        mobs._chronoZones.push({ x: d.x, y: d.y, r: d.r || 125, t: d.t || 200, maxT: d.t || 200, dmg: 0 });
                    } else if (d.fx === "prism") {
                        mobs._prismBeams.push({ segs: d.segs || [], t: d.t || 24, maxT: d.t || 24, fire: !!d.f });
                    } else if (d.fx === "magnet") {
                        mobs._magnetPulses.push({ x: d.x, y: d.y, r: d.r || 420, pol: d.pol || 1, t: d.t || 36, maxT: d.t || 36 });
                    } else if (d.fx === "swarmWeb" && Array.isArray(d.lines)) {
                        mobs._swarmWebs = d.lines;
                    }
                } else if (ev === "mimicShot" && !mobs._modIsAuthority()) {
                    mobs.addSentinelOrb(d.x, d.y, d.vx, d.vy, d.col || "#eab308", d.r || 7, d.life || 60, d.dmg, true, {
                        kind: d.k || "orb",
                        bounces: d.bo || 0,
                        g: d.g || 0,
                        splitDist: d.sp || 0,
                        curveRate: d.cr || 0,
                    });
                }
            },
            onFrame() {},
        });
    },
    _pushModAuthorityState() {
        if (!mobs._modMpHasPeers() || !mobs._modIsAuthority()) return;
        mobs._modSyncTick++;
        if (mobs._modSyncTick % 4 !== 0) return;
        const roles = [];
        const cboss = [];
        for (const mb of mob) {
            if (!mb || !mb.alive || !mb._nid) continue;
            const rm = mobs._roleMap.get(mb);
            if (rm && roles.length < 24) {
                roles.push({
                    nid: mb._nid,
                    role: rm.role,
                    gun: rm.mimicGun || "",
                    sa: +(rm.shieldA || 0).toFixed(2),
                    aa: +(rm.aimA || 0).toFixed(2),
                    clk: rm.cloaked ? 1 : 0,
                });
            }
            const bst = mobs._customBossMap.get(mb);
            if (bst && cboss.length < 6) {
                cboss.push({
                    nid: mb._nid,
                    ty: bst.type,
                    rot: +bst.rot.toFixed(2),
                    rot2: +bst.rot2.toFixed(2),
                    pol: bst.polarity,
                    pl: bst.plates,
                    ho: +bst.hatchOpen.toFixed(2),
                    tel: bst.tel | 0,
                });
            }
        }
        const st = { roles, cboss };
        const raw = JSON.stringify(st);
        if (raw !== mobs._modLastPushJson) {
            mobs._modLastPushJson = raw;
            window.ngonMP.setState("modMobsBosses", st);
        }
    },
    _stepCustomBosses(cyc) {
        for (const mb of mob) {
            if (!mb || !mb.alive || !mb.isCustomBoss) continue;
            const bst = mobs._customBossMap.get(mb);
            if (!bst) continue;
            bst.rot += 0.032;
            bst.rot2 -= 0.022;
            if (mb.isStunned) continue;
            const tgt = mobs._modPickNearestPlayerPos(mb.position);
            if (!tgt.pos) continue;
            const dx = tgt.pos.x - mb.position.x;
            const dy = tgt.pos.y - mb.position.y;
            const dist = Math.hypot(dx, dy) || 1;
            const aimA = Math.atan2(dy, dx);
            const r = mb.radius || 60;
            const wallBlocked = typeof map !== "undefined" && typeof Matter !== "undefined" && Matter.Query && Matter.Query.ray(map, mb.position, tgt.pos).length > 0;

            if (bst.type === "chronoWardenBoss") {
                if (bst.afterimages.length) {
                    for (let k = bst.afterimages.length - 1; k >= 0; k--) {
                        if (--bst.afterimages[k].t <= 0) bst.afterimages.splice(k, 1);
                    }
                }
                if (bst.tel > 0) {
                    bst.tel--;
                    bst.rot += 0.14;
                    if (bst.tel === 0) {
                        const spokes = mb.health < 0.5 ? 12 : 8;
                        const phaseOff = (cyc % 2 === 0) ? 0 : Math.PI / spokes;
                        const dmg = mobs._modScaledDmg(mb, 0.024);
                        for (let s = 0; s < spokes; s++) {
                            const sa = aimA + phaseOff + (s * Math.PI * 2) / spokes;
                            mobs.addSentinelOrb(mb.position.x + Math.cos(sa) * (r + 6), mb.position.y + Math.sin(sa) * (r + 6), Math.cos(sa) * 9.5, Math.sin(sa) * 9.5, s % 2 === 0 ? "#22d3ee" : "#fbbf24", 7, 88, dmg, false, { kind: "chronoBolt", ang: sa });
                        }
                    }
                } else if (--bst.cd1 <= 0) {
                    bst.tel = 26;
                    bst.cd1 = mb.health < 0.55 ? 88 : 112;
                }
                if (--bst.cd2 <= 0) {
                    bst.cd2 = 165;
                    const zx = Math.round(tgt.pos.x + (Math.random() - 0.5) * 90);
                    const zy = Math.round(tgt.pos.y + (Math.random() - 0.5) * 50);
                    mobs._chronoZones.push({ x: zx, y: zy, r: 128, t: 200, maxT: 200, dmg: mobs._modScaledDmg(mb, 0.012) });
                    if (mobs._chronoZones.length > 4) mobs._chronoZones.shift();
                    if (mobs._modMpHasPeers()) window.ngonMP.emit("modMobsBosses", "bossFx", { fx: "chrono", x: zx, y: zy, r: 128, t: 200 });
                    if (mb.health < 0.65 && typeof Matter !== "undefined" && Matter.Body && !wallBlocked) {
                        bst.afterimages.push({ x: mb.position.x, y: mb.position.y, rot: bst.rot, t: 22 });
                        const flankA = aimA + (Math.random() < 0.5 ? 0.55 : -0.55);
                        Matter.Body.setVelocity(mb, { x: Math.cos(flankA) * 14, y: Math.sin(flankA) * 14 });
                    }
                }
            } else if (bst.type === "prismArchitectBoss") {
                const satR = r + 52;
                if (bst.tel > 0) {
                    bst.tel--;
                    if (bst.tel === 0 && bst.telTarget) {
                        const segs = [];
                        const dmg = mobs._modScaledDmg(mb, 0.032);
                        for (let s = 0; s < 3; s++) {
                            const sa = bst.rot + (s * Math.PI * 2) / 3;
                            const sx = mb.position.x + Math.cos(sa) * satR;
                            const sy = mb.position.y + Math.sin(sa) * satR;
                            const ta = Math.atan2(bst.telTarget.y - sy, bst.telTarget.x - sx);
                            const ex = sx + Math.cos(ta) * 950;
                            const ey = sy + Math.sin(ta) * 950;
                            segs.push([Math.round(mb.position.x), Math.round(mb.position.y), Math.round(sx), Math.round(sy), Math.round(ex), Math.round(ey)]);
                            if (typeof m !== "undefined" && m.alive && m.immuneCycle < m.cycle) {
                                if (mobs._modSegDist(m.pos.x, m.pos.y, sx, sy, ex, ey) < 26 && typeof m.takeDamage === "function") {
                                    m.takeDamage(dmg);
                                }
                            }
                        }
                        mobs._prismBeams.push({ segs, t: 22, maxT: 22, fire: true });
                        if (mobs._modMpHasPeers()) window.ngonMP.emit("modMobsBosses", "bossFx", { fx: "prism", segs, t: 22, f: 1 });
                    }
                } else if (--bst.cd1 <= 0 && !wallBlocked && dist < 950) {
                    bst.tel = 32;
                    bst.telTarget = { x: tgt.pos.x, y: tgt.pos.y };
                    bst.cd1 = 135;
                    const segs = [];
                    for (let s = 0; s < 3; s++) {
                        const sa = bst.rot + (s * Math.PI * 2) / 3;
                        const sx = mb.position.x + Math.cos(sa) * satR;
                        const sy = mb.position.y + Math.sin(sa) * satR;
                        const ta = Math.atan2(tgt.pos.y - sy, tgt.pos.x - sx);
                        segs.push([Math.round(mb.position.x), Math.round(mb.position.y), Math.round(sx), Math.round(sy), Math.round(sx + Math.cos(ta) * 950), Math.round(sy + Math.sin(ta) * 950)]);
                    }
                    mobs._prismBeams.push({ segs, t: 32, maxT: 32, fire: false });
                    if (mobs._modMpHasPeers()) window.ngonMP.emit("modMobsBosses", "bossFx", { fx: "prism", segs, t: 32, f: 0 });
                }
                if (--bst.cd2 <= 0 && !wallBlocked) {
                    bst.cd2 = 96;
                    const dmg = mobs._modScaledDmg(mb, 0.02);
                    for (let s = -1; s <= 1; s += 2) {
                        const pa = aimA + s * 0.14;
                        mobs.addSentinelOrb(mb.position.x + Math.cos(pa) * (r + 12), mb.position.y + Math.sin(pa) * (r + 12), Math.cos(pa) * 9.5, Math.sin(pa) * 9.5, "#38bdf8", 8, 72, dmg, false, { kind: "prismShard", ang: pa, splitDist: 230 });
                    }
                }
            } else if (bst.type === "magnetSovereignBoss") {
                if (bst.plates < 6 && cyc % 42 === 0) bst.plates++;
                if (bst.tel > 0) {
                    bst.tel--;
                    if (bst.tel === 0) {
                        const pulseR = 450;
                        mobs._magnetPulses.push({ x: Math.round(mb.position.x), y: Math.round(mb.position.y), r: pulseR, pol: bst.polarity, t: 22, maxT: 22 });
                        if (mobs._modMpHasPeers()) window.ngonMP.emit("modMobsBosses", "bossFx", { fx: "magnet", x: Math.round(mb.position.x), y: Math.round(mb.position.y), r: pulseR, pol: bst.polarity, t: 22 });
                        if (typeof m !== "undefined" && m.alive && typeof player !== "undefined" && typeof Matter !== "undefined" && Matter.Body) {
                            const pdx = player.position.x - mb.position.x, pdy = player.position.y - mb.position.y, pd = Math.hypot(pdx, pdy) || 1;
                            if (pd < pulseR) {
                                const dir = bst.polarity > 0 ? -1 : 1;
                                const f = (1 - pd / pulseR) * 14 * dir;
                                Matter.Body.setVelocity(player, { x: player.velocity.x + (pdx / pd) * f, y: player.velocity.y + (pdy / pd) * f - (bst.polarity < 0 ? 3.5 : 0) });
                            }
                        }
                        if (typeof body !== "undefined" && typeof Matter !== "undefined" && Matter.Body) {
                            for (const bd of body) {
                                if (!bd || bd.isStatic || bd === m.holdingTarget) continue;
                                const bdx = bd.position.x - mb.position.x, bdy = bd.position.y - mb.position.y, bdDist = Math.hypot(bdx, bdy) || 1;
                                if (bdDist < pulseR) {
                                    const dir = bst.polarity > 0 ? -1 : 1;
                                    const f = (1 - bdDist / pulseR) * 15 * dir;
                                    Matter.Body.setVelocity(bd, { x: bd.velocity.x + (bdx / bdDist) * f, y: bd.velocity.y + (bdy / bdDist) * f });
                                }
                            }
                        }
                        bst.polarity *= -1;
                    }
                } else if (--bst.cd1 <= 0) {
                    bst.tel = 34;
                    bst.cd1 = 150;
                    mobs._magnetPulses.push({ x: Math.round(mb.position.x), y: Math.round(mb.position.y), r: 450, pol: bst.polarity, t: 34, maxT: 34 });
                    if (mobs._modMpHasPeers()) window.ngonMP.emit("modMobsBosses", "bossFx", { fx: "magnet", x: Math.round(mb.position.x), y: Math.round(mb.position.y), r: 450, pol: bst.polarity, t: 34 });
                }
                if (--bst.cd2 <= 0 && bst.plates >= 2 && !wallBlocked) {
                    bst.cd2 = 88;
                    const launch = Math.min(3, bst.plates);
                    bst.plates -= launch;
                    const dmg = mobs._modScaledDmg(mb, 0.025);
                    for (let i = 0; i < launch; i++) {
                        const sa = aimA + (i - (launch - 1) / 2) * 0.22;
                        mobs.addSentinelOrb(mb.position.x + Math.cos(sa) * (r + 18), mb.position.y + Math.sin(sa) * (r + 18), Math.cos(sa) * 11, Math.sin(sa) * 11, bst.polarity > 0 ? "#ef4444" : "#38bdf8", 9, 95, dmg, false, { kind: "scrapShard", ang: sa, bounces: 1 });
                    }
                }
            } else if (bst.type === "swarmNexusBoss") {
                bst.hatchOpen = Math.max(0, bst.hatchOpen - 0.03);
                if (--bst.cd1 <= 0) {
                    bst.cd1 = 155;
                    const activeDrones = mob.filter((x) => x && x.alive && x._isSwarmBomber).length;
                    if (activeDrones < 4 && typeof spawn !== "undefined" && typeof spawn.swarmBomber === "function") {
                        bst.hatchOpen = 1;
                        const count = Math.min(2, 4 - activeDrones);
                        for (let i = 0; i < count; i++) {
                            const sa = aimA + (i === 0 ? -0.9 : 0.9);
                            spawn.swarmBomber(mb.position.x + Math.cos(sa) * (r + 22), mb.position.y + Math.sin(sa) * (r + 22));
                        }
                    }
                }
                if (--bst.cd2 <= 0 && !wallBlocked) {
                    bst.cd2 = 86;
                    const dmg = mobs._modScaledDmg(mb, 0.017);
                    for (let i = -1; i <= 1; i++) {
                        const sa = aimA + i * 0.16;
                        mobs.addSentinelOrb(mb.position.x + Math.cos(sa) * (r + 10), mb.position.y + Math.sin(sa) * (r + 10), Math.cos(sa) * 10.5, Math.sin(sa) * 10.5, "#10b981", 6, 70, dmg, false, { kind: "hiveNeedle", ang: sa });
                    }
                }
                const lines = [];
                for (const dr of mob) {
                    if (!dr || !dr.alive || !dr._isSwarmBomber) continue;
                    const dd = Math.hypot(dr.position.x - mb.position.x, dr.position.y - mb.position.y);
                    if (dd < 540) {
                        lines.push([Math.round(mb.position.x), Math.round(mb.position.y), Math.round(dr.position.x), Math.round(dr.position.y)]);
                        if (typeof m !== "undefined" && m.alive && m.immuneCycle < m.cycle && cyc % 10 === 0) {
                            if (mobs._modSegDist(m.pos.x, m.pos.y, mb.position.x, mb.position.y, dr.position.x, dr.position.y) < 18 && typeof m.takeDamage === "function") {
                                m.takeDamage(mobs._modScaledDmg(mb, 0.014));
                            }
                        }
                    }
                }
                mobs._swarmWebs = lines;
                if (mobs._modMpHasPeers() && cyc % 4 === 0) {
                    window.ngonMP.emit("modMobsBosses", "bossFx", { fx: "swarmWeb", lines });
                }
            }
        }
        // Step swarmBomber proximity detonation
        for (const dr of mob) {
            if (!dr || !dr.alive || !dr._isSwarmBomber) continue;
            const tgt = mobs._modPickNearestPlayerPos(dr.position);
            if (tgt.pos && tgt.dist2 < 34 * 34) {
                if (typeof dr.death === "function") dr.death();
                else dr.health = 0;
            }
        }
    },
    loopMods() {
        const newMobsOn = mobs.isNewMobsActive();
        const coopBossOn = mobs.isCoopBossActive();
        const stamp = mobs._modLevelKey();
        if (mobs._modLevelStamp !== stamp) {
            mobs._modLevelStamp = stamp;
            mobs._healBeams.length = 0;
            mobs._mimicShots.length = 0;
            mobs._chronoZones.length = 0;
            mobs._prismBeams.length = 0;
            mobs._magnetPulses.length = 0;
            mobs._swarmWebs.length = 0;
            mobs._remoteBoss = null;
            mobs._remoteCustomBosses.length = 0;
        }
        mobs._ensureModSync();

        const voidFrozen = !!(typeof m !== "undefined" && m.classSystem && m.classSystem.isUnlimitedVoidActive && m.classSystem.isUnlimitedVoidActive());
        for (let i = mobs._healBeams.length - 1; i >= 0; i--) {
            if (--mobs._healBeams[i].t <= 0) mobs._healBeams.splice(i, 1);
        }
        for (let i = mobs._prismBeams.length - 1; i >= 0; i--) {
            if (--mobs._prismBeams[i].t <= 0) mobs._prismBeams.splice(i, 1);
        }
        for (let i = mobs._magnetPulses.length - 1; i >= 0; i--) {
            if (--mobs._magnetPulses[i].t <= 0) mobs._magnetPulses.splice(i, 1);
        }
        if (voidFrozen) {
            if (mobs._modIsAuthority() && (newMobsOn || coopBossOn)) mobs._pushModAuthorityState();
            return;
        }
        for (let i = mobs._chronoZones.length - 1; i >= 0; i--) {
            const cz = mobs._chronoZones[i];
            if (--cz.t <= 0) {
                mobs._chronoZones.splice(i, 1);
                continue;
            }
            if (typeof m !== "undefined" && m.alive && typeof player !== "undefined") {
                const pd = Math.hypot(player.position.x - cz.x, player.position.y - cz.y);
                if (pd < cz.r + 18) {
                    if (typeof Matter !== "undefined" && Matter.Body) {
                        Matter.Body.setVelocity(player, { x: player.velocity.x * 0.93, y: player.velocity.y * 0.96 });
                    }
                    if (cz.t === 1 && cz.dmg > 0 && m.immuneCycle < m.cycle && typeof m.takeDamage === "function") {
                        m.takeDamage(cz.dmg * 1.8, true, cz);
                    }
                }
            }
        }
        for (let i = mobs._mimicShots.length - 1; i >= 0; i--) {
            const ms = mobs._mimicShots[i];
            if (ms.g) ms.vy += ms.g;
            if (ms.curveRate) {
                const spd = Math.hypot(ms.vx, ms.vy) || 1;
                const nextA = Math.atan2(ms.vy, ms.vx) + ms.curveRate;
                ms.vx = Math.cos(nextA) * spd;
                ms.vy = Math.sin(nextA) * spd;
            }
            ms.ang = Math.atan2(ms.vy, ms.vx);
            ms.spin += 0.28;
            const prevX = ms.x, prevY = ms.y;
            ms.x += ms.vx;
            ms.y += ms.vy;
            ms.traveled += Math.hypot(ms.vx, ms.vy);

            if (ms.splitDist > 0 && ms.traveled >= ms.splitDist) {
                const baseA = Math.atan2(ms.vy, ms.vx);
                const subKind = ms.kind === "prismShard" ? "hiveNeedle" : "wedgeShard";
                const subCol = ms.kind === "prismShard" ? "#a5f3fc" : "#22d3ee";
                const spread = ms.kind === "prismShard" ? 1.15 : 0.34;
                for (let k = -1; k <= 1; k += 2) {
                    const sa = baseA + k * spread;
                    mobs.addSentinelOrb(ms.x, ms.y, Math.cos(sa) * 9.5, Math.sin(sa) * 9.5, subCol, 5, 46, ms.dmg * 0.65, true, { kind: subKind, ang: sa });
                }
                mobs._modFlash(ms.x, ms.y, 24, ms.col, 7);
                mobs._mimicShots.splice(i, 1);
                continue;
            }

            const hitWall = typeof map !== "undefined" && typeof Matter !== "undefined" && Matter.Query && Matter.Query.point(map, { x: ms.x, y: ms.y }).length > 0;
            if (hitWall) {
                if (ms.bounces > 0) {
                    ms.bounces--;
                    const hitX = Matter.Query.point(map, { x: ms.x, y: prevY }).length > 0;
                    const hitY = Matter.Query.point(map, { x: prevX, y: ms.y }).length > 0;
                    if (hitX || !hitY) ms.vx = -ms.vx;
                    if (hitY || !hitX) ms.vy = -ms.vy;
                    ms.x = prevX + ms.vx;
                    ms.y = prevY + ms.vy;
                    mobs._modFlash(ms.x, ms.y, 18, ms.col, 6);
                } else {
                    mobs._mimicShots.splice(i, 1);
                    continue;
                }
            }
            if (--ms.life <= 0) {
                mobs._mimicShots.splice(i, 1);
                continue;
            }
            if (typeof m !== "undefined" && m.alive && m.immuneCycle < m.cycle && Math.hypot(m.pos.x - ms.x, m.pos.y - ms.y) < ms.r + 22) {
                const hitDmg = Number.isFinite(ms.dmg) ? ms.dmg : mobs._modScaledDmg(null, 0.022);
                const dealt = typeof m.takeDamage === "function" ? m.takeDamage(hitDmg, true, ms) : true;
                if (dealt !== false && ms.kind === "siphonRing" && mobs._modIsAuthority()) {
                    for (const ally of mob) {
                        if (!ally || !ally.alive || ally.isMobBullet || ally.health >= 0.96) continue;
                        if (Math.hypot(ally.position.x - ms.x, ally.position.y - ms.y) < 320) {
                            ally.health = Math.min(1, ally.health + 0.06);
                            mobs._healBeams.push({ x1: Math.round(ms.x), y1: Math.round(ms.y), x2: Math.round(ally.position.x), y2: Math.round(ally.position.y), t: 12 });
                            break;
                        }
                    }
                }
                mobs._modFlash(ms.x, ms.y, 26, ms.col, 8);
                mobs._mimicShots.splice(i, 1);
            }
        }

        const cyc = typeof simulation !== "undefined" ? simulation.cycle : 0;
        if (!mobs._modIsAuthority()) return;

        if (newMobsOn) {
            for (const mb of mob) {
                const rm = mobs._roleMap.get(mb);
                if (!rm) continue;
                rm.rot = (rm.rot || 0) + 0.05;
                if (rm.role === "splitling") continue;
                if (rm.role === "splitter") {
                    if (!mb.alive && !rm.splitDone) {
                        rm.splitDone = true;
                        mobs._spawnSplitlings(mb);
                        continue;
                    }
                    if (mb.alive && !rm.splitDone && mb.health <= 0.52) {
                        rm.splitDone = true;
                        mobs._spawnSplitlings(mb);
                    }
                    if (mb.alive && !mb.isStunned) {
                        if (rm.fireCd > 0) rm.fireCd--;
                        else {
                            const tgt = mobs._modPickNearestPlayerPos(mb.position);
                            const wallBlocked = typeof map !== "undefined" && typeof Matter !== "undefined" && Matter.Query && Matter.Query.ray(map, mb.position, tgt.pos || mb.position).length > 0;
                            if (tgt.pos && tgt.dist < 560 && !wallBlocked) {
                                const a = Math.atan2(tgt.pos.y - mb.position.y, tgt.pos.x - mb.position.x);
                                rm.aimA = a;
                                mobs.addSentinelOrb(mb.position.x + Math.cos(a) * 24, mb.position.y + Math.sin(a) * 24, Math.cos(a) * 8.4, Math.sin(a) * 8.4, "#f97316", 8, 68, mobs._modScaledDmg(mb, 0.018), false, { kind: "wedge", ang: a, splitDist: 175 });
                                rm.fireCd = 88;
                            }
                        }
                    }
                    continue;
                }
                if (!mb.alive) continue;
                if (rm.role === "healer") {
                    if (cyc % 54 === 0 && !mb.isStunned) {
                        let best = null;
                        let bestScore = 0.96;
                        for (const other of mob) {
                            if (!other || other === mb || !other.alive || other.isMobBullet || other.health >= 0.96) continue;
                            const otherRole = mobs._roleMap.get(other);
                            if (otherRole && otherRole.role === "healer") continue;
                            if (Math.hypot(other.position.x - mb.position.x, other.position.y - mb.position.y) < 270) {
                                const score = other.health + (other.isBoss ? 0.2 : 0);
                                if (score < bestScore) {
                                    bestScore = score;
                                    best = other;
                                }
                            }
                        }
                        if (best) {
                            const healAmt = best.isBoss ? 0.015 : 0.055;
                            best.health = Math.min(1, best.health + healAmt);
                            const beam = { x1: Math.round(mb.position.x), y1: Math.round(mb.position.y), x2: Math.round(best.position.x), y2: Math.round(best.position.y), t: 14 };
                            mobs._healBeams.push(beam);
                            if (mobs._modMpHasPeers()) window.ngonMP.emit("modMobsBosses", "healBeam", beam);
                        }
                    }
                    if (rm.fireCd > 0) rm.fireCd--;
                    else if (!mb.isStunned) {
                        const tgt = mobs._modPickNearestPlayerPos(mb.position);
                        const wallBlocked = typeof map !== "undefined" && typeof Matter !== "undefined" && Matter.Query && Matter.Query.ray(map, mb.position, tgt.pos || mb.position).length > 0;
                        if (tgt.pos && tgt.dist < 500 && !wallBlocked) {
                            const a = Math.atan2(tgt.pos.y - mb.position.y, tgt.pos.x - mb.position.x);
                            rm.aimA = a;
                            mobs.addSentinelOrb(mb.position.x + Math.cos(a) * 22, mb.position.y + Math.sin(a) * 22, Math.cos(a) * 7.2, Math.sin(a) * 7.2, "#10b981", 10, 74, mobs._modScaledDmg(mb, 0.016), false, { kind: "siphonRing", ang: a });
                            rm.fireCd = 104;
                        }
                    }
                } else if (rm.role === "cloaker") {
                    const tgt = mobs._modPickNearestPlayerPos(mb.position);
                    rm.cloaked = !mb.isStunned && !mb.isSlowed && cyc >= (rm.revealUntil || 0) && tgt.dist > 205;
                    if (rm.cloaked && tgt.pos && (!mb.seePlayer || mb.seePlayer.recall) && cyc % 3 === 0 && typeof Matter !== "undefined" && Matter.Body) {
                        const a = Math.atan2(tgt.pos.y - mb.position.y, tgt.pos.x - mb.position.x);
                        Matter.Body.setVelocity(mb, { x: mb.velocity.x * 0.92 + Math.cos(a) * 0.45, y: mb.velocity.y * 0.92 + Math.sin(a) * 0.45 });
                    }
                    if (rm.fireCd > 0) rm.fireCd--;
                    else if (!mb.isStunned && tgt.pos && tgt.dist < 620) {
                        const wallBlocked = typeof map !== "undefined" && typeof Matter !== "undefined" && Matter.Query && Matter.Query.ray(map, mb.position, tgt.pos).length > 0;
                        if (!wallBlocked) {
                            const a = Math.atan2(tgt.pos.y - mb.position.y, tgt.pos.x - mb.position.x);
                            rm.aimA = a;
                            rm.revealUntil = cyc + 36;
                            rm.cloaked = false;
                            mobs.addSentinelOrb(mb.position.x + Math.cos(a) * 24, mb.position.y + Math.sin(a) * 24, Math.cos(a) * 12.2, Math.sin(a) * 12.2, "#818cf8", 6, 86, mobs._modScaledDmg(mb, 0.022), false, { kind: "ricochetNeedle", ang: a, bounces: 1 });
                            rm.fireCd = 90;
                        }
                    }
                } else if (rm.role === "mimic") {
                    const tgt = mobs._modPickNearestPlayerPos(mb.position);
                    if (tgt.pos) rm.aimA = Math.atan2(tgt.pos.y - mb.position.y, tgt.pos.x - mb.position.x);
                    if (cyc % 60 === 0 && tgt.gun) rm.mimicGun = tgt.gun;
                    if (rm.fireCd > 0) rm.fireCd--;
                    else {
                        const wallBlocked = typeof map !== "undefined" && typeof Matter !== "undefined" && Matter.Query && Matter.Query.ray(map, mb.position, tgt.pos || mb.position).length > 0;
                        if (!mb.isStunned && tgt.pos && tgt.dist < 560 && !wallBlocked) {
                            mobs._fireMimicAttack(mb, rm, tgt);
                        }
                    }
                } else if (rm.role === "reflector") {
                    const tgt = mobs._modPickNearestPlayerPos(mb.position);
                    const wantA = tgt.pos ? Math.atan2(tgt.pos.y - mb.position.y, tgt.pos.x - mb.position.x) : 0;
                    const da = Math.atan2(Math.sin(wantA - rm.shieldA), Math.cos(wantA - rm.shieldA));
                    rm.shieldA += da * 0.065;
                    rm.aimA = rm.shieldA;
                    if (typeof bullet !== "undefined" && Array.isArray(bullet) && typeof Matter !== "undefined" && Matter.Body) {
                        const shieldR = (mb.radius || 24) + 18;
                        for (const bt of bullet) {
                            if (!bt || bt.isMobBullet || (bt._reflectedAt != null && cyc - bt._reflectedAt < 8)) continue;
                            const dx = bt.position.x - mb.position.x, dy = bt.position.y - mb.position.y;
                            const d = Math.hypot(dx, dy);
                            if (d < shieldR + 12) {
                                const vx = bt.velocity ? bt.velocity.x : 0, vy = bt.velocity ? bt.velocity.y : 0;
                                if (dx * vx + dy * vy >= 0) continue;
                                const angDiff = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - rm.shieldA), Math.cos(Math.atan2(dy, dx) - rm.shieldA)));
                                if (angDiff < 0.95) {
                                    bt._reflectedAt = cyc;
                                    Matter.Body.setVelocity(bt, { x: -vx * 0.9, y: -vy * 0.9 });
                                    mobs._modFlash(bt.position.x, bt.position.y, 20, "rgba(56,189,248,0.75)", 7);
                                }
                            }
                        }
                    }
                    if (rm.fireCd > 0) rm.fireCd--;
                    else if (!mb.isStunned && tgt.pos && tgt.dist < 520) {
                        const wallBlocked = typeof map !== "undefined" && typeof Matter !== "undefined" && Matter.Query && Matter.Query.ray(map, mb.position, tgt.pos).length > 0;
                        if (!wallBlocked) {
                            const dmg = mobs._modScaledDmg(mb, 0.017);
                            for (let s = -1; s <= 1; s += 2) {
                                const sa = rm.shieldA + s * 0.24;
                                mobs.addSentinelOrb(mb.position.x + Math.cos(sa) * 30, mb.position.y + Math.sin(sa) * 30, Math.cos(sa) * 8.8, Math.sin(sa) * 8.8, "#38bdf8", 8, 86, dmg, false, { kind: "crescentArc", ang: sa, curveRate: -s * 0.032 });
                            }
                            rm.fireCd = 96;
                        }
                    }
                }
            }
        }

        if (coopBossOn) mobs._stepCustomBosses(cyc);
        if (newMobsOn || coopBossOn) mobs._pushModAuthorityState();
    },
    drawModOverlays() {
        const TAU = Math.PI * 2;
        const newMobsOn = mobs.isNewMobsActive();
        const coopBossOn = mobs.isCoopBossActive();
        const cyc = typeof simulation !== "undefined" ? simulation.cycle : 0;
        const vp = (typeof simulation !== "undefined" && typeof simulation.getViewBounds === "function") ? simulation.getViewBounds(320) : null;
        const inView = (x, y, pad = 64) => !vp || (x + pad >= vp.minX && x - pad <= vp.maxX && y + pad >= vp.minY && y - pad <= vp.maxY);

        // Pacified Sindarov vs. Gukesh spectators & Free Will ally puppet strings
        for (const mb of mob) {
            if (!mb || !mb.alive || !mb.position) continue;
            if (!inView(mb.position.x, mb.position.y, (mb.radius || 22) + 180)) continue;
            if (Number.isFinite(mb._jaydenAllyUntil) && mb._jaydenAllyUntil > cyc) {
                const rr = (mb.radius || 22) + 9;
                ctx.save();
                if (!mb.isMobBullet) {
                    // Overhead marionette control strings
                    const sway = Math.sin(cyc * 0.14 + (mb.id || 0)) * 6;
                    ctx.strokeStyle = "rgba(192, 132, 252, 0.58)";
                    ctx.lineWidth = 1.4;
                    ctx.setLineDash([4, 3]);
                    ctx.beginPath();
                    ctx.moveTo(mb.position.x - rr * 0.55, mb.position.y - rr * 0.35);
                    ctx.lineTo(mb.position.x - 16 + sway, mb.position.y - 165);
                    ctx.moveTo(mb.position.x + rr * 0.55, mb.position.y - rr * 0.35);
                    ctx.lineTo(mb.position.x + 16 + sway, mb.position.y - 165);
                    ctx.stroke();
                    ctx.setLineDash([]);

                    // Puppet crossbar + ally halo
                    ctx.beginPath();
                    ctx.moveTo(mb.position.x - 22 + sway, mb.position.y - 165);
                    ctx.lineTo(mb.position.x + 22 + sway, mb.position.y - 165);
                    ctx.strokeStyle = "rgba(249, 115, 22, 0.85)";
                    ctx.lineWidth = 2.6;
                    ctx.stroke();

                    ctx.beginPath();
                    ctx.arc(mb.position.x, mb.position.y, rr, 0, TAU);
                    ctx.strokeStyle = "rgba(217, 70, 239, 0.78)";
                    ctx.lineWidth = 2.2;
                    ctx.stroke();

                    // Hypnotic glowing eyes
                    ctx.fillStyle = "#f97316";
                    ctx.beginPath();
                    ctx.arc(mb.position.x - 5, mb.position.y - 4, 2.8, 0, TAU);
                    ctx.arc(mb.position.x + 5, mb.position.y - 4, 2.8, 0, TAU);
                    ctx.fill();

                    if (mb._jaydenAllyTarget && mb._jaydenAllyTarget.alive && mb._jaydenAllyTarget.position) {
                        ctx.beginPath();
                        ctx.moveTo(mb.position.x, mb.position.y);
                        ctx.lineTo(mb._jaydenAllyTarget.position.x, mb._jaydenAllyTarget.position.y);
                        ctx.strokeStyle = "rgba(249, 115, 22, 0.28)";
                        ctx.setLineDash([5, 5]);
                        ctx.lineWidth = 1.6;
                        ctx.stroke();
                        ctx.setLineDash([]);
                    }
                } else if (mb._jaydenAllyBullet) {
                    ctx.beginPath();
                    ctx.arc(mb.position.x, mb.position.y, (mb.radius || 7) + 4, 0, TAU);
                    ctx.strokeStyle = "rgba(217, 70, 239, 0.85)";
                    ctx.lineWidth = 2;
                    ctx.stroke();
                }
                ctx.restore();
            }
            if (Number.isFinite(mb._laptopCharmedUntil) && mb._laptopCharmedUntil > cyc) {
                const rr = (mb.radius || 22) + 8;
                ctx.save();
                ctx.beginPath();
                ctx.arc(mb.position.x, mb.position.y, rr, 0, TAU);
                ctx.strokeStyle = "rgba(251, 146, 60, 0.72)";
                ctx.setLineDash([4, 4]);
                ctx.lineWidth = 1.8;
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.font = "900 13px Arial, sans-serif";
                ctx.textAlign = "center";
                ctx.fillStyle = "#fde68a";
                ctx.fillText("♟", mb.position.x, mb.position.y - rr - 4);
                ctx.restore();
            }
        }

        // Swarm nexus webs
        if (mobs._swarmWebs.length) {
            ctx.save();
            for (const w of mobs._swarmWebs) {
                ctx.beginPath(); ctx.moveTo(w[0], w[1]); ctx.lineTo(w[2], w[3]);
                ctx.strokeStyle = "rgba(16,185,129,0.38)"; ctx.lineWidth = 5; ctx.stroke();
                ctx.beginPath(); ctx.moveTo(w[0], w[1]); ctx.lineTo(w[2], w[3]);
                ctx.strokeStyle = "#34d399"; ctx.lineWidth = 1.6; ctx.setLineDash([6, 6]); ctx.stroke();
                ctx.setLineDash([]);
            }
            ctx.restore();
        }
        // Chrono zones
        for (const cz of mobs._chronoZones) {
            if (!inView(cz.x, cz.y, cz.r + 20)) continue;
            const alpha = Math.min(1, cz.t / 30);
            const prog = 1 - cz.t / Math.max(1, cz.maxT);
            ctx.save(); ctx.globalAlpha = alpha;
            ctx.beginPath(); ctx.arc(cz.x, cz.y, cz.r, 0, TAU);
            ctx.fillStyle = "rgba(34,211,238,0.12)"; ctx.fill();
            ctx.strokeStyle = "#22d3ee"; ctx.lineWidth = 2.2; ctx.setLineDash([8, 6]); ctx.stroke();
            ctx.setLineDash([]);
            ctx.beginPath(); ctx.arc(cz.x, cz.y, cz.r * (0.2 + 0.8 * prog), 0, TAU);
            ctx.strokeStyle = "rgba(251,191,36,0.75)"; ctx.lineWidth = 2; ctx.stroke();
            ctx.restore();
        }
        // Magnet polarity pulses
        for (const mp of mobs._magnetPulses) {
            if (!inView(mp.x, mp.y, mp.r + 20)) continue;
            const p = 1 - mp.t / Math.max(1, mp.maxT);
            const col = mp.pol > 0 ? "#ef4444" : "#38bdf8";
            ctx.save(); ctx.globalAlpha = Math.max(0.15, mp.t / Math.max(1, mp.maxT));
            ctx.beginPath(); ctx.arc(mp.x, mp.y, mp.r * (mp.pol > 0 ? 1 - p * 0.7 : 0.25 + p * 0.75), 0, TAU);
            ctx.strokeStyle = col; ctx.lineWidth = 3.5; ctx.stroke();
            ctx.restore();
        }
        // Prism laser telegraphs & active beams
        for (const pb of mobs._prismBeams) {
            const a = pb.t / Math.max(1, pb.maxT);
            ctx.save();
            for (const s of pb.segs) {
                if (pb.fire) {
                    ctx.beginPath(); ctx.moveTo(s[0], s[1]); ctx.lineTo(s[2], s[3]); ctx.lineTo(s[4], s[5]);
                    ctx.strokeStyle = `rgba(56,189,248,${0.48 * a})`; ctx.lineWidth = 14 * a; ctx.stroke();
                    ctx.beginPath(); ctx.moveTo(s[0], s[1]); ctx.lineTo(s[2], s[3]); ctx.lineTo(s[4], s[5]);
                    ctx.strokeStyle = `rgba(255,255,255,${0.95 * a})`; ctx.lineWidth = 3.5 * a; ctx.stroke();
                } else {
                    ctx.beginPath(); ctx.moveTo(s[2], s[3]); ctx.lineTo(s[4], s[5]);
                    ctx.setLineDash([7, 7]); ctx.strokeStyle = "rgba(56,189,248,0.55)"; ctx.lineWidth = 1.8; ctx.stroke();
                    ctx.setLineDash([]);
                }
            }
            ctx.restore();
        }
        // Healer tether beams
        if (mobs._healBeams.length) {
            for (const hb of mobs._healBeams) {
                const a = Math.max(0, hb.t / 14);
                ctx.save(); ctx.globalAlpha = a;
                ctx.beginPath(); ctx.moveTo(hb.x1, hb.y1); ctx.lineTo(hb.x2, hb.y2);
                ctx.strokeStyle = "#10b981"; ctx.lineWidth = 4; ctx.stroke();
                const f = 1 - a;
                ctx.beginPath(); ctx.arc(hb.x1 + (hb.x2 - hb.x1) * f, hb.y1 + (hb.y2 - hb.y1) * f, 5.5, 0, TAU);
                ctx.fillStyle = "#ecfdf5"; ctx.fill();
                ctx.restore();
            }
        }
        // Unique projectile rendering
        if (mobs._mimicShots.length) {
            for (const ms of mobs._mimicShots) {
                if (!inView(ms.x, ms.y, (ms.r || 12) + 32)) continue;
                ctx.save();
                ctx.translate(ms.x, ms.y);
                if (ms.kind === "wedge" || ms.kind === "wedgeShard") {
                    const s = ms.kind === "wedge" ? 13 : 8;
                    ctx.rotate(ms.ang || 0);
                    ctx.beginPath();
                    ctx.moveTo(s, 0); ctx.lineTo(-s * 0.7, -s * 0.72); ctx.lineTo(-s * 0.25, 0); ctx.lineTo(-s * 0.7, s * 0.72); ctx.closePath();
                    ctx.fillStyle = ms.col; ctx.fill();
                    ctx.strokeStyle = "#fef08a"; ctx.lineWidth = 1.6; ctx.stroke();
                } else if (ms.kind === "siphonRing") {
                    const pr = 1 - ms.life / Math.max(1, ms.maxLife || 74);
                    const ringR = ms.r + 6 + Math.sin(pr * Math.PI) * 5;
                    ctx.beginPath(); ctx.arc(0, 0, ringR, 0, TAU);
                    ctx.strokeStyle = "#34d399"; ctx.lineWidth = 3.2; ctx.stroke();
                    ctx.beginPath(); ctx.arc(0, 0, ringR * 0.45, 0, TAU);
                    ctx.fillStyle = "#ecfdf5"; ctx.fill();
                } else if (ms.kind === "ricochetNeedle" || ms.kind === "beamBolt") {
                    ctx.rotate(ms.ang || 0);
                    ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(14, 0);
                    ctx.strokeStyle = ms.col; ctx.lineWidth = 4.5; ctx.stroke();
                    ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(14, 0);
                    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.8; ctx.stroke();
                } else if (ms.kind === "glaiveShard" || ms.kind === "scrapShard") {
                    ctx.rotate(ms.spin || 0);
                    const s = ms.kind === "scrapShard" ? 11 : 9;
                    ctx.beginPath();
                    for (let k = 0; k < 6; k++) {
                        const ka = (k * Math.PI) / 3;
                        const rr = k % 2 === 0 ? s : s * 0.4;
                        if (k === 0) ctx.moveTo(Math.cos(ka) * rr, Math.sin(ka) * rr);
                        else ctx.lineTo(Math.cos(ka) * rr, Math.sin(ka) * rr);
                    }
                    ctx.closePath();
                    ctx.fillStyle = ms.col; ctx.fill();
                    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.4; ctx.stroke();
                } else if (ms.kind === "emberDiamond" || ms.kind === "prismShard" || ms.kind === "hiveNeedle" || ms.kind === "chronoBolt") {
                    ctx.rotate(ms.ang || 0);
                    const s = ms.r + 3;
                    ctx.beginPath();
                    ctx.moveTo(s * 1.4, 0); ctx.lineTo(0, -s * 0.65); ctx.lineTo(-s, 0); ctx.lineTo(0, s * 0.65); ctx.closePath();
                    ctx.fillStyle = ms.col; ctx.fill();
                    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.4; ctx.stroke();
                } else if (ms.kind === "crescentArc") {
                    ctx.rotate(ms.ang || 0);
                    ctx.beginPath();
                    ctx.arc(0, 0, ms.r + 6, -1.1, 1.1);
                    ctx.strokeStyle = ms.col; ctx.lineWidth = 4.2; ctx.stroke();
                    ctx.beginPath();
                    ctx.arc(2, 0, ms.r + 4, -0.85, 0.85);
                    ctx.strokeStyle = "#e0f2fe"; ctx.lineWidth = 1.8; ctx.stroke();
                } else if (ms.kind === "chevronDart") {
                    ctx.rotate(ms.ang || 0);
                    ctx.beginPath();
                    ctx.moveTo(10, 0); ctx.lineTo(-7, -6); ctx.lineTo(-3, 0); ctx.lineTo(-7, 6); ctx.closePath();
                    ctx.fillStyle = ms.col; ctx.fill();
                } else {
                    ctx.beginPath(); ctx.arc(0, 0, ms.r, 0, TAU);
                    ctx.fillStyle = ms.col; ctx.fill();
                    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5; ctx.stroke();
                }
                ctx.restore();
            }
        }
        // Distinct 5 Mobs Plus Variant Silhouettes
        if (newMobsOn) {
            for (const mb of mob) {
                if (!mb || !mb.alive || !mb.position) continue;
                const rm = mobs._roleMap.get(mb) || (mb._nid ? mobs._remoteRoles.get(mb._nid) : null);
                if (!rm) continue;
                const r = mb.radius || 22;
                const bx = mb.position.x, by = mb.position.y;
                if (!inView(bx, by, r + 64)) continue;
                const rot = rm.rot || cyc * 0.045;
                ctx.save();
                ctx.translate(bx, by);
                if (rm.role === "splitter") {
                    // Fractured tectonic pentagon with cyan fission nucleus & 3 orbiting shards
                    ctx.save(); ctx.rotate(mb.angle || 0);
                    ctx.beginPath();
                    for (let k = 0; k < 5; k++) {
                        const ka = (k * TAU) / 5;
                        if (k === 0) ctx.moveTo(Math.cos(ka) * r, Math.sin(ka) * r);
                        else ctx.lineTo(Math.cos(ka) * r, Math.sin(ka) * r);
                    }
                    ctx.closePath();
                    ctx.fillStyle = "#1e1b24"; ctx.fill();
                    ctx.strokeStyle = "#f97316"; ctx.lineWidth = 2.6; ctx.stroke();
                    for (let k = 0; k < 3; k++) {
                        const ka = (k * TAU) / 3 + 0.3;
                        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(ka) * r * 0.92, Math.sin(ka) * r * 0.92);
                        ctx.strokeStyle = "#22d3ee"; ctx.lineWidth = 2; ctx.stroke();
                    }
                    ctx.restore();
                    ctx.beginPath(); ctx.arc(0, 0, r * 0.32, 0, TAU);
                    ctx.fillStyle = "#22d3ee"; ctx.fill();
                    for (let k = 0; k < 3; k++) {
                        const sa = rot * 1.4 + (k * TAU) / 3;
                        ctx.beginPath(); ctx.arc(Math.cos(sa) * (r + 9), Math.sin(sa) * (r + 9), 4, 0, TAU);
                        ctx.fillStyle = "#fb923c"; ctx.fill();
                    }
                } else if (rm.role === "splitling") {
                    const va = Math.atan2(mb.velocity.y || 0, mb.velocity.x || 1);
                    ctx.rotate(va);
                    ctx.beginPath();
                    ctx.moveTo(r * 1.25, 0); ctx.lineTo(-r * 0.55, -r * 0.72); ctx.lineTo(-r * 0.25, 0); ctx.lineTo(-r * 0.55, r * 0.72); ctx.closePath();
                    ctx.fillStyle = "#f97316"; ctx.fill();
                    ctx.strokeStyle = "#22d3ee"; ctx.lineWidth = 2; ctx.stroke();
                } else if (rm.role === "healer") {
                    // Rotating triage halo + crisp white-edged emerald cross-prism
                    ctx.save(); ctx.rotate(rot);
                    ctx.beginPath(); ctx.arc(0, 0, r + 9, 0, TAU);
                    ctx.setLineDash([10, 7]); ctx.strokeStyle = "#34d399"; ctx.lineWidth = 2.4; ctx.stroke();
                    ctx.setLineDash([]);
                    for (let k = 0; k < 3; k++) {
                        const ka = (k * TAU) / 3;
                        ctx.beginPath(); ctx.arc(Math.cos(ka) * (r + 9), Math.sin(ka) * (r + 9), 4.5, 0, TAU);
                        ctx.fillStyle = "#ecfdf5"; ctx.fill(); ctx.strokeStyle = "#059669"; ctx.lineWidth = 1.5; ctx.stroke();
                    }
                    ctx.restore();
                    const arm = r * 0.92, thick = r * 0.36;
                    ctx.beginPath();
                    ctx.moveTo(-thick, -arm); ctx.lineTo(thick, -arm); ctx.lineTo(thick, -thick);
                    ctx.lineTo(arm, -thick); ctx.lineTo(arm, thick); ctx.lineTo(thick, thick);
                    ctx.lineTo(thick, arm); ctx.lineTo(-thick, arm); ctx.lineTo(-thick, thick);
                    ctx.lineTo(-arm, thick); ctx.lineTo(-arm, -thick); ctx.lineTo(-thick, -thick);
                    ctx.closePath();
                    ctx.fillStyle = "#10b981"; ctx.fill();
                    ctx.strokeStyle = "#ecfdf5"; ctx.lineWidth = 2.2; ctx.stroke();
                } else if (rm.role === "cloaker") {
                    // Phantom tri-fin chevron-wing
                    const isClk = !!(rm.cloaked || rm.clk);
                    const fa = Number.isFinite(rm.aimA) ? rm.aimA : (Number.isFinite(rm.aa) ? rm.aa : (mb.angle || 0));
                    ctx.rotate(fa);
                    ctx.beginPath();
                    ctx.moveTo(r * 1.25, 0);
                    ctx.lineTo(-r * 0.75, -r * 0.95);
                    ctx.lineTo(-r * 0.32, 0);
                    ctx.lineTo(-r * 0.75, r * 0.95);
                    ctx.closePath();
                    if (isClk) {
                        ctx.fillStyle = "rgba(99,102,241,0.12)"; ctx.fill();
                        ctx.setLineDash([5, 5]); ctx.strokeStyle = "rgba(165,180,252,0.52)"; ctx.lineWidth = 2; ctx.stroke();
                        ctx.setLineDash([]);
                    } else {
                        ctx.fillStyle = "#1e1b4b"; ctx.fill();
                        ctx.strokeStyle = "#818cf8"; ctx.lineWidth = 2.6; ctx.stroke();
                        ctx.beginPath(); ctx.arc(r * 0.35, 0, 4.5, 0, TAU);
                        ctx.fillStyle = "#e0e7ff"; ctx.fill();
                    }
                } else if (rm.role === "mimic") {
                    // Gold-chrome chameleon octagon + articulated weapon barrel + weapon label
                    const fa = Number.isFinite(rm.aimA) ? rm.aimA : (Number.isFinite(rm.aa) ? rm.aa : 0);
                    const gLabel = String(rm.mimicGun || rm.gun || "mimic").toLowerCase();
                    ctx.beginPath();
                    for (let k = 0; k < 8; k++) {
                        const ka = (k * TAU) / 8;
                        if (k === 0) ctx.moveTo(Math.cos(ka) * r, Math.sin(ka) * r);
                        else ctx.lineTo(Math.cos(ka) * r, Math.sin(ka) * r);
                    }
                    ctx.closePath();
                    ctx.fillStyle = "#1f2937"; ctx.fill();
                    ctx.strokeStyle = "#eab308"; ctx.lineWidth = 2.6; ctx.stroke();
                    ctx.save(); ctx.rotate(rot);
                    ctx.beginPath(); ctx.moveTo(0, -r * 0.48); ctx.lineTo(r * 0.48, 0); ctx.lineTo(0, r * 0.48); ctx.lineTo(-r * 0.48, 0); ctx.closePath();
                    ctx.fillStyle = "#facc15"; ctx.fill();
                    ctx.restore();
                    // Articulated turret barrel matching copied gun style
                    ctx.save(); ctx.rotate(fa);
                    const bCol = gLabel.includes("laser") || gLabel.includes("sniper") || gLabel.includes("rail") ? "#ef4444" : gLabel.includes("flame") ? "#fb923c" : "#facc15";
                    ctx.fillStyle = "#0f172a"; ctx.fillRect(r * 0.4, -5, r * 0.95, 10);
                    ctx.strokeStyle = bCol; ctx.lineWidth = 2; ctx.strokeRect(r * 0.4, -5, r * 0.95, 10);
                    ctx.restore();
                    ctx.font = "bold 10px Arial, sans-serif";
                    ctx.textAlign = "center";
                    ctx.fillStyle = "#fef08a";
                    ctx.fillText(gLabel.toUpperCase(), 0, -r - 10);
                } else if (rm.role === "reflector") {
                    // Cobalt hexagonal core + dual parabolic mirror shields
                    const sa = Number.isFinite(rm.shieldA) ? rm.shieldA : (rm.sa || 0);
                    ctx.beginPath();
                    for (let k = 0; k < 6; k++) {
                        const ka = (k * TAU) / 6;
                        if (k === 0) ctx.moveTo(Math.cos(ka) * r, Math.sin(ka) * r);
                        else ctx.lineTo(Math.cos(ka) * r, Math.sin(ka) * r);
                    }
                    ctx.closePath();
                    ctx.fillStyle = "#0f172a"; ctx.fill();
                    ctx.strokeStyle = "#0284c7"; ctx.lineWidth = 2.6; ctx.stroke();
                    ctx.beginPath(); ctx.arc(0, 0, r * 0.42, 0, TAU);
                    ctx.fillStyle = "#38bdf8"; ctx.fill();
                    // Primary parabolic front mirror + rear capacitor arc
                    ctx.beginPath(); ctx.arc(0, 0, r + 14, sa - 1.05, sa + 1.05);
                    ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 6.5; ctx.stroke();
                    ctx.beginPath(); ctx.arc(0, 0, r + 16, sa - 0.85, sa + 0.85);
                    ctx.strokeStyle = "#e0f2fe"; ctx.lineWidth = 2; ctx.stroke();
                    ctx.beginPath(); ctx.arc(0, 0, r + 9, sa + Math.PI - 0.55, sa + Math.PI + 0.55);
                    ctx.strokeStyle = "#0369a1"; ctx.lineWidth = 3.5; ctx.stroke();
                }
                ctx.restore();
            }
        }
        // 4 Brand-New Mobs Plus Geometric Boss Silhouettes
        if (coopBossOn) {
            const drawCustomBoss = (bx, by, r, ty, bst) => {
                const rot = (bst && bst.rot) || cyc * 0.032;
                const rot2 = (bst && bst.rot2) || -cyc * 0.022;
                ctx.save(); ctx.translate(bx, by);
                if (ty === "chronoWardenBoss") {
                    if (bst && Array.isArray(bst.afterimages)) {
                        for (const ai of bst.afterimages) {
                            ctx.save(); ctx.translate(ai.x - bx, ai.y - by); ctx.rotate(ai.rot);
                            ctx.globalAlpha = ai.t / 22 * 0.4;
                            ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
                            ctx.strokeStyle = "#22d3ee"; ctx.lineWidth = 3; ctx.stroke();
                            ctx.restore();
                        }
                    }
                    // Counter-rotating notched clockwork gear rings
                    ctx.save(); ctx.rotate(rot);
                    for (let k = 0; k < 12; k++) {
                        const ka = (k * TAU) / 12;
                        ctx.beginPath();
                        ctx.moveTo(Math.cos(ka) * (r - 2), Math.sin(ka) * (r - 2));
                        ctx.lineTo(Math.cos(ka) * (r + 12), Math.sin(ka) * (r + 12));
                        ctx.strokeStyle = "#f59e0b"; ctx.lineWidth = 6; ctx.stroke();
                    }
                    ctx.restore();
                    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
                    ctx.fillStyle = "#0f172a"; ctx.fill();
                    ctx.strokeStyle = "#22d3ee"; ctx.lineWidth = 4; ctx.stroke();
                    ctx.beginPath(); ctx.arc(0, 0, r * 0.72, 0, TAU);
                    ctx.strokeStyle = "#fbbf24"; ctx.lineWidth = 2; ctx.stroke();
                    // Two sweeping clock hands
                    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(rot * 1.8) * r * 0.68, Math.sin(rot * 1.8) * r * 0.68);
                    ctx.strokeStyle = "#22d3ee"; ctx.lineWidth = 4; ctx.stroke();
                    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(rot2 * 0.6) * r * 0.46, Math.sin(rot2 * 0.6) * r * 0.46);
                    ctx.strokeStyle = "#fbbf24"; ctx.lineWidth = 5; ctx.stroke();
                    ctx.beginPath(); ctx.arc(0, 0, 10, 0, TAU); ctx.fillStyle = "#ecfeff"; ctx.fill();
                } else if (ty === "prismArchitectBoss") {
                    const satR = r + 52;
                    for (let s = 0; s < 3; s++) {
                        const sa = rot + (s * TAU) / 3;
                        const sx = Math.cos(sa) * satR, sy = Math.sin(sa) * satR;
                        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(sx, sy);
                        ctx.strokeStyle = "rgba(56,189,248,0.28)"; ctx.lineWidth = 2; ctx.stroke();
                        ctx.save(); ctx.translate(sx, sy); ctx.rotate(sa);
                        ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-10, -13); ctx.lineTo(-10, 13); ctx.closePath();
                        ctx.fillStyle = "#0284c7"; ctx.fill();
                        ctx.strokeStyle = "#e0f2fe"; ctx.lineWidth = 2.2; ctx.stroke();
                        ctx.restore();
                    }
                    ctx.save(); ctx.rotate(rot2);
                    ctx.beginPath();
                    for (let k = 0; k < 8; k++) {
                        const ka = (k * TAU) / 8;
                        const rr = k % 2 === 0 ? r : r * 0.72;
                        if (k === 0) ctx.moveTo(Math.cos(ka) * rr, Math.sin(ka) * rr);
                        else ctx.lineTo(Math.cos(ka) * rr, Math.sin(ka) * rr);
                    }
                    ctx.closePath();
                    ctx.fillStyle = "#082f49"; ctx.fill();
                    ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 3.5; ctx.stroke();
                    ctx.beginPath();
                    for (let k = 0; k < 3; k++) {
                        const ka = (k * TAU) / 3;
                        if (k === 0) ctx.moveTo(Math.cos(ka) * r * 0.55, Math.sin(ka) * r * 0.55);
                        else ctx.lineTo(Math.cos(ka) * r * 0.55, Math.sin(ka) * r * 0.55);
                    }
                    ctx.closePath();
                    ctx.fillStyle = "#e0f2fe"; ctx.fill();
                    ctx.restore();
                } else if (ty === "magnetSovereignBoss") {
                    const pol = (bst && bst.pol) || (bst && bst.polarity) || 1;
                    const plates = bst && Number.isFinite(bst.plates) ? bst.plates : (bst && Number.isFinite(bst.pl) ? bst.pl : 6);
                    // Split Crimson/Cyan Polarity Core
                    ctx.save(); ctx.rotate(rot2 * 0.5);
                    ctx.beginPath(); ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2); ctx.closePath();
                    ctx.fillStyle = "#ef4444"; ctx.fill();
                    ctx.beginPath(); ctx.arc(0, 0, r, Math.PI / 2, Math.PI * 1.5); ctx.closePath();
                    ctx.fillStyle = "#0284c7"; ctx.fill();
                    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
                    ctx.strokeStyle = pol > 0 ? "#fca5a5" : "#7dd3fc"; ctx.lineWidth = 4; ctx.stroke();
                    ctx.beginPath(); ctx.arc(0, 0, r * 0.45, 0, TAU);
                    ctx.fillStyle = "#0f172a"; ctx.fill();
                    ctx.restore();
                    for (let p = 0; p < plates; p++) {
                        const pa = rot * 1.2 + (p * TAU) / Math.max(1, plates);
                        ctx.save(); ctx.translate(Math.cos(pa) * (r + 22), Math.sin(pa) * (r + 22)); ctx.rotate(pa);
                        ctx.fillStyle = "#94a3b8"; ctx.fillRect(-5, -11, 10, 22);
                        ctx.strokeStyle = "#f8fafc"; ctx.lineWidth = 1.8; ctx.strokeRect(-5, -11, 10, 22);
                        ctx.restore();
                    }
                } else if (ty === "swarmNexusBoss") {
                    const ho = (bst && (bst.hatchOpen || bst.ho)) || 0;
                    // 4 articulating corner hatch bays
                    for (let k = 0; k < 4; k++) {
                        const ka = rot * 0.4 + (k * TAU) / 4 + Math.PI / 4;
                        const dist = r * (0.68 + ho * 0.25);
                        ctx.save(); ctx.translate(Math.cos(ka) * dist, Math.sin(ka) * dist); ctx.rotate(ka);
                        ctx.fillStyle = "#064e3b"; ctx.fillRect(-10, -14, 22, 28);
                        ctx.strokeStyle = "#34d399"; ctx.lineWidth = 2.2; ctx.strokeRect(-10, -14, 22, 28);
                        ctx.restore();
                    }
                    // Hex honeycomb hull
                    ctx.save(); ctx.rotate(rot * 0.4);
                    ctx.beginPath();
                    for (let k = 0; k < 6; k++) {
                        const ka = (k * TAU) / 6;
                        if (k === 0) ctx.moveTo(Math.cos(ka) * r, Math.sin(ka) * r);
                        else ctx.lineTo(Math.cos(ka) * r, Math.sin(ka) * r);
                    }
                    ctx.closePath();
                    ctx.fillStyle = "#052e16"; ctx.fill();
                    ctx.strokeStyle = "#10b981"; ctx.lineWidth = 3.5; ctx.stroke();
                    ctx.beginPath();
                    for (let k = 0; k < 6; k++) {
                        const ka = (k * TAU) / 6;
                        if (k === 0) ctx.moveTo(Math.cos(ka) * r * 0.44, Math.sin(ka) * r * 0.44);
                        else ctx.lineTo(Math.cos(ka) * r * 0.44, Math.sin(ka) * r * 0.44);
                    }
                    ctx.closePath();
                    ctx.fillStyle = "#34d399"; ctx.fill();
                    ctx.restore();
                }
                ctx.restore();
            };

            if (!mobs._modIsAuthority()) {
                for (const cb of mobs._remoteCustomBosses) {
                    const mb = mobs._resolveModMobByNid(cb.nid);
                    if (!mb || !mb.alive) continue;
                    const frz = Number.isFinite(mb._cursedFrozenUntil) && mb._cursedFrozenUntil > cyc;
                    const jx = frz ? (Math.sin(cyc * 3.1) * 4.2 + (Math.random() - 0.5) * 3.2) : 0;
                    const jy = frz ? (Math.cos(cyc * 3.7) * 4.2 + (Math.random() - 0.5) * 3.2) : 0;
                    drawCustomBoss(mb.position.x + jx, mb.position.y + jy, mb.radius || 60, cb.ty, cb);
                }
            }
            for (const mb of mob) {
                if (!mb || !mb.alive) continue;
                if (mb.isCustomBoss) {
                    const bst = mobs._customBossMap.get(mb);
                    if (bst) {
                        const frz = Number.isFinite(mb._cursedFrozenUntil) && mb._cursedFrozenUntil > cyc;
                        const jx = frz ? (Math.sin(cyc * 3.1) * 4.2 + (Math.random() - 0.5) * 3.2) : 0;
                        const jy = frz ? (Math.cos(cyc * 3.7) * 4.2 + (Math.random() - 0.5) * 3.2) : 0;
                        drawCustomBoss(mb.position.x + jx, mb.position.y + jy, mb.radius || 60, bst.type, bst);
                    }
                    continue;
                }
                const rm = mobs._roleMap.get(mb) || (mb._nid ? mobs._remoteRoles.get(mb._nid) : null);
                if (mb._isSwarmBomber || (rm && rm.role === "swarmBomber")) {
                    const r = mb.radius || 16;
                    const va = Math.atan2(mb.velocity.y || 0, mb.velocity.x || 1);
                    ctx.save();
                    ctx.translate(mb.position.x, mb.position.y);
                    ctx.rotate(va);
                    ctx.beginPath();
                    ctx.moveTo(r * 1.3, 0);
                    ctx.lineTo(-r * 0.8, -r * 0.85);
                    ctx.lineTo(-r * 0.3, 0);
                    ctx.lineTo(-r * 0.8, r * 0.85);
                    ctx.closePath();
                    ctx.fillStyle = "#064e3b";
                    ctx.fill();
                    ctx.strokeStyle = "#34d399";
                    ctx.lineWidth = 2;
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.arc(-r * 0.15, 0, 3.8 + Math.sin(cyc * 0.35) * 1.1, 0, TAU);
                    ctx.fillStyle = "#a7f3d0";
                    ctx.fill();
                    ctx.restore();
                }
            }
        }
        if (typeof ctx !== "undefined" && typeof mob !== "undefined") {
            for (let i = 0; i < mob.length; i++) {
                const mb = mob[i];
                if (!mb || !mb.alive || !Number.isFinite(mb._cursedFrozenUntil) || mb._cursedFrozenUntil <= cyc || !mb.position) continue;
                const r = (mb.radius || 22) + 8;
                if (!inView(mb.position.x, mb.position.y, r + 24)) continue;
                const jx = Math.sin(cyc * 3.1 + i * 2.1) * 4.4 + (Math.random() - 0.5) * 3.6;
                const jy = Math.cos(cyc * 3.7 + i * 1.7) * 4.4 + (Math.random() - 0.5) * 3.6;
                ctx.save();
                ctx.translate(mb.position.x + jx, mb.position.y + jy);
                ctx.beginPath();
                ctx.arc(0, 0, r, 0, TAU);
                ctx.strokeStyle = "rgba(192, 132, 252, 0.88)";
                ctx.lineWidth = 2.6;
                ctx.stroke();
                // Tremor brackets & Snake/Fangs bind lines
                for (let side = -1; side <= 1; side += 2) {
                    const angOff = side > 0 ? 0 : Math.PI;
                    ctx.beginPath();
                    ctx.arc(0, 0, r + 6 + (cyc % 3), angOff - 0.55, angOff + 0.55);
                    ctx.strokeStyle = "rgba(250, 204, 21, 0.8)";
                    ctx.lineWidth = 2;
                    ctx.stroke();
                }
                ctx.restore();
            }
        }
        mobs.drawEnemyNames();
    },
    drawEnemyNames() {
        if (typeof localSettings === "undefined" || !localSettings.showEnemyNames) return;
        if (typeof ctx === "undefined" || !ctx || typeof mob === "undefined") return;
        const camX = (typeof m !== "undefined" && m.pos && Number.isFinite(m.pos.x)) ? m.pos.x : 0;
        const camY = (typeof m !== "undefined" && m.pos && Number.isFinite(m.pos.y)) ? m.pos.y : 0;
        const hasCam = typeof m !== "undefined" && !!m.pos;
        const zoom = (typeof simulation !== "undefined" && Number.isFinite(simulation.zoom) && simulation.zoom > 0)
            ? Math.max(0.38, Math.min(1.2, simulation.zoom))
            : 0.7;
        const basePx = Math.round(16 / zoom);
        const bossPx = Math.round(21 / zoom);
        const padX = Math.round(7 / zoom);
        const padY = Math.round(3 / zoom);
        const rad = Math.round(5 / zoom);
        ctx.save();
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.lineJoin = "round";
        for (const mb of mob) {
            if (!mb || !mb.alive || mb.isMobBullet || mb.isGhost || mb.shield) continue;
            const rm = (mobs._roleMap && mobs._roleMap.get(mb)) || (mb._nid && mobs._remoteRoles && mobs._remoteRoles.get(mb._nid));
            if (rm && (rm.cloaked || rm.clk)) continue;
            if (hasCam && (Math.abs(mb.position.x - camX) > 2200 || Math.abs(mb.position.y - camY) > 1600)) continue;
            const label = mobs.getDisplayName(mb);
            if (!label) continue;
            const topY = (mb.bounds && Number.isFinite(mb.bounds.min.y))
                ? mb.bounds.min.y
                : (mb.position.y - (mb.radius || 24));
            const fontPx = mb.isBoss ? bossPx : basePx;
            const yOffset = (mb.isBoss ? 18 : (rm && rm.role === "mimic" ? 24 : 12)) / zoom;
            const x = mb.position.x;
            const y = topY - yOffset;
            ctx.font = `700 ${fontPx}px Arial, sans-serif`;
            const tw = (typeof ctx.measureText === "function" ? (ctx.measureText(label)?.width || (label.length * fontPx * 0.56)) : (label.length * fontPx * 0.56));
            const boxW = tw + padX * 2;
            const boxH = fontPx + padY * 2;
            const bx = x - boxW * 0.5;
            const by = y - boxH + padY * 0.6;
            ctx.fillStyle = mb.isBoss ? "rgba(69, 10, 10, 0.78)" : "rgba(15, 23, 42, 0.72)";
            if (typeof ctx.roundRect === "function") {
                ctx.beginPath();
                ctx.roundRect(bx, by, boxW, boxH, rad);
                ctx.fill();
            } else {
                ctx.fillRect(bx, by, boxW, boxH);
            }
            ctx.lineWidth = Math.max(3, Math.round(3.5 / zoom));
            ctx.strokeStyle = "rgba(15, 23, 42, 0.95)";
            ctx.strokeText(label, x, y);
            ctx.fillStyle = mb.isBoss ? "#fca5a5" : "#f8fafc";
            ctx.fillText(label, x, y);
        }
        ctx.restore();
    },
    statusInvincible(who, cycles = 30) {
        if (!who.alive || cycles <= 0) return;
        mobs.initializeInvulnerability(who);
        const endCycle = simulation.cycle + cycles;
        for (const status of who.status) {
            if (status.type === "immune") {
                status.endCycle = Math.max(status.endCycle, endCycle);
                who.statusImmuneUntilCycle = status.endCycle;
                return;
            }
        }
        who.statusImmuneUntilCycle = endCycle;
        who.status.push({
            type: "immune",
            endCycle,
            effect() {
                if (!who.alive || who.isPhaseInvulnerable || simulation.cycle >= this.endCycle) return;
                // Scripted boss phases retain their own outline until migrated.
                ctx.beginPath();
                const vertices = who.vertices;
                ctx.moveTo(vertices[0].x, vertices[0].y);
                for (let i = 1; i < vertices.length; i++) ctx.lineTo(vertices[i].x, vertices[i].y);
                ctx.closePath();
                ctx.lineWidth = 13 + 5 * Math.random();
                ctx.strokeStyle = `rgba(255,255,255,${0.5 + 0.2 * Math.random()})`;
                ctx.stroke();
            },
            endEffect() {
                if (who.statusImmuneUntilCycle === this.endCycle) who.statusImmuneUntilCycle = 0;
            },
        });
    },
    // Keep scripted boss phases independent of temporary status immunity.
    // Leave damageReduction writable: regression and other effects multiply it during immunity.
    initializeInvulnerability(who) {
        if (Object.hasOwn(who, "isPhaseInvulnerable")) return;
        who.isPhaseInvulnerable = !!who.isInvulnerable;
        Object.defineProperties(who, {
            isInvulnerable: {
                configurable: true,
                enumerable: true,
                get() { return this.isPhaseInvulnerable || simulation.cycle < this.statusImmuneUntilCycle; },
                set(value) { this.isPhaseInvulnerable = value; },
            },
        });
    },
    statusSlow(who, cycles = 60) {
        applySlow(who)
        //look for mobs near the target
        if (tech.isAoESlow) {
            const range2 = (200 + 170 * Math.random()) ** 2
            for (let i = 0, len = mob.length; i < len; i++) {
                if (who !== mob[i] && Vector.magnitudeSquared(Vector.sub(who.position, mob[i].position)) < range2 + mob[i].radius) applySlow(mob[i])
            }
            simulation.drawList.push({
                x: who.position.x,
                y: who.position.y,
                radius: Math.sqrt(range2),
                color: "rgba(0,100,255,0.05)",
                time: simulation.drawTime
            });
        }

        function applySlow(whom) {
            if (!whom.shield && !whom.isShielded && !whom.isInvulnerable && whom.alive) {
                if (tech.isIceMaxHealthLoss && whom.health > 0.66 && whom.damageReduction > 0) whom.health = 0.66
                if (tech.isIceKill && whom.health < 0.34 && whom.damageReduction > 0 && whom.alive) {
                    whom.damage(Infinity)
                    simulation.drawList.push({
                        x: whom.position.x,
                        y: whom.position.y,
                        radius: whom.radius * 1.2,
                        color: "rgb(0,100,255)",
                        time: 8
                    });
                    simulation.drawList.push({
                        x: whom.position.x,
                        y: whom.position.y,
                        radius: whom.radius * 0.7,
                        color: "rgb(0,100,255)",
                        time: 12
                    });
                    simulation.drawList.push({
                        x: whom.position.x,
                        y: whom.position.y,
                        radius: whom.radius * 0.4,
                        color: "rgb(0,100,255)",
                        time: 16
                    });
                }
                if (whom.isBoss) cycles = Math.floor(cycles * 0.25)
                let i = whom.status.length
                while (i--) {
                    if (whom.status[i].type === "slow") whom.status.splice(i, 1); //remove other "slow" effects on this mob
                }
                whom.isSlowed = true;
                whom.status.push({
                    effect() {
                        if (whom.speed > 1) {
                            const drag = 0.94
                            Matter.Body.setVelocity(whom, {
                                x: whom.velocity.x * drag,
                                y: whom.velocity.y * drag
                            });
                        }
                        Matter.Body.setAngularVelocity(whom, 0);
                        ctx.beginPath();
                        ctx.moveTo(whom.vertices[0].x, whom.vertices[0].y);
                        for (let j = 1, len = whom.vertices.length; j < len; ++j) {
                            ctx.lineTo(whom.vertices[j].x, whom.vertices[j].y);
                        }
                        ctx.lineTo(whom.vertices[0].x, whom.vertices[0].y);
                        ctx.strokeStyle = "rgba(0,100,255,0.8)";
                        ctx.lineWidth = 15;
                        ctx.stroke();
                        ctx.fillStyle = whom.fill
                        ctx.fill();
                    },
                    endEffect() {
                        //check to see if there are not other freeze effects?
                        whom.isSlowed = false;
                    },
                    type: "slow",
                    endCycle: simulation.cycle + cycles,
                })
            }
        }
    },
    statusStun(who, cycles = 180) {
        if (!who.shield && !who.isShielded && !who.isInvulnerable) {
            if (who.speed > 3) {
                Matter.Body.setVelocity(who, {
                    x: who.velocity.x * 0.8,
                    y: who.velocity.y * 0.8
                });
            }
            Matter.Body.setAngularVelocity(who, who.angularVelocity * 0.8);
            //remove other "stun" effects on this mob
            let i = who.status.length
            while (i--) {
                if (who.status[i].type === "stun") who.status.splice(i, 1);
            }
            who.isStunned = true;
            who.status.push({
                effect() {
                    if (who.memory !== Infinity) {
                        who.seePlayer.yes = false;
                        who.seePlayer.recall = 0;
                        who.seePlayer.position = {
                            x: who.position.x + 100 * (Math.random() - 0.5),
                            y: who.position.y + 100 * (Math.random() - 0.5)
                        }
                    } else {
                        Matter.Body.setVelocity(who, {
                            x: who.velocity.x * 0.6,
                            y: who.velocity.y * 0.6
                        });
                    }
                    if (who.velocity.y < 2) who.force.y += who.mass * 0.0004 //extra gravity

                    //draw health bar
                    // const h = who.radius * 0.3;
                    // const w = who.radius * 2;
                    // const x = who.position.x - w / 2;
                    // const y = who.position.y - w * 0.7;
                    // ctx.fillStyle = "rgba(100, 100, 100, 0.3)";
                    // ctx.fillRect(x, y, w, h);
                    // ctx.fillStyle = `rgba(${Math.floor(255 * Math.random())},${Math.floor(255 * Math.random())},${Math.floor(255 * Math.random())},0.5)`
                    // ctx.fillRect(x, y, w * who.health, h);
                    ctx.fillStyle = `rgba(${Math.floor(255 * Math.random())},${Math.floor(255 * Math.random())},${Math.floor(255 * Math.random())},0.5)`

                    //draw fill inside mob
                    ctx.beginPath();
                    ctx.moveTo(who.vertices[0].x, who.vertices[0].y);
                    for (let j = 1, len = who.vertices.length; j < len; ++j) {
                        ctx.lineTo(who.vertices[j].x, who.vertices[j].y);
                    }
                    ctx.lineTo(who.vertices[0].x, who.vertices[0].y);
                    ctx.fill();
                },
                endEffect() {
                    who.isStunned = false
                },
                type: "stun",
                endCycle: simulation.cycle + cycles * (who.isBoss ? 0.2 : 1),
            })
        }
    },
    statusDoT(who, tickDamage, cycles = 180, isBypassShield = false) {
        if ((!who.isShielded || isBypassShield) && !who.isInvulnerable && who.alive && who.damageReduction > 0) {
            if (who.status.length >= 20) {
                let dotCount = 0;
                let lastDot = null;
                let mergedDot = null;
                for (let i = 0; i < who.status.length; i++) {
                    const status = who.status[i];
                    if (status.type === "dot" && !!status.isBypassShield === !!isBypassShield) {
                        dotCount++;
                        lastDot = status;
                        if (status.stacks > 1) mergedDot = status;
                    }
                }
                if (dotCount >= 20) {
                    const dot = mergedDot || lastDot;
                    // checkStatus runs the effect before removing it, including on endCycle + 1.
                    const incomingTicks = Math.max(0, Math.floor((cycles - 28) / 30) + 1);
                    if (incomingTicks === 0) return;
                    const incomingStart = simulation.cycle + 29;
                    const incomingEnd = incomingStart + 30 * (incomingTicks - 1);
                    let nextTick = dot.startCycle + 30 * Math.max(0, Math.ceil((simulation.cycle - dot.startCycle) / 30));
                    if (nextTick === dot.lastTickCycle) nextTick += 30;
                    const remainingTicks = Math.max(0, Math.floor((dot.endCycle + 1 - nextTick) / 30) + 1);
                    const remainingDamage = remainingTicks > 0 ? dot.dmg * remainingTicks : 0;
                    const incomingDamage = tickDamage * incomingTicks;
                    const totalDamage = remainingDamage + incomingDamage;
                    const oldStacks = remainingTicks > 0 ? dot.stacks : 0;
                    const oldEnd = dot.mergeEndCycle ?? nextTick + 30 * (remainingTicks - 1);
                    // Weight the finish time by unspent damage; retain the unrounded average across merges.
                    const incomingWeight = remainingDamage === Infinity ? (incomingDamage === Infinity ? 0.5 : 0) :
                        incomingDamage === Infinity ? 1 : totalDamage > 0 ? incomingDamage / totalDamage : 1 / (oldStacks + 1);
                    const averageEnd = remainingTicks > 0 ? oldEnd + (incomingEnd - oldEnd) * incomingWeight : incomingEnd;
                    // Keep the pending tick instead of postponing damage every time another hit arrives.
                    if (remainingTicks === 0) nextTick = incomingStart;
                    const ticks = Math.max(1, Math.round((averageEnd - nextTick) / 30) + 1);
                    dot.dmg = totalDamage / ticks;
                    dot.startCycle = nextTick;
                    dot.endCycle = nextTick + 30 * (ticks - 1);
                    dot.mergeEndCycle = averageEnd;
                    dot.stacks = oldStacks + 1;
                    return;
                }
            }
            who.status.push({
                isBypassShield,
                effect() {
                    if (simulation.cycle >= this.startCycle && (simulation.cycle - this.startCycle) % 30 === 0) {
                        this.lastTickCycle = simulation.cycle;
                        let dmg = tech.radioactiveDamage * this.dmg
                        if (tech.isRadStackDamage) {
                            let stackCount = who.status.length;
                            for (let i = 0; i < who.status.length; i++) {
                                if (who.status[i].type === "dot") stackCount += who.status[i].stacks - 1;
                            }
                            dmg *= 1 + 0.07 * stackCount;
                        }
                        if (who.isInvulnerable || who.damageReduction === 0) {
                            this.endCycle = 0 //invulnerability clears radiation
                            simulation.drawList.push({ //add dmg to draw queue
                                x: who.position.x + (Math.random() - 0.5) * who.radius * 0.5,
                                y: who.position.y + (Math.random() - 0.5) * who.radius * 0.5,
                                radius: Math.log(dmg + 1.1) * 30,
                                color: "rgb(255, 255, 255)",
                                time: simulation.drawTime * 3
                            });
                        } else {
                            // requestAnimationFrame(() => { who.damage(dmg) });
                            who.damage(dmg, this.isBypassShield);
                            simulation.drawList.push({ //add dmg to draw queue
                                x: who.position.x + (Math.random() - 0.5) * who.radius * 0.5,
                                y: who.position.y + (Math.random() - 0.5) * who.radius * 0.5,
                                radius: Math.log(dmg + 1.1) * 40 * who.damageReduction + 3,
                                color: "rgba(0,80,80,0.9)",
                                time: simulation.drawTime
                            });
                        }
                    }
                },
                endEffect() { },
                dmg: tickDamage,
                stacks: 1, //logical radiation stacks for decay chain, even when represented by one effect
                lastTickCycle: -Infinity,
                mergeEndCycle: null,
                type: "dot",
                endCycle: simulation.cycle + cycles,
                startCycle: simulation.cycle + 29 //makes sure it doesn't tick on first application
            })
        }
    },
    deathCount: 0,
    mobSpawnWithHealth: 1,
    setMobSpawnHealth() {
        mobs.mobSpawnWithHealth = 0.88 ** (tech.mobSpawnWithHealth)
    },
    //**********************************************************************************************
    //**********************************************************************************************
    spawn(xPos, yPos, sides, radius, color) {
        let i = mob.length;
        mob[i] = Matter.Bodies.polygon(xPos, yPos, sides, radius, {
            //inertia: Infinity, //prevents rotation
            mob: true,
            density: 0.001,
            //friction: 0,
            frictionAir: 0.005,
            //frictionStatic: 0,
            restitution: 0.5,
            collisionFilter: {
                group: 0,
                category: cat.mob,
                mask: cat.player | cat.map | cat.body | cat.bullet | cat.mob
            },
            onHit: undefined,
            alive: true,
            index: i,
            health: mobs.mobSpawnWithHealth,
            accelMag: 0.001 * simulation.accelScale,
            cd: 0, //game cycle when cooldown will be over
            delay: 60, //static: time between cooldowns
            fill: color,
            stroke: "#000",
            seePlayer: {
                yes: false,
                recall: 0,
                position: {
                    x: xPos,
                    y: yPos
                }
            },
            radius: radius,
            spawnPos: {
                x: xPos,
                y: yPos
            },
            healthBar1() {
                const h = this.radius * 0.3;
                const w = this.radius * 2;
                const x = this.position.x - w / 2;
                const y = this.position.y - w * 0.7;
                ctx.fillStyle = "rgba(100, 100, 100, 0.3)";
                ctx.fillRect(x, y, w, h);
                ctx.fillStyle = "rgba(255,0,0,0.7)";
                ctx.fillRect(x, y, w * this.health, h);
            },
            healthBar2() {
                const x1 = this.position.x - this.radius
                const x2 = this.position.x + this.radius
                const y = this.position.y - this.radius
                ctx.lineWidth = this.radius * 0.27;

                ctx.beginPath()
                ctx.moveTo(x1, y);
                ctx.lineTo(x2, y)
                ctx.strokeStyle = "rgba(100, 100, 100, 0.3)";
                ctx.stroke()

                ctx.beginPath()
                ctx.moveTo(x1, y);
                ctx.lineTo(x1 + 2 * this.radius * this.health, y)
                ctx.strokeStyle = "rgba(255, 0, 100, 0.8)";
                ctx.stroke()
            },
            healthBar3() {
                const arc = 3 / 2 * Math.PI
                ctx.lineWidth = this.radius * 0.25;
                // ctx.strokeStyle = `rgb(${Math.floor(100 + 150 * Math.random())},0,${Math.floor(100 + 150 * Math.random())})`;
                ctx.strokeStyle = `rgb(${Math.floor(150 + 50 * Math.random())},0,${Math.floor(150 + 50 * Math.random())})`;

                ctx.beginPath()
                ctx.arc(this.position.x, this.position.y, this.radius * 1.5, arc - this.health, arc + this.health,);
                ctx.stroke()
            },
            healthBar4() {
                const w = this.radius * 0.43;
                const x = this.position.x - this.radius;
                const y = this.position.y - this.radius * 1.4;
                ctx.fillStyle = "rgba(100, 100, 100, 0.3)";
                ctx.fillRect(x, y, this.radius * 2, w);
                let health
                if (this.health > 0.5) {
                    ctx.fillStyle = "#000";
                    health = 2 * (this.health - 0.5)
                } else {
                    ctx.fillStyle = "#fff";
                    health = 2 * this.health
                }
                for (let j = 0; j < 4; j++) {
                    if (health > j * 0.25) {
                        ctx.fillRect(x + (j * 0.52) * this.radius, y, w, w);
                    }
                }
            },
            healthBar5() { //healthBar1 but 1.8x wider and 1.1x taller with a black outline, the extra height goes up so the bottom edge matches healthBar1
                const h = this.radius * 0.33;
                const w = this.radius * 3.6;
                const x = this.position.x - w / 2;
                const y = this.position.y - this.radius * 1.1 - h;
                ctx.fillStyle = "rgba(100, 100, 100, 0.3)";
                ctx.fillRect(x, y, w, h);
                ctx.fillStyle = spawn.tier5Color;
                ctx.fillRect(x, y, w * this.health, h);
                ctx.lineWidth = 0.114 * this.radius; //scales with the bar, 4 at radius 35
                ctx.strokeStyle = "#000";
                ctx.strokeRect(x, y, w, h);
            },
            status: [], // [ { effect(), endCycle } ]
            checkStatus() {
                let j = this.status.length;
                while (j--) {
                    this.status[j].effect();
                    if (this.status[j].endCycle < simulation.cycle) {
                        this.status[j].endEffect();
                        this.status.splice(j, 1);
                    }
                }
            },
            isSlowed: false,
            isStunned: false,
            seeAtDistance2: Infinity, //sqrt(4000000) = 2000 = max seeing range
            isOffScreen() { //undoes the camera transform in simulation.camera() to find the visible area in world units
                const scale = simulation.zoom / simulation.edgeZoomOutSmooth
                return Math.abs(this.position.x - canvas.width2 + m.transX) > canvas.width2 / scale + this.radius ||
                    Math.abs(this.position.y - canvas.height2 + m.transY) > canvas.height2 / scale + this.radius
            },
            distanceToPlayer() {
                const tgt = (this._jaydenAlly && this._jaydenAllyTarget && this._jaydenAllyTarget.alive && this._jaydenAllyTarget.position)
                    ? this._jaydenAllyTarget.position
                    : player.position;
                const dx = this.position.x - tgt.x;
                const dy = this.position.y - tgt.y;
                return Math.sqrt(dx * dx + dy * dy);
            },
            distanceToPlayer2() {
                const tgt = (this._jaydenAlly && this._jaydenAllyTarget && this._jaydenAllyTarget.alive && this._jaydenAllyTarget.position)
                    ? this._jaydenAllyTarget.position
                    : player.position;
                const dx = this.position.x - tgt.x;
                const dy = this.position.y - tgt.y;
                return dx * dx + dy * dy;
            },
            playerTarget() { //where the mob aims, the player, or while cloaked the last place this mob saw the player
                if (this._jaydenAlly && this._jaydenAllyTarget && this._jaydenAllyTarget.alive && this._jaydenAllyTarget.position) {
                    return this._jaydenAllyTarget.position;
                }
                return m.isCloak ? this.seePlayer.position : player.position
            },
            gravity() {
                this.force.y += this.mass * this.g;
            },
            seePlayerFreq: Math.floor(30 + 30 * Math.random()), //how often NPC checks to see where player is, lower numbers have better vision
            foundPlayer() {
                this.locatePlayer();
                if (!this.seePlayer.yes) {
                    this.alertNearByMobs();
                    this.seePlayer.yes = true;
                }
            },
            lostPlayer() {
                this.seePlayer.yes = false;
                this.seePlayer.recall -= this.seePlayerFreq;
                if (this.seePlayer.recall < 0) this.seePlayer.recall = 0;
            },
            memory: 120, //default time to remember player's location
            locatePlayer() { // updates mob's memory of player location
                this.seePlayer.recall = this.memory + Math.round(this.memory * Math.random()); //cycles before mob falls a sleep
                const tgt = this.playerTarget();
                this.seePlayer.position.x = tgt.x;
                this.seePlayer.position.y = tgt.y;
            },
            alertNearByMobs() {
                if (this._jaydenAlly) return;
                //this.alertRange2 is set at the very bottom of this mobs, after mob is made
                for (let i = 0; i < mob.length; i++) {
                    if (!mob[i].seePlayer.recall && Vector.magnitudeSquared(Vector.sub(this.position, mob[i].position)) < this.alertRange2) {
                        mob[i].locatePlayer();
                    }
                }
            },
            alwaysSeePlayer() {
                if (!m.isCloak || this._jaydenAlly) {
                    this.seePlayer.recall = 1;
                    const tgt = this.playerTarget();
                    this.seePlayer.position.x = tgt.x;
                    this.seePlayer.position.y = tgt.y;
                }
            },
            seePlayerByHistory(depth = 30) { //depth max 60?  limit of history
                if (!(simulation.cycle % this.seePlayerFreq)) {
                    if (!Matter.Query.rayAny(map, this.position, this.playerPosRandomY()) && !m.isCloak) {
                        this.foundPlayer();
                    } else if (this.seePlayer.recall) {
                        this.lostPlayer();
                        if (!m.isCloak) {
                            for (let i = 0; i < depth; i++) { //if lost player lock onto a player location in history
                                let history = m.history[(simulation.cycle - 10 * i) % 600]
                                if (!Matter.Query.rayAny(map, this.position, history.position)) {
                                    this.seePlayer.recall = this.memory + Math.round(this.memory * Math.random()); //cycles before mob falls a sleep
                                    this.seePlayer.position.x = history.position.x;
                                    this.seePlayer.position.y = history.position.y;
                                    this.seePlayer.yes = true;
                                    //draw the history location found for testing purposes
                                    // ctx.beginPath();
                                    // ctx.moveTo(this.position.x, this.position.y);
                                    // ctx.lineTo(history.position.x, history.position.y);
                                    // ctx.lineWidth = 5;
                                    // ctx.strokeStyle = "#000";
                                    // ctx.stroke();
                                    break
                                }
                            }
                        }
                    }
                }
            },
            seePlayerCheck() {
                if (!(simulation.cycle % this.seePlayerFreq)) {
                    if (
                        this.distanceToPlayer2() < this.seeAtDistance2 &&
                        !Matter.Query.rayAny(map, this.position, this.playerPosRandomY()) &&
                        // Matter.Query.ray(body, this.position, this.playerPosRandomY()).length === 0 &&
                        !m.isCloak
                    ) {
                        this.foundPlayer();
                    } else if (this.seePlayer.recall) {
                        this.lostPlayer();
                    }
                }
            },
            seePlayerCheckByDistance() {
                if (!(simulation.cycle % this.seePlayerFreq)) {
                    if (this.distanceToPlayer2() < this.seeAtDistance2 && !m.isCloak) {
                        this.foundPlayer();
                    } else if (this.seePlayer.recall) {
                        this.lostPlayer();
                    }
                }
            },
            seePlayerByDistOrLOS() {
                if (!(simulation.cycle % this.seePlayerFreq)) {
                    if (
                        (this.distanceToPlayer2() < this.seeAtDistance2 || (!Matter.Query.rayAny(map, this.position, this.playerPosRandomY()))) && //&& Matter.Query.ray(body, this.position, this.playerPosRandomY()).length === 0
                        !m.isCloak
                    ) {
                        this.foundPlayer();
                    } else if (this.seePlayer.recall) {
                        this.lostPlayer();
                    }
                }
            },
            isLookingAtPlayer(threshold) {
                const diff = Vector.normalise(Vector.sub(player.position, this.position));
                //make a vector for the mob's direction of length 1
                const dir = { x: Math.cos(this.angle), y: Math.sin(this.angle) };
                //the dot product of diff and dir will return how much over lap between the vectors
                const dot = Vector.dot(dir, diff);
                // console.log(Math.cos(dot)*180/Math.PI)
                if (dot > threshold) {
                    return true;
                } else {
                    return false;
                }
            },
            lookRange: 0.2 + Math.random() * 0.2,
            lookTorque: 0.0000004 * (Math.random() > 0.5 ? -1 : 1),
            seePlayerByLookingAt() {
                if (!(simulation.cycle % this.seePlayerFreq) && (this.seePlayer.recall || this.isLookingAtPlayer(this.lookRange))) {
                    if (
                        this.distanceToPlayer2() < this.seeAtDistance2 &&
                        !Matter.Query.rayAny(map, this.position, this.playerPosRandomY()) &&
                        // Matter.Query.ray(body, this.position, this.playerPosRandomY()).length === 0 &&
                        !m.isCloak
                    ) {
                        this.foundPlayer();
                    } else if (this.seePlayer.recall) {
                        this.lostPlayer();
                    }
                }
                //if you don't recall player location rotate and draw to show where you are looking
                if (!this.seePlayer.recall) {
                    this.torque = this.lookTorque * this.inertia;
                    //draw
                    const range = Math.PI * this.lookRange;
                    ctx.beginPath();
                    ctx.arc(this.position.x, this.position.y, this.radius * 2.5, this.angle - range, this.angle + range);
                    ctx.arc(this.position.x, this.position.y, this.radius * 1.4, this.angle + range, this.angle - range, true);
                    ctx.fillStyle = "rgba(0,0,0,0.07)";
                    ctx.fill();
                }
            },
            playerPosRandomY() {
                const where = this.playerTarget()
                return {
                    x: where.x, // + (Math.random() - 0.5) * 50,
                    y: where.y + (Math.random() - 0.5) * 110
                };
            },
            // hacked() { //set this.hackedTarget variable before running this method
            //   //find a new target
            //   if (!(simulation.cycle % this.seePlayerFreq)) {
            //     this.hackedTarget = null
            //     for (let i = 0, len = mob.length; i < len; i++) {
            //       if (mob[i] !== this) {
            //         // const DIST = Vector.magnitude(Vector.sub(this.position, mob[j]));
            //         if (Matter.Query.ray(map, this.position, mob[i].position).length === 0 &&
            //           Matter.Query.ray(body, this.position, mob[i].position).length === 0) {
            //           this.hackedTarget = mob[i]
            //         }
            //       }
            //     }
            //   }
            //   //acceleration towards targets
            //   if (this.hackedTarget) {
            //     this.force = Vector.mult(Vector.normalise(Vector.sub(this.hackedTarget.position, this.position)), this.mass * 0.0015)
            //   }
            // },
            // blind(cycles = 90, brightness = 4) {
            //     //remove other existing blind ephemera
            //     for (let i = 0; i < simulation.ephemera.length; i++) {
            //         if (simulation.ephemera[i].name === "blind") simulation.removeEphemera(simulation.ephemera[i])
            //     }
            //     simulation.ephemera.push({
            //         name: "blind",
            //         count: cycles,
            //         do() {
            //             canvas.style.filter = `brightness(${1 + (brightness - 1) * this.count / cycles})`;
            //             this.count--
            //             if (this.count < 0 || !m.alive) simulation.removeEphemera(this)
            //         }
            //     })
            //     canvas.style.filter = `brightness(${brightness})`;
            // },
            harmZone(zapDelay = 15) { //zaps the player every zapDelay cycles while they're in range
                if (this._jaydenAlly) {
                    const tgt = this._jaydenAllyTarget;
                    if (tgt && tgt.alive && tgt.position && this.distanceToPlayer() < this.laserRange) {
                        if (!(simulation.cycle % zapDelay) && typeof tgt.damage === "function") {
                            tgt.damage(0.18 * (this._jaydenAllyDmgScale || 1), false, tgt.position, true);
                        }
                        ctx.beginPath();
                        ctx.moveTo(this.position.x, this.position.y);
                        ctx.lineTo(tgt.position.x, tgt.position.y);
                        ctx.lineWidth = 2.2;
                        ctx.strokeStyle = "rgb(217,70,239)";
                        ctx.stroke();
                    }
                    return;
                }
                if (this.seePlayer.yes) {
                    ctx.setLineDash([125 * Math.random(), 125 * Math.random()]);
                    // ctx.lineDashOffset = 6*(simulation.cycle % 215);
                    if (this.distanceToPlayer() < this.laserRange) {
                        if (m.immuneCycle < m.cycle && !(m.cycle % zapDelay)) {
                            m.takeDamage(0.0045 * this.damageScale());
                            if (m.energy > 0.1) m.energy -= 0.003
                        }
                        ctx.beginPath();
                        ctx.moveTo(this.position.x, this.position.y);
                        ctx.lineTo(m.pos.x, m.pos.y);
                        ctx.lineTo(m.pos.x + (Math.random() - 0.5) * 3000, m.pos.y + (Math.random() - 0.5) * 3000);
                        ctx.lineWidth = 2;
                        ctx.strokeStyle = "rgb(255,0,170)";
                        ctx.stroke();

                        ctx.beginPath();
                        ctx.arc(m.pos.x, m.pos.y, 40, 0, 2 * Math.PI);
                        ctx.fillStyle = "rgba(255,0,170,0.15)";
                        ctx.fill();
                    }
                    ctx.beginPath();
                    ctx.arc(this.position.x, this.position.y, this.laserRange * 0.9, 0, 2 * Math.PI);
                    ctx.strokeStyle = "rgba(255,0,170,0.5)";
                    ctx.lineWidth = 1;
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.fillStyle = "rgba(255,0,170,0.03)";
                    ctx.fill();
                }
            },
            wing(a, radius = 250, ellipticity = 0.4, dmg = 0.0003) {
                const minorRadius = radius * ellipticity
                const perp = { x: Math.cos(a), y: Math.sin(a) } //
                const where = Vector.add(this.position, Vector.mult(perp, radius + 0.8 * this.radius))

                ctx.beginPath();
                ctx.ellipse(where.x, where.y, radius, minorRadius, a, 0, 2 * Math.PI)
                ctx.fill();

                //check for wing -> player damage
                if (Matter.Query.rayAny([player], this.position, Vector.add(this.position, Vector.mult(perp, radius * 2.05)), minorRadius) && m.immuneCycle < m.cycle) {
                    if (!(m.cycle % 10)) m.takeDamage(10 * dmg * this.damageScale());
                    // if (m.immuneCycle < m.cycle + immuneTime) m.immuneCycle = m.cycle + immuneTime; //player is immune to damage

                    //push player away
                    const sub = Vector.sub(m.pos, this.position)
                    const push = Vector.mult(Vector.normalise(sub), 0.15 * player.mass)
                    Matter.Body.setVelocity(player, {
                        x: 0.9 * player.velocity.x + push.x,
                        y: 0.9 * player.velocity.y + push.y - 0.1 * player.mass
                    })
                }
            },
            searchSpring() {
                ctx.beginPath();
                ctx.moveTo(this.cons.pointA.x, this.cons.pointA.y)
                ctx.lineTo(this.cons.bodyB.position.x, this.cons.bodyB.position.y)
                ctx.moveTo(this.cons2.pointA.x, this.cons2.pointA.y)
                ctx.lineTo(this.cons2.bodyB.position.x, this.cons2.bodyB.position.y)
                ctx.lineWidth = 1;
                ctx.strokeStyle = "#222";
                ctx.stroke();
                //draw the two dots on the end of the springs
                ctx.beginPath();
                ctx.arc(this.cons.pointA.x, this.cons.pointA.y, 6, 0, 2 * Math.PI);
                ctx.arc(this.cons2.pointA.x, this.cons2.pointA.y, 6, 0, 2 * Math.PI);
                ctx.fillStyle = "#222";
                ctx.fill();

                if (!(simulation.cycle % this.seePlayerFreq)) {
                    if (
                        (this.seePlayer.recall || this.isLookingAtPlayer(this.lookRange)) &&
                        this.distanceToPlayer2() < this.seeAtDistance2 &&
                        !Matter.Query.rayAny(map, this.position, player.position) &&
                        !Matter.Query.rayAny(body, this.position, player.position) &&
                        !m.isCloak
                    ) {
                        this.foundPlayer();
                    } else if (this.seePlayer.recall) {
                        this.lostPlayer();
                    }
                }
            },
            springAttack() {
                let best
                // set new values of the ends of the spring constraints
                const stepRange = 600
                if (this.seePlayer.recall && !Matter.Query.rayAny(map, this.position, this.seePlayer.position)) {
                    if (!(simulation.cycle % (this.seePlayerFreq * 2))) {
                        const unit = Vector.normalise(Vector.sub(this.seePlayer.position, this.position))
                        const goal = Vector.add(this.position, Vector.mult(unit, stepRange))
                        this.springTarget.x = goal.x;
                        this.springTarget.y = goal.y;
                        // this.springTarget.x = this.seePlayer.position.x;
                        // this.springTarget.y = this.seePlayer.position.y;
                        this.cons.length = -200;
                        this.cons2.length = 100 + 1.5 * this.radius;
                    } else if (!(simulation.cycle % this.seePlayerFreq)) {
                        const unit = Vector.normalise(Vector.sub(this.seePlayer.position, this.position))
                        const goal = Vector.add(this.position, Vector.mult(unit, stepRange))
                        this.springTarget2.x = goal.x;
                        this.springTarget2.y = goal.y;
                        // this.springTarget2.x = this.seePlayer.position.x;
                        // this.springTarget2.y = this.seePlayer.position.y;
                        this.cons.length = 100 + 1.5 * this.radius;
                        this.cons2.length = -200;
                    }
                } else {
                    this.torque = this.lookTorque * this.inertia;
                    //draw looking around arcs
                    const range = Math.PI * this.lookRange;
                    ctx.beginPath();
                    ctx.arc(this.position.x, this.position.y, this.radius * 2.5, this.angle - range, this.angle + range);
                    ctx.arc(this.position.x, this.position.y, this.radius * 1.4, this.angle + range, this.angle - range, true);
                    ctx.fillStyle = "rgba(0,0,0,0.07)";
                    ctx.fill();
                    //spring to random place on map
                    if (!(simulation.cycle % (this.seePlayerFreq * 4))) {
                        best = {
                            x: null,
                            y: null,
                            dist2: Infinity,
                            who: null,
                            v1: null,
                            v2: null
                        };
                        const seeRange = 3000;
                        const look = {
                            x: this.position.x + seeRange * Math.cos(this.angle),
                            y: this.position.y + seeRange * Math.sin(this.angle)
                        };
                        best = vertexCollision(this.position, look, [map, body]);
                        if (best.dist2 != Infinity) {
                            if (Math.random() > 0.5) {
                                this.springTarget.x = best.x;
                                this.springTarget.y = best.y;
                                this.cons.length = 100 + 1.5 * this.radius;
                                this.cons2.length = 100 + 1.5 * this.radius;
                            } else {
                                this.springTarget2.x = best.x;
                                this.springTarget2.y = best.y;
                                this.cons.length = 100 + 1.5 * this.radius;
                                this.cons2.length = 100 + 1.5 * this.radius;
                            }
                        }
                    }
                }
            },
            curl(range = 1000, mag = -10) {
                let applyCurl
                //cause all mobs, and bodies to rotate in a circle
                applyCurl = function (center, array, isAntiGravity = true) {
                    for (let i = 0; i < array.length; ++i) {
                        if (!array[i].isNotHoldable) {
                            const sub = Vector.sub(center, array[i].position)
                            const radius2 = Vector.magnitudeSquared(sub);

                            //if too close, like center mob or shield, don't curl   // if too far don't curl
                            if (radius2 < range * range && radius2 > 10000) {
                                const curlVector = Vector.mult(Vector.perp(Vector.normalise(sub)), mag)
                                //apply curl force
                                if (array[i].isMobBullet) {
                                    Matter.Body.setVelocity(array[i], {
                                        x: array[i].velocity.x * 0.97 + curlVector.x * 0.06,
                                        y: array[i].velocity.y * 0.97 + curlVector.y * 0.06
                                    })
                                } else {
                                    Matter.Body.setVelocity(array[i], {
                                        x: array[i].velocity.x * 0.95 + curlVector.x * 0.06,
                                        y: array[i].velocity.y * 0.95 + curlVector.y * 0.06
                                    })
                                }
                                if (isAntiGravity) array[i].force.y -= 0.8 * simulation.g * array[i].mass
                                // //draw curl, for debugging
                                // ctx.beginPath();
                                // ctx.moveTo(array[i].position.x, array[i].position.y);
                                // ctx.lineTo(array[i].position.x + curlVector.x * 10, array[i].position.y + curlVector.y * 10);
                                // ctx.lineWidth = 2;
                                // ctx.strokeStyle = "#000";
                                // ctx.stroke();
                            }
                        }
                    }
                }
                applyCurl(this.position, mob, false);
                applyCurl(this.position, body);
                applyCurl(this.position, powerUp);
                // applyCurl(this.position, bullet);  // too powerful, just stops all bullets need to write a curl function just for bullets
                // applyCurl(this.position, [player]);

                //draw limit
                // ctx.beginPath();
                // ctx.arc(this.position.x, this.position.y, range, 0, 2 * Math.PI);
                // ctx.fillStyle = "rgba(55,255,255, 0.1)";
                // ctx.fill();
            },
            pullPlayer() {
                if (this.seePlayer.yes && Vector.magnitudeSquared(Vector.sub(this.position, player.position)) < 1000000) {
                    const angle = Math.atan2(player.position.y - this.position.y, player.position.x - this.position.x);
                    player.force.x -= simulation.accelScale * 0.00113 * player.mass * Math.cos(angle) * (m.onGround ? 2 : 1);
                    player.force.y -= simulation.accelScale * 0.00084 * player.mass * Math.sin(angle);

                    ctx.beginPath();
                    ctx.moveTo(this.position.x, this.position.y);
                    ctx.lineTo(m.pos.x, m.pos.y);
                    ctx.lineWidth = Math.min(60, this.radius * 2);
                    ctx.strokeStyle = "rgba(0,0,0,0.5)";
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.arc(m.pos.x, m.pos.y, 40, 0, 2 * Math.PI);
                    ctx.fillStyle = "rgba(0,0,0,0.3)";
                    ctx.fill();
                }
            },
            repelBullets() {
                // if (this.seePlayer.yes) {
                // ctx.lineWidth = "8";
                // ctx.strokeStyle = this.fill;
                // ctx.beginPath();
                for (let i = 0, len = bullet.length; i < len; ++i) {
                    const dx = bullet[i].position.x - this.position.x;
                    const dy = bullet[i].position.y - this.position.y;
                    const dist = Math.max(300, Math.sqrt(dx * dx + dy * dy))
                    if (dist < 700) {
                        ctx.moveTo(this.position.x, this.position.y);
                        ctx.lineTo(bullet[i].position.x, bullet[i].position.y);
                        const angle = Math.atan2(dy, dx);
                        const mag = (500 * bullet[i].mass * simulation.g) / dist;
                        bullet[i].force.x += mag * Math.cos(angle);
                        bullet[i].force.y += mag * Math.sin(angle);
                    }
                }
                // ctx.stroke();
                // }
            },
            attraction() {
                //accelerate towards the player
                if (this.seePlayer.recall) {
                    const force = Vector.mult(Vector.normalise(Vector.sub(this.seePlayer.position, this.position)), this.accelMag * this.mass)
                    this.force.x += force.x;
                    this.force.y += force.y;
                }
            },
            repulsionRange: 500000, //squared
            repulsion() {
                //accelerate towards the player
                if (this.seePlayer.recall && this.distanceToPlayer2() < this.repulsionRange) {
                    // && dx * dx + dy * dy < 2000000) {
                    const forceMag = this.accelMag * this.mass;
                    const angle = Math.atan2(this.seePlayer.position.y - this.position.y, this.seePlayer.position.x - this.position.x);
                    this.force.x -= 2 * forceMag * Math.cos(angle);
                    this.force.y -= 2 * forceMag * Math.sin(angle); // - 0.0007 * this.mass; //antigravity
                }
            },
            hoverOverPlayer() {
                if (this.seePlayer.recall) {
                    // vertical positioning
                    const rangeY = 250;
                    if (this.position.y > this.seePlayer.position.y - this.hoverElevation + rangeY) {
                        this.force.y -= this.accelMag * this.mass;
                    } else if (this.position.y < this.seePlayer.position.y - this.hoverElevation - rangeY) {
                        this.force.y += this.accelMag * this.mass;
                    }
                    // horizontal positioning
                    const rangeX = 150;
                    if (this.position.x > this.seePlayer.position.x + this.hoverXOff + rangeX) {
                        this.force.x -= this.accelMag * this.mass;
                    } else if (this.position.x < this.seePlayer.position.x + this.hoverXOff - rangeX) {
                        this.force.x += this.accelMag * this.mass;
                    }
                }
            },
            grow() {
                if (this.seePlayer.recall) {
                    if (this.radius < 80) {
                        const scale = 1.01;
                        Matter.Body.scale(this, scale, scale);
                        this.radius *= scale;
                        // this.torque = -0.00002 * this.inertia;
                        this.fill = `hsl(144, ${this.radius}%, 50%)`;
                        if (this.isShielded) { //remove shield if shielded when growing
                            this.isShielded = false;
                            this.removeConsBB();
                        }
                    }
                } else {
                    if (this.radius > 15) {
                        const scale = 0.99;
                        Matter.Body.scale(this, scale, scale);
                        this.radius *= scale;
                        this.fill = `hsl(144, ${this.radius}%, 50%)`;
                    }
                }
            },
            search() {
                //be sure to declare searchTarget in mob spawn
                //accelerate towards the searchTarget
                if (!this.seePlayer.recall) {
                    const newTarget = function (that) {
                        if (Math.random() < 0.0007) {
                            that.searchTarget = player.position; //chance to target player
                        } else {
                            //target random body
                            that.searchTarget = map[Math.floor(Math.random() * (map.length - 1))].position;
                        }
                    };

                    const sub = Vector.sub(this.searchTarget, this.position);
                    if (Vector.magnitude(sub) > this.radius * 2) {
                        // ctx.beginPath();
                        // ctx.strokeStyle = "#aaa";
                        // ctx.moveTo(this.position.x, this.position.y);
                        // ctx.lineTo(this.searchTarget.x,this.searchTarget.y);
                        // ctx.stroke();
                        //accelerate at 0.1 of normal acceleration
                        this.force = Vector.mult(Vector.normalise(sub), this.accelMag * this.mass * 0.2);
                    } else {
                        //after reaching random target switch to new target
                        newTarget(this);
                    }
                    //switch to a new target after a while
                    if (!(simulation.cycle % (this.seePlayerFreq * 15))) {
                        newTarget(this);
                    }
                }
            },
            blink() {
                //teleport towards player as a way to move
                if (this.seePlayer.recall && !(simulation.cycle % this.blinkRate)) {
                    ctx.beginPath();
                    ctx.moveTo(this.position.x, this.position.y);
                    const dist = Vector.sub(this.seePlayer.position, this.position);
                    const distMag = Vector.magnitude(dist);
                    const unitVector = Vector.normalise(dist);
                    const rando = (Math.random() - 0.5) * 50;
                    if (distMag < this.blinkLength) {
                        Matter.Body.translate(this, Vector.mult(unitVector, distMag + rando));
                    } else {
                        Matter.Body.translate(this, Vector.mult(unitVector, this.blinkLength + rando));
                    }
                    ctx.lineTo(this.position.x, this.position.y);
                    ctx.lineWidth = radius * 2;
                    ctx.strokeStyle = this.stroke; //"rgba(0,0,0,0.5)"; //'#000'
                    ctx.stroke();
                }
            },
            drift() {
                //teleport towards player as a way to move
                if (this.seePlayer.recall && !(simulation.cycle % this.blinkRate)) {
                    // && !m.lookingAtMob(this,0.5)){
                    ctx.beginPath();
                    ctx.moveTo(this.position.x, this.position.y);
                    const dist = Vector.sub(this.seePlayer.position, this.position);
                    const distMag = Vector.magnitude(dist);
                    const vector = Vector.mult(Vector.normalise(dist), this.blinkLength);
                    if (distMag < this.blinkLength) {
                        Matter.Body.setPosition(this, this.seePlayer.position);
                        Matter.Body.translate(this, {
                            x: (Math.random() - 0.5) * 50,
                            y: (Math.random() - 0.5) * 50
                        });
                    } else {
                        vector.x += (Math.random() - 0.5) * 200;
                        vector.y += (Math.random() - 0.5) * 200;
                        Matter.Body.translate(this, vector);
                    }
                    ctx.lineTo(this.position.x, this.position.y);
                    ctx.lineWidth = radius * 2;
                    ctx.strokeStyle = this.stroke;
                    ctx.stroke();
                }
            },
            // pushAway(range = 700, force = 0.2) {
            //     if (m.immuneCycle < m.cycle) {
            //         let sub = Vector.sub(player.position, this.position);
            //         if (Vector.magnitude(sub) < range) {
            //             knock = Vector.mult(Vector.normalise(sub), player.mass * force);
            //             player.force.x += knock.x;
            //             player.force.y += knock.y - (m.onGround && !m.crouch) ? 0.1 * player.mass : 0;
            //         }
            //     }
            // },
            bomb() {
                //throw a mob/bullet at player
                if (
                    !(simulation.cycle % this.fireFreq) &&
                    Math.abs(this.position.x - this.seePlayer.position.x) < 400 && //above player
                    !Matter.Query.rayAny(map, this.position, this.playerPosRandomY()) && //see player
                    !Matter.Query.rayAny(body, this.position, this.playerPosRandomY())
                ) {
                    spawn.bomb(this.position.x, this.position.y + this.radius * 0.7, 9 + Math.ceil(this.radius / 15), 5);
                    //add spin and speed
                    Matter.Body.setAngularVelocity(mob[mob.length - 1], (Math.random() - 0.5) * 0.5);
                    Matter.Body.setVelocity(mob[mob.length - 1], { x: this.velocity.x, y: this.velocity.y });
                    //spin for mob as well
                    Matter.Body.setAngularVelocity(this, (Math.random() - 0.5) * 0.25);
                }
            },
            aimNose(shoot, threshold = 0.1, arc = 0) { //turn the nose vertex toward the player while it grows, then shoot() when aimed, used by shooters and grenade throwers
                const setNoseShape = () => {
                    const mag = this.radius + this.radius * this.noseLength;
                    this.vertices[1].x = this.position.x + Math.cos(this.angle) * mag;
                    this.vertices[1].y = this.position.y + Math.sin(this.angle) * mag;
                };
                if (this.seePlayer.recall) {
                    if (!(simulation.cycle % this.seePlayerFreq)) { //set direction to turn to fire
                        this.fireDir = Vector.normalise(Vector.sub(this.seePlayer.position, this.position));
                        if (arc) this.fireDir.y -= Math.abs(this.seePlayer.position.x - this.position.x) / arc; //gives the bullet an arc
                    }
                    //rotate towards fireAngle
                    const angle = this.angle + Math.PI / 2;
                    const dot = Vector.dot({ x: Math.cos(angle), y: Math.sin(angle) }, this.fireDir)
                    if (dot > threshold) {
                        this.torque += 0.000004 * this.inertia;
                    } else if (dot < -threshold) {
                        this.torque -= 0.000004 * this.inertia;
                    } else if (this.noseLength > 1.5 && dot > -0.2 && dot < 0.2) {
                        shoot()
                        this.noseLength = 0;
                    }
                    if (this.noseLength < 1.5) this.noseLength += this.fireFreq;
                    setNoseShape();
                } else if (this.noseLength > 0.1) {
                    this.noseLength -= this.fireFreq / 2;
                    setNoseShape();
                }
            },
            recoil(mag = 0.005) { //push back after shooting along fireDir
                this.force.x -= mag * this.fireDir.x * this.mass;
                this.force.y -= mag * this.fireDir.y * this.mass;
            },
            fire() { //shoot a bullet at the player
                this.aimNose(() => {
                    spawn.bullet(this.vertices[1].x, this.vertices[1].y, this.tier, 9 + Math.ceil(this.radius / 15));
                    const v = 15;
                    Matter.Body.setVelocity(mob[mob.length - 1], {
                        x: this.velocity.x + this.fireDir.x * v + 3 * Math.random(),
                        y: this.velocity.y + this.fireDir.y * v + 3 * Math.random()
                    });
                    this.recoil()
                }, 0.1, 2500)
            },
            isOnGround() {
                return Matter.Query.collides(this, map).length || Matter.Query.collides(this, body).length
            },
            hop(onHop, onRandomHop) { //hop at the player, or hop around randomly if the player hasn't been seen, used by hoppers
                if (this.seePlayer.recall) {
                    if (this.cd < simulation.cycle && this.isOnGround()) {
                        this.cd = simulation.cycle + this.delay;
                        const forceMag = (this.accelMag + this.accelMag * Math.random()) * this.mass;
                        const angle = Math.atan2(this.seePlayer.position.y - this.position.y, this.seePlayer.position.x - this.position.x);
                        this.force.x += forceMag * Math.cos(angle);
                        this.force.y += (forceMag * Math.sin(angle) - (Math.random() * 0.06 + 0.1) * this.mass) * Math.sqrt(spawn.fasterMobs(1.3)); //antigravity, 1.3x higher hops with faster mobs, 0.85x without
                        if (onHop) onHop()
                    }
                } else if (this.randomHopCD < simulation.cycle && this.isOnGround()) {
                    this.randomHopCD = simulation.cycle + this.randomHopFrequency;
                    this.randomHopFrequency = Math.max(100, this.randomHopFrequency + (0.5 - Math.random()) * 200); //slowly change randomHopFrequency after each hop
                    const forceMag = (this.accelMag + this.accelMag * Math.random()) * this.mass * (0.1 + Math.random() * 0.3);
                    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI;
                    this.force.x += forceMag * Math.cos(angle);
                    this.force.y += forceMag * Math.sin(angle) - 0.07 * this.mass; //antigravity
                    if (onRandomHop) onRandomHop()
                }
            },
            eventHorizonPull(eventHorizon, alphas) { //black hole mobs drain energy and pull the player in, alphas are the three darkness rings
                ctx.beginPath();
                ctx.arc(this.position.x, this.position.y, eventHorizon * 0.25, 0, 2 * Math.PI);
                ctx.fillStyle = `rgba(0,0,0,${alphas[0]})`;
                ctx.fill();
                ctx.beginPath();
                ctx.arc(this.position.x, this.position.y, eventHorizon * 0.55, 0, 2 * Math.PI);
                ctx.fillStyle = `rgba(0,0,0,${alphas[1]})`;
                ctx.fill();
                ctx.beginPath();
                ctx.arc(this.position.x, this.position.y, eventHorizon, 0, 2 * Math.PI);
                ctx.fillStyle = `rgba(0,0,0,${alphas[2]})`;
                ctx.fill();
                if (Vector.magnitude(Vector.sub(this.position, player.position)) < eventHorizon) { //when player is inside event horizon
                    if (m.immuneCycle < m.cycle) {
                        if (m.energy > 0) m.energy -= 0.005
                        if (m.energy < 0.1 && !(m.cycle % 5)) m.takeDamage(0.0005 * this.damageScale());
                    }
                    const angle = Math.atan2(player.position.y - this.position.y, player.position.x - this.position.x);
                    player.force.x -= 0.00125 * player.mass * Math.cos(angle) * (m.onGround ? 1.8 : 1);
                    player.force.y -= 0.0001 * player.mass * Math.sin(angle);
                    //draw line to player
                    ctx.beginPath();
                    ctx.moveTo(this.position.x, this.position.y);
                    ctx.lineTo(m.pos.x, m.pos.y);
                    ctx.lineWidth = Math.min(60, this.radius * 2);
                    ctx.strokeStyle = "rgba(0,0,0,0.5)";
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.arc(m.pos.x, m.pos.y, 40, 0, 2 * Math.PI);
                    ctx.fillStyle = "rgba(0,0,0,0.3)";
                    ctx.fill();
                }
            },
            seePlayerForStrike() { //look for the player every seePlayerFreq cycles, and set the first strike a bit after seeing them
                if (!(simulation.cycle % this.seePlayerFreq)) {
                    if (this.distanceToPlayer2() < this.seeAtDistance2 && !Matter.Query.rayAny(map, this.position, this.playerPosRandomY()) && !m.isCloak) {
                        this.foundPlayer();
                        if (this.cd === Infinity) this.cd = simulation.cycle + this.delay * 0.7;
                    } else if (this.seePlayer.recall) {
                        this.lostPlayer();
                        this.cd = Infinity
                    }
                }
            },
            dodgeAround(radius) { //teleport sideways around the player, try both directions, then half as far
                ctx.beginPath();
                ctx.moveTo(this.position.x, this.position.y);
                const target = this.playerTarget()
                const sub = Vector.sub(this.position, target)
                const first = 300 / Vector.magnitude(sub) * (Math.random() < 0.5 ? 1 : -1)
                let rotate
                for (const r of [first, -first, -0.5 * first, 0.5 * first]) {
                    rotate = r
                    const where = Vector.add(target, Vector.rotate(sub, rotate))
                    if (!Matter.Query.rayAny(map, this.position, where)) {
                        Matter.Body.setPosition(this, where)
                        ctx.lineTo(this.position.x, this.position.y);
                        ctx.lineWidth = radius * 2.1;
                        ctx.strokeStyle = this.fill;
                        ctx.stroke();
                        break
                    }
                }
                Matter.Body.setVelocity(this, Vector.mult(Vector.rotate(this.velocity, rotate), 0.7)) //redirect towards player
            },
            flyTowardPlayer(turn) { //winged mobs fly forward and turn toward the player
                this.force.x += Math.cos(this.angle) * this.accelMag * this.mass
                this.force.y += Math.sin(this.angle) * this.accelMag * this.mass
                if (!(simulation.cycle % this.seePlayerFreq)) {
                    this.fireDir = Vector.normalise(Vector.sub(this.seePlayer.position, this.position));
                    const mod = (a, n) => a - Math.floor(a / n) * n
                    const sub = Vector.sub(this.playerTarget(), this.position) //give this a nudge if it's facing 180 degrees away
                    const diff = mod(Math.atan2(sub.y, sub.x) - this.angle + Math.PI, 2 * Math.PI) - Math.PI
                    if (Math.abs(diff) > 2.8) this.torque += 0.0002 * this.inertia * Math.random();
                }
                const angle = this.angle + Math.PI / 2;
                const c = Math.cos(angle) * this.fireDir.x + Math.sin(angle) * this.fireDir.y;
                const threshold = 0.4;
                if (c > threshold) {
                    this.torque += turn * this.inertia;
                } else if (c < -threshold) {
                    this.torque -= turn * this.inertia;
                }
            },
            sneakCloak() { //turn invisible and stop touching the player, used by sneakers
                if (this.isNotCloaked) {
                    this.alpha = 0;
                    this.isNotCloaked = false;
                    this.isBadTarget = true;
                    this.collisionFilter.mask = cat.map | cat.body | cat.bullet | cat.mob //can't touch player
                }
            },
            sneakVanish() { //onDamage: below 10% durability, heal, teleport to an older player spot, and cloak
                if (!this.isVanished && this.health < 0.1 && !this.isStunned && !this.isSlowed) {
                    this.health = 1;
                    this.isVanished = true
                    this.sneakCloak();
                    Matter.Body.setPosition(this, m.history[Math.floor((m.history.length - 1) * (0.3 + 0.4 * Math.random()))].position)
                    Matter.Body.setVelocity(this, { x: 0, y: 0 });
                    this.damageReduction = 0 //immune to harm for the rest of this game cycle
                }
            },
            sneakRecover() { //the cycle after vanishing, stop being immune and clear stuns and damage over time
                if (this.damageReduction === 0) {
                    this.damageReduction = 1
                    let i = this.status.length
                    while (i--) {
                        if (this.status[i].type === "stun" || this.status[i].type === "dot") this.status.splice(i, 1);
                    }
                    this.isStunned = false;
                }
            },
            sneakDraw(onVisible) { //fade in near the player and out when lost, onVisible runs while mostly visible
                if (this.seePlayer.recall) {
                    if (this.alpha < 1) this.alpha += 0.003 + 0.003 / simulation.CDScale;
                } else if (this.alpha > 0) {
                    this.alpha -= 0.03;
                }
                if (this.alpha > 0) {
                    if (this.alpha > 0.7) {
                        if (!this.isNotCloaked) {
                            this.isNotCloaked = true;
                            this.isBadTarget = false;
                            this.collisionFilter.mask = cat.player | cat.map | cat.body | cat.bullet | cat.mob; //can touch player
                        }
                        onVisible()
                    }
                    ctx.beginPath();
                    const vertices = this.vertices;
                    ctx.moveTo(vertices[0].x, vertices[0].y);
                    for (let j = 1, len = vertices.length; j < len; ++j) ctx.lineTo(vertices[j].x, vertices[j].y);
                    ctx.lineTo(vertices[0].x, vertices[0].y);
                    ctx.fillStyle = `rgba(0,0,0,${this.alpha * this.alpha})`;
                    ctx.fill();
                } else {
                    this.sneakCloak()
                }
            },
            laserSword(where, angle) { //slasher sword, hurts the player even while cloaked
                const look = { x: where.x + this.swordRadius * Math.cos(angle), y: where.y + this.swordRadius * Math.sin(angle) };
                let best = vertexCollision(where, look, [map, body, [playerBody, playerHead]]);
                if (best.who && (best.who === playerBody || best.who === playerHead) && m.immuneCycle < m.cycle) {
                    m.immuneCycle = m.cycle + m.collisionImmuneCycles + 60; //player is immune to damage for an extra second
                    m.takeDamage(this.swordDamage);
                    simulation.drawList.push({
                        x: best.x,
                        y: best.y,
                        radius: this.swordDamage * 1500,
                        color: "rgba(80,0,255,0.5)",
                        time: 20
                    });
                }
                if (best.dist2 === Infinity) best = look;
                ctx.beginPath(); //draw beam
                ctx.moveTo(where.x, where.y);
                ctx.lineTo(best.x, best.y);
                ctx.strokeStyle = "rgba(100,100,255,0.1)";
                ctx.lineWidth = 15;
                ctx.stroke();
                ctx.strokeStyle = "rgba(100,100,255,0.5)";
                ctx.lineWidth = 4;
                ctx.setLineDash([70 + 300 * Math.random(), 55 * Math.random()]);
                ctx.stroke();
                ctx.setLineDash([]);
            },
            spearColor: ["rgba(255, 0, 76, 0.1)", "rgb(255, 0, 77)"], //[glow, core] for laserSpear
            laserSpear(where, angle) { //slicer sword, retracts after it touches the player
                const look = { x: where.x + this.swordRadius * Math.cos(angle), y: where.y + this.swordRadius * Math.sin(angle) };
                let best = vertexCollision(where, look, [map, body, [playerBody, playerHead]]);
                if (best.who && (best.who === playerBody || best.who === playerHead)) {
                    this.swordRadiusGrowRate = 1 / this.swordRadiusGrowRateInitial
                    if (m.immuneCycle < m.cycle) {
                        m.immuneCycle = m.cycle + m.collisionImmuneCycles + 60; //player is immune to damage for an extra second
                        m.takeDamage(this.swordDamage);
                        simulation.drawList.push({
                            x: best.x,
                            y: best.y,
                            radius: this.swordDamage * 1500,
                            color: "rgba(80,0,255,0.5)",
                            time: 20
                        });
                    }
                }
                if (best.dist2 === Infinity) best = look;
                ctx.beginPath(); //draw beam
                ctx.moveTo(where.x, where.y);
                ctx.lineTo(best.x, best.y);
                ctx.strokeStyle = this.spearColor[0];
                ctx.lineWidth = 15;
                ctx.stroke();
                ctx.strokeStyle = this.spearColor[1];
                ctx.lineWidth = 4;
                ctx.setLineDash([70 + 300 * Math.random(), 55 * Math.random()]);
                ctx.stroke();
                ctx.setLineDash([]);
            },
            swordWaiting() { //start a slicer swing from the vertex farthest from the player
                this.cd = simulation.cycle + 74;
                const target = this.playerTarget()
                let dist = 0
                for (let i = 0, len = this.vertices.length; i < len; i++) {
                    const D = Vector.magnitudeSquared(Vector.sub(this.vertices[i], target))
                    if (D > dist) {
                        dist = D
                        this.swordVertex = i
                    }
                }
                const sides = this.vertices.length
                this.laserAngle = this.swordVertex / sides * 2 * Math.PI + Math.PI / sides
                this.sword = this.swordGrow
                this.isSlashing = true
                this.cycle = 0
                this.swordRadius = this.swordRadiusInitial
                Matter.Body.setAngularVelocity(this, 0)
                //gently rotate towards the player with a torque, use cross product to decided clockwise or counterclockwise
                const cross = Matter.Vector.cross(Vector.sub(this.position, this.vertices[this.swordVertex]), Vector.sub(this.position, target))
                this.torque = 0.0003 * this.inertia * (cross > 0 ? 1 : -1)
            },
            swordGrow() { //slicer sword grows until swordRadiusMax, then shrinks back
                this.laserSpear(this.vertices[this.swordVertex], this.angle + this.laserAngle);
                Matter.Body.setVelocity(this, Vector.mult(this.velocity, 0.98))
                this.cycle++
                this.swordRadius *= this.swordRadiusGrowRate
                if (this.swordRadius > this.swordRadiusMax) this.swordRadiusGrowRate = 1 / this.swordRadiusGrowRateInitial
                if (this.swordRadius < this.swordRadiusInitial || this.isStunned) {
                    this.swordRadiusGrowRate = this.swordRadiusGrowRateInitial
                    this.sword = () => { }
                    this.isSlashing = false
                    this.swordRadius = 0
                }
            },
            thrustTowardPlayer(turn = 0.00002, threshold = 0.4) { //push forward along the nose, and turn the nose toward the player
                this.force.x += Math.cos(this.angle) * this.accelMag * this.mass
                this.force.y += Math.sin(this.angle) * this.accelMag * this.mass
                if (!(simulation.cycle % this.seePlayerFreq)) {
                    this.fireDir = Vector.normalise(Vector.sub(this.seePlayer.position, this.position));
                    //the dot product below can't tell facing directly away from facing directly towards, so nudge if pointed directly away
                    const sub = Vector.sub(this.playerTarget(), this.position)
                    const a = Math.atan2(sub.y, sub.x) - this.angle + Math.PI
                    const diff = a - Math.floor(a / (2 * Math.PI)) * 2 * Math.PI - Math.PI
                    if (Math.abs(diff) > 2.8) this.torque += 0.0002 * this.inertia * Math.random();
                }
                const angle = this.angle + Math.PI / 2;
                const c = Math.cos(angle) * this.fireDir.x + Math.sin(angle) * this.fireDir.y;
                if (c > threshold) {
                    this.torque += turn * this.inertia;
                } else if (c < -threshold) {
                    this.torque -= turn * this.inertia;
                }
            },
            stingerBeam(color, range, dmg, vertex = 3, lineWidth = 2, dmgColor = color) { //short laser out of the nose, returns where it ends
                const look = { x: this.position.x + range * Math.cos(this.angle), y: this.position.y + range * Math.sin(this.angle) };
                let best = vertexCollision(this.position, look, m.isCloak ? [map, body] : [map, body, [playerBody, playerHead]]);
                if ((best.who === playerBody || best.who === playerHead) && m.immuneCycle < m.cycle) {
                    m.takeDamage(dmg);
                    ctx.fillStyle = dmgColor;
                    ctx.beginPath();
                    ctx.arc(best.x, best.y, 5 + dmg * 1500, 0, 2 * Math.PI);
                    ctx.fill();
                }
                if (best.dist2 === Infinity) best = look;
                ctx.beginPath();
                ctx.moveTo(this.vertices[vertex].x, this.vertices[vertex].y);
                ctx.lineTo(best.x, best.y);
                ctx.strokeStyle = color;
                ctx.lineWidth = lineWidth;
                ctx.setLineDash([50 + 120 * Math.random(), 50 * Math.random()]);
                ctx.stroke();
                ctx.setLineDash([]);
                return best
            },
            drawPhaseOutline(lineWidth = 13) { //white outline for bosses during invulnerable phases
                ctx.beginPath();
                const vertices = this.vertices;
                ctx.moveTo(vertices[0].x, vertices[0].y);
                for (let j = 1; j < vertices.length; j++) ctx.lineTo(vertices[j].x, vertices[j].y);
                ctx.lineTo(vertices[0].x, vertices[0].y);
                ctx.lineWidth = lineWidth + 5 * Math.random();
                ctx.strokeStyle = `rgba(255,255,255,${0.5 + 0.2 * Math.random()})`;
                ctx.stroke();
            },
            pushAway(magX = 0.13, magY = 0.05, range = 2000) { //shove nearby blocks, bullets, power ups, and the player away sideways and up
                const range2 = range * range
                const push = (who) => {
                    if (Vector.magnitudeSquared(Vector.sub(who.position, this.position)) < range2) {
                        who.force.x += magX * who.mass * (who.position.x > this.position.x ? 1 : -1)
                        who.force.y -= magY * who.mass
                    }
                }
                for (let i = 0, len = body.length; i < len; ++i) push(body[i])
                for (let i = 0, len = bullet.length; i < len; ++i) push(bullet[i])
                for (const who of b.bubbles()) push(who)
                for (let i = 0, len = powerUp.length; i < len; ++i) push(powerUp[i])
                push(player)
            },
            spawnBabies(len, type, minRadius = 7) { //launch small mobs at the player over a few cycles, like beetle bosses
                const delay = Math.max(3, Math.floor(15 - len / 2))
                const who = this
                let count = 0
                simulation.ephemera.push({
                    cycle: 0,
                    onLevel: level.onLevel,
                    do() {
                        if (count >= len || level.onLevel !== this.onLevel || !m.alive) {
                            simulation.removeEphemera(this)
                            return
                        }
                        if (++this.cycle % delay) return
                        const unit = Vector.normalise(Vector.sub(player.position, who.position))
                        const velocity = Vector.mult(unit, 10 + 10 * Math.random())
                        const where = Vector.add(who.position, Vector.mult(unit, who.radius * 1.2))
                        spawn.allowShields = false
                        spawn[type](where.x, where.y, Math.floor(minRadius + 8 * Math.random()))
                        spawn.allowShields = true
                        const baby = mob[mob.length - 1]
                        Matter.Body.setDensity(baby, 0.01); //extra dense //normal is 0.001 //makes effective life much larger
                        Matter.Body.setVelocity(baby, velocity);
                        Matter.Body.setAngle(baby, Math.atan2(velocity.y, velocity.x))
                        who.alertNearByMobs();
                        count++
                    },
                })
            },
            turnToFacePlayer() {
                let c
                //turn to face player
                const dx = player.position.x - this.position.x;
                const dy = -player.position.y + this.position.y;
                const dist = this.distanceToPlayer();
                const angle = this.angle + Math.PI / 2;
                c = Math.cos(angle) * dx - Math.sin(angle) * dy;
                if (c > 0.04 * dist) {
                    this.torque += 0.002 * this.mass;
                } else if (c < 0.04) {
                    this.torque -= 0.002 * this.mass;
                }
            },
            facePlayer() {
                const unitVector = Vector.normalise(Vector.sub(this.seePlayer.position, this.position));
                const angle = Math.atan2(unitVector.y, unitVector.x);
                Matter.Body.setAngle(this, angle - Math.PI);
            },
            explode(mass = this.mass) {
                if (m.immuneCycle < m.cycle) {
                    requestAnimationFrame(() => {
                        requestAnimationFrame(() => {
                            m.takeDamage(Math.min(Math.max(0.03 * Math.sqrt(mass), 0.01), 0.4) * this.damageScale())
                        })
                    })
                    this.isDropPowerUp = false;
                    this.death(); //death with no power up or body
                }
            },
            timeLimit() {
                this.timeLeft--;
                if (this.timeLeft < 0) {
                    this.isDropPowerUp = false;
                    this.death(); //death with no power up
                }
            },
            damageScale() {
                const shifted = (typeof m !== "undefined" && m.classSystem && m.classSystem.getShiftedBalanceDamageMult) ? m.classSystem.getShiftedBalanceDamageMult() : 1;
                return ((spawn.mobDmgDoneByTier[this.tier] && level.levelsCleared < 14) ? spawn.mobDmgDoneByTier[this.tier] * shifted : spawn.dmgToPlayerByLevelsCleared())
            },
            dmgLog: 0, //used to record damage done to mob for producing damage numbers
            damage(dmg, isBypassShield = false, where = this.position, isDmgText = false) { //damage taken by this mob 
                if ((!this.isShielded || isBypassShield) && this.alive) {
                    //Temporary immunity also blocks damage callbacks and first-hit side effects.
                    if (dmg !== Infinity && simulation.cycle < this.statusImmuneUntilCycle) return;
                    if (dmg !== Infinity) {
                        if (
                            tech.aperiodicTiling > 0 && !this.hasBlockedFirstHit &&
                            (this.isDropPowerUp || this.isBoss) && !this.shield && !this.isMobBullet &&
                            !this.isInvulnerable && this.damageReduction > 0 && dmg > 0 && Number.isFinite(dmg)
                        ) {
                            this.hasBlockedFirstHit = true;
                            mobs.statusInvincible(this, tech.aperiodicTiling);
                            return;
                        }
                        dmg *= tech.damageAdjustments()
                        if (typeof window !== "undefined" && window.ngonTechClasses && typeof window.ngonTechClasses.modifyOutgoingHit === "function") {
                            dmg = window.ngonTechClasses.modifyOutgoingHit(dmg, this, where);
                        }
                        if (this._phaseMarkUntil && simulation.cycle <= this._phaseMarkUntil && dmg > 0 && dmg !== Infinity) {
                            const coupling = (typeof m !== "undefined" && Number.isFinite(m.coupling)) ? m.coupling : 0;
                            dmg *= 1 + (this._phaseMarkStacks || 1) * (0.95 + 0.04 * coupling);
                            this._phaseMarkUntil = 0;
                            this._phaseMarkStacks = 0;
                            if (simulation.drawList) {
                                simulation.drawList.push({ x: this.position.x, y: this.position.y, radius: (this.radius || 20) + 28, color: "rgba(56,189,248,0.68)", time: 10 });
                            }
                        } else if (typeof m !== "undefined" && m.fieldMode === 14 && (m.phaseAmbushUntil || 0) >= simulation.cycle && dmg > 0 && dmg !== Infinity) {
                            dmg *= 1.45 + 0.04 * (m.coupling || 0);
                            m.phaseAmbushUntil = 0;
                        }
                        if (this._entropyVulnUntil && simulation.cycle <= this._entropyVulnUntil && dmg > 0 && dmg !== Infinity) {
                            const coupling = (typeof m !== "undefined" && Number.isFinite(m.coupling)) ? m.coupling : 0;
                            dmg *= 1.35 + 0.04 * coupling;
                        }
                        const preScaleDmg = dmg;
                        if (this.isDropPowerUp) {
                            if (this.health === 1) {
                                if (tech.isMobFullHealthCloak) {
                                    dmg *= 2.11
                                    simulation.ephemera.push({
                                        count: 7, //cycles before it self removes
                                        vertices: this.vertices,
                                        do() {
                                            this.count--
                                            if (this.count < 0) simulation.removeEphemera(this)
                                            //draw body
                                            ctx.beginPath();
                                            const vertices = this.vertices;
                                            ctx.moveTo(vertices[0].x, vertices[0].y);
                                            for (let j = 1, len = vertices.length; j < len; ++j) {
                                                ctx.lineTo(vertices[j].x, vertices[j].y);
                                            }
                                            ctx.lineTo(vertices[0].x, vertices[0].y);
                                            ctx.fillStyle = `rgba(255,0,100,0.15)` //"rgba(150,150,225,0.5)";
                                            ctx.fill()
                                            ctx.lineWidth = 3 //60 * (0.25 - this.damageReductionGoal)
                                            ctx.strokeStyle = `#f08` //"rgba(150,150,225,0.5)";
                                            ctx.stroke();
                                        },
                                    })
                                }
                                if (tech.isChatter && !this.isInvulnerable) {
                                    let isTalking = false
                                    for (let i = 0; i < simulation.ephemera.length; i++) {
                                        if (simulation.ephemera[i].name === "in game text") {
                                            isTalking = true
                                        }
                                    }
                                    if (!isTalking) {
                                        //from https://github.com/landgreen/n-gon/discussions/500
                                        const quotes = [
                                            // Existing quotes
                                            "I can do *anything!*",
                                            "Chaos, chaos!",
                                            "Let's make the devilskn-",
                                            "Darmok and Jaled at Tanagra",
                                            "Kiazi's children, their faces wet!",
                                            "Sokath with his eyes uncovered!",
                                            "Are you suggesting that coconuts can migrate?",
                                            "One, Two, Five!",
                                            "Is it an African swallow or a European swallow?",
                                            "kept you waiting, huh?",
                                            "This prison... to hold... me?",
                                            "Did everyone see that? Because I will not be doing it again",
                                            "I see the light... it's a [404 Error]!",
                                            "I wish i took those digeridoo lessons",
                                            "Your mother was a hamster, and your father smelt of elderberries",
                                            "In Rod we trust",
                                            "AAAAAAAA",
                                            "the devil may cry?",
                                            "hey Mr M? are you still mad at me?",

                                            // New suggestions from discussion #500
                                            "yippee",
                                            "If you wish to defeat me train for another hundred years.",
                                            "WE CALLED TO TALK ABOUT YOUR CAR'S LIMITED WARRANTY",
                                            "KAMEHAMEHA!!!!!!!!!!",
                                            "Who you gonna call? GHOST BUSTERS!",
                                            "JARVIS evaporate this man",
                                            "Squirtle use water beam!",
                                            "El pollo está en llamas.",
                                            "pentagon, hexagon, octagon, nevergon.. na give you up",
                                            "Eat cube bozo",
                                            "let's make the devilsknife!",
                                            "you know, I really dislike you.",
                                            "Good luck, and may the odds be ever in your favor",
                                            "You dare defy the Lord of Darkness."
                                        ];
                                        const color = `#${Math.floor(Math.random() * 76 + 180).toString(16)}${Math.floor(Math.random() * 121).toString(16).padStart(2, '0')}${Math.floor(Math.random() * 121).toString(16).padStart(2, '0')}`
                                        const quote = quotes[Math.floor(Math.random() * quotes.length)]
                                        // simulation.inGameConsole(`<span style="color:"${color}">${quote}</span>`, 360)
                                        level.inGameText(this.position.x, this.position.y - 50, quote, 240, color)
                                    }
                                    // simulation.ephemera.push({
                                    //     count: 240, //cycles before it self removes
                                    //     vertices: this.vertices,
                                    //     do() {
                                    //         this.count--
                                    //         if (this.count < 0) simulation.removeEphemera(this)
                                    //     },
                                    // })
                                }
                            } else if (tech.isMobLowHealth && this.health < 0.25) {
                                dmg *= 3
                                simulation.ephemera.push({
                                    count: 2, //cycles before it self removes
                                    vertices: this.vertices,
                                    do() {
                                        this.count--
                                        if (this.count < 0) simulation.removeEphemera(this)
                                        //draw body
                                        ctx.beginPath();
                                        const vertices = this.vertices;
                                        ctx.moveTo(vertices[0].x, vertices[0].y);
                                        for (let j = 1, len = vertices.length; j < len; ++j) {
                                            ctx.lineTo(vertices[j].x, vertices[j].y);
                                        }
                                        ctx.lineTo(vertices[0].x, vertices[0].y);
                                        ctx.fillStyle = `rgba(255,50,100,0.2)` //"rgba(150,150,225,0.5)";
                                        ctx.fill()
                                        ctx.lineWidth = 3 //60 * (0.25 - this.damageReductionGoal)
                                        ctx.strokeStyle = `#f38` //"rgba(150,150,225,0.5)";
                                        ctx.stroke();
                                    },
                                })
                            }
                        }
                        if (tech.isNegAura && m.fieldMode === 3 && this.health < 0.6 && Vector.magnitude(Vector.sub(m.pos, this.position)) < m.fieldUpgrades[3].range() + 2 * this.radius + 20) {
                            dmg *= 10
                            simulation.ephemera.push({
                                count: 3, //cycles before it self removes
                                vertices: this.vertices,
                                do() {
                                    this.count--
                                    if (this.count < 0) simulation.removeEphemera(this)

                                    ctx.beginPath();
                                    ctx.moveTo(this.vertices[0].x, this.vertices[0].y);
                                    for (let j = 1, len = this.vertices.length; j < len; j += 1) ctx.lineTo(this.vertices[j].x, this.vertices[j].y);
                                    ctx.lineTo(this.vertices[0].x, this.vertices[0].y);
                                    ctx.lineWidth = 10;
                                    ctx.strokeStyle = `#f07`;
                                    ctx.stroke();
                                    ctx.lineJoin = "round"
                                    ctx.miterLimit = 5
                                    ctx.fillStyle = "#000"
                                    ctx.fill();
                                },
                            })
                        }
                        if (tech.isFarAwayDmg && this.isOffScreen()) dmg *= 1 + 0.7 * tech.isFarAwayDmg
                        //energy and heal drain should be calculated after damage boosts and before mass reduction
                        if (tech.energySiphon && this.isDropPowerUp) {
                            //dmg !== Infinity &&
                            const regen = Math.min(this.health, dmg) * tech.energySiphon * level.isReducedRegen
                            if (!isNaN(regen) && regen !== Infinity) {
                                m.addEnergy(regen) //max regen is 0.04 with one stack of tech.energySiphon
                                let cycles = Math.min(40, Math.floor(200 * regen))
                                if (cycles > 0) {
                                    for (let i = 0; i < cycles; i++) simulation.energyGenGraphic()
                                } else if (Math.random() < 0.01) {
                                    simulation.energyGenGraphic(3 + Math.floor(Math.random() * 10))
                                }
                            }
                        }
                        if (localSettings.showDmgNumbers && this.damageReduction > 0) {
                            if (isDmgText) {
                                simulation.dmgNumbers(where, Math.ceil(dmg).toFixed(0))
                            } else {
                                this.dmgLog += dmg
                            }
                        }

                        //mobs specific damage changes
                        if (this.tier && level.levelsCleared < 14) {
                            dmg *= spawn.mobDmgTakenByTier[this.tier] //scale by tier
                        } else {
                            dmg *= spawn.mobDmgTakenByLevelsCleared() //scale by level.levelsCleared if no tier
                        }
                        const effMass = (this.isBoss && Number.isFinite(this.mass)) ? Math.max(this.mass, 50) : this.mass;
                        dmg /= Math.sqrt(effMass)
                        dmg *= this.damageReduction
                    }
                    const prevHealth = this.health;
                    if (this.isBoss && dmg !== Infinity && Number.isFinite(dmg) && dmg > 0) {
                        const cyc = (typeof simulation !== "undefined" && Number.isFinite(simulation.cycle)) ? (simulation.cycle | 0) : 0;
                        if (this._bossBurstCycle !== cyc && (cyc - (this._bossBurstWindowStart || -99)) > 5) {
                            this._bossBurstWindowStart = cyc;
                            this._bossBurstTotal = 0;
                        }
                        this._bossBurstCycle = cyc;
                        const maxBurst = (Number.isFinite(prevHealth) && prevHealth > 0.36) ? 0.34 : Math.max(0.34, prevHealth + 0.05);
                        const used = this._bossBurstTotal || 0;
                        const remain = Math.max(0, maxBurst - used);
                        if (dmg > remain) dmg = remain;
                        this._bossBurstTotal = used + dmg;
                    }
                    this.health -= dmg
                    const hitCyc = typeof simulation !== "undefined" ? (simulation.cycle | 0) : 0;
                    if (!this._lastHitKind || this._lastHitCycle !== hitCyc) {
                        const src = (where && Number.isFinite(where.x) && Number.isFinite(where.y) && (Math.abs(where.x - this.position.x) > 0.5 || Math.abs(where.y - this.position.y) > 0.5))
                            ? where
                            : (typeof m !== "undefined" && m.pos ? m.pos : this.position);
                        const fallbackAng = Math.atan2(this.position.y - src.y, this.position.x - src.x);
                        mobs.stampHit(this, mobs.inferHitKindFromGun(), fallbackAng, src);
                    }
                    if (dmg > 0 && dmg !== Infinity && typeof m !== "undefined" && m.fieldMode === 18 && m.fieldUpgrades?.[18]?.onMobDamaged) {
                        const rawRecorded = typeof preScaleDmg === "number" && Number.isFinite(preScaleDmg) ? preScaleDmg : dmg;
                        m.fieldUpgrades[18].onMobDamaged(this, rawRecorded);
                    }
                    if (typeof window !== "undefined" && window.ngonImmersion && typeof window.ngonImmersion.onMobDamage === "function") {
                        window.ngonImmersion.onMobDamage(this, dmg, where);
                    }
                    if (level.mobRegenCycles && dmg > 0 && dmg !== Infinity) { //mobs regenerate constraint, healed over time by its ephemera in level.js
                        this.regenPool += 0.8 * dmg
                        this.regenRate = this.regenPool / level.mobRegenCycles
                    }
                    //this.fill = this.color + this.health + ')';
                    this.onDamage(dmg); //custom damage effects
                    if ((this.health < 0.01 || isNaN(this.health)) && this.alive) this.death();
                    if (dmg > 0 && dmg !== Infinity && typeof window !== "undefined" && window.ngonTechClasses && typeof window.ngonTechClasses.onDamageDealt === "function") {
                        const dealt = Math.max(0, Math.min(Number.isFinite(prevHealth) ? prevHealth : 1, dmg));
                        window.ngonTechClasses.onDamageDealt(dealt, this, where);
                    }
                }
            },
            onDamage() {
                // a placeholder for custom effects on mob damage
                //to use declare custom method in mob spawn
            },
            onDeath() {
                // a placeholder for custom effects on mob death
                // to use declare custom method in mob spawn
            },
            damageReduction: 1,
            regenPool: 0, //health left to recover from the mobs regenerate constraint
            regenRate: 0, //health recovered per cycle from regenPool
            // damageReductionGoal: 0.001, //must add this to boss set up:   me.damageReduction = 0.25
            // damageReductionScale: 0.004, //for bosses in this.onDamage  determines the impact of dmg on damageReductionGoal
            // armor() { //slowly reduce damage reduction, for bosses
            //     if (this.seePlayer.recall) {
            //         if (this.damageReductionGoal > 0.24) {
            //             this.damageReductionGoal = 0.25
            //         } else {
            //             this.damageReductionGoal = this.damageReductionGoal * 0.999 + 0.001 * 0.25 //smooth the goal towards 0.25 damage reduction
            //         }
            //         this.damageReduction = this.damageReduction * 0.995 + 0.005 * this.damageReductionGoal //smooth damage reduction towards the goal
            //         // console.log(`damageReduction = ${this.damageReduction.toFixed(4)}`, `damageReductionGoal = ${this.damageReductionGoal.toFixed(4)}`)
            //     }
            //     //draw armor
            //     //draw body
            //     ctx.beginPath();
            //     const vertices = this.vertices;
            //     ctx.moveTo(vertices[0].x, vertices[0].y);
            //     for (let j = 1, len = vertices.length; j < len; ++j) {
            //         ctx.lineTo(vertices[j].x, vertices[j].y);
            //     }
            //     ctx.lineTo(vertices[0].x, vertices[0].y);
            //     console.log(this.damageReduction, this.damageReductionGoal)
            //     ctx.lineWidth = 3 //60 * (0.25 - this.damageReductionGoal)
            //     ctx.strokeStyle = `rgba(255,255,255,${4.1*(0.25 - this.damageReductionGoal)})` //"rgba(150,150,225,0.5)";
            //     ctx.stroke();
            // },
            leaveBody: true,
            maxMobBody: 40,
            isDropPowerUp: true,
            death() {
                if (tech.collidePowerUps && this.isDropPowerUp) powerUps.randomize(this.position) //needs to run before onDeath spawns power ups
                this.onDeath(this); //custom death effects
                if (typeof mobs.onVariantDeath === "function") mobs.onVariantDeath(this);
                if (typeof window !== "undefined" && window.ngonImmersion && typeof window.ngonImmersion.onMobDeath === "function") {
                    window.ngonImmersion.onMobDeath(this);
                }
                this.removeConsBB();
                this.alive = false; //triggers mob removal in mob[i].replace(i)

                if (localSettings.showDmgNumbers && this.dmgLog) {
                    simulation.ephemera.push({
                        count: 0, //cycles before it self removes
                        dmg: Math.ceil(this.dmgLog).toFixed(0),
                        where: { x: this.position.x, y: this.position.y - this.radius * 1.4 - 13 },
                        drift: { x: (0.6 * Math.random()) * (Math.random() < 0.5 ? -1 : 1), y: 0.7 + 0.4 * Math.random() },
                        do() {
                            this.count++
                            if (this.count > 40) {
                                simulation.removeEphemera(this)
                            } else {
                                ctx.font = "50px Arial"; //monospace
                                ctx.fillStyle = `rgba(255, 0, 17,${(40 - this.count) / 20})`;
                                // ctx.textBaseline = "middle";
                                ctx.fillText(this.dmg, this.where.x + this.count * this.drift.x, this.where.y - 40 - this.count * this.drift.y);

                            }
                        },
                    })
                }
                this.dmgLog = 0

                if (this.isDropPowerUp) {
                    if (m.alive && level.isMobDeathFreeze && !this.isFreezeAuraOnDeath) {
                        requestAnimationFrame(() => {
                            spawn.freezeGrenade(this.position.x, this.position.y, this.tier, 55, (simulation.difficultyOptions.isStrongerConstraints) ? 333 : 200) //freezeGrenade(x, y, tier = null, lifeSpan = 90, pulseRadius = 230 + 10 * tier, size = 3) {
                        });
                    }
                    if (level.isMobDeathHeal) {
                        for (let i = 0; i < mob.length; i++) {
                            if (Vector.magnitudeSquared(Vector.sub(this.position, mob[i].position)) < 500000 && mob[i].alive) { //700
                                if (mob[i].health < 1) {
                                    mob[i].health += (simulation.difficultyOptions.isStrongerConstraints) ? 0.6 : 0.3
                                    if (mob[i].health > 1) mob[i].health = 1
                                    simulation.drawList.push({
                                        x: mob[i].position.x,
                                        y: mob[i].position.y,
                                        radius: mob[i].radius + 20,
                                        color: "rgba(0,255,100,0.5)",
                                        time: 10
                                    });
                                }
                            }
                        }
                    }
                    if (this.isSoonZombie) { //spawn zombie on death
                        this.leaveBody = false;
                        let count = 5 //delay spawn cycles
                        let cycle = () => {
                            if (count > 0) {
                                if (m.alive) requestAnimationFrame(cycle);
                                if (!simulation.paused && !simulation.isChoosing) {
                                    count--
                                }
                            } else {
                                spawn.zombie(this.position.x, this.position.y, this.radius, this.vertices.length, this.fill) // zombie(x, y, radius, sides, color)
                            }
                        }
                        requestAnimationFrame(cycle);
                    }
                    if (tech.deathSpawnsFromBoss || tech.deathSpawns) {
                        const spawns = tech.deathSpawns + tech.deathSpawnsFromBoss
                        const len = Math.min(12, spawns * Math.ceil(Math.random() * simulation.difficulty * spawns))
                        for (let i = 0; i < len; i++) {
                            spawn.spawns(this.position.x + (Math.random() - 0.5) * radius * 2.5, this.position.y + (Math.random() - 0.5) * radius * 2.5, 2);
                            Matter.Body.setVelocity(mob[mob.length - 1], {
                                x: this.velocity.x + (Math.random() - 0.5) * 10,
                                y: this.velocity.y + (Math.random() - 0.5) * 10
                            });
                        }
                    }
                    if (level.isMobRespawn && !this.isBoss && (simulation.difficultyOptions.isStrongerConstraints ? 0.4 : 0.25) > Math.random()) {
                        simulation.drawList.push({
                            x: this.position.x,
                            y: this.position.y,
                            radius: 30,
                            color: `#fff`,
                            time: 20
                        });
                        simulation.drawList.push({
                            x: this.position.x,
                            y: this.position.y,
                            radius: 20,
                            color: `#fff`,
                            time: 40
                        });
                        simulation.drawList.push({
                            x: this.position.x,
                            y: this.position.y,
                            radius: 10,
                            color: `#fff`,
                            time: 60
                        });
                        setTimeout(() => {
                            spawn.randomMobByLevelsCleared(this.position.x, this.position.y);
                        }, 1000);
                    }
                    for (let i = 0, len = tech.isMobDeathRepeat ? 2 : 1; i < len; i++) this.deathTech(i > 0) //tech effects after mobs die, double beta decay repeats them
                    if (this._entropyVulnUntil && simulation.cycle <= this._entropyVulnUntil && typeof m !== "undefined" && m.fieldUpgrades?.[16]?.onMobDeath) {
                        m.fieldUpgrades[16].onMobDeath(this);
                    }
                    powerUps.spawnRandomPowerUp(this.position.x, this.position.y);
                    m.lastKillCycle = m.cycle; //tracks the last time a kill was made, mostly used in simulation.checks()
                    mobs.mobDeaths += this.isBoss ? 100 : 1 //bosses count as 10 kills for the pacifist run
                    if (tech.isBotSpawnerReset) {
                        for (let i = 0, len = bullet.length; i < len; i++) {
                            if (bullet[i].botType && bullet[i].endCycle !== Infinity) bullet[i].endCycle = Math.max(bullet[i].endCycle, simulation.cycle + 900) //15 seconds, don't shorten longer lasting bots like barycenter's
                        }
                    }
                    if (tech.isMobDeathImmunity) {
                        const immuneTime = 300
                        if (m.immuneCycle < m.cycle + immuneTime) m.immuneCycle = m.cycle + immuneTime; //player is immune to damage
                    }
                } else if (tech.isShieldAmmo && this.shield && this.shieldCount === 1) {
                    let type = "ammo"
                    if (Math.random() < 0.4) {
                        type = "heal"
                    } else if (Math.random() < 0.3 && !tech.isSuperDeterminism) {
                        type = "research"
                    }
                    for (let i = 0, len = Math.ceil(2 * Math.random()); i < len; i++) {
                        powerUps.spawn(this.position.x, this.position.y, type);
                    }
                }
                if (tech.isRadioactive) {
                    //look for dots and spread them
                    let dmg = 0
                    for (let i = 0, len = this.status.length; i < len; i++) {
                        if (this.status[i].type === "dot") dmg += this.status[i].dmg //* (this.status[i].endCycle - simulation.cycle)
                    }
                    if (dmg > 0) { //look for closest mob
                        let closestRadius = 500;
                        let closestIndex = null;
                        for (let i = 0, len = mob.length; i < len; ++i) {
                            const radius = Vector.magnitude(Vector.sub(this.position, mob[i].position))
                            if (mob[i].alive && !mob[i].isShielded && radius < closestRadius) {
                                closestRadius = radius
                                closestIndex = i
                            }
                        }
                        if (closestIndex) {
                            mobs.statusDoT(mob[closestIndex], dmg * (tech.isMobDeathRepeat && this.isDropPowerUp ? 2 : 1), tech.isLongRadiation ? 715392000 : 180) //double beta decay spreads it twice, but not from shields
                            ctx.beginPath();
                            ctx.moveTo(this.position.x, this.position.y);
                            ctx.lineTo(mob[closestIndex].position.x, mob[closestIndex].position.y);
                            ctx.lineWidth = this.radius;
                            ctx.strokeStyle = "rgba(0,80,80,1)";
                            ctx.stroke();
                        }
                    }
                }
            },
            deathTech(isRepeat) { //tech effects after mobs die, double beta decay runs this twice
                if (tech.iceIXOnDeath && this.isSlowed) {
                    for (let i = 0, len = 2 * Math.sqrt(Math.min(this.mass, 25)) * tech.iceIXOnDeath; i < len; i++) b.iceIX(3, Math.random() * 2 * Math.PI, this.position)
                }
                if (tech.isGhostParticle) { //spawn coupling if mob dies inside dark matter
                    for (let i = 0, len = mob.length; i < len; i++) {
                        if (mob[i].isDarkMatter && mob[i].alive) {
                            if (Vector.magnitude(Vector.sub(this.position, mob[i].position)) - this.radius < mob[i].radius) {
                                powerUps.spawn(this.position.x + 20 * (Math.random() - 0.5), this.position.y + 20 * (Math.random() - 0.5), "coupling");
                            }
                            break
                        }
                    }
                }
                if (tech.isBaryon && tech.isNotDarkMatter && Math.random() < (tech.isGalacticHalo ? 0.41 : 0.3)) { //spawn qubit if mob dies outside dark matter
                    for (let i = 0, len = mob.length; i < len; i++) {
                        if (mob[i].isDarkMatter && mob[i].alive) {
                            if (Vector.magnitude(Vector.sub(this.position, mob[i].position)) - this.radius > mob[i].radius) {
                                powerUps.spawn(this.position.x + 20 * (Math.random() - 0.5), this.position.y + 20 * (Math.random() - 0.5), "qubit");
                            }
                            break
                        }
                    }
                }
                if (tech.healSpawn && Math.random() < tech.healSpawn * (tech.isCrystallography && powerUp.length === 0 ? 3 : 1)) {
                    powerUps.spawn(this.position.x + 20 * (Math.random() - 0.5), this.position.y + 20 * (Math.random() - 0.5), "heal");
                    simulation.drawList.push({
                        x: this.position.x,
                        y: this.position.y,
                        radius: 50,
                        color: "#0eb",
                        time: 12
                    });
                    simulation.drawList.push({
                        x: this.position.x,
                        y: this.position.y,
                        radius: 100,
                        color: "#0eb",
                        time: 6
                    });
                    simulation.drawList.push({
                        x: this.position.x,
                        y: this.position.y,
                        radius: 200,
                        color: "#0eb",
                        time: 3
                    });
                }
                if (tech.isVerlet && !m.isTimeDilated) {
                    if (tech.isBarycenter) {
                        b.orbitBot(player.position, false);
                        bullet[bullet.length - 1].endCycle = simulation.cycle + 1200
                    }

                    requestAnimationFrame(() => {
                        simulation.timePlayerSkip(this.isBoss ? 60 : 30)
                        simulation.loop(); //ending with a wipe and normal loop fixes some very minor graphical issues where things are draw in the wrong locations
                    }); //wrapping in animation frame prevents errors, probably
                }
                if (tech.isRemineralize) {
                    //reduce mineral percent based on time since last check
                    const seconds = (simulation.cycle - tech.mineralLastCheck) / 60
                    tech.mineralLastCheck = simulation.cycle
                    tech.mineralDamageReduction = 1 - (1 - tech.mineralDamageReduction) * Math.pow(0.9, seconds);
                    tech.mineralDamage = 1 + (tech.mineralDamage - 1) * Math.pow(0.9, seconds);
                    //apply mineral damage reduction
                    tech.mineralDamageReduction *= 0.85
                }
                if (tech.isDemineralize) {
                    //reduce mineral percent based on time since last check
                    const seconds = (simulation.cycle - tech.mineralLastCheck) / 60
                    tech.mineralLastCheck = simulation.cycle
                    tech.mineralDamageReduction = 1 - (1 - tech.mineralDamageReduction) * Math.pow(0.9, seconds);
                    tech.mineralDamage = 1 + (tech.mineralDamage - 1) * Math.pow(0.9, seconds);
                    //apply mineral damage
                    tech.mineralDamage *= 1.08
                }
                if (isRepeat) powerUps.spawnTechPowerUps(this.position.x, this.position.y, true) //the first roll is in powerUps.spawnRandomPowerUp
                if (Math.random() < tech.sporesOnDeath) {
                    const amount = Math.min(25, Math.floor(2 + this.mass * (0.5 + 0.5 * Math.random())))
                    if (tech.isSporeFlea) {
                        const len = amount / 2
                        for (let i = 0; i < len; i++) {
                            const speed = 10 + 5 * Math.random()
                            const angle = 2 * Math.PI * Math.random()
                            b.flea(this.position, { x: speed * Math.cos(angle), y: speed * Math.sin(angle) })
                        }
                    } else if (tech.isSporeWorm) {
                        const len = amount / 2
                        for (let i = 0; i < len; i++) b.worm(this.position)
                    } else {
                        for (let i = 0; i < amount; i++) b.spore(this.position)
                    }
                }
                if (tech.isChitin && tech.wire) {
                    // add new segment where the current tip is
                    for (let i = 0; i < 2; i++) {
                        if (tech.wire.segments.length < 200) { //cap max length at 200 for performance
                            const last = tech.wire.segments[tech.wire.segments.length - 1];
                            tech.wire.segments.push({ x: last.x, y: last.y, oldX: last.x, oldY: last.y });
                        }
                    }
                }
                if (tech.isConchoidal) {
                    const dmg = 1.04
                    m.damageDone *= dmg
                    tech.conchoidalDamage *= dmg
                }
                if (tech.isExplodeMob) {
                    b.explosion(this.position, Math.min(700, Math.sqrt(this.mass + 6) * (30 + 60 * Math.random())))
                }
                if (tech.nailsDeathMob) {
                    b.targetedNail(this.position, tech.nailsDeathMob, 39 + 6 * Math.random())
                }
                if (Math.random() < tech.botSpawner) {
                    b.randomBot(this.position, false)
                    bullet[bullet.length - 1].endCycle = simulation.cycle + 900 //15 seconds
                    this.leaveBody = false; // no body since it turned into the bot
                }
                if (tech.isEnergyLoss) {
                    m.energy -= 0.05 * tech.isEnergyLoss;
                    if (m.energy < 0) m.energy = 0
                }
                if (tech.isAddRemoveMaxHealth) {
                    if (!this.isBoss) { //lose 0.01x of current max, scaled to undo the multipliers in m.setMaxEnergy and m.setMaxHealth
                        if (tech.isEnergyHealth) {
                            const scale = level.isReducedEnergy ? (simulation.difficultyOptions.isStrongerConstraints ? 0.3 : 0.55) : 1
                            tech.healMaxEnergyBonus -= 0.01 * m.maxEnergy * tech.inverseFireRate / m.fieldUpgrades[1].energyHealthRatio / scale
                            m.setMaxEnergy();
                        } else {
                            const scale = level.isReducedHealth ? (simulation.difficultyOptions.isStrongerConstraints ? 0.3 : 0.6) : 1
                            tech.extraMaxHealth -= 0.01 * m.maxHealth * m.fieldUpgrades[1].energyHealthRatio / scale //decrease max health
                            m.setMaxHealth();
                        }
                    }
                }
                if (tech.cloakDuplication > 0 && !this.isBoss) {
                    tech.cloakDuplication = Math.max(0, tech.cloakDuplication - 0.01)
                    powerUps.setPowerUpMode(); //needed after adjusting duplication chance
                }
            },
            removeConsBB() {
                for (let i = 0, len = consBB.length; i < len; ++i) {
                    if (consBB[i].bodyA === this) {
                        if (consBB[i].bodyB.shield) { //&& !this.shield
                            consBB[i].bodyB.do = function () { this.death() }
                        }
                        consBB[i].bodyA = consBB[i].bodyB;
                        Composite.remove(engine.world, consBB[i]);
                        consBB.splice(i, 1);
                        this.removeConsBB();
                        break;
                    } else if (consBB[i].bodyB === this) {
                        if (consBB[i].bodyA.shield) {
                            consBB[i].bodyA.do = function () { this.death() }
                        }
                        consBB[i].bodyB = consBB[i].bodyA;
                        Composite.remove(engine.world, consBB[i]);
                        consBB.splice(i, 1);
                        this.removeConsBB();
                        break;
                    }
                }
            },
            removeCons() {
                for (let i = 0, len = cons.length; i < len; ++i) {
                    if (cons[i].bodyA === this) {
                        cons[i].bodyA = cons[i].bodyB;
                        Composite.remove(engine.world, cons[i]);
                        cons.splice(i, 1);
                        this.removeCons();
                        break;
                    } else if (cons[i].bodyB === this) {
                        cons[i].bodyB = cons[i].bodyA;
                        Composite.remove(engine.world, cons[i]);
                        cons.splice(i, 1);
                        this.removeCons();
                        break;
                    }
                }
            },
            //replace dead mob with fractured shards based on attack type
            replace(i) {
                const immersion = (typeof window !== "undefined" && window.ngonImmersion) ? window.ngonImmersion : null;
                const corpseMod = !!(immersion && immersion.isModOn("corpse_debris"));
                const canSpawnMp = !window.ngonMP || !window.ngonMP.S || !window.ngonMP.S.inGame || window.ngonMP.S.solo || window.ngonMP.S.isHost;
                const baseMaxMobBody = Number.isFinite(mobs.maxMobBody) ? mobs.maxMobBody : (Number.isFinite(this.maxMobBody) ? this.maxMobBody : 40);
                const capLimit = corpseMod ? (baseMaxMobBody + (immersion.CONFIG.CAPS.CORPSES || 14)) : baseMaxMobBody;
                const allowCorpse = corpseMod
                    ? (canSpawnMp && !this.isMobBullet && !this.isBossShield && !this.isGhost && (this.leaveBody || this.radius > 10) && body.length < capLimit + 8 && this.mass < 250 * (localSettings.isHideHUD ? 0.4 : 1) && this.mass > 0.1 && this.radius > 8)
                    : (this.leaveBody && body.length < baseMaxMobBody && this.mass < 200 * (localSettings.isHideHUD ? 0.4 : 1) && this.mass > 1 && this.radius > 18);

                if (allowCorpse) {
                    const corpseNow = typeof performance !== "undefined" ? performance.now() : Date.now();
                    const corpseLife = corpseMod ? immersion.CONFIG.LIFETIMES.CORPSE_MS : 0;
                    const DEBRIS_GROUP = (typeof destructibleTerrain !== "undefined" && destructibleTerrain.CONFIG && Number.isFinite(destructibleTerrain.CONFIG.DEBRIS_COLLISION_GROUP))
                        ? destructibleTerrain.CONFIG.DEBRIS_COLLISION_GROUP
                        : -99;
                    const tagCorpse = (bd) => {
                        if (!bd) return;
                        bd.collisionFilter.group = DEBRIS_GROUP;
                        if (!corpseMod) return;
                        bd.isCorpseDebris = true;
                        bd.fillStyle = typeof this.fill === "string" && this.fill ? this.fill : "#888";
                        bd.strokeStyle = typeof this.stroke === "string" && this.stroke ? this.stroke : "#222";
                        bd._corpseBornAt = corpseNow;
                        bd._corpseLifeMs = corpseLife;
                    };

                    const polyArea = (pts) => {
                        if (!pts || pts.length < 3) return 0;
                        let a = 0;
                        for (let k = 0; k < pts.length; k++) {
                            const p1 = pts[k];
                            const p2 = pts[(k + 1) % pts.length];
                            a += p1.x * p2.y - p2.x * p1.y;
                        }
                        return Math.abs(a) * 0.5;
                    };
                    const polyCentre = (pts) => {
                        let sx = 0, sy = 0;
                        for (let k = 0; k < pts.length; k++) {
                            sx += pts[k].x;
                            sy += pts[k].y;
                        }
                        const n = Math.max(1, pts.length);
                        return { x: sx / n, y: sy / n };
                    };
                    const clipConvexByLine = (pts, cx, cy, nx, ny, keepPositive) => {
                        if (!pts || pts.length < 3) return [];
                        const sign = keepPositive ? 1 : -1;
                        const out = [];
                        const dist = (p) => ((p.x - cx) * nx + (p.y - cy) * ny) * sign;
                        for (let k = 0; k < pts.length; k++) {
                            const a = pts[k];
                            const bPt = pts[(k + 1) % pts.length];
                            const da = dist(a);
                            const db = dist(bPt);
                            const inA = da >= -1e-4;
                            const inB = db >= -1e-4;
                            if (inA && inB) {
                                out.push({ x: bPt.x, y: bPt.y });
                            } else if (inA && !inB) {
                                const t = da / (da - db || 1);
                                out.push({ x: a.x + (bPt.x - a.x) * t, y: a.y + (bPt.y - a.y) * t });
                            } else if (!inA && inB) {
                                const t = da / (da - db || 1);
                                out.push({ x: a.x + (bPt.x - a.x) * t, y: a.y + (bPt.y - a.y) * t });
                                out.push({ x: bPt.x, y: bPt.y });
                            }
                        }
                        const dedup = [];
                        for (let k = 0; k < out.length; k++) {
                            const prev = dedup[dedup.length - 1];
                            if (!prev || Math.hypot(out[k].x - prev.x, out[k].y - prev.y) > 0.75) {
                                dedup.push(out[k]);
                            }
                        }
                        if (dedup.length > 2 && Math.hypot(dedup[0].x - dedup[dedup.length - 1].x, dedup[0].y - dedup[dedup.length - 1].y) <= 0.75) {
                            dedup.pop();
                        }
                        return dedup;
                    };
                    const tryBisect = (poly, angle) => {
                        if (!poly || poly.length < 3) return null;
                        const c = polyCentre(poly);
                        const nx = -Math.sin(angle);
                        const ny = Math.cos(angle);
                        const pA = clipConvexByLine(poly, c.x, c.y, nx, ny, true);
                        const pB = clipConvexByLine(poly, c.x, c.y, nx, ny, false);
                        if (pA.length >= 3 && pB.length >= 3 && polyArea(pA) > 14 && polyArea(pB) > 14) {
                            return [pA, pB];
                        }
                        return null;
                    };

                    const hull = Matter.Vertices.hull(Matter.Vertices.clockwiseSort(this.vertices));
                    const hitKind = this._lastHitKind || "bullet";
                    const hitAng = Number.isFinite(this._lastHitAngle)
                        ? this._lastHitAngle
                        : (Math.hypot(this.velocity?.x || 0, this.velocity?.y || 0) > 0.2
                            ? Math.atan2(this.velocity.y, this.velocity.x)
                            : (this.angle || 0));
                    const hitOrigin = (this._lastHitOrigin && Number.isFinite(this._lastHitOrigin.x))
                        ? this._lastHitOrigin
                        : { x: this.position.x - Math.cos(hitAng) * 20, y: this.position.y - Math.sin(hitAng) * 20 };

                    let piecePolys = [];
                    if (hitKind === "slash" || hitKind === "beam") {
                        const split = tryBisect(hull, hitAng) || tryBisect(hull, hitAng + Math.PI * 0.5);
                        if (split) {
                            if (hitKind === "beam") {
                                piecePolys = split.map((poly) => {
                                    const c = polyCentre(poly);
                                    return poly.map((pt) => ({
                                        x: c.x + (pt.x - c.x) * 0.91,
                                        y: c.y + (pt.y - c.y) * 0.91,
                                    }));
                                });
                            } else {
                                piecePolys = split;
                            }
                        }
                    } else if (hitKind === "explosion") {
                        const first = tryBisect(hull, hitAng + 0.35) || tryBisect(hull, hitAng + Math.PI * 0.5);
                        if (first) {
                            const ortho = hitAng + Math.PI * 0.52 + (Math.random() - 0.5) * 0.4;
                            for (let s = 0; s < first.length; s++) {
                                if (polyArea(first[s]) > 45 && (this.radius > 17 || s === 0)) {
                                    const sub = tryBisect(first[s], ortho + s * 0.35);
                                    if (sub) {
                                        piecePolys.push(sub[0], sub[1]);
                                        continue;
                                    }
                                }
                                piecePolys.push(first[s]);
                            }
                        }
                    } else {
                        const tilted = hitAng + (Math.random() - 0.5) * 0.85;
                        const first = tryBisect(hull, tilted) || tryBisect(hull, tilted + Math.PI * 0.5);
                        if (first) {
                            if (hull.length >= 5 && this.radius > 20) {
                                const bigIdx = polyArea(first[0]) >= polyArea(first[1]) ? 0 : 1;
                                const smallIdx = 1 - bigIdx;
                                const sub = tryBisect(first[bigIdx], tilted + Math.PI * 0.45);
                                if (sub) {
                                    piecePolys = [first[smallIdx], sub[0], sub[1]];
                                } else {
                                    piecePolys = first;
                                }
                            } else {
                                piecePolys = first;
                            }
                        }
                    }

                    // Guarantee dead mobs break apart rather than dropping one whole shape
                    if (piecePolys.length < 2 && hull.length >= 4) {
                        const mid = Math.floor(hull.length / 2);
                        const p1 = hull.slice(0, mid + 1);
                        const p2 = hull.slice(mid).concat([hull[0]]);
                        if (p1.length >= 3 && p2.length >= 3) piecePolys = [p1, p2];
                    } else if (piecePolys.length < 2 && hull.length === 3) {
                        const midEdge = { x: (hull[1].x + hull[2].x) * 0.5, y: (hull[1].y + hull[2].y) * 0.5 };
                        piecePolys = [
                            [hull[0], hull[1], midEdge],
                            [hull[0], midEdge, hull[2]],
                        ];
                    }

                    const sortedPieces = piecePolys
                        .map((verts) => ({ verts, area: (verts && verts.length >= 3) ? polyArea(verts) : 0 }))
                        .filter((p) => p.area >= 10)
                        .sort((a, b) => b.area - a.area);

                    const physicalLimit = Math.min(3, sortedPieces.length);
                    if (typeof destructibleTerrain !== "undefined" && typeof destructibleTerrain.trimExcessDebris === "function") {
                        destructibleTerrain.trimExcessDebris(Math.max(12, physicalLimit));
                    }
                    if (corpseMod) immersion.enforceCorpseCap(physicalLimit);

                    const nx = -Math.sin(hitAng);
                    const ny = Math.cos(hitAng);
                    const cxHull = polyCentre(hull);
                    const spawned = [];
                    const canSpawnVisualChip = immersion && typeof immersion.spawnCorpseChip === "function";
                    for (let pIdx = 0; pIdx < sortedPieces.length; pIdx++) {
                        const verts = sortedPieces[pIdx].verts;
                        const area = sortedPieces[pIdx].area;
                        const pc = polyCentre(verts);

                        let vx = (this.velocity?.x || 0) * 0.42;
                        let vy = (this.velocity?.y || 0) * 0.42;
                        let angVel = (this.angularVelocity || 0) * 0.5;
                        if (hitKind === "slash" || hitKind === "beam") {
                            const side = ((pc.x - cxHull.x) * nx + (pc.y - cxHull.y) * ny) >= 0 ? 1 : -1;
                            const sep = (hitKind === "slash" ? 2.6 : 1.9) + Math.random() * 1.4;
                            const along = hitKind === "slash" ? 1.8 : 0.9;
                            vx += nx * side * sep + Math.cos(hitAng) * along;
                            vy += ny * side * sep + Math.sin(hitAng) * along;
                            angVel += side * (0.06 + Math.random() * 0.06);
                        } else if (hitKind === "explosion") {
                            const outA = Math.atan2(pc.y - hitOrigin.y, pc.x - hitOrigin.x) + (Math.random() - 0.5) * 0.35;
                            const blast = 4.6 + Math.random() * 4.4;
                            vx += Math.cos(outA) * blast;
                            vy += Math.sin(outA) * blast - 0.8;
                            angVel += (Math.random() < 0.5 ? -1 : 1) * (0.08 + Math.random() * 0.11);
                        } else {
                            const spreadA = hitAng + (Math.random() - 0.5) * 0.9;
                            const kick = 2.2 + Math.random() * 2.6;
                            vx += Math.cos(spreadA) * kick;
                            vy += Math.sin(spreadA) * kick;
                            angVel += (Math.random() < 0.5 ? -1 : 1) * (0.04 + Math.random() * 0.08);
                        }

                        // Small splinters or pieces beyond top 3 largest become lightweight 2D visual chips (no Matter body)
                        const makeVisual = canSpawnVisualChip && (spawned.length >= 3 || (spawned.length >= 2 && area < 240));
                        if (makeVisual) {
                            immersion.spawnCorpseChip(pc.x, pc.y, vx, vy, Math.max(4, Math.min(16, Math.sqrt(area) * 0.55)), this.fill || "#8892a0", this.stroke || "#1e293b", angVel);
                            continue;
                        }

                        const bd = Matter.Bodies.fromVertices(pc.x, pc.y, verts);
                        if (!bd) continue;

                        Matter.Body.setVelocity(bd, { x: vx, y: vy });
                        Matter.Body.setAngularVelocity(bd, angVel);
                        bd.collisionFilter.category = cat.body;
                        bd.collisionFilter.mask = cat.player | cat.map | cat.body | cat.bullet | cat.mob | cat.mobBullet;
                        bd.classType = "body";
                        bd.frictionAir = corpseMod ? 0.018 : 0.002;
                        bd.friction = corpseMod ? 0.25 : 0.08;
                        tagCorpse(bd);
                        body.push(bd);
                        Composite.add(engine.world, bd);
                        spawned.push(bd);
                    }

                    if (!corpseMod && spawned.length) {
                        let totalMass = 0;
                        for (let k = 0; k < spawned.length; k++) totalMass += spawned[k].mass || 0;
                        if (totalMass > 14) {
                            const massLimit = 7 + 5 * Math.random();
                            const s = Math.max(0.55, Math.min(0.95, Math.sqrt(massLimit / totalMass)));
                            for (let k = 0; k < spawned.length; k++) Matter.Body.scale(spawned[k], s, s);
                        }
                    }

                    Matter.Composite.remove(engine.world, this);
                    mob.splice(i, 1);
                    if (tech.isMobBlockFling && spawned.length) {
                        const who = spawned[spawned.length - 1];
                        if (who && !who.isNotHoldable) {
                            b.targetedBlock(who);
                            Matter.Body.setAngularVelocity(who, (0.5 + 0.2 * Math.random()) * (Math.random() < 0.5 ? -1 : 1));
                        }
                    }
                } else {
                    Matter.Composite.remove(engine.world, this);
                    mob.splice(i, 1);
                }
            }
        });
        if (typeof mob[i].damage === "function") mob[i].damage.__isRealMobDamage = true;
        mob[i].alertRange2 = Math.pow(mob[i].radius * 3 + 550, 2);
        mobs.initializeInvulnerability(mob[i]);
        Composite.add(engine.world, mob[i]); //add to world
    }
};
