'use strict';
// ============================================================
// fx.js — visual effects: particles, rings, floaters, shake,
//         flash, warping background grid, glow sprite cache
// ============================================================

const fx = {
    particles: create_pool(2600, make_particle),
    floaters: create_pool(90, make_floater),
    rings: [],
    grid: null,
    shake: 0,
    flash_alpha: 0,
    flash_color: '#ffffff',
    zoom: 0,
    time: 0,
    settings: { shake: 1, flash: 1, density: 1 },
};

function make_particle() {
    return { x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 2, color: '#fff', drag: 0, kind: 0 };
}
function make_floater() {
    return { x: 0, y: 0, vy: 0, life: 0, max: 1, text: '', color: '#fff', size: 14 };
}

function reset_fx() {
    pool_clear(fx.particles); pool_clear(fx.floaters);
    fx.rings.length = 0;
    fx.shake = 0; fx.flash_alpha = 0; fx.zoom = 0;
    if (!fx.grid) fx.grid = create_warp_grid();
}

// ---------- spawners ----------
function spawn_particle(x, y, vx, vy, life, size, color, kind, drag) {
    const p = pool_acquire(fx.particles); if (!p) return;
    p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = life; p.max = life; p.size = size; p.color = color; p.kind = kind; p.drag = drag;
}

// kind 0 = glow dot, 1 = spark streak
function fx_burst(x, y, count, color, speed_min, speed_max, life, size, kind) {
    count = Math.max(1, Math.round(count * fx.settings.density));
    for (let i = 0; i < count; i++) {
        const a = Math.random() * TAU;
        const sp = rand(speed_min, speed_max);
        spawn_particle(x, y, Math.cos(a) * sp, Math.sin(a) * sp, life * rand(0.6, 1.2), size * rand(0.7, 1.3), color, kind, 2.2);
    }
}

function fx_cone(x, y, angle, spread, count, color, speed_min, speed_max, life, size, kind) {
    count = Math.max(1, Math.round(count * fx.settings.density));
    for (let i = 0; i < count; i++) {
        const a = angle + rand(-spread, spread);
        const sp = rand(speed_min, speed_max);
        spawn_particle(x, y, Math.cos(a) * sp, Math.sin(a) * sp, life * rand(0.6, 1.2), size * rand(0.7, 1.3), color, kind, 3);
    }
}

function fx_ring(x, y, r0, r1, dur, color, width) {
    if (fx.rings.length > 70) return;
    fx.rings.push({ x, y, r0, r1, t: 0, dur, color, width });
}

function fx_floater(x, y, text, color, size) {
    const f = pool_acquire(fx.floaters); if (!f) return;
    f.x = x + rand(-8, 8); f.y = y - 6; f.vy = -55; f.life = 0.7; f.max = 0.7; f.text = text; f.color = color; f.size = size;
}

function fx_add_shake(amount) { fx.shake = Math.min(1, fx.shake + amount * fx.settings.shake); }
function fx_flash(color, alpha) { fx.flash_color = color; fx.flash_alpha = Math.max(fx.flash_alpha, alpha * fx.settings.flash); }
function fx_add_zoom(amount) { fx.zoom = Math.max(fx.zoom, amount); }

// explosion preset scaled by size (enemy radius)
function fx_explosion(x, y, r, color) {
    const n = Math.min(60, 8 + Math.floor(r * 1.6));
    fx_burst(x, y, n, color, 80, 120 + r * 9, 0.55, 3 + r * 0.08, 1);
    fx_burst(x, y, Math.floor(n / 3), '#ffffff', 40, 160, 0.3, 3, 0);
    fx_ring(x, y, r * 0.4, r * 3.2, 0.35, color, 3);
    grid_push(fx.grid, x, y, 90 + r * 5, 90 + r * 6);
}

// ---------- per-frame update ----------
function update_fx(dt) {
    fx.time += dt;
    fx.shake = Math.max(0, fx.shake - dt * 1.7);
    fx.flash_alpha = Math.max(0, fx.flash_alpha - dt * 2.6);
    fx.zoom = Math.max(0, fx.zoom - dt * 0.9);
    update_particles(dt);
    update_rings(dt);
    update_floaters(dt);
    update_warp_grid(fx.grid, dt);
}

function update_particles(dt) {
    const pool = fx.particles;
    for (let i = pool.count - 1; i >= 0; i--) {
        const p = pool.items[i];
        p.life -= dt;
        if (p.life <= 0) { pool_release(pool, i); continue; }
        const k = Math.exp(-p.drag * dt);
        p.vx *= k; p.vy *= k;
        p.x += p.vx * dt; p.y += p.vy * dt;
    }
}

function update_rings(dt) {
    for (let i = fx.rings.length - 1; i >= 0; i--) {
        const r = fx.rings[i];
        r.t += dt;
        if (r.t >= r.dur) swap_remove(fx.rings, i);
    }
}

function update_floaters(dt) {
    const pool = fx.floaters;
    for (let i = pool.count - 1; i >= 0; i--) {
        const f = pool.items[i];
        f.life -= dt;
        if (f.life <= 0) { pool_release(pool, i); continue; }
        f.y += f.vy * dt; f.vy *= Math.exp(-3 * dt);
    }
}

// ---------- glow sprites ----------
const glow_cache = new Map();

function get_glow_sprite(color) {
    let sprite = glow_cache.get(color);
    if (sprite) return sprite;
    sprite = document.createElement('canvas');
    sprite.width = 64; sprite.height = 64;
    const g = sprite.getContext('2d');
    const [r, gr, b] = hex_to_rgb(color);
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(' + r + ',' + gr + ',' + b + ',1)');
    grad.addColorStop(0.28, 'rgba(' + r + ',' + gr + ',' + b + ',0.55)');
    grad.addColorStop(0.6, 'rgba(' + r + ',' + gr + ',' + b + ',0.14)');
    grad.addColorStop(1, 'rgba(' + r + ',' + gr + ',' + b + ',0)');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    glow_cache.set(color, sprite);
    return sprite;
}

// ---------- warping background grid ----------
function create_warp_grid() {
    const target = 34;
    const cols = Math.round(ARENA.w / target) + 1;
    const rows = Math.round(ARENA.h / target) + 1;
    const n = cols * rows;
    return {
        cols, rows, sx: ARENA.w / (cols - 1), sy: ARENA.h / (rows - 1),
        ox: new Float32Array(n), oy: new Float32Array(n), vx: new Float32Array(n), vy: new Float32Array(n),
    };
}

function grid_push(g, x, y, radius, strength) {
    if (!g) return;
    const c0 = Math.max(0, Math.floor((x - radius - ARENA.x) / g.sx)), c1 = Math.min(g.cols - 1, Math.ceil((x + radius - ARENA.x) / g.sx));
    const r0 = Math.max(0, Math.floor((y - radius - ARENA.y) / g.sy)), r1 = Math.min(g.rows - 1, Math.ceil((y + radius - ARENA.y) / g.sy));
    for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
            const i = r * g.cols + c;
            const dx = ARENA.x + c * g.sx - x, dy = ARENA.y + r * g.sy - y;
            const d = Math.hypot(dx, dy);
            if (d >= radius || d < 0.001) continue;
            const f = (1 - d / radius); const amt = strength * f * f;
            g.vx[i] += (dx / d) * amt; g.vy[i] += (dy / d) * amt;
        }
    }
}

function update_warp_grid(g, dt) {
    if (!g) return;
    const step = Math.min(dt, 1 / 40);
    const cols = g.cols, rows = g.rows;
    for (let r = 1; r < rows - 1; r++) {
        for (let c = 1; c < cols - 1; c++) {
            const i = r * cols + c;
            const avg_x = (g.ox[i - 1] + g.ox[i + 1] + g.ox[i - cols] + g.ox[i + cols]) * 0.25;
            const avg_y = (g.oy[i - 1] + g.oy[i + 1] + g.oy[i - cols] + g.oy[i + cols]) * 0.25;
            g.vx[i] += ((avg_x - g.ox[i]) * 55 - g.ox[i] * 38) * step;
            g.vy[i] += ((avg_y - g.oy[i]) * 55 - g.oy[i] * 38) * step;
            const damp_k = 1 / (1 + 4.2 * step);
            g.vx[i] *= damp_k; g.vy[i] *= damp_k;
            g.ox[i] = clamp(g.ox[i] + g.vx[i] * step, -26, 26);
            g.oy[i] = clamp(g.oy[i] + g.vy[i] * step, -26, 26);
        }
    }
}
