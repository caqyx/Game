'use strict';
// ============================================================
// enemies.js — spawning, per-type AI, damage, death, drops
// ============================================================

// ---------- spawn markers (telegraphed spawns) ----------
function add_spawn_marker(state, type, x, y, delay) {
    const boss = !!ENEMY_DEFS[type].boss;
    state.markers.push({ type, x, y, t: -delay, dur: boss ? 2.0 : 0.85, boss });
}

function pick_spawn_point(state, min_player_dist) {
    const p = state.player;
    let x = 0, y = 0;
    for (let tries = 0; tries < 16; tries++) {
        x = rand(ARENA.x + 50, ARENA.x + ARENA.w - 50);
        y = rand(ARENA.y + 50, ARENA.y + ARENA.h - 50);
        if (dist(x, y, p.x, p.y) >= min_player_dist) break;
    }
    return { x, y };
}

function update_spawn_markers(state, dt) {
    for (let i = state.markers.length - 1; i >= 0; i--) {
        const m = state.markers[i];
        const was_neg = m.t < 0;
        m.t += dt;
        if (was_neg && m.t >= 0) sfx(m.boss ? 'warning' : 'spawn');
        if (m.t >= m.dur) {
            spawn_enemy(state, m.type, m.x, m.y);
            swap_remove(state.markers, i);
        }
    }
}

function create_enemy(state, type, x, y) {
    const def = ENEMY_DEFS[type];
    const wave_i = state.wave.index;
    const hp_mul = def.boss ? 1 + (state.diff.enemy_hp - 1) * 0.7 : state.diff.enemy_hp * (1 + 0.055 * wave_i);
    const hp = Math.round(def.hp * hp_mul);
    return {
        id: state.next_id++, type, def, boss: !!def.boss,
        x, y, vx: 0, vy: 0, kx: 0, ky: 0, r: def.r,
        hp, max_hp: hp, color: def.color, speed: def.speed * (1 + 0.012 * wave_i),
        age: 0, flash: 0, dead: false, invuln: 0, alpha: 1,
        st: 0, st_t: 0, aim: 0, fire_t: rand(0.8, 2.0), dirsign: rand_sign(), volley: 0,
        parent: 0, drone_cd: 0, dash_stamp: 0, nova_stamp: 0,
        goal_x: x, goal_y: y, goal_speed: 0, charging: false, charge_vx: 0, charge_vy: 0, hit_wall: false,
        tele_t: 0, tele_x: 0, tele_y: 0, script: null, script_wait: 0, phase: 1, dt: 0,
        spawn_t: 0, faded_in: false,
    };
}

function spawn_enemy(state, type, x, y) {
    x = clamp(x, ARENA.x + 20, ARENA.x + ARENA.w - 20);
    y = clamp(y, ARENA.y + 20, ARENA.y + ARENA.h - 20);
    const e = create_enemy(state, type, x, y);
    state.enemies.push(e);
    fx_ring(x, y, e.r * 0.5, e.r * 3.5, 0.35, e.color, 2.5);
    fx_burst(x, y, e.boss ? 40 : 8, e.color, 60, e.boss ? 400 : 180, 0.4, 3, 1);
    grid_push(fx.grid, x, y, 100, 80);
    if (e.boss) init_boss(state, e);
    return e;
}

// ---------- main update ----------
// dispatch at call time (boss updaters live in bosses.js, loaded after this file)
function run_enemy_ai(state, e, dt) {
    switch (e.type) {
        case 'drifter': update_drifter(state, e, dt); break;
        case 'swarmer': case 'splitlet': update_swarmer(state, e, dt); break;
        case 'shooter': update_shooter(state, e, dt); break;
        case 'brute': update_brute(state, e, dt); break;
        case 'splitter': update_splitter(state, e, dt); break;
        case 'sniper': update_sniper(state, e, dt); break;
        case 'hive': update_hive(state, e, dt); break;
        default: update_boss(state, e, dt); break;
    }
}

function update_enemies(state, dt) {
    const list = state.enemies;
    for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.dead) continue;
        e.age += dt; e.flash -= dt; e.drone_cd -= dt; e.invuln -= dt;
        update_enemy_fade(e, dt);
        run_enemy_ai(state, e, dt);
        integrate_enemy_motion(e, dt);
    }
    separate_enemies(list);
}

// spawn fade-in; afterwards only the archon's script controls its own alpha
function update_enemy_fade(e, dt) {
    if (e.age < 0.2) e.alpha = e.age / 0.2;
    else if (!e.faded_in) { e.faded_in = true; e.alpha = 1; }
    else if (e.alpha < 1 && e.type !== 'archon') e.alpha = Math.min(1, e.alpha + dt * 4);
}

function integrate_enemy_motion(e, dt) {
    e.x += (e.vx + e.kx) * dt;
    e.y += (e.vy + e.ky) * dt;
    const k = Math.exp(-7 * dt);
    e.kx *= k; e.ky *= k;
    if (e.charging) return;                                     // charges handle walls themselves
    e.x = clamp(e.x, ARENA.x + e.r, ARENA.x + ARENA.w - e.r);
    e.y = clamp(e.y, ARENA.y + e.r, ARENA.y + ARENA.h - e.r);
}

function steer_enemy(e, angle, speed, lambda, dt) {
    e.vx = damp(e.vx, Math.cos(angle) * speed, lambda, dt);
    e.vy = damp(e.vy, Math.sin(angle) * speed, lambda, dt);
}

function separate_enemies(list) {
    const n = list.length;
    for (let i = 0; i < n; i++) {
        const a = list[i];
        if (a.dead || a.boss) continue;
        for (let j = i + 1; j < n; j++) {
            const b = list[j];
            if (b.dead || b.boss) continue;
            const dx = b.x - a.x, dy = b.y - a.y;
            const min_d = (a.r + b.r) * 0.85;
            const d2 = dx * dx + dy * dy;
            if (d2 >= min_d * min_d || d2 < 0.0001) continue;
            const d = Math.sqrt(d2), push = (min_d - d) * 0.5;
            a.x -= (dx / d) * push; a.y -= (dy / d) * push;
            b.x += (dx / d) * push; b.y += (dy / d) * push;
        }
    }
}

// ---------- per-type AI ----------
function update_drifter(state, e, dt) {
    const p = state.player;
    const base = angle_to(e.x, e.y, p.x, p.y);
    steer_enemy(e, base + Math.sin(e.age * 2.2 + e.id) * 0.55, e.speed, 5, dt);
}

function update_swarmer(state, e, dt) {
    const p = state.player;
    const base = angle_to(e.x, e.y, p.x, p.y);
    steer_enemy(e, base + Math.sin(e.age * 4 + e.id * 1.7) * 0.9, e.speed, 4, dt);
}

function update_splitter(state, e, dt) {
    const p = state.player;
    steer_enemy(e, angle_to(e.x, e.y, p.x, p.y) + Math.sin(e.age * 1.4 + e.id) * 0.3, e.speed, 4, dt);
}

function update_shooter(state, e, dt) {
    const p = state.player;
    const d = dist(e.x, e.y, p.x, p.y), to = angle_to(e.x, e.y, p.x, p.y);
    let ang = to + e.dirsign * Math.PI / 2, spd = e.speed * 0.7;
    if (d > 390) { ang = to; spd = e.speed; } else if (d < 250) { ang = to + Math.PI; spd = e.speed; }
    if (e.st === 1) spd *= 0.15;
    steer_enemy(e, ang, spd, 4, dt);
    if (e.st === 0) {
        e.fire_t -= dt;
        if (e.fire_t <= 0) { e.st = 1; e.st_t = 0.55; e.aim = shooter_aim_angle(state, e); }
    } else {
        e.st_t -= dt;
        if (e.st_t > 0.15) e.aim = shooter_aim_angle(state, e);
        if (e.st_t <= 0) fire_shooter_volley(state, e);
    }
}

// later waves: shooters lead their target a little
function shooter_aim_angle(state, e) {
    const p = state.player;
    if (state.wave.index < 4) return angle_to(e.x, e.y, p.x, p.y);
    const t = dist(e.x, e.y, p.x, p.y) / 310 * 0.55;
    return angle_to(e.x, e.y, p.x + p.vx * t, p.y + p.vy * t);
}

function fire_shooter_volley(state, e) {
    const wave_i = state.wave.index;
    e.volley = (e.volley || 0) + 1;
    if (wave_i >= 8 && e.volley % 3 === 0) {                       // late game: occasional area-denial ring
        for (let i = 0; i < 10; i++) fire_enemy_bullet(state, e.x, e.y, e.aim + (i * TAU) / 10, 200, 0, 6);
    } else {
        const count = wave_i >= 5 ? 5 : 3;
        for (let i = 0; i < count; i++) fire_enemy_bullet(state, e.x, e.y, e.aim + (i - (count - 1) / 2) * 0.22, 310, 0, 6);
    }
    fx_burst(e.x, e.y, 6, COLORS.hostile, 60, 200, 0.2, 2.5, 1);
    sfx('enemy_shot');
    e.st = 0; e.fire_t = rand(1.5, 2.3) / state.diff.fire_rate; e.dirsign = rand_sign();
}

function update_brute(state, e, dt) {
    const p = state.player;
    if (e.st === 0) {                                         // chase
        steer_enemy(e, angle_to(e.x, e.y, p.x, p.y), e.speed, 3, dt);
        e.st_t -= dt;
        if (e.st_t <= 0) { e.st = 1; e.st_t = 0.75; }
    } else if (e.st === 1) {                                  // wind-up (aim tracks, then locks)
        e.vx = damp(e.vx, 0, 10, dt); e.vy = damp(e.vy, 0, 10, dt);
        if (e.st_t > 0.3) e.aim = angle_to(e.x, e.y, p.x, p.y);
        e.st_t -= dt;
        if (e.st_t <= 0) start_brute_charge(state, e);
    } else if (e.st === 2) {                                  // charge
        update_brute_charge(state, e, dt);
    } else {                                                  // stunned after hitting a wall
        e.vx = damp(e.vx, 0, 8, dt); e.vy = damp(e.vy, 0, 8, dt);
        e.st_t -= dt;
        if (e.st_t <= 0) { e.st = 0; e.st_t = rand(1.8, 2.8); }
    }
}

function start_brute_charge(state, e) {
    e.st = 2; e.st_t = 0.8; e.charging = true;
    e.vx = Math.cos(e.aim) * 650; e.vy = Math.sin(e.aim) * 650;
    fx_burst(e.x, e.y, 14, COLORS.orange, 100, 320, 0.3, 3, 1);
}

function update_brute_charge(state, e, dt) {
    e.st_t -= dt;
    spawn_particle(e.x, e.y, 0, 0, 0.3, e.r * 0.9, COLORS.orange, 0, 0);
    const hit_x = e.x < ARENA.x + e.r || e.x > ARENA.x + ARENA.w - e.r;
    const hit_y = e.y < ARENA.y + e.r || e.y > ARENA.y + ARENA.h - e.r;
    if (hit_x || hit_y || e.st_t <= 0) {
        e.charging = false; e.vx = 0; e.vy = 0;
        e.x = clamp(e.x, ARENA.x + e.r, ARENA.x + ARENA.w - e.r);
        e.y = clamp(e.y, ARENA.y + e.r, ARENA.y + ARENA.h - e.r);
        e.st = 3; e.st_t = hit_x || hit_y ? 1.0 : 0.5;
        if (hit_x || hit_y) {
            fx_add_shake(0.2); fx_ring(e.x, e.y, e.r, e.r * 3, 0.3, COLORS.orange, 3);
            fx_burst(e.x, e.y, 16, COLORS.orange, 100, 300, 0.4, 3, 1);
            grid_push(fx.grid, e.x, e.y, 150, 160);
        }
    }
}

function update_sniper(state, e, dt) {
    const p = state.player;
    const d = dist(e.x, e.y, p.x, p.y), to = angle_to(e.x, e.y, p.x, p.y);
    let ang = to + e.dirsign * Math.PI / 2, spd = e.speed * 0.5;
    if (d < 340) { ang = to + Math.PI; spd = e.speed; } else if (d > 540) { ang = to; spd = e.speed * 0.8; }
    if (e.st === 1) spd *= 0.2;
    steer_enemy(e, ang, spd, 4, dt);
    if (e.st === 0) {
        e.fire_t -= dt;
        if (e.fire_t <= 0) begin_sniper_shot(state, e, to);
    } else {
        e.st_t -= dt;
        if (e.st_t <= -0.25) { e.st = 0; e.fire_t = rand(1.9, 2.8) / state.diff.fire_rate; e.dirsign = rand_sign(); }
    }
}

function begin_sniper_shot(state, e, to) {
    e.st = 1; e.st_t = 1.0;
    spawn_beam(state, { x: e.x, y: e.y, angle: to, owner: e, warn: 1.0, active: 0.14, width: 8,
        track_until: 0.32, track_speed: 2.8, color: COLORS.blue, len: 1800 });
    sfx('telegraph');
}

function update_hive(state, e, dt) {
    const p = state.player;
    const d = dist(e.x, e.y, p.x, p.y), to = angle_to(e.x, e.y, p.x, p.y);
    steer_enemy(e, d > 220 ? to + Math.sin(e.age * 0.8) * 0.5 : to + Math.PI, e.speed, 2, dt);
    e.fire_t -= dt;
    if (e.fire_t <= 0) { e.fire_t = 3.5 / state.diff.fire_rate; hive_spawn_swarmers(state, e); }
}

function hive_spawn_swarmers(state, e) {
    let alive_children = 0;
    for (let i = 0; i < state.enemies.length; i++) if (!state.enemies[i].dead && state.enemies[i].parent === e.id) alive_children++;
    if (alive_children >= 6 || state.enemies.length >= MAX_ENEMIES) return;
    for (let i = 0; i < 2; i++) {
        const a = rand(0, TAU);
        const c = spawn_enemy(state, 'swarmer', e.x + Math.cos(a) * (e.r + 8), e.y + Math.sin(a) * (e.r + 8));
        c.parent = e.id; c.kx = Math.cos(a) * 300; c.ky = Math.sin(a) * 300;
    }
    fx_ring(e.x, e.y, e.r, e.r * 2.2, 0.3, COLORS.magenta, 3);
}

// ---------- damage + death ----------
function damage_enemy(state, e, amount, crit, angle) {
    if (e.dead) return false;
    if (e.invuln > 0 || e.alpha < 0.45) {
        fx_burst(e.x, e.y, 3, '#ffffff', 60, 200, 0.15, 2, 1);
        return false;
    }
    e.hp -= amount;
    e.flash = 0.07;
    if (e.def.score >= 25 || crit) fx_floater(e.x, e.y - e.r, String(Math.round(amount)), crit ? COLORS.yellow : '#ffffff', crit ? 18 : 13);
    if (!e.boss) { e.kx += Math.cos(angle) * 28; e.ky += Math.sin(angle) * 28; }
    sfx(crit ? 'crit' : 'hit');
    if (e.hp <= 0) kill_enemy(state, e);
    else if (e.boss) check_boss_phase(state, e);
    return true;
}

function kill_enemy(state, e) {
    if (e.dead) return;
    e.dead = true;
    award_kill(state, e);
    spawn_death_effects(state, e);
    drop_pickups(state, e);
    if (e.type === 'splitter') spawn_splitlets(state, e);
    if (e.boss) begin_boss_death(state, e);
}

function award_kill(state, e) {
    const p = state.player, s = state.stats;
    state.kills++;
    state.combo++; state.combo_t = 2.6;
    const gain = add_score(state, e.def.score);
    if (e.def.score >= 30) fx_floater(e.x, e.y - e.r - 8, '+' + gain, COLORS.yellow, 15);
    if (!e.boss) p.nova_meter = Math.min(100, p.nova_meter + clamp(e.def.score * 0.35, 1, 24) * s.nova_gain);
    if (s.kills_per_heal > 0) {
        state.kill_heal_count++;
        if (state.kill_heal_count >= s.kills_per_heal) { state.kill_heal_count = 0; heal_player(state, 1); }
    }
}

function spawn_death_effects(state, e) {
    if (e.boss) return;                                   // bosses use their own sequence
    fx_explosion(e.x, e.y, e.r, e.color);
    fx_add_shake(Math.min(0.32, 0.05 + e.r * 0.0045));
    if (e.r >= 18) { trigger_hitstop(state, e.r >= 24 ? 0.06 : 0.035); sfx('kill_big'); } else sfx('kill');
}

function drop_pickups(state, e) {
    if (e.boss) return;
    const p = state.player, s = state.stats;
    let chance = (e.def.drop || 0) * s.heart_bonus;
    if (p.hp <= 2) chance *= 2.5; else if (p.hp <= s.max_hp / 2) chance *= 1.6;
    if (hearts_on_field(state) >= 1) chance *= 0.3;
    if (Math.random() < chance) spawn_pickup(state, 'heart', e.x, e.y);
    else if (e.def.score >= 30 && Math.random() < 0.1) spawn_pickup(state, 'cell', e.x, e.y);
}

function hearts_on_field(state) {
    let n = 0;
    for (let i = 0; i < state.pickups.length; i++) if (state.pickups[i].type === 'heart') n++;
    return n;
}

function spawn_splitlets(state, e) {
    for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + rand(-0.4, 0.4);
        const c = spawn_enemy(state, 'splitlet', e.x + Math.cos(a) * 12, e.y + Math.sin(a) * 12);
        c.kx = Math.cos(a) * 360; c.ky = Math.sin(a) * 360;
    }
}

// remove dead enemies from the list (called once per frame after all damage)
function sweep_dead_enemies(state) {
    const list = state.enemies;
    for (let i = list.length - 1; i >= 0; i--) if (list[i].dead) swap_remove(list, i);
}

function count_alive_enemies(state) {
    let n = 0;
    for (let i = 0; i < state.enemies.length; i++) if (!state.enemies[i].dead) n++;
    return n;
}
