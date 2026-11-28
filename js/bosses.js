'use strict';
// ============================================================
// bosses.js — boss behaviour as readable generator scripts.
// `yield n` = wait n seconds, `yield 0` = wait one frame.
// ============================================================

const BOSS_PHASE_THRESHOLDS = { warden: [0.55], archon: [0.5], core: [0.66, 0.33] };
const BOSS_FIRST_ACTION_DELAY = 1.6;

function init_boss(state, e) {
    state.boss = e;
    state.boss_trail = e.max_hp;
    e.invuln = 1.6;
    e.script = make_boss_script(state, e);
    e.script_wait = 0;
    fx_flash(e.color, 0.35); fx_add_shake(0.5);
    fx_ring(e.x, e.y, e.r, 420, 0.8, e.color, 5);
}

function make_boss_script(state, e) {
    if (e.type === 'warden') return script_warden(state, e);
    if (e.type === 'archon') return script_archon(state, e);
    return script_core(state, e);
}

// ---------- per-frame boss update ----------
function update_boss(state, e, dt) {
    e.dt = dt;
    e.spawn_t += dt;
    if (e.tele_t > 0) e.tele_t -= dt;
    if (!state.player.dead) run_boss_script(e, dt);
    move_boss(e, dt);
}

function run_boss_script(e, dt) {
    if (!e.script || e.spawn_t < BOSS_FIRST_ACTION_DELAY || e.invuln > 0.6 && e.spawn_t > 3) return;
    e.script_wait -= dt;
    let guard = 0;
    while (e.script_wait <= 0 && guard++ < 12) {
        const r = e.script.next();
        if (r.done) { e.script = null; return; }
        const v = r.value || 0;
        if (v <= 0) { e.script_wait = 0.0001; break; }
        e.script_wait += v;
    }
}

function move_boss(e, dt) {
    if (e.charging) {
        e.vx = e.charge_vx; e.vy = e.charge_vy;
        const nx = e.x + e.vx * dt, ny = e.y + e.vy * dt;
        if (nx < ARENA.x + e.r || nx > ARENA.x + ARENA.w - e.r || ny < ARENA.y + e.r || ny > ARENA.y + ARENA.h - e.r) end_boss_charge(e, true);
        return;
    }
    if (e.invuln > 0 && e.spawn_t > 2) { e.vx = damp(e.vx, 0, 6, dt); e.vy = damp(e.vy, 0, 6, dt); return; }
    const dx = e.goal_x - e.x, dy = e.goal_y - e.y;
    const d = Math.hypot(dx, dy);
    const sp = Math.min(e.goal_speed, d * 2.2);
    if (d < 2 || sp <= 0) { e.vx = damp(e.vx, 0, 8, dt); e.vy = damp(e.vy, 0, 8, dt); return; }
    e.vx = damp(e.vx, (dx / d) * sp, 5, dt);
    e.vy = damp(e.vy, (dy / d) * sp, 5, dt);
}

function end_boss_charge(e, hit_wall) {
    e.charging = false; e.vx = 0; e.vy = 0; e.hit_wall = hit_wall;
    if (hit_wall) {
        fx_add_shake(0.4); fx_ring(e.x, e.y, e.r, e.r * 3.5, 0.4, e.color, 4);
        fx_burst(e.x, e.y, 24, e.color, 120, 420, 0.5, 3, 1);
        grid_push(fx.grid, e.x, e.y, 220, 220);
        sfx('kill_big');
    }
}

// ---------- phases ----------
function check_boss_phase(state, e) {
    const thresholds = BOSS_PHASE_THRESHOLDS[e.type];
    const idx = e.phase - 1;
    if (idx < thresholds.length && e.hp / e.max_hp <= thresholds[idx]) begin_boss_phase(state, e, e.phase + 1);
}

function begin_boss_phase(state, e, phase) {
    e.phase = phase;
    e.invuln = 2.4; e.charging = false; e.tele_t = 0; e.alpha = 1;
    e.vx = 0; e.vy = 0; e.goal_speed = 0;
    for (let i = state.beams.length - 1; i >= 0; i--) if (state.beams[i].owner === e) swap_remove(state.beams, i);
    clear_enemy_bullets(state);
    state.player.nova_meter = Math.min(100, state.player.nova_meter + 25);
    e.script = make_boss_script(state, e);
    e.script_wait = 0.5;
    show_banner(state, e.def.name, 'PHASE ' + phase, e.color, 2.0);
    fx_flash(e.color, 0.5); fx_add_shake(0.8); fx_add_zoom(0.03);
    fx_ring(e.x, e.y, e.r, 600, 0.9, e.color, 6);
    fx_burst(e.x, e.y, 50, e.color, 120, 560, 0.7, 3.5, 1);
    grid_push(fx.grid, e.x, e.y, 400, 300);
    trigger_hitstop(state, 0.12);
    sfx('phase');
}

// ---------- death ----------
function begin_boss_death(state, e) {
    state.boss = null;
    state.wave.group_i = 999;
    state.beams.length = 0;
    clear_enemy_bullets(state);
    const others = state.enemies.slice();
    for (let i = 0; i < others.length; i++) if (!others[i].dead) kill_enemy(state, others[i]);
    state.death_chain = { x: e.x, y: e.y, r: e.r, t: 0, spawned: 0, total: e.type === 'core' ? 26 : 14 };
    spawn_pickup(state, 'heart', e.x - 30, e.y); spawn_pickup(state, 'heart', e.x + 30, e.y);
    heal_player(state, state.diff.boss_heal);
    state.guarantee_rare = true;
    fx_flash('#ffffff', 0.9); fx_add_shake(1); fx_add_zoom(0.05);
    trigger_hitstop(state, 0.28);
    trigger_slowmo(state, 0.3, e.type === 'core' ? 2.6 : 1.6);
    sfx('boss_die');
    if (e.type === 'core') begin_victory(state);
    else show_banner(state, e.def.name + ' DESTROYED', '+' + e.def.score + ' pts', COLORS.yellow, 2.4);
}

function begin_victory(state) {
    state.ending = { kind: 'won', t: 0, sound: false };
    state.player.iframes = 99;
    show_banner(state, 'CORE DESTROYED', 'THE BREACH IS SEALED', COLORS.cyan, 3.2);
    set_audio_music_target(0);
}

function update_death_chain(state, dt) {
    const c = state.death_chain; if (!c) return;
    c.t += dt;
    const interval = 0.09;
    while (c.spawned < c.total && c.t >= c.spawned * interval) {
        c.spawned++;
        const a = rand(0, TAU), d = rand(0, c.r * 1.2);
        fx_explosion(c.x + Math.cos(a) * d, c.y + Math.sin(a) * d, rand(14, 32), pick([COLORS.magenta, COLORS.cyan, COLORS.yellow, '#ffffff']));
        fx_add_shake(0.18);
        sfx('kill');
    }
    if (c.spawned >= c.total) state.death_chain = null;
}

// ---------- script helpers ----------
function boss_goto(e, x, y, speed) { e.goal_x = x; e.goal_y = y; e.goal_speed = speed; }

function boss_goto_random(e, speed) {
    boss_goto(e, ARENA.x + ARENA.w / 2 + rand(-300, 300), ARENA.y + rand(150, 320), speed);
}

function boss_fire_ring(state, e, count, speed, offset, kind) {
    for (let i = 0; i < count; i++) fire_enemy_bullet(state, e.x, e.y, offset + i * TAU / count, speed, kind, 7);
}

function boss_fire_aimed(state, e, count, spread, speed, kind) {
    const base = angle_to(e.x, e.y, state.player.x, state.player.y);
    for (let i = 0; i < count; i++) fire_enemy_bullet(state, e.x, e.y, base + (i - (count - 1) / 2) * spread, speed, kind, 7);
}

function boss_spawn_beam(state, e, angle, warn, active, spin, width) {
    spawn_beam(state, { x: e.x, y: e.y, angle, owner: e, warn, active, width, spin, color: e.color, len: 1800 });
    sfx('telegraph');
}

function boss_summon(state, type, count) {
    for (let i = 0; i < count; i++) {
        if (state.enemies.length + state.markers.length >= MAX_ENEMIES) return;
        const pt = pick_spawn_point(state, 220);
        add_spawn_marker(state, type, pt.x, pt.y, i * 0.12);
    }
}

function count_enemies_of_type(state, type) {
    let n = 0;
    for (let i = 0; i < state.enemies.length; i++) if (!state.enemies[i].dead && state.enemies[i].type === type) n++;
    return n;
}

function* boss_do_charge(state, e, warn, speed, max_time) {
    const p = state.player;
    e.tele_t = warn; e.aim = angle_to(e.x, e.y, p.x, p.y); e.hit_wall = false;
    sfx('telegraph');
    while (e.tele_t > 0) {
        if (e.tele_t > 0.3) e.aim = angle_to(e.x, e.y, p.x, p.y);
        yield 0;
    }
    e.charge_vx = Math.cos(e.aim) * speed; e.charge_vy = Math.sin(e.aim) * speed;
    e.charging = true;
    sfx('dash');
    let t = 0;
    while (e.charging && t < max_time) { t += e.dt; spawn_particle(e.x, e.y, 0, 0, 0.35, e.r * 0.8, e.color, 0, 0); yield 0; }
    if (e.charging) end_boss_charge(e, false);
}

function* boss_blink(state, e, min_player_dist) {
    const dest = pick_spawn_point(state, min_player_dist);
    const dx = clamp(dest.x, ARENA.x + 90, ARENA.x + ARENA.w - 90), dy = clamp(dest.y, ARENA.y + 90, ARENA.y + ARENA.h - 90);
    e.tele_x = dx; e.tele_y = dy; e.tele_t = 0.55;
    let t = 0.55;
    sfx('telegraph');
    while (t > 0) { t -= e.dt; e.alpha = Math.max(0.25, t / 0.55); yield 0; }
    fx_burst(e.x, e.y, 24, e.color, 80, 360, 0.4, 3, 1); fx_ring(e.x, e.y, e.r, e.r * 3, 0.3, e.color, 3);
    e.x = dx; e.y = dy; e.vx = 0; e.vy = 0; e.goal_x = dx; e.goal_y = dy;
    e.alpha = 1;
    fx_burst(e.x, e.y, 30, e.color, 100, 460, 0.5, 3, 1); fx_ring(e.x, e.y, e.r, e.r * 4.5, 0.4, '#ffffff', 3);
    grid_push(fx.grid, e.x, e.y, 200, 200); fx_add_shake(0.2);
    sfx('phase');
}

// ============================================================
// THE WARDEN — rings, aimed fans, then an enraged spiral + charge
// ============================================================
function* script_warden(state, e) {
    const R = state.diff.fire_rate;
    if (e.phase === 1) {
        while (true) {
            boss_goto_random(e, 95);
            for (let i = 0; i < 3; i++) { boss_fire_ring(state, e, 14, 185, i * (TAU / 28), 0); sfx('enemy_shot'); yield 0.72 / R; }
            yield 0.4 / R;
            for (let i = 0; i < 2; i++) { boss_fire_aimed(state, e, 5, 0.3, 330, 2); sfx('enemy_shot'); yield 0.55 / R; }
            boss_goto_random(e, 95);
            yield 0.6;
            boss_fire_ring(state, e, 8, 150, rand(0, TAU), 1); sfx('enemy_shot');
            yield 0.9;
            if (count_enemies_of_type(state, 'drifter') < 4) boss_summon(state, 'drifter', 2);
            yield 0.9 / R;
        }
    }
    boss_goto(e, ARENA.x + ARENA.w / 2, ARENA.y + 250, 120);
    yield 1.0;
    while (true) {
        let ang = rand(0, TAU);
        for (let i = 0; i < 44; i++) {
            boss_fire_ring(state, e, 2, 205, ang, 0); ang += 0.23;
            if (i % 5 === 0) sfx('enemy_shot');
            yield 0.055 / R;
        }
        yield 0.5;
        yield* boss_do_charge(state, e, 0.8, 640, 1.0);
        boss_fire_ring(state, e, 20, 225, rand(0, TAU), 0); sfx('enemy_shot');
        yield 0.8;
        boss_fire_aimed(state, e, 7, 0.22, 350, 2); yield 0.5 / R;
        boss_fire_aimed(state, e, 7, 0.22, 350, 2); yield 0.7;
        boss_goto_random(e, 120);
        if (count_enemies_of_type(state, 'drifter') < 3) boss_summon(state, 'drifter', 2);
        yield 1.0 / R;
    }
}

// ============================================================
// THE ARCHON — blinks around, sweeping lasers, seekers
// ============================================================
function* script_archon(state, e) {
    const R = state.diff.fire_rate;
    const p = state.player;
    if (e.phase === 1) {
        yield 0.4;
        while (true) {
            yield* boss_blink(state, e, 320);
            boss_fire_ring(state, e, 12, 195, rand(0, TAU), 0); sfx('enemy_shot');
            yield 0.6 / R;
            const dir = rand_sign();
            boss_spawn_beam(state, e, angle_to(e.x, e.y, p.x, p.y) - dir * 0.95, 1.1, 2.2, dir * 0.85, 22);
            yield 1.1;
            for (let i = 0; i < 5; i++) { boss_fire_aimed(state, e, 3, 0.28, 310, 2); sfx('enemy_shot'); yield 0.45 / R; }
            yield 0.5;
            yield* boss_blink(state, e, 320);
            for (let i = 0; i < 2; i++) { boss_fire_ring(state, e, 16, 175, i * 0.2, 0); sfx('enemy_shot'); yield 0.5 / R; }
            boss_fire_seekers(state, e, 2, 150);
            yield 1.2;
        }
    }
    yield 0.3;
    boss_summon(state, 'shooter', 2);
    while (true) {
        yield* boss_blink(state, e, 300);
        const dir = rand_sign();
        const a0 = angle_to(e.x, e.y, p.x, p.y) - dir * 0.7;
        boss_spawn_beam(state, e, a0, 1.0, 2.4, dir * 0.75, 20);
        boss_spawn_beam(state, e, a0 + Math.PI, 1.0, 2.4, dir * 0.75, 20);
        yield 1.0;
        for (let i = 0; i < 4; i++) {
            boss_fire_seekers(state, e, 3, 160); boss_fire_aimed(state, e, 5, 0.25, 320, 2); sfx('enemy_shot');
            yield 0.6 / R;
        }
        yield 0.5;
        yield* boss_blink(state, e, 300);
        boss_fire_ring(state, e, 20, 190, rand(0, TAU), 0); yield 0.45 / R;
        boss_fire_ring(state, e, 20, 190, rand(0, TAU), 0); yield 0.9 / R;
        if (count_enemies_of_type(state, 'shooter') < 2) boss_summon(state, 'shooter', 1);
        yield 0.6;
    }
}

function boss_fire_seekers(state, e, count, speed) {
    for (let i = 0; i < count; i++) fire_enemy_bullet(state, e.x, e.y, rand(0, TAU), speed, 3, 4.5, 1.35);
}

// ============================================================
// THE CORE — spirals, laser cross, bullet hell
// ============================================================
function* script_core(state, e) {
    const R = state.diff.fire_rate;
    const cx = ARENA.x + ARENA.w / 2, cy = ARENA.y + 250;
    if (e.phase === 1) {
        boss_goto(e, cx, cy, 70);
        yield 0.5;
        let cycle = 0;
        while (true) {
            let ang = rand(0, TAU);
            for (let i = 0; i < 42; i++) {
                boss_fire_ring(state, e, 3, 185, ang, 0); ang += 0.17;
                if (i % 6 === 0) sfx('enemy_shot');
                yield 0.075 / R;
            }
            yield 0.5;
            for (let j = 0; j < 3; j++) { boss_fire_aimed(state, e, 7, 0.17, 350, 2); sfx('enemy_shot'); yield 0.45 / R; }
            yield 0.5;
            if (cycle++ % 2 === 0) boss_summon(state, 'drifter', 4);
            boss_fire_ring(state, e, 10, 150, rand(0, TAU), 1);
            yield 1.1;
        }
    }
    if (e.phase === 2) {
        boss_goto(e, cx, cy, 90);
        yield 0.8;
        while (true) {
            const dir = rand_sign(), a0 = rand(0, TAU);
            for (let k = 0; k < 2; k++) boss_spawn_beam(state, e, a0 + k * Math.PI, 1.3, 3.4, dir * 0.5, 20);
            yield 1.3;
            for (let i = 0; i < 5; i++) { boss_fire_ring(state, e, 16, 165, i * 0.21, 0); sfx('enemy_shot'); yield 0.66 / R; }
            yield 0.3;
            boss_summon(state, 'shooter', 2); boss_summon(state, 'swarmer', 6);
            yield 0.8;
            yield* boss_do_charge(state, e, 0.85, 600, 1.0);
            boss_fire_ring(state, e, 24, 200, rand(0, TAU), 0);
            boss_goto(e, cx, cy, 150);
            yield 1.1;
        }
    }
    boss_goto(e, cx, cy, 100);
    yield 0.6;
    while (true) {
        let a = rand(0, TAU);
        for (let i = 0; i < 60; i++) {
            boss_fire_ring(state, e, 2, 200, a, 0);
            boss_fire_ring(state, e, 2, 200, -a + 1, 0);
            a += 0.16;
            if (i % 6 === 0) sfx('enemy_shot');
            yield 0.065 / R;
        }
        yield 0.5;
        boss_fire_ring(state, e, 28, 130, rand(0, TAU), 1); yield 0.55;
        boss_fire_ring(state, e, 22, 250, rand(0, TAU), 0); yield 0.9;
        boss_fire_seekers(state, e, 5, 170);
        const dir = rand_sign(), a0 = rand(0, TAU);
        for (let k = 0; k < 2; k++) boss_spawn_beam(state, e, a0 + k * Math.PI, 1.1, 2.2, dir * 0.6, 18);
        yield 1.2;
        for (let j = 0; j < 3; j++) { boss_fire_aimed(state, e, 9, 0.15, 380, 2); sfx('enemy_shot'); yield 0.4 / R; }
        yield 1.3;
    }
}
