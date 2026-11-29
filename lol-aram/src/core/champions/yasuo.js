// 亚索：拿小兵当跳板贴近对手，Q 的第三下能击飞，W 的风墙挡弹道，大招接在击飞后面
import { hit, nova, lineShot, dirTo, bAD, bestTarget, aimAt, blocked } from './common.js';

const QD = [20, 45, 70, 95, 120], ED = [60, 70, 80, 90, 100], RD = [200, 300, 400];

export default {
  id: 'yasuo', name: '亚索', title: '疾风剑豪', role: '刺客 / 战士', ranged: false, r: 65, windup: 0.25,
  theme: { main: '#9fdcff', glow: '#49a9ff' },
  look: { body: 'ronin', palette: 'yasuo', weapon: 'katana', size: 1.0 },
  blurb: '靠 E 在小兵之间穿梭，Q 攒到第三下变成击飞龙卷，W 的风墙能挡掉对面飞过来的东西。',
  innate: { critAdd: 0.5, critDmg: -0.35 },
  stats: { hp: 590, hpL: 92, mana: 0, manaL: 0, ad: 60, adL: 3.1, armor: 30, armorL: 3.4, mr: 32, mrL: 1.25, as: 0.67, asL: 3.5, ms: 345, range: 175, hp5: 6.5, mp5: 0 },
  passive: {
    name: '浪客之道', desc: '移动和出手会攒剑意，攒满后获得 100 + 22 × 等级的护盾，持续 1.5 秒；暴击几率 +50%，但暴击只多造成 40% 伤害',
    hooks: {
      onUpdate(u, g, dt) {
        if (u.buffs.has('yasuoShield')) return;
        u.flow = Math.min(100, (u.flow || 0) + dt * (u.moving || u.cast ? 26 : 7));
        if (u.flow >= 100) { u.flow = 0; g.shield(u, 100 + 22 * u.level, 1.5, { id: 'yasuoShield' }); }
      },
    },
  },
  spells: [
    {
      key: 'Q', name: '斩钢闪', maxRank: 5, cd: [4, 3.5, 3, 2.5, 2], cost: [0, 0, 0, 0, 0], range: 475, aim: 'direction',
      windup: (u) => (u.dash ? 0 : 0.2),
      desc: (r) => `朝指定方向突刺，对一条直线上的敌人造成 ${QD[r - 1]} + 100% 攻击力的物理伤害。每放两次后，第三次变成会击飞 1 秒的龙卷风（更远更宽）。踏前斩（E）途中按 Q 变成身边的圆圈斩`,
      cast(g, u, aim, rank) {
        const dmg = QD[rank - 1] + u.st.ad;
        if (u.dash) { nova(g, u, u.x, u.z, 220, dmg, 'physical', { fx: 'yasuoSpin' }); return; }
        u.yq = (u.yq || 0) + 1;
        const tornado = u.yq >= 3;
        if (tornado) u.yq = 0;
        const [dx, dz] = dirTo(u, aim);
        lineShot(g, u, {
          dx, dz, speed: tornado ? 1100 : 1800, range: tornado ? 900 : 475, width: tornado ? 90 : 45, pierce: 99, throughWalls: tornado,
          vis: { shape: tornado ? 'tornado' : 'thrust', theme: u.def.theme },
          onHit: (t) => { hit(g, u, t, dmg, 'physical'); if (tornado && t.kind === 'champ') g.air(t, 1, u); },
        });
      },
      ai(g, u) {
        const tornado = (u.yq || 0) >= 2, range = tornado ? 900 : 475, t = bestTarget(g, u, range + 40);
        if (!t) return null;
        const aim = aimAt(g, u, t, tornado ? 1100 : 1800, 0.2);
        if (!tornado && blocked(g, u, aim, 40)) return null;
        return { aim, score: tornado ? 0.9 : 0.75 };
      },
    },
    {
      key: 'W', name: '风之障壁', maxRank: 5, cd: [30, 27, 24, 21, 18], cost: [0, 0, 0, 0, 0], range: 320, aim: 'direction', windup: 0.1,
      desc: () => '在自己前方立起一道 4 秒的风墙，挡掉对面飞过来的普攻弹道和直线技能',
      cast(g, u, aim) {
        const [dx, dz] = dirTo(u, aim), cx = u.x + dx * 320, cz = u.z + dz * 320, len = 190;
        g.wall({ x0: cx - dz * len, z0: cz + dx * len, x1: cx + dz * len, z1: cz - dx * len, team: u.team, dur: 4, vis: { shape: 'windwall', theme: u.def.theme } });
      },
      ai(g, u) {
        for (const m of g.missiles) {
          if (m.team === u.team || m.kind === 'orbit') continue;
          const d0 = Math.hypot(m.x - u.x, m.z - u.z);
          if (d0 > 650 || d0 < 90) continue;
          if (Math.hypot(m.x + m.dx * 200 - u.x, m.z + m.dz * 200 - u.z) >= d0) continue;
          return { aim: { x: m.x, z: m.z }, score: 0.8 };
        }
        return null;
      },
    },
    {
      key: 'E', name: '踏前斩', maxRank: 5, cd: [0.5, 0.45, 0.4, 0.35, 0.3], cost: [0, 0, 0, 0, 0], range: 475, aim: 'unit', team: 'enemy', windup: 0, gap: true,
      valid(g, u, aim) { return !((u.yasuoMark?.get(aim.target.id) || 0) > g.time); },
      desc: (r) => `穿过一个敌方单位，对沿途的敌人造成 ${ED[r - 1]} + 20% 额外攻击力 + 25% 法术强度的魔法伤害。同一个目标 5 秒内只能穿一次`,
      cast(g, u, aim, rank) {
        const t = aim.target;
        (u.yasuoMark ||= new Map()).set(t.id, g.time + 5);
        g.buff(t, { id: 'yasuoMark', src: u, dur: 5 });
        const [dx, dz] = dirTo(u, t), dist = Math.min(Math.hypot(t.x - u.x, t.z - u.z) + 260, 475);
        const along = (v, gg) => {
          const d = v.dash;
          if (!d) return;
          for (const e of gg.around(v.x, v.z, 150, v.team, { edge: true })) {
            if (d.data.hit.has(e.id)) continue;
            d.data.hit.add(e.id);
            hit(gg, v, e, ED[rank - 1] + bAD(v) * 0.2 + v.st.ap * 0.25);
          }
        };
        g.dashTo(u, u.x + dx * dist, u.z + dz * dist, { speed: 1150, kind: 'yasuoE', data: { hit: new Set() }, onUpdate: along, onEnd: along });
        g.emit({ type: 'fx', t: g.time, fx: 'dash', unit: u.id, x: t.x, z: t.z, theme: u.def.theme });
      },
      ai(g, u, rank, T) {
        if (!T) return null;
        const dT = Math.hypot(T.x - u.x, T.z - u.z);
        if (dT < 440 && !((u.yasuoMark?.get(T.id) || 0) > g.time)) return { aim: { target: T }, score: 0.7 };
        if (dT < 900) {
          const m = g.around(u.x, u.z, 450, u.team, { edge: true }).find((e) => (e.kind === 'minion' || e.kind === 'pet') && !((u.yasuoMark?.get(e.id) || 0) > g.time) && Math.hypot(e.x - T.x, e.z - T.z) < dT - 150);
          if (m) return { aim: { target: m }, score: 0.5 };
        }
        return null;
      },
    },
    {
      key: 'R', name: '狂风绝息斩', maxRank: 3, cd: [80, 70, 60], cost: [0, 0, 0], range: 1400, aim: 'unit', team: 'enemy', champsOnly: true, windup: 0,
      valid(g, u, aim) { return !!aim.target.cc.air; },
      desc: (r) => `闪到一个正被击飞的敌方英雄身旁，把周围 300 范围内被击飞的英雄都摁在空中 1 秒，落地时各受 ${RD[r - 1]} + 150% 额外攻击力的物理伤害`,
      cast(g, u, aim, rank) {
        const t = aim.target, [dx, dz] = dirTo(t, u);
        g.blink(u, t.x + dx * 130, t.z + dz * 130);
        u.facing = Math.atan2(t.z - u.z, t.x - u.x);
        u.order = null; u.move = null;
        g.buff(u, { id: 'yasuoR', dur: 1, src: u, mods: { noMove: true, noAttack: true, noCast: true } });
        for (const v of g.around(t.x, t.z, 320, u.team, { champsOnly: true, edge: true })) if (v.cc.air) g.air(v, 1.05, u, { id: 'yasuoR' });
        g.emit({ type: 'fx', t: g.time, fx: 'yasuoR', unit: u.id, x: t.x, z: t.z, r: 300, theme: u.def.theme });
        g.zone({
          x: t.x, z: t.z, r: 320, team: u.team, champsOnly: true, dur: 1, vis: null,
          onExpire: (zn) => {
            for (const v of g.around(zn.x, zn.z, 320, u.team, { champsOnly: true, edge: true })) if (v.buffs.has('yasuoR')) g.dmg(u, v, RD[rank - 1] + bAD(u) * 1.5, 'physical', { spell: true, aoe: true });
          },
        });
      },
      ai(g, u) {
        const t = bestTarget(g, u, 1400, { filter: (c) => c.cc.air });
        return t ? { aim: { target: t }, score: 0.95 } : null;
      },
    },
  ],
  build: ['doransBlade', 'greaves', 'phantomDancer', 'infinityEdge', 'bloodthirster', 'guardianAngel', 'lordDoms'],
  levelOrder: 'QEW',
  summoners: ['snowball', 'flash'],
};
