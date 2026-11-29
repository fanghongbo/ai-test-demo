// 嚎哭深渊：一座横跨冰渊的巨桥。桥面、檐口、栏杆、桥拱、桥墩、两头的城门、两侧的冰崖、深渊和远处的冰柱
import * as THREE from 'three';
import { halfWidthAt } from '../core/const.js';
import { fbm2 } from '../core/mathx.js';
import { sweep, slab, boxUv, merge, placed, stack } from '../gfx/geo.js';
import { statueGeo, bastionGeo } from './statues.js';

export const X0 = -92, X1 = 92;
export const hw = (x) => halfWidthAt(x * 100) / 100;        // 桥面在 x 处的半宽（米）
const dhw = (x) => (hw(x + 0.05) - hw(x - 0.05)) / 0.1;
const PIER = 13, PIERS = 14;

// 沿着某一侧桥沿的标架：p 在桥沿上，n 朝桥外，b 朝上。截面沿 n → b 扫出来的面朝外，所以路径的方向和哪一侧是绑定的
function edgeFrames(s, x0, x1, step, y, out = 0) {
  const n = Math.max(2, Math.ceil(Math.abs(x1 - x0) / step) + 1), fr = [];
  for (let i = 0; i < n; i++) {
    const x = x0 + (x1 - x0) * i / (n - 1), d = dhw(x), o = Math.hypot(d, 1);
    fr.push({ p: new THREE.Vector3(x, y, s * (hw(x) + out)), n: new THREE.Vector3(-d / o, 0, s / o), b: new THREE.Vector3(0, 1, 0) });
  }
  return fr;
}
const walk = (s) => (s > 0 ? [X1, X0] : [X0, X1]);        // +z 那一侧从右往左扫，−z 那一侧从左往右扫
const yawAt = (s, x) => -Math.atan(s * dhw(x));           // 让盒子的 x 轴贴着桥沿

function deckGeo() {
  const NX = 320, NZ = 24, pos = [], uv = [], idx = [];
  for (let i = 0; i <= NX; i++) {
    const x = X0 + (X1 - X0) * i / NX, h = hw(x);
    for (let j = 0; j <= NZ; j++) {
      const t = (j / NZ) * 2 - 1, z = t * (h + 0.9);
      pos.push(x, 0.06 * (1 - t * t) + (fbm2(x * 0.6 + 3, z * 0.6, 3, 5) - 0.5) * 0.03, z);
      uv.push(z, x);                                               // 贴图坐标按米算，一张贴图铺 5 米（见 materials / textures）
    }
  }
  const R = NZ + 1;
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) { const a = i * R + j, b = a + 1, c = a + R, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// 栏杆柱：基座、柱身、柱头、顶上一个小尖
function pillarGeo() {
  return boxUv(merge([
    placed(new THREE.BoxGeometry(0.92, 0.22, 0.92), 0, 0.13, 0),
    placed(new THREE.BoxGeometry(0.66, 0.98, 0.66), 0, 0.72, 0),
    placed(new THREE.BoxGeometry(0.86, 0.14, 0.86), 0, 1.27, 0),
    placed(new THREE.CylinderGeometry(0.05, 0.42, 0.36, 4), 0, 1.52, 0, 0, Math.PI / 4, 0),
  ]), 2.4);
}

// 火盆立在哪几根栏杆柱上（柱子从 −90.2 米起每隔 3.6 米一根）：两侧交替，隔着桥错开
const FIRE_PILLARS = { '1': [7, 17, 27, 38], '-1': [12, 22, 32, 42] };
// 托火盆的柱子：柱头换成一块更宽的圆台
function brazierPillarGeo() {
  return boxUv(merge([
    placed(new THREE.BoxGeometry(0.92, 0.22, 0.92), 0, 0.13, 0),
    placed(new THREE.BoxGeometry(0.66, 0.98, 0.66), 0, 0.72, 0),
    placed(new THREE.BoxGeometry(0.86, 0.14, 0.86), 0, 1.27, 0),
    placed(new THREE.CylinderGeometry(0.5, 0.42, 0.1, 8), 0, 1.39, 0),
  ]), 2.4);
}

// 一跨桥拱：矩形墙里挖出一个尖拱洞
function archSpan(len) {
  const W = len / 2, H = 6.5, aw = Math.min(W - 0.8, 4.4), sp = 2.2, apex = 5.3, hole = [[-aw, 0], [-aw, sp]];
  for (let k = 1; k <= 10; k++) { const t = k / 10; hole.push([-aw * Math.cos(t * Math.PI / 2), sp + (apex - sp) * Math.sin(t * Math.PI / 2) ** 0.75]); }
  for (let k = 10; k >= 0; k--) { const t = k / 10; hole.push([aw * Math.cos(t * Math.PI / 2), sp + (apex - sp) * Math.sin(t * Math.PI / 2) ** 0.75]); }
  hole.push([aw, 0]);
  return slab([[-W, 0], [W, 0], [W, H], [-W, H]], [hole], 0.9);
}

function side(M, s, out, braziers) {
  const [xa, xb] = walk(s);
  // 檐口：比桥面宽出去一截，下面收成几道线脚
  const cornice = sweep([[-0.05, -0.80], [0.48, -0.80], [0.48, -0.58], [0.62, -0.44], [0.68, -0.28], [0.56, -0.16], [0.56, 0.02], [-0.05, 0.02]], edgeFrames(s, xa, xb, 1, 0), { caps: true });
  const corniceMesh = new THREE.Mesh(cornice, M.carved);
  // 栏杆：上下两道线脚，中间凹进去一块
  const wall = sweep([[0, 0], [0.52, 0], [0.52, 0.20], [0.43, 0.27], [0.43, 0.92], [0.52, 0.99], [0.52, 1.10], [0.26, 1.21], [0, 1.10]], edgeFrames(s, xa, xb, 1, 0.02), { caps: true });
  const wallMesh = new THREE.Mesh(wall, M.carved);
  // 栏杆脚下被风堆起来的雪
  const drift = sweep([[0, 0], [-0.06, 0.24], [-0.5, 0.13], [-1.5, 0]], edgeFrames(s, xa, xb, 2, 0.0));
  const driftMesh = new THREE.Mesh(drift, M.snow);
  // 栏杆柱：留出几根托火盆的
  const pg = pillarGeo(), bg = brazierPillarGeo(), count = Math.floor((X1 - X0) / 3.6) + 1, fire = FIRE_PILLARS[s];
  const pillars = new THREE.InstancedMesh(pg, M.carved, count - fire.length), posts = new THREE.InstancedMesh(bg, M.carved, fire.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let a = 0, b = 0;
  for (let k = 0; k < count; k++) {
    const x = -90.2 + k * 3.6;
    p.set(x, 0.02, s * (hw(x) + 0.26));
    q.setFromAxisAngle(up, yawAt(s, x));
    if (fire.includes(k)) { posts.setMatrixAt(b++, m.compose(p, q, one)); braziers.push({ x, y: 1.44, z: s * (hw(x) + 0.26) }); }
    else pillars.setMatrixAt(a++, m.compose(p, q, one));
  }
  // 桥墩和桥拱
  const piers = [], spans = [];
  for (let k = 0; k <= PIERS; k++) {
    const x = -91 + k * PIER, h = hw(x), yaw = yawAt(s, x);
    piers.push(placed(new THREE.BoxGeometry(2.7, 78, 4.6), x, -39.5, s * (h - 1.3), 0, yaw, 0));
    piers.push(placed(new THREE.CylinderGeometry(0.6, 3.2, 30, 4), x, -16, s * (h + 0.9), 0, yaw + Math.PI / 4, 0));
    piers.push(placed(new THREE.BoxGeometry(3.2, 0.5, 5.2), x, -0.62, s * (h - 1.3), 0, yaw, 0));
    if (k === PIERS) continue;
    const xa2 = x + 1.45, xb2 = -91 + (k + 1) * PIER - 1.45;
    const from = s > 0 ? xb2 : xa2, to = s > 0 ? xa2 : xb2;             // 挤出的方向是朝桥外的：哪一侧决定从哪头挤
    const p0 = new THREE.Vector3(from, 0, s * (hw(from) - 0.9)), p1 = new THREE.Vector3(to, 0, s * (hw(to) - 0.9)), len = p0.distanceTo(p1), d = p1.clone().sub(p0).normalize();
    spans.push(placed(archSpan(len), (p0.x + p1.x) / 2, -7.35, (p0.z + p1.z) / 2, 0, -Math.atan2(d.z, d.x), 0));
  }
  const pierMesh = new THREE.Mesh(boxUv(merge(piers), 2.4), M.carved);
  const spanMesh = new THREE.Mesh(merge(spans), M.carved);
  // 檐口底下挂着的冰锥
  const icicle = new THREE.ConeGeometry(1, 1, 7); icicle.rotateX(Math.PI); icicle.translate(0, -0.5, 0);
  const icicles = new THREE.InstancedMesh(icicle, M.ice, 204);
  for (let k = 0; k < 204; k++) {
    const x = -90.5 + k * 0.89 + (k % 3) * 0.11, r = 0.05 + 0.11 * fbm2(k * 1.3, 0.7, 2, 3), L = 0.25 + 0.95 * fbm2(k * 0.37, 5.5, 3, 4);
    p.set(x, -0.58 - 0.2 * (k % 2), s * (hw(x) + 0.30 + 0.16 * (k % 2)));
    icicles.setMatrixAt(k, m.compose(p, new THREE.Quaternion(), new THREE.Vector3(r, L, r)));
  }
  for (const o of [corniceMesh, wallMesh, driftMesh, pillars, posts, pierMesh, spanMesh]) { o.castShadow = true; o.receiveShadow = true; out.push(o); }
  icicles.castShadow = false; icicles.receiveShadow = true; out.push(icicles);
}

// 城门：两座方塔 + 一道带尖拱的门墙 + 雉堞
function gate(M, x, sgn) {
  const h = hw(sgn * 82), parts = [];
  for (const sz of [-1, 1]) {
    const z = sz * (h + 2.2);
    parts.push(placed(new THREE.BoxGeometry(6, 17, 6), x + sgn * 1, 8.5, z, 0, 0, 0));
    parts.push(placed(new THREE.BoxGeometry(6.9, 1.0, 6.9), x + sgn * 1, 15.2, z, 0, 0, 0));
    parts.push(placed(new THREE.BoxGeometry(5.2, 3.4, 5.2), x + sgn * 1, 17.4, z, 0, 0, 0));
    parts.push(placed(new THREE.CylinderGeometry(0.25, 4.3, 5.2, 4), x + sgn * 1, 21.6, z, 0, Math.PI / 4, 0));
    for (let k = 0; k < 5; k++) for (const [dx, dz] of [[-2.6, 0], [2.6, 0], [0, -2.6], [0, 2.6]]) parts.push(placed(new THREE.BoxGeometry(0.9, 0.9, 0.9), x + sgn * (1 + dx), 15.75, z + dz, 0, 0, 0));
  }
  const aw = h - 3.6, apex = 9.2, hole = [[-aw, 0], [-aw, 5.2]];
  for (let k = 1; k <= 12; k++) { const t = k / 12; hole.push([-aw * Math.cos(t * Math.PI / 2), 5.2 + (apex - 5.2) * Math.sin(t * Math.PI / 2) ** 0.7]); }
  for (let k = 12; k >= 0; k--) { const t = k / 12; hole.push([aw * Math.cos(t * Math.PI / 2), 5.2 + (apex - 5.2) * Math.sin(t * Math.PI / 2) ** 0.7]); }
  hole.push([aw, 0]);
  const wall = slab([[-h - 0.4, -0.5], [h + 0.4, -0.5], [h + 0.4, 11.6], [-h - 0.4, 11.6]], [hole], 2.6);
  // 让墙横在桥上：轮廓的 x 轴是桥的横向，挤出方向沿着桥
  placed(wall, x, 0, 0, 0, sgn * Math.PI / 2, 0);
  parts.push(wall);
  for (let k = 0; k < 9; k++) parts.push(placed(new THREE.BoxGeometry(1.1, 0.9, 1.1), x + sgn * 1.3, 12.05, -h + 1 + k * ((2 * h - 2) / 8), 0, 0, 0));
  const mesh = new THREE.Mesh(boxUv(merge(parts), 2.4), M.carved);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// 冰崖：一大面被噪声揉皱的墙，立在桥的两侧
function cliff(M, s) {
  const W = 460, H = 190, g = new THREE.PlaneGeometry(W, H, 120, 46), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i), big = fbm2(px * 0.014 + 9, py * 0.011, 4, 7), small = fbm2(px * 0.075, py * 0.05 + 1, 4, 8), ledges = Math.sin(py * 0.55 + big * 5) * 0.5 + 0.5;
    p.setXYZ(i, px, py - 34, s * (66 + big * 44 + small * 9 + ledges * 1.6));
    uv.setXY(i, px, py);
  }
  g.computeVertexNormals();
  if (s > 0) g.scale(-1, 1, 1);                                    // 镜像一下：让面朝着桥
  const mesh = new THREE.Mesh(g, M.cliff);
  mesh.receiveShadow = true;
  return mesh;
}

// 远处的冰柱：一根根从深渊里戳上来的石柱
function spires(M) {
  const parts = [];
  for (let k = 0; k < 22; k++) {
    const a = (k / 22) * Math.PI * 2 + 0.13 * (k % 3), dist = 150 + 110 * fbm2(k * 3.1, 0.4, 2, 9), H = 50 + 150 * fbm2(k * 1.7, 2.2, 3, 10), r0 = 7 + 16 * fbm2(k * 0.9, 7.7, 2, 11);
    const x = Math.cos(a) * dist, z = Math.sin(a) * dist * (Math.abs(Math.cos(a)) > 0.7 ? 1.5 : 0.8);
    const sec = [];
    for (let i = 0; i <= 7; i++) { const t = i / 7; sec.push({ y: -70 + t * H, rx: r0 * (1 - t * 0.82) * (0.75 + 0.5 * fbm2(k * 5 + i, 1.1, 2, 3)), rz: r0 * (1 - t * 0.7) * (0.7 + 0.6 * fbm2(k * 5 + i, 3.3, 2, 4)), x: x + t * t * 9 * (k % 2 ? 1 : -1), z: z + t * 6 * (k % 3 ? -1 : 1) }); }
    parts.push(stack(sec, 9, { circ: 40 }));
  }
  const mesh = new THREE.Mesh(merge(parts), M.rock);
  return mesh;
}

/** @param {{carved,deck,cliff,rock,snow,ice}} M 材质 */
export function createWorld(M) {
  const group = new THREE.Group(), out = [], all = [], braziers = [];
  group.name = 'world';
  const deck = new THREE.Mesh(deckGeo(), M.deck);
  deck.receiveShadow = true;
  group.add(deck); all.push(deck);
  for (const s of [-1, 1]) { side(M, s, out, braziers); }
  for (const o of out) group.add(o);
  for (const [x, sgn] of [[90, 1], [-90, -1]]) { const g = gate(M, x, sgn); group.add(g); all.push(g); }
  for (const s of [-1, 1]) { const c = cliff(M, s); group.add(c); all.push(c); }
  // 桥的两头是山体
  for (const s of [-1, 1]) {
    const g = new THREE.PlaneGeometry(520, 220, 80, 36), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { const px = p.getX(i), py = p.getY(i), big = fbm2(px * 0.013 + 4, py * 0.012 + 2, 4, 12), small = fbm2(px * 0.08, py * 0.06, 3, 13); p.setXYZ(i, px, py - 20, -s * (112 + big * 60 + small * 14)); uv.setXY(i, px, py); }
    g.computeVertexNormals();
    g.rotateY(-s * Math.PI / 2);
    const mesh = new THREE.Mesh(g, M.cliff);
    group.add(mesh); all.push(mesh);
  }
  // 雕像：桥的两侧各三座，站在从桥侧探出去的石台上，面朝着桥面
  const kinds = ['knight', 'archer', 'mage', 'sovereign'], geo = Object.fromEntries(kinds.map((k) => [k, statueGeo(k)]));
  const bodies = kinds.map(() => []), plinths = [], bastions = [];
  const rot = new THREE.Matrix4();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const [ax, k] of [[11, 0], [30, 1], [47, 2]]) {
    const x = sx * ax, kind = (k + (sx > 0 ? 2 : 0)) % 4, g = geo[kinds[kind]];
    rot.makeRotationY(sz > 0 ? Math.PI / 2 : -Math.PI / 2).setPosition(x, 0, sz * (hw(x) + 2.4));
    bodies[kind].push(g.body.clone().applyMatrix4(rot));
    plinths.push(g.plinth.clone().applyMatrix4(rot));
    bastions.push(bastionGeo().applyMatrix4(rot));
  }
  for (const list of bodies) { const m = new THREE.Mesh(merge(list), M.granite2); m.castShadow = m.receiveShadow = true; group.add(m); all.push(m); }
  const plinthMesh = new THREE.Mesh(merge(plinths), M.carved), bastionMesh = new THREE.Mesh(merge(bastions), M.carved);
  plinthMesh.castShadow = plinthMesh.receiveShadow = bastionMesh.castShadow = bastionMesh.receiveShadow = true;
  group.add(plinthMesh, bastionMesh); all.push(plinthMesh, bastionMesh);
  // 桥墩脚下的冰原和深渊里的雾海
  const floorGeo = new THREE.PlaneGeometry(1600, 1600);
  floorGeo.attributes.uv.array.forEach((v, i, a) => { a[i] = v * 1600 / 2.4; });
  const floor = new THREE.Mesh(floorGeo, M.snow);
  floor.rotation.x = -Math.PI / 2; floor.position.y = -84;
  const sp = spires(M);
  group.add(floor, sp); all.push(floor, sp);
  return { group, deck, all, braziers };
}
