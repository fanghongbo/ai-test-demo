// 这个世界的全套程序化贴图（启动时逐像素生成，页面不带任何图片）：
// 桥面的石板、雕花的条石、雕像的花岗岩、冰崖、积雪、金属、金饰、布、皮革、皮肤、木头、云团、光晕、六边形、符文环、炭壳、绒毛。
import * as THREE from 'three';
import { bake, canvasTex, Fbm, clamp01 } from './texgen.js';
import { colorTex } from './datatex.js';

const fract = (v) => v - Math.floor(v);
const hash = (n) => fract(Math.sin(n * 127.1 + 0.311) * 43758.5453);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t, o) => { o[0] = mix(a[0], b[0], t); o[1] = mix(a[1], b[1], t); o[2] = mix(a[2], b[2], t); };

// ———— 石头 ————
/** 桥面：错缝铺的大石板（一张贴图铺 5 米见方，一块 2.5 米宽、1.05–1.45 米高，每排的缝错开多少、倒角磨掉多少都不一样）。
 *  青灰、深浅不一；石缝是暗的，只有少数几段塞着雪（整整齐齐的白线会像棋盘格）；板面上有顺着桥被风吹成一条条的雪堆，
 *  有的板子上斜着一道裂、或缺了角，有的挂着一层霜 */
function deckTex(size) {
  const mot = new Fbm(5, 4, 11), grain = new Fbm(110, 2, 12), stain = new Fbm(3, 3, 13), lich = new Fbm(9, 3, 14), crack = new Fbm(12, 2, 15), drift = new Fbm(4, 4, 16, 0.5, 2.2), frost = new Fbm(3, 4, 17), chip = new Fbm(24, 2, 18), pack = new Fbm(3, 3, 19);
  const ROWH = [1.05, 1.45, 1.15, 1.35], B = [0];                               // 四排各多高（米）；B 是各排在贴图里的起点
  for (const hgt of ROWH) B.push(B[B.length - 1] + hgt / 5);
  const c = [0, 0, 0];
  return bake(size, size, (u, v, s) => {
    let row = 0; while (row < 3 && v >= B[row + 1]) row++;
    const off = hash(row * 3.3 + 0.5), pu = ((u + off) % 1) * 2, colI = Math.floor(pu), lu = pu - colI, lv = (v - B[row]) / (B[row + 1] - B[row]), id = colI * 31 + row * 17 + 0.5;
    const eu = Math.min(lu, 1 - lu) * 2.5, ev = Math.min(lv, 1 - lv) * ROWH[row], edge = Math.min(eu, ev);       // 离最近的石缝多少米
    const gap = 0.012 + 0.008 * hash(id * 1.3);                                                             // 缝宽 1.2–2 厘米
    const inSlab = smooth(gap, gap + 0.004, edge);
    const bevel = smooth(gap, gap + 0.02 + 0.05 * hash(id * 7.7), edge);                                     // 倒角磨掉多少，每块不一样
    // 每块板子的底色：青灰，深浅不一，偶尔偏蓝或偏暖
    const h1 = hash(id * 1.7), h2 = hash(id * 3.1), h3 = hash(id * 5.3), base = 0.27 * (0.76 + 0.42 * h1);
    c[0] = base * (0.92 + (h2 - 0.5) * 0.16); c[1] = base * (1.0 + (h3 - 0.5) * 0.10); c[2] = base * (1.14 + (h1 - 0.5) * 0.16);
    const m = (mot.at(u, v) - 0.5) * 0.26 + (grain.at(u, v) - 0.5) * 0.10;
    c[0] *= 1 + m; c[1] *= 1 + m; c[2] *= 1 + m * 0.9;
    const wet = smooth(0.62, 0.74, stain.at(u + 0.4, v));                                                   // 水渍
    mix3(c, [c[0] * 0.5, c[1] * 0.54, c[2] * 0.64], wet * 0.7, c);
    mix3(c, [0.26, 0.31, 0.27], smooth(0.63, 0.75, lich.at(u + 0.3, v + 0.7)) * 0.5, c);                    // 苔痕
    const ca = h2 * 6.283, crackD = Math.abs(-(lv - 0.5) * ROWH[row] * Math.sin(ca) + (lu - 0.5) * 2.5 * Math.cos(ca) + (crack.at(u + h1 * 3, v + h3 * 3) - 0.5) * 0.05);   // 离一条穿过板子中心的斜线多远（米）
    const cracked = (1 - smooth(0.002, 0.008, crackD)) * (hash(id * 9.7) > 0.66 ? 1 : 0) * inSlab;
    const chipped = (1 - smooth(0.0, 0.03, edge)) * smooth(0.6, 0.72, chip.at(u + h1 * 5, v + h2 * 5)) * 0.8;
    // 雪：板面上是被风顺着桥吹出来的一条条雪堆（有的板子上有、有的扫空了）；石缝是一段塞着雪、一段露着暗缝，不是整整齐齐的白线
    const packed = smooth(0.55, 0.70, pack.at(u + 0.6, v + 0.1));
    const snow = Math.max(smooth(0.58, 0.73, drift.at(u + 0.2, v)) * inSlab, smooth(0.60, 0.74, stain.at(u + 0.9, v + 0.5) + (1 - smooth(0.0, 0.05, edge)) * 0.16 * (0.3 + 0.7 * packed) + (1 - inSlab) * 0.36 * packed));
    const fr = smooth(0.60, 0.72, frost.at(u + 0.5, v + 0.1)) * inSlab;                                         // 挂在板面上的霜
    let h = 0.2 + 0.8 * bevel + (grain.at(u, v) - 0.5) * 0.06 + (mot.at(u * 4, v * 4) - 0.5) * 0.05 - cracked * 0.3 - chipped * 0.25;
    let r = 0.80 + (mot.at(u * 3, v * 3) - 0.5) * 0.12 - wet * 0.5;
    const dark = (1 - inSlab) * 0.55 + cracked * 0.45 + chipped * 0.3;
    c[0] *= 1 - dark; c[1] *= 1 - dark; c[2] *= 1 - dark;
    mix3(c, [0.80, 0.85, 0.92], fr * 0.45, c);
    mix3(c, [0.91, 0.93, 0.97], snow, c);
    r = mix(r, 0.90, snow + fr * 0.6); h += snow * 0.03;
    s.rgb[0] = c[0]; s.rgb[1] = c[1]; s.rgb[2] = c[2]; s.h = h; s.r = r; s.m = 0; s.a = 1 - (1 - inSlab) * 0.5;
  }, { normal: 1.2 });            // 倒角别太陡：太阳一低，迎光的倒角就成了一道道刺眼的白线
}

/** 雕花的条石：2 × 4 块铺 2.4 米见方，錾痕、石缝里长苔、边角积霜 */
function carvedTex(size) {
  const mot = new Fbm(8, 4, 21), chisel = new Fbm(48, 2, 22, 0.5, 6), moss = new Fbm(5, 3, 23), grain = new Fbm(80, 2, 24);
  const NX = 2, NY = 4, c = [0, 0, 0];
  return bake(size, size, (u, v, s) => {
    const row = Math.floor(v * NY), off = (row % 2) * 0.5;
    const pu = (u + off) * NX, pv = v * NY, colI = Math.floor(pu), lu = pu - colI, lv = pv - row, id = colI * 13 + row * 7 + 0.5;
    const edge = Math.min(Math.min(lu, 1 - lu) / NX, Math.min(lv, 1 - lv) / NY);
    const face = smooth(0.014, 0.024, edge);
    const sh = 0.84 + 0.26 * hash(id * 1.3);
    c[0] = 0.46 * sh; c[1] = 0.47 * sh; c[2] = 0.51 * sh;
    const m = (mot.at(u, v) - 0.5) * 0.26 + (chisel.at(u, v) - 0.5) * 0.20 + (grain.at(u, v) - 0.5) * 0.10;
    c[0] *= 1 + m; c[1] *= 1 + m; c[2] *= 1 + m;
    const ms = smooth(0.64, 0.76, moss.at(u + 0.5, v)) * (0.4 + 0.6 * (1 - face));
    mix3(c, [0.27, 0.33, 0.27], ms * 0.6, c);
    const dark = (1 - face) * 0.36;
    c[0] *= 1 - dark; c[1] *= 1 - dark; c[2] *= 1 - dark;
    s.rgb[0] = c[0]; s.rgb[1] = c[1]; s.rgb[2] = c[2];
    s.h = 0.25 + face * 0.45 + (chisel.at(u, v) - 0.5) * 0.24 + (grain.at(u, v) - 0.5) * 0.08;
    s.r = 0.84 + (mot.at(u * 2, v * 2) - 0.5) * 0.14; s.m = 0; s.a = 1 - (1 - face) * 0.35;
  });
}

/** 花岗岩：细密的斑点、几道细细的黑色矿脉、往下流的锈水痕 */
function graniteTex(size) {
  const spk = new Fbm(140, 2, 31), vein = new Fbm(5, 4, 32), rust = new Fbm(5, 3, 33, 0.5, 9), mot = new Fbm(3, 4, 34);
  return bake(size, size, (u, v, s) => {
    const g = spk.at(u, v), vn = Math.abs(vein.at(u, v) * 2 - 1), veinK = 1 - smooth(0.0, 0.016, vn);
    const k = 0.90 + (g - 0.5) * 0.20 + (mot.at(u, v) - 0.5) * 0.14 - veinK * 0.26;
    const rs = smooth(0.62, 0.74, rust.at(u, v)) * 0.22;
    s.rgb[0] = k * (0.66 + rs * 0.5); s.rgb[1] = k * (0.67 + rs * 0.2); s.rgb[2] = k * 0.71;
    s.h = 0.5 + (g - 0.5) * 0.06 - veinK * 0.05; s.r = 0.66 + (mot.at(u * 3, v * 3) - 0.5) * 0.14 + veinK * 0.15; s.m = 0; s.a = 1 - veinK * 0.25;
  });
}

/** 冰崖：深蓝灰的岩层，一道道亮蓝色的冰脉，大片大片挂着霜 */
function rockTex(size) {
  const strata = new Fbm(4, 4, 41, 0.5, 5), warp = new Fbm(3, 3, 45), vein = new Fbm(5, 3, 42, 0.5, 3), grain = new Fbm(60, 2, 43), frost = new Fbm(3, 3, 44);
  return bake(size, size, (u, v, s) => {
    const st = strata.at(u, v), vn = Math.abs(vein.at(u + warp.at(u, v) * 0.25, v) * 2 - 1), ice = 1 - smooth(0.04, 0.16, vn);
    const k = 0.80 + (st - 0.5) * 0.7 + (grain.at(u, v) - 0.5) * 0.08;
    const fr = smooth(0.42, 0.70, frost.at(u + 0.4, v));
    let r = mix(0.17 * k, 0.60, ice), g = mix(0.205 * k, 0.78, ice), b = mix(0.26 * k, 0.96, ice);
    r = mix(r, 0.50, fr * 0.55); g = mix(g, 0.58, fr * 0.55); b = mix(b, 0.68, fr * 0.55);
    s.rgb[0] = r; s.rgb[1] = g; s.rgb[2] = b;
    s.h = 0.5 + (st - 0.5) * 0.5 + (grain.at(u, v) - 0.5) * 0.12; s.r = mix(0.84, 0.20, ice) * (1 + (grain.at(u, v) - 0.5) * 0.12); s.m = 0; s.a = 1;
  });
}

/** 冰崖的岩壁：大块的青黑岩层，裂缝里夹着冰，平台上积着雪，顺着崖壁往下淌着一道道雪痕。一张铺二十多米，所以花纹要大、要暗 */
function cliffTex(size) {
  const strata = new Fbm(3, 4, 201, 0.55, 6), warp = new Fbm(2, 3, 202), vein = new Fbm(4, 3, 203, 0.5, 3), grain = new Fbm(40, 2, 204), snow = new Fbm(3, 4, 205), streak = new Fbm(6, 2, 206, 0.5, 14);
  return bake(size, size, (u, v, s) => {
    const st = strata.at(u + warp.at(u, v) * 0.2, v), vn = Math.abs(vein.at(u + warp.at(v, u) * 0.3, v) * 2 - 1), ice = 1 - smooth(0.015, 0.075, vn);
    const k = 0.72 + (st - 0.5) * 0.55 + (grain.at(u, v) - 0.5) * 0.10;
    const sn = smooth(0.60, 0.76, snow.at(u + 0.3, v) + (st - 0.5) * 0.3), sp = smooth(0.64, 0.82, streak.at(u, v)) * (1 - sn) * 0.55;
    let c = [k * (0.30 + ice * 0.30 + sp * 0.4), k * (0.35 + ice * 0.45 + sp * 0.4), k * (0.46 + ice * 0.45 + sp * 0.4)];
    mix3(c, [0.84, 0.88, 0.94], sn, c);
    s.rgb[0] = c[0]; s.rgb[1] = c[1]; s.rgb[2] = c[2];
    s.h = 0.5 + (st - 0.5) * 0.6 + (grain.at(u, v) - 0.5) * 0.15; s.r = 0.88 - ice * 0.4; s.m = 0; s.a = 1;
  }, { normal: 1.6 });
}

/** 积雪：风吹出的细纹，坑里泛蓝，偶尔一粒亮晶晶的冰晶 */
function snowTex(size) {
  const dune = new Fbm(6, 4, 51, 0.5, 4), grain = new Fbm(140, 2, 52), dip = new Fbm(4, 3, 53);
  return bake(size, size, (u, v, s) => {
    const d = dune.at(u, v), g = grain.at(u, v), dp = smooth(0.58, 0.40, dip.at(u + 0.2, v));
    const k = 0.90 + (d - 0.5) * 0.10 + (g - 0.5) * 0.06;
    s.rgb[0] = k * (1 - dp * 0.10); s.rgb[1] = k * (1 - dp * 0.05); s.rgb[2] = k * (1 + dp * 0.02);
    s.h = 0.5 + (d - 0.5) * 0.35 + (g - 0.5) * 0.12;
    s.r = g > 0.985 ? 0.12 : 0.72 + (g - 0.5) * 0.1; s.m = 0; s.a = 1;
  });
}

// ———— 人身上的东西 ————
/** 金属：拉丝、划痕、污渍。颜色留成中性的，由材质上色 */
function metalTex(size, o = {}) {
  const brush = new Fbm(90, 2, 61, 0.5, 22), scr = new Fbm(30, 2, 62, 0.5, 12), smudge = new Fbm(5, 3, 63);
  return bake(size, size, (u, v, s) => {
    const b = brush.at(u, v), sc = Math.abs(scr.at(u, v) * 2 - 1), sm = smudge.at(u, v);
    const k = 0.92 + (b - 0.5) * 0.10 - (1 - smooth(0.01, 0.04, sc)) * 0.16 - smooth(0.55, 0.75, sm) * 0.14;
    s.rgb[0] = k * (o.tint ? o.tint[0] : 1); s.rgb[1] = k * (o.tint ? o.tint[1] : 1); s.rgb[2] = k * (o.tint ? o.tint[2] : 1);
    s.h = 0.5 + (b - 0.5) * 0.06 - (1 - smooth(0.01, 0.04, sc)) * 0.08;
    s.r = clamp01((o.rough ?? 0.34) + (b - 0.5) * 0.14 + smooth(0.5, 0.8, sm) * 0.22 + (1 - smooth(0.01, 0.04, sc)) * 0.10);
    s.m = 1 - smooth(0.6, 0.8, sm) * 0.35; s.a = 1;
  });
}

/** 布：经纬织纹，颜色中性 */
function clothTex(size) {
  const mot = new Fbm(4, 3, 71), fuzz = new Fbm(110, 2, 72);
  return bake(size, size, (u, v, s) => {
    const wx = Math.sin(u * Math.PI * 2 * 96), wy = Math.sin(v * Math.PI * 2 * 96);
    const w = (Math.abs(wx) * Math.abs(wy)), k = 0.94 + (mot.at(u, v) - 0.5) * 0.14 + (fuzz.at(u, v) - 0.5) * 0.10 - w * 0.10;
    s.rgb[0] = k; s.rgb[1] = k; s.rgb[2] = k;
    s.h = 0.5 + (1 - w) * 0.25 + (fuzz.at(u, v) - 0.5) * 0.1; s.r = 0.92 - w * 0.08; s.m = 0; s.a = 1;
  });
}

/** 皮革：细碎的皮纹 */
function leatherTex(size) {
  const cell = new Fbm(46, 2, 81), wear = new Fbm(6, 3, 82);
  return bake(size, size, (u, v, s) => {
    const c = Math.abs(cell.at(u, v) * 2 - 1), w = wear.at(u, v);
    const k = 0.92 + (1 - smooth(0.0, 0.12, c)) * 0.12 + (w - 0.5) * 0.14;
    s.rgb[0] = k; s.rgb[1] = k; s.rgb[2] = k;
    s.h = 0.5 - (1 - smooth(0.0, 0.12, c)) * 0.2; s.r = 0.58 + (w - 0.5) * 0.24; s.m = 0; s.a = 1;
  });
}

/** 皮肤：毛孔和淡淡的花斑，颜色中性 */
function skinTex(size) {
  const pore = new Fbm(150, 2, 91), mot = new Fbm(7, 3, 92);
  return bake(size, size, (u, v, s) => {
    const k = 0.96 + (pore.at(u, v) - 0.5) * 0.07 + (mot.at(u, v) - 0.5) * 0.07;
    s.rgb[0] = k; s.rgb[1] = k; s.rgb[2] = k;
    s.h = 0.5 + (pore.at(u, v) - 0.5) * 0.08; s.r = 0.52 + (mot.at(u, v) - 0.5) * 0.16; s.m = 0; s.a = 1;
  });
}

/** 头发：一缕一缕的发丝（沿 v 方向） */
function hairTex(size) {
  const strand = new Fbm(120, 2, 95, 0.5, 40), mot = new Fbm(5, 3, 96);
  return bake(size, size, (u, v, s) => {
    const k = 0.84 + (strand.at(u, v) - 0.5) * 0.42 + (mot.at(u, v) - 0.5) * 0.16;
    s.rgb[0] = k; s.rgb[1] = k; s.rgb[2] = k;
    s.h = 0.5 + (strand.at(u, v) - 0.5) * 0.4; s.r = 0.46 + (mot.at(u, v) - 0.5) * 0.2; s.m = 0; s.a = 1;
  });
}

/** 木头：顺着 v 方向的木纹 */
function woodTex(size) {
  const ring = new Fbm(5, 3, 101, 0.5, 16), grain = new Fbm(80, 2, 102, 0.5, 30);
  return bake(size, size, (u, v, s) => {
    const rg = Math.abs(ring.at(u, v) * 2 - 1), k = 0.82 + (1 - rg) * 0.26 + (grain.at(u, v) - 0.5) * 0.14;
    s.rgb[0] = k * 0.62; s.rgb[1] = k * 0.46; s.rgb[2] = k * 0.30;
    s.h = 0.5 + (1 - rg) * 0.1 + (grain.at(u, v) - 0.5) * 0.1; s.r = 0.78 + (grain.at(u, v) - 0.5) * 0.14; s.m = 0; s.a = 1;
  });
}

// ———— 怪兽身上的 ————
/** 烧焦的岩壳（提伯斯）：黑灰色的炭壳，一道道裂缝里是烧红的岩浆。配一张只画裂缝的发光图 */
function charTex(size) {
  const warp = new Fbm(3, 3, 121), crack = new Fbm(7, 3, 122), grit = new Fbm(120, 2, 123), ash = new Fbm(5, 3, 124);
  const cell = (u, v) => Math.abs(crack.at(u + warp.at(u, v) * 0.16, v + warp.at(v, u + 0.3) * 0.16) * 2 - 1);
  const set = bake(size, size, (u, v, s) => {
    const c = cell(u, v), hot = 1 - smooth(0.0, 0.045, c), ember = 1 - smooth(0.03, 0.17, c);
    const k = 0.82 + (grit.at(u, v) - 0.5) * 0.22 + (ash.at(u, v) - 0.5) * 0.34;
    s.rgb[0] = (0.075 + ember * 0.26) * k; s.rgb[1] = (0.062 + ember * 0.05) * k; s.rgb[2] = (0.062 + ember * 0.01) * k;
    s.h = 0.5 + (grit.at(u, v) - 0.5) * 0.26 + (ash.at(u, v) - 0.5) * 0.2 - hot * 0.6; s.r = 0.88 - hot * 0.55; s.m = 0;
  });
  const em = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const g = 1 - smooth(0.0, 0.10, cell((x + 0.5) / size, (y + 0.5) / size)), k = g * g * g, q = (y * size + x) * 4;
    em[q] = Math.min(255, k * 255 * 1.6); em[q + 1] = k * 200; em[q + 2] = k * 70; em[q + 3] = 255;
  }
  set.emissiveMap = new THREE.DataTexture(em, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  set.emissiveMap.colorSpace = THREE.SRGBColorSpace;
  set.emissiveMap.needsUpdate = true;
  return set;
}

/** 绒毛（魄罗）：一团团卷曲的绒。颜色中性，由顶点色上色 */
function furTex(size) {
  const curl = new Fbm(26, 3, 131), fine = new Fbm(130, 2, 132), clump = new Fbm(7, 3, 133);
  return bake(size, size, (u, v, s) => {
    const c = Math.abs(curl.at(u, v) * 2 - 1), f = fine.at(u, v);
    const k = 0.90 + (1 - smooth(0.0, 0.3, c)) * 0.14 + (f - 0.5) * 0.10 + (clump.at(u, v) - 0.5) * 0.10;
    s.rgb[0] = k; s.rgb[1] = k; s.rgb[2] = k;
    s.h = 0.5 + (1 - c) * 0.3 + (f - 0.5) * 0.2; s.r = 0.96 - (f - 0.5) * 0.06; s.m = 0;
  }, { normal: 1.4 });
}

// ———— 其它 ————
/** 云团（带透明通道，线性） */
function cloudTex(size = 256) {
  const a = new Fbm(4, 5, 111), b = new Fbm(9, 3, 112);
  return colorTex(size, size, (u, v, x, y, c) => {
    const n = a.at(u, v) * 0.7 + b.at(u, v) * 0.3;
    c[0] = c[1] = c[2] = 255;
    c[3] = Math.round(255 * smooth(0.36, 0.66, n) ** 1.2 * (1 - smooth(0.62, 0.78, n)));
  }, { srgb: false, clamp: true });
}

/** 径向光晕：中心白，边缘透明 */
function glowTex(size = 128) {
  const d = document.createElement('canvas');
  d.width = d.height = size;
  const ctx = d.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.55)'); g.addColorStop(0.6, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(d);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** 六边形网格：线是白的，其余透明 */
function hexTex(size = 256) {
  return canvasTex(size, size, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    const r = 32, dx = r * 1.5, dy = r * Math.sqrt(3);
    for (let i = -1; i < w / dx + 1; i++) for (let j = -1; j < h / dy + 1; j++) {
      const cx = i * dx, cy = j * dy + (i % 2 ? dy / 2 : 0);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r; if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
      ctx.closePath(); ctx.stroke();
    }
  }, { linear: true });
}

/** 符文环：两圈刻度和一圈海克斯纹样。线是白的，由材质上色 */
function runeRingTex(size = 512) {
  return canvasTex(size, size, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2;
    ctx.strokeStyle = '#fff'; ctx.lineCap = 'round';
    ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(cx, cy, w * 0.455, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, w * 0.40, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 5;
    for (let k = 0; k < 36; k++) { const a = k * Math.PI / 18, r0 = w * (k % 3 ? 0.415 : 0.405), r1 = w * (k % 3 ? 0.438 : 0.448); ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.stroke(); }
    ctx.lineWidth = 4;
    for (let k = 0; k < 6; k++) {   // 六个尖角的纹样
      const a = k * Math.PI / 3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * w * 0.395, cy + Math.sin(a) * w * 0.395);
      ctx.lineTo(cx + Math.cos(a + 0.16) * w * 0.33, cy + Math.sin(a + 0.16) * w * 0.33);
      ctx.lineTo(cx + Math.cos(a) * w * 0.26, cy + Math.sin(a) * w * 0.26);
      ctx.lineTo(cx + Math.cos(a - 0.16) * w * 0.33, cy + Math.sin(a - 0.16) * w * 0.33);
      ctx.closePath(); ctx.stroke();
    }
  }, { linear: true, clamp: true });
}

/** 柔边圆点（粒子用） */
function dotTex(size = 64) {
  const d = document.createElement('canvas');
  d.width = d.height = size;
  const ctx = d.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(d);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** 全套贴图 + 一批共享材质。hi = true 时石板用 1024 的贴图 */
export function createTextures(hi) {
  const t0 = performance.now();
  const out = {
    deck: deckTex(hi ? 1024 : 512), carved: carvedTex(512), granite: graniteTex(512), rock: rockTex(512), snow: snowTex(512),
    metal: metalTex(256), gold: metalTex(256, { tint: [1.0, 0.78, 0.38], rough: 0.30 }), bronze: metalTex(256, { tint: [0.78, 0.55, 0.34], rough: 0.42 }),
    cloth: clothTex(256), leather: leatherTex(256), skin: skinTex(256), hair: hairTex(256), wood: woodTex(256),
    cloud: cloudTex(256), glow: glowTex(128), hex: hexTex(256), ring: runeRingTex(512), dot: dotTex(64),
    char: charTex(512), fur: furTex(256), cliff: cliffTex(512),
  };
  out.ms = Math.round(performance.now() - t0);
  // 贴图各自铺多大（米）
  out.deck.map.repeat.set(1 / 5, 1 / 5); out.deck.normalMap.repeat.set(1 / 5, 1 / 5); out.deck.ormMap.repeat.set(1 / 5, 1 / 5);
  for (const k of ['carved', 'granite', 'rock', 'snow']) for (const m of ['map', 'normalMap', 'ormMap']) out[k][m].repeat.set(1 / 2.4, 1 / 2.4);
  for (const m of ['map', 'normalMap', 'ormMap']) out.cliff[m].repeat.set(1 / 22, 1 / 22);
  for (const k of ['char', 'fur']) for (const m of ['map', 'normalMap', 'ormMap']) out[k][m].repeat.set(1 / 1.2, 1 / 1.2);
  out.char.emissiveMap.repeat.set(1 / 1.2, 1 / 1.2); out.char.emissiveMap.anisotropy = 8;
  return out;
}
