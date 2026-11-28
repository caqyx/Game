'use strict';
// ============================================================
// render.js — draws everything. Reads state, never modifies it.
// ============================================================

const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
const BULLET_COLORS = ['#ff5a7a', '#ff9a3d', '#ffe14d', '#c58bff'];
const DASH_PATTERN = [10, 8];
const render_cache = { bg: null, vignette: null, vignette_red: null };

function render_frame(ctx, state) {
    ensure_render_cache();
    ctx.setTransform(canvas_scale, 0, 0, canvas_scale, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(render_cache.bg, 0, 0, W, H);
    ctx.save();
    apply_camera(ctx);
    render_warp_grid(ctx);
    render_arena_frame(ctx);
    render_world(ctx, state);
    ctx.restore();
    render_screen_effects(ctx, state);
    if (state.scene !== 'menu') render_hud(ctx, state);
    render_banner(ctx, state);
    render_crosshair(ctx, state);
}

function render_world(ctx, state) {
    render_spawn_markers(ctx, state);
    render_beams(ctx, state);
    render_pickups(ctx, state);
    render_enemy_telegraphs(ctx, state);
    render_enemies(ctx, state);
    render_enemy_hp_bars(ctx, state);
    render_enemy_bullets(ctx, state);
    render_player_bullets(ctx, state);
    if (state.scene !== 'menu') render_player(ctx, state);
    render_nova(ctx, state);
    render_particles(ctx);
    render_rings(ctx);
    render_floaters(ctx);
}

function apply_camera(ctx) {
    const t = fx.shake * fx.shake;
    const ox = Math.sin(fx.time * 57.3) * 16 * t, oy = Math.sin(fx.time * 49.1 + 1.7) * 16 * t;
    const rot = Math.sin(fx.time * 41.7 + 0.4) * 0.012 * t;
    const z = 1 + fx.zoom;
    ctx.translate(W / 2, H / 2);
    ctx.scale(z, z);
    ctx.rotate(rot);
    ctx.translate(-W / 2 + ox, -H / 2 + oy);
}

// ---------- cached layers ----------
function ensure_render_cache() {
    if (render_cache.bg) return;
    render_cache.bg = create_background_layer();
    render_cache.vignette = create_vignette_layer('0,0,0', 0.62);
    render_cache.vignette_red = create_vignette_layer('255,30,70', 0.75);
}

function create_background_layer() {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.7);
    grad.addColorStop(0, '#0d1230'); grad.addColorStop(0.55, '#070a1c'); grad.addColorStop(1, '#03040b');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) {
        g.globalAlpha = rand(0.12, 0.5);
        g.fillStyle = i % 7 === 0 ? '#9fc4ff' : '#ffffff';
        g.fillRect(Math.random() * W, Math.random() * H, rand(0.8, 1.8), rand(0.8, 1.8));
    }
    return c;
}

function create_vignette_layer(rgb, strength) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.72);
    grad.addColorStop(0, 'rgba(' + rgb + ',0)'); grad.addColorStop(1, 'rgba(' + rgb + ',' + strength + ')');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    return c;
}

// ---------- grid + arena ----------
function render_warp_grid(ctx) {
    const g = fx.grid; if (!g) return;
    const pulse = get_beat_pulse();
    const cols = g.cols, rows = g.rows;
    ctx.lineWidth = 1;
    for (let pass = 0; pass < 2; pass++) {
        ctx.beginPath();
        for (let r = 0; r < rows; r++) {
            if ((r % 4 === 0) !== (pass === 1)) continue;
            for (let c = 0; c < cols; c++) {
                const i = r * cols + c;
                const x = ARENA.x + c * g.sx + g.ox[i], y = ARENA.y + r * g.sy + g.oy[i];
                if (c === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            }
        }
        for (let c = 0; c < cols; c++) {
            if ((c % 4 === 0) !== (pass === 1)) continue;
            for (let r = 0; r < rows; r++) {
                const i = r * cols + c;
                const x = ARENA.x + c * g.sx + g.ox[i], y = ARENA.y + r * g.sy + g.oy[i];
                if (r === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            }
        }
        ctx.strokeStyle = pass === 0 ? 'rgba(70,110,255,' + (0.11 + pulse * 0.05) + ')' : 'rgba(90,140,255,' + (0.22 + pulse * 0.1) + ')';
        ctx.stroke();
    }
}

function render_arena_frame(ctx) {
    const pulse = get_beat_pulse();
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(56,242,255,0.07)';
    ctx.strokeRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h);
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(56,242,255,' + (0.5 + pulse * 0.3) + ')';
    ctx.strokeRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h);
    const L = 26;
    ctx.lineWidth = 3.5; ctx.strokeStyle = '#38f2ff';
    ctx.beginPath();
    ctx.moveTo(ARENA.x, ARENA.y + L); ctx.lineTo(ARENA.x, ARENA.y); ctx.lineTo(ARENA.x + L, ARENA.y);
    ctx.moveTo(ARENA.x + ARENA.w - L, ARENA.y); ctx.lineTo(ARENA.x + ARENA.w, ARENA.y); ctx.lineTo(ARENA.x + ARENA.w, ARENA.y + L);
    ctx.moveTo(ARENA.x + ARENA.w, ARENA.y + ARENA.h - L); ctx.lineTo(ARENA.x + ARENA.w, ARENA.y + ARENA.h); ctx.lineTo(ARENA.x + ARENA.w - L, ARENA.y + ARENA.h);
    ctx.moveTo(ARENA.x + L, ARENA.y + ARENA.h); ctx.lineTo(ARENA.x, ARENA.y + ARENA.h); ctx.lineTo(ARENA.x, ARENA.y + ARENA.h - L);
    ctx.stroke();
}

// ---------- helpers ----------
function draw_glow(ctx, color, x, y, radius, alpha) {
    ctx.globalAlpha = alpha;
    ctx.drawImage(get_glow_sprite(color), x - radius, y - radius, radius * 2, radius * 2);
}

function trace_polygon(ctx, sides, r, rot) {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
        const a = rot + (i * TAU) / sides;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
}

// fill dark body, tint, glow-stroke and crisp-stroke the current path
function paint_shape(ctx, color, flash, width) {
    const base = ctx.globalAlpha;
    ctx.fillStyle = flash ? '#ffffff' : '#090b1f'; ctx.fill();
    if (!flash) {
        ctx.globalAlpha = base * 0.24; ctx.fillStyle = color; ctx.fill();
        ctx.globalAlpha = base * 0.22; ctx.lineWidth = width * 2.8; ctx.strokeStyle = color; ctx.stroke();
    }
    ctx.globalAlpha = base; ctx.lineWidth = width; ctx.strokeStyle = flash ? '#ffffff' : color; ctx.stroke();
}

// ---------- spawn markers ----------
function render_spawn_markers(ctx, state) {
    const list = state.markers;
    for (let i = 0; i < list.length; i++) {
        const m = list[i];
        if (m.t <= 0) continue;
        const def = ENEMY_DEFS[m.type];
        const k = m.t / m.dur, e = ease_out_cubic(k);
        const r = lerp(def.r * 4.2, def.r * 1.0, e);
        ctx.globalAlpha = 0.25 + k * 0.6;
        ctx.strokeStyle = def.color; ctx.lineWidth = m.boss ? 4 : 2;
        ctx.beginPath(); ctx.arc(m.x, m.y, r, 0, TAU); ctx.stroke();
        ctx.globalAlpha = 0.1 + k * 0.25; ctx.fillStyle = def.color;
        ctx.beginPath(); ctx.arc(m.x, m.y, def.r * k, 0, TAU); ctx.fill();
        if (m.boss) {
            ctx.globalAlpha = 0.5; ctx.lineWidth = 2;
            trace_polygon_at(ctx, m.x, m.y, 4, def.r * 2.2 * (1.2 - k * 0.4), k * 5);
            ctx.stroke();
        }
    }
    ctx.globalAlpha = 1;
}

function trace_polygon_at(ctx, x, y, sides, r, rot) {
    ctx.save(); ctx.translate(x, y); trace_polygon(ctx, sides, r, rot); ctx.restore();
}

// ---------- beams ----------
function render_beams(ctx, state) {
    for (let i = 0; i < state.beams.length; i++) {
        const bm = state.beams[i];
        const ex = bm.x + Math.cos(bm.angle) * bm.len, ey = bm.y + Math.sin(bm.angle) * bm.len;
        if (bm.warn > 0) render_beam_warning(ctx, bm, ex, ey);
        else render_beam_active(ctx, bm, ex, ey);
    }
    ctx.globalAlpha = 1;
}

function render_beam_warning(ctx, bm, ex, ey) {
    const k = 1 - bm.warn / bm.warn_total;
    if (bm.spin !== 0) {                                       // show the sweep range
        const sweep = bm.spin * bm.active;
        ctx.globalAlpha = 0.07 + 0.08 * k; ctx.fillStyle = bm.color;
        ctx.beginPath(); ctx.moveTo(bm.x, bm.y);
        ctx.arc(bm.x, bm.y, 1100, bm.angle, bm.angle + sweep, sweep < 0);
        ctx.closePath(); ctx.fill();
    }
    ctx.setLineDash(DASH_PATTERN);
    ctx.globalAlpha = 0.2 + 0.6 * k; ctx.strokeStyle = bm.color; ctx.lineWidth = 1.5 + 2.5 * k;
    ctx.beginPath(); ctx.moveTo(bm.x, bm.y); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.setLineDash([]);
}

function render_beam_active(ctx, bm, ex, ey) {
    const flick = 0.8 + Math.random() * 0.2;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.3 * flick; ctx.strokeStyle = bm.color; ctx.lineWidth = bm.width * 3.2;
    ctx.beginPath(); ctx.moveTo(bm.x, bm.y); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.globalAlpha = 0.9 * flick; ctx.strokeStyle = bm.color; ctx.lineWidth = bm.width;
    ctx.beginPath(); ctx.moveTo(bm.x, bm.y); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.globalAlpha = flick; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = bm.width * 0.4;
    ctx.beginPath(); ctx.moveTo(bm.x, bm.y); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.globalCompositeOperation = 'source-over';
}

// ---------- pickups ----------
function render_pickups(ctx, state) {
    for (let i = 0; i < state.pickups.length; i++) {
        const k = state.pickups[i];
        const left = k.life - k.age;
        if (left < 3 && Math.floor(left * 8) % 2 === 0) continue;
        const y = k.y + Math.sin(k.age * 4 + k.x) * 3;
        ctx.globalCompositeOperation = 'lighter';
        draw_glow(ctx, k.type === 'heart' ? COLORS.green : COLORS.cyan, k.x, y, 26, 0.7);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.save(); ctx.translate(k.x, y);
        if (k.type === 'heart') draw_heart_path(ctx, 9); else trace_polygon(ctx, 4, 9, Math.PI / 4);
        ctx.fillStyle = k.type === 'heart' ? '#0b2a1a' : '#07232a'; ctx.fill();
        ctx.lineWidth = 2.5; ctx.strokeStyle = k.type === 'heart' ? COLORS.green : COLORS.cyan; ctx.stroke();
        ctx.restore();
    }
}

function draw_heart_path(ctx, s) {
    ctx.beginPath();
    ctx.moveTo(0, s * 0.9);
    ctx.bezierCurveTo(-s * 1.6, -s * 0.2, -s * 0.8, -s * 1.1, 0, -s * 0.35);
    ctx.bezierCurveTo(s * 0.8, -s * 1.1, s * 1.6, -s * 0.2, 0, s * 0.9);
    ctx.closePath();
}

// ---------- enemy telegraphs ----------
function render_enemy_telegraphs(ctx, state) {
    const list = state.enemies;
    for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.dead) continue;
        if ((e.type === 'shooter' || e.type === 'brute') && e.st === 1) render_aim_line(ctx, e);
        else if (e.boss && e.tele_t > 0) render_boss_telegraph(ctx, e);
    }
    ctx.globalAlpha = 1;
}

function render_aim_line(ctx, e) {
    const brute = e.type === 'brute';
    const total = brute ? 0.75 : 0.55;
    const k = 1 - e.st_t / total;
    const len = brute ? 520 : 420;
    ctx.globalAlpha = 0.15 + 0.5 * k;
    ctx.strokeStyle = brute ? COLORS.orange : COLORS.hostile;
    ctx.lineWidth = brute ? e.r * 1.5 * (0.4 + 0.6 * k) : 2;
    ctx.beginPath(); ctx.moveTo(e.x, e.y);
    ctx.lineTo(e.x + Math.cos(e.aim) * len, e.y + Math.sin(e.aim) * len); ctx.stroke();
}

function render_boss_telegraph(ctx, e) {
    if (e.type === 'archon') {
        ctx.globalAlpha = 0.4 + 0.4 * Math.sin(fx.time * 30);
        ctx.strokeStyle = e.color; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(e.tele_x, e.tele_y, e.r * (1 + e.tele_t), 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.arc(e.tele_x, e.tele_y, e.r * 0.5, 0, TAU); ctx.stroke();
        return;
    }
    const k = clamp(1 - e.tele_t / 0.8, 0, 1);
    ctx.globalAlpha = 0.15 + 0.5 * k; ctx.strokeStyle = e.color; ctx.lineWidth = e.r * 1.6 * (0.3 + 0.7 * k);
    ctx.beginPath(); ctx.moveTo(e.x, e.y);
    ctx.lineTo(e.x + Math.cos(e.aim) * 1400, e.y + Math.sin(e.aim) * 1400); ctx.stroke();
}

// ---------- enemies ----------
function render_enemies(ctx, state) {
    const p = state.player;
    const list = state.enemies;
    for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < list.length; i++) {
            const e = list[i];
            if (e.dead || e.boss !== (pass === 1)) continue;
            render_enemy(ctx, e, p);
        }
    }
    ctx.globalAlpha = 1;
}

function render_enemy(ctx, e, p) {
    const flash = e.flash > 0;
    const r = e.r;
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.globalCompositeOperation = 'lighter';
    draw_glow(ctx, e.color, 0, 0, r * 2.4, e.alpha * (e.boss ? 0.45 : 0.32));
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = e.alpha;
    const face = Math.atan2(p.y - e.y, p.x - e.x);
    switch (e.type) {
        case 'drifter': draw_drifter(ctx, e, face, flash); break;
        case 'swarmer': draw_swarmer(ctx, e, flash); break;
        case 'splitlet': draw_swarmer(ctx, e, flash); break;
        case 'shooter': draw_shooter(ctx, e, face, flash); break;
        case 'brute': draw_brute(ctx, e, flash); break;
        case 'splitter': draw_splitter(ctx, e, flash); break;
        case 'sniper': draw_sniper(ctx, e, face, flash); break;
        case 'hive': draw_hive(ctx, e, flash); break;
        case 'warden': draw_warden(ctx, e, flash); break;
        case 'archon': draw_archon(ctx, e, face, flash); break;
        case 'core': draw_core(ctx, e, flash); break;
    }
    if (e.boss && e.invuln > 0) draw_boss_shield(ctx, e);
    ctx.restore();
}

function draw_drifter(ctx, e, face, flash) {
    ctx.rotate(face);
    const r = e.r;
    ctx.beginPath();
    ctx.moveTo(r, 0); ctx.lineTo(-r * 0.8, r * 0.85); ctx.lineTo(-r * 0.35, 0); ctx.lineTo(-r * 0.8, -r * 0.85); ctx.closePath();
    paint_shape(ctx, e.color, flash, 2.4);
}

function draw_swarmer(ctx, e, flash) {
    ctx.rotate(e.age * 5 + e.id);
    trace_polygon(ctx, 4, e.r * 1.15, 0);
    paint_shape(ctx, e.color, flash, 2);
}

function draw_shooter(ctx, e, face, flash) {
    const r = e.r, wind = e.st === 1;
    ctx.rotate(face);
    trace_polygon(ctx, 6, r * (wind ? 1.12 : 1), 0);
    paint_shape(ctx, e.color, flash, 2.4);
    ctx.beginPath(); ctx.arc(0, 0, r * 0.35, 0, TAU);
    ctx.fillStyle = wind ? '#ffffff' : e.color; ctx.globalAlpha = e.alpha * (wind ? 1 : 0.8); ctx.fill();
}

function draw_brute(ctx, e, flash) {
    const r = e.r, wind = e.st === 1, stun = e.st === 3;
    ctx.rotate(e.st === 2 ? e.aim : e.age * 0.6);
    trace_polygon(ctx, 4, r * 1.25 * (wind ? 1 + Math.sin(e.age * 40) * 0.05 : 1), Math.PI / 4);
    paint_shape(ctx, stun ? '#8a6a4a' : e.color, flash, 3);
    ctx.globalAlpha = e.alpha * 0.7;
    trace_polygon(ctx, 4, r * 0.65, Math.PI / 4);
    ctx.lineWidth = 2; ctx.strokeStyle = wind ? '#ffffff' : e.color; ctx.stroke();
}

function draw_splitter(ctx, e, flash) {
    const r = e.r;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
    paint_shape(ctx, e.color, flash, 2.4);
    ctx.globalAlpha = e.alpha * 0.8; ctx.lineWidth = 2; ctx.strokeStyle = e.color;
    for (let i = 0; i < 3; i++) {
        const a = e.age * 1.5 + (i * TAU) / 3;
        ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45, r * 0.3, 0, TAU); ctx.stroke();
    }
}

function draw_sniper(ctx, e, face, flash) {
    const r = e.r, wind = e.st === 1;
    ctx.rotate(face);
    ctx.beginPath();
    ctx.moveTo(r * 1.7, 0); ctx.lineTo(-r * 0.9, r * 0.6); ctx.lineTo(-r * 0.5, 0); ctx.lineTo(-r * 0.9, -r * 0.6); ctx.closePath();
    paint_shape(ctx, e.color, flash, 2.2);
    ctx.globalAlpha = e.alpha * (wind ? 1 : 0.55); ctx.lineWidth = 1.6; ctx.strokeStyle = wind ? '#ffffff' : e.color;
    ctx.beginPath(); ctx.arc(0, 0, r * 1.25, 0, TAU); ctx.stroke();
}

function draw_hive(ctx, e, flash) {
    const r = e.r, pulse = 1 + Math.sin(e.age * 4) * 0.08;
    ctx.rotate(e.age * 0.4);
    trace_polygon(ctx, 8, r, 0);
    paint_shape(ctx, e.color, flash, 2.6);
    ctx.beginPath(); ctx.arc(0, 0, r * 0.45 * pulse, 0, TAU);
    ctx.globalAlpha = e.alpha * 0.9; ctx.fillStyle = e.color; ctx.fill();
}

// small hp bars above tougher enemies, drawn unrotated in world space
function render_enemy_hp_bars(ctx, state) {
    const list = state.enemies;
    for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.dead || e.boss || e.hp >= e.max_hp || e.def.hp < 100) continue;
        const w = e.r * 1.8, x = e.x - w / 2, y = e.y - e.r * 1.35 - 8;
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x, y, w, 4);
        ctx.fillStyle = e.color; ctx.fillRect(x, y, w * Math.max(0, e.hp / e.max_hp), 4);
    }
    ctx.globalAlpha = 1;
}

// ---------- bosses ----------
function draw_boss_shield(ctx, e) {
    ctx.globalAlpha = 0.45 + 0.35 * Math.sin(fx.time * 18);
    ctx.lineWidth = 3; ctx.strokeStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(0, 0, e.r + 12, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 0.15; ctx.fillStyle = '#ffffff'; ctx.fill();
}

function draw_warden(ctx, e, flash) {
    const r = e.r, t = e.age;
    ctx.rotate(t * 0.25);
    trace_polygon(ctx, 8, r, Math.PI / 8);
    paint_shape(ctx, e.color, flash, 4);
    ctx.globalAlpha = e.alpha * 0.9;
    for (let i = 0; i < 4; i++) {
        ctx.save(); ctx.rotate((i * TAU) / 4 + Math.PI / 4); ctx.translate(r * 0.95, 0);
        ctx.beginPath(); ctx.rect(-6, -8, 16, 16);
        ctx.fillStyle = '#090b1f'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = e.color; ctx.stroke();
        ctx.restore();
    }
    ctx.rotate(-t * 0.7);
    trace_polygon(ctx, 4, r * 0.55, 0);
    ctx.lineWidth = 3; ctx.strokeStyle = e.color; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.2 * (1 + Math.sin(t * 6) * 0.12), 0, TAU);
    ctx.fillStyle = flash ? '#ffffff' : (e.phase > 1 ? '#ffffff' : e.color); ctx.fill();
}

function draw_archon(ctx, e, face, flash) {
    const r = e.r, t = e.age;
    trace_polygon(ctx, 4, r * 1.25, Math.PI / 4 + Math.sin(t) * 0.1);
    paint_shape(ctx, e.color, flash, 3.5);
    ctx.globalAlpha = e.alpha * 0.9; ctx.lineWidth = 3; ctx.strokeStyle = e.color;
    for (let i = 0; i < 3; i++) {
        const a0 = t * 1.2 + (i * TAU) / 3;
        ctx.beginPath(); ctx.arc(0, 0, r * 1.6, a0, a0 + 1.2); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, 0, r * 0.5, 0, TAU); ctx.fillStyle = '#090b1f'; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(Math.cos(face) * r * 0.2, Math.sin(face) * r * 0.2, r * 0.2, 0, TAU);
    ctx.fillStyle = flash ? '#ffffff' : (e.phase > 1 ? COLORS.red : '#ffffff'); ctx.fill();
}

function draw_core(ctx, e, flash) {
    const r = e.r, t = e.age;
    const tint = e.phase === 1 ? COLORS.magenta : (e.phase === 2 ? COLORS.yellow : COLORS.red);
    ctx.save(); ctx.rotate(t * 0.3);
    trace_polygon(ctx, 6, r, 0); paint_shape(ctx, tint, flash, 4.5);
    ctx.restore();
    ctx.save(); ctx.rotate(-t * 0.55);
    trace_polygon(ctx, 4, r * 0.72, 0); ctx.globalAlpha = e.alpha * 0.9; ctx.lineWidth = 3; ctx.strokeStyle = tint; ctx.stroke();
    ctx.restore();
    ctx.save(); ctx.rotate(t * 0.9);
    trace_polygon(ctx, 3, r * 0.5, 0); ctx.lineWidth = 3; ctx.strokeStyle = '#ffffff'; ctx.stroke();
    ctx.restore();
    for (let i = 0; i < 6; i++) {
        const a = t * 0.3 + (i * TAU) / 6;
        ctx.beginPath(); ctx.arc(Math.cos(a) * r * 1.12, Math.sin(a) * r * 1.12, 5, 0, TAU);
        ctx.fillStyle = tint; ctx.globalAlpha = e.alpha; ctx.fill();
    }
    ctx.beginPath(); ctx.arc(0, 0, r * 0.2 * (1 + Math.sin(t * 8) * 0.15), 0, TAU);
    ctx.fillStyle = flash ? '#ffffff' : tint; ctx.fill();
}

// ---------- bullets ----------
function render_enemy_bullets(ctx, state) {
    const pool = state.eb;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < pool.count; i++) {
        const b = pool.items[i];
        draw_glow(ctx, BULLET_COLORS[b.kind], b.x, b.y, b.r * 3.4, 0.75);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    for (let i = 0; i < pool.count; i++) {
        const b = pool.items[i];
        if (b.kind === 2) { draw_needle_bullet(ctx, b); continue; }
        ctx.fillStyle = BULLET_COLORS[b.kind];
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.5, 0, TAU); ctx.fill();
    }
}

function draw_needle_bullet(ctx, b) {
    const sp = Math.hypot(b.vx, b.vy) || 1;
    const nx = (b.vx / sp) * 9, ny = (b.vy / sp) * 9;
    ctx.strokeStyle = BULLET_COLORS[2]; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(b.x - nx, b.y - ny); ctx.lineTo(b.x + nx, b.y + ny); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(b.x - nx * 0.6, b.y - ny * 0.6); ctx.lineTo(b.x + nx * 0.6, b.y + ny * 0.6); ctx.stroke();
    ctx.lineCap = 'butt';
}

function render_player_bullets(ctx, state) {
    const pool = state.pb;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 0; i < pool.count; i++) {
        const b = pool.items[i];
        const col = b.crit ? COLORS.yellow : COLORS.cyan;
        draw_glow(ctx, col, b.x, b.y, b.r * 4, 0.7);
        ctx.globalAlpha = 0.9; ctx.strokeStyle = col; ctx.lineWidth = b.r * 1.1;
        ctx.beginPath(); ctx.moveTo(b.x - b.vx * 0.018, b.y - b.vy * 0.018); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.globalAlpha = 1; ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.55, 0, TAU); ctx.fill();
    }
    ctx.lineCap = 'butt';
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
}

// ---------- player ----------
function render_player(ctx, state) {
    const p = state.player;
    if (p.dead) return;
    render_drones(ctx, state);
    const dashing = p.dash_t > 0;
    let alpha = 1;
    if (p.iframes > 0 && !dashing && !state.ending) alpha = Math.floor(fx.time * 22) % 2 === 0 ? 0.35 : 0.95;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.globalCompositeOperation = 'lighter';
    draw_glow(ctx, p.hurt_flash > 0 ? COLORS.red : COLORS.cyan, 0, 0, 40, 0.55 * alpha);
    ctx.globalCompositeOperation = 'source-over';
    if (p.shield_ready) render_player_shield(ctx);
    ctx.globalAlpha = alpha;
    ctx.rotate(dashing ? Math.atan2(p.dash_dy, p.dash_dx) : p.aim);
    if (dashing) ctx.scale(1.45, 0.72);
    ctx.translate(-p.recoil * 2.2, 0);
    ctx.beginPath();
    ctx.moveTo(17, 0); ctx.lineTo(-11, 12); ctx.lineTo(-5, 0); ctx.lineTo(-11, -12); ctx.closePath();
    paint_shape(ctx, p.hurt_flash > 0 ? COLORS.red : COLORS.cyan, false, 2.6);
    ctx.restore();
    ctx.globalAlpha = 1;
    render_player_core(ctx, p);
}

function render_player_core(ctx, p) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(p.x, p.y, 2.6, 0, TAU); ctx.fill();
}

function render_player_shield(ctx) {
    ctx.globalAlpha = 0.5 + 0.2 * Math.sin(fx.time * 6);
    ctx.lineWidth = 2.5; ctx.strokeStyle = COLORS.cyan;
    ctx.beginPath(); ctx.arc(0, 0, 22, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 0.08; ctx.fillStyle = COLORS.cyan; ctx.fill();
}

function render_drones(ctx, state) {
    const p = state.player, n = state.stats.drones;
    for (let i = 0; i < n; i++) {
        get_drone_position(p, i, n, drone_scratch);
        ctx.globalCompositeOperation = 'lighter';
        draw_glow(ctx, COLORS.cyan, drone_scratch.x, drone_scratch.y, 22, 0.6);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.save(); ctx.translate(drone_scratch.x, drone_scratch.y);
        trace_polygon(ctx, 4, 8, p.drone_angle * 3 + i);
        ctx.fillStyle = '#07232a'; ctx.fill(); ctx.lineWidth = 2.2; ctx.strokeStyle = COLORS.cyan; ctx.stroke();
        ctx.restore();
    }
}

function render_nova(ctx, state) {
    const n = state.nova; if (!n) return;
    const k = n.r / n.max;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.9 * (1 - k * 0.7); ctx.strokeStyle = '#bffcff'; ctx.lineWidth = 10 * (1 - k * 0.6);
    ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 0.35 * (1 - k); ctx.strokeStyle = COLORS.cyan; ctx.lineWidth = 34 * (1 - k * 0.5);
    ctx.beginPath(); ctx.arc(n.x, n.y, n.r * 0.97, 0, TAU); ctx.stroke();
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
}

// ---------- particles / rings / floaters ----------
function render_particles(ctx) {
    const pool = fx.particles;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 0; i < pool.count; i++) {
        const p = pool.items[i];
        const a = p.life / p.max;
        if (p.kind === 0) {
            draw_glow(ctx, p.color, p.x, p.y, p.size * (0.6 + a * 0.8), a * 0.9);
        } else {
            ctx.globalAlpha = a; ctx.strokeStyle = p.color; ctx.lineWidth = p.size * (0.4 + a * 0.6);
            ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035); ctx.stroke();
        }
    }
    ctx.lineCap = 'butt';
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
}

function render_rings(ctx) {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < fx.rings.length; i++) {
        const r = fx.rings[i];
        const k = r.t / r.dur, e = ease_out_cubic(k);
        ctx.globalAlpha = (1 - k) * 0.9; ctx.strokeStyle = r.color; ctx.lineWidth = Math.max(0.5, r.width * (1 - k));
        ctx.beginPath(); ctx.arc(r.x, r.y, lerp(r.r0, r.r1, e), 0, TAU); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
}

function render_floaters(ctx) {
    const pool = fx.floaters;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < pool.count; i++) {
        const f = pool.items[i];
        const a = Math.min(1, (f.life / f.max) * 2);
        const pop = 1 + Math.max(0, f.life / f.max - 0.8) * 2.5;
        ctx.globalAlpha = a; ctx.fillStyle = f.color;
        ctx.font = '800 ' + Math.round(f.size * pop) + 'px ' + FONT;
        ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
}

// ---------- screen overlays ----------
function render_screen_effects(ctx, state) {
    ctx.globalAlpha = 1;
    ctx.drawImage(render_cache.vignette, 0, 0, W, H);
    const p = state.player;
    if (state.scene !== 'menu' && p && !p.dead && p.hp <= 1 && state.stats.max_hp > 1) {
        ctx.globalAlpha = 0.35 + 0.3 * Math.sin(fx.time * 5);
        ctx.drawImage(render_cache.vignette_red, 0, 0, W, H);
        ctx.globalAlpha = 1;
    }
    if (fx.flash_alpha > 0.01) {
        ctx.globalAlpha = Math.min(1, fx.flash_alpha); ctx.fillStyle = fx.flash_color;
        ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
    }
}

function render_crosshair(ctx, state) {
    if (state.scene !== 'play' || state.player.dead || !input.mouse.active || input.touch.enabled) return;
    const x = input.mouse.x, y = input.mouse.y, spin = fx.time * 1.5;
    ctx.save(); ctx.translate(x, y);
    ctx.strokeStyle = COLORS.cyan; ctx.globalAlpha = 0.95; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 11, 0, TAU); ctx.stroke();
    ctx.rotate(spin);
    ctx.beginPath();
    for (let i = 0; i < 4; i++) { const a = (i * TAU) / 4; ctx.moveTo(Math.cos(a) * 15, Math.sin(a) * 15); ctx.lineTo(Math.cos(a) * 21, Math.sin(a) * 21); }
    ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 0, 1.8, 0, TAU); ctx.fill();
    ctx.restore();
}

// ---------- banner ----------
function render_banner(ctx, state) {
    const b = state.banner; if (!b) return;
    const fade_in = Math.min(1, b.t / 0.25), fade_out = Math.min(1, (b.dur - b.t) / 0.45);
    const a = Math.min(fade_in, fade_out);
    const slide = (1 - ease_out_cubic(Math.min(1, b.t / 0.4))) * 40;
    if (b.title === 'WARNING') render_warning_stripes(ctx, a);
    ctx.save();
    ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    set_letter_spacing(ctx, '10px');
    ctx.font = '800 66px ' + FONT;
    ctx.fillStyle = b.color; ctx.fillText(b.title, W / 2 + slide, H / 2 - 70);
    ctx.globalAlpha = a * 0.9;
    set_letter_spacing(ctx, '6px');
    ctx.font = '600 24px ' + FONT; ctx.fillStyle = '#e6f3ff';
    ctx.fillText(b.sub, W / 2 - slide, H / 2 - 22);
    set_letter_spacing(ctx, '0px');
    ctx.restore();
}

function render_warning_stripes(ctx, a) {
    ctx.save();
    ctx.globalAlpha = a * 0.5;
    ctx.beginPath(); ctx.rect(0, H / 2 - 150, W, 18); ctx.rect(0, H / 2 + 40, W, 18); ctx.clip();
    ctx.fillStyle = '#ff2d55'; ctx.fillRect(0, H / 2 - 150, W, 210);
    ctx.fillStyle = '#10050a';
    const off = (fx.time * 80) % 60;
    for (let x = -80 + off; x < W + 80; x += 60) {
        ctx.beginPath(); ctx.moveTo(x, H / 2 - 150); ctx.lineTo(x + 30, H / 2 - 150); ctx.lineTo(x + 0, H / 2 + 60); ctx.lineTo(x - 30, H / 2 + 60); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
}

function set_letter_spacing(ctx, value) { if ('letterSpacing' in ctx) ctx.letterSpacing = value; }

// ---------- HUD ----------
function render_hud(ctx, state) {
    ctx.globalAlpha = 1;
    render_hud_top_bar(ctx, state);
    render_hud_health(ctx, state);
    render_hud_wave(ctx, state);
    render_hud_score(ctx, state);
    render_hud_bottom(ctx, state);
    if (state.boss) render_boss_bar(ctx, state);
    if (state.scene === 'play' && state.hint_t > 0 && state.wave.index === 0) render_hint(ctx, state);
}

function draw_text(ctx, text, x, y, size, color, align, weight, spacing) {
    ctx.font = (weight || 700) + ' ' + size + 'px ' + FONT;
    ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
    set_letter_spacing(ctx, spacing || '0px');
    ctx.fillText(text, x, y);
    set_letter_spacing(ctx, '0px');
}

function render_hud_top_bar(ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, ARENA.y);
    grad.addColorStop(0, 'rgba(4,6,16,0.95)'); grad.addColorStop(1, 'rgba(4,6,16,0.55)');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, ARENA.y - 4);
    ctx.fillStyle = 'rgba(56,242,255,0.25)'; ctx.fillRect(0, ARENA.y - 5, W, 1);
}

// phones show the canvas at roughly half size: scale the top HUD up a little
function get_hud_scale() { return input.touch.enabled ? 1.3 : 1; }

function render_hud_health(ctx, state) {
    const p = state.player, max = state.stats.max_hp, k = get_hud_scale();
    for (let i = 0; i < max; i++) {
        const x = 40 + i * 32 * k, y = 34;
        const filled = i < p.hp;
        ctx.save(); ctx.translate(x, y);
        const beat = filled && p.hp <= 1 ? 1 + Math.sin(fx.time * 8) * 0.12 : 1;
        ctx.scale(beat, beat);
        draw_heart_path(ctx, 10 * k);
        if (filled) {
            ctx.fillStyle = p.hurt_flash > 0 ? '#ffffff' : COLORS.red; ctx.fill();
            ctx.lineWidth = 2; ctx.strokeStyle = '#ffb3c1'; ctx.stroke();
        } else {
            ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fill();
            ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,77,109,0.4)'; ctx.stroke();
        }
        ctx.restore();
    }
    if (state.stats.shield_cd > 0) render_hud_shield(ctx, state, 40 + max * 32 * k + 6, 34);
}

function render_hud_shield(ctx, state, x, y) {
    const p = state.player;
    const k = p.shield_ready ? 1 : 1 - clamp(p.shield_t / state.stats.shield_cd, 0, 1);
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(56,242,255,0.2)';
    ctx.beginPath(); ctx.arc(x, y, 10, 0, TAU); ctx.stroke();
    ctx.strokeStyle = p.shield_ready ? COLORS.cyan : '#4d7a88';
    ctx.beginPath(); ctx.arc(x, y, 10, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke();
}

function render_hud_wave(ctx, state) {
    const w = state.wave, k = get_hud_scale();
    const name = WAVES[w.index].name;
    draw_text(ctx, 'WAVE ' + (w.index + 1) + ' / ' + WAVE_COUNT, W / 2, 24, 22 * k, '#e6f3ff', 'center', 800, '4px');
    draw_text(ctx, name, W / 2, 49, 14 * Math.min(k, 1.15), COLORS.cyan, 'center', 600, '3px');
}

function render_hud_score(ctx, state) {
    const rx = W - 30 - (input.touch.enabled ? touch_ui.hud_inset : 0);          // leave room for the on-screen pause button
    const fk = input.touch.enabled ? 1.2 : 1;
    draw_text(ctx, Math.round(state.display_score).toLocaleString('en-US'), rx, 26, 28 * fk, '#ffffff', 'right', 800, '1px');
    if (state.combo >= 2) {
        const mult = get_combo_mult(state);
        draw_text(ctx, 'x' + mult.toFixed(1) + '  COMBO ' + state.combo, rx, 52, 14 * fk, COLORS.yellow, 'right', 700, '2px');
        const k = clamp(state.combo_t / 2.6, 0, 1);
        ctx.fillStyle = 'rgba(255,225,77,0.25)'; ctx.fillRect(rx - 150, 63, 150, 3);
        ctx.fillStyle = COLORS.yellow; ctx.fillRect(rx - 150 * k, 63, 150 * k, 3);
    } else {
        draw_text(ctx, 'SCORE', rx, 52, 12 * fk, 'rgba(160,200,255,0.55)', 'right', 600, '3px');
    }
}

function render_hud_bottom(ctx, state) {
    if (input.touch.enabled) return;                          // the dash / nova buttons show their own cooldown rings
    const p = state.player, s = state.stats;
    const y = 706;
    render_meter(ctx, 28, y, 110, 8, 1 - clamp(p.dash_cd_t / s.dash_cd, 0, 1), COLORS.cyan, 'DASH', p.dash_cd_t <= 0 ? 'READY' : '');
    const ready = p.nova_meter >= 100;
    const flash = ready ? 0.6 + 0.4 * Math.sin(fx.time * 9) : 1;
    ctx.globalAlpha = flash;
    render_meter(ctx, 262, y, 230, 8, p.nova_meter / 100, ready ? '#ffffff' : COLORS.magenta, 'NOVA', ready ? 'READY  [E] / RMB' : Math.floor(p.nova_meter) + '%');
    ctx.globalAlpha = 1;
    render_upgrade_chips(ctx, state);
}

function render_meter(ctx, x, y, w, h, k, color, label, note) {
    draw_text(ctx, label, x, y - 1, 11, 'rgba(180,215,255,0.7)', 'left', 700, '2px');
    const bx = x + 46;
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(bx, y - h / 2, w, h);
    ctx.fillStyle = color; ctx.fillRect(bx, y - h / 2, w * clamp(k, 0, 1), h);
    if (note) draw_text(ctx, note, bx + w + 8, y - 1, 11, color, 'left', 700, '1px');
}

function render_upgrade_chips(ctx, state) {
    let x = W - 28;
    for (let i = UPGRADES.length - 1; i >= 0; i--) {
        const u = UPGRADES[i], n = state.upgrades[u.id];
        if (!n) continue;
        const col = RARITY_COLOR[u.rarity];
        ctx.fillStyle = 'rgba(8,12,30,0.9)'; ctx.fillRect(x - 34, 698, 34, 16);
        ctx.strokeStyle = col; ctx.globalAlpha = 0.8; ctx.lineWidth = 1; ctx.strokeRect(x - 34 + 0.5, 698.5, 33, 15); ctx.globalAlpha = 1;
        draw_text(ctx, UPGRADE_TAGS[u.id] + (n > 1 ? n : ''), x - 17, 706.5, 10, col, 'center', 700, '0px');
        x -= 38;
        if (x < 560) break;
    }
}

function render_boss_bar(ctx, state) {
    const e = state.boss, w = 560, x = (W - w) / 2, y = 84;
    ctx.fillStyle = 'rgba(4,6,16,0.75)'; ctx.fillRect(x - 6, y - 24, w + 12, 40);
    draw_text(ctx, e.def.name + (e.phase > 1 ? '   PHASE ' + e.phase : ''), W / 2, y - 12, 13, e.color, 'center', 800, '5px');
    ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(x, y, w, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(x, y, w * clamp(state.boss_trail / e.max_hp, 0, 1), 8);
    ctx.fillStyle = e.invuln > 0 ? '#ffffff' : e.color; ctx.fillRect(x, y, w * clamp(e.hp / e.max_hp, 0, 1), 8);
    const th = BOSS_PHASE_THRESHOLDS[e.type];
    ctx.fillStyle = 'rgba(0,0,0,0.8)';
    for (let i = 0; i < th.length; i++) ctx.fillRect(x + w * th[i] - 1, y - 2, 2, 12);
}

function render_hint(ctx, state) {
    if (input.touch.enabled) return;                          // touch: the ghost sticks and buttons label themselves
    const a = clamp(state.hint_t / 1.2, 0, 1) * 0.9;
    ctx.globalAlpha = a;
    draw_text(ctx, 'WASD  move      MOUSE  aim + hold to shoot      SPACE  dash (invincible)      E / RIGHT CLICK  nova', W / 2, H - 52, 15, '#cfe8ff', 'center', 600, '1px');
    ctx.globalAlpha = 1;
}
