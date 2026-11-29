// 贴在地上的记号：选中圈、范围警示、塔和枢纽底下的光池、基地的符文环。一张单位圆片，形状全在着色器里
import * as THREE from 'three';

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`;
const FRAG = /* glsl */`
uniform vec3 uColor;
uniform float uOpacity, uRing, uRingW, uFill, uSoft, uTexOn, uSpin;
uniform sampler2D uTex;
varying vec2 vUv;
void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float d = length( c );
  float a = 0.0;
  a += ( 1.0 - smoothstep( uFill - 0.02, uFill + 0.02, d ) ) * 0.24;                 // 填充：从中心往外长
  a += ( 1.0 - smoothstep( uRingW, uRingW + 0.025, abs( d - uRing ) ) ) * step( 0.001, uRing );   // 边线
  a += ( 1.0 - smoothstep( 0.0, 1.0, d ) ) * uSoft;                                   // 柔和的光晕
  if ( uTexOn > 0.5 ) {
    vec2 tc = vUv - 0.5;
    float cs = cos( uSpin ), sn = sin( uSpin );
    tc = vec2( cs * tc.x - sn * tc.y, sn * tc.x + cs * tc.y ) + 0.5;
    a = max( a, texture2D( uTex, tc ).a * 0.9 * uTexOn );
  }
  a *= uOpacity * ( 1.0 - smoothstep( 0.96, 1.0, d ) );
  if ( a < 0.003 ) discard;
  gl_FragColor = vec4( uColor, a );
}
`;

export const DECAL_GEO = new THREE.CircleGeometry(1, 56).rotateX(-Math.PI / 2);

/** 一张贴地圆片。o：{ color, opacity, ring, ringW, fill, soft, tex, additive } */
export function makeDecal(o = {}) {
  const uniforms = {
    uColor: { value: new THREE.Color(o.color ?? 0xffffff) }, uOpacity: { value: o.opacity ?? 1 },
    uRing: { value: o.ring ?? 0 }, uRingW: { value: o.ringW ?? 0.05 }, uFill: { value: o.fill ?? 0 }, uSoft: { value: o.soft ?? 0 },
    uTexOn: { value: o.tex ? 1 : 0 }, uTex: { value: o.tex || null }, uSpin: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: true,
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const mesh = new THREE.Mesh(DECAL_GEO, mat);
  mesh.renderOrder = o.order ?? 2;
  mesh.frustumCulled = true;
  return mesh;
}
