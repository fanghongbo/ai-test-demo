// 英雄头像：把 3D 模型请到一个小场景里，打上灯，正面偏侧着拍一张，读回来贴到选人界面和底栏上
import * as THREE from 'three';
import { createChampion, KITS } from '../render/champions.js';
import { freeGroup } from './units.js';

const SIZE = 256;

/** @returns {Map<string, HTMLCanvasElement>} 英雄 id → 头像 */
export function renderPortraits(stage, M) {
  const renderer = stage.renderer, out = new Map();
  const scene = new THREE.Scene();
  scene.environment = stage.scene.environment;
  scene.environmentIntensity = 0.55;
  // 主光在左前上方，投一道影子（肩甲压在胸口上的阴影全靠它）；右边一盏冷的补光；背后左右各一盏轮廓光
  const key = new THREE.DirectionalLight(0xfff0dc, 3.4); key.position.set(2.4, 3.4, 2.8); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left: -1.4, right: 1.4, top: 1.4, bottom: -1.4, near: 0.5, far: 10 }); key.shadow.camera.updateProjectionMatrix();
  const fill = new THREE.DirectionalLight(0x9fc4ff, 0.8); fill.position.set(-2.6, 1.1, 2.4);
  const rim = new THREE.DirectionalLight(0xcfe6ff, 2.6); rim.position.set(-1.8, 2.8, -3);
  const rim2 = new THREE.DirectionalLight(0xffd9a8, 1.5); rim2.position.set(2.6, 1.2, -2.8);
  scene.add(key, fill, rim, rim2);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.05, 30);
  const rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: true, stencilBuffer: false });
  rt.texture.colorSpace = THREE.SRGBColorSpace;                      // 这样写进缓冲的就是调过色、排好 sRGB 的，和画面里一个样
  const px = new Uint8Array(SIZE * SIZE * 4), row = new Uint8Array(SIZE * 4);
  const prev = renderer.getRenderTarget(), tone = renderer.toneMapping, exp = renderer.toneMappingExposure, shadow = renderer.shadowMap.enabled, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
  renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.2; renderer.shadowMap.enabled = true;
  for (const id of Object.keys(KITS)) {
    const rig = createChampion(M, id, 0);
    rig.ring.visible = false;
    scene.add(rig.group);
    rig.pose({ id: 3, vx: 0, vz: 0, moving: false, cc: { stun: false, air: false }, cast: null }, 0.7, 0.016);
    rig.B.shoulderR.rotation.z -= 0.3; rig.B.shoulderR.rotation.x -= 0.35;             // 拿兵器的那条手臂往后往外让一点，别挡着脸
    rig.group.rotation.y = -0.5;                                        // 脸朝镜头偏一点
    const bb = rig.mesh.geometry.boundingBox || (rig.mesh.geometry.computeBoundingBox(), rig.mesh.geometry.boundingBox), top = Math.min(2.1, bb.max.y), s = rig.o.size || 1;
    const hy = top * 0.855, d = top * 1.06;
    camera.position.set(d * 0.82, hy + top * 0.07, d * 0.62);           // 机位比眼睛略低一点，看着有精神
    camera.lookAt(0.05, hy + top * 0.02, 0);
    camera.updateMatrixWorld();
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(rt, 0, 0, SIZE, SIZE, px);
    // 显卡那边的图是上下颠倒的：倒过来，再拷到一张 Canvas 上
    const img = new ImageData(SIZE, SIZE);
    for (let y = 0; y < SIZE; y++) { row.set(px.subarray((SIZE - 1 - y) * SIZE * 4, (SIZE - y) * SIZE * 4)); img.data.set(row, y * SIZE * 4); }
    const layer = document.createElement('canvas');
    layer.width = layer.height = SIZE;
    layer.getContext('2d').putImageData(img, 0, 0);
    // 背景：主题色的暗光晕，中间亮、四周黑，底下再压暗一点
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    const g = c.getContext('2d'), main = new THREE.Color(KITS[id].colors?.glow ?? KITS[id].colors?.cloth ?? 0x4a6a9a);
    const rad = g.createRadialGradient(SIZE * 0.5, SIZE * 0.42, SIZE * 0.04, SIZE * 0.5, SIZE * 0.46, SIZE * 0.62);
    rad.addColorStop(0, `rgb(${Math.round(40 + main.r * 90)},${Math.round(40 + main.g * 90)},${Math.round(52 + main.b * 90)})`);
    rad.addColorStop(0.55, `rgb(${Math.round(12 + main.r * 26)},${Math.round(14 + main.g * 26)},${Math.round(22 + main.b * 30)})`);
    rad.addColorStop(1, '#04070c');
    g.fillStyle = rad; g.fillRect(0, 0, SIZE, SIZE);
    g.drawImage(layer, 0, 0);
    const v = g.createRadialGradient(SIZE / 2, SIZE / 2, SIZE * 0.3, SIZE / 2, SIZE / 2, SIZE * 0.74);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = v; g.fillRect(0, 0, SIZE, SIZE);
    out.set(id, c);
    scene.remove(rig.group);
    freeGroup(rig.group, new Set());
  }
  renderer.setRenderTarget(prev);
  renderer.setClearColor(cc, ca);
  renderer.toneMapping = tone; renderer.toneMappingExposure = exp; renderer.shadowMap.enabled = shadow;
  rt.dispose();
  return out;
}
