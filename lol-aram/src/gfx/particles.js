// 粒子：一堆会飞会灭的小亮点（火星、雪雾、血雾、烟），全在一颗 Points 里。位置在 CPU 上算，每帧整包传给显卡
import * as THREE from 'three';

const VERT = /* glsl */`
attribute vec3 aColor;
attribute float aSize, aAlpha;
uniform float uPixel, uHeight;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4( position, 1.0 );
  gl_Position = projectionMatrix * mv;
  float d = max( 0.2, - mv.z );
  gl_PointSize = clamp( aSize * uHeight * uPixel / d, 1.0, 220.0 * uPixel );
  vColor = aColor;
  vAlpha = aAlpha * smoothstep( 0.3, 1.2, d );
}
`;
const FRAG = /* glsl */`
uniform sampler2D uMap;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float a = texture2D( uMap, gl_PointCoord ).a * vAlpha;
  if ( a < 0.004 ) discard;
  gl_FragColor = vec4( vColor, a );
}
`;

/** @param {THREE.Texture} dot 柔边圆点贴图 */
export function createParticles(dot, capacity = 2600) {
  const px = new Float32Array(capacity * 3), vy = new Float32Array(capacity * 3), vel = new Float32Array(capacity * 3), col = new Float32Array(capacity * 3);
  const size = new Float32Array(capacity), life = new Float32Array(capacity), maxLife = new Float32Array(capacity), grav = new Float32Array(capacity), drag = new Float32Array(capacity), shrink = new Float32Array(capacity), alpha0 = new Float32Array(capacity);
  const aColor = new Float32Array(capacity * 3), aSize = new Float32Array(capacity), aAlpha = new Float32Array(capacity);
  let count = 0;
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const colAttr = new THREE.BufferAttribute(aColor, 3).setUsage(THREE.DynamicDrawUsage);
  const sizeAttr = new THREE.BufferAttribute(aSize, 1).setUsage(THREE.DynamicDrawUsage);
  const alphaAttr = new THREE.BufferAttribute(aAlpha, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr); geo.setAttribute('aColor', colAttr); geo.setAttribute('aSize', sizeAttr); geo.setAttribute('aAlpha', alphaAttr);
  geo.setDrawRange(0, 0);
  const uniforms = { uMap: { value: dot }, uPixel: { value: 1 }, uHeight: { value: 720 } };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const points = new THREE.Points(geo, mat);
  points.name = 'particles'; points.frustumCulled = false; points.renderOrder = 12;
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const TAU = Math.PI * 2;

  /**
   * 放一把粒子。坐标是米。o：{ n, color:[r,g,b]（可以大于 1）, speed, up, spread, life, size, g 重力, drag, shrink, alpha, r 半径（落点抖动）, ring（朝四面八方而不是乱飞）, vy }
   */
  function emit(x, y, z, o) {
    const n = o.n ?? 8, c = o.color ?? [1, 1, 1];
    for (let k = 0; k < n; k++) {
      if (count >= capacity) return;
      const i = count++, a = rnd() * TAU, rr = o.r ? Math.sqrt(rnd()) * o.r : 0, sp = (o.speed ?? 1.2) * (0.4 + rnd() * 0.8), ring = !!o.ring;
      px[i * 3] = x + Math.cos(a) * rr; px[i * 3 + 1] = y + (o.y ?? 0) * rnd(); px[i * 3 + 2] = z + Math.sin(a) * rr;
      vel[i * 3] = ring ? Math.cos(a) * sp : (rnd() - 0.5) * 2 * sp * (o.spread ?? 1);
      vy[i * 3] = (o.up ?? 1) * (0.3 + rnd()) * (o.speed ?? 1.2) * 0.6;
      vel[i * 3 + 2] = ring ? Math.sin(a) * sp : (rnd() - 0.5) * 2 * sp * (o.spread ?? 1);
      maxLife[i] = life[i] = (o.life ?? 0.6) * (0.6 + rnd() * 0.7);
      grav[i] = o.g ?? 2.5; drag[i] = o.drag ?? 2.2; shrink[i] = o.shrink ?? 0.6; alpha0[i] = o.alpha ?? 0.8;
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
      size[i] = (o.size ?? 0.12) * (0.6 + rnd() * 0.8);
    }
  }

  function update(dt) {
    const P = posAttr.array;
    for (let i = 0; i < count; i++) {
      life[i] -= dt;
      if (life[i] <= 0) {                                   // 换到末尾去
        const j = --count;
        for (let k = 0; k < 3; k++) { px[i * 3 + k] = px[j * 3 + k]; vel[i * 3 + k] = vel[j * 3 + k]; col[i * 3 + k] = col[j * 3 + k]; }
        vy[i] = vy[j]; size[i] = size[j]; life[i] = life[j]; maxLife[i] = maxLife[j]; grav[i] = grav[j]; drag[i] = drag[j]; shrink[i] = shrink[j]; alpha0[i] = alpha0[j];
        i--; continue;
      }
      const d = Math.exp(-drag[i] * dt), t = 1 - life[i] / maxLife[i];
      vy[i] -= grav[i] * dt; vy[i] *= d;
      vel[i * 3] *= d; vel[i * 3 + 2] *= d;
      px[i * 3] += vel[i * 3] * dt; px[i * 3 + 1] += vy[i] * dt; px[i * 3 + 2] += vel[i * 3 + 2] * dt;
      if (px[i * 3 + 1] < 0.02) { px[i * 3 + 1] = 0.02; vy[i] *= -0.25; vel[i * 3] *= 0.7; vel[i * 3 + 2] *= 0.7; }
      P[i * 3] = px[i * 3]; P[i * 3 + 1] = px[i * 3 + 1]; P[i * 3 + 2] = px[i * 3 + 2];
      aColor[i * 3] = col[i * 3]; aColor[i * 3 + 1] = col[i * 3 + 1]; aColor[i * 3 + 2] = col[i * 3 + 2];
      aSize[i] = size[i] * (1 - t * shrink[i]);
      aAlpha[i] = alpha0[i] * (1 - t) * (1 - t);
    }
    geo.setDrawRange(0, count);
    posAttr.needsUpdate = colAttr.needsUpdate = sizeAttr.needsUpdate = alphaAttr.needsUpdate = true;
  }
  return { points, uniforms, emit, update, get count() { return count; }, setPixel(r, h) { uniforms.uPixel.value = r; uniforms.uHeight.value = h * 0.5 / Math.tan((20 * Math.PI) / 180); } };
}
