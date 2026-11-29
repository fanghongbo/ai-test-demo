// 天空穹顶：底色查烘焙好的物理天空（gfx/skyenv.js），再叠上太阳盘、月亮、星星、云层和极光
import * as THREE from 'three';
import { EQUIRECT_GLSL } from './skyenv.js';
import { SUN_E } from '../core/skyconst.js';

const VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 mv = modelViewMatrix * vec4( position, 1.0 );
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w * 0.999999;   // 永远贴在最远处：没被别的东西遮住的地方才看得到
}
`;

const FRAG = /* glsl */`
uniform vec3 uSunDir, uMoonDir, uSunColL, uSkyIrr, uMoonLight, uHorTint;
uniform float uSunDisc, uNight, uCloud, uStars, uAurora, uTime, uGain, uHaze;
uniform sampler2D uSkyTex, uNoiseTex;
varying vec3 vDir;
${ EQUIRECT_GLSL }
float hash3( vec3 p ) { return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }
float fbm4( vec2 p ) { vec4 n = texture2D( uNoiseTex, p ); return n.r * 0.46 + n.g * 0.27 + n.b * 0.17 + n.a * 0.10; }   // 一次取样 = 四个八度

void main() {
  vec3 d = normalize( vDir );
  vec3 col = texture2D( uSkyTex, equirectUv2( d ) ).rgb * uGain;
  float sd = dot( d, uSunDir ), md = dot( d, uMoonDir );
  float low = 1.0 - exp( - max( d.y, 0.0 ) * 7.0 );                             // 贴着地平线的那一圈融进雾色
  col = mix( uHorTint, col, low );
  // 太阳盘（半径 0.265°）：亮度封顶，晕圈交给泛光
  vec3 sunCol = uSunColL * smoothstep( -0.010, 0.004, uSunDir.y ) * uSunDisc;
  col = mix( col, sunCol * 60.0, smoothstep( 0.9999863, 0.9999905, sd ) * step( -0.0025, d.y ) );
  col += sunCol * ( pow( max( sd, 0.0 ), 900.0 ) * 1.4 + pow( max( sd, 0.0 ), 48.0 ) * 0.09 + pow( max( sd, 0.0 ), 6.0 ) * 0.015 ) * ( 1.0 - uHaze * 0.85 );
  float moonVis = uNight;
  if ( moonVis > 0.001 ) {
    float mare = texture2D( uNoiseTex, d.xy * 9.0 + d.z * 3.0 ).g;                // 月海斑块
    col = mix( col, vec3( 0.96, 0.95, 0.9 ) * ( 1.0 - 0.22 * smoothstep( 0.45, 0.7, mare ) ) * 2.2, smoothstep( 0.9999863, 0.9999905, md ) * moonVis );
    col += ( vec3( 0.5, 0.62, 1.0 ) * pow( max( md, 0.0 ), 160.0 ) * 0.10 + vec3( 0.3, 0.4, 0.7 ) * pow( max( md, 0.0 ), 12.0 ) * 0.02 ) * moonVis;
  }
  // 极光：几道竖着的帘子，下缘最亮，绿到紫
  if ( uAurora > 0.001 && d.y > 0.01 ) {
    vec2 sp = d.xz / ( d.y + 0.10 );
    float band = fbm4( sp * vec2( 0.42, 1.5 ) + vec2( uTime * 0.010, 0.0 ) );
    float curtain = smoothstep( 0.50, 0.60, band ) * ( 1.0 - smoothstep( 0.66, 0.80, band ) );
    float rays = 0.35 + 0.65 * fbm4( vec2( sp.x * 6.0 + uTime * 0.05, sp.y * 0.5 ) );
    float fall = smoothstep( 0.01, 0.14, d.y ) * ( 1.0 - smoothstep( 0.30, 0.80, d.y ) );
    float ribbon = pow( max( 0.0, 1.0 - abs( band - 0.585 ) * 11.0 ), 2.0 );
    vec3 ac = mix( vec3( 0.10, 1.0, 0.52 ), vec3( 0.50, 0.22, 1.0 ), smoothstep( 0.25, 0.7, fbm4( sp * 0.3 + 3.1 ) ) );
    col += ac * ( curtain * rays * 0.30 + ribbon * rays * 0.85 ) * fall * uAurora;
  }
  // 星星：方向空间格点，每格至多一颗
  if ( uStars > 0.001 && d.y > -0.02 ) {
    vec3 cell = floor( d * 420.0 );
    float h = hash3( cell );
    float star = smoothstep( 0.30, 0.06, length( fract( d * 420.0 ) - 0.5 ) ) * step( 0.992, h );
    float tw = 0.65 + 0.35 * sin( uTime * ( 1.2 + h * 7.0 ) + h * 90.0 );
    col += vec3( 0.85, 0.9, 1.0 ) * star * tw * uStars * smoothstep( -0.02, 0.2, d.y ) * ( 0.15 + 0.85 * pow( hash3( cell + 7.0 ), 6.0 ) ) * 0.9;
  }
  // 云层：单位球方向投到一张平面上
  if ( d.y > 0.003 ) {
    vec2 cp = d.xz / d.y;
    vec2 p = cp * 0.3 + vec2( uTime * 0.004, uTime * 0.0017 );
    float base = fbm4( p ) * 0.62 + fbm4( p * 0.41 + 0.37 ) * 0.24 + fbm4( p * 2.3 + 0.71 ) * 0.14;
    float cov = 0.74 - 0.62 * uCloud;
    float dens = smoothstep( cov, cov + 0.24, base );
    if ( dens > 0.002 ) {
      vec2 sdir = normalize( uSunDir.xz + vec2( 1e-4, 0.0 ) );
      float tw = fbm4( p + sdir * 0.05 ), tw2 = fbm4( p + sdir * 0.13 );
      float light = exp( - 2.6 * tw ) * 0.6 + exp( - 1.2 * tw2 ) * 0.4;           // 朝阳一侧薄，透光
      vec3 keyv = uSunColL * ${ SUN_E.toFixed(1) } * smoothstep( -0.02, 0.03, uSunDir.y ) + uMoonLight;
      vec3 lit = uSkyIrr * 1.15 + keyv * ( 0.12 * light + 0.3 * light * light * pow( max( sd, 0.0 ) * 0.5 + 0.5, 6.0 ) );
      float edge = 1.0 - smoothstep( 0.0, 0.5, dens );
      vec3 cc = mix( uSkyIrr * 0.46 + keyv * 0.012, lit, 0.25 + 0.75 * light ) + lit * edge * 0.3;
      cc = mix( cc, col, 1.0 - exp( - length( cp ) * 0.065 ) );                    // 远处融进雾霭
      col = mix( col, cc, dens * smoothstep( 0.002, 0.03, d.y ) * 0.96 );
    }
  }
  gl_FragColor = vec4( max( col, vec3( 0.0 ) ), 1.0 );
}
`;

/** 穹顶。uniforms.uSkyTex / uNoiseTex 由舞台在接上天空环境时填 */
export function createSky() {
  const uniforms = {
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColL: { value: new THREE.Color(1, 1, 1) }, uSkyIrr: { value: new THREE.Color() }, uMoonLight: { value: new THREE.Color() }, uHorTint: { value: new THREE.Color(0.6, 0.65, 0.7) },
    uSunDisc: { value: 1 }, uNight: { value: 0 }, uCloud: { value: 0.8 }, uStars: { value: 0 }, uAurora: { value: 0 }, uTime: { value: 0 }, uGain: { value: 1 }, uHaze: { value: 0.5 },
    uSkyTex: { value: null }, uNoiseTex: { value: null },
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 40, 24), mat);
  dome.name = 'sky'; dome.renderOrder = -1000; dome.frustumCulled = false;
  const _t = new THREE.Vector3(), _m = new THREE.Vector3();
  return {
    dome, uniforms,
    /** 把写实参数写进来：直射光颜色、天光平均亮度、月光、雾色（每当时刻变化） */
    apply(look, fogColor) {
      uniforms.uSunColL.value.setRGB(look.sunT[0], look.sunT[1], look.sunT[2]);
      uniforms.uSkyIrr.value.setRGB(look.irr[0] / Math.PI, look.irr[1] / Math.PI, look.irr[2] / Math.PI);
      uniforms.uMoonLight.value.setRGB(0.5, 0.6, 0.95).multiplyScalar(look.moonE * 4);
      uniforms.uNight.value = look.night;
      uniforms.uSunDir.value.set(look.sunDir[0], look.sunDir[1], look.sunDir[2]);
      _t.set(look.sunDir[0], look.sunDir[1], look.sunDir[2]);
      _m.set(-_t.x * 0.6, 0.62, -_t.z * 0.6).normalize();
      uniforms.uMoonDir.value.copy(_m);
      uniforms.uHorTint.value.copy(fogColor);
    },
    update(time, camera) { uniforms.uTime.value = time; dome.position.copy(camera.position); },
  };
}
