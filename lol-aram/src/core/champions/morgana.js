// 莫甘娜：Q 是全游戏最长的定身，W 的黑水折磨一片，E 的黑盾挡掉所有控制，R 把身边的敌人铐住
import { hit, nova, lineShot, dirTo, bestTarget, aimAt, blocked } from './common.js';

const QD = [80, 150, 220, 290, 360], QT = [2, 2.3, 2.6, 2.9, 3.2], WPS = [30, 44, 58, 72, 86], ES = [60, 105, 150, 195, 240], RD = [150, 225, 300];

export default {
  id: 'morgana', name: '莫甘娜', title: '堕落天使', role: '法师 / 辅助', ranged: true, r: 58, windup: 0.25, aaSpeed: 2200,
  theme: { main: '#c9a6ff', glow: '#a24dff' },
  look: { body: 'mage', palette: 'morgana', weapon: 'staff', size: 1.02, wings: 'dark' },
  blurb: 'Q 的暗之禁锢又长又久，中了基本要走不掉；E 给队友套黑盾免疫控制，R 在人堆里一开全场定住。',
  stats: { hp: 560, hpL: 90, mana: 340, manaL: 60, ad: 56, adL: 3.5, armor: 24, armorL: 4.3, mr: 30, mrL: 1.3, as: 0.62, asL: 1.8, ms: 335, range: 450, hp5: 3.5, mp5: 8 },
  passive: {
    name: '灵魂吸取', desc: '对英雄、小兵和召唤物造成技能伤害时，回复相当于该伤害 15% 的生命',
    hooks: { onDeal(u, g, t, info) { if (info.spell && !info.proc && (t.kind === 'champ' || t.kind === 'minion' || t.kind === 'pet')) g.heal(u, u, info.amount * 0.15, true); } },
  },
  spells: [
    {
      key: 'Q', name: '暗之禁锢', maxRank: 5, cd: [11, 10, 9, 8, 7], cost: [60, 65, 70, 75, 80], range: 1275, aim: 'direction', windup: 0.25,
      desc: (r) => `扔出一条暗影锁链，定住第一个被击中的敌人 ${QT[r - 1].toFixed(1)} 秒，并造成 ${QD[r - 1]} + 160% 法术强度的魔法伤害`,
      cast(g, u, aim, rank) {
        const [dx, dz] = dirTo(u, aim);
        lineShot(g, u, {
          dx, dz, speed: 1200, range: 1275, width: 55, pierce: 1, vis: { shape: 'morganaQ', theme: u.def.theme },
          onHit: (t) => { hit(g, u, t, QD[rank - 1] + u.st.ap * 1.6, 'magic'); g.root(t, QT[rank - 1], u); },
        });
      },
      ai(g, u) {
        const t = bestTarget(g, u, 1250);
        if (!t) return null;
        const aim = aimAt(g, u, t, 1200, 0.25);
        return blocked(g, u, aim, 50) ? null : { aim, score: 0.85 };
      },
    },
    {
      key: 'W', name: '折磨之影', maxRank: 5, cd: [12, 11, 10, 9, 8], cost: [60, 70, 80, 90, 100], range: 900, aim: 'point', windup: 0.2,
      desc: (r) => `在指定地点留下一滩 275 范围的黑水，持续 5 秒，里面的敌人每秒受到 ${WPS[r - 1]} + 10% 法术强度的魔法伤害`,
      cast(g, u, aim, rank) {
        g.zone({
          x: aim.x, z: aim.z, r: 275, team: u.team, dur: 5, tick: 0.5, vis: { kind: 'morganaW', theme: u.def.theme },
          onTick: (list) => { for (const t of list) g.dmg(u, t, (WPS[rank - 1] + u.st.ap * 0.1) * 0.5, 'magic', { spell: true, dot: true, aoe: true }); },
        });
      },
      ai(g, u) {
        const t = bestTarget(g, u, 880);
        if (t) return { aim: aimAt(g, u, t, 900, 0.6), score: t.cc.held || t.cc.root ? 0.85 : 0.6 };
        return null;
      },
    },
    {
      key: 'E', name: '黑暗之盾', maxRank: 5, cd: [20, 18, 16, 14, 12], cost: [50, 55, 60, 65, 70], range: 800, aim: 'unit', team: 'ally', windup: 0,
      desc: (r) => `给自己或队友一个 ${ES[r - 1]} + 70% 法术强度的魔法护盾，持续 5 秒。盾在的时候免疫一切控制`,
      cast(g, u, aim, rank) {
        const t = aim.target, amt = ES[rank - 1] + u.st.ap * 0.7;
        g.buff(t, { id: 'blackShield', dur: 5, src: u, shield: { amt, magicOnly: true }, mods: { ccImmune: true } });
        g.emit({ type: 'shield', t: g.time, unit: t.id, amount: Math.round(amt), magicOnly: true });
        g.emit({ type: 'fx', t: g.time, fx: 'blackShield', unit: t.id, x: t.x, z: t.z, theme: u.def.theme });
      },
      ai(g, u) {
        if (g.time - (u.lastChampDamage ?? -99) < 1.5 && u.hp < u.st.maxHp * 0.7) return { score: 0.8 };
        for (const a of g.alliesAround(u.x, u.z, 700, u.team, { champsOnly: true })) if (a !== u && g.time - (a.lastChampDamage ?? -99) < 1.5 && !a.buffs.has('blackShield')) return { aim: { target: a }, score: 0.7 };
        return null;
      },
    },
    {
      key: 'R', name: '灵魂镣铐', maxRank: 3, cd: [120, 110, 100], cost: [100, 100, 100], range: 625, aim: 'none', windup: 0,
      desc: (r) => `给身边 625 范围内的敌方英雄铐上镣铐，各造成 ${RD[r - 1]} + 70% 法术强度的魔法伤害。3 秒后还留在身边的会被眩晕 1.5 秒并再受一次同样的伤害`,
      cast(g, u, aim, rank) {
        const dmg = RD[rank - 1] + u.st.ap * 0.7;
        nova(g, u, u.x, u.z, 625, dmg, 'magic', { champsOnly: true, fx: false });
        g.emit({ type: 'fx', t: g.time, fx: 'morganaR', unit: u.id, x: u.x, z: u.z, r: 625, theme: u.def.theme });
        g.zone({
          x: u.x, z: u.z, r: 625, team: u.team, champsOnly: true, dur: 3, follow: u, vis: { kind: 'morganaR', theme: u.def.theme },
          onExpire: (z) => {
            for (const t of g.around(z.x, z.z, 625, u.team, { edge: true, champsOnly: true })) { g.dmg(u, t, dmg, 'magic', { spell: true, aoe: true }); g.stun(t, 1.5, u); }
            g.emit({ type: 'fx', t: g.time, fx: 'shackle', x: z.x, z: z.z, r: 625, theme: u.def.theme });
          },
        });
      },
      ai(g, u) {
        const near = g.around(u.x, u.z, 520, u.team, { champsOnly: true, edge: true });
        return near.length >= 2 || (near.length === 1 && near[0].hp < near[0].st.maxHp * 0.5) ? { score: 0.9 } : null;
      },
    },
  ],
  build: ['doransRing', 'ionian', 'zhonya', 'rylai', 'liandry', 'morello', 'voidStaff'],
  levelOrder: 'WQER',
  summoners: ['flash', 'snowball'],
};
