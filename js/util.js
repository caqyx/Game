'use strict';
// ============================================================
// util.js — small pure helpers: math, easing, pools, formatting
// ============================================================

const TAU = Math.PI * 2;

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function damp(current, target, lambda, dt) { return current + (target - current) * (1 - Math.exp(-lambda * dt)); }

function rand(a, b) { return a + Math.random() * (b - a); }
function rand_int(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
function rand_sign() { return Math.random() < 0.5 ? -1 : 1; }
function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }

function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }
function angle_to(ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); }
function wrap_angle(a) { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; }
function turn_towards(current, target, max_step) { return current + clamp(wrap_angle(target - current), -max_step, max_step); }

function ease_out_cubic(t) { const u = 1 - t; return 1 - u * u * u; }
function ease_in_out(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
function ease_out_back(t) { const c = 1.70158; const u = t - 1; return 1 + (c + 1) * u * u * u + c * u * u; }

// squared distance from point P to segment AB
function point_segment_dist_sq(px, py, ax, ay, bx, by) {
    const abx = bx - ax, aby = by - ay;
    const len_sq = abx * abx + aby * aby;
    let t = len_sq > 0 ? ((px - ax) * abx + (py - ay) * aby) / len_sq : 0;
    t = clamp(t, 0, 1);
    const cx = ax + abx * t - px, cy = ay + aby * t - py;
    return cx * cx + cy * cy;
}

function shuffle_in_place(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = (Math.random() * (i + 1)) | 0;
        const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
}

function format_time(seconds) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
}

function hex_to_rgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// ---- fixed-capacity pool with compact active range [0, count) ----
function create_pool(capacity, make) {
    const items = new Array(capacity);
    for (let i = 0; i < capacity; i++) items[i] = make();
    return { items, count: 0, capacity };
}

function pool_acquire(pool) {
    if (pool.count >= pool.capacity) return null;
    return pool.items[pool.count++];
}

// swap the item at index i with the last active one and shrink; safe when iterating backwards
function pool_release(pool, i) {
    const last = pool.count - 1;
    const tmp = pool.items[i];
    pool.items[i] = pool.items[last];
    pool.items[last] = tmp;
    pool.count--;
}

function pool_clear(pool) { pool.count = 0; }

// plain array removal (order not preserved); safe when iterating backwards
function swap_remove(arr, i) {
    const last = arr.pop();
    if (i < arr.length) arr[i] = last;
}
