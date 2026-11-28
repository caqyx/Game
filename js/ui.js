'use strict';
// ============================================================
// ui.js — DOM screens: menu, upgrade cards, pause, end, settings, records
// ============================================================

const RECORDS_KEY = 'neon_breach_records_v1';
const SETTINGS_KEY = 'neon_breach_settings_v1';
const DIFF_ACCENT = { normal: '#38f2ff', hard: '#ffe14d', nightmare: '#ff4d6d' };

const ui = { handlers: null, selected_diff: 'normal', records: {}, settings: { volume: 70, muted: false, shake: true, flash: true } };

function $(id) { return document.getElementById(id); }

function init_ui(handlers) {
    ui.handlers = handlers;
    load_settings();
    load_records();
    build_difficulty_buttons();
    bind_menu_buttons();
    bind_settings_controls();
    apply_settings();
    update_records_view();
    $('btn-full').classList.toggle('unsupported', !can_use_fullscreen());     // iPhone Safari has no fullscreen API
}

// ---------- persistence (localStorage may be unavailable: always guard) ----------
function load_settings() {
    try { const raw = localStorage.getItem(SETTINGS_KEY); if (raw) Object.assign(ui.settings, JSON.parse(raw)); } catch (err) { /* ignore */ }
}
function save_settings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(ui.settings)); } catch (err) { /* ignore */ }
}
function load_records() {
    try { const raw = localStorage.getItem(RECORDS_KEY); ui.records = raw ? JSON.parse(raw) : {}; } catch (err) { ui.records = {}; }
}
function save_records() {
    try { localStorage.setItem(RECORDS_KEY, JSON.stringify(ui.records)); } catch (err) { /* ignore */ }
}

// ---------- menu ----------
function build_difficulty_buttons() {
    const row = $('diff-row');
    row.innerHTML = '';
    Object.keys(DIFFICULTIES).forEach((id, i) => {
        const d = DIFFICULTIES[id];
        const b = document.createElement('button');
        b.className = 'diff-btn'; b.dataset.diff = id; b.style.setProperty('--accent', DIFF_ACCENT[id]);
        b.textContent = d.label;
        b.addEventListener('click', () => { select_difficulty(id); sfx('ui'); b.blur(); });
        b.addEventListener('mouseenter', () => sfx('ui_hover'));
        row.appendChild(b);
    });
    select_difficulty(ui.selected_diff);
}

function select_difficulty(id) {
    ui.selected_diff = id;
    document.querySelectorAll('.diff-btn').forEach(b => b.classList.toggle('active', b.dataset.diff === id));
    $('diff-blurb').textContent = DIFFICULTIES[id].blurb;
}

function bind_menu_buttons() {
    $('btn-start').addEventListener('click', () => { $('btn-start').blur(); ui.handlers.on_start(ui.selected_diff); });
    $('btn-reroll').addEventListener('click', () => { $('btn-reroll').blur(); ui.handlers.on_reroll(); });
    $('btn-repair').addEventListener('click', () => { $('btn-repair').blur(); ui.handlers.on_repair(); });
    $('btn-resume').addEventListener('click', () => ui.handlers.on_resume());
    $('btn-restart').addEventListener('click', () => ui.handlers.on_restart());
    $('btn-quit').addEventListener('click', () => ui.handlers.on_menu());
    $('btn-again').addEventListener('click', () => ui.handlers.on_restart());
    $('btn-menu').addEventListener('click', () => ui.handlers.on_menu());
    $('btn-harder').addEventListener('click', () => ui.handlers.on_start(ui.harder_diff || 'hard'));
}

function update_records_view() {
    const parts = [];
    Object.keys(DIFFICULTIES).forEach(id => {
        const r = ui.records[id];
        if (!r || !r.runs) return;
        let line = DIFFICULTIES[id].label + ' &nbsp;·&nbsp; best score <b>' + r.best_score.toLocaleString('en-US') + '</b>';
        if (r.wins) line += ' &nbsp;·&nbsp; wins <b>' + r.wins + '</b> &nbsp;·&nbsp; fastest <b>' + format_time(r.best_time) + '</b>';
        else line += ' &nbsp;·&nbsp; best wave <b>' + r.best_wave + '</b>';
        parts.push(line);
    });
    $('records').innerHTML = parts.length ? parts.join('<br>') : 'No runs yet. Good luck.';
}

// ---------- screens ----------
const SCREEN_IDS = ['screen-menu', 'screen-upgrade', 'screen-pause', 'screen-end'];

function show_screen(id) {
    SCREEN_IDS.forEach(s => $(s).classList.toggle('hidden', s !== id));
    $('settings').classList.toggle('in-game', id === null);
    $('game').classList.toggle('playing', id === null);
}

function hide_all_screens() { show_screen(null); }
function show_menu() { update_records_view(); show_screen('screen-menu'); }
function show_pause() { show_screen('screen-pause'); }

// ---------- upgrade picker ----------
function show_upgrade_screen(state) {
    show_screen('screen-upgrade');
    $('upgrade-title').textContent = 'WAVE ' + (state.wave.index + 1) + ' CLEARED';
    const boss = is_boss_wave(state.wave.index);
    $('upgrade-sub').textContent = boss ? 'BOSS DEFEATED  ·  CHOOSE YOUR REWARD' : 'CHOOSE AN UPGRADE';
    render_upgrade_cards(state);
    render_upgrade_actions(state);
    render_build_chips(state);
}

function render_upgrade_cards(state) {
    const box = $('cards');
    box.innerHTML = '';
    state.offer.forEach((id, i) => {
        const u = get_upgrade_def(id);
        const lvl = get_upgrade_count(state, id);
        const card = document.createElement('button');
        card.className = 'card ' + u.rarity;
        card.style.setProperty('--accent', RARITY_COLOR[u.rarity]);
        card.innerHTML =
            '<span class="key">' + (i + 1) + '</span>' +
            '<svg viewBox="0 0 24 24">' + UPGRADE_ICONS[id] + '</svg>' +
            '<span class="rarity">' + u.rarity.toUpperCase() + '</span>' +
            '<h3>' + u.name + '</h3>' +
            '<p class="desc">' + u.desc + '</p>' +
            '<span class="level">' + (lvl > 0 ? 'LV ' + lvl + ' → ' + (lvl + 1) : 'NEW') + (u.max > 1 ? '  /  MAX ' + u.max : '') + '</span>';
        card.addEventListener('click', () => ui.handlers.on_pick(id));
        card.addEventListener('mouseenter', () => sfx('ui_hover'));
        box.appendChild(card);
    });
}

function render_upgrade_actions(state) {
    const reroll = $('btn-reroll');
    $('reroll-count').textContent = '(' + state.rerolls + ' left)';
    reroll.disabled = state.rerolls <= 0;
    $('btn-repair').disabled = false;
    $('btn-repair').firstChild.textContent = state.player.hp >= state.stats.max_hp ? 'REPAIR: +NOVA ' : 'REPAIR +2 HP ';
}

function render_build_chips(state) {
    const row = $('build-row');
    row.innerHTML = '';
    UPGRADES.forEach(u => {
        const n = state.upgrades[u.id];
        if (!n) return;
        const chip = document.createElement('span');
        chip.className = 'chip'; chip.style.setProperty('--accent', RARITY_COLOR[u.rarity]);
        chip.textContent = u.name.toUpperCase() + (n > 1 ? ' ×' + n : '');
        row.appendChild(chip);
    });
}

// ---------- end screen ----------
function compute_rank(state, won) {
    if (!won) return 'D';
    const hits = state.damage_taken;
    if (hits <= 1) return 'S';
    if (hits <= 5) return 'A';
    if (hits <= 10) return 'B';
    return 'C';
}

function show_end_screen(state, won, record_info) {
    show_screen('screen-end');
    $('screen-end').firstElementChild.className = 'end ' + (won ? 'win' : 'lose');
    $('end-title').textContent = won ? 'BREACH SEALED' : 'SYSTEM FAILURE';
    $('end-sub').textContent = won ? DIFFICULTIES[state.diff.id].label + ' CLEARED' : 'DESTROYED ON WAVE ' + (state.wave.index + 1) + ' / ' + WAVE_COUNT;
    const rank = compute_rank(state, won);
    const rank_el = $('end-rank'); rank_el.textContent = rank; rank_el.className = 'rank ' + rank;
    const acc = state.shots_fired > 0 ? Math.round((state.shots_hit / state.shots_fired) * 100) : 0;
    $('end-stats').innerHTML = [
        ['TIME', format_time(state.run_time)], ['SCORE', state.score.toLocaleString('en-US')], ['KILLS', state.kills],
        ['ACCURACY', acc + '%'], ['HITS TAKEN', state.damage_taken], ['GRAZES', state.grazes],
    ].map(kv => '<span class="k">' + kv[0] + '</span><span class="v">' + kv[1] + '</span>').join('');
    $('end-record').textContent = record_info;
    ui.harder_diff = state.diff.id === 'normal' ? 'hard' : 'nightmare';
    const show_harder = won && state.diff.id !== 'nightmare';
    $('btn-harder').classList.toggle('hidden', !show_harder);
    if (show_harder) $('btn-harder').textContent = 'TRY ' + DIFFICULTIES[ui.harder_diff].label;
}

// returns a short message about new records
function save_run_record(state, won) {
    const id = state.diff.id;
    const r = ui.records[id] || { runs: 0, wins: 0, best_score: 0, best_time: 0, best_wave: 0 };
    r.runs++;
    const messages = [];
    if (state.score > r.best_score) { if (r.runs > 1) messages.push('NEW BEST SCORE'); r.best_score = state.score; }
    r.best_wave = Math.max(r.best_wave, won ? WAVE_COUNT : state.wave.index + 1);
    if (won) {
        r.wins++;
        if (!r.best_time || state.run_time < r.best_time) { if (r.wins > 1) messages.push('NEW FASTEST TIME'); r.best_time = state.run_time; }
    }
    ui.records[id] = r;
    save_records();
    return messages.join('  ·  ');
}

// ---------- settings ----------
function bind_settings_controls() {
    $('vol').addEventListener('input', e => { ui.settings.volume = +e.target.value; apply_settings(); save_settings(); });
    $('btn-mute').addEventListener('click', () => { toggle_mute(); $('btn-mute').blur(); });
    $('chk-shake').addEventListener('change', e => { ui.settings.shake = e.target.checked; apply_settings(); save_settings(); });
    $('chk-flash').addEventListener('change', e => { ui.settings.flash = e.target.checked; apply_settings(); save_settings(); });
    $('btn-full').addEventListener('click', () => { toggle_fullscreen(); $('btn-full').blur(); });
}

function toggle_mute() {
    ui.settings.muted = !ui.settings.muted;
    apply_settings(); save_settings();
}

function toggle_fullscreen() {
    try {
        const el = document.documentElement;
        if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        else (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
    } catch (err) { /* ignore */ }
}

function apply_settings() {
    const s = ui.settings;
    $('vol').value = s.volume;
    $('btn-mute').textContent = s.muted ? 'SOUND OFF' : 'SOUND ON';
    $('chk-shake').checked = s.shake; $('chk-flash').checked = s.flash;
    set_audio_volume(s.volume / 100); set_audio_muted(s.muted);
    fx.settings.shake = s.shake ? 1 : 0.15;
    fx.settings.flash = s.flash ? 1 : 0.15;
}
