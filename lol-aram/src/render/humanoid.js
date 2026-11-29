// 人形骨架、身体零件和程序动画。盖伦、亚索、易、艾希、金克丝、拉克丝、安妮、莫甘娜、蕾欧娜都是这一副骨架；
// 每个英雄只是零件（衣服、铠甲、头发、兵器）和身材比例不一样。
// 模型坐标系：面朝 +X，右手一侧是 +Z，Y 向上，脚底在 y = 0。放成朝向 yaw 时用 group.rotation.y = -yaw。
import * as THREE from 'three';
import { RigBuilder, makeSkeleton } from '../gfx/rig.js';
import { loftGeometry } from '../gfx/loft.js';
import { stack, tube, placed, merge } from '../gfx/geo.js';
import { makeDecal } from '../gfx/decals.js';
import { TEAM } from '../gfx/materials.js';

/** 骨骼：[名字, 父骨骼, 绑定姿势下的位置] */
export const RIG = [
  ['hips', null, 0, 0.97, 0], ['spine', 'hips', 0, 1.09, 0], ['chest', 'spine', 0, 1.27, 0], ['neck', 'chest', 0, 1.50, 0], ['head', 'neck', 0, 1.57, 0],
  ['shoulderR', 'chest', 0, 1.44, 0.17], ['elbowR', 'shoulderR', 0.03, 1.18, 0.215], ['handR', 'elbowR', 0.13, 0.94, 0.235],
  ['shoulderL', 'chest', 0, 1.44, -0.17], ['elbowL', 'shoulderL', 0.03, 1.18, -0.215], ['handL', 'elbowL', 0.13, 0.94, -0.235],
  ['thighR', 'hips', 0, 0.94, 0.10], ['kneeR', 'thighR', 0.015, 0.50, 0.11], ['footR', 'kneeR', 0.03, 0.08, 0.11],
  ['thighL', 'hips', 0, 0.94, -0.10], ['kneeL', 'thighL', 0.015, 0.50, -0.11], ['footL', 'kneeL', 0.03, 0.08, -0.11],
  ['capeA', 'chest', -0.11, 1.44, 0], ['capeB', 'capeA', 0, -0.42, 0], ['capeC', 'capeB', 0, -0.40, 0],
  ['hairR', 'head', -0.06, 1.66, 0.06], ['hairR2', 'hairR', -0.04, -0.22, 0.02], ['hairL', 'head', -0.06, 1.66, -0.06], ['hairL2', 'hairL', -0.04, -0.22, -0.02],
  ['wingR', 'chest', -0.10, 1.40, 0.10], ['wingR2', 'wingR', -0.10, 0.14, 0.28], ['wingL', 'chest', -0.10, 1.40, -0.10], ['wingL2', 'wingL', -0.10, 0.14, -0.28],
];
export const BI = Object.fromEntries(RIG.map(([n], i) => [n, i]));

/** 身材：各种体型的比例（米） */
export const BODIES = {
  knight: { shoulder: 0.205, hipD: 0.135, hipW: 0.165, waistD: 0.125, waistW: 0.145, chestD: 0.135, chestW: 0.225, arm: 0.056, fore: 0.045, leg: 0.098, shin: 0.068, head: 1.0, height: 1.9 },
  lean: { shoulder: 0.18, hipD: 0.115, hipW: 0.14, waistD: 0.10, waistW: 0.12, chestD: 0.115, chestW: 0.185, arm: 0.045, fore: 0.037, leg: 0.08, shin: 0.056, head: 1.0, height: 1.82 },
  woman: { shoulder: 0.165, hipD: 0.115, hipW: 0.155, waistD: 0.09, waistW: 0.105, chestD: 0.115, chestW: 0.17, arm: 0.04, fore: 0.032, leg: 0.082, shin: 0.054, head: 1.0, height: 1.76 },
  slim: { shoulder: 0.155, hipD: 0.10, hipW: 0.14, waistD: 0.08, waistW: 0.095, chestD: 0.10, chestW: 0.155, arm: 0.036, fore: 0.03, leg: 0.072, shin: 0.05, head: 1.0, height: 1.72 },
  child: { shoulder: 0.125, hipD: 0.09, hipW: 0.115, waistD: 0.08, waistW: 0.095, chestD: 0.09, chestW: 0.12, arm: 0.034, fore: 0.03, leg: 0.068, shin: 0.052, head: 1.22, height: 1.24 },
};

// 沿着一条折线放样出来的肢体的几何，和每个关节在长度上的位置
function limbGeo(points, radii, o = {}) {
  const seg = []; let L = 0;
  for (let i = 0; i < points.length - 1; i++) { const d = Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1], points[i + 1][2] - points[i][2]); seg.push(d); L += d; }
  const fr = [0];
  for (const d of seg) fr.push(fr[fr.length - 1] + d / L);
  const radius = (t) => { let k = 0; while (k < fr.length - 2 && t > fr[k + 1]) k++; const u = (t - fr[k]) / (fr[k + 1] - fr[k]); return radii[k] + (radii[k + 1] - radii[k]) * u; };
  const at = (t) => { let s = t * L, k = 0; while (k < seg.length - 1 && s > seg[k]) { s -= seg[k]; k++; } const u = s / seg[k]; return points[k].map((v, i) => v + (points[k + 1][i] - v) * u); };
  const g = loftGeometry((t, out) => out.set(...at(t)), (t) => ({ a: radius(t) * (o.flat ?? 1), bt: radius(t), bb: radius(t) }), { rings: o.rings ?? 12, radial: o.radial ?? 12, caps: [true, true] });
  return { g, fr };
}

/** 一片布：从上往下的一排排横截面，每排绕到背后去。v 是从上往下的进度，贴图坐标的 y 就是它 */
export function sheet(rows, o = {}) {
  const NU = o.nu ?? 16, NV = rows.length - 1, pos = [], uv = [], idx = [];
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const r = rows[j], u = (i / NU) * 2 - 1, a = u * (r.spread ?? 1.0);
    const fold = Math.sin(u * Math.PI * (o.folds ?? 0) + j * 0.7) * (o.fold ?? 0) * (j / NV);
    pos.push(r.x - Math.cos(a) * (r.d + fold) + (r.twist ? u * r.twist : 0), r.y, Math.sin(a) * (r.w + fold));
    uv.push(i / NU, j / NV);
  }
  const R = NU + 1;
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * R + i, b = a + 1, c = a + R, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const sphere = (r, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h);
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/**
 * 造一个人形。
 * @param {object} o { body 身材, dress 裙摆的长短 0..1, sleeves 袖子 (cloth 材质的键), bareArm, legsKey, bootsKey, cape, hair, kit(ctx, B, pr) 英雄自己的零件, size }
 */
export function buildHumanoid(mats, o) {
  const pr = BODIES[o.body], skel = makeSkeleton(RIG), rb = new RigBuilder(BI), B = skel.B;
  const K = mats.keys;
  const add = (key, g, bone) => rb.add(key, g, bone);
  const H = pr.height / 1.9;                                   // 身高换算

  // ———— 躯干 ————
  rb.byHeight(o.torsoKey || 'cloth', stack([
    { y: 0.84, rx: pr.hipD, rz: pr.hipW }, { y: 0.98, rx: pr.hipD * 0.96, rz: pr.hipW * 0.95 }, { y: 1.09, rx: pr.waistD, rz: pr.waistW }, { y: 1.22, rx: pr.waistD * 1.12, rz: pr.waistW * 1.18 },
    { y: 1.35, rx: pr.chestD, rz: pr.chestW }, { y: 1.45, rx: pr.chestD * 0.92, rz: pr.chestW * 0.96 }, { y: 1.52, rx: pr.chestD * 0.55, rz: pr.chestW * 0.42 },
  ], 22, { circ: 1.05 }), [[0.84, 'hips'], [1.04, 'spine'], [1.31, 'chest']]);
  if (o.dress) {                                               // 裙摆：从腰往下越来越宽，绑在髋上（走路时跟着胯，不跟腿）
    const L = 0.86 - o.dress * 0.62;
    rb.byHeight(o.dressKey || o.torsoKey || 'cloth', stack([{ y: L, rx: pr.hipD + 0.10 * o.dress + 0.02, rz: pr.hipW + 0.14 * o.dress + 0.03 }, { y: 0.70, rx: pr.hipD + 0.06 * o.dress, rz: pr.hipW + 0.09 * o.dress }, { y: 0.92, rx: pr.hipD * 0.98, rz: pr.hipW * 0.98 }, { y: 1.02, rx: pr.waistD, rz: pr.waistW }], 22, { circ: 1.1 }), [[0.84, 'hips'], [1.0, 'spine']]);
  }
  // ———— 脖子、头 ————
  const hs = pr.head, hx = 0.008;
  if (!o.noFace) {
  add('skin', tube([0, 1.47, 0], [0, 1.60, 0], 0.056, 0.05, 12), 'neck');
  add('skin', placed(sphere(1, 20, 14), hx, 1.705, 0, 0, 0, 0, 0.092 * hs, 0.112 * hs, 0.084 * hs), 'head');
  add('skin', placed(sphere(1, 12, 8), hx + 0.078, 1.678, 0, 0, 0, 0, 0.034 * hs, 0.04 * hs, 0.05 * hs), 'head');          // 下巴
  add('skin', placed(sphere(1, 10, 8), hx + 0.088, 1.708, 0, 0, 0, 0, 0.018 * hs, 0.022 * hs, 0.014 * hs), 'head');         // 鼻子
  // 眼白、眼珠、眉毛、耳朵、嘴：都是贴着头骨表面的小零件，在游戏镜头里看不清，在头像里看得清
  for (const sz of [-1, 1]) {
    add('eyeWhite', placed(sphere(1, 10, 8), hx + 0.0755, 1.727, sz * 0.034 * hs, 0, 0, 0, 0.0095 * hs, 0.0085 * hs, 0.0115 * hs), 'head');
    add('iris', placed(sphere(1, 8, 6), hx + 0.084, 1.7265, sz * 0.0345 * hs, 0, 0, 0, 0.004 * hs, 0.0058 * hs, 0.0058 * hs), 'head');
    add('skin', placed(sphere(1, 10, 8), hx + 0.074, 1.7315, sz * 0.034 * hs, 0, 0, 0, 0.0098 * hs, 0.0092 * hs, 0.0125 * hs), 'head');   // 上眼皮：盖住眼珠的上半截
    add('brow', placed(new THREE.BoxGeometry(0.008, 0.0055, 0.034 * hs), hx + 0.0805, 1.7445, sz * 0.036 * hs, -sz * 0.14, -sz * 0.35, 0), 'head');
    add('skin', placed(sphere(1, 8, 6), hx - 0.004, 1.702, sz * 0.088 * hs, 0, 0, 0, 0.012 * hs, 0.026 * hs, 0.012 * hs), 'head');
  }
  add('lip', placed(new THREE.BoxGeometry(0.006, 0.005, 0.036 * hs), hx + 0.0845, 1.664, 0), 'head');
  }
  // ———— 手臂 ————
  for (const [s, sz] of [['R', 1], ['L', -1]]) {
    const arm = limbGeo([[0, 1.44, sz * pr.shoulder], [0.03, 1.18, sz * (pr.shoulder + 0.045)], [0.13, 0.94, sz * (pr.shoulder + 0.065)]], [pr.arm, pr.fore * 1.1, pr.fore], { rings: 14, radial: 12 });
    rb.byParam(o.sleeves || 'skin', arm.g, [[0, 'shoulder' + s], [0.5, 'elbow' + s]], 0.09);
    add(o.glove || 'skin', placed(sphere(1, 12, 8), 0.17, 0.905, sz * (pr.shoulder + 0.068), 0, 0, 0, 0.052, 0.042, 0.03), 'hand' + s);
  }
  // ———— 腿、鞋 ————
  for (const [s, sz] of [['R', 1], ['L', -1]]) {
    const leg = limbGeo([[0, 0.96, sz * 0.10], [0.015, 0.50, sz * 0.11], [0.03, 0.10, sz * 0.11]], [pr.leg, pr.shin * 1.12, pr.shin], { rings: 14, radial: 12, flat: 1.06 });
    rb.byParam(o.legsKey || 'cloth2', leg.g, [[0, 'thigh' + s], [0.5, 'knee' + s]], 0.09);
    add(o.bootsKey || 'leather', placed(new THREE.BoxGeometry(0.21, 0.085, 0.095), 0.065, 0.0425, sz * 0.11, 0, 0, 0), 'foot' + s);
    add(o.bootsKey || 'leather', tube([0.03, 0.30, sz * 0.11], [0.03, 0.07, sz * 0.11], pr.shin * 1.12, pr.shin * 1.25, 12), 'knee' + s);
  }
  // ———— 披风 ————
  if (o.cape) {
    const len = o.cape.len ?? 0.62, rows = [];
    for (let j = 0; j <= 8; j++) { const v = j / 8; rows.push({ y: 1.47 - len * v, w: 0.17 + (o.cape.flare ?? 0.12) * v, d: 0.11 + 0.10 * v + 0.03 * Math.sin(v * 3), x: -0.02, spread: 1.25 - 0.25 * v, twist: 0 }); }
    rb.byParam(o.cape.key || 'cloth2', sheet(rows, { folds: 5, fold: 0.02, nu: 18 }), [[0, 'chest'], [0.36, 'capeA'], [0.66, 'capeB'], [0.9, 'capeC']], 0.1);
  }
  // ———— 头发 ————
  const hairKey = o.hairKey || 'hair';
  if (o.hair && o.hair.cap !== false) {
    add(hairKey, placed(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), hx - 0.008, 1.712, 0, 0, 0, -0.25, 0.099 * hs, 0.12 * hs, 0.091 * hs), 'head');
  }
  if (o.hair && o.hair.back) {
    const L = o.hair.back, rows = [];
    for (let j = 0; j <= 7; j++) { const v = j / 7; rows.push({ y: 1.74 - L * v, w: 0.085 + 0.035 * v, d: 0.05 + 0.05 * v, x: -0.055 - 0.02 * Math.sin(v * 2), spread: 1.15 }); }
    rb.byParam(hairKey, sheet(rows, { folds: 4, fold: 0.014, nu: 14 }), [[0, 'head'], [0.3, 'capeA'], [0.62, 'capeB'], [0.9, 'capeC']], 0.08);
  }
  for (const s of ['R', 'L']) if (o.hair && o.hair[s]) {       // 一条辫子 / 马尾：两节
    const L = o.hair[s], sz = s === 'R' ? 1 : -1;
    add(hairKey, placed(sphere(0.048 * hs, 12, 8), -0.06, 1.665, sz * 0.062), 'hair' + s);
    add(hairKey, tube([-0.06, 1.665, sz * 0.062], [-0.10, 1.665 - L * 0.55, sz * 0.075], 0.042 * hs, 0.032 * hs, 10), 'hair' + s);
    add(hairKey, tube([-0.10, 1.665 - L * 0.55, sz * 0.075], [-0.125, 1.665 - L, sz * 0.085], 0.032 * hs, 0.016 * hs, 10), 'hair' + s + '2');
    add(o.hair.tie || 'dark', tube([-0.088, 1.665 - L * 0.5, sz * 0.072], [-0.098, 1.665 - L * 0.58, sz * 0.077], 0.04 * hs, 0.04 * hs, 10), 'hair' + s);
  }
  if (o.kit) o.kit({ rb, add, B, pr, limbGeo, sheet, K, hs });

  const [geo, keys] = rb.build();
  geo.computeBoundingSphere();
  const mesh = new THREE.SkinnedMesh(geo, keys.map((k) => mats[k] || mats.dark));
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  const body = new THREE.Group();
  body.add(mesh);
  mesh.add(skel.root);
  body.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(skel.list));

  const group = new THREE.Group();
  const tilt = new THREE.Group();                 // 被击飞、倒地时整个人绕它转
  group.add(tilt); tilt.add(body);
  const ring = makeDecal({ color: TEAM[0].clone(), ring: 0.9, ringW: 0.07, opacity: 0.9 });
  ring.position.y = 0.045; ring.scale.setScalar(0.5 * (o.size || 1));
  group.add(ring);
  group.scale.setScalar(o.size || 1);
  const rest = skel.list.map((b) => b.position.clone());

  /** 另起一个蒙皮网格，整件东西绑在一根骨头上（金克丝的两件兵器要换着拿） */
  function attach(bone, geos, mat) {
    const g = merge(geos), n = g.attributes.position.count, idx = new Uint16Array(n * 4), w = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { idx[i * 4] = BI[bone]; w[i * 4] = 1; }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));
    const m = new THREE.SkinnedMesh(g, mat);
    m.castShadow = true; m.frustumCulled = false;
    body.add(m);
    m.bind(mesh.skeleton, mesh.bindMatrix);
    return m;
  }

  const anim = { phase: 0, atk: null, flinch: 0, dead: 0, fade: 1, sit: false };
  const S = (name, x, y, z) => { B[name].rotation.set(x, y, z); };

  /** 把这个英雄此刻的状态写进骨骼。u 是游戏里的那个单位 */
  function pose(u, time, dt) {
    for (let i = 0; i < skel.list.length; i++) { skel.list[i].rotation.set(0, 0, 0); skel.list[i].position.copy(rest[i]); }
    tilt.rotation.set(0, 0, 0); tilt.position.set(0, 0, 0);
    if (!u) return;
    const speed = Math.hypot(u.vx || 0, u.vz || 0), run = Math.min(1, speed / 360), t = time + (u.id || 0) * 0.37;
    anim.phase += dt * (u.moving ? 5.5 + speed * 0.011 : 2.0);
    const ph = anim.phase, sw = Math.sin(ph), cw = Math.cos(ph);
    const held = u.cc.stun || u.cc.air, dashing = !!u.dash;

    // 呼吸和走路的底子
    B.hips.position.y += Math.abs(sw) * 0.022 * run;
    S('hips', 0, sw * 0.10 * run, 0);
    S('spine', 0, -sw * 0.07 * run, 0.05 * run + 0.012 * Math.sin(t * 1.7) + (dashing ? 0.3 : 0));
    S('chest', 0, -sw * 0.13 * run, -0.03 * run - 0.01 * Math.sin(t * 1.7));
    S('neck', 0, 0, 0); S('head', 0, 0, -0.02);
    for (const [s, off] of [['R', 0], ['L', Math.PI]]) {
      const a = Math.sin(ph + off), legSwing = a * 0.52 * run * (held ? 0.15 : 1), knee = -(0.05 + Math.max(0, -Math.sin(ph + off + 0.5)) * 0.95 * run) * (held ? 0.2 : 1);
      S('thigh' + s, 0, 0, legSwing + (anim.sit ? 1.35 : 0));
      S('knee' + s, 0, 0, knee - (anim.sit ? 1.5 : 0));
      S('foot' + s, 0, 0, -legSwing * 0.45 - knee * 0.55 + (anim.sit ? 0.3 : 0));
      S('shoulder' + s, 0, 0, -a * 0.38 * run + (anim.sit ? 0.8 : 0));
      S('elbow' + s, 0, 0, 0.28 + Math.max(0, a) * 0.2 * run);
    }
    // 披风、头发：风和跑动带起来
    const wind = Math.sin(t * 1.9) * 0.05 + Math.sin(t * 3.1 + 1) * 0.025;
    S('capeA', wind * 0.5, 0, 0.10 + run * 0.55 + wind); S('capeB', wind, 0, 0.06 + run * 0.35 + wind * 1.4); S('capeC', wind, 0, 0.03 + run * 0.2 + wind * 1.8);
    for (const s of ['R', 'L']) { S('hair' + s, wind * 0.6 + Math.sin(ph * 0.5) * 0.06 * run, 0, 0.12 + run * 0.5 + wind); S('hair' + s + '2', wind, 0, 0.08 + run * 0.3 + wind * 1.3); }
    if (u.spin) tilt.rotation.y = u.spin;
    if (held) { S('head', 0, 0, 0.30 + Math.sin(t * 5) * 0.05); S('spine', 0, Math.sin(t * 4) * 0.08, 0.14); S('shoulderR', 0, 0, -0.15); S('shoulderL', 0, 0, -0.15); }
    if (u.recall) { S('head', 0, 0, 0.42); S('shoulderR', 0, -0.9, 1.25); S('elbowR', 0, 0, 1.9); S('shoulderL', 0, 0.9, 1.25); S('elbowL', 0, 0, 1.9); B.hips.position.y -= 0.34; for (const s of ['R', 'L']) { S('thigh' + s, 0, 0, 1.25); S('knee' + s, 0, 0, -1.9); } }
    if (anim.sit) { S('shoulderR', 0, 0, 1.3); S('elbowR', 0, 0, 0.5); S('shoulderL', 0, 0, 1.3); S('elbowL', 0, 0, 0.5); S('spine', 0, 0, 0.35); }

    // 出手：普通攻击的前摇 + 收招
    if (u.cast && u.cast.type === 'attack' && !anim.atk) anim.atk = { t0: time, dur: u.cast.total, total: 0.42 };
    if (anim.atk) {
      const a = anim.atk, k = (time - a.t0) / a.total;
      if (k >= 1) anim.atk = null;
      else {
        const w = Math.min(1, k * a.total / Math.max(0.08, a.dur));       // 前摇里的进度 0..1
        const rec = k < w ? 0 : ease((k - w) / Math.max(0.05, 1 - w));    // 收招
        const style = o.attack || 'slash';
        let arm = 0, twist = 0, off = 0, head = 0, back = 0;
        if (style === 'slash') { arm = w < 1 ? 0.35 + 1.35 * ease(w) : lerp(-0.75, 0, rec); twist = w < 1 ? 0.55 * ease(w) : lerp(-0.7, 0, rec); head = w < 1 ? -0.3 * ease(w) : lerp(0.35, 0, rec); back = w < 1 ? -0.18 * ease(w) : lerp(0.16, 0, rec); }
        else if (style === 'thrust') { arm = w < 1 ? 0.9 + 0.7 * ease(w) : lerp(1.75, 0, rec); off = w < 1 ? -0.5 * ease(w) : lerp(0.25, 0, rec); head = w < 1 ? -0.4 * ease(w) : lerp(0.4, 0, rec); }
        else if (style === 'bow') { arm = 1.5; off = w < 1 ? 1.15 + 0.15 * ease(w) : lerp(0.6, 0, rec); }
        else if (style === 'gun') { arm = 1.42; off = 1.32; head = -0.12; back = w < 1 ? 0 : -0.06 * (1 - rec); }
        else if (style === 'staff') { arm = w < 1 ? 0.5 + 0.95 * ease(w) : lerp(1.5, 0, rec); off = 0.55; head = -0.1; }
        else if (style === 'punch') { arm = w < 1 ? -0.5 * ease(w) : lerp(1.55, 0, rec); off = w < 1 ? 0.3 * ease(w) : -0.25 * (1 - rec); head = w < 1 ? 0.25 * ease(w) : lerp(-0.35, 0, rec); }
        else if (style === 'upper') { arm = w < 1 ? -0.6 * ease(w) : lerp(2.5, 0, rec); head = w < 1 ? 0.35 * ease(w) : lerp(-0.3, 0, rec); }
        const R = B.shoulderR, L = B.shoulderL;
        R.rotation.z = arm; R.rotation.y = -twist * 0.5;
        if (style === 'bow') { L.rotation.z = arm; L.rotation.y = -0.12; B.elbowL.rotation.z = 0.05; B.elbowR.rotation.z = -1.25 + 1.25 * (w < 1 ? ease(w) : 1); }
        else { L.rotation.z = off; B.elbowR.rotation.z = style === 'slash' ? 0.25 : style === 'gun' ? 0.05 : 0.1; }
        B.chest.rotation.y = twist; B.head.rotation.y = -twist * 0.6; B.head.rotation.z += head; B.spine.rotation.z += back;
      }
    }
    // 施法：举手。大招（第 4 个技能）是双手高举
    if (u.cast && u.cast.type === 'spell') {
      const k = 1 - u.cast.t / Math.max(0.01, u.cast.total), i = u.cast.i, big = i === 3, rise = ease(k);
      B.shoulderR.rotation.z = lerp(B.shoulderR.rotation.z, big ? 2.5 : 1.45 + i * 0.1, rise);
      B.shoulderR.rotation.y = lerp(B.shoulderR.rotation.y, -0.35, rise);
      B.shoulderL.rotation.z = lerp(B.shoulderL.rotation.z, big ? 2.3 : 0.5 + i * 0.25, rise);
      B.elbowR.rotation.z = 0.15; B.elbowL.rotation.z = 0.35;
      B.spine.rotation.z += (big ? -0.2 : -0.06) * rise; B.head.rotation.z -= 0.15 * rise;
    }
    // 挨打：往后一缩
    if (anim.flinch > 0) { B.spine.rotation.z -= 0.22 * anim.flinch; B.head.rotation.z -= 0.2 * anim.flinch; }
    // 击飞：整个人向后仰，离地
    if (u.cc.air) { tilt.rotation.z = -0.75; tilt.position.y = Math.min(2.2, (u.cc.airH || 120) / 100); }
    // 倒地
    if (anim.dead > 0) { const d = ease(anim.dead); tilt.rotation.z = 1.45 * d; tilt.position.y = 0.12 * d; B.head.rotation.z = 0.2 * d; }
    if (o.animate) o.animate({ B, S, u, time, dt, ph, run, t, anim, lerp, ease });
  }

  return { group, tilt, body, mesh, ring, B, pose, anim, mats, o, pr, attach };
}
