'use strict';
// ============================================================
// touch.js — on-screen controls for phones and tablets
//   left half  : floating move stick (analog)
//   right half : floating aim stick, fires while pushed
//   buttons    : dash (both sides), nova, pause
// Also: touch/mouse mode switching, orientation guard, fullscreen
// Output goes into input.touch (input.js); this file only owns DOM + pointers.
// ============================================================

const touch_ui = {
    root: null,
    move: { id: -1, ox: 0, oy: 0, x: 0, y: 0, el: null, knob: null, ghost_x: 0.2 },
    aim: { id: -1, ox: 0, oy: 0, x: 0, y: 0, el: null, knob: null, ghost_x: 0.8 },
    radius: 56,
    portrait: false,
    fullscreen_tried: false,
    hud_inset: 0,
    fill_cache: {},
    handlers: null,
};

// ---------- setup ----------
function init_touch(handlers) {
    touch_ui.handlers = handlers;
    touch_ui.root = $('touch-ui');
    touch_ui.move.el = $('stick-move');
    touch_ui.aim.el = $('stick-aim');
    touch_ui.move.knob = touch_ui.move.el.querySelector('.knob');
    touch_ui.aim.knob = touch_ui.aim.el.querySelector('.knob');
    bind_touch_zone_events();
    bind_touch_button_events();
    bind_touch_mode_switch();
    update_touch_geometry();
    set_touch_mode(detect_touch_device());
}

function detect_touch_device() {
    try { return window.matchMedia('(pointer: coarse)').matches; } catch (err) { return 'ontouchstart' in window; }
}

function set_touch_mode(on) {
    if (input.touch.enabled === on && document.body.classList.contains('touch') === on) return;
    input.touch.enabled = on;
    document.body.classList.toggle('touch', on);
    release_all_touch_inputs();
    fx.settings.density = on ? 0.7 : 1;
    update_ios_tip();
    if (typeof resize_canvas === 'function' && canvas) resize_canvas();
}

function bind_touch_mode_switch() {
    // whatever the player touches or clicks decides the control scheme (handles touch laptops and tablets with a mouse)
    window.addEventListener('pointerdown', e => {
        if (e.pointerType === 'mouse') { if (input.touch.enabled) set_touch_mode(false); }
        else { if (!input.touch.enabled) set_touch_mode(true); resume_audio(); }
    }, true);
    document.addEventListener('gesturestart', e => e.preventDefault());      // iOS pinch zoom
    document.addEventListener('contextmenu', e => { if (input.touch.enabled) e.preventDefault(); });
}

// ---------- geometry ----------
function update_touch_geometry() {
    const base = Math.min(window.innerWidth, window.innerHeight);
    touch_ui.radius = clamp(base * 0.13, 42, 68);
    touch_ui.root.style.setProperty('--sr', (touch_ui.radius * 2) + 'px');
    place_ghost_sticks();
    update_hud_inset();
}

// pause button sits at the window's top-right; on screens without side bars it overlaps the canvas, so the score moves left
function update_hud_inset() {
    const app = $('app').getBoundingClientRect();
    const button_left = window.innerWidth - 8 - 44 - 10;
    const overlap_px = Math.max(0, app.right - button_left);
    touch_ui.hud_inset = app.width > 0 ? overlap_px * (W / app.width) : 0;
}

function place_ghost_sticks() {
    place_ghost_stick(touch_ui.move);
    place_ghost_stick(touch_ui.aim);
}

function place_ghost_stick(stick) {
    if (stick.id !== -1) return;                                  // a finger is driving this stick right now
    set_stick_origin(stick, window.innerWidth * stick.ghost_x, window.innerHeight * 0.66, 0, 0);
}

// ---------- zone pointers (sticks) ----------
function bind_touch_zone_events() {
    const root = touch_ui.root;
    root.addEventListener('pointerdown', handle_touch_down);
    root.addEventListener('pointermove', handle_touch_move);
    root.addEventListener('pointerup', handle_touch_up);
    root.addEventListener('pointercancel', handle_touch_up);
    root.addEventListener('lostpointercapture', handle_touch_up);
}

function handle_touch_down(e) {
    if (e.pointerType === 'mouse') return;
    e.preventDefault();
    const stick = e.clientX < window.innerWidth * 0.5 ? touch_ui.move : touch_ui.aim;
    if (stick.id !== -1) return;                                  // one finger per stick
    stick.id = e.pointerId;
    stick.x = e.clientX; stick.y = e.clientY;
    set_stick_origin(stick, e.clientX, e.clientY, 0, 0);
    try { touch_ui.root.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    stick.el.classList.add('show');
    write_stick_output(stick);
}

function handle_touch_move(e) {
    const stick = find_stick_by_pointer(e.pointerId);
    if (!stick) return;
    e.preventDefault();
    stick.x = e.clientX; stick.y = e.clientY;
    follow_stick_thumb(stick);
    write_stick_output(stick);
}

function handle_touch_up(e) {
    const stick = find_stick_by_pointer(e.pointerId);
    if (stick) release_stick(stick);
}

function find_stick_by_pointer(id) {
    if (touch_ui.move.id === id) return touch_ui.move;
    if (touch_ui.aim.id === id) return touch_ui.aim;
    return null;
}

// base slides along with the thumb once it is dragged past the rim, so a sloppy thumb never "falls off" the stick
function follow_stick_thumb(stick) {
    const dx = stick.x - stick.ox, dy = stick.y - stick.oy, d = Math.hypot(dx, dy), r = touch_ui.radius;
    if (d > r) { stick.ox += dx / d * (d - r); stick.oy += dy / d * (d - r); }
    const kx = stick.x - stick.ox, ky = stick.y - stick.oy, kd = Math.hypot(kx, ky);
    const s = kd > r ? r / kd : 1;
    set_stick_origin(stick, stick.ox, stick.oy, kx * s, ky * s);
}

function set_stick_origin(stick, ox, oy, knob_x, knob_y) {
    stick.ox = ox; stick.oy = oy;
    stick.el.style.transform = 'translate(' + ox.toFixed(1) + 'px,' + oy.toFixed(1) + 'px)';
    stick.knob.style.transform = 'translate(' + knob_x.toFixed(1) + 'px,' + knob_y.toFixed(1) + 'px)';
}

function write_stick_output(stick) {
    const dx = stick.x - stick.ox, dy = stick.y - stick.oy, d = Math.hypot(dx, dy), k = d / touch_ui.radius;
    if (stick === touch_ui.move) {
        const mag = clamp((k - TOUCH_MOVE_DEAD) / (TOUCH_MOVE_FULL - TOUCH_MOVE_DEAD), 0, 1);
        const t = input.touch.move;
        t.active = true; t.x = d > 0 ? dx / d * mag : 0; t.y = d > 0 ? dy / d * mag : 0;
    } else {
        const t = input.touch.aim;
        t.active = true; t.firing = k >= TOUCH_AIM_FIRE;
        if (k > 0.12) t.angle = Math.atan2(dy, dx);
    }
}

function release_stick(stick) {
    if (stick === touch_ui.move) {
        const t = input.touch.move, lm = input.touch.last_move;
        if (t.active && (t.x !== 0 || t.y !== 0)) { lm.x = t.x; lm.y = t.y; lm.age = 0; }
        t.active = false; t.x = 0; t.y = 0;
    } else {
        const t = input.touch.aim;
        t.active = false; t.firing = false;
    }
    if (stick.id !== -1) { try { touch_ui.root.releasePointerCapture(stick.id); } catch (err) { /* ignore */ } }
    stick.id = -1;
    stick.el.classList.remove('show');
    place_ghost_stick(stick);
}

function release_all_touch_inputs() {
    if (!touch_ui.root) return;
    release_stick(touch_ui.move);
    release_stick(touch_ui.aim);
    input.touch.last_move.age = 99;
    document.querySelectorAll('.tbtn.down').forEach(b => b.classList.remove('down'));
}

// ---------- buttons ----------
function bind_touch_button_events() {
    bind_touch_button('tb-dash', () => { input.pressed.Space = true; });
    bind_touch_button('tb-dash-l', () => { input.pressed.Space = true; });
    bind_touch_button('tb-nova', () => { input.pressed.KeyE = true; });
    bind_touch_button('tb-pause', () => { input.pressed.KeyP = true; });
}

function bind_touch_button(id, on_press) {
    const el = $(id);
    const lift = () => el.classList.remove('down');
    el.addEventListener('pointerdown', e => {
        e.preventDefault(); e.stopPropagation();
        el.classList.add('down');
        on_press();
    });
    el.addEventListener('pointerup', lift);
    el.addEventListener('pointercancel', lift);
    el.addEventListener('pointerleave', lift);
}

function update_touch_buttons(state) {
    const p = state.player, s = state.stats;
    const dash_k = s.dash_cd > 0 ? 1 - clamp(p.dash_cd_t / s.dash_cd, 0, 1) : 1;
    const nova_k = clamp(p.nova_meter / 100, 0, 1);
    set_button_fill('tb-dash', dash_k);
    set_button_fill('tb-dash-l', dash_k);
    set_button_fill('tb-nova', nova_k);
}

function set_button_fill(id, k) {
    const pct = Math.round(k * 100);
    if (touch_ui.fill_cache[id] === pct) return;
    touch_ui.fill_cache[id] = pct;
    const el = $(id);
    el.style.setProperty('--p', pct);
    el.classList.toggle('ready', pct >= 100);
}

// ---------- per-frame ----------
function update_touch_ui(state, real_dt) {
    const lm = input.touch.last_move;
    lm.age += real_dt;
    const active = input.touch.enabled && state.scene === 'play' && !touch_ui.portrait;
    if (!active && !touch_ui.root.classList.contains('hidden')) release_all_touch_inputs();
    touch_ui.root.classList.toggle('hidden', !active);
    if (!active) return;
    update_touch_buttons(state);
    const ghost = state.hint_t > 0 && state.wave.index === 0;
    touch_ui.move.el.classList.toggle('ghost', ghost && touch_ui.move.id === -1);
    touch_ui.aim.el.classList.toggle('ghost', ghost && touch_ui.aim.id === -1);
}

// ---------- orientation / fullscreen / platform tips ----------
function update_orientation() {
    const portrait = input.touch.enabled && window.innerHeight > window.innerWidth * 1.05;
    if (portrait === touch_ui.portrait) return;
    touch_ui.portrait = portrait;
    document.body.classList.toggle('portrait', portrait);
    if (portrait && touch_ui.handlers) touch_ui.handlers.on_portrait();      // never let a run keep going behind the rotate screen
}

function request_touch_fullscreen() {
    if (touch_ui.fullscreen_tried) return;
    touch_ui.fullscreen_tried = true;
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    const lock = () => { try { const o = screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => {}); } catch (err) { /* ignore */ } };
    try {
        if (req && !document.fullscreenElement) {
            const result = req.call(el);
            if (result && result.then) result.then(lock).catch(() => {}); else lock();
        } else lock();
    } catch (err) { /* ignore */ }
}

function can_use_fullscreen() {
    const el = document.documentElement;
    return !!(el.requestFullscreen || el.webkitRequestFullscreen);
}

function is_ios_browser_tab() {
    const ua = navigator.userAgent || '';
    const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return ios && !navigator.standalone;
}

function update_ios_tip() {
    const tip = $('ios-tip');
    if (tip) tip.classList.toggle('hidden', !(input.touch.enabled && is_ios_browser_tab()));
}
