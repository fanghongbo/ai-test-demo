// 盾：一层六边形网格包着东西，边上一圈亮。防御塔无敌时、英雄的法术护盾、各种护盾技能都用它
import * as THREE from 'three';

const VERT = /* glsl */`
varying vec3 vN, vV;
void main() {
  vec4 mv = modelViewMatrix * vec4( position, 1.0 );
  vN = normalize( normalMatrix * normal );
  vV = normalize( - mv.xyz );
  gl_Position = projectionMatrix * mv;
}
`;
const FRAG = /* glsl */`
uniform vec3 uColor;
uniform sampler2D uHex;
uniform float uTime, uStrength;
varying vec3 vN, vV;
void main() {
  float fres = pow( 1.0 - abs( dot( normalize( vN ), normalize( vV ) ) ), 2.2 );
  vec2 uv = vec2( atan( vN.z, vN.x ) * 0.32, vN.y * 0.9 ) + vec2( uTime * 0.02, uTime * 0.015 );
  float hex = texture2D( uHex, uv ).a;
  float a = ( fres * 0.26 + hex * 0.13 + 0.006 ) * uStrength;
  gl_FragColor = vec4( uColor * ( 1.0 + fres * 2.0 ), a );
}
`;
export const SHIELD_GEO = new THREE.SphereGeometry(1, 40, 28);

/** 一个盾。颜色可以大于 1（要靠泛光发亮） */
export function makeShield(hexTex, color, U) {
  const uniforms = { uColor: { value: new THREE.Color() }, uHex: { value: hexTex }, uTime: U.uTime, uStrength: { value: 1 } };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
  const mesh = new THREE.Mesh(SHIELD_GEO, mat);
  mesh.renderOrder = 8;
  mesh.visible = false;
  return {
    mesh, uniforms,
    show(on) { mesh.visible = on; },
    set(hex, rgb, scale) { uniforms.uColor.value.setRGB(rgb[0], rgb[1], rgb[2]); mesh.scale.set(scale[0], scale[1], scale[2]); },
  };
}
