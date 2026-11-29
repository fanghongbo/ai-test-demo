// 小兵：同一种小兵是“一个网格画很多遍”（实例化），走路和抡胳膊在顶点着色器里算
import * as THREE from 'three';
import { mergeAll as merge, placed, tube, stack, lathe } from '../gfx/geo.js';
import { TEAM } from '../gfx/materials.js';

const MAX = { melee: 30, caster: 30, cannon: 6 };
const C = (hex) => new THREE.Color(hex);
const WHITE = new THREE.Color(1, 1, 1);

// 给零件打上“绑在哪根骨头上”和颜色。tint = 1 的地方跟着队伍变色
function tag(geo, bone, color, tint = 0) {
  const n = geo.attributes.position.count, b = new Float32Array(n), c = new Float32Array(n * 3), t = new Float32Array(n);
  for (let i = 0; i < n; i++) { b[i] = bone; t[i] = tint; c[i * 3] = color.r; c[i * 3 + 1] = color.g; c[i * 3 + 2] = color.b; }
  geo.setAttribute('aBone', new THREE.BufferAttribute(b, 1));
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  geo.setAttribute('aTint', new THREE.BufferAttribute(t, 1));
  return geo;
}
const skin = C(0xc9a0d8), dark = C(0x2a2230), steel = C(0xd0d6de), wood = C(0x7a5632), glow = C(0xfff0a0).multiplyScalar(2.2);
const sphere = (r, x = 0, y = 0, z = 0, o = {}) => placed(new THREE.SphereGeometry(r, o.w ?? 12, o.h ?? 9), x, y, z, 0, 0, 0, o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);

// 近战小兵：兜帽、剑、盾
function meleeGeo() {
  return merge([
    tag(stack([{ y: 0.40, rx: 0.14, rz: 0.15 }, { y: 0.60, rx: 0.125, rz: 0.135 }, { y: 0.74, rx: 0.145, rz: 0.16 }, { y: 0.86, rx: 0.10, rz: 0.12 }], 14, { circ: 0.9 }), 0, WHITE, 1),
    tag(lathe([[0.135, 0.50], [0.142, 0.53], [0.135, 0.56]], 14), 0, dark),
    tag(sphere(0.125, 0, 0.98, 0), 0, skin),
    tag(placed(new THREE.SphereGeometry(0.14, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), -0.015, 0.99, 0, 0, 0, -0.35), 0, WHITE, 1),
    tag(sphere(0.018, 0.115, 0.985, 0.045, { w: 6, h: 5 }), 0, glow), tag(sphere(0.018, 0.115, 0.985, -0.045, { w: 6, h: 5 }), 0, glow),
    tag(tube([0, 0.42, 0.07], [0.005, 0.05, 0.075], 0.048, 0.04, 8), 2, dark), tag(tube([0, 0.42, -0.07], [0.005, 0.05, -0.075], 0.048, 0.04, 8), 1, dark),
    tag(placed(new THREE.BoxGeometry(0.11, 0.06, 0.08), 0.03, 0.03, 0.075), 2, dark), tag(placed(new THREE.BoxGeometry(0.11, 0.06, 0.08), 0.03, 0.03, -0.075), 1, dark),
    tag(tube([0, 0.80, 0.15], [0.01, 0.52, 0.175], 0.042, 0.036, 8), 4, WHITE, 1), tag(tube([0, 0.80, -0.15], [0.01, 0.52, -0.175], 0.042, 0.036, 8), 3, WHITE, 1),
    tag(sphere(0.04, 0.01, 0.50, 0.175, { w: 8, h: 6 }), 4, skin), tag(sphere(0.04, 0.01, 0.50, -0.175, { w: 8, h: 6 }), 3, skin),
    tag(placed(new THREE.BoxGeometry(0.035, 0.34, 0.07), 0.01, 0.33, 0.175), 4, steel),
    tag(placed(new THREE.BoxGeometry(0.05, 0.03, 0.14), 0.01, 0.50, 0.175), 4, steel),
    tag(placed(new THREE.CylinderGeometry(0.15, 0.15, 0.025, 14), 0.05, 0.56, -0.21, 0, 0, Math.PI / 2), 3, WHITE, 1),
    tag(placed(new THREE.CylinderGeometry(0.04, 0.04, 0.035, 10), 0.065, 0.56, -0.21, 0, 0, Math.PI / 2), 3, steel),
  ]);
}

// 远程小兵：长袍，一杆顶端发亮的法杖
function casterGeo() {
  return merge([
    tag(stack([{ y: 0.02, rx: 0.19, rz: 0.20 }, { y: 0.40, rx: 0.13, rz: 0.14 }, { y: 0.70, rx: 0.15, rz: 0.16 }, { y: 0.86, rx: 0.10, rz: 0.12 }], 14, { circ: 0.95 }), 0, WHITE, 1),
    tag(sphere(0.12, 0, 0.97, 0), 0, skin),
    tag(placed(new THREE.ConeGeometry(0.15, 0.26, 8), -0.02, 1.10, 0, 0, 0, -0.25), 0, WHITE, 1),
    tag(sphere(0.017, 0.108, 0.975, 0.043, { w: 6, h: 5 }), 0, glow), tag(sphere(0.017, 0.108, 0.975, -0.043, { w: 6, h: 5 }), 0, glow),
    tag(tube([0, 0.78, 0.14], [0.05, 0.58, 0.17], 0.04, 0.034, 8), 4, WHITE, 1), tag(tube([0, 0.78, -0.14], [0.05, 0.58, -0.17], 0.04, 0.034, 8), 3, WHITE, 1),
    tag(sphere(0.036, 0.05, 0.56, 0.17, { w: 8, h: 6 }), 4, skin), tag(sphere(0.036, 0.05, 0.56, -0.17, { w: 8, h: 6 }), 3, skin),
    tag(tube([0.08, 0.10, 0.20], [0.05, 1.24, 0.19], 0.018, 0.014, 6), 4, wood),
    tag(sphere(0.055, 0.05, 1.28, 0.19, { w: 10, h: 8 }), 4, glow),
  ]);
}

// 攻城车：木头小车，前面一块挡板，一根炮管
function cannonGeo() {
  return merge([
    tag(placed(new THREE.BoxGeometry(0.52, 0.30, 0.42), 0, 0.46, 0), 0, wood, 1),
    tag(placed(new THREE.BoxGeometry(0.54, 0.05, 0.44), 0, 0.62, 0), 0, dark),
    ...[-1, 1].flatMap((sz) => [-0.17, 0.17].map((dx) => tag(placed(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 12), dx, 0.17, sz * 0.24, Math.PI / 2, 0, 0), 0, dark))),
    tag(placed(new THREE.BoxGeometry(0.04, 0.46, 0.52), 0.28, 0.62, 0), 0, steel),
    tag(tube([0.10, 0.82, 0], [0.62, 0.84, 0], 0.085, 0.07, 12), 0, steel),
    tag(sphere(0.09, -0.20, 0.70, 0, { w: 10, h: 8 }), 0, glow),
  ]);
}

// 骨架：0 身体，1 左腿，2 右腿，3 左臂，4 右臂。每个实例有自己的相位、走路幅度和右臂的角度
const RIG_GLSL = /* glsl */`
attribute float aBone, aPhase, aAmp, aAng, aTint;
uniform float uTime;
vec3 rotZ( vec3 p, float a ) { float c = cos( a ), s = sin( a ); return vec3( c * p.x - s * p.y, s * p.x + c * p.y, p.z ); }
float rigPhase() { return uTime * 10.0 + aPhase * 6.28318; }
float rigAngle() {
  float swing = sin( rigPhase() ) * 0.65 * aAmp;
  if ( aBone < 0.5 ) return 0.0;
  if ( aBone < 1.5 ) return swing;
  if ( aBone < 2.5 ) return -swing;
  if ( aBone < 3.5 ) return -swing * 0.5;
  return swing * 0.5 + aAng;
}
vec3 rigP( vec3 p ) {
  if ( aBone < 0.5 ) { p.y += abs( cos( rigPhase() ) ) * 0.018 * aAmp; return p; }
  vec3 piv = aBone < 1.5 ? vec3( 0.0, 0.42, -0.075 ) : aBone < 2.5 ? vec3( 0.0, 0.42, 0.075 ) : aBone < 3.5 ? vec3( 0.0, 0.79, -0.15 ) : vec3( 0.0, 0.79, 0.15 );
  return rotZ( p - piv, rigAngle() ) + piv;
}
vec3 rigN( vec3 n ) { return rotZ( n, rigAngle() ); }
`;
function patch(mat, U, withColor) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = U.uTime;
    let vs = shader.vertexShader.replace('#include <common>', '#include <common>\n' + RIG_GLSL).replace('#include <begin_vertex>', 'vec3 transformed = rigP( vec3( position ) );');
    if (withColor) vs = vs.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = rigN( vec3( normal ) );\n#ifdef USE_TANGENT\n\tvec3 objectTangent = vec3( tangent.xyz );\n#endif').replace('#include <color_vertex>', 'vColor = color * mix( vec3( 1.0 ), instanceColor, aTint );');
    shader.vertexShader = vs;
  };
  mat.customProgramCacheKey = () => (withColor ? 'minionRig' : 'minionRigDepth');
}

/** 每队三种小兵各一个实例化的网格 */
export function createMinionViews(U) {
  const geos = { melee: meleeGeo(), caster: casterGeo(), cannon: cannonGeo() }, meshes = {}, group = new THREE.Group();
  group.name = 'minions';
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.08 });
  patch(mat, U, true);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  patch(depth, U, false);
  for (const team of [0, 1]) for (const type of ['melee', 'caster', 'cannon']) {
    const g = geos[type].clone(), n = MAX[type], rnd = new Float32Array(n);
    for (let i = 0; i < n; i++) rnd[i] = Math.random();
    g.setAttribute('aPhase', new THREE.InstancedBufferAttribute(rnd, 1));
    g.setAttribute('aAmp', new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAng', new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.InstancedMesh(g, mat, n);
    m.customDepthMaterial = depth;
    m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
    m.name = `minions-${team}-${type}`;
    for (let i = 0; i < n; i++) m.setColorAt(i, new THREE.Color(TEAM[team]).lerp(WHITE, 0.35));
    group.add(m);
    meshes[team + type] = m;
  }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _up = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();
  const TAU = Math.PI * 2;
  return {
    group,
    /** 把游戏里的小兵摆到画面上。alpha：上一个逻辑帧到这一个走了多少（位置插值）；px / pz / pf 是上一个逻辑帧的位置 */
    update(game, alpha, dt) {
      const use = {};
      for (const u of game.units) {
        if (!u.alive || u.kind !== 'minion' || u.removed) continue;
        const m = meshes[u.team + u.sub];
        if (!m) continue;
        const key = u.team + u.sub, i = use[key] || 0;
        if (i >= MAX[u.sub]) continue;
        use[key] = i + 1;
        const x = ((u.px ?? u.x) + (u.x - (u.px ?? u.x)) * alpha) / 100, z = ((u.pz ?? u.z) + (u.z - (u.pz ?? u.z)) * alpha) / 100;
        const f = (u.pf ?? u.facing) + ((((u.facing - (u.pf ?? u.facing)) + Math.PI * 3) % TAU) - Math.PI) * alpha;
        _p.set(x, 0, z); _q.setFromAxisAngle(_up, -f);
        _s.setScalar(0.86 + 0.14 * Math.min(1, Math.max(0, (game.time - (u.born ?? -1)) * 4)));
        m.setMatrixAt(i, _m.compose(_p, _q, _s));
        // 右臂：攻击的前摇里抡起来，之后落回去
        if (u.cast && u.cast.type === 'attack') u.viewAng = -1.1 + 2.3 * (1 - u.cast.t / Math.max(0.01, u.cast.total)) ** 2;
        else if (u.viewAng) { u.viewAng *= Math.max(0, 1 - dt * 11); if (Math.abs(u.viewAng) < 0.03) u.viewAng = 0; }
        m.geometry.attributes.aAmp.setX(i, u.moving ? 1 : 0);
        m.geometry.attributes.aAng.setX(i, u.viewAng || 0);
      }
      for (const key of Object.keys(meshes)) {
        const m = meshes[key];
        m.count = use[key] || 0;
        m.instanceMatrix.needsUpdate = true;
        m.geometry.attributes.aAmp.needsUpdate = true;
        m.geometry.attributes.aAng.needsUpdate = true;
      }
    },
  };
}
