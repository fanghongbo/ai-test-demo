// 十一位英雄的零件：身材、衣服的颜色、铠甲、头发、兵器。骨架和动画在 humanoid.js 里，这里只管“长什么样”。
// 墨菲特和布里茨也是这一副骨架，只是套了石头 / 黄铜的壳子。
import * as THREE from 'three';
import { buildHumanoid, BODIES } from './humanoid.js';
import { placed, tube, stack, lathe, blob } from '../gfx/geo.js';
import { loftGeometry } from '../gfx/loft.js';
import { TEAM } from '../gfx/materials.js';

BODIES.golem = { shoulder: 0.29, hipD: 0.17, hipW: 0.20, waistD: 0.165, waistW: 0.20, chestD: 0.20, chestW: 0.34, arm: 0.115, fore: 0.10, leg: 0.125, shin: 0.095, head: 0.9, height: 2.25 };
BODIES.robot = { shoulder: 0.225, hipD: 0.135, hipW: 0.165, waistD: 0.13, waistW: 0.16, chestD: 0.15, chestW: 0.235, arm: 0.07, fore: 0.058, leg: 0.095, shin: 0.075, head: 1.0, height: 1.98 };

const SP = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
const bx = (w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => placed(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const WHITE = new THREE.Color(1, 1, 1);
const HAND_R = (pr) => [0.17, 0.905, pr.shoulder + 0.068], HAND_L = (pr) => [0.17, 0.905, -pr.shoulder - 0.068];
const HAND = (c, left) => (left ? HAND_L : HAND_R)(c.pr), HAND_BONE = (left) => (left ? 'handL' : 'handR');

// ———— 常用的零件 ————
/** 剑：菱形截面的剑身。along = true 时剑身顺着小臂的方向（往前刺的拿法），否则从手里竖着向上 */
function sword(c, key, guardKey, o) {
  const [hx, hy, hz] = HAND(c, o.left), b = HAND_BONE(o.left), dir = o.along ? -1 : 1;
  c.add(o.grip || 'leather', tube([hx, hy - dir * 0.02, hz], [hx, hy - dir * 0.20, hz], 0.022, 0.02, 8), b);
  c.add(guardKey, bx(0.05, 0.035, o.guard ?? 0.22, hx, hy + dir * 0.015, hz), b);
  c.add(guardKey, placed(SP(0.03), hx, hy - dir * 0.21, hz), b);
  c.add(key, stack([{ y: hy + dir * 0.03, rx: 0.011, rz: o.w * 0.75 }, { y: hy + dir * (o.len * 0.82), rx: 0.011, rz: o.w }, { y: hy + dir * o.len, rx: 0.003, rz: 0.008 }], 4, {}), b);
}

/** 法杖：竖在手里，顶上一颗发光的宝珠 */
function staff(c, woodKey, glowKey, o = {}) {
  const [hx, hy, hz] = HAND(c, o.left), b = HAND_BONE(o.left), top = o.len ?? 1.05;
  c.add(woodKey, tube([hx, hy - 0.55, hz], [hx, hy + top, hz], 0.016, 0.013, 8), b);
  c.add(o.metal || 'gold', lathe([[0.012, hy + top - 0.10], [0.05, hy + top - 0.03], [0.055, hy + top + 0.02], [0.02, hy + top + 0.06]], 12).translate(hx, 0, hz), b);
  c.add(glowKey, SP(o.orb ?? 0.065), hx, hy + top + 0.10, hz);
}

/** 肩甲：一坨圆的，下面再压两片 */
function pauldron(c, key, s, r = 0.13, trim) {
  const sz = s === 'R' ? 1 : -1, z = sz * c.pr.shoulder;
  c.add(key, placed(SP(1, 16, 10), 0, 1.47, z, 0, 0, 0, r, r * 0.85, r * 0.95), 'shoulder' + s);
  for (let k = 0; k < 2; k++) c.add(key, placed(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), 0, 1.41 - k * 0.055, z + sz * 0.008, 0, 0, 0, r * 1.08 - k * 0.012, r * 0.75, r * (1.06 - k * 0.01)), 'shoulder' + s);
  if (trim) c.add(trim, placed(new THREE.TorusGeometry(r * 1.02, 0.012, 6, 20), 0, 1.405, z, Math.PI / 2, 0, 0, 1, 0.78, 1), 'shoulder' + s);
}

/** 护腕 */
function bracer(c, key, s) {
  const sz = s === 'R' ? 1 : -1;
  c.add(key, tube([0.055, 1.13, sz * (c.pr.shoulder + 0.05)], [0.125, 0.95, sz * (c.pr.shoulder + 0.066)], c.pr.fore * 1.25, c.pr.fore * 1.15, 12), 'elbow' + s);
}

/** 胸甲：比身体大一圈的金属壳，从腰一直包到胸口 */
function breastplate(c, key, o = {}) {
  const pr = c.pr;
  c.rb.byHeight(key, stack([{ y: 1.06, rx: pr.waistD * 1.16, rz: pr.waistW * 1.18 }, { y: 1.20, rx: pr.waistD * 1.3, rz: pr.waistW * 1.3 }, { y: 1.35, rx: pr.chestD * 1.18, rz: pr.chestW * 1.06 }, { y: 1.45, rx: pr.chestD * 1.05, rz: pr.chestW * 0.92 }], 20, { circ: 1.1, n: o.boxy ?? 2 }), [[1.06, 'spine'], [1.31, 'chest']]);
}

/** 兜帽：把头罩住，脸前留一道口子 */
function hood(c, key) {
  const hs = c.hs, hx = 0.008;
  c.add(key, placed(SP(1, 20, 14), hx - 0.03, 1.705, 0, 0, 0, 0, 0.115 * hs, 0.135 * hs, 0.108 * hs), 'head');
  c.add('skin', placed(SP(1, 10, 8), hx + 0.086, 1.70, 0, 0, 0, 0, 0.012, 0.05 * hs, 0.055 * hs), 'head');
  c.add(key, placed(new THREE.ConeGeometry(0.16 * hs, 0.2 * hs, 6), hx - 0.09, 1.84, 0, 0, 0, -0.9), 'head');
}

/** 弓：握在左手里。手臂抬平的时候它是竖着的，弓身朝前弯 */
function bow(c, key, tipKey) {
  const [hx, hy, hz] = HAND(c, true);
  c.add(key, loftGeometry((t, out) => { const u = (t - 0.5) * 2; out.set(hx + u * 0.62, hy + 0.12 * (1 - u * u) - 0.02, hz); }, () => ({ a: 0.012, bt: 0.012, bb: 0.012 }), { rings: 20, radial: 8 }), 'handL');
  c.add(tipKey, tube([hx - 0.62, hy - 0.02, hz], [hx + 0.62, hy - 0.02, hz], 0.0035, 0.0035, 5), 'handL');
}

/** 背后的箭筒 */
function quiver(c, key, arrowKey) {
  c.add(key, tube([-0.17, 0.95, 0.07], [-0.27, 1.42, 0.11], 0.055, 0.05, 10), 'chest');
  for (let k = 0; k < 5; k++) c.add(arrowKey, tube([-0.27 + (k % 2) * 0.02, 1.36, 0.09 + (k - 2) * 0.02], [-0.30 + (k % 2) * 0.02, 1.55, 0.10 + (k - 2) * 0.02], 0.004, 0.004, 4), 'chest');
}

/** 腰带、围脖 */
const belt = (c, key, y = 1.06) => c.add(key, lathe([[c.pr.waistD * 1.06, y - 0.03], [c.pr.waistD * 1.1, y], [c.pr.waistD * 1.06, y + 0.03]], 20).scale(1, 1, c.pr.waistW / c.pr.waistD), 'spine');
const scarf = (c, key, r = 0.11) => c.add(key, lathe([[r * 0.8, 1.47], [r, 1.50], [r * 0.95, 1.55], [r * 0.7, 1.58]], 18), 'neck');

/** 每个英雄的材质：颜色 + 材质种类 */
function makeMats(M, def) {
  const mats = {}, keys = [];
  // 绒面光泽的颜色跟着布本身走：比布浅一些
  const put = (key, base, hex, o = {}) => { const m = base.clone(); if (hex !== undefined) m.color.set(hex); Object.assign(m, o); if (m.sheenColor && hex !== undefined) m.sheenColor.set(hex).lerp(WHITE, 0.65); mats[key] = m; if (!keys.includes(key)) keys.push(key); };
  for (const [key, hex] of Object.entries(def.colors)) {
    const kind = def.materials?.[key] || 'cloth';
    if (kind === 'glow') { put(key, M.glowBase, undefined, { emissiveIntensity: def.glowPower?.[key] ?? 3 }); mats[key].emissive.set(hex); }
    else if (kind === 'metal') put(key, M.metal, hex);
    else if (kind === 'gold') put(key, M.gold);
    else if (kind === 'leather') put(key, M.leather, hex);
    else if (kind === 'skin') put(key, M.skin, hex);
    else if (kind === 'hair') put(key, M.hairP, hex);
    else if (kind === 'rock') put(key, M.granite, hex, { side: THREE.DoubleSide });
    else put(key, M.clothP, hex, { side: THREE.DoubleSide });
  }
  // 没单独配色的常用材质：拿第一种布的颜色顶上
  for (const k of ['cloth', 'cloth2', 'leather']) if (!mats[k]) put(k, k === 'leather' ? M.leather : M.clothP, def.colors.cloth ?? 0x777777);
  if (!mats.dark) put('dark', M.cloth, 0x14161a, { roughness: 0.6 });
  if (!mats.skin) put('skin', M.skin, 0xd8a986);
  // 脸上的零件：眼白、眼珠、嘴唇、眉毛
  put('eyeWhite', M.skin, 0xe9e6df, { roughness: 0.25 });
  put('iris', M.skin, def.eye ?? 0x3b2a1c, { roughness: 0.2 });
  put('lip', M.skin, def.look?.lip ?? (BODIES[def.body] === BODIES.woman || BODIES[def.body] === BODIES.slim ? 0xa8555a : 0x7a4a46), { roughness: 0.55 });
  if (!mats.brow) put('brow', M.hair, new THREE.Color(def.colors.hair ?? 0x2a2018).multiplyScalar(0.55).getHex(), { roughness: 0.7 });
  mats.keys = keys;
  return mats;
}

// 一块被噪声揉皱的石头
const rockBlob = (x, y, z, r, k = 0) => blob(r, (a, b, d) => 0.82 + 0.3 * Math.sin(a * 5 + k) * Math.cos(b * 4 + k * 2) * Math.cos(d * 3), { w: 12, h: 9 }).translate(x, y, z);

// ———— 十一位英雄 ————
export const KITS = {
  garen: {
    body: 'knight', size: 1.03, attack: 'slash', torsoKey: 'cloth', legsKey: 'cloth2', bootsKey: 'leather', sleeves: 'cloth', glove: 'metal',
    colors: { cloth: 0x1d2f5e, cloth2: 0x2a2d33, leather: 0x3a2a1c, metal: 0xd3dae2, gold: 0xd9a84a, skin: 0xd9a77a, hair: 0x5a3d28 },
    materials: { metal: 'metal', gold: 'gold', leather: 'leather', skin: 'skin', hair: 'hair' },
    cape: { len: 0.74, flare: 0.14, key: 'cloth' }, hair: {},
    kit(c) {
      breastplate(c, 'metal'); belt(c, 'gold');
      pauldron(c, 'metal', 'R', 0.15, 'gold'); pauldron(c, 'metal', 'L', 0.15, 'gold');
      for (let k = 0; k < 3; k++) c.add('metal', stack([{ y: 0.80 + k * 0.07, rx: c.pr.hipD * 1.22 - k * 0.008, rz: c.pr.hipW * 1.2 - k * 0.008 }, { y: 0.88 + k * 0.07, rx: c.pr.hipD * 1.12 - k * 0.008, rz: c.pr.hipW * 1.12 - k * 0.008 }], 18, { circ: 1.1 }), 'hips');
      bracer(c, 'metal', 'R'); bracer(c, 'metal', 'L');
      c.add('gold', bx(0.012, 0.2, 0.05, c.pr.chestD * 1.17, 1.33, 0), 'chest');
      sword(c, 'metal', 'gold', { len: 1.28, w: 0.075, guard: 0.3 });
    },
  },
  yasuo: {
    body: 'lean', size: 1.0, attack: 'thrust', torsoKey: 'cloth', legsKey: 'cloth2', bootsKey: 'leather', sleeves: 'cloth', glove: 'skin', dress: 0.34, dressKey: 'cloth2',
    colors: { cloth: 0x27425c, cloth2: 0x1f2a36, leather: 0x4a3320, metal: 0xcfd6de, skin: 0xc98f6a, hair: 0x15171b, glow: 0x9fdcff },
    materials: { metal: 'metal', leather: 'leather', skin: 'skin', hair: 'hair', glow: 'glow' },
    hair: { R: 0.44, tie: 'cloth' },
    kit(c) {
      scarf(c, 'cloth', 0.115); belt(c, 'leather');
      pauldron(c, 'leather', 'L', 0.095);
      c.add('metal', bx(0.09, 0.05, 0.13, 0.02, 1.5, -c.pr.shoulder - 0.02, 0, 0, 0.2), 'shoulderL');
      bracer(c, 'leather', 'R'); bracer(c, 'leather', 'L');
      c.add('leather', tube([-0.15, 0.62, 0.20], [-0.19, 1.42, -0.06], 0.03, 0.022, 8), 'chest');                 // 背后的刀鞘
      sword(c, 'metal', 'gold', { len: 0.84, w: 0.026, guard: 0.13, along: true, grip: 'dark' });
      for (const sz of [-1, 1]) c.add('glow', placed(SP(0.011, 8, 6), 0.09, 1.727, sz * 0.033), 'head');
    },
  },
  yi: {
    body: 'lean', size: 1.0, attack: 'slash', torsoKey: 'cloth', legsKey: 'cloth2', bootsKey: 'leather', sleeves: 'cloth', glove: 'leather', dress: 0.28,
    colors: { cloth: 0x1d4a4a, cloth2: 0x1c2626, leather: 0x3a2c1e, metal: 0xc9d0d8, glow: 0x7fe3c0, skin: 0xc99472 },
    materials: { metal: 'metal', leather: 'leather', skin: 'skin', glow: 'glow' },
    kit(c) {
      hood(c, 'cloth'); belt(c, 'leather');
      for (let k = 0; k < 7; k++) c.add('glow', placed(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 8), 0.112 - Math.abs(k - 3) * 0.012, 1.722 + (k % 2) * 0.014 - 0.007, (k - 3) * 0.028, 0, Math.PI / 2, 0), 'head');
      pauldron(c, 'cloth', 'R', 0.1); pauldron(c, 'cloth', 'L', 0.1);
      bracer(c, 'metal', 'R'); bracer(c, 'metal', 'L');
      c.add('leather', tube([-0.16, 0.70, -0.2], [-0.2, 1.44, 0.08], 0.03, 0.022, 8), 'chest');                  // 背后的另一把刀
      sword(c, 'metal', 'gold', { len: 0.84, w: 0.026, guard: 0.12, along: true, grip: 'leather' });
    },
  },
  malphite: {
    body: 'golem', size: 1.0, attack: 'punch', noFace: true, torsoKey: 'rock', legsKey: 'rock', bootsKey: 'rock', sleeves: 'rock', glove: 'rock',
    colors: { rock: 0x8d7f73, glow: 0xff7a2a }, materials: { rock: 'rock', glow: 'glow' }, glowPower: { glow: 4 },
    kit(c) {
      const pr = c.pr;
      c.add('rock', rockBlob(0, 1.78, 0, 0.17, 1), 'head');
      for (const [s, sz] of [['R', 1], ['L', -1]]) {
        c.add('rock', rockBlob(0, 1.5, sz * pr.shoulder, 0.27, sz), 'shoulder' + s);
        c.add('rock', rockBlob(0.19, 0.88, sz * (pr.shoulder + 0.068), 0.15, 3 + sz), 'hand' + s);
        c.add('rock', rockBlob(0.02, 0.5, sz * 0.11, 0.13, 5 + sz), 'knee' + s);
      }
      c.add('rock', rockBlob(0.02, 1.36, 0, 0.24, 7).scale(0.75, 1, 1.15), 'chest');
      for (const sz of [-1, 1]) { c.add('glow', bx(0.012, 0.16, 0.02, pr.chestD * 1.16, 1.3, sz * 0.07, 0.3, 0, sz * 0.5), 'chest'); c.add('glow', bx(0.012, 0.03, 0.08, 0.2, 1.75, sz * 0.06), 'head'); }
    },
  },
  ashe: {
    body: 'woman', size: 1.0, attack: 'bow', eye: 0x6ab8e0, torsoKey: 'cloth', legsKey: 'cloth2', bootsKey: 'leather', sleeves: 'cloth', glove: 'leather',
    colors: { cloth: 0x214f9c, cloth2: 0x1c3260, leather: 0x4a3626, metal: 0xd5dbe2, wood: 0x6a4a2c, fur: 0xe9edf2, skin: 0xe3c2b0, hair: 0xdfe9f5 },
    materials: { metal: 'metal', leather: 'leather', wood: 'cloth', fur: 'hair', skin: 'skin', hair: 'hair' },
    cape: { len: 0.78, flare: 0.2, key: 'cloth' }, hair: { R: 0.62, tie: 'leather' },
    kit(c) {
      scarf(c, 'fur', 0.135); belt(c, 'leather');
      pauldron(c, 'cloth', 'R', 0.105); pauldron(c, 'cloth', 'L', 0.105);
      bracer(c, 'leather', 'R'); bracer(c, 'leather', 'L');
      for (const [s, sz] of [['R', 1], ['L', -1]]) c.add('fur', tube([0.03, 0.30, sz * 0.11], [0.03, 0.24, sz * 0.11], c.pr.shin * 1.5, c.pr.shin * 1.45, 12), 'knee' + s);
      c.add('cloth', lathe([[0.11, 1.76], [0.115, 1.80], [0.1, 1.86]], 16), 'head');
      quiver(c, 'leather', 'wood'); bow(c, 'wood', 'metal');
    },
  },
  jinx: {
    body: 'slim', size: 1.0, attack: 'gun', torsoKey: 'cloth', legsKey: 'skin', bootsKey: 'dark', sleeves: 'skin', glove: 'dark',
    colors: { cloth: 0xb52a72, cloth2: 0x2d4b7a, dark: 0x1c1a20, metal: 0xb9c0c8, skin: 0xe6c3b2, hair: 0x2f7fe0, glow: 0xff5fa8 },
    materials: { metal: 'metal', skin: 'skin', hair: 'hair', glow: 'glow' },
    hair: { R: 1.0, L: 1.0, tie: 'cloth' },
    kit(c) {
      belt(c, 'dark');
      c.add('cloth2', stack([{ y: 0.84, rx: c.pr.hipD * 1.05, rz: c.pr.hipW * 1.05 }, { y: 0.99, rx: c.pr.hipD, rz: c.pr.hipW }], 18, { circ: 1 }), 'hips');
    },
  },
  lux: {
    body: 'woman', size: 0.98, attack: 'staff', torsoKey: 'cloth', legsKey: 'cloth2', bootsKey: 'leather', sleeves: 'cloth', glove: 'skin', dress: 0.5,
    colors: { cloth: 0xf1eee6, cloth2: 0xd9d3c6, leather: 0xb08a4a, gold: 0xe0b45a, wood: 0x8a6a3c, skin: 0xf0cdb2, hair: 0xe9c86a, glow: 0xfff0a8 },
    materials: { gold: 'gold', leather: 'leather', wood: 'cloth', skin: 'skin', hair: 'hair', glow: 'glow' },
    cape: { len: 0.42, flare: 0.1, key: 'cloth' }, hair: { back: 0.52 },
    kit(c) {
      belt(c, 'gold');
      for (let k = 0; k < 4; k++) c.add('gold', placed(SP(0.016, 8, 6), c.pr.chestD * 1.12, 1.38 - k * 0.07, 0), 'chest');
      pauldron(c, 'cloth', 'R', 0.085); pauldron(c, 'cloth', 'L', 0.085);
      staff(c, 'wood', 'glow', { len: 1.12, orb: 0.075 });
    },
  },
  annie: {
    body: 'child', size: 1.0, attack: 'staff', torsoKey: 'cloth', legsKey: 'cloth2', bootsKey: 'leather', sleeves: 'cloth', glove: 'skin', dress: 0.72,
    colors: { cloth: 0xb8232a, cloth2: 0x7a1620, leather: 0x2a1a16, wood: 0x6a4a2c, fur: 0x8a5a34, skin: 0xf2cdb5, hair: 0xd23a5e, glow: 0xff6a3a },
    materials: { leather: 'leather', wood: 'cloth', fur: 'hair', skin: 'skin', hair: 'hair', glow: 'glow' },
    hair: { R: 0.3, L: 0.3, tie: 'cloth' },
    kit(c) {
      belt(c, 'leather');
      const [hx, hy, hz] = HAND(c);
      c.add('wood', tube([hx, hy - 0.5, hz], [hx, hy + 0.78, hz], 0.015, 0.012, 8), 'handR');
      c.add('fur', placed(SP(0.075, 12, 9), hx, hy + 0.85, hz), 'handR');                                               // 杖头的小熊
      for (const sz of [-1, 1]) c.add('fur', placed(SP(0.028, 8, 6), hx - 0.01, hy + 0.91, hz + sz * 0.05), 'handR');
      for (const sz of [-1, 1]) c.add('glow', placed(SP(0.012, 6, 5), hx + 0.07, hy + 0.87, hz + sz * 0.025), 'handR');
    },
  },
  morgana: {
    body: 'woman', size: 1.06, attack: 'staff', torsoKey: 'cloth', legsKey: 'cloth2', bootsKey: 'dark', sleeves: 'cloth', glove: 'skin', dress: 0.95,
    colors: { cloth: 0x2c1844, cloth2: 0x16101f, dark: 0x14121a, gold: 0xd6b05a, wood: 0x2a2030, skin: 0xdcc6cc, hair: 0x241636, glow: 0xb06aff, wing: 0x1a1026 },
    materials: { gold: 'gold', wood: 'cloth', skin: 'skin', hair: 'hair', glow: 'glow', wing: 'cloth' },
    hair: { back: 0.5 },
    kit(c) {
      belt(c, 'gold');
      c.add('gold', lathe([[0.1, 1.78], [0.108, 1.80], [0.1, 1.83]], 16), 'head');
      staff(c, 'wood', 'glow', { len: 1.18, orb: 0.07, metal: 'gold' });
      for (const [s, sz] of [['R', 1], ['L', -1]]) {                                                               // 一对黑紫色的翅膀：一根骨头 + 五根长羽
        c.add('wing', tube([-0.10, 1.40, sz * 0.10], [-0.20, 1.54, sz * 0.38], 0.03, 0.022, 8), 'wing' + s);
        for (let k = 0; k < 5; k++) {
          const a = (k - 2) * 0.16, L = 0.62 - Math.abs(k - 2) * 0.09;
          c.add('wing', loftGeometry((t, out) => { out.set(-0.20 - 0.16 * t + 0.05 * Math.sin(t * 0.55), 1.54 + 0.10 * t - L * t * t * 0.55, sz * (0.38 + a + 0.22 * t)); }, (t) => ({ a: 0.008, bt: 0.05 * (1 - t * 0.8) * 0.4, bb: 0.05 * (1 - t * 0.8) * 0.6 }), { rings: 10, radial: 8, ref: V3(1, 0, 0) }), 'wing' + s + '2');
        }
      }
    },
    animate({ S, time, run, u }) { const f = Math.sin(time * 2.6) * (0.10 + run * 0.25) + (u.cast ? 0.35 : 0); S('wingR', -0.5 + f, 0.1, 0.15); S('wingL', 0.5 - f, -0.1, -0.15); S('wingR2', -0.25 + f * 0.7, 0, 0.2); S('wingL2', 0.25 - f * 0.7, 0, -0.2); },
  },
  blitz: {
    body: 'robot', size: 1.0, attack: 'punch', noFace: true, torsoKey: 'bronze', legsKey: 'bronze', bootsKey: 'metal', sleeves: 'bronze', glove: 'bronze',
    colors: { bronze: 0xb08a4a, metal: 0xcdd4dc, dark: 0x2a2622, glow: 0xffd84a },
    materials: { bronze: 'gold', metal: 'metal', dark: 'cloth', glow: 'glow' },
    kit(c) {
      const pr = c.pr;
      c.rb.byHeight('metal', stack([{ y: 1.08, rx: pr.waistD * 1.1, rz: pr.waistW * 1.1 }, { y: 1.2, rx: pr.waistD * 1.24, rz: pr.waistW * 1.22 }, { y: 1.36, rx: pr.chestD * 1.16, rz: pr.chestW * 1.04 }, { y: 1.48, rx: pr.chestD * 1.02, rz: pr.chestW * 0.9 }], 8, { n: 6 }), [[1.08, 'spine'], [1.31, 'chest']]);
      c.add('bronze', placed(new THREE.CylinderGeometry(0.11, 0.12, 0.2, 14), 0.005, 1.70, 0, 0, 0, Math.PI / 2), 'head');
      c.add('glow', bx(0.02, 0.05, 0.13, 0.112, 1.715, 0), 'head');
      c.add('dark', lathe([[0.13, 1.60], [0.13, 1.63]], 14).translate(0.005, 0, 0), 'head');
      pauldron(c, 'bronze', 'R', 0.15); pauldron(c, 'bronze', 'L', 0.15);
      const [hx, hy, hz] = HAND(c);
      c.add('bronze', bx(0.26, 0.24, 0.24, hx + 0.02, hy - 0.02, hz), 'handR');                                      // 右手是一只大铁拳
      for (const [s, sz] of [['R', 1], ['L', -1]]) c.add('metal', tube([0.03, 0.42, sz * 0.11], [0.03, 0.12, sz * 0.11], 0.035, 0.035, 8), 'knee' + s);
    },
  },
  leona: {
    body: 'knight', size: 1.0, attack: 'slash', torsoKey: 'cloth', legsKey: 'cloth2', bootsKey: 'metal', sleeves: 'cloth', glove: 'metal',
    colors: { cloth: 0x2b3038, cloth2: 0x3a3f48, metal: 0xd9b25e, gold: 0xe8c266, glow: 0xffc84a, leather: 0x4a2e1c, skin: 0x8a5a3c, hair: 0xd2622a },
    materials: { metal: 'gold', gold: 'gold', glow: 'glow', leather: 'leather', skin: 'skin', hair: 'hair' },
    cape: { len: 0.66, flare: 0.14, key: 'cloth2' }, hair: { back: 0.4 },
    kit(c) {
      breastplate(c, 'metal', { boxy: 2.4 }); belt(c, 'gold');
      pauldron(c, 'metal', 'R', 0.15, 'gold'); pauldron(c, 'metal', 'L', 0.15, 'gold');
      c.add('glow', placed(new THREE.CylinderGeometry(0.075, 0.075, 0.014, 16), 0, 1.585, c.pr.shoulder), 'shoulderR');         // 肩上的日轮
      c.add('glow', placed(new THREE.CylinderGeometry(0.075, 0.075, 0.014, 16), 0, 1.585, -c.pr.shoulder), 'shoulderL');
      bracer(c, 'metal', 'R'); bracer(c, 'metal', 'L');
      c.add('metal', placed(new THREE.CylinderGeometry(0.34, 0.34, 0.03, 24), 0.10, 1.06, -(c.pr.shoulder + 0.13), 0, 0, Math.PI / 2), 'elbowL');    // 左臂上的圆盾
      c.add('glow', placed(new THREE.CylinderGeometry(0.1, 0.1, 0.034, 16), 0.10, 1.06, -(c.pr.shoulder + 0.13), 0, 0, Math.PI / 2), 'elbowL');
      sword(c, 'metal', 'gold', { len: 1.0, w: 0.05, guard: 0.22 });
    },
  },
};

/** 造一位英雄的模型。team：脚下的选中圈是什么颜色 */
export function createChampion(M, defId, team) {
  const def = KITS[defId] || KITS.garen;
  const rig = buildHumanoid(makeMats(M, def), def);
  rig.ring.material.uniforms.uColor.value.copy(TEAM[team]);
  if (defId === 'jinx') {                                                     // 金克丝换武器：POP 机枪 ↔ 鱼骨头火箭筒
    const [hx, hy, hz] = HAND_R(BODIES.slim);
    rig.minigun = rig.attach('handR', [
      ...[0, 1, 2, 3, 4, 5].map((k) => { const a = k * Math.PI / 3; return tube([hx + Math.cos(a) * 0.034, hy - 0.12, hz + Math.sin(a) * 0.034], [hx + Math.cos(a) * 0.022, hy - 0.80, hz + Math.sin(a) * 0.022], 0.016, 0.012, 6); }),
      tube([hx, hy - 0.10, hz], [hx, hy - 0.20, hz], 0.07, 0.062, 10), bx(0.05, 0.16, 0.07, hx + 0.06, hy - 0.14, hz, 0, 0, -0.3),
    ], rig.mats.metal);
    rig.rocket = rig.attach('handR', [
      tube([hx, hy + 0.02, hz], [hx, hy - 0.95, hz], 0.075, 0.09, 12), lathe([[0.09, hy - 0.95], [0.12, hy - 0.99], [0.10, hy - 1.03]], 12).translate(hx, 0, hz),
      new THREE.SphereGeometry(0.03, 10, 8).translate(hx, hy + 0.04, hz), bx(0.04, 0.12, 0.06, hx + 0.08, hy - 0.2, hz),
    ], rig.mats.metal);
    rig.rocket.visible = false;
  }
  return rig;
}
