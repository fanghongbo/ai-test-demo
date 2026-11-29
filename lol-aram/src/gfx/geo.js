// 几何小工具：合并、沿路径扫掠截面、旋转体、位移过的石头
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** 合并一组几何体：全部拆成非索引的，只留位置 / 法线 / 贴图坐标三个属性（放样几何自带的描边属性之类都丢掉） */
export function merge(list) {
  const geos = list.map((src) => {
    const g = src.index ? src.toNonIndexed() : src, out = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv']) if (g.attributes[k]) out.setAttribute(k, g.attributes[k]);
    src.dispose();
    return out;
  });
  const g = mergeGeometries(geos, false);
  g.computeBoundingSphere();
  return g;
}

/** 同 merge，但每个零件自带的属性（顶点色、绑在哪根骨头上之类）也都留着，只要每个零件都有 */
export function mergeAll(list) {
  const names = Object.keys(list[0].attributes).filter((k) => list.every((g) => g.attributes[k]));
  const geos = list.map((src) => {
    const g = src.index ? src.toNonIndexed() : src, out = new THREE.BufferGeometry();
    for (const k of names) out.setAttribute(k, g.attributes[k]);
    src.dispose();
    return out;
  });
  const g = mergeGeometries(geos, false);
  g.computeBoundingSphere();
  return g;
}

/**
 * 把一个 2D 截面沿着空间里的一串标架扫下去。
 * profile：[[x, y], …] 逆时针的凸多边形；frames：[{ p: Vector3, n: Vector3（截面的 x 轴）, b: Vector3（截面的 y 轴）}, …]
 * uv：u = 沿截面的周长（米），v = 沿路径的长度（米）
 */
export function sweep(profile, frames, o = {}) {
  const n = profile.length, F = frames.length, scale = o.uv ?? 1;
  const per = [0];
  for (let j = 0; j < n; j++) { const a = profile[j], b = profile[(j + 1) % n]; per.push(per[j] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const extra = o.caps ? 2 : 0;                 // 两端各多一个盖子中心的顶点
  const pos = new Float32Array((F * n + extra) * 3), uv = new Float32Array((F * n + extra) * 2), idx = [];
  let run = 0;
  for (let i = 0; i < F; i++) {
    if (i) run += frames[i].p.distanceTo(frames[i - 1].p);
    const f = frames[i];
    for (let j = 0; j < n; j++) {
      const k = i * n + j, [x, y] = profile[j];
      pos[k * 3] = f.p.x + f.n.x * x + f.b.x * y; pos[k * 3 + 1] = f.p.y + f.n.y * x + f.b.y * y; pos[k * 3 + 2] = f.p.z + f.n.z * x + f.b.z * y;
      uv[k * 2] = per[j] * scale; uv[k * 2 + 1] = run * scale;
    }
  }
  for (let i = 0; i < F - 1; i++) for (let j = 0; j < n; j++) {
    const a = i * n + j, b = i * n + (j + 1) % n, c = (i + 1) * n + j, d = (i + 1) * n + (j + 1) % n;
    idx.push(a, b, c, b, d, c);
  }
  let count = F * n;
  if (o.caps) {
    for (const [i, flip] of [[0, true], [F - 1, false]]) {
      const f = frames[i];
      let cx = 0, cy = 0;
      for (const [x, y] of profile) { cx += x / n; cy += y / n; }
      const ci = count++;
      pos[ci * 3] = f.p.x + f.n.x * cx + f.b.x * cy; pos[ci * 3 + 1] = f.p.y + f.n.y * cx + f.b.y * cy; pos[ci * 3 + 2] = f.p.z + f.n.z * cx + f.b.z * cy;
      uv[ci * 2] = cx * scale; uv[ci * 2 + 1] = cy * scale;
      for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n; if (flip) idx.push(ci, b, a); else idx.push(ci, a, b); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 旋转体：profile = [[r, y], …] 从下到上 */
export function lathe(profile, seg = 20) { return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg); }

/** 一圈圈的截面叠起来（椭圆或超椭圆），用来做躯干、袍子、柱础。sections：[{ y, rx, rz, x?, z?, n? }] n = 2 是椭圆，越大越方 */
export function stack(sections, radial = 20, o = {}) {
  const pos = [], uv = [], idx = [], n = sections.length;
  let run = 0;
  for (let i = 0; i < n; i++) {
    const s = sections[i];
    if (i) run += Math.abs(s.y - sections[i - 1].y);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2, e = s.n ?? 2, cs = Math.cos(a), sn = Math.sin(a);
      const px = Math.sign(cs) * Math.abs(cs) ** (2 / e), pz = Math.sign(sn) * Math.abs(sn) ** (2 / e);
      pos.push((s.x || 0) + px * s.rx, s.y, (s.z || 0) + pz * s.rz);
      uv.push((j / radial) * (o.circ ?? 1), run * (o.uv ?? 1));
    }
  }
  const R = radial + 1;
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < radial; j++) { const a = i * R + j, b = a + 1, c = a + R, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 带洞的板：外轮廓和洞都是 [[x, y], …] */
export function slab(outline, holes, depth) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes || []) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 12 });
  // 挤出是沿着 +z 的：把贴图坐标换算成米
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getZ(i) + p.getX(i) * 0.37, p.getY(i));
  return g;
}

/** 圆台 / 圆柱：从 a 到 b */
export function tube(a, b, ra, rb, seg = 12) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = new THREE.Vector3().subVectors(B, A), len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  const g = new THREE.CylinderGeometry(rb, ra, len, seg, 1);
  g.applyMatrix4(new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
  return g;
}

export function placed(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
  return g;
}

/** 被噪声揉过的球：石头、冰块、毛球。disp(x, y, z) → 半径的缩放 0.8..1.2 */
export function blob(r, disp, o = {}) {
  const g = new THREE.SphereGeometry(r, o.w ?? 24, o.h ?? 16), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = disp(v.x / r, v.y / r, v.z / r);
    p.setXYZ(i, v.x * k * (o.sx ?? 1), v.y * k * (o.sy ?? 1), v.z * k * (o.sz ?? 1));
  }
  g.computeVertexNormals();
  return g;
}

/** 把贴图坐标换成“米”：uv = 世界坐标 / size（按面朝的方向选两个轴） */
export function boxUv(g, size = 1) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    if (ny >= nx && ny >= nz) uv.setXY(i, p.getX(i) / size, p.getZ(i) / size);
    else if (nx >= nz) uv.setXY(i, p.getZ(i) / size, p.getY(i) / size);
    else uv.setXY(i, p.getX(i) / size, p.getY(i) / size);
  }
  return g;
}

/** 一个贴在地上的圆片（uv 0..1） */
export function disc(r, seg = 40) {
  const g = new THREE.CircleGeometry(r, seg);
  g.rotateX(-Math.PI / 2);
  return g;
}
