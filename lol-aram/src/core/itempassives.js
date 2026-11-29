// 装备的被动效果：每件带被动的装备在这里挂一串钩子（名字和英雄被动的钩子是同一套）
import { bonusAd, bonusHp } from './statscalc.js';

const STASIS = { invulnerable: true, untargetable: true, noMove: true, noAttack: true, noCast: true };

function burn(g, u, t, dps, dur, id) {
  g.buff(t, {
    id, src: u, dur, data: { left: dur, tick: 0 },
    onUpdate(v, gg, dt, bf) {
      bf.data.tick += dt;
      if (bf.data.tick >= 0.5) { bf.data.tick -= 0.5; gg.dmg(u, v, dps * 0.5, 'magic', { proc: true, dot: true, spell: false }); }
    },
  });
}

function spellblade(u, g, spell) {
  if (!spell || spell.passive) return;
  const kind = u.st.has('spellblade3') ? 3 : u.st.has('spellblade2') ? 2 : 1;
  if (g.time < (u.sbAt || 0)) return;
  u.sbAt = g.time + 1.5;
  g.buff(u, {
    id: 'spellblade', dur: 10, src: u, data: { kind },
    onAttack(v, gg, t, ctx, bf) {
      const base = v.base.ad + v.base.adL * (v.level - 1);
      if (bf.data.kind === 3) ctx.bonus.push({ amount: base * 1.5 + v.st.ap * 0.5, type: 'magic' });
      else ctx.bonus.push({ amount: base * (bf.data.kind === 2 ? 2 : 1), type: 'physical' });
      gg.removeBuff(v, 'spellblade');
    },
  });
}

export const PASSIVES = {
  spellblade1: { onSpellCast: spellblade },
  spellblade2: { onSpellCast: spellblade },
  spellblade3: { onSpellCast: spellblade },
  energize: {
    onUpdate(u, g, dt) {
      if (u.moving || g.time - (u.lastAAAt ?? -9) < 0.5) u.energy = Math.min(100, (u.energy || 0) + dt * (u.moving ? 15 : 20));
    },
    onAttack(u, g, t, ctx) {
      if ((u.energy || 0) >= 100) { u.energy = 0; ctx.bonus.push({ amount: 70, type: 'magic' }); ctx.range = 100; }
    },
  },
  collect: {
    onDeal(u, g, t, info) {
      if (info.proc || t.kind === 'turret' || t.kind === 'nexus' || !t.alive) return;
      if (t.hp < t.st.maxHp * 0.05) g.dmg(u, t, t.hp + 10, 'true', { proc: true });
    },
  },
  duskblade: {
    onHit(u, g, t, dealt) {
      if (t.kind !== 'champ' || !t.alive || dealt <= 0) return;
      u.duskSeen ||= new Map();
      if (g.time - (u.duskSeen.get(t.id) ?? -99) < 15) return;
      u.duskSeen.set(t.id, g.time);
      g.dmg(u, t, bonusAd(u) * 0.4, 'physical', { proc: true });
      g.slow(t, 0.99, 0.25, u, 'duskblade');
    },
  },
  botrk: {
    onAttack(u, g, t, ctx) { ctx.bonus.push({ amount: Math.min(t.hp * 0.09, t.kind === 'minion' ? 60 : 1e9), type: 'physical' }); },
  },
  nashor: { onAttack(u, g, t, ctx) { ctx.bonus.push({ amount: 15 + u.st.ap * 0.25, type: 'magic' }); } },
  recurve: { onAttack(u, g, t, ctx) { ctx.bonus.push({ amount: 15, type: 'magic' }); } },
  echo: {
    onDeal(u, g, t, info) {
      if (!info.spell || info.proc || t.kind !== 'champ' || g.time < (u.echoAt || 0)) return;
      u.echoAt = g.time + 8;
      g.dmg(u, t, 60 + u.st.ap * 0.1, 'magic', { proc: true });
      g.slow(t, 0.15, 1, u, 'echo');
    },
  },
  rylai: {
    onDeal(u, g, t, info) {
      if (!info.spell || info.proc || info.dot || t.kind === 'minion' && info.aoe) return;
      g.slow(t, 0.2, 1, u, 'rylai');
    },
  },
  liandry: {
    onDeal(u, g, t, info) {
      if (!info.spell || info.proc || info.dot || !t.alive || t.kind === 'turret' || t.kind === 'nexus') return;
      const dps = t.st.maxHp * 0.015 * (t.cc.held || t.cc.slow > 0 ? 2 : 1);
      burn(g, u, t, dps, 3, 'liandry_' + u.id);
    },
  },
  morello: {
    onDeal(u, g, t, info) {
      if (info.type !== 'magic' || info.proc || t.kind !== 'champ' || !t.alive) return;
      g.grievous(t, 3, u);
    },
  },
  immolate: {
    onUpdate(u, g, dt) {
      u.immoT = (u.immoT || 0) + dt;
      if (u.immoT < 0.5) return;
      u.immoT = 0;
      for (const t of g.enemiesAround(u, u.x, u.z, 325, 'unit')) g.dmg(u, t, (12 + 1.5 * u.level) * 0.5, 'magic', { proc: true, dot: true, aoe: true });
    },
  },
  warmog: {
    onUpdate(u, g, dt) {
      if (bonusHp(u) < 300 || g.time - (u.lastChampDamage ?? -99) < 6 || g.time - (u.lastDamage ?? -99) < 4) return;
      g.heal(u, u, u.st.maxHp * 0.1 * dt, true);
    },
  },
  frozenHeart: {
    onUpdate(u, g, dt) {
      u.fhT = (u.fhT || 0) + dt;
      if (u.fhT < 0.5) return;
      u.fhT = 0;
      for (const t of g.enemiesAround(u, u.x, u.z, 700, 'unit')) g.buff(t, { id: 'frozenHeart_' + u.id, src: u, dur: 0.7, mods: { asMult: 0.8 } });
    },
  },
  thornmail: {
    onDamaged(u, g, info) {
      if (!info.basic || !info.src || !info.src.st || !info.src.alive || info.amount <= 0) return;
      g.dmg(u, info.src, 20 + Math.max(0, u.st.armor - u.base.armor) * 0.03, 'magic', { proc: true });
      if (info.src.kind === 'champ') g.grievous(info.src, 3, u);
    },
  },
  ga: {
    onFatal(u, g) {
      if (g.time < (u.itemCd.ga || 0)) return false;
      u.itemCd.ga = g.time + 240;
      u.hp = 1;
      g.buff(u, {
        id: 'ga', dur: 4, src: u, mods: STASIS, channel: true,
        onExpire(v, gg) { v.hp = v.st.maxHp * 0.5; gg.events.push({ type: 'revive', t: gg.time, unit: v.id }); },
      });
      g.events.push({ type: 'ga', t: g.time, unit: u.id });
      return true;
    },
  },
};
