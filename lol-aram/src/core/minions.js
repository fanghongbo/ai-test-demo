// 小兵：每隔一段时间双方各出一波，沿着桥往对面枢纽走，路上碰到敌人就停下来打
import { MAP, TIMING, ECON, XP, SIGHT, ownX } from './const.js';
import { steerDir } from './movement.js';
import { tryAttack, edgeDist } from './attacks.js';

export const SPEC = {
  melee: { hp: 480, hpL: 14, ad: 13, adL: 0.9, armor: 0, armorL: 1.5, mr: 0, mrL: 0.8, as: 1.25, range: 110, ms: 325, r: 46, gold: ECON.meleeGold, xp: XP.melee, windup: 0.35, name: '近战小兵' },
  caster: { hp: 300, hpL: 9, ad: 23, adL: 1.6, armor: 0, armorL: 0.6, mr: 0, mrL: 1, as: 0.67, range: 550, ms: 325, r: 40, gold: ECON.casterGold, xp: XP.caster, windup: 0.3, ranged: true, aaSpeed: 1400, name: '远程小兵' },
  cannon: { hp: 1300, hpL: 50, ad: 40, adL: 3, armor: 30, armorL: 3, mr: 30, mrL: 3, as: 1, range: 120, ms: 325, r: 60, gold: ECON.cannonGold, xp: XP.cannon, windup: 0.4, name: '攻城车' },
};
const ACQ = 850, DROP = 1150;

export function minionLevel(g) { return 1 + Math.floor(g.time / TIMING.minionScaleEvery) + (g.sudden ? 6 : 0); }

export function spawnWave(g, team) {
  const n = g.waveNo, x0 = ownX(team, 6150), d = team ? -1 : 1, level = minionLevel(g);
  const make = (sub, dz, dx) => {
    const s = SPEC[sub];
    g.addUnit({
      kind: 'minion', sub, team, name: s.name, x: x0 + d * dx, z: dz, r: s.r, facing: team ? Math.PI : 0, level,
      laneZ: dz * 0.9 + (g.rand() - 0.5) * 60, sight: SIGHT.minion, scanAt: g.rand() * 0.25,
      gold: s.gold, xp: s.xp * (1 + 0.1 * (level - 1)), ranged: !!s.ranged, aaSpeed: s.aaSpeed || 1800, windup: s.windup,
      base: { hp: s.hp, hpL: s.hpL, mana: 0, manaL: 0, ad: s.ad, adL: s.adL, armor: s.armor, armorL: s.armorL, mr: s.mr, mrL: s.mrL, as: s.as, asL: 0, ms: s.ms, range: s.range, hp5: 0, mp5: 0 },
    });
  };
  for (let i = 0; i < TIMING.melee; i++) make('melee', (i - 1) * 110, 140 + i * 45);
  for (let i = 0; i < TIMING.caster; i++) make('caster', (i - 1) * 110, -40 - i * 45);
  if (n >= TIMING.cannonFrom && (n - TIMING.cannonFrom) % TIMING.cannonEvery === 0) make('cannon', 0, 60);
}

export function driveMinion(g, u, dt) {
  if (u.cast) { u.move = null; return; }
  let t = u.attack.target;
  if (t && (!t.alive || t.st.untargetable || Math.hypot(t.x - u.x, t.z - u.z) > DROP)) t = u.attack.target = null;
  if (!t) { u.scanAt -= dt; if (u.scanAt <= 0) { u.scanAt = 0.25; t = u.attack.target = acquire(g, u); } }
  if (t) {
    if (edgeDist(u, t) <= u.st.range) { u.move = null; tryAttack(g, u, t); }
    else if (u.cc.canMove) { const [dx, dz] = steerDir(g, u, t.x, t.z); u.move = { x: dx * 60, z: dz * 60 }; }
    else u.move = null;
    return;
  }
  if (!u.cc.canMove) { u.move = null; return; }
  // 没有目标：沿桥往对面枢纽推进，各走各的一条窄道，过了对面外塔再往中间收
  const d = u.team ? -1 : 1, past = d * u.x;
  const tz = u.laneZ * (past > 1500 ? Math.max(0, 1 - (past - 1500) / 1400) : 1);
  const [dx, dz] = steerDir(g, u, ownX(1 - u.team, MAP.nexus.x), tz);
  u.move = { x: dx * 60, z: dz * 60 };
}

function acquire(g, u) {
  let m = null, mD = 1e18, c = null, cD = 1e18, s = null, sD = 1e18;
  for (const t of g.units) {
    if (!t.alive || t.team === u.team || !t.st || t.st.untargetable || t.kind === 'sled') continue;
    const d = Math.hypot(t.x - u.x, t.z - u.z);
    if (d > ACQ + t.r) continue;
    if (t.kind === 'minion' || t.kind === 'pet') { if (d < mD) { mD = d; m = t; } }
    else if (t.kind === 'champ') { if (g.isVisible(t, u.team) && d < cD) { cD = d; c = t; } }
    else if (t.vulnerable && d < sD) { sD = d; s = t; }
  }
  // 有英雄在打我方英雄，就先去帮（喊得到才算）
  if (c && c !== m && g.time - (c.lastChampHit ?? -99) < 3 && c.lastVictim && c.lastVictim.team === u.team && Math.hypot(c.lastVictim.x - u.x, c.lastVictim.z - u.z) < 1000) return c;
  return m || s || c;
}

// 召唤物（比如安妮的提伯斯）：主人点名的目标优先，其次附近的敌方英雄、小兵，都没有就跟在主人身边
export function drivePet(g, u, dt) {
  if (u.petUntil !== undefined && g.time >= u.petUntil) {
    g.emit({ type: 'petEnd', t: g.time, unit: u.id, x: u.x, z: u.z });
    g.removeUnit(u);
    return;
  }
  if (u.aura) {
    u.aura.acc += dt;
    if (u.aura.acc >= 0.5) {
      u.aura.acc -= 0.5;
      for (const t of g.around(u.x, u.z, u.aura.r, u.team, { edge: true })) g.dmg(u.owner || u, t, u.aura.dps * 0.5, 'magic', { spell: false, proc: true, dot: true, aoe: true });
    }
  }
  if (u.cast) { u.move = null; return; }
  let t = u.attack.target;
  if (t && (!t.alive || t.st.untargetable || !g.attackable(u, t) || Math.hypot(t.x - u.x, t.z - u.z) > 1500)) t = u.attack.target = null;
  u.scanAt -= dt;
  if (!t && u.scanAt <= 0) {
    u.scanAt = 0.3;
    const o = u.order && u.order.target;
    if (o && g.attackable(u, o)) t = o;
    else t = g.around(u.x, u.z, 650, u.team, { champsOnly: true })[0] || g.around(u.x, u.z, 450, u.team, {})[0] || null;
    u.attack.target = t;
  }
  if (t) {
    if (edgeDist(u, t) <= u.st.range) { u.move = null; tryAttack(g, u, t); }
    else if (u.cc.canMove) { const [dx, dz] = steerDir(g, u, t.x, t.z); u.move = { x: dx * 60, z: dz * 60 }; }
    else u.move = null;
  } else if (u.owner && u.owner.alive) {
    const d = Math.hypot(u.owner.x - u.x, u.owner.z - u.z);
    if (d > 260 && u.cc.canMove) { const [dx, dz] = steerDir(g, u, u.owner.x, u.owner.z); u.move = { x: dx * 60, z: dz * 60 }; }
    else u.move = null;
  } else u.move = null;
}
