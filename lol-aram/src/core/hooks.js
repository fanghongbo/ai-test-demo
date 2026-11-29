// 钩子分发：英雄被动、身上的增益、装备被动三处都可以挂同名的钩子
import { ITEMS } from './items.js';
import { PASSIVES } from './itempassives.js';

export function passiveIds(u) {
  const out = [];
  if (!u.items) return out;
  for (const id of u.items) {
    const p = id && ITEMS[id].passive;
    if (p && !out.includes(p)) out.push(p);
  }
  return out;
}

// 钩子签名：(u, g, ...args)；增益上的钩子多带一个自己的记录。有返回值的钩子，最后一个非 undefined 的返回值作为结果
export function fireHooks(g, u, name, ...args) {
  let r;
  const h = u.def?.hooks;
  if (h && h[name]) { const x = h[name](u, g, ...args); if (x !== undefined) r = x; }
  for (const bf of [...u.buffs.values()]) if (bf[name]) { const x = bf[name](u, g, ...args, bf); if (x !== undefined) r = x; }
  for (const id of passiveIds(u)) { const f = PASSIVES[id]?.[name]; if (f) { const x = f(u, g, ...args); if (x !== undefined) r = x; } }
  return r;
}
