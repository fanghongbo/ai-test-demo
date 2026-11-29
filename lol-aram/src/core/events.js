// 海克斯事件：一局里随机来两次，把节奏搅一搅。每个事件有开始 / 每步更新 / 结束三段
import { ownX } from './const.js';
import { ownerChamp, addGold } from './combat.js';

const champs = (g) => [...g.champs[0], ...g.champs[1]];
const GIFT = { adAdd: 20, apAdd: 35, armorAdd: 15, mrAdd: 15, msMult: 1.1 };

function urfBuff(g, c) {
  g.buff(c, { id: 'urf', src: c, dur: Math.max(0.5, g.event.until - g.time), mods: { hasteAdd: 250, msMult: 1.25, noMana: true } });
}

function sledDismount(g, u) {
  if (!u.buffs.has('sled')) return;
  g.removeBuff(u, 'sled', false);
  u.cast = null;
  u.nextAA = Math.max(u.nextAA, g.time + 0.2);
  for (const t of g.around(u.x, u.z, 300, u.team, { edge: true, champsOnly: true })) {
    g.dmg(u, t, 60 + 8 * u.level, 'magic', { spell: true, aoe: true });
    g.knockback(t, t.x - u.x, t.z - u.z, 200, 900, u);
  }
  g.emit({ type: 'sledEnd', t: g.time, unit: u.id, x: u.x, z: u.z, r: 300, team: u.team });
  g.emit({ type: 'fx', t: g.time, fx: 'sledLand', x: u.x, z: u.z, r: 300, team: u.team });
  const s = u.sledUnit;                                             // 雪橇撞散了
  if (s && s.alive) { s.alive = false; s.rider = null; g.removeUnit(s); }
}

// 骑在雪橇上时下了别的指令：往前再跳一小段，落地砸一圈
export function sledJump(g, u) {
  if (!u.buffs.has('sled')) return;
  const d = u.dash;
  u.dash = null;
  if (d) { const hop = Math.min(420, d.left); u.x += d.dx * hop; u.z += d.dz * hop; }
  g.emit({ type: 'dashEnd', t: g.time, unit: u.id });
  sledDismount(g, u);
}

function sledUpdate(g, dt) {
  for (const s of g.sleds) {
    if (!s.rider) continue;
    if (!s.rider.alive || !s.rider.buffs.has('sled')) { s.alive = false; s.rider = null; g.removeUnit(s); continue; }
    s.x = s.rider.x; s.z = s.rider.z; s.facing = s.rider.facing;   // 骑着走的时候雪橇跟着人
  }
  for (const s of g.sleds) {
    if (!s.alive || s.rider) continue;
    s.scanAt = (s.scanAt || 0) - dt;
    if (s.scanAt > 0) continue;
    s.scanAt = 0.1;
    for (const c of g.champs[s.team]) {
      if (!c.alive || c.cast || c.dash || c.cc.held || Math.hypot(c.x - s.x, c.z - s.z) > 230) continue;
      const tx = ownX(1 - c.team, 6700), tz = Math.max(-500, Math.min(500, c.z)), L = Math.hypot(tx - c.x, tz - c.z), speed = 2100;
      s.rider = c; c.sledUnit = s;
      g.buff(c, { id: 'sled', src: c, dur: L / speed + 0.3, mods: { unstoppable: true, ghost: true, noAttack: true, noCast: true, noMove: true } });
      c.x = s.x; c.z = s.z;
      g.emit({ type: 'sledStart', t: g.time, unit: c.id, team: c.team });
      g.dashTo(c, tx, tz, {
        speed, ghost: true, unstoppable: true, kind: 'sled', data: { hit: new Set() },
        onUpdate(u, gg) {
          for (const t of gg.around(u.x, u.z, 200, u.team, { edge: true, champsOnly: true })) {
            if (u.dash.data.hit.has(t.id)) continue;
            u.dash.data.hit.add(t.id);
            gg.dmg(u, t, 50 + 6 * u.level, 'magic', { spell: true, aoe: true });
            gg.knockback(t, u.dash.dx, 0, 260, 900, u);
          }
        },
        onEnd: (v, gg) => sledDismount(gg, v),
      });
      break;
    }
  }
}

function bossSpawn(g) {
  const all = champs(g), lv = Math.max(2, all.reduce((s, c) => s + c.level, 0) / all.length), hp = Math.round(3000 + 560 * lv);
  const b = g.addUnit({
    kind: 'boss', team: 2, name: '海克斯巨兽', x: 0, z: 0, r: 150, static: true, block: true, vis: [true, true], level: Math.round(lv),
    base: { hp, hpL: 0, mana: 0, manaL: 0, ad: 80, adL: 0, armor: 40, armorL: 0, mr: 40, mrL: 0, as: 0.4, asL: 0, ms: 0, range: 450, hp5: 0, mp5: 0 },
    slamAt: 2.5,
  });
  b.hp = b.st.maxHp;
  b.facing = Math.PI;
  g.boss = b;
  g.emit({ type: 'bossSpawn', t: g.time, unit: b.id, hp });
}

function bossUpdate(g, dt) {
  const b = g.boss;
  if (!b || !b.alive) return;
  b.slamAt -= dt;
  if (b.slamAt > 0) return;
  const near = g.around(b.x, b.z, 560, 2, { champsOnly: true, edge: true });
  if (!near.length) {
    b.slamAt = 0.5;
    if (b.hp < b.st.maxHp) b.hp = Math.min(b.st.maxHp, b.hp + b.st.maxHp * 0.04);
    return;
  }
  b.slamAt = 3.4;
  b.aimX = near[0].x; b.aimZ = near[0].z;
  g.emit({ type: 'bossSlam', t: g.time, unit: b.id, delay: 0.8, x: b.x, z: b.z, r: 460 });
  g.zone({
    x: b.x, z: b.z, r: 460, team: 2, dur: 0.8, vis: { kind: 'bossSlam' },
    onExpire(zn) {
      if (!b.alive) return;
      for (const t of g.around(zn.x, zn.z, zn.r, 2, { champsOnly: true, edge: true })) {
        g.dmg(b, t, 70 + 14 * b.level, 'magic', { spell: true, aoe: true });
        g.knockback(t, t.x - b.x, t.z - b.z, 240, 900, b);
      }
      g.emit({ type: 'fx', t: g.time, fx: 'slam', x: b.x, z: b.z, r: 460, team: 2 });
    },
  });
}

export const HEXTECH = [
  {
    id: 'urf', name: '无限火力', desc: '90 秒内技能急速大涨，技能不耗蓝，跑得更快', dur: 90,
    start(g) { for (const c of champs(g)) if (c.alive) urfBuff(g, c); },
    update(g) { for (const c of champs(g)) if (c.alive && !c.buffs.has('urf')) urfBuff(g, c); },
    end(g) { for (const c of champs(g)) g.removeBuff(c, 'urf', false); },
  },
  {
    id: 'sled', name: '战斗雪橇', desc: '双方高地前各停着一架雪橇。走上去就能骑着它冲过桥，撞飞路上的敌人；随便下个指令就跳下来', dur: 55,
    start(g) { for (const team of [0, 1]) g.sleds.push(g.addUnit({ kind: 'sled', team, x: ownX(team, 5900), z: 520, r: 90, facing: team ? Math.PI : 0, vis: [team === 0, team === 1] })); },
    update: sledUpdate,
    end(g) {
      for (const s of g.sleds) if (s.alive && !s.rider) { g.emit({ type: 'sledEnd', t: g.time, x: s.x, z: s.z, team: s.team }); g.removeUnit(s); }
      g.sleds.length = 0;
    },
  },
  {
    id: 'beast', name: '海克斯巨兽', desc: '桥中央冒出一头海克斯巨兽，靠近就会被拍飞。打死它的队伍每人拿到 120 金币和 60 秒强化', dur: 110,
    start: bossSpawn, update: bossUpdate,
    end(g) {
      if (g.boss && g.boss.alive) { g.emit({ type: 'bossLeave', t: g.time, unit: g.boss.id }); g.removeUnit(g.boss); }
      g.boss = null;
    },
  },
  {
    id: 'bounty', name: '赏金猎杀', desc: '120 秒内，每击杀一名敌方英雄额外获得 150 金币', dur: 120,
    start(g) { g.bountyBonus = 150; },
    end(g) { g.bountyBonus = 0; },
  },
];

export function pickEvent(g) {
  const pool = HEXTECH.filter((e) => e.id !== g.lastEventId);
  return pool[Math.floor(g.rand() * pool.length)];
}

// 巨兽被打死：结算归最后补刀的那位英雄所在的队伍；没人认领就算离得最近的那队
export function bossDown(g, b, killer) {
  b.alive = false; b.hp = 0; b.block = false;
  let credit = ownerChamp(g, killer), team = credit ? credit.team : -1;
  if (team < 0) {
    let d = 1e18;
    for (const c of champs(g)) if (c.alive && Math.hypot(c.x - b.x, c.z - b.z) < d) { d = Math.hypot(c.x - b.x, c.z - b.z); team = c.team; }
    if (team < 0) team = 0;
  }
  g.emit({ type: 'bossDown', t: g.time, team, by: credit ? credit.id : null, x: b.x, z: b.z });
  for (const c of g.champs[team]) {
    addGold(g, c, 120, 'boss');
    if (c.alive) g.buff(c, { id: 'hexgift', src: c, dur: 60, mods: GIFT });
  }
}
