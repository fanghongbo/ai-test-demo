// 普通攻击和技能的出手：前摇、命中、法术生效
import { withHaste } from './stats.js';
import { fireHooks } from './hooks.js';
import { dealDamage, heal, addShield } from './combat.js';
import { toward } from './geom.js';
import { removeBuff } from './buffs.js';

export const edgeDist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) - a.r - b.r;

export function tryAttack(g, u, t) {
  if (!u.cc.canAttack || u.cast || u.dash || g.time < u.nextAA) return false;
  if (edgeDist(u, t) > u.st.range + 60) return false;
  u.facing = Math.atan2(t.z - u.z, t.x - u.x);
  const w = Math.min(0.3, (u.windup || 0.3) / Math.max(0.25, u.st.as));
  u.cast = { type: 'attack', target: t, t: w, total: w, start: g.time };
  u.lastAAAt = g.time;
  g.events.push({ type: 'windup', t: g.time, unit: u.id, target: t.id, dur: w });
  return true;
}

export function aaHit(g, u, t, o = {}) {
  if (!t.alive || !t.st || t.st.untargetable) return 0;
  const blind = u.cc.blind, crit = !blind && g.rand() < u.st.crit;
  const ctx = { bonus: [], crit, range: 0 };
  fireHooks(g, u, 'onAttack', t, ctx);
  let dealt = 0, mult = crit ? u.st.critDmg : 1;
  // 防御塔连续打同一个英雄，一下比一下疼
  if (u.kind === 'turret' && t.kind === 'champ') {
    u.heat = u.heatId === t.id && u.heatT > 0 ? u.heat + 1 : 0;
    u.heatId = t.id; u.heatT = 3;
    mult *= Math.min(2.2, 1 + 0.4 * u.heat);
  }
  if (blind) g.events.push({ type: 'miss', t: g.time, unit: u.id, target: t.id });
  else dealt = dealDamage(g, u, t, u.st.ad * mult, 'physical', { basic: true, crit, dmgScale: (t.kind === 'turret' || t.kind === 'nexus') && (u.kind === 'minion' || u.kind === 'pet') ? 0.7 : 1 });
  if (u.st.lifesteal > 0 && dealt > 0) {
    const want = dealt * u.st.lifesteal, real = heal(g, u, u, want, true);
    if (u.st.has('bt') && want > real) addShield(g, u, want - real, 15, { id: 'bt', src: u });
  }
  for (const b of ctx.bonus) dealDamage(g, u, t, b.amount, b.type, { basic: true, proc: true, crit });
  fireHooks(g, u, 'onHit', t, dealt, { crit });
  g.events.push({ type: 'hit', t: g.time, unit: u.id, target: t.id, crit, miss: blind, ranged: !!u.ranged });
  return dealt;
}

function fireAA(g, u, t) {
  g.missile({ kind: 'homing', owner: u, team: u.team, target: t, x: u.x, z: u.z, dx: 1, dz: 0, speed: u.aaSpeed, onHit: (tt) => aaHit(g, u, tt), vis: { shape: 'aa', theme: u.def?.theme, ranged: true } });
}

export function updateCasts(g, dt) {
  for (const u of g.units) {
    if (!u.cast || !u.alive) continue;
    u.cast.t -= dt;
    if (u.cast.t > 1e-4) continue;
    const c = u.cast;
    u.cast = null;
    if (c.type === 'attack') {
      const t = c.target;
      if (t && t.alive && !t.st.untargetable && edgeDist(u, t) <= u.st.range + 220) {
        if (u.ranged) fireAA(g, u, t);
        else aaHit(g, u, t);
      }
      u.nextAA = c.start + 1 / u.st.as;
    } else if (c.type === 'spell') finishCast(g, u, c.i, c.aim);
  }
}

// 按技能。返回 false 表示没按出来（冷却、没蓝、被控住、目标不对）
export function startCast(g, u, key, aim = {}) {
  const i = typeof key === 'number' ? key : 'QWER'.indexOf(key);
  if (i < 0 || !u.alive || !u.def) return false;
  const sp = u.def.spells[i], rank = u.skill[i];
  if (!rank) return false;
  const r = u.recast;
  if (r && r.i === i) {
    u.recast = null;
    if (g.time <= r.until && sp.onRecast && !u.cast) {
      u.facing = r.aim ? Math.atan2(r.aim.z - u.z, r.aim.x - u.x) : u.facing;
      g.events.push({ type: 'cast', t: g.time, unit: u.id, key: i, rank, aim: r.aim, recast: true });
      sp.onRecast(g, u, r.data, r.aim);
    }
    return true;
  }
  // 可以再按一次提前结束的技能（比如盖伦的 E）：先把效果停掉，不进冷却
  if (sp.cancel && u.buffs.has(sp.cancel)) {
    removeBuff(g, u, sp.cancel);
    if (sp.onCancel) sp.onCancel(g, u);
    g.events.push({ type: 'castCancel', t: g.time, unit: u.id });
    return true;
  }
  if (u.cast || !u.cc.canCast) return false;
  if (g.time < u.cds[i]) return false;
  const cost = sp.cost ? sp.cost[rank - 1] : 0;
  if (!u.st.noMana && u.st.maxMana > 0 && u.mana < cost) { g.events.push({ type: 'nomana', t: g.time, unit: u.id }); return false; }
  const range = typeof sp.range === 'function' ? sp.range(u) : sp.range || 0;
  let a;
  if (sp.aim === 'unit') {
    let t = aim.target;
    if (sp.team === 'ally' && (!t || t.team !== u.team || !t.alive || t.st.untargetable)) t = sp.selfOk === false ? null : u;
    if (!t) return false;
    if (sp.team !== 'ally' && (!g.attackable(u, t) || (t.kind === 'minion' && sp.champsOnly))) return false;
    if (sp.maxRange !== false && Math.hypot(t.x - u.x, t.z - u.z) > range + t.r + u.r) {
      if (sp.autowalk === false) return false;
      u.order = { type: 'castmove', i, aim: { target: t } };
      return true;
    }
    a = { target: t, x: t.x, z: t.z };
  } else if (sp.aim === 'point' || sp.aim === 'direction' || sp.aim === 'none') {
    const [x, z] = sp.aim === 'none' ? [u.x, u.z] : toward(u.x, u.z, aim.x ?? u.x + Math.cos(u.facing) * range, aim.z ?? u.z + Math.sin(u.facing) * range, range);
    a = { x, z };
  } else a = { x: aim.x ?? u.x, z: aim.z ?? u.z };
  if (sp.valid && !sp.valid(g, u, a, rank)) return false;
  if (sp.aim !== 'none') u.facing = Math.atan2(a.z - u.z, a.x - u.x) || u.facing;
  const w = typeof sp.windup === 'function' ? sp.windup(u) : sp.windup ?? 0.25;
  u.move = null;
  if (sp.lock === false) finishCast(g, u, i, a);
  else { u.cast = { type: 'spell', i, aim: a, t: w, total: w }; g.events.push({ type: 'castStart', t: g.time, unit: u.id, key: i, aim: a, dur: w }); }
  return true;
}

export function finishCast(g, u, i, aim) {
  const sp = u.def.spells[i], rank = u.skill[i];
  u.cds[i] = g.time + withHaste(sp.cd[rank - 1], sp.noHaste ? 0 : u.st.haste);
  if (!u.st.noMana) u.mana -= sp.cost ? sp.cost[rank - 1] : 0;
  u.spellsCast = (u.spellsCast || 0) + 1;
  g.events.push({ type: 'cast', t: g.time, unit: u.id, key: i, rank, aim });
  fireHooks(g, u, 'onSpellCast', sp, aim);
  sp.cast(g, u, aim, rank);
}

export function openRecast(g, u, i, dur, data, aim) {
  u.recast = { i, until: g.time + dur, data, aim };
}
