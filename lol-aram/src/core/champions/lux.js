// 拉克丝：技能打到人会留下光辉标记，Q 的光球能定住两个，E 的圈减速再引爆，R 是一道横贯桥面的终极闪光
import { hit, nova, lineShot, dirTo, bestTarget, aimAt, blocked } from './common.js';
import { ownerChamp } from '../combat.js';

const QD = [80, 135, 190, 245, 300], W1 = [40, 55, 70, 85, 100], W2 = [50, 75, 100, 125, 150], ED = [60, 105, 150, 195, 240], RD = [300, 450, 600], ES = [0.25, 0.3, 0.35, 0.4, 0.45];

function mark(g, u, t) {
  g.buff(t, {
    id: 'luxmark', src: u, dur: 5,
    onDamaged(v, gg, info, bf) {
      if (info.proc || info.dot || !v.alive) return;
      if (ownerChamp(gg, info.src) !== bf.src) return;
      gg.dmg(bf.src, v, 20 + 8 * bf.src.level + bf.src.st.ap * 0.2, 'magic', { proc: true });
      gg.removeBuff(v, 'luxmark');
      gg.emit({ type: 'fx', t: gg.time, fx: 'luxPop', x: v.x, z: v.z, target: v.id });
    },
  });
}

export default {
  id: 'lux', name: '拉克丝', title: '光辉女郎', role: '法师', ranged: true, r: 58, windup: 0.25, aaSpeed: 2400,
  theme: { main: '#fff3b0', glow: '#ffd94a' },
  look: { body: 'mage', palette: 'lux', weapon: 'staff', size: 0.97 },
  blurb: '手长的法师：Q 定住、E 减速引爆、R 一道光收尾。技能打中后别忘了补一下普攻。',
  stats: { hp: 570, hpL: 101, mana: 360, manaL: 55, ad: 58, adL: 3.3, armor: 26, armorL: 4.9, mr: 30, mrL: 0.5, as: 0.66, asL: 1.5, ms: 330, range: 550, hp5: 3.5, mp5: 8 },
  passive: {
    name: '光辉', desc: '伤害性技能会给敌人留下 5 秒的光辉标记；拉克丝自己的下一次攻击或技能打到有标记的敌人时，额外造成 (20 + 8 × 等级 + 20% 法术强度) 的魔法伤害',
    hooks: { onDeal(u, g, t, info) { if (info.spell && !info.proc && t.alive && t.st && t.kind !== 'turret' && t.kind !== 'nexus') mark(g, u, t); } },
  },
  spells: [
    {
      key: 'Q', name: '光之束缚', maxRank: 5, cd: [11, 10, 9, 8, 7], cost: [50, 55, 60, 65, 70], range: 1175, aim: 'direction', windup: 0.25,
      desc: (r) => `扔出一个光球，最多穿透两个敌人，各造成 ${QD[r - 1]} + 70% 法术强度的魔法伤害，并把他们定在原地 2 秒`,
      cast(g, u, aim, rank) {
        const [dx, dz] = dirTo(u, aim);
        lineShot(g, u, {
          dx, dz, speed: 1200, range: 1175, width: 55, pierce: 2, vis: { shape: 'luxQ', theme: u.def.theme },
          onHit: (t) => { hit(g, u, t, QD[rank - 1] + u.st.ap * 0.7, 'magic'); g.root(t, 2, u); },
        });
      },
      ai(g, u) {
        const t = bestTarget(g, u, 1150);
        if (!t) return null;
        const aim = aimAt(g, u, t, 1200, 0.25);
        return blocked(g, u, aim, 50) ? null : { aim, score: 0.85 };
      },
    },
    {
      key: 'W', name: '曲光屏障', maxRank: 5, cd: [16, 15, 14, 13, 12], cost: [60, 65, 70, 75, 80], range: 1075, aim: 'direction', windup: 0.1,
      desc: (r) => `把魔杖扔出去再收回来：去程碰到的队友获得 ${W1[r - 1]} + 20% 法术强度的护盾，回程翻倍一点（${W2[r - 1]} + 30% 法术强度），持续 3 秒`,
      cast(g, u, aim, rank) {
        const [dx, dz] = dirTo(u, aim);
        g.missile({
          kind: 'orbit', owner: u, team: u.team, ally: true, x: u.x, z: u.z, dx, dz, speed: 1400, width: 80, tx: u.x + dx * 1075, tz: u.z + dz * 1075, range: 1075,
          vis: { shape: 'luxW', theme: u.def.theme },
          onHit: (t, m) => g.shield(t, (m.back ? W2[rank - 1] + u.st.ap * 0.3 : W1[rank - 1] + u.st.ap * 0.2), 3, { id: 'luxW', src: u }),
          onArrive: (m) => { m.back = true; m.hit.clear(); },
        });
      },
      ai(g, u) {
        for (const a of g.alliesAround(u.x, u.z, 900, u.team, { champsOnly: true })) {
          if (a === u || a.hp > a.st.maxHp * 0.85 || g.time - (a.lastChampDamage ?? -99) > 2) continue;
          const d = Math.hypot(a.x - u.x, a.z - u.z) || 1;
          return { aim: { x: u.x + ((a.x - u.x) / d) * Math.min(1075, d), z: u.z + ((a.z - u.z) / d) * Math.min(1075, d) }, score: 0.7 };
        }
        return null;
      },
    },
    {
      key: 'E', name: '透光奇点', maxRank: 5, cd: [10, 9.5, 9, 8.5, 8], cost: [70, 75, 80, 85, 90], range: 1100, aim: 'point', windup: 0.2,
      desc: (r) => `在指定地点放一个异元法球，让里面 310 范围内的敌人减速 ${Math.round(ES[r - 1] * 100)}%。5 秒后自动引爆，也可以再按一次提前引爆：造成 ${ED[r - 1]} + 60% 法术强度的魔法伤害`,
      cast(g, u, aim, rank) {
        const zn = g.zone({
          x: aim.x, z: aim.z, r: 310, team: u.team, dur: 5, tick: 0.5, vis: { kind: 'luxE', theme: u.def.theme },
          onTick: (list) => { for (const t of list) g.buff(t, { id: 'luxE', src: u, dur: 0.8, cc: 'slow', data: { pct: ES[rank - 1] } }); },
          onExpire: (z) => { nova(g, u, z.x, z.z, 310, ED[rank - 1] + u.st.ap * 0.6, 'magic', { fx: 'luxEBoom' }); },
        });
        g.recast(u, 2, 5, zn);
      },
      onRecast(g, u, zn) { g.endZone(zn); },
      ai(g, u) {
        const t = bestTarget(g, u, 1050);
        return t ? { aim: aimAt(g, u, t, 1000, 0.9), score: 0.75 } : null;
      },
    },
    {
      key: 'R', name: '终极闪光', maxRank: 3, cd: [80, 60, 40], cost: [100, 100, 100], range: 3340, aim: 'direction', windup: 1,
      desc: (r) => `蓄力 1 秒后朝指定方向发射一道笔直的光束，对一条 3340 长、190 宽的直线上的敌人造成 ${RD[r - 1]} + 75% 法术强度的魔法伤害`,
      cast(g, u, aim, rank) {
        const [dx, dz] = dirTo(u, aim), x1 = u.x + dx * 3340, z1 = u.z + dz * 3340;
        for (const t of g.line(u.x, u.z, x1, z1, 95, u.team, { structures: true })) hit(g, u, t, RD[rank - 1] + u.st.ap * 0.75, 'magic');
        g.emit({ type: 'fx', t: g.time, fx: 'luxR', unit: u.id, x0: u.x, z0: u.z, x1, z1, theme: u.def.theme });
      },
      ai(g, u) {
        const t = bestTarget(g, u, 3000);
        if (!t) return null;
        const aim = aimAt(g, u, t, 1e9, 1);
        const n = g.visibleChamps(u.team, u.x, u.z, 3300).filter((c) => Math.abs(Math.atan2(c.z - u.z, c.x - u.x) - Math.atan2(aim.z - u.z, aim.x - u.x)) < 0.06).length;
        return n >= 2 || (t.hp < t.st.maxHp * 0.5 && n >= 1) ? { aim, score: 0.9 } : null;
      },
    },
  ],
  build: ['doransRing', 'sorcShoes', 'luden', 'rylai', 'rabadon', 'zhonya', 'voidStaff'],
  levelOrder: 'EQWR',
  summoners: ['flash', 'barrier'],
};
