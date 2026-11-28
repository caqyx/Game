'use strict';
// ============================================================
// waves.js — wave director: banner -> fight -> clear -> upgrade
// ============================================================

const WAVE_BANNER_TIME = 2.2;
const WAVE_BOSS_BANNER_TIME = 3.4;
const WAVE_CLEAR_TIME = 2.2;

function create_wave_state(index) {
    return { index, phase: 'banner', t: 0, time: 0, group_i: 0 };
}

function is_boss_wave(index) {
    const groups = WAVES[index].groups;
    return groups.length > 0 && !!groups[0].boss;
}

function start_wave(state, index) {
    state.wave = create_wave_state(index);
    state.wave_start_damage = state.damage_taken;
    state.collect_all = false;
    const def = WAVES[index];
    if (is_boss_wave(index)) {
        show_banner(state, 'WARNING', def.name, COLORS.red, WAVE_BOSS_BANNER_TIME);
        sfx('warning');
    } else {
        show_banner(state, 'WAVE ' + (index + 1), def.name, COLORS.cyan, WAVE_BANNER_TIME);
        sfx('wave_start');
    }
    set_audio_music_target(get_music_intensity_for_wave(index));
}

function get_music_intensity_for_wave(index) {
    if (is_boss_wave(index)) return 3;
    if (index >= 8) return 3;
    return index >= 2 ? 2 : 1;
}

function update_wave(state, dt) {
    const w = state.wave;
    if (state.ending) return;
    w.t += dt;
    if (w.phase === 'banner') update_wave_banner(state);
    else if (w.phase === 'fight') update_wave_fight(state, dt);
    else if (w.phase === 'clear') update_wave_clear(state);
}

function update_wave_banner(state) {
    const w = state.wave;
    const need = is_boss_wave(w.index) ? WAVE_BOSS_BANNER_TIME - 0.6 : WAVE_BANNER_TIME - 0.5;
    if (w.t >= need) { w.phase = 'fight'; w.t = 0; w.time = 0; }
}

function update_wave_fight(state, dt) {
    const w = state.wave;
    w.time += dt;
    const groups = WAVES[w.index].groups;
    const g = groups[w.group_i];
    if (g && w.time >= g.t && can_spawn_group(state, g)) {
        spawn_wave_group(state, g);
        w.group_i++;
    }
    const all_spawned = w.group_i >= groups.length;
    if (all_spawned && count_alive_enemies(state) === 0 && state.markers.length === 0) begin_wave_clear(state);
}

function can_spawn_group(state, g) {
    const alive = count_alive_enemies(state) + state.markers.length;
    if (!g.boss && alive >= MAX_ENEMIES - 4) return false;
    if (g.wait_clear === undefined) return true;
    const timed_out = state.wave.time >= g.t + 16;
    return alive <= g.wait_clear || timed_out;
}

// Difficulty count multiplier, eased in over the first waves so a fresh run is never a wall.
function get_wave_count_multiplier(state) {
    const ramp = Math.min(1, 0.55 + 0.15 * state.wave.index);
    return 1 + (state.diff.enemy_count - 1) * ramp;
}

function spawn_wave_group(state, g) {
    if (g.boss) { spawn_boss_marker(state, g.boss); return; }
    for (let i = 0; i < g.units.length; i++) {
        const type = g.units[i][0];
        const n = Math.max(1, Math.round(g.units[i][1] * get_wave_count_multiplier(state)));
        spawn_unit_batch(state, type, n);
    }
}

function spawn_boss_marker(state, type) {
    add_spawn_marker(state, type, ARENA.x + ARENA.w / 2, ARENA.y + 200, 0);
}

function spawn_unit_batch(state, type, n) {
    const clustered = type === 'swarmer';
    let center = null;
    for (let i = 0; i < n; i++) {
        if (state.enemies.length + state.markers.length >= MAX_ENEMIES) return;
        let x, y;
        if (clustered) {
            if (i % 6 === 0) center = pick_spawn_point(state, 280);
            x = center.x + rand(-55, 55); y = center.y + rand(-55, 55);
        } else {
            const pt = pick_spawn_point(state, 260);
            x = pt.x; y = pt.y;
        }
        add_spawn_marker(state, type, x, y, i * 0.09);
    }
}

function begin_wave_clear(state) {
    const w = state.wave;
    w.phase = 'clear'; w.t = 0;
    state.collect_all = true;
    const flawless = state.damage_taken === state.wave_start_damage;
    const time_bonus = Math.max(0, Math.round((90 - w.time) * 12));
    const bonus = Math.round((time_bonus + (flawless ? 800 : 0)) * state.diff.score_mul);
    state.score += bonus;
    heal_after_wave(state);
    if (!is_boss_wave(w.index)) show_banner(state, 'WAVE CLEARED', flawless ? 'FLAWLESS  +' + bonus : '+' + bonus, flawless ? COLORS.yellow : COLORS.green, WAVE_CLEAR_TIME);
    clear_enemy_bullets(state);
    fx_flash(COLORS.green, 0.12);
    sfx('wave_clear');
}

function heal_after_wave(state) {
    const every = state.diff.clear_heal_every;
    if (every > 0 && (state.wave.index + 1) % every === 0 && !is_boss_wave(state.wave.index)) heal_player(state, 1);
}

function update_wave_clear(state) {
    const w = state.wave;
    if (w.t < WAVE_CLEAR_TIME) return;
    if (w.index + 1 >= WAVE_COUNT) return;
    state.request_upgrade = true;
    w.phase = 'waiting_upgrade';
}
