// 商店：买（配方里的零件自动折算）、卖、主动装备的使用
import { ITEMS, sellPrice } from './items.js';
import { recalc } from './statscalc.js';
import { toward } from './geom.js';

// itemId 是不是 rootId 配方树里的零件
function within(itemId, rootId, depth = 0) {
  const from = ITEMS[rootId].from || [];
  return from.includes(itemId) || (depth < 4 && from.some((f) => within(itemId, f, depth + 1)));
}

// 买 rootId 时会被吃掉的格子
export function recipeTake(u, rootId) {
  const take = [];
  for (let s = 0; s < 6; s++) if (u.items[s] && within(u.items[s], rootId)) take.push(s);
  return take;
}

export function priceFor(u, id) {
  const it = ITEMS[id];
  if (it.stack) {
    const s = u.items.indexOf(id);
    if (s >= 0 && (u.stacks[s] || 1) < it.stack) return it.cost;
    return u.items.includes(null) ? it.cost : Infinity;
  }
  let paid = 0;
  const take = recipeTake(u, id);
  for (const s of take) paid += ITEMS[u.items[s]].cost;
  if (!take.length && !u.items.includes(null)) return Infinity;
  return it.cost - paid;
}

export function buyItem(g, u, id) {
  const it = ITEMS[id];
  if (!it || !u.items || u.removed) return false;
  const price = priceFor(u, id);
  if (price > u.gold) return false;
  u.gold -= price;
  if (it.stack) {
    const s = u.items.indexOf(id);
    if (s >= 0) u.stacks[s] = (u.stacks[s] || 1) + 1;
    else { const e = u.items.indexOf(null); u.items[e] = id; u.stacks[e] = 1; }
  } else {
    for (const s of recipeTake(u, id)) u.items[s] = null;
    u.items[u.items.indexOf(null)] = id;
  }
  recalc(u);
  g.emit({ type: 'buy', t: g.time, unit: u.id, id, cost: price });
  return true;
}

export function sellItem(g, u, slot) {
  const id = u.items[slot];
  if (!id) return false;
  u.items[slot] = null;
  delete u.stacks[slot];
  u.gold += sellPrice(id);
  recalc(u);
  g.emit({ type: 'sell', t: g.time, unit: u.id, id });
  return true;
}

// itemId 是不是 rootId 配方树里的零件（是 root 的零件，或者零件的零件）
const inTree = (id, root, depth = 0) => { const from = ITEMS[root].from || []; return from.includes(id) || (depth < 3 && from.some((f) => inTree(id, f, depth + 1))); };
// 已经拥有成品，或者拥有能合成它的东西
const covers = (owned, id) => owned === id || inTree(id, owned);
// 零件 part 已经在包里了：要么直接有，要么在它的某个上级零件里（上级得是 target 这条路线上的）
const hasPart = (u, target, part) => u.items.some((x) => x && inTree(x, target) && (x === part || inTree(part, x)));
const partsOf = (id, out = [], depth = 0) => { for (const f of ITEMS[id].from || []) { out.push(f); if (depth < 3) partsOf(f, out, depth + 1); } return out; };

// 出装表里下一个该买、包里还没有的
export function nextInBuild(u) { return u.def.build.find((id) => !u.items.some((x) => x && covers(x, id))); }

/** 照着出装顺序买一件：买得起成品就买成品，买不起就先买它配方里最贵的、买得起的小件。买到东西返回 true */
export function autoBuy(g, u) {
  if (u.removed || !u.items || !u.def.build) return false;
  const next = nextInBuild(u);
  if (!next) return false;
  const price = priceFor(u, next);
  // 包满了：把最便宜的出门装卖了腾位置
  if (price === Infinity && u.gold >= ITEMS[next].cost - 300) {
    let k = -1, c = 1e9;
    u.items.forEach((x, i) => { if (x && ITEMS[x].cost <= 450 && ITEMS[x].cost < c) { c = ITEMS[x].cost; k = i; } });
    if (k >= 0) sellItem(g, u, k);
  }
  if (priceFor(u, next) <= u.gold) return buyItem(g, u, next);
  let pick = null, pc = 0;
  for (const part of partsOf(next)) {
    if (hasPart(u, next, part)) continue;
    if (ITEMS[part].cost <= u.gold && ITEMS[part].cost > pc && priceFor(u, part) <= u.gold) { pc = ITEMS[part].cost; pick = part; }
  }
  return pick ? buyItem(g, u, pick) : false;
}

const STASIS = { invulnerable: true, untargetable: true, noMove: true, noAttack: true, noCast: true };

export function useItem(g, u, slot, aim = {}) {
  const id = u.items[slot];
  if (!id || !u.alive) return false;
  const act = ITEMS[id].active;
  if (!act || g.time < (u.itemCd[id] || 0)) return false;
  let fx = u.x, fz = u.z;
  switch (act) {
    case 'potion': {
      if (g.time < (u.itemCd.potion || 0)) return false;
      u.itemCd.potion = g.time + 1;
      u.stacks[slot] -= 1;
      if (u.stacks[slot] <= 0) { u.items[slot] = null; delete u.stacks[slot]; }
      g.buff(u, { id: 'potion', src: u, dur: 8, data: { tick: 0 }, onUpdate(v, gg, dt, bf) { bf.data.tick += dt; if (bf.data.tick >= 0.5) { bf.data.tick -= 0.5; gg.heal(u, v, 10, true); if (v.st.maxMana > 0) v.mana = Math.min(v.st.maxMana, v.mana + 5); } } });
      g.emit({ type: 'potion', t: g.time, unit: u.id });
      return true;
    }
    case 'youmuu':
      g.buff(u, { id: 'youmuu', src: u, dur: 6, mods: { msMult: 1.25, asMult: 1.4 } });
      u.itemCd[id] = g.time + 60;
      break;
    case 'botrk': {
      const t = aim.target;
      if (!t || !g.attackable(u, t) || Math.hypot(t.x - u.x, t.z - u.z) > 550 + t.r) return false;
      const d = g.dmg(u, t, Math.min(t.hp * 0.1, t.kind === 'champ' ? 1e9 : 90), 'magic', { spell: true });
      g.heal(u, u, d, true);
      g.buff(t, { id: 'botrkSlow', src: u, dur: 2, cc: 'slow', data: { pct: 0.25 } });
      fx = t.x; fz = t.z;
      u.itemCd[id] = g.time + 60;
      break;
    }
    case 'randuin': {
      for (const t of g.enemiesAround(u, u.x, u.z, 500, 'unit')) g.buff(t, { id: 'randuinSlow', src: u, dur: 2, cc: 'slow', data: { pct: 0.5 } });
      g.emit({ type: 'fx', t: g.time, fx: 'frost', x: u.x, z: u.z, r: 500, team: u.team });
      u.itemCd[id] = g.time + 60;
      break;
    }
    case 'gargoyle': {
      const bonus = Math.max(0, u.st.maxHp - (u.base.hp + u.base.hpL * (u.level - 1)));
      g.shield(u, 60 + bonus * 0.8, 2.5);
      u.itemCd[id] = g.time + 90;
      break;
    }
    case 'redemption': {
      const [x, z] = toward(u.x, u.z, aim.x ?? u.x, aim.z ?? u.z, 900);
      fx = x; fz = z;
      g.zone({ x, z, r: 550, team: u.team, ally: true, champsOnly: true, dur: 0.6, vis: { kind: 'redemption' }, onExpire(zn) { for (const a of g.alliesAround(zn.x, zn.z, zn.r, zn.team, { champsOnly: true })) { g.heal(u, a, 180 + 14 * u.level, true); g.emit({ type: 'heal', t: g.time, src: u.id, target: a.id, amount: 180 + 14 * u.level }); } } });
      u.itemCd[id] = g.time + 120;
      break;
    }
    case 'locket': {
      const amt = 110 + 12 * u.level;
      for (const a of g.alliesAround(u.x, u.z, 650, u.team, { champsOnly: true })) g.shield(a, amt, 2.5, { src: u });
      g.emit({ type: 'fx', t: g.time, fx: 'locket', x: u.x, z: u.z, r: 650, team: u.team });
      u.itemCd[id] = g.time + 120;
      break;
    }
    case 'stasis':
      g.buff(u, { id: 'stasis', src: u, dur: 2.5, mods: STASIS, onExpire(v, gg) { v.lastDamage = gg.time; } });
      u.itemCd[id] = g.time + 120;
      break;
    default: return false;
  }
  g.emit({ type: 'itemActive', t: g.time, unit: u.id, id, x: fx, z: fz });
  return true;
}
