'use strict';
// ============================================================
// audio.js — fully synthesized SFX + adaptive procedural music
// (no asset files; WebAudio only)
// ============================================================

const audio = {
    ctx: null, master: null, sfx_bus: null, music_bus: null, music_filter: null, noise_buf: null,
    volume: 0.7, muted: false, last_play: {}, muffled: false,
};

const music = {
    running: false, step: 0, next_time: 0, timer: null, bpm: 126,
    intensity: 0,      // 0 = ambient, 1..3 = increasingly busy
    last_kick: -10,
};

const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];   // Am F C G
const BASS_ROOTS = [33, 29, 36, 31];
const BASS_PATTERN = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0];

function midi_to_freq(n) { return 440 * Math.pow(2, (n - 69) / 12); }

// ---------- setup ----------
function init_audio() {
    if (audio.ctx) return;
    try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ctx = new AC();
        const master = ctx.createGain();
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
        master.connect(comp); comp.connect(ctx.destination);
        const sfx_bus = ctx.createGain(); sfx_bus.gain.value = 0.9; sfx_bus.connect(master);
        const music_filter = ctx.createBiquadFilter(); music_filter.type = 'lowpass'; music_filter.frequency.value = 18000;
        const music_bus = ctx.createGain(); music_bus.gain.value = 0.42;
        music_bus.connect(music_filter); music_filter.connect(master);
        audio.ctx = ctx; audio.master = master; audio.sfx_bus = sfx_bus; audio.music_bus = music_bus; audio.music_filter = music_filter;
        audio.noise_buf = create_noise_buffer(ctx);
        apply_master_volume();
    } catch (err) { audio.ctx = null; }
}

function create_noise_buffer(ctx) {
    const buf = ctx.createBuffer(1, ctx.sampleRate * 1.2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
}

function resume_audio() { if (audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume(); }
function apply_master_volume() { if (audio.master) audio.master.gain.value = audio.muted ? 0 : audio.volume * 0.55; }
function set_audio_volume(v) { audio.volume = clamp(v, 0, 1); apply_master_volume(); }
function set_audio_muted(m) { audio.muted = m; apply_master_volume(); }

function set_music_muffled(on) {
    if (!audio.ctx || audio.muffled === on) return;
    audio.muffled = on;
    audio.music_filter.frequency.setTargetAtTime(on ? 420 : 18000, audio.ctx.currentTime, 0.08);
}

// ---------- primitives ----------
function play_tone(f0, f1, dur, type, vol, delay, bus) {
    const ctx = audio.ctx; if (!ctx) return;
    const t = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(bus || audio.sfx_bus);
    osc.start(t); osc.stop(t + dur + 0.02);
}

function play_noise(dur, vol, filter_type, f0, f1, delay, bus) {
    const ctx = audio.ctx; if (!ctx) return;
    const t = ctx.currentTime + (delay || 0);
    const src = ctx.createBufferSource(); src.buffer = audio.noise_buf;
    const flt = ctx.createBiquadFilter(); flt.type = filter_type;
    flt.frequency.setValueAtTime(f0, t); if (f1 !== f0) flt.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt); flt.connect(g); g.connect(bus || audio.sfx_bus);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
}

function sfx_throttled(name, min_gap) {
    const now = performance.now();
    if (audio.last_play[name] && now - audio.last_play[name] < min_gap) return false;
    audio.last_play[name] = now;
    return true;
}

// ---------- named sound effects ----------
function sfx(name) {
    if (!audio.ctx || audio.muted) return;
    switch (name) {
        case 'shoot':
            if (!sfx_throttled(name, 45)) return;
            play_tone(rand(780, 900), 300, 0.07, 'square', 0.035); break;
        case 'hit':
            if (!sfx_throttled(name, 35)) return;
            play_tone(rand(200, 260), 110, 0.05, 'square', 0.04); break;
        case 'crit':
            if (!sfx_throttled(name, 50)) return;
            play_tone(1100, 1700, 0.08, 'triangle', 0.07); break;
        case 'kill':
            if (!sfx_throttled(name, 30)) return;
            play_noise(0.16, 0.16, 'lowpass', 2600, 300); play_tone(180, 50, 0.16, 'sawtooth', 0.07); break;
        case 'kill_big':
            play_noise(0.7, 0.4, 'lowpass', 3000, 120); play_tone(110, 28, 0.6, 'sawtooth', 0.22); break;
        case 'boss_die':
            play_noise(1.1, 0.5, 'lowpass', 4000, 100); play_tone(90, 22, 1.0, 'sawtooth', 0.3);
            play_tone(300, 40, 0.9, 'square', 0.12, 0.08); break;
        case 'hurt':
            play_noise(0.45, 0.5, 'lowpass', 1800, 150); play_tone(220, 40, 0.45, 'sawtooth', 0.28); break;
        case 'dash':
            play_noise(0.2, 0.22, 'bandpass', 500, 3500); play_tone(300, 900, 0.12, 'sine', 0.06); break;
        case 'nova':
            play_tone(60, 1000, 0.55, 'sawtooth', 0.14); play_noise(0.9, 0.4, 'lowpass', 5000, 200);
            play_tone(1200, 200, 0.7, 'sine', 0.1, 0.05); break;
        case 'pickup':
            play_tone(660, 660, 0.09, 'triangle', 0.12); play_tone(880, 880, 0.09, 'triangle', 0.12, 0.07);
            play_tone(1320, 1320, 0.16, 'triangle', 0.12, 0.14); break;
        case 'graze':
            if (!sfx_throttled(name, 70)) return;
            play_tone(2000, 2600, 0.035, 'triangle', 0.04); break;
        case 'spawn':
            if (!sfx_throttled(name, 60)) return;
            play_tone(500, 1000, 0.1, 'sine', 0.03); break;
        case 'telegraph':
            if (!sfx_throttled(name, 120)) return;
            play_tone(400, 1500, 0.9, 'sawtooth', 0.025); break;
        case 'beam':
            play_noise(0.25, 0.3, 'bandpass', 3000, 800); play_tone(900, 120, 0.25, 'sawtooth', 0.12); break;
        case 'enemy_shot':
            if (!sfx_throttled(name, 60)) return;
            play_tone(520, 240, 0.09, 'sawtooth', 0.03); break;
        case 'shield':
            play_tone(900, 200, 0.4, 'triangle', 0.2); play_noise(0.3, 0.2, 'highpass', 3000, 6000); break;
        case 'ui':
            play_tone(700, 900, 0.05, 'square', 0.05); break;
        case 'ui_hover':
            if (!sfx_throttled(name, 60)) return;
            play_tone(500, 520, 0.03, 'sine', 0.03); break;
        case 'card':
            play_tone(520, 520, 0.08, 'triangle', 0.12); play_tone(780, 780, 0.08, 'triangle', 0.12, 0.06);
            play_tone(1040, 1040, 0.18, 'triangle', 0.12, 0.12); break;
        case 'wave_start':
            play_tone(150, 600, 0.35, 'sawtooth', 0.08); play_noise(0.4, 0.2, 'highpass', 1500, 6000); break;
        case 'wave_clear':
            [523, 659, 784, 1047].forEach((f, i) => play_tone(f, f, 0.3, 'triangle', 0.1, i * 0.07)); break;
        case 'warning':
            for (let i = 0; i < 3; i++) { play_tone(440, 440, 0.22, 'sawtooth', 0.09, i * 0.35); play_tone(330, 330, 0.22, 'sawtooth', 0.09, i * 0.35 + 0.17); }
            break;
        case 'phase':
            play_tone(80, 600, 0.8, 'sawtooth', 0.15); play_noise(0.9, 0.35, 'lowpass', 4000, 150); break;
        case 'victory':
            [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => play_tone(f, f, 0.5, 'triangle', 0.12, i * 0.12)); break;
        case 'defeat':
            play_tone(300, 40, 1.4, 'sawtooth', 0.2); play_noise(1.2, 0.3, 'lowpass', 1500, 80); break;
    }
}

// ---------- music ----------
function start_music() {
    if (!audio.ctx || music.running) return;
    music.running = true;
    music.step = 0;
    music.next_time = audio.ctx.currentTime + 0.1;
    music.timer = setInterval(update_music_scheduler, 25);
}

function update_music_scheduler() {
    const ctx = audio.ctx; if (!ctx || audio.muted) { if (ctx) music.next_time = Math.max(music.next_time, ctx.currentTime); return; }
    if (music.next_time < ctx.currentTime - 0.3) music.next_time = ctx.currentTime + 0.05;
    const step_len = 60 / music.bpm / 4;
    while (music.next_time < ctx.currentTime + 0.12) {
        schedule_music_step(music.step, music.next_time, step_len);
        music.next_time += step_len;
        music.step++;
    }
}

function schedule_music_step(step, time, step_len) {
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const chord = CHORDS[bar];
    const it = music.intensity;
    if (s === 0) schedule_pad(chord, time, step_len * 16);
    if (it >= 1 && s % 4 === 0) { schedule_kick(time); music.last_kick = time; }
    if (it >= 2 && (s === 4 || s === 12)) schedule_clap(time);
    if (it >= 1 && s % 4 === 2) schedule_hat(time, 0.06);
    if (it >= 3 && s % 2 === 1) schedule_hat(time, 0.035);
    if (it >= 1 && BASS_PATTERN[s]) schedule_bass(BASS_ROOTS[bar] + (s === 11 ? 12 : 0), time, step_len * 1.6);
    if (it >= 2 && (it >= 3 || s % 2 === 0)) {
        const idx = (it >= 3 ? s : s / 2) % 3;
        schedule_arp(chord[idx] + (s % 8 >= 4 ? 24 : 12), time, step_len * 1.4);
    }
    if (it === 0 && s % 4 === 0) schedule_arp(chord[(s / 4) % 3] + 12, time, step_len * 3);
}

function music_note(type, freq, time, dur, vol, cutoff) {
    const ctx = audio.ctx;
    const osc = ctx.createOscillator(); osc.type = type; osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time); g.gain.exponentialRampToValueAtTime(vol, time + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    let node = osc;
    if (cutoff) {
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
        osc.connect(f); node = f;
    }
    node.connect(g); g.connect(audio.music_bus);
    osc.start(time); osc.stop(time + dur + 0.05);
}

function schedule_pad(chord, time, dur) {
    for (let i = 0; i < chord.length; i++) {
        const f = midi_to_freq(chord[i] - 12);
        music_note('sawtooth', f, time, dur, 0.022, 650);
        music_note('sawtooth', f * 1.006, time, dur, 0.018, 650);
    }
}
function schedule_kick(time) {
    const ctx = audio.ctx;
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.frequency.setValueAtTime(150, time); osc.frequency.exponentialRampToValueAtTime(42, time + 0.12);
    g.gain.setValueAtTime(0.55, time); g.gain.exponentialRampToValueAtTime(0.0001, time + 0.2);
    osc.connect(g); g.connect(audio.music_bus); osc.start(time); osc.stop(time + 0.22);
}
function schedule_clap(time) { play_noise(0.13, 0.2, 'bandpass', 1800, 1800, time - audio.ctx.currentTime, audio.music_bus); }
function schedule_hat(time, vol) { play_noise(0.04, vol, 'highpass', 7500, 7500, time - audio.ctx.currentTime, audio.music_bus); }
function schedule_bass(note, time, dur) { music_note('sawtooth', midi_to_freq(note), time, dur, 0.2, 420); }
function schedule_arp(note, time, dur) { music_note('triangle', midi_to_freq(note), time, dur, 0.07, 0); }

function set_audio_music_target(level) { music.intensity = level; }

function get_beat_pulse() {
    if (!audio.ctx || !music.running) return 0;
    const since = audio.ctx.currentTime - music.last_kick;
    return since < 0 ? 1 : Math.exp(-since * 7);
}
