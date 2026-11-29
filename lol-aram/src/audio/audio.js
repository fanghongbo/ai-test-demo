// 声音：全是 WebAudio 现场合成的。风声、打击、技能、防御塔、界面音、击杀和事件的短曲子。
// 每个声音都是“往一个 AudioContext 上排几个节点”，所以检查的时候可以拿 OfflineAudioContext 离线渲染出来量音量

export const SYNTHS = {};

const def = (name, fn) => { SYNTHS[name] = fn; };

// ———— 小工具（都往 ctx 上排节点，t 是开始时间）————
function env(ctx, dest, t, a, d, peak = 1) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  g.connect(dest);
  return g;
}
function osc(ctx, dest, t, type, f0, f1, dur, peak = 0.3, a = 0.005) {
  const o = ctx.createOscillator(), g = env(ctx, dest, t, a, dur, peak);
  o.type = type; o.frequency.setValueAtTime(f0, t);
  if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + a + dur);
  o.connect(g); o.start(t); o.stop(t + a + dur + 0.02);
  return o;
}
let NOISE = new WeakMap();
function noiseBuf(ctx) {
  let b = NOISE.get(ctx);
  if (b) return b;
  b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = b.getChannelData(0);
  let s = 22;
  for (let i = 0; i < d.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = (s / 4294967296) * 2 - 1; }
  NOISE.set(ctx, b);
  return b;
}
function noise(ctx, dest, t, dur, peak, type = 'bandpass', f0 = 1200, f1, q = 1, a = 0.004) {
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = env(ctx, dest, t, a, dur, peak);
  src.buffer = noiseBuf(ctx); src.loop = true;
  f.type = type; f.frequency.setValueAtTime(f0, t); f.Q.value = q;
  if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + a + dur);
  src.connect(f); f.connect(g);
  src.start(t, (t * 7.13) % 1.5); src.stop(t + a + dur + 0.02);
  return f;
}
const N = (semi) => 440 * Math.pow(2, semi / 12);            // 相对 A4 的半音数 → 频率

// ———— 界面 ————
def('uiHover', (c, out, t) => osc(c, out, t, 'sine', 980, 880, 0.035, 0.05));
def('uiClick', (c, out, t) => { osc(c, out, t, 'triangle', 620, 380, 0.07, 0.2); noise(c, out, t, 0.02, 0.08, 'highpass', 3000); });
def('uiBuy', (c, out, t) => { osc(c, out, t, 'sine', N(17), 0, 0.09, 0.16); osc(c, out, t + 0.07, 'sine', N(24), 0, 0.14, 0.16); });
def('uiSell', (c, out, t) => { osc(c, out, t, 'sine', N(24), 0, 0.09, 0.14); osc(c, out, t + 0.07, 'sine', N(17), 0, 0.14, 0.14); });
def('uiDeny', (c, out, t) => osc(c, out, t, 'square', 170, 140, 0.13, 0.08));
def('uiLevel', (c, out, t) => [0, 4, 7].forEach((n, k) => osc(c, out, t + k * 0.06, 'sine', N(3 + n), 0, 0.18, 0.14)));

// ———— 打斗 ————
def('hit', (c, out, t) => { noise(c, out, t, 0.05, 0.5, 'bandpass', 1900, 900, 1.4); osc(c, out, t, 'sine', 190, 80, 0.08, 0.5); });
def('crit', (c, out, t) => { noise(c, out, t, 0.08, 0.7, 'bandpass', 2400, 700, 1.2); osc(c, out, t, 'sine', 150, 55, 0.14, 0.7); osc(c, out, t + 0.01, 'triangle', 2600, 900, 0.16, 0.12); });
def('shot', (c, out, t) => osc(c, out, t, 'triangle', 1500, 700, 0.05, 0.09));
def('swing', (c, out, t) => noise(c, out, t, 0.11, 0.2, 'bandpass', 500, 1800, 1.2));
def('cast', (c, out, t, k = 0) => { const big = k === 3; noise(c, out, t, big ? 0.5 : 0.24, big ? 0.4 : 0.22, 'bandpass', 500, big ? 3200 : 2200, 1.1); if (big) osc(c, out, t, 'sawtooth', 110, 440, 0.5, 0.1); });
def('turret', (c, out, t) => { osc(c, out, t, 'sawtooth', 980, 280, 0.2, 0.14); noise(c, out, t, 0.08, 0.14, 'bandpass', 2600, 1200, 2); });
def('shield', (c, out, t) => { osc(c, out, t, 'sine', 1800, 2400, 0.22, 0.1); osc(c, out, t + 0.03, 'sine', 2700, 3100, 0.18, 0.06); });
def('stun', (c, out, t) => { osc(c, out, t, 'square', 240, 180, 0.09, 0.08); noise(c, out, t, 0.05, 0.2, 'highpass', 3200); });
def('death', (c, out, t) => { osc(c, out, t, 'sine', 95, 38, 0.6, 0.6); noise(c, out, t, 0.4, 0.3, 'lowpass', 700, 120); });
def('boom', (c, out, t) => { osc(c, out, t, 'sine', 70, 30, 0.9, 0.9); noise(c, out, t, 0.8, 0.5, 'lowpass', 500, 80); });
def('recall', (c, out, t) => osc(c, out, t, 'sine', 280, 880, 1.6, 0.12, 0.5));
def('pop', (c, out, t) => osc(c, out, t, 'sine', 500, 1100, 0.12, 0.18));
def('chime', (c, out, t) => { osc(c, out, t, 'sine', N(16), 0, 0.4, 0.14); osc(c, out, t + 0.09, 'sine', N(23), 0, 0.5, 0.12); });
def('whoosh', (c, out, t) => noise(c, out, t, 0.45, 0.4, 'bandpass', 300, 2400, 0.9, 0.08));
def('zap', (c, out, t) => { osc(c, out, t, 'sawtooth', 2400, 300, 0.16, 0.12); noise(c, out, t, 0.1, 0.25, 'highpass', 2600); });
def('potion', (c, out, t) => { osc(c, out, t, 'sine', 300, 180, 0.1, 0.18); osc(c, out, t + 0.13, 'sine', 280, 170, 0.1, 0.18); osc(c, out, t + 0.26, 'sine', 260, 160, 0.1, 0.18); });
def('stasis', (c, out, t) => { osc(c, out, t, 'sine', 110, 55, 1.4, 0.2, 0.2); osc(c, out, t, 'triangle', 220, 110, 1.4, 0.08, 0.2); });
def('crackle', (c, out, t) => { for (let k = 0; k < 8; k++) noise(c, out, t + k * 0.11 + Math.random() * 0.04, 0.06, 0.2, 'bandpass', 1800 + Math.random() * 1500, 0, 3); });
def('hum', (c, out, t) => { osc(c, out, t, 'triangle', 220, 330, 0.8, 0.14, 0.1); osc(c, out, t, 'sine', 330, 440, 0.8, 0.08, 0.1); });

// ———— 短曲子 ————
const note = (c, out, t, semi, dur, peak, type = 'sawtooth') => { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200; f.connect(out); osc(c, f, t, type, N(semi), 0, dur, peak, 0.012); };
def('stingKill', (c, out, t) => { note(c, out, t, -2, 0.16, 0.2, 'triangle'); note(c, out, t + 0.1, 5, 0.36, 0.2, 'triangle'); });
def('stingMulti', (c, out, t) => { [0, 5, 9, 12].forEach((n, k) => note(c, out, t + k * 0.08, n, 0.22, 0.2, 'triangle')); });
def('stingDeath', (c, out, t) => { note(c, out, t, 3, 0.3, 0.18, 'triangle'); note(c, out, t + 0.22, -4, 0.55, 0.18, 'triangle'); noise(c, out, t, 0.5, 0.2, 'lowpass', 500, 100); });
def('stingEvent', (c, out, t) => { [0, 7, 12, 16, 19, 24].forEach((n, k) => { osc(c, out, t + k * 0.09, 'sine', N(n), 0, 0.5, 0.13); osc(c, out, t + k * 0.09, 'triangle', N(n - 12), 0, 0.5, 0.07); }); noise(c, out, t + 0.2, 0.9, 0.18, 'bandpass', 800, 4000, 0.8, 0.3); });
def('stingWin', (c, out, t) => { [[0, 0], [4, 0.18], [7, 0.36], [12, 0.56]].forEach(([n, d]) => { note(c, out, t + d, n, 0.5, 0.2, 'sawtooth'); note(c, out, t + d, n - 12, 0.5, 0.14, 'triangle'); }); note(c, out, t + 1.0, 16, 1.4, 0.2, 'sawtooth'); note(c, out, t + 1.0, 12, 1.4, 0.12, 'triangle'); });
def('stingLose', (c, out, t) => { [[7, 0], [3, 0.4], [0, 0.8], [-5, 1.2]].forEach(([n, d]) => { note(c, out, t + d, n, 0.6, 0.18, 'triangle'); note(c, out, t + d, n - 12, 0.6, 0.1, 'sawtooth'); }); });
def('stingLevel', (c, out, t) => { [0, 7, 12, 16].forEach((n, k) => osc(c, out, t + k * 0.07, 'sine', N(n), 0, 0.3, 0.13)); });
def('rumble', (c, out, t) => { noise(c, out, t, 1.1, 0.5, 'lowpass', 260, 60, 0.7); osc(c, out, t, 'sine', 60, 28, 1.0, 0.7); });

// 召唤师技能 → 用哪些声音
const SUM_SOUND = { flash: ['zap', 'whoosh'], snowball: ['whoosh'], snowdash: ['whoosh'], heal: ['chime'], barrier: ['hum'], ignite: ['crackle'], ghost: ['whoosh'], cleanse: ['shield'], exhaust: ['hum'] };
const ITEM_SOUND = { potion: 'potion', stasis: 'stasis' };

/** 创建声音。不上来就出声：要等用户第一次点一下（浏览器的规定） */
export function createAudio() {
  let ctx = null, master, sfx, ui, amb, pad, wind, howl, volume = 0.7, muted = false, preset = 'day';
  const ready = () => !!ctx && ctx.state === 'running';
  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6; comp.connect(master);
    sfx = ctx.createGain(); sfx.connect(comp); ui = ctx.createGain(); ui.gain.value = 0.6; ui.connect(comp); amb = ctx.createGain(); amb.connect(master);
    pad = ctx.createGain(); pad.gain.value = 0; pad.connect(master);
    applyVolume();
    startAmbience();
    startPad();
  }
  function applyVolume() { if (master) master.gain.value = muted ? 0 : volume; }
  function startAmbience() {
    // 风：一层白噪声过低通，截止频率被一个很慢的 LFO 来回推；再加一阵一阵的呼啸
    const src = ctx.createBufferSource(); src.buffer = noiseBuf(ctx); src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 0.4;
    const g = ctx.createGain(); g.gain.value = 0.5;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lg = ctx.createGain(); lg.gain.value = 220; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.023; const lg2 = ctx.createGain(); lg2.gain.value = 0.16; lfo2.connect(lg2); lg2.connect(g.gain); lfo2.start();
    src.connect(lp); lp.connect(g); g.connect(amb); src.start();
    const h = ctx.createBufferSource(); h.buffer = noiseBuf(ctx); h.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 760; bp.Q.value = 9;
    const hg = ctx.createGain(); hg.gain.value = 0.05;
    const lfo3 = ctx.createOscillator(); lfo3.frequency.value = 0.11; const lg3 = ctx.createGain(); lg3.gain.value = 360; lfo3.connect(lg3); lg3.connect(bp.frequency); lfo3.start();
    const lfo4 = ctx.createOscillator(); lfo4.frequency.value = 0.05; const lg4 = ctx.createGain(); lg4.gain.value = 0.05; lfo4.connect(lg4); lg4.connect(hg.gain); lfo4.start();
    h.connect(bp); bp.connect(hg); hg.connect(amb); h.start();
    wind = g; howl = hg;
    applyPreset();
  }
  function applyPreset() {
    if (!wind) return;
    const p = { day: [0.2, 0.03], dusk: [0.16, 0.02], blizzard: [0.55, 0.11], aurora: [0.1, 0.015] }[preset] || [0.4, 0.08];
    wind.gain.setTargetAtTime(p[0], ctx.currentTime, 1.5); howl.gain.setTargetAtTime(p[1], ctx.currentTime, 1.5);
  }
  // 标题画面的低音垫：两个略微走音的锯齿波过一层低通，慢起慢落
  function startPad() {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380; lp.connect(pad);
    for (const [f, g0] of [[55, 0.16], [82.4, 0.1], [110.3, 0.07], [164.8, 0.04]]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = g0; const l = ctx.createOscillator(); l.frequency.value = 0.03 + Math.random() * 0.04; const lg = ctx.createGain(); lg.gain.value = g0 * 0.5; l.connect(lg); lg.connect(g.gain); l.start(); o.connect(g); g.connect(lp); o.start(); }
  }
  /** 把一个声音排到一个带声像和距离衰减的出口上 */
  function play(name, o = {}) {
    if (!ready() || !SYNTHS[name]) return;
    const now = ctx.currentTime;
    if (o.bus !== 'ui' && o.gain !== undefined && o.gain < 0.03) return;          // 太远的不响
    let dest = o.bus === 'ui' ? ui : sfx;
    if (o.pan !== undefined && o.dist !== undefined) {
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      const g = ctx.createGain(); g.gain.value = 1;
      if (p && Number.isFinite(o.pan)) { p.pan.value = Math.max(-1, Math.min(1, o.pan)); g.connect(p); p.connect(dest); } else g.connect(dest);
      dest = g;
    }
    const k = o.gain === undefined ? 1 : Number.isFinite(o.gain) ? o.gain : 0;      // 算不出远近的时候当成不响，别把 NaN 塞给 AudioParam
    const bus = ctx.createGain(); bus.gain.value = k; bus.connect(dest);
    SYNTHS[name](ctx, bus, now + 0.005, o.k);
  }
  /** 按“离镜头多远”算音量和左右：离得越远越小声，在屏幕左边就从左边响 */
  function spatial(session, x, z) {
    if (!session) return {};
    const cam = session.cam, fx = cam.st.x * 100, fz = cam.st.z * 100, d = Math.hypot(x - fx, z - fz) / 100;
    const s = cam.toScreen(x / 100, 0, z / 100, {});
    return { gain: Math.max(0, Math.min(1, 1 - (d - 5) / 16)), pan: Math.max(-1, Math.min(1, (s.x / (innerWidth || 1280) - 0.5) * 2)), dist: d };
  }
  const unitPos = (g, id) => { const u = g.byId ? g.byId(id) : null; return u ? [u.x, u.z] : null; };
  /** 规则吐出事件 → 响什么 */
  function onEvent(e, session) {
    const g = session.game, me = session.hero, id = me ? me.id : -1;
    const near = (x, z) => spatial(session, x, z), sp = (u) => (u ? near(u.x, u.z) : {});
    // 事件里的位置：有的只给了单位编号，按单位此刻在哪算；都没有就不做声像
    const at = (e) => { const u = e.unit != null ? g.byId(e.unit) : null, x = e.x ?? (u && u.x), z = e.z ?? (u && u.z); return Number.isFinite(x) && Number.isFinite(z) ? near(x, z) : {}; };
    switch (e.type) {
      case 'windup': { const u = g.byId(e.unit); if (!u || u.kind === 'turret') break; play(u.ranged ? 'shot' : 'swing', { ...sp(u), gain: sp(u).gain * (u.kind === 'champ' ? 0.8 : 0.3) }); break; }
      case 'hit': { const s = sp(g.byId(e.target)); play(e.crit ? 'crit' : 'hit', { ...s, gain: s.gain * (e.unit === id || e.target === id ? 1 : 0.5) }); break; }
      case 'cast': { const u = g.byId(e.unit); if (!u) break; const s = sp(u); play('cast', { ...s, k: e.key, gain: s.gain * (e.unit === id ? 1 : 0.5) }); break; }
      case 'dmg': if (e.crit) play('crit', { ...at(e), gain: at(e).gain * 0.7 }); break;
      case 'shield': { const u = g.byId(e.unit); play('shield', { ...sp(u), gain: sp(u).gain * (e.unit === id ? 1 : 0.4) }); break; }
      case 'cc': { const u = g.byId(e.unit); if (e.kind === 'stun' || e.kind === 'air') play('stun', { ...sp(u), gain: sp(u).gain * 0.7 }); break; }
      case 'spellshield': { const u = g.byId(e.unit); play('shield', { ...sp(u), gain: 1 }); break; }
      case 'death': { play('death', { ...at(e), gain: at(e).gain }); break; }
      case 'turretDown': { const u = g.byId(e.unit); play('rumble', { ...sp(u), gain: 1 }); break; }
      case 'missile': { if (['superRocket', 'crystalArrow', 'tornado', 'luxQ'].includes(e.vis?.shape)) play('whoosh', { ...at(e), gain: at(e).gain * 0.6 }); break; }
      case 'recallStart': { const u = g.byId(e.unit); if (e.unit === id) play('recall', { bus: 'ui', gain: 1 }); break; }
      case 'recallEnd': if (e.done) play('pop', { bus: 'ui', gain: 0.8 }); break;
      case 'summoner': { const u = g.byId(e.unit); for (const n of SUM_SOUND[e.id] || []) play(n, { ...sp(u), gain: sp(u).gain * (e.unit === id ? 1 : 0.5) }); break; }
      case 'itemActive': if (e.unit === id && ITEM_SOUND[e.id]) play(ITEM_SOUND[e.id], { bus: 'ui', gain: 0.9 }); break;
      case 'potion': if (e.unit === id) play('potion', { bus: 'ui', gain: 0.9 }); break;
      case 'relic': if (e.unit === id) play('chime', { bus: 'ui', gain: 1 }); break;
      case 'nomana': if (e.unit === id) play('uiDeny', { bus: 'ui', gain: 1 }); break;
      case 'fx': if (['slam', 'garenR', 'quake', 'sledLand'].includes(e.fx)) play('boom', { ...at(e), gain: at(e).gain }); else if (['blitzR', 'solarFlare', 'luxR'].includes(e.fx)) play('zap', { ...at(e), gain: at(e).gain * 0.8 }); break;
      case 'bossSpawn': play('rumble', { bus: 'ui', gain: 1 }); break;
      case 'respawn': if (e.unit === id) play('chime', { bus: 'ui', gain: 0.8 }); break;
    }
  }
  function stinger(name) { play({ kill: 'stingKill', multi: 'stingMulti', death: 'stingDeath', event: 'stingEvent', win: 'stingWin', lose: 'stingLose', level: 'stingLevel' }[name] || 'stingKill', { bus: 'ui', gain: 1 }); }
  return {
    get ctx() { return ctx; }, SYNTHS,
    unlock() { init(); if (ctx && ctx.state === 'suspended') ctx.resume(); },
    ui(name) { play('ui' + name[0].toUpperCase() + name.slice(1), { bus: 'ui', gain: 1 }); },
    stinger, onEvent, play,
    /** 量一段时间里总输出有多响（检查用）：在总线上接一个分析器，回报峰值和有效值 */
    async measure(ms = 600) {
      if (!ctx) return null;
      const an = ctx.createAnalyser();
      an.fftSize = 2048;
      master.connect(an);
      const buf = new Float32Array(an.fftSize);
      let peak = 0, sum = 0, n = 0;
      const t0 = performance.now();
      while (performance.now() - t0 < ms) {
        an.getFloatTimeDomainData(buf);
        for (let i = 0; i < buf.length; i++) { peak = Math.max(peak, Math.abs(buf[i])); sum += buf[i] * buf[i]; n++; }
        await new Promise((r) => setTimeout(r, 25));
      }
      master.disconnect(an);
      return { peak, rms: Math.sqrt(sum / Math.max(1, n)) };
    },
    /** 用 OfflineAudioContext 离线渲染一个声音（检查用）：不经过音量和静音，只看这个声音本身响不响、削不削波 */
    async render(name, dur = 2.5, k) {
      const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!OC || !SYNTHS[name]) return null;
      const oc = new OC(1, Math.ceil(44100 * dur), 44100), comp = oc.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 6; comp.connect(oc.destination);
      const bus = oc.createGain(); bus.gain.value = 1; bus.connect(comp);
      SYNTHS[name](oc, bus, 0.05, k);
      const buf = await oc.startRendering(), d = buf.getChannelData(0);
      let peak = 0, sum = 0, t0 = -1, t1 = -1;
      for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; sum += d[i] * d[i]; if (v > 0.002) { if (t0 < 0) t0 = i; t1 = i; } }
      return { peak, rms: Math.sqrt(sum / d.length), seconds: t0 < 0 ? 0 : (t1 - t0) / 44100 };
    },
    setVolume(v) { volume = v; applyVolume(); },
    setPreset(id) { preset = id; applyPreset(); },
    titlePad(on) { padOn = on; if (pad) pad.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 1.2); },
    toggleMute() { muted = !muted; applyVolume(); return muted; },
    get muted() { return muted; },
    level() { return volume; },
  };
}
