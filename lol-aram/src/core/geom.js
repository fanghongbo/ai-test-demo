// 平面几何：距离、点到线段的距离、线段相交、夹在能走的范围里
import { halfWidthAt, MAP } from './const.js';

export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

export function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function cross(ox, oz, ax, az, bx, bz) { return (ax - ox) * (bz - oz) - (az - oz) * (bx - ox); }
export function segCross(ax, az, bx, bz, cx, cz, dx, dz) {
  const d1 = cross(ax, az, bx, bz, cx, cz), d2 = cross(ax, az, bx, bz, dx, dz), d3 = cross(cx, cz, dx, dz, ax, az), d4 = cross(cx, cz, dx, dz, bx, bz);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

export function clampMap(x, z) {
  const ax = Math.min(MAP.endX, Math.max(-MAP.endX, x)), h = halfWidthAt(ax) - 10;
  return [ax, Math.min(h, Math.max(-h, z))];
}

// 以 (cx, cz) 为圆心、range 为半径的圆里，离 (x, z) 最近的点
export function toward(cx, cz, x, z, range) {
  const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
  if (d <= range) return [x, z];
  return [cx + (dx / d) * range, cz + (dz / d) * range];
}

// 预测一个在移动的目标 delay 秒之后的位置（用来瞄准技能）
export function predict(t, delay) {
  return [t.x + (t.vx || 0) * delay, t.z + (t.vz || 0) * delay];
}

export const angleDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
