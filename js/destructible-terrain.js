"use strict";

// Tunable constants for Voronoi destructible walls, debris physics, cracks, regeneration & client perf presets.
const DESTRUCTION_CONFIG = {
    FRAGMENT_CAP: 32,
    MIN_PERSISTENT_SIZE: 36,         // avg dimension >= 36px or area >= 1250px^2 -> persistent lifetime
    MIN_PERSISTENT_AREA: 1250,
    MIN_MOB_DAMAGE_SIZE: 22,         // minimum fragment size capable of dealing mob impact damage
    TINY_COSMETIC_SIZE: 16,          // fragments smaller than this spawn as physics-free cosmetic particles
    TINY_FILTER_SIZE: 20,            // tiny debris excluded from expensive mob/bullet pairs when tinyDebrisFilter is ON
    FRAGMENT_LIFE_MIN_MS: 5500,      // 5.5s min lifetime for small pieces
    FRAGMENT_LIFE_MAX_MS: 10000,     // 10s max lifetime for regular pieces
    LARGE_FRAGMENT_LIFE_MS: 15000,   // 15s lifetime for large persistent fragments
    FRAGMENT_FADE_MS: 1600,          // fade & shrink duration before expiry
    SUBDIVISION_COUNT: 7,            // Voronoi shatter piece count scale
    TILE_BASE_SIZE: 64,
    MIN_SPLIT_SIZE: 88,
    MAX_TILES_PER_BODY: 320,
    MIN_POLY_AREA: 36,
    DAMAGE_TO_RADIUS_SCALE: 1.0,
    SHAKE_STRENGTH: 1.15,
    SHAKE_MAX: 11,
    SHAKE_MAX_FRAMES: 14,
    DEBRIS_DAMAGE_SCALE: 0.048,      // impact damage = mass * speed * scale
    DEBRIS_MIN_HIT_SPEED: 7.5,
    DEBRIS_HIT_COOLDOWN_MS: 380,     // short per-mob cooldown on debris impacts
    FRAME_BUDGET_MS: 2.5,            // ~2-3ms per frame budget for queued Voronoi shatters
    STATIC_SETTLE_MS: 1500,          // resting debris converts to static after 1.5s still
    STATIC_SPEED_EPS: 0.22,
    STATIC_ANGULAR_EPS: 0.025,
    SLEEP_SPEED_EPS: 0.35,
    VERTEX_CAP: 8,                   // convex vertex cap per debris fragment
    REGEN_TOTAL_MS: 32000,           // 32s slow wall regeneration
    PLAYER_REGEN_GUARD_RADIUS: 260,  // pause regeneration if player is inside or near broken wall
    MAX_CRACKS_PER_TILE: 10,
    TINY_PARTICLE_CAP: 85,
    PATTERN_LIBRARY_SIZE: 12,
    CRATER_JITTER: 0.24,
    DEBRIS_COLLISION_GROUP: -99,     // negative Matter group prevents debris-on-debris O(N^2) collisions
    MATERIALS: {
        thin:   { label: "thin",   maxDim: 56,   hpMult: 0.62 },
        medium: { label: "medium", maxDim: 160,  hpMult: 1.0 },
        thick:  { label: "thick",  maxDim: 9999, hpMult: 1.75 },
    },
    QUALITY_PRESETS: {
        low:    { subdivisionScale: 0.58, fragmentCap: 18, particleCap: 45 },
        medium: { subdivisionScale: 1.0,  fragmentCap: 32, particleCap: 85 },
        high:   { subdivisionScale: 1.45, fragmentCap: 50, particleCap: 140 },
    },
    PERF_DEFAULTS: {
        preset: "medium",
        prebakedPatterns: true,
        batchedRendering: true,
        offscreenCulling: true,
        frameBudgetedFracture: true,
        objectPooling: true,
        geometryCaching: true,
        boundingBoxPrecheck: true,
        staticConversion: true,
        tinyDebrisFilter: true,
        vertexCapConvex: true,
    },
};

// Seamless Voronoi destructible terrain & blocks, cracks, capped debris, and 32s player-guarded regeneration.
const destructibleTerrain = (() => {
    const TILE_SIZE = DESTRUCTION_CONFIG.TILE_BASE_SIZE;
    const MIN_SPLIT_SIZE = DESTRUCTION_CONFIG.MIN_SPLIT_SIZE;
    const MAX_TILES_PER_BODY = DESTRUCTION_CONFIG.MAX_TILES_PER_BODY;
    const REGEN_MS = DESTRUCTION_CONFIG.REGEN_TOTAL_MS;
    const MIN_POLY_AREA = DESTRUCTION_CONFIG.MIN_POLY_AREA;

    const state = {
        active: false,
        enabled: true,
        levelSeq: 0,
        nextTileSeq: 0,
        groups: [],
        tilesById: new Map(),
        brokenById: new Map(),
        damagedTiles: new Set(),
        damagedBlocks: new Set(),
        cachedMinimapLoops: null,
        craterHints: [],
        fractureQueue: [],
        particles: [],
        particlePool: [],
        renderBuckets: new Map(),
        wallGrid: new Map(),
        dynamicMapWalls: [],
        wallGridBuilt: false,
        wallGridMapLen: -1,
        gridStamp: 0,
        debrisRefs: [],
        lastRegenCheckMs: 0,
        listeners: {
            onBreak: null,
            onRestore: null,
            onBlockBreak: null,
        },
        lastCollisionDmgCycle: new WeakMap(),
        mobDebrisCooldown: new WeakMap(),
        patternCursor: 0,
    };

    const WALL_GRID_CELL = 192;
    const WALL_GRID_OFFSET = 32768;

    function wallGridKey(cx, cy) {
        return (cx + WALL_GRID_OFFSET) * 65536 + (cy + WALL_GRID_OFFSET);
    }

    function addWallToGrid(who) {
        if (!who || !who.bounds) return;
        if (!who.isStatic || who.isMover) {
            if (state.dynamicMapWalls.indexOf(who) === -1) state.dynamicMapWalls.push(who);
            return;
        }
        const b = who.bounds;
        const c0 = Math.floor(b.min.x / WALL_GRID_CELL);
        const c1 = Math.floor(b.max.x / WALL_GRID_CELL);
        const r0 = Math.floor(b.min.y / WALL_GRID_CELL);
        const r1 = Math.floor(b.max.y / WALL_GRID_CELL);
        // Guard pathological huge map bounds from creating giant buckets
        if ((c1 - c0 + 1) * (r1 - r0 + 1) > 400) {
            if (state.dynamicMapWalls.indexOf(who) === -1) state.dynamicMapWalls.push(who);
            return;
        }
        for (let cy = r0; cy <= r1; cy++) {
            for (let cx = c0; cx <= c1; cx++) {
                const k = wallGridKey(cx, cy);
                let bucket = state.wallGrid.get(k);
                if (!bucket) {
                    bucket = [];
                    state.wallGrid.set(k, bucket);
                }
                bucket.push(who);
            }
        }
    }

    function removeWallFromGrid(who) {
        if (!who) return;
        const dynIdx = state.dynamicMapWalls.indexOf(who);
        if (dynIdx !== -1) {
            state.dynamicMapWalls.splice(dynIdx, 1);
        }
        if (!who.bounds) return;
        const b = who.bounds;
        const c0 = Math.floor(b.min.x / WALL_GRID_CELL);
        const c1 = Math.floor(b.max.x / WALL_GRID_CELL);
        const r0 = Math.floor(b.min.y / WALL_GRID_CELL);
        const r1 = Math.floor(b.max.y / WALL_GRID_CELL);
        if ((c1 - c0 + 1) * (r1 - r0 + 1) > 400) return;
        for (let cy = r0; cy <= r1; cy++) {
            for (let cx = c0; cx <= c1; cx++) {
                const k = wallGridKey(cx, cy);
                const bucket = state.wallGrid.get(k);
                if (!bucket) continue;
                const idx = bucket.indexOf(who);
                if (idx !== -1) {
                    bucket.splice(idx, 1);
                    if (bucket.length === 0) state.wallGrid.delete(k);
                }
            }
        }
    }

    function rebuildWallGrid() {
        state.wallGrid.clear();
        state.dynamicMapWalls.length = 0;
        if (typeof map === "undefined" || !Array.isArray(map)) {
            state.wallGridBuilt = true;
            state.wallGridMapLen = 0;
            return;
        }
        for (let i = 0; i < map.length; i++) {
            addWallToGrid(map[i]);
        }
        state.wallGridBuilt = true;
        state.wallGridMapLen = map.length;
    }

    function ensureWallGrid() {
        if (typeof map === "undefined" || !Array.isArray(map)) return false;
        if (!state.wallGridBuilt || state.wallGridMapLen !== map.length) {
            rebuildWallGrid();
        }
        return true;
    }

    function queryWallsInAABB(minX, minY, maxX, maxY, tilesOnly = false) {
        if (!ensureWallGrid()) return [];
        const out = [];
        const stamp = ++state.gridStamp;
        const c0 = Math.floor(minX / WALL_GRID_CELL);
        const c1 = Math.floor(maxX / WALL_GRID_CELL);
        const r0 = Math.floor(minY / WALL_GRID_CELL);
        const r1 = Math.floor(maxY / WALL_GRID_CELL);
        for (let cy = r0; cy <= r1; cy++) {
            for (let cx = c0; cx <= c1; cx++) {
                const bucket = state.wallGrid.get(wallGridKey(cx, cy));
                if (!bucket) continue;
                for (let i = 0; i < bucket.length; i++) {
                    const who = bucket[i];
                    if (!who || who._dtGridStamp === stamp) continue;
                    who._dtGridStamp = stamp;
                    if (tilesOnly && !who.tileId) continue;
                    const b = who.bounds;
                    if (b && (b.max.x < minX || b.min.x > maxX || b.max.y < minY || b.min.y > maxY)) continue;
                    out.push(who);
                }
            }
        }
        for (let i = 0; i < state.dynamicMapWalls.length; i++) {
            const who = state.dynamicMapWalls[i];
            if (!who || who._dtGridStamp === stamp) continue;
            who._dtGridStamp = stamp;
            if (tilesOnly && !who.tileId) continue;
            const b = who.bounds;
            if (b && (b.max.x < minX || b.min.x > maxX || b.max.y < minY || b.min.y > maxY)) continue;
            out.push(who);
        }
        return out;
    }

    function pointInPolyVerts(verts, x, y) {
        let inside = false;
        for (let i = 0, j = verts.length - 1; i < verts.length; j = i++) {
            const xi = verts[i].x, yi = verts[i].y;
            const xj = verts[j].x, yj = verts[j].y;
            if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-9) + xi)) {
                inside = !inside;
            }
        }
        return inside;
    }

    function hasWallAtPoint(x, y) {
        if (!ensureWallGrid()) return false;
        const bucket = state.wallGrid.get(wallGridKey(Math.floor(x / WALL_GRID_CELL), Math.floor(y / WALL_GRID_CELL)));
        if (bucket) {
            for (let i = 0; i < bucket.length; i++) {
                const who = bucket[i];
                if (!who || !who.bounds) continue;
                const b = who.bounds;
                if (x < b.min.x || x > b.max.x || y < b.min.y || y > b.max.y) continue;
                if (who.vertices && who.vertices.length >= 3 && pointInPolyVerts(who.vertices, x, y)) return true;
            }
        }
        for (let i = 0; i < state.dynamicMapWalls.length; i++) {
            const who = state.dynamicMapWalls[i];
            if (!who || !who.bounds) continue;
            const b = who.bounds;
            if (x < b.min.x || x > b.max.x || y < b.min.y || y > b.max.y) continue;
            if (who.vertices && who.vertices.length >= 3 && pointInPolyVerts(who.vertices, x, y)) return true;
        }
        return false;
    }

    function queryWallsRay(from, to) {
        if (!from || !to) return [];
        const minX = Math.min(from.x, to.x) - 4;
        const maxX = Math.max(from.x, to.x) + 4;
        const minY = Math.min(from.y, to.y) - 4;
        const maxY = Math.max(from.y, to.y) + 4;
        const candidates = queryWallsInAABB(minX, minY, maxX, maxY, false);
        if (!candidates.length || typeof Matter === "undefined" || !Matter.Query || typeof Matter.Query.ray !== "function") {
            return [];
        }
        return Matter.Query.ray(candidates, from, to);
    }

    function nowMs() {
        return Date.now();
    }

    function hiResNow() {
        return (typeof performance !== "undefined" && typeof performance.now === "function") ? performance.now() : Date.now();
    }

    function getPerfConfig() {
        const defs = DESTRUCTION_CONFIG.PERF_DEFAULTS;
        const ls = (typeof localSettings !== "undefined" && localSettings) ? localSettings.destructionPerf : null;
        if (!ls || typeof ls !== "object") return defs;
        const presetKey = (ls.preset && DESTRUCTION_CONFIG.QUALITY_PRESETS[ls.preset]) ? ls.preset : defs.preset;
        return {
            preset: presetKey,
            prebakedPatterns: ls.prebakedPatterns !== false,
            batchedRendering: ls.batchedRendering !== false,
            offscreenCulling: ls.offscreenCulling !== false,
            frameBudgetedFracture: ls.frameBudgetedFracture !== false,
            objectPooling: ls.objectPooling !== false,
            geometryCaching: ls.geometryCaching !== false,
            boundingBoxPrecheck: ls.boundingBoxPrecheck !== false,
            staticConversion: ls.staticConversion !== false,
            tinyDebrisFilter: ls.tinyDebrisFilter !== false,
            vertexCapConvex: ls.vertexCapConvex !== false,
        };
    }

    function getActivePreset(perf) {
        const key = (perf && perf.preset && DESTRUCTION_CONFIG.QUALITY_PRESETS[perf.preset]) ? perf.preset : "medium";
        return DESTRUCTION_CONFIG.QUALITY_PRESETS[key];
    }

    function isTerrainEnabled() {
        if (!state.enabled) return false;
        if (typeof simulation !== "undefined" && simulation.onTitlePage) return false;
        if (typeof level !== "undefined" && level.disableDestruction) return false;
        if (typeof window !== "undefined" && window.ngonMods && window.ngonMods.byId && window.ngonMods.byId.destructible_walls) {
            if (!window.ngonMods.byId.destructible_walls.on) return false;
        }
        if (typeof window !== "undefined" && window.ngonMP && window.ngonMP.S && window.ngonMP.S.inGame && !window.ngonMP.S.solo) {
            const ms = (window.ngonMPModes && typeof window.ngonMPModes.getSettings === "function")
                ? window.ngonMPModes.getSettings()
                : (window.ngonMP.S.room && window.ngonMP.S.room.settings);
            if (ms && ms.destructibleTerrain === false) return false;
        }
        return true;
    }

    function mulberry32(seed) {
        let a = seed >>> 0;
        return function () {
            a |= 0;
            a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function hash2D(x, y) {
        let h = Math.imul(Math.round(x * 13.37), 374761393) + Math.imul(Math.round(y * 17.71), 668265263);
        h = (h ^ (h >>> 13)) >>> 0;
        h = Math.imul(h, 1274126177) >>> 0;
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }

    function cloneVerts(verts) {
        const out = new Array(verts.length);
        for (let i = 0; i < verts.length; i++) {
            out[i] = { x: verts[i].x, y: verts[i].y };
        }
        return out;
    }

    function polyArea(verts) {
        let sum = 0;
        for (let i = 0; i < verts.length; i++) {
            const a = verts[i];
            const b = verts[(i + 1) % verts.length];
            sum += a.x * b.y - b.x * a.y;
        }
        return Math.abs(sum) * 0.5;
    }

    function polyStats(verts) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        let area2 = 0, cx = 0, cy = 0;
        const n = verts.length;
        for (let i = 0; i < n; i++) {
            const a = verts[i];
            const b = verts[(i + 1) % n];
            if (a.x < minX) minX = a.x;
            if (a.x > maxX) maxX = a.x;
            if (a.y < minY) minY = a.y;
            if (a.y > maxY) maxY = a.y;
            const cross = a.x * b.y - b.x * a.y;
            area2 += cross;
            cx += (a.x + b.x) * cross;
            cy += (a.y + b.y) * cross;
        }
        const area = Math.abs(area2) * 0.5;
        if (Math.abs(area2) > 1e-6) {
            cx /= (3 * area2);
            cy /= (3 * area2);
        } else {
            cx = (minX + maxX) * 0.5;
            cy = (minY + maxY) * 0.5;
        }
        const w = Math.max(1, maxX - minX);
        const h = Math.max(1, maxY - minY);
        const avgSize = (w + h) * 0.5;
        return {
            bounds: { min: { x: minX, y: minY }, max: { x: maxX, y: maxY } },
            centroid: { x: cx, y: cy },
            area,
            w,
            h,
            avgSize,
        };
    }

    function convexHull(pts) {
        if (!pts || pts.length <= 3) return pts ? cloneVerts(pts) : [];
        const sorted = pts.slice().sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));
        const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
        const lower = [];
        for (let i = 0; i < sorted.length; i++) {
            while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], sorted[i]) <= 0) {
                lower.pop();
            }
            lower.push(sorted[i]);
        }
        const upper = [];
        for (let i = sorted.length - 1; i >= 0; i--) {
            while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], sorted[i]) <= 0) {
                upper.pop();
            }
            upper.push(sorted[i]);
        }
        upper.pop();
        lower.pop();
        return lower.concat(upper);
    }

    function capConvexVerts(verts, cap = DESTRUCTION_CONFIG.VERTEX_CAP) {
        let hull = convexHull(verts);
        if (hull.length <= cap) return hull;
        // Iteratively remove vertex forming smallest triangle area until length <= cap
        while (hull.length > cap && hull.length > 3) {
            let minIdx = 0;
            let minArea = Infinity;
            const n = hull.length;
            for (let i = 0; i < n; i++) {
                const a = hull[(i - 1 + n) % n];
                const b = hull[i];
                const c = hull[(i + 1) % n];
                const tri = Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y));
                if (tri < minArea) {
                    minArea = tri;
                    minIdx = i;
                }
            }
            hull.splice(minIdx, 1);
        }
        return hull;
    }

    // Sutherland-Hodgman clip of convex polygon against axis-aligned box [minX, maxX] x [minY, maxY]
    function clipPolyToBox(verts, minX, minY, maxX, maxY) {
        let poly = verts;
        const clipEdge = (pts, insideFn, intersectFn) => {
            if (!pts.length) return [];
            const out = [];
            let prev = pts[pts.length - 1];
            let prevIn = insideFn(prev);
            for (let i = 0; i < pts.length; i++) {
                const curr = pts[i];
                const currIn = insideFn(curr);
                if (currIn) {
                    if (!prevIn) out.push(intersectFn(prev, curr));
                    out.push(curr);
                } else if (prevIn) {
                    out.push(intersectFn(prev, curr));
                }
                prev = curr;
                prevIn = currIn;
            }
            return out;
        };
        const lerpX = (a, b, x) => {
            const dx = b.x - a.x;
            const t = Math.abs(dx) < 1e-9 ? 0 : (x - a.x) / dx;
            return { x, y: a.y + t * (b.y - a.y) };
        };
        const lerpY = (a, b, y) => {
            const dy = b.y - a.y;
            const t = Math.abs(dy) < 1e-9 ? 0 : (y - a.y) / dy;
            return { x: a.x + t * (b.x - a.x), y };
        };
        poly = clipEdge(poly, p => p.x >= minX, (a, b) => lerpX(a, b, minX));
        poly = clipEdge(poly, p => p.x <= maxX, (a, b) => lerpX(a, b, maxX));
        poly = clipEdge(poly, p => p.y >= minY, (a, b) => lerpY(a, b, minY));
        poly = clipEdge(poly, p => p.y <= maxY, (a, b) => lerpY(a, b, maxY));
        // Deduplicate near-identical consecutive vertices
        const clean = [];
        for (let i = 0; i < poly.length; i++) {
            const p = poly[i];
            const prev = clean.length ? clean[clean.length - 1] : null;
            if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 0.25) clean.push(p);
        }
        if (clean.length > 1 && Math.hypot(clean[0].x - clean[clean.length - 1].x, clean[0].y - clean[clean.length - 1].y) <= 0.25) {
            clean.pop();
        }
        return clean;
    }

    function clipConvexByHalfPlane(poly, px, py, nx, ny) {
        if (!poly || poly.length < 3) return [];
        const out = [];
        let prev = poly[poly.length - 1];
        let prevDot = (prev.x - px) * nx + (prev.y - py) * ny;
        let prevIn = prevDot <= 1e-6;
        for (let i = 0; i < poly.length; i++) {
            const curr = poly[i];
            const currDot = (curr.x - px) * nx + (curr.y - py) * ny;
            const currIn = currDot <= 1e-6;
            if (currIn !== prevIn) {
                const denom = prevDot - currDot;
                const t = Math.abs(denom) < 1e-9 ? 0.5 : prevDot / denom;
                out.push({
                    x: prev.x + t * (curr.x - prev.x),
                    y: prev.y + t * (curr.y - prev.y),
                });
            }
            if (currIn) out.push(curr);
            prev = curr;
            prevDot = currDot;
            prevIn = currIn;
        }
        return out;
    }

    function generateVoronoiCells(siteCount, rng) {
        const n = Math.max(2, Math.min(18, Math.round(siteCount)));
        const sites = [];
        for (let i = 0; i < n; i++) {
            // Stratified placement in [-0.88, 0.88] for balanced irregular Voronoi shards
            const angle = (i / n) * Math.PI * 2 + (rng() - 0.5) * 0.7;
            const rad = 0.2 + rng() * 0.64;
            sites.push({
                x: Math.max(-0.9, Math.min(0.9, Math.cos(angle) * rad + (rng() - 0.5) * 0.25)),
                y: Math.max(-0.9, Math.min(0.9, Math.sin(angle) * rad + (rng() - 0.5) * 0.25)),
            });
        }
        const unitBox = [
            { x: -1, y: -1 },
            { x: 1, y: -1 },
            { x: 1, y: 1 },
            { x: -1, y: 1 },
        ];
        const cells = [];
        for (let i = 0; i < n; i++) {
            let cell = unitBox;
            const si = sites[i];
            for (let j = 0; j < n; j++) {
                if (i === j) continue;
                const sj = sites[j];
                const mx = (si.x + sj.x) * 0.5;
                const my = (si.y + sj.y) * 0.5;
                const nx = sj.x - si.x;
                const ny = sj.y - si.y;
                cell = clipConvexByHalfPlane(cell, mx, my, nx, ny);
                if (cell.length < 3) break;
            }
            if (cell.length >= 3 && polyArea(cell) > 0.015) {
                const stats = polyStats(cell);
                cells.push({
                    verts: cell,
                    centroid: stats.centroid,
                    area: stats.area,
                });
            }
        }
        return cells;
    }

    function prebakeVoronoiPatterns() {
        const lib = [];
        const baseCount = DESTRUCTION_CONFIG.SUBDIVISION_COUNT;
        for (let p = 0; p < DESTRUCTION_CONFIG.PATTERN_LIBRARY_SIZE; p++) {
            const rng = mulberry32(0x9E3779B9 ^ (p * 2654435761));
            const low = generateVoronoiCells(Math.max(3, Math.round(baseCount * 0.58)), rng);
            const med = generateVoronoiCells(baseCount + 1, rng);
            const high = generateVoronoiCells(Math.round(baseCount * 1.55), rng);
            lib.push({ low, medium: med, high });
        }
        return lib;
    }

    const PREBAKED_PATTERNS = prebakeVoronoiPatterns();

    function isAxisAlignedRect(bodyObj) {
        if (!bodyObj || !bodyObj.vertices || bodyObj.vertices.length !== 4) return false;
        if (bodyObj.parts && bodyObj.parts.length > 1) return false;
        const bnd = bodyObj.bounds;
        const eps = 0.75;
        for (let i = 0; i < 4; i++) {
            const v = bodyObj.vertices[i];
            const onX = Math.abs(v.x - bnd.min.x) <= eps || Math.abs(v.x - bnd.max.x) <= eps;
            const onY = Math.abs(v.y - bnd.min.y) <= eps || Math.abs(v.y - bnd.max.y) <= eps;
            if (!onX || !onY) return false;
        }
        return true;
    }

    function computeMaterial(parentW, parentH) {
        const thickness = Math.min(Math.max(4, parentW), Math.max(4, parentH));
        const mats = DESTRUCTION_CONFIG.MATERIALS;
        if (thickness <= mats.thin.maxDim) return "thin";
        if (thickness <= mats.medium.maxDim) return "medium";
        return "thick";
    }

    function computeTileHp(w, h, material = "medium") {
        const area = Math.max(100, w * h);
        const mult = (DESTRUCTION_CONFIG.MATERIALS[material] && DESTRUCTION_CONFIG.MATERIALS[material].hpMult) || 1.0;
        return (2.8 + Math.min(4.8, Math.sqrt(area) * 0.032)) * mult;
    }

    function shouldSkipBody(who) {
        if (!who || who._terrainProcessed) return true;
        if (who.isRay || who.isNoBreak || who.isDoorMap || who.isMover || who.isSensor) return true;
        if (who.isStagingPedestal || who.isReadyGate || who.isLobbyWall) return true;
        if (typeof who.openClose === "function") return true;
        if (who.collisionMask !== undefined) return true;
        if (who.isOutOfMap) return true;
        return false;
    }

    function makeSubRectTile(x0, y0, x1, y1, proto, group, col, row, material) {
        const w = Math.max(4, x1 - x0);
        const h = Math.max(4, y1 - y0);
        const cx = (x0 + x1) * 0.5;
        const cy = (y0 + y1) * 0.5;
        const tile = Bodies.rectangle(cx, cy, w, h, {
            friction: proto.friction ?? 0.5,
            frictionStatic: proto.frictionStatic ?? 0.5,
            restitution: proto.restitution ?? 0,
            isStatic: true,
        });
        tile.collisionFilter.category = cat.map;
        tile.collisionFilter.mask = proto.collisionFilter?.mask ?? (cat.player | cat.map | cat.body | cat.bullet | cat.powerUp | cat.mob | cat.mobBullet);
        Matter.Body.setStatic(tile, true);
        tile._terrainProcessed = true;
        tile.tileId = "T_" + (++state.nextTileSeq);
        tile._group = group;
        tile._col = col;
        tile._row = row;
        tile._tileX0 = x0;
        tile._tileY0 = y0;
        tile._tileW = w;
        tile._tileH = h;
        tile._material = material;
        tile._maxHp = computeTileHp(w, h, material);
        tile._hp = tile._maxHp;
        tile._cracks = null;
        state.tilesById.set(tile.tileId, tile);
        return tile;
    }

    function makeSubPolyTile(verts, proto, group, material) {
        if (!verts || verts.length < 3 || polyArea(verts) < MIN_POLY_AREA) return null;
        let cx = 0, cy = 0;
        for (let i = 0; i < verts.length; i++) {
            cx += verts[i].x;
            cy += verts[i].y;
        }
        cx /= verts.length;
        cy /= verts.length;
        const tile = Matter.Bodies.fromVertices(cx, cy, verts, {
            friction: proto.friction ?? 0.5,
            frictionStatic: proto.frictionStatic ?? 0.5,
            restitution: proto.restitution ?? 0,
            isStatic: true,
        });
        if (!tile) return null;
        tile.collisionFilter.category = cat.map;
        tile.collisionFilter.mask = proto.collisionFilter?.mask ?? (cat.player | cat.map | cat.body | cat.bullet | cat.powerUp | cat.mob | cat.mobBullet);
        Matter.Body.setStatic(tile, true);
        tile._terrainProcessed = true;
        tile.tileId = "T_" + (++state.nextTileSeq);
        tile._group = group;
        tile._tileW = Math.max(8, tile.bounds.max.x - tile.bounds.min.x);
        tile._tileH = Math.max(8, tile.bounds.max.y - tile.bounds.min.y);
        tile._material = material;
        tile._maxHp = computeTileHp(tile._tileW, tile._tileH, material);
        tile._hp = tile._maxHp;
        tile._cracks = null;
        tile._origVerts = cloneVerts(tile.vertices);
        tile._gridVerts = cloneVerts(verts);
        state.tilesById.set(tile.tileId, tile);
        return tile;
    }

    function subdivideBody(who, outTiles) {
        if (shouldSkipBody(who)) {
            if (who) who._terrainProcessed = true;
            outTiles.push(who);
            return false;
        }
        const bnd = who.bounds;
        const w = Math.max(1, bnd.max.x - bnd.min.x);
        const h = Math.max(1, bnd.max.y - bnd.min.y);
        const material = computeMaterial(w, h);
        const isRect = isAxisAlignedRect(who);

        if (isRect) {
            let step = TILE_SIZE;
            const estCols = w > MIN_SPLIT_SIZE ? Math.max(1, Math.round(w / step)) : 1;
            const estRows = h > MIN_SPLIT_SIZE ? Math.max(1, Math.round(h / step)) : 1;
            if (estCols * estRows > MAX_TILES_PER_BODY) {
                step = Math.max(TILE_SIZE, Math.ceil(Math.sqrt((w * h) / MAX_TILES_PER_BODY)));
            }
            const cols = w > MIN_SPLIT_SIZE ? Math.max(1, Math.round(w / step)) : 1;
            const rows = h > MIN_SPLIT_SIZE ? Math.max(1, Math.round(h / step)) : 1;
            const xs = new Float64Array(cols + 1);
            const ys = new Float64Array(rows + 1);
            for (let c = 0; c <= cols; c++) xs[c] = c === cols ? bnd.max.x : bnd.min.x + (w * c) / cols;
            for (let r = 0; r <= rows; r++) ys[r] = r === rows ? bnd.max.y : bnd.min.y + (h * r) / rows;
            const group = {
                id: state.groups.length,
                kind: "rect",
                material,
                cols,
                rows,
                xs,
                ys,
                alive: new Uint8Array(cols * rows),
                brokenCount: 0,
            };
            group.alive.fill(1);
            state.groups.push(group);
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    const tile = makeSubRectTile(xs[c], ys[r], xs[c + 1], ys[r + 1], who, group, c, r, material);
                    outTiles.push(tile);
                }
            }
            return true;
        }

        // Convex / arbitrary polygon wall
        if (who.parts && who.parts.length === 1 && who.vertices && who.vertices.length >= 3) {
            const origVerts = cloneVerts(who.vertices);
            const group = {
                id: state.groups.length,
                kind: "poly",
                material,
                origVerts,
                tiles: [],
                brokenCount: 0,
            };
            if (w > MIN_SPLIT_SIZE || h > MIN_SPLIT_SIZE) {
                let step = TILE_SIZE;
                const estCols = w > MIN_SPLIT_SIZE ? Math.max(1, Math.round(w / step)) : 1;
                const estRows = h > MIN_SPLIT_SIZE ? Math.max(1, Math.round(h / step)) : 1;
                if (estCols * estRows > MAX_TILES_PER_BODY) {
                    step = Math.max(TILE_SIZE, Math.ceil(Math.sqrt((w * h) / MAX_TILES_PER_BODY)));
                }
                const cols = w > MIN_SPLIT_SIZE ? Math.max(1, Math.round(w / step)) : 1;
                const rows = h > MIN_SPLIT_SIZE ? Math.max(1, Math.round(h / step)) : 1;
                const xs = new Float64Array(cols + 1);
                const ys = new Float64Array(rows + 1);
                for (let c = 0; c <= cols; c++) xs[c] = c === cols ? bnd.max.x : bnd.min.x + (w * c) / cols;
                for (let r = 0; r <= rows; r++) ys[r] = r === rows ? bnd.max.y : bnd.min.y + (h * r) / rows;
                const pieces = [];
                for (let r = 0; r < rows; r++) {
                    const y0 = ys[r];
                    const y1 = ys[r + 1];
                    for (let c = 0; c < cols; c++) {
                        const x0 = xs[c];
                        const x1 = xs[c + 1];
                        const clipped = clipPolyToBox(origVerts, x0, y0, x1, y1);
                        if (clipped.length >= 3 && polyArea(clipped) >= MIN_POLY_AREA) {
                            const tile = makeSubPolyTile(clipped, who, group, material);
                            if (tile) pieces.push(tile);
                        }
                    }
                }
                if (pieces.length > 0) {
                    group.tiles = pieces;
                    state.groups.push(group);
                    for (let i = 0; i < pieces.length; i++) outTiles.push(pieces[i]);
                    return true;
                }
            }
            // Small polygon or fallback single piece
            who._terrainProcessed = true;
            who.tileId = "T_" + (++state.nextTileSeq);
            who._group = group;
            who._tileW = w;
            who._tileH = h;
            who._material = material;
            who._maxHp = computeTileHp(w, h, material);
            who._hp = who._maxHp;
            who._cracks = null;
            who._origVerts = origVerts;
            group.tiles = [who];
            state.groups.push(group);
            state.tilesById.set(who.tileId, who);
            outTiles.push(who);
            return false;
        }

        // Compound bodies or unhandled shapes stay intact as a single destructible tile
        who._terrainProcessed = true;
        who.tileId = "T_" + (++state.nextTileSeq);
        who._tileW = w;
        who._tileH = h;
        who._material = material;
        who._maxHp = computeTileHp(w, h, material) * 1.3;
        who._hp = who._maxHp;
        who._cracks = null;
        state.tilesById.set(who.tileId, who);
        outTiles.push(who);
        return false;
    }

    function clearDebrisBodies() {
        if (typeof body === "undefined") return;
        for (let i = body.length - 1; i >= 0; i--) {
            const bd = body[i];
            if (bd && bd.isDestructibleDebris) {
                if (typeof m !== "undefined" && m.holdingTarget === bd && typeof m.drop === "function") m.drop();
                if (typeof Composite !== "undefined" && typeof engine !== "undefined") {
                    Composite.remove(engine.world, bd);
                }
                body.splice(i, 1);
            }
        }
    }

    function reset(restoreBroken = false) {
        if (restoreBroken && state.brokenById.size > 0) {
            const ids = Array.from(state.brokenById.keys());
            for (let i = 0; i < ids.length; i++) {
                restoreTile(ids[i], { fromNetwork: true });
            }
        }
        state.active = false;
        state.levelSeq++;
        state.nextTileSeq = 0;
        state.groups = [];
        state.tilesById.clear();
        state.brokenById.clear();
        state.damagedTiles.clear();
        state.damagedBlocks.clear();
        state.cachedMinimapLoops = null;
        state.craterHints = [];
        state.fractureQueue = [];
        state.particles = [];
        state.renderBuckets.clear();
        state.wallGrid.clear();
        state.dynamicMapWalls.length = 0;
        state.wallGridBuilt = false;
        state.wallGridMapLen = -1;
        state.debrisRefs = [];
        state.lastRegenCheckMs = 0;
        clearDebrisBodies();
    }

    function initLevel() {
        reset(false);
        if (!isTerrainEnabled()) return;
        state.active = true;
        subdivideNewMapBodies();
    }

    function subdivideNewMapBodies() {
        if (!state.active || typeof map === "undefined" || !Array.isArray(map)) return;
        let changed = false;
        const rebuilt = [];
        for (let i = 0; i < map.length; i++) {
            const who = map[i];
            if (!who) continue;
            if (who._terrainProcessed) {
                rebuilt.push(who);
                continue;
            }
            const beforeLen = rebuilt.length;
            const replaced = subdivideBody(who, rebuilt);
            if (replaced) {
                changed = true;
                Matter.Composite.remove(engine.world, who);
                for (let k = beforeLen; k < rebuilt.length; k++) {
                    Matter.Composite.add(engine.world, rebuilt[k]);
                }
            } else {
                if (typeof Composite !== "undefined" && typeof engine !== "undefined" && !Composite.allBodies(engine.world).includes(rebuilt[beforeLen])) {
                    Matter.Composite.add(engine.world, rebuilt[beforeLen]);
                }
            }
        }
        if (changed) {
            map.length = 0;
            for (let i = 0; i < rebuilt.length; i++) map.push(rebuilt[i]);
            if (typeof simulation !== "undefined" && simulation.draw) {
                simulation.draw.requestMapPathRebuild();
            }
        }
        rebuildWallGrid();
    }

    // Directed orthogonal boundary loop tracer on a boolean grid so adjacent intact sub-blocks
    // render as ONE unified seamless polygon with zero hairline seams or interior borders.
    // Preserved clean for mp-core.test.mjs; jagged craters are applied during map path drawing when cells are broken.
    function traceRectGroupLoops(group) {
        const { cols, rows, xs, ys, alive, brokenCount } = group;
        const total = cols * rows;
        if (brokenCount >= total) return [];
        if (brokenCount === 0) {
            return [[
                { x: xs[0], y: ys[0], exposed: false },
                { x: xs[cols], y: ys[0], exposed: false },
                { x: xs[cols], y: ys[rows], exposed: false },
                { x: xs[0], y: ys[rows], exposed: false },
            ]];
        }
        const stride = cols + 1;
        const adj = new Map();
        const addEdge = (x0, y0, x1, y1, exposed) => {
            const k0 = y0 * stride + x0;
            const k1 = y1 * stride + x1;
            let list = adj.get(k0);
            const item = { k: k1, exp: exposed };
            if (!list) {
                adj.set(k0, [item]);
            } else {
                list.push(item);
            }
        };
        for (let r = 0; r < rows; r++) {
            const rowOff = r * cols;
            for (let c = 0; c < cols; c++) {
                if (!alive[rowOff + c]) continue;
                if (r === 0 || !alive[(r - 1) * cols + c]) addEdge(c, r, c + 1, r, r > 0);
                if (c === cols - 1 || !alive[rowOff + c + 1]) addEdge(c + 1, r, c + 1, r + 1, c < cols - 1);
                if (r === rows - 1 || !alive[(r + 1) * cols + c]) addEdge(c + 1, r + 1, c, r + 1, r < rows - 1);
                if (c === 0 || !alive[rowOff + c - 1]) addEdge(c, r + 1, c, r, c > 0);
            }
        }

        const loops = [];
        while (adj.size > 0) {
            const startKey = adj.keys().next().value;
            const startList = adj.get(startKey);
            let curr = startKey;
            const firstEdge = startList.pop();
            let next = firstEdge.k;
            let currExp = firstEdge.exp;
            if (startList.length === 0) adj.delete(startKey);

            let cx = curr % stride;
            let cy = (curr - cx) / stride;
            let nx = next % stride;
            let ny = (next - nx) / stride;
            let dx = nx - cx;
            let dy = ny - cy;
            const loop = [{ x: xs[cx], y: ys[cy], exposed: currExp }];

            let safety = 0;
            const maxSteps = (cols + rows) * 8 + 64;
            while (next !== startKey && safety++ < maxSteps) {
                const list = adj.get(next);
                if (!list || list.length === 0) break;
                let pickIdx = 0;
                if (list.length > 1) {
                    let bestScore = -99;
                    const px = next % stride;
                    const py = (next - px) / stride;
                    for (let i = 0; i < list.length; i++) {
                        const cand = list[i].k;
                        const tx = (cand % stride) - px;
                        const ty = ((cand - (cand % stride)) / stride) - py;
                        const cross = dx * ty - dy * tx;
                        const dot = dx * tx + dy * ty;
                        const score = cross < 0 ? 3 : (dot > 0 ? 2 : 1);
                        if (score > bestScore) {
                            bestScore = score;
                            pickIdx = i;
                        }
                    }
                }
                const afterItem = list[pickIdx];
                const after = afterItem.k;
                const afterExp = afterItem.exp;
                list.splice(pickIdx, 1);
                if (list.length === 0) adj.delete(next);

                const px = next % stride;
                const py = (next - px) / stride;
                const ax = after % stride;
                const ay = (after - ax) / stride;
                const ndx = ax - px;
                const ndy = ay - py;
                if (ndx !== dx || ndy !== dy || afterExp !== currExp) {
                    loop.push({ x: xs[px], y: ys[py], exposed: afterExp });
                    dx = ndx;
                    dy = ndy;
                    currExp = afterExp;
                }
                next = after;
            }
            if (loop.length >= 3) loops.push(loop);
        }
        return loops;
    }

    function appendRectGroupLoops(path, group) {
        const loops = traceRectGroupLoops(group);
        for (let l = 0; l < loops.length; l++) {
            const loop = loops[l];
            path.moveTo(loop[0].x, loop[0].y);
            for (let i = 1; i < loop.length; i++) {
                path.lineTo(loop[i].x, loop[i].y);
            }
            path.closePath();
        }
    }

    function appendJitteredLoop(path, loop, jitterAmt) {
        const n = loop.length;
        if (n < 3) return;
        path.moveTo(loop[0].x, loop[0].y);
        for (let i = 0; i < n; i++) {
            const a = loop[i];
            const b = loop[(i + 1) % n];
            if (a.exposed && jitterAmt > 0) {
                const ex = b.x - a.x;
                const ey = b.y - a.y;
                const len = Math.hypot(ex, ey);
                if (len > 14) {
                    const segs = Math.max(2, Math.min(5, Math.floor(len / 20)));
                    const nx = -ey / len;
                    const ny = ex / len;
                    const maxJ = Math.min(13, len * jitterAmt);
                    for (let s = 1; s < segs; s++) {
                        const t = s / segs;
                        const mx = a.x + ex * t;
                        const my = a.y + ey * t;
                        const j = (hash2D(mx, my) - 0.5) * 2 * maxJ;
                        path.lineTo(mx + nx * j, my + ny * j);
                    }
                }
            }
            path.lineTo(b.x, b.y);
        }
        path.closePath();
    }

    // Trace outer boundary loops for poly groups by cancelling opposite shared interior half-edges
    function tracePolyGroupLoops(group) {
        if (!group || !group.tiles || group.tiles.length === 0) return [];
        const ptKey = (p) => `${Math.round(p.x * 10)},${Math.round(p.y * 10)}`;
        const edgeBuckets = new Map();
        for (let i = 0; i < group.tiles.length; i++) {
            const t = group.tiles[i];
            if (!t || state.brokenById.has(t.tileId)) continue;
            const v = t._gridVerts || t._origVerts || t.vertices;
            if (!v || v.length < 3) continue;
            // Ensure consistent CCW orientation before cancelling shared half-edges
            let sArea = 0;
            for (let k = 0; k < v.length; k++) {
                const a = v[k];
                const b = v[(k + 1) % v.length];
                sArea += a.x * b.y - b.x * a.y;
            }
            const len = v.length;
            for (let k = 0; k < len; k++) {
                const a = sArea >= 0 ? v[k] : v[len - 1 - k];
                const b = sArea >= 0 ? v[(k + 1) % len] : v[len - 1 - ((k + 1) % len)];
                const ka = ptKey(a);
                const kb = ptKey(b);
                if (ka === kb) continue;
                const revKey = `${kb}|${ka}`;
                const revList = edgeBuckets.get(revKey);
                if (revList && revList.length > 0) {
                    revList.pop();
                    if (revList.length === 0) edgeBuckets.delete(revKey);
                } else {
                    const fwdKey = `${ka}|${kb}`;
                    let fwdList = edgeBuckets.get(fwdKey);
                    if (!fwdList) {
                        fwdList = [];
                        edgeBuckets.set(fwdKey, fwdList);
                    }
                    fwdList.push({ a, b, ka, kb });
                }
            }
        }
        if (edgeBuckets.size === 0) return [];
        const adj = new Map();
        for (const list of edgeBuckets.values()) {
            for (let i = 0; i < list.length; i++) {
                const e = list[i];
                let out = adj.get(e.ka);
                if (!out) {
                    out = [];
                    adj.set(e.ka, out);
                }
                out.push(e);
            }
        }
        const loops = [];
        while (adj.size > 0) {
            const startKey = adj.keys().next().value;
            const firstOut = adj.get(startKey);
            const first = firstOut.pop();
            if (firstOut.length === 0) adj.delete(startKey);
            const loop = [{ x: first.a.x, y: first.a.y, exposed: true }];
            let currKey = first.kb;
            let safety = 0;
            const maxSteps = edgeBuckets.size * 2 + 16;
            while (currKey !== startKey && safety++ < maxSteps) {
                const nextList = adj.get(currKey);
                if (!nextList || nextList.length === 0) break;
                const seg = nextList.pop();
                if (nextList.length === 0) adj.delete(currKey);
                loop.push({ x: seg.a.x, y: seg.a.y, exposed: true });
                currKey = seg.kb;
            }
            if (loop.length >= 3) loops.push(loop);
        }
        return loops;
    }

    function appendGroupLoopsToPath(path, group) {
        if (!group._cachedLoops) return;
        const loops = group._cachedLoops;
        if (group.kind === "rect") {
            if (group.brokenCount === 0) {
                for (let l = 0; l < loops.length; l++) {
                    const loop = loops[l];
                    path.moveTo(loop[0].x, loop[0].y);
                    for (let i = 1; i < loop.length; i++) path.lineTo(loop[i].x, loop[i].y);
                    path.closePath();
                }
            } else {
                const jitterAmt = DESTRUCTION_CONFIG.CRATER_JITTER;
                for (let l = 0; l < loops.length; l++) {
                    appendJitteredLoop(path, loops[l], jitterAmt);
                }
            }
        } else {
            for (let l = 0; l < loops.length; l++) {
                const loop = loops[l];
                if (!loop || loop.length < 3) continue;
                path.moveTo(loop[0].x, loop[0].y);
                for (let i = 1; i < loop.length; i++) path.lineTo(loop[i].x, loop[i].y);
                path.closePath();
            }
        }
    }

    function populateMapPath(path) {
        if (!state.active) return false;
        const canAddPath = typeof Path2D === "function" && path && typeof path.addPath === "function";
        const minimapLoops = [];
        for (let g = 0; g < state.groups.length; g++) {
            const group = state.groups[g];
            const needRebuild = group._pathDirty !== false || !group._cachedLoops || (canAddPath && !group._cachedSubPath);
            if (needRebuild) {
                if (group.kind === "rect") {
                    group._cachedLoops = traceRectGroupLoops(group);
                } else if (group.kind === "poly") {
                    if (group.brokenCount === 0 && group.origVerts) {
                        group._cachedLoops = [group.origVerts];
                    } else {
                        const polyLoops = tracePolyGroupLoops(group);
                        if (polyLoops.length > 0) {
                            group._cachedLoops = polyLoops;
                        } else if (group.tiles) {
                            const fallbackLoops = [];
                            for (let i = 0; i < group.tiles.length; i++) {
                                const t = group.tiles[i];
                                if (state.brokenById.has(t.tileId)) continue;
                                fallbackLoops.push(t._origVerts || t.vertices);
                            }
                            group._cachedLoops = fallbackLoops;
                        } else {
                            group._cachedLoops = [];
                        }
                    }
                } else {
                    group._cachedLoops = [];
                }
                if (canAddPath) {
                    const sub = new Path2D();
                    appendGroupLoopsToPath(sub, group);
                    group._cachedSubPath = sub;
                } else {
                    group._cachedSubPath = null;
                }
                group._pathDirty = false;
            }
            const loops = group._cachedLoops;
            for (let l = 0; l < loops.length; l++) {
                minimapLoops.push(loops[l]);
            }
            if (canAddPath && group._cachedSubPath) {
                path.addPath(group._cachedSubPath);
            } else {
                appendGroupLoopsToPath(path, group);
            }
        }
        if (typeof map !== "undefined") {
            for (let i = 0; i < map.length; i++) {
                const who = map[i];
                if (!who || who.isRay || who._group) continue;
                const v = who.vertices;
                if (!v || v.length < 3) continue;
                minimapLoops.push(v);
                path.moveTo(v[0].x, v[0].y);
                for (let j = 1; j < v.length; j++) path.lineTo(v[j].x, v[j].y);
                path.closePath();
            }
        }
        state.cachedMinimapLoops = minimapLoops;
        return true;
    }

    function countDebris() {
        if (typeof body === "undefined") return 0;
        let c = 0;
        for (let i = 0; i < body.length; i++) {
            const bd = body[i];
            if (bd && (bd.isDestructibleDebris || bd.isCorpseDebris)) c++;
        }
        return c;
    }

    // Proactive oldest-first debris eviction so live debris stays under cap without pop/lag spikes
    function trimExcessDebris(cap, targetFloor = null) {
        if (typeof body === "undefined") return;
        const softTarget = targetFloor !== null ? targetFloor : Math.max(6, Math.floor(cap * 0.72));
        let curCount = countDebris();
        if (curCount < cap) return;
        while (curCount > softTarget) {
            let bestIdx = -1;
            let bestBorn = Infinity;
            for (let i = 0; i < body.length; i++) {
                const bd = body[i];
                if (!bd || (!bd.isDestructibleDebris && !bd.isCorpseDebris)) continue;
                const born = bd._debrisBornAt || bd._corpseBornAt || bd._debrisExpireAt || 0;
                if (born < bestBorn) {
                    bestBorn = born;
                    bestIdx = i;
                }
            }
            if (bestIdx === -1) break;
            const target = body[bestIdx];
            if (typeof m !== "undefined" && m.holdingTarget === target && typeof m.drop === "function") m.drop();
            if (typeof Composite !== "undefined" && typeof engine !== "undefined") {
                Composite.remove(engine.world, target);
            }
            const refIdx = state.debrisRefs.indexOf(target);
            if (refIdx !== -1) state.debrisRefs.splice(refIdx, 1);
            body.splice(bestIdx, 1);
            curCount--;
        }
    }

    function spawnCosmeticParticle(x, y, vx, vy, size, colorStr, lifeMs) {
        const perf = getPerfConfig();
        const preset = getActivePreset(perf);
        const cap = Math.min(DESTRUCTION_CONFIG.TINY_PARTICLE_CAP, preset.particleCap);
        if (state.particles.length >= cap) {
            const old = state.particles.shift();
            if (perf.objectPooling && old) state.particlePool.push(old);
        }
        let p = (perf.objectPooling && state.particlePool.length > 0) ? state.particlePool.pop() : {};
        p.x = x;
        p.y = y;
        p.vx = vx;
        p.vy = vy;
        p.size = size;
        p.rot = Math.random() * Math.PI * 2;
        p.vrot = (Math.random() - 0.5) * 0.25;
        p.color = colorStr;
        p.bornAt = nowMs();
        p.lifeMs = lifeMs;
        state.particles.push(p);
    }

    function emitDustBurst(x, y, radius, count, origin, baseColor) {
        for (let i = 0; i < count; i++) {
            const ang = Math.random() * Math.PI * 2;
            const dist = Math.random() * radius * 0.55;
            const px = x + Math.cos(ang) * dist;
            const py = y + Math.sin(ang) * dist;
            let dx = px - (origin ? origin.x : x);
            let dy = py - (origin ? origin.y : y);
            const d = Math.hypot(dx, dy) || 1;
            dx /= d;
            dy /= d;
            const spd = 1.2 + Math.random() * 3.0;
            const sz = 2.0 + Math.random() * 2.8;
            const shade = i % 3 === 0 ? "rgba(85, 92, 102, 0.72)" : (i % 3 === 1 ? "rgba(128, 134, 144, 0.65)" : (baseColor || "rgba(102, 108, 118, 0.68)"));
            const vx = dx * (spd * 0.55) + (Math.random() - 0.5) * 1.4;
            const vy = Math.max(-1.1, dy * (spd * 0.45) + 0.55 + Math.random() * 1.4);
            spawnCosmeticParticle(px, py, vx, vy, sz, shade, 150 + Math.random() * 130);
        }
    }

    function makeCrackRng(seed) {
        let s = (Number(seed) >>> 0) || 1;
        return () => {
            s = (s * 1664525 + 1013904223) >>> 0;
            return s / 4294967296;
        };
    }

    function addTileCrack(tile, hitPos, damage, options = {}) {
        if (!tile) return 0;
        const bnd = tile.bounds;
        if (!bnd) return 0;
        const cx = hitPos ? Math.max(bnd.min.x + 2, Math.min(bnd.max.x - 2, hitPos.x)) : tile.position.x;
        const cy = hitPos ? Math.max(bnd.min.y + 2, Math.min(bnd.max.y - 2, hitPos.y)) : tile.position.y;
        if (!tile._cracks) tile._cracks = [];
        state.damagedTiles.add(tile);
        const seed = Number.isInteger(options.seed) ? (options.seed >>> 0) : ((Math.random() * 0xffffff) | 0) + 1;
        const rnd = makeCrackRng(seed);
        const branchCount = Math.min(3, Math.max(1, Math.round(1 + damage * 0.45)));
        const maxLen = Math.min(tile._tileW || 48, tile._tileH || 48) * 0.62;
        for (let b = 0; b < branchCount; b++) {
            if (tile._cracks.length >= DESTRUCTION_CONFIG.MAX_CRACKS_PER_TILE) {
                tile._cracks.shift();
            }
            const ang = Math.atan2(tile.position.y - cy, tile.position.x - cx) + (rnd() - 0.5) * 1.9;
            const len = Math.max(8, maxLen * (0.35 + rnd() * 0.6));
            const midX = cx + Math.cos(ang + (rnd() - 0.5) * 0.45) * (len * 0.52);
            const midY = cy + Math.sin(ang + (rnd() - 0.5) * 0.45) * (len * 0.52);
            const endX = Math.max(bnd.min.x + 1, Math.min(bnd.max.x - 1, cx + Math.cos(ang) * len));
            const endY = Math.max(bnd.min.y + 1, Math.min(bnd.max.y - 1, cy + Math.sin(ang) * len));
            tile._cracks.push({
                x0: cx,
                y0: cy,
                x1: Math.max(bnd.min.x + 1, Math.min(bnd.max.x - 1, midX)),
                y1: Math.max(bnd.min.y + 1, Math.min(bnd.max.y - 1, midY)),
                x2: endX,
                y2: endY,
            });
        }
        return seed;
    }

    function createVoronoiShardsForTile(tile, origin, impulseMag, weaponType, damage) {
        const perf = getPerfConfig();
        const preset = getActivePreset(perf);
        const cap = preset.fragmentCap;
        const bnd = tile.bounds;
        const w = Math.max(12, bnd ? (bnd.max.x - bnd.min.x) : (tile._tileW || 48));
        const h = Math.max(12, bnd ? (bnd.max.y - bnd.min.y) : (tile._tileH || 48));
        const cx = tile.position.x;
        const cy = tile.position.y;
        const minX = cx - w * 0.5;
        const minY = cy - h * 0.5;
        const maxX = cx + w * 0.5;
        const maxY = cy + h * 0.5;

        // Pick or compute Voronoi cell template
        let rawCells;
        if (perf.prebakedPatterns) {
            const pIdx = (state.patternCursor++) % PREBAKED_PATTERNS.length;
            const pat = PREBAKED_PATTERNS[pIdx];
            rawCells = pat[perf.preset] || pat.medium;
        } else {
            const liveCount = Math.max(2, Math.round(DESTRUCTION_CONFIG.SUBDIVISION_COUNT * preset.subdivisionScale));
            rawCells = generateVoronoiCells(liveCount, Math.random);
        }

        // Weapon-type shard limits: nail chips 1-2 pieces, explosions shatter into full Voronoi set
        let maxShards = rawCells.length;
        if (weaponType === "nail") maxShards = Math.min(2, rawCells.length);
        else if (weaponType === "bullet") maxShards = Math.min(Math.max(2, Math.round(3 * preset.subdivisionScale)), rawCells.length);
        else if (weaponType === "laser" || weaponType === "melee") maxShards = Math.min(Math.max(3, Math.round(4 * preset.subdivisionScale)), rawCells.length);
        else maxShards = Math.min(Math.max(4, Math.round(rawCells.length * Math.min(1.1, 0.75 + damage * 0.04))), rawCells.length);

        const rotAngle = (hash2D(cx, cy) + state.patternCursor * 0.37) * Math.PI * 2;
        const cosA = Math.cos(rotAngle);
        const sinA = Math.sin(rotAngle);
        const halfW = w * 0.54;
        const halfH = h * 0.54;
        const now = nowMs();
        const blockColor = (typeof color !== "undefined" && color.block) ? color.block : "#3c434d";
        const strokeColor = (typeof color !== "undefined" && color.blockS) ? color.blockS : "#22262d";

        let spawned = 0;
        for (let c = 0; c < rawCells.length && spawned < maxShards; c++) {
            const cell = rawCells[c];
            const worldVerts = [];
            for (let v = 0; v < cell.verts.length; v++) {
                const pt = cell.verts[v];
                const rx = pt.x * cosA - pt.y * sinA;
                const ry = pt.x * sinA + pt.y * cosA;
                worldVerts.push({ x: cx + rx * halfW, y: cy + ry * halfH });
            }
            let clipped = clipPolyToBox(worldVerts, minX, minY, maxX, maxY);
            if (clipped.length < 3) continue;
            if (perf.vertexCapConvex) {
                clipped = capConvexVerts(clipped, DESTRUCTION_CONFIG.VERTEX_CAP);
                if (clipped.length < 3) continue;
            }
            const stats = polyStats(clipped);
            if (stats.area < 28) continue;

            // Small fragments become lightweight cosmetic particles (zero Matter physics body)
            if (stats.avgSize < DESTRUCTION_CONFIG.TINY_COSMETIC_SIZE || stats.area < 240) {
                let dx = stats.centroid.x - (origin ? origin.x : cx);
                let dy = stats.centroid.y - (origin ? origin.y : cy);
                const d = Math.hypot(dx, dy) || 1;
                dx /= d;
                dy /= d;
                const spd = 1.8 + Math.random() * 4.0;
                const vx = dx * (spd * 0.5) + (Math.random() - 0.5) * 1.8;
                const vy = Math.max(-1.4, dy * (spd * 0.42) + 0.7 + Math.random() * 1.4);
                spawnCosmeticParticle(
                    stats.centroid.x,
                    stats.centroid.y,
                    vx,
                    vy,
                    Math.max(2.6, Math.min(8, stats.avgSize * 0.42)),
                    blockColor,
                    220 + Math.random() * 200
                );
                continue;
            }

            if (typeof body === "undefined" || typeof Bodies === "undefined") continue;
            if (countDebris() >= cap) trimExcessDebris(cap);

            let chunk = null;
            try {
                chunk = Matter.Bodies.fromVertices(stats.centroid.x, stats.centroid.y, clipped, {
                    friction: 0.45,
                    frictionAir: 0.018,
                    restitution: 0.22,
                    density: 0.00125,
                });
            } catch (e) {
                chunk = null;
            }
            if (!chunk) {
                chunk = Bodies.rectangle(stats.centroid.x, stats.centroid.y, Math.max(10, stats.w * 0.85), Math.max(10, stats.h * 0.85), {
                    friction: 0.45,
                    frictionAir: 0.018,
                    restitution: 0.22,
                    density: 0.00125,
                });
            }

            const isTinyFilterable = perf.tinyDebrisFilter && (stats.avgSize < DESTRUCTION_CONFIG.TINY_FILTER_SIZE || stats.area < 260);
            const isLarge = (stats.avgSize >= DESTRUCTION_CONFIG.MIN_PERSISTENT_SIZE || stats.area >= DESTRUCTION_CONFIG.MIN_PERSISTENT_AREA);
            const sizeT = Math.max(0, Math.min(1, (stats.avgSize - DESTRUCTION_CONFIG.TINY_COSMETIC_SIZE) / (DESTRUCTION_CONFIG.MIN_PERSISTENT_SIZE - DESTRUCTION_CONFIG.TINY_COSMETIC_SIZE)));
            const lifeMs = isLarge
                ? DESTRUCTION_CONFIG.LARGE_FRAGMENT_LIFE_MS
                : (DESTRUCTION_CONFIG.FRAGMENT_LIFE_MIN_MS + sizeT * (DESTRUCTION_CONFIG.FRAGMENT_LIFE_MAX_MS - DESTRUCTION_CONFIG.FRAGMENT_LIFE_MIN_MS));

            chunk.collisionFilter.category = cat.body;
            chunk.collisionFilter.group = DESTRUCTION_CONFIG.DEBRIS_COLLISION_GROUP;
            chunk.collisionFilter.mask = isTinyFilterable
                ? (cat.map | cat.body | cat.player)
                : (cat.player | cat.map | cat.body | cat.bullet | cat.mob);
            chunk.classType = "body";
            chunk.isDestructibleDebris = true;
            chunk._debrisSize = stats.avgSize;
            chunk._debrisArea = stats.area;
            chunk._isLargeDebris = isLarge;
            chunk._debrisLifeMs = lifeMs;
            chunk._debrisBornAt = now;
            chunk._debrisExpireAt = now + lifeMs;
            chunk.fillStyle = blockColor;
            chunk.strokeStyle = strokeColor;
            chunk._stillSinceMs = 0;
            chunk._convertedStatic = false;
            if (perf.geometryCaching) {
                chunk._cachedGeom = {
                    area: stats.area,
                    avgSize: stats.avgSize,
                    w: stats.w,
                    h: stats.h,
                    vertCount: chunk.vertices.length,
                };
            }

            let dx = chunk.position.x - (origin ? origin.x : cx);
            let dy = chunk.position.y - (origin ? origin.y : cy + 16);
            const d = Math.hypot(dx, dy) || 1;
            dx /= d;
            dy /= d;
            const speed = Math.min(20, Math.max(4.0, impulseMag * (0.7 + Math.random() * 0.5)));
            Matter.Body.setVelocity(chunk, {
                x: dx * speed + (Math.random() - 0.5) * 3.8,
                y: Math.max(-4.5, dy * (speed * 0.75) - 0.6 - Math.random() * 1.6),
            });
            Matter.Body.setAngularVelocity(chunk, (Math.random() - 0.5) * 0.28);
            body.push(chunk);
            state.debrisRefs.push(chunk);
            if (typeof Composite !== "undefined" && typeof engine !== "undefined") {
                Composite.add(engine.world, chunk);
            }
            spawned++;
        }
    }

    function applyBlastCameraShake(radius, damage, weaponType) {
        if (typeof simulation === "undefined" || typeof simulation.addCameraShake !== "function") return;
        const typeFactor = weaponType === "explosion" ? 1.0 : (weaponType === "melee" ? 0.65 : (weaponType === "laser" ? 0.45 : 0.35));
        const rawMag = (Math.sqrt(Math.max(10, radius)) * 0.16 + Math.sqrt(Math.max(0.5, damage)) * 0.55) * typeFactor * DESTRUCTION_CONFIG.SHAKE_STRENGTH;
        if (rawMag < 0.7) return;
        const mag = Math.min(DESTRUCTION_CONFIG.SHAKE_MAX, rawMag);
        const frames = Math.min(DESTRUCTION_CONFIG.SHAKE_MAX_FRAMES, Math.max(4, Math.round(mag * 1.25)));
        simulation.addCameraShake(mag, frames);
    }

    function breakTile(tile, origin, impulseMag = 9, options = {}) {
        if (!tile || !tile.tileId || state.brokenById.has(tile.tileId)) return false;
        if (!isTerrainEnabled() && !options.fromNetwork) return false;
        if (shouldSkipBody(tile) && !tile._group) return false;

        const idx = typeof map !== "undefined" ? map.indexOf(tile) : -1;
        if (idx !== -1) map.splice(idx, 1);
        removeWallFromGrid(tile);
        if (typeof map !== "undefined") state.wallGridMapLen = map.length;
        if (typeof Composite !== "undefined" && typeof engine !== "undefined") {
            Composite.remove(engine.world, tile);
        }
        state.damagedTiles.delete(tile);
        tile._cracks = null;

        if (tile._group) {
            const g = tile._group;
            if (g.kind === "rect") {
                const flat = tile._row * g.cols + tile._col;
                if (g.alive[flat]) {
                    g.alive[flat] = 0;
                    g.brokenCount++;
                }
            } else {
                g.brokenCount++;
            }
            g._pathDirty = true;
        }

        const now = nowMs();
        const durationMs = options.remainingMs && options.remainingMs > 100 ? options.remainingMs : REGEN_MS;
        const elapsedMs = Math.max(0, REGEN_MS - durationMs);
        state.brokenById.set(tile.tileId, {
            tile,
            brokenAt: now,
            lastTickMs: now,
            regenElapsedMs: elapsedMs,
            regenPaused: false,
            restoreAt: now + durationMs,
        });

        const perf = getPerfConfig();
        const weaponType = options.type || "explosion";
        const blastDmg = options.damage || 3;
        if (!options.suppressDebris) {
            const job = {
                tile,
                origin: origin ? { x: origin.x, y: origin.y } : { x: tile.position.x, y: tile.position.y },
                impulseMag,
                weaponType,
                damage: blastDmg,
            };
            if (perf.frameBudgetedFracture && !options.immediate) {
                state.fractureQueue.push(job);
            } else {
                createVoronoiShardsForTile(job.tile, job.origin, job.impulseMag, job.weaponType, job.damage);
            }
            emitDustBurst(tile.position.x, tile.position.y, Math.max(24, (tile._tileW || 40) * 0.7), weaponType === "nail" ? 4 : 8, origin);
        }

        if (typeof simulation !== "undefined" && simulation.drawList) {
            simulation.drawList.push({
                x: tile.position.x,
                y: tile.position.y,
                radius: Math.min(44, Math.max(16, (tile._tileW || 40) * 0.48)),
                color: "rgba(95, 100, 110, 0.34)",
                time: 8,
            });
        }
        if (typeof simulation !== "undefined" && simulation.draw) {
            simulation.draw.requestMapPathRebuild();
        }
        if (typeof window !== "undefined" && window.ngonImmersion && typeof window.ngonImmersion.onTileBroken === "function") {
            window.ngonImmersion.onTileBroken(tile.tileId);
        }
        if (!options.fromNetwork && typeof state.listeners.onBreak === "function") {
            state.listeners.onBreak(tile.tileId, durationMs, Math.round(tile.position.x), Math.round(tile.position.y));
        }
        return true;
    }

    function damageTile(tile, amount, origin, impulseMag = 9, options = {}) {
        if (!state.active || !tile || !tile.tileId || amount <= 0) return false;
        if (!isTerrainEnabled() && !options.fromNetwork) return false;
        if (state.brokenById.has(tile.tileId)) return false;

        const matMult = (DESTRUCTION_CONFIG.MATERIALS[tile._material || "medium"]?.hpMult) || 1.0;
        const effectiveAmt = amount;
        tile._hp = (tile._hp ?? tile._maxHp ?? (4 * matMult)) - effectiveAmt;
        if (tile._hp <= 0) {
            return breakTile(tile, origin, impulseMag, { ...options, damage: amount });
        }
        // Weak hit: add visible cracks & small dust puff without extra physics bodies
        const seed = addTileCrack(tile, origin, amount, options);
        if (origin) {
            emitDustBurst(origin.x, origin.y, 14, 2, origin);
        }
        if (!options.fromNetwork && typeof state.listeners.onCrack === "function") {
            const maxHp = tile._maxHp || (4 * matMult) || 4;
            const hpRatio = Math.max(0.02, Math.min(1, tile._hp / maxHp));
            const hx = origin && Number.isFinite(origin.x) ? origin.x : tile.position.x;
            const hy = origin && Number.isFinite(origin.y) ? origin.y : tile.position.y;
            state.listeners.onCrack(tile.tileId, tile.position.x, tile.position.y, hx, hy, amount, hpRatio, seed);
        }
        return false;
    }

    // Unified entry point for all weapons: bullet, nail, explosion, laser, melee, block, player
    function breakWall(position, radius, damage, type = "bullet", options = {}) {
        if (!state.active || !position || !isTerrainEnabled() || typeof map === "undefined") return 0;
        const perf = getPerfConfig();
        const dmg = Math.max(0.25, Number(damage) || 1);
        const typeRadiusMult = type === "nail" ? 0.8 : (type === "explosion" ? 1.08 : (type === "melee" ? 1.0 : (type === "laser" ? 0.9 : 0.92)));
        const r = Math.max(14, (Number(radius) || 24) * typeRadiusMult * (options.radiusScale || 1) * (0.9 + Math.min(0.45, dmg * 0.03) * DESTRUCTION_CONFIG.DAMAGE_TO_RADIUS_SCALE));
        const r2 = r * r;
        const typeDmgMult = type === "nail" ? 1.0 : (type === "explosion" ? 1.15 : (type === "laser" ? 1.05 : 1.0));
        const baseDmg = dmg * typeDmgMult * (options.dmgScale || 1);

        const candidates = [];
        const nearbyTiles = queryWallsInAABB(position.x - r - 64, position.y - r - 64, position.x + r + 64, position.y + r + 64, true);
        for (let i = 0; i < nearbyTiles.length; i++) {
            const tile = nearbyTiles[i];
            if (!tile || !tile.tileId || state.brokenById.has(tile.tileId)) continue;
            const bnd = tile.bounds;
            if (perf.boundingBoxPrecheck && bnd) {
                if (bnd.max.x < position.x - r || bnd.min.x > position.x + r || bnd.max.y < position.y - r || bnd.min.y > position.y + r) {
                    continue;
                }
            }
            const dx = tile.position.x - position.x;
            const dy = tile.position.y - position.y;
            const d2 = dx * dx + dy * dy;
            // Allow touching edge tiles near the crater radius
            const edgePad = Math.max(tile._tileW || 32, tile._tileH || 32) * 0.45;
            if (d2 <= (r + edgePad) * (r + edgePad)) {
                candidates.push({ tile, dist: Math.sqrt(d2) });
            }
        }

        let broken = 0;
        let hitAny = false;
        for (let i = 0; i < candidates.length; i++) {
            const { tile, dist } = candidates[i];
            const falloff = Math.max(0.2, 1 - dist / (r * 1.25 + 24));
            const dealt = baseDmg * falloff;
            if (dealt <= 0.05) continue;
            hitAny = true;
            const impulse = Math.min(20, (type === "nail" ? 5 : 7) + dealt * 1.9);
            if (damageTile(tile, dealt, position, impulse, { ...options, type })) {
                broken++;
            }
        }
        const blocksBroken = damageBlocksInRadius(position, r * 1.05, baseDmg, type, options);
        if (broken > 0 || blocksBroken > 0 || (hitAny && type === "explosion")) {
            applyBlastCameraShake(r, baseDmg, type);
        }
        return broken + blocksBroken;
    }

    function damageRadius(center, radius, dmg, options = {}) {
        return breakWall(center, radius, dmg, options.type || "explosion", options);
    }

    function shouldSkipDynamicBlock(bd) {
        if (!bd || bd.isStatic) return true;
        if (bd.isDestructibleDebris || bd.isCorpseDebris) return true;
        if (bd._noBreak || bd.isNotHoldable || bd.isBossShield || bd.isLobbyWall || bd.isPortal || bd.isButton || bd.isReadyGate) return true;
        if (!bd.bounds || !bd.position) return true;
        const area = (bd.bounds.max.x - bd.bounds.min.x) * (bd.bounds.max.y - bd.bounds.min.y);
        if (area < 240) return true;
        return false;
    }

    function ensureBlockHp(bd) {
        if (bd._blockHp !== undefined && bd._blockMaxHp !== undefined) return;
        const w = Math.max(12, bd.bounds ? (bd.bounds.max.x - bd.bounds.min.x) : 40);
        const h = Math.max(12, bd.bounds ? (bd.bounds.max.y - bd.bounds.min.y) : 40);
        const maxHp = Math.max(2.6, Math.min(26, 1.8 + (w * h) / 1450));
        bd._blockMaxHp = maxHp;
        bd._blockHp = maxHp;
        bd._blockCracks = null;
    }

    function addBlockCrack(bd, hitPos, damage, options = {}) {
        if (!bd || !bd.position) return 0;
        ensureBlockHp(bd);
        if (!bd._blockCracks) bd._blockCracks = [];
        state.damagedBlocks.add(bd);
        const bw = Math.max(14, bd.bounds ? (bd.bounds.max.x - bd.bounds.min.x) : 40);
        const bh = Math.max(14, bd.bounds ? (bd.bounds.max.y - bd.bounds.min.y) : 40);
        const maxLen = Math.min(bw, bh) * 0.55;
        const seed = Number.isInteger(options.seed) ? (options.seed >>> 0) : ((Math.random() * 0xffffff) | 0) + 1;
        const rnd = makeCrackRng(seed);
        const angW = hitPos ? Math.atan2(bd.position.y - hitPos.y, bd.position.x - hitPos.x) : rnd() * Math.PI * 2;
        const angL = angW - (bd.angle || 0);
        const cosA = Math.cos(-(bd.angle || 0));
        const sinA = Math.sin(-(bd.angle || 0));
        const rx = hitPos ? (hitPos.x - bd.position.x) : 0;
        const ry = hitPos ? (hitPos.y - bd.position.y) : 0;
        const lx = Math.max(-bw * 0.42, Math.min(bw * 0.42, rx * cosA - ry * sinA));
        const ly = Math.max(-bh * 0.42, Math.min(bh * 0.42, rx * sinA + ry * cosA));
        const branches = Math.min(2, Math.max(1, Math.round(damage * 0.5)));
        for (let b = 0; b < branches; b++) {
            if (bd._blockCracks.length >= DESTRUCTION_CONFIG.MAX_CRACKS_PER_TILE) bd._blockCracks.shift();
            const a = angL + (rnd() - 0.5) * 1.6;
            const len = Math.max(7, maxLen * (0.35 + rnd() * 0.55));
            bd._blockCracks.push({
                x0: lx,
                y0: ly,
                x1: lx + Math.cos(a + (rnd() - 0.5) * 0.4) * (len * 0.52),
                y1: ly + Math.sin(a + (rnd() - 0.5) * 0.4) * (len * 0.52),
                x2: lx + Math.cos(a) * len,
                y2: ly + Math.sin(a) * len,
            });
        }
        return seed;
    }

    function breakDynamicBlock(bd, origin, impulseMag = 9, options = {}) {
        if (!bd || shouldSkipDynamicBlock(bd) || typeof body === "undefined") return false;
        const idx = body.indexOf(bd);
        if (idx === -1) return false;
        if (typeof m !== "undefined" && m.holdingTarget === bd && typeof m.drop === "function") m.drop();
        body.splice(idx, 1);
        state.damagedBlocks.delete(bd);
        if (typeof Composite !== "undefined" && typeof engine !== "undefined") {
            Composite.remove(engine.world, bd);
        }
        if (!options.suppressDebris) {
            const fakeTile = {
                position: { x: bd.position.x, y: bd.position.y },
                bounds: bd.bounds,
                _tileW: Math.max(14, bd.bounds.max.x - bd.bounds.min.x),
                _tileH: Math.max(14, bd.bounds.max.y - bd.bounds.min.y),
            };
            createVoronoiShardsForTile(fakeTile, origin || bd.position, impulseMag, options.type || "explosion", options.damage || 4);
            emitDustBurst(bd.position.x, bd.position.y, Math.max(22, fakeTile._tileW * 0.65), 7, origin || bd.position);
        }
        if (typeof simulation !== "undefined" && simulation.drawList) {
            simulation.drawList.push({
                x: bd.position.x,
                y: bd.position.y,
                radius: Math.min(48, Math.max(18, (bd.bounds.max.x - bd.bounds.min.x) * 0.6)),
                color: "rgba(110, 118, 128, 0.42)",
                time: 8,
            });
        }
        if (!options.fromNetwork && typeof state.listeners.onBlockBreak === "function") {
            state.listeners.onBlockBreak(bd, origin || bd.position, impulseMag, options);
        }
        return true;
    }

    function damageBlock(bd, amount, origin, impulseMag = 9, options = {}) {
        if (!state.active || (!isTerrainEnabled() && !options.fromNetwork) || !bd || amount <= 0 || shouldSkipDynamicBlock(bd)) return false;
        ensureBlockHp(bd);
        bd._blockHp -= amount;
        if (bd._blockHp <= 0) {
            return breakDynamicBlock(bd, origin, impulseMag, { ...options, damage: amount });
        }
        const seed = addBlockCrack(bd, origin, amount, options);
        if (origin) emitDustBurst(origin.x, origin.y, 12, 2, origin);
        if (!options.fromNetwork && typeof state.listeners.onBlockCrack === "function") {
            const hpRatio = Math.max(0.02, Math.min(1, bd._blockHp / Math.max(0.1, bd._blockMaxHp || 4)));
            const hx = origin && Number.isFinite(origin.x) ? origin.x : bd.position.x;
            const hy = origin && Number.isFinite(origin.y) ? origin.y : bd.position.y;
            state.listeners.onBlockCrack(bd, hx, hy, amount, hpRatio, seed);
        }
        return false;
    }

    function damageBlocksInRadius(position, radius, damage, type = "explosion", options = {}) {
        if (!state.active || !position || !isTerrainEnabled() || typeof body === "undefined") return 0;
        const r = Math.max(16, Number(radius) || 24);
        const r2 = r * r;
        const dmg = Math.max(0.25, Number(damage) || 1);
        let broken = 0;
        for (let i = body.length - 1; i >= 0; i--) {
            const bd = body[i];
            if (!bd || shouldSkipDynamicBlock(bd)) continue;
            const dx = bd.position.x - position.x;
            const dy = bd.position.y - position.y;
            const pad = Math.max(bd.bounds.max.x - bd.bounds.min.x, bd.bounds.max.y - bd.bounds.min.y) * 0.45;
            const reach = r + pad;
            if (dx * dx + dy * dy <= reach * reach) {
                const dist = Math.hypot(dx, dy);
                const falloff = Math.max(0.25, 1 - dist / (reach * 1.2 + 12));
                if (damageBlock(bd, dmg * falloff, position, Math.min(20, 7 + dmg * 1.6), { ...options, type })) {
                    broken++;
                }
            }
        }
        return broken;
    }

    function damageSegment(p0, p1, halfWidth, dmg, options = {}) {
        if (!state.active || !p0 || !p1 || !isTerrainEnabled() || typeof map === "undefined") return 0;
        const perf = getPerfConfig();
        const hw = Math.max(12, Number(halfWidth) || 20);
        const minX = Math.min(p0.x, p1.x) - hw;
        const maxX = Math.max(p0.x, p1.x) + hw;
        const minY = Math.min(p0.y, p1.y) - hw;
        const maxY = Math.max(p0.y, p1.y) + hw;
        const abx = p1.x - p0.x;
        const aby = p1.y - p0.y;
        const ab2 = abx * abx + aby * aby || 1;
        const hits = [];
        const segTiles = queryWallsInAABB(minX - 64, minY - 64, maxX + 64, maxY + 64, true);
        for (let i = 0; i < segTiles.length; i++) {
            const tile = segTiles[i];
            if (!tile || !tile.tileId) continue;
            const bnd = tile.bounds;
            if (perf.boundingBoxPrecheck && bnd) {
                if (bnd.max.x < minX || bnd.min.x > maxX || bnd.max.y < minY || bnd.min.y > maxY) continue;
            }
            const t = Math.max(0, Math.min(1, ((tile.position.x - p0.x) * abx + (tile.position.y - p0.y) * aby) / ab2));
            const px = p0.x + abx * t;
            const py = p0.y + aby * t;
            const tileRad = Math.max(tile._tileW || 32, tile._tileH || 32) * 0.42;
            if (Math.hypot(tile.position.x - px, tile.position.y - py) <= hw + tileRad) {
                hits.push({ tile, mid: { x: px, y: py } });
            }
        }
        let broken = 0;
        for (let i = 0; i < hits.length; i++) {
            if (damageTile(hits[i].tile, dmg, hits[i].mid, options.impulse || 11, {
                ...options,
                type: options.type || "melee",
            })) {
                broken++;
            }
        }
        if (typeof body !== "undefined") {
            for (let i = body.length - 1; i >= 0; i--) {
                const bd = body[i];
                if (!bd || shouldSkipDynamicBlock(bd)) continue;
                const bnd = bd.bounds;
                if (bnd.max.x < minX || bnd.min.x > maxX || bnd.max.y < minY || bnd.min.y > maxY) continue;
                const t = Math.max(0, Math.min(1, ((bd.position.x - p0.x) * abx + (bd.position.y - p0.y) * aby) / ab2));
                const px = p0.x + abx * t;
                const py = p0.y + aby * t;
                const bRad = Math.max(bnd.max.x - bnd.min.x, bnd.max.y - bnd.min.y) * 0.45;
                if (Math.hypot(bd.position.x - px, bd.position.y - py) <= hw + bRad) {
                    if (damageBlock(bd, dmg, { x: px, y: py }, options.impulse || 11, { ...options, type: options.type || "melee" })) {
                        broken++;
                    }
                }
            }
        }
        if (broken > 0) {
            applyBlastCameraShake(hw * 2.2, dmg, options.type || "melee");
        }
        return broken;
    }

    function wakeDebrisBody(bd) {
        if (!bd) return;
        if (bd._convertedStatic) {
            bd._convertedStatic = false;
            Matter.Body.setStatic(bd, false);
        }
        bd._stillSinceMs = 0;
        if (bd.isSleeping && typeof Matter !== "undefined" && Matter.Sleeping) {
            Matter.Sleeping.set(bd, false);
        }
    }

    function onCollisionStart(event) {
        if (!state.active || !isTerrainEnabled() || !event || !event.pairs) return;
        const cyc = typeof simulation !== "undefined" ? simulation.cycle : 0;
        const now = nowMs();
        const pairs = event.pairs;
        for (let i = 0; i < pairs.length; i++) {
            const p = pairs[i];
            const a = p.bodyA;
            const bObj = p.bodyB;
            if (!a || !bObj) continue;

            // 1) Debris vs Mob impact damage & wake-on-hit
            if ((a.isDestructibleDebris || bObj.isDestructibleDebris)) {
                const debris = a.isDestructibleDebris ? a : bObj;
                const other = debris === a ? bObj : a;
                const oCat = other.collisionFilter?.category;
                if (oCat === cat.player || oCat === cat.bullet || (oCat === cat.body && !other.isDestructibleDebris)) {
                    wakeDebrisBody(debris);
                }
                if (oCat === cat.mob && !other.isMobBullet && other.alive) {
                    const size = debris._debrisSize || 20;
                    const vx = (debris.velocity?.x || 0) - (other.velocity?.x || 0);
                    const vy = (debris.velocity?.y || 0) - (other.velocity?.y || 0);
                    const relSpeed = Math.hypot(vx, vy);
                    if (size >= DESTRUCTION_CONFIG.MIN_MOB_DAMAGE_SIZE && relSpeed >= DESTRUCTION_CONFIG.DEBRIS_MIN_HIT_SPEED) {
                        const lastHit = state.mobDebrisCooldown.get(other) || 0;
                        if (now - lastHit >= DESTRUCTION_CONFIG.DEBRIS_HIT_COOLDOWN_MS) {
                            state.mobDebrisCooldown.set(other, now);
                            const rawDmg = (debris.mass || 1.2) * relSpeed * DESTRUCTION_CONFIG.DEBRIS_DAMAGE_SCALE;
                            const dmg = Math.max(0.25, Math.min(6.5, rawDmg));
                            const hitPt = p.activeContacts?.[0]?.vertex ? { x: p.activeContacts[0].vertex.x, y: p.activeContacts[0].vertex.y } : debris.position;
                            if (typeof other.damage === "function") {
                                other.damage(dmg, false, hitPt, true);
                            }
                            if (typeof simulation !== "undefined" && simulation.drawList) {
                                simulation.drawList.push({
                                    x: hitPt.x,
                                    y: hitPt.y,
                                    radius: Math.min(36, 8 + dmg * 8),
                                    color: simulation.playerDmgColor || "rgba(255, 80, 60, 0.4)",
                                    time: 7,
                                });
                            }
                        }
                    }
                }
            }

            // 2) Weapon / Body / Player vs Dynamic Block or Map Tile destruction
            let blk = null;
            let blkHitter = null;
            if (a.collisionFilter?.category === cat.body && !shouldSkipDynamicBlock(a)) {
                blk = a;
                blkHitter = bObj;
            } else if (bObj.collisionFilter?.category === cat.body && !shouldSkipDynamicBlock(bObj)) {
                blk = bObj;
                blkHitter = a;
            }
            if (blk && blkHitter) {
                const bhCat = blkHitter.collisionFilter?.category;
                if (bhCat === cat.bullet && state.lastCollisionDmgCycle.get(blkHitter) !== cyc) {
                    const spd = blkHitter.speed || Math.hypot(blkHitter.velocity?.x || 0, blkHitter.velocity?.y || 0);
                    if (spd >= 4.5 || (blkHitter.dmg || 0) > 0) {
                        const rawDmg = (blkHitter.dmg || 0) * 1.15 + (blkHitter.mass || 0.2) * spd * 0.04;
                        const dBlk = Math.max(0.75, Math.min(8.5, rawDmg));
                        damageBlock(blk, dBlk, blkHitter.position, Math.min(18, 6 + dBlk * 1.5), { type: blkHitter.isNailBullet ? "nail" : "bullet" });
                    }
                } else if (bhCat === cat.mobBullet) {
                    const spd = blkHitter.speed || 0;
                    if (spd >= 10 || (blkHitter.mass || 0) >= 2) {
                        damageBlock(blk, Math.min(4.0, 0.5 + (blkHitter.mass || 0.4) * spd * 0.025), blkHitter.position, 8, { type: "bullet" });
                    }
                }
            }

            let tile = null;
            let hitter = null;
            if (a.collisionFilter?.category === cat.map && a.tileId) {
                tile = a;
                hitter = bObj;
            } else if (bObj.collisionFilter?.category === cat.map && bObj.tileId) {
                tile = bObj;
                hitter = a;
            }
            if (!tile || !hitter) continue;
            const hCat = hitter.collisionFilter?.category;
            if (hCat === cat.bullet) {
                if (state.lastCollisionDmgCycle.get(hitter) === cyc) continue;
                state.lastCollisionDmgCycle.set(hitter, cyc);
                const spd = hitter.speed || Math.hypot(hitter.velocity?.x || 0, hitter.velocity?.y || 0);
                if (spd < 5 && !(hitter.dmg > 0)) continue;
                const wType = hitter.isNailBullet ? "nail" : "bullet";
                const rawDmg = (hitter.dmg || 0) * 1.15 + (hitter.mass || 0.2) * spd * 0.045;
                const dmg = wType === "nail" ? Math.max(0.45, Math.min(3.5, rawDmg * 0.72)) : Math.max(0.85, Math.min(8.5, rawDmg));
                const hitRad = wType === "nail" ? 18 : Math.min(48, Math.max(22, (hitter.circleRadius || 8) * 3.2 + dmg * 2.5));
                breakWall(hitter.position, hitRad, dmg, wType);
            } else if (hCat === cat.mobBullet) {
                const spd = hitter.speed || 0;
                if (spd >= 10 || (hitter.mass || 0) >= 2) {
                    const dmg = Math.min(4.2, 0.55 + (hitter.mass || 0.4) * spd * 0.028);
                    damageTile(tile, dmg, hitter.position, 8, { type: "bullet" });
                }
            } else if (hCat === cat.body && !hitter.isDestructibleDebris && !hitter.isCorpseDebris) {
                const spd = hitter.speed || 0;
                if (spd > 13) {
                    const dmg = Math.min(7, (hitter.mass || 1) * spd * 0.032);
                    damageTile(tile, dmg, hitter.position, Math.min(15, spd * 0.5), { type: "block" });
                }
            } else if ((typeof playerBody !== "undefined" && hitter === playerBody) || (typeof playerHead !== "undefined" && hitter === playerHead) || (typeof player !== "undefined" && hitter === player)) {
                if (typeof player !== "undefined" && player) {
                    const spd = player.speed || Math.hypot(player.velocity.x, player.velocity.y);
                    if (spd > 28) {
                        damageTile(tile, Math.min(5.5, (spd - 24) * 0.35), player.position, 11, { type: "player" });
                    }
                }
            }
        }
    }

    function isPlayerNearTile(tile, guardRadius) {
        const bnd = tile.bounds;
        if (!bnd) return false;
        const minX = bnd.min.x - guardRadius;
        const maxX = bnd.max.x + guardRadius;
        const minY = bnd.min.y - guardRadius;
        const maxY = bnd.max.y + guardRadius;
        const inBox = (x, y) => Number.isFinite(x) && Number.isFinite(y) && x >= minX && x <= maxX && y >= minY && y <= maxY;
        if (typeof player !== "undefined" && player && player.position && (typeof m === "undefined" || m.alive !== false)) {
            if (inBox(player.position.x, player.position.y)) return true;
        }
        // In multiplayer, guard around all living remote teammates so no player gets buried
        const mp = typeof window !== "undefined" ? (window.ngonMP || window.ngonMultiplayer) : null;
        const peers = mp && ((mp.S && mp.S.inGame && !mp.S.solo && mp.peers) || (mp.inSession && mp.peers));
        if (peers && typeof peers.forEach === "function") {
            let nearPeer = false;
            const localLc = (mp.S && typeof mp.S.lc === "number") ? mp.S.lc : null;
            peers.forEach((p) => {
                if (nearPeer || !p || p.dead || p.alive === false) return;
                if (localLc !== null && typeof p.lc === "number" && p.lc !== localLc) return;
                const pos = p.cur || p.position;
                if (!pos) return;
                const yOff = Number.isFinite(p.yOff) ? p.yOff : 49;
                if (inBox(pos.x, pos.y) || inBox(pos.x, pos.y + yOff)) {
                    nearPeer = true;
                }
            });
            if (nearPeer) return true;
        }
        return false;
    }

    function pushEntitiesClearOfTile(tile) {
        const minX = tile.bounds.min.x - 4;
        const maxX = tile.bounds.max.x + 4;
        const minY = tile.bounds.min.y - 4;
        const maxY = tile.bounds.max.y + 4;
        const overlapBody = (who) => {
            if (!who || !who.bounds) return false;
            return who.bounds.max.x > minX && who.bounds.min.x < maxX && who.bounds.max.y > minY && who.bounds.min.y < maxY;
        };
        if (typeof player !== "undefined" && player && overlapBody(player)) {
            const pMinX = player.bounds.min.x;
            const pMaxX = player.bounds.max.x;
            const pMinY = player.bounds.min.y;
            const pMaxY = player.bounds.max.y;
            const pushUp = pMaxY - tile.bounds.min.y + 3;
            const pushDown = tile.bounds.max.y - pMinY + 3;
            const pushLeft = pMaxX - tile.bounds.min.x + 3;
            const pushRight = tile.bounds.max.x - pMinX + 3;
            if (player.position.y <= tile.position.y + 12 && pushUp <= Math.max(pushLeft, pushRight) + 28) {
                Matter.Body.setPosition(player, { x: player.position.x, y: player.position.y - pushUp });
                if (player.velocity.y > 0) Matter.Body.setVelocity(player, { x: player.velocity.x, y: 0 });
            } else {
                const best = Math.min(pushUp, pushDown, pushLeft, pushRight);
                if (best === pushUp) Matter.Body.setPosition(player, { x: player.position.x, y: player.position.y - pushUp });
                else if (best === pushDown) Matter.Body.setPosition(player, { x: player.position.x, y: player.position.y + pushDown });
                else if (best === pushLeft) Matter.Body.setPosition(player, { x: player.position.x - pushLeft, y: player.position.y });
                else Matter.Body.setPosition(player, { x: player.position.x + pushRight, y: player.position.y });
            }
            if (typeof m !== "undefined" && m.pos) {
                m.pos.x = player.position.x;
                m.pos.y = player.position.y;
            }
        }
        if (typeof mob !== "undefined") {
            for (let i = 0; i < mob.length; i++) {
                const mb = mob[i];
                if (!mb || !mb.alive || !overlapBody(mb)) continue;
                const pushUp = mb.bounds.max.y - tile.bounds.min.y + 4;
                Matter.Body.setPosition(mb, { x: mb.position.x, y: mb.position.y - pushUp });
            }
        }
        if (typeof powerUp !== "undefined") {
            for (let i = 0; i < powerUp.length; i++) {
                const pu = powerUp[i];
                if (!pu || !overlapBody(pu)) continue;
                const pushUp = pu.bounds.max.y - tile.bounds.min.y + 4;
                Matter.Body.setPosition(pu, { x: pu.position.x, y: pu.position.y - pushUp });
            }
        }
        if (typeof body !== "undefined") {
            for (let i = body.length - 1; i >= 0; i--) {
                const bd = body[i];
                if (!bd || !overlapBody(bd)) continue;
                if (bd.isDestructibleDebris) {
                    if (typeof Composite !== "undefined" && typeof engine !== "undefined") {
                        Composite.remove(engine.world, bd);
                    }
                    body.splice(i, 1);
                } else {
                    const pushUp = bd.bounds.max.y - tile.bounds.min.y + 3;
                    Matter.Body.setPosition(bd, { x: bd.position.x, y: bd.position.y - pushUp });
                }
            }
        }
    }

    function restoreTile(tileId, options = {}) {
        const entry = state.brokenById.get(tileId);
        if (!entry) return false;
        const tile = entry.tile;
        state.brokenById.delete(tileId);

        pushEntitiesClearOfTile(tile);
        tile._hp = tile._maxHp || computeTileHp(tile._tileW || 48, tile._tileH || 48, tile._material || "medium");
        tile._cracks = null;
        if (typeof map !== "undefined" && !map.includes(tile)) {
            map.push(tile);
            addWallToGrid(tile);
            state.wallGridMapLen = map.length;
        }
        if (typeof Composite !== "undefined" && typeof engine !== "undefined") {
            Composite.add(engine.world, tile);
        }
        if (tile._group) {
            const g = tile._group;
            if (g.kind === "rect") {
                const flat = tile._row * g.cols + tile._col;
                if (!g.alive[flat]) {
                    g.alive[flat] = 1;
                    g.brokenCount = Math.max(0, g.brokenCount - 1);
                }
            } else {
                g.brokenCount = Math.max(0, g.brokenCount - 1);
            }
            g._pathDirty = true;
        }
        if (typeof simulation !== "undefined" && simulation.draw) {
            simulation.draw.requestMapPathRebuild();
        }
        if (typeof simulation !== "undefined" && simulation.drawList) {
            simulation.drawList.push({
                x: tile.position.x,
                y: tile.position.y,
                radius: Math.min(34, Math.max(12, (tile._tileW || 36) * 0.35)),
                color: "rgba(180, 188, 200, 0.25)",
                time: 6,
            });
        }
        if (!options.fromNetwork && typeof state.listeners.onRestore === "function") {
            state.listeners.onRestore(tileId, Math.round(tile.position.x), Math.round(tile.position.y));
        }
        return true;
    }

    function ensurePointHasFloor(pos, searchRadius = 110) {
        if (!state.active || !pos || state.brokenById.size === 0) return;
        const toRestore = [];
        for (const [tileId, entry] of state.brokenById.entries()) {
            const t = entry.tile;
            if (Math.abs(t.position.x - pos.x) <= searchRadius && t.position.y >= pos.y - 40 && t.position.y <= pos.y + 220) {
                toRestore.push(tileId);
            }
        }
        for (let i = 0; i < toRestore.length; i++) restoreTile(toRestore[i]);
    }

    function getViewportWorldBounds(margin = 180) {
        if (typeof m === "undefined" || typeof canvas === "undefined" || typeof simulation === "undefined") return null;
        const zoom = simulation.zoom || 1;
        const halfW = (canvas.width2 || 640) / zoom + margin;
        const halfH = (canvas.height2 || 360) / zoom + margin;
        const cx = m.pos ? m.pos.x : 0;
        const cy = m.pos ? m.pos.y : 0;
        return { minX: cx - halfW, maxX: cx + halfW, minY: cy - halfH, maxY: cy + halfH };
    }

    function isInViewport(pos, vp, radius = 0) {
        if (!vp || !pos) return true;
        return pos.x + radius >= vp.minX && pos.x - radius <= vp.maxX && pos.y + radius >= vp.minY && pos.y - radius <= vp.maxY;
    }

    function update() {
        if (!state.active || (typeof simulation !== "undefined" && simulation.onTitlePage)) return;
        const now = nowMs();
        const perf = getPerfConfig();

        // 1. Frame-budgeted Voronoi fracture queue (~2.5ms cap per tick)
        if (state.fractureQueue.length > 0) {
            const startHr = hiResNow();
            while (state.fractureQueue.length > 0) {
                const job = state.fractureQueue.shift();
                createVoronoiShardsForTile(job.tile, job.origin, job.impulseMag, job.weaponType, job.damage);
                if (perf.frameBudgetedFracture && (hiResNow() - startHr) >= DESTRUCTION_CONFIG.FRAME_BUDGET_MS) {
                    break;
                }
            }
        }

        // 2. Proactive live-debris cap + lifetimes, sleeping, static conversion, and tiny filter dynamically
        if (typeof body !== "undefined" && (state.debrisRefs.length > 0 || body.length > 0)) {
            const preset = getActivePreset(perf);
            const softCap = Math.max(8, Math.floor(preset.fragmentCap * 0.85));
            if (state.debrisRefs.length > preset.fragmentCap) {
                trimExcessDebris(preset.fragmentCap, softCap);
            }
            const canSleep = typeof Matter !== "undefined" && Matter.Sleeping;
            for (let i = state.debrisRefs.length - 1; i >= 0; i--) {
                const bd = state.debrisRefs[i];
                if (!bd || !bd.isDestructibleDebris) {
                    state.debrisRefs.splice(i, 1);
                    continue;
                }
                if (now >= (bd._debrisExpireAt || 0)) {
                    if (typeof m !== "undefined" && m.holdingTarget === bd && typeof m.drop === "function") m.drop();
                    if (typeof Composite !== "undefined" && typeof engine !== "undefined") {
                        Composite.remove(engine.world, bd);
                    }
                    const bIdx = body.indexOf(bd);
                    if (bIdx !== -1) body.splice(bIdx, 1);
                    state.debrisRefs.splice(i, 1);
                    continue;
                }

                // Live toggle support for tinyDebrisFilter
                const wantTiny = perf.tinyDebrisFilter && ((bd._debrisSize || 20) < DESTRUCTION_CONFIG.TINY_FILTER_SIZE || (bd._debrisArea || 300) < 260);
                const wantMask = wantTiny ? (cat.map | cat.body | cat.player) : (cat.player | cat.map | cat.body | cat.bullet | cat.mob);
                if (bd.collisionFilter) {
                    if (bd.collisionFilter.mask !== wantMask) bd.collisionFilter.mask = wantMask;
                    if (bd.collisionFilter.group !== DESTRUCTION_CONFIG.DEBRIS_COLLISION_GROUP) {
                        bd.collisionFilter.group = DESTRUCTION_CONFIG.DEBRIS_COLLISION_GROUP;
                    }
                }

                const spd = bd.speed || Math.hypot(bd.velocity?.x || 0, bd.velocity?.y || 0);
                const angSpd = Math.abs(bd.angularVelocity || 0);
                const isStill = spd < DESTRUCTION_CONFIG.STATIC_SPEED_EPS && angSpd < DESTRUCTION_CONFIG.STATIC_ANGULAR_EPS;

                if (perf.staticConversion) {
                    if (isStill && (typeof m === "undefined" || m.holdingTarget !== bd)) {
                        if (!bd._stillSinceMs) bd._stillSinceMs = now;
                        else if (!bd._convertedStatic && (now - bd._stillSinceMs) >= DESTRUCTION_CONFIG.STATIC_SETTLE_MS) {
                            bd._convertedStatic = true;
                            Matter.Body.setStatic(bd, true);
                        }
                    } else if (!isStill) {
                        bd._stillSinceMs = 0;
                    }
                } else if (bd._convertedStatic) {
                    bd._convertedStatic = false;
                    Matter.Body.setStatic(bd, false);
                    bd._stillSinceMs = 0;
                }

                if (canSleep) {
                    if (perf.offscreenCulling && !bd.isStatic && !bd.isSleeping && spd < DESTRUCTION_CONFIG.SLEEP_SPEED_EPS && angSpd < 0.03) {
                        if (bd._stillSinceMs && (now - bd._stillSinceMs) > 650) {
                            Matter.Sleeping.set(bd, true);
                        }
                    } else if (!perf.offscreenCulling && bd.isSleeping) {
                        Matter.Sleeping.set(bd, false);
                    }
                }
            }
        }

        // 3. Update pooled cosmetic particles (with fast O(1) spatial grid wall bounce)
        const gY = Math.max(0.36, (typeof simulation !== "undefined" && Number.isFinite(simulation.g)) ? simulation.g * 190 : 0.36);
        for (let i = state.particles.length - 1; i >= 0; i--) {
            const p = state.particles[i];
            if ((now - p.bornAt) >= p.lifeMs) {
                state.particles.splice(i, 1);
                if (perf.objectPooling) state.particlePool.push(p);
                continue;
            }
            const nx = p.x + p.vx;
            const ny = p.y + p.vy;
            if ((Math.abs(p.vx) > 0.5 || Math.abs(p.vy) > 0.6) && hasWallAtPoint(nx, ny)) {
                p.vy *= -0.35;
                p.vx *= 0.55;
            } else {
                p.x = nx;
                p.y = ny;
            }
            p.vx *= 0.89;
            p.vy = p.vy * 0.91 + gY;
            p.rot += p.vrot;
        }

        // 4. Slow 32s regeneration (throttled to ~10Hz) — paused if any living player is inside or near the broken tile.
        // In multiplayer sessions with peers, the host is authoritative for tile restoration so both screens stay in sync.
        if (state.brokenById.size > 0 && (now - state.lastRegenCheckMs >= 100 || state.lastRegenCheckMs === 0)) {
            state.lastRegenCheckMs = now;
            const mp = typeof window !== "undefined" ? window.ngonMP : null;
            const hasMpPeers = !!(mp && mp.S && mp.S.inGame && !mp.S.solo && mp.peers && mp.peers.size > 0);
            const isMpGuest = hasMpPeers && !mp.S.isHost;
            const ready = [];
            for (const [tileId, entry] of state.brokenById.entries()) {
                const dt = Math.min(260, Math.max(0, now - (entry.lastTickMs || now)));
                entry.lastTickMs = now;
                const guarded = isPlayerNearTile(entry.tile, DESTRUCTION_CONFIG.PLAYER_REGEN_GUARD_RADIUS);
                entry.regenPaused = guarded;
                if (!guarded) {
                    const capMs = isMpGuest ? Math.max(0, REGEN_MS - 120) : REGEN_MS;
                    entry.regenElapsedMs = Math.min(capMs, (entry.regenElapsedMs || 0) + dt);
                }
                entry.restoreAt = now + Math.max(0, REGEN_MS - entry.regenElapsedMs);
                if (!isMpGuest && entry.regenElapsedMs >= REGEN_MS) {
                    ready.push(tileId);
                }
            }
            for (let i = 0; i < ready.length; i++) {
                restoreTile(ready[i]);
            }
        }
    }

    function drawFragments() {
        if (!state.active || (typeof simulation !== "undefined" && simulation.onTitlePage) || typeof ctx === "undefined" || typeof body === "undefined") return;
        const perf = getPerfConfig();
        const vp = perf.offscreenCulling ? getViewportWorldBounds(160) : null;
        const now = nowMs();
        const fadeWin = DESTRUCTION_CONFIG.FRAGMENT_FADE_MS;

        if (perf.batchedRendering) {
            // Single fill() path per color bucket across all opaque shards, then alpha-fading shards
            const buckets = state.renderBuckets;
            for (const arr of buckets.values()) arr.length = 0;
            const fading = [];
            for (let i = 0; i < body.length; i++) {
                const bd = body[i];
                if (!bd || !bd.isDestructibleDebris || !bd.vertices || bd.vertices.length < 3) continue;
                if (vp && !isInViewport(bd.position, vp, bd._debrisSize || 48)) continue;
                const rem = (bd._debrisExpireAt || 0) - now;
                if (rem <= 0) continue;
                if (rem < fadeWin) {
                    fading.push({ bd, frac: Math.max(0, rem / fadeWin) });
                    continue;
                }
                const fill = bd.fillStyle || (typeof color !== "undefined" && color.block) || "#3c434d";
                let list = buckets.get(fill);
                if (!list) {
                    list = [];
                    buckets.set(fill, list);
                }
                list.push(bd);
            }
            ctx.save();
            for (const [fill, list] of buckets.entries()) {
                if (list.length === 0) continue;
                ctx.beginPath();
                for (let k = 0; k < list.length; k++) {
                    const verts = list[k].vertices;
                    ctx.moveTo(verts[0].x, verts[0].y);
                    for (let v = 1; v < verts.length; v++) {
                        ctx.lineTo(verts[v].x, verts[v].y);
                    }
                    ctx.closePath();
                }
                ctx.fillStyle = fill;
                ctx.fill();
                if (typeof localSettings === "undefined" || !localSettings.isHideHUD) {
                    ctx.lineWidth = 1.6;
                    ctx.strokeStyle = (typeof color !== "undefined" && color.blockS) || "#22262d";
                    ctx.stroke();
                }
            }
            for (let f = 0; f < fading.length; f++) {
                const { bd, frac } = fading[f];
                const verts = bd.vertices;
                const scale = 0.35 + frac * 0.65;
                const cx = bd.position.x;
                const cy = bd.position.y;
                ctx.globalAlpha = frac * 0.92;
                ctx.beginPath();
                ctx.moveTo(cx + (verts[0].x - cx) * scale, cy + (verts[0].y - cy) * scale);
                for (let v = 1; v < verts.length; v++) {
                    ctx.lineTo(cx + (verts[v].x - cx) * scale, cy + (verts[v].y - cy) * scale);
                }
                ctx.closePath();
                ctx.fillStyle = bd.fillStyle || (typeof color !== "undefined" && color.block) || "#3c434d";
                ctx.fill();
            }
            ctx.restore();
        } else {
            ctx.save();
            for (let i = 0; i < body.length; i++) {
                const bd = body[i];
                if (!bd || !bd.isDestructibleDebris || !bd.vertices || bd.vertices.length < 3) continue;
                if (vp && !isInViewport(bd.position, vp, bd._debrisSize || 48)) continue;
                const rem = (bd._debrisExpireAt || 0) - now;
                if (rem <= 0) continue;
                const frac = rem < fadeWin ? Math.max(0, rem / fadeWin) : 1;
                const scale = rem < fadeWin ? (0.35 + frac * 0.65) : 1;
                const cx = bd.position.x;
                const cy = bd.position.y;
                const verts = bd.vertices;
                ctx.globalAlpha = frac;
                ctx.beginPath();
                ctx.moveTo(cx + (verts[0].x - cx) * scale, cy + (verts[0].y - cy) * scale);
                for (let v = 1; v < verts.length; v++) {
                    ctx.lineTo(cx + (verts[v].x - cx) * scale, cy + (verts[v].y - cy) * scale);
                }
                ctx.closePath();
                ctx.fillStyle = bd.fillStyle || (typeof color !== "undefined" && color.block) || "#3c434d";
                ctx.fill();
                if (typeof localSettings === "undefined" || !localSettings.isHideHUD) {
                    ctx.lineWidth = 1.6;
                    ctx.strokeStyle = bd.strokeStyle || (typeof color !== "undefined" && color.blockS) || "#22262d";
                    ctx.stroke();
                }
            }
            ctx.restore();
        }
    }

    function drawRegenHints() {
        if (!state.active || (typeof simulation !== "undefined" && simulation.onTitlePage) || typeof ctx === "undefined") return;
        const now = nowMs();
        const perf = getPerfConfig();
        const vp = perf.offscreenCulling ? getViewportWorldBounds(160) : null;

        // 1. Draw stored line-segment cracks on damaged surviving wall tiles
        if (state.damagedTiles.size > 0) {
            ctx.save();
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            for (const tile of state.damagedTiles) {
                if (!tile || state.brokenById.has(tile.tileId) || !tile._cracks || tile._cracks.length === 0) {
                    state.damagedTiles.delete(tile);
                    continue;
                }
                if (vp && !isInViewport(tile.position, vp, 90)) continue;
                const dmgRatio = Math.max(0.15, Math.min(1, 1 - (tile._hp / (tile._maxHp || 1))));
                ctx.strokeStyle = `rgba(20, 24, 30, ${(0.28 + dmgRatio * 0.52).toFixed(3)})`;
                ctx.lineWidth = 1.1 + dmgRatio * 1.4;
                ctx.beginPath();
                const cracks = tile._cracks;
                for (let i = 0; i < cracks.length; i++) {
                    const cr = cracks[i];
                    ctx.moveTo(cr.x0, cr.y0);
                    ctx.lineTo(cr.x1, cr.y1);
                    ctx.lineTo(cr.x2, cr.y2);
                }
                ctx.stroke();
            }
            ctx.restore();
        }

        // 1b. Draw cracks on damaged dynamic physics blocks (rotated with body)
        if (state.damagedBlocks.size > 0 && typeof body !== "undefined") {
            for (const bd of state.damagedBlocks) {
                if (!bd || !bd._blockCracks || bd._blockCracks.length === 0 || body.indexOf(bd) === -1) {
                    state.damagedBlocks.delete(bd);
                    continue;
                }
                if (vp && !isInViewport(bd.position, vp, 90)) continue;
                const dmgRatio = Math.max(0.18, Math.min(1, 1 - (bd._blockHp / (bd._blockMaxHp || 1))));
                ctx.save();
                ctx.translate(bd.position.x, bd.position.y);
                ctx.rotate(bd.angle || 0);
                ctx.lineCap = "round";
                ctx.lineJoin = "round";
                ctx.strokeStyle = `rgba(20, 24, 30, ${(0.34 + dmgRatio * 0.56).toFixed(3)})`;
                ctx.lineWidth = 1.2 + dmgRatio * 1.5;
                ctx.beginPath();
                const cracks = bd._blockCracks;
                for (let i = 0; i < cracks.length; i++) {
                    const cr = cracks[i];
                    ctx.moveTo(cr.x0, cr.y0);
                    ctx.lineTo(cr.x1, cr.y1);
                    ctx.lineTo(cr.x2, cr.y2);
                }
                ctx.stroke();
                ctx.restore();
            }
        }

        // 2. Broken walls/floors stay clean (no grid pattern rendered behind destroyed tiles)

        // 3. Draw cosmetic dust / tiny chip particles (zero physics bodies)
        if (state.particles.length > 0) {
            ctx.save();
            if (perf.batchedRendering) {
                const buckets = state.renderBuckets;
                for (const arr of buckets.values()) arr.length = 0;
                for (let i = 0; i < state.particles.length; i++) {
                    const p = state.particles[i];
                    if (vp && !isInViewport(p, vp, 24)) continue;
                    let list = buckets.get(p.color);
                    if (!list) {
                        list = [];
                        buckets.set(p.color, list);
                    }
                    list.push(p);
                }
                for (const [col, list] of buckets.entries()) {
                    if (list.length === 0) continue;
                    ctx.fillStyle = col;
                    ctx.beginPath();
                    for (let i = 0; i < list.length; i++) {
                        const p = list[i];
                        const remFrac = Math.max(0, 1 - (now - p.bornAt) / p.lifeMs);
                        if (remFrac <= 0.05) continue;
                        const r = p.size * remFrac * remFrac;
                        ctx.rect(p.x - r * 0.5, p.y - r * 0.5, r, r);
                    }
                    ctx.fill();
                }
            } else {
                for (let i = 0; i < state.particles.length; i++) {
                    const p = state.particles[i];
                    if (vp && !isInViewport(p, vp, 24)) continue;
                    const remFrac = Math.max(0, 1 - (now - p.bornAt) / p.lifeMs);
                    const r = p.size * remFrac;
                    ctx.globalAlpha = remFrac;
                    ctx.fillStyle = p.color;
                    ctx.fillRect(p.x - r * 0.5, p.y - r * 0.5, r, r);
                }
            }
            ctx.restore();
        }
    }

    function resolveTileForNetwork(tileId, cx, cy, searchBrokenOnly = false) {
        const hasCoords = Number.isFinite(cx) && Number.isFinite(cy);
        if (searchBrokenOnly) {
            const directEntry = state.brokenById.get(tileId);
            if (directEntry && (!hasCoords || Math.hypot(directEntry.tile.position.x - cx, directEntry.tile.position.y - cy) <= 110)) {
                return tileId;
            }
            if (!hasCoords) return directEntry ? tileId : null;
            let bestId = null;
            let bestDist = 72;
            for (const [id, entry] of state.brokenById.entries()) {
                const d = Math.hypot(entry.tile.position.x - cx, entry.tile.position.y - cy);
                if (d < bestDist) { bestDist = d; bestId = id; }
            }
            return bestId;
        }
        const direct = state.tilesById.get(tileId);
        if (direct && (!hasCoords || Math.hypot(direct.position.x - cx, direct.position.y - cy) <= 110)) {
            return direct;
        }
        if (!hasCoords) return direct || null;
        let best = null;
        let bestDist = 72;
        for (const tile of state.tilesById.values()) {
            const d = Math.hypot(tile.position.x - cx, tile.position.y - cy);
            if (d < bestDist) { bestDist = d; best = tile; }
        }
        return best;
    }

    function exportBrokenState() {
        const now = nowMs();
        const out = [];
        for (const [tileId, entry] of state.brokenById.entries()) {
            const rem = Math.max(100, Math.round(entry.restoreAt - now));
            out.push([tileId, rem, Math.round(entry.tile.position.x), Math.round(entry.tile.position.y)]);
        }
        return out;
    }

    function applyBrokenState(list) {
        if (!state.active || !Array.isArray(list)) return;
        const wanted = new Map();
        for (let i = 0; i < list.length; i++) {
            const item = list[i];
            if (!Array.isArray(item) || !item[0]) continue;
            const tile = resolveTileForNetwork(String(item[0]), Number(item[2]), Number(item[3]), false);
            if (tile) wanted.set(tile.tileId, Number(item[1]) || REGEN_MS);
        }
        for (const tileId of Array.from(state.brokenById.keys())) {
            if (!wanted.has(tileId)) {
                restoreTile(tileId, { fromNetwork: true });
            }
        }
        const now = nowMs();
        for (const [tileId, rem] of wanted.entries()) {
            if (state.brokenById.has(tileId)) {
                const e = state.brokenById.get(tileId);
                e.restoreAt = now + rem;
                e.regenElapsedMs = Math.max(0, REGEN_MS - rem);
            } else {
                const tile = state.tilesById.get(tileId);
                if (tile) {
                    breakTile(tile, tile.position, 8, {
                        fromNetwork: true,
                        suppressDebris: true,
                        remainingMs: rem,
                    });
                }
            }
        }
    }

    function applyNetworkBreak(tileId, remainingMs = REGEN_MS, cx = NaN, cy = NaN) {
        if (!state.active) return false;
        const tile = resolveTileForNetwork(tileId, cx, cy, false);
        if (!tile) return false;
        return breakTile(tile, tile.position, 9, {
            fromNetwork: true,
            remainingMs,
            immediate: true,
        });
    }

    function applyNetworkRestore(tileId, cx = NaN, cy = NaN) {
        if (!state.active) return false;
        const resolvedId = resolveTileForNetwork(tileId, cx, cy, true);
        if (!resolvedId) return false;
        return restoreTile(resolvedId, { fromNetwork: true });
    }

    function applyNetworkCrack(tileId, cx = NaN, cy = NaN, hx = NaN, hy = NaN, dmg = 1, hpRatio = 0.7, seed = 1) {
        if (!state.active) return false;
        const tile = resolveTileForNetwork(tileId, cx, cy, false);
        if (!tile || state.brokenById.has(tile.tileId)) return false;
        const maxHp = tile._maxHp || 4;
        const nextHp = maxHp * Math.max(0.02, Math.min(1, Number(hpRatio) || 0.7));
        if (tile._hp == null || nextHp < tile._hp) tile._hp = nextHp;
        const hitPos = (Number.isFinite(hx) && Number.isFinite(hy)) ? { x: hx, y: hy } : tile.position;
        addTileCrack(tile, hitPos, Number(dmg) || 1, { seed });
        emitDustBurst(hitPos.x, hitPos.y, 10, 1, hitPos);
        return true;
    }

    function applyNetworkBlockCrack(bd, hx = NaN, hy = NaN, dmg = 1, hpRatio = 0.7, seed = 1) {
        if (!state.active || !bd || shouldSkipDynamicBlock(bd)) return false;
        ensureBlockHp(bd);
        const maxHp = bd._blockMaxHp || 4;
        const nextHp = maxHp * Math.max(0.02, Math.min(1, Number(hpRatio) || 0.7));
        if (bd._blockHp == null || nextHp < bd._blockHp) bd._blockHp = nextHp;
        const hitPos = (Number.isFinite(hx) && Number.isFinite(hy)) ? { x: hx, y: hy } : bd.position;
        addBlockCrack(bd, hitPos, Number(dmg) || 1, { seed });
        emitDustBurst(hitPos.x, hitPos.y, 9, 1, hitPos);
        return true;
    }

    function exportCrackState() {
        const out = [];
        for (const tile of state.damagedTiles) {
            if (!tile || !tile.tileId || state.brokenById.has(tile.tileId)) continue;
            if (!tile._cracks || !tile._cracks.length) continue;
            const maxHp = tile._maxHp || 4;
            const hpRatio = Math.max(0.02, Math.min(1, (tile._hp != null ? tile._hp : maxHp) / maxHp));
            out.push([
                tile.tileId,
                Math.round(tile.position.x),
                Math.round(tile.position.y),
                Math.round(hpRatio * 100) / 100,
                tile._cracks.length,
            ]);
            if (out.length >= 160) break;
        }
        return out;
    }

    function applyCrackState(list) {
        if (!state.active || !Array.isArray(list)) return;
        for (let i = 0; i < list.length; i++) {
            const row = list[i];
            if (!Array.isArray(row) || !row[0]) continue;
            const tile = resolveTileForNetwork(String(row[0]), Number(row[1]), Number(row[2]), false);
            if (!tile || state.brokenById.has(tile.tileId)) continue;
            const maxHp = tile._maxHp || 4;
            const hpRatio = Math.max(0.02, Math.min(1, Number(row[3]) || 0.6));
            tile._hp = maxHp * hpRatio;
            const needed = Math.max(1, Math.min(DESTRUCTION_CONFIG.MAX_CRACKS_PER_TILE, (row[4] | 0) || 1));
            const cur = tile._cracks ? tile._cracks.length : 0;
            if (cur < needed) {
                addTileCrack(tile, tile.position, needed - cur, { seed: 4242 + i });
            }
        }
    }

    return {
        CONFIG: DESTRUCTION_CONFIG,
        REGEN_MS,
        initLevel,
        reset,
        subdivideNewMapBodies,
        populateMapPath,
        getMinimapLoops: () => state.cachedMinimapLoops,
        getFragmentCount: countDebris,
        trimExcessDebris,
        breakWall,
        damageRadius,
        damageSegment,
        damageTile,
        damageBlock,
        damageBlocksInRadius,
        breakDynamicBlock,
        breakTile,
        restoreTile,
        ensurePointHasFloor,
        onCollisionStart,
        update,
        drawFragments,
        drawRegenHints,
        exportBrokenState,
        applyBrokenState,
        exportCrackState,
        applyCrackState,
        applyNetworkBreak,
        applyNetworkRestore,
        applyNetworkCrack,
        applyNetworkBlockCrack,
        hasWallAtPoint,
        queryWallsRay,
        queryWallsInAABB,
        isActive: () => state.active,
        isEnabled: isTerrainEnabled,
        isTileBroken: (tileId) => state.brokenById.has(tileId),
        setEnabled: (val) => { state.enabled = !!val; },
        getBrokenCount: () => state.brokenById.size,
        getTileCount: () => state.tilesById.size,
        getParticleCount: () => state.particles.length,
        getFractureQueueLength: () => state.fractureQueue.length,
        setListeners: (cbs = {}) => {
            state.listeners.onBreak = cbs.onBreak || null;
            state.listeners.onRestore = cbs.onRestore || null;
            state.listeners.onBlockBreak = cbs.onBlockBreak || null;
            state.listeners.onCrack = cbs.onCrack || null;
            state.listeners.onBlockCrack = cbs.onBlockCrack || null;
        },
        _test: {
            appendRectGroupLoops,
            tracePolyGroupLoops,
            clipPolyToBox,
            getPerfConfig,
            getPatternLibrary: () => PREBAKED_PATTERNS,
            prebakeVoronoiPatterns,
            convexHull,
            capConvexVerts,
            computeMaterial,
            isPlayerNearTile,
        },
    };
})();

if (typeof module === "object" && module.exports) {
    module.exports = { destructibleTerrain, DESTRUCTION_CONFIG };
    // Preserve direct destructibleTerrain property access on require() for existing tests (mp-core.test.mjs)
    module.exports.appendRectGroupLoops = destructibleTerrain.populateMapPath ? destructibleTerrain._test.appendRectGroupLoops : undefined;
    Object.assign(module.exports, destructibleTerrain);
}
if (typeof window !== "undefined") {
    window.DESTRUCTION_CONFIG = DESTRUCTION_CONFIG;
    window.destructibleTerrain = destructibleTerrain;
}
