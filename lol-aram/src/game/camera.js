// 镜头：像《英雄联盟》那样斜着往下看。默认锁在自己的英雄上（Y 切换），也能用方向键或鼠标贴着窗口边平移，滚轮缩放
import * as THREE from 'three';
import { halfWidthAt } from '../core/const.js';

const EDGE = 14;
const _target = new THREE.Vector3(), _pos = new THREE.Vector3(), _ray = new THREE.Raycaster(), _ndc = new THREE.Vector2(), _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), _hit = new THREE.Vector3(), _v = new THREE.Vector3();

export function createCameraRig(camera, canvas) {
  const st = { x: 0, z: 0, yaw: 0, pitch: 55 * Math.PI / 180, dist: 17, lock: true, space: false, mouse: [-1, -1], keys: new Set(), edgePan: true, shake: 0, shakeT: 0, focusY: 0.9 };
  function place() {
    const cp = Math.cos(st.pitch), sp = Math.sin(st.pitch), sh = st.shake > 0 ? st.shake : 0, t = st.shakeT;
    _target.set(st.x + Math.cos(t * 61) * sh * 0.05, st.focusY + Math.sin(t * 47) * sh * 0.03, st.z + Math.sin(t * 53) * sh * 0.05);
    _pos.set(st.x - Math.cos(st.yaw) * cp * st.dist, st.focusY + sp * st.dist, st.z + Math.sin(st.yaw) * cp * st.dist);
    camera.position.copy(_pos);
    camera.lookAt(_target);
    camera.updateMatrixWorld();
  }
  place();
  const clampX = (x) => Math.min(82, Math.max(-82, x));
  const clampZ = (x, z) => { const h = halfWidthAt(x * 100) / 100 + 7; return Math.min(h, Math.max(-h, z)); };
  return {
    st, place,
    /** focus：自己的英雄此刻在画面上的位置（米）。没有就自由平移 */
    update(dt, focus) {
      if (st.shake > 0) { st.shake = Math.max(0, st.shake - dt * 3.2); st.shakeT += dt; }
      if ((st.lock || st.space) && focus) { st.x += (focus.x - st.x) * (1 - Math.exp(-16 * dt)); st.z += (focus.z - st.z) * (1 - Math.exp(-16 * dt)); }
      else {
        let px = 0, pz = 0;
        if (st.keys.has('ArrowLeft')) px -= 1; if (st.keys.has('ArrowRight')) px += 1;
        if (st.keys.has('ArrowUp')) pz -= 1; if (st.keys.has('ArrowDown')) pz += 1;
        if (st.edgePan && st.mouse[0] >= 0) { const w = canvas.clientWidth, h = canvas.clientHeight; if (st.mouse[0] < EDGE) px -= 1; else if (st.mouse[0] > w - EDGE) px += 1; if (st.mouse[1] < EDGE) pz -= 1; else if (st.mouse[1] > h - EDGE) pz += 1; }
        if (px || pz) { const k = 15 * Math.pow(1.1, (st.dist - 17) / 2) * dt * (st.speed || 1); st.x += px * k; st.z += pz * k; }
      }
      st.x = clampX(st.x); st.z = clampZ(st.x, st.z);
      place();
    },
    zoom(steps) { st.dist = Math.min(30, Math.max(11, st.dist * Math.pow(1.1, steps))); place(); },
    jump(x, z) { st.x = clampX(x); st.z = clampZ(st.x, z); place(); },
    /** 屏幕上的一个点落在地面的哪里（米）。落在地平线以外返回 null */
    toGround(clientX, clientY, out = {}) {
      const r = canvas.getBoundingClientRect();
      _ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      _ray.setFromCamera(_ndc, camera);
      if (!_ray.ray.intersectPlane(_plane, _hit)) return null;
      out.x = _hit.x; out.z = _hit.z;
      return out;
    },
    /** 世界坐标（米）投到屏幕上。out：{ x, y, nx, ny, front, depth }（x / y 是相对画布的像素；nx / ny 是 −1..1 的归一化坐标，画面正好是 ±1） */
    toScreen(x, y, z, out = {}) {
      const r = canvas.getBoundingClientRect();
      _v.set(x, y, z).project(camera);
      out.x = (_v.x * 0.5 + 0.5) * r.width; out.y = (-_v.y * 0.5 + 0.5) * r.height; out.nx = _v.x; out.ny = _v.y;
      out.front = _v.z < 1 && Math.abs(_v.x) < 1.2 && Math.abs(_v.y) < 1.2;
      return out;
    },
  };
}
