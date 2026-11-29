// 图标：技能、装备、召唤师技能的小图，全部用 Canvas 2D 现画（页面不带任何图片）
import { ITEMS } from '../core/items.js';

const cache = new Map();
const HEX = (hex) => `#${hex.toString(16).padStart(6, '0')}`;
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

function make(size, key, draw) {
  const k = key + '|' + size;
  const c = cache.get(k) || makeCanvas(size, draw, k);
  const out = document.createElement('canvas');                       // 画布不能 cloneNode（拷不出像素）：重新画到一张新画布上
  out.width = out.height = size;
  out.getContext('2d').drawImage(c, 0, 0);
  return out;
}
function makeCanvas(size, draw, key) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d', { willReadFrequently: true }), size);
  cache.set(key, c);
  return c;
}
function bg(ctx, s, c1, c2) {
  const g = ctx.createRadialGradient(s * 0.35, s * 0.3, s * 0.05, s * 0.5, s * 0.5, s * 0.8);
  g.addColorStop(0, css(c1)); g.addColorStop(1, css(c2));
  ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  // 六边形的暗纹
  ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = Math.max(1, s * 0.015);
  const r = s * 0.16;
  for (let i = -1; i < 5; i++) for (let j = -1; j < 5; j++) {
    const cx = i * r * 1.5, cy = j * r * 1.73 + (i % 2 ? r * 0.87 : 0);
    ctx.beginPath();
    for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r; if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
    ctx.closePath(); ctx.stroke();
  }
  const v = ctx.createLinearGradient(0, 0, 0, s);
  v.addColorStop(0, 'rgba(255,255,255,0.16)'); v.addColorStop(0.5, 'rgba(255,255,255,0)'); v.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, s, s);
}
// 在 0..1 的方框里画的小图形：统一描边 + 高光的画法
function shape(ctx, s, path, fill, stroke, lw = 0.05) {
  ctx.save(); ctx.scale(s, s); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  path(ctx);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
  ctx.restore();
}
const POLY = (pts) => (c) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
const LINE = (pts, close = false) => (c) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); if (close) c.closePath(); };
const CIRC = (x, y, r) => (c) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); };

/** 技能图标：底色是英雄的主题色，上面的图形按 Q W E R 各一个 */
export function spellIcon(def, i, size = 64) {
  const main = rgb(def.theme.main), glow = rgb(def.theme.glow);
  return make(size, 'sp' + def.id + i, (ctx, s) => {
    bg(ctx, s, mix(main, [255, 255, 255], 0.35), mix(mix(main, [8, 14, 26], 0.6), [0, 0, 0], 0.25));
    const hi = css(mix(glow, [255, 255, 255], 0.75)), dark = css(mix(glow, [0, 0, 0], 0.6)), white = 'rgba(255,255,255,0.95)';
    const glyphs = [
      // Q：一道斜劈
      () => { shape(ctx, s, LINE([[0.22, 0.78], [0.78, 0.22]]), null, dark, 0.2); shape(ctx, s, LINE([[0.22, 0.78], [0.78, 0.22]]), null, white, 0.07); shape(ctx, s, LINE([[0.3, 0.84], [0.5, 0.64]]), null, hi, 0.04); },
      // W：一面圆盾
      () => { shape(ctx, s, CIRC(0.5, 0.5, 0.3), dark, null); shape(ctx, s, CIRC(0.5, 0.5, 0.3), null, white, 0.06); shape(ctx, s, CIRC(0.5, 0.5, 0.17), null, hi, 0.05); shape(ctx, s, POLY([[0.5, 0.37], [0.6, 0.5], [0.5, 0.63], [0.4, 0.5]]), white); },
      // E：三道弯弧（风）
      () => { for (let k = 0; k < 3; k++) shape(ctx, s, (c) => { c.beginPath(); c.arc(0.2 + k * 0.06, 0.78 - k * 0.22, 0.32, -Math.PI * 0.85, -Math.PI * 0.1); }, null, k === 1 ? white : hi, 0.065); },
      // R：八角的爆发
      () => { shape(ctx, s, (c) => { c.beginPath(); for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, r = k % 2 ? 0.2 : 0.4; const px = 0.5 + Math.cos(a) * r, py = 0.5 + Math.sin(a) * r; if (k) c.lineTo(px, py); else c.moveTo(px, py); } c.closePath(); }, dark, white, 0.03); shape(ctx, s, CIRC(0.5, 0.5, 0.11), white); },
    ];
    glyphs[i % 4]();
  });
}

const GLYPHS = {
  sword: (st) => shape(st.c, st.s, POLY([[0.5, 0.1], [0.58, 0.16], [0.58, 0.58], [0.42, 0.58]]), st.metal, st.dark, 0.03) || shape(st.c, st.s, LINE([[0.3, 0.62], [0.7, 0.62]]), null, st.accent, 0.07) || shape(st.c, st.s, LINE([[0.5, 0.6], [0.5, 0.84]]), null, st.dark, 0.08) || shape(st.c, st.s, CIRC(0.5, 0.86, 0.05), st.accent),
  dagger: (st) => shape(st.c, st.s, POLY([[0.5, 0.24], [0.57, 0.3], [0.57, 0.56], [0.43, 0.56]]), st.metal, st.dark, 0.03) || shape(st.c, st.s, LINE([[0.36, 0.58], [0.64, 0.58]]), null, st.accent, 0.06) || shape(st.c, st.s, LINE([[0.5, 0.56], [0.5, 0.76]]), null, st.dark, 0.08),
  bigsword: (st) => shape(st.c, st.s, POLY([[0.5, 0.06], [0.64, 0.16], [0.62, 0.6], [0.38, 0.6]]), st.metal, st.dark, 0.03) || shape(st.c, st.s, LINE([[0.26, 0.62], [0.74, 0.62]]), null, st.accent, 0.08) || shape(st.c, st.s, LINE([[0.5, 0.6], [0.5, 0.88]]), null, st.dark, 0.09) || shape(st.c, st.s, CIRC(0.5, 0.9, 0.055), st.accent),
  bow: (st) => shape(st.c, st.s, (c) => { c.beginPath(); c.moveTo(0.3, 0.14); c.quadraticCurveTo(0.8, 0.5, 0.3, 0.86); }, null, st.dark, 0.08) || shape(st.c, st.s, LINE([[0.3, 0.14], [0.3, 0.86]]), null, st.accent, 0.025) || shape(st.c, st.s, LINE([[0.2, 0.5], [0.74, 0.5]]), null, st.metal, 0.04),
  trinity: (st) => [0, 1, 2].forEach((k) => { const a = -Math.PI / 2 + k * Math.PI * 2 / 3; shape(st.c, st.s, POLY([[0.5 + Math.cos(a) * 0.32, 0.5 + Math.sin(a) * 0.32], [0.5 + Math.cos(a + 2.1) * 0.13, 0.5 + Math.sin(a + 2.1) * 0.13], [0.5 + Math.cos(a - 2.1) * 0.13, 0.5 + Math.sin(a - 2.1) * 0.13]]), k === 0 ? st.accent : st.metal, st.dark, 0.03); }),
  blade: (st) => shape(st.c, st.s, LINE([[0.3, 0.78], [0.7, 0.22]]), null, st.metal, 0.1) || shape(st.c, st.s, LINE([[0.3, 0.78], [0.7, 0.22]]), null, st.accent, 0.03) || shape(st.c, st.s, CIRC(0.32, 0.8, 0.07), st.dark),
  ring: (st) => shape(st.c, st.s, CIRC(0.5, 0.52, 0.26), null, st.metal, 0.1) || shape(st.c, st.s, POLY([[0.5, 0.12], [0.6, 0.24], [0.5, 0.34], [0.4, 0.24]]), st.accent, st.dark, 0.03),
  orb: (st) => shape(st.c, st.s, CIRC(0.5, 0.5, 0.28), st.metal, st.dark, 0.03) || shape(st.c, st.s, CIRC(0.42, 0.42, 0.08), 'rgba(255,255,255,0.6)'),
  rod: (st) => shape(st.c, st.s, LINE([[0.5, 0.86], [0.5, 0.36]]), null, st.dark, 0.08) || shape(st.c, st.s, CIRC(0.5, 0.3, 0.13), st.accent, st.dark, 0.03),
  book: (st) => shape(st.c, st.s, POLY([[0.24, 0.2], [0.76, 0.2], [0.76, 0.8], [0.24, 0.8]]), st.metal, st.dark, 0.04) || shape(st.c, st.s, LINE([[0.5, 0.2], [0.5, 0.8]]), null, st.dark, 0.03) || shape(st.c, st.s, LINE([[0.32, 0.34], [0.44, 0.34]]), null, st.accent, 0.03),
  hat: (st) => shape(st.c, st.s, POLY([[0.34, 0.56], [0.5, 0.14], [0.66, 0.56]]), st.metal, st.dark, 0.03) || shape(st.c, st.s, POLY([[0.16, 0.56], [0.84, 0.56], [0.84, 0.68], [0.16, 0.68]]), st.metal, st.dark, 0.03) || shape(st.c, st.s, LINE([[0.34, 0.56], [0.66, 0.56]]), null, st.accent, 0.05),
  tablet: (st) => shape(st.c, st.s, (c) => { c.beginPath(); c.roundRect(0.32, 0.16, 0.36, 0.68, 0.06); }, st.metal, st.dark, 0.04) || shape(st.c, st.s, POLY([[0.5, 0.28], [0.58, 0.5], [0.5, 0.72], [0.42, 0.5]]), st.accent),
  mask: (st) => shape(st.c, st.s, (c) => { c.beginPath(); c.arc(0.5, 0.46, 0.26, Math.PI * 0.9, Math.PI * 0.1); c.quadraticCurveTo(0.5, 0.86, 0.24, 0.46); c.closePath(); }, st.metal, st.dark, 0.04) || shape(st.c, st.s, CIRC(0.42, 0.44, 0.04), st.dark) || shape(st.c, st.s, CIRC(0.58, 0.44, 0.04), st.dark),
  crystal: (st) => shape(st.c, st.s, POLY([[0.5, 0.12], [0.66, 0.44], [0.5, 0.86], [0.34, 0.44]]), st.metal, st.dark, 0.03) || shape(st.c, st.s, LINE([[0.5, 0.12], [0.5, 0.86]]), null, st.accent, 0.025),
  gem: (st) => shape(st.c, st.s, POLY([[0.5, 0.22], [0.7, 0.42], [0.5, 0.78], [0.3, 0.42]]), st.metal, st.dark, 0.03),
  heart: (st) => shape(st.c, st.s, (c) => { c.beginPath(); c.moveTo(0.5, 0.8); c.bezierCurveTo(0.1, 0.5, 0.24, 0.16, 0.5, 0.34); c.bezierCurveTo(0.76, 0.16, 0.9, 0.5, 0.5, 0.8); }, st.metal, st.dark, 0.03),
  shield: (st) => shape(st.c, st.s, (c) => { c.beginPath(); c.moveTo(0.5, 0.12); c.lineTo(0.76, 0.22); c.lineTo(0.72, 0.6); c.quadraticCurveTo(0.62, 0.78, 0.5, 0.86); c.quadraticCurveTo(0.38, 0.78, 0.28, 0.6); c.lineTo(0.24, 0.22); c.closePath(); }, st.metal, st.dark, 0.04) || shape(st.c, st.s, POLY([[0.5, 0.3], [0.58, 0.46], [0.5, 0.62], [0.42, 0.46]]), st.accent),
  vest: (st) => shape(st.c, st.s, POLY([[0.3, 0.2], [0.42, 0.16], [0.5, 0.26], [0.58, 0.16], [0.7, 0.2], [0.74, 0.8], [0.26, 0.8]]), st.metal, st.dark, 0.03) || shape(st.c, st.s, LINE([[0.5, 0.26], [0.5, 0.8]]), null, st.dark, 0.025),
  plate: (st) => shape(st.c, st.s, POLY([[0.24, 0.22], [0.76, 0.22], [0.7, 0.76], [0.3, 0.76]]), st.metal, st.dark, 0.03) || [0.36, 0.5, 0.64].forEach((x) => shape(st.c, st.s, LINE([[x, 0.26], [x, 0.72]]), null, st.dark, 0.02)),
  mail: (st) => { for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) shape(st.c, st.s, (c) => { c.beginPath(); c.arc(0.3 + i * 0.2, 0.3 + j * 0.2, 0.11, 0, Math.PI * 2); }, null, st.metal, 0.045); },
  cape: (st) => shape(st.c, st.s, POLY([[0.3, 0.16], [0.7, 0.16], [0.8, 0.84], [0.2, 0.84]]), st.metal, st.dark, 0.03) || shape(st.c, st.s, LINE([[0.5, 0.2], [0.5, 0.8], [0.62, 0.84]]), null, st.dark, 0.025),
  armor: (st) => shape(st.c, st.s, (c) => { c.beginPath(); c.arc(0.5, 0.48, 0.3, 0, Math.PI * 2); }, st.metal, st.dark, 0.04) || shape(st.c, st.s, CIRC(0.5, 0.48, 0.14), st.accent),
  gargoyle: (st) => shape(st.c, st.s, (c) => { c.beginPath(); c.moveTo(0.5, 0.2); c.lineTo(0.78, 0.3); c.lineTo(0.66, 0.46); c.lineTo(0.76, 0.82); c.lineTo(0.24, 0.82); c.lineTo(0.34, 0.46); c.lineTo(0.22, 0.3); c.closePath(); }, st.metal, st.dark, 0.04) || shape(st.c, st.s, LINE([[0.4, 0.4], [0.46, 0.44]]), null, st.dark, 0.04) || shape(st.c, st.s, LINE([[0.6, 0.4], [0.54, 0.44]]), null, st.dark, 0.04),
  wing: (st) => shape(st.c, st.s, (c) => { c.beginPath(); c.moveTo(0.2, 0.6); c.quadraticCurveTo(0.4, 0.1, 0.8, 0.2); c.quadraticCurveTo(0.6, 0.3, 0.62, 0.46); c.quadraticCurveTo(0.5, 0.4, 0.46, 0.56); c.quadraticCurveTo(0.36, 0.5, 0.34, 0.66); c.quadraticCurveTo(0.26, 0.62, 0.2, 0.74); c.closePath(); }, st.metal, st.dark, 0.03),
  locket: (st) => shape(st.c, st.s, (c) => { c.beginPath(); c.arc(0.5, 0.2, 0.3, Math.PI * 0.15, Math.PI * 0.85, true); }, null, st.metal, 0.04) || shape(st.c, st.s, CIRC(0.5, 0.6, 0.2), st.metal, st.dark, 0.03) || shape(st.c, st.s, POLY([[0.5, 0.46], [0.6, 0.6], [0.5, 0.74], [0.4, 0.6]]), st.accent),
  potion: (st) => shape(st.c, st.s, (c) => { c.beginPath(); c.moveTo(0.44, 0.14); c.lineTo(0.56, 0.14); c.lineTo(0.56, 0.34); c.quadraticCurveTo(0.74, 0.46, 0.7, 0.68); c.quadraticCurveTo(0.66, 0.86, 0.5, 0.86); c.quadraticCurveTo(0.34, 0.86, 0.3, 0.68); c.quadraticCurveTo(0.26, 0.46, 0.44, 0.34); c.closePath(); }, st.metal, st.dark, 0.03) || shape(st.c, st.s, LINE([[0.36, 0.56], [0.64, 0.56]]), null, st.accent, 0.06),
  boot: (st) => shape(st.c, st.s, POLY([[0.36, 0.14], [0.58, 0.14], [0.58, 0.54], [0.78, 0.66], [0.78, 0.84], [0.3, 0.84], [0.3, 0.6], [0.36, 0.6]]), st.metal, st.dark, 0.03) || shape(st.c, st.s, LINE([[0.3, 0.76], [0.78, 0.76]]), null, st.accent, 0.04),
  belt: (st) => shape(st.c, st.s, POLY([[0.16, 0.42], [0.84, 0.42], [0.84, 0.6], [0.16, 0.6]]), st.metal, st.dark, 0.03) || shape(st.c, st.s, POLY([[0.44, 0.36], [0.58, 0.36], [0.58, 0.66], [0.44, 0.66]]), st.accent, st.dark, 0.02),
  dart: (st) => shape(st.c, st.s, POLY([[0.2, 0.5], [0.6, 0.26], [0.56, 0.46], [0.82, 0.46], [0.82, 0.56], [0.56, 0.56], [0.6, 0.76]]), st.metal, st.dark, 0.02) || shape(st.c, st.s, LINE([[0.2, 0.78], [0.4, 0.72]]), null, st.accent, 0.03),
  scepter: (st) => shape(st.c, st.s, LINE([[0.5, 0.88], [0.5, 0.5]]), null, st.dark, 0.07) || shape(st.c, st.s, CIRC(0.5, 0.36, 0.16), st.metal, st.dark, 0.03) || shape(st.c, st.s, CIRC(0.5, 0.36, 0.06), st.accent),
  hourglass: (st) => shape(st.c, st.s, POLY([[0.3, 0.14], [0.7, 0.14], [0.56, 0.5], [0.7, 0.86], [0.3, 0.86], [0.44, 0.5]]), st.metal, st.dark, 0.03) || shape(st.c, st.s, POLY([[0.36, 0.8], [0.64, 0.8], [0.5, 0.6]]), st.accent),
  omen: (st) => shape(st.c, st.s, (c) => { c.beginPath(); c.moveTo(0.16, 0.5); c.quadraticCurveTo(0.5, 0.16, 0.84, 0.5); c.quadraticCurveTo(0.5, 0.84, 0.16, 0.5); }, st.metal, st.dark, 0.04) || shape(st.c, st.s, CIRC(0.5, 0.5, 0.12), st.accent, st.dark, 0.02),
  cloak: (st) => GLYPHS.cape(st),
};
const PALETTE = {
  ad: { c1: [156, 170, 186], c2: [44, 26, 30], metal: 'rgb(214,222,232)', accent: 'rgb(255,110,80)', dark: 'rgb(20,22,28)' },
  ap: { c1: [122, 84, 196], c2: [22, 14, 48], metal: 'rgb(190,160,255)', accent: 'rgb(120,230,255)', dark: 'rgb(16,10,30)' },
  tank: { c1: [96, 124, 108], c2: [26, 28, 22], metal: 'rgb(176,196,176)', accent: 'rgb(226,190,110)', dark: 'rgb(14,16,12)' },
  support: { c1: [40, 150, 150], c2: [10, 26, 36], metal: 'rgb(230,210,150)', accent: 'rgb(120,240,220)', dark: 'rgb(10,20,22)' },
  boots: { c1: [132, 96, 62], c2: [36, 22, 12], metal: 'rgb(196,160,110)', accent: 'rgb(120,200,255)', dark: 'rgb(20,12,6)' },
  consume: { c1: [176, 60, 60], c2: [44, 12, 16], metal: 'rgb(240,230,220)', accent: 'rgb(255,80,80)', dark: 'rgb(30,8,10)' },
  component: { c1: [110, 118, 130], c2: [20, 22, 28], metal: 'rgb(200,206,214)', accent: 'rgb(255,200,110)', dark: 'rgb(14,14,18)' },
};

// 每件装备最要紧的那项属性 → 一种颜色。图标里的小亮点和底边都用它：同一个图形的几件东西（七双鞋、四根法杖）靠它分得开
const STAT_COLOR = { ad: [255, 110, 80], ap: [196, 140, 255], hp: [96, 220, 120], armor: [208, 212, 220], mr: [70, 205, 215], as: [255, 210, 90], crit: [255, 170, 60], critDmg: [255, 150, 40], haste: [110, 190, 255], lifesteal: [255, 90, 110], omnivamp: [255, 90, 110], mana: [90, 150, 255], ms: [120, 230, 160], mpen: [214, 136, 255], pen: [214, 136, 255], penPct: [214, 136, 255], tenacity: [250, 240, 140], slowResist: [150, 220, 255], hp5: [96, 220, 120], mp5: [90, 150, 255], healAmp: [120, 240, 200], range: [255, 210, 90] };

/** 装备图标：图形 + 属性色的亮点和底边，右上角的点点是几级的东西（小件 1 点、大件 2 点、成品 3 点） */
export function itemIcon(id, size = 64) {
  const it = ITEMS[id];
  return make(size, 'it' + id, (ctx, s) => {
    const tag = (it.tags || []).find((t) => PALETTE[t]) || 'component', p = PALETTE[tag];
    const key = Object.keys(STAT_COLOR).find((k) => it.stats && it.stats[k]), ac = key ? STAT_COLOR[key] : [214, 180, 110];
    const m = p.metal.match(/\d+/g).map(Number);
    const st = { c: ctx, s, ...p, accent: `rgb(${ac})`, metal: `rgb(${mix(m, ac, 0.3)})` };
    bg(ctx, s, p.c1, p.c2);
    (GLYPHS[it.icon] || GLYPHS.gem)(st);
    const g = ctx.createLinearGradient(0, s * 0.8, 0, s);
    g.addColorStop(0, `rgba(${ac},0)`); g.addColorStop(1, `rgba(${ac},0.6)`);
    ctx.fillStyle = g; ctx.fillRect(0, s * 0.8, s, s * 0.2);
    const tier = it.cost >= 2500 ? 3 : it.cost >= 900 ? 2 : 1, r = Math.max(3, s * 0.05);
    for (let k = 0; k < tier; k++) { ctx.fillStyle = '#f0e6d2'; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.rect(s - (k + 1) * (r + 2) - 3, 4, r, r); ctx.fill(); ctx.stroke(); }
    if (it.active) { ctx.fillStyle = '#0a1428'; ctx.strokeStyle = '#f0e6d2'; ctx.lineWidth = Math.max(1, s * 0.02); ctx.beginPath(); ctx.arc(s * 0.14, s * 0.14, s * 0.1, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); shape(ctx, s, POLY([[0.11, 0.09], [0.19, 0.14], [0.11, 0.19]]), '#f0e6d2'); }   // 能主动用的：左上角一个播放键
  });
}

const SUMS = {
  flash: [[248, 214, 70], [70, 40, 10], (c, s) => shape(c, s, POLY([[0.56, 0.08], [0.3, 0.54], [0.48, 0.54], [0.4, 0.92], [0.72, 0.42], [0.52, 0.42]]), 'rgb(255,250,200)', 'rgb(120,80,10)', 0.03)],
  snowball: [[190, 220, 255], [26, 44, 80], (c, s) => shape(c, s, CIRC(0.56, 0.5, 0.24), 'rgb(245,250,255)', 'rgb(120,160,220)', 0.03) || shape(c, s, LINE([[0.1, 0.36], [0.3, 0.36]]), null, 'rgba(255,255,255,0.7)', 0.04) || shape(c, s, LINE([[0.06, 0.5], [0.28, 0.5]]), null, 'rgba(255,255,255,0.5)', 0.04) || shape(c, s, LINE([[0.1, 0.64], [0.3, 0.64]]), null, 'rgba(255,255,255,0.7)', 0.04)],
  heal: [[96, 214, 120], [12, 44, 22], (c, s) => shape(c, s, POLY([[0.42, 0.16], [0.58, 0.16], [0.58, 0.42], [0.84, 0.42], [0.84, 0.58], [0.58, 0.58], [0.58, 0.84], [0.42, 0.84], [0.42, 0.58], [0.16, 0.58], [0.16, 0.42], [0.42, 0.42]]), 'rgb(235,255,235)', 'rgb(20,90,40)', 0.03)],
  barrier: [[110, 200, 240], [14, 34, 60], (c, s) => shape(c, s, (ctx) => { ctx.beginPath(); ctx.moveTo(0.5, 0.1); ctx.lineTo(0.8, 0.22); ctx.lineTo(0.74, 0.62); ctx.quadraticCurveTo(0.64, 0.82, 0.5, 0.9); ctx.quadraticCurveTo(0.36, 0.82, 0.26, 0.62); ctx.lineTo(0.2, 0.22); ctx.closePath(); }, 'rgb(190,240,255)', 'rgb(30,90,130)', 0.04)],
  ignite: [[250, 120, 40], [70, 20, 8], (c, s) => shape(c, s, (ctx) => { ctx.beginPath(); ctx.moveTo(0.5, 0.9); ctx.bezierCurveTo(0.2, 0.7, 0.34, 0.4, 0.5, 0.1); ctx.bezierCurveTo(0.56, 0.3, 0.8, 0.5, 0.66, 0.7); ctx.quadraticCurveTo(0.6, 0.86, 0.5, 0.9); }, 'rgb(255,200,80)', 'rgb(150,40,10)', 0.03) || shape(c, s, (ctx) => { ctx.beginPath(); ctx.moveTo(0.5, 0.86); ctx.bezierCurveTo(0.36, 0.72, 0.44, 0.56, 0.5, 0.42); ctx.bezierCurveTo(0.6, 0.56, 0.6, 0.72, 0.5, 0.86); }, 'rgb(255,255,200)')],
  ghost: [[150, 230, 190], [16, 44, 32], (c, s) => shape(c, s, (ctx) => { ctx.beginPath(); ctx.arc(0.5, 0.42, 0.26, Math.PI, 0); ctx.lineTo(0.76, 0.86); ctx.lineTo(0.66, 0.76); ctx.lineTo(0.57, 0.88); ctx.lineTo(0.5, 0.76); ctx.lineTo(0.43, 0.88); ctx.lineTo(0.34, 0.76); ctx.lineTo(0.24, 0.86); ctx.closePath(); }, 'rgb(220,255,235)', 'rgb(30,90,70)', 0.03) || shape(c, s, CIRC(0.42, 0.4, 0.035), 'rgb(20,40,30)') || shape(c, s, CIRC(0.58, 0.4, 0.035), 'rgb(20,40,30)')],
  cleanse: [[226, 226, 226], [40, 40, 48], (c, s) => shape(c, s, (ctx) => { ctx.beginPath(); ctx.arc(0.5, 0.5, 0.3, 0.4, Math.PI * 1.6); }, null, 'rgb(255,255,255)', 0.08) || shape(c, s, POLY([[0.5, 0.3], [0.6, 0.5], [0.5, 0.7], [0.4, 0.5]]), 'rgb(120,230,255)')],
  exhaust: [[170, 110, 220], [34, 16, 50], (c, s) => [0, 1, 2].forEach((k, i) => shape(c, s, POLY([[0.26 + i * 0.24, 0.24], [0.36 + i * 0.24, 0.24], [0.31 + i * 0.24, 0.78 - k * 0.06]]), 'rgb(220,180,255)', 'rgb(60,20,90)', 0.02))],
};

/** 召唤师技能图标 */
export function summonerIcon(id, size = 64) {
  const [c1, c2, draw] = SUMS[id] || SUMS.flash;
  return make(size, 'sum' + id, (ctx, s) => { bg(ctx, s, c1, c2); draw(ctx, s); });
}

/** 一块空格子 */
export function blankIcon(size = 64, key = 'blank') {
  return make(size, key, (ctx, s) => { ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, 0, s, s); });
}
