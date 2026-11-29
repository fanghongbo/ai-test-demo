// 盖伦：够硬、会回血，贴着脸转圈很痛，大招专门砍残血
import { bHP, bestTarget } from './common.js';

const QD = [30, 60, 90, 120, 150], WD = [70, 100, 130, 160, 190], ED = [6, 10, 14, 18, 22], RD = [150, 300, 450], RM = [0.25, 0.3, 0.35];

export default {
  id: 'garen', name: '盖伦', title: '德玛西亚之力', role: '战士', ranged: false, r: 68,
  theme: { main: '#d8b96c', glow: '#4f8ef7' },
  look: { body: 'knight', palette: 'demacia', weapon: 'greatsword', size: 1.08 },
  blurb: '被动会回血，W 给盾，E 贴脸转圈，R 对残血英雄是斩杀。',
  stats: { hp: 690, hpL: 98, mana: 0, manaL: 0, ad: 66, adL: 4.5, armor: 38, armorL: 4.2, mr: 32, mrL: 1.3, as: 0.625, asL: 3.65, ms: 345, range: 175, hp5: 8, mp5: 0 },
  passive: {
    name: '坚韧', desc: '8 秒内没受到英雄伤害，之后每秒回复 (2 + 0.4 × 等级)% 的最大生命',
    hooks: {
      onUpdate(u, g, dt) {
        if (g.time - (u.lastChampDamage ?? -99) > 8 && u.hp < u.st.maxHp) g.heal(u, u, u.st.maxHp * (0.02 + 0.004 * u.level) * dt, true);
      },
    },
  },
  spells: [
    {
      key: 'Q', name: '致命打击', maxRank: 5, cd: [8, 7.5, 7, 6.5, 6], cost: [0, 0, 0, 0, 0], range: 0, aim: 'none', windup: 0.15,
      desc: (r) => `解除身上的减速并加速 1.8 秒，下一次普攻额外造成 ${QD[r - 1]} + 50% 攻击力的物理伤害，并沉默目标 1.5 秒`,
      cast(g, u, aim, rank) {
        for (const [id, bf] of u.buffs) if (bf.cc === 'slow') g.removeBuff(u, id);
        g.buff(u, { id: 'garenQms', dur: 1.8, src: u, mods: { msMult: 1.35 } });
        g.buff(u, {
          id: 'garenQ', dur: 4.5, src: u, data: { rank },
          onAttack(v, gg, t, ctx, bf) {
            ctx.bonus.push({ amount: QD[bf.data.rank - 1] + v.st.ad * 0.5, type: 'physical' });
            gg.silence(t, 1.5, v);
            gg.emit({ type: 'fx', t: gg.time, fx: 'garenQ', x: t.x, z: t.z, unit: v.id, target: t.id });
            gg.removeBuff(v, 'garenQ');
          },
        });
        u.nextAA = Math.min(u.nextAA, g.time);
        g.emit({ type: 'fx', t: g.time, fx: 'empower', unit: u.id, spell: 0 });
      },
      ai(g, u) { return bestTarget(g, u, 520) ? { score: 0.5 } : null; },
    },
    {
      key: 'W', name: '勇气', maxRank: 5, cd: [20, 19, 18, 17, 16], cost: [0, 0, 0, 0, 0], range: 0, aim: 'none', windup: 0,
      desc: (r) => `获得 ${WD[r - 1]} + 20% 额外生命的护盾，持续 4 秒；头 0.75 秒韧性 60%，头 1 秒受到的伤害少 30%`,
      cast(g, u, aim, rank) {
        g.shield(u, WD[rank - 1] + bHP(u) * 0.2, 4, { src: u });
        g.buff(u, { id: 'garenW', dur: 1, src: u, mods: { dmgIn: 0.7 } });
        g.buff(u, { id: 'garenWt', dur: 0.75, src: u, mods: { tenacity: 0.6 } });
        g.emit({ type: 'fx', t: g.time, fx: 'guard', unit: u.id, x: u.x, z: u.z, theme: u.def.theme });
      },
      ai(g, u) { return g.time - (u.lastChampDamage ?? -99) < 1.5 && u.hp < u.st.maxHp * 0.8 ? { score: 0.8 } : null; },
    },
    {
      key: 'E', name: '审判', maxRank: 5, cd: [9, 9, 9, 9, 9], cost: [0, 0, 0, 0, 0], range: 0, aim: 'none', windup: 0, cancel: 'garenE',
      desc: (r) => `转 3 秒，每 0.33 秒对周围 200 范围内的敌人造成 ${ED[r - 1]} + 34% 攻击力的物理伤害（离得最近的英雄再多 25%）。转的时候能走，不能普攻和放别的技能；再按一次提前停下`,
      cast(g, u, aim, rank) {
        g.buff(u, {
          id: 'garenE', dur: 3, src: u, channel: true, mods: { noAttack: true, noCast: true, msMult: 1.1 }, data: { tick: 0.33, rank },
          onUpdate(v, gg, dt, bf) {
            v.spin = (v.spin || 0) + dt * 11;
            bf.data.tick += dt;
            if (bf.data.tick < 0.33) return;
            bf.data.tick -= 0.33;
            let near = null, nd = 1e18;
            const list = gg.around(v.x, v.z, 200, v.team, { edge: true, structures: true });
            for (const t of list) { const d = Math.hypot(t.x - v.x, t.z - v.z); if (t.kind === 'champ' && d < nd) { nd = d; near = t; } }
            for (const t of list) gg.dmg(v, t, (ED[bf.data.rank - 1] + v.st.ad * 0.34) * (t === near ? 1.25 : 1), 'physical', { spell: true, aoe: true });
            gg.emit({ type: 'spin', t: gg.time, unit: v.id });
          },
          onExpire(v) { v.spin = null; },
        });
      },
      ai(g, u) {
        if (bestTarget(g, u, 260)) return { score: 0.8 };
        return g.around(u.x, u.z, 220, u.team, {}).length >= 3 ? { score: 0.45 } : null;
      },
    },
    {
      key: 'R', name: '德玛西亚正义', maxRank: 3, cd: [120, 100, 80], cost: [0, 0, 0], range: 400, aim: 'unit', team: 'enemy', champsOnly: true, windup: 0.4,
      desc: (r) => `审判一名敌方英雄，造成 ${RD[r - 1]} + ${Math.round(RM[r - 1] * 100)}% 已损失生命的真实伤害`,
      cast(g, u, aim, rank) {
        const t = aim.target;
        g.emit({ type: 'fx', t: g.time, fx: 'garenR', unit: u.id, target: t.id, x: t.x, z: t.z, theme: u.def.theme });
        g.dmg(u, t, RD[rank - 1] + RM[rank - 1] * Math.max(0, t.st.maxHp - t.hp), 'true', { spell: true });
      },
      ai(g, u, rank) {
        const t = bestTarget(g, u, 400, { maxHpFrac: 0.5, filter: (c) => c.hp <= (RD[rank - 1] + RM[rank - 1] * (c.st.maxHp - c.hp)) * 0.95 });
        return t ? { aim: { target: t }, score: 0.98 } : null;
      },
    },
  ],
  build: ['doransShield', 'boots', 'sunfire', 'steelcaps', 'warmog', 'spiritVisage', 'thornmail'],
  levelOrder: 'EQW',
  summoners: ['snowball', 'flash'],
};
