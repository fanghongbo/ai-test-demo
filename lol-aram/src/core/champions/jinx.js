// 金克丝：Q 在机关枪和火箭之间切换，W 远程电磁波，E 丢夹子，R 的飞弹横穿整座桥
import { hit, nova, lineShot, dirTo, bAD, bestTarget, aimAt, blocked } from './common.js';

const MD = [0.35, 0.45, 0.55, 0.65, 0.75], WD = [10, 60, 110, 160, 210], ED = [70, 120, 170, 220, 270], RD = [300, 450, 600];

export default {
  id: 'jinx', name: '金克丝', title: '暴走萝莉', role: '射手', ranged: true, r: 58, windup: 0.2, aaSpeed: 2600,
  theme: { main: '#ffd36e', glow: '#ff5fa8' },
  look: { body: 'gunner', palette: 'jinx', weapon: 'minigun', size: 0.96, hair: 'braids' },
  blurb: '推完线切火箭轰人，W 减速留人，E 夹子封走位，残血想跑会被 R 的飞弹追上。',
  stats: { hp: 610, hpL: 100, mana: 340, manaL: 45, ad: 68, adL: 3.6, armor: 28, armorL: 4.6, mr: 30, mrL: 1.3, as: 0.68, asL: 2.3, ms: 325, range: 525, hp5: 3.5, mp5: 7.5 },
  passive: {
    name: '兴奋', desc: '学会 Q 之后默认拿着 POP 机枪。击杀英雄或推掉防御塔后，3 秒内移动速度 +60%（逐渐衰减）',
    hooks: {
      onUpdate(u, g) { if (u.skill[0] && u.alive && !u.buffs.has('jinxMini') && !u.buffs.has('jinxRocket')) g.buff(u, miniSpec(u.skill[0])); },
      onKill: excited, onTower: excited,
    },
  },
  spells: [
    {
      key: 'Q', name: '枪炮交响曲', maxRank: 5, cd: [0.5, 0.5, 0.5, 0.5, 0.5], cost: [0, 0, 0, 0, 0], range: 0, aim: 'none', windup: 0,
      desc: (r) => `切换武器。 POP 机枪：攻击速度 +${Math.round(MD[r - 1] * 100)}%；鱼骨头火箭：射程 +175，普攻变成范围伤害，但射速慢 20%。切换后 3 秒内攻击速度再 +10%`,
      cast(g, u, aim, rank) {
        const rocket = !u.buffs.has('jinxRocket');
        g.removeBuff(u, 'jinxMini', false);
        g.removeBuff(u, 'jinxRocket', false);
        g.buff(u, rocket ? rocketSpec(rank) : miniSpec(rank));
        g.buff(u, { id: 'jinxSwap', dur: 3, src: u, mods: { asMult: 1.1 } });
        g.emit({ type: 'fx', t: g.time, fx: 'jinxSwap', unit: u.id, rocket });
      },
      ai(g, u, rank, T) {
        if (!T) return null;
        const rocket = u.buffs.has('jinxRocket'), d = Math.hypot(T.x - u.x, T.z - u.z);
        const pack = g.around(T.x, T.z, 180, u.team, { edge: true }).length;
        if (!rocket && (d > u.st.range + 60 || pack >= 3)) return { score: 0.6 };
        if (rocket && d < u.st.range - 100 && pack < 2 && T.kind === 'champ') return { score: 0.4 };
        return null;
      },
    },
    {
      key: 'W', name: '震荡电磁波', maxRank: 5, cd: [18, 16, 14, 12, 10], cost: [50, 55, 60, 65, 70], range: 2500, aim: 'direction', windup: 0.5,
      desc: (r) => `0.5 秒后朝指定方向放出一道电磁波，第一个被击中的敌人受到 ${WD[r - 1]} + 140% 攻击力的物理伤害，并被减速 65%，持续 2 秒`,
      cast(g, u, aim, rank) {
        const [dx, dz] = dirTo(u, aim);
        lineShot(g, u, {
          dx, dz, speed: 3300, range: 2500, width: 45, pierce: 1, vis: { shape: 'zap', theme: u.def.theme },
          onHit: (t) => { hit(g, u, t, WD[rank - 1] + u.st.ad * 1.4, 'physical'); g.slow(t, 0.65, 2, u, 'jinxW'); },
        });
      },
      ai(g, u) {
        const t = bestTarget(g, u, 2200, { maxHpFrac: 0.9 });
        if (!t) return null;
        const aim = aimAt(g, u, t, 3300, 0.5);
        return blocked(g, u, aim, 45) ? null : { aim, score: 0.75 };
      },
    },
    {
      key: 'E', name: '咬人手雷', maxRank: 5, cd: [12, 11, 10, 9, 8], cost: [70, 70, 70, 70, 70], range: 900, aim: 'point', windup: 0.2,
      desc: (r) => `在指定地点扔出一圈共 3 个夹子，1 秒后上膛，踩到的敌方英雄被定住 1.5 秒并受到 ${ED[r - 1]} + 100% 法术强度的魔法伤害。夹子留 30 秒`,
      cast(g, u, aim, rank) {
        for (let k = 0; k < 3; k++) {
          const a = k * 2.094 + 0.5;
          g.trap({
            x: aim.x + Math.cos(a) * 95, z: aim.z + Math.sin(a) * 95, r: 105, team: u.team, dur: 30, arm: 1, vis: { shape: 'chomper', theme: u.def.theme },
            onTrigger: (t) => {
              g.root(t, 1.5, u);
              hit(g, u, t, ED[rank - 1] + u.st.ap, 'magic');
              g.emit({ type: 'fx', t: g.time, fx: 'chomp', x: t.x, z: t.z, theme: u.def.theme });
            },
          });
        }
        g.emit({ type: 'fx', t: g.time, fx: 'toss', unit: u.id, x: aim.x, z: aim.z });
      },
      ai(g, u, rank, T) {
        if (!T) return null;
        const d = Math.hypot(T.x - u.x, T.z - u.z);
        if (d > 900 || g.traps.filter((tr) => tr.team === u.team).length >= 6) return null;
        const aim = (T.st.range < 300 && d < 450) ? { x: u.x + (T.x - u.x) * 0.5, z: u.z + (T.z - u.z) * 0.5 } : aimAt(g, u, T, 900, 0.9);
        return { aim, score: d < 450 ? 0.75 : 0.5 };
      },
    },
    {
      key: 'R', name: '超究极死神飞弹', maxRank: 3, cd: [90, 75, 60], cost: [100, 100, 100], range: 20000, aim: 'direction', windup: 0.6,
      desc: (r) => `0.6 秒后发射一枚横穿整座桥的巨型火箭。第一个被击中的敌方英雄受到 ${RD[r - 1]} + 150% 额外攻击力的物理伤害（按飞行距离从 10% 涨到 100%），它周围的敌人受 80%`,
      cast(g, u, aim, rank) {
        const [dx, dz] = dirTo(u, aim), base = RD[rank - 1] + bAD(u) * 1.5;
        lineShot(g, u, {
          dx, dz, speed: 1700, range: 20000, width: 80, pierce: 1, champsOnly: true, throughWalls: true, maxTime: 20, vis: { shape: 'superRocket', theme: u.def.theme },
          onHit: (t, m) => {
            const dmg = base * Math.min(1, 0.1 + m.traveled / 1500);
            hit(g, u, t, dmg, 'physical');
            nova(g, u, t.x, t.z, 300, dmg * 0.8, 'physical', { fx: 'superBoom' });
          },
        });
      },
      ai(g, u, rank) {
        const base = RD[rank - 1] + bAD(u) * 1.5;
        const t = bestTarget(g, u, 5000, { filter: (c) => c.hp < base * 0.8 * Math.max(0.4, Math.min(1, 0.1 + Math.hypot(c.x - u.x, c.z - u.z) / 1500)) });
        return t ? { aim: aimAt(g, u, t, 1700, 0.6), score: 0.9 } : null;
      },
    },
  ],
  build: ['doransBlade', 'boots', 'phantomDancer', 'infinityEdge', 'greaves', 'rapidFire', 'lordDoms'],
  levelOrder: 'QWER',
  summoners: ['flash', 'snowball'],
};

function excited(u, g) {
  g.buff(u, {
    id: 'excited', dur: 3, src: u, mods: { msMult: 1.6 },
    onUpdate(v, gg, dt, bf) { bf.mods.msMult = 1 + 0.6 * Math.max(0, (bf.until - gg.time) / 3); v.dirty = true; },
  });
}
function miniSpec(rank) { return { id: 'jinxMini', dur: 999, src: null, mods: { asMult: 1 + MD[rank - 1] } }; }
function rocketSpec(rank) { return { id: 'jinxRocket', dur: 999, src: null, mods: { rangeAdd: 175, asMult: 0.8 }, onHit: rocketBoom }; }
function rocketBoom(v, gg, t, dealt, info, bf) {
  if (!info.basic || !t.alive || dealt <= 0) return;
  for (const e of gg.around(t.x, t.z, 150, v.team, { edge: true })) if (e !== t) gg.dmg(v, e, v.st.ad, 'physical', { proc: true, aoe: true });
}
