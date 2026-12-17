/* ==========================================================================
   n-gon Geometric Vector Icons & Core 6-Weapon Swap Modal
   Loaded before bullet.js / powerup.js / index.js so both the always-active
   6-weapon replacement modal and the optional UI Overhaul HUD share icons.
   ========================================================================== */
(function (root) {
  "use strict";

  const GUN_SHAPES = {
    // Base 12
    "nail gun": `<rect x="4" y="13" width="19" height="6" rx="1.5"/><path d="M9 19l-1.5 8h4l1.2-8M23 15h6v2h-6z"/><line x1="25" y1="16" x2="31" y2="16" stroke="var(--ui-accent,#0891b2)" stroke-width="2"/>`,
    "shotgun": `<path d="M3 16h25v4H13l-5 6H4l3-6H3z"/><rect x="11" y="20" width="9" height="3" rx="1"/><line x1="29" y1="14" x2="31" y2="14" stroke="var(--ui-accent,#0891b2)" stroke-width="1.8"/><line x1="29" y1="18" x2="31" y2="18" stroke="var(--ui-accent,#0891b2)" stroke-width="1.8"/><line x1="29" y1="22" x2="31" y2="22" stroke="var(--ui-accent,#0891b2)" stroke-width="1.8"/>`,
    "super balls": `<circle cx="11" cy="18" r="5" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="22" cy="12" r="4" fill="var(--ui-accent,#0891b2)"/><circle cx="23" cy="23" r="3.5" fill="none" stroke="currentColor" stroke-width="2"/>`,
    "wave": `<path d="M4 17c3-7 5-7 8 0s5 7 8 0 5-7 8 0" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2.4" stroke-linecap="round"/><rect x="3" y="14" width="5" height="6" rx="1"/>`,
    "missiles": `<path d="M6 14h16l6 3-6 3H6l2-3z"/><path d="M6 12l4 2-4 2M6 18l4 2-4 2"/><path d="M25 17h4" stroke="var(--ui-accent,#0891b2)" stroke-width="2.2"/>`,
    "grenades": `<circle cx="16" cy="18" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M13 7h6v3h-6zM19 8l4-2"/><circle cx="16" cy="18" r="3" fill="var(--ui-accent,#0891b2)"/>`,
    "spores": `<circle cx="16" cy="16" r="5"/><circle cx="8" cy="11" r="2.6" fill="var(--ui-accent,#0891b2)"/><circle cx="24" cy="11" r="2.6" fill="var(--ui-accent,#0891b2)"/><circle cx="10" cy="24" r="2.4"/><circle cx="23" cy="23" r="2.4"/><path d="M12 13l-3-2M20 13l3-2M13 20l-2 3M19 20l3 2" stroke="currentColor" stroke-width="1.4"/>`,
    "drones": `<polygon points="16,7 25,16 16,25 7,16" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="16" cy="16" r="3.5" fill="var(--ui-accent,#0891b2)"/><circle cx="8" cy="8" r="2"/><circle cx="24" cy="24" r="2"/>`,
    "foam": `<circle cx="11" cy="19" r="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="18" cy="14" r="5.5" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2"/><circle cx="23" cy="21" r="4" fill="none" stroke="currentColor" stroke-width="2"/>`,
    "harpoon": `<line x1="4" y1="24" x2="26" y2="8" stroke="currentColor" stroke-width="2.4"/><polygon points="28,6 20,8 25,14" fill="var(--ui-accent,#0891b2)"/><path d="M10 20l3-6" stroke="currentColor" stroke-width="1.8"/>`,
    "mine": `<polygon points="16,6 25,11 25,21 16,26 7,21 7,11" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="16" cy="16" r="3.5" fill="var(--ui-accent,#0891b2)"/><path d="M16 3v3M16 26v3M4 16h3M25 16h3" stroke="currentColor" stroke-width="2"/>`,
    "laser": `<rect x="4" y="13" width="9" height="6" rx="1"/><line x1="13" y1="16" x2="30" y2="16" stroke="var(--ui-accent,#0891b2)" stroke-width="3"/><line x1="13" y1="16" x2="30" y2="16" stroke="currentColor" stroke-width="1"/>`,

    // Modded / Native 30
    "sword": `<path d="M7 25l16-16 4-2-2 4L9 27z"/><path d="M8 19l5 5" stroke="var(--ui-accent,#0891b2)" stroke-width="2.5" stroke-linecap="round"/>`,
    "scythe": `<line x1="7" y1="27" x2="21" y2="9" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M19 8c6 0 10 4 9 11-2-5-5-7-10-7z" fill="var(--ui-accent,#0891b2)"/>`,
    "spear": `<line x1="5" y1="26" x2="23" y2="10" stroke="currentColor" stroke-width="2.2"/><polygon points="28,5 19,9 24,14" fill="var(--ui-accent,#0891b2)"/>`,
    "rebar": `<rect x="4" y="14" width="24" height="4" rx="1"/><path d="M9 13v6M14 13v6M19 13v6M24 13v6" stroke="var(--ui-accent,#0891b2)" stroke-width="1.8"/>`,
    "blast": `<path d="M6 16l7-4v8z"/><path d="M17 10a8 8 0 010 12M22 7a12 12 0 010 18" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2.2" stroke-linecap="round"/>`,
    "flank": `<rect x="13" y="11" width="6" height="10" rx="1"/><path d="M11 16H4l3-3m-3 3l3 3M21 16h7l-3-3m3 3l-3 3" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
    "sniper": `<rect x="3" y="15" width="26" height="3.5" rx="1"/><rect x="10" y="10" width="9" height="3" rx="1"/><circle cx="24" cy="16.5" r="4" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="1.8"/><path d="M9 18l-2 7h4l1-7"/>`,
    "portal gun": `<rect x="5" y="13" width="14" height="6" rx="2"/><ellipse cx="25" cy="16" rx="3.5" ry="8" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2.2"/><circle cx="15" cy="16" r="2" fill="var(--ui-accent,#0891b2)"/>`,
    "ferrofluid": `<circle cx="14" cy="17" r="6"/><circle cx="23" cy="11" r="3" fill="var(--ui-accent,#0891b2)"/><circle cx="24" cy="21" r="2.5"/><path d="M14 8v3M14 23v3M6 17h3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
    "rail arc": `<path d="M4 13h8v6H4z"/><path d="M12 16l5-6 4 10 6-7" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`,
    "glaive": `<circle cx="16" cy="16" r="3" fill="var(--ui-accent,#0891b2)"/><path d="M16 5c4 2 4 6 0 8M26 21c-4 2-7 0-7-4M6 21c0-4 3-6 7-4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>`,
    "frost lance": `<line x1="6" y1="25" x2="21" y2="11" stroke="var(--ui-accent,#0891b2)" stroke-width="2.4"/><polygon points="27,5 17,9 21,11 23,15" fill="var(--ui-accent,#0891b2)" stroke="currentColor" stroke-width="1.4"/><path d="M12 16l4 4M15 13l4 4" stroke="currentColor" stroke-width="1.6"/>`,
    "plasma whip": `<rect x="4" y="21" width="6" height="5" rx="1"/><path d="M9 22C13 10 18 24 23 11c2-4 5-4 6-2" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2.4" stroke-linecap="round"/>`,
    "crossbow": `<line x1="5" y1="16" x2="26" y2="16" stroke="currentColor" stroke-width="2.2"/><path d="M19 6c5 6 5 14 0 20" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M19 6L9 16l10 10" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="1.4"/><polygon points="28,16 23,13 23,19" fill="var(--ui-accent,#0891b2)"/>`,
    "nanite": `<polygon points="16,6 23,10 23,18 16,22 9,18 9,10" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="16" cy="14" r="2.2" fill="var(--ui-accent,#0891b2)"/><circle cx="8" cy="24" r="2" fill="var(--ui-accent,#0891b2)"/><circle cx="24" cy="24" r="2"/>`,
    "resonator": `<circle cx="11" cy="16" r="4"/><path d="M17 11a7 7 0 010 10M21 8a11 11 0 010 16M25 5a15 15 0 010 22" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2" stroke-linecap="round"/>`,
    "vortex": `<circle cx="16" cy="16" r="3" fill="var(--ui-accent,#0891b2)"/><path d="M16 7a9 9 0 019 9M16 25a9 9 0 01-9-9M11 11a7 7 0 0110 0M21 21a7 7 0 01-10 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
    "prism": `<polygon points="16,5 26,24 6,24" fill="none" stroke="currentColor" stroke-width="2.2"/><line x1="3" y1="16" x2="11" y2="16" stroke="currentColor" stroke-width="2"/><path d="M21 15l8-3M21 17l8 0M21 19l8 3" stroke="var(--ui-accent,#0891b2)" stroke-width="2"/>`,
    "magma": `<path d="M16 5c4 5 7 9 7 14a7 7 0 11-14 0c0-5 3-9 7-14z" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="16" cy="19" r="3" fill="var(--ui-accent,#0891b2)"/>`,
    "needler": `<path d="M4 17l11-4v8z"/><line x1="17" y1="12" x2="28" y2="10" stroke="var(--ui-accent,#0891b2)" stroke-width="2"/><line x1="17" y1="16" x2="29" y2="16" stroke="currentColor" stroke-width="2"/><line x1="17" y1="20" x2="28" y2="22" stroke="var(--ui-accent,#0891b2)" stroke-width="2"/>`,
    "tether": `<circle cx="8" cy="16" r="3.5" fill="var(--ui-accent,#0891b2)"/><circle cx="24" cy="16" r="3.5" fill="var(--ui-accent,#0891b2)"/><path d="M11.5 16c2.5-4 6.5 4 9 0" fill="none" stroke="currentColor" stroke-width="2.2"/>`,
    "scattergun": `<rect x="4" y="13" width="13" height="6" rx="1"/><circle cx="22" cy="11" r="2" fill="var(--ui-accent,#0891b2)"/><circle cx="27" cy="16" r="2.2"/><circle cx="22" cy="21" r="2" fill="var(--ui-accent,#0891b2)"/><circle cx="26" cy="9" r="1.5"/>`,
    "flail": `<rect x="4" y="21" width="5" height="6" rx="1"/><path d="M8 21l8-6" stroke="currentColor" stroke-width="2" stroke-dasharray="2.5 2.5"/><circle cx="22" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M22 5v2M22 17v2M15 12h2M27 12h2" stroke="var(--ui-accent,#0891b2)" stroke-width="2"/>`,
    "chain lightning": `<polygon points="15,5 8,17 15,17 13,27 24,14 17,14" fill="var(--ui-accent,#0891b2)" stroke="currentColor" stroke-width="1.2"/>`,
    "black hole launcher": `<circle cx="16" cy="16" r="5.5"/><ellipse cx="16" cy="16" rx="12" ry="4.5" transform="rotate(-25 16 16)" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2"/>`,
    "turret deployer": `<rect x="7" y="21" width="18" height="4" rx="1"/><rect x="11" y="12" width="10" height="8" rx="1.5"/><line x1="21" y1="15" x2="29" y2="15" stroke="var(--ui-accent,#0891b2)" stroke-width="2.5"/><circle cx="16" cy="15" r="2" fill="var(--ui-accent,#0891b2)"/>`,
    "blueprint gun": `<rect x="6" y="7" width="20" height="18" rx="2" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2"/><path d="M10 13h12M10 19h8M16 10v12" stroke="currentColor" stroke-width="1.6"/>`,
    "flamethrower": `<rect x="4" y="14" width="11" height="5" rx="1"/><path d="M16 16c2-5 7-6 11-2-2 2-2 4 1 5-4 4-9 3-12-3z" fill="var(--ui-accent,#0891b2)"/>`,
    "summon gun": `<polygon points="16,5 26,23 6,23" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2"/><circle cx="16" cy="17" r="3"/>`,
    "magnet gun": `<path d="M9 8v9a7 7 0 0014 0V8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M7 8h4M21 8h4" stroke="var(--ui-accent,#0891b2)" stroke-width="3"/>`,
    // Gojo Cursed Techniques
    "reversal red": `<circle cx="16" cy="16" r="5" fill="#ef4444"/><circle cx="16" cy="16" r="9.5" fill="none" stroke="#f87171" stroke-width="1.8"/><path d="M16 3v3M16 26v3M3 16h3M26 16h3" stroke="#fca5a5" stroke-width="2" stroke-linecap="round"/>`,
    "blue": `<circle cx="16" cy="16" r="3.5" fill="#38bdf8"/><circle cx="16" cy="16" r="7.5" fill="none" stroke="#0284c7" stroke-width="2" stroke-dasharray="6 3"/><path d="M8 8l3 3M24 24l-3-3M24 8l-3 3M8 24l3-3" stroke="#7dd3fc" stroke-width="1.8" stroke-linecap="round"/>`,
    "hollow purple": `<circle cx="12" cy="16" r="5.5" fill="none" stroke="#38bdf8" stroke-width="1.8"/><circle cx="20" cy="16" r="5.5" fill="none" stroke="#ef4444" stroke-width="1.8"/><circle cx="16" cy="16" r="5" fill="#a855f7" stroke="#f5d0fe" stroke-width="1.4"/>`,
    "unlimited void": `<circle cx="16" cy="16" r="10.5" fill="#090d1f" stroke="#818cf8" stroke-width="2"/><circle cx="16" cy="16" r="5.5" fill="none" stroke="#e0e7ff" stroke-width="1.4" stroke-dasharray="3 2.5"/><circle cx="11" cy="12" r="1.3" fill="#fff"/><circle cx="21" cy="14" r="1.1" fill="#93c5fd"/><circle cx="14" cy="21" r="1.2" fill="#c4b5fd"/>`,
    // Universal Cursed Techniques
    "straw doll": `<path d="M5 10l9 4-2 5-9-4z" fill="currentColor"/><line x1="11" y1="16" x2="7" y2="27" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M18 11l10-3M18 16l11 0M18 21l10 3" stroke="#f43f5e" stroke-width="2.2" stroke-linecap="round"/><circle cx="18" cy="11" r="1.4" fill="#fda4af"/><circle cx="18" cy="16" r="1.4" fill="#fda4af"/><circle cx="18" cy="21" r="1.4" fill="#fda4af"/>`,
    "divergent fist": `<rect x="7" y="11" width="14" height="10" rx="3" fill="currentColor"/><circle cx="23" cy="16" r="4.5" fill="none" stroke="#38bdf8" stroke-width="2"/><circle cx="25" cy="16" r="2.2" fill="#f43f5e"/><path d="M12 7l4 4M22 6l-2 4M22 26l-2-4" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round"/>`,
    "piercing blood": `<circle cx="9" cy="16" r="4" fill="#b91c1c" stroke="#fecaca" stroke-width="1.4"/><line x1="13" y1="16" x2="30" y2="16" stroke="#dc2626" stroke-width="3.2" stroke-linecap="round"/><line x1="13" y1="16" x2="30" y2="16" stroke="#fee2e2" stroke-width="1.2"/><ellipse cx="22" cy="16" rx="1.6" ry="5" fill="none" stroke="#fca5a5" stroke-width="1.4"/>`,
    "cursed speech": `<path d="M7 11l5 5-5 5M12 10a7 7 0 010 12" fill="none" stroke="currentColor" stroke-width="2"/><path d="M17 9a9 9 0 010 14M22 6a12 12 0 010 20" fill="none" stroke="#a855f7" stroke-width="2.2" stroke-linecap="round"/><circle cx="15" cy="16" r="1.8" fill="#facc15"/>`,
    "boogie woogie": `<path d="M12 8l3 8-3 8M20 8l-3 8 3 8" fill="none" stroke="#22d3ee" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="16" cy="16" r="3" fill="#facc15"/><path d="M6 12l3-3M26 20l-3 3M26 12l-3-3M6 20l3 3" stroke="#22d3ee" stroke-width="1.8" stroke-linecap="round"/>`,
    // Saitama
    "normal punch": `<rect x="5" y="11" width="13" height="10" rx="3" fill="#ef4444"/><path d="M19 10a7 7 0 010 12M23 7a11 11 0 010 18" fill="none" stroke="#facc15" stroke-width="2.2" stroke-linecap="round"/><line x1="2" y1="16" x2="6" y2="16" stroke="currentColor" stroke-width="2.4"/>`,
    "consecutive normal punches": `<rect x="4" y="7" width="10" height="6" rx="2" fill="#ef4444"/><rect x="11" y="13" width="11" height="6" rx="2" fill="#f97316"/><rect x="5" y="19" width="10" height="6" rx="2" fill="#ef4444"/><path d="M23 9l6 0M25 16l5 0M23 23l6 0" stroke="#facc15" stroke-width="2" stroke-linecap="round"/>`,
    "serious punch": `<rect x="4" y="11" width="11" height="10" rx="2.5" fill="#dc2626"/><polygon points="16,13 30,6 30,26 16,19" fill="#fde047" opacity="0.9"/><line x1="16" y1="16" x2="30" y2="16" stroke="#fff" stroke-width="2"/>`,
    "serious sneeze": `<path d="M6 16l22-10v20z" fill="none" stroke="#fde047" stroke-width="2" stroke-linejoin="round"/><path d="M9 16l17-6M9 16l17 0M9 16l17 6" stroke="#38bdf8" stroke-width="2" stroke-linecap="round"/><circle cx="6" cy="16" r="2.5" fill="#facc15"/>`,
    // Hakari
    "pachinko ball": `<circle cx="22" cy="12" r="4" fill="#10b981" stroke="#a7f3d0" stroke-width="1.4"/><polyline points="4,24 12,11 16,22 22,12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="11" r="1.4" fill="#facc15"/><circle cx="16" cy="22" r="1.4" fill="#facc15"/>`,
    "slot spin": `<rect x="4" y="8" width="21" height="16" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><line x1="11" y1="8" x2="11" y2="24" stroke="currentColor" stroke-width="1.5"/><line x1="18" y1="8" x2="18" y2="24" stroke="currentColor" stroke-width="1.5"/><path d="M6.5 14h2.5l-1.5 5M13.5 14h2.5l-1.5 5M20 14h2.5l-1.5 5" fill="none" stroke="#10b981" stroke-width="1.8" stroke-linecap="round"/><path d="M25 18h3v-6" fill="none" stroke="#f43f5e" stroke-width="2" stroke-linecap="round"/><circle cx="28" cy="11" r="2" fill="#f43f5e"/>`,
    "riichi reach": `<rect x="4" y="13.5" width="24" height="5" rx="2" transform="rotate(-18 16 16)" fill="#f8fafc" stroke="currentColor" stroke-width="1.8"/><circle cx="16" cy="16" r="2.2" fill="#ef4444"/><path d="M8 7l2 3M24 22l2 3M22 6l-1 3" stroke="#10b981" stroke-width="2" stroke-linecap="round"/>`,
    "idle death gamble": `<path d="M6 26V13a10 10 0 0120 0v13z" fill="none" stroke="#10b981" stroke-width="2.2"/><rect x="10" y="13" width="12" height="7" rx="1" fill="#064e3b" stroke="#fde047" stroke-width="1.4"/><path d="M12 16.5h8" stroke="#f472b6" stroke-width="2.2" stroke-linecap="round"/><circle cx="16" cy="7" r="2" fill="#fde047"/>`,
    // Magnus Carlsen
    "knight's gambit": `<path d="M9 26h14v-3H11l3-6-5-1 2-6 5-3 3 2v4l4 2-3 4 3 7z" fill="currentColor"/><path d="M5 10h6v8" fill="none" stroke="#a855f7" stroke-width="2" stroke-dasharray="2.5 2"/><circle cx="11" cy="18" r="1.8" fill="#a855f7"/>`,
    "baby magnus gambit": `<circle cx="16" cy="12" r="4" fill="#fde047" stroke="currentColor" stroke-width="1.6"/><path d="M11 26c0-4 2-8 5-8s5 4 5 8z" fill="currentColor"/><path d="M13 8l1.5-2.5L16 8l1.5-2.5L19 8" fill="none" stroke="#a855f7" stroke-width="1.6"/>`,
    "bishop's diagonal": `<path d="M16 5l4 6-3 7h4l1 8H10l1-8h4l-3-7z" fill="currentColor"/><line x1="5" y1="27" x2="27" y2="5" stroke="#c084fc" stroke-width="2.2" stroke-linecap="round"/><circle cx="16" cy="4" r="1.5" fill="#c084fc"/>`,
    "rook's castle": `<path d="M8 26h16v-3l-2-2V11h2V6h-3v2h-3V6h-4v2h-3V6H8v5h2v10l-2 2z" fill="currentColor"/><path d="M3 16h26M16 3v26" stroke="#a855f7" stroke-width="1.6" stroke-dasharray="3 2.5"/>`,
    "checkmate": `<g transform="rotate(28 19 18)"><path d="M14 26h10l-2-11h-6z" fill="currentColor"/><path d="M19 8v6M16 11h6" stroke="#facc15" stroke-width="2.2" stroke-linecap="round"/></g><rect x="5" y="18" width="8" height="8" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="5" y="18" width="4" height="4"/><rect x="9" y="22" width="4" height="4"/>`,
    // Tank
    "cannon": `<rect x="4" y="11" width="13" height="10" rx="2" fill="currentColor"/><rect x="17" y="13.5" width="11" height="5" rx="1" fill="#64748b" stroke="currentColor" stroke-width="1.5"/><polygon points="29,12 31,16 29,20 27,16" fill="#f97316"/>`,
    "treads": `<rect x="4" y="11" width="24" height="10" rx="5" fill="none" stroke="currentColor" stroke-width="2.6"/><circle cx="9" cy="16" r="2" fill="#94a3b8"/><circle cx="16" cy="16" r="2" fill="#94a3b8"/><circle cx="23" cy="16" r="2" fill="#94a3b8"/><path d="M27 13l3 3-3 3" fill="#f97316"/>`,
    "barrage": `<rect x="5" y="17" width="12" height="9" rx="1.5" fill="currentColor"/><path d="M10 15l7-8M15 16l8-6M17 20l10-3" stroke="#f97316" stroke-width="2.4" stroke-linecap="round"/><circle cx="18" cy="6" r="1.8" fill="#fde047"/><circle cx="25" cy="9" r="1.8" fill="#fde047"/>`,
    "siege mode": `<polygon points="6,19 10,11 22,11 26,19 29,24 3,24" fill="currentColor"/><rect x="12" y="6" width="8" height="5" rx="1" fill="#f97316"/><line x1="16" y1="3" x2="16" y2="29" stroke="#f97316" stroke-width="1.6" stroke-dasharray="2 2"/>`,
    // Jayden Angulo
    "stop distracting me!": `<circle cx="9" cy="14" r="3" fill="currentColor"/><path d="M5 24c0-3 2-6 4-6s4 3 4 6z" fill="currentColor"/><path d="M15 15h6l-2-3m2 3l-2 3" fill="none" stroke="#f43f5e" stroke-width="2"/><path d="M21 9l2 3 2-3 2 3 1 11h-8z" fill="#fb7185" stroke="currentColor" stroke-width="1.4"/>`,
    "you should watch the sindarov vs gukesh game!": `<rect x="6" y="7" width="20" height="14" rx="2" fill="#0f172a" stroke="currentColor" stroke-width="1.8"/><rect x="9" y="10" width="5" height="4" fill="#fde68a"/><rect x="14" y="14" width="5" height="4" fill="#fde68a"/><rect x="19" y="10" width="4" height="4" fill="#fb923c"/><path d="M3 22h26l2 4H1z" fill="currentColor"/>`,
    "stalemate": `<circle cx="16" cy="16" r="10.5" fill="none" stroke="#94a3b8" stroke-width="2.2"/><line x1="11" y1="13" x2="21" y2="13" stroke="#fb7185" stroke-width="2.6" stroke-linecap="round"/><line x1="11" y1="19" x2="21" y2="19" stroke="#fb7185" stroke-width="2.6" stroke-linecap="round"/>`,
    "free will is a illusion": `<line x1="6" y1="7" x2="26" y2="7" stroke="#d946ef" stroke-width="2.2" stroke-linecap="round"/><line x1="10" y1="7" x2="11" y2="18" stroke="#f0abfc" stroke-width="1.6"/><line x1="22" y1="7" x2="21" y2="18" stroke="#f0abfc" stroke-width="1.6"/><circle cx="16" cy="17" r="4" fill="#d946ef" stroke="currentColor" stroke-width="1.6"/><path d="M10 27c1-4 4-6 6-6s5 2 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
    "i hate chess": `<g transform="rotate(-22 16 18)"><rect x="5" y="16" width="22" height="5" rx="1" fill="currentColor"/><rect x="9" y="16" width="4.5" height="2.5" fill="#f43f5e"/><rect x="18" y="16" width="4.5" height="2.5" fill="#f43f5e"/></g><path d="M9 9l3-4M17 8l1-5M24 11l4-3" stroke="#f43f5e" stroke-width="2.2" stroke-linecap="round"/>`,
    // Goku
    "ki blast": `<circle cx="19" cy="16" r="6" fill="#facc15" stroke="#fef08a" stroke-width="1.6"/><circle cx="19" cy="16" r="2.6" fill="#fffbeb"/><path d="M5 12h7M3 16h8M5 20h7M19 6v3M19 23v3" stroke="#f59e0b" stroke-width="2" stroke-linecap="round"/>`,
    "kamehameha": `<path d="M4 11c3 0 5 2 6 5-1 3-3 5-6 5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="10" cy="16" r="4" fill="#38bdf8" stroke="#e0f2fe" stroke-width="1.4"/><line x1="12" y1="16" x2="30" y2="16" stroke="#38bdf8" stroke-width="6" stroke-linecap="round"/><line x1="12" y1="16" x2="30" y2="16" stroke="#f0f9ff" stroke-width="2.2" stroke-linecap="round"/>`,
    "instant transmission": `<path d="M16 4l2.5 8.5L27 15l-8.5 2.5L16 26l-2.5-8.5L5 15l8.5-2.5z" fill="none" stroke="#38bdf8" stroke-width="2" stroke-linejoin="round"/><circle cx="16" cy="15" r="2.6" fill="#fde047"/><path d="M7 7l3 3M25 23l-3-3M25 7l-3 3M7 23l3-3" stroke="#7dd3fc" stroke-width="1.8" stroke-linecap="round"/>`,
    "spirit bomb": `<circle cx="16" cy="13" r="8.5" fill="#0ea5e9" stroke="#e0f2fe" stroke-width="1.8"/><circle cx="16" cy="13" r="4.5" fill="#f0f9ff"/><path d="M6 26c3-3 6-4 10-4s7 1 10 4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="6" cy="9" r="1.4" fill="#bae6fd"/><circle cx="26" cy="9" r="1.4" fill="#bae6fd"/><circle cx="16" cy="3" r="1.4" fill="#bae6fd"/>`,
  };

  const FIELD_SHAPES = {
    "field emitter": `<circle cx="16" cy="16" r="10" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2.2"/><circle cx="16" cy="16" r="4"/>`,
    "standing wave": `<path d="M5 16c3-7 5-7 8 0s5 7 8 0 4-6 6 0" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2.2"/><path d="M5 16c3 7 5 7 8 0s5-7 8 0 4 6 6 0" fill="none" stroke="currentColor" stroke-width="1.6"/>`,
    "perfect diamagnetism": `<rect x="8" y="14" width="16" height="5" rx="1"/><path d="M7 10c4-4 14-4 18 0M7 23c4 4 14 4 18 0" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2"/>`,
    "negative mass": `<circle cx="16" cy="18" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 4l-4 5h8z" fill="var(--ui-accent,#0891b2)"/>`,
    "molecular assembler": `<polygon points="16,6 24,11 24,21 16,26 8,21 8,11" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="16" cy="16" r="3" fill="var(--ui-accent,#0891b2)"/>`,
    "plasma torch": `<rect x="7" y="14" width="8" height="4" rx="1"/><path d="M15 16l12-4-3 4 3 4z" fill="var(--ui-accent,#0891b2)"/>`,
    "time dilation": `<circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 10v6l4 3" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2.4" stroke-linecap="round"/>`,
    "metamaterial cloaking": `<polygon points="16,5 26,16 16,27 6,16" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2" stroke-dasharray="3 2.5"/><circle cx="16" cy="16" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/>`,
    "pilot wave": `<circle cx="16" cy="16" r="3" fill="var(--ui-accent,#0891b2)"/><circle cx="16" cy="16" r="7" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="16" cy="16" r="11" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="1.4" stroke-dasharray="4 3"/>`,
    "wormhole": `<ellipse cx="16" cy="16" rx="10" ry="5" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2.2"/><ellipse cx="16" cy="16" rx="5" ry="10" fill="none" stroke="currentColor" stroke-width="1.8"/>`,
    "grappling hook": `<line x1="6" y1="26" x2="22" y2="10" stroke="currentColor" stroke-width="2.2"/><path d="M16 9h7v7" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
    "portal": `<ellipse cx="11" cy="16" rx="4" ry="9" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2.2"/><ellipse cx="21" cy="16" rx="4" ry="9" fill="none" stroke="currentColor" stroke-width="2.2"/>`,
    "tachyonic field": `<path d="M6 16h12M14 10l7 6-7 6M22 10l5 6-5 6" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
    "singularity field": `<circle cx="16" cy="16" r="4.5"/><circle cx="16" cy="16" r="10" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2" stroke-dasharray="5 3"/>`,
    "phase-shift field": `<polygon points="12,7 22,16 12,25" fill="none" stroke="currentColor" stroke-width="2"/><polygon points="17,7 27,16 17,25" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2"/>`,
    "polarity field": `<circle cx="11" cy="16" r="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="21" cy="16" r="5" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2"/><path d="M9 16h4M21 14v4M19 16h4" stroke="currentColor" stroke-width="1.8"/>`,
    "entropy field": `<polygon points="16,5 25,11 22,24 10,24 7,11" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="4 2"/><circle cx="16" cy="16" r="3" fill="var(--ui-accent,#0891b2)"/>`,
    "resonance field": `<path d="M16 5a11 11 0 110 22 11 11 0 110-22z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M16 9c4 2 4 12 0 14-4-2-4-12 0-14z" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2"/>`,
    "stasis field": `<rect x="7" y="7" width="18" height="18" rx="3" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2.2"/><path d="M13 12v8M19 12v8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>`,
    "infinity": `<circle cx="16" cy="16" r="10.5" fill="none" stroke="#7dd3fc" stroke-width="2"/><circle cx="16" cy="16" r="6" fill="none" stroke="#e0f2fe" stroke-width="1.4" stroke-dasharray="4 3"/><circle cx="16" cy="16" r="2.2" fill="#38bdf8"/>`,
    "casual dodge": `<circle cx="10" cy="16" r="5.5" fill="none" stroke="#facc15" stroke-width="1.6" stroke-dasharray="2.5 2"/><circle cx="16" cy="16" r="5.5" fill="none" stroke="#ef4444" stroke-width="1.8" opacity="0.7"/><circle cx="22" cy="16" r="5.5" fill="#ef4444" stroke="currentColor" stroke-width="1.8"/>`,
    "shutter gate": `<rect x="6" y="7" width="20" height="18" rx="2" fill="none" stroke="#10b981" stroke-width="2.2"/><line x1="6" y1="12" x2="26" y2="12" stroke="currentColor" stroke-width="2"/><line x1="6" y1="17" x2="26" y2="17" stroke="currentColor" stroke-width="2"/><line x1="6" y1="22" x2="26" y2="22" stroke="#10b981" stroke-width="2"/>`,
    "positional play": `<rect x="6" y="6" width="20" height="20" rx="2" fill="none" stroke="#a855f7" stroke-width="2"/><rect x="6" y="6" width="10" height="10" fill="#a855f7" opacity="0.75"/><rect x="16" y="16" width="10" height="10" fill="#a855f7" opacity="0.75"/>`,
    "transform": `<polygon points="10,9 15,16 10,23 5,16" fill="none" stroke="currentColor" stroke-width="2"/><path d="M14 10h6l-2-2m2 2l-2 2" fill="none" stroke="#f97316" stroke-width="1.8"/><rect x="17" y="13" width="10" height="8" rx="2" fill="#64748b" stroke="currentColor" stroke-width="1.6"/><rect x="24" y="15" width="5" height="3" fill="#f97316"/>`,
    "laser eyes": `<circle cx="10" cy="14" r="3.5" fill="#ef4444" stroke="currentColor" stroke-width="1.6"/><circle cx="10" cy="14" r="1.4" fill="#fef2f2"/><line x1="12" y1="13" x2="30" y2="9" stroke="#ef4444" stroke-width="3" stroke-linecap="round"/><line x1="12" y1="15" x2="30" y2="17" stroke="#f97316" stroke-width="2.6" stroke-linecap="round"/><line x1="12" y1="13" x2="30" y2="9" stroke="#fef2f2" stroke-width="1"/>`,
    "ki ascension": `<path d="M16 4l4.5 7.5L25 8l-2 9.5L26 24H6l3-6.5L7 8l4.5 3.5z" fill="none" stroke="#facc15" stroke-width="2.1" stroke-linejoin="round"/><path d="M12 24l4-12 4 12z" fill="#fef08a"/><path d="M10 17l6-5 6 5" fill="none" stroke="#f59e0b" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  };

  const GUN_ALIASES = {
    "portal": "portal gun",
    "rail-arc": "rail arc",
    "cryo lance": "frost lance",
    "cryo-lance": "frost lance",
    "plasma-whip": "plasma whip",
    "chrono crossbow": "crossbow",
    "chrono-crossbow": "crossbow",
    "nanite swarm": "nanite",
    "vortex cannon": "vortex",
    "prism caster": "prism",
    "magma mortar": "magma",
    "needle carbine": "needler",
    "bio tether": "tether",
    "bio-tether": "tether",
    "quantum scatter": "scattergun",
    "chain flail": "flail",
  };

  const FIELD_ALIASES = {
    "phase shift field": "phase-shift field",
    "tachyon": "tachyonic field",
    "singularity": "singularity field",
  };

  function normalizeIconKey(name, aliases) {
    const raw = String(name || "").trim().toLowerCase();
    if (!raw) return "";
    if (aliases && aliases[raw]) return aliases[raw];
    const spaced = raw.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
    if (aliases && aliases[spaced]) return aliases[spaced];
    return raw;
  }

  function hashFallbackSvg(name, isField) {
    let h = 0;
    const s = String(name || "");
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    const sides = 4 + (Math.abs(h) % 4);
    const pts = [];
    for (let i = 0; i < sides; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / sides;
      pts.push(`${(16 + 10 * Math.cos(a)).toFixed(1)},${(16 + 10 * Math.sin(a)).toFixed(1)}`);
    }
    if (isField) return `<circle cx="16" cy="16" r="10" fill="none" stroke="var(--ui-accent,#0891b2)" stroke-width="2"/><polygon points="${pts.join(" ")}" fill="none" stroke="currentColor" stroke-width="1.8"/>`;
    return `<polygon points="${pts.join(" ")}" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="16" cy="16" r="3" fill="var(--ui-accent,#0891b2)"/>`;
  }

  function wrapSvg(inner, cls) {
    return `<svg class="${cls || "ngon-vec-icon"}" viewBox="0 0 32 32" fill="currentColor" stroke="none" aria-hidden="true">${inner}</svg>`;
  }

  const icons = {
    gunSvg(name, cls) {
      const key = normalizeIconKey(name, GUN_ALIASES);
      const spaced = key.replace(/[_-]+/g, " ").trim();
      return wrapSvg(GUN_SHAPES[key] || GUN_SHAPES[spaced] || hashFallbackSvg(key, false), cls);
    },
    fieldSvg(name, cls) {
      const key = normalizeIconKey(name, FIELD_ALIASES);
      const spaced = key.replace(/[_-]+/g, " ").trim();
      return wrapSvg(FIELD_SHAPES[key] || FIELD_SHAPES[spaced] || hashFallbackSvg(key, true), cls);
    },
  };
  root.ngonIcons = icons;

  /* ==========================================================================
     Universal 6-Weapon Replace Modal (always active, mod-independent)
     ========================================================================== */
  let swapStyleInjected = false;
  let swapRoot = null;
  let swapCleanup = null;

  function ensureSwapCss() {
    if (swapStyleInjected || typeof document === "undefined") return;
    swapStyleInjected = true;
    const st = document.createElement("style");
    st.id = "ngon-swap-modal-style";
    st.textContent = `
#ngon-swap-overlay{position:fixed;inset:0;z-index:2147482500;display:none;align-items:center;justify-content:center;padding:20px;background:rgba(15,23,42,.38);backdrop-filter:blur(8px);font-family:"Helvetica","Arial",sans-serif;color:#0f172a}
#ngon-swap-overlay.open{display:flex}
#ngon-swap-overlay *{box-sizing:border-box}
.ngon-swap-card{width:min(680px,96vw);background:rgba(250,252,253,.94);backdrop-filter:blur(10px);border:1px solid rgba(15,23,42,.18);border-radius:10px;padding:18px 20px;box-shadow:0 20px 50px rgba(15,23,42,.22)}
.ngon-swap-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding-bottom:12px;border-bottom:1px solid rgba(15,23,42,.12)}
.ngon-swap-title{margin:0;font-size:18px;font-weight:700;letter-spacing:-.01em;color:#0f172a}
.ngon-swap-sub{margin:3px 0 0;font-size:13px;color:#475569}
.ngon-swap-incoming{margin:14px 0;padding:10px 14px;background:rgba(8,145,178,.08);border:1px solid rgba(8,145,178,.35);border-radius:8px;display:flex;align-items:center;gap:12px}
.ngon-swap-incoming .ngon-vec-icon{width:34px;height:34px;flex:none;color:#0f172a}
.ngon-swap-inc-meta{min-width:0;flex:1}
.ngon-swap-inc-kicker{font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#0891b2}
.ngon-swap-inc-name{font-size:16px;font-weight:700;color:#0f172a;text-transform:capitalize}
.ngon-swap-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:10px}
.ngon-swap-slot{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:6px;padding:11px 12px;background:rgba(255,255,255,.86);border:1px solid rgba(15,23,42,.16);border-radius:8px;cursor:pointer;text-align:left;color:#0f172a;transition:border-color .14s,background-color .14s,transform .12s}
.ngon-swap-slot:hover{border-color:#0891b2;background:#fff;transform:translateY(-1px)}
.ngon-swap-slot.is-active{border-color:#0891b2;box-shadow:inset 0 0 0 1px rgba(8,145,178,.35)}
.ngon-swap-slot-top{width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px}
.ngon-swap-slot-key{font-size:11px;font-weight:700;color:#0891b2;font-variant-numeric:tabular-nums}
.ngon-swap-slot-ammo{font-size:12px;color:#475569;font-variant-numeric:tabular-nums}
.ngon-swap-slot-mid{display:flex;align-items:center;gap:9px;width:100%}
.ngon-swap-slot-mid .ngon-vec-icon{width:28px;height:28px;flex:none;color:#0f172a}
.ngon-swap-slot-name{font-size:13.5px;font-weight:700;text-transform:capitalize;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ngon-swap-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:16px;padding-top:12px;border-top:1px solid rgba(15,23,42,.1)}
.ngon-swap-hint{font-size:12px;color:#64748b}
.ngon-swap-cancel{padding:8px 14px;border:1px solid rgba(15,23,42,.22);border-radius:7px;background:#fff;color:#0f172a;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap}
.ngon-swap-cancel:hover{background:#e2e9ec}
@media (max-width:600px){.ngon-swap-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;
    document.head.appendChild(st);
  }

  function escHtml(s) {
    return String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }

  function fmtAmmo(gun) {
    if (!gun) return "0";
    return gun.ammo === Infinity ? "∞" : String(Math.max(0, Math.floor(gun.ammo || 0)));
  }

  function closeSwapModal() {
    if (swapCleanup) {
      const fn = swapCleanup;
      swapCleanup = null;
      fn();
    }
    if (swapRoot) swapRoot.classList.remove("open");
  }

  function openWeaponSwap(opts = {}) {
    if (typeof document === "undefined" || typeof b === "undefined") return;
    ensureSwapCss();
    closeSwapModal();

    const incIdx = opts.incomingGunIndex;
    const incGun = b.guns && b.guns[incIdx];
    if (!incGun) return;
    const optional = opts.optional !== false;

    if (!swapRoot) {
      swapRoot = document.createElement("div");
      swapRoot.id = "ngon-swap-overlay";
      swapRoot.setAttribute("role", "dialog");
      swapRoot.setAttribute("aria-modal", "true");
      document.body.appendChild(swapRoot);
    }

    const inv = Array.isArray(b.inventory) ? b.inventory.slice(0, b.MAX_WEAPONS || 6) : [];
    const slotButtons = inv.map((gunIdx, slotIdx) => {
      const g = b.guns[gunIdx];
      const name = g ? g.name : `slot ${slotIdx + 1}`;
      const isCur = b.activeGun === gunIdx;
      return `<button type="button" class="ngon-swap-slot${isCur ? " is-active" : ""}" data-swap-slot="${slotIdx}">
        <div class="ngon-swap-slot-top">
          <span class="ngon-swap-slot-key">[${slotIdx + 1}]${isCur ? " · Active" : ""}</span>
          <span class="ngon-swap-slot-ammo">${escHtml(fmtAmmo(g))}</span>
        </div>
        <div class="ngon-swap-slot-mid">
          ${icons.gunSvg(name)}
          <span class="ngon-swap-slot-name">${escHtml(name)}</span>
        </div>
      </button>`;
    }).join("");

    swapRoot.innerHTML = `<div class="ngon-swap-card">
      <div class="ngon-swap-head">
        <div>
          <h3 class="ngon-swap-title">Inventory Full (6 / 6 Weapons)</h3>
          <p class="ngon-swap-sub">Choose a slot to replace with the incoming weapon, or press 1–6.</p>
        </div>
      </div>
      <div class="ngon-swap-incoming">
        ${icons.gunSvg(incGun.name)}
        <div class="ngon-swap-inc-meta">
          <div class="ngon-swap-inc-kicker">Incoming Weapon</div>
          <div class="ngon-swap-inc-name">${escHtml(incGun.name)}</div>
        </div>
      </div>
      <div class="ngon-swap-grid">${slotButtons}</div>
      <div class="ngon-swap-foot">
        <span class="ngon-swap-hint">Press 1–6 to swap${optional ? " · Esc to keep current" : ""}</span>
        ${optional ? `<button type="button" class="ngon-swap-cancel" data-swap-cancel="1">Keep Current</button>` : ""}
      </div>
    </div>`;

    swapRoot.classList.add("open");
    try { document.exitPointerLock && document.exitPointerLock(); } catch (e) {}
    try { document.body.style.cursor = "auto"; } catch (e) {}

    const pickSlot = (slotIdx) => {
      closeSwapModal();
      if (typeof opts.onConfirm === "function") opts.onConfirm(slotIdx);
    };
    const cancel = () => {
      if (!optional) return;
      closeSwapModal();
      if (typeof opts.onCancel === "function") opts.onCancel();
    };

    const onClick = (e) => {
      e.stopPropagation();
      const btn = e.target.closest("[data-swap-slot]");
      if (btn) {
        pickSlot(parseInt(btn.dataset.swapSlot, 10));
        return;
      }
      if (e.target.closest("[data-swap-cancel]") || (optional && e.target === swapRoot)) {
        cancel();
      }
    };
    const onKeyDown = (e) => {
      if (!swapRoot || !swapRoot.classList.contains("open")) return;
      e.stopImmediatePropagation();
      if (e.code >= "Digit1" && e.code <= "Digit6") {
        const idx = parseInt(e.code.replace("Digit", ""), 10) - 1;
        if (idx >= 0 && idx < inv.length) {
          e.preventDefault();
          pickSlot(idx);
        }
        return;
      }
      if (optional && e.key === "Escape") {
        e.preventDefault();
        cancel();
      }
    };
    const stopAll = (e) => e.stopPropagation();

    swapRoot.addEventListener("click", onClick);
    swapRoot.addEventListener("mousedown", stopAll);
    swapRoot.addEventListener("wheel", stopAll, { passive: true });
    window.addEventListener("keydown", onKeyDown, true);

    swapCleanup = () => {
      if (swapRoot) {
        swapRoot.removeEventListener("click", onClick);
        swapRoot.removeEventListener("mousedown", stopAll);
        swapRoot.removeEventListener("wheel", stopAll);
      }
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }

  root.ngonSwapModal = {
    open: openWeaponSwap,
    close: closeSwapModal,
    isOpen: () => !!(swapRoot && swapRoot.classList.contains("open")),
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
