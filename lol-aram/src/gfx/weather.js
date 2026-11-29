// 天气：雪、深渊里的雾海、贴着桥面被风卷起的雪雾
import * as THREE from 'three';

const SNOW_VERT = /* glsl */`
attribute float aSeed, aSize;
uniform float uTime, uPixel, uSnow, uStretch, uGain;
uniform vec2 uWind;
uniform vec3 uBox, uCenter;
varying float vFade;
void main() {
  vec3 p = position * 0.5;                                             // -0.5..0.5
  float fall = 1.5 + aSeed * 1.7, sway = 0.7 + 0.6 * aSeed;
  p.y -= uTime * fall;
  p.x += uTime * uWind.x * sway;
  p.z += uTime * uWind.y * sway;
  p.x += sin( uTime * ( 1.3 + aSeed * 2.0 ) + aSeed * 40.0 ) * 0.06;
  p.z += cos( uTime * ( 1.1 + aSeed * 1.7 ) + aSeed * 23.0 ) * 0.06;
  p = fract( p + 0.5 ) - 0.5;                                          // 在镜头周围的盒子里循环
  vec4 mv = viewMatrix * vec4( uCenter + p * uBox, 1.0 );
  float d = max( 0.3, -mv.z );
  vec3 e = abs( p ) * 2.0;
  // 盒子边上淡出（不然能看出盒子的边），贴着镜头的也淡出
  float thick = mix( uSnow, pow( uSnow, 1.6 ), step( 1.01, uGain ) );                           // 近雪那一层（uGain > 1）：小雪时几乎不出，暴风雪时才密
  vFade = ( 1.0 - smoothstep( 0.72, 1.0, max( e.x, max( e.y * 1.15, e.z ) ) ) ) * smoothstep( 0.8, 3.0, d ) * thick * ( 0.5 + 0.5 * aSeed );
  gl_Position = projectionMatrix * mv;
  // 风越大，片元着色器把雪拉得越长，点也得跟着放长，才像曝光时间里的那一道
  gl_PointSize = clamp( uPixel * aSize * ( 0.9 + aSeed * 1.1 ) * 22.0 / d, 1.0, ( 4.0 + 3.4 * uStretch ) * uPixel );
}
`;

const SNOW_FRAG = /* glsl */`
uniform sampler2D uMap;
uniform float uAngle, uStretch, uBright, uSnow, uGain;
varying float vFade;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float cs = cos( uAngle ), sn = sin( uAngle );
  vec2 r = vec2( cs * c.x - sn * c.y, sn * c.x + cs * c.y );          // x 轴转到风的方向上
  r.y /= uStretch;                                                     // 垂直风向的方向压扁：一片斜斜的雪
  float a = texture2D( uMap, r + 0.5 ).a * vFade;
  if ( a < 0.004 ) discard;
  gl_FragColor = vec4( vec3( 0.92, 0.95, 1.0 ) * uBright, a * 0.62 );
}
`;

/** 雪：镜头周围的一个盒子里循环的雪粒。片元着色器把圆点顺着风向拉长，像曝光时间里的运动模糊。
 *  o.box：盒子多大（米）；o.gain：每片雪再亮多少倍 */
export function createSnow(U, T, count, pixelRatio, o = {}) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3), seed = new Float32Array(count), size = new Float32Array(count);
  let s = 12345;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < count; i++) { pos[i * 3] = rnd(); pos[i * 3 + 1] = rnd(); pos[i * 3 + 2] = rnd(); seed[i] = rnd(); size[i] = 0.5 + rnd(); }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const uniforms = {
    uTime: U.uTime, uWind: U.uWind, uSnow: U.uSnow, uBox: { value: new THREE.Vector3(...(o.box || [78, 36, 62])) }, uCenter: { value: new THREE.Vector3() },
    uMap: { value: T.dot }, uAngle: { value: 0 }, uStretch: { value: 2.4 }, uBright: { value: 0.9 }, uPixel: { value: pixelRatio }, uGain: { value: o.gain ?? 1 },
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: SNOW_VERT, fragmentShader: SNOW_FRAG, transparent: true, depthWrite: false, fog: false });
  const points = new THREE.Points(geo, mat);
  points.name = 'snow'; points.frustumCulled = false; points.renderOrder = 20;
  const _v = new THREE.Vector3();
  return {
    points, uniforms,
    setPixelRatio(r) { uniforms.uPixel.value = r; },
    /** 雪盒子跟着镜头的落点走；同时算出风在屏幕上的方向 */
    update(camera, focus) {
      uniforms.uCenter.value.set(focus.x, focus.y + uniforms.uBox.value.y * 0.25, focus.z);
      _v.set(U.uWind.value.x, -2.4, U.uWind.value.y).transformDirection(camera.matrixWorldInverse);
      uniforms.uAngle.value = Math.atan2(_v.y, _v.x);
      uniforms.uStretch.value = 1.3 + _v.length() * 0.42;
    },
  };
}

/** 深渊里的雾海：几层慢慢漂的大云片，越往下越厚 */
export function createAbyssFog(T, color) {
  const group = new THREE.Group();
  group.name = 'abyssFog';
  const layers = [];
  const spec = [[-9, 340, 0.30, 0.0032], [-20, 420, 0.46, 0.0021], [-36, 520, 0.62, 0.0014], [-58, 640, 0.80, 0.0009]];
  for (const [y, size, op, speed] of spec) {
    const tex = T.cloud.clone();
    tex.needsUpdate = true;
    tex.repeat.set(size / 110, size / 110);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: op, depthWrite: false, fog: false, color });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    mesh.renderOrder = -5 + layers.length;
    group.add(mesh);
    layers.push({ mesh, tex, speed, phase: layers.length * 1.7 });
  }
  return {
    group,
    update(time, camera) {
      for (const l of layers) {
        l.mesh.position.x = camera.position.x; l.mesh.position.z = camera.position.z;      // 跟着镜头：永远铺满四周
        l.tex.offset.set(time * l.speed + l.phase, time * l.speed * 0.6 + l.phase * 0.3);
      }
    },
    setColor(c) { for (const l of layers) l.mesh.material.color.copy(c); },
  };
}

/** 贴着桥面被风卷起来的雪雾：几片低平的半透明云，顺着风从桥的一头飘到另一头 */
export function createSpindrift(U, T, count = 9) {
  const group = new THREE.Group();
  group.name = 'spindrift';
  const items = [];
  let s = 777;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < count; i++) {
    const tex = T.cloud.clone();
    tex.needsUpdate = true;
    tex.offset.set(rnd(), rnd());
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.16, depthWrite: false, fog: true, color: 0xe6ecf5 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rnd() * 6.28;
    mesh.renderOrder = 6;
    group.add(mesh);
    items.push({ mesh, x: rnd() * 160 - 80, z: rnd() * 30 - 15, y: 0.25 + rnd() * 0.9, w: 7 + rnd() * 11, h: 3 + rnd() * 4, k: 0.55 + rnd() * 0.5 });
  }
  return {
    group,
    update(dt, camera) {
      const w = U.uWind.value, vis = U.uSnow.value;
      for (const it of items) {
        it.x += w.x * it.k * dt; it.z += w.y * it.k * dt;
        const cx = camera.position.x;
        if (it.x < cx - 48) it.x += 96; else if (it.x > cx + 48) it.x -= 96;
        if (it.z < -17) it.z += 34; else if (it.z > 17) it.z -= 34;
        it.mesh.position.set(it.x, it.y, it.z);
        it.mesh.scale.set(it.w, it.h, 1);
        it.mesh.material.opacity = 0.15 * vis;
      }
    },
  };
}
