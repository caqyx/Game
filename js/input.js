'use strict';
// ============================================================
// input.js — keyboard + mouse state, edge-triggered presses
// ============================================================

const MOVE_KEYS = {
    left: ['KeyA', 'ArrowLeft'],
    right: ['KeyD', 'ArrowRight'],
    up: ['KeyW', 'ArrowUp'],
    down: ['KeyS', 'ArrowDown'],
};
const DASH_KEYS = ['Space', 'ShiftLeft', 'ShiftRight'];
const NOVA_KEYS = ['KeyE', 'KeyQ', 'MouseRight'];
const PAUSE_KEYS = ['Escape', 'KeyP'];

const input = {
    keys: {},
    pressed: {},
    mouse: { x: W / 2, y: H / 2, down: false, active: false },
    axis: { x: 0, y: 0 },
    // on-screen controls (written by touch.js): analog move stick, aim stick, dash direction latch
    touch: {
        enabled: false,
        move: { active: false, x: 0, y: 0 },
        aim: { active: false, firing: false, angle: -Math.PI / 2 },
        last_move: { x: 0, y: 0, age: 99 },
    },
    canvas: null,
    block_default: false,
    on_blur: null,
};

function init_input(canvas, on_blur) {
    input.canvas = canvas;
    input.on_blur = on_blur;
    window.addEventListener('keydown', handle_key_down);
    window.addEventListener('keyup', handle_key_up);
    canvas.addEventListener('mousemove', handle_mouse_move);
    canvas.addEventListener('mousedown', handle_mouse_down);
    window.addEventListener('mouseup', handle_mouse_up);
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('mouseenter', () => { input.mouse.active = true; });
    canvas.addEventListener('mouseleave', () => { input.mouse.active = false; });
    window.addEventListener('blur', handle_window_blur);
}

function handle_key_down(e) {
    if (input.touch.enabled && e.code) set_touch_mode(false);      // a real keyboard was used: back to desktop controls
    if (input.block_default && (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Tab')) e.preventDefault();
    if (e.repeat) return;
    input.keys[e.code] = true;
    input.pressed[e.code] = true;
}

function handle_key_up(e) { input.keys[e.code] = false; }

function update_mouse_position(e) {
    const rect = input.canvas.getBoundingClientRect();
    input.mouse.x = (e.clientX - rect.left) * (W / rect.width);
    input.mouse.y = (e.clientY - rect.top) * (H / rect.height);
    input.mouse.active = true;
}

function handle_mouse_move(e) { update_mouse_position(e); }

function handle_mouse_down(e) {
    update_mouse_position(e);
    if (e.button === 0) { input.mouse.down = true; input.pressed.MouseLeft = true; }
    if (e.button === 2) { input.pressed.MouseRight = true; }
}

function handle_mouse_up(e) { if (e.button === 0) input.mouse.down = false; }

function handle_window_blur() {
    input.keys = {};
    input.mouse.down = false;
    if (input.on_blur) input.on_blur();
}

function is_any_key_down(codes) {
    for (let i = 0; i < codes.length; i++) if (input.keys[codes[i]]) return true;
    return false;
}

// returns true once per press, then resets
function consume_press(codes) {
    let hit = false;
    for (let i = 0; i < codes.length; i++) {
        if (input.pressed[codes[i]]) { input.pressed[codes[i]] = false; hit = true; }
    }
    return hit;
}

function read_move_axis() {
    const ax = input.axis;
    ax.x = (is_any_key_down(MOVE_KEYS.right) ? 1 : 0) - (is_any_key_down(MOVE_KEYS.left) ? 1 : 0);
    ax.y = (is_any_key_down(MOVE_KEYS.down) ? 1 : 0) - (is_any_key_down(MOVE_KEYS.up) ? 1 : 0);
    if (ax.x !== 0 && ax.y !== 0) { ax.x *= Math.SQRT1_2; ax.y *= Math.SQRT1_2; }
    const mv = input.touch.move;
    if (input.touch.enabled && mv.active) { ax.x = mv.x; ax.y = mv.y; }      // analog: magnitude is already <= 1
    return ax;
}

// dash direction: current move axis, else the direction the left thumb had just before lifting (to tap a dash button)
function read_dash_axis() {
    const ax = read_move_axis();
    const lm = input.touch.last_move;
    if (ax.x === 0 && ax.y === 0 && input.touch.enabled && lm.age < TOUCH_DASH_LATCH) { ax.x = lm.x; ax.y = lm.y; }
    return ax;
}

function is_firing() { return input.touch.enabled ? input.touch.aim.firing : input.mouse.down; }

function clear_pressed() {
    for (const k in input.pressed) input.pressed[k] = false;
}
