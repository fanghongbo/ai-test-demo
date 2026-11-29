// 渲染舞台：renderer / scene / camera / 太阳（带阴影） / 天空 / 雾 / 后期链 / 画质档 / 三种天气时刻的应用。
// 色彩：场景画进 HDR 缓冲（线性），OutputPass 做 AgX 色调映射，最后一道 FinishShader 在显示色域里调色。
import * as THREE from 'three';
import { createSkyEnv, computeSkyLook, MOON_COLOR, MOON_E } from './skyenv.js';
import { createSky } from './sky.js';
import { createPostFX } from './postfx.js';
import { noiseTexture } from './datatex.js';
import { sunVector } from '../core/skymodel.js';
import { SUN_E } from '../core/skyconst.js';

const SHADOW_EXT = 44;                    // 阴影盒半宽（米）：跟着镜头走。4096 的贴图一格 2.1 厘米，2048 是 4.3 厘米
const MAPS = [1024, 2048, 4096], DPR = [1, 1.5, 2];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 四种天气时刻。sunAz / sunEl 是太阳的方位和高度（度）；turbidity 大 = 天空浑浊；fogNear / fogFar 是线性雾的起止（米）；
// sunTint 给直射光再上一遍色（落日偏橙）；grade 是后期调色；fire 是火盆有多旺
export const PRESETS = {
  day: { name: '雪后初晴', desc: '暴风雪过后的晴天', sunAz: 302, sunEl: 31, turbidity: 1.7, cloud: 0.28, exposure: 0.9, fogNear: 45, fogFar: 760, fogGain: 1.0, sunGain: 1.0, env: 0.95, hemi: 0, stars: 0, aurora: 0, snow: 0.3, wind: [2.2, 0.7], haze: 0.25, ember: 0.9, abyss: 0.8, snowBright: 0.9, fire: 0.35, sunTint: [1, 0.96, 0.9], grade: { sat: 1.12, contrast: 1.08, vignette: 0.26, shadow: [-0.012, -0.002, 0.03], high: [0.016, 0.006, -0.014] } },
  dusk: { name: '黄昏', desc: '落日把冰面染成金色', sunAz: 318, sunEl: 12, turbidity: 2.0, cloud: 0.45, exposure: 0.95, fogNear: 30, fogFar: 480, fogGain: 1.0, sunGain: 2.4, env: 0.6, hemi: 0.25, stars: 0.1, aurora: 0, snow: 0.5, wind: [2, 0.6], haze: 0.15, ember: 1.0, abyss: 0.9, snowBright: 0.75, fire: 0.9, sunTint: [1, 0.68, 0.42], grade: { sat: 1.2, contrast: 1.1, vignette: 0.3, shadow: [-0.016, -0.004, 0.04], high: [0.03, 0.008, -0.026] } },
  blizzard: { name: '暴风雪', desc: '风雪里的嚎哭深渊', sunAz: 300, sunEl: 22, turbidity: 7, cloud: 0.95, exposure: 0.9, fogNear: 5, fogFar: 52, fogGain: 0.55, sunGain: 0.7, env: 0.75, hemi: 0.15, stars: 0, aurora: 0, snow: 1, wind: [7.5, 2.6], haze: 1, ember: 0.9, abyss: 0.6, snowBright: 1, fire: 0.7, sunTint: [0.9, 0.94, 1], grade: { sat: 0.96, contrast: 1.1, vignette: 0.32, shadow: [0, 0.004, 0.02], high: [0.008, 0.006, 0] } },
  aurora: { name: '极光之夜', desc: '极光下的午夜', sunAz: 300, sunEl: -11, turbidity: 2.4, cloud: 0.2, exposure: 0.95, fogNear: 14, fogFar: 240, fogGain: 1.7, sunGain: 1.2, env: 0.46, hemi: 0.12, stars: 1, aurora: 1.1, snow: 0.6, wind: [3, 1], haze: 0, ember: 1.6, abyss: 1.2, snowBright: 0.4, fire: 1.7, grade: { sat: 1.14, contrast: 1.08, vignette: 0.34, shadow: [0, 0.012, 0.02], high: [0.012, 0.004, -0.014] } },
};
export const PRESET_IDS = Object.keys(PRESETS);

/**
 * @param {HTMLCanvasElement} canvas
 * @param {THREE.Texture} visionTexture 迷雾图（谁看得见哪里），后期用它压暗看不见的地方
 */
export function createStage(canvas, visionTexture) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false });
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.3;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;          // 每帧开头置一次 needsUpdate
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.4, 2500);
  const hide = [];                                // 画法线深度时要藏起来的对象（粒子、光晕…）
  const U = { uTime: { value: 0 }, uWind: { value: new THREE.Vector2(7.5, 2.6) }, uSnow: { value: 1 }, uEmber: { value: 0.8 } };   // 各处材质共用的 uniform

  const skyEnv = createSkyEnv(renderer);
  const sky = createSky();
  sky.uniforms.uSkyTex.value = skyEnv.texture;
  const noise = noiseTexture(256);
  sky.uniforms.uNoiseTex.value = noise;
  scene.add(sky.dome);

  // 唯一的投影光：太阳（夜里是月亮）。其余的环境光来自天空烘出来的环境贴图
  const key = new THREE.DirectionalLight(0xffffff, 1);
  key.castShadow = true;
  key.shadow.mapSize.set(MAPS[2], MAPS[2]);
  key.shadow.bias = -0.00025;
  key.shadow.normalBias = 0.05;
  const sc = key.shadow.camera;
  sc.left = sc.bottom = -SHADOW_EXT; sc.right = sc.top = SHADOW_EXT; sc.near = 20; sc.far = 520;
  sc.updateProjectionMatrix();
  scene.add(key); scene.add(key.target);
  const hemi = new THREE.HemisphereLight(0x6f86c8, 0x1c2028, 0);
  scene.add(hemi);

  const postfx = createPostFX(renderer, scene, camera, hide, visionTexture);
  const moonDir = sunVector(52, 38);
  const _z = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _f = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _t = new THREE.Vector3(), _c = new THREE.Vector3();
  let qLevel = 2, dprCap = 2, mapSize = MAPS[2], viewSize = null;

  const stage = {
    renderer, scene, camera, key, hemi, hide, U, sky, skyEnv, postfx, noise, moonDir, lightDir: new THREE.Vector3(0, 1, 0), fogColor: new THREE.Color(0.6, 0.65, 0.7),
    preset: null, presetId: null, skyEnvBuildMs: skyEnv.buildMs,
    get quality() { return qLevel; },

    /** 应用一种天气时刻：天空环境贴图、雾、直射光、曝光、雪、风 */
    applyPreset(id) {
      const P = PRESETS[id] || PRESETS.day, real = { sunEl: P.sunEl, turbidity: P.turbidity, cloud: P.cloud };
      const look = computeSkyLook(skyEnv.lut, real, P.sunAz, moonDir);
      const r = skyEnv.update(look.sunDir, real.turbidity, look.night, true);
      scene.environment = r.envMap;
      scene.environmentIntensity = P.env;
      const fogC = stage.fogColor.setRGB(look.fog[0], look.fog[1], look.fog[2]).multiplyScalar(P.fogGain);
      scene.fog = new THREE.Fog(fogC.clone(), P.fogNear, P.fogFar);
      sky.apply(look, fogC);
      const su = sky.uniforms;
      su.uCloud.value = P.cloud; su.uStars.value = P.stars; su.uAurora.value = P.aurora; su.uHaze.value = P.haze; su.uSunDisc.value = 1 - P.haze * 0.92;
      if (look.isMoon) {
        key.color.setRGB(MOON_COLOR[0], MOON_COLOR[1], MOON_COLOR[2]);
        key.intensity = SUN_E * MOON_E * look.night * 0.9 * P.sunGain;
        stage.lightDir.set(moonDir[0], moonDir[1], moonDir[2]);
      } else {
        key.color.setRGB(look.sunT[0] * (P.sunTint?.[0] ?? 1), look.sunT[1] * (P.sunTint?.[1] ?? 1), look.sunT[2] * (P.sunTint?.[2] ?? 1));
        key.intensity = SUN_E * P.sunGain * smooth(-0.012, 0.03, look.sunDir[1]);
        stage.lightDir.set(look.sunDir[0], look.sunDir[1], look.sunDir[2]);
      }
      hemi.intensity = P.hemi;
      U.uWind.value.set(P.wind[0], P.wind[1]);
      U.uSnow.value = P.snow;
      U.uEmber.value = P.ember;
      renderer.toneMappingExposure = P.exposure;
      stage.preset = P; stage.presetId = id;
      if (stage.onPreset) stage.onPreset(P);
      return P;
    },

    /** 阴影盒跟着焦点走。对齐到阴影贴图的格子上，镜头移动时阴影边缘不抖。 */
    follow(focus) {
      _z.copy(stage.lightDir).normalize();
      _x.crossVectors(_up, _z).normalize();
      _y.crossVectors(_z, _x);
      const texel = (2 * SHADOW_EXT) / mapSize;
      const fx = Math.round(focus.dot(_x) / texel) * texel, fy = Math.round(focus.dot(_y) / texel) * texel, fz = focus.dot(_z);
      _t.set(0, 0, 0).addScaledVector(_x, fx).addScaledVector(_y, fy).addScaledVector(_z, fz);
      key.target.position.copy(_t);
      key.position.copy(_t).addScaledVector(_z, 260);
      key.target.updateMatrixWorld();
      key.updateMatrixWorld();
    },

    setSize(w, h) {
      viewSize = [w, h];
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      postfx.setSize(w * dpr, h * dpr);
      if (stage.onResize) stage.onResize(w * dpr, h * dpr, camera.fov);
    },

    /** 0 = 流畅：无遮蔽、无泛光、无多重采样、阴影 1024；1 = 均衡；2 = 极致 */
    setQuality(l) {
      qLevel = Math.max(0, Math.min(2, l | 0));
      mapSize = MAPS[qLevel]; dprCap = DPR[qLevel];
      if (key.shadow.mapSize.x !== mapSize) {
        key.shadow.mapSize.set(mapSize, mapSize);
        if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; }
      }
      postfx.setQuality(qLevel);
      if (stage.onQuality) stage.onQuality(qLevel);
      if (viewSize) stage.setSize(viewSize[0], viewSize[1]);
    },

    /**
     * 预热：把场景里所有材质的着色器程序都准备好，再不裁剪地整体画一帧。
     * 不做的话，每样东西第一次进视野都要现编译着色器——画面会卡住两三秒。
     */
    async prewarm() {
      const t0 = performance.now(), rt = renderer.getRenderTarget(), probe = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType });
      renderer.setRenderTarget(probe);            // 主画面是画进缓冲里的：绑着一个空缓冲去编译，生成的才是运行时真正用的那一版
      renderer.compile(scene, camera);
      const t1 = performance.now();
      await renderer.compileAsync(scene, camera);
      const t2 = performance.now();
      // 驱动到一个着色器第一次被用到的时候才真正编译它。一个材质一个材质地各画一次，中间让出主线程
      const drawables = [];
      scene.traverse((o) => { if ((o.isMesh || o.isPoints || o.isLine) && o.material) drawables.push(o); });
      const seen = new Set(), reps = [];
      for (const o of drawables) { const ms = Array.isArray(o.material) ? o.material : [o.material]; if (ms.some((m) => !seen.has(m))) { ms.forEach((m) => seen.add(m)); reps.push(o); } }
      const wasVisible = drawables.map((o) => o.visible), shadowAuto = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      for (const o of drawables) o.visible = false;
      for (const o of reps) {
        o.visible = true;
        const cull = o.frustumCulled;
        o.frustumCulled = false;
        renderer.render(scene, camera);
        o.frustumCulled = cull;
        o.visible = false;
        renderer.getContext().finish();
        await new Promise((r) => setTimeout(r, 0));
      }
      drawables.forEach((o, i) => { o.visible = wasVisible[i]; });
      renderer.shadowMap.autoUpdate = shadowAuto;
      renderer.setRenderTarget(rt);
      probe.dispose();
      const culled = [];
      scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
      stage.render(1 / 60, 0);
      for (const o of culled) o.frustumCulled = true;
      const t3 = performance.now();
      stage.prewarmMs = t3 - t0;
      stage.prewarmParts = [t1 - t0, t2 - t1, t3 - t2].map(Math.round);
      return stage.prewarmMs;
    },

    render(dt, time) {
      U.uTime.value = time;
      sky.update(time, camera);
      camera.getWorldPosition(_f);
      _c.set(0, 0, -1).applyQuaternion(camera.quaternion);
      const reach = Math.min(40, _f.y / Math.max(0.2, -_c.y));           // 镜头视线落地点再往前一点：阴影盒盖住整块看得见的地面
      _f.addScaledVector(_c, reach * 0.9);
      _f.y = 0;
      stage.follow(_f);
      renderer.shadowMap.needsUpdate = true;
      renderer.info.reset();
      postfx.render(dt);
    },
  };
  return stage;
}
