// 伤害、治疗、护盾、死亡结算（击杀 / 助攻 / 赏金 / 经验）。所有走伤害的地方都经过这里
import { mitigation, xpToNext, respawnTime } from './stats.js';
import { MAX_LEVEL, ECON, XP } from './const.js';
import { recalc } from './statscalc.js';
import { addBuff, clearBuffs, shieldOf, cancelRecall, interruptAction } from './buffs.js';
import { fireHooks } from './hooks.js';

export function dealDamage(g, src, target, amount, type, o = {}) {
  if (!target.alive || !(amount > 0) || !target.st) return 0;
  if (target.st.invulnerable || (target.st.untargetable && !o.toUntargetable)) return 0;
  if (src && src.team === target.team && !o.friendly) return 0;
  const owner = ownerChamp(g, src);
  if (o.spell && src && src.team !== target.team && target.st.spellshield) { g.blockSpell(target); return 0; }
  let dmg = amount;
  if (src && src.st) {
    dmg *= src.st.dmgOut;
    if (type === 'physical') dmg *= mitigation((target.st.armor - src.st.pen) * (1 - src.st.penPct));
    else if (type === 'magic') dmg *= mitigation((target.st.mr - src.st.mpen) * (1 - src.st.mpenPct));
  }
  dmg *= target.st.dmgIn * (o.dmgScale ?? 1);
  if (o.basic) { dmg *= target.st.aaReduce; if (o.crit) dmg *= target.st.critTaken; }
  let absorbed = 0;
  let sh = shieldOf(target);
  if (sh > 0) { const a = Math.min(sh, dmg); absorb(target, a, false); absorbed += a; }
  if (absorbed < dmg && type === 'magic') { sh = shieldOf(target, true); if (sh > 0) { const a = Math.min(sh, dmg - absorbed); absorb(target, a, true); absorbed += a; } }
  const lost = dmg - absorbed;
  target.hp -= lost;
  target.lastDamage = g.time;
  if (src && src.team !== target.team) {
    if (owner && owner.kind === 'champ') {
      target.dmgBy.set(owner.id, g.time);
      if (target.kind === 'champ') owner.dmgToChamp += dmg;
    }
    if (target.kind === 'champ') {
      if (src.kind === 'champ' || (owner && owner.kind === 'champ') || src.kind === 'turret' || src.kind === 'nexus') cancelRecall(g, target);   // 小兵打不断回城
      if (src.kind === 'champ' || (owner && owner.kind === 'champ')) target.lastChampDamage = g.time;
      if (o.basic && src.kind === 'champ') target.lastChampAA = g.time;
    }
    if ((o.basic || o.spell) && src.kind === 'champ' && target.kind === 'champ') { src.lastChampHit = g.time; src.lastVictim = target; }
    if (o.basic) target.lastAABy = src;
  }
  g.events.push({ type: 'dmg', t: g.time, src: src ? src.id : null, target: target.id, x: target.x, z: target.z, amount: Math.round(dmg), absorbed: Math.round(absorbed), kind: type, crit: !!o.crit, basic: !!o.basic, spell: !!o.spell });
  const info = { amount: dmg, raw: amount, type, basic: !!o.basic, spell: !!o.spell, crit: !!o.crit, src, proc: !!o.proc, absorbed };
  fireHooks(g, target, 'onDamaged', info);
  if (owner && !o.proc) {
    fireHooks(g, owner, 'onDeal', target, info);
    if (owner.st.omnivamp > 0 && lost > 0) heal(g, owner, owner, dmg * owner.st.omnivamp, true);
  }
  if (target.hp <= 0.0001) killUnit(g, target, src);
  return dmg;
}

function absorb(u, amount, magicOnly) {
  let left = amount;
  for (const bf of u.buffs.values()) {
    if (left <= 0) break;
    if (bf.shield && (!magicOnly || bf.shield.magicOnly) && bf.shield.amt > 0) { const a = Math.min(bf.shield.amt, left); bf.shield.amt -= a; left -= a; }
  }
}

export function heal(g, src, target, amount, raw = false) {
  if (!target.alive || !(amount > 0) || target.st.healAmp <= 0) return 0;
  const amt = amount * (raw ? 1 : target.st.healAmp);
  const real = Math.min(target.st.maxHp - target.hp, amt);
  target.hp += real;
  if (real > 0.5) g.events.push({ type: 'heal', t: g.time, src: src ? src.id : null, target: target.id, amount: Math.round(real) });
  return real;
}

export function addShield(g, target, amount, dur, o = {}) {
  const amt = amount * target.st.shieldPow;
  addBuff(g, target, { id: o.id || 'shield', src: o.src, dur, shield: { amt, magicOnly: !!o.magicOnly } });
  g.events.push({ type: 'shield', t: g.time, unit: target.id, amount: Math.round(amt), magicOnly: !!o.magicOnly });
}

export function ownerChamp(g, u) {
  for (let k = 0; u && k < 6; k++) { if (u.kind === 'champ') return u; u = u.owner; }
  return null;
}

export function addXp(g, u, amount) {
  if (u.level >= MAX_LEVEL || !(amount > 0)) return;
  u.xp += amount;
  while (u.level < MAX_LEVEL && u.xp >= xpToNext(u.level)) {
    u.xp -= xpToNext(u.level);
    u.level++;
    u.skillPts++;
    recalc(u);
    fireHooks(g, u, 'onLevel');
    g.events.push({ type: 'levelup', t: g.time, unit: u.id, level: u.level });
  }
}

export function addGold(g, u, amount, kind) {
  if (!(amount > 0)) return;
  u.gold += amount;
  u.earned += amount;
  g.events.push({ type: 'gold', t: g.time, unit: u.id, amount: Math.round(amount), kind });
}

export function xpAround(g, x, z, team, amount) {
  for (const c of g.champs[team]) if (c.alive && Math.hypot(c.x - x, c.z - z) <= XP.radius) addXp(g, c, amount);
}

export function killUnit(g, unit, killer) {
  if (!unit.alive) return;
  if (unit.kind === 'champ') {
    const saved = fireHooks(g, unit, 'onFatal', killer);
    if (saved) return;
    championDeath(g, unit, killer);
  } else if (unit.kind === 'minion' || unit.kind === 'pet') minionDeath(g, unit, killer);
  else if (unit.kind === 'turret') g.turretDown(unit, killer);
  else if (unit.kind === 'nexus') g.nexusDown(unit, killer);
  else if (unit.kind === 'boss') g.bossDown(unit, killer);
}

function champCredit(g, victim, killer) {
  if (killer && killer.team !== victim.team) {
    if (killer.kind === 'champ') return killer;
    const o = ownerChamp(g, killer);
    if (o && o.team !== victim.team) return o;
  }
  return null;
}

function championDeath(g, u, killer) {
  let credit = champCredit(g, u, killer), recent = -1;
  if (!credit) {
    // 死在小兵或防御塔手里，但 10 秒内被对面的英雄打过：算最后动手的那位英雄的
    for (const [id, t] of u.dmgBy) {
      const c = g.byId(id);
      if (c && c.team !== u.team && g.time - t <= XP.assistWindow && t > recent) { credit = c; recent = t; }
    }
  }
  const assists = [];
  for (const [id, t] of u.dmgBy) {
    const c = g.byId(id);
    if (c && c !== credit && c.team !== u.team && g.time - t <= XP.assistWindow) assists.push(c);
  }
  const victimStreak = u.streak;
  u.alive = false; u.hp = 0; u.order = null; u.cast = null; u.dash = null; u.recall = null; u.attack.target = null;
  clearBuffs(g, u);
  recalc(u);
  u.deaths++; u.streak = 0; u.multiKill = 0; u.dmgBy.clear();
  u.respawnAt = g.time + respawnTime(u.level);
  fireHooks(g, u, 'onDeath', killer);
  g.events.push({ type: 'death', t: g.time, unit: u.id, x: u.x, z: u.z, killer: killer ? killer.id : null });
  let bounty = 0, shutdown = 0, first = false;
  if (credit) {
    shutdown = Math.min(ECON.shutdownMax, ECON.shutdownPerStreak * Math.max(0, victimStreak - 2));
    first = !g.firstBlood;
    if (first) g.firstBlood = true;
    bounty = ECON.killGold + shutdown + (first ? 200 : 0) + (g.bountyBonus || 0);
    credit.kills++; credit.streak++;
    credit.multiKill = g.time - (credit.lastKillAt ?? -99) <= 10 ? credit.multiKill + 1 : 1;
    credit.lastKillAt = g.time;
    addGold(g, credit, bounty, 'kill');
    fireHooks(g, credit, 'onKill', u);
  }
  for (const a of assists) { a.assists++; addGold(g, a, Math.floor(ECON.assistPool / assists.length), 'assist'); }
  for (const c of g.champs[1 - u.team]) if (c.alive && Math.hypot(c.x - u.x, c.z - u.z) <= XP.radius + 300) addXp(g, c, XP.champKill(u.level));
  g.kills[1 - u.team]++;
  g.events.push({ type: 'kill', t: g.time, victim: u.id, killer: credit ? credit.id : null, by: credit ? null : killerName(killer), assists: assists.map((a) => a.id), bounty, shutdown, first, victimStreak, killerStreak: credit ? credit.streak : 0, multi: credit ? credit.multiKill : 0 });
}

function killerName(k) {
  if (!k) return null;
  if (k.kind === 'turret') return '防御塔';
  if (k.kind === 'minion') return '小兵';
  if (k.kind === 'nexus') return '枢纽';
  if (k.kind === 'boss') return '海克斯巨兽';
  return k.name || null;
}

function minionDeath(g, u, killer) {
  u.alive = false;
  u.order = null; u.cast = null; u.attack.target = null;
  const credit = champCredit(g, u, killer);
  if (credit) {
    addGold(g, credit, u.gold, 'cs');
    credit.cs++;
  }
  xpAround(g, u.x, u.z, 1 - u.team, u.xp);
  g.events.push({ type: 'minionDeath', t: g.time, unit: u.id, kind: u.kind === 'pet' ? 'pet' : u.sub, x: u.x, z: u.z, team: u.team, facing: u.facing, by: credit ? credit.id : null, gold: credit ? u.gold : 0 });
  g.removeUnit(u);
}

export { interruptAction };
