'use strict';
// ============================================================
// projectiles.js — player bullets, enemy bullets, beams, nova, pickups
// ============================================================

function make_player_bullet() {
    return { x: 0, y: 0, vx: 0, vy: 0, r: 4, dmg: 10, pierce: 0, bounce: 0, life: 1, crit: false, homing: 0, hit_n: 0, hit: [0, 0, 0, 0, 0] };
}
function make_enemy_bullet() {
    return { x: 0, y: 0, vx: 0, vy: 0, r: 5, life: 6, kind: 0, turn: 0, grazed: false };
}

// ---------- spawning ----------
function spawn_player_bullet(state, x, y, angle, stats) {
    const b = pool_acquire(state.pb); if (!b) return;
    const crit = Math.random() < stats.crit;
    b.x = x; b.y = y;
    b.vx = Math.cos(angle) * stats.bullet_speed; b.vy = Math.sin(angle) * stats.bullet_speed;
    b.r = crit ? 5.5 : 4.2; b.crit = crit;
    b.dmg = stats.damage * (crit ? stats.crit_mul : 1);
    b.pierce = stats.pierce; b.bounce = stats.bounce; b.homing = stats.homing;
    b.life = 1.05; b.hit_n = 0;
}

const BULLET_RADIUS = [5, 9, 3.6, 6];     // by kind: normal, big, needle, seeker

function fire_enemy_bullet(state, x, y, angle, speed, kind, life, turn) {
    const b = pool_acquire(state.eb); if (!b) return;
    const sp = speed * state.diff.bullet_speed;
    b.x = x; b.y = y; b.vx = Math.cos(angle) * sp; b.vy = Math.sin(angle) * sp;
    b.kind = kind; b.r = BULLET_RADIUS[kind]; b.life = life || 7; b.turn = turn || 0; b.grazed = false;
}

// ---------- per-frame updates ----------
function update_player_bullets(state, dt) {
    const pool = state.pb;
    for (let i = pool.count - 1; i >= 0; i--) {
        const b = pool.items[i];
        b.life -= dt;
        if (b.homing > 0) steer_bullet_toward_enemy(state, b, dt);
        b.x += b.vx * dt; b.y += b.vy * dt;
        if (!bounce_bullet_off_walls(b) || b.life <= 0) {
            if (b.life > 0) fx_burst(clamp(b.x, ARENA.x, ARENA.x + ARENA.w), clamp(b.y, ARENA.y, ARENA.y + ARENA.h), 3, COLORS.cyan, 40, 140, 0.18, 2, 1);
            pool_release(pool, i);
        }
    }
}

// returns false when the bullet should die at the wall
function bounce_bullet_off_walls(b) {
    let alive = true;
    if (b.x < ARENA.x || b.x > ARENA.x + ARENA.w) {
        if (b.bounce > 0) { b.bounce--; b.vx = -b.vx; b.x = clamp(b.x, ARENA.x, ARENA.x + ARENA.w); fx_burst(b.x, b.y, 3, '#ffffff', 40, 160, 0.15, 2, 1); }
        else alive = false;
    }
    if (b.y < ARENA.y || b.y > ARENA.y + ARENA.h) {
        if (b.bounce > 0) { b.bounce--; b.vy = -b.vy; b.y = clamp(b.y, ARENA.y, ARENA.y + ARENA.h); fx_burst(b.x, b.y, 3, '#ffffff', 40, 160, 0.15, 2, 1); }
        else alive = false;
    }
    return alive;
}

function bullet_already_hit(b, enemy_id) {
    for (let i = 0; i < b.hit_n; i++) if (b.hit[i] === enemy_id) return true;
    return false;
}

function steer_bullet_toward_enemy(state, b, dt) {
    let best = null, best_d = 330 * 330;
    const list = state.enemies;
    for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.dead || e.alpha < 0.5 || bullet_already_hit(b, e.id)) continue;
        const d = (e.x - b.x) * (e.x - b.x) + (e.y - b.y) * (e.y - b.y);
        if (d < best_d) { best_d = d; best = e; }
    }
    if (!best) return;
    const speed = Math.hypot(b.vx, b.vy);
    const ang = turn_towards(Math.atan2(b.vy, b.vx), angle_to(b.x, b.y, best.x, best.y), (1.5 + 1.5 * b.homing) * dt);
    b.vx = Math.cos(ang) * speed; b.vy = Math.sin(ang) * speed;
}

function update_enemy_bullets(state, dt) {
    const pool = state.eb;
    const p = state.player;
    const m = 70;
    for (let i = pool.count - 1; i >= 0; i--) {
        const b = pool.items[i];
        b.life -= dt;
        if (b.turn !== 0) {
            const speed = Math.hypot(b.vx, b.vy);
            const ang = turn_towards(Math.atan2(b.vy, b.vx), angle_to(b.x, b.y, p.x, p.y), b.turn * dt);
            b.vx = Math.cos(ang) * speed; b.vy = Math.sin(ang) * speed;
        }
        b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.life <= 0 || b.x < ARENA.x - m || b.x > ARENA.x + ARENA.w + m || b.y < ARENA.y - m || b.y > ARENA.y + ARENA.h + m) pool_release(pool, i);
    }
}

function clear_enemy_bullets_near(state, x, y, radius) {
    const pool = state.eb, rr = radius * radius;
    for (let i = pool.count - 1; i >= 0; i--) {
        const b = pool.items[i];
        if ((b.x - x) * (b.x - x) + (b.y - y) * (b.y - y) < rr) {
            spawn_particle(b.x, b.y, rand(-60, 60), rand(-60, 60), 0.3, 6, COLORS.hostile, 0, 3);
            pool_release(pool, i);
        }
    }
}

function clear_enemy_bullets(state) {
    const pool = state.eb;
    for (let i = pool.count - 1; i >= 0; i--) {
        const b = pool.items[i];
        spawn_particle(b.x, b.y, rand(-90, 90), rand(-90, 90), 0.45, 7, COLORS.yellow, 0, 3);
        pool_release(pool, i);
    }
}

// ---------- beams (sniper shots + boss lasers) ----------
// opts: x,y,angle,owner,warn,active,width,spin,track_until,track_speed,color,len
function spawn_beam(state, opts) {
    const beam = {
        x: opts.x, y: opts.y, angle: opts.angle, owner: opts.owner || null,
        warn: opts.warn, warn_total: opts.warn, active: opts.active, width: opts.width || 8,
        spin: opts.spin || 0, track_until: opts.track_until || 0, track_speed: opts.track_speed || 0,
        color: opts.color || COLORS.red, len: opts.len || 1800, fired: false,
    };
    state.beams.push(beam);
    return beam;
}

function update_beams(state, dt) {
    for (let i = state.beams.length - 1; i >= 0; i--) {
        const bm = state.beams[i];
        if (bm.owner && bm.owner.dead) { swap_remove(state.beams, i); continue; }
        if (bm.owner) { bm.x = bm.owner.x; bm.y = bm.owner.y; }
        if (bm.warn > 0) update_beam_warning(state, bm, dt);
        else if (update_beam_active(state, bm, dt)) swap_remove(state.beams, i);
    }
}

function update_beam_warning(state, bm, dt) {
    const p = state.player;
    if (bm.track_speed > 0 && bm.warn > bm.track_until) {
        bm.angle = turn_towards(bm.angle, angle_to(bm.x, bm.y, p.x, p.y), bm.track_speed * dt);
    }
    bm.warn -= dt;
    if (bm.warn <= 0 && !bm.fired) {
        bm.fired = true;
        sfx('beam'); fx_add_shake(0.12); fx_flash(bm.color, 0.1);
        fx_burst(bm.x, bm.y, 10, bm.color, 100, 360, 0.3, 3, 1);
    }
}

// returns true when the beam is finished
function update_beam_active(state, bm, dt) {
    const p = state.player;
    bm.active -= dt;
    bm.angle += bm.spin * dt;
    if (!p.dead && p.iframes <= 0) {
        const ex = bm.x + Math.cos(bm.angle) * bm.len, ey = bm.y + Math.sin(bm.angle) * bm.len;
        const hr = bm.width * 0.5 + p.hit_r;
        if (point_segment_dist_sq(p.x, p.y, bm.x, bm.y, ex, ey) < hr * hr) damage_player(state, bm.x, bm.y);
    }
    if (Math.random() < 0.6) {
        const d = rand(0, 900);
        spawn_particle(bm.x + Math.cos(bm.angle) * d, bm.y + Math.sin(bm.angle) * d, rand(-30, 30), rand(-30, 30), 0.2, 3, bm.color, 0, 3);
    }
    return bm.active <= 0;
}

// ---------- nova ----------
function update_nova(state, dt) {
    const n = state.nova; if (!n) return;
    n.r += n.speed * dt;
    const pool = state.eb;
    for (let i = pool.count - 1; i >= 0; i--) {
        const b = pool.items[i];
        if (Math.hypot(b.x - n.x, b.y - n.y) < n.r) {
            spawn_particle(b.x, b.y, rand(-80, 80), rand(-80, 80), 0.4, 6, COLORS.cyan, 0, 3);
            pool_release(pool, i);
        }
    }
    const list = state.enemies;
    for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.dead || e.nova_stamp === n.id) continue;
        const d = Math.hypot(e.x - n.x, e.y - n.y);
        if (d < n.r + e.r) {
            e.nova_stamp = n.id;
            const a = angle_to(n.x, n.y, e.x, e.y);
            if (!e.boss) { e.kx += Math.cos(a) * 520; e.ky += Math.sin(a) * 520; }
            damage_enemy(state, e, e.boss ? Math.min(n.dmg, 260) : n.dmg, false, a);
        }
    }
    grid_push(fx.grid, n.x, n.y, n.r + 40, 40);
    if (n.r >= n.max) state.nova = null;
}

// ---------- pickups ----------
function spawn_pickup(state, type, x, y) {
    const a = rand(0, TAU), sp = rand(60, 150);
    state.pickups.push({ type, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, age: 0, life: 14 });
}

function update_pickups(state, dt) {
    const p = state.player, list = state.pickups;
    for (let i = list.length - 1; i >= 0; i--) {
        const k = list[i];
        k.age += dt;
        if (k.age > k.life) { swap_remove(list, i); continue; }
        const d = dist(k.x, k.y, p.x, p.y);
        if (!p.dead && (d < state.stats.magnet || state.collect_all)) {
            const a = angle_to(k.x, k.y, p.x, p.y);
            const pull = state.collect_all ? 1100 : 520;
            k.vx += Math.cos(a) * pull * dt; k.vy += Math.sin(a) * pull * dt;
        }
        const drag = Math.exp(-2.4 * dt);
        k.vx *= drag; k.vy *= drag;
        k.x = clamp(k.x + k.vx * dt, ARENA.x + 10, ARENA.x + ARENA.w - 10);
        k.y = clamp(k.y + k.vy * dt, ARENA.y + 10, ARENA.y + ARENA.h - 10);
        if (!p.dead && d < p.r + 14) { collect_pickup(state, k); swap_remove(list, i); }
    }
}

function collect_pickup(state, k) {
    const p = state.player;
    if (k.type === 'heart') {
        if (!heal_player(state, 1)) {                       // full HP: convert to nova charge + score
            p.nova_meter = Math.min(100, p.nova_meter + 25);
            fx_floater(p.x, p.y - 18, '+NOVA', COLORS.cyan, 14);
        }
        fx_burst(k.x, k.y, 14, COLORS.green, 80, 240, 0.4, 3, 1);
    } else {
        p.nova_meter = Math.min(100, p.nova_meter + 22);
        fx_floater(p.x, p.y - 18, '+NOVA', COLORS.cyan, 14);
        fx_burst(k.x, k.y, 12, COLORS.cyan, 80, 240, 0.4, 3, 1);
    }
    sfx('pickup');
}

// ---------- collisions between projectiles and actors ----------
function check_player_bullets_vs_enemies(state) {
    const pool = state.pb, list = state.enemies;
    for (let i = pool.count - 1; i >= 0; i--) {
        const b = pool.items[i];
        let consumed = false;
        for (let j = 0; j < list.length && !consumed; j++) {
            const e = list[j];
            if (e.dead || e.alpha < 0.45) continue;
            const rr = e.r + b.r;
            const dx = e.x - b.x, dy = e.y - b.y;
            if (dx * dx + dy * dy > rr * rr || bullet_already_hit(b, e.id)) continue;
            consumed = on_player_bullet_hit(state, b, e);
        }
        if (consumed) pool_release(pool, i);
    }
}

// returns true when the bullet is used up
function on_player_bullet_hit(state, b, e) {
    state.shots_hit++;
    const ang = Math.atan2(b.vy, b.vx);
    b.hit[b.hit_n++] = e.id;
    damage_enemy(state, e, b.dmg, b.crit, ang);
    fx_cone(b.x, b.y, ang + Math.PI, 0.9, b.crit ? 8 : 4, b.crit ? COLORS.yellow : COLORS.cyan, 60, 260, 0.2, 2.5, 1);
    if (state.stats.explosive > 0) splash_damage(state, b, e);
    if (b.pierce > 0 && b.hit_n < 5) { b.pierce--; return false; }
    return true;
}

function splash_damage(state, b, hit_enemy) {
    const lvl = state.stats.explosive;
    const radius = 38 + lvl * 12;
    fx_ring(b.x, b.y, 4, radius, 0.2, COLORS.orange, 2);
    fx_burst(b.x, b.y, 5, COLORS.orange, 50, 200, 0.2, 2.5, 1);
    const list = state.enemies;
    for (let i = 0; i < list.length; i++) {
        const o = list[i];
        if (o.dead || o === hit_enemy) continue;
        if (dist(b.x, b.y, o.x, o.y) < radius + o.r) damage_enemy(state, o, b.dmg * 0.3 * lvl, false, 0);
    }
}

function check_enemy_bullets_vs_player(state) {
    const p = state.player; if (p.dead) return;
    const pool = state.eb;
    for (let i = pool.count - 1; i >= 0; i--) {
        const b = pool.items[i];
        const dx = b.x - p.x, dy = b.y - p.y, d2 = dx * dx + dy * dy;
        const hit_r = b.r * 0.85 + p.hit_r;
        if (d2 < hit_r * hit_r) {
            if (p.iframes > 0) continue;
            pool_release(pool, i);
            damage_player(state, b.x, b.y);
            return;                                   // pool changed inside damage_player
        }
        const graze_r = b.r + 24;
        if (!b.grazed && d2 < graze_r * graze_r) { b.grazed = true; on_graze(state, b); }
    }
}

function on_graze(state, b) {
    const p = state.player;
    state.grazes++;
    p.nova_meter = Math.min(100, p.nova_meter + 1.4 * state.stats.nova_gain * state.stats.graze_mul);
    state.score += Math.round(3 * state.diff.score_mul);
    spawn_particle(p.x + (b.x - p.x) * 0.5, p.y + (b.y - p.y) * 0.5, 0, 0, 0.18, 7, '#ffffff', 0, 0);
    sfx('graze');
}

function check_enemy_contact_vs_player(state) {
    const p = state.player; if (p.dead || p.iframes > 0) return;
    const list = state.enemies;
    for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.dead || e.alpha < 0.6) continue;
        if (dist(e.x, e.y, p.x, p.y) < e.r * 0.88 + p.hit_r + 2) {
            const a = angle_to(p.x, p.y, e.x, e.y);
            if (!e.boss) { e.kx += Math.cos(a) * 380; e.ky += Math.sin(a) * 380; }
            damage_player(state, e.x, e.y);
            return;
        }
    }
}
