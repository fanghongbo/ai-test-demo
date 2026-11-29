// 桥两侧的巨型雕像：守桥的武士、弓手、法师、君王。风化的花岗岩，肩头头顶积着雪，手里的兵器插在基座上
import * as THREE from 'three';
import { merge, placed, tube, stack, lathe, boxUv } from '../gfx/geo.js';
import { loftGeometry } from '../gfx/loft.js';

export const STATUE_SCALE = 3.3;               // 比真人放大多少倍
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const sphere = (r, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h);

// 一截手脚：上下粗细不一样的圆台，关节处垫一个圆球
function limb(a, b, ra, rb, out, joint = 0) {
  out.push(tube(a, b, ra, rb, 14));
  if (joint) out.push(placed(sphere(joint, 14, 10), b[0], b[1], b[2]));
}

// 披风：从两肩绕过背后垂下来的一片壳，越往下越宽，带几道褶子
function cloak(o) {
  const NU = 22, NV = 16, pos = [], nrm = [], idx = [];
  const P = (u, v, side, t) => {
    const ang = (u - 0.5) * Math.PI * 1.45, rx = o.d0 + (o.d1 - o.d0) * v, rz = o.w0 + (o.w1 - o.w0) * v;
    const fold = Math.sin(u * Math.PI * o.folds + v * 0.9) * (0.02 + 0.06 * v), k = 1 + fold / Math.max(rx, rz);
    const nx = -Math.cos(ang) / rx, nz = Math.sin(ang) / rz, L = Math.hypot(nx, nz);
    t.set(-Math.cos(ang) * rx * k + (nx / L) * side * o.t * 0.5, o.y0 - (o.y0 - o.y1) * v, Math.sin(ang) * rz * k + (nz / L) * side * o.t * 0.5);
    return t;
  };
  const a = V(0, 0, 0), b = V(0, 0, 0), p0 = V(0, 0, 0), p1 = V(0, 0, 0);
  const N = (u, v, side) => {
    P(u + 0.01, v, side, p0); P(u - 0.01, v, side, p1); a.subVectors(p0, p1);
    P(u, v + 0.01, side, p0); P(u, v - 0.01, side, p1); b.subVectors(p0, p1);
    return a.cross(b).normalize();
  };
  const R = NU + 1, N2 = R * (NV + 1);
  for (const side of [1, -1]) for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const p = P(i / NU, j / NV, side, p0), n = N(i / NU, j / NV, side); pos.push(p.x, p.y, p.z); nrm.push(n.x, n.y, n.z); }
  for (let s = 0; s < 2; s++) for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const q = s * N2 + j * R + i, r = q + 1, c = q + R, d = c + 1;
    if (s === 0) idx.push(q, c, r, r, c, d); else idx.push(q, r, c, r, d, c);
  }
  const stitch = (p, q) => idx.push(p, p + N2, q, q, p + N2, q + N2);
  for (let i = 0; i < NU; i++) { stitch(i, i + 1); stitch(NV * R + i, NV * R + i + 1); }
  for (let j = 0; j < NV; j++) { stitch(j * R, (j + 1) * R); stitch(j * R + NU, (j + 1) * R + NU); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  g.setIndex(idx);
  return g.toNonIndexed();
}

// 头盔翼：从盔侧往后上方掠出去的两片薄刃
function wings(out, x, y, z, len, chord) {
  for (const sz of [-1, 1]) for (const k of [0, 1]) {
    out.push(loftGeometry((t, o) => { const a = t * (1.9 - k * 0.5); o.set(x - len * (1 - k * 0.3) * Math.sin(a) * 0.62, y + len * (1 - k * 0.38) * (Math.cos(a * 0.62) * 0.95 - 0.1) * t + t * t * 0.1, z + sz * (0.06 + t * (0.22 - k * 0.04))); }, (t) => ({ a: 0.018 * (1 - t * 0.7), bt: chord * (1 - k * 0.4) * (1 - t * 0.75) * 0.42, bb: chord * (1 - k * 0.4) * (1 - t * 0.75) * 0.58 }), { rings: 14, radial: 12, ref: V(0, 0, 1) }));
  }
}

/** 一座雕像（局部坐标：面朝 +X，脚底 y = 0）。kind：knight 武士 / archer 弓手 / mage 法师 / sovereign 君王 */
export function statueGeo(kind) {
  const G = [];
  const wide = kind === 'knight' ? 1.14 : kind === 'sovereign' ? 1.06 : 0.96, hipY = 1.00;
  // 腿
  for (const sz of [-1, 1]) {
    const hx = sz > 0 ? 0.10 : -0.14, hz = sz * 0.13 * wide, kx = hx + (sz > 0 ? -0.08 : 0.12), kz = sz * 0.14 * wide;
    limb([hx, hipY, hz], [kx, 0.52, kz], 0.105, 0.082, G, 0.088);
    limb([kx, 0.52, kz], [kx + 0.02, 0.10, kz], 0.086, 0.062, G);
    G.push(placed(new THREE.BoxGeometry(0.26, 0.11, 0.15), kx + 0.08, 0.055, kz));
    if (kind === 'knight') G.push(placed(sphere(0.07, 12, 8), kx + 0.06, 0.53, kz, 0, 0, 0, 0.8, 1, 1.1));
  }
  // 腰、战裙、胸
  G.push(stack([{ y: 0.94, rx: 0.17, rz: 0.19 }, { y: 1.06, rx: 0.16, rz: 0.185 }, { y: 1.14, rx: 0.15, rz: 0.17 }], 18, { circ: 1.1 }));
  if (kind === 'knight' || kind === 'sovereign') for (let k = 0; k < 3; k++) G.push(stack([{ y: 0.80 + k * 0.06, rx: 0.205 - k * 0.012, rz: 0.225 - k * 0.012 }, { y: 0.90 + k * 0.06, rx: 0.19 - k * 0.012, rz: 0.215 - k * 0.012 }], 18, { circ: 1.3 }));
  G.push(stack(kind === 'mage' || kind === 'archer'
    ? [{ y: 1.12, rx: 0.15, rz: 0.17 }, { y: 1.26, rx: 0.15, rz: 0.175 }, { y: 1.40, rx: 0.14, rz: 0.185 }, { y: 1.50, rx: 0.10, rz: 0.16 }]
    : [{ y: 1.12, rx: 0.155, rz: 0.165 }, { y: 1.24, rx: 0.175, rz: 0.195 }, { y: 1.36, rx: 0.185, rz: 0.235 * wide }, { y: 1.46, rx: 0.16, rz: 0.245 * wide }, { y: 1.53, rx: 0.10, rz: 0.185 * wide }], 22, { circ: 1.15, n: 2.3 }));
  // 脖子和头
  G.push(tube([0, 1.50, 0], [0, 1.62, 0], 0.062, 0.058, 12));
  const hx = kind === 'sovereign' ? 0.02 : 0.05;
  G.push(placed(sphere(1, 22, 16), hx, 1.73, 0, 0, 0, 0, 0.105, 0.125, 0.095));
  G.push(placed(sphere(1, 12, 8), hx + 0.095, 1.715, 0, 0, 0, 0, 0.03, 0.03, 0.02));
  G.push(placed(sphere(1, 12, 8), hx + 0.065, 1.765, 0, 0, 0, 0, 0.045, 0.018, 0.085));
  if (kind === 'knight') {
    G.push(placed(new THREE.SphereGeometry(1, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), hx, 1.745, 0, 0, 0, 0, 0.118, 0.135, 0.108));
    for (const sz of [-1, 1]) G.push(placed(new THREE.BoxGeometry(0.17, 0.17, 0.03), hx + 0.02, 1.665, sz * 0.092, 0, 0, sz * 0.12));
    G.push(placed(new THREE.BoxGeometry(0.03, 0.07, 0.21), hx + 0.088, 1.745, 0));
    G.push(placed(new THREE.CylinderGeometry(0.012, 0.03, 0.15, 6), hx - 0.03, 1.92, 0));
    wings(G, hx - 0.04, 1.80, 0.07, 0.62, 0.16);
  } else if (kind === 'sovereign') {
    G.push(lathe([[0.112, 1.79], [0.118, 1.80], [0.113, 1.86], [0.1, 1.885]], 16).translate(hx, 0, 0));
    for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2; G.push(placed(new THREE.ConeGeometry(0.022, 0.08, 4), hx + Math.cos(a) * 0.105, 1.92, Math.sin(a) * 0.105)); }
  } else G.push(loftGeometry((t, o) => o.set(hx + 0.10 - t * 0.26, 1.86 - t * t * 0.30, 0), (t) => ({ a: 0.02 + t * 0.05, bt: 0.135 * (1 - t * 0.25) * (1 - Math.max(0, t - 0.8) * 4), bb: 0.13 * (1 - t * 0.2) }), { rings: 12, radial: 14, ref: V(0, 0, 1) }));
  // 肩甲
  for (const sz of [-1, 1]) {
    const pz = sz * 0.215 * wide;
    if (kind === 'knight' || kind === 'sovereign') {
      G.push(placed(sphere(1, 20, 14), 0, 1.50, pz, 0, 0, 0, 0.17, 0.15, 0.135));
      for (let k = 0; k < 2; k++) G.push(placed(new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), 0, 1.44 - k * 0.05, pz + sz * 0.012, 0, 0, 0, 0.185 - k * 0.012, 0.13, 0.15 - k * 0.01));
    } else G.push(placed(sphere(0.11, 16, 12), 0, 1.50, pz));
  }
  // 手臂和手里的东西
  if (kind === 'archer') {
    limb([0, 1.47, -0.22], [0.16, 1.20, -0.25], 0.075, 0.062, G, 0.066); limb([0.16, 1.20, -0.25], [0.30, 1.02, -0.12], 0.062, 0.05, G);
    limb([0, 1.47, 0.22], [0.12, 1.18, 0.26], 0.075, 0.062, G, 0.066); limb([0.12, 1.18, 0.26], [0.30, 1.06, 0.10], 0.062, 0.05, G);
    // 弓：竖着立在身前
    G.push(loftGeometry((t, o) => { const a = (t - 0.5) * 2.0; o.set(0.33 + (1 - a * a) * 0.10, 0.55 + t * 1.32, 0.02); }, () => ({ a: 0.014, bt: 0.014, bb: 0.014 }), { rings: 20, radial: 8 }));
    G.push(tube([0.33, 0.56, 0.02], [0.33, 1.86, 0.02], 0.005, 0.005, 5));
    G.push(placed(new THREE.CylinderGeometry(0.07, 0.06, 0.5, 12), -0.16, 1.30, 0.05, 0, 0, 0.32));
    for (let k = 0; k < 5; k++) G.push(placed(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 4), -0.26 + (k % 2) * 0.03, 1.66, -0.03 + k * 0.036, 0, 0, 0.32));
  } else if (kind === 'mage') {
    limb([0, 1.47, -0.22], [0.10, 1.18, -0.25], 0.075, 0.062, G, 0.066); limb([0.10, 1.18, -0.25], [0.18, 0.98, -0.16], 0.062, 0.05, G);
    limb([0, 1.47, 0.22], [0.12, 1.20, 0.27], 0.075, 0.062, G, 0.066); limb([0.12, 1.20, 0.27], [0.34, 1.12, 0.16], 0.062, 0.05, G);
    // 法杖：立在身侧，顶上一颗宝珠
    G.push(tube([0.36, -0.05, 0.18], [0.34, 1.96, 0.13], 0.022, 0.018, 10));
    G.push(placed(sphere(0.085, 18, 12), 0.34, 2.03, 0.13));
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; G.push(placed(new THREE.ConeGeometry(0.018, 0.16, 4), 0.34 + Math.cos(a) * 0.10, 2.03, 0.13 + Math.sin(a) * 0.10, Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2)); }
  } else {
    // 双手拄着一把插在地上的大剑
    for (const sz of [-1, 1]) {
      limb([0, 1.47, sz * 0.22 * wide], [0.10, 1.18, sz * 0.255], 0.082, 0.068, G, 0.07);
      limb([0.10, 1.18, sz * 0.255], [0.36, 1.04, sz * 0.055], 0.068, 0.054, G);
      G.push(placed(sphere(0.062, 12, 8), 0.37, 1.04, sz * 0.055, 0, 0, 0, 1.1, 0.9, 0.9));
    }
    const sw = kind === 'sovereign' ? 0.86 : 1.0;
    G.push(placed(new THREE.CylinderGeometry(0.026, 0.105 * sw, 1.28, 4), 0.40, 0.42, 0, 0, 0, 0, 0.36, 1, 1));
    G.push(placed(new THREE.BoxGeometry(0.06, 0.05, 0.62 * sw), 0.40, 1.07, 0));
    G.push(placed(new THREE.CylinderGeometry(0.034, 0.03, 0.22, 10), 0.40, 1.19, 0));
    G.push(placed(sphere(0.055, 12, 8), 0.40, 1.32, 0));
    if (kind === 'knight') {
      G.push(placed(new THREE.BoxGeometry(0.05, 0.95, 0.52), 0.52, 0.50, -0.40, 0.16, 0.30, 0.10));
      G.push(placed(new THREE.BoxGeometry(0.03, 0.55, 0.12), 0.556, 0.55, -0.40, 0.16, 0.30, 0.10));
    }
  }
  if (kind !== 'archer') G.push(cloak({ y0: 1.50, y1: kind === 'mage' ? 0.12 : 0.34, w0: 0.20, w1: kind === 'mage' ? 0.40 : 0.34, d0: 0.10, d1: kind === 'mage' ? 0.40 : 0.26, folds: 5, t: 0.045 }));
  const body = boxUv(merge(G), 1.3);
  body.scale(STATUE_SCALE, STATUE_SCALE, STATUE_SCALE);
  body.translate(0.25, 1.46, 0);
  // 基座：三层方形石座
  const plinth = boxUv(merge([
    placed(new THREE.BoxGeometry(3.1, 0.34, 3.1), 0.25, 0.17, 0),
    placed(new THREE.BoxGeometry(2.6, 0.40, 2.6), 0.25, 0.54, 0),
    placed(new THREE.BoxGeometry(2.2, 0.62, 2.2), 0.25, 1.05, 0),
    placed(new THREE.BoxGeometry(2.42, 0.10, 2.42), 0.25, 1.41, 0),
  ]), 2.4);
  return { body, plinth };
}

/** 雕像脚下从桥侧探出去的石台 */
export function bastionGeo() {
  // 从深渊里立起来的一根八棱石墩，顶上三层线脚，再压一块方板
  const shaft = stack([{ y: -46, rx: 1.5, rz: 1.9 }, { y: -8, rx: 1.9, rz: 2.2 }, { y: 0.1, rx: 2.2, rz: 2.4 }], 8, { n: 5 });
  const rings = merge([0.12, 0.36, 0.6].map((y, k) => stack([{ y, rx: 2.25 + k * 0.14, rz: 2.45 + k * 0.14 }, { y: y + 0.18, rx: 2.25 + k * 0.14, rz: 2.45 + k * 0.14 }], 8, { n: 5 })));
  const cap = stack([{ y: 0.78, rx: 2.75, rz: 2.9 }, { y: 0.95, rx: 2.75, rz: 2.9 }], 8, { n: 6 });
  return boxUv(merge([shaft, rings, cap]), 5);
}
