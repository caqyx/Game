'use strict';
// ============================================================
// state.js — one game-state object, stat computation, upgrade picks
// ============================================================

function create_initial_state(diff_id) {
    const diff = DIFFICULTIES[diff_id] || DIFFICULTIES.normal;
    const state = {
        scene: 'menu',          // menu | play | upgrade | paused | end
        diff,
        time: 0, run_time: 0,
        time_scale: 1, slowmo_t: 0, slowmo_scale: 1, hitstop: 0,
        player: null, stats: null, upgrades: {},
        enemies: [], markers: [], beams: [], pickups: [],
        pb: create_pool(280, make_player_bullet),
        eb: create_pool(1000, make_enemy_bullet),
        nova: null,
        wave: create_wave_state(0),
        score: 0, display_score: 0, combo: 0, combo_t: 0, kills: 0,
        shots_fired: 0, shots_hit: 0, damage_taken: 0, grazes: 0,
        next_id: 1,
        banner: null, boss: null, boss_trail: 0, ending: null, death_chain: null, request_end: null,
        rerolls: 2, offer: [], guarantee_rare: false, request_upgrade: false,
        kill_heal_count: 0, collect_all: false, wave_start_damage: 0,
        hint_t: 9,
    };
    state.stats = compute_stats(state);
    state.player = create_player(state);
    return state;
}

function create_player(state) {
    return {
        x: ARENA.x + ARENA.w / 2, y: ARENA.y + ARENA.h / 2 + 90,
        vx: 0, vy: 0, kx: 0, ky: 0, r: 12, hit_r: 6,
        hp: state.stats.max_hp, iframes: 0, hurt_flash: 0,
        aim: -Math.PI / 2, fire_cd: 0, recoil: 0,
        dash_t: 0, dash_cd_t: 0, dash_buf: 0, dash_dx: 0, dash_dy: -1, dash_id: 0,
        nova_meter: 0, shield_ready: false, shield_t: 0, drone_angle: 0,
        dead: false, trail_t: 0,
    };
}

function compute_stats(state) {
    const s = Object.assign({}, BASE_STATS);
    s.max_hp = state.diff.hp;
    for (let i = 0; i < UPGRADES.length; i++) {
        const u = UPGRADES[i];
        const n = state.upgrades[u.id] || 0;
        for (let k = 0; k < n; k++) u.apply(s);
    }
    return s;
}

function get_upgrade_def(id) {
    for (let i = 0; i < UPGRADES.length; i++) if (UPGRADES[i].id === id) return UPGRADES[i];
    return null;
}

// apply a chosen upgrade card to the run
function apply_upgrade_pick(state, id) {
    state.upgrades[id] = (state.upgrades[id] || 0) + 1;
    const p = state.player;
    const old_max = state.stats.max_hp;
    state.stats = compute_stats(state);
    if (state.stats.max_hp > old_max) p.hp = Math.min(state.stats.max_hp, p.hp + (state.stats.max_hp - old_max));
    p.hp = Math.min(p.hp, state.stats.max_hp);
    if (id === 'shield' && !p.shield_ready && p.shield_t <= 0) p.shield_ready = true;
}

function get_upgrade_count(state, id) { return state.upgrades[id] || 0; }

// ---- upgrade offers ----
function is_upgrade_available(state, u) {
    if ((state.upgrades[u.id] || 0) >= u.max) return false;
    if (u.id === 'glass' && state.stats.max_hp < 3) return false;
    return true;
}

function roll_upgrade_offer(state, avoid_ids) {
    const pool = UPGRADES.filter(u => is_upgrade_available(state, u) && !(avoid_ids && avoid_ids.indexOf(u.id) >= 0));
    const fallback = UPGRADES.filter(u => is_upgrade_available(state, u));
    const source = pool.length >= 3 ? pool : fallback;
    const chosen = [];
    for (let slot = 0; slot < 3 && source.length > 0; slot++) {
        const candidates = source.filter(u => chosen.indexOf(u) < 0);
        if (candidates.length === 0) break;
        const force_rare = slot === 0 && state.guarantee_rare;
        chosen.push(weighted_pick_upgrade(candidates, force_rare));
    }
    state.guarantee_rare = false;
    return chosen.map(u => u.id);
}

function weighted_pick_upgrade(candidates, force_rare) {
    let list = candidates;
    if (force_rare) {
        const rares = candidates.filter(u => u.rarity === 'rare');
        if (rares.length) list = rares;
    }
    let total = 0;
    for (let i = 0; i < list.length; i++) total += RARITY_WEIGHT[list[i].rarity];
    let roll = Math.random() * total;
    for (let i = 0; i < list.length; i++) {
        roll -= RARITY_WEIGHT[list[i].rarity];
        if (roll <= 0) return list[i];
    }
    return list[list.length - 1];
}

// ---- time scale helpers ----
function trigger_hitstop(state, seconds) { state.hitstop = Math.max(state.hitstop, seconds); }
function trigger_slowmo(state, scale, seconds) { state.slowmo_scale = scale; state.slowmo_t = Math.max(state.slowmo_t, seconds); }

function update_time_scale(state, real_dt) {
    if (state.slowmo_t > 0) {
        state.slowmo_t -= real_dt;
        state.time_scale = damp(state.time_scale, state.slowmo_scale, 18, real_dt);
    } else {
        state.time_scale = damp(state.time_scale, 1, 7, real_dt);
        if (Math.abs(state.time_scale - 1) < 0.01) state.time_scale = 1;
    }
}

function show_banner(state, title, sub, color, dur) {
    state.banner = { title, sub, color, t: 0, dur };
}

function update_banner(state, dt) {
    const b = state.banner; if (!b) return;
    b.t += dt;
    if (b.t >= b.dur) state.banner = null;
}

// ---- scoring ----
function get_combo_mult(state) { return 1 + Math.min(state.combo, 60) / 12; }

function update_combo(state, dt) {
    if (state.combo > 0) {
        state.combo_t -= dt;
        if (state.combo_t <= 0) state.combo = 0;
    }
    state.display_score = state.display_score + (state.score - state.display_score) * Math.min(1, dt * 9);
    if (Math.abs(state.score - state.display_score) < 1) state.display_score = state.score;
}

function add_score(state, base) {
    const gain = Math.round(base * get_combo_mult(state) * state.diff.score_mul);
    state.score += gain;
    return gain;
}
