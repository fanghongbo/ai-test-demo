// 防御塔和枢纽：它们也是“单位”，只是不会动。防御塔先打小兵，英雄敢在塔下打我方英雄就会被塔盯上
import { MAP, ownX, SIGHT } from './const.js';
import { tryAttack, edgeDist } from './attacks.js';

export const TURRET_RANGE = 750;

export function makeNexus(g, team) {
  const u = g.addUnit({
    kind: 'nexus', team, name: '枢纽', x: ownX(team, MAP.nexus.x), z: 0, r: MAP.nexus.r, static: true, block: true, vulnerable: false, sight: SIGHT.turret, vis: [true, true],
    base: { hp: MAP.nexus.hp, hpL: 0, mana: 0, manaL: 0, ad: 0, adL: 0, armor: 20, armorL: 0, mr: 20, mrL: 0, as: 1, asL: 0, ms: 0, range: 0, hp5: 0, mp5: 0 },
  });
  u.hp = u.st.maxHp;
  g.nexus[team] = u;
  return u;
}

export function makeTurret(g, team, tier) {
  const spec = MAP.turrets[tier];
  const u = g.addUnit({
    kind: 'turret', team, tier, name: spec.name, x: ownX(team, spec.x), z: 0, r: 110, static: true, block: true,
    vulnerable: tier === MAP.turrets.length - 1, sight: SIGHT.turret, vis: [true, true], ranged: true, aaSpeed: 1300, windup: 0.3,
    target: null, scanAt: 0, heat: 0, heatId: 0, heatT: 0, aimX: ownX(team, spec.x) + (team ? -500 : 500), aimZ: 0,
    base: { hp: spec.hp, hpL: 0, mana: 0, manaL: 0, ad: 185, adL: 12, armor: 20, armorL: 0, mr: 20, mrL: 0, as: 0.83, asL: 0, ms: 0, range: TURRET_RANGE, hp5: 0, mp5: 0 },
  });
  u.hp = u.st.maxHp;
  u.facing = team ? Math.PI : 0;
  g.turrets[team][tier] = u;
  return u;
}

export function updateStructures(g, dt) {
  for (const u of g.units) {
    if (u.kind !== 'turret' || !u.alive) continue;
    u.heatT -= dt;
    let t = u.target;
    if (t && (!t.alive || t.st.untargetable || edgeDist(u, t) > TURRET_RANGE)) t = u.target = null;
    if (t && t.kind === 'champ' && !helping(g, t) && nearestMinion(g, u)) t = u.target = null;
    if (!t) { u.scanAt -= dt; if (u.scanAt <= 0) { u.scanAt = 0.15; t = u.target = acquire(g, u); } }
    if (t) { u.aimX = t.x; u.aimZ = t.z; tryAttack(g, u, t); }
  }
}

// 这个英雄是不是刚刚（2.5 秒内）在塔的射程里打了敌方英雄
function helping(g, t) {
  return g.time - (t.lastChampHit ?? -99) < 2.5 && t.lastVictim && t.lastVictim.alive && edgeDist(t, t.lastVictim) < TURRET_RANGE + 300;
}

function nearestMinion(g, u) {
  let best = null, d = 1e18;
  for (const t of g.units) {
    if (!t.alive || t.team === u.team || (t.kind !== 'minion' && t.kind !== 'pet') || t.st.untargetable) continue;
    const e = edgeDist(u, t);
    if (e <= TURRET_RANGE && e < d) { d = e; best = t; }
  }
  return best;
}

function acquire(g, u) {
  let m = null, mD = 1e18, c = null, cD = 1e18, h = null, hD = 1e18;
  for (const t of g.units) {
    if (!t.alive || t.team === u.team || !t.st || t.st.untargetable) continue;
    const d = edgeDist(u, t);
    if (d > TURRET_RANGE) continue;
    if (t.kind === 'minion' || t.kind === 'pet') { if (d < mD) { mD = d; m = t; } }
    else if (t.kind === 'champ') {
      if (helping(g, t)) { if (d < hD) { hD = d; h = t; } }
      else if (d < cD) { cD = d; c = t; }
    }
  }
  return h || m || c;
}
