// 电影画质后期：HDR 多重采样渲染 → 环境光遮蔽 → 泛光 → 色调映射（AgX）→ 最后一道（显示色域）：
// 战争迷雾、锐化、分离色调、饱和度、对比、暗角、胶片颗粒、黑场、电影黑边。
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`;

/** 环境光遮蔽：画法线 / 深度时把特效、粒子藏起来（它们不该出现在被遮蔽的实体里） */
class SafeGTAO extends GTAOPass {
  constructor(scene, camera, w, h, hide) { super(scene, camera, w, h, hide); this._hide = []; this.hide = hide; }
  _overrideVisibility() { super._overrideVisibility(); for (const o of this.hide) if (o && o.visible) { o.visible = false; this._hide.push(o); } }
  _restoreVisibility() { super._restoreVisibility(); for (const o of this._hide) o.visible = true; this._hide.length = 0; }
}

/**
 * 场景刚画完的那一刻，把深度贴图原样抄一份留给自己：迷雾要靠它把像素反推回世界坐标。
 * 不能只记个引用——后面的环境光遮蔽、色调映射会往同一块缓冲里画东西，顺手就把深度冲掉了（抄出来的这份没人再碰）
 */
class DepthCopy extends Pass {
  constructor(w, h) {
    super();
    this.needsSwap = false;
    this.rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true, stencilBuffer: false, depthTexture: new THREE.DepthTexture(w, h) });
    this.material = new THREE.ShaderMaterial({
      uniforms: { tDepth: { value: null } }, vertexShader: VERT, depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth,
      fragmentShader: 'uniform sampler2D tDepth; varying vec2 vUv; void main() { gl_FragDepth = texture2D( tDepth, vUv ).x; gl_FragColor = vec4( 0.0 ); }',
    });
    this.quad = new FullScreenQuad(this.material);
  }
  setSize(w, h) { this.rt.setSize(w, h); }
  render(renderer, writeBuffer, readBuffer) {
    this.material.uniforms.tDepth.value = readBuffer.depthTexture;
    renderer.setRenderTarget(this.rt);
    this.quad.render(renderer);
  }
  dispose() { this.rt.dispose(); this.material.dispose(); this.quad.dispose(); }
}

/**
 * 最后一道（显示色域）。战争迷雾也在这里做：这时画的是屏幕，深度贴图只读不写。
 * 按场景深度把每个像素反推回世界坐标，查一张“视野图”（谁看得见哪里），看不见的地方压暗、降饱和、偏一点冷色
 */
export const FinishShader = {
  uniforms: {
    tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2(1 / 1920, 1 / 1080) },
    uSat: { value: 1.1 }, uContrast: { value: 1.04 }, uSharp: { value: 0.22 }, uVignette: { value: 0.24 }, uGrain: { value: 0.014 },
    uShadowTint: { value: new THREE.Vector3(-0.010, 0.0, 0.026) }, uHighTint: { value: new THREE.Vector3(0.018, 0.006, -0.018) }, uTint: { value: 1 },
    uTime: { value: 0 }, uAspect: { value: 1.777 }, uBars: { value: 0 }, uFade: { value: 1 },
    tDepth: { value: null }, tVision: { value: null }, uInvVP: { value: new THREE.Matrix4() },
    uMap: { value: new THREE.Vector4(-84, -40, 1 / 168, 1 / 80) }, uOn: { value: 0 }, uDark: { value: 0.42 }, uDebugFog: { value: 0 },
  },
  vertexShader: VERT,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse, tDepth, tVision;
    uniform vec2 uTexel;
    uniform mat4 uInvVP;
    uniform vec4 uMap;
    uniform float uSat, uContrast, uSharp, uVignette, uGrain, uTint, uTime, uAspect, uBars, uFade, uOn, uDark, uDebugFog;
    uniform vec3 uShadowTint, uHighTint;
    varying vec2 vUv;
    #include <packing>
    float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 3.11 ) ) ) * 43758.5453 ); }
    float lum( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
    void main() {
      vec2 c = vUv - 0.5;
      vec3 col = texture2D( tDiffuse, vUv ).rgb;
      if ( uOn > 0.5 ) {
        float z = texture2D( tDepth, vUv ).x;
        if ( z < 0.99995 ) {                                                // 天空不动
          vec4 w = uInvVP * vec4( vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0 );
          vec2 vu = ( w.xz / w.w - uMap.xy ) * uMap.zw;
          float vis = texture2D( tVision, clamp( vu, vec2( 0.001 ), vec2( 0.999 ) ) ).r;
          // 调试（检查的时候用）：1 = 视野值和它在视野图上的位置；2 = 反推出来的世界坐标；3 = 深度
          if ( uDebugFog > 0.5 ) {
            gl_FragColor = uDebugFog < 1.5 ? vec4( vis, vu, 1.0 ) : uDebugFog < 2.5 ? vec4( w.x / w.w / 100.0 + 0.5, w.y / w.w / 40.0 + 0.5, w.z / w.w / 40.0 + 0.5, 1.0 ) : vec4( ( z - 0.9 ) * 10.0, ( z - 0.99 ) * 100.0, 0.0, 1.0 );
            return;
          }
          vis = smoothstep( 0.12, 0.55, vis + ( hash( gl_FragCoord.xy ) - 0.5 ) * 0.035 );     // 抖动一下，迷雾的边不成一圈一圈的色带
          float k = mix( uDark, 1.0, vis );
          col = mix( col * k, vec3( lum( col ) ) * k * vec3( 0.90, 0.95, 1.10 ), 0.30 * ( 1.0 - vis ) );
        }
      }
      vec3 nb = texture2D( tDiffuse, vUv + vec2( uTexel.x, 0.0 ) ).rgb + texture2D( tDiffuse, vUv - vec2( uTexel.x, 0.0 ) ).rgb
              + texture2D( tDiffuse, vUv + vec2( 0.0, uTexel.y ) ).rgb + texture2D( tDiffuse, vUv - vec2( 0.0, uTexel.y ) ).rgb;
      col += ( col - nb * 0.25 ) * uSharp;                                   // 轻锐化：色调映射之后的画面偏软
      float l = lum( col );
      col += ( uShadowTint * ( 1.0 - l ) * ( 1.0 - l ) + uHighTint * l * l ) * uTint;
      col = mix( vec3( lum( col ) ), col, uSat );
      col = ( col - 0.5 ) * uContrast + 0.5;
      vec2 vc = c * vec2( 1.0, 0.86 );
      col *= 1.0 - uVignette * smoothstep( 0.1, 0.62, dot( vc, vc ) );
      float g = hash( vUv * vec2( 1917.0, 1077.0 ) + fract( uTime * 7.31 ) * 173.0 ) - 0.5;   // 颗粒：中间调最多，亮部最少
      col += g * uGrain * ( 1.0 - l * 0.75 );
      col *= uFade;
      if ( uBars > 0.001 ) {                                                 // 电影黑边（约 2 : 1）
        float bh = uBars * 0.5 * max( 0.0, 1.0 - 0.5 / uAspect );
        col *= smoothstep( bh + 0.004, bh - 0.002, abs( c.y ) );
      }
      col += ( hash( vUv * 913.7 + 0.31 ) - 0.5 ) / 255.0;                   // 抖动：消除 8 位渐变色带
      gl_FragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
    }`,
};

/** 泛光高光通道里取像素的那一句（three/addons/shaders/LuminosityHighPassShader.js）。对不上就在启动时报错 */
const HIGH_PASS_TEXEL = 'vec4 texel = texture2D( tDiffuse, vUv );';
// 进泛光之前的清洗：指数位全 1（NaN / Inf）的像素当成 0，其余封顶。
// 按位看指数位是确定的做法：比较式的判断（texel != texel、isnan()）在 Edge 的着色器编译器里会被当成“永远不成立”优化掉
const HIGH_PASS_GUARD = `
				uvec4 bits = floatBitsToUint( texel );
				uvec4 expo = ( bits >> uvec4( 23u ) ) & uvec4( 0xffu );
				if ( any( equal( expo, uvec4( 0xffu ) ) ) ) texel = vec4( 0.0 );
				texel = clamp( texel, vec4( 0.0 ), vec4( 60000.0 ) );`;

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {Array<{visible:boolean}>} hide 画法线深度时要藏起来的对象（粒子、光晕…）
 * @param {THREE.Texture} visionTexture 迷雾图（谁看得见哪里）
 */
export function createPostFX(renderer, scene, camera, hide, visionTexture) {
  const db = renderer.getDrawingBufferSize(new THREE.Vector2());
  const floatOK = renderer.extensions.has('EXT_color_buffer_float');
  const depthTexture = new THREE.DepthTexture(db.x, db.y);
  const rt = new THREE.WebGLRenderTarget(db.x, db.y, { type: floatOK ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: true, stencilBuffer: false, depthTexture, samples: floatOK ? 4 : 0 });
  rt.texture.name = 'hdr';
  const composer = new EffectComposer(renderer, rt);
  const renderPass = new RenderPass(scene, camera);
  const gtao = new SafeGTAO(scene, camera, db.x, db.y, hide);
  gtao.output = GTAOPass.OUTPUT.Default;
  gtao.blendIntensity = 0.78;
  gtao.updateGtaoMaterial({ radius: 0.8, distanceExponent: 1.3, thickness: 1.2, scale: 1.1, samples: 12, distanceFallOff: 1.0, screenSpaceRadius: false });
  const bloom = new UnrealBloomPass(new THREE.Vector2(db.x, db.y), 0.38, 0.55, 1.6);   // 阈值放在 1 以上：只有真正发光的东西才开花
  if (!bloom.materialHighPassFilter.fragmentShader.includes(HIGH_PASS_TEXEL)) throw new Error('泛光的高光着色器和预期不一样，NaN 防线没接上');
  bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace(HIGH_PASS_TEXEL, HIGH_PASS_TEXEL + HIGH_PASS_GUARD);
  const output = new OutputPass();
  const finish = new ShaderPass(FinishShader);
  finish.uniforms.tVision.value = visionTexture;
  const copy = new DepthCopy(db.x, db.y);
  finish.uniforms.tDepth.value = copy.rt.depthTexture;
  composer.addPass(renderPass); composer.addPass(copy); composer.addPass(gtao); composer.addPass(bloom); composer.addPass(output); composer.addPass(finish);
  finish.uniforms.uTexel.value.set(1 / db.x, 1 / db.y);
  const _vp = new THREE.Matrix4();

  const api = {
    composer, gtao, bloom, finish, floatOK, depthTexture: copy.rt.depthTexture,
    render(dt) {
      finish.uniforms.uTime.value = (finish.uniforms.uTime.value + dt) % 1000;
      _vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
      finish.uniforms.uInvVP.value.copy(_vp);
      composer.render();
    },
    /** 迷雾图覆盖的世界范围：原点和大小（米） */
    setMap(x0, z0, w, h) { finish.uniforms.uMap.value.set(x0, z0, 1 / w, 1 / h); },
    setSize(w, h) {
      composer.setSize(w, h);
      copy.setSize(w, h);
      finish.uniforms.uTexel.value.set(1 / w, 1 / h);
      finish.uniforms.uAspect.value = w / h;
      bloom.setSize(w * 0.5, h * 0.5);
    },
    setSamples(n) { for (const t of [rt, composer.renderTarget1, composer.renderTarget2]) { t.samples = n; t.dispose(); } },
    /** 0 = 流畅：无遮蔽、无泛光、无多重采样；1 = 均衡；2 = 极致 */
    setQuality(l) {
      gtao.enabled = l >= 1;
      bloom.enabled = l >= 1;
      api.setSamples(floatOK ? [0, 2, 4][l] : 0);
    },
    /** 调色：饱和、对比、暗角、分离色调（暗部和高光各偏一点什么色） */
    grade(o = {}) {
      const u = finish.uniforms;
      if (o.sat !== undefined) u.uSat.value = o.sat;
      if (o.contrast !== undefined) u.uContrast.value = o.contrast;
      if (o.vignette !== undefined) u.uVignette.value = o.vignette;
      if (o.shadow) u.uShadowTint.value.fromArray(o.shadow);
      if (o.high) u.uHighTint.value.fromArray(o.high);
    },
    look(o = {}) {
      const u = finish.uniforms;
      if (o.bars !== undefined) u.uBars.value = o.bars;
      if (o.fade !== undefined) u.uFade.value = o.fade;
      if (o.fog !== undefined) u.uOn.value = o.fog ? 1 : 0;
    },
  };
  api.setSize(db.x, db.y);
  return api;
}
