/* ==========================================================================
   n-gon Modern Frosted-Slate Main Menu Scroll Wheel, Sub-Overlays & Create Lobby
   - Replaces scattered splash corner buttons with an animated Scroll Wheel
     below the interactive falling-letter physics logo
   - Opens Settings, Controls, Multiplayer, Updates, About, Music in cohesive
     frosted-slate sub-overlay cards while keeping existing live controls intact
   - Provides a two-column Create Lobby studio synced to window.ngonMP.lobby
   ========================================================================== */
(function (root) {
  "use strict";

  const STYLE_ID = "ngon-menu-style";
  let wheelEl = null;
  let wheelListEl = null;
  let wheelHintEl = null;
  let subOverlayEl = null;
  let subTitleEl = null;
  let subBodyEl = null;
  let lobbyEl = null;
  let activeSubReturn = null;
  let selectedIndex = 0;
  let experimentalMode = false;
  let dirSearch = "";
  let refreshTimer = null;

  const MENU_CSS = `
body.ngon-menu-active #start-button,
body.ngon-menu-active #training-button,
body.ngon-menu-active #experiment-button,
body.ngon-menu-active #continue-button,
body.ngon-menu-active #level-editor-splash-button,
body.ngon-menu-active #info {
  display: none !important;
  pointer-events: none !important;
}

body.ngon-menu-active #mp-dmb {
  display: none !important;
  pointer-events: none !important;
}

#ngon-menu-wheel {
  position: fixed;
  left: 50%;
  top: clamp(136px, 21vh, 198px);
  transform: translateX(-50%);
  width: min(680px, 90vw);
  z-index: 20;
  display: none;
  flex-direction: column;
  align-items: center;
  background: transparent;
  border: none;
  box-shadow: none;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  padding: 0;
  font-family: "Avenir Next", "Segoe UI", "Helvetica Neue", "Arial", sans-serif;
  color: #0f172a;
  user-select: none;
}
#ngon-menu-wheel.open {
  display: flex;
}
.ngon-mw-viewport {
  position: relative;
  width: 100%;
  height: 360px;
  overflow: hidden;
  -webkit-mask-image: linear-gradient(to bottom, transparent 0%, #000 18%, #000 82%, transparent 100%);
  mask-image: linear-gradient(to bottom, transparent 0%, #000 18%, #000 82%, transparent 100%);
}
.ngon-mw-list {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}
.ngon-mw-item {
  height: 72px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 0 18px;
  cursor: pointer;
  background: transparent;
  color: #0f172a;
  font-size: clamp(22px, 3vw, 31px);
  font-weight: 700;
  letter-spacing: -0.02em;
  transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.16s ease, color 0.15s ease;
  transform-origin: center center;
}
.ngon-mw-item.dist-1 { opacity: 0.62; transform: scale(0.86); }
.ngon-mw-item.dist-2 { opacity: 0.30; transform: scale(0.72); }
.ngon-mw-item.dist-far { opacity: 0.10; transform: scale(0.60); }
.ngon-mw-item.is-active {
  color: #0284c7;
  font-size: clamp(36px, 5vh, 52px);
  font-weight: 800;
  letter-spacing: -0.03em;
  opacity: 1;
  transform: scale(1);
  text-shadow: 0 2px 14px rgba(255, 255, 255, 0.85);
}
.ngon-mw-item.is-active::before {
  content: "";
  width: 10px;
  height: 10px;
  border-top: 3px solid #0284c7;
  border-right: 3px solid #0284c7;
  transform: rotate(45deg);
  margin-right: 4px;
  flex-shrink: 0;
}
.ngon-mw-item:hover:not(.is-active) {
  color: #0284c7;
  opacity: 0.92;
}
.ngon-mw-meta {
  font-size: 15px;
  font-weight: 600;
  color: #475569;
  letter-spacing: 0;
  white-space: nowrap;
}
.ngon-mw-item.is-active .ngon-mw-meta {
  color: #0369a1;
}
.ngon-mw-foot {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  text-align: center;
  background: transparent;
}
.ngon-mw-desc {
  font-size: 15px;
  font-weight: 600;
  color: #1e293b;
  letter-spacing: -0.005em;
}
.ngon-mw-hint {
  font-size: 12.5px;
  font-weight: 500;
  color: #475569;
  opacity: 0.88;
}
@media (max-height: 700px) {
  .ngon-mw-viewport { height: 270px; }
  .ngon-mw-item { height: 54px; }
}
@media (max-height: 500px) {
  #ngon-menu-wheel { top: 86px; }
  .ngon-mw-viewport { height: 210px; }
  .ngon-mw-item { height: 42px; font-size: 18px; }
  .ngon-mw-item.is-active { font-size: 26px; }
}
@media (max-width: 640px) {
  #ngon-menu-suboverlay, #ngon-lobby-overlay { padding: 8px; }
  .ngon-sub-card, .ngon-lb-card { width: 98vw; max-height: 92vh; }
  .ngon-lb-row2 { grid-template-columns: 1fr; }
  .ngon-lb-checks { grid-template-columns: 1fr; }
}
.ngon-mw-viewport { touch-action: none; }

/* Frosted Sub-Overlay */
#ngon-menu-suboverlay {
  position: fixed;
  inset: 0;
  z-index: 10020;
  display: none;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.34);
  backdrop-filter: blur(4px);
}
#ngon-menu-suboverlay.open { display: flex; }
.ngon-sub-card {
  width: min(640px, 94vw);
  max-height: 82vh;
  display: flex;
  flex-direction: column;
  background: rgba(250, 252, 253, 0.96);
  border: 1px solid rgba(15, 23, 42, 0.18);
  border-radius: 12px;
  box-shadow: 0 22px 54px rgba(15, 23, 42, 0.22);
  color: #0f172a;
  font-family: "Helvetica", "Arial", sans-serif;
  overflow: hidden;
}
.ngon-sub-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 13px 16px;
  background: #e2e9ec;
  border-bottom: 1px solid rgba(15, 23, 42, 0.12);
}
.ngon-sub-title {
  font-size: 16px;
  font-weight: 700;
  color: #0f172a;
}
.ngon-sub-close {
  border: 1px solid rgba(15, 23, 42, 0.2);
  background: #fff;
  color: #0f172a;
  font-size: 12.5px;
  font-weight: 600;
  padding: 5px 12px;
  border-radius: 6px;
  cursor: pointer;
  white-space: nowrap;
}
.ngon-sub-close:hover { background: #f1f5f9; }
.ngon-sub-body {
  padding: 16px;
  overflow: auto;
  font-size: 14px;
  line-height: 1.5;
}
.ngon-sub-body .details-div {
  border: 0 !important;
  background: transparent !important;
  padding: 0 !important;
  max-width: none !important;
  box-shadow: none !important;
}
.ngon-sub-body #mp-panel {
  width: 100% !important;
  max-height: none !important;
  border: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  padding: 0 !important;
}

/* Two-Column Create Lobby Studio */
#ngon-lobby-overlay {
  position: fixed;
  inset: 0;
  z-index: 10030;
  display: none;
  align-items: center;
  justify-content: center;
  padding: 18px;
  background: rgba(15, 23, 42, 0.42);
  backdrop-filter: blur(5px);
}
#ngon-lobby-overlay.open { display: flex; }
.ngon-lb-card {
  width: min(940px, 95vw);
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  background: rgba(250, 252, 253, 0.96);
  border: 1px solid rgba(15, 23, 42, 0.18);
  border-radius: 12px;
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.24);
  color: #0f172a;
  font-family: "Helvetica", "Arial", sans-serif;
  font-variant-numeric: tabular-nums;
  overflow: hidden;
}
.ngon-lb-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 13px 18px;
  background: #e2e9ec;
  border-bottom: 1px solid rgba(15, 23, 42, 0.12);
}
.ngon-lb-title-wrap {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}
.ngon-lb-title { font-size: 17px; font-weight: 700; color: #0f172a; }
.ngon-lb-status { font-size: 12.5px; font-weight: 600; color: #0891b2; }
.ngon-lb-head-actions { display: flex; align-items: center; gap: 8px; }
.ngon-lb-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 1.05fr 0.95fr;
  overflow: hidden;
}
@media (max-width: 760px) {
  .ngon-lb-grid { grid-template-columns: 1fr; overflow: auto; }
}
.ngon-lb-col {
  padding: 16px 18px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.ngon-lb-col + .ngon-lb-col {
  border-left: 1px solid rgba(15, 23, 42, 0.10);
  background: rgba(226, 233, 236, 0.34);
}
.ngon-lb-sec-title {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: #475569;
  margin-bottom: 2px;
}
.ngon-lb-field { display: flex; flex-direction: column; gap: 4px; }
.ngon-lb-field label { font-size: 12.5px; font-weight: 600; color: #334155; }
.ngon-lb-field select, .ngon-lb-field input[type="text"] {
  width: 100%;
  padding: 7px 9px;
  font-size: 13.5px;
  background: #fff;
  color: #0f172a;
  border: 1px solid rgba(15, 23, 42, 0.20);
  border-radius: 7px;
  box-sizing: border-box;
}
.ngon-lb-desc { font-size: 12px; color: #475569; line-height: 1.35; }
.ngon-lb-exp-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #fff;
  border: 1px solid rgba(8, 145, 178, 0.30);
  cursor: pointer;
}
.ngon-lb-exp-card.is-on {
  background: rgba(8, 145, 178, 0.09);
  border-color: #0891b2;
}
.ngon-lb-exp-title { font-size: 13.5px; font-weight: 700; color: #0f172a; }
.ngon-lb-exp-sub { font-size: 11.5px; color: #475569; }
.ngon-lb-checks {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 12px;
}
.ngon-lb-chk {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: #0f172a;
  cursor: pointer;
}
.ngon-lb-chk input { width: 15px; height: 15px; accent-color: #0891b2; }
.ngon-lb-row2 {
  display: grid;
  grid-template-columns: 120px 1fr;
  gap: 10px;
}
.ngon-lb-util { display: flex; flex-wrap: wrap; gap: 8px; }
.ngon-lb-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.ngon-lb-person {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid rgba(15, 23, 42, 0.12);
}
.ngon-lb-pinfo { min-width: 0; flex: 1; }
.ngon-lb-pname { font-size: 13px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ngon-lb-psub { font-size: 11.5px; color: #475569; }
.ngon-lb-pacts { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
.ngon-lb-btn {
  padding: 6px 11px;
  border-radius: 6px;
  border: 1px solid rgba(15, 23, 42, 0.22);
  background: #fff;
  color: #0f172a;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
}
.ngon-lb-btn:hover:not(:disabled) { background: #e2e9ec; }
.ngon-lb-btn:disabled { opacity: 0.45; cursor: default; }
.ngon-lb-btn.primary { background: #0891b2; border-color: #0891b2; color: #fff; padding: 8px 18px; font-size: 13.5px; font-weight: 700; }
.ngon-lb-btn.primary:hover:not(:disabled) { filter: brightness(0.93); background: #0891b2; }
.ngon-lb-btn.danger { background: #fee2e2; border-color: #fca5a5; color: #991b1b; }
.ngon-lb-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 18px;
  background: #e2e9ec;
  border-top: 1px solid rgba(15, 23, 42, 0.12);
}
`;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function isSubOpen() {
    return !!(subOverlayEl && subOverlayEl.classList.contains("open"));
  }
  function isLobbyOpen() {
    return !!(lobbyEl && lobbyEl.classList.contains("open"));
  }
  function isModalOpen() {
    const nmmOpen = !!document.querySelector("#nmm-root.open, #ngon-swap-overlay.open, #mp-dm[style*='flex']");
    return isSubOpen() || isLobbyOpen() || nmmOpen;
  }

  const MENU_WHEEL_STEP_PX = 90;
  const MENU_WHEEL_IDLE_MS = 180;
  const MENU_WHEEL_COOLDOWN_MS = 85;
  let menuWheelAcc = 0;
  let menuWheelLastMs = 0;
  let menuWheelCooldownUntil = 0;

  function normalizeWheelDeltaY(e) {
    let dy = Number(e && e.deltaY) || 0;
    if (e && e.deltaMode === 1) dy *= 32;
    else if (e && e.deltaMode === 2) dy *= 240;
    return dy;
  }

  function consumeMenuWheel(e) {
    const dy = normalizeWheelDeltaY(e);
    if (!dy || Math.abs(dy) < 1) return 0;
    const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    if (now < menuWheelCooldownUntil) {
      menuWheelLastMs = now;
      return 0;
    }
    if (now - menuWheelLastMs > MENU_WHEEL_IDLE_MS || (menuWheelAcc !== 0 && Math.sign(dy) !== Math.sign(menuWheelAcc))) {
      menuWheelAcc = 0;
    }
    menuWheelLastMs = now;
    menuWheelAcc += dy;
    if (Math.abs(menuWheelAcc) >= MENU_WHEEL_STEP_PX) {
      const dir = menuWheelAcc > 0 ? 1 : -1;
      menuWheelAcc = 0;
      menuWheelCooldownUntil = now + MENU_WHEEL_COOLDOWN_MS;
      return dir;
    }
    return 0;
  }

  function getMenuItems() {
    const items = [
      { id: "start", label: "Play", action: () => { if (typeof simulation !== "undefined") simulation.startGame(); } },
    ];
    if (document.body.classList.contains("has-autosave") && typeof saveGame !== "undefined") {
      items.push({ id: "continue", label: "Continue", action: () => saveGame.continueRun() });
    }
    items.push(
      { id: "create-lobby", label: "Multiplayer", action: () => openLobby() },
      { id: "mods", label: "Mods", action: () => { if (root.NMM) root.NMM.open(); } },
      { id: "messages", label: "Messages", action: () => { if (root.ngonMP && root.ngonMP.lobby) root.ngonMP.lobby.openDMs(); } },
      { id: "training", label: "Training", action: () => { if (typeof simulation !== "undefined") simulation.startGame(false, true); } },
      { id: "experiment", label: "Experiment", action: () => { if (typeof openExperimentMenu === "function") openExperimentMenu(); } },
    );
    if (typeof levelEditor !== "undefined") {
      items.push({ id: "editor", label: "Level Editor", action: () => levelEditor.open() });
    }
    items.push(
      { id: "settings", label: "Settings", action: () => openDetailsOverlay("Settings", document.querySelector("#settings-details")) },
      { id: "controls", label: "Controls", action: () => openDetailsOverlay("Controls", document.querySelector("#control-details")) },
      { id: "updates", label: "Updates", action: () => openDetailsOverlay("Updates", document.querySelector("#updates")) },
      { id: "about", label: "About", action: () => openDetailsOverlay("About", findAboutDetails()) },
      { id: "music", label: "Music", action: () => openDetailsOverlay("Music", document.querySelector("#music-details")) },
    );
    return items;
  }

  function findAboutDetails() {
    const all = document.querySelectorAll("#info details");
    for (const d of all) {
      const s = d.querySelector("summary");
      if (s && s.textContent.trim().toLowerCase() === "about") return d;
    }
    return null;
  }

  function ensureDOM() {
    if (typeof document === "undefined" || !document.body) return;
    if (!document.getElementById(STYLE_ID)) {
      const st = document.createElement("style");
      st.id = STYLE_ID;
      st.textContent = MENU_CSS;
      document.head.appendChild(st);
    }

    if (!wheelEl) {
      wheelEl = document.createElement("div");
      wheelEl.id = "ngon-menu-wheel";
      wheelEl.setAttribute("aria-label", "Main menu wheel");
      wheelEl.innerHTML = `
        <div class="ngon-mw-viewport">
          <div class="ngon-mw-list" id="ngon-mw-list"></div>
        </div>
      `;
      document.body.appendChild(wheelEl);
      wheelListEl = wheelEl.querySelector("#ngon-mw-list");
      wheelHintEl = null;

      for (const ev of ["mousedown", "pointerdown", "mouseup", "click", "dblclick"]) {
        wheelEl.addEventListener(ev, (e) => e.stopPropagation());
      }
      wheelEl.addEventListener("wheel", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const dir = consumeMenuWheel(e);
        if (dir) stepSelection(dir);
      }, { passive: false });

      // Touch swipe scrolling for mobile menu wheel
      let touchSwipeY = null;
      let touchSwiped = false;
      const vp = wheelEl.querySelector(".ngon-mw-viewport");
      if (vp) {
        vp.addEventListener("touchstart", (e) => {
          if (e.touches && e.touches.length === 1) {
            touchSwipeY = e.touches[0].clientY;
            touchSwiped = false;
          }
        }, { passive: true });
        vp.addEventListener("touchmove", (e) => {
          if (touchSwipeY === null || !e.touches || !e.touches.length) return;
          const cy = e.touches[0].clientY;
          const dy = touchSwipeY - cy;
          if (Math.abs(dy) >= 34) {
            stepSelection(dy > 0 ? 1 : -1);
            touchSwipeY = cy;
            touchSwiped = true;
          }
          e.preventDefault();
        }, { passive: false });
        vp.addEventListener("touchend", () => {
          touchSwipeY = null;
          setTimeout(() => { touchSwiped = false; }, 60);
        }, { passive: true });
        vp.addEventListener("click", (e) => {
          if (touchSwiped) {
            e.preventDefault();
            e.stopPropagation();
          }
        }, true);
      }
    }

    if (!subOverlayEl) {
      subOverlayEl = document.createElement("div");
      subOverlayEl.id = "ngon-menu-suboverlay";
      subOverlayEl.innerHTML = `
        <div class="ngon-sub-card">
          <div class="ngon-sub-head">
            <span class="ngon-sub-title" id="ngon-sub-title">Options</span>
            <button type="button" class="ngon-sub-close" id="ngon-sub-close">Close</button>
          </div>
          <div class="ngon-sub-body" id="ngon-sub-body"></div>
        </div>
      `;
      document.body.appendChild(subOverlayEl);
      subTitleEl = subOverlayEl.querySelector("#ngon-sub-title");
      subBodyEl = subOverlayEl.querySelector("#ngon-sub-body");
      for (const ev of ["mousedown", "pointerdown", "mouseup", "click", "wheel"]) {
        subOverlayEl.addEventListener(ev, (e) => e.stopPropagation());
      }
      subOverlayEl.addEventListener("click", (e) => {
        if (e.target === subOverlayEl) closeSubOverlay();
      });
      subOverlayEl.querySelector("#ngon-sub-close").onclick = () => closeSubOverlay();
    }

    if (!lobbyEl) {
      lobbyEl = document.createElement("div");
      lobbyEl.id = "ngon-lobby-overlay";
      document.body.appendChild(lobbyEl);
      for (const ev of ["mousedown", "pointerdown", "mouseup", "click", "wheel"]) {
        lobbyEl.addEventListener(ev, (e) => e.stopPropagation());
      }
      lobbyEl.addEventListener("click", (e) => {
        if (e.target === lobbyEl) closeLobby();
      });
    }
  }

  /* -------------------------------------------------------------- Wheel Logic */
  function getWheelItemHeight() {
    const first = wheelListEl && wheelListEl.querySelector(".ngon-mw-item");
    if (first && first.offsetHeight) return first.offsetHeight;
    return (typeof window !== "undefined" && window.innerHeight <= 700) ? 54 : 72;
  }

  function renderWheel() {
    ensureDOM();
    const items = getMenuItems();
    if (!items.length) return;
    selectedIndex = ((selectedIndex % items.length) + items.length) % items.length;

    wheelListEl.innerHTML = items.map((it, i) => {
      const dist = Math.abs(i - selectedIndex);
      const cls = dist === 0 ? "is-active" : dist === 1 ? "dist-1" : dist === 2 ? "dist-2" : "dist-far";
      return `<div class="ngon-mw-item ${cls}" data-mw-idx="${i}">
        <span>${esc(it.label)}</span>
      </div>`;
    }).join("");

    const itemH = getWheelItemHeight();
    const centerOffset = 2 * itemH; // row 2 of 5 centered
    wheelListEl.style.transform = `translateY(${centerOffset - selectedIndex * itemH}px)`;

    wheelListEl.querySelectorAll("[data-mw-idx]").forEach((row) => {
      row.onclick = () => {
        const idx = parseInt(row.dataset.mwIdx, 10);
        if (idx === selectedIndex) activateSelected();
        else {
          selectedIndex = idx;
          renderWheel();
          activateSelected();
        }
      };
    });
  }

  function stepSelection(delta) {
    const items = getMenuItems();
    if (!items.length) return;
    selectedIndex = (selectedIndex + delta + items.length) % items.length;
    renderWheel();
  }

  function activateSelected() {
    const items = getMenuItems();
    const cur = items[selectedIndex];
    if (cur && typeof cur.action === "function") cur.action();
  }

  /* ------------------------------------------------------- Sub-Overlay Cards */
  function openDetailsOverlay(title, detailsEl) {
    ensureDOM();
    closeSubOverlay();
    if (!detailsEl) return;
    const content = detailsEl.querySelector(".details-div") || detailsEl.querySelector("#mp-panel");
    if (!content) return;
    activeSubReturn = {
      node: content,
      parent: content.parentNode,
      nextSibling: content.nextSibling,
      detailsEl,
    };
    subTitleEl.textContent = title;
    subBodyEl.appendChild(content);
    subOverlayEl.classList.add("open");
    if (typeof titlePage !== "undefined" && typeof titlePage.menuChanged === "function") titlePage.menuChanged();
  }

  function closeSubOverlay() {
    if (activeSubReturn) {
      const { node, parent, nextSibling } = activeSubReturn;
      if (parent && node) {
        if (nextSibling && nextSibling.parentNode === parent) parent.insertBefore(node, nextSibling);
        else parent.appendChild(node);
      }
      activeSubReturn = null;
    }
    if (subOverlayEl) subOverlayEl.classList.remove("open");
    if (typeof titlePage !== "undefined" && typeof titlePage.menuChanged === "function") titlePage.menuChanged();
  }

  /* ------------------------------------------------------ Create Lobby GUI */
  function openLobby() {
    ensureDOM();
    closeSubOverlay();
    lobbyEl.classList.add("open");
    renderLobby();
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = setInterval(() => {
      if (isLobbyOpen()) renderLobbyDirectoryOnly();
    }, 1500);
  }

  function closeLobby() {
    if (lobbyEl) lobbyEl.classList.remove("open");
    if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; }
  }

  function renderLobby() {
    if (!lobbyEl) return;
    const mp = root.ngonMP;
    const S = mp && mp.S;
    const core = mp && mp.core;
    const lobby = mp && mp.lobby;
    const hasPeers = !!(mp && typeof mp.hasPeers === "function" && mp.hasPeers());
    const editable = !hasPeers || !!(S && S.isHost);
    const allModes = (core && core.MP_MODES) || [{ id: "coop", label: "Co-op", desc: "Cooperative run" }];
    const modes = allModes.filter((md) => md && md.id === "coop");
    const curModeId = (modes.some((md) => md.id === (S && S.room && S.room.mode))) ? S.room.mode : "coop";
    if (editable && S && S.room && !S.inGame && S.room.mode !== "coop") S.room.mode = "coop";
    const curModeCfg = core ? core.getModeConfig(curModeId) : { pvp: false, desc: "" };
    const peers = mp && typeof mp.getPeers === "function" ? mp.getPeers() : [];
    const maxP = (S && S.room && S.room.max) || 8;
    const seedVal = lobby ? lobby.getSeed() : "";
    const statusTxt = S && S.id
      ? (peers.length ? `${S.isHost ? "Hosting" : "Joined"} · ${peers.length + 1}/${maxP} Players` : `Online as ${S.name || "Player"}`)
      : "Connecting to multiplayer network...";

    lobbyEl.innerHTML = `
      <div class="ngon-lb-card">
        <div class="ngon-lb-head">
          <div class="ngon-lb-title-wrap">
            <span class="ngon-lb-title">Multiplayer</span>
            <span class="ngon-lb-status">${esc(statusTxt)}</span>
          </div>
          <div class="ngon-lb-head-actions">
            <button type="button" class="ngon-lb-btn" id="lb-dm-btn">Messages</button>
            <button type="button" class="ngon-lb-btn" id="lb-close-btn">Close</button>
          </div>
        </div>
        <div class="ngon-lb-grid">
          <div class="ngon-lb-col">
            <div class="ngon-lb-sec-title">Match & Rules${editable ? "" : " (Controlled by Host)"}</div>
            <div class="ngon-lb-field">
              <label for="lb-username">Username</label>
              <input type="text" id="lb-username" maxlength="20" value="${esc((S && (S.baseName || S.name)) || "")}" placeholder="Enter username" autocomplete="off" spellcheck="false" />
            </div>
            <div class="ngon-lb-field">
              <label for="lb-mode">Game Mode</label>
              <select id="lb-mode" ${editable ? "" : "disabled"}>
                ${modes.map((md) => `<option value="${esc(md.id)}"${md.id === curModeId ? " selected" : ""}>${esc(md.label)}</option>`).join("")}
              </select>
              <div class="ngon-lb-desc">${esc(curModeCfg.desc || "")}</div>
            </div>

            <div class="ngon-lb-exp-card${experimentalMode ? " is-on" : ""}" id="lb-exp-toggle">
              <div>
                <div class="ngon-lb-exp-title">Experimental Mode</div>
                <div class="ngon-lb-exp-sub">Everyone selects starting weapons, field & tech before drop-in</div>
              </div>
              <input type="checkbox" id="lb-exp-cb" ${experimentalMode ? "checked" : ""} ${editable ? "" : "disabled"} />
            </div>

            <div class="ngon-lb-checks">
              <label class="ngon-lb-chk"><input type="checkbox" id="lb-scale" ${S && S.room.scaleWithPlayers ? "checked" : ""} ${editable ? "" : "disabled"} /> Scale Mobs & HP</label>
              <label class="ngon-lb-chk"><input type="checkbox" id="lb-share" ${S && S.room.share ? "checked" : ""} ${editable ? "" : "disabled"} /> Shared Upgrades</label>
              <label class="ngon-lb-chk"><input type="checkbox" id="lb-open" ${!(S && S.room.ask) ? "checked" : ""} ${editable ? "" : "disabled"} /> Open Party</label>
              <label class="ngon-lb-chk"><input type="checkbox" id="lb-pvp" ${(S && S.pvp) || curModeCfg.pvp ? "checked" : ""} ${(!editable || curModeCfg.pvp) ? "disabled" : ""} /> PvP Combat</label>
              <label class="ngon-lb-chk"><input type="checkbox" id="lb-comm" ${lobby && lobby.communityOn() ? "checked" : ""} ${editable ? "" : "disabled"} /> Community Maps</label>
            </div>

            <div class="ngon-lb-row2">
              <div class="ngon-lb-field">
                <label for="lb-max">Max Players</label>
                <select id="lb-max" ${editable ? "" : "disabled"}>
                  ${[2,3,4,5,6,7,8,9,10,11,12].map((n) => `<option value="${n}"${n === maxP ? " selected" : ""}>${n}</option>`).join("")}
                </select>
              </div>
              <div class="ngon-lb-field">
                <label for="lb-seed">Run Seed</label>
                <input type="text" id="lb-seed" value="${esc(seedVal)}" placeholder="Random seed" ${editable ? "" : "disabled"} autocomplete="off" spellcheck="false" />
              </div>
            </div>

            <div class="ngon-lb-util">
              <button type="button" class="ngon-lb-btn" id="lb-mods-btn">Mods</button>
              <button type="button" class="ngon-lb-btn" id="lb-load-btn" ${editable ? "" : "disabled"}>Load Saved Match...</button>
              <input type="file" id="lb-file" accept=".json,application/json" style="display:none" />
            </div>
          </div>

          <div class="ngon-lb-col">
            <div class="ngon-lb-sec-title">Party Roster (${peers.length + 1} / ${maxP})</div>
            <div class="ngon-lb-list" id="lb-roster"></div>
            <div class="ngon-lb-sec-title" style="margin-top:4px;">Online Players Directory</div>
            <div class="ngon-lb-field">
              <input type="text" id="lb-dir-search" value="${esc(dirSearch)}" placeholder="Search online players..." autocomplete="off" spellcheck="false" />
            </div>
            <div class="ngon-lb-list" id="lb-dir"></div>
          </div>
        </div>
        <div class="ngon-lb-foot">
          <button type="button" class="ngon-lb-btn" id="lb-back-btn">Back</button>
          <button type="button" class="ngon-lb-btn primary" id="lb-start-btn" ${editable ? "" : "disabled"}>${experimentalMode ? "Start Experimental Lobby" : "Start Lobby Match"}</button>
        </div>
      </div>
    `;

    lobbyEl.querySelector("#lb-close-btn").onclick = () => closeLobby();
    lobbyEl.querySelector("#lb-back-btn").onclick = () => closeLobby();
    lobbyEl.querySelector("#lb-dm-btn").onclick = () => { if (lobby) lobby.openDMs(); };
    lobbyEl.querySelector("#lb-mods-btn").onclick = () => { if (root.NMM) root.NMM.open(); };

    const nameEl = lobbyEl.querySelector("#lb-username");
    if (nameEl) {
      let nameDebounce = null;
      const commitName = () => {
        clearTimeout(nameDebounce);
        if (lobby && typeof lobby.setName === "function") {
          lobby.setName(nameEl.value);
          renderLobbyDirectoryOnly();
        }
      };
      nameEl.oninput = () => {
        clearTimeout(nameDebounce);
        nameDebounce = setTimeout(commitName, 500);
      };
      nameEl.onchange = commitName;
      nameEl.onkeydown = (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commitName();
          nameEl.blur();
        }
      };
    }

    const fIn = lobbyEl.querySelector("#lb-file");
    lobbyEl.querySelector("#lb-load-btn").onclick = () => fIn && fIn.click();
    if (fIn) {
      fIn.onchange = () => {
        const f = fIn.files && fIn.files[0];
        fIn.value = "";
        if (f && lobby) { closeLobby(); lobby.loadMatchFile(f); }
      };
    }

    const modeEl = lobbyEl.querySelector("#lb-mode");
    const scaleEl = lobbyEl.querySelector("#lb-scale");
    const shareEl = lobbyEl.querySelector("#lb-share");
    const openEl = lobbyEl.querySelector("#lb-open");
    const pvpEl = lobbyEl.querySelector("#lb-pvp");
    const commEl = lobbyEl.querySelector("#lb-comm");
    const maxEl = lobbyEl.querySelector("#lb-max");
    const seedEl = lobbyEl.querySelector("#lb-seed");
    const expCard = lobbyEl.querySelector("#lb-exp-toggle");
    const expCb = lobbyEl.querySelector("#lb-exp-cb");

    const pushRoom = () => {
      if (!mp || !editable) return;
      const modeVal = modeEl.value;
      const mc = core ? core.getModeConfig(modeVal) : { pvp: false };
      mp.setRoom({
        mode: modeVal,
        scaleWithPlayers: scaleEl.checked,
        share: shareEl.checked,
        ask: !openEl.checked,
        pvp: mc.pvp ? true : pvpEl.checked,
        max: parseInt(maxEl.value, 10) || 8,
      });
      if (modeVal === "tdm" && root.ngonMPModes && typeof root.ngonMPModes.assignTeams === "function") {
        root.ngonMPModes.assignTeams();
      }
      renderLobby();
    };

    modeEl.onchange = scaleEl.onchange = shareEl.onchange = openEl.onchange = pvpEl.onchange = maxEl.onchange = pushRoom;
    commEl.onchange = () => { if (lobby && editable) lobby.setCommunity(commEl.checked); };
    seedEl.oninput = () => { if (lobby && editable) lobby.setSeed(seedEl.value); };

    expCard.onclick = (e) => {
      if (!editable) return;
      if (e.target !== expCb) expCb.checked = !expCb.checked;
      experimentalMode = !!expCb.checked;
      expCard.classList.toggle("is-on", experimentalMode);
      const startBtn = lobbyEl.querySelector("#lb-start-btn");
      if (startBtn) startBtn.textContent = experimentalMode ? "Start Experimental Lobby" : "Start Lobby Match";
    };

    lobbyEl.querySelector("#lb-start-btn").onclick = () => {
      if (!lobby) return;
      closeLobby();
      lobby.startLobbyMatch(experimentalMode);
    };

    const searchEl = lobbyEl.querySelector("#lb-dir-search");
    searchEl.oninput = () => { dirSearch = searchEl.value; renderLobbyDirectoryOnly(); };

    renderLobbyDirectoryOnly();
  }

  function renderLobbyDirectoryOnly() {
    if (!lobbyEl) return;
    const rosterEl = lobbyEl.querySelector("#lb-roster");
    const dirEl = lobbyEl.querySelector("#lb-dir");
    if (!rosterEl || !dirEl) return;
    const mp = root.ngonMP;
    const S = mp && mp.S;
    const lobby = mp && mp.lobby;
    const hasPeers = !!(mp && typeof mp.hasPeers === "function" && mp.hasPeers());
    const peers = mp && typeof mp.getPeers === "function" ? mp.getPeers() : [];
    const maxP = (S && S.room && S.room.max) || 8;
    const statusEl = lobbyEl.querySelector(".ngon-lb-status");
    if (statusEl) {
      statusEl.textContent = S && S.id
        ? (peers.length ? `${S.isHost ? "Hosting" : "Joined"} · ${peers.length + 1}/${maxP} Players` : `Online as ${S.name || "Player"}`)
        : "Connecting to multiplayer network...";
    }
    const nameEl = lobbyEl.querySelector("#lb-username");
    if (nameEl && document.activeElement !== nameEl && S && (S.baseName || S.name)) {
      nameEl.value = S.baseName || S.name;
    }
    const isTdm = S && S.room && S.room.mode === "tdm";

    const myTeam = (S && (S.team || (S.room.teams && S.room.teams[S.id]))) || "red";
    let rHtml = `<div class="ngon-lb-person">
      <div class="ngon-lb-pinfo">
        <div class="ngon-lb-pname">${esc((S && S.name) || "You")} (You)</div>
        <div class="ngon-lb-psub">${(!hasPeers || (S && S.isHost)) ? "Host" : "Guest"}${isTdm ? ` · ${myTeam === "blue" ? "Blue Squad" : "Red Squad"}` : ""}</div>
      </div>
      <div class="ngon-lb-pacts">
        ${isTdm ? `<button type="button" class="ngon-lb-btn" id="lb-switch-team">Switch Team</button>` : ""}
      </div>
    </div>`;

    for (const p of peers) {
      rHtml += `<div class="ngon-lb-person">
        <div class="ngon-lb-pinfo">
          <div class="ngon-lb-pname">${esc(p.name)}</div>
          <div class="ngon-lb-psub">Connected${isTdm && p.team ? ` · ${p.team === "blue" ? "Blue Squad" : "Red Squad"}` : ""}</div>
        </div>
        <div class="ngon-lb-pacts">
          ${(!hasPeers || (S && S.isHost)) ? `<button type="button" class="ngon-lb-btn danger" data-lb-kick="${esc(p.id)}">Kick</button>` : ""}
        </div>
      </div>`;
    }
    rosterEl.innerHTML = rHtml;
    const swBtn = rosterEl.querySelector("#lb-switch-team");
    if (swBtn) swBtn.onclick = () => { if (root.ngonMPModes) { root.ngonMPModes.toggleMyTeam(); renderLobbyDirectoryOnly(); } };
    rosterEl.querySelectorAll("[data-lb-kick]").forEach((b) => {
      b.onclick = () => { if (lobby) { lobby.kickPeer(b.dataset.lbKick, "kicked by host"); renderLobbyDirectoryOnly(); } };
    });

    const q = dirSearch.trim().toLowerCase();
    const users = lobby ? lobby.getDirectory().filter((u) => u.id !== (S && S.id) && (!q || String(u.name || "").toLowerCase().includes(q))) : [];
    if (!users.length) {
      dirEl.innerHTML = `<div class="ngon-lb-desc">${q ? "No online players match your search." : "No other online players visible yet."}</div>`;
      return;
    }
    dirEl.innerHTML = users.map((u) => {
      const connected = peers.some((p) => p.id === u.id);
      return `<div class="ngon-lb-person">
        <div class="ngon-lb-pinfo">
          <div class="ngon-lb-pname">${esc(u.name || "Player")}</div>
          <div class="ngon-lb-psub">${u.g ? `In Match · Stage ${(u.lc | 0) + 1}` : "In Main Menu"}</div>
        </div>
        <div class="ngon-lb-pacts">
          ${connected
            ? `<span class="ngon-lb-psub">In Party</span>`
            : `<button type="button" class="ngon-lb-btn" data-lb-inv="${esc(u.id)}" data-lb-nm="${esc(u.name || "Player")}">Invite</button>
               <button type="button" class="ngon-lb-btn" data-lb-join="${esc(u.id)}">Join</button>`}
        </div>
      </div>`;
    }).join("");

    dirEl.querySelectorAll("[data-lb-inv]").forEach((btn) => {
      btn.onclick = () => {
        if (lobby) {
          lobby.invitePlayer(btn.dataset.lbInv, btn.dataset.lbNm);
          btn.textContent = "Invited";
          btn.disabled = true;
        }
      };
    });
    dirEl.querySelectorAll("[data-lb-join]").forEach((btn) => {
      btn.onclick = () => {
        if (lobby) {
          lobby.requestJoin(btn.dataset.lbJoin);
          btn.textContent = "Requested";
          btn.disabled = true;
        }
      };
    });
  }

  /* ------------------------------------------------------ Title Lifecycle */
  let lastShowWheel = null;
  function syncVisibility() {
    ensureDOM();
    const sp = document.getElementById("splash");
    if (sp && sp.onclick) sp.onclick = null;
    const onTitle = typeof simulation !== "undefined" ? !!simulation.onTitlePage : true;
    const expGrid = document.getElementById("experiment-grid");
    const inExpSelect = !!(expGrid && (expGrid.style.display === "grid" || getComputedStyle(expGrid).display === "grid" || (typeof build !== "undefined" && build.isExperimentSelection)));
    const showWheel = onTitle && !inExpSelect;
    const changed = lastShowWheel !== showWheel;
    lastShowWheel = showWheel;

    document.body.classList.toggle("ngon-menu-active", showWheel);
    wheelEl.classList.toggle("open", showWheel);
    if (showWheel) renderWheel();
    else {
      closeSubOverlay();
      closeLobby();
    }
    if (changed && typeof titlePage !== "undefined" && typeof titlePage.buildRoom === "function" && titlePage.isOn) {
      titlePage.buildRoom();
    }
  }

  function attachGlobalKeys() {
    window.addEventListener("keydown", (e) => {
      if (isLobbyOpen() && e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeLobby();
        return;
      }
      if (isSubOpen() && e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeSubOverlay();
        return;
      }
      if (typeof simulation === "undefined" || !simulation.onTitlePage) return;
      if (!wheelEl || !wheelEl.classList.contains("open") || isModalOpen()) return;
      const tgt = e.target;
      if (tgt && (tgt.tagName === "INPUT" || tgt.tagName === "TEXTAREA" || tgt.tagName === "SELECT" || tgt.isContentEditable)) return;

      if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        stepSelection(-1);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        stepSelection(1);
      } else if (e.key === "Enter") {
        const cur = getMenuItems()[selectedIndex];
        if (cur && cur.id !== "start" && cur.id !== "continue" && cur.id !== "training") {
          e.preventDefault();
          e.stopPropagation();
          activateSelected();
        }
      }
    }, true);

    window.addEventListener("wheel", (e) => {
      if (typeof simulation === "undefined" || !simulation.onTitlePage) return;
      if (!wheelEl || !wheelEl.classList.contains("open") || isModalOpen()) return;
      const dir = consumeMenuWheel(e);
      if (dir) stepSelection(dir);
    }, { passive: true });
  }

  function boot() {
    if (typeof document === "undefined" || !document.body) { setTimeout(boot, 100); return; }
    ensureDOM();
    attachGlobalKeys();
    syncVisibility();

    // Refresh wheel if body classes (has-autosave / has-level-editor) or #splash visibility change
    const obs = new MutationObserver(() => syncVisibility());
    obs.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    const expGrid = document.getElementById("experiment-grid");
    if (expGrid) obs.observe(expGrid, { attributes: true, attributeFilter: ["style"] });
  }

  root.ngonMenu = {
    openLobby,
    closeLobby,
    closeSubOverlay,
    syncVisibility,
    onSplashEnter: syncVisibility,
    onSplashExit: syncVisibility,
    isOverlayOpen: isModalOpen,
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})(typeof globalThis !== "undefined" ? globalThis : window);
