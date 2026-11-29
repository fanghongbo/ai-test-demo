// 重新算一个单位当前的全部属性：基础值 + 等级成长 + 装备 + 增益。属性有变动时置 dirty，用到的时候再算
import { ITEMS } from './items.js';

export const msSoftCap = (ms) => {
  let v = Math.min(ms, 415);
  if (ms > 415) v += (Math.min(ms, 515) - 415) * 0.8;
  if (ms > 515) v += (ms - 515) * 0.5;
  return v;
};

export function bonusHp(u) { return u.st.maxHp - (u.base.hp + u.base.hpL * (u.level - 1)); }
export const bonusAd = (u) => u.st.ad - (u.base.ad + u.base.adL * (u.level - 1));

export function recalc(u) {
  u.dirty = false;
  const L = u.level, b = u.base, s = u.st, old = s;
  let ad = b.ad + b.adL * (L - 1), ap = 0, apMult = 1, armor = b.armor + b.armorL * (L - 1), mr = b.mr + b.mrL * (L - 1);
  let maxHp = b.hp + b.hpL * (L - 1), maxMana = b.mana + b.manaL * (L - 1), asBonus = (b.asL * (L - 1)) / 100, ms = b.ms, msPct = 1, msAdd = 0;
  let crit = 0, critDmg = 1.75, haste = 0, lifesteal = 0, omnivamp = 0, pen = 0, penPct = 0, mpen = 0, mpenPct = 0, tenacity = 0, slowResist = 0;
  let hp5 = b.hp5 || 0, mp5 = b.mp5 || 0, range = b.range, dmgOut = 1, dmgIn = 1, healAmp = 1, shieldPow = 1, aaReduce = 1, critTaken = 1;
  const flags = {}, mult = { ad: 1, ap: 1, armor: 1, mr: 1, as: 1 };
  const passives = [];
  for (const id of u.items || []) {
    if (!id) continue;
    const it = ITEMS[id], t = it.stats || {};
    ad += t.ad || 0; ap += t.ap || 0; apMult += t.apMult || 0; armor += t.armor || 0; mr += t.mr || 0; maxHp += t.hp || 0; maxMana += t.mana || 0;
    asBonus += t.as || 0; ms += t.ms || 0; msPct += t.msPct || 0; crit += t.crit || 0; haste += t.haste || 0; lifesteal += t.lifesteal || 0; omnivamp += t.omnivamp || 0;
    pen += t.pen || 0; penPct += t.penPct || 0; mpen += t.mpen || 0; mpenPct += t.mpenPct || 0; tenacity += t.tenacity || 0; slowResist += t.slowResist || 0;
    hp5 += t.hp5 || 0; mp5 += t.mp5 || 0; range += t.range || 0; healAmp += t.healAmp || 0; critDmg += t.critDmg || 0;
    if (it.passive) passives.push(it.passive);
  }
  for (const k of passives) {
    if (k === 'ghost') flags.ghost = true;
    if (k === 'steelcaps') aaReduce *= 0.88;
    if (k === 'randuin') critTaken *= 0.7;
  }
  for (const bf of u.buffs.values()) {
    const m = bf.mods;
    if (!m) continue;
    ad += m.adAdd || 0; ap += m.apAdd || 0; armor += m.armorAdd || 0; mr += m.mrAdd || 0; maxHp += m.hpAdd || 0; maxMana += m.manaAdd || 0;
    asBonus += m.asAdd || 0; haste += m.hasteAdd || 0; crit += m.critAdd || 0; lifesteal += m.lifestealAdd || 0; range += m.rangeAdd || 0;
    pen += m.penAdd || 0; penPct += m.penPctAdd || 0; mpen += m.mpenAdd || 0; mpenPct += m.mpenPctAdd || 0; slowResist += m.slowResist || 0;
    msAdd += m.msAdd || 0; msPct *= m.msMult || 1;
    for (const k in mult) mult[k] *= m[k + 'Mult'] || 1;
    dmgOut *= m.dmgOut || 1; dmgIn *= m.dmgIn || 1; healAmp += m.healAmp || 0; tenacity += m.tenacity || 0; critDmg += m.critDmg || 0;
    for (const k of FLAGS) if (m[k]) flags[k] = true;
  }
  ad *= mult.ad; armor *= mult.armor; mr *= mult.mr;
  s.ad = ad; s.ap = ap * apMult * mult.ap; s.armor = armor; s.mr = mr; s.maxHp = Math.max(1, maxHp); s.maxMana = Math.max(0, maxMana);
  s.as = Math.min(2.5, Math.max(0.2, b.as * (1 + Math.max(-0.9, asBonus)) * mult.as));
  s.ms = Math.max(110, msSoftCap((ms + msAdd) * msPct));
  s.crit = Math.min(1, crit); s.critDmg = critDmg; s.haste = haste; s.lifesteal = lifesteal; s.omnivamp = omnivamp;
  s.pen = pen; s.penPct = penPct; s.mpen = mpen; s.mpenPct = mpenPct; s.tenacity = Math.min(0.8, tenacity); s.slowResist = Math.min(0.75, slowResist);
  s.hp5 = hp5; s.mp5 = mp5; s.range = range; s.dmgOut = dmgOut; s.dmgIn = dmgIn; s.healAmp = healAmp; s.shieldPow = shieldPow;
  s.aaReduce = aaReduce; s.critTaken = critTaken;
  for (const k of FLAGS) s[k] = !!flags[k];
  s.has = (id) => passives.includes(id) || [...u.buffs.values()].some((bf) => bf.grants?.includes(id));
  if (u.alive) {
    if (s.maxHp > old.maxHp) u.hp += s.maxHp - old.maxHp;
    if (s.maxMana > old.maxMana) u.mana += s.maxMana - old.maxMana;
  }
  u.hp = Math.min(u.hp, s.maxHp);
  u.mana = Math.min(u.mana, s.maxMana);
}
const FLAGS = ['untargetable', 'invulnerable', 'noAttack', 'noCast', 'noMove', 'noRecall', 'ghost', 'ccImmune', 'slowImmune', 'unstoppable', 'silenced', 'disarmed', 'spellshield', 'noMana'];
