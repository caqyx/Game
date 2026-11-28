'use strict';
// ============================================================
// config.js — all tunable game data in one place
// ============================================================

const W = 1280;
const H = 720;
const ARENA = { x: 28, y: 72, w: 1224, h: 620 };

const COLORS = {
    bg: '#05060f',
    cyan: '#38f2ff',
    magenta: '#ff3df2',
    yellow: '#ffe14d',
    red: '#ff4d6d',
    orange: '#ff9a3d',
    green: '#55ff9a',
    violet: '#a98bff',
    blue: '#4da6ff',
    white: '#ffffff',
    hostile: '#ff5a7a',
};

const MAX_ENEMIES = 60;
// touch controls (see touch.js / player.js)
const TOUCH_MOVE_DEAD = 0.12;      // fraction of stick radius ignored
const TOUCH_MOVE_FULL = 0.85;      // fraction of radius that already means full speed
const TOUCH_AIM_FIRE = 0.22;       // aim stick starts firing past this fraction of its radius
const TOUCH_ASSIST_CONE = 0.14;    // rad (~8 deg): aim assist reach beside an enemy edge
const TOUCH_ASSIST_RANGE = 760;
const TOUCH_DASH_LATCH = 0.35;     // s: dash keeps the last move direction after the left thumb lifts

const WAVE_COUNT = 12;

const DIFFICULTIES = {
    normal: {
        id: 'normal', label: 'NORMAL', blurb: '5 HP · heal every wave · forgiving',
        hp: 5, enemy_hp: 1.1, enemy_count: 1.3, bullet_speed: 1.05, fire_rate: 1.1,
        clear_heal_every: 1, boss_heal: 2, score_mul: 1.0,
    },
    hard: {
        id: 'hard', label: 'HARD', blurb: '4 HP · heal every 2nd wave · tougher enemies',
        hp: 4, enemy_hp: 1.4, enemy_count: 1.55, bullet_speed: 1.15, fire_rate: 1.25,
        clear_heal_every: 2, boss_heal: 2, score_mul: 1.6,
    },
    nightmare: {
        id: 'nightmare', label: 'NIGHTMARE', blurb: '3 HP · no wave healing · relentless',
        hp: 3, enemy_hp: 1.8, enemy_count: 1.85, bullet_speed: 1.28, fire_rate: 1.45,
        clear_heal_every: 0, boss_heal: 1, score_mul: 2.5,
    },
};

// hp values are in "damage points": one base bullet = 10
const ENEMY_DEFS = {
    drifter:  { r: 13, hp: 30,   speed: 120, score: 10,   color: COLORS.red,     drop: 0.03 },
    swarmer:  { r: 8,  hp: 10,   speed: 195, score: 5,    color: COLORS.yellow,  drop: 0.0 },
    shooter:  { r: 14, hp: 80,   speed: 95,  score: 30,   color: COLORS.violet,  drop: 0.07 },
    brute:    { r: 25, hp: 340,  speed: 80,  score: 60,   color: COLORS.orange,  drop: 0.12 },
    splitter: { r: 19, hp: 130,  speed: 90,  score: 35,   color: COLORS.green,   drop: 0.06 },
    splitlet: { r: 9,  hp: 26,   speed: 170, score: 8,    color: COLORS.green,   drop: 0.0 },
    sniper:   { r: 12, hp: 70,   speed: 100,  score: 45,   color: COLORS.blue,    drop: 0.08 },
    hive:     { r: 23, hp: 280,  speed: 38,  score: 70,   color: COLORS.magenta, drop: 0.12 },
    warden:   { r: 38, hp: 2600, speed: 90,  score: 1500, color: COLORS.red,     boss: true, name: 'THE WARDEN' },
    archon:   { r: 34, hp: 5200, speed: 110, score: 3000, color: COLORS.violet,  boss: true, name: 'THE ARCHON' },
    core:     { r: 50, hp: 12500, speed: 70,  score: 8000, color: COLORS.magenta, boss: true, name: 'THE CORE' },
};

const BASE_STATS = {
    max_hp: 5,
    damage: 10,
    fire_rate: 6.2,
    bullet_speed: 940,
    bullets: 1,
    pierce: 0,
    bounce: 0,
    homing: 0,
    crit: 0.05,
    crit_mul: 2.2,
    move_speed: 290,
    dash_cd: 1.45,
    dash_dmg: 0,
    nova_gain: 1.0,
    nova_power: 1.0,
    drones: 0,
    explosive: 0,
    magnet: 85,
    heart_bonus: 1.0,
    kills_per_heal: 0,
    shield_cd: 0,
    graze_mul: 1.0,
};

const RARITY_WEIGHT = { common: 60, rare: 28, cursed: 7 };
const RARITY_COLOR = { common: COLORS.cyan, rare: COLORS.magenta, cursed: COLORS.red };

const UPGRADES = [
    { id: 'dmg',       name: 'Overcharge',      rarity: 'common', max: 6, desc: '+25% damage',
      apply: s => { s.damage *= 1.25; } },
    { id: 'rate',      name: 'Overclock',       rarity: 'common', max: 6, desc: '+18% fire rate',
      apply: s => { s.fire_rate *= 1.18; } },
    { id: 'multi',     name: 'Split Chamber',   rarity: 'rare',   max: 3, desc: '+1 projectile, -10% damage each',
      apply: s => { s.bullets += 1; s.damage *= 0.9; } },
    { id: 'pierce',    name: 'Phase Rounds',    rarity: 'common', max: 3, desc: 'Bullets pierce +1 enemy',
      apply: s => { s.pierce += 1; } },
    { id: 'bounce',    name: 'Ricochet',        rarity: 'common', max: 3, desc: 'Bullets bounce off walls +1',
      apply: s => { s.bounce += 1; } },
    { id: 'homing',    name: 'Seeker Rounds',   rarity: 'rare',   max: 3, desc: 'Bullets curve toward enemies',
      apply: s => { s.homing += 1; } },
    { id: 'crit',      name: 'Precision',       rarity: 'common', max: 5, desc: '+12% crit chance (crits deal x2.2)',
      apply: s => { s.crit += 0.12; } },
    { id: 'maxhp',     name: 'Reinforced Hull', rarity: 'common', max: 4, desc: '+1 max HP and heal 1',
      apply: s => { s.max_hp += 1; } },
    { id: 'speed',     name: 'Thrusters',       rarity: 'common', max: 4, desc: '+10% move speed',
      apply: s => { s.move_speed *= 1.10; } },
    { id: 'dashcd',    name: 'Quick Cells',     rarity: 'common', max: 3, desc: 'Dash recharges 22% faster',
      apply: s => { s.dash_cd *= 0.78; } },
    { id: 'dashdmg',   name: 'Blink Strike',    rarity: 'rare',   max: 2, desc: 'Dashing through enemies hits for 130',
      apply: s => { s.dash_dmg += 130; } },
    { id: 'nova',      name: 'Capacitor',       rarity: 'common', max: 3, desc: 'Nova charges 40% faster',
      apply: s => { s.nova_gain *= 1.4; } },
    { id: 'novapower', name: 'Supernova',       rarity: 'rare',   max: 2, desc: 'Nova is 40% bigger and 50% stronger',
      apply: s => { s.nova_power += 0.5; } },
    { id: 'orbit',     name: 'Guardian Drones', rarity: 'rare',   max: 4, desc: '+1 orbiting drone: shreds enemies, eats bullets',
      apply: s => { s.drones += 1; } },
    { id: 'explode',   name: 'Volatile Rounds', rarity: 'rare',   max: 3, desc: 'Bullets explode for 30% splash damage',
      apply: s => { s.explosive += 1; } },
    { id: 'magnet',    name: 'Tractor Beam',    rarity: 'common', max: 2, desc: '+70% pickup range, +40% heart drops',
      apply: s => { s.magnet *= 1.7; s.heart_bonus += 0.4; } },
    { id: 'siphon',    name: 'Siphon',          rarity: 'rare',   max: 3, desc: 'Heal 1 HP every N kills (40, then 30, then 20)',
      apply: s => { s.kills_per_heal = s.kills_per_heal ? Math.max(20, s.kills_per_heal - 10) : 40; } },
    { id: 'shield',    name: 'Aegis Field',     rarity: 'rare',   max: 3, desc: 'Absorbs one hit, recharges in 16s (-4s per level)',
      apply: s => { s.shield_cd = s.shield_cd ? s.shield_cd - 4 : 16; } },
    { id: 'daredevil', name: 'Daredevil',       rarity: 'common', max: 2, desc: 'Grazing bullets charges the nova twice as fast',
      apply: s => { s.graze_mul *= 2; } },
    { id: 'glass',     name: 'Glass Cannon',    rarity: 'cursed', max: 1, desc: '+60% damage, but -1 max HP',
      apply: s => { s.damage *= 1.6; s.max_hp -= 1; } },
];

const UPGRADE_TAGS = {
    dmg: 'DMG', rate: 'ROF', multi: 'MLT', pierce: 'PRC', bounce: 'RIC', homing: 'HOM', crit: 'CRT', maxhp: 'HP', speed: 'SPD',
    dashcd: 'DSH', dashdmg: 'BLK', nova: 'CAP', novapower: 'SNV', orbit: 'DRN', explode: 'EXP', magnet: 'MAG', siphon: 'SIP',
    shield: 'AEG', daredevil: 'DAR', glass: 'GLS',
};

const UPGRADE_ICONS = {
    dmg: '<path d="M12 2l3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z"/>',
    rate: '<path d="M13 2L4 14h7l-1 8 10-13h-7z"/>',
    multi: '<path d="M12 21V3M12 21L5 5M12 21l7-16"/>',
    pierce: '<path d="M3 12h18M15 6l6 6-6 6"/><circle cx="9" cy="12" r="3"/>',
    bounce: '<path d="M3 18L9 6l6 12 6-12"/>',
    homing: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4"/>',
    crit: '<circle cx="12" cy="12" r="3"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/>',
    maxhp: '<path d="M12 21C4 14 2 10 2 7a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 3-2 7-10 14z"/>',
    speed: '<path d="M5 5l7 7-7 7M13 5l7 7-7 7"/>',
    dashcd: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
    dashdmg: '<path d="M3 12h14M13 6l6 6-6 6M3 6h6M3 18h6"/>',
    nova: '<circle cx="12" cy="12" r="5"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4M4 4l3 3M17 17l3 3M20 4l-3 3M7 17l-3 3"/>',
    novapower: '<circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="10"/>',
    orbit: '<circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="10" ry="5"/><circle cx="22" cy="12" r="1.5"/>',
    explode: '<path d="M12 2l2 7 7-2-5 5 5 5-7-2-2 7-2-7-7 2 5-5-5-5 7 2z"/>',
    magnet: '<path d="M5 4v8a7 7 0 0 0 14 0V4M5 8h4M15 8h4"/>',
    siphon: '<path d="M12 4v16M4 12h16"/><circle cx="12" cy="12" r="9"/>',
    shield: '<path d="M12 2l9 4v6c0 5-4 9-9 10-5-1-9-5-9-10V6z"/>',
    daredevil: '<path d="M3 12q9-10 18 0-9 10-18 0z"/><circle cx="12" cy="12" r="2.5"/>',
    glass: '<path d="M12 2l10 10-10 10L2 12z"/>',
};

// ---- wave scripts ----
// group: { t: earliest spawn time, units: [[type, count], ...], wait_clear: spawn only when alive <= n } or { t, boss: type }
const WAVES = [
    { name: 'FIRST CONTACT', groups: [
        { t: 0, units: [['drifter', 4]] },
        { t: 5, units: [['drifter', 6]] },
        { t: 11, wait_clear: 3, units: [['drifter', 8]] },
    ] },
    { name: 'SWARM', groups: [
        { t: 0, units: [['drifter', 5]] },
        { t: 4, units: [['swarmer', 8]] },
        { t: 9, units: [['swarmer', 10]] },
        { t: 14, wait_clear: 4, units: [['drifter', 6], ['swarmer', 6]] },
    ] },
    { name: 'CROSSFIRE', groups: [
        { t: 0, units: [['drifter', 4], ['shooter', 2]] },
        { t: 7, units: [['swarmer', 8]] },
        { t: 11, units: [['shooter', 2]] },
        { t: 15, wait_clear: 4, units: [['drifter', 6]] },
        { t: 21, units: [['shooter', 2], ['swarmer', 8]] },
    ] },
    { name: 'THE WARDEN', groups: [
        { t: 0.3, boss: 'warden' },
        { t: 14, wait_clear: 99, units: [['drifter', 4]] },
        { t: 28, units: [['swarmer', 8]] },
        { t: 44, units: [['drifter', 5]] },
    ] },
    { name: 'FRAGMENTS', groups: [
        { t: 0, units: [['splitter', 3]] },
        { t: 5, units: [['drifter', 6]] },
        { t: 10, units: [['shooter', 2], ['splitter', 2]] },
        { t: 16, units: [['swarmer', 12]] },
        { t: 22, wait_clear: 4, units: [['splitter', 3], ['shooter', 1]] },
    ] },
    { name: 'BRUTE FORCE', groups: [
        { t: 0, units: [['brute', 2]] },
        { t: 5, units: [['drifter', 6]] },
        { t: 10, units: [['shooter', 3]] },
        { t: 16, wait_clear: 4, units: [['brute', 2]] },
        { t: 22, units: [['swarmer', 10]] },
    ] },
    { name: 'SIGHTLINES', groups: [
        { t: 0, units: [['sniper', 2]] },
        { t: 3, units: [['drifter', 6]] },
        { t: 9, units: [['splitter', 3]] },
        { t: 15, wait_clear: 4, units: [['sniper', 2], ['shooter', 2]] },
        { t: 21, units: [['brute', 2]] },
        { t: 26, units: [['swarmer', 12]] },
    ] },
    { name: 'THE ARCHON', groups: [
        { t: 0.3, boss: 'archon' },
        { t: 16, wait_clear: 99, units: [['shooter', 2]] },
        { t: 30, units: [['swarmer', 10]] },
        { t: 46, units: [['drifter', 6]] },
    ] },
    { name: 'THE HIVE', groups: [
        { t: 0, units: [['hive', 2]] },
        { t: 6, units: [['shooter', 3]] },
        { t: 11, units: [['brute', 2]] },
        { t: 17, wait_clear: 5, units: [['sniper', 2]] },
        { t: 23, units: [['splitter', 4]] },
    ] },
    { name: 'OVERRUN', groups: [
        { t: 0, units: [['brute', 3], ['shooter', 3]] },
        { t: 7, units: [['swarmer', 14]] },
        { t: 13, units: [['sniper', 2], ['splitter', 3]] },
        { t: 21, wait_clear: 5, units: [['hive', 1], ['brute', 2]] },
        { t: 28, units: [['drifter', 10]] },
    ] },
    { name: 'LAST STAND', groups: [
        { t: 0, units: [['hive', 2], ['sniper', 2]] },
        { t: 7, units: [['brute', 3]] },
        { t: 13, units: [['shooter', 4], ['splitter', 4]] },
        { t: 20, units: [['swarmer', 16]] },
        { t: 26, wait_clear: 5, units: [['brute', 2], ['sniper', 2]] },
    ] },
    { name: 'THE CORE', groups: [
        { t: 0.3, boss: 'core' },
    ] },
];
