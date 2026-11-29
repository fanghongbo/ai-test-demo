// 移动和碰撞：每个单位朝目的地走一步，再把互相挤在一起的单位推开，最后夹在桥面里
import { clampMap, segDist } from './geom.js';

const MASS = { champ: 1.7, pet: 1.0, minion: 0.6, boss: 4, sled: 3 };

// 朝 (tx, tz) 走的方向。前面有防御塔 / 枢纽挡着就绕过去：先奔向圆的切点，贴上去以后沿着圆周走，
// 绕到哪一侧在绕的过程中保持不变，免得左右摇摆卡在原地。身边挤着的单位也会被轻轻让开
export function steerDir(g, u, tx, tz) {
  const dx = tx - u.x, dz = tz - u.z, L = Math.hypot(dx, dz);
  if (L < 1e-3) return [0, 0, 0];
  const fx = dx / L, fz = dz / L;
  let sx = fx, sz = fz, blk = null, bd = 1e18;
  for (const o of g.obstacles) {
    const R = o.r + u.r + 14, d = Math.hypot(o.x - u.x, o.z - u.z), ahead = Math.max(0, R - d + 8);
    // 已经贴着圆周、而且是背对圆心走的，不算挡路
    if (ahead > L || segDist(o.x, o.z, u.x + fx * ahead, u.z + fz * ahead, tx, tz) >= R - 1) continue;
    if (d < bd) { bd = d; blk = { o, R, d }; }
  }
  if (blk) {
    const { o, R, d } = blk;
    let side = u.detour && u.detour.id === o.id ? u.detour.side : 0;
    if (!side) {
      const cross = dx * (o.z - u.z) - dz * (o.x - u.x);
      side = Math.abs(cross) > 1 ? Math.sign(cross) : (u.z - o.z >= 0 ? -1 : 1);
      u.detour = { id: o.id, side };
    }
    const base = Math.atan2(u.z - o.z, u.x - o.x), ang = d > R + 30 ? base + side * Math.acos(Math.min(1, R / d)) : base + side * 0.9;
    sx = o.x + Math.cos(ang) * (R + 4) - u.x; sz = o.z + Math.sin(ang) * (R + 4) - u.z;
    const n = Math.hypot(sx, sz) || 1;
    sx /= n; sz /= n;
  } else u.detour = null;
  const mu = MASS[u.kind] || 1;
  for (const v of g.solid) {
    if (v === u) continue;
    const rx = u.x - v.x, rz = u.z - v.z, d = Math.hypot(rx, rz), min = u.r + v.r;
    if (d > min + 70 || d < 1e-3 || rx * sx + rz * sz > 0.35 * d) continue;
    const w = (1 - (d - min) / 70) * ((MASS[v.kind] || 1) / mu) * 0.9;
    sx += (rx / d) * w; sz += (rz / d) * w;
  }
  const n = Math.hypot(sx, sz) || 1;
  return [sx / n, sz / n, L];
}

export function updateMovement(g, dt) {
  for (const u of g.units) {
    if (!u.alive || u.static) continue;
    if (u.dash) { u.vx = u.dash.dx * u.dash.speed; u.vz = u.dash.dz * u.dash.speed; u.moving = true; continue; }
    const m = u.move, px = u.x, pz = u.z;
    if (m && (m.x || m.z)) {
      const L = Math.hypot(m.x, m.z), ms = Math.max(110, u.st.ms * (1 - u.cc.slow)), step = Math.min(L, ms * dt);
      u.x += (m.x / L) * step; u.z += (m.z / L) * step;
      u.facing = Math.atan2(m.z, m.x);
      u.moving = L > 4;
    } else u.moving = false;
    u.vx = (u.x - px) / dt; u.vz = (u.z - pz) / dt;
  }
  resolve(g);
  for (const u of g.units) {
    if (!u.alive || u.static) continue;
    const c = clampMap(u.x, u.z);
    u.x = c[0]; u.z = c[1];
  }
}

function resolve(g) {
  const list = g.solid;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        const dx = b.x - a.x, dz = b.z - a.z, min = a.r + b.r, d2 = dx * dx + dz * dz;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2), ma = MASS[a.kind] || 1, mb = MASS[b.kind] || 1, push = (min - d) / (ma + mb);
        const nx = d > 1e-4 ? dx / d : Math.cos(i * 2.4 + j), nz = d > 1e-4 ? dz / d : Math.sin(i * 2.4 + j);
        a.x -= nx * push * mb; a.z -= nz * push * mb;
        b.x += nx * push * ma; b.z += nz * push * ma;
      }
      for (const o of g.obstacles) {
        const dx = a.x - o.x, dz = a.z - o.z, min = o.r + a.r, d = Math.hypot(dx, dz);
        if (d >= min || d < 1e-4) continue;
        a.x += (dx / d) * (min - d); a.z += (dz / d) * (min - d);
      }
    }
  }
}
