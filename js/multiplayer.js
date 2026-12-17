/*
 * n-gon multiplayer v10-S (game-loop self-repair: errors no longer freeze the guest screen; v10-R: connection fixes: one-way visibility heartbeat + reliable fallback, adaptive smoothing, 30 Hz; v10-Q: title-screen lobby play, community-maps option; v10-L: exit match, save and load whole matches, timers survive title return; v10-K: attack timing, hit particles, single corpse, own choices, companions, host-only start; v10-J: cloak flash, blend modes, host-authoritative difficulty, guest experiment scroll; spectator camera, gravity-flip buttons, host room settings, panel UI; triangle bullets sent as real polygons; flash frames, shared self-spawned pickups, experimental ready gate, 9 KB packet budget, hashed mob roster; spectators removed from the world, real skins mirrored, no duplicate mob-death visuals, touch-to-claim blocks; F stability: packet validation/rate limits/chunking, pruning, invalid-body cleanup; visual mirror, guest mob effects, printed flag, real bullet shapes, cloak fix, spectators non-solid, pilot wave claim, shared experimental mode) / v9-E  (v9-D + match management: host-authoritative level changes, reconnect/late-join parity, duplicate-connection fix, training isolation; combat sync: duplicate-damage guards, mirrored explosions, bullets on the ghost time base, field/immunity visuals; elimination + revival; ordered snapshots; world sync fixes; permission-based joins)
 *
 * Design
 *  - Every client runs its OWN player, guns, techs and fields with the game's normal code.
 *  - Other players are lightweight "ghost" mobs (interpolated), so every existing bullet,
 *    explosion or laser that damages mobs automatically supports PvP.
 *  - Other players' bullets are streamed as generic shapes (visual only).
 *  - Mobs are simulated by one host. Other clients get puppets that are position-interpolated;
 *    damage they deal is forwarded to the host.
 *  - Any number of players can join (full mesh, late join supported, in any join order).
 *
 * v4 features (kept)
 *  - MAP SYNC: every level is built from a seed derived from (run seed + level number) with Math.random swapped
 *    for the shared seeded generator, so every player builds the IDENTICAL level.
 *  - PAUSE / UPGRADE SCREEN: a paused player is shown to the others as a faded, invulnerable ghost that falls to
 *    the ground instead of floating, and mobs ignore it.
 *  - simulation.cycle is nudged towards the host's so cycle-driven moving platforms stay in sync.
 *  - Late join works whichever player has the smaller id.
 *
 * v5 features (kept)
 *  - Level buttons are host-authoritative and account for every connected player's ghost position.
 *  - Guests no longer create runtime enemies independently; the host replicates enemy spawn/death events.
 *  - Enemy roster reconciliation compares stable mob IDs, not only enemy counts.
 *  - Host snapshots include shared level bodies, including static doors moved with setPosition().
 *  - Level custom-layer random effects use a per-run/per-level/per-cycle deterministic stream.
 *
 * v6 (this version): the two sets of features now work together
 *  - The player you joined stays the session host (v5), BUT if the host pauses / opens the upgrade screen / hides the
 *    tab for more than half a second, the host role moves to a non-paused player, so one player can no longer freeze
 *    the mobs, doors and buttons for everybody. It moves back as soon as the preferred host is active again.
 *  - Host messages are accepted from whoever is the current host, so role changes never drop packets.
 *  - A new host re-publishes all button states so doors don't get stuck after a hand-over.
 *
 * v7: support for newer n-gon builds (written from the new index.html; every new hook is feature-detected,
 *     run ngonMP.diag() in the console to see which hooks were found in your build)
 *  - Training mode is a private solo run: nothing is synced and nobody else is pulled into it.
 *  - Checkpoints (continue / import file / import code): only the host can load one; guests are told so. When the host
 *    finishes loading, everybody restarts from the same seed and catches up to the same level ("resync").
 *  - Level editor is blocked while connected (local levels differ per player).
 *  - Level pool / local levels: the host sends which level it is on; a player whose level order differs gets a warning.
 *  - level.start() may now finish asynchronously (local levels with code): the shared seeding and "level built" step
 *    wait for it to finish.
 *  - Moving/breaking level geometry is synced generically: every static map body gets an id, the host streams the
 *    ones that move (doors, platforms, lifts from any level element) and which ones were destroyed, so levels built
 *    by the new level-elements system stay in sync even if its API differs from the old level.button().
 *  - The cycle nudge is skipped when players use different "limit frames per second" settings.
 */
(function () {
    'use strict';
    // n-gon's simulation.clearTimeouts() cancels EVERY timer on the page (when a run ends, on rewind...). The multiplayer's own timers
    // (connection checks, player list, heartbeats) must survive that, or the lobby silently dies after the first death.
    const PROT = new Set();
    const rawSetTimeout = window.setTimeout.bind(window), rawSetInterval = window.setInterval.bind(window);
    const setTimeout = function (f, ms, ...a) { let id; id = rawSetTimeout(function () { PROT.delete(id); return typeof f === 'function' ? f.apply(this, a) : undefined; }, ms); PROT.add(id); return id; };
    const setInterval = function (f, ms, ...a) { const id = rawSetInterval(f, ms, ...a); PROT.add(id); return id; };
    if (window.__ngonMP) return;
    window.__ngonMP = true;

    const CORE = window.ngonMPCore;
    if (!CORE) { console.error('[MP] js/mp-core.js not loaded'); return; }

    const DEBUG = false;
    const CFG = {
        tickMs: 33,          // ~30 Hz smooth network send cadence
        interpMs: 75,        // adaptive interpolation delay (see adaptInterp)
        maxBullets: 160,
        pvpScale: 0.01,
        syncCycle: true,     // keep simulation.cycle close to the host (moving platforms etc.)
        staleMs: 1500,       // no state packet for this long => treat peer as paused
        maxMsgPerSec: 1200,  // per peer; high-rate combat + mod events
        maxPeers: 12,
        maxPktBytes: 45000,  // one state packet never exceeds this (JSON size); cosmetic arrays trim first
        hostPauseMs: 500,    // a player must be paused this long before the host role moves away from them
        peerjsSrc: 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js',
    };
    const NOOP = function () { };
    const SKIP_SPAWN = /^(mapRect|mapVertex|mapRectNow|mapVertexNow|bodyRect|bodyVertex|body\w*|\w+Vector|spawnChance|allowedPickList|debris|pickList|fullPickList|setMobTypeSpawnOrder|setSpawnList|randomizeSpawnList|dmg\w*|mobDmg\w*|props\w*|spawnBuilding|spawnStairs|addResearchToLevel|sandPaper)$/;
    const PUPPET_NOOPS = ['locatePlayer', 'seePlayerCheck', 'seePlayerByLookingAt', 'seePlayerByHistory', 'seePlayerCheckByDistance', 'seePlayerByDistOrLOS', 'alwaysSeePlayer', 'alertNearByMobs', 'attraction', 'repulsion', 'gravity'];

    // ---- helpers (NOTE: never use Math.random here, n-gon seeds it and we must not disturb the RNG) ----
    const q = (v, k = 1) => Number.isFinite(v) ? Math.round(v * k) : 0;
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const now = () => performance.now();
    const log = (...a) => { if (DEBUG) console.log('[MP]', ...a); };
    const lerpAngle = CORE.lerpAngle;
    const stepMs = () => (typeof simulation !== 'undefined' && Number.isFinite(simulation.fpsInterval) && simulation.fpsInterval > 0) ? simulation.fpsInterval : 1000 / 72;
    function sample(buf, t) { return CORE.sampleHermite(buf, t, stepMs()); }

    const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0];
    const errCount = {};
    function guard(name, fn) {
        return function () {
            if ((errCount[name] | 0) >= 500) return undefined;
            try { return fn.apply(this, arguments); }
            catch (e) {
                const n = errCount[name] = (errCount[name] | 0) + 1;
                if (n <= 3) console.warn('[MP] error in ' + name + ':', e);
                if (n === 500) console.warn('[MP] ' + name + ' switched off after repeated errors');
                return undefined;
            }
        };
    }
    const HOOKS = {};   // label -> true/false (was the function found in this n-gon build?)  see ngonMP.diag()
    function wrapFn(obj, key, label, make) {
        const orig = obj && obj[key];
        if (typeof orig !== 'function') { HOOKS[label] = false; console.warn('[MP] ' + label + ' not found in this build - that part of the mod is skipped'); return false; }
        if (orig._mpw) return true;
        HOOKS[label] = true;
        const w = make(orig); w._mpw = true; obj[key] = w; return true;
    }

    const NEEDED = ['simulation', 'level', 'm', 'mobs', 'spawn', 'Matter', 'b', 'engine', 'cat', 'mob', 'body', 'bullet', 'powerUp', 'powerUps', 'map', 'ctx'];
    function missingGlobals() {
        return NEEDED.filter(n => { try { return (0, eval)('typeof ' + n) === 'undefined'; } catch (e) { return false; } });
    }
    function whenReady(cb) {
        let tries = 0;
        const t = setInterval(() => {
            tries++;
            const miss = missingGlobals();
            if (!miss.length) { clearInterval(t); cb(); }
            else if (tries === 100) console.warn('[MP] still waiting for the game to load, missing: ' + miss.join(', '));
        }, 120);
    }
    function loadPeerBg(cb) {
        if (typeof Peer !== 'undefined') { try { cb(); } catch (e) { } return; }
        const srcs = [CFG.peerjsSrc, 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js'];
        let i = 0;
        const next = () => {
            if (typeof Peer !== 'undefined') { try { cb(); } catch (e) { } return; }
            if (i >= srcs.length) return; // offline or blocked: built-in /mp-ws + WebRTC work without retrying loudly
            const s = document.createElement('script'); s.src = srcs[i++]; let done = false;
            const fail = () => { if (done) return; done = true; try { s.remove(); } catch (e) { } next(); };
            s.onload = () => { if (done) return; done = true; if (typeof Peer !== 'undefined') { try { cb(); } catch (e) { } } else next(); };
            s.onerror = fail; setTimeout(fail, 6000); document.head.appendChild(s);
        };
        next();
    }

    function init() {
        const Body = Matter.Body, Composite = Matter.Composite, Bodies = Matter.Bodies;
        const LC = () => (level.levelsCleared | 0);

        const MPM = () => (typeof window !== 'undefined' && window.ngonMPModes) ? window.ngonMPModes : null;

        const S = {
            id: null, hostId: null, sessionHostId: null, isHost: true,
            name: localStorage.getItem('p2pUsername') || 'player',
            peers: new Map(),
            together: true, pvp: false, room: { max: 8, ask: true, gun: true, share: false, mode: 'coop', scaleWithPlayers: false, teams: {}, settings: CORE.sanitizeModeSettings({}), bans: CORE.sanitizeBans({}) },
            downed: false, downedLeft: 0, revProg: 0, specTargetId: null, team: null, lastPvpHit: null,
            forceLocalNext: false, hostAction: false, lvlReqLc: -1, lvlReqAt: 0,
            inGame: false, loading: false, applying: false, replay: false, inPuppet: false,
            replayNew: [], grp: 0, ctr: 0, tickN: 0,
            aliveIds: null, mc: null,
            catchTarget: -1, catchRunning: false,
            runSeed: null, remotePending: false,
            paused: false, pausedAt: 0, stuck: 0, lastCycle: -1, hostCy: null,
            dmgSeq: 0, fxSeq: 0, mfxSeq: 0, epoch: (crypto.getRandomValues(new Uint32Array(1))[0]).toString(36), sendSeq: 0, dead: false, deadLc: -1, deadAt: 0, revivedLc: -1, revAuth: -1, forceDeath: false, reviveTimer: null,
            buttons: Object.create(null), buttonSeq: 0, buttonSent: new Map(), remoteButtons: new Map(),
            buildingLevel: false, lastRosterAt: 0, lastButtonSnapshotAt: 0,
            solo: false, savePending: false, saveStarted: false, saveWatching: false, olWarned: -1, forceLv: null, forceFlip: null, forceDf: null,
            mapIds: null, mapSent: new Map(), mapBase: new Map(),
            hazards: [], hazardSent: [], doors: [], doorSent: [], breakables: [], breakableSent: [],
            initialPuIds: new Set(), puGone: new Set(), lastWorldDeltaAt: 0,
            applyingShared: 0, actSeq: 0, loadoutSeq: 0, loadoutSnap: null,
            modHandlers: new Map(), modListeners: new Map(), modStates: new Map(), modProjs: [],
            transportMode: 'connecting',
        };
        try {
            const savedCfg = JSON.parse(localStorage.getItem('mpRoomCfgV1') || 'null');
            if (savedCfg && typeof savedCfg === 'object') {
                if (savedCfg.settings) S.room.settings = CORE.sanitizeModeSettings(savedCfg.settings);
                if (savedCfg.bans) S.room.bans = CORE.sanitizeBans(savedCfg.bans);
            }
        } catch (e) { }
        function saveRoomCfgLocal() {
            try {
                localStorage.setItem('mpRoomCfgV1', JSON.stringify({
                    settings: CORE.sanitizeModeSettings(S.room.settings),
                    bans: CORE.sanitizeBans(S.room.bans),
                }));
            } catch (e) { }
        }
        let refreshCfgModal = () => { };
        let openRoomConfigModal = () => { };
        function applyRoomSettingsAndBans(settingsRaw, bansRaw) {
            if (settingsRaw && typeof settingsRaw === 'object') {
                S.room.settings = CORE.sanitizeModeSettings(settingsRaw);
            }
            if (bansRaw && typeof bansRaw === 'object') {
                S.room.bans = CORE.sanitizeBans(bansRaw);
            }
            try {
                if (typeof destructibleTerrain !== 'undefined' && typeof destructibleTerrain.setEnabled === 'function') {
                    destructibleTerrain.setEnabled(S.room.settings.destructibleTerrain !== false);
                }
            } catch (e) { }
            refreshCfgModal();
        }
        const ghosts = new Map();       // peerId -> ghost mob
        const mobMap = new Map();       // netId -> mob
        const bodyMap = new Map();      // netId -> block
        const puMap = new Map();        // pid -> powerUp
        let spawnQ = [], deathQ = [], opsQ = [], dropQ = [], ownPuQ = [], tileOpsQ = [];
        let bodySnapshotSeen = null;
        const dmgOut = new Map();       // netId -> [dmg, pierce]
        let fxQ = [];                    // explosion visuals & native FX events to mirror on the other players' screens
        const nativeFx = [];             // active native peer FX drawn efficiently without VM overhead
        const pvpOut = new Map();       // peerId -> dmg
        const actQ = [];                 // immediate combat/weapon trigger events

        // ------------------------------------------------------------------ networking (WS + WebRTC + BroadcastChannel + background PeerJS)
        const PREFIX = 'ngonmp-', LOBBY_ID = 'ngonmp_lobby_v1';
        const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
        const sessionSuffix = (() => {
            try {
                const bytes = new Uint8Array(8);
                crypto.getRandomValues(bytes);
                return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
            } catch (e) {
                return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
            }
        })();
        const idFor = (name, n) => PREFIX + (slug(name) || 'player') + '-' + sessionSuffix + (n > 1 ? '-' + n : '');
        const validId = id => typeof id === 'string' && /^[\w-]{1,64}$/.test(id);
        const cleanName = s => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 20);
        let peer = null, peerGen = 0, lastPeerId = null;
        let ws = null, wsOpen = false, wsEverOpened = false, wsTimer = null, wsRetry = 0, wsDirAt = 0;
        let bc = null;
        const wsDir = new Map();         // directory from built-in /mp-ws server
        const bcDir = new Map();         // directory from BroadcastChannel (local browser tabs)
        const pjsDir = new Map();        // directory from PeerJS cloud lobby
        const vConns = new Map();        // `${peerId}|${label}` -> ConnAdapter
        const rtcMesh = new Map();       // peerId -> { pc, dcEv, dcSt, polite, makingOffer, ignoreOffer, state }
        const kickedPeers = new Map();   // peerId -> expiry timestamp (ms)
        function isKickedPeer(id) {
            const until = kickedPeers.get(id);
            if (!until) return false;
            if (until > now()) return true;
            kickedPeers.delete(id);
            return false;
        }
        function sendBye(id) {
            if (!validId(id)) return;
            try { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'bye', id })); } catch (e) { }
            try { if (bc) bc.postMessage({ kind: 'bye', from: id }); } catch (e) { }
            try { if (hubConn && hubConn.open) hubConn.send({ t: 'bye', id }); } catch (e) { }
            try {
                if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function' && (location.protocol === 'http:' || location.protocol === 'https:')) {
                    navigator.sendBeacon('/mp-bye', new Blob([JSON.stringify({ id })], { type: 'application/json' }));
                }
            } catch (e) { }
        }
        S.baseName = cleanName(localStorage.getItem('p2pUsername')) || ('player' + (rnd() % 9000 + 1000));
        S.name = S.baseName;

        function openPeers() { const r = []; for (const p of S.peers.values()) if (p.ev && p.ev.open) r.push(p); return r; }
        const ICE_BASE = [
            { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302', 'stun:stun3.l.google.com:19302', 'stun:stun4.l.google.com:19302'] },
            { urls: ['stun:stun.cloudflare.com:3478', 'stun:global.stun.twilio.com:3478', 'stun:stun.nextcloud.com:443'] },
            { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp', 'turns:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' },
            { urls: ['turn:freestun.net:3478', 'turns:freestun.net:5349'], username: 'free', credential: 'free' },
        ];
        function iceList() {
            const l = ICE_BASE.slice();
            try { const x = JSON.parse(localStorage.getItem('p2pIce') || 'null'); if (Array.isArray(x)) for (const e of x.slice(0, 8)) if (e && e.urls) l.push({ urls: e.urls, username: e.username, credential: e.credential }); } catch (e) { }
            return l;
        }
        const SERVERS_BASE = [
            { n: 'PeerJS cloud', host: '0.peerjs.com', port: 443, path: '/', secure: true, key: 'peerjs' },
            { n: 'peerjs.92k.de', host: 'peerjs.92k.de', port: 443, path: '/', secure: true, key: 'peerjs' },
        ];
        function serverList() {
            const l = SERVERS_BASE.slice();
            const add = c => { if (c && typeof c.host === 'string' && /^[a-z0-9.\-]{3,100}$/i.test(c.host)) l.push({ n: c.host, host: c.host, port: Number(c.port) || 443, path: typeof c.path === 'string' && /^\/[\w\-\/]*$/.test(c.path) ? (c.path.endsWith('/') ? c.path : c.path + '/') : '/', secure: c.secure !== false, key: String(c.key || 'peerjs').replace(/[^\w\-]/g, '') }); };
            try { const x = JSON.parse(localStorage.getItem('p2pServers') || 'null'); if (Array.isArray(x)) x.slice(0, 6).forEach(add); } catch (e) { }
            try { add(JSON.parse(localStorage.getItem('p2pServer') || 'null')); } catch (e) { }
            return l;
        }
        function peerOpts(debug, srv) {
            const o = { debug, config: { iceServers: iceList(), iceCandidatePoolSize: 4, sdpSemantics: 'unified-plan' }, pingInterval: 4000 };
            if (srv) { o.host = srv.host; o.port = srv.port; o.path = srv.path; o.secure = srv.secure; o.key = srv.key; }
            return o;
        }
        const altPeers = [], lastAttempt = new Map(), viaFor = new Map();
        const primarySrv = () => S.primarySrv || serverList()[0];

        function teardown() {
            S.tearing = true;
            try {
                for (const p of [...S.peers.values()]) {
                    try { removeGhost(p.id); } catch (e) { }
                    try { if (p.ev) p.ev.close(); } catch (e) { }
                    try { if (p.st) p.st.close(); } catch (e) { }
                }
                S.peers.clear();
                for (const vc of vConns.values()) { try { vc.close(true); } catch (e) { } }
                vConns.clear();
                for (const r of rtcMesh.values()) { try { r.pc && r.pc.close(); } catch (e) { } }
                rtcMesh.clear();
                closeLobby();
                clearReconnects();
                approvedPeers.clear();
                clearTimeout(wsTimer); wsTimer = null;
                if (ws) { try { ws.onclose = null; ws.close(); } catch (e) { } ws = null; }
                wsOpen = false;
                if (bc) { try { bc.close(); } catch (e) { } bc = null; }
                wsDir.clear(); bcDir.clear(); pjsDir.clear();
                try { if (peer) peer.destroy(); } catch (e) { }
                for (const a of altPeers.splice(0)) { try { a.destroy(); } catch (e) { } }
                lastAttempt.clear(); viaFor.clear(); S.hostDf = null;
            } finally { S.tearing = false; }
            S.hostModCfg = null; S.hostModSig = null;
            try { if (window.NMM && typeof window.NMM.restorePersonalConfig === 'function') window.NMM.restorePersonalConfig(); } catch (e) { }
            peer = null; S.id = null; S.hostId = null; S.sessionHostId = null; S.isHost = true; S.firstRole = undefined;
        }

        function mergedDir() {
            const nowMs = now();
            dir.clear();
            for (const [id, u] of pjsDir) dir.set(id, { ...u });
            for (const [id, u] of bcDir) {
                if (nowMs - u.at < 6000) dir.set(id, { id: u.id, name: u.name, g: u.g, lc: u.lc, n: u.n });
                else bcDir.delete(id);
            }
            for (const [id, u] of wsDir) dir.set(id, { ...u });
            if (S.id) dir.set(S.id, myInfo());
            ui.refreshDir(); if (dmView) { try { dmView.dir(); } catch (e) { } }
        }
        function setDir(list, bucket) {
            lastDirAt = now();
            const target = bucket || pjsDir;
            target.clear();
            for (const e of list || []) {
                if (!Array.isArray(e) || !validId(e[0])) continue;
                target.set(e[0], { id: e[0], name: cleanName(e[1]) || 'player', g: e[2] ? 1 : 0, lc: e[3] | 0, n: e[4] | 0 });
            }
            mergedDir();
        }
        function updateTransportBadge() {
            const hasRtc = [...rtcMesh.values()].some(r => r.dcEv && r.dcEv.readyState === 'open');
            const hasPjs = !!(peer && peer.open);
            const parts = [];
            if (wsOpen) parts.push(hasRtc ? 'WebRTC + server' : 'server');
            else if (hasRtc) parts.push('Direct P2P');
            if (hasPjs) parts.push('PeerJS');
            if (!parts.length && bc) parts.push('local tabs');
            S.transportMode = parts.join(' · ') || 'offline-ready';
            const open = openPeers();
            if (!S.id) return;
            if (open.length) ui.status((S.isHost ? 'hosting ' : 'joined ') + (open.length + 1) + ' (' + S.transportMode + ')');
            else ui.status('online as ' + S.name + ' · ' + S.transportMode);
        }

        function sendRelayRaw(to, ch, data) {
            if (!S.id || !validId(to) || to === S.id) return false;
            if (ws && wsOpen && ws.readyState === 1) {
                try { ws.send(JSON.stringify({ t: 'relay', to, ch, data })); return true; } catch (e) { }
            }
            if (bc) {
                try { bc.postMessage({ kind: 'relay', from: S.id, to, ch, data }); return true; } catch (e) { }
            }
            return false;
        }
        function sendSigRaw(to, data) {
            if (!S.id || !validId(to) || to === S.id) return false;
            if (ws && wsOpen && ws.readyState === 1) {
                try { ws.send(JSON.stringify({ t: 'sig', to, data })); return true; } catch (e) { }
            }
            if (bc) {
                try { bc.postMessage({ kind: 'sig', from: S.id, to, data }); return true; } catch (e) { }
            }
            return false;
        }

        function makeConnAdapter(peerId, label, outgoing) {
            const key = peerId + '|' + label;
            const handlers = { open: [], data: [], close: [], error: [] };
            const emit = (ev, arg) => {
                const arr = handlers[ev]; if (!arr) return;
                for (const fn of arr.slice()) { try { fn(arg); } catch (e) { } }
            };
            const c = {
                peer: peerId,
                label,
                open: false,
                _was: false,
                _vconn: true,
                _closed: false,
                dc: null,
                on(ev, fn) {
                    if (handlers[ev] && typeof fn === 'function') {
                        handlers[ev].push(fn);
                        if (ev === 'open' && c.open) { try { fn(); } catch (e) { } }
                    }
                    return c;
                },
                _markOpen() {
                    if (c._closed || c.open) return;
                    c.open = true; c._was = true;
                    emit('open');
                },
                _deliver(d) {
                    if (c._closed) return;
                    if (!c.open) c._markOpen();
                    emit('data', d);
                },
                send(d) {
                    if (c._closed) return;
                    if (c.dc && c.dc.readyState === 'open' && c.dc.bufferedAmount < 196608) {
                        try { c.dc.send(JSON.stringify(d)); return; } catch (e) { }
                    }
                    sendRelayRaw(peerId, label, d);
                },
                close(silent) {
                    if (c._closed) return;
                    c._closed = true;
                    const wasOpen = c.open;
                    c.open = false;
                    if (vConns.get(key) === c) vConns.delete(key);
                    if (!silent) {
                        if (wasOpen) sendRelayRaw(peerId, label, { _mpCtrl: 'close' });
                        emit('close');
                    }
                }
            };
            vConns.set(key, c);
            return c;
        }
        function getOrMakeVConn(peerId, label, outgoing, autoAttach) {
            const key = peerId + '|' + label;
            let c = vConns.get(key);
            if (c && !c._closed) return c;
            c = makeConnAdapter(peerId, label, outgoing);
            if (autoAttach) handleIncoming(c);
            return c;
        }

        function attachDataChannelToVConn(peerId, label, dc) {
            const vc = vConns.get(peerId + '|' + label);
            dc.onopen = () => {
                const target = vConns.get(peerId + '|' + label) || vc;
                if (target && !target._closed) {
                    target.dc = dc;
                    target._markOpen();
                }
                updateTransportBadge();
            };
            dc.onmessage = ev => {
                let d; try { d = JSON.parse(ev.data); } catch (e) { return; }
                const target = vConns.get(peerId + '|' + label);
                if (target && !target._closed) target._deliver(d);
            };
            dc.onclose = () => {
                const target = vConns.get(peerId + '|' + label);
                if (target && target.dc === dc) target.dc = null;
                updateTransportBadge();
            };
            dc.onerror = () => {};
            if (dc.readyState === 'open' && vc && !vc._closed) {
                vc.dc = dc;
                vc._markOpen();
                updateTransportBadge();
            }
        }

        function ensureRtcMesh(peerId, initiate) {
            if (typeof RTCPeerConnection !== 'function' || !validId(peerId) || peerId === S.id || S.tearing) return null;
            let entry = rtcMesh.get(peerId);
            if (entry && entry.pc && entry.pc.signalingState !== 'closed' && entry.pc.connectionState !== 'failed') {
                return entry;
            }
            if (entry && entry.pc) { try { entry.pc.close(); } catch (e) { } rtcMesh.delete(peerId); }
            let pc;
            try { pc = new RTCPeerConnection({ iceServers: iceList(), iceCandidatePoolSize: 2 }); } catch (e) { return null; }
            entry = { pc, dcEv: null, dcSt: null, polite: S.id > peerId, makingOffer: false, ignoreOffer: false, candidates: [] };
            rtcMesh.set(peerId, entry);

            const hookChannel = (dc) => {
                if (!dc) return;
                if (dc.label === 'ev') { entry.dcEv = dc; attachDataChannelToVConn(peerId, 'ev', dc); }
                else if (dc.label === 'st') { entry.dcSt = dc; attachDataChannelToVConn(peerId, 'st', dc); }
            };
            pc.ondatachannel = ev => hookChannel(ev.channel);
            pc.onicecandidate = ev => { if (ev.candidate) sendSigRaw(peerId, { kind: 'ice', c: ev.candidate }); };
            pc.onconnectionstatechange = () => {
                if (pc.connectionState === 'connected') updateTransportBadge();
                else if (pc.connectionState === 'closed' || pc.connectionState === 'failed') {
                    if (rtcMesh.get(peerId) === entry) rtcMesh.delete(peerId);
                    updateTransportBadge();
                }
            };
            pc.onnegotiationneeded = async () => {
                if (!initiate && !entry.dcEv) return;
                try {
                    entry.makingOffer = true;
                    await pc.setLocalDescription();
                    sendSigRaw(peerId, { kind: 'sdp', desc: pc.localDescription });
                } catch (e) { } finally { entry.makingOffer = false; }
            };
            if (initiate || S.id < peerId) {
                try {
                    hookChannel(pc.createDataChannel('ev', { ordered: true }));
                    hookChannel(pc.createDataChannel('st', { ordered: false, maxRetransmits: 0 }));
                } catch (e) { }
            }
            return entry;
        }

        async function handleSigPacket(from, data) {
            if (!validId(from) || from === S.id || !data || typeof data !== 'object' || S.tearing || isKickedPeer(from)) return;
            if (!approvedPeers.has(from) && !(S.peers.has(from))) return;
            const entry = ensureRtcMesh(from, false);
            if (!entry) return;
            const pc = entry.pc;
            try {
                if (data.kind === 'sdp' && data.desc) {
                    const desc = data.desc;
                    const offerCollision = desc.type === 'offer' && (entry.makingOffer || pc.signalingState !== 'stable');
                    entry.ignoreOffer = !entry.polite && offerCollision;
                    if (entry.ignoreOffer) return;
                    await pc.setRemoteDescription(desc);
                    if (desc.type === 'offer') {
                        await pc.setLocalDescription();
                        sendSigRaw(from, { kind: 'sdp', desc: pc.localDescription });
                    }
                    while (entry.candidates.length) {
                        const cand = entry.candidates.shift();
                        try { await pc.addIceCandidate(cand); } catch (e) { }
                    }
                } else if (data.kind === 'ice' && data.c) {
                    if (pc.remoteDescription && pc.remoteDescription.type) {
                        try { await pc.addIceCandidate(data.c); } catch (e) { }
                    } else {
                        entry.candidates.push(data.c);
                    }
                }
            } catch (e) { }
        }

        function handleRelayPacket(from, ch, data) {
            if (!validId(from) || from === S.id || !data || typeof data !== 'object' || S.tearing || isKickedPeer(from)) return;
            if (data._mpCtrl === 'open') {
                if (ch === 'ev' || ch === 'st') {
                    if (!approvedPeers.has(from)) return;
                    const c = getOrMakeVConn(from, ch, false, false);
                    attach(c, false);
                    c._markOpen();
                    sendRelayRaw(from, ch, { _mpCtrl: 'ack' });
                    if (ch === 'ev') ensureRtcMesh(from, S.id < from);
                    return;
                }
                if (ch === 'mp-control') {
                    const prev = vConns.get(from + '|mp-control');
                    if (prev) { try { prev.close(true); } catch (e) { } vConns.delete(from + '|mp-control'); }
                }
                const c = getOrMakeVConn(from, ch, false, true);
                if (data.reqId != null) c._reqId = data.reqId;
                c._markOpen();
                sendRelayRaw(from, ch, { _mpCtrl: 'ack', reqId: data.reqId || null });
                return;
            }
            if (data._mpCtrl === 'ack') {
                const c = vConns.get(from + '|' + ch);
                if (c && !c._closed) {
                    if (ch === 'mp-control' && data.reqId != null && c._reqId != null && data.reqId !== c._reqId) return;
                    c._markOpen();
                }
                return;
            }
            if (data._mpCtrl === 'close') {
                const c = vConns.get(from + '|' + ch);
                if (c) {
                    if (ch === 'mp-control' && data.reqId != null && c._reqId != null && data.reqId !== c._reqId) return;
                    c.close(true);
                }
                return;
            }
            let c = vConns.get(from + '|' + ch);
            if (!c) {
                if (ch === 'ev' || ch === 'st') {
                    if (!approvedPeers.has(from)) return;
                    c = makeConnAdapter(from, ch, false);
                    attach(c, false);
                    c._markOpen();
                } else if (ch === 'mp-control' || ch === 'dm') {
                    c = makeConnAdapter(from, ch, false);
                    handleIncoming(c);
                    c._markOpen();
                } else return;
            }
            c._deliver(data);
        }

        function connectServerWs() {
            if (S.tearing || !S.id || typeof WebSocket !== 'function') return;
            if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
            if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
            clearTimeout(wsTimer); wsTimer = null;
            const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
            const url = proto + location.host + '/mp-ws';
            let sock;
            try { sock = new WebSocket(url); } catch (e) { scheduleServerWs(); return; }
            ws = sock;
            sock.onopen = () => {
                if (ws !== sock || S.tearing) { try { sock.close(); } catch (e) { } return; }
                wsOpen = true; wsEverOpened = true; wsRetry = 0; wsDirAt = now();
                sendWsReg(true);
                updateTransportBadge();
            };
            sock.onmessage = ev => {
                let d; try { d = JSON.parse(ev.data); } catch (e) { return; }
                if (!d || typeof d !== 'object') return;
                if (d.t === 'dir' && Array.isArray(d.l)) { wsDirAt = now(); setDir(d.l, wsDir); }
                else if (d.t === 'sig' && d.from && d.data) handleSigPacket(d.from, d.data);
                else if (d.t === 'relay' && d.from && d.ch && d.data !== undefined) handleRelayPacket(d.from, d.ch, d.data);
            };
            sock.onclose = () => {
                if (ws !== sock) return;
                ws = null; wsOpen = false;
                updateTransportBadge();
                if (!S.tearing) scheduleServerWs();
            };
            sock.onerror = () => { };
        }
        function scheduleServerWs() {
            if (S.tearing || wsTimer || !S.id) return;
            if (!wsEverOpened && wsRetry >= 3 && typeof location !== 'undefined' && /\.github\.io$/i.test(location.hostname || '')) return;
            const delay = Math.min(12000, 500 * Math.pow(1.6, Math.min(wsRetry++, 7)));
            wsTimer = setTimeout(() => { wsTimer = null; connectServerWs(); }, delay);
        }
        function sendWsReg(force) {
            if (!S.id) return;
            const info = myInfo();
            const prevId = (S.prevId && S.prevId !== S.id && validId(S.prevId)) ? S.prevId : null;
            if (ws && wsOpen && ws.readyState === 1) {
                try { ws.send(JSON.stringify(prevId ? { t: 'reg', ...info, prevId } : { t: 'reg', ...info })); S.prevId = null; } catch (e) { }
            }
            if (bc) {
                try { bc.postMessage({ kind: 'reg', from: S.id, prevId, info }); } catch (e) { }
            }
        }
        function openBroadcastBridge() {
            if (typeof BroadcastChannel !== 'function' || bc) return;
            try {
                bc = new BroadcastChannel('ngonmp_bc_v1');
                bc.onmessage = ev => {
                    const msg = ev && ev.data;
                    if (!msg || typeof msg !== 'object' || !msg.from || msg.from === S.id || S.tearing) return;
                    if (msg.kind === 'reg' && msg.info && validId(msg.from)) {
                        if (validId(msg.prevId)) bcDir.delete(msg.prevId);
                        bcDir.set(msg.from, { id: msg.from, name: cleanName(msg.info.name) || 'player', g: msg.info.g ? 1 : 0, lc: msg.info.lc | 0, n: msg.info.n | 0, at: now() });
                        mergedDir();
                    } else if (msg.kind === 'bye' && validId(msg.from)) {
                        bcDir.delete(msg.from);
                        mergedDir();
                    } else if (msg.kind === 'relay' && msg.to === S.id) {
                        handleRelayPacket(msg.from, msg.ch, msg.data);
                    } else if (msg.kind === 'sig' && msg.to === S.id) {
                        handleSigPacket(msg.from, msg.data);
                    }
                };
            } catch (e) { bc = null; }
        }

        function handleIncoming(c) {
            if (isKickedPeer(c.peer)) { try { c.close(); } catch (e) { } return; }
            if (c.label === 'lobby') { try { c.close(); } catch (e) { } return; }
            if (c.label === 'mp-control') { handleControl(c); return; }
            if (c.label === 'dm') { handleDmConn(c); return; }
            if (!approvedPeers.has(c.peer)) { try { c.close(); } catch (e) { } return; }
            attach(c, false);
        }
        function attachPeerJs(name, gen) {
            if (typeof Peer === 'undefined' || gen !== peerGen || S.tearing || !S.id) return;
            const order = serverList();
            const tryOpen = (srvIdx, tryCount) => {
                if (gen !== peerGen || S.tearing || !S.id) return;
                const srv = order[srvIdx % order.length];
                let p;
                try { p = new Peer(S.id, peerOpts(0, srv)); } catch (e) { return; }
                peer = p; p._srv = srv; S.primarySrv = srv;
                let opened = false;
                const retryNext = () => {
                    if (gen !== peerGen || opened || peer !== p || S.tearing) return;
                    try { p.destroy(); } catch (e) { }
                    if (peer === p) peer = null;
                    if (tryCount < order.length) setTimeout(() => tryOpen(srvIdx + 1, tryCount + 1), 1500);
                    else setTimeout(() => tryOpen(0, 0), 30000);
                };
                const openTimeout = setTimeout(retryNext, 6000);
                p.on('open', () => {
                    clearTimeout(openTimeout);
                    if (gen !== peerGen || S.tearing) { try { p.destroy(); } catch (e) { } return; }
                    opened = true;
                    connectLobby();
                    updateTransportBadge();
                });
                p.on('connection', handleIncoming);
                p.on('error', e => {
                    clearTimeout(openTimeout);
                    const type = e && e.type;
                    if (type === 'peer-unavailable') { onUnavailable(e, p); return; }
                    if (!opened) retryNext();
                });
                p.on('disconnected', () => {
                    if (gen === peerGen && !p.destroyed && !S.tearing) {
                        setTimeout(() => { try { if (!p.destroyed && p.disconnected) p.reconnect(); } catch (e) { } }, 4000);
                    }
                });
            };
            tryOpen(0, 0);
        }
        function startPeer(name) {
            const gen = ++peerGen;
            const prevId = S.id || lastPeerId;
            if (prevId) sendBye(prevId);
            S.baseName = cleanName(name) || S.baseName;
            S.name = S.baseName;
            teardown();
            S.prevId = prevId || null;
            S.id = idFor(S.baseName, 1);
            lastPeerId = S.id;
            S.hostId = S.id;
            S.sessionHostId = S.id;
            S.firstRole = undefined;
            ui.setId(S.id);
            openBroadcastBridge();
            connectServerWs();
            refreshRole();
            mergedDir();
            updateTransportBadge();
            loadPeerBg(() => attachPeerJs(S.baseName, gen));
        }
        const onPageLeave = () => {
            const id = S.id || lastPeerId;
            if (id) sendBye(id);
            S.tearing = true;
            try { closeLobby(); clearReconnects(); if (ws) ws.close(); if (bc) bc.close(); if (peer) peer.destroy(); for (const a of altPeers) a.destroy(); } catch (e) { }
        };
        window.addEventListener('beforeunload', onPageLeave);
        window.addEventListener('pagehide', onPageLeave);

        const pendingJoin = new Map();
        function joinByName(input) {
            input = String(input || '').trim(); if (!input) return;
            const lower = input.toLowerCase();
            let target = null;
            for (const u of dir.values()) if (u.name.toLowerCase() === lower || u.id === input) { target = u.id; break; }
            if (!target) {
                if (/^ngonmp[-_]/i.test(input) && validId(input)) target = input;
                else {
                    ui.status('player not found — choose them from the online list or enter their full Peer ID');
                    return;
                }
            }
            if (target === S.id) { ui.status('that is you'); return; }
            requestJoin(target);
        }
        const approvedPeers = new Set();
        const reconnectAttempts = new Map(), reconnectTimers = new Map();
        function clearReconnects() {
            for (const timer of reconnectTimers.values()) clearTimeout(timer);
            reconnectTimers.clear(); reconnectAttempts.clear();
        }
        function scheduleReconnect(id) {
            if (!approvedPeers.has(id) || isKickedPeer(id) || !S.id || S.tearing || reconnectTimers.has(id)) return;
            const attempt = reconnectAttempts.get(id) || 0;
            if (attempt >= 12) {
                ui.notify('Connection lost', 'Could not reconnect to ' + (S.peers.get(id)?.name || id) + '. You can select them from the online list to try again.');
                return;
            }
            const delay = Math.min(10000, 1000 * Math.pow(2, attempt));
            const timer = setTimeout(() => {
                reconnectTimers.delete(id);
                if (!approvedPeers.has(id) || S.tearing || (S.peers.get(id) && S.peers.get(id).ev)) return;
                reconnectAttempts.set(id, attempt + 1);
                connectTo(id);
            }, delay);
            reconnectTimers.set(id, timer);
        }
        const pendingCtrlOut = new Map();
        const pendingCtrlIn = new Map();
        let ctrlSeq = 0;
        function dialTransport(target, label, via, reqId) {
            const onFastRelay = (wsOpen && wsDir.has(target)) || bcDir.has(target);
            if (onFastRelay || !(peer && peer.open)) {
                if (label === 'mp-control') {
                    const prev = vConns.get(target + '|mp-control');
                    if (prev) { try { prev.close(true); } catch (e) { } vConns.delete(target + '|mp-control'); }
                    const vc = makeConnAdapter(target, 'mp-control', true);
                    if (reqId != null) vc._reqId = reqId;
                    sendRelayRaw(target, 'mp-control', { _mpCtrl: 'open', reqId: reqId || null });
                    return vc;
                }
                const vc = getOrMakeVConn(target, label, true, false);
                sendRelayRaw(target, label, { _mpCtrl: 'open' });
                if (label === 'ev') ensureRtcMesh(target, true);
                return vc;
            }
            return (via || viaFor.get(target) || peer).connect(target, { label, reliable: label !== 'st' });
        }
        function closeCtrlConn(c) {
            if (!c) return;
            try {
                if (c._vconn) c.close(true);
                else c.close();
            } catch (e) { }
        }
        function sendControl(target, payload, via) {
            if (!S.id || !validId(target) || target === S.id) return;
            const prevOut = pendingCtrlOut.get(target);
            if (prevOut) {
                clearTimeout(prevOut.timer);
                pendingCtrlOut.delete(target);
                closeCtrlConn(prevOut.c);
            }
            const reqId = ++ctrlSeq;
            const msg = { ...payload, reqId };
            lastAttempt.set(target, v => sendControl(target, payload, v));
            let c;
            try { c = dialTransport(target, 'mp-control', via, reqId); }
            catch (e) { ui.status('could not contact that player'); return; }
            const entry = { reqId, c, timer: null };
            pendingCtrlOut.set(target, entry);
            const isCurrent = () => pendingCtrlOut.get(target) === entry;
            entry.timer = setTimeout(() => {
                if (!isCurrent()) return;
                pendingCtrlOut.delete(target);
                closeCtrlConn(c);
                if (!c._mpOpened) ui.notify('Player Unreachable', 'No response after 25s. Please try again shortly.');
            }, 25000);
            c.on('open', () => {
                if (!isCurrent()) return;
                c._mpOpened = true;
                if (S._triedVia) S._triedVia.delete(target);
                if (c.provider) viaFor.set(target, c.provider);
                clearTimeout(entry.timer);
                entry.timer = setTimeout(() => {
                    if (!isCurrent()) return;
                    pendingCtrlOut.delete(target);
                    closeCtrlConn(c);
                }, 120000);
                try { c.send({ ...msg, from: S.id, name: S.name }); } catch (e) { }
            });
            c.on('data', d => {
                if (!isCurrent() || !d || d.t !== 'control-result') return;
                if (d.reqId != null && d.reqId !== reqId) return;
                clearTimeout(entry.timer);
                pendingCtrlOut.delete(target);
                closeCtrlConn(c);
                if (d.ok && payload.t === 'join-request') {
                    approvedPeers.add(target);
                    S.sessionHostId = target; S.hostId = target; S.isHost = false; S.firstRole = undefined;
                    ui.status('request accepted — connecting...'); connectTo(target);
                } else if (d.ok && payload.t === 'invite') {
                    approvedPeers.add(target);
                    ui.notify('Invitation sent', 'Waiting for ' + (payload.targetName || 'the player') + ' to respond.');
                } else if (!d.ok) ui.notify('Request declined', d.reason || 'The player declined the request.');
            });
            c.on('error', () => {
                if (!isCurrent()) return;
                clearTimeout(entry.timer);
                pendingCtrlOut.delete(target);
                ui.notify('Player unavailable', 'Could not reach that player.');
            });
            c.on('close', () => {
                if (!isCurrent()) return;
                clearTimeout(entry.timer);
                pendingCtrlOut.delete(target);
            });
        }
        function requestJoin(target) {
            if (!target || target === S.id) return;
            kickedPeers.delete(target);
            ui.status('sending join request...');
            sendControl(target, { t: 'join-request' });
        }
        function invitePlayer(target, targetName) {
            if (!target || target === S.id) return;
            kickedPeers.delete(target);
            sendControl(target, { t: 'invite', targetName: targetName || 'player' });
            ui.status('sending invitation...');
        }
        function handleControl(c) {
            c.on('data', d => {
                if (!d || typeof d !== 'object') return;
                const from = String(d.from || c.peer || '');
                const who = cleanName(d.name) || 'A player';
                if (d.t === 'join-request' || d.t === 'invite') {
                    const reqId = d.reqId != null ? d.reqId : null;
                    if (reqId != null) pendingCtrlIn.set(from, reqId);
                    const reply = (body) => {
                        try { c.send({ ...body, reqId }); } catch (e) { }
                        setTimeout(() => { try { if (c._vconn) c.close(true); else c.close(); } catch (e) { } }, 50);
                    };
                    if (isKickedPeer(from)) { reply({ t: 'control-result', ok: false, reason: 'You were removed from this session.' }); return; }
                    const isInvite = d.t === 'invite';
                    if (!isInvite && openPeers().length + 1 >= S.room.max) { reply({ t: 'control-result', ok: false, reason: 'The room is full.' }); return; }
                    if (!isInvite && !S.room.ask && (S.isHost || !hasPeers())) { approvedPeers.add(from); reply({ t: 'control-result', ok: true }); return; }
                    ui.notify(isInvite ? 'Multiplayer invitation' : 'Join request',
                        who + (isInvite ? ' invited you to play.' : ' wants to join your session.'),
                        () => {
                            if (reqId != null && pendingCtrlIn.get(from) !== reqId) return;
                            pendingCtrlIn.delete(from);
                            approvedPeers.add(from);
                            reply({ t: 'control-result', ok: true });
                            if (isInvite) {
                                kickedPeers.delete(from);
                                S.sessionHostId = from; S.hostId = from; S.isHost = false; S.firstRole = undefined;
                                ui.status('joining ' + who + '...'); connectTo(from);
                            }
                        },
                        () => {
                            if (reqId != null && pendingCtrlIn.get(from) !== reqId) return;
                            pendingCtrlIn.delete(from);
                            reply({ t: 'control-result', ok: false, reason: 'The request was declined.' });
                        }
                    );
                }
            });
            c.on('error', () => {});
        }
        function onUnavailable(e, from) {
            const message = String((e && e.message) || '');
            const mt = /peer\s+(\S+)/i.exec(message); const id = mt && mt[1];
            if (id === LOBBY_ID || message.includes(LOBBY_ID)) { lobbyMissing(); return; }
            if (!id) return;
            const sp = S.peers.get(id); if (sp && !(sp.ev && sp.ev.open)) S.peers.delete(id);
            if (pendingJoin.has(id)) { const alt = pendingJoin.get(id); pendingJoin.delete(id); connectTo(alt); return; }
            if (approvedPeers.has(id)) scheduleReconnect(id);
        }

        // ------------------------------------------------------------------ online directory (PeerJS lobby + WS + BroadcastChannel)
        const dir = new Map();
        let hub = null, hubConn = null, hubTimer = null, hubStarting = false, lastReg = '', lastRegAt = 0, lastDirAt = 0, lastLobbyTry = 0;
        const myInfo = () => ({ id: S.id, name: S.name, g: S.inGame ? 1 : 0, lc: LC(), n: openPeers().length });
        function connectLobby() {
            if (!peer || !peer.open || !S.id || hub) return;
            if (hubConn && hubConn.open) return;
            const gen = peerGen; lastLobbyTry = now();
            let c;
            try { c = peer.connect(LOBBY_ID, { label: 'lobby', reliable: true }); } catch (e) { scheduleLobby(); return; }
            hubConn = c;
            c.on('open', () => { lastReg = ''; sendReg(); });
            c.on('data', d => { if (d && d.t === 'dir' && Array.isArray(d.l)) setDir(d.l, pjsDir); });
            c.on('close', () => { if (hubConn === c) { hubConn = null; if (gen === peerGen && !S.tearing) scheduleLobby(); } });
            c.on('error', e => {
                if (hubConn === c) hubConn = null;
                if (gen === peerGen && !S.tearing && e && e.type === 'peer-unavailable') lobbyMissing();
                else if (gen === peerGen && !S.tearing) scheduleLobby(1200);
            });
        }
        function scheduleLobby(ms) {
            clearTimeout(hubTimer);
            hubTimer = setTimeout(() => { if (S.id && peer && peer.open && !hub && !(hubConn && hubConn.open)) connectLobby(); }, ms != null ? ms : 1200 + rnd() % 1800);
        }
        function sendReg() {
            sendWsReg(false);
            const info = myInfo(), key = [info.name, info.g, info.lc, info.n].join('|'), t = now();
            if (hub) { hub.set(info); return; }
            if (!hubConn || !hubConn.open) return;
            if (key === lastReg && t - lastRegAt < 5000) return;
            lastReg = key; lastRegAt = t;
            try { hubConn.send({ t: 'reg', name: info.name, g: info.g, lc: info.lc, n: info.n }); } catch (e) { }
        }
        function lobbyMissing() {
            hubConn = null;
            if (hub || hubStarting || !S.id || !peer || !peer.open || typeof Peer === 'undefined') return;
            const gen = peerGen;
            let hp;
            hubStarting = true;
            try { hp = new Peer(LOBBY_ID, peerOpts(0, primarySrv())); } catch (e) { hubStarting = false; scheduleLobby(); return; }
            const users = new Map(), conns = new Map(); let dirty = false, timer = null, up = false, beat = 0;
            const api = {
                peer: hp,
                set(info) {
                    if (!info.id) return;
                    const o = users.get(info.id), k = o ? [o.name, o.g, o.lc, o.n].join('|') : '';
                    users.set(info.id, { ...info, t: now() });
                    if (k !== [info.name, info.g, info.lc, info.n].join('|')) dirty = true;
                },
                push() {
                    const l = [...users.values()].map(u => [u.id, u.name, u.g, u.lc, u.n]);
                    for (const c of conns.values()) { try { if (c.open) c.send({ t: 'dir', l }); } catch (e) { } }
                    setDir(l, pjsDir);
                },
                stop() { clearInterval(timer); try { hp.destroy(); } catch (e) { } if (hub === api) hub = null; }
            };
            hp.on('open', () => {
                if (gen !== peerGen) { try { hp.destroy(); } catch (e) { } return; }
                up = true; hubStarting = false; hub = api; clearTimeout(hubTimer);
                api.set(myInfo()); api.push();
                timer = setInterval(() => {
                    const t = now();
                    for (const [id, u] of users) if (id !== S.id && t - u.t > 7000) { users.delete(id); dirty = true; }
                    api.set(myInfo());
                    if (dirty || ++beat % 3 === 0) { dirty = false; api.push(); }
                }, 2000);
            });
            hp.on('connection', c => {
                conns.set(c.peer, c);
                c.on('data', d => {
                    if (!d || typeof d !== 'object') return;
                    if (d.t === 'bye') {
                        conns.delete(c.peer);
                        if (users.delete(c.peer)) { dirty = false; api.push(); }
                        return;
                    }
                    if (d.t !== 'reg') return;
                    api.set({ id: c.peer, name: cleanName(d.name) || 'player', g: d.g ? 1 : 0, lc: d.lc | 0, n: d.n | 0 });
                    if (dirty) { dirty = false; api.push(); }
                });
                c.on('close', () => { conns.delete(c.peer); if (users.delete(c.peer)) { dirty = false; api.push(); } });
                c.on('error', () => { });
                c.on('open', () => { try { c.send({ t: 'dir', l: [...users.values()].map(u => [u.id, u.name, u.g, u.lc, u.n]) }); } catch (e) { } });
            });
            hp.on('error', () => {
                if (!up) { hubStarting = false; try { hp.destroy(); } catch (er) { } if (gen === peerGen) scheduleLobby(500 + rnd() % 700); }
            });
            hp.on('disconnected', () => { try { if (!hp.destroyed) hp.reconnect(); } catch (e) { } });
            hp.on('close', () => { clearInterval(timer); hubStarting = false; if (hub === api) { hub = null; if (gen === peerGen && !S.tearing) scheduleLobby(); } });
        }
        function closeLobby() {
            clearTimeout(hubTimer);
            if (hub) { const h = hub; hub = null; h.stop(); }
            try { if (hubConn) hubConn.close(); } catch (e) { }
            hubConn = null; dir.clear();
        }
        setInterval(guard('lobbyBeat', () => {
            if (!S.id || S.tearing) return;
            sendReg();
            mergedDir();
            if (peer && peer.open && !hub) {
                if (hubConn && hubConn.open) { if (now() - lastDirAt > 13000) { try { hubConn.close(); } catch (e) { } hubConn = null; scheduleLobby(150); } }
                else if (now() - lastLobbyTry > 5000) connectLobby();
            }
        }), 1500);

        function newPeer(id) {
            const p = {
                id, name: 'player', ev: null, st: null, buf: [], lc: -1, pvp: false, alive: false, bl: null, blAt: 0,
                hello: false, cur: null, hue: 0, paused: false, pausedAt: 0, seenAt: now(), fy: undefined, fv: 0,
                clock: CORE.createClockSync(),
                loadout: { gun: null, field: null, guns: [], skin: null, flags: {}, mods: {} },
                gunName: null, fieldName: null, aim: { x: 0, y: 0 }, acts: [], modState: {}, portalEnds: null,
            };
            let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360; p.hue = h;
            S.peers.set(id, p); return p;
        }
        const peerPaused = p => !!(p.paused || now() - p.seenAt > CFG.staleMs);
        const peerHostPaused = p => (p.paused && now() - p.pausedAt > CFG.hostPauseMs) || now() - p.seenAt > CFG.staleMs;
        const meHostPaused = () => S.paused && now() - S.pausedAt > CFG.hostPauseMs;
        function connectTo(id, via) {
            id = String(id || '').trim();
            if (!validId(id) || !S.id || id === S.id || id === LOBBY_ID || S.tearing || isKickedPeer(id)) return;
            const p = S.peers.get(id);
            if (p && p.ev) return;
            lastAttempt.set(id, v => connectTo(id, v));
            try {
                attach(dialTransport(id, 'ev', via), true);
                attach(dialTransport(id, 'st', via), true);
            } catch (e) {
                ui.status('connect failed');
                if (approvedPeers.has(id)) scheduleReconnect(id);
            }
        }
        function attach(c, outgoing) {
            if (!c) return;
            const pid = c.peer; const slot = c.label === 'st' ? 'st' : 'ev';
            const initiator = outgoing ? S.id : pid; c._init = initiator;
            if (!S.peers.has(pid) && S.peers.size + 1 >= Math.min(CFG.maxPeers, S.room.max)) { try { c.close(); } catch (e) { } return; }
            const p = S.peers.get(pid) || newPeer(pid);
            if (c.provider) viaFor.set(pid, c.provider);
            const cur = p[slot];
            const curDead = cur && cur._was && !cur.open;
            if (cur && cur !== c && !curDead) {
                if (cur._init <= initiator) { try { c.close(); } catch (e) { } return; }
                try { cur.close(); } catch (e) { }
            }
            p[slot] = c;
            if (outgoing && !c.open) setTimeout(() => {
                if (c.open || S.tearing || p[slot] !== c) return;
                try { c.close(); } catch (e) { }
                if (p[slot] === c) p[slot] = null;
                if (slot === 'ev') { dropPeer(p); if (approvedPeers.has(pid)) scheduleReconnect(pid); }
            }, 20000);
            c.on('open', () => { c._was = true; });
            c.on('data', d => { if (S.peers.get(pid) !== p || !c.open) return; onDataSafe(p, d); });
            c.on('close', () => { if (S.tearing) return; if (p[slot] === c) { p[slot] = null; if (slot === 'ev') dropPeer(p); } });
            c.on('error', () => {
                if (S.tearing || p[slot] !== c) return;
                p[slot] = null;
                if (slot === 'ev') dropPeer(p);
            });
            const opened = () => {
                if (slot === 'ev') {
                    p.openAt = now();
                    const timer = reconnectTimers.get(pid); if (timer) clearTimeout(timer);
                    reconnectTimers.delete(pid); reconnectAttempts.delete(pid);
                    sendHello(p);
                    sendLoadout(true, p.id);
                    broadcastModStates(p.id);
                    updateTransportBadge();
                }
                ui.refresh();
            };
            if (c.open) opened(); else c.on('open', opened);
        }
        function dropPeer(p) {
            removeGhost(p.id);
            for (const bd of bodyMap.values()) {
                if (bd && bd._mpRemoteHeld === p.id && bd !== m.holdingTarget) {
                    if (bd._mpOrigCF) {
                        bd.collisionFilter.category = bd._mpOrigCF.category;
                        bd.collisionFilter.mask = bd._mpOrigCF.mask;
                        delete bd._mpOrigCF;
                    }
                    bd._mpRemoteHeld = null;
                    bd._hbuf = null;
                }
            }
            try { if (p.st) p.st.close(); } catch (e) { }
            S.peers.delete(p.id);
            if (S.isHost && !S.solo) {
                for (const bd of bodyMap.values()) if (bd && bd._owner === p.id) {
                    bd._owner = S.id;
                    if (bd._nid) opsQ.push(['c', bd._nid]);
                }
            }
            say(p.name + ' left');
            if (!hasPeers()) {
                S.hostModCfg = null;
                S.hostModSig = null;
                restoreModsSafe();
            }
            refreshRole(); updateTransportBadge(); ui.refresh();
            if (approvedPeers.has(p.id)) scheduleReconnect(p.id);
        }
        function kickPeer(id, reason = 'kicked by host') {
            if (!validId(id)) return;
            kickedPeers.set(id, now() + 15000);
            approvedPeers.delete(id);
            const p = S.peers.get(id);
            if (p) {
                try { if (p.ev && p.ev.open) p.ev.send({ t: 'kick', reason }); } catch (e) { }
            }
            try { sendRelayRaw(id, 'ev', { t: 'kick', reason }); } catch (e) { }
            if (p) {
                setTimeout(() => {
                    try { if (p.ev) p.ev.close(); } catch (e) { }
                    try { if (p.st) p.st.close(); } catch (e) { }
                }, 60);
                dropPeer(p);
            }
            if (reason === 'disconnected') {
                bcDir.delete(id);
                mergedDir();
            }
            for (const slot of ['ev', 'st', 'mp-control', 'dm']) {
                const vc = vConns.get(id + '|' + slot);
                if (vc) { try { vc.close(true); } catch (e) { } vConns.delete(id + '|' + slot); }
            }
            const r = rtcMesh.get(id);
            if (r) { try { r.pc && r.pc.close(); } catch (e) { } rtcMesh.delete(id); }
            ui.refresh();
        }
        function leaveParty(opts = {}) {
            try {
                for (const t of reconnectTimers.values()) clearTimeout(t);
                reconnectTimers.clear();
                reconnectAttempts.clear();
                approvedPeers.clear();
                const allIds = [...S.peers.keys()];
                for (const pid of allIds) {
                    const p = S.peers.get(pid);
                    if (p) {
                        try { if (p.ev && p.ev.open) p.ev.send({ t: 'bye' }); } catch (e) { }
                        try { sendRelayRaw(pid, 'ev', { t: 'bye' }); } catch (e) { }
                    }
                }
                for (const pid of allIds) {
                    const p = S.peers.get(pid);
                    if (p) {
                        setTimeout(() => {
                            try { if (p.ev) p.ev.close(); } catch (e) { }
                            try { if (p.st) p.st.close(); } catch (e) { }
                        }, 40);
                        dropPeer(p);
                    }
                    for (const slot of ['ev', 'st', 'mp-control', 'dm']) {
                        const vc = vConns.get(pid + '|' + slot);
                        if (vc) { try { vc.close(true); } catch (e) { } vConns.delete(pid + '|' + slot); }
                    }
                    const r = rtcMesh.get(pid);
                    if (r) { try { r.pc && r.pc.close(); } catch (e) { } rtcMesh.delete(pid); }
                }
                S.peers.clear();
                S.hostId = null;
                S.sessionHostId = null;
                S.isHost = false;
                S.solo = false;
                S.hostLv = null;
                S.hostModCfg = null;
                S.hostModSig = null;
                restoreModsSafe();
                refreshRole();
                updateTransportBadge();
                if (opts.toTitle !== false) {
                    if (S.inGame || (typeof simulation !== 'undefined' && !simulation.onTitlePage)) {
                        exitToTitle();
                    } else if (typeof simulation !== 'undefined' && typeof simulation.splashReturn === 'function') {
                        try { const det = document.getElementById('multiplayer-details'); if (det) det.open = false; } catch (e) { }
                        simulation.splashReturn();
                    }
                }
                ui.refresh();
                say('Left the party');
                return true;
            } catch (e) {
                console.warn('[MP] leaveParty failed', e);
                return false;
            }
        }
        function captureModsSafe() {
            try { return (window.NMM && typeof window.NMM.captureConfig === 'function') ? window.NMM.captureConfig() : null; }
            catch (e) { return null; }
        }
        function modCfgSig(cfg) {
            try {
                return JSON.stringify({
                    m: Array.isArray(cfg && cfg.mods) ? cfg.mods : [],
                    t: cfg && cfg.techFlags ? cfg.techFlags : null,
                    c: cfg && cfg.cfgs ? cfg.cfgs : null,
                    d: cfg && cfg.packsDisabled ? cfg.packsDisabled : null,
                });
            } catch (e) { return null; }
        }
        function applyHostModsSafe(cfg) {
            try {
                if (!cfg || !window.NMM || typeof window.NMM.applyHostConfig !== 'function') return;
                const sig = modCfgSig(cfg);
                if (sig && S.hostModSig === sig) return;
                S.hostModSig = sig;
                window.NMM.applyHostConfig(cfg);
                if (S.inGame && !S.isHost) {
                    try { if (typeof m !== 'undefined' && typeof m.setMaxHealth === 'function') m.setMaxHealth(); } catch (e) { }
                    try { if (typeof b !== 'undefined' && typeof b.setFireMethod === 'function') b.setFireMethod(); } catch (e) { }
                }
            }
            catch (e) { console.warn('[MP] applyHostModsSafe', e); }
        }
        function restoreModsSafe() {
            try {
                S.hostModSig = null;
                if (window.NMM && typeof window.NMM.restorePersonalConfig === 'function') window.NMM.restorePersonalConfig();
            }
            catch (e) { }
        }
        function sendModConfig(to) {
            if (!hasPeers() || !(S.isHost || S.id === (S.sessionHostId || S.hostId))) return;
            const cfg = captureModsSafe();
            if (cfg) sendEv({ t: 'mcfg', cfg }, to);
        }
        function sendEv(msg, to) {
            for (const p of S.peers.values()) {
                if (to && p.id !== to) continue;
                if (p.ev && p.ev.open) { try { p.ev.send(msg); } catch (e) { } }
            }
        }
        function sendSt(msg) {
            for (const p of S.peers.values()) {
                const c = (!p.forceEv && p.st && p.st.open) ? p.st : ((p.ev && p.ev.open) ? p.ev : null);
                if (c) { try { c.send(msg); } catch (e) { } }
            }
        }
        const hasPeers = () => { for (const p of S.peers.values()) if (p.ev && p.ev.open) return true; return false; };

        function sendHello(p) {
            refreshRole();
            const payload = {
                t: 'hello', name: S.name, hostId: (S.sessionHostId || S.hostId || S.id),
                seed: S.inGame ? (S.runSeed != null ? S.runSeed : getSeed()) : getSeed(),
                inGame: S.inGame && !S.solo, lc: LC(), pvp: S.pvp, dead: S.dead, ep: S.epoch,
                peers: [...S.peers.keys()], exp: S.expWait ? 'ready' : (S.expSel ? 'sel' : null),
                mode: S.room.mode || 'coop', scale: S.room.scaleWithPlayers ? 1 : 0,
                teams: S.room.teams || {},
                ...(S.inGame && !S.solo ? lvInfo() : {})
            };
            if (S.isHost || S.id === (S.sessionHostId || S.hostId) || (S.inGame && !S.solo)) {
                payload.settings = S.room.settings;
                payload.bans = S.room.bans;
                const mcfg = captureModsSafe();
                if (mcfg) payload.mcfg = mcfg;
            }
            sendEv(payload, p.id);
        }

        // ------------------------------------------------------------------ roles
        // The player you joined is the preferred host (sessionHostId). While in a run, if the preferred host is paused
        // (pause menu, upgrade screen, hidden tab, frozen page) for longer than CFG.hostPauseMs, the host role moves to the
        // lowest-id active player, so a single paused player can't freeze mobs / doors / buttons for everybody.
        // Every client computes this from the same information, so they agree on who the host is.
        function computeHost() {
            if (!S.id) return S.sessionHostId || S.hostId;
            if (S.solo) return S.id;                                                  // training: private run, we are our own host
            const open = openPeers();
            const all = [S.id, ...open.map(p => p.id)].sort();
            let pref = S.sessionHostId || S.hostId || S.id;
            if (!all.includes(pref)) pref = all[0];                                   // preferred host left / not connected yet
            if (!S.inGame) return pref;
            const active = [];
            if (!meHostPaused()) active.push(S.id);
            for (const p of open) if (!peerHostPaused(p)) active.push(p.id);
            if (!active.length) return pref;                                          // everybody paused: nothing to move
            if (active.includes(pref)) return pref;
            active.sort();
            return active[0];
        }
        const isHostPeer = p => p.id === computeHost();                              // accept host messages from the CURRENT host
        function refreshRole() {
            if (!S.id) { ui.refresh(); return; }
            const was = S.isHost, previousHost = S.hostId;
            S.hostId = computeHost(); S.isHost = (S.hostId === S.id);
            if (S.isHost && !was) {
                for (const mo of mob) unpuppetize(mo);
                // The former host may be paused or disconnected; take over its objects
                // so their physics keeps advancing under the newly active host.
                for (const bd of bodyMap.values()) if (bd && bd._owner && bd._owner !== S.id &&
                    (bd._owner === previousHost || !S.peers.has(bd._owner))) {
                    bd._owner = S.id;
                    if (bd._nid) opsQ.push(['c', bd._nid]);
                }
                S.aliveIds = null;
                S.buttonSent.clear(); S.trgSent.clear();                             // re-publish every button state as the new host
                if (S.inGame && !S.loading && !S.solo) {
                    scanWorld();
                    sendMobRoster();
                    sendMapSnapshot();
                    sendBodySnapshot();
                    sendButtonSnapshot();
                }
            } else if (!S.isHost && (was || S.firstRole === undefined)) {
                for (const mo of mob) puppetize(mo);
                if (S.inGame && S.firstRole === undefined) sendEv({ t: 'mreq', lc: LC() }, S.hostId);   // only the first time; later swaps keep the mobs we already have
                if (S.hostModCfg) applyHostModsSafe(S.hostModCfg);
            }
            S.firstRole = true;
            try { if (window.NMM && typeof window.NMM.render === 'function') window.NMM.render(); } catch (e) { }
            ui.refresh();
        }

        // ------------------------------------------------------------------ message handlers
        const H = {};
        // Every packet is untrusted: wrong shapes, oversized arrays/strings and floods are dropped before any handler sees them.
        const MAXARR = 4500, MAXSTR = 36000;
        function packetOk(d) {
            if (typeof d.t !== 'string' || d.t.length > 12 || !Object.prototype.hasOwnProperty.call(H, d.t)) return false;
            let n = 0;
            for (const k in d) {
                const v = d[k]; n++;
                if (n > 40) return false;
                if (typeof v === 'string') { if (v.length > MAXSTR) return false; }
                else if (Array.isArray(v)) { if (v.length > MAXARR) return false; }
                else if (typeof v === 'function') return false;
            }
            return true;
        }
        function onData(p, d) {
            if (!d || typeof d !== 'object' || Array.isArray(d)) return;
            const t = now();
            if (!p._rl || t - p._rl.t0 > 1000) p._rl = { t0: t, n: 0, bad: p._rl ? p._rl.bad : 0 };
            if (++p._rl.n > CFG.maxMsgPerSec) { if (p._rl.n === CFG.maxMsgPerSec + 1 && (errCount.flood = (errCount.flood | 0) + 1) <= 3) console.warn('[MP] flood from', p.name, '- dropping packets'); return; }
            if (!packetOk(d)) { if ((p._rl.bad = (p._rl.bad | 0) + 1) > 200) { try { p.ev && p.ev.close(); } catch (e) { } } return; }
            S.netCtx = (S.netCtx | 0) + 1; try { H[d.t](p, d); } finally { S.netCtx--; }
        }
        const onDataSafe = guard('net.data', onData);

        // Everybody who joins one player ends up connected to everybody else: the host tells each member who else is in the session, and they dial each other.
        function sendMesh(only) {
            if (!S.isHost || !hasPeers()) return;
            const all = openPeers().filter(x => x.hello);
            for (const r of all) { if (only && r.id !== only) continue; const ids = all.filter(x => x.id !== r.id).map(x => x.id).slice(0, 11); if (ids.length) sendEv({ t: 'mesh', ids }, r.id); }
        }
        H.mesh = (p, d) => {
            if (S.isHost || !isHostPeer(p) || !Array.isArray(d.ids)) return;
            for (const id of d.ids.slice(0, 11)) {
                if (!validId(id) || id === S.id || id === p.id || id === LOBBY_ID) continue;
                approvedPeers.add(id);                                        // the host vouches for them
                const q0 = S.peers.get(id); if (q0 && q0.ev) continue;
                if (S.id < id) connectTo(id);
                else setTimeout(() => { const q1 = S.peers.get(id); if (!(q1 && q1.ev) && approvedPeers.has(id) && S.id && !S.tearing) connectTo(id); }, 5000);   // the lower id dials; if it never does, dial anyway
            }
        };
        let mcfgWaitResolve = null;
        function resolveMcfgWait() {
            if (mcfgWaitResolve) { const r = mcfgWaitResolve; mcfgWaitResolve = null; r(); }
        }
        function waitForHostMods(hostPeerId, timeoutMs) {
            if (S.hostModCfg) return Promise.resolve();
            return new Promise(resolve => {
                let done = false;
                const finish = () => { if (!done) { done = true; clearTimeout(tm); if (mcfgWaitResolve === finish) mcfgWaitResolve = null; resolve(); } };
                mcfgWaitResolve = finish;
                const tm = setTimeout(finish, timeoutMs || 500);
                sendEv({ t: 'mcfgReq' }, hostPeerId);
            });
        }
        H.mcfgReq = (p, d) => {
            if (!S.peers.has(p.id) || !(S.isHost || S.id === (S.sessionHostId || S.hostId))) return;
            sendModConfig(p.id);
        };
        H.mcfg = (p, d) => {
            if (!S.peers.has(p.id) || S.isHost || !d.cfg || typeof d.cfg !== 'object') return;
            if (!isHostPeer(p) && p.id !== (S.sessionHostId || S.hostId)) return;
            S.hostModCfg = d.cfg;
            applyHostModsSafe(d.cfg);
            resolveMcfgWait();
        };
        H.hello = (p, d) => {
            p.name = String(d.name || 'player').slice(0, 20); p.hello = true; p.pvp = d.pvp === true; p.seenAt = now(); p.dead = d.dead === true;
            p.exp = (d.exp === 'sel' || d.exp === 'ready') ? d.exp : null;
            if (typeof d.ep === 'string' && d.ep !== p.ep) { p.ep = d.ep; p.lastSeq = -1; p.offMin = null; p.buf = []; }
            if (!S.inGame && d.hostId && (p.id === S.sessionHostId || !S.sessionHostId)) { S.sessionHostId = String(d.hostId); S.hostId = S.sessionHostId; }
            refreshRole();
            if (S.isHost) {
                setTimeout(() => sendRoom(p.id), 300);
                setTimeout(() => sendModConfig(p.id), 150);
                setTimeout(() => sendMesh(), 600);
                setTimeout(() => sendDifficulty(p.id), 1500);
                if (S.expSel || S.expWait) setTimeout(() => sendExpCfg(p.id), 120);
            }
            if (S.loreOwn) setTimeout(() => sendEv({ t: 'lore', n: S.loreOwn }, p.id), 600);
            if (typeof sendLoadout === 'function') setTimeout(() => sendLoadout(true, p.id), 250);
            if (!S.isHost && d.mcfg && typeof d.mcfg === 'object' && (isHostPeer(p) || p.id === (S.sessionHostId || S.hostId) || d.hostId === p.id)) {
                S.hostModCfg = d.mcfg;
                applyHostModsSafe(d.mcfg);
                resolveMcfgWait();
            }
            // Peer connections are now permission-based; never auto-connect from a peer roster.
            if (d.inGame && !S.inGame && !S.loading && !S.starting) {          // they are already in a run (or experiment setup): apply host mods first, then join & catch up
                if (d.seed == null) return;
                S.runSeed = String(d.seed);
                S.catchTarget = Math.max(0, d.lc | 0);
                if (typeof d.mode === 'string') S.room.mode = d.mode;
                S.room.scaleWithPlayers = d.scale === 1;
                if (d.teams && typeof d.teams === 'object') { S.room.teams = d.teams; if (S.id && d.teams[S.id]) S.team = d.teams[S.id]; }
                if (d.settings || d.bans) applyRoomSettingsAndBans(d.settings, d.bans);
                if (CORE.getModeConfig(S.room.mode).pvp) S.pvp = true;
                installLocalLevels(d.ld);
                const startLateJoin = () => {
                    if (S.inGame || S.loading || S.starting) return;
                    if (S.hostModCfg) applyHostModsSafe(S.hostModCfg);
                    beginRun(S.runSeed, d.lv, d.fl, d.df, !!d.exp, d.tr === 1);
                };
                if (!S.isHost && !S.hostModCfg) waitForHostMods(d.hostId || p.id, 550).then(startLateJoin);
                else startLateJoin();
            } else if (!S.inGame && !d.inGame && p.id === (S.sessionHostId || S.hostId) && d.seed != null) {
                setSeed(String(d.seed));                                        // the joined session host supplies the lobby seed
            } else if (d.inGame && S.inGame && S.together && !S.expSel && (d.lc | 0) !== LC()) {
                if ((d.lc | 0) > LC()) syncToLevel(d.lc | 0);
            }
            if (S.isHost && S.inGame && !S.solo && d.inGame && !S.expSel) {
                if ((d.lc | 0) !== LC()) {
                    sendEv({ t: 'resync', seed: S.runSeed, lc: LC(), mcfg: captureModsSafe(), ...lvInfo() }, p.id);
                } else {
                    scanWorld();
                    sendMobRoster(p.id);
                    sendMapSnapshot(p.id);
                    sendBodySnapshot(p.id);
                    sendButtonSnapshot(p.id);
                    sendWorldSnapshot(p.id);
                }
            } else if (!S.isHost && S.inGame && d.inGame && !S.expSel && (d.lc | 0) === LC()) {
                // A reconnected guest may still be on the right level but have missed
                // mob/object mutations while offline; request a fresh authoritative snapshot.
                sendEv({ t: 'mreq', lc: LC() }, S.hostId || p.id);
            }
            say(p.name + ' joined');
            ui.refresh();
            if (S.expSel || S.expWait) renderExpHeader();
        };
        H.peers = () => {}; // legacy roster packets cannot bypass join approval
        H.kick = (p, d) => {
            if (!(isHostPeer(p) || p.id === (S.sessionHostId || S.hostId))) return;
            approvedPeers.delete(p.id);
            kickedPeers.set(p.id, now() + 15000);
            const msg = 'Removed from session: ' + cleanName((d && d.reason) || 'kicked by host');
            say(msg);
            if (S.inGame) exitToTitle();
            try { ui.banner(msg); setTimeout(() => ui.banner(null), 5000); } catch (e) { }
            try { if (p.ev) p.ev.close(); } catch (e) { }
            dropPeer(p);
        };
        H.bye = (p) => {
            if (!S.peers.has(p.id)) return;
            approvedPeers.delete(p.id);
            const t = reconnectTimers.get(p.id);
            if (t) clearTimeout(t);
            reconnectTimers.delete(p.id);
            reconnectAttempts.delete(p.id);
            try { if (p.ev) p.ev.close(); } catch (e) { }
            dropPeer(p);
        };
        H.dead = (p, d) => { if (S.peers.has(p.id)) { p.dead = true; p.alive = false; } };
        H.revived = (p, d) => { if (S.peers.has(p.id)) { p.dead = false; p.alive = true; } };
        H.rev = (p, d) => {              // the host revives eliminated players when a level begins
            if (!isHostPeer(p) || S.solo || !Number.isFinite(Number(d.lc)) || !Array.isArray(d.ids)) return;
            if (!d.ids.includes(S.id)) return;
            S.revAuth = Math.max(S.revAuth, d.lc | 0);
            tryRevive();
        };
        H.seed = (p, d) => { if (isHostPeer(p) && !S.inGame && d.seed != null) setSeed(String(d.seed)); };
        // Only the deterministic lobby leader may start a shared run.
        H.startReq = (p, d) => {
            return;   // only the host starts a run
            if (!S.isHost || S.inGame || S.loading || S.starting) return;
            if (d && d.exp && typeof build !== 'undefined' && typeof build.reset === 'function') { try { openBuildMenu(); } catch (e) { simulation.startGame(); } return; }   // experimental mode: everyone opens their own build menu
            simulation.startGame();
        };
        H.start = (p, d) => {
            S.matchLoaded = false;
            if (!isHostPeer(p) || S.inGame || S.loading || S.starting || d.seed == null) return;
            if (typeof d.mode === 'string') S.room.mode = d.mode;
            S.room.scaleWithPlayers = d.scale === 1;
            if (d.teams && typeof d.teams === 'object') { S.room.teams = d.teams; if (S.id && d.teams[S.id]) S.team = d.teams[S.id]; }
            if (d.settings || d.bans) applyRoomSettingsAndBans(d.settings, d.bans);
            if (CORE.getModeConfig(S.room.mode).pvp) S.pvp = true;
            if (MPM()) MPM().resetMatchState();
            if (d.mcfg && typeof d.mcfg === 'object') { S.hostModCfg = d.mcfg; applyHostModsSafe(d.mcfg); }
            S.runSeed = String(d.seed); installLocalLevels(d.ld);
            beginRun(S.runSeed, d.lv, d.fl, d.df, !!d.exp, d.tr === 1);
        };
        H.lvl = (p, d) => {
            if (!S.together || !S.inGame || S.solo || !Number.isFinite(Number(d.lc))) return;
            const target = Math.max(0, d.lc | 0);
            // v11: the host's level list is the truth (its list can have grown: "null" is pushed after the final boss, and only the players who ran that code have it)
            if (isHostPeer(p) && Array.isArray(d.lv)) { S.hostLv = d.lv.map(String).slice(0, 64); S.hostOl = Number.isInteger(d.ol) ? d.ol : null; S.hostLvLc = target; }
            if (LC() < target) syncToLevel(target);
        };
        function adoptHostLevels() {
            try {
                const hv = S.hostLv; if (!hv || !Array.isArray(level.levels) || simulation.isTraining) return;
                if (hv.length !== level.levels.length || hv.some((v, i) => v !== level.levels[i])) { level.levels.length = 0; level.levels.push(...hv); }
            } catch (e) { }
        }
        H.lvlReq = (p, d) => {
            if (!S.isHost || S.solo || !S.together || !S.inGame || !S.peers.has(p.id) || !p.hello || p.dead) return;
            if ((d.lc | 0) !== LC() || S.loading || simulation.clearNow || S.starting) return;   // stale request: that level change already happened
            p.ex = true; exitToast();
            if (livingOthers().some(o => !o.ex) || (!S.dead && !S.exitDone)) { exitEval(); return; }   // not everybody is in the exit yet
            S.hostAction = true;
            try { level.nextLevel(); } catch (e) { console.warn('[MP] level change for a guest failed', e); } finally { S.hostAction = false; }
        };
        H.resyncReq = (p, d) => {
            if (!S.isHost || S.solo || !S.inGame || S.loading || !S.peers.has(p.id) || !p.hello) return;
            if (now() - (p.resyncAt || 0) < 15000) return;
            p.resyncAt = now();
            sendEv({ t: 'resync', seed: S.runSeed, lc: LC(), mcfg: captureModsSafe(), ...lvInfo() }, p.id);
        };
        H.fx = (p, d) => {
            if (!S.peers.has(p.id) || S.solo || S.paused || S.loading || (d.lc | 0) !== LC() || !Array.isArray(d.l)) return;
            if (Number.isInteger(d.q)) { if (d.q <= (p.fxQ | 0)) return; p.fxQ = d.q; }
            for (const e of d.l.slice(0, 56)) {
                if (!Array.isArray(e)) continue;
                if (e[0] === 'fx') {
                    const kind = String(e[1] || '');
                    if (!CORE.FX_KINDS || !CORE.FX_KINDS.has(kind)) continue;
                    const x = Number(e[2]), y = Number(e[3]), r = Number(e[4]), ang = Number(e[5]) || 0, col = e[6];
                    if (![x, y, r].every(Number.isFinite) || r <= 0 || r > 3000 || Math.abs(x) > 1e7 || Math.abs(y) > 1e7) continue;
                    if (!CORE.isValidFxColor(col)) continue;
                    const maxT = Number.isFinite(Number(e[7])) ? Math.max(2, Math.min(90, Math.round(Number(e[7])))) : 16;
                    const item = { kind, x, y, r, ang, col: col.trim(), t: maxT, maxT };
                    if (e.length >= 10 && Number.isFinite(Number(e[8])) && Number.isFinite(Number(e[9]))) {
                        item.x2 = Number(e[8]);
                        item.y2 = Number(e[9]);
                    }
                    if (nativeFx.length >= 140) nativeFx.shift();
                    nativeFx.push(item);
                    continue;
                }
                const x = Number(e[0]), y = Number(e[1]), r = Number(e[2]), col = e[3];
                if (![x, y, r].every(Number.isFinite) || r <= 0 || r > 3000 || Math.abs(x) > 1e7 || Math.abs(y) > 1e7) continue;
                if (!CORE.isValidFxColor(col)) continue;
                const tVal = Number.isFinite(Number(e[4])) ? Math.max(1, Math.min(40, Math.round(Number(e[4])))) : simulation.drawTime;
                try { simulation.drawList.push({ x, y, radius: r, color: col.trim(), time: tVal, _mp: true }); } catch (er) { }   // visual only: damage is decided by the owner
            }
        };
        H.chat = (p, d) => { const t = String(d.x || '').slice(0, 200); p.bubble = { t, at: now() }; chatShow(p.name, t); };

        // Shared "undefined" counter: lore.techCount is per player, so with 4 players the ending needed ONE player to find them all. Everyone's finds are pooled now.
        S.loreOwn = 0; S.loreSeen = 0; S.loreOth = new Map();
        H.lore = (p, d) => {
            if (typeof lore === 'undefined') return;
            if ((lore.techCount | 0) > S.loreSeen) { S.loreOwn += lore.techCount - S.loreSeen; S.loreSeen = lore.techCount; sendEv({ t: 'lore', n: S.loreOwn }); }   // a local find not yet counted
            const n = Math.max(0, Math.min(99, d.n | 0)), old = S.loreOth.get(p.id) || 0;
            S.loreOth.set(p.id, n);
            if (n > old) { lore.techCount += n - old; S.loreSeen = lore.techCount; }
        };
        Matter.Events.on(engine, 'afterUpdate', guard('loreSync', () => {
            if (typeof lore === 'undefined' || !hasPeers() || (simulation.cycle & 7)) return;
            const c = lore.techCount | 0;
            if (c > S.loreSeen) { S.loreOwn += c - S.loreSeen; sendEv({ t: 'lore', n: S.loreOwn }); }
            else if (c === 0 && S.loreSeen > 0 && !(typeof tech !== 'undefined' && Array.isArray(tech.tech) && tech.tech.some(t => t && t.isLore && t.count > 0))) {
                S.loreOwn = 0; S.loreOth.clear(); sendEv({ t: 'lore', n: 0 });
            }   // a new run reset it
            S.loreSeen = c;
        }));
        H.pvp = (p, d) => {
            if (!S.peers.has(p.id) || !S.pvp || S.paused || !m.alive || (d.lc | 0) !== LC() || typeof m.takeDamage !== 'function' || !Number.isFinite(d.d)) return;
            if (S.room.mode === 'tdm' && S.team && p.team === S.team) return;
            if (Number.isInteger(d.q)) { if (d.q <= (p.pvpQ | 0)) return; p.pvpQ = d.q; }      // a repeated / reordered damage packet must never hurt twice
            if (S.dead || S.downed || !p.alive || p.dead) return;                                  // eliminated players deal no damage
            S.lastPvpHit = { id: p.id, name: p.name, w: (typeof d.w === 'string' && d.w) ? d.w : (p.gunName || 'weapon'), at: now() };
            const maxSingle = Math.max(0.25, (Number(m.maxHealth) || 1) * 0.45);
            m.takeDamage(Math.max(0, Math.min(d.d, maxSingle)));
        };
        H.mc = (p, d) => {
            if (!isHostPeer(p) || S.isHost || S.solo) return;
            // the host is on a different level than us at the same level count => our level pool / local levels / seed differ
            if (d.ol != null && !S.loading && (d.lc | 0) === LC() && String(level.onLevel) !== String(d.ol) && S.olWarned !== LC()) {
                S.olWarned = LC();
                say('your level differs from the host - asking the host to resync you');
                sendEv({ t: 'resyncReq' }, p.id);                                // the host restarts us on its exact level list
            }
            S.mc = d; checkMc();
        };
        H.resync = (p, d) => {            // host checkpoint/level mismatch: rebuild even if this client was already in a run
            if (!isHostPeer(p) || S.solo || d.seed == null || !Number.isFinite(Number(d.lc))) return;
            if (S.guestLoad || S.savePending && !S.isHost) return;                          // this player is loading its own save from the match file
            if (S.matchLoaded && S.inGame && LC() === (d.lc | 0)) return;                    // already on the right level with its own loadout: a rebuild would erase it
            if (d.mcfg && typeof d.mcfg === 'object') { S.hostModCfg = d.mcfg; applyHostModsSafe(d.mcfg); }
            installLocalLevels(d.ld); S.runSeed = String(d.seed); S.catchTarget = Math.max(0, d.lc | 0);
            if (S.inGame) {
                S.forceLv = Array.isArray(d.lv) ? d.lv.map(String).slice(0, 64) : null;
                S.forceFlip = typeof d.fl === 'boolean' ? d.fl : null;
                S.forceDf = cleanDiff(d.df);
                startLocalGame(S.runSeed, false, d.tr === 1);
            } else beginRun(S.runSeed, d.lv, d.fl, d.df, false, d.tr === 1);
        };
        H.mg = (p, d) => {                // map bodies destroyed by the host
            if (S.isHost || !isHostPeer(p) || (d.lc | 0) !== LC() || !S.mapIds || !Array.isArray(d.l)) return;
            for (const id of d.l.slice(0, 200)) {
                const bd = S.mapIds.get(id); if (!bd) continue;
                S.mapIds.delete(id);
                try { Composite.remove(engine.world, bd); } catch (e) { }
                const i = map.indexOf(bd); if (i !== -1) map.splice(i, 1);
            }
        };
        H.maps = (p, d) => {
            if (S.isHost || !isHostPeer(p) || (d.lc | 0) !== LC() || !Array.isArray(d.l)) return;
            applyMapMovers(d.l);
        };
        H.mreq = (p, d) => {
            if (!S.isHost || S.solo || !S.peers.has(p.id) || !p.hello) return;
            const mobsNow = realMobs().filter(mo => mo.alive && mo._nid != null);
            sendEv({ t: 'mfull', lc: LC(), l: buildSpawnEvents(mobsNow), ids: mobsNow.map(mo => mo._nid) }, p.id);
            sendMapSnapshot(p.id);
            sendBodySnapshot(p.id);
            sendButtonSnapshot(p.id);
            sendWorldSnapshot(p.id);
        };
        H.wfull = (p, d) => {
            if (S.isHost || !isHostPeer(p) || (d.lc | 0) !== LC()) return;
            applyWorldSnapshot(d);
        };
        H.wdelta = (p, d) => {
            if (S.isHost || !isHostPeer(p) || (d.lc | 0) !== LC()) return;
            applyWorldSnapshot(d);
        };
        H.puDel = (p, d) => {
            if (!S.peers.has(p.id) || S.solo || (d.lc | 0) !== LC() || !Array.isArray(d.l)) return;
            for (const id of d.l.slice(0, 64)) {
                if (typeof id !== 'string') continue;
                S.puGone.add(id);
                const pu = puMap.get(id);
                if (pu) {
                    puMap.delete(id);
                    try { Composite.remove(engine.world, pu); } catch (e) { }
                    const idx = powerUp.indexOf(pu);
                    if (idx !== -1) powerUp.splice(idx, 1);
                }
            }
        };
        H.tiles = (p, d) => {
            if (S.solo || !S.peers.has(p.id) || (d.lc | 0) !== LC() || !Array.isArray(d.l)) return;
            if (typeof destructibleTerrain === 'undefined') return;
            const fromHost = isHostPeer(p);
            const relay = [];
            for (const op of d.l.slice(0, 120)) {
                if (!Array.isArray(op) || typeof op[1] !== 'string') continue;
                if (op[0] === 'b') {
                    const rem = Number(op[2]) || destructibleTerrain.REGEN_MS;
                    const cx = Number(op[3]);
                    const cy = Number(op[4]);
                    const ok = destructibleTerrain.applyNetworkBreak(op[1], rem, cx, cy);
                    if (S.isHost && !fromHost && ok) {
                        relay.push(Number.isFinite(cx) && Number.isFinite(cy) ? ['b', op[1], rem, cx, cy] : ['b', op[1], rem]);
                    }
                } else if (op[0] === 'c') {
                    if (!fromHost && p.dead) continue;
                    const cx = Number(op[2]), cy = Number(op[3]), hx = Number(op[4]), hy = Number(op[5]);
                    const dmg = Number(op[6]) || 1, hpRatio = Number(op[7]) || 0.7, seed = (op[8] | 0) || 1;
                    const ok = typeof destructibleTerrain.applyNetworkCrack === 'function' && destructibleTerrain.applyNetworkCrack(op[1], cx, cy, hx, hy, dmg, hpRatio, seed);
                    if (S.isHost && !fromHost && ok) {
                        relay.push(['c', op[1], Math.round(cx), Math.round(cy), Math.round(hx), Math.round(hy), Math.round(dmg * 100) / 100, Math.round(hpRatio * 100) / 100, seed]);
                    }
                } else if (op[0] === 'r' && fromHost) {
                    destructibleTerrain.applyNetworkRestore(op[1], Number(op[2]), Number(op[3]));
                }
            }
            if (S.isHost && relay.length) {
                for (const peerObj of S.peers.values()) {
                    if (peerObj.id !== p.id && peerObj.ev && peerObj.ev.open) {
                        sendEv({ t: 'tiles', lc: LC(), l: relay }, peerObj.id);
                    }
                }
            }
        };
        H.mfull = (p, d) => {
            if (S.isHost || !isHostPeer(p) || (d.lc | 0) !== LC() || !Array.isArray(d.l)) return;
            for (const mo of realMobs()) killSilently(mo);
            mobMap.clear();                                   // entries of mobs the game already removed would make the replay skip them
            applySpawnEvents(d.l.slice(0, 500));
            S.mc = null;
        };
        H.sp = (p, d) => {
            if (!S.isHost && isHostPeer(p) && (d.lc | 0) === LC() && Array.isArray(d.l)) applySpawnEvents(d.l.slice(0, 500));
        };
        H.md = (p, d) => {
            if (S.isHost || !isHostPeer(p) || (d.lc | 0) !== LC() || !Array.isArray(d.l)) return;
            for (const id of d.l.slice(0, 500)) {
                if (typeof id !== 'string') continue;
                const mo = mobMap.get(id); mobMap.delete(id);
                if (!mo || !mo.alive) continue;
                mo.isDropPowerUp = false;
                mo.leaveBody = false;                                   // the corpse block comes from the host (synced); making another here would give two
                S.inPuppet = true;
                try { (mo._realDeath || mo.death).call(mo); } catch (e) { } finally { S.inPuppet = false; }
                if (mo.alive) killSilently(mo);
            }
        };
        // A remote press must go through the level's OWN check (`if (button.isUp) { query(); if (!button.isUp) doThing() }`), otherwise levels that
        // react to a press (gravitron's flip, doors...) never run their action on this client. So a press is delivered to the next query call.
        function applyRemoteButton(button, up, isEvent, fl, cy, fs, retry) {
            if (!button) return;
            if (isEvent && !up && fl !== undefined && level.isVerticalFLipLevel && Number.isFinite(cy) && !retry) {
                if (fs !== undefined) { if (fs <= (S.lastFs | 0)) return; S.lastFs = fs; }     // each host flip is applied exactly once, however many buttons report it
            }
            if (isEvent && !up && fl !== undefined && level.isVerticalFLipLevel) button._mpFl = fl;
            // a flip press that arrives while this client is still animating the previous flip must not be lost: wait for the animation to end
            if (isEvent && !up && (level.isFlipping || simulation.cycle - (S.levelStartCycle | 0) <= 120) && level.isVerticalFLipLevel && !button._mpWait) {
                button._mpWait = true; const t0 = now();
                const again = () => {
                    if ((level.isFlipping || simulation.cycle - (S.levelStartCycle | 0) <= 120) && now() - t0 < 6000) { setTimeout(again, 100); return; }
                    button._mpWait = false; level.isFlipping = false; applyRemoteButton(button, false, true, fl, cy, fs, true);
                };
                setTimeout(again, 100); return;
            }
            if (up) { button._mpPending = false; button.isUp = true; return; }
            if (button._mpPending) return;                                     // a press is already waiting for the level's next check
            // only a live press EVENT counts as a press; a snapshot (level start, late join) just copies the state, it must never trigger a level action
            if (isEvent && button.isUp && !level.isFlipping && simulation.cycle - (S.levelStartCycle | 0) > 120) { button._mpPending = true; button._mpPendingAt = now(); } else button.isUp = false;
        }
        H.btn = (p, d) => {
            if (S.isHost || !isHostPeer(p) || (d.lc | 0) !== LC() || typeof d.i !== 'string' || d.i.length > 24) return;
            const state = { up: !!d.up, cy: Number.isFinite(d.cy) ? d.cy : simulation.cycle };
            S.remoteButtons.set(d.i, state);
            applyRemoteButton(S.buttons[d.i], state.up, true, Number.isFinite(d.fl) ? d.fl : undefined, state.cy, Number.isFinite(d.fs) ? d.fs : undefined);
        };
        H.btns = (p, d) => {
            if (S.isHost || !isHostPeer(p) || (d.lc | 0) !== LC() || !Array.isArray(d.l)) return;
            for (const e of d.l.slice(0, 300)) {
                if (!Array.isArray(e) || typeof e[0] !== 'string' || e[0].length > 24) continue;
                const state = { up: !!e[1], cy: Number.isFinite(d.cy) ? d.cy : simulation.cycle };
                S.remoteButtons.set(e[0], state);
                applyRemoteButton(S.buttons[e[0]], state.up);
            }
        };
        H.btnReq = (p, d) => {
            if (!S.isHost || S.solo || !S.peers.has(p.id) || (d.lc | 0) !== LC() || typeof d.i !== 'string' || d.i.length > 24 || p.dead) return;
            const btn = S.buttons[d.i];
            if (!btn) return;
            btn._mpPeerDown = btn._mpPeerDown || new Map();
            if (d.down) btn._mpPeerDown.set(p.id, now());
            else btn._mpPeerDown.delete(p.id);
        };
        H.dm = (p, d) => {
            if (!S.isHost || S.solo || !S.peers.has(p.id) || (d.lc | 0) !== LC() || !Array.isArray(d.l)) return;
            if (Number.isInteger(d.q)) { if (d.q <= (p.dmQ | 0)) return; p.dmQ = d.q; }
            if (p.dead) return;
            for (const e of d.l.slice(0, 120)) {
                if (!Array.isArray(e) || typeof e[0] !== 'string' || !Number.isFinite(e[1])) continue;
                const amount = Math.max(0, Math.min(100, e[1]));
                const mo = mobMap.get(e[0]);
                if (mo && mo.alive && !mo._puppet && amount > 0) {
                    const hitW = (typeof e[3] === 'string' && e[3]) ? e[3] : (p.gunName || 'weapon');
                    S._dmgFrom = { id: p.id, name: p.name, w: hitW };
                    try { mo.damage(amount, !!e[2]); } catch (er) { } finally { S._dmgFrom = null; }
                }
            }
        };
        H.bk = (p, d) => {
            if (S.solo || (d.lc | 0) !== LC() || !Array.isArray(d.l)) return;
            const fromHost = isHostPeer(p);
            if (!S.isHost && !fromHost) return;
            const relay = [];
            for (const op of d.l.slice(0, 120)) {
                if (!Array.isArray(op) || typeof op[0] !== 'string') continue;
                if (op[0] === 'a') {
                    const desc = op[1];
                    if (!Array.isArray(desc) || typeof desc[0] !== 'string' || !desc[0].startsWith('D' + LC() + '_')) continue;
                    if (!fromHost && !desc[0].startsWith('D' + LC() + '_' + p.id + '_')) continue;
                    const owner = fromHost && typeof op[2] === 'string' ? op[2] : p.id;
                    const bd = createBody(desc);
                    if (bd) { bd._owner = owner; if (S.isHost) relay.push(['a', desc, owner]); }
                } else if (op[0] === 'r') {
                    if (typeof op[1] !== 'string') continue;
                    const bd = bodyMap.get(op[1]); if (!bd) continue;
                    // ownership: only the owner may destroy a shared object, except that anything destroyed right next to the sender (explosions,
                    // lasers, crushers) is accepted as well so a block cannot end up destroyed for one player and intact for the others
                    if (!fromHost && bd._owner !== p.id) {
                        const c = p.cur || (Array.isArray(p.buf) && p.buf.length ? p.buf[p.buf.length - 1] : null);
                        const near = c && Number.isFinite(c.x) && Number.isFinite(c.y) && Math.hypot(bd.position.x - c.x, bd.position.y - c.y) < 1000;
                        if (!near) continue;
                    }
                    bodyMap.delete(op[1]); bd._gone = true;
                    if (m.holdingTarget === bd) { try { m.drop(); } catch (e) { } }
                    Composite.remove(engine.world, bd); const i = body.indexOf(bd); if (i !== -1) body.splice(i, 1);
                    if (S.isHost) relay.push(['r', op[1]]);
                } else if (op[0] === 'b') {
                    if (typeof op[1] !== 'string') continue;
                    const bd = bodyMap.get(op[1]); if (!bd) continue;
                    if (!fromHost && p.dead) continue;
                    const ox = Number.isFinite(Number(op[2])) ? Number(op[2]) : bd.position.x;
                    const oy = Number.isFinite(Number(op[3])) ? Number(op[3]) : bd.position.y;
                    const imp = Number.isFinite(Number(op[4])) ? Math.max(1, Math.min(30, Number(op[4]))) : 9;
                    bodyMap.delete(op[1]); bd._gone = true;
                    if (m.holdingTarget === bd) { try { m.drop(); } catch (e) { } }
                    let shattered = false;
                    if (typeof destructibleTerrain !== 'undefined' && typeof destructibleTerrain.breakDynamicBlock === 'function') {
                        shattered = destructibleTerrain.breakDynamicBlock(bd, { x: ox, y: oy }, imp, { fromNetwork: true });
                    }
                    if (!shattered) {
                        Composite.remove(engine.world, bd);
                        const idx = body.indexOf(bd);
                        if (idx !== -1) body.splice(idx, 1);
                    }
                    if (S.isHost) relay.push(['b', op[1], Math.round(ox), Math.round(oy), Math.round(imp)]);
                } else if (op[0] === 'k') {
                    if (typeof op[1] !== 'string') continue;
                    const bd = bodyMap.get(op[1]); if (!bd) continue;
                    if (!fromHost && p.dead) continue;
                    const hx = Number(op[2]), hy = Number(op[3]);
                    const dmg = Number(op[4]) || 1, hpRatio = Number(op[5]) || 0.7, seed = (op[6] | 0) || 1;
                    const ok = typeof destructibleTerrain !== 'undefined' && typeof destructibleTerrain.applyNetworkBlockCrack === 'function'
                        && destructibleTerrain.applyNetworkBlockCrack(bd, hx, hy, dmg, hpRatio, seed);
                    if (S.isHost && !fromHost && ok) {
                        relay.push(['k', op[1], Math.round(hx), Math.round(hy), Math.round(dmg * 100) / 100, Math.round(hpRatio * 100) / 100, seed]);
                    }
                } else if (op[0] === 'c') {
                    if (typeof op[1] !== 'string') continue;
                    const bd = bodyMap.get(op[1]);
                    if (bd && (fromHost || S.isHost)) {
                        const owner = fromHost && typeof op[2] === 'string' ? op[2] : p.id;
                        bd._owner = owner; bd._ownAt = now();
                        if (S.isHost) relay.push(['c', op[1], owner]);
                    }
                }
            }
            // Guests send object operations to the host; relay only host-accepted changes
            // so every other guest creates/removes/claims the same shared object.
            if (S.isHost && relay.length) {
                for (const peerId of S.peers.keys()) if (peerId !== p.id) sendEv({ t: 'bk', lc: LC(), l: relay }, peerId);
            }
        };
        H.bfull = (p, d) => {
            if (S.isHost || !isHostPeer(p) || S.solo || (d.lc | 0) !== LC()) return;
            if (d.begin === true) bodySnapshotSeen = new Set();
            if (Array.isArray(d.l)) {
                if (!bodySnapshotSeen) bodySnapshotSeen = new Set();
                for (const entry of d.l.slice(0, 60)) {
                    if (!Array.isArray(entry) || !Array.isArray(entry[0])) continue;
                    const desc = entry[0], owner = typeof entry[1] === 'string' ? entry[1] : null;
                    if (typeof desc[0] !== 'string' || !desc[0].startsWith('D' + LC() + '_')) continue;
                    bodySnapshotSeen.add(desc[0]);
                    let bd = bodyMap.get(desc[0]);
                    if (!bd) bd = createBody(desc);
                    if (!bd) continue;
                    bd._owner = owner;
                    const x = Number(desc[1]) / 10, y = Number(desc[2]) / 10, angle = Number(desc[3]) / 1000;
                    if (![x, y, angle].every(Number.isFinite)) continue;
                    Body.setPosition(bd, { x, y }); Body.setAngle(bd, angle);
                    if (!bd.isStatic) {
                        Body.setVelocity(bd, { x: 0, y: 0 });
                        Body.setAngularVelocity(bd, 0);
                    }
                    if (!finiteBody(bd)) { dropBody(bd); bodyMap.delete(desc[0]); continue; }
                    bd._mpLast = [q(x, 10), q(y, 10), q(angle, 1000)];
                }
            }
            if (d.done === true) {
                const seen = bodySnapshotSeen || new Set();
                for (const [id, bd] of bodyMap) {
                    if (!id.startsWith('D' + LC() + '_') || seen.has(id)) continue;
                    bodyMap.delete(id);
                    if (m.holdingTarget === bd) { try { m.drop(); } catch (e) { } }
                    dropBody(bd);
                }
                bodySnapshotSeen = null;
            }
        };
        // Pickups are per-person: the host tells everyone what dropped and each player spawns their own copy.
        H.pd = (p, d) => {
            if (!isHostPeer(p) || S.isHost || S.loading || (d.lc | 0) !== LC() || !Array.isArray(d.l)) return;
            for (const e of d.l.slice(0, 60)) {
                const x = Number(e[1]), y = Number(e[2]), size = Number(e[3]);
                if (typeof e[0] !== 'string' || !powerUps[e[0]] || !Number.isFinite(x) || !Number.isFinite(y)) continue;
                const before = powerUp.length;
                S.replayDrop = true;
                try { powerUps.directSpawn(x, y, e[0], true, (Number.isFinite(size) && size > 0) ? size : undefined); }
                catch (er) { } finally { S.replayDrop = false; }
                const pu = powerUp.length > before ? powerUp[powerUp.length - 1] : null;
                if (pu && !finiteBody(pu)) dropBody(pu);
            }
        };
        // ---- experimental mode: host configures run settings; each player picks own loadout; all launch together ----
        function openBuildMenu() {
            S.allowExpMenu = true;
            try { if (typeof openExperimentMenu === 'function') return openExperimentMenu(); return build.reset(); }
            finally { S.allowExpMenu = false; }
        }
        // a guest cannot open the experimental setup on its own: the host decides when the run (and the setup) starts
        try {
            if (typeof openExperimentMenu === 'function' && !openExperimentMenu._mpw) {
                const oem = openExperimentMenu;
                const w = function () {
                    if (!S.allowExpMenu && !S.inGame && hasPeers() && !S.isHost) { try { ui.banner('Only the host can start the run.'); setTimeout(() => ui.banner(null), 2500); } catch (e) { } return; }
                    return oem.apply(this, arguments);
                };
                w._mpw = true; window.openExperimentMenu = w;
            }
        } catch (e) { console.warn('[MP] openExperimentMenu hook', e); }

        function applyExpRunSettings(d) {
            if (!d || typeof d !== 'object') return;
            if (typeof d.mode === 'string') S.room.mode = d.mode;
            if (d.scale !== undefined) S.room.scaleWithPlayers = !!d.scale;
            if (d.share !== undefined) S.room.share = !!d.share;
            if (d.pvp !== undefined) S.pvp = !!d.pvp;
            if (CORE.getModeConfig(S.room.mode).pvp) S.pvp = true;
            if (d.teams && typeof d.teams === 'object') { S.room.teams = d.teams; if (S.id && d.teams[S.id]) S.team = d.teams[S.id]; }
            if (d.settings || d.bans) applyRoomSettingsAndBans(d.settings, d.bans);
            if (d.comm !== undefined) {
                S.room.comm = !!d.comm;
                setCommunity(!!d.comm);
            }
            if (d.mcfg && typeof d.mcfg === 'object') { S.hostModCfg = d.mcfg; applyHostModsSafe(d.mcfg); }
            if (d.df && typeof d.df === 'object') {
                const o = cleanDiff(d.df);
                if (o) {
                    S.hostDf = o;
                    if (typeof powerUps !== 'undefined' && powerUps.difficulty) {
                        const norm = powerUps.difficulty.normalize(o);
                        S.diffApplying = true;
                        try {
                            simulation.difficultyOptions = norm;
                            powerUps.difficulty.updateScale();
                            powerUps.difficulty.setDamageAndDefense(true);
                            if (typeof level !== 'undefined' && typeof level.updateDifficulty === 'function') level.updateDifficulty();
                        } catch (e) { } finally { S.diffApplying = false; }
                    }
                }
            }
            ui.refresh();
            renderExpHeader();
        }
        function sendExpCfg(to) {
            if (!S.isHost || !hasPeers() || S.solo) return;
            sendEv({
                t: 'expCfg',
                df: cleanDiff(simulation.difficultyOptions),
                mode: S.room.mode || 'coop',
                scale: S.room.scaleWithPlayers ? 1 : 0,
                share: S.room.share ? 1 : 0,
                pvp: S.pvp ? 1 : 0,
                comm: communityOn() ? 1 : 0,
                teams: S.room.teams || {},
                settings: S.room.settings,
                bans: S.room.bans,
                mcfg: captureModsSafe()
            }, to);
        }
        H.expCfg = (p, d) => {
            if (!isHostPeer(p) || S.isHost || S.solo) return;
            applyExpRunSettings(d);
        };
        H.exp = (p, d) => {
            if (!S.peers.has(p.id) || typeof d.st !== 'string') return;
            if (d.st === 'sel' || d.st === 'ready') p.exp = d.st; else if (d.st === 'go') p.exp = null;
            renderExpHeader();
            expTryRelease();
        };
        async function launchSharedExperiment(forceLaunch = false) {
            if (!S.isHost || S.expLaunching) return;
            S.expLaunching = true;
            try {
                if (communityOn() && typeof level !== 'undefined' && typeof level.loadMoreLevels === 'function') {
                    try { await level.loadMoreLevels(); } catch (e) { }
                }
                if (!S.runSeed) S.runSeed = rollHostSeed();
                setSeed(S.runSeed);
                canonConstraints();
                if (typeof powerUps !== 'undefined' && powerUps.difficulty) {
                    simulation.difficultyOptions = powerUps.difficulty.normalize(simulation.difficultyOptions);
                    powerUps.difficulty.updateScale();
                    powerUps.difficulty.setDamageAndDefense(true);
                }
                if (typeof level !== 'undefined') {
                    if (typeof level.updateDifficulty === 'function') level.updateDifficulty();
                    if (typeof level.populateLevels === 'function') {
                        const realRandom = Math.random, seeded = Math.seededRandom;
                        if (typeof seeded === 'function') Math.random = function () { return seeded(); };
                        try { level.populateLevels(); } finally { Math.random = realRandom; }
                    }
                }
                const goFn = S.expWait;
                S.expWait = null; S.expSel = false; S.expReady = false; S.expLaunchAt = now();
                const tNow = now();
                for (const p of S.peers.values()) { p.exp = null; p.seenAt = tNow; p.hbAt = tNow; }
                try { ui.banner(null); } catch (e) { }
                if (hasPeers()) {
                    sendEv({
                        t: 'expGo',
                        force: forceLaunch ? 1 : 0,
                        seed: S.runSeed,
                        mode: S.room.mode || 'coop',
                        scale: S.room.scaleWithPlayers ? 1 : 0,
                        share: S.room.share ? 1 : 0,
                        pvp: S.pvp ? 1 : 0,
                        comm: communityOn() ? 1 : 0,
                        teams: S.room.teams || {},
                        settings: S.room.settings,
                        bans: S.room.bans,
                        mcfg: captureModsSafe(),
                        ...lvInfo()
                    });
                }
                if (typeof goFn === 'function') {
                    goFn();
                } else if (typeof build !== 'undefined' && typeof build.startExperiment === 'function') {
                    S.expForceGo = true;
                    try { build.startExperiment(); } finally { S.expForceGo = false; }
                }
            } catch (e) {
                console.warn('[MP] launchSharedExperiment failed', e);
            } finally {
                S.expLaunching = false;
            }
        }
        H.expGo = (p, d) => {
            if (!isHostPeer(p) || S.isHost || S.solo || S.expLaunching) return;
            if (!S.expSel && !S.expWait) return;
            S.expLaunching = true;
            const finishGuestLaunch = async () => {
                try {
                    if (d.seed != null) { S.runSeed = String(d.seed); setSeed(S.runSeed); }
                    installLocalLevels(d.ld);
                    S.hostLv = Array.isArray(d.lv) ? d.lv.map(String).slice(0, 64) : null;
                    S.forceLv = S.hostLv;
                    S.forceFlip = typeof d.fl === 'boolean' ? d.fl : null;
                    await prepareRoute(S.forceLv);
                    applyExpRunSettings(d);
                    adoptHostLevels();
                    if (S.forceFlip !== null) simulation.isHorizontalFlipped = S.forceFlip;
                    S.forceLv = null; S.forceFlip = null;
                    const tNow = now();
                    for (const peerItem of S.peers.values()) { peerItem.exp = null; peerItem.seenAt = tNow; peerItem.hbAt = tNow; }
                    const goFn = S.expWait;
                    S.expWait = null; S.expSel = false; S.expReady = false; S.expLaunchAt = tNow;
                    try { ui.banner(null); } catch (e) { }
                    if (typeof goFn === 'function') {
                        goFn();
                    } else if (typeof build !== 'undefined' && typeof build.startExperiment === 'function') {
                        S.expForceGo = true;
                        try { build.startExperiment(); } finally { S.expForceGo = false; }
                    }
                } catch (e) {
                    console.warn('[MP] guest expGo failed', e);
                } finally {
                    S.expLaunching = false;
                }
            };
            finishGuestLaunch();
        };
        function expTryRelease() {
            if (!S.expWait) return;
            const blockers = openPeers().filter(p => p.exp !== 'ready');
            if (blockers.length && now() - S.expWaitAt < 180000) {
                const msg = S.isHost
                    ? 'Ready - waiting for ' + blockers.map(p => p.name).join(', ') + ' (or click Launch Everyone Now above)'
                    : 'Ready - waiting for ' + blockers.map(p => p.name).join(', ') + ' to click start...';
                try { ui.banner(msg); } catch (e) { }
                renderExpHeader();
                return;
            }
            if (S.isHost) {
                launchSharedExperiment(false);
            } else {
                renderExpHeader();
            }
        }
        function cancelExpReady() {
            if (!S.expWait && !S.expReady) return;
            S.expWait = null;
            S.expReady = false;
            S.expSel = true;
            try { ui.banner(null); } catch (e) { }
            sendEv({ t: 'exp', st: 'sel' });
            renderExpHeader();
        }
        let expDiffExpanded = false;
        function renderExpHeader() {
            try {
                const grid = document.getElementById('experiment-grid');
                if (!grid || grid.style.display === 'none') return;
                let bar = document.getElementById('mp-exp-bar');
                const activeMp = hasPeers() && !S.solo && (S.expSel || S.expWait || build.isExperimentSelection);
                if (!activeMp) {
                    if (bar) bar.style.display = 'none';
                    return;
                }
                if (!bar) {
                    bar = document.createElement('div');
                    bar.id = 'mp-exp-bar';
                    bar.style.cssText = 'grid-column:1 / -1;background:#fafcfd;border:2px solid #333;border-radius:10px;padding:12px 16px;margin:8px 8px 4px;font:14px/1.4 Arial,Helvetica,sans-serif;color:#111;box-shadow:6px 6px 0 rgba(0,0,40,.12);';
                    for (const ev of ['keydown', 'keyup', 'keypress', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'wheel', 'contextmenu', 'click', 'dblclick']) {
                        bar.addEventListener(ev, e => e.stopPropagation());
                    }
                    const first = grid.firstChild;
                    if (first) grid.insertBefore(bar, first);
                    else grid.appendChild(bar);
                }
                bar.style.display = 'block';
                const peers = openPeers();
                const df = (typeof simulation !== 'undefined' && simulation.difficultyOptions) ? simulation.difficultyOptions : {};
                const opts = (typeof powerUps !== 'undefined' && powerUps.difficulty && Array.isArray(powerUps.difficulty.options)) ? powerUps.difficulty.options : [];
                const activeCount = opts.filter(o => df[o.key]).length;
                const modeCfg = CORE.getModeConfig(S.room.mode || 'coop');

                bar.textContent = '';
                const mkEl = (tag, css, parent, txt) => {
                    const e = document.createElement(tag);
                    if (css) e.style.cssText = css;
                    if (txt != null) e.textContent = txt;
                    if (parent) parent.appendChild(e);
                    return e;
                };

                const top = mkEl('div', 'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding-bottom:10px;border-bottom:1px solid #cbd5e1;', bar);
                const titleWrap = mkEl('div', 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;', top);
                mkEl('strong', 'font-size:16px;letter-spacing:0.01em;', titleWrap, 'Multiplayer Experiment Setup');
                mkEl('span', 'font-size:12px;font-weight:700;padding:2px 8px;border-radius:4px;border:1px solid #94a3b8;background:#e2e9ec;color:#0e7490;', titleWrap,
                    S.isHost ? 'Host: configure run settings · Everyone picks own loadout' : 'Guest: pick your own Field, Guns & Techs');

                const statusWrap = mkEl('div', 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;', top);
                const addBadge = (name, isReady, isHostFlag) => {
                    const bg = isReady ? '#dcfce7' : '#fef3c7';
                    const bdr = isReady ? '#16a34a' : '#d97706';
                    const fg = isReady ? '#166534' : '#92400e';
                    const b = mkEl('span', `font-size:12px;font-weight:700;padding:3px 8px;border-radius:4px;background:${bg};border:1px solid ${bdr};color:${fg};`, statusWrap);
                    b.textContent = name + (isHostFlag ? ' (Host)' : '') + ': ' + (isReady ? 'Ready' : 'Choosing');
                };
                addBadge(S.name || 'You', !!(S.expReady || S.expWait), !!S.isHost);
                for (const p of peers) addBadge(p.name || 'Player', p.exp === 'ready', isHostPeer(p));

                if (S.expWait || S.expReady) {
                    const cancelBtn = mkEl('button', 'padding:5px 10px;border-radius:5px;border:1.5px solid #94a3b8;background:#fff;color:#111;font-weight:700;font-size:12px;cursor:pointer;', statusWrap, 'Cancel Ready');
                    cancelBtn.type = 'button';
                    cancelBtn.onclick = () => cancelExpReady();
                }
                if (S.isHost) {
                    const launchBtn = mkEl('button', 'padding:5px 11px;border-radius:5px;border:1.5px solid #0e7490;background:#0891b2;color:#fff;font-weight:700;font-size:12px;cursor:pointer;', statusWrap, 'Launch Everyone Now');
                    launchBtn.type = 'button';
                    launchBtn.onclick = () => launchSharedExperiment(true);
                }

                const cfgRow = mkEl('div', 'display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding-top:10px;font-size:13px;', bar);
                if (S.isHost) {
                    const mLbl = mkEl('label', 'display:inline-flex;align-items:center;gap:5px;font-weight:600;', cfgRow, 'Mode');
                    const mSel = mkEl('select', 'padding:4px 7px;border:1.5px solid #94a3b8;border-radius:5px;background:#fff;color:#111;font-size:13px;', mLbl);
                    for (const md of CORE.MP_MODES) {
                        if (md.id !== 'coop') continue; // Temporarily hide other multiplayer modes
                        const o = mkEl('option', '', mSel, md.label);
                        o.value = md.id;
                    }
                    if (!S.inGame && S.room.mode && S.room.mode !== 'coop') S.room.mode = 'coop';
                    mSel.value = S.room.mode || 'coop';
                    mSel.onchange = () => {
                        S.room.mode = mSel.value;
                        S.pvp = !!CORE.getModeConfig(S.room.mode).pvp;
                        sendRoom();
                        sendExpCfg();
                        renderExpHeader();
                    };

                    const dLbl = mkEl('label', 'display:inline-flex;align-items:center;gap:5px;font-weight:600;', cfgRow, 'Difficulty');
                    const dSel = mkEl('select', 'padding:4px 7px;border:1.5px solid #94a3b8;border-radius:5px;background:#fff;color:#111;font-size:13px;', dLbl);
                    for (const [val, label] of [['custom', `Custom (${activeCount}/${opts.length})`], ['0', 'Easy (0/16)'], ['4', 'Normal (4/16)'], ['8', 'Hard (8/16)'], ['16', 'Why (16/16)']]) {
                        const o = mkEl('option', '', dSel, label);
                        o.value = val;
                    }
                    dSel.value = 'custom';
                    dSel.onchange = () => {
                        const v = dSel.value;
                        if (v === 'custom') return;
                        const next = {};
                        if (v === '4') {
                            for (const opt of opts) if (opt.required) next[opt.key] = true;
                        } else if (v === '8') {
                            let n = 0;
                            for (const opt of opts) {
                                if (opt.required || n < 8) { next[opt.key] = true; n++; }
                            }
                        } else if (v === '16') {
                            for (const opt of opts) next[opt.key] = true;
                        }
                        const norm = powerUps.difficulty.normalize(next);
                        simulation.difficultyOptions = norm;
                        powerUps.difficulty.updateScale();
                        powerUps.difficulty.setDamageAndDefense(true);
                        if (typeof level !== 'undefined' && typeof level.updateDifficulty === 'function') level.updateDifficulty();
                        if (typeof localSettings === 'object' && localSettings) {
                            localSettings.difficultyOptions = { ...norm };
                            localSettings.difficultyMode = simulation.difficultyMode;
                            if (localSettings.isAllowed) try { localStorage.setItem('localSettings', JSON.stringify(localSettings)); } catch (e) { }
                        }
                        sendDifficulty();
                        sendExpCfg();
                        renderExpHeader();
                    };

                    const dBtn = mkEl('button', 'padding:4px 8px;border:1.5px solid #94a3b8;border-radius:5px;background:#e2e9ec;color:#111;font-size:12px;font-weight:700;cursor:pointer;', cfgRow,
                        expDiffExpanded ? `Hide Options (${activeCount}/${opts.length})` : `Difficulty Options (${activeCount}/${opts.length})`);
                    dBtn.type = 'button';
                    dBtn.onclick = () => { expDiffExpanded = !expDiffExpanded; renderExpHeader(); };

                    const mkChk = (labelText, checked, onChange) => {
                        const lbl = mkEl('label', 'display:inline-flex;align-items:center;gap:5px;cursor:pointer;font-weight:600;', cfgRow);
                        const cb = mkEl('input', '', lbl);
                        cb.type = 'checkbox'; cb.checked = !!checked;
                        cb.onchange = () => onChange(cb.checked);
                        mkEl('span', '', lbl, labelText);
                    };
                    mkChk('Scale Mobs & HP', !!S.room.scaleWithPlayers, v => { S.room.scaleWithPlayers = v; sendRoom(); sendExpCfg(); renderExpHeader(); });
                    mkChk('Shared Upgrades', !!S.room.share, v => { S.room.share = v; sendRoom(); sendExpCfg(); renderExpHeader(); });
                    mkChk('Community Maps', communityOn(), v => { setCommunity(v); sendRoom(); sendExpCfg(); renderExpHeader(); });
                    const cfgBtn = mkEl('button', 'padding:4px 9px;border:1.5px solid #0e7490;border-radius:5px;background:#e0f2fe;color:#0e7490;font-size:12px;font-weight:700;cursor:pointer;', cfgRow, 'Settings & Bans...');
                    cfgBtn.type = 'button';
                    cfgBtn.onclick = () => openRoomConfigModal();

                    if (expDiffExpanded && opts.length) {
                        const dGrid = mkEl('div', 'display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:6px;margin-top:10px;padding-top:10px;border-top:1px solid #e2e8f0;', bar);
                        for (const opt of opts) {
                            const allowed = powerUps.difficulty.allowed(opt, df);
                            const row = mkEl('label', `display:flex;align-items:center;gap:6px;padding:4px 7px;border-radius:5px;border:1px solid ${df[opt.key] ? '#0891b2' : '#cbd5e1'};background:${df[opt.key] ? '#e0f2fe' : '#fff'};opacity:${allowed ? '1' : '0.45'};cursor:${allowed ? 'pointer' : 'not-allowed'};font-size:12px;`, dGrid);
                            const cb = mkEl('input', '', row);
                            cb.type = 'checkbox';
                            cb.checked = !!df[opt.key];
                            cb.disabled = !allowed;
                            cb.onchange = () => {
                                const next = { ...simulation.difficultyOptions, [opt.key]: cb.checked };
                                const norm = powerUps.difficulty.normalize(next);
                                simulation.difficultyOptions = norm;
                                powerUps.difficulty.updateScale();
                                powerUps.difficulty.setDamageAndDefense(true);
                                if (typeof level !== 'undefined' && typeof level.updateDifficulty === 'function') level.updateDifficulty();
                                if (typeof localSettings === 'object' && localSettings) {
                                    localSettings.difficultyOptions = { ...norm };
                                    localSettings.difficultyMode = simulation.difficultyMode;
                                    if (localSettings.isAllowed) try { localStorage.setItem('localSettings', JSON.stringify(localSettings)); } catch (e) { }
                                }
                                sendDifficulty();
                                sendExpCfg();
                                renderExpHeader();
                            };
                            const sp = mkEl('span', '', row);
                            sp.innerHTML = opt.text;
                        }
                    }
                } else {
                    const summary = [
                        `Mode: ${modeCfg.label || S.room.mode}`,
                        `Difficulty: ${activeCount}/${opts.length} options`,
                        `Scale Mobs & HP: ${S.room.scaleWithPlayers ? 'On' : 'Off'}`,
                        `Shared Upgrades: ${S.room.share ? 'On' : 'Off'}`,
                        `Community Maps: ${communityOn() ? 'On' : 'Off'}`
                    ];
                    for (const item of summary) {
                        mkEl('span', 'padding:3px 8px;border-radius:4px;background:#f1f5f9;border:1px solid #cbd5e1;font-weight:600;color:#334155;', cfgRow, item);
                    }
                    const viewCfgBtn = mkEl('button', 'padding:4px 9px;border:1.5px solid #94a3b8;border-radius:5px;background:#fff;color:#0e7490;font-size:12px;font-weight:700;cursor:pointer;', cfgRow, 'View Settings & Bans');
                    viewCfgBtn.type = 'button';
                    viewCfgBtn.onclick = () => openRoomConfigModal();
                }
            } catch (e) { }
        }
        // ---- difficulty (black orb) is host-authoritative ----
        function applyDifficulty(opts) {
            try {
                const dfc = powerUps.difficulty; const o = cleanDiff(opts); if (!o || !dfc) return;
                const initial = { ...simulation.difficultyOptions };
                const sel = dfc.normalize(o);
                if (dfc.signature(initial) === dfc.signature(sel)) return;
                S.diffApplying = true;
                simulation.difficultyOptions = sel;
                dfc.updateScale();
                const tierChanged = initial.isMobTier23 !== sel.isMobTier23 || initial.isMobTier4 !== sel.isMobTier4;
                dfc.setDamageAndDefense(tierChanged);
                if (tierChanged && level.levelsCleared > 0 && typeof spawn !== 'undefined' && spawn.mobTypeSpawnOrder) {
                    spawn.mobTypeSpawnIndex = level.levelsCleared + 1;
                    spawn.pickList = [spawn.mobTypeSpawnOrder[Math.min(level.levelsCleared - 1, 13)], spawn.mobTypeSpawnOrder[Math.min(level.levelsCleared, 13)]];
                }
                level.updateDifficulty();
                if (initial.isConstraint !== sel.isConstraint || initial.isStrongerConstraints !== sel.isStrongerConstraints) level.setConstraints();
                lore.setTechGoal();
                if (level.levelsCleared === 0) {                                   // same as n-gon's own confirm: the first pickups are rolled again under the new rules
                    for (const item of powerUp) Matter.Composite.remove(engine.world, item);
                    powerUp.length = 0;
                    level.initialPowerUps();
                    try { simulation.trails(30); } catch (e) { }
                }
                try { ui.banner('The host changed the difficulty.'); setTimeout(() => ui.banner(null), 3000); } catch (e) { }
            } catch (e) { console.warn('[MP] applyDifficulty', e); }
            finally { S.diffApplying = false; }
        }
        // The host's difficulty is remembered and (re)applied until this client matches it: a message that arrives while loading, paused or before the run no longer gets lost.
        H.diff = (p, d) => { if (!isHostPeer(p) || S.isHost || S.solo) return; const o = cleanDiff(d.o); if (!o) return; S.hostDf = o; applyHostDifficulty(); };
        function applyHostDifficulty() {
            try {
                if (!S.hostDf || S.isHost || S.solo || !S.inGame || S.loading || S.starting || simulation.isTraining || !powerUps.difficulty) return;
                const dfc = powerUps.difficulty;
                if (dfc.signature(dfc.normalize(S.hostDf)) !== dfc.signature(simulation.difficultyOptions)) applyDifficulty(S.hostDf);
            } catch (e) { }
        }
        function sendDifficulty(to) { if (S.isHost && !S.solo && S.inGame && hasPeers()) sendEv({ t: 'diff', o: cleanDiff(simulation.difficultyOptions) }, to); }
        H.name = (p, d) => { if (!S.peers.has(p.id)) return; const n = cleanName(d.name); if (n) { p.name = n; ui.refresh(); } };
        const communityOn = () => { try { return !!(typeof localSettings === 'object' && localSettings && localSettings.isCommunityMaps); } catch (e) { return false; } };
        function setCommunity(on) {
            try {
                const names = (typeof level !== 'undefined' && Array.isArray(level.communityLevels)) ? level.communityLevels : null;
                if (!names || typeof localSettings !== 'object' || !localSettings.levelPool) return false;
                const lp = localSettings.levelPool;
                const rest = (lp.added || []).filter(n => !names.includes(n));
                lp.added = on ? rest.concat(names.filter(n => !(lp.banned || []).includes(n))) : rest;
                if (typeof levelPoolMenu !== 'undefined' && levelPoolMenu && typeof levelPoolMenu.update === 'function') levelPoolMenu.update();
                else { localSettings.isCommunityMaps = on; simulation.isCommunityMaps = on; try { localStorage.setItem('localSettings', JSON.stringify(localSettings)); } catch (e) { } }
                return true;
            } catch (e) { console.warn('[MP] community maps', e); return false; }
        }
        function sendRoom(to) { sendEv({ t: 'room', pvp: S.pvp ? 1 : 0, tg: S.together ? 1 : 0, max: S.room.max, ask: S.room.ask ? 1 : 0, gun: S.room.gun ? 1 : 0, comm: communityOn() ? 1 : 0, share: S.room.share ? 1 : 0, mode: S.room.mode || 'coop', scale: S.room.scaleWithPlayers ? 1 : 0, teams: S.room.teams || {}, settings: S.room.settings, bans: S.room.bans }, to); }
        H.room = (p, d) => {
            if (!S.peers.has(p.id) || S.isHost || !isHostPeer(p)) return;                    // only the host decides the room settings
            S.pvp = d.pvp === 1; S.together = true; S.room.ask = d.ask !== 0; S.room.max = Math.max(2, Math.min(12, d.max | 0 || 8)); S.room.gun = true; S.room.comm = d.comm === 1; S.room.share = d.share === 1;
            if (typeof d.mode === 'string') S.room.mode = d.mode;
            S.room.scaleWithPlayers = d.scale === 1;
            if (d.teams && typeof d.teams === 'object') { S.room.teams = d.teams; if (S.id && d.teams[S.id]) S.team = d.teams[S.id]; }
            if (d.settings || d.bans) applyRoomSettingsAndBans(d.settings, d.bans);
            if (CORE.getModeConfig(S.room.mode).pvp) S.pvp = true;
            ui.refresh();
        };
        H.po = (p, d) => {
            if (!S.peers.has(p.id) || S.solo || S.loading || !S.inGame || (d.lc | 0) !== LC() || !Array.isArray(d.l) || p.dead) return;
            const t = now(); if (!p._po || t - p._po.t > 1000) p._po = { t, n: 0 };
            for (const e of d.l.slice(0, 30)) {
                if (!Array.isArray(e) || ++p._po.n > 40) continue;
                const x = Number(e[1]), y = Number(e[2]), size = Number(e[3]);
                if (typeof e[0] !== 'string' || !powerUps[e[0]] || typeof powerUps[e[0]] !== 'object' || !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1e7 || Math.abs(y) > 1e7) continue;
                const before = powerUp.length;
                S.replayDrop = true;
                try { powerUps.directSpawn(x, y, e[0], true, (Number.isFinite(size) && size > 0 && size < 500) ? size : undefined); }
                catch (er) { } finally { S.replayDrop = false; }
                const pu = powerUp.length > before ? powerUp[powerUp.length - 1] : null;
                if (pu && !finiteBody(pu)) dropBody(pu);
            }
        };
        H.s = (p, d) => {
            if (!Number.isInteger(d.lc) || d.lc < 0) return;
            // ---- ordering: drop duplicates / packets that arrive late on the unreliable channel; a new epoch (peer restarted) resets it
            if (typeof d.ep === 'string' && d.ep !== p.ep) { p.ep = d.ep; p.lastSeq = -1; p.offMin = null; p.buf = []; if (p.clock) p.clock.reset(); }
            if (Number.isInteger(d.sq)) { if (d.sq <= p.lastSeq) return; p.lastSeq = d.sq; }
            const recv = now();
            // ---- level: when a peer changes level, everything we hold from its previous level is void
            if (p.lc !== d.lc) { p.buf = []; p.hist = []; p.bl = null; p.blAt = 0; p.cur = null; p.lastRecvT = 0; p.vm = null; p.portalEnds = null; p.hb = null; p.lb = null; p.hc = 0; p.htk = false; p.exC = 0; p.exLow = false; }
            p.lc = d.lc; p.seenAt = recv;
            // ---- clock offset: place each sample at the SENDER's time so bursts don't play back fast
            let st = recv;
            if (Number.isFinite(d.ts)) {
                if (p.clock) {
                    const cs = p.clock.push(d.ts, recv);
                    st = cs.t; p.jmax = p.clock.jmax; p.jit = p.clock.jit; p.pktAt = recv;
                } else {
                    const diff = recv - d.ts;
                    p.offMin = (p.offMin == null) ? diff : Math.min(p.offMin + 0.5, diff);
                    const dev = Math.max(0, diff - p.offMin);
                    p.jmax = Math.max(dev, (p.jmax || 0) * 0.992); p.jit = (p.jit || 0) * 0.9 + dev * 0.1; p.pktAt = recv;
                    st = Math.min(d.ts + p.offMin, recv);
                    if (p.lastRecvT && st <= p.lastRecvT) st = p.lastRecvT + 0.1;
                    p.lastRecvT = st;
                }
            }
            if (typeof d.gn === 'string') p.gunName = d.gn;
            else if (d.gn === null) p.gunName = null;
            if (typeof d.fn === 'string') p.fieldName = d.fn;
            else if (d.fn === null) p.fieldName = null;
            if (Array.isArray(d.pe) && d.pe.length >= 8 && d.pe.every(Number.isFinite)) p.portalEnds = d.pe.slice(0, 8);
            else if (d.pe === null) p.portalEnds = null;
            p.hb = (d.lc === LC() && typeof d.hb === 'string') ? d.hb : null;
            p.hc = (d.lc === LC() && Number.isFinite(d.hc)) ? Math.max(0, Math.min(6, Number(d.hc))) : 0;
            p.htk = d.htk === 1;
            p.lb = (d.lc === LC() && !p.hb && typeof d.lb === 'string') ? d.lb : null;
            p.exC = (d.lc === LC() && Number.isFinite(d.exC)) ? Math.max(0, Math.min(1, Number(d.exC))) : 0;
            p.exLow = d.exLow === 1;
            const a = d.p;
            if (Array.isArray(a) && a.length >= 16 && a.slice(0, 16).every(Number.isFinite)) {
                const wasPaused = p.paused;
                if (a.length > 16) p.dead = !!a[16];     // the state packet is the truth: a lost dead/revived event used to hide a player for good
                p.alive = !!a[5]; p.pvp = !!a[12]; p.mhp = Math.max(0.0001, Math.min(1e6, a[11] / 1000)); p.hp = Math.max(0, Math.min(p.mhp, a[10] / 1000)); p.og = !!a[13]; p.fm = a[7]; p.yOff = a[14]; p.paused = !!a[15]; p.dead = a[16] === 1; p.fa = a[17] === 1; p.imm = a[18] === 1; p.fr = Number.isFinite(a[19]) ? Math.max(0, Math.min(400, a[19])) : 0;
                p.downed = a[20] === 1; p.downedLeft = Number.isFinite(a[21]) ? Math.max(0, Math.min(60, a[21])) : 0;
                if (a[22] === 1) p.team = 'red'; else if (a[22] === 2) p.team = 'blue';
                p.revProg = Number.isFinite(a[23]) ? Math.max(0, Math.min(1, a[23] / 100)) : 0;
                p.gunIdx = a[6];
                if (Number.isFinite(a[8]) && Number.isFinite(a[9])) p.aim = { x: a[8], y: a[9] };
                if (p.paused && !wasPaused) p.pausedAt = now();
                if (!p.alive || p.dead) { p.hb = null; p.lb = null; p.hc = 0; }
                const sampleEntry = { t: st, x: a[0], y: a[1], vx: a[2] / 100, vy: a[3] / 100, a: a[4] / 1000 };
                if (Number.isFinite(a[8]) && Number.isFinite(a[9])) { sampleEntry.ax = a[8]; sampleEntry.ay = a[9]; }
                p.buf.push(sampleEntry);
                if (p.buf.length > 24) p.buf.shift();
            }
            // Bullet snapshots are visual-only. Reject malformed/oversized arrays before drawing.
            p.blT = st; p.bl = (d.lc === LC() && Array.isArray(d.bl)) ? d.bl.slice(0, CFG.maxBullets * 8).map(v => Number.isFinite(v) ? v : 0) : null;
            if (p.bl && p.bl.length % 8) p.bl.length -= p.bl.length % 8;
            p.blAt = now();
            p.vm = (d.lc === LC() && !S.loading) ? vmParse(d.vm, st) : null;
            p.bp = (d.lc === LC() && Array.isArray(d.bp) && d.bp.length < 4000) ? d.bp.map(v => Number.isFinite(v) ? v : 0) : null;
            // short history of what this player's attacks looked like, so they are drawn at the same moment as the (delayed) ghost: a new bullet
            // then appears at the muzzle instead of being extrapolated backwards behind the shooter
            { const h = p.hist || (p.hist = []); h.push({ t: st, bl: p.bl, bp: p.bp, vm: p.vm }); while (h.length > 30 || (h.length > 2 && h[0].t < st - 1600)) h.shift(); }
            const fromHost = isHostPeer(p);
            if (d.cy != null && fromHost && !S.isHost && !p.paused) S.hostCy = { cy: Number(d.cy), t: now(), lc: p.lc, fi: d.fi };
            if (p.lc !== LC() || S.loading) return;
            if (Array.isArray(d.bk) && S.room.mode !== 'race') applyBlocks(p, d.bk.slice(0, 120), st);
            if (Array.isArray(d.mo) && !S.isHost && fromHost && S.room.mode !== 'race') applyMobs(d.mo.slice(0, 300), st);
            if (Array.isArray(d.mm) && !S.isHost && fromHost && S.room.mode !== 'race') applyMapMovers(d.mm.slice(0, 150));
        };

        // ------------------------------------------------------------------ seed / start / level lockstep
        const seedEl = () => document.getElementById('seed');
        function getSeed() { const e = seedEl(); return String((e && e.value.trim()) || (e && e.placeholder) || Math.initialSeed || ''); }
        function setSeed(s) {
            s = String(s == null ? '' : s);
            const e = seedEl(); if (e) e.value = s;
            Math.initialSeed = s;
            if (typeof Math.hash === 'function') Math.seed = Math.abs(Math.hash(s));
        }
        function rollHostSeed() {
            // Roll once on the session host; this value is broadcast and reused by every client.
            try {
                const a = new Uint32Array(1);
                if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
                    window.crypto.getRandomValues(a); return String(a[0]);
                }
            } catch (e) { }
            const stamp = Date.now().toString(36) + ':' + (performance.now() * 1000 | 0).toString(36) + ':' + S.id;
            return String(Math.abs(typeof Math.hash === 'function' ? Math.hash(stamp) : stamp.split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0)));
        }
        // ------------------------------------------------------------------ elimination, spectating and revival
        // A player who "dies" while others are still alive is ELIMINATED instead of ending the run for everybody:
        // they stay connected, keep every weapon/tech/field/pickup (we never run n-gon's real death code, which would wipe the
        // run), cannot be hurt or hurt anyone, and spectate a living teammate. When the host's next level begins, the host
        // revives them (message 'rev'); each player is revived at most once per level. The run only really ends when the last
        // living player dies, then everybody's normal n-gon death runs.
        function livingOthers() {
            const r = [];
            for (const p of S.peers.values()) if (p.ev && p.ev.open && p.hello && p.alive && !p.dead) r.push(p);
            return r;
        }
        function canEliminate() {
            if (S.forceDeath || S.dead || !S.together || !S.inGame || S.solo || S.loading || !hasPeers()) return false;
            if (typeof levelEditor !== 'undefined' && levelEditor && levelEditor.isActive) return false;
            if (simulation.isTraining || !m.alive) return false;
            if (tech.isImmortal || (tech.isEigenstate && m.eigen && m.eigen.deathCount === 0)) return false;   // n-gon's own second chances run first
            return livingOthers().length > 0;
        }
        function wrapDeath() {
            wrapFn(m, 'death', 'm.death', orig => function () {
                const mod = MPM();
                if (mod && typeof mod.onLocalDeath === 'function') return mod.onLocalDeath(orig, arguments);
                if (S.dead && !S.forceDeath) return undefined;
                if (!S.forceDeath && !S.dead && S.inGame && !S.solo && hasPeers() && !simulation.isTraining && (S.loading || simulation.clearNow || (S.lvGraceUntil && now() < S.lvGraceUntil))) {
                    S.lvSaved = (S.lvSaved || 0) + 1;
                    try { if (m.health <= 0) { m.health = Math.max(0.05, m.maxHealth * 0.25); m.displayHealth(); } } catch (e) { }
                    return undefined;
                }
                let elim = false;
                try { elim = canEliminate(); } catch (e) { elim = false; }
                if (elim) { eliminate(); return undefined; }
                if (S.dead) { S.dead = false; }
                return orig.apply(this, arguments);
            });
            wrapFn(m, 'takeDamage', 'm.takeDamage', orig => function () { if (S.dead || S.downed) return undefined; if (S.inGame && !S.solo && !S.dead && hasPeers() && (S.loading || simulation.clearNow)) return undefined; return orig.apply(this, arguments); });
            // an eliminated player cannot advance the level by standing in the exit
            wrapFn(level, 'nextLevel', 'level.nextLevel', orig => function () {
                if (S.dead && !S.applying && !S.remotePending && !S.forceDeath && !S.hostAction) return undefined;
                if (S.room.mode === 'race') { S.forceLocalNext = false; return orig.apply(this, arguments); }
                if (!S.applying && !S.remotePending && !S.forceLocalNext && !S.hostAction && !S.forceDeath && S.together && S.inGame && !S.solo && !S.starting && !S.loading
                    && hasPeers() && !simulation.isTraining && !simulation.clearNow && !(typeof levelEditor !== 'undefined' && levelEditor && levelEditor.isActive) && livingOthers().length) {
                    exitReached();
                    return undefined;
                }
                if (!S.isHost && !S.applying && !S.remotePending && !S.forceLocalNext && S.together && S.inGame && !S.solo && !S.starting && hasPeers()
                    && S.hostId && S.peers.has(S.hostId) && !simulation.isTraining) {
                    requestNextLevel();
                    return undefined;
                }
                S.forceLocalNext = false;
                return orig.apply(this, arguments);
            });
        }
        function requestNextLevel() {
            const lc0 = LC();
            if (S.lvlReqLc === lc0 && now() - S.lvlReqAt < 1500) return;          // the exit fires every frame while we stand in it
            S.lvlReqLc = lc0; S.lvlReqAt = now();
            sendEv({ t: 'lvlReq', lc: lc0 }, S.hostId);
            // if the host never answers (it vanished without the connection closing) do not leave everybody stuck at the exit
            setTimeout(() => {
                if (LC() !== lc0 || S.isHost || !S.inGame || S.solo || S.loading || simulation.clearNow) return;
                const hp = S.peers.get(S.hostId);
                if (hp && now() - (hp.seenAt || 0) < 4000) { S.lvlReqLc = -1; return; }   // host is alive, just busy: the next exit frame asks again
                S.forceLocalNext = true;
                try { level.nextLevel(); } catch (e) { S.forceLocalNext = false; }
            }, 7000);
        }
        // ---- v11: everybody must be in the exit to leave the level
        // S.exitDone = I charged the exit and I am still inside it.  p.ex = the same for another player.  The HOST decides when all living players are in.
        function insideExit() {
            try {
                const e = level.exit, p = player.position;
                return !!(e && Number.isFinite(e.x) && Number.isFinite(e.y) && p.x > e.x && p.x < e.x + 100 && p.y > e.y - 250 && p.y < e.y + 35 && !level.isFlipping);
            } catch (er) { return false; }
        }
        function setExitDone(v) {
            v = !!v; if (S.exitDone === v) return;
            S.exitDone = v; sendEv({ t: 'ex', lc: LC(), on: v ? 1 : 0 });
            exitToast();
            if (S.isHost) exitEval();
        }
        function exitReached() { setExitDone(true); }
        function exitEval() {
            if (!S.isHost || S.solo || !S.inGame || S.loading || simulation.clearNow || S.starting || !S.together || !hasPeers()) return;
            const others = livingOthers();
            if (!others.length && !S.exitDone) return;
            if (!S.dead && !S.exitDone) return;                                   // I am alive and not in the exit yet
            if (!others.every(p => p.ex) || (S.dead && !others.length)) return;   // somebody living is still on their way
            S.hostAction = true;
            try { level.nextLevel(); } catch (e) { console.warn('[MP] level change failed', e); } finally { S.hostAction = false; }
        }
        H.ex = (p, d) => {
            if (!S.peers.has(p.id)) return;
            p.ex = !!d.on && (d.lc | 0) === LC();
            exitToast();
            if (S.isHost) exitEval();
        };
        let exitBox = null, exitDismissed = '';
        function exitToast() {
            try {
                const waitingFor = [], at = [];
                if (S.inGame && !S.solo && !S.loading && hasPeers()) {
                    for (const p of livingOthers()) (p.ex ? at : waitingFor).push(p);
                    if (!S.dead && !S.exitDone) waitingFor.push({ name: 'you', me: true });
                }
                if (!exitBox) {
                    exitBox = document.createElement('div');
                    exitBox.style.cssText = 'position:fixed;left:50%;top:64px;transform:translateX(-50%);z-index:10002;display:none;max-width:min(520px,92vw);padding:10px 14px;background:rgba(24,29,37,.95);color:#fff;border:1px solid #3aa6a0;border-radius:10px;font:14px Arial,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.45)';
                    for (const ev of ['keydown', 'keyup', 'keypress', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'wheel', 'contextmenu', 'click', 'dblclick']) exitBox.addEventListener(ev, e => e.stopPropagation());
                    document.body.appendChild(exitBox);
                }
                const anyAt = at.length > 0 || S.exitDone;
                if (!anyAt || S.dead) { exitBox.style.display = 'none'; return; }
                const key = LC() + ':' + at.map(p => p.id).join(',') + ':' + (S.exitDone ? 1 : 0) + ':' + waitingFor.map(p => p.id || 'me').join(',');
                if (exitBox._key === key) return;
                exitBox._key = key; exitBox.textContent = '';
                const mk = (t, parent, css) => { const e = document.createElement(t); if (css) e.style.cssText = css; (parent || exitBox).appendChild(e); return e; };
                if (S.exitDone) {
                    mk('div').textContent = waitingFor.length ? 'You are in the exit. Waiting for: ' + waitingFor.map(p => p.name).join(', ') : 'Everyone is in the exit...';
                } else {
                    mk('div').textContent = at.map(p => p.name).join(', ') + (at.length > 1 ? ' are' : ' is') + ' at the exit. All living players must be in the exit to leave.';
                    if (exitDismissed !== LC() + ':' + at.map(p => p.id).join(',')) {
                        const row = mk('div', null, 'display:flex;gap:8px;margin-top:8px');
                        const b1 = mk('button', row, 'flex:1;padding:6px 10px;border-radius:6px;border:1px solid #68778b;background:#2d7f7a;color:#fff;cursor:pointer');
                        b1.textContent = 'Teleport to ' + at[0].name;
                        b1.onclick = () => teleportToExit(at[0]);
                        const b2 = mk('button', row, 'padding:6px 10px;border-radius:6px;border:1px solid #68778b;background:#394657;color:#fff;cursor:pointer');
                        b2.textContent = 'Dismiss';
                        b2.onclick = () => { exitDismissed = LC() + ':' + at.map(p => p.id).join(','); exitBox._key = null; exitToast(); };
                    }
                }
                exitBox.style.display = 'block';
            } catch (e) { }
        }
        function teleportToExit(p) {
            try {
                const c = p && (p.cur || (p.buf && p.buf.length ? p.buf[p.buf.length - 1] : null));
                if (!c || !Number.isFinite(c.x) || !Number.isFinite(c.y) || p.lc !== LC() || S.dead) return;
                Matter.Body.setPosition(player, { x: c.x, y: c.y }); Matter.Body.setVelocity(player, { x: 0, y: 0 });
                m.pos.x = c.x; m.pos.y = c.y;
                if (m.immuneCycle < m.cycle + 60) m.immuneCycle = m.cycle + 60;
                say('teleported to ' + p.name);
                exitDismissed = LC() + ':' + p.id;
            } catch (e) { console.warn('[MP] teleport', e); }
        }
        function exitTick() {
            if (S.exitDone && (S.dead || !insideExit())) setExitDone(false);
            const sig = livingOthers().map(p => p.id + (p.ex ? '1' : '0')).join(',') + (S.exitDone ? 'm' : '') + LC();
            if (sig !== S._exSig) { S._exSig = sig; exitToast(); }
            if (S.isHost && (S.exitDone || livingOthers().some(p => p.ex))) exitEval();
        }
        function eliminate() {
            S.dead = true; S.deadLc = LC(); S.deadAt = now(); S.revAuth = Math.min(S.revAuth, S.deadLc);
            if (S.reviveTimer) { clearTimeout(S.reviveTimer); S.reviveTimer = null; }
            try { m.drop(); } catch (e) { }
            m.health = 0.001; try { m.displayHealth(); } catch (e) { }
            m.immuneCycle = m.cycle + 1e9;
            try { input.fire = false; input.field = false; input.pickup = false; } catch (e) { }
            ui.banner('ELIMINATED — spectating. You come back at the start of the next level with everything you had.');
            say('you were eliminated — you will be revived when the next level begins');
            sendEv({ t: 'dead', lc: LC() });
        }
        function resetDead() {
            if (S.reviveTimer) { clearTimeout(S.reviveTimer); S.reviveTimer = null; }
            S.dead = false; S.deadLc = -1; S.revivedLc = -1; S.revAuth = -1; S.forceDeath = false;
            try { ui.banner(null); } catch (e) { }
        }
        function revive() {
            if (!S.dead) return;
            S.dead = false; S.revivedLc = LC();
            if (S.reviveTimer) { clearTimeout(S.reviveTimer); S.reviveTimer = null; }
            // nothing else is touched: weapons, techs, field, field upgrades, pickups and research stay as they were
            try { m.health = m.maxHealth; if (typeof m.maxEnergy === 'number') m.energy = Math.max(m.energy || 0, m.maxEnergy); m.displayHealth(); } catch (e) { }
            m.immuneCycle = m.cycle + 180;                                      // 2.5 s of grace
            // valid spawn: use the level's spawn point if the current position is missing, not finite or inside the map
            try {
                const bad = !m.pos || !Number.isFinite(m.pos.x) || !Number.isFinite(m.pos.y) || (typeof m.isInsideMap === 'function' && m.isInsideMap());
                if (bad && m.spawnPos && Number.isFinite(m.spawnPos.x) && Number.isFinite(m.spawnPos.y)) {
                    Matter.Body.setPosition(player, { x: m.spawnPos.x, y: m.spawnPos.y });
                    m.pos.x = m.spawnPos.x; m.pos.y = m.spawnPos.y;
                }
                Matter.Body.setVelocity(player, { x: 0, y: 0 });
            } catch (e) { }
            ui.banner(null);
            say('you were revived');
            sendEv({ t: 'revived', lc: LC() });
        }
        function tryRevive() {
            if (!S.dead || S.loading || !S.inGame) return;
            if (S.revivedLc === LC()) return;                                    // never twice for the same level
            if (LC() > S.deadLc && S.revAuth >= LC()) revive();
        }
        // runs after every level is built
        function reviveCheck() {
            if (S.solo || !S.together) { if (S.dead) resetDead(); return; }
            const lc = LC();
            if (S.isHost) {
                // authority: the host decides who comes back (itself and every peer that reported being eliminated on an older level)
                const ids = [];
                if (S.dead && lc > S.deadLc) { S.revAuth = Math.max(S.revAuth, lc); ids.push(S.id); }
                for (const p of S.peers.values()) if (p.dead) ids.push(p.id);
                tryRevive();
                if (ids.length && hasPeers()) sendEv({ t: 'rev', lc, ids });
                for (const p of S.peers.values()) if (p.dead && p.ev && p.ev.open) p.dead = false;   // optimistic; the peer's next state packet confirms
            } else if (S.dead && lc > S.deadLc) {
                tryRevive();
                // fallback when the host's message never arrives (host left, packet lost): revive locally after a short wait
                if (S.dead && !S.reviveTimer) {
                    const lc0 = lc;
                    S.reviveTimer = setTimeout(() => {
                        S.reviveTimer = null;
                        if (S.dead && LC() === lc0 && S.revivedLc !== lc0) { S.revAuth = Math.max(S.revAuth, lc0); revive(); }
                    }, 3000);
                }
            }
        }
        // each physics step while eliminated: no shooting, follow a living teammate, stay unhurt
        Matter.Events.on(engine, 'beforeUpdate', guard('spectate', () => {
            if (!S.dead) {
                if (S.specMask != null) { try { player.collisionFilter.mask = S.specMask; } catch (e) { } S.specMask = null; }
                return;
            }
            try { input.fire = false; input.field = false; input.pickup = false; } catch (e) { }
            try { if (S.specMask == null) S.specMask = player.collisionFilter.mask; player.collisionFilter.mask = 0; } catch (e) { }   // a spectator does not collide with anything
            m.immuneCycle = m.cycle + 1e9;
            if (m.health > 0.01) m.health = 0.001;
            const mod = MPM();
            const live = (mod && typeof mod.getSpectateTarget === 'function' ? mod.getSpectateTarget() : null) || livingOthers().filter(p => p.cur && Number.isFinite(p.cur.x)).sort((a, b) => a.id < b.id ? -1 : 1)[0];
            if (live) {
                const x = live.cur.x, y = live.cur.y;
                try { simulation.mouse.x = canvas.width2; simulation.mouse.y = canvas.height2; } catch (e) { }   // no look-ahead offset: the camera sits exactly on the spectated player
                Matter.Body.setPosition(player, { x, y }); Matter.Body.setVelocity(player, { x: 0, y: 0 });
                if (m.pos) { m.pos.x = x; m.pos.y = y; }
            }
        }));
        // everyone left alive is gone (they disconnected or died): the run ends for real
        function checkAllDown() {
            if (!S.dead || S.forceDeath || now() - S.deadAt < 1500) return;
            if (livingOthers().length === 0) { S.forceDeath = true; try { m.death(); } finally { S.forceDeath = false; S.dead = false; try { ui.banner(null); } catch (e) { } } }
        }
        // ---- level order: the host's list is authoritative (level pools / local levels may differ per player) ----
        // Local (level editor) levels live in one player's localStorage: ship the ones this run uses so the others can play them (kept in memory only).
        function localLevelData(names) {
            const out = {};
            try {
                if (typeof levelData === 'undefined' || !levelData.store || !Array.isArray(names)) return out;
                for (const n of new Set(names)) if (levelData.store.has(n)) { const d = levelData.store.get(n); if (d && JSON.stringify(d).length < 400000) out[n] = d; }
            } catch (e) { }
            return out;
        }
        function installLocalLevels(ld) {
            try {
                if (!ld || typeof ld !== 'object' || typeof levelData === 'undefined' || !levelData.store) return;
                levelData.store.load();
                let n = 0;
                for (const name of Object.keys(ld).slice(0, 16)) {
                    if (levelData.store.has(name) || typeof level.localMaps !== 'object' || level.maps[name]) continue;     // the guest's own level of that name wins
                    levelData.store.levels[name] = levelData.normalize({ ...ld[name], name });
                    level.localMaps[name] = () => levelData.play(levelData.store.get(name)); n++;
                }
                if (n) console.log('[MP] received ' + n + ' local level(s) from the host');
            } catch (e) { console.warn('[MP] local level install failed', e); }
        }
        function lvInfo() { return { tr: simulation.isTraining ? 1 : 0, ld: localLevelData(level.levels), lv: Array.isArray(level.levels) ? level.levels.slice() : null, fl: !!simulation.isHorizontalFlipped, df: cleanDiff(simulation.difficultyOptions) }; }
        function cleanDiff(o) {
            if (!o || typeof o !== 'object') return null;
            const r = {}; let n = 0;
            for (const k of Object.keys(o)) { const v = o[k]; if (++n > 64) break; if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length < 40)) r[String(k).slice(0, 40)] = v; }
            return r;
        }
        function mapsAvailable(name) {
            try { return [level.maps, level.localMaps, typeof moreLevels === 'undefined' ? null : moreLevels].some(m_ => m_ && Object.prototype.hasOwnProperty.call(m_, name) && typeof m_[name] === 'function'); }
            catch (e) { return true; }
        }
        // make sure every level of the host's route exists here (community levels load lazily); resolves to false if one is missing
        function prepareRoute(lv) {
            if (!Array.isArray(lv)) return Promise.resolve(true);
            const missing = () => lv.filter(n => !mapsAvailable(n));
            if (!missing().length) return Promise.resolve(true);
            const go = (typeof level.loadMoreLevels === 'function') ? Promise.resolve().then(() => level.loadMoreLevels()).catch(() => { }) : Promise.resolve();
            return go.then(() => {
                const m_ = missing();
                if (m_.length) { say('the host\'s level list needs maps you do not have: ' + esc(m_.join(', '))); return false; }
                return true;
            });
        }
        function beginRun(seed, lv, fl, df, exp, tr) {      // join a run started by someone else
            S.forceLv = Array.isArray(lv) ? lv.map(String).slice(0, 64) : null;
            S.forceFlip = typeof fl === 'boolean' ? fl : null;
            S.forceDf = cleanDiff(df); if (S.forceDf) S.hostDf = S.forceDf;
            return prepareRoute(S.forceLv).then(ok => {
                if (!ok) { S.forceLv = null; S.forceFlip = null; }
                if (S.inGame || S.starting) return;
                startLocalGame(seed, exp, tr);
            });
        }
        // level.populateLevels uses plain Math.random for the late "factory/reservoir/interferometer" pick and reads the PER-PLAYER level pool:
        // make the random part deterministic and let the host's list win
        function wrapPopulateLevels() {
            wrapFn(level, 'populateLevels', 'level.populateLevels', orig => function () {
                if (!hasPeers() || !S.together || S.solo || simulation.isTraining) return orig.apply(this, arguments);
                const mod = MPM();
                const customDone = mod && typeof mod.onPopulateLevels === 'function' ? mod.onPopulateLevels() : false;
                if (!customDone) {
                    const realRandom = Math.random, seeded = Math.seededRandom;
                    if (typeof seeded === 'function') Math.random = function () { return seeded(); };
                    try { orig.apply(this, arguments); }
                    finally { Math.random = realRandom; }
                }
                if (S.forceLv && S.forceLv.length) { level.levels = S.forceLv.slice(); }
                if (S.forceFlip !== null) simulation.isHorizontalFlipped = S.forceFlip;
                S.forceLv = null; S.forceFlip = null;
                return undefined;
            });
        }
        function startLocalGame(seed, exp, tr) {
            if (seed != null) {
                S.runSeed = String(seed);
                setSeed(S.runSeed);
            }
            S.applyingDepth = (S.applyingDepth | 0) + 1;
            S.applying = true;
            let asyncWait = false;
            try {
                if (exp && typeof build !== 'undefined' && typeof build.reset === 'function') {
                    const p = openBuildMenu();
                    if (p && typeof p.then === 'function') {
                        asyncWait = true;
                        p.finally(() => {
                            S.applyingDepth = Math.max(0, (S.applyingDepth | 0) - 1);
                            S.applying = S.applyingDepth > 0;
                        });
                    }
                } else if (tr) simulation.startGame(false, true);
                else simulation.startGame();
            }
            catch (e) { console.warn('[MP] could not start game', e); }
            finally {
                if (!asyncWait) {
                    S.applyingDepth = Math.max(0, (S.applyingDepth | 0) - 1);
                    S.applying = S.applyingDepth > 0;
                }
            }
        }
        // n-gon changes level in two phases: level.nextLevel() bumps the counters and sets simulation.clearNow;
        // on the NEXT frame the game runs simulation.clearMap() + level.start(). The map is built in level.start from a seed
        // that depends only on (run seed, level number), so every player gets the same map even if they are paused or busy.
        function syncToLevel(target) {
            if (target > S.catchTarget) S.catchTarget = target;
            if (S.catchRunning) return;
            S.catchRunning = true;
            let guardN = 0;
            const step = () => {
                if (!S.inGame || LC() >= S.catchTarget || ++guardN > 2000) { S.catchRunning = false; return; }
                if (simulation.clearNow || S.loading) { setTimeout(step, 40); return; }   // previous level still being built (or this player is paused)
                S.remotePending = true;                                                   // consumed by the next clearMap
                S.applying = true;
                const wasChoosing = !!simulation.isChoosing;
                adoptHostLevels();
                try { level.nextLevel(); } catch (e) { console.warn('[MP] could not advance level', e); S.catchRunning = false; S.remotePending = false; return; } finally { S.applying = false; }
                if (S.hostOl != null && LC() === S.hostLvLc && level.onLevel !== S.hostOl) level.onLevel = S.hostOl;   // land on exactly the host's level
                // n-gon pauses on an info screen when entering "reactor"/"final". The player who reached the exit already saw it;
                // following players must not be stalled for seconds on it. We are still inside the same task, so no frame ran
                // between the pause and this undo and the game loop's frame chain is intact (do NOT request another frame).
                if (!wasChoosing && simulation.isChoosing && simulation.paused && simulation.clearNow) {
                    simulation.isChoosing = false; simulation.paused = false;
                    try { const cg = document.getElementById('choose-grid'); cg.style.visibility = 'hidden'; cg.style.opacity = '0'; } catch (e) { }
                    try { build.unPauseGrid(); } catch (e) { }
                    try { document.body.style.cursor = 'none'; } catch (e) { }
                }
                if (!simulation.clearNow) S.remotePending = false;
                setTimeout(step, 60);
            };
            step();
        }
        function runCatchup() { if (S.inGame && !S.loading && S.catchTarget > LC() && !S.catchRunning) syncToLevel(S.catchTarget); }

        let pauseSaveGlobal = () => {};
        const onStartPre = guard('startGame.pre', () => {
            S.starting = true; destroyGhosts(); resetSync(); resetDead();
            if (MPM()) MPM().resetMatchState();
            if (!S.applying) S.catchTarget = 0;
            S.catchRunning = false;
            S.loading = true; S.loadingSince = now(); S.inGame = false;
        });
        wrapFn(simulation, 'startGame', 'simulation.startGame', orig => function () {
            // Training (startGame(false, true)) and build runs (startGame(true)) with no peers are private solo runs.
            const isBuildRun = arguments[0] === true && !arguments[1];
            const isTrain = arguments[1] === true;
            const wasExpSel = !!S.expSel;
            const isGuestExpReset = isBuildRun && wasExpSel && hasPeers() && !S.isHost;
            if (isTrain && hasPeers() && !S.applying && !S.isHost) {         // training together: only the host starts it
                try { ui.banner('Only the host can start training.'); setTimeout(() => ui.banner(null), 2500); } catch (e) { }
                return;
            }
            if (((isTrain && !hasPeers()) || (arguments[0] === true && !hasPeers())) && !S.applying) {   // training (and a build run with nobody connected) stays private; a build run with peers is shared
                S.solo = true; refreshRole();
                S.runSeed = getSeed(); setSeed(S.runSeed);
                onStartPre();
                let r;
                try { r = orig.apply(this, arguments); }
                catch (e) { S.starting = false; throw e; }
                const fin = () => { S.inGame = true; S.loadingSince = now(); S.starting = false; };
                if (r && typeof r.then === 'function') return r.then(v => { fin(); return v; }, e => { S.starting = false; throw e; });
                fin(); return r;
            }
            if (S.solo) { S.solo = false; refreshRole(); }
            const loadingSave = !!S.savePending;             // a checkpoint is being loaded: keep ITS seed, then resync everyone
            if (loadingSave) S.saveStarted = true;
            // A guest asks the lobby leader to start; it never starts a divergent local run (except resetting its own loadout while already in shared Experiment setup).
            if (!S.applying && !isGuestExpReset && hasPeers() && !S.isHost && !loadingSave) {
                try { ui.banner('Only the host can start the run.'); setTimeout(() => ui.banner(null), 2500); } catch (e) { }
                return;
            }
            let announce = false;
            if (!S.applying && !isGuestExpReset) {
                if (loadingSave) S.runSeed = String(Math.initialSeed != null ? Math.initialSeed : getSeed());
                else if (isBuildRun && wasExpSel) {
                    // Host clicked "reset" inside Experiment setup: keep existing shared runSeed and do not wipe guests' builds.
                    if (S.runSeed == null) S.runSeed = rollHostSeed();
                    setSeed(S.runSeed);
                } else {
                    S.runSeed = hasPeers() ? rollHostSeed() : getSeed();
                    setSeed(S.runSeed);
                    announce = hasPeers();
                }
            } else if (S.runSeed == null) {
                S.runSeed = getSeed();
            }
            // these two persist between runs and are NOT reset by n-gon: a player who already played a run would otherwise get
            // a different constraint order than a fresh one
            if (!loadingSave && !simulation.isTraining) { canonConstraints(); }
            onStartPre();
            let restoreDf = null;
            if ((S.applying || isGuestExpReset) && S.forceDf && !simulation.isTraining && typeof localSettings === 'object' && localSettings) {
                const saved = localSettings.difficultyOptions;
                localSettings.difficultyOptions = { ...S.forceDf };                      // startGame reads the player's OWN saved difficulty
                restoreDf = () => { localSettings.difficultyOptions = saved; };
            } else if (isGuestExpReset && S.hostDf && !simulation.isTraining && typeof localSettings === 'object' && localSettings) {
                const saved = localSettings.difficultyOptions;
                localSettings.difficultyOptions = { ...S.hostDf };
                restoreDf = () => { localSettings.difficultyOptions = saved; };
            }
            S.forceDf = null;
            let r;
            try { r = orig.apply(this, arguments); }
            catch (e) { if (restoreDf) restoreDf(); S.starting = false; S.loading = false; throw e; }
            if (restoreDf && !(r && typeof r.then === 'function')) restoreDf();
            const fin = () => {
                if (restoreDf) restoreDf();
                S.inGame = true; S.loadingSince = now(); S.starting = false;
                if (S.runSeed == null) S.runSeed = String(getSeed());
                if (!loadingSave) setSeed(S.runSeed);
                // tell everyone only NOW: populateLevels has run, so the host's level order and flip are known
                if (announce && hasPeers()) {
                    if (isBuildRun) {
                        const tNow = now();
                        for (const p of openPeers()) { p.exp = 'sel'; p.seenAt = tNow; p.hbAt = tNow; }
                    }
                    sendEv({ t: 'start', seed: S.runSeed, exp: isBuildRun ? 1 : 0, tr: isTrain ? 1 : 0, mode: S.room.mode || 'coop', scale: S.room.scaleWithPlayers ? 1 : 0, teams: S.room.teams || {}, settings: S.room.settings, bans: S.room.bans, mcfg: captureModsSafe(), ...lvInfo() });
                    if (isBuildRun) sendExpCfg();
                }
                if (typeof destructibleTerrain !== 'undefined' && typeof destructibleTerrain.setEnabled === 'function') {
                    destructibleTerrain.setEnabled(S.room.settings.destructibleTerrain !== false);
                }
                if (dmView && dmView.syncVisibility) dmView.syncVisibility();
                pauseSaveGlobal();
            };
            // startGame is async (community maps / training load extra levels first): everything after that await runs later
            if (r && typeof r.then === 'function') return r.then(v => { fin(); return v; }, e => { S.starting = false; S.loading = false; throw e; });
            fin();
            return r;
        });
        function canonConstraints() {
            try {
                if (Array.isArray(level.constraint)) level.constraint.sort((a, b) => String(a.description).localeCompare(String(b.description)));
                level.constraintIndex = 0;
            } catch (e) { }
            // spawn.setMobTypeSpawnOrder() seededShuffle()s spawn.tier[1..4] and spawn.bossTier[1..4] IN PLACE, starting from whatever order the
            // previous run left behind. A player who already played a run therefore got different mob types/bosses than a fresh player
            // even with the same seed. Start every shared run from the same (sorted) order, like n-gon's own level editor does.
            try {
                for (const key of ['tier', 'bossTier']) {
                    const lists = spawn[key]; if (!Array.isArray(lists)) continue;
                    for (let i = 1; i < lists.length; i++) if (Array.isArray(lists[i])) lists[i].sort();
                }
                if (Array.isArray(spawn.bossTierIndex)) spawn.bossTierIndex = spawn.bossTierIndex.map(() => 0);
                spawn.mobTypeSpawnIndex = 0;
            } catch (e) { }
        }
        const onClearPre = guard('clearMap.pre', () => {
            destroyGhosts(); resetSync(); S.loading = true; S.loadingSince = now(); S.exitDone = false; exitDismissed = ''; for (const p_ of S.peers.values()) p_.ex = false; try { exitToast(); } catch (e) { }
            for (const q_ of S.peers.values()) { q_.buf = []; q_.bl = null; q_.blAt = 0; q_.cur = null; q_.lastRecvT = 0; }
            if (S.starting) { S.starting = false; }
            else if (S.remotePending) { S.remotePending = false; }                  // level change requested by another player
            else if (S.inGame && S.together && !S.solo && hasPeers() && S.room.mode !== 'race') {              // we changed level: tell everybody
                sendEv({ t: 'lvl', lc: LC(), lv: Array.isArray(level.levels) ? level.levels.slice(0, 64) : null, ol: level.onLevel });
            }
        });
        wrapFn(simulation, 'clearMap', 'simulation.clearMap', orig => function () { onClearPre(); return orig.apply(this, arguments); });
        const onLevelStart = guard('level.start.post', () => { wrapSubway(); S.levelStartCycle = simulation.cycle; S.lvGraceUntil = now() + 1500; try { if (!S.dead && S.inGame && !S.solo && hasPeers() && m.immuneCycle < m.cycle + 90) m.immuneCycle = m.cycle + 90; } catch (e) { } S.inGame = true; S.starting = false; afterLevelLoaded(); if (MPM()) MPM().onLevelStart(); });
        // Build every level from the SAME random numbers on every client:
        //  1. the seed is derived from (run seed, level number), independent of anything else that happened in the run
        //  2. plain Math.random (used by some map generators for sizes, counts and drops) is swapped for the seeded generator
        const hooked = wrapFn(level, 'start', 'level.start', orig => function () {
            S.buildingLevel = true;
            S.buttons = Object.create(null); S.buttonSeq = 0; S.buttonSent.clear(); S.remoteButtons.clear(); S.trgObjs.clear(); S.trgState.clear(); S.trgSent.clear(); S.flipSeq = 0; S.lastFs = 0; S.lastPressCy = undefined;
            const realRandom = Math.random;
            const realSeed = Math.seed;
            const seeded = Math.seededRandom;
            if (S.savePending && S.saveStarted && Math.initialSeed != null) S.runSeed = String(Math.initialSeed);   // checkpoint: the SAVE's seed
            const runSeed = String(S.runSeed != null ? S.runSeed : getSeed());
            const swap = hasPeers() && S.together && !S.solo && typeof seeded === 'function' && typeof Math.hash === 'function';
            if (swap) {
                // Every player starts the level's random stream from the same run-seed/level pair.
                Math.seed = Math.abs(Math.hash(runSeed + '|LEVEL|' + LC()));
                Math.random = function () { return seeded(); };
            }
            // newer n-gon builds can finish level.start() asynchronously (local levels with code), so wait for it
            let finished = false;
            const finish = () => {
                if (finished) return; finished = true;
                Math.random = realRandom;
                if (swap) Math.seed = realSeed;
                S.buildingLevel = false;
                onLevelStart();
            };
            let r;
            try { r = orig.apply(this, arguments); }
            catch (e) { finish(); throw e; }
            if (r && typeof r.then === 'function') return r.then(v => { finish(); return v; }, e => { finish(); throw e; });
            finish();
            return r;
        });
        if (!hooked) console.warn('[MP] level changes will be detected by polling instead');


        // Level-editor triggers (scale, toggle, key cradle, mob-clear, zone): each player used to work out on/off from their OWN player only. The host now decides
        // (counting every player) and everybody copies its answer, like buttons.
        S.trgObjs = new Map(); S.trgState = new Map(); S.trgSent = new Map();
        function trgSend(i, o, to) { sendEv({ t: 'trg', lc: LC(), i, o: o.on, up: o.up, u: o.used }, to); }
        function trgRead(obj) { return { on: obj.isOn === undefined ? undefined : (obj.isOn ? 1 : 0), up: obj.isUp === undefined ? undefined : (obj.isUp ? 1 : 0), used: obj.isUsed === undefined ? undefined : (obj.isUsed ? 1 : 0) }; }
        function trgPublish(obj) {
            if (!S.isHost || S.solo || !hasPeers() || !obj._mpTid) return;
            const st = trgRead(obj), key = st.on + ',' + st.up + ',' + st.used;
            if (S.trgSent.get(obj._mpTid) === key) return;
            S.trgSent.set(obj._mpTid, key); trgSend(obj._mpTid, st);
        }
        function trgApply(obj) {
            const st = S.trgState.get(obj._mpTid); if (!st) return;
            if (st.on !== undefined && obj.isOn !== undefined) obj.isOn = !!st.on;
            if (st.up !== undefined && obj.isUp !== undefined) obj.isUp = !!st.up;
            if (st.used !== undefined && obj.isUsed !== undefined) obj.isUsed = !!st.used;
        }
        function trgRegister(kind, x, y, obj) {
            let id = kind + ':' + Math.round(x) + ':' + Math.round(y), n = 1;
            while (S.trgObjs.has(id) && S.trgObjs.get(id) !== obj) id = kind + ':' + Math.round(x) + ':' + Math.round(y) + '#' + (++n);
            obj._mpTid = id; S.trgObjs.set(id, obj); S.trgSent.delete(id);
            return id;
        }
        function trgWrapQuery(obj, hostExtra) {
            const orig = obj.query; if (typeof orig !== 'function' || orig._mpTrg) return;
            const w = function () {
                if (S.isHost) {
                    const r = withAllPlayersInButtonQuery(() => orig.apply(this, arguments));
                    if (hostExtra) { try { hostExtra(this); } catch (e) { } }
                    trgPublish(this); return r;
                }
                const before = this.isOn;
                const r = orig.apply(this, arguments);
                if (hasPeers() && !S.solo) {
                    // a lever is a physical flap: the host can't feel a guest's push, so the guest reports it and the host moves the flap for everybody
                    if (this.flip && before !== undefined && this.isOn !== before && now() - (this._mpReqAt || 0) > 300 && !S.dead && Math.hypot(m.pos.x - this.flip.position.x, m.pos.y - this.flip.position.y) < 200) {
                        this._mpReqAt = now(); this._mpHoldUntil = now() + 500;
                        sendEv({ t: 'trgReq', lc: LC(), i: this._mpTid, on: this.isOn ? 1 : 0 });
                    }
                    if (now() >= (this._mpHoldUntil || 0)) trgApply(this);
                }
                return r;
            };
            w._mpTrg = true; obj.query = w;
        }
        function trgGhostRects() {
            const out = [];
            if (!S.isHost) return out;
            const hw = (player.bounds.max.x - player.bounds.min.x) / 2, hh = (player.bounds.max.y - player.bounds.min.y) / 2;
            for (const g of ghosts.values()) {
                const pp = S.peers.get(g.gid);
                if (!(g && g.alive && g.position && pp && !pp.dead && !peerPaused(pp))) continue;
                const cy = g.position.y + (Number.isFinite(pp.yOff) ? pp.yOff : 49);
                out.push({ x: g.position.x, y: cy, bounds: { min: { x: g.position.x - hw, y: cy - hh }, max: { x: g.position.x + hw, y: cy + hh } } });
            }
            return out;
        }
        H.trg = (p, d) => {
            if (S.isHost || !isHostPeer(p) || (d.lc | 0) !== LC() || typeof d.i !== 'string' || d.i.length > 40) return;
            S.trgState.set(d.i, { on: d.o, up: d.up, used: d.u });
            const obj = S.trgObjs.get(d.i); if (obj) { obj._mpHoldUntil = 0; trgApply(obj); }
        };
        H.trgReq = (p, d) => {
            if (!S.isHost || (d.lc | 0) !== LC() || typeof d.i !== 'string' || d.i.length > 40) return;
            const o = S.trgObjs.get(d.i); if (!o || !o.flip || !p || p.dead) return;
            const pos = p.cur; if (pos && Math.hypot(pos.x - o.flip.position.x, pos.y - o.flip.position.y) > 500) return;     // only someone standing at the lever can flip it
            const lim = d.on ? (0.25 - 0.5) * Math.PI + 0.02 : (-0.25 - 0.5) * Math.PI - 0.02;
            Matter.Body.setAngle(o.flip, lim); Matter.Body.setAngularVelocity(o.flip, 0);     // the lever's own query() then flips isOn and the host publishes it
        };
        H.trgs = (p, d) => {
            if (S.isHost || !isHostPeer(p) || (d.lc | 0) !== LC() || !Array.isArray(d.l)) return;
            for (const e of d.l.slice(0, 300)) { if (Array.isArray(e) && typeof e[0] === 'string') { S.trgState.set(e[0], { on: e[1], up: e[2], used: e[3] }); const o = S.trgObjs.get(e[0]); if (o) trgApply(o); } }
        };
        function sendTriggerSnapshot(to) {
            if (!S.isHost || S.solo || !hasPeers() || !S.trgObjs.size) return;
            const l = []; for (const [i, o] of S.trgObjs) { const st = trgRead(o); l.push([i, st.on, st.up, st.used]); }
            sendEv({ t: 'trgs', lc: LC(), l }, to);
        }
        function wrapTriggers() {
            if (typeof level === 'undefined') return;
            wrapFn(level, 'scale', 'level.scale', orig => function (x, y, width = 189, mass = 6) {
                const sc = orig.apply(this, arguments); if (!sc) return sc;
                trgRegister('scale', x, y, sc);
                const top = { min: { x: x + 2, y: y - 21 }, max: { x: x + width, y: y - 20 } };
                trgWrapQuery(sc, self => {                         // other players' weight counts too
                    if (self.isOn) return;
                    let load = self.load;
                    for (const g of trgGhostRects()) if (g.bounds.max.x > top.min.x && g.bounds.min.x < top.max.x && g.bounds.max.y > top.min.y && g.bounds.min.y < top.max.y) load += player.mass;
                    self.load = load; self.isOn = load >= mass;
                });
                return sc;
            });
            for (const [name, kind] of [['toggle', 'toggle'], ['keyButton', 'key'], ['cleared', 'clear']]) {
                if (typeof level[name] !== 'function') continue;
                wrapFn(level, name, 'level.' + name, orig => function (x, y) {
                    const o = orig.apply(this, arguments); if (!o) return o;
                    trgRegister(kind, x, y, o); trgWrapQuery(o, null);
                    return o;
                });
            }
            // editor zones: the element's custom() decides isOn
            try {
                const T = typeof levelElements !== 'undefined' && levelElements.types && levelElements.types.zone;
                if (T && typeof T.build === 'function' && !T.build._mpTrg) {
                    const ob = T.build;
                    T.build = function (el) {
                        const r = ob.apply(this, arguments);
                        try {
                            if (r && r.zone && typeof r.custom === 'function') {
                                const z = r.zone, id = trgRegister('zone', el.x, el.y, z), oc = r.custom;
                                r.custom = function () {
                                    if (S.isHost) {
                                        withAllPlayersInButtonQuery(() => oc.apply(this, arguments));
                                        if (!z.isOn && el.who === 'player' && el.circle) for (const g of trgGhostRects()) if (Math.hypot(g.x - z.x, g.y - z.y) < z.radius) { z.isOn = true; break; }
                                        trgPublish(z); return;
                                    }
                                    oc.apply(this, arguments);
                                    if (hasPeers() && !S.solo) trgApply(z);
                                };
                            }
                        } catch (e) { }
                        return r;
                    };
                    T.build._mpTrg = true;
                }
            } catch (e) { console.warn('[MP] zone wrap failed', e); }
        }

        function wrapWorldElements() {
            if (typeof level === 'undefined') return;
            if (typeof level.hazard === 'function') {
                wrapFn(level, 'hazard', 'level.hazard', orig => function () {
                    const hz = orig.apply(this, arguments);
                    if (!hz) return hz;
                    const idx = S.hazards.length;
                    hz._mpHzId = idx;
                    S.hazards.push(hz);
                    if (typeof hz.level === 'function' && !hz.level._mpHz) {
                        const origLvl = hz.level;
                        const w = function () {
                            if (!S.isHost && hasPeers() && !S.solo && this._mpSynced) return;
                            return origLvl.apply(this, arguments);
                        };
                        w._mpHz = true;
                        hz.level = w;
                    }
                    return hz;
                });
            }
            if (typeof level.doorMap === 'function') {
                wrapFn(level, 'doorMap', 'level.doorMap', orig => function () {
                    const dr = orig.apply(this, arguments);
                    if (!dr) return dr;
                    dr._mpDoorId = S.doors.length;
                    S.doors.push(dr);
                    return dr;
                });
            }
            if (typeof level.breakable === 'function') {
                wrapFn(level, 'breakable', 'level.breakable', orig => function () {
                    const br = orig.apply(this, arguments);
                    if (!br) return br;
                    br._mpBrId = S.breakables.length;
                    S.breakables.push(br);
                    return br;
                });
            }
            if (typeof destructibleTerrain !== 'undefined') {
                destructibleTerrain.setListeners({
                    onBreak(tileId, remainingMs, cx, cy) {
                        if (!S.inGame || S.solo || !hasPeers()) return;
                        if (Number.isFinite(cx) && Number.isFinite(cy)) {
                            tileOpsQ.push(['b', tileId, remainingMs, cx, cy]);
                        } else {
                            tileOpsQ.push(['b', tileId, remainingMs]);
                        }
                    },
                    onRestore(tileId, cx, cy) {
                        if (!S.inGame || S.solo || !hasPeers() || !S.isHost) return;
                        if (Number.isFinite(cx) && Number.isFinite(cy)) {
                            tileOpsQ.push(['r', tileId, cx, cy]);
                        } else {
                            tileOpsQ.push(['r', tileId]);
                        }
                    },
                    onBlockBreak(bd, origin, impulseMag) {
                        if (!bd || bd._nid === undefined) return;
                        bd._gone = true;
                        bodyMap.delete(bd._nid);
                        if (!S.inGame || S.solo || !hasPeers()) return;
                        const ox = origin && Number.isFinite(origin.x) ? Math.round(origin.x) : Math.round(bd.position.x);
                        const oy = origin && Number.isFinite(origin.y) ? Math.round(origin.y) : Math.round(bd.position.y);
                        opsQ.push(['b', bd._nid, ox, oy, Math.round(impulseMag || 9)]);
                    },
                    onCrack(tileId, cx, cy, hx, hy, dmg, hpRatio, seed) {
                        if (!S.inGame || S.solo || !hasPeers()) return;
                        if (tileOpsQ.length < 96) {
                            tileOpsQ.push(['c', tileId, Math.round(cx), Math.round(cy), Math.round(hx), Math.round(hy), Math.round((Number(dmg) || 1) * 100) / 100, Math.round((Number(hpRatio) || 0.7) * 100) / 100, seed | 0]);
                        }
                    },
                    onBlockCrack(bd, hx, hy, dmg, hpRatio, seed) {
                        if (!bd || bd._nid === undefined || !S.inGame || S.solo || !hasPeers()) return;
                        if (opsQ.length < 96) {
                            opsQ.push(['k', bd._nid, Math.round(hx), Math.round(hy), Math.round((Number(dmg) || 1) * 100) / 100, Math.round((Number(hpRatio) || 0.7) * 100) / 100, seed | 0]);
                        }
                    }
                });
            }
        }
        function collectWorldState() {
            const hz = [];
            for (let i = 0; i < S.hazards.length; i++) {
                const h = S.hazards[i];
                if (!h || !h.min) continue;
                hz.push([i, h.isOn ? 1 : 0, Math.round(h.min.y * 10) / 10, Math.round(h.height * 10) / 10, Math.round(h.max.y * 10) / 10]);
            }
            const dr = [];
            for (let i = 0; i < S.doors.length; i++) {
                const d = S.doors[i];
                if (!d || !d.position) continue;
                dr.push([i, d.isClosing ? 1 : 0, Math.round(d.position.y * 10) / 10]);
            }
            const br = [];
            for (let i = 0; i < S.breakables.length; i++) {
                const bObj = S.breakables[i];
                if (!bObj) continue;
                br.push([i, bObj.isBroken ? 1 : 0, Math.round((bObj.health || 0) * 100) / 100]);
            }
            return { hz, dr, br };
        }
        function sendWorldSnapshot(to) {
            if (!S.isHost || S.solo || !S.inGame || !hasPeers()) return;
            const st = collectWorldState();
            const pkt = {
                t: 'wfull', lc: LC(),
                hz: st.hz, dr: st.dr, br: st.br,
                puGone: [...S.puGone],
                tiles: typeof destructibleTerrain !== 'undefined' ? destructibleTerrain.exportBrokenState() : [],
                tileCracks: typeof destructibleTerrain !== 'undefined' && typeof destructibleTerrain.exportCrackState === 'function' ? destructibleTerrain.exportCrackState() : [],
                teams: S.room.teams || {},
                settings: S.room.settings,
                bans: S.room.bans,
                ms: (MPM() && typeof MPM().exportSyncState === 'function') ? MPM().exportSyncState() : null,
            };
            sendEv(pkt, to);
        }
        function sendWorldDelta() {
            if (!S.isHost || S.solo || !S.inGame || !hasPeers()) return;
            const st = collectWorldState();
            const pkt = { t: 'wdelta', lc: LC() };
            let dirty = false;
            const hzD = [];
            for (const row of st.hz) {
                const prev = S.hazardSent[row[0]];
                if (!prev || prev[1] !== row[1] || Math.abs(prev[2] - row[2]) > 0.5 || Math.abs(prev[3] - row[3]) > 0.5) {
                    hzD.push(row); S.hazardSent[row[0]] = row;
                }
            }
            if (hzD.length) { pkt.hz = hzD; dirty = true; }
            const drD = [];
            for (const row of st.dr) {
                const prev = S.doorSent[row[0]];
                if (!prev || prev[1] !== row[1] || Math.abs(prev[2] - row[2]) > 0.5) {
                    drD.push(row); S.doorSent[row[0]] = row;
                }
            }
            if (drD.length) { pkt.dr = drD; dirty = true; }
            const brD = [];
            for (const row of st.br) {
                const prev = S.breakableSent[row[0]];
                if (!prev || prev[1] !== row[1] || Math.abs(prev[2] - row[2]) > 0.05) {
                    brD.push(row); S.breakableSent[row[0]] = row;
                }
            }
            if (brD.length) { pkt.br = brD; dirty = true; }
            if (dirty) sendEv(pkt);
        }
        function applyWorldSnapshot(d) {
            if (!d || typeof d !== 'object') return;
            if (Array.isArray(d.hz)) {
                for (const row of d.hz) {
                    if (!Array.isArray(row) || row.length < 5) continue;
                    const h = S.hazards[row[0]];
                    if (!h || !h.min || !h.max) continue;
                    h._mpSynced = true;
                    h.isOn = !!row[1];
                    h.min.y = Number(row[2]);
                    h.height = Math.max(0, Number(row[3]));
                    h.max.y = Number(row[4]);
                }
            }
            if (Array.isArray(d.dr)) {
                for (const row of d.dr) {
                    if (!Array.isArray(row) || row.length < 3) continue;
                    const dr = S.doors[row[0]];
                    if (!dr) continue;
                    dr.isClosing = !!row[1];
                    if (typeof dr.moveTo === 'function' && Number.isFinite(row[2])) dr.moveTo(row[2]);
                }
            }
            if (Array.isArray(d.br)) {
                for (const row of d.br) {
                    if (!Array.isArray(row) || row.length < 3) continue;
                    const br = S.breakables[row[0]];
                    if (!br) continue;
                    br.health = Number(row[2]);
                    if (row[1] && !br.isBroken && typeof br.shatter === 'function') br.shatter();
                }
            }
            if (Array.isArray(d.puGone)) {
                for (const pid of d.puGone) {
                    if (typeof pid !== 'string') continue;
                    S.puGone.add(pid);
                    const pu = puMap.get(pid);
                    if (pu) {
                        puMap.delete(pid);
                        try { Composite.remove(engine.world, pu); } catch (e) { }
                        const idx = powerUp.indexOf(pu);
                        if (idx !== -1) powerUp.splice(idx, 1);
                    }
                }
            }
            if (Array.isArray(d.tiles) && typeof destructibleTerrain !== 'undefined') {
                destructibleTerrain.applyBrokenState(d.tiles);
            }
            if (Array.isArray(d.tileCracks) && typeof destructibleTerrain !== 'undefined' && typeof destructibleTerrain.applyCrackState === 'function') {
                destructibleTerrain.applyCrackState(d.tileCracks);
            }
            if (d.teams && typeof d.teams === 'object') {
                S.room.teams = d.teams;
                if (S.id && d.teams[S.id]) S.team = d.teams[S.id];
            }
            if (d.settings || d.bans) applyRoomSettingsAndBans(d.settings, d.bans);
            if (d.ms && MPM() && typeof MPM().applySyncState === 'function') {
                MPM().applySyncState(d.ms);
            }
        }

        function sendButtonSnapshot(to) {
            sendTriggerSnapshot(to);
            if (!S.isHost || !S.inGame || S.solo || !hasPeers()) return;
            const list = [];
            for (const i of Object.keys(S.buttons)) {
                const b = S.buttons[i]; if (b) list.push([i, !!b.isUp]);
            }
            sendEv({ t: 'btns', lc: LC(), cy: simulation.cycle, l: list }, to);
        }
        function publishButtonState(button) {
            if (!S.isHost || S.solo || !hasPeers() || !button || typeof button._mpButtonId !== 'string') return;
            const i = button._mpButtonId, up = !!button.isUp;
            if (S.buttonSent.get(i) === up) return;
            S.buttonSent.set(i, up);
            let fs;
            if (level.isVerticalFLipLevel) {                  // one serial per flip press: a press is only possible while no flip is running, so presses are >30 cycles apart
                if (!up && simulation.cycle - (S.lastPressCy === undefined ? -1e9 : S.lastPressCy) > 30) { S.flipSeq = (S.flipSeq | 0) + 1; S.lastPressCy = simulation.cycle; }
                fs = S.flipSeq | 0;
            }
            sendEv({ t: 'btn', lc: LC(), cy: simulation.cycle, i, up, fl: level.isVerticalFLipLevel ? (level.isFlipped ? 1 : 0) : undefined, fs });
        }
        function withAllPlayersInButtonQuery(fn) {
            if (!S.isHost || !ghosts.size) return fn();
            const region = Matter.Query.region;
            Matter.Query.region = function (bodies, bounds) {
                if (Array.isArray(bodies) && bodies.length === 1 && bodies[0] === player) {
                    const all = [player];
                    // paused players are standing still and can't press buttons on purpose
                    const hw = (player.bounds.max.x - player.bounds.min.x) / 2, hh = (player.bounds.max.y - player.bounds.min.y) / 2;   // a remote player is as big as a real one (the ghost circle is smaller and would miss buttons)
                    for (const g of ghosts.values()) {
                        const pp = S.peers.get(g.gid);
                        if (!(g && g.alive && g.position && pp && !pp.dead && !peerPaused(pp))) continue;
                        const cy = g.position.y + (Number.isFinite(pp.yOff) ? pp.yOff : 49);                // the ghost sits at m.pos; the real body centre is yOff lower
                        all.push({ bounds: { min: { x: g.position.x - hw, y: cy - hh }, max: { x: g.position.x + hw, y: cy + hh } }, position: { x: g.position.x, y: cy } });
                    }
                    return region.call(this, all, bounds);
                }
                return region.apply(this, arguments);
            };
            try { return fn(); } finally { Matter.Query.region = region; }
        }
        function wrapButtons() {
            wrapFn(level, 'button', 'level.button', orig => function () {
                const button = orig.apply(this, arguments);
                // Identified by position, not creation order: levels that rebuild themselves in place (gravitron's flip) create buttons at times that
                // differ between clients, which used to shift every later id.
                const id = (button && button.min && Number.isFinite(button.min.x)) ? Math.round(button.min.x) + ':' + Math.round(button.min.y) : 'n' + (S.buttonSeq++);
                button._mpButtonId = id;
                if (S.buttons[id] && S.buttons[id] !== button) S.remoteButtons.delete(id);
                if (S.buttons[id] !== button) S.buttonSent.delete(id);   // the level rebuilt this button: forget the old object's state
                S.buttons[id] = button;
                for (const method of ['query', 'queryRemove', 'queryPlayer']) {
                    const original = button[method];
                    if (typeof original !== 'function' || original._mpButtonWrapped) continue;
                    const wrapped = function () {
                        if (S.isHost) {
                            const result = withAllPlayersInButtonQuery(() => original.apply(this, arguments));
                            if (this._mpPeerDown && this._mpPeerDown.size) {
                                const tNow = now();
                                let anyPeerDown = false;
                                for (const [pid, ts] of this._mpPeerDown) {
                                    const pp = S.peers.get(pid);
                                    if (!pp || pp.dead || tNow - ts > 650) this._mpPeerDown.delete(pid);
                                    else anyPeerDown = true;
                                }
                                if (anyPeerDown) this.isUp = false;
                            }
                            publishButtonState(this);
                            return result;
                        }
                        if (hasPeers() && !S.solo && !S.loading) {
                            let localDown = false;
                            try {
                                if (!S.dead && player && Matter.Query.region([player], this).length > 0) localDown = true;
                                else if (method !== 'queryPlayer' && Array.isArray(body)) {
                                    for (let bi = 0; bi < body.length; bi++) {
                                        const bd = body[bi];
                                        if (bd && bd._owner === S.id && bd.bounds && Matter.Bounds.overlaps(bd.bounds, this)) { localDown = true; break; }
                                    }
                                }
                            } catch (e) { }
                            const tNow = now();
                            if (localDown !== !!this._mpPeerReqDown || (localDown && tNow - (this._mpPeerReqAt || 0) > 180)) {
                                this._mpPeerReqDown = localDown;
                                this._mpPeerReqAt = tNow;
                                if (S.hostId) sendEv({ t: 'btnReq', lc: LC(), i: id, down: localDown ? 1 : 0 }, S.hostId);
                            }
                        }
                        const state = S.remoteButtons.get(id);
                        if (this._mpPending) {
                            this._mpPending = false;
                            if (now() - (this._mpPendingAt || 0) < 700) {                    // a press that is still fresh: the level reacts to it exactly once
                                for (const k in S.buttons) if (S.buttons[k]) S.buttons[k]._mpPending = false;      // the other buttons of the same press (floor + ceiling pair) are the same press
                                if (this._mpFl !== undefined && level.isVerticalFLipLevel) {         // take the host's side of the flip, whatever this client thought
                                    level.isFlipped = !!this._mpFl; simulation.isInvertedVertical = !!this._mpFl;
                                }
                                this.isUp = false; return undefined;
                            }
                        }
                        // gravity-flip levels: a flip is ONLY triggered by a fresh press event (above). Copying the host's "still held down" state made the
                        // level flip again by itself the moment the animation ended, so those buttons stay up here.
                        if (level.isVerticalFLipLevel) this.isUp = true;
                        else if (state) this.isUp = state.up;
                        return undefined;
                    };
                    wrapped._mpButtonWrapped = true;
                    button[method] = wrapped;
                }
                return button;
            });
        }
        function frameRandom(key) {
            const text = String(S.runSeed || getSeed()) + '|' + LC() + '|' + simulation.cycle + '|' + key;
            let x = 2166136261;
            for (let i = 0; i < text.length; i++) { x ^= text.charCodeAt(i); x = Math.imul(x, 16777619); }
            return function () {
                x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
                return (x >>> 0) / 4294967296;
            };
        }
        // level.custom / level.customTopLayer are REASSIGNED by every level, so wrap them through an accessor
        function wrapLevelFrameRandom() {
            for (const key of ['custom', 'customTopLayer']) {
                try {
                    const wrap = f => {
                        if (typeof f !== 'function' || f._mpw) return f;
                        const w = function () {
                            if (!hasPeers() || !S.together || !S.inGame || S.solo || S.runSeed == null) return f.apply(this, arguments);
                            const realRandom = Math.random;
                            Math.random = frameRandom(key);
                            try { return f.apply(this, arguments); }
                            finally { Math.random = realRandom; }
                        };
                        w._mpw = true; return w;
                    };
                    let val = wrap(level[key]);
                    Object.defineProperty(level, key, { configurable: true, enumerable: true, get() { return val; }, set(v) { val = wrap(v); } });
                } catch (e) { console.warn('[MP] could not wrap level.' + key, e); }
            }
        }
        // ---- generic sync of moving / destroyed level geometry (works whatever level-elements API builds it) ----
        function assignMapIds() {
            S.mapIds = new Map(); S.mapSent = new Map(); S.mapBase = new Map();
            if (typeof map === 'undefined' || !Array.isArray(map)) return;
            let i = 0;
            for (const bd of map) {
                // Static destructible terrain tiles delta-sync via tileOpsQ/exportBrokenState; tracking thousands of tiles stalls round start and every tick.
                if (!bd || !bd.position || bd.tileId) continue;
                if (bd._mid === undefined) bd._mid = 'M' + LC() + '_' + i;
                i++;
                S.mapIds.set(bd._mid, bd);
                S.mapBase.set(bd._mid, [q(bd.position.x, 10), q(bd.position.y, 10), q(bd.angle, 1000)]);
                S.mapSent.set(bd._mid, S.mapBase.get(bd._mid));
            }
        }
        function sendMapSnapshot(to) {
            if (!S.isHost || S.solo || !S.mapIds || !S.mapIds.size) return;
            const entries = [];
            for (const [id, bd] of S.mapIds) {
                if (!bd || !bd.position || !finiteBody(bd)) continue;
                entries.push([id, q(bd.position.x, 10), q(bd.position.y, 10), q(bd.angle, 1000)]);
            }
            // Keep individual reliable event packets small enough for PeerJS data channels.
            for (let i = 0; i < entries.length; i += 100) {
                sendEv({ t: 'maps', lc: LC(), l: entries.slice(i, i + 100) }, to);
            }
        }
        function sendBodySnapshot(to) {
            if (!S.isHost || S.solo) return;
            const entries = [];
            for (const [id, bd] of bodyMap) {
                if (!bd || bd._gone || !id.startsWith('D' + LC() + '_') || !finiteBody(bd) || !Array.isArray(bd.vertices)) continue;
                try { entries.push([descBody(bd), typeof bd._owner === 'string' ? bd._owner : null]); }
                catch (e) { /* skip bodies that cannot be serialized safely */ }
            }
            sendEv({ t: 'bfull', lc: LC(), begin: true }, to);
            // Full world-object state is chunked so large builds do not exceed a data-channel packet limit.
            for (let i = 0; i < entries.length; i += 40) {
                sendEv({ t: 'bfull', lc: LC(), l: entries.slice(i, i + 40) }, to);
            }
            sendEv({ t: 'bfull', lc: LC(), done: true }, to);
        }
        const isSubway = () => { try { return level.levels[level.onLevel] === 'subway'; } catch (e) { return false; } };
        // The subway builds each station while a player walks into it (from that player's x). Every client builds the same station from the same seed, so the
        // geometry (floors, doors, buttons) is identical wherever each player is; enemy spawns stay host-only (strays are removed on guests).
        function wrapSubway() {
            try {
                if (!isSubway() || typeof level.custom !== 'function' || level.custom._mpSub) return;
                const orig = level.custom, W = 9000; let stn = 0;
                const w = function () {
                    if (!hasPeers() || !S.together || S.solo || !S.inGame || typeof Math.hash !== 'function' || typeof Math.seededRandom !== 'function') return orig.apply(this, arguments);
                    const x = m.pos.x; let n = stn;
                    if (x > 0.55 * W + n * W) n++; else if (x < -0.55 * W + n * W) n--;
                    if (n === stn) return orig.apply(this, arguments);
                    stn = n;
                    const rr = Math.random, rs = Math.seed, bl = S.buildingLevel;
                    Math.seed = Math.abs(Math.hash(String(S.runSeed) + '|SUBWAY|' + LC() + '|' + n));
                    Math.random = function () { return Math.seededRandom(); };
                    S.buildingLevel = true;
                    try { return orig.apply(this, arguments); }
                    finally { Math.random = rr; Math.seed = rs; S.buildingLevel = bl; }
                };
                w._mpSub = true; level.custom = w;
            } catch (e) { console.warn('[MP] subway hook', e); }
        }
        let _mapBodySet = null;
        let _mapBodySetLen = -1;
        function getMapBodySet() {
            const mArr = typeof map !== 'undefined' ? map : null;
            if (!Array.isArray(mArr)) return null;
            if (!_mapBodySet || _mapBodySetLen !== mArr.length || (S.tickN % 60 === 0)) {
                _mapBodySet = new Set(mArr);
                _mapBodySetLen = mArr.length;
            }
            return _mapBodySet;
        }
        function scanMapMovers() {
            if (!S.isHost || !S.mapIds || !S.mapIds.size || S.solo || isSubway()) return null;
            const out = [], periodic = S.tickN % 60 === 0;
            if (S.tickN % 15 === 0) {                                                   // destroyed non-destructible map bodies (doorMap/specials)
                const mapSet = getMapBodySet();
                const gone = [];
                for (const [id, bd] of S.mapIds) {
                    if (!bd || bd.tileId) continue;                                     // destructibleTerrain handles break + regen via 'tiles'
                    if (!mapSet || !mapSet.has(bd)) gone.push(id);
                }
                if (gone.length) { for (const id of gone) S.mapIds.delete(id); sendEv({ t: 'mg', lc: LC(), l: gone }); }
            }
            for (const [id, bd] of S.mapIds) {
                if (!bd || !bd.position || bd.tileId) continue;
                const x = q(bd.position.x, 10), y = q(bd.position.y, 10), a = q(bd.angle, 1000), l = S.mapSent.get(id), base = S.mapBase.get(id);
                if (l && (Math.abs(l[0] - x) > 1 || Math.abs(l[1] - y) > 1 || Math.abs(l[2] - a) > 2)) { out.push([id, x, y, a]); S.mapSent.set(id, [x, y, a]); }
                else if (periodic && base && (Math.abs(base[0] - x) > 1 || Math.abs(base[1] - y) > 1 || Math.abs(base[2] - a) > 2)) out.push([id, x, y, a]);   // re-send moved bodies now and then (late joiners, lost packets)
                if (out.length >= 150) break;
            }
            return out;
        }
        function applyMapMovers(list) {
            if (!S.mapIds || !Array.isArray(list)) return;
            for (const e of list.slice(0, 200)) {
                if (!Array.isArray(e) || e.length < 3 || typeof e[0] !== 'string' || !Number.isFinite(e[1]) || !Number.isFinite(e[2])) continue;
                const bd = S.mapIds.get(e[0]); if (!bd || !bd.position) continue;
                const nx = e[1] / 10, ny = e[2] / 10;
                if (!Number.isFinite(nx) || !Number.isFinite(ny)) continue;
                Body.setPosition(bd, { x: nx, y: ny });
                if (Number.isFinite(e[3])) Body.setAngle(bd, e[3] / 1000);
            }
        }

        // ---- leaving a match, saving it to a file and loading it again (every player's checkpoint, not just the host's) ----
        const bigIn = new Map();
        function sendBig(tag, obj, to) {
            let str; try { str = JSON.stringify(obj); } catch (e) { return false; }
            const id = (S.id || 'x').slice(-12) + '_' + (S.bigSeq = (S.bigSeq | 0) + 1);
            const n = Math.max(1, Math.ceil(str.length / 6000));
            for (let i = 0; i < n; i++) sendEv({ t: 'big', tag, id, i, n, s: str.slice(i * 6000, (i + 1) * 6000) }, to);
            return true;
        }
        H.big = (p, d) => {
            if (typeof d.tag !== 'string' || d.tag.length > 12 || typeof d.id !== 'string' || d.id.length > 40 || !Number.isInteger(d.i) || !Number.isInteger(d.n) || d.n < 1 || d.n > 600 || d.i < 0 || d.i >= d.n || typeof d.s !== 'string' || d.s.length > 6100) return;
            const key = p.id + '|' + d.id;
            let e = bigIn.get(key);
            if (!e) { e = { tag: d.tag, n: d.n, parts: new Array(d.n), got: 0, at: now() }; bigIn.set(key, e); }
            if (e.n !== d.n) return;
            if (e.parts[d.i] === undefined) { e.parts[d.i] = d.s; e.got++; }
            if (e.got === e.n) {
                bigIn.delete(key);
                let obj; try { obj = JSON.parse(e.parts.join('')); } catch (er) { return; }
                try { onBig(p, e.tag, obj); } catch (er) { console.warn('[MP] big', er); }
            }
            if (bigIn.size > 8) for (const [k, v] of bigIn) if (now() - v.at > 60000) bigIn.delete(k);
        };
        function onBig(p, tag, o) {
            if (!o || typeof o !== 'object') return;
            if (tag === 'save' && S.isHost && S.saveJob && o.id === S.saveJob.id) { S.saveJob.got.set(p.id, { name: p.name, save: o.save }); S.saveJob.check(); }
            else if (tag === 'load' && isHostPeer(p) && !S.isHost && !S.inGame && !S.starting) guestLoadSave(o.save);
        }
        H.saveReq = (p, d) => { if (!isHostPeer(p) || typeof d.id !== 'string' || d.id.length > 40) return; sendBig('save', { id: d.id, save: mySave() }, p.id); };
        H.end = (p, d) => {
            if (!isHostPeer(p) || S.isHost || !S.inGame) return;
            say((p.name || 'The host') + ' ended the match');
            try { ui.banner((p.name || 'The host') + ' ended the match.'); setTimeout(() => ui.banner(null), 3500); } catch (e) { }
            exitToTitle();
        };
        function mySave() {
            try {
                if (typeof saveGame === 'undefined' || !saveGame || !saveGame.latest) return null;     // checkpoints begin when level 2 starts
                return JSON.parse(JSON.stringify(saveGame.latest));
            } catch (e) { return null; }
        }
        function collectMatch() {
            return new Promise(resolve => {
                const open = openPeers().filter(p => p.hello);
                const job = { id: 'sv' + Date.now().toString(36), got: new Map() };
                let tm = 0;
                const finish = () => {
                    if (job.done) return; job.done = true; clearTimeout(tm); S.saveJob = null;
                    const players = [];
                    for (const v of job.got.values()) if (v && v.save && typeof saveGame !== 'undefined' && saveGame.isValid(v.save)) players.push({ name: String(v.name || 'player').slice(0, 24), save: v.save });
                    resolve({
                        ngonMP: 1, v: 1, time: Date.now(),
                        host: { name: S.baseName, save: mySave() }, players,
                        room: { max: S.room.max, ask: S.room.ask, gun: S.room.gun, together: S.together, pvp: S.pvp },
                        missing: open.length - job.got.size
                    });
                };
                job.check = () => { if (job.got.size >= open.length) finish(); };
                S.saveJob = job;
                tm = setTimeout(finish, 8000);
                if (!open.length) finish(); else sendEv({ t: 'saveReq', id: job.id });
            });
        }
        function downloadJSON(obj, fname) {
            const blob = new Blob([JSON.stringify(obj)], { type: 'application/json' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob); a.download = fname;
            document.body.appendChild(a); a.click();
            setTimeout(() => { try { URL.revokeObjectURL(a.href); a.remove(); } catch (e) { } }, 1500);
        }
        function stamp() { const d = new Date(); const z = n => String(n).padStart(2, '0'); return d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes()); }
        function exitToTitle() {
            try {
                S.matchLoaded = false; S.dead = false; S.downed = false; S.downedLeft = 0; S.revProg = 0;
                S.expSel = false; S.expReady = false; S.expWait = null; S.expLaunching = false; S.expForceGo = false;
                try { const bar = document.getElementById('mp-exp-bar'); if (bar) bar.style.display = 'none'; } catch (e) { }
                if (MPM()) { MPM().hideStatsModal(); MPM().updateSpecBar(); }
                simulation.paused = true; m.alive = false;
                try { Matter.Composite.clear(engine.world); Matter.Engine.clear(engine); } catch (e) { }
                try { document.getElementById('fade-out').style.opacity = 0; } catch (e) { }
                try { document.getElementById('defense-bar').style.display = 'none'; document.getElementById('text-log').style.display = 'none'; } catch (e) { }
                simulation.splashReturn();
            } catch (e) { console.warn('[MP] exit', e); }
        }
        function askConfirm(o) {
            return new Promise(resolve => {
                const ov = document.createElement('div');
                ov.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,42,.38);display:flex;align-items:center;justify-content:center;font:15px/1.4 Arial,Helvetica,sans-serif';
                const box = document.createElement('div');
                box.style.cssText = 'background:#fafcfd;color:#111;border:2px solid #333;border-radius:8px;padding:18px 20px;max-width:min(420px,calc(100vw - 32px));box-shadow:0 12px 32px rgba(0,0,0,.22)';
                const h = document.createElement('div'); h.style.cssText = 'font-size:18px;font-weight:bold;margin-bottom:8px;color:#111'; h.textContent = o.title; box.appendChild(h);
                const t = document.createElement('div'); t.style.cssText = 'margin-bottom:12px;color:#334155'; t.textContent = o.text || ''; box.appendChild(t);
                let cb = null;
                if (o.checkLabel) {
                    const l = document.createElement('label'); l.style.cssText = 'display:flex;gap:8px;align-items:flex-start;margin-bottom:14px;cursor:pointer;color:#1e293b';
                    cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = o.checked !== false; l.appendChild(cb);
                    const sp = document.createElement('span'); sp.textContent = o.checkLabel; l.appendChild(sp); box.appendChild(l);
                }
                const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:10px;justify-content:flex-end';
                const mkb = (txt, bg, fg, bdr) => { const b = document.createElement('button'); b.textContent = txt; b.style.cssText = 'background:' + bg + ';color:' + fg + ';border:1.5px solid ' + bdr + ';border-radius:6px;padding:7px 14px;font-size:14px;font-weight:600;cursor:pointer'; return b; };
                const no = mkb('Cancel', '#e2e9ec', '#1e293b', '#94a3b8'), ok = mkb(o.okLabel || 'OK', '#b91c1c', '#fff', '#991b1b');
                row.appendChild(no); row.appendChild(ok); box.appendChild(row); ov.appendChild(box);
                const close = r => { document.removeEventListener('keydown', key, true); ov.remove(); resolve(r); };
                const key = e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close({ ok: false }); } };
                for (const ev of ['keydown', 'keyup', 'keypress', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'wheel', 'contextmenu', 'click', 'dblclick']) ov.addEventListener(ev, e => e.stopPropagation());
                no.onclick = () => close({ ok: false });
                ok.onclick = () => close({ ok: true, checked: cb ? cb.checked : false });
                document.addEventListener('keydown', key, true);
                document.body.appendChild(ov);
                try { document.exitPointerLock && document.exitPointerLock(); } catch (e) { }
            });
        }
        async function exitMatch(opts = {}) {
            if (!S.inGame || S.exiting) return;
            const alone = !hasPeers();
            const leavePartyMode = !!opts.leaveParty && !alone;
            const host = !leavePartyMode && (S.isHost || alone);
            const confirmOpts = {
                title: leavePartyMode ? 'Leave the party?' : (host ? (alone ? 'Exit the game?' : 'End the match for everyone?') : 'Leave the match?'),
                text: leavePartyMode
                    ? 'You will disconnect from the party and return to the title screen.'
                    : (host ? (alone ? 'You go back to the title screen.' : 'Every player goes back to the title screen.') : 'You go back to the title screen. The others keep playing.'),
                checkLabel: host && !alone ? 'Save the match (every player) to a file, so you can continue it later' : 'Save my checkpoint to a file, so I can continue it later',
                okLabel: host ? 'End match' : 'Leave', checked: false
            };
            if (leavePartyMode) confirmOpts.okLabel = 'Leave Party';
            const r = await askConfirm(confirmOpts);
            if (!r.ok) return;
            S.exiting = true;
            try {
                if (r.checked) {
                    if (host && !alone) {
                        const f = await collectMatch();
                        if (f.host.save || f.players.length) {
                            downloadJSON(f, 'n-gon-match-' + stamp() + '.json');
                            say('match saved (' + (f.players.length + (f.host.save ? 1 : 0)) + ' players' + (f.missing > 0 ? ', ' + f.missing + ' did not answer' : '') + ')');
                        } else say('nothing to save yet: checkpoints start when the second level begins');
                    } else {
                        const sv = mySave();
                        if (sv) { downloadJSON(sv, 'n-gon-checkpoint-' + stamp() + '.json'); say('checkpoint saved'); }
                        else say('nothing to save yet: checkpoints start when the second level begins');
                    }
                }
                if (leavePartyMode) {
                    leaveParty({ toTitle: true });
                    S.exiting = false;
                    return;
                }
                if (host && !alone) sendEv({ t: 'end', by: S.baseName });
                setTimeout(() => { exitToTitle(); S.exiting = false; }, host && !alone ? 250 : 0);
            } catch (e) { S.exiting = false; console.warn('[MP] exit', e); }
        }
        async function saveMatchNow() {
            if (!S.inGame || !(S.isHost || !hasPeers())) return;
            const f = await collectMatch();
            if (f.host.save || f.players.length) { downloadJSON(f, 'n-gon-match-' + stamp() + '.json'); say('match saved'); }
            else say('nothing to save yet: checkpoints start when the second level begins');
        }
        function guestLoadSave(sv) {
            try {
                if (!sv || typeof saveGame === 'undefined' || !saveGame.isValid(sv)) return;
                S.guestLoad = true; S.matchLoaded = true;
                const r = saveGame.load(sv);
                setTimeout(() => { S.guestLoad = false; }, 15000);
                if (r && typeof r.catch === 'function') r.catch(e => console.warn('[MP] load', e));
            } catch (e) { S.guestLoad = false; console.warn('[MP] guest load', e); }
        }
        async function loadMatchFile(file) {
            try {
                if (S.inGame) { say('go back to the title screen first'); return; }
                if (hasPeers() && !S.isHost) { say('only the host can load a match'); return; }
                const o = JSON.parse(await file.text());
                if (typeof saveGame === 'undefined') { say('this n-gon version has no checkpoints'); return; }
                // a plain n-gon checkpoint also works (everybody continues from it)
                const match = o && o.ngonMP === 1 ? o : { ngonMP: 1, host: { name: S.baseName, save: o }, players: [], room: null };
                const valid = sv => sv && saveGame.isValid(sv);
                const entries = (match.players || []).filter(e => e && valid(e.save));
                const hostSave = valid(match.host && match.host.save) ? match.host.save : (entries[0] && entries[0].save);
                if (!hostSave) { say('that file has no usable checkpoint'); try { alert('That file has no usable n-gon checkpoint.'); } catch (e) { } return; }
                if (match.room && S.isHost !== false) {
                    S.room.max = Math.max(2, Math.min(12, match.room.max | 0 || 8)); S.room.ask = match.room.ask !== false; S.room.gun = true;
                    S.together = true; S.pvp = match.room.pvp === true;
                    sendRoom(); ui.refresh();
                }
                const open = openPeers().filter(p => p.hello);
                const used = new Set();
                const notes = [];
                for (const p of open) {
                    const e = entries.find(x => !used.has(x) && String(x.name).toLowerCase() === String(p.name).toLowerCase());
                    if (e) used.add(e); else notes.push(p.name);
                    sendBig('load', { save: e ? e.save : hostSave }, p.id);
                }
                try { ui.banner('Loading the saved match...'); setTimeout(() => ui.banner(null), 3000); } catch (e) { }
                if (notes.length) say(notes.join(', ') + ' had no save in this file and continue from the host\'s checkpoint');
                setTimeout(() => { try { const r = saveGame.load(hostSave); if (r && r.catch) r.catch(e => console.warn('[MP] load', e)); } catch (e) { console.warn('[MP] load', e); } }, open.length ? 1500 : 0);
            } catch (e) { say('could not read that file'); console.warn('[MP] load file', e); }
        }

        // ---- lobby play: on the title screen every connected player's character appears, moves and can push the title block ----
        const LB = new Map(); S.LB = LB;      // peer id -> latest title-screen state
        const lobbyOn = () => { try { return typeof titlePage !== 'undefined' && titlePage && titlePage.isOn && simulation.onTitlePage === true && !S.inGame && !S.starting && hasPeers(); } catch (e) { return false; } };
        H.lb = (p, d) => {
            if (S.inGame) return;
            const n = (v, lim) => (Number.isFinite(v) && Math.abs(v) < lim) ? v : 0;
            const e = { x: n(d.x, 1e6) / 10, y: n(d.y, 1e6) / 10, vx: n(d.vx, 2e4) / 100, vy: n(d.vy, 2e4) / 100, a: n(d.a, 1e4) / 1000, og: d.og ? 1 : 0, yo: (n(d.yo, 2e3) / 10) || 49, at: now(), id: p.id };
            if (Array.isArray(d.b) && d.b.length === 5 && d.b.every(v => Number.isFinite(v) && Math.abs(v) < 1e6)) e.b = [d.b[0] / 10, d.b[1] / 10, d.b[2] / 1000, d.b[3] / 100, d.b[4] / 100];
            LB.set(p.id, e);
            try { if (titlePage.isOn) titlePage.wake(); } catch (er) { }
        };
        const lbGhosts = new Map();          // peer id -> physics body that can shove the title block
        const lbFresh = () => { const t = now(); const r = []; for (const e of LB.values()) if (t - e.at < 1500 && S.peers.has(e.id)) r.push(e); return r; };
        function lbPos(e) { const dt = Math.min(0.12, (now() - e.at) / 1000); return { x: e.x + e.vx * dt * 72, y: e.y + e.vy * dt * 72 }; }
        function lbCleanup() { for (const [id, g] of lbGhosts) { try { Matter.Composite.remove(engine.world, g); } catch (e) { } lbGhosts.delete(id); } }
        rawSetInterval(guard('lobbyTx', () => {
            if (!lobbyOn()) { if (LB.size) LB.clear(); if (lbGhosts.size) lbCleanup(); return; }
            const pkt = { t: 'lb', x: q(player.position.x, 10), y: q(player.position.y, 10), vx: q(player.velocity.x, 100), vy: q(player.velocity.y, 100), a: q(m.angle, 1000), og: m.onGround ? 1 : 0, yo: q(m.yOff, 10) };
            const blk = body && body[0];
            if (blk && !blk.isStatic) {
                const near = Math.hypot(blk.position.x - player.position.x, blk.position.y - player.position.y) < 140;
                if (m.holdingTarget === blk || (near && (blk.speed > 0.3 || player.speed > 1))) { pkt.b = [q(blk.position.x, 10), q(blk.position.y, 10), q(blk.angle, 1000), q(blk.velocity.x, 100), q(blk.velocity.y, 100)]; S.lbClaim = now(); }
            }
            sendSt(pkt);
        }), 40);
        try {
            if (typeof titlePage !== 'undefined' && titlePage && typeof titlePage.step === 'function') {
                wrapFn(titlePage, 'step', 'titlePage.step', orig => function () {
                    const fresh = lobbyOn() ? lbFresh() : [];
                    const alive = new Set();
                    for (const e of fresh) {
                        alive.add(e.id);
                        const pos = lbPos(e);
                        let g = lbGhosts.get(e.id);
                        if (!g) {
                            g = Matter.Bodies.rectangle(pos.x, pos.y, 34, 84, { inertia: Infinity, friction: 0, frictionAir: 0 });
                            g.collisionFilter = { category: 0x40000000, mask: cat.body, group: 0 };
                            Matter.Body.setMass(g, 12);
                            Matter.Composite.add(engine.world, g); lbGhosts.set(e.id, g);
                        }
                        Matter.Body.setPosition(g, { x: pos.x, y: pos.y + 10 });
                        Matter.Body.setVelocity(g, { x: e.vx, y: e.vy });
                        Matter.Body.setAngle(g, 0);
                        // the title block follows whoever is pushing it
                        const blk = body && body[0];
                        if (e.b && blk && !blk.isStatic && !(m.holdingTarget === blk) && now() - (S.lbClaim || 0) > 400 && now() - e.at < 300) {
                            Matter.Body.setPosition(blk, { x: blk.position.x + (e.b[0] - blk.position.x) * 0.5, y: blk.position.y + (e.b[1] - blk.position.y) * 0.5 });
                            Matter.Body.setAngle(blk, e.b[2]);
                            Matter.Body.setVelocity(blk, { x: e.b[3], y: e.b[4] });
                        }
                    }
                    for (const [id, g] of lbGhosts) if (!alive.has(id)) { try { Matter.Composite.remove(engine.world, g); } catch (e) { } lbGhosts.delete(id); }
                    const r = orig.apply(this, arguments);
                    if (fresh.length) {
                        try {
                            ctx.save(); ctx.setTransform(titlePage.zoom, 0, 0, titlePage.zoom, 0, 0);
                            for (const e of fresh) {
                                const pp = S.peers.get(e.id); if (!pp) continue;
                                const pos = lbPos(e);
                                pp.og = e.og; pp.yOff = e.yo;
                                drawRemotePlayer(pp, { x: pos.x, y: pos.y, a: e.a, vx: e.vx }, false);
                                ctx.font = 'bold 22px Arial'; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(255,255,255,0.95)';
                                ctx.strokeText(pp.name, pos.x, pos.y - 52); ctx.fillStyle = '#111'; ctx.fillText(pp.name, pos.x, pos.y - 52);
                            }
                            ctx.restore();
                        } catch (er) { try { ctx.restore(); } catch (e2) { } }
                    }
                    return r;
                });
                wrapFn(titlePage, 'isIdle', 'titlePage.isIdle', orig => function () {
                    if (lobbyOn() && lbFresh().length) return false;        // others are moving: keep the title loop running
                    return orig.apply(this, arguments);
                });
            } else HOOKS['titlePage'] = false;
        } catch (e) { console.warn('[MP] lobby hook', e); }
        // ---- features of newer n-gon builds: checkpoints, level editor ----
        function watchSaveLoad() {
            if (S.saveWatching) return;
            S.saveWatching = true; S.saveStarted = false;
            const t0 = now();
            const iv = setInterval(guard('saveWatch', () => {
                if (now() - t0 > 20000) { clearInterval(iv); S.saveWatching = false; S.savePending = false; return; }
                if (S.saveStarted && S.inGame && !S.loading && !simulation.clearNow) {
                    clearInterval(iv); S.saveWatching = false; S.savePending = false; S.saveStarted = false;
                    S.runSeed = String(Math.initialSeed != null ? Math.initialSeed : getSeed());
                    if (hasPeers() && !S.solo) sendEv({ t: 'resync', seed: S.runSeed, lc: LC(), ...lvInfo() });
                }
            }), 250);
        }
        // Elevators: the host does not feel a guest's weight, so touch-started elevators never left the bottom for guests, and on the guest the
        // rider's weight fought the host's position updates (jitter). The host now also counts remote players as "touching"; guests get a heavy platform.
        function wrapElevators() {
            if (typeof level === 'undefined' || typeof level.elevator !== 'function') return;
            wrapFn(level, 'elevator', 'level.elevator', orig => function () {
                const args = arguments;
                const fr = args[6] && typeof args[6] === 'object' ? args[6] : { up: 0.01, down: 0.2 };
                const who = orig.apply(this, args);
                try {
                    if (who && typeof who.moveOnTouch === 'function') {
                        const mt = who.moveOnTouch;
                        who.moveOnTouch = function (isOn) {
                            const r = mt.apply(this, arguments);
                            if (S.isHost && hasPeers() && !this.isUp && isOn !== false && this.position.y >= (args[1] + args[3] / 2) - 1) {
                                for (const g of ghosts.values()) {
                                    const pp = S.peers.get(g.gid);
                                    if (pp && pp.alive && !pp.dead && Matter.Query.collides(this, [g]).length) { this.isUp = true; this.frictionAir = fr.up; break; }
                                }
                            }
                            return r;
                        };
                    }
                    if (!S.isHost && hasPeers() && !S.solo && who && who.mass) Matter.Body.setDensity(who, who.density * 40);
                } catch (e) { }
                return who;
            });
        }
        function wrapNewFeatures() {
            if (typeof levelEditor !== 'undefined' && levelEditor) {
                wrapFn(levelEditor, 'open', 'levelEditor.open', orig => function () {
                    if (hasPeers()) { say('the level editor is disabled while connected to other players (local levels differ per player)'); return undefined; }
                    return orig.apply(this, arguments);
                });
            } else HOOKS['levelEditor'] = false;
            // saveGame.load is the single entry for continueRun / import / rewind
            if (typeof saveGame !== 'undefined' && saveGame && typeof saveGame.load === 'function') {
                wrapFn(saveGame, 'load', 'saveGame.load', orig => function () {
                    if (hasPeers() && !S.isHost && !S.guestLoad) { say('only the host can load a checkpoint while connected'); return undefined; }
                    S.savePending = true; watchSaveLoad();
                    const done = () => { if (!S.saveStarted) { S.savePending = false; } };   // load bailed out before starting a game
                    let r;
                    try { r = orig.apply(this, arguments); } catch (e) { done(); throw e; }
                    if (r && typeof r.then === 'function') return r.then(v => { done(); return v; }, e => { done(); throw e; });
                    done(); return r;
                });
            } else HOOKS['saveGame'] = false;
        }
        function idHash(ids) {
            const a = ids.slice().sort(); let h = 2166136261 >>> 0;
            for (let i = 0; i < a.length; i++) { const t = a[i] + '|'; for (let j = 0; j < t.length; j++) { h ^= t.charCodeAt(j); h = Math.imul(h, 16777619) >>> 0; } }
            return h;
        }
        function sendMobRoster(to) {
            if (!S.isHost || !S.inGame || S.solo || S.room.mode === 'race') return;
            const list = realMobs().filter(mo => mo.alive && mo._nid != null);
            const ids = list.map(mo => mo._nid);
            // a roster of hundreds of ids would be ~10 KB: send the count and a hash of the sorted ids instead (ids themselves only while few)
            sendEv({ t: 'mc', lc: LC(), n: ids.length, h: idHash(ids), ...(ids.length <= 30 ? { ids } : {}), ol: String(level.onLevel) }, to);
        }
        function resetSync() {
            mobMap.clear(); bodyMap.clear(); puMap.clear(); bodySnapshotSeen = null;
            spawnQ = []; deathQ = []; opsQ = []; dropQ = []; ownPuQ = []; tileOpsQ = []; fxQ = []; nativeFx.length = 0; dmgOut.clear(); pvpOut.clear();
            _mapBodySet = null; _mapBodySetLen = -1;
            S.aliveIds = null; S.mc = null; S.ctr = 0; S.hostCy = null; S.loadoutSnap = null; S.modProjs.length = 0;
            S.buttons = Object.create(null); S.buttonSeq = 0; S.buttonSent.clear(); S.remoteButtons.clear(); S.trgObjs.clear(); S.trgState.clear(); S.trgSent.clear();
            S.mapIds = null; S.mapSent = new Map(); S.mapBase = new Map();
            S.hazards = []; S.hazardSent = []; S.doors = []; S.doorSent = []; S.breakables = []; S.breakableSent = [];
            S.initialPuIds = new Set(); S.puGone = new Set();
        }
        function afterLevelLoaded() {
            try { afterLevelLoaded2(); } finally { S.loading = false; }
            if (dmView && dmView.syncVisibility) dmView.syncVisibility();
            pauseSaveGlobal();
        }
        function afterLevelLoaded2() {
            if (typeof VM !== 'undefined' && typeof VM.ensureEphemeraTag === 'function') VM.ensureEphemeraTag();
            const isRace = S.room.mode === 'race';
            const lc = LC(); let i = 0;
            for (const mo of mob) { if (!mo || mo.isGhost) continue; if (mo._nid === undefined) mo._nid = 'L' + lc + '_' + (i++); mobMap.set(mo._nid, mo); }
            i = 0;
            for (const bd of body) { if (!bd || bd.isDestructibleDebris || bd.isCorpseDebris) continue; if (bd._nid === undefined) { bd._nid = 'L' + lc + '_' + (i++); bd._owner = null; } bodyMap.set(bd._nid, bd); }
            i = 0;
            S.initialPuIds.clear();
            for (const pu of powerUp) {
                if (!pu) continue;
                if (pu._pid === undefined) pu._pid = 'L' + lc + '_' + (i++);
                puMap.set(pu._pid, pu);
                S.initialPuIds.add(pu._pid);
            }
            assignMapIds();
            if (!S.isHost && !isRace) for (const mo of mob) puppetize(mo);
            S.aliveIds = new Set(); for (const mo of mob) if (mo && !mo.isGhost && mo._nid !== undefined && mo.alive) S.aliveIds.add(mo._nid);
            S.loading = false; S.builtAt = now();
            try { reviveCheck(); } catch (e) { console.warn('[MP] revive', e); }
            if (!isRace) {
                if (S.isHost && hasPeers()) {
                    sendMobRoster();
                    sendButtonSnapshot();
                    sendWorldSnapshot();
                } else if (!S.isHost && hasPeers() && S.hostId) {
                    sendEv({ t: 'mreq', lc: LC() }, S.hostId);
                }
            }
        }
        // A guest never creates enemies by itself after the level is built: anything without a host id is a leftover (a shield rolled with
        // local randomness, a direct mobs.spawn from level code...) and would be a duplicate of what the host sends.
        function sweepStrays() {
            if (S.isHost || S.solo || S.room.mode === 'race' || S.loading || S.catchRunning || !S.inGame || S.replay || S.buildingLevel) return;
            if (now() - (S.builtAt || 0) < 1500) return;
            for (const mo of realMobs()) if (mo.alive && mo._nid == null && !mo._keep) killSilently(mo);
        }
        function checkMc() {
            if (S.isHost || !S.mc || S.room.mode === 'race' || S.loading || S.catchRunning || !S.inGame) return;
            if (S.mc.lc !== LC()) return;
            const local = realMobs().filter(mo => mo.alive && mo._nid != null).map(mo => mo._nid);
            const wanted = Array.isArray(S.mc.ids) ? S.mc.ids : null;
            const mismatch = wanted
                ? (local.length !== wanted.length || wanted.some(id => !local.includes(id)))
                : (local.length !== S.mc.n || (Number.isFinite(S.mc.h) && idHash(local) !== S.mc.h));
            S.mc = null;
            if (mismatch) sendEv({ t: 'mreq', lc: LC() }, S.hostId);
        }
        let lastKey = null;
        function levelWatch() {
            const k = LC() + ':' + level.onLevel;
            if (S.loading && !simulation.clearNow && !S.paused && now() - (S.loadingSince || 0) > 2000) afterLevelLoaded();     // never stay "loading" forever
            else if (!hooked && lastKey !== null && k !== lastKey && !S.loading && S.inGame && !simulation.clearNow) { destroyGhosts(); resetSync(); afterLevelLoaded(); }
            lastKey = k;
        }

        // ------------------------------------------------------------------ mobs
        const realMobs = () => mob.filter(mo => mo && !mo.isGhost && !mo._local);
        function removeBodyAndConstraints(t) {
            if (!t) return;
            try {
                const att = Composite.allConstraints(engine.world).filter(c => c.bodyA === t || c.bodyB === t);
                for (const c of att) Composite.remove(engine.world, c);
                Composite.remove(engine.world, t);
            } catch (e) { }
        }
        function killSilently(mo) {
            mo.alive = false; mo.isDropPowerUp = false; removeBodyAndConstraints(mo);
            const i = mob.indexOf(mo); if (i !== -1) mob.splice(i, 1);
        }
        function safeArgs(args) {
            for (const v of args) if (!(v == null || ['number', 'string', 'boolean'].includes(typeof v))) return null;
            return args.slice();
        }
        function wrapSpawns() {
            for (const key of Object.keys(spawn)) {
                let fn; try { fn = spawn[key]; } catch (e) { continue; }
                if (typeof fn !== 'function' || fn._mp || SKIP_SPAWN.test(key)) continue;
                try { if (!Object.getOwnPropertyDescriptor(spawn, key).writable) continue; } catch (e) { continue; }
                if (/^(darkMatter|WIMP)$/.test(key)) {
                    // a tech's companion (dark matter, WIMPs) belongs to the player who owns the tech: it exists only on that player's game and is never synced
                    const wl = function (...args) {
                        if (S.inPuppet && !S.replay) return undefined;
                        const before = mob.length;
                        const r = fn.apply(this, args);
                        for (let i = before; i < mob.length; i++) { const mo = mob[i]; if (mo && !mo.isGhost) { mo._local = true; mo._keep = true; } }
                        return r;
                    };
                    wl._mp = true; spawn[key] = wl; continue;
                }
                const w = function (...args) {
                    if (S.inPuppet && !S.replay) return undefined;   // puppets never spawn on their own
                    if (!S.isHost && S.room.mode !== 'race' && !S.buildingLevel && !S.replay) return undefined; // runtime enemy spawns are host-authoritative
                    const before = mob.length;
                    const r = fn.apply(this, args);
                    try {
                        const grp = ++S.grp;
                        for (let i = before; i < mob.length; i++) {
                            const mo = mob[i]; if (!mo || mo.isGhost || mo._mt) continue;
                            mo._mt = key; mo._ma = safeArgs(args); mo._grp = grp;
                            if (S.replay) S.replayNew.push(mo);
                        }
                        if (MPM() && typeof MPM().onSpawnHook === 'function') MPM().onSpawnHook(key, fn, args, before);
                    } catch (e) { }
                    return r;
                };
                w._mp = true; spawn[key] = w;
            }
        }
        function buildSpawnEvents(list) {
            const groups = new Map(), out = [];
            for (const mo of list) {
                if (!mo || !mo.alive || mo._nid === undefined) continue;
                if (mo._grp && mo._mt && mo._ma) { if (!groups.has(mo._grp)) groups.set(mo._grp, []); groups.get(mo._grp).push(mo); }
                else {
                    out.push({
                        ids: [mo._nid], k: null, x: q(mo.position.x), y: q(mo.position.y),
                        r: q(mo.radius || 25), f: mo.fill || '#888',
                        s: (mo.vertices && mo.vertices.length >= 3 && mo.vertices.length <= 24) ? mo.vertices.length : 8,
                        mb: mo.isMobBullet ? 1 : 0,
                        st: typeof mo.stroke === 'string' ? mo.stroke : null,
                        lw: Number.isFinite(mo.lineWidth) ? mo.lineWidth : null,
                        dr: Number.isFinite(mo.damageReduction) ? +mo.damageReduction.toFixed(3) : null,
                        bs: mo.isBoss ? 1 : 0
                    });
                }
            }
            for (const arr of groups.values()) out.push({ ids: arr.map(mo => mo._nid), k: arr[0]._mt, a: arr[0]._ma, x: q(arr[0].position.x), y: q(arr[0].position.y) });
            return out;
        }
        function applySpawnEvents(list) {
            for (const ev of list || []) {
                if (ev.ids.every(id => { const e = mobMap.get(id); return e && e.alive && mob.includes(e); })) continue;
                let made = [];
                if (ev.k && ev.a && typeof spawn[ev.k] === 'function') {
                    S.replay = true; S.replayNew = [];
                    try { spawn[ev.k](...ev.a); } catch (e) { S.lastReplayError = ev.k + ': ' + (e && e.message); if ((errCount.replay | 0) < 5) { errCount.replay = (errCount.replay | 0) + 1; console.warn('[MP] could not replay spawn ' + ev.k, e); } } finally { S.replay = false; }
                    made = S.replayNew; S.replayNew = [];
                } else {
                    try {
                        const before = mob.length;
                        S.replay = true;
                        mobs.spawn(ev.x, ev.y, (ev.s >= 3 && ev.s <= 24) ? ev.s : 8, ev.r || 25, ev.f || '#888');
                        if (mob.length > before) {
                            const g = mob[mob.length - 1];
                            if (ev.mb) g.isMobBullet = true;
                            if (ev.st) g.stroke = ev.st;
                            if (ev.lw != null) g.lineWidth = ev.lw;
                            if (ev.dr != null) g.damageReduction = ev.dr;
                            if (ev.bs) g.isBoss = true;
                            if (typeof g.do !== 'function') g.do = function () { if (typeof this.checkStatus === 'function') this.checkStatus(); };
                            made = [g];
                        }
                    } catch (e) { }
                    finally { S.replay = false; }
                }
                // Replaying one spawn can create SIDE-EFFECT mobs first (a boss's orbiting orbs, shields, babies...). Those have their own
                // ids/events on the host, so they must not take this event's ids: pick the mobs the function itself made (same _mt), the
                // rest are removed. (Matching by creation order used to give the boss's id to an orb and delete the boss.)
                const own = ev.k ? made.filter(mo => mo._mt === ev.k) : made;
                const targets = own.length ? own : made;
                for (const mo of made) {
                    const i = targets.indexOf(mo);
                    if (i !== -1 && i < ev.ids.length) { mo._nid = ev.ids[i]; mobMap.set(mo._nid, mo); puppetize(mo); }
                    else killSilently(mo);
                }
            }
        }
        function puppetize(mo) {
            if (!mo || mo.isGhost || mo._puppet || mo._nid === undefined) return;
            mo._puppet = true; mo._orig = {};
            for (const k of PUPPET_NOOPS) if (typeof mo[k] === 'function') { mo._orig[k] = mo[k]; mo[k] = NOOP; }
            mo._origDrop = mo.isDropPowerUp; mo.isDropPowerUp = false;   // the host spawns drops
            mo._origDamage = mo.damage; mo._realDeath = mo.death;
            mo.damage = function (d, pierce) {
                const curW = (typeof b !== 'undefined' && b.guns && b.guns[b.activeGun]) ? String(b.guns[b.activeGun].name || 'weapon') : 'weapon';
                const e = dmgOut.get(this._nid) || [0, 0, curW]; e[0] += d; e[1] = (e[1] || pierce) ? 1 : 0; e[2] = curW; dmgOut.set(this._nid, e);
                if (MPM() && Number.isFinite(d) && d > 0) MPM().recordDamage(d * 100, null);
                const keep = this.death; this.death = NOOP;   // death only comes from the host
                try { return mo._origDamage.call(this, d, pierce); } finally { this.death = keep; }
            };
            mo._buf = [];
        }
        function unpuppetize(mo) {
            if (!mo || !mo._puppet) return;
            for (const k in mo._orig) mo[k] = mo._orig[k];
            mo.damage = mo._origDamage; mo.death = mo._realDeath; mo.isDropPowerUp = mo._origDrop;
            mo._puppet = false; mo._orig = null; mo._buf = null;
        }
        function applyMobs(list, st) {
            if (!Array.isArray(list)) return;
            const t = Number.isFinite(st) ? st : now();
            for (const e of list) {
                if (!Array.isArray(e) || e.length < 7 || typeof e[0] !== 'string' || !e.slice(1, 7).every(Number.isFinite)) continue;
                const mo = mobMap.get(e[0]); if (!mo || !mo.alive || !mo._buf) continue;
                mo._buf.push({ t, x: e[1], y: e[2], vx: e[3] / 100, vy: e[4] / 100, a: e[5] / 1000 });
                if (mo._buf.length > 12) mo._buf.shift();
                mo.health = e[6] / 1000;
            }
        }
        // host: all mobs chase the nearest ACTIVE player, not just the host's player
        function retarget() {
            if (simulation.cycle % 4) return;
            const targets = [];
            if (m.alive && !m.isCloak && !S.dead) targets.push(player.position);
            for (const g of ghosts.values()) { const p = S.peers.get(g.gid); if (p && p.alive && !p.dead && !peerPaused(p) && g.position) targets.push(g.position); }
            if (targets.length < 2) return;
            for (const mo of mob) {
                if (!mo || mo.isGhost || !mo.alive || !mo.seePlayer || mo._puppet) continue;
                const sp = mo.seePlayer; let best = null, bd2 = mo.alertRange2 || 1e12;
                for (const tp of targets) {
                    const dx = tp.x - mo.position.x, dy = tp.y - mo.position.y, d2 = dx * dx + dy * dy;
                    if (d2 < bd2) {
                        try {
                            const blocked = (typeof destructibleTerrain !== 'undefined' && typeof destructibleTerrain.isActive === 'function' && destructibleTerrain.isActive() && typeof destructibleTerrain.queryWallsRay === 'function')
                                ? Matter.Query.ray(destructibleTerrain.queryWallsRay(mo.position, tp), mo.position, tp).length
                                : Matter.Query.ray(map, mo.position, tp).length;
                            if (blocked) continue;
                        } catch (e) { continue; }
                        bd2 = d2; best = tp;
                    }
                }
                if (best && (sp.yes || best !== player.position)) {
                    sp.position.x = best.x; sp.position.y = best.y; sp.yes = true;
                    if (typeof sp.recall === 'number') sp.recall = Math.max(sp.recall, 30);
                }
            }
        }
        const doRetarget = guard('retarget', retarget);
        // Mob death runs in "mob phase": ephemera / effects it creates are the mob's own visuals (every client plays them from the death event),
        // so they must not be tagged as the local player's effects and mirrored a second time.
        function wrapMobDeath(mo) {
            const d0 = mo.death;
            if (typeof d0 !== 'function' || d0 === NOOP || mo._dw) return;
            mo._dw = true;
            mo.death = function () {
                if (S.isHost && !S.solo && !S.inPuppet && !mo.isGhost && !mo._local && !mo.isMobBullet && mo._nid != null && !mo._killCredited && hasPeers()) {
                    mo._killCredited = true;
                    const mod = MPM();
                    if (mod) {
                        const hit = mo._lastHitBy;
                        const curW = (typeof b !== 'undefined' && b.guns && b.guns[b.activeGun]) ? b.guns[b.activeGun].name : 'weapon';
                        if (hit && hit.id && hit.id !== S.id) mod.onRemoteMobKill(hit.id, hit.name, hit.w, mo);
                        else mod.onLocalKill(mo, S.name, (hit && hit.w) || curW, mo.isBoss ? 'boss' : 'mob');
                    }
                }
                S.mobPhase = (S.mobPhase | 0) + 1;
                try { return d0.apply(this, arguments); } finally { S.mobPhase--; }
            };
        }
        const ensureDo = guard('ensureDo', () => {
            for (let i = 0; i < mob.length; i++) {
                const mo = mob[i]; if (!mo) continue;
                if (typeof mo.do !== 'function') mo.do = NOOP;
                if (!mo._dw && !mo.isGhost && !mo._puppet) wrapMobDeath(mo);
                if (!mo._hdw && !mo.isGhost && !mo._puppet && typeof mo.damage === 'function') {
                    mo._hdw = true;
                    const dmg0 = mo.damage;
                    mo.damage = function (d, pierce) {
                        const curW = (typeof b !== 'undefined' && b.guns && b.guns[b.activeGun]) ? b.guns[b.activeGun].name : 'attack';
                        if (S._dmgFrom) {
                            this._lastHitBy = S._dmgFrom;
                        } else if (Number.isFinite(d) && d > 0) {
                            this._lastHitBy = { id: S.id, name: S.name, w: curW };
                            if (MPM() && !this.isMobBullet) MPM().recordDamage(d * 100, null);
                        }
                        return dmg0.apply(this, arguments);
                    };
                }
            }
        });
        wrapFn(mobs, 'loop', 'mobs.loop', orig => function () {
            ensureDo();
            if (!S.isHost && S.room.mode !== 'race') { S.inPuppet = true; try { return orig.apply(this, arguments); } finally { S.inPuppet = false; } }
            const r = orig.apply(this, arguments);
            if (S.isHost && S.room.mode !== 'race' && ghosts.size) doRetarget();
            return r;
        });

        // ------------------------------------------------------------------ safety net
        function finiteBody(bd) {
            if (!bd || !bd.position || !Number.isFinite(bd.position.x) || !Number.isFinite(bd.position.y)) return false;
            const vt = bd.vertices; if (!vt) return true;
            for (let i = 0; i < vt.length; i++) if (!Number.isFinite(vt[i].x) || !Number.isFinite(vt[i].y)) return false;
            return true;
        }
        function dropBody(bd) {
            try { removeBodyAndConstraints(bd); } catch (e) { try { Composite.remove(engine.world, bd, true); } catch (er) { } }
            for (const arr of [mob, body, powerUp, bullet]) { const i = arr.indexOf(bd); if (i !== -1) arr.splice(i, 1); }
        }
        const sanitizeWorld = guard('sanitize', () => {
            let bad = null;
            for (const bd of Composite.allBodies(engine.world)) if (!finiteBody(bd)) (bad = bad || []).push(bd);
            if (bad) { for (const bd of bad) dropBody(bd); console.warn('[MP] removed ' + bad.length + ' body/bodies with invalid geometry'); }
        });
        function applyRemoteFieldPhysics() {
            if (!S.inGame || S.solo || S.loading || !hasPeers()) return;
            const cyc = (typeof simulation !== 'undefined' && Number.isFinite(simulation.cycle)) ? simulation.cycle : 0;
            for (const p of S.peers.values()) {
                if (!p || !(p.ev && p.ev.open) || !p.fa || !p.cur || !p.alive || p.dead || p.downed || peerPaused(p)) continue;
                const fn = String(p.fieldName || (p.loadout && p.loadout.field) || (typeof m !== 'undefined' && m.fieldUpgrades && Number.isInteger(p.fm) && m.fieldUpgrades[p.fm] && m.fieldUpgrades[p.fm].name) || '').toLowerCase();
                const fl = (p.loadout && p.loadout.flags) || {};
                const r = Math.max(48, Math.min(400, Number(p.fr) || 120));
                const pos = p.cur;
                const aim = p.aim || { x: pos.x + Math.cos(pos.a || 0) * 140, y: pos.y + Math.sin(pos.a || 0) * 140 };
                for (let i = 0; i < mob.length; i++) {
                    const mb = mob[i];
                    if (!mb || !mb.alive || mb.isGhost || !mb.position) continue;
                    const dx = mb.position.x - pos.x, dy = mb.position.y - pos.y;
                    const dist = Math.hypot(dx, dy) || 1;
                    if (mb.isMobBullet) {
                        const hitStanding = (fn === 'standing wave' || fn === 'perfect diamagnetism' || fn === 'molecular assembler') && dist < r + (mb.radius || 0);
                        const hitPilot = fn === 'pilot wave' && Math.hypot(mb.position.x - aim.x, mb.position.y - aim.y) < 92 + (mb.radius || 0);
                        if (hitStanding || hitPilot) {
                            if (S.isHost && typeof mb.damage === 'function') {
                                mb.damage(Infinity, true);
                            } else if (!S.isHost && mb.velocity) {
                                Body.setVelocity(mb, { x: (dx / dist) * 10, y: (dy / dist) * 10 });
                            }
                        }
                        continue;
                    }
                    if (!S.isHost || S.room.mode === 'race' || mb.isStatic) continue;
                    if (fn === 'standing wave' && dist < r + (mb.radius || 0)) {
                        Body.setVelocity(mb, { x: mb.velocity.x + (dx / dist) * 0.7, y: mb.velocity.y + (dy / dist) * 0.7 });
                    } else if (fn === 'negative mass' && !mb.isBoss && dist < (fl.isFlyFaster ? r * 1.25 : r) + (mb.radius || 0)) {
                        Body.setVelocity(mb, { x: mb.velocity.x, y: mb.velocity.y - 0.6 });
                    } else if (fn === 'pilot wave' && !mb.isBoss) {
                        const adx = aim.x - mb.position.x, ady = aim.y - mb.position.y, ad = Math.hypot(adx, ady) || 1;
                        if (ad < 110) Body.setVelocity(mb, { x: mb.velocity.x * 0.92 + (adx / ad) * 1.1, y: mb.velocity.y * 0.92 + (ady / ad) * 1.1 });
                    } else if (fn === 'plasma torch' && cyc % 10 === 0) {
                        let inPlasma = false;
                        if (fl.isPlasmaRing && dist < r + (mb.radius || 0)) inPlasma = true;
                        else if (fl.isPlasmaBall && Math.hypot(mb.position.x - aim.x, mb.position.y - aim.y) < (fl.isHighPower ? 65 : 48) + (mb.radius || 0)) inPlasma = true;
                        else if (typeof b !== 'undefined' && typeof b.segDist === 'function') {
                            const maxL = Math.min(r * 2.1, Math.max(80, Math.hypot(aim.x - pos.x, aim.y - pos.y)));
                            const tx = pos.x + Math.cos(pos.a || 0) * maxL, ty = pos.y + Math.sin(pos.a || 0) * maxL;
                            if (b.segDist(mb.position.x, mb.position.y, pos.x, pos.y, tx, ty) < 32 + (mb.radius || 0)) inPlasma = true;
                        }
                        if (inPlasma && typeof mb.damage === 'function') mb.damage(fl.isHighPower ? 0.035 : 0.02);
                    }
                }
            }
        }
        function syncRemoteHeldBlocks() {
            if (!S.inGame || S.solo || S.loading || S.room.mode === 'race') return;
            const holders = new Map();
            for (const p of S.peers.values()) {
                if (p && p.ev && p.ev.open && p.alive && !p.dead && p.lc === LC() && !peerPaused(p) && typeof p.hb === 'string' && p.hb) {
                    holders.set(p.hb, p.id);
                }
            }
            const gVal = (typeof simulation !== 'undefined' && Number.isFinite(simulation.g)) ? simulation.g : 0.001;
            for (const [id, bd] of bodyMap) {
                if (!bd || bd === m.holdingTarget) continue;
                const holderId = holders.get(id) || null;
                if (holderId) {
                    if (!bd._mpOrigCF) {
                        bd._mpOrigCF = {
                            category: bd.collisionFilter ? bd.collisionFilter.category : cat.body,
                            mask: bd.collisionFilter ? bd.collisionFilter.mask : (cat.player | cat.map | cat.body | cat.bullet | cat.mob | cat.mobBullet)
                        };
                    }
                    bd.collisionFilter.category = 0;
                    bd.collisionFilter.mask = 0;
                    bd._mpRemoteHeld = holderId;
                    if (!bd.isStatic) {
                        bd.force.y -= bd.mass * gVal;
                        Body.setVelocity(bd, { x: 0, y: 0 });
                        Body.setAngularVelocity(bd, 0);
                    }
                } else if (bd._mpRemoteHeld) {
                    if (bd._mpOrigCF) {
                        bd.collisionFilter.category = bd._mpOrigCF.category;
                        bd.collisionFilter.mask = bd._mpOrigCF.mask;
                        delete bd._mpOrigCF;
                    }
                    bd._mpRemoteHeld = null;
                    bd._hbuf = null;
                }
            }
        }
        Matter.Events.on(engine, 'beforeUpdate', guard('beforeUpdate', () => {
            if (S.tickN !== S._lastSan) { S._lastSan = S.tickN; sanitizeWorld(); }
            syncRemoteHeldBlocks();
            applyRemoteFieldPhysics();
        }));

        // ------------------------------------------------------------------ blocks & power ups
        function descBody(bd) {
            const cos = Math.cos(-bd.angle), sin = Math.sin(-bd.angle), cx = bd.position.x, cy = bd.position.y, v = [];
            for (const vt of bd.vertices) { const dx = vt.x - cx, dy = vt.y - cy; v.push(q(dx * cos - dy * sin, 10), q(dx * sin + dy * cos, 10)); }
            return [
                bd._nid, q(cx, 10), q(cy, 10), q(bd.angle, 1000), v,
                bd.friction, bd.frictionAir, bd.restitution, bd.density, bd.isPrinted ? 1 : 0,
                bd.isStatic ? 1 : 0, bd.isNotHoldable ? 1 : 0, bd.isMover ? 1 : 0, bd.isSensor ? 1 : 0,
                bd.collisionFilter ? (bd.collisionFilter.category | 0) : 0,
                bd.collisionFilter ? (bd.collisionFilter.mask | 0) : 0,
                typeof bd.fillStyle === 'string' ? bd.fillStyle : '',
                typeof bd.strokeStyle === 'string' ? bd.strokeStyle : '',
                bd.isCorpseDebris ? (bd._corpseLifeMs || 14000) : 0
            ];
        }
        function createBody(e) {
            if (bodyMap.has(e[0])) return bodyMap.get(e[0]);
            if (!Array.isArray(e[4]) || e[4].length < 6 || e[4].length > 200) return null;
            const verts = []; for (let i = 0; i + 1 < e[4].length; i += 2) verts.push({ x: e[4][i] / 10, y: e[4][i + 1] / 10 });
            if (!verts.every(v => Number.isFinite(v.x) && Number.isFinite(v.y)) || !Number.isFinite(e[1]) || !Number.isFinite(e[2])) return null;
            const cfCat = (Number.isInteger(e[14]) && e[14] > 0) ? e[14] : cat.body;
            const cfMask = Number.isInteger(e[15]) ? e[15] : (cat.player | cat.map | cat.body | cat.bullet | cat.mob | cat.mobBullet);
            const opts = {
                friction: Number.isFinite(e[5]) ? e[5] : 0.1,
                frictionAir: Number.isFinite(e[6]) ? e[6] : 0.01,
                restitution: Number.isFinite(e[7]) ? e[7] : 0,
                isStatic: e[10] === 1,
                isSensor: e[13] === 1,
                collisionFilter: { category: cfCat, mask: cfMask }
            };
            let bd = null;
            try { bd = Bodies.fromVertices(e[1] / 10, e[2] / 10, [verts], opts); } catch (er) { }
            if (!bd || !finiteBody(bd)) {
                let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
                for (const vt of verts) {
                    if (vt.x < minX) minX = vt.x; if (vt.x > maxX) maxX = vt.x;
                    if (vt.y < minY) minY = vt.y; if (vt.y > maxY) maxY = vt.y;
                }
                try { bd = Bodies.rectangle(e[1] / 10, e[2] / 10, Math.max(8, maxX - minX), Math.max(8, maxY - minY), opts); } catch (er) { }
            }
            if (!bd) return null;
            if (!opts.isStatic && Number.isFinite(e[8]) && e[8] > 0) Body.setDensity(bd, e[8]);
            Body.setAngle(bd, (e[3] || 0) / 1000); Body.setPosition(bd, { x: e[1] / 10, y: e[2] / 10 });
            if (!finiteBody(bd)) return null;
            bd.classType = 'body'; bd._nid = e[0];
            if (e[9] === 1) bd.isPrinted = true;
            if (e[11] === 1) bd.isNotHoldable = true;
            if (e[12] === 1) bd.isMover = true;
            if (typeof e[16] === 'string' && e[16]) bd.fillStyle = e[16];
            if (typeof e[17] === 'string' && e[17]) bd.strokeStyle = e[17];
            if (Number.isFinite(e[18]) && e[18] > 0) {
                bd.isCorpseDebris = true;
                bd._corpseBornAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
                bd._corpseLifeMs = e[18];
            }
            Composite.add(engine.world, bd); body.push(bd); bodyMap.set(e[0], bd);
            return bd;
        }
        function claim(bd) { bd._owner = S.id; bd._ownAt = now(); opsQ.push(['c', bd._nid]); }
        // pushing a block that somebody else owns: take it over the moment our body touches it (no need to grab it or wait for the proximity scan)
        const claimOnTouch = guard('claimTouch', ev => {
            if (!S.inGame || S.loading || S.solo || S.dead || S.applying || !hasPeers() || !player) return;
            for (const pr of ev.pairs) {
                const o = pr.bodyA === player ? pr.bodyB : (pr.bodyB === player ? pr.bodyA : null);
                if (!o || o._nid === undefined || o._owner === S.id || o.isStatic || o._gone || o.isGhost || o.isNotHoldable || o.isMover) continue;
                if (now() - (o._ownAt || 0) < 400) continue;                                   // two players leaning on one block must not fight over it every frame
                claim(o);
            }
        });
        Matter.Events.on(engine, 'collisionStart', claimOnTouch);
        Matter.Events.on(engine, 'collisionActive', claimOnTouch);
        function applyBlocks(p, list, st) {
            if (!Array.isArray(list)) return;
            const fromHost = isHostPeer(p);
            const t = Number.isFinite(st) ? st : now();
            for (const e of list) {
                if (!Array.isArray(e) || e.length < 7 || typeof e[0] !== 'string' || !e.slice(1, 7).every(Number.isFinite)) continue;
                const bd = bodyMap.get(e[0]);
                if (!bd || !bd.position || bd === m.holdingTarget) continue;
                if (fromHost) { if (bd._owner !== null && bd._owner !== p.id) continue; }
                else if (bd._owner !== p.id) continue;
                const nx = e[1] / 10, ny = e[2] / 10, na = e[3] / 1000, nvx = e[4] / 100, nvy = e[5] / 100, nva = e[6] / 1000;
                if (p.hb === bd._nid || bd._mpRemoteHeld === p.id) {
                    const hb = bd._hbuf || (bd._hbuf = []);
                    hb.push({ t, x: nx, y: ny, a: na, vx: nvx, vy: nvy, va: nva });
                    if (hb.length > 16) hb.shift();
                    if (hb.length === 1) {
                        Body.setPosition(bd, { x: nx, y: ny });
                        Body.setAngle(bd, na);
                    }
                    continue;
                }
                if (bd._hbuf) bd._hbuf = null;
                const sm = CORE.smoothBlockTransform(bd, {
                    x: nx, y: ny, a: na,
                    vx: nvx, vy: nvy, va: nva, av: nva,
                });
                const va = Number.isFinite(sm.av) ? sm.av : (Number.isFinite(sm.va) ? sm.va : 0);
                if (![sm.x, sm.y, sm.a, sm.vx, sm.vy, va].every(Number.isFinite)) continue;
                Body.setPosition(bd, { x: sm.x, y: sm.y });
                Body.setAngle(bd, sm.a);
                if (!bd.isStatic) {
                    Body.setVelocity(bd, { x: sm.vx, y: sm.vy });
                    Body.setAngularVelocity(bd, va);
                }
            }
        }
        function scanWorld() {
            const cur = new Set();
            for (const bd of body) {
                if (!bd || bd.isDestructibleDebris || bd.isCorpseDebris) continue;
                if (bd._nid === undefined) {
                    bd._nid = 'D' + LC() + '_' + S.id + '_' + (S.ctr++);
                    bd._owner = (bd.isMover && S.isHost) ? S.id : (bd.isMover ? null : S.id);
                    bodyMap.set(bd._nid, bd);
                    if (S.isHost || !bd.isMover) opsQ.push(['a', descBody(bd)]);
                }
                cur.add(bd._nid);
            }
            for (const [id, bd] of bodyMap) if (!cur.has(id)) { bodyMap.delete(id); if (!bd._gone && (S.isHost || !bd.isMover)) opsQ.push(['r', id]); }
            if (S.initialPuIds && S.initialPuIds.size) {
                const gonePu = [];
                for (const [id, pu] of puMap) {
                    if (!pu || powerUp.indexOf(pu) === -1) {
                        puMap.delete(id);
                        if (S.initialPuIds.has(id) && !S.puGone.has(id)) {
                            S.puGone.add(id);
                            gonePu.push(id);
                        }
                    }
                }
                if (gonePu.length && S.isHost && hasPeers()) sendEv({ t: 'puDel', lc: LC(), l: gonePu });
            }
            const h = m.holdingTarget; if (h && h._nid !== undefined && h._owner !== S.id) claim(h);
            // fields reach further than 120px (field range, pilot wave's roaming field): take ownership of what OUR field is moving
            const reach = Math.max(120, (Number(m.fieldRange) || 0) + 40);
            const pw = (m.fieldMode === 8 && input.field && m.fieldPosition && Number.isFinite(m.fieldRadius)) ? m.fieldPosition : null;
            if (player && player.position) for (const bd of bodyMap.values()) {
                if (bd._owner === S.id || bd.isMover || bd.isStatic) continue;
                if (pw && Math.hypot(bd.position.x - pw.x, bd.position.y - pw.y) < m.fieldRadius * 1.3 + 40 && !bd.isNotHoldable) { claim(bd); continue; }
                const dx = bd.position.x - player.position.x, dy = bd.position.y - player.position.y;
                if (dx * dx + dy * dy >= reach * reach) continue;
                // Levers/toggles are deliberately non-holdable bodies, but their rotation
                // still needs an owner so the host can accept and replicate the interaction.
                const moving = Number(bd.speed) > 0.35 || Math.abs(Number(bd.angularVelocity) || 0) > 0.0015;
                if (moving && (!bd.isNotHoldable || Math.abs(Number(bd.angularVelocity) || 0) > 0.0015)) claim(bd);
            }
            if (S.isHost && S.room.mode !== 'race') {
                const curM = new Set(), fresh = [];
                for (const mo of mob) {
                    if (!mo || mo.isGhost || mo._local) continue;
                    if (mo._nid === undefined) { mo._nid = 'D' + LC() + '_' + S.id + '_' + (S.ctr++); mobMap.set(mo._nid, mo); fresh.push(mo); }
                    if (mo.alive) curM.add(mo._nid);
                }
                if (fresh.length) for (const ev of buildSpawnEvents(fresh)) spawnQ.push(ev);
                if (S.aliveIds) for (const id of S.aliveIds) if (!curM.has(id)) deathQ.push(id);
                S.aliveIds = curM;
            }
        }

        // ------------------------------------------------------------------ mob effects from guests (v10-B)
        // A guest's mobs are puppets: pushes / forces / stun / slow / DoT applied by the guest's fields and weapons would be
        // overwritten by the host's positions. We measure what OUR attack phases did to puppets and forward it to the host.
        let mfxQ = [];
        const impOut = new Map();   // netId -> [dvx, dvy, dfx, dfy]
        function impSnap() {
            if (S.isHost || !S.inGame || S.loading || S.solo) return null;
            const r = S._impBuf || (S._impBuf = []);
            r.length = 0;
            for (const mo of mobMap.values()) {
                if (!mo || !mo._puppet || !mo.alive || !mo.velocity || !mo.force) continue;
                r.push(mo, mo.velocity.x, mo.velocity.y, mo.force.x, mo.force.y);
            }
            return r.length ? r : null;
        }
        function impDiff(snap) {
            if (!snap) return;
            for (let i = 0; i < snap.length; i += 5) {
                const mo = snap[i]; if (!mo.alive || mo._nid === undefined) continue;
                const dvx = mo.velocity.x - snap[i + 1], dvy = mo.velocity.y - snap[i + 2], dfx = mo.force.x - snap[i + 3], dfy = mo.force.y - snap[i + 4];
                if (Math.abs(dvx) + Math.abs(dvy) < 0.05 && Math.abs(dfx) + Math.abs(dfy) < 1e-7) continue;
                const e = impOut.get(mo._nid) || [0, 0, 0, 0];
                e[0] += dvx; e[1] += dvy; e[2] += dfx; e[3] += dfy; impOut.set(mo._nid, e);
            }
        }
        function installMobFx() {
            const stat = (key, label, defCycles) => wrapFn(mobs, key, label, orig => function (who, a, b2) {
                try {
                    if (!S.isHost && who && who._puppet && who._nid !== undefined && !(S.netCtx > 0) && hasPeers()) {
                        if (key === 'statusDoT') mfxQ.push([who._nid, 'dt', Number(a) || 0, Number(b2) || defCycles]);
                        else mfxQ.push([who._nid, key === 'statusStun' ? 'st' : 'sl', Number(a) || defCycles]);
                    }
                } catch (e) { }
                return orig.apply(this, arguments);
            });
            stat('statusStun', 'mp.statusStun', 180); stat('statusSlow', 'mp.statusSlow', 60); stat('statusDoT', 'mp.statusDoT', 180);
        }
        H.mfx = (p, d) => {
            if (!S.isHost || S.solo || !S.peers.has(p.id) || (d.lc | 0) !== LC() || !Array.isArray(d.l) || p.dead) return;
            if (Number.isInteger(d.q)) { if (d.q <= (p.mfxQ | 0)) return; p.mfxQ = d.q; }
            for (const e of d.l.slice(0, 120)) {
                if (!Array.isArray(e) || typeof e[0] !== 'string') continue;
                const mo = mobMap.get(e[0]); if (!mo || !mo.alive || mo._puppet) continue;
                const n = e.slice(2).map(Number); if (!n.every(Number.isFinite)) continue;
                try {
                    if (e[1] === 'v') Body.setVelocity(mo, { x: mo.velocity.x + Math.max(-60, Math.min(60, n[0])), y: mo.velocity.y + Math.max(-60, Math.min(60, n[1])) });
                    else if (e[1] === 'f') { mo.force.x += Math.max(-5, Math.min(5, n[0])); mo.force.y += Math.max(-5, Math.min(5, n[1])); }
                    else if (e[1] === 'st') mobs.statusStun(mo, Math.max(1, Math.min(900, n[0])));
                    else if (e[1] === 'sl') mobs.statusSlow(mo, Math.max(1, Math.min(900, n[0])));
                    else if (e[1] === 'dt') mobs.statusDoT(mo, Math.max(0, Math.min(100, n[0])), Math.max(1, Math.min(900, n[1] || 180)));
                } catch (er) { }
            }
        };
        function flushMobFx() {
            for (const [id, e] of impOut) {
                if (Math.abs(e[0]) + Math.abs(e[1]) >= 0.05) mfxQ.push([id, 'v', +e[0].toFixed(2), +e[1].toFixed(2)]);
                if (Math.abs(e[2]) + Math.abs(e[3]) >= 1e-7) mfxQ.push([id, 'f', +e[2].toFixed(6), +e[3].toFixed(6)]);
            }
            impOut.clear();
            if (mfxQ.length) { sendEv({ t: 'mfx', lc: LC(), q: ++S.mfxSeq, l: mfxQ.slice(0, 120) }, S.hostId); mfxQ = []; }
        }

        // ------------------------------------------------------------------ visual mirror (v10)
        // Every weapon / field / tech effect in n-gon is drawn with plain canvas calls inside a handful of loop phases
        // (b.fire, m.hold, each bullet.do, each ephemera.do). We record the canvas commands those phases issue for OUR player,
        // send them as compact text, and replay them in world space on everybody else's screen. This covers every gun, field,
        // bot, laser, drone, tech trail ... generically, with no per-item code, so new items "just work".
        const VM = { cur: null, bad: false, active: false, frame: 0, sentFrame: 0, gid: 0, latest: new Map(), grads: 0, epArr: null, depthRec: 0, paused: 0 };
        const vmNum = (v, d) => { const n = Number(v); return Number.isFinite(n) ? String(+n.toFixed(d)) : '0'; };
        const vmCol = c => '~' + String(c).replace(/[;,]/g, m => m === ',' ? '|' : '').slice(0, 60);
        const VM_COLOR = /^(rgba?\([0-9., %\-\/]+\)|hsla?\([0-9., %\-\/deg]+\)|#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,24})$/;
        const VM_COMP = new Set(['source-over', 'lighter', 'multiply', 'screen', 'overlay', 'destination-out', 'source-atop', 'xor', 'difference', 'exclusion', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'hue', 'saturation', 'color', 'luminosity']);
        const VM_CAP = new Set(['butt', 'round', 'square']), VM_JOIN = new Set(['miter', 'round', 'bevel']);
        const VM_ARGS = { B: 0, Z: 0, M: 2, L: 2, A: 6, E: 8, Q: 4, C: 6, R: 4, T: 5, F: 0, S: 0, P: 4, O: 4, V: 0, W: 0, X: 2, Y: 1, D: 2, U: 6, K: 0, a: 1, e: 1, h: 1, J: 1, l: 1 };
        function vmStr(code, args, prec) {
            let s = code; if (args) { for (let i = 0; i < args.length; i++) s += (i ? ',' : '') + (typeof args[i] === 'string' ? args[i] : vmNum(args[i], prec == null ? 1 : prec)); }
            return s;
        }
        function vmRec(code, args, prec) {
            const c = VM.cur; if (!c || VM.paused > 0 || c.ops.length >= 180) return;
            c.ops.push(vmStr(code, args, prec));
        }
        function withoutVm(fn) {
            VM.paused++;
            try { return fn(); } finally { VM.paused = Math.max(0, VM.paused - 1); }
        }
        const MB = { segs: [], mx: 0, my: 0, chain: 0, maxChain: 0, bad: false, dash: 0 };
        function mbReset() { MB.segs.length = 0; MB.chain = 0; MB.maxChain = 0; MB.bad = false; }
        function mbActive() { return !!(S.isHost && !S.solo && S.inGame && S.mobPhase > 0 && VM.paused === 0 && (VM.frame & 1) === 0 && hasPeers()); }
        function installRecorder() {
            if (ctx._mpRec) return; ctx._mpRec = true;
            const proto = Object.getPrototypeOf(ctx);
            const meth = (name, code, prec, fix) => {
                const orig = ctx[name]; if (typeof orig !== 'function') return;
                ctx[name] = function () {
                    if (VM.cur && !VM.paused) { try { vmRec(code, fix ? fix(arguments) : arguments, prec); } catch (e) { } }
                    if (mbActive()) {
                        try {
                            if (name === 'beginPath') mbReset();
                            else if (name === 'moveTo') { MB.mx = Number(arguments[0]); MB.my = Number(arguments[1]); MB.chain = 0; }
                            else if (name === 'lineTo') {
                                const lx = Number(arguments[0]), ly = Number(arguments[1]);
                                if (MB.chain === 0 && Number.isFinite(MB.mx) && Number.isFinite(lx)) MB.segs.push([MB.mx, MB.my, lx, ly]);
                                MB.chain++;
                                if (MB.chain > MB.maxChain) MB.maxChain = MB.chain;
                            } else if (name === 'setLineDash') {
                                MB.dash = (Array.isArray(arguments[0]) && arguments[0].length > 0) ? 1 : 0;
                            } else if (name === 'closePath' || name === 'arc' || name === 'rect' || name === 'quadraticCurveTo' || name === 'bezierCurveTo' || name === 'translate' || name === 'rotate' || name === 'scale' || name === 'transform') {
                                MB.bad = true;
                            } else if (name === 'stroke' && !MB.bad && MB.maxChain <= 1 && MB.segs.length > 0 && MB.segs.length <= 12) {
                                const lw = Math.max(1, Math.min(60, Number(ctx.lineWidth) || 2));
                                const col = typeof ctx.strokeStyle === 'string' ? ctx.strokeStyle : '';
                                if (CORE.isValidFxColor && CORE.isValidFxColor(col) && CORE.enqueueNativeFx) {
                                    for (let si = 0; si < MB.segs.length; si++) {
                                        const sg = MB.segs[si];
                                        const dx = sg[2] - sg[0], dy = sg[3] - sg[1];
                                        const len2 = dx * dx + dy * dy;
                                        if (len2 >= 135 * 135) {
                                            CORE.enqueueNativeFx(fxQ, ['fx', 'beam', sg[0], sg[1], lw, MB.dash ? 1 : 0, col, 4, sg[2], sg[3]], 96);
                                        }
                                    }
                                }
                            }
                        } catch (e) { }
                    }
                    return orig.apply(ctx, arguments);
                };
            };
            meth('beginPath', 'B'); meth('closePath', 'Z'); meth('moveTo', 'M'); meth('lineTo', 'L');
            meth('arc', 'A', 3, a => [a[0], a[1], a[2], a[3], a[4], a[5] ? 1 : 0]);
            meth('ellipse', 'E', 3, a => [a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7] ? 1 : 0]);
            meth('quadraticCurveTo', 'Q'); meth('bezierCurveTo', 'C'); meth('rect', 'R'); meth('arcTo', 'T');
            meth('fill', 'F', 1, () => []); meth('stroke', 'S'); meth('fillRect', 'P'); meth('strokeRect', 'O');
            meth('save', 'V'); meth('restore', 'W'); meth('translate', 'X'); meth('rotate', 'Y', 4); meth('scale', 'D', 4); meth('transform', 'U', 4);
            meth('clip', 'K', 1, () => []);
            meth('setLineDash', 'I', 1, a => (Array.isArray(a[0]) ? a[0].slice(0, 6) : []));
            meth('fillText', 't', 1, a => [encodeURIComponent(String(a[0]).slice(0, 40)), a[1], a[2]]);
            for (const n of ['setTransform', 'resetTransform', 'reset', 'drawImage', 'putImageData', 'createPattern']) {
                const orig = ctx[n]; if (typeof orig !== 'function') continue;
                ctx[n] = function () {
                    if (VM.cur && !VM.paused && n !== 'createPattern') VM.bad = true;
                    if (mbActive()) MB.bad = true;
                    return orig.apply(ctx, arguments);
                };
            }
            const mkGrad = (name, code) => {
                const orig = ctx[name]; if (typeof orig !== 'function') return;
                ctx[name] = function () {
                    const g = orig.apply(ctx, arguments);
                    if (g) {
                        g._vid = (VM.grads = (VM.grads + 1) % 1000000) + 1;
                        const args = [g._vid, ...arguments];
                        g._def = [vmStr(code, args, 1)];                                   // remembered, so a gradient made OUTSIDE a recorded phase (m.bodyGradient) can still be sent
                        if (VM.cur && !VM.paused) { VM.cur.ops.push(g._def[0]); (VM.cur.em || (VM.cur.em = new Set())).add(g._vid); }
                        const add = g.addColorStop;
                        g.addColorStop = function (o, col) {
                            try { const st = vmStr('s', [g._vid, vmNum(o, 3), vmCol(col)]); if (g._def.length < 12) g._def.push(st); if (VM.cur && !VM.paused && VM.cur.em && VM.cur.em.has(g._vid)) VM.cur.ops.push(st); } catch (e) { }
                            return add.call(g, o, col);
                        };
                    }
                    return g;
                };
            };
            mkGrad('createLinearGradient', 'q'); mkGrad('createRadialGradient', 'r');
            const prop = (name, code, kind) => {
                const d = Object.getOwnPropertyDescriptor(proto, name); if (!d || !d.set) return;
                Object.defineProperty(ctx, name, {
                    configurable: true, enumerable: true,
                    get() { return d.get.call(ctx); },
                    set(v) {
                        if (VM.cur && !VM.paused) {
                            if (kind === 'col') { if (typeof v === 'string') vmRec(code, [vmCol(v)]); else if (v && v._vid) {
                                const c = VM.cur;
                                if (v._def && !(c.em && c.em.has(v._vid))) { for (const d of v._def) c.ops.push(d); (c.em || (c.em = new Set())).add(v._vid); }
                                vmRec(code, ['@' + v._vid]);
                            } }
                            else if (kind === 'str') vmRec(code, [String(v).replace(/[;,]/g, '')]);
                            else vmRec(code, [v], 3);
                        }
                        d.set.call(ctx, v);
                    }
                });
            };
            prop('globalAlpha', 'a', 'num'); prop('fillStyle', 'c', 'col'); prop('strokeStyle', 'd', 'col'); prop('lineWidth', 'e', 'num');
            prop('lineCap', 'f', 'str'); prop('lineJoin', 'g', 'str'); prop('miterLimit', 'h', 'num'); prop('globalCompositeOperation', 'i', 'str');
            prop('lineDashOffset', 'J', 'num'); prop('font', 'k', 'str'); prop('textAlign', 'n', 'str');
        }
        function vmBegin(kind, key, ax, ay, vx, vy) {
            if (VM.cur) return false;
            VM.cur = { kind, key, ax: ax || 0, ay: ay || 0, vx: vx || 0, vy: vy || 0, ops: [] }; VM.bad = false; return true;
        }
        function vmEnd() {
            const c = VM.cur; VM.cur = null; if (!c) return;
            if (c.ops.length && !VM.bad) {
                let str = c.ops.join(';');
                if (str.length > 4200) {
                    const cut = str.lastIndexOf(';', 4200);
                    str = cut > 0 ? str.slice(0, cut) : str.slice(0, 4200);
                }
                const prev = VM.latest.get(c.key);
                // A one-frame flash can be overwritten by the next, plainer frame before the next 20 Hz packet leaves. Remember the
                // most elaborate drawing since the last packet and send it as a short "flash" group as well.
                let pk = null;
                if (prev && prev.f >= VM.sentFrame) {
                    pk = prev.pk;
                    const cand = prev.s, cur = pk ? pk.s : null;
                    if (cand.length > str.length * 1.3 + 60 && (!cur || cand.length > cur.length)) pk = { s: cand, ax: prev.ax, ay: prev.ay, vx: prev.vx, vy: prev.vy };
                    else if (str.length > cand.length * 1.3 + 60 && (!cur || str.length > cur.length)) pk = { s: str, ax: c.ax, ay: c.ay, vx: c.vx, vy: c.vy };
                }
                VM.latest.set(c.key, { k: c.kind, ax: c.ax, ay: c.ay, vx: c.vx, vy: c.vy, s: str, f: VM.frame, pk });
            }
        }
        function vmPhase(obj, key, gkey, kind) {
            if (!obj || typeof obj[key] !== 'function') { HOOKS['vm.' + gkey] = false; return; }
            let raw = obj[key];
            const wrapper = function () {
                if (gkey === 'skin' && S.dead && !S.solo) return;                       // an eliminated player's own body is not drawn (it would float above the teammate being spectated)
                if (!VM.active || VM.cur) return raw.apply(this, arguments);
                const p = m.pos || player.position;
                vmBegin(kind, gkey, p.x, p.y, 0, 0);
                try { return raw.apply(this, arguments); } finally { vmEnd(); }
            };
            Object.defineProperty(obj, key, { configurable: true, enumerable: true, get() { return wrapper; }, set(f) { if (f !== wrapper && typeof f === 'function') raw = f; } });
            HOOKS['vm.' + gkey] = true;
        }
        function installPhases() {
            wrapFn(simulation, 'loop', 'mp.impDiffPass', orig => function () {
                try { return orig.apply(this, arguments); }
                finally {
                    if (S._tickImpSnap) {
                        try { impDiff(S._tickImpSnap); } catch (e) { }
                        S._tickImpSnap = null;
                    }
                }
            });
            vmPhase(m, 'hold', 'hold', 0);
            vmPhase(m, 'draw', 'skin', 0);                 // the player's real body / legs / skin, whatever skin or tech changed it
            vmPhase(b, 'fire', 'fire', 0);
            vmPhase(b, 'altFire', 'altfire', 0);
            vmPhase(b, 'doPersistentGuns', 'pguns', 2);
            if (typeof tech !== 'undefined' && typeof tech.drawModTechWorld === 'function') vmPhase(tech, 'drawModTechWorld', 'mtw', 2);
            if (typeof m !== 'undefined' && m.classSystem && typeof m.classSystem.draw === 'function') vmPhase(m.classSystem, 'draw', 'cls', 2);
            // per-bullet groups (own velocity => smooth extrapolation on the other screens)
            const rawBD = b.bulletDo;
            if (typeof rawBD === 'function' && /bullet\[i\]\.do\(\)/.test(Function.prototype.toString.call(rawBD))) {
                let raw = rawBD;
                const wrapper = function () {
                    if (!VM.active || VM.cur) return raw.apply(this, arguments);
                    for (let i = 0, len = bullet.length; i < len; i++) {
                        const bl = bullet[i]; if (!bl) continue;
                        if (!bl._vid) bl._vid = ++VM.gid;
                        const v = bl.velocity || { x: 0, y: 0 }, pos = bl.position || { x: 0, y: 0 };
                        vmBegin(1, 'b' + bl._vid, pos.x, pos.y, v.x, v.y);
                        try { bl.do(); } finally { vmEnd(); }
                    }
                };
                Object.defineProperty(b, 'bulletDo', { configurable: true, enumerable: true, get() { return wrapper; }, set(f) { if (f !== wrapper && typeof f === 'function') raw = f; } });
                HOOKS['vm.bulletDo'] = true;
            } else HOOKS['vm.bulletDo'] = false;
            // ephemera created by OUR player's code (not by the level, mobs or network handlers) are mirrored too
            const tagArr = () => {
                const arr = simulation.ephemera;
                if (!Array.isArray(arr) || VM.epArr === arr) return;
                VM.epArr = arr; const push = Array.prototype.push;
                arr.push = function () { if (!(S.levelPhase > 0 || S.mobPhase > 0 || S.netCtx > 0)) for (let i = 0; i < arguments.length; i++) { const x = arguments[i]; if (x && typeof x === 'object') x._own = 1; } return push.apply(this, arguments); };
            };
            VM.ensureEphemeraTag = tagArr;
            tagArr();
            const rawEph = simulation.runEphemera;
            if (typeof rawEph === 'function' && /ephemera\[i\]/.test(Function.prototype.toString.call(rawEph))) {
                let raw = rawEph;
                const wrapper = function () {
                    tagArr();
                    if (!VM.active || VM.cur) return raw.apply(this, arguments);
                    for (let i = simulation.ephemera.length - 1; i >= 0; i--) {
                        const e = simulation.ephemera[i]; if (!e) continue;
                        if (e._own) {
                            if (!e._vid) e._vid = ++VM.gid;
                            vmBegin(2, 'e' + e._vid, 0, 0, 0, 0);
                            try { e.do(); } finally { vmEnd(); }
                        } else e.do();
                    }
                };
                Object.defineProperty(simulation, 'runEphemera', { configurable: true, enumerable: true, get() { return wrapper; }, set(f) { if (f !== wrapper && typeof f === 'function') raw = f; } });
                HOOKS['vm.ephemera'] = true;
            } else HOOKS['vm.ephemera'] = false;
            wrapFn(mobs, 'loop', 'vm.mobs.loop', orig => function () { S.mobPhase = (S.mobPhase | 0) + 1; try { return orig.apply(this, arguments); } finally { S.mobPhase--; } });
            wrapFn(level, 'start', 'vm.level.start', orig => function () { S.levelPhase = (S.levelPhase | 0) + 1; try { return orig.apply(this, arguments); } finally { S.levelPhase--; } });
        }
        function drawNativePeerFx() {
            if (!nativeFx.length || typeof ctx === 'undefined') return;
            const vp = typeof simulation !== 'undefined' && simulation.getViewBounds ? simulation.getViewBounds(280) : null;
            const fxHelper = typeof simulation !== 'undefined' && simulation.fx && simulation.fx.drawGlow ? simulation.fx : null;
            const TAU = Math.PI * 2;
            withoutVm(() => {
                for (let i = 0; i < nativeFx.length; i++) {
                    const fx = nativeFx[i];
                    if (vp) {
                        if (fx.kind === 'beam' && Number.isFinite(fx.x2) && Number.isFinite(fx.y2)) {
                            const bMinX = Math.min(fx.x, fx.x2) - fx.r;
                            const bMaxX = Math.max(fx.x, fx.x2) + fx.r;
                            const bMinY = Math.min(fx.y, fx.y2) - fx.r;
                            const bMaxY = Math.max(fx.y, fx.y2) + fx.r;
                            if (bMaxX < vp.minX || bMinX > vp.maxX || bMaxY < vp.minY || bMinY > vp.maxY) continue;
                        } else if (fx.x + fx.r < vp.minX || fx.x - fx.r > vp.maxX || fx.y + fx.r < vp.minY || fx.y - fx.r > vp.maxY) continue;
                    }
                    const frac = Math.max(0, Math.min(1, fx.t / Math.max(1, fx.maxT)));
                    const prog = 1 - frac;
                    if (fx.kind === 'glow') {
                        if (fxHelper) {
                            const rgb = fxHelper.parseColor(fx.col, 168, 85, 247);
                            fxHelper.drawGlow(ctx, fx.x, fx.y, fx.r * (0.75 + 0.35 * prog), rgb[0], rgb[1], rgb[2], 0.85 * frac);
                        } else {
                            ctx.save();
                            ctx.globalAlpha = 0.45 * frac;
                            ctx.fillStyle = fx.col;
                            ctx.beginPath(); ctx.arc(fx.x, fx.y, fx.r, 0, TAU); ctx.fill();
                            ctx.restore();
                        }
                    } else if (fx.kind === 'ring' || fx.kind === 'burst') {
                        const rad = fx.r * (fx.kind === 'burst' ? (0.25 + 0.75 * prog) : (0.35 + 0.65 * prog));
                        if (fxHelper && fx.kind === 'burst') {
                            const rgb = fxHelper.parseColor(fx.col, 249, 115, 22);
                            fxHelper.drawGlow(ctx, fx.x, fx.y, rad * 0.9, rgb[0], rgb[1], rgb[2], 0.48 * frac);
                        }
                        ctx.save();
                        ctx.globalAlpha = frac;
                        ctx.strokeStyle = fx.col;
                        ctx.lineWidth = Math.max(1.5, (fx.kind === 'burst' ? 7 : 4.5) * frac);
                        ctx.beginPath(); ctx.arc(fx.x, fx.y, rad, 0, TAU); ctx.stroke();
                        ctx.restore();
                    } else if (fx.kind === 'slash') {
                        ctx.save();
                        ctx.globalAlpha = frac;
                        ctx.strokeStyle = fx.col;
                        ctx.lineWidth = Math.max(1.5, 6 * frac);
                        ctx.lineCap = 'round';
                        ctx.beginPath();
                        ctx.arc(fx.x, fx.y, fx.r, fx.ang - 0.85, fx.ang + 0.85);
                        ctx.stroke();
                        ctx.restore();
                    } else if (fx.kind === 'beam' && Number.isFinite(fx.x2) && Number.isFinite(fx.y2)) {
                        ctx.save();
                        ctx.globalAlpha = Math.min(1, 0.35 + 0.65 * frac);
                        ctx.strokeStyle = fx.col;
                        ctx.lineWidth = Math.max(1.5, fx.r * Math.max(0.55, frac));
                        ctx.lineCap = 'round';
                        if (fx.ang >= 0.5) ctx.setLineDash([70, 26]);
                        ctx.beginPath();
                        ctx.moveTo(fx.x, fx.y);
                        ctx.lineTo(fx.x2, fx.y2);
                        ctx.stroke();
                        ctx.restore();
                    }
                }
            });
        }
        function emitFx(kind, opts) {
            if (!hasPeers() || !S.inGame || S.solo || S.loading || !opts || !CORE.enqueueNativeFx) return false;
            const entry = ['fx', kind, opts.x, opts.y, opts.r, opts.ang || 0, opts.color || '#38bdf8', opts.frames || 16];
            if (Number.isFinite(opts.x2) && Number.isFinite(opts.y2)) entry.push(opts.x2, opts.y2);
            CORE.enqueueNativeFx(fxQ, entry, 72);
            return true;
        }
        function installVisualMirror() {
            try { installRecorder(); installPhases(); installMobFx(); wrapFn(b, 'bulletDraw', 'mp.timeDilatedGhosts', orig => function () { const r = orig.apply(this, arguments); try { if (S.inGame && !S.solo) { drawNativePeerFx(); if (m.isTimeDilated) for (const g of ghosts.values()) if (g && g.do) g.do(); } } catch (e) { } return r; }); } catch (e) { console.warn('[MP] visual mirror failed to install', e); }
            Matter.Events.on(engine, 'afterUpdate', () => {
                VM.frame++;
                VM.active = !!(S.inGame && !S.loading && !S.solo && !S.paused && !S.dead && hasPeers());
                if (!S.isHost && S.inGame && !S.loading && !S.solo && hasPeers()) {
                    S._tickImpSnap = impSnap();
                } else {
                    S._tickImpSnap = null;
                }
            });
        }
        // serialise what was drawn since the last packet (kind 0 first: field / gun, then bullets, then ephemera)
        function vmSnap() {
            const out = []; let size = 0;
            const items = [...VM.latest.entries()].filter(([k, g]) => g.f >= VM.sentFrame).sort((a, b2) => a[1].k - b2[1].k);
            for (const [k, g] of items) {
                if (size + g.s.length > 14000) break;
                size += g.s.length + 40;
                out.push([g.k, k, q(g.ax, 10) / 10, q(g.ay, 10) / 10, q(g.vx, 100) / 100, q(g.vy, 100) / 100, g.s]);
                if (g.pk && g.f >= VM.sentFrame && size + g.pk.s.length < 14000) {                      // flash group: kind 10 + original kind
                    size += g.pk.s.length + 40;
                    out.push([10 + g.k, k + '*', q(g.pk.ax, 10) / 10, q(g.pk.ay, 10) / 10, q(g.pk.vx, 100) / 100, q(g.pk.vy, 100) / 100, g.pk.s]);
                }
                g.pk = null;
            }
            VM.sentFrame = VM.frame + 1;
            for (const [k, g] of VM.latest) if (g.f < VM.frame - 40) VM.latest.delete(k);
            return out;
        }
        function vmParse(list, st) {
            if (!Array.isArray(list)) return null;
            const groups = []; let total = 0, hasHold = false;
            for (const e of list.slice(0, 160)) {
                if (!Array.isArray(e) || e.length < 7 || typeof e[6] !== 'string' || e[6].length > 34000) continue;
                const kind = e[0] | 0, ax = Number(e[2]), ay = Number(e[3]), vx = Number(e[4]), vy = Number(e[5]);
                if (![ax, ay, vx, vy].every(Number.isFinite) || Math.abs(vx) > 500 || Math.abs(vy) > 500) continue;
                const ops = [];
                for (const part of e[6].split(';')) {
                    if (!part) continue;
                    const code = part[0], a = part.length > 1 ? part.slice(1).split(',') : [];
                    let op = null;
                    if (code in VM_ARGS) {
                        if (a.length !== VM_ARGS[code]) continue;
                        const n = a.map(Number); if (!n.every(Number.isFinite) || n.some(v => Math.abs(v) > 1e7)) continue;
                        if (code === 'A' && n[2] > 20000) continue; if (code === 'D' && (Math.abs(n[0]) > 100 || Math.abs(n[1]) > 100)) continue;
                        op = [code, ...n];
                    } else if (code === 'I') { const n = a.map(Number).filter(Number.isFinite).slice(0, 6); op = ['I', n]; }
                    else if (code === 'c' || code === 'd' || code === 'm') {
                        const v = a[0] || ''; if (v[0] === '@' && code !== 'm') op = [code, v]; else if (v[0] === '~') { const col = v.slice(1).replace(/\|/g, ','); if (VM_COLOR.test(col)) op = [code, col]; }
                    } else if (code === 'q' && a.length === 5) { const n = a.map(Number); if (n.every(Number.isFinite)) op = ['q', ...n]; }
                    else if (code === 'r' && a.length === 7) { const n = a.map(Number); if (n.every(Number.isFinite)) op = ['r', ...n]; }
                    else if (code === 's' && a.length === 3) { const col = (a[2] || '').slice(1).replace(/\|/g, ','); const n0 = Number(a[0]), n1 = Number(a[1]); if (a[2] && a[2][0] === '~' && VM_COLOR.test(col) && Number.isFinite(n0) && n1 >= 0 && n1 <= 1) op = ['s', n0, n1, col]; }
                    else if (code === 'f') { if (VM_CAP.has(a[0])) op = ['f', a[0]]; }
                    else if (code === 'g') { if (VM_JOIN.has(a[0])) op = ['g', a[0]]; }
                    else if (code === 'i') { if (VM_COMP.has(a[0])) op = ['i', a[0]]; }
                    else if (code === 'k') { if (/^[0-9a-z .'"\-]{1,40}$/i.test(a[0] || '')) op = ['k', a[0]]; }
                    else if (code === 'n') { if (['left', 'right', 'center', 'start', 'end'].includes(a[0])) op = ['n', a[0]]; }
                    else if (code === 't' && a.length === 3) { const x = Number(a[1]), y = Number(a[2]); if (Number.isFinite(x) && Number.isFinite(y)) { let tx = ''; try { tx = decodeURIComponent(a[0]).slice(0, 40); } catch (er) { } op = ['t', tx, x, y]; } }
                    if (op) ops.push(op);
                }
                total += ops.length; if (total > 34000) break;
                if (ops.length) { groups.push({ k: kind, ax, ay, vx, vy, ops, key: String(e[1]) }); if (kind === 0) hasHold = true; }
            }
            return { g: groups, t: st, at: now(), hasHold };
        }
        function vmRun(ops) {
            let depth = 0; const grads = new Map();
            const style = (v) => (v[0] === '@' ? (grads.get(Number(v.slice(1))) || 'rgba(0,0,0,0)') : v);
            for (const o of ops) {
                const c = o[0];
                switch (c) {
                    case 'B': ctx.beginPath(); break; case 'Z': ctx.closePath(); break;
                    case 'M': ctx.moveTo(o[1], o[2]); break; case 'L': ctx.lineTo(o[1], o[2]); break;
                    case 'A': ctx.arc(o[1], o[2], Math.max(0, o[3]), o[4], o[5], !!o[6]); break;
                    case 'E': ctx.ellipse(o[1], o[2], Math.max(0, o[3]), Math.max(0, o[4]), o[5], o[6], o[7], !!o[8]); break;
                    case 'Q': ctx.quadraticCurveTo(o[1], o[2], o[3], o[4]); break;
                    case 'C': ctx.bezierCurveTo(o[1], o[2], o[3], o[4], o[5], o[6]); break;
                    case 'R': ctx.rect(o[1], o[2], o[3], o[4]); break; case 'T': ctx.arcTo(o[1], o[2], o[3], o[4], Math.max(0, o[5])); break;
                    case 'F': ctx.fill(); break; case 'S': ctx.stroke(); break; case 'K': ctx.clip(); break;
                    case 'P': ctx.fillRect(o[1], o[2], o[3], o[4]); break; case 'O': ctx.strokeRect(o[1], o[2], o[3], o[4]); break;
                    case 'V': if (depth < 24) { ctx.save(); depth++; } break; case 'W': if (depth > 0) { ctx.restore(); depth--; } break;
                    case 'X': ctx.translate(o[1], o[2]); break; case 'Y': ctx.rotate(o[1]); break; case 'D': ctx.scale(o[1], o[2]); break; case 'U': ctx.transform(o[1], o[2], o[3], o[4], o[5], o[6]); break;
                    case 'I': ctx.setLineDash(o[1]); break;
                    case 'a': ctx.globalAlpha = Math.max(0, Math.min(1, o[1])); break; case 'e': ctx.lineWidth = Math.max(0, Math.min(500, o[1])); break;
                    case 'h': ctx.miterLimit = Math.max(1, Math.min(100, o[1])); break; case 'J': ctx.lineDashOffset = o[1]; break; case 'l': ctx.shadowBlur = Math.max(0, Math.min(200, o[1])); break;
                    case 'c': ctx.fillStyle = style(o[1]); break; case 'd': ctx.strokeStyle = style(o[1]); break; case 'm': ctx.shadowColor = o[1]; break;
                    case 'f': ctx.lineCap = o[1]; break; case 'g': ctx.lineJoin = o[1]; break; case 'i': ctx.globalCompositeOperation = o[1]; break;
                    case 'k': ctx.font = o[1]; break; case 'n': ctx.textAlign = o[1]; break;
                    case 't': ctx.fillText(o[1], o[2], o[3]); break;
                    case 'q': grads.set(o[1], ctx.createLinearGradient(o[2], o[3], o[4], o[5])); break;
                    case 'r': grads.set(o[1], ctx.createRadialGradient(o[2], o[3], Math.max(0, o[4]), o[5], o[6], Math.max(0, o[7]))); break;
                    case 's': { const g = grads.get(o[1]); if (g) { try { g.addColorStop(o[2], o[3]); } catch (e) { } } break; }
                }
            }
            while (depth-- > 0) ctx.restore();
        }
        const hasSkinVm = p => {
            const { he } = histBracket(p);
            const activeVm = (he && he.vm && he.vm.g && he.vm.g.length) ? he.vm : p.vm;
            return !!(activeVm && now() - activeVm.at < 350 && activeVm.g.some(g => g.key === 'skin'));
        };
        function drawVm(p) {
            const vm = p.vm; if (!vm || now() - vm.at > 350 || VM.cur) return;
            const cur = p.cur;
            const { he, heNext, alpha, renderAt } = histBracket(p);
            const activeVm = (he && he.vm && he.vm.g && he.vm.g.length) ? he.vm : vm;
            if (!activeVm || !activeVm.g.length) return;
            const nextBullets = new Map();
            if (heNext && heNext.vm && Array.isArray(heNext.vm.g)) {
                for (const ng of heNext.vm.g) if (ng.k === 1) nextBullets.set(ng.key, ng);
            }
            const fr = he ? Math.max(0, Math.min(5, (renderAt - he.t) / stepMs())) : 0;
            const vp = typeof simulation !== 'undefined' && simulation.getViewBounds ? simulation.getViewBounds(320) : null;
            for (const g0 of activeVm.g) {
                const flash = g0.k >= 10;
                if (flash && (now() - activeVm.at > 130)) continue;                                    // flashes are shown briefly, once
                const g = flash ? { ...g0, k: g0.k - 10 } : g0;
                let dx = 0, dy = 0, wx = g.ax, wy = g.ay;
                if (g.k === 0) { if (!cur) continue; if (/^hold/.test(g.key) && p.fm === 7) continue; dx = cur.x - g.ax; dy = cur.y - g.ay; wx = cur.x; wy = cur.y; }   // cloaking: its big white circle is a view effect for the owner only
                else if (g.k === 1) {
                    const ng = nextBullets.get(g.key);
                    if (ng) { dx = (ng.ax - g.ax) * alpha; dy = (ng.ay - g.ay) * alpha; wx = g.ax + dx; wy = g.ay + dy; }
                    else { dx = g.vx * fr; dy = g.vy * fr; wx = g.ax + dx; wy = g.ay + dy; }
                }
                if (vp && g.k !== 2 && (wx < vp.minX || wx > vp.maxX || wy < vp.minY || wy > vp.maxY)) continue;
                ctx.save();
                try {
                    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.lineWidth = 1; ctx.lineCap = 'butt'; ctx.lineJoin = 'miter'; ctx.setLineDash([]); ctx.shadowBlur = 0;
                    ctx.translate(dx, dy); vmRun(g.ops);
                } catch (e) { errCount.vm = (errCount.vm | 0) + 1; }
                ctx.restore();
            }
        }

        // ------------------------------------------------------------------ ghosts (other players, equipped weapons, upgraded fields & mod visuals)
        function recentAct(p, windowMs) {
            if (!p.acts || !p.acts.length) return null;
            const t = now();
            for (let i = p.acts.length - 1; i >= 0; i--) {
                if (t - p.acts[i].at <= windowMs) return p.acts[i];
            }
            return null;
        }
        function drawRemoteWeapon(p, s, flash) {
            if (p._skipBaseWeapon) { p._skipBaseWeapon = false; return; }
            const gName = String(p.gunName || (p.loadout && p.loadout.gun) || (typeof b !== 'undefined' && b.guns && Number.isInteger(p.gunIdx) && b.guns[p.gunIdx] && b.guns[p.gunIdx].name) || '').toLowerCase();
            if (!gName && (p.gunIdx == null || p.gunIdx === 255)) return;
            const act = recentAct(p, 190);
            const age = act ? (now() - act.at) : 999;
            const swingT = act ? Math.max(0, 1 - age / 190) : 0;
            const recoil = act ? Math.max(0, 1 - age / 120) * 6 : 0;
            ctx.save();
            ctx.translate(s.x, s.y);
            ctx.rotate(s.a);
            if (gName === 'sword') {
                const swing = swingT > 0 ? Math.sin(swingT * Math.PI) * 1.15 : 0;
                ctx.rotate(swing);
                // Katana hilt + gold tsuba + tapered blade
                ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 5; ctx.lineCap = 'round';
                ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(28, 0); ctx.stroke();
                ctx.strokeStyle = '#eab308'; ctx.lineWidth = 3;
                ctx.beginPath(); ctx.moveTo(29, -8); ctx.lineTo(29, 8); ctx.stroke();
                ctx.fillStyle = flash ? '#fecaca' : '#e2e8f0'; ctx.strokeStyle = '#334155'; ctx.lineWidth = 1.6;
                ctx.beginPath(); ctx.moveTo(30, -3.5); ctx.lineTo(78, -2); ctx.lineTo(86, 0.5); ctx.lineTo(78, 3); ctx.lineTo(30, 3); ctx.closePath();
                ctx.fill(); ctx.stroke();
                if (swingT > 0.15) {
                    ctx.beginPath(); ctx.arc(10, 0, 82, -0.75, 0.75);
                    ctx.strokeStyle = `rgba(14,165,233,${(swingT * 0.65).toFixed(2)})`; ctx.lineWidth = 6 * swingT; ctx.stroke();
                }
            } else if (gName === 'scythe') {
                const swing = swingT > 0 ? Math.sin(swingT * Math.PI) * 1.35 : 0;
                ctx.rotate(swing);
                ctx.strokeStyle = '#18181b'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
                ctx.beginPath(); ctx.moveTo(-12, 6); ctx.lineTo(56, -4); ctx.stroke();
                ctx.fillStyle = '#0f172a'; ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(54, -4); ctx.quadraticCurveTo(86, -12, 82, 26); ctx.quadraticCurveTo(68, 4, 48, 0); ctx.closePath();
                ctx.fill(); ctx.stroke();
                if (swingT > 0.1) {
                    ctx.beginPath(); ctx.arc(0, 0, 86, -0.9, 0.9);
                    ctx.strokeStyle = `rgba(56,189,248,${(swingT * 0.6).toFixed(2)})`; ctx.lineWidth = 7 * swingT; ctx.stroke();
                }
            } else if (gName === 'spear') {
                const thrust = swingT > 0 ? Math.sin(swingT * Math.PI) * 24 : 0;
                ctx.translate(thrust, 0);
                ctx.strokeStyle = '#475569'; ctx.lineWidth = 4;
                ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(64, 0); ctx.stroke();
                ctx.fillStyle = '#cbd5e1'; ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 1.6;
                ctx.beginPath(); ctx.moveTo(64, -5); ctx.lineTo(88, 0); ctx.lineTo(64, 5); ctx.closePath(); ctx.fill(); ctx.stroke();
            } else if (gName === 'harpoon') {
                ctx.translate(-recoil, 0);
                ctx.strokeStyle = '#334155'; ctx.lineWidth = 4;
                ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(54, 0); ctx.stroke();
                ctx.fillStyle = '#0f172a'; ctx.fillRect(22, -5.5, 16, 11);
                ctx.fillStyle = '#cbd5e1'; ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(52, -5.5); ctx.lineTo(74, 0); ctx.lineTo(52, 5.5); ctx.lineTo(56, 0); ctx.closePath();
                ctx.fill(); ctx.stroke();
            } else if (gName === 'rebar') {
                ctx.translate(-recoil, 0);
                ctx.fillStyle = '#334155'; ctx.fillRect(22, -7, 26, 14);
                ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 3.5;
                ctx.beginPath(); ctx.moveTo(26, 0); ctx.lineTo(60, 0); ctx.stroke();
                ctx.strokeStyle = '#f97316'; ctx.lineWidth = 1.5;
                ctx.beginPath(); ctx.moveTo(48, 0); ctx.lineTo(60, 0); ctx.stroke();
            } else if (gName === 'blast') {
                ctx.translate(-recoil, 0);
                ctx.fillStyle = '#1e293b';
                ctx.beginPath(); ctx.moveTo(20, -5); ctx.lineTo(48, -11); ctx.lineTo(48, 11); ctx.lineTo(20, 5); ctx.closePath(); ctx.fill();
            } else if (gName === 'flank') {
                ctx.fillStyle = '#333';
                ctx.fillRect(20, -4.5, 24, 9);
                ctx.fillRect(-44, -4.5, 24, 9);
            } else if (gName === 'sniper') {
                ctx.translate(-recoil, 0);
                ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 4;
                ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(66, 0); ctx.stroke();
                ctx.fillStyle = '#334155'; ctx.fillRect(26, -7, 14, 4);
                ctx.beginPath(); ctx.moveTo(66, 0); ctx.lineTo(420, 0);
                ctx.strokeStyle = 'rgba(239,68,68,0.22)'; ctx.lineWidth = 1.2; ctx.stroke();
            } else if (gName === 'portal gun') {
                ctx.fillStyle = '#f8fafc'; ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 2;
                ctx.beginPath(); ctx.roundRect ? ctx.roundRect(18, -6, 26, 12, 4) : ctx.rect(18, -6, 26, 12);
                ctx.fill(); ctx.stroke();
                ctx.fillStyle = (simulation.cycle & 32) ? '#00d8ff' : '#ff7a00';
                ctx.fillRect(26, -2.5, 10, 5);
            } else if (gName === 'ferrofluid') {
                ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 3;
                ctx.beginPath(); ctx.arc(34, 0, 8, 0, 2 * Math.PI); ctx.stroke();
                const ph = simulation.cycle * 0.14;
                ctx.fillStyle = '#0f172a';
                ctx.beginPath(); ctx.arc(34 + Math.cos(ph) * 4, Math.sin(ph) * 4, 4.5, 0, 2 * Math.PI); ctx.fill();
            } else if (gName === 'rail arc') {
                ctx.translate(-recoil, 0);
                ctx.fillStyle = '#1e293b'; ctx.fillRect(20, -5, 32, 10);
                ctx.strokeStyle = '#38e1ff'; ctx.lineWidth = 2.5;
                ctx.beginPath(); ctx.moveTo(28, -6); ctx.lineTo(56, -3); ctx.moveTo(28, 6); ctx.lineTo(56, 3); ctx.stroke();
            } else if (gName === 'glaive') {
                ctx.translate(-recoil, 0);
                ctx.save(); ctx.translate(36, 0); ctx.rotate(simulation.cycle * 0.12);
                ctx.fillStyle = '#4f46e5'; ctx.strokeStyle = '#c4b5fd'; ctx.lineWidth = 1.8;
                ctx.beginPath();
                for (let k = 0; k < 6; k++) {
                    const ka = (k / 6) * 2 * Math.PI;
                    if (k === 0) ctx.moveTo(Math.cos(ka) * 10, Math.sin(ka) * 10);
                    else ctx.lineTo(Math.cos(ka) * 10, Math.sin(ka) * 10);
                }
                ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
            } else if (gName === 'frost lance') {
                ctx.translate(-recoil, 0);
                ctx.fillStyle = '#bae6fd'; ctx.strokeStyle = '#0284c7'; ctx.lineWidth = 1.6;
                ctx.beginPath(); ctx.moveTo(16, -3); ctx.lineTo(58, -4.5); ctx.lineTo(68, 0); ctx.lineTo(58, 4.5); ctx.lineTo(16, 3); ctx.closePath();
                ctx.fill(); ctx.stroke();
            } else if (gName === 'plasma whip') {
                ctx.fillStyle = '#3b0764'; ctx.fillRect(18, -4.5, 22, 9);
                ctx.fillStyle = '#e879f9'; ctx.fillRect(36, -3, 8, 6);
            } else if (gName === 'crossbow') {
                ctx.translate(-recoil, 0);
                ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3.5;
                ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(52, 0); ctx.stroke();
                ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2.5;
                ctx.beginPath(); ctx.moveTo(38, -14); ctx.quadraticCurveTo(50, 0, 38, 14); ctx.stroke();
            } else if (gName === 'nanite') {
                ctx.translate(-recoil, 0);
                ctx.fillStyle = '#064e3b'; ctx.fillRect(20, -6, 24, 12);
                ctx.fillStyle = '#10b981'; ctx.fillRect(40, -4, 6, 8);
            } else if (gName === 'resonator') {
                ctx.translate(-recoil, 0);
                ctx.strokeStyle = '#eab308'; ctx.lineWidth = 3.5;
                ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(36, 0); ctx.moveTo(36, -8); ctx.lineTo(54, -8); ctx.moveTo(36, 8); ctx.lineTo(54, 8); ctx.stroke();
            } else if (gName === 'vortex') {
                ctx.translate(-recoil, 0);
                ctx.fillStyle = '#3b0764'; ctx.fillRect(18, -7, 22, 14);
                ctx.strokeStyle = '#c084fc'; ctx.lineWidth = 3;
                ctx.beginPath(); ctx.arc(46, 0, 8, -Math.PI * 0.5, Math.PI * 0.5); ctx.stroke();
            } else if (gName === 'prism') {
                ctx.translate(-recoil, 0);
                ctx.fillStyle = '#f8fafc'; ctx.strokeStyle = '#ec4899'; ctx.lineWidth = 2;
                ctx.beginPath(); ctx.moveTo(22, -7); ctx.lineTo(44, 0); ctx.lineTo(22, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
            } else if (gName === 'magma') {
                ctx.translate(-recoil, 0);
                ctx.fillStyle = '#450a0a'; ctx.fillRect(18, -9, 28, 18);
                ctx.fillStyle = '#fb923c'; ctx.fillRect(42, -5, 5, 10);
            } else if (gName === 'needler') {
                ctx.translate(-recoil, 0);
                ctx.fillStyle = '#1e293b'; ctx.fillRect(20, -5, 28, 10);
                ctx.fillStyle = '#ec4899'; ctx.fillRect(26, -9, 10, 4);
            } else if (gName === 'tether') {
                ctx.translate(-recoil, 0);
                ctx.fillStyle = '#14532d'; ctx.fillRect(18, -5, 24, 10);
                ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 2.5;
                ctx.beginPath(); ctx.moveTo(42, -5); ctx.lineTo(52, -2); ctx.moveTo(42, 5); ctx.lineTo(52, 2); ctx.stroke();
            } else if (gName === 'scattergun') {
                ctx.translate(-recoil, 0);
                ctx.fillStyle = '#1e293b'; ctx.fillRect(18, -7, 28, 14);
                ctx.fillStyle = (simulation.cycle & 4) ? '#38bdf8' : '#e879f9'; ctx.fillRect(44, -4, 4, 8);
            } else if (gName === 'flail') {
                ctx.fillStyle = '#475569'; ctx.fillRect(16, -4, 18, 8);
            } else if (gName === 'chain lightning') {
                ctx.translate(-recoil, 0);
                ctx.fillStyle = '#0f172a'; ctx.fillRect(18, -5, 28, 10);
                ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2.5;
                ctx.beginPath(); ctx.moveTo(46, -5); ctx.lineTo(54, -2); ctx.moveTo(46, 5); ctx.lineTo(54, 2); ctx.stroke();
            } else if (gName === 'black hole launcher') {
                ctx.translate(-recoil, 0);
                ctx.fillStyle = '#1e1b4b'; ctx.fillRect(18, -8, 28, 16);
                ctx.beginPath(); ctx.arc(46, 0, 7, 0, 2 * Math.PI);
                ctx.fillStyle = '#09090b'; ctx.fill(); ctx.strokeStyle = '#a855f7'; ctx.lineWidth = 2; ctx.stroke();
            } else if (gName === 'turret deployer') {
                ctx.translate(-recoil, 0);
                ctx.fillStyle = '#334155'; ctx.fillRect(18, -7, 26, 14);
                ctx.fillStyle = '#0ea5e9'; ctx.fillRect(38, -4, 8, 8);
            } else if (gName === 'blueprint gun') {
                ctx.fillStyle = '#0369a1'; ctx.fillRect(18, -6, 26, 12);
                ctx.strokeStyle = '#bae6fd'; ctx.lineWidth = 1.6;
                ctx.strokeRect(22, -4, 18, 8);
            } else if (gName === 'flamethrower') {
                ctx.translate(-recoil, 0);
                ctx.fillStyle = '#7c2d12'; ctx.fillRect(18, -6, 28, 12);
                ctx.fillStyle = '#fb923c'; ctx.fillRect(46, -4, 7, 8);
            } else if (gName === 'summon gun') {
                ctx.fillStyle = '#4c1d95'; ctx.fillRect(18, -5, 24, 10);
                ctx.fillStyle = '#c084fc';
                ctx.beginPath(); ctx.moveTo(44, -6); ctx.lineTo(54, 0); ctx.lineTo(44, 6); ctx.closePath(); ctx.fill();
            } else if (gName === 'magnet gun') {
                ctx.fillStyle = '#334155'; ctx.fillRect(18, -5, 18, 10);
                ctx.strokeStyle = '#f43f5e'; ctx.lineWidth = 4;
                ctx.beginPath(); ctx.arc(44, 0, 9, -Math.PI * 0.6, Math.PI * 0.6, true); ctx.stroke();
            } else if (gName === 'shotgun') {
                ctx.translate(-recoil, 0);
                ctx.strokeStyle = '#333'; ctx.lineWidth = 9; ctx.lineCap = 'butt';
                ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(46, 0); ctx.stroke();
                ctx.fillStyle = '#0891b2'; ctx.fillRect(25, 2, 10, 4);
            } else if (gName === 'wave') {
                ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3.5;
                ctx.beginPath(); ctx.moveTo(20, -6); ctx.lineTo(42, -9); ctx.moveTo(20, 6); ctx.lineTo(42, 9); ctx.stroke();
                if (swingT > 0.1) {
                    ctx.beginPath(); ctx.arc(40, 0, 10 + (1 - swingT) * 14, -0.7, 0.7);
                    ctx.strokeStyle = '#0891b2'; ctx.lineWidth = 2.5; ctx.stroke();
                }
            } else if (gName === 'missiles' || gName === 'grenades') {
                ctx.translate(-recoil, 0);
                ctx.fillStyle = '#333'; ctx.fillRect(20, -7, 24, 14);
                ctx.fillStyle = gName === 'missiles' ? '#ef4444' : '#64748b'; ctx.fillRect(38, -4, 6, 8);
            } else if (gName === 'laser') {
                ctx.fillStyle = '#334155'; ctx.fillRect(20, -5, 24, 10);
                ctx.fillStyle = '#ef4444'; ctx.fillRect(42, -3, 4, 6);
            } else {
                // default & future/mod weapons: clean barrel colored subtly by gun name + muzzle flash
                ctx.translate(-recoil, 0);
                ctx.beginPath(); ctx.moveTo(22, 0); ctx.lineTo(45, 0); ctx.lineCap = 'round'; ctx.lineWidth = 8; ctx.strokeStyle = '#333'; ctx.stroke();
                if (gName) {
                    let h = 0; for (let i = 0; i < gName.length; i++) h = (h * 31 + gName.charCodeAt(i)) % 360;
                    ctx.fillStyle = `hsl(${h},70%,48%)`; ctx.fillRect(28, -2, 8, 4);
                }
            }
            if (swingT > 0.35 && gName !== 'sword' && gName !== 'scythe' && gName !== 'spear' && gName !== 'portal gun') {
                ctx.beginPath(); ctx.arc(48, 0, 7 * swingT, 0, 2 * Math.PI);
                ctx.fillStyle = `rgba(255,190,60,${(swingT * 0.7).toFixed(2)})`; ctx.fill();
            }
            ctx.restore();
        }
        function drawRemoteHoldVisuals(p, s) {
            const eye = 15 * ((player && player.scale) || 1);
            const ex = s.x + eye * Math.cos(s.a), ey = s.y + eye * Math.sin(s.a);
            const shimmer = 0.35 + 0.25 * Math.sin(simulation.cycle * 0.45);
            const drawFan = (bd, fillCol, strokeCol) => {
                if (!bd || !bd.vertices || bd.vertices.length < 3) return;
                const vt = bd.vertices, len = vt.length - 1;
                ctx.save();
                ctx.fillStyle = fillCol;
                ctx.lineWidth = 1;
                ctx.strokeStyle = strokeCol;
                ctx.beginPath();
                ctx.moveTo(ex, ey);
                ctx.lineTo(vt[len].x, vt[len].y);
                ctx.lineTo(vt[0].x, vt[0].y);
                ctx.fill();
                if (strokeCol) ctx.stroke();
                for (let i = 0; i < len; i++) {
                    ctx.beginPath();
                    ctx.moveTo(ex, ey);
                    ctx.lineTo(vt[i].x, vt[i].y);
                    ctx.lineTo(vt[i + 1].x, vt[i + 1].y);
                    ctx.fill();
                    if (strokeCol) ctx.stroke();
                }
                ctx.restore();
            };
            if (p.hb) {
                const bd = bodyMap.get(p.hb);
                if (bd && bd.vertices && bd.vertices.length >= 3) {
                    drawFan(bd, `rgba(110,170,200,${shimmer.toFixed(2)})`, '#000');
                    const hc = p.hc || 0;
                    if (hc > 0.05) {
                        const vt = bd.vertices, len = vt.length - 1;
                        ctx.save();
                        if (p.htk) {
                            const op = hc > 4 ? 0.65 : hc * 0.06;
                            drawFan(bd, `rgba(255,0,255,${op.toFixed(2)})`, null);
                        } else {
                            ctx.beginPath();
                            ctx.arc(ex, ey, hc * hc * hc, 0, 2 * Math.PI);
                            ctx.clip();
                            drawFan(bd, 'rgba(255,50,150,0.3)', null);
                        }
                        ctx.restore();
                        // Crisp outline directly around held block during charge
                        ctx.save();
                        ctx.beginPath();
                        ctx.moveTo(vt[0].x, vt[0].y);
                        for (let i = 1; i < vt.length; i++) ctx.lineTo(vt[i].x, vt[i].y);
                        ctx.closePath();
                        ctx.strokeStyle = p.htk ? '#d946ef' : '#ec4899';
                        ctx.lineWidth = 2;
                        ctx.stroke();
                        ctx.restore();
                    }
                }
            } else if (p.lb) {
                const bd = bodyMap.get(p.lb);
                if (bd && bd.vertices && bd.vertices.length >= 3) {
                    const vt = bd.vertices;
                    ctx.save();
                    ctx.beginPath();
                    ctx.moveTo(vt[0].x, vt[0].y);
                    for (let i = 1; i < vt.length; i++) ctx.lineTo(vt[i].x, vt[i].y);
                    ctx.closePath();
                    ctx.fillStyle = `rgba(190,215,230,${(0.45 + 0.25 * Math.sin(simulation.cycle * 0.35)).toFixed(2)})`;
                    ctx.fill();
                    ctx.globalAlpha = 0.2;
                    drawFan(bd, `rgba(110,170,200,${shimmer.toFixed(2)})`, '#000');
                    ctx.restore();
                }
            }
        }
        function drawRemoteField(p, s, hasHoldVm, pz) {
            const fn = String(p.fieldName || (p.loadout && p.loadout.field) || (typeof m !== 'undefined' && m.fieldUpgrades && Number.isInteger(p.fm) && m.fieldUpgrades[p.fm] && m.fieldUpgrades[p.fm].name) || '').toLowerCase();
            const fl = (p.loadout && p.loadout.flags) || {};
            const aim = (Number.isFinite(s.ax) && Number.isFinite(s.ay)) ? { x: s.ax, y: s.ay } : (p.aim || { x: s.x + Math.cos(s.a) * 140, y: s.y + Math.sin(s.a) * 140 });
            const r = Math.max(48, p.fr || 120);
            if (!pz) drawRemoteHoldVisuals(p, s);

            // Surface Portals (always visible to teammates when active even when VM drops or peer pauses)
            if (p.portalEnds && p.portalEnds.length >= 8) {
                const pe = p.portalEnds;
                const drawEnd = (x, y, ux, uy, col) => {
                    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
                    const ang = Math.atan2(uy || 0, ux || 1);
                    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
                    ctx.beginPath(); ctx.ellipse(0, 0, 8, fl.isLargePortal ? 52 : (fl.isSmallPortal ? 22 : 36), 0, 0, 2 * Math.PI);
                    ctx.fillStyle = col; ctx.globalAlpha = 0.28; ctx.fill();
                    ctx.globalAlpha = 0.92; ctx.lineWidth = 3.5; ctx.strokeStyle = col; ctx.stroke();
                    ctx.restore();
                };
                drawEnd(pe[0], pe[1], pe[2], pe[3], '#00d8ff');
                drawEnd(pe[4], pe[5], pe[6], pe[7], '#ff7a00');
            }
            if (pz) return;

            // Passive field signatures visible regardless of right-click hold when VM didn't mirror m.hold
            if (!hasHoldVm) {
                if (fn === 'standing wave' && fl.harmonics > 0) {
                    const rings = Math.min(4, fl.harmonics | 0);
                    ctx.save();
                    for (let i = 0; i < rings; i++) {
                        ctx.beginPath();
                        ctx.ellipse(s.x, s.y, r * 0.95, r * 0.34, simulation.cycle * 0.03 + (i * Math.PI) / rings, 0, 2 * Math.PI);
                        ctx.strokeStyle = 'rgba(0,170,255,0.45)'; ctx.lineWidth = 2; ctx.stroke();
                    }
                    ctx.restore();
                }
                if (fn === 'perfect diamagnetism' && fl.meissnerCount > 0) {
                    ctx.save();
                    const cnt = Math.min(6, fl.meissnerCount | 0);
                    for (let i = 0; i < cnt; i++) {
                        const a = simulation.cycle * 0.05 + (i * 2 * Math.PI) / cnt;
                        ctx.beginPath(); ctx.arc(s.x + Math.cos(a) * 52, s.y + Math.sin(a) * 52, 7, 0, 2 * Math.PI);
                        ctx.fillStyle = fl.isFloatEnergy ? '#a855f7' : '#38bdf8'; ctx.fill();
                        ctx.strokeStyle = '#333'; ctx.lineWidth = 1.5; ctx.stroke();
                    }
                    ctx.restore();
                }
                if (fn === 'plasma torch' && fl.isPlasmaRing) {
                    ctx.save();
                    const rr = Math.max(70, (r || 130) + Math.sin(simulation.cycle * 0.14) * 6);
                    ctx.beginPath(); ctx.arc(s.x, s.y, rr, 0, 2 * Math.PI);
                    ctx.strokeStyle = fl.isHighPower ? '#c026d3' : (fl.isPlasmaFreeze ? '#38bdf8' : '#e11d48');
                    ctx.lineWidth = fl.isHighPower ? 5 : 3; ctx.stroke();
                    ctx.restore();
                }
                if (fn === 'plasma torch' && fl.isPlasmaBall && p.fa) {
                    ctx.save();
                    ctx.beginPath(); ctx.arc(aim.x, aim.y, fl.isHighPower ? 38 : 26, 0, 2 * Math.PI);
                    ctx.fillStyle = fl.isHighPower ? 'rgba(192,38,211,0.35)' : (fl.isPlasmaFreeze ? 'rgba(56,189,248,0.35)' : 'rgba(244,63,94,0.32)');
                    ctx.fill();
                    ctx.lineWidth = 3; ctx.strokeStyle = fl.isHighPower ? '#a855f7' : (fl.isPlasmaFreeze ? '#0ea5e9' : '#f43f5e'); ctx.stroke();
                    ctx.restore();
                }
                if (fn === 'pilot wave') {
                    ctx.save();
                    ctx.beginPath(); ctx.ellipse(aim.x, aim.y, 44, 24, s.a, 0, 2 * Math.PI);
                    ctx.fillStyle = p.fa ? 'rgba(14,165,233,0.24)' : 'rgba(14,165,233,0.08)'; ctx.fill();
                    ctx.strokeStyle = 'rgba(14,165,233,0.65)'; ctx.lineWidth = 2; ctx.stroke();
                    ctx.restore();
                }
                if (fn === 'wormhole' && (p.fa || fl.isWormHolePause)) {
                    ctx.save();
                    ctx.beginPath(); ctx.arc(aim.x, aim.y, 32, 0, 2 * Math.PI);
                    ctx.strokeStyle = '#7c3aed'; ctx.lineWidth = 3; ctx.stroke();
                    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(aim.x, aim.y);
                    ctx.setLineDash([6, 6]); ctx.strokeStyle = 'rgba(124,58,237,0.45)'; ctx.lineWidth = 2; ctx.stroke();
                    ctx.restore();
                }
                if (p.fa) {
                    ctx.save();
                    if (fn === 'plasma torch' && !fl.isPlasmaRing && !fl.isPlasmaBall) {
                        const dx = aim.x - s.x, dy = aim.y - s.y, dist = Math.min(r * 2.1, Math.max(60, Math.hypot(dx, dy)));
                        const tx = s.x + Math.cos(s.a) * dist, ty = s.y + Math.sin(s.a) * dist;
                        ctx.beginPath(); ctx.moveTo(s.x + Math.cos(s.a) * 32, s.y + Math.sin(s.a) * 32); ctx.lineTo(tx, ty);
                        ctx.lineCap = 'round';
                        ctx.lineWidth = fl.isHighPower ? 20 : 12;
                        ctx.strokeStyle = fl.isHighPower ? 'rgba(168,85,247,0.42)' : (fl.isPlasmaFreeze ? 'rgba(56,189,248,0.42)' : 'rgba(244,63,94,0.42)');
                        ctx.stroke();
                        ctx.lineWidth = fl.isHighPower ? 8 : 5;
                        ctx.strokeStyle = fl.isHighPower ? '#e879f9' : (fl.isPlasmaFreeze ? '#bae6fd' : '#fff');
                        ctx.stroke();
                    } else if (fn === 'standing wave') {
                        const pulse = r * (1 + 0.08 * Math.sin(simulation.cycle * 0.25));
                        ctx.beginPath(); ctx.arc(s.x, s.y, pulse, 0, 2 * Math.PI);
                        ctx.fillStyle = 'rgba(0,170,255,0.12)'; ctx.fill();
                        ctx.strokeStyle = fl.isStandingWaveExpand ? '#0284c7' : '#38bdf8'; ctx.lineWidth = 2.5; ctx.stroke();
                    } else if (fn === 'perfect diamagnetism') {
                        ctx.beginPath(); ctx.arc(s.x, s.y, r * 0.85, 0, 2 * Math.PI);
                        ctx.fillStyle = fl.isFloatEnergy ? 'rgba(168,85,247,0.14)' : 'rgba(56,189,248,0.12)'; ctx.fill();
                        ctx.strokeStyle = fl.isRay ? '#0ea5e9' : '#38bdf8'; ctx.lineWidth = fl.isRay ? 4 : 2.5; ctx.stroke();
                    } else if (fn === 'negative mass') {
                        const nr = fl.isFlyFaster ? r * 1.25 : r * 0.9;
                        ctx.beginPath(); ctx.arc(s.x, s.y, nr, 0, 2 * Math.PI);
                        ctx.fillStyle = 'rgba(124,58,237,0.10)'; ctx.fill();
                        ctx.strokeStyle = 'rgba(124,58,237,0.55)'; ctx.lineWidth = 2; ctx.stroke();
                    } else if (fn === 'molecular assembler') {
                        ctx.beginPath(); ctx.arc(s.x, s.y, r * 0.85, 0, 2 * Math.PI);
                        ctx.fillStyle = 'rgba(16,185,129,0.11)'; ctx.fill();
                        ctx.strokeStyle = '#10b981'; ctx.lineWidth = 2; ctx.stroke();
                    } else if (fn === 'time dilation') {
                        ctx.beginPath(); ctx.arc(s.x, s.y, r * 0.9, 0, 2 * Math.PI);
                        ctx.strokeStyle = fl.isRewindMode ? '#0891b2' : '#64748b'; ctx.lineWidth = 2.5; ctx.setLineDash([8, 6]); ctx.stroke();
                    } else if (fn === 'grappling hook') {
                        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(aim.x, aim.y);
                        ctx.strokeStyle = '#334155'; ctx.lineWidth = 3; ctx.stroke();
                        ctx.beginPath(); ctx.arc(aim.x, aim.y, 7, 0, 2 * Math.PI); ctx.fillStyle = '#0891b2'; ctx.fill();
                    } else if (fn === 'metamaterial cloaking') {
                        if (fl.isCloakStun) {
                            ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 2 * Math.PI);
                            ctx.strokeStyle = 'rgba(220,38,38,0.45)'; ctx.lineWidth = 2; ctx.stroke();
                        }
                    } else if (fn !== 'portal') {
                        ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 2 * Math.PI);
                        ctx.fillStyle = 'rgba(0,170,255,0.10)'; ctx.fill();
                        ctx.strokeStyle = 'rgba(0,170,255,0.38)'; ctx.lineWidth = 2; ctx.stroke();
                    }
                    ctx.restore();
                }
            }
            for (const h of S.modHandlers.values()) {
                if (typeof h.onFrame === 'function') { try { h.onFrame(ctx, p, s); } catch (e) { } }
            }
        }
        function drawRemoteModProjs() {
            if (!S.modProjs.length) return;
            for (const pr of S.modProjs) {
                const h = S.modHandlers.get(pr.mod);
                ctx.save();
                try {
                    if (h && typeof h.onProjDraw === 'function') h.onProjDraw(ctx, pr);
                    else {
                        ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.r || 6, 0, 2 * Math.PI);
                        ctx.fillStyle = pr.c || '#0891b2'; ctx.fill();
                    }
                } catch (e) { }
                ctx.restore();
            }
        }
        function drawRemotePlayer(p, s, flash) {
            const L1 = (m && m.legLength1) || 55, L2 = (m && m.legLength2) || 45, HT = (m && m.height) || 42;
            const flip = Math.cos(s.a) >= 0 ? 1 : -1;
            const yOff = Number.isFinite(p.yOff) ? p.yOff : 49;
            const vx = Number.isFinite(s.vx) ? s.vx : 0;
            p.walk = (p.walk || 0) + flip * vx;
            p.step = 0.8 * (p.step || 0) + 0.2 * (7 * Math.sqrt(Math.min(9, Math.abs(vx))) * (p.og ? 1 : 0));
            const sk = p.loadout && p.loadout.skin;
            const hue = (sk && Number.isFinite(sk.hue)) ? sk.hue : p.hue;
            const sat = (sk && Number.isFinite(sk.sat)) ? sk.sat : 55;
            const lit = (sk && Number.isFinite(sk.light)) ? sk.light : 75;
            const fill = flash ? '#f55' : `hsl(${hue},${sat}%,${lit}%)`;
            if (S.room.mode === 'tdm' && p.team) {
                ctx.save();
                ctx.beginPath();
                ctx.arc(s.x, s.y, 44, 0, 2 * Math.PI);
                ctx.strokeStyle = p.team === 'red' ? 'rgba(239,68,68,0.65)' : 'rgba(59,130,246,0.65)';
                ctx.lineWidth = 3;
                ctx.stroke();
                ctx.restore();
            }
            if (p.downed) {
                ctx.save();
                ctx.translate(s.x, s.y + 18);
                // Revive trigger zone + active progress ring
                ctx.beginPath();
                ctx.arc(0, 0, 42, 0, 2 * Math.PI);
                ctx.fillStyle = 'rgba(220,38,38,0.10)';
                ctx.fill();
                ctx.strokeStyle = 'rgba(245,158,11,0.55)';
                ctx.lineWidth = 2;
                ctx.setLineDash([6, 5]);
                ctx.stroke();
                ctx.setLineDash([]);
                if (p.revProg > 0.01) {
                    ctx.beginPath();
                    ctx.arc(0, 0, 46, -Math.PI / 2, -Math.PI / 2 + p.revProg * 2 * Math.PI);
                    ctx.strokeStyle = '#22c55e';
                    ctx.lineWidth = 4.5;
                    ctx.stroke();
                }
                // Collapsed articulated legs
                ctx.save();
                ctx.scale(flip, 1);
                ctx.strokeStyle = '#333'; ctx.lineWidth = 5; ctx.lineCap = 'round';
                ctx.beginPath(); ctx.moveTo(-10, 6); ctx.lineTo(-34, 14); ctx.lineTo(-56, 18); ctx.stroke();
                ctx.strokeStyle = '#4a4a4a';
                ctx.beginPath(); ctx.moveTo(-8, 10); ctx.lineTo(-28, 22); ctx.lineTo(-48, 24); ctx.stroke();
                ctx.fillStyle = fill; ctx.strokeStyle = '#333'; ctx.lineWidth = 2;
                for (const [jx, jy, jr] of [[-10, 6, 7], [-34, 14, 5], [-56, 18, 4]]) {
                    ctx.beginPath(); ctx.arc(jx, jy, jr, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
                }
                ctx.restore();
                // Prone torso & visor eye
                ctx.rotate(flip * 1.15);
                ctx.beginPath(); ctx.arc(0, 0, 26, 0, 2 * Math.PI);
                ctx.fillStyle = fill; ctx.fill();
                ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 2.5; ctx.stroke();
                ctx.beginPath(); ctx.arc(12, 0, 4, 0, 2 * Math.PI); ctx.stroke();
                ctx.restore();
                return;
            }
            ctx.save();
            ctx.translate(s.x, s.y);
            const leg = (cycle, off, stroke) => {
                const hx = 12 + off, hy = 24 + off;
                const ang = 0.034 * p.walk + cycle;
                const fx = 2.2 * p.step * Math.cos(ang) + off;
                const fy = Math.min(yOff + HT, off + 1.2 * p.step * Math.sin(ang) + yOff + HT);
                const dx = fx - hx, dy = fy - hy, d = Math.max(1, Math.hypot(dx, dy));
                const l = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - l * l));
                const kx = (l / d) * dx - (h / d) * dy + hx + off, ky = (l / d) * dy + (h / d) * dx + hy;
                ctx.save(); ctx.scale(flip, 1);
                ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(kx, ky); ctx.lineTo(fx, fy);
                ctx.strokeStyle = stroke; ctx.lineWidth = 5; ctx.stroke();
                const tx = p.og ? 14 : 12, ty = p.og ? 5 : 8;
                ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx - tx, fy + ty); ctx.moveTo(fx, fy); ctx.lineTo(fx + tx, fy + ty);
                ctx.lineWidth = 4; ctx.stroke();
                ctx.beginPath(); ctx.arc(hx, hy, 9, 0, 2 * Math.PI);
                ctx.moveTo(kx + 5, ky); ctx.arc(kx, ky, 5, 0, 2 * Math.PI);
                ctx.moveTo(fx + 4, fy + 1); ctx.arc(fx, fy + 1, 4, 0, 2 * Math.PI);
                ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke();
                ctx.restore();
            };
            leg(Math.PI, -3, '#4a4a4a');
            leg(0, 0, '#333');
            ctx.rotate(s.a);
            ctx.beginPath(); ctx.arc(0, 0, 30, 0, 2 * Math.PI);
            ctx.fillStyle = fill; ctx.fill();
            ctx.strokeStyle = '#333'; ctx.lineWidth = 2; ctx.stroke();
            ctx.beginPath(); ctx.arc(15, 0, 4, 0, 2 * Math.PI); ctx.stroke();
            ctx.restore();
            drawRemoteWeapon(p, s, flash);
        }
        function makeGhost(p) {
            const before = mob.length;
            S.creatingGhost = true;
            try { mobs.spawn(0, 0, 12, 30, 'rgba(0,0,0,0)'); } catch (e) { return null; }
            finally { S.creatingGhost = false; }
            const g = mob[mob.length - 1]; if (!g || mob.length === before) return null;
            g.isGhost = true; g.gid = p.id; g.alive = true; g.health = 1; g.damageReduction = 1;
            g.isBadTarget = true; g.isDropPowerUp = false; g.showHealthBar = false; g.leaveBody = false; g.isUnblockable = true;
            g.locatePlayer = NOOP; g.foundPlayer = NOOP; g.death = NOOP;
            g.collisionFilter.category = cat.mob; g.collisionFilter.mask = cat.bullet | cat.body;
            Body.setStatic(g, true);
            g.damage = function (d) {
                const pp = S.peers.get(this.gid);
                if (!pp || !S.pvp || !pp.pvp || !pp.alive || pp.dead || pp.downed || pp.imm || peerPaused(pp) || !Number.isFinite(d)) return;   // paused players are invulnerable
                if (S.room.mode === 'tdm' && S.team && pp.team === S.team) return;
                let outD = d;
                if (typeof window !== 'undefined' && window.ngonTechClasses && typeof window.ngonTechClasses.modifyOutgoingHit === 'function') {
                    outD = window.ngonTechClasses.modifyOutgoingHit(outD, this, this.position);
                }
                if (!Number.isFinite(outD) || outD <= 0) return;
                const activeGunName = (typeof b !== 'undefined' && b.guns && b.guns[b.activeGun]) ? String(b.guns[b.activeGun].name || 'weapon') : 'weapon';
                const recentW = (MPM() && typeof MPM().getRecentPvpWeapon === 'function') ? MPM().getRecentPvpWeapon() : null;
                const curW = recentW || activeGunName;
                const tNow = now();
                if (!Array.isArray(pp._pvpHits)) pp._pvpHits = [];
                while (pp._pvpHits.length && tNow - pp._pvpHits[0].t > 500) pp._pvpHits.shift();
                let recentWindowDmg = 0;
                for (let hi = 0; hi < pp._pvpHits.length; hi++) recentWindowDmg += pp._pvpHits[hi].d;
                const ttkMult = (S.room && S.room.settings && Number.isFinite(S.room.settings.pvpTtkMultiplier)) ? S.room.settings.pvpTtkMultiplier : 1.0;
                const norm = CORE.normalizePvpDamage(outD, curW, { ttkMult, recentWindowDmg });
                const pvpDmg = norm.dmg;
                if (pvpDmg > 0) {
                    pp._pvpHits.push({ t: tNow, d: pvpDmg });
                    const cur = pvpOut.get(pp.id);
                    pvpOut.set(pp.id, [(cur ? cur[0] : 0) + pvpDmg, curW]);
                    if (MPM()) MPM().recordDamage(pvpDmg * 100, pp.id);
                    if (typeof window !== 'undefined' && window.ngonTechClasses && typeof window.ngonTechClasses.onDamageDealt === 'function') {
                        window.ngonTechClasses.onDamageDealt(pvpDmg, this, this.position);
                    }
                }
                this._flash = 4;
            };
            g.damage.__isRealMobDamage = true;
            g.do = guard('ghost.do', function () {
                const pp = S.peers.get(this.gid); if (!pp) return;
                const pz = peerPaused(pp);
                this.isInvulnerable = pz || pp.imm || pp.downed || !(S.pvp && pp.pvp && pp.alive);
                const wantMask = (pp.alive && !pp.dead) ? (cat.bullet | cat.body) : 0;      // eliminated / spectating players are not solid and cannot block shots
                if (this.collisionFilter.mask !== wantMask) this.collisionFilter.mask = wantMask;
                if (!pz && !pp.downed) drawPeerBullets(pp);
                const s = pp.cur; if (!s || !pp.alive) return;
                const hasHoldVm = !!(pp.vm && pp.vm.hasHold && now() - pp.vm.at < 250);
                ctx.save();
                const remoteCls = pp.modState && pp.modState.modmenu && pp.modState.modmenu.cs;
                const ghostAlpha = (!pp.downed && remoteCls === 'ghost') ? 0.55 : 1;
                if (pz) ctx.globalAlpha = 0.4 * ghostAlpha;
                else if (pp.imm) ctx.globalAlpha = ((simulation.cycle % 6 < 3) ? 0.45 : 0.9) * ghostAlpha;
                else if (pp.fm === 7 && pp.fa) ctx.globalAlpha = 0.3 * ghostAlpha;
                else if (ghostAlpha < 1) ctx.globalAlpha = ghostAlpha;
                if (!pp.downed) drawRemoteField(pp, s, hasHoldVm, pz);
                if (hasSkinVm(pp) && !pp.downed) {
                    if (this._flash > 0) { ctx.beginPath(); ctx.arc(s.x, s.y, 32, 0, 2 * Math.PI); ctx.fillStyle = 'rgba(255,60,60,0.35)'; ctx.fill(); }
                    drawRemoteWeapon(pp, s, this._flash > 0);
                } else {
                    drawRemotePlayer(pp, s, this._flash > 0);
                }
                if (this._flash > 0) this._flash--;
                const w = 60, hp = Math.max(0, Math.min(1, (pp.hp || 0) / Math.max(0.0001, pp.mhp || 1)));
                ctx.fillStyle = 'rgba(100,100,100,0.4)'; ctx.fillRect(s.x - w / 2, s.y - 55, w, 6);
                ctx.fillStyle = pp.downed ? '#f59e0b' : 'rgba(255,0,0,0.75)'; ctx.fillRect(s.x - w / 2, s.y - 55, w * hp, 6);
                { const lbl = pp.name + (pz ? ' (paused)' : (pp.downed ? ' (DOWN ' + Math.ceil(pp.downedLeft || 0) + 's)' : '')); ctx.font = 'bold 26px Arial'; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.strokeText(lbl, s.x, s.y - 78); ctx.fillStyle = pp.downed ? '#b91c1c' : '#111'; ctx.fillText(lbl, s.x, s.y - 78); }
                if (pp.bubble && !drawBubble(pp.bubble.t, s.x, s.y - 118, pp.bubble.at)) pp.bubble = null;
                if (S.myBubble && S._bubCycle !== simulation.cycle) { S._bubCycle = simulation.cycle; if (!drawBubble(S.myBubble.t, m.pos.x, m.pos.y - 118, S.myBubble.at)) S.myBubble = null; }
                ctx.restore();
                if (!pz && !pp.downed) { drawVm(pp); drawRemoteModProjs(); }
            });
            ghosts.set(p.id, g); return g;
        }
        function removeGhost(id) {
            const g = ghosts.get(id); if (!g) return;
            ghosts.delete(id); removeBodyAndConstraints(g);
            const i = mob.indexOf(g); if (i !== -1) mob.splice(i, 1);
        }
        function destroyGhosts() { for (const id of [...ghosts.keys()]) removeGhost(id); }
        function maintainGhosts() {
            for (const p of S.peers.values()) {
                const want = S.inGame && !S.loading && !S.solo && p.buf.length && p.lc === LC() && !p.dead;   // a spectator has no body at all: no collisions, no effects, no ray blocking
                if (want && !ghosts.has(p.id)) makeGhost(p);
                else if (!want && ghosts.has(p.id)) removeGhost(p.id);
            }
        }
        function buildSpatialLookup(items) {
            const grid = new Map();
            for (let i = 0; i < items.length; i++) {
                const it = items[i];
                const key = ((Math.floor(it.x / 64) & 0xffff) << 16) | (Math.floor(it.y / 64) & 0xffff);
                let arr = grid.get(key);
                if (!arr) { arr = []; grid.set(key, arr); }
                arr.push(it);
            }
            return grid;
        }
        function drawPeerPolys(p, fr, fill, nextBp, alpha, dtFrames) {
            const a = p.bp; if (!a || !a.length) return;
            const vp = typeof simulation !== 'undefined' && simulation.getViewBounds ? simulation.getViewBounds(160) : null;
            const parsedNext = [];
            if (nextBp && nextBp.length) {
                let k = 0;
                while (k + 5 <= nextBp.length) {
                    const n = nextBp[k + 4] | 0;
                    if (n < 3 || n > 24 || k + 5 + 2 * n > nextBp.length) break;
                    parsedNext.push({ x: nextBp[k], y: nextBp[k + 1], n, used: false });
                    k += 5 + 2 * n;
                }
            }
            const nextGrid = parsedNext.length > 8 ? buildSpatialLookup(parsedNext) : null;
            let i = 0;
            while (i + 5 <= a.length) {
                const n = a[i + 4] | 0;
                if (n < 3 || n > 24 || i + 5 + 2 * n > a.length) break;
                const x0 = a[i], y0 = a[i + 1], vx = a[i + 2] / 10, vy = a[i + 3] / 10;
                let x = x0 + vx * fr, y = y0 + vy * fr;
                if (parsedNext.length) {
                    const px = x0 + vx * dtFrames, py = y0 + vy * dtFrames;
                    let best = null, bestD2 = 42 * 42;
                    if (nextGrid) {
                        const cx0 = Math.floor(px / 64), cy0 = Math.floor(py / 64);
                        for (let ox = -1; ox <= 1; ox++) {
                            for (let oy = -1; oy <= 1; oy++) {
                                const cell = nextGrid.get((((cx0 + ox) & 0xffff) << 16) | ((cy0 + oy) & 0xffff));
                                if (!cell) continue;
                                for (let j = 0; j < cell.length; j++) {
                                    const nb = cell[j];
                                    if (nb.used || nb.n !== n) continue;
                                    const d2 = (nb.x - px) * (nb.x - px) + (nb.y - py) * (nb.y - py);
                                    if (d2 < bestD2) { bestD2 = d2; best = nb; }
                                }
                            }
                        }
                    } else {
                        for (let j = 0; j < parsedNext.length; j++) {
                            const nb = parsedNext[j];
                            if (nb.used || nb.n !== n) continue;
                            const d2 = (nb.x - px) * (nb.x - px) + (nb.y - py) * (nb.y - py);
                            if (d2 < bestD2) { bestD2 = d2; best = nb; }
                        }
                    }
                    if (best) {
                        best.used = true;
                        x = x0 + (best.x - x0) * alpha;
                        y = y0 + (best.y - y0) * alpha;
                    }
                }
                if (Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) < 1e7 && Math.abs(y) < 1e7 && (!vp || (x >= vp.minX && x <= vp.maxX && y >= vp.minY && y <= vp.maxY))) {
                    ctx.beginPath();
                    for (let j = 0; j < n; j++) { const vx1 = a[i + 5 + 2 * j], vy1 = a[i + 6 + 2 * j]; if (Math.abs(vx1) > 3000 || Math.abs(vy1) > 3000) continue; if (j) ctx.lineTo(x + vx1, y + vy1); else ctx.moveTo(x + vx1, y + vy1); }
                    ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 1.4; ctx.stroke();
                }
                i += 5 + 2 * n;
            }
        }
        function histPick(p) {
            const h = p.hist; if (!h || !h.length) return null;
            const dt = now() - CFG.interpMs; let e = null;
            for (const x of h) { if (x.t <= dt) e = x; else break; }
            return e;
        }
        function histBracket(p) {
            const h = p.hist; const renderAt = now() - CFG.interpMs;
            if (!h || !h.length) return { he: null, heNext: null, alpha: 0, renderAt };
            let idx = -1;
            for (let i = 0; i < h.length; i++) {
                if (h[i].t <= renderAt) idx = i; else break;
            }
            if (idx < 0) return { he: h[0], heNext: h.length > 1 ? h[1] : null, alpha: 0, renderAt };
            const he = h[idx];
            const heNext = idx + 1 < h.length ? h[idx + 1] : null;
            const alpha = (heNext && heNext.t > he.t) ? Math.max(0, Math.min(1, (renderAt - he.t) / (heNext.t - he.t))) : 0;
            return { he, heNext, alpha, renderAt };
        }
        function drawPeerBullets(p) {
            const br = histBracket(p);
            const he = br.he;
            if (!he) return;
            const sv = { bl: p.bl, bp: p.bp, blT: p.blT };
            p.bl = he.bl; p.bp = he.bp; p.blT = he.t;
            try { drawPeerBullets0(p, br); } finally { p.bl = sv.bl; p.bp = sv.bp; p.blT = sv.blT; }
        }
        function drawPeerBullets0(p, br) {
            const a = p.bl;
            const renderAt = br ? br.renderAt : (now() - CFG.interpMs);
            const he = br ? br.he : null;
            const heNext = br ? br.heNext : null;
            const alpha = br ? br.alpha : 0;
            const sm = stepMs();
            const dtFrames = (he && heNext) ? Math.max(0, Math.min(12, (heNext.t - he.t) / sm)) : 0;
            const fill = (typeof color !== 'undefined' && color.bullet) || '#000';
            if (!a || !a.length || now() - p.blAt > CFG.staleMs) {
                if (p.bp && now() - p.blAt <= CFG.staleMs) {
                    const fr0 = Math.max(0, Math.min(6, (renderAt - (Number.isFinite(p.blT) ? p.blT : p.blAt)) / sm));
                    drawPeerPolys(p, fr0, fill, heNext && heNext.bp, alpha, dtFrames);
                }
                return;
            }
            const fr = Math.max(0, Math.min(6, (renderAt - (Number.isFinite(p.blT) ? p.blT : p.blAt)) / sm));
            drawPeerPolys(p, fr, fill, heNext && heNext.bp, alpha, dtFrames);
            const nbl = heNext && Array.isArray(heNext.bl) ? heNext.bl : null;
            const usedNext = nbl ? new Uint8Array(Math.floor(nbl.length / 8)) : null;
            let nblGrid = null;
            if (nbl && nbl.length > 64) {
                nblGrid = new Map();
                for (let j = 0, bi = 0; j + 7 < nbl.length; j += 8, bi++) {
                    const key = ((Math.floor(nbl[j] / 64) & 0xffff) << 16) | (Math.floor(nbl[j + 1] / 64) & 0xffff);
                    let cell = nblGrid.get(key);
                    if (!cell) { cell = []; nblGrid.set(key, cell); }
                    cell.push(j);
                }
            }
            const vp = typeof simulation !== 'undefined' && simulation.getViewBounds ? simulation.getViewBounds(160) : null;
            const TAU = Math.PI * 2;
            let circleOpen = false;
            ctx.fillStyle = fill;
            for (let i = 0; i + 7 < a.length; i += 8) {
                const x0 = a[i], y0 = a[i + 1], vx = a[i + 2] / 10, vy = a[i + 3] / 10;
                const kind = a[i + 4], a0 = a[i + 5] / 100, w = a[i + 6], h = a[i + 7];
                let x = x0 + vx * fr, y = y0 + vy * fr, ang = a0;
                if (nbl && usedNext) {
                    const px = x0 + vx * dtFrames, py = y0 + vy * dtFrames;
                    let bestIdx = -1, bestD2 = 42 * 42;
                    if (nblGrid) {
                        const cx0 = Math.floor(px / 64), cy0 = Math.floor(py / 64);
                        for (let ox = -1; ox <= 1; ox++) {
                            for (let oy = -1; oy <= 1; oy++) {
                                const cell = nblGrid.get((((cx0 + ox) & 0xffff) << 16) | ((cy0 + oy) & 0xffff));
                                if (!cell) continue;
                                for (let k = 0; k < cell.length; k++) {
                                    const j = cell[k];
                                    if (usedNext[j >> 3] || nbl[j + 4] !== kind) continue;
                                    const d2 = (nbl[j] - px) * (nbl[j] - px) + (nbl[j + 1] - py) * (nbl[j + 1] - py);
                                    if (d2 < bestD2) { bestD2 = d2; bestIdx = j; }
                                }
                            }
                        }
                    } else {
                        for (let j = 0, bi = 0; j + 7 < nbl.length; j += 8, bi++) {
                            if (usedNext[bi] || nbl[j + 4] !== kind) continue;
                            const d2 = (nbl[j] - px) * (nbl[j] - px) + (nbl[j + 1] - py) * (nbl[j + 1] - py);
                            if (d2 < bestD2) { bestD2 = d2; bestIdx = j; }
                        }
                    }
                    if (bestIdx >= 0) {
                        usedNext[bestIdx >> 3] = 1;
                        x = x0 + (nbl[bestIdx] - x0) * alpha;
                        y = y0 + (nbl[bestIdx + 1] - y0) * alpha;
                        ang = lerpAngle(a0, nbl[bestIdx + 5] / 100, alpha);
                    }
                }
                if (![x, y, w, h].every(Number.isFinite) || Math.abs(x) > 1e7 || Math.abs(y) > 1e7 || w <= 0 || w > 5000 || h < 0 || h > 5000) continue;
                if (vp && (x + w < vp.minX || x - w > vp.maxX || y + w < vp.minY || y - w > vp.maxY)) continue;
                if (S.dbgBl) S.dbgBl.push([performance.now(), i / 8, x, y, p.cur ? p.cur.x : 0, p.cur ? p.cur.y : 0]);
                if (kind === 0) {
                    const rad = Math.max(1.5, w);
                    if (!circleOpen) { ctx.beginPath(); circleOpen = true; }
                    ctx.moveTo(x + rad, y);
                    ctx.arc(x, y, rad, 0, TAU);
                } else if (kind === 1) {
                    if (circleOpen) { ctx.fill(); circleOpen = false; }
                    ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.fillRect(-w / 2, -h / 2, w, h); ctx.restore();
                }
            }
            if (circleOpen) ctx.fill();
        }
        // smooth ghosts + puppet mobs + remote-held blocks right after each physics step
        Matter.Events.on(engine, 'afterUpdate', guard('afterUpdate', () => {
            for (let i = nativeFx.length - 1; i >= 0; i--) {
                if (--nativeFx[i].t <= 0) nativeFx.splice(i, 1);
            }
            const t = now() - CFG.interpMs;
            for (const [pid, g] of ghosts) {
                const p = S.peers.get(pid); if (!p || !p.buf.length) continue;
                let s;
                if (peerPaused(p)) {
                    // paused (pause menu / upgrade screen): no extrapolation, and a player paused in mid-air falls to the floor instead of hovering
                    const L = p.buf[p.buf.length - 1];
                    if (p.fy === undefined) { p.fy = 0; p.fv = 0; }
                    if (!p.og) {
                        p.fv = Math.min(p.fv + 0.35, 25);
                        let hit = false;
                        try {
                            const rFrom = { x: L.x, y: L.y + p.fy };
                            const rTo = { x: L.x, y: L.y + p.fy + 55 + p.fv };
                            if (typeof destructibleTerrain !== 'undefined' && destructibleTerrain.queryWallsRay) {
                                hit = Matter.Query.ray(destructibleTerrain.queryWallsRay(rFrom, rTo), rFrom, rTo).length > 0;
                            } else {
                                hit = Matter.Query.ray(map, rFrom, rTo).length > 0;
                            }
                        } catch (e) { hit = true; }
                        if (hit) p.fv = 0; else p.fy += p.fv;
                    }
                    s = { x: L.x, y: L.y + p.fy, vx: 0, vy: 0, a: L.a };
                    if (Number.isFinite(L.ax) && Number.isFinite(L.ay)) { s.ax = L.ax; s.ay = L.ay; }
                } else {
                    p.fy = undefined; p.fv = 0;
                    s = sample(p.buf, t);
                }
                if (!s) continue; p.cur = s;
                Body.setPosition(g, { x: s.x, y: s.y });
            }
            if (S.inGame && !S.solo && S.room.mode !== 'race') {
                for (const bd of bodyMap.values()) {
                    if (!bd || !bd._mpRemoteHeld || !bd._hbuf || !bd._hbuf.length || bd === m.holdingTarget) continue;
                    const s = sample(bd._hbuf, t);
                    if (!s || !Number.isFinite(s.x) || !Number.isFinite(s.y)) continue;
                    Body.setPosition(bd, { x: s.x, y: s.y });
                    Body.setAngle(bd, s.a);
                    if (!bd.isStatic) {
                        Body.setVelocity(bd, { x: 0, y: 0 });
                        Body.setAngularVelocity(bd, 0);
                    }
                }
            }
            if (!S.isHost) for (const mo of mobMap.values()) {
                if (!mo._buf || !mo._buf.length || !mo.alive) continue;
                const s = sample(mo._buf, t); if (!s) continue;
                Body.setPosition(mo, { x: s.x, y: s.y }); Body.setVelocity(mo, { x: s.vx, y: s.vy }); Body.setAngle(mo, s.a);
            }
        }));

        // ------------------------------------------------------------------ sending
        function fieldOn() { try { return !!(input.field && m.energy > 0.02 && !(m.fieldCDcycle > m.cycle)); } catch (e) { return false; } }
        function localPlayer() {
            const pos = m.pos || player.position, mi = simulation.mouseInGame || { x: 0, y: 0 };
            const pz = S.paused;
            return [q(pos.x, 10) / 10, q(pos.y, 10) / 10, pz ? 0 : q(player.velocity.x, 100), pz ? 0 : q(player.velocity.y, 100), q(m.angle, 1000), (m.alive && !S.dead) ? 1 : 0,
            b.activeGun == null ? 255 : b.activeGun, m.fieldMode == null ? 255 : m.fieldMode, q(mi.x, 10) / 10, q(mi.y, 10) / 10,
            q(m.health, 1000), q(m.maxHealth, 1000), S.pvp ? 1 : 0, m.onGround ? 1 : 0, q(m.yOff), pz ? 1 : 0, S.dead ? 1 : 0, fieldOn() ? 1 : 0, (m.immuneCycle > m.cycle && !S.dead) ? 1 : 0, q(Math.min(400, Number(m.fieldRange) || 0)),
            S.downed ? 1 : 0, S.downed ? Math.ceil(S.downedLeft || 0) : 0, S.team === 'red' ? 1 : (S.team === 'blue' ? 2 : 0), S.downed ? Math.round(Math.max(0, Math.min(1, S.revProg || 0)) * 100) : 0];
        }
        function bulletSnap() {
            const out = S._blOut || (S._blOut = []);
            out.length = 0;
            if (!S.polyOut) S.polyOut = [];
            else S.polyOut.length = 0;
            const n = bullet.length;
            if (S.paused || S.dead) return out;
            for (let i = Math.max(0, n - CFG.maxBullets); i < n; i++) {
                const bl = bullet[i]; if (!bl || !bl.position) continue;
                let kind = 0, w = 0, h = 0; const vt = bl.vertices;
                if (Number.isFinite(bl.circleRadius) && bl.circleRadius > 0) w = bl.circleRadius;
                else if (vt && vt.length === 4) {
                    kind = 1;
                    w = Math.hypot(vt[1].x - vt[0].x, vt[1].y - vt[0].y);
                    h = Math.hypot(vt[2].x - vt[1].x, vt[2].y - vt[1].y);
                } else if (vt && vt.length >= 3 && vt.length !== 4 && vt.length <= 24) {
                    // polygons with more than four vertices (missiles, spores, balls...): send the REAL shape, relative to the centre
                    const poly = [q(bl.position.x, 10) / 10, q(bl.position.y, 10) / 10, q(bl.velocity.x, 10), q(bl.velocity.y, 10), vt.length];
                    for (const v of vt) poly.push(q(v.x - bl.position.x, 10) / 10, q(v.y - bl.position.y, 10) / 10);
                    S.polyOut.push(...poly); continue;
                } else if (bl.bounds) {
                    kind = 1;
                    w = bl.bounds.max.x - bl.bounds.min.x;
                    h = bl.bounds.max.y - bl.bounds.min.y;
                }
                if (w < 0.5) continue;
                out.push(q(bl.position.x, 10) / 10, q(bl.position.y, 10) / 10, q(bl.velocity.x, 10), q(bl.velocity.y, 10), kind, q(bl.angle, 100), q(w, 10) / 10, q(h, 10) / 10);
            }
            return out;
        }
        // keep every state packet small: drop the least important parts first and make sure dropped bodies / mobs are re-sent next tick
        const jlen = v => { try { return JSON.stringify(v).length; } catch (e) { return 0; } };
        function enforcePktBudget(pkt) {
            return CORE.trimPacketBudget(pkt, CFG.maxPktBytes, {
                onTrim() { S.pktTrim = (S.pktTrim | 0) + 1; },
                onDropBody(e) { const bd = bodyMap.get(e[0]); if (bd) { bd._mpLast = null; bd._rest = false; } },
                onDropMob(e) { const mb = mobMap.get(e[0]); if (mb) mb._ls = null; },
            });
        }
        function sendState() {
            const gName = (typeof b !== 'undefined' && b.guns && b.guns[b.activeGun]) ? b.guns[b.activeGun].name : null;
            const fName = (typeof m !== 'undefined' && m.fieldUpgrades && m.fieldUpgrades[m.fieldMode]) ? m.fieldUpgrades[m.fieldMode].name : null;
            const pkt = { t: 's', lc: LC(), ep: S.epoch, sq: ++S.sendSeq, ts: Math.round(now() * 10) / 10, p: localPlayer(), bl: bulletSnap(), gn: gName, fn: fName };
            if (m.holdingTarget && m.holdingTarget._nid !== undefined && m.alive && !S.dead) {
                if (m.isHolding) {
                    pkt.hb = m.holdingTarget._nid;
                    if (m.throwCharge > 0) pkt.hc = q(Math.min(6, m.throwCharge), 100) / 100;
                    if (typeof tech !== 'undefined' && tech.isTokamak) pkt.htk = 1;
                } else {
                    pkt.lb = m.holdingTarget._nid;
                }
            }
            if (typeof level !== 'undefined' && level.exit && level.exitCount > 0) {
                const th = Math.max(1, level.exit.chargeThreshold || 1);
                pkt.exC = q(Math.max(0, Math.min(1, level.exitCount / th)), 100) / 100;
                if (m.health < 0) pkt.exLow = 1;
            }
            try {
                if (m.fieldMode === 11 && m.fieldUpgrades && m.fieldUpgrades[11] && m.fieldUpgrades[11].portals && m.fieldUpgrades[11].portals.ends) {
                    const ends = m.fieldUpgrades[11].portals.ends;
                    if (ends.length >= 2 && ends[0] && ends[1] && ends[0].position && ends[1].position) {
                        const e0 = ends[0], e1 = ends[1], u0 = e0.unit || { x: 1, y: 0 }, u1 = e1.unit || { x: 1, y: 0 };
                        pkt.pe = [q(e0.position.x), q(e0.position.y), q(u0.x, 100) / 100, q(u0.y, 100) / 100, q(e1.position.x), q(e1.position.y), q(u1.x, 100) / 100, q(u1.y, 100) / 100];
                    } else pkt.pe = null;
                }
            } catch (e) { }
            { const vms = VM.active ? vmSnap() : []; if (vms.length) pkt.vm = vms; }
            if (S.polyOut && S.polyOut.length && S.polyOut.length < 4000) pkt.bp = S.polyOut;
            const bk = [];
            let keepBlockIds = null;
            for (const bd of bodyMap.values()) {
                if (S.isHost) { if (bd._owner !== null && bd._owner !== S.id) continue; }
                else if (bd._owner !== S.id) continue;
                const x = q(bd.position.x, 10), y = q(bd.position.y, 10), a = q(bd.angle, 1000);
                const last = bd._mpLast;
                const changed = !last || Math.abs(last[0] - x) > 1 || Math.abs(last[1] - y) > 1 || Math.abs(last[2] - a) > 2;
                const mv = bd.speed > 0.15 || Math.abs(bd.angularSpeed) > 0.002 || bd === m.holdingTarget || bd.isMover;
                if (changed || mv || !bd._rest) {
                    bk.push([bd._nid, x, y, a, q(bd.velocity.x, 100), q(bd.velocity.y, 100), q(bd.angularVelocity, 1000)]);
                    bd._mpLast = [x, y, a]; bd._rest = !mv && !changed;
                    if (bd === m.holdingTarget || bd.isMover) {
                        if (!keepBlockIds) keepBlockIds = new Set();
                        keepBlockIds.add(bd._nid);
                    }
                }
                if (bk.length >= 160) break;
            }
            if (bk.length) pkt.bk = bk;
            let bossIds = null;
            if (S.isHost && S.room.mode !== 'race') {
                pkt.cy = simulation.cycle; pkt.fi = simulation.fpsInterval;
                const mm = scanMapMovers(); if (mm && mm.length) pkt.mm = mm;
                const mo = [];
                const nm = mob.length, start = nm ? (S.moRot | 0) % nm : 0; let stopAt = -1;
                for (let ii = 0; ii < nm; ii++) {
                    const mb = mob[(start + ii) % nm];
                    if (!mb || mb.isGhost || mb._nid === undefined || !mb.alive) continue;
                    const x = q(mb.position.x, 10) / 10, y = q(mb.position.y, 10) / 10, hp = q(mb.health, 1000), l = mb._ls;
                    if (!l || Math.abs(l[0] - x) + Math.abs(l[1] - y) > 0.2 || l[2] !== hp || S.tickN % 60 === 0) {
                        mo.push([mb._nid, x, y, q(mb.velocity.x, 100), q(mb.velocity.y, 100), q(mb.angle, 1000), hp]); mb._ls = [x, y, hp];
                        if (mb.isBoss || mb.isCustomBoss) {
                            if (!bossIds) bossIds = new Set();
                            bossIds.add(mb._nid);
                        }
                    }
                    if (mo.length >= 110) { stopAt = (start + ii + 1) % nm; break; }
                }
                S.moRot = stopAt >= 0 ? stopAt : 0;
                if (mo.length) pkt.mo = mo;
            }
            const needsBudget = (pObj) => !!(pObj.vm || pObj.bp || (pObj.bk && pObj.bk.length >= 16) || (pObj.mo && pObj.mo.length >= 16) || (pObj.bl && pObj.bl.length >= 48));
            const sparse = (S.tickN % 12) === 0;
            const filterOpts = { radius: CORE.INTEREST_RADIUS || 2500, sparse, bossIds, keepBlockIds };
            let baseBudgeted = false;
            for (const p of S.peers.values()) {
                const c = (!p.forceEv && p.st && p.st.open) ? p.st : ((p.ev && p.ev.open) ? p.ev : null);
                if (!c) continue;
                const peerPos = (p.cur && Number.isFinite(p.cur.x)) ? p.cur : null;
                const peerPkt = (CORE.filterPeerStateSlice && peerPos) ? CORE.filterPeerStateSlice(pkt, peerPos, filterOpts) : pkt;
                if (peerPkt === pkt) {
                    if (!baseBudgeted && needsBudget(pkt)) { enforcePktBudget(pkt); baseBudgeted = true; }
                } else if (needsBudget(peerPkt)) {
                    enforcePktBudget(peerPkt);
                }
                try { c.send(peerPkt); } catch (e) { }
            }
        }
        function flush() {
            const lc = LC();
            const sendChunks = (t, list, n) => { for (let i = 0; i < list.length; i += n) sendEv({ t, lc, l: list.slice(i, i + n) }); };
            if (spawnQ.length) { sendChunks('sp', spawnQ, 60); spawnQ = []; }
            if (deathQ.length) { sendChunks('md', deathQ, 200); deathQ = []; }
            if (opsQ.length) { sendChunks('bk', opsQ, 60); opsQ = []; }
            if (dropQ.length) { sendChunks('pd', dropQ, 100); dropQ = []; }
            if (ownPuQ.length) { sendChunks('po', ownPuQ.slice(-30), 30); ownPuQ = []; }
            if (tileOpsQ.length) { sendChunks('tiles', tileOpsQ, 60); tileOpsQ = []; }
            if (dmgOut.size) {
                const l = []; for (const [id, e] of dmgOut) l.push([id, e[0], e[1], e[2] || 'weapon']);
                dmgOut.clear(); sendEv({ t: 'dm', lc, l, q: ++S.dmgSeq }, S.hostId);
            }
            if (pvpOut.size) {
                for (const [id, val] of pvpOut) {
                    const dmg = Array.isArray(val) ? val[0] : val;
                    const w = Array.isArray(val) ? val[1] : 'weapon';
                    sendEv({ t: 'pvp', lc, d: dmg, w, q: ++S.dmgSeq }, id);
                }
                pvpOut.clear();
            }
            flushMobFx();
            if (fxQ.length) { sendEv({ t: 'fx', lc, q: ++S.fxSeq, l: fxQ.splice(0, 48) }); }
            if (actQ.length) { sendEv({ t: 'act', lc, l: actQ.splice(0, 16) }); }
        }
        // am I paused? (pause menu, upgrade screen, hidden tab, or the game loop simply stopped advancing)
        function updatePaused() {
            const c = simulation.cycle;
            S.stuck = (c === S.lastCycle) ? S.stuck + 1 : 0; S.lastCycle = c;
            const was = S.paused;
            S.paused = !!(S.inGame && (simulation.paused === true || document.hidden || S.stuck >= 45));
            if (S.paused && !was) S.pausedAt = now();
        }
        // keep simulation.cycle close to the host's (cycle-driven moving platforms / timers)
        function syncCycle() {
            const h = S.hostCy;
            if (!CFG.syncCycle || S.isHost || S.paused || !h || h.lc !== LC() || now() - h.t > 400 || simulation.clearNow) return;
            if (!Number.isFinite(h.cy)) return;
            if (h.fi != null && simulation.fpsInterval != null && Math.abs(Number(h.fi) - simulation.fpsInterval) > 1) return;
            const hostStep = Number.isFinite(Number(h.fi)) && Number(h.fi) > 0 ? Number(h.fi) :
                (Number.isFinite(simulation.fpsInterval) && simulation.fpsInterval > 0 ? simulation.fpsInterval : 1000 / 60);
            const exp = h.cy + (now() - h.t) / hostStep, diff = exp - simulation.cycle;
            if (Math.abs(diff) > 30) simulation.cycle = Math.round(exp);
            else if (Math.abs(diff) > 6) simulation.cycle += Math.sign(diff);
        }
        // Long sessions: drop bookkeeping for things the game has already removed, and delete physics bodies whose numbers went bad.
        function pruneState() {
            for (const [id, mo] of mobMap) if (!mo || !mo.alive || mob.indexOf(mo) === -1) mobMap.delete(id);
            for (const [id, pu] of puMap) if (!pu || powerUp.indexOf(pu) === -1) puMap.delete(id);
            for (const [id, bd] of bodyMap) if (!bd || bd._gone || (bd.position && !finiteBody(bd))) bodyMap.delete(id);
            for (const [id, g] of ghosts) if (!S.peers.has(id)) removeGhost(id);
            for (const [id, g] of ghosts) if (!g.position || !Number.isFinite(g.position.x) || !Number.isFinite(g.position.y)) removeGhost(id);
            for (const bd of body.slice()) {
                if (bd && bd.position && !finiteBody(bd)) {
                    try { Matter.Composite.remove(engine.world, bd); } catch (e) { }
                    const i = body.indexOf(bd); if (i !== -1) body.splice(i, 1);
                    errCount.badBody = (errCount.badBody | 0) + 1;
                }
            }
            for (const p of S.peers.values()) {
                if (p.buf && p.buf.length > 10) p.buf.splice(0, p.buf.length - 10);
                if (p.acts && p.acts.length > 12) p.acts.splice(0, p.acts.length - 12);
            }
            for (const [k, v] of dmgOut) if (!v) dmgOut.delete(k);
            if (dir.size > 200) { const keep = [...dir].slice(-200); dir.clear(); for (const [k, v] of keep) dir.set(k, v); }
        }

        // ---- connection health: "do you hear me?" feedback so a one-way link (A sees B, B does not see A) is found and repaired within seconds
        H.hb = (p, d) => {
            p.hbAt = now(); p.theirLc = d.lc | 0;
            const r = d.rx && typeof d.rx === 'object' ? d.rx[S.id] : undefined;
            p.theyHear = Number.isFinite(r) ? r : null;
            const nextExp = (d.exp === 'sel' || d.exp === 'ready') ? d.exp : null;
            if (nextExp !== p.exp) {
                p.exp = nextExp;
                renderExpHeader();
                expTryRelease();
            }
        };
        function sendHeartbeat() {
            const rx = {}, t = now();
            for (const p of S.peers.values()) rx[p.id] = p.pktAt ? Math.round(t - p.pktAt) : null;
            sendEv({ t: 'hb', lc: LC(), rx, exp: S.expWait ? 'ready' : (S.expSel ? 'sel' : null) });
        }
        function watchLinks() {
            const t = now();
            for (const p of [...S.peers.values()]) {
                const lastSeen = Math.max(p.seenAt || 0, p.hbAt || 0, p.openAt || 0);
                const inExp = !!(S.expSel || S.expWait || p.exp === 'sel' || p.exp === 'ready' || (S.expLaunchAt && t - S.expLaunchAt < 10000));
                if (S.inGame && !S.solo && (t - (p.openAt || t) > 4000)) {
                    const closedLink = !(p.ev && p.ev.open);
                    const silentPeer = !inExp && lastSeen > 0 && t - lastSeen > 7000;
                    if (closedLink || silentPeer) {
                        if (S.isHost) {
                            say(p.name + ' disconnected (removed)');
                            kickPeer(p.id, 'disconnected');
                        } else if (closedLink) {
                            dropPeer(p);
                        }
                        continue;
                    }
                }
                if (!p.ev || !p.ev.open || p.hbAt === undefined || t - p.hbAt > 4000) continue;
                const deaf = p.theyHear === null ? (t - (p.openAt || t) > 5000) : (p.theyHear > 4000 && !S.paused && !p.paused);
                if (deaf && S.inGame && !S.loading && !inExp) {
                    if (!p.forceEv) { p.forceEv = true; p.forceAt = t; console.warn('[MP] ' + p.name + ' is not receiving our state packets - switching to the reliable channel'); }
                    if (t - (p.redialAt || 0) > 10000) {
                        p.redialAt = t;
                        try { if (p.st) { const old = p.st; p.st = null; old.close(); } attach(dialTransport(p.id, 'st'), true); } catch (e) { }
                    }
                } else if (p.forceEv && ((p.theyHear !== null && p.theyHear < 1200) || t - (p.forceAt || 0) > 8000)) {
                    p.forceEv = false;
                }
                if (S.isHost && S.inGame && !S.loading && !inExp && p.hello && p.theirLc !== LC() && p.lc !== LC()) {
                    p.lcBadSince = p.lcBadSince || t;
                    if (t - p.lcBadSince > 5000 && t - (p.resyncAt || 0) > 15000) { p.resyncAt = t; sendEv({ t: 'resync', seed: S.runSeed, lc: LC(), ...lvInfo() }, p.id); }
                } else p.lcBadSince = 0;
            }
        }
        // adaptive render delay: enough buffer to ride out the connection's jitter, no more (less delay = tighter feel)
        function adaptInterp() {
            let need = 0;
            for (const p of S.peers.values()) if (p.ev && p.ev.open && p.jmax !== undefined) need = Math.max(need, p.jmax);
            const target = Math.max(65, Math.min(350, CFG.tickMs * 1.7 + need * 1.15));
            if (target > CFG.interpMs) CFG.interpMs = Math.min(target, CFG.interpMs + 20);
            else CFG.interpMs = Math.max(target, CFG.interpMs - 1.5);
        }
        function tick() {
            S.tickN++;
            try {
                updatePaused();
                if (S.expWait) expTryRelease();
                if (hasPeers() && !S.solo && (S.inGame || S.expSel || S.expWait)) {
                    if (S.tickN % 20 === 0) { sendHeartbeat(); watchLinks(); }
                    if (S.expSel && S.tickN % 30 === 0) renderExpHeader();
                }
                levelWatch();
                checkAllDown();
                try { sweepStrays(); } catch (e) { }
                if (!S.inGame || S.loading || S.solo) return;
                wrapSpawns();
                if (S.tickN % 4 === 0 && S.id && computeHost() !== S.hostId) refreshRole();
                maintainGhosts(); checkMc(); runCatchup(); exitTick(); if (!S.isHost && S.hostDf && S.tickN % 15 === 0) applyHostDifficulty();
                if (MPM() && typeof MPM().onSlowTick === 'function') MPM().onSlowTick();
                if (typeof tickModProjs === 'function') tickModProjs();
                if (S.tickN % 150 === 0) pruneState();
                if (!hasPeers()) { opsQ = []; dropQ = []; ownPuQ = []; tileOpsQ = []; spawnQ = []; deathQ = []; dmgOut.clear(); pvpOut.clear(); mfxQ = []; impOut.clear(); actQ.length = 0; scanWorld(); return; }
                if (S.tickN % 10 === 0 && typeof checkLoadout === 'function') checkLoadout();
                if (S.tickN % 6 === 0) adaptInterp();
                syncCycle();
                scanWorld(); flush(); sendState();
                if (S.isHost && hasPeers() && !S.paused) {
                    const t = now();
                    if (t - S.lastRosterAt > 2000) { S.lastRosterAt = t; sendMobRoster(); }
                    if (t - S.lastButtonSnapshotAt > 500) { S.lastButtonSnapshotAt = t; sendButtonSnapshot(); }
                    if (t - (S.lastWorldDeltaAt || 0) > 400) { S.lastWorldDeltaAt = t; sendWorldDelta(); }
                    if (t - (S.lastMeshAt || 0) > 5000) { S.lastMeshAt = t; sendMesh(); }
                    if (t - (S.lastDiffAt || 0) > 2000) { S.lastDiffAt = t; sendDifficulty(); }
                }
            } catch (e) { const n = errCount.tick = (errCount.tick | 0) + 1; if (n <= 3) console.warn('[MP] tick', e); }
        }
        setInterval(tick, CFG.tickMs);

        // ------------------------------------------------------------------ chat + UI

        // chat bubbles + bottom-left log
        const CHAT_MS = 6000;
        function drawBubble(text, x, y, born) {
            const age = now() - born; if (age > CHAT_MS) return false;
            const a = age > CHAT_MS - 800 ? Math.max(0, (CHAT_MS - age) / 800) : 1;
            ctx.save(); ctx.globalAlpha = a; ctx.font = '18px Arial'; ctx.textAlign = 'center';
            const words = String(text).split(' '), lines = []; let cur = '';
            for (const w of words) { if (ctx.measureText(cur + ' ' + w).width > 260 && cur) { lines.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w; }
            lines.push(cur);
            const lh = 22, w = Math.min(280, Math.max(...lines.map(l => ctx.measureText(l).width)) + 18), h = lines.length * lh + 10;
            const top = y - h;
            ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.rect(x - w / 2, top, w, h); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(x - 7, y); ctx.lineTo(x, y + 9); ctx.lineTo(x + 7, y); ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#111'; lines.forEach((l, i) => ctx.fillText(l, x, top + 21 + i * lh));
            ctx.restore(); return true;
        }
        const chatLog = (() => {
            const el = document.createElement('div');
            el.id = 'mp-chat-log';
            el.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:9000;max-width:min(420px,60vw);pointer-events:none;font:14px/1.3 Arial,sans-serif;color:#fff;text-shadow:0 0 3px #000,0 0 3px #000';
            document.body.appendChild(el); return el;
        })();
        function chatShow(name, text) {
            if (window.ngonUI && typeof window.ngonUI.pushChatMessage === 'function') {
                window.ngonUI.pushChatMessage(name, text);
            }
            if (window.ngonUI && typeof window.ngonUI.isActive === 'function' && window.ngonUI.isActive()) return;
            const row = document.createElement('div');
            row.style.cssText = 'padding:3px 8px;margin-top:3px;background:rgba(0,0,0,0.5);border-radius:4px;transition:opacity .6s';
            const b = document.createElement('b'); b.textContent = name + ': '; row.appendChild(b); row.appendChild(document.createTextNode(text));
            chatLog.appendChild(row);
            while (chatLog.children.length > 6) chatLog.firstChild.remove();
            setTimeout(() => { row.style.opacity = '0'; setTimeout(() => row.remove(), 700); }, 12000);
        }
        function say(text, isHtml) {
            const msg = isHtml ? text : esc(text);
            try { if (simulation.inGameConsole) simulation.inGameConsole(msg); else console.log('[MP]', text); } catch (e) { }
        }
        // ------------------------------------------------------------------ direct messages (any online player, in or out of your session)
        const DM_KEY = 'mpDMs', DM_BLOCK = 'mpDMblock';
        const dms = new Map(), dmConns = new Map(); let dmBlocked = new Set(), dmView = null;
        try { for (const t of JSON.parse(localStorage.getItem(DM_KEY) || '[]').slice(0, 40)) if (t && validId(t.id)) dms.set(t.id, { id: t.id, name: cleanName(t.name) || 'player', msgs: (Array.isArray(t.msgs) ? t.msgs : []).slice(-100).map(m_ => ({ m: m_.m ? 1 : 0, t: +m_.t || 0, x: String(m_.x || '').slice(0, 500), s: m_.s === 'f' ? 'f' : 'ok', i: String(m_.i || '') })), unread: t.unread | 0, at: +t.at || 0 }); } catch (e) { }
        try { dmBlocked = new Set(JSON.parse(localStorage.getItem(DM_BLOCK) || '[]').filter(validId)); } catch (e) { }
        const dmSave = () => { try { const l = [...dms.values()].sort((a, b) => b.at - a.at).slice(0, 40); localStorage.setItem(DM_KEY, JSON.stringify(l)); } catch (e) { } };
        function dmThread(id, name) {
            let t = dms.get(id);
            if (!t) { t = { id, name: cleanName(name) || (dir.get(id) && dir.get(id).name) || id.replace(PREFIX, '').replace(/-[0-9a-f]{3,}$/i, ''), msgs: [], unread: 0, at: 0 }; dms.set(id, t); }
            else if (name && cleanName(name)) t.name = cleanName(name);
            return t;
        }
        function dmPush(id, m_, name) {
            const t = dmThread(id, name); t.msgs.push(m_); if (t.msgs.length > 100) t.msgs.splice(0, t.msgs.length - 100);
            t.at = m_.t; dmSave(); if (dmView) dmView.changed(id, m_);
            return t;
        }
        function handleDmConn(c) {
            const id = c.peer; if (!validId(id)) { try { c.close(); } catch (e) { } return; }
            if (dmBlocked.has(id)) { try { c.close(); } catch (e) { } return; }
            const cur = dmConns.get(id);
            if (!cur || !cur.c.open) dmConns.set(id, { c, q: [] });
            if (c.provider) viaFor.set(id, c.provider);
            let rl = { t0: 0, n: 0 };
            c.on('data', d => {
                if (!d || typeof d !== 'object' || dmBlocked.has(id)) return;
                const t = now(); if (t - rl.t0 > 5000) rl = { t0: t, n: 0 };
                if (++rl.n > 12) return;
                if (d.t === 'ack' && typeof d.i === 'string') { const th = dms.get(id); const mm = th && th.msgs.find(x => x.i === d.i); if (mm && mm.s !== 'ok') { mm.s = 'ok'; dmSave(); if (dmView) dmView.changed(id); } return; }
                if (d.t !== 'dm' || typeof d.x !== 'string') return;
                const text = d.x.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 500); if (!text) return;
                const th = dmThread(id, d.n);
                dmPush(id, { m: 0, t: Date.now(), x: text, s: 'ok', i: '' }, d.n);
                if (!(dmView && dmView.isOpen(id))) th.unread++;
                dmSave(); if (dmView) { dmView.incoming(id, th, text); dmView.changed(id); }
                try { if (typeof d.i === 'string' && d.i.length < 40) c.send({ t: 'ack', i: d.i }); } catch (e) { }
            });
            c.on('close', () => { const e = dmConns.get(id); if (e && e.c === c) dmConns.delete(id); });
            c.on('error', () => { const e = dmConns.get(id); if (e && e.c === c) dmConns.delete(id); });
        }
        function dmDial(id, via) {
            let e = dmConns.get(id); if (e && (e.c.open || e.dialing)) return e;
            if (!S.id || !validId(id) || id === S.id) return null;
            lastAttempt.set(id, v => dmDial(id, v));
            let c; try { c = dialTransport(id, 'dm', via); } catch (er) { return null; }
            e = { c, q: [], dialing: true, at: now() }; dmConns.set(id, e);
            const onOpen = () => { e.dialing = false; S._triedVia && S._triedVia.delete(id); if (c.provider) viaFor.set(id, c.provider); for (const m_ of e.q.splice(0)) { try { c.send(m_); } catch (er) { } } };
            if (c.open) onOpen(); else c.on('open', onOpen);
            const gone = () => { const cur = dmConns.get(id); if (cur && cur.c === c) dmConns.delete(id); };
            c.on('close', gone); c.on('error', gone);
            handleDmConn2(c, id);
            return e;
        }
        function handleDmConn2(c, id) {                             // an outgoing DM connection also receives replies / acks
            const e = dmConns.get(id); handleDmConn(c); if (e) dmConns.set(id, e);
        }
        function dmSend(id, text) {
            text = String(text || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 500);
            if (!text || !validId(id)) return false;
            if (id === S.id) return false;
            const mid = Date.now().toString(36) + (rnd() % 1e6).toString(36);
            dmPush(id, { m: 1, t: Date.now(), x: text, s: 'p', i: mid });
            const e = dmDial(id);
            const msg = { t: 'dm', x: text, n: S.name, i: mid };
            if (e && e.c.open) { try { e.c.send(msg); } catch (er) { } } else if (e) e.q.push(msg);
            setTimeout(() => { const th = dms.get(id), mm = th && th.msgs.find(x => x.i === mid); if (mm && mm.s === 'p') { mm.s = 'f'; dmSave(); if (dmView) dmView.changed(id); } }, 20000);
            return true;
        }

        // ---- the messages window
        dmView = (function () {
            const css = document.createElement('style');
            css.textContent = `
#mp-dmb{position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:9001;height:34px;padding:0 14px;border-radius:8px;border:2px solid #333;cursor:pointer;background:#fff;color:#111;box-shadow:0 2px 10px rgba(0,0,0,.1);font:600 13px Arial,Helvetica,sans-serif;display:inline-flex;align-items:center;gap:6px;transition:background .12s,transform .12s}
#mp-dmb:hover{background:#e2e9ec}
#mp-dmb:active{transform:translateX(-50%) scale(.97)}
#mp-dmb .bd{min-width:18px;height:18px;border-radius:9px;background:#0891b2;color:#fff;font:700 11px/18px Arial,sans-serif;text-align:center;padding:0 5px}
#mp-dm{position:fixed;top:52px;left:50%;transform:translateX(-50%);z-index:10060;width:min(370px,calc(100vw - 28px));height:min(490px,calc(100vh - 76px));display:none;flex-direction:column;overflow:hidden;background:#fafcfd;color:#111;border:2px solid #333;border-radius:8px;box-shadow:0 12px 34px rgba(0,0,0,.16);font:14px/1.35 Arial,Helvetica,sans-serif}
#mp-dm *{box-sizing:border-box}
#mp-dm .hd{display:flex;align-items:center;gap:9px;padding:10px 12px;background:#e2e9ec;border-bottom:1.5px solid #cbd5e1;min-height:48px}
#mp-dm .hd .tt{flex:1;min-width:0;font-weight:700;font-size:15px;color:#111;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#mp-dm .hd .st{font-size:12px;font-weight:400;color:#475569;display:block}
#mp-dm .ib{background:none;border:0;color:#334155;cursor:pointer;font-size:17px;padding:2px 7px;border-radius:6px}
#mp-dm .ib:hover{background:#cbd5e1;color:#111}
#mp-dm .av{flex:none;width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;color:#fff;font-size:14px;position:relative}
#mp-dm .av .on{position:absolute;right:-1px;bottom:-1px;width:10px;height:10px;border-radius:50%;background:#16a34a;border:2px solid #fafcfd}
#mp-dm .srch{margin:10px 12px 4px;padding:8px 11px;border-radius:6px;border:1.5px solid #cbd5e1;background:#fff;color:#111;font-size:14px;width:calc(100% - 24px);outline:none}
#mp-dm .srch:focus{border-color:#0891b2}
#mp-dm .lst{flex:1;overflow-y:auto;padding:2px 6px 8px}
#mp-dm .sc{padding:10px 8px 4px;font-size:11px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:#64748b}
#mp-dm .row{display:flex;align-items:center;gap:10px;padding:8px;border-radius:7px;cursor:pointer}
#mp-dm .row:hover{background:#e2e9ec}
#mp-dm .row .mid{flex:1;min-width:0}
#mp-dm .row .nm{font-weight:600;color:#111;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#mp-dm .row .pv{font-size:12.5px;color:#475569;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#mp-dm .row .rt{font-size:11px;color:#64748b;text-align:right}
#mp-dm .row .ub{display:inline-block;margin-top:2px;min-width:19px;height:19px;border-radius:10px;background:#0891b2;color:#fff;font:700 11px/19px Arial;padding:0 6px;text-align:center}
#mp-dm .empty{padding:26px 16px;text-align:center;color:#64748b;font-size:13px}
#mp-dm .msgs{flex:1;overflow-y:auto;padding:12px 12px 6px;display:flex;flex-direction:column;gap:3px;background:#f1f5f9}
#mp-dm .bb{max-width:80%;padding:8px 12px;border-radius:12px;word-wrap:break-word;overflow-wrap:anywhere;white-space:pre-wrap;position:relative}
#mp-dm .bb.me{align-self:flex-end;background:#0891b2;color:#fff;border-bottom-right-radius:3px}
#mp-dm .bb.th{align-self:flex-start;background:#e2e9ec;color:#111;border:1px solid #cbd5e1;border-bottom-left-radius:3px}
#mp-dm .mt{font-size:10.5px;color:#64748b;margin:0 6px 5px;align-self:flex-end}
#mp-dm .mt.l{align-self:flex-start}
#mp-dm .mt.f{color:#dc2626}
#mp-dm .day{align-self:center;font-size:11px;color:#64748b;margin:8px 0 4px}
#mp-dm .cmp{display:flex;gap:8px;padding:10px;background:#e2e9ec;border-top:1.5px solid #cbd5e1}
#mp-dm .cmp input{flex:1;min-width:0;padding:8px 12px;border-radius:6px;border:1.5px solid #cbd5e1;background:#fff;color:#111;font-size:14px;outline:none}
#mp-dm .cmp input:focus{border-color:#0891b2}
#mp-dm .cmp button{width:38px;height:38px;border-radius:6px;border:0;background:#0891b2;color:#fff;font-size:17px;cursor:pointer}
#mp-dm .cmp button:disabled{opacity:.4;cursor:default}
#mp-dmt{position:fixed;top:52px;left:50%;transform:translateX(-50%);z-index:10065;max-width:min(320px,calc(100vw - 32px));padding:9px 14px;border-radius:8px;background:#fff;color:#111;border:2px solid #0891b2;box-shadow:0 8px 24px rgba(0,0,0,.16);font:13px/1.35 Arial,sans-serif;cursor:pointer;display:none}
#mp-dmt b{display:block;color:#0e7490;margin-bottom:1px}
`;
            document.head.appendChild(css);
            const el = (tag, cls, parent, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; if (parent) parent.appendChild(e); return e; };
            const btn = el('button', '', document.body); btn.id = 'mp-dmb'; btn.title = 'Messages';
            el('span', 'ic', btn, '\u{1F4AC}');
            el('span', 'lb', btn, 'Messages');
            const badge = el('span', 'bd', btn); badge.style.display = 'none';
            const box = el('div', '', document.body); box.id = 'mp-dm';
            const toast = el('div', '', document.body); toast.id = 'mp-dmt';
            for (const evn of ['keydown', 'keyup', 'keypress', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'wheel', 'contextmenu', 'click', 'dblclick', 'touchstart']) for (const n of [box, btn, toast]) n.addEventListener(evn, e => e.stopPropagation());
            let openId = null, listMode = true, isOpen = false, filter = '';
            const hue = id => { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360; return h; };
            const avatar = (parent, id, name, online) => { const a = el('div', 'av', parent, (name || '?').trim().charAt(0).toUpperCase() || '?'); a.style.background = 'hsl(' + hue(id) + ',55%,45%)'; if (online) el('span', 'on', a); return a; };
            const unreadTotal = () => { let n = 0; for (const t of dms.values()) n += t.unread | 0; return n; };
            const online = id => dir.has(id) || !!(S.peers.get(id) && S.peers.get(id).ev && S.peers.get(id).ev.open);
            const isMatchActive = () => {
                if (typeof S !== 'undefined' && S.inGame) return true;
                if (typeof simulation !== 'undefined' && typeof simulation.onTitlePage === 'boolean') return !simulation.onTitlePage;
                const sp = document.getElementById('splash');
                return sp ? getComputedStyle(sp).display === 'none' : false;
            };
            function syncVisibility() {
                const inMatch = isMatchActive();
                btn.style.display = inMatch ? 'none' : 'inline-flex';
                const pBadge = document.querySelector('#mp-pause-dm .bd');
                if (pBadge) {
                    const n = unreadTotal();
                    pBadge.textContent = n > 99 ? '99+' : String(n);
                    pBadge.style.display = n ? '' : 'none';
                }
            }
            function badgeUpdate() { const n = unreadTotal(); badge.textContent = n > 99 ? '99+' : String(n); badge.style.display = n ? '' : 'none'; syncVisibility(); }
            function renderList() {
                box.textContent = '';
                const hd = el('div', 'hd', box); el('div', 'tt', hd, 'Messages');
                const x = el('button', 'ib', hd, '✕'); x.title = 'Close'; x.onclick = () => setOpen(false);
                const sr = el('input', 'srch', box); sr.type = 'text'; sr.placeholder = 'Search players'; sr.value = filter; sr.maxLength = 30;
                const lst = el('div', 'lst', box);
                const draw = () => {
                    lst.textContent = ''; const f = filter.trim().toLowerCase();
                    const convos = [...dms.values()].filter(t => (t.msgs.length) && (!f || t.name.toLowerCase().includes(f))).sort((a, b) => b.at - a.at);
                    if (convos.length) el('div', 'sc', lst, 'Conversations');
                    for (const t of convos) {
                        const r = el('div', 'row', lst); avatar(r, t.id, t.name, online(t.id));
                        const mid = el('div', 'mid', r); el('div', 'nm', mid, t.name);
                        const last = t.msgs[t.msgs.length - 1]; el('div', 'pv', mid, (last.m ? 'You: ' : '') + last.x);
                        const rt = el('div', 'rt', r, fmt(t.at)); if (t.unread) { rt.appendChild(document.createElement('br')); el('span', 'ub', rt, String(t.unread)); }
                        r.onclick = () => openThread(t.id);
                    }
                    const have = new Set(convos.map(t => t.id));
                    const on = [...dir.values()].filter(u => u.id !== S.id && !have.has(u.id) && (!f || u.name.toLowerCase().includes(f))).sort((a, b) => a.name.localeCompare(b.name));
                    if (on.length) el('div', 'sc', lst, 'Online now');
                    for (const u of on) {
                        const r = el('div', 'row', lst); avatar(r, u.id, u.name, true);
                        const mid = el('div', 'mid', r); el('div', 'nm', mid, u.name); el('div', 'pv', mid, u.g ? 'in a game' + (u.lc ? ' · level ' + u.lc : '') : 'in the lobby');
                        r.onclick = () => openThread(u.id, u.name);
                    }
                    if (!convos.length && !on.length) el('div', 'empty', lst, S.id ? (f ? 'No players match.' : 'Nobody else is online right now.') : 'Connecting to the network...');
                };
                sr.oninput = () => { filter = sr.value; draw(); };
                draw(); box._draw = draw;
            }
            function renderThread() {
                const t = dmThread(openId); t.unread = 0; dmSave(); badgeUpdate();
                box.textContent = ''; box._draw = null;
                const hd = el('div', 'hd', box);
                const back = el('button', 'ib', hd, '←'); back.title = 'Back'; back.onclick = () => { openId = null; listMode = true; renderList(); };
                avatar(hd, t.id, t.name, online(t.id));
                const tt = el('div', 'tt', hd, t.name); el('span', 'st', tt, online(t.id) ? 'online' : 'offline');
                const blocked = dmBlocked.has(t.id);
                const bl = el('button', 'ib', hd, blocked ? 'Unblock' : '⛔'); bl.title = blocked ? 'Unblock this player' : 'Block this player'; bl.style.fontSize = blocked ? '12px' : '15px';
                bl.onclick = () => { if (dmBlocked.has(t.id)) dmBlocked.delete(t.id); else dmBlocked.add(t.id); try { localStorage.setItem(DM_BLOCK, JSON.stringify([...dmBlocked])); } catch (e) { } renderThread(); };
                const ms = el('div', 'msgs', box);
                let lastDay = '', lastT = 0;
                for (const m_ of t.msgs) {
                    const d = new Date(m_.t), dk = d.toDateString();
                    if (dk !== lastDay) { lastDay = dk; el('div', 'day', ms, dk === new Date().toDateString() ? 'Today' : d.toLocaleDateString()); }
                    el('div', 'bb ' + (m_.m ? 'me' : 'th'), ms, m_.x);
                    if (m_.m && m_.s !== 'ok') el('div', 'mt' + (m_.s === 'f' ? ' f' : ''), ms, m_.s === 'f' ? 'not delivered' : 'sending...');
                    else if (m_.t - lastT > 120000 || m_ === t.msgs[t.msgs.length - 1]) el('div', 'mt' + (m_.m ? '' : ' l'), ms, fmt(m_.t));
                    lastT = m_.t;
                }
                if (!t.msgs.length) el('div', 'empty', ms, 'Say hi to ' + t.name + '.');
                const cmp = el('div', 'cmp', box);
                const inp = el('input', '', cmp); inp.type = 'text'; inp.maxLength = 500; inp.placeholder = blocked ? 'You blocked this player' : 'Message ' + t.name; inp.disabled = blocked;
                const sb = el('button', '', cmp, '➤'); sb.disabled = blocked; sb.title = 'Send';
                const send = () => { const v = inp.value; if (!v.trim()) return; inp.value = ''; dmSend(t.id, v); inp.focus(); };
                sb.onclick = send; inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); send(); } else if (e.key === 'Escape') { inp.blur(); } };
                ms.scrollTop = ms.scrollHeight; setTimeout(() => { try { inp.focus(); } catch (e) { } }, 30);
            }
            function openThread(id, name) { if (!validId(id)) return; dmThread(id, name); openId = id; listMode = false; renderThread(); }
            function setOpen(v) {
                isOpen = v; box.style.display = v ? 'flex' : 'none'; toast.style.display = 'none';
                if (v) { if (openId) renderThread(); else renderList(); }
            }
            btn.onclick = () => setOpen(!isOpen);
            toast.onclick = () => { toast.style.display = 'none'; const id = toast._id; setOpen(true); if (id) openThread(id); };
            let toastT = 0;
            badgeUpdate();
            return {
                isOpen: id => isOpen && openId === id,
                changed(id) { badgeUpdate(); if (!isOpen) return; if (openId === id) renderThreadKeep(); else if (listMode && box._draw) box._draw(); },
                dir() { if (isOpen && listMode && box._draw) box._draw(); },
                incoming(id, th, text) {
                    badgeUpdate();
                    if (isOpen && openId === id) { th.unread = 0; dmSave(); badgeUpdate(); return; }
                    toast.textContent = ''; el('b', '', toast, th.name); toast.appendChild(document.createTextNode(text.length > 90 ? text.slice(0, 90) + '...' : text));
                    toast._id = id; toast.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => { toast.style.display = 'none'; }, 6000);
                },
                open: openThread, show: () => setOpen(true), toggle: () => setOpen(!isOpen), unreadCount: unreadTotal, syncVisibility,
            };
            function renderThreadKeep() { const old = box.querySelector('.cmp input'), v = old ? old.value : '', had = old && document.activeElement === old; renderThread(); const n = box.querySelector('.cmp input'); if (n && v) n.value = v; if (n && had) n.focus(); }
        })();

        const ui = (function () {
            const mk = (tag, txt, parent, cls) => {
                const e = document.createElement(tag);
                if (txt) e.textContent = txt;
                if (cls) e.className = cls;
                if (parent) parent.appendChild(e);
                return e;
            };
            const css = document.createElement('style');
            css.textContent = `
#mp-panel{width:min(370px,calc(100vw - 24px));max-height:60vh;overflow:auto;box-sizing:border-box;font:14px/1.35 Arial,Helvetica,sans-serif;color:#111;background:#fafcfd;border:2px solid #333;border-radius:8px;padding:10px 12px;text-shadow:none;box-shadow:0 6px 20px rgba(0,0,0,.1)}
#mp-panel button{background:#e2e9ec;color:#111;border:1.5px solid #94a3b8;border-radius:5px;padding:4px 9px;cursor:pointer;font-size:13px;font-weight:600}
#mp-panel button:hover{background:#cbd5e1}
#mp-panel button.primary{background:#0891b2;color:#fff;border-color:#0e7490}
#mp-panel button.primary:hover{background:#0e7490}
#mp-panel button.danger{background:#fee2e2;color:#991b1b;border-color:#fca5a5}
#mp-panel button.danger:hover{background:#fecaca}
#mp-notice{position:fixed;right:14px;top:54px;z-index:10070;width:min(340px,calc(100vw - 28px));padding:12px;background:#fafcfd;color:#111;border:2px solid #333;border-radius:8px;box-shadow:0 8px 28px rgba(0,0,0,.18);font:13px Arial,sans-serif}
#mp-notice strong{display:block;margin-bottom:5px;font-size:14px;color:#111}#mp-notice .actions{display:flex;gap:7px;margin-top:10px}#mp-notice button{flex:1;padding:7px;border-radius:6px;border:1.5px solid #94a3b8;background:#e2e9ec;color:#111;font-weight:600;cursor:pointer}#mp-notice button.primary{background:#0891b2;border-color:#0e7490;color:#fff}
#mp-panel *{box-sizing:border-box}
#mp-panel h3{margin:0 0 6px;font-size:15px;display:flex;justify-content:space-between;align-items:center;color:#111}
#mp-panel .r{display:flex;gap:6px;align-items:center;margin:5px 0;flex-wrap:wrap}
#mp-panel input[type=text],#mp-panel textarea{flex:1;min-width:0;padding:5px 7px;font-size:13px;background:#fff;color:#111;border:1.5px solid #cbd5e1;border-radius:5px}
#mp-panel select{background:#fff;color:#111;border:1.5px solid #cbd5e1;border-radius:5px;padding:3px 5px;font-size:13px}
#mp-panel label{color:#111;font-size:13px;display:inline-flex;align-items:center;gap:4px}
#mp-panel input:disabled,#mp-panel select:disabled{opacity:.55}
#mp-panel .pl{display:flex;align-items:center;gap:6px;padding:7px 2px;border-top:1px solid #cbd5e1}
#mp-panel .pl .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:bold;color:#111}
#mp-panel .pl .sub{font-size:12px;color:#475569;font-weight:normal}
#mp-panel .muted{color:#475569;font-size:12.5px}
#mp-panel .pill{font-size:12px;font-weight:600;background:#e2e9ec;color:#0e7490;border:1px solid #94a3b8;border-radius:4px;padding:2px 7px;max-width:60%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#mp-panel .sec{margin:10px 0 4px;padding-top:6px;border-top:1px solid #cbd5e1;color:#475569;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em}
#mp-panel .dot{width:8px;height:8px;border-radius:50%;background:#16a34a;flex:none}
#mp-panel details summary{cursor:pointer;font-size:12.5px;font-weight:600;color:#0e7490;margin-top:6px}
#mp-pause-actions{padding:6px 8px;}
#mp-pause-actions .mp-pa-row{display:flex;gap:6px;flex-wrap:wrap;}
#mp-pause-actions button{flex:1 1 auto;padding:6px 9px;font-size:13px;font-weight:600;background:#fff;color:#111;border:1px solid #94a3b8;border-radius:5px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:5px;}
#mp-pause-actions button:hover{background:#e2e9ec;}
#mp-pause-dm .bd{min-width:17px;height:17px;border-radius:9px;background:#0891b2;color:#fff;font:700 11px/17px Arial,sans-serif;text-align:center;padding:0 5px;}
#multiplayer-details>summary{cursor:pointer;pointer-events:auto}
@media(max-width:600px){#mp-panel{max-height:45vh}}
`;
            document.head.appendChild(css);

            const details = document.getElementById('multiplayer-details');
            if (!details) {
                console.error('[MP] #multiplayer-details is missing from index.html');
            }
            const panel = document.createElement('div');
            panel.id = 'mp-panel';
            panel.className = 'details-div';
            if (details) details.appendChild(panel);

            const namebar = { style: {}, addEventListener() { } };

            const mkStop = e => e.stopPropagation();
            const notice = document.createElement('div');
            notice.id = 'mp-notice'; notice.style.display = 'none';
            document.body.appendChild(notice);
            for (const ev of ['keydown','keyup','keypress','mousedown','mouseup','pointerdown','pointerup','wheel','contextmenu','click','dblclick']) {
                panel.addEventListener(ev, mkStop);
                namebar.addEventListener(ev, mkStop);
                notice.addEventListener(ev, mkStop);
            }

            const h = mk('h3', '', panel);
            mk('span', 'Multiplayer', h);
            const st = mk('span', 'Connecting...', h, 'pill');
            const nr = mk('div', '', panel, 'r');
            mk('span', 'Name', nr);
            const topName = mk('input', '', nr);
            topName.type = 'text'; topName.maxLength = 20; topName.value = S.baseName; topName.placeholder = 'Username';
            const me = mk('div', '', panel, 'muted'); me.style.display = 'none';
            mk('div', 'Players', panel, 'sec');
            const list = mk('div', '', panel);
            mk('div', 'Room Settings', panel, 'sec');
            const rs = mk('div', '', panel, 'muted'); rs.style.display = 'none';
            const rMode = mk('div', '', panel, 'r');
            const lMode = mk('label', '', rMode);
            mk('span', 'Mode ', lMode);
            const modeSel = mk('select', '', lMode);
            for (const md of CORE.MP_MODES) {
                if (md.id !== 'coop') continue; // Temporarily hide other multiplayer modes
                const o = mk('option', md.label, modeSel); o.value = md.id; o.title = md.desc;
            }
            if (!S.inGame && S.room.mode && S.room.mode !== 'coop') S.room.mode = 'coop';
            modeSel.value = S.room.mode || 'coop';
            const rScale = mk('div', '', panel, 'r');
            const tScale = mk('label', '', rScale);
            const scaleCb = mk('input', '', tScale); scaleCb.type = 'checkbox'; scaleCb.checked = !!S.room.scaleWithPlayers;
            tScale.title = 'Scale enemy count and effective health with the number of players';
            mk('span', 'Scale Mobs & HP with Players', tScale);
            const rTdm = mk('div', '', panel, 'r'); rTdm.style.display = 'none';
            const teamLbl = mk('span', 'Team: Red', rTdm, 'pill');
            const teamBtn = mk('button', 'Switch Team', rTdm);
            teamBtn.onclick = () => { if (MPM()) MPM().toggleMyTeam(); };
            const r2 = mk('div', '', panel, 'r');
            const t3 = mk('label', '', r2);
            const ocb = mk('input', '', t3); ocb.type = 'checkbox'; ocb.checked = !S.room.ask;
            mk('span', 'Open Party', t3);
            const t2 = mk('label', '', r2);
            const pcb = mk('input', '', t2); pcb.type = 'checkbox'; pcb.checked = S.pvp;
            mk('span', 'PvP', t2);
            const r3 = mk('div', '', panel, 'r');
            const t5 = mk('label', '', r3);
            const scb = mk('input', '', t5); scb.type = 'checkbox'; scb.checked = !!S.room.share;
            t5.title = 'Share all non-junk guns, fields, and tech pickups across teammates (null and undefined always share)';
            mk('span', 'Shared Upgrades', t5);
            const r1 = mk('div', '', panel, 'r');
            const t4 = mk('label', '', r1);
            mk('span', 'Max Players ', t4);
            const msel = mk('select', '', t4);
            for (let n = 2; n <= 12; n++) { const o = mk('option', String(n), msel); o.value = String(n); }
            msel.value = String(S.room.max);
            const r4 = mk('div', '', panel, 'r');
            const t6 = mk('label', '', r4);
            const ccb = mk('input', '', t6); ccb.type = 'checkbox'; ccb.checked = communityOn();
            mk('span', 'Include Community Maps', t6);
            const rCfg = mk('div', '', panel, 'r');
            const bCfg = mk('button', 'Mode Settings & Item Bans...', rCfg);
            bCfg.type = 'button';
            bCfg.onclick = () => openRoomConfigModal();
            mk('div', 'Match', panel, 'sec');
            const mr = mk('div', '', panel, 'r');
            const bLoad = mk('button', 'Load Saved Match...', mr);
            const fIn = mk('input', '', mr); fIn.type = 'file'; fIn.accept = '.json,application/json'; fIn.style.display = 'none';
            bLoad.onclick = () => fIn.click();
            fIn.onchange = () => { const f = fIn.files && fIn.files[0]; fIn.value = ''; if (f) loadMatchFile(f); };
            const bLeaveParty = mk('button', 'Leave Party', mr, 'danger');
            bLeaveParty.id = 'mp-leave-party';
            bLeaveParty.type = 'button';
            bLeaveParty.style.display = 'none';
            bLeaveParty.onclick = () => {
                if (details) details.open = false;
                leaveParty({ toTitle: true });
            };

            let cfgModalEl = null;
            let cfgModalDraw = null;
            refreshCfgModal = () => { try { if (cfgModalEl && typeof cfgModalDraw === 'function') cfgModalDraw(); } catch (e) { } };
            openRoomConfigModal = () => {
                if (cfgModalEl) { refreshCfgModal(); return; }
                const ov = document.createElement('div');
                ov.id = 'mp-cfg-modal';
                ov.style.cssText = 'position:fixed;inset:0;z-index:2147481100;background:rgba(15,23,42,.74);display:flex;align-items:center;justify-content:center;padding:18px;font:13.5px/1.4 Arial,Helvetica,sans-serif;color:#f8fafc';
                const closeModal = () => {
                    if (cfgModalEl) { cfgModalEl.remove(); cfgModalEl = null; cfgModalDraw = null; }
                };
                for (const ev of ['keydown', 'keyup', 'keypress', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'wheel', 'click', 'dblclick']) {
                    ov.addEventListener(ev, e => {
                        if (ev === 'keydown' && e.code === 'Escape') { closeModal(); return; }
                        e.stopPropagation();
                    });
                }
                ov.onclick = e => { if (e.target === ov) closeModal(); };

                const card = document.createElement('div');
                card.style.cssText = 'width:min(860px,100%);max-height:86vh;display:flex;flex-direction:column;background:#0f172a;color:#f8fafc;border:1.5px solid #334155;border-radius:10px;padding:18px;box-shadow:0 24px 60px rgba(0,0,0,.6)';

                const hdr = document.createElement('div');
                hdr.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;flex:none';
                const hLeft = document.createElement('div');
                hLeft.style.cssText = 'display:flex;align-items:center;gap:10px;flex-wrap:wrap';
                const hTitle = document.createElement('h3');
                hTitle.textContent = 'Room Configuration & Item Bans';
                hTitle.style.cssText = 'margin:0;font-size:18px;font-weight:700;color:#f8fafc';
                const hRole = document.createElement('span');
                hRole.style.cssText = 'font-size:12px;font-weight:700;padding:2px 8px;border-radius:4px;border:1px solid #475569;background:#1e293b;color:#38bdf8';
                const hClose = document.createElement('button');
                hClose.type = 'button';
                hClose.textContent = 'Close [Esc]';
                hClose.style.cssText = 'background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:6px;padding:5px 12px;font:600 12.5px Arial,sans-serif;cursor:pointer';
                hClose.onclick = closeModal;
                hLeft.append(hTitle, hRole);
                hdr.append(hLeft, hClose);
                card.appendChild(hdr);

                const tabBar = document.createElement('div');
                tabBar.style.cssText = 'display:flex;gap:8px;margin-bottom:12px;border-bottom:1px solid #334155;padding-bottom:10px;flex:none';
                const body = document.createElement('div');
                body.style.cssText = 'flex:1 1 auto;overflow:auto;padding-right:4px';
                card.append(tabBar, body);

                let activeTab = 'settings';
                let banKind = 'gun';
                let banFilter = '';

                const commitChanges = () => {
                    S.room.settings = CORE.sanitizeModeSettings(S.room.settings);
                    S.room.bans = CORE.sanitizeBans(S.room.bans);
                    saveRoomCfgLocal();
                    try {
                        if (typeof destructibleTerrain !== 'undefined' && typeof destructibleTerrain.setEnabled === 'function') {
                            destructibleTerrain.setEnabled(S.room.settings.destructibleTerrain !== false);
                        }
                    } catch (e) { }
                    if (hasPeers() && S.isHost) {
                        sendRoom();
                        if (S.expSel || S.expWait) sendExpCfg();
                    }
                    try {
                        if (typeof build !== 'undefined' && build.isExperimentSelection && typeof build.populateGrid === 'function') {
                            build.populateGrid();
                        }
                    } catch (e) { }
                    renderExpHeader();
                };

                const totalBanCount = () => {
                    const bObj = S.room.bans || CORE.DEFAULT_BANS;
                    return (bObj.gun ? bObj.gun.length : 0) + (bObj.field ? bObj.field.length : 0) + (bObj.tech ? bObj.tech.length : 0) + (bObj.class ? bObj.class.length : 0);
                };

                const collectItemsForKind = (kind) => {
                    const items = [];
                    const seen = new Set();
                    if (kind === 'gun' && typeof b !== 'undefined' && Array.isArray(b.guns)) {
                        for (const g of b.guns) {
                            if (!g || !g.name) continue;
                            const k = String(g.name).toLowerCase();
                            if (seen.has(k)) continue;
                            seen.add(k);
                            items.push({ id: g.name, name: g.name, meta: g.isCursedTechnique ? 'Class Ability' : 'Weapon' });
                        }
                    } else if (kind === 'field' && typeof m !== 'undefined' && Array.isArray(m.fieldUpgrades)) {
                        for (let i = 1; i < m.fieldUpgrades.length; i++) {
                            const f = m.fieldUpgrades[i];
                            if (!f || !f.name || f.isLoreField) continue;
                            const k = String(f.name).toLowerCase();
                            if (seen.has(k)) continue;
                            seen.add(k);
                            items.push({ id: f.name, name: f.name, meta: 'Field' });
                        }
                    } else if (kind === 'tech' && typeof tech !== 'undefined' && Array.isArray(tech.tech)) {
                        for (const t of tech.tech) {
                            if (!t || !t.name || t.isJunk || t.isLore || t.isInstant) continue;
                            const k = String(t.name).toLowerCase();
                            if (seen.has(k)) continue;
                            seen.add(k);
                            items.push({ id: t.name, name: t.name, meta: t.isGunTech ? 'Gun Tech' : (t.isFieldTech ? 'Field Tech' : 'Tech') });
                        }
                    } else if (kind === 'class' && typeof window !== 'undefined' && window.ngonTechClasses && Array.isArray(window.ngonTechClasses.CLASS_DEFS)) {
                        for (const c of window.ngonTechClasses.CLASS_DEFS) {
                            if (!c || !c.id) continue;
                            items.push({ id: c.id, name: c.name || c.id, meta: c.role || 'Class' });
                        }
                    }
                    return items;
                };

                const isEntryBanned = (kind, item) => CORE.isItemBanned(S.room.bans, kind, item.id) || CORE.isItemBanned(S.room.bans, kind, item.name);

                const toggleBanEntry = (kind, item, forceState) => {
                    if (!S.room.bans) S.room.bans = CORE.sanitizeBans({});
                    const arr = S.room.bans[kind] || (S.room.bans[kind] = []);
                    const idLow = String(item.id).trim().toLowerCase();
                    const nameLow = String(item.name).trim().toLowerCase();
                    const currently = arr.some(x => {
                        const xl = String(x || '').trim().toLowerCase();
                        return xl === idLow || xl === nameLow;
                    });
                    const wantBan = forceState !== undefined ? !!forceState : !currently;
                    S.room.bans[kind] = arr.filter(x => {
                        const xl = String(x || '').trim().toLowerCase();
                        return xl !== idLow && xl !== nameLow;
                    });
                    if (wantBan) S.room.bans[kind].push(String(item.id));
                };

                const render = () => {
                    const editable = S.isHost || !hasPeers();
                    hRole.textContent = editable ? 'Host — Editable' : 'Guest — Read Only';
                    hRole.style.color = editable ? '#34d399' : '#fbbf24';

                    tabBar.textContent = '';
                    const mkTab = (id, label) => {
                        const btn = document.createElement('button');
                        btn.type = 'button';
                        btn.textContent = label;
                        const active = activeTab === id;
                        btn.style.cssText = 'padding:7px 14px;border-radius:6px;cursor:pointer;font:700 13px Arial,sans-serif;border:1.5px solid ' + (active ? '#0ea5e9' : '#334155') + ';background:' + (active ? 'rgba(14,165,233,.2)' : '#1e293b') + ';color:' + (active ? '#e0f2fe' : '#cbd5e1');
                        btn.onclick = () => { activeTab = id; render(); };
                        tabBar.appendChild(btn);
                    };
                    mkTab('settings', 'Mode Settings');
                    mkTab('bans', `Banned Items (${totalBanCount()})`);

                    body.textContent = '';
                    const st = S.room.settings || (S.room.settings = CORE.sanitizeModeSettings({}));

                    if (activeTab === 'settings') {
                        const grid = document.createElement('div');
                        grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px';
                        body.appendChild(grid);

                        const addSlider = (label, key, min, max, step, fmtVal, scaleToUI, scaleFromUI) => {
                            const box = document.createElement('div');
                            box.style.cssText = 'background:#1e293b;border:1px solid #334155;border-radius:8px;padding:10px 12px';
                            const top = document.createElement('div');
                            top.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:8px';
                            const lbl = document.createElement('span');
                            lbl.textContent = label;
                            lbl.style.cssText = 'font-weight:700;font-size:13px;color:#e2e8f0';
                            const valEl = document.createElement('span');
                            valEl.style.cssText = 'font-weight:700;font-size:13px;color:#38bdf8;font-variant-numeric:tabular-nums';
                            const curUi = scaleToUI ? scaleToUI(st[key]) : st[key];
                            valEl.textContent = fmtVal(curUi);
                            top.append(lbl, valEl);
                            const inp = document.createElement('input');
                            inp.type = 'range';
                            inp.min = String(min);
                            inp.max = String(max);
                            inp.step = String(step);
                            inp.value = String(curUi);
                            inp.disabled = !editable;
                            inp.style.cssText = 'width:100%;accent-color:#0ea5e9;cursor:' + (editable ? 'pointer' : 'not-allowed');
                            inp.oninput = () => {
                                valEl.textContent = fmtVal(Number(inp.value));
                            };
                            inp.onchange = () => {
                                if (!editable) return;
                                const raw = scaleFromUI ? scaleFromUI(Number(inp.value)) : Number(inp.value);
                                st[key] = raw;
                                commitChanges();
                                valEl.textContent = fmtVal(scaleToUI ? scaleToUI(st[key]) : st[key]);
                            };
                            box.append(top, inp);
                            grid.appendChild(box);
                        };

                        addSlider('Starting Gun Picks (Staging)', 'gunPicks', 0, 8, 1, v => String(Math.round(v)));
                        addSlider('Starting Field Picks (Staging)', 'fieldPicks', 0, 1, 1, v => v ? '1 Field' : 'Disabled');
                        addSlider('Starting Tech Picks (Staging)', 'techPicks', 0, 15, 1, v => String(Math.round(v)));
                        addSlider('Score / Kill Limit', 'scoreLimit', 0, 100, 1, v => v <= 0 ? 'Default' : `${Math.round(v)} pts`);
                        addSlider('Match Timer', 'matchSeconds', 60, 1800, 30, v => `${Math.floor(v / 60)}m ${String(Math.round(v % 60)).padStart(2, '0')}s`);
                        addSlider('Respawn Delay', 'respawnMs', 1.0, 15.0, 0.5, v => `${Number(v).toFixed(1)}s`, ms => Math.round((ms / 1000) * 10) / 10, sec => Math.round(sec * 1000));
                        addSlider('PvP TTK Scale', 'pvpTtkMultiplier', 0.5, 2.0, 0.05, v => `${Number(v).toFixed(2)}x`);
                        addSlider('Boss Rush Waves', 'bossWaves', 1, 10, 1, v => `${Math.round(v)} waves`);
                        addSlider('LOS Zone Shrink Speed', 'losShrinkSpeed', 0.5, 2.5, 0.1, v => `${Number(v).toFixed(1)}x`);

                        const dtBox = document.createElement('label');
                        dtBox.style.cssText = 'background:#1e293b;border:1px solid #334155;border-radius:8px;padding:10px 12px;display:flex;align-items:center;justify-content:space-between;gap:10px;cursor:' + (editable ? 'pointer' : 'not-allowed');
                        const dtLbl = document.createElement('span');
                        dtLbl.innerHTML = '<div style="font-weight:700;color:#e2e8f0">Destructible Terrain</div><div style="font-size:11.5px;color:#94a3b8">Blocks break under fire &amp; regenerate in ~15s</div>';
                        const dtCb = document.createElement('input');
                        dtCb.type = 'checkbox';
                        dtCb.checked = st.destructibleTerrain !== false;
                        dtCb.disabled = !editable;
                        dtCb.style.cssText = 'width:18px;height:18px;accent-color:#0ea5e9';
                        dtCb.onchange = () => {
                            if (!editable) return;
                            st.destructibleTerrain = !!dtCb.checked;
                            commitChanges();
                        };
                        dtBox.append(dtLbl, dtCb);
                        grid.appendChild(dtBox);

                        if (S.room.mode === 'tdm') {
                            const tdmWrap = document.createElement('div');
                            tdmWrap.style.cssText = 'margin-top:14px;background:#1e293b;border:1px solid #334155;border-radius:8px;padding:12px';
                            const tHdr = document.createElement('div');
                            tHdr.textContent = 'Team Assignment (Team Deathmatch)';
                            tHdr.style.cssText = 'font-weight:700;font-size:13.5px;margin-bottom:8px;color:#e2e8f0';
                            tdmWrap.appendChild(tHdr);
                            if (!S.room.teams) S.room.teams = {};
                            const roster = [{ id: S.id || 'local', name: (S.name || 'You') + ' (You)', isMe: true }]
                                .concat(openPeers().map(p => ({ id: p.id, name: p.name || 'Player', isMe: false })));
                            for (const member of roster) {
                                const row = document.createElement('div');
                                row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:5px 0;border-top:1px solid #334155;gap:8px';
                                const nm = document.createElement('span');
                                nm.textContent = member.name;
                                nm.style.cssText = 'font-weight:600;color:#f8fafc';
                                const curTeam = (member.isMe ? S.team : (S.peers.get(member.id)?.team)) || S.room.teams[member.id] || 'red';
                                const btns = document.createElement('div');
                                btns.style.cssText = 'display:flex;gap:6px';
                                for (const tm of ['red', 'blue']) {
                                    const bTm = document.createElement('button');
                                    bTm.type = 'button';
                                    bTm.textContent = tm === 'red' ? 'Red' : 'Blue';
                                    const active = curTeam === tm;
                                    bTm.disabled = !editable;
                                    bTm.style.cssText = 'padding:3px 10px;border-radius:5px;font:700 12px Arial,sans-serif;cursor:' + (editable ? 'pointer' : 'not-allowed') + ';border:1px solid ' + (tm === 'red' ? '#ef4444' : '#3b82f6') + ';background:' + (active ? (tm === 'red' ? '#b91c1c' : '#1d4ed8') : '#0f172a') + ';color:#fff;opacity:' + (editable || active ? '1' : '0.55');
                                    bTm.onclick = () => {
                                        if (!editable) return;
                                        S.room.teams[member.id] = tm;
                                        if (member.isMe) S.team = tm;
                                        else {
                                            const pr = S.peers.get(member.id);
                                            if (pr) pr.team = tm;
                                        }
                                        if (MPM() && typeof MPM().assignTeams === 'function') MPM().assignTeams();
                                        commitChanges();
                                        render();
                                    };
                                    btns.appendChild(bTm);
                                }
                                row.append(nm, btns);
                                tdmWrap.appendChild(row);
                            }
                            body.appendChild(tdmWrap);
                        }

                        if (editable) {
                            const fRow = document.createElement('div');
                            fRow.style.cssText = 'margin-top:14px;display:flex;justify-content:flex-end';
                            const resetBtn = document.createElement('button');
                            resetBtn.type = 'button';
                            resetBtn.textContent = 'Reset Mode Defaults';
                            resetBtn.style.cssText = 'background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:6px;padding:6px 12px;font:600 12.5px Arial,sans-serif;cursor:pointer';
                            resetBtn.onclick = () => {
                                S.room.settings = CORE.sanitizeModeSettings({});
                                commitChanges();
                                render();
                            };
                            fRow.appendChild(resetBtn);
                            body.appendChild(fRow);
                        }
                    } else {
                        const subBar = document.createElement('div');
                        subBar.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px';
                        for (const [k, label] of [['gun', 'Guns'], ['field', 'Fields'], ['tech', 'Techs'], ['class', 'Classes']]) {
                            const cnt = (S.room.bans && Array.isArray(S.room.bans[k])) ? S.room.bans[k].length : 0;
                            const sb = document.createElement('button');
                            sb.type = 'button';
                            sb.textContent = `${label} (${cnt})`;
                            const active = banKind === k;
                            sb.style.cssText = 'padding:5px 11px;border-radius:6px;cursor:pointer;font:700 12.5px Arial,sans-serif;border:1px solid ' + (active ? '#38bdf8' : '#334155') + ';background:' + (active ? 'rgba(56,189,248,.18)' : '#1e293b') + ';color:' + (active ? '#e0f2fe' : '#cbd5e1');
                            sb.onclick = () => { banKind = k; render(); };
                            subBar.appendChild(sb);
                        }
                        body.appendChild(subBar);

                        const tools = document.createElement('div');
                        tools.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px';
                        const search = document.createElement('input');
                        search.type = 'search';
                        search.value = banFilter;
                        search.placeholder = 'Search vanilla or modded items...';
                        search.style.cssText = 'flex:1 1 220px;padding:7px 10px;background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:6px;font:13px Arial,sans-serif';
                        tools.appendChild(search);

                        const allKindItems = collectItemsForKind(banKind);
                        const getFiltered = () => {
                            const qStr = banFilter.trim().toLowerCase();
                            return qStr ? allKindItems.filter(it => String(it.name).toLowerCase().includes(qStr) || String(it.id).toLowerCase().includes(qStr)) : allKindItems;
                        };

                        if (editable) {
                            const mkAct = (txt, css, onClick) => {
                                const btn = document.createElement('button');
                                btn.type = 'button';
                                btn.textContent = txt;
                                btn.style.cssText = 'padding:6px 10px;border-radius:6px;cursor:pointer;font:600 12px Arial,sans-serif;' + css;
                                btn.onclick = onClick;
                                tools.appendChild(btn);
                            };
                            mkAct('Ban Filtered', 'background:#7f1d1d;color:#fee2e2;border:1px solid #ef4444', () => {
                                for (const it of getFiltered()) toggleBanEntry(banKind, it, true);
                                commitChanges();
                                render();
                            });
                            mkAct('Unban Filtered', 'background:#1e293b;color:#cbd5e1;border:1px solid #475569', () => {
                                for (const it of getFiltered()) toggleBanEntry(banKind, it, false);
                                commitChanges();
                                render();
                            });
                            mkAct('Clear All Bans', 'background:#1e293b;color:#fca5a5;border:1px solid #7f1d1d', () => {
                                S.room.bans = CORE.sanitizeBans({});
                                commitChanges();
                                render();
                            });
                        }
                        body.appendChild(tools);

                        const listGrid = document.createElement('div');
                        listGrid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:7px';
                        body.appendChild(listGrid);

                        const drawGrid = () => {
                            listGrid.textContent = '';
                            const filtered = getFiltered();
                            if (!filtered.length) {
                                const empty = document.createElement('div');
                                empty.textContent = 'No matching items found.';
                                empty.style.cssText = 'color:#94a3b8;padding:12px 4px;grid-column:1/-1';
                                listGrid.appendChild(empty);
                                return;
                            }
                            for (const it of filtered) {
                                const banned = isEntryBanned(banKind, it);
                                const cardBtn = document.createElement('button');
                                cardBtn.type = 'button';
                                cardBtn.disabled = !editable;
                                cardBtn.style.cssText = 'text-align:left;padding:8px 10px;border-radius:7px;cursor:' + (editable ? 'pointer' : 'default') + ';border:1.5px solid ' + (banned ? '#ef4444' : '#334155') + ';background:' + (banned ? 'rgba(239,68,68,.18)' : '#1e293b') + ';color:#f8fafc';
                                const t1 = document.createElement('div');
                                t1.textContent = it.name;
                                t1.style.cssText = 'font-weight:700;font-size:13px;color:' + (banned ? '#fca5a5' : '#f8fafc') + ';text-decoration:' + (banned ? 'line-through' : 'none');
                                const t2 = document.createElement('div');
                                t2.textContent = (banned ? 'BANNED · ' : 'Allowed · ') + it.meta;
                                t2.style.cssText = 'font-size:11px;margin-top:2px;color:' + (banned ? '#f87171' : '#94a3b8');
                                cardBtn.append(t1, t2);
                                cardBtn.onclick = () => {
                                    if (!editable) return;
                                    toggleBanEntry(banKind, it);
                                    commitChanges();
                                    render();
                                };
                                listGrid.appendChild(cardBtn);
                            }
                        };
                        search.oninput = () => {
                            banFilter = search.value;
                            drawGrid();
                        };
                        drawGrid();
                    }
                };

                cfgModalDraw = render;
                render();
                ov.appendChild(card);
                document.body.appendChild(ov);
                cfgModalEl = ov;
                try { if (document.exitPointerLock) document.exitPointerLock(); } catch (e) { }
            };

            const matchSync = () => {
                const hostish = S.isHost || !hasPeers();
                bLoad.style.display = !S.inGame && hostish ? '' : 'none';
                mr.style.display = (!S.inGame && hostish) ? '' : 'none';
                if (dmView) dmView.syncVisibility();
                pauseSave();
            };
            // Compact pause menu multiplayer action bar: Messages + Mode Settings + (Host) Force Launch + Save Match + Exit Match
            const pauseSave = () => {
                if (dmView && dmView.syncVisibility) dmView.syncVisibility();
                const el = document.getElementById('pause-grid-left');
                if (!el) return;
                const inMatch = !!(S.inGame || (typeof simulation !== 'undefined' && !simulation.onTitlePage) || (typeof gameRunning === 'function' && gameRunning()));
                const oldBar = el.querySelector('#mp-pause-actions');
                if (!inMatch) { if (oldBar) oldBar.remove(); return; }
                const wantSave = S.isHost || !hasPeers();
                const wantParty = hasPeers();
                const wantLaunch = wantSave && !!(MPM() && typeof MPM().isInStaging === 'function' && MPM().isInStaging());
                if (oldBar && (!!oldBar.querySelector('#mp-pause-save') === wantSave) && (!!oldBar.querySelector('#mp-pause-launch') === wantLaunch) && (oldBar.dataset.party === (wantParty ? '1' : '0')) && !!oldBar.querySelector('#mp-pause-cfg')) return;
                if (oldBar) oldBar.remove();

                const wrap = document.createElement('div');
                wrap.id = 'mp-pause-actions';
                wrap.className = 'pause-grid-module';
                wrap.dataset.party = wantParty ? '1' : '0';
                const row = document.createElement('div');
                row.className = 'mp-pa-row';

                const bm = document.createElement('button');
                bm.id = 'mp-pause-dm';
                bm.type = 'button';
                const ic = document.createElement('span'); ic.textContent = '\u{1F4AC}';
                const lb = document.createElement('span'); lb.textContent = 'Messages';
                const bd = document.createElement('span'); bd.className = 'bd';
                const n = dmView ? dmView.unreadCount() : 0;
                bd.textContent = n > 99 ? '99+' : String(n);
                bd.style.display = n ? '' : 'none';
                bm.append(ic, lb, bd);
                bm.onclick = (e) => { e.stopPropagation(); if (dmView) dmView.toggle(); };
                row.appendChild(bm);

                const bc = document.createElement('button');
                bc.id = 'mp-pause-cfg';
                bc.type = 'button';
                bc.textContent = 'Mode Settings';
                bc.onclick = (e) => { e.stopPropagation(); openRoomConfigModal(); };
                row.appendChild(bc);

                if (wantLaunch) {
                    const bl = document.createElement('button');
                    bl.id = 'mp-pause-launch';
                    bl.type = 'button';
                    bl.textContent = 'Force Launch';
                    bl.onclick = (e) => { e.stopPropagation(); if (MPM() && typeof MPM().launchFromStaging === 'function') MPM().launchFromStaging(false); };
                    row.appendChild(bl);
                }

                if (wantSave) {
                    const bs = document.createElement('button');
                    bs.id = 'mp-pause-save';
                    bs.type = 'button';
                    bs.textContent = 'Save Match';
                    bs.onclick = () => saveMatchNow();
                    row.appendChild(bs);
                }

                const be = document.createElement('button');
                be.id = 'mp-pause-exit';
                be.type = 'button';
                be.textContent = wantParty ? 'Leave Party' : 'Exit Match';
                be.onclick = () => exitMatch({ leaveParty: wantParty });
                row.appendChild(be);

                wrap.appendChild(row);
                el.insertBefore(wrap, el.children[1] || null);
            };
            try {
                const pg = document.getElementById('pause-grid-left');
                if (pg) new MutationObserver(() => {
                    const inMatch = !!(S.inGame || (typeof simulation !== 'undefined' && !simulation.onTitlePage) || (typeof gameRunning === 'function' && gameRunning()));
                    if (!inMatch) return;
                    const wantSave = S.isHost || !hasPeers();
                    const wantParty = hasPeers();
                    const wantLaunch = wantSave && !!(MPM() && typeof MPM().isInStaging === 'function' && MPM().isInStaging());
                    const bar = pg.querySelector('#mp-pause-actions');
                    if (!bar || (!!bar.querySelector('#mp-pause-save') !== wantSave) || (!!bar.querySelector('#mp-pause-launch') !== wantLaunch) || (bar.dataset.party !== (wantParty ? '1' : '0'))) pauseSave();
                }).observe(pg, { childList: true });
            } catch (e) { }
            const roomEditable = () => S.isHost || !hasPeers();
            const roomChanged = () => {
                if (!roomEditable()) { syncRoom(); return; }
                S.together = true; S.room.gun = true;
                if (!S.inGame) {
                    S.room.mode = modeSel.value || 'coop';
                    const mc = CORE.getModeConfig(S.room.mode);
                    if (mc.pvp) pcb.checked = true;
                    if (S.room.mode === 'tdm' && MPM()) MPM().assignTeams();
                }
                S.room.scaleWithPlayers = !!scaleCb.checked;
                S.pvp = CORE.getModeConfig(S.room.mode).pvp ? true : pcb.checked;
                S.room.ask = !ocb.checked; S.room.share = !!scb.checked;
                S.room.max = Math.max(2, Math.min(12, +msel.value || 8));
                sendRoom();
                syncRoom();
            };
            modeSel.onchange = scaleCb.onchange = pcb.onchange = ocb.onchange = scb.onchange = msel.onchange = roomChanged;
            ccb.onchange = () => { if (roomEditable() && !S.inGame) { setCommunity(ccb.checked); sendRoom(); } syncRoom(); };
            function syncRoom() {
                matchSync();
                if (!S.inGame && roomEditable() && S.room.mode && S.room.mode !== 'coop') S.room.mode = 'coop';
                modeSel.value = S.room.mode || 'coop';
                scaleCb.checked = !!S.room.scaleWithPlayers;
                const isTdm = S.room.mode === 'tdm';
                rTdm.style.display = isTdm ? 'flex' : 'none';
                if (isTdm) {
                    const tm = (S.team || (S.room.teams && S.room.teams[S.id]) || 'red');
                    teamLbl.textContent = 'Team: ' + (tm === 'blue' ? 'Blue' : 'Red');
                    teamLbl.style.color = tm === 'blue' ? '#1d4ed8' : '#b91c1c';
                }
                ccb.checked = (S.isHost || !hasPeers()) ? communityOn() : !!S.room.comm;
                pcb.checked = !!S.pvp; ocb.checked = !S.room.ask; scb.checked = !!S.room.share; msel.value = String(S.room.max);
                const ed = roomEditable();
                const mc = CORE.getModeConfig(S.room.mode);
                modeSel.disabled = !ed || S.inGame;
                scaleCb.disabled = !ed;
                pcb.disabled = !ed || mc.pvp;
                ocb.disabled = scb.disabled = msel.disabled = !ed; ccb.disabled = !ed || S.inGame;
                rs.textContent = ed ? '' : 'Set by the host.';
                rs.style.display = ed ? 'none' : '';
            }

            let nameTimer = 0;
            const applyName = () => {
                clearTimeout(nameTimer);
                const n = cleanName(topName.value);
                if (!n || n === S.baseName) return;
                try { localStorage.setItem('p2pUsername', n); } catch (e) {}
                if (hasPeers()) { S.name = n; S.baseName = n; sendEv({ t: 'name', name: n }); refresh(); return; }
                startPeer(n);
            };
            topName.addEventListener('input', () => { clearTimeout(nameTimer); nameTimer = setTimeout(applyName, 1200); });
            topName.addEventListener('change', applyName);
            topName.addEventListener('keydown', e => { if (e.key === 'Enter') applyName(); });

            if (details) {
                details.addEventListener('toggle', () => {
                    try { localStorage.setItem('ngonmp_open', details.open ? '1' : '0'); } catch (e) {}
                });
                try { details.open = localStorage.getItem('ngonmp_open') === '1'; } catch (e) {}
            }

            const seed = seedEl();
            if (seed) seed.addEventListener('input', () => { if (!S.inGame) sendEv({ t: 'seed', seed: getSeed() }); });

            function refreshDir() {
                const users = [...dir.values()].sort((a, b) => a.name.localeCompare(b.name));
                const summary = details && details.querySelector('summary');
                if (summary) summary.textContent = 'Multiplayer (' + Math.max(users.length, S.id ? 1 : 0) + ' Online)';
                list.textContent = '';
                const hasSignaling = wsOpen || !!bc || !!hub || !!(hubConn && hubConn.open);
                if (!users.length) mk('div', S.id ? 'Looking for other players...' : 'Connecting to the network...', list, 'muted');
                else if (S.id && !hasSignaling) mk('div', 'Reconnecting to the player list...', list, 'muted');
                for (const u of users) {
                    const p = S.peers.get(u.id), conn = !!(p && p.ev && p.ev.open);
                    const row = mk('div', '', list, 'pl');
                    mk('span', '', row, 'dot').style.background = u.g ? '#16a34a' : '#94a3b8';
                    const nm = mk('span', '', row, 'nm');
                    nm.textContent = u.name + (u.id === S.id ? ' (You)' : '');
                    mk('div', u.g ? 'Level ' + (u.lc + 1) : 'In Menu', nm, 'sub').style.display = 'block';
                    if (u.id === S.id) continue;
                    if (conn) {
                        mk('span', 'Connected', row, 'muted');
                        if (S.isHost || !hasPeers()) {
                            const kb = mk('button', 'Kick', row, 'danger');
                            kb.title = 'Remove this player from your session';
                            kb.onclick = () => kickPeer(u.id, 'kicked by host');
                        }
                    } else {
                        const jb = mk('button', 'Request to Join', row);
                        jb.title = 'Ask this player for permission to join';
                        jb.onclick = () => requestJoin(u.id);
                        const ib = mk('button', 'Invite', row);
                        ib.title = 'Invite this player to your session';
                        ib.onclick = () => invitePlayer(u.id, u.name);
                    }
                }
            }
            function refresh() {
                syncRoom();
                const open = openPeers();
                const inParty = open.length > 0 || S.peers.size > 0 || !!S.hostId;
                bLeaveParty.style.display = inParty ? '' : 'none';
                mr.style.display = (!S.inGame && (S.isHost || !hasPeers())) || inParty ? '' : 'none';
                const people = S.id ? (open.length ? (S.isHost ? 'Hosting ' : 'Joined ') + (open.length + 1) + ' Players' : 'Online') : 'Connecting...';
                st.textContent = people; st.title = people;
                refreshDir();
            }
            const bannerEl = mk('div', '', document.body);
            bannerEl.style.cssText = 'position:fixed;left:50%;top:52px;transform:translateX(-50%);z-index:10055;max-width:min(560px,92vw);padding:9px 16px;background:#fff;color:#111;border:2px solid #0891b2;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.16);font:600 14px Arial,sans-serif;text-align:center;display:none;pointer-events:none';
            function banner(text) { if (text) { bannerEl.textContent = text; bannerEl.style.display = 'block'; } else bannerEl.style.display = 'none'; }
            function notify(title, message, accept, decline) {
                notice.textContent = '';
                mk('strong', title, notice);
                mk('div', message, notice);
                const actions = mk('div', '', notice, 'actions');
                const yes = mk('button', accept ? 'Accept' : 'OK', actions);
                yes.className = 'primary';
                yes.onclick = () => { notice.style.display = 'none'; if (accept) accept(); };
                if (decline) {
                    const no = mk('button', 'Decline', actions);
                    no.onclick = () => { notice.style.display = 'none'; decline(); };
                }
                notice.style.display = 'block';
            }
            return {
                setId(id) {
                    me.textContent = ''; me.style.display = 'none';
                    if (document.activeElement !== topName) topName.value = S.baseName;
                },
                status(s) { st.textContent = s; st.title = s; },
                notify, banner, refresh, refreshDir, pauseSave
            };
            pauseSaveGlobal = pauseSave;
        })();

        // chat: Enter opens a box
        (function () {
            const inp = document.createElement('input'); inp.maxLength = 200; inp.placeholder = 'chat (Enter to send, Esc to cancel)';
            inp.style.cssText = 'display:none;position:fixed;left:10px;bottom:10px;width:min(420px,60vw);z-index:9999;padding:10px;font-size:16px;background:#e8e8e8cf;border:0;';
            document.body.appendChild(inp);
            let open = false;
            const close = () => { open = false; inp.style.display = 'none'; inp.blur(); };
            document.addEventListener('keydown', e => {
                if (!open && window.ngonUI && typeof window.ngonUI.isActive === 'function' && window.ngonUI.isActive()) return;
                if (open) {
                    e.stopPropagation();
                    if (e.key === 'Enter') {
                        const t = inp.value.trim();
                        if (t) {
                            if (t.startsWith('/') && MPM() && MPM().handleCommand(t)) { close(); e.preventDefault(); return; }
                            sendEv({ t: 'chat', x: t }); S.myBubble = { t, at: now() }; chatShow(S.name, t);
                        }
                        close(); e.preventDefault();
                    }
                    else if (e.key === 'Escape') { close(); e.preventDefault(); }
                    return;
                }
                if (e.key === 'Enter') {
                    const t = e.target; const typing = t && (t.tagName === 'TEXTAREA' || t.isContentEditable || (t.tagName === 'INPUT' && !['button', 'submit', 'checkbox', 'radio', 'range', 'color', 'file'].includes(t.type)));
                    if (!typing && S.inGame) { e.preventDefault(); e.stopPropagation(); open = true; inp.value = ''; inp.style.display = 'block'; setTimeout(() => inp.focus(), 0); }
                }
            }, true);
        })();

        // ------------------------------------------------------------------ install
        const gameRunning = () => typeof simulation.onTitlePage === 'boolean' ? !simulation.onTitlePage : (() => { const sp = document.getElementById('splash'); return sp ? getComputedStyle(sp).display === 'none' : false; })();
        for (const key of ['spawnRandomPowerUp', 'spawnBossPowerUp', 'spawnTechPowerUps']) {
            if (typeof powerUps[key] !== 'function') continue;
            wrapFn(powerUps, key, 'powerUps.' + key, orig => function () {
                S.dropCtx = (S.dropCtx | 0) + 1;
                try { return orig.apply(this, arguments); } finally { S.dropCtx--; }
            });
        }
        const recordDrop = guard('drop.record', (name, before) => {
            if (!(S.dropCtx > 0) || !S.isHost || S.replayDrop || !hasPeers() || powerUp.length <= before) return;
            const pu = powerUp[powerUp.length - 1];
            if (pu && pu.position) dropQ.push([String(name), q(pu.position.x), q(pu.position.y), q(pu.size)]);
        });
        // Pickups made by a player's OWN code (techs, fields, healing overflow...) are shared too: every other client spawns its own copy.
        const recordOwnSpawn = guard('po.record', (name, before) => {
            if (powerUp.length <= before || S.dropCtx > 0 || S.replayDrop || S.netCtx > 0 || S.levelPhase > 0 || S.mobPhase > 0) return;
            if (!S.inGame || S.loading || S.solo || S.applying || S.dead || !hasPeers() || ownPuQ.length > 60) return;
            if (simulation.cycle - (S.levelStartCycle | 0) < 150) return;        // the level's starting pickups are personal: everybody already spawns their own set, mirroring them showed two guns / two sets
            const pu = powerUp[powerUp.length - 1];
            if (pu && pu.position) ownPuQ.push([String(name), q(pu.position.x), q(pu.position.y), q(pu.size)]);
        });
        wrapFn(powerUps, 'directSpawn', 'powerUps.directSpawn', orig => function (x, y, name) {
            const before = powerUp.length;
            const r = orig.apply(this, arguments);
            recordDrop(name, before);
            recordOwnSpawn(name, before);
            return r;
        });
        wrapSpawns();
        wrapFn(mobs, 'spawn', 'mobs.spawn.authority', orig => function () {
            if (!S.isHost && S.room.mode !== 'race' && !S.buildingLevel && !S.replay && !S.creatingGhost) return undefined;
            return orig.apply(this, arguments);
        });
        wrapButtons();
        wrapTriggers();
        wrapWorldElements();
        wrapPopulateLevels();
        wrapLevelFrameRandom();
        wrapNewFeatures();
        wrapElevators();
        // every player gets their OWN random gun / field / tech choices (n-gon's seeded generator would otherwise offer the same ones to everybody)
        for (const k of ['gun', 'field', 'tech']) {
            if (typeof powerUps !== 'undefined' && powerUps[k]) wrapFn(powerUps[k], 'effect', 'powerUps.' + k + '.effect', orig => function () {
                if (!(S.inGame && !S.solo && hasPeers() && typeof Math.hash === 'function')) return orig.apply(this, arguments);
                const realSeed = Math.seed;
                try { Math.seed = Math.abs(Math.hash(S.id + '|' + (S.pickN = (S.pickN | 0) + 1) + '|' + Date.now() + '|' + (performance.now() | 0))); return orig.apply(this, arguments); }
                finally { Math.seed = realSeed; }
            });
        }
        // harder difficulties delay the first gun; in a shared room everybody can still start armed (host option)
        if (typeof powerUps !== 'undefined' && typeof powerUps.spawnStartingPowerUps === 'function') {
            wrapFn(powerUps, 'spawnStartingPowerUps', 'powerUps.spawnStartingPowerUps', orig => function (x, y) {
                try {
                    if (S.inGame && !S.solo && hasPeers() && S.room.gun !== false && level.levelsCleared === 0 && b.inventory.length === 0 && !this._mpGunGiven
                        && powerUps.difficulty.equipmentDelay() > 0) {
                        this._mpGunGiven = true; setTimeout(() => { powerUps._mpGunGiven = false; }, 3000);
                        powerUps.spawn(x + 30, y, 'gun', false);
                    }
                } catch (e) { }
                return orig.apply(this, arguments);
            });
        }
        if (typeof powerUps !== 'undefined' && powerUps.difficulty) {
            wrapFn(powerUps.difficulty, 'effect', 'powerUps.difficulty.effect', orig => function () {
                if (S.inGame && !S.solo && hasPeers() && !S.isHost) {
                    try { ui.banner('Only the host chooses the difficulty.'); setTimeout(() => ui.banner(null), 2500); } catch (e) { }
                    return;
                }
                return orig.apply(this, arguments);
            });
            wrapFn(powerUps.difficulty, 'updateScale', 'difficulty.updateScale', orig => function () {
                const r = orig.apply(this, arguments);
                if (S.isHost && !S.solo && S.inGame && !S.diffApplying && hasPeers()) sendEv({ t: 'diff', o: cleanDiff(simulation.difficultyOptions) });
                return r;
            });
        }
        if (typeof build !== 'undefined' && build) {
            wrapFn(build, 'reset', 'build.reset', orig => function () {
                if (!S.expLaunching && (S.expWait || S.expReady)) cancelExpReady();
                const r = orig.apply(this, arguments);
                Promise.resolve(r).then(() => {
                    if (S.inGame && !S.solo && hasPeers() && !S.expWait) {
                        S.expSel = true; S.expReady = false;
                        sendEv({ t: 'exp', st: 'sel' });
                        renderExpHeader();
                    }
                }).catch(() => { });
                return r;
            });
            wrapFn(build, 'startExperiment', 'build.startExperiment', orig => function () {
                if (S.expForceGo) return orig.apply(this, arguments);
                if (S.expWait) return undefined;
                if (!S.expSel || S.solo || !S.inGame || !hasPeers() || S.applying) {
                    if (S.expSel) { S.expSel = false; sendEv({ t: 'exp', st: 'go' }); }
                    return orig.apply(this, arguments);
                }
                S.expReady = true; sendEv({ t: 'exp', st: 'ready' });
                const self = this, args = arguments;
                S.expWait = () => orig.apply(self, args); S.expWaitAt = now();
                expTryRelease();
                renderExpHeader();
                return undefined;
            });
        } else HOOKS['build'] = false;
        wrapDeath();
        // explosions & bursts: capture draws through b.explosion and simulation.drawList with smart throttling
        const fxSeen = new WeakSet();
        const pushFxItem = (e) => {
            if (!e || typeof e !== 'object' || e._mp) return;
            if (!Number.isFinite(e.x) || !Number.isFinite(e.y) || !Number.isFinite(e.radius) || e.radius <= 0 || e.radius > 3000) return;
            if (!CORE.isValidFxColor(e.color)) return;
            const tVal = Number.isFinite(e.time) ? Math.max(1, Math.min(40, Math.round(e.time))) : simulation.drawTime;
            CORE.enqueueExplosionFx(fxQ, [q(e.x), q(e.y), q(e.radius), e.color.trim(), tVal], 72);
        };
        if (typeof b !== 'undefined' && b && typeof b.explosion === 'function') {
            wrapFn(b, 'explosion', 'b.explosion', orig => function () {
                const list = simulation.drawList, n0 = list ? list.length : 0;
                const r = orig.apply(this, arguments);
                try {
                    if (list && hasPeers() && S.isHost !== undefined && !S.solo && S.inGame && !S.loading) {
                        for (let i = n0; i < list.length; i++) {
                            const e = list[i];
                            if (!e || typeof e !== 'object') continue;
                            fxSeen.add(e);
                            pushFxItem(e);
                        }
                    }
                } catch (e) { }
                return r;
            });
        } else HOOKS['b.explosion'] = false;

        // Capture all other explosion rings, circleFlares, shockwaves, modded hit flashes, and radiation blooms pushed to drawList
        Matter.Events.on(engine, 'afterUpdate', guard('fxScan', () => {
            const list = simulation.drawList;
            if (!list || !list.length) return;
            const live = hasPeers() && !S.solo && S.inGame && !S.loading;
            for (let i = 0; i < list.length; i++) {
                const e = list[i];
                if (!e || typeof e !== 'object' || fxSeen.has(e)) continue;
                fxSeen.add(e);
                if (!live || e._mp) continue;
                if (!S.isHost && (S.mobPhase > 0 || S.netCtx > 0)) continue;
                pushFxItem(e);
            }
        }));

        // Keep n-gon's native 72 Hz simulation speed regardless of the selected FPS cap.
        // The original game advances one simulation cycle per rendered frame, so selecting
        // 60/45/30 FPS also slows the simulation. This accumulator runs fixed 72 Hz updates
        // and lets requestAnimationFrame render at whatever cadence the display supports.
        let ngonLoopStats = null;
        (function installFixedRateSimulation() {
            const FIXED_STEP_MS = 1000 / 72;
            let lastFrameTime = null;
            let accumulator = 0;

            // Keep the public interval consistent for multiplayer cycle synchronization.
            try {
                Object.defineProperty(simulation, 'fpsInterval', {
                    configurable: true,
                    enumerable: true,
                    get() { return FIXED_STEP_MS; },
                    set(_value) { /* FPS preference no longer changes simulation speed. */ }
                });
            } catch (e) {
                simulation.fpsInterval = FIXED_STEP_MS;
            }

            let loopFails = 0, loopFailTotal = 0, loopSeen = new Set();
            const heal = guard('loopHeal', () => {
                // remove anything the game loop cannot cope with
                const bad = o => !o || (o.position && !(Number.isFinite(o.position.x) && Number.isFinite(o.position.y))) || (o.vertices && o.vertices.some(v => !Number.isFinite(v.x) || !Number.isFinite(v.y)));
                for (const arr of [mob, body, bullet, powerUp]) {
                    for (let i = arr.length - 1; i >= 0; i--) {
                        const o = arr[i];
                        if (bad(o)) { try { if (o) Matter.Composite.remove(engine.world, o); } catch (e) { } arr.splice(i, 1); }
                        else if (arr === mob && typeof o.do !== 'function') o.do = NOOP;
                    }
                }
                const dl = simulation.drawList; if (Array.isArray(dl)) for (let i = dl.length - 1; i >= 0; i--) { const e = dl[i]; if (!e || (typeof e.x === 'number' && !Number.isFinite(e.x))) dl.splice(i, 1); }
                const ds = simulation.ephemera; if (Array.isArray(ds)) for (let i = ds.length - 1; i >= 0; i--) if (!ds[i]) ds.splice(i, 1);
            });
            function handleLoopError(error) {
                loopFails++; loopFailTotal++;
                const key = String((error && error.message) || error).slice(0, 80);
                if (!loopSeen.has(key) && loopSeen.size < 8) {
                    loopSeen.add(key);
                    console.warn('[MP] game loop error (kept running):', error);
                    try { consoleMirror.showError(error); consoleMirror.isShownByLoop = true; } catch (e) { }
                }
                try { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; } catch (e) { }   // a half-finished draw leaves the canvas shifted/dimmed = "stuff disappears"
                if (loopFails === 3 || loopFails === 40) heal();
                if (loopFails === 90 && hasPeers() && !S.isHost) {      // still broken after ~1.2 s: ask the host to rebuild us on its level
                    const hp = S.peers.get(S.hostId); if (hp) { try { sendEv({ t: 'resyncReq' }, hp.id); say('game state broke - asking the host to resync you'); } catch (e) { } }
                }
                if (loopFails === 200) { try { destroyGhosts(); } catch (e) { } heal(); }
            }
            ngonLoopStats = () => ({ fails: loopFails, total: loopFailTotal, kinds: [...loopSeen] });

            function fixedRateCycle(timestamp) {
                if (simulation.paused) {
                    lastFrameTime = null;
                    accumulator = 0;
                    return;
                }

                requestAnimationFrame(fixedRateCycle);

                const frameTime = Number.isFinite(timestamp) ? timestamp : performance.now();

                // Starting a new run resets the accumulator, then immediately performs
                // the first cycle so the game's clearMap()/level.start() startup still runs.
                if (simulation.clearNow) {
                    lastFrameTime = frameTime;
                    accumulator = FIXED_STEP_MS;
                } else if (lastFrameTime === null) {
                    lastFrameTime = frameTime;
                    accumulator = 0;
                    return;
                } else {
                    const elapsed = Math.max(0, Math.min(250, frameTime - lastFrameTime));
                    lastFrameTime = frameTime;
                    accumulator += elapsed;
                }

                // Catch up up to 3 steps per frame so brief hitches recover smoothly without spiraling.
                let steps = 0;
                while (accumulator + 0.001 >= FIXED_STEP_MS && steps < 3 && !simulation.paused) {
                    accumulator -= FIXED_STEP_MS;
                    steps++;

                    simulation.cycle++;
                    m.cycle++;
                    if (input.fire || input.field || input.pickup) m.lastFireFieldCycle = m.cycle;

                    try {
                        if (simulation.clearNow) {
                            simulation.clearNow = false;
                            simulation.clearMap();
                            level.start();
                            consoleMirror.showTitleLogs();
                        }
                        if (simulation.extraCycles) simulation.timeSkip(simulation.extraCycles);
                        simulation.loop();
                        loopFails = 0;
                    } catch (error) {
                        // One bad object must not kill the picture: swallow the error, repair the canvas, and self-heal if it keeps happening.
                        try { handleLoopError(error); } catch (e2) { }
                        break;
                    }
                }
                if (accumulator > FIXED_STEP_MS * 2) accumulator = FIXED_STEP_MS;
            }

            if (typeof window.cycle === 'function') {
                window.cycle = fixedRateCycle;
            } else {
                console.warn('[MP] Could not replace the game cycle function; using a fixed 72 Hz interval as fallback.');
                simulation.fpsInterval = FIXED_STEP_MS;
            }
            simulation.fpsInterval = FIXED_STEP_MS;
        })();

        if (gameRunning()) { S.inGame = true; S.runSeed = String(Math.initialSeed != null ? Math.initialSeed : getSeed()); guard('initial.load', afterLevelLoaded)(); }
        setInterval(guard('detect', () => {
            const run = gameRunning();
            if (!S.inGame && !S.loading && run) { S.inGame = true; if (S.runSeed == null) S.runSeed = String(Math.initialSeed != null ? Math.initialSeed : getSeed()); afterLevelLoaded(); ui.refresh(); }
            else if (S.inGame && !run && typeof simulation.onTitlePage === 'boolean') { S.inGame = false; S.loading = false; S.paused = false; if (S.solo) { S.solo = false; refreshRole(); } destroyGhosts(); resetSync(); ui.refresh(); }   // back on the title screen
        }), 500);
        try {
            simulation.clearTimeouts = function () { let id = window.setTimeout(function () { }, 0); while (id--) { if (!PROT.has(id)) window.clearTimeout(id); } };
        } catch (e) { }
        // ------------------------------------------------------------------ Canonical Upgrade, Loadout, Action & Mod Sync API
        function captureLoadout() {
            const gName = (typeof b !== 'undefined' && b.guns && b.guns[b.activeGun]) ? b.guns[b.activeGun].name : null;
            const fObj = (typeof m !== 'undefined' && m.fieldUpgrades && m.fieldUpgrades[m.fieldMode]) ? m.fieldUpgrades[m.fieldMode] : null;
            const fName = fObj ? fObj.name : null;
            const invNames = [];
            if (typeof b !== 'undefined' && Array.isArray(b.inventory) && Array.isArray(b.guns)) {
                for (const idx of b.inventory) if (b.guns[idx] && b.guns[idx].name) invNames.push(b.guns[idx].name);
            }
            const col = (typeof m !== 'undefined' && m.color) ? m.color : null;
            const skin = col ? { hue: Number(col.hue) || 0, sat: Number(col.sat) || 0, light: Number(col.light) || 100, alt: !!m.isAltSkin } : null;
            const flags = {};
            if (typeof tech !== 'undefined') {
                const keys = [
                    'isHighPower', 'isPlasmaBall', 'isPlasmaRing', 'isPlasmaFreeze', 'isCapacitor', 'isControlPlasma',
                    'isStandingWaveExpand', 'isRay', 'isPerfectBrake', 'isFloatEnergy', 'isFlyFaster', 'isCloakStun',
                    'isLargePortal', 'isSmallPortal', 'isWormHolePause', 'isRewindMode', 'isFieldRange', 'isFieldArc'
                ];
                for (const k of keys) if (tech[k]) flags[k] = 1;
                if (tech.harmonics) flags.harmonics = tech.harmonics | 0;
                if (tech.meissnerCount) flags.meissnerCount = tech.meissnerCount | 0;
                if (tech.molecularMode != null) flags.molecularMode = tech.molecularMode | 0;
            }
            if (fObj && fObj.isHighPower) flags.isHighPower = 1;
            const mods = {};
            for (const [k, v] of S.modStates) mods[k] = v;
            return { gun: gName, field: fName, guns: invNames, skin, flags, mods };
        }
        function sendLoadout(force, to) {
            if (!hasPeers()) return;
            const snap = captureLoadout();
            const raw = JSON.stringify(snap);
            if (!force && raw === S.loadoutSnap) return;
            S.loadoutSnap = raw;
            sendEv({ t: 'ld', sq: ++S.loadoutSeq, d: snap }, to);
        }
        function checkLoadout() { sendLoadout(false); }
        H.ld = (p, d) => {
            if (!S.peers.has(p.id) || !d.d || typeof d.d !== 'object') return;
            const s = d.d;
            p.loadout = {
                gun: typeof s.gun === 'string' ? s.gun : (p.loadout ? p.loadout.gun : null),
                field: typeof s.field === 'string' ? s.field : (p.loadout ? p.loadout.field : null),
                guns: Array.isArray(s.guns) ? s.guns.slice(0, 40).map(String) : [],
                skin: (s.skin && typeof s.skin === 'object') ? s.skin : null,
                flags: (s.flags && typeof s.flags === 'object') ? s.flags : {},
                mods: (s.mods && typeof s.mods === 'object') ? s.mods : {},
            };
            if (p.loadout.gun) p.gunName = p.loadout.gun;
            if (p.loadout.field) p.fieldName = p.loadout.field;
            if (p.loadout.mods) Object.assign(p.modState, p.loadout.mods);
        };
        function shareUpgrade(kind, name, item) {
            if (S.applyingShared > 0 || S.loading || S.solo || !S.inGame || !hasPeers() || !name) return;
            const cls = CORE.classifyUpgrade(kind, item || { name }, S.room.share);
            if (cls.alwaysShared || (S.room.share && cls.share)) {
                sendEv({ t: 'upg', k: kind, n: String(name), lc: LC() });
            }
        }
        H.upg = (p, d) => {
            if (!S.peers.has(p.id) || S.solo || S.loading || !S.inGame || typeof d.n !== 'string' || !d.n) return;
            const k = d.k;
            let resolved = null;
            if (k === 'g' && typeof b !== 'undefined' && Array.isArray(b.guns)) resolved = CORE.resolveByName(b.guns, d.n);
            else if (k === 'f' && typeof m !== 'undefined' && Array.isArray(m.fieldUpgrades)) resolved = CORE.resolveByName(m.fieldUpgrades, d.n);
            else if (k === 't' && typeof tech !== 'undefined' && Array.isArray(tech.tech)) resolved = CORE.resolveByName(tech.tech, d.n);
            const item = resolved ? resolved.item : { name: d.n };
            const cls = CORE.classifyUpgrade(k, item, S.room.share);
            if (!cls.alwaysShared && !S.room.share) return;
            S.applyingShared++;
            try {
                if (k === 'g' && resolved && typeof b.giveGuns === 'function') {
                    b.giveGuns(resolved.index);
                } else if (k === 'f' && resolved && typeof m.setField === 'function') {
                    m.setField(resolved.index);
                } else if (k === 't' && resolved && typeof tech.giveTech === 'function') {
                    tech.giveTech(resolved.index);
                    if (item.isLore && typeof lore !== 'undefined') {
                        S.loreSeen = (lore.techCount | 0) + 1;
                        S.loreOth.set(p.id, (S.loreOth.get(p.id) || 0) + 1);
                        setTimeout(() => { if (typeof lore !== 'undefined') S.loreSeen = Math.max(S.loreSeen, lore.techCount | 0); }, 25);
                    }
                }
            } catch (e) { console.warn('[MP] upg apply', e); }
            finally { S.applyingShared--; }
            checkLoadout();
        };
        H.act = (p, d) => {
            if (!S.peers.has(p.id) || !Array.isArray(d.l)) return;
            if (!p.acts) p.acts = [];
            for (const e of d.l.slice(0, 8)) {
                if (!e || typeof e !== 'object') continue;
                p.acts.push({ at: now(), a: Number.isFinite(e.a) ? e.a : 0, g: typeof e.g === 'string' ? e.g : p.gunName });
            }
            if (p.acts.length > 12) p.acts.splice(0, p.acts.length - 12);
        };
        H.mst = (p, d) => {
            if (!S.peers.has(p.id) || typeof d.mod !== 'string') return;
            p.modState[d.mod] = d.st;
            const h = S.modHandlers.get(d.mod);
            if (h && typeof h.onState === 'function') { try { h.onState(p, d.st); } catch (e) { } }
        };
        H.mev = (p, d) => {
            if (!S.peers.has(p.id) || typeof d.mod !== 'string') return;
            const h = S.modHandlers.get(d.mod);
            if (h && typeof h.onEvent === 'function') { try { h.onEvent(p, d.ev, d.d); } catch (e) { } }
            const ls = S.modListeners.get(d.mod + ':' + d.ev) || S.modListeners.get(d.ev);
            if (ls) for (const fn of ls) { try { fn(p, d.d, d.ev, d.mod); } catch (e) { } }
        };
        H.mprj = (p, d) => {
            if (!S.peers.has(p.id) || (d.lc | 0) !== LC() || typeof d.mod !== 'string' || !Array.isArray(d.l)) return;
            for (const e of d.l.slice(0, 24)) {
                if (!e || typeof e !== 'object' || !Number.isFinite(e.x) || !Number.isFinite(e.y)) continue;
                S.modProjs.push({
                    owner: p.id, mod: d.mod, kind: String(e.kind || ''),
                    x: e.x, y: e.y, vx: Number(e.vx) || 0, vy: Number(e.vy) || 0,
                    r: Math.max(1, Math.min(200, Number(e.r) || 6)), c: typeof e.c === 'string' ? e.c : '#0891b2',
                    a: Number(e.a) || 0, life: Math.max(50, Math.min(6000, Number(e.life) || 600)), born: now(), t: 0,
                    meta: e.meta || null
                });
            }
            if (S.modProjs.length > 200) S.modProjs.splice(0, S.modProjs.length - 200);
        };
        function tickModProjs() {
            if (!S.modProjs.length) return;
            const t = now(), dt = stepMs() / 16.6667;
            for (let i = S.modProjs.length - 1; i >= 0; i--) {
                const pr = S.modProjs[i];
                if (t - pr.born > pr.life) { S.modProjs.splice(i, 1); continue; }
                pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.t++;
            }
        }
        // Hook weapons, fields, and techs cleanly using canonical name resolution
        if (typeof b !== 'undefined' && typeof b.giveGuns === 'function') {
            wrapFn(b, 'giveGuns', 'b.giveGuns', orig => function () {
                const before = new Map();
                if (Array.isArray(b.guns)) for (let i = 0; i < b.guns.length; i++) if (b.guns[i]) before.set(b.guns[i], !!b.guns[i].have);
                const r = orig.apply(this, arguments);
                try {
                    if (Array.isArray(b.guns)) {
                        for (let i = 0; i < b.guns.length; i++) {
                            if (b.guns[i] && b.guns[i].have && !before.get(b.guns[i])) shareUpgrade('g', b.guns[i].name, b.guns[i]);
                        }
                    }
                    checkLoadout();
                } catch (e) { }
                return r;
            });
        }
        if (typeof b !== 'undefined' && typeof b.replaceGunAt === 'function') {
            wrapFn(b, 'replaceGunAt', 'b.replaceGunAt', orig => function () {
                const before = new Map();
                if (Array.isArray(b.guns)) for (let i = 0; i < b.guns.length; i++) if (b.guns[i]) before.set(b.guns[i], !!b.guns[i].have);
                const r = orig.apply(this, arguments);
                try {
                    if (Array.isArray(b.guns)) {
                        for (let i = 0; i < b.guns.length; i++) {
                            if (b.guns[i] && b.guns[i].have && !before.get(b.guns[i])) shareUpgrade('g', b.guns[i].name, b.guns[i]);
                        }
                    }
                    checkLoadout();
                } catch (e) { }
                return r;
            });
        }
        if (typeof m !== 'undefined' && typeof m.setField === 'function') {
            wrapFn(m, 'setField', 'm.setField', orig => function () {
                const r = orig.apply(this, arguments);
                try {
                    const fu = m.fieldUpgrades && m.fieldUpgrades[m.fieldMode];
                    if (fu && fu.name && (m.fieldMode | 0) > 0) shareUpgrade('f', fu.name, fu);
                    checkLoadout();
                } catch (e) { }
                return r;
            });
        }
        if (typeof tech !== 'undefined' && typeof tech.giveTech === 'function') {
            let techDepth = 0, beforeCounts = null;
            wrapFn(tech, 'giveTech', 'tech.giveTech', orig => function () {
                if (techDepth === 0 && Array.isArray(tech.tech)) {
                    beforeCounts = new Map();
                    for (let i = 0; i < tech.tech.length; i++) if (tech.tech[i]) beforeCounts.set(tech.tech[i], tech.tech[i].count | 0);
                }
                techDepth++;
                try { return orig.apply(this, arguments); }
                finally {
                    techDepth--;
                    if (techDepth === 0) {
                        try {
                            if (beforeCounts && Array.isArray(tech.tech)) {
                                for (let i = 0; i < tech.tech.length; i++) {
                                    const ti = tech.tech[i];
                                    if (ti && (ti.count | 0) > (beforeCounts.get(ti) | 0)) shareUpgrade('t', ti.name, ti);
                                }
                            }
                            checkLoadout();
                        } catch (e) { }
                        beforeCounts = null;
                    }
                }
            });
        }
        if (typeof b !== 'undefined' && typeof b.fire === 'function') {
            wrapFn(b, 'fire', 'b.fire.act', orig => function () {
                const cd0 = m.fireCDcycle;
                const r = orig.apply(this, arguments);
                try {
                    if (m.fireCDcycle > cd0 && S.inGame && !S.solo && !S.paused && !S.dead && hasPeers() && actQ.length < 16) {
                        const gn = (b.guns && b.guns[b.activeGun]) ? b.guns[b.activeGun].name : null;
                        actQ.push({ a: q(m.angle, 1000) / 1000, g: gn });
                    }
                } catch (e) { }
                return r;
            });
        }

        installVisualMirror();
        if (MPM() && typeof MPM().registerHandlers === 'function') {
            MPM().registerHandlers({
                S, H, CORE, ui, now, LC, openPeers, hasPeers, isHostPeer, sendEv, sendRoom, say, setSeed, kickPeer, eliminate, revive, exitToTitle
            });
        }
        startPeer(S.baseName);
        window.ngonMP = {
            dms, dmSend, loopStats: () => (typeof ngonLoopStats === 'function' ? ngonLoopStats() : null), VM, withoutVm, emitFx, S, H, peers: S.peers, dir, ghosts, mobMap, connect: connectTo, join: joinByName, rename: startPeer, hooks: HOOKS,
            core: CORE,
            getExitActors() {
                if (!S.inGame || S.solo || !hasPeers()) return [];
                const out = [];
                for (const p of S.peers.values()) {
                    if (!p || !p.ev || !p.ev.open || p.dead || !p.alive || p.lc !== LC() || peerPaused(p) || !p.cur) continue;
                    const yOff = Number.isFinite(p.yOff) ? p.yOff : 49;
                    out.push({ id: p.id, x: p.cur.x, y: p.cur.y + yOff, hx: p.cur.x, hy: p.cur.y, vx: p.cur.vx || 0, vy: p.cur.vy || 0 });
                }
                return out;
            },
            getExitVisualState(ex, ey, localCharge) {
                if (!S.inGame || S.solo || !hasPeers()) return null;
                let maxCharge = Number.isFinite(localCharge) ? localCharge : 0;
                let lowHealth = (typeof m !== 'undefined' && m.health < 0);
                let side = null;
                let bestDist = Infinity;
                const consider = (px, py, charging) => {
                    if (!Number.isFinite(px) || !Number.isFinite(py)) return;
                    const d = Math.hypot(px - (ex + 50), py - ey);
                    if (charging) {
                        side = px <= ex + 50 ? -1 : 1;
                        bestDist = -1;
                    } else if (bestDist >= 0 && d < bestDist) {
                        bestDist = d;
                        side = px <= ex + 50 ? -1 : 1;
                    }
                };
                if (!S.dead && typeof player !== 'undefined' && player && player.position) {
                    consider(player.position.x, player.position.y, localCharge > 0);
                }
                for (const p of S.peers.values()) {
                    if (!p || !p.ev || !p.ev.open || p.dead || !p.alive || p.lc !== LC() || peerPaused(p) || !p.cur) continue;
                    if ((p.exC || 0) > maxCharge) maxCharge = p.exC;
                    if ((p.exC || 0) > 0 && p.exLow) lowHealth = true;
                    consider(p.cur.x, p.cur.y + (Number.isFinite(p.yOff) ? p.yOff : 49), (p.exC || 0) > 0);
                }
                return { chargeProgress: maxCharge, lowHealth, side };
            },
            registerSync(modId, handler) {
                if (typeof modId !== 'string' || !modId || !handler) return false;
                S.modHandlers.set(modId, handler);
                return true;
            },
            setState(modId, stateObj) {
                if (typeof modId !== 'string' || !modId) return false;
                S.modStates.set(modId, stateObj);
                if (hasPeers()) sendEv({ t: 'mst', mod: modId, st: stateObj });
                checkLoadout();
                return true;
            },
            emit(modId, evName, payload) {
                if (!hasPeers() || typeof modId !== 'string') return false;
                sendEv({ t: 'mev', mod: modId, ev: String(evName || ''), d: payload });
                return true;
            },
            on(eventName, fn) {
                if (typeof fn !== 'function') return;
                const k = String(eventName || '');
                let set = S.modListeners.get(k);
                if (!set) { set = new Set(); S.modListeners.set(k, set); }
                set.add(fn);
            },
            off(eventName, fn) {
                const set = S.modListeners.get(String(eventName || ''));
                if (set) set.delete(fn);
            },
            syncProjectile(modId, proj) {
                if (!hasPeers() || !S.inGame || S.solo || !proj) return false;
                const arr = Array.isArray(proj) ? proj : [proj];
                sendSt({ t: 'mprj', lc: LC(), mod: String(modId || ''), l: arr });
                return true;
            },
            hasPeers,
            lobby: {
                getDirectory: () => [...dir.values()],
                invitePlayer: (id, name) => invitePlayer(id, name),
                requestJoin: (id) => requestJoin(id),
                kickPeer: (id, reason) => kickPeer(id, reason),
                openDMs: () => { if (dmView && typeof dmView.toggle === 'function') dmView.toggle(); },
                setName(rawName) {
                    const n = cleanName(rawName);
                    if (!n || n === S.baseName) return S.baseName;
                    try { localStorage.setItem('p2pUsername', n); } catch (e) {}
                    if (hasPeers()) {
                        S.name = n;
                        S.baseName = n;
                        sendEv({ t: 'name', name: n });
                        sendReg();
                        ui.setId(S.id);
                        ui.refresh();
                        return n;
                    }
                    startPeer(n);
                    ui.setId(S.id);
                    ui.refresh();
                    return n;
                },
                loadMatchFile: (file) => loadMatchFile(file),
                openBuildMenu: () => openBuildMenu(),
                setSeed: (s) => setSeed(s),
                getSeed: () => getSeed(),
                communityOn: () => communityOn(),
                setCommunity: (on) => { const res = setCommunity(on); if (hasPeers() && (S.isHost || !hasPeers())) sendRoom(); return res; },
                sendRoom: () => sendRoom(),
                sendModConfig: () => sendModConfig(),
                refresh: () => ui.refresh(),
                sendChat(text) {
                    const clean = String(text || '').trim();
                    if (!clean) return;
                    if (hasPeers()) sendEv({ t: 'chat', x: clean });
                    S.myBubble = { t: clean, at: now() };
                    chatShow(S.name || 'You', clean);
                },
                startLobbyMatch(isExperimental) {
                    if (hasPeers() && !S.isHost) {
                        ui.banner('Only the host can start the lobby match.');
                        setTimeout(() => ui.banner(null), 2500);
                        return false;
                    }
                    if (S.room.mode === 'tdm' && MPM()) MPM().assignTeams();
                    if (hasPeers()) { sendRoom(); sendModConfig(); }
                    if (isExperimental) { openBuildMenu(); return true; }
                    simulation.startGame();
                    return true;
                },
            },
            getPeers() {
                return openPeers().map(p => ({
                    id: p.id, name: p.name, alive: p.alive, dead: p.dead, paused: peerPaused(p),
                    hp: p.hp, maxHp: p.mhp, team: p.team, downed: !!p.downed,
                    downLeftMs: Math.max(0, Math.round((p.downedLeft || 0) * 1000)),
                    revProgress: p.revProg || 0,
                    cur: p.cur, gunName: p.gunName, fieldName: p.fieldName, loadout: p.loadout,
                    modState: p.modState, acts: p.acts, aim: p.aim,
                }));
            },
            anyPlayerInBox(x1, y1, x2, y2) {
                const minX = Math.min(x1, x2), maxX = Math.max(x1, x2), minY = Math.min(y1, y2), maxY = Math.max(y1, y2);
                if (typeof m !== 'undefined' && m.alive && !S.dead && m.pos && m.pos.x > minX && m.pos.x < maxX && m.pos.y > minY && m.pos.y < maxY) return true;
                for (const p of S.peers.values()) {
                    if (!p || !p.ev || !p.ev.open || p.dead || !p.alive || p.lc !== LC() || peerPaused(p) || !p.cur) continue;
                    if (p.cur.x > minX && p.cur.x < maxX && p.cur.y > minY && p.cur.y < maxY) return true;
                }
                return false;
            },
            getActivePlayerPositions() {
                const pts = S._activePts || (S._activePts = []);
                pts.length = 0;
                if (typeof m !== 'undefined' && m.alive && !S.dead && m.pos && Number.isFinite(m.pos.x)) {
                    pts.push(m.pos);
                }
                if (S.inGame && !S.solo) {
                    for (const p of S.peers.values()) {
                        if (!p || !p.ev || !p.ev.open || p.dead || !p.alive || p.lc !== LC() || peerPaused(p) || !p.cur || !Number.isFinite(p.cur.x)) continue;
                        pts.push(p.cur);
                    }
                }
                return pts;
            },
            setRoom(opts) {
                if (!opts || typeof opts !== 'object' || !(S.isHost || !hasPeers())) return false;
                if (typeof opts.share === 'boolean') S.room.share = opts.share;
                if (typeof opts.pvp === 'boolean') S.pvp = opts.pvp;
                if (typeof opts.ask === 'boolean') S.room.ask = opts.ask;
                if (typeof opts.scaleWithPlayers === 'boolean') S.room.scaleWithPlayers = opts.scaleWithPlayers;
                if (typeof opts.mode === 'string') S.room.mode = opts.mode;
                if (Number.isFinite(Number(opts.max))) S.room.max = Math.max(2, Math.min(12, Number(opts.max) | 0));
                if (opts.settings || opts.bans) {
                    applyRoomSettingsAndBans(opts.settings, opts.bans);
                    saveRoomCfgLocal();
                }
                if (hasPeers()) sendRoom();
                ui.refresh();
                return true;
            },
            isItemBanned: (kind, name) => CORE.isItemBanned(S.room && S.room.bans, kind, name),
            getModeSettings: () => S.room.settings,
            isTeammateId: (id) => !!(S.inGame && !S.solo && S.room.mode === 'tdm' && S.team && S.peers.get(id)?.team === S.team),
            openRoomConfigModal: () => openRoomConfigModal(),
            broadcastModConfig() {
                if (!(S.isHost || !hasPeers())) return false;
                if (hasPeers()) sendModConfig();
                return true;
            },
            renderExpHeader,
            cancelExpReady,
            leaveParty,
            diag() {
                const g = n => { try { return (0, eval)('typeof ' + n); } catch (e) { return 'error'; } };
                const o = {
                    hooks: HOOKS,
                    transport: S.transportMode,
                    wsOpen, bcOpen: !!bc, rtcCount: rtcMesh.size, peerJsOpen: !!(peer && peer.open),
                    globals: { simulation: g('simulation'), level: g('level'), levelData: g('levelData'), levelEditor: g('levelEditor'), saveGame: g('saveGame'), map: g('map'), body: g('body'), mob: g('mob') },
                    fns: { 'level.button': typeof level.button, 'level.nextLevel': typeof level.nextLevel, 'simulation.clearMap': typeof simulation.clearMap, 'simulation.startGame': typeof simulation.startGame },
                    state: { id: S.id, host: S.hostId, isHost: S.isHost, inGame: S.inGame, solo: S.solo, share: S.room.share, level: LC(), onLevel: String(level.onLevel), runSeed: S.runSeed, mapBodies: S.mapIds ? S.mapIds.size : 0, buttons: S.buttons.length, peers: openPeers().map(p => p.name) }
                };
                console.log('[MP] diag', JSON.stringify(o, null, 1)); return o;
            }
        };
        console.log('[MP] n-gon multiplayer ready — top-center Messages, /mp-ws + WebRTC fallback, mod sync API.');
    }

    whenReady(guard('init', init));
})();