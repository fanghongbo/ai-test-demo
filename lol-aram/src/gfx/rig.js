// 蒙皮骨架的工具：把一堆零件按材质并成几组几何，给每个顶点算骨骼权重，搭骨架，绑上去
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const KEYS = ['position', 'normal', 'uv', 'skinIndex', 'skinWeight'];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class RigBuilder {
  /** @param {Object<string,number>} boneIndex 骨头名字 → 序号 */
  constructor(boneIndex) { this.bi = boneIndex; this.groups = new Map(); }

  #push(key, geo) {
    const g = new THREE.BufferGeometry();
    for (const k of KEYS) if (geo.attributes[k]) g.setAttribute(k, geo.attributes[k]);
    if (geo.index) g.setIndex(geo.index);
    (this.groups.get(key) || this.groups.set(key, []).get(key)).push(g);
  }

  /** 刚性绑定：整个零件绑到一根骨头上 */
  add(key, geo, bone) {
    const n = geo.attributes.position.count, idx = new Uint16Array(n * 4), w = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { idx[i * 4] = this.bi[bone]; w[i * 4] = 1; }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));
    this.#push(key, geo);
    return geo;
  }

  /** 按高度绑定：bands = [[y, bone], …] 从下到上，相邻两根骨头在交界处上下各 6 厘米里渐变 */
  byHeight(key, geo, bands, soft = 0.06) {
    const p = geo.attributes.position, n = p.count, idx = new Uint16Array(n * 4), w = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const y = p.getY(i);
      let k = 0;
      while (k < bands.length - 2 && y > bands[k + 1][0]) k++;
      const t = bands[k + 1] ? smooth(bands[k + 1][0] - soft, bands[k + 1][0] + soft, y) : 0;
      idx[i * 4] = this.bi[bands[k][1]]; idx[i * 4 + 1] = this.bi[bands[Math.min(k + 1, bands.length - 1)][1]];
      w[i * 4] = 1 - t; w[i * 4 + 1] = t;
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));
    this.#push(key, geo);
    return geo;
  }

  /** 沿着零件自己的长度方向绑定（第 uv.y 个贴图坐标 0..1）：joints = [[t, bone], …]，相邻骨头在交界处各 mix 宽里渐变 */
  byParam(key, geo, joints, mix = 0.08) {
    const uv = geo.attributes.uv, n = uv.count, idx = new Uint16Array(n * 4), w = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const t = uv.getY(i);
      let k = 0;
      while (k < joints.length - 2 && t > joints[k + 1][0]) k++;
      const f = joints[k + 1] ? smooth(joints[k + 1][0] - mix, joints[k + 1][0] + mix, t) : 0;
      idx[i * 4] = this.bi[joints[k][1]]; idx[i * 4 + 1] = this.bi[joints[Math.min(k + 1, joints.length - 1)][1]];
      w[i * 4] = 1 - f; w[i * 4 + 1] = f;
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));
    this.#push(key, geo);
    return geo;
  }

  /** 并成带分组的大几何：返回 [几何, 材质键的顺序] */
  build() {
    const keys = [...this.groups.keys()], geos = [];
    for (const key of keys) {
      const list = this.groups.get(key).map((g) => (g.index ? g.toNonIndexed() : g));
      const g = mergeGeometries(list, false);
      g.computeBoundingSphere();
      geos.push(g);
    }
    return [mergeGeometries(geos, true), keys];
  }
}

/** 搭骨架。defs：[名字, 父骨骼, 绑定姿势下的 x y z]。返回 { list 按序号的骨头数组, root, B 名字 → 骨头 } */
export function makeSkeleton(defs) {
  const list = [], B = {};
  for (const [name, parent, x, y, z] of defs) {
    const b = new THREE.Bone();
    b.name = name;
    const P = parent ? B[parent].userData.p : [0, 0, 0];
    b.position.set(x - P[0], y - P[1], z - P[2]);
    b.userData.p = [x, y, z];
    if (parent) B[parent].add(b);
    list.push(b); B[name] = b;
  }
  return { list, root: list[0], B };
}
