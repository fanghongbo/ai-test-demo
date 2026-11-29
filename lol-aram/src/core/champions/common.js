// 英雄技能共用的小工具：一次伤害、范围伤害、直线飞行物、召唤物，以及给机器人用的瞄准
import { bonusAd, bonusHp } from '../statscalc.js';
import { toward, segDist } from '../geom.js';

export const hit = (g, u, t, amount, type = 'magic', o = {}) => g.dmg(u, t, amount, type, { spell: true, ...o });
export const proc = (g, u, t, amount, type = 'magic', o = {}) => g.dmg(u, t, amount, type, { proc: true, ...o });
export const bAD = bonusAd;
export const bHP = bonusHp;
export const at = (arr, rank, off = 1) => arr[Math.max(0, Math.min(arr.length - 1, rank - off))];

// 一个圈里的敌人各吃一份伤害；顺带发一个特效事件
export function nova(g, u, x, z, r, amount, type = 'magic', o = {}) {
  const list = g.around(x, z, r, u.team, { edge: true, champsOnly: o.champsOnly, structures: o.structures });
  for (const t of list) g.dmg(u, t, typeof amount === 'function' ? amount(t) : amount, type, { spell: true, aoe: true, ...o.dmg });
  if (o.fx !== false) g.emit({ type: 'fx', t: g.time, fx: o.fx || 'burst', x, z, r, team: u.team, src: u.id, theme: u.def?.theme });
  return list;
}

// 朝 (dx, dz) 方向发一颗直线飞行物
export function lineShot(g, u, o) {
  const L0 = o.offset || 0;
  return g.missile({
    kind: 'line', owner: u, team: u.team, x: u.x + o.dx * (L0 + u.r * 0.5), z: u.z + o.dz * (L0 + u.r * 0.5), dx: o.dx, dz: o.dz,
    speed: o.speed ?? 1200, range: o.range, width: o.width ?? 55, pierce: o.pierce ?? 1, champsOnly: o.champsOnly, hitStructures: o.hitStructures,
    throughWalls: o.throughWalls, maxTime: o.maxTime, vis: o.vis, onHit: o.onHit, onEnd: o.onEnd,
  });
}

// 从施法者指向 aim 点的单位向量
export function dirTo(u, aim) {
  const dx = aim.x - u.x, dz = aim.z - u.z, L = Math.hypot(dx, dz) || 1;
  return [dx / L, dz / L];
}

export function spawnPet(g, u, spec) {
  const p = g.addUnit({ kind: 'pet', team: u.team, owner: u, ...spec });
  p.hp = p.st.maxHp;
  g.emit({ type: 'pet', t: g.time, unit: p.id, owner: u.id, x: p.x, z: p.z, sub: spec.sub, dur: spec.petUntil - g.time });
  return p;
}

// ———— 机器人用的 ————
// 射程里最值得打的敌方英雄：血越少越优先，距离也算一点
export function bestTarget(g, u, range, o = {}) {
  let best = null, bs = 1e18;
  for (const t of g.champs[1 - u.team]) {
    if (!t.alive || t.st.untargetable || !g.isVisible(t, u.team)) continue;
    const d = Math.hypot(t.x - u.x, t.z - u.z) - t.r;
    if (d > range) continue;
    if (o.maxHpFrac !== undefined && t.hp / t.st.maxHp > o.maxHpFrac) continue;
    if (o.filter && !o.filter(t)) continue;
    const s = (t.hp / t.st.maxHp) * 1000 + d * 0.5;
    if (s < bs) { bs = s; best = t; }
  }
  return best;
}

// 预判：按目标此刻的速度和飞行时间，算它待会儿会在哪
export function aimAt(g, u, t, speed, windup = 0.25) {
  const d = Math.hypot(t.x - u.x, t.z - u.z), lead = Math.max(0, d / speed + windup - 0.12);
  return { x: t.x + (t.vx || 0) * lead, z: t.z + (t.vz || 0) * lead };
}

// 从 u 到 aim 的路上有没有敌方小兵挡着
export function blocked(g, u, aim, width = 50) {
  const L = Math.hypot(aim.x - u.x, aim.z - u.z) || 1;
  for (const t of g.around(u.x + ((aim.x - u.x) / L) * L * 0.5, u.z + ((aim.z - u.z) / L) * L * 0.5, L * 0.5 + 80, u.team, {})) {
    if (t.kind !== 'minion' && t.kind !== 'pet') continue;
    if (segDist(t.x, t.z, u.x, u.z, aim.x, aim.z) < width + t.r) return true;
  }
  return false;
}

// 最近的、够得着的敌方单位（打不到英雄时用来清兵）
export function nearestUnit(g, u, range, o = {}) {
  let best = null, bd = 1e18;
  for (const t of g.around(u.x, u.z, range + u.r, u.team, { structures: o.structures, edge: true })) {
    if (t.kind === 'boss') continue;
    const d = Math.hypot(t.x - u.x, t.z - u.z);
    if (o.killable && t.hp > u.st.ad * 1.15 + 10) continue;
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}

// 把 aim 点夹在 range 里并落回桥面
export function clampAim(g, u, aim, range) {
  return toward(u.x, u.z, aim.x, aim.z, range);
}
