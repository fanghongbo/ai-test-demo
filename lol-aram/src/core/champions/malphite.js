// 墨菲特（熔岩巨兽）：天生的坦克。Q 滚石头减速还偷移速，R 是一段挡不住的冲锋
import { hit, nova, bestTarget, clampAim, aimAt } from './common.js';

const QD = [70, 110, 150, 190, 230], WD = [30, 55, 80, 105, 130], ED = [60, 95, 130, 165, 200], RD = [200, 300, 400];

export default {
  id: 'malphite', name: '墨菲特', title: '熔岩巨兽', role: '坦克', ranged: false, r: 72, windup: 0.35,
  theme: { main: '#c98b5a', glow: '#ff8a3d' },
  look: { body: 'golem', palette: 'malphite', weapon: 'fist', size: 1.18 },
  blurb: '石头做的巨兽：护盾厚，R 冲进人堆里把人顶飞，再接 E 把对面的攻速拍下去。',
  stats: { hp: 645, hpL: 95, mana: 300, manaL: 47, ad: 62, adL: 4, armor: 37, armorL: 4.2, mr: 32, mrL: 1.3, as: 0.64, asL: 3.2, ms: 335, range: 125, hp5: 8.5, mp5: 7 },
  passive: {
    name: '花岗岩护盾', desc: '12 秒没受伤后，获得一层相当于 10% 最大生命的岩石护盾，被打掉后要重新等',
    hooks: {
      onUpdate(u, g) {
        if (g.time - (u.lastDamage ?? -99) >= 12 && !u.buffs.has('granite')) {
          g.buff(u, { id: 'granite', dur: 999, src: u, shield: { amt: u.st.maxHp * 0.1 }, onUpdate(v, gg, dt, bf) { if (bf.shield.amt <= 0) gg.removeBuff(v, 'granite'); } });
          g.emit({ type: 'fx', t: g.time, fx: 'granite', unit: u.id });
        }
      },
    },
  },
  spells: [
    {
      key: 'Q', name: '雷霆岩石', maxRank: 5, cd: [8, 7.5, 7, 6.5, 6], cost: [50, 55, 60, 65, 70], range: 625, aim: 'unit', team: 'enemy', windup: 0.25,
      desc: (r) => `滚出一块岩石，对目标造成 ${QD[r - 1]} + 60% 法术强度的魔法伤害，并偷走它 ${20 + r * 4}% 的移动速度，持续 4 秒`,
      cast(g, u, aim, rank) {
        const t = aim.target, pct = 0.2 + 0.04 * rank;
        g.missile({
          kind: 'homing', owner: u, team: u.team, target: t, x: u.x, z: u.z, dx: 1, dz: 0, speed: 950, vis: { shape: 'boulder', theme: u.def.theme },
          onHit(tt) {
            hit(g, u, tt, QD[rank - 1] + u.st.ap * 0.6, 'magic');
            const steal = tt.st.ms * pct;
            g.buff(tt, { id: 'malQ', src: u, dur: 4, mods: { msMult: 1 - pct } });
            g.buff(u, { id: 'malQms', dur: 4, src: u, mods: { msAdd: steal } });
            g.emit({ type: 'fx', t: g.time, fx: 'boulderHit', x: tt.x, z: tt.z, theme: u.def.theme });
          },
        });
      },
      ai(g, u) { const t = bestTarget(g, u, 620); return t ? { aim: { target: t }, score: 0.6 } : null; },
      retreat(g, u) { const t = bestTarget(g, u, 620); return t ? { aim: { target: t }, score: 0.8 } : null; },
    },
    {
      key: 'W', name: '雷霆拍击', maxRank: 5, cd: [12, 11, 10, 9, 8], cost: [40, 45, 50, 55, 60], range: 0, aim: 'none', windup: 0,
      desc: (r) => `5 秒内护甲 +30%；下一次普攻立刻能出手，额外造成 ${WD[r - 1]} + 10% 护甲的魔法伤害`,
      cast(g, u, aim, rank) {
        g.buff(u, { id: 'malW', dur: 5, src: u, mods: { armorMult: 1.3 } });
        g.buff(u, {
          id: 'malWaa', dur: 5, src: u, data: { rank },
          onAttack(v, gg, t, ctx, bf) { ctx.bonus.push({ amount: WD[bf.data.rank - 1] + v.st.armor * 0.1, type: 'magic' }); gg.removeBuff(v, 'malWaa'); },
        });
        u.nextAA = Math.min(u.nextAA, g.time);
        g.emit({ type: 'fx', t: g.time, fx: 'empower', unit: u.id, spell: 1 });
      },
      ai(g, u, rank, T) { return T && Math.hypot(T.x - u.x, T.z - u.z) < 420 ? { score: 0.7 } : null; },
    },
    {
      key: 'E', name: '大地震颤', maxRank: 5, cd: [10, 9, 8, 7, 6], cost: [50, 55, 60, 65, 70], range: 300, aim: 'none', windup: 0,
      desc: (r) => `跺脚，对周围 300 范围内的敌人造成 ${ED[r - 1]} + 30% 护甲 + 40% 法术强度的魔法伤害，并让他们的攻击速度少 ${25 + r * 5}%，持续 2 秒`,
      cast(g, u, aim, rank) {
        const list = nova(g, u, u.x, u.z, 300, ED[rank - 1] + u.st.armor * 0.3 + u.st.ap * 0.4, 'magic', { fx: 'quake', structures: true });
        for (const t of list) g.buff(t, { id: 'malE', src: u, dur: 2, mods: { asMult: 1 - (0.25 + 0.05 * rank) } });
      },
      ai(g, u, rank, T) {
        if (T && Math.hypot(T.x - u.x, T.z - u.z) < 300) return { score: 0.8 };
        return g.around(u.x, u.z, 300, u.team, {}).length >= 3 ? { score: 0.5 } : null;
      },
    },
    {
      key: 'R', name: '势不可挡', maxRank: 3, cd: [130, 115, 100], cost: [100, 100, 100], range: 800, aim: 'direction', windup: 0,
      desc: (r) => `朝指定方向冲锋 800 距离（挡不住），撞到的敌人被击飞 1.5 秒并受到 ${RD[r - 1]} + 100% 法术强度的魔法伤害`,
      cast(g, u, aim, rank) {
        const [x, z] = clampAim(g, u, aim, 800), L = Math.hypot(x - u.x, z - u.z);
        g.buff(u, { id: 'malR', dur: L / 1500 + 0.05, src: u, mods: { unstoppable: true, noAttack: true, noCast: true } });
        const smash = (v, gg) => {
          if (!v.dash) return;
          for (const t of gg.around(v.x, v.z, 185, v.team, { edge: true })) {
            if (v.dash.data.hit.has(t.id)) continue;
            v.dash.data.hit.add(t.id);
            if (t.kind === 'champ') gg.air(t, 1.5, v);
            hit(gg, v, t, RD[rank - 1] + v.st.ap, 'magic');
          }
        };
        g.dashTo(u, x, z, { speed: 1500, kind: 'malR', data: { hit: new Set() }, onUpdate: smash, onEnd: smash });
        g.emit({ type: 'fx', t: g.time, fx: 'malR', unit: u.id, x, z, theme: u.def.theme });
      },
      ai(g, u, rank, T) {
        if (!T) return null;
        const aim = aimAt(g, u, T, 1500, 0.1), d = Math.hypot(aim.x - u.x, aim.z - u.z);
        if (d > 850 || d < 200) return null;
        const n = g.visibleChamps(u.team, aim.x, aim.z, 320).length + g.alliesAround(u.x, u.z, 900, u.team, { champsOnly: true }).length;
        return n >= 3 ? { aim, score: 0.9 } : null;
      },
    },
  ],
  build: ['doransShield', 'boots', 'sunfire', 'steelcaps', 'frozenHeart', 'thornmail', 'warmog'],
  levelOrder: 'EQW',
  summoners: ['snowball', 'flash'],
};
