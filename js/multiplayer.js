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

    const DEBUG = false;
    const CFG = {
        tickMs: 33,          // network send rate (~30 Hz)
        interpMs: 100,       // render delay for interpolation; adapts to the measured connection jitter (see adaptInterp)
        maxBullets: 150,
        pvpScale: 0.01,
        syncCycle: true,     // keep simulation.cycle close to the host (moving platforms etc.)
        staleMs: 1500,       // no state packet for this long => treat peer as paused
        maxMsgPerSec: 900,   // per peer; the normal rate is a few dozen packets per second
        maxPeers: 12,
        maxPktBytes: 30000,   // one state packet never exceeds this (roughly, JSON size); the least important parts are dropped first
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
    function lerpAngle(a, b2, t) { let d = b2 - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * t; }
    const stepMs = () => (typeof simulation !== 'undefined' && Number.isFinite(simulation.fpsInterval) && simulation.fpsInterval > 0) ? simulation.fpsInterval : 1000 / 72;
    function sample(buf, t) {
        const n = buf.length; if (!n) return null;
        if (t <= buf[0].t) return buf[0];
        for (let i = 0; i < n - 1; i++) {
            const A = buf[i], B = buf[i + 1];
            if (t >= A.t && t <= B.t) {
                const k = (t - A.t) / Math.max(1, B.t - A.t);
                return { x: A.x + (B.x - A.x) * k, y: A.y + (B.y - A.y) * k, vx: B.vx, vy: B.vy, a: lerpAngle(A.a, B.a, k) };
            }
        }
        const L = buf[n - 1]; const fr = Math.max(0, Math.min(8, (t - L.t) / stepMs()));
        return { x: L.x + L.vx * fr, y: L.y + L.vy * fr, vx: L.vx, vy: L.vy, a: L.a };
    }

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
        }, 200);
    }
    function loadPeer(cb) {
        if (typeof Peer !== 'undefined') return cb();
        // several CDNs: one blocked / slow host no longer means "multiplayer is dead"
        const srcs = [CFG.peerjsSrc, 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js'];
        let i = 0;
        const next = () => {
            if (typeof Peer !== 'undefined') return cb();
            if (i >= srcs.length) { console.error('[MP] failed to load PeerJS from every CDN (blocked by an extension or network?) - retrying in 5 s'); i = 0; setTimeout(next, 5000); return; }
            const s = document.createElement('script'); s.src = srcs[i++]; let done = false;
            const fail = () => { if (done) return; done = true; try { s.remove(); } catch (e) { } next(); };
            s.onload = () => { if (done) return; done = true; if (typeof Peer !== 'undefined') cb(); else next(); };
            s.onerror = fail; setTimeout(fail, 12000); document.head.appendChild(s);
        };
        next();
    }

    function init() {
        const Body = Matter.Body, Composite = Matter.Composite, Bodies = Matter.Bodies;
        const LC = () => (level.levelsCleared | 0);

        const S = {
            id: null, hostId: null, sessionHostId: null, isHost: true,
            name: localStorage.getItem('p2pUsername') || 'player',
            peers: new Map(),
            together: true, pvp: false, room: { max: 8, ask: true, gun: true },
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
        };
        const ghosts = new Map();       // peerId -> ghost mob
        const mobMap = new Map();       // netId -> mob
        const bodyMap = new Map();      // netId -> block
        const puMap = new Map();        // pid -> powerUp
        let spawnQ = [], deathQ = [], opsQ = [], dropQ = [], ownPuQ = [];
        let bodySnapshotSeen = null;
        const dmgOut = new Map();       // netId -> [dmg, pierce]
        let fxQ = [];                    // explosion visuals to mirror on the other players' screens
        const pvpOut = new Map();       // peerId -> dmg

        // ------------------------------------------------------------------ networking
        const PREFIX = 'ngonmp-', LOBBY_ID = 'ngonmp_lobby_v1';
        const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
        const sessionSuffix = (() => {
            try {
                const bytes = new Uint8Array(8);
                crypto.getRandomValues(bytes);
                return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
            } catch (e) {
                // Use a per-page-session suffix; never change it between ID collision retries.
                return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
            }
        })();
        const idFor = (name, n) => PREFIX + (slug(name) || 'player') + '-' + sessionSuffix + (n > 1 ? '-' + n : '');
        const validId = id => typeof id === 'string' && /^[\w-]{1,64}$/.test(id);
        const cleanName = s => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 20);
        let peer = null, peerGen = 0;
        S.baseName = cleanName(localStorage.getItem('p2pUsername')) || ('player' + (rnd() % 9000 + 1000));
        S.name = S.baseName;

        function openPeers() { const r = []; for (const p of S.peers.values()) if (p.ev && p.ev.open) r.push(p); return r; }
        function teardown() {
            S.tearing = true;
            try {
                for (const p of [...S.peers.values()]) {
                    try { removeGhost(p.id); } catch (e) { }
                    try { if (p.ev) p.ev.close(); } catch (e) { }
                    try { if (p.st) p.st.close(); } catch (e) { }
                }
                S.peers.clear();
                closeLobby();
                clearReconnects();
                approvedPeers.clear();
                try { if (peer) peer.destroy(); } catch (e) { }
                for (const a of altPeers.splice(0)) { try { a.destroy(); } catch (e) { } }
                lastAttempt.clear(); altTried.clear(); viaFor.clear(); S.hostDf = null;
            } finally { S.tearing = false; }
            peer = null; S.id = null; S.hostId = null; S.sessionHostId = null; S.isHost = true; S.firstRole = undefined;
        }
        // ICE: many STUN servers plus public TURN relays (UDP, TCP and TLS on 443) so players behind strict NATs / school / mobile networks can still connect.
        // Your own TURN account (e.g. free tier from metered.ca / expressturn.com) can be added once in the browser console:
        //   localStorage.p2pIce = JSON.stringify([{urls:'turn:your.host:443?transport=tcp', username:'u', credential:'p'}])
        const ICE_BASE = [
            { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302', 'stun:stun3.l.google.com:19302', 'stun:stun4.l.google.com:19302'] },
            { urls: ['stun:stun.cloudflare.com:3478', 'stun:global.stun.twilio.com:3478', 'stun:stun.nextcloud.com:443', 'stun:stun.stunprotocol.org:3478', 'stun:stun.sipgate.net:3478', 'stun:stun.ekiga.net:3478', 'stun:stun.voipbuster.com:3478'] },
            { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp', 'turns:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' },
            { urls: ['turn:freestun.net:3478', 'turns:freestun.net:5349'], username: 'free', credential: 'free' },
            { urls: ['turn:global.relay.metered.ca:80', 'turn:global.relay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' },
        ];
        function iceList() {
            const l = ICE_BASE.slice();
            try { const x = JSON.parse(localStorage.getItem('p2pIce') || 'null'); if (Array.isArray(x)) for (const e of x.slice(0, 8)) if (e && e.urls) l.push({ urls: e.urls, username: e.username, credential: e.credential }); } catch (e) { }
            return l;
        }
        // Signalling servers (peer ids are per server, so a player registers on the two fastest ones: two players always share at least one).
        // Add your own with localStorage.p2pServers = '[{"host":"my.server","port":443,"path":"/","secure":true,"key":"peerjs"}]'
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
        // time a websocket handshake to each signalling server; the fastest become the primary / secondary
        function probeServers(cb) {
            const list = serverList(), res = new Map(); let done = false, graceT = null;
            const finish = () => {
                if (done) return; done = true; clearTimeout(graceT); clearTimeout(maxT);
                const ok = list.filter(sv => res.has(sv.host + sv.path) && Number.isFinite(res.get(sv.host + sv.path))).sort((a, b) => res.get(a.host + a.path) - res.get(b.host + b.path));
                const bad = list.filter(sv => !ok.includes(sv));
                S.serverMs = Object.fromEntries(list.map(sv => [sv.n, Math.round(res.get(sv.host + sv.path) || -1)]));
                cb(ok.concat(bad));                                     // unreachable ones stay at the end: they are still retried when the others fail
            };
            const maxT = setTimeout(finish, 6500);
            for (const sv of list) {
                const key = sv.host + sv.path, t0 = now(); let ws, fin = false;
                const end = v => { if (fin) return; fin = true; try { ws && ws.close(); } catch (e) { } res.set(key, v); if (Number.isFinite(v) && !graceT) graceT = setTimeout(finish, 700); if (list.every(x => res.has(x.host + x.path))) finish(); };
                try {
                    ws = new WebSocket((sv.secure ? 'wss://' : 'ws://') + sv.host + ':' + sv.port + sv.path + 'peerjs?key=' + sv.key + '&id=probe' + (rnd() % 1e9) + '&token=' + (rnd() % 1e9));
                    ws.onmessage = () => end(now() - t0); ws.onerror = () => end(Infinity); ws.onclose = () => end(Infinity);
                } catch (e) { end(Infinity); }
                setTimeout(() => end(Infinity), 6000);
            }
        }
        const altPeers = [], lastAttempt = new Map(), altTried = new Map(), viaFor = new Map();
        const primarySrv = () => S.primarySrv || serverList()[0];
        function handleIncoming(c) {
            if (c.label === 'lobby') { try { c.close(); } catch (e) { } return; }
            if (c.label === 'mp-control') { handleControl(c); return; }
            if (c.label === 'dm') { handleDmConn(c); return; }
            if (!approvedPeers.has(c.peer)) { try { c.close(); } catch (e) { } return; }
            attach(c, false);
        }
        function openAlts(primary) {                                    // same id on the next-fastest server(s), so players on different servers can still find each other
            const order = (S.serverOrder || []).filter(sv => sv !== primary);
            const want = Math.min(order.length, order.length >= 3 ? 2 : 1);
            const gen = peerGen;
            for (let k = 0; k < want; k++) {
                const sv = order[k]; let tries = 0;
                const make = () => {
                    if (gen !== peerGen || !S.id || S.tearing) return;
                    let a; try { a = new Peer(S.id, peerOpts(0, sv)); } catch (e) { return; }
                    a._srv = sv; altPeers.push(a);
                    a.on('connection', handleIncoming);
                    a.on('error', e => {
                        const type = e && e.type;
                        if (type === 'peer-unavailable') { onUnavailable(e, a); return; }
                        const i = altPeers.indexOf(a); if (i >= 0) altPeers.splice(i, 1);
                        try { a.destroy(); } catch (er) { }
                        if (++tries <= 6) setTimeout(make, Math.min(30000, 4000 * tries));
                    });
                    a.on('disconnected', () => { if (!a.destroyed && gen === peerGen) { try { a.reconnect(); } catch (e) { } } });
                };
                make();
            }
        }
        function startPeer(name) {
            const gen = ++peerGen;
            S.baseName = cleanName(name) || S.baseName;
            S.name = S.baseName;
            teardown();
            ui.status('connecting to network...');
            let attempt = 1, waited = false, netRetry = 0;
            const tryOpen = () => {
                if (gen !== peerGen) return;
                const order = S.serverOrder || serverList();
                const srv = order[netRetry % order.length];
                const p = new Peer(idFor(S.baseName, attempt), peerOpts(0, srv));
                peer = p; p._srv = srv; S.primarySrv = srv; let opened = false, reconnecting = false, reconnectTry = 0, reconnectTimer = null;
                setTimeout(() => {                                   // no answer from the server after 10 s: try again
                    if (gen !== peerGen || opened || peer !== p) return;
                    try { p.destroy(); } catch (er) { }
                    netRetry++; ui.status('connecting to the PeerJS server (try ' + netRetry + ')...');
                    tryOpen();
                }, Math.min(10000 + 4000 * netRetry, 25000));
                const schedulePeerReconnect = () => {
                    if (gen !== peerGen || p.destroyed || S.tearing || reconnecting || reconnectTimer) return;
                    reconnecting = true;
                    const delay = Math.min(15000, 500 * Math.pow(2, Math.min(reconnectTry, 5)));
                    reconnectTry++;
                    reconnectTimer = setTimeout(() => {
                        reconnectTimer = null;
                        if (gen !== peerGen || p.destroyed || S.tearing) { reconnecting = false; return; }
                        try {
                            if (p.disconnected) p.reconnect();
                            else reconnecting = false;
                        } catch (er) {
                            reconnecting = false;
                        }
                    }, delay);
                };
                p.on('open', id => {
                    if (gen !== peerGen) { try { p.destroy(); } catch (e) { } return; }
                    const firstOpen = !opened;
                    opened = true;
                    reconnecting = false;
                    reconnectTry = 0;
                    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
                    if (firstOpen) {
                        S.id = id; S.hostId = id; S.sessionHostId = id; S.firstRole = undefined;
                        S.name = attempt > 1 ? S.baseName + ' ' + attempt : S.baseName;
                        ui.setId(id);
                        refreshRole(); connectLobby(); openAlts(srv);
                    } else if (S.id && !S.tearing) {
                        if (hubConn && !hubConn.open) { try { hubConn.close(); } catch (e) { } hubConn = null; }
                        scheduleLobby(250);
                    }
                    ui.status('online as ' + S.name + (attempt > 1 ? ' (name was taken)' : '') + (srv && S.serverMs && S.serverMs[srv.n] > 0 ? ' · ' + srv.n + ' ' + S.serverMs[srv.n] + ' ms' : ''));
                });
                p.on('connection', handleIncoming);
                p.on('error', e => {
                    if (gen !== peerGen) return;
                    const type = e && e.type;
                    if (type === 'unavailable-id' && !opened) {
                        try { p.destroy(); } catch (er) { }
                        if (!waited) { waited = true; setTimeout(tryOpen, 2500); }
                        else if (++attempt <= 20) tryOpen();
                        else ui.status('could not get a free name, pick another');
                        return;
                    }
                    if (type === 'peer-unavailable') { onUnavailable(e, p); return; }
                    if (['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected'].includes(type)) {   // the free signalling server is slow or busy: retry quietly instead of showing a raw error
                        if (!opened) {
                            try { p.destroy(); } catch (er) { }
                            netRetry++;
                            ui.status('connecting to the PeerJS server (try ' + netRetry + ')...');
                            setTimeout(tryOpen, Math.min(1000 * netRetry, 5000));
                            return;
                        }
                        reconnecting = false;
                        ui.status('reconnecting to server...');
                        schedulePeerReconnect();
                        return;
                    }
                    ui.status('connection problem (' + (type || e) + ')');
                });
                p.on('disconnected', () => {
                    if (gen !== peerGen || p.destroyed || S.tearing) return;
                    // The data channels may survive, but the signaling socket is needed for new joins.
                    try { if (hubConn) hubConn.close(); } catch (e) { }
                    if (hubConn) hubConn = null;
                    schedulePeerReconnect();
                });
            };
            ui.status('finding the fastest server...');
            probeServers(order => { if (gen !== peerGen) return; S.serverOrder = order; tryOpen(); });
        }
        window.addEventListener('beforeunload', () => { S.tearing = true; try { closeLobby(); clearReconnects(); if (peer) peer.destroy(); for (const a of altPeers) a.destroy(); } catch (e) { } });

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
        const controlPending = new Map();
        const approvedPeers = new Set();
        const reconnectAttempts = new Map(), reconnectTimers = new Map();
        function clearReconnects() {
            for (const timer of reconnectTimers.values()) clearTimeout(timer);
            reconnectTimers.clear(); reconnectAttempts.clear();
        }
        function scheduleReconnect(id) {
            if (!approvedPeers.has(id) || !S.id || S.tearing || !peer || reconnectTimers.has(id)) return;
            const attempt = reconnectAttempts.get(id) || 0;
            if (attempt >= 12) {
                ui.notify('Connection lost', 'Could not reconnect to ' + (S.peers.get(id)?.name || id) + '. You can select them from the online list to try again.');
                return;
            }
            const delay = Math.min(10000, 1000 * Math.pow(2, attempt));
            const timer = setTimeout(() => {
                reconnectTimers.delete(id);
                if (!approvedPeers.has(id) || S.tearing || !peer || (S.peers.get(id) && S.peers.get(id).ev)) return;
                reconnectAttempts.set(id, attempt + 1);
                connectTo(id);
            }, delay);
            reconnectTimers.set(id, timer);
        }
        function sendControl(target, payload, via) {
            if (!peer || !S.id || !validId(target) || target === S.id) return;
            lastAttempt.set(target, v => sendControl(target, payload, v));
            let c;
            try { c = (via || viaFor.get(target) || peer).connect(target, { label: 'mp-control', reliable: true }); }
            catch (e) { ui.status('could not contact that player'); return; }
            let timer = setTimeout(() => { try { c.close(); } catch (e) { } if (!c._mpOpened) ui.notify('Player unreachable', 'No connection after 25 s. A bad network or a strict router can cause this; try again.'); }, 25000);
            c.on('open', () => { c._mpOpened = true; S._triedVia && S._triedVia.delete(target); if (c.provider) viaFor.set(target, c.provider); clearTimeout(timer); timer = setTimeout(() => { try { c.close(); } catch (e) { } }, 120000);   // the other player needs time to click Accept
                try { c.send({ ...payload, from: S.id, name: S.name }); } catch (e) { } });
            c.on('data', d => {
                if (!d || d.t !== 'control-result') return;
                clearTimeout(timer); try { c.close(); } catch (e) {}
                if (d.ok && payload.t === 'join-request') {
                    approvedPeers.add(target);
                    S.sessionHostId = target; S.hostId = target; S.isHost = false; S.firstRole = undefined;
                    ui.status('request accepted — connecting...'); connectTo(target);
                } else if (d.ok && payload.t === 'invite') {
                    approvedPeers.add(target);
                    ui.notify('Invitation sent', 'Waiting for ' + (payload.targetName || 'the player') + ' to respond.');
                } else if (!d.ok) ui.notify('Request declined', d.reason || 'The player declined the request.');
            });
            c.on('error', () => { clearTimeout(timer); ui.notify('Player unavailable', 'Could not reach that player.'); });
            c.on('close', () => clearTimeout(timer));
        }
        function requestJoin(target) {
            if (!target || target === S.id) return;
            ui.status('sending join request...');
            sendControl(target, { t: 'join-request' });
        }
        function invitePlayer(target, targetName) {
            if (!target || target === S.id) return;
            sendControl(target, { t: 'invite', targetName: targetName || 'player' });
            ui.status('sending invitation...');
        }
        function handleControl(c) {
            c.on('data', d => {
                if (!d || typeof d !== 'object') return;
                const from = String(d.from || c.peer || '');
                const who = cleanName(d.name) || 'A player';
                if (d.t === 'join-request' || d.t === 'invite') {
                    const isInvite = d.t === 'invite';
                    if (!isInvite && openPeers().length + 1 >= S.room.max) { try { c.send({ t: 'control-result', ok: false, reason: 'The room is full.' }); } catch (e) { } return; }
                    if (!isInvite && !S.room.ask && (S.isHost || !hasPeers())) { approvedPeers.add(from); try { c.send({ t: 'control-result', ok: true }); } catch (e) { } return; }
                    ui.notify(isInvite ? 'Multiplayer invitation' : 'Join request',
                        who + (isInvite ? ' invited you to play.' : ' wants to join your session.'),
                        () => {
                            approvedPeers.add(from);
                            try { c.send({ t: 'control-result', ok: true }); } catch (e) {}
                            if (isInvite) {
                                S.sessionHostId = from; S.hostId = from; S.isHost = false; S.firstRole = undefined;
                                ui.status('joining ' + who + '...'); connectTo(from);
                            }
                        },
                        () => { try { c.send({ t: 'control-result', ok: false, reason: 'The request was declined.' }); } catch (e) {} }
                    );
                }
            });
            c.on('error', () => {});
        }
        function onUnavailable(e, from) {
            const message = String((e && e.message) || '');
            const mt = /peer\s+(\S+)/i.exec(message); const id = mt && mt[1];
            if (id === LOBBY_ID || message.includes(LOBBY_ID)) { lobbyMissing(); return; }
            if (!id) { ui.status('player not found'); return; }
            { // the player may be registered on the other signalling server(s) only: retry the same request there before giving up
                if (!S._triedVia) S._triedVia = new Map();
                let t = S._triedVia.get(id); if (!t) S._triedVia.set(id, t = new Set());
                if (from) t.add(from);
                const nxt = [peer, ...altPeers].find(a => a && !a.destroyed && a.open && !t.has(a)), fn = lastAttempt.get(id);
                if (fn && nxt) { t.add(nxt); const sp0 = S.peers.get(id); if (sp0 && !(sp0.ev && sp0.ev.open)) S.peers.delete(id); viaFor.delete(id); fn(nxt); return; }
                S._triedVia.delete(id);
            }
            const sp = S.peers.get(id); if (sp && !(sp.ev && sp.ev.open)) S.peers.delete(id);
            if (pendingJoin.has(id)) { const alt = pendingJoin.get(id); pendingJoin.delete(id); connectTo(alt); return; }
            if (approvedPeers.has(id)) { scheduleReconnect(id); return; }
            ui.status('could not find "' + id.replace(PREFIX, '') + '" (are they online?)');
        }

        // ------------------------------------------------------------------ online directory (lobby)
        const dir = new Map();          // id -> {id,name,g,lc,n}
        let hub = null, hubConn = null, hubTimer = null, hubStarting = false, lastReg = '', lastRegAt = 0, lastDirAt = 0, lastLobbyTry = 0;
        const myInfo = () => ({ id: S.id, name: S.name, g: S.inGame ? 1 : 0, lc: LC(), n: openPeers().length });
        function setDir(list) {
            lastDirAt = now();
            dir.clear();
            for (const e of list || []) {
                if (!Array.isArray(e) || !validId(e[0])) continue;
                dir.set(e[0], { id: e[0], name: cleanName(e[1]) || 'player', g: e[2] ? 1 : 0, lc: e[3] | 0, n: e[4] | 0 });
            }
            ui.refreshDir(); if (dmView) { try { dmView.dir(); } catch (e) { } }
        }
        function connectLobby() {
            if (!peer || !S.id || hub) return;
            if (hubConn && hubConn.open) return;
            const gen = peerGen; lastLobbyTry = now();
            let c;
            try { c = peer.connect(LOBBY_ID, { label: 'lobby', reliable: true }); } catch (e) { scheduleLobby(); return; }
            hubConn = c;
            c.on('open', () => { lastReg = ''; sendReg(); });
            c.on('data', d => { if (d && d.t === 'dir' && Array.isArray(d.l)) setDir(d.l); });
            c.on('close', () => { if (hubConn === c) { hubConn = null; if (gen === peerGen && !S.tearing) scheduleLobby(); } });
            c.on('error', e => {
                if (hubConn === c) hubConn = null;
                if (gen === peerGen && !S.tearing && e && e.type === 'peer-unavailable') lobbyMissing();
                else if (gen === peerGen && !S.tearing) scheduleLobby(1200);
            });
        }
        function scheduleLobby(ms) {
            clearTimeout(hubTimer);
            hubTimer = setTimeout(() => { if (S.id && !hub && !(hubConn && hubConn.open)) connectLobby(); }, ms != null ? ms : 1200 + rnd() % 1800);
        }
        function sendReg() {
            const info = myInfo(), key = [info.name, info.g, info.lc, info.n].join('|'), t = now();
            if (hub) { hub.set(info); return; }
            if (!hubConn || !hubConn.open) return;
            if (key === lastReg && t - lastRegAt < 5000) return;
            lastReg = key; lastRegAt = t;
            try { hubConn.send({ t: 'reg', name: info.name, g: info.g, lc: info.lc, n: info.n }); } catch (e) { }
        }
        function lobbyMissing() {
            hubConn = null;
            if (hub || hubStarting || !S.id || !peer) return;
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
                    setDir(l);
                },
                stop() { clearInterval(timer); try { hp.destroy(); } catch (e) { } if (hub === api) hub = null; }
            };
            hp.on('open', () => {
                if (gen !== peerGen) { try { hp.destroy(); } catch (e) { } return; }
                up = true; hubStarting = false; hub = api; clearTimeout(hubTimer);
                api.set(myInfo()); api.push();
                timer = setInterval(() => {
                    const t = now();
                    for (const [id, u] of users) if (id !== S.id && t - u.t > 20000) { users.delete(id); dirty = true; }
                    api.set(myInfo());
                    if (dirty || ++beat % 3 === 0) { dirty = false; api.push(); }        // a regular heartbeat even when nothing changed, so clients can tell a dead link from a quiet one
                }, 2000);
            });
            hp.on('connection', c => {
                conns.set(c.peer, c);
                c.on('data', d => {
                    if (!d || d.t !== 'reg') return;
                    api.set({ id: c.peer, name: cleanName(d.name) || 'player', g: d.g ? 1 : 0, lc: d.lc | 0, n: d.n | 0 });
                    if (dirty) { dirty = false; api.push(); }
                });
                c.on('close', () => { conns.delete(c.peer); if (users.delete(c.peer)) { dirty = false; api.push(); } });
                c.on('error', () => { });
                c.on('open', () => { try { c.send({ t: 'dir', l: [...users.values()].map(u => [u.id, u.name, u.g, u.lc, u.n]) }); } catch (e) { } });
            });
            hp.on('error', e => {
                if (!up) { hubStarting = false; try { hp.destroy(); } catch (er) { } if (gen === peerGen) scheduleLobby(300 + rnd() % 700); }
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
            // watchdog: "they see me but I don't see them" happens when the link to the directory is half dead. Rebuild it.
            if (!hub) {
                if (hubConn && hubConn.open) { if (now() - lastDirAt > 13000) { try { hubConn.close(); } catch (e) { } hubConn = null; scheduleLobby(150); } }
                else if (now() - lastLobbyTry > 5000) connectLobby();
            }
        }), 1000);

        function newPeer(id) {
            const p = { id, name: 'player', ev: null, st: null, buf: [], lc: -1, pvp: false, alive: false, bl: null, blAt: 0, hello: false, cur: null, hue: 0, paused: false, pausedAt: 0, seenAt: now(), fy: undefined, fv: 0 };
            let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360; p.hue = h;
            S.peers.set(id, p); return p;
        }
        // a peer counts as paused when it says so, or when it stopped sending state (hidden tab, frozen page)
        const peerPaused = p => !!(p.paused || now() - p.seenAt > CFG.staleMs);
        // ...but the host role only moves away after the pause has lasted a while (avoids flapping during level loads)
        const peerHostPaused = p => (p.paused && now() - p.pausedAt > CFG.hostPauseMs) || now() - p.seenAt > CFG.staleMs;
        const meHostPaused = () => S.paused && now() - S.pausedAt > CFG.hostPauseMs;
        function connectTo(id, via) {
            id = String(id || '').trim();
            if (!validId(id) || !peer || !S.id || id === S.id || id === LOBBY_ID || S.tearing) return;
            const p = S.peers.get(id);
            if (p && p.ev) return; // one control channel attempt per peer at a time
            lastAttempt.set(id, v => connectTo(id, v));
            try {
                const pr = via || viaFor.get(id) || peer;
                attach(pr.connect(id, { label: 'ev', reliable: true }), true);
                attach(pr.connect(id, { label: 'st', reliable: false }), true);
            } catch (e) {
                ui.status('connect failed');
                if (approvedPeers.has(id)) scheduleReconnect(id);
            }
        }
        function attach(c, outgoing) {
            const pid = c.peer; const slot = c.label === 'st' ? 'st' : 'ev';
            const initiator = outgoing ? S.id : pid; c._init = initiator;
            if (!S.peers.has(pid) && S.peers.size + 1 >= Math.min(CFG.maxPeers, S.room.max)) { try { c.close(); } catch (e) { } return; }
            const p = S.peers.get(pid) || newPeer(pid);
            if (c.provider) viaFor.set(pid, c.provider);
            const cur = p[slot];
            const curDead = cur && cur._was && !cur.open;                          // opened once, closed since: not a real duplicate
            if (cur && cur !== c && !curDead) { // duplicate (open OR still connecting): keep the one initiated by the smaller id, so both sides agree
                if (cur._init <= initiator) { try { c.close(); } catch (e) { } return; }
                try { cur.close(); } catch (e) { }
            }
            p[slot] = c;
            if (outgoing && !c.open) setTimeout(() => {                  // a data channel that never opens (blocked ICE, bad wifi): drop it and try again with backoff
                if (c.open || S.tearing || p[slot] !== c) return;
                try { c.close(); } catch (e) { }
                if (p[slot] === c) p[slot] = null;
                if (slot === 'ev') { dropPeer(p); if (approvedPeers.has(pid)) scheduleReconnect(pid); }
            }, 20000);
            c.on('open', () => { c._was = true; });
            c.on('data', d => { if (S.peers.get(pid) !== p || !c.open) return; onDataSafe(p, d); });   // any live connection of a peer counts (the packet sequence numbers drop duplicates), so a duplicate-resolution mismatch can no longer make one side deaf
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
                }
                ui.refresh();
            };
            if (c.open) opened(); else c.on('open', opened);
        }
        function dropPeer(p) {
            removeGhost(p.id);
            try { if (p.st) p.st.close(); } catch (e) { }
            S.peers.delete(p.id);
            // If a guest owned a shared object when they disconnected, transfer it
            // to the current host so it continues to be simulated and replicated.
            if (S.isHost && !S.solo) {
                for (const bd of bodyMap.values()) if (bd && bd._owner === p.id) {
                    bd._owner = S.id;
                    if (bd._nid) opsQ.push(['c', bd._nid]);
                }
            }
            say(p.name + ' left');
            refreshRole(); ui.refresh();
            if (approvedPeers.has(p.id)) scheduleReconnect(p.id);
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
            sendEv({ t: 'hello', name: S.name, hostId: (S.sessionHostId || S.hostId || S.id), seed: S.inGame ? (S.runSeed != null ? S.runSeed : getSeed()) : getSeed(), inGame: S.inGame && !S.solo, lc: LC(), pvp: S.pvp, dead: S.dead, ep: S.epoch, peers: [...S.peers.keys()], ...(S.inGame && !S.solo ? lvInfo() : {}) }, p.id);
            refreshRole();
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
            }
            S.firstRole = true;
            ui.refresh();
        }

        // ------------------------------------------------------------------ message handlers
        const H = {};
        // Every packet is untrusted: wrong shapes, oversized arrays/strings and floods are dropped before any handler sees them.
        const MAXARR = 3000, MAXSTR = 20000;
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
        H.hello = (p, d) => {
            if (S.isHost) { setTimeout(() => sendRoom(p.id), 400); setTimeout(() => sendMesh(), 600); setTimeout(() => sendDifficulty(p.id), 1500); }
            if (S.loreOwn) setTimeout(() => sendEv({ t: 'lore', n: S.loreOwn }, p.id), 600);
            p.name = String(d.name || 'player').slice(0, 20); p.hello = true; p.pvp = d.pvp === true; p.seenAt = now(); p.dead = d.dead === true;
            if (typeof d.ep === 'string' && d.ep !== p.ep) { p.ep = d.ep; p.lastSeq = -1; p.offMin = null; p.buf = []; }
            if (!S.inGame && d.hostId && (p.id === S.sessionHostId || !S.sessionHostId)) { S.sessionHostId = String(d.hostId); S.hostId = S.sessionHostId; }
            // Peer connections are now permission-based; never auto-connect from a peer roster.
            if (d.inGame && !S.inGame && !S.loading && !S.starting) {          // they are already in a run: join it (whoever has the smaller id), then catch up
                if (d.seed == null) return;
                S.runSeed = String(d.seed);
                S.catchTarget = Math.max(0, d.lc | 0);
                installLocalLevels(d.ld); beginRun(S.runSeed, d.lv, d.fl, d.df, false, d.tr === 1);
            } else if (!S.inGame && !d.inGame && p.id === (S.sessionHostId || S.hostId) && d.seed != null) {
                setSeed(String(d.seed));                                        // the joined session host supplies the lobby seed
            } else if (d.inGame && S.inGame && S.together && (d.lc | 0) !== LC()) {
                if ((d.lc | 0) > LC()) syncToLevel(d.lc | 0);
            }
            refreshRole();
            if (S.isHost && S.inGame && !S.solo && d.inGame) {
                if ((d.lc | 0) !== LC()) {
                    sendEv({ t: 'resync', seed: S.runSeed, lc: LC(), ...lvInfo() }, p.id);
                } else {
                    scanWorld();
                    sendMobRoster(p.id);
                    sendMapSnapshot(p.id);
                    sendBodySnapshot(p.id);
                    sendButtonSnapshot(p.id);
                }
            } else if (!S.isHost && S.inGame && d.inGame && (d.lc | 0) === LC()) {
                // A reconnected guest may still be on the right level but have missed
                // mob/object mutations while offline; request a fresh authoritative snapshot.
                sendEv({ t: 'mreq', lc: LC() }, S.hostId || p.id);
            }
            say(p.name + ' joined');
            ui.refresh();
        };
        H.peers = () => {}; // legacy roster packets cannot bypass join approval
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
            sendEv({ t: 'resync', seed: S.runSeed, lc: LC(), ...lvInfo() }, p.id);
        };
        H.fx = (p, d) => {
            if (!S.peers.has(p.id) || S.solo || S.paused || S.loading || (d.lc | 0) !== LC() || !Array.isArray(d.l)) return;
            if (Number.isInteger(d.q)) { if (d.q <= (p.fxQ | 0)) return; p.fxQ = d.q; }
            for (const e of d.l.slice(0, 12)) {
                if (!Array.isArray(e)) continue;
                const x = Number(e[0]), y = Number(e[1]), r = Number(e[2]), col = e[3];
                if (![x, y, r].every(Number.isFinite) || r <= 0 || r > 3000 || Math.abs(x) > 1e7 || Math.abs(y) > 1e7) continue;
                if (typeof col !== 'string' || col.length > 48 || !/^rgba?\([0-9., %]+\)$|^#[0-9a-fA-F]{3,8}$/.test(col)) continue;
                try { simulation.drawList.push({ x, y, radius: r, color: col, time: simulation.drawTime, _mp: true }); } catch (er) { }   // visual only: damage is decided by the owner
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
            else if (c === 0 && S.loreSeen > 0) { S.loreOwn = 0; S.loreOth.clear(); sendEv({ t: 'lore', n: 0 }); }   // a new run reset it
            S.loreSeen = c;
        }));
        H.pvp = (p, d) => {
            if (!S.peers.has(p.id) || !S.pvp || S.paused || !m.alive || (d.lc | 0) !== LC() || typeof m.takeDamage !== 'function' || !Number.isFinite(d.d)) return;
            if (Number.isInteger(d.q)) { if (d.q <= (p.pvpQ | 0)) return; p.pvpQ = d.q; }      // a repeated / reordered damage packet must never hurt twice
            if (S.dead || !p.alive || p.dead) return;                                              // eliminated players deal no damage
            m.takeDamage(Math.max(0, Math.min(d.d, 2)));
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
        H.dm = (p, d) => {
            if (!S.isHost || S.solo || !S.peers.has(p.id) || (d.lc | 0) !== LC() || !Array.isArray(d.l)) return;
            if (Number.isInteger(d.q)) { if (d.q <= (p.dmQ | 0)) return; p.dmQ = d.q; }
            if (p.dead) return;
            for (const e of d.l.slice(0, 120)) {
                if (!Array.isArray(e) || typeof e[0] !== 'string' || !Number.isFinite(e[1])) continue;
                const amount = Math.max(0, Math.min(100, e[1]));
                const mo = mobMap.get(e[0]);
                if (mo && mo.alive && !mo._puppet && amount > 0) { try { mo.damage(amount, !!e[2]); } catch (er) { } }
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
                    Composite.remove(engine.world, bd); const i = body.indexOf(bd); if (i !== -1) body.splice(i, 1);
                    if (S.isHost) relay.push(['r', op[1]]);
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
        // ---- experimental mode: everybody builds in their own menu; the shared run only starts once everyone is done ----
        // The title screen's experiment button does more than build.reset(): it hides the title buttons, shows the grid and turns page scrolling on.
        // A guest that skipped all that could not scroll the selection screen. Use the real thing.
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
        H.exp = (p, d) => {
            if (!S.peers.has(p.id) || typeof d.st !== 'string') return;
            if (d.st === 'sel' || d.st === 'ready') p.exp = d.st; else if (d.st === 'go') p.exp = null;
            expTryRelease();
        };
        function expTryRelease() {
            if (!S.expWait) return;
            const blockers = openPeers().filter(p => p.exp === 'sel');   // still choosing (a player in the build menu sends no game state)
            if (blockers.length && now() - S.expWaitAt < 120000) { ui.banner('Ready - waiting for ' + blockers.map(p => p.name).join(', ') + ' to finish their build...'); return; }
            const go = S.expWait; S.expWait = null; S.expSel = false; S.expReady = false;
            try { ui.banner(null); } catch (e) { }
            sendEv({ t: 'exp', st: 'go' });
            try { go(); } catch (e) { console.warn('[MP] experimental start failed', e); }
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
        function sendRoom(to) { sendEv({ t: 'room', pvp: S.pvp ? 1 : 0, tg: S.together ? 1 : 0, max: S.room.max, ask: S.room.ask ? 1 : 0, gun: S.room.gun ? 1 : 0, comm: communityOn() ? 1 : 0 }, to); }
        H.room = (p, d) => {
            if (!S.peers.has(p.id) || S.isHost || !isHostPeer(p)) return;                    // only the host decides the room settings
            S.pvp = d.pvp === 1; S.together = true; S.room.ask = d.ask !== 0; S.room.max = Math.max(2, Math.min(12, d.max | 0 || 8)); S.room.gun = true; S.room.comm = d.comm === 1;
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
            if (typeof d.ep === 'string' && d.ep !== p.ep) { p.ep = d.ep; p.lastSeq = -1; p.offMin = null; p.buf = []; }
            if (Number.isInteger(d.sq)) { if (d.sq <= p.lastSeq) return; p.lastSeq = d.sq; }
            const recv = now();
            // ---- level: when a peer changes level, everything we hold from its previous level is void
            if (p.lc !== d.lc) { p.buf = []; p.bl = null; p.blAt = 0; p.cur = null; p.lastRecvT = 0; p.vm = null; }
            p.lc = d.lc; p.seenAt = recv;
            // ---- clock offset: place each sample at the SENDER's time so bursts (tab was throttled, network jitter) don't play back fast
            let st = recv;
            if (Number.isFinite(d.ts)) {
                const diff = recv - d.ts;
                p.offMin = (p.offMin == null) ? diff : Math.min(p.offMin + 0.5, diff);      // follows the fastest path, slowly lets go of old minima
                const dev = Math.max(0, diff - p.offMin);                                   // how much later than the fastest packet this one came
                p.jmax = Math.max(dev, (p.jmax || 0) * 0.992); p.jit = (p.jit || 0) * 0.9 + dev * 0.1; p.pktAt = recv;
                st = d.ts + p.offMin;
                st = Math.min(st, recv);
                if (p.lastRecvT && st <= p.lastRecvT) st = p.lastRecvT + 0.1;
                p.lastRecvT = st;
            }
            const a = d.p;
            if (Array.isArray(a) && a.length >= 16 && a.slice(0, 16).every(Number.isFinite)) {
                const wasPaused = p.paused;
                if (a.length > 16) p.dead = !!a[16];     // the state packet is the truth: a lost dead/revived event used to hide a player for good
                p.alive = !!a[5]; p.pvp = !!a[12]; p.mhp = Math.max(0.0001, Math.min(1e6, a[11] / 1000)); p.hp = Math.max(0, Math.min(p.mhp, a[10] / 1000)); p.og = !!a[13]; p.fm = a[7]; p.yOff = a[14]; p.paused = !!a[15]; p.dead = a[16] === 1; p.fa = a[17] === 1; p.imm = a[18] === 1; p.fr = Number.isFinite(a[19]) ? Math.max(0, Math.min(400, a[19])) : 0;
                if (p.paused && !wasPaused) p.pausedAt = now();
                p.buf.push({ t: st, x: a[0], y: a[1], vx: a[2] / 100, vy: a[3] / 100, a: a[4] / 1000 });
                if (p.buf.length > 24) p.buf.shift();
            }
            // Bullet snapshots are visual-only. Reject malformed/oversized arrays before drawing.
            p.blT = st; p.bl = (d.lc === LC() && Array.isArray(d.bl)) ? d.bl.slice(0, CFG.maxBullets * 8).map(v => Number.isFinite(v) ? v : 0) : null;
            if (p.bl && p.bl.length % 8) p.bl.length -= p.bl.length % 8;
            p.blAt = now();
            p.vm = (d.lc === LC() && !S.loading) ? vmParse(d.vm, st) : null;
            p.bp = (d.lc === LC() && Array.isArray(d.bp) && d.bp.length < 2500) ? d.bp.map(v => Number.isFinite(v) ? v : 0) : null;
            // short history of what this player's attacks looked like, so they are drawn at the same moment as the (delayed) ghost: a new bullet
            // then appears at the muzzle instead of being extrapolated backwards behind the shooter
            { const h = p.hist || (p.hist = []); h.push({ t: st, bl: p.bl, bp: p.bp, vm: p.vm }); while (h.length > 30 || (h.length > 2 && h[0].t < st - 1600)) h.shift(); }
            const fromHost = isHostPeer(p);
            if (d.cy != null && fromHost && !S.isHost && !p.paused) S.hostCy = { cy: Number(d.cy), t: now(), lc: p.lc, fi: d.fi };
            if (p.lc !== LC() || S.loading) return;
            if (Array.isArray(d.bk)) applyBlocks(p, d.bk.slice(0, 120));
            if (Array.isArray(d.mo) && !S.isHost && fromHost) applyMobs(d.mo.slice(0, 300));
            if (Array.isArray(d.mm) && !S.isHost && fromHost) applyMapMovers(d.mm.slice(0, 150));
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
                if (S.dead && !S.forceDeath) return undefined;                    // already eliminated; stray damage must not end the run
                if (!S.forceDeath && !S.dead && S.inGame && !S.solo && hasPeers() && !simulation.isTraining && (S.loading || simulation.clearNow || (S.lvGraceUntil && now() < S.lvGraceUntil))) {
                    // a hit that lands while the level is being swapped (or in the first moments of the new one) is a leftover from the OLD level: it must never end the run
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
            wrapFn(m, 'takeDamage', 'm.takeDamage', orig => function () { if (S.dead) return undefined; if (S.inGame && !S.solo && !S.dead && hasPeers() && (S.loading || simulation.clearNow)) return undefined; return orig.apply(this, arguments); });
            // an eliminated player cannot advance the level by standing in the exit
            // Level changes are decided by the HOST. A guest that reaches an exit only asks; the host changes level and everybody (the asking
            // guest included) follows its 'lvl' message, so two players can never end up on different levels because of racing exits.
            wrapFn(level, 'nextLevel', 'level.nextLevel', orig => function () {
                if (S.dead && !S.applying && !S.remotePending && !S.forceDeath && !S.hostAction) return undefined;
                // v11: the level only changes when EVERY living player stands in the exit. Reaching it (the charge completing) just marks me as "at the exit".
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
            try { input.fire = false; input.field = false; } catch (e) { }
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
            try { input.fire = false; input.field = false; } catch (e) { }
            try { if (S.specMask == null) S.specMask = player.collisionFilter.mask; player.collisionFilter.mask = 0; } catch (e) { }   // a spectator does not collide with anything
            m.immuneCycle = m.cycle + 1e9;
            if (m.health > 0.01) m.health = 0.001;
            const live = livingOthers().filter(p => p.cur && Number.isFinite(p.cur.x)).sort((a, b) => a.id < b.id ? -1 : 1)[0];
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
                const realRandom = Math.random, seeded = Math.seededRandom;
                if (typeof seeded === 'function') Math.random = function () { return seeded(); };
                try { orig.apply(this, arguments); }
                finally { Math.random = realRandom; }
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
            S.applying = true;
            try {
                if (exp && typeof build !== 'undefined' && typeof build.reset === 'function') { openBuildMenu(); }   // experimental mode: opens this player's own build menu (it starts the shared run itself)
                else if (tr) simulation.startGame(false, true);
                else simulation.startGame();
            }
            catch (e) { console.warn('[MP] could not start game', e); }
            finally { S.applying = false; }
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

        const onStartPre = guard('startGame.pre', () => {
            S.starting = true; destroyGhosts(); resetSync(); resetDead();
            if (!S.applying) S.catchTarget = 0;
            S.catchRunning = false;
            S.loading = true; S.loadingSince = now(); S.inGame = false;
        });
        wrapFn(simulation, 'startGame', 'simulation.startGame', orig => function () {
            // Training (startGame(false, true)) and build runs (startGame(true)) are private solo runs: nothing is synced.
            const isBuildRun = arguments[0] === true && !arguments[1];
            const isTrain = arguments[1] === true;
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
            // A guest asks the lobby leader to start; it never starts a divergent local run.
            if (!S.applying && hasPeers() && !S.isHost && !loadingSave) {
                try { ui.banner('Only the host can start the run.'); setTimeout(() => ui.banner(null), 2500); } catch (e) { }
                return;
            }
            let announce = false;
            if (!S.applying) {
                if (loadingSave) S.runSeed = String(Math.initialSeed != null ? Math.initialSeed : getSeed());
                else {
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
            if (S.applying && S.forceDf && !simulation.isTraining && typeof localSettings === 'object' && localSettings) {
                const saved = localSettings.difficultyOptions;
                localSettings.difficultyOptions = { ...S.forceDf };                      // startGame reads the player's OWN saved difficulty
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
                if (announce && hasPeers()) sendEv({ t: 'start', seed: S.runSeed, exp: isBuildRun ? 1 : 0, tr: isTrain ? 1 : 0, ...lvInfo() });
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
            else if (S.inGame && S.together && !S.solo && hasPeers()) {              // we changed level: tell everybody
                sendEv({ t: 'lvl', lc: LC(), lv: Array.isArray(level.levels) ? level.levels.slice(0, 64) : null, ol: level.onLevel });
            }
        });
        wrapFn(simulation, 'clearMap', 'simulation.clearMap', orig => function () { onClearPre(); return orig.apply(this, arguments); });
        const onLevelStart = guard('level.start.post', () => { wrapSubway(); S.levelStartCycle = simulation.cycle; S.lvGraceUntil = now() + 1500; try { if (!S.dead && S.inGame && !S.solo && hasPeers() && m.immuneCycle < m.cycle + 90) m.immuneCycle = m.cycle + 90; } catch (e) { } S.inGame = true; S.starting = false; afterLevelLoaded(); });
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
                            publishButtonState(this);
                            return result;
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
                if (!bd || !bd.position) continue;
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
        function scanMapMovers() {
            if (!S.isHost || !S.mapIds || S.solo || isSubway()) return null;
            const out = [], periodic = S.tickN % 40 === 0;
            if (S.tickN % 10 === 0) {                                                   // destroyed map bodies
                const present = new Set(map), gone = [];
                for (const [id, bd] of S.mapIds) if (!present.has(bd)) gone.push(id);
                if (gone.length) { for (const id of gone) S.mapIds.delete(id); sendEv({ t: 'mg', lc: LC(), l: gone }); }
            }
            for (const [id, bd] of S.mapIds) {
                if (!bd.position) continue;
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
                const bd = S.mapIds.get(e[0]); if (!bd) continue;
                Body.setPosition(bd, { x: e[1] / 10, y: e[2] / 10 });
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
                S.matchLoaded = false; S.dead = false;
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
                ov.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;font:15px/1.4 Arial,Helvetica,sans-serif';
                const box = document.createElement('div');
                box.style.cssText = 'background:#1b2129;color:#f4f6f8;border:1px solid #7a8aa0;border-radius:8px;padding:18px 20px;max-width:min(420px,calc(100vw - 32px));box-shadow:0 8px 30px rgba(0,0,0,.6)';
                const h = document.createElement('div'); h.style.cssText = 'font-size:18px;font-weight:bold;margin-bottom:8px'; h.textContent = o.title; box.appendChild(h);
                const t = document.createElement('div'); t.style.cssText = 'margin-bottom:12px;color:#d5dbe3'; t.textContent = o.text || ''; box.appendChild(t);
                let cb = null;
                if (o.checkLabel) {
                    const l = document.createElement('label'); l.style.cssText = 'display:flex;gap:8px;align-items:flex-start;margin-bottom:14px;cursor:pointer';
                    cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = o.checked !== false; l.appendChild(cb);
                    const sp = document.createElement('span'); sp.textContent = o.checkLabel; l.appendChild(sp); box.appendChild(l);
                }
                const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:10px;justify-content:flex-end';
                const mkb = (txt, bg) => { const b = document.createElement('button'); b.textContent = txt; b.style.cssText = 'background:' + bg + ';color:#fff;border:1px solid #7a8aa0;border-radius:5px;padding:7px 14px;font-size:14px;cursor:pointer'; return b; };
                const no = mkb('Cancel', '#3a4658'), ok = mkb(o.okLabel || 'OK', '#a23b3b');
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
        async function exitMatch() {
            if (!S.inGame || S.exiting) return;
            const alone = !hasPeers();
            const host = S.isHost || alone;
            const r = await askConfirm({
                title: host ? (alone ? 'Exit the game?' : 'End the match for everyone?') : 'Leave the match?',
                text: host ? (alone ? 'You go back to the title screen.' : 'Every player goes back to the title screen.') : 'You go back to the title screen. The others keep playing.',
                checkLabel: host && !alone ? 'Save the match (every player) to a file, so you can continue it later' : 'Save my checkpoint to a file, so I can continue it later',
                okLabel: host ? 'End match' : 'Leave', checked: true
            });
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
            if (!S.isHost || !S.inGame || S.solo) return;
            const list = realMobs().filter(mo => mo.alive && mo._nid != null);
            const ids = list.map(mo => mo._nid);
            // a roster of hundreds of ids would be ~10 KB: send the count and a hash of the sorted ids instead (ids themselves only while few)
            sendEv({ t: 'mc', lc: LC(), n: ids.length, h: idHash(ids), ...(ids.length <= 30 ? { ids } : {}), ol: String(level.onLevel) }, to);
        }
        function resetSync() {
            mobMap.clear(); bodyMap.clear(); puMap.clear(); bodySnapshotSeen = null;
            spawnQ = []; deathQ = []; opsQ = []; dropQ = []; ownPuQ = []; fxQ = []; dmgOut.clear(); pvpOut.clear();
            S.aliveIds = null; S.mc = null; S.ctr = 0; S.hostCy = null;
            S.buttons = Object.create(null); S.buttonSeq = 0; S.buttonSent.clear(); S.remoteButtons.clear(); S.trgObjs.clear(); S.trgState.clear(); S.trgSent.clear();
            S.mapIds = null; S.mapSent = new Map(); S.mapBase = new Map();
        }
        function afterLevelLoaded() {
            try { afterLevelLoaded2(); } finally { S.loading = false; }
        }
        function afterLevelLoaded2() {
            const lc = LC(); let i = 0;
            for (const mo of mob) { if (!mo || mo.isGhost) continue; if (mo._nid === undefined) mo._nid = 'L' + lc + '_' + (i++); mobMap.set(mo._nid, mo); }
            i = 0;
            for (const bd of body) { if (!bd) continue; if (bd._nid === undefined) { bd._nid = 'L' + lc + '_' + (i++); bd._owner = null; } bodyMap.set(bd._nid, bd); }
            i = 0;
            for (const pu of powerUp) { if (!pu) continue; if (pu._pid === undefined) pu._pid = 'L' + lc + '_' + (i++); puMap.set(pu._pid, pu); }
            assignMapIds();
            if (!S.isHost) for (const mo of mob) puppetize(mo);
            S.aliveIds = new Set(); for (const mo of mob) if (mo && !mo.isGhost && mo._nid !== undefined && mo.alive) S.aliveIds.add(mo._nid);
            S.loading = false; S.builtAt = now();
            try { reviveCheck(); } catch (e) { console.warn('[MP] revive', e); }
            if (S.isHost && hasPeers()) {
                sendMobRoster();
                sendButtonSnapshot();
            } else if (!S.isHost && hasPeers() && S.hostId) {
                // Request the full authoritative state only after this client has
                // generated its level bodies, map IDs, and button IDs.
                sendEv({ t: 'mreq', lc: LC() }, S.hostId);
            }
        }
        // A guest never creates enemies by itself after the level is built: anything without a host id is a leftover (a shield rolled with
        // local randomness, a direct mobs.spawn from level code...) and would be a duplicate of what the host sends.
        function sweepStrays() {
            if (S.isHost || S.solo || S.loading || S.catchRunning || !S.inGame || S.replay || S.buildingLevel) return;
            if (now() - (S.builtAt || 0) < 1500) return;
            for (const mo of realMobs()) if (mo.alive && mo._nid == null && !mo._keep) killSilently(mo);
        }
        function checkMc() {
            if (S.isHost || !S.mc || S.loading || S.catchRunning || !S.inGame) return;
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
                    if (!S.isHost && !S.buildingLevel && !S.replay) return undefined; // runtime enemy spawns are host-authoritative
                    const before = mob.length;
                    const r = fn.apply(this, args);
                    try {
                        const grp = ++S.grp;
                        for (let i = before; i < mob.length; i++) {
                            const mo = mob[i]; if (!mo || mo.isGhost || mo._mt) continue;
                            mo._mt = key; mo._ma = safeArgs(args); mo._grp = grp;
                            if (S.replay) S.replayNew.push(mo);
                        }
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
                else out.push({ ids: [mo._nid], k: null, x: q(mo.position.x), y: q(mo.position.y), r: q(mo.radius || 25), f: mo.fill || '#888' });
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
                        mobs.spawn(ev.x, ev.y, 8, ev.r || 25, ev.f || '#888');
                        if (mob.length > before) {
                            const g = mob[mob.length - 1];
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
                const e = dmgOut.get(this._nid) || [0, 0]; e[0] += d; e[1] = (e[1] || pierce) ? 1 : 0; dmgOut.set(this._nid, e);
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
        function applyMobs(list) {
            if (!Array.isArray(list)) return;
            const t = now();
            for (const e of list) {
                if (!Array.isArray(e) || e.length < 7 || typeof e[0] !== 'string' || !e.slice(1, 7).every(Number.isFinite)) continue;
                const mo = mobMap.get(e[0]); if (!mo || !mo.alive || !mo._buf) continue;
                mo._buf.push({ t, x: e[1], y: e[2], vx: e[3] / 100, vy: e[4] / 100, a: e[5] / 1000 });
                if (mo._buf.length > 6) mo._buf.shift();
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
                    if (d2 < bd2) { try { if (Matter.Query.ray(map, mo.position, tp).length) continue; } catch (e) { continue; } bd2 = d2; best = tp; }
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
            mo.death = function () { S.mobPhase = (S.mobPhase | 0) + 1; try { return d0.apply(this, arguments); } finally { S.mobPhase--; } };
        }
        const ensureDo = guard('ensureDo', () => { for (let i = 0; i < mob.length; i++) { const mo = mob[i]; if (!mo) continue; if (typeof mo.do !== 'function') mo.do = NOOP; if (!mo._dw && !mo.isGhost && !mo._puppet) wrapMobDeath(mo); } });
        wrapFn(mobs, 'loop', 'mobs.loop', orig => function () {
            ensureDo();
            if (!S.isHost) { S.inPuppet = true; try { return orig.apply(this, arguments); } finally { S.inPuppet = false; } }
            const r = orig.apply(this, arguments);
            if (ghosts.size) doRetarget();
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
        Matter.Events.on(engine, 'beforeUpdate', guard('beforeUpdate', () => { if (S.tickN !== S._lastSan) { S._lastSan = S.tickN; sanitizeWorld(); } }));

        // ------------------------------------------------------------------ blocks & power ups
        function descBody(bd) {
            const cos = Math.cos(-bd.angle), sin = Math.sin(-bd.angle), cx = bd.position.x, cy = bd.position.y, v = [];
            for (const vt of bd.vertices) { const dx = vt.x - cx, dy = vt.y - cy; v.push(q(dx * cos - dy * sin, 10), q(dx * sin + dy * cos, 10)); }
            return [bd._nid, q(cx, 10), q(cy, 10), q(bd.angle, 1000), v, bd.friction, bd.frictionAir, bd.restitution, bd.density, bd.isPrinted ? 1 : 0];
        }
        function createBody(e) {
            if (bodyMap.has(e[0])) return bodyMap.get(e[0]);
            if (!Array.isArray(e[4]) || e[4].length < 6 || e[4].length > 200) return null;
            const verts = []; for (let i = 0; i + 1 < e[4].length; i += 2) verts.push({ x: e[4][i] / 10, y: e[4][i + 1] / 10 });
            if (!verts.every(v => Number.isFinite(v.x) && Number.isFinite(v.y)) || !Number.isFinite(e[1]) || !Number.isFinite(e[2])) return null;
            let bd = null;
            try {
                bd = Bodies.fromVertices(e[1] / 10, e[2] / 10, [verts], {
                    friction: Number.isFinite(e[5]) ? e[5] : 0.1, frictionAir: Number.isFinite(e[6]) ? e[6] : 0.01, restitution: Number.isFinite(e[7]) ? e[7] : 0,
                    collisionFilter: { category: cat.body, mask: cat.player | cat.map | cat.body | cat.bullet | cat.mob | cat.mobBullet }
                });
            } catch (er) { }
            if (!bd) return null;
            if (Number.isFinite(e[8]) && e[8] > 0) Body.setDensity(bd, e[8]);
            Body.setAngle(bd, (e[3] || 0) / 1000); Body.setPosition(bd, { x: e[1] / 10, y: e[2] / 10 });
            if (!finiteBody(bd)) return null;
            bd.classType = 'body'; bd._nid = e[0]; if (e[9] === 1) bd.isPrinted = true;
            Composite.add(engine.world, bd); body.push(bd); bodyMap.set(e[0], bd);
            return bd;
        }
        function claim(bd) { bd._owner = S.id; bd._ownAt = now(); opsQ.push(['c', bd._nid]); }
        // pushing a block that somebody else owns: take it over the moment our body touches it (no need to grab it or wait for the proximity scan)
        const claimOnTouch = guard('claimTouch', ev => {
            if (!S.inGame || S.loading || S.solo || S.dead || S.applying || !hasPeers() || !player) return;
            for (const pr of ev.pairs) {
                const o = pr.bodyA === player ? pr.bodyB : (pr.bodyB === player ? pr.bodyA : null);
                if (!o || o._nid === undefined || o._owner === S.id || o.isStatic || o._gone || o.isGhost || o.isNotHoldable) continue;
                if (now() - (o._ownAt || 0) < 400) continue;                                   // two players leaning on one block must not fight over it every frame
                claim(o);
            }
        });
        Matter.Events.on(engine, 'collisionStart', claimOnTouch);
        Matter.Events.on(engine, 'collisionActive', claimOnTouch);
        function applyBlocks(p, list) {
            if (!Array.isArray(list)) return;
            const fromHost = isHostPeer(p);
            for (const e of list) {
                if (!Array.isArray(e) || e.length < 7 || typeof e[0] !== 'string' || !e.slice(1, 7).every(Number.isFinite)) continue;
                const bd = bodyMap.get(e[0]);
                if (!bd || bd === m.holdingTarget || bd.isMover) continue;            // v11: subway trains run locally on every client, a streamed position only fights that motion
                if (fromHost) { if (bd._owner !== null && bd._owner !== p.id) continue; }
                else if (bd._owner !== p.id) continue;
                const nx = e[1] / 10, ny = e[2] / 10, dx = nx - bd.position.x, dy = ny - bd.position.y;
                if (dx * dx + dy * dy > 6400) Body.setPosition(bd, { x: nx, y: ny });
                else Body.setPosition(bd, { x: bd.position.x + dx * 0.6, y: bd.position.y + dy * 0.6 });
                Body.setAngle(bd, e[3] / 1000);
                Body.setVelocity(bd, { x: e[4] / 100, y: e[5] / 100 });
                Body.setAngularVelocity(bd, e[6] / 1000);
            }
        }
        function scanWorld() {
            const cur = new Set();
            for (const bd of body) {
                if (!bd) continue;
                if (bd._nid === undefined) {
                    bd._nid = 'D' + LC() + '_' + S.id + '_' + (S.ctr++); bd._owner = S.id; bodyMap.set(bd._nid, bd);
                    if (!bd.isNotHoldable) opsQ.push(['a', descBody(bd)]);
                }
                cur.add(bd._nid);
            }
            for (const [id, bd] of bodyMap) if (!cur.has(id)) { bodyMap.delete(id); if (!bd._gone && !bd.isNotHoldable) opsQ.push(['r', id]); }
            const h = m.holdingTarget; if (h && h._nid !== undefined && h._owner !== S.id) claim(h);
            // fields reach further than 120px (field range, pilot wave's roaming field): take ownership of what OUR field is moving
            const reach = Math.max(120, (Number(m.fieldRange) || 0) + 40);
            const pw = (m.fieldMode === 8 && input.field && m.fieldPosition && Number.isFinite(m.fieldRadius)) ? m.fieldPosition : null;
            if (player && player.position) for (const bd of bodyMap.values()) {
                if (bd._owner === S.id) continue;
                if (pw && Math.hypot(bd.position.x - pw.x, bd.position.y - pw.y) < m.fieldRadius * 1.3 + 40 && !bd.isNotHoldable) { claim(bd); continue; }
                const dx = bd.position.x - player.position.x, dy = bd.position.y - player.position.y;
                if (dx * dx + dy * dy >= reach * reach) continue;
                // Levers/toggles are deliberately non-holdable bodies, but their rotation
                // still needs an owner so the host can accept and replicate the interaction.
                const moving = Number(bd.speed) > 0.35 || Math.abs(Number(bd.angularVelocity) || 0) > 0.0015;
                if (moving && (!bd.isNotHoldable || Math.abs(Number(bd.angularVelocity) || 0) > 0.0015)) claim(bd);
            }
            if (S.isHost) {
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
            const r = [];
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
        const VM = { cur: null, bad: false, active: false, frame: 0, sentFrame: 0, gid: 0, latest: new Map(), grads: 0, epArr: null, depthRec: 0 };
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
            const c = VM.cur; if (!c || c.ops.length > 12000) return;
            c.ops.push(vmStr(code, args, prec));
        }
        function installRecorder() {
            if (ctx._mpRec) return; ctx._mpRec = true;
            const proto = Object.getPrototypeOf(ctx);
            const meth = (name, code, prec, fix) => {
                const orig = ctx[name]; if (typeof orig !== 'function') return;
                ctx[name] = function () {
                    if (VM.cur) { try { vmRec(code, fix ? fix(arguments) : arguments, prec); } catch (e) { } }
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
                ctx[n] = function () { if (VM.cur && n !== 'createPattern') VM.bad = true; return orig.apply(ctx, arguments); };
            }
            const mkGrad = (name, code) => {
                const orig = ctx[name]; if (typeof orig !== 'function') return;
                ctx[name] = function () {
                    const g = orig.apply(ctx, arguments);
                    if (g) {
                        g._vid = (VM.grads = (VM.grads + 1) % 1000000) + 1;
                        const args = [g._vid, ...arguments];
                        g._def = [vmStr(code, args, 1)];                                   // remembered, so a gradient made OUTSIDE a recorded phase (m.bodyGradient) can still be sent
                        if (VM.cur) { VM.cur.ops.push(g._def[0]); (VM.cur.em || (VM.cur.em = new Set())).add(g._vid); }
                        const add = g.addColorStop;
                        g.addColorStop = function (o, col) {
                            try { const st = vmStr('s', [g._vid, vmNum(o, 3), vmCol(col)]); if (g._def.length < 12) g._def.push(st); if (VM.cur && VM.cur.em && VM.cur.em.has(g._vid)) VM.cur.ops.push(st); } catch (e) { }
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
                        if (VM.cur) {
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
            prop('lineDashOffset', 'J', 'num'); prop('font', 'k', 'str'); prop('shadowBlur', 'l', 'num'); prop('shadowColor', 'm', 'col'); prop('textAlign', 'n', 'str');
        }
        function vmBegin(kind, key, ax, ay, vx, vy) {
            if (VM.cur) return false;
            VM.cur = { kind, key, ax: ax || 0, ay: ay || 0, vx: vx || 0, vy: vy || 0, ops: [] }; VM.bad = false; return true;
        }
        function vmEnd() {
            const c = VM.cur; VM.cur = null; if (!c) return;
            if (c.ops.length && !VM.bad) {
                const str = c.ops.join(';'), prev = VM.latest.get(c.key);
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
                const snap = impSnap();
                try { return raw.apply(this, arguments); } finally { vmEnd(); impDiff(snap); }
            };
            Object.defineProperty(obj, key, { configurable: true, enumerable: true, get() { return wrapper; }, set(f) { if (f !== wrapper && typeof f === 'function') raw = f; } });
            HOOKS['vm.' + gkey] = true;
        }
        function installPhases() {
            vmPhase(m, 'hold', 'hold', 0);
            vmPhase(m, 'draw', 'skin', 0);                 // the player's real body / legs / skin, whatever skin or tech changed it
            vmPhase(b, 'fire', 'fire', 0);
            // per-bullet groups (own velocity => smooth extrapolation on the other screens)
            const rawBD = b.bulletDo;
            if (typeof rawBD === 'function' && /bullet\[i\]\.do\(\)/.test(Function.prototype.toString.call(rawBD))) {
                let raw = rawBD;
                const wrapper = function () {
                    if (!VM.active || VM.cur) return raw.apply(this, arguments);
                    const snap = impSnap();
                    for (let i = 0, len = bullet.length; i < len; i++) {
                        const bl = bullet[i]; if (!bl) continue;
                        if (!bl._vid) bl._vid = ++VM.gid;
                        const v = bl.velocity || { x: 0, y: 0 }, pos = bl.position || { x: 0, y: 0 };
                        vmBegin(1, 'b' + bl._vid, pos.x, pos.y, v.x, v.y);
                        try { bl.do(); } finally { vmEnd(); }
                    }
                    impDiff(snap);
                };
                Object.defineProperty(b, 'bulletDo', { configurable: true, enumerable: true, get() { return wrapper; }, set(f) { if (f !== wrapper && typeof f === 'function') raw = f; } });
                HOOKS['vm.bulletDo'] = true;
            } else HOOKS['vm.bulletDo'] = false;
            // ephemera created by OUR player's code (not by the level, mobs or network handlers) are mirrored too
            const rawEph = simulation.runEphemera;
            if (typeof rawEph === 'function' && /ephemera\[i\]/.test(Function.prototype.toString.call(rawEph))) {
                let raw = rawEph;
                const tagArr = () => {
                    const arr = simulation.ephemera;
                    if (!Array.isArray(arr) || VM.epArr === arr) return;
                    VM.epArr = arr; const push = Array.prototype.push;
                    arr.push = function () { if (!(S.levelPhase > 0 || S.mobPhase > 0 || S.netCtx > 0)) for (let i = 0; i < arguments.length; i++) { const x = arguments[i]; if (x && typeof x === 'object') x._own = 1; } return push.apply(this, arguments); };
                };
                const wrapper = function () {
                    tagArr();
                    if (!VM.active || VM.cur) return raw.apply(this, arguments);
                    const snap = impSnap();
                    for (let i = simulation.ephemera.length - 1; i >= 0; i--) {
                        const e = simulation.ephemera[i]; if (!e) continue;
                        if (e._own) {
                            if (!e._vid) e._vid = ++VM.gid;
                            vmBegin(2, 'e' + e._vid, 0, 0, 0, 0);
                            try { e.do(); } finally { vmEnd(); }
                        } else e.do();
                    }
                    impDiff(snap);
                };
                Object.defineProperty(simulation, 'runEphemera', { configurable: true, enumerable: true, get() { return wrapper; }, set(f) { if (f !== wrapper && typeof f === 'function') raw = f; } });
                HOOKS['vm.ephemera'] = true;
            } else HOOKS['vm.ephemera'] = false;
            wrapFn(mobs, 'loop', 'vm.mobs.loop', orig => function () { S.mobPhase = (S.mobPhase | 0) + 1; try { return orig.apply(this, arguments); } finally { S.mobPhase--; } });
            wrapFn(level, 'start', 'vm.level.start', orig => function () { S.levelPhase = (S.levelPhase | 0) + 1; try { return orig.apply(this, arguments); } finally { S.levelPhase--; } });
        }
        function installVisualMirror() {
            try { installRecorder(); installPhases(); installMobFx(); wrapFn(b, 'bulletDraw', 'mp.timeDilatedGhosts', orig => function () { const r = orig.apply(this, arguments); try { if (m.isTimeDilated && S.inGame && !S.solo) for (const g of ghosts.values()) if (g && g.do) g.do(); } catch (e) { } return r; }); } catch (e) { console.warn('[MP] visual mirror failed to install', e); }
            Matter.Events.on(engine, 'afterUpdate', () => {
                VM.frame++;
                VM.active = !!(S.inGame && !S.loading && !S.solo && !S.paused && !S.dead && hasPeers());
            });
        }
        // serialise what was drawn since the last packet (kind 0 first: field / gun, then bullets, then ephemera)
        function vmSnap() {
            const out = []; let size = 0;
            const items = [...VM.latest.entries()].filter(([k, g]) => g.f >= VM.sentFrame).sort((a, b2) => a[1].k - b2[1].k);
            for (const [k, g] of items) {
                if (size + g.s.length > 22000) break;
                size += g.s.length + 40;
                out.push([g.k, k, q(g.ax, 10) / 10, q(g.ay, 10) / 10, q(g.vx, 100) / 100, q(g.vy, 100) / 100, g.s]);
                if (g.pk && g.f >= VM.sentFrame && size + g.pk.s.length < 22000) {                      // flash group: kind 10 + original kind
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
                if (!Array.isArray(e) || e.length < 7 || typeof e[6] !== 'string' || e[6].length > 22000) continue;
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
                total += ops.length; if (total > 20000) break;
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
        const hasSkinVm = p => !!(p.vm && now() - p.vm.at < 250 && p.vm.g.some(g => g.key === 'skin'));
        function drawVm(p) {
            const vm = p.vm; if (!vm || !vm.g.length || now() - vm.at > 250 || VM.cur) return;
            const cur = p.cur;
            const he = histPick(p);
            const fr = he ? Math.max(0, Math.min(8, (now() - CFG.interpMs - he.t) / stepMs())) : 0;
            const list = vm.g.filter(g => g.k !== 1);
            if (he && he.vm && he.vm.g) for (const g of he.vm.g) if (g.k === 1) list.push(g);   // moving visuals (bullets, grenades...) come from the snapshot that matches the ghost's moment
            for (const g0 of list) {
                const flash = g0.k >= 10;
                if (flash && now() - vm.at > 110) continue;                                          // flashes are shown briefly, once
                const g = flash ? { ...g0, k: g0.k - 10 } : g0;
                let dx = 0, dy = 0;
                if (g.k === 0) { if (!cur) continue; if (/^hold/.test(g.key) && p.fm === 7) continue; dx = cur.x - g.ax; dy = cur.y - g.ay; }   // cloaking: its big white circle is a view effect for the owner only
                else if (g.k === 1) { dx = g.vx * fr; dy = g.vy * fr; }
                ctx.save();
                try {
                    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.lineWidth = 1; ctx.lineCap = 'butt'; ctx.lineJoin = 'miter'; ctx.setLineDash([]); ctx.shadowBlur = 0;
                    ctx.translate(dx, dy); vmRun(g.ops);
                } catch (e) { errCount.vm = (errCount.vm | 0) + 1; }
                ctx.restore();
            }
        }

        // ------------------------------------------------------------------ ghosts (other players)
        function drawRemotePlayer(p, s, flash) {
            const L1 = (m && m.legLength1) || 55, L2 = (m && m.legLength2) || 45, HT = (m && m.height) || 42;
            const flip = Math.cos(s.a) >= 0 ? 1 : -1;
            const yOff = Number.isFinite(p.yOff) ? p.yOff : 49;
            const vx = Number.isFinite(s.vx) ? s.vx : 0;
            p.walk = (p.walk || 0) + flip * vx;
            p.step = 0.8 * (p.step || 0) + 0.2 * (7 * Math.sqrt(Math.min(9, Math.abs(vx))) * (p.og ? 1 : 0));
            const fill = flash ? '#f55' : `hsl(${p.hue},55%,75%)`;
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
            ctx.beginPath(); ctx.moveTo(22, 0); ctx.lineTo(44, 0); ctx.lineCap = 'round'; ctx.lineWidth = 8; ctx.strokeStyle = '#333'; ctx.stroke();   // gun
            ctx.beginPath(); ctx.arc(0, 0, 30, 0, 2 * Math.PI);
            ctx.fillStyle = fill; ctx.fill();
            ctx.strokeStyle = '#333'; ctx.lineWidth = 2; ctx.stroke();
            ctx.beginPath(); ctx.arc(15, 0, 4, 0, 2 * Math.PI); ctx.stroke();
            ctx.restore();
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
                if (!pp || !S.pvp || !pp.pvp || !pp.alive || pp.dead || pp.imm || peerPaused(pp) || !Number.isFinite(d)) return;   // paused players are invulnerable
                pvpOut.set(pp.id, (pvpOut.get(pp.id) || 0) + d * CFG.pvpScale);
                this._flash = 4;
            };
            g.do = guard('ghost.do', function () {
                const pp = S.peers.get(this.gid); if (!pp) return;
                const pz = peerPaused(pp);
                this.isInvulnerable = pz || pp.imm || !(S.pvp && pp.pvp && pp.alive);
                const wantMask = (pp.alive && !pp.dead) ? (cat.bullet | cat.body) : 0;      // eliminated / spectating players are not solid and cannot block shots
                if (this.collisionFilter.mask !== wantMask) this.collisionFilter.mask = wantMask;
                if (!pz) drawPeerBullets(pp);
                const s = pp.cur; if (!s || !pp.alive) return;
                ctx.save();
                if (pz) ctx.globalAlpha = 0.4;
                else if (pp.imm) ctx.globalAlpha = (simulation.cycle % 6 < 3) ? 0.45 : 0.9;
                else if (pp.fm === 7 && pp.fa) ctx.globalAlpha = 0.3;                                // cloaked: faint, not invisible       // same flicker n-gon shows during damage immunity
                if (pp.fa && !pz && !(pp.vm && pp.vm.hasHold && now() - pp.vm.at < 250)) {                // field in use (fallback circle when no mirrored drawing)
                    ctx.beginPath(); ctx.arc(s.x, s.y, Math.max(40, pp.fr || 120), 0, 2 * Math.PI);
                    ctx.fillStyle = 'rgba(0,170,255,0.10)'; ctx.fill(); ctx.strokeStyle = 'rgba(0,170,255,0.35)'; ctx.lineWidth = 2; ctx.stroke();
                }
                if (hasSkinVm(pp)) { if (this._flash > 0) { ctx.beginPath(); ctx.arc(s.x, s.y, 32, 0, 2 * Math.PI); ctx.fillStyle = 'rgba(255,60,60,0.35)'; ctx.fill(); } }
                else drawRemotePlayer(pp, s, this._flash > 0);
                if (this._flash > 0) this._flash--;
                const w = 60, hp = Math.max(0, Math.min(1, (pp.hp || 0) / Math.max(0.0001, pp.mhp || 1)));
                ctx.fillStyle = 'rgba(100,100,100,0.4)'; ctx.fillRect(s.x - w / 2, s.y - 55, w, 6);
                ctx.fillStyle = 'rgba(255,0,0,0.75)'; ctx.fillRect(s.x - w / 2, s.y - 55, w * hp, 6);
                { const lbl = pp.name + (pz ? ' (paused)' : ''); ctx.font = 'bold 26px Arial'; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.strokeText(lbl, s.x, s.y - 78); ctx.fillStyle = '#111'; ctx.fillText(lbl, s.x, s.y - 78); }
                if (pp.bubble && !drawBubble(pp.bubble.t, s.x, s.y - 118, pp.bubble.at)) pp.bubble = null;
                if (S.myBubble && S._bubCycle !== simulation.cycle) { S._bubCycle = simulation.cycle; if (!drawBubble(S.myBubble.t, m.pos.x, m.pos.y - 118, S.myBubble.at)) S.myBubble = null; }
                ctx.restore();
                if (!pz) drawVm(pp);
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
        function drawPeerPolys(p, fr, fill) {
            const a = p.bp; if (!a || !a.length) return;
            let i = 0;
            while (i + 5 <= a.length) {
                const n = a[i + 4] | 0;
                if (n < 3 || n > 24 || i + 5 + 2 * n > a.length) break;
                const x = a[i] + a[i + 2] / 10 * fr, y = a[i + 1] + a[i + 3] / 10 * fr;
                if (Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) < 1e7 && Math.abs(y) < 1e7) {
                    ctx.beginPath();
                    for (let j = 0; j < n; j++) { const vx = a[i + 5 + 2 * j], vy = a[i + 6 + 2 * j]; if (Math.abs(vx) > 3000 || Math.abs(vy) > 3000) continue; if (j) ctx.lineTo(x + vx, y + vy); else ctx.moveTo(x + vx, y + vy); }
                    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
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
        function drawPeerBullets(p) {
            const he = histPick(p);
            if (!he) return;
            const sv = { bl: p.bl, bp: p.bp, blT: p.blT };
            p.bl = he.bl; p.bp = he.bp; p.blT = he.t;
            try { drawPeerBullets0(p); } finally { p.bl = sv.bl; p.bp = sv.bp; p.blT = sv.blT; }
        }
        function drawPeerBullets0(p) {
            const a = p.bl;
            if (!a || !a.length || now() - p.blAt > CFG.staleMs) { if (p.bp && now() - p.blAt <= CFG.staleMs) { const fr0 = Math.max(0, Math.min(8, (now() - CFG.interpMs - (Number.isFinite(p.blT) ? p.blT : p.blAt)) / stepMs())); drawPeerPolys(p, fr0, (typeof color !== 'undefined' && color.bullet) || '#000'); } return; }
            // ghosts are drawn interpMs in the past: put their bullets at the same moment (extrapolating backwards a few steps is fine for linear flight)
            const fr = Math.max(0, Math.min(8, (now() - CFG.interpMs - (Number.isFinite(p.blT) ? p.blT : p.blAt)) / stepMs()));
            const fill = (typeof color !== 'undefined' && color.bullet) || '#000';
            drawPeerPolys(p, fr, fill);
            for (let i = 0; i + 7 < a.length; i += 8) {
                const x = a[i] + a[i + 2] / 10 * fr, y = a[i + 1] + a[i + 3] / 10 * fr;
                const w = a[i + 6], h = a[i + 7], kind = a[i + 4];
                if (![x, y, w, h].every(Number.isFinite) || Math.abs(x) > 1e7 || Math.abs(y) > 1e7 || w <= 0 || w > 5000 || h < 0 || h > 5000) continue;
                if (S.dbgBl) S.dbgBl.push([performance.now(), i / 8, x, y, p.cur ? p.cur.x : 0, p.cur ? p.cur.y : 0]);
                ctx.save(); ctx.fillStyle = fill; ctx.beginPath();
                if (kind === 0) ctx.arc(x, y, Math.max(1.5, w), 0, 2 * Math.PI);
                else if (kind === 1) { ctx.translate(x, y); ctx.rotate(a[i + 5] / 100); ctx.rect(-w / 2, -h / 2, w, h); }
                else { ctx.restore(); continue; }
                ctx.fill(); ctx.restore();
            }
        }
        // smooth ghosts + puppet mobs right after each physics step
        Matter.Events.on(engine, 'afterUpdate', guard('afterUpdate', () => {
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
                        try { hit = Matter.Query.ray(map, { x: L.x, y: L.y + p.fy }, { x: L.x, y: L.y + p.fy + 55 + p.fv }).length > 0; } catch (e) { hit = true; }
                        if (hit) p.fv = 0; else p.fy += p.fv;
                    }
                    s = { x: L.x, y: L.y + p.fy, vx: 0, vy: 0, a: L.a };
                } else {
                    p.fy = undefined; p.fv = 0;
                    s = sample(p.buf, t);
                }
                if (!s) continue; p.cur = s;
                Body.setPosition(g, { x: s.x, y: s.y });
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
            return [q(pos.x), q(pos.y), pz ? 0 : q(player.velocity.x, 100), pz ? 0 : q(player.velocity.y, 100), q(m.angle, 1000), (m.alive && !S.dead) ? 1 : 0,
            b.activeGun == null ? 255 : b.activeGun, m.fieldMode == null ? 255 : m.fieldMode, q(mi.x), q(mi.y),
            q(m.health, 1000), q(m.maxHealth, 1000), S.pvp ? 1 : 0, m.onGround ? 1 : 0, q(m.yOff), pz ? 1 : 0, S.dead ? 1 : 0, fieldOn() ? 1 : 0, (m.immuneCycle > m.cycle && !S.dead) ? 1 : 0, q(Math.min(400, Number(m.fieldRange) || 0))];
        }
        function bulletSnap() {
            const out = [], n = bullet.length; S.polyOut = [];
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
                    const poly = [q(bl.position.x), q(bl.position.y), q(bl.velocity.x, 10), q(bl.velocity.y, 10), vt.length];
                    for (const v of vt) poly.push(q(v.x - bl.position.x, 10) / 10, q(v.y - bl.position.y, 10) / 10);
                    S.polyOut.push(...poly); continue;
                } else if (bl.bounds) {
                    kind = 1;
                    w = bl.bounds.max.x - bl.bounds.min.x;
                    h = bl.bounds.max.y - bl.bounds.min.y;
                }
                if (w < 0.5) continue;
                out.push(q(bl.position.x), q(bl.position.y), q(bl.velocity.x, 10), q(bl.velocity.y, 10), kind, q(bl.angle, 100), q(w, 10) / 10, q(h, 10) / 10);
            }
            return out;
        }
        // keep every state packet small: drop the least important parts first and make sure dropped bodies / mobs are re-sent next tick
        const jlen = v => { try { return JSON.stringify(v).length; } catch (e) { return 0; } };
        function enforcePktBudget(pkt) {
            const cap = CFG.maxPktBytes;
            let total = jlen(pkt); if (total <= cap) return;
            S.pktTrim = (S.pktTrim | 0) + 1;
            const shrink = (key, minKeep, onDrop, stride) => {
                stride = stride || 1;
                const a = pkt[key]; if (!Array.isArray(a)) return;
                while (total > cap && a.length > minKeep) {
                    const keep = Math.max(minKeep, Math.floor(a.length / 2 / stride) * stride);
                    const dropped = a.splice(keep);
                    if (onDrop) for (const e of dropped) onDrop(e);
                    total = jlen(pkt);
                }
                if (!a.length) delete pkt[key];
            };
            shrink('vm', 0);                                                                  // mirrored drawings are cosmetic
            if (total > cap && pkt.bp) { delete pkt.bp; total = jlen(pkt); }                  // exact bullet polygons are cosmetic too
            shrink('bl', 16, null, 8);                                                        // then far bullets (8 numbers each)
            shrink('bk', 4, e => { const bd = bodyMap.get(e[0]); if (bd) { bd._mpLast = null; bd._rest = false; } });
            shrink('mo', 8, e => { const mb = mobMap.get(e[0]); if (mb) mb._ls = null; });
            shrink('mm', 0);
        }
        function sendState() {
            const pkt = { t: 's', lc: LC(), ep: S.epoch, sq: ++S.sendSeq, ts: Math.round(now() * 10) / 10, p: localPlayer(), bl: bulletSnap() };
            { const vms = VM.active ? vmSnap() : []; if (vms.length) pkt.vm = vms; }
            if (S.polyOut && S.polyOut.length && S.polyOut.length < 2500) pkt.bp = S.polyOut;
            const bk = [];
            for (const bd of bodyMap.values()) {
                if (bd.isMover) continue;
                // Include non-holdable shared doors and moving level machinery too.
                if (S.isHost) { if (bd._owner !== null && bd._owner !== S.id) continue; }
                else if (bd._owner !== S.id) continue;
                const x = q(bd.position.x, 10), y = q(bd.position.y, 10), a = q(bd.angle, 1000);
                const last = bd._mpLast;
                const changed = !last || Math.abs(last[0] - x) > 1 || Math.abs(last[1] - y) > 1 || Math.abs(last[2] - a) > 2;
                const mv = bd.speed > 0.15 || Math.abs(bd.angularSpeed) > 0.002 || bd === m.holdingTarget;
                // Some n-gon doors/platforms are static Matter bodies moved with setPosition().
                // Their Matter speed remains zero, so compare transforms rather than speed alone.
                const periodic = S.isHost && S.tickN % 10 === 0;
                if (changed || mv || !bd._rest || periodic) {
                    bk.push([bd._nid, x, y, a, q(bd.velocity.x, 100), q(bd.velocity.y, 100), q(bd.angularVelocity, 1000)]);
                    bd._mpLast = [x, y, a]; bd._rest = !mv && !changed;
                }
                if (bk.length >= 120) break;
            }
            if (bk.length) pkt.bk = bk;
            if (S.isHost) {
                pkt.cy = simulation.cycle; pkt.fi = simulation.fpsInterval;
                const mm = scanMapMovers(); if (mm && mm.length) pkt.mm = mm;
                const mo = [];
                const nm = mob.length, start = nm ? (S.moRot | 0) % nm : 0; let stopAt = -1;
                for (let ii = 0; ii < nm; ii++) {                                          // rotating start: when there are too many to fit, everyone still gets their turn
                    const mb = mob[(start + ii) % nm];
                    if (!mb || mb.isGhost || mb._nid === undefined || !mb.alive) continue;
                    const x = q(mb.position.x), y = q(mb.position.y), hp = q(mb.health, 1000), l = mb._ls;
                    if (!l || Math.abs(l[0] - x) + Math.abs(l[1] - y) > 1 || l[2] !== hp || S.tickN % 20 === 0) {
                        mo.push([mb._nid, x, y, q(mb.velocity.x, 100), q(mb.velocity.y, 100), q(mb.angle, 1000), hp]); mb._ls = [x, y, hp];
                    }
                    if (mo.length >= 110) { stopAt = (start + ii + 1) % nm; break; }
                }
                S.moRot = stopAt >= 0 ? stopAt : 0;
                if (mo.length) pkt.mo = mo;
            }
            enforcePktBudget(pkt);
            sendSt(pkt);
        }
        function flush() {
            const lc = LC();
            const sendChunks = (t, list, n) => { for (let i = 0; i < list.length; i += n) sendEv({ t, lc, l: list.slice(i, i + n) }); };   // keep every reliable packet small
            if (spawnQ.length) { sendChunks('sp', spawnQ, 60); spawnQ = []; }
            if (deathQ.length) { sendChunks('md', deathQ, 200); deathQ = []; }
            if (opsQ.length) { sendChunks('bk', opsQ, 60); opsQ = []; }
            if (dropQ.length) { sendChunks('pd', dropQ, 100); dropQ = []; }
            if (ownPuQ.length) { sendChunks('po', ownPuQ.slice(-30), 30); ownPuQ = []; }
            if (dmgOut.size) {
                const l = []; for (const [id, e] of dmgOut) l.push([id, e[0], e[1]]);
                dmgOut.clear(); sendEv({ t: 'dm', lc, l, q: ++S.dmgSeq }, S.hostId);
            }
            if (pvpOut.size) { for (const [id, d] of pvpOut) sendEv({ t: 'pvp', lc, d, q: ++S.dmgSeq }, id); pvpOut.clear(); }
            flushMobFx();
            if (fxQ.length) { sendEv({ t: 'fx', lc, q: ++S.fxSeq, l: fxQ.slice(0, 12) }); fxQ = []; }
        }
        // am I paused? (pause menu, upgrade screen, hidden tab, or the game loop simply stopped advancing)
        function updatePaused() {
            const c = simulation.cycle;
            S.stuck = (c === S.lastCycle) ? S.stuck + 1 : 0; S.lastCycle = c;
            const was = S.paused;
            S.paused = !!(S.inGame && (simulation.paused === true || document.hidden || S.stuck >= 4));
            if (S.paused && !was) S.pausedAt = now();
        }
        // keep simulation.cycle close to the host's (cycle-driven moving platforms / timers)
        function syncCycle() {
            const h = S.hostCy;
            if (!CFG.syncCycle || S.isHost || S.paused || !h || h.lc !== LC() || now() - h.t > 400 || simulation.clearNow) return;
            if (!Number.isFinite(h.cy)) return;
            if (h.fi != null && simulation.fpsInterval != null && Math.abs(Number(h.fi) - simulation.fpsInterval) > 1) return;   // different fps caps: cycles are not comparable
            // simulation.cycle advances at the game's configured update cadence.
            // Extrapolate using the host's actual frame interval rather than assuming 60 Hz.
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
            for (const [id, g] of ghosts) if (!S.peers.has(id)) removeGhost(id);                       // ghost whose peer is gone
            for (const [id, g] of ghosts) if (!g.position || !Number.isFinite(g.position.x) || !Number.isFinite(g.position.y)) removeGhost(id);
            for (const bd of body.slice()) {                                                           // invalid bodies would poison the physics step for everybody
                if (bd && bd.position && !finiteBody(bd)) {
                    try { Matter.Composite.remove(engine.world, bd); } catch (e) { }
                    const i = body.indexOf(bd); if (i !== -1) body.splice(i, 1);
                    errCount.badBody = (errCount.badBody | 0) + 1;
                }
            }
            for (const p of S.peers.values()) if (p.buf && p.buf.length > 10) p.buf.splice(0, p.buf.length - 10);
            for (const [k, v] of dmgOut) if (!v) dmgOut.delete(k);
            if (dir.size > 200) { const keep = [...dir].slice(-200); dir.clear(); for (const [k, v] of keep) dir.set(k, v); }
        }

        // ---- connection health: "do you hear me?" feedback so a one-way link (A sees B, B does not see A) is found and repaired within seconds
        H.hb = (p, d) => {
            p.hbAt = now(); p.theirLc = d.lc | 0;
            const r = d.rx && typeof d.rx === 'object' ? d.rx[S.id] : undefined;
            p.theyHear = Number.isFinite(r) ? r : null;                       // ms since they last received a state packet from us (null: never)
        };
        function sendHeartbeat() {
            const rx = {}, t = now();
            for (const p of S.peers.values()) rx[p.id] = p.pktAt ? Math.round(t - p.pktAt) : null;
            sendEv({ t: 'hb', lc: LC(), rx });
        }
        function watchLinks() {
            const t = now();
            for (const p of S.peers.values()) {
                if (!p.ev || !p.ev.open || p.hbAt === undefined || t - p.hbAt > 4000) continue;
                const deaf = p.theyHear === null ? (t - (p.openAt || t) > 4000) : (p.theyHear > 2500 && !S.paused && !p.paused);
                if (deaf && S.inGame && !S.loading) {
                    if (!p.forceEv) { p.forceEv = true; p.forceAt = t; console.warn('[MP] ' + p.name + ' is not receiving our state packets - switching to the reliable channel'); }
                    if (t - (p.redialAt || 0) > 10000) {                               // and try to rebuild the fast channel
                        p.redialAt = t;
                        try { if (p.st) { const old = p.st; p.st = null; old.close(); } attach((viaFor.get(p.id) || peer).connect(p.id, { label: 'st', reliable: false }), true); } catch (e) { }
                    }
                } else if (p.forceEv && t - (p.forceAt || 0) > 60000) {
                    p.forceEv = false;                                              // try the fast channel again; if it is still deaf this switches back within seconds
                }
                // the other side is on another level than we are and the difference does not heal: the host re-sends the level list
                if (S.isHost && S.inGame && !S.loading && p.hello && p.theirLc !== LC() && p.lc !== LC()) {
                    p.lcBadSince = p.lcBadSince || t;
                    if (t - p.lcBadSince > 5000 && t - (p.resyncAt || 0) > 15000) { p.resyncAt = t; sendEv({ t: 'resync', seed: S.runSeed, lc: LC(), ...lvInfo() }, p.id); }
                } else p.lcBadSince = 0;
            }
        }
        // adaptive render delay: enough buffer to ride out the connection's jitter, no more (less delay = tighter feel)
        function adaptInterp() {
            let need = 0;
            for (const p of S.peers.values()) if (p.ev && p.ev.open && p.jmax !== undefined) need = Math.max(need, p.jmax);
            const target = Math.max(80, Math.min(400, CFG.tickMs * 1.6 + need * 1.15));
            if (target > CFG.interpMs) CFG.interpMs = Math.min(target, CFG.interpMs + 20);    // more jitter: grow quickly, before it shows as stutter
            else CFG.interpMs = Math.max(target, CFG.interpMs - 1.5);                          // calmer: shrink slowly so nothing visibly speeds up
        }
        function tick() {
            S.tickN++;
            try {
                updatePaused();
                if (S.expWait) expTryRelease();
                levelWatch();
                checkAllDown();
                try { sweepStrays(); } catch (e) { }
                if (!S.inGame || S.loading || S.solo) return;
                wrapSpawns();
                if (S.tickN % 4 === 0 && S.id && computeHost() !== S.hostId) refreshRole();   // hand the host role to / back from an active player
                maintainGhosts(); checkMc(); runCatchup(); exitTick(); if (!S.isHost && S.hostDf && S.tickN % 15 === 0) applyHostDifficulty();
                if (S.tickN % 150 === 0) pruneState();
                if (!hasPeers()) { opsQ = []; dropQ = []; ownPuQ = []; spawnQ = []; deathQ = []; dmgOut.clear(); pvpOut.clear(); mfxQ = []; impOut.clear(); scanWorld(); return; }
                if (S.tickN % 20 === 0) { sendHeartbeat(); watchLinks(); }
                if (S.tickN % 6 === 0) adaptInterp();
                syncCycle();
                scanWorld(); flush(); sendState();
                if (S.isHost && hasPeers() && !S.paused) {
                    const t = now();
                    if (t - S.lastRosterAt > 2000) { S.lastRosterAt = t; sendMobRoster(); }
                    if (t - S.lastButtonSnapshotAt > 500) { S.lastButtonSnapshotAt = t; sendButtonSnapshot(); }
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
            el.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:9000;max-width:min(420px,60vw);pointer-events:none;font:14px/1.3 Arial,sans-serif;color:#fff;text-shadow:0 0 3px #000,0 0 3px #000';
            document.body.appendChild(el); return el;
        })();
        function chatShow(name, text) {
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
            if (!peer || !S.id || !validId(id) || id === S.id) return null;
            lastAttempt.set(id, v => dmDial(id, v));
            let c; try { c = (via || viaFor.get(id) || peer).connect(id, { label: 'dm', reliable: true }); } catch (er) { return null; }
            e = { c, q: [], dialing: true, at: now() }; dmConns.set(id, e);
            c.on('open', () => { e.dialing = false; S._triedVia && S._triedVia.delete(id); if (c.provider) viaFor.set(id, c.provider); for (const m_ of e.q.splice(0)) { try { c.send(m_); } catch (er) { } } });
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
#mp-dmb{position:fixed;right:14px;bottom:14px;z-index:9001;width:48px;height:48px;border-radius:50%;border:0;cursor:pointer;background:linear-gradient(145deg,#3b82f6,#6366f1);color:#fff;box-shadow:0 6px 18px rgba(0,0,0,.45);font-size:22px;display:flex;align-items:center;justify-content:center;transition:transform .15s}
#mp-dmb:hover{transform:scale(1.08)}
#mp-dmb .bd{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;border-radius:10px;background:#ef4444;color:#fff;font:700 12px/20px Arial,sans-serif;text-align:center;padding:0 5px;box-shadow:0 0 0 2px #1b2129}
#mp-dm{position:fixed;right:14px;bottom:72px;z-index:9002;width:min(370px,calc(100vw - 28px));height:min(500px,calc(100vh - 100px));display:none;flex-direction:column;overflow:hidden;background:#161b22;color:#e8edf3;border:1px solid #2d3643;border-radius:16px;box-shadow:0 14px 40px rgba(0,0,0,.6);font:14px/1.35 Arial,Helvetica,sans-serif}
#mp-dm *{box-sizing:border-box}
#mp-dm .hd{display:flex;align-items:center;gap:9px;padding:11px 12px;background:#1d242e;border-bottom:1px solid #2d3643;min-height:52px}
#mp-dm .hd .tt{flex:1;min-width:0;font-weight:700;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#mp-dm .hd .st{font-size:12px;font-weight:400;color:#8b98a9;display:block}
#mp-dm .ib{background:none;border:0;color:#9fb0c5;cursor:pointer;font-size:18px;padding:2px 7px;border-radius:7px}
#mp-dm .ib:hover{background:#2a3340;color:#fff}
#mp-dm .av{flex:none;width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;color:#fff;font-size:15px;position:relative}
#mp-dm .av .on{position:absolute;right:-1px;bottom:-1px;width:11px;height:11px;border-radius:50%;background:#22c55e;border:2px solid #161b22}
#mp-dm .srch{margin:10px 12px 4px;padding:8px 11px;border-radius:10px;border:1px solid #2d3643;background:#0d1117;color:#fff;font-size:14px;width:calc(100% - 24px);outline:none}
#mp-dm .srch:focus{border-color:#4c7ef3}
#mp-dm .lst{flex:1;overflow-y:auto;padding:2px 6px 8px}
#mp-dm .sc{padding:10px 8px 4px;font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:#7d8a9c}
#mp-dm .row{display:flex;align-items:center;gap:10px;padding:8px;border-radius:11px;cursor:pointer}
#mp-dm .row:hover{background:#212a35}
#mp-dm .row .mid{flex:1;min-width:0}
#mp-dm .row .nm{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#mp-dm .row .pv{font-size:12.5px;color:#8b98a9;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#mp-dm .row .rt{font-size:11px;color:#7d8a9c;text-align:right}
#mp-dm .row .ub{display:inline-block;margin-top:2px;min-width:19px;height:19px;border-radius:10px;background:#3b82f6;color:#fff;font:700 11px/19px Arial;padding:0 6px;text-align:center}
#mp-dm .empty{padding:26px 16px;text-align:center;color:#7d8a9c;font-size:13px}
#mp-dm .msgs{flex:1;overflow-y:auto;padding:12px 12px 6px;display:flex;flex-direction:column;gap:3px;background:#12171e}
#mp-dm .bb{max-width:80%;padding:8px 12px;border-radius:17px;word-wrap:break-word;overflow-wrap:anywhere;white-space:pre-wrap;position:relative}
#mp-dm .bb.me{align-self:flex-end;background:linear-gradient(145deg,#3b82f6,#5b6cf0);color:#fff;border-bottom-right-radius:5px}
#mp-dm .bb.th{align-self:flex-start;background:#252e3a;color:#eef2f7;border-bottom-left-radius:5px}
#mp-dm .mt{font-size:10.5px;color:#7d8a9c;margin:0 6px 5px;align-self:flex-end}
#mp-dm .mt.l{align-self:flex-start}
#mp-dm .mt.f{color:#f87171}
#mp-dm .day{align-self:center;font-size:11px;color:#7d8a9c;margin:8px 0 4px}
#mp-dm .cmp{display:flex;gap:8px;padding:10px;background:#1d242e;border-top:1px solid #2d3643}
#mp-dm .cmp input{flex:1;min-width:0;padding:9px 13px;border-radius:20px;border:1px solid #2d3643;background:#0d1117;color:#fff;font-size:14px;outline:none}
#mp-dm .cmp input:focus{border-color:#4c7ef3}
#mp-dm .cmp button{width:38px;height:38px;border-radius:50%;border:0;background:#3b82f6;color:#fff;font-size:17px;cursor:pointer}
#mp-dm .cmp button:disabled{opacity:.4;cursor:default}
#mp-dmt{position:fixed;right:72px;bottom:18px;z-index:9003;max-width:min(300px,calc(100vw - 100px));padding:9px 13px;border-radius:14px;background:#1d242e;color:#fff;border:1px solid #3b82f6;box-shadow:0 8px 24px rgba(0,0,0,.5);font:13px/1.35 Arial,sans-serif;cursor:pointer;display:none}
#mp-dmt b{display:block;color:#8bb4ff;margin-bottom:1px}
`;
            document.head.appendChild(css);
            const el = (tag, cls, parent, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; if (parent) parent.appendChild(e); return e; };
            const btn = el('button', '', document.body, '\u{1F4AC}'); btn.id = 'mp-dmb'; btn.title = 'Messages';
            const badge = el('span', 'bd', btn); badge.style.display = 'none';
            const box = el('div', '', document.body); box.id = 'mp-dm';
            const toast = el('div', '', document.body); toast.id = 'mp-dmt';
            for (const evn of ['keydown', 'keyup', 'keypress', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'wheel', 'contextmenu', 'click', 'dblclick', 'touchstart']) for (const n of [box, btn, toast]) n.addEventListener(evn, e => e.stopPropagation());
            let openId = null, listMode = true, isOpen = false, filter = '';
            const hue = id => { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360; return h; };
            const avatar = (parent, id, name, online) => { const a = el('div', 'av', parent, (name || '?').trim().charAt(0).toUpperCase() || '?'); a.style.background = 'hsl(' + hue(id) + ',55%,45%)'; if (online) el('span', 'on', a); return a; };
            const fmt = t => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? d.getHours().toString().padStart(2, '0') + ':' + d.getMinutes().toString().padStart(2, '0') : (d.getMonth() + 1) + '/' + d.getDate(); };
            const unreadTotal = () => { let n = 0; for (const t of dms.values()) n += t.unread | 0; return n; };
            const online = id => dir.has(id) || !!(S.peers.get(id) && S.peers.get(id).ev && S.peers.get(id).ev.open);
            function badgeUpdate() { const n = unreadTotal(); badge.textContent = n > 99 ? '99+' : String(n); badge.style.display = n ? '' : 'none'; }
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
                open: openThread, show: () => setOpen(true),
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
#mp-panel{width:min(360px,calc(100vw - 24px));max-height:60vh;overflow:auto;box-sizing:border-box;font:14px/1.35 Arial,Helvetica,sans-serif;color:#f4f6f8;background:#1b2129;border:1px solid #556070;border-radius:8px;padding:10px 12px;text-shadow:none}



#mp-panel button{background:#3a4658;color:#fff;border:1px solid #7a8aa0;border-radius:5px;padding:5px 9px;cursor:pointer;font-size:13px}
#mp-notice{position:fixed;right:14px;top:54px;z-index:10001;width:min(340px,calc(100vw - 28px));padding:12px;background:rgba(24,29,37,.98);color:#fff;border:1px solid #647184;border-radius:10px;box-shadow:0 8px 28px rgba(0,0,0,.45);font:13px Arial,sans-serif}
#mp-notice strong{display:block;margin-bottom:5px;font-size:14px}#mp-notice .actions{display:flex;gap:7px;margin-top:10px}#mp-notice button{flex:1;padding:7px;border-radius:6px;border:1px solid #68778b;background:#394657;color:white;cursor:pointer}#mp-notice button.primary{background:#287a58;border-color:#43a77b}
#mp-panel *{box-sizing:border-box}
#mp-panel h3{margin:0 0 6px;font-size:15px;display:flex;justify-content:space-between;align-items:center}
#mp-panel .r{display:flex;gap:4px;align-items:center;margin:5px 0;flex-wrap:wrap}
#mp-panel input[type=text]{flex:1;min-width:0;padding:5px 7px;font-size:14px;background:#0f141a;color:#fff;border:1px solid #6b7889;border-radius:5px}
#mp-panel select{background:#0f141a;color:#fff;border:1px solid #6b7889;border-radius:5px;padding:3px 5px;font-size:14px}
#mp-panel label{color:#f4f6f8;font-size:14px}
#mp-panel .sec{margin-top:8px;padding-top:6px;border-top:1px solid rgba(255,255,255,.2);font-weight:bold;color:#fff}
#mp-panel input:disabled,#mp-panel select:disabled{opacity:.55}
#mp-panel button{cursor:pointer;padding:2px 8px}
#mp-panel .pl{display:flex;align-items:center;gap:6px;padding:7px 2px;border-top:1px solid rgba(255,255,255,.13)}
#mp-panel .pl .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:bold}
#mp-panel .pl .sub{font-size:12px;color:#c4ccd7;font-weight:normal}
#mp-panel .muted{color:#c4ccd7;font-size:13px}
#mp-panel .pill{font-size:12px;font-weight:normal;background:#2c3644;border:1px solid #556070;border-radius:10px;padding:1px 8px;max-width:60%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#mp-panel .sec{margin:10px 0 4px;padding-top:6px;color:#9fb1c8;font-size:12px;text-transform:uppercase;letter-spacing:.06em}
#mp-panel .dot{width:8px;height:8px;border-radius:50%;background:#3a3;flex:none}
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

            const namebar = { style: {}, addEventListener() { } };   // the floating username box is gone (it covered the game); the name lives in the panel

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
            const st = mk('span', 'connecting...', h, 'pill');
            const nr = mk('div', '', panel, 'r');
            mk('span', 'Name', nr);
            const topName = mk('input', '', nr);
            topName.type = 'text'; topName.maxLength = 20; topName.value = S.baseName; topName.placeholder = 'username';
            const me = mk('div', '', panel, 'muted'); me.style.display = 'none';
            mk('div', 'Players', panel, 'sec');
            const list = mk('div', '', panel);
            mk('div', 'Room settings', panel, 'sec');
            const rs = mk('div', '', panel, 'muted'); rs.style.display = 'none';
            const r2 = mk('div', '', panel, 'r');
            const t3 = mk('label', '', r2);
            const ocb = mk('input', '', t3); ocb.type = 'checkbox'; ocb.checked = !S.room.ask;
            mk('span', ' open party (anyone can join)', t3);
            const t2 = mk('label', '', r2);
            const pcb = mk('input', '', t2); pcb.type = 'checkbox'; pcb.checked = S.pvp;
            mk('span', ' pvp', t2);
            const r1 = mk('div', '', panel, 'r');
            const t4 = mk('label', '', r1);
            mk('span', 'Max players ', t4);
            const msel = mk('select', '', t4);
            for (let n = 2; n <= 12; n++) { const o = mk('option', String(n), msel); o.value = String(n); }
            msel.value = String(S.room.max);
            const r4 = mk('div', '', panel, 'r');
            const t6 = mk('label', '', r4);
            const ccb = mk('input', '', t6); ccb.type = 'checkbox'; ccb.checked = communityOn();
            mk('span', " include community maps", t6);
            mk('div', 'Match', panel, 'sec');
            const mr = mk('div', '', panel, 'r');
            const bLoad = mk('button', 'Load saved match...', mr);
            const fIn = mk('input', '', mr); fIn.type = 'file'; fIn.accept = '.json,application/json'; fIn.style.display = 'none';
            bLoad.onclick = () => fIn.click();
            fIn.onchange = () => { const f = fIn.files && fIn.files[0]; fIn.value = ''; if (f) loadMatchFile(f); };
            const matchSync = () => {
                const hostish = S.isHost || !hasPeers();
                bLoad.style.display = !S.inGame && hostish ? '' : 'none';
                mr.style.display = (!S.inGame && hostish) ? '' : 'none';
                pauseSave();
            };
            // host-only "Save match to file" button inside n-gon's pause menu
            const pauseSave = () => {
                const el = document.getElementById('pause-grid-left');
                if (!el) return;
                // "Exit match" lives in the pause menu (any role, whenever a match is running)
                const oldExit = el.querySelector('#mp-pause-exit');
                if (!S.inGame) { if (oldExit) oldExit.remove(); }
                else if (!oldExit) {
                    const bx = document.createElement('div'); bx.id = 'mp-pause-exit'; bx.className = 'pause-grid-module';
                    const be = document.createElement('button');
                    be.textContent = 'Exit match...';
                    be.style.cssText = 'width:100%;padding:8px;font-size:15px;cursor:pointer;';
                    be.onclick = () => exitMatch();
                    bx.appendChild(be); el.insertBefore(bx, el.children[1] || null);
                }
                const old = el.querySelector('#mp-pause-save');
                const want = S.inGame && (S.isHost || !hasPeers());
                if (!want) { if (old) old.remove(); return; }
                if (old) return;
                const box = document.createElement('div');
                box.id = 'mp-pause-save'; box.className = 'pause-grid-module';
                const btn = document.createElement('button');
                btn.textContent = 'Save multiplayer match to file';
                btn.style.cssText = 'width:100%;padding:8px;font-size:15px;cursor:pointer;';
                btn.onclick = () => saveMatchNow();
                box.appendChild(btn);
                el.insertBefore(box, el.children[1] || null);
            };
            try { const pg = document.getElementById('pause-grid-left'); if (pg) new MutationObserver(() => { if (!pg.querySelector('#mp-pause-save') || !pg.querySelector('#mp-pause-exit')) pauseSave(); }).observe(pg, { childList: true }); } catch (e) { }
            const roomEditable = () => S.isHost || !hasPeers();
            const roomChanged = () => {
                if (!roomEditable()) { syncRoom(); return; }
                S.together = true; S.room.gun = true;
                S.pvp = pcb.checked; S.room.ask = !ocb.checked; S.room.max = Math.max(2, Math.min(12, +msel.value || 8));
                sendRoom();
                syncRoom();
            };
            pcb.onchange = ocb.onchange = msel.onchange = roomChanged;
            ccb.onchange = () => { if (roomEditable() && !S.inGame) { setCommunity(ccb.checked); sendRoom(); } syncRoom(); };
            function syncRoom() {                                       // show the real values
                matchSync();
                ccb.checked = (S.isHost || !hasPeers()) ? communityOn() : !!S.room.comm;
                pcb.checked = !!S.pvp; ocb.checked = !S.room.ask; msel.value = String(S.room.max);
                const ed = roomEditable();
                pcb.disabled = ocb.disabled = msel.disabled = !ed; ccb.disabled = !ed || S.inGame;
                rs.textContent = ed ? '' : 'Set by the host.';
                rs.style.display = ed ? 'none' : '';
            }

            // the name applies by itself shortly after typing stops (no Set button)
            let nameTimer = 0;
            const applyName = () => {
                clearTimeout(nameTimer);
                const n = cleanName(topName.value);
                if (!n || n === S.baseName) return;
                try { localStorage.setItem('p2pUsername', n); } catch (e) {}
                if (hasPeers()) { S.name = n; S.baseName = n; sendEv({ t: 'name', name: n }); refresh(); return; }   // connected: keep the connection, just rename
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
                if (summary) summary.textContent = 'multiplayer (' + Math.max(users.length, S.id ? 1 : 0) + ' online)';
                list.textContent = '';
                if (!users.length) mk('div', S.id ? 'Looking for other players...' : 'Connecting to the network...', list, 'muted');
                else if (S.id && !hub && !(hubConn && hubConn.open)) mk('div', 'Reconnecting to the player list...', list, 'muted');
                for (const u of users) {
                    const p = S.peers.get(u.id), conn = !!(p && p.ev && p.ev.open);
                    const row = mk('div', '', list, 'pl');
                    mk('span', '', row, 'dot').style.background = u.g ? '#3a3' : '#aaa';
                    const nm = mk('span', '', row, 'nm');
                    nm.textContent = u.name + (u.id === S.id ? ' (you)' : '');
                    mk('div', u.g ? 'level ' + (u.lc + 1) : 'in menu', nm, 'sub').style.display = 'block';
                    if (u.id === S.id) continue;
                    if (conn) mk('span', 'connected', row, 'muted');
                    else {
                        const jb = mk('button', 'Request to join', row);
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
                const people = S.id ? (open.length ? (S.isHost ? 'hosting ' : 'joined ') + (open.length + 1) + ' players' : 'online') : 'connecting...';
                st.textContent = people; st.title = people;
                refreshDir();
            }
            const bannerEl = mk('div', '', document.body);
            bannerEl.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:10000;max-width:min(560px,92vw);padding:10px 16px;background:rgba(24,29,37,.92);color:#fff;border:1px solid #c0504d;border-radius:10px;font:14px Arial,sans-serif;text-align:center;display:none;pointer-events:none';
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
                notify, banner, refresh, refreshDir
            };
        })();

        // chat: Enter opens a box
        (function () {
            const inp = document.createElement('input'); inp.maxLength = 200; inp.placeholder = 'chat (Enter to send, Esc to cancel)';
            inp.style.cssText = 'display:none;position:fixed;left:10px;bottom:10px;width:min(420px,60vw);z-index:9999;padding:10px;font-size:16px;background:#e8e8e8cf;border:0;';
            document.body.appendChild(inp);
            let open = false;
            const close = () => { open = false; inp.style.display = 'none'; inp.blur(); };
            document.addEventListener('keydown', e => {
                if (open) {
                    e.stopPropagation();
                    if (e.key === 'Enter') { const t = inp.value.trim(); if (t) { sendEv({ t: 'chat', x: t }); S.myBubble = { t, at: now() }; chatShow(S.name, t); } close(); e.preventDefault(); }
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
            if (!S.isHost && !S.buildingLevel && !S.replay && !S.creatingGhost) return undefined;
            return orig.apply(this, arguments);
        });
        wrapButtons();
        wrapTriggers();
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
                const r = orig.apply(this, arguments);
                Promise.resolve(r).then(() => { if (S.inGame && !S.solo && hasPeers() && !S.expWait) { S.expSel = true; S.expReady = false; sendEv({ t: 'exp', st: 'sel' }); } }).catch(() => { });
                return r;
            });
            wrapFn(build, 'startExperiment', 'build.startExperiment', orig => function () {
                if (S.expWait) return undefined;
                if (!S.expSel || S.solo || !S.inGame || !hasPeers() || S.applying) { if (S.expSel) { S.expSel = false; sendEv({ t: 'exp', st: 'go' }); } return orig.apply(this, arguments); }
                S.expReady = true; sendEv({ t: 'exp', st: 'ready' });
                const self = this, args = arguments;
                S.expWait = () => orig.apply(self, args); S.expWaitAt = now();
                expTryRelease();
                return undefined;
            });
        } else HOOKS['build'] = false;
        wrapDeath();
        // explosions: n-gon draws them through simulation.drawList; copy exactly what an explosion drew so everybody sees it
        if (typeof b !== 'undefined' && b && typeof b.explosion === 'function') {
            wrapFn(b, 'explosion', 'b.explosion', orig => function () {
                const list = simulation.drawList, n0 = list ? list.length : 0;
                const r = orig.apply(this, arguments);
                try {
                    if (list && hasPeers() && S.isHost !== undefined && !S.solo && S.inGame && !S.loading) {
                        for (let i = n0; i < list.length && i < n0 + 4; i++) {
                            const e = list[i];
                            if (e && Number.isFinite(e.x) && Number.isFinite(e.y) && Number.isFinite(e.radius) && typeof e.color === 'string') fxQ.push([q(e.x), q(e.y), q(e.radius), e.color]);
                        }
                        if (fxQ.length > 24) fxQ = fxQ.slice(-24);
                    }
                } catch (e) { }
                return r;
            });
        } else HOOKS['b.explosion'] = false;

        // hit particles (the black circle where YOUR attack lands on an enemy) are drawn only where the bullet is; copy them to the others' screens
        const fxSeen = new WeakSet();
        Matter.Events.on(engine, 'afterUpdate', guard('fxScan', () => {
            const list = simulation.drawList;
            if (!list || !list.length) return;
            const live = hasPeers() && !S.solo && S.inGame && !S.loading;
            for (let i = 0; i < list.length; i++) {
                const e = list[i];
                if (!e || typeof e !== 'object' || fxSeen.has(e)) continue;
                fxSeen.add(e);
                if (!live || e._mp || e.color !== simulation.playerDmgColor) continue;
                if (Number.isFinite(e.x) && Number.isFinite(e.y) && Number.isFinite(e.radius) && e.radius > 0 && e.radius < 3000) fxQ.push([q(e.x), q(e.y), q(e.radius), e.color]);
            }
            if (fxQ.length > 24) fxQ = fxQ.slice(-24);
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

                // Catch up when the display/selected cap is below 72 Hz.
                // The cap prevents a long background-tab pause from causing an unbounded loop.
                let steps = 0;
                while (accumulator + 0.001 >= FIXED_STEP_MS && steps < 18 && !simulation.paused) {
                    accumulator -= FIXED_STEP_MS;
                    steps++;

                    simulation.cycle++;
                    m.cycle++;
                    if (input.fire || input.field) m.lastFireFieldCycle = m.cycle;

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
        installVisualMirror();
        startPeer(S.baseName);
        window.ngonMP = {
            dms, dmSend, loopStats: () => (typeof ngonLoopStats === 'function' ? ngonLoopStats() : null), VM, S, H, peers: S.peers, dir, ghosts, mobMap, connect: connectTo, join: joinByName, rename: startPeer, hooks: HOOKS,
            diag() {   // paste the output of ngonMP.diag() if something does not sync in your n-gon build
                const g = n => { try { return (0, eval)('typeof ' + n); } catch (e) { return 'error'; } };
                const o = {
                    hooks: HOOKS,
                    globals: { simulation: g('simulation'), level: g('level'), levelData: g('levelData'), levelEditor: g('levelEditor'), saveGame: g('saveGame'), map: g('map'), body: g('body'), mob: g('mob') },
                    fns: { 'level.button': typeof level.button, 'level.nextLevel': typeof level.nextLevel, 'simulation.clearMap': typeof simulation.clearMap, 'simulation.startGame': typeof simulation.startGame },
                    state: { id: S.id, host: S.hostId, isHost: S.isHost, inGame: S.inGame, solo: S.solo, level: LC(), onLevel: String(level.onLevel), runSeed: S.runSeed, mapBodies: S.mapIds ? S.mapIds.size : 0, buttons: S.buttons.length, peers: openPeers().map(p => p.name) }
                };
                console.log('[MP] diag', JSON.stringify(o, null, 1)); return o;
            }
        };
        console.log('[MP] n-gon multiplayer v8 ready - use Multiplayer at the bottom-left to see players.');
    }

    whenReady(() => loadPeer(guard('init', init)));
})();