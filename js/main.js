'use strict';
// ============================================================
// main.js — bootstrap, game loop, scene flow
// ============================================================

let canvas = null;
let ctx = null;
let canvas_scale = 1;
let state = null;
let last_ts = 0;
let menu_ambient_t = 0;

// adaptive render resolution: if frames get slow, drop the canvas pixel density (never raised again within a session)
const perf = { scale: 1, frames: 0, acc: 0, warmup: 90 };

const FIXED_STEP = 1 / 120;

// ---------- boot ----------
function boot_game() {
    canvas = $('game');
    ctx = canvas.getContext('2d', { alpha: false });
    init_input(canvas, handle_focus_lost);
    init_ui({
        on_start: start_run, on_resume: resume_game, on_restart: restart_run, on_menu: go_to_menu,
        on_pick: choose_upgrade, on_reroll: reroll_upgrades, on_repair: choose_repair,
    });
    reset_fx();
    init_touch({ on_portrait: handle_focus_lost });
    state = create_initial_state('normal');
    resize_canvas();
    window.addEventListener('resize', resize_canvas);
    window.addEventListener('orientationchange', () => setTimeout(resize_canvas, 120));
    document.addEventListener('visibilitychange', () => { if (document.hidden) handle_focus_lost(); else resume_audio(); });
    show_menu();
    requestAnimationFrame(game_loop);
}

function resize_canvas() {
    document.body.classList.toggle('compact', window.innerHeight < 560);
    update_orientation();
    const app = $('app');
    const aspect = W / H;
    let css_w = window.innerWidth, css_h = window.innerHeight;
    if (css_w / css_h > aspect) css_w = css_h * aspect; else css_h = css_w / aspect;
    css_w = Math.floor(css_w); css_h = Math.floor(css_h);
    app.style.width = css_w + 'px'; app.style.height = css_h + 'px';
    app.style.setProperty('--u', (css_w / W) + 'px');
    const dpr_cap = input.touch.enabled ? 1.5 : 2;                      // phones: fill-rate is the bottleneck
    const dpr = Math.min(window.devicePixelRatio || 1, dpr_cap) * perf.scale;
    const px_w = clamp(Math.round(css_w * dpr), 640, 2400);
    canvas.width = px_w; canvas.height = Math.round(px_w / aspect);
    canvas_scale = canvas.width / W;
    update_touch_geometry();
}

// ---------- main loop ----------
function game_loop(ts) {
    const real_dt = Math.min(0.05, last_ts ? (ts - last_ts) / 1000 : 0.016);
    last_ts = ts;
    update_touch_ui(state, real_dt);
    update_game(state, real_dt);
    render_frame(ctx, state);
    if (!(state.scene === 'play' && state.hitstop > 0)) clear_pressed();     // keep taps/presses alive through hit-stop frames
    watch_frame_rate(real_dt);
    requestAnimationFrame(game_loop);
}

// average frame time over ~1.5 s of play; below ~40 fps -> shrink the canvas resolution by 20% (floor 0.55)
function watch_frame_rate(real_dt) {
    if (state.scene !== 'play') { perf.frames = 0; perf.acc = 0; return; }
    if (perf.warmup > 0) { perf.warmup--; return; }
    perf.frames++; perf.acc += real_dt;
    if (perf.frames < 90) return;
    const avg = perf.acc / perf.frames;
    perf.frames = 0; perf.acc = 0;
    if (avg > 1 / 40 && perf.scale > 0.56) { perf.scale = Math.max(0.55, perf.scale * 0.8); perf.warmup = 30; resize_canvas(); }
}

function update_game(state, real_dt) {
    handle_global_hotkeys(state);
    switch (state.scene) {
        case 'menu': update_menu_scene(state, real_dt); break;
        case 'play': update_play_scene(state, real_dt); break;
        default: update_frozen_scene(state, real_dt); break;
    }
    set_music_muffled(state.scene === 'paused' || state.scene === 'upgrade');
}

function handle_global_hotkeys(state) {
    input.block_default = state.scene === 'play';
    if (consume_press(['KeyM'])) toggle_mute();
    if (consume_press(['KeyF'])) toggle_fullscreen();
    switch (state.scene) {
        case 'menu': handle_menu_hotkeys(); break;
        case 'upgrade': handle_upgrade_hotkeys(state); break;
        case 'paused': handle_pause_hotkeys(); break;
        case 'end': handle_end_hotkeys(state); break;
    }
}

function handle_menu_hotkeys() {
    const ids = Object.keys(DIFFICULTIES);
    if (consume_press(['Digit1', 'Numpad1'])) select_difficulty(ids[0]);
    if (consume_press(['Digit2', 'Numpad2'])) select_difficulty(ids[1]);
    if (consume_press(['Digit3', 'Numpad3'])) select_difficulty(ids[2]);
    if (consume_press(['Enter', 'NumpadEnter'])) start_run(ui.selected_diff);
}

function handle_upgrade_hotkeys(state) {
    if (consume_press(['Digit1', 'Numpad1'])) pick_offer_slot(state, 0);
    if (consume_press(['Digit2', 'Numpad2'])) pick_offer_slot(state, 1);
    if (consume_press(['Digit3', 'Numpad3'])) pick_offer_slot(state, 2);
    if (consume_press(['Digit4', 'Numpad4', 'KeyH'])) choose_repair();
    if (consume_press(['KeyR'])) reroll_upgrades();
}

function handle_pause_hotkeys() {
    if (consume_press(PAUSE_KEYS)) resume_game();
    if (consume_press(['KeyR'])) restart_run();
    if (consume_press(['KeyQ'])) go_to_menu();
}

function handle_end_hotkeys(state) {
    if (consume_press(['Enter', 'NumpadEnter', 'KeyR'])) restart_run();
    if (consume_press(['Escape', 'KeyQ'])) go_to_menu();
}

function handle_focus_lost() {
    if (state && state.scene === 'play' && !state.ending) pause_game();
}

// ---------- scenes ----------
function update_menu_scene(state, real_dt) {
    update_fx(real_dt);
    menu_ambient_t -= real_dt;
    if (menu_ambient_t <= 0) {
        menu_ambient_t = rand(0.35, 0.9);
        const x = rand(ARENA.x + 60, ARENA.x + ARENA.w - 60), y = rand(ARENA.y + 60, ARENA.y + ARENA.h - 60);
        const col = pick([COLORS.cyan, COLORS.magenta, COLORS.violet]);
        grid_push(fx.grid, x, y, 160, 140);
        fx_ring(x, y, 4, 70, 0.8, col, 2);
        fx_burst(x, y, 8, col, 30, 140, 0.8, 3, 1);
    }
}

function update_frozen_scene(state, real_dt) {
    update_fx(real_dt * 0.4);
}

function update_play_scene(state, real_dt) {
    if (consume_press(PAUSE_KEYS) && !state.ending) { pause_game(); return; }
    update_time_scale(state, real_dt);
    update_ending(state, real_dt);
    update_hud_state(state, real_dt);
    if (state.hitstop > 0) { state.hitstop -= real_dt; update_fx(real_dt * 0.08); check_scene_requests(state); return; }
    const dt = real_dt * state.time_scale;
    update_fx(dt);
    const steps = Math.max(1, Math.ceil(dt / FIXED_STEP));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) update_world_step(state, h);
    check_scene_requests(state);
}

function update_world_step(state, dt) {
    state.time += dt;
    if (!state.ending) state.run_time += dt;
    update_player(state, dt);
    update_wave(state, dt);
    update_spawn_markers(state, dt);
    update_enemies(state, dt);
    update_beams(state, dt);
    update_player_bullets(state, dt);
    update_enemy_bullets(state, dt);
    update_nova(state, dt);
    update_pickups(state, dt);
    check_collisions(state);
    update_combo(state, dt);
    update_death_chain(state, dt);
    sweep_dead_enemies(state);
}

function check_collisions(state) {
    check_player_bullets_vs_enemies(state);
    check_enemy_bullets_vs_player(state);
    check_enemy_contact_vs_player(state);
}

function update_hud_state(state, real_dt) {
    if (state.hint_t > 0) state.hint_t -= real_dt;
    update_banner(state, real_dt);
    if (state.boss) state.boss_trail = Math.max(state.boss.hp, state.boss_trail - state.boss.max_hp * 0.22 * real_dt);
}

function update_ending(state, real_dt) {
    const en = state.ending; if (!en) return;
    en.t += real_dt;
    if (en.kind === 'won' && !en.sound && en.t > 1.3) { en.sound = true; sfx('victory'); }
    const limit = en.kind === 'won' ? 4.2 : 2.1;
    if (en.t >= limit && !state.request_end) state.request_end = en.kind;
}

function check_scene_requests(state) {
    if (state.request_end) { const kind = state.request_end; state.request_end = null; finish_run(state, kind === 'won'); return; }
    if (state.request_upgrade) { state.request_upgrade = false; open_upgrade_screen(state); }
}

// ---------- scene transitions ----------
function start_run(diff_id) {
    init_audio(); resume_audio(); start_music();
    if (input.touch.enabled) request_touch_fullscreen();
    reset_fx();
    state = create_initial_state(diff_id);
    state.scene = 'play';
    input.mouse.down = false; clear_pressed();
    start_wave(state, 0);
    hide_all_screens();
    sfx('ui');
}

function restart_run() { start_run(state.diff.id); }

function go_to_menu() {
    state = create_initial_state(ui.selected_diff);
    reset_fx();
    set_audio_music_target(0);
    show_menu();
}

function pause_game() {
    if (state.scene !== 'play') return;
    state.scene = 'paused';
    input.mouse.down = false;
    show_pause();
}

function resume_game() {
    if (state.scene !== 'paused') return;
    state.scene = 'play';
    clear_pressed();
    hide_all_screens();
}

function open_upgrade_screen(state) {
    state.scene = 'upgrade';
    state.offer = roll_upgrade_offer(state);
    input.mouse.down = false;
    set_audio_music_target(0);
    show_upgrade_screen(state);
    sfx('card');
}

function pick_offer_slot(state, slot) {
    if (state.offer[slot]) choose_upgrade(state.offer[slot]);
}

function choose_upgrade(id) {
    if (state.scene !== 'upgrade') return;
    apply_upgrade_pick(state, id);
    sfx('card');
    begin_next_wave(state);
}

function choose_repair() {
    if (state.scene !== 'upgrade') return;
    if (!heal_player(state, 2)) state.player.nova_meter = Math.min(100, state.player.nova_meter + 50);
    sfx('pickup');
    begin_next_wave(state);
}

function reroll_upgrades() {
    if (state.scene !== 'upgrade' || state.rerolls <= 0) return;
    state.rerolls--;
    const previous = state.offer.slice();
    state.offer = roll_upgrade_offer(state, previous);
    render_upgrade_cards(state);
    render_upgrade_actions(state);
    sfx('ui');
}

function begin_next_wave(state) {
    state.scene = 'play';
    state.player.iframes = Math.max(state.player.iframes, 1.0);
    state.player.dash_cd_t = 0;
    clear_pressed();
    hide_all_screens();
    start_wave(state, state.wave.index + 1);
}

function finish_run(state, won) {
    state.scene = 'end';
    const record_info = save_run_record(state, won);
    show_end_screen(state, won, record_info);
    set_audio_music_target(0);
}

// ---------- test hooks (used by the headless test; harmless in normal play) ----------
window.NB = {
    get_state: () => state,
    step: (dt) => { update_game(state, dt); },
    start: start_run,
};

window.addEventListener('DOMContentLoaded', boot_game);
