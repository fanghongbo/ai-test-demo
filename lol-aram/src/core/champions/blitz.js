// 布里茨（蒸汽机器人）：Q 一钩把人拽过来，E 的一锤子把人敲飞，W 跑得飞快，R 沉默一片
import { hit, nova, lineShot, dirTo, bestTarget, aimAt, blocked } from './common.js';

const QD = [105, 155, 205, 255, 305], RD = [200, 300, 400], WM = [0.12, 0.16, 0.2, 0.24, 0.28], WA = [0.3, 0.38, 0.46, 0.54, 0.62];

function barrier(g, u) {
  if (g.time < (u.barrierAt || 0)) return;
  u.barrierAt = g.time + 60;
  g.shield(u, u.st.maxHp * 0.3 + u.st.maxMana * 0.1, 10, { id: 'manaBarrier', src: u });
  g.emit({ type: 'fx', t: g.time, fx: 'manaBarrier', unit: u.id, x: u.x, z: u.z, theme: u.def.theme });
}

export default {
  id: 'blitz', name: '布里茨', title: '蒸汽机器人', role: '坦克 / 辅助', ranged: false, r: 70, windup: 0.3,
  theme: { main: '#d9a441', glow: '#ffd166' },
  look: { body: 'robot', palette: 'blitz', weapon: 'fist', size: 1.12 },
  blurb: '一个 Q 勾中就把对面的脆皮拽到人堆里，接 E 敲飞、R 沉默，队友跟上去收。',
  stats: { hp: 600, hpL: 100, mana: 330, manaL: 55, ad: 62, adL: 3.5, armor: 36, armorL: 4.7, mr: 32, mrL: 1.3, as: 0.65, asL: 1.9, ms: 325, range: 155, hp5: 8.5, mp5: 8 },
  passive: {
    name: '法力屏障', desc: '生命降到 30% 以下时，获得一层相当于 30% 最大生命 + 10% 最大法力的护盾，持续 10 秒（60 秒冷却）',
    hooks: { onDamaged(u, g, info) { if (u.alive && u.hp > 0 && u.hp < u.st.maxHp * 0.3) barrier(g, u); } },
  },
  spells: [
    {
      key: 'Q', name: '火箭抓手', maxRank: 5, cd: [11, 10, 9, 8, 7], cost: [80, 85, 90, 95, 100], range: 1150, aim: 'direction', windup: 0.25,
      desc: (r) => `射出一只机械手，抓住第一个碰到的敌人，造成 ${QD[r - 1]} + 120% 法术强度的魔法伤害，把它拽到自己面前并眩晕 1 秒`,
      cast(g, u, aim, rank) {
        const [dx, dz] = dirTo(u, aim);
        lineShot(g, u, {
          dx, dz, speed: 1350, range: 1150, width: 55, pierce: 1, vis: { shape: 'hook', theme: u.def.theme },
          onHit: (t) => {
            hit(g, u, t, QD[rank - 1] + u.st.ap * 1.2, 'magic');
            g.pull(t, u.x, u.z, 1800, u);
            g.stun(t, 1, u);
          },
        });
      },
      ai(g, u) {
        const t = bestTarget(g, u, 1100);
        if (!t) return null;
        const aim = aimAt(g, u, t, 1350, 0.25);
        return blocked(g, u, aim, 55) ? null : { aim, score: 0.9 };
      },
    },
    {
      key: 'W', name: '过载运转', maxRank: 5, cd: [15, 14, 13, 12, 11], cost: [40, 40, 40, 40, 40], range: 0, aim: 'none', windup: 0,
      desc: (r) => `5 秒内移动速度 +${Math.round(WM[r - 1] * 100)}%、攻击速度 +${Math.round(WA[r - 1] * 100)}%。结束后自己会慢 30%，持续 1.5 秒`,
      cast(g, u, aim, rank) {
        g.buff(u, {
          id: 'blitzW', dur: 5, src: u, mods: { msMult: 1 + WM[rank - 1], asMult: 1 + WA[rank - 1] },
          onExpire(v, gg) { gg.slow(v, 0.3, 1.5, v, 'blitzW'); },
        });
        g.emit({ type: 'fx', t: g.time, fx: 'overdrive', unit: u.id, theme: u.def.theme });
      },
      ai(g, u, rank, T) { return T && Math.hypot(T.x - u.x, T.z - u.z) < 900 ? { score: 0.6 } : null; },
      retreat() { return { score: 0.85 }; },
    },
    {
      key: 'E', name: '静电力场', maxRank: 5, cd: [9, 8, 7, 6, 5], cost: [25, 25, 25, 25, 25], range: 0, aim: 'none', windup: 0,
      desc: (r) => `下一次普攻立刻能出手，把目标击飞 0.9 秒，并额外造成 50% + ${r * 25}% 攻击力的物理伤害`,
      cast(g, u, aim, rank) {
        g.buff(u, {
          id: 'blitzE', dur: 10, src: u, data: { rank },
          onAttack(v, gg, t, ctx, bf) {
            ctx.bonus.push({ amount: v.st.ad * (0.5 + 0.25 * bf.data.rank), type: 'physical' });
            gg.air(t, 0.9, v);
            gg.emit({ type: 'fx', t: gg.time, fx: 'uppercut', x: t.x, z: t.z, target: t.id });
            gg.removeBuff(v, 'blitzE');
          },
        });
        u.nextAA = Math.min(u.nextAA, g.time);
        g.emit({ type: 'fx', t: g.time, fx: 'empower', unit: u.id, spell: 2 });
      },
      ai(g, u, rank, T) { return T && Math.hypot(T.x - u.x, T.z - u.z) < u.st.range + 120 ? { score: 0.8 } : null; },
    },
    {
      key: 'R', name: '威能电场', maxRank: 3, cd: [60, 50, 40], cost: [100, 100, 100], range: 600, aim: 'none', windup: 0.25,
      desc: (r) => `释放一次电爆，对周围 600 范围内的敌人造成 ${RD[r - 1]} + 100% 法术强度的魔法伤害，并让其中的英雄沉默 1.5 秒`,
      cast(g, u, aim, rank) {
        for (const t of nova(g, u, u.x, u.z, 600, RD[rank - 1] + u.st.ap, 'magic', { fx: 'blitzR' })) if (t.kind === 'champ') g.silence(t, 1.5, u);
      },
      ai(g, u) {
        const t = bestTarget(g, u, 520);
        return t && (t.cc.held || t.cc.root || t.hp < t.st.maxHp * 0.6 || g.alliesAround(u.x, u.z, 800, u.team, { champsOnly: true }).length >= 2) ? { score: 0.8 } : null;
      },
    },
  ],
  build: ['doransShield', 'boots', 'treads', 'randuin', 'locket', 'thornmail', 'spiritVisage'],
  levelOrder: 'QEW',
  summoners: ['snowball', 'flash'],
};
