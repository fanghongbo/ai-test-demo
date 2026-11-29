// 艾希（寒冰射手）：普攻自带减速，W 一排箭，E 放鹰探视野，R 的大箭飞过整座桥把人定住
import { hit, nova, lineShot, dirTo, bestTarget, aimAt } from './common.js';

const WD = [20, 35, 50, 65, 80], RD = [150, 250, 350], QA = [0.25, 0.325, 0.4, 0.475, 0.55];

export default {
  id: 'ashe', name: '艾希', title: '寒冰射手', role: '射手', ranged: true, r: 60, windup: 0.2, aaSpeed: 2400,
  theme: { main: '#bfe9ff', glow: '#5cc8ff' },
  look: { body: 'archer', palette: 'ashe', weapon: 'bow', size: 0.98, hood: true },
  blurb: '普攻粘人，W 扇形一排箭消耗，大招从很远的地方飞过来开团。',
  stats: { hp: 585, hpL: 101, mana: 280, manaL: 35, ad: 59, adL: 2.95, armor: 26, armorL: 4.6, mr: 30, mrL: 1.3, as: 0.658, asL: 3.33, ms: 325, range: 600, hp5: 3.5, mp5: 7 },
  passive: {
    name: '恩惠的冰霜', desc: '普攻让目标减速 20–30%，持续 2 秒。普攻被减速的目标时，额外造成 (10% + 90% × 暴击几率) 攻击力的物理伤害（需要先有暴击几率）',
    hooks: {
      onAttack(u, g, t, ctx) { if (u.st.crit > 0 && t.cc.slow > 0) ctx.bonus.push({ amount: u.st.ad * (0.1 + 0.9 * u.st.crit), type: 'physical' }); },
      onHit(u, g, t, dealt, info) { if (info.basic && t.alive && t.st && dealt > 0) g.slow(t, Math.min(0.3, 0.2 + 0.006 * u.level), 2, u, 'frost'); },
    },
  },
  spells: [
    {
      key: 'Q', name: '射手的专注', maxRank: 5, cd: [16, 15, 14, 13, 12], cost: [40, 40, 40, 40, 40], range: 0, aim: 'none', windup: 0,
      desc: (r) => `4 秒内攻击速度 +${Math.round(QA[r - 1] * 100)}%`,
      cast(g, u, aim, rank) { g.buff(u, { id: 'asheQ', dur: 4, src: u, mods: { asMult: 1 + QA[rank - 1] } }); },
      ai(g, u, rank, T) { return T && Math.hypot(T.x - u.x, T.z - u.z) < u.st.range + 80 ? { score: 0.7 } : null; },
    },
    {
      key: 'W', name: '万箭齐发', maxRank: 5, cd: [14, 12, 10, 8, 6], cost: [60, 60, 60, 60, 60], range: 1000, aim: 'direction', windup: 0.2,
      desc: (r) => `朝前方扇形射出 7 支箭，每个被射中的敌人受到 ${WD[r - 1]} + 100% 攻击力的物理伤害并被减速`,
      cast(g, u, aim, rank) {
        const [dx, dz] = dirTo(u, aim), a0 = Math.atan2(dz, dx);
        for (let k = -3; k <= 3; k++) {
          const a = a0 + k * 0.1;
          lineShot(g, u, {
            dx: Math.cos(a), dz: Math.sin(a), speed: 2000, range: 1000, width: 15, pierce: 1, vis: { shape: 'arrow', theme: u.def.theme },
            onHit: (t) => { hit(g, u, t, WD[rank - 1] + u.st.ad, 'physical'); g.slow(t, 0.3, 1, u, 'frost'); },
          });
        }
      },
      ai(g, u) {
        const t = bestTarget(g, u, 980);
        return t ? { aim: aimAt(g, u, t, 2000, 0.2), score: 0.7 } : null;
      },
      retreat(g, u) { const t = bestTarget(g, u, 980); return t ? { aim: { x: t.x, z: t.z }, score: 0.6 } : null; },
    },
    {
      key: 'E', name: '鹰击长空', maxRank: 5, cd: [45, 42, 39, 36, 33], cost: [0, 0, 0, 0, 0], range: 20000, aim: 'direction', windup: 0,
      desc: () => '放出一只战鹰沿直线飞过整座桥，沿途照亮 900 范围（每击杀一名英雄返还一部分冷却）',
      cast(g, u, aim) {
        const [dx, dz] = dirTo(u, aim);
        g.missile({ kind: 'line', owner: u, team: u.team, x: u.x, z: u.z, dx, dz, speed: 2200, range: 20000, width: 0, reveal: 900, throughWalls: true, vis: { shape: 'hawk', theme: u.def.theme }, onHit: () => false });
      },
      ai(g, u) {
        if (g.time - (u.ai?.hawkAt ?? -99) < 20) return null;
        for (const c of g.champs[1 - u.team]) {
          if (c.alive && !g.isVisible(c, u.team) && Math.abs(angleTo(u, c)) < 0.35) { if (u.ai) u.ai.hawkAt = g.time; return { aim: { x: c.x, z: c.z }, score: 0.6 }; }
        }
        return null;
      },
    },
    {
      key: 'R', name: '魔法水晶箭', maxRank: 3, cd: [100, 80, 60], cost: [150, 150, 150], range: 20000, aim: 'direction', windup: 0.5,
      desc: (r) => `射出一支横穿整座桥的冰晶大箭。第一个被射中的敌方英雄被眩晕 1–3.5 秒（飞得越远越久），受到 ${RD[r - 1]} + 100% 法术强度的魔法伤害；它周围的敌人受一半伤害并被减速`,
      cast(g, u, aim, rank) {
        const [dx, dz] = dirTo(u, aim), dmg = RD[rank - 1] + u.st.ap;
        lineShot(g, u, {
          dx, dz, speed: 1600, range: 20000, width: 60, pierce: 1, champsOnly: true, throughWalls: true, maxTime: 20, vis: { shape: 'crystalArrow', theme: u.def.theme },
          onHit: (t, m) => {
            g.stun(t, Math.min(3.5, 1 + m.traveled / 700), u);
            hit(g, u, t, dmg, 'magic');
            nova(g, u, t.x, t.z, 300, dmg * 0.5, 'magic', { fx: 'frostBurst' });
            for (const e of g.around(t.x, t.z, 300, u.team, { edge: true })) g.slow(e, 0.5, 2, u, 'frost');
          },
        });
      },
      ai(g, u) {
        const t = bestTarget(g, u, 2600, { maxHpFrac: 0.75 });
        return t ? { aim: aimAt(g, u, t, 1600, 0.5), score: 0.8 } : null;
      },
    },
  ],
  build: ['doransBlade', 'boots', 'phantomDancer', 'infinityEdge', 'greaves', 'rapidFire', 'lordDoms'],
  levelOrder: 'WQER',
  summoners: ['flash', 'barrier'],
};

const angleTo = (u, c) => Math.atan2(c.z - u.z, c.x - u.x) - u.facing;
