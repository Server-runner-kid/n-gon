/* ==========================================================================
   n-gon Mobile Touch Controls, Multi-Touch Aiming & Layout Editor
   - Auto-detects touch devices with Settings override (auto / on / off)
   - Left virtual joystick (floating or anchored) + tap/drag open canvas to aim
   - Dedicated multi-touch buttons for all gameplay, HUD, MP chat, and testing
   - Auto-fit scaling + Landscape & Portrait profiles + Drag-and-drop Editor
   ========================================================================== */
(function (root) {
  "use strict";

  const STYLE_ID = "ngon-mobile-style";
  const ROOT_ID = "ngon-mobile-root";
  const EDITOR_BAR_ID = "ngon-mobile-editor-bar";
  const TEST_DRAWER_ID = "ngon-mobile-test-drawer";

  const CONTROL_SPECS = [
    { id: "joystick", label: "Move Stick", kind: "stick", w: 124, h: 124, group: "move" },
    { id: "fire", label: "Fire", short: "FIRE", kind: "hold", flag: "fire", w: 76, h: 76, group: "combat", accent: true },
    { id: "altFire", label: "Alt Fire", short: "ALT", kind: "hold", flag: "altFire", w: 64, h: 64, group: "combat" },
    { id: "field", label: "Field", short: "FIELD", kind: "hold", flag: "field", w: 70, h: 70, group: "combat" },
    { id: "jump", label: "Jump", short: "JUMP", kind: "hold", flag: "up", w: 78, h: 78, group: "combat" },
    { id: "crouch", label: "Crouch", short: "CROUCH", kind: "hold", flag: "down", w: 50, h: 50, group: "combat" },
    { id: "pickup", label: "Pickup", short: "GRAB", kind: "hold", flag: "pickup", w: 52, h: 52, group: "combat" },
    { id: "ping", label: "Ping", short: "PING", kind: "tap", w: 48, h: 42, group: "utility" },
    { id: "pause", label: "Pause", short: "PAUSE", kind: "tap", w: 54, h: 36, group: "system" },
    { id: "chat", label: "Chat", short: "CHAT", kind: "tap", w: 50, h: 36, group: "system" },
    { id: "fullscreen", label: "Fullscreen", short: "FULL", kind: "tap", w: 48, h: 36, group: "system" },
    { id: "testing", label: "Testing", short: "TEST", kind: "tap", w: 50, h: 36, group: "system" },
  ];

  const LAYOUT_VERSION = 3;

  const DEFAULT_LAYOUTS = {
    landscape: {
      joystick:   { xPct: 0.130, yPct: 0.72 },
      jump:       { xPct: 0.910, yPct: 0.82 },
      fire:       { xPct: 0.905, yPct: 0.52 },
      altFire:    { xPct: 0.805, yPct: 0.61 },
      field:      { xPct: 0.795, yPct: 0.83 },
      pickup:     { xPct: 0.695, yPct: 0.83 },
      crouch:     { xPct: 0.700, yPct: 0.63 },
      ping:       { xPct: 0.720, yPct: 0.44 },
      chat:       { xPct: 0.380, yPct: 0.06 },
      pause:      { xPct: 0.465, yPct: 0.06 },
      fullscreen: { xPct: 0.550, yPct: 0.06 },
      testing:    { xPct: 0.635, yPct: 0.06 },
    },
    portrait: {
      joystick:   { xPct: 0.175, yPct: 0.83 },
      jump:       { xPct: 0.855, yPct: 0.85 },
      fire:       { xPct: 0.855, yPct: 0.72 },
      altFire:    { xPct: 0.640, yPct: 0.73 },
      field:      { xPct: 0.630, yPct: 0.86 },
      pickup:     { xPct: 0.435, yPct: 0.86 },
      crouch:     { xPct: 0.450, yPct: 0.74 },
      ping:       { xPct: 0.480, yPct: 0.62 },
      chat:       { xPct: 0.270, yPct: 0.22 },
      pause:      { xPct: 0.425, yPct: 0.22 },
      fullscreen: { xPct: 0.580, yPct: 0.22 },
      testing:    { xPct: 0.735, yPct: 0.22 },
    },
  };

  function cloneDefaults(orient) {
    const src = orient === "portrait" ? DEFAULT_LAYOUTS.portrait : DEFAULT_LAYOUTS.landscape;
    const out = {};
    for (const k of Object.keys(src)) out[k] = { xPct: src[k].xPct, yPct: src[k].yPct };
    return out;
  }

  function isUntouchedV1Layout(layouts) {
    if (!layouts || !layouts.landscape || !layouts.landscape.fire || !layouts.landscape.altFire) return false;
    return Math.abs(Number(layouts.landscape.fire.xPct) - 0.885) < 0.002 &&
      Math.abs(Number(layouts.landscape.fire.yPct) - 0.72) < 0.002 &&
      Math.abs(Number(layouts.landscape.altFire.xPct) - 0.765) < 0.002;
  }

  function isUntouchedV2Layout(layouts) {
    if (!layouts || !layouts.landscape || !layouts.landscape.fire || !layouts.landscape.jump || !layouts.landscape.altFire) return false;
    return Math.abs(Number(layouts.landscape.fire.xPct) - 0.900) < 0.002 &&
      Math.abs(Number(layouts.landscape.fire.yPct) - 0.74) < 0.002 &&
      Math.abs(Number(layouts.landscape.jump.xPct) - 0.910) < 0.002 &&
      Math.abs(Number(layouts.landscape.jump.yPct) - 0.49) < 0.002 &&
      Math.abs(Number(layouts.landscape.altFire.xPct) - 0.790) < 0.002;
  }

  function isUntouchedDefaultLayout(layouts) {
    return isUntouchedV1Layout(layouts) || isUntouchedV2Layout(layouts);
  }

  function defaultSettings() {
    return {
      layoutVersion: LAYOUT_VERSION,
      mode: "auto", // "auto" | "on" | "off"
      size: 1.0,
      opacity: 0.82,
      stickRadius: 28,
      floatingStick: true,
      edBarPos: null,
      edBarCollapsed: false,
      layouts: {
        landscape: cloneDefaults("landscape"),
        portrait: cloneDefaults("portrait"),
      },
    };
  }

  function normalizeSettings(raw) {
    const base = defaultSettings();
    if (!raw || typeof raw !== "object") return base;
    if (raw.mode === "auto" || raw.mode === "on" || raw.mode === "off") base.mode = raw.mode;
    if (Number.isFinite(Number(raw.size))) base.size = Math.max(0.7, Math.min(1.4, Math.round(Number(raw.size) * 100) / 100));
    if (Number.isFinite(Number(raw.opacity))) base.opacity = Math.max(0.25, Math.min(1.0, Math.round(Number(raw.opacity) * 100) / 100));
    if (Number.isFinite(Number(raw.stickRadius))) base.stickRadius = Math.max(18, Math.min(64, Math.round(Number(raw.stickRadius))));
    if (typeof raw.floatingStick === "boolean") base.floatingStick = raw.floatingStick;
    if (typeof raw.edBarCollapsed === "boolean") base.edBarCollapsed = raw.edBarCollapsed;
    if (raw.edBarPos && Number.isFinite(raw.edBarPos.left) && Number.isFinite(raw.edBarPos.top)) {
      base.edBarPos = { left: Math.round(raw.edBarPos.left), top: Math.round(raw.edBarPos.top) };
    }
    const isLegacyVersion = raw.layoutVersion === undefined || Number(raw.layoutVersion) < LAYOUT_VERSION;
    const upgradeToDefault = isLegacyVersion && isUntouchedDefaultLayout(raw.layouts);
    if (!upgradeToDefault && raw.layouts && typeof raw.layouts === "object") {
      for (const orient of ["landscape", "portrait"]) {
        const src = raw.layouts[orient];
        if (!src || typeof src !== "object") continue;
        for (const spec of CONTROL_SPECS) {
          const item = src[spec.id];
          if (item && Number.isFinite(Number(item.xPct)) && Number.isFinite(Number(item.yPct))) {
            base.layouts[orient][spec.id] = {
              xPct: Math.max(0.03, Math.min(0.97, Number(item.xPct))),
              yPct: Math.max(0.03, Math.min(0.97, Number(item.yPct))),
            };
          }
        }
      }
    }
    return base;
  }

  function detectTouchDevice(env) {
    const win = env || (typeof window !== "undefined" ? window : null);
    const nav = win && win.navigator ? win.navigator : (typeof navigator !== "undefined" ? navigator : null);
    if (!win) return false;
    try {
      if (typeof win.matchMedia === "function") {
        if (win.matchMedia("(pointer: coarse)").matches) return true;
        if (win.matchMedia("(pointer: fine)").matches && win.matchMedia("(hover: hover)").matches) return false;
        if (win.matchMedia("(any-pointer: coarse)").matches) return true;
      }
    } catch (e) {}
    if (nav && Number(nav.maxTouchPoints) > 0) return true;
    if ("ontouchstart" in win) return true;
    return false;
  }

  function computeAutoFitScale(width, height, userSize) {
    const w = Math.max(240, Number(width) || 800);
    const h = Math.max(240, Number(height) || 450);
    const shortSide = Math.min(w, h);
    const isPort = h > w;
    let auto;
    if (isPort) {
      auto = Math.max(0.76, Math.min(1.06, w / 440));
    } else {
      auto = Math.max(0.76, Math.min(1.12, shortSide / 430));
    }
    const sz = Number.isFinite(Number(userSize)) ? Number(userSize) : 1.0;
    return Math.round(auto * sz * 1000) / 1000;
  }

  function clampControlCenter(cx, cy, halfW, halfH, vw, vh) {
    const padX = Math.max(halfW + 6, 12);
    const padY = Math.max(halfH + 6, 12);
    const maxX = Math.max(padX, vw - padX);
    const maxY = Math.max(padY, vh - padY);
    return {
      cx: Math.max(padX, Math.min(maxX, cx)),
      cy: Math.max(padY, Math.min(maxY, cy)),
    };
  }

  let sawRealTouch = false;
  let lastTouchPointerMs = -Infinity;
  let editorOpen = false;
  let editorReturnState = null; // "title" | "pause" | null
  let selectedEditId = "joystick";
  let testDrawerOpen = false;
  let pseudoFullscreen = false;

  let rootEl = null;
  let editorBarEl = null;
  let testDrawerEl = null;
  let aimReticleEl = null;
  let stickEl = null;
  let stickBaseEl = null;
  let stickCrossEl = null;
  let stickKnobEl = null;
  const controlEls = {};

  // Active multi-touch state
  let stickPointerId = null;
  let stickOrigin = { x: 0, y: 0 };
  let stickStartOrigin = { x: 0, y: 0 };
  let stickRestCenter = { x: 0, y: 0 };
  let aimPointerId = null;
  let aimFadeTimer = null;
  const buttonPointers = new Map(); // pointerId -> controlId

  // Track what flags THIS module currently holds (so keyboard/gamepad aren't clobbered)
  const held = {
    stickLeft: false,
    stickRight: false,
    stickUp: false,
    stickDown: false,
    moveX: 0,
    btnUp: false,
    btnDown: false,
    fire: false,
    altFire: false,
    field: false,
    pickup: false,
  };

  function getSettings() {
    if (typeof localSettings !== "undefined" && localSettings) {
      if (!localSettings.mobileControls || typeof localSettings.mobileControls !== "object") {
        localSettings.mobileControls = defaultSettings();
      } else {
        localSettings.mobileControls = normalizeSettings(localSettings.mobileControls);
      }
      return localSettings.mobileControls;
    }
    return defaultSettings();
  }

  function saveSettings() {
    if (typeof localSettings !== "undefined" && localSettings && localSettings.isAllowed && typeof localStorage !== "undefined") {
      try {
        localStorage.setItem("localSettings", JSON.stringify(localSettings));
      } catch (e) {}
    }
  }

  function isEnabled() {
    const cfg = getSettings();
    if (cfg.mode === "on") return true;
    if (cfg.mode === "off") return false;
    return sawRealTouch || detectTouchDevice();
  }

  function isPortrait(w, h) {
    const vw = Number.isFinite(w) ? w : (typeof window !== "undefined" ? window.innerWidth : 800);
    const vh = Number.isFinite(h) ? h : (typeof window !== "undefined" ? window.innerHeight : 600);
    return vh > vw;
  }

  function isModalBlocking() {
    if (typeof document === "undefined") return false;
    if (document.querySelector("#ngon-menu-suboverlay.open, #ngon-lobby-overlay.open, #nmm-root.open, #ngon-swap-overlay.open")) return true;
    const dm = document.getElementById("mp-dm");
    if (dm && getComputedStyle(dm).display !== "none") return true;
    if (root.ngonUI && typeof root.ngonUI.isEditorOpen === "function" && root.ngonUI.isEditorOpen()) return true;
    const act = document.activeElement;
    if (act && (act.tagName === "INPUT" || act.tagName === "TEXTAREA" || act.isContentEditable)) {
      if (act.type !== "checkbox" && act.type !== "radio" && act.type !== "range" && act.type !== "button") return true;
    }
    return false;
  }

  function isGameplayActive() {
    if (typeof simulation === "undefined") return false;
    if (simulation.onTitlePage) return false;
    if (simulation.paused || simulation.isChoosing) return false;
    if (typeof build !== "undefined" && build.isExperimentSelection) return false;
    if (typeof levelEditor !== "undefined" && levelEditor.isActive) return false;
    if (isModalBlocking()) return false;
    return true;
  }

  function isVisibleNow() {
    if (editorOpen) return true;
    return isEnabled() && isGameplayActive();
  }

  function hasKeyHeld(code, altCode) {
    if (typeof input === "undefined" || !input.movementKeys) return false;
    return input.movementKeys.has(code) || (altCode ? input.movementKeys.has(altCode) : false);
  }

  function isGamepadHolding(flag) {
    return typeof simulation !== "undefined" && simulation._gpHeld && !!simulation._gpHeld[flag];
  }

  function syncDirectionFlags() {
    if (typeof input === "undefined") return;
    const wantLeft = held.stickLeft;
    const wantRight = held.stickRight;
    const wantUp = held.stickUp || held.btnUp;
    const wantDown = held.stickDown || held.btnDown;

    if (wantLeft) input.left = true;
    else if (!hasKeyHeld(input.key && input.key.left, "ArrowLeft") && !isGamepadHolding("left")) input.left = false;

    if (wantRight) input.right = true;
    else if (!hasKeyHeld(input.key && input.key.right, "ArrowRight") && !isGamepadHolding("right")) input.right = false;

    if (wantUp) {
      if (!input.up && typeof m !== "undefined") input.upPressCycle = m.cycle;
      input.up = true;
    } else if (!hasKeyHeld(input.key && input.key.up, "ArrowUp") && !isGamepadHolding("up")) {
      input.up = false;
    }

    if (wantDown) input.down = true;
    else if (!hasKeyHeld(input.key && input.key.down, "ArrowDown") && !isGamepadHolding("down")) input.down = false;

    input.moveX = (wantLeft || wantRight) ? (Number(held.moveX) || 0) : 0;
  }

  function syncActionFlag(flag) {
    if (typeof input === "undefined") return;
    if (held[flag]) {
      input[flag] = true;
    } else if (!isGamepadHolding(flag)) {
      input[flag] = false;
    }
  }

  function isHeld(flag) {
    if (flag === "up") return held.stickUp || held.btnUp;
    if (flag === "down") return held.stickDown || held.btnDown;
    if (flag === "left") return held.stickLeft;
    if (flag === "right") return held.stickRight;
    return !!held[flag];
  }

  function releaseInputs() {
    stickPointerId = null;
    aimPointerId = null;
    buttonPointers.clear();
    const hadAny = Object.values(held).some(Boolean);
    for (const k of Object.keys(held)) held[k] = k === "moveX" ? 0 : false;
    if (hadAny && typeof input !== "undefined") {
      syncDirectionFlags();
      syncActionFlag("fire");
      syncActionFlag("altFire");
      syncActionFlag("field");
      syncActionFlag("pickup");
    }
    if (stickKnobEl) {
      stickKnobEl.style.transform = "translate3d(0px, 0px, 0px)";
    }
    if (stickBaseEl) {
      stickBaseEl.classList.remove("is-active");
      stickBaseEl.style.transform = "translate3d(0px, 0px, 0px)";
    }
    for (const id of Object.keys(controlEls)) {
      controlEls[id]?.classList.remove("is-pressed");
    }
    if (aimReticleEl) aimReticleEl.classList.remove("is-visible");
  }

  function shouldIgnoreSyntheticMouse(e) {
    if (!e) return false;
    try {
      if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return true;
    } catch (err) {}
    const now = Date.now();
    if (now - lastTouchPointerMs < 700) return true;
    const tgt = e.target;
    if (tgt && typeof tgt.closest === "function") {
      if (tgt.closest(`#${ROOT_ID}, #${EDITOR_BAR_ID}, #${TEST_DRAWER_ID}, #ngon-ui-root .ui-panel, #mp-dmb, #mp-dm, #guns`)) {
        return true;
      }
    }
    return false;
  }

  /* -------------------------------------------------------------- Actions */
  function triggerPause() {
    if (typeof simulation === "undefined" || typeof build === "undefined" || typeof m === "undefined") return;
    if (!m.alive || build.isExperimentSelection) return;
    if (simulation.isChoosing) {
      const pgl = document.getElementById("pause-grid-left");
      if (pgl && pgl.style.display === "none") build.pauseGrid();
      else build.unPauseGrid();
    } else if (simulation.paused) {
      build.unPauseGrid();
      simulation.paused = false;
      document.body.style.cursor = "none";
      if (typeof cycle === "function") requestAnimationFrame(cycle);
    } else {
      simulation.paused = true;
      build.pauseGrid();
      document.body.style.cursor = "auto";
    }
    syncVisibility();
  }

  function triggerChat() {
    if (root.ngonUI && typeof root.ngonUI.isActive === "function" && root.ngonUI.isActive() && typeof root.ngonUI.openChat === "function") {
      root.ngonUI.openChat();
      return;
    }
    try {
      const ev = new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true });
      document.dispatchEvent(ev);
    } catch (e) {}
  }

  function getNativeFullscreenEl() {
    if (typeof document === "undefined") return null;
    return document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement || null;
  }

  function setPseudoFullscreen(on) {
    pseudoFullscreen = !!on;
    if (typeof document !== "undefined" && document.body && document.body.classList) {
      document.body.classList.toggle("ngon-pseudo-fullscreen", pseudoFullscreen);
    }
    if (pseudoFullscreen && typeof window !== "undefined") {
      try { window.scrollTo(0, 1); } catch (e) {}
    }
    if (!pseudoFullscreen && typeof screen !== "undefined" && screen.orientation && typeof screen.orientation.unlock === "function") {
      try { screen.orientation.unlock(); } catch (e) {}
    }
    applyLayout();
    syncButtonStates();
  }

  function triggerFullscreen() {
    if (typeof document === "undefined") return;
    const activeNative = getNativeFullscreenEl();
    if (activeNative) {
      const exitFn = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
      if (typeof exitFn === "function") {
        try {
          const p = exitFn.call(document);
          if (p && typeof p.catch === "function") p.catch(() => {});
        } catch (e) {}
      }
      setPseudoFullscreen(false);
      return;
    }
    if (pseudoFullscreen) {
      setPseudoFullscreen(false);
      return;
    }
    const el = document.documentElement;
    const reqFn = el && (el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen);
    if (typeof reqFn === "function") {
      try {
        const res = reqFn.call(el, { navigationUI: "hide" });
        if (res && typeof res.then === "function") {
          res.then(() => {
            if (typeof screen !== "undefined" && screen.orientation && typeof screen.orientation.lock === "function") {
              try { screen.orientation.lock("landscape").catch(() => {}); } catch (e) {}
            }
            applyLayout();
            syncButtonStates();
          }).catch(() => {
            setPseudoFullscreen(true);
          });
          return;
        }
        applyLayout();
        syncButtonStates();
        return;
      } catch (e) {
        setPseudoFullscreen(true);
        return;
      }
    }
    setPseudoFullscreen(true);
  }

  function triggerTestingToggle() {
    if (typeof simulation === "undefined" || typeof m === "undefined" || typeof localSettings === "undefined") return;
    if (!m.alive || simulation.paused || (typeof build !== "undefined" && build.isExperimentSelection)) return;
    if (localSettings.loreCount <= 0 && !simulation.testing) return;
    if (simulation.difficultyMode > 6) {
      simulation.inGameConsole && simulation.inGameConsole("<em>testing mode disabled for this difficulty</em>");
      return;
    }
    if (simulation.testing) {
      simulation.testing = false;
      simulation.loop = simulation.normalLoop;
      const con = document.getElementById("construct");
      if (simulation.isConstructionMode && con) con.style.display = "none";
      simulation.inGameConsole && simulation.inGameConsole("", 0);
      testDrawerOpen = false;
    } else {
      simulation.testing = true;
      simulation.loop = simulation.testingLoop;
      if (typeof tech !== "undefined" && tech.setCheating) tech.setCheating();
      testDrawerOpen = true;
    }
    syncButtonStates();
  }

  function runTestCommand(cmd) {
    if (typeof simulation === "undefined" || !simulation.testing) return;
    const pos = simulation.mouseInGame || (typeof m !== "undefined" ? m.pos : { x: 0, y: 0 });
    switch (cmd) {
      case "warpAim":
        if (typeof m !== "undefined" && typeof player !== "undefined" && typeof Matter !== "undefined") {
          m.resetHistory();
          Matter.Body.setPosition(player, pos);
          Matter.Body.setVelocity(player, { x: 0, y: 0 });
        }
        break;
      case "field":
        if (typeof m !== "undefined" && Array.isArray(m.fieldUpgrades)) {
          let mode = m.fieldMode;
          for (let step = 0; step < m.fieldUpgrades.length; step++) {
            mode = (mode + 1) % m.fieldUpgrades.length;
            const fu = m.fieldUpgrades[mode];
            if (fu && (!fu.isEnabled || fu.isEnabled())) break;
          }
          m.setField(mode);
        }
        break;
      case "allGuns":
        if (typeof m !== "undefined" && m.classSystem && m.classSystem.isClassExclusiveOrbClass && m.classSystem.isClassExclusiveOrbClass()) {
          m.classSystem.syncClassLoadout(m.classSystem.getActiveClassId && m.classSystem.getActiveClassId() !== "tank");
        } else if (typeof b !== "undefined") {
          b.giveGuns("all", 1000);
        }
        break;
      case "god":
        if (typeof m !== "undefined") m.immuneCycle = m.immuneCycle === Infinity ? 0 : Infinity;
        break;
      case "fill":
        if (typeof m !== "undefined") {
          m.addHealth(Infinity);
          m.energy = m.maxEnergy;
        }
        break;
      case "dmgReroll":
        if (typeof tech !== "undefined") tech.isRerollDamage = true;
        if (typeof powerUps !== "undefined") powerUps.research.changeRerolls(1000000);
        break;
      case "experiment":
        simulation.testing = false;
        simulation.loop = simulation.normalLoop;
        testDrawerOpen = false;
        simulation.paused = true;
        if (typeof build !== "undefined") {
          build.isExperimentSelection = true;
          build.populateGrid();
          const eg = document.getElementById("experiment-grid");
          if (eg) eg.style.display = "grid";
        }
        Object.assign(document.body.style, { overflowY: "scroll", overflowX: "hidden", cursor: "auto" });
        if (typeof mouseMove !== "undefined") mouseMove.unlock();
        break;
      case "nextLevel":
        if (typeof level !== "undefined") level.nextLevel();
        break;
      case "clearMobs":
        if (typeof mob !== "undefined") {
          for (let i = 0; i < mob.length; ++i) mob[i].damage(Infinity, true);
        }
        break;
      case "zoomOut":
        simulation.zoomTransition && simulation.zoomTransition(simulation.zoomScale / 0.9);
        break;
      case "zoomIn":
        simulation.zoomTransition && simulation.zoomTransition(simulation.zoomScale * 0.9);
        break;
      case "warpPowerup":
        if (typeof powerUps !== "undefined") powerUps.warp.effect();
        break;
      case "heal":
      case "ammo":
      case "gun":
      case "fieldOrb":
      case "tech":
      case "research":
        if (typeof powerUps !== "undefined") {
          powerUps.directSpawn(pos.x, pos.y, cmd === "fieldOrb" ? "field" : cmd);
        }
        break;
      case "block":
        if (typeof spawn !== "undefined") spawn.bodyRect(pos.x, pos.y, 50, 50);
        break;
      case "mob":
        if (typeof spawn !== "undefined") spawn.randomMobByLevelsCleared(pos.x, pos.y);
        break;
      case "boss":
        if (typeof spawn !== "undefined") spawn.randomLevelBoss(pos.x, pos.y);
        break;
      case "restart":
        if (typeof m !== "undefined") m.death();
        break;
    }
    syncButtonStates();
  }

  function onTapControl(id) {
    if (typeof simulation === "undefined") return;
    switch (id) {
      case "ping":
        if (root.ngonImmersion && typeof root.ngonImmersion.triggerPing === "function") {
          root.ngonImmersion.triggerPing();
        }
        break;
      case "pause":
        triggerPause();
        break;
      case "chat":
        triggerChat();
        break;
      case "fullscreen":
        triggerFullscreen();
        break;
      case "testing":
        triggerTestingToggle();
        break;
    }
  }

  /* ------------------------------------------------------------ Aiming */
  function setAimScreenPoint(clientX, clientY, showReticle) {
    if (typeof simulation === "undefined") return;
    const h = (typeof window !== "undefined" ? window.innerHeight : 720) || 720;
    const w = (typeof window !== "undefined" ? window.innerWidth : 1280) || 1280;
    const cx = Math.max(0, Math.min(w, Number(clientX) || 0));
    const cy = Math.max(0, Math.min(h, Number(clientY) || 0));
    simulation.mouse.x = cx;
    simulation.mouse.y = simulation.isInvertedVertical ? (h - cy) : cy;

    if (showReticle && aimReticleEl) {
      aimReticleEl.style.transform = `translate3d(${Math.round(cx)}px, ${Math.round(cy)}px, 0)`;
      aimReticleEl.classList.add("is-visible");
      clearTimeout(aimFadeTimer);
      if (aimPointerId === null) {
        aimFadeTimer = setTimeout(() => {
          if (aimPointerId === null && aimReticleEl) aimReticleEl.classList.remove("is-visible");
        }, 480);
      }
    }
  }

  /* ------------------------------------------------------------ Styles & DOM */
  const MOBILE_CSS = `
#${ROOT_ID} {
  position: fixed;
  inset: 0;
  z-index: 8950;
  pointer-events: none;
  display: none;
  user-select: none;
  -webkit-user-select: none;
  touch-action: none;
  font-family: "Plus Jakarta Sans", "Avenir Next", "Segoe UI", Arial, sans-serif;
}
body.ngon-hud-editing #pause-grid-left,
body.ngon-hud-editing #pause-grid-right,
body.ngon-hud-editing #ngon-menu-wheel,
body.ngon-hud-editing #info,
body.ngon-hud-editing .SVG-button-splash {
  visibility: hidden !important;
  pointer-events: none !important;
}
#${ROOT_ID}.is-visible {
  display: block;
}
#${ROOT_ID}.is-editing {
  background-color: rgba(15, 23, 42, 0.14);
  background-image:
    linear-gradient(to right, rgba(8, 145, 178, 0.14) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(8, 145, 178, 0.14) 1px, transparent 1px);
  background-size: 8px 8px;
}
.ngon-mc-ctrl {
  position: fixed;
  pointer-events: auto;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
  transform: translate(-50%, -50%);
  will-change: transform, opacity;
  transition: opacity 0.18s ease;
}
.ngon-mc-ctrl.is-hidden {
  display: none !important;
}
#${ROOT_ID}.is-editing .ngon-mc-ctrl {
  cursor: grab;
  outline: 1.5px dashed rgba(56, 189, 248, 0.78);
  outline-offset: 3px;
}
#${ROOT_ID}.is-editing .ngon-mc-ctrl.is-selected {
  outline: 2px solid #0284c7;
  box-shadow: 0 0 0 4px rgba(56, 189, 248, 0.28);
}
.ngon-mc-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border-radius: 14px;
  background: rgba(15, 23, 42, 0.56);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  border: 1.5px solid rgba(255, 255, 255, 0.22);
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.24);
  color: #f8fafc;
  font-weight: 800;
  font-size: 11px;
  letter-spacing: 0.04em;
  line-height: 1.05;
  text-align: center;
  transition: transform 0.08s cubic-bezier(0.16, 1, 0.3, 1), background-color 0.08s ease, border-color 0.08s ease;
}
.ngon-mc-btn.is-combat {
  border-radius: 50%;
}
.ngon-mc-btn.is-accent {
  background: rgba(2, 132, 199, 0.68);
  border-color: rgba(186, 230, 253, 0.68);
  font-size: 13px;
}
.ngon-mc-btn.is-system {
  border-radius: 9px;
  font-size: 10px;
}
.ngon-mc-btn.is-pressed {
  transform: translate(-50%, -50%) scale(0.91);
  background: rgba(56, 189, 248, 0.78);
  border-color: #fff;
  color: #fff;
}
.ngon-mc-btn.is-toggle-on {
  border-color: #38bdf8;
  background: rgba(8, 145, 178, 0.72);
}

/* Virtual Joystick — faint at rest so it never obscures gameplay/HUD, subtle ring on drag */
.ngon-mc-stick {
  display: flex;
  align-items: center;
  justify-content: center;
}
.ngon-mc-stick-base {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background: rgba(15, 23, 42, 0.08);
  border: 1.5px solid rgba(255, 255, 255, 0.24);
  box-shadow: none;
  opacity: 0.14;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  transition: opacity 0.14s ease, border-color 0.12s ease, background-color 0.12s ease, box-shadow 0.12s ease;
}
.ngon-mc-stick-base.is-active {
  opacity: 0.46;
  border-color: rgba(56, 189, 248, 0.72);
  background: rgba(15, 23, 42, 0.16);
  box-shadow: 0 0 0 2px rgba(56, 189, 248, 0.16);
}
#${ROOT_ID}.is-editing .ngon-mc-stick-base {
  opacity: 0.85;
  background: rgba(15, 23, 42, 0.28);
}
.ngon-mc-stick-cross {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 56%;
  height: 56%;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  border: 1px dashed rgba(255, 255, 255, 0.34);
  pointer-events: none;
}
.ngon-mc-stick-knob {
  width: 40%;
  height: 40%;
  flex: none;
  border-radius: 50%;
  background: rgba(248, 250, 252, 0.78);
  border: 1.5px solid rgba(56, 189, 248, 0.85);
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.25);
  pointer-events: none;
  will-change: transform;
}

/* Transient Aim Reticle */
#ngon-mc-aim-reticle {
  position: fixed;
  top: 0;
  left: 0;
  width: 26px;
  height: 26px;
  margin-left: -13px;
  margin-top: -13px;
  border-radius: 50%;
  border: 1.5px solid rgba(2, 132, 199, 0.88);
  background: rgba(56, 189, 248, 0.12);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.65);
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.2s ease;
  z-index: 8949;
}
#ngon-mc-aim-reticle::after {
  content: "";
  position: absolute;
  left: 50%;
  top: 50%;
  width: 4px;
  height: 4px;
  margin: -2px 0 0 -2px;
  border-radius: 50%;
  background: #0284c7;
}
#ngon-mc-aim-reticle.is-visible {
  opacity: 1;
}

/* Mobile Testing Quick-Actions Drawer */
#${TEST_DRAWER_ID} {
  position: fixed;
  top: calc(env(safe-area-inset-top, 0px) + 52px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 8960;
  display: none;
  flex-wrap: wrap;
  justify-content: center;
  gap: 5px;
  max-width: min(520px, calc(100vw - 24px));
  max-height: 36vh;
  overflow-y: auto;
  touch-action: pan-y;
  -webkit-overflow-scrolling: touch;
  padding: 7px 8px;
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.84);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  border: 1px solid rgba(56, 189, 248, 0.45);
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.3);
  pointer-events: auto;
}
#${TEST_DRAWER_ID}.open {
  display: flex;
}
.ngon-mc-tbtn {
  padding: 6px 9px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  background: rgba(255, 255, 255, 0.12);
  color: #f8fafc;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  touch-action: manipulation;
}
.ngon-mc-tbtn:active {
  background: #0284c7;
}
.ngon-mc-tbtn.is-danger {
  background: rgba(220, 38, 38, 0.35);
  border-color: rgba(252, 165, 165, 0.5);
}

/* Mobile Layout Editor Toolbar */
#${EDITOR_BAR_ID} {
  position: fixed;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 10050;
  display: none;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 10px;
  padding: 9px 12px;
  max-width: min(860px, 95vw);
  background: rgba(250, 252, 253, 0.96);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid rgba(15, 23, 42, 0.2);
  border-radius: 10px;
  box-shadow: 0 14px 36px rgba(15, 23, 42, 0.22);
  font-family: "Helvetica", "Arial", sans-serif;
  font-size: 12.5px;
  color: #0f172a;
  user-select: none;
  pointer-events: auto;
  touch-action: none;
}
#${EDITOR_BAR_ID}.open {
  display: flex;
}
#${EDITOR_BAR_ID}.is-collapsed .ngon-me-controls {
  display: none;
}
.ngon-me-grip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 3px 7px;
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.08);
  color: #475569;
  font-weight: 800;
  cursor: grab;
}
.ngon-me-controls {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 10px;
}
#${EDITOR_BAR_ID} label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-weight: 600;
  white-space: nowrap;
}
#${EDITOR_BAR_ID} select,
#${EDITOR_BAR_ID} button {
  padding: 5px 10px;
  border-radius: 6px;
  border: 1px solid rgba(15, 23, 42, 0.22);
  background: #fff;
  color: #0f172a;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}
#${EDITOR_BAR_ID} button.primary {
  background: #0891b2;
  border-color: #0891b2;
  color: #fff;
}
#${EDITOR_BAR_ID} input[type="range"] {
  width: 80px;
  accent-color: #0891b2;
}
.ngon-me-orient {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  padding: 2px 6px;
  border-radius: 5px;
  background: rgba(8, 145, 178, 0.14);
  color: #0369a1;
}
`;

  function ensureDOM() {
    if (typeof document === "undefined" || !document.body) return;
    if (!document.getElementById(STYLE_ID)) {
      const st = document.createElement("style");
      st.id = STYLE_ID;
      st.textContent = MOBILE_CSS;
      document.head.appendChild(st);
    }
    if (rootEl) return;

    rootEl = document.createElement("div");
    rootEl.id = ROOT_ID;

    aimReticleEl = document.createElement("div");
    aimReticleEl.id = "ngon-mc-aim-reticle";
    rootEl.appendChild(aimReticleEl);

    for (const spec of CONTROL_SPECS) {
      const el = document.createElement("div");
      el.className = "ngon-mc-ctrl";
      el.dataset.mcId = spec.id;
      if (spec.kind === "stick") {
        el.classList.add("ngon-mc-stick");
        el.innerHTML = `<div class="ngon-mc-stick-base"><div class="ngon-mc-stick-cross"></div><div class="ngon-mc-stick-knob"></div></div>`;
        stickEl = el;
        stickBaseEl = el.querySelector(".ngon-mc-stick-base");
        stickCrossEl = el.querySelector(".ngon-mc-stick-cross");
        stickKnobEl = el.querySelector(".ngon-mc-stick-knob");
      } else {
        el.classList.add("ngon-mc-btn");
        if (spec.group === "combat") el.classList.add("is-combat");
        if (spec.group === "system") el.classList.add("is-system");
        if (spec.accent) el.classList.add("is-accent");
        el.textContent = spec.short || spec.label;
      }
      rootEl.appendChild(el);
      controlEls[spec.id] = el;
    }

    document.body.appendChild(rootEl);

    // Testing drawer
    testDrawerEl = document.createElement("div");
    testDrawerEl.id = TEST_DRAWER_ID;
    const testActions = [
      ["warpAim", "Warp→Aim (R)"],
      ["field", "Field (F)"],
      ["allGuns", "All Guns (G)"],
      ["god", "God (H)"],
      ["fill", "Full HP/EN (N)"],
      ["dmgReroll", "Dmg+Reroll (B)"],
      ["experiment", "Build (Y)"],
      ["nextLevel", "Next Lvl (U)"],
      ["clearMobs", "Clear Mobs (J)"],
      ["zoomOut", "Zoom -"],
      ["zoomIn", "Zoom +"],
      ["warpPowerup", "Warp Orb (9)"],
      ["heal", "+Heal (1)"],
      ["ammo", "+Ammo (2)"],
      ["gun", "+Gun (3)"],
      ["fieldOrb", "+Field (4)"],
      ["tech", "+Tech (5)"],
      ["research", "+Research (`)"],
      ["block", "+Block (6)"],
      ["mob", "+Mob (7)"],
      ["boss", "+Boss (8)"],
      ["restart", "Restart (X)", true],
    ];
    testDrawerEl.innerHTML = testActions.map(([cmd, txt, danger]) =>
      `<button type="button" class="ngon-mc-tbtn${danger ? " is-danger" : ""}" data-mc-test="${cmd}">${txt}</button>`
    ).join("");
    document.body.appendChild(testDrawerEl);
    for (const ev of ["pointerdown", "mousedown", "touchstart"]) {
      testDrawerEl.addEventListener(ev, (e) => e.stopPropagation());
    }
    testDrawerEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-mc-test]");
      if (btn) runTestCommand(btn.dataset.mcTest);
    });

    buildEditorDOM();
    attachPointerListeners();
    applyLayout();
    syncVisibility();
  }

  /* -------------------------------------------------------- Layout Editor */
  let edSelEl, edSizeEl, edSizeValEl, edOpEl, edOpValEl, edRadEl, edRadValEl, edFloatEl, edOrientEl, edCollapseEl;

  function buildEditorDOM() {
    if (editorBarEl) return;
    editorBarEl = document.createElement("div");
    editorBarEl.id = EDITOR_BAR_ID;
    editorBarEl.innerHTML = `
      <span class="ngon-me-grip" title="Drag toolbar">⋮⋮</span>
      <strong style="color:#0891b2">Touch Layout</strong>
      <span class="ngon-me-orient" id="ngon-me-orient">Landscape</span>
      <div class="ngon-me-controls">
        <label>Control
          <select id="ngon-me-sel">${CONTROL_SPECS.map((s) => `<option value="${s.id}">${s.label}</option>`).join("")}</select>
        </label>
        <label>Size <input type="range" id="ngon-me-size" min="0.7" max="1.4" step="0.05"><span id="ngon-me-size-v">100%</span></label>
        <label>Opacity <input type="range" id="ngon-me-op" min="0.25" max="1" step="0.05"><span id="ngon-me-op-v">82%</span></label>
        <label>Stick Range <input type="range" id="ngon-me-rad" min="18" max="64" step="2"><span id="ngon-me-rad-v">28px</span></label>
        <label><input type="checkbox" id="ngon-me-float"> Floating Stick</label>
        <button type="button" id="ngon-me-reset">Reset</button>
      </div>
      <button type="button" id="ngon-me-collapse">Minimize</button>
      <button type="button" class="primary" id="ngon-me-done">Save &amp; Close</button>
    `;
    document.body.appendChild(editorBarEl);

    edSelEl = editorBarEl.querySelector("#ngon-me-sel");
    edSizeEl = editorBarEl.querySelector("#ngon-me-size");
    edSizeValEl = editorBarEl.querySelector("#ngon-me-size-v");
    edOpEl = editorBarEl.querySelector("#ngon-me-op");
    edOpValEl = editorBarEl.querySelector("#ngon-me-op-v");
    edRadEl = editorBarEl.querySelector("#ngon-me-rad");
    edRadValEl = editorBarEl.querySelector("#ngon-me-rad-v");
    edFloatEl = editorBarEl.querySelector("#ngon-me-float");
    edOrientEl = editorBarEl.querySelector("#ngon-me-orient");
    edCollapseEl = editorBarEl.querySelector("#ngon-me-collapse");

    for (const ev of ["mousedown", "pointerdown", "touchstart", "click", "wheel"]) {
      editorBarEl.addEventListener(ev, (e) => e.stopPropagation());
    }

    let barDrag = null;
    editorBarEl.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button, select, input, label")) return;
      e.preventDefault();
      const r = editorBarEl.getBoundingClientRect();
      barDrag = { sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top };
      try { editorBarEl.setPointerCapture(e.pointerId); } catch (err) {}
    });
    window.addEventListener("pointermove", (e) => {
      if (!barDrag || !editorOpen) return;
      const cfg = getSettings();
      const W = window.innerWidth || 800;
      const H = window.innerHeight || 600;
      const bw = editorBarEl.offsetWidth || 300;
      const bh = editorBarEl.offsetHeight || 48;
      cfg.edBarPos = {
        left: Math.max(6, Math.min(Math.max(6, W - bw - 6), Math.round(barDrag.ox + (e.clientX - barDrag.sx)))),
        top: Math.max(6, Math.min(Math.max(6, H - bh - 6), Math.round(barDrag.oy + (e.clientY - barDrag.sy)))),
      };
      applyEditorBarPos();
    });
    window.addEventListener("pointerup", () => {
      if (!barDrag) return;
      barDrag = null;
      saveSettings();
    });

    edSelEl.onchange = () => {
      selectedEditId = edSelEl.value;
      syncEditorUI();
    };
    edSizeEl.oninput = () => {
      const cfg = getSettings();
      cfg.size = Math.max(0.7, Math.min(1.4, parseFloat(edSizeEl.value) || 1));
      saveSettings();
      applyLayout();
      syncEditorUI();
      if (typeof build !== "undefined" && build.syncMobileSettingsUI) build.syncMobileSettingsUI();
    };
    edOpEl.oninput = () => {
      const cfg = getSettings();
      cfg.opacity = Math.max(0.25, Math.min(1, parseFloat(edOpEl.value) || 0.82));
      saveSettings();
      applyLayout();
      syncEditorUI();
      if (typeof build !== "undefined" && build.syncMobileSettingsUI) build.syncMobileSettingsUI();
    };
    edRadEl.oninput = () => {
      const cfg = getSettings();
      cfg.stickRadius = Math.max(18, Math.min(64, Math.round(parseFloat(edRadEl.value) || 28)));
      saveSettings();
      applyLayout();
      syncEditorUI();
      if (typeof build !== "undefined" && build.syncMobileSettingsUI) build.syncMobileSettingsUI();
    };
    edFloatEl.onchange = () => {
      const cfg = getSettings();
      cfg.floatingStick = !!edFloatEl.checked;
      saveSettings();
      if (typeof build !== "undefined" && build.syncMobileSettingsUI) build.syncMobileSettingsUI();
    };
    edCollapseEl.onclick = () => {
      const cfg = getSettings();
      cfg.edBarCollapsed = !cfg.edBarCollapsed;
      saveSettings();
      applyEditorBarPos();
    };
    editorBarEl.querySelector("#ngon-me-reset").onclick = () => {
      resetLayout(true);
    };
    editorBarEl.querySelector("#ngon-me-done").onclick = () => {
      closeLayoutEditor();
    };
  }

  function applyEditorBarPos() {
    if (!editorBarEl) return;
    const cfg = getSettings();
    editorBarEl.classList.toggle("is-collapsed", !!cfg.edBarCollapsed);
    if (edCollapseEl) edCollapseEl.textContent = cfg.edBarCollapsed ? "Expand" : "Minimize";
    const W = window.innerWidth || 800;
    const H = window.innerHeight || 600;
    if (cfg.edBarPos && Number.isFinite(cfg.edBarPos.left) && Number.isFinite(cfg.edBarPos.top)) {
      editorBarEl.style.transform = "none";
      const bw = editorBarEl.offsetWidth || 300;
      const bh = editorBarEl.offsetHeight || 48;
      cfg.edBarPos.left = Math.max(6, Math.min(Math.max(6, W - bw - 6), cfg.edBarPos.left));
      cfg.edBarPos.top = Math.max(6, Math.min(Math.max(6, H - bh - 6), cfg.edBarPos.top));
      editorBarEl.style.left = cfg.edBarPos.left + "px";
      editorBarEl.style.top = cfg.edBarPos.top + "px";
    } else {
      editorBarEl.style.left = "50%";
      editorBarEl.style.top = "14px";
      editorBarEl.style.transform = "translateX(-50%)";
    }
  }

  function syncEditorUI() {
    if (!editorBarEl) return;
    const cfg = getSettings();
    const orient = isPortrait() ? "portrait" : "landscape";
    if (edOrientEl) edOrientEl.textContent = orient === "portrait" ? "Portrait" : "Landscape";
    if (edSelEl) edSelEl.value = selectedEditId;
    if (edSizeEl) edSizeEl.value = String(cfg.size);
    if (edSizeValEl) edSizeValEl.textContent = `${Math.round(cfg.size * 100)}%`;
    if (edOpEl) edOpEl.value = String(cfg.opacity);
    if (edOpValEl) edOpValEl.textContent = `${Math.round(cfg.opacity * 100)}%`;
    if (edRadEl) edRadEl.value = String(cfg.stickRadius || 28);
    if (edRadValEl) edRadValEl.textContent = `${Math.round(cfg.stickRadius || 28)}px`;
    if (edFloatEl) edFloatEl.checked = !!cfg.floatingStick;
    for (const s of CONTROL_SPECS) {
      controlEls[s.id]?.classList.toggle("is-selected", editorOpen && s.id === selectedEditId);
    }
  }

  function openLayoutEditor(source) {
    ensureDOM();
    if (editorOpen) return;
    releaseInputs();
    editorOpen = true;

    const menuSub = document.getElementById("ngon-menu-suboverlay");
    if (source === "pause" || (typeof simulation !== "undefined" && !simulation.onTitlePage && simulation.paused)) {
      editorReturnState = "pause";
      document.body.classList.add("ngon-hud-editing");
    } else if (menuSub && menuSub.classList.contains("open")) {
      editorReturnState = "titleSub";
      menuSub.style.visibility = "hidden";
      menuSub.style.pointerEvents = "none";
      document.body.classList.add("ngon-hud-editing");
    } else {
      editorReturnState = "title";
      document.body.classList.add("ngon-hud-editing");
    }

    rootEl.classList.add("is-editing");
    editorBarEl.classList.add("open");
    applyLayout();
    syncVisibility();
    applyEditorBarPos();
    syncEditorUI();
  }

  function closeLayoutEditor() {
    if (!editorOpen) return;
    editorOpen = false;
    rootEl.classList.remove("is-editing");
    editorBarEl.classList.remove("open");
    document.body.classList.remove("ngon-hud-editing");
    if (editorReturnState === "titleSub") {
      const menuSub = document.getElementById("ngon-menu-suboverlay");
      if (menuSub) {
        menuSub.style.visibility = "";
        menuSub.style.pointerEvents = "";
      }
    }
    editorReturnState = null;
    saveSettings();
    syncVisibility();
  }

  function resetLayout(currentOrientationOnly) {
    const cfg = getSettings();
    cfg.layoutVersion = LAYOUT_VERSION;
    if (currentOrientationOnly) {
      const orient = isPortrait() ? "portrait" : "landscape";
      cfg.layouts[orient] = cloneDefaults(orient);
    } else {
      cfg.layouts.landscape = cloneDefaults("landscape");
      cfg.layouts.portrait = cloneDefaults("portrait");
      cfg.size = 1.0;
      cfg.opacity = 0.82;
      cfg.stickRadius = 28;
      cfg.floatingStick = true;
    }
    saveSettings();
    applyLayout();
    syncEditorUI();
    if (typeof build !== "undefined" && build.syncMobileSettingsUI) build.syncMobileSettingsUI();
  }

  /* --------------------------------------------------- Positioning & Render */
  function applyLayout() {
    if (!rootEl) return;
    const cfg = getSettings();
    const W = (typeof window !== "undefined" ? window.innerWidth : 800) || 800;
    const H = (typeof window !== "undefined" ? window.innerHeight : 600) || 600;
    const orient = isPortrait(W, H) ? "portrait" : "landscape";
    const map = cfg.layouts[orient] || DEFAULT_LAYOUTS[orient];
    const scale = computeAutoFitScale(W, H, cfg.size);
    const op = Math.max(0.25, Math.min(1, Number(cfg.opacity) || 0.82));

    rootEl.style.opacity = editorOpen ? "1" : String(op);

    const radii = computeStickRadii(cfg.stickRadius, scale);

    for (const spec of CONTROL_SPECS) {
      const el = controlEls[spec.id];
      if (!el) continue;
      const wPx = spec.kind === "stick" ? radii.baseDiam : Math.round(spec.w * scale);
      const hPx = spec.kind === "stick" ? radii.baseDiam : Math.round(spec.h * scale);
      el.style.width = wPx + "px";
      el.style.height = hPx + "px";
      if (spec.kind === "stick") {
        if (stickCrossEl) {
          stickCrossEl.style.width = (radii.anchorR * 2) + "px";
          stickCrossEl.style.height = (radii.anchorR * 2) + "px";
        }
        if (stickKnobEl) {
          stickKnobEl.style.width = radii.knobDiam + "px";
          stickKnobEl.style.height = radii.knobDiam + "px";
        }
      } else {
        el.style.fontSize = Math.max(9, Math.round((spec.accent ? 13 : spec.group === "system" ? 10 : 11) * Math.min(1.18, scale))) + "px";
      }
      const pt = map[spec.id] || DEFAULT_LAYOUTS[orient][spec.id];
      const clamped = clampControlCenter(pt.xPct * W, pt.yPct * H, wPx / 2, hPx / 2, W, H);
      el.style.left = Math.round(clamped.cx) + "px";
      el.style.top = Math.round(clamped.cy) + "px";
      if (spec.kind === "stick") {
        stickRestCenter = { x: clamped.cx, y: clamped.cy };
      }
    }
  }

  function syncButtonStates() {
    if (!rootEl) return;
    const on = isVisibleNow();
    rootEl.classList.toggle("is-visible", on);

    const mpActive = !!(root.ngonMP && root.ngonMP.S && root.ngonMP.S.inGame) ||
      !!(root.ngonUI && typeof root.ngonUI.isActive === "function" && root.ngonUI.isActive());
    const canTest = (typeof localSettings !== "undefined" && localSettings.loreCount > 0) ||
      (typeof simulation !== "undefined" && simulation.testing);
    const isTesting = !!(typeof simulation !== "undefined" && simulation.testing);

    if (controlEls.chat) {
      controlEls.chat.classList.toggle("is-hidden", !editorOpen && !mpActive);
    }
    if (controlEls.testing) {
      controlEls.testing.classList.toggle("is-hidden", !editorOpen && !canTest);
      controlEls.testing.classList.toggle("is-toggle-on", isTesting);
    }
    if (controlEls.fullscreen) {
      controlEls.fullscreen.classList.toggle("is-toggle-on", pseudoFullscreen || !!getNativeFullscreenEl());
    }
    if (testDrawerEl) {
      const showDrawer = !editorOpen && isEnabled() && isGameplayActive() && isTesting && testDrawerOpen;
      testDrawerEl.classList.toggle("open", showDrawer);
    }
  }

  function syncVisibility() {
    if (typeof document !== "undefined" && document.body) {
      document.body.classList.toggle("ngon-mobile-hud", isEnabled());
    }
    if (!rootEl) return;
    const vis = isVisibleNow();
    if (!vis && !editorOpen) {
      releaseInputs();
    }
    syncButtonStates();
  }

  /* --------------------------------------------------- Multi-Touch Pointers */
  function computeStickRadii(stickRadius, scale) {
    const effScale = Math.max(0.85, Math.min(1.25, Number(scale) || 1));
    const anchorR = Math.max(14, Math.round((Number(stickRadius) || 28) * effScale));
    // Actual stick travels substantially further out than the anchor threshold ring (Roblox-style)
    const knobMaxR = Math.round(anchorR * 2.0 + 20 * effScale);
    const baseDiam = Math.max(60, Math.round(anchorR * 2 + 24 * effScale));
    const knobDiam = Math.round(38 * Math.max(0.85, Math.min(1.22, effScale)));
    return { anchorR, knobMaxR, baseDiam, knobDiam, effScale };
  }

  function computeDynamicAnchor(originX, originY, clientX, clientY, anchorR, knobMaxR, dynamicFollow, startX, startY, bounds) {
    let ox = Number(originX) || 0;
    let oy = Number(originY) || 0;
    const cx = Number(clientX) || 0;
    const cy = Number(clientY) || 0;
    const r = Math.max(14, Number(anchorR) || 28);
    const leash = Math.max(r, Number(knobMaxR) || 76);
    const sx = Number.isFinite(startX) ? startX : ox;
    const sy = Number.isFinite(startY) ? startY : oy;
    const followStart = leash + Math.round(r * 0.35);
    const maxDrift = Math.max(10, Math.round(r * 0.78));
    let dx = cx - ox;
    let dy = cy - oy;
    const dist = Math.hypot(dx, dy);
    if (dynamicFollow && dist > followStart && dist > 0) {
      const ang = Math.atan2(dy, dx);
      const targetOx = cx - Math.cos(ang) * followStart;
      const targetOy = cy - Math.sin(ang) * followStart;
      ox += (targetOx - ox) * 0.4;
      oy += (targetOy - oy) * 0.4;
      const driftX = ox - sx;
      const driftY = oy - sy;
      const drift = Math.hypot(driftX, driftY);
      if (drift > maxDrift && drift > 0) {
        ox = sx + (driftX / drift) * maxDrift;
        oy = sy + (driftY / drift) * maxDrift;
      }
      if (bounds) {
        if (Number.isFinite(bounds.minX)) ox = Math.max(bounds.minX, ox);
        if (Number.isFinite(bounds.maxX)) ox = Math.min(bounds.maxX, ox);
        if (Number.isFinite(bounds.minY)) oy = Math.max(bounds.minY, oy);
        if (Number.isFinite(bounds.maxY)) oy = Math.min(bounds.maxY, oy);
      }
      dx = cx - ox;
      dy = cy - oy;
    }
    return { originX: ox, originY: oy, dx, dy };
  }

  function isPointInDynamicStickZone(clientX, clientY, restCx, restCy, vw, vh, stickRadius, scale) {
    const w = Math.max(240, Number(vw) || 800);
    const h = Math.max(240, Number(vh) || 450);
    const radii = computeStickRadii(stickRadius, scale);
    const maxX = Math.min(w * 0.36, Math.max(w * 0.28, (Number(restCx) || w * 0.14) + radii.knobMaxR + radii.anchorR * 0.5));
    const minY = Math.max(54, Math.max(h * 0.48, (Number(restCy) || h * 0.75) - radii.knobMaxR - radii.anchorR * 0.5));
    return clientX >= 0 && clientX <= maxX && clientY >= minY && clientY <= h;
  }

  function computeStickVector(dx, dy, anchorR, knobMaxR) {
    const r = Math.max(14, Number(anchorR) || 28);
    const travelR = Math.max(r, Number(knobMaxR) || r);
    const dist = Math.hypot(dx, dy);
    const clampedKnob = Math.min(travelR, dist);
    const clampedInput = Math.min(r, dist);
    const ang = dist > 0 ? Math.atan2(dy, dx) : 0;
    const kx = dist > 0 ? Math.cos(ang) * clampedKnob : 0;
    const ky = dist > 0 ? Math.sin(ang) * clampedKnob : 0;
    const nx = dist > 0 && r > 0 ? (Math.cos(ang) * clampedInput) / r : 0;
    const ny = dist > 0 && r > 0 ? (Math.sin(ang) * clampedInput) / r : 0;
    const dead = 0.12;
    const absX = Math.abs(nx);
    const moveX = absX > dead ? Math.sign(nx) * Math.min(1, (absX - dead) / (1 - dead)) : 0;
    return {
      kx,
      ky,
      nx,
      ny,
      moveX: Math.round(moveX * 1000) / 1000,
      left: nx < -dead,
      right: nx > dead,
      up: ny < -0.38,
      down: ny > 0.38,
    };
  }

  function updateStickVector(clientX, clientY) {
    if (!stickBaseEl || !stickKnobEl) return;
    const cfg = getSettings();
    const W = (typeof window !== "undefined" ? window.innerWidth : 800) || 800;
    const H = (typeof window !== "undefined" ? window.innerHeight : 600) || 600;
    const scale = computeAutoFitScale(W, H, cfg.size);
    const radii = computeStickRadii(cfg.stickRadius, scale);

    const pad = Math.max(24, radii.anchorR);
    const bounds = { minX: pad, maxX: Math.max(pad, W * 0.42), minY: pad, maxY: Math.max(pad, H - pad) };
    const dyn = computeDynamicAnchor(stickOrigin.x, stickOrigin.y, clientX, clientY, radii.anchorR, radii.knobMaxR, !!cfg.floatingStick, stickStartOrigin.x, stickStartOrigin.y, bounds);
    stickOrigin.x = dyn.originX;
    stickOrigin.y = dyn.originY;

    if (cfg.floatingStick && stickEl) {
      const r = stickEl.getBoundingClientRect();
      const baseCx = r.width ? (r.left + r.width / 2) : stickRestCenter.x;
      const baseCy = r.height ? (r.top + r.height / 2) : stickRestCenter.y;
      stickBaseEl.style.transform = `translate3d(${Math.round(stickOrigin.x - baseCx)}px, ${Math.round(stickOrigin.y - baseCy)}px, 0)`;
    }

    const vec = computeStickVector(dyn.dx, dyn.dy, radii.anchorR, radii.knobMaxR);
    stickKnobEl.style.transform = `translate3d(${vec.kx.toFixed(1)}px, ${vec.ky.toFixed(1)}px, 0)`;

    held.moveX = vec.moveX;
    held.stickLeft = vec.left;
    held.stickRight = vec.right;
    held.stickUp = vec.up;
    held.stickDown = vec.down;
    syncDirectionFlags();
  }

  function releaseStickPointer() {
    stickPointerId = null;
    held.moveX = 0;
    held.stickLeft = false;
    held.stickRight = false;
    held.stickUp = false;
    held.stickDown = false;
    syncDirectionFlags();
    if (stickKnobEl) stickKnobEl.style.transform = "translate3d(0px, 0px, 0px)";
    if (stickBaseEl) {
      stickBaseEl.classList.remove("is-active");
      stickBaseEl.style.transform = "translate3d(0px, 0px, 0px)";
    }
  }

  let editDrag = null;

  function attachPointerListeners() {
    window.addEventListener("touchstart", () => {
      sawRealTouch = true;
      lastTouchPointerMs = Date.now();
      syncVisibility();
    }, { passive: true, capture: true });

    window.addEventListener("pointerdown", (e) => {
      const isTouch = e.pointerType === "touch" || e.pointerType === "pen";
      if (isTouch) {
        sawRealTouch = true;
        lastTouchPointerMs = Date.now();
      }

      // 1. Layout Editor dragging
      if (editorOpen) {
        const ctrl = e.target && e.target.closest ? e.target.closest(".ngon-mc-ctrl") : null;
        if (ctrl) {
          e.preventDefault();
          e.stopPropagation();
          const id = ctrl.dataset.mcId;
          selectedEditId = id;
          syncEditorUI();
          const r = ctrl.getBoundingClientRect();
          editDrag = {
            id,
            pointerId: e.pointerId,
            sx: e.clientX,
            sy: e.clientY,
            ox: r.left + r.width / 2,
            oy: r.top + r.height / 2,
            halfW: r.width / 2,
            halfH: r.height / 2,
          };
        }
        return;
      }

      if (!isVisibleNow()) return;
      if (!isTouch && getSettings().mode !== "on") return;

      // 2. Hit mobile control widget?
      const ctrl = e.target && e.target.closest ? e.target.closest(".ngon-mc-ctrl") : null;
      if (ctrl && rootEl.contains(ctrl)) {
        e.preventDefault();
        e.stopPropagation();
        const id = ctrl.dataset.mcId;
        const spec = CONTROL_SPECS.find((s) => s.id === id);
        if (!spec) return;

        if (spec.kind === "stick") {
          stickPointerId = e.pointerId;
          const r = ctrl.getBoundingClientRect();
          const baseCx = r.width ? (r.left + r.width / 2) : stickRestCenter.x;
          const baseCy = r.height ? (r.top + r.height / 2) : stickRestCenter.y;
          const cfg = getSettings();
          if (cfg.floatingStick) {
            stickOrigin = { x: e.clientX, y: e.clientY };
            stickStartOrigin = { x: e.clientX, y: e.clientY };
            if (stickBaseEl) {
              stickBaseEl.style.transform = `translate3d(${Math.round(e.clientX - baseCx)}px, ${Math.round(e.clientY - baseCy)}px, 0)`;
            }
          } else {
            stickOrigin = { x: baseCx, y: baseCy };
            stickStartOrigin = { x: baseCx, y: baseCy };
          }
          if (stickBaseEl) stickBaseEl.classList.add("is-active");
          updateStickVector(e.clientX, e.clientY);
        } else if (spec.kind === "hold") {
          buttonPointers.set(e.pointerId, id);
          ctrl.classList.add("is-pressed");
          if (id === "jump") {
            held.btnUp = true;
            syncDirectionFlags();
          } else if (id === "crouch") {
            held.btnDown = true;
            syncDirectionFlags();
          } else if (spec.flag) {
            held[spec.flag] = true;
            syncActionFlag(spec.flag);
          }
        } else if (spec.kind === "tap") {
          buttonPointers.set(e.pointerId, id);
          ctrl.classList.add("is-pressed");
          // Fullscreen must execute on pointerup for strict mobile browser user-activation
          if (id !== "fullscreen") onTapControl(id);
        }
        return;
      }

      // 3. Lower-left dynamic joystick zone (Roblox-style: any movement-zone touch anchors the stick!)
      const tgt = e.target;
      const onUiSurface = tgt && tgt.closest && tgt.closest(`#${EDITOR_BAR_ID}, #${TEST_DRAWER_ID}, #ngon-ui-root .ui-panel, #mp-dmb, #mp-dm, #choose-grid, #experiment-grid, #pause-grid-left, #pause-grid-right, #guns`);
      if (onUiSurface) return;

      const cfgNow = getSettings();
      if (cfgNow.floatingStick && stickPointerId === null && stickEl) {
        const W = window.innerWidth || 800;
        const H = window.innerHeight || 600;
        const scale = computeAutoFitScale(W, H, cfgNow.size);
        const r = stickEl.getBoundingClientRect();
        const baseCx = r.width ? (r.left + r.width / 2) : stickRestCenter.x;
        const baseCy = r.height ? (r.top + r.height / 2) : stickRestCenter.y;
        if (isPointInDynamicStickZone(e.clientX, e.clientY, baseCx, baseCy, W, H, cfgNow.stickRadius, scale)) {
          e.preventDefault();
          e.stopPropagation();
          stickPointerId = e.pointerId;
          stickOrigin = { x: e.clientX, y: e.clientY };
          stickStartOrigin = { x: e.clientX, y: e.clientY };
          if (stickBaseEl) {
            stickBaseEl.style.transform = `translate3d(${Math.round(e.clientX - baseCx)}px, ${Math.round(e.clientY - baseCy)}px, 0)`;
            stickBaseEl.classList.add("is-active");
          }
          updateStickVector(e.clientX, e.clientY);
          return;
        }
      }

      // 4. Open canvas touch: aim anywhere without shooting!
      if (!isTouch) return;
      aimPointerId = e.pointerId;
      setAimScreenPoint(e.clientX, e.clientY, true);
    }, { capture: true, passive: false });

    window.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch" || e.pointerType === "pen") {
        lastTouchPointerMs = Date.now();
      }
      if (editorOpen && editDrag && e.pointerId === editDrag.pointerId) {
        e.preventDefault();
        const W = window.innerWidth || 800;
        const H = window.innerHeight || 600;
        const rawX = Math.round((editDrag.ox + (e.clientX - editDrag.sx)) / 8) * 8;
        const rawY = Math.round((editDrag.oy + (e.clientY - editDrag.sy)) / 8) * 8;
        const clamped = clampControlCenter(rawX, rawY, editDrag.halfW, editDrag.halfH, W, H);
        const cfg = getSettings();
        const orient = isPortrait(W, H) ? "portrait" : "landscape";
        cfg.layouts[orient][editDrag.id] = {
          xPct: Math.round((clamped.cx / W) * 10000) / 10000,
          yPct: Math.round((clamped.cy / H) * 10000) / 10000,
        };
        applyLayout();
        return;
      }

      if (e.pointerId === stickPointerId) {
        e.preventDefault();
        updateStickVector(e.clientX, e.clientY);
        return;
      }
      if (e.pointerId === aimPointerId) {
        e.preventDefault();
        setAimScreenPoint(e.clientX, e.clientY, true);
      }
    }, { capture: true, passive: false });

    const onPointerEnd = (e) => {
      if (e.pointerType === "touch" || e.pointerType === "pen") {
        lastTouchPointerMs = Date.now();
      }
      if (editDrag && e.pointerId === editDrag.pointerId) {
        editDrag = null;
        saveSettings();
        return;
      }
      if (e.pointerId === stickPointerId) {
        releaseStickPointer();
      }
      if (e.pointerId === aimPointerId) {
        aimPointerId = null;
        clearTimeout(aimFadeTimer);
        aimFadeTimer = setTimeout(() => {
          if (aimPointerId === null && aimReticleEl) aimReticleEl.classList.remove("is-visible");
        }, 420);
      }
      const btnId = buttonPointers.get(e.pointerId);
      if (btnId) {
        buttonPointers.delete(e.pointerId);
        // Check if another pointer still holds the same button id
        let stillHeld = false;
        for (const v of buttonPointers.values()) {
          if (v === btnId) { stillHeld = true; break; }
        }
        if (!stillHeld) {
          controlEls[btnId]?.classList.remove("is-pressed");
          const spec = CONTROL_SPECS.find((s) => s.id === btnId);
          if (btnId === "fullscreen" && e.type === "pointerup") {
            triggerFullscreen();
          } else if (spec && spec.kind === "hold") {
            if (btnId === "jump") {
              held.btnUp = false;
              syncDirectionFlags();
            } else if (btnId === "crouch") {
              held.btnDown = false;
              syncDirectionFlags();
            } else if (spec.flag) {
              held[spec.flag] = false;
              syncActionFlag(spec.flag);
            }
          }
        }
      }
    };

    window.addEventListener("pointerup", onPointerEnd, { capture: true });
    window.addEventListener("pointercancel", onPointerEnd, { capture: true });
    window.addEventListener("blur", () => releaseInputs());
    document.addEventListener("fullscreenchange", () => syncButtonStates());
    window.addEventListener("resize", () => {
      applyLayout();
      if (editorOpen) {
        applyEditorBarPos();
        syncEditorUI();
      }
      syncVisibility();
    });
    window.addEventListener("orientationchange", () => {
      setTimeout(() => {
        applyLayout();
        if (editorOpen) {
          applyEditorBarPos();
          syncEditorUI();
        }
        syncVisibility();
      }, 60);
    });
  }

  function startWatchLoop() {
    let lastSig = "";
    function tick() {
      const sig = [
        editorOpen ? 1 : 0,
        isEnabled() ? 1 : 0,
        typeof simulation !== "undefined" ? (simulation.onTitlePage ? 1 : 0) : 1,
        typeof simulation !== "undefined" ? (simulation.paused ? 1 : 0) : 0,
        typeof simulation !== "undefined" ? (simulation.isChoosing ? 1 : 0) : 0,
        typeof simulation !== "undefined" ? (simulation.testing ? 1 : 0) : 0,
        typeof build !== "undefined" ? (build.isExperimentSelection ? 1 : 0) : 0,
        typeof levelEditor !== "undefined" ? (levelEditor.isActive ? 1 : 0) : 0,
        root.ngonMP && root.ngonMP.S && root.ngonMP.S.inGame ? 1 : 0,
        root.ngonUI && root.ngonUI.isActive && root.ngonUI.isActive() ? 1 : 0,
        typeof localSettings !== "undefined" ? (localSettings.loreCount > 0 ? 1 : 0) : 0,
      ].join("|");
      if (sig !== lastSig) {
        lastSig = sig;
        syncVisibility();
      }
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(tick);
    }
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(tick);
  }

  function boot() {
    if (typeof document === "undefined" || !document.body) {
      if (typeof setTimeout === "function") setTimeout(boot, 50);
      return;
    }
    sawRealTouch = detectTouchDevice();
    ensureDOM();
    if (typeof build !== "undefined" && typeof build.syncMobileSettingsUI === "function") {
      build.syncMobileSettingsUI();
    }
    startWatchLoop();
  }

  const api = {
    CONTROL_SPECS,
    isEnabled,
    isEditorOpen: () => editorOpen,
    isHeld,
    isPseudoFullscreen: () => pseudoFullscreen,
    triggerFullscreen,
    shouldIgnoreSyntheticMouse,
    releaseInputs,
    openLayoutEditor,
    closeLayoutEditor,
    resetLayout,
    applyLayout,
    syncVisibility,
    getSettings,
    defaultSettings,
    normalizeSettings,
    getDefaultLayouts: () => DEFAULT_LAYOUTS,
    computeStickRadii,
    computeDynamicAnchor,
    isPointInDynamicStickZone,
    computeStickVector,
    detectTouchDevice,
    computeAutoFitScale,
    clampControlCenter,
    isPortrait,
  };

  root.ngonMobile = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})(typeof globalThis !== "undefined" ? globalThis : window);
