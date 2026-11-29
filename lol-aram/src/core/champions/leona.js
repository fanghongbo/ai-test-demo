// 蕾欧娜（曙光女神）：全身是硬控。Q 晕一下、E 飞过去、R 从天上砸下一道日光把人定住
import { hit, nova, lineShot, dirTo, bestTarget, aimAt } from './common.js';
import { ownerChamp } from '../combat.js';

const QD = [30, 60, 90, 120, 150], WD = [60, 95, 130, 165, 200], ED = [50, 90, 130, 170, 210], RD = [150, 250, 350];

// 日光：队友打到有标记的敌人时替蕾欧娜引爆
function sunlight(g, u, t) {
  g.buff(t, {
    id: 'sunlight', src: u, dur: 3.5,
    onDamaged(v, gg, info, bf) {
      if (info.proc || info.dot || !v.alive) return;
      const o = ownerChamp(gg, info.src);
      if (!o || o === bf.src || o.team !== bf.src.team) return;
      gg.dmg(bf.src, v, 20 + 6 * bf.src.level, 'magic', { proc: true });
      gg.removeBuff(v, 'sunlight');
      gg.emit({ type: 'fx', t: gg.time, fx: 'sunPop', x: v.x, z: v.z, target: v.id });
    },
  });
}

export default {
  id: 'leona', name: '蕾欧娜', title: '曙光女神', role: '坦克 / 辅助', ranged: false, r: 66, windup: 0.3,
  theme: { main: '#ffe08a', glow: '#ffb02e' },
  look: { body: 'knight', palette: 'leona', weapon: 'swordshield', size: 1.04 },
  blurb: '团队的先手：E 飞到人脸上接 Q 晕，再从天上叫一道日光。队友跟着打会触发她的被动。',
  stats: { hp: 640, hpL: 100, mana: 300, manaL: 55, ad: 60, adL: 3, armor: 40, armorL: 4.9, mr: 32, mrL: 1.3, as: 0.7, asL: 2.2, ms: 335, range: 175, hp5: 8.5, mp5: 7 },
  passive: {
    name: '日光', desc: '伤害性技能会给敌人留下 3.5 秒的日光。队友（不包括蕾欧娜自己）打到有日光的敌人时，额外受到 (20 + 6 × 蕾欧娜等级) 的魔法伤害',
    hooks: { onDeal(u, g, t, info) { if (info.spell && !info.proc && t.alive && t.st && t.kind !== 'turret' && t.kind !== 'nexus') sunlight(g, u, t); } },
  },
  spells: [
    {
      key: 'Q', name: '破晓之盾', maxRank: 5, cd: [6, 5.5, 5, 4.5, 4], cost: [40, 45, 50, 55, 60], range: 0, aim: 'none', windup: 0,
      desc: (r) => `下一次普攻立刻能出手，额外造成 ${QD[r - 1]} + 30% 法术强度的魔法伤害，并把目标眩晕 1 秒`,
      cast(g, u, aim, rank) {
        g.buff(u, {
          id: 'leonaQ', dur: 6, src: u, data: { rank },
          onAttack(v, gg, t, ctx, bf) {
            ctx.bonus.push({ amount: QD[bf.data.rank - 1] + v.st.ap * 0.3, type: 'magic' });
            gg.stun(t, 1, v);
            if (t.alive && t.st) sunlight(gg, v, t);
            gg.emit({ type: 'fx', t: gg.time, fx: 'leonaQ', x: t.x, z: t.z, target: t.id, theme: v.def.theme });
            gg.removeBuff(v, 'leonaQ');
          },
        });
        u.nextAA = Math.min(u.nextAA, g.time);
        g.emit({ type: 'fx', t: g.time, fx: 'empower', unit: u.id, spell: 0 });
      },
      ai(g, u, rank, T) { return T && Math.hypot(T.x - u.x, T.z - u.z) < u.st.range + 120 ? { score: 0.8 } : null; },
    },
    {
      key: 'W', name: '日蚀', maxRank: 5, cd: [14, 13, 12, 11, 10], cost: [60, 60, 60, 60, 60], range: 350, aim: 'none', windup: 0,
      desc: (r) => `3 秒内护甲和魔法抗性各 +${20 + r * 10}%，结束时对周围 350 范围内的敌人造成 ${WD[r - 1]} + 40% 法术强度的魔法伤害`,
      cast(g, u, aim, rank) {
        const mult = 1 + 0.2 + 0.1 * rank;
        g.buff(u, { id: 'leonaW', dur: 3, src: u, mods: { armorMult: mult, mrMult: mult }, onExpire: (v, gg) => { if (v.alive) nova(gg, u, v.x, v.z, 350, WD[rank - 1] + u.st.ap * 0.4, 'magic', { fx: 'eclipse' }); } });
        g.emit({ type: 'fx', t: g.time, fx: 'guard', unit: u.id, x: u.x, z: u.z, theme: u.def.theme });
      },
      ai(g, u, rank, T) { return T && Math.hypot(T.x - u.x, T.z - u.z) < 380 ? { score: 0.75 } : null; },
    },
    {
      key: 'E', name: '天顶之刃', maxRank: 5, cd: [13, 12, 11, 10, 9], cost: [70, 75, 80, 85, 90], range: 875, aim: 'direction', windup: 0.25,
      desc: (r) => `朝指定方向刺出一道日光，对一条直线上的敌人造成 ${ED[r - 1]} + 50% 法术强度的魔法伤害，并飞到最后一个被刺中的敌方英雄身旁`,
      cast(g, u, aim, rank) {
        const [dx, dz] = dirTo(u, aim), champs = [];
        lineShot(g, u, {
          dx, dz, speed: 2000, range: 875, width: 50, pierce: 99, vis: { shape: 'leonaE', theme: u.def.theme },
          onHit: (t) => { hit(g, u, t, ED[rank - 1] + u.st.ap * 0.5, 'magic'); if (t.kind === 'champ' && t.alive) champs.push(t); },
          onEnd: () => {
            const t = champs[champs.length - 1];
            if (!t || !t.alive || !u.alive) return;
            g.root(t, 0.5, u);
            g.dashTo(u, t.x, t.z, { speed: 1900, kind: 'leonaE' });
            g.emit({ type: 'fx', t: g.time, fx: 'dash', unit: u.id, x: t.x, z: t.z, theme: u.def.theme });
          },
        });
      },
      ai(g, u) {
        const t = bestTarget(g, u, 860);
        if (!t) return null;
        const aim = aimAt(g, u, t, 2000, 0.25);
        return { aim, score: g.alliesAround(u.x, u.z, 900, u.team, { champsOnly: true }).length ? 0.8 : 0.4 };
      },
    },
    {
      key: 'R', name: '日炎耀斑', maxRank: 3, cd: [90, 75, 60], cost: [100, 100, 100], range: 1200, aim: 'point', windup: 0,
      desc: (r) => `召唤一道日光砸在指定地点。0.9 秒后，300 范围内的敌人受到 ${RD[r - 1]} + 80% 法术强度的魔法伤害；离中心近的被眩晕 1.5 秒，其余的被减速 75%，持续 3 秒`,
      cast(g, u, aim, rank) {
        g.zone({
          x: aim.x, z: aim.z, r: 300, team: u.team, dur: 0.9, danger: true, vis: { kind: 'leonaR', theme: u.def.theme },
          onExpire: (z) => {
            for (const t of g.around(z.x, z.z, z.r, u.team, { edge: true })) {
              hit(g, u, t, RD[rank - 1] + u.st.ap * 0.8, 'magic');
              if (t.kind === 'champ' && t.alive) { if (Math.hypot(t.x - z.x, t.z - z.z) < 110) g.stun(t, 1.5, u); else g.slow(t, 0.75, 3, u, 'leonaR'); }
            }
            g.emit({ type: 'fx', t: g.time, fx: 'solarFlare', x: z.x, z: z.z, r: 300, theme: u.def.theme });
          },
        });
        g.emit({ type: 'fx', t: g.time, fx: 'solarCall', x: aim.x, z: aim.z, r: 300 });
      },
      ai(g, u) {
        const t = bestTarget(g, u, 1150);
        return t ? { aim: aimAt(g, u, t, 600, 0.9), score: 0.9 } : null;
      },
    },
  ],
  build: ['doransShield', 'boots', 'treads', 'sunfire', 'locket', 'randuin', 'warmog'],
  levelOrder: 'WQE',
  summoners: ['snowball', 'flash'],
};
