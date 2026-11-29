// 栏杆柱顶上的火盆：黄昏和夜里给桥面一点暖光。火焰是粒子，光是真的点光（不投影）。一共八个，隔着桥交替排在两侧
import * as THREE from 'three';
import { lathe, placed, merge } from '../gfx/geo.js';
import { createParticles } from '../gfx/particles.js';

const FIRE = [3.4, 1.1, 0.2], HOT = [3.2, 2.4, 0.9];

export function createBraziers(M, T, anchors) {
  const group = new THREE.Group();
  group.name = 'braziers';
  const bowl = merge([
    lathe([[0.05, 0], [0.2, 0.02], [0.3, 0.1], [0.36, 0.22], [0.38, 0.3], [0.34, 0.3], [0.32, 0.2], [0.26, 0.1], [0, 0.08]], 18),
    placed(new THREE.TorusGeometry(0.36, 0.025, 8, 22), 0, 0.3, 0, Math.PI / 2, 0, 0),
    ...[0, 1, 2, 3].map((k) => { const a = k * Math.PI / 2 + Math.PI / 4; return placed(new THREE.TorusGeometry(0.07, 0.014, 6, 10, Math.PI), Math.cos(a) * 0.36, 0.3, Math.sin(a) * 0.36, 0, -a, 0); }),   // 四只小提环
  ]);
  const coals = [];
  for (let k = 0; k < 9; k++) { const a = k * 2.4, r = 0.06 + 0.18 * ((k * 0.37) % 1); coals.push(placed(new THREE.SphereGeometry(0.07 + 0.05 * ((k * 0.61) % 1), 8, 6), Math.cos(a) * r, 0.2, Math.sin(a) * r, 0, 0, 0, 1, 0.6, 1)); }
  const coalMat = new THREE.MeshStandardMaterial({ color: 0x2a0e06, emissive: 0xff5a1a, emissiveIntensity: 1.0, roughness: 0.9 });
  const bowls = new THREE.InstancedMesh(bowl, M.bronze, anchors.length), lumps = new THREE.InstancedMesh(merge(coals), coalMat, anchors.length);
  bowls.castShadow = bowls.receiveShadow = true;
  const m = new THREE.Matrix4();
  anchors.forEach((a, k) => { m.makeTranslation(a.x, a.y, a.z); bowls.setMatrixAt(k, m); lumps.setMatrixAt(k, m); });
  group.add(bowls, lumps);
  const particles = createParticles(T.dot, 700);
  group.add(particles.points);
  const list = anchors.map((a, k) => ({ a, light: new THREE.PointLight(0xff9a4a, 0, 0, 2), next: Math.random() * 0.1, k }));
  for (const b of list) { b.light.position.set(b.a.x, b.a.y + 0.8, b.a.z); group.add(b.light); }
  let level = 1, nLights = list.length;
  return {
    group, particles, list,
    /** P.fire：这个天气时刻火有多旺（0 = 灭） */
    setPreset(P) { level = P.fire ?? 1; },
    /** 只留前 n 盏灯真的发光（画质低的时候省一点） */
    setLights(n) { nLights = n; list.forEach((b, k) => { b.light.visible = k < n; }); },
    update(dt, time) {
      for (const b of list) {
        if (level > 0.01 && time > b.next) {
          b.next = time + 0.035 + Math.random() * 0.035;
          particles.emit(b.a.x + (Math.random() - 0.5) * 0.2, b.a.y + 0.2, b.a.z + (Math.random() - 0.5) * 0.2, { n: 1, color: Math.random() < 0.25 ? HOT : FIRE, speed: 0.16, up: 2.2 + Math.random() * 1.2, life: 0.6 + Math.random() * 0.3, size: 0.16 + Math.random() * 0.1, g: -1.6, drag: 0.7, alpha: 0.7 });
          if (Math.random() < 0.16) particles.emit(b.a.x, b.a.y + 0.3, b.a.z, { n: 1, color: [3.2, 1.6, 0.4], speed: 0.9, up: 2.6, life: 1.2, size: 0.045, g: -0.6, drag: 0.6 });
        }
        // 火光一跳一跳的：两个不相关的正弦叠起来，再让风吹得它偏向一边
        b.light.intensity = 34 * level * level * (0.86 + 0.1 * Math.sin(time * 13 + b.k * 1.7) * Math.sin(time * 7.3 + b.k) + 0.05 * Math.sin(time * 31 + b.k * 2.1));
      }
      particles.update(dt);
    },
  };
}
