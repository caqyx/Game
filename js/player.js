'use strict';
// ============================================================
// player.js — movement, dash, shooting, nova, shield, drones, damage
// ============================================================

const DASH_TIME = 0.17;
const DASH_SPEED = 1050;
const DRONE_RADIUS = 56;

function update_player(state, dt) {
    const p = state.player;
    if (p.dead) return;
    update_player_timers(p, dt);
    update_player_aim(state);
    update_player_movement(state, dt);
    update_player_dash(state, dt);
    update_player_shooting(state, dt);
    update_player_nova(state);
    update_player_shield(state, dt);
    update_player_drones(state, dt);
}

function update_player_timers(p, dt) {
    p.iframes -= dt;
    p.hurt_flash -= dt;
    p.dash_cd_t -= dt;
    p.dash_buf -= dt;
    p.recoil = Math.max(0, p.recoil - dt * 12);
}

function update_player_aim(state) {
    const p = state.player, t = input.touch;
    if (!t.enabled) { p.aim = angle_to(p.x, p.y, input.mouse.x, input.mouse.y); return; }
    p.aim = t.aim.firing ? assist_touch_aim(state, t.aim.angle) : t.aim.angle;
}

// Thumb aiming is coarse: when the stick points just beside an enemy, pull the aim toward its edge (never onto empty space).
function assist_touch_aim(state, angle) {
    const p = state.player, list = state.enemies;
    let best_gap = TOUCH_ASSIST_CONE, best_sign = 0;
    for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.dead || e.alpha < 0.6) continue;
        const d = dist(p.x, p.y, e.x, e.y);
        if (d < 24 || d > TOUCH_ASSIST_RANGE) continue;
        const diff = wrap_angle(angle_to(p.x, p.y, e.x, e.y) - angle);
        const gap = Math.abs(diff) - Math.atan2(e.r, d);        // angular distance to the enemy's edge
        if (gap > 0 && gap < best_gap) { best_gap = gap; best_sign = diff < 0 ? -1 : 1; }
    }
    if (best_sign === 0) return angle;
    const w = 1 - best_gap / TOUCH_ASSIST_CONE;               // fades to zero at the cone edge: no snapping
    return angle + best_sign * Math.min(best_gap, best_gap * w * 1.4);
}

function update_player_movement(state, dt) {
    const p = state.player;
    const axis = read_move_axis();
    if (p.dash_t > 0) {
        p.vx = p.dash_dx * DASH_SPEED;
        p.vy = p.dash_dy * DASH_SPEED;
    } else {
        const sp = state.stats.move_speed;
        p.vx = damp(p.vx, axis.x * sp, 22, dt);
        p.vy = damp(p.vy, axis.y * sp, 22, dt);
    }
    const k = Math.exp(-9 * dt);
    p.kx *= k; p.ky *= k;
    p.x += (p.vx + p.kx) * dt;
    p.y += (p.vy + p.ky) * dt;
    p.x = clamp(p.x, ARENA.x + p.r, ARENA.x + ARENA.w - p.r);
    p.y = clamp(p.y, ARENA.y + p.r, ARENA.y + ARENA.h - p.r);
    emit_player_thruster(p, dt, axis);
}

function emit_player_thruster(p, dt, axis) {
    p.trail_t -= dt;
    const moving = Math.abs(axis.x) + Math.abs(axis.y) > 0;
    if (moving && p.trail_t <= 0) {
        p.trail_t = 0.025;
        const back = Math.atan2(-p.vy, -p.vx);
        spawn_particle(p.x + Math.cos(back) * 8, p.y + Math.sin(back) * 8,
            Math.cos(back) * 70 + rand(-20, 20), Math.sin(back) * 70 + rand(-20, 20), 0.28, 5, COLORS.cyan, 0, 4);
    }
}

// ---- dash ----
function update_player_dash(state, dt) {
    const p = state.player;
    if (consume_press(DASH_KEYS)) p.dash_buf = 0.14;          // input buffer
    if (p.dash_t > 0) {
        p.dash_t -= dt;
        emit_dash_trail(p);
        if (state.stats.dash_dmg > 0) check_dash_strike(state);
        if (p.dash_t <= 0) { p.vx *= 0.35; p.vy *= 0.35; }
    } else if (p.dash_buf > 0 && p.dash_cd_t <= 0) {
        start_player_dash(state);
    }
}

function start_player_dash(state) {
    const p = state.player;
    const axis = read_dash_axis();
    let dx = axis.x, dy = axis.y;
    if (dx === 0 && dy === 0) { dx = Math.cos(p.aim); dy = Math.sin(p.aim); }
    const len = Math.hypot(dx, dy) || 1;
    p.dash_dx = dx / len; p.dash_dy = dy / len;
    p.dash_t = DASH_TIME; p.dash_buf = 0; p.dash_cd_t = state.stats.dash_cd; p.dash_id++;
    p.iframes = Math.max(p.iframes, DASH_TIME + 0.12);
    fx_ring(p.x, p.y, 8, 46, 0.25, COLORS.cyan, 2.5);
    fx_cone(p.x, p.y, Math.atan2(-p.dash_dy, -p.dash_dx), 0.5, 10, COLORS.cyan, 120, 320, 0.3, 3, 1);
    grid_push(fx.grid, p.x, p.y, 110, 120);
    fx_add_shake(0.07);
    sfx('dash');
}

function emit_dash_trail(p) {
    spawn_particle(p.x, p.y, 0, 0, 0.32, 20, COLORS.cyan, 0, 0);
    spawn_particle(p.x + rand(-5, 5), p.y + rand(-5, 5), rand(-40, 40), rand(-40, 40), 0.25, 3, '#ffffff', 1, 3);
}

function check_dash_strike(state) {
    const p = state.player;
    const list = state.enemies;
    for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.dead || e.dash_stamp === p.dash_id) continue;
        if (dist(p.x, p.y, e.x, e.y) < e.r + p.r + 6) {
            e.dash_stamp = p.dash_id;
            damage_enemy(state, e, state.stats.dash_dmg, false, Math.atan2(p.dash_dy, p.dash_dx));
            trigger_hitstop(state, 0.04);
        }
    }
}

// ---- shooting ----
function update_player_shooting(state, dt) {
    const p = state.player;
    const firing = is_firing();
    p.fire_cd -= dt;
    if (!firing && p.fire_cd < 0) p.fire_cd = 0;
    let guard = 0;
    while (firing && p.fire_cd <= 0 && guard++ < 3) {
        fire_player_volley(state);
        p.fire_cd += 1 / state.stats.fire_rate;
    }
}

function fire_player_volley(state) {
    const p = state.player, s = state.stats;
    const n = s.bullets;
    const step = 0.09;
    const mx = p.x + Math.cos(p.aim) * 16, my = p.y + Math.sin(p.aim) * 16;
    for (let i = 0; i < n; i++) {
        const ang = p.aim + (i - (n - 1) / 2) * step + rand(-0.016, 0.016);
        spawn_player_bullet(state, mx, my, ang, s);
    }
    state.shots_fired += n;
    p.recoil = 1;
    fx_cone(mx, my, p.aim, 0.35, 3, COLORS.cyan, 120, 320, 0.12, 2.5, 1);
    sfx('shoot');
}

// ---- nova ----
function update_player_nova(state) {
    const p = state.player;
    if (consume_press(NOVA_KEYS) && p.nova_meter >= 100 && !state.nova) trigger_nova(state);
}

function trigger_nova(state) {
    const p = state.player, s = state.stats;
    const size_mul = 1 + (s.nova_power - 1) * 0.8;
    state.nova = { x: p.x, y: p.y, r: 14, max: 470 * size_mul, speed: 1350, dmg: 320 * s.nova_power, id: state.next_id++ };
    p.nova_meter = 0;
    p.iframes = Math.max(p.iframes, 0.8);
    fx_flash('#9ffcff', 0.55);
    fx_add_shake(0.6); fx_add_zoom(0.035);
    trigger_hitstop(state, 0.07);
    trigger_slowmo(state, 0.35, 0.3);
    fx_ring(p.x, p.y, 10, state.nova.max, 0.5, COLORS.cyan, 6);
    fx_ring(p.x, p.y, 10, state.nova.max * 0.8, 0.45, '#ffffff', 3);
    fx_burst(p.x, p.y, 40, COLORS.cyan, 200, 700, 0.7, 4, 1);
    sfx('nova');
}

// ---- shield ----
function update_player_shield(state, dt) {
    const p = state.player, s = state.stats;
    if (s.shield_cd <= 0 || p.shield_ready) return;
    p.shield_t -= dt;
    if (p.shield_t <= 0) {
        p.shield_ready = true;
        fx_ring(p.x, p.y, 10, 40, 0.4, COLORS.cyan, 2);
        sfx('pickup');
    }
}

// ---- drones ----
function get_drone_position(p, index, count, out) {
    const a = p.drone_angle + index * (TAU / count);
    out.x = p.x + Math.cos(a) * DRONE_RADIUS;
    out.y = p.y + Math.sin(a) * DRONE_RADIUS;
}

const drone_scratch = { x: 0, y: 0 };

function update_player_drones(state, dt) {
    const p = state.player, n = state.stats.drones;
    if (n <= 0) return;
    p.drone_angle += 3.4 * dt;
    for (let i = 0; i < n; i++) {
        get_drone_position(p, i, n, drone_scratch);
        block_bullets_with_drone(state, drone_scratch.x, drone_scratch.y);
        shred_enemies_with_drone(state, drone_scratch.x, drone_scratch.y);
    }
}

function block_bullets_with_drone(state, x, y) {
    const pool = state.eb;
    for (let i = pool.count - 1; i >= 0; i--) {
        const b = pool.items[i];
        const rr = 10 + b.r;
        if ((b.x - x) * (b.x - x) + (b.y - y) * (b.y - y) < rr * rr) {
            fx_burst(b.x, b.y, 4, COLORS.cyan, 60, 180, 0.2, 2, 1);
            pool_release(pool, i);
        }
    }
}

function shred_enemies_with_drone(state, x, y) {
    const list = state.enemies;
    for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.dead || e.drone_cd > 0) continue;
        if (dist(x, y, e.x, e.y) < e.r + 10) {
            e.drone_cd = 0.2;
            damage_enemy(state, e, state.stats.damage * 2.2, false, angle_to(x, y, e.x, e.y));
            fx_burst(x, y, 4, COLORS.cyan, 80, 220, 0.2, 2.5, 1);
        }
    }
}

// ---- damage / healing ----
function damage_player(state, from_x, from_y) {
    const p = state.player;
    if (p.dead || p.iframes > 0 || state.ending) return false;
    if (p.shield_ready) return absorb_hit_with_shield(state);
    p.hp -= 1;
    state.damage_taken++;
    state.combo = 0;
    p.iframes = 1.5; p.hurt_flash = 0.35;
    const a = angle_to(from_x, from_y, p.x, p.y);
    p.kx = Math.cos(a) * 520; p.ky = Math.sin(a) * 520;
    fx_flash('#ff2d55', 0.5);
    fx_add_shake(0.55); fx_add_zoom(0.02);
    trigger_hitstop(state, 0.1);
    fx_burst(p.x, p.y, 26, COLORS.cyan, 100, 420, 0.5, 3, 1);
    fx_burst(p.x, p.y, 10, COLORS.red, 60, 260, 0.45, 3, 1);
    fx_ring(p.x, p.y, 10, 170, 0.4, COLORS.red, 4);
    grid_push(fx.grid, p.x, p.y, 160, 160);
    clear_enemy_bullets_near(state, p.x, p.y, 150);            // mercy clear
    sfx('hurt');
    if (p.hp <= 0) begin_player_death(state);
    return true;
}

function absorb_hit_with_shield(state) {
    const p = state.player;
    p.shield_ready = false;
    p.shield_t = state.stats.shield_cd;
    p.iframes = 1.0;
    fx_ring(p.x, p.y, 14, 120, 0.4, COLORS.cyan, 4);
    fx_burst(p.x, p.y, 20, COLORS.cyan, 120, 380, 0.4, 3, 1);
    fx_flash(COLORS.cyan, 0.25); fx_add_shake(0.25);
    trigger_hitstop(state, 0.06);
    clear_enemy_bullets_near(state, p.x, p.y, 130);
    sfx('shield');
    return false;
}

function heal_player(state, amount) {
    const p = state.player;
    if (p.hp >= state.stats.max_hp) return false;
    p.hp = Math.min(state.stats.max_hp, p.hp + amount);
    fx_floater(p.x, p.y - 18, '+HP', COLORS.green, 16);
    fx_ring(p.x, p.y, 8, 44, 0.35, COLORS.green, 2.5);
    return true;
}

function begin_player_death(state) {
    const p = state.player;
    p.dead = true;
    state.ending = { kind: 'dead', t: 0 };
    state.nova = null;
    fx_explosion(p.x, p.y, 30, COLORS.cyan);
    fx_burst(p.x, p.y, 60, '#ffffff', 80, 700, 1.0, 3, 1);
    fx_ring(p.x, p.y, 10, 400, 0.9, COLORS.cyan, 5);
    fx_flash('#ffffff', 0.7); fx_add_shake(1);
    trigger_slowmo(state, 0.22, 1.6);
    trigger_hitstop(state, 0.15);
    set_audio_music_target(0);
    sfx('defeat');
}
