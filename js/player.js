"use strict";
//global player variables for use in matter.js physics
let player, jumpSensor, playerBody, playerHead, headSensor;
let lastTouchedBlock = null;

// Central tunable configuration for the Gojo player class and all cursed techniques
const GOJO_CONFIG = {
    sixEyes: {
        energyCostMult: 0.6,
        eyeGlowColor: "rgba(56, 189, 248, 0.92)",
    },
    infinity: {
        radius: 108,
        maxHits: 10,
        cooldownFrames: 1800, // 30s at 60fps
        energyPerFrame: 0.0022,
        activationAnimFrames: 10,
        blockDebounceFrames: 14,
        stallDamping: 0.12,
        rippleDuration: 22,
    },
    red: {
        baseDamage: 14.5,
        maxChargeScale: 1.8, // 1x -> 1.8x
        fullChargeFrames: 150, // 2.5s at 60fps
        energyPerFrame: 0.002,
        knockback: 34,
        explosionRadius: 175,
        projectileSpeed: 30,
        cooldownFrames: 22,
        recoilFrames: 10,
    },
    blue: {
        maxChannelFrames: 150, // 2.5s max pull hold
        pullRadius: 360,
        pullStrength: 0.30,
        pullDamage: 0, // pull itself deals zero damage
        travelSpeed: 28, // travels smoothly from hand toward cursor
        energyPerFrame: 0.0028,
        explosionRadius: 265,
        explosionDamage: 17.5,
        explosionKnockback: 28,
        thrustFrames: 12,
        cooldownFrames: 32,
    },
    purple: {
        chargeFrames: 75, // ~1.25s fast convergence charge
        cooldownFrames: 1440, // 24s cooldown
        energyCost: 0.34,
        orbRadius: 82,
        orbSpeed: 21,
        orbLife: 135,
        tickDamage: 24.0,
        mergeFlashFrames: 14,
        lowerFrames: 14,
        shakeIntensity: 11,
        nukeWindupFrames: 36,
        nukeCooldownFrames: 390, // 6.5s independent alt CD
        nukeEnergyCost: 0.22,
        nukeDamage: 15.5, // wide AoE crowd clear, less single-target damage than normal Purple
        nukeRadius: 390,
    },
    domain: {
        cooldownFrames: 7200, // 120s cooldown
        startupFrames: 24, // fast hand sign startup
        durationFrames: 540, // 9s freeze
        fadeOutFrames: 45,
        energyCost: 0.45,
        dotDamagePerTick: 0.45,
        dotIntervalFrames: 30,
        ringMaxRadius: 1600,
    },
    shiftedBalance: {
        spawnMult: 1.4, // +40% mob spawns
        enemyDamageMult: 1.35, // +35% enemy damage to all players
    },
};

const SAITAMA_CONFIG = {
    tooStrong: {
        spawnMult: 1.25,
        enemyDamageMult: 1.25,
    },
    heroHobby: {
        energyRegenMult: 1.45,
        knockbackTakenMult: 0.4, // 60% knockback resistance
        maxHealthMult: 0.75,
    },
    casualDodge: {
        maxHits: 3,
        cooldownFrames: 1200, // ~20s at 60fps
        invulnFrames: 28,
        manualCooldownFrames: 30,
        energyCost: 0.05,
    },
    normalPunch: {
        damage: 22,
        knockback: 38,
        range: 175,
        windupFrames: 10,
        punchFrames: 9,
        cooldownFrames: 26,
        energyCost: 0.06,
    },
    consecutivePunches: {
        damagePerFist: 4.4,
        coneRadius: 215,
        coneHalfAngle: 0.62,
        energyPerFrame: 0.0068,
        intervalFrames: 3,
    },
    seriousPunch: {
        windupFrames: 42,
        cooldownFrames: 2400, // ~40s at 60fps
        energyCost: 0.32,
        beamLength: 1650,
        beamHalfWidth: 110,
        damage: 74,
        bossMaxHpPct: 0.36,
        knockback: 46,
    },
    seriousSneeze: {
        windupFrames: 26,
        cooldownFrames: 4500, // 75s cooldown
        energyCost: 0.28,
        gustRadius: 500,
        blockBreakRadius: 460,
        damage: 0,
        bossMaxHpPct: 0,
        knockback: 82,
    },
};

const HAKARI_CONFIG = {
    difficulty: {
        spawnMult: 1.1,
        enemyDamageMult: 1.1,
    },
    luck: {
        hitCharge: 0.035,
        killCharge: 0.14,
        maxLuck: 1.0,
    },
    shutterGate: {
        maxHits: 5,
        reachBonusHits: 2,
        cooldownFrames: 960, // 16s at 60fps
        radius: 98,
        energyPerFrame: 0.0011,
        bounceKnockback: 22,
    },
    pachinkoBall: {
        damage: 5.5,
        bounceBonusPct: 0.35,
        maxBounces: 8,
        speed: 24,
        cooldownFrames: 15,
        energyCost: 0.035,
    },
    slotSpin: {
        spinFrames: 36,
        cooldownFrames: 240,
        energyCost: 0.11,
        damageBurst: 16,
        bigBurst: 32,
        rainbowOdds: 0.045,
    },
    riichiReach: {
        durationFrames: 600, // 10s reach state
        cooldownFrames: 1200,
        energyCost: 0.18,
        attackBoostMult: 1.35,
        oddsMult: 2.25,
    },
    idleDeathGamble: {
        cooldownFrames: 7200, // 2m cooldown
        baseJackpotOdds: 1 / 239, // ~1/239 tunable
        consecutiveGuarantee: 4, // 4 consecutive effects guarantee jackpot
        maxSpins: 5,
        spinFrames: 36,
        jackpotDurationFrames: 15060, // 4m11s (251s * 60fps, tunable)
        jackpotHealPerFrame: 0.001, // rapid automatic heal (~6% maxHP/s)
        failEnergyPenalty: 0.32,
        energyCost: 0.26,
    },
};

const MAGNUS_CONFIG = {
    chessPiecePx: 52,
    difficulty: {
        spawnMult: 1.1,
        enemyDamageMult: 1.1,
    },
    calculation: {
        retargetFrames: 180,
        markedDamageMult: 1.45,
    },
    positionalPlay: {
        radius: 225,
        tileSize: 58,
        darkSlowMult: 0.52,
        lightRegenMult: 1.65,
    },
    knightsGambit: {
        damage: 9.5,
        cornerBonusMult: 1.75,
        hopFrames: 28,
        cooldownFrames: 20,
        energyCost: 0.045,
    },
    babyMagnus: {
        energySacrifice: 0.08,
        healthSacrifice: 0.05,
        ascentFrames: 42,
        slamDamage: 74,
        slamRadius: 340,
        bossMaxHpPct: 0.36,
        knockback: 44,
        missEnergyPenalty: 0.08,
        missStumbleFrames: 30,
        cooldownFrames: 7200, // 2m cooldown ultimate
        altCooldownFrames: 45,
        energyCost: 0.32,
    },
    bishopsDiagonal: {
        damage: 11.5,
        beamLen: 1500,
        cooldownFrames: 26,
        energyCost: 0.075,
    },
    rooksCastle: {
        wallLife: 240,
        burstDamage: 18,
        burstLen: 700,
        cooldownFrames: 280,
        energyCost: 0.16,
    },
    checkmate: {
        windupFrames: 30,
        cooldownFrames: 2280, // ~38s 4th move cooldown
        energyCost: 0.25,
        targetDamage: 56,
        bossMaxHpPct: 0.28,
        freezeFrames: 110,
    },
};

const TANK_CONFIG = {
    difficulty: {
        spawnMult: 1.1,
        enemyDamageMult: 1.1,
    },
    heavyPlating: {
        damageTakenMult: 0.75, // 25% damage reduction
        speedMult: 0.85, // -15% movement speed
    },
    transform: {
        morphFrames: 60, // ~1s smooth morph 0 -> 1
        cannonMinT: 0.65,
        extraDrMult: 0.78, // additional armor while transformed
        speedMult: 0.82,
        energyPerFrame: 0.0018,
    },
    cannon: {
        damage: 16.5,
        explosionRadius: 155,
        speed: 24,
        cooldownFrames: 32,
        recoil: 7.5,
        energyCost: 0.06,
    },
    treads: {
        dashFrames: 22,
        dashSpeed: 18,
        contactDamage: 14,
        knockback: 28,
        cooldownFrames: 150,
        energyCost: 0.11,
    },
    barrage: {
        durationFrames: 54,
        intervalFrames: 7,
        shellDamage: 8.5,
        explosionRadius: 105,
        cooldownFrames: 360,
        energyCost: 0.2,
    },
    siegeMode: {
        durationFrames: 360, // 6s grotesque artillery overdrive
        cooldownFrames: 7200, // 2m cooldown
        overdriveT: 1.38,
        damageMult: 1.85,
        fireRateMult: 2.0,
        bombIntervalFrames: 18,
        bombDamage: 16,
        bossMaxHpPct: 0.34,
        energyCost: 0.32,
    },
};

const JAYDEN_CONFIG = {
    imNotPlayingChess: {
        spawnMult: 1.75, // +75% spawns
        enemyDamageMult: 1.75, // +75% enemy damage
    },
    easilyDistracted: {
        checkIntervalFrames: 220,
        triggerChance: 0.38,
        durationFrames: 54,
    },
    laserEyes: {
        energyPerFrame: 0.0034,
        beamRange: 1050,
        tickDamage: 0.72,
        sweepRate: 0.16,
        memeFlashFrames: 30, // 0.5 seconds at 60fps
        toggleGateFrames: 18,
    },
    stopDistractingMe: {
        damage: 11.5,
        explosionRadius: 120,
        queenPromoDist: 280,
        queenChance: 0.45,
        queenDamageMult: 1.85,
        queenRadiusMult: 1.65,
        waddleFrames: 135,
        cooldownFrames: 22,
        energyCost: 0.055,
    },
    sindarovGukeshLaptop: {
        radius: 220,
        durationFrames: 360,
        cooldownFrames: 210,
        energyCost: 0.12,
        waveDamage: 14,
        waveRadius: 240,
    },
    stalemate: {
        durationFrames: 180,
        drawOverlayFrames: 42,
        cooldownFrames: 600,
        energyCost: 0.2,
    },
    freeWillIsAnIllusion: {
        range: 760,
        allyDurationFrames: 660, // 11 seconds
        cooldownFrames: 300,
        energyCost: 0.2,
        surgeCooldownFrames: 90,
    },
    iHateChess: {
        windupFrames: 42,
        hordeDurationFrames: 600, // 10 seconds
        spawnIntervalFrames: 18,
        cooldownFrames: 7200, // 2m cooldown
        energyCost: 0.32,
        pieceDamage: 10.5,
    },
};

const GOKU_CONFIG = {
    martialArtist: {
        spawnMult: 1.2, // +20% difficulty spawns
        enemyDamageMult: 1.2, // +20% difficulty enemy damage
        maxEnergyMult: 1.5, // 1.5x max & starting energy (150 vs 100)
        energyRegenMult: 1.45, // +45% faster ki regeneration
        maxEnergyTechFreqMult: 3, // max-energy techs appear more often for Goku
    },
    kiAscension: {
        decayPerFrameWhenEmpty: 0.0075,
        stepDownCooldownFrames: 18,
        uiDodgeCdFrames: 16,
        uiDodgeInvulnFrames: 24,
        tiers: [
            { id: "base", name: "Base", short: "BASE", minMeter: 0, reqMaxEnergy: 0, stageEnergyCost: 0, stageFrames: 0, dmgMult: 1.0, speedMult: 1.0, fireRateMult: 1.0, energyCostMult: 1.0, upkeepPerFrame: 0, dodgeChance: 0, hairColor: "#0f172a", auraColor: "rgba(248, 250, 252, 0.32)", accent: "#f8fafc", eyeColor: "#0f172a" },
            { id: "ssj1", name: "Super Saiyan 1", short: "SSJ1", minMeter: 0.2, reqMaxEnergy: 1.0, stageEnergyCost: 1.05, stageFrames: 75, dmgMult: 1.15, speedMult: 1.08, fireRateMult: 1.06, energyCostMult: 1.0, upkeepPerFrame: 0.00042, dodgeChance: 0, hairColor: "#facc15", auraColor: "rgba(250, 204, 21, 0.65)", accent: "#facc15", eyeColor: "#22d3ee" },
            { id: "ssj2", name: "Super Saiyan 2", short: "SSJ2", minMeter: 0.4, reqMaxEnergy: 1.85, stageEnergyCost: 1.4, stageFrames: 110, dmgMult: 1.28, speedMult: 1.14, fireRateMult: 1.12, energyCostMult: 1.0, upkeepPerFrame: 0.0009, dodgeChance: 0, hairColor: "#fde047", auraColor: "rgba(253, 224, 71, 0.80)", accent: "#38bdf8", eyeColor: "#22d3ee" },
            { id: "ssj3", name: "Super Saiyan 3", short: "SSJ3", minMeter: 0.6, reqMaxEnergy: 2.6, stageEnergyCost: 1.85, stageFrames: 145, dmgMult: 1.42, speedMult: 1.18, fireRateMult: 1.2, energyCostMult: 1.04, upkeepPerFrame: 0.0016, dodgeChance: 0, hairColor: "#fbbf24", auraColor: "rgba(251, 191, 36, 0.86)", accent: "#f59e0b", eyeColor: "#14b8a6" },
            { id: "ssjb", name: "Super Saiyan Blue", short: "SSJ BLUE", minMeter: 0.8, reqMaxEnergy: 3.5, stageEnergyCost: 2.4, stageFrames: 185, dmgMult: 1.56, speedMult: 1.22, fireRateMult: 1.22, energyCostMult: 0.86, upkeepPerFrame: 0.00205, dodgeChance: 0, hairColor: "#38bdf8", auraColor: "rgba(56, 189, 248, 0.85)", accent: "#0ea5e9", eyeColor: "#38bdf8" },
            { id: "ui", name: "Ultra Instinct", short: "MUI", minMeter: 1.0, reqMaxEnergy: 4.5, stageEnergyCost: 3.2, stageFrames: 250, dmgMult: 1.76, speedMult: 1.3, fireRateMult: 1.3, energyCostMult: 0.82, upkeepPerFrame: 0.0029, dodgeChance: 0.45, hairColor: "#e2e8f0", auraColor: "rgba(226, 232, 240, 0.92)", accent: "#c4b5fd", eyeColor: "#f8fafc" },
        ],
    },
    kiBlast: {
        damage: 5.4,
        speed: 27,
        cooldownFrames: 11,
        energyCost: 0.025,
        volleyCount: 5,
        volleyCooldownFrames: 62,
        volleyEnergyCost: 0.14,
    },
    kamehameha: {
        maxChargeFrames: 84,
        energyPerFrame: 0.0032,
        releaseEnergyCost: 0.14,
        cooldownFrames: 96,
        beamRange: 1480,
        baseWidth: 26,
        maxWidth: 68,
        baseDamage: 16,
        maxDamage: 56,
        warpCooldownFrames: 140,
        warpEnergyCost: 0.26,
        warpBeamDamage: 36,
    },
    instantTransmission: {
        cooldownFrames: 64,
        energyCost: 0.15,
        maxRange: 740,
        arrivalShockRadius: 160,
        arrivalDamage: 12.5,
        empoweredWindowFrames: 135,
        empoweredDmgMult: 1.35,
        decoyCooldownFrames: 115,
        decoyEnergyCost: 0.18,
        decoyRadius: 215,
        decoyDamage: 22,
        decoyFuseFrames: 54,
    },
    spiritBomb: {
        maxChargeFrames: 140,
        energyPerFrame: 0.0042,
        minEnergyCost: 0.22,
        cooldownFrames: 240,
        baseRadius: 195,
        maxRadius: 430,
        baseDamage: 48,
        maxDamage: 148,
        bossMaxHpPct: 0.34,
        hurlCooldownFrames: 165,
        hurlEnergyCost: 0.26,
        hurlDamage: 44,
        hurlRadius: 235,
    },
};

// player Object Prototype *********************************************
const m = {
    spawn() {
        //load player in matter.js physic engine
        // let vector = Vertices.fromPath("0 40  50 40   50 115   0 115   30 130   20 130"); //player as a series of vertices
        let vertices = Vertices.fromPath("0,40, 50,40, 50,115, 30,130, 20,130, 0,115, 0,40"); //player as a series of vertices
        playerBody = Bodies.fromVertices(0, 0, vertices);
        jumpSensor = Bodies.rectangle(0, 46, 36, 6, {       //(0, 46, 50, 6, { //for wall jumping
            //this sensor check if the player is on the ground to enable jumping
            sleepThreshold: 99999999999,
            isSensor: true
        });
        vertices = Vertices.fromPath("16 -82  2 -66  2 -37  43 -37  43 -66  30 -82");
        playerHead = Bodies.fromVertices(0, -55, vertices); //this part of the player lowers on crouch
        headSensor = Bodies.rectangle(0, -57, 48, 45, {
            //senses if the player's head is empty and can return after crouching
            sleepThreshold: 99999999999,
            isSensor: true
        });
        player = Body.create({
            parts: [playerBody, playerHead, jumpSensor, headSensor],
            inertia: Infinity, //prevents player rotation
            friction: 0.002,
            frictionAir: 0.001,
            //frictionStatic: 0.5,
            restitution: 0,
            sleepThreshold: Infinity,
            collisionFilter: {
                group: 0,
                category: cat.player,
                mask: cat.body | cat.map | cat.mob | cat.mobBullet | cat.mobShield
            },
            scale: 1, //can be shrunk, used in drawing and placing bullets/laser/field
        });
        Matter.Body.setMass(player, m.mass);
        Composite.add(engine.world, [player]);
        m.skin.floorDrop = 0 //the new body has normal floor vertices, so scale invariance's remove() doesn't lower them
    },
    cycle: 600, //starts at 600 cycles instead of 0 to prevent bugs with m.history
    lastKillCycle: 0,
    lastHarmCycle: 0,
    lastFireFieldCycle: 0, //last cycle the fire or field key was held or a gun fired, used by decorrelation and anticorrelation
    width: 50,
    radius: 30,
    eyeFillColor: "#000",
    fillColor: null, //set by setFillColors
    fillColorDark: null, //set by setFillColors
    bodyGradient: null, //set by setFillColors
    color: {
        hue: 0,
        sat: 0,
        light: 100,
    },
    setFillColors() {
        m.fillColor = `hsl(${m.color.hue},${m.color.sat}%,${m.color.light}%)`
        m.fillColorDark = `hsl(${m.color.hue},${m.color.sat}%,${m.color.light - 25}%)`
        let grd = ctx.createLinearGradient(-30, 0, 30, 0);
        grd.addColorStop(0, m.fillColorDark);
        grd.addColorStop(1, m.fillColor);
        m.bodyGradient = grd
    },
    // setFillColorsAlpha(alpha = 0.5) {
    //     m.fillColor = `hsla(${m.color.hue},${m.color.sat}%,${m.color.light}%,${alpha})`
    //     m.fillColorDark = `hsla(${m.color.hue},${m.color.sat}%,${m.color.light - 25}%,${alpha})`
    //     let grd = ctx.createLinearGradient(-30, 0, 30, 0);
    //     grd.addColorStop(0, m.fillColorDark);
    //     grd.addColorStop(1, m.fillColor);
    //     m.bodyGradient = grd
    // },
    height: 42,
    yOffWhen: {
        crouch: 22,
        stand: 49,
        jump: 70
    },
    defaultMass: 5,
    mass: 5,
    FxNotHolding: 0.015,
    Fx: 0.016, //run Force on ground //
    jumpForce: 0.42,
    setMovement() {
        // console.log(player.mass)
        // m.FxAir = 0.4 / mass / mass 

        // m.Fx = tech.baseFx * m.fieldFx * m.squirrelFx * (tech.fastTime ? 1.5 : 1) / player.mass //base player mass is 5
        // m.jumpForce = tech.baseJumpForce * m.fieldJump * m.squirrelJump * (tech.fastTime ? 1.13 : 1) / player.mass / player.mass //base player mass is 5

        const spdMult = (typeof window !== "undefined" && window.ngonTechClasses && typeof window.ngonTechClasses.getSpeedMult === "function") ? window.ngonTechClasses.getSpeedMult() : 1;
        m.Fx = tech.baseFx * m.fieldFx * m.squirrelFx * tech.fastTime * spdMult / player.mass //base player mass is 5
        m.FxAir = 0.016 * spdMult;
        m.jumpForce = tech.baseJumpForce * m.fieldJump * m.squirrelJump * tech.fastTimeJump / player.mass / player.mass //base player mass is 5
    },
    FxAir: 0.016, // 0.4/5/5  run Force in Air
    yOff: 70,
    yOffGoal: 70,
    onGround: false, //checks if on ground or in air
    lastOnGroundCycle: 0, //use to calculate coyote time
    // groundCount: 0, // used to prevent wall jumps
    coyoteCycles: 8,
    jumpBufferCycles: 7, //a jump pressed this many cycles before landing still jumps
    hardLanding: 130,
    squirrelFx: 1,
    squirrelJump: 1,
    velocitySmooth: { x: 0, y: 0 },//use for drawing skin's velocity gel tail
    standingOn: undefined,
    numTouching: 0,
    crouch: false,
    // isHeadClear: true,
    spawnPos: {
        x: 0,
        y: 0
    },
    spawnVel: {
        x: 0,
        y: 0
    },
    pos: {
        x: 0,
        y: 0
    },
    yPosDifference: 24.2859, //player.position.y - m.pos.y  //24.285923217549026
    // yPosDifferenceCrouched: -2.7140767824453604,
    Sy: 0, //adds a smoothing effect to vertical only
    Vx: 0,
    Vy: 0,
    friction: {
        ground: 0.01,
        air: 0.0025
    },
    airSpeedLimit: 25, // 25/mass = 5
    airTurnFx: 1.5, //air force scale when pushing against your horizontal velocity
    shortJumpDamp: 0.85, //y-velocity scale each cycle after letting go of jump early, lower makes short hops shorter
    apexGravity: 0.6, //gravity scale near the top of a jump while holding jump
    apexSpeed: 3, //vertical speed below which the top of a jump counts as the apex
    ceilingSlide: 14, //how far the player can slide sideways around a ceiling corner while jumping
    ledgeStep: 30, //how far above the player's foot a ledge can be and still be climbed onto
    ledgeClimbSpeed: 3, //how fast the player climbs up a ledge they barely missed
    angle: 0,
    walk_cycle: 0,
    stepSize: 0,
    flipLegs: -1,
    hip: {
        x: 12,
        y: 24
    },
    knee: {
        x: 0,
        y: 0,
        x2: 0,
        y2: 0
    },
    foot: {
        x: 0,
        y: 0
    },
    legLength1: 55,
    legLength2: 45,
    transX: 0,
    transY: 0,
    history: new Array(600), //[], //tracks the last second of player position
    rewindCount: 0, //used with time dilation rewind mode
    resetHistory() {
        const set = {
            position: {
                x: player.position.x,
                y: player.position.y,
            },
            velocity: {
                x: player.velocity.x,
                y: player.velocity.y
            },
            yOff: m.yOff,
            angle: m.angle,
            health: m.health,
            energy: m.energy,
            activeGun: b.activeGun
        }
        for (let i = 0; i < 600; i++) { //reset history
            m.history[i] = set
        }
    },
    move() {
        m.pos.x = player.position.x;
        m.pos.y = playerBody.position.y - m.yOff;
        if (player.scale !== 1) m.pos.y += m.yOff * (1 - player.scale)// adjusts m.pos due to the new scale for drawing and for other various m.pos.y uses 

        m.Vx = player.velocity.x - m.carryX;
        m.carryX = 0
        m.Vy = player.velocity.y;

        //tracks the last 10s of player information
        m.history.splice(simulation.cycle % 600, 1, {
            position: {
                x: player.position.x,
                y: player.position.y,
            },
            velocity: {
                x: player.velocity.x,
                y: player.velocity.y
            },
            yOff: m.yOff,
            angle: m.angle,
            health: m.health,
            energy: m.energy,
            activeGun: b.activeGun
        });
        // const back = 59  // 59 looks at 1 second ago //29 looks at 1/2 a second ago
        // historyIndex = (m.cycle - back) % 600
    },
    transSmoothX: 0,
    transSmoothY: 0,
    lastGroundedPositionY: 0,
    // mouseZoom: 0,
    lookSmoothing: 0.07, //1 is instant jerky,  0.001 is slow smooth zoom, 0.07 is standard
    look() { }, //set to lookDefault()
    lookDefault() {
        //always on mouse look
        m.angle = Math.atan2(simulation.mouseInGame.y - m.pos.y, simulation.mouseInGame.x - m.pos.x);
        if (
            typeof localSettings !== "undefined" &&
            localSettings.aimAssist &&
            m.alive &&
            typeof mob !== "undefined" &&
            typeof map !== "undefined" &&
            typeof Matter !== "undefined" &&
            (!localSettings.aimAssistFiringOnly || (typeof input !== "undefined" && input.fire))
        ) {
            const maxRange = Number.isFinite(localSettings.aimAssistRange) ? localSettings.aimAssistRange : 900;
            const strength = Math.max(0.05, Math.min(1, Number.isFinite(localSettings.aimAssistStrength) ? localSettings.aimAssistStrength : 0.6));
            let best = null;
            let bestDist = maxRange;
            for (let i = 0; i < mob.length; i++) {
                const mb = mob[i];
                if (!mb || !mb.alive || mb.isBadTarget || mb.isMobBullet || !mb.position) continue;
                const d = Math.hypot(mb.position.x - m.pos.x, mb.position.y - m.pos.y);
                if (d < bestDist && Matter.Query.ray(map, m.pos, mb.position).length === 0) {
                    bestDist = d;
                    best = mb;
                }
            }
            if (best) {
                const want = Math.atan2(best.position.y - m.pos.y, best.position.x - m.pos.x);
                let delta = want - m.angle;
                delta = Math.atan2(Math.sin(delta), Math.cos(delta));
                m.angle += delta * strength;
            }
        }
        // Easily Distracted passive aim override (Jayden Angulo)
        if (m.classSystem && typeof m.classSystem.applyDistractionAimOverride === "function") {
            m.classSystem.applyDistractionAimOverride();
        }
        // Easily Distracted passive aim override (Jayden Angulo)
        if (m.classSystem && typeof m.classSystem.applyDistractionAimOverride === "function") {
            m.classSystem.applyDistractionAimOverride();
        }
        //smoothed mouse look translations
        const scale = 0.8;
        m.transSmoothX = canvas.width2 - m.pos.x - (simulation.mouse.x - canvas.width2) * scale
        m.transSmoothY = canvas.height2 - m.pos.y - (simulation.mouse.y - canvas.height2) * scale

        m.transX += (m.transSmoothX - m.transX) * m.lookSmoothing;
        m.transY += (m.transSmoothY - m.transY) * m.lookSmoothing;
    },
    doCrouch() {
        if (!m.crouch) {
            m.crouch = true;
            m.yOffGoal = m.yOffWhen.crouch;
            if ((playerHead.position.y - player.position.y) < 0) {
                Matter.Body.setPosition(playerHead, { x: player.position.x, y: player.position.y + 9.1740767 * player.scale })
            }
        }
    },
    undoCrouch() {
        if (m.crouch) {
            m.crouch = false;
            m.yOffGoal = m.yOffWhen.stand;
            if ((playerHead.position.y - player.position.y) > 0) {
                Matter.Body.setPosition(playerHead, { x: player.position.x, y: player.position.y - 30.28592321 * player.scale })
            }
        }
    },
    hardLandCD: 0,
    hardLandCDScale: 1,
    checkHeadClear() {
        if (Matter.Query.collides(headSensor, map).length > 0) {
            return false
        } else {
            return true
        }
    },
    mapDepth() { //how deep the player's body or head is in the map, normal play stays below 6 and stuck players are above 15
        let depth = 0
        for (const part of [playerBody, playerHead]) {
            const hits = Matter.Query.collides(part, map)
            for (let i = 0; i < hits.length; i++) {
                if (hits[i].depth > depth) depth = hits[i].depth
            }
        }
        return depth
    },
    isInsideMap() { //the center of the player is in the map, or they are deep in a thin platform or wedged in a narrow gap
        return Matter.Query.rayAny(map, m.pos, player.position) || m.mapDepth() > 15
    },
    lastUnstuckCycle: -1000,
    unstuck() { //move the player to the last spot in their history where they weren't in the map, or to the level start if it keeps happening
        let where = { x: level.enter.x + 50, y: level.enter.y - 20 }
        if (m.cycle > m.lastUnstuckCycle + 900) {
            m.doCrouch() //test spots with the smallest player, they stand back up when their head is clear
            for (let i = 10; i < 600; i += 10) {
                const history = m.history[(simulation.cycle - i) % 600]
                if (!history) continue
                Matter.Body.setPosition(player, history.position)
                if (m.mapDepth() < 8) { //normal play stays below 6
                    where = history.position
                    break
                }
            }
        }
        m.lastUnstuckCycle = m.cycle
        Matter.Body.setVelocity(player, { x: 0, y: 0 });
        Matter.Body.setPosition(player, where);
        for (let i = 0; i < bullet.length; i++) { //move bots
            if (bullet[i].botType) {
                Matter.Body.setPosition(bullet[i], Vector.add(player.position, { x: 250 * (Math.random() - 0.5), y: 250 * (Math.random() - 0.5) }));
                Matter.Body.setVelocity(bullet[i], { x: 0, y: 0 });
            }
        }
    },
    buttonCD_jump: 0, //cool down for player buttons
    isJumpBuffered() { //jump was pressed in the last few cycles, so tapping jump just before landing still jumps
        const cyclesSincePress = m.cycle - input.upPressCycle
        return cyclesSincePress >= 0 && cyclesSincePress < m.jumpBufferCycles
    },
    jump() {
        if (m.classSystem && typeof m.classSystem.isMovementLocked === "function" && m.classSystem.isMovementLocked()) return;
        m.buttonCD_jump = m.cycle; //can't jump again until 20 cycles pass
        input.upPressCycle = -Infinity //use up the buffered jump press
        //apply a fraction of the jump force to the body the player is jumping off of
        // 0.2 * Math.max(0, Math.min(3 * (m.cycle - m.lastOnGroundCycle), Math.min(120, m.lastOnGroundCycle + m.coyoteCycles - m.cycle)))
        if (m.cycle - m.lastOnGroundCycle < 6) Matter.Body.applyForce(m.standingOn, m.pos, { x: 0, y: m.jumpForce * 0.12 * Math.min(m.standingOn.mass, 5) });
        player.force.y = -m.jumpForce; //player jump force
        Matter.Body.setVelocity(player, { //zero player y-velocity for consistent jumps
            x: player.velocity.x,
            y: Math.max(-10, Math.min(m.standingOn.velocity.y, 10)) //cap velocity contribution from blocks you are standing on to 10 in the vertical
        });
    },
    moverX: 0, //used to tell the player about moving platform x velocity
    moverY: 0, //y velocity of the block under the player's feet, ground friction slows the player toward it, not toward 0, so they don't float off a block moving down
    carryX: 0, //x velocity from the block the player is standing on, taken off m.Vx in m.move() so the legs don't walk in place
    carriedBy: null, //the block carrying the player last cycle, and its x velocity under their feet then
    carriedVx: 0,
    carryOnBlock() { //moving blocks carry the player standing on them, fading in from no carry at mass 5 to full carry at mass 8, lighter blocks slide easily, so walking on one drags it along, which carries the player faster, which drags it more
        const who = m.standingOn && m.standingOn.parent //a concave block is made of parts, the parent has the velocity
        const carry = m.moverX !== 0 || !who || who.isStatic || who.isMover || who === m.holdingTarget || !body.includes(who) || !m.isRidingOn(m.standingOn) ? 0 : Math.max(0, Math.min(1, (who.mass - 5) / 3)) //0 when a mover or transport already set m.moverX, or it's not a loose block the player is riding
        if (carry === 0) {
            m.carriedBy = null
            return
        }
        const footX = jumpSensor.position.x - who.position.x //the spot under the player's feet, on a spinning or swinging block it moves differently than the block's center
        const footY = jumpSensor.position.y - who.position.y
        m.moverX = carry * (who.velocity.x - who.angularVelocity * footY)
        m.moverY = carry * (who.velocity.y + who.angularVelocity * footX)
        m.carryX = m.moverX
        //when the block turns around or changes speed, the player changes with it, like their feet grip it, instead of sliding until ground friction catches up
        if (m.carriedBy === who) Matter.Body.setVelocity(player, { x: player.velocity.x + m.moverX - m.carriedVx, y: player.velocity.y })
        m.carriedBy = who
        m.carriedVx = m.moverX
    },
    isRidingOn(part) { //the player is carried by a block only when their walking isn't what moves it, otherwise its speed adds to theirs, so they push it faster, and it carries them faster
        const hit = Matter.Collision.collides(playerBody, part)
        if (!hit) return false
        const facing = hit.bodyA === playerBody ? hit.normal : Vector.neg(hit.normal) //which way the surface under them faces, Matter's normal points toward bodyA
        if (-facing.y < 0.7) return false //steeper than 45°, they're touching its side, like walking into a small triangle
        const walking = input.right && !input.left ? 1 : input.left && !input.right ? -1 : 0
        return facing.x * walking > -0.1 //walking up its slope pushes it ahead of them, like surfing a wedge, more than about 6° counts
    },
    groundControl() {
        if (m.classSystem && typeof m.classSystem.isMovementLocked === "function" && m.classSystem.isMovementLocked()) {
            m.moverX = 0;
            m.moverY = 0;
            m.carriedBy = null;
            Matter.Body.setVelocity(player, { x: 0, y: 0 });
            return;
        }
        m.carryOnBlock()
        const moveX = player.velocity.x - m.moverX //account for mover platforms
        //check for crouch or jump
        if (m.crouch) {
            if (!(input.down) && m.checkHeadClear() && m.hardLandCD < m.cycle) m.undoCrouch();
        } else if (input.down || m.hardLandCD > m.cycle) {
            m.doCrouch(); //on ground && not crouched and pressing s or down
        } else if ((input.up || m.isJumpBuffered()) && m.buttonCD_jump + 20 < m.cycle) { //&& (m.groundCount > 2 || Math.abs(player.velocity) > 8)
            // console.log("ground", m.groundCount, player.speed, player.velocity)
            m.jump()
        }
        //Math.abs(player.velocity.x) < 7.5
        const isDigitalHoriz = typeof input.movementKeys !== "undefined" && (input.movementKeys.has(input.key && input.key.left) || input.movementKeys.has("ArrowLeft") || input.movementKeys.has(input.key && input.key.right) || input.movementKeys.has("ArrowRight"));
        const analogX = (!isDigitalHoriz && typeof input.moveX === "number" && Number.isFinite(input.moveX) && Math.abs(input.moveX) > 0) ? Math.max(0.15, Math.min(1, Math.abs(input.moveX))) : 1;
        const fxScale = m.Fx * analogX;
        if (input.left && !input.right) {
            if (moveX > -2 * analogX) {
                player.force.x -= fxScale * 1.5
            } else {
                player.force.x -= fxScale
            }
            // }
        } else if (input.right && !input.left) {
            if (moveX < 2 * analogX) {
                player.force.x += fxScale * 1.5
            } else {
                player.force.x += fxScale
            }
        } else {
            const stoppingFriction = 0.92; //come to a stop if no move key is pressed
            Matter.Body.setVelocity(player, { x: m.moverX * 0.08 + player.velocity.x * stoppingFriction, y: m.moverY * 0.08 + player.velocity.y * stoppingFriction });
        }

        const maxGroundVx = (input.left || input.right) ? (4 * Math.max(0.28, analogX)) : 4;
        if (Math.abs(moveX) > maxGroundVx) { //come to a stop if fast     // if (player.speed > 4) { //come to a stop if fast 
            const stoppingFriction = (m.crouch && (input.down || !m.checkHeadClear())) ? 0.65 : 0.89; // this controls speed when crouched 
            Matter.Body.setVelocity(player, { x: m.moverX * (1 - stoppingFriction) + player.velocity.x * stoppingFriction, y: m.moverY * (1 - stoppingFriction) + player.velocity.y * stoppingFriction });
        }
        m.moverX = 0 //reset the level mover offset
        m.moverY = 0
    },
    airControl() {
        if (m.classSystem && typeof m.classSystem.isMovementLocked === "function" && m.classSystem.isMovementLocked()) {
            m.moverX = 0;
            m.carriedBy = null;
            player.force.x = 0;
            Matter.Body.setVelocity(player, { x: 0, y: Math.min(0, player.velocity.y * 0.35) });
            return;
        }
        m.moverX = 0 //a mover's speed from before the player left it, so it doesn't nudge them on landing
        m.carriedBy = null
        if (m.crouch && m.cycle % 5 === 0 && m.checkHeadClear()) {
            m.undoCrouch();
            m.yOffGoal = m.yOffWhen.jump;
        }
        //check for coyote time jump
        if (input.up && m.buttonCD_jump + 20 < m.cycle && m.lastOnGroundCycle + m.coyoteCycles > m.cycle) { //&& (m.groundCount > 2 || Math.abs(player.velocity) > 8)
            // console.log("air", m.groundCount, player.speed, player.velocity)
            m.jump()
        }
        //check for short jumps   //moving up   //recently pressed jump  //but not pressing jump key now
        if (m.buttonCD_jump + 60 > m.cycle && !(input.up) && m.Vy < 0) {
            Matter.Body.setVelocity(player, { x: player.velocity.x, y: player.velocity.y * m.shortJumpDamp }); //reduce player y-velocity every cycle
        }
        //hang at the top of a jump while holding jump
        if (input.up && m.buttonCD_jump + 60 > m.cycle && Math.abs(player.velocity.y) < m.apexSpeed) player.force.y -= player.mass * simulation.g * (1 - m.apexGravity)
        m.ceilingCornerSlide()
        m.ledgeAssist()

        //turning around in the air uses extra force, like on the ground
        const isDigitalHoriz = typeof input.movementKeys !== "undefined" && (input.movementKeys.has(input.key && input.key.left) || input.movementKeys.has("ArrowLeft") || input.movementKeys.has(input.key && input.key.right) || input.movementKeys.has("ArrowRight"));
        const analogX = (!isDigitalHoriz && typeof input.moveX === "number" && Number.isFinite(input.moveX) && Math.abs(input.moveX) > 0) ? Math.max(0.15, Math.min(1, Math.abs(input.moveX))) : 1;
        const airCap = (m.airSpeedLimit * Math.max(0.28, analogX)) / player.mass;
        const airFx = m.FxAir * analogX;
        if (input.left) {
            if (player.velocity.x > -airCap) player.force.x -= airFx * (player.velocity.x > 0 ? m.airTurnFx : 1); // move player   left / a
        }
        if (input.right) {
            if (player.velocity.x < airCap) player.force.x += airFx * (player.velocity.x < 0 ? m.airTurnFx : 1); //move player  right / d
        }
    },
    isMapAt(x, y) {
        return Matter.Query.point(map, { x, y }).length > 0
    },
    ceilingCornerSlide() { //jumping into the edge of a ceiling slides the player around it over the cycles before they touch it
        const v = player.velocity
        if (v.y > -1) return
        const ahead = 4 //cycles to look ahead for a ceiling corner
        for (const part of [playerHead, playerBody]) { //the body is wider than the head, so check the corners of both
            const top = part.bounds.min.y
            const left = part.bounds.min.x + 1
            const right = part.bounds.max.x - 1
            const isHitAhead = x => Matter.Query.segmentAny(map, { x, y: top }, { x: x + ahead * v.x, y: top + ahead * v.y }) //this corner's path, so thin platforms aren't skipped
            const isLeftBlocked = isHitAhead(left)
            if (isLeftBlocked === isHitAhead(right)) continue //clear above, or a gap narrower than the player
            const dir = isLeftBlocked ? 1 : -1 //slide away from the blocked side
            const edge = isLeftBlocked ? left : right
            //a stationary side probe is a point, including its boundary, rather than an open segment
            if (v.x === 0 ? m.isMapAt(edge, top) : Matter.Query.segmentAny(map, { x: edge, y: top }, { x: edge + ahead * v.x, y: top })) continue //a wall beside the player, not a ceiling above them
            const vx = dir * v.x < 0 ? 0 : v.x //stop steering into the ceiling's edge, like bumping into its side
            let cycles = 1 //cycles until this corner reaches the ceiling
            while (cycles < ahead && !m.isMapAt(edge + cycles * vx, top + cycles * v.y)) cycles++
            const x = edge + cycles * vx //where the corner meets the ceiling
            const y = top + cycles * v.y
            if (m.isMapAt((left + right) / 2 + cycles * vx, y)) return //the ceiling covers the middle of the player
            const maxSlide = m.ceilingSlide * player.scale
            if (m.isMapAt(x + dir * maxSlide, y)) return //the ceiling's edge is too far in to slide around
            if (vx !== v.x) Matter.Body.setVelocity(player, { x: 0, y: v.y })
            if (!m.isMapAt(x, y)) return //stopping the steering was enough
            let slide = 1
            while (slide < maxSlide && m.isMapAt(x + dir * slide, y)) slide++
            const shift = dir * (slide + 1) / cycles //spread the slide evenly so it looks like a glancing hit
            const depth = m.mapDepth()
            Matter.Body.setPosition(player, { x: player.position.x + shift, y: player.position.y })
            if (m.mapDepth() > depth) Matter.Body.setPosition(player, { x: player.position.x - shift, y: player.position.y }) //undo if it pushed the player into the map
            return
        }
    },
    ledgeAssist() { //pressing into a ledge the player barely missed climbs them up until their slanted foot rides over the corner
        const dir = (input.right && !input.left) ? 1 : (input.left && !input.right) ? -1 : 0
        if (!dir || player.velocity.y > 8) return //falling too fast to catch the ledge
        const bounds = playerBody.bounds
        const x = (dir > 0 ? bounds.max.x : bounds.min.x) + dir * (Math.max(0, dir * player.velocity.x) + 2) //just ahead of the player next cycle
        const foot = bounds.max.y
        const footSlant = 12 * player.scale //the slanted bottom of the player rides up over corners lower than this
        if (m.isMapAt(x, foot - footSlant) && !m.isMapAt(x, foot - m.ledgeStep * player.scale)) { //a ledge, not a wall too tall to step onto
            Matter.Body.setVelocity(player, { x: player.velocity.x, y: Math.min(player.velocity.y, -m.ledgeClimbSpeed * player.scale) })
        }
    },
    printBlock() {
        const sides = Math.floor(4 + 6 * Math.random() * Math.random())
        body[body.length] = Matter.Bodies.polygon(m.pos.x, m.pos.y, sides, 8, {
            friction: 0.05,
            frictionAir: 0.001,
            collisionFilter: { category: 0, mask: 0 }, //no collision because player is holding
            classType: "body",
            isPrinted: true,
            radius: 10, //used to grow and warp the shape of the block
            density: 0.001,
        });
        const who = body[body.length - 1]
        Composite.add(engine.world, who); //add to world
        lastTouchedBlock = who
        m.throwCharge = 4;
        m.holdingTarget = who
        m.isHolding = true;
    },
    growPrintedBlock() { //additive manufacturing, grow and warp a printed block while holding the field button
        const who = m.holdingTarget
        if (!who?.isPrinted || who.isImmutable) return
        who.radius += Math.min(1.1, 1.3 / who.mass) //growth slows as it gets heavier
        const r1 = who.radius * (1 + 0.12 * Math.sin(m.cycle * 0.11))
        const r2 = who.radius * (1 + 0.12 * Math.cos(m.cycle * 0.11))
        let angle = (m.cycle * 0.01) % (2 * Math.PI) //rotate the object
        const vertices = []
        for (let i = 0, len = who.vertices.length; i < len; i++) {
            angle += 2 * Math.PI / len
            vertices.push({ x: who.position.x + r1 * Math.cos(angle), y: who.position.y + r2 * Math.sin(angle) })
        }
        Matter.Body.setVertices(who, vertices)
        m.definePlayerMass(m.holdingMass(who))
        m.fieldUpgrades[4].endoThermic(0.01)
    },
    alive: false,
    isSwitchingWorlds: false,
    switchWorlds(giveTech = "") {
        if (!m.isSwitchingWorlds) {
            let totalTech = 0;
            const keep = tech.nonDemolition //localization: your "field", "gun", or other "tech" don't change
            powerUps.boost.endCycle = 0
            simulation.isTextLogOpen = false; //prevent console spam
            if (keep) {
                //only remove the tech that aren't kept, giving kept tech back would repeat their one time effects
                for (const t of tech.tech.slice()) {
                    if (t.count > 0 && (t.isLore || (!t.isAltRealityTech && !tech.isNonDemolitionKept(t)))) {
                        if (!t.isLore && !t.isNonRefundable) totalTech += t.count
                        t.remove()
                        if (!t.isInstant) tech.totalCount -= t.count
                        t.count = 0
                        if (tech.zeitgeistRemoveName === t.name) tech.zeitgeistRemoveName = null
                    }
                }
                lore.techCount = 0
                if (keep !== "tech") { //other tech are randomized, so also reset what they leave behind like resetAllTech does
                    tech.duplication = 0
                    tech.pauseEjectTech = 2
                    powerUps.retainList = []
                    powerUps.setPowerUpMode()
                }
            } else {
                const addBack = []
                for (let i = tech.tech.length - 1; i > -1; i--) {
                    if (tech.tech[i].count > 0 && !tech.tech[i].isLore && !tech.tech[i].isNonRefundable) {
                        if (tech.tech[i].isAltRealityTech) {
                            addBack.push(tech.tech[i].name)
                        } else {
                            totalTech += tech.tech[i].count
                        }
                    }
                }
                tech.resetAllTech()
                // if (giveTech) tech.giveTech(giveTech) //give many worlds back
                for (let i = 0; i < addBack.length; i++) tech.giveTech(addBack[i])
            }
            const isQubitChanged = powerUps.qubit.switchWorlds(!!keep) //resetAllTech wiped the qubits' damage taken, unless localization skipped it

            b.clearProjectiles()

            //randomize
            if (keep !== "tech") powerUps.research.count = Math.floor(powerUps.research.count * (0.5 + 1.5 * Math.random()))
            if (keep !== "field") m.coupling = Math.floor(m.coupling * (0.5 + 1.5 * Math.random()))
            //randomize health
            m.health = m.health * (1 + 0.5 * (Math.random() - 0.5))
            if (m.health > 1) m.health = 1;
            //randomize field
            if (keep !== "field") {
                const fields = [] //not field emitter or fields only found in lore
                for (let i = 1; i < m.fieldUpgrades.length; i++) {
                    if (!m.fieldUpgrades[i].isLoreField && (!m.fieldUpgrades[i].isEnabled || m.fieldUpgrades[i].isEnabled())) fields.push(i)
                }
                if (fields.length) m.setField(fields[Math.floor(Math.random() * fields.length)])
            }
            if (keep !== "gun") {
                if (m.classSystem && typeof m.classSystem.isClassExclusiveOrbClass === "function" && m.classSystem.isClassExclusiveOrbClass()) {
                    m.classSystem.syncClassLoadout(true);
                } else {
                    //removes guns and ammo
                    b.inventory = [];
                    b.activeGun = null;
                    b.inventoryGun = 0;
                    for (let i = 0, len = b.guns.length; i < len; ++i) {
                        b.guns[i].have = false;
                        if (b.guns[i].ammo !== Infinity) {
                            b.guns[i].ammo = 0;
                            b.guns[i].onAmmoReset?.();
                        }
                    }
                    b.resetAmmoPacks()
                    //give random guns
                    // const totalGuns = 1 + Math.floor(b.inventory.length * (0.5 + 1.5 * Math.random()))
                    const totalGuns = 1 + Math.floor(Math.random() * Math.random() * 7)
                    for (let i = 0; i < totalGuns; i++) b.giveGuns()

                    //randomize ammo based on ammo/ammoPack count
                    for (let i = 0, len = b.inventory.length; i < len; i++) {
                        if (b.guns[b.inventory[i]].ammo !== Infinity) b.guns[b.inventory[i]].ammo = Math.floor(b.guns[b.inventory[i]].ammo * (0.25 + Math.random() + Math.random() + Math.random()))
                    }
                    if (m.classSystem && typeof m.classSystem.syncClassLoadout === "function") {
                        m.classSystem.syncClassLoadout(false);
                    }
                }
            }

            simulation.queueAction({ type: "reality tech", remaining: totalTech, keep })

            if (tech.isAltRealitySpawn) {
                // powerUps.spawn(m.pos.x - 10, m.pos.y, powerUps.healGiveMaxEnergy ? "Casimir" : "heal", false)
                powerUps.spawn(m.pos.x - 20, m.pos.y, "boost", false)
                powerUps.spawn(m.pos.x - 10, m.pos.y, "coupling", false)
                powerUps.spawn(m.pos.x, m.pos.y, tech.isBoostReplaceAmmo ? "boost" : "ammo", false)
                powerUps.spawn(m.pos.x + 10, m.pos.y, "research", false)
                powerUps.spawn(m.pos.x + 20, m.pos.y, "Casimir", false)
                powerUps.spawn(m.pos.x + 30, m.pos.y, "qubit", false)
                //random bullets

                const where = m.pos
                const things = [
                    () => { //spore
                        b.spore(where)
                    },
                    () => { //worm
                        b.worm(where)
                    },
                    () => { //flea
                        const speed = 10 + 5 * Math.random()
                        const angle = 2 * Math.PI * Math.random()
                        b.flea(where, {
                            x: speed * Math.cos(angle),
                            y: speed * Math.sin(angle)
                        })
                    },
                    () => { // drones
                        b.drone(where)
                    },
                    () => { // ice IX
                        b.iceIX(1, Math.random() * 2 * Math.PI, where)
                    },
                    () => { //missile
                        b.missile(where, -Math.PI / 2 + 0.5 * (Math.random() - 0.5), 0, 1)
                    },
                    () => { //super ball
                        const speed = 36
                        const angle = 2 * Math.PI * Math.random()
                        b.superBall(where, {
                            x: speed * Math.cos(angle),
                            y: speed * Math.sin(angle)
                        }, 11 * tech.bulletSize)
                    },
                ]
                for (let i = 0; i < 5; i++) things[Math.floor(Math.random() * things.length)]()

            }
            b.respawnBots();
            // for (let i = 0; i < randomBotCount; i++) b.randomBot()
            simulation.makeGunHUD(); //update gun HUD
            simulation.updateTechHUD();
            m.displayHealth();
            simulation.isTextLogOpen = true;
            if (isQubitChanged) simulation.inGameConsole(`${powerUps.orb.qubit(1)} <span class='color-var'>powerUps</span>.qubit.count <span class='color-symbol'>=</span> ${powerUps.qubit.count} <em>//alternate reality</em>`)
            m.drop();
            if (simulation.paused) build.pauseGrid() //update the build when paused
        }
    },
    death() {
        if (levelEditor.isActive) return levelEditor.respawn() //back to the spawn instead of ending the run
        if (tech.isEigenstate && m.eigen.deathCount === 0) {
            m.eigen.deathCount++
            m.eigen.isAlive[m.eigen.state] = false
            m.eigen.swap()
            simulation.inGameConsole(`<em>//your other state died</em>`)
            simulation.inGameConsole(`<span class='color-var'>m</span>.eigen.isAlive<span class='color-symbol'>[</span>m.eigen.state<span class='color-var'>]</span> <span class='color-var'>=</span> false `)
            // m.addHealth(1)
            for (let i = 0; i < tech.tech.length; i++) {
                if (tech.tech[i].name === "eigenstate") {
                    powerUps.ejectTech(i, true)
                    break
                }
            }
            for (let i = 0; i < tech.tech.length; i++) { //stops optimization from swapping back to eigenstate to revive your other state
                if (tech.tech[i].name === "optimization") {
                    powerUps.ejectTech(i, true)
                    break
                }
            }
        } else if (tech.isImmortal && tech.isImmortalRewind && saveGame.isRewindable()) { //self-locating uncertainty, load this level's checkpoint instead of an alternate reality
            m.health = 1 //stay alive until the checkpoint loads
            m.displayHealth()
            saveGame.rewind(save => {
                tech.isImmortalRewind = false //only works once, set after loading or the checkpoint would turn it back on
                saveGame.pendingMessage = `<span class='color-var'>saveGame</span>.rewind() <em>//self-locating uncertainty</em>` //players can type this in the console too
            })
        } else if (tech.isImmortal) { //if player has the immortality buff, spawn on the same level with randomized damage
            //remove immortality tech
            // for (let i = 0; i < tech.tech.length; i++) {
            //     if (tech.tech[i].name === "quantum immortality") tech.removeTech(i)
            // }

            m.setMaxHealth()
            m.health = 1;
            // m.addHealth(1)

            simulation.wipe = function () { //set wipe to have trails
                ctx.fillStyle = "rgba(255,255,255,0)";
                ctx.fillRect(0, 0, canvas.width, canvas.height);
            }
            level.isFlipped = false
            simulation.clearNow = true; //triggers a map reset

            m.switchWorlds()
            const swapPeriod = 1000
            for (let i = 0, len = 5; i < len; i++) {
                setTimeout(function () {
                    simulation.wipe = function () { //set wipe to have trails
                        ctx.fillStyle = "rgba(255,255,255,0)";
                        ctx.fillRect(0, 0, canvas.width, canvas.height);
                    }
                    // simulation.clearNow = true; //triggers a map reset
                    // m.switchWorlds()
                    simulation.isTextLogOpen = true;
                    simulation.inGameConsole(`simulation.amplitude <span class='color-symbol'>=</span> 0.${len - i - 1}`, swapPeriod);
                    simulation.isTextLogOpen = false;
                    simulation.wipe = function () { //set wipe to have trails
                        ctx.fillStyle = `rgba(255,255,255,${(i + 1) * (i + 1) * 0.006})`;
                        ctx.fillRect(0, 0, canvas.width, canvas.height);
                    }
                }, (i + 1) * swapPeriod);
            }
            setTimeout(function () {
                simulation.wipe = function () { //set wipe to normal
                    ctx.clearRect(0, 0, canvas.width, canvas.height);
                }
                simulation.isTextLogOpen = true;
                simulation.inGameConsole("simulation.amplitude <span class='color-symbol'>=</span> null");
                tech.isImmortal = false //disable future immortality
            }, 6 * swapPeriod);
        } else if (m.alive) { //normal death code here            
            if (m.classSystem && typeof m.classSystem.cancelClassStates === "function") {
                m.classSystem.cancelClassStates({ resetCooldowns: true });
            } else if (m.classSystem && typeof m.classSystem.cancelGojoState === "function") {
                m.classSystem.cancelGojoState({ resetCooldowns: true });
            }
            if (!simulation.isCheating && localSettings.isAllowed) {
                localSettings.levelsClearedLastGame = level.levelsCleared
                localStorage.setItem("localSettings", JSON.stringify(localSettings)); //update local storage
            }
            m.storeTech()
            saveGame.clearAutosave() //a run that ended can't be continued
            level.pendingTransfers = null;
            m.alive = false;
            simulation.paused = true;
            m.health = 0;
            simulation.ephemera = []
            document.getElementById("defense-bar").style.display = "none"; //hide defense
            m.displayHealth();
            document.getElementById("text-log").style.display = "none"
            document.getElementById("fade-out").style.opacity = 0.9; //slowly fade to 90% white on top of canvas
            setTimeout(function () {
                Composite.clear(engine.world);
                Engine.clear(engine);
                simulation.splashReturn();
            }, 5000);
        }
    },
    storeTech() {
        let i, len //store a copy of your tech,  it will show up at your location next run in the entanglement power up
        if (localSettings.isAllowed && !simulation.isCheating) {
            const gunList = [] //store gun names
            for (i = 0, len = b.inventory.length; i < len; i++) gunList.push(b.inventory[i])
            const techList = [] //store tech names
            for (let i = 0; i < tech.tech.length; i++) {
                if (tech.tech[i].count > 0 && !tech.tech[i].isNonRefundable) techList.push(tech.tech[i].name)
            }
            if (techList.length) {
                localSettings.entanglement = {
                    fieldIndex: m.fieldMode,
                    gunIndexes: gunList,
                    techIndexes: techList,
                    position: {
                        x: m.pos.x,
                        y: m.pos.y
                    },
                    levelName: level.levels[level.onLevel],
                    isHorizontalFlipped: simulation.isHorizontalFlipped
                }
                if (localSettings.isAllowed) localStorage.setItem("localSettings", JSON.stringify(localSettings)); //update local storage
            }
        }
    },
    health: 0,
    maxHealth: 1, //set in simulation.reset()
    drawHealth() {
        if (m.health < 1) {
            ctx.fillStyle = "rgba(100, 100, 100, 0.5)";
            ctx.fillRect(m.pos.x - m.radius, m.pos.y - 50, 60, 10);
            ctx.fillStyle = "#f00";
            ctx.fillRect(
                m.pos.x - m.radius,
                m.pos.y - 50,
                60 * m.health,
                10
            );
        }
    },
    healthBarWidth(health) { //px width of a health bar, linear up to 1 health, then approaches the window width but never reaches it
        if (health <= 1) return 300 * health
        const fullWidth = Math.max(300, window.innerWidth - 30)
        const extra = health - 1
        return 300 + (fullWidth - 300) * extra / (extra + 4) //4 makes 7 health cover about 2/3 of the screen
    },
    displayHealth() {
        let id
        id = document.getElementById("health");
        // health display is a x^1.5 rule to make it seem like the player has lower health 
        id.style.width = Math.floor(m.healthBarWidth(m.maxHealth) * Math.pow(Math.max(0, m.health) / m.maxHealth, 1.4)) + "px";
        if (m.health < 0) {
            id.style.borderRightColor = "#f00"
        } else if (m.health === m.maxHealth) {
            id.style.borderRightColor = "rgb(9, 245, 166)"
            // id.style.borderRightColor = "pink"
        } else {
            id.style.borderRightColor = "rgb(51, 162, 125)"
        }
        //css animation blink if health is low
        // if (m.health < 0.3) {
        //     id.classList.add("low-health");
        // } else {
        //     id.classList.remove("low-health");
        // }
    },
    addHealth(heal) {
        if (!tech.isEnergyHealth) {
            heal *= simulation.healScale * (level.isLowHeal ? (simulation.difficultyOptions.isStrongerConstraints ? 0.3 : 0.5) : 1);
            heal = Math.min(heal, m.maxHealth - m.health)
            m.health += heal
            // if (m.health > m.maxHealth) m.health = m.maxHealth;
            m.displayHealth();
            simulation.dmgNumbers({ x: m.pos.x, y: m.pos.y - 13 }, Math.ceil(100 * heal).toFixed(0), "rgba(0, 238, 187,", 60, true)
        }
    },
    baseHealth: 1,
    setMaxHealth(isMessage) {
        m.maxHealth = m.baseHealth + tech.extraMaxHealth + 6 * tech.isFallingDamage
        m.maxHealth /= m.fieldUpgrades[1].energyHealthRatio
        if (level.isReducedHealth) {
            const scale = (simulation.difficultyOptions.isStrongerConstraints) ? 0.3 : 0.6
            level.reducedHealthLost = Math.max(0, m.health - m.maxHealth * scale)
            m.maxHealth *= scale
        }
        if (typeof window !== "undefined" && window.ngonTechClasses && typeof window.ngonTechClasses.getMaxHealthMult === "function") {
            m.maxHealth *= window.ngonTechClasses.getMaxHealthMult();
        }

        document.getElementById("health-bg").style.width = `${Math.floor(m.healthBarWidth(m.maxHealth))}px`
        document.getElementById("defense-bar").style.width = Math.max(0, Math.floor(m.healthBarWidth(m.maxHealth) * (1 - m.defense()))) + "px";

        if (isMessage) simulation.inGameConsole(`<span class='color-var'>m</span>.<span class='color-h' data-help='health'>maxHealth</span> <span class='color-symbol'>=</span> ${m.maxHealth.toFixed(2)}`)
        if (m.health > m.maxHealth) m.health = m.maxHealth;
        m.displayHealth();
    },
    defaultFPSCycle: 0, //tracks when to return to normal fps
    immuneCycle: 0, //used in engine
    lastCalculatedDamage: 0, //used to decided if damage bar needs to be redrawn  (in simulation.checks)
    lastCalculatedDefense: 0, //used to decided if defense bar needs to be redrawn  (in simulation.checks)
    damageDone: 1,
    damageReduction: 1,
    defense() {
        if (tech.isHyperpolarisation || m.skin?.isPolarDefense) m.skin.updatePolarDefense()
        let dmg = m.damageReduction * powerUps.difficulty.damageReduction
        if (tech.proportionality !== null) dmg *= Math.pow(tech.proportionality, 1.631)
        if (tech.energyDefense && m.energy > 1.99) dmg *= 0.1
        if (powerUps.boost.isDefense && powerUps.boost.endCycle > simulation.cycle) dmg *= 0.3
        if (tech.isMaxHealthDefense && (m.health === m.maxHealth || (tech.isEnergyHealth && m.energy > m.maxEnergy - 0.01))) dmg *= 0.1
        if (tech.isDiaphragm) dmg *= 0.6 + 0.4 * Math.sin(m.cycle * 0.01);
        if (tech.isHarmDarkMatter) dmg *= (tech.isMoveDarkMatter || tech.isNotDarkMatter) ? ((tech.isGalacticHalo && tech.isNotDarkMatter) ? 0.25 / 2.2 : 0.15625) : 0.3
        if (m.fieldMode === 0) dmg *= 0.992 ** m.coupling
        if (m.fieldMode === 3) dmg *= 0.977 ** m.coupling
        if (tech.isHarmReduceNoKill && m.lastKillCycle + 300 < m.cycle) dmg *= 0.3
        if (tech.isAddBlockMass && m.isHolding) dmg *= 0.1
        if (tech.isSpeedHarm && (tech.speedAdded + player.speed) > 0.1) dmg *= 1 - Math.min((tech.speedAdded + player.speed) * 0.01583, 0.95) //capped at speed of 60
        if (tech.isHarmReduce && input.field) dmg *= 0.1
        if (tech.isNeutronium && input.field && m.fieldCDcycle < m.cycle) dmg *= 0.05
        if (tech.isBotArmor) dmg *= 0.96 ** b.totalBots()
        if (tech.isHarmArmor && m.lastHarmCycle + 600 > m.cycle) dmg *= 0.5;
        if (tech.isNoFireDefense && m.cycle > m.lastFireFieldCycle + 120) dmg *= 0.3
        if (tech.isTurret && m.crouch) dmg *= 0.3;
        if (tech.isFirstDer && b.inventory[0] === b.activeGun) dmg *= 0.85 ** b.inventory.length
        if (tech.isScaleInvariance && player.scale < 1) dmg *= tech.isBijection ? 0.5 : 0.7
        if (tech.isLargePortal) dmg *= 0.6
        if (tech.isLowHealthDefense) dmg *= Math.pow(0.2, Math.max(0, 1 - (tech.isEnergyHealth ? m.energy / m.maxEnergy : m.health / m.maxHealth)))
        if (tech.isRemineralize) {
            //reduce mineral percent based on time since last check
            const seconds = (simulation.cycle - tech.mineralLastCheck) / 60
            tech.mineralLastCheck = simulation.cycle
            tech.mineralDamage = 1 + (tech.mineralDamage - 1) * Math.pow(0.9, seconds);
            tech.mineralDamageReduction = 1 - (1 - tech.mineralDamageReduction) * Math.pow(0.9, seconds);
            dmg *= tech.mineralDamageReduction
        }
        if (tech.isInPilot && m.fieldOn && Vector.magnitude(Vector.sub(m.fieldPosition, m.pos)) < m.fieldRadius + 100) dmg *= 0.25
        // return tech.isEnergyHealth ? Math.pow(dmg, 0.7) : dmg //defense has less effect
        // dmg *= m.fieldHarmReduction
        if (typeof tech !== "undefined" && tech.modTechState && tech.modTechState.shieldLinks && tech.modTechState.shieldLinks.length > 0 && typeof tech.modTechCount === "function" && tech.modTechCount("shared shield") > 0) {
            dmg *= 0.7;
        }
        if (typeof window !== "undefined" && window.ngonTechClasses && typeof window.ngonTechClasses.getDamageTakenMult === "function") {
            dmg *= window.ngonTechClasses.getDamageTakenMult();
        }
        return dmg * m.fieldHarmReduction
    },
    rewind(steps) { // m.rewind(Math.floor(Math.min(599, 137 * m.energy)))
        if (tech.isRewindGrenade) {
            const immunityDuration = 50
            const immunityCycle = m.cycle + immunityDuration + 10 + tech.isPetalsExplode * 30 + tech.isCircleExplode * 21
            if (m.immuneCycle < immunityCycle) m.immuneCycle = immunityCycle; //player is immune to damage until after grenades might explode...

            for (let i = 1, len = Math.floor(4 + steps / 40); i < len; i++) {
                b.grenade(Vector.add(m.pos, { x: 10 * (Math.random() - 0.5), y: 10 * (Math.random() - 0.5) }), -i * Math.PI / len) //fire different angles for each grenade
                const who = bullet[bullet.length - 1]

                if (tech.isNeutronBomb) {
                    Matter.Body.setVelocity(who, { x: who.velocity.x * 0.3, y: who.velocity.y * 0.3 });
                } else if (tech.isVacuumBomb) {
                    Matter.Body.setVelocity(who, { x: who.velocity.x * 0.5, y: who.velocity.y * 0.5 });
                    who.endCycle = simulation.cycle + immunityDuration

                } else if (tech.isRPG) {
                    who.endCycle = simulation.cycle + 10
                } else {
                    Matter.Body.setVelocity(who, { x: who.velocity.x * 0.5, y: who.velocity.y * 0.5 });
                    who.endCycle = simulation.cycle + immunityDuration
                }
            }
        }

        let history = m.history[(simulation.cycle - steps) % 600]
        Matter.Body.setPosition(player, history.position);
        Matter.Body.setVelocity(player, { x: history.velocity.x, y: history.velocity.y });
        m.yOff = history.yOff
        if (m.yOff < 48) {
            m.doCrouch()
        } else {
            m.undoCrouch()
        }

        // b.activeGun = history.activeGun
        // for (let i = 0; i < b.inventory.length; i++) {
        //     if (b.inventory[i] === b.activeGun) b.inventoryGun = i
        // }
        // simulation.updateGunHUD();
        // simulation.boldActiveGunHUD();

        // move bots to player's new position
        for (let i = 0; i < bullet.length; i++) {
            if (bullet[i].botType) {
                Matter.Body.setPosition(bullet[i], Vector.add(player.position, { x: 250 * (Math.random() - 0.5), y: 250 * (Math.random() - 0.5) }));
                Matter.Body.setVelocity(bullet[i], { x: 0, y: 0 });
            }
        }
        m.energy = Math.max(m.energy - steps / 330, 0.01)
        if (m.immuneCycle < m.cycle + m.collisionImmuneCycles) m.immuneCycle = m.cycle + m.collisionImmuneCycles; //player is immune to damage for 30 cycles

        let isDrawPlayer = true
        const shortPause = function () {
            if (m.defaultFPSCycle < m.cycle) { //back to default values
                simulation.fpsCap = simulation.fpsCapDefault
                simulation.fpsInterval = 1000 / simulation.fpsCap;
                document.getElementById("dmg").style.transition = "opacity 1s";
                document.getElementById("dmg").style.opacity = "0";
            } else {
                requestAnimationFrame(shortPause);
                if (isDrawPlayer) {
                    isDrawPlayer = false
                    ctx.save();
                    ctx.globalCompositeOperation = "lighter";
                    ctx.translate(canvas.width2, canvas.height2); //center
                    ctx.scale(simulation.zoom / simulation.edgeZoomOutSmooth, simulation.zoom / simulation.edgeZoomOutSmooth); //zoom in once centered
                    ctx.translate(-canvas.width2 + m.transX, -canvas.height2 + m.transY); //translate
                    for (let i = 1; i < steps; i++) {
                        history = m.history[(simulation.cycle - i) % 600]
                        m.pos.x = history.position.x
                        m.pos.y = history.position.y + m.yPosDifference - history.yOff
                        m.yOff = history.yOff
                        m.draw();
                    }
                    ctx.restore();
                    m.resetHistory()
                }
            }
        };

        if (m.defaultFPSCycle < m.cycle) requestAnimationFrame(shortPause);
        simulation.fpsCap = 3 //1 is longest pause, 4 is standard
        simulation.fpsInterval = 1000 / simulation.fpsCap;
        m.defaultFPSCycle = m.cycle
        if (tech.isRewindBot) {
            const len = steps * 0.05 * tech.isRewindBot
            const botStep = Math.floor(steps / len)
            for (let i = 0; i < len; i++) {
                const where = m.history[Math.abs(m.cycle - i * botStep) % 600].position //spread out spawn locations along past history
                b.randomBot({ x: where.x + 20 * (Math.random() - 0.5), y: where.y + 20 * (Math.random() - 0.5) }, false, false)
                bullet[bullet.length - 1].endCycle = simulation.cycle + 440 + Math.floor(120 * Math.random()) //8-10 seconds
            }
        }
    },
    timeStop(fill = "#ccc") {
        m.immuneCycle = m.cycle + 10; //invulnerable to harm while time is stopped,  this also disables regen
        //draw field everywhere
        ctx.globalCompositeOperation = "saturation"
        ctx.fillStyle = fill;
        ctx.fillRect(-50000, -50000, 100000, 100000)
        ctx.globalCompositeOperation = "source-over"
        m.freezeTime()
    },
    freezeTime() { //put mobs, blocks, and bullets to sleep for a cycle, undone by m.wakeCheck()
        m.isTimeDilated = true;
        function sleep(who) {
            for (let i = 0, len = who.length; i < len; ++i) {
                if (!who[i].isSleeping) {
                    who[i].storeVelocity = who[i].velocity
                    who[i].storeAngularVelocity = who[i].angularVelocity
                }
                Matter.Sleeping.set(who[i], true)
            }
        }
        sleep(mob);
        sleep(body);
        sleep(bullet);
        simulation.cycle--; //pause all functions that depend on game cycle increasing
    },
    collisionImmuneCycles: 30,
    canRewindDamage(dmg) {
        return tech.isRewindAvoidDeath && m.energy > 0.85 * Math.min(1, m.maxEnergy) && dmg > 0;
    },
    takeDamage(dmg, isDefense = true, source = null) {
        if (levelEditor.isActive && levelEditor.isInvincible) return false //the level editor's invincible checkbox
        if (m.canRewindDamage(dmg)) {
            const steps = Math.floor(Math.min(299, 150 * m.energy)) //150 * m.energy
            simulation.inGameConsole(`<span class='color-var'>m</span>.rewind(${steps})`)
            m.rewind(steps)
            return false
        }
        if (typeof window !== "undefined" && window.ngonTechClasses && typeof window.ngonTechClasses.onBeforeTakeDamage === "function") {
            const adjusted = window.ngonTechClasses.onBeforeTakeDamage(dmg, isDefense, source);
            if (adjusted === false || adjusted <= 0) return false;
            if (Number.isFinite(adjusted)) dmg = adjusted;
        }
        m.lastHarmCycle = m.cycle
        if (tech.isDroneOnDamage && b.shotCount() < 180) { //chance to build a drone on damage from tech
            const len = Math.min((dmg - 0.045 * Math.random()) * 95, 65) / tech.droneEnergyReduction * (tech.isEnergyHealth ? 0.5 : 1)
            for (let i = 0; i < len; i++) {
                if (Math.random() < 0.5) b.drone({
                    x: m.pos.x + 30 * Math.cos(m.angle) + 100 * (Math.random() - 0.5),
                    y: m.pos.y + 30 * Math.sin(m.angle) + 100 * (Math.random() - 0.5)
                }) //spawn drone
            }
            m.fieldUpgrades[4].endoThermic(Math.min(5 * dmg, 1))
        }
        if (tech.isEnergyHealth) {
            if (isDefense) {
                dmg *= Math.pow(m.defense(), 0.6) //if you change this, search for this code and adjust it everywhere (like paradigm shift)
                dmg = Math.min(dmg, 0.49 * m.maxHealth)
            }
            m._bypassEnergyCostMult = true;
            try { m.energy -= dmg; } finally { m._bypassEnergyCostMult = false; } //scale damage with heal reduction difficulty
            simulation.dmgNumbers({ x: m.pos.x, y: m.pos.y - 13 }, Math.ceil(100 * dmg).toFixed(0), "rgba(0, 255, 255,", 1000 * Math.max(Math.min(0.07, dmg), 0.03), true)

            if (tech.isEnergyNoAmmo && m.energy < 0.33) {
                for (let i = 0; i < tech.tech.length; i++) {
                    if (tech.tech[i].name === "non-renewables") {
                        powerUps.ejectTech(i)
                        break
                    }
                }
            }
            if (tech.crouchAmmoCount && m.energy < 0.33) {
                for (let i = 0; i < tech.tech.length; i++) {
                    if (tech.tech[i].name === "desublimated ammunition") {
                        powerUps.ejectTech(i)
                        break
                    }
                }
            }

            if (m.energy < 0 || isNaN(m.energy)) { //taking deadly damage
                if (tech.isDeathAvoid && powerUps.research.count && !tech.isDeathAvoidedThisLevel) {

                    tech.isDeathAvoidedThisLevel = true
                    powerUps.research.changeRerolls(-1)
                    simulation.inGameConsole(`<span class='color-var'>m</span>.<span class='color-r' data-help='research'>research</span><span class='color-symbol'>--</span><br>${powerUps.research.count}`)
                    powerUps.spawnDelay("heal", 16, 8);//(type, count, delay = 2, location = m.pos) {
                    m.energy = m.maxEnergy + 0.1
                    if (m.immuneCycle < m.cycle + 300) m.immuneCycle = m.cycle + 300 //disable this.immuneCycle bonus seconds
                    simulation.wipe = function () { //set wipe to have trails
                        ctx.fillStyle = "rgba(255,255,255,0.03)";
                        ctx.fillRect(0, 0, canvas.width, canvas.height);
                    }
                    setTimeout(function () {
                        simulation.wipe = function () { //set wipe to normal
                            ctx.clearRect(0, 0, canvas.width, canvas.height);
                        }
                    }, 3000);

                } else { //death
                    m.health = 0;
                    m._bypassEnergyCostMult = true;
                    try { m.energy = 0; } finally { m._bypassEnergyCostMult = false; }
                    m.death();
                }
                return true;
            }
        } else {
            if (isDefense) {
                dmg *= m.defense()
                dmg = Math.min(dmg, 0.4 * m.maxHealth)
            }
            m.health -= dmg;
            simulation.dmgNumbers({ x: m.pos.x, y: m.pos.y - 13 }, Math.ceil(100 * dmg).toFixed(0), "rgba(255, 255, 255,", 1000 * Math.max(Math.min(0.07, dmg), 0.03), true)


            if (tech.isEnergyNoAmmo && m.health < 0.33) {
                for (let i = 0; i < tech.tech.length; i++) {
                    if (tech.tech[i].name === "non-renewables") {
                        powerUps.ejectTech(i)
                        break
                    }
                }
            }
            if (tech.crouchAmmoCount && m.health < 0.33) {
                for (let i = 0; i < tech.tech.length; i++) {
                    if (tech.tech[i].name === "desublimated ammunition") {
                        powerUps.ejectTech(i)
                        break
                    }
                }
            }
            if (m.health < 0 || isNaN(m.health)) {
                if (tech.isDeathAvoid && powerUps.research.count > 0 && !tech.isDeathAvoidedThisLevel) { //&& Math.random() < 0.5

                    m.health = 0.01
                    tech.isDeathAvoidedThisLevel = true
                    powerUps.research.changeRerolls(-1)
                    simulation.inGameConsole(`<span class='color-var'>m</span>.<span class='color-r' data-help='research'>research</span><span class='color-symbol'>--</span><br>${powerUps.research.count}`)
                    setTimeout(function () {
                        powerUps.spawnDelay("heal", 16, 16);//(type, count, delay = 2, location = m.pos) {
                    }, 800);
                    simulation.ephemera.push({
                        levelsCleared: level.levelsCleared,
                        do() {
                            m.timeStop(Math.random() < 0.1 ? "#00cccc55" : "#ccc")
                            if (m.health > Math.min(0.7 * m.maxHealth, 0.7) || this.levelsCleared !== level.levelsCleared) {
                                m.wakeCheck(false); //unpause time
                                simulation.removeEphemera(this);
                                simulation.wipe = function () { //set wipe to normal
                                    ctx.clearRect(0, 0, canvas.width, canvas.height);
                                }
                            }
                        },
                    });
                    simulation.wipe = function () { //set wipe to have trails
                        ctx.fillStyle = "rgba(255,255,255,0.3)";
                        ctx.fillRect(0, 0, canvas.width, canvas.height);
                    }


                } else if (tech.isNoDeath) {
                    if (tech.isDeathTech && !tech.isDeathTechTriggered) {
                        tech.isDeathTechTriggered = true
                        powerUps.spawn(player.position.x, player.position.y, "tech");
                        tech.addJunkTechToPool(0.02)
                    }
                } else {
                    m.health = 0;
                    m.displayHealth();
                    m.death();
                    return true;
                }
            }
            m.displayHealth();
            document.getElementById("dmg").style.transition = "opacity 0s";
            document.getElementById("dmg").style.opacity = 0.1 + Math.min(0.6, dmg * 4);
        }
        if (dmg > 0.03) {
            m.lastHit = dmg;
            if (dmg > 0.06 / m.holdingMassScale) m.drop(); //drop block if holding  // m.holdingMassScale = 0.5 for most fields
            if (m.isCloak) m.fireCDcycle = m.cycle //forced exit cloak
        }
        const normalFPS = function () {
            if (m.defaultFPSCycle < m.cycle) { //back to default values
                simulation.fpsCap = simulation.fpsCapDefault
                simulation.fpsInterval = 1000 / simulation.fpsCap;
                document.getElementById("dmg").style.transition = "opacity 1s";
                document.getElementById("dmg").style.opacity = "0";
                // canvas.style.filter = 'grayscale(0)';
            } else {
                requestAnimationFrame(normalFPS);
            }
        };

        if (m.defaultFPSCycle < m.cycle) requestAnimationFrame(normalFPS);
        if (dmg > 0.05) { // freeze game for high damage hits
            simulation.fpsCap = 4 //40 - Math.min(25, 100 * dmg)
            simulation.fpsInterval = 1000 / simulation.fpsCap;

            if (tech.isHarmFreeze) {
                for (let i = 0, len = mob.length; i < len; i++) mobs.statusSlow(mob[i], 480) //freeze all mobs
            }

            // simulation.ephemera.push({
            //     count: 120,
            //     do() {
            //         canvas.style.filter = `grayscale(${this.count / 120})`;
            //         this.count--
            //         if (this.count < 0) {
            //             simulation.removeEphemera(this)
            //         }
            //     }
            // })
            // canvas.style.filter = 'grayscale(1)';
        } else {
            simulation.fpsCap = simulation.fpsCapDefault
            simulation.fpsInterval = 1000 / simulation.fpsCap;
        }
        m.defaultFPSCycle = m.cycle
        if (level.isMobHealPlayerDamage) {
            for (let i = 0; i < mob.length; i++) {
                if (mob[i].health < 1 && mob[i].isDropPowerUp && mob[i].alive) {
                    simulation.drawList.push({
                        x: mob[i].position.x,
                        y: mob[i].position.y,
                        radius: mob[i].radius + 20,
                        color: "rgba(0,255,100,0.5)",
                        time: 10
                    });
                    mob[i].health += dmg * (simulation.difficultyOptions.isStrongerConstraints ? 10 : 5)
                    if (mob[i].health > 1) mob[i].health = 1
                }
            }
        }
        // if (tech.isSlowFPS) { // slow game 
        //     simulation.fpsCap = 30 //new fps
        //     simulation.fpsInterval = 1000 / simulation.fpsCap;
        //     //how long to wait to return to normal fps
        //     m.defaultFPSCycle = m.cycle + 20 + Math.min(90, Math.floor(200 * dmg))
        //     if (tech.isHarmFreeze) { //freeze all mobs
        //         for (let i = 0, len = mob.length; i < len; i++) {
        //             mobs.statusSlow(mob[i], 450)
        //         }
        //     }
        // } else {
        //     if (dmg > 0.05) { // freeze game for high damage hits
        //         simulation.fpsCap = 4 //40 - Math.min(25, 100 * dmg)
        //         simulation.fpsInterval = 1000 / simulation.fpsCap;
        //     } else {
        //         simulation.fpsCap = simulation.fpsCapDefault
        //         simulation.fpsInterval = 1000 / simulation.fpsCap;
        //     }
        //     m.defaultFPSCycle = m.cycle
        // }
        // if (!noTransition) {
        //   document.getElementById("health").style.transition = "width 0s ease-out"
        // } else {
        //   document.getElementById("health").style.transition = "width 1s ease-out"
        // }
        return true;
    },
    buttonCD: 0, //cool down for player buttons
    // *********************************************
    // ****** drawing player and skins *************
    // *********************************************
    drawLeg(stroke) { },
    calcLeg(cycle_offset, offset) {
        m.hip.x = 12 + offset;
        m.hip.y = 24 + offset;
        //stepSize goes to zero if Vx is zero or not on ground (make m transition cleaner)
        m.stepSize = 0.8 * m.stepSize + 0.2 * (7 * Math.sqrt(Math.min(9, Math.abs(m.Vx))) * m.onGround);
        //changes to stepSize are smoothed by adding only a percent of the new value each cycle
        const stepAngle = 0.034 * m.walk_cycle + cycle_offset;
        m.foot.x = 2.2 * m.stepSize * Math.cos(stepAngle) + offset;
        m.foot.y = offset + 1.2 * m.stepSize * Math.sin(stepAngle) + m.yOff + m.height;
        const Ymax = m.yOff + m.height;
        if (m.foot.y > Ymax) m.foot.y = Ymax;

        //calculate knee position as intersection of circle from hip and foot
        const d = Math.sqrt((m.hip.x - m.foot.x) * (m.hip.x - m.foot.x) + (m.hip.y - m.foot.y) * (m.hip.y - m.foot.y));
        const l = (m.legLength1 * m.legLength1 - m.legLength2 * m.legLength2 + d * d) / (2 * d);
        const h = Math.sqrt(m.legLength1 * m.legLength1 - l * l);
        m.knee.x = (l / d) * (m.foot.x - m.hip.x) - (h / d) * (m.foot.y - m.hip.y) + m.hip.x + offset;
        m.knee.y = (l / d) * (m.foot.y - m.hip.y) + (h / d) * (m.foot.x - m.hip.x) + m.hip.y;
    },
    draw() { },
    isAltSkin: false,
    resetSkin() {
        if (m.skin.isPolarDefense) {
            m.damageReduction /= 0.4
            m.skin.isPolarDefense = false
        }
        simulation.isAutoZoom = true;
        m.hardLandCDScale = 1
        m.yOffWhen.jump = 70
        m.yOffWhen.stand = 49
        m.yOffWhen.crouch = 22
        m.isAltSkin = false
        m.coyoteCycles = 8 + 120 * tech.isCoyote
        m.hardLanding = 130
        m.squirrelFx = 1;
        m.squirrelJump = 1;
        m.velocitySmooth = { x: 0, y: 0 }
        requestAnimationFrame(() => { m.setMovement() })
        m.color = {
            hue: 0,
            sat: 0,
            light: 100,
        }
        m.setFillColors();
        m.draw = m.skin.defaultDraw
        m.drawLeg = m.skin.defaultDrawLegs
        b.setFireCD();
    },
    skin: {
        defaultDraw() {
            ctx.fillStyle = m.fillColor;
            m.walk_cycle += m.flipLegs * m.Vx;
            ctx.save();
            const baseAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random();
            const classAlpha = (typeof window !== "undefined" && window.ngonTechClasses && typeof window.ngonTechClasses.getPlayerAlphaMult === "function") ? window.ngonTechClasses.getPlayerAlphaMult() : 1;
            ctx.globalAlpha = baseAlpha * classAlpha;
            ctx.translate(m.pos.x, m.pos.y);
            const cs = m.classSystem;
            if (cs && typeof cs.shouldHideBasePlayerDraw === "function" && cs.shouldHideBasePlayerDraw()) {
                if (typeof cs.drawBobbyFischerWallAndPose === "function") {
                    cs.drawBobbyFischerWallAndPose(false);
                }
                ctx.restore();
                m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15;
                powerUps.boost.draw();
                return;
            }
            const morphT = (cs && typeof cs.getTankTransformT === "function") ? cs.getTankTransformT() : 0;
            if (morphT > 0.01 && cs && typeof cs.drawMorphedTankPlayer === "function") {
                cs.drawMorphedTankPlayer(morphT, false);
                ctx.restore();
                m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15;
                powerUps.boost.draw();
                return;
            }
            const poseXform = (cs && typeof cs.getActionPoseTransform === "function") ? cs.getActionPoseTransform() : null;
            if (poseXform && typeof cs.drawActionLegs === "function" && poseXform.legStance && poseXform.legStance !== "default") {
                cs.drawActionLegs(poseXform);
            } else {
                m.calcLeg(Math.PI, -3);
                m.drawLeg("#4a4a4a");
                m.calcLeg(0, 0);
                m.drawLeg("#333");
            }
            ctx.save();
            if (poseXform) {
                ctx.translate(poseXform.shiftX || 0, poseXform.shiftY || 0);
                ctx.rotate(m.angle + (poseXform.torsoLean || 0));
                ctx.scale(poseXform.scaleX || 1, poseXform.scaleY || 1);
            } else {
                ctx.rotate(m.angle);
            }
            ctx.beginPath();
            ctx.arc(0, 0, 30, 0, 2 * Math.PI);
            ctx.fillStyle = m.bodyGradient
            ctx.fill();
            ctx.arc(15, 0, 4, 0, 2 * Math.PI);
            ctx.strokeStyle = "#333";
            ctx.lineWidth = 2;
            ctx.stroke();
            if (cs && typeof cs.isGojoActive === "function" && cs.isGojoActive()) {
                ctx.beginPath();
                ctx.arc(15, 0, 7.5, 0, 2 * Math.PI);
                ctx.fillStyle = "rgba(56, 189, 248, 0.34)";
                ctx.fill();
                ctx.beginPath();
                ctx.arc(15, 0, 4.2, 0, 2 * Math.PI);
                ctx.fillStyle = GOJO_CONFIG.sixEyes.eyeGlowColor;
                ctx.fill();
                ctx.beginPath();
                ctx.arc(16, -0.5, 1.8, 0, 2 * Math.PI);
                ctx.fillStyle = "#f0f9ff";
                ctx.fill();
            } else if (cs && typeof cs.isJaydenLaserActive === "function" && cs.isJaydenLaserActive()) {
                ctx.beginPath();
                ctx.arc(15, 0, 8.5, 0, 2 * Math.PI);
                ctx.fillStyle = "rgba(239, 68, 68, 0.45)";
                ctx.fill();
                ctx.beginPath();
                ctx.arc(15, 0, 4.6, 0, 2 * Math.PI);
                ctx.fillStyle = "#ef4444";
                ctx.fill();
                ctx.beginPath();
                ctx.arc(16, -0.5, 2.0, 0, 2 * Math.PI);
                ctx.fillStyle = "#fef2f2";
                ctx.fill();
            } else if (cs && typeof cs.drawGokuHeadDetails === "function" && cs.isGokuVisualActive && cs.isGokuVisualActive()) {
                cs.drawGokuHeadDetails();
            }
            ctx.restore();
            if (cs && typeof cs.drawActionArmsAndProps === "function") {
                cs.drawActionArmsAndProps(poseXform);
            }
            ctx.restore();
            m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15; //smoothly move leg height towards height goal
            powerUps.boost.draw()
        },
        defaultDrawLegs(stroke) {
            // if (simulation.mouseInGame.x > m.pos.x) {
            if (m.angle > -Math.PI / 2 && m.angle < Math.PI / 2) {
                m.flipLegs = 1;
            } else {
                m.flipLegs = -1;
            }
            ctx.save();
            ctx.scale(m.flipLegs, 1); //leg lines
            ctx.beginPath();
            ctx.moveTo(m.hip.x, m.hip.y);
            ctx.lineTo(m.knee.x, m.knee.y);
            ctx.lineTo(m.foot.x, m.foot.y);
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 5;
            ctx.stroke();

            //toe lines
            ctx.beginPath();
            ctx.moveTo(m.foot.x, m.foot.y);
            if (m.onGround) {
                ctx.lineTo(m.foot.x - 14, m.foot.y + 5);
                ctx.moveTo(m.foot.x, m.foot.y);
                ctx.lineTo(m.foot.x + 14, m.foot.y + 5);
            } else {
                ctx.lineTo(m.foot.x - 12, m.foot.y + 8);
                ctx.moveTo(m.foot.x, m.foot.y);
                ctx.lineTo(m.foot.x + 12, m.foot.y + 8);
            }
            ctx.lineWidth = 4;
            ctx.stroke();

            //hip joint
            ctx.beginPath();
            ctx.arc(m.hip.x, m.hip.y, 9, 0, 2 * Math.PI);
            //knee joint
            ctx.moveTo(m.knee.x + 5, m.knee.y);
            ctx.arc(m.knee.x, m.knee.y, 5, 0, 2 * Math.PI);
            //foot joint
            ctx.moveTo(m.foot.x + 4, m.foot.y + 1);
            ctx.arc(m.foot.x, m.foot.y + 1, 4, 0, 2 * Math.PI);
            ctx.fillStyle = m.fillColor;
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
        },
        none() {
            m.isAltSkin = true
        },
        favicon() { //used to render the favicon, not actually in game
            m.yOffWhen.jump = 70
            m.yOffWhen.stand = 49
            m.yOffWhen.crouch = 22
            m.isAltSkin = false

            m.fillColor = `hsl(${m.color.hue},${m.color.sat}%,${m.color.light}%)`
            m.fillColorDark = `hsl(${m.color.hue},${m.color.sat}%,${m.color.light - 10}%)`
            let grd = ctx.createLinearGradient(-30, 0, 30, 0);
            grd.addColorStop(0, m.fillColorDark);
            grd.addColorStop(1, m.fillColor);
            m.bodyGradient = grd

            m.draw = function () {
                ctx.fillStyle = m.fillColor;
                m.walk_cycle += m.flipLegs * m.Vx;
                ctx.save();
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                ctx.translate(m.pos.x, m.pos.y);
                // m.calcLeg(Math.PI, -3);
                // m.drawLeg("#4a4a4a");
                // m.calcLeg(0, 0);
                // m.drawLeg("#333");
                // ctx.rotate(m.angle);
                ctx.beginPath();
                ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                ctx.fillStyle = m.bodyGradient
                ctx.fill();
                ctx.arc(12, 0, 4.5, 0, 2 * Math.PI);
                ctx.strokeStyle = "#333";
                ctx.lineWidth = 4.5;
                ctx.stroke();
                ctx.restore();
                m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15; //smoothly move leg height towards height goal
                powerUps.boost.draw()
            }
        },
        egg() {
            m.isAltSkin = true
            m.yOffWhen.stand = 52
            m.yOffWhen.jump = 72
            m.squirrelJump = 1.15;
            m.setMovement()

            m.draw = function () {
                if (powerUps.boost.endCycle > simulation.cycle) {
                    //gel that acts as if the wind is blowing it when player moves
                    ctx.save();
                    ctx.translate(m.pos.x, m.pos.y);
                    m.velocitySmooth = Vector.add(Vector.mult(m.velocitySmooth, 0.8), Vector.mult(player.velocity, 0.2))
                    ctx.rotate(Math.atan2(m.velocitySmooth.y, m.velocitySmooth.x))
                    ctx.beginPath();
                    const radius = 39
                    const mag = 14 * Vector.magnitude(m.velocitySmooth) + radius
                    ctx.arc(0, 0, radius, -Math.PI / 2, Math.PI / 2);
                    ctx.bezierCurveTo(-radius, radius, -radius, 0, -mag, 0); // bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y)
                    ctx.bezierCurveTo(-radius, 0, -radius, -radius, 0, -radius);

                    // const time = (powerUps.boost.endCycle - m.cycle) / powerUps.boost.duration
                    const time = Math.min(0.5, (powerUps.boost.endCycle - simulation.cycle) / powerUps.boost.duration)

                    ctx.fillStyle = `rgba(0,0,0,${0.04 + 0.3 * time})`
                    ctx.fill()
                    // ctx.strokeStyle = "#333"
                    // ctx.lineWidth = 1
                    // ctx.stroke();
                    ctx.restore();
                }

                m.walk_cycle += m.flipLegs * m.Vx;
                ctx.save();
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                ctx.translate(m.pos.x, m.pos.y);
                m.calcLeg(Math.PI, -1.25);
                m.drawLeg("#606060");
                m.calcLeg(0, 0);
                m.drawLeg("#444");

                ctx.rotate(m.angle);
                ctx.beginPath();
                // ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                ctx.ellipse(0, 0, 0.9 * 31, 1.05 * 31, 0, 0, 2 * Math.PI);
                ctx.fillStyle = m.bodyGradient
                ctx.fill();
                // ctx.arc(15, 0, 4, 0, 2 * Math.PI);
                ctx.ellipse(15, 0, 0.8 * 4, 1.1 * 4, 0, 0, 2 * Math.PI);

                ctx.strokeStyle = "#333";
                ctx.lineWidth = 2;
                ctx.stroke();
                ctx.restore();
                m.yOff = m.yOff * 0.75 + m.yOffGoal * 0.25; //smoothly move leg height towards height goal
            }
            m.drawLeg = function (stroke) {
                if (m.angle > -Math.PI / 2 && m.angle < Math.PI / 2) {
                    m.flipLegs = 1;
                } else {
                    m.flipLegs = -1;
                }
                const hip = { x: m.hip.x - 5, y: m.hip.y + 5 }
                const sub = Vector.sub(m.knee, hip)
                const off = Vector.mult(Vector.rotate(Vector.normalise(sub), Math.PI / 2), 8)
                const kneeBraceHigh = Vector.add(hip, off)
                const kneeBraceLow = Vector.add(kneeBraceHigh, Vector.mult(sub, 0.9))
                const foot = { x: m.foot.x - 10, y: m.foot.y - 15 }
                ctx.save();
                ctx.scale(m.flipLegs, 1); //leg lines
                ctx.beginPath();
                ctx.moveTo(hip.x, hip.y);
                ctx.lineTo(m.knee.x, m.knee.y);
                ctx.lineTo(foot.x, foot.y);
                //extra upper leg brace
                ctx.moveTo(kneeBraceHigh.x, kneeBraceHigh.y);
                ctx.lineTo(kneeBraceLow.x, kneeBraceLow.y);
                ctx.lineTo(m.knee.x, m.knee.y);

                ctx.strokeStyle = stroke;
                ctx.lineWidth = 3;
                ctx.stroke();
                //foot
                ctx.beginPath();
                ctx.moveTo(foot.x, foot.y);
                ctx.quadraticCurveTo(m.foot.x - 30, m.foot.y + 12, m.foot.x + 13, m.foot.y + 3);
                ctx.lineWidth = 1.5;
                ctx.stroke();

                //hip joint
                ctx.beginPath();
                ctx.arc(m.hip.x, m.hip.y - 2, 11, 0, 2 * Math.PI);
                //knee joint
                ctx.moveTo(m.knee.x + 3, m.knee.y);
                ctx.arc(m.knee.x, m.knee.y, 3, 0, 2 * Math.PI);
                //knee brace
                // ctx.moveTo(kneeBraceHigh.x + 4, kneeBraceHigh.y);
                // ctx.arc(kneeBraceHigh.x, kneeBraceHigh.y, 4, 0, 2 * Math.PI);
                ctx.moveTo(kneeBraceLow.x + 2.5, kneeBraceLow.y);
                ctx.arc(kneeBraceLow.x, kneeBraceLow.y, 2.5, 0, 2 * Math.PI);
                //foot joint
                ctx.moveTo(foot.x + 2.5, foot.y);
                ctx.arc(foot.x, foot.y, 2.5, 0, 2 * Math.PI);
                ctx.fillStyle = "#f6f6f6"//m.fillColor;
                ctx.fill();
                ctx.lineWidth = 1;
                // ctx.strokeStyle = "#333"
                ctx.stroke();
                ctx.restore();
            }
        },
        mech() {
            m.isAltSkin = true
            m.yOffWhen.stand = 52
            m.yOffWhen.jump = 72
            m.coyoteCycles = 12 //+ 120 * tech.isCoyote
            m.hardLandCDScale = 0.5
            m.hardLanding = 250
            m.squirrelFx = 1.4;
            // m.squirrelJump = 1.17;
            m.setMovement()

            m.ledgeCoyote = 0
            let wasGrabbing = false
            m.draw = function () {
                const ledgeJump = function (xForce) {
                    if (input.up &&
                        m.buttonCD_jump + 20 < m.cycle &&
                        !m.onGround
                    ) {
                        m.buttonCD_jump = m.cycle; //can't jump again until 20 cycles pass
                        player.force.y = -1.1 * m.jumpForce; //player jump force
                        //if head is clear don't do xForce
                        if (Matter.Query.rayAny(map, { x: m.pos.x - sensorWidth, y: m.pos.y - 25 }, { x: m.pos.x + sensorWidth, y: m.pos.y - 25 })) {
                            player.force.x = xForce * m.jumpForce; //player jump force
                        }
                        Matter.Body.setVelocity(player, { x: 0, y: 0 });//zero player y-velocity for consistent jumps
                        m.yOffGoal = m.yOffWhen.jump;
                    }
                }

                const sensorWidth = 25
                // if (input.right) {
                //     // console.log(Matter.Query.collides(player, [...map, ...body]))
                //     console.log(Matter.Query.ray([...map, ...body], { x: m.pos.x + sensorWidth, y: m.pos.y + 50 }, { x: m.pos.x + sensorWidth, y: m.pos.y + 95 }))
                //     ctx.beginPath()
                //     ctx.moveTo(m.pos.x + sensorWidth, m.pos.y + 50);
                //     ctx.lineTo(m.pos.x + sensorWidth, m.pos.y + 95);
                //     ctx.strokeStyle = "red";
                //     ctx.lineWidth = 3;
                //     ctx.stroke();
                // }
                // [...map, ...body]
                // console.log(player.velocity.y)
                if (input.left &&
                    !m.onGround &&
                    player.velocity.y > -10 &&
                    m.cycle > m.lastOnGroundCycle + 10 &&
                    m.buttonCD_jump + 20 < m.cycle &&
                    Matter.Query.rayAny(map, { x: m.pos.x - sensorWidth, y: m.pos.y + 50 }, { x: m.pos.x - sensorWidth, y: m.pos.y + 95 })
                ) {
                    m.ledgeCoyote = -20
                    Matter.Body.setVelocity(player, {
                        x: 0,
                        y: 0.65 * player.velocity.y
                    });
                    player.force.y -= player.mass * simulation.g; //undo gravity to prevent slipping
                    m.yOffGoal = m.yOffWhen.stand;
                    ledgeJump(0.4)
                } else if (input.right &&
                    !m.onGround &&
                    player.velocity.y > -10 &&
                    m.cycle > m.lastOnGroundCycle + 10 &&
                    m.buttonCD_jump + 20 < m.cycle &&
                    Matter.Query.rayAny(map, { x: m.pos.x + sensorWidth, y: m.pos.y + 50 }, { x: m.pos.x + sensorWidth, y: m.pos.y + 95 })
                ) {
                    m.ledgeCoyote = 20
                    Matter.Body.setVelocity(player, { x: 0, y: 0.65 * player.velocity.y });
                    player.force.y -= player.mass * simulation.g; //undo gravity to prevent slipping
                    m.yOffGoal = m.yOffWhen.stand;
                    ledgeJump(-0.4)
                } else if (m.ledgeCoyote > 0) {
                    m.ledgeCoyote--
                    ledgeJump(-0.8)
                    if (!m.onGround) m.yOffGoal = m.yOffWhen.jump;
                } else if (m.ledgeCoyote < 0) {
                    m.ledgeCoyote++
                    ledgeJump(0.8)
                    if (!m.onGround) m.yOffGoal = m.yOffWhen.jump;
                }


                m.walk_cycle += m.flipLegs * m.Vx;
                ctx.save();
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                ctx.translate(m.pos.x, m.pos.y);
                m.calcLeg(Math.PI, -1.25);
                m.drawLeg("#606060");
                m.calcLeg(0, 0);
                m.drawLeg("#444");

                ctx.rotate(m.angle);
                ctx.beginPath();
                ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                ctx.fillStyle = m.bodyGradient
                ctx.fill();
                ctx.arc(15, 0, 4, 0, 2 * Math.PI);
                ctx.strokeStyle = "#333";
                ctx.lineWidth = 2;
                ctx.stroke();
                ctx.restore();
                m.yOff = m.yOff * 0.75 + m.yOffGoal * 0.25; //smoothly move leg height towards height goal

                if (powerUps.boost.endCycle > simulation.cycle) {
                    //gel that acts as if the wind is blowing it when player moves
                    ctx.save();
                    ctx.translate(m.pos.x, m.pos.y);
                    m.velocitySmooth = Vector.add(Vector.mult(m.velocitySmooth, 0.95), Vector.mult(player.velocity, 0.05))
                    ctx.rotate(Math.atan2(m.velocitySmooth.y, m.velocitySmooth.x))
                    ctx.beginPath();
                    const radius = 39
                    const mag = 17 * Vector.magnitude(m.velocitySmooth) + radius
                    ctx.arc(0, 0, radius, -Math.PI / 2, Math.PI / 2);
                    ctx.bezierCurveTo(-radius, radius, -radius, 0, -mag, 0); // bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y)
                    ctx.bezierCurveTo(-radius, 0, -radius, -radius, 0, -radius);
                    const time = Math.min(0.8, (powerUps.boost.endCycle - simulation.cycle) / powerUps.boost.duration)
                    const c = Math.ceil(240 + 15 * Math.random())
                    ctx.fillStyle = `rgba(${c},${c},${c},${time})`
                    ctx.fill()
                    // ctx.strokeStyle = "#333"
                    // ctx.lineWidth = 1
                    // ctx.stroke();
                    ctx.restore();
                }

                if (tech.isGrabEnergy && m.ledgeCoyote !== 0) {
                    m.addEnergy(0.0068 * level.isReducedRegen * tech.isGrabEnergy)
                    if (!(simulation.cycle % 12)) simulation.energyGenGraphic()
                }
                if ((m.ledgeCoyote !== 0) !== wasGrabbing) { //pseudoelasticity fire rate changes while wall grabbing
                    wasGrabbing = !wasGrabbing
                    if (tech.isGrabFireRate) b.setFireCD()
                }
            }
            m.drawLeg = function (stroke) {
                if (m.angle > -Math.PI / 2 && m.angle < Math.PI / 2) {
                    m.flipLegs = 1;
                } else {
                    m.flipLegs = -1;
                }
                const hip = { x: m.hip.x - 5, y: m.hip.y + 5 }
                const sub = Vector.sub(m.knee, hip)
                const off = Vector.mult(Vector.rotate(Vector.normalise(sub), Math.PI / 2), 8)
                const kneeBraceHigh = Vector.add(hip, off)
                const kneeBraceLow = Vector.add(kneeBraceHigh, Vector.mult(sub, 0.9))
                const foot = { x: m.foot.x - 10, y: m.foot.y - 15 }
                ctx.save();
                ctx.scale(m.flipLegs, 1); //leg lines
                ctx.beginPath();
                ctx.moveTo(hip.x, hip.y);
                ctx.lineTo(m.knee.x, m.knee.y);
                ctx.lineTo(foot.x, foot.y);
                //extra upper leg brace
                ctx.moveTo(kneeBraceHigh.x, kneeBraceHigh.y);
                ctx.lineTo(kneeBraceLow.x, kneeBraceLow.y);
                ctx.lineTo(m.knee.x, m.knee.y);

                ctx.strokeStyle = stroke;
                ctx.lineWidth = 3;
                ctx.stroke();
                //foot
                ctx.beginPath();
                ctx.moveTo(foot.x, foot.y);
                ctx.quadraticCurveTo(m.foot.x - 30, m.foot.y + 12, m.foot.x + 13, m.foot.y + 3);
                // m.lastOnGroundCycle + m.coyoteCycles > m.cycle

                ctx.lineWidth = 1.5
                ctx.stroke();
                if (tech.isGrabFireRate && m.ledgeCoyote !== 0) {
                    ctx.lineWidth = 14
                    ctx.strokeStyle = "rgba(50, 0, 100, 0.2)"
                    ctx.stroke()
                }
                // if (m.coyoteCycles > 30 && !m.onGround) {
                //     ctx.lineWidth = 0.2 * Math.max(0, Math.min(3 * (m.cycle - m.lastOnGroundCycle), Math.min(120, m.lastOnGroundCycle + m.coyoteCycles - m.cycle)))
                //     ctx.strokeStyle = "rgba(255, 255, 0, 0.3)"
                //     ctx.stroke()
                // }
                //hip joint
                ctx.beginPath();
                ctx.arc(m.hip.x, m.hip.y - 1, 11, 0, 2 * Math.PI);
                //knee joint
                ctx.moveTo(m.knee.x + 3, m.knee.y);
                ctx.arc(m.knee.x, m.knee.y, 3, 0, 2 * Math.PI);
                //knee brace
                // ctx.moveTo(kneeBraceHigh.x + 4, kneeBraceHigh.y);
                // ctx.arc(kneeBraceHigh.x, kneeBraceHigh.y, 4, 0, 2 * Math.PI);
                ctx.moveTo(kneeBraceLow.x + 2.5, kneeBraceLow.y);
                ctx.arc(kneeBraceLow.x, kneeBraceLow.y, 2.5, 0, 2 * Math.PI);
                //foot joint
                ctx.moveTo(foot.x + 2.5, foot.y);
                ctx.arc(foot.x, foot.y, 2.5, 0, 2 * Math.PI);
                ctx.fillStyle = m.fillColor;
                ctx.fill();
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.restore();
            }
        },
        isPolarDefense: false,
        updatePolarDefense() {
            const isActive = !!(tech.isHyperpolarisation && tech.isDamageCooldown && m.lastKillCycle + tech.isDamageCooldownTime > m.cycle)
            if (isActive !== m.skin.isPolarDefense) {
                if (isActive) {
                    m.damageReduction *= 0.4
                } else {
                    m.damageReduction /= 0.4
                }
                m.skin.isPolarDefense = isActive
            }
        },
        polar() {
            m.isAltSkin = true
            // m.setFillColors();
            m.fillColor = `hsl(${m.color.hue},${m.color.sat}%,${m.color.light}%)`
            m.fillColorDark = `hsl(${m.color.hue},${m.color.sat}%,${m.color.light - 35}%)`
            let grd = ctx.createLinearGradient(-30, 0, 30, 0);
            grd.addColorStop(0, m.fillColorDark);
            grd.addColorStop(0.7, m.fillColor);
            // grd.addColorStop(1, m.fillColor);
            m.bodyGradient = grd

            m.draw = function () {
                ctx.fillStyle = m.fillColor;
                m.walk_cycle += m.flipLegs * m.Vx;
                ctx.save();
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                ctx.translate(m.pos.x, m.pos.y);
                m.calcLeg(Math.PI, -3);

                const diff = (m.lastKillCycle - m.cycle + tech.isDamageCooldownTime) / tech.isDamageCooldownTime
                const color = diff < 0 ? "#fff" : "#aaa"
                const hue = 220 + 20 * Math.sin(0.01 * m.cycle)
                const colorInverse = diff < 0 ? `hsl(${hue}, 80%, 40%)` : "#fff"
                m.drawLeg(color, colorInverse);
                m.calcLeg(0, 0);
                m.drawLeg(color, colorInverse);

                ctx.rotate(m.angle);
                ctx.beginPath();
                ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                ctx.fillStyle = color
                ctx.fill();

                ctx.beginPath();
                ctx.moveTo(15, 0)
                ctx.lineTo(28, 0)
                ctx.strokeStyle = colorInverse;
                ctx.lineWidth = 4;
                ctx.stroke();
                ctx.restore();

                ctx.beginPath();
                ctx.ellipse(m.pos.x, m.pos.y, 24, 18, 3.14 * Math.random(), 0, 2 * Math.PI)
                ctx.fillStyle = diff < 0 ? `hsl(${hue}, 80%, 40%)` : `rgba(255,255,255,${Math.min(Math.max(0, diff + 0.3), 1)})`
                ctx.fill();

                m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15; //smoothly move leg height towards height goal
                powerUps.boost.draw()
            }
            m.drawLeg = function (stroke, circles) {
                // if (simulation.mouseInGame.x > m.pos.x) {
                if (m.angle > -Math.PI / 2 && m.angle < Math.PI / 2) {
                    m.flipLegs = 1;
                } else {
                    m.flipLegs = -1;
                }
                ctx.save();
                ctx.scale(m.flipLegs, 1); //leg lines
                ctx.beginPath();
                ctx.moveTo(m.hip.x, m.hip.y);
                ctx.lineTo(m.knee.x, m.knee.y);
                ctx.lineTo(m.foot.x, m.foot.y);
                ctx.strokeStyle = stroke;
                ctx.lineWidth = 5;
                ctx.stroke();

                //toe lines
                ctx.beginPath();
                ctx.moveTo(m.foot.x, m.foot.y);
                if (m.onGround) {
                    ctx.lineTo(m.foot.x - 15, m.foot.y + 5);
                    ctx.moveTo(m.foot.x, m.foot.y);
                    ctx.lineTo(m.foot.x + 15, m.foot.y + 5);
                } else {
                    ctx.lineTo(m.foot.x - 13, m.foot.y + 8);
                    ctx.moveTo(m.foot.x, m.foot.y);
                    ctx.lineTo(m.foot.x + 13, m.foot.y + 8);
                }
                ctx.lineWidth = 3;
                ctx.stroke();

                //hip joint
                ctx.beginPath();
                ctx.arc(m.hip.x, m.hip.y, 11, 0, 2 * Math.PI);
                //knee joint
                ctx.moveTo(m.knee.x + 5, m.knee.y);
                ctx.arc(m.knee.x, m.knee.y, 5, 0, 2 * Math.PI);
                //foot joint
                ctx.moveTo(m.foot.x + 5, m.foot.y);
                ctx.arc(m.foot.x, m.foot.y, 5, 0, 2 * Math.PI);
                ctx.fillStyle = circles;
                ctx.fill();
                // ctx.lineWidth = 2;
                // ctx.stroke();
                ctx.restore();
            }
        },
        setPlayerScale(scale) { //resize the player's body without changing its mass
            const mass = player.mass
            Matter.Body.scale(player, scale / player.scale, scale / player.scale);
            Matter.Body.setMass(player, mass);
            Matter.Body.setInertia(player, Infinity);
            player.scale = scale
        },
        floorDrop: 0, //how far scale invariance lowered two floor contact vertices (at scale 2) so the player walks over bumps
        resetScale() { //back to normal size, undoing the floor vertex change
            if (player.scale === 1 && m.skin.floorDrop === 0) return
            m.skin.setPlayerScale(2) //the vertex change is done at scale 2
            playerBody.vertices[6].y += m.skin.floorDrop
            playerBody.vertices[3].y += m.skin.floorDrop
            m.skin.floorDrop = 0
            m.skin.setPlayerScale(1)
            if (m.fieldMode !== 3) m.holdingMassScale = 0.5
        },
        scaleInvariance() { //press down to switch between small and big, bijection makes big 3x size instead of 2x
            m.skin.resetScale()
            m.isAltSkin = true
            //tall and wide: room needed to grow, headRoom and floorRoom: distance from the ceiling or floor that shifts the player before growing
            const size = tech.isBijection ?
                { big: 3, move: 1.06, tall: 300, wide: 120, headRoom: 70, floorRoom: 140, floorShift: 150, lift: 40 } :
                { big: 2, move: 1.05, tall: 200, wide: 100, headRoom: 50, floorRoom: 100, floorShift: 100, lift: 20 }
            m.skin.setPlayerScale(2)
            //increase angle of the floor connection to allow smoothly walking over bumps
            playerBody.vertices[6].y -= 20
            playerBody.vertices[3].y -= 20
            m.skin.floorDrop = 20
            //different scales can sometimes have trouble with jumps so it's a bit faster and higher jumping
            m.squirrelJump = size.move;
            m.squirrelFx = size.move;
            m.setMovement()

            const setSize = (scale) => {
                m.skin.setPlayerScale(scale)
                if (m.fieldMode !== 3) { //big players can hold heavy blocks
                    m.holdingMassScale = scale > 1 ? 0.01 : 0.5
                    if (m.isHolding) m.definePlayerMass(m.holdingMass(m.holdingTarget))
                }
            }
            setSize(tech.isBijection ? 0.5 : size.big) //scale invariance starts big, bijection starts small
            let isDownHeld = false //switch once per press of down
            m.draw = function () {
                if (!isDownHeld && input.down && !simulation.paused && !simulation.isChoosing) {
                    isDownHeld = true
                    if (player.scale > 1) {
                        setSize(0.5)
                    } else {
                        //find the distance to the left, right, up, down before hitting a wall
                        const up = player.position.y - (vertexCollision(player.position, { x: player.position.x, y: player.position.y - size.tall }, [map, body]).y ?? (player.position.y - size.tall))
                        const down = (vertexCollision(player.position, { x: player.position.x, y: player.position.y + size.tall }, [map, body]).y ?? (player.position.y + size.tall)) - player.position.y
                        const left = player.position.x - (vertexCollision(player.position, { x: player.position.x - size.wide, y: player.position.y }, [map, body]).x ?? (player.position.x - size.wide))
                        const right = (vertexCollision(player.position, { x: player.position.x + size.wide, y: player.position.y }, [map, body]).x ?? (player.position.x + size.wide)) - player.position.x
                        if (right + left >= 100 && up + down >= size.tall) { //only grow if there is room
                            //most of this left/right setPosition is to prevent clipping into walls and using that to wall jump
                            if (left < size.wide / 2) {
                                Matter.Body.setPosition(player, { x: player.position.x + size.wide / 2 - left, y: player.position.y });
                            } else if (right < size.wide / 2) {
                                Matter.Body.setPosition(player, { x: player.position.x - size.wide / 2 + right, y: player.position.y });
                            }
                            if (up < size.headRoom) Matter.Body.setPosition(player, { x: player.position.x, y: player.position.y + 100 - up });
                            if (down < size.floorRoom && up > down) {
                                Matter.Body.setPosition(player, { x: player.position.x, y: player.position.y - size.floorShift + down });
                            } else {
                                Matter.Body.setPosition(player, { x: player.position.x, y: player.position.y - size.lift });
                            }
                            requestAnimationFrame(() => { setSize(size.big) });
                        }
                    }
                }
                if (!input.down) isDownHeld = false

                ctx.fillStyle = m.fillColor;
                m.walk_cycle += m.flipLegs * m.Vx / player.scale
                ctx.save();
                ctx.translate(m.pos.x, m.pos.y);
                ctx.scale(player.scale, player.scale)
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                m.calcLeg(Math.PI, -3);
                m.drawLeg("#4a4a4a");
                m.calcLeg(0, 0);
                m.drawLeg("#333");
                ctx.rotate(m.angle);
                ctx.beginPath();
                ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                ctx.fillStyle = m.bodyGradient
                ctx.fill();
                ctx.arc(15, 0, 4, 0, 2 * Math.PI);
                ctx.strokeStyle = "#333";
                ctx.lineWidth = 2;
                ctx.stroke();
                ctx.restore();
                m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15; //smoothly move leg height towards height goal
                powerUps.boost.draw()
            }
        },
        strokeGap() {
            m.isAltSkin = true
            m.yOffWhen.stand = 52
            m.yOffWhen.jump = 72
            m.coyoteCycles = 11 + 120 * tech.isCoyote
            m.squirrelJump = 1.15;
            m.squirrelFx = 1.28;
            m.setMovement()


            m.draw = function () {

                if (powerUps.boost.endCycle > simulation.cycle) {
                    //gel that acts as if the wind is blowing it when player moves
                    ctx.save();
                    ctx.translate(m.pos.x, m.pos.y);
                    m.velocitySmooth = Vector.add(Vector.mult(m.velocitySmooth, 0.8), Vector.mult(player.velocity, 0.2))
                    ctx.rotate(Math.atan2(m.velocitySmooth.y, m.velocitySmooth.x))
                    ctx.beginPath();
                    const radius = 40
                    const mag = 9 * Vector.magnitude(m.velocitySmooth) + radius
                    ctx.arc(0, 0, radius, -Math.PI / 2, Math.PI / 2);
                    ctx.bezierCurveTo(-radius, radius, -radius, 0, -mag, 0); // bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y)
                    ctx.bezierCurveTo(-radius, 0, -radius, -radius, 0, -radius);

                    // const time = (powerUps.boost.endCycle - m.cycle) / powerUps.boost.duration
                    const time = Math.min(0.5, (powerUps.boost.endCycle - simulation.cycle) / powerUps.boost.duration)

                    // ctx.fillStyle = `rgba(255,0,200,${0.4 * time})`
                    // ctx.fill()
                    // ctx.strokeStyle = "#f09"

                    ctx.fillStyle = `rgba(255,255,255,${0.3 + time})`;
                    ctx.fill()
                    ctx.strokeStyle = "#446"
                    ctx.lineWidth = 0.2 + 4 * time
                    // ctx.lineWidth = 1
                    ctx.stroke();
                    ctx.restore();
                }

                m.walk_cycle += m.flipLegs * m.Vx;
                ctx.save();
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                ctx.translate(m.pos.x, m.pos.y);
                if (input.fire) ctx.translate((simulation.cycle % 2) * 8, 0);
                m.calcLeg(Math.PI, -1.25);
                m.drawLeg("#606080");
                m.calcLeg(0, 0);
                m.drawLeg("#446");

                if (m.coyoteCycles > 30 && !m.onGround && !(m.cycle % 6) && (m.lastOnGroundCycle + m.coyoteCycles - m.cycle) > 0) {
                    b.isoWave360Solo({ x: m.pos.x, y: m.pos.y + 145 }, 11 * Math.sqrt(tech.bulletsLastLonger))
                }


                ctx.rotate(m.angle);
                ctx.beginPath();
                ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                // ctx.arc(0, 0, 30, m.angle + 1, m.angle - 1);
                ctx.fillStyle = "#fff"//m.bodyGradient
                ctx.fill();
                ctx.beginPath();
                const arc = 0.7 + 0.17 * Math.sin(m.cycle * 0.012)
                ctx.arc(0, 0, 30, -arc, arc, true); //- Math.PI / 2
                ctx.strokeStyle = "#446";
                ctx.lineWidth = 2;
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(13, 0)
                ctx.lineTo(20, 0)
                ctx.lineWidth = 5;
                ctx.stroke();

                ctx.restore();
                m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15; //smoothly move leg height towards height goal
            }
            m.drawLeg = function (stroke) {
                // if (simulation.mouseInGame.x > m.pos.x) {
                if (m.angle > -Math.PI / 2 && m.angle < Math.PI / 2) {
                    m.flipLegs = 1;
                } else {
                    m.flipLegs = -1;
                }
                ctx.save();
                ctx.scale(m.flipLegs, 1); //leg lines
                ctx.beginPath();
                ctx.moveTo(m.hip.x, m.hip.y);
                ctx.lineTo(m.knee.x, m.knee.y);
                ctx.lineTo(m.foot.x, m.foot.y);
                ctx.strokeStyle = stroke;
                ctx.lineWidth = 5;
                ctx.stroke();

                //toe lines
                ctx.beginPath();
                ctx.moveTo(m.foot.x, m.foot.y);
                if (m.onGround) {
                    ctx.lineTo(m.foot.x - 14, m.foot.y + 5);
                    ctx.moveTo(m.foot.x, m.foot.y);
                    ctx.lineTo(m.foot.x + 14, m.foot.y + 5);
                } else {
                    ctx.lineTo(m.foot.x - 12, m.foot.y + 8);
                    ctx.moveTo(m.foot.x, m.foot.y);
                    ctx.lineTo(m.foot.x + 12, m.foot.y + 8);
                }
                ctx.lineWidth = 4;
                ctx.stroke();
                //hip joint
                ctx.beginPath();
                ctx.arc(m.hip.x, m.hip.y, 8, 0, 2 * Math.PI);
                //knee joint
                ctx.moveTo(m.knee.x + 4, m.knee.y);
                ctx.arc(m.knee.x, m.knee.y, 4, 0, 2 * Math.PI);
                //foot joint
                ctx.moveTo(m.foot.x + 4, m.foot.y + 1);
                ctx.arc(m.foot.x, m.foot.y + 1, 4, 0, 2 * Math.PI);
                ctx.fillStyle = m.fillColor;
                ctx.fill();
                ctx.lineWidth = 2;
                ctx.stroke();
                ctx.restore();
            }
        },
        eigenstate() {
            m.isAltSkin = true

            m.eigen = {
                count: 0,
                state: 0,
                totalStates: 2, //total number of different states
                isAlive: [],
                deathCount: 0,
                health: [],
                energy: [],
                save(state) {
                    m.eigen.health[state] = m.health
                    m.eigen.energy[state] = m.energy
                },
                reset(isResetStats = true) {//runs at the start of a new level, and when you get this tech the first time
                    if (m.eigen.isAlive[m.eigen.state === 0 ? 1 : 0]) {
                        if (isResetStats) {
                            m.eigen.health = []
                            m.eigen.energy = []
                            for (let i = 0; i < m.eigen.totalStates; i++) {
                                m.eigen.health.push(m.health)
                                m.eigen.energy.push(m.energy)
                            }
                        }
                        m.eigen.makeBlock()
                        //add block to player holding
                        //&& !(m.holdingTarget || m.holdingTarget === m.eigen.block)
                        if (m.fieldMode !== 9 && m.fieldMode !== 8) {  //not wormhole field
                            m.holdingTarget = m.eigen.block
                            m.isHolding = true;
                            m.holdingTarget.collisionFilter.category = 0;
                            m.holdingTarget.collisionFilter.mask = 0;
                            m.definePlayerMass(m.holdingMass(m.holdingTarget))
                        }
                    }
                },
                block: null,
                clear() {
                    window.removeEventListener("keydown", this.keyListener);
                    if (this.block) {
                        if (m.holdingTarget === this.block) m.drop()
                        Composite.remove(engine.world, this.block)
                        const index = body.indexOf(this.block)
                        if (index !== -1) body.splice(index, 1)
                        this.block = null
                    }
                },
                makeBlock() {
                    body[body.length] = Matter.Bodies.polygon(m.pos.x, m.pos.y, 0, 30, {
                        friction: 0.9,
                        frictionStatic: 1,
                        frictionAir: 0.001,
                        // density: 0.0001,
                        restitution: 0.4,
                        collisionFilter: {
                            category: cat.body,
                            mask: cat.player | cat.map | cat.body | cat.bullet | cat.mob | cat.mobBullet
                        },
                        classType: "body",
                        isInvulnerable: true,
                    });
                    m.eigen.block = body[body.length - 1]
                    Composite.add(engine.world, m.eigen.block); //add to world  
                },
                swap() {
                    //record current state so you can return to it
                    m.eigen.save(m.eigen.state);

                    //check for the first alive state and swap to it (repeat for each state)
                    for (let i = 0; i < m.eigen.isAlive.length; i++) {
                        m.eigen.state++
                        if (m.eigen.state >= m.eigen.totalStates) m.eigen.state = 0
                        if (m.eigen.isAlive[m.eigen.state]) {
                            ctx.beginPath();
                            // Matter.Body.setPosition(player, m.eigen.block.position);// Matter.Body.setPosition(player, m.eigen.position[m.eigen.state]);
                            simulation.ephemera.push({
                                from: { x: m.pos.x, y: m.pos.y + 40 },
                                to: m.pos,
                                // to: { x: m.eigen.block.position.x, y: m.eigen.block.position.y },
                                count: 4, //cycles before it self removes
                                do() {
                                    this.count--
                                    if (this.count < 0) simulation.removeEphemera(this)
                                    ctx.beginPath();
                                    ctx.moveTo(this.from.x, this.from.y);
                                    ctx.lineTo(this.to.x, this.to.y);
                                    ctx.lineWidth = 60;
                                    ctx.strokeStyle = 'rgba(160,160,160,0.3)'
                                    ctx.stroke();
                                },
                            })
                            simulation.translatePlayerAndCamera({ x: m.eigen.block.position.x, y: m.eigen.block.position.y - 30 })

                            const v = {
                                x: player.velocity.x,
                                y: player.velocity.y
                            }
                            Matter.Body.setVelocity(player, m.eigen.block.velocity);
                            m.health = m.eigen.health[m.eigen.state]
                            if (m.health > m.maxHealth) m.health = m.maxHealth
                            m.displayHealth();
                            m.energy = m.eigen.energy[m.eigen.state]
                            const immune = 10
                            if (m.immuneCycle < m.cycle + immune) m.immuneCycle = m.cycle + immune; //player is immune to damage for 10 cycles

                            if (m.eigen.block && m.eigen.block.position.x) {
                                Composite.remove(engine.world, m.eigen.block)
                                body.splice(body.indexOf(m.eigen.block), 1)
                                // console.log(m.eigen.block.position)
                            }

                            if (m.holdingTarget === m.eigen.block) {
                                m.eigen.makeBlock()
                                m.holdingTarget = m.eigen.block
                                m.isHolding = true;
                            } else {
                                if (m.holdingTarget) m.drop();
                                m.eigen.makeBlock()
                                Matter.Body.setVelocity(m.eigen.block, v);
                            }
                            break
                        } else {
                            m.eigen.state++
                            if (m.eigen.state >= m.eigen.totalStates) m.eigen.state = 0
                        }
                    }
                },
                drawBlock(state) {
                    if (m.eigen.isAlive[state] && m.eigen.block) {
                        ctx.fillStyle = m.fillColor;
                        ctx.save();
                        ctx.translate(m.eigen.block.position.x, m.eigen.block.position.y);
                        ctx.rotate(m.eigen.block.angle)
                        ctx.beginPath();
                        ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                        ctx.fillStyle = 'rgb(160,160,160)'//ctx.fillStyle = m.bodyGradient
                        ctx.fill();
                        ctx.strokeStyle = `#000` //#333
                        ctx.lineWidth = 2;
                        ctx.stroke();

                        if (m.eigen.state === 1) {
                            m.eigen.draw0eye()
                        } else {
                            m.eigen.draw1eye()
                        }
                        ctx.restore();
                        //draw energy bar
                        const range = 60
                        const yOff = m.eigen.block.position.y - 50
                        const height = 10
                        const energy = m.eigen.energy[m.eigen.state === 1 ? 0 : 1]
                        if (energy > m.maxEnergy) { //not sure why 0.05 and not this:  m.fieldRegen * level.isReducedRegen
                            const width = range * (Math.log(energy + 1 - m.maxEnergy) + m.maxEnergy)
                            const xOff = m.eigen.block.position.x - width / 2
                            ctx.fillStyle = m.fieldMeterColor;
                            ctx.fillRect(xOff, yOff, width, height);//range = 60, m.radius = 30 (1/2*60)
                        } else {
                            const xOff = m.eigen.block.position.x - range * m.maxEnergy / 2
                            ctx.fillStyle = "rgba(0, 0, 0, 0.2)";
                            ctx.fillRect(xOff, yOff, range * m.maxEnergy, height);
                            ctx.fillStyle = m.fieldMeterColor; //background
                            ctx.fillRect(xOff, yOff, range * energy, height);
                        }
                        //health bar
                        if (!level.isHideHealth) {
                            const health = m.eigen.health[m.eigen.state === 1 ? 0 : 1]
                            const xOff = m.eigen.block.position.x - range * m.maxHealth / 2
                            ctx.fillStyle = "rgba(0, 0, 0, 0.2)";
                            ctx.fillRect(xOff, yOff - 15, range * m.maxHealth, height);
                            ctx.fillStyle = "rgb(9, 245, 166)"; //background
                            ctx.fillRect(xOff, yOff - 15, range * health, height);
                        }

                        //fire 360 wave from eigen block
                        if (tech.isNormalMode && m.eigen.count > 0) {
                            if (!(simulation.cycle % 60)) {
                                b.isoWave360Solo(m.eigen.block.position, 48 * Math.sqrt(tech.bulletsLastLonger))
                                b.isoWave360Solo(m.pos, 48 * Math.sqrt(tech.bulletsLastLonger))
                            }
                        }
                    }
                },
                draw0eye() {
                    ctx.beginPath();
                    ctx.arc(18, 0, 7, 0, 2 * Math.PI);
                    ctx.fillStyle = '#fff'
                    ctx.fill()
                    ctx.strokeStyle = "#000";
                    ctx.lineWidth = 1.5;
                    ctx.stroke();
                },
                draw1eye() {
                    ctx.beginPath();
                    ctx.moveTo(23, 0);
                    ctx.lineTo(9, 0);

                    ctx.lineWidth = 8;
                    ctx.strokeStyle = "#000";
                    ctx.stroke();

                    ctx.lineWidth = 5;
                    ctx.strokeStyle = "#fff";
                    ctx.stroke();
                },
                draw() {
                    m.walk_cycle += m.flipLegs * m.Vx;
                    ctx.save();
                    ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                    ctx.translate(m.pos.x, m.pos.y);
                    m.calcLeg(Math.PI, -3);
                    ctx.fillStyle = 'rgb(160,160,160)'
                    m.eigen.drawLeg("#222");
                    m.calcLeg(0, 0);
                    m.eigen.drawLeg("#000");

                    //check if close to other state
                    const range = 900
                    if (Vector.magnitude(Vector.sub(m.pos, m.eigen.block.position)) < range) {
                        if (m.eigen.count < 61) m.eigen.count += 2
                    } else {
                        m.eigen.count--
                        if (m.eigen.count < 0) {
                            m.eigen.count = 0
                        }
                    }
                    if (m.eigen.count > 0) {
                        const t = m.cycle * 0.0373// 0.06
                        const maxNodes = 4
                        const nodes = 2 + maxNodes - Math.floor(t / Math.PI) % maxNodes
                        // if(!(m.cycle % 60))
                        // const nodes = Math.floor(3 + 4 * Math.random())
                        const amplitude = (nodes === 1 ? 0 : 6 * Math.sin(t))
                        if (localSettings.isHideHUD) {
                            ctx.beginPath();
                            ctx.arc(0, 0, 40 * player.scale, 0, 2 * Math.PI);
                            ctx.strokeStyle = "rgba(169, 0, 81, 0.63)";//"rgba(0,0,0,0.7)";//"rgba(255,255,255,0.7)";//"rgba(255,0,100,0.7)";
                            ctx.lineWidth = 10
                            ctx.stroke();
                        } else {
                            this.drawSine(36 * m.eigen.count / 62, amplitude, nodes);
                        }
                    }

                    ctx.rotate(m.angle);
                    ctx.beginPath();
                    ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                    ctx.fillStyle = 'rgb(160,160,160)'
                    ctx.fill();
                    ctx.strokeStyle = "#000";
                    ctx.lineWidth = 1.5;
                    ctx.stroke();

                    if (m.eigen.state === 0) {
                        m.eigen.draw0eye()
                    } else {
                        m.eigen.draw1eye()
                    }

                    ctx.restore();
                    m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15; //smoothly move leg height towards height goal
                    powerUps.boost.draw()
                    // if (tech.isEntanglement && !m.isHolding && input.down && input.field) {
                    //     //cap velocity
                    //     const unit = Vector.normalise(Vector.sub(m.pos, m.eigen.block.position))
                    //     Matter.Body.setVelocity(m.eigen.block, Vector.mult(unit, 20));
                    //     m.holdingTarget = m.eigen.block
                    //     m.pickUp();
                    // }
                },
                drawLeg(stroke) {
                    // if (simulation.mouseInGame.x > m.pos.x) {
                    if (m.angle > -Math.PI / 2 && m.angle < Math.PI / 2) {
                        m.flipLegs = 1;
                    } else {
                        m.flipLegs = -1;
                    }
                    ctx.save();
                    ctx.scale(m.flipLegs, 1); //leg lines
                    ctx.beginPath();
                    ctx.moveTo(m.hip.x, m.hip.y);
                    ctx.lineTo(m.knee.x, m.knee.y);
                    ctx.lineTo(m.foot.x, m.foot.y);
                    ctx.strokeStyle = stroke;
                    ctx.lineWidth = 3;
                    ctx.stroke();

                    //toe lines
                    ctx.beginPath();
                    if (m.onGround) {
                        ctx.moveTo(m.foot.x, m.foot.y + 2);
                        ctx.lineTo(m.foot.x - 13, m.foot.y + 5);
                        ctx.moveTo(m.foot.x, m.foot.y + 2);
                        ctx.lineTo(m.foot.x + 13, m.foot.y + 5);
                    } else {
                        ctx.moveTo(m.foot.x, m.foot.y);
                        ctx.lineTo(m.foot.x - 12, m.foot.y + 8);
                        ctx.moveTo(m.foot.x, m.foot.y);
                        ctx.lineTo(m.foot.x + 12, m.foot.y + 8);
                    }
                    ctx.lineWidth = 2.5;
                    ctx.stroke();

                    //hip joint
                    ctx.beginPath();
                    ctx.arc(m.hip.x, m.hip.y, 7, 0, 2 * Math.PI);
                    //knee joint
                    ctx.moveTo(m.knee.x + 3.5, m.knee.y);
                    ctx.arc(m.knee.x, m.knee.y, 3.5, 0, 2 * Math.PI);
                    //foot joint
                    ctx.moveTo(m.foot.x + 3, m.foot.y + 1);
                    ctx.arc(m.foot.x, m.foot.y + 1, 3, 0, 2 * Math.PI);
                    ctx.fill();
                    ctx.lineWidth = 1.5;
                    ctx.stroke();
                    ctx.restore();
                },
                drawSine(radius, amplitude, cycles) {
                    // if (cycles < 3) radius *= 0.5
                    // console.log(amplitude, cycles)
                    const segments = cycles * 2; // One segment per half-cycle (peak to trough)
                    const angleStep = (Math.PI * 2) / segments;

                    // The "Magic Constant" for circular approximation is ~0.55228.
                    // We scale this based on the angle of our segments.
                    const tangentFactor = (4 / 3) * Math.tan(angleStep / 4);

                    ctx.beginPath();
                    ctx.rotate(m.cycle * 0.001)
                    for (let i = 0; i <= segments; i++) {
                        const angle = i * angleStep;
                        // Alternate between adding and subtracting amplitude
                        const currR = radius + (i % 2 === 0 ? -amplitude : amplitude);

                        const x = currR * Math.cos(angle);
                        const y = currR * Math.sin(angle);

                        if (i === 0) {
                            ctx.moveTo(x, y);
                        } else {
                            // Previous point data
                            const prevAngle = (i - 1) * angleStep;
                            const prevR = radius + ((i - 1) % 2 === 0 ? -amplitude : amplitude);
                            const prevX = prevR * Math.cos(prevAngle);
                            const prevY = prevR * Math.sin(prevAngle);

                            // Control Point 1 (outgoing from previous anchor)
                            // We move perpendicular to the radius at the previous point
                            const cp1x = prevX - (prevR * Math.sin(prevAngle) * tangentFactor);
                            const cp1y = prevY + (prevR * Math.cos(prevAngle) * tangentFactor);

                            // Control Point 2 (incoming to current anchor)
                            // We move perpendicular to the radius at the current point
                            const cp2x = x + (currR * Math.sin(angle) * tangentFactor);
                            const cp2y = y - (currR * Math.cos(angle) * tangentFactor);

                            ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y);
                        }
                    }
                    // ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                    ctx.fillStyle = `rgba(255,50,140,1)`// `rgb(70,70,70)`//`rgba(255,50,140,0.3)`
                    ctx.fill();
                    ctx.strokeStyle = "#000"//`rgba(255,50,140,1)`//
                    ctx.lineWidth = 1.5
                    ctx.stroke();

                    ctx.rotate(-m.cycle * 0.001)
                },
                keyLog: [null, null, null],
                keyLogCycle: [0, 0, 0],
                keyListener(event) {
                    if (event.repeat || simulation.paused) return; //prevent holding button down

                    const sub = m.cycle - m.eigen.keyLogCycle[m.eigen.keyLogCycle.length - 1]
                    // console.log(sub, m.eigen.keyLogCycle)
                    if (sub < 35 || m.eigen.keyLogCycle[m.eigen.keyLogCycle.length - 1] === 0) {
                        m.eigen.keyLogCycle.shift() //remove first element
                        m.eigen.keyLogCycle.push(m.cycle) //add new key to end
                        m.eigen.keyLog.shift() //remove first element
                        m.eigen.keyLog.push(event.code) //add new key to end
                    } else {
                        m.eigen.keyLog = [null, null, event.code]
                        m.eigen.keyLogCycle = [0, 0, m.cycle]
                    }

                    const patternA = ["ArrowDown", "ArrowDown", "ArrowDown"]
                    const patternB = [input.key.down, input.key.down, input.key.down]
                    const arraysEqual = (a, b) => a.length === b.length && a.every((val, i) => val === b[i]);
                    if (arraysEqual(m.eigen.keyLog, patternA) || arraysEqual(m.eigen.keyLog, patternB)) {
                        m.eigen.keyLog = [null, null, null]
                        m.eigen.keyLogCycle = [0, 0, 0]
                        m.eigen.swap()
                    }
                }
            }

            window.addEventListener("keydown", m.eigen.keyListener);

            m.drop()
            m.eigen.isAlive = []
            for (let i = 0; i < m.eigen.totalStates; i++) m.eigen.isAlive.push(true)
            m.eigen.reset();

            m.draw = function () {
                //draw next state
                let nextState = m.eigen.state + 1
                if (nextState >= m.eigen.totalStates) nextState = 0
                m.eigen.drawBlock(nextState)
                m.eigen.draw()
            }
        },
        energy() {
            m.isAltSkin = true
            m.squirrelFx = 1.22;
            m.squirrelJump = 1.1;
            m.setMovement()

            m.color = {
                hue: 184,
                sat: 100,
                light: 85,
            }
            m.setFillColors();
            m.draw = function () {
                if (powerUps.boost.endCycle > simulation.cycle) {
                    //gel that acts as if the wind is blowing it when player moves
                    ctx.save();
                    ctx.translate(m.pos.x, m.pos.y);
                    m.velocitySmooth = Vector.add(Vector.mult(m.velocitySmooth, 0.8), Vector.mult(player.velocity, 0.2))
                    ctx.rotate(Math.atan2(m.velocitySmooth.y, m.velocitySmooth.x))
                    ctx.beginPath();
                    const radius = 40
                    const mag = 10 * Vector.magnitude(m.velocitySmooth) + radius
                    ctx.arc(0, 0, radius, -Math.PI / 2, Math.PI / 2);
                    ctx.bezierCurveTo(-radius, radius, -radius, 0, -mag, 0); // bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y)
                    ctx.bezierCurveTo(-radius, 0, -radius, -radius, 0, -radius);

                    // const time = (powerUps.boost.endCycle - m.cycle) / powerUps.boost.duration
                    const time = Math.min(0.5, (powerUps.boost.endCycle - simulation.cycle) / powerUps.boost.duration)

                    ctx.fillStyle = `hsla(184,100%,70%,${0.1 + 1.5 * time})`
                    ctx.fill()
                    ctx.strokeStyle = "#035"//"hsl(184,100%,70%)"
                    ctx.lineWidth = 0.2 + 3 * time
                    ctx.stroke();
                    ctx.restore();
                }

                ctx.fillStyle = m.fillColor;
                m.walk_cycle += m.flipLegs * m.Vx;
                ctx.save();
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                ctx.translate(m.pos.x, m.pos.y);
                // ctx.translate(m.pos.x, m.pos.y);
                // if (m.immuneCycle < m.cycle) {
                //     ctx.translate(m.pos.x, m.pos.y);
                // } else {
                //     ctx.translate(m.pos.x + (simulation.cycle % 2 ? -3 : 3), m.pos.y);
                // }
                m.calcLeg(Math.PI, -3);
                m.drawLeg("#456");
                m.calcLeg(0, 0);
                m.drawLeg("#345");
                ctx.rotate(m.angle);
                ctx.beginPath();
                ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                ctx.strokeStyle = "rgba(0,255,255,0.25)";
                ctx.lineWidth = 15;
                ctx.stroke();
                ctx.fillStyle = 'hsl(184,100%,85%)' //m.fillColor; //"#9ff" //m.bodyGradient
                ctx.fill();

                ctx.beginPath();
                ctx.arc(17, 0, 5.5, 0, 2 * Math.PI);
                ctx.fillStyle = "#357"
                ctx.fill();
                ctx.restore();

                m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15; //smoothly move leg height towards height goal
            }
            m.drawLeg = function (stroke) {
                // if (simulation.mouseInGame.x > m.pos.x) {
                if (m.angle > -Math.PI / 2 && m.angle < Math.PI / 2) {
                    m.flipLegs = 1;
                } else {
                    m.flipLegs = -1;
                }
                ctx.save();
                ctx.scale(m.flipLegs, 1); //leg lines
                ctx.beginPath();
                ctx.moveTo(m.hip.x, m.hip.y);
                ctx.lineTo(m.knee.x, m.knee.y);
                ctx.lineTo(m.foot.x, m.foot.y);
                ctx.strokeStyle = stroke;
                ctx.lineWidth = 5;
                ctx.stroke();

                //toe lines
                ctx.beginPath();
                ctx.moveTo(m.foot.x, m.foot.y);
                if (m.onGround) {
                    ctx.lineTo(m.foot.x - 15, m.foot.y + 5);
                    ctx.moveTo(m.foot.x, m.foot.y);
                    ctx.lineTo(m.foot.x + 15, m.foot.y + 5);
                } else {
                    ctx.lineTo(m.foot.x - 13, m.foot.y + 8);
                    ctx.moveTo(m.foot.x, m.foot.y);
                    ctx.lineTo(m.foot.x + 13, m.foot.y + 8);
                }
                ctx.lineWidth = 3;
                ctx.stroke();

                //hip joint
                ctx.beginPath();
                ctx.arc(m.hip.x, m.hip.y, 10, 0, 2 * Math.PI);
                //knee joint
                ctx.moveTo(m.knee.x + 6, m.knee.y);
                ctx.arc(m.knee.x, m.knee.y, 6, 0, 2 * Math.PI);
                //foot joint
                ctx.moveTo(m.foot.x + 5, m.foot.y);
                ctx.arc(m.foot.x, m.foot.y + 1, 5, 0, 2 * Math.PI);
                ctx.strokeStyle = "rgba(0,255,255,0.25)";
                ctx.lineWidth = 6;
                ctx.stroke();
                ctx.fillStyle = m.fillColor;
                ctx.fill();
                ctx.restore();
            }
        },
        tungsten() {
            m.hardLandCDScale = 2
            m.hardLanding = 60
            // m.coyoteCycles = 0
            m.isAltSkin = true
            m.color = {
                hue: 210,
                sat: 5,
                light: 75,
            }
            // m.setFillColors();
            m.fillColor = `hsl(${m.color.hue},${m.color.sat}%,${m.color.light}%)`
            m.fillColorDark = `hsl(${m.color.hue},${m.color.sat}%,${m.color.light - 50}%)`
            const grd = ctx.createLinearGradient(-30, -5, 30, 10);
            grd.addColorStop(0, `#e0e0e0`);
            grd.addColorStop(0.3, `#bbb`);
            grd.addColorStop(0.4, `#b3b3b3`);
            grd.addColorStop(0.5, `#c5c5c5`);
            grd.addColorStop(0.65, `#bbb`);
            grd.addColorStop(0.7, `#b3b3b3`);
            grd.addColorStop(0.75, `#bbb`);
            grd.addColorStop(1, `#e0e0e0`);
            // const grdRad = ctx.createRadialGradient(0, 0, 0, 0, 0, 30);
            // grdRad.addColorStop(0, `rgba(0,0,0,0.3)`);
            // grdRad.addColorStop(0.5, `rgba(210,210,210,0)`);
            m.bodyGradient = grd

            m.draw = function () {
                ctx.fillStyle = m.fillColor;
                m.walk_cycle += m.flipLegs * m.Vx;
                ctx.save();
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                ctx.translate(m.pos.x, m.pos.y);
                m.calcLeg(4.2, -3);
                m.drawLeg("#888");
                m.calcLeg(2.1, -1);
                m.drawLeg("#666");
                m.calcLeg(0, 1);
                m.drawLeg("#444");
                ctx.rotate(m.angle);

                const size = 33
                ctx.beginPath();
                ctx.lineTo(size * 1, size * 0)
                ctx.lineTo(size * 0.5, size * 0.866)
                ctx.lineTo(size * -0.5, size * 0.866)
                ctx.lineTo(size * -1, size * 0)
                ctx.lineTo(size * -0.5, size * -0.866)
                ctx.lineTo(size * 0.5, size * -0.866)
                ctx.lineTo(size * 1, size * 0)
                ctx.lineTo(size * 0.5, size * 0)
                ctx.fillStyle = m.bodyGradient
                ctx.fill();
                ctx.strokeStyle = "#333";
                ctx.lineWidth = 1.5;
                ctx.stroke();

                ctx.beginPath();
                ctx.arc(15, 0, 3, 0, 2 * Math.PI);
                ctx.fillStyle = "#333"
                ctx.fill();

                ctx.restore();
                m.yOff = m.yOff * 0.9 + m.yOffGoal * 0.1; //smoothly move leg height towards height goal
                powerUps.boost.draw()
            }
            m.drawLeg = function (stroke) {
                // if (simulation.mouseInGame.x > m.pos.x) {
                if (m.angle > -Math.PI / 2 && m.angle < Math.PI / 2) {
                    m.flipLegs = 1;
                } else {
                    m.flipLegs = -1;
                }
                ctx.save();
                ctx.scale(m.flipLegs, 1); //leg lines
                ctx.beginPath();
                ctx.moveTo(m.hip.x, m.hip.y);
                ctx.lineTo(m.knee.x, m.knee.y);
                ctx.lineTo(m.foot.x, m.foot.y);
                ctx.strokeStyle = stroke;
                ctx.lineWidth = 4;
                ctx.stroke();

                //toe lines
                ctx.beginPath();
                ctx.moveTo(m.foot.x, m.foot.y - 1);
                ctx.lineTo(m.foot.x - 15, m.foot.y + 5);
                ctx.lineTo(m.foot.x + 15, m.foot.y + 5);
                ctx.lineTo(m.foot.x, m.foot.y - 1);
                ctx.lineWidth = 4;
                ctx.stroke();

                //hip joint
                ctx.beginPath();
                ctx.arc(m.hip.x, m.hip.y - 4, 12, 0, 2 * Math.PI);
                //knee joint
                ctx.moveTo(m.knee.x + 4, m.knee.y);
                ctx.arc(m.knee.x, m.knee.y, 4, 0, 2 * Math.PI);
                //foot joint
                ctx.moveTo(m.foot.x + 4, m.foot.y);
                ctx.arc(m.foot.x, m.foot.y, 4, 0, 2 * Math.PI);
                ctx.fillStyle = m.fillColor;
                ctx.fill();
                ctx.lineWidth = 1;
                ctx.strokeStyle = "#222"
                ctx.stroke();
                ctx.restore();
            }

        },
        anodize() {
            m.isAltSkin = true
            m.color = {
                hue: 210,
                sat: 14,
                light: 65,
            }
            m.fillColor = `hsl(${m.color.hue},${m.color.sat}%,${m.color.light}%)`
            m.fillColorDark = `hsl(${m.color.hue},${m.color.sat}%,${m.color.light - 50}%)`
            const grd = ctx.createRadialGradient(16, 0, 0, 0, 0, 40);
            grd.addColorStop(0, `#c78034`);
            grd.addColorStop(0.04, `#bd5235`);
            grd.addColorStop(0.08, `#ab554d`);
            grd.addColorStop(0.12, `#8f5d8f`);
            grd.addColorStop(0.16, `#4352ab`);
            grd.addColorStop(0.2, `#2058b3`);
            grd.addColorStop(0.24, `#1a6fc4`);
            grd.addColorStop(0.28, `#1b85cf`);
            grd.addColorStop(0.32, `#2d9bd7`);
            grd.addColorStop(0.4, `#d2d7b4`);
            grd.addColorStop(0.44, `#e1cd87`);
            grd.addColorStop(0.48, `#f0b955`);
            grd.addColorStop(0.52, `#ffa050`);
            grd.addColorStop(0.56, `#ff8269`);
            grd.addColorStop(0.6, `#f5697d`);
            grd.addColorStop(0.64, `#e65aaf`);
            grd.addColorStop(0.68, `#d732d7`);
            grd.addColorStop(0.72, `#c846e6`);
            grd.addColorStop(0.76, `#c850fa`);
            grd.addColorStop(0.8, `#878cf0`);
            grd.addColorStop(0.84, `#37beeb`);
            grd.addColorStop(0.88, `#00d2be`);
            grd.addColorStop(0.92, `#00e19b`);
            grd.addColorStop(0.96, `#19f5aa`);
            grd.addColorStop(1, `#aaf5af`);
            m.bodyGradient = grd

            m.draw = function () {
                if (powerUps.boost.endCycle > simulation.cycle) {
                    //gel that acts as if the wind is blowing it when player moves
                    ctx.save();
                    ctx.translate(m.pos.x, m.pos.y);
                    m.velocitySmooth = Vector.add(Vector.mult(m.velocitySmooth, 0.8), Vector.mult(player.velocity, 0.2))
                    ctx.rotate(Math.atan2(m.velocitySmooth.y, m.velocitySmooth.x))
                    ctx.beginPath();
                    const radius = 40
                    const mag = 12 * Vector.magnitude(m.velocitySmooth) + radius
                    ctx.arc(0, 0, radius, -Math.PI / 2, Math.PI / 2);
                    ctx.bezierCurveTo(-radius, radius, -radius, 0, -mag, 0); // bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y)
                    ctx.bezierCurveTo(-radius, 0, -radius, -radius, 0, -radius);
                    // const time = (powerUps.boost.endCycle - m.cycle) / powerUps.boost.duration
                    const time = Math.min(0.5, (powerUps.boost.endCycle - simulation.cycle) / powerUps.boost.duration)

                    ctx.fillStyle = `hsla(${simulation.cycle},100%,70%,${0.1 + 2 * time})`
                    ctx.fill()
                    ctx.restore();
                }

                ctx.fillStyle = m.fillColor;
                m.walk_cycle += m.flipLegs * m.Vx;
                ctx.save();
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                ctx.translate(m.pos.x, m.pos.y);
                m.calcLeg(Math.PI, -3);
                m.drawLeg("#4a4a5a");
                m.calcLeg(0, 0);
                m.drawLeg("#445");
                ctx.rotate(m.angle);
                ctx.beginPath();
                ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                ctx.fillStyle = m.bodyGradient
                ctx.fill();
                // ctx.arc(15, 0, 4, 0, 2 * Math.PI);
                ctx.strokeStyle = "#222";
                ctx.lineWidth = 2;
                // ctx.stroke();
                ctx.restore();
                m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15; //smoothly move leg height towards height goal
            }
            m.drawLeg = function (stroke) {
                // if (simulation.mouseInGame.x > m.pos.x) {
                if (m.angle > -Math.PI / 2 && m.angle < Math.PI / 2) {
                    m.flipLegs = 1;
                } else {
                    m.flipLegs = -1;
                }
                ctx.save();
                ctx.scale(m.flipLegs, 1); //leg lines
                ctx.beginPath();
                ctx.moveTo(m.hip.x, m.hip.y);
                ctx.lineTo(m.knee.x, m.knee.y);
                ctx.lineTo(m.foot.x, m.foot.y);
                ctx.strokeStyle = stroke;
                ctx.lineWidth = 5;
                ctx.stroke();

                //toe lines
                ctx.beginPath();
                ctx.moveTo(m.foot.x, m.foot.y);
                if (m.onGround) {
                    ctx.lineTo(m.foot.x - 15, m.foot.y + 5);
                    ctx.moveTo(m.foot.x, m.foot.y);
                    ctx.lineTo(m.foot.x + 15, m.foot.y + 5);
                } else {
                    ctx.lineTo(m.foot.x - 13, m.foot.y + 8);
                    ctx.moveTo(m.foot.x, m.foot.y);
                    ctx.lineTo(m.foot.x + 13, m.foot.y + 8);
                }
                ctx.lineWidth = 4;
                ctx.stroke();

                //hip joint
                ctx.beginPath();
                ctx.arc(m.hip.x, m.hip.y, 9, 0, 2 * Math.PI);
                ctx.fillStyle = "#222";
                ctx.fill();
                //knee joint
                ctx.beginPath();
                ctx.arc(m.knee.x, m.knee.y, 5, 0, 2 * Math.PI);
                ctx.fill();
                //foot joint
                ctx.beginPath();
                ctx.arc(m.foot.x, m.foot.y, 4, 0, 2 * Math.PI);
                ctx.fill();
                ctx.restore();
            }
        },
        dilate() {
            m.isAltSkin = true
            simulation.isAutoZoom = false;
            m.squirrelFx = 1.28;
            m.setMovement()

            m.draw = function () {
                const amplitude = 8 + 4 * Math.sin(m.cycle * 0.01)
                ctx.fillStyle = m.fillColor;
                m.walk_cycle += m.flipLegs * m.Vx;
                ctx.save();
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                ctx.translate(m.pos.x, m.pos.y);
                m.calcLeg(Math.PI, -3);
                m.drawLeg("#456");
                m.calcLeg(0, 0);
                m.drawLeg("#345");
                ctx.rotate(m.angle);
                ctx.beginPath();
                ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                ctx.fillStyle = m.bodyGradient
                ctx.fill();
                ctx.strokeStyle = "#345";
                ctx.lineWidth = 2;
                ctx.arc(12, 0, amplitude, 0, 2 * Math.PI); //big eye
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(12, 0, amplitude, 0, 2 * Math.PI); //big eye
                // ctx.fillStyle = `hsl(0,0%,${50+50*Math.sin(m.cycle * 0.0075+Math.PI)}%)` //`hsl(${150+50*Math.sin(m.cycle * 0.0075)},100%,50%)`
                // ctx.fill();
                ctx.stroke();
                ctx.restore();
                m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15; //smoothly move leg height towards height goal

                if (powerUps.boost.endCycle > simulation.cycle) {
                    //gel that acts as if the wind is blowing it when player moves
                    ctx.save();
                    ctx.translate(m.pos.x, m.pos.y);
                    m.velocitySmooth = Vector.add(Vector.mult(m.velocitySmooth, 0.8), Vector.mult(player.velocity, 0.2))
                    ctx.rotate(Math.atan2(m.velocitySmooth.y, m.velocitySmooth.x))
                    ctx.beginPath();
                    const radius = 39
                    const mag = 6 * Vector.magnitude(m.velocitySmooth) + radius
                    ctx.arc(0, 0, radius, -Math.PI / 2, Math.PI / 2);
                    ctx.bezierCurveTo(-radius, radius, -radius, 0, -mag, 0); // bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y)
                    ctx.bezierCurveTo(-radius, 0, -radius, -radius, 0, -radius);
                    // ctx.fillStyle = `hsla(${simulation.cycle * 0.5},100%,70%,0.4)`
                    // ctx.fill()
                    ctx.strokeStyle = "#345"
                    // const time = (powerUps.boost.endCycle - m.cycle) / powerUps.boost.duration
                    const time = Math.min(0.5, (powerUps.boost.endCycle - simulation.cycle) / powerUps.boost.duration)

                    ctx.lineWidth = 0.2 + 4 * time
                    ctx.stroke();
                    ctx.restore();
                }

                //zoom camera in and out
                simulation.setZoom(1800 + 500 * Math.sin(m.cycle * 0.01))
            }
        },
        dilate2() {
            m.isAltSkin = true
            m.squirrelFx = 1.28;
            m.setMovement()

            m.draw = function () {
                const amplitude = Math.sin(m.cycle * 0.01)

                ctx.fillStyle = m.fillColor;
                m.walk_cycle += m.flipLegs * m.Vx;
                ctx.save();
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                ctx.translate(m.pos.x, m.pos.y);
                m.calcLeg(Math.PI, -3);
                m.drawLeg("#456");
                m.calcLeg(0, 0);
                m.drawLeg("#345");
                ctx.rotate(m.angle);
                ctx.beginPath();
                ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                ctx.fillStyle = m.bodyGradient
                ctx.fill();
                ctx.strokeStyle = "#345";
                ctx.lineWidth = 3 + 3 * Math.sin(m.cycle * 0.01 + Math.PI);
                ctx.stroke();
                // ctx.arc(12, 0, 8 + 4 * amplitude, 0, 2 * Math.PI); //big eye
                ctx.beginPath();
                ctx.arc(12, 0, 8 + 4 * amplitude, 0, 2 * Math.PI); //big eye
                ctx.fillStyle = "#345"
                // ctx.fillStyle = //`hsl(0,0%,${50+50*Math.sin(m.cycle * 0.0075+Math.PI)}%)` //`hsl(${150+50*Math.sin(m.cycle * 0.0075)},100%,50%)`
                // ctx.fillStyle = `hsl(${150 + 100 * amplitude},100%,50%)`
                ctx.fill();
                // ctx.stroke();
                ctx.restore();
                m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15; //smoothly move leg height towards height goal

                if (powerUps.boost.endCycle > simulation.cycle) {
                    //gel that acts as if the wind is blowing it when player moves
                    ctx.save();
                    ctx.translate(m.pos.x, m.pos.y);
                    m.velocitySmooth = Vector.add(Vector.mult(m.velocitySmooth, 0.8), Vector.mult(player.velocity, 0.2))
                    ctx.rotate(Math.atan2(m.velocitySmooth.y, m.velocitySmooth.x))
                    ctx.beginPath();
                    const radius = 39
                    const mag = 6 * Vector.magnitude(m.velocitySmooth) + radius
                    ctx.arc(0, 0, radius, -Math.PI / 2, Math.PI / 2);
                    ctx.bezierCurveTo(-radius, radius, -radius, 0, -mag, 0); // bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y)
                    ctx.bezierCurveTo(-radius, 0, -radius, -radius, 0, -radius);
                    // ctx.fillStyle = `hsla(${simulation.cycle * 0.5},100%,70%,0.4)`
                    // ctx.fill()
                    const time = Math.min(0.5, (powerUps.boost.endCycle - simulation.cycle) / powerUps.boost.duration)

                    ctx.strokeStyle = "#345"
                    ctx.lineWidth = 0.2 + 7 * time
                    // ctx.lineWidth = (4 + 3 * Math.sin(m.cycle * 0.01 + Math.PI)) * time;
                    ctx.stroke();
                    ctx.restore();
                }

                simulation.setZoom(1800 + 500 * amplitude)
            }
            m.drawLeg = function (stroke) {
                // if (simulation.mouseInGame.x > m.pos.x) {
                if (m.angle > -Math.PI / 2 && m.angle < Math.PI / 2) {
                    m.flipLegs = 1;
                } else {
                    m.flipLegs = -1;
                }
                ctx.save();
                ctx.scale(m.flipLegs, 1); //leg lines
                ctx.beginPath();
                ctx.moveTo(m.hip.x, m.hip.y);
                ctx.lineTo(m.knee.x, m.knee.y);
                ctx.lineTo(m.foot.x, m.foot.y);
                ctx.strokeStyle = stroke;
                ctx.lineWidth = 6 + 2 * Math.sin(m.cycle * 0.01 + Math.PI);
                ctx.stroke();

                //toe lines
                ctx.beginPath();
                ctx.moveTo(m.foot.x, m.foot.y);
                if (m.onGround) {
                    ctx.lineTo(m.foot.x - 15, m.foot.y + 5);
                    ctx.moveTo(m.foot.x, m.foot.y);
                    ctx.lineTo(m.foot.x + 15, m.foot.y + 5);
                } else {
                    ctx.lineTo(m.foot.x - 13, m.foot.y + 8);
                    ctx.moveTo(m.foot.x, m.foot.y);
                    ctx.lineTo(m.foot.x + 13, m.foot.y + 8);
                }
                ctx.lineWidth = 4;
                ctx.stroke();

                //hip joint
                ctx.beginPath();
                ctx.arc(m.hip.x, m.hip.y, 11, 0, 2 * Math.PI);
                //knee joint
                ctx.moveTo(m.knee.x + 7, m.knee.y);
                ctx.arc(m.knee.x, m.knee.y, 7, 0, 2 * Math.PI);
                //foot joint
                ctx.moveTo(m.foot.x + 6, m.foot.y);
                ctx.arc(m.foot.x, m.foot.y, 6, 0, 2 * Math.PI);
                ctx.fillStyle = "#345";
                ctx.fill();
                ctx.lineWidth = 3 + 3 * Math.sin(m.cycle * 0.01 + Math.PI);
                ctx.stroke();
                ctx.restore();
            }
        },
        CPT() {
            m.isAltSkin = true

            m.fillColor = `hsl(${m.color.hue},${m.color.sat}%,${m.color.light}%)`
            m.fillColorDark = `hsl(${m.color.hue},${m.color.sat}%,${m.color.light - 35}%)`
            let grd = ctx.createLinearGradient(-20, 0, 15, 0);
            grd.addColorStop(0, m.fillColorDark);
            grd.addColorStop(1, m.fillColor);
            // grd.addColorStop(1, m.fillColor);
            m.bodyGradient = grd
            m.draw = function () {
                ctx.fillStyle = m.fillColor;
                m.walk_cycle += m.flipLegs * m.Vx;
                ctx.save();
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                ctx.translate(m.pos.x, m.pos.y);
                m.calcLeg(Math.PI, -3);
                m.drawLeg("#eee");
                m.calcLeg(0, 0);
                m.drawLeg("#fff");

                ctx.rotate(0.024 * simulation.cycle);
                ctx.beginPath();
                ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                ctx.fillStyle = m.energy > 0.85 * Math.min(1, m.maxEnergy) ? m.bodyGradient : "#fff"
                ctx.fill();
                ctx.restore();

                ctx.beginPath();
                ctx.arc(m.pos.x + 15 * Math.cos(m.angle), m.pos.y + 15 * Math.sin(m.angle), 5, 0, 2 * Math.PI);
                ctx.fillStyle = "#000"
                ctx.fill();
                m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15; //smoothly move leg height towards height goal
                powerUps.boost.draw()
            }
            m.drawLeg = function (stroke) {
                // if (simulation.mouseInGame.x > m.pos.x) {
                if (m.angle > -Math.PI / 2 && m.angle < Math.PI / 2) {
                    m.flipLegs = 1;
                } else {
                    m.flipLegs = -1;
                }
                ctx.save();
                ctx.scale(m.flipLegs, 1); //leg lines
                ctx.beginPath();
                ctx.moveTo(m.hip.x, m.hip.y);
                ctx.lineTo(m.knee.x, m.knee.y);
                ctx.lineTo(m.foot.x, m.foot.y);
                ctx.strokeStyle = stroke;
                ctx.lineWidth = 5;
                ctx.stroke();

                //toe lines
                ctx.beginPath();
                ctx.moveTo(m.foot.x, m.foot.y);
                if (m.onGround) {
                    ctx.lineTo(m.foot.x - 15, m.foot.y + 5);
                    ctx.moveTo(m.foot.x, m.foot.y);
                    ctx.lineTo(m.foot.x + 15, m.foot.y + 5);
                } else {
                    ctx.lineTo(m.foot.x - 13, m.foot.y + 8);
                    ctx.moveTo(m.foot.x, m.foot.y);
                    ctx.lineTo(m.foot.x + 13, m.foot.y + 8);
                }
                ctx.lineWidth = 3;
                ctx.stroke();

                //hip joint
                ctx.beginPath();
                ctx.arc(m.hip.x, m.hip.y, 11, 0, 2 * Math.PI);
                //knee joint
                ctx.moveTo(m.knee.x + 5, m.knee.y);
                ctx.arc(m.knee.x, m.knee.y, 5, 0, 2 * Math.PI);
                //foot joint
                ctx.moveTo(m.foot.x + 5, m.foot.y);
                ctx.arc(m.foot.x, m.foot.y, 5, 0, 2 * Math.PI);
                ctx.fillStyle = "#000";
                ctx.fill();
                // ctx.lineWidth = 2;
                // ctx.stroke();
                ctx.restore();
            }
        },
        verlet() {
            m.isAltSkin = true
            m.draw = function () {
                ctx.fillStyle = m.fillColor;
                m.walk_cycle += m.flipLegs * m.Vx;
                ctx.save();
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                ctx.translate(m.pos.x, m.pos.y);
                m.calcLeg(Math.PI, -2);
                m.drawLeg("#4a4a4a");
                m.calcLeg(0, 0);
                m.drawLeg("#333");

                ctx.beginPath();
                ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                ctx.fillStyle = m.bodyGradient
                ctx.fill();
                const rate = 0.09
                ctx.strokeStyle = "#000";
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.arc(0, 0, rate * (simulation.cycle + 0) % 30, 0, 2 * Math.PI);
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(0, 0, rate * (simulation.cycle + 15 / rate) % 30, 0, 2 * Math.PI);
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                ctx.stroke();

                ctx.globalCompositeOperation = "difference";
                ctx.rotate(m.angle);
                ctx.beginPath();
                ctx.arc(21, 0, 8, 0, 2 * Math.PI);
                ctx.fillStyle = input.fire ? "#0ff" : input.field ? "#d30" : `#fff`
                ctx.fill();
                ctx.restore();

                m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15; //smoothly move leg height towards height goal
                powerUps.boost.draw()
            }
            m.drawLeg = function (stroke) {
                // if (simulation.mouseInGame.x > m.pos.x) {
                if (m.angle > -Math.PI / 2 && m.angle < Math.PI / 2) {
                    m.flipLegs = 1;
                } else {
                    m.flipLegs = -1;
                }
                ctx.save();
                ctx.scale(m.flipLegs, 1); //leg lines
                ctx.beginPath();
                ctx.moveTo(m.hip.x, m.hip.y);
                ctx.lineTo(m.knee.x, m.knee.y);
                ctx.lineTo(m.foot.x, m.foot.y);
                ctx.strokeStyle = stroke;
                ctx.lineWidth = 1;
                ctx.stroke();

                //toe lines
                ctx.beginPath();
                ctx.moveTo(m.foot.x, m.foot.y);
                const footDrop = m.onGround ? 5 : 10
                ctx.lineTo(m.foot.x - 15, m.foot.y + footDrop);
                ctx.moveTo(m.foot.x, m.foot.y);
                ctx.lineTo(m.foot.x + 15, m.foot.y + footDrop);
                ctx.lineWidth = 1;
                ctx.stroke();

                //hip joint
                ctx.beginPath();
                ctx.arc(m.hip.x, m.hip.y, 9, 0, 2 * Math.PI);
                //knee joint
                ctx.moveTo(m.knee.x + 5, m.knee.y);
                ctx.arc(m.knee.x, m.knee.y, 3, 0, 2 * Math.PI);
                //foot joint
                ctx.moveTo(m.foot.x + 5, m.foot.y);
                ctx.arc(m.foot.x, m.foot.y, 4, 0, 2 * Math.PI);
                ctx.fillStyle = "#000";
                ctx.fill();
                // ctx.lineWidth = 2;
                // ctx.stroke();
                ctx.restore();
            }
        },
        stubs() {
            m.isAltSkin = true
            m.draw = function () {
                ctx.fillStyle = m.fillColor;
                m.walk_cycle += m.flipLegs * m.Vx;
                ctx.save();
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                ctx.translate(m.pos.x, m.pos.y);
                m.calcLeg(Math.PI, -3);
                m.drawLeg("#555");
                m.calcLeg(0, 0);
                m.drawLeg("#333");
                ctx.rotate(m.angle);
                ctx.beginPath();
                ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                ctx.fillStyle = m.bodyGradient
                ctx.fill();
                ctx.arc(15, 0, 4, 0, 2 * Math.PI);
                ctx.strokeStyle = "#333";
                ctx.lineWidth = 2;
                ctx.stroke();
                ctx.restore();
                m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15; //smoothly move leg height towards height goal
                powerUps.boost.draw()
            }
            m.drawLeg = function (stroke) {
                // if (simulation.mouseInGame.x > m.pos.x) {
                if (m.angle > -Math.PI / 2 && m.angle < Math.PI / 2) {
                    m.flipLegs = 1;
                } else {
                    m.flipLegs = -1;
                }
                ctx.save();
                ctx.scale(m.flipLegs, 1); //leg lines
                ctx.beginPath();
                ctx.moveTo(m.hip.x, m.hip.y);
                ctx.lineTo(m.knee.x, m.knee.y);
                ctx.lineTo(m.foot.x, m.foot.y + 5);
                ctx.strokeStyle = stroke;
                ctx.lineWidth = 6;
                ctx.stroke();
                ctx.restore();
            }
        },
        Sleipnir() {
            m.isAltSkin = true
            m.draw = function () {
                ctx.fillStyle = m.fillColor;
                m.walk_cycle += m.flipLegs * m.Vx;
                ctx.save();
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                ctx.translate(m.pos.x, m.pos.y);
                for (let i = 0; i < 16; i++) {
                    m.calcLeg(Math.PI * i / 8, -3 * i / 16)
                    m.drawLeg("#444")
                }
                ctx.rotate(m.angle);
                ctx.beginPath();
                ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                ctx.fillStyle = m.bodyGradient
                ctx.fill();
                ctx.arc(15, 0, 4, 0, 2 * Math.PI);
                ctx.strokeStyle = "#333";
                ctx.lineWidth = 2;
                ctx.stroke();
                ctx.restore();
                m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15; //smoothly move leg height towards height goal
                powerUps.boost.draw()
            }
        },
        diegesis() {
            m.isAltSkin = true
            m.draw = function () {
                ctx.fillStyle = m.fillColor;
                m.walk_cycle += m.flipLegs * m.Vx;

                ctx.save();
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                ctx.translate(m.pos.x, m.pos.y);
                m.calcLeg(Math.PI, -3);
                m.drawLeg("#4a4a4a");
                m.calcLeg(0, 0);
                m.drawLeg("#333");
                ctx.rotate(m.angle - (m.fireCDcycle !== Infinity ? m.flipLegs * 0.25 * Math.pow(Math.max(m.fireCDcycle - m.cycle, 0), 0.5) : 0));

                ctx.beginPath();
                ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                ctx.fillStyle = m.bodyGradient
                ctx.fill();
                ctx.arc(15, 0, 4, 0, 2 * Math.PI);
                ctx.strokeStyle = "#333";
                ctx.lineWidth = 2;
                ctx.stroke();
                ctx.restore();
                m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15; //smoothly move leg height towards height goal
                powerUps.boost.draw()
            }
        },
        cat() {
            m.isAltSkin = true
            m.coyoteCycles = 12
            m.draw = function () {
                ctx.fillStyle = m.fillColor;
                m.walk_cycle += m.flipLegs * m.Vx;
                ctx.save();
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                ctx.translate(m.pos.x, m.pos.y);
                m.calcLeg(Math.PI, -3);
                m.drawLeg("#4a4a4a");
                if (!(m.angle > -Math.PI / 2 && m.angle < Math.PI / 2)) {
                    ctx.scale(1, -1);
                    ctx.rotate(Math.PI);
                }
                ctx.beginPath();
                ctx.moveTo(-30, 0);
                ctx.bezierCurveTo(-65, -75,
                    -5, 150 + (5 * Math.sin(simulation.cycle / 10)),
                    -70 + (10 * Math.sin(simulation.cycle / 10)), 0 + (10 * Math.sin(simulation.cycle / 10)));
                ctx.strokeStyle = "#333";
                ctx.lineWidth = 4;
                ctx.stroke();

                if (!(m.angle > -Math.PI / 2 && m.angle < Math.PI / 2)) {
                    ctx.scale(1, -1);
                    ctx.rotate(0 - Math.PI);
                }
                m.calcLeg(0, 0);
                m.drawLeg("#333");

                ctx.rotate(m.angle);
                if (!(m.angle > -Math.PI / 2 && m.angle < Math.PI / 2)) ctx.scale(1, -1);
                ctx.beginPath();
                ctx.moveTo(5, -30);
                ctx.lineTo(20, -40);
                ctx.lineTo(20, -20);
                ctx.lineWidth = 2;
                ctx.fillStyle = "#f3f";
                ctx.fill();
                ctx.stroke();

                ctx.beginPath();
                ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                ctx.fillStyle = m.bodyGradient
                ctx.fill();
                ctx.stroke();
                ctx.moveTo(19, 0);
                ctx.arc(15, 0, 4, Math.PI, 2 * Math.PI);
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(24.3, 6, 5, Math.PI * 2, Math.PI);
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(30, 6);
                ctx.lineTo(32, 0);
                ctx.lineTo(26, 0);
                ctx.lineTo(30, 6);
                ctx.fillStyle = "#f3f";
                ctx.fill();
                ctx.stroke();

                ctx.restore();
                m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15; //smoothly move leg height towards height goal
                powerUps.boost.draw()
            }
        },
        pareidolia() {
            m.isAltSkin = true
            m.draw = function () {
                ctx.fillStyle = m.fillColor;
                m.walk_cycle += m.flipLegs * m.Vx;
                ctx.save();
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                ctx.translate(m.pos.x, m.pos.y);
                m.calcLeg(Math.PI, -3);
                m.drawLeg("#4a4a4a");
                m.calcLeg(0, 0);
                m.drawLeg("#333");
                ctx.rotate(m.angle);
                ctx.beginPath();
                ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                ctx.fillStyle = m.bodyGradient
                ctx.fill();
                ctx.strokeStyle = "#333";
                ctx.lineWidth = 2;
                if (!(m.angle > -Math.PI / 2 && m.angle < Math.PI / 2)) ctx.scale(1, -1); //here is the flip
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(2, -6, 7, 0, 2 * Math.PI);
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(25, -6, 7, 0.25 * Math.PI, 1.6 * Math.PI);
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(2, -10, 9, 1.25 * Math.PI, 1.75 * Math.PI);
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(25, -10, 9, 1.25 * Math.PI, 1.4 * Math.PI);
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(18, 13, 10, 0, 2 * Math.PI);
                ctx.fillStyle = m.bodyGradient;
                ctx.fill();
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(18, 13, 6, 0, 2 * Math.PI);
                ctx.fillStyle = "#555";
                ctx.fill();
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(3, -6, 3, 0, 2 * Math.PI);
                ctx.fill();
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(26, -6, 3, 0, 2 * Math.PI);
                ctx.fill();
                ctx.stroke();
                ctx.restore();
                m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15;
                powerUps.boost.draw()
            }
        },
        hexagon() {
            m.isAltSkin = true

            m.fillColor = `hsl(${m.color.hue},${m.color.sat}%,${m.color.light}%)`
            m.fillColorDark = `hsl(${m.color.hue},${m.color.sat}%,${m.color.light - 35}%)`
            let grd = ctx.createLinearGradient(-30, 0, 30, 0);
            grd.addColorStop(0, m.fillColorDark);
            grd.addColorStop(0.7, m.fillColor);
            // grd.addColorStop(1, m.fillColor);
            m.bodyGradient = grd

            m.draw = function () {
                ctx.fillStyle = m.fillColor;
                m.walk_cycle += m.flipLegs * m.Vx;
                ctx.save();
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                ctx.translate(m.pos.x, m.pos.y);
                m.calcLeg(Math.PI, -3);
                m.drawLeg("#4a4a4a");
                m.calcLeg(0, 0);
                m.drawLeg("#333");
                ctx.rotate(m.angle);

                const size = 32
                ctx.beginPath();
                ctx.lineTo(size * 1, size * 0)
                ctx.lineTo(size * 0.5, size * 0.866)
                ctx.lineTo(size * -0.5, size * 0.866)
                ctx.lineTo(size * -1, size * 0)
                ctx.lineTo(size * -0.5, size * -0.866)
                ctx.lineTo(size * 0.5, size * -0.866)
                ctx.lineTo(size * 1, size * 0)
                ctx.fillStyle = m.bodyGradient
                ctx.fill();
                ctx.arc(15, 0, 4, 0, 2 * Math.PI);
                ctx.strokeStyle = "#333";
                ctx.lineWidth = 2;
                ctx.stroke();
                ctx.restore();
                m.yOff = m.yOff * 0.85 + m.yOffGoal * 0.15; //smoothly move leg height towards height goal
                powerUps.boost.draw()
            }
            m.drawLeg = function (stroke) {
                // if (simulation.mouseInGame.x > m.pos.x) {
                if (m.angle > -Math.PI / 2 && m.angle < Math.PI / 2) {
                    m.flipLegs = 1;
                } else {
                    m.flipLegs = -1;
                }
                ctx.save();
                ctx.scale(m.flipLegs, 1); //leg lines
                ctx.beginPath();
                ctx.moveTo(m.hip.x, m.hip.y);
                ctx.lineTo(m.knee.x, m.knee.y);
                ctx.lineTo(m.foot.x, m.foot.y);
                ctx.strokeStyle = stroke;
                ctx.lineWidth = 6;
                ctx.stroke();

                //toe lines
                ctx.beginPath();
                ctx.moveTo(m.foot.x, m.foot.y);
                if (m.onGround) {
                    ctx.lineTo(m.foot.x - 15, m.foot.y + 5);
                    ctx.moveTo(m.foot.x, m.foot.y);
                    ctx.lineTo(m.foot.x + 15, m.foot.y + 5);
                } else {
                    ctx.lineTo(m.foot.x - 13, m.foot.y + 8);
                    ctx.moveTo(m.foot.x, m.foot.y);
                    ctx.lineTo(m.foot.x + 13, m.foot.y + 8);
                }
                ctx.lineWidth = 3;
                ctx.stroke();

                //hip joint
                ctx.beginPath();
                ctx.arc(m.hip.x, m.hip.y, 11, 0, 2 * Math.PI);
                //knee joint
                ctx.moveTo(m.knee.x + 5, m.knee.y);
                ctx.arc(m.knee.x, m.knee.y, 5, 0, 2 * Math.PI);
                //foot joint
                ctx.moveTo(m.foot.x + 5, m.foot.y);
                ctx.arc(m.foot.x, m.foot.y, 5, 0, 2 * Math.PI);
                ctx.fillStyle = "#000";
                ctx.fill();
                // ctx.lineWidth = 2;
                // ctx.stroke();
                ctx.restore();
            }
        },
    },
    // *********************************************
    // **************** fields *********************
    // *********************************************
    closest: {
        dist: 1000,
        index: 0
    },
    isHolding: false,
    isCloak: false,
    throwCharge: 0,
    fireCDcycle: 0,
    fieldCDcycle: 0,
    fieldMode: 0, //basic field mode before upgrades
    maxEnergy: 1, //can be increased by a tech
    holdingTarget: null,
    timeSkipLastCycle: 0,
    coupling: 0,
    // these values are set on reset by setHoldDefaults()
    fieldFx: 1,
    fieldJump: 1,
    blockingRecoil: 4,
    grabPowerUpRange2: 0,
    isFieldActive: false,
    fieldRange: 155,
    fieldShieldingScale: 1,
    fieldDamage: 1,
    isSneakAttack: false,
    lastHit: 0, //stores value of last damage player took above a threshold, in m.damage
    sneakAttackCycle: 0,
    enterCloakCycle: 0,
    duplicateChance: 0,
    _energyVal: 0,
    _bypassEnergyCostMult: false,
    get energy() {
        return this._energyVal;
    },
    set energy(next) {
        const prev = Number(this._energyVal) || 0;
        if (!Number.isFinite(next)) {
            this._energyVal = next;
            return;
        }
        if (
            next < prev &&
            !this._bypassEnergyCostMult &&
            next >= -0.001 &&
            this.classSystem &&
            typeof this.classSystem.getEnergyCostMult === "function"
        ) {
            const mult = this.classSystem.getEnergyCostMult();
            if (mult !== 1) {
                const delta = prev - next;
                next = prev - delta * mult;
            }
        }
        this._energyVal = next;
    },
    spendEnergy(amount, minFloor = 0) {
        if (!Number.isFinite(amount) || amount <= 0) return true;
        const mult = (this.classSystem && typeof this.classSystem.getEnergyCostMult === "function")
            ? this.classSystem.getEnergyCostMult()
            : 1;
        const scaled = amount * mult;
        const next = Math.max(minFloor, (Number(this._energyVal) || 0) - scaled);
        this._bypassEnergyCostMult = true;
        try {
            this.energy = next;
        } finally {
            this._bypassEnergyCostMult = false;
        }
        return (this._energyVal || 0) > minFloor;
    },
    fieldRegen: 0.001,
    fieldFire: false,
    fieldHarmReduction: 1,
    holdingMassScale: 0,
    hole: {
        isOn: false,
        isReady: false,
        pos1: { x: 0, y: 0 },
        pos2: { x: 0, y: 0 },
    },
    fieldArc: 0,
    fieldDrawRadius: 0, //negative mass zero-g range, cloaking field size
    fieldThreshold: 0,
    calculateFieldThreshold() {
        m.fieldThreshold = Math.cos((m.fieldArc) * Math.PI)
    },
    setHoldDefaults() {
        if (tech.isNeutronium && m.fieldMode !== 3) { //not negative mass field
            const removed = tech.removeTech("neutronium") //neutronum can get player stuck so it has to be removed if player has wrong field
            if (removed) powerUps.directSpawn(m.pos.x, m.pos.y, "tech");
        }
        if (m.energy < m.maxEnergy) m.energy = m.maxEnergy;
        m.fieldMeterColor = "#0cf"
        m.fieldShieldingScale = 1;
        m.fieldBlockCD = 10;
        m.fieldDamage = 1
        m.fieldHarmReduction = 1;
        m.isSneakAttack = false
        m.fieldDrawRadius = 0
        if (m.plasmaBall) { //plasma ball is removed with the field
            Matter.Composite.remove(engine.world, m.plasmaBall);
            m.plasmaBall = null
        }
        m.duplicateChance = 0
        m.grabPowerUpRange2 = 200000;
        m.blockingRecoil = 4;
        m.fieldRange = 155;
        m.fieldFire = false;
        m.phaseAmbushUntil = 0;
        m.fieldCDcycle = 0;
        if (m.isCloak) b.setBotsIntangible(false) //boson composite, switching fields while cloaked
        m.isCloak = false;
        player.collisionFilter.mask = cat.body | cat.map | cat.mob | cat.mobBullet | cat.mobShield
        m.airSpeedLimit = 25
        m.fieldFx = 1
        m.FxAir = 0.016
        m.fieldJump = 1
        m.setFieldRegen();
        m.setMovement();
        m.drop();
        m.holdingMassScale = 0.5;
        m.fieldArc = 0.2; //run calculateFieldThreshold after setting fieldArc, used for powerUp grab and mobPush with lookingAt(mob)
        m.calculateFieldThreshold(); //run calculateFieldThreshold after setting fieldArc, used for powerUp grab and mobPush with lookingAt(mob)
        m.isTimeDilated = true;
        m.wakeCheck();
        m.setMaxEnergy(false);
        m.setMaxHealth(false);
        m.couplingChange()
        m.hole = {
            isOn: false,
            isReady: false,
            pos1: { x: 0, y: 0 },
            pos2: { x: 0, y: 0 },
        }
    },
    setMaxEnergy(isMessage = true) {
        m.maxEnergy = (tech.isMaxEnergyTech ? 0.5 : 1) + (tech.bonusEnergy || 0) + (tech.healMaxEnergyBonus || 0) + (tech.harmonicEnergy || 0) + 3 * tech.isGroundState + 1.5 * (m.fieldMode === 1) + (m.fieldMode === 0) * 0.01 * m.coupling + (m.fieldMode === 1) * 0.05 * m.coupling + (m.fieldMode === 12) * 0.03 * m.coupling + tech.isStandingWaveExpand
        m.maxEnergy *= m.fieldUpgrades[1].energyHealthRatio / tech.inverseFireRate
        if (m.classSystem && typeof m.classSystem.getMaxEnergyMult === "function") m.maxEnergy *= m.classSystem.getMaxEnergyMult();
        if (level.isReducedEnergy) m.maxEnergy *= (simulation.difficultyOptions.isStrongerConstraints) ? 0.3 : 0.55
        if (isMessage) simulation.inGameConsole(`<span class='color-var'>m</span>.<span class='energy' data-help='energy'>maxEnergy</span> <span class='color-symbol'>=</span> ${(m.maxEnergy.toFixed(2))}`)
    },
    fieldMeterColor: "#0cf",
    drawRegenEnergy(bgColor = "rgba(0, 0, 0, 0.4)", range = 60) {
        const yOff = m.pos.y - 50
        const height = 10
        if (m.energy > m.maxEnergy) { //not sure why 0.05 and not this:  m.fieldRegen * level.isReducedRegen
            const width = range * (Math.log(m.energy + 1 - m.maxEnergy) + m.maxEnergy)
            const xOff = m.pos.x - width / 2
            ctx.fillStyle = m.fieldMeterColor;
            ctx.fillRect(xOff, yOff, width, height);//range = 60, m.radius = 30 (1/2*60)
        } else { //
            const xOff = m.pos.x - range * m.maxEnergy / 2
            ctx.fillStyle = bgColor;
            ctx.fillRect(xOff, yOff, range * m.maxEnergy, height);
            ctx.fillStyle = m.fieldMeterColor; //background
            ctx.fillRect(xOff, yOff, range * m.energy, height);

            m.regenEnergy(); //only regen if below max
        }
        m.drawPassiveFieldAura();
    },
    drawRegenEnergyCloaking: function () {
        if (m.energy < m.maxEnergy) { // replaces m.drawRegenEnergy() with custom code
            m.regenEnergy();
            const xOff = m.pos.x - m.radius * m.maxEnergy
            const yOff = m.pos.y - 50
            ctx.fillStyle = "rgba(0, 0, 0, 0.2)" //
            ctx.fillRect(xOff, yOff, 60 * m.maxEnergy, 10);
            ctx.fillStyle = "#fff" //m.cycle > m.lastKillCycle + 300 ? "#000" : "#fff" //"#fff";
            ctx.fillRect(xOff, yOff, 60 * m.energy, 10);
            ctx.beginPath()
            ctx.rect(xOff, yOff, 60 * m.maxEnergy, 10);
            ctx.strokeStyle = m.fieldMeterColor;
            ctx.lineWidth = 1;
            ctx.stroke();
        }
        m.drawPassiveFieldAura();
    },
    drawPassiveFieldAura() {
        if (!m.alive || simulation.isTimeSkipping || !m.fieldUpgrades || !m.fieldUpgrades[m.fieldMode]) return;
        const name = m.fieldUpgrades[m.fieldMode].name;
        const sc = Math.max(0.6, player.scale || 1);
        const r = 39 * sc;
        const t = simulation.cycle * 0.04;
        const fade = (m.fieldMode === 7 && m.isCloak) ? 0.28 : 1;
        ctx.save();
        ctx.translate(m.pos.x, m.pos.y);
        ctx.globalAlpha = fade;
        ctx.lineCap = "round";
        switch (name) {
            case "field emitter": {
                ctx.rotate(m.angle);
                ctx.beginPath();
                ctx.arc(0, 0, r, -0.58, 0.58);
                ctx.strokeStyle = "rgba(90,195,235,0.34)";
                ctx.lineWidth = 1.6;
                ctx.stroke();
                for (let s = -1; s <= 1; s += 2) {
                    ctx.beginPath();
                    ctx.moveTo(Math.cos(0.7 * s) * (r - 4), Math.sin(0.7 * s) * (r - 4));
                    ctx.lineTo(Math.cos(0.62 * s) * (r + 5), Math.sin(0.62 * s) * (r + 5));
                    ctx.stroke();
                }
                break;
            }
            case "standing wave": {
                ctx.beginPath();
                for (let i = 0; i <= 36; i++) {
                    const a = (i / 36) * 2 * Math.PI;
                    const rr = r + 2.6 * Math.sin(a * 3 + t * 1.4);
                    const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
                    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
                }
                ctx.closePath();
                ctx.strokeStyle = "rgba(80,185,230,0.28)";
                ctx.lineWidth = 1.5;
                ctx.stroke();
                break;
            }
            case "perfect diamagnetism": {
                ctx.rotate(t * 0.25);
                ctx.strokeStyle = "rgba(56,189,248,0.32)";
                ctx.lineWidth = 1.6;
                for (let i = 0; i < 4; i++) {
                    const a = (i * Math.PI) / 2;
                    ctx.beginPath();
                    ctx.arc(0, 0, r, a - 0.28, a + 0.28);
                    ctx.stroke();
                }
                break;
            }
            case "negative mass": {
                ctx.beginPath();
                ctx.arc(0, 0, r, 0, 2 * Math.PI);
                ctx.strokeStyle = "rgba(75,85,120,0.28)";
                ctx.lineWidth = 1.4;
                ctx.stroke();
                for (let i = 0; i < 6; i++) {
                    const a = (i / 6) * 2 * Math.PI - t * 0.2;
                    ctx.beginPath();
                    ctx.moveTo(Math.cos(a) * (r - 2), Math.sin(a) * (r - 2));
                    ctx.lineTo(Math.cos(a) * (r + 4), Math.sin(a) * (r + 4) - 2);
                    ctx.stroke();
                }
                break;
            }
            case "molecular assembler": {
                ctx.rotate(t * 0.22);
                ctx.strokeStyle = "rgba(234,179,8,0.36)";
                ctx.lineWidth = 1.5;
                for (let i = 0; i < 6; i++) {
                    const a0 = (i / 6) * 2 * Math.PI, a1 = ((i + 0.48) / 6) * 2 * Math.PI;
                    ctx.beginPath();
                    ctx.moveTo(Math.cos(a0) * r, Math.sin(a0) * r);
                    ctx.lineTo(Math.cos(a1) * r, Math.sin(a1) * r);
                    ctx.stroke();
                }
                break;
            }
            case "plasma torch": {
                ctx.rotate(m.angle);
                ctx.beginPath();
                ctx.arc(0, 0, r + 1, -0.46, 0.46);
                ctx.strokeStyle = "rgba(232,121,249,0.34)";
                ctx.lineWidth = 2;
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(0, 0, r - 3, -0.32, 0.32);
                ctx.strokeStyle = "rgba(251,146,60,0.34)";
                ctx.lineWidth = 1.2;
                ctx.stroke();
                break;
            }
            case "time dilation": {
                ctx.strokeStyle = "rgba(45,212,191,0.3)";
                ctx.lineWidth = 1.4;
                for (let i = 0; i < 12; i++) {
                    const a = (i / 12) * 2 * Math.PI;
                    const len = i % 3 === 0 ? 5 : 2.5;
                    ctx.beginPath();
                    ctx.moveTo(Math.cos(a) * (r - len), Math.sin(a) * (r - len));
                    ctx.lineTo(Math.cos(a) * (r + 2), Math.sin(a) * (r + 2));
                    ctx.stroke();
                }
                break;
            }
            case "metamaterial cloaking": {
                ctx.setLineDash([4, 7]);
                ctx.lineDashOffset = -t * 6;
                ctx.beginPath();
                ctx.arc(0, 0, r, 0, 2 * Math.PI);
                ctx.strokeStyle = "rgba(71,85,105,0.28)";
                ctx.lineWidth = 1.5;
                ctx.stroke();
                ctx.setLineDash([]);
                break;
            }
            case "pilot wave": {
                ctx.beginPath();
                ctx.arc(0, 0, r, 0, 2 * Math.PI);
                ctx.strokeStyle = "rgba(51,65,85,0.18)";
                ctx.lineWidth = 1.2;
                ctx.stroke();
                const pa = t * 1.4;
                ctx.beginPath();
                ctx.arc(Math.cos(pa) * r, Math.sin(pa) * r, 3, 0, 2 * Math.PI);
                ctx.fillStyle = "rgba(14,165,233,0.45)";
                ctx.fill();
                break;
            }
            case "wormhole": {
                ctx.rotate(t * 0.55);
                ctx.strokeStyle = "rgba(139,92,246,0.34)";
                ctx.lineWidth = 1.8;
                ctx.beginPath(); ctx.arc(0, 0, r, -0.5, 0.5); ctx.stroke();
                ctx.beginPath(); ctx.arc(0, 0, r, Math.PI - 0.5, Math.PI + 0.5); ctx.stroke();
                break;
            }
            case "grappling hook": {
                ctx.rotate(m.angle);
                ctx.beginPath();
                ctx.arc(0, 0, r, -0.75, 0.75);
                ctx.strokeStyle = "rgba(71,85,105,0.32)";
                ctx.lineWidth = 1.8;
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(r - 2, -4); ctx.lineTo(r + 6, 0); ctx.lineTo(r - 2, 4);
                ctx.strokeStyle = "rgba(51,65,85,0.45)";
                ctx.lineWidth = 1.6;
                ctx.stroke();
                break;
            }
            case "portal": {
                ctx.lineWidth = 2;
                ctx.beginPath(); ctx.arc(0, 0, r, -0.75, 0.75);
                ctx.strokeStyle = "rgba(0,195,255,0.36)"; ctx.stroke();
                ctx.beginPath(); ctx.arc(0, 0, r, Math.PI - 0.75, Math.PI + 0.75);
                ctx.strokeStyle = "rgba(255,125,0,0.36)"; ctx.stroke();
                break;
            }
            case "tachyonic field": {
                ctx.rotate(m.angle);
                ctx.strokeStyle = "rgba(0,185,255,0.36)";
                ctx.lineWidth = 1.6;
                for (let k = 0; k < 2; k++) {
                    const rx = r - 4 + k * 6;
                    ctx.beginPath();
                    ctx.moveTo(rx - 5, -7); ctx.lineTo(rx + 2, 0); ctx.lineTo(rx - 5, 7);
                    ctx.stroke();
                }
                break;
            }
            case "singularity field": {
                ctx.beginPath(); ctx.arc(0, 0, r, 0, 2 * Math.PI);
                ctx.strokeStyle = "rgba(124,58,237,0.34)"; ctx.lineWidth = 1.5; ctx.stroke();
                for (let i = 0; i < 3; i++) {
                    const a = t * 0.9 + (i * 2 * Math.PI) / 3;
                    ctx.beginPath();
                    ctx.arc(Math.cos(a) * (r - 2), Math.sin(a) * (r - 2), 2.2, 0, 2 * Math.PI);
                    ctx.fillStyle = "rgba(192,132,252,0.45)"; ctx.fill();
                }
                break;
            }
            case "phase-shift field": {
                ctx.rotate(-t * 0.4);
                ctx.strokeStyle = "rgba(56,189,248,0.34)";
                ctx.lineWidth = 1.5;
                for (let i = 0; i < 8; i++) {
                    if (i % 2 === 1) continue;
                    const a = (i / 8) * 2 * Math.PI;
                    ctx.beginPath();
                    ctx.arc(0, 0, r, a, a + 0.35);
                    ctx.stroke();
                }
                break;
            }
            case "polarity field": {
                ctx.lineWidth = 1.8;
                ctx.beginPath(); ctx.arc(0, 0, r, -Math.PI * 0.85, -Math.PI * 0.15);
                ctx.strokeStyle = "rgba(245,158,11,0.36)"; ctx.stroke();
                ctx.beginPath(); ctx.arc(0, 0, r, Math.PI * 0.15, Math.PI * 0.85);
                ctx.strokeStyle = "rgba(56,189,248,0.32)"; ctx.stroke();
                break;
            }
            case "entropy field": {
                ctx.rotate(t * 0.3);
                ctx.strokeStyle = "rgba(239,68,68,0.34)";
                ctx.lineWidth = 1.6;
                for (let i = 0; i < 6; i++) {
                    const a0 = (i / 6) * 2 * Math.PI, a1 = ((i + 0.55) / 6) * 2 * Math.PI;
                    ctx.beginPath();
                    ctx.moveTo(Math.cos(a0) * r, Math.sin(a0) * r);
                    ctx.lineTo(Math.cos(a1) * (r + 2), Math.sin(a1) * (r + 2));
                    ctx.stroke();
                }
                break;
            }
            case "resonance field": {
                ctx.beginPath();
                for (let i = 0; i <= 40; i++) {
                    const a = (i / 40) * 2 * Math.PI;
                    const rr = r + 3 * Math.cos(a * 4 + t);
                    const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
                    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
                }
                ctx.closePath();
                ctx.strokeStyle = "rgba(234,179,8,0.34)";
                ctx.lineWidth = 1.5;
                ctx.stroke();
                break;
            }
            case "stasis field": {
                ctx.strokeStyle = "rgba(20,184,166,0.36)";
                ctx.lineWidth = 1.6;
                for (let i = 0; i < 4; i++) {
                    const a = Math.PI / 4 + (i * Math.PI) / 2;
                    const cx = Math.cos(a) * r, cy = Math.sin(a) * r;
                    ctx.beginPath();
                    ctx.moveTo(cx - Math.sin(a) * 5, cy + Math.cos(a) * 5);
                    ctx.lineTo(cx, cy);
                    ctx.lineTo(cx + Math.sin(a) * 5, cy - Math.cos(a) * 5);
                    ctx.stroke();
                }
                break;
            }
            default: {
                ctx.beginPath();
                ctx.arc(0, 0, r, 0, 2 * Math.PI);
                ctx.strokeStyle = "rgba(100,145,180,0.22)";
                ctx.lineWidth = 1.3;
                ctx.stroke();
            }
        }
        ctx.restore();
    },
    setFieldRegen() {
        if (m.fieldMode === 0) {
            m.fieldRegen = 0.001  //6 energy per second for field emitter
            m.fieldRegen += 0.00002667 * m.coupling
        } else if (m.fieldMode === 6) {
            m.fieldRegen = 0.002  //12 energy per second for time dilation
        } else if (m.fieldMode === 2) {
            m.fieldRegen = 0.000833 //5 energy per second perfect dia
        } else if (m.fieldMode === 4) {
            m.fieldRegen = 0.002 //12 energy per second molecular assembler
            m.fieldRegen += 0.0001667 * m.coupling
        } else if (m.fieldMode === 5) {
            m.fieldRegen = m.fieldUpgrades[5].isHighPower ? 0.0005 : 0.001667 //10 energy per second  plasma torch, 3 with its secret combo
        } else if (m.fieldMode === 8) {
            m.fieldRegen = 0.001667 //10 energy per second pilot wave
        } else if (m.fieldMode === 9) {
            m.fieldRegen = 0.001334 //8 energy per second wormhole
        } else if (m.fieldMode === 10) {
            m.fieldRegen = 0.0015 //9 energy per second grappling hook
        } else if (m.fieldMode === 11) {
            m.fieldRegen = 0.001334 //8 energy per second portal
        } else if (m.fieldMode === 12) {
            m.fieldRegen = 0.0014 //8.4 energy per second tachyonic field
        } else if (m.fieldMode === 13) {
            m.fieldRegen = 0.0012 //7.2 energy per second singularity field
        } else if (m.fieldMode === 14) {
            m.fieldRegen = 0.0012 //7.2 energy per second phase-shift field
        } else if (m.fieldMode === 15) {
            m.fieldRegen = 0.0012 //7.2 energy per second polarity field
        } else if (m.fieldMode === 16) {
            m.fieldRegen = 0.0014 //8.4 energy per second entropy field
        } else if (m.fieldMode === 17) {
            m.fieldRegen = 0.0014 //8.4 energy per second resonance field
        } else if (m.fieldMode === 18) {
            m.fieldRegen = 0.0013 //7.8 energy per second stasis field
        } else if (m.fieldMode === 19) {
            m.fieldRegen = 0.0014 //Infinity
        } else if (m.fieldMode === 20) {
            m.fieldRegen = 0.0014 //Casual Dodge
        } else if (m.fieldMode === 21) {
            m.fieldRegen = 0.0013 //Shutter Gate
        } else if (m.fieldMode === 22) {
            m.fieldRegen = 0.0012 //Positional Play
        } else if (m.fieldMode === 23) {
            m.fieldRegen = 0.0012 //Transform
        } else if (m.fieldMode === 24) {
            m.fieldRegen = 0.0013 //Chess Obsession
        } else if (m.fieldMode === 25) {
            m.fieldRegen = 0.0014 //Ki Ascension
        } else {
            m.fieldRegen = 0.001 //6 energy per second
        }
        if (tech.isTimeCrystals) {
            m.fieldRegen *= 2.5
        } else if (tech.isGroundState) {
            m.fieldRegen *= 0.66
        }
    },
    addEnergy(amount) {
        if (m.immuneCycle < m.cycle && !m.isTimeDilated) m.energy += amount;
    },
    regenEnergy() { //used in drawRegenEnergy  // rewritten by some tech
        const clsRegenMult = (m.classSystem && typeof m.classSystem.getEnergyRegenMult === "function") ? m.classSystem.getEnergyRegenMult() : 1;
        if (m.fieldCDcycle < m.cycle) m.addEnergy(m.fieldRegen * level.isReducedRegen * clsRegenMult);
        if (m.classSystem && typeof m.classSystem.isUnlimitedEnergyActive === "function" && m.classSystem.isUnlimitedEnergyActive()) {
            m.energy = Math.max(m.energy, m.maxEnergy || 1);
        }
        if (m.energy < 0) m.energy = 0
    },
    regenEnergyDefault() {
        const clsRegenMult = (m.classSystem && typeof m.classSystem.getEnergyRegenMult === "function") ? m.classSystem.getEnergyRegenMult() : 1;
        if (m.fieldCDcycle < m.cycle) m.addEnergy(m.fieldRegen * level.isReducedRegen * clsRegenMult);
        if (m.classSystem && typeof m.classSystem.isUnlimitedEnergyActive === "function" && m.classSystem.isUnlimitedEnergyActive()) {
            m.energy = Math.max(m.energy, m.maxEnergy || 1);
        }
        if (m.energy < 0) m.energy = 0
    },
    lookingAt(who) {
        //calculate a vector from body to player and make it length 1
        const diff = Vector.normalise(Vector.sub(who.position, m.pos));
        //make a vector for the player's direction of length 1
        const dir = { x: Math.cos(m.angle), y: Math.sin(m.angle) };
        //the dot product of diff and dir will return how much over lap between the vectors
        if (Vector.dot(dir, diff) > m.fieldThreshold) {
            return true;
        }
        return false;
    },
    drop() {
        if (m.isHolding) {
            m.fieldCDcycle = m.cycle + 15;
            m.isHolding = false;
            m.throwCharge = 0;
            m.definePlayerMass()
        }
        if (m.holdingTarget) {
            m.holdingTarget.collisionFilter.category = cat.body;
            m.holdingTarget.collisionFilter.mask = cat.player | cat.map | cat.body | cat.bullet | cat.mob | cat.mobBullet
            m.holdingTarget = null;
        }
    },
    holdingMass(who) { //player mass while holding a block, blocks count as 0.7x their mass so carrying them isn't as slow
        return m.defaultMass + 0.7 * who.mass * m.holdingMassScale
    },
    definePlayerMass(mass = m.defaultMass) {
        Matter.Body.setMass(player, mass);
        //reduce air and ground move forces
        m.setMovement()
        //make player stand a bit lower when holding heavy masses
        m.yOffWhen.stand = Math.max(m.yOffWhen.crouch, Math.min(49, 49 - (mass - 5) * 6))
        if (m.onGround && !m.crouch) m.yOffGoal = m.yOffWhen.stand;
    },
    drawHold(target, stroke = true) {
        if (target) {
            const drawFan = () => {
                const eye = 15 * player.scale;
                const len = target.vertices.length - 1;
                ctx.fillStyle = "rgba(110,170,200," + (0.2 + 0.4 * Math.random()) + ")";
                ctx.lineWidth = 1;
                ctx.strokeStyle = "#000";
                ctx.beginPath();
                ctx.moveTo(
                    m.pos.x + eye * Math.cos(m.angle),
                    m.pos.y + eye * Math.sin(m.angle)
                );
                ctx.lineTo(target.vertices[len].x, target.vertices[len].y);
                ctx.lineTo(target.vertices[0].x, target.vertices[0].y);
                ctx.fill();
                if (stroke) ctx.stroke();
                for (let i = 0; i < len; i++) {
                    ctx.beginPath();
                    ctx.moveTo(
                        m.pos.x + eye * Math.cos(m.angle),
                        m.pos.y + eye * Math.sin(m.angle)
                    );
                    ctx.lineTo(target.vertices[i].x, target.vertices[i].y);
                    ctx.lineTo(target.vertices[i + 1].x, target.vertices[i + 1].y);
                    ctx.fill();
                    if (stroke) ctx.stroke();
                }
            };
            const isBlock = target.classType === "body" || target === m.holdingTarget;
            if (isBlock && typeof window !== "undefined" && window.ngonMP && typeof window.ngonMP.withoutVm === "function") {
                window.ngonMP.withoutVm(drawFan);
            } else {
                drawFan();
            }
        }
    },
    holding() {
        if (m.fireCDcycle < m.cycle) m.fireCDcycle = m.cycle - 1
        if (m.holdingTarget) {
            m.energy -= m.fieldRegen;
            if (m.energy < 0) m.energy = 0;
            // The block was drawn before holding moves it; retain that pose for the charge overlay.
            const vertices = m.holdingTarget.vertices;
            let chargeVertices = m.holdingTarget.throwChargeVertices;
            if (!chargeVertices || chargeVertices.length !== vertices.length) {
                chargeVertices = m.holdingTarget.throwChargeVertices = vertices.map(v => ({ x: v.x, y: v.y }));
            } else {
                for (let i = 0; i < vertices.length; i++) {
                    chargeVertices[i].x = vertices[i].x;
                    chargeVertices[i].y = vertices[i].y;
                }
            }
            const r = 30 + 40 * player.scale
            Matter.Body.setPosition(m.holdingTarget, { x: m.pos.x + r * Math.cos(m.angle), y: m.pos.y + r * Math.sin(m.angle) });
            Matter.Body.setVelocity(m.holdingTarget, player.velocity);
            Matter.Body.rotate(m.holdingTarget, 0.01 / m.holdingTarget.mass); //gently spin the block

            //check for block collisions with mobs and push the mobs
            const collide = Matter.Query.collides(m.holdingTarget, mob)
            if (m.fieldCDcycle < m.cycle && collide.length) {
                let push = function (who) {
                    let fieldBlockCost // similar code to m.pushMobsFacing()
                    fieldBlockCost = (0.025 + Math.sqrt(who.mass) * Vector.magnitude(Vector.sub(who.velocity, player.velocity)) * 0.002) * m.fieldShieldingScale
                    if (who.isShielded) fieldBlockCost *= 2; //shielded mobs take more energy to block
                    m.energy -= fieldBlockCost

                    who.locatePlayer();
                    const unit = Vector.normalise(Vector.sub(player.position, who.position))
                    const massRoot = Math.sqrt(Math.min(12, Math.max(0.15, who.mass))); // masses above 12 can start to overcome the push back
                    Matter.Body.setVelocity(who, { x: player.velocity.x - (15 * unit.x) / massRoot, y: player.velocity.y - (15 * unit.y) / massRoot });
                    if (who.isUnstable) {
                        if (m.fieldCDcycle < m.cycle + 30) m.fieldCDcycle = m.cycle + 10
                        who.death();
                    }
                    const playerPushScale = m.blockingRecoil * massRoot * (5 / player.mass)
                    if (m.crouch) {
                        Matter.Body.setVelocity(player, { x: player.velocity.x + 0.1 * unit.x * playerPushScale, y: player.velocity.y + 0.1 * unit.y * playerPushScale });
                    } else {
                        Matter.Body.setVelocity(player, { x: player.velocity.x + unit.x * playerPushScale, y: player.velocity.y + unit.y * playerPushScale });
                    }
                }

                for (let i = 0; i < collide.length; i++) {
                    if (collide[i].bodyA.alive && !collide[i].bodyA.isUnblockable) {
                        push(collide[i].bodyA);
                    } else if (collide[i].bodyB.alive && !collide[i].bodyB.isUnblockable) {
                        push(collide[i].bodyB);
                    }
                }
                if (m.energy < m.minEnergyToDeflect) {
                    m.energy = 0;
                    m.fieldCDcycle = m.cycle + Math.max(m.fieldBlockCD, 60);
                    m.drop()
                } else {
                    m.fieldCDcycle = m.cycle + 10;
                }
            }
        } else {
            m.isHolding = false
        }
    },
    throwBlock() { },
    throwSpeed(charge, mass) { //block throw speed, also used for the trajectory preview
        return tech.isPrinter ? 5 + 80 * charge * Math.min(0.85, 0.8 / Math.pow(mass, 0.1)) : 80 * charge * Math.min(0.85, 0.8 / Math.pow(mass, 0.25))
    },
    solidifyThrownBlock(block) { //thrown blocks don't hit you until they are 100 away
        let wait = 12 //game cycles before the first check
        simulation.ephemera.push({
            do() {
                if (--wait > 0) return
                const dx = block.position.x - player.position.x;
                const dy = block.position.y - player.position.y;
                if (dx * dx + dy * dy > 10000 && block !== m.holdingTarget) {
                    block.collisionFilter.category = cat.body; //make solid
                    block.collisionFilter.mask = cat.player | cat.map | cat.body | cat.bullet | cat.mob | cat.mobBullet; //can hit player now
                    simulation.removeEphemera(this)
                } else {
                    wait = 3
                }
            }
        })
    },
    growThrownBlock(block) { //thrown blocks grow up to 3x mass
        const massLimit = Math.min(20, block.mass * 3)
        simulation.ephemera.push({
            do() {
                if (block.isImmutable || block.mass >= massLimit) {
                    simulation.removeEphemera(this)
                } else {
                    Matter.Body.scale(block, 1.04, 1.04);
                }
            }
        })
    },
    groupThrowGather() { //while charging a throw, pull nearby blocks in and hold them up
        const range = 810000
        for (let i = 0; i < body.length; i++) {
            const sub = Vector.sub(m.pos, body[i].position)
            const dist2 = Vector.magnitudeSquared(sub)
            if (dist2 < range) {
                body[i].force.y -= body[i].mass * (simulation.g * 1.01); //remove a bit more then standard gravity
                if (dist2 > 40000) {
                    const f = Vector.mult(Vector.normalise(sub), 0.0008 * body[i].mass)
                    body[i].force.x += f.x
                    body[i].force.y += f.y
                    Matter.Body.setVelocity(body[i], { x: 0.96 * body[i].velocity.x, y: 0.96 * body[i].velocity.y });
                }
            }
        }
        ctx.beginPath();
        ctx.arc(m.pos.x, m.pos.y, Math.sqrt(range), 0, 2 * Math.PI);
        ctx.fillStyle = "rgba(245,245,255,0.15)";
        ctx.fill();
    },
    throwBlockDefault() {
        if (m.holdingTarget) {
            if (input.field || input.pickup) {
                if (m.energy > 0.001) {
                    if (m.fireCDcycle < m.cycle) m.fireCDcycle = m.cycle
                    if ((tech.isCapacitor || tech.isThrowBlocks) && m.throwCharge < 4) m.throwCharge = 4
                    m.throwCharge += 0.5 / m.holdingTarget.mass / b.fireCDscale
                    if (m.throwCharge < 6) m.energy -= 0.001 / b.fireCDscale; // m.throwCharge caps at 5 

                    //trajectory path prediction
                    const eye = 15 * player.scale;
                    const mpSkip = (fn) => (typeof window !== "undefined" && window.ngonMP && typeof window.ngonMP.withoutVm === "function") ? window.ngonMP.withoutVm(fn) : fn();
                    if (tech.isTokamak) {
                        //draw charge            
                        mpSkip(() => {
                            const x = m.pos.x + eye * Math.cos(m.angle);
                            const y = m.pos.y + eye * Math.sin(m.angle);
                            const vertices = m.holdingTarget.throwChargeVertices || m.holdingTarget.vertices;
                            const len = vertices.length - 1;
                            const opacity = m.throwCharge > 4 ? 0.65 : m.throwCharge * 0.06
                            ctx.fillStyle = `rgba(255,0,255,${opacity})`;
                            ctx.beginPath();
                            ctx.moveTo(x, y);
                            ctx.lineTo(vertices[len].x, vertices[len].y);
                            ctx.lineTo(vertices[0].x, vertices[0].y);
                            ctx.fill();
                            for (let i = 0; i < len; i++) {
                                ctx.beginPath();
                                ctx.moveTo(x, y);
                                ctx.lineTo(vertices[i].x, vertices[i].y);
                                ctx.lineTo(vertices[i + 1].x, vertices[i + 1].y);
                                ctx.fill();
                            }
                        });
                        if (tech.isTokamakFly && m.throwCharge > 4 && m.energy > 0.01) {
                            player.force.y -= 0.55 * player.mass * simulation.g; //add some reduced gravity
                            // const mass = (player.mass + 10) / 3 * simulation.g //this makes it so you fly slower with larger blocks
                            let isDrain = false
                            const thrust = player.mass * simulation.g * Math.pow(5 / player.mass, 0.1)
                            if (input.down) {
                                isDrain = true
                                player.force.y += 0.91 * thrust;
                            } else if (input.up) {
                                isDrain = true
                                player.force.y -= 0.91 * thrust
                            }
                            if (!m.onGround) {
                                if (input.left) {
                                    isDrain = true
                                    player.force.x -= 0.41 * thrust
                                } else if (input.right) {
                                    isDrain = true
                                    player.force.x += 0.41 * thrust
                                }
                                if (isDrain) m.energy -= 0.0014;
                            }

                        }
                        if (tech.isGroupThrow) m.groupThrowGather()
                    } else {
                        if (tech.isGroupThrow) m.groupThrowGather()
                        //draw charge & trajectory prediction
                        mpSkip(() => {
                            const x = m.pos.x + eye * Math.cos(m.angle);
                            const y = m.pos.y + eye * Math.sin(m.angle);
                            const vertices = m.holdingTarget.throwChargeVertices || m.holdingTarget.vertices;
                            const len = vertices.length - 1;
                            // Reveal the throw-charge shape inside an expanding circle.
                            ctx.save();
                            ctx.beginPath();
                            ctx.arc(x, y, m.throwCharge * m.throwCharge * m.throwCharge, 0, 2 * Math.PI);
                            ctx.clip();
                            ctx.fillStyle = "rgba(255,50,150,0.3)";
                            ctx.beginPath();
                            ctx.moveTo(x, y);
                            ctx.lineTo(vertices[len].x, vertices[len].y);
                            ctx.lineTo(vertices[0].x, vertices[0].y);
                            ctx.fill();
                            for (let i = 0; i < len; i++) {
                                ctx.beginPath();
                                ctx.moveTo(x, y);
                                ctx.lineTo(vertices[i].x, vertices[i].y);
                                ctx.lineTo(vertices[i + 1].x, vertices[i + 1].y);
                                ctx.fill();
                            }
                            ctx.restore();
                            //trajectory prediction
                            const cycles = 30
                            const charge = Math.min(m.throwCharge / 5, 1)
                            const speed = m.throwSpeed(charge, m.holdingTarget.mass)
                            const v = { x: speed * Math.cos(m.angle), y: speed * Math.sin(m.angle) }
                            ctx.beginPath()
                            for (let i = 1, len = 10; i < len + 1; i++) {
                                const time = cycles * i / len
                                ctx.lineTo(m.pos.x + time * v.x, m.pos.y + time * v.y + 0.34 * time * time)
                            }
                            ctx.strokeStyle = "rgba(68, 68, 68, 0.15)" //color.map
                            ctx.lineWidth = 2
                            ctx.stroke()
                        });
                    }
                } else {
                    m.drop()
                }
            } else if (m.throwCharge > 0) { //Matter.Query.region(mob, player.bounds)
                if (m.holdingTarget.isPrinted) m.holdingTarget.isPrinted = undefined
                //throw the body
                m.fieldCDcycle = m.cycle + 20;
                m.fireCDcycle = m.cycle + 20;
                m.isHolding = false;

                if (tech.isEntanglement && m.eigen.block && m.holdingTarget === m.eigen.block && m.throwCharge > 4) {
                    simulation.ephemera.push({
                        count: 300, //cycles before it self removes
                        target: null,
                        endCheck() {
                            this.count--
                            if (this.count < 0 || !m.eigen.block) {
                                simulation.removeEphemera(this)
                                this.do = () => { }

                                // simulation.ephemera.push({
                                //     count: 30, //cycles before it self removes
                                //     where: { x: m.eigen.block.position.x, y: m.eigen.block.position.y },
                                //     do() {

                                //         b.isoWave360Solo(this.where, 250 * Math.sqrt(tech.bulletsLastLonger), 30)//where, end = 500 * Math.sqrt(tech.bulletsLastLonger), speed = 1.6 * tech.waveBeamSpeed, cd = 0

                                //         this.count--
                                //         if (this.count < 0) {
                                //             simulation.removeEphemera(this)
                                //         }
                                //     },
                                // })
                            }
                        },
                        do() {
                            this.endCheck()
                            //find someone to lock onto
                            let closeDist = Infinity;
                            const futurePos = Vector.add(m.eigen.block.position, Vector.mult(m.eigen.block.velocity, 50)) //look for closest target to where the missile will be in 30 cycles
                            for (let i = 0, len = mob.length; i < len; ++i) {
                                if (
                                    mob[i].alive && !mob[i].isBadTarget &&
                                    !Matter.Query.rayAny(map, m.eigen.block.position, mob[i].position) &&
                                    !mob[i].isInvulnerable
                                ) {
                                    const futureDist = Vector.magnitude(Vector.sub(futurePos, mob[i].position));
                                    if (futureDist < closeDist) {
                                        closeDist = futureDist;
                                        this.target = mob[i];
                                        this.do = this.lockedDo
                                    }
                                }
                            }
                        },
                        lockedDo() {
                            this.endCheck()
                            if (Matter.Query.collides(m.eigen.block, [this.target]).length || !this.target.alive) {
                                this.count = 0;
                                simulation.ephemera.push({
                                    count: 5, //cycles before it self removes
                                    do() {
                                        this.count--
                                        if (this.count < 0) {
                                            simulation.removeEphemera(this)
                                        }
                                        for (let i = 0, len = 8; i < len; i++) {
                                            let where = Vector.add(m.eigen.block.position, Vector.mult(m.eigen.block.velocity, 6 * i / len))
                                            b.isoWave360Solo(where, 24 * Math.sqrt(tech.bulletsLastLonger))//where, end = 500 * Math.sqrt(tech.bulletsLastLonger), speed = 1.6 * tech.waveBeamSpeed, cd = 0
                                        }
                                    },
                                })

                            }

                            const futureDist = Vector.magnitude(Vector.sub(m.eigen.block.position, this.target.position));
                            if (futureDist < 500) {
                                for (let i = 0, len = 6; i < len; i++) {
                                    let where = Vector.add(m.eigen.block.position, Vector.mult(m.eigen.block.velocity, 6 * i / len))
                                    b.isoWave360Solo(where, 24 * Math.sqrt(tech.bulletsLastLonger))//where, end = 500 * Math.sqrt(tech.bulletsLastLonger), speed = 1.6 * tech.waveBeamSpeed, cd = 0
                                }
                            }

                            const THRUST = 0.005 + 0.0006 * m.eigen.block.speed
                            m.eigen.block.force = Vector.mult(Vector.normalise(Vector.sub(m.eigen.block.position, this.target.position)), -m.eigen.block.mass * THRUST)
                            m.eigen.block.force.y -= simulation.g * m.eigen.block.mass
                            Matter.Body.setVelocity(m.eigen.block, Vector.mult(m.eigen.block.velocity, 0.94 - 0.002 * m.eigen.block.speed));

                            ctx.save();
                            ctx.translate(m.eigen.block.position.x, m.eigen.block.position.y);
                            m.velocitySmooth = Vector.add(Vector.mult(m.velocitySmooth, 0.8), Vector.mult(m.eigen.block.velocity, 0.2))
                            ctx.rotate(Math.atan2(m.velocitySmooth.y, m.velocitySmooth.x))
                            ctx.beginPath();
                            const radius = 40
                            const mag = 8 * Vector.magnitude(m.velocitySmooth) + radius
                            ctx.arc(0, 0, radius, -Math.PI / 2, Math.PI / 2);
                            ctx.bezierCurveTo(-radius, radius, -radius, 0, -mag, 0); // bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y)
                            ctx.bezierCurveTo(-radius, 0, -radius, -radius, 0, -radius);
                            ctx.fillStyle = "#888888a5"
                            ctx.fill()
                            // ctx.strokeStyle = "#999"
                            // ctx.lineWidth = 3
                            // ctx.stroke();
                            ctx.restore();
                        }
                    })





                }

                if (tech.isTokamak && m.throwCharge > 4 && !m.holdingTarget.isInvulnerable && !m.holdingTarget.isImmutable) { //remove the block body and pulse  in the direction you are facing
                    //m.throwCharge > 5 seems to be when the field full colors in a block you are holding
                    m.throwCycle = m.cycle + 180 //used to detect if a block was thrown in the last 3 seconds
                    m.addEnergy(0.25 * Math.sqrt(m.holdingTarget.mass) * Math.min(5, m.throwCharge) * level.isReducedRegen)
                    for (let i = 0; i < 6; i++) simulation.energyGenGraphic()
                    m.throwCharge = 0;
                    m.definePlayerMass() //return to normal player mass
                    //remove block before pulse, so it doesn't get in the way
                    for (let i = 0; i < body.length; i++) {
                        if (body[i] === m.holdingTarget) {
                            if (body[i].isInvulnerable && tech.isEigenstate && m.eigen.isAlive[m.eigen.state] && body[i] === m.eigen.block) {
                                m.eigen.isAlive[m.eigen.state] = false
                                m.eigen.swap()
                                Matter.Composite.remove(engine.world, body[i]);
                                body.splice(i, 1);
                                m.isHolding = false
                            } else {
                                Matter.Composite.remove(engine.world, body[i]);
                                body.splice(i, 1);
                            }
                        }
                    }
                    b.pulse(60 * Math.pow(m.holdingTarget.mass, 0.25), m.angle)
                    if (tech.isTokamakHeal && tech.tokamakHealCount < 5 && m.holdingTarget) {
                        tech.tokamakHealCount++
                        let massScale = Math.min(65 * Math.sqrt(m.maxHealth), 14 * Math.pow(m.holdingTarget.mass, 0.4))
                        if (powerUps.healGiveMaxEnergy) {
                            powerUps.spawn(m.pos.x, m.pos.y, "Casimir", true);
                        } else {
                            powerUps.spawn(m.pos.x, m.pos.y, "heal", true, massScale * (simulation.healScale ** 0.25) * Math.sqrt(tech.largerHeals * (tech.isHalfHeals ? 0.5 : 1)))  //    spawn(x, y, target, moving = true, mode = null, size = powerUps[target].size()) {
                        }
                    }
                    if (tech.isGroupThrow) {
                        const range = 810000
                        for (let i = body.length - 1; i > 0; i--) {
                            if (body[i] && body[i] !== m.holdingTarget) {
                                const dist2 = Vector.magnitudeSquared(Vector.sub(m.pos, body[i].position))
                                if (dist2 < range && !body[i].isInvulnerable && !body[i].isNotHoldable && !body[i].isImmutable) {
                                    const where = { x: body[i].position.x, y: body[i].position.y }
                                    const dmg = 60 * Math.pow(body[i].mass, 0.25)
                                    Matter.Composite.remove(engine.world, body[i]);
                                    body.splice(i, 1);
                                    b.pulse(dmg, m.angle, where) //    pulse(charge, angle = m.angle, where = m.pos) {
                                }
                            }
                        }
                    }

                } else { //normal throw
                    //bullet-like collisions
                    m.holdingTarget.collisionFilter.category = cat.bullet
                    m.holdingTarget.collisionFilter.mask = cat.map | cat.body | cat.bullet | cat.mob | cat.mobBullet | cat.mobShield;
                    if (tech.isBlockRestitution && !m.holdingTarget.isImmutable) {
                        m.holdingTarget.restitution = 0.999 //extra bouncy
                        m.holdingTarget.friction = m.holdingTarget.frictionStatic = m.holdingTarget.frictionAir = 0.001
                    }
                    m.solidifyThrownBlock(m.holdingTarget)

                    const charge = Math.min(m.throwCharge / 5, 1)
                    let speed = m.throwSpeed(charge, m.holdingTarget.mass)

                    if (Matter.Query.collides(m.holdingTarget, map).length !== 0) {
                        speed *= 0.7 //drop speed by 30% if touching map
                        if (Matter.Query.rayAny(map, m.holdingTarget.position, m.pos)) speed = 0 //drop to zero if the center of the block can't see the center of the player through the map
                    }
                    m.throwCharge = 0;
                    m.throwCycle = m.cycle + 180 //used to detect if a block was thrown in the last 3 seconds
                    Matter.Body.setVelocity(m.holdingTarget, {
                        x: player.velocity.x * 0.5 + Math.cos(m.angle) * speed,
                        y: player.velocity.y * 0.5 + Math.sin(m.angle) * speed
                    });
                    Matter.Body.setVelocity(player, {
                        x: player.velocity.x - Math.cos(m.angle) * speed / (m.crouch ? 30 : 10) * Math.sqrt(m.holdingTarget.mass),
                        y: player.velocity.y - Math.sin(m.angle) * speed / 30 * Math.sqrt(m.holdingTarget.mass)
                    });
                    m.definePlayerMass() //return to normal player mass

                    if (tech.isStaticBlock && !m.holdingTarget.isImmutable) m.holdingTarget.isStatic = true
                    if (tech.isAddBlockMass && !m.holdingTarget.isInvulnerable && !m.holdingTarget.isImmutable) m.growThrownBlock(m.holdingTarget)
                    if (tech.isGroupThrow) {
                        const range = 810000
                        for (let i = 0; i < body.length; i++) {
                            if (body[i] !== m.holdingTarget) {
                                const dist2 = Vector.magnitudeSquared(Vector.sub(m.pos, body[i].position))
                                if (dist2 < range) {
                                    const blockSpeed = 90 * charge * Math.min(0.85, 0.8 / Math.pow(body[i].mass, 0.25)) * Math.pow((range - dist2) / range, 0.2)
                                    Matter.Body.setVelocity(body[i], {
                                        x: body[i].velocity.x * 0.5 + Math.cos(m.angle) * blockSpeed,
                                        y: body[i].velocity.y * 0.5 + Math.sin(m.angle) * blockSpeed
                                    });
                                }
                            }
                        }
                    }
                }
            }
        } else {
            m.isHolding = false
        }
    },
    throwSelf() {
        if (m.holdingTarget) {
            if (input.field || input.pickup) {
                if (m.energy > 0.001) {
                    if (m.fireCDcycle < m.cycle) m.fireCDcycle = m.cycle
                    if (tech.isCapacitor && m.throwCharge < 4) m.throwCharge = 4
                    m.throwCharge += 0.5 / m.holdingTarget.mass / b.fireCDscale
                    if (m.throwCharge < 6) m.energy -= 0.001 / b.fireCDscale; // m.throwCharge caps at 5

                    //trajectory path prediction
                    const drawSelfThrow = () => {
                        let eye = 15 * player.scale;
                        const x = m.pos.x + eye * Math.cos(m.angle);
                        const y = m.pos.y + eye * Math.sin(m.angle);
                        const len = m.holdingTarget.vertices.length - 1;
                        const edge = m.throwCharge * m.throwCharge * m.throwCharge;
                        const grd = ctx.createRadialGradient(x, y, edge, x, y, edge + 5);
                        grd.addColorStop(0, "rgba(255,50,150,0.3)");
                        grd.addColorStop(1, "transparent");
                        ctx.fillStyle = grd;
                        ctx.beginPath();
                        ctx.moveTo(x, y);
                        ctx.lineTo(m.holdingTarget.vertices[len].x, m.holdingTarget.vertices[len].y);
                        ctx.lineTo(m.holdingTarget.vertices[0].x, m.holdingTarget.vertices[0].y);
                        ctx.fill();
                        for (let i = 0; i < len; i++) {
                            ctx.beginPath();
                            ctx.moveTo(x, y);
                            ctx.lineTo(m.holdingTarget.vertices[i].x, m.holdingTarget.vertices[i].y);
                            ctx.lineTo(m.holdingTarget.vertices[i + 1].x, m.holdingTarget.vertices[i + 1].y);
                            ctx.fill();
                        }
                        //trajectory prediction
                        const cycles = 30
                        const charge = Math.min(m.throwCharge / 5, 1)
                        const speed = m.throwSpeed(charge, m.holdingTarget.mass)
                        const v = { x: speed * Math.cos(m.angle), y: speed * Math.sin(m.angle) }
                        ctx.beginPath()
                        for (let i = 1, len = 10; i < len + 1; i++) {
                            const time = cycles * i / len
                            ctx.lineTo(m.pos.x + time * v.x, m.pos.y + time * v.y + 0.34 * time * time)
                        }
                        ctx.strokeStyle = "rgba(68, 68, 68, 0.15)" //color.map
                        ctx.lineWidth = 2
                        ctx.stroke()
                    };
                    if (typeof window !== "undefined" && window.ngonMP && typeof window.ngonMP.withoutVm === "function") {
                        window.ngonMP.withoutVm(drawSelfThrow);
                    } else {
                        drawSelfThrow();
                    }

                } else {
                    m.drop()
                }
            } else if (m.throwCharge > 0) { //Matter.Query.region(mob, player.bounds)
                if (m.holdingTarget.isPrinted) m.holdingTarget.isPrinted = undefined
                //throw the body
                m.fieldCDcycle = m.cycle + 20;
                m.fireCDcycle = m.cycle + 20;

                m.isHolding = false;
                //bullet-like collisions
                m.holdingTarget.collisionFilter.category = cat.bullet
                m.holdingTarget.collisionFilter.mask = cat.map | cat.body | cat.bullet | cat.mob | cat.mobBullet | cat.mobShield;
                if (tech.isBlockRestitution && !m.holdingTarget.isImmutable) {
                    m.holdingTarget.restitution = 0.999 //extra bouncy
                    m.holdingTarget.friction = m.holdingTarget.frictionStatic = m.holdingTarget.frictionAir = 0.001
                }
                m.solidifyThrownBlock(m.holdingTarget)

                const charge = Math.min(m.throwCharge / 5, 1)
                const speed = m.throwSpeed(charge, m.holdingTarget.mass)


                m.throwCharge = 0;
                m.throwCycle = m.cycle + 180 //used to detect if a block was thrown in the last 3 seconds
                Matter.Body.setVelocity(m.holdingTarget, {
                    x: Math.cos(m.angle) * speed / (m.crouch ? 30 : 10) * Math.sqrt(m.holdingTarget.mass),
                    y: player.velocity.y - Math.sin(m.angle) * speed / 30 * Math.sqrt(m.holdingTarget.mass)
                });
                Matter.Body.setVelocity(player, {
                    x: player.velocity.x - player.velocity.x * 0.5 + Math.cos(m.angle) * speed,
                    y: player.velocity.y - player.velocity.y * 0.5 + Math.sin(m.angle) * speed
                });
                m.definePlayerMass() //return to normal player mass

                if (tech.isAddBlockMass && !m.holdingTarget.isInvulnerable && !m.holdingTarget.isImmutable) m.growThrownBlock(m.holdingTarget)

            }
        } else {
            m.isHolding = false
        }
    },
    drawField() {
        if (m.holdingTarget) {
            ctx.fillStyle = "rgba(110,170,200," + (m.energy * (0.05 + 0.05 * Math.random())) + ")";
            ctx.strokeStyle = "rgba(110, 200, 235, " + (0.3 + 0.08 * Math.random()) + ")"
        } else {
            ctx.fillStyle = "rgba(110,170,200," + (0.02 + m.energy * (0.15 + 0.15 * Math.random())) + ")";
            ctx.strokeStyle = "rgba(110, 200, 235, " + (0.65 + 0.2 * Math.random()) + ")"
        }
        const range = m.fieldRange
        const halfArc = Math.PI * m.fieldArc;
        ctx.beginPath();
        ctx.arc(m.pos.x, m.pos.y, range, m.angle - halfArc, m.angle + halfArc, false);
        ctx.lineWidth = 2.2;
        ctx.stroke();
        let eye = 13 * player.scale;
        let aMag = 0.75 * halfArc
        let a = m.angle + aMag
        let cp1x = m.pos.x + 0.6 * range * Math.cos(a)
        let cp1y = m.pos.y + 0.6 * range * Math.sin(a)
        ctx.quadraticCurveTo(cp1x, cp1y, m.pos.x + eye * Math.cos(m.angle), m.pos.y + eye * Math.sin(m.angle))
        a = m.angle - aMag
        cp1x = m.pos.x + 0.6 * range * Math.cos(a)
        cp1y = m.pos.y + 0.6 * range * Math.sin(a)
        ctx.quadraticCurveTo(cp1x, cp1y, m.pos.x + 1 * range * Math.cos(m.angle - halfArc), m.pos.y + 1 * range * Math.sin(m.angle - halfArc))
        ctx.fill();
        //directional magnetic deflection chevron ribs + dipole wingtip nodes
        for (let k = 1; k <= 2; k++) {
            const ribR = range * (0.38 + k * 0.24);
            ctx.beginPath();
            ctx.arc(m.pos.x, m.pos.y, ribR, m.angle - halfArc * 0.72, m.angle + halfArc * 0.72);
            ctx.strokeStyle = "rgba(120,210,245,0.38)";
            ctx.lineWidth = 1.2;
            ctx.stroke();
        }
        for (let s = -1; s <= 1; s += 2) {
            const px = m.pos.x + range * Math.cos(m.angle + halfArc * s);
            const py = m.pos.y + range * Math.sin(m.angle + halfArc * s);
            ctx.beginPath();
            ctx.arc(px, py, 3.2, 0, 2 * Math.PI);
            ctx.fillStyle = "rgba(140,225,255,0.85)";
            ctx.fill();
        }
        //draw random lines in field for cool effect
        let offAngle = m.angle + 1.7 * halfArc * (Math.random() - 0.5);
        ctx.beginPath();
        eye = 15 * player.scale;
        ctx.moveTo(m.pos.x + eye * Math.cos(m.angle), m.pos.y + eye * Math.sin(m.angle));
        ctx.lineTo(m.pos.x + range * Math.cos(offAngle), m.pos.y + range * Math.sin(offAngle));
        ctx.strokeStyle = "rgba(120,170,255,0.6)";
        ctx.lineWidth = 1;
        ctx.stroke();
    },
    drawAssemblerField() {
        const range = m.fieldRange;
        const halfArc = Math.PI * m.fieldArc;
        const modeColors = ["#84cc16", "#f97316", "#38bdf8", "#a855f7", "#eab308"];
        const accent = modeColors[simulation.molecularMode || 0] || "#eab308";
        ctx.save();
        ctx.beginPath();
        const segs = 6;
        const pts = [];
        for (let i = 0; i <= segs; i++) {
            const ang = m.angle - halfArc + (i / segs) * halfArc * 2;
            pts.push({ x: m.pos.x + range * Math.cos(ang), y: m.pos.y + range * Math.sin(ang) });
            if (i === 0) ctx.moveTo(pts[0].x, pts[0].y);
            else ctx.lineTo(pts[i].x, pts[i].y);
        }
        const eye = 14 * player.scale;
        const ex = m.pos.x + eye * Math.cos(m.angle), ey = m.pos.y + eye * Math.sin(m.angle);
        ctx.lineTo(ex, ey);
        ctx.closePath();
        ctx.fillStyle = "rgba(250, 204, 21, " + (m.holdingTarget ? 0.06 : 0.14) + ")";
        ctx.fill();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.stroke();
        //inner hexagonal fab-lattice struts + printer nodes
        ctx.beginPath();
        for (let i = 0; i <= segs; i += 2) {
            ctx.moveTo(ex, ey);
            ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.strokeStyle = "rgba(250, 204, 21, 0.38)";
        ctx.lineWidth = 1;
        ctx.stroke();
        for (let i = 0; i <= segs; i++) {
            ctx.beginPath();
            ctx.arc(pts[i].x, pts[i].y, 2.5, 0, 2 * Math.PI);
            ctx.fillStyle = i % 2 === 0 ? "#fde047" : accent;
            ctx.fill();
        }
        //active fab scanline sweeping along the rim
        const scanAng = m.angle + Math.sin(simulation.cycle * 0.22) * halfArc * 0.88;
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(m.pos.x + range * Math.cos(scanAng), m.pos.y + range * Math.sin(scanAng));
        ctx.strokeStyle = "rgba(253, 224, 71, 0.78)";
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();
    },
    drawCloakField() {
        const range = m.fieldRange;
        const halfArc = Math.PI * m.fieldArc;
        ctx.save();
        //dark stealth optical-refraction prism array
        ctx.beginPath();
        ctx.arc(m.pos.x, m.pos.y, range, m.angle - halfArc, m.angle + halfArc, false);
        const eye = 13 * player.scale;
        ctx.lineTo(m.pos.x + eye * Math.cos(m.angle), m.pos.y + eye * Math.sin(m.angle));
        ctx.closePath();
        ctx.fillStyle = "rgba(15, 23, 42, " + (m.holdingTarget ? 0.12 : 0.24) + ")";
        ctx.fill();
        ctx.setLineDash([12, 6]);
        ctx.lineDashOffset = -simulation.cycle * 1.5;
        ctx.strokeStyle = "rgba(100, 116, 139, 0.8)";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
        //chiral refraction wedges & interference fringes
        for (let i = -2; i <= 2; i++) {
            const ang = m.angle + i * halfArc * 0.36;
            const rIn = range * (0.45 + 0.15 * Math.abs(i));
            ctx.beginPath();
            ctx.moveTo(m.pos.x + rIn * Math.cos(ang - 0.12), m.pos.y + rIn * Math.sin(ang - 0.12));
            ctx.lineTo(m.pos.x + range * 0.94 * Math.cos(ang), m.pos.y + range * 0.94 * Math.sin(ang));
            ctx.lineTo(m.pos.x + rIn * Math.cos(ang + 0.12), m.pos.y + rIn * Math.sin(ang + 0.12));
            ctx.strokeStyle = "rgba(56, 189, 248, 0.42)";
            ctx.lineWidth = 1.3;
            ctx.stroke();
        }
        ctx.restore();
    },
    drawTimeDilationActive() {
        const r = 46 * Math.max(0.7, player.scale || 1);
        const phase = simulation.cycle * 0.08;
        ctx.save();
        ctx.translate(m.pos.x, m.pos.y);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, 2 * Math.PI);
        ctx.strokeStyle = "rgba(45, 212, 191, 0.48)";
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.lineDashOffset = -simulation.cycle * 0.8;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(0, 0, r + 10, phase, phase + Math.PI * 0.65);
        ctx.strokeStyle = "rgba(100, 116, 139, 0.45)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        //clock hands centered softly around player silhouette
        ctx.beginPath();
        ctx.moveTo(0, 0); ctx.lineTo(Math.cos(phase * 1.6) * (r * 0.72), Math.sin(phase * 1.6) * (r * 0.72));
        ctx.moveTo(0, 0); ctx.lineTo(Math.cos(-phase * 0.35) * (r * 0.5), Math.sin(-phase * 0.35) * (r * 0.5));
        ctx.strokeStyle = "rgba(45, 212, 191, 0.5)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
    },
    grabPowerUp() { //look for power ups to grab with field, only in the direction you are looking
        if (m.fireCDcycle < m.cycle) m.fireCDcycle = m.cycle - 1
        m.pullPowerUps(0.04, 5000, true)
    },
    pickupPowerUp() { //alt pickup grabs power ups without triggering fire cooldown / decloak
        m.pullPowerUps(0.04, 5000, true)
    },
    grabPowerUpEasy() { //look for power ups to grab with field, in every direction
        m.pullPowerUps(0.05, 20000, false)
    },
    pullPowerUps(pull, collectRange2, isAimed) { //float power ups towards you, and collect them when they are close
        for (let i = 0, len = powerUp.length; i < len; ++i) {
            if (powerUp[i].cycle < 10 || (tech.isEnergyNoAmmo && powerUp[i].name === "ammo")) continue
            const dxP = m.pos.x - powerUp[i].position.x;
            const dyP = m.pos.y - powerUp[i].position.y;
            const dist2 = dxP * dxP + dyP * dyP + 10;
            if (
                dist2 < m.grabPowerUpRange2 &&
                (!isAimed || m.lookingAt(powerUp[i]) || dist2 < 10000) && //aimed fields also grab power ups very close to you
                !Matter.Query.rayAny(map, powerUp[i].position, m.pos)
            ) {
                if (!tech.isHealAttract || powerUp[i].name !== "heal") { //if you have accretion heals are already pulled in a different way
                    powerUp[i].force.x += pull * (dxP / Math.sqrt(dist2)) * powerUp[i].mass;
                    powerUp[i].force.y += pull * (dyP / Math.sqrt(dist2)) * powerUp[i].mass - powerUp[i].mass * simulation.g; //negate gravity
                    Matter.Body.setVelocity(powerUp[i], { x: powerUp[i].velocity.x * 0.11, y: powerUp[i].velocity.y * 0.11 }); //extra friction
                }
                if ( //use power up if it is close enough
                    dist2 < collectRange2 &&
                    !simulation.isChoosing &&
                    !simulation.paused &&
                    (powerUp[i].name !== "heal" || m.maxHealth - m.health > 0.01 || tech.isOverHeal)
                ) {
                    powerUps.onPickUp(powerUp[i]);
                    Matter.Body.setVelocity(player, { //player knock back, after grabbing power up
                        x: player.velocity.x + powerUp[i].velocity.x / player.mass * 4 * powerUp[i].mass,
                        y: player.velocity.y + powerUp[i].velocity.y / player.mass * 4 * powerUp[i].mass
                    });
                    powerUp[i].effect();
                    Matter.Composite.remove(engine.world, powerUp[i]);
                    powerUp.splice(i, 1);
                    return; //because the array order is messed up after splice
                }
            }
        }
    },
    minEnergyToDeflect: 0.05,
    bulletsToBlocks(who) {
        if (who.isMobBullet && !who.isInvulnerable && who.mass < 10 && body.length < mobs.maxMobBody) {
            // spawn block
            body[body.length] = Matter.Bodies.polygon(who.position.x, who.position.y, who.vertices.length, who.radius, {
                friction: 0.05,
                frictionAir: 0.001,
                collisionFilter: {
                    category: cat.bullet,
                    mask: cat.map | cat.body | cat.bullet | cat.mob | cat.mobBullet | cat.mobShield
                },
                classType: "body",
                isPrinted: true,
                radius: 10, //used to grow and warp the shape of the block
                density: 0.002, //double density for 2x damage
            });
            const block = body[body.length - 1]
            Composite.add(engine.world, block); //add to world
            //reverse velocity and make sure it's above 40
            const unit = Vector.mult(Vector.normalise(who.velocity), -Math.max(40, who.speed))
            Matter.Body.setVelocity(block, unit);

            simulation.ephemera.push({
                count: 120, //cycles before it self removes
                do() {
                    this.count--
                    if (this.count < 0) {
                        simulation.removeEphemera(this)
                        Matter.Composite.remove(engine.world, block);
                        //find block
                        for (let i = 0; i < body.length; i++) {
                            if (body[i] === block) {
                                body.splice(i, 1);
                                break
                            }
                        }

                    }
                },
            })
            //remove mob bullet
            Matter.Composite.remove(engine.world, who); //remove from physics early to avoid collisions with block
            who.alive = false
        }
    },
    pushMass(who, fieldBlockCost = (0.025 + Math.sqrt(who.mass) * Vector.magnitude(Vector.sub(who.velocity, player.velocity)) * 0.002) * m.fieldShieldingScale) {
        if (m.energy > m.minEnergyToDeflect) { //shield needs at least some of the cost to block
            if (who.isShielded) fieldBlockCost *= 2; //shielded mobs take more energy to block
            m.energy -= fieldBlockCost
            if (m.energy < m.minEnergyToDeflect) {
                m.energy = 0;
                m.fieldCDcycle = m.cycle + Math.max(m.fieldBlockCD, 60);
                if (tech.isLaserField) {
                    simulation.ephemera.push({
                        count: 20 + Math.floor(m.maxEnergy * 30 * 0.0018 / tech.laserDrain), //how many cycles the ephemera lasts, scales with max energy
                        do() {
                            this.count--
                            if (this.count < 0) simulation.removeEphemera(this)
                            if (tech.isLaserLens) b.guns[11].lens() //once per cycle, it sets lensDamage for all the lasers
                            for (let i = 0, num = 12; i < num; i++) { //draw random lasers
                                const angle = 6.28 * i / num + m.cycle * 0.04
                                if (tech.isLaserLens) {
                                    b.laser({ x: m.pos.x + 30 * Math.cos(angle), y: m.pos.y + 30 * Math.sin(angle) }, { x: m.pos.x + 3000 * Math.cos(angle), y: m.pos.y + 3000 * Math.sin(angle) }, tech.laserDamage * 2.5 * b.guns[11].lensDamage)//dmg = tech.laserDamage, reflections = tech.laserReflections, isThickBeam = false, push = 1
                                } else {
                                    b.laser({ x: m.pos.x + 30 * Math.cos(angle), y: m.pos.y + 30 * Math.sin(angle) }, { x: m.pos.x + 3000 * Math.cos(angle), y: m.pos.y + 3000 * Math.sin(angle) }, tech.laserDamage * 2.5)//dmg = tech.laserDamage, reflections = tech.laserReflections, isThickBeam = false, push = 1
                                }

                            }
                        },
                    })
                }
            } else {
                m.fieldCDcycle = m.cycle + m.fieldBlockCD;
            }
            if (!who.isInvulnerable && (m.coupling && m.fieldMode === 0) && b.shotCount() < 200) { //for field emitter iceIX, 2% chance per coupling, +1 ice IX for every 50 coupling
                for (let i = 0, len = Math.ceil(0.02 * m.coupling); i < len; i++) {
                    if (0.02 * m.coupling - i > Math.random()) {
                        const sub = Vector.mult(Vector.normalise(Vector.sub(who.position, m.pos)), (m.fieldRange * m.harmonicRadius) * (0.4 + 0.3 * Math.random())) //m.harmonicRadius should be 1 unless you are standing wave expansion
                        const rad = Vector.rotate(sub, Math.random() - 0.5)
                        const angle = Math.atan2(sub.y, sub.x)
                        b.iceIX(4 + 4 * Math.random(), angle + 3 * (Math.random() - 0.5), Vector.add(m.pos, rad))
                    }
                }
            }
            m.bulletsToBlocks(who)//if deflecting a mob bullet, convert the bullet to a short lived block and fire it
            const unit = Vector.normalise(Vector.sub(player.position, who.position))
            if (tech.deflectDmg) {
                m.deflectDamage(who, m.pos, unit)
            } else {
                m.drawHold(who);
            }
            if (tech.stunField) mobs.statusStun(who, tech.stunField)
            //knock backs
            const massRoot = Math.sqrt(Math.min(12, Math.max(0.15, who.mass))); // masses above 12 can start to overcome the push back
            const pushSpeed = 15 / massRoot
            const pushNeeded = pushSpeed - Vector.dot(Vector.sub(player.velocity, who.velocity), unit) //only push until the mob and player are moving apart at pushSpeed, a mob stays in range for many deflects and each one would stack more speed on both
            if (pushNeeded > 0) {
                Matter.Body.setVelocity(who, Vector.sub(who.velocity, Vector.mult(unit, pushNeeded))) //only along the line to the player, so the mob doesn't get dragged along with the player
                const recoil = Math.min(1, pushNeeded / pushSpeed) * (m.crouch ? 0.1 : 1) * m.blockingRecoil * massRoot
                Matter.Body.setVelocity(player, Vector.add(player.velocity, Vector.mult(unit, recoil)));
            }
            if (who.isUnstable) {
                if (m.fieldCDcycle < m.cycle + 30) m.fieldCDcycle = m.cycle + 10
                who.death();
            }
        }
    },
    deflectDamage(who, from, unit) { //bremsstrahlung and cherenkov radiation, unit points from the mob to the field
        Matter.Body.setVelocity(who, { x: 0.5 * who.velocity.x, y: 0.5 * who.velocity.y });
        if (who.isShielded) {
            for (let i = 0, len = mob.length; i < len; i++) {
                if (mob[i].id === who.shieldID) mob[i].damage(tech.deflectDmg * (tech.isBlockRadiation ? 6 : 2), true)
            }
        } else if (tech.isBlockRadiation) {
            if (who.isMobBullet) {
                who.damage(tech.deflectDmg * 3, true)
            } else {
                mobs.statusDoT(who, tech.deflectDmg * 0.42, 180) //6 ticks over 3 seconds, about 2.5x total
            }
        } else {
            who.damage(tech.deflectDmg, true)
        }
        const step = 40
        ctx.beginPath(); //draw electricity
        for (let i = 0, len = 0.5 * tech.deflectDmg; i < len; i++) {
            let x = from.x - 20 * unit.x;
            let y = from.y - 20 * unit.y;
            ctx.moveTo(x, y);
            for (let j = 0; j < 8; j++) {
                x += step * (-unit.x + 1.5 * (Math.random() - 0.5))
                y += step * (-unit.y + 1.5 * (Math.random() - 0.5))
                ctx.lineTo(x, y);
            }
        }
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#f0f";
        ctx.stroke();
    },
    pushMobsFacing() { // find mobs in range and in direction looking
        for (let i = 0, len = mob.length; i < len; ++i) {
            if (
                Vector.magnitude(Vector.sub(mob[i].position, m.pos)) - mob[i].radius < m.fieldRange &&
                m.lookingAt(mob[i]) &&
                !mob[i].isUnblockable &&
                !Matter.Query.rayAny(map, mob[i].position, m.pos)
            ) {
                mob[i].locatePlayer();
                m.pushMass(mob[i]);

                if (tech.deflectEnergy && !mob[i].isInvulnerable && !mob[i].isShielded) {
                    m.addEnergy(tech.deflectEnergy * level.isReducedRegen)
                    simulation.energyGenGraphic()
                    simulation.energyGenGraphic()
                }
            }
        }
    },
    lookForBlock() { //find body to pickup
        const grabbing = {
            targetIndex: null,
            targetRange: 80 + 70 * Math.max(1, player.scale),
            // lookingAt: false //false to pick up object in range, but not looking at
        };
        for (let i = 0, len = body.length; i < len; ++i) { //closest block you are looking at and can see
            if (body[i].isNotHoldable) continue
            const dist = Vector.magnitude(Vector.sub(body[i].position, m.pos));
            if (dist < grabbing.targetRange + 30 && m.lookingAt(body[i]) && !Matter.Query.rayAny(map, body[i].position, m.pos)) {
                grabbing.targetRange = dist;
                grabbing.targetIndex = i;
            }
        }
        // set pick up target for when mouse is released
        if (body[grabbing.targetIndex]) {
            m.holdingTarget = body[grabbing.targetIndex];
            const drawLookHighlight = () => {
                ctx.beginPath(); //draw on each valid body
                let vertices = m.holdingTarget.vertices;
                ctx.moveTo(vertices[0].x, vertices[0].y);
                for (let j = 1; j < vertices.length; j += 1) {
                    ctx.lineTo(vertices[j].x, vertices[j].y);
                }
                ctx.lineTo(vertices[0].x, vertices[0].y);
                ctx.fillStyle = "rgba(190,215,230," + (0.3 + 0.7 * Math.random()) + ")";
                ctx.fill();

                ctx.globalAlpha = 0.2;
                m.drawHold(m.holdingTarget);
                ctx.globalAlpha = 1;
            };
            if (typeof window !== "undefined" && window.ngonMP && typeof window.ngonMP.withoutVm === "function") {
                window.ngonMP.withoutVm(drawLookHighlight);
            } else {
                drawLookHighlight();
            }
        } else {
            m.holdingTarget = null;
        }
    },
    pickUp() {
        let totalMomentum
        //triggers when a hold target exits and field button is released
        m.isHolding = true;
        if (!m.holdingTarget.isNotHoldable && !m.holdingTarget.isInvulnerable) lastTouchedBlock = m.holdingTarget
        //conserve momentum when player mass changes
        totalMomentum = Vector.add(Vector.mult(player.velocity, player.mass), Vector.mult(m.holdingTarget.velocity, m.holdingTarget.mass))
        Matter.Body.setVelocity(player, Vector.mult(totalMomentum, 1 / (m.defaultMass + m.holdingTarget.mass)));

        m.definePlayerMass(m.holdingMass(m.holdingTarget))
        //make block collide with nothing
        m.holdingTarget.collisionFilter.category = 0;
        m.holdingTarget.collisionFilter.mask = 0;
    },
    wakeCheck() {
        if (m.isTimeDilated) {
            m.isTimeDilated = false;

            function wake(who) {
                for (let i = 0, len = who.length; i < len; ++i) {
                    Matter.Sleeping.set(who[i], false)
                    if (who[i].storeVelocity) {
                        Matter.Body.setVelocity(who[i], { x: who[i].storeVelocity.x, y: who[i].storeVelocity.y })
                        Matter.Body.setAngularVelocity(who[i], who[i].storeAngularVelocity)
                    }
                }
            }
            // if (tech.isFreezeMobs) {
            //     for (let i = 0, len = mob.length; i < len; ++i) {
            //         const ICE_DRAIN = 0.0005
            //         if (m.energy > ICE_DRAIN) m.energy -= ICE_DRAIN;
            //         Matter.Sleeping.set(mob[i], false)
            //         mobs.statusSlow(mob[i], 60)
            //     }
            // } else {
            //     wake(mob);
            // }
            wake(mob);
            wake(body);
            wake(bullet);
        }
    },
    hold() { },
    couplingDescription(couple = m.coupling) {
        switch (m.fieldMode) {
            case 0: //field emitter
                return `<strong>all</strong> applicable effects`
            case 1: //standing wave
                // return `<span style = 'font-size:95%;'><strong>deflecting</strong> condenses +${couple.toFixed(1)} <strong class='color-s' data-help='slow'>ice IX</strong></span>`
                return `+${(couple * 5).toFixed(0)} max <strong class='energy' data-help='energy'>energy</strong>`
            case 2: //perfect diamagnetism
                return `<span style = 'font-size:95%;'><strong>deflecting</strong> condenses ${(0.1 * couple).toFixed(2)} <strong class='color-s' data-help='slow'>ice IX</strong></span>`
            // return `<span style = 'font-size:89%;'><strong>invulnerable</strong> <strong>+${2*couple}</strong> seconds post collision</span>`
            case 3: //negative mass
                return `<strong>${(0.977 ** couple).toFixed(3)}x</strong> <strong class='color-defense' data-help='defense'>damage taken</strong>`
            case 4: //assembler
                return `<strong>+${(1 * couple).toFixed(1)}</strong> <strong class='energy' data-help='energy'>energy</strong> per second`
            case 5: //plasma
                return `<strong>${(1 + 0.02 * couple).toFixed(2)}x</strong> <strong class='color-d' data-help='damage'>damage</strong>`
            case 6: //time dilation
                return `<strong>${(1 + 0.05 * couple).toFixed(2)}x</strong> longer <strong style='letter-spacing: 2px;'>stopped time</strong>` //<strong>movement</strong>, <strong>jumping</strong>, and 
            case 7: //cloaking
                // return `<strong>${(1 + 3.3 * couple).toFixed(3)}x</strong> ambush <strong class='color-d' data-help='damage'>damage</strong>`
                return `<strong>${(1 + 0.06 * couple).toFixed(3)}x</strong> ambush <strong class='color-d' data-help='damage'>damage</strong>`
            case 8: //pilot wave
                return `<strong>${(1 + 0.05 * couple).toFixed(2)}x</strong> <strong class='block' data-help='block'>block</strong> collision <strong class='color-d' data-help='damage'>damage</strong>`
            case 9: //wormhole
                return `<span style = 'font-size:89%;'>after eating <strong class='block' data-help='block'>blocks</strong> <strong>+${(3 * couple).toFixed(0)}</strong> <strong class='energy' data-help='energy'>energy</strong></span>`
            case 10: //grappling hook
                return `<span style="opacity: 1;">${powerUps.orb.ammo(1)}</span> give ${(5 * couple).toFixed(0)}% more ammo`
            case 11: //portal
                return `<span style = 'font-size:89%;'>after going through a ${m.fieldUpgrades[11].text()} <strong>+${couple.toFixed(0)}</strong> <strong class='energy' data-help='energy'>energy</strong></span>`
            case 12: //tachyonic field
                return `+${(couple * 3).toFixed(0)} max <strong class='energy' data-help='energy'>energy</strong>`
            case 13: //singularity field
                return `<strong>${(1 + 0.04 * couple).toFixed(2)}x</strong> anomaly collapse <strong class='color-d' data-help='damage'>damage</strong>`
            case 14: //phase-shift field
                return `<strong>${(1 + 0.04 * couple).toFixed(2)}x</strong> ambush execute <strong class='color-d' data-help='damage'>damage</strong>`
            case 15: //polarity field
                return `<strong>${(1 + 0.04 * couple).toFixed(2)}x</strong> railgun launch <strong class='color-d' data-help='damage'>damage</strong>`
            case 16: //entropy field
                return `<strong>${(1 + 0.04 * couple).toFixed(2)}x</strong> corrosion &amp; plague <strong class='color-d' data-help='damage'>damage</strong>`
            case 17: //resonance field
                return `<strong>${(1 + 0.04 * couple).toFixed(2)}x</strong> sonic echo <strong class='color-d' data-help='damage'>damage</strong>`
            case 18: //stasis field
                return `<strong>+${(4 * couple).toFixed(0)}%</strong> stored shatter <strong class='color-d' data-help='damage'>damage</strong>`
        }
    },
    couplingChange(change = 0) {
        if (change > 0 && level.onLevel !== -1 && m.coupling < 50) simulation.inGameConsole(`<div class="coupling-circle"></div> m.coupling <span class='color-symbol'>+=</span> ${change}`, 60); //level.onLevel !== -1  means not on lore level
        m.coupling += change
        if (m.coupling < 0) {
            //look for coupling power ups on this level and remove them to prevent exploiting tech ejections
            for (let i = powerUp.length - 1; i > -1; i--) {
                if (powerUp[i].name === "coupling") {
                    Matter.Composite.remove(engine.world, powerUp[i]);
                    powerUp.splice(i, 1);
                    m.coupling += 1
                    if (!(m.coupling < 0)) break
                }
            }
            m.coupling = 0 //can't go negative
        }
        m.setMaxEnergy(false);
        // m.setMaxHealth();
        m.setFieldRegen()
        mobs.setMobSpawnHealth();
        powerUps.setPowerUpMode();

        // if ((m.fieldMode === 0 || m.fieldMode === 9) && !build.isExperimentSelection && !simulation.isTextLogOpen) simulation.circleFlare(0.4);
    },
    setField(index) {
        // console.log("field mode: ", index)
        if (isNaN(index)) { //find index by name
            let found = false
            for (let i = 0; i < m.fieldUpgrades.length; i++) {
                if (index === m.fieldUpgrades[i].name) {
                    index = i;
                    found = true;
                    break;
                }
            }
            if (!found) return //if you can't find the field don't give a field to avoid game crash
        }
        if (index > 0 && m.fieldUpgrades[index] && typeof window !== "undefined" && window.ngonMP && typeof window.ngonMP.isItemBanned === "function" && window.ngonMP.isItemBanned("field", m.fieldUpgrades[index].name)) {
            return;
        }
        window.removeEventListener("keydown", m.fieldEvent);
        if (m.fieldUpgrades[8].collider) {
            Matter.Composite.remove(engine.world, m.fieldUpgrades[8].collider);
            m.fieldUpgrades[8].collider = null
        }
        m.fieldUpgrades[11].clear() //remove portals
        m.fieldUpgrades[m.fieldMode].onExit?.()
        m.fieldMode = index;
        document.getElementById("field").innerHTML = m.fieldUpgrades[index].name
        m.setHoldDefaults();
        m.fieldUpgrades[index].effect();
        b.setFireCD() //time dilation's faster fire rate only applies while it's the field
        b.setFireMethod() //the portal field uses the fire button
        simulation.inGameConsole(`${powerUps.orb.field()} <span class='color-var'>m</span>.setField("<strong class='color-text'>${m.fieldUpgrades[m.fieldMode].name}</strong>")<br>input.key.field<span class='color-symbol'>:</span> ["<span class='color-text'>${input.key.field}</span>"]`);
        if (m.fieldMode === 1) simulation.inGameConsole(`m<span class='color-symbol'>.</span>fieldUpgrades<span class='color-symbol'>[1]</span>energyHealthRatio <span class='color-symbol'>=</span> ${m.fieldUpgrades[1].energyHealthRatio} &nbsp; &nbsp; <em style="float: right;font-family: monospace;font-size: 1rem;color: #055;">←←↓→→↓</em>`);
        if (m.fieldMode === 2) simulation.inGameConsole(`m<span class='color-symbol'>.</span>fieldPosition<span class='color-symbol'>+=</span>10 &nbsp; &nbsp; <em style="float: right;font-family: monospace;font-size: 1rem;color: #055;">← → ← → ↧</em>`);
        if (m.fieldMode === 3) simulation.inGameConsole(`body<span class='color-symbol'>[i].</span>force <span class='color-symbol'>=</span> push &nbsp; &nbsp; <em style="float: right;font-family: monospace;font-size: 1rem;color: #055;">←↑→↑↑</em>`);
        if (m.fieldMode === 4) simulation.inGameConsole(`simulation<span class='color-symbol'>.</span>molecularMode <span class='color-symbol'>=</span> ${m.fieldUpgrades[4].modeText()} &nbsp; &nbsp; <em style="float: right;font-family: monospace;font-size: 1rem;color: #055;">↓→↓←↑↑↓</em>`);
        if (m.fieldMode === 5) simulation.inGameConsole(`m<span class='color-symbol'>.</span>fieldUpgrades<span class='color-symbol'>[5].</span>isHighPower <span class='color-symbol'>=</span> ${m.fieldUpgrades[5].isHighPower} &nbsp; &nbsp; <em style="float: right;font-family: monospace;font-size: 1rem;color: #055;">←↓→→↓</em>`);
        if (m.fieldMode === 6) simulation.inGameConsole(`m<span class='color-symbol'>.</span>history<span class='color-symbol'>[(</span>m<span class='color-symbol'>.</span>cycle<span class='color-symbol'>-</span>200<span class='color-symbol'>)</span><span class='color-symbol'>%</span>600<span class='color-symbol'>]</span> <em style="float: right;font-family: monospace;font-size: 0.9rem;color: #055;">←↓→↑←↓→↑</em>`);
        if (m.fieldMode === 7) simulation.inGameConsole(`<strong>4</strong><span class='color-symbol'>→</span><strong>5.5x</strong> <strong class='color-cloaked' data-help='cloaking'>decloaking</strong> <strong class='color-d' data-help='damage'>damage</strong> <em style="float: right;font-family: monospace;font-size: 1rem;color: #055;">↑↓←↓→</em>`);
        if (m.fieldMode === 8) simulation.inGameConsole(`Composite<span class='color-symbol'>.</span>add<span class='color-symbol'>(</span>engine.world<span class='color-symbol'>,</span> block<span class='color-symbol'>)</span> <em style ="float: right; font-family: monospace;font-size:1rem;color:#055;">↓↓→↓←↓↓</em>`);
        if (m.fieldMode === 9) simulation.inGameConsole(`simulation<span class='color-symbol'>.</span>setPosition<span class='color-symbol'>({</span>x<span class='color-symbol'>:</span>0<span class='color-symbol'>,</span> y<span class='color-symbol'>:</span>0<span class='color-symbol'>})</span> <em style ="float: right; font-family: monospace;font-size:1rem;color:#055;">↓↓↓↑↓</em>`);
        if (m.fieldMode === 11) simulation.inGameConsole(`portals<span class='color-symbol'>.</span>isViewOn <span class='color-symbol'>=</span> ${m.fieldUpgrades[11].isPreview} &nbsp; &nbsp; <em style="float: right;font-family: monospace;font-size: 1rem;color: #055;">↑↓↑↓↑</em>`);
        if (m.fieldMode === 10) simulation.inGameConsole(`Matter<span class='color-symbol'>.</span>Body<span class='color-symbol'>.</span>setPosition<span class='color-symbol'>(</span>player<span class='color-symbol'>,{</span>x<span class='color-symbol'>:</span>0<span class='color-symbol'>,</span>y<span class='color-symbol'>:</span>0<span class='color-symbol'>})</span> <em style ="float: right; font-family: monospace;font-size:1rem;color:#055;">↑↑↓↓</em>`);
    },
    fieldEvent: null,
    fieldUpgrades: [
        {
            name: "field emitter",
            descriptionFunction() {
                return `<em>initial field</em><br>use <strong class='energy' data-help='energy'>energy</strong> to <strong>deflect</strong> mobs and <strong>throw</strong> <strong class='block' data-help='block'>blocks</strong>
        <br><strong>6</strong> <strong class='energy' data-help='energy'>energy</strong> per second`
            }, //            <br><strong>100</strong> max <strong class='energy' data-help='energy'>energy</strong>
            effect: () => {
                m.hold = function () {
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if ((input.field && m.fieldCDcycle < m.cycle)) { //not hold but field button is pressed
                        if (m.energy > m.fieldRegen) m.energy -= m.fieldRegen
                        m.grabPowerUp();
                        m.lookForBlock();
                        if (m.energy > m.minEnergyToDeflect) {
                            m.drawField();
                            m.pushMobsFacing();
                        }
                    } else if (input.pickup && m.fieldCDcycle < m.cycle) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                    } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) { //holding, but field button is released
                        m.pickUp();
                    } else {
                        m.holdingTarget = null; //clears holding target (this is so you only pick up right after the field button is released and a hold target exists)
                    }
                    m.drawRegenEnergy()
                }
            }
        },
        {
            name: "standing wave",
            descriptionFunction() {
                return `<strong>3</strong> oscillating <strong>shields</strong> are permanently active
            <br><strong>+150</strong> max <strong class='energy' data-help='energy'>energy</strong>
            <br><strong>6</strong> <strong class='energy' data-help='energy'>energy</strong> per second<em style ="float: right; font-family: monospace;font-size:1rem;color:#fff;">←←↓→→↓</em>`
            },
            keyLog: [null, null, null, null, null, null],
            energyHealthRatio: 1,
            drainCD: 0,
            blockAround(radius) { //360 block, only the first deflect every 15 cycles costs energy
                for (let i = 0, len = mob.length; i < len; ++i) {
                    if (Vector.magnitude(Vector.sub(mob[i].position, m.pos)) - mob[i].radius < radius && !mob[i].isUnblockable) {
                        mob[i].locatePlayer();
                        if (this.drainCD > m.cycle) {
                            m.pushMass(mob[i], 0);
                        } else {
                            m.pushMass(mob[i]);
                            this.drainCD = m.cycle + 15
                        }
                    }
                }
            },
            effect: () => {
                //store event function so it can be found and removed in m.setField()
                m.fieldEvent = function (event) {
                    m.fieldUpgrades[m.fieldMode].keyLog.shift() //remove first element
                    m.fieldUpgrades[m.fieldMode].keyLog.push(event.code) //add new key to end
                    const patternA = ["ArrowLeft", "ArrowLeft", "ArrowDown", "ArrowRight", "ArrowRight", "ArrowDown"]
                    const patternB = [input.key.left, input.key.left, input.key.down, input.key.right, input.key.right, input.key.down]
                    const arraysEqual = (a, b) => a.length === b.length && a.every((val, i) => val === b[i]);
                    if (arraysEqual(m.fieldUpgrades[m.fieldMode].keyLog, patternA) || arraysEqual(m.fieldUpgrades[m.fieldMode].keyLog, patternB)) {


                        // m.maxHealth = m.health = 1//10000000
                        // m.displayHealth();
                        // m.immuneCycle = Infinity //you can't take damage
                        // m.maxEnergy = m.energy = 10000000

                        if (m.fieldUpgrades[1].energyHealthRatio === 1) {
                            m.fieldUpgrades[1].energyHealthRatio = 2
                        } else if (m.fieldUpgrades[1].energyHealthRatio === 2) {
                            m.fieldUpgrades[1].energyHealthRatio = 0.5
                        } else {
                            m.fieldUpgrades[1].energyHealthRatio = 1
                        }
                        m.setMaxEnergy()
                        m.setMaxHealth()
                        m.displayHealth()
                        simulation.inGameConsole(`m<span class='color-symbol'>.</span>fieldUpgrades<span class='color-symbol'>[1]</span>energyHealthRatio <span class='color-symbol'>=</span> ${m.fieldUpgrades[1].energyHealthRatio} &nbsp; &nbsp; <em style="float: right;font-family: monospace;font-size: 1rem;color: #fff;">←←↓→→↓</em>`);
                    }
                }
                window.addEventListener("keydown", m.fieldEvent);


                m.fieldBlockCD = 0;
                m.blockingRecoil = 1 //4 is normal
                m.fieldRange = 185
                m.fieldShieldingScale = 1.6 * Math.pow(0.5, (tech.harmonics - 2))
                // m.fieldHarmReduction = 0.66; //33% reduction

                m.harmonic3Phase = () => { //normal standard 3 different 2-d circles
                    const fieldRange1 = (0.75 + 0.3 * Math.sin(m.cycle / 23)) * m.fieldRange * m.harmonicRadius
                    const fieldRange2 = (0.68 + 0.37 * Math.sin(m.cycle / 37)) * m.fieldRange * m.harmonicRadius
                    const fieldRange3 = (0.7 + 0.35 * Math.sin(m.cycle / 47)) * m.fieldRange * m.harmonicRadius
                    const netFieldRange = Math.max(fieldRange1, fieldRange2, fieldRange3)
                    ctx.fillStyle = "rgba(110,170,200," + Math.min(0.45, (0.05 + 0.6 * m.energy * (0.1 + 0.11 * Math.random()))) + ")";
                    ctx.beginPath();
                    ctx.arc(m.pos.x, m.pos.y, fieldRange1, 0, 2 * Math.PI);
                    ctx.fill();
                    ctx.beginPath();
                    ctx.arc(m.pos.x, m.pos.y, fieldRange2, 0, 2 * Math.PI);
                    ctx.fill();
                    ctx.beginPath();
                    ctx.arc(m.pos.x, m.pos.y, fieldRange3, 0, 2 * Math.PI);
                    ctx.fill();
                    m.fieldUpgrades[1].blockAround(netFieldRange)
                }
                m.harmonicRadius = 1 //for smoothing function when player holds mouse (for harmonicAtomic)
                m.harmonicAtomic = () => { //several ellipses spinning about different axises
                    const rotation = simulation.cycle * 0.0031
                    const phase = simulation.cycle * 0.023
                    const radius = m.fieldRange * m.harmonicRadius
                    ctx.lineWidth = 1;
                    ctx.strokeStyle = "rgba(110,170,200,0.8)"
                    ctx.fillStyle = "rgba(110,170,200," + Math.min(0.5, 0.6 * m.energy * (0.11 + 0.1 * Math.random()) * (3 / tech.harmonics)) + ")";
                    // ctx.fillStyle = "rgba(110,170,200," + Math.min(0.7, m.energy * (0.22 - 0.01 * tech.harmonics) * (0.5 + 0.5 * Math.random())) + ")";
                    for (let i = 0; i < tech.harmonics; i++) {
                        ctx.beginPath();
                        ctx.ellipse(m.pos.x, m.pos.y, radius * Math.abs(Math.sin(phase + i / tech.harmonics * Math.PI)), radius, rotation + i / tech.harmonics * Math.PI, 0, 2 * Math.PI);
                        ctx.fill();
                        ctx.stroke();
                    }
                    m.fieldUpgrades[1].blockAround(radius)
                }
                if (tech.harmonics === 2) {
                    m.harmonicShield = m.harmonic3Phase
                } else {
                    m.harmonicShield = m.harmonicAtomic
                }
                m.hold = function () {
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if ((input.field) && m.fieldCDcycle < m.cycle) { //not hold but field button is pressed
                        if (m.energy > m.fieldRegen) m.energy -= m.fieldRegen
                        m.grabPowerUp();
                        m.lookForBlock();
                    } else if (input.pickup && m.fieldCDcycle < m.cycle) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                    } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) { //holding, but field button is released
                        m.pickUp();
                    } else {
                        m.holdingTarget = null; //clears holding target (this is so you only pick up right after the field button is released and a hold target exists)
                    }
                    if (m.energy > m.minEnergyToDeflect && m.fieldCDcycle < m.cycle) {
                        if (tech.isStandingWaveExpand) {
                            if (input.field) {
                                // const oldHarmonicRadius = m.harmonicRadius
                                m.harmonicRadius = 0.99 * m.harmonicRadius + 0.01 * 4
                                // m.energy -= 0.1 * (m.harmonicRadius - oldHarmonicRadius)
                            } else {
                                m.harmonicRadius = 0.994 * m.harmonicRadius + 0.006
                            }
                        }
                        if (!simulation.isTimeSkipping) m.harmonicShield()
                    }
                    m.drawRegenEnergy()
                }
            }
        },
        {
            name: "perfect diamagnetism",
            descriptionFunction() {
                return `<strong>deflecting</strong> does not drain <strong class='energy' data-help='energy'>energy</strong><br><strong>shield</strong> persists while inactive<br><strong>5</strong> <strong class='energy' data-help='energy'>energy</strong> per second<em style ="float: right; font-family: monospace;font-size:1rem;color:#fff;">← → ← → ↧</em>`
            },
            membraneRange(stacks) { return 185 * 1.48 ** stacks },
            membraneArc(stacks) { return 0.35 + stacks * 11 / 360 },
            rayScale(stacks) { return [1, 1.5, 2.5, 5][Math.min(stacks, 3)] },
            keyLog: [null, null, null, null, null],
            effect: () => {
                //store event function so it can be found and removed in m.setField()
                m.fieldEvent = function (event) {
                    m.fieldUpgrades[m.fieldMode].keyLog.shift() //remove first element
                    m.fieldUpgrades[m.fieldMode].keyLog.push(event.code) //add new key to end
                    const patternA = ["ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "ArrowDown"]
                    const patternB = [input.key.left, input.key.right, input.key.left, input.key.right, input.key.down]
                    const arraysEqual = (a, b) => a.length === b.length && a.every((val, i) => val === b[i]);
                    if (arraysEqual(m.fieldUpgrades[m.fieldMode].keyLog, patternA) || arraysEqual(m.fieldUpgrades[m.fieldMode].keyLog, patternB)) {
                        simulation.ephemera.push({
                            do() {
                                //check if touching map
                                const a = 0.5  //reduces arc to put collision line in middle of field
                                const upper = {
                                    x: m.fieldPosition.x + m.fieldRange * Math.cos(m.fieldAngle + a * Math.PI * m.fieldArc),
                                    y: m.fieldPosition.y + m.fieldRange * Math.sin(m.fieldAngle + a * Math.PI * m.fieldArc)
                                }
                                const lower = {
                                    x: m.fieldPosition.x + m.fieldRange * Math.cos(m.fieldAngle - a * Math.PI * m.fieldArc),
                                    y: m.fieldPosition.y + m.fieldRange * Math.sin(m.fieldAngle - a * Math.PI * m.fieldArc)
                                }
                                // ctx.beginPath();
                                // ctx.moveTo(upper.x, upper.y);
                                // ctx.lineTo(lower.x, lower.y);
                                // ctx.lineWidth = 1;
                                // ctx.strokeStyle = "#f0f";
                                // ctx.stroke();
                                if (!input.down || Matter.Query.rayAny(tech.isRay ? map.filter(who => !who.isRay) : map, upper, lower, 35)) simulation.removeEphemera(this) //tech: ray's own line isn't in the way
                                m.fieldPosition.x += 10 * Math.cos(m.fieldAngle) //moved in place, so tech: ray still knows the player placed this field
                                m.fieldPosition.y += 10 * Math.sin(m.fieldAngle)
                            },
                        })


                    }
                }
                window.addEventListener("keydown", m.fieldEvent);


                m.fieldMeterColor = "#48f" //"#0c5"
                m.fieldShieldingScale = 0;
                m.fieldBlockCD = 3;
                m.grabPowerUpRange2 = 10000000
                m.fieldPosition = { x: m.pos.x, y: m.pos.y }
                m.fieldAngle = m.angle
                //versions of the field, tech picks which one is used in version()
                //draw(where, angle, isAttached) draws the field and remembers its shape
                //touch(position, radius) checks if a circle is touching the field, and returns null or how it gets pushed:
                //unit points from the circle to the field, dist is how far outside the field the circle's center is, contact is where electricity starts, ice() is where ice IX forms
                const versions = {
                    membrane: { //the default, the field squishes against the map, ray casts find how far it can reach in each direction
                        //Meissner effect shares these size rules with its description
                        range: m.fieldUpgrades[2].membraneRange,
                        arc: m.fieldUpgrades[2].membraneArc, //fraction of a full turn the field spans
                        hover(stacks) { return 0.5 + 0.16 * stacks }, //upward push while falling with the field on, in units of gravity
                        gap: 3, //the map pushes the field this far away from it
                        rounding: 0.4, //radians, how far around the map the field curves
                        softness: 4, //each field line follows a smoothed copy of the edge, deeper lines are smoother, in points along the edge
                        lines: 5, //field lines behind the edge, each one closer to the player
                        pointStep: 0.03, //radians between points along the edge
                        rayStep: 0.05, //radians between rays, the rounding smooths out the space between them
                        draw(where, angle, isAttached, widen = 1) { //widen stretches the field sideways while the tip and ends stay put, so the center moves behind where and the field gets flatter
                            const depth = m.fieldRange * (1 - Math.cos(Math.PI * m.fieldArc)) //from the straight line between the ends out to the tip
                            const halfWidth = widen * m.fieldRange * Math.sin(Math.PI * m.fieldArc)
                            const range = (halfWidth * halfWidth + depth * depth) / (2 * depth) //radius of the circle through the tip and both ends
                            const halfArc = Math.atan2(halfWidth, range - depth)
                            const back = range - m.fieldRange
                            where = { x: where.x - back * Math.cos(angle), y: where.y - back * Math.sin(angle) }
                            const count = Math.ceil(2 * halfArc / this.pointStep) //points along the edge
                            const step = 2 * halfArc / count
                            const cos = Math.cos(angle)
                            const sin = Math.sin(angle)
                            const reach = range + this.gap
                            const nearby = [] //map close enough to touch the field
                            for (let i = 0, len = map.length; i < len; i++) {
                                const bounds = map[i].bounds
                                if (bounds.max.x > where.x - reach && bounds.min.x < where.x + reach && bounds.max.y > where.y - reach && bounds.min.y < where.y + reach) nearby.push(map[i])
                            }

                            //each point on the edge reaches as far as it can, then curves smoothly around anything closer nearby
                            const edge = new Array(count + 1).fill(range) //radius of each point along the outer edge of the field
                            if (nearby.length) {
                                const dent = (a) => { //cast a ray at angle a, relative to the field's angle, and dent the edge points around it if it hits the map
                                    const best = vertexCollision(where, { x: where.x + reach * Math.cos(angle + a), y: where.y + reach * Math.sin(angle + a) }, [nearby])
                                    if (!best.who) return
                                    const depth = range - Math.max(0, Math.sqrt(best.dist2) - this.gap)
                                    const first = Math.max(0, Math.ceil((a - this.rounding + halfArc) / step))
                                    const last = Math.min(count, Math.floor((a + this.rounding + halfArc) / step))
                                    for (let i = first; i <= last; i++) {
                                        const da = (-halfArc + i * step - a) / this.rounding
                                        const bump = (1 - da * da) * (1 - da * da) //1 at the ray, smoothly down to 0 at rounding
                                        const d = range - depth * bump
                                        if (d < edge[i]) edge[i] = d
                                    }
                                }
                                const rays = Math.ceil((2 * halfArc + 2 * this.rounding) / this.rayStep) //map just past the edges of the field still bends it
                                for (let i = 0; i <= rays; i++) dent(-halfArc - this.rounding + i * (2 * halfArc + 2 * this.rounding) / rays)
                                for (let i = 0, len = nearby.length; i < len; i++) { //rays just to each side of corners, so the field moves smoothly around them
                                    const vertices = nearby[i].vertices
                                    for (let j = 0, vLen = vertices.length; j < vLen; j++) {
                                        const dx = vertices[j].x - where.x
                                        const dy = vertices[j].y - where.y
                                        if (dx * dx + dy * dy > reach * reach) continue
                                        const a = Math.atan2(dy * cos - dx * sin, dx * cos + dy * sin) //the corner's angle, relative to the field's angle
                                        if (Math.abs(a) < halfArc + this.rounding) {
                                            dent(a - 0.001)
                                            dent(a + 0.001)
                                        }
                                    }
                                }
                            }

                            //draw
                            const dirX = [] //direction from the center to each point along the edge
                            const dirY = []
                            const turnCos = Math.cos(step)
                            const turnSin = Math.sin(step)
                            dirX[0] = Math.cos(angle - halfArc)
                            dirY[0] = Math.sin(angle - halfArc)
                            for (let i = 1; i <= count; i++) { //each point turns the last one by a step
                                dirX[i] = dirX[i - 1] * turnCos - dirY[i - 1] * turnSin
                                dirY[i] = dirY[i - 1] * turnCos + dirX[i - 1] * turnSin
                            }
                            const total = [0] //running total of the edge, for smoothing
                            for (let i = 0; i <= count; i++) total[i + 1] = total[i] + edge[i]
                            const smooth = (i, w) => { //average of the edge within w points of i, past the ends counts as the end point
                                const lo = i - w
                                const hi = i + w
                                let sum = total[Math.min(count, hi) + 1] - total[Math.max(0, lo)]
                                if (lo < 0) sum -= lo * edge[0]
                                if (hi > count) sum += (hi - count) * edge[count]
                                return sum / (2 * w + 1)
                            }
                            const chord = [] //how far out the straight line between the two ends of the field is in each direction, as a fraction of the edge
                            for (let i = 0; i <= count; i++) chord[i] = Math.cos(halfArc) / Math.cos(-halfArc + i * step)
                            const isDim = isAttached && m.holdingTarget //dimmer when a block is in reach
                            if (tech.isFloatEnergy) { //tech: Hall effect, overlapping faded fills like the railgun charging, so you can see you have it
                                ctx.fillStyle = `rgba(50, 0, 140, ${isDim ? 0.03 + 0.01 * Math.random() : 0.065 + 0.01 * Math.random()})` //a slight flicker, like the edge of the lines
                                for (let k = 1; k <= this.lines; k++) { //each fill reaches in from the edge to a field line, so they all overlap at the edge
                                    const f = k / (this.lines + 1)
                                    ctx.beginPath();
                                    for (let i = 0; i <= count; i++) ctx.lineTo(where.x + edge[i] * dirX[i], where.y + edge[i] * dirY[i])
                                    for (let i = count; i >= 0; i--) {
                                        const r = Math.min(edge[i], smooth(i, k * this.softness) * (1 - f + f * chord[i]))
                                        ctx.lineTo(where.x + r * dirX[i], where.y + r * dirY[i])
                                    }
                                    ctx.fill();
                                }
                                return
                            }
                            const color = "0, 115, 239"//"91, 158, 230"//"110,180,255"
                            // "rgb(0, 115, 239)"
                            ctx.lineWidth = 2;
                            for (let k = 1; k <= this.lines; k++) { //field lines, they all meet at the ends of the field like lines between two poles
                                const f = k / (this.lines + 1) //0 at the edge, 1 at the straight line between the ends
                                ctx.beginPath();
                                for (let i = 0; i <= count; i++) {
                                    const r = Math.min(edge[i], smooth(i, k * this.softness) * (1 - f + f * chord[i]))
                                    ctx.lineTo(where.x + r * dirX[i], where.y + r * dirY[i])
                                }
                                // console.log(f)
                                ctx.strokeStyle = `rgba(${color}, ${(isDim ? 0.25 : 0.55) * (1 - 0.9 * f)})`
                                ctx.stroke();
                            }
                            ctx.lineWidth = 4; //the edge
                            ctx.strokeStyle = `rgba(${color}, ${isDim ? 0.35 + 0.05 * Math.random() : 0.4 + 0.5 * Math.random()})`
                            ctx.beginPath();
                            for (let i = 0; i <= count; i++) ctx.lineTo(where.x + edge[i] * dirX[i], where.y + edge[i] * dirY[i])
                            ctx.stroke();
                        },
                        touch(position, radius) { //the whole circle the field could reach, without the dents
                            const sub = Vector.sub(position, m.fieldPosition)
                            const out = Vector.normalise(sub)
                            const dist = Vector.magnitude(sub) - m.fieldRange
                            if (dist > radius || Vector.dot({ x: Math.cos(m.fieldAngle), y: Math.sin(m.fieldAngle) }, out) <= m.fieldThreshold || Matter.Query.rayAny(map, position, m.fieldPosition)) return null
                            return {
                                unit: Vector.neg(out),
                                dist,
                                contact: m.fieldPosition,
                                ice() {
                                    const angle = m.fieldAngle + 4 * m.fieldArc * (Math.random() - 0.5)
                                    const r = m.fieldRange * (0.6 + 0.3 * Math.random())
                                    return { angle, position: Vector.add(m.fieldPosition, { x: r * Math.cos(angle), y: r * Math.sin(angle) }) }
                                }
                            }
                        },
                    },
                    ray: { //tech: ray, a straight line in front of the eye that stops flush against the map
                        lengthScale: m.fieldUpgrades[2].rayScale, //Meissner effect's total length for each stack count
                        farther: 0.2, //only this part of the extra length moves the line farther from the eye, the rest makes it span a wider arc
                        base: null,
                        shape(stacks) { //distance from the eye to the middle of the line, and half the line's length
                            if (!this.base) { //without tech the line is as wide as rays spread across a 0.35 arc would reach on average, and far enough away that evenly spaced spots on it average 180 from the eye
                                const n = this.rays
                                const halfArc = Math.PI * 0.35
                                let spread = 0 //half the line's length compared to its distance from the eye
                                let even = 0
                                for (let i = 0; i < n; i++) {
                                    const u = 2 * i / (n - 1) - 1 //-1 to 1 along the line
                                    spread += Math.abs(Math.tan(halfArc * u))
                                    even += Math.abs(u)
                                }
                                spread /= even
                                let sum = 0
                                for (let i = 0; i < n; i++) sum += Math.hypot(1, spread * (2 * i / (n - 1) - 1))
                                const distance = 180 * n / sum
                                this.base = { distance, halfLength: distance * spread }
                            }
                            const length = this.lengthScale(stacks)
                            return { distance: this.base.distance * (1 + this.farther * (length - 1)), halfLength: this.base.halfLength * length }
                        },
                        range(stacks) { //average distance from the eye to spots along the line
                            const { distance, halfLength } = this.shape(stacks)
                            let sum = 0
                            for (let i = 0; i < this.rays; i++) sum += Math.hypot(distance, halfLength * (2 * i / (this.rays - 1) - 1))
                            return sum / this.rays
                        },
                        arc(stacks) { //fraction of a full turn the line spans, seen from the eye, a longer line spans a wider arc
                            const { distance, halfLength } = this.shape(stacks)
                            const base = this.shape(0)
                            return 0.35 + (Math.atan2(halfLength, distance) - Math.atan2(base.halfLength, base.distance)) / Math.PI
                        },
                        hover() { return 0 }, //the line doesn't float
                        rays: 15, //spots along the line the eye checks to see which parts of the line it can see
                        growTime: 10, //cycles for the line to shoot out after the field button is pressed
                        growth: 1, //how far out the line has shot while the field button is down, 0 to 1
                        growCycle: 0,
                        drawCycle: 0, //touch() only uses the line if it was drawn this cycle
                        pieces: [], //the straight pieces of the line drawn this cycle, { a, b } are the ends
                        origin: null, //the eye the line was drawn from
                        reach: 0, //distance from the eye to the ends of the line
                        solid: [], //the map without the line's own walls, for line of sight
                        lineWidth: 3,
                        band: 17, //width of the faded band on the eye's side of the line left behind after releasing the field, the band and the line are a wall you can stand on
                        walls: [], //map bodies under the line left behind, they collide with the player, bullets, and lasers
                        wallKey: "", //where the walls were made, so they are only remade when the line moves
                        wallMap: null, //levels that rebuild the map replace the map array, which removes the walls
                        wallCycle: 0,
                        wallWatcher: null,
                        placed: null, //m.fieldPosition when the player last released the field, only a line the player placed is left behind, not one placed by a new level or a new field
                        setWalls(pieces, eye) {
                            this.wallCycle = m.cycle
                            if (this.wallMap !== map) { //the old walls went with the old map
                                this.wallMap = map
                                this.walls = []
                                this.wallKey = ""
                            }
                            let key = ""
                            for (const { a, b } of pieces) key += `${Math.round(a.x)},${Math.round(a.y)},${Math.round(b.x)},${Math.round(b.y)} `
                            if (key === this.wallKey) return
                            this.clearWalls()
                            this.wallKey = key
                            for (const { a, b } of pieces) {
                                const dx = b.x - a.x
                                const dy = b.y - a.y
                                const length = Math.sqrt(dx * dx + dy * dy)
                                if (length < 1) continue
                                const thickness = this.band + this.lineWidth / 2 //from the far edge of the line to the inside edge of the band
                                const shift = (eye.x - a.x) * dy - (eye.y - a.y) * dx > 0 ? 0.5 * (this.band - this.lineWidth / 2) / length : -0.5 * (this.band - this.lineWidth / 2) / length //toward the eye
                                const who = Bodies.rectangle((a.x + b.x) / 2 + dy * shift, (a.y + b.y) / 2 - dx * shift, length, thickness, {
                                    angle: Math.atan2(dy, dx),
                                    isStatic: true,
                                    collisionFilter: { category: cat.map, mask: cat.player | cat.bullet | cat.mobBullet }, //lasers find it in map, mobs and blocks pass through
                                    isRay: true,
                                })
                                if (Matter.Query.collides(who, [playerBody, playerHead]).some(hit => hit.depth > 15)) { //never make a wall inside the player, try again next cycle, standing on it or the line moving into the player a little is fine
                                    this.wallKey = ""
                                    continue
                                }
                                Composite.add(engine.world, who)
                                map.push(who)
                                this.walls.push(who)
                            }
                            if (!simulation.ephemera.includes(this.wallWatcher)) {
                                const ray = this
                                this.wallWatcher = { //removes the walls when the line isn't left behind anymore, like after switching fields
                                    name: "ray walls",
                                    do() {
                                        if (ray.wallCycle < m.cycle - 1) {
                                            ray.clearWalls()
                                            simulation.removeEphemera(this)
                                        }
                                    },
                                }
                                simulation.ephemera.push(this.wallWatcher)
                            }
                        },
                        clearWalls() {
                            for (const who of this.walls) {
                                Composite.remove(engine.world, who)
                                const index = map.indexOf(who)
                                if (index !== -1) map.splice(index, 1)
                            }
                            this.walls = []
                            this.wallKey = ""
                        },
                        draw(center, angle, isAttached) {
                            if (!isAttached && this.placed !== m.fieldPosition) { //nothing is left behind until the player places a line, so every line you see is solid
                                this.clearWalls()
                                return
                            }
                            const cos = Math.cos(angle)
                            const sin = Math.sin(angle)
                            const eye = 15 * player.scale
                            const where = { x: center.x + eye * cos, y: center.y + eye * sin } //everything comes out of the player's eye
                            const n = this.rays
                            if (isAttached) { //the line shoots out when the field button is pressed
                                if (this.growCycle !== m.cycle - 1) this.growth = 0
                                this.growCycle = m.cycle
                                this.growth = Math.min(1, this.growth + 1 / this.growTime)
                            }
                            const growth = isAttached ? this.growth : 1 //the field left behind after releasing is always full size
                            const { distance, halfLength } = this.shape(tech.meissnerCount)
                            const spread = halfLength / distance //half the line's length compared to its distance from the eye
                            const lineDist = distance * growth //distance from the eye to the line
                            const reach = lineDist * Math.hypot(1, spread) //distance from the eye to the ends of the line
                            const nearby = [] //map close enough to touch the field
                            for (let i = 0, len = map.length; i < len; i++) {
                                const bounds = map[i].bounds
                                if (bounds.max.x > where.x - reach && bounds.min.x < where.x + reach && bounds.max.y > where.y - reach && bounds.min.y < where.y + reach && !map[i].isRay) nearby.push(map[i])
                            }
                            const start = { x: where.x + lineDist * (cos + spread * sin), y: where.y + lineDist * (sin - spread * cos) } //the ends of the line
                            const end = { x: where.x + lineDist * (cos - spread * sin), y: where.y + lineDist * (sin + spread * cos) }
                            const dx = end.x - start.x
                            const dy = end.y - start.y
                            const at = (t) => ({ x: start.x + t * dx, y: start.y + t * dy }) //t is 0 to 1 along the line

                            //cut the line where it goes in and out of the map
                            const cuts = [0]
                            if (nearby.length) {
                                const step = 0.5 / Math.sqrt(dx * dx + dy * dy) //half a px, to start the next cast just past the last one
                                for (let t = 0, k = 0; t < 1 && k < 30; k++) {
                                    const best = vertexCollision(at(t), end, [nearby])
                                    if (!best.who) break
                                    t = ((best.x - start.x) * dx + (best.y - start.y) * dy) / (dx * dx + dy * dy)
                                    cuts.push(t)
                                    t += step
                                }
                            }
                            cuts.push(1)
                            //a stretch of the line outside the map is drawn if the eye can see a spot on it
                            const pieces = []
                            for (let k = 0; k < cuts.length - 1; k++) {
                                const a = cuts[k]
                                const b = cuts[k + 1]
                                if (nearby.length && Matter.Query.point(nearby, at((a + b) / 2)).length) continue //inside the map
                                for (let i = Math.ceil(a * (n - 1)); i <= b * (n - 1); i++) {
                                    if (!nearby.length || !vertexCollision(where, at(i / (n - 1)), [nearby]).who) {
                                        pieces.push({ a: at(a), b: at(b) })
                                        break
                                    }
                                }
                            }
                            if (isAttached) {
                                this.clearWalls()
                                this.placed = m.fieldPosition
                            } else {
                                this.setWalls(pieces, where)
                            }
                            this.drawCycle = m.cycle
                            this.pieces = pieces
                            this.origin = where
                            this.reach = reach
                            this.solid = this.walls.length ? map.filter(who => !who.isRay) : map

                            //draw
                            const color = m.fieldMeterColor //the line matches the energy bar
                            const fromEye = (p) => { //the edge of the eye, on the way to p
                                const sx = p.x - where.x
                                const sy = p.y - where.y
                                const scale = 4 * player.scale / Math.sqrt(sx * sx + sy * sy)
                                return { x: where.x + sx * scale, y: where.y + sy * scale }
                            }
                            for (const { a, b } of pieces) {
                                ctx.beginPath();
                                if (isAttached) { //while the field button is down, fill from the eye out to the line
                                    const first = fromEye(a)
                                    const last = fromEye(b)
                                    ctx.moveTo(first.x, first.y)
                                    ctx.lineTo(a.x, a.y)
                                    ctx.lineTo(b.x, b.y)
                                    ctx.lineTo(last.x, last.y)
                                    ctx.fillStyle = "rgba(91, 151, 255, 0.12)"
                                } else { //a faded band on the inside of the line of the field left behind, so the solid edge faces the way the field pushes
                                    const length = Math.hypot(b.x - a.x, b.y - a.y)
                                    const sign = (where.x - a.x) * (a.y - b.y) + (where.y - a.y) * (b.x - a.x) > 0 ? this.band / length : -this.band / length //toward the eye
                                    const nx = (a.y - b.y) * sign
                                    const ny = (b.x - a.x) * sign
                                    ctx.moveTo(a.x, a.y)
                                    ctx.lineTo(b.x, b.y)
                                    ctx.lineTo(b.x + nx, b.y + ny)
                                    ctx.lineTo(a.x + nx, a.y + ny)
                                    ctx.fillStyle = "rgba(116, 167, 255, 0.25)"
                                }
                                ctx.fill();
                            }
                            ctx.beginPath(); //the line
                            for (const { a, b } of pieces) {
                                ctx.moveTo(a.x, a.y)
                                ctx.lineTo(b.x, b.y)
                            }
                            ctx.strokeStyle = color
                            ctx.globalAlpha = isAttached && m.holdingTarget ? 0.35 + 0.05 * Math.random() : 0.4 + 0.5 * Math.random() //same flicker as the original field, dimmer when a block is in reach
                            ctx.lineWidth = this.lineWidth;
                            ctx.stroke();
                            ctx.globalAlpha = 1
                        },
                        touch(position, radius) { //each piece of the line checks for a circle in the wedge between the eye and the piece, touching the piece or inside it
                            if (this.drawCycle !== m.cycle) return null
                            const o = this.origin
                            const x = position.x - o.x
                            const y = position.y - o.y
                            if (x * x + y * y > (this.reach + radius) * (this.reach + radius)) return null //too far away to touch the line
                            for (const { a: p, b: q } of this.pieces) {
                                const px = p.x - o.x
                                const py = p.y - o.y
                                const qx = q.x - o.x
                                const qy = q.y - o.y
                                const turn = px * qy - py * qx
                                if (Math.abs(turn) < 1e-6) continue
                                if ((px * y - py * x) * turn < 0 || (x * qy - y * qx) * turn < 0) continue //not between this edge's rays
                                const ex = q.x - p.x
                                const ey = q.y - p.y
                                const length = Math.sqrt(ex * ex + ey * ey)
                                const sign = ey * px - ex * py > 0 ? 1 : -1
                                const nx = sign * ey / length //normal pointing out, the way the edge pushes
                                const ny = -sign * ex / length
                                const dist = (position.x - p.x) * nx + (position.y - p.y) * ny //how far outside the edge, negative is inside
                                if (dist > radius) continue
                                const t = Math.max(0, Math.min(1, ((position.x - p.x) * ex + (position.y - p.y) * ey) / (length * length)))
                                const contact = { x: p.x + t * ex, y: p.y + t * ey } //closest point on the edge
                                if (Matter.Query.rayAny(this.solid, position, { x: contact.x - nx, y: contact.y - ny })) continue
                                return {
                                    unit: { x: -nx, y: -ny },
                                    contact,
                                    dist,
                                    ice() { //along the edge, flying out
                                        const s = 0.2 + 0.6 * Math.random()
                                        return {
                                            angle: Math.atan2(ny, nx) + 1.4 * (Math.random() - 0.5),
                                            position: { x: p.x + s * ex - 10 * nx, y: p.y + s * ey - 10 * ny }
                                        }
                                    }
                                }
                            }
                            return null
                        },
                    },
                }
                const version = () => tech.isRay ? versions.ray : versions.membrane
                let floatWiden = 0 //how much wider the field is drawn while floating, eases toward its target so the width changes smoothly
                m.fieldUpgrades[2].rayLength = (stacks) => 2 * versions.ray.shape(stacks).halfLength //for tech: Meissner effect's description
                m.fieldUpgrades[2].rayWalls = () => versions.ray.walls //for mob lasers that don't check the map
                m.perfectPush = (isFree = false) => {
                    if (m.fieldCDcycle < m.cycle) {
                        const current = version()
                        for (let i = 0, len = mob.length; i < len; ++i) {
                            const hit = !mob[i].isUnblockable && current.touch(mob[i].position, mob[i].radius)
                            if (hit) {
                                mob[i].locatePlayer();
                                const unit = hit.unit
                                m.fieldCDcycle = m.cycle + m.fieldBlockCD + (mob[i].isShielded ? 10 : 0);
                                if (!mob[i].isInvulnerable && b.shotCount() < 250) { //0.1 ice IX per coupling
                                    for (let i = 0, len = Math.ceil(0.1 * m.coupling); i < len; i++) {
                                        if (0.1 * m.coupling - i > Math.random()) {
                                            const ice = hit.ice()
                                            b.iceIX(6 + 6 * Math.random(), ice.angle, ice.position)
                                        }
                                    }
                                }
                                if (tech.deflectDmg) { //electricity
                                    m.deflectDamage(mob[i], hit.contact, unit)
                                } else {
                                    ctx.lineWidth = 2; //when blocking draw this graphic
                                    ctx.fillStyle = `rgba(110,150,220, ${0.2 + 0.4 * Math.random()})`
                                    ctx.strokeStyle = "#000";
                                    const len = mob[i].vertices.length - 1;
                                    const mag = mob[i].radius
                                    ctx.beginPath();
                                    ctx.moveTo(mob[i].vertices[len].x + mag * (Math.random() - 0.5), mob[i].vertices[len].y + mag * (Math.random() - 0.5))
                                    for (let j = 0; j < len; j++) {
                                        ctx.lineTo(mob[i].vertices[j].x + mag * (Math.random() - 0.5), mob[i].vertices[j].y + mag * (Math.random() - 0.5));
                                    }
                                    ctx.lineTo(mob[i].vertices[len].x + mag * (Math.random() - 0.5), mob[i].vertices[len].y + mag * (Math.random() - 0.5))
                                    ctx.fill();
                                    ctx.stroke();
                                }
                                m.bulletsToBlocks(mob[i])
                                if (tech.stunField) mobs.statusStun(mob[i], tech.stunField)
                                //mob knock backs
                                const massRoot = Math.sqrt(Math.max(1, mob[i].mass));
                                Matter.Body.setVelocity(mob[i], {
                                    x: player.velocity.x - (30 * unit.x) / massRoot,
                                    y: player.velocity.y - (30 * unit.y) / massRoot
                                });
                                if (mob[i].isUnstable) {
                                    if (m.fieldCDcycle < m.cycle + 10) m.fieldCDcycle = m.cycle + 6
                                    mob[i].death();
                                }
                                if (!isFree) { //player knock backs
                                    if (mob[i].isDropPowerUp && player.speed < 12) {
                                        const massRootCap = Math.sqrt(Math.min(10, Math.max(0.2, mob[i].mass)));
                                        Matter.Body.setVelocity(player, {
                                            x: 0.9 * player.velocity.x + 0.6 * unit.x * massRootCap,
                                            y: 0.9 * player.velocity.y + 0.6 * unit.y * massRootCap
                                        });
                                    }
                                }
                            }
                        }

                        //deflect player with tech
                        if (isFree && tech.isPerfectBrake) {
                            const hit = current.touch(m.pos, 30)
                            if (hit && hit.dist > -130) { //only near the edge of the field
                                m.fieldCDcycle = m.cycle + m.fieldBlockCD
                                const launch = Vector.add(Vector.mult(hit.unit, -30), player.velocity) //launch the way the field pushes
                                Matter.Body.setVelocity(player, Vector.mult(Vector.normalise(launch), Math.max(40, player.speed)));
                            }

                            //deflect blocks
                            // for (let i = 0, len = body.length; i < len; ++i) {
                            //     if (
                            //         Vector.magnitude(Vector.sub(body[i].position, m.fieldPosition)) < m.fieldRange &&
                            //         Vector.dot({ x: Math.cos(m.fieldAngle), y: Math.sin(m.fieldAngle) }, Vector.normalise(Vector.sub(body[i].position, m.fieldPosition))) > m.fieldThreshold &&
                            //         Matter.Query.ray(map, body[i].position, m.fieldPosition).length === 0
                            //     ) {
                            //         // const unit = Vector.normalise(Vector.sub(m.fieldPosition, body[i].position))
                            //         // m.fieldCDcycle = m.cycle + m.fieldBlockCD
                            //         // if (isFree) {
                            //         // ctx.lineWidth = 2; //when blocking draw this graphic
                            //         // ctx.fillStyle = `rgba(110,150,220, ${0.2 + 0.4 * Math.random()})`
                            //         // ctx.strokeStyle = "#000";
                            //         // const len = body[i].vertices.length - 1;
                            //         // const mag = body[i].radius
                            //         // ctx.beginPath();
                            //         // ctx.moveTo(body[i].vertices[len].x + mag * (Math.random() - 0.5), body[i].vertices[len].y + mag * (Math.random() - 0.5))
                            //         // for (let j = 0; j < len; j++) {
                            //         //     ctx.lineTo(body[i].vertices[j].x + mag * (Math.random() - 0.5), body[i].vertices[j].y + mag * (Math.random() - 0.5));
                            //         // }
                            //         // ctx.lineTo(body[i].vertices[len].x + mag * (Math.random() - 0.5), body[i].vertices[len].y + mag * (Math.random() - 0.5))
                            //         // ctx.fill();
                            //         // ctx.stroke();

                            //         Matter.Body.setVelocity(body[i], { x: 20 * Math.cos(m.fieldAngle), y: 20 * Math.sin(m.fieldAngle) });
                            //         // console.log(body[i])
                            //         // }
                            //     }
                            // }

                        }
                    }
                }
                m.hold = function () {
                    const current = version()
                    const hover = current.hover(tech.meissnerCount)
                    m.fieldRange = current.range(tech.meissnerCount)
                    m.fieldArc = current.arc(tech.meissnerCount) //run calculateFieldThreshold after setting fieldArc, used for powerUp grab and mobPush with lookingAt(mob)
                    const isFloating = hover && !m.isHolding && input.field && player.velocity.y > 1
                    floatWiden += 0.1 * ((isFloating ? -0.2 * Math.sin(m.angle) : 0) - floatWiden) //floating draws the field 20% wider pointed up and 20% narrower pointed down
                    m.calculateFieldThreshold();
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if (input.field) { //not hold but field button is pressed
                        //float while field is on
                        const angleReduction = 0.5 + 0.7 * (Math.PI / 2 - Math.min(Math.PI / 2, Math.abs(m.angle + Math.PI / 2)))

                        if (player.velocity.y > 1) {
                            if (hover) {
                                player.force.y -= angleReduction * hover * player.mass * simulation.g;
                                const pushX = 0.0007 * angleReduction * player.mass
                                if (player.velocity.x > 0.5) {
                                    player.force.x += pushX
                                } else if (player.velocity.x < -0.5) {
                                    player.force.x -= pushX
                                }
                                Matter.Body.setVelocity(player, { x: player.velocity.x, y: 0.98 * player.velocity.y });
                            }
                            if (tech.isFloatEnergy) {
                                m.addEnergy(12 * m.fieldRegen * level.isReducedRegen);
                                if (!(simulation.cycle % 6)) simulation.energyGenGraphic()
                            }
                        }

                        if (m.energy > m.fieldRegen) m.energy -= m.fieldRegen
                        m.grabPowerUp();
                        m.lookForBlock();
                        m.fieldPosition = { x: m.pos.x, y: m.pos.y }
                        m.fieldAngle = m.angle

                        current.draw(m.pos, m.angle, true, 1 + floatWiden) //draw field attached to player
                        m.perfectPush();

                        if (tech.isThrowBlocks && input.down) {
                            let target = { index: null, dist: Infinity };
                            for (let i = 0, len = body.length; i < len; ++i) {
                                //check if looking at
                                if (
                                    !body[i].isNotHoldable &&
                                    Vector.dot({ x: Math.cos(m.fieldAngle), y: Math.sin(m.fieldAngle) }, Vector.normalise(Vector.sub(body[i].position, m.pos))) > 0.97 &&
                                    !Matter.Query.rayAny(map, body[i].position, m.pos)
                                ) {
                                    const dist = Vector.magnitude(Vector.sub(body[i].position, m.pos))
                                    //if block is close hold it
                                    if (dist < (m.fieldRange + m.onGround * 300) || (m.eigen && body[i] === m.eigen.block)) {
                                        m.holdingTarget = body[i];
                                        m.pickUp();
                                        m.throwCharge = 4//pre charge so player can throw immediately

                                        if (tech.isReel) {
                                            const regen = Math.min(0.003 * m.holdingTarget.speed * m.holdingTarget.mass, 1) * level.isReducedRegen
                                            m.addEnergy(regen)
                                            for (let i = 0; i < 2; i++)simulation.energyGenGraphic()
                                        }
                                        break
                                    } else if ((dist < target.dist && body[i].mass > 1)) {
                                        target = {
                                            who: body[i],
                                            dist: dist
                                        }
                                    }
                                }
                            }

                            //pull blocks
                            if (target.who) {
                                const massCapped = Math.min(7, target.who.mass)
                                let attract = Vector.mult(Vector.normalise(Vector.sub(m.pos, target.who.position)), 0.04 * massCapped)
                                target.who.force.x += attract.x;
                                target.who.force.y += attract.y - massCapped * simulation.g; //negate gravity
                                Matter.Body.setVelocity(target.who, Vector.mult(target.who.velocity, 0.8));

                                ctx.beginPath();
                                let vertices = target.who.vertices;
                                ctx.moveTo(vertices[0].x, vertices[0].y);
                                for (let j = 1; j < vertices.length; j++) {
                                    ctx.lineTo(vertices[j].x, vertices[j].y);
                                }
                                ctx.lineTo(vertices[0].x, vertices[0].y);
                                ctx.fillStyle = "rgb(112, 219, 255)"
                                ctx.fill();
                            }

                        }
                    } else if (input.pickup && m.fieldCDcycle < m.cycle) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                        current.draw(m.fieldPosition, m.fieldAngle, false, 1 + floatWiden) //draw field free of player
                        m.perfectPush(true);
                    } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) { //holding, but field button is released
                        m.pickUp();
                    } else {
                        m.holdingTarget = null; //clears holding target (this is so you only pick up right after the field button is released and a hold target exists)
                        if (!input.field) { //&& tech.isFieldFree
                            current.draw(m.fieldPosition, m.fieldAngle, false, 1 + floatWiden) //draw field free of player
                            m.perfectPush(true);
                        }
                    }
                    // m.drawRegenEnergy()
                    m.drawRegenEnergy("rgba(0,0,0,0.2)")
                    if (tech.isPerfectBrake) { //cap mob speed around player
                        const energy = m.energy > 1 ? 1 + 0.4 * Math.log(2.5 * m.energy - 1.5) : m.energy //diminishing returns above 100 energy, 1000 to 1100 energy adds about 10 radius
                        const range = 100 + 250 * energy
                        for (let i = 0; i < mob.length; i++) {
                            const distance = Vector.magnitude(Vector.sub(m.pos, mob[i].position))
                            if (distance < range) {
                                const cap = mob[i].isShielded ? 8 : 4
                                if (mob[i].speed > cap && Vector.dot(mob[i].velocity, Vector.sub(m.pos, mob[i].position)) > 0) { // if velocity is directed towards player
                                    Matter.Body.setVelocity(mob[i], Vector.mult(Vector.normalise(mob[i].velocity), cap)); //set velocity to cap, but keep the direction
                                }
                            }
                        }
                        ctx.beginPath();
                        ctx.arc(m.pos.x, m.pos.y, range, 0, 2 * Math.PI);
                        ctx.fillStyle = "hsla(200,50%,61%,0.08)";
                        ctx.fill();
                    }
                }
            }
        },
        {
            name: "negative mass",
            descriptionFunction() {
                return `use <strong class='energy' data-help='energy'>energy</strong> to nullify &nbsp;<strong style='letter-spacing: 7px;'>gravity</strong><br><strong>0.5x</strong> <strong class='color-defense' data-help='defense'>damage taken</strong><br><strong>6</strong> <strong class='energy' data-help='energy'>energy</strong> per second<em style ="float: right; font-family: monospace;font-size:1rem;color:#fff;">←↑→↑↑</em>`
            },
            keyLog: [null, null, null, null, null],
            //lift: player's upward force, in units of gravity
            //radius: size the zero-g field grows toward, also the range for negative pressure
            //mag: upward force on blocks and power ups in range, in units of gravity
            //cost: energy used per cycle, times tech.negativeMassCost
            flight: {
                normal: {
                    airSpeedLimit: 80,
                    FxAir: 0.005,
                    down: { lift: 0.5, radius: 400, mag: 0.7, cost: 0 },
                    up: { lift: 1.45, radius: 850, mag: 1.38, cost: 5 },
                    drift: { lift: 1.07, radius: 650, mag: 1.06, cost: 1 }, //slow upward drift
                },
                inertialMass: {
                    airSpeedLimit: 200,
                    FxAir: 0.01,
                    down: { lift: -0.5, radius: 500, mag: 0, cost: 0 },
                    up: { lift: 2.25, radius: 1100, mag: 1.8, cost: 5 },
                    drift: { lift: 1.07, radius: 800, mag: 1.06, cost: 1 },
                },
            },
            flightMode() {
                return tech.isFlyFaster ? this.flight.inertialMass : this.flight.normal
            },
            range() { //field size while drifting, used by negative pressure even when the field is off
                return this.flightMode().drift.radius
            },
            drawRange(x, y, radius) { //zero-G range
                ctx.beginPath();
                ctx.arc(x, y, radius, 0, 2 * Math.PI);
                ctx.fillStyle = "#f5f5ff";
                ctx.globalCompositeOperation = "difference";
                ctx.fill();
                ctx.globalCompositeOperation = "source-over";
                if (radius > 20) {
                    ctx.save();
                    ctx.beginPath();
                    ctx.arc(x, y, radius, 0, 2 * Math.PI);
                    ctx.setLineDash([14, 18]);
                    ctx.lineDashOffset = -simulation.cycle * 1.1;
                    ctx.strokeStyle = "rgba(99, 102, 241, 0.35)";
                    ctx.lineWidth = 2;
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.restore();
                }
            },
            warmUp() { //see simulation.warmShaders
                m.draw() //the range is drawn after other things in the same frame, which is a different shader than drawing it first
                this.drawRange(m.pos.x, m.pos.y, 400)
            },
            zeroG(who, range, mag) { //lift nearby objects, and move them horizontally with the same force as the player
                const range2 = range * range
                for (let i = 0, len = who.length; i < len; ++i) {
                    const dx = who[i].position.x - m.pos.x
                    const dy = who[i].position.y - m.pos.y
                    if (dx * dx + dy * dy < range2) {
                        who[i].force.y -= who[i].mass * simulation.g * mag
                        if (input.left) {
                            who[i].force.x -= m.FxAir * who[i].mass / 10
                        } else if (input.right) {
                            who[i].force.x += m.FxAir * who[i].mass / 10
                        }
                    }
                }
            },
            effect: () => {
                //store event function so it can be found and removed in m.setField()
                m.fieldEvent = function (event) {
                    m.fieldUpgrades[3].keyLog.shift() //remove first element
                    m.fieldUpgrades[3].keyLog.push(event.code) //add new key to end
                    const patternA = ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowUp", "ArrowUp"]
                    const patternB = [input.key.left, input.key.up, input.key.right, input.key.up, input.key.up]
                    const arraysEqual = (a, b) => a.length === b.length && a.every((val, i) => val === b[i]);
                    const drain = tech.negativeMassCost ? 0.13 : 0
                    if (input.field && m.energy > drain && (arraysEqual(m.fieldUpgrades[3].keyLog, patternA) || arraysEqual(m.fieldUpgrades[3].keyLog, patternB))) {
                        m.energy -= drain
                        simulation.ephemera.push({ //pull nearby blocks toward the player and hold them up for 1 second
                            count: 60,
                            range: 1700,
                            do() {
                                this.count--
                                if (this.count < 0) simulation.removeEphemera(this)
                                for (let i = 0, len = body.length; i < len; ++i) {
                                    const sub = Vector.sub(body[i].position, m.pos);
                                    const dist = Vector.magnitude(sub);
                                    if (dist < this.range) {
                                        const push = Vector.mult(Vector.normalise(sub), 0.012 * dist / 1000 * body[i].mass)
                                        body[i].force.x -= push.x
                                        body[i].force.y -= push.y + 1.1 * body[i].mass * simulation.g
                                        Matter.Body.setVelocity(body[i], { x: body[i].velocity.x * 0.9, y: body[i].velocity.y * 0.9 });
                                    }
                                }
                            },
                        })
                        simulation.inGameConsole(`body<span class='color-symbol'>[i].</span>force <span class='color-symbol'>=</span> push &nbsp; &nbsp; <em style="float: right;font-family: monospace;font-size: 1rem;color: #055;">←↑→↑↑</em>`);
                    }
                }
                window.addEventListener("keydown", m.fieldEvent);

                m.fieldFire = true;
                m.holdingMassScale = 0.01; //can hold heavier blocks with lower cost to jumping
                m.fieldMeterColor = "#333"
                m.fieldHarmReduction = 0.5;

                m.hold = function () {
                    m.airSpeedLimit = 25 //5 * player.mass
                    m.FxAir = 0.016
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if (input.field) { //push away
                        if (m.energy > m.fieldRegen && tech.negativeMassCost > 0) m.energy -= m.fieldRegen
                        m.grabPowerUp();
                        m.lookForBlock();
                        if (m.energy > 0 && m.fieldCDcycle < m.cycle) {
                            const field = m.fieldUpgrades[3]
                            const flight = field.flightMode()
                            const mode = input.down ? flight.down : input.up ? flight.up : flight.drift
                            //control horizontal acceleration
                            m.airSpeedLimit = flight.airSpeedLimit
                            m.FxAir = flight.FxAir
                            //control vertical acceleration
                            m.energy -= mode.cost * tech.negativeMassCost
                            m.fieldDrawRadius = m.fieldDrawRadius * 0.97 + mode.radius * 0.03
                            player.force.y -= mode.lift * player.mass * simulation.g
                            field.zeroG(powerUp, m.fieldDrawRadius, mode.mag)
                            field.zeroG(body, m.fieldDrawRadius, mode.mag)
                            if (m.energy < 0) {
                                m.fieldCDcycle = m.cycle + 120;
                                m.energy = 0;
                            }
                            //add extra friction
                            Matter.Body.setVelocity(player, { x: player.velocity.x * 0.99, y: player.velocity.y * 0.98 });
                            if (!simulation.isTimeSkipping) field.drawRange(m.pos.x, m.pos.y, m.fieldDrawRadius)
                        } else {
                            m.fieldDrawRadius = 0 //out of energy
                        }
                    } else if (input.pickup && m.fieldCDcycle < m.cycle) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                        m.fieldDrawRadius = 0
                    } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) { //holding, but field button is released
                        m.pickUp();
                        m.fieldDrawRadius = 0
                    } else {
                        m.holdingTarget = null; //clears holding target (this is so you only pick up right after the field button is released and a hold target exists)
                        m.fieldDrawRadius = 0
                    }
                    m.drawRegenEnergy("rgba(0,0,0,0.2)")
                }
            }
        },
        {
            name: "molecular assembler",
            modeName(tag = "strong") { //0 spores, 1 missiles, 2 ice IX, 3 drones, 4 needles
                const open = [`<${tag} class='spore' data-help='spore' style='letter-spacing: 2px;'>spores`, `<${tag}>missiles`, `<${tag} class='color-s' data-help='slow'>ice IX`, `<${tag}>drones`, `<${tag}>needles`]
                return `${open[simulation.molecularMode]}</${tag}>`
            },
            modeText() {
                return this.modeName()
            },
            nextMode() {
                simulation.molecularMode = (simulation.molecularMode + 1) % 5
            },
            descriptionFunction() {
                return `use <strong class='energy' data-help='energy'>energy</strong> to <strong>deflect</strong> mobs<br>excess <strong class='energy' data-help='energy'>energy</strong> used to <strong class='color-print'>print</strong> ${this.modeName()}<br><strong>12</strong> <strong class='energy' data-help='energy'>energy</strong> per second <em style ="float: right; font-family: monospace;font-size:1rem;color:#fff;">↓→↓←↑↑↓</em>`
            },
            endoThermic(drain) {
                if (tech.isEndothermic) {
                    const len = 10 * drain
                    if (Math.random() < len) {
                        for (let i = 0; i < len; i++) {
                            b.iceIX(1)
                        }
                    }
                }
            },
            spend(drain) { //use energy to print, returns false if there isn't enough energy
                if (m.energy > drain) {
                    m.energy -= drain
                    this.endoThermic(drain)
                    return true
                }
                return false
            },
            print() { //spend excess energy on the current molecular mode
                const r = 30 * player.scale
                const aim = { x: Math.cos(m.angle), y: Math.sin(m.angle) }
                switch (simulation.molecularMode) {
                    case 0: //spores
                        if (tech.isSporeFlea) {
                            if (this.spend(0.2)) {
                                const speed = m.crouch ? 20 + 8 * Math.random() : 10 + 3 * Math.random()
                                b.flea(Vector.add(m.pos, Vector.mult(aim, 35 * player.scale)), Vector.mult(aim, speed))
                            }
                        } else if (tech.isSporeWorm) {
                            if (this.spend(0.2)) {
                                b.worm(Vector.add(m.pos, Vector.mult(aim, 35 * player.scale)))
                                Matter.Body.setVelocity(bullet[bullet.length - 1], Vector.mult(aim, 2 + Math.random()));
                            }
                        } else {
                            for (let i = 0; i < 3; i++) {
                                if (m.energy <= 0.3 || !this.spend(0.1)) break
                                const unit = Vector.rotate({ x: 1, y: 0 }, 6.28 * Math.random())
                                b.spore(Vector.add(m.pos, Vector.mult(unit, 25)), Vector.mult(unit, 10))
                            }
                        }
                        break
                    case 1: //missiles
                        if (this.spend(0.33)) {
                            if (tech.isMissileSide) {
                                const side = Vector.perp(aim)
                                b.missile(Vector.add(m.pos, Vector.mult(side, r)), m.angle + Math.PI / 2, 15)
                                b.missile(Vector.sub(m.pos, Vector.mult(side, r)), m.angle - Math.PI / 2, 15)
                            } else {
                                const push = Vector.mult(Vector.perp(aim), 0.08)
                                b.missile(Vector.add(m.pos, Vector.mult(aim, r)), m.angle, -15)
                                bullet[bullet.length - 1].force.x += push.x * (Math.random() - 0.5)
                                bullet[bullet.length - 1].force.y += 0.005 + push.y * (Math.random() - 0.5)
                            }
                        }
                        break
                    case 2: //ice IX
                        if (this.spend(0.04)) b.iceIX(1)
                        break
                    case 3: //drones
                        if (tech.isDroneRadioactive) {
                            if (this.spend(0.9)) {
                                b.droneRadioactive({
                                    x: m.pos.x + r * aim.x + 10 * (Math.random() - 0.5),
                                    y: m.pos.y + r * aim.y + 10 * (Math.random() - 0.5)
                                }, 25)
                            }
                        } else if (this.spend(0.5 * tech.droneEnergyReduction)) {
                            b.drone()
                        }
                        break
                    case 4: { //needles, each row of 9 hovering needles costs more
                        const { slot, count } = b.followingNeedleSlot()
                        if (count < 36 && this.spend(0.06 * (1 + Math.pow(2, 2.2 * Math.floor(slot / 9))))) b.followingNeedle(undefined, slot)
                        break
                    }
                }
            },
            keyLog: [null, null, null, null, null, null, null],
            effect: () => {
                //store event function so it can be found and removed in m.setField()
                m.fieldEvent = function (event) {
                    m.fieldUpgrades[4].keyLog.shift() //remove first element
                    m.fieldUpgrades[4].keyLog.push(event.code) //add new key to end
                    const patternA = ["ArrowDown", "ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "ArrowUp", "ArrowDown"]
                    const patternB = [input.key.down, input.key.right, input.key.down, input.key.left, input.key.up, input.key.up, input.key.down]
                    const arraysEqual = (a, b) => a.length === b.length && a.every((val, i) => val === b[i]);
                    if (arraysEqual(m.fieldUpgrades[4].keyLog, patternA) || arraysEqual(m.fieldUpgrades[4].keyLog, patternB)) {
                        m.fieldUpgrades[4].nextMode()
                        simulation.inGameConsole(`simulation<span class='color-symbol'>.</span>molecularMode <span class='color-symbol'>=</span> ${simulation.molecularMode} // ${m.fieldUpgrades[4].modeName("em")} &nbsp; <em style="float: right;font-family: monospace;font-size: 1rem;color: #fff;">↓→↓←↑↑↓</em>`);
                    }
                }
                window.addEventListener("keydown", m.fieldEvent);

                m.fieldMeterColor = "#ff0"
                m.hold = function () {
                    if (m.energy > m.maxEnergy - 0.02 && m.fieldCDcycle < m.cycle && !input.field && (m.cycle % 2)) m.fieldUpgrades[4].print()
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        if (tech.isPrinter && (input.field || input.pickup)) m.growPrintedBlock()
                        m.throwBlock();
                    } else if ((input.field && m.fieldCDcycle < m.cycle)) { //not hold but field button is pressed
                        if (m.energy > m.fieldRegen) m.energy -= m.fieldRegen
                        m.grabPowerUp();
                        m.lookForBlock();
                        if (tech.isPrinter && input.down) {
                            m.printBlock();
                        } else if (m.energy > m.minEnergyToDeflect) {
                            m.drawAssemblerField();
                            m.pushMobsFacing();
                        }
                    } else if (input.pickup && m.fieldCDcycle < m.cycle) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                    } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) { //holding, but field button is released
                        m.pickUp();
                    } else {
                        m.holdingTarget = null; //clears holding target (this is so you only pick up right after the field button is released and a hold target exists)
                    }
                    m.drawRegenEnergy()
                }
            }
        },
        {
            name: "plasma torch",
            descriptionFunction() {
                const isBall = tech.isPlasmaBall && m.plasmaBall
                const energy = `<strong class='energy' data-help='energy'>energy</strong>`
                const drain = isBall ? m.plasmaBall.drain * (tech.isCapacitor ? 2 : 1) : b.extruder.drain //per cycle while streaming or charging
                const cost = Number((6000 * drain).toFixed(1)) //fieldOn() also cancels the 10 energy per second regen, so it counts toward the cost
                return `use <strong>${cost}</strong> ${energy} per second to <strong>stream</strong> <strong class='color-plasma' data-help='plasma'>plasma</strong><br><strong>${m.fieldUpgrades[5].isHighPower ? 4 : 2.5}x</strong> <strong class='color-d' data-help='damage'>damage</strong><br><strong>${m.fieldUpgrades[5].isHighPower ? 3 : 10}</strong> ${energy} per second<em style="float: right;font-family: monospace;font-size: 1rem;color: #fff;">←↓→→↓</em>`
            },
            keyLog: [null, null, null, null, null],
            isHighPower: false, //secret combo: 4x damage instead of 2.5x, but 3 energy per second regen instead of 10, see m.setFieldRegen()
            fieldOn(isDraining = true) { //used by every plasma mode while the field button is held, isDraining false lets energy regenerate while the stream is out of energy
                if (tech.isPlasmaBoost && powerUps.boost.endCycle < simulation.cycle + 60) powerUps.boost.endCycle = simulation.cycle + 60
                if (isDraining && m.energy > m.fieldRegen) m.energy -= m.fieldRegen
                m.grabPowerUp();
                m.lookForBlock();
            },
            set() {
                //store event function so it can be found and removed in m.setField()
                m.fieldEvent = function (event) {
                    m.fieldUpgrades[5].keyLog.shift() //remove first element
                    m.fieldUpgrades[5].keyLog.push(event.code) //add new key to end
                    const patternA = ["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowRight", "ArrowDown"]
                    const patternB = [input.key.left, input.key.down, input.key.right, input.key.right, input.key.down]
                    const arraysEqual = (a, b) => a.length === b.length && a.every((val, i) => val === b[i]);
                    if (arraysEqual(m.fieldUpgrades[5].keyLog, patternA) || arraysEqual(m.fieldUpgrades[5].keyLog, patternB)) {
                        m.fieldUpgrades[5].isHighPower = !m.fieldUpgrades[5].isHighPower //trade energy regen for damage
                        m.fieldDamage = m.fieldUpgrades[5].isHighPower ? 4 : 2.5
                        m.setFieldRegen()
                        const isOn = m.fieldUpgrades[5].isHighPower
                        simulation.inGameConsole(`m<span class='color-symbol'>.</span>fieldUpgrades<span class='color-symbol'>[5].</span>isHighPower <span class='color-symbol'>=</span> ${isOn} &nbsp; &nbsp; <em style="float: right;font-family: monospace;font-size: 1rem;color: #fff;">←↓→→↓</em>
                            <br><span class='color-var'>m</span>.<span class='color-d'>fieldDamage</span> <span class='color-symbol'>=</span> ${m.fieldDamage} <em>//${isOn ? "more damage" : "back to normal damage"}</em>
                            <br><span class='color-var'>m</span>.<span class='energy'>fieldRegen</span> <span class='color-symbol'>=</span> ${Number((6000 * m.fieldRegen).toFixed(1))} <em>//energy per second${isOn ? ", traded away for damage" : ", back to normal regen"}</em>`);
                    }
                }
                window.addEventListener("keydown", m.fieldEvent);

                b.extruder.clear()
                m.fieldDamage = m.fieldUpgrades[5].isHighPower ? 4 : 2.5 //secret combo
                if (m.plasmaBall) {
                    Matter.Composite.remove(engine.world, m.plasmaBall);
                    m.plasmaBall = null
                }
                if (tech.isPlasmaBall) {
                    m.plasmaBall = Bodies.circle(m.pos.x + 10 * Math.cos(m.angle), m.pos.y + 10 * Math.sin(m.angle), 1, {
                        isSensor: true,
                        collisionFilter: { category: cat.bullet, mask: 0 },
                        frictionAir: 0,
                        alpha: 0.7,
                        isAttached: false,
                        isOn: false,
                        drain: 0.00144, //energy each cycle while charging
                        flyDrain: 0.375, //a fired ball keeps draining this share of drain each cycle while it's out
                        electronvoltDelay: 180, //electronvolt tech: each mob the ball damages sends 100 energy back at most this often, the stream's is every 60
                        releaseSpeed: 0, //cyclotron tech: a slowed ball speeds back up to this
                        radiusLimit: 10,
                        damage: 0.3864, //each cycle to mobs touching the ball, and its explosion does this each cycle
                        arcDamage: 13.56, //each electric arc does this times damage
                        solitonCycles: 120, //soliton tech: the ball's pulse does this many cycles of its damage, 2 seconds of touching it, so it scales with damage, plasma ring and cyclotron multiply it like the rest
                        growRate: 16, //how fast the ball grows while charging, slower as it gets bigger, capacitor bank tech is 3x
                        pressedGrowth: 1.7, //growth slows by this times pressed, down to 0.5x, so charging over the floor grows about 0.7x as fast
                        squeezeFree: 0.1, //squeezed less than this, the ball grows like normal, more and it shrinks, about 0.1 when a big ball is in a corner
                        squeezeStop: 0.16, //squeezed this much or more, the ball stops growing, its growth fades out from squeezeFree to here
                        squeezeShrink: 0.15, //how fast a squeezed ball shrinks each cycle, times how far squeezed is past squeezeFree, held or fired
                        effectRadius: 10,
                        ring: Array.from({ length: 24 }, (_, i) => ({ x: Math.cos(2 * Math.PI * i / 24), y: Math.sin(2 * Math.PI * i / 24), ux: Math.cos(2 * Math.PI * i / 24), uy: Math.sin(2 * Math.PI * i / 24), vx: 0, vy: 0, fx: 0, fy: 0, mx: 0, my: 0, wx: 0, wy: 0 })), //the ball is a soft body, a ring of points around its center, x, y is from the center, ux, uy is the way to its spot when round, mx, my is the push from mobs this cycle, wx, wy is where it was in the world last cycle
                        ringRadius: 1, //the ball's size the ring was last scaled to
                        near: [], //map bodies close enough for the ring to touch, found each cycle
                        stiffness: 0.03, //how hard each point springs back to its spot when round
                        smoothness: 0.08, //how hard each point is pulled to move like its two neighbors, so dents and bulges are wide curves instead of zigzags and spikes
                        swallow: 0.5, //the ring passes through map that's inside its loop, where the map would push a point out more than this share away from the center
                        maxStretch: 0.8, //a point can't get farther than this times the ball's size from its spot, so it lets go of a corner it's caught on instead of dragging out a long strand
                        pressure: 0.5, //how hard the ball pushes out to keep its area when it's squished
                        damping: 0.95, //share of a point's speed it keeps each cycle
                        ripple: 0.02, //small random kicks keep the ring rippling, each is up to this times the ball's size
                        rippleKicks: 3, //points kicked each cycle
                        mobReach: 0.3, //the ring reaches toward mobs this close to it, times the ball's size
                        mobPull: 0.012, //how hard the ring reaches toward a close mob, times the ball's size, strongest at the mob's edge
                        mobPush: 0.1, //how hard a mob pushes the ring out of itself, times how far in it is, soft so mobs can poke through
                        mobCrowd: 2, //this many mobs on the ring push and pull it at full strength, past that each one is weaker so the total only grows like the square root of the count, so a crowd dents it without wrecking its shape, and slows a fired ball less
                        mobCouple: 0.01, //share of the push and pull between the ring and mobs that moves a fired ball, so it slows and swerves around them
                        mobForce: { x: 0, y: 0 }, //the push and pull between the ring and mobs this cycle
                        ringDamage: 2, //plasma ring tech: all its damage is this times the ball's, touching the ring, arcs, soliton, and explosion, its description says 2x
                        ringWidth: 0.3, //plasma ring tech: how thick the ring is, times the ball's size
                        ringOval: 0.35, //plasma ring tech: how stretched the oval is, its long side is about 1 + this times the ball's size and its short side 1 / that, so it keeps its area
                        ringSpinRate: 0.006, //plasma ring tech: how fast the oval turns each cycle on average, about once every 17 seconds, it speeds up and slows down
                        ringRipple: 0.016, //plasma ring tech: ripple for the ring, its kicks are lumps instead of single points
                        ringRippleSpread: 3, //plasma ring tech: points on each side of a kicked point that get kicked too, less and less further out
                        ringMobSpread: 2, //plasma ring tech: a mob's push and pull on a point is shared with this many points on each side, less and less further out, so the ring bends in wide curves instead of kinks
                        ringSpin: 0, //plasma ring tech: which way the oval points
                        squash: 0, //how far the most squished point is pushed in toward the center by the map, 0 to 1
                        pressed: 0, //how far the map pushes the ring in on average over all its points, 0 to 1, a light touch is near 0
                        squeezed: 0, //share of the ring touching the map from opposite sides, 0 against one surface, high in a space smaller than the ball
                        fill: 1, //share of its area the ring has right now
                        push: { x: 0, y: 0 }, //which way the map pushes the ball, longer the more squished it is
                        pushPower: 3.25, //an attached ball squished against the map pushes the player away from it, up to about this times gravity
                        squashDrag: 0.1, //a fired ball squishing into the map slows down by this share of its speed each cycle, times squash
                        popSquash: 0.55, //a fired ball pops when it's squished this much while it's moving into the map, so it can still slide along the floor
                        bounceSquash: 0.35, //plasma ring tech: a fired ring bounces back once it's squished this much while it's moving into the map
                        bounciness: 0.9, //plasma ring tech: share of its speed into the map a ring keeps when it bounces
                        setPositionToNose() {
                            const r = 27 * player.scale
                            const unit = { x: Math.cos(m.angle), y: Math.sin(m.angle) }
                            Matter.Body.setPosition(this, Vector.add(m.pos, Vector.mult(unit, r + 2 * this.circleRadius)));
                        },
                        fitToMap() { //pull the ball back toward the player until its center is out of the map, so aiming it into the floor squishes it instead
                            const dx = this.position.x - m.pos.x
                            const dy = this.position.y - m.pos.y
                            const d = Math.sqrt(dx * dx + dy * dy)
                            if (d === 0) return
                            let best = 1 //how far along from the player to the center it hits the map
                            for (const who of map) {
                                if (Math.max(m.pos.x, this.position.x) < who.bounds.min.x || Math.min(m.pos.x, this.position.x) > who.bounds.max.x || Math.max(m.pos.y, this.position.y) < who.bounds.min.y || Math.min(m.pos.y, this.position.y) > who.bounds.max.y) continue
                                const v = who.vertices
                                for (let i = 0, len = v.length; i < len; i++) {
                                    const a = v[i]
                                    const b = v[(i + 1) % len]
                                    const ex = b.x - a.x
                                    const ey = b.y - a.y
                                    const den = ey * dx - ex * dy
                                    if (den === 0) continue
                                    const t = (ex * (m.pos.y - a.y) - ey * (m.pos.x - a.x)) / den //along the line from the player
                                    const s = (dx * (m.pos.y - a.y) - dy * (m.pos.x - a.x)) / den //along the edge
                                    if (t > 0 && t < best && s >= 0 && s <= 1) best = t
                                }
                            }
                            if (best < 1) Matter.Body.setPosition(this, { x: m.pos.x + dx / d * Math.max(0, best * d - 2), y: m.pos.y + dy / d * Math.max(0, best * d - 2) })
                        },
                        resetRing(radius) { //a round ring at rest
                            for (let i = 0, n = this.ring.length; i < n; i++) {
                                const p = this.ring[i]
                                p.x = radius * Math.cos(2 * Math.PI * i / n)
                                p.y = radius * Math.sin(2 * Math.PI * i / n)
                                p.vx = p.vy = 0
                                p.wx = this.position.x + p.x
                                p.wy = this.position.y + p.y
                            }
                            this.ringRadius = radius
                        },
                        pushOut(p, cx, cy) { //move a ring point that's in the map back out to its surface, and stop it moving into it
                            for (const who of this.near) {
                                for (let j = who.parts.length === 1 ? 0 : 1; j < who.parts.length; j++) {
                                    const part = who.parts[j]
                                    const x = cx + p.x
                                    const y = cy + p.y
                                    if (!Matter.Bounds.contains(part.bounds, { x, y }) || !Matter.Vertices.contains(part.vertices, { x, y })) continue
                                    //the edge it crossed since last cycle, or if it didn't cross one, like when it was already in, the closest edge
                                    const v = part.vertices
                                    const mx = x - p.wx
                                    const my = y - p.wy
                                    let best = Infinity
                                    let to = null
                                    let edge = 0
                                    if (mx * mx + my * my < this.effectRadius * this.effectRadius) {
                                        for (let i = 0, len = v.length; i < len; i++) {
                                            const a = v[i]
                                            const b = v[(i + 1) % len]
                                            const ex = b.x - a.x
                                            const ey = b.y - a.y
                                            const den = ey * mx - ex * my
                                            if (den === 0) continue
                                            const t = (ex * (p.wy - a.y) - ey * (p.wx - a.x)) / den
                                            const s = (mx * (p.wy - a.y) - my * (p.wx - a.x)) / den
                                            if (t >= 0 && t <= 1 && s >= 0 && s <= 1 && t < best) {
                                                best = t
                                                to = { x: p.wx + t * mx, y: p.wy + t * my }
                                                edge = i
                                            }
                                        }
                                    }
                                    if (!to) {
                                        for (let i = 0, len = v.length; i < len; i++) {
                                            const a = v[i]
                                            const b = v[(i + 1) % len]
                                            const ex = b.x - a.x
                                            const ey = b.y - a.y
                                            const len2 = ex * ex + ey * ey || 1
                                            const s = Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / len2))
                                            const d2 = (a.x + s * ex - x) * (a.x + s * ex - x) + (a.y + s * ey - y) * (a.y + s * ey - y)
                                            if (d2 < best) {
                                                best = d2
                                                to = { x: a.x + s * ex, y: a.y + s * ey }
                                                edge = i
                                            }
                                        }
                                    }
                                    if (!to) continue
                                    const a = v[edge]
                                    const b = v[(edge + 1) % v.length]
                                    const len = Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y)) || 1
                                    let nx = (b.y - a.y) / len
                                    let ny = (a.x - b.x) / len
                                    if (nx * (to.x - part.position.x) + ny * (to.y - part.position.y) < 0) { //point out of the part
                                        nx = -nx
                                        ny = -ny
                                    }
                                    if (nx * p.ax + ny * p.ay > this.swallow * Math.sqrt(p.ax * p.ax + p.ay * p.ay)) continue //the map pushes this point out away from the center, so it's inside the loop, let the point pass through it instead of wrapping around it and getting caught
                                    p.x = to.x + nx - cx
                                    p.y = to.y + ny - cy
                                    p.isOnMap = true
                                    p.nx = nx //which way the map pushes it
                                    p.ny = ny
                                    const into = p.vx * nx + p.vy * ny
                                    if (into < 0) {
                                        p.vx -= into * nx
                                        p.vy -= into * ny
                                    }
                                    p.vx *= 0.8 //friction
                                    p.vy *= 0.8
                                }
                            }
                        },
                        soften() { //move the ring like a soft body, springs to its round spots plus air pressure, keep it out of the map, and find how squashed it is
                            const R = this.effectRadius
                            const ring = this.ring
                            const n = ring.length
                            const cx = this.position.x
                            const cy = this.position.y
                            if (this.ringRadius !== R) { //the ball grew or shrank, so scale the ring with it, then only the map squishes it
                                const k = R / this.ringRadius
                                for (const p of ring) {
                                    p.x *= k
                                    p.y *= k
                                }
                                this.ringRadius = R
                            }
                            const reach = 1.6 * R + this.speed
                            this.near.length = 0
                            for (const who of map) {
                                if (who.bounds.max.x > cx - reach && who.bounds.min.x < cx + reach && who.bounds.max.y > cy - reach && who.bounds.min.y < cy + reach) this.near.push(who)
                            }
                            if (tech.isPlasmaRing) { //plasma ring tech: each point springs to its spot on a slowly turning oval that breathes a little
                                this.ringSpin += this.ringSpinRate * (1 + 0.6 * Math.sin(0.0107 * simulation.cycle) + 0.35 * Math.sin(0.0283 * simulation.cycle + 1.3)) //two waves that never line up, so it speeds up and slows down without a pattern, never backwards
                                const stretch = 1 + this.ringOval * (0.85 + 0.15 * Math.sin(0.013 * simulation.cycle))
                                const major = R * stretch
                                const minor = R / stretch
                                const cos = Math.cos(this.ringSpin)
                                const sin = Math.sin(this.ringSpin)
                                for (const p of ring) {
                                    p.ax = major * p.ux * cos - minor * p.uy * sin
                                    p.ay = major * p.ux * sin + minor * p.uy * cos
                                }
                            } else {
                                for (const p of ring) { //springs pull each point to its spot when round
                                    p.ax = R * p.ux
                                    p.ay = R * p.uy
                                }
                            }
                            this.feelMobs(ring, cx, cy, R)
                            this.fill = this.springs(ring, R)
                            let squash = 0
                            let pressed = 0
                            let px = 0
                            let py = 0
                            let touching = 0 //points on the map
                            let tx = 0 //which way the map pushes them, added up
                            let ty = 0
                            for (const p of ring) {
                                p.isOnMap = false
                                if (this.near.length) this.pushOut(p, cx, cy)
                                const sx = p.x - p.ax
                                const sy = p.y - p.ay
                                const stretch2 = sx * sx + sy * sy
                                if (stretch2 > this.maxStretch * this.maxStretch * R * R) { //caught on a corner too far from its spot, let go
                                    const k = this.maxStretch * R / Math.sqrt(stretch2)
                                    p.x = p.ax + k * sx
                                    p.y = p.ay + k * sy
                                }
                                p.wx = cx + p.x
                                p.wy = cy + p.y
                                const spot2 = p.ax * p.ax + p.ay * p.ay || 1
                                const crush = p.isOnMap ? Math.max(0, 1 - (p.x * p.ax + p.y * p.ay) / spot2) : 0 //pushed in from its spot toward the center by the map, mobs dent it too but don't pop it or push the player
                                if (p.isOnMap) { //touching the map, count which way it's pushed, however hard
                                    touching++
                                    tx += p.nx
                                    ty += p.ny
                                }
                                if (crush > 0) {
                                    if (crush > squash) squash = crush
                                    pressed += crush
                                    px += crush * p.nx //out of the surface it's on, so pushes from one surface never cancel out, but pushes from opposite sides do
                                    py += crush * p.ny
                                }
                            }
                            this.squash = squash
                            this.pressed = pressed / n
                            this.push.x = px / n
                            this.push.y = py / n
                            this.squeezed = (touching - Math.sqrt(tx * tx + ty * ty)) / n //share of the ring touching the map from opposite sides, 0 on one flat surface, about 0.3 times the share touching in a corner, and the whole share touching in a corridor
                        },
                        feelMobs(ring, cx, cy, R) { //mobs push the ring out of themselves where they touch it, and pull on it a little where they're close, so it wraps around them
                            let fx = 0
                            let fy = 0
                            let felt = 0 //mobs touching or near the ring
                            const band = this.mobReach * R
                            for (const who of mob) {
                                if (!who.alive || (who.isBadTarget && !who.isMobBullet) || who.isInvulnerable) continue
                                const mx = who.position.x - cx //from the ball's center, like the ring
                                const my = who.position.y - cy
                                const reach = who.radius + band
                                const edge = 1.5 * R + reach
                                if (mx * mx + my * my > edge * edge) continue
                                let isFelt = false
                                for (const p of ring) {
                                    const dx = p.x - mx
                                    const dy = p.y - my
                                    const d2 = dx * dx + dy * dy
                                    if (d2 > reach * reach) continue
                                    const d = Math.sqrt(d2) || 1
                                    const f = d < who.radius ? this.mobPush * (who.radius - d) : -this.mobPull * R * (1 - (d - who.radius) / band) //out of the mob, or toward it
                                    p.mx += f * dx / d
                                    p.my += f * dy / d
                                    isFelt = true
                                    fx += f * dx / d
                                    fy += f * dy / d
                                }
                                if (isFelt) felt++
                            }
                            const crowd = felt > this.mobCrowd ? Math.sqrt(this.mobCrowd / felt) : 1 //a crowd shares the push, see mobCrowd
                            this.mobForce.x = crowd * fx
                            this.mobForce.y = crowd * fy
                            if (!felt) return
                            const n = ring.length
                            const spread = tech.isPlasmaRing ? this.ringMobSpread : 0
                            const share = j => 0.5 + 0.5 * Math.cos(Math.PI * j / (spread + 1))
                            let total = 0
                            for (let j = -spread; j <= spread; j++) total += share(j)
                            for (let i = 0; i < n; i++) { //share each point's push with its neighbors, the shares add up to 1, so the total push is the same
                                const p = ring[i]
                                if (!p.mx && !p.my) continue
                                for (let j = -spread; j <= spread; j++) {
                                    const q = ring[(i + j + n) % n]
                                    const k = crowd * share(j) / total
                                    q.vx += k * p.mx
                                    q.vy += k * p.my
                                }
                                p.mx = 0
                                p.my = 0
                            }
                        },
                        springs(ring, size) { //move a ring of points one cycle like a soft body, a spring to each point's spot (ax, ay), air pressure, and small random ripples, returns the share of its spots' area it has
                            const n = ring.length
                            let area = 0
                            let area0 = 0
                            for (let i = 0; i < n; i++) {
                                const p = ring[i]
                                const q = ring[(i + 1) % n]
                                area += p.x * q.y - q.x * p.y
                                area0 += p.ax * q.ay - q.ax * p.ay
                            }
                            const fill = area0 > 0 ? area / area0 : 1
                            const pressure = this.pressure * (1 - fill)
                            for (let i = 0; i < n; i++) {
                                const p = ring[i]
                                const prev = ring[(i - 1 + n) % n]
                                const next = ring[(i + 1) % n]
                                const smoothX = 0.5 * (prev.x - prev.ax + next.x - next.ax) - (p.x - p.ax) //how much further its neighbors are from their spots than it is, so it bends with them but a round ring has none
                                const smoothY = 0.5 * (prev.y - prev.ay + next.y - next.ay) - (p.y - p.ay)
                                p.fx = this.stiffness * (p.ax - p.x) + this.smoothness * smoothX + 0.5 * pressure * (next.y - prev.y) //a spring to its spot, a pull to bend with its neighbors, and pressure out from the ring, as long as the stretch of ring around this point
                                p.fy = this.stiffness * (p.ay - p.y) + this.smoothness * smoothY + 0.5 * pressure * (prev.x - next.x)
                            }
                            const spread = tech.isPlasmaRing ? this.ringRippleSpread : 0 //plasma ring tech: lumpy ripples
                            const ripple = tech.isPlasmaRing ? this.ringRipple : this.ripple
                            for (let k = 0; k < this.rippleKicks; k++) {
                                const at = Math.floor(Math.random() * n)
                                const kick = 2 * ripple * size * (Math.random() - 0.5)
                                for (let j = -spread; j <= spread; j++) { //the kicked point, and its neighbors less and less
                                    const p = ring[(at + j + n) % n]
                                    const share = 0.5 + 0.5 * Math.cos(Math.PI * j / (spread + 1))
                                    p.fx += share * kick * p.ux
                                    p.fy += share * kick * p.uy
                                }
                            }
                            for (const p of ring) {
                                p.vx = (p.vx + p.fx) * this.damping
                                p.vy = (p.vy + p.fy) * this.damping
                                p.x += p.vx
                                p.y += p.vy
                            }
                            return fill
                        },
                        loopPath(points) { //a smooth closed loop through the points
                            const n = points.length
                            ctx.beginPath();
                            ctx.moveTo((points[n - 1].x + points[0].x) / 2, (points[n - 1].y + points[0].y) / 2)
                            for (let i = 0; i < n; i++) {
                                const next = points[(i + 1) % n]
                                ctx.quadraticCurveTo(points[i].x, points[i].y, (points[i].x + next.x) / 2, (points[i].y + next.y) / 2)
                            }
                            ctx.closePath()
                        },
                        drawRing(points, width, alpha) { //plasma ring tech: a glowing loop, a wide faint stroke under a pink one and a wide bright core, it leaves the loop as the path for cyclotron's stroke
                            this.loopPath(points)
                            const flicker = 0.85 + 0.3 * Math.random()
                            alpha += 0.15 * Math.random()
                            const isHighPower = m.fieldUpgrades[5].isHighPower //plasma torch's secret combo: lavender
                            ctx.lineJoin = "round"
                            ctx.strokeStyle = isHighPower ? `rgba(150,120,255,${0.25 * alpha})` : `rgba(255,75,255,${0.25 * alpha})`
                            ctx.lineWidth = 2.2 * width * flicker
                            ctx.stroke();
                            ctx.strokeStyle = isHighPower ? `rgba(190,170,255,${0.7 * alpha})` : `rgba(255,150,255,${0.7 * alpha})`
                            ctx.lineWidth = 1.25 * width * flicker
                            ctx.stroke();
                            ctx.strokeStyle = isHighPower ? `rgba(245,242,255,${alpha})` : `rgba(255,245,255,${alpha})`
                            ctx.lineWidth = 0.7 * width * flicker
                            ctx.stroke();
                        },
                        isOnRing(points, who, halfWidth) { //plasma ring tech: a mob touching the ring's band, its body counts
                            const x = who.position.x
                            const y = who.position.y
                            const reach = halfWidth + who.radius
                            for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
                                const a = points[i]
                                const ex = points[j].x - a.x
                                const ey = points[j].y - a.y
                                const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey || 1)))
                                const dx = a.x + t * ex - x
                                const dy = a.y + t * ey - y
                                if (dx * dx + dy * dy < reach * reach) return true
                            }
                            return false
                        },
                        drawBlob(points, x, y, alpha) { //the glowing ball in the shape of its ring, used by the ball and its explosion
                            //a radial gradient stretched into an ellipse fitted to the ring, so the glow follows the squished shape in one fill
                            const n = points.length
                            let cx = 0
                            let cy = 0
                            for (const p of points) {
                                cx += p.x
                                cy += p.y
                            }
                            cx /= n
                            cy /= n
                            let xx = 0
                            let yy = 0
                            let xy = 0
                            for (const p of points) {
                                xx += (p.x - cx) * (p.x - cx)
                                yy += (p.y - cy) * (p.y - cy)
                                xy += (p.x - cx) * (p.y - cy)
                            }
                            const mid = (xx + yy) / (2 * n)
                            const spread = Math.sqrt((xx - yy) * (xx - yy) / (4 * n * n) + xy * xy / (n * n))
                            const flicker = 0.99 + 0.02 * Math.random()
                            const major = Math.max(1, flicker * Math.sqrt(2 * (mid + spread))) //points spread evenly around a circle have half its radius squared as their variance
                            const minor = Math.max(1, flicker * Math.sqrt(2 * Math.max(0, mid - spread)))

                            this.loopPath(points)
                            alpha += 0.15 * Math.random()
                            const stop = 0.75 + 0.1 * Math.random()
                            const isHighPower = m.fieldUpgrades[5].isHighPower //plasma torch's secret combo: lavender
                            const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
                            gradient.addColorStop(0, `rgba(255,255,255,${alpha})`);
                            gradient.addColorStop(stop, isHighPower ? `rgba(245,242,255,${alpha})` : `rgba(255,245,255,${alpha})`);
                            gradient.addColorStop(stop + 0.1, isHighPower ? `rgba(215,200,255,${alpha})` : `rgba(255,200,255,${alpha})`);
                            gradient.addColorStop(1, isHighPower ? `rgba(150,120,255,${alpha})` : `rgba(255,75,255,${alpha})`); //past the ellipse it stays this color
                            ctx.fillStyle = gradient
                            ctx.save()
                            ctx.translate(cx, cy)
                            ctx.rotate(0.5 * Math.atan2(2 * xy, xx - yy))
                            ctx.scale(major, minor)
                            ctx.fill(); //the path was built before the transform, so only the gradient stretches
                            ctx.restore()
                            ctx.strokeStyle = isHighPower ? `rgba(130,95,255,${alpha})` : `rgba(255,0,230,${alpha})` //a bright edge, and it leaves the outline as the path for cyclotron's stroke
                            ctx.lineWidth = 2
                            ctx.stroke();
                        },
                        fire() {
                            const drain = 0.06
                            if (m.energy > drain) m.energy -= drain
                            this.isAttached = false;
                            const speed = 5 + Math.min(15, 80 / this.mass) //scale speed with mass
                            Matter.Body.setVelocity(this, {
                                x: player.velocity.x * 0.4 + speed * Math.cos(m.angle),
                                y: speed * Math.sin(m.angle)
                            });
                            this.releaseSpeed = Vector.magnitude(this.velocity)
                            m.plasmaBall.setPositionToNose()
                            this.fitToMap()
                        },
                        scale(scale) {
                            if (this.circleRadius > this.radiusLimit) Matter.Body.scale(m.plasmaBall, scale, scale); //shrink fast
                        },
                        isSolitonInReach() { //soliton tech: hold the ring until a mob is close enough for it to reach, returns that mob or null
                            const end = 1.4 * this.effectRadius + 40
                            const band = this.ringWidth * this.effectRadius
                            const points = tech.isPlasmaRing ? this.ring.map(p => ({ x: this.position.x + p.x, y: this.position.y + p.y })) : null
                            for (const who of mob) {
                                if (!who.alive || (who.isBadTarget && !who.isMobBullet) || who.isInvulnerable) continue
                                const d = Vector.magnitude(Vector.sub(this.position, who.position))
                                if (tech.isPlasmaRing) { //plasma ring tech: close to the loop, the wave doesn't reach the middle
                                    if (d < 1.6 * this.effectRadius + band + who.radius && this.isOnRing(points, who, band / 2 + 40)) return who
                                } else if (d < end + who.radius) {
                                    return who
                                }
                            }
                            return null
                        },
                        solitonWaveSpeed: 0.4, //soliton tech with plasma ring tech: ring points the wave moves each cycle, so it goes around the 24 in about a second
                        solitonWaveLength: 4, //soliton tech with plasma ring tech: ring points the wave stretches back from its front
                        solitonWave(dmg, who) { //soliton tech with plasma ring tech: a black wave runs once around the loop counterclockwise, starting next to who, bonus damage to each mob it passes
                            const ball = this
                            const n = this.ring.length
                            let start = 0
                            let best = Infinity
                            for (let i = 0; i < n; i++) {
                                const p = this.ring[i]
                                const dx = this.position.x + p.x - who.position.x
                                const dy = this.position.y + p.y - who.position.y
                                if (dx * dx + dy * dy < best) {
                                    best = dx * dx + dy * dy
                                    start = i
                                }
                            }
                            const hits = []
                            const wave = [] //points along the wave, front first
                            simulation.ephemera.push({
                                isProjectile: true, //b.clearProjectiles() discards it
                                traveled: 0,
                                didBreak: false,
                                do() {
                                    this.traveled += ball.solitonWaveSpeed
                                    if (!ball.isOn || this.traveled > n) {
                                        simulation.removeEphemera(this)
                                        return
                                    }
                                    if (!this.didBreak && typeof destructibleTerrain !== "undefined") {
                                        this.didBreak = true;
                                        destructibleTerrain.breakWall(ball.position, Math.max(32, ball.effectRadius * 1.2), Math.max(2.0, dmg * 0.14), "explosion");
                                    }
                                    const cx = ball.position.x
                                    const cy = ball.position.y
                                    const front = start - this.traveled //lower index is counterclockwise on screen, since y points down
                                    const length = Math.min(ball.solitonWaveLength, this.traveled) //it grows out of where it started
                                    wave.length = 0
                                    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
                                    for (let k = 0; k <= 8; k++) { //along the ring from the front back to the tail, between ring points
                                        const at = ((front + k * length / 8) % n + n) % n
                                        const i = Math.floor(at)
                                        const t = at - i
                                        const a = ball.ring[i]
                                        const next = ball.ring[(i + 1) % n]
                                        const x = cx + a.x + t * (next.x - a.x)
                                        const y = cy + a.y + t * (next.y - a.y)
                                        wave.push({ x, y })
                                        if (x < minX) minX = x
                                        if (x > maxX) maxX = x
                                        if (y < minY) minY = y
                                        if (y > maxY) maxY = y
                                    }
                                    const band = ball.ringWidth * ball.effectRadius
                                    for (const who of mob) {
                                        if (!who.alive || (who.isBadTarget && !who.isMobBullet) || who.isInvulnerable || hits.includes(who)) continue
                                        const reach = band / 2 + who.radius
                                        const x = who.position.x
                                        const y = who.position.y
                                        if (x < minX - reach || x > maxX + reach || y < minY - reach || y > maxY + reach) continue //too far from this part of the wave
                                        for (let k = 0; k < wave.length - 1; k++) {
                                            const a = wave[k]
                                            const ex = wave[k + 1].x - a.x
                                            const ey = wave[k + 1].y - a.y
                                            const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey || 1)))
                                            const dx = a.x + t * ex - x
                                            const dy = a.y + t * ey - y
                                            if (dx * dx + dy * dy < reach * reach) {
                                                hits.push(who)
                                                who.damage(dmg)
                                                break
                                            }
                                        }
                                    }
                                    //a thin fifth of a circle across the ring at the front, bowed a little the way it's going, like a wave front
                                    const ahead = ((front - 0.5) % n + n) % n
                                    const i = Math.floor(ahead)
                                    const a = ball.ring[i]
                                    const next = ball.ring[(i + 1) % n]
                                    const t = ahead - i
                                    const angle = Math.atan2(cy + a.y + t * (next.y - a.y) - wave[0].y, cx + a.x + t * (next.x - a.x) - wave[0].x)
                                    const half = Math.PI / 5 //half the arc's angle, a fifth of a circle
                                    const r = 1.25 * band / (2 * Math.sin(half)) //its ends span the ring's pink stroke
                                    const back = r * Math.cos(half) //its center is this far behind the front, so its ends are across the ring from each other at the front
                                    ctx.beginPath()
                                    ctx.arc(wave[0].x - back * Math.cos(angle), wave[0].y - back * Math.sin(angle), r, angle - half, angle + half)
                                    ctx.lineWidth = Math.max(1.5, 0.04 * band)
                                    ctx.strokeStyle = "rgba(0,0,0,0.85)"
                                    ctx.stroke()
                                },
                            })
                        },
                        soliton(dmg) { //soliton tech: a black ring grows out of the ball over 15 cycles, bonus damage to each mob it reaches
                            const ball = this
                            const start = 0.6 * this.effectRadius
                            const end = 1.4 * this.effectRadius + 40
                            const hits = []
                            simulation.ephemera.push({
                                isProjectile: true, //b.clearProjectiles() discards it
                                count: 0,
                                do() {
                                    this.count++
                                    if (this.count > 15) {
                                        simulation.removeEphemera(this)
                                        return
                                    }
                                    const radius = start + (end - start) * this.count / 15
                                    if ((this.count === 8 || this.count === 15) && typeof destructibleTerrain !== "undefined") {
                                        destructibleTerrain.breakWall(ball.position, Math.max(30, radius * 0.72), Math.max(1.8, dmg * 0.14), "explosion");
                                    }
                                    for (const who of mob) {
                                        if (!who.alive || (who.isBadTarget && !who.isMobBullet) || who.isInvulnerable || hits.includes(who)) continue
                                        if (Vector.magnitude(Vector.sub(ball.position, who.position)) < radius + who.radius) {
                                            hits.push(who)
                                            who.damage(dmg)
                                        }
                                    }
                                    ctx.beginPath()
                                    ctx.arc(ball.position.x, ball.position.y, radius, 0, 2 * Math.PI)
                                    ctx.lineWidth = 6 * (1 - this.count / 18)
                                    ctx.strokeStyle = "#000"
                                    ctx.stroke()
                                },
                            })
                        },
                        reset() {
                            const scale = 1 / this.circleRadius
                            Matter.Body.scale(this, scale, scale); //grow
                            this.alpha = 0.7
                            this.isOn = false
                            this.pressed = 0
                            this.squeezed = 0
                            this.resetRing(2 * this.circleRadius)
                            // this.isAttached = true;
                        },
                        do() {
                            if (this.isOn) {
                                this.effectRadius = 2 * m.plasmaBall.circleRadius * (0.6 + 0.4 * tech.isPlasmaRange)
                                const solitonTarget = tech.isSoliton && !(this.solitonCycle > simulation.cycle) && this.isSolitonInReach() //skip looking for mobs while the burst is cooling down
                                if (solitonTarget) {
                                    const bonus = b.solitonReady(this, b.solitonCost, 0.01) //each excess energy adds 0.01x
                                    if (bonus) {
                                        const dmg = this.solitonCycles * this.damage * bonus * ((tech.isControlPlasma && !this.isAttached) ? 2 : 1) * (tech.isPlasmaRing ? this.ringDamage : 1) //cyclotron tech, plasma ring tech
                                        if (tech.isPlasmaRing) {
                                            this.solitonWave(dmg, solitonTarget)
                                        } else {
                                            this.soliton(dmg)
                                        }
                                    }
                                }

                                if (this.isAttached) {
                                    this.fitToMap()
                                    this.soften()
                                    if (this.squeezed > this.squeezeFree) this.scale(1 - this.squeezeShrink * (this.squeezed - this.squeezeFree)) //squeezed into a space smaller than the ball, it shrinks to fit
                                    //squished against the map, the ball pushes the player away from it, so charging over the floor floats you up
                                    player.force.x += this.pushPower * this.push.x * player.mass * simulation.g
                                    player.force.y += this.pushPower * this.push.y * player.mass * simulation.g
                                } else {
                                    const previousPosition = { x: this.positionPrev.x, y: this.positionPrev.y } //keep the actual incoming path before forces, drag, or a bounce change velocity
                                    const drain = this.flyDrain * this.drain * (tech.isCapacitor ? 2 : 1) //a light drain while it's out, capacitor bank tech drains 2x while charging, so this too
                                    if (m.energy > drain) m.energy -= drain
                                    this.soften()
                                    if (this.squeezed > this.squeezeFree) this.scale(1 - this.squeezeShrink * (this.squeezed - this.squeezeFree)) //squeezed into a space smaller than the ball, it shrinks to fit
                                    if (this.mobForce.x || this.mobForce.y) Matter.Body.setVelocity(this, { x: this.velocity.x + this.mobCouple * this.mobForce.x, y: this.velocity.y + this.mobCouple * this.mobForce.y }) //the mobs pushing and pulling on the ring push and pull the ball
                                    const push = Vector.magnitude(this.push)
                                    const isRubber = tech.isPlasmaRing //plasma ring tech: it bounces instead of popping
                                    let into = 0 //how much it's moving into the map it's squished against, 0 sliding along it, 1 straight in
                                    if (push > 0 && this.speed > 0) {
                                        into = Math.max(0, -(this.velocity.x * this.push.x + this.velocity.y * this.push.y) / (push * this.speed))
                                        if (!isRubber) Matter.Body.setVelocity(this, Vector.mult(this.velocity, 1 - this.squashDrag * this.squash * into)) //slows down squishing in
                                    }
                                    if (isRubber && this.squash > this.bounceSquash && into > 0) { //bounce off the way the map pushes it, the ring stays squished and springs back as it leaves
                                        const nx = this.push.x / push
                                        const ny = this.push.y / push
                                        const vn = this.velocity.x * nx + this.velocity.y * ny
                                        Matter.Body.setVelocity(this, { x: this.velocity.x - (1 + this.bounciness) * vn * nx, y: this.velocity.y - (1 + this.bounciness) * vn * ny })
                                    }
                                    if ((!isRubber && this.squash > this.popSquash && into > 0.3) || this.squash > 0.9 || Matter.Query.segmentAny(this.near, previousPosition, this.position)) { //squished in too far, or its center reached the map
                                        this.explode()
                                        Matter.Body.setVelocity(this, { x: 0, y: 0 });
                                        this.reset()
                                        return
                                    }
                                }

                                //damage nearby mobs
                                const dmg = this.damage * ((tech.isControlPlasma && !this.isAttached) ? 2 : 1) * (tech.isPlasmaRing ? this.ringDamage : 1) //cyclotron tech, plasma ring tech, for touching and arcs
                                if (!m.isTimeDilated && simulation.cycle % 6 === 0 && (this.effectRadius >= 14 || !this.isAttached) && typeof destructibleTerrain !== "undefined") {
                                    destructibleTerrain.breakWall({ x: this.position.x, y: this.position.y }, Math.max(20, this.effectRadius * 0.95), Math.max(0.85, dmg * 2.5), "explosion");
                                }
                                const points = this.ring.map(p => ({ x: this.position.x + p.x, y: this.position.y + p.y })) //the ring in the world
                                let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
                                for (const p of points) {
                                    if (p.x < minX) minX = p.x
                                    if (p.x > maxX) maxX = p.x
                                    if (p.y < minY) minY = p.y
                                    if (p.y > maxY) maxY = p.y
                                }
                                const ringBand = this.ringWidth * this.effectRadius //plasma ring tech
                                const arcList = []
                                const dischargeRange = 150 + 1600 * tech.plasmaDischarge + 1.3 * this.effectRadius
                                for (let i = 0, len = mob.length; i < len; i++) {
                                    if (mob[i].alive && (!mob[i].isBadTarget || mob[i].isMobBullet) && !mob[i].isInvulnerable) {
                                        const sub = Vector.magnitude(Vector.sub(this.position, mob[i].position))
                                        const reach = mob[i].radius + (tech.isPlasmaRing ? ringBand / 2 : 0)
                                        const isNear = mob[i].position.x >= minX - reach && mob[i].position.x <= maxX + reach && mob[i].position.y >= minY - reach && mob[i].position.y <= maxY + reach
                                        if (isNear && (tech.isPlasmaRing ? this.isOnRing(points, mob[i], ringBand / 2) : this.isInBlob(points, mob[i]))) { //touch the squished shape, or only its band with plasma ring
                                            mob[i].damage(dmg);
                                            this.electronvolt(mob[i])
                                            if (tech.isPlasmaFreeze) b.coldPlasma(mob[i])
                                            if (mob[i].speed > 5) {
                                                Matter.Body.setVelocity(mob[i], { x: mob[i].velocity.x * 0.6, y: mob[i].velocity.y * 0.6 });
                                            } else {
                                                Matter.Body.setVelocity(mob[i], { x: mob[i].velocity.x * 0.93, y: mob[i].velocity.y * 0.93 });
                                            }
                                        } else if (sub < dischargeRange + mob[i].radius) {
                                            arcList.push(mob[i]) //populate electrical arc list, line of sight is only checked once an arc fires
                                        }
                                    }
                                }
                                let visible = null //arc targets the ball can see
                                for (let i = 0; i < arcList.length; i++) {
                                    if (tech.plasmaDischarge > Math.random()) {
                                        if (!visible) visible = arcList.filter(who => !Matter.Query.segmentAny(map, who.position, this.position))
                                        if (!visible.includes(arcList[i])) continue //a mob behind a wall doesn't add a chance for an arc
                                        const who = visible[Math.floor(Math.random() * visible.length)]
                                        who.damage(dmg * this.arcDamage);
                                        this.electronvolt(who)
                                        if (tech.isPlasmaFreeze) b.coldPlasma(who)
                                        //draw arcs, plasma ring tech: from the closest point of the ring
                                        let from = this.position
                                        if (tech.isPlasmaRing) {
                                            let best = Infinity
                                            for (const p of points) {
                                                const d2 = (p.x - who.position.x) * (p.x - who.position.x) + (p.y - who.position.y) * (p.y - who.position.y)
                                                if (d2 < best) {
                                                    best = d2
                                                    from = p
                                                }
                                            }
                                        }
                                        const sub = Vector.sub(who.position, from)
                                        const unit = Vector.normalise(sub)
                                        let len = 12
                                        const step = Vector.magnitude(sub) / (len + 2)
                                        let x = from.x
                                        let y = from.y
                                        ctx.beginPath();
                                        ctx.moveTo(x, y);
                                        for (let i = 0; i < len; i++) {
                                            x += step * (unit.x + (Math.random() - 0.5))
                                            y += step * (unit.y + (Math.random() - 0.5))
                                            ctx.lineTo(x, y);
                                        }
                                        ctx.lineTo(who.position.x, who.position.y);
                                        ctx.strokeStyle = "#88f";
                                        ctx.lineWidth = 6 + 3 * Math.random();
                                        ctx.stroke();
                                        if (who.damageReduction) {
                                            simulation.drawList.push({
                                                x: who.position.x,
                                                y: who.position.y,
                                                radius: 15,
                                                color: "rgba(150,150,255,0.4)",
                                                time: 15
                                            });
                                        }
                                    }
                                }

                                //graphics
                                if (tech.isPlasmaRing) {
                                    this.drawRing(points, ringBand, this.alpha)
                                } else {
                                    this.drawBlob(points, this.position.x, this.position.y, this.alpha)
                                }
                                if (tech.isControlPlasma) {
                                    if (!this.isAttached) {
                                        //extra stroke to show 2x damage
                                        ctx.strokeStyle = m.fieldUpgrades[5].isHighPower ? "rgb(120,80,255)" : "rgb(255, 0, 212)"; //plasma torch's secret combo: lavender
                                        ctx.lineWidth = Math.max(2, 0.04 * this.effectRadius);
                                        ctx.stroke();
                                    }
                                    //mouse control
                                    const mouseUnit = Vector.normalise(Vector.sub(simulation.mouseInGame, this.position))
                                    let speed = Vector.magnitude(this.velocity) //save current speed
                                    if (!this.isAttached && speed < this.releaseSpeed) speed += 0.01 * (this.releaseSpeed - speed) //a slowed ball eases back up to its release speed over about 5 seconds
                                    const push = Vector.mult(mouseUnit, 0.008 * Math.pow(speed, 1.8)) //roughly optimized to produce similar turing radius for different sizes
                                    Matter.Body.setVelocity(this, Vector.add(push, this.velocity));
                                    const direction = Vector.magnitude(this.velocity) > 0.01 ? Vector.normalise(this.velocity) : mouseUnit //a stopped ball starts back up towards the mouse
                                    Matter.Body.setVelocity(this, Vector.mult(direction, speed)); //keep speed constant
                                }

                                //draw arc from the edge inward in a random walk
                                ctx.beginPath();
                                const edge = this.ring[Math.floor(Math.random() * this.ring.length)]
                                let where = { x: this.position.x + 0.98 * edge.x, y: this.position.y + 0.98 * edge.y }
                                ctx.moveTo(where.x, where.y)
                                const sub = Vector.normalise(Vector.sub(this.position, where))
                                for (let i = 0, len = 7; i < len; i++) {
                                    const step = Vector.rotate(Vector.mult(sub, 17 * Math.random()), 2 * (Math.random() - 0.5))
                                    where = Vector.add(where, step)
                                    ctx.lineTo(where.x, where.y)
                                }
                                ctx.strokeStyle = "#88f";
                                ctx.lineWidth = 0.5 + 2 * Math.random();
                                ctx.stroke();
                            }
                        },
                        electronvolt(who) { //electronvolt tech: a mob the ball, its arcs, or its explosion damages sends 100 energy back, at most every electronvoltDelay cycles for each mob, but not from shields, mob bullets, or mobs that can't be hurt, like the stream
                            if (!tech.isElectronvolt || who.isInvulnerable || who.isShielded || who.shield || who.isMobBullet || who.electronvoltCycle > simulation.cycle) return
                            who.electronvoltCycle = simulation.cycle + this.electronvoltDelay
                            m.energy += 1 //not m.addEnergy(), so it isn't lost while you're immune after a hit
                            simulation.energyGenGraphic()
                        },
                        isInBlob(points, who) { //a mob's center is inside the shape, or its body reaches over the edge
                            const x = who.position.x
                            const y = who.position.y
                            const r2 = who.radius * who.radius
                            let isInside = false
                            for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
                                const a = points[i]
                                const b = points[j]
                                if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) isInside = !isInside //crossings to the right
                                const ex = b.x - a.x
                                const ey = b.y - a.y
                                const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey || 1)))
                                const dx = a.x + t * ex - x
                                const dy = a.y + t * ey - y
                                if (dx * dx + dy * dy < r2) return true
                            }
                            return isInside
                        },
                        explode() { //a blast that grows out of the ball's squished shape and stops at the map, damaging mobs inside it, plasma ring tech: it collapses inward instead
                            const ball = this
                            const x = this.position.x
                            const y = this.position.y
                            const R = this.effectRadius //the ball resets right after, so keep its size
                            const fade = 0.05 / tech.bulletsLastLonger //anti-shear topology tech: lasts longer, so it keeps growing
                            const isRing = tech.isPlasmaRing //plasma ring tech: a ring shockwave that shrinks inward, it only burns mobs its band passes over
                            const rate = isRing ? 0.95 : 1.05 //how much it grows each cycle
                            const growth = Math.max(1, Math.pow(rate, 1 / fade)) //how much it grows over its life
                            const ring = this.ring.map(p => { //a copy of the ring that keeps rippling as it grows, each point grows out from the center along its own line, until the map
                                const r = Math.sqrt(p.x * p.x + p.y * p.y) || 1
                                const hit = vertexCollision({ x, y }, { x: x + growth * p.x, y: y + growth * p.y }, [map])
                                return { x: p.x, y: p.y, vx: p.vx, vy: p.vy, fx: 0, fy: 0, ax: p.x, ay: p.y, ux: p.x / r, uy: p.y / r, r, wall: hit.who ? Math.sqrt(hit.dist2) : growth * r }
                            })
                            for (let i = 0, n = ring.length; i < n; i++) { //a ring tangled over itself, like a plasma ring knotted around mobs, collapses as a clean loop instead, its points back in order around the center
                                const p = ring[i]
                                const q = ring[(i + 1) % n]
                                if (p.x * q.y - p.y * q.x < 0) {
                                    ring.sort((a, b) => Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x))
                                    break
                                }
                            }
                            const points = ring.map(() => ({ x, y }))
                            const band = this.ringWidth * R
                            const dmg = this.damage * (tech.isControlPlasma ? 2 : 1) * (isRing ? this.ringDamage : 1) //cyclotron tech: a released ball does 2x damage, and it's always released when it explodes
                            if (typeof destructibleTerrain !== "undefined") {
                                destructibleTerrain.breakWall({ x, y }, Math.max(36, R * 1.45), Math.max(2.6, dmg * 6.5), "explosion");
                            }
                            simulation.ephemera.push({
                                isProjectile: true, //b.clearProjectiles() discards it
                                size: 1,
                                alpha: 1,
                                do() {
                                    //grow and fade
                                    this.size *= rate
                                    this.alpha -= fade
                                    if (this.alpha < 0) {
                                        simulation.removeEphemera(this)
                                        return
                                    }
                                    const gap = isRing ? 1.1 * band * this.size : 0 //plasma ring tech: keep the ring's glow off the map, it's drawn over it
                                    const keepOut = p => { //back off the map along its line
                                        const out = p.x * p.ux + p.y * p.uy - Math.max(0, p.wall - gap)
                                        if (out > 0) {
                                            p.x -= out * p.ux
                                            p.y -= out * p.uy
                                        }
                                    }
                                    for (const p of ring) { //grow with it, then only the map and the ripples change its shape
                                        p.x *= rate
                                        p.y *= rate
                                        p.vx *= rate
                                        p.vy *= rate
                                        keepOut(p)
                                        const r = Math.min(Math.max(0, p.wall - gap), p.r * this.size)
                                        p.ax = r * p.ux
                                        p.ay = r * p.uy
                                    }
                                    ball.springs(ring, R * this.size)
                                    let reach = 0
                                    for (let i = 0; i < ring.length; i++) {
                                        const p = ring[i]
                                        keepOut(p)
                                        points[i].x = x + p.x
                                        points[i].y = y + p.y
                                        reach = Math.max(reach, Math.abs(p.x) + Math.abs(p.y))
                                    }
                                    if (isRing) {
                                        ball.drawRing(points, band * this.size, this.alpha)
                                    } else {
                                        ball.drawBlob(points, x, y, this.alpha)
                                    }
                                    //damage mobs inside the blast
                                    for (let i = 0, len = mob.length; i < len; i++) {
                                        if (mob[i].alive && (!mob[i].isBadTarget || mob[i].isMobBullet) && !mob[i].isInvulnerable) {
                                            if (Vector.magnitude(Vector.sub({ x, y }, mob[i].position)) < reach + mob[i].radius && (isRing ? ball.isOnRing(points, mob[i], band * this.size / 2) : ball.isInBlob(points, mob[i]))) {
                                                mob[i].damage(dmg);
                                                ball.electronvolt(mob[i])
                                                if (tech.isPlasmaFreeze) b.coldPlasma(mob[i])
                                            }
                                        }
                                    }
                                },
                            })
                        }
                    });

                    Composite.add(engine.world, m.plasmaBall);
                    m.hold = function () {
                        if (m.isHolding) {
                            m.drawHold(m.holdingTarget);
                            m.holding();
                            m.throwBlock();
                        } else if (input.field) { //not hold but field button is pressed
                            m.fieldUpgrades[5].fieldOn()
                            if (m.fieldCDcycle < m.cycle) {
                                //field is active
                                if (!m.plasmaBall.isAttached) { //return ball to player
                                    if (m.plasmaBall.isOn) {
                                        m.plasmaBall.explode()
                                        m.plasmaBall.reset()
                                    } else {
                                        m.plasmaBall.isAttached = true
                                        m.plasmaBall.isOn = true
                                        m.plasmaBall.alpha = 0.7
                                        m.plasmaBall.setPositionToNose()

                                    }
                                } else if (m.energy > m.plasmaBall.drain) { //charge up when attached
                                    const grow = m.plasmaBall.growRate * Math.max(0.5, 1 - m.plasmaBall.pressedGrowth * m.plasmaBall.pressed) * Math.min(1, Math.max(0, (m.plasmaBall.squeezeStop - m.plasmaBall.squeezed) / (m.plasmaBall.squeezeStop - m.plasmaBall.squeezeFree))) //squished into the map it grows slower, and squeezed into a small space it stops
                                    if (tech.isCapacitor) {
                                        m.energy -= m.plasmaBall.drain * 2;
                                        const scale = 1 + 3 * grow * Math.pow(Math.max(1, m.plasmaBall.circleRadius), -1.8)
                                        Matter.Body.scale(m.plasmaBall, scale, scale); //grow
                                    } else {
                                        m.energy -= m.plasmaBall.drain;
                                        const scale = 1 + grow * Math.pow(Math.max(1, m.plasmaBall.circleRadius), -1.8)
                                        Matter.Body.scale(m.plasmaBall, scale, scale); //grow    
                                    }
                                    if (m.energy > m.maxEnergy) {
                                        m.energy -= m.plasmaBall.drain * 2;
                                        const scale = 1 + grow * Math.pow(Math.max(1, m.plasmaBall.circleRadius), -1.8)
                                        Matter.Body.scale(m.plasmaBall, scale, scale); //grow    
                                    }
                                    m.plasmaBall.setPositionToNose()

                                    //float
                                    const slowY = (player.velocity.y > 0) ? Math.max(0.5, 1 - 0.006 * player.velocity.y * player.velocity.y) : Math.max(0.997, 1 - 0.001 * Math.abs(player.velocity.y)) //down : up
                                    Matter.Body.setVelocity(player, {
                                        x: Math.max(0.95, 1 - 0.002 * Math.abs(player.velocity.x)) * player.velocity.x,
                                        y: slowY * player.velocity.y
                                    });
                                    if (player.velocity.y > 5) {
                                        player.force.y -= 0.9 * player.mass * simulation.g //less gravity when falling fast
                                    } else {
                                        player.force.y -= 0.5 * player.mass * simulation.g;
                                    }
                                } else {
                                    m.plasmaBall.fire()
                                }
                            }
                        } else if (input.pickup && m.fieldCDcycle < m.cycle) {
                            m.pickupPowerUp();
                            m.lookForBlock();
                            if (m.plasmaBall.isAttached) m.plasmaBall.fire()
                        } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) { //holding, but field button is released
                            m.pickUp();
                            if (m.plasmaBall.isAttached) m.plasmaBall.fire()
                        } else {
                            m.holdingTarget = null; //clears holding target (this is so you only pick up right after the field button is released and a hold target exists)
                            if (m.plasmaBall.isAttached) m.plasmaBall.fire()
                        }
                        m.drawRegenEnergy("rgba(0, 0, 0, 0.2)")
                        m.plasmaBall.do()
                    }
                } else { //extrude a wire of plasma
                    m.hold = function () {
                        let isFieldOn = false
                        if (m.isHolding) {
                            m.drawHold(m.holdingTarget);
                            m.holding();
                            m.throwBlock();
                        } else if (input.field && m.fieldCDcycle < m.cycle) { //not hold but field button is pressed
                            m.fieldUpgrades[5].fieldOn(b.extruder.canFire) //still grabs power ups while the stream is out of energy
                            isFieldOn = true
                        } else if (input.pickup && m.fieldCDcycle < m.cycle) {
                            m.pickupPowerUp();
                            m.lookForBlock();
                        } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) { //holding, but field button is released
                            m.pickUp();
                        } else {
                            m.holdingTarget = null; //clears holding target (this is so you only pick up right after the field button is released and a hold target exists)
                        }
                        m.drawRegenEnergy("rgba(0, 0, 0, 0.2)")
                        b.extruder.do(isFieldOn) //move, fire, and draw the wire
                    }
                }
            },
            effect() {
                m.fieldMeterColor = "#f0f"
                this.set();
            }
        },
        {
            name: "time dilation",
            descriptionFunction() {
                return `use <strong class='energy' data-help='energy'>energy</strong> to <strong style='letter-spacing: 2px;'>stop time</strong><br><strong>1.25x</strong> <strong class="color-speed" data-help="movement">movement</strong> and <strong><span class='color-fire-rate' data-help='fire-rate'>fire rate</span></strong><br><strong>12</strong> <strong class='energy' data-help='energy'>energy</strong> per second<em style ="float: right; font-family: monospace;font-size:0.8rem;color:#fff;">←↓→↑←↓→↑</em>`
            },
            keyLog: [null, null, null, null, null, null, null, null],
            isRewindMode: false, //m.fieldUpgrades[6].isRewindMode
            isRewinding: false,
            set() {
                //store event function so it can be found and removed in m.setField()
                m.fieldEvent = function (event) {
                    m.fieldUpgrades[6].keyLog.shift() //remove first element
                    m.fieldUpgrades[6].keyLog.push(event.code) //add new key to end
                    const patternA = ["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp",]
                    const patternB = [input.key.left, input.key.down, input.key.right, input.key.up, input.key.left, input.key.down, input.key.right, input.key.up]
                    const arraysEqual = (a, b) => a.length === b.length && a.every((val, i) => val === b[i]);
                    if (arraysEqual(m.fieldUpgrades[6].keyLog, patternA) || arraysEqual(m.fieldUpgrades[6].keyLog, patternB)) {
                        const drain = 0.1
                        if (m.energy > drain) {
                            m.energy -= drain

                            m.fieldUpgrades[6].isRewindMode = !m.fieldUpgrades[6].isRewindMode
                            window.removeEventListener("keydown", m.fieldEvent);
                            m.fieldUpgrades[6].set()
                            m.wakeCheck();
                        }
                        simulation.inGameConsole(`m<span class='color-symbol'>.</span>history<span class='color-symbol'>[(</span>m<span class='color-symbol'>.</span>cycle <span class='color-symbol'>-</span> 200<span class='color-symbol'>)</span> <span class='color-symbol'>%</span> 600<span class='color-symbol'>]</span> <em style="float: right;font-family: monospace;font-size: 0.9rem;color: #fff;">←↓→↑←↓→↑</em>`);
                    }
                }
                window.addEventListener("keydown", m.fieldEvent);

                m.fieldMeterColor = "#3fe"
                m.fieldFx = 1.25
                m.setMovement();
                b.setFireCD()
                if (m.fieldUpgrades[6].isRewindMode) {
                    m.rewindCount = 0
                    m.grabPowerUpRange2 = 600000
                    m.fieldUpgrades[6].rewindDrain = 1

                    m.hold = function () {
                        if (input.field) m.grabPowerUp();
                        if (m.isHolding) {
                            m.drawHold(m.holdingTarget);
                            m.holding();
                            m.throwBlock();
                            m.wakeCheck();
                        } else if (input.field && m.fieldCDcycle < m.cycle) { //not hold but field button is pressed
                            const drain = m.fieldUpgrades[6].rewindDrain * 0.002 / (1 + 0.05 * m.coupling)
                            m.fieldUpgrades[6].rewindDrain *= 1.0015
                            if (m.rewindCount === 0) m.lookForBlock();

                            if (!m.holdingTarget) {
                                if (m.energy > drain) {
                                    m.timeStop();
                                } else { //out of energy
                                    m.fieldCDcycle = m.cycle + 120;
                                    m.energy = 0;
                                    m.wakeCheck();
                                }
                                m.fieldUpgrades[6].isRewinding = true
                                m.rewindCount += 2;

                                let history = m.history[(simulation.cycle - m.rewindCount) % 600]
                                if (m.rewindCount > 599 || m.energy < drain) {
                                    m.rewindCount = 0;
                                    m.resetHistory();
                                    if (m.fireCDcycle < m.cycle + 60) m.fieldCDcycle = m.cycle + 60
                                    m.immuneCycle = m.cycle //if you reach the end of the history disable harm immunity
                                } else {
                                    //draw field everywhere
                                    ctx.globalCompositeOperation = "saturation"
                                    ctx.fillStyle = "#ccc";
                                    ctx.fillRect(-100000, -100000, 200000, 200000)
                                    ctx.globalCompositeOperation = "source-over"
                                    m.energy -= drain
                                    if (m.immuneCycle < m.cycle + 5) m.immuneCycle = m.cycle + 5; //player is immune to damage for 5 cycles
                                    Matter.Body.setPosition(player, history.position);
                                    Matter.Body.setVelocity(player, { x: history.velocity.x, y: history.velocity.y });

                                    if (m.health < history.health) {
                                        m.health = history.health
                                        if (m.health > m.maxHealth) m.health = m.maxHealth
                                        m.displayHealth();
                                    }

                                    m.yOff = history.yOff
                                    if (m.yOff < 48) {
                                        m.doCrouch()
                                    } else {
                                        m.undoCrouch()
                                    }

                                    ctx.beginPath();
                                    ctx.moveTo(m.pos.x, m.pos.y)
                                    const percentLeft = m.rewindCount / 600
                                    ctx.arc(m.pos.x, m.pos.y, 30, 3 * Math.PI / 2, 2 * Math.PI * (1 - percentLeft) + 3 * Math.PI / 2);
                                    ctx.lineTo(m.pos.x, m.pos.y)
                                    ctx.fillStyle = `rgba(0,150,150,${percentLeft})`;
                                    ctx.fill()
                                    m.grabPowerUpEasy();
                                }
                            }
                        } else if (input.pickup && m.fieldCDcycle < m.cycle) {
                            m.pickupPowerUp();
                            m.lookForBlock();
                            m.rewindCount = 0;
                            m.wakeCheck();
                        } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) { //holding, but field button is released
                            m.pickUp();
                            m.rewindCount = 0;
                            m.wakeCheck();
                        } else if (tech.isTimeStop && player.speed < 1 && m.onGround && (b.activeGun === 3 ? input.fire : !input.fire)) {
                            m.timeStop();
                            m.rewindCount = 0;
                        } else {
                            m.holdingTarget = null; //clears holding target (this is so you only pick up right after the field button is released and a hold target exists)
                            m.rewindCount = 0;
                            m.wakeCheck();
                        }
                        m.drawRegenEnergy() // this calls  m.regenEnergy(); also
                        if (!(input.field && m.fieldCDcycle < m.cycle)) {
                            if (m.fieldUpgrades[6].rewindDrain > 1) m.fieldUpgrades[6].rewindDrain /= 1.0005
                            if (m.fieldUpgrades[6].isRewinding) {
                                m.fieldUpgrades[6].isRewinding = false
                                m.resetHistory()
                            }
                        }
                    }
                } else {
                    m.grabPowerUpRange2 = 200000
                    m.fieldFire = true;
                    m.isTimeDilated = false;
                    m.hold = function () {
                        if (input.field && !m.isHolding) m.grabPowerUp(); //grab power ups even while out of energy or on cooldown
                        if (m.isHolding) {
                            m.wakeCheck();
                            m.drawHold(m.holdingTarget);
                            m.holding();
                            m.throwBlock();
                        } else if (input.field && m.fieldCDcycle < m.cycle) {
                            const drain = 0.0026 / (1 + 0.05 * m.coupling)
                            if (m.energy > drain) m.energy -= drain
                            m.lookForBlock();
                            if (m.energy > drain) {
                                m.timeStop();
                                if (!simulation.isTimeSkipping) m.drawTimeDilationActive();
                            } else { //out of energy
                                m.fieldCDcycle = m.cycle + 120;
                                m.energy = 0;
                                m.wakeCheck();
                            }
                        } else if (input.pickup && m.fieldCDcycle < m.cycle) {
                            m.wakeCheck();
                            m.pickupPowerUp();
                            m.lookForBlock();
                        } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) { //holding, but field button is released
                            m.wakeCheck();
                            m.pickUp();
                        } else if (tech.isTimeStop && player.speed < 1 && m.onGround && (b.activeGun === 3 ? input.fire : !input.fire && m.fireCDcycle < m.cycle)) { //frame-dragging, wave keeps time stopped while firing
                            m.timeStop();
                            if (!simulation.isTimeSkipping) m.drawTimeDilationActive();
                        } else {
                            m.wakeCheck();
                            m.holdingTarget = null; //clears holding target (this is so you only pick up right after the field button is released and a hold target exists)
                        }
                        m.drawRegenEnergy()
                    }
                }
            },
            effect() {
                m.fieldHarmReduction = tech.isTimeStop ? 0.6 : 1 //frame-dragging
                this.set();
            }
        },
        {
            name: "metamaterial cloaking",
            descriptionFunction() {
                return `<strong>0.6x</strong> <strong class='color-defense' data-help='defense'>damage taken</strong> and <strong class='color-d' data-help='damage'>damage</strong> while <strong class='color-cloaked' data-help='cloaking'>cloaked</strong><br>after <strong class='color-cloaked' data-help='cloaking'>decloaking</strong> <strong>4x</strong> <strong class='color-d' data-help='damage'>damage</strong> for up to <strong>1.7</strong> s<br><strong>6</strong> <strong class='energy' data-help='energy'>energy</strong> per second<em style ="float: right; font-family: monospace;font-size:1rem;color:#fff;">↑↓←↓→</em>`
            },
            keyLog: [null, null, null, null, null],
            smallFieldRadius: 110,
            cloakRange: 155, //cloak size, separate from m.fieldRange so the deflecting field stays normal size
            effect: () => {
                //store event function so it can be found and removed in m.setField()
                m.fieldEvent = function (event) {
                    m.fieldUpgrades[7].keyLog.shift() //remove first element
                    m.fieldUpgrades[7].keyLog.push(event.code) //add new key to end
                    const patternA = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowDown", "ArrowRight"]
                    const patternB = [input.key.up, input.key.down, input.key.left, input.key.down, input.key.right]
                    const arraysEqual = (a, b) => a.length === b.length && a.every((val, i) => val === b[i]);
                    if (arraysEqual(m.fieldUpgrades[7].keyLog, patternA) || arraysEqual(m.fieldUpgrades[7].keyLog, patternB)) {
                        if (m.fieldUpgrades[7].smallFieldRadius === 110) {
                            m.fieldUpgrades[7].smallFieldRadius = 60
                            simulation.inGameConsole(`<strong>4</strong><span class='color-symbol'>→</span><strong>5.5x</strong> <strong class='color-cloaked' data-help='cloaking'>decloaking</strong> <strong class='color-d' data-help='damage'>damage</strong> &nbsp; &nbsp; <em style="float: right;font-family: monospace;font-size: 1rem;color: #fff;">↑↓←↓→</em>`);
                        } else {
                            m.fieldUpgrades[7].smallFieldRadius = 110
                            simulation.inGameConsole(`<strong>5.5</strong><span class='color-symbol'>→</span><strong>4x</strong> <strong class='color-cloaked' data-help='cloaking'>decloaking</strong> <strong class='color-d' data-help='damage'>damage</strong> &nbsp; &nbsp; <em style="float: right;font-family: monospace;font-size: 1rem;color: #fff;">↑↓←↓→</em>`);
                        }
                    }
                }
                window.addEventListener("keydown", m.fieldEvent);

                m.fieldFire = true;
                m.fieldMeterColor = "#333";
                m.fieldPhase = 0;
                m.isCloak = false
                m.fieldDrawRadius = 0
                m.fieldUpgrades[7].cloakRange = m.fieldRange
                m.isSneakAttack = true;
                m.sneakAttackCycle = 0;
                m.enterCloakCycle = 0;
                m.drawCloak = function () {
                    m.fieldPhase += 0.007
                    const wiggle = 0.15 * Math.sin(m.fieldPhase * 0.5)
                    ctx.beginPath();
                    ctx.ellipse(m.pos.x, m.pos.y, m.fieldDrawRadius * (1 - wiggle), m.fieldDrawRadius * (1 + wiggle), m.fieldPhase, 0, 2 * Math.PI);
                    ctx.fillStyle = "#fff"
                    ctx.globalCompositeOperation = "destination-in";
                    ctx.fill();
                    ctx.globalCompositeOperation = "source-over";
                    ctx.clip();
                }
                m.hold = function () {
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if (input.field && m.fieldCDcycle < m.cycle) { //not hold and field button is pressed
                        if (m.energy > m.fieldRegen) m.energy -= m.fieldRegen
                        m.grabPowerUp();
                        m.lookForBlock();
                        if (m.energy > m.minEnergyToDeflect) { //deflect like the field emitter
                            m.drawCloakField();
                            m.pushMobsFacing();
                        }
                    } else if (input.pickup && m.fieldCDcycle < m.cycle) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                    } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) { //holding target exists, and field button is not pressed
                        m.pickUp();
                    } else {
                        m.holdingTarget = null; //clears holding target (this is so you only pick up right after the field button is released and a hold target exists)
                    }
                    //not shooting (or using field) enable cloak
                    if (m.energy < 0.05 && m.fireCDcycle < m.cycle && !input.fire) m.fireCDcycle = m.cycle
                    if ((b.activeGun === 3 ? input.fire && !input.field : (m.fireCDcycle + 20 < m.cycle && !input.fire))) { //automatically cloak if not firing
                        if (!m.isCloak) {
                            m.isCloak = true //enter cloak
                            m.fieldHarmReduction = 0.6;
                            m.enterCloakCycle = m.cycle
                            if (tech.isCloakHealLastHit && m.lastHit > 0) {
                                const heal = Math.min(0.75 * m.lastHit, m.energy)
                                m.addHealth(heal); //heal from last hit
                                m.lastHit = 0
                                simulation.drawList.push({ //add dmg to draw queue
                                    x: m.pos.x,
                                    y: m.pos.y,
                                    radius: Math.sqrt(heal) * 200,
                                    color: "rgba(0,255,200,0.6)",
                                    time: 16
                                });
                            }
                            if (tech.isIntangible) b.setBotsIntangible(true)
                        }
                    } else if (m.isCloak) { //exit cloak
                        m.sneakAttackCycle = m.cycle
                        m.isCloak = false
                        m.fieldHarmReduction = 1

                        b.setBotsIntangible(false)
                        if (tech.isCloakStun) { //stun nearby mobs after exiting cloak
                            const stunRange = m.fieldDrawRadius * 1.25
                            for (let i = 0, len = mob.length; i < len; ++i) {
                                if (!mob[i].isBadTarget && Vector.magnitude(Vector.sub(mob[i].position, m.pos)) < stunRange && !Matter.Query.rayAny(map, mob[i].position, m.pos)) {
                                    mobs.statusStun(mob[i], 120)
                                }
                            }
                        }
                    }

                    const field = m.fieldUpgrades[7]
                    if (m.isCloak) {
                        field.cloakRange = field.cloakRange * 0.85 + field.smallFieldRadius
                        m.fieldDrawRadius = field.cloakRange * 1.1
                        m.drawCloak()
                        ctx.beginPath();
                        ctx.arc(m.pos.x, m.pos.y, 35 * player.scale, 0, 2 * Math.PI);
                        ctx.strokeStyle = "rgba(255,255,255,0.25)";
                        ctx.lineWidth = 10
                        ctx.stroke();
                    } else if (field.cloakRange < 4000) {
                        field.cloakRange += 90
                        m.fieldDrawRadius = field.cloakRange
                        m.drawCloak()
                    }
                    if (tech.isIntangible) {
                        if (m.isCloak) {
                            player.collisionFilter.mask = cat.map
                            let inPlayer = Matter.Query.region(mob, player.bounds)
                            if (inPlayer.length > 0) {
                                for (let i = 0; i < inPlayer.length; i++) {
                                    if (m.energy > 0) {
                                        if (!inPlayer[i].isUnblockable) m.energy -= 0.004 + 0.0005 * simulation.difficultyMode;
                                        if (inPlayer[i].shield) m.energy -= 0.015 + 0.001 * simulation.difficultyMode;
                                    }
                                }
                            }
                        } else {
                            player.collisionFilter.mask = cat.body | cat.map | cat.mob | cat.mobBullet | cat.mobShield //normal collisions
                        }
                    }
                    m.drawRegenEnergyCloaking()
                    //ambush damage lasts 0.66 cycles per cycle spent cloaked, up to 100 cycles
                    const sneakAttackEnd = m.sneakAttackCycle + Math.min(100, 0.66 * (m.cycle - m.enterCloakCycle))
                    if (m.isSneakAttack && sneakAttackEnd > m.cycle) { //show sneak attack status
                        m.fieldDamage = (4 + (m.fieldUpgrades[7].smallFieldRadius === 110 ? 0 : 1.5)) * (1 + 0.06 * m.coupling)
                        const timeLeft = (sneakAttackEnd - m.cycle) * 0.5
                        ctx.beginPath();
                        ctx.arc(m.pos.x, m.pos.y, 32 * player.scale, 0, 2 * Math.PI);
                        ctx.strokeStyle = "rgba(180,30,70,0.5)";
                        ctx.lineWidth = Math.max(Math.min(10, timeLeft), 3);
                        ctx.stroke();
                    } else {
                        m.fieldDamage = m.isCloak ? 0.6 : 1
                    }
                }
            }
        },
        {
            name: "pilot wave",
            descriptionFunction() {
                return `use <strong class='energy' data-help='energy'>energy</strong> to guide <strong class='block' data-help='block'>blocks</strong><br><div class="circle-grid tech" data-help="orb-tech"></div> <div class="circle-grid gun" data-help="orb-gun"></div> <div class="circle-grid field" data-help="orb-field"></div> have <strong>+3</strong> <strong class='color-choice' data-help='choice'><span>ch</span><span>oi</span><span>ces</span></strong><br><strong>10</strong> <strong class='energy' data-help='energy'>energy</strong> per second<em style ="float: right; font-family: monospace;font-size:1rem;color:#fff;">↓↓→↓←↓↓</em>`
            },
            keyLog: [null, null, null, null, null, null, null],
            collider: null,
            fieldMass: 1,
            drain: 1,
            guide(who, spin) { //move a block or bullet with the field, drift it toward the center, and cancel gravity
                Matter.Body.setVelocity(who, this.collider.velocity);
                Matter.Body.setAngularVelocity(who, who.angularVelocity * spin)
                const sub = Vector.sub(m.fieldPosition, who.position)
                const push = Vector.mult(Vector.normalise(sub), 0.0001 * who.mass * Vector.magnitude(sub))
                who.force.x += push.x
                who.force.y += push.y - who.mass * simulation.g
            },
            effect: () => {
                m.fieldUpgrades[8].collider = Matter.Bodies.polygon(m.pos.x, m.pos.y, 8, 35, {
                    friction: 0,
                    frictionAir: 0.12,
                    collisionFilter: { category: cat.player, mask: cat.map }, //only hits the map, so the field slows down at walls
                    classType: "field",
                    lastSpeed: 0,
                });
                Composite.add(engine.world, m.fieldUpgrades[8].collider); //add to world

                //store event function so it can be found and removed in m.setField()
                m.fieldEvent = function (event) {
                    m.fieldUpgrades[8].keyLog.shift() //remove first element
                    m.fieldUpgrades[8].keyLog.push(event.code) //add new key to end
                    const patternA = ["ArrowDown", "ArrowDown", "ArrowRight", "ArrowDown", "ArrowLeft", "ArrowDown", "ArrowDown"]
                    const patternB = [input.key.down, input.key.down, input.key.right, input.key.down, input.key.left, input.key.down, input.key.down]
                    const arraysEqual = (a, b) => a.length === b.length && a.every((val, i) => val === b[i]);
                    if (m.crouch || !(arraysEqual(m.fieldUpgrades[8].keyLog, patternA) || arraysEqual(m.fieldUpgrades[8].keyLog, patternB))) return

                    const width = 90 + Math.floor(30 * Math.random())
                    const height = 11 + Math.floor(7 * Math.random())
                    const yOff = 60
                    const blockRegion = {
                        min: { x: m.pos.x - width, y: m.pos.y + yOff - height },
                        max: { x: m.pos.x + width, y: m.pos.y + yOff + height }
                    }
                    if (!Matter.Query.region(map, blockRegion).length) {
                        //move player up away from block
                        Matter.Body.setPosition(player, { x: player.position.x, y: player.position.y - height })

                        //spawn a block
                        body[body.length] = Matter.Bodies.rectangle(m.pos.x, blockRegion.max.y, width * 2, height * 2, {
                            friction: 0.05,
                            frictionAir: 0.001,
                            collisionFilter: {
                                category: cat.body,
                                mask: cat.player | cat.map | cat.body | cat.bullet | cat.mob | cat.mobBullet
                            },
                            classType: "body",
                            isPilotWave: true,
                        });
                        Composite.add(engine.world, body[body.length - 1]); //add to world
                        simulation.inGameConsole(`Composite<span class='color-symbol'>.</span>add<span class='color-symbol'>(</span>engine.world<span class='color-symbol'>,</span> block<span class='color-symbol'>)</span> &nbsp; &nbsp; <em style ="float: right; font-family: monospace;font-size:1rem;color:#fff;">//↓↓→↓←↓↓</em>`);
                    }
                }
                window.addEventListener("keydown", m.fieldEvent);

                m.fieldMeterColor = "#333"
                m.fieldPhase = 0;
                m.fieldPosition = { x: simulation.mouseInGame.x, y: simulation.mouseInGame.y }
                m.lastFieldPosition = { x: simulation.mouseInGame.x, y: simulation.mouseInGame.y }
                m.fieldOn = false;
                m.fieldFire = true;
                m.fieldRadius = 0;
                m.drop();
                m.hold = function () {
                    let isOn = (tech.isNoPilotCost ? !input.field : input.field)
                    if (tech.isPrinter && input.field && m.fieldCDcycle < m.cycle && input.down && !m.isHolding) {
                        m.printBlock()
                    }
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        if (tech.isPrinter && (input.field || input.pickup)) m.growPrintedBlock()
                        m.throwBlock()
                    } else if (input.pickup && m.fieldCDcycle < m.cycle) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                    } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) {
                        m.pickUp();
                    } else {
                        m.holdingTarget = null; //clears holding target (this is so you only pick up right after the field button is released and a hold target exists)
                    }
                    if (isOn) {
                        if (m.fieldCDcycle < m.cycle) {
                            if (!m.fieldOn) { // if field was off, teleport to player
                                m.fieldOn = true;
                                Matter.Body.setPosition(m.fieldUpgrades[8].collider, m.pos);
                                m.fieldPosition.x = m.pos.x
                                m.fieldPosition.y = m.pos.y
                            }
                            const graphicScale = 1.2 //the draw range is a bit bigger then the interaction range
                            //when field is on it smoothly moves towards the mouse
                            const sub = Vector.sub(simulation.mouseInGame, m.fieldUpgrades[8].collider.position)
                            const mag = Vector.magnitude(sub)

                            //adjust speed of field here, and with friction and mass above where the collier is spawned
                            const fieldMassScale = Math.max(1.5, Math.pow(m.fieldUpgrades[8].fieldMass, 0.3)) //how much mass inside the field slows the push and cap
                            const scaledMag = 0.00000017 / fieldMassScale * Math.pow(mag, 2) //having the mag squared makes the effect weaker in close for fine movement
                            let push = Vector.mult(Vector.normalise(sub), scaledMag)
                            const cap = 0.17 / fieldMassScale //acts like a "speed limit"
                            if (Vector.magnitude(push) > cap) push = Vector.mult(Vector.normalise(push), cap)
                            m.fieldUpgrades[8].collider.force = push

                            //check for map collisions
                            if (Matter.Query.rayAny(map, m.fieldPosition, m.fieldUpgrades[8].collider.position)) {
                                Matter.Body.setVelocity(m.fieldUpgrades[8].collider, Vector.mult(m.fieldUpgrades[8].collider.velocity, 0.6))
                                m.fieldRadius *= 0.6
                            }
                            m.fieldPosition.x = m.fieldUpgrades[8].collider.position.x
                            m.fieldPosition.y = m.fieldUpgrades[8].collider.position.y

                            //grab power ups into the field
                            for (let i = 0, len = powerUp.length; i < len; ++i) {
                                if (powerUp[i].cycle < 10 || (tech.isEnergyNoAmmo && powerUp[i].name === "ammo")) continue
                                const dxP = m.fieldPosition.x - powerUp[i].position.x;
                                const dyP = m.fieldPosition.y - powerUp[i].position.y;
                                const dist2 = dxP * dxP + dyP * dyP + 200;
                                const graphicRange = graphicScale * m.fieldRadius
                                if (
                                    dist2 < graphicRange * graphicRange &&
                                    !simulation.isChoosing &&
                                    (tech.isOverHeal || powerUp[i].name !== "heal" || m.maxHealth - m.health > 0.01)
                                    && !simulation.paused
                                ) { //use power up if it is close enough
                                    simulation.ephemera.push({
                                        count: 5, //cycles before it self removes
                                        PposX: powerUp[i].position.x,
                                        PposY: powerUp[i].position.y,
                                        size: powerUp[i].size,
                                        color: powerUp[i].color,
                                        do() {
                                            this.count--
                                            if (this.count < 0) simulation.removeEphemera(this)
                                            ctx.beginPath();
                                            ctx.arc(this.PposX, this.PposY, this.size * (this.count + 2) / 7, 0, 2 * Math.PI);
                                            ctx.fillStyle = this.color
                                            ctx.fill();
                                        },
                                    })

                                    powerUps.onPickUp(powerUp[i]);
                                    powerUp[i].effect();
                                    Matter.Composite.remove(engine.world, powerUp[i]);
                                    powerUp.splice(i, 1);
                                    break; //because the array order is messed up after splice
                                }
                            }

                            let radiusGoal, radiusSmooth, drainPassive
                            if (Matter.Query.rayAny(map, m.fieldPosition, player.position)) { //is there something blocking the player's view of the field
                                radiusGoal = 0
                                radiusSmooth = 0.995
                                drainPassive = 1.5 * m.fieldRegen * m.fieldUpgrades[8].drain
                            } else {
                                radiusGoal = Math.max(50, 250 - 2 * m.fieldUpgrades[8].collider.speed)
                                radiusSmooth = 0.97
                                drainPassive = m.fieldRegen * m.fieldUpgrades[8].drain
                            }
                            if (tech.isNoPilotCost) drainPassive = 0
                            m.fieldRadius = m.fieldRadius * radiusSmooth + radiusGoal * (1 - radiusSmooth)

                            //track velocity change for calculating block energy drain
                            const speedChange = Math.max(0, m.fieldUpgrades[8].collider.speed - m.fieldUpgrades[8].collider.lastSpeed)
                            m.fieldUpgrades[8].collider.lastSpeed = m.fieldUpgrades[8].collider.speed

                            if (m.energy >= drainPassive) {
                                m.energy -= drainPassive;
                                m.fieldUpgrades[8].fieldMass = 1
                                const radius2 = m.fieldRadius * m.fieldRadius
                                for (let i = 0, len = body.length; i < len; ++i) {
                                    if (Vector.magnitudeSquared(Vector.sub(body[i].position, m.fieldPosition)) < radius2 && !body[i].isNotHoldable) {
                                        const drainBlock = m.fieldUpgrades[8].drain * speedChange * body[i].mass * 0.000095
                                        if (m.energy > drainBlock) {
                                            m.energy -= drainBlock;
                                            m.fieldUpgrades[8].guide(body[i], 0.8)
                                            m.fieldUpgrades[8].fieldMass += body[i].mass
                                            if (m.standingOn === body[i] && m.onGround) {
                                                //try to stop the walk animation
                                                m.walk_cycle -= m.flipLegs * m.Vx / player.scale
                                                m.stepSize = 0
                                                //extra stability
                                                Matter.Body.setAngularVelocity(body[i], body[i].angularVelocity * 0)
                                                //match velocity upto a change of 10 per cycle
                                                const limit = 10
                                                const deltaV = Math.max(-limit, Math.min((m.fieldUpgrades[8].collider.velocity.x - player.velocity.x), limit))
                                                Matter.Body.setVelocity(player, { x: player.velocity.x + deltaV, y: player.velocity.y });
                                            }

                                        } else {
                                            m.fieldCDcycle = m.cycle + 60;
                                            m.fieldOn = false
                                            m.fieldRadius = 0
                                            break
                                        }
                                    }
                                }
                                for (let i = 0, len = bullet.length; i < len; ++i) { //slow bullets are guided too, without costing energy
                                    if (!bullet[i].botType && bullet[i].speed < 30 && Vector.magnitudeSquared(Vector.sub(bullet[i].position, m.fieldPosition)) < radius2 && !bullet[i].isNotHoldable && bullet[i].collisionFilter.mask !== 0) {
                                        m.fieldUpgrades[8].guide(bullet[i], 0.99)
                                    }
                                }

                                const rotate = m.cycle * 0.008;
                                m.fieldPhase += 0.2
                                const off1 = 1 + 0.06 * Math.sin(m.fieldPhase);
                                const off2 = 1 - 0.06 * Math.sin(m.fieldPhase);
                                ctx.beginPath();
                                ctx.ellipse(m.fieldPosition.x, m.fieldPosition.y, graphicScale * m.fieldRadius * off1, graphicScale * m.fieldRadius * off2, rotate, 0, 2 * Math.PI);
                                ctx.globalCompositeOperation = "exclusion";
                                ctx.fillStyle = "#fff";
                                ctx.fill();
                                ctx.globalCompositeOperation = "source-over";
                                ctx.beginPath();
                                ctx.ellipse(m.fieldPosition.x, m.fieldPosition.y, graphicScale * m.fieldRadius * off1, graphicScale * m.fieldRadius * off2, rotate, 0, 2 * Math.PI * m.energy / m.maxEnergy);
                                if (radiusGoal || m.cycle % 5) {
                                    ctx.strokeStyle = "#000";
                                } else {
                                    ctx.strokeStyle = "#fff";
                                }
                                ctx.lineWidth = 4;
                                ctx.stroke();

                            } else {
                                m.fieldCDcycle = m.cycle + 60;
                                m.fieldOn = false
                                m.fieldRadius = 0
                            }
                        }
                    } else {
                        m.fieldOn = false
                        m.fieldRadius = 0
                    }
                    //grab power ups normally at player too
                    if (input.field) m.grabPowerUp();
                    m.drawRegenEnergy("rgba(0,0,0,0.2)")
                }
            }
        },
        {
            name: "wormhole",
            energyCost() {
                return (tech.isFreeWormHole ? 0.02 : 0.16) + 0.08 * this.manifoldCount()
            },
            manifoldCount() { //how many manifold boosts are active, each lasts 5 seconds after entering a wormhole
                if (!tech.isNewWormHoleDamage) return 0
                let count = 0
                for (let i = 0; i < tech.manifoldEnds.length; i++) if (tech.manifoldEnds[i] > simulation.cycle) count++
                return count
            },
            teleportUp(rayResults) { //↓↓↓↑↓ put the player on the highest open ledge the ray hit
                rayResults.sort((a, b) => b.body.position.y - a.body.position.y)
                for (let i = 0, len = Math.min(10, rayResults.length); i < len; i++) {
                    const h = rayResults[i].body.bounds.min.y
                    if (!Matter.Query.rayAny(map, { x: m.pos.x, y: h }, { x: m.pos.x, y: h - 150 }, 50)) {
                        simulation.translatePlayerAndCamera({ x: m.pos.x, y: h - 90 })
                        return true
                    }
                }
                return false
            },
            eatBlock(index, hole) { //a block shrank away inside a wormhole
                Matter.Composite.remove(engine.world, body[index]);
                body.splice(index, 1);
                m.fieldRange *= 0.8
                if (m.coupling > 0) {
                    m.addEnergy(0.03 * m.coupling * level.isReducedRegen)
                    for (let i = 0, len = Math.min(15, m.coupling / 5); i < len; i++) simulation.energyGenGraphic()
                }
                if (tech.isWormholeWorms) { //pandimensional spermia
                    for (let i = 0, len = 1 + Math.floor(4 * Math.random()); i < len; i++) {
                        b.worm(Vector.add(hole, Vector.rotate({ x: m.fieldRange * 0.4, y: 0 }, 2 * Math.PI * Math.random())))
                        Matter.Body.setVelocity(bullet[bullet.length - 1], Vector.mult(Vector.rotate(m.hole.unit, Math.PI / 2), -10));
                    }
                }
                if (tech.isBlockDup && tech.blockDupCount < 0.4) {
                    tech.blockDupCount += 0.02
                    simulation.inGameConsole(`<span class='color-var'>duplicationChance</span><span class='color-symbol'>++</span> <em>//${(tech.blockDupCount * 100).toFixed(0)}% for anyon</em>`);
                }
            },
            radiate(where) { //Hawking radiation, leave a radioactive zone where you entered the wormhole, based on neutron bomb
                simulation.ephemera.push({
                    onLevel: level.onLevel,
                    position: { x: where.x, y: where.y },
                    damageRadius: 100,
                    maxDamageRadius: 350,
                    do() {
                        if (!m.alive || this.onLevel !== level.onLevel) {
                            simulation.removeEphemera(this)
                            return
                        }
                        if (!m.isTimeDilated) { //stay paused with bullets while time is frozen, like invariant
                            this.damageRadius = this.damageRadius * 0.85 + 0.15 * this.maxDamageRadius //smooth radius towards max
                            this.maxDamageRadius -= 1
                            if (this.damageRadius < 15) {
                                simulation.removeEphemera(this)
                                return
                            }
                            //aoe damage to player
                            if (Vector.magnitude(Vector.sub(player.position, this.position)) < this.damageRadius) {
                                const DRAIN = (tech.isRadioactiveResistance ? 0.0025 * 0.2 : 0.0025)
                                if (m.energy > DRAIN) {
                                    if (m.immuneCycle < m.cycle) m.energy -= DRAIN
                                } else {
                                    m.energy = 0;
                                    m.takeDamage((tech.isRadioactiveResistance ? 0.00016 * 0.2 : 0.00016) * tech.radioactiveDamage * spawn.dmgToPlayerByLevelsCleared())
                                }
                            }
                            //aoe damage to mobs
                            const dmg = 0.15 * tech.radioactiveDamage
                            if (simulation.cycle % 8 === 0 && typeof destructibleTerrain !== "undefined") {
                                destructibleTerrain.breakWall(this.position, Math.max(24, this.damageRadius * 0.7), Math.max(0.8, 1.0 * tech.radioactiveDamage), "explosion");
                            }
                            for (let i = 0, len = mob.length; i < len; i++) {
                                if (Vector.magnitude(Vector.sub(mob[i].position, this.position)) < this.damageRadius + mob[i].radius) {
                                    const mobDmg = Matter.Query.rayAny(map, mob[i].position, this.position) ? 0.2 * dmg : dmg //reduce damage if a wall is in the way
                                    mob[i].damage(mob[i].shield ? mobDmg * 3 : mobDmg);
                                    mob[i].locatePlayer();
                                }
                            }
                        }
                        ctx.beginPath();
                        ctx.arc(this.position.x, this.position.y, this.damageRadius, 0, 2 * Math.PI);
                        ctx.globalCompositeOperation = "lighter"
                        ctx.fillStyle = `rgba(25,139,170,${0.2 + 0.06 * Math.random()})`;
                        ctx.fill();
                        ctx.globalCompositeOperation = "source-over"
                    },
                })
            },
            descriptionFunction() {
                return `use <strong>${(100 * this.energyCost()).toFixed(0)}</strong> <strong class='energy' data-help='energy'>energy</strong> to enter a <strong class='color-worm' data-help='wormhole'>wormhole</strong><br><strong>+8%</strong> chance to <strong class='color-dup' data-help='duplicate'>duplicate</strong> <strong>power ups</strong><br><strong>8</strong> <strong class='energy' data-help='energy'>energy</strong> per second<em style ="float: right; font-family: monospace;font-size:1rem;color:#fff;">↓↓↓↑↓</em>`
            },
            keyLog: [null, null, null, null, null],
            effect: function () {
                //store event function so it can be found and removed in m.setField()
                m.fieldEvent = function (event) {
                    m.fieldUpgrades[9].keyLog.shift() //remove first element
                    m.fieldUpgrades[9].keyLog.push(event.code) //add new key to end
                    const patternA = ["ArrowDown", "ArrowDown", "ArrowDown", "ArrowUp", "ArrowDown"]
                    const patternB = [input.key.down, input.key.down, input.key.down, input.key.up, input.key.down,]
                    const arraysEqual = (a, b) => a.length === b.length && a.every((val, i) => val === b[i]);
                    const drain = m.fieldUpgrades[9].energyCost()
                    if (m.energy > drain && (arraysEqual(m.fieldUpgrades[9].keyLog, patternA) || arraysEqual(m.fieldUpgrades[9].keyLog, patternB))) {
                        m.energy -= drain
                        const rayResults = Matter.Query.ray(map, m.pos, { x: m.pos.x, y: m.pos.y - 10000 }, 50)
                        let hasTeleported = false
                        if (rayResults.length) { //teleport up to the highest open ledge
                            hasTeleported = m.fieldUpgrades[9].teleportUp(rayResults)
                            if (hasTeleported) requestAnimationFrame(() => { Matter.Body.setVelocity(player, { x: 0, y: 0 }); });
                        } else { //nothing above, so check below
                            const rayResultsDown = Matter.Query.ray(map, m.pos, { x: m.pos.x, y: m.pos.y + 10000 }, 50)
                            if (rayResultsDown.length) {
                                hasTeleported = m.fieldUpgrades[9].teleportUp(rayResultsDown)
                                if (hasTeleported) Matter.Body.setVelocity(player, { x: 0, y: 0 });
                            }
                        }
                        if (!hasTeleported) simulation.translatePlayerAndCamera({ x: m.pos.x, y: player.position.y - 20 }) //show failure as a short teleport
                    }
                }
                window.addEventListener("keydown", m.fieldEvent);

                m.fieldMeterColor = "#bbf"
                m.duplicateChance = 0.08
                m.fieldRange = 0
                powerUps.setPowerUpMode(); //needed after adjusting duplication chance

                m.hold = function () {
                    if (m.hole.isOn) { //m.hole is reset in m.setHoldDefaults()
                        // draw holes
                        m.fieldRange = 0.97 * m.fieldRange + 0.03 * (50 + 10 * Math.sin(simulation.cycle * 0.025))
                        const semiMajorAxis = m.fieldRange + 30
                        const edge1a = Vector.add(Vector.mult(m.hole.unit, semiMajorAxis), m.hole.pos1)
                        const edge1b = Vector.add(Vector.mult(m.hole.unit, -semiMajorAxis), m.hole.pos1)
                        const edge2a = Vector.add(Vector.mult(m.hole.unit, semiMajorAxis), m.hole.pos2)
                        const edge2b = Vector.add(Vector.mult(m.hole.unit, -semiMajorAxis), m.hole.pos2)
                        ctx.beginPath();
                        ctx.moveTo(edge1a.x, edge1a.y)
                        ctx.bezierCurveTo(m.hole.pos1.x, m.hole.pos1.y, m.hole.pos2.x, m.hole.pos2.y, edge2a.x, edge2a.y);
                        ctx.lineTo(edge2b.x, edge2b.y)
                        ctx.bezierCurveTo(m.hole.pos2.x, m.hole.pos2.y, m.hole.pos1.x, m.hole.pos1.y, edge1b.x, edge1b.y);
                        ctx.fillStyle = `rgba(255,255,255,${200 / m.fieldRange / m.fieldRange})`
                        ctx.fill();
                        ctx.beginPath();
                        ctx.ellipse(m.hole.pos1.x, m.hole.pos1.y, m.fieldRange, semiMajorAxis, m.hole.angle, 0, 2 * Math.PI)
                        ctx.ellipse(m.hole.pos2.x, m.hole.pos2.y, m.fieldRange, semiMajorAxis, m.hole.angle, 0, 2 * Math.PI)
                        ctx.fillStyle = `rgba(255,255,255,${32 / m.fieldRange})`
                        ctx.fill();

                        //suck power ups
                        for (let i = 0, len = powerUp.length; i < len; ++i) {
                            //which hole is closer
                            const dxP1 = m.hole.pos1.x - powerUp[i].position.x;
                            const dyP1 = m.hole.pos1.y - powerUp[i].position.y;
                            const dxP2 = m.hole.pos2.x - powerUp[i].position.x;
                            const dyP2 = m.hole.pos2.y - powerUp[i].position.y;
                            let dxP, dyP, dist2
                            if (dxP1 * dxP1 + dyP1 * dyP1 < dxP2 * dxP2 + dyP2 * dyP2) {
                                dxP = dxP1
                                dyP = dyP1
                            } else {
                                dxP = dxP2
                                dyP = dyP2
                            }
                            dist2 = dxP * dxP + dyP * dyP;
                            if (dist2 < 600000) {
                                powerUp[i].force.x += 4 * (dxP / (dist2 + 200)) * powerUp[i].mass; // float towards hole
                                powerUp[i].force.y += 4 * (dyP / (dist2 + 200)) * powerUp[i].mass - powerUp[i].mass * simulation.g; //negate gravity
                                Matter.Body.setVelocity(powerUp[i], { x: powerUp[i].velocity.x * 0.05, y: powerUp[i].velocity.y * 0.05 });
                                if (dist2 < 1000 && !simulation.isChoosing && !simulation.paused) { //use power up if it is close enough
                                    simulation.ephemera.push({
                                        count: 5, //cycles before it self removes
                                        PposX: powerUp[i].position.x,
                                        PposY: powerUp[i].position.y,
                                        size: powerUp[i].size,
                                        color: powerUp[i].color,
                                        do() {
                                            this.count--
                                            if (this.count < 0) simulation.removeEphemera(this)
                                            ctx.beginPath();
                                            ctx.arc(this.PposX, this.PposY, Math.max(1, this.size * (this.count + 1) / 7), 0, 2 * Math.PI);
                                            ctx.fillStyle = this.color
                                            ctx.fill();
                                        },
                                    })

                                    m.fieldRange *= 0.8
                                    powerUps.onPickUp(powerUp[i]);
                                    powerUp[i].effect();
                                    Matter.Composite.remove(engine.world, powerUp[i]);
                                    powerUp.splice(i, 1);
                                    break; //because the array order is messed up after splice
                                }
                            }
                        }
                        //suck and shrink blocks
                        const suckRange = 500
                        const shrinkRange = 100
                        const shrinkScale = 0.97;
                        const slowScale = 0.9
                        for (let i = 0, len = body.length; i < len; i++) {
                            if (!body[i].isNotHoldable && !body[i].isInvulnerable) {
                                const dist1 = Vector.magnitude(Vector.sub(m.hole.pos1, body[i].position))
                                const dist2 = Vector.magnitude(Vector.sub(m.hole.pos2, body[i].position))
                                const hole = dist1 < dist2 ? m.hole.pos1 : m.hole.pos2 //closer hole
                                const dist = Math.min(dist1, dist2)
                                if (dist < suckRange) {
                                    const pull = Vector.normalise(Vector.sub(hole, body[i].position))
                                    const slow = Vector.mult(body[i].velocity, slowScale)
                                    Matter.Body.setVelocity(body[i], Vector.add(slow, pull));
                                    //shrink
                                    if (!body[i].isImmutable && Vector.magnitude(Vector.sub(hole, body[i].position)) < shrinkRange) {
                                        Matter.Body.scale(body[i], shrinkScale, shrinkScale);
                                        if (body[i].mass < 0.05) {
                                            m.fieldUpgrades[9].eatBlock(i, m.hole.pos2) //worms always come out of the second hole
                                            break
                                        }
                                    }
                                }
                            }
                        }
                        if (tech.isWormHoleBullets) {
                            //teleport bullets
                            for (let i = 0, len = bullet.length; i < len; ++i) { //teleport bullets from hole1 to hole2
                                if (!bullet[i].botType && !bullet[i].isInHole) { //don't teleport bots
                                    if (Vector.magnitude(Vector.sub(m.hole.pos1, bullet[i].position)) < m.fieldRange) { //find if bullet is touching hole1
                                        Matter.Body.setPosition(bullet[i], Vector.add(m.hole.pos2, Vector.sub(m.hole.pos1, bullet[i].position)));
                                        m.fieldRange += 5
                                        bullet[i].isInHole = true
                                    } else if (Vector.magnitude(Vector.sub(m.hole.pos2, bullet[i].position)) < m.fieldRange) { //find if bullet is touching hole1
                                        Matter.Body.setPosition(bullet[i], Vector.add(m.hole.pos1, Vector.sub(m.hole.pos2, bullet[i].position)));
                                        m.fieldRange += 5
                                        bullet[i].isInHole = true
                                    }
                                }
                            }
                            // mobs get pushed away
                            for (let i = 0, len = mob.length; i < len; i++) {
                                if (Vector.magnitude(Vector.sub(m.hole.pos1, mob[i].position)) < 200) {
                                    const pull = Vector.mult(Vector.normalise(Vector.sub(m.hole.pos1, mob[i].position)), -0.07)
                                    Matter.Body.setVelocity(mob[i], Vector.add(mob[i].velocity, pull));
                                }
                                if (Vector.magnitude(Vector.sub(m.hole.pos2, mob[i].position)) < 200) {
                                    const pull = Vector.mult(Vector.normalise(Vector.sub(m.hole.pos2, mob[i].position)), -0.07)
                                    Matter.Body.setVelocity(mob[i], Vector.add(mob[i].velocity, pull));
                                }
                            }
                        }
                    }
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if (m.fieldCDcycle < m.cycle) {
                        if (input.pickup && !input.field) {
                            m.pickupPowerUp();
                            m.lookForBlock();
                        } else if (m.holdingTarget && !input.field) {
                            m.pickUp();
                        } else {
                            m.holdingTarget = null;
                        }
                        const scale = 40
                        const justPastMouse = Vector.add(Vector.mult(Vector.normalise(Vector.sub(simulation.mouseInGame, m.pos)), 25), simulation.mouseInGame) //used to see if the wormhole will collide with wall
                        const sub = Vector.sub(simulation.mouseInGame, m.pos)
                        const drain = m.fieldUpgrades[9].energyCost()
                        if (input.field) {
                            if (tech.isWormHolePause) { //invariant
                                if (m.immuneCycle < m.cycle + 1) m.immuneCycle = m.cycle + 1; //player is immune to damage for 1 cycle
                                m.freezeTime()
                                Matter.Body.setVelocity(player, { //keep player frozen
                                    x: 0,
                                    y: -55 * player.mass * simulation.g //undo gravity before it is added
                                });
                                player.force.x = 0
                                player.force.y = 0
                            }

                            m.grabPowerUp();
                            const unit = Vector.perp(Vector.normalise(sub))
                            const where = { x: m.pos.x + 30 * Math.cos(m.angle), y: m.pos.y + 30 * Math.sin(m.angle) }
                            m.fieldRange = 0.97 * m.fieldRange + 0.03 * (50 + 10 * Math.sin(simulation.cycle * 0.025))
                            const edge2a = Vector.add(Vector.mult(unit, 1.5 * m.fieldRange), simulation.mouseInGame)
                            const edge2b = Vector.add(Vector.mult(unit, -1.5 * m.fieldRange), simulation.mouseInGame)
                            //draw possible wormhole
                            ctx.beginPath();
                            ctx.moveTo(where.x, where.y)
                            ctx.bezierCurveTo(where.x, where.y, simulation.mouseInGame.x, simulation.mouseInGame.y, edge2a.x, edge2a.y);
                            ctx.moveTo(where.x, where.y)
                            ctx.bezierCurveTo(where.x, where.y, simulation.mouseInGame.x, simulation.mouseInGame.y, edge2b.x, edge2b.y);

                            if (
                                m.energy > drain &&
                                (tech.isWormholeMapIgnore || !Matter.Query.rayAny(map, m.pos, justPastMouse)) &&
                                !Matter.Query.rayAny(map, { x: simulation.mouseInGame.x, y: simulation.mouseInGame.y - scale }, { x: simulation.mouseInGame.x, y: simulation.mouseInGame.y + scale }, scale)
                            ) {
                                m.hole.isReady = true;
                                ctx.lineWidth = 1
                                ctx.strokeStyle = "#000"
                                ctx.stroke();
                            } else {
                                m.hole.isReady = false;
                                ctx.lineWidth = 1
                                ctx.strokeStyle = "#000"
                                ctx.lineDashOffset = 30 * Math.random()
                                ctx.setLineDash([20, 40]);
                                ctx.stroke();
                                ctx.setLineDash([]);
                            }
                        } else {
                            if (tech.isWormHolePause && m.isTimeDilated) m.wakeCheck();
                            //make new wormhole
                            if (
                                m.hole.isReady && m.energy > drain &&
                                (tech.isWormholeMapIgnore || !Matter.Query.rayAny(map, m.pos, justPastMouse)) &&
                                !Matter.Query.rayAny(map, { x: simulation.mouseInGame.x, y: simulation.mouseInGame.y - scale }, { x: simulation.mouseInGame.x, y: simulation.mouseInGame.y + scale }, scale)
                            ) {
                                m.energy -= drain
                                m.hole.isReady = false;
                                m.fieldRange = 0
                                if (tech.isWormholeMapIgnore) {
                                    simulation.translatePlayerAndCamera(simulation.mouseInGame) //too jerky
                                } else {
                                    Matter.Body.setPosition(player, simulation.mouseInGame);
                                }
                                m.buttonCD_jump = 0 //this might fix a bug with jumping

                                const velocity = Vector.mult(Vector.normalise(sub), 15)
                                Matter.Body.setVelocity(player, { x: velocity.x, y: velocity.y - 5 }); //an extra vertical kick so the player hangs in place longer

                                if (m.immuneCycle < m.cycle + 5) m.immuneCycle = m.cycle + 5; //player is immune to damage for 1/4 seconds 
                                // move bots to player
                                for (let i = 0; i < bullet.length; i++) {
                                    if (bullet[i].botType) {
                                        Matter.Body.setPosition(bullet[i], Vector.add(player.position, {
                                            x: 250 * (Math.random() - 0.5),
                                            y: 250 * (Math.random() - 0.5)
                                        }));
                                        Matter.Body.setVelocity(bullet[i], {
                                            x: 0,
                                            y: 0
                                        });
                                    }
                                }
                                //set holes
                                m.hole.isOn = true;
                                m.hole.pos1.x = m.pos.x
                                m.hole.pos1.y = m.pos.y
                                m.hole.pos2.x = player.position.x
                                m.hole.pos2.y = player.position.y
                                m.hole.angle = Math.atan2(sub.y, sub.x)
                                m.hole.unit = Vector.perp(Vector.normalise(sub))
                                if (tech.isWormholeRadiation) m.fieldUpgrades[9].radiate(m.hole.pos1)
                                if (tech.isNewWormHoleDamage) { //manifold, the boost is stored as an end cycle so it saves with the run
                                    tech.manifoldEnds = tech.manifoldEnds.filter(end => end > simulation.cycle)
                                    tech.manifoldEnds.push(simulation.cycle + 300)
                                    const ringPosition = 1 / 12 + Math.random() * 5 / 6;
                                    // Invert the Bezier's length fraction (3t^2 - 2t^3) once per ring.
                                    const ringT = 0.5 - Math.sin(Math.asin(1 - 2 * ringPosition) / 3);
                                    const ringWidth = 1 - 3 * ringT * (1 - ringT);
                                    simulation.ephemera.push({
                                        count: 300, //cycles before it self removes
                                        do() {
                                            this.count--
                                            if (this.count < 0) {
                                                simulation.removeEphemera(this)
                                            } else if (!simulation.isTimeSkipping && m.alive && m.fieldMode === 9 && m.hole.isOn) {
                                                ctx.save();
                                                ctx.beginPath();
                                                // Match the tube's local half-width as the wormhole animates.
                                                const radius = (m.fieldRange + 30) * ringWidth;
                                                const x = m.hole.pos1.x + (m.hole.pos2.x - m.hole.pos1.x) * ringPosition;
                                                const y = m.hole.pos1.y + (m.hole.pos2.y - m.hole.pos1.y) * ringPosition;
                                                ctx.ellipse(x, y, radius, radius * 0.3, m.hole.angle + Math.PI / 2, 0, 2 * Math.PI);
                                                ctx.strokeStyle = "#555";//"#fff";
                                                // Follow the tube's inverse-square opacity, mapped to 50-100%.
                                                const tubeOpacity = 200 / Math.max(1, m.fieldRange * m.fieldRange);
                                                ctx.globalAlpha = 0.5 + 0.5 * Math.max(0, Math.min(1, (tubeOpacity - 200 / 3600) / (200 / 1600 - 200 / 3600)));
                                                ctx.lineWidth = 1;
                                                ctx.stroke();
                                                ctx.restore();
                                            }
                                        },
                                    })
                                }
                                if (tech.isWormholeDamage || tech.isSpaghettification) {
                                    if (typeof destructibleTerrain !== "undefined") {
                                        const warpDmg = tech.isSpaghettification ? Math.max(2.4, (16 * Vector.magnitude(sub)) / 1000) : 2.2;
                                        destructibleTerrain.damageSegment(m.pos, simulation.mouseInGame, 42, warpDmg, { type: "explosion" });
                                    }
                                    const hits = Matter.Query.ray(mob, m.pos, simulation.mouseInGame, 100);
                                    // Cosmic string's 420 cycles produce 14 base radiation ticks.
                                    for (let i = 0; i < hits.length; i++) {
                                        const target = hits[i].body;
                                        if (target.alive) {
                                            if (tech.isSpaghettification) {
                                                if (!target.isInvulnerable) target.damage(16 * Vector.magnitude(sub) / 1000);
                                            } else {
                                                mobs.statusDoT(target, 1, 420);
                                                mobs.statusStun(target, 360);
                                            }
                                        }
                                    }
                                }

                            }
                        }
                    }
                    m.drawRegenEnergy()
                }
            },
        },
        {
            name: "grappling hook",
            onExit() {
                for (let i = bullet.length - 1; i >= 0; i--) {
                    const hook = bullet[i]
                    if (!hook.isGrapple) continue
                    hook.onClear()
                    Matter.Composite.remove(engine.world, hook)
                    bullet.splice(i, 1)
                }
            },
            descriptionFunction() {
                return `use <strong class='energy' data-help='energy'>energy</strong> to fire a hook that <strong>pulls</strong> you<br><strong>0.5x</strong> <strong class='color-defense' data-help='defense'>damage taken</strong><br><strong>9</strong> <strong class='energy' data-help='energy'>energy</strong> per second<em style ="float: right; font-family: monospace;font-size:1rem;color:#fff;">←↓→→↓←</em>`
            },
            keyLog: [null, null, null, null, null, null],
            effect: () => {
                //store event function so it can be found and removed in m.setField()
                m.fieldEvent = function (event) {
                    if (event.repeat) return //holding a key down doesn't count as pressing it again
                    m.fieldUpgrades[10].keyLog.shift() //remove first element
                    m.fieldUpgrades[10].keyLog.push(event.code) //add new key to end
                    const patternA = ["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowRight", "ArrowDown", "ArrowLeft"]
                    const patternB = [input.key.left, input.key.down, input.key.right, input.key.right, input.key.down, input.key.left]
                    const arraysEqual = (a, b) => a.length === b.length && a.every((val, i) => val === b[i]);
                    if (m.fieldCDcycle < m.cycle && m.energy > 0.02 && !m.isHolding && !simulation.paused && !bullet.some(who => who.isSlack) && (arraysEqual(m.fieldUpgrades[10].keyLog, patternA) || arraysEqual(m.fieldUpgrades[10].keyLog, patternB))) {
                        //←↓→→↓← fire a slack line that attaches without pulling until you press field
                        m.energy -= 0.02
                        const r = 40
                        b.grapple({ x: m.pos.x + r * Math.cos(m.angle), y: m.pos.y + r * Math.sin(m.angle) }, m.angle, true)
                        if (m.fieldCDcycle < m.cycle + 20) m.fieldCDcycle = m.cycle + 20
                    }
                }
                window.addEventListener("keydown", m.fieldEvent);

                m.fieldFire = true;
                m.fieldHarmReduction = 0.5;
                m.grabPowerUpRange2 = 300000 //default is 200000

                m.hold = function () {
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if (input.field) {
                        m.holdingTarget = null; //clears holding target (this is so you only pick up right after the field button is released and a hold target exists)
                        if (m.fieldCDcycle < m.cycle && !bullet.some(who => who.isSlack)) { //pressing field with a slack line out pulls you along it instead of firing a new hook
                            if (m.energy > 0.02) m.energy -= 0.02
                            const r = 40
                            b.grapple({ x: m.pos.x + r * Math.cos(m.angle), y: m.pos.y + r * Math.sin(m.angle) }, m.angle)
                            if (m.fieldCDcycle < m.cycle + 20) m.fieldCDcycle = m.cycle + 20
                        }
                        //cap velocity to prevent clipping, maybe...
                        if (player.speed > 100) Matter.Body.setVelocity(player, Vector.mult(Vector.normalise(player.velocity), 100));
                        m.grabPowerUp();
                        if (!simulation.isTimeSkipping) {
                            ctx.save();
                            ctx.translate(m.pos.x + 24 * Math.cos(m.angle), m.pos.y + 24 * Math.sin(m.angle));
                            ctx.rotate(m.angle);
                            ctx.beginPath(); ctx.arc(0, 0, 7, 0, 2 * Math.PI);
                            ctx.strokeStyle = "rgba(51,65,85,0.65)"; ctx.lineWidth = 2; ctx.stroke();
                            ctx.beginPath(); ctx.moveTo(4, -5); ctx.lineTo(10, 0); ctx.lineTo(4, 5);
                            ctx.stroke();
                            ctx.restore();
                        }
                    } else if (input.pickup && m.fieldCDcycle < m.cycle) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                    } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) {
                        m.pickUp();
                    } else {
                        m.holdingTarget = null; //clears holding target (this is so you only pick up right after the field button is released and a hold target exists)
                        if (tech.isHookDefense && m.energy > 0.15 && m.fieldCDcycle < m.cycle) {
                            const range = 300
                            for (let i = 0; i < mob.length; i++) {
                                if (!mob[i].isBadTarget &&
                                    !mob[i].isInvulnerable &&
                                    Vector.magnitude(Vector.sub(m.pos, mob[i].position)) < range &&
                                    !Matter.Query.rayAny(map, m.pos, mob[i].position)
                                ) {
                                    m.energy -= 0.1
                                    if (m.fieldCDcycle < m.cycle + 20) m.fieldCDcycle = m.cycle + 20
                                    const angle = Math.atan2(mob[i].position.y - player.position.y, mob[i].position.x - player.position.x);
                                    b.harpoon(m.pos, mob[i], angle, 0.75, true, 20, false) // harpoon(where, target, angle = m.angle, harpoonSize = 1, isReturn = false, totalCycles = 35, isReturnAmmo = true, thrust = 0.1) {
                                    bullet[bullet.length - 1].drain = 0
                                    const maxCount = 6
                                    for (let j = maxCount - 1; j > 0; j--) {
                                        b.harpoon(m.pos, mob[i], angle + j * 2 * Math.PI / maxCount, 0.75, true, 10, false)
                                        bullet[bullet.length - 1].drain = 0
                                    }
                                    break
                                }
                            }
                            ctx.beginPath();
                            ctx.arc(m.pos.x, m.pos.y, range, 0, 2 * Math.PI);
                            ctx.strokeStyle = "#000";
                            ctx.lineWidth = 0.25;
                            ctx.setLineDash([10, 30]);
                            ctx.stroke();
                            ctx.setLineDash([]);
                        }
                    }
                    m.drawRegenEnergy() //
                }
            }
        },
        {
            name: "portal",
            isLoreField: true, //only given on the final lore run, and in experiment mode after testing is unlocked
            portals: null, //the portal pair on this level, see level.surfacePortal()
            isFireHeld: false, //one cyan portal per press of the fire button
            isFieldHeld: false, //one orange portal per press of the field button
            pickUpQueue: [], //power ups that fell into a portal, { who, to } where to is the other portal, used in m.hold
            pressCycle: [null, null], //when fire and field were pressed, a portal is placed when they're let go
            holdCycles: 10, //holding a button this long looks for blocks to pick up instead of only placing a portal
            isPreview: false, //↑↓↑↓↑ turns the views through the portals on and off, see surfacePortal drawViews()
            keyLog: [null, null, null, null, null],
            energyCost() {
                return tech.isFreeWormHole ? 0.02 : 0.1
            },
            size() { //scales the portal width
                return tech.isLargePortal ? 1.5 : tech.isSmallPortal ? 0.8 : 1
            },
            text(isPlural = false) { //the cyan and orange keyword
                return `<strong class='color-portal' data-help='portal'><span>por</span><span>tal${isPlural ? "s" : ""}</span></strong>`
            },
            descriptionFunction() {
                return `use <strong>${(100 * this.energyCost()).toFixed(0)}</strong> <strong class='energy' data-help='energy'>energy</strong> to place ${this.text(true)}<br><strong>0.5x</strong> <strong class='color-defense' data-help='defense'>damage taken</strong>, but you can't use ${powerUps.orb.gun()}<br><strong>8</strong> <strong class='energy' data-help='energy'>energy</strong> per second<em style ="float: right; font-family: monospace;font-size:1rem;color:#fff;">↑↓↑↓↑</em>`
            },
            getPortals() { //level.start() clears the portals, so make a new pair when needed
                if (!this.portals || !level.surfacePortals.includes(this.portals)) {
                    this.portals = level.surfacePortal()
                    this.portals.isViewOn = this.isPreview
                    this.portals.onPlayerExit = () => this.playerExit()
                    this.portals.onPowerUpEnter = (who, to) => { if (!this.pickUpQueue.some(item => item.who === who)) this.pickUpQueue.push({ who, to }) }
                    this.pickUpQueue = []
                }
                return this.portals
            },
            cancelPresses() { //forget fire and field presses, so a click on a menu doesn't place a portal
                this.isFireHeld = true
                this.isFieldHeld = true
                this.pressCycle = [null, null]
            },
            clear() { //remove the portals, when switching to another field
                if (this.portals) {
                    const index = level.surfacePortals.indexOf(this.portals)
                    if (index > -1) level.surfacePortals.splice(index, 1)
                    this.portals = null
                }
            },
            fire(portals, index) { //index 0 is the cyan portal and 1 is the orange portal
                const cost = this.energyCost()
                const start = { x: m.pos.x, y: m.pos.y }
                const target = { x: simulation.mouseInGame.x, y: simulation.mouseInGame.y }
                const isPlaced = m.energy > cost && portals.placeAlongRay(index, start, target, this.size())
                const end = portals.ends[index]
                if (isPlaced) m.energy -= cost
                const color = end.color
                const stop = isPlaced ? { x: end.position.x, y: end.position.y } : Vector.add(start, Vector.mult(Vector.normalise(Vector.sub(target, start)), 150))
                simulation.ephemera.push({ //a quick beam to the new portal, or a short dashed beam if it didn't fit
                    count: 10,
                    do() {
                        this.count--
                        if (this.count < 0) simulation.removeEphemera(this)
                        ctx.beginPath()
                        ctx.moveTo(start.x, start.y)
                        ctx.lineTo(stop.x, stop.y)
                        ctx.strokeStyle = isPlaced ? color + `${0.05 * this.count})` : `rgba(0,0,0,${0.03 * this.count})`
                        ctx.lineWidth = isPlaced ? 4 : 2
                        if (!isPlaced) ctx.setLineDash([10, 15])
                        ctx.stroke()
                        ctx.setLineDash([])
                    },
                })
            },
            pickUp({ who, to }) { //use a power up that fell into a portal, like a wormhole does
                simulation.ephemera.push({
                    count: 5, //cycles before it self removes
                    PposX: who.position.x,
                    PposY: who.position.y,
                    size: who.size,
                    color: who.color,
                    do() {
                        this.count--
                        if (this.count < 0) simulation.removeEphemera(this)
                        ctx.beginPath();
                        ctx.arc(this.PposX, this.PposY, Math.max(1, this.size * (this.count + 1) / 7), 0, 2 * Math.PI);
                        ctx.fillStyle = this.color
                        ctx.fill();
                    },
                })
                powerUps.onPickUp(who);
                const canDuplicate = tech.isPortalDuplicate && !who.isPortalCopy && !who.isPortalProcessed
                if (canDuplicate) who.isPortalProcessed = true //a heal's unused health keeps this spent roll
                who.effect();
                Matter.Composite.remove(engine.world, who);
                const index = powerUp.indexOf(who)
                if (index > -1) powerUp.splice(index, 1);
                if (canDuplicate && Math.random() < 0.33) { //beam splitter, a copy comes out of the other portal
                    const where = Vector.add(to.position, Vector.mult(to.unit, who.size + 10))
                    powerUps.directSpawn(where.x, where.y, who.name, false, who.size, true)
                    const copy = powerUp[powerUp.length - 1]
                    if (copy && copy.name === who.name) {
                        copy.isPortalCopy = true //copies don't make more copies
                        Matter.Body.setVelocity(copy, Vector.add(Vector.mult(to.unit, 8), { x: 2 * (Math.random() - 0.5), y: 2 * (Math.random() - 0.5) }))
                    }
                }
            },
            playerExit() { //after the player comes out of a portal
                if (tech.isSmallPortal && m.immuneCycle < m.cycle + 240) m.immuneCycle = m.cycle + 240 //quantum foam, 4 seconds of invulnerability
                if (m.coupling > 0) { //coupling
                    m.energy += 0.01 * m.coupling * level.isReducedRegen //not m.addEnergy(), going through a portal makes you briefly immune, which blocks it
                    for (let i = 0, len = Math.min(15, m.coupling / 5); i < len; i++) simulation.energyGenGraphic()
                }
                if (tech.isCloakHealLastHit && m.lastHit > 0) { //patch
                    const heal = Math.min(0.75 * m.lastHit, m.energy)
                    m.addHealth(heal);
                    m.lastHit = 0
                    simulation.drawList.push({ x: player.position.x, y: player.position.y, radius: Math.sqrt(heal) * 200, color: "rgba(0,255,200,0.6)", time: 16 });
                }
                if (tech.isCloakStun) { //dazzler
                    const range = 500
                    for (let i = 0, len = mob.length; i < len; ++i) {
                        if (!mob[i].isBadTarget && Vector.magnitude(Vector.sub(mob[i].position, player.position)) < range && !Matter.Query.rayAny(map, mob[i].position, player.position)) {
                            mobs.statusStun(mob[i], 120)
                        }
                    }
                    simulation.drawList.push({ x: player.position.x, y: player.position.y, radius: range, color: "rgba(255,255,255,0.2)", time: 8 });
                }
            },
            effect: () => {
                m.fieldMeterColor = "#ff8800"
                m.fieldRange = 0
                m.fieldHarmReduction = 0.5
                m.fieldUpgrades[11].cancelPresses() //a click that picked this field doesn't also place a portal
                //store event function so it can be found and removed in m.setField()
                m.fieldEvent = function (event) {
                    m.fieldUpgrades[11].keyLog.shift() //remove first element
                    m.fieldUpgrades[11].keyLog.push(event.code) //add new key to end
                    const patternA = ["ArrowUp", "ArrowDown", "ArrowUp", "ArrowDown", "ArrowUp"]
                    const patternB = [input.key.up, input.key.down, input.key.up, input.key.down, input.key.up]
                    const arraysEqual = (a, b) => a.length === b.length && a.every((val, i) => val === b[i]);
                    if (arraysEqual(m.fieldUpgrades[11].keyLog, patternA) || arraysEqual(m.fieldUpgrades[11].keyLog, patternB)) {
                        //↑↓↑↓↑ see through the portals
                        const field = m.fieldUpgrades[11]
                        field.keyLog = [null, null, null, null, null] //so ↓↑ doesn't toggle it right back
                        field.isPreview = !field.isPreview
                        if (field.portals) field.portals.isViewOn = field.isPreview
                        simulation.inGameConsole(`portals<span class='color-symbol'>.</span>isViewOn <span class='color-symbol'>=</span> ${field.isPreview} &nbsp; &nbsp; <em style="float: right;font-family: monospace;font-size: 1rem;color: #fff;">↑↓↑↓↑</em>`);
                    }
                }
                window.addEventListener("keydown", m.fieldEvent);
                m.hold = function () {
                    const field = m.fieldUpgrades[11]
                    const portals = field.getPortals()
                    //fire places the cyan portal and field places the orange portal, guns are off, see b.setFireMethod()
                    //a tap places a portal when you let go, holding looks for blocks to pick up, and if there's no block the portal is placed when you let go
                    if (m.isHolding) { //either button charges and throws the block
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        const isField = input.field
                        input.field = input.fire || input.field || input.pickup //m.throwBlock() checks the field/pickup button
                        m.throwBlock();
                        input.field = isField
                        field.pressCycle = [null, null] //buttons used for throwing don't place portals
                    } else {
                        for (let index = 0; index < 2; index++) {
                            const isDown = index === 0 ? input.fire : input.field
                            const wasDown = index === 0 ? field.isFireHeld : field.isFieldHeld
                            if (isDown && !wasDown && m.fieldCDcycle < m.cycle) field.pressCycle[index] = m.cycle
                            if (field.pressCycle[index] === null) continue
                            if (isDown) {
                                if (tech.isWormHolePause) { //invariant, pause time and show where the portal is going
                                    ctx.beginPath()
                                    ctx.moveTo(m.pos.x, m.pos.y)
                                    ctx.lineTo(simulation.mouseInGame.x, simulation.mouseInGame.y)
                                    ctx.strokeStyle = portals.ends[index].color + "0.5)"
                                    ctx.lineWidth = 2
                                    ctx.setLineDash([10, 15])
                                    ctx.stroke()
                                    ctx.setLineDash([])
                                }
                            } else { //let go
                                const isHeld = m.cycle - field.pressCycle[index] >= field.holdCycles
                                field.pressCycle[index] = null
                                if (isHeld && m.holdingTarget) {
                                    m.pickUp()
                                    field.pressCycle = [null, null]
                                    break
                                }
                                field.fire(portals, index)
                            }
                        }
                        const pressed = field.pressCycle.filter(cycle => cycle !== null)
                        if (m.isHolding) {
                            //just picked up a block, keep m.holdingTarget
                        } else if (pressed.length && m.cycle - Math.min(...pressed) >= field.holdCycles) {
                            m.lookForBlock() //highlights the block you'd pick up
                        } else if (input.pickup && m.fieldCDcycle < m.cycle && !pressed.length) {
                            m.pickupPowerUp();
                            m.lookForBlock()
                        } else if (m.holdingTarget && m.fieldCDcycle < m.cycle && !pressed.length) {
                            m.pickUp()
                        } else {
                            m.holdingTarget = null
                        }
                    }
                    if (tech.isWormHolePause) {
                        if (!m.isHolding && field.pressCycle.some(cycle => cycle !== null)) { //freeze once even when both portals are being aimed
                            if (m.immuneCycle < m.cycle + 1) m.immuneCycle = m.cycle + 1;
                            m.freezeTime()
                            Matter.Body.setVelocity(player, { x: 0, y: -55 * player.mass * simulation.g }); //keep player frozen, undo gravity before it is added
                            player.force.x = 0
                            player.force.y = 0
                        } else if (m.isTimeDilated) m.wakeCheck();
                    }
                    field.isFireHeld = input.fire
                    field.isFieldHeld = input.field
                    if (input.fire || input.field) m.grabPowerUp(); //pull in power ups while either button is held, like the wormhole
                    //power ups that fell into a portal, one at a time so choices don't stack up
                    for (let i = field.pickUpQueue.length - 1; i > -1; i--) {
                        if (!powerUp.includes(field.pickUpQueue[i].who)) field.pickUpQueue.splice(i, 1)
                    }
                    if (field.pickUpQueue.length && !simulation.isChoosing && !simulation.paused) field.pickUp(field.pickUpQueue.shift())
                    portals.draw()
                    m.drawRegenEnergy("rgba(0, 166, 187, 0.3)")
                }
            }
        },
        {
            name: "tachyonic field", //12
            modId: "tachyon",
            isNativeModField: true,
            isEnabled() { return !window.ngonMods || window.ngonMods.isFieldEnabled("tachyon"); },
            fieldMeterColor: "#00afff",
            dashCycle: -99,
            ghosts: [],
            hitCd: null,
            descriptionFunction() {
                return `hold field to <strong>warp-dash</strong> toward your cursor<br>tachyonic wake <strong>shreds</strong> mobs, clears walls &amp; deflects bullets<br><strong>8.4</strong> <strong class='energy' data-help='energy'>energy</strong> per second`
            },
            onExit() {
                this.dashCycle = -99;
                this.ghosts = [];
                this.hitCd = null;
            },
            effect() {
                m.fieldMeterColor = "#00afff";
                m.fieldRange = 160 * (tech.fieldRange || 1);
                this.dashCycle = -99;
                this.ghosts = [];
                this.hitCd = new Map();
                const field = this;
                m.hold = () => {
                    const cfg = window.ngonMods ? window.ngonMods.getFieldCfg("tachyon") : {};
                    const power = Number(cfg.power) || 1;
                    const active = () => {
                        if (m.energy < 0.012) return;
                        const cost = 0.011 / Math.max(0.5, m.fieldRegen ? m.fieldRegen * 1200 : 1);
                        m.energy = Math.max(0, m.energy - Math.max(0.004, cost));
                        field.dashCycle = m.cycle;
                        const mi = simulation.mouseInGame || m.pos;
                        const dx = mi.x - m.pos.x, dy = mi.y - m.pos.y, d = Math.hypot(dx, dy) || 1;
                        const sp = (11 + 4 * power) * Math.min(1, d / 90 + 0.35);
                        Matter.Body.setVelocity(player, {
                            x: player.velocity.x * 0.7 + (dx / d) * sp * 0.45,
                            y: player.velocity.y * 0.7 + (dy / d) * sp * 0.45 - 0.15,
                        });
                        m.immuneCycle = Math.max(m.immuneCycle || 0, m.cycle + 4);
                        if (m.cycle % 2 === 0) field.ghosts.push({ x: m.pos.x, y: m.pos.y, a: Math.atan2(dy, dx), t: 18, maxT: 18 });
                        if (m.cycle % 4 === 0 && typeof destructibleTerrain !== "undefined") {
                            destructibleTerrain.breakWall({ x: m.pos.x + (dx / d) * 34, y: m.pos.y + (dy / d) * 34 }, 34, 1.35 * power, "melee");
                        }
                        if (typeof b !== "undefined" && b.deflectMobBullets) b.deflectMobBullets(m.pos.x, m.pos.y, 58, { reflect: true, color: "rgba(0,175,255,0.75)" });
                        for (let i = 0; i < mob.length; i++) {
                            const mb = mob[i];
                            if (!mb.alive || mb.isMobBullet || (field.hitCd.get(mb) || 0) > m.cycle) continue;
                            if (Math.hypot(mb.position.x - m.pos.x, mb.position.y - m.pos.y) < mb.radius + 54) {
                                field.hitCd.set(mb, m.cycle + 12);
                                const dmg = 1.35 * power;
                                if (typeof b !== "undefined" && b.hitMob) b.hitMob(mb, dmg, { x: (dx / d) * 6, y: (dy / d) * 6 }, { elemental: true, flashColor: "rgba(0,175,255,0.7)" });
                                else mb.damage(dmg, false, mb.position, true);
                            }
                        }
                    };
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if (input.field && m.fieldCDcycle < m.cycle) {
                        m.grabPowerUp();
                        m.lookForBlock();
                        active();
                    } else if (input.pickup && m.fieldCDcycle < m.cycle) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                    } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) {
                        m.pickUp();
                    } else {
                        m.holdingTarget = null;
                    }
                    for (let i = field.ghosts.length - 1; i >= 0; i--) {
                        const g = field.ghosts[i];
                        const a = g.t / g.maxT;
                        ctx.save();
                        ctx.translate(g.x, g.y);
                        ctx.rotate(g.a || m.angle);
                        ctx.beginPath();
                        ctx.moveTo(24 * a, 0);
                        ctx.lineTo(-18, -24 * (0.65 + 0.35 * a));
                        ctx.lineTo(-7, 0);
                        ctx.lineTo(-18, 24 * (0.65 + 0.35 * a));
                        ctx.closePath();
                        ctx.fillStyle = `rgba(0,175,255,${0.26 * a})`; ctx.fill();
                        ctx.strokeStyle = `rgba(125,249,255,${0.72 * a})`; ctx.lineWidth = 2; ctx.stroke();
                        ctx.restore();
                        if (--g.t <= 0) field.ghosts.splice(i, 1);
                    }
                    if (m.cycle - field.dashCycle <= 2) {
                        ctx.save();
                        ctx.translate(m.pos.x, m.pos.y);
                        ctx.rotate(m.angle);
                        for (let k = 0; k < 2; k++) {
                            const ox = 28 + k * 14;
                            ctx.beginPath();
                            ctx.moveTo(ox - 18, -28 + k * 5); ctx.lineTo(ox, 0); ctx.lineTo(ox - 18, 28 - k * 5);
                            ctx.strokeStyle = k === 0 ? "rgba(186,230,253,0.85)" : "rgba(0,185,255,0.55)";
                            ctx.lineWidth = 2.2; ctx.stroke();
                        }
                        ctx.restore();
                    }
                    m.drawRegenEnergy();
                };
            },
        },
        {
            name: "singularity field", //13
            modId: "singularity",
            isNativeModField: true,
            isEnabled() { return !window.ngonMods || window.ngonMods.isFieldEnabled("singularity"); },
            fieldMeterColor: "#7a2ee0",
            well: null,
            aimPos: null,
            charge: 0,
            wasPressed: false,
            bursts: [],
            descriptionFunction() {
                return `deploy a lingering <strong>gravity well</strong> at your cursor for <strong>4.5s</strong><br>clusters mobs, blocks &amp; eats bullets while you stay free to shoot<br><strong>7.2</strong> <strong class='energy' data-help='energy'>energy</strong> per second`
            },
            onExit() {
                this.well = null;
                this.aimPos = null;
                this.charge = 0;
                this.wasPressed = false;
                this.bursts = [];
            },
            effect() {
                m.fieldMeterColor = "#7a2ee0";
                m.fieldRange = 260 * (tech.fieldRange || 1);
                this.well = null;
                this.aimPos = null;
                this.charge = 0;
                this.wasPressed = false;
                this.bursts = [];
                const field = this;
                m.hold = () => {
                    const cfg = window.ngonMods ? window.ngonMods.getFieldCfg("singularity") : {};
                    const strength = Number(cfg.strength) || 1;
                    const pullR = 275 * (tech.fieldRange || 1);

                    const collapseWell = () => {
                        const W = field.well;
                        if (!W) return;
                        field.well = null;
                        const R = 185 + Math.min(90, (W.charge || 0) * 45 + (W.absorbed || 0) * 6);
                        const dmg = (2.1 + (W.charge || 0) * 1.6 + Math.min(2.4, (W.absorbed || 0) * 0.25)) * strength * (1 + 0.04 * m.coupling);
                        for (let i = 0; i < mob.length; i++) {
                            const mb = mob[i];
                            if (!mb.alive || mb.isMobBullet) continue;
                            const mx = mb.position.x - W.x, my = mb.position.y - W.y, md = Math.hypot(mx, my) || 1;
                            if (md < R + mb.radius) {
                                if (typeof b !== "undefined" && b.hitMob) b.hitMob(mb, dmg, { x: (mx / md) * 10, y: (my / md) * 10 - 3 }, { elemental: true, flashColor: "rgba(168,85,247,0.85)" });
                                else mb.damage(dmg, false, mb.position, true);
                            }
                        }
                        if (typeof destructibleTerrain !== "undefined") {
                            destructibleTerrain.breakWall({ x: W.x, y: W.y }, R * 0.52, Math.max(2.6, dmg * 1.15), "explosion");
                        }
                        field.bursts.push({ x: W.x, y: W.y, R, t: 14, maxT: 14 });
                        if (window.ngonMP && window.ngonMP.S && window.ngonMP.S.inGame && !window.ngonMP.S.solo && typeof window.ngonMP.emit === "function") {
                            window.ngonMP.emit("modmenu", "singBurst", { x: Math.round(W.x), y: Math.round(W.y), R: Math.round(R) });
                        }
                    };

                    const stepWell = (W) => {
                        if (!W) return;
                        for (let i = 0; i < mob.length; i++) {
                            const mb = mob[i];
                            if (!mb.alive) continue;
                            const mx = W.x - mb.position.x, my = W.y - mb.position.y, md = Math.hypot(mx, my) || 1;
                            if (md < pullR) {
                                if (mb.isMobBullet && md < 48) {
                                    mb.damage(Infinity, true);
                                    W.absorbed = (W.absorbed || 0) + 1;
                                    continue;
                                }
                                const f = (1 - md / pullR) * 1.25 * strength;
                                if (!mb.isStatic && mb.velocity) {
                                    Matter.Body.setVelocity(mb, {
                                        x: mb.velocity.x * 0.88 + (mx / md) * f * 2.4,
                                        y: mb.velocity.y * 0.88 + (my / md) * f * 2.4,
                                    });
                                }
                            }
                        }
                        if (typeof body !== "undefined") {
                            for (let i = 0; i < body.length; i++) {
                                const bd = body[i];
                                if (bd.isStatic || bd === m.holdingTarget) continue;
                                const bx = W.x - bd.position.x, by = W.y - bd.position.y, bdist = Math.hypot(bx, by) || 1;
                                if (bdist < pullR) {
                                    bd.force.x += (bx / bdist) * bd.mass * 0.0026 * strength;
                                    bd.force.y += (by / bdist) * bd.mass * 0.0026 * strength;
                                }
                            }
                        }
                        if (typeof powerUp !== "undefined") {
                            for (let i = 0; i < powerUp.length; i++) {
                                const pu = powerUp[i];
                                const px = W.x - pu.position.x, py = W.y - pu.position.y, pd = Math.hypot(px, py) || 1;
                                if (pd < pullR * 0.85 && pd > 16) {
                                    pu.force.x += (px / pd) * pu.mass * 0.0018;
                                    pu.force.y += (py / pd) * pu.mass * 0.0018;
                                }
                            }
                        }
                        if (--W.life <= 0) collapseWell();
                    };

                    const pressed = !!(input.field && m.fieldCDcycle < m.cycle);
                    const justPressed = pressed && !field.wasPressed;
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if (pressed) {
                        m.grabPowerUp();
                        m.lookForBlock();
                        if (justPressed && field.well && field.well.life < field.well.maxLife - 14) {
                            collapseWell();
                            m.fieldCDcycle = m.cycle + 14;
                        } else if (!field.well && m.energy >= 0.08) {
                            const mi = simulation.mouseInGame || m.pos;
                            const dx = mi.x - m.pos.x, dy = mi.y - m.pos.y, d = Math.hypot(dx, dy) || 1;
                            const dist = Math.min(380 * (tech.fieldRange || 1), d);
                            field.aimPos = { x: m.pos.x + (dx / d) * dist, y: m.pos.y + (dy / d) * dist };
                            field.charge = Math.min(1.5, (field.charge || 0) + 0.035);
                            m.energy = Math.max(0, m.energy - 0.003);
                        }
                    } else {
                        if (input.pickup && m.fieldCDcycle < m.cycle) {
                            m.pickupPowerUp();
                            m.lookForBlock();
                        } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) m.pickUp();
                        else m.holdingTarget = null;
                        if (field.aimPos) {
                            const spawnCost = Math.max(0.06, 0.16 - field.charge * 0.05);
                            if (m.energy >= spawnCost * 0.4) {
                                m.energy = Math.max(0, m.energy - spawnCost);
                                field.well = {
                                    x: field.aimPos.x,
                                    y: field.aimPos.y,
                                    life: 270,
                                    maxLife: 270,
                                    charge: Math.max(0.35, field.charge),
                                    absorbed: 0,
                                };
                            }
                            field.aimPos = null;
                            field.charge = 0;
                        }
                    }
                    field.wasPressed = pressed;

                    if (field.well) stepWell(field.well);

                    const drawOrb = field.well || field.aimPos;
                    if (drawOrb) {
                        const isAnchored = !!field.well;
                        const t = simulation.cycle * 0.085;
                        const ch = isAnchored ? Math.min(2, (field.well.charge || 0.5) + (field.well.absorbed || 0) * 0.08) : (field.charge || 0.3);
                        ctx.save(); ctx.translate(drawOrb.x, drawOrb.y);
                        if (!isAnchored) {
                            ctx.beginPath();
                            ctx.setLineDash([7, 7]);
                            ctx.arc(0, 0, pullR * 0.6, 0, 2 * Math.PI);
                            ctx.strokeStyle = "rgba(192,132,252,0.4)"; ctx.lineWidth = 1.6; ctx.stroke();
                            ctx.setLineDash([]);
                        } else {
                            const lifeFrac = field.well.life / field.well.maxLife;
                            ctx.beginPath();
                            ctx.arc(0, 0, pullR * 0.55, -Math.PI / 2, -Math.PI / 2 + lifeFrac * 2 * Math.PI);
                            ctx.strokeStyle = "rgba(192,132,252,0.34)"; ctx.lineWidth = 2; ctx.stroke();
                        }
                        for (let arm = 0; arm < 3; arm++) {
                            ctx.beginPath();
                            for (let k = 0; k <= 16; k++) {
                                const frac = k / 16;
                                const r = 16 + frac * 125;
                                const a = t + (arm * 2 * Math.PI) / 3 + frac * 2.3;
                                const px = Math.cos(a) * r, py = Math.sin(a) * r;
                                if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
                            }
                            ctx.strokeStyle = isAnchored ? "rgba(168,85,247,0.52)" : "rgba(168,85,247,0.28)"; ctx.lineWidth = 2; ctx.stroke();
                        }
                        ctx.save(); ctx.rotate(t * 0.4);
                        ctx.beginPath(); ctx.ellipse(0, 0, 42 + ch * 12, 14 + ch * 4, 0, 0, 2 * Math.PI);
                        ctx.strokeStyle = "rgba(216,180,254,0.65)"; ctx.lineWidth = 1.8; ctx.stroke();
                        ctx.restore();
                        ctx.beginPath(); ctx.arc(0, 0, 14 + ch * 5, 0, 2 * Math.PI);
                        ctx.fillStyle = "#090214"; ctx.fill();
                        ctx.strokeStyle = "#c084fc"; ctx.lineWidth = 2.4; ctx.stroke();
                        ctx.restore();
                    }
                    for (let i = field.bursts.length - 1; i >= 0; i--) {
                        const B = field.bursts[i];
                        const pr = B.t / B.maxT;
                        ctx.beginPath(); ctx.arc(B.x, B.y, B.R * (1 - 0.45 * pr), 0, 2 * Math.PI);
                        ctx.fillStyle = `rgba(140,0,255,${0.28 * pr})`; ctx.fill();
                        ctx.strokeStyle = `rgba(210,120,255,${0.85 * pr})`; ctx.lineWidth = 3; ctx.stroke();
                        if (--B.t <= 0) field.bursts.splice(i, 1);
                    }
                    m.drawRegenEnergy();
                };
            },
        },
        {
            name: "phase-shift field", //14
            modId: "phase_field",
            isNativeModField: true,
            isEnabled() { return !window.ngonMods || window.ngonMods.isFieldEnabled("phase_field"); },
            fieldMeterColor: "#38bdf8",
            phased: false,
            savedMask: null,
            safePos: null,
            phasedBullets: null,
            rings: [],
            descriptionFunction() {
                return `<strong>ghost-walk</strong> cleanly through walls, bullets &amp; enemies<br>phasing through foes applies a <strong>3x Phase Ambush</strong> mark &amp; reloads your gun<br><strong>7.2</strong> <strong class='energy' data-help='energy'>energy</strong> per second`
            },
            onExit() {
                if (this.savedMask != null) { player.collisionFilter.mask = this.savedMask; this.savedMask = null; }
                this.phased = false;
                this.phasedBullets = null;
                this.rings = [];
                m.phaseAmbushUntil = 0;
            },
            effect() {
                m.fieldMeterColor = "#38bdf8";
                m.fieldRange = 175 * (tech.fieldRange || 1);
                this.phased = false;
                this.savedMask = null;
                this.safePos = { x: player.position.x, y: player.position.y };
                this.phasedBullets = new WeakSet();
                this.rings = [];
                const field = this;
                const findClearExit = (px, py) => {
                    if (!Matter.Query.point(map, { x: px, y: py }).length) return { x: px, y: py };
                    const baseA = Number.isFinite(m.angle) ? m.angle : 0;
                    for (let r = 32; r <= 200; r += 28) {
                        for (let k = 0; k < 12; k++) {
                            const a = baseA + (k / 12) * Math.PI * 2;
                            const cand = { x: px + Math.cos(a) * r, y: py + Math.sin(a) * r };
                            if (!Matter.Query.point(map, cand).length) return cand;
                        }
                    }
                    return field.safePos || { x: px, y: py };
                };
                m.hold = () => {
                    const active = () => {
                        if (m.energy < 0.015) return;
                        m.energy = Math.max(0, m.energy - 0.0044);
                        if (!field.phased) {
                            field.phased = true;
                            field.savedMask = player.collisionFilter.mask;
                            player.collisionFilter.mask = cat.powerUp; // Intangible to walls, blocks, mobs & bullets
                        }
                        if (!Matter.Query.point(map, player.position).length) field.safePos = { x: player.position.x, y: player.position.y };
                        m.immuneCycle = Math.max(m.immuneCycle || 0, m.cycle + 4);
                        const dirX = (input.right ? 1 : 0) - (input.left ? 1 : 0);
                        const dirY = (input.down ? 1 : 0) - (input.up ? 1 : 0);
                        Matter.Body.setVelocity(player, {
                            x: player.velocity.x * 0.86 + dirX * 1.15,
                            y: input.up ? Math.max(-13, player.velocity.y * 0.82 - 1.25) : (input.down ? Math.min(13, player.velocity.y * 0.88 + 1.05) : player.velocity.y * 0.85),
                        });
                        player.force.y -= player.mass * (simulation.g || 0.0024); // Zero-G spectral glide inside walls
                        for (let i = 0; i < mob.length; i++) {
                            const mb = mob[i];
                            if (!mb.alive) continue;
                            const d = Math.hypot(mb.position.x - m.pos.x, mb.position.y - m.pos.y);
                            if (d < (mb.radius || 20) + 34) {
                                if (mb.isMobBullet) {
                                    if (!field.phasedBullets.has(mb)) {
                                        field.phasedBullets.add(mb);
                                        m.energy = Math.min(m.maxEnergy, m.energy + 0.075);
                                        field.rings.push({ x: mb.position.x, y: mb.position.y, R: 28, t: 9, maxT: 9 });
                                    }
                                } else {
                                    const prevMark = mb._phaseMarkUntil || 0;
                                    mb._phaseMarkUntil = simulation.cycle + 300;
                                    mb._phaseMarkStacks = Math.min(2, (prevMark > simulation.cycle ? (mb._phaseMarkStacks || 1) : 0) + 1);
                                    if (prevMark < simulation.cycle - 15) {
                                        field.rings.push({ x: mb.position.x, y: mb.position.y, R: (mb.radius || 22) + 22, t: 10, maxT: 10 });
                                    }
                                }
                            }
                        }
                    };
                    const onRelease = () => {
                        if (field.phased) {
                            field.phased = false;
                            if (field.savedMask != null) { player.collisionFilter.mask = field.savedMask; field.savedMask = null; }
                            if (Matter.Query.point(map, player.position).length) {
                                Matter.Body.setPosition(player, findClearExit(player.position.x, player.position.y));
                            }
                            m.fireCDcycle = m.cycle; // Instant shot ready on re-materialize
                            m.phaseAmbushUntil = simulation.cycle + 150;
                            field.rings.push({ x: m.pos.x, y: m.pos.y, R: 72, t: 12, maxT: 12 });
                        }
                    };
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if (input.field && m.fieldCDcycle < m.cycle && m.energy >= 0.015) {
                        m.grabPowerUp();
                        m.lookForBlock();
                        active();
                    } else if (input.pickup && m.fieldCDcycle < m.cycle) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                        onRelease();
                    } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) {
                        m.pickUp();
                    } else {
                        m.holdingTarget = null;
                        onRelease();
                    }
                    if (field.phased) {
                        const t = simulation.cycle * 0.1;
                        ctx.save(); ctx.translate(m.pos.x, m.pos.y);
                        ctx.beginPath(); ctx.arc(0, 0, 32, 0, 2 * Math.PI);
                        ctx.fillStyle = "rgba(56,189,248,0.16)"; ctx.fill();
                        ctx.strokeStyle = "rgba(125,211,252,0.8)"; ctx.lineWidth = 2; ctx.setLineDash([8, 6]); ctx.stroke();
                        ctx.setLineDash([]);
                        for (let yOff = -18; yOff <= 18; yOff += 9) {
                            const jx = Math.sin(t * 2.2 + yOff) * 6;
                            ctx.beginPath(); ctx.moveTo(-22 + jx, yOff); ctx.lineTo(22 + jx, yOff);
                            ctx.strokeStyle = "rgba(186,230,253,0.48)"; ctx.lineWidth = 1.3; ctx.stroke();
                        }
                        ctx.restore();
                    }
                    for (let i = 0; i < mob.length; i++) {
                        const mb = mob[i];
                        if (!mb.alive || !mb._phaseMarkUntil || simulation.cycle > mb._phaseMarkUntil) continue;
                        const rr = (mb.radius || 22) + 9;
                        ctx.save(); ctx.translate(mb.position.x, mb.position.y);
                        ctx.rotate(simulation.cycle * 0.06);
                        ctx.strokeStyle = "rgba(56,189,248,0.85)"; ctx.lineWidth = 2;
                        ctx.beginPath();
                        ctx.moveTo(-rr, -4); ctx.lineTo(-rr, -rr); ctx.lineTo(-4, -rr);
                        ctx.moveTo(rr, -4); ctx.lineTo(rr, -rr); ctx.lineTo(4, -rr);
                        ctx.moveTo(-rr, 4); ctx.lineTo(-rr, rr); ctx.lineTo(-4, rr);
                        ctx.moveTo(rr, 4); ctx.lineTo(rr, rr); ctx.lineTo(4, rr);
                        ctx.stroke();
                        ctx.restore();
                    }
                    for (let i = field.rings.length - 1; i >= 0; i--) {
                        const R = field.rings[i];
                        const pr = R.t / R.maxT;
                        ctx.beginPath(); ctx.arc(R.x, R.y, R.R * (1 - 0.35 * pr), 0, 2 * Math.PI);
                        ctx.strokeStyle = `rgba(56,189,248,${0.82 * pr})`; ctx.lineWidth = 2.6; ctx.stroke();
                        if (--R.t <= 0) field.rings.splice(i, 1);
                    }
                    m.drawRegenEnergy();
                };
            },
        },
        {
            name: "polarity field", //15
            modId: "polarity_field",
            isNativeModField: true,
            isEnabled() { return !window.ngonMods || window.ngonMods.isFieldEnabled("polarity_field"); },
            fieldMeterColor: "#f59e0b",
            isActive: false,
            orbitals: [],
            scrapBolts: 0,
            pulses: [],
            descriptionFunction() {
                return `magnetically orbit nearby <strong>blocks &amp; debris</strong> as a kinetic shield<br>release to fire all orbs in a <strong>railgun volley</strong> toward your cursor<br><strong>7.2</strong> <strong class='energy' data-help='energy'>energy</strong> per second`
            },
            onExit() {
                this.isActive = false;
                if (this.orbitals) {
                    for (const item of this.orbitals) {
                        if (item.body) {
                            if (item.savedMask != null) item.body.collisionFilter.mask = item.savedMask;
                            item.body._polarityCaptured = false;
                        }
                    }
                    this.orbitals.length = 0;
                }
                this.scrapBolts = 0;
                this.pulses = [];
            },
            effect() {
                m.fieldMeterColor = "#f59e0b";
                m.fieldRange = 250 * (tech.fieldRange || 1);
                this.isActive = false;
                this.orbitals = [];
                this.scrapBolts = 0;
                this.pulses = [];
                const field = this;
                const releaseMasks = () => {
                    for (const item of field.orbitals) {
                        if (item.body) {
                            if (item.savedMask != null) item.body.collisionFilter.mask = item.savedMask;
                            item.body._polarityCaptured = false;
                        }
                    }
                };
                m.hold = () => {
                    const pullR = 260 * (tech.fieldRange || 1);
                    const active = () => {
                        if (m.energy < 0.014) return;
                        m.energy = Math.max(0, m.energy - 0.003);
                        field.isActive = true;
                        if (typeof body !== "undefined") {
                            for (let i = 0; i < body.length && field.orbitals.length < 6; i++) {
                                const bd = body[i];
                                if (!bd || bd.isStatic || bd === m.holdingTarget || bd._polarityCaptured) continue;
                                if (Math.hypot(bd.position.x - m.pos.x, bd.position.y - m.pos.y) < pullR) {
                                    bd._polarityCaptured = true;
                                    const savedMask = bd.collisionFilter.mask;
                                    bd.collisionFilter.mask = cat.mob | cat.mobBullet | cat.map | cat.body;
                                    field.orbitals.push({ body: bd, savedMask, angleOff: (field.orbitals.length / 6) * Math.PI * 2 });
                                }
                            }
                        }
                        if (field.orbitals.length < 3 && m.cycle % 14 === 0 && field.scrapBolts < 3) {
                            field.scrapBolts++;
                        }
                        if (typeof powerUp !== "undefined") {
                            for (let i = 0; i < powerUp.length; i++) {
                                const pu = powerUp[i];
                                const dx = m.pos.x - pu.position.x, dy = m.pos.y - pu.position.y, d = Math.hypot(dx, dy) || 1;
                                if (d < pullR * 1.1 && d > 16) {
                                    pu.force.x += (dx / d) * pu.mass * 0.002;
                                    pu.force.y += (dy / d) * pu.mass * 0.002;
                                }
                            }
                        }
                        const spin = simulation.cycle * 0.11;
                        for (let i = field.orbitals.length - 1; i >= 0; i--) {
                            const item = field.orbitals[i];
                            const bd = item.body;
                            if (!bd || (typeof body !== "undefined" && !body.includes(bd))) {
                                field.orbitals.splice(i, 1);
                                continue;
                            }
                            const a = spin + (i / Math.max(1, field.orbitals.length)) * Math.PI * 2;
                            const tx = m.pos.x + Math.cos(a) * 66;
                            const ty = m.pos.y + Math.sin(a) * 66;
                            Matter.Body.setVelocity(bd, {
                                x: (tx - bd.position.x) * 0.42 + player.velocity.x * 0.4,
                                y: (ty - bd.position.y) * 0.42 + player.velocity.y * 0.4,
                            });
                            bd.force.y -= bd.mass * (simulation.g || 0.0024);
                        }
                        if (typeof b !== "undefined" && b.deflectMobBullets && (field.orbitals.length > 0 || field.scrapBolts > 0)) {
                            b.deflectMobBullets(m.pos.x, m.pos.y, 76, { color: "rgba(245,158,11,0.75)" });
                        }
                    };
                    const onRelease = () => {
                        if (!field.isActive) return;
                        field.isActive = false;
                        const mi = simulation.mouseInGame || { x: m.pos.x + Math.cos(m.angle) * 240, y: m.pos.y + Math.sin(m.angle) * 240 };
                        const aim = Math.atan2(mi.y - m.pos.y, mi.x - m.pos.x);
                        const dmgMult = 1 + 0.04 * m.coupling;
                        releaseMasks();
                        for (let i = 0; i < field.orbitals.length; i++) {
                            const bd = field.orbitals[i].body;
                            if (!bd) continue;
                            const spread = (i - (field.orbitals.length - 1) * 0.5) * 0.07;
                            const launchAng = aim + spread;
                            const spd = 29 * dmgMult;
                            bd.isPlayerThrow = true;
                            Matter.Body.setVelocity(bd, { x: Math.cos(launchAng) * spd, y: Math.sin(launchAng) * spd });
                            field.pulses.push({ x1: bd.position.x, y1: bd.position.y, x2: bd.position.x + Math.cos(launchAng) * 220, y2: bd.position.y + Math.sin(launchAng) * 220, t: 10, maxT: 10 });
                        }
                        field.orbitals.length = 0;
                        if (field.scrapBolts > 0 && typeof b !== "undefined" && b.spawnTracer) {
                            for (let k = 0; k < field.scrapBolts; k++) {
                                const ang = aim + (k - (field.scrapBolts - 1) * 0.5) * 0.09;
                                b.spawnTracer({
                                    x: m.pos.x + Math.cos(ang) * 26,
                                    y: m.pos.y + Math.sin(ang) * 26,
                                    vx: Math.cos(ang) * 34,
                                    vy: Math.sin(ang) * 34,
                                    r: 6,
                                    dmg: 2.2 * dmgMult,
                                    pierce: 2,
                                    knock: 0.35,
                                    color: "#f59e0b",
                                    life: 45,
                                    len: 1.0,
                                });
                            }
                        }
                        field.scrapBolts = 0;
                    };
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if (input.field && m.fieldCDcycle < m.cycle) {
                        m.grabPowerUp();
                        m.lookForBlock();
                        active();
                    } else if (input.pickup && m.fieldCDcycle < m.cycle) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                        onRelease();
                    } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) {
                        m.pickUp();
                    } else {
                        m.holdingTarget = null;
                        onRelease();
                    }
                    if (field.isActive) {
                        const spin = simulation.cycle * 0.11;
                        ctx.save(); ctx.translate(m.pos.x, m.pos.y);
                        ctx.beginPath(); ctx.arc(0, 0, 68, spin, spin + Math.PI * 0.8);
                        ctx.strokeStyle = "rgba(245,158,11,0.75)"; ctx.lineWidth = 2.6; ctx.stroke();
                        ctx.beginPath(); ctx.arc(0, 0, 68, spin + Math.PI, spin + Math.PI * 1.8);
                        ctx.strokeStyle = "rgba(56,189,248,0.75)"; ctx.lineWidth = 2.6; ctx.stroke();
                        for (let k = 0; k < field.scrapBolts; k++) {
                            const a = -spin + (k / Math.max(1, field.scrapBolts)) * Math.PI * 2;
                            ctx.beginPath(); ctx.arc(Math.cos(a) * 52, Math.sin(a) * 52, 6, 0, 2 * Math.PI);
                            ctx.fillStyle = "#fbbf24"; ctx.fill();
                            ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 1.6; ctx.stroke();
                        }
                        ctx.restore();
                    }
                    for (let i = field.pulses.length - 1; i >= 0; i--) {
                        const P = field.pulses[i];
                        const pr = P.t / P.maxT;
                        ctx.beginPath(); ctx.moveTo(P.x1, P.y1); ctx.lineTo(P.x2, P.y2);
                        ctx.strokeStyle = `rgba(245,158,11,${0.85 * pr})`; ctx.lineWidth = 4 * pr; ctx.stroke();
                        if (--P.t <= 0) field.pulses.splice(i, 1);
                    }
                    m.drawRegenEnergy();
                };
            },
        },
        {
            name: "entropy field", //16
            modId: "entropy_field",
            isNativeModField: true,
            isEnabled() { return !window.ngonMods || window.ngonMods.isFieldEnabled("entropy_field"); },
            fieldMeterColor: "#ef4444",
            isActive: false,
            hitCd: null,
            bursts: [],
            descriptionFunction() {
                return `project a 360px <strong>corrosive decay beam</strong> toward your cursor<br>strips shields, melts armor (<strong>+35% damage taken</strong>) &amp; triggers explosive plague deaths<br><strong>8.4</strong> <strong class='energy' data-help='energy'>energy</strong> per second`
            },
            onExit() {
                this.isActive = false;
                this.hitCd = null;
                this.bursts = [];
            },
            onMobDeath(dead) {
                if (!dead || !dead.position) return;
                const R = 170 * (tech.fieldRange || 1);
                const dmg = 2.4 * (1 + 0.04 * m.coupling);
                if (typeof destructibleTerrain !== "undefined") {
                    destructibleTerrain.breakWall(dead.position, R * 0.65, Math.max(2.4, dmg), "explosion");
                }
                this.bursts.push({ x: dead.position.x, y: dead.position.y, R, t: 14, maxT: 14 });
                m.energy = Math.min(m.maxEnergy, m.energy + 0.18);
                if (!tech.isEnergyHealth) {
                    if (typeof m.addHealth === "function") m.addHealth(0.025);
                    else { m.health = Math.min(m.maxHealth, m.health + 0.025); m.displayHealth?.(); }
                }
                for (let i = 0; i < mob.length; i++) {
                    const mb = mob[i];
                    if (!mb || !mb.alive || mb === dead || mb.isMobBullet) continue;
                    const dx = mb.position.x - dead.position.x, dy = mb.position.y - dead.position.y;
                    if (Math.hypot(dx, dy) < R + (mb.radius || 20)) {
                        mb._entropyVulnUntil = simulation.cycle + 300;
                        if (typeof b !== "undefined" && b.hitMob) b.hitMob(mb, dmg, null, { elemental: true, flashColor: "rgba(239,68,68,0.85)" });
                        else mb.damage(dmg, false, mb.position, true);
                        if (typeof mobs !== "undefined" && mobs.statusDoT) mobs.statusDoT(mb, 0.75, 180);
                    }
                }
            },
            effect() {
                m.fieldMeterColor = "#ef4444";
                m.fieldRange = 360 * (tech.fieldRange || 1);
                this.isActive = false;
                this.hitCd = new Map();
                this.bursts = [];
                const field = this;
                m.hold = () => {
                    const reach = 360 * (tech.fieldRange || 1);
                    const halfCone = 0.52;
                    const active = () => {
                        if (m.energy < 0.015) return;
                        m.energy = Math.max(0, m.energy - 0.0028);
                        field.isActive = true;
                        const aim = Number.isFinite(m.angle) ? m.angle : 0;
                        const dmg = 1.15 * (1 + 0.04 * m.coupling);
                        if (m.cycle % 10 === 0 && typeof destructibleTerrain !== "undefined") {
                            destructibleTerrain.damageSegment(m.pos, { x: m.pos.x + Math.cos(aim) * reach, y: m.pos.y + Math.sin(aim) * reach }, 48, Math.max(1.2, dmg * 1.1), { type: "laser" });
                        }
                        for (let i = 0; i < mob.length; i++) {
                            const mb = mob[i];
                            if (!mb.alive || mb.isMobBullet) continue;
                            const dx = mb.position.x - m.pos.x, dy = mb.position.y - m.pos.y, d = Math.hypot(dx, dy) || 1;
                            if (d > reach + (mb.radius || 20)) continue;
                            const angDiff = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - aim), Math.cos(Math.atan2(dy, dx) - aim)));
                            if (angDiff > halfCone && d > 95) continue;
                            mb._entropyVulnUntil = simulation.cycle + 300;
                            if (mb.isShielded) {
                                mb.isShielded = false;
                                if (mb.shield) mb.shield = false;
                            }
                            if ((field.hitCd.get(mb) || 0) <= m.cycle) {
                                field.hitCd.set(mb, m.cycle + 14);
                                if (typeof b !== "undefined" && b.hitMob) b.hitMob(mb, dmg, null, { elemental: true, bypassShield: true, flashColor: "rgba(239,68,68,0.72)" });
                                else mb.damage(dmg, true, mb.position, true);
                                if (typeof mobs !== "undefined" && mobs.statusDoT) mobs.statusDoT(mb, 0.7, 180);
                            }
                        }
                    };
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if (input.field && m.fieldCDcycle < m.cycle) {
                        m.grabPowerUp();
                        m.lookForBlock();
                        active();
                    } else if (input.pickup && m.fieldCDcycle < m.cycle) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                        field.isActive = false;
                    } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) {
                        m.pickUp();
                    } else {
                        m.holdingTarget = null;
                        field.isActive = false;
                    }
                    if (field.isActive) {
                        const aim = Number.isFinite(m.angle) ? m.angle : 0;
                        ctx.save(); ctx.translate(m.pos.x, m.pos.y); ctx.rotate(aim);
                        ctx.beginPath();
                        ctx.moveTo(16, 0);
                        ctx.arc(0, 0, reach, -halfCone, halfCone);
                        ctx.closePath();
                        ctx.fillStyle = "rgba(239,68,68,0.1)"; ctx.fill();
                        ctx.strokeStyle = "rgba(239,68,68,0.68)"; ctx.lineWidth = 2.2; ctx.stroke();
                        const pulseR = 32 + ((simulation.cycle * 14) % reach);
                        ctx.beginPath(); ctx.arc(0, 0, pulseR, -halfCone * 0.85, halfCone * 0.85);
                        ctx.strokeStyle = "rgba(249,115,22,0.55)"; ctx.lineWidth = 2; ctx.stroke();
                        ctx.restore();
                    }
                    for (let i = 0; i < mob.length; i++) {
                        const mb = mob[i];
                        if (!mb.alive || !mb._entropyVulnUntil || simulation.cycle > mb._entropyVulnUntil) continue;
                        ctx.beginPath(); ctx.arc(mb.position.x, mb.position.y, (mb.radius || 20) + 6, 0, 2 * Math.PI);
                        ctx.strokeStyle = "rgba(239,68,68,0.62)"; ctx.lineWidth = 2; ctx.setLineDash([5, 5]); ctx.stroke();
                        ctx.setLineDash([]);
                    }
                    for (let i = field.bursts.length - 1; i >= 0; i--) {
                        const B = field.bursts[i];
                        const pr = B.t / B.maxT;
                        ctx.beginPath(); ctx.arc(B.x, B.y, B.R * (1 - 0.4 * pr), 0, 2 * Math.PI);
                        ctx.fillStyle = `rgba(239,68,68,${0.24 * pr})`; ctx.fill();
                        ctx.strokeStyle = `rgba(251,146,60,${0.88 * pr})`; ctx.lineWidth = 3; ctx.stroke();
                        if (--B.t <= 0) field.bursts.splice(i, 1);
                    }
                    m.drawRegenEnergy();
                };
            },
        },
        {
            name: "resonance field", //17
            modId: "resonance_field",
            isNativeModField: true,
            isEnabled() { return !window.ngonMods || window.ngonMods.isFieldEnabled("resonance_field"); },
            fieldMeterColor: "#eab308",
            isActive: false,
            lastFireCD: 0,
            waves: [],
            descriptionFunction() {
                return `project an aimed <strong>harmonic shield</strong> that reflects bullets along your aim<br><strong>shoot through the barrier</strong> for <strong>+35% fire rate</strong> &amp; bonus <strong>sonic echoes</strong><br><strong>8.4</strong> <strong class='energy' data-help='energy'>energy</strong> per second`
            },
            onExit() {
                this.isActive = false;
                this.waves = [];
                m.fieldFire = false;
            },
            effect() {
                m.fieldMeterColor = "#eab308";
                m.fieldRange = 140 * (tech.fieldRange || 1);
                m.fieldFire = true; // Allow firing weapons through the harmonic barrier
                this.isActive = false;
                this.lastFireCD = m.fireCDcycle || 0;
                this.waves = [];
                const field = this;
                m.hold = () => {
                    const barrierDist = 92;
                    const halfSpan = 1.0;
                    const active = () => {
                        if (m.energy < 0.014) { field.isActive = false; return; }
                        m.energy = Math.max(0, m.energy - 0.0024);
                        field.isActive = true;
                        const aim = Number.isFinite(m.angle) ? m.angle : 0;
                        const bx = m.pos.x + Math.cos(aim) * barrierDist;
                        const by = m.pos.y + Math.sin(aim) * barrierDist;

                        // Reflect enemy projectiles hitting the directional front barrier
                        if (typeof b !== "undefined" && b.deflectMobBullets) {
                            b.deflectMobBullets(bx, by, 78, { reflect: true, color: "rgba(250,204,21,0.9)" });
                        }
                        // Speed up weapon cooldown recovery while Resonance Barrier is active
                        if (m.fireCDcycle > m.cycle && m.cycle % 2 === 0) {
                            m.fireCDcycle = Math.max(m.cycle, m.fireCDcycle - 1);
                        }
                        // Detect a fresh shot fired and amplify it with a sonic echo wave
                        if (m.fireCDcycle > field.lastFireCD + 1 || (input.fire && m.cycle % 16 === 0 && m.fireCDcycle <= m.cycle + 2)) {
                            const echoDmg = 1.65 * (1 + 0.04 * m.coupling);
                            field.waves.push({ x: bx, y: by, aim, r: 22, maxR: 170, t: 11, maxT: 11 });
                            if (typeof b !== "undefined" && b.spawnTracer) {
                                b.spawnTracer({
                                    x: bx,
                                    y: by,
                                    vx: Math.cos(aim) * 32,
                                    vy: Math.sin(aim) * 32,
                                    r: 7,
                                    dmg: echoDmg,
                                    pierce: 2,
                                    knock: 0.25,
                                    color: "#eab308",
                                    life: 32,
                                    len: 0.9,
                                });
                            }
                        }
                        field.lastFireCD = m.fireCDcycle;
                    };
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if (input.field && m.fieldCDcycle < m.cycle) {
                        m.grabPowerUp();
                        m.lookForBlock();
                        active();
                    } else if (input.pickup && m.fieldCDcycle < m.cycle) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                        field.isActive = false;
                        field.lastFireCD = m.fireCDcycle;
                    } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) {
                        m.pickUp();
                    } else {
                        m.holdingTarget = null;
                        field.isActive = false;
                        field.lastFireCD = m.fireCDcycle;
                    }
                    if (field.isActive) {
                        const aim = Number.isFinite(m.angle) ? m.angle : 0;
                        ctx.save(); ctx.translate(m.pos.x, m.pos.y);
                        ctx.beginPath();
                        ctx.arc(0, 0, barrierDist, aim - halfSpan, aim + halfSpan);
                        ctx.strokeStyle = "#eab308"; ctx.lineWidth = 4.5; ctx.stroke();
                        ctx.beginPath();
                        ctx.arc(0, 0, barrierDist + 8, aim - halfSpan * 0.85, aim + halfSpan * 0.85);
                        ctx.strokeStyle = "rgba(253,224,71,0.65)"; ctx.lineWidth = 2; ctx.stroke();
                        ctx.restore();
                    }
                    for (let i = field.waves.length - 1; i >= 0; i--) {
                        const W = field.waves[i];
                        const pr = W.t / W.maxT;
                        const rr = W.r + (W.maxR - W.r) * (1 - pr);
                        ctx.beginPath();
                        ctx.arc(W.x, W.y, rr, W.aim - 0.65, W.aim + 0.65);
                        ctx.strokeStyle = `rgba(250,204,21,${0.88 * pr})`; ctx.lineWidth = 3.5 * pr + 1; ctx.stroke();
                        if (--W.t <= 0) field.waves.splice(i, 1);
                    }
                    m.drawRegenEnergy();
                };
            },
        },
        {
            name: "stasis field", //18
            modId: "stasis_field",
            isNativeModField: true,
            isEnabled() { return !window.ngonMods || window.ngonMods.isFieldEnabled("stasis_field"); },
            fieldMeterColor: "#14b8a6",
            dome: null,
            wasPressed: false,
            _isDetonating: false,
            bursts: [],
            descriptionFunction() {
                return `deploy a <strong>5s Chrono-Dome</strong> that freezes enemies &amp; bullets in time<br><strong>stores all damage</strong> dealt inside, detonating it together on shatter<br><strong>7.8</strong> <strong class='energy' data-help='energy'>energy</strong> per second`
            },
            onExit() {
                this.dome = null;
                this.wasPressed = false;
                this._isDetonating = false;
                this.bursts = [];
            },
            onMobDamaged(mb, rawDmg) {
                if (!this.dome || !mb || mb.isMobBullet || this._isDetonating || rawDmg <= 0) return;
                const d = Math.hypot(mb.position.x - this.dome.x, mb.position.y - this.dome.y);
                if (d <= this.dome.r + (mb.radius || 20) + 24) {
                    const prev = this.dome.victims.get(mb) || 0;
                    this.dome.victims.set(mb, prev + rawDmg);
                    this.dome.storedTotal += rawDmg;
                }
            },
            effect() {
                m.fieldMeterColor = "#14b8a6";
                m.fieldRange = 205 * (tech.fieldRange || 1);
                this.dome = null;
                this.wasPressed = false;
                this._isDetonating = false;
                this.bursts = [];
                const field = this;

                const shatterDome = () => {
                    const D = field.dome;
                    if (!D) return;
                    field.dome = null;
                    field._isDetonating = true;
                    field.bursts.push({ x: D.x, y: D.y, r: D.r, t: 14, maxT: 14 });
                    const mult = 0.85 + 0.04 * m.coupling;
                    if (typeof destructibleTerrain !== "undefined") {
                        const wallDmg = Math.max(2.6, (2.0 + (D.storedTotal || 0) * 0.35) * (1 + 0.04 * m.coupling));
                        destructibleTerrain.breakWall({ x: D.x, y: D.y }, D.r * 0.72, wallDmg, "explosion");
                    }
                    try {
                        for (let i = 0; i < mob.length; i++) {
                            const mb = mob[i];
                            if (!mb.alive) continue;
                            const inside = Math.hypot(mb.position.x - D.x, mb.position.y - D.y) < D.r + (mb.radius || 18);
                            if (mb.isMobBullet) {
                                if (inside || D.frozenBullets.has(mb)) mb.damage(Infinity, true);
                                continue;
                            }
                            const stored = D.victims.get(mb) || 0;
                            if (inside || stored > 0) {
                                const shatterDmg = 2.0 * (1 + 0.04 * m.coupling) + stored * mult;
                                if (typeof b !== "undefined" && b.hitMob) b.hitMob(mb, shatterDmg, null, { elemental: true, flashColor: "rgba(20,184,166,0.9)" });
                                else mb.damage(shatterDmg, false, mb.position, true);
                            }
                        }
                    } finally {
                        field._isDetonating = false;
                    }
                };

                m.hold = () => {
                    const pressed = !!(input.field && m.fieldCDcycle < m.cycle);
                    const justPressed = pressed && !field.wasPressed;
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if (pressed) {
                        m.grabPowerUp();
                        m.lookForBlock();
                        if (justPressed) {
                            if (field.dome && field.dome.life < field.dome.maxLife - 15) {
                                shatterDome();
                                m.fieldCDcycle = m.cycle + 16;
                            } else if (!field.dome && m.energy >= 0.12) {
                                m.energy = Math.max(0, m.energy - 0.15);
                                const mi = simulation.mouseInGame || m.pos;
                                const dx = mi.x - m.pos.x, dy = mi.y - m.pos.y, d = Math.hypot(dx, dy) || 1;
                                const dist = Math.min(340 * (tech.fieldRange || 1), d);
                                const r = 205 * (tech.fieldRange || 1);
                                field.dome = {
                                    x: m.pos.x + (dx / d) * dist,
                                    y: m.pos.y + (dy / d) * dist,
                                    r,
                                    life: 300,
                                    maxLife: 300,
                                    storedTotal: 0,
                                    victims: new Map(),
                                    frozenBullets: new Set(),
                                };
                            }
                        }
                    } else if (input.pickup && m.fieldCDcycle < m.cycle) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                    } else if (m.holdingTarget && m.fieldCDcycle < m.cycle) {
                        m.pickUp();
                    } else {
                        m.holdingTarget = null;
                    }
                    field.wasPressed = pressed;

                    if (field.dome) {
                        const D = field.dome;
                        for (let i = 0; i < mob.length; i++) {
                            const mb = mob[i];
                            if (!mb.alive) continue;
                            if (Math.hypot(mb.position.x - D.x, mb.position.y - D.y) < D.r + (mb.radius || 18)) {
                                if (mb.isMobBullet) {
                                    D.frozenBullets.add(mb);
                                    if (mb.velocity) Matter.Body.setVelocity(mb, { x: 0, y: 0 });
                                    mb.force.y -= (mb.mass || 1) * (simulation.g || 0.0024);
                                } else {
                                    if (mb.velocity) Matter.Body.setVelocity(mb, { x: mb.velocity.x * 0.04, y: mb.velocity.y * 0.04 });
                                    if (typeof mobs !== "undefined" && mobs.statusSlow) mobs.statusSlow(mb, 20);
                                }
                            }
                        }
                        const t = simulation.cycle * 0.025;
                        const lifeFrac = D.life / D.maxLife;
                        ctx.save(); ctx.translate(D.x, D.y);
                        ctx.beginPath(); ctx.arc(0, 0, D.r, 0, 2 * Math.PI);
                        ctx.fillStyle = "rgba(20,184,166,0.1)"; ctx.fill();
                        ctx.strokeStyle = "rgba(20,184,166,0.55)"; ctx.lineWidth = 2; ctx.stroke();
                        ctx.beginPath(); ctx.arc(0, 0, D.r, -Math.PI / 2, -Math.PI / 2 + lifeFrac * 2 * Math.PI);
                        ctx.strokeStyle = "#5eead4"; ctx.lineWidth = 3.2; ctx.stroke();
                        for (let f = 0; f < 2; f++) {
                            ctx.save(); ctx.rotate(f === 0 ? t : -t + Math.PI / 4);
                            ctx.beginPath();
                            for (let k = 0; k < 4; k++) {
                                const a = (k / 4) * 2 * Math.PI;
                                const px = Math.cos(a) * D.r * 0.92, py = Math.sin(a) * D.r * 0.92;
                                if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
                            }
                            ctx.closePath();
                            ctx.strokeStyle = f === 0 ? "rgba(94,234,212,0.55)" : "rgba(45,212,191,0.32)";
                            ctx.lineWidth = 1.6; ctx.stroke();
                            ctx.restore();
                        }
                        if (D.storedTotal > 0.2) {
                            ctx.font = "700 13px monospace";
                            ctx.textAlign = "center";
                            ctx.fillStyle = "rgba(153,246,228,0.92)";
                            ctx.fillText(`+${Math.round(D.storedTotal * (0.85 + 0.04 * m.coupling) * 100)}`, 0, -D.r - 10);
                        }
                        ctx.restore();
                        if (--D.life <= 0) shatterDome();
                    }
                    for (let i = field.bursts.length - 1; i >= 0; i--) {
                        const B = field.bursts[i];
                        const pr = B.t / B.maxT;
                        const rr = B.r * (1.2 - 0.3 * pr);
                        ctx.save(); ctx.translate(B.x, B.y);
                        ctx.beginPath(); ctx.arc(0, 0, rr, 0, 2 * Math.PI);
                        ctx.strokeStyle = `rgba(20,184,166,${0.82 * pr})`; ctx.lineWidth = 3.5; ctx.stroke();
                        ctx.strokeStyle = `rgba(153,246,228,${0.88 * pr})`; ctx.lineWidth = 2;
                        for (let k = 0; k < 8; k++) {
                            const a = (k / 8) * 2 * Math.PI;
                            ctx.beginPath();
                            ctx.moveTo(Math.cos(a) * rr * 0.65, Math.sin(a) * rr * 0.65);
                            ctx.lineTo(Math.cos(a) * rr * 1.12, Math.sin(a) * rr * 1.12);
                            ctx.stroke();
                        }
                        ctx.restore();
                        if (--B.t <= 0) field.bursts.splice(i, 1);
                    }
                    m.drawRegenEnergy();
                };
            },
        },
        {
            name: "infinity", //19
            isNativeModField: true,
            isEnabled() {
                if (!m.classSystem || (m.classSystem.isClassModEnabled && !m.classSystem.isClassModEnabled("gojo"))) return false;
                const exp = !!(typeof build !== "undefined" && (build.isExperimentSelection || build.isExperimentRun));
                return exp || !!(m.classSystem.isGojoActive && m.classSystem.isGojoActive());
            },
            fieldMeterColor: "#7dd3fc",
            isActive: false,
            descriptionFunction() {
                const maxH = GOJO_CONFIG.infinity.maxHits;
                const cdS = Math.round(GOJO_CONFIG.infinity.cooldownFrames / 60);
                return `click <strong>space</strong> to toggle the contoured <strong>limitless barrier</strong> that stalls incoming threats<br>blocks up to <strong>${maxH}</strong> hits before entering a <strong>${cdS}s</strong> cooldown`
            },
            onExit() {
                this.isActive = false;
                if (m.classSystem && typeof m.classSystem.setInfinityHeld === "function") {
                    m.classSystem.setInfinityHeld(false);
                }
            },
            effect() {
                m.fieldMeterColor = "#7dd3fc";
                m.fieldRange = GOJO_CONFIG.infinity.radius * (tech.fieldRange || 1);
                this.isActive = false;
                const field = this;
                m.hold = () => {
                    const cs = m.classSystem;
                    const g = cs && typeof cs.getGojoState === "function" ? cs.getGojoState() : null;
                    const fieldDown = !!input.field;
                    const canField = m.fieldCDcycle < m.cycle;
                    const prevDown = g ? !!g.infinityPrevFieldInput : false;
                    const justPressedField = !!(fieldDown && !prevDown && canField);
                    if (g) g.infinityPrevFieldInput = fieldDown;
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if (fieldDown && canField) {
                        m.grabPowerUp();
                        m.lookForBlock();
                    } else if (input.pickup && canField) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                    } else if (m.holdingTarget && canField) {
                        m.pickUp();
                    } else {
                        m.holdingTarget = null;
                    }
                    if (cs && typeof cs.stepInfinityField === "function" && g) {
                        let nextToggle = !!g.infinityHeld;
                        if (m.isHolding || !canField) {
                            nextToggle = false;
                        } else if (justPressedField) {
                            nextToggle = !nextToggle;
                        }
                        field.isActive = cs.stepInfinityField(nextToggle);
                    } else {
                        field.isActive = false;
                    }
                    m.drawRegenEnergy();
                };
            },
        },
        {
            name: "casual dodge", //20
            isNativeModField: true,
            isEnabled() {
                if (!m.classSystem || (m.classSystem.isClassModEnabled && !m.classSystem.isClassModEnabled("saitama"))) return false;
                const exp = !!(typeof build !== "undefined" && (build.isExperimentSelection || build.isExperimentRun));
                return exp || !!(m.classSystem.getActiveClassId && m.classSystem.getActiveClassId() === "saitama");
            },
            fieldMeterColor: "#facc15",
            isActive: false,
            descriptionFunction() {
                const hits = SAITAMA_CONFIG.casualDodge.maxHits;
                const cdS = Math.round(SAITAMA_CONFIG.casualDodge.cooldownFrames / 60);
                return `automatically sidesteps the first <strong>${hits}</strong> incoming hits with motion afterimages before a <strong>${cdS}s</strong> cooldown<br>tap <strong>space</strong> for a casual sidestep hop`
            },
            onExit() {
                this.isActive = false;
                if (m.classSystem && typeof m.classSystem.onFieldExit === "function") m.classSystem.onFieldExit(20);
            },
            effect() {
                m.fieldMeterColor = "#facc15";
                m.fieldRange = 130 * (tech.fieldRange || 1);
                this.isActive = false;
                const field = this;
                m.hold = () => {
                    const cs = m.classSystem;
                    const fieldDown = !!input.field;
                    const canField = m.fieldCDcycle < m.cycle;
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if (fieldDown && canField) {
                        m.grabPowerUp();
                        m.lookForBlock();
                    } else if (input.pickup && canField) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                    } else if (m.holdingTarget && canField) {
                        m.pickUp();
                    } else {
                        m.holdingTarget = null;
                    }
                    field.isActive = !!(cs && typeof cs.stepCasualDodgeField === "function" && cs.stepCasualDodgeField(fieldDown && canField && !m.isHolding));
                    m.drawRegenEnergy();
                };
            },
        },
        {
            name: "shutter gate", //21
            isNativeModField: true,
            isEnabled() {
                if (!m.classSystem || (m.classSystem.isClassModEnabled && !m.classSystem.isClassModEnabled("hakari"))) return false;
                const exp = !!(typeof build !== "undefined" && (build.isExperimentSelection || build.isExperimentRun));
                return exp || !!(m.classSystem.getActiveClassId && m.classSystem.getActiveClassId() === "hakari");
            },
            fieldMeterColor: "#10b981",
            isActive: false,
            descriptionFunction() {
                const hits = HAKARI_CONFIG.shutterGate.maxHits;
                const cdS = Math.round(HAKARI_CONFIG.shutterGate.cooldownFrames / 60);
                return `click <strong>space</strong> to toggle twin pachinko <strong>shutter gates</strong> that block bullets and bounce small mobs<br>absorbs <strong>${hits}</strong> hits before entering a <strong>${cdS}s</strong> cooldown`
            },
            onExit() {
                this.isActive = false;
                if (m.classSystem && typeof m.classSystem.onFieldExit === "function") m.classSystem.onFieldExit(21);
            },
            effect() {
                m.fieldMeterColor = "#10b981";
                m.fieldRange = HAKARI_CONFIG.shutterGate.radius * (tech.fieldRange || 1);
                this.isActive = false;
                const field = this;
                m.hold = () => {
                    const cs = m.classSystem;
                    const fieldDown = !!input.field;
                    const canField = m.fieldCDcycle < m.cycle;
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if (fieldDown && canField) {
                        m.grabPowerUp();
                        m.lookForBlock();
                    } else if (input.pickup && canField) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                    } else if (m.holdingTarget && canField) {
                        m.pickUp();
                    } else {
                        m.holdingTarget = null;
                    }
                    field.isActive = !!(cs && typeof cs.stepShutterGateField === "function" && cs.stepShutterGateField(fieldDown, canField && !m.isHolding));
                    m.drawRegenEnergy();
                };
            },
        },
        {
            name: "positional play", //22
            isNativeModField: true,
            isEnabled() {
                if (!m.classSystem || (m.classSystem.isClassModEnabled && !m.classSystem.isClassModEnabled("magnus"))) return false;
                const exp = !!(typeof build !== "undefined" && (build.isExperimentSelection || build.isExperimentRun));
                return exp || !!(m.classSystem.getActiveClassId && m.classSystem.getActiveClassId() === "magnus");
            },
            fieldMeterColor: "#e2e8f0",
            isActive: false,
            descriptionFunction() {
                return `projects a <strong>checkered zone</strong> around you: mobs on <strong>dark squares</strong> are slowed while you regenerate <strong>energy</strong> faster on <strong>light squares</strong><br>tap <strong>space</strong> to intensify tactical control`
            },
            onExit() {
                this.isActive = false;
                if (m.classSystem && typeof m.classSystem.onFieldExit === "function") m.classSystem.onFieldExit(22);
            },
            effect() {
                m.fieldMeterColor = "#e2e8f0";
                m.fieldRange = MAGNUS_CONFIG.positionalPlay.radius * (tech.fieldRange || 1);
                this.isActive = false;
                const field = this;
                m.hold = () => {
                    const cs = m.classSystem;
                    const fieldDown = !!input.field;
                    const canField = m.fieldCDcycle < m.cycle;
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if (fieldDown && canField) {
                        m.grabPowerUp();
                        m.lookForBlock();
                    } else if (input.pickup && canField) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                    } else if (m.holdingTarget && canField) {
                        m.pickUp();
                    } else {
                        m.holdingTarget = null;
                    }
                    field.isActive = !!(cs && typeof cs.stepPositionalPlayField === "function" && cs.stepPositionalPlayField(fieldDown, canField && !m.isHolding));
                    m.drawRegenEnergy();
                };
            },
        },
        {
            name: "transform", //23
            isNativeModField: true,
            isEnabled() {
                if (!m.classSystem || (m.classSystem.isClassModEnabled && !m.classSystem.isClassModEnabled("tank"))) return false;
                const exp = !!(typeof build !== "undefined" && (build.isExperimentSelection || build.isExperimentRun));
                return exp || !!(m.classSystem.getActiveClassId && m.classSystem.getActiveClassId() === "tank");
            },
            fieldMeterColor: "#64748b",
            isActive: false,
            descriptionFunction() {
                return `click <strong>space</strong> to smoothly morph your chassis into a <strong>armored tank</strong> over ~1s<br>grants extra armor, unlocks <strong>cannon</strong>, slows movement, and drains energy slowly while transformed`
            },
            onExit() {
                this.isActive = false;
                if (m.classSystem && typeof m.classSystem.onFieldExit === "function") m.classSystem.onFieldExit(23);
            },
            effect() {
                m.fieldMeterColor = "#64748b";
                m.fieldRange = 130 * (tech.fieldRange || 1);
                this.isActive = false;
                const field = this;
                m.hold = () => {
                    const cs = m.classSystem;
                    const fieldDown = !!input.field;
                    const canField = m.fieldCDcycle < m.cycle;
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if (fieldDown && canField) {
                        m.grabPowerUp();
                        m.lookForBlock();
                    } else if (input.pickup && canField) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                    } else if (m.holdingTarget && canField) {
                        m.pickUp();
                    } else {
                        m.holdingTarget = null;
                    }
                    field.isActive = !!(cs && typeof cs.stepTankTransformField === "function" && cs.stepTankTransformField(fieldDown, canField && !m.isHolding));
                    m.drawRegenEnergy();
                };
            },
        },
        {
            name: "laser eyes", //24
            isNativeModField: true,
            isEnabled() {
                if (!m.classSystem || (m.classSystem.isClassModEnabled && !m.classSystem.isClassModEnabled("jayden"))) return false;
                const exp = !!(typeof build !== "undefined" && (build.isExperimentSelection || build.isExperimentRun));
                return exp || !!(m.classSystem.getActiveClassId && m.classSystem.getActiveClassId() === "jayden");
            },
            fieldMeterColor: "#ef4444",
            isActive: false,
            descriptionFunction() {
                return `press <strong>space</strong> to unleash sweeping <strong>laser eyes</strong> at enemies and bullets<br>channels crimson eye beams toward your cursor while draining <strong>energy</strong>`
            },
            onExit() {
                this.isActive = false;
                if (m.classSystem && typeof m.classSystem.onFieldExit === "function") m.classSystem.onFieldExit(24);
            },
            effect() {
                m.fieldMeterColor = "#ef4444";
                m.fieldRange = JAYDEN_CONFIG.laserEyes.beamRange * (tech.fieldRange || 1);
                this.isActive = false;
                const field = this;
                m.hold = () => {
                    const cs = m.classSystem;
                    const fieldDown = !!input.field;
                    const canField = m.fieldCDcycle < m.cycle;
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if (fieldDown && canField) {
                        m.grabPowerUp();
                        m.lookForBlock();
                    } else if (input.pickup && canField) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                    } else if (m.holdingTarget && canField) {
                        m.pickUp();
                    } else {
                        m.holdingTarget = null;
                    }
                    field.isActive = !!(cs && typeof cs.stepLaserEyesField === "function" && cs.stepLaserEyesField(fieldDown, canField && !m.isHolding));
                    m.drawRegenEnergy();
                };
            },
        },
        {
            name: "ki ascension", //25
            isNativeModField: true,
            isEnabled() {
                if (!m.classSystem || (m.classSystem.isClassModEnabled && !m.classSystem.isClassModEnabled("goku"))) return false;
                const exp = !!(typeof build !== "undefined" && (build.isExperimentSelection || build.isExperimentRun));
                return exp || !!(m.classSystem.getActiveClassId && m.classSystem.getActiveClassId() === "goku");
            },
            fieldMeterColor: "#f97316",
            isActive: false,
            descriptionFunction() {
                return `hold <strong>space</strong> to pour <strong class='energy' data-help='energy'>energy</strong> into the <strong>Ki Ascension</strong> meter<br>requires higher max energy per form: <strong>SSJ1</strong> (105 EN) → <strong>SSJ2</strong> (185 Max / 140 EN) → <strong>SSJ3</strong> (260 Max / 185 EN) → <strong>SSJB</strong> (350 Max / 240 EN) → <strong>MUI</strong> (450 Max / 320 EN)<br><em>press crouch + space to power down and conserve energy</em>`
            },
            onExit() {
                this.isActive = false;
                if (m.classSystem && typeof m.classSystem.onFieldExit === "function") m.classSystem.onFieldExit(25);
            },
            effect() {
                m.fieldMeterColor = "#f97316";
                m.fieldRange = 160 * (tech.fieldRange || 1);
                this.isActive = false;
                const field = this;
                m.hold = () => {
                    const cs = m.classSystem;
                    const fieldDown = !!input.field;
                    const canField = m.fieldCDcycle < m.cycle;
                    if (m.isHolding) {
                        m.drawHold(m.holdingTarget);
                        m.holding();
                        m.throwBlock();
                    } else if (fieldDown && canField) {
                        m.grabPowerUp();
                        m.lookForBlock();
                    } else if (input.pickup && canField) {
                        m.pickupPowerUp();
                        m.lookForBlock();
                    } else if (m.holdingTarget && canField) {
                        m.pickUp();
                    } else {
                        m.holdingTarget = null;
                    }
                    field.isActive = !!(cs && typeof cs.stepKiAscensionField === "function" && cs.stepKiAscensionField(fieldDown, canField && !m.isHolding));
                    m.drawRegenEnergy();
                };
            },
        },
    ],
    //************************************************************************************
    //************************************************************************************
    //*************************************  SHIP  ***************************************
    //************************************************************************************
    //************************************************************************************
    isShipMode: false,
    shipMode(thrust = 0.03, drag = 0.99, torque = 1.15, rotationDrag = 0.92) { //  m.shipMode() //thrust = 0.03, drag = 0.99, torque = 1.15, rotationDrag = 0.92
        if (!m.isShipMode) {
            //if wires remove them
            for (let i = 0; i < mob.length; i++) {
                if (!mob[i].freeOfWires) mob[i].freeOfWires = true
            }
            m.isShipMode = true
            // simulation.isCheating = true
            const points = [{
                x: 29.979168754143455,
                y: 4.748337243898336
            },
            {
                x: 27.04503734408824,
                y: 13.7801138209198
            },
            {
                x: 21.462582474874278,
                y: 21.462582475257523
            },
            {
                x: 13.780113820536943,
                y: 27.045037344471485
            },
            {
                x: 4.74833724351507,
                y: 29.979168754526473
            },
            {
                x: -4.748337245049098,
                y: 29.979168754526473
            },
            {
                x: -13.780113822071026,
                y: 27.045037344471485
            },
            {
                x: -21.46258247640829,
                y: 21.462582475257523
            },
            {
                x: -27.045037345621797,
                y: 13.7801138209198
            },
            {
                x: -29.979168755677012,
                y: 4.748337243898336
            },
            {
                x: -29.979168755677012,
                y: -4.7483372446656045
            },
            {
                x: -27.045037345621797,
                y: -13.78011382168726
            },
            {
                x: -21.46258247640829,
                y: -21.462582476024817
            },
            {
                x: -13.780113822071026,
                y: -27.045037345239006
            },
            {
                x: -4.748337245049098,
                y: -29.97916875529422
            },
            {
                x: 4.74833724351507,
                y: -29.97916875529422
            },
            {
                x: 13.780113820536943,
                y: -27.045037345239006
            },
            {
                x: 21.462582474874278,
                y: -21.462582476024817
            },
            {
                x: 27.04503734408824,
                y: -13.78011382168726
            },
            {
                x: 29.979168754143455,
                y: -4.7483372446656045
            }
            ]
            // 
            Matter.Body.setVertices(player, Matter.Vertices.create(points, player))
            player.parts.pop()
            player.parts.pop()
            player.parts.pop()
            player.parts.pop()
            // Matter.Body.setDensity(player, 0.01); //extra dense //normal is 0.001 //makes effective life much larger
            m.defaultMass = 30
            Matter.Body.setMass(player, m.defaultMass);
            player.friction = 0.01
            player.restitution = 0.2
            // player.frictionStatic = 0.1
            // Matter.Body.setInertia(player, Infinity); //disable rotation

            // const circle = Bodies.polygon(player.position.x, player.position.x, 30, 30)
            // player.parts[0] = circle
            // Matter.Body.setVertices(player.parts[0], Matter.Vertices.create(points, player.parts[0]))
            m.spin = 0
            // m.groundControl = () => {}         //disable entering ground
            m.onGround = false
            m.lastOnGroundCycle = 0
            // playerOnGroundCheck = () => {}
            m.airControl = () => { //tank controls
                player.force.y -= player.mass * simulation.g; //undo gravity
                Matter.Body.setVelocity(player, {
                    x: drag * player.velocity.x,
                    y: drag * player.velocity.y
                });
                if (input.up) { //forward thrust
                    player.force.x += thrust * Math.cos(m.angle) * m.squirrelJump
                    player.force.y += thrust * Math.sin(m.angle) * m.squirrelJump
                } else if (input.down) {
                    player.force.x -= 0.6 * thrust * Math.cos(m.angle)
                    player.force.y -= 0.6 * thrust * Math.sin(m.angle)
                }
                //rotation
                Matter.Body.setAngularVelocity(player, player.angularVelocity * rotationDrag)
                if (input.right) {
                    player.torque += torque
                } else if (input.left) {
                    player.torque -= torque
                }
                m.angle += m.spin
                m.angle = player.angle
            }





            // level.exit.drawAndCheck = () => { //fix this
            //     if (
            //         player.position.x > level.exit.x &&
            //         player.position.x < level.exit.x + 100 &&
            //         player.position.y > level.exit.y - 150 &&
            //         player.position.y < level.exit.y + 40
            //     ) {
            //         level.nextLevel()
            //     }
            // }
            m.move = () => {
                m.pos.x = player.position.x;
                m.pos.y = player.position.y;
                m.Vx = player.velocity.x;
                m.Vy = player.velocity.y;

                //tracks the last 10s of player information
                m.history.splice(m.cycle % 600, 1, {
                    position: {
                        x: player.position.x,
                        y: player.position.y,
                    },
                    velocity: {
                        x: player.velocity.x,
                        y: player.velocity.y
                    },
                    yOff: m.yOff,
                    angle: m.angle,
                    health: m.health,
                    energy: m.energy,
                    activeGun: b.activeGun
                });
            }

            m.look = () => { //disable mouse aiming
                const scale = 0.8;
                m.transSmoothX = canvas.width2 - m.pos.x - (simulation.mouse.x - canvas.width2) * scale;
                m.transSmoothY = canvas.height2 - m.pos.y - (simulation.mouse.y - canvas.height2) * scale;

                m.transX += (m.transSmoothX - m.transX) * 0.07;
                m.transY += (m.transSmoothY - m.transY) * 0.07;
            }

            simulation.camera = () => {
                const dx = simulation.mouse.x / window.innerWidth - 0.5 //x distance from mouse to window center scaled by window width
                const dy = simulation.mouse.y / window.innerHeight - 0.5 //y distance from mouse to window center scaled by window height
                const d = Math.max(dx * dx, dy * dy)
                simulation.edgeZoomOutSmooth = (1 + 4 * d * d) * 0.04 + simulation.edgeZoomOutSmooth * 0.96

                ctx.save();
                ctx.translate(canvas.width2, canvas.height2); //center
                ctx.scale(simulation.zoom / simulation.edgeZoomOutSmooth, simulation.zoom / simulation.edgeZoomOutSmooth); //zoom in once centered
                ctx.translate(-canvas.width2 + m.transX, -canvas.height2 + m.transY); //translate
                //calculate in game mouse position by undoing the zoom and translations
                simulation.mouseInGame.x = (simulation.mouse.x - canvas.width2) / simulation.zoom * simulation.edgeZoomOutSmooth + canvas.width2 - m.transX;
                simulation.mouseInGame.y = (simulation.mouse.y - canvas.height2) / simulation.zoom * simulation.edgeZoomOutSmooth + canvas.height2 - m.transY;
            }

            m.draw = () => { //just draw the circle
                ctx.save();
                ctx.globalAlpha = (m.immuneCycle < m.cycle) ? 1 : m.cycle % 3 ? 0.1 : 0.65 + 0.1 * Math.random()
                ctx.translate(player.position.x, player.position.y);
                ctx.rotate(player.angle);

                //thrust
                if (input.up) {
                    var grd2 = ctx.createLinearGradient(0, 0, -150, 0);
                    // grd2.addColorStop(0, 'rgba(255, 255, 155, 0.8)');
                    // grd2.addColorStop(1, 'rgba(255, 200, 0, 0.1)');
                    grd2.addColorStop(0, 'rgba(150, 200, 255, 0.7)');
                    grd2.addColorStop(1, 'rgba(150, 200, 255, 0)');
                    ctx.fillStyle = grd2;
                    ctx.beginPath();
                    ctx.moveTo(-18, -25);
                    //10 * (Math.random() - 0.5), 10 * (Math.random() - 0.5)
                    ctx.lineTo(-18, 25);
                    ctx.lineTo(-50 - 100 * Math.random(), 0);
                    ctx.fill();
                } else if (input.down) {
                    var grd2 = ctx.createLinearGradient(0, 0, 80, 0);
                    grd2.addColorStop(0, 'rgba(150, 200, 255, 0.7)');
                    grd2.addColorStop(1, 'rgba(150, 200, 255, 0)');
                    ctx.fillStyle = grd2;
                    ctx.beginPath();
                    ctx.moveTo(20, -16);
                    //10 * (Math.random() - 0.5), 10 * (Math.random() - 0.5)
                    ctx.lineTo(20, 16);
                    ctx.lineTo(35 + 43 * Math.random(), 0);
                    ctx.fill();
                }

                //body
                ctx.beginPath();
                ctx.arc(0, 0, 30, 0, 2 * Math.PI);
                ctx.fillStyle = m.bodyGradient
                ctx.fill();
                ctx.arc(15, 0, 4, 0, 2 * Math.PI);
                ctx.strokeStyle = "#333";
                ctx.lineWidth = 2;
                ctx.stroke();

                ctx.restore();
            }

            //fix collisions
            collisionChecks = function (event) {
                const pairs = event.pairs;
                for (let i = 0, j = pairs.length; i != j; i++) {
                    //mob + (player,bullet,body) collisions
                    for (let k = 0; k < mob.length; k++) {
                        if (mob[k].alive && m.alive) {
                            if (pairs[i].bodyA === mob[k]) {
                                collideMob(pairs[i].bodyB);
                                break;
                            } else if (pairs[i].bodyB === mob[k]) {
                                collideMob(pairs[i].bodyA);
                                break;
                            }

                            function collideMob(obj) {
                                //player + mob collision
                                if (
                                    m.immuneCycle < m.cycle &&
                                    // (obj === playerBody || obj === playerHead) &&
                                    (obj === player) &&
                                    !mob[k].isSlowed && !mob[k].isStunned &&
                                    !(mob[k]._laptopCharmedUntil > m.cycle) &&
                                    !(mob[k]._jaydenAllyUntil > m.cycle) &&
                                    !mob[k]._jaydenAlly &&
                                    !mob[k]._jaydenAllyBullet
                                ) {
                                    mob[k].foundPlayer();
                                    let dmg = Math.min(Math.max(0.025 * Math.sqrt(mob[k].mass), 0.05), 0.3) * mob[k].damageScale();
                                    if (m.canRewindDamage(dmg)) { //CPT reversal runs in m.takeDamage, but it stops the rest of the collision code here too
                                        m.takeDamage(dmg);
                                        return
                                    }
                                    if (m.takeDamage(dmg) === false) {
                                        let pushA = Math.atan2(player.position.y - mob[k].position.y, player.position.x - mob[k].position.x);
                                        Matter.Body.setVelocity(mob[k], {
                                            x: mob[k].velocity.x * 0.25 - 4 * Math.cos(pushA),
                                            y: mob[k].velocity.y * 0.25 - 4 * Math.sin(pushA)
                                        });
                                        return;
                                    }
                                    if (tech.isPiezo) {
                                        m.addEnergy(20.48 * level.isReducedRegen);
                                        for (let i = 0; i < 6; i++)simulation.energyGenGraphic()
                                    }
                                    if (tech.isStimulatedEmission) powerUps.ejectTech()
                                    if (mob[k].onHit) mob[k].onHit();
                                    if (m.immuneCycle < m.cycle + m.collisionImmuneCycles) m.immuneCycle = m.cycle + m.collisionImmuneCycles; //player is immune to damage for 30 cycles
                                    if (tech.isExplodeContact) b.explosion(player.position, 300);
                                    //extra kick between player and mob              //this section would be better with forces but they don't work...
                                    let angle = Math.atan2(player.position.y - mob[k].position.y, player.position.x - mob[k].position.x);
                                    const kbMult = (m.classSystem && typeof m.classSystem.getKnockbackTakenMult === "function") ? m.classSystem.getKnockbackTakenMult() : 1;
                                    Matter.Body.setVelocity(player, {
                                        x: player.velocity.x + 8 * kbMult * Math.cos(angle),
                                        y: player.velocity.y + 8 * kbMult * Math.sin(angle)
                                    });
                                    Matter.Body.setVelocity(mob[k], {
                                        x: mob[k].velocity.x - 8 * Math.cos(angle),
                                        y: mob[k].velocity.y - 8 * Math.sin(angle)
                                    });

                                    if (tech.isAnnihilation && !mob[k].shield && !mob[k].isShielded && !mob[k].isBoss && mob[k].isDropPowerUp && m.energy > 0.08 && mob[k].damageReduction > 0) {
                                        m.energy -= 0.08
                                        if (m.immuneCycle === m.cycle + m.collisionImmuneCycles) m.immuneCycle = 0; //player doesn't go immune to collision damage
                                        mob[k].death();
                                        simulation.drawList.push({ //add dmg to draw queue
                                            x: pairs[i].activeContacts[0].vertex.x,
                                            y: pairs[i].activeContacts[0].vertex.y,
                                            radius: dmg * 1000,
                                            color: "rgba(255,0,255,0.2)",
                                            time: simulation.drawTime
                                        });
                                    } else {
                                        simulation.drawList.push({ //add dmg to draw queue
                                            x: pairs[i].activeContacts[0].vertex.x,
                                            y: pairs[i].activeContacts[0].vertex.y,
                                            radius: dmg * 500,
                                            color: simulation.mobDmgColor,
                                            time: simulation.drawTime
                                        });
                                    }
                                    return;
                                    // }
                                }
                                //mob + bullet collisions
                                if (obj.classType === "bullet" && obj.speed > obj.minDmgSpeed) {
                                    obj.beforeDmg(mob[k]); //some bullets do actions when they hits things, like despawn //forces don't seem to work here
                                    let dmg = (obj.dmg + 0.15 * obj.mass * Vector.magnitude(Vector.sub(mob[k].velocity, obj.velocity)))
                                    if (tech.isCrit && mob[k].isStunned) dmg *= 4
                                    mob[k].damage(dmg);
                                    if (mob[k].alive) mob[k].foundPlayer();
                                    if (mob[k].damageReduction) {
                                        simulation.drawList.push({ //add dmg to draw queue
                                            x: pairs[i].activeContacts[0].vertex.x,
                                            y: pairs[i].activeContacts[0].vertex.y,
                                            radius: Math.log(dmg + 1.1) * 40 * mob[k].damageReduction + 3,
                                            color: simulation.playerDmgColor,
                                            time: simulation.drawTime
                                        });
                                    }
                                    return;
                                }
                                //mob + body collisions
                                if (obj.classType === "body" && obj.speed > 6) {
                                    const v = Vector.magnitude(Vector.sub(mob[k].velocity, obj.velocity));
                                    if (v > 9) {
                                        let dmg = tech.blockDamage * v * obj.mass * (tech.isMobBlockFling ? 2 : 1);
                                        if (mob[k].isShielded) dmg *= 0.7
                                        mob[k].damage(dmg, true);
                                        if (tech.isBlockPowerUps && !mob[k].alive && mob[k].isDropPowerUp) {
                                            for (let i = 0, len = tech.isMobDeathRepeat ? 2 : 1; i < len; i++) { //double beta decay rolls buckling twice
                                                if (Math.random() < 0.5) {
                                                    let type = "ammo"
                                                    if (Math.random() < 0.4) {
                                                        type = "heal"
                                                    } else if (Math.random() < 0.4 && !tech.isSuperDeterminism) { // eslint-disable-line no-dupe-else-if
                                                        type = "research"
                                                    }
                                                    powerUps.spawn(mob[k].position.x, mob[k].position.y, type);
                                                }
                                            }
                                            // for (let i = 0, len = Math.ceil(2 * Math.random()); i < len; i++) {}
                                        }

                                        const stunTime = dmg / Math.sqrt(obj.mass)
                                        if (stunTime > 0.5) mobs.statusStun(mob[k], 30 + 60 * Math.sqrt(stunTime))
                                        if (mob[k].alive && mob[k].distanceToPlayer2() < 1000000 && !m.isCloak) mob[k].foundPlayer();
                                        if (tech.fragments && obj.speed > 10 && !obj.hasFragmented) {
                                            obj.hasFragmented = true;
                                            b.targetedNail(obj.position, tech.fragments * 4)
                                        }
                                        if (mob[k].damageReduction) {
                                            simulation.drawList.push({
                                                x: pairs[i].activeContacts[0].vertex.x,
                                                y: pairs[i].activeContacts[0].vertex.y,
                                                radius: Math.log(dmg + 1.1) * 40 * mob[k].damageReduction + 3,
                                                color: simulation.playerDmgColor,
                                                time: simulation.drawTime
                                            });
                                        }
                                        return;
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    },
    classSystem: (() => {
        const TAU = Math.PI * 2;
        const CLASS_DEFS = [
            {
                id: "glass_cannon",
                name: "Glass Cannon",
                role: "Burst",
                color: "#f43f5e",
                maxHealthMult: 0.35,
                damageMult: 2.65,
                speedMult: 1.08,
                summary: "35% Max HP, +165% All Damage, +8% Move Speed",
                lines: [
                    { label: "Stats", text: "35% Max HP · +165% All Damage · +8% Move Speed" },
                    { label: "Orbs", text: "Standard n-gon weapons & techs" }
                ]
            },
            {
                id: "drone_swarm",
                name: "Swarm of Drones",
                role: "Swarm",
                color: "#38bdf8",
                maxHealthMult: 0.9,
                damageMult: 1.0,
                blocksWeapons: true,
                summary: "Weapons disabled; deploys 7 vanilla bots with +45% bot damage & fire rate, +25% range & speed",
                lines: [
                    { label: "Passive", text: "Weapons disabled · deploys 7 boosted bots (+45% DMG/RoF, +25% range & speed)" },
                    { label: "Stats", text: "90% Max HP" }
                ]
            },
            {
                id: "tank",
                name: "Tank",
                role: "Morph",
                color: "#64748b",
                maxHealthMult: 1.0,
                damageMult: 1.0,
                speedMult: TANK_CONFIG.heavyPlating.speedMult,
                damageTakenMult: TANK_CONFIG.heavyPlating.damageTakenMult,
                difficultySpawnMult: TANK_CONFIG.difficulty.spawnMult,
                difficultyDamageMult: TANK_CONFIG.difficulty.enemyDamageMult,
                summary: "Heavy Plating (25% DR, -15% speed), Transform vertex morph, Cannon (transformed only) -> Treads -> Barrage -> Siege Mode (+10% difficulty)",
                lines: [
                    { label: "Passive", text: "25% DR, -15% speed · Transform armor · +10% Diff" },
                    { label: "Kit", text: "Cannon, Treads, Barrage, Siege Mode (2m) · Room 1 unlock" }
                ]
            },
            {
                id: "vampire",
                name: "Vampire",
                role: "Siphon",
                color: "#dc2626",
                maxHealthMult: 0.8,
                damageMult: 1.15,
                lifesteal: 0.035,
                summary: "Lifesteals 3.5% of damage dealt, +15% Damage, -20% Max HP",
                lines: [
                    { label: "Passive", text: "Lifesteals 3.5% of damage dealt with blood siphon arcs" },
                    { label: "Stats", text: "+15% All Damage · 80% Max HP" }
                ]
            },
            {
                id: "ghost",
                name: "Ghost",
                role: "Evade",
                color: "#818cf8",
                maxHealthMult: 0.85,
                damageMult: 1.05,
                speedMult: 1.18,
                dodgeChance: 0.28,
                summary: "28% Pre-Hit Phase Dodge, +18% Move Speed, Spectral Alpha",
                lines: [
                    { label: "Passive", text: "28% pre-hit Phase Dodge with spectral transparency" },
                    { label: "Stats", text: "+18% Move Speed · +5% Damage · 85% Max HP" }
                ]
            },
            {
                id: "gambler",
                name: "Gambler",
                role: "Crit",
                color: "#f59e0b",
                maxHealthMult: 1.0,
                damageMult: 1.0,
                summary: "Per-hit 0.5x to 2.8x roll readouts, golden jackpots & lucky drops",
                lines: [
                    { label: "Passive", text: "Every hit rolls 0.5x–2.8x damage with jackpot powerup drops" },
                    { label: "Orbs", text: "Standard n-gon weapons & techs" }
                ]
            },
            {
                id: "sniper",
                name: "Sniper",
                role: "Range",
                color: "#10b981",
                maxHealthMult: 0.85,
                damageMult: 1.15,
                bulletSpeedMult: 1.75,
                summary: "+75% Bullet Speed & up to +90% Long-Range Damage",
                lines: [
                    { label: "Passive", text: "Up to +90% bonus damage by target distance · +75% bullet speed" },
                    { label: "Stats", text: "+15% Base Damage · 85% Max HP" }
                ]
            },
            {
                id: "medic",
                name: "Medic",
                role: "Support",
                color: "#22c55e",
                maxHealthMult: 1.1,
                damageMult: 0.95,
                reviveTimeSec: 1.1,
                summary: "1.1s Ally Revives & AoE Healing/Energy Pulse Ring (320px)",
                lines: [
                    { label: "Passive", text: "1.1s Ally Revives & 320px Healing/Energy Pulse Ring" },
                    { label: "Stats", text: "110% Max HP · 95% Base Damage" }
                ]
            },
            {
                id: "gojo",
                name: "Gojo",
                role: "Limitless",
                color: "#38bdf8",
                maxHealthMult: 1.0,
                damageMult: 1.0,
                difficultySpawnMult: GOJO_CONFIG.shiftedBalance.spawnMult,
                difficultyDamageMult: GOJO_CONFIG.shiftedBalance.enemyDamageMult,
                summary: "Six Eyes (0.6x energy cost), Infinity barrier, Red -> Blue -> Hollow Purple -> Unlimited Void; cursed abilities only & Shifted Balance (+40% spawns, +35% enemy dmg)",
                lines: [
                    { label: "Passive", text: "Six Eyes (0.6x cost) · Infinity (10 hits) · +40%/+35% Diff" },
                    { label: "Kit", text: "Reversal Red, Blue, Hollow Purple, Unlimited Void (2m)" }
                ]
            },
            {
                id: "saitama",
                name: "Saitama",
                role: "One-Punch",
                color: "#facc15",
                maxHealthMult: SAITAMA_CONFIG.heroHobby.maxHealthMult,
                damageMult: 1.0,
                difficultySpawnMult: SAITAMA_CONFIG.tooStrong.spawnMult,
                difficultyDamageMult: SAITAMA_CONFIG.tooStrong.enemyDamageMult,
                summary: "Too strong (+25% Diff), Hero Hobby (+45% energy regen, -60% knockback, 75% HP), Casual Dodge (3 hits, 20s CD), Normal Punch -> Consecutive -> Serious Punch -> Serious Sneeze",
                lines: [
                    { label: "Passive", text: "+45% Regen, -60% KB, 75% HP · Casual Dodge · +25% Diff" },
                    { label: "Kit", text: "Normal, Consecutive, Serious Punch, Serious Sneeze (75s)" }
                ]
            },
            {
                id: "hakari",
                name: "Hakari",
                role: "Fever",
                color: "#10b981",
                maxHealthMult: 1.0,
                damageMult: 1.0,
                difficultySpawnMult: HAKARI_CONFIG.difficulty.spawnMult,
                difficultyDamageMult: HAKARI_CONFIG.difficulty.enemyDamageMult,
                summary: "Gambler's Luck meter, Shutter Gate, Pachinko Ball -> Slot Spin -> Riichi Reach -> Idle Death Gamble (Jackpot fever mode) (+10% Diff)",
                lines: [
                    { label: "Passive", text: "Gambler's Luck odds · Shutter Gate (5 hits) · +10% Diff" },
                    { label: "Kit", text: "Pachinko Ball, Slot Spin, Riichi Reach, Idle Death Gamble (2m)" }
                ]
            },
            {
                id: "magnus",
                name: "Magnus Carlsen",
                role: "Grandmaster",
                color: "#e2e8f0",
                maxHealthMult: 1.0,
                damageMult: 1.0,
                difficultySpawnMult: MAGNUS_CONFIG.difficulty.spawnMult,
                difficultyDamageMult: MAGNUS_CONFIG.difficulty.enemyDamageMult,
                summary: "Calculation priority mark, Positional Play tiles, Knight's Gambit -> Bishop's Diagonal -> Rook's Castle -> Checkmate (40s) -> Baby Magnus Gambit (2m) (+10% Diff)",
                lines: [
                    { label: "Passive", text: "Calculation (+45% DMG mark) · Positional Play · +10% Diff" },
                    { label: "Kit", text: "Knight, Bishop, Rook, Checkmate, Baby Magnus Gambit (2m)" }
                ]
            },
            {
                id: "jayden",
                name: "Jayden Angulo",
                role: "Chaos Chess",
                color: "#f97316",
                maxHealthMult: 1.0,
                damageMult: 1.0,
                difficultySpawnMult: JAYDEN_CONFIG.imNotPlayingChess.spawnMult,
                difficultyDamageMult: JAYDEN_CONFIG.imNotPlayingChess.enemyDamageMult,
                summary: "I'm not playing chess! (+75% Diff), Easily Distracted, Laser Eyes field, Stop Distracting Me! -> Sindarov vs. Gukesh -> Stalemate -> Free Will Is A Illusion -> I Hate Chess",
                lines: [
                    { label: "Passive", text: "+75% Diff · Distractions · Sweeping Laser Eyes" },
                    { label: "Kit", text: "Pawns, Sindarov vs. Gukesh, Stalemate, Free Will, I Hate Chess (2m)" }
                ]
            },
            {
                id: "goku",
                name: "Goku",
                role: "Saiyan",
                color: "#f97316",
                maxHealthMult: 1.0,
                damageMult: 1.0,
                difficultySpawnMult: GOKU_CONFIG.martialArtist.spawnMult,
                difficultyDamageMult: GOKU_CONFIG.martialArtist.enemyDamageMult,
                summary: "Balanced Martial Artist (1.5x Starting/Max Energy, +45% Ki Regen, More Max-Energy Upgrades, +20% Diff), Ki Ascension (SSJ1 -> SSJ2 -> SSJ3 -> SSJ Blue -> Ultra Instinct); Ki Blast -> Kamehameha -> Instant Transmission -> Spirit Bomb",
                lines: [
                    { label: "Passive", text: "1.5x Max Energy (SSJ1 Ready) · +45% Ki Regen · +20% Diff" },
                    { label: "Kit", text: "Ki Ascension Field · Ki Blast, Kamehameha, Instant Trans., Spirit Bomb" }
                ]
            }
        ];
        const CLASS_BY_ID = Object.fromEntries(CLASS_DEFS.map((c) => [c.id, c]));
        const GOJO_WEAPON_NAMES = ["reversal red", "blue", "hollow purple", "unlimited void"];
        const SAITAMA_WEAPON_NAMES = ["normal punch", "consecutive normal punches", "serious punch", "serious sneeze"];
        const HAKARI_WEAPON_NAMES = ["pachinko ball", "slot spin", "riichi reach", "idle death gamble"];
        const MAGNUS_WEAPON_NAMES = ["knight's gambit", "bishop's diagonal", "rook's castle", "checkmate", "baby magnus gambit"];
        const TANK_WEAPON_NAMES = ["cannon", "treads", "barrage", "siege mode"];
        const JAYDEN_WEAPON_NAMES = ["stop distracting me!", "you should watch the sindarov vs gukesh game!", "stalemate", "free will is a illusion", "i hate chess"];
        const GOKU_WEAPON_NAMES = ["ki blast", "kamehameha", "instant transmission", "spirit bomb"];
        const ALL_CLASS_WEAPON_NAMES = [
            ...GOJO_WEAPON_NAMES,
            ...SAITAMA_WEAPON_NAMES,
            ...HAKARI_WEAPON_NAMES,
            ...MAGNUS_WEAPON_NAMES,
            ...TANK_WEAPON_NAMES,
            ...JAYDEN_WEAPON_NAMES,
            ...GOKU_WEAPON_NAMES,
        ];
        const GOJO_WEAPON_SET = new Set(GOJO_WEAPON_NAMES);
        const ALL_CLASS_WEAPON_SET = new Set(ALL_CLASS_WEAPON_NAMES);
        const FIELD_BY_CLASS = {
            gojo: 19,
            saitama: 20,
            hakari: 21,
            magnus: 22,
            tank: 23,
            jayden: 24,
            goku: 25,
        };
        const CLASS_WEAPON_CONFIG = {
            gojo: { mode: "exclusive", start: [], orbs: GOJO_WEAPON_NAMES },
            saitama: { mode: "exclusive", start: [], orbs: SAITAMA_WEAPON_NAMES },
            hakari: { mode: "exclusive", start: [], orbs: HAKARI_WEAPON_NAMES },
            magnus: { mode: "exclusive", start: [], orbs: MAGNUS_WEAPON_NAMES },
            tank: { mode: "tank_dynamic", start: [], orbs: TANK_WEAPON_NAMES },
            jayden: { mode: "abilities_first", start: [], orbs: JAYDEN_WEAPON_NAMES },
            goku: { mode: "exclusive", start: [], orbs: GOKU_WEAPON_NAMES },
        };
        const SWARM_BOT_LOADOUT = {
            nailBotCount: 2,
            laserBotCount: 1,
            soundBotCount: 1,
            boomBotCount: 1,
            orbitBotCount: 1,
            dynamoBotCount: 1
        };
        const ALL_BOT_COUNT_KEYS = [
            "nailBotCount", "laserBotCount", "foamBotCount", "soundBotCount",
            "boomBotCount", "orbitBotCount", "dynamoBotCount", "plasmaBotCount", "missileBotCount"
        ];
        const BOT_SPAWN_FN_BY_KEY = {
            nailBotCount: "nailBot",
            laserBotCount: "laserBot",
            foamBotCount: "foamBot",
            soundBotCount: "soundBot",
            boomBotCount: "boomBot",
            orbitBotCount: "orbitBot",
            dynamoBotCount: "dynamoBot",
            plasmaBotCount: "plasmaBot",
            missileBotCount: "missileBot"
        };
        const makeDefaultGojoState = () => ({
            unlocks: {
                red: false,
                blue: false,
                purple: false,
                domain: false,
            },
            infinityActive: false,
            infinityHeld: false,
            infinityPrevFieldInput: false,
            infinityHits: GOJO_CONFIG.infinity.maxHits,
            infinityCd: 0,
            infinityExpandT: 0,
            infinityRipples: [],
            infinityHitStamp: new WeakMap(),
            redCharging: false,
            redCharge: 0,
            redRecoilT: 0,
            redCd: 0,
            blueChanneling: false,
            blueHold: 0,
            bluePos: { x: 0, y: 0 },
            blueThrustT: 0,
            blueCd: 0,
            purpleCharging: false,
            purpleCharge: 0,
            purpleCd: 0,
            purpleFlashT: 0,
            purpleLowerT: 0,
            nukeProg: 0,
            domainStartupT: 0,
            domainActiveT: 0,
            domainFadeT: 0,
            domainCd: 0,
            domainDotTick: 0,
            domainOrigin: { x: 0, y: 0 },
            domainStars: null,
            pose: null,
            poseTimer: 0,
            poseAngle: 0,
            levitateOffsetY: 0,
            shakeT: 0,
            shakeMag: 0,
            blueTipPos: null,
            redTipPos: null,
            purpleTipPos: null,
        });
        const makeDefaultSaitamaState = () => ({
            unlocks: {
                "normal punch": false,
                "consecutive normal punches": false,
                "serious punch": false,
                "serious sneeze": false,
            },
            dodgeHits: SAITAMA_CONFIG.casualDodge.maxHits,
            dodgeCd: 0,
            manualCd: 0,
            prevFieldInput: false,
            afterimages: [],
            punchCd: 0,
            punchWindupT: 0,
            punchStrikeT: 0,
            punchAim: 0,
            consecutiveActive: false,
            consecutiveTick: 0,
            seriousCd: 0,
            seriousWindupT: 0,
            seriousDimT: 0,
            seriousBeam: null,
            sneezeCd: 0,
            sneezeWindupT: 0,
            sneezeRingT: 0,
            sneezeTextT: 0,
        });
        const makeDefaultHakariState = () => ({
            unlocks: {
                "pachinko ball": false,
                "slot spin": false,
                "riichi reach": false,
                "idle death gamble": false,
            },
            luck: 0,
            shutterActive: false,
            shutterHeld: false,
            shutterPrevInput: false,
            shutterHits: HAKARI_CONFIG.shutterGate.maxHits,
            shutterCd: 0,
            shutterSlamT: 0,
            shutterHitStamp: new WeakMap(),
            ballCd: 0,
            slotCd: 0,
            slotSpinT: 0,
            slotReels: [7, 7, 7],
            slotBanner: "",
            slotBannerT: 0,
            slotBuffT: 0,
            slotBuffDmg: 1,
            reachCd: 0,
            reachT: 0,
            domainCd: 0,
            domainActiveT: 0,
            domainSpinCount: 0,
            domainSpinT: 0,
            domainConsecEffects: 0,
            domainReels: [1, 2, 3],
            domainStatus: "",
            jackpotT: 0,
            jackpotFailDrainT: 0,
        });
        const makeDefaultMagnusState = () => ({
            unlocks: {
                "knight's gambit": false,
                "bishop's diagonal": false,
                "rook's castle": false,
                "checkmate": false,
                "baby magnus gambit": false,
            },
            markedMob: null,
            retargetTick: 0,
            zoneBoostT: 0,
            zonePrevInput: false,
            onLightTile: true,
            knightCd: 0,
            babyCd: 0,
            babyAscentT: 0,
            babySlamRingT: 0,
            babySlamPos: null,
            babyCompanion: null,
            stumbleT: 0,
            gambitBannerT: 0,
            gambitBannerPos: null,
            bishopCd: 0,
            rookCd: 0,
            checkmateCd: 0,
            checkmateWindupT: 0,
            checkmateOverlayT: 0,
            checkmateTopple: null,
            checkmateMarkMob: null,
        });
        const makeDefaultTankState = () => ({
            unlocks: {
                "cannon": false,
                "treads": false,
                "barrage": false,
                "siege mode": false,
            },
            transformGoal: 0,
            transformT: 0,
            transformPrevInput: false,
            cannonCd: 0,
            recoilT: 0,
            treadsCd: 0,
            treadsDashT: 0,
            treadsDir: 0,
            barrageCd: 0,
            barrageT: 0,
            barrageTick: 0,
            siegeCd: 0,
            siegeT: 0,
            siegeTick: 0,
            warnCd: 0,
        });
        const makeDefaultJaydenState = () => ({
            unlocks: {
                "stop distracting me!": false,
                "you should watch the sindarov vs gukesh game!": false,
                "stalemate": false,
                "free will is a illusion": false,
                "i hate chess": false,
            },
            distractCheckTick: 0,
            distractT: 0,
            distractAim: 0,
            distractBubble: "",
            distractTargetPos: null,
            laserActive: false,
            laserPrevInput: false,
            laserAim: 0,
            laserGateT: 0,
            memeFlashT: 0,
            blobCd: 0,
            laptopCd: 0,
            laptopPos: null,
            laptopT: 0,
            stalemateCd: 0,
            stalemateT: 0,
            drawBannerT: 0,
            freeWillCd: 0,
            freeWillSurgeCd: 0,
            freeWillBeamT: 0,
            freeWillBeamPos: null,
            hateCd: 0,
            hateWindupT: 0,
            hateHordeT: 0,
            hateTick: 0,
            hatePoseT: 0,
            hateBackdropPos: null,
        });
        const makeDefaultGokuState = () => ({
            unlocks: {
                "ki blast": false,
                "kamehameha": false,
                "instant transmission": false,
                "spirit bomb": false,
            },
            meter: 0,
            tier: 0,
            channeling: false,
            stepDownCd: 0,
            gateWarnCd: 0,
            uiDodgeCd: 0,
            afterimages: [],
            blastCd: 0,
            volleyCd: 0,
            blastHandSign: 1,
            kameCd: 0,
            kameWarpCd: 0,
            kameCharging: false,
            kameCharge: 0,
            kameBeamT: 0,
            itCd: 0,
            itDecoyCd: 0,
            empoweredT: 0,
            spiritCd: 0,
            spiritHurlCd: 0,
            spiritCharging: false,
            spiritCharge: 0,
            spiritInvestedEnergy: 0,
            spiritOrbPos: null,
            auraShockT: 0,
        });
        const rt = {
            activeClassId: null,
            classDmgMult: 1,
            lastGamblerMult: 1,
            swarmApplied: false,
            swarmGranted: {},
            siphonArcs: [],
            medicPulses: [],
            orbSpawnedRun: false,
            orbPickedRun: false,
            lastRunKey: "",
            mpSyncHooked: false,
            gojo: makeDefaultGojoState(),
            saitama: makeDefaultSaitamaState(),
            hakari: makeDefaultHakariState(),
            magnus: makeDefaultMagnusState(),
            tank: makeDefaultTankState(),
            jayden: makeDefaultJaydenState(),
            goku: makeDefaultGokuState(),
            ultimateCallout: {
                text: "",
                sub: "",
                color: "#facc15",
                t: 0,
                maxT: 1,
            },
            actionRig: {
                kind: null,
                t: 0,
                maxT: 1,
                angle: 0,
                dir: 1,
                style: "light_pistol",
                weaponName: "",
                accent: "#f8fafc",
                recoil: 0,
                kick: 0,
                lean: 0,
                liftY: 0,
                squash: 0,
            },
            cursedPose: {
                type: null,
                timer: 0,
                maxTimer: 1,
                angle: 0,
                progress: 0,
                accent: "#38bdf8",
                secondary: "#0f172a",
                anchors: null,
            },
            cursedParticles: [],
            audioCtx: null,
        };

        const isClassesEnabled = () => !!(typeof window !== "undefined" && window.ngonMods && typeof window.ngonMods.isClassesEnabled === "function" && window.ngonMods.isClassesEnabled());
        const isClassAllowed = (id) => {
            if (!id || !CLASS_BY_ID[id]) return false;
            if (typeof window !== "undefined" && window.ngonMP && typeof window.ngonMP.isItemBanned === "function") {
                if (window.ngonMP.isItemBanned("class", id) || window.ngonMP.isItemBanned("class", CLASS_BY_ID[id].name)) return false;
            }
            if (typeof window !== "undefined" && window.ngonMods && typeof window.ngonMods.isClassEnabled === "function") {
                return window.ngonMods.isClassEnabled(id);
            }
            return true;
        };
        const isClassModEnabled = (id) => {
            if (typeof window === "undefined" || !window.ngonMods) return true;
            return isClassesEnabled() && isClassAllowed(id);
        };
        const getEnabledClasses = () => CLASS_DEFS.filter((c) => isClassAllowed(c.id));
        const getPresetClass = () => {
            const p = (typeof window !== "undefined" && window.ngonMods && typeof window.ngonMods.getPresetClass === "function") ? window.ngonMods.getPresetClass() : "none";
            if (!p || p === "none") return "none";
            return isClassAllowed(p) ? p : "none";
        };
        const mpHasPeers = () => !!(typeof window !== "undefined" && window.ngonMP && window.ngonMP.S && window.ngonMP.S.inGame && !window.ngonMP.S.solo && typeof window.ngonMP.getPeers === "function" && window.ngonMP.getPeers().length > 0);
        const flash = (x, y, radius, color, time = 9) => {
            if (typeof simulation !== "undefined" && simulation.drawList) simulation.drawList.push({ x, y, radius, color, time });
        };
        const floatingLabel = (where, text, colorPrefix = "rgba(245, 158, 11,", size = 34) => {
            if (!where || !Number.isFinite(where.x) || !Number.isFinite(where.y)) return;
            if (typeof simulation === "undefined" || !Array.isArray(simulation.ephemera)) return;
            if (typeof localSettings !== "undefined" && localSettings.showDmgNumbers === false) return;
            const finalSize = Math.max(28, Number(size) || 34);
            const drift = { x: (0.45 * Math.random()) * (Math.random() < 0.5 ? -1 : 1), y: 1.05 + 0.4 * Math.random() };
            simulation.ephemera.push({
                count: 0,
                text,
                do() {
                    this.count++;
                    if (this.count > 48) {
                        if (typeof simulation.removeEphemera === "function") simulation.removeEphemera(this);
                        return;
                    }
                    if (typeof ctx === "undefined") return;
                    const opacity = Math.max(0, (2 * (50 - this.count)) / 50);
                    ctx.save();
                    ctx.font = `900 ${finalSize}px Arial, sans-serif`;
                    ctx.textAlign = "center";
                    const px = where.x - drift.x * this.count;
                    const py = where.y - drift.y * this.count;
                    ctx.strokeStyle = `rgba(15, 23, 42, ${opacity})`;
                    ctx.lineWidth = Math.max(4, Math.round(finalSize * 0.14));
                    ctx.strokeText(text, px, py);
                    ctx.fillStyle = `${colorPrefix}${opacity})`;
                    ctx.fillText(text, px, py);
                    ctx.restore();
                }
            });
        };
        const healPlayer = (amt) => {
            if (amt <= 0 || typeof m === "undefined") return;
            if (typeof tech !== "undefined" && tech.isEnergyHealth) {
                if (typeof m.addEnergy === "function") m.addEnergy(amt);
                else m.energy = Math.min(m.maxEnergy || 1, m.energy + amt);
            } else if (typeof m.addHealth === "function") {
                m.addHealth(amt);
            } else {
                m.health = Math.min(m.maxHealth, m.health + amt);
                if (typeof m.displayHealth === "function") m.displayHealth();
            }
        };
        const selectClassExclusive = (currentClassId, nextClassId) => {
            if (!nextClassId || nextClassId === "none") return null;
            if (!CLASS_BY_ID[nextClassId] || !isClassAllowed(nextClassId)) return (currentClassId && isClassAllowed(currentClassId)) ? currentClassId : null;
            return nextClassId;
        };
        const getActiveClsObj = () => {
            if (!isClassesEnabled() || !rt.activeClassId || !isClassAllowed(rt.activeClassId)) return null;
            return CLASS_BY_ID[rt.activeClassId] || null;
        };
        const isGojoActive = () => !!(getActiveClsObj() && rt.activeClassId === "gojo");
        const isSaitamaActive = () => !!(getActiveClsObj() && rt.activeClassId === "saitama");
        const isHakariActive = () => !!(getActiveClsObj() && rt.activeClassId === "hakari");
        const isMagnusActive = () => !!(getActiveClsObj() && rt.activeClassId === "magnus");
        const isTankActive = () => !!(getActiveClsObj() && rt.activeClassId === "tank");
        const isJaydenActive = () => !!(getActiveClsObj() && rt.activeClassId === "jayden");
        const isGokuActive = () => !!(getActiveClsObj() && rt.activeClassId === "goku");
        const isTankTransformed = () => !!(rt.tank.transformT >= 0.5);
        const getGokuTierObj = (tierIdx = null) => {
            const tiers = GOKU_CONFIG.kiAscension.tiers;
            const idx = Math.max(0, Math.min(tiers.length - 1, tierIdx == null ? (rt.goku ? rt.goku.tier : 0) : tierIdx));
            return tiers[idx] || tiers[0];
        };
        const resolveGokuTierFromMeter = (meterVal) => {
            const tiers = GOKU_CONFIG.kiAscension.tiers;
            const mv = Math.max(0, Math.min(1, Number(meterVal) || 0));
            let res = 0;
            for (let i = 0; i < tiers.length; i++) {
                if (mv + 1e-6 >= tiers[i].minMeter) res = i;
            }
            return res;
        };
        const getClassDifficultyForId = (id) => {
            if (id === "gojo") return { spawn: GOJO_CONFIG.shiftedBalance.spawnMult, damage: GOJO_CONFIG.shiftedBalance.enemyDamageMult };
            if (id === "saitama") return { spawn: SAITAMA_CONFIG.tooStrong.spawnMult, damage: SAITAMA_CONFIG.tooStrong.enemyDamageMult };
            if (id === "hakari") return { spawn: HAKARI_CONFIG.difficulty.spawnMult, damage: HAKARI_CONFIG.difficulty.enemyDamageMult };
            if (id === "magnus") return { spawn: MAGNUS_CONFIG.difficulty.spawnMult, damage: MAGNUS_CONFIG.difficulty.enemyDamageMult };
            if (id === "tank") return { spawn: TANK_CONFIG.difficulty.spawnMult, damage: TANK_CONFIG.difficulty.enemyDamageMult };
            if (id === "jayden") return { spawn: JAYDEN_CONFIG.imNotPlayingChess.spawnMult, damage: JAYDEN_CONFIG.imNotPlayingChess.enemyDamageMult };
            if (id === "goku") return { spawn: GOKU_CONFIG.martialArtist.spawnMult, damage: GOKU_CONFIG.martialArtist.enemyDamageMult };
            return { spawn: 1, damage: 1 };
        };
        const getCombinedDifficultyScale = () => {
            const loc = getClassDifficultyForId(getActiveClsObj() ? rt.activeClassId : null);
            let spawn = loc.spawn;
            let damage = loc.damage;
            if (typeof window !== "undefined" && window.ngonMP && window.ngonMP.S && window.ngonMP.S.inGame && !window.ngonMP.S.solo && typeof window.ngonMP.getPeers === "function") {
                for (const p of window.ngonMP.getPeers()) {
                    const pid = (p && p.modState && p.modState.modmenu && p.modState.modmenu.cs) || (p && p.classSkinId) || null;
                    const ps = getClassDifficultyForId(pid);
                    if (ps.spawn > spawn) spawn = ps.spawn;
                    if (ps.damage > damage) damage = ps.damage;
                }
            }
            return { spawn, damage };
        };
        const isShiftedBalanceActive = () => getCombinedDifficultyScale().spawn > 1 || getCombinedDifficultyScale().damage > 1;
        const isExperimentMode = () => !!(typeof build !== "undefined" && (build.isExperimentSelection || build.isExperimentRun));
        const hasClassEquipment = (classId) => {
            const fIdx = FIELD_BY_CLASS[classId];
            if (typeof m !== "undefined" && fIdx != null && m.fieldMode === fIdx) return true;
            const cfg = CLASS_WEAPON_CONFIG[classId];
            if (cfg && typeof b !== "undefined" && Array.isArray(b.guns) && Array.isArray(b.inventory)) {
                const allNames = new Set([...(cfg.start || []), ...(cfg.orbs || [])]);
                for (let i = 0; i < b.inventory.length; i++) {
                    const g = b.guns[b.inventory[i]];
                    if (g && allNames.has(String(g.name || "").toLowerCase())) return true;
                }
            }
            return false;
        };
        const hasGojoEquipment = () => hasClassEquipment("gojo");
        const hasGojoRuntime = () => isGojoActive() || (isExperimentMode() && hasGojoEquipment());
        const hasClassRuntime = (id) => {
            const act = getActiveClsObj() ? rt.activeClassId === id : false;
            return act || (isExperimentMode() && hasClassEquipment(id));
        };
        const isGojoWeaponName = (name) => GOJO_WEAPON_SET.has(String(name || "").toLowerCase());
        const isClassWeaponName = (name) => ALL_CLASS_WEAPON_SET.has(String(name || "").toLowerCase());
        const isClassAbilityWeapon = (gun) => !!(gun && (gun.isGojoAbility || gun.classAbilityId || isClassWeaponName(gun.name)));
        const ownsGojoInfinity = () => !!(typeof m !== "undefined" && m.fieldMode === 19);
        const ownsClassField = (id) => !!(typeof m !== "undefined" && FIELD_BY_CLASS[id] != null && m.fieldMode === FIELD_BY_CLASS[id]);
        const isClassExclusiveOrbClass = (id = null) => {
            const cid = id || (getActiveClsObj() ? rt.activeClassId : null);
            if (!cid) return false;
            const cfg = CLASS_WEAPON_CONFIG[cid];
            if (!cfg) return false;
            if (cfg.mode === "exclusive") return true;
            if (cfg.mode === "tank_dynamic") return isTankTransformed();
            return false;
        };
        const isAbilitiesFirstClass = (id = null) => {
            const cid = id || (getActiveClsObj() ? rt.activeClassId : null);
            if (!cid) return false;
            const cfg = CLASS_WEAPON_CONFIG[cid];
            if (!cfg) return false;
            if (cfg.mode === "abilities_first") return true;
            if (cfg.mode === "tank_dynamic") return !isTankTransformed();
            return false;
        };
        const isClassWeaponUnlockedFor = (cid, name) => {
            const key = String(name || "").toLowerCase();
            if (cid === "gojo") {
                const g = rt.gojo;
                if (key === "reversal red") return !!g.unlocks.red;
                if (key === "blue") return !!g.unlocks.blue;
                if (key === "hollow purple") return !!(g.unlocks.purple && ownsGojoInfinity() && g.unlocks.red && g.unlocks.blue);
                if (key === "unlimited void") return !!(g.unlocks.domain && g.unlocks.purple && ownsGojoInfinity() && g.unlocks.red && g.unlocks.blue);
                return false;
            }
            const sub = rt[cid];
            if (!sub || !sub.unlocks || !(key in sub.unlocks)) return false;
            if (cid === "saitama") {
                if (key === "serious punch") return !!(sub.unlocks[key] && sub.unlocks["normal punch"] && sub.unlocks["consecutive normal punches"] && ownsClassField("saitama"));
                if (key === "serious sneeze") return !!(sub.unlocks[key] && isClassWeaponUnlockedFor("saitama", "serious punch"));
            } else if (cid === "hakari") {
                if (key === "riichi reach") return !!(sub.unlocks[key] && sub.unlocks["pachinko ball"] && sub.unlocks["slot spin"] && ownsClassField("hakari"));
                if (key === "idle death gamble") return !!(sub.unlocks[key] && isClassWeaponUnlockedFor("hakari", "riichi reach"));
            } else if (cid === "magnus") {
                if (key === "checkmate") return !!(sub.unlocks[key] && sub.unlocks["knight's gambit"] && sub.unlocks["bishop's diagonal"] && sub.unlocks["rook's castle"] && ownsClassField("magnus"));
                if (key === "baby magnus gambit") return !!(sub.unlocks[key] && isClassWeaponUnlockedFor("magnus", "checkmate"));
            } else if (cid === "tank") {
                if (key === "barrage") return !!(sub.unlocks[key] && sub.unlocks["cannon"] && sub.unlocks["treads"] && ownsClassField("tank"));
                if (key === "siege mode") return !!(sub.unlocks[key] && isClassWeaponUnlockedFor("tank", "barrage"));
            } else if (cid === "jayden") {
                if (key === "stalemate") return !!(sub.unlocks[key] && sub.unlocks["stop distracting me!"] && sub.unlocks["you should watch the sindarov vs gukesh game!"] && ownsClassField("jayden"));
                if (key === "free will is a illusion") return !!(sub.unlocks[key] && isClassWeaponUnlockedFor("jayden", "stalemate"));
                if (key === "i hate chess") return !!(sub.unlocks[key] && isClassWeaponUnlockedFor("jayden", "free will is a illusion"));
            } else if (cid === "goku") {
                if (key === "kamehameha") return !!(sub.unlocks[key] && sub.unlocks["ki blast"]);
                if (key === "instant transmission") return !!(sub.unlocks[key] && isClassWeaponUnlockedFor("goku", "kamehameha"));
                if (key === "spirit bomb") return !!(sub.unlocks[key] && isClassWeaponUnlockedFor("goku", "instant transmission") && (ownsClassField("goku") || isGokuActive()));
            }
            return !!sub.unlocks[key];
        };
        const isGojoWeaponUnlocked = (name) => {
            if (!isGojoActive()) return false;
            if (isExperimentMode() && typeof b !== "undefined" && Array.isArray(b.guns)) {
                const key = String(name || "").toLowerCase();
                return b.guns.some((x) => x && x.name === key && x.have);
            }
            return isClassWeaponUnlockedFor("gojo", name);
        };
        const getClassIdForWeapon = (key) => {
            if (GOJO_WEAPON_SET.has(key)) return "gojo";
            for (const [cid, cfg] of Object.entries(CLASS_WEAPON_CONFIG)) {
                const allW = [...(cfg.start || []), ...(cfg.orbs || [])];
                if (allW.includes(key)) return cid;
            }
            return null;
        };
        const unlockClassExperimentWeapon = (name) => {
            if (!isExperimentMode() || typeof b === "undefined" || !Array.isArray(b.guns)) return false;
            const key = String(name || "").toLowerCase();
            const ownerCid = getClassIdForWeapon(key);
            if (ownerCid && !isClassModEnabled(ownerCid)) return false;
            if (GOJO_WEAPON_SET.has(key)) {
                const g = rt.gojo;
                if (key === "reversal red") g.unlocks.red = true;
                else if (key === "blue") g.unlocks.blue = true;
                else if (key === "hollow purple") g.unlocks.purple = true;
                else if (key === "unlimited void") g.unlocks.domain = true;
            } else {
                for (const [cid, cfg] of Object.entries(CLASS_WEAPON_CONFIG)) {
                    const allW = [...(cfg.start || []), ...(cfg.orbs || [])];
                    if (allW.includes(key) && rt[cid] && rt[cid].unlocks) {
                        rt[cid].unlocks[key] = true;
                    }
                }
            }
            const idx = b.guns.findIndex((x) => x && x.name === key);
            if (idx >= 0) {
                b.guns[idx].have = true;
                if (Array.isArray(b.inventory) && !b.inventory.includes(idx)) {
                    b.inventory.push(idx);
                    if (b.activeGun === null || b.activeGun === undefined) {
                        b.inventoryGun = 0;
                        b.activeGun = idx;
                    }
                }
                if (typeof simulation !== "undefined") {
                    simulation.makeGunHUD?.();
                    simulation.switchGun?.();
                }
                return true;
            }
            return false;
        };
        const unlockGojoExperimentWeapon = (name) => unlockClassExperimentWeapon(name);
        const hasClassAbilityAccess = (name) => {
            const key = String(name || "").toLowerCase();
            const ownerCid = getClassIdForWeapon(key);
            if (ownerCid && !isClassModEnabled(ownerCid)) return false;
            const cid = getActiveClsObj() ? rt.activeClassId : null;
            if (cid && isClassWeaponUnlockedFor(cid, key)) return true;
            if (isExperimentMode() && typeof b !== "undefined" && Array.isArray(b.guns)) {
                return b.guns.some((g) => g && g.name === key && g.have);
            }
            return false;
        };
        const hasGojoAbilityAccess = (name) => {
            if (!isClassModEnabled("gojo")) return false;
            if (isGojoActive()) return isGojoWeaponUnlocked(name);
            if (isExperimentMode() && typeof b !== "undefined" && Array.isArray(b.guns)) {
                const key = String(name || "").toLowerCase();
                return b.guns.some((g) => g && g.name === key && g.have);
            }
            return false;
        };
        const getClassOrbNextUnlockName = (cid = null) => {
            const targetId = cid || (getActiveClsObj() ? rt.activeClassId : null);
            if (!targetId) return null;
            if (targetId === "gojo") {
                const g = rt.gojo;
                if (!g.unlocks.red) return "reversal red";
                if (!g.unlocks.blue) return "blue";
                if (!g.unlocks.purple) return (ownsGojoInfinity() && g.unlocks.red && g.unlocks.blue) ? "hollow purple" : null;
                if (!g.unlocks.domain) return (ownsGojoInfinity() && g.unlocks.red && g.unlocks.blue && g.unlocks.purple) ? "unlimited void" : null;
                return null;
            }
            const cfg = CLASS_WEAPON_CONFIG[targetId];
            const sub = rt[targetId];
            if (!cfg || !sub || !sub.unlocks) return null;
            for (const wName of cfg.orbs) {
                if (!sub.unlocks[wName]) {
                    if (wName === "serious punch" && (!ownsClassField("saitama") || !sub.unlocks["normal punch"] || !sub.unlocks["consecutive normal punches"])) return null;
                    if (wName === "serious sneeze" && !isClassWeaponUnlockedFor("saitama", "serious punch")) return null;
                    if (wName === "riichi reach" && (!ownsClassField("hakari") || !sub.unlocks["pachinko ball"] || !sub.unlocks["slot spin"])) return null;
                    if (wName === "idle death gamble" && !isClassWeaponUnlockedFor("hakari", "riichi reach")) return null;
                    if (wName === "checkmate" && (!ownsClassField("magnus") || !sub.unlocks["knight's gambit"] || !sub.unlocks["bishop's diagonal"] || !sub.unlocks["rook's castle"])) return null;
                    if (wName === "baby magnus gambit" && !isClassWeaponUnlockedFor("magnus", "checkmate")) return null;
                    if (wName === "barrage" && (!ownsClassField("tank") || !sub.unlocks["cannon"] || !sub.unlocks["treads"])) return null;
                    if (wName === "siege mode" && !isClassWeaponUnlockedFor("tank", "barrage")) return null;
                    if (wName === "stalemate" && (!ownsClassField("jayden") || !sub.unlocks["stop distracting me!"] || !sub.unlocks["you should watch the sindarov vs gukesh game!"])) return null;
                    if (wName === "free will is a illusion" && !isClassWeaponUnlockedFor("jayden", "stalemate")) return null;
                    if (wName === "i hate chess" && !isClassWeaponUnlockedFor("jayden", "free will is a illusion")) return null;
                    if (wName === "kamehameha" && !sub.unlocks["ki blast"]) return null;
                    if (wName === "instant transmission" && !isClassWeaponUnlockedFor("goku", "kamehameha")) return null;
                    if (wName === "spirit bomb" && (!isClassWeaponUnlockedFor("goku", "instant transmission") || (!ownsClassField("goku") && !isGokuActive()))) return null;
                    return wName;
                }
            }
            return null;
        };
        const getGojoNextUnlockName = () => (isGojoActive() ? getClassOrbNextUnlockName("gojo") : null);
        const shouldOfferStandardWeapons = () => {
            const cid = getActiveClsObj() ? rt.activeClassId : null;
            if (!cid) return true;
            if (isClassExclusiveOrbClass(cid)) return false;
            if (isAbilitiesFirstClass(cid)) return !getClassOrbNextUnlockName(cid);
            return true;
        };
        const syncClassLoadout = (clearOthers = true) => {
            if (typeof b === "undefined" || !Array.isArray(b.guns)) return;
            const cid = getActiveClsObj() ? rt.activeClassId : null;
            const cfg = cid ? CLASS_WEAPON_CONFIG[cid] : null;
            if (!cid || !cfg) {
                if (isExperimentMode()) return;
                let changed = false;
                for (let i = 0; i < b.guns.length; i++) {
                    const g = b.guns[i];
                    if (g && isClassAbilityWeapon(g) && !g.isCursedTechnique && g.have) {
                        g.have = false;
                        g.onClear?.({ refund: false });
                        if (Array.isArray(b.inventory)) {
                            const pos = b.inventory.indexOf(i);
                            if (pos >= 0) b.inventory.splice(pos, 1);
                        }
                        if (b.activeGun === i) b.activeGun = null;
                        changed = true;
                    }
                }
                if (changed && Array.isArray(b.inventory)) {
                    b.inventoryGun = 0;
                    b.activeGun = b.inventory.length ? b.inventory[0] : null;
                    if (typeof simulation !== "undefined") {
                        simulation.makeGunHUD?.();
                        simulation.switchGun?.();
                    }
                }
                return;
            }
            const exclusive = isClassExclusiveOrbClass(cid);
            const allowedNames = new Set([...(cfg.start || []), ...(cfg.orbs || [])]);
            const nextInv = [];
            for (let i = 0; i < b.guns.length; i++) {
                const g = b.guns[i];
                if (!g) continue;
                const gName = String(g.name || "").toLowerCase();
                const belongsToClass = allowedNames.has(gName);
                const isOtherClassWeapon = isClassWeaponName(gName) && !belongsToClass;
                if (belongsToClass) {
                    const unlocked = isClassWeaponUnlockedFor(cid, gName);
                    g.have = unlocked;
                    if (unlocked) nextInv.push(i);
                    else g.onClear?.({ refund: false });
                } else if (isOtherClassWeapon) {
                    if (g.have) g.onClear?.({ refund: false });
                    g.have = false;
                } else if (cid === "gojo" && g.isCursedTechnique && g.have) {
                    nextInv.push(i);
                } else if (exclusive && clearOthers) {
                    if (g.have) g.onClear?.({ refund: false });
                    g.have = false;
                    if (g.ammo !== Infinity) g.ammo = 0;
                } else if (!exclusive && g.have) {
                    nextInv.push(i);
                }
            }
            const maxW = b.MAX_WEAPONS || 6;
            if (nextInv.length > maxW) nextInv.length = maxW;
            b.inventory = nextInv;
            if (!nextInv.includes(b.activeGun)) {
                b.inventoryGun = 0;
                b.activeGun = nextInv.length ? nextInv[0] : null;
            } else {
                b.inventoryGun = nextInv.indexOf(b.activeGun);
            }
            if (typeof simulation !== "undefined") {
                simulation.makeGunHUD?.();
                simulation.switchGun?.();
                simulation.boldActiveGunHUD?.();
            }
        };
        const syncGojoLoadout = (clearOthers = true) => syncClassLoadout(clearOthers);
        const unlockNextClassWeapon = (specificName = null) => {
            const cid = getActiveClsObj() ? rt.activeClassId : null;
            if (!cid) return null;
            const next = getClassOrbNextUnlockName(cid);
            if (!next) return null;
            if (specificName && String(specificName).toLowerCase() !== next) return null;
            if (cid === "gojo") {
                const g = rt.gojo;
                if (next === "reversal red") g.unlocks.red = true;
                else if (next === "blue") g.unlocks.blue = true;
                else if (next === "hollow purple") g.unlocks.purple = true;
                else if (next === "unlimited void") g.unlocks.domain = true;
            } else if (rt[cid] && rt[cid].unlocks) {
                rt[cid].unlocks[next] = true;
            }
            syncClassLoadout(cid !== "tank" && isClassExclusiveOrbClass(cid));
            return next;
        };
        const unlockNextGojoWeapon = (specificName = null) => (isGojoActive() ? unlockNextClassWeapon(specificName) : null);
        const cancelGojoState = ({ resetCooldowns = false, resetUnlocks = false } = {}) => {
            const g = rt.gojo;
            g.redCharging = false;
            g.redCharge = 0;
            g.redRecoilT = 0;
            g.blueChanneling = false;
            g.blueHold = 0;
            g.blueThrustT = 0;
            g.purpleCharging = false;
            g.purpleCharge = 0;
            g.purpleFlashT = 0;
            g.purpleLowerT = 0;
            g.domainStartupT = 0;
            g.domainActiveT = 0;
            g.domainFadeT = 0;
            g.domainDotTick = 0;
            g.infinityActive = false;
            g.infinityHeld = false;
            g.infinityPrevFieldInput = false;
            g.infinityExpandT = 0;
            g.infinityRipples.length = 0;
            g.pose = null;
            g.poseTimer = 0;
            g.levitateOffsetY = 0;
            g.shakeT = 0;
            g.shakeMag = 0;
            g.blueTipPos = null;
            g.redTipPos = null;
            g.purpleTipPos = null;
            rt.cursedPose.type = null;
            rt.cursedPose.timer = 0;
            rt.cursedPose.anchors = null;
            rt.cursedParticles.length = 0;
            if (resetCooldowns) {
                g.infinityHits = GOJO_CONFIG.infinity.maxHits;
                g.infinityCd = 0;
                g.redCd = 0;
                g.blueCd = 0;
                g.purpleCd = 0;
                g.domainCd = 0;
            }
            if (resetUnlocks) {
                g.unlocks = { red: false, blue: false, purple: false, domain: false };
            }
            if (typeof b !== "undefined" && Array.isArray(b.guns)) {
                for (let i = 0; i < b.guns.length; i++) {
                    const gun = b.guns[i];
                    if (gun && (isClassAbilityWeapon(gun) || gun.isCursedTechnique)) gun.onClear?.({ refund: false });
                }
            }
            if (typeof window !== "undefined" && window.ngonSwapModal && typeof window.ngonSwapModal.close === "function" && isClassExclusiveOrbClass()) {
                window.ngonSwapModal.close();
            }
        };
        const cancelClassStates = ({ resetCooldowns = false, resetUnlocks = false } = {}) => {
            cancelGojoState({ resetCooldowns, resetUnlocks });
            const sa = rt.saitama;
            sa.punchWindupT = 0;
            sa.punchStrikeT = 0;
            sa.consecutiveActive = false;
            sa.seriousWindupT = 0;
            sa.seriousDimT = 0;
            sa.seriousBeam = null;
            sa.sneezeWindupT = 0;
            sa.sneezeRingT = 0;
            sa.sneezeTextT = 0;
            sa.afterimages.length = 0;
            if (resetCooldowns) {
                sa.dodgeHits = SAITAMA_CONFIG.casualDodge.maxHits;
                sa.dodgeCd = 0;
                sa.manualCd = 0;
                sa.punchCd = 0;
                sa.seriousCd = 0;
                sa.sneezeCd = 0;
            }
            if (resetUnlocks) {
                sa.unlocks = makeDefaultSaitamaState().unlocks;
            }

            const hk = rt.hakari;
            hk.shutterActive = false;
            hk.shutterHeld = false;
            hk.slotSpinT = 0;
            hk.slotBannerT = 0;
            hk.domainActiveT = 0;
            hk.domainSpinT = 0;
            if (resetCooldowns) {
                hk.luck = 0;
                hk.shutterHits = HAKARI_CONFIG.shutterGate.maxHits;
                hk.shutterCd = 0;
                hk.ballCd = 0;
                hk.slotCd = 0;
                hk.slotBuffT = 0;
                hk.reachCd = 0;
                hk.reachT = 0;
                hk.domainCd = 0;
                hk.jackpotT = 0;
                hk.jackpotFailDrainT = 0;
            }
            if (resetUnlocks) {
                hk.unlocks = makeDefaultHakariState().unlocks;
            }

            rt.ultimateCallout.t = 0;
            rt.ultimateCallout.text = "";

            const mg = rt.magnus;
            mg.checkmateWindupT = 0;
            mg.checkmateOverlayT = 0;
            mg.checkmateTopple = null;
            mg.checkmateMarkMob = null;
            mg.babyAscentT = 0;
            mg.babySlamRingT = 0;
            mg.babySlamPos = null;
            mg.babyCompanion = null;
            mg.stumbleT = 0;
            mg.gambitBannerT = 0;
            if (resetCooldowns) {
                mg.knightCd = 0;
                mg.babyCd = 0;
                mg.bishopCd = 0;
                mg.rookCd = 0;
                mg.checkmateCd = 0;
                mg.zoneBoostT = 0;
                mg.markedMob = null;
            }
            if (resetUnlocks) {
                mg.unlocks = makeDefaultMagnusState().unlocks;
            }

            const tk = rt.tank;
            tk.treadsDashT = 0;
            tk.barrageT = 0;
            tk.siegeT = 0;
            if (resetCooldowns) {
                tk.transformGoal = 0;
                tk.transformT = 0;
                tk.cannonCd = 0;
                tk.treadsCd = 0;
                tk.barrageCd = 0;
                tk.siegeCd = 0;
            }
            if (resetUnlocks) {
                tk.unlocks = makeDefaultTankState().unlocks;
            }

            const jd = rt.jayden;
            jd.distractT = 0;
            jd.stalemateT = 0;
            jd.drawBannerT = 0;
            jd.hateWindupT = 0;
            jd.hateHordeT = 0;
            jd.hatePoseT = 0;
            jd.hateBackdropPos = null;
            jd.laptopT = 0;
            jd.laptopPos = null;
            jd.freeWillBeamT = 0;
            jd.freeWillBeamPos = null;
            if (resetCooldowns) {
                jd.laserActive = false;
                jd.laserPrevInput = false;
                jd.laserGateT = 0;
                jd.memeFlashT = 0;
                jd.blobCd = 0;
                jd.laptopCd = 0;
                jd.stalemateCd = 0;
                jd.freeWillCd = 0;
                jd.freeWillSurgeCd = 0;
                jd.hateCd = 0;
            }
            if (resetUnlocks) {
                jd.unlocks = makeDefaultJaydenState().unlocks;
            }

            const gk = rt.goku;
            gk.channeling = false;
            gk.kameCharging = false;
            gk.kameCharge = 0;
            gk.kameBeamT = 0;
            gk.spiritCharging = false;
            gk.spiritCharge = 0;
            gk.spiritInvestedEnergy = 0;
            gk.spiritOrbPos = null;
            gk.empoweredT = 0;
            gk.auraShockT = 0;
            gk.afterimages.length = 0;
            if (resetCooldowns) {
                gk.meter = 0;
                gk.tier = 0;
                gk.stepDownCd = 0;
                gk.gateWarnCd = 0;
                gk.uiDodgeCd = 0;
                gk.blastCd = 0;
                gk.volleyCd = 0;
                gk.kameCd = 0;
                gk.kameWarpCd = 0;
                gk.itCd = 0;
                gk.itDecoyCd = 0;
                gk.spiritCd = 0;
                gk.spiritHurlCd = 0;
            }
            if (resetUnlocks) {
                gk.unlocks = makeDefaultGokuState().unlocks;
            }
        };
        const triggerUltimateCallout = (text, opts = {}) => {
            const dur = Math.max(24, Math.min(180, Math.round(opts.durationFrames || 54)));
            rt.ultimateCallout.text = String(text || "").toUpperCase();
            rt.ultimateCallout.sub = opts.sub ? String(opts.sub) : "";
            rt.ultimateCallout.color = opts.color || "#facc15";
            rt.ultimateCallout.t = dur;
            rt.ultimateCallout.maxT = dur;
        };
        const isMovementLocked = () => {
            if (hasGojoRuntime()) {
                const g = rt.gojo;
                if (g.redCharging || g.blueChanneling || g.purpleCharging || g.domainStartupT > 0) return true;
            }
            if (hasClassRuntime("saitama")) {
                const s = rt.saitama;
                if (s.consecutiveActive || s.seriousWindupT > 0 || s.sneezeWindupT > 0) return true;
            }
            if (hasClassRuntime("tank")) {
                const t = rt.tank;
                if (t.barrageT > 0 || t.siegeT > 0) return true;
            }
            if (hasClassRuntime("magnus")) {
                const mg = rt.magnus;
                if (mg.checkmateWindupT > 0 || mg.stumbleT > 0) return true;
            }
            if (hasClassRuntime("jayden")) {
                const jd = rt.jayden;
                if (jd.hateWindupT > 0 || jd.hatePoseT > 0) return true;
            }
            if (hasClassRuntime("goku")) {
                const gk = rt.goku;
                if (gk.kameBeamT > 0) return true;
            }
            return false;
        };
        const isUnlimitedVoidActive = () => {
            return !!(hasGojoRuntime() && rt.gojo.domainActiveT > 0);
        };
        const tryBlockWithInfinity = (source = null) => {
            if (!hasGojoRuntime() && !ownsGojoInfinity()) return false;
            const g = rt.gojo;
            if (!g.infinityActive || g.infinityCd > 0 || g.infinityHits <= 0) return false;
            const cyc = (typeof simulation !== "undefined" ? simulation.cycle : 0) | 0;
            const srcObj = source && typeof source === "object" ? source : null;
            const prevHit = srcObj ? (g.infinityHitStamp.get(srcObj) || -999) : -999;
            if (srcObj && cyc - prevHit < GOJO_CONFIG.infinity.blockDebounceFrames) {
                return true; // still blocked at the barrier without double-spending hits
            }
            if (srcObj) g.infinityHitStamp.set(srcObj, cyc);
            g.infinityHits = Math.max(0, g.infinityHits - 1);
            let ang = 0;
            if (srcObj && srcObj.position && typeof m !== "undefined" && m.pos) {
                ang = Math.atan2(srcObj.position.y - m.pos.y, srcObj.position.x - m.pos.x);
            } else {
                ang = (typeof m !== "undefined" ? m.angle : 0) || 0;
            }
            g.infinityRipples.push({
                angle: ang,
                t: GOJO_CONFIG.infinity.rippleDuration,
                maxT: GOJO_CONFIG.infinity.rippleDuration,
            });
            if (typeof m !== "undefined" && m.pos) {
                flash(m.pos.x + Math.cos(ang) * GOJO_CONFIG.infinity.radius * 0.85, m.pos.y + Math.sin(ang) * GOJO_CONFIG.infinity.radius * 0.85, 36, "rgba(186, 230, 253, 0.72)", 8);
            }
            if (g.infinityHits <= 0) {
                g.infinityActive = false;
                g.infinityHeld = false;
                g.infinityCd = GOJO_CONFIG.infinity.cooldownFrames;
                if (typeof m !== "undefined" && m.pos) {
                    floatingLabel({ x: m.pos.x, y: m.pos.y - 42 }, "INFINITY BREAK", "rgba(125, 211, 252,", 20);
                }
            }
            return true;
        };
        const stepInfinityField = (held) => {
            if (!hasGojoRuntime() && !ownsGojoInfinity()) return false;
            const g = rt.gojo;
            g.infinityHeld = !!held;
            if (!held || g.infinityCd > 0 || g.infinityHits <= 0 || typeof m === "undefined" || m.energy <= 0.004) {
                g.infinityActive = false;
                g.infinityHeld = false;
                g.infinityExpandT = Math.max(0, g.infinityExpandT - 2);
                return false;
            }
            if (!g.infinityActive) {
                g.infinityActive = true;
                g.infinityExpandT = 0;
                if (!g.pose || g.pose === "infinity_raise") {
                    g.pose = "infinity_raise";
                    g.poseTimer = GOJO_CONFIG.infinity.activationAnimFrames;
                    g.poseAngle = m.angle || 0;
                }
            }
            g.infinityExpandT = Math.min(GOJO_CONFIG.infinity.activationAnimFrames, g.infinityExpandT + 1);
            m.energy = Math.max(0, m.energy - GOJO_CONFIG.infinity.energyPerFrame);
            if (m.energy <= 0.001) {
                g.infinityActive = false;
                g.infinityHeld = false;
                return false;
            }
            const frac = g.infinityExpandT / Math.max(1, GOJO_CONFIG.infinity.activationAnimFrames);
            const R = (34 + (GOJO_CONFIG.infinity.radius - 34) * frac) * (typeof tech !== "undefined" ? (tech.fieldRange || 1) : 1);
            if (typeof mob !== "undefined" && Array.isArray(mob) && typeof m.pos === "object") {
                for (let i = 0; i < mob.length; i++) {
                    const mb = mob[i];
                    if (!mb || !mb.alive || !mb.position) continue;
                    const dx = mb.position.x - m.pos.x;
                    const dy = mb.position.y - m.pos.y;
                    const d = Math.hypot(dx, dy) || 0.001;
                    const mbr = mb.radius || (mb.isMobBullet ? 8 : 20);
                    const edge = R + mbr;
                    if (d < edge + 8) {
                        const nx = dx / d;
                        const ny = dy / d;
                        const damp = GOJO_CONFIG.infinity.stallDamping;
                        if (mb.velocity && typeof Matter !== "undefined" && Matter.Body) {
                            // Slow down sharply & stall any inward radial motion at barrier edge
                            const vx = mb.velocity.x * damp;
                            const vy = mb.velocity.y * damp;
                            const vn = vx * nx + vy * ny;
                            const pushOut = vn < 0 ? -vn + 0.35 : 0;
                            Matter.Body.setVelocity(mb, {
                                x: vx + nx * pushOut,
                                y: vy + ny * pushOut,
                            });
                            if (d < edge && !mb.isStatic) {
                                if (Array.isArray(mb.parts) && Array.isArray(mb.vertices)) {
                                    Matter.Body.setPosition(mb, {
                                        x: m.pos.x + nx * (edge + 2),
                                        y: m.pos.y + ny * (edge + 2),
                                    });
                                } else {
                                    mb.position.x = m.pos.x + nx * (edge + 2);
                                    mb.position.y = m.pos.y + ny * (edge + 2);
                                }
                            }
                        }
                        tryBlockWithInfinity(mb);
                    }
                }
            }
            if (typeof mobs !== "undefined" && Array.isArray(mobs._mimicShots) && typeof m.pos === "object") {
                for (let i = mobs._mimicShots.length - 1; i >= 0; i--) {
                    const ms = mobs._mimicShots[i];
                    if (!ms) continue;
                    const dx = ms.x - m.pos.x;
                    const dy = ms.y - m.pos.y;
                    const d = Math.hypot(dx, dy) || 0.001;
                    const edge = R + (ms.r || 6);
                    if (d < edge + 6) {
                        const nx = dx / d;
                        const ny = dy / d;
                        ms.vx *= 0.08;
                        ms.vy *= 0.08;
                        if (d < edge) {
                            ms.x = m.pos.x + nx * (edge + 2);
                            ms.y = m.pos.y + ny * (edge + 2);
                        }
                        tryBlockWithInfinity(ms);
                    }
                }
            }
            return true;
        };
        const getGojoHudState = () => {
            const active = hasGojoRuntime();
            if (!active) return { active: false };
            const g = rt.gojo;
            const infMax = GOJO_CONFIG.infinity.cooldownFrames;
            const pMax = GOJO_CONFIG.purple.cooldownFrames;
            const dMax = GOJO_CONFIG.domain.cooldownFrames;
            return {
                active: true,
                infinity: ownsGojoInfinity() ? {
                    active: !!g.infinityActive,
                    hitsRemaining: g.infinityHits,
                    maxHits: GOJO_CONFIG.infinity.maxHits,
                    cdFrames: g.infinityCd,
                    cdMax: infMax,
                    cdRatio: g.infinityCd > 0 ? Math.min(1, g.infinityCd / Math.max(1, infMax)) : 0,
                    cdSec: g.infinityCd / 60,
                } : null,
                weapons: {
                    "reversal red": {
                        cdFrames: g.redCd,
                        cdMax: GOJO_CONFIG.red.cooldownFrames,
                        cdRatio: g.redCd > 0 ? Math.min(1, g.redCd / Math.max(1, GOJO_CONFIG.red.cooldownFrames)) : 0,
                        cdSec: g.redCd / 60,
                        chargeRatio: g.redCharging ? Math.min(1, g.redCharge / Math.max(1, GOJO_CONFIG.red.fullChargeFrames)) : 0,
                        chargeColor: "#ef4444",
                    },
                    "blue": {
                        cdFrames: g.blueCd,
                        cdMax: GOJO_CONFIG.blue.cooldownFrames,
                        cdRatio: g.blueCd > 0 ? Math.min(1, g.blueCd / Math.max(1, GOJO_CONFIG.blue.cooldownFrames)) : 0,
                        cdSec: g.blueCd / 60,
                        chargeRatio: g.blueChanneling ? Math.min(1, g.blueHold / Math.max(1, GOJO_CONFIG.blue.maxChannelFrames)) : 0,
                        chargeColor: "#38bdf8",
                    },
                    "hollow purple": {
                        cdFrames: g.purpleCd,
                        cdMax: pMax,
                        cdRatio: g.purpleCd > 0 ? Math.min(1, g.purpleCd / Math.max(1, pMax)) : 0,
                        cdSec: g.purpleCd / 60,
                        chargeRatio: g.purpleCharging ? Math.min(1, g.purpleCharge / Math.max(1, GOJO_CONFIG.purple.chargeFrames)) : 0,
                        chargeColor: "#a855f7",
                    },
                    "unlimited void": {
                        cdFrames: g.domainCd,
                        cdMax: dMax,
                        cdRatio: g.domainCd > 0 ? Math.min(1, g.domainCd / Math.max(1, dMax)) : 0,
                        cdSec: g.domainCd / 60,
                        chargeRatio: g.domainStartupT > 0 ? Math.min(1, 1 - g.domainStartupT / Math.max(1, GOJO_CONFIG.domain.startupFrames)) : 0,
                        chargeColor: "#818cf8",
                    },
                },
            };
        };
        const updateGojoCooldownHud = () => {
            if (typeof document === "undefined") return;
            const hud = getGojoHudState();
            if (!hud.active) return;
            const overhaulOn = !!(typeof window !== "undefined" && window.ngonUI && typeof window.ngonUI.isEnabled === "function" && window.ngonUI.isEnabled());
            if (overhaulOn) return;
            const fieldEl = document.getElementById("field");
            if (fieldEl && typeof m !== "undefined" && m.fieldUpgrades && m.fieldUpgrades[m.fieldMode]) {
                const inf = hud.infinity;
                const fName = m.fieldUpgrades[m.fieldMode].name || "infinity";
                const wantField = (m.fieldMode === 19 && inf)
                    ? (inf.cdFrames > 0 ? `${fName} (${inf.cdSec.toFixed(1)}s)` : `${fName} [${inf.hitsRemaining}/${inf.maxHits}]`)
                    : fName;
                if (fieldEl.textContent !== wantField) fieldEl.textContent = wantField;
            }
            if (typeof b !== "undefined" && Array.isArray(b.inventory) && Array.isArray(b.guns)) {
                for (let i = 0; i < b.inventory.length; i++) {
                    const idx = b.inventory[i];
                    const gun = b.guns[idx];
                    const el = document.getElementById(String(idx));
                    if (!gun || !el) continue;
                    const ws = hud.weapons[gun.name];
                    let txt = `${gun.name} - ${gun.ammo}`;
                    if (ws) {
                        if (ws.cdFrames > 0) txt += ` (${ws.cdSec.toFixed(1)}s)`;
                        else if (ws.chargeRatio > 0) txt += ` [${Math.round(ws.chargeRatio * 100)}%]`;
                    }
                    if (el.textContent !== txt) el.textContent = txt;
                }
            }
        };

        // Shared cursed-energy particles & shoulder-anchored articulated limb/hand renderer
        const spawnCursedParticle = (x, y, vx, vy, color = "rgba(56, 189, 248, 0.85)", r = 5, life = 18) => {
            if (!Number.isFinite(x) || !Number.isFinite(y)) return;
            rt.cursedParticles.push({ x, y, vx, vy, color, r, life, maxLife: life });
            if (rt.cursedParticles.length > 140) rt.cursedParticles.shift();
        };
        const setCursedPose = (type, opts = {}) => {
            const p = rt.cursedPose;
            p.type = type;
            p.timer = opts.timer || 10;
            p.maxTimer = opts.maxTimer || p.timer || 10;
            p.angle = Number.isFinite(opts.angle) ? opts.angle : (typeof m !== "undefined" ? m.angle : 0);
            p.progress = Number.isFinite(opts.progress) ? opts.progress : 0;
            p.accent = opts.accent || "#38bdf8";
            p.secondary = opts.secondary || "#0f172a";
        };
        const getShoulderAnchors = (aim, py) => {
            const facing = Math.cos(aim) >= 0 ? 1 : -1;
            const crouchOff = (typeof m !== "undefined" && m.crouch) ? -5 : 0;
            const sy = py + 27 + crouchOff;
            return {
                facing,
                collar: { x: m.pos.x, y: sy - 2 },
                front: { x: m.pos.x + facing * 12, y: sy },
                back: { x: m.pos.x - facing * 13, y: sy + 1 },
            };
        };
        const solveTwoBoneElbow = (sx, sy, hx, hy, l1 = 21, l2 = 21, bendSign = 1) => {
            const dx = hx - sx;
            const dy = hy - sy;
            const rawD = Math.hypot(dx, dy) || 0.001;
            const d = Math.max(4, Math.min(l1 + l2 - 0.5, rawD));
            const ux = dx / rawD;
            const uy = dy / rawD;
            const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
            const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
            const px = -uy * bendSign;
            const py = ux * bendSign;
            return {
                ex: sx + ux * a + px * h,
                ey: sy + uy * a + py * h,
                hx: sx + ux * d,
                hy: sy + uy * d,
            };
        };
        const drawDetailedHand = (hx, hy, handAngle, style = "open_palm", opts = {}) => {
            if (typeof ctx === "undefined") return { tipX: hx, tipY: hy, palmX: hx, palmY: hy };
            const flip = (opts.flip != null) ? opts.flip : ((handAngle > Math.PI * 0.5 || handAngle < -Math.PI * 0.5) ? -1 : 1);
            const ux = Math.cos(handAngle);
            const uy = Math.sin(handAngle);
            const px = -uy * flip;
            const py = ux * flip;
            const skin = "#f6d5b0";
            const skinShadow = "#dfb082";
            const outline = "#1e293b";
            let tipX = hx + ux * 16;
            let tipY = hy + uy * 16;
            const palmX = hx + ux * 5;
            const palmY = hy + uy * 5;

            const drawFingerSeg = (x0, y0, x1, y1, width = 3.1, fillCol = skin) => {
                ctx.beginPath();
                ctx.moveTo(x0, y0);
                ctx.lineTo(x1, y1);
                ctx.strokeStyle = outline;
                ctx.lineWidth = width + 1.8;
                ctx.lineCap = "round";
                ctx.stroke();
                ctx.strokeStyle = fillCol;
                ctx.lineWidth = width;
                ctx.stroke();
            };

            const drawPalmShape = (len = 9, halfW = 4.6) => {
                ctx.beginPath();
                ctx.moveTo(hx - px * (halfW * 0.78), hy - py * (halfW * 0.78));
                ctx.lineTo(hx + ux * len - px * halfW, hy + uy * len - py * halfW);
                ctx.lineTo(hx + ux * (len + 1.5) + px * halfW, hy + uy * (len + 1.5) + py * halfW);
                ctx.lineTo(hx + px * (halfW * 0.78), hy + py * (halfW * 0.78));
                ctx.closePath();
                ctx.fillStyle = skin;
                ctx.fill();
                ctx.strokeStyle = outline;
                ctx.lineWidth = 1.15;
                ctx.stroke();
            };

            if (style === "finger_forward" || style === "finger_up") {
                drawPalmShape(8.5, 4.4);
                // Curled middle, ring, pinky fingers tucked cleanly against palm
                for (let k = 0; k < 3; k++) {
                    const offP = 1.6 + k * 1.4;
                    const kx = hx + ux * (6.5 - k * 0.8) + px * offP;
                    const ky = hy + uy * (6.5 - k * 0.8) + py * offP;
                    drawFingerSeg(kx, ky, kx + ux * 3.2 - px * 1.2, ky + uy * 3.2 - py * 1.2, 2.7, skinShadow);
                }
                // Braced thumb
                drawFingerSeg(
                    hx + ux * 2 - px * 3.4,
                    hy + uy * 2 - py * 3.4,
                    hx + ux * 6.5 - px * 7.8,
                    hy + uy * 6.5 - py * 7.8,
                    3.0,
                    skin
                );
                // Extended index finger with knuckle & fingertip
                const baseX = hx + ux * 8.2 - px * 1.6;
                const baseY = hy + uy * 8.2 - py * 1.6;
                const midX = baseX + ux * 7.2;
                const midY = baseY + uy * 7.2;
                tipX = baseX + ux * 15.5;
                tipY = baseY + uy * 15.5;
                drawFingerSeg(baseX, baseY, midX, midY, 3.2, skin);
                drawFingerSeg(midX, midY, tipX, tipY, 2.7, skin);
            } else if (style === "open_palm" || style === "convergence" || style === "mouth_seal") {
                const spread = style === "convergence" ? 0.24 : 0.3;
                drawPalmShape(8.5, 4.8);
                // Thumb
                const thA = handAngle - flip * 0.78;
                drawFingerSeg(hx + ux * 2 - px * 3.2, hy + uy * 2 - py * 3.2, hx + Math.cos(thA) * 10, hy + Math.sin(thA) * 10, 3.0, skin);
                // Four articulated fingers
                const lens = [10.5, 11.8, 11.0, 9.0];
                for (let f = 0; f < 4; f++) {
                    const fa = handAngle + (f - 1.5) * spread * flip;
                    const rootX = hx + ux * 8.2 + px * ((f - 1.5) * 2.2);
                    const rootY = hy + uy * 8.2 + py * ((f - 1.5) * 2.2);
                    const fx = rootX + Math.cos(fa) * lens[f];
                    const fy = rootY + Math.sin(fa) * lens[f];
                    drawFingerSeg(rootX, rootY, fx, fy, f === 3 ? 2.4 : 2.8, f >= 2 ? skinShadow : skin);
                }
                tipX = hx + ux * 19;
                tipY = hy + uy * 19;
            } else if (style === "fist") {
                drawPalmShape(8.5, 5.2);
                // 4 curled knuckle segments across fist front
                for (let f = 0; f < 4; f++) {
                    const kx = hx + ux * 8.4 + px * ((f - 1.5) * 2.4);
                    const ky = hy + uy * 8.4 + py * ((f - 1.5) * 2.4);
                    drawFingerSeg(kx, ky, kx + ux * 2.6, ky + uy * 2.6, 2.7, skinShadow);
                }
                // Thumb locked across knuckles
                drawFingerSeg(hx + ux * 3 - px * 4, hy + uy * 3 - py * 4, hx + ux * 7 + px * 0.5, hy + uy * 7 + py * 0.5, 3.0, skin);
                tipX = hx + ux * 12;
                tipY = hy + uy * 12;
            } else if (style === "clap") {
                drawPalmShape(9.0, 3.2);
                // Aligned fingers pointing cleanly up-forward
                for (let f = 0; f < 4; f++) {
                    const rx = hx + ux * (8.5 - f * 0.4) + px * (f * 0.6);
                    const ry = hy + uy * (8.5 - f * 0.4) + py * (f * 0.6);
                    drawFingerSeg(rx, ry, rx + ux * (9.5 - f * 0.6), ry + uy * (9.5 - f * 0.6), 2.6, f > 1 ? skinShadow : skin);
                }
                drawFingerSeg(hx + ux * 3 - px * 2.5, hy + uy * 3 - py * 2.5, hx + ux * 9 - px * 4.5, hy + uy * 9 - py * 4.5, 2.8, skin);
                tipX = hx + ux * 17;
                tipY = hy + uy * 17;
            } else if (style === "domain_sign") {
                drawPalmShape(8.0, 4.4);
                // Ring, pinky, thumb curled
                drawFingerSeg(hx + ux * 6 + px * 2, hy + uy * 6 + py * 2, hx + ux * 4 + px * 4, hy + uy * 4 + py * 4, 2.6, skinShadow);
                drawFingerSeg(hx + ux * 2 - px * 3, hy + uy * 2 - py * 3, hx + ux * 6 - px * 1, hy + uy * 6 - py * 1, 2.8, skin);
                // Crossed index + middle fingers upward
                drawFingerSeg(hx + ux * 7 - px * 1.5, hy + uy * 7 - py * 1.5, hx + ux * 20 + px * 2.0, hy + uy * 20 + py * 2.0, 2.9, skin);
                drawFingerSeg(hx + ux * 7 + px * 1.5, hy + uy * 7 + py * 1.5, hx + ux * 19 - px * 2.2, hy + uy * 19 - py * 2.2, 2.8, skinShadow);
                tipX = hx + ux * 20;
                tipY = hy + uy * 20;
            } else if (style === "hammer") {
                // Hammer handle + head gripped in fist
                const hAng = handAngle + Math.PI * 0.38 * flip;
                const hux = Math.cos(hAng);
                const huy = Math.sin(hAng);
                const headX = hx + hux * 18;
                const headY = hy + huy * 18;
                ctx.save();
                ctx.beginPath();
                ctx.moveTo(hx - hux * 6, hy - huy * 6);
                ctx.lineTo(headX, headY);
                ctx.strokeStyle = "#451a03";
                ctx.lineWidth = 4;
                ctx.lineCap = "round";
                ctx.stroke();
                ctx.translate(headX, headY);
                ctx.rotate(hAng + Math.PI * 0.5);
                ctx.fillStyle = "#3b0764";
                ctx.strokeStyle = "#f43f5e";
                ctx.lineWidth = 1.6;
                ctx.fillRect(-9, -6, 18, 12);
                ctx.strokeRect(-9, -6, 18, 12);
                ctx.fillStyle = "#e2e8f0";
                ctx.fillRect(-10.5, -5, 3, 10);
                ctx.fillRect(7.5, -5, 3, 10);
                ctx.restore();
                drawPalmShape(8.0, 4.8);
                for (let f = 0; f < 4; f++) {
                    const kx = hx + ux * 7.5 + px * ((f - 1.5) * 2.2);
                    const ky = hy + uy * 7.5 + py * ((f - 1.5) * 2.2);
                    drawFingerSeg(kx, ky, kx + ux * 2.2, ky + uy * 2.2, 2.6, skinShadow);
                }
                tipX = headX;
                tipY = headY;
            } else if (style === "nails" || style === "effigy") {
                drawPalmShape(8.0, 4.4);
                for (let f = 0; f < 3; f++) {
                    const fa = handAngle + (f - 1) * 0.25;
                    drawFingerSeg(hx + ux * 7, hy + uy * 7, hx + Math.cos(fa) * 14, hy + Math.sin(fa) * 14, 2.6, skin);
                }
                if (style === "nails") {
                    for (let n = -1; n <= 1; n++) {
                        const nx = hx + ux * 16 + px * (n * 5);
                        const ny = hy + uy * 16 + py * (n * 5);
                        ctx.save();
                        ctx.translate(nx, ny);
                        ctx.rotate(opts.nailAngle != null ? opts.nailAngle : handAngle);
                        ctx.beginPath();
                        ctx.moveTo(-7, 0);
                        ctx.lineTo(8, 0);
                        ctx.strokeStyle = "#f43f5e";
                        ctx.lineWidth = 3.6;
                        ctx.stroke();
                        ctx.strokeStyle = "#1e1b4b";
                        ctx.lineWidth = 1.8;
                        ctx.stroke();
                        ctx.restore();
                    }
                    tipX = hx + ux * 17;
                    tipY = hy + uy * 17;
                } else {
                    const ex = hx + ux * 14;
                    const ey = hy + uy * 14;
                    ctx.save();
                    ctx.translate(ex, ey);
                    ctx.fillStyle = "#d97706";
                    ctx.strokeStyle = "#451a03";
                    ctx.lineWidth = 1.2;
                    ctx.beginPath();
                    ctx.arc(0, -6, 3.6, 0, TAU);
                    ctx.fill();
                    ctx.stroke();
                    ctx.fillRect(-3.5, -2.5, 7, 10);
                    ctx.strokeRect(-3.5, -2.5, 7, 10);
                    ctx.beginPath();
                    ctx.moveTo(-7, 0);
                    ctx.lineTo(7, 0);
                    ctx.strokeStyle = "#f43f5e";
                    ctx.lineWidth = 2;
                    ctx.stroke();
                    ctx.restore();
                    tipX = ex;
                    tipY = ey;
                }
            }
            return { tipX, tipY, palmX, palmY };
        };
        const drawShoulderArm = (sx, sy, targetX, targetY, handStyle = "open_palm", opts = {}) => {
            if (typeof ctx === "undefined") return { hx: targetX, hy: targetY, tipX: targetX, tipY: targetY, palmX: targetX, palmY: targetY };
            const l1 = opts.l1 || 21;
            const l2 = opts.l2 || 21;
            const bendSign = opts.bendSign != null ? opts.bendSign : 1;
            const ik = solveTwoBoneElbow(sx, sy, targetX, targetY, l1, l2, bendSign);
            const handAngle = opts.handAngle != null ? opts.handAngle : Math.atan2(ik.hy - ik.ey, ik.hx - ik.ex);
            const sleeveColor = opts.sleeveColor || "#0f172a";
            const rimColor = opts.rimColor || "rgba(56, 189, 248, 0.45)";

            ctx.save();
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            // Outer cursed-energy rim along sleeve
            if (opts.cursedAura !== false) {
                ctx.beginPath();
                ctx.moveTo(sx, sy);
                ctx.lineTo(ik.ex, ik.ey);
                ctx.lineTo(ik.hx, ik.hy);
                ctx.strokeStyle = rimColor;
                ctx.lineWidth = 11.5;
                ctx.stroke();
            }
            // Sleeve silhouette
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(ik.ex, ik.ey);
            ctx.lineTo(ik.hx, ik.hy);
            ctx.strokeStyle = sleeveColor;
            ctx.lineWidth = 8.5;
            ctx.stroke();
            ctx.strokeStyle = "#334155";
            ctx.lineWidth = 1.6;
            ctx.stroke();
            // Shoulder joint cap
            ctx.beginPath();
            ctx.arc(sx, sy, 5.2, 0, TAU);
            ctx.fillStyle = sleeveColor;
            ctx.fill();
            ctx.strokeStyle = "#334155";
            ctx.lineWidth = 1.4;
            ctx.stroke();
            // Wrist cuff
            ctx.beginPath();
            ctx.arc(ik.hx, ik.hy, 4.4, 0, TAU);
            ctx.fillStyle = "#1e293b";
            ctx.fill();
            const handInfo = drawDetailedHand(ik.hx, ik.hy, handAngle, handStyle, opts);
            ctx.restore();
            return { hx: ik.hx, hy: ik.hy, ...handInfo };
        };
        const drawCollarAndOffArm = (sh, aim, sleeveColor = "#0f172a", rimColor = "rgba(56,189,248,0.28)") => {
            if (typeof ctx === "undefined") return;
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(sh.back.x, sh.back.y);
            ctx.quadraticCurveTo(sh.collar.x, sh.collar.y + 4, sh.front.x, sh.front.y);
            ctx.strokeStyle = sleeveColor;
            ctx.lineWidth = 9;
            ctx.lineCap = "round";
            ctx.stroke();
            ctx.strokeStyle = "#334155";
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.restore();
            drawShoulderArm(
                sh.back.x,
                sh.back.y,
                sh.back.x - sh.facing * 8,
                sh.back.y + 24,
                "open_palm",
                {
                    l1: 16,
                    l2: 16,
                    bendSign: -sh.facing,
                    handAngle: Math.PI * 0.5 + sh.facing * 0.25,
                    flip: sh.facing,
                    sleeveColor,
                    rimColor,
                    cursedAura: false,
                }
            );
        };
        const drawCursedFlameOrb = (x, y, r, innerCol, midCol, outerCol, cyc, sparks = 4) => {
            if (typeof ctx === "undefined") return;
            ctx.save();
            if (typeof simulation !== "undefined" && simulation.fx && simulation.fx.drawGlow) {
                const rgb = simulation.fx.parseColor(midCol, 168, 85, 247);
                simulation.fx.drawGlow(ctx, x, y, r * 2.2, rgb[0], rgb[1], rgb[2], 0.92);
            } else {
                const grad = ctx.createRadialGradient(x, y, 1, x, y, r * 2.2);
                grad.addColorStop(0, innerCol);
                grad.addColorStop(0.38, midCol);
                grad.addColorStop(1, outerCol);
                ctx.beginPath();
                ctx.arc(x, y, r * 2.2, 0, TAU);
                ctx.fillStyle = grad;
                ctx.fill();
            }
            ctx.beginPath();
            ctx.arc(x, y, Math.max(2, r * 0.48), 0, TAU);
            ctx.fillStyle = innerCol;
            ctx.fill();
            if (sparks > 0) {
                ctx.strokeStyle = innerCol;
                ctx.lineWidth = 1.3;
                for (let k = 0; k < sparks; k++) {
                    const sa = cyc * 0.23 + (k / sparks) * TAU + Math.sin(cyc * 0.4 + k) * 0.4;
                    const r0 = r * 0.65;
                    const r1 = r * (1.45 + 0.35 * Math.sin(cyc * 0.3 + k * 2));
                    ctx.beginPath();
                    ctx.moveTo(x + Math.cos(sa) * r0, y + Math.sin(sa) * r0);
                    ctx.lineTo(x + Math.cos(sa + 0.22) * ((r0 + r1) * 0.5), y + Math.sin(sa + 0.22) * ((r0 + r1) * 0.5));
                    ctx.lineTo(x + Math.cos(sa - 0.14) * r1, y + Math.sin(sa - 0.14) * r1);
                    ctx.stroke();
                }
            }
            ctx.restore();
        };
        const drawGojoPose = (cyc) => {
            if (typeof ctx === "undefined" || typeof m === "undefined" || !m.alive || !m.pos) return;
            const g = rt.gojo;
            const cp = rt.cursedPose;
            const py = m.pos.y + (g.levitateOffsetY || 0);
            const gojoPose = g.pose;
            if (gojoPose !== "red_charge" && gojoPose !== "red_recoil") g.redTipPos = null;
            if (gojoPose !== "blue_hold" && gojoPose !== "blue_thrust") g.blueTipPos = null;
            if (gojoPose !== "purple_charge" && gojoPose !== "purple_nuke_raise") g.purpleTipPos = null;
            const aim = gojoPose
                ? (Number.isFinite(m.angle) ? m.angle : g.poseAngle)
                : (cp.type ? cp.angle : (Number.isFinite(m.angle) ? m.angle : 0));
            const sh = getShoulderAnchors(aim, py);

            if (gojoPose === "infinity_raise") {
                const prog = 1 - Math.max(0, g.poseTimer) / Math.max(1, GOJO_CONFIG.infinity.activationAnimFrames);
                drawCollarAndOffArm(sh, aim, "#0f172a", "rgba(125,211,252,0.4)");
                const tx = sh.front.x + sh.facing * (12 + 12 * prog);
                const ty = sh.front.y - 24 * (0.4 + 0.6 * prog);
                drawShoulderArm(sh.front.x, sh.front.y, tx, ty, "open_palm", {
                    bendSign: sh.facing,
                    handAngle: -Math.PI * 0.5 + sh.facing * 0.28,
                    flip: sh.facing,
                    rimColor: "rgba(125,211,252,0.55)",
                });
            } else if (gojoPose === "red_charge" || gojoPose === "red_recoil") {
                drawCollarAndOffArm(sh, aim, "#0f172a", "rgba(248,113,113,0.35)");
                const recoil = gojoPose === "red_recoil" ? (g.poseTimer / Math.max(1, GOJO_CONFIG.red.recoilFrames)) * 10 : 0;
                const reach = 38 - recoil;
                const tx = sh.front.x + Math.cos(aim) * reach;
                const ty = sh.front.y + Math.sin(aim) * reach;
                const res = drawShoulderArm(sh.front.x, sh.front.y, tx, ty, "finger_forward", {
                    bendSign: sh.facing,
                    handAngle: aim,
                    rimColor: "rgba(239, 68, 68, 0.55)",
                });
                g.redTipPos = { x: res.tipX, y: res.tipY };
                if (gojoPose === "red_charge") {
                    const chargeFrac = Math.min(1, g.redCharge / Math.max(1, GOJO_CONFIG.red.fullChargeFrames));
                    const jitter = (1 + chargeFrac * 3.0);
                    const jx = res.tipX + (Math.random() - 0.5) * jitter;
                    const jy = res.tipY + (Math.random() - 0.5) * jitter;
                    const orbR = 4.5 + 15 * chargeFrac + Math.sin(cyc * (0.35 + chargeFrac * 0.5)) * (0.8 + chargeFrac * 1.8);
                    drawCursedFlameOrb(jx, jy, orbR, "rgba(255, 245, 245, 0.98)", `rgba(239, 68, 68, ${0.76 + 0.22 * chargeFrac})`, "rgba(220, 38, 38, 0)", cyc, 2 + Math.floor(chargeFrac * 5));
                    if (cyc % 2 === 0) spawnCursedParticle(jx, jy, (Math.random() - 0.5) * 1.8, -0.6 - Math.random() * 1.2, "rgba(248, 113, 113, 0.78)", 3 + chargeFrac * 3, 14);
                }
            } else if (gojoPose === "blue_hold" || gojoPose === "blue_thrust") {
                drawCollarAndOffArm(sh, aim, "#0f172a", "rgba(56,189,248,0.45)");
                if (gojoPose === "blue_hold") {
                    // Single arm raised pointing index finger UP, Blue starting right from fingertip
                    const tx = sh.front.x + sh.facing * 20;
                    const ty = sh.front.y - 34;
                    const upAng = -Math.PI * 0.5 + sh.facing * 0.08;
                    const res = drawShoulderArm(sh.front.x, sh.front.y, tx, ty, "finger_up", {
                        l1: 23,
                        l2: 24,
                        bendSign: sh.facing,
                        handAngle: upAng,
                        flip: sh.facing,
                        rimColor: "rgba(56, 189, 248, 0.65)",
                    });
                    g.blueTipPos = { x: res.tipX, y: res.tipY };
                    const holdFrac = Math.min(1, g.blueHold / Math.max(1, GOJO_CONFIG.blue.maxChannelFrames));
                    const orbR = 5.5 + 8.5 * holdFrac + Math.sin(cyc * 0.42) * 1.3;
                    drawCursedFlameOrb(res.tipX, res.tipY, orbR, "rgba(224, 242, 254, 0.98)", "rgba(37, 99, 235, 0.88)", "rgba(56, 189, 248, 0)", cyc, 4);
                    if (cyc % 2 === 0) spawnCursedParticle(res.tipX, res.tipY, (Math.random() - 0.5) * 1.5, -0.9 - Math.random() * 1.3, "rgba(56, 189, 248, 0.85)", 3.5, 14);
                } else {
                    const thrustProg = g.poseTimer / Math.max(1, GOJO_CONFIG.blue.thrustFrames);
                    const reach = 32 + thrustProg * 12;
                    const res = drawShoulderArm(sh.front.x, sh.front.y, sh.front.x + Math.cos(aim) * reach, sh.front.y + Math.sin(aim) * reach, "open_palm", {
                        bendSign: sh.facing,
                        handAngle: aim,
                        rimColor: "rgba(56, 189, 248, 0.6)",
                    });
                    g.blueTipPos = { x: res.tipX, y: res.tipY };
                }
            } else if (gojoPose === "purple_charge") {
                const frac = Math.min(1, g.purpleCharge / Math.max(1, GOJO_CONFIG.purple.chargeFrames));
                const perpX = -Math.sin(aim);
                const perpY = Math.cos(aim);
                if (frac < 0.78) {
                    const mergeFrac = frac / 0.78;
                    const sep = 42 * (1 - mergeFrac);
                    const fwd = 28 + 14 * mergeFrac;
                    const bx = sh.collar.x + Math.cos(aim) * fwd - perpX * sep;
                    const by = sh.collar.y + Math.sin(aim) * fwd - perpY * sep;
                    const rx = sh.collar.x + Math.cos(aim) * fwd + perpX * sep;
                    const ry = sh.collar.y + Math.sin(aim) * fwd + perpY * sep;
                    const bHand = drawShoulderArm(sh.back.x, sh.back.y, bx, by, "open_palm", { bendSign: -sh.facing, rimColor: "rgba(56,189,248,0.55)" });
                    const rHand = drawShoulderArm(sh.front.x, sh.front.y, rx, ry, "open_palm", { bendSign: sh.facing, rimColor: "rgba(239,68,68,0.55)" });
                    const orbR = 8 + 10 * mergeFrac;
                    drawCursedFlameOrb(bHand.palmX, bHand.palmY, orbR, "rgba(224,242,254,0.95)", "rgba(56,189,248,0.85)", "rgba(56,189,248,0)", cyc, 2);
                    drawCursedFlameOrb(rHand.palmX, rHand.palmY, orbR, "rgba(255,241,242,0.95)", "rgba(239,68,68,0.85)", "rgba(239,68,68,0)", cyc + 7, 2);
                    g.purpleTipPos = { x: (bHand.palmX + rHand.palmX) * 0.5, y: (bHand.palmY + rHand.palmY) * 0.5 };
                } else {
                    drawCollarAndOffArm(sh, aim, "#0f172a", "rgba(168,85,247,0.5)");
                    const res = drawShoulderArm(sh.front.x, sh.front.y, sh.front.x + Math.cos(aim) * 40, sh.front.y + Math.sin(aim) * 40, "finger_forward", {
                        bendSign: sh.facing,
                        handAngle: aim,
                        rimColor: "rgba(168, 85, 247, 0.72)",
                    });
                    g.purpleTipPos = { x: res.tipX, y: res.tipY };
                    const pR = 14 + 13 * ((frac - 0.78) / 0.22);
                    drawCursedFlameOrb(res.tipX, res.tipY, pR, "rgba(255,255,255,0.98)", "rgba(168,85,247,0.9)", "rgba(126,34,206,0)", cyc, 5);
                }
            } else if (gojoPose === "purple_nuke_raise") {
                const p = Math.max(0, Math.min(1, g.nukeProg || 0));
                const lift = Math.min(1, p * 1.4);
                const lHand = drawShoulderArm(sh.back.x, sh.back.y, sh.back.x - sh.facing * 12, sh.back.y - 36 * lift - 6, "open_palm", {
                    l1: 23,
                    l2: 24,
                    bendSign: -sh.facing,
                    handAngle: -Math.PI * 0.5 - sh.facing * 0.14,
                    flip: -sh.facing,
                    rimColor: "rgba(56, 189, 248, 0.72)",
                });
                const rHand = drawShoulderArm(sh.front.x, sh.front.y, sh.front.x + sh.facing * 12, sh.front.y - 36 * lift - 6, "open_palm", {
                    l1: 23,
                    l2: 24,
                    bendSign: sh.facing,
                    handAngle: -Math.PI * 0.5 + sh.facing * 0.14,
                    flip: sh.facing,
                    rimColor: "rgba(239, 68, 68, 0.72)",
                });
                g.purpleTipPos = { x: (lHand.tipX + rHand.tipX) * 0.5, y: (lHand.tipY + rHand.tipY) * 0.5 };
                if (cyc % 2 === 0) {
                    spawnCursedParticle(lHand.tipX, lHand.tipY, (Math.random() - 0.5) * 1.4, -2.6, "rgba(56, 189, 248, 0.8)", 3.5, 16);
                    spawnCursedParticle(rHand.tipX, rHand.tipY, (Math.random() - 0.5) * 1.4, -2.6, "rgba(239, 68, 68, 0.8)", 3.5, 16);
                }
            } else if (gojoPose === "purple_lower") {
                drawCollarAndOffArm(sh, aim, "#0f172a", "rgba(168,85,247,0.4)");
                const p = g.poseTimer / Math.max(1, GOJO_CONFIG.purple.lowerFrames);
                const dropA = aim + (1 - p) * 1.0;
                drawShoulderArm(sh.front.x, sh.front.y, sh.front.x + Math.cos(dropA) * 32, sh.front.y + Math.sin(dropA) * 32, "open_palm", {
                    bendSign: sh.facing,
                    handAngle: dropA,
                    rimColor: "rgba(168,85,247,0.55)",
                });
            } else if (gojoPose === "domain_sign") {
                drawCollarAndOffArm(sh, aim, "#0f172a", "rgba(165,180,252,0.5)");
                const res = drawShoulderArm(sh.front.x, sh.front.y, sh.front.x + sh.facing * 14, sh.front.y - 16, "domain_sign", {
                    bendSign: sh.facing,
                    handAngle: -Math.PI * 0.5,
                    flip: sh.facing,
                    rimColor: "rgba(165, 180, 252, 0.75)",
                });
                ctx.save();
                ctx.beginPath();
                ctx.arc(res.tipX, res.tipY, 14 + Math.sin(cyc * 0.35) * 3, 0, TAU);
                ctx.strokeStyle = "rgba(165, 180, 252, 0.85)";
                ctx.lineWidth = 2;
                ctx.stroke();
                ctx.restore();
            } else if (cp.type && cp.timer > 0) {
                const frac = 1 - cp.timer / Math.max(1, cp.maxTimer);
                if (cp.type === "straw_hammer") {
                    const swingAng = aim - sh.facing * (1.2 - frac * 2.2);
                    const nailHand = drawShoulderArm(sh.back.x, sh.back.y, sh.collar.x + sh.facing * 24, sh.collar.y - 4, "nails", {
                        bendSign: -sh.facing,
                        handAngle: aim,
                        nailAngle: aim,
                        rimColor: "rgba(244, 63, 94, 0.5)",
                    });
                    const hamHand = drawShoulderArm(sh.front.x, sh.front.y, sh.front.x + Math.cos(swingAng) * 30, sh.front.y + Math.sin(swingAng) * 30, "hammer", {
                        bendSign: sh.facing,
                        handAngle: swingAng,
                        flip: sh.facing,
                        rimColor: "rgba(244, 63, 94, 0.72)",
                    });
                    cp.anchors = { tipX: nailHand.tipX, tipY: nailHand.tipY, hammerX: hamHand.tipX, hammerY: hamHand.tipY };
                    if (cyc % 2 === 0) spawnCursedParticle(hamHand.tipX, hamHand.tipY, (Math.random() - 0.5) * 1.8, -0.8 - Math.random(), "rgba(244, 63, 94, 0.75)", 3.5, 12);
                } else if (cp.type === "straw_resonance") {
                    const effHand = drawShoulderArm(sh.back.x, sh.back.y, sh.collar.x + sh.facing * 22, sh.collar.y - 4, "effigy", {
                        bendSign: -sh.facing,
                        handAngle: aim,
                        rimColor: "rgba(244, 63, 94, 0.65)",
                    });
                    const strikeProg = Math.sin(Math.min(1, frac * 1.4) * Math.PI);
                    const hx = effHand.tipX - sh.facing * (12 - strikeProg * 12);
                    const hy = effHand.tipY - 14 + strikeProg * 14;
                    drawShoulderArm(sh.front.x, sh.front.y, hx, hy, "hammer", {
                        bendSign: sh.facing,
                        handAngle: aim - sh.facing * (0.8 - strikeProg * 1.1),
                        flip: sh.facing,
                        rimColor: "rgba(244, 63, 94, 0.85)",
                    });
                    cp.anchors = { tipX: effHand.tipX, tipY: effHand.tipY };
                } else if (cp.type === "divergent_punch") {
                    const isRedBlack = cp.accent === "#ef4444" || cp.accent === "#f43f5e";
                    drawCollarAndOffArm(sh, aim, "#0f172a", isRedBlack ? "rgba(239,68,68,0.55)" : "rgba(56,189,248,0.55)");
                    const thrust = Math.sin(Math.min(1, frac * 1.25) * Math.PI);
                    const reach = 28 + thrust * 24;
                    const res = drawShoulderArm(sh.front.x, sh.front.y, sh.front.x + Math.cos(aim) * reach, sh.front.y + Math.sin(aim) * reach, "fist", {
                        l1: 23,
                        l2: 24,
                        bendSign: sh.facing,
                        handAngle: aim,
                        rimColor: isRedBlack ? "rgba(239,68,68,0.92)" : "rgba(56,189,248,0.92)",
                    });
                    if (!isRedBlack) {
                        // Extended blue cursed-energy sheath projecting forward from fist
                        drawCursedFlameOrb(res.tipX + Math.cos(aim) * 20, res.tipY + Math.sin(aim) * 20, 12 + thrust * 8, "rgba(224,242,254,0.92)", "rgba(37,99,235,0.82)", "rgba(30,27,75,0)", cyc, 4);
                    } else {
                        drawCursedFlameOrb(res.tipX, res.tipY, 12 + thrust * 10, "rgba(254,226,226,0.95)", "rgba(239,68,68,0.9)", "rgba(9,9,11,0)", cyc, 5);
                    }
                    cp.anchors = { tipX: res.tipX, tipY: res.tipY };
                } else if (cp.type === "piercing_convergence") {
                    const chFrac = Math.min(1, cp.progress || frac);
                    const cx = sh.collar.x + Math.cos(aim) * 26;
                    const cy = sh.collar.y + Math.sin(aim) * 18;
                    const lHand = drawShoulderArm(sh.back.x, sh.back.y, cx - Math.sin(aim) * 6, cy + Math.cos(aim) * 6, "convergence", {
                        bendSign: -sh.facing,
                        handAngle: aim,
                        rimColor: "rgba(220, 38, 38, 0.72)",
                    });
                    const rHand = drawShoulderArm(sh.front.x, sh.front.y, cx + Math.sin(aim) * 6, cy - Math.cos(aim) * 6, "convergence", {
                        bendSign: sh.facing,
                        handAngle: aim,
                        rimColor: "rgba(220, 38, 38, 0.72)",
                    });
                    const mx = (lHand.palmX + rHand.palmX) * 0.5;
                    const my = (lHand.palmY + rHand.palmY) * 0.5;
                    drawCursedFlameOrb(mx, my, 5 + 9 * chFrac, "rgba(254,226,226,0.95)", "rgba(185,28,28,0.9)", "rgba(127,29,29,0)", cyc, 3);
                    cp.anchors = { tipX: mx, tipY: my };
                } else if (cp.type === "piercing_fire") {
                    drawCollarAndOffArm(sh, aim, "#0f172a", "rgba(220,38,38,0.5)");
                    const res = drawShoulderArm(sh.front.x, sh.front.y, sh.front.x + Math.cos(aim) * 38, sh.front.y + Math.sin(aim) * 38, "finger_forward", {
                        bendSign: sh.facing,
                        handAngle: aim,
                        rimColor: "rgba(220, 38, 38, 0.85)",
                    });
                    cp.anchors = { tipX: res.tipX, tipY: res.tipY };
                } else if (cp.type === "cursed_speech") {
                    drawCollarAndOffArm(sh, aim, "#0f172a", "rgba(168,85,247,0.45)");
                    const mx = m.pos.x + sh.facing * 20;
                    const my = py + 12;
                    const res = drawShoulderArm(sh.front.x, sh.front.y, mx, my, "mouth_seal", {
                        bendSign: sh.facing,
                        handAngle: aim,
                        rimColor: "rgba(192, 132, 252, 0.8)",
                    });
                    cp.anchors = { tipX: res.tipX, tipY: res.tipY };
                } else if (cp.type === "boogie_clap") {
                    const clapPhase = Math.sin(Math.min(1, frac * 1.4) * Math.PI);
                    const cx = sh.collar.x + sh.facing * 26;
                    const cy = sh.collar.y - 3;
                    const sep = Math.max(1.5, 18 * (1 - clapPhase));
                    const pX = -Math.sin(aim) * sep;
                    const pY = Math.cos(aim) * sep;
                    const lHand = drawShoulderArm(sh.back.x, sh.back.y, cx - pX, cy - pY, "clap", {
                        bendSign: -sh.facing,
                        handAngle: -Math.PI * 0.35,
                        flip: sh.facing,
                        rimColor: "rgba(34, 211, 238, 0.8)",
                    });
                    const rHand = drawShoulderArm(sh.front.x, sh.front.y, cx + pX, cy + pY, "clap", {
                        bendSign: sh.facing,
                        handAngle: -Math.PI * 0.35,
                        flip: sh.facing,
                        rimColor: "rgba(250, 204, 21, 0.8)",
                    });
                    const mx = (lHand.palmX + rHand.palmX) * 0.5;
                    const my = (lHand.palmY + rHand.palmY) * 0.5;
                    if (clapPhase > 0.65) {
                        drawCursedFlameOrb(mx, my, 10 * clapPhase, "rgba(255,255,255,0.95)", "rgba(56,189,248,0.85)", "rgba(250,204,21,0)", cyc, 4);
                    }
                    cp.anchors = { tipX: mx, tipY: my };
                }
            }
        };
        const drawUnlimitedVoidOverlay = (cyc) => {
            if (typeof ctx === "undefined") return;
            const g = rt.gojo;
            if (g.domainActiveT <= 0 && g.domainFadeT <= 0 && g.domainStartupT <= 0) return;
            const fadeRatio = g.domainActiveT > 0
                ? Math.min(1, g.domainFadeT > 0 ? g.domainFadeT / Math.max(1, GOJO_CONFIG.domain.fadeOutFrames) : (g.domainActiveT < GOJO_CONFIG.domain.fadeOutFrames ? g.domainActiveT / GOJO_CONFIG.domain.fadeOutFrames : 1))
                : (g.domainFadeT / Math.max(1, GOJO_CONFIG.domain.fadeOutFrames));
            const alpha = Math.max(0, Math.min(1, fadeRatio));

            // Screen-space cosmic starry void backdrop
            if (g.domainActiveT > 0 || g.domainFadeT > 0) {
                ctx.save();
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                const w = (typeof canvas !== "undefined" && canvas.width) || 1280;
                const h = (typeof canvas !== "undefined" && canvas.height) || 720;
                const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.08, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
                bg.addColorStop(0, `rgba(10, 18, 48, ${0.42 * alpha})`);
                bg.addColorStop(0.55, `rgba(4, 9, 28, ${0.66 * alpha})`);
                bg.addColorStop(1, `rgba(2, 4, 14, ${0.84 * alpha})`);
                ctx.fillStyle = bg;
                ctx.fillRect(0, 0, w, h);
                if (!g.domainStars) {
                    g.domainStars = [];
                    for (let i = 0; i < 64; i++) {
                        g.domainStars.push({
                            nx: Math.random(),
                            ny: Math.random(),
                            r: 0.9 + Math.random() * 1.9,
                            phase: Math.random() * TAU,
                            col: i % 3 === 0 ? "199,210,254" : (i % 3 === 1 ? "125,211,252" : "255,255,255"),
                        });
                    }
                }
                for (let i = 0; i < g.domainStars.length; i++) {
                    const st = g.domainStars[i];
                    const tw = 0.45 + 0.55 * Math.sin(cyc * 0.09 + st.phase);
                    ctx.beginPath();
                    ctx.arc(st.nx * w, st.ny * h, st.r, 0, TAU);
                    ctx.fillStyle = `rgba(${st.col}, ${(0.85 * tw * alpha).toFixed(3)})`;
                    ctx.fill();
                }
                // Faint infinity horizon rings
                ctx.beginPath();
                ctx.arc(w * 0.5, h * 0.5, Math.min(w, h) * 0.36, 0, TAU);
                ctx.strokeStyle = `rgba(129, 140, 248, ${0.22 * alpha})`;
                ctx.lineWidth = 2;
                ctx.stroke();
                ctx.restore();
            }

            // World-space expanding Domain Expansion shockwave ring
            if (g.domainOrigin) {
                const age = GOJO_CONFIG.domain.durationFrames - g.domainActiveT;
                const ringFrac = g.domainStartupT > 0
                    ? (1 - g.domainStartupT / Math.max(1, GOJO_CONFIG.domain.startupFrames)) * 0.08
                    : Math.min(1, Math.max(0.08, age / 24));
                const ringR = GOJO_CONFIG.domain.ringMaxRadius * ringFrac;
                if (ringR > 10 && alpha > 0.05) {
                    ctx.save();
                    ctx.beginPath();
                    ctx.arc(g.domainOrigin.x, g.domainOrigin.y, ringR, 0, TAU);
                    ctx.strokeStyle = `rgba(165, 180, 252, ${0.72 * alpha * Math.max(0.2, 1 - ringFrac * 0.7)})`;
                    ctx.lineWidth = 5;
                    ctx.stroke();
                    ctx.restore();
                }
            }
        };
        const syncPhysicalBots = () => {
            if (typeof b === "undefined") return;
            if (typeof b.clearPermanentBots === "function" && typeof b.respawnBots === "function" && typeof player !== "undefined" && player && player.position) {
                b.clearPermanentBots();
                b.respawnBots();
                return;
            }
            for (const [key, count] of Object.entries(rt.swarmGranted)) {
                const fn = BOT_SPAWN_FN_BY_KEY[key];
                if (fn && typeof b[fn] === "function") {
                    for (let i = 0; i < count; i++) b[fn]();
                }
            }
        };
        const grantSwarmBots = () => {
            if (rt.swarmApplied || typeof tech === "undefined") return;
            const granted = {};
            for (const [key, count] of Object.entries(SWARM_BOT_LOADOUT)) {
                tech[key] = (Number(tech[key]) || 0) + count;
                granted[key] = count;
            }
            rt.swarmGranted = granted;
            rt.swarmApplied = true;
            syncPhysicalBots();
        };
        const revokeSwarmBots = () => {
            if (!rt.swarmApplied) return;
            if (typeof tech !== "undefined") {
                let remainder = 0;
                for (const [key, count] of Object.entries(rt.swarmGranted)) {
                    const cur = Math.max(0, Number(tech[key]) || 0);
                    const take = Math.min(cur, count);
                    tech[key] = cur - take;
                    remainder += (count - take);
                }
                if (remainder > 0) {
                    for (const key of ALL_BOT_COUNT_KEYS) {
                        if (remainder <= 0) break;
                        const cur = Math.max(0, Number(tech[key]) || 0);
                        const take = Math.min(cur, remainder);
                        tech[key] = cur - take;
                        remainder -= take;
                    }
                }
            }
            rt.swarmGranted = {};
            rt.swarmApplied = false;
            if (typeof b !== "undefined" && typeof b.clearPermanentBots === "function" && typeof b.respawnBots === "function" && typeof player !== "undefined" && player && player.position) {
                b.clearPermanentBots();
                b.respawnBots();
            }
        };
        // Non-copyrighted procedural Web Audio tones (Hakari pachinko, dodge, chess clock)
        const playPachinkoChime = (kind = "spin") => {
            if (typeof window === "undefined") return;
            try {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return;
                if (!rt.audioCtx) rt.audioCtx = new AudioCtx();
                const ac = rt.audioCtx;
                if (ac.state === "suspended" && typeof ac.resume === "function") ac.resume().catch(() => {});
                const now = ac.currentTime || 0;
                const playTone = (freq, delay, dur, type = "triangle", vol = 0.06) => {
                    const osc = ac.createOscillator();
                    const gain = ac.createGain();
                    osc.type = type;
                    osc.frequency.setValueAtTime(freq, now + delay);
                    gain.gain.setValueAtTime(0.0001, now + delay);
                    gain.gain.linearRampToValueAtTime(vol, now + delay + 0.015);
                    gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
                    osc.connect(gain);
                    gain.connect(ac.destination);
                    osc.start(now + delay);
                    osc.stop(now + delay + dur + 0.02);
                };
                if (kind === "spin") {
                    playTone(523.25, 0, 0.08, "sine", 0.045);
                    playTone(659.25, 0.07, 0.08, "sine", 0.045);
                    playTone(783.99, 0.14, 0.1, "sine", 0.05);
                } else if (kind === "reach") {
                    playTone(587.33, 0, 0.12, "triangle", 0.055);
                    playTone(880, 0.1, 0.18, "triangle", 0.06);
                } else if (kind === "jackpot") {
                    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
                    notes.forEach((f, idx) => playTone(f, idx * 0.075, 0.24, "triangle", 0.07));
                } else if (kind === "fail") {
                    playTone(311.13, 0, 0.14, "sawtooth", 0.04);
                    playTone(233.08, 0.12, 0.22, "sawtooth", 0.04);
                } else if (kind === "shutter") {
                    playTone(196, 0, 0.09, "square", 0.04);
                } else if (kind === "dodge") {
                    playTone(440, 0, 0.06, "sine", 0.035);
                    playTone(660, 0.03, 0.07, "sine", 0.03);
                } else if (kind === "chess") {
                    playTone(720, 0, 0.05, "square", 0.03);
                }
            } catch (e) {}
        };

        // Shared player-sized (~52px) hopping chess piece renderer
        const CHESS_PALETTES = {
            ivory: { fill: "#f8fafc", shade: "#cbd5e1", stroke: "#0f172a", trim: "#64748b" },
            obsidian: { fill: "#1e293b", shade: "#0f172a", stroke: "#e2e8f0", trim: "#94a3b8" },
            gold: { fill: "#fef08a", shade: "#eab308", stroke: "#713f12", trim: "#ca8a04" },
            crimson: { fill: "#fed7aa", shade: "#f97316", stroke: "#431407", trim: "#ea580c" },
        };
        const drawChessPiece = (targetCtx, pieceType = "pawn", x = 0, y = 0, opts = {}) => {
            if (!targetCtx) return;
            const height = Number.isFinite(opts.height) ? opts.height : 52;
            const scale = height / 52;
            const hopPhase = Number.isFinite(opts.hopPhase) ? opts.hopPhase : 0;
            const hopHeight = Number.isFinite(opts.hopHeight) ? opts.hopHeight : 14;
            const hopSin = Math.abs(Math.sin(hopPhase));
            const hopOffset = -hopSin * hopHeight;
            const stretchY = 1 + hopSin * 0.13 - Math.max(0, 0.25 - hopSin) * 0.22;
            const squashX = 1 / stretchY;
            const pal = CHESS_PALETTES[opts.theme || "ivory"] || CHESS_PALETTES.ivory;
            const tilt = Number.isFinite(opts.tilt) ? opts.tilt : 0;
            const facing = opts.facing === -1 ? -1 : 1;

            targetCtx.save();
            // Ground shadow
            targetCtx.beginPath();
            targetCtx.ellipse(x, y + 23 * scale, (14 - hopSin * 3.5) * scale, 4.2 * scale, 0, 0, TAU);
            targetCtx.fillStyle = `rgba(15, 23, 42, ${0.34 - hopSin * 0.14})`;
            targetCtx.fill();

            targetCtx.translate(x, y + 22 * scale + hopOffset);
            targetCtx.rotate(tilt);
            targetCtx.scale(facing * squashX * scale, stretchY * scale);
            targetCtx.fillStyle = pal.fill;
            targetCtx.strokeStyle = pal.stroke;
            targetCtx.lineWidth = 2.1;
            targetCtx.lineJoin = "round";
            targetCtx.lineCap = "round";

            const drawPedestal = (baseW = 15, stemTopY = -28, topW = 7) => {
                targetCtx.beginPath();
                targetCtx.moveTo(-baseW, 0);
                targetCtx.lineTo(baseW, 0);
                targetCtx.lineTo(baseW - 2, -5.5);
                targetCtx.lineTo(baseW - 4.5, -7);
                targetCtx.quadraticCurveTo(topW + 1, (stemTopY - 7) * 0.55, topW, stemTopY);
                targetCtx.lineTo(-topW, stemTopY);
                targetCtx.quadraticCurveTo(-(topW + 1), (stemTopY - 7) * 0.55, -(baseW - 4.5), -7);
                targetCtx.lineTo(-(baseW - 2), -5.5);
                targetCtx.closePath();
                targetCtx.fill();
                targetCtx.stroke();

                // Collar ring
                targetCtx.beginPath();
                targetCtx.ellipse(0, stemTopY, topW + 2.5, 2.8, 0, 0, TAU);
                targetCtx.fillStyle = pal.shade;
                targetCtx.fill();
                targetCtx.stroke();
                targetCtx.fillStyle = pal.fill;
            };

            if (pieceType === "baby_magnus") {
                // Chubby mini pawn body with oversized baby-faced Magnus head
                drawPedestal(12, -20, 6);
                targetCtx.beginPath();
                targetCtx.arc(0, -32, 12.5, 0, TAU);
                targetCtx.fillStyle = "#fde68a";
                targetCtx.fill();
                targetCtx.strokeStyle = pal.stroke;
                targetCtx.stroke();
                // Tuft of blondish/brown hair
                targetCtx.beginPath();
                targetCtx.moveTo(-8, -41);
                targetCtx.quadraticCurveTo(-2, -48, 5, -43);
                targetCtx.quadraticCurveTo(9, -46, 10, -39);
                targetCtx.fillStyle = "#92400e";
                targetCtx.fill();
                targetCtx.stroke();
                // Intense grandmaster baby eyes + furrowed brow + pacifier
                targetCtx.fillStyle = "#0f172a";
                targetCtx.beginPath();
                targetCtx.arc(-4.2, -32.5, 2.0, 0, TAU);
                targetCtx.arc(4.8, -32.5, 2.0, 0, TAU);
                targetCtx.fill();
                targetCtx.beginPath();
                targetCtx.moveTo(-7.2, -36.5);
                targetCtx.lineTo(-2.2, -34.8);
                targetCtx.moveTo(7.4, -36.5);
                targetCtx.lineTo(2.4, -34.8);
                targetCtx.stroke();
                targetCtx.beginPath();
                targetCtx.arc(0.5, -26.8, 2.6, 0, TAU);
                targetCtx.fillStyle = "#38bdf8";
                targetCtx.fill();
                targetCtx.stroke();
            } else if (pieceType === "knight") {
                drawPedestal(15, -18, 8.5);
                targetCtx.beginPath();
                targetCtx.moveTo(-7.5, -18);
                targetCtx.quadraticCurveTo(-11, -30, -5, -42);
                targetCtx.lineTo(-2, -49); // Ear
                targetCtx.lineTo(2.5, -44);
                targetCtx.quadraticCurveTo(10, -43, 14, -33); // Muzzle
                targetCtx.lineTo(11, -28);
                targetCtx.lineTo(4, -30);
                targetCtx.quadraticCurveTo(6.5, -23, 7.5, -18);
                targetCtx.closePath();
                targetCtx.fill();
                targetCtx.stroke();
                // Eye & mane ridge
                targetCtx.beginPath();
                targetCtx.arc(4.5, -36.5, 1.8, 0, TAU);
                targetCtx.fillStyle = pal.stroke;
                targetCtx.fill();
            } else if (pieceType === "bishop") {
                drawPedestal(14.5, -27, 7);
                targetCtx.beginPath();
                targetCtx.moveTo(-7, -27);
                targetCtx.quadraticCurveTo(-10, -39, 0, -47);
                targetCtx.quadraticCurveTo(10, -39, 7, -27);
                targetCtx.closePath();
                targetCtx.fill();
                targetCtx.stroke();
                // Diagonal mitre slit
                targetCtx.beginPath();
                targetCtx.moveTo(-1, -41);
                targetCtx.lineTo(5.5, -34);
                targetCtx.stroke();
                // Finial orb
                targetCtx.beginPath();
                targetCtx.arc(0, -49.5, 2.6, 0, TAU);
                targetCtx.fill();
                targetCtx.stroke();
            } else if (pieceType === "rook") {
                drawPedestal(15.5, -31, 9);
                targetCtx.beginPath();
                targetCtx.rect(-10.5, -45, 21, 14);
                targetCtx.fill();
                targetCtx.stroke();
                // Battlement merlons
                targetCtx.beginPath();
                targetCtx.rect(-10.5, -50, 4.8, 5);
                targetCtx.rect(-2.4, -50, 4.8, 5);
                targetCtx.rect(5.7, -50, 4.8, 5);
                targetCtx.fill();
                targetCtx.stroke();
            } else if (pieceType === "queen") {
                drawPedestal(15.5, -31, 8);
                targetCtx.beginPath();
                targetCtx.moveTo(-8, -31);
                targetCtx.lineTo(-12, -45);
                targetCtx.lineTo(-5.5, -38);
                targetCtx.lineTo(0, -48);
                targetCtx.lineTo(5.5, -38);
                targetCtx.lineTo(12, -45);
                targetCtx.lineTo(8, -31);
                targetCtx.closePath();
                targetCtx.fill();
                targetCtx.stroke();
                for (const [cx, cy] of [[-12, -46], [0, -49.5], [12, -46]]) {
                    targetCtx.beginPath();
                    targetCtx.arc(cx, cy, 2.1, 0, TAU);
                    targetCtx.fill();
                    targetCtx.stroke();
                }
            } else if (pieceType === "king") {
                drawPedestal(16, -32, 8.5);
                targetCtx.beginPath();
                targetCtx.moveTo(-8, -32);
                targetCtx.lineTo(-10.5, -43);
                targetCtx.lineTo(10.5, -43);
                targetCtx.lineTo(8, -32);
                targetCtx.closePath();
                targetCtx.fill();
                targetCtx.stroke();
                // Crown cross
                targetCtx.beginPath();
                targetCtx.moveTo(0, -43);
                targetCtx.lineTo(0, -52);
                targetCtx.moveTo(-4, -48.5);
                targetCtx.lineTo(4, -48.5);
                targetCtx.lineWidth = 2.6;
                targetCtx.stroke();
            } else {
                // Standard Pawn (~52px)
                drawPedestal(14, -27, 6.5);
                targetCtx.beginPath();
                targetCtx.arc(0, -37.5, 9.5, 0, TAU);
                targetCtx.fill();
                targetCtx.stroke();
            }
            targetCtx.restore();
        };

        // Tank body-morph vertex generator: smoothly deforms normal circle/legs -> giant, grounded, cursed biomechanical tank
        const buildMorphTankVertices = (rawT = 0, cyc = 0, aim = 0, crouch = false, overdrive = false) => {
            const t = Math.max(0, Math.min(1.4, Number.isFinite(rawT) ? rawT : 0));
            const baseBlend = Math.min(1, t);
            const siegeBlend = Math.max(0, t - 1) / 0.4;
            const facing = Math.cos(aim) >= 0 ? 1 : -1;

            // Exact floor coordinate relative to m.pos.y (matches playerBody bottom / m.yOff + m.height + 5 ≈ 96 standing, 69 crouching)
            const fallbackFloor = (Number.isFinite(m.yOff) ? m.yOff : 49) + (Number.isFinite(m.height) ? m.height : 42) + 5;
            const floorRelY = (typeof playerBody !== "undefined" && playerBody && playerBody.bounds && Number.isFinite(playerBody.bounds.max?.y))
                ? Math.max(54, Math.min(134, playerBody.bounds.max.y - m.pos.y))
                : Math.max(54, Math.min(134, fallbackFloor));

            const trackWidth = 18 + baseBlend * 82 + siegeBlend * 18; // ~200px wide treads (236px in Siege)
            const trackHeight = 10 + baseBlend * 24 + siegeBlend * 6; // 34px tall armored caterpillar belt
            const targetTrackY = floorRelY - trackHeight * 0.5 + 1.5; // Bottom of treads sits flush on floorRelY
            const trackY = 30 * (1 - baseBlend) + targetTrackY * baseBlend;
            const hullTargetY = floorRelY - trackHeight * 0.85 - 32; // Huge hull nested directly atop treads
            const yShift = hullTargetY * baseBlend;

            const N = 36;
            const hull = [];
            const squirm = (baseBlend > 0.03 && baseBlend < 0.97)
                ? Math.sin(baseBlend * Math.PI) * 8.5 + siegeBlend * 3.5
                : (1.2 + siegeBlend * 2.8);

            for (let i = 0; i < N; i++) {
                const a = (i / N) * TAU;
                const ca = Math.cos(a);
                const sa = Math.sin(a);
                // Normal circle head at t = 0
                const cx = ca * 30;
                const cy = sa * 30;

                // Target oversized cursed hull + lopsided welded turret dome at t = 1
                const isUpper = sa < -0.14;
                const turretLobe = (sa < -0.42 && Math.abs(ca + facing * 0.08) < 0.52) ? -17 : 0;
                const hatchTumor = (sa < -0.62 && ca * facing < 0.12 && ca * facing > -0.45) ? -7 : 0;
                const glacis = (ca * facing > 0.42 && sa >= -0.22 && sa < 0.45) ? -ca * facing * 10 : 0;
                const rearDeck = (ca * facing < -0.58 && sa >= -0.25 && sa < 0.3) ? -4 : 0;
                const halfW = isUpper ? 58 : 88;
                let tx = ca * halfW * (1 + siegeBlend * 0.14) + glacis * facing * 0.45;
                let ty = yShift + sa * (isUpper ? 42 : 28) + turretLobe + hatchTumor + rearDeck + (isUpper ? 0 : 7);
                const fleshPulse = Math.sin(a * 7 + cyc * 0.14) * 2.4 + Math.cos(a * 4 - cyc * 0.09) * 1.8;
                const wobble = squirm * Math.sin(a * 6 + cyc * 0.24) + fleshPulse * baseBlend;
                hull.push({
                    x: cx + (tx - cx) * baseBlend + ca * wobble,
                    y: cy + (ty - cy) * baseBlend + sa * wobble,
                });
            }

            const barrelLen = baseBlend * (90 + siegeBlend * 38);
            const barrelHalfW = 3 + baseBlend * 10.5 + siegeBlend * 4;
            const turretPivot = { x: facing * 12 * baseBlend, y: yShift - 18 * baseBlend };
            return { hull, trackWidth, trackHeight, trackY, floorRelY, barrelLen, barrelHalfW, turretPivot, baseBlend, siegeBlend, facing, yShift };
        };
        const drawMorphedTankPlayer = (rawT = 0, worldSpace = false) => {
            if (typeof ctx === "undefined" || typeof m === "undefined" || !m.pos) return;
            const cyc = typeof simulation !== "undefined" ? simulation.cycle : 0;
            const aim = Number.isFinite(m.angle) ? m.angle : 0;
            const geom = buildMorphTankVertices(rawT, cyc, aim, !!m.crouch, rawT > 1);
            const tk = rt.tank;
            const recoilBack = tk.recoilT > 0 ? (tk.recoilT / 10) * 16 : 0;

            ctx.save();
            if (worldSpace) ctx.translate(m.pos.x, m.pos.y);

            // Ground-contact weight shadow directly on floorRelY
            ctx.save();
            ctx.fillStyle = `rgba(2, 6, 23, ${(0.28 + geom.baseBlend * 0.24).toFixed(3)})`;
            ctx.beginPath();
            ctx.ellipse(0, geom.floorRelY + 1, geom.trackWidth * (0.65 + geom.baseBlend * 0.42), 6 + geom.baseBlend * 4, 0, 0, TAU);
            ctx.fill();
            ctx.restore();

            // Mid-morph buckling biomechanical leg-tendons grounding body to floorRelY
            if (geom.baseBlend > 0.02 && geom.baseBlend < 0.78) {
                const legFade = Math.sin(Math.min(1, geom.baseBlend / 0.78) * Math.PI);
                ctx.save();
                ctx.strokeStyle = "#334155";
                ctx.lineCap = "round";
                for (let k = -1; k <= 1; k += 2) {
                    const hipX = k * (14 + geom.baseBlend * 28);
                    const hipY = geom.yShift + 18;
                    const kneeX = hipX + k * (18 + Math.sin(cyc * 0.35 + k) * 5);
                    const kneeY = (hipY + geom.floorRelY) * 0.52;
                    const footX = k * (22 + geom.baseBlend * 44);
                    ctx.lineWidth = Math.max(2, 7 * legFade);
                    ctx.beginPath();
                    ctx.moveTo(hipX, hipY);
                    ctx.lineTo(kneeX, kneeY);
                    ctx.lineTo(footX, geom.floorRelY);
                    ctx.stroke();
                    ctx.strokeStyle = "#7f1d1d";
                    ctx.lineWidth = 2.2 * legFade;
                    ctx.beginPath();
                    ctx.moveTo(hipX + k * 4, hipY);
                    ctx.quadraticCurveTo(kneeX - k * 6, kneeY, footX, geom.floorRelY - 2);
                    ctx.stroke();
                    ctx.strokeStyle = "#334155";
                }
                ctx.restore();
            }

            // Twin crooked exhaust stacks behind engine deck
            if (geom.baseBlend > 0.18) {
                const exBaseX = -geom.facing * (geom.trackWidth * 0.62);
                const exBaseY = geom.yShift + 2;
                ctx.save();
                for (let p = 0; p < 2; p++) {
                    const ox = exBaseX - geom.facing * (p * 11);
                    const oy = exBaseY - p * 4;
                    ctx.beginPath();
                    ctx.moveTo(ox, oy + 14);
                    ctx.lineTo(ox - geom.facing * 8, oy - 16);
                    ctx.lineTo(ox - geom.facing * 15, oy - 24);
                    ctx.strokeStyle = "#1e293b";
                    ctx.lineWidth = 7 * geom.baseBlend;
                    ctx.lineCap = "round";
                    ctx.stroke();
                    ctx.strokeStyle = geom.siegeBlend > 0.1 ? "#ea580c" : "#475569";
                    ctx.lineWidth = 2.4 * geom.baseBlend;
                    ctx.stroke();
                    // Rising soot puff
                    const puffPhase = ((cyc * 0.08 + p * 0.5) % 1);
                    ctx.fillStyle = geom.siegeBlend > 0.15
                        ? `rgba(249, 115, 22, ${((1 - puffPhase) * 0.35).toFixed(3)})`
                        : `rgba(51, 65, 85, ${((1 - puffPhase) * 0.38).toFixed(3)})`;
                    ctx.beginPath();
                    ctx.arc(ox - geom.facing * (18 + puffPhase * 22), oy - 26 - puffPhase * 28, 4 + puffPhase * 9, 0, TAU);
                    ctx.fill();
                }
                ctx.restore();
            }

            // Giant toothed / ribbed horror cannon barrel
            if (geom.barrelLen > 3) {
                const bx = geom.turretPivot.x;
                const by = geom.turretPivot.y;
                const len = Math.max(8, geom.barrelLen - recoilBack);
                ctx.save();
                ctx.translate(bx, by);
                ctx.rotate(aim);

                // Thick gun mantlet shield
                ctx.fillStyle = "#1e293b";
                ctx.strokeStyle = "#090d16";
                ctx.lineWidth = 2.4;
                ctx.beginPath();
                ctx.arc(4, 0, geom.barrelHalfW * 1.45, -Math.PI * 0.65, Math.PI * 0.65);
                ctx.fill();
                ctx.stroke();

                // Main barrel tube
                ctx.beginPath();
                ctx.rect(0, -geom.barrelHalfW, len, geom.barrelHalfW * 2);
                ctx.fillStyle = geom.siegeBlend > 0.1 ? "#9a3412" : "#334155";
                ctx.fill();
                ctx.strokeStyle = "#0f172a";
                ctx.lineWidth = 2.4;
                ctx.stroke();

                // Ribbed recoil collars & crimson sinew wrapping
                for (const frac of [0.28, 0.52, 0.74]) {
                    const rx = len * frac;
                    ctx.fillStyle = "#475569";
                    ctx.fillRect(rx - 4, -geom.barrelHalfW - 2.5, 8, geom.barrelHalfW * 2 + 5);
                    ctx.strokeRect(rx - 4, -geom.barrelHalfW - 2.5, 8, geom.barrelHalfW * 2 + 5);
                }
                ctx.strokeStyle = "rgba(185, 28, 28, 0.78)";
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.moveTo(4, -geom.barrelHalfW * 0.85);
                ctx.quadraticCurveTo(len * 0.35, geom.barrelHalfW * 0.7, len * 0.62, -geom.barrelHalfW * 0.75);
                ctx.stroke();

                // Slotted jagged muzzle brake + glowing bore
                ctx.fillStyle = geom.siegeBlend > 0.1 ? "#f97316" : "#1e293b";
                ctx.beginPath();
                ctx.moveTo(len - 10, -geom.barrelHalfW - 4);
                ctx.lineTo(len + 9, -geom.barrelHalfW - 7);
                ctx.lineTo(len + 4, -geom.barrelHalfW * 0.35);
                ctx.lineTo(len + 10, 0);
                ctx.lineTo(len + 4, geom.barrelHalfW * 0.35);
                ctx.lineTo(len + 9, geom.barrelHalfW + 7);
                ctx.lineTo(len - 10, geom.barrelHalfW + 4);
                ctx.closePath();
                ctx.fill();
                ctx.strokeStyle = "#090d16";
                ctx.lineWidth = 2;
                ctx.stroke();

                // Glowing molten bore
                ctx.fillStyle = geom.siegeBlend > 0.1 || tk.recoilT > 0 ? "#fde047" : "#fb923c";
                ctx.beginPath();
                ctx.ellipse(len + 2, 0, 3.5, geom.barrelHalfW * 0.55, 0, 0, TAU);
                ctx.fill();
                ctx.restore();
            }

            // Grotesque asymmetrical armored + fleshy hull polygon
            ctx.save();
            ctx.beginPath();
            for (let i = 0; i < geom.hull.length; i++) {
                const pt = geom.hull[i];
                if (i === 0) ctx.moveTo(pt.x, pt.y);
                else ctx.lineTo(pt.x, pt.y);
            }
            ctx.closePath();
            ctx.fillStyle = geom.siegeBlend > 0.15 ? "#7c2d12" : (m.bodyGradient || "#64748b");
            ctx.fill();
            ctx.strokeStyle = "#0f172a";
            ctx.lineWidth = 3;
            ctx.stroke();

            // Welded steel armor plates, rivets & cursed crimson sinew seams over the stretched body
            if (geom.baseBlend > 0.14) {
                ctx.save();
                ctx.clip();
                // Lower bolted armor skirt
                ctx.fillStyle = "rgba(30, 41, 59, 0.72)";
                ctx.fillRect(-120, geom.yShift + 6, 240, 80);
                ctx.strokeStyle = "#0f172a";
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.moveTo(-110, geom.yShift + 6);
                ctx.lineTo(110, geom.yShift + 6);
                ctx.stroke();

                // Cursed pulsing flesh veins & jagged weld scars
                ctx.strokeStyle = geom.siegeBlend > 0.15 ? "rgba(251, 146, 60, 0.85)" : "rgba(185, 28, 28, 0.68)";
                ctx.lineWidth = 2.4;
                for (let s = -2; s <= 2; s++) {
                    const sx = s * 24;
                    ctx.beginPath();
                    ctx.moveTo(sx, geom.yShift - 26);
                    ctx.quadraticCurveTo(sx + Math.sin(cyc * 0.12 + s) * 8, geom.yShift - 2, sx - geom.facing * 12, geom.yShift + 22);
                    ctx.stroke();
                }

                // Armor rivets along turret belt
                ctx.fillStyle = "#94a3b8";
                for (let rx = -66; rx <= 66; rx += 16) {
                    ctx.beginPath();
                    ctx.arc(rx, geom.yShift + 13, 2.2, 0, TAU);
                    ctx.fill();
                }
                ctx.restore();
            }
            ctx.restore();

            // Stretched hydraulic / fleshy neck tendons connecting turret cupola to lower chassis
            if (geom.baseBlend > 0.2) {
                ctx.save();
                ctx.strokeStyle = "#7f1d1d";
                ctx.lineWidth = 3.2 * geom.baseBlend;
                ctx.lineCap = "round";
                for (let k = -1; k <= 1; k += 2) {
                    ctx.beginPath();
                    ctx.moveTo(geom.turretPivot.x + k * 14, geom.turretPivot.y + 4);
                    ctx.quadraticCurveTo(k * 30, geom.yShift + 6, k * 46, geom.yShift + 22);
                    ctx.stroke();
                }
                ctx.restore();
            }

            // Heavy ground-hugging caterpillar treads + rotating road wheels & spiky cleats
            if (geom.baseBlend > 0.06) {
                ctx.save();
                ctx.beginPath();
                ctx.roundRect
                    ? ctx.roundRect(-geom.trackWidth, geom.trackY - geom.trackHeight * 0.5, geom.trackWidth * 2, geom.trackHeight, 12)
                    : ctx.rect(-geom.trackWidth, geom.trackY - geom.trackHeight * 0.5, geom.trackWidth * 2, geom.trackHeight);
                ctx.fillStyle = "#0f172a";
                ctx.fill();
                ctx.strokeStyle = "#475569";
                ctx.lineWidth = 2.8;
                ctx.stroke();

                // Moving spiky track cleats around perimeter
                const treadPhase = (m.Vx || 0) * 0.16;
                const cleatCount = 14;
                ctx.fillStyle = "#334155";
                for (let c = 0; c < cleatCount; c++) {
                    const u = (((c / cleatCount) + treadPhase * 0.08) % 1 + 1) % 1;
                    const cx = -geom.trackWidth * 0.92 + u * (geom.trackWidth * 1.84);
                    ctx.fillRect(cx - 3.5, geom.trackY - geom.trackHeight * 0.5 - 3, 7, 4);
                    ctx.fillRect(cx - 3.5, geom.trackY + geom.trackHeight * 0.5 - 1, 7, 4);
                }

                // 7 Heavy road wheels + larger front/rear toothed sprockets
                const wheels = 7;
                for (let w = 0; w < wheels; w++) {
                    const isEnd = w === 0 || w === wheels - 1;
                    const wx = -geom.trackWidth * 0.8 + (w / (wheels - 1)) * (geom.trackWidth * 1.6);
                    const wr = geom.trackHeight * (isEnd ? 0.39 : 0.34);
                    ctx.beginPath();
                    ctx.arc(wx, geom.trackY, wr, 0, TAU);
                    ctx.fillStyle = geom.siegeBlend > 0.1 ? "#ea580c" : (isEnd ? "#475569" : "#64748b");
                    ctx.fill();
                    ctx.strokeStyle = "#020617";
                    ctx.lineWidth = 1.8;
                    ctx.stroke();
                    // Inner hub + spinning spoke
                    ctx.beginPath();
                    ctx.arc(wx, geom.trackY, wr * 0.36, 0, TAU);
                    ctx.fillStyle = "#1e293b";
                    ctx.fill();
                    const angW = treadPhase * 2.2 + w * 0.9;
                    ctx.beginPath();
                    ctx.moveTo(wx - Math.cos(angW) * wr * 0.78, geom.trackY - Math.sin(angW) * wr * 0.78);
                    ctx.lineTo(wx + Math.cos(angW) * wr * 0.78, geom.trackY + Math.sin(angW) * wr * 0.78);
                    ctx.strokeStyle = "#0f172a";
                    ctx.lineWidth = 2;
                    ctx.stroke();
                }

                // Siege Mode jagged stabilizer claws slammed into floorRelY
                if (geom.siegeBlend > 0.08) {
                    ctx.fillStyle = "#c2410c";
                    ctx.strokeStyle = "#0f172a";
                    ctx.lineWidth = 2;
                    for (const side of [-1, 1]) {
                        const sx = side * (geom.trackWidth + 6);
                        ctx.beginPath();
                        ctx.moveTo(sx - side * 12, geom.trackY - 6);
                        ctx.lineTo(sx + side * 14, geom.floorRelY + 2);
                        ctx.lineTo(sx - side * 4, geom.floorRelY + 2);
                        ctx.closePath();
                        ctx.fill();
                        ctx.stroke();
                    }
                }
                ctx.restore();
            }

            // Cursed cluster of bulging, bloodshot staring eyes tracking aim
            const drawCursedEye = (ex, ey, r, jitterSeed, isMain) => {
                const blink = !isMain && ((cyc + jitterSeed * 37) % 140 < 4);
                const twitchX = Math.sin(cyc * 0.45 + jitterSeed * 2.1) * (isMain ? 0.9 : 1.4);
                const twitchY = Math.cos(cyc * 0.38 + jitterSeed * 1.7) * (isMain ? 0.7 : 1.2);
                ctx.save();
                ctx.translate(ex, ey);
                if (blink) {
                    ctx.strokeStyle = "#0f172a";
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.moveTo(-r, 0);
                    ctx.lineTo(r, 0);
                    ctx.stroke();
                    ctx.restore();
                    return;
                }
                // Bloodshot sclera
                ctx.beginPath();
                ctx.arc(0, 0, r, 0, TAU);
                ctx.fillStyle = geom.siegeBlend > 0.15 ? "#fef3c7" : "#f8fafc";
                ctx.fill();
                ctx.strokeStyle = "#0f172a";
                ctx.lineWidth = isMain ? 2.2 : 1.5;
                ctx.stroke();
                // Red optic veins
                ctx.strokeStyle = "rgba(220, 38, 38, 0.7)";
                ctx.lineWidth = 1;
                for (let v = 0; v < 3; v++) {
                    const va = jitterSeed + v * 2.1;
                    ctx.beginPath();
                    ctx.moveTo(Math.cos(va) * r * 0.9, Math.sin(va) * r * 0.9);
                    ctx.lineTo(Math.cos(va) * r * 0.45, Math.sin(va) * r * 0.45);
                    ctx.stroke();
                }
                // Glowing iris + dilated staring pupil
                const px = Math.cos(aim) * r * 0.34 + twitchX;
                const py = Math.sin(aim) * r * 0.34 + twitchY;
                ctx.beginPath();
                ctx.arc(px, py, r * 0.56, 0, TAU);
                ctx.fillStyle = geom.siegeBlend > 0.15 ? "#f97316" : (m.fieldMeterColor || "#ef4444");
                ctx.fill();
                ctx.beginPath();
                ctx.arc(px, py, r * 0.27, 0, TAU);
                ctx.fillStyle = "#020617";
                ctx.fill();
                ctx.beginPath();
                ctx.arc(px - r * 0.14, py - r * 0.14, Math.max(1, r * 0.14), 0, TAU);
                ctx.fillStyle = "#ffffff";
                ctx.fill();
                ctx.restore();
            };

            const mainEyeX = geom.turretPivot.x + Math.cos(aim) * (10 + geom.baseBlend * 14);
            const mainEyeY = geom.turretPivot.y - 4 * geom.baseBlend + Math.sin(aim) * 8;
            drawCursedEye(mainEyeX, mainEyeY, 6 + geom.baseBlend * 4.5, 1, true);
            if (geom.baseBlend > 0.25) {
                const bA = Math.min(1, (geom.baseBlend - 0.25) / 0.45);
                drawCursedEye(geom.turretPivot.x - geom.facing * 20 * bA, geom.yShift - 20 * bA, 5.2 * bA, 2, false);
                drawCursedEye(geom.turretPivot.x + geom.facing * 32 * bA, geom.yShift - 2 * bA, 4.4 * bA, 3, false);
                drawCursedEye(geom.facing * 52 * bA, geom.yShift + 12 * bA, 4.0 * bA, 4, false);
            }

            ctx.restore();
        };
        const getTankMuzzleOrigin = (aim = 0) => {
            if (typeof m === "undefined" || !m.pos) return { x: 0, y: 0 };
            const geom = buildMorphTankVertices(rt.tank.transformT, typeof simulation !== "undefined" ? simulation.cycle : 0, aim, !!m.crouch, rt.tank.transformT > 1);
            const len = Math.max(44, geom.barrelLen);
            return {
                x: m.pos.x + geom.turretPivot.x + Math.cos(aim) * len,
                y: m.pos.y + geom.turretPivot.y + Math.sin(aim) * len,
            };
        };

        // Full-Body Action Animation Rig (limbs, leans, recoil, stances & weapon props)
        const classifyWeaponStyle = (name) => {
            const k = String(name || "").toLowerCase();
            if (k === "normal punch" || k === "consecutive normal punches" || k === "serious punch" || k === "serious sneeze" || k === "casual dodge") return `saitama_${k.replace(/\s+/g, "_")}`;
            if (k === "pachinko ball" || k === "slot spin" || k === "riichi reach" || k === "idle death gamble") return `hakari_${k.replace(/\s+/g, "_")}`;
            if (k === "knight's gambit" || k === "bishop's diagonal" || k === "rook's castle" || k === "checkmate" || k === "baby magnus gambit") return `magnus_${k.replace(/[^a-z]+/g, "_")}`;
            if (k === "cannon" || k === "treads" || k === "barrage" || k === "siege mode") return `tank_${k.replace(/\s+/g, "_")}`;
            if (k === "stop distracting me!" || k === "you should watch the sindarov vs gukesh game!" || k === "stalemate" || k === "free will is a illusion" || k === "i hate chess" || k === "laser eyes") return `jayden_${k.replace(/[^a-z]+/g, "_")}`;
            if (k === "ki blast" || k === "kamehameha" || k === "instant transmission" || k === "spirit bomb") return `goku_${k.replace(/\s+/g, "_")}`;
            if (/sword|lance|katana|scythe|spear|blade|axe|harpoon|claw|dagger|mace|hammer|sabre|saber|halberd/.test(k)) return "melee_slash";
            if (/missile|rocket|cannon|grenade|mortar|black hole|super balls|flak|drone|cluster|bomb/.test(k)) return "launcher_cannon";
            if (/shotgun|rifle|sniper|railgun|crossbow|plasma|laser|gauss|flechette|carbine|vulcan|needle|laser/.test(k)) return "heavy_rifle";
            if (/lightning|wave|beam|pulse|neutron|chrono|orb|prism|siphon|singularity|stasis|entropy|resonance|polarity|vacuum|ice|flame/.test(k)) return "caster_channel";
            return "light_pistol";
        };
        const setActionPose = (styleOrWeapon, opts = {}) => {
            const ar = rt.actionRig;
            const style = opts.explicitStyle ? styleOrWeapon : classifyWeaponStyle(styleOrWeapon);
            const dur = Math.max(8, Math.min(90, Math.round(opts.timer || 18)));
            const angle = Number.isFinite(opts.angle) ? opts.angle : (typeof m !== "undefined" && Number.isFinite(m.angle) ? m.angle : 0);
            ar.kind = style;
            ar.style = style;
            ar.weaponName = String(opts.weaponName || styleOrWeapon || "");
            ar.t = dur;
            ar.maxT = dur;
            ar.angle = angle;
            ar.dir = Math.cos(angle) >= 0 ? 1 : -1;
            ar.accent = opts.accent || (typeof m !== "undefined" && m.fieldMeterColor) || "#f8fafc";
            ar.recoil = Number.isFinite(opts.recoil) ? opts.recoil : (style === "heavy_rifle" || style === "launcher_cannon" ? 1 : 0.45);
            ar.kick = Number.isFinite(opts.kick) ? opts.kick : (opts.isAlt ? 1.25 : 1);
            ar.lean = Number.isFinite(opts.lean) ? opts.lean : 0;
            ar.liftY = Number.isFinite(opts.liftY) ? opts.liftY : 0;
            ar.squash = Number.isFinite(opts.squash) ? opts.squash : 0;
        };
        const triggerWeaponActionPose = (weaponName, isAlt = false, opts = {}) => {
            const k = String(weaponName || "").toLowerCase();
            if (GOJO_WEAPON_SET.has(k)) return;
            const style = classifyWeaponStyle(k);
            let timer = 16;
            let accent = (typeof m !== "undefined" && m.fieldMeterColor) || "#38bdf8";
            if (style === "melee_slash") { timer = isAlt ? 20 : 16; accent = "#7dd3fc"; }
            else if (style === "heavy_rifle") { timer = 16; accent = "#fbbf24"; }
            else if (style === "launcher_cannon") { timer = 22; accent = "#fb923c"; }
            else if (style === "caster_channel") { timer = 18; accent = "#c084fc"; }
            else if (style.startsWith("saitama_")) { timer = k === "serious punch" ? 28 : 16; accent = k === "serious punch" ? "#ef4444" : "#facc15"; }
            else if (style.startsWith("hakari_")) { timer = 20; accent = "#10b981"; }
            else if (style.startsWith("magnus_")) { timer = k === "baby magnus gambit" ? 42 : 22; accent = "#fde047"; }
            else if (style.startsWith("tank_")) { timer = 22; accent = "#f97316"; }
            else if (style.startsWith("jayden_")) { timer = 22; accent = k === "free will is a illusion" ? "#d946ef" : "#f97316"; }
            else if (style.startsWith("goku_")) {
                const tObj = getGokuTierObj();
                timer = k === "kamehameha" ? 28 : (k === "spirit bomb" ? 26 : 16);
                accent = tObj.accent || "#f97316";
            }
            setActionPose(style, {
                explicitStyle: true,
                weaponName: k,
                timer: opts.timer || timer,
                angle: opts.angle,
                accent: opts.accent || accent,
                isAlt,
            });
        };
        const getActionPoseTransform = () => {
            const ar = rt.actionRig;
            if (!ar || ar.t <= 0) {
                // Check continuous channeled class states even between fire triggers
                if (hasClassRuntime("goku") && (rt.goku.kameCharging || rt.goku.kameBeamT > 0)) {
                    const aim = Number.isFinite(m.angle) ? m.angle : 0;
                    const dir = Math.cos(aim) >= 0 ? 1 : -1;
                    return { style: "goku_kamehameha", prog: rt.goku.kameCharging ? 0.35 : 0.75, aim, dir, torsoLean: dir * (rt.goku.kameCharging ? -0.14 : 0.2), shiftX: dir * (rt.goku.kameCharging ? -4 : 7), shiftY: 2, scaleX: 1.04, scaleY: 0.96, legStance: "brace", accent: "#38bdf8" };
                }
                if (hasClassRuntime("goku") && rt.goku.spiritCharging) {
                    const aim = Number.isFinite(m.angle) ? m.angle : 0;
                    const dir = Math.cos(aim) >= 0 ? 1 : -1;
                    return { style: "goku_spirit_bomb", prog: 0.5, aim, dir, torsoLean: -dir * 0.06, shiftX: 0, shiftY: -8, scaleX: 1, scaleY: 1, legStance: "hover_tuck", accent: "#60a5fa" };
                }
                if (hasClassRuntime("jayden") && rt.jayden.laserActive) {
                    const aim = Number.isFinite(rt.jayden.laserAim) ? rt.jayden.laserAim : (typeof m !== "undefined" ? m.angle : 0);
                    const dir = Math.cos(aim) >= 0 ? 1 : -1;
                    return { style: "jayden_laser_eyes", prog: 0.5, aim, dir, torsoLean: dir * 0.16, shiftX: dir * 5, shiftY: -2, scaleX: 1.04, scaleY: 0.96, legStance: "brace", accent: "#ef4444" };
                }
                if (hasClassRuntime("magnus") && rt.magnus.babyAscentT > 0) {
                    const aim = Number.isFinite(m.angle) ? m.angle : 0;
                    const dir = Math.cos(aim) >= 0 ? 1 : -1;
                    return { style: "magnus_baby_magnus_gambit", prog: 0.4, aim, dir, torsoLean: dir * 0.14, shiftX: dir * 4, shiftY: 0, scaleX: 1, scaleY: 1, legStance: "lunge", accent: "#fde047" };
                }
                if (hasClassRuntime("saitama") && rt.saitama.consecutiveActive) {
                    const aim = Number.isFinite(m.angle) ? m.angle : 0;
                    const dir = Math.cos(aim) >= 0 ? 1 : -1;
                    return { style: "saitama_consecutive_normal_punches", prog: ((typeof simulation !== "undefined" ? simulation.cycle : 0) % 12) / 12, aim, dir, torsoLean: dir * 0.2, shiftX: dir * 7, shiftY: 2, scaleX: 1.06, scaleY: 0.95, legStance: "lunge", accent: "#facc15" };
                }
                return null;
            }
            const prog = 1 - ar.t / Math.max(1, ar.maxT);
            const snap = Math.sin(Math.min(1, prog * 1.3) * Math.PI);
            const decay = 1 - prog;
            const aim = Number.isFinite(ar.angle) ? ar.angle : (typeof m !== "undefined" ? m.angle : 0);
            const dir = Math.cos(aim) >= 0 ? 1 : -1;
            const st = ar.style || "light_pistol";
            let torsoLean = 0;
            let shiftX = 0;
            let shiftY = 0;
            let scaleX = 1;
            let scaleY = 1;
            let legStance = "default";

            if (st === "saitama_normal_punch" || st === "saitama_consecutive_normal_punches") {
                torsoLean = dir * 0.24 * snap;
                shiftX = dir * 10 * snap;
                shiftY = 3 * snap;
                scaleX = 1 + 0.08 * snap;
                scaleY = 1 - 0.07 * snap;
                legStance = "lunge";
            } else if (st === "saitama_serious_punch") {
                const wind = prog < 0.35 ? -1 : 1;
                torsoLean = dir * (wind < 0 ? -0.26 * (1 - prog / 0.35) : 0.34 * decay);
                shiftX = dir * (wind < 0 ? -7 : 13 * decay);
                shiftY = 5 * snap;
                scaleX = 1 + 0.1 * snap;
                scaleY = 1 - 0.08 * snap;
                legStance = "brace";
            } else if (st === "saitama_serious_sneeze") {
                torsoLean = -dir * 0.32 * snap;
                shiftX = -dir * 9 * snap;
                shiftY = -4 * snap;
                legStance = "brace";
            } else if (st === "magnus_knight_s_gambit" || st === "magnus_rook_s_castle" || st === "tank_treads") {
                torsoLean = dir * 0.26 * decay;
                shiftX = dir * 9 * decay;
                scaleX = 1.09;
                scaleY = 0.91;
                legStance = "dash_tuck";
            } else if (st === "magnus_baby_magnus_gambit") {
                torsoLean = dir * 0.16 * snap;
                shiftX = dir * 6 * snap;
                shiftY = 2 * snap;
                legStance = "lunge";
            } else if (st === "melee_slash") {
                torsoLean = dir * 0.24 * snap;
                shiftX = dir * 8 * snap;
                shiftY = 2 * snap;
                legStance = "lunge";
            } else if (st === "heavy_rifle" || st === "launcher_cannon" || st === "tank_cannon" || st === "tank_barrage") {
                const kick = Math.pow(decay, 0.85);
                torsoLean = -dir * 0.16 * kick;
                shiftX = -Math.cos(aim) * 7 * kick;
                shiftY = -Math.sin(aim) * 4 * kick + 3 * kick;
                scaleX = 1 - 0.06 * kick;
                scaleY = 1 + 0.05 * kick;
                legStance = "brace";
            } else if (st === "caster_channel" || st.startsWith("hakari_") || st === "jayden_stalemate" || st === "jayden_free_will_is_a_illusion") {
                torsoLean = -dir * 0.08 * snap;
                shiftY = -6 * snap;
                legStance = "hover_tuck";
            } else if (st === "jayden_laser_eyes") {
                torsoLean = dir * 0.16;
                shiftX = dir * 5;
                legStance = "brace";
            } else if (st === "goku_kamehameha") {
                const charging = hasClassRuntime("goku") && rt.goku.kameCharging;
                torsoLean = dir * (charging ? -0.14 : 0.22 * decay);
                shiftX = dir * (charging ? -5 : 8 * decay);
                shiftY = 2;
                scaleX = 1.04;
                scaleY = 0.96;
                legStance = "brace";
            } else if (st === "goku_spirit_bomb") {
                torsoLean = -dir * 0.06;
                shiftY = -7 * snap;
                legStance = "hover_tuck";
            } else if (st === "goku_instant_transmission") {
                torsoLean = dir * 0.18 * decay;
                shiftX = dir * 7 * decay;
                legStance = "dash_tuck";
            } else {
                const kick = decay;
                torsoLean = -dir * 0.08 * kick;
                shiftX = -Math.cos(aim) * 4 * kick;
                shiftY = -Math.sin(aim) * 2 * kick;
                legStance = "lunge";
            }
            return { style: st, prog, aim, dir, torsoLean, shiftX, shiftY, scaleX, scaleY, legStance, accent: ar.accent };
        };
        const drawActionLegs = (px) => {
            if (!px || typeof ctx === "undefined" || typeof m === "undefined") return;
            const yGround = Math.max(22, Math.min(72, Number.isFinite(m.yOff) ? m.yOff : 49)) + (m.height || 20);
            const dir = px.dir || 1;
            const stance = px.legStance || "default";
            const drawLegChain = (hx, hy, kx, ky, fx, fy, col) => {
                ctx.save();
                ctx.lineCap = "round";
                ctx.lineJoin = "round";
                ctx.beginPath();
                ctx.moveTo(hx, hy);
                ctx.lineTo(kx, ky);
                ctx.lineTo(fx, fy);
                ctx.strokeStyle = col;
                ctx.lineWidth = 5.4;
                ctx.stroke();
                // Shoe/boot toe
                ctx.beginPath();
                ctx.moveTo(fx, fy);
                ctx.lineTo(fx + dir * 8, fy);
                ctx.lineWidth = 5;
                ctx.stroke();
                ctx.restore();
            };
            if (stance === "lunge") {
                drawLegChain(-dir * 5, 22, -dir * 16, 44, -dir * 26, yGround, "#4a4a4a");
                drawLegChain(dir * 6, 22, dir * 22, 42, dir * 18, yGround, "#27272a");
            } else if (stance === "brace") {
                drawLegChain(-dir * 7, 23, -dir * 21, 45, -dir * 22, yGround, "#4a4a4a");
                drawLegChain(dir * 7, 23, dir * 21, 44, dir * 20, yGround, "#27272a");
            } else if (stance === "hover_tuck") {
                const lift = px.shiftY || 0;
                drawLegChain(-dir * 5, 22 + lift, -dir * 14, 42 + lift, -dir * 10, 56 + lift, "#4a4a4a");
                drawLegChain(dir * 6, 22 + lift, dir * 15, 38 + lift, dir * 8, 52 + lift, "#27272a");
            } else if (stance === "dash_tuck") {
                drawLegChain(-dir * 8, 22, -dir * 24, 34, -dir * 34, 42, "#4a4a4a");
                drawLegChain(dir * 4, 22, dir * 16, 36, dir * 8, 48, "#27272a");
            }
        };
        const drawActionArmsAndProps = (px, worldSpace = false) => {
            if (typeof ctx === "undefined" || typeof m === "undefined" || !m.pos) return;
            // Respect Gojo & Cursed Technique bespoke two-bone arms when active
            if (hasGojoRuntime() && rt.gojo.pose) return;
            if (rt.cursedPose && rt.cursedPose.type) return;
            const morphT = rt.tank ? rt.tank.transformT : 0;
            if (morphT > 0.05) return;
            if (hasClassRuntime("jayden") && (rt.jayden.hatePoseT > 0 || rt.jayden.hateWindupT > 0)) return;
            if (!px) return;

            const aim = Number.isFinite(px.aim) ? px.aim : (Number.isFinite(m.angle) ? m.angle : 0);
            const dir = Math.cos(aim) >= 0 ? 1 : -1;
            const ox = worldSpace ? m.pos.x : 0;
            const oy = worldSpace ? m.pos.y : 0;
            const sxFront = ox + (px.shiftX || 0) + dir * 11;
            const syFront = oy + (px.shiftY || 0) + 18;
            const sxBack = ox + (px.shiftX || 0) - dir * 11;
            const syBack = oy + (px.shiftY || 0) + 19;
            const ux = Math.cos(aim);
            const uy = Math.sin(aim);
            const pxNorm = -uy * dir;
            const pyNorm = ux * dir;
            const st = px.style || "light_pistol";
            const prog = Number.isFinite(px.prog) ? px.prog : 0.35;
            const snap = Math.sin(Math.min(1, prog * 1.25) * Math.PI);
            const cyc = typeof simulation !== "undefined" ? simulation.cycle : 0;

            ctx.save();
            if (st.startsWith("saitama_")) {
                const isConsec = st === "saitama_consecutive_normal_punches";
                const isSerious = st === "saitama_serious_punch";
                const isSneeze = st === "saitama_serious_sneeze";
                const reach = isSerious ? (prog < 0.35 ? -10 : 38 * (1 - prog * 0.4)) : (26 + 10 * snap);
                const drawGlove = (gx, gy, r = 8.5, alpha = 1) => {
                    ctx.save();
                    ctx.globalAlpha = alpha;
                    ctx.beginPath();
                    ctx.arc(gx, gy, r, 0, TAU);
                    ctx.fillStyle = "#dc2626";
                    ctx.fill();
                    ctx.strokeStyle = "#7f1d1d";
                    ctx.lineWidth = 2;
                    ctx.stroke();
                    ctx.restore();
                };
                if (isSneeze) {
                    drawShoulderArm(sxFront, syFront, ox + dir * 16, oy + 4, "open_palm", { sleeveColor: "#eab308", rimColor: "rgba(250,204,21,0.5)", flip: dir });
                } else if (isConsec) {
                    for (let k = 0; k < 4; k++) {
                        const off = Math.sin(cyc * 0.9 + k * 1.7) * 14;
                        const ext = 24 + ((cyc * 7 + k * 9) % 24);
                        drawGlove(sxFront + ux * ext + pxNorm * off, syFront + uy * ext + pyNorm * off, 7.5, 0.72);
                    }
                    const arm = drawShoulderArm(sxFront, syFront, sxFront + ux * 32, syFront + uy * 32, "fist", { sleeveColor: "#eab308", rimColor: "rgba(250,204,21,0.55)", flip: dir });
                    drawGlove(arm.hx, arm.hy, 8.5, 1);
                } else {
                    drawShoulderArm(sxBack, syBack, sxBack - dir * 10, syBack + 12, "fist", { sleeveColor: "#eab308", rimColor: "rgba(250,204,21,0.3)", cursedAura: false, flip: dir });
                    const arm = drawShoulderArm(sxFront, syFront, sxFront + ux * reach, syFront + uy * reach, "fist", { sleeveColor: "#eab308", rimColor: isSerious ? "rgba(239,68,68,0.75)" : "rgba(250,204,21,0.55)", flip: dir });
                    drawGlove(arm.hx, arm.hy, isSerious ? 11.5 : 9, 1);
                }
            } else if (st === "tank_cannon" || st === "tank_barrage" || st === "tank_siege_mode" || st === "launcher_cannon") {
                const recoil = 7 * Math.sin(prog * Math.PI);
                const hx = sxFront + ux * (22 - recoil);
                const hy = syFront + uy * (22 - recoil);
                drawShoulderArm(sxBack, syBack, hx - ux * 8, hy - uy * 8 + 4, "fist", { sleeveColor: "#334155", rimColor: "rgba(249,115,22,0.45)", flip: dir });
                drawShoulderArm(sxFront, syFront, hx, hy, "fist", { sleeveColor: "#334155", rimColor: "rgba(249,115,22,0.55)", flip: dir });
                // Braced heavy barrel/launcher silhouette
                ctx.save();
                ctx.translate(sxFront - ux * recoil, syFront - uy * recoil - 4);
                ctx.rotate(aim);
                ctx.fillStyle = "#1e293b";
                ctx.strokeStyle = px.accent || "#f97316";
                ctx.lineWidth = 1.8;
                ctx.fillRect(-6, -6, 36, 12);
                ctx.strokeRect(-6, -6, 36, 12);
                ctx.fillStyle = "#475569";
                ctx.fillRect(24, -7.5, 8, 15);
                ctx.restore();
            } else if (st === "heavy_rifle") {
                const recoil = 6 * (1 - prog);
                const hx = sxFront + ux * (23 - recoil);
                const hy = syFront + uy * (23 - recoil);
                drawShoulderArm(sxBack, syBack, hx - ux * 10, hy - uy * 10 + 3, "fist", { sleeveColor: "#1e293b", rimColor: "rgba(251,191,36,0.35)", flip: dir });
                drawShoulderArm(sxFront, syFront, hx, hy, "fist", { sleeveColor: "#1e293b", rimColor: "rgba(251,191,36,0.45)", flip: dir });
                ctx.save();
                ctx.translate(sxFront + ux * (4 - recoil), syFront + uy * (4 - recoil));
                ctx.rotate(aim);
                ctx.fillStyle = "#0f172a";
                ctx.strokeStyle = px.accent || "#fbbf24";
                ctx.lineWidth = 1.4;
                ctx.fillRect(-4, -3.5, 34, 7);
                ctx.strokeRect(-4, -3.5, 34, 7);
                ctx.restore();
            } else if (st === "melee_slash") {
                const swingAng = aim + dir * (-1.35 + prog * 2.7);
                const hx = sxFront + Math.cos(swingAng) * 26;
                const hy = syFront + Math.sin(swingAng) * 26;
                drawShoulderArm(sxFront, syFront, hx, hy, "fist", { sleeveColor: "#0f172a", rimColor: "rgba(125,211,252,0.5)", flip: dir });
                // Sweeping blade + crescent motion trail
                ctx.save();
                ctx.beginPath();
                ctx.moveTo(hx, hy);
                ctx.lineTo(hx + Math.cos(swingAng) * 28, hy + Math.sin(swingAng) * 28);
                ctx.strokeStyle = "#e0f2fe";
                ctx.lineWidth = 4;
                ctx.lineCap = "round";
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(sxFront, syFront, 46, swingAng - dir * 0.9, swingAng, dir < 0);
                ctx.strokeStyle = "rgba(125, 211, 252, 0.55)";
                ctx.lineWidth = 6;
                ctx.stroke();
                ctx.restore();
            } else if (st === "magnus_baby_magnus_gambit") {
                drawShoulderArm(sxBack, syBack, sxBack - dir * 16, syBack - 24, "open_palm", { sleeveColor: "#1e293b", rimColor: "rgba(250,204,21,0.75)", flip: dir });
                drawShoulderArm(sxFront, syFront, sxFront + dir * 16, syFront - 26, "open_palm", { sleeveColor: "#1e293b", rimColor: "rgba(250,204,21,0.75)", flip: dir });
            } else if (st === "jayden_you_should_watch_the_sindarov_vs_gukesh_game_") {
                const hx = sxFront + dir * 20;
                const hy = syFront + 2;
                drawShoulderArm(sxFront, syFront, hx, hy, "open_palm", { sleeveColor: "#9a3412", rimColor: "rgba(251,146,60,0.45)", flip: dir });
                // Glowing chess laptop held in hands
                ctx.save();
                ctx.fillStyle = "#1e293b";
                ctx.strokeStyle = "#fb923c";
                ctx.lineWidth = 1.6;
                ctx.fillRect(hx - 8, hy - 12, 16, 11);
                ctx.strokeRect(hx - 8, hy - 12, 16, 11);
                ctx.restore();
            } else if (st === "jayden_free_will_is_a_illusion") {
                const hx = sxFront + ux * 24;
                const hy = syFront + uy * 24 - 6;
                drawShoulderArm(sxFront, syFront, hx, hy, "open_palm", { sleeveColor: "#4c1d95", rimColor: "rgba(217,70,239,0.7)", flip: dir });
                // Marionette control strings suspended from fingertips
                ctx.save();
                ctx.strokeStyle = "rgba(217, 70, 239, 0.85)";
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(hx - 5, hy + 2); ctx.lineTo(hx - 7, hy + 24);
                ctx.moveTo(hx + 5, hy + 2); ctx.lineTo(hx + 7, hy + 24);
                ctx.stroke();
                ctx.restore();
            } else if (st === "goku_kamehameha") {
                const tObj = getGokuTierObj();
                const charging = hasClassRuntime("goku") && rt.goku.kameCharging;
                if (charging) {
                    const orbX = ox - dir * 13;
                    const orbY = oy + 20;
                    drawShoulderArm(sxBack, syBack, orbX - 4, orbY - 5, "open_palm", { sleeveColor: "#ea580c", rimColor: tObj.auraColor, flip: dir });
                    drawShoulderArm(sxFront, syFront, orbX + 4, orbY + 5, "open_palm", { sleeveColor: "#ea580c", rimColor: tObj.auraColor, flip: dir });
                    const r = 7 + (rt.goku.kameCharge || 0) * 11 + Math.sin(cyc * 0.7) * 1.5;
                    ctx.save();
                    ctx.beginPath();
                    ctx.arc(orbX, orbY, r * 1.6, 0, TAU);
                    ctx.fillStyle = "rgba(56, 189, 248, 0.35)";
                    ctx.fill();
                    ctx.beginPath();
                    ctx.arc(orbX, orbY, r, 0, TAU);
                    ctx.fillStyle = "#e0f2fe";
                    ctx.fill();
                    ctx.restore();
                } else {
                    const hx = sxFront + ux * 28;
                    const hy = syFront + uy * 28;
                    drawShoulderArm(sxBack, syBack, hx - pxNorm * 5, hy - pyNorm * 5, "open_palm", { sleeveColor: "#ea580c", rimColor: tObj.auraColor, flip: dir });
                    drawShoulderArm(sxFront, syFront, hx + pxNorm * 5, hy + pyNorm * 5, "open_palm", { sleeveColor: "#ea580c", rimColor: tObj.auraColor, flip: dir });
                }
            } else if (st === "goku_spirit_bomb") {
                const tObj = getGokuTierObj();
                drawShoulderArm(sxBack, syBack, sxBack - dir * 12, oy - 30, "open_palm", { sleeveColor: "#ea580c", rimColor: tObj.auraColor, flip: dir });
                drawShoulderArm(sxFront, syFront, sxFront + dir * 12, oy - 32, "open_palm", { sleeveColor: "#ea580c", rimColor: tObj.auraColor, flip: dir });
            } else if (st === "goku_instant_transmission") {
                const tObj = getGokuTierObj();
                drawShoulderArm(sxBack, syBack, sxBack - dir * 14, syBack + 8, "open_palm", { sleeveColor: "#ea580c", rimColor: tObj.auraColor, flip: dir });
                drawShoulderArm(sxFront, syFront, ox + dir * 10, oy - 16, "open_palm", { sleeveColor: "#ea580c", rimColor: "#fde047", flip: dir });
            } else if (st === "goku_ki_blast") {
                const tObj = getGokuTierObj();
                const sign = hasClassRuntime("goku") ? (rt.goku.blastHandSign || 1) : 1;
                const sFront = sign > 0 ? { x: sxFront, y: syFront } : { x: sxBack, y: syBack };
                const sOther = sign > 0 ? { x: sxBack, y: syBack } : { x: sxFront, y: syFront };
                drawShoulderArm(sOther.x, sOther.y, sOther.x - dir * 10, sOther.y + 8, "fist", { sleeveColor: "#ea580c", rimColor: tObj.auraColor, flip: dir });
                const hx = sFront.x + ux * (25 + 6 * snap);
                const hy = sFront.y + uy * (25 + 6 * snap);
                drawShoulderArm(sFront.x, sFront.y, hx, hy, "open_palm", { sleeveColor: "#ea580c", rimColor: tObj.auraColor, flip: dir });
                ctx.beginPath();
                ctx.arc(hx + ux * 6, hy + uy * 6, 5.5 + snap * 3, 0, TAU);
                ctx.fillStyle = tObj.accent || "#facc15";
                ctx.globalAlpha = 0.8;
                ctx.fill();
            } else if (st === "caster_channel" || st.startsWith("hakari_") || st.startsWith("magnus_") || st.startsWith("jayden_")) {
                const hx = sxFront + ux * 24;
                const hy = syFront + uy * 24;
                drawShoulderArm(sxFront, syFront, hx, hy, "open_palm", { sleeveColor: "#1e293b", rimColor: px.accent || "rgba(56,189,248,0.5)", flip: dir });
                ctx.save();
                ctx.beginPath();
                ctx.arc(hx + ux * 8, hy + uy * 8, 6 + snap * 3, 0, TAU);
                ctx.fillStyle = px.accent || "#38bdf8";
                ctx.globalAlpha = 0.72;
                ctx.fill();
                ctx.restore();
            } else {
                // Nimble outstretched pistol / compact launcher pose
                const kick = 4 * (1 - prog);
                const hx = sxFront + ux * (22 - kick);
                const hy = syFront + uy * (22 - kick);
                drawShoulderArm(sxFront, syFront, hx, hy, "fist", { sleeveColor: "#1e293b", rimColor: "rgba(148,163,184,0.35)", flip: dir });
                ctx.save();
                ctx.translate(hx, hy);
                ctx.rotate(aim);
                ctx.fillStyle = "#334155";
                ctx.fillRect(0, -2.5, 13, 5);
                ctx.restore();
            }
            ctx.restore();
        };

        // Jayden "I Hate Chess" iconic Bobby Fischer slumped against wall + chalkboard (purely visual backdrop)
        const drawBobbyFischerWallAndPose = (worldSpace = true) => {
            if (typeof ctx === "undefined" || typeof m === "undefined" || !m.pos) return;
            const jd = rt.jayden;
            const dir = Math.cos(Number.isFinite(m.angle) ? m.angle : 0) >= 0 ? 1 : -1;
            const floorY = (Number.isFinite(m.yOff) ? m.yOff : 49) + (m.height || 20);
            ctx.save();
            if (worldSpace) ctx.translate(m.pos.x, m.pos.y);

            // Monochrome room plaster wall + right perspective corner + baseboard + floor
            const wallL = -170;
            const wallW = 340;
            const wallTop = floorY - 195;
            ctx.fillStyle = "#e2e8f0";
            ctx.fillRect(wallL, wallTop, wallW, floorY - wallTop + 2);
            // Side wall perspective shading
            ctx.fillStyle = "#cbd5e1";
            ctx.beginPath();
            ctx.moveTo(wallL + wallW - 44, wallTop);
            ctx.lineTo(wallL + wallW, wallTop - 10);
            ctx.lineTo(wallL + wallW, floorY + 12);
            ctx.lineTo(wallL + wallW - 44, floorY + 2);
            ctx.closePath();
            ctx.fill();
            // Carpet floor strip
            ctx.fillStyle = "#475569";
            ctx.fillRect(wallL, floorY + 2, wallW, 24);
            // Baseboard trim
            ctx.strokeStyle = "#334155";
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(wallL, floorY + 2);
            ctx.lineTo(wallL + wallW - 44, floorY + 2);
            ctx.lineTo(wallL + wallW, floorY + 12);
            ctx.stroke();

            // Dark charcoal chalkboard + crisp white/gray chalk tray ledge overhead
            const boardX = -155;
            const boardY = floorY - 178;
            const boardW = 270;
            const boardH = 92;
            ctx.fillStyle = "#334155";
            ctx.fillRect(boardX, boardY, boardW, boardH);
            ctx.strokeStyle = "#1e293b";
            ctx.lineWidth = 2;
            ctx.strokeRect(boardX, boardY, boardW, boardH);
            // Faint chalk smudges inside chalkboard
            ctx.fillStyle = "rgba(226, 232, 240, 0.14)";
            ctx.fillRect(boardX + 18, boardY + 14, 105, 58);
            ctx.fillRect(boardX + 148, boardY + 22, 82, 44);
            // Chalk tray ledge + mounting brackets
            ctx.fillStyle = "#f8fafc";
            ctx.strokeStyle = "#64748b";
            ctx.lineWidth = 1.6;
            ctx.fillRect(boardX - 6, boardY + boardH, boardW + 12, 8);
            ctx.strokeRect(boardX - 6, boardY + boardH, boardW + 12, 8);
            for (const bx of [boardX + 24, boardX + 100, boardX + 185, boardX + boardW - 18]) {
                ctx.fillStyle = "#94a3b8";
                ctx.fillRect(bx, boardY + boardH + 8, 4, 12);
            }

            // Seated Bobby Fischer character silhouette slumped against wall under chalk ledge
            const seatX = -dir * 16;
            const seatY = floorY - 8;
            // Ground shadow under slumped legs & torso
            ctx.fillStyle = "rgba(15, 23, 42, 0.34)";
            ctx.beginPath();
            ctx.ellipse(seatX + dir * 32, floorY + 5, 54, 7, 0, 0, TAU);
            ctx.fill();

            // Back outstretched leg along floor
            ctx.strokeStyle = "#475569";
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.lineWidth = 13;
            ctx.beginPath();
            ctx.moveTo(seatX + dir * 6, seatY - 3);
            ctx.lineTo(seatX + dir * 42, floorY - 3);
            ctx.lineTo(seatX + dir * 74, floorY - 2);
            ctx.stroke();
            // Back dress shoe
            ctx.fillStyle = "#0f172a";
            ctx.beginPath();
            ctx.ellipse(seatX + dir * 78, floorY - 4, 9, 5.5, dir * 0.3, 0, TAU);
            ctx.fill();

            // Front bent knee leg along floor
            ctx.strokeStyle = "#334155";
            ctx.lineWidth = 14;
            ctx.beginPath();
            ctx.moveTo(seatX + dir * 8, seatY - 5);
            ctx.lineTo(seatX + dir * 34, floorY - 14);
            ctx.lineTo(seatX + dir * 56, floorY + 1);
            ctx.stroke();
            ctx.fillStyle = "#0f172a";
            ctx.beginPath();
            ctx.ellipse(seatX + dir * 60, floorY + 1, 9, 5.5, -dir * 0.25, 0, TAU);
            ctx.fill();

            // Reclined white collared shirt torso leaning ~28 deg against wall
            const shoulderX = seatX - dir * 18;
            const shoulderY = seatY - 46;
            ctx.strokeStyle = "#f8fafc";
            ctx.lineWidth = 22;
            ctx.beginPath();
            ctx.moveTo(seatX, seatY - 4);
            ctx.lineTo(shoulderX, shoulderY);
            ctx.stroke();
            ctx.strokeStyle = "#64748b";
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(seatX - dir * 9, seatY - 8);
            ctx.lineTo(shoulderX - dir * 9, shoulderY - 3);
            ctx.stroke();

            // Back arm hanging down holding paper coffee cup on the floor
            const cupX = seatX - dir * 24;
            const cupY = floorY - 5;
            ctx.strokeStyle = "#f1f5f9";
            ctx.lineWidth = 9;
            ctx.beginPath();
            ctx.moveTo(shoulderX - dir * 6, shoulderY + 4);
            ctx.lineTo(shoulderX - dir * 12, shoulderY + 26);
            ctx.lineTo(cupX, cupY);
            ctx.stroke();
            ctx.fillStyle = "#e2e8f0";
            ctx.strokeStyle = "#1e293b";
            ctx.lineWidth = 1.6;
            ctx.fillRect(cupX - 5, cupY - 8, 10, 12);
            ctx.strokeRect(cupX - 5, cupY - 8, 10, 12);

            // Front arm relaxed across thigh/lap
            ctx.strokeStyle = "#cbd5e1";
            ctx.lineWidth = 9;
            ctx.beginPath();
            ctx.moveTo(shoulderX + dir * 5, shoulderY + 6);
            ctx.lineTo(seatX + dir * 6, seatY - 12);
            ctx.lineTo(seatX + dir * 22, seatY - 6);
            ctx.stroke();

            // Tilted head resting under chalk tray ledge
            const headX = shoulderX + dir * 4;
            const headY = shoulderY - 21;
            ctx.fillStyle = "#e2e8f0";
            ctx.strokeStyle = "#1e293b";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(headX, headY, 13.5, 0, TAU);
            ctx.fill();
            ctx.stroke();
            // Dark tousled hair silhouette & deadpan eyes
            ctx.fillStyle = "#1e293b";
            ctx.beginPath();
            ctx.arc(headX - dir * 3, headY - 4, 12, Math.PI * 0.8, Math.PI * 2.05);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(headX + dir * 6, headY - 1, 2.2, 0, TAU);
            ctx.fill();

            // Exasperated comic caption above board
            if (jd.hateWindupT > 0 || jd.hatePoseT > 0) {
                ctx.font = "900 30px Arial, sans-serif";
                ctx.textAlign = "center";
                ctx.fillStyle = "#ef4444";
                ctx.strokeStyle = "#0f172a";
                ctx.lineWidth = 5;
                ctx.strokeText("I HATE CHESS!!", 0, wallTop - 16);
                ctx.fillText("I HATE CHESS!!", 0, wallTop - 16);
            }
            ctx.restore();
        };

        // GothamChess Meme lazy loader (/assets/aistudio/images__7__1a6c10c8.jpeg)
        let gothamMemeImg = null;
        const getGothamMemeImage = () => {
            if (typeof Image === "undefined") return null;
            if (!gothamMemeImg) {
                gothamMemeImg = new Image();
                gothamMemeImg._triedFallback = false;
                gothamMemeImg.onerror = () => {
                    if (!gothamMemeImg._triedFallback) {
                        gothamMemeImg._triedFallback = true;
                        gothamMemeImg.src = "/assets/aistudio/images__7__1a6c10c8.jpeg";
                    }
                };
                gothamMemeImg.src = "public/assets/aistudio/images__7__1a6c10c8.jpeg";
            }
            return gothamMemeImg;
        };

        // Baby Magnus portrait face lazy loader (/assets/aistudio/magnus_face.jpg)
        let babyMagnusFaceImg = null;
        const getBabyMagnusFaceImage = () => {
            if (typeof Image === "undefined") return null;
            if (!babyMagnusFaceImg) {
                babyMagnusFaceImg = new Image();
                babyMagnusFaceImg._triedFallback = false;
                babyMagnusFaceImg.onerror = () => {
                    if (!babyMagnusFaceImg._triedFallback) {
                        babyMagnusFaceImg._triedFallback = true;
                        babyMagnusFaceImg.src = "/assets/aistudio/magnus_face.jpg";
                    }
                };
                babyMagnusFaceImg.src = "public/assets/aistudio/magnus_face.jpg";
            }
            return babyMagnusFaceImg;
        };

        const drawBabyMagnusModel = (targetCtx, bc, cyc = 0) => {
            if (!targetCtx || !bc) return;
            const facing = bc.facing >= 0 ? 1 : -1;
            const bob = Math.sin(cyc * 0.45) * 2.5;
            const swing = bc.swingT > 0 ? Math.sin((1 - bc.swingT / 8) * Math.PI) : 0;
            const kick = Math.sin(cyc * 0.55) * 4;
            targetCtx.save();
            targetCtx.translate(bc.x, bc.y + bob);

            // Golden aura glow behind Baby Magnus
            if (typeof simulation !== "undefined" && simulation.fx && simulation.fx.drawGlow) {
                simulation.fx.drawGlow(targetCtx, 0, -10, 46, 250, 204, 21, 0.5);
            } else {
                const aura = targetCtx.createRadialGradient(0, -10, 6, 0, -10, 46);
                aura.addColorStop(0, "rgba(250, 204, 21, 0.48)");
                aura.addColorStop(1, "rgba(250, 204, 21, 0)");
                targetCtx.fillStyle = aura;
                targetCtx.beginPath();
                targetCtx.arc(0, -10, 46, 0, TAU);
                targetCtx.fill();
            }

            // Tiny dark toddler legs & shoes kicking mid-charge
            targetCtx.lineCap = "round";
            targetCtx.strokeStyle = "#1e293b";
            targetCtx.lineWidth = 5.5;
            targetCtx.beginPath();
            targetCtx.moveTo(-6, 10);
            targetCtx.lineTo(-9 - kick * 0.6, 20);
            targetCtx.moveTo(6, 10);
            targetCtx.lineTo(9 + kick * 0.6, 20);
            targetCtx.stroke();
            targetCtx.fillStyle = "#0f172a";
            targetCtx.beginPath();
            targetCtx.ellipse(-10 - kick * 0.6, 22, 4.5, 3, 0, 0, TAU);
            targetCtx.ellipse(10 + kick * 0.6, 22, 4.5, 3, 0, 0, TAU);
            targetCtx.fill();

            // Little baby suit torso + tiny necktie + pacifier/collar trim
            targetCtx.fillStyle = "#1e293b";
            targetCtx.strokeStyle = "#fde047";
            targetCtx.lineWidth = 2;
            targetCtx.beginPath();
            if (typeof targetCtx.roundRect === "function") targetCtx.roundRect(-12, -8, 24, 21, 8);
            else targetCtx.rect(-12, -8, 24, 21);
            targetCtx.fill();
            targetCtx.stroke();

            // White shirt V + gold grandmaster tie
            targetCtx.fillStyle = "#f8fafc";
            targetCtx.beginPath();
            targetCtx.moveTo(-5, -8);
            targetCtx.lineTo(5, -8);
            targetCtx.lineTo(0, 3);
            targetCtx.closePath();
            targetCtx.fill();
            targetCtx.fillStyle = "#facc15";
            targetCtx.beginPath();
            targetCtx.moveTo(-2, -6);
            targetCtx.lineTo(2, -6);
            targetCtx.lineTo(1.5, 6);
            targetCtx.lineTo(0, 9);
            targetCtx.lineTo(-1.5, 6);
            targetCtx.closePath();
            targetCtx.fill();

            // Little baby arms + punching fist extending toward enemy
            const punchDist = 14 + swing * 18;
            targetCtx.strokeStyle = "#1e293b";
            targetCtx.lineWidth = 5;
            targetCtx.beginPath();
            targetCtx.moveTo(-facing * 9, -2);
            targetCtx.lineTo(-facing * 16, 4);
            targetCtx.stroke();
            targetCtx.beginPath();
            targetCtx.moveTo(facing * 9, -2);
            targetCtx.lineTo(facing * punchDist, -2 - swing * 4);
            targetCtx.stroke();

            // Oversized golden punching glove/fist
            const fx = facing * punchDist;
            const fy = -2 - swing * 4;
            targetCtx.beginPath();
            targetCtx.arc(fx, fy, 6.5 + swing * 2.5, 0, TAU);
            targetCtx.fillStyle = "#fde047";
            targetCtx.fill();
            targetCtx.strokeStyle = "#0f172a";
            targetCtx.lineWidth = 2;
            targetCtx.stroke();

            // Slash shockwave arc when Baby Magnus lands a strike
            if (bc.swingT > 0) {
                targetCtx.beginPath();
                targetCtx.arc(facing * 8, -4, 30 + swing * 10, facing > 0 ? -0.9 : Math.PI - 0.9, facing > 0 ? 0.9 : Math.PI + 0.9);
                targetCtx.strokeStyle = "rgba(254, 240, 138, 0.92)";
                targetCtx.lineWidth = 4.5;
                targetCtx.stroke();
            }

            // Oversized chibi head using actual Magnus portrait photo
            const headY = -24;
            const headR = 18;
            targetCtx.save();
            targetCtx.beginPath();
            targetCtx.arc(0, headY, headR, 0, TAU);
            targetCtx.fillStyle = "#fde68a";
            targetCtx.fill();
            targetCtx.clip();
            const faceImg = getBabyMagnusFaceImage();
            if (faceImg && faceImg.complete && faceImg.naturalWidth > 0 && faceImg.naturalHeight > 0) {
                if (facing < 0) targetCtx.scale(-1, 1);
                targetCtx.drawImage(faceImg, -headR, headY - headR, headR * 2, headR * 2);
            } else {
                // Clean vector fallback only while image loads
                targetCtx.fillStyle = "#0f172a";
                targetCtx.beginPath();
                targetCtx.arc(-5, headY - 1, 2.4, 0, TAU);
                targetCtx.arc(5, headY - 1, 2.4, 0, TAU);
                targetCtx.fill();
            }
            targetCtx.restore();
            targetCtx.beginPath();
            targetCtx.arc(0, headY, headR, 0, TAU);
            targetCtx.strokeStyle = "#facc15";
            targetCtx.lineWidth = 2.6;
            targetCtx.stroke();

            // Tiny baby pacifier & crown badge
            targetCtx.beginPath();
            targetCtx.arc(facing * 2.5, headY + 9, 3.6, 0, TAU);
            targetCtx.fillStyle = "#38bdf8";
            targetCtx.fill();
            targetCtx.strokeStyle = "#0f172a";
            targetCtx.lineWidth = 1.5;
            targetCtx.stroke();

            targetCtx.restore();
        };

        // Goku spiky Saiyan hair crown & form-tinted eyes inside m.skin.defaultDraw (head radius 30)
        const isGokuVisualActive = () => !!(hasClassRuntime("goku") || ownsClassField("goku"));
        const drawGokuHeadDetails = () => {
            if (typeof ctx === "undefined" || typeof m === "undefined") return;
            const gk = rt.goku;
            const tObj = getGokuTierObj(gk.tier);
            const dir = Math.cos(Number.isFinite(m.angle) ? m.angle : 0) >= 0 ? 1 : -1;
            const flare = gk.tier >= 1 ? Math.min(1.38, 1 + gk.tier * 0.08) : 0.92;
            ctx.save();
            ctx.scale(1, dir);

            // Spiky Saiyan crown sweeping upward & back from brow without blocking the eye at (15, 0)
            ctx.beginPath();
            ctx.moveTo(14, -22);
            ctx.lineTo(2, -39 * flare);
            ctx.lineTo(-2, -29);
            ctx.lineTo(-14, -46 * flare);
            ctx.lineTo(-14, -31);
            ctx.lineTo(-32 * flare, -38 * flare);
            ctx.lineTo(-23, -21);
            ctx.lineTo(-42 * flare, -18 * flare);
            ctx.lineTo(-26, -6);
            ctx.lineTo(-39 * flare, 4);
            ctx.lineTo(-24, 11);
            if (gk.tier === 3) {
                // Iconic Super Saiyan 3 long golden mane spikes cascading backward
                ctx.lineTo(-56, 16);
                ctx.lineTo(-34, 21);
                ctx.lineTo(-50, 29);
                ctx.lineTo(-20, 24);
            } else {
                ctx.lineTo(-32 * flare, 18);
                ctx.lineTo(-16, 20);
            }
            ctx.quadraticCurveTo(-8, -2, 14, -22);
            ctx.closePath();
            ctx.fillStyle = tObj.hairColor;
            ctx.fill();
            ctx.strokeStyle = gk.tier === 0 ? "#1e293b" : (gk.tier >= 5 ? "#cbd5e1" : "#0f172a");
            ctx.lineWidth = 2.1;
            ctx.lineJoin = "round";
            ctx.stroke();

            // Two front brow bangs framing the face
            ctx.beginPath();
            ctx.moveTo(10, -23);
            ctx.lineTo(22, -13);
            ctx.lineTo(13, -10);
            ctx.lineTo(21, -4);
            ctx.lineTo(9, -6);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // Radiant Saiyan / Ultra Instinct eye iris
            if (gk.tier > 0) {
                ctx.beginPath();
                ctx.arc(15, 0, 7.6, 0, TAU);
                ctx.fillStyle = tObj.auraColor;
                ctx.fill();
                ctx.beginPath();
                ctx.arc(15, 0, 4.3, 0, TAU);
                ctx.fillStyle = tObj.eyeColor;
                ctx.fill();
                ctx.beginPath();
                ctx.arc(16, -0.5, 1.8, 0, TAU);
                ctx.fillStyle = "#ffffff";
                ctx.fill();
            }
            ctx.restore();
        };

        // Class Field Steppers (modes 20..25)
        const onFieldExit = (modeIdx) => {
            if (modeIdx === 20) {
                rt.saitama.prevFieldInput = false;
            } else if (modeIdx === 21) {
                rt.hakari.shutterActive = false;
                rt.hakari.shutterHeld = false;
                rt.hakari.shutterPrevInput = false;
            } else if (modeIdx === 22) {
                rt.magnus.zonePrevInput = false;
                rt.magnus.zoneBoostT = 0;
            } else if (modeIdx === 23) {
                rt.tank.transformPrevInput = false;
                rt.tank.transformGoal = 0;
            } else if (modeIdx === 24) {
                rt.jayden.laserPrevInput = false;
                rt.jayden.laserActive = false;
            } else if (modeIdx === 25) {
                rt.goku.channeling = false;
                rt.goku.meter = 0;
                rt.goku.tier = 0;
            }
        };
        const stepCasualDodgeField = (canManualInput) => {
            if (!hasClassRuntime("saitama") && !ownsClassField("saitama")) return false;
            const sa = rt.saitama;
            const down = !!canManualInput;
            const justPressed = down && !sa.prevFieldInput;
            sa.prevFieldInput = down;
            const unlimited = isUnlimitedEnergyActive();
            if (justPressed && sa.manualCd <= 0 && typeof m !== "undefined" && m.pos && (unlimited || m.energy >= SAITAMA_CONFIG.casualDodge.energyCost)) {
                if (!unlimited) m.spendEnergy(SAITAMA_CONFIG.casualDodge.energyCost);
                sa.manualCd = SAITAMA_CONFIG.casualDodge.manualCooldownFrames;
                const dir = (typeof input !== "undefined" && input.left) ? -1 : ((typeof input !== "undefined" && input.right) ? 1 : (Math.cos(m.angle || 0) >= 0 ? -1 : 1));
                for (let k = 0; k < 3; k++) {
                    sa.afterimages.push({ x: m.pos.x + dir * k * 14, y: m.pos.y, t: 18 - k * 3, maxT: 18 });
                }
                if (typeof player !== "undefined" && player.velocity && typeof Matter !== "undefined" && Matter.Body) {
                    Matter.Body.setVelocity(player, { x: dir * 13, y: Math.min(player.velocity.y, -2.5) });
                }
                m.immuneCycle = Math.max(m.immuneCycle || 0, (m.cycle || 0) + 12);
                playPachinkoChime("dodge");
            }
            return sa.dodgeCd <= 0 && sa.dodgeHits > 0;
        };
        const tryAutoCasualDodge = (source = null) => {
            if (!hasClassRuntime("saitama") && !ownsClassField("saitama")) return false;
            const sa = rt.saitama;
            if (sa.dodgeCd > 0 || sa.dodgeHits <= 0) return false;
            sa.dodgeHits = Math.max(0, sa.dodgeHits - 1);
            if (typeof m !== "undefined" && m.pos) {
                let away = (m.angle || 0) + Math.PI * 0.5;
                if (source && source.position) {
                    away = Math.atan2(m.pos.y - source.position.y, m.pos.x - source.position.x) + (Math.random() < 0.5 ? 1 : -1) * 0.9;
                }
                const dx = Math.cos(away);
                const dy = Math.sin(away);
                for (let k = 0; k < 3; k++) {
                    sa.afterimages.push({ x: m.pos.x - dx * k * 14, y: m.pos.y - dy * k * 10, t: 22 - k * 4, maxT: 22 });
                }
                if (typeof player !== "undefined" && typeof Matter !== "undefined" && Matter.Body) {
                    Matter.Body.setVelocity(player, { x: dx * 10, y: Math.min(2, dy * 6 - 2) });
                }
                m.immuneCycle = Math.max(m.immuneCycle || 0, (m.cycle || 0) + SAITAMA_CONFIG.casualDodge.invulnFrames);
                floatingLabel({ x: m.pos.x, y: m.pos.y - 36 }, sa.dodgeHits > 0 ? "CASUAL DODGE" : "DODGE CD", "rgba(250, 204, 21,", 22);
                flash(m.pos.x, m.pos.y, 46, "rgba(250, 204, 21, 0.45)", 7);
                playPachinkoChime("dodge");
            }
            if (sa.dodgeHits <= 0) sa.dodgeCd = SAITAMA_CONFIG.casualDodge.cooldownFrames;
            return true;
        };
        const tryBlockWithShutter = (source = null) => {
            if (!hasClassRuntime("hakari") && !ownsClassField("hakari")) return false;
            const hk = rt.hakari;
            if (!hk.shutterActive || hk.shutterCd > 0 || hk.shutterHits <= 0) return false;
            const cyc = (typeof simulation !== "undefined" ? simulation.cycle : 0) | 0;
            const srcObj = source && typeof source === "object" ? source : null;
            const prevHit = srcObj ? (hk.shutterHitStamp.get(srcObj) || -999) : -999;
            if (srcObj && cyc - prevHit < 12) return true;
            if (srcObj) hk.shutterHitStamp.set(srcObj, cyc);
            hk.shutterHits = Math.max(0, hk.shutterHits - 1);
            if (typeof m !== "undefined" && m.pos) {
                flash(m.pos.x, m.pos.y, HAKARI_CONFIG.shutterGate.radius, "rgba(16, 185, 129, 0.55)", 7);
                playPachinkoChime("shutter");
            }
            if (hk.shutterHits <= 0) {
                hk.shutterActive = false;
                hk.shutterHeld = false;
                hk.shutterCd = HAKARI_CONFIG.shutterGate.cooldownFrames;
                if (typeof m !== "undefined" && m.pos) {
                    floatingLabel({ x: m.pos.x, y: m.pos.y - 40 }, "GATE BREAK", "rgba(16, 185, 129,", 20);
                }
            }
            return true;
        };
        const isUnlimitedEnergyActive = () => !!(hasClassRuntime("hakari") && rt.hakari.jackpotT > 0);
        const stepShutterGateField = (fieldDown, canField) => {
            if (!hasClassRuntime("hakari") && !ownsClassField("hakari")) return false;
            const hk = rt.hakari;
            const prev = !!hk.shutterPrevInput;
            const justPressed = !!(fieldDown && !prev && canField);
            hk.shutterPrevInput = !!fieldDown;
            if (!canField) {
                hk.shutterHeld = false;
            } else if (justPressed) {
                hk.shutterHeld = !hk.shutterHeld;
                if (hk.shutterHeld) {
                    hk.shutterSlamT = 14;
                    playPachinkoChime("shutter");
                }
            }
            if (!hk.shutterHeld || hk.shutterCd > 0 || hk.shutterHits <= 0 || typeof m === "undefined" || (m.energy <= 0.004 && !isUnlimitedEnergyActive())) {
                hk.shutterActive = false;
                hk.shutterHeld = false;
                return false;
            }
            hk.shutterActive = true;
            if (hk.shutterSlamT > 0) hk.shutterSlamT--;
            if (!isUnlimitedEnergyActive()) m.energy = Math.max(0, m.energy - HAKARI_CONFIG.shutterGate.energyPerFrame);
            const R = HAKARI_CONFIG.shutterGate.radius * (typeof tech !== "undefined" ? (tech.fieldRange || 1) : 1);
            if (typeof mob !== "undefined" && Array.isArray(mob) && typeof m.pos === "object") {
                for (let i = 0; i < mob.length; i++) {
                    const mb = mob[i];
                    if (!mb || !mb.alive || !mb.position) continue;
                    const dx = mb.position.x - m.pos.x;
                    const dy = mb.position.y - m.pos.y;
                    const d = Math.hypot(dx, dy) || 0.001;
                    const edge = R + (mb.radius || 18);
                    if (d < edge) {
                        const nx = dx / d;
                        const ny = dy / d;
                        if (mb.isMobBullet) {
                            mb.damage(Infinity, true);
                            tryBlockWithShutter(mb);
                        } else if (!mb.isBoss && (mb.mass || 4) < 6 && mb.velocity && typeof Matter !== "undefined" && Matter.Body) {
                            Matter.Body.setVelocity(mb, {
                                x: nx * HAKARI_CONFIG.shutterGate.bounceKnockback,
                                y: ny * HAKARI_CONFIG.shutterGate.bounceKnockback - 3,
                            });
                            tryBlockWithShutter(mb);
                        }
                    }
                }
            }
            if (typeof mobs !== "undefined" && Array.isArray(mobs._mimicShots) && typeof m.pos === "object") {
                for (let i = mobs._mimicShots.length - 1; i >= 0; i--) {
                    const ms = mobs._mimicShots[i];
                    if (!ms) continue;
                    if (Math.hypot(ms.x - m.pos.x, ms.y - m.pos.y) < R + (ms.r || 6)) {
                        mobs._mimicShots.splice(i, 1);
                        tryBlockWithShutter(ms);
                    }
                }
            }
            return true;
        };
        const stepPositionalPlayField = (fieldDown, canField) => {
            if (!hasClassRuntime("magnus") && !ownsClassField("magnus")) return false;
            const mg = rt.magnus;
            const prev = !!mg.zonePrevInput;
            const justPressed = !!(fieldDown && !prev && canField);
            mg.zonePrevInput = !!fieldDown;
            if (justPressed && typeof m !== "undefined" && m.pos && m.energy >= 0.08) {
                m.energy = Math.max(0, m.energy - 0.08);
                mg.zoneBoostT = 180;
                playPachinkoChime("chess");
                floatingLabel({ x: m.pos.x, y: m.pos.y - 34 }, "POSITION!", "rgba(226, 232, 240,", 20);
            }
            if (typeof m === "undefined" || !m.pos) return false;
            const ts = MAGNUS_CONFIG.positionalPlay.tileSize;
            const R = MAGNUS_CONFIG.positionalPlay.radius * (typeof tech !== "undefined" ? (tech.fieldRange || 1) : 1) * (mg.zoneBoostT > 0 ? 1.3 : 1);
            const pTileX = Math.floor(m.pos.x / ts);
            const pTileY = Math.floor(m.pos.y / ts);
            mg.onLightTile = ((pTileX + pTileY) & 1) === 0;
            if (typeof mob !== "undefined" && Array.isArray(mob)) {
                for (let i = 0; i < mob.length; i++) {
                    const mb = mob[i];
                    if (!mb || !mb.alive || !mb.position || mb.isMobBullet) continue;
                    if (Math.hypot(mb.position.x - m.pos.x, mb.position.y - m.pos.y) <= R + (mb.radius || 18)) {
                        const tx = Math.floor(mb.position.x / ts);
                        const ty = Math.floor(mb.position.y / ts);
                        if (((tx + ty) & 1) === 1) {
                            if (typeof mobs !== "undefined" && typeof mobs.statusSlow === "function") mobs.statusSlow(mb, 16);
                            if (mb.velocity && typeof Matter !== "undefined" && Matter.Body) {
                                const damp = mg.zoneBoostT > 0 ? 0.84 : 0.91;
                                Matter.Body.setVelocity(mb, { x: mb.velocity.x * damp, y: mb.velocity.y * damp });
                            }
                        }
                    }
                }
            }
            return true;
        };
        const stepTankTransformField = (fieldDown, canField) => {
            if (!hasClassRuntime("tank") && !ownsClassField("tank")) return false;
            const tk = rt.tank;
            const prev = !!tk.transformPrevInput;
            const justPressed = !!(fieldDown && !prev && canField);
            tk.transformPrevInput = !!fieldDown;
            if (justPressed) {
                tk.transformGoal = tk.transformGoal >= 0.5 ? 0 : 1;
                if (typeof m !== "undefined" && m.pos) {
                    floatingLabel({ x: m.pos.x, y: m.pos.y - 38 }, tk.transformGoal >= 0.5 ? "TRANSFORMING" : "REVERTING", "rgba(148, 163, 184,", 20);
                }
            }
            if (tk.transformGoal >= 0.5 && typeof m !== "undefined") {
                if (m.energy <= 0.002 && tk.siegeT <= 0) {
                    tk.transformGoal = 0;
                } else if (tk.siegeT <= 0) {
                    m.energy = Math.max(0, m.energy - TANK_CONFIG.transform.energyPerFrame);
                }
            }
            return tk.transformT >= 0.5 || tk.transformGoal >= 0.5;
        };
        const stepLaserEyesField = (fieldDown, canField) => {
            if (!hasClassRuntime("jayden") && !ownsClassField("jayden")) return false;
            const jd = rt.jayden;
            const cfg = JAYDEN_CONFIG.laserEyes;
            const prev = !!jd.laserPrevInput;
            const justPressed = !!(fieldDown && !prev && canField);
            jd.laserPrevInput = !!fieldDown;
            if (jd.laserGateT > 0) jd.laserGateT--;
            if (justPressed && jd.laserGateT <= 0 && typeof m !== "undefined" && m.pos) {
                if (jd.laserActive) {
                    jd.laserActive = false;
                    jd.laserGateT = cfg.toggleGateFrames;
                } else if (m.energy >= 0.04 || isUnlimitedEnergyActive()) {
                    jd.laserActive = true;
                    jd.memeFlashT = cfg.memeFlashFrames; // 0.5s full-screen GothamChess flash
                    jd.laserGateT = cfg.toggleGateFrames;
                    jd.laserAim = Number.isFinite(m.angle) ? m.angle : 0;
                    getGothamMemeImage();
                    setActionPose("jayden_laser_eyes", { explicitStyle: true, timer: 24, angle: jd.laserAim, accent: "#ef4444" });
                    playPachinkoChime("chess");
                }
            }
            if (!jd.laserActive || typeof m === "undefined" || !m.pos || (m.energy <= 0.002 && !isUnlimitedEnergyActive())) {
                jd.laserActive = false;
                return false;
            }
            if (!isUnlimitedEnergyActive()) {
                m.energy = Math.max(0, m.energy - cfg.energyPerFrame);
            }
            const targetAng = Number.isFinite(m.angle) ? m.angle : jd.laserAim;
            const dAng = Math.atan2(Math.sin(targetAng - jd.laserAim), Math.cos(targetAng - jd.laserAim));
            jd.laserAim += dAng * cfg.sweepRate;

            const origin = { x: m.pos.x + Math.cos(jd.laserAim) * 14, y: m.pos.y - 10 + Math.sin(jd.laserAim) * 8 };
            const range = cfg.beamRange * (typeof tech !== "undefined" ? (tech.fieldRange || 1) : 1);
            let endPt = { x: origin.x + Math.cos(jd.laserAim) * range, y: origin.y + Math.sin(jd.laserAim) * range };
            let wallHit = null;
            if (typeof vertexCollision === "function" && typeof map !== "undefined") {
                const hit = vertexCollision(origin, endPt, [map]);
                if (hit && hit.dist2 < Infinity) {
                    wallHit = hit;
                    endPt = { x: hit.x, y: hit.y };
                }
            }
            const segDist = (px, py, x1, y1, x2, y2) => {
                const vx = x2 - x1;
                const vy = y2 - y1;
                const len2 = vx * vx + vy * vy || 1;
                const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / len2));
                return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
            };
            const cyc = typeof simulation !== "undefined" ? simulation.cycle : 0;
            if (cyc % 4 === 0 && typeof destructibleTerrain !== "undefined") {
                const wallDmg = Math.max(1.1, cfg.tickDamage * 2.2 * (typeof m.damageDone === "number" ? m.damageDone : 1));
                destructibleTerrain.damageSegment(origin, endPt, 14, wallDmg, { type: "laser" });
                if (wallHit) {
                    destructibleTerrain.breakWall(endPt, 32, wallDmg * 1.15, "laser");
                }
            }
            if (typeof mob !== "undefined" && Array.isArray(mob)) {
                for (let i = 0; i < mob.length; i++) {
                    const mb = mob[i];
                    if (!mb || !mb.alive || !mb.position) continue;
                    if (Number.isFinite(mb._jaydenAllyUntil) && mb._jaydenAllyUntil > cyc) continue;
                    const dist = segDist(mb.position.x, mb.position.y, origin.x, origin.y, endPt.x, endPt.y);
                    if (dist <= (mb.radius || 18) + 18) {
                        if (mb.isMobBullet) {
                            mb.damage(Infinity, true);
                        } else if (cyc % 4 === 0) {
                            const dmg = cfg.tickDamage * (typeof m.damageDone === "number" ? m.damageDone : 1);
                            if (typeof b !== "undefined" && b.hitMob) b.hitMob(mb, dmg, mb.position, { flashColor: "rgba(239,68,68,0.65)" });
                            else mb.damage(dmg, false, mb.position, true);
                        }
                    }
                }
            }
            if (typeof mobs !== "undefined" && Array.isArray(mobs._mimicShots)) {
                for (let i = mobs._mimicShots.length - 1; i >= 0; i--) {
                    const ms = mobs._mimicShots[i];
                    if (!ms) continue;
                    if (segDist(ms.x, ms.y, origin.x, origin.y, endPt.x, endPt.y) <= (ms.r || 6) + 16) {
                        mobs._mimicShots.splice(i, 1);
                    }
                }
            }
            return true;
        };
        const stepKiAscensionField = (fieldDown, canField) => {
            if (!hasClassRuntime("goku") && !ownsClassField("goku")) return false;
            const gk = rt.goku;
            const cfg = GOKU_CONFIG.kiAscension;
            const crouchDown = typeof input !== "undefined" && !!input.down;
            if (fieldDown && crouchDown && canField && gk.stepDownCd <= 0) {
                if (gk.tier > 0 || gk.meter > 0) {
                    gk.channeling = false;
                    gk.meter = 0;
                    gk.tier = 0;
                    gk.stepDownCd = cfg.stepDownCooldownFrames;
                    if (typeof m !== "undefined") {
                        m.fieldMeterColor = getGokuTierObj(0).accent;
                        if (m.pos) {
                            flash(m.pos.x, m.pos.y, 64, "rgba(226, 232, 240, 0.45)", 8);
                            floatingLabel({ x: m.pos.x, y: m.pos.y - 38 }, "POWER DOWN", "rgba(226, 232, 240,", 22);
                        }
                        if (typeof m.setMovement === "function") m.setMovement();
                    }
                    if (typeof b !== "undefined" && typeof b.setFireCD === "function") {
                        try { b.setFireCD(); } catch (e) {}
                    }
                }
                return false;
            }
            const unlimited = isUnlimitedEnergyActive();
            if (fieldDown && !crouchDown && canField && typeof m !== "undefined") {
                if (gk.meter < 1) {
                    const nextIdx = Math.min(cfg.tiers.length - 1, gk.tier + 1);
                    const curTierObj = cfg.tiers[gk.tier] || cfg.tiers[0];
                    const nextTierObj = cfg.tiers[nextIdx] || curTierObj;
                    const maxEn = Number(m.maxEnergy) || 1;
                    if (!unlimited && maxEn + 1e-4 < (nextTierObj.reqMaxEnergy || 0)) {
                        gk.channeling = false;
                        gk.meter = Math.max(gk.meter, curTierObj.minMeter || 0);
                        if (gk.gateWarnCd <= 0) {
                            gk.gateWarnCd = 90;
                            if (m.pos) {
                                floatingLabel({ x: m.pos.x, y: m.pos.y - 40 }, `NEED ${Math.round((nextTierObj.reqMaxEnergy || 0) * 100)} MAX EN FOR ${nextTierObj.short}`, "rgba(248, 250, 252,", 20);
                            }
                        }
                        return gk.tier > 0;
                    }
                    const stageSpan = Math.max(0.05, (nextTierObj.minMeter || 1) - (curTierObj.minMeter || 0));
                    const stageFrames = Math.max(30, Number(nextTierObj.stageFrames) || 90);
                    const gainPerFrame = stageSpan / stageFrames;
                    const energyPerFrame = Math.max(0.002, (Number(nextTierObj.stageEnergyCost) || 1.0) / stageFrames);
                    if (!unlimited && (Number(m.energy) || 0) < energyPerFrame) {
                        gk.channeling = false;
                        return gk.tier > 0;
                    }
                    gk.channeling = true;
                    if (!unlimited) {
                        const costMult = Math.max(0.5, (m.classSystem && typeof m.classSystem.getEnergyCostMult === "function" ? m.classSystem.getEnergyCostMult() : 1) || 1);
                        m.spendEnergy(energyPerFrame / costMult);
                    }
                    const prevTier = gk.tier;
                    gk.meter = Math.min(nextTierObj.minMeter || 1, gk.meter + gainPerFrame);
                    const resolvedTier = resolveGokuTierFromMeter(gk.meter);
                    if (resolvedTier !== prevTier) {
                        gk.tier = resolvedTier;
                        const tObj = getGokuTierObj(resolvedTier);
                        gk.auraShockT = 20;
                        m.fieldMeterColor = tObj.accent;
                        if (m.pos) {
                            flash(m.pos.x, m.pos.y, 120 + resolvedTier * 18, tObj.auraColor, 11);
                            floatingLabel({ x: m.pos.x, y: m.pos.y - 44 }, tObj.name.toUpperCase() + "!", "rgba(250, 204, 21,", 28);
                        }
                        playPachinkoChime("jackpot");
                        if (typeof m.setMovement === "function") m.setMovement();
                        if (typeof b !== "undefined" && typeof b.setFireCD === "function") {
                            try { b.setFireCD(); } catch (e) {}
                        }
                    }
                } else {
                    gk.channeling = true;
                }
            } else {
                gk.channeling = false;
            }
            return gk.tier > 0 || gk.channeling;
        };

        const getClassHudState = () => {
            const cid = getActiveClsObj() ? rt.activeClassId : (
                hasClassRuntime("gojo") ? "gojo" :
                hasClassRuntime("saitama") ? "saitama" :
                hasClassRuntime("hakari") ? "hakari" :
                hasClassRuntime("magnus") ? "magnus" :
                hasClassRuntime("tank") ? "tank" :
                hasClassRuntime("jayden") ? "jayden" :
                hasClassRuntime("goku") ? "goku" : null
            );
            const gHud = getGojoHudState();
            if (!cid && !gHud.active) return { active: false };
            const fieldId = typeof m !== "undefined" ? m.fieldMode : 0;
            const res = {
                active: true,
                classId: cid,
                defBadge: null,
                fieldMeter: null,
                weapons: Object.assign({}, gHud.weapons || {}),
                infinity: gHud.infinity || null,
            };
            const mkW = (cd, maxCd, chargeRatio = 0, chargeColor = "#38bdf8") => ({
                cdFrames: Math.max(0, cd || 0),
                cdMax: Math.max(1, maxCd || 1),
                cdRatio: cd > 0 ? Math.min(1, cd / Math.max(1, maxCd || 1)) : 0,
                cdSec: Math.max(0, (cd || 0) / 60),
                chargeRatio: Math.max(0, Math.min(1, chargeRatio || 0)),
                chargeColor,
            });
            if (hasGojoRuntime() && gHud.infinity) {
                const inf = gHud.infinity;
                res.defBadge = {
                    label: "Infinity",
                    text: inf.cdFrames > 0 ? `CD ${inf.cdSec.toFixed(1)}s` : `${inf.hitsRemaining}/${inf.maxHits}`,
                    active: inf.active,
                    color: "#7dd3fc",
                };
            }
            if (hasClassRuntime("saitama")) {
                const sa = rt.saitama;
                if (fieldId === 20 || cid === "saitama") {
                    res.defBadge = {
                        label: "Dodge",
                        text: sa.dodgeCd > 0 ? `CD ${(sa.dodgeCd / 60).toFixed(1)}s` : `${sa.dodgeHits}/${SAITAMA_CONFIG.casualDodge.maxHits}`,
                        active: sa.dodgeCd <= 0,
                        color: "#facc15",
                    };
                }
                res.weapons["normal punch"] = mkW(sa.punchCd, SAITAMA_CONFIG.normalPunch.cooldownFrames, sa.punchWindupT > 0 ? 1 - sa.punchWindupT / SAITAMA_CONFIG.normalPunch.windupFrames : 0, "#facc15");
                res.weapons["consecutive normal punches"] = mkW(0, 1, sa.consecutiveActive ? 1 : 0, "#fbbf24");
                res.weapons["serious punch"] = mkW(sa.seriousCd, SAITAMA_CONFIG.seriousPunch.cooldownFrames, sa.seriousWindupT > 0 ? 1 - sa.seriousWindupT / SAITAMA_CONFIG.seriousPunch.windupFrames : 0, "#ef4444");
                res.weapons["serious sneeze"] = mkW(sa.sneezeCd, SAITAMA_CONFIG.seriousSneeze.cooldownFrames, sa.sneezeWindupT > 0 ? 1 - sa.sneezeWindupT / SAITAMA_CONFIG.seriousSneeze.windupFrames : 0, "#f8fafc");
            }
            if (hasClassRuntime("hakari")) {
                const hk = rt.hakari;
                const maxH = HAKARI_CONFIG.shutterGate.maxHits + (hk.reachT > 0 ? HAKARI_CONFIG.shutterGate.reachBonusHits : 0);
                if (fieldId === 21 || cid === "hakari") {
                    res.defBadge = {
                        label: "Shutter",
                        text: hk.shutterCd > 0 ? `CD ${(hk.shutterCd / 60).toFixed(1)}s` : `${hk.shutterHits}/${maxH}`,
                        active: hk.shutterActive,
                        color: "#10b981",
                    };
                }
                res.fieldMeter = {
                    label: hk.jackpotT > 0 ? `JACKPOT ${Math.ceil(hk.jackpotT / 60)}s` : (hk.reachT > 0 ? `REACH ${Math.ceil(hk.reachT / 60)}s` : `Luck ${Math.round(hk.luck * 100)}%`),
                    ratio: hk.jackpotT > 0 ? hk.jackpotT / HAKARI_CONFIG.idleDeathGamble.jackpotDurationFrames : hk.luck,
                    color: hk.jackpotT > 0 ? "#facc15" : (hk.reachT > 0 ? "#ec4899" : "#10b981"),
                };
                res.weapons["pachinko ball"] = mkW(hk.ballCd, HAKARI_CONFIG.pachinkoBall.cooldownFrames, 0, "#10b981");
                res.weapons["slot spin"] = mkW(hk.slotCd, HAKARI_CONFIG.slotSpin.cooldownFrames, hk.slotSpinT > 0 ? 1 - hk.slotSpinT / HAKARI_CONFIG.slotSpin.spinFrames : 0, "#f59e0b");
                res.weapons["riichi reach"] = mkW(hk.reachCd, HAKARI_CONFIG.riichiReach.cooldownFrames, hk.reachT > 0 ? hk.reachT / HAKARI_CONFIG.riichiReach.durationFrames : 0, "#ec4899");
                res.weapons["idle death gamble"] = mkW(hk.domainCd, HAKARI_CONFIG.idleDeathGamble.cooldownFrames, hk.jackpotT > 0 ? hk.jackpotT / HAKARI_CONFIG.idleDeathGamble.jackpotDurationFrames : 0, "#facc15");
            }
            if (hasClassRuntime("magnus")) {
                const mg = rt.magnus;
                if (fieldId === 22 || cid === "magnus") {
                    res.defBadge = {
                        label: mg.onLightTile ? "Light Sq" : "Dark Sq",
                        text: mg.zoneBoostT > 0 ? `BOOST ${(mg.zoneBoostT / 60).toFixed(1)}s` : (mg.onLightTile ? "+Regen" : "Slowing"),
                        active: true,
                        color: mg.onLightTile ? "#f8fafc" : "#94a3b8",
                    };
                }
                res.weapons["knight's gambit"] = mkW(mg.knightCd, MAGNUS_CONFIG.knightsGambit.cooldownFrames, 0, "#e2e8f0");
                res.weapons["bishop's diagonal"] = mkW(mg.bishopCd, MAGNUS_CONFIG.bishopsDiagonal.cooldownFrames, 0, "#93c5fd");
                res.weapons["rook's castle"] = mkW(mg.rookCd, MAGNUS_CONFIG.rooksCastle.cooldownFrames, 0, "#cbd5e1");
                res.weapons["checkmate"] = mkW(mg.checkmateCd, MAGNUS_CONFIG.checkmate.cooldownFrames, mg.checkmateWindupT > 0 ? 1 - mg.checkmateWindupT / MAGNUS_CONFIG.checkmate.windupFrames : 0, "#facc15");
                res.weapons["baby magnus gambit"] = mkW(mg.babyCd, MAGNUS_CONFIG.babyMagnus.cooldownFrames, mg.babyAscentT > 0 ? 1 - mg.babyAscentT / MAGNUS_CONFIG.babyMagnus.ascentFrames : 0, "#fde047");
            }
            if (hasClassRuntime("tank")) {
                const tk = rt.tank;
                const pct = Math.round(Math.min(1, tk.transformT) * 100);
                if (fieldId === 23 || cid === "tank") {
                    res.defBadge = {
                        label: tk.siegeT > 0 ? "SIEGE" : "Morph",
                        text: tk.siegeT > 0 ? `${(tk.siegeT / 60).toFixed(1)}s` : `${pct}%`,
                        active: tk.transformT >= 0.5,
                        color: tk.siegeT > 0 ? "#f97316" : "#94a3b8",
                    };
                }
                res.fieldMeter = {
                    label: tk.siegeT > 0 ? `SIEGE ${(tk.siegeT / 60).toFixed(1)}s` : `Chassis ${pct}%`,
                    ratio: Math.min(1, tk.transformT),
                    color: tk.siegeT > 0 ? "#f97316" : "#64748b",
                };
                res.weapons["cannon"] = mkW(tk.cannonCd, TANK_CONFIG.cannon.cooldownFrames, 0, "#94a3b8");
                res.weapons["treads"] = mkW(tk.treadsCd, TANK_CONFIG.treads.cooldownFrames, tk.treadsDashT > 0 ? tk.treadsDashT / TANK_CONFIG.treads.dashFrames : 0, "#cbd5e1");
                res.weapons["barrage"] = mkW(tk.barrageCd, TANK_CONFIG.barrage.cooldownFrames, tk.barrageT > 0 ? tk.barrageT / TANK_CONFIG.barrage.durationFrames : 0, "#f59e0b");
                res.weapons["siege mode"] = mkW(tk.siegeCd, TANK_CONFIG.siegeMode.cooldownFrames, tk.siegeT > 0 ? tk.siegeT / TANK_CONFIG.siegeMode.durationFrames : 0, "#f97316");
            }
            if (hasClassRuntime("jayden")) {
                const jd = rt.jayden;
                if (fieldId === 24 || cid === "jayden") {
                    res.defBadge = {
                        label: "Laser",
                        text: jd.laserActive ? "LASERS ON" : "Ready",
                        active: jd.laserActive,
                        color: "#ef4444",
                    };
                }
                if (jd.hateHordeT > 0) {
                    res.fieldMeter = {
                        label: `FISCHER HORDE ${(jd.hateHordeT / 60).toFixed(1)}s`,
                        ratio: jd.hateHordeT / JAYDEN_CONFIG.iHateChess.hordeDurationFrames,
                        color: "#ef4444",
                    };
                } else if (jd.laserActive) {
                    res.fieldMeter = {
                        label: "LASER EYES ACTIVE",
                        ratio: 1,
                        color: "#ef4444",
                    };
                } else if (jd.laptopT > 0) {
                    res.fieldMeter = {
                        label: `SINDAROV vs GUKESH ${(jd.laptopT / 60).toFixed(1)}s`,
                        ratio: jd.laptopT / JAYDEN_CONFIG.sindarovGukeshLaptop.durationFrames,
                        color: "#fb923c",
                    };
                }
                res.weapons["stop distracting me!"] = mkW(jd.blobCd, JAYDEN_CONFIG.stopDistractingMe.cooldownFrames, 0, "#f97316");
                res.weapons["you should watch the sindarov vs gukesh game!"] = mkW(jd.laptopCd, JAYDEN_CONFIG.sindarovGukeshLaptop.cooldownFrames, jd.laptopT > 0 ? jd.laptopT / JAYDEN_CONFIG.sindarovGukeshLaptop.durationFrames : 0, "#fb923c");
                res.weapons["stalemate"] = mkW(jd.stalemateCd, JAYDEN_CONFIG.stalemate.cooldownFrames, jd.stalemateT > 0 ? jd.stalemateT / JAYDEN_CONFIG.stalemate.durationFrames : 0, "#f8fafc");
                res.weapons["free will is a illusion"] = mkW(jd.freeWillCd, JAYDEN_CONFIG.freeWillIsAnIllusion.cooldownFrames, jd.freeWillBeamT > 0 ? jd.freeWillBeamT / 18 : 0, "#d946ef");
                res.weapons["i hate chess"] = mkW(jd.hateCd, JAYDEN_CONFIG.iHateChess.cooldownFrames, jd.hateHordeT > 0 ? jd.hateHordeT / JAYDEN_CONFIG.iHateChess.hordeDurationFrames : 0, "#ef4444");
            }
            if (hasClassRuntime("goku")) {
                const gk = rt.goku;
                const tObj = getGokuTierObj(gk.tier);
                const tiers = GOKU_CONFIG.kiAscension.tiers;
                const nextTierObj = gk.tier < tiers.length - 1 ? tiers[gk.tier + 1] : null;
                const maxEn = typeof m !== "undefined" ? (Number(m.maxEnergy) || 1) : 1;
                const lockedByMaxEn = !!(nextTierObj && maxEn + 1e-4 < (nextTierObj.reqMaxEnergy || 0) && !isUnlimitedEnergyActive());
                if (fieldId === 25 || cid === "goku") {
                    res.defBadge = {
                        label: "Form",
                        text: lockedByMaxEn
                            ? `${tObj.short} · ${nextTierObj.short}@${Math.round(nextTierObj.reqMaxEnergy * 100)}`
                            : `${tObj.short} ${Math.round(gk.meter * 100)}%`,
                        active: gk.tier > 0 || gk.channeling,
                        color: tObj.accent,
                    };
                }
                res.fieldMeter = {
                    label: lockedByMaxEn
                        ? `${tObj.short} · Need ${Math.round(nextTierObj.reqMaxEnergy * 100)} Max EN`
                        : `${tObj.short} · ${Math.round(gk.meter * 100)}%`,
                    ratio: Math.max(0, Math.min(1, gk.meter)),
                    color: tObj.accent,
                };
                res.weapons["ki blast"] = mkW(gk.blastCd, GOKU_CONFIG.kiBlast.cooldownFrames, gk.volleyCd > 0 ? 1 - gk.volleyCd / GOKU_CONFIG.kiBlast.volleyCooldownFrames : 0, tObj.accent);
                res.weapons["kamehameha"] = mkW(gk.kameCd, GOKU_CONFIG.kamehameha.cooldownFrames, gk.kameCharging ? gk.kameCharge : 0, "#38bdf8");
                res.weapons["instant transmission"] = mkW(gk.itCd, GOKU_CONFIG.instantTransmission.cooldownFrames, gk.empoweredT > 0 ? gk.empoweredT / GOKU_CONFIG.instantTransmission.empoweredWindowFrames : 0, "#fde047");
                res.weapons["spirit bomb"] = mkW(gk.spiritCd, GOKU_CONFIG.spiritBomb.cooldownFrames, gk.spiritCharging ? gk.spiritCharge : 0, "#60a5fa");
            }
            return res;
        };
        const getGojoHudStateLegacyWrap = () => {
            const h = getClassHudState();
            return h.active ? h : { active: false };
        };
        const updateClassCooldownHud = () => {
            if (typeof document === "undefined") return;
            const hud = getClassHudState();
            if (!hud.active) return;
            const overhaulOn = !!(typeof window !== "undefined" && window.ngonUI && typeof window.ngonUI.isEnabled === "function" && window.ngonUI.isEnabled());
            if (overhaulOn) return;
            const fmtTC = (s) => (typeof window !== "undefined" && window.ngonModBalance && typeof window.ngonModBalance.formatTitleCase === "function") ? window.ngonModBalance.formatTitleCase(s) : s;
            const fieldEl = document.getElementById("field");
            if (fieldEl && typeof m !== "undefined" && m.fieldUpgrades && m.fieldUpgrades[m.fieldMode]) {
                const fName = fmtTC(m.fieldUpgrades[m.fieldMode].name || "");
                const wantField = hud.defBadge ? `${fName} [${hud.defBadge.text}]` : fName;
                if (fieldEl.textContent !== wantField) fieldEl.textContent = wantField;
            }
            if (typeof b !== "undefined" && Array.isArray(b.inventory) && Array.isArray(b.guns)) {
                for (let i = 0; i < b.inventory.length; i++) {
                    const idx = b.inventory[i];
                    const gun = b.guns[idx];
                    const el = document.getElementById(String(idx));
                    if (!gun || !el) continue;
                    const ws = hud.weapons[gun.name];
                    let txt = `${fmtTC(gun.name)} - ${gun.ammo}`;
                    if (ws) {
                        if (ws.cdFrames > 0) txt += ` (${ws.cdSec.toFixed(1)}s)`;
                        else if (ws.chargeRatio > 0) txt += ` [${Math.round(ws.chargeRatio * 100)}%]`;
                    }
                    if (el.textContent !== txt) el.textContent = txt;
                }
            }
        };

        const removeExistingClassOrbs = () => {
            if (typeof powerUp === "undefined" || !Array.isArray(powerUp)) return;
            for (let i = powerUp.length - 1; i >= 0; i--) {
                if (powerUp[i] && powerUp[i].name === "classOrb") {
                    if (typeof Matter !== "undefined" && Matter.Composite && typeof engine !== "undefined" && engine.world) {
                        try { Matter.Composite.remove(engine.world, powerUp[i]); } catch (e) {}
                    }
                    powerUp.splice(i, 1);
                }
            }
        };
        const applyClassStats = (classId) => {
            const prevClassId = rt.activeClassId;
            const nextId = selectClassExclusive(rt.activeClassId, classId);
            const cls = nextId ? CLASS_BY_ID[nextId] : null;
            if (prevClassId && prevClassId !== nextId) {
                cancelClassStates({ resetCooldowns: true, resetUnlocks: true });
            }
            rt.activeClassId = nextId;
            rt.classDmgMult = cls ? (cls.damageMult || 1) : 1;

            if (cls && cls.id === "drone_swarm") grantSwarmBots();
            else revokeSwarmBots();

            if (cls && FIELD_BY_CLASS[cls.id] != null) {
                if (prevClassId !== cls.id) {
                    cancelClassStates({ resetCooldowns: true, resetUnlocks: true });
                }
                const targetField = FIELD_BY_CLASS[cls.id];
                if (typeof m !== "undefined" && Array.isArray(m.fieldUpgrades) && m.fieldUpgrades[targetField] && typeof m.setField === "function" && m.fieldMode !== targetField) {
                    m.setField(targetField);
                }
                syncClassLoadout(isClassExclusiveOrbClass(cls.id));
            } else if (prevClassId && FIELD_BY_CLASS[prevClassId] != null) {
                syncClassLoadout(false);
                if (typeof m !== "undefined" && FIELD_BY_CLASS[prevClassId] === m.fieldMode && typeof m.setField === "function") {
                    m.setField(0);
                }
            }

            if (typeof m !== "undefined") {
                if (typeof m.setMaxHealth === "function") {
                    m.setMaxHealth();
                } else {
                    if (m._baseMaxHealthBeforeClass == null) m._baseMaxHealthBeforeClass = m.maxHealth || 1;
                    const baseHp = m._baseMaxHealthBeforeClass || 1;
                    const ratio = Math.max(0.05, Math.min(1, (m.health || baseHp) / Math.max(0.1, m.maxHealth || 1)));
                    m.maxHealth = cls ? baseHp * (cls.maxHealthMult || 1) : baseHp;
                    m.health = Math.min(m.maxHealth, m.maxHealth * ratio);
                    try { simulation.updateHealthBar && simulation.updateHealthBar(); } catch (e) {}
                }
                if (typeof m.setMaxEnergy === "function") {
                    m.setMaxEnergy(false);
                }
                if (cls && cls.id === "goku") {
                    if (prevClassId !== "goku") {
                        m.energy = Math.max(m.energy || 0, m.maxEnergy || 1.5);
                    }
                } else if (prevClassId === "goku" && Number.isFinite(m.maxEnergy)) {
                    m.energy = Math.min(m.energy || 0, m.maxEnergy);
                }
                if (typeof m.setMovement === "function") m.setMovement();
                if (cls && cls.blocksWeapons && typeof m.fireCDcycle === "number") {
                    m.fireCDcycle = Math.max(m.fireCDcycle, (m.cycle || 0) + 12);
                }
            }
            if (typeof b !== "undefined" && typeof b.setFireCD === "function") {
                try { b.setFireCD(); } catch (e) {}
            }
            if (typeof window !== "undefined" && window.ngonMP && typeof window.ngonMP.setState === "function" && mpHasPeers()) {
                window.ngonMP.setState("classSkin", { id: rt.activeClassId || null });
            }
        };
        const selectClass = (classId) => {
            rt.orbPickedRun = true;
            removeExistingClassOrbs();
            applyClassStats(classId || null);
            if (typeof simulation !== "undefined" && typeof simulation.inGameConsole === "function") {
                if (classId && CLASS_BY_ID[classId]) {
                    const c = CLASS_BY_ID[classId];
                    simulation.inGameConsole(`<strong style="color:${c.color}">class: ${c.name}</strong> <em>// ${c.summary}</em>`);
                } else {
                    simulation.inGameConsole(`<strong>class: none</strong> <em>// standard chassis</em>`);
                }
            }
        };
        const resetRunState = () => {
            const presetRaw = isClassesEnabled() ? getPresetClass() : "none";
            const preset = presetRaw && presetRaw !== "none" ? presetRaw : null;
            revokeSwarmBots();
            cancelClassStates({ resetCooldowns: true, resetUnlocks: true });
            rt.activeClassId = null;
            rt.classDmgMult = 1;
            rt.siphonArcs = [];
            rt.medicPulses = [];
            rt.orbSpawnedRun = false;
            rt.orbPickedRun = !!preset;
            rt.lastGamblerMult = 1;
            rt.lastRunKey = "reset";
            if (!isClassesEnabled()) removeExistingClassOrbs();
            applyClassStats(preset);
        };
        const openClassPicker = () => {
            const grid = typeof document !== "undefined" ? document.getElementById("choose-grid") : null;
            if (!grid) return;
            const cols = typeof canvas !== "undefined" && canvas.width < 720 ? "1fr" : "repeat(auto-fit, minmax(310px, 1fr))";
            grid.classList.remove("choose-grid");
            grid.classList.add("choose-grid-no-images", "class-picker-grid");
            grid.style.gridTemplateColumns = cols;
            const escHtml = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[ch]));
            let html = `
                <div class="class-picker-header">
                    <div>
                        <div class="class-picker-title">Choose Your Class</div>
                        <div class="class-picker-subtitle">Pick 1 playstyle class for this run, or skip for standard n-gon stats.</div>
                    </div>
                    <button type="button" class="class-picker-skip" id="class-picker-skip">Skip / No Class</button>
                </div>
            `;
            const allowedClasses = getEnabledClasses();
            if (!allowedClasses.length) {
                selectClass(null);
                if (typeof powerUps !== "undefined" && typeof powerUps.endDraft === "function") powerUps.endDraft("classOrb", false);
                return;
            }
            for (const c of allowedClasses) {
                const active = rt.activeClassId === c.id;
                let descHtml = `<div class="class-picker-desc">`;
                if (Array.isArray(c.lines) && c.lines.length) {
                    for (const ln of c.lines) {
                        descHtml += `<div class="class-picker-line"><span class="class-picker-tag">${escHtml(ln.label)}:</span><span>${escHtml(ln.text)}</span></div>`;
                    }
                } else {
                    descHtml += `<div class="class-picker-line"><span>${escHtml(c.summary)}</span></div>`;
                }
                descHtml += `</div>`;
                html += `
                    <button type="button" class="class-picker-card${active ? " class-picker-card-active" : ""}" data-cid="${escHtml(c.id)}" style="--cls-accent:${escHtml(c.color)}">
                        <div class="class-picker-head">
                            <div class="class-picker-name"><span class="class-picker-swatch"></span><span>${escHtml(c.name)}</span></div>
                            <span class="class-picker-role">${escHtml(c.role)}</span>
                        </div>
                        ${descHtml}
                    </button>`;
            }
            grid.innerHTML = html;
            const finish = (cid) => {
                selectClass(cid);
                if (typeof powerUps !== "undefined" && typeof powerUps.endDraft === "function") {
                    powerUps.endDraft("classOrb", false);
                } else {
                    grid.classList.remove("class-picker-grid");
                    grid.style.visibility = "hidden";
                    grid.style.opacity = "0";
                    if (typeof simulation !== "undefined") {
                        simulation.isChoosing = false;
                        simulation.paused = false;
                    }
                }
            };
            const skipBtn = grid.querySelector("#class-picker-skip");
            if (skipBtn) skipBtn.addEventListener("click", () => finish(null));
            for (const btn of grid.querySelectorAll("button[data-cid]")) {
                btn.addEventListener("click", () => finish(btn.getAttribute("data-cid")));
            }
            if (typeof powerUps !== "undefined" && typeof powerUps.showDraft === "function") {
                powerUps.showDraft();
            } else {
                grid.style.visibility = "visible";
                grid.style.opacity = "1";
            }
        };
        const ensureMpSync = () => {
            if (!rt.mpSyncHooked && typeof window !== "undefined" && window.ngonMP && typeof window.ngonMP.registerSync === "function") {
                rt.mpSyncHooked = true;
                window.ngonMP.registerSync("classSkin", {
                    onEvent(p, ev, d) {
                        if (ev !== "medicPulse" || !d || typeof m === "undefined" || !m.alive) return;
                        const px = Number(d.x), py = Number(d.y);
                        if (!Number.isFinite(px) || !Number.isFinite(py)) return;
                        rt.medicPulses.push({ x: px, y: py, r: 24, maxR: Number(d.r) || 320, t: 22, maxT: 22 });
                        if (Math.hypot(m.pos.x - px, m.pos.y - py) <= (Number(d.r) || 320)) {
                            const healAmt = Math.min(Number(d.heal) || 0.02, 0.05) * (m.maxHealth || 1);
                            if (m.health < m.maxHealth) healPlayer(healAmt);
                            if (m.energy < m.maxEnergy) m.energy = Math.min(m.maxEnergy, m.energy + (Number(d.en) || 0.06));
                            floatingLabel({ x: m.pos.x, y: m.pos.y - 26 }, "+MEDIC", "rgba(34, 197, 94,", 18);
                        }
                    },
                    onState(p, st) {
                        if (p && st && "id" in st) p.classSkinId = st.id || null;
                    },
                    onFrame() {}
                });
            }
        };

        return {
            GOJO_CONFIG,
            SAITAMA_CONFIG,
            HAKARI_CONFIG,
            MAGNUS_CONFIG,
            TANK_CONFIG,
            JAYDEN_CONFIG,
            GOKU_CONFIG,
            CLASS_DEFS,
            CLASS_BY_ID,
            isClassAllowed,
            getEnabledClasses,
            selectClassExclusive,
            getActiveClass: () => getActiveClsObj(),
            getActiveClassId: () => (getActiveClsObj() ? rt.activeClassId : null),
            isMedic: () => !!(getActiveClsObj() && rt.activeClassId === "medic"),
            isGojoActive,
            isSaitamaActive,
            isHakariActive,
            isMagnusActive,
            isTankActive,
            isJaydenActive,
            isGokuActive,
            isGokuVisualActive,
            getGokuTierObj,
            resolveGokuTierFromMeter,
            drawGokuHeadDetails,
            isTankTransformed,
            getTankTransformT: () => rt.tank.transformT,
            isJaydenLaserActive: () => !!(hasClassRuntime("jayden") && rt.jayden.laserActive),
            shouldHideBasePlayerDraw: () => !!(hasClassRuntime("jayden") && (rt.jayden.hateWindupT > 0 || rt.jayden.hatePoseT > 0)),
            buildMorphTankVertices,
            drawMorphedTankPlayer,
            getTankMuzzleOrigin,
            drawBobbyFischerWallAndPose,
            setActionPose,
            triggerWeaponActionPose,
            getActionPoseTransform,
            drawActionLegs,
            drawActionArmsAndProps,
            drawChessPiece,
            playPachinkoChime,
            hasGojoRuntime,
            hasClassRuntime,
            hasGojoAbilityAccess,
            hasClassAbilityAccess,
            isClassModEnabled,
            isExperimentMode,
            isGojoWeaponName,
            isClassWeaponName,
            isClassAbilityWeapon,
            isGojoWeaponUnlocked,
            isClassWeaponUnlockedFor,
            isClassExclusiveOrbClass,
            isAbilitiesFirstClass,
            shouldOfferStandardWeapons,
            unlockGojoExperimentWeapon,
            unlockClassExperimentWeapon,
            triggerUltimateCallout,
            getGojoNextUnlockName,
            getClassOrbNextUnlockName,
            unlockNextGojoWeapon,
            unlockNextClassWeapon,
            syncGojoLoadout,
            syncClassLoadout,
            cancelGojoState,
            cancelClassStates,
            isMovementLocked,
            isUnlimitedVoidActive,
            isShiftedBalanceActive,
            setCursedPose,
            spawnCursedParticle,
            getCursedPoseAnchors: () => rt.cursedPose.anchors,
            getMaxEnergyMult: () => (hasClassRuntime("goku") ? GOKU_CONFIG.martialArtist.maxEnergyMult : 1),
            getEnergyCostMult: () => {
                if (isGojoActive()) return GOJO_CONFIG.sixEyes.energyCostMult;
                if (hasClassRuntime("goku")) return getGokuTierObj().energyCostMult;
                return 1;
            },
            getEnergyRegenMult: () => {
                if (hasClassRuntime("goku") && rt.goku.channeling) return 0;
                let mult = 1;
                if (hasClassRuntime("saitama")) mult *= SAITAMA_CONFIG.heroHobby.energyRegenMult;
                if (hasClassRuntime("goku")) mult *= GOKU_CONFIG.martialArtist.energyRegenMult;
                if (hasClassRuntime("magnus") && (ownsClassField("magnus") || isMagnusActive()) && rt.magnus.onLightTile) {
                    mult *= MAGNUS_CONFIG.positionalPlay.lightRegenMult;
                }
                return mult;
            },
            getFireRateMult: () => (hasClassRuntime("goku") ? (1 / Math.max(0.1, getGokuTierObj().fireRateMult || 1)) : 1),
            getGokuMaxEnergyTechFreqMult: (techObj) => {
                if (!hasClassRuntime("goku") || !techObj || typeof techObj !== "object" || techObj.isBadRandomOption) return 1;
                const nm = String(techObj.name || "").toLowerCase();
                if (
                    nm === "overcharge" ||
                    nm === "ground state" ||
                    nm === "mass hyperboloid" ||
                    nm === "capacitor bank" ||
                    nm === "energy conservation" ||
                    nm === "waste heat recovery" ||
                    nm === "vacuum energy"
                ) {
                    return GOKU_CONFIG.martialArtist.maxEnergyTechFreqMult;
                }
                const desc = String(techObj.description || "").toLowerCase();
                if (desc.includes("maxenergy") || desc.includes("max energy")) {
                    return GOKU_CONFIG.martialArtist.maxEnergyTechFreqMult;
                }
                return 1;
            },
            isUnlimitedEnergyActive,
            getKnockbackTakenMult: () => (hasClassRuntime("saitama") ? SAITAMA_CONFIG.heroHobby.knockbackTakenMult : 1),
            applyDistractionAimOverride: () => {
                if (!hasClassRuntime("jayden")) return;
                const jd = rt.jayden;
                if (jd.distractT > 0 && typeof m !== "undefined") {
                    const diff = Math.atan2(Math.sin(jd.distractAim - m.angle), Math.cos(jd.distractAim - m.angle));
                    m.angle += diff * 0.25;
                }
            },
            getSpawnDifficultyMult: () => getCombinedDifficultyScale().spawn,
            getEnemyDamageDifficultyMult: () => getCombinedDifficultyScale().damage,
            getShiftedBalanceSpawnMult: () => getCombinedDifficultyScale().spawn,
            getShiftedBalanceDamageMult: () => getCombinedDifficultyScale().damage,
            isInfinityBlocking: () => !!((hasGojoRuntime() || ownsGojoInfinity()) && rt.gojo.infinityActive && rt.gojo.infinityCd <= 0 && rt.gojo.infinityHits > 0),
            tryBlockWithInfinity,
            stepInfinityField,
            setInfinityHeld: (v) => { rt.gojo.infinityHeld = !!v; if (!v) { rt.gojo.infinityActive = false; rt.gojo.infinityPrevFieldInput = false; } },
            onFieldExit,
            stepCasualDodgeField,
            stepShutterGateField,
            stepPositionalPlayField,
            stepTankTransformField,
            stepLaserEyesField,
            stepKiAscensionField,
            tryBlockWithShutter,
            floatingLabel,
            getGojoState: () => rt.gojo,
            getClassState: (id) => rt[id] || null,
            getClassHudState,
            getGojoHudState: getGojoHudStateLegacyWrap,
            updateGojoCooldownHud: updateClassCooldownHud,
            updateClassCooldownHud,
            getReviveTimeSec: () => (getActiveClsObj() && rt.activeClassId === "medic" ? 1.1 : 2.5),
            getMaxHealthMult: () => { const c = getActiveClsObj(); return c ? (c.maxHealthMult || 1) : 1; },
            getSpeedMult: () => {
                const c = getActiveClsObj();
                let mult = c ? (c.speedMult || 1) : 1;
                if (hasClassRuntime("tank") && rt.tank.transformT >= 0.5 && rt.tank.treadsDashT <= 0) {
                    mult *= TANK_CONFIG.transform.speedMult;
                }
                if (hasClassRuntime("goku")) {
                    mult *= getGokuTierObj().speedMult;
                }
                return mult;
            },
            getDamageTakenMult: () => {
                const c = getActiveClsObj();
                let mult = c ? (c.damageTakenMult || 1) : 1;
                if (hasClassRuntime("tank") && rt.tank.transformT >= 0.5) {
                    mult *= TANK_CONFIG.transform.extraDrMult;
                }
                return mult;
            },
            getDamageDealtMult: () => {
                const c = getActiveClsObj();
                let mult = c ? (c.damageMult || 1) : 1;
                if (hasClassRuntime("goku")) mult *= getGokuTierObj().dmgMult;
                return mult;
            },
            getBulletSpeedMult: () => { const c = getActiveClsObj(); return c ? (c.bulletSpeedMult || 1) : 1; },
            getPlayerAlphaMult: () => (getActiveClsObj() && rt.activeClassId === "ghost" ? 0.55 : 1),
            isWeaponsLocked: () => !!(getActiveClsObj() && getActiveClsObj().blocksWeapons),
            getSwarmBoost() {
                const cls = getActiveClsObj();
                if (!cls || cls.id !== "drone_swarm") return null;
                return {
                    active: true,
                    damageMult: 1.45,
                    fireRateMult: 1.45,
                    rangeMult: 1.25,
                    speedMult: 1.25,
                    energyScaleMult: 1.4,
                    drainMult: 0.55
                };
            },
            shouldSpawnClassOrb() {
                const preset = getPresetClass();
                return !!(isClassesEnabled() && getEnabledClasses().length > 0 && (!preset || preset === "none") && !rt.orbPickedRun && !rt.activeClassId && (typeof level === "undefined" || (level.levelsCleared | 0) === 0));
            },
            onClassOrbPickup() {
                rt.orbPickedRun = true;
                openClassPicker();
            },
            selectClass,
            openClassPicker,
            resetRunState,
            onEnable() {
                ensureMpSync();
                rt.siphonArcs = [];
                rt.medicPulses = [];
                rt.orbSpawnedRun = false;
                rt.orbPickedRun = false;
                const preset = getPresetClass();
                if (preset && preset !== "none") {
                    applyClassStats(preset);
                    rt.orbPickedRun = true;
                    removeExistingClassOrbs();
                } else {
                    applyClassStats(null);
                }
            },
            onSettings() {
                if (!isClassesEnabled()) {
                    applyClassStats(null);
                    removeExistingClassOrbs();
                    return;
                }
                const preset = getPresetClass();
                if (preset && preset !== "none") {
                    applyClassStats(preset);
                    rt.orbPickedRun = true;
                    removeExistingClassOrbs();
                } else if (rt.activeClassId && !isClassAllowed(rt.activeClassId)) {
                    rt.orbPickedRun = false;
                    applyClassStats(null);
                } else if (!rt.activeClassId) {
                    rt.orbPickedRun = false;
                    applyClassStats(null);
                }
            },
            onDisable() {
                revokeSwarmBots();
                cancelClassStates({ resetCooldowns: true, resetUnlocks: true });
                rt.siphonArcs = [];
                rt.medicPulses = [];
                rt.orbSpawnedRun = false;
                rt.orbPickedRun = false;
                applyClassStats(null);
                removeExistingClassOrbs();
                const grid = typeof document !== "undefined" ? document.getElementById("choose-grid") : null;
                if (grid && grid.classList.contains("class-picker-grid")) {
                    grid.classList.remove("class-picker-grid", "choose-grid-no-images");
                    grid.classList.add("choose-grid");
                    grid.style.visibility = "hidden";
                    grid.style.opacity = "0";
                }
            },
            onBeforeTakeDamage(dmg, isDefense = true, source = null) {
                if (!Number.isFinite(dmg) || dmg <= 0) return dmg;
                if ((isGojoActive() || (isExperimentMode() && ownsGojoInfinity())) && tryBlockWithInfinity(source)) {
                    if (typeof m !== "undefined") m.immuneCycle = Math.max(m.immuneCycle || 0, (m.cycle || 0) + 12);
                    return false;
                }
                if (hasClassRuntime("hakari") && tryBlockWithShutter(source)) {
                    if (typeof m !== "undefined") m.immuneCycle = Math.max(m.immuneCycle || 0, (m.cycle || 0) + 12);
                    return false;
                }
                if (hasClassRuntime("saitama") && tryAutoCasualDodge(source)) {
                    return false;
                }
                if (hasClassRuntime("jayden") && rt.jayden.stalemateT > 0) {
                    if (typeof m !== "undefined") {
                        m.immuneCycle = Math.max(m.immuneCycle || 0, (m.cycle || 0) + 10);
                        if (m.pos) floatingLabel({ x: m.pos.x, y: m.pos.y - 34 }, "STALEMATE", "rgba(248, 250, 252,", 20);
                    }
                    return false;
                }
                if (hasClassRuntime("goku") && rt.goku.tier >= 5 && rt.goku.uiDodgeCd <= 0 && !rt.goku.channeling) {
                    const uiChance = getGokuTierObj(rt.goku.tier).dodgeChance || 0.45;
                    if (Math.random() < uiChance) {
                        const gk = rt.goku;
                        gk.uiDodgeCd = GOKU_CONFIG.kiAscension.uiDodgeCdFrames;
                        if (typeof m !== "undefined") {
                            m.immuneCycle = Math.max(m.immuneCycle || 0, (m.cycle || 0) + GOKU_CONFIG.kiAscension.uiDodgeInvulnFrames);
                            if (m.pos) {
                                let away = (m.angle || 0) + Math.PI * 0.5;
                                if (source && source.position) {
                                    away = Math.atan2(m.pos.y - source.position.y, m.pos.x - source.position.x) + (Math.random() < 0.5 ? 1 : -1) * 0.85;
                                }
                                const dx = Math.cos(away);
                                const dy = Math.sin(away);
                                for (let k = 0; k < 3; k++) {
                                    gk.afterimages.push({ x: m.pos.x - dx * k * 14, y: m.pos.y - dy * k * 10, t: 22 - k * 4, maxT: 22, color: "#e2e8f0" });
                                }
                                if (typeof player !== "undefined" && typeof Matter !== "undefined" && Matter.Body) {
                                    Matter.Body.setVelocity(player, { x: dx * 10, y: Math.min(2, dy * 5 - 2) });
                                }
                                flash(m.pos.x, m.pos.y, 64, "rgba(226, 232, 240, 0.55)", 9);
                                floatingLabel({ x: m.pos.x, y: m.pos.y - 38 }, "INSTINCT DODGE", "rgba(226, 232, 240,", 24);
                                playPachinkoChime("dodge");
                            }
                        }
                        return false;
                    }
                }
                const cls = getActiveClsObj();
                if (!cls) return dmg;
                if (cls.id === "ghost") {
                    if (Math.random() < (cls.dodgeChance || 0.28)) {
                        if (typeof m !== "undefined") m.immuneCycle = Math.max(m.immuneCycle || 0, (m.cycle || 0) + 32);
                        if (typeof m !== "undefined" && m.pos) {
                            flash(m.pos.x, m.pos.y, 70, "rgba(129, 140, 248, 0.6)", 11);
                            floatingLabel({ x: m.pos.x, y: m.pos.y - 34 }, "PHASE", "rgba(129, 140, 248,", 28);
                        }
                        return false;
                    }
                    return dmg;
                }
                return dmg;
            },
            modifyOutgoingHit(dmg, target, where) {
                if (!Number.isFinite(dmg) || dmg <= 0 || dmg === Infinity) return dmg;
                const pos = where || (target && target.position) || (typeof m !== "undefined" ? m.pos : { x: 0, y: 0 });
                const cls = getActiveClsObj();
                if (cls) {
                    if (cls.id === "sniper" && typeof m !== "undefined" && m.pos && pos) {
                        const dist = Math.hypot(pos.x - m.pos.x, pos.y - m.pos.y);
                        const t = Math.max(0, Math.min(1, (dist - 140) / 600));
                        const mult = 1 + 0.9 * t;
                        dmg *= mult;
                        if (mult >= 1.55) floatingLabel({ x: pos.x, y: pos.y - 26 }, `SNIPE ${mult.toFixed(1)}x`, "rgba(16, 185, 129,", 20);
                    } else if (cls.id === "gambler") {
                        const r = Math.random();
                        const mult = r < 0.22 ? 0.5 : (r < 0.64 ? 1.15 : (r < 0.9 ? 1.85 : 2.8));
                        rt.lastGamblerMult = mult;
                        dmg *= mult;
                        const isJackpot = mult >= 2.0;
                        const color = isJackpot ? "rgba(250, 204, 21," : (mult < 1 ? "rgba(148, 163, 184," : "rgba(245, 158, 11,");
                        floatingLabel({ x: pos.x, y: pos.y - 24 }, isJackpot ? `JACKPOT ${mult.toFixed(1)}x!` : `${mult.toFixed(1)}x`, color, isJackpot ? 28 : 20);
                        if (isJackpot) flash(pos.x, pos.y, 75, "rgba(250, 204, 21, 0.55)", 10);
                    }
                }
                if (hasClassRuntime("magnus") && target && rt.magnus.markedMob === target) {
                    dmg *= MAGNUS_CONFIG.calculation.markedDamageMult;
                    if (pos) floatingLabel({ x: pos.x, y: pos.y - 28 }, "CALCULATED!", "rgba(226, 232, 240,", 20);
                }
                if (hasClassRuntime("hakari")) {
                    const hk = rt.hakari;
                    if (hk.slotBuffT > 0) dmg *= hk.slotBuffDmg || 1;
                    if (hk.reachT > 0) dmg *= HAKARI_CONFIG.riichiReach.attackBoostMult;
                }
                if (hasClassRuntime("tank") && rt.tank.siegeT > 0) {
                    dmg *= TANK_CONFIG.siegeMode.damageMult;
                }
                if (hasClassRuntime("goku")) {
                    dmg *= getGokuTierObj().dmgMult;
                    if (rt.goku.empoweredT > 0) {
                        dmg *= GOKU_CONFIG.instantTransmission.empoweredDmgMult;
                    }
                }
                return dmg;
            },
            onDamageDealt(dealtHp, target, where) {
                if (!Number.isFinite(dealtHp) || dealtHp <= 0) return;
                const pos = where || (target && target.position) || (typeof m !== "undefined" ? m.pos : null);
                const cls = getActiveClsObj();
                if (cls) {
                    if (cls.id === "vampire" && typeof m !== "undefined" && m.alive) {
                        const maxHp = m.maxHealth || 1;
                        const healAmt = Math.min(0.12 * maxHp, Math.max(0.002 * maxHp, (cls.lifesteal || 0.035) * dealtHp));
                        healPlayer(healAmt);
                        if (pos && m.pos) {
                            rt.siphonArcs.push({ x1: pos.x, y1: pos.y, x2: m.pos.x, y2: m.pos.y, t: 10, maxT: 10 });
                            if (rt.siphonArcs.length > 10) rt.siphonArcs.shift();
                        }
                    } else if (cls.id === "gambler" && target && (!target.alive || target.health < 0.01) && rt.lastGamblerMult >= 1.85 && pos) {
                        if (Math.random() < 0.35 && typeof powerUps !== "undefined" && typeof powerUps.spawnRandomPowerUp === "function") {
                            powerUps.spawnRandomPowerUp(pos.x, pos.y);
                            flash(pos.x, pos.y, 58, "rgba(250, 204, 21, 0.65)", 10);
                        }
                    }
                }
                if (hasClassRuntime("hakari") && target && !target.isMobBullet) {
                    const hk = rt.hakari;
                    const isKill = !target.alive || target.health <= 0.005;
                    const gain = isKill ? HAKARI_CONFIG.luck.killCharge : HAKARI_CONFIG.luck.hitCharge;
                    hk.luck = Math.min(HAKARI_CONFIG.luck.maxLuck, hk.luck + gain);
                }
            },
            getTankShieldState: () => ({ shield: rt.tank.transformT, max: 1 }),
            getOverclockState: () => (typeof tech !== "undefined" && tech.modTechState ? tech.modTechState.overclock : { heat: 0, overheated: false, stallLeft: 0 }),
            tick() {
                const cyc = typeof simulation !== "undefined" ? simulation.cycle : 0;
                if (rt.actionRig && rt.actionRig.t > 0) {
                    rt.actionRig.t--;
                    if (rt.actionRig.t === 0) rt.actionRig.kind = null;
                }
                if (rt.cursedPose.timer > 0) {
                    rt.cursedPose.timer--;
                    if (rt.cursedPose.timer === 0) rt.cursedPose.type = null;
                }
                for (let i = rt.cursedParticles.length - 1; i >= 0; i--) {
                    const pt = rt.cursedParticles[i];
                    pt.x += pt.vx;
                    pt.y += pt.vy;
                    pt.vx *= 0.94;
                    pt.vy *= 0.94;
                    if (--pt.life <= 0) rt.cursedParticles.splice(i, 1);
                }
                const gojoRuntime = hasGojoRuntime();
                if (gojoRuntime && typeof m !== "undefined" && m.alive) {
                    const g = rt.gojo;
                    const quickVoid = typeof b !== "undefined" && b.hasGunTech && b.hasGunTech("unlimited void", "0.2 second domain");
                    const overloadVoid = typeof b !== "undefined" && b.hasGunTech && b.hasGunTech("unlimited void", "sensory overload");
                    const refinedVoid = typeof b !== "undefined" && b.hasGunTech && b.hasGunTech("unlimited void", "barrier refinement");
                    if (g.infinityCd > 0) {
                        g.infinityCd--;
                        if (g.infinityCd === 0) g.infinityHits = GOJO_CONFIG.infinity.maxHits;
                    }
                    if (g.redCd > 0) g.redCd--;
                    if (g.blueCd > 0) g.blueCd--;
                    if (g.purpleCd > 0) g.purpleCd--;
                    if (g.domainCd > 0) g.domainCd--;
                    if (g.redRecoilT > 0) g.redRecoilT--;
                    if (g.blueThrustT > 0) g.blueThrustT--;
                    if (g.purpleFlashT > 0) g.purpleFlashT--;
                    if (g.purpleLowerT > 0) g.purpleLowerT--;
                    if (g.shakeT > 0) g.shakeT--;
                    if (g.poseTimer > 0) {
                        g.poseTimer--;
                        if (g.poseTimer === 0 && (g.pose === "infinity_raise" || g.pose === "red_recoil" || g.pose === "blue_thrust" || g.pose === "purple_lower" || g.pose === "purple_nuke_raise")) {
                            g.pose = null;
                            g.redTipPos = null;
                            g.blueTipPos = null;
                            g.purpleTipPos = null;
                        }
                    } else if (!g.pose) {
                        g.redTipPos = null;
                        g.blueTipPos = null;
                        g.purpleTipPos = null;
                    }
                    for (let i = g.infinityRipples.length - 1; i >= 0; i--) {
                        if (--g.infinityRipples[i].t <= 0) g.infinityRipples.splice(i, 1);
                    }
                    if (isMovementLocked() && typeof player !== "undefined" && typeof Matter !== "undefined" && Matter.Body) {
                        if (g.purpleCharging) {
                            g.levitateOffsetY = Math.max(-22, g.levitateOffsetY - 0.35);
                            const vy = g.levitateOffsetY > -20 ? -0.35 : 0;
                            Matter.Body.setVelocity(player, { x: 0, y: vy });
                            if (typeof simulation !== "undefined") player.force.y = -player.mass * (simulation.g || 0);
                        } else {
                            Matter.Body.setVelocity(player, { x: 0, y: 0 });
                            if (typeof simulation !== "undefined") player.force.y = -player.mass * (simulation.g || 0);
                        }
                    } else if (g.levitateOffsetY < 0) {
                        g.levitateOffsetY = Math.min(0, g.levitateOffsetY + 1.6);
                    }
                    if (g.domainStartupT > 0) {
                        g.domainStartupT--;
                        g.pose = "domain_sign";
                        g.poseTimer = g.domainStartupT + 1;
                        if (g.domainStartupT === 0) {
                            g.domainActiveT = quickVoid ? Math.round(GOJO_CONFIG.domain.durationFrames * 0.55) : GOJO_CONFIG.domain.durationFrames;
                            g.domainFadeT = GOJO_CONFIG.domain.fadeOutFrames;
                            g.domainDotTick = 0;
                            g.domainOrigin = { x: m.pos.x, y: m.pos.y };
                            g.pose = null;
                            flash(m.pos.x, m.pos.y, 180, "rgba(165, 180, 252, 0.72)", 14);
                            triggerUltimateCallout("UNLIMITED VOID", { color: "#818cf8", durationFrames: 56 });
                        }
                    } else if (g.domainActiveT > 0) {
                        g.domainActiveT--;
                        if (refinedVoid && m.energy < m.maxEnergy) {
                            m.energy = Math.min(m.maxEnergy, m.energy + 0.0022);
                        }
                        if (++g.domainDotTick >= GOJO_CONFIG.domain.dotIntervalFrames) {
                            g.domainDotTick = 0;
                            const dotDmg = GOJO_CONFIG.domain.dotDamagePerTick * (overloadVoid ? 1.75 : 1);
                            if (typeof mob !== "undefined" && Array.isArray(mob)) {
                                for (let i = 0; i < mob.length; i++) {
                                    const mb = mob[i];
                                    if (!mb || !mb.alive || mb.isMobBullet || typeof mb.damage !== "function") continue;
                                    mb.damage(dotDmg, true, mb.position, false);
                                }
                            }
                        }
                        if (g.domainActiveT === 0) {
                            g.domainFadeT = GOJO_CONFIG.domain.fadeOutFrames;
                            if (overloadVoid && typeof mobs !== "undefined" && typeof mobs.statusSlow === "function" && Array.isArray(mob)) {
                                for (let i = 0; i < mob.length; i++) {
                                    if (mob[i] && mob[i].alive && !mob[i].isMobBullet) mobs.statusSlow(mob[i], 150);
                                }
                            }
                        }
                    } else if (g.domainFadeT > 0) {
                        g.domainFadeT--;
                    }
                    if (!isExperimentMode() && isClassExclusiveOrbClass() && rt.activeClassId !== "tank" && typeof b !== "undefined" && Array.isArray(b.inventory)) {
                        const cid = rt.activeClassId;
                        for (let i = 0; i < b.inventory.length; i++) {
                            const gun = b.guns[b.inventory[i]];
                            const ok = gun && (isClassAbilityWeapon(gun) ? hasClassAbilityAccess(gun.name) : (cid === "gojo" && gun.isCursedTechnique));
                            if (!ok) {
                                syncClassLoadout(true);
                                break;
                            }
                        }
                    }
                }

                // Tick Saitama runtime
                if (hasClassRuntime("saitama") && typeof m !== "undefined" && m.alive) {
                    const sa = rt.saitama;
                    if (sa.dodgeCd > 0) {
                        sa.dodgeCd--;
                        if (sa.dodgeCd === 0) sa.dodgeHits = SAITAMA_CONFIG.casualDodge.maxHits;
                    }
                    if (sa.manualCd > 0) sa.manualCd--;
                    if (sa.punchCd > 0) sa.punchCd--;
                    if (sa.punchWindupT > 0) sa.punchWindupT--;
                    if (sa.punchStrikeT > 0) sa.punchStrikeT--;
                    if (sa.seriousCd > 0) sa.seriousCd--;
                    if (sa.seriousDimT > 0) sa.seriousDimT--;
                    if (sa.seriousBeam) {
                        sa.seriousBeam.t--;
                        if (sa.seriousBeam.t <= 0) sa.seriousBeam = null;
                    }
                    if (sa.sneezeCd > 0) sa.sneezeCd--;
                    if (sa.sneezeRingT > 0) sa.sneezeRingT--;
                    if (sa.sneezeTextT > 0) sa.sneezeTextT--;
                    for (let i = sa.afterimages.length - 1; i >= 0; i--) {
                        if (--sa.afterimages[i].t <= 0) sa.afterimages.splice(i, 1);
                    }
                }

                // Tick Hakari runtime
                if (hasClassRuntime("hakari") && typeof m !== "undefined" && m.alive) {
                    const hk = rt.hakari;
                    if (hk.shutterCd > 0) {
                        hk.shutterCd--;
                        if (hk.shutterCd === 0) hk.shutterHits = HAKARI_CONFIG.shutterGate.maxHits + (hk.reachT > 0 ? HAKARI_CONFIG.shutterGate.reachBonusHits : 0);
                    }
                    if (hk.ballCd > 0) hk.ballCd--;
                    if (hk.slotCd > 0) hk.slotCd--;
                    if (hk.slotSpinT > 0) hk.slotSpinT--;
                    if (hk.slotBannerT > 0) hk.slotBannerT--;
                    if (hk.slotBuffT > 0) {
                        hk.slotBuffT--;
                        if (hk.slotBuffT === 0) hk.slotBuffDmg = 1;
                    }
                    if (hk.reachCd > 0) hk.reachCd--;
                    if (hk.reachT > 0) hk.reachT--;
                    if (hk.domainCd > 0) hk.domainCd--;
                    if (hk.domainActiveT > 0) {
                        const cfg = HAKARI_CONFIG.idleDeathGamble;
                        const hasRigged = typeof b !== "undefined" && typeof b.hasGunTech === "function" && b.hasGunTech("idle death gamble", "rigged cabinet");
                        const hasCont = typeof b !== "undefined" && typeof b.hasGunTech === "function" && b.hasGunTech("idle death gamble", "continuing fever");
                        const hasRestless = typeof b !== "undefined" && typeof b.hasGunTech === "function" && b.hasGunTech("idle death gamble", "restless gambler");
                        const syms = ["7", "★", "♥", "◆", "●"];
                        hk.domainActiveT--;
                        hk.domainReels = [
                            syms[Math.floor(Math.random() * syms.length)],
                            syms[Math.floor(Math.random() * syms.length)],
                            syms[Math.floor(Math.random() * syms.length)],
                        ];
                        if (--hk.domainSpinT <= 0) {
                            hk.domainSpinCount--;
                            const luckBoost = 1 + hk.luck * 18;
                            const reachMult = hk.reachT > 0 ? HAKARI_CONFIG.riichiReach.oddsMult : 1;
                            const techMult = hasRigged ? 2.5 : 1;
                            const jackpotOdds = Math.min(0.65, cfg.baseJackpotOdds * luckBoost * reachMult * techMult);
                            const effectChance = Math.min(0.88, 0.36 + hk.luck * 0.35 + (hk.reachT > 0 ? 0.2 : 0) + (hasRigged ? 0.12 : 0));
                            const gotEffect = Math.random() < effectChance;
                            if (gotEffect) hk.domainConsecEffects++;
                            else hk.domainConsecEffects = 0;
                            const wonJackpot = Math.random() < jackpotOdds || hk.domainConsecEffects >= cfg.consecutiveGuarantee;
                            if (wonJackpot) {
                                hk.domainActiveT = 0;
                                hk.domainReels = ["7", "7", "7"];
                                hk.jackpotT = cfg.jackpotDurationFrames;
                                hk.slotBanner = "JACKPOT FEVER!! (4m11s)";
                                hk.slotBannerT = 150;
                                if (hasCont) hk.shutterHits = HAKARI_CONFIG.shutterGate.maxHits + 2;
                                playPachinkoChime("jackpot");
                            } else if (hk.domainSpinCount > 0) {
                                hk.domainSpinT = cfg.spinFrames;
                                hk.slotBanner = gotEffect ? `EFFECT x${hk.domainConsecEffects}/4 (${hk.domainSpinCount} left)` : `SPINNING (${hk.domainSpinCount} left)`;
                                hk.slotBannerT = 45;
                                playPachinkoChime("spin");
                            } else {
                                hk.domainActiveT = 0;
                                hk.domainReels = ["◆", "★", "●"];
                                if (!hasRestless) {
                                    hk.jackpotFailDrainT = 90;
                                    m.energy = Math.max(0, m.energy - cfg.failEnergyPenalty);
                                } else {
                                    hk.luck = Math.min(1, hk.luck + 0.15);
                                }
                                hk.slotBanner = "DOMAIN CLOSED (NO JACKPOT)";
                                hk.slotBannerT = 90;
                                playPachinkoChime("fail");
                            }
                        }
                    }
                    if (hk.jackpotFailDrainT > 0) {
                        hk.jackpotFailDrainT--;
                        m.energy = Math.max(0, m.energy - 0.0045);
                    }
                    if (hk.jackpotT > 0) {
                        hk.jackpotT--;
                        m.energy = Math.max(m.energy, m.maxEnergy || 1);
                        healPlayer(HAKARI_CONFIG.idleDeathGamble.jackpotHealPerFrame * (m.maxHealth || 1));
                        if (hk.jackpotT === 0) {
                            hk.luck = 0;
                            hk.reachT = 0;
                            hk.slotBuffT = 0;
                            hk.slotBuffDmg = 1;
                            if (m.pos) floatingLabel({ x: m.pos.x, y: m.pos.y - 38 }, "FEVER RESET", "rgba(16, 185, 129,", 22);
                        }
                    }
                }

                if (rt.ultimateCallout.t > 0) rt.ultimateCallout.t--;

                // Tick Magnus Carlsen runtime
                if (hasClassRuntime("magnus") && typeof m !== "undefined" && m.alive) {
                    const mg = rt.magnus;
                    if (mg.knightCd > 0) mg.knightCd--;
                    if (mg.babyCd > 0) mg.babyCd--;
                    if (mg.babyAscentT > 0) mg.babyAscentT--;
                    if (mg.babySlamRingT > 0) mg.babySlamRingT--;
                    if (mg.stumbleT > 0) mg.stumbleT--;
                    if (mg.gambitBannerT > 0) mg.gambitBannerT--;
                    if (mg.bishopCd > 0) mg.bishopCd--;
                    if (mg.rookCd > 0) mg.rookCd--;
                    if (mg.checkmateCd > 0) mg.checkmateCd--;
                    if (mg.zoneBoostT > 0) mg.zoneBoostT--;
                    if (mg.checkmateOverlayT > 0) mg.checkmateOverlayT--;
                    if (mg.babyCompanion && mg.babyAscentT > 0) {
                        const bc = mg.babyCompanion;
                        if (bc.strikeCd > 0) bc.strikeCd--;
                        if (bc.swingT > 0) bc.swingT--;
                        let bestTarget = null;
                        let bestD = Infinity;
                        if (typeof mob !== "undefined" && Array.isArray(mob)) {
                            for (let i = 0; i < mob.length; i++) {
                                const mb = mob[i];
                                if (!mb || !mb.alive || mb.isMobBullet || !mb.position) continue;
                                const d = Math.hypot(mb.position.x - bc.x, mb.position.y - bc.y);
                                if (d < bestD && d < 920) {
                                    bestD = d;
                                    bestTarget = mb;
                                }
                            }
                        }
                        if (bestTarget) {
                            const dx = bestTarget.position.x - bc.x;
                            const dy = bestTarget.position.y - bc.y;
                            const dist = Math.hypot(dx, dy) || 0.001;
                            const stepSpd = Math.min(26, Math.max(11, dist * 0.34));
                            bc.vx = (dx / dist) * stepSpd;
                            bc.vy = (dy / dist) * stepSpd;
                            bc.x += bc.vx;
                            bc.y += bc.vy;
                            if (Math.abs(bc.vx) > 0.5) bc.facing = bc.vx >= 0 ? 1 : -1;
                            if (dist <= 62 + (bestTarget.radius || 20) && bc.strikeCd <= 0) {
                                bc.strikeCd = 6;
                                bc.swingT = 8;
                                bc.hitCount++;
                                const ux = dx / dist, uy = dy / dist;
                                if (typeof b !== "undefined" && typeof b.hitMob === "function") {
                                    b.hitMob(bestTarget, 14, { x: ux * 12, y: uy * 12 - 4 }, { bypassShield: true, flashColor: "rgba(250,204,21,0.95)", hitKind: "slash", hitAngle: Math.atan2(dy, dx) });
                                }
                                flash(bestTarget.position.x, bestTarget.position.y, 44, "rgba(250, 204, 21, 0.72)", 7);
                            }
                        } else {
                            bc.x += bc.vx;
                            bc.y += bc.vy;
                            bc.vx *= 0.94;
                            bc.vy *= 0.94;
                        }
                    } else if (mg.babyAscentT <= 0 && mg.babyCompanion) {
                        mg.babyCompanion._doneFrames = (mg.babyCompanion._doneFrames || 0) + 1;
                        if (mg.babyCompanion._doneFrames > 2) mg.babyCompanion = null;
                    }
                    if (mg.checkmateTopple) {
                        mg.checkmateTopple.t--;
                        if (mg.checkmateTopple.t <= 0) mg.checkmateTopple = null;
                    }
                    mg.retargetTick++;
                    if (!mg.markedMob || !mg.markedMob.alive || mg.retargetTick >= MAGNUS_CONFIG.calculation.retargetFrames) {
                        mg.retargetTick = 0;
                        let best = null;
                        let bestScore = -1;
                        if (typeof mob !== "undefined" && Array.isArray(mob)) {
                            for (let i = 0; i < mob.length; i++) {
                                const mb = mob[i];
                                if (!mb || !mb.alive || mb.isMobBullet || !mb.position) continue;
                                const sc = (mb.isBoss ? 10000 : 0) + (mb.isShielded ? 400 : 0) + (mb.maxHealth || mb.health || 1) * 80 + (mb.radius || 20);
                                if (sc > bestScore) {
                                    bestScore = sc;
                                    best = mb;
                                }
                            }
                        }
                        mg.markedMob = best;
                    }
                }

                // Tick Tank runtime (vertex blend + Siege orbital artillery)
                if (hasClassRuntime("tank") && typeof m !== "undefined" && m.alive) {
                    const tk = rt.tank;
                    if (tk.cannonCd > 0) tk.cannonCd--;
                    if (tk.recoilT > 0) tk.recoilT--;
                    if (tk.treadsCd > 0) tk.treadsCd--;
                    if (tk.barrageCd > 0) tk.barrageCd--;
                    if (tk.siegeCd > 0) tk.siegeCd--;
                    if (tk.warnCd > 0) tk.warnCd--;
                    if (tk.treadsDashT > 0) {
                        tk.treadsDashT--;
                        if (typeof player !== "undefined" && typeof Matter !== "undefined" && Matter.Body) {
                            Matter.Body.setVelocity(player, { x: Math.cos(tk.treadsDir) * TANK_CONFIG.treads.dashSpeed, y: Math.sin(tk.treadsDir) * TANK_CONFIG.treads.dashSpeed * 0.35 });
                        }
                        if (typeof mob !== "undefined" && Array.isArray(mob) && m.pos) {
                            for (let i = 0; i < mob.length; i++) {
                                const mb = mob[i];
                                if (!mb || !mb.alive || mb.isMobBullet || !mb.position) continue;
                                if (Math.hypot(mb.position.x - m.pos.x, mb.position.y - m.pos.y) < 62 + (mb.radius || 18)) {
                                    if (typeof b !== "undefined" && b.hitMob) b.hitMob(mb, TANK_CONFIG.treads.contactDamage * 0.25, m.pos, { flashColor: "rgba(148,163,184,0.75)" });
                                    else mb.damage(TANK_CONFIG.treads.contactDamage * 0.25, false, m.pos, true);
                                    if (mb.velocity && typeof Matter !== "undefined" && Matter.Body) {
                                        Matter.Body.setVelocity(mb, { x: Math.cos(tk.treadsDir) * TANK_CONFIG.treads.knockback, y: -6 });
                                    }
                                }
                            }
                        }
                    }
                    if (tk.siegeT > 0) {
                        tk.siegeT--;
                        tk.transformGoal = 1;
                        const hasScorched = typeof b !== "undefined" && typeof b.hasGunTech === "function" && b.hasGunTech("siege mode", "scorched turret");
                        const bombInterval = hasScorched ? Math.max(8, Math.round(TANK_CONFIG.siegeMode.bombIntervalFrames * 0.7)) : TANK_CONFIG.siegeMode.bombIntervalFrames;
                        const bombRad = hasScorched ? 148 : 115;
                        if (++tk.siegeTick >= bombInterval) {
                            tk.siegeTick = 0;
                            let targetPos = (typeof simulation !== "undefined" && simulation.mouseInGame) ? { ...simulation.mouseInGame } : { x: m.pos.x + Math.cos(m.angle || 0) * 260, y: m.pos.y };
                            if (typeof mob !== "undefined" && Array.isArray(mob)) {
                                const liveMobs = mob.filter((mb) => mb && mb.alive && !mb.isMobBullet && mb.position);
                                if (liveMobs.length && Math.random() < 0.72) {
                                    const pick = liveMobs[Math.floor(Math.random() * liveMobs.length)];
                                    targetPos = { x: pick.position.x + (Math.random() - 0.5) * 40, y: pick.position.y };
                                }
                            }
                            if (typeof b !== "undefined" && typeof b.explosion === "function") {
                                b.explosion(targetPos, bombRad);
                            }
                            if (typeof mob !== "undefined" && Array.isArray(mob)) {
                                for (let i = 0; i < mob.length; i++) {
                                    const mb = mob[i];
                                    if (!mb || !mb.alive || mb.isMobBullet || !mb.position) continue;
                                    if (Math.hypot(mb.position.x - targetPos.x, mb.position.y - targetPos.y) <= bombRad + (mb.radius || 18)) {
                                        let dmg = TANK_CONFIG.siegeMode.bombDamage * (hasScorched ? 1.15 : 1);
                                        if (mb.isBoss && mb.maxHealth) dmg = Math.min(dmg, mb.maxHealth * (TANK_CONFIG.siegeMode.bossMaxHpPct / 6));
                                        mb.damage(dmg, false, targetPos, true);
                                        if (hasScorched && typeof mobs !== "undefined" && typeof mobs.statusDoT === "function") {
                                            mobs.statusDoT(mb, Math.max(0.05, dmg * 0.16), 90);
                                        }
                                    }
                                }
                            }
                        }
                    }
                    const targetT = tk.siegeT > 0 ? TANK_CONFIG.siegeMode.overdriveT : tk.transformGoal;
                    const wasXform = tk.transformT >= 0.5;
                    const step = 1 / Math.max(1, TANK_CONFIG.transform.morphFrames);
                    if (Math.abs(targetT - tk.transformT) <= step) tk.transformT = targetT;
                    else tk.transformT += (targetT > tk.transformT ? step : -step);
                    if (wasXform !== (tk.transformT >= 0.5)) {
                        if (typeof m.setMovement === "function") m.setMovement();
                    }
                }

                // Tick Jayden Angulo runtime (Pure Distraction + Laser Eyes + Free Will + Contextual Speech Bubbles)
                if (hasClassRuntime("jayden") && typeof m !== "undefined" && m.alive) {
                    const jd = rt.jayden;
                    if (jd.blobCd > 0) jd.blobCd--;
                    if (jd.laptopCd > 0) jd.laptopCd--;
                    if (jd.laptopT > 0) jd.laptopT--;
                    if (jd.stalemateCd > 0) jd.stalemateCd--;
                    if (jd.stalemateT > 0) jd.stalemateT--;
                    if (jd.drawBannerT > 0) jd.drawBannerT--;
                    if (jd.freeWillCd > 0) jd.freeWillCd--;
                    if (jd.freeWillSurgeCd > 0) jd.freeWillSurgeCd--;
                    if (jd.freeWillBeamT > 0) jd.freeWillBeamT--;
                    if (jd.memeFlashT > 0) jd.memeFlashT--;
                    if (jd.hateCd > 0) jd.hateCd--;
                    if (jd.hatePoseT > 0) jd.hatePoseT--;
                    if (jd.distractT > 0) jd.distractT--;
                    jd.distractCheckTick++;
                    const interval = Math.round(JAYDEN_CONFIG.easilyDistracted.checkIntervalFrames * (jd.laserActive ? 0.78 : 1));
                    if (jd.distractCheckTick >= interval) {
                        jd.distractCheckTick = 0;
                        const chance = JAYDEN_CONFIG.easilyDistracted.triggerChance + (jd.laserActive ? 0.12 : 0);
                        if (Math.random() < chance && m.pos) {
                            const cands = typeof mob !== "undefined" && Array.isArray(mob)
                                ? mob.filter((mb) => mb && mb.alive && !mb.isMobBullet && mb.position)
                                : [];
                            const hasOrbNearby = typeof powerUp !== "undefined" && Array.isArray(powerUp) && powerUp.some((p) => p && p.position && Math.hypot(p.position.x - m.pos.x, p.position.y - m.pos.y) < 620);
                            const contextQuotes = [];
                            if (jd.laptopT > 0) {
                                contextQuotes.push("Wait, Gukesh just sacrificed the knight?!", "Yo look at Sindarov's time!", "Are those mobs watching too?!");
                            }
                            if (cands.some((mb) => mb.isBoss)) {
                                contextQuotes.push("Whoa, huge boss!", "Is that guy rated 2800?!");
                            } else if (cands.length >= 6) {
                                contextQuotes.push("Whoa, so many of them!", "Stop crowding my desk!");
                            } else if (cands.length > 0) {
                                contextQuotes.push("Wait—is that a free pawn?!", "Ooh look over there!");
                            }
                            if (hasOrbNearby) {
                                contextQuotes.push("Ooh shiny powerup!", "Wait, what's that orb?!");
                            }
                            if ((m.health / Math.max(0.01, m.maxHealth || 1)) < 0.45) {
                                contextQuotes.push("Wait I'm low HP, hold on!");
                            }
                            if (!contextQuotes.length) {
                                contextQuotes.push("Ooh look!", "Wait—what's that?!", "Hold on, I lost my train of thought!");
                            }
                            jd.distractT = JAYDEN_CONFIG.easilyDistracted.durationFrames;
                            jd.distractBubble = contextQuotes[Math.floor(Math.random() * contextQuotes.length)];
                            let target = null;
                            if (cands.length) target = cands[Math.floor(Math.random() * cands.length)].position;
                            if (target) {
                                jd.distractAim = Math.atan2(target.y - m.pos.y, target.x - m.pos.x);
                                jd.distractTargetPos = { x: target.x, y: target.y };
                            } else {
                                jd.distractAim = (m.angle || 0) + (Math.random() < 0.5 ? 1 : -1) * (0.9 + Math.random() * 1.4);
                                jd.distractTargetPos = null;
                            }
                            floatingLabel({ x: m.pos.x, y: m.pos.y - 44 }, "DISTRACTED!", "rgba(251, 146, 60,", 20);
                        }
                    }
                    if (jd.hateHordeT > 0 && typeof simulation !== "undefined" && Array.isArray(simulation.ephemera) && m.pos) {
                        jd.hateHordeT--;
                        if (++jd.hateTick >= JAYDEN_CONFIG.iHateChess.spawnIntervalFrames) {
                            jd.hateTick = 0;
                            const pieces = ["pawn", "knight", "bishop", "rook", "queen"];
                            const pType = pieces[Math.floor(Math.random() * pieces.length)];
                            const side = Math.random() < 0.5 ? -1 : 1;
                            const sx = m.pos.x + side * (560 + Math.random() * 180);
                            const sy = m.pos.y - 160 + Math.random() * 240;
                            const hPiece = {
                                x: sx,
                                y: sy,
                                vx: -side * (9 + Math.random() * 3.5),
                                vy: 0,
                                life: 130,
                                hop: Math.random() * TAU,
                                piece: pType,
                                theme: Math.random() < 0.5 ? "ivory" : "obsidian",
                                hitSet: new WeakSet(),
                                do() {
                                    this.life--;
                                    this.hop += 0.24;
                                    let aimX = this.vx;
                                    let aimY = 0;
                                    if (typeof mob !== "undefined" && Array.isArray(mob)) {
                                        let near = null;
                                        let bestD = 520;
                                        for (let k = 0; k < mob.length; k++) {
                                            const mb = mob[k];
                                            if (!mb || !mb.alive || mb.isMobBullet || !mb.position) continue;
                                            const d = Math.hypot(mb.position.x - this.x, mb.position.y - this.y);
                                            if (d < bestD) { bestD = d; near = mb; }
                                        }
                                        if (near) {
                                            const a = Math.atan2(near.position.y - this.y, near.position.x - this.x);
                                            aimX = Math.cos(a) * 10.5;
                                            aimY = Math.sin(a) * 10.5;
                                        }
                                    }
                                    this.vx = this.vx * 0.85 + aimX * 0.15;
                                    this.vy = this.vy * 0.85 + aimY * 0.15;
                                    this.x += this.vx;
                                    this.y += this.vy;
                                    if (typeof mob !== "undefined" && Array.isArray(mob)) {
                                        for (let k = 0; k < mob.length; k++) {
                                            const mb = mob[k];
                                            if (!mb || !mb.alive || !mb.position || this.hitSet.has(mb)) continue;
                                            if (Math.hypot(mb.position.x - this.x, mb.position.y - this.y) < 34 + (mb.radius || 18)) {
                                                if (mb.isMobBullet) { mb.damage(Infinity, true); continue; }
                                                this.hitSet.add(mb);
                                                const dmg = JAYDEN_CONFIG.iHateChess.pieceDamage;
                                                if (typeof b !== "undefined" && b.hitMob) b.hitMob(mb, dmg, this, { flashColor: "rgba(249,115,22,0.75)" });
                                                else mb.damage(dmg, false, this, true);
                                            }
                                        }
                                    }
                                    if (typeof ctx !== "undefined") {
                                        drawChessPiece(ctx, this.piece, this.x, this.y, {
                                            height: 52,
                                            hopPhase: this.hop,
                                            theme: this.theme,
                                            facing: this.vx >= 0 ? 1 : -1,
                                        });
                                    }
                                    if (this.life <= 0 && typeof simulation.removeEphemera === "function") {
                                        simulation.removeEphemera(this);
                                    }
                                },
                            };
                            simulation.ephemera.push(hPiece);
                        }
                    }
                }

                // Tick Goku runtime (Ki Ascension cooldowns, upkeep drain, decay & afterimages)
                if (hasClassRuntime("goku") && typeof m !== "undefined" && m.alive) {
                    const gk = rt.goku;
                    const cfg = GOKU_CONFIG.kiAscension;
                    if (gk.stepDownCd > 0) gk.stepDownCd--;
                    if (gk.gateWarnCd > 0) gk.gateWarnCd--;
                    if (gk.uiDodgeCd > 0) gk.uiDodgeCd--;
                    if (gk.blastCd > 0) gk.blastCd--;
                    if (gk.volleyCd > 0) gk.volleyCd--;
                    if (gk.kameCd > 0) gk.kameCd--;
                    if (gk.kameWarpCd > 0) gk.kameWarpCd--;
                    if (gk.kameBeamT > 0) gk.kameBeamT--;
                    if (gk.itCd > 0) gk.itCd--;
                    if (gk.itDecoyCd > 0) gk.itDecoyCd--;
                    if (gk.empoweredT > 0) gk.empoweredT--;
                    if (gk.spiritCd > 0) gk.spiritCd--;
                    if (gk.spiritHurlCd > 0) gk.spiritHurlCd--;
                    if (gk.auraShockT > 0) gk.auraShockT--;
                    for (let i = gk.afterimages.length - 1; i >= 0; i--) {
                        if (--gk.afterimages[i].t <= 0) gk.afterimages.splice(i, 1);
                    }
                    if (gk.tier > 0 && !gk.channeling && !isUnlimitedEnergyActive()) {
                        const tObj = getGokuTierObj(gk.tier);
                        if (tObj.upkeepPerFrame > 0) {
                            m.energy = Math.max(0, m.energy - tObj.upkeepPerFrame);
                        }
                        if (m.energy <= 0.004) {
                            const prevTier = gk.tier;
                            gk.meter = Math.max(0, gk.meter - cfg.decayPerFrameWhenEmpty);
                            const nextTier = resolveGokuTierFromMeter(gk.meter);
                            if (nextTier !== prevTier) {
                                gk.tier = nextTier;
                                m.fieldMeterColor = getGokuTierObj(nextTier).accent;
                                if (typeof m.setMovement === "function") m.setMovement();
                                if (typeof b !== "undefined" && typeof b.setFireCD === "function") {
                                    try { b.setFireCD(); } catch (e) {}
                                }
                                if (m.pos) {
                                    floatingLabel({ x: m.pos.x, y: m.pos.y - 36 }, nextTier === 0 ? "BASE FORM" : getGokuTierObj(nextTier).short, "rgba(226, 232, 240,", 20);
                                }
                            }
                        }
                    }
                }

                // Movement lock hold for Saitama/Magnus/Tank/Jayden/Goku channeling
                if (typeof m !== "undefined" && m.alive && !gojoRuntime && isMovementLocked() && typeof player !== "undefined" && typeof Matter !== "undefined" && Matter.Body) {
                    Matter.Body.setVelocity(player, { x: 0, y: 0 });
                    if (typeof simulation !== "undefined") player.force.y = -player.mass * (simulation.g || 0);
                }

                updateClassCooldownHud();
                if (!isClassesEnabled()) return;
                ensureMpSync();
                const lvCleared = typeof level !== "undefined" ? (level.levelsCleared | 0) : 0;
                if (lvCleared === 0 && cyc < 10 && rt.lastRunKey !== "reset") {
                    resetRunState();
                } else if (lvCleared > 0) {
                    rt.lastRunKey = `lvl_${lvCleared}`;
                    if (!rt.orbPickedRun) {
                        rt.orbPickedRun = true;
                        removeExistingClassOrbs();
                    }
                }
                for (let i = rt.siphonArcs.length - 1; i >= 0; i--) {
                    if (--rt.siphonArcs[i].t <= 0) rt.siphonArcs.splice(i, 1);
                }
                for (let i = rt.medicPulses.length - 1; i >= 0; i--) {
                    const pl = rt.medicPulses[i];
                    pl.r += (pl.maxR - pl.r) * 0.22;
                    if (--pl.t <= 0) rt.medicPulses.splice(i, 1);
                }
                const preset = getPresetClass();
                if (
                    lvCleared === 0 &&
                    cyc > 20 &&
                    getEnabledClasses().length > 0 &&
                    !rt.orbPickedRun &&
                    !rt.orbSpawnedRun &&
                    !rt.activeClassId &&
                    (!preset || preset === "none") &&
                    typeof m !== "undefined" && m.alive &&
                    typeof simulation !== "undefined" && !simulation.onTitlePage &&
                    typeof powerUps !== "undefined" && typeof powerUps.directSpawn === "function"
                ) {
                    const hasOrb = typeof powerUp !== "undefined" && Array.isArray(powerUp) && powerUp.some((p) => p && p.name === "classOrb");
                    if (!hasOrb) powerUps.directSpawn(m.pos.x + 125, m.pos.y - 34, "classOrb", false);
                    rt.orbSpawnedRun = true;
                }
                const clsId = rt.activeClassId;
                if (!clsId || typeof m === "undefined" || !m.alive) return;
                if (clsId === "drone_swarm") {
                    m.fireCDcycle = Math.max(m.fireCDcycle || 0, (m.cycle || 0) + 12);
                    if (!rt.swarmApplied) grantSwarmBots();
                }
                if (clsId === "sniper" && typeof bullet !== "undefined" && Array.isArray(bullet)) {
                    for (const bt of bullet) {
                        if (bt && !bt.isMobBullet && !bt._sniperBoosted && typeof Matter !== "undefined" && Matter.Body && bt.velocity) {
                            bt._sniperBoosted = true;
                            Matter.Body.setVelocity(bt, { x: bt.velocity.x * 1.75, y: bt.velocity.y * 1.75 });
                        }
                    }
                }
                if (clsId === "medic" && cyc % 45 === 0) {
                    if (m.health < m.maxHealth) healPlayer(0.016 * (m.maxHealth || 1));
                    if (m.energy < m.maxEnergy) m.energy = Math.min(m.maxEnergy, m.energy + 0.045);
                    rt.medicPulses.push({ x: m.pos.x, y: m.pos.y, r: 26, maxR: 320, t: 22, maxT: 22 });
                    if (mpHasPeers() && typeof window !== "undefined" && window.ngonMP && typeof window.ngonMP.emit === "function") {
                        window.ngonMP.emit("classSkin", "medicPulse", {
                            x: Math.round(m.pos.x),
                            y: Math.round(m.pos.y),
                            r: 320,
                            heal: 0.02,
                            en: 0.055
                        });
                    }
                }
                if (!isMovementLocked() && typeof player !== "undefined" && player.velocity && typeof Matter !== "undefined" && Matter.Body) {
                    const cls = CLASS_BY_ID[clsId];
                    let spd = cls ? (cls.speedMult || 1) : 1;
                    if (clsId === "tank" && rt.tank.transformT >= 0.5 && rt.tank.treadsDashT <= 0) spd *= TANK_CONFIG.transform.speedMult;
                    if (clsId === "goku") spd *= getGokuTierObj().speedMult;
                    if (spd !== 1 && Math.abs(player.velocity.x) > 1.0) {
                        if (spd < 1) {
                            Matter.Body.setVelocity(player, { x: player.velocity.x * 0.962, y: player.velocity.y });
                        } else if (spd >= 1.15 && Math.abs(player.velocity.x) < 13.5) {
                            Matter.Body.setVelocity(player, { x: player.velocity.x * 1.032, y: player.velocity.y });
                        } else if (spd > 1 && Math.abs(player.velocity.x) < 12) {
                            Matter.Body.setVelocity(player, { x: player.velocity.x * 1.015, y: player.velocity.y });
                        }
                    }
                }
            },
            draw() {
                if (typeof ctx === "undefined") return;
                const cyc = typeof simulation !== "undefined" ? simulation.cycle : 0;
                for (let i = 0; i < rt.cursedParticles.length; i++) {
                    const pt = rt.cursedParticles[i];
                    const al = pt.life / Math.max(1, pt.maxLife);
                    ctx.save();
                    ctx.globalAlpha = al * 0.85;
                    ctx.beginPath();
                    ctx.arc(pt.x, pt.y, pt.r * (0.5 + 0.5 * al), 0, TAU);
                    ctx.fillStyle = pt.color;
                    ctx.fill();
                    ctx.restore();
                }
                const cls = getActiveClsObj();
                const gojoRuntime = hasGojoRuntime();
                if (gojoRuntime) {
                    drawUnlimitedVoidOverlay(cyc);
                }

                // Magnus Positional Play world checkerboard & Checkmate/Baby Magnus overlays
                if (hasClassRuntime("magnus")) {
                    const mg = rt.magnus;
                    if ((ownsClassField("magnus") || isMagnusActive()) && typeof m !== "undefined" && m.alive && m.pos) {
                        const ts = MAGNUS_CONFIG.positionalPlay.tileSize;
                        const R = MAGNUS_CONFIG.positionalPlay.radius * (typeof tech !== "undefined" ? (tech.fieldRange || 1) : 1) * (mg.zoneBoostT > 0 ? 1.3 : 1);
                        ctx.save();
                        ctx.beginPath();
                        ctx.arc(m.pos.x, m.pos.y, R, 0, TAU);
                        if (typeof ctx.clip === "function") ctx.clip();
                        const x0 = Math.floor((m.pos.x - R) / ts) * ts;
                        const y0 = Math.floor((m.pos.y - R) / ts) * ts;
                        for (let wx = x0; wx <= m.pos.x + R; wx += ts) {
                            for (let wy = y0; wy <= m.pos.y + R; wy += ts) {
                                const dark = ((Math.floor(wx / ts) + Math.floor(wy / ts)) & 1) === 1;
                                ctx.fillStyle = dark ? "rgba(15, 23, 42, 0.28)" : "rgba(248, 250, 252, 0.16)";
                                ctx.fillRect(wx, wy, ts, ts);
                            }
                        }
                        ctx.restore();
                        ctx.save();
                        ctx.beginPath();
                        ctx.arc(m.pos.x, m.pos.y, R, 0, TAU);
                        ctx.strokeStyle = mg.zoneBoostT > 0 ? "rgba(250, 204, 21, 0.78)" : "rgba(226, 232, 240, 0.45)";
                        ctx.lineWidth = mg.zoneBoostT > 0 ? 2.5 : 1.6;
                        ctx.stroke();
                        // Crisp monochrome coordinate file ticks
                        ctx.font = "700 15px monospace";
                        ctx.textAlign = "center";
                        ctx.fillStyle = "rgba(226, 232, 240, 0.72)";
                        const files = ["a", "b", "c", "d", "e", "f", "g", "h"];
                        for (let f = 0; f < 8; f++) {
                            const ang = (f / 8) * TAU;
                            ctx.fillText(files[f], m.pos.x + Math.cos(ang) * (R + 14), m.pos.y + Math.sin(ang) * (R + 14) + 5);
                        }
                        ctx.restore();
                    }
                    // Calculation marked target reticle
                    if (mg.markedMob && mg.markedMob.alive && mg.markedMob.position) {
                        const mp = mg.markedMob.position;
                        const mr = (mg.markedMob.radius || 22) + 12 + Math.sin(cyc * 0.18) * 3;
                        ctx.save();
                        ctx.translate(mp.x, mp.y);
                        ctx.rotate(cyc * 0.03);
                        ctx.strokeStyle = "rgba(250, 204, 21, 0.9)";
                        ctx.lineWidth = 2;
                        ctx.beginPath();
                        ctx.moveTo(0, -mr); ctx.lineTo(mr, 0); ctx.lineTo(0, mr); ctx.lineTo(-mr, 0); ctx.closePath();
                        ctx.stroke();
                        ctx.restore();
                    }
                    if (mg.babyAscentT > 0 && mg.babyCompanion) {
                        const bc = mg.babyCompanion;
                        if (typeof m !== "undefined" && m.pos) {
                            ctx.save();
                            ctx.beginPath();
                            ctx.moveTo(m.pos.x, m.pos.y);
                            ctx.lineTo(bc.x, bc.y);
                            ctx.strokeStyle = "rgba(250, 204, 21, 0.42)";
                            ctx.lineWidth = 3;
                            ctx.setLineDash([8, 6]);
                            ctx.stroke();
                            ctx.setLineDash([]);
                            ctx.restore();
                        }
                        drawBabyMagnusModel(ctx, bc, cyc);
                        ctx.save();
                        ctx.font = "900 26px monospace";
                        ctx.textAlign = "center";
                        ctx.strokeStyle = "rgba(15, 23, 42, 0.9)";
                        ctx.lineWidth = 5;
                        ctx.strokeText("1. e4!!   2. Ke2!!", bc.x, bc.y - 54);
                        ctx.fillStyle = "rgba(254, 240, 138, 0.98)";
                        ctx.fillText("1. e4!!   2. Ke2!!", bc.x, bc.y - 54);
                        ctx.restore();
                    }
                    if (mg.babySlamRingT > 0 && mg.babySlamPos) {
                        const prog = 1 - mg.babySlamRingT / 30;
                        const maxR = MAGNUS_CONFIG.babyMagnus.slamRadius;
                        ctx.save();
                        ctx.beginPath();
                        ctx.arc(mg.babySlamPos.x, mg.babySlamPos.y, 40 + prog * maxR, 0, TAU);
                        ctx.strokeStyle = `rgba(250, 204, 21, ${(1 - prog).toFixed(3)})`;
                        ctx.lineWidth = 14 * (1 - prog) + 2;
                        ctx.stroke();
                        ctx.beginPath();
                        ctx.arc(mg.babySlamPos.x, mg.babySlamPos.y, 24 + prog * maxR * 0.72, 0, TAU);
                        ctx.strokeStyle = `rgba(192, 132, 252, ${((1 - prog) * 0.9).toFixed(3)})`;
                        ctx.lineWidth = 7 * (1 - prog) + 1.5;
                        ctx.stroke();
                        ctx.restore();
                    }
                    if (mg.checkmateTopple) {
                        const tp = mg.checkmateTopple;
                        const prog = 1 - tp.t / tp.maxT;
                        const tilt = Math.min(Math.PI * 0.52, prog * Math.PI * 0.65);
                        drawChessPiece(ctx, "king", tp.x, tp.y, { height: 56, theme: "obsidian", tilt, hopPhase: 0 });
                    }
                    if (mg.gambitBannerT > 0 && mg.gambitBannerPos) {
                        const al = Math.min(1, mg.gambitBannerT / 15);
                        ctx.save();
                        ctx.font = "900 30px Arial, sans-serif";
                        ctx.textAlign = "center";
                        ctx.strokeStyle = `rgba(15,23,42,${al})`;
                        ctx.lineWidth = 5;
                        ctx.strokeText("BRILLIANT!!", mg.gambitBannerPos.x, mg.gambitBannerPos.y - 44);
                        ctx.fillStyle = `rgba(250,204,21,${al})`;
                        ctx.fillText("BRILLIANT!!", mg.gambitBannerPos.x, mg.gambitBannerPos.y - 44);
                        ctx.restore();
                    }
                }

                // Jayden Sweeping Laser Eyes, GothamChess Meme Flash, Free Will Snap & Draw Banner
                if (hasClassRuntime("jayden")) {
                    const jd = rt.jayden;
                    if (jd.freeWillBeamT > 0 && jd.freeWillBeamPos && typeof m !== "undefined" && m.pos) {
                        const al = jd.freeWillBeamT / 18;
                        ctx.save();
                        ctx.beginPath();
                        ctx.moveTo(m.pos.x, m.pos.y - 8);
                        ctx.quadraticCurveTo(
                            (m.pos.x + jd.freeWillBeamPos.x) * 0.5,
                            Math.min(m.pos.y, jd.freeWillBeamPos.y) - 46,
                            jd.freeWillBeamPos.x,
                            jd.freeWillBeamPos.y
                        );
                        ctx.strokeStyle = `rgba(217, 70, 239, ${(0.88 * al).toFixed(3)})`;
                        ctx.lineWidth = 4.5 * al + 1.2;
                        ctx.stroke();
                        ctx.beginPath();
                        ctx.arc(jd.freeWillBeamPos.x, jd.freeWillBeamPos.y, 26 * (1 - al * 0.4), 0, TAU);
                        ctx.strokeStyle = `rgba(249, 115, 22, ${(0.8 * al).toFixed(3)})`;
                        ctx.lineWidth = 2.5;
                        ctx.stroke();
                        ctx.restore();
                    }
                    if (jd.laserActive && typeof m !== "undefined" && m.pos) {
                        const cfg = JAYDEN_CONFIG.laserEyes;
                        const aim = Number.isFinite(jd.laserAim) ? jd.laserAim : (Number.isFinite(m.angle) ? m.angle : 0);
                        const origin = { x: m.pos.x + Math.cos(aim) * 14, y: m.pos.y - 10 + Math.sin(aim) * 8 };
                        const range = cfg.beamRange * (typeof tech !== "undefined" ? (tech.fieldRange || 1) : 1);
                        let endPt = { x: origin.x + Math.cos(aim) * range, y: origin.y + Math.sin(aim) * range };
                        if (typeof vertexCollision === "function" && typeof map !== "undefined") {
                            const hit = vertexCollision(origin, endPt, [map]);
                            if (hit && hit.dist2 < Infinity) endPt = { x: hit.x, y: hit.y };
                        }
                        const perpX = -Math.sin(aim) * 5.2;
                        const perpY = Math.cos(aim) * 5.2;
                        ctx.save();
                        for (const sign of [-1, 1]) {
                            const sx = origin.x + perpX * sign;
                            const sy = origin.y + perpY * sign;
                            const ex = endPt.x + perpX * sign * 0.4;
                            const ey = endPt.y + perpY * sign * 0.4;
                            ctx.beginPath();
                            ctx.moveTo(sx, sy);
                            ctx.lineTo(ex, ey);
                            ctx.strokeStyle = "rgba(239, 68, 68, 0.34)";
                            ctx.lineWidth = 14 + Math.sin(cyc * 0.6) * 2;
                            ctx.lineCap = "round";
                            ctx.stroke();
                            ctx.beginPath();
                            ctx.moveTo(sx, sy);
                            ctx.lineTo(ex, ey);
                            ctx.strokeStyle = "#ef4444";
                            ctx.lineWidth = 5.5;
                            ctx.stroke();
                            ctx.beginPath();
                            ctx.moveTo(sx, sy);
                            ctx.lineTo(ex, ey);
                            ctx.strokeStyle = "#fef2f2";
                            ctx.lineWidth = 2.0;
                            ctx.stroke();
                            ctx.beginPath();
                            ctx.arc(sx, sy, 5.5, 0, TAU);
                            ctx.fillStyle = "#fef2f2";
                            ctx.fill();
                        }
                        ctx.beginPath();
                        ctx.arc(endPt.x, endPt.y, 12 + Math.sin(cyc * 0.7) * 4, 0, TAU);
                        ctx.fillStyle = "rgba(249, 115, 22, 0.52)";
                        ctx.fill();
                        ctx.restore();
                    }
                    if (jd.memeFlashT > 0 || jd.drawBannerT > 0) {
                        const runHudOverlay = () => {
                            if (jd.memeFlashT > 0) {
                                const maxF = Math.max(1, JAYDEN_CONFIG.laserEyes.memeFlashFrames);
                                const al = Math.min(1, jd.memeFlashT / 8) * Math.min(1, (maxF - jd.memeFlashT + 3) / 4);
                                ctx.save();
                                ctx.setTransform(1, 0, 0, 1, 0, 0);
                                const w = (typeof canvas !== "undefined" && canvas.width) || 1280;
                                const h = (typeof canvas !== "undefined" && canvas.height) || 720;
                                ctx.globalAlpha = al;
                                ctx.fillStyle = "#020617";
                                ctx.fillRect(0, 0, w, h);
                                const meme = getGothamMemeImage();
                                let eyeLX = w * 0.455;
                                let eyeRX = w * 0.545;
                                let eyeY = h * 0.415;
                                if (meme && meme.complete && meme.naturalWidth > 0 && meme.naturalHeight > 0) {
                                    const aspect = meme.naturalWidth / meme.naturalHeight;
                                    let drawW = w;
                                    let drawH = w / aspect;
                                    if (drawH < h) {
                                        drawH = h;
                                        drawW = h * aspect;
                                    }
                                    const dx = (w - drawW) * 0.5;
                                    const dy = (h - drawH) * 0.5;
                                    try { ctx.filter = "contrast(1.38) saturate(1.45)"; } catch (e) {}
                                    ctx.drawImage(meme, dx, dy, drawW, drawH);
                                    try { ctx.filter = "none"; } catch (e) {}
                                    eyeLX = dx + drawW * 0.445;
                                    eyeRX = dx + drawW * 0.555;
                                    eyeY = dy + drawH * 0.37;
                                }
                                // Crimson contrast vignette + twin glowing laser eyes
                                const vig = ctx.createRadialGradient(w * 0.5, h * 0.44, w * 0.12, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
                                vig.addColorStop(0, "rgba(220, 38, 38, 0.08)");
                                vig.addColorStop(1, "rgba(127, 29, 29, 0.72)");
                                ctx.fillStyle = vig;
                                ctx.fillRect(0, 0, w, h);
                                for (const ex of [eyeLX, eyeRX]) {
                                    const eg = ctx.createRadialGradient(ex, eyeY, 2, ex, eyeY, 54);
                                    eg.addColorStop(0, "rgba(255, 255, 255, 1)");
                                    eg.addColorStop(0.25, "rgba(239, 68, 68, 0.95)");
                                    eg.addColorStop(1, "rgba(239, 68, 68, 0)");
                                    ctx.fillStyle = eg;
                                    ctx.beginPath();
                                    ctx.arc(ex, eyeY, 54, 0, TAU);
                                    ctx.fill();
                                    ctx.strokeStyle = "rgba(254, 202, 202, 0.95)";
                                    ctx.lineWidth = 3;
                                    ctx.beginPath();
                                    ctx.moveTo(ex - 90, eyeY);
                                    ctx.lineTo(ex + 90, eyeY);
                                    ctx.stroke();
                                }
                                ctx.restore();
                            }
                            if (jd.drawBannerT > 0) {
                                const al = Math.min(1, jd.drawBannerT / 15);
                                ctx.save();
                                ctx.setTransform(1, 0, 0, 1, 0, 0);
                                const w = (typeof canvas !== "undefined" && canvas.width) || 1280;
                                const h = (typeof canvas !== "undefined" && canvas.height) || 720;
                                ctx.font = "900 48px Arial, sans-serif";
                                ctx.textAlign = "center";
                                ctx.strokeStyle = `rgba(15, 23, 42, ${al})`;
                                ctx.lineWidth = 7;
                                ctx.strokeText("½ - ½  STALEMATE DRAW", w * 0.5, h * 0.24);
                                ctx.fillStyle = `rgba(248, 250, 252, ${al})`;
                                ctx.fillText("½ - ½  STALEMATE DRAW", w * 0.5, h * 0.24);
                                ctx.restore();
                            }
                        };
                        if (typeof window !== "undefined" && window.ngonMP && typeof window.ngonMP.withoutVm === "function") {
                            window.ngonMP.withoutVm(runHudOverlay);
                        } else {
                            runHudOverlay();
                        }
                    }
                }

                // Saitama afterimages, Serious Punch screen dim & beam, and ACHOO sneeze gust
                if (hasClassRuntime("saitama")) {
                    const sa = rt.saitama;
                    for (const af of sa.afterimages) {
                        const al = (af.t / Math.max(1, af.maxT)) * 0.45;
                        ctx.save();
                        ctx.globalAlpha = al;
                        ctx.beginPath();
                        ctx.arc(af.x, af.y, 28, 0, TAU);
                        ctx.fillStyle = "#fde047";
                        ctx.fill();
                        ctx.strokeStyle = "#fef08a";
                        ctx.lineWidth = 2;
                        ctx.stroke();
                        ctx.restore();
                    }
                    if (sa.seriousDimT > 0) {
                        const al = Math.min(1, sa.seriousDimT / 18) * 0.48;
                        ctx.save();
                        ctx.setTransform(1, 0, 0, 1, 0, 0);
                        const w = (typeof canvas !== "undefined" && canvas.width) || 1280;
                        const h = (typeof canvas !== "undefined" && canvas.height) || 720;
                        ctx.fillStyle = `rgba(2, 6, 23, ${al.toFixed(3)})`;
                        ctx.fillRect(0, 0, w, h);
                        ctx.restore();
                    }
                    if (sa.seriousBeam) {
                        const sb = sa.seriousBeam;
                        const al = Math.min(1, sb.t / 12);
                        ctx.save();
                        ctx.translate(sb.x, sb.y);
                        ctx.rotate(sb.angle);
                        const grad = ctx.createLinearGradient(0, -sb.halfW, 0, sb.halfW);
                        grad.addColorStop(0, "rgba(254, 240, 138, 0)");
                        grad.addColorStop(0.28, `rgba(250, 204, 21, ${(0.55 * al).toFixed(3)})`);
                        grad.addColorStop(0.5, `rgba(255, 255, 255, ${(0.95 * al).toFixed(3)})`);
                        grad.addColorStop(0.72, `rgba(239, 68, 68, ${(0.55 * al).toFixed(3)})`);
                        grad.addColorStop(1, "rgba(239, 68, 68, 0)");
                        ctx.fillStyle = grad;
                        ctx.fillRect(0, -sb.halfW, sb.len, sb.halfW * 2);
                        ctx.restore();
                    }
                    if (sa.sneezeRingT > 0 && typeof m !== "undefined" && m.pos) {
                        const prog = 1 - sa.sneezeRingT / 26;
                        const maxRad = (SAITAMA_CONFIG.seriousSneeze && SAITAMA_CONFIG.seriousSneeze.gustRadius) || 500;
                        const rad = 50 + prog * maxRad;
                        ctx.save();
                        ctx.beginPath();
                        ctx.arc(m.pos.x, m.pos.y, rad, 0, TAU);
                        ctx.strokeStyle = `rgba(248, 250, 252, ${((1 - prog) * 0.9).toFixed(3)})`;
                        ctx.lineWidth = 18 * (1 - prog) + 3;
                        ctx.stroke();
                        ctx.beginPath();
                        ctx.arc(m.pos.x, m.pos.y, rad * 0.72, 0, TAU);
                        ctx.strokeStyle = `rgba(254, 240, 138, ${((1 - prog) * 0.65).toFixed(3)})`;
                        ctx.lineWidth = 8 * (1 - prog) + 1.5;
                        ctx.stroke();
                        ctx.restore();
                    }
                    if (sa.sneezeTextT > 0) {
                        const al = Math.min(1, sa.sneezeTextT / 15);
                        ctx.save();
                        ctx.setTransform(1, 0, 0, 1, 0, 0);
                        const w = (typeof canvas !== "undefined" && canvas.width) || 1280;
                        const h = (typeof canvas !== "undefined" && canvas.height) || 720;
                        ctx.font = "900 72px Arial, sans-serif";
                        ctx.textAlign = "center";
                        ctx.strokeStyle = `rgba(15, 23, 42, ${al})`;
                        ctx.lineWidth = 10;
                        ctx.strokeText("ACHOO!!", w * 0.5, h * 0.34);
                        ctx.fillStyle = `rgba(254, 240, 138, ${al})`;
                        ctx.fillText("ACHOO!!", w * 0.5, h * 0.34);
                        ctx.restore();
                    }
                }

                // Hakari Pachinko Slot Spin / Idle Death Gamble Reels & Fever Aura
                if (hasClassRuntime("hakari")) {
                    const hk = rt.hakari;
                    if (hk.domainActiveT > 0 || hk.slotSpinT > 0 || hk.slotBannerT > 0) {
                        ctx.save();
                        ctx.setTransform(1, 0, 0, 1, 0, 0);
                        const w = (typeof canvas !== "undefined" && canvas.width) || 1280;
                        const h = (typeof canvas !== "undefined" && canvas.height) || 720;
                        if (hk.domainActiveT > 0) {
                            ctx.fillStyle = "rgba(6, 78, 59, 0.34)";
                            ctx.fillRect(0, 0, w, h);
                        }
                        const reels = hk.domainActiveT > 0 ? hk.domainReels : hk.slotReels;
                        const boxW = 240;
                        const boxH = 82;
                        const bx = w * 0.5 - boxW * 0.5;
                        const by = h * 0.14;
                        ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
                        ctx.strokeStyle = hk.reachT > 0 ? "#ec4899" : "#10b981";
                        ctx.lineWidth = 3;
                        ctx.fillRect(bx, by, boxW, boxH);
                        ctx.strokeRect(bx, by, boxW, boxH);
                        const symColors = { 7: "#facc15", "★": "#38bdf8", "♥": "#f43f5e", "◆": "#a855f7", "●": "#10b981" };
                        for (let r = 0; r < 3; r++) {
                            const sym = String((reels && reels[r]) || "7");
                            const rx = bx + 42 + r * 78;
                            const ry = by + 50;
                            ctx.font = "900 34px Arial, sans-serif";
                            ctx.textAlign = "center";
                            ctx.fillStyle = symColors[sym] || "#e2e8f0";
                            ctx.fillText(sym, rx, ry);
                        }
                        if (hk.slotBanner && hk.slotBannerT > 0) {
                            ctx.font = "900 22px Arial, sans-serif";
                            ctx.textAlign = "center";
                            ctx.strokeStyle = "#0f172a";
                            ctx.lineWidth = 4;
                            ctx.strokeText(hk.slotBanner, w * 0.5, by + boxH + 26);
                            ctx.fillStyle = "#fde047";
                            ctx.fillText(hk.slotBanner, w * 0.5, by + boxH + 26);
                        }
                        ctx.restore();
                    }
                }

                if (typeof m !== "undefined" && m.alive) {
                    if (gojoRuntime || rt.cursedPose.type) {
                        drawGojoPose(cyc);
                    } else if (m.isAltSkin) {
                        const poseXform = getActionPoseTransform();
                        if (poseXform) drawActionArmsAndProps(poseXform, true);
                    }
                    if (gojoRuntime) {
                        const g = rt.gojo;
                        if (cls && cls.id === "gojo") {
                            ctx.save();
                            ctx.beginPath();
                            ctx.arc(m.pos.x, m.pos.y, 38 + Math.sin(cyc * 0.1) * 2, 0, TAU);
                            ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
                            ctx.lineWidth = 1.6;
                            ctx.stroke();
                            ctx.restore();
                        }
                        if (g.infinityActive && g.infinityCd <= 0 && g.infinityHits > 0) {
                            const frac = g.infinityExpandT / Math.max(1, GOJO_CONFIG.infinity.activationAnimFrames);
                            const fScale = typeof tech !== "undefined" ? (tech.fieldRange || 1) : 1;
                            const pad = (8 + 14 * frac) * fScale;
                            const shimmer = Math.sin(cyc * 0.18) * 1.6;
                            const py = m.pos.y + (g.levitateOffsetY || 0);
                            const yOff = Math.max(18, Math.min(72, Number.isFinite(m.yOff) ? m.yOff : 49));
                            const anchorY = py + yOff * 0.28;
                            const flip = (m.angle > -Math.PI * 0.5 && m.angle < Math.PI * 0.5) ? 1 : -1;
                            const rawFootX = (m.foot && Number.isFinite(m.foot.x)) ? m.foot.x * flip : 0;
                            const rawFootY = (m.foot && Number.isFinite(m.foot.y)) ? m.foot.y : yOff;
                            const rawKneeX = (m.knee && Number.isFinite(m.knee.x)) ? m.knee.x * flip : 0;
                            const rawKneeY = (m.knee && Number.isFinite(m.knee.y)) ? m.knee.y : yOff * 0.55;
                            const footX = Math.max(-44, Math.min(44, rawFootX));
                            const footY = Math.max(-18, Math.min(76, rawFootY));
                            const kneeX = Math.max(-40, Math.min(40, rawKneeX));
                            const kneeY = Math.max(-18, Math.min(64, rawKneeY));
                            const lobes = [
                                { x: m.pos.x, y: py, r: 30 + pad },
                                { x: m.pos.x - 10, y: py + 16, r: 20 + pad * 0.85 },
                                { x: m.pos.x + 10, y: py + 16, r: 20 + pad * 0.85 },
                                { x: m.pos.x + kneeX * 0.7, y: py + kneeY, r: 16 + pad * 0.75 },
                                { x: m.pos.x - kneeX * 0.5, y: py + kneeY, r: 15 + pad * 0.7 },
                                { x: m.pos.x + footX - 8, y: py + footY + 2, r: 14 + pad * 0.7 },
                                { x: m.pos.x + footX + 8, y: py + footY + 2, r: 14 + pad * 0.7 },
                                { x: m.pos.x - footX * 0.6, y: py + footY + 2, r: 13 + pad * 0.65 },
                            ];
                            const maxTipReach = 74 * fScale;
                            const pushActiveTip = (tipPos, r) => {
                                if (!tipPos || !Number.isFinite(tipPos.x) || !Number.isFinite(tipPos.y)) return;
                                const dx = tipPos.x - m.pos.x;
                                const dy = tipPos.y - anchorY;
                                const dist = Math.hypot(dx, dy);
                                if (dist > maxTipReach && dist > 0.001) {
                                    lobes.push({ x: m.pos.x + (dx / dist) * maxTipReach, y: anchorY + (dy / dist) * maxTipReach, r });
                                } else {
                                    lobes.push({ x: tipPos.x, y: tipPos.y, r });
                                }
                            };
                            if ((g.pose === "red_charge" || g.pose === "red_recoil") && g.redTipPos) pushActiveTip(g.redTipPos, 14 + pad * 0.6);
                            if ((g.pose === "blue_hold" || g.pose === "blue_thrust") && g.blueTipPos) pushActiveTip(g.blueTipPos, 14 + pad * 0.6);
                            if ((g.pose === "purple_charge" || g.pose === "purple_nuke_raise") && g.purpleTipPos) pushActiveTip(g.purpleTipPos, 16 + pad * 0.65);
                            const N = 48;
                            const radii = new Float32Array(N);
                            const maxContourR = 128 * fScale;
                            for (let i = 0; i < N; i++) {
                                const ang = (i / N) * TAU;
                                const ux = Math.cos(ang);
                                const uy = Math.sin(ang);
                                let maxDist = 28 + pad;
                                for (let j = 0; j < lobes.length; j++) {
                                    const lb = lobes[j];
                                    const lx = lb.x - m.pos.x;
                                    const ly = lb.y - anchorY;
                                    const proj = lx * ux + ly * uy;
                                    const perpSq = (lx * lx + ly * ly) - proj * proj;
                                    const disc = lb.r * lb.r - perpSq;
                                    if (disc > 0) {
                                        const dist = proj + Math.sqrt(disc);
                                        if (dist > maxDist) maxDist = dist;
                                    }
                                }
                                radii[i] = Math.min(maxContourR, maxDist + Math.sin(ang * 5 - cyc * 0.14) * 1.1 + shimmer);
                            }
                            let smooth = radii;
                            for (let pass = 0; pass < 2; pass++) {
                                const next = new Float32Array(N);
                                for (let i = 0; i < N; i++) {
                                    const prevR = smooth[(i + N - 1) % N];
                                    const curR = smooth[i];
                                    const nextR = smooth[(i + 1) % N];
                                    next[i] = prevR * 0.25 + curR * 0.5 + nextR * 0.25;
                                }
                                smooth = next;
                            }
                            const traceContour = (inset = 0) => {
                                const pts = [];
                                for (let i = 0; i < N; i++) {
                                    const ang = (i / N) * TAU;
                                    const rr = Math.max(12, smooth[i] - inset);
                                    pts.push({ x: m.pos.x + Math.cos(ang) * rr, y: anchorY + Math.sin(ang) * rr });
                                }
                                ctx.beginPath();
                                const m0x = (pts[N - 1].x + pts[0].x) * 0.5;
                                const m0y = (pts[N - 1].y + pts[0].y) * 0.5;
                                ctx.moveTo(m0x, m0y);
                                for (let i = 0; i < N; i++) {
                                    const p1 = pts[i];
                                    const p2 = pts[(i + 1) % N];
                                    ctx.quadraticCurveTo(p1.x, p1.y, (p1.x + p2.x) * 0.5, (p1.y + p2.y) * 0.5);
                                }
                                ctx.closePath();
                            };
                            ctx.save();
                            const maxBodyR = Math.max(64, yOff + 48) * fScale;
                            const ig = ctx.createRadialGradient(m.pos.x, anchorY, maxBodyR * 0.35, m.pos.x, anchorY, maxBodyR);
                            ig.addColorStop(0, "rgba(186, 230, 253, 0.03)");
                            ig.addColorStop(0.72, "rgba(125, 211, 252, 0.12)");
                            ig.addColorStop(1, "rgba(224, 242, 254, 0.34)");
                            traceContour(0);
                            ctx.fillStyle = ig;
                            ctx.fill();
                            ctx.strokeStyle = "rgba(186, 230, 253, 0.88)";
                            ctx.lineWidth = 2.2;
                            ctx.stroke();
                            traceContour(4.5);
                            ctx.strokeStyle = "rgba(56, 189, 248, 0.42)";
                            ctx.setLineDash([10, 8]);
                            ctx.lineDashOffset = -cyc * 0.9;
                            ctx.lineWidth = 1.4;
                            ctx.stroke();
                            ctx.setLineDash([]);
                            for (const rp of g.infinityRipples) {
                                const p = 1 - rp.t / Math.max(1, rp.maxT);
                                const normAng = ((rp.angle % TAU) + TAU) % TAU;
                                const idx = Math.round((normAng / TAU) * N) % N;
                                const edgeR = smooth[idx] || 48;
                                const rx = m.pos.x + Math.cos(rp.angle) * edgeR;
                                const ry = anchorY + Math.sin(rp.angle) * edgeR;
                                ctx.beginPath();
                                ctx.arc(rx, ry, 9 + p * 32, 0, TAU);
                                ctx.strokeStyle = `rgba(224, 242, 254, ${(1 - p) * 0.92})`;
                                ctx.lineWidth = 2.4 * (1 - p) + 0.6;
                                ctx.stroke();
                            }
                            ctx.restore();
                        }
                        if (g.purpleFlashT > 0) {
                            const runPurpleFlash = () => {
                                const fAl = g.purpleFlashT / Math.max(1, GOJO_CONFIG.purple.mergeFlashFrames);
                                ctx.save();
                                ctx.setTransform(1, 0, 0, 1, 0, 0);
                                const w = (typeof canvas !== "undefined" && canvas.width) || 1280;
                                const h = (typeof canvas !== "undefined" && canvas.height) || 720;
                                ctx.fillStyle = `rgba(192, 132, 252, ${(0.24 * fAl).toFixed(3)})`;
                                ctx.fillRect(0, 0, w, h);
                                ctx.restore();
                            };
                            if (typeof window !== "undefined" && window.ngonMP && typeof window.ngonMP.withoutVm === "function") {
                                window.ngonMP.withoutVm(runPurpleFlash);
                            } else {
                                runPurpleFlash();
                            }
                        }
                    }
                    // Hakari Shutter Gate & Jackpot Fever aura
                    if (hasClassRuntime("hakari")) {
                        const hk = rt.hakari;
                        if (hk.shutterActive && hk.shutterCd <= 0 && hk.shutterHits > 0) {
                            const R = HAKARI_CONFIG.shutterGate.radius * (typeof tech !== "undefined" ? (tech.fieldRange || 1) : 1);
                            const slam = hk.shutterSlamT > 0 ? 1 - hk.shutterSlamT / 14 : 1;
                            const halfGap = 18 * (1 - slam);
                            ctx.save();
                            ctx.translate(m.pos.x, m.pos.y);
                            ctx.fillStyle = hk.reachT > 0 ? "rgba(236, 72, 153, 0.22)" : "rgba(16, 185, 129, 0.22)";
                            ctx.strokeStyle = hk.reachT > 0 ? "#ec4899" : "#10b981";
                            ctx.lineWidth = 3.5;
                            // Left & right sliding steel pachinko gates
                            ctx.beginPath();
                            ctx.arc(-halfGap, 0, R, Math.PI * 0.58, Math.PI * 1.42);
                            ctx.stroke();
                            ctx.fill();
                            ctx.beginPath();
                            ctx.arc(halfGap, 0, R, -Math.PI * 0.42, Math.PI * 0.42);
                            ctx.stroke();
                            ctx.fill();
                            ctx.restore();
                        }
                        if (hk.jackpotT > 0) {
                            const hue = (cyc * 6) % 360;
                            ctx.save();
                            ctx.beginPath();
                            ctx.arc(m.pos.x, m.pos.y, 44 + Math.sin(cyc * 0.25) * 4, 0, TAU);
                            ctx.strokeStyle = `hsla(${hue}, 95%, 62%, 0.88)`;
                            ctx.lineWidth = 4;
                            ctx.stroke();
                            ctx.restore();
                        }
                    }
                    // Jayden Easily Distracted large context-aware speech bubble
                    if (hasClassRuntime("jayden") && rt.jayden.distractT > 0 && rt.jayden.distractBubble) {
                        const txt = rt.jayden.distractBubble;
                        ctx.save();
                        ctx.font = "900 26px Arial, sans-serif";
                        const tw = Math.max(180, ctx.measureText(txt).width + 38);
                        const bh = 48;
                        const bx = m.pos.x - tw * 0.5;
                        const by = m.pos.y - 122;
                        ctx.beginPath();
                        if (typeof ctx.roundRect === "function") ctx.roundRect(bx + 3, by + 4, tw, bh, 12);
                        else ctx.rect(bx + 3, by + 4, tw, bh);
                        ctx.fillStyle = "rgba(15, 23, 42, 0.22)";
                        ctx.fill();
                        ctx.beginPath();
                        if (typeof ctx.roundRect === "function") ctx.roundRect(bx, by, tw, bh, 12);
                        else ctx.rect(bx, by, tw, bh);
                        ctx.fillStyle = "#fffbeb";
                        ctx.fill();
                        ctx.strokeStyle = "#ea580c";
                        ctx.lineWidth = 3;
                        ctx.stroke();
                        // Speech bubble tail pointer
                        ctx.beginPath();
                        ctx.moveTo(m.pos.x - 10, by + bh);
                        ctx.lineTo(m.pos.x, by + bh + 13);
                        ctx.lineTo(m.pos.x + 10, by + bh);
                        ctx.closePath();
                        ctx.fillStyle = "#fffbeb";
                        ctx.fill();
                        ctx.stroke();
                        ctx.fillStyle = "#0f172a";
                        ctx.textAlign = "center";
                        ctx.textBaseline = "middle";
                        ctx.fillText(txt, m.pos.x, by + bh * 0.5 + 1);
                        ctx.restore();
                    }
                    // Goku Saiyan Tiered Aura, Lightning Sparks, Afterimages, Form Pill & Overhead Spirit Bomb Sphere
                    if (hasClassRuntime("goku")) {
                        const gk = rt.goku;
                        const tObj = getGokuTierObj(gk.tier);
                        for (const af of gk.afterimages) {
                            const al = (af.t / Math.max(1, af.maxT)) * 0.48;
                            ctx.save();
                            ctx.globalAlpha = al;
                            ctx.beginPath();
                            ctx.arc(af.x, af.y, 28, 0, TAU);
                            ctx.fillStyle = af.color || tObj.accent;
                            ctx.fill();
                            ctx.strokeStyle = "#f8fafc";
                            ctx.lineWidth = 2;
                            ctx.stroke();
                            ctx.restore();
                        }
                        if (gk.tier > 0 || gk.channeling || gk.auraShockT > 0) {
                            const baseR = 38 + gk.tier * 4 + (gk.channeling ? 8 : 0);
                            const flameCount = 8 + gk.tier * 2;
                            ctx.save();
                            // Outer flickering Saiyan aura ring
                            ctx.beginPath();
                            for (let s = 0; s <= flameCount; s++) {
                                const ang = (s / flameCount) * TAU;
                                const spike = s % 2 === 0 ? 9 + gk.tier * 2.5 + Math.sin(cyc * 0.45 + s * 1.3) * 4 : -2;
                                const r = baseR + spike;
                                const px = m.pos.x + Math.cos(ang) * r;
                                const py = m.pos.y + Math.sin(ang) * r * 1.08;
                                if (s === 0) ctx.moveTo(px, py);
                                else ctx.lineTo(px, py);
                            }
                            ctx.closePath();
                            ctx.fillStyle = tObj.auraColor;
                            ctx.globalAlpha = gk.tier === 0 ? 0.14 : (0.18 + gk.tier * 0.03);
                            ctx.fill();
                            ctx.globalAlpha = gk.tier === 0 ? 0.45 : 0.85;
                            ctx.strokeStyle = tObj.accent;
                            ctx.lineWidth = gk.tier >= 4 ? 2.8 : 2.1;
                            ctx.stroke();

                            // SSJ2 & SSJ3 electric bio-lightning crackles
                            if (gk.tier === 2 || gk.tier === 3) {
                                ctx.strokeStyle = gk.tier === 2 ? "#7dd3fc" : "#fef08a";
                                ctx.lineWidth = 2;
                                for (let bIdx = 0; bIdx < gk.tier + 1; bIdx++) {
                                    const ang = ((cyc * 0.27 + bIdx * 1.9) % TAU);
                                    const x1 = m.pos.x + Math.cos(ang) * (baseR * 0.72);
                                    const y1 = m.pos.y + Math.sin(ang) * (baseR * 0.72);
                                    const xm = m.pos.x + Math.cos(ang + 0.28) * (baseR + 8);
                                    const ym = m.pos.y + Math.sin(ang + 0.28) * (baseR + 8);
                                    const x2 = m.pos.x + Math.cos(ang - 0.12) * (baseR + 18);
                                    const y2 = m.pos.y + Math.sin(ang - 0.12) * (baseR + 18);
                                    ctx.beginPath();
                                    ctx.moveTo(x1, y1);
                                    ctx.lineTo(xm, ym);
                                    ctx.lineTo(x2, y2);
                                    ctx.stroke();
                                }
                            }
                            // Ultra Instinct silver shimmer & dodge ring
                            if (gk.tier >= 5) {
                                ctx.beginPath();
                                ctx.arc(m.pos.x, m.pos.y, baseR + 14 + Math.sin(cyc * 0.22) * 3, 0, TAU);
                                ctx.strokeStyle = "rgba(226, 232, 240, 0.78)";
                                ctx.setLineDash([7, 6]);
                                ctx.lineDashOffset = -cyc * 0.8;
                                ctx.lineWidth = 2.2;
                                ctx.stroke();
                                ctx.setLineDash([]);
                            }
                            // Tier-up radial shockwave flash
                            if (gk.auraShockT > 0) {
                                const prog = 1 - gk.auraShockT / 20;
                                ctx.beginPath();
                                ctx.arc(m.pos.x, m.pos.y, 44 + prog * 120, 0, TAU);
                                ctx.strokeStyle = tObj.accent;
                                ctx.globalAlpha = 1 - prog;
                                ctx.lineWidth = 6 * (1 - prog) + 1.5;
                                ctx.stroke();
                            }
                            ctx.restore();
                        }
                        if (gk.empoweredT > 0) {
                            ctx.save();
                            ctx.beginPath();
                            ctx.arc(m.pos.x, m.pos.y, 35, 0, TAU);
                            ctx.strokeStyle = "rgba(250, 204, 21, 0.85)";
                            ctx.lineWidth = 2.4;
                            ctx.stroke();
                            ctx.restore();
                        }
                        // Overhead channeling Spirit Bomb Genki sphere
                        if (gk.spiritCharging && gk.spiritOrbPos) {
                            const op = gk.spiritOrbPos;
                            const rad = 26 + gk.spiritCharge * 74;
                            ctx.save();
                            const grad = ctx.createRadialGradient(op.x, op.y, rad * 0.2, op.x, op.y, rad);
                            grad.addColorStop(0, "rgba(255, 255, 255, 0.98)");
                            grad.addColorStop(0.5, "rgba(125, 211, 252, 0.82)");
                            grad.addColorStop(1, "rgba(37, 99, 235, 0.14)");
                            ctx.beginPath();
                            ctx.arc(op.x, op.y, rad, 0, TAU);
                            ctx.fillStyle = grad;
                            ctx.fill();
                            ctx.strokeStyle = "rgba(224, 242, 254, 0.95)";
                            ctx.lineWidth = 3;
                            ctx.stroke();
                            for (let k = 0; k < 5; k++) {
                                const ang = (cyc * 0.12 + (k * TAU) / 5);
                                const dIn = rad + 36 - ((cyc * 4 + k * 9) % 36);
                                ctx.beginPath();
                                ctx.arc(op.x + Math.cos(ang) * dIn, op.y + Math.sin(ang) * dIn, 3.2, 0, TAU);
                                ctx.fillStyle = "#e0f2fe";
                                ctx.fill();
                            }
                            ctx.restore();
                        }
                        // Overhead form badge (non-hue-only text + compact charge bar when channeling/transformed)
                        if (gk.tier > 0 || gk.channeling) {
                            ctx.save();
                            const labelTxt = `${tObj.short} ${Math.round(gk.meter * 100)}%`;
                            ctx.font = "900 12px Arial, sans-serif";
                            ctx.textAlign = "center";
                            const bw = Math.max(70, ctx.measureText(labelTxt).width + 16);
                            const bx = m.pos.x - bw * 0.5;
                            const by = m.pos.y - 78;
                            ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
                            ctx.strokeStyle = tObj.accent;
                            ctx.lineWidth = 1.6;
                            ctx.fillRect(bx, by, bw, 19);
                            ctx.strokeRect(bx, by, bw, 19);
                            ctx.fillStyle = "#f8fafc";
                            ctx.fillText(labelTxt, m.pos.x, by + 13.5);
                            ctx.restore();
                        }
                    }
                    if (cls && cls.id !== "gojo") {
                        ctx.save();
                        ctx.beginPath();
                        ctx.arc(m.pos.x, m.pos.y, 40 + Math.sin(cyc * 0.08) * 3, 0, TAU);
                        ctx.strokeStyle = cls.color;
                        ctx.globalAlpha = cls.id === "ghost" ? 0.38 : 0.62;
                        ctx.lineWidth = cls.id === "tank" ? 3.2 : 2;
                        ctx.stroke();
                        ctx.restore();
                    }
                }
                if (rt.ultimateCallout.t > 0 && rt.ultimateCallout.text) {
                    const runCallout = () => {
                        const uc = rt.ultimateCallout;
                        const maxT = Math.max(1, uc.maxT || 54);
                        const elapsed = maxT - uc.t;
                        const fadeIn = Math.min(1, elapsed / 5);
                        const fadeOut = Math.min(1, uc.t / 12);
                        const al = Math.min(fadeIn, fadeOut);
                        const slamScale = 1 + 0.28 * Math.max(0, 1 - elapsed / 10);
                        ctx.save();
                        ctx.setTransform(1, 0, 0, 1, 0, 0);
                        const w = (typeof canvas !== "undefined" && canvas.width) || 1280;
                        const h = (typeof canvas !== "undefined" && canvas.height) || 720;
                        const vig = ctx.createRadialGradient(w * 0.5, h * 0.44, w * 0.08, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
                        vig.addColorStop(0, `rgba(2, 6, 23, ${(0.42 * al).toFixed(3)})`);
                        vig.addColorStop(1, `rgba(2, 6, 23, ${(0.76 * al).toFixed(3)})`);
                        ctx.fillStyle = vig;
                        ctx.fillRect(0, 0, w, h);

                        const fontSize = Math.max(42, Math.min(84, Math.round(w * 0.068)));
                        ctx.translate(w * 0.5, h * 0.34);
                        ctx.scale(slamScale, slamScale);
                        ctx.font = `900 ${fontSize}px Arial, sans-serif`;
                        ctx.textAlign = "center";
                        ctx.textBaseline = "middle";
                        ctx.shadowColor = uc.color || "#facc15";
                        ctx.shadowBlur = 24 * al;
                        ctx.strokeStyle = `rgba(2, 6, 23, ${(0.95 * al).toFixed(3)})`;
                        ctx.lineWidth = Math.max(8, Math.round(fontSize * 0.14));
                        ctx.strokeText(uc.text, 0, 0);
                        ctx.fillStyle = uc.color || "#facc15";
                        ctx.globalAlpha = al;
                        ctx.fillText(uc.text, 0, 0);
                        ctx.restore();
                    };
                    if (typeof window !== "undefined" && window.ngonMP && typeof window.ngonMP.withoutVm === "function") {
                        window.ngonMP.withoutVm(runCallout);
                    } else {
                        runCallout();
                    }
                }
                if (!isClassesEnabled()) return;
                for (const arc of rt.siphonArcs) {
                    const al = Math.max(0, arc.t / (arc.maxT || 10));
                    ctx.save();
                    ctx.beginPath();
                    ctx.moveTo(arc.x1, arc.y1);
                    ctx.quadraticCurveTo((arc.x1 + arc.x2) * 0.5, Math.min(arc.y1, arc.y2) - 24, arc.x2, arc.y2);
                    ctx.strokeStyle = `rgba(220, 38, 38, ${0.85 * al})`;
                    ctx.lineWidth = 3;
                    ctx.stroke();
                    ctx.restore();
                }
                for (const pl of rt.medicPulses) {
                    const al = Math.max(0, pl.t / (pl.maxT || 22));
                    ctx.save();
                    ctx.beginPath();
                    ctx.arc(pl.x, pl.y, pl.r, 0, TAU);
                    ctx.strokeStyle = `rgba(34, 197, 94, ${0.65 * al})`;
                    ctx.lineWidth = 3;
                    ctx.stroke();
                    ctx.restore();
                }
            },
            getStatusSummary() {
                const enabled = isClassesEnabled();
                if (!enabled) return { enabled: false };
                const cls = getActiveClsObj();
                if (!cls) {
                    return {
                        enabled: true,
                        id: null,
                        name: "None selected",
                        role: "Unassigned",
                        color: "#94a3b8",
                        summary: "Pick up a Class Orb or configure a preset in Mods.",
                        statusLine: "No active class yet",
                    };
                }
                const totalBots = (typeof b !== "undefined" && typeof b.totalBots === "function") ? b.totalBots() : 0;
                let statusLine = cls.summary;
                if (cls.id === "tank") {
                    statusLine = `Morph ${Math.round(Math.min(1, rt.tank.transformT) * 100)}% · Heavy Plating · +10% Difficulty`;
                } else if (cls.id === "drone_swarm") {
                    statusLine = `Active Bots: ${totalBots} (+45% Stats, Weapons Locked) · ${cls.summary}`;
                } else if (cls.id === "gojo") {
                    const g = rt.gojo;
                    const unlocked = GOJO_WEAPON_NAMES.filter((n) => isGojoWeaponUnlocked(n)).length;
                    statusLine = `Infinity ${g.infinityHits}/${GOJO_CONFIG.infinity.maxHits} · Techniques ${unlocked}/4 · Shifted Balance Active`;
                } else if (cls.id === "saitama") {
                    const sa = rt.saitama;
                    statusLine = `Casual Dodge ${sa.dodgeHits}/${SAITAMA_CONFIG.casualDodge.maxHits} · Hero Hobby · Too strong (+25% Diff)`;
                } else if (cls.id === "hakari") {
                    const hk = rt.hakari;
                    statusLine = `Luck ${Math.round(hk.luck * 100)}% · ${hk.jackpotT > 0 ? `JACKPOT ${Math.ceil(hk.jackpotT / 60)}s` : `Shutter ${hk.shutterHits}/${HAKARI_CONFIG.shutterGate.maxHits}`} · +10% Diff`;
                } else if (cls.id === "magnus") {
                    const mg = rt.magnus;
                    statusLine = `Square: ${mg.onLightTile ? "Light (+Regen)" : "Dark"} · Calculation Active · +10% Diff`;
                } else if (cls.id === "jayden") {
                    const jd = rt.jayden;
                    statusLine = `${jd.onBoard ? "On Chess Board (+DMG/Regen)" : "Off Board"} · I'm not playing chess! (+75% Diff)`;
                } else if (cls.id === "goku") {
                    const gk = rt.goku;
                    const tObj = getGokuTierObj(gk.tier);
                    statusLine = `Form: ${tObj.name} (${Math.round(gk.meter * 100)}%) · +50% Max Energy & +45% Ki Regen · +20% Diff`;
                }
                return {
                    enabled: true,
                    id: cls.id,
                    name: cls.name,
                    role: cls.role,
                    color: cls.color,
                    summary: cls.summary,
                    lines: cls.lines || null,
                    shieldPct: null,
                    totalBots: cls.id === "drone_swarm" ? totalBots : null,
                    statusLine,
                };
            },
            drawHUD() {
                // Active class status is rendered in the status/hotbar HUD and pause menu (#pause-class).
            }
        };
    })()
};
if (typeof window !== "undefined") window.ngonTechClasses = m.classSystem;
