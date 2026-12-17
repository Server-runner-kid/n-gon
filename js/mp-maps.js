(function () {
  'use strict';

  function addMapBlock(x, y, w, h, opts) {
    spawn.mapRect(x, y, w, h);
    const bd = map[map.length - 1];
    if (!bd) return null;
    if (opts) {
      if (opts.noBreak) {
        bd.isLobbyWall = true;
        bd.isNoBreak = true;
      }
      if (opts.pedestal) bd.isStagingPedestal = true;
      if (opts.gate) bd.isReadyGate = true;
      if (opts.label) bd.mpTag = opts.label;
    }
    return bd;
  }

  function resetMpLevelMeta() {
    if (typeof level === 'undefined') return;
    level.mpStaging = null;
    level.mpArenaSpawns = null;
    level.mpTeamSpawns = null;
    level.mpRaceCheckpoints = null;
    level.mpLosZone = null;
    level.mpBossAnchor = null;
    level.mpArenaMode = false;
  }

  function buildStagingRoom(cfg) {
    const x0 = cfg.x0;
    const yFloor = cfg.yFloor != null ? cfg.yFloor : -100;
    const width = cfg.width || 1040;
    const height = cfg.height || 520;
    const yTop = yFloor - height;
    const wallT = 120;

    // Sealed, indestructible armory chamber
    addMapBlock(x0 - wallT, yTop - wallT, width + wallT * 2, wallT, { noBreak: true }); // ceiling
    addMapBlock(x0 - wallT, yFloor, width + wallT * 2, wallT, { noBreak: true }); // floor
    addMapBlock(x0 - wallT, yTop, wallT, height, { noBreak: true }); // left wall
    addMapBlock(x0 + width, yTop, wallT, height, { noBreak: true }); // right wall

    // Pedestal plinths (4 clear stations)
    const pedestals = [
      { kind: 'gun', label: 'WEAPONS', color: '#f97316', x: x0 + 170, y: yFloor, radius: 74 },
      { kind: 'field', label: 'FIELD', color: '#0ea5e9', x: x0 + 350, y: yFloor, radius: 74 },
      { kind: 'tech', label: 'TECH', color: '#a855f7', x: x0 + 530, y: yFloor, radius: 74 },
      { kind: 'class', label: 'CLASS', color: '#10b981', x: x0 + 710, y: yFloor, radius: 74 },
    ];
    for (let i = 0; i < pedestals.length; i++) {
      const p = pedestals[i];
      addMapBlock(p.x - 42, yFloor - 18, 84, 18, { noBreak: true, pedestal: true });
    }

    const readyGate = {
      x: x0 + width - 135,
      y: yFloor,
      width: 96,
      height: 165,
    };
    addMapBlock(readyGate.x - 8, yFloor - 12, readyGate.width + 16, 12, { noBreak: true, gate: true });

    const spawnPt = { x: x0 + 80, y: yFloor - 60 };
    level.mpStaging = {
      active: true,
      mode: cfg.mode,
      x0,
      x1: x0 + width,
      yTop,
      yFloor,
      spawnPt,
      pedestals,
      readyGate,
      arenaSpawns: cfg.arenaSpawns || [],
      redSpawns: cfg.redSpawns || [],
      blueSpawns: cfg.blueSpawns || [],
    };
    return level.mpStaging;
  }

  function drawStagingRoomLayer(isForeground) {
    const st = typeof level !== 'undefined' ? level.mpStaging : null;
    if (!st || !st.active || typeof ctx === 'undefined') return;
    const mpm = typeof window !== 'undefined' ? window.ngonMPModes : null;
    const sInfo = mpm && typeof mpm.getStagingHudState === 'function' ? mpm.getStagingHudState() : null;
    const t = typeof simulation !== 'undefined' ? (simulation.cycle || 0) : 0;

    ctx.save();
    if (!isForeground) {
      // Crisp bright laboratory room interior
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(st.x0, st.yTop, st.x1 - st.x0, st.yFloor - st.yTop);

      // Subtle architectural blueprint grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = st.x0 + 64; gx < st.x1; gx += 64) {
        ctx.moveTo(gx, st.yTop);
        ctx.lineTo(gx, st.yFloor);
      }
      for (let gy = st.yTop + 64; gy < st.yFloor; gy += 64) {
        ctx.moveTo(st.x0, gy);
        ctx.lineTo(st.x1, gy);
      }
      ctx.stroke();

      // Header placard
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 22px Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('ARMORY STAGING ROOM', st.x0 + 34, st.yTop + 48);
      ctx.fillStyle = '#475569';
      ctx.font = '600 13px Arial, sans-serif';
      ctx.fillText('Press [G] at pedestals to draft your loadout, then enter the Ready Gate.', st.x0 + 34, st.yTop + 72);

      // Pedestal glowing holo columns
      for (let i = 0; i < st.pedestals.length; i++) {
        const ped = st.pedestals[i];
        const pulse = 0.72 + 0.22 * Math.sin(t * 0.08 + i * 1.3);
        const grad = ctx.createLinearGradient(0, ped.y - 140, 0, ped.y - 18);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(1, ped.color + '44');
        ctx.fillStyle = grad;
        ctx.fillRect(ped.x - 32, ped.y - 140, 64, 122);

        // Floating geometric emblem
        const bob = Math.sin(t * 0.07 + i) * 5;
        ctx.save();
        ctx.translate(ped.x, ped.y - 72 + bob);
        ctx.strokeStyle = ped.color;
        ctx.lineWidth = 2.5;
        ctx.globalAlpha = pulse;
        ctx.beginPath();
        if (ped.kind === 'gun') {
          ctx.rect(-14, -14, 28, 28);
        } else if (ped.kind === 'field') {
          ctx.arc(0, 0, 15, 0, Math.PI * 2);
        } else if (ped.kind === 'tech') {
          ctx.moveTo(0, -17); ctx.lineTo(15, 0); ctx.lineTo(0, 17); ctx.lineTo(-15, 0); ctx.closePath();
        } else {
          ctx.moveTo(0, -16); ctx.lineTo(15, 12); ctx.lineTo(-15, 12); ctx.closePath();
        }
        ctx.stroke();
        ctx.restore();

        // Pedestal title + live count
        ctx.textAlign = 'center';
        ctx.fillStyle = '#0f172a';
        ctx.font = '700 13px Arial, sans-serif';
        ctx.fillText(ped.label, ped.x, ped.y - 154);

        if (sInfo && sInfo.counts) {
          let sub = '';
          if (ped.kind === 'gun') sub = `${sInfo.counts.gun} / ${sInfo.limits.gunPicks}`;
          else if (ped.kind === 'field') sub = `${sInfo.counts.field} / ${sInfo.limits.fieldPicks}`;
          else if (ped.kind === 'tech') sub = `${sInfo.counts.tech} / ${sInfo.limits.techPicks}`;
          else sub = sInfo.counts.className || 'Optional';
          ctx.fillStyle = ped.color;
          ctx.font = '700 12px Arial, sans-serif';
          ctx.fillText(sub, ped.x, ped.y - 137);
        }
      }

      // Ready Gate Portal
      const rg = st.readyGate;
      const isReady = !!(sInfo && sInfo.localReady);
      const rgColor = isReady ? '#10b981' : '#06b6d4';
      ctx.fillStyle = isReady ? 'rgba(16, 185, 129, 0.22)' : 'rgba(6, 182, 212, 0.18)';
      ctx.beginPath();
      ctx.moveTo(rg.x, rg.y - 12);
      ctx.lineTo(rg.x, rg.y - rg.height + 36);
      ctx.quadraticCurveTo(rg.x + rg.width / 2, rg.y - rg.height - 14, rg.x + rg.width, rg.y - rg.height + 36);
      ctx.lineTo(rg.x + rg.width, rg.y - 12);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = rgColor;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 13px Arial, sans-serif';
      ctx.fillText(isReady ? 'READY!' : 'READY GATE', rg.x + rg.width / 2, rg.y - rg.height - 20);
      if (sInfo) {
        ctx.fillStyle = isReady ? '#059669' : '#0284c7';
        ctx.font = '700 12px Arial, sans-serif';
        ctx.fillText(`${sInfo.readyCount} / ${sInfo.totalCount}`, rg.x + rg.width / 2, rg.y - rg.height - 3);
      }
    } else if (sInfo && sInfo.promptText) {
      // Foreground world prompt above nearest interactable
      const target = sInfo.nearGate ? { x: st.readyGate.x + st.readyGate.width / 2, y: st.readyGate.y - 105 } : sInfo.nearPedestal;
      if (target) {
        ctx.font = '700 13px Arial, sans-serif';
        const w = ctx.measureText(sInfo.promptText).width + 20;
        const bx = target.x - w / 2;
        const by = target.y - 122;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(bx, by, w, 26, 4) : ctx.rect(bx, by, w, 26);
        ctx.fill();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sInfo.promptText, target.x, by + 13);
      }
    }
    ctx.restore();
  }

  function installMaps() {
    if (typeof level === 'undefined' || !level.maps) return false;

    // 1. FFA PvP Arena: symmetrical 3-tier combat arena + lower pit + destructible center fortress
    level.maps.mp_pvp_arena = function () {
      resetMpLevelMeta();
      level.mpArenaMode = true;
      level.disableExit = true;
      document.body.style.backgroundColor = '#dfe4ea';

      const arenaSpawns = [
        { x: -940, y: 50 },
        { x: 940, y: 50 },
        { x: -740, y: -210 },
        { x: 740, y: -210 },
        { x: -780, y: -550 },
        { x: 780, y: -550 },
        { x: 0, y: -520 },
        { x: 0, y: 370 },
      ];
      level.mpArenaSpawns = arenaSpawns;

      const st = buildStagingRoom({
        x0: -2550,
        yFloor: -100,
        width: 1040,
        height: 520,
        mode: 'pvp_arena',
        arenaSpawns,
      });

      // Outer containment hull (destructible & 15s regenerating!)
      addMapBlock(-1250, -1080, 2600, 120); // ceiling
      addMapBlock(-1250, -960, 120, 1520); // left boundary
      addMapBlock(1230, -960, 120, 1520);  // right boundary
      addMapBlock(-1250, 460, 2600, 140);  // sub-pit base floor

      // Flanking lower decks with pit gap in middle
      addMapBlock(-1130, 120, 680, 90);
      addMapBlock(550, 120, 680, 90);

      // Sub-pit bridges & ramps
      addMapBlock(-380, 310, 220, 40);
      addMapBlock(260, 310, 220, 40);
      addMapBlock(-180, 180, 460, 48); // mid pit bridge

      // Mid-tier side decks
      addMapBlock(-960, -140, 420, 56);
      addMapBlock(640, -140, 420, 56);

      // Central destructible combat bunker & cover pillars
      addMapBlock(-280, -160, 660, 52);
      addMapBlock(-220, -340, 48, 180); // left bunker wall
      addMapBlock(270, -340, 48, 180);  // right bunker wall
      addMapBlock(-360, -450, 820, 46); // top sniper bridge

      // Upper flank perches
      addMapBlock(-940, -480, 320, 46);
      addMapBlock(720, -480, 320, 46);

      // Corner step-ups
      addMapBlock(-1130, -320, 130, 36);
      addMapBlock(1100, -320, 130, 36);

      level.setPosToSpawn(st.spawnPt.x, st.spawnPt.y);
      level.exit.x = 1e7;
      level.exit.y = 1e7;
      level.defaultZoom = 1650;
      simulation.zoomTransition(level.defaultZoom, 1);
      simulation.fallHeight = 1600;

      level.custom = () => {
        drawStagingRoomLayer(false);
      };
      level.customTopLayer = () => {
        drawStagingRoomLayer(true);
      };
    };

    // 2. Team Deathmatch Compound: large symmetrical Red vs Blue squad arena
    level.maps.mp_tdm_arena = function () {
      resetMpLevelMeta();
      level.mpArenaMode = true;
      level.disableExit = true;
      document.body.style.backgroundColor = '#dde3eb';

      const redSpawns = [
        { x: -1780, y: 50 },
        { x: -1540, y: 50 },
        { x: -1700, y: -260 },
        { x: -1420, y: -560 },
        { x: -1160, y: -220 },
      ];
      const blueSpawns = [
        { x: 1880, y: 50 },
        { x: 1640, y: 50 },
        { x: 1800, y: -260 },
        { x: 1520, y: -560 },
        { x: 1260, y: -220 },
      ];
      level.mpTeamSpawns = { red: redSpawns, blue: blueSpawns };
      level.mpArenaSpawns = [...redSpawns, ...blueSpawns];

      const st = buildStagingRoom({
        x0: -3450,
        yFloor: -100,
        width: 1040,
        height: 520,
        mode: 'tdm',
        arenaSpawns: level.mpArenaSpawns,
        redSpawns,
        blueSpawns,
      });

      // Outer compound hull (x: -2050..2150)
      addMapBlock(-2050, -1180, 4200, 120); // ceiling
      addMapBlock(-2050, -1060, 120, 1620); // left boundary
      addMapBlock(2030, -1060, 120, 1620);  // right boundary
      addMapBlock(-2050, 460, 4200, 140);   // underpass floor

      // Red West Base
      addMapBlock(-1930, 120, 860, 90);
      addMapBlock(-1820, -190, 520, 52);
      addMapBlock(-1680, -490, 440, 48);
      addMapBlock(-1220, -60, 64, 180);  // Red breachable bunker wall
      addMapBlock(-1020, -290, 260, 44); // Red push ramp

      // Contested Mid Fortress + Underpass
      addMapBlock(-520, 160, 1140, 64);  // Main mid floor
      addMapBlock(-460, -150, 440, 48);  // West mid deck
      addMapBlock(120, -150, 440, 48);   // East mid deck
      addMapBlock(26, -340, 48, 500);    // Central destructible divider column!
      addMapBlock(-560, -470, 1220, 48); // High catwalk bridge
      addMapBlock(-780, 310, 240, 44);   // West underpass step
      addMapBlock(640, 310, 240, 44);    // East underpass step
      addMapBlock(-240, 340, 580, 44);   // Lower contested core platform

      // Blue East Base (mirrored)
      addMapBlock(1170, 120, 860, 90);
      addMapBlock(1400, -190, 520, 52);
      addMapBlock(1340, -490, 440, 48);
      addMapBlock(1256, -60, 64, 180);   // Blue breachable bunker wall
      addMapBlock(860, -290, 260, 44);   // Blue push ramp

      level.setPosToSpawn(st.spawnPt.x, st.spawnPt.y);
      level.exit.x = 1e7;
      level.exit.y = 1e7;
      level.defaultZoom = 1720;
      simulation.zoomTransition(level.defaultZoom, 1);
      simulation.fallHeight = 1600;

      level.custom = () => {
        ctx.save();
        // Team sector background tints
        ctx.fillStyle = 'rgba(239, 68, 68, 0.05)';
        ctx.fillRect(-1930, -1060, 980, 1520);
        ctx.fillStyle = 'rgba(59, 130, 246, 0.05)';
        ctx.fillRect(1050, -1060, 980, 1520);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.04)';
        ctx.fillRect(-520, -1060, 1140, 1520);

        ctx.font = '700 28px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(220, 38, 38, 0.25)';
        ctx.fillText('RED BASE', -1540, -820);
        ctx.fillStyle = 'rgba(30, 41, 59, 0.22)';
        ctx.fillText('CONTESTED MID', 50, -820);
        ctx.fillStyle = 'rgba(37, 99, 235, 0.25)';
        ctx.fillText('BLUE BASE', 1640, -820);
        ctx.restore();
        drawStagingRoomLayer(false);
      };
      level.customTopLayer = () => {
        drawStagingRoomLayer(true);
      };
    };

    // 3. Boss Rush Coliseum
    level.maps.mp_boss_coliseum = function () {
      resetMpLevelMeta();
      level.mpArenaMode = true;
      level.disableExit = true;
      document.body.style.backgroundColor = '#e2e0e7';

      const arenaSpawns = [
        { x: -1020, y: 90 },
        { x: -560, y: 90 },
        { x: 560, y: 90 },
        { x: 1020, y: 90 },
        { x: -780, y: -220 },
        { x: 780, y: -220 },
      ];
      level.mpArenaSpawns = arenaSpawns;
      level.mpBossAnchor = { x: 0, y: -360 };

      const st = buildStagingRoom({
        x0: -2850,
        yFloor: -100,
        width: 1040,
        height: 520,
        mode: 'boss_rush',
        arenaSpawns,
      });

      // Grand coliseum outer walls & floor
      addMapBlock(-1450, -1200, 2900, 120);
      addMapBlock(-1450, -1080, 120, 1400);
      addMapBlock(1330, -1080, 120, 1400);
      addMapBlock(-1450, 180, 2900, 160);

      // Tiered boss combat platforms & destructible cover columns
      addMapBlock(-1120, -120, 440, 48);
      addMapBlock(680, -120, 440, 48);
      addMapBlock(-480, -340, 960, 48);
      addMapBlock(-1060, -480, 320, 44);
      addMapBlock(740, -480, 320, 44);

      // Cover pillars that shield players temporarily and regrow in 15s
      addMapBlock(-720, -20, 56, 200);
      addMapBlock(664, -20, 56, 200);
      addMapBlock(-280, -20, 52, 200);
      addMapBlock(228, -20, 52, 200);

      level.setPosToSpawn(st.spawnPt.x, st.spawnPt.y);
      level.exit.x = 1e7;
      level.exit.y = 1e7;
      level.defaultZoom = 1750;
      simulation.zoomTransition(level.defaultZoom, 1);
      simulation.fallHeight = 1500;

      level.custom = () => {
        ctx.save();
        ctx.font = '700 26px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(100, 116, 139, 0.25)';
        ctx.fillText('BOSS COLISEUM', 0, -860);
        ctx.restore();
        drawStagingRoomLayer(false);
      };
      level.customTopLayer = () => {
        drawStagingRoomLayer(true);
      };
    };

    // 4. Level Race Gauntlet (Staging Start -> Multi-Stage Parkour & Destructible Shortcuts -> Exit Vault)
    level.maps.mp_race_gauntlet = function () {
      resetMpLevelMeta();
      level.disableExit = false;
      document.body.style.backgroundColor = '#e2e8f0';

      const arenaSpawns = [{ x: 180, y: -180 }];
      level.mpArenaSpawns = arenaSpawns;
      level.mpRaceCheckpoints = [
        { x: 180, y: -180 },
        { x: 1620, y: -220 },
        { x: 3180, y: -260 },
        { x: 4720, y: -240 },
      ];

      const st = buildStagingRoom({
        x0: -1350,
        yFloor: -100,
        width: 1040,
        height: 520,
        mode: 'race',
        arenaSpawns,
      });

      // Course outer ceiling & start hull
      addMapBlock(-120, -1080, 6800, 120);
      addMapBlock(-120, -960, 120, 1480);
      addMapBlock(6560, -960, 120, 1480);

      // Section 1: Sprint deck & destructible barricade (x: 0..1450)
      addMapBlock(0, -100, 720, 140);
      addMapBlock(460, -340, 48, 240); // Destructible shortcut gate!
      addMapBlock(860, -170, 260, 56);
      addMapBlock(1220, -250, 230, 56);

      // Section 2: Mid-air stepping pillars & upper/lower split (x: 1500..3000)
      addMapBlock(1500, -140, 340, 100); // Checkpoint 1 deck
      addMapBlock(1980, -280, 180, 48);
      addMapBlock(2280, -410, 220, 48);
      addMapBlock(2040, 40, 760, 60);    // Lower backup bridge
      addMapBlock(2660, -290, 220, 48);

      // Section 3: Destructible Labyrinth Breakers (x: 3040..4520)
      addMapBlock(3040, -180, 420, 110); // Checkpoint 2 deck
      addMapBlock(3560, -220, 820, 70);
      addMapBlock(3760, -560, 56, 340);  // Destructible wall 1
      addMapBlock(4040, -560, 56, 340);  // Destructible wall 2
      addMapBlock(4240, -340, 240, 48);

      // Section 4: Climb & Final Sprint to Exit Vault (x: 4580..6560)
      addMapBlock(4580, -160, 380, 100); // Checkpoint 3 deck
      addMapBlock(5080, -270, 220, 48);
      addMapBlock(5420, -380, 220, 48);
      addMapBlock(5760, -240, 220, 48);
      addMapBlock(6020, -180, 540, 160); // Finish Vault deck

      // Safety catch floor far below sections so falls hurt lightly or reset cleanly
      addMapBlock(0, 440, 6560, 120);

      level.setPosToSpawn(st.spawnPt.x, st.spawnPt.y);
      level.exit.x = 6320;
      level.exit.y = -205;
      level.exit.bottomOffset = 25;
      level.defaultZoom = 1600;
      simulation.zoomTransition(level.defaultZoom, 1);
      simulation.fallHeight = 1400;

      level.custom = () => {
        drawStagingRoomLayer(false);
        // Draw checkpoint beacons
        ctx.save();
        for (let i = 1; i < level.mpRaceCheckpoints.length; i++) {
          const cp = level.mpRaceCheckpoints[i];
          ctx.fillStyle = 'rgba(14, 165, 233, 0.14)';
          ctx.fillRect(cp.x - 24, cp.y - 90, 48, 170);
          ctx.fillStyle = '#0284c7';
          ctx.font = '700 12px Arial, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('CP ' + i, cp.x, cp.y - 102);
        }
        ctx.restore();
        level.exit.drawAndCheck();
      };
      level.customTopLayer = () => {
        drawStagingRoomLayer(true);
      };
    };

    // 5. Last One Standing Crucible (Shrinking Crimson Hazard Zone + Multi-Tier Destructible Core)
    level.maps.mp_los_crucible = function () {
      resetMpLevelMeta();
      level.mpArenaMode = true;
      level.disableExit = true;
      document.body.style.backgroundColor = '#dedce4';

      const arenaSpawns = [
        { x: -1080, y: 120 },
        { x: 1080, y: 120 },
        { x: -780, y: -190 },
        { x: 780, y: -190 },
        { x: -460, y: -490 },
        { x: 460, y: -490 },
      ];
      level.mpArenaSpawns = arenaSpawns;
      level.mpLosZone = {
        initialMinX: -1350,
        initialMaxX: 1350,
        minX: -1350,
        maxX: 1350,
        minHalfWidth: 240,
        ceilY: -1040,
        floorY: 540,
      };

      const st = buildStagingRoom({
        x0: -2850,
        yFloor: -100,
        width: 1040,
        height: 520,
        mode: 'los',
        arenaSpawns,
      });

      // Crucible walls
      addMapBlock(-1450, -1140, 2900, 120);
      addMapBlock(-1450, -1020, 120, 1680);
      addMapBlock(1330, -1020, 120, 1680);
      addMapBlock(-1450, 500, 2900, 140);

      // Multi-tier arena focusing inward toward x=0
      addMapBlock(-1220, 200, 740, 76);
      addMapBlock(480, 200, 740, 76);
      addMapBlock(-340, 280, 680, 64);

      addMapBlock(-920, -120, 420, 48);
      addMapBlock(500, -120, 420, 48);
      addMapBlock(-320, -160, 640, 52);

      // Central spire & destructible shields
      addMapBlock(-560, -440, 320, 44);
      addMapBlock(240, -440, 320, 44);
      addMapBlock(-220, -640, 440, 44);
      addMapBlock(-160, -340, 42, 180);
      addMapBlock(118, -340, 42, 180);

      level.setPosToSpawn(st.spawnPt.x, st.spawnPt.y);
      level.exit.x = 1e7;
      level.exit.y = 1e7;
      level.defaultZoom = 1680;
      simulation.zoomTransition(level.defaultZoom, 1);
      simulation.fallHeight = 1600;

      level.custom = () => {
        drawStagingRoomLayer(false);
      };
      level.customTopLayer = () => {
        drawStagingRoomLayer(true);
        const z = level.mpLosZone;
        if (z) {
          ctx.save();
          // Crimson storm outside [minX, maxX]
          ctx.fillStyle = 'rgba(220, 38, 38, 0.22)';
          if (z.minX > z.initialMinX) {
            ctx.fillRect(z.initialMinX - 200, z.ceilY, (z.minX - (z.initialMinX - 200)), z.floorY - z.ceilY);
          }
          if (z.maxX < z.initialMaxX) {
            ctx.fillRect(z.maxX, z.ceilY, (z.initialMaxX + 200 - z.maxX), z.floorY - z.ceilY);
          }
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(z.minX, z.ceilY); ctx.lineTo(z.minX, z.floorY);
          ctx.moveTo(z.maxX, z.ceilY); ctx.lineTo(z.maxX, z.floorY);
          ctx.stroke();
          ctx.restore();
        }
      };
    };

    return true;
  }

  installMaps();
  window.ngonMPMaps = { installMaps, resetMpLevelMeta, buildStagingRoom };
})();
