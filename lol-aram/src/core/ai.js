// 机器人：每 0.1 秒左右想一次。先判断要不要逃命，再决定是打人还是带线
import { MAP, ownX } from './const.js';
import { edgeDist } from './attacks.js';
import { ITEMS } from './items.js';
import { autoBuy, buyItem, useItem } from './shop.js';
import { shieldOf } from './buffs.js';
import { mitigation } from './stats.js';
import { clampMap } from './geom.js';
import { inZone } from './effects.js';
import { blocked } from './champions/common.js';
import { TURRET_RANGE } from './structures.js';

const sign = (team) => (team ? -1 : 1);
const dd = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const prog = (u) => u.x * sign(u.team);

export function updateAI(g, dt) {
  for (const team of [0, 1]) for (const u of g.champs[team]) {
    const a = u.ai;
    if (!a) continue;
    a.next -= dt;
    if (a.next > 0) continue;
    a.next = 0.1 + g.rand() * 0.05;
    if (a.react.size > 80) a.react.clear();
    try { if (u.alive) think(g, u); else upkeep(g, u); } catch (e) { if (!a.errAt || g.time - a.errAt > 5) { a.errAt = g.time; console.error('[bot]', u.name, e); } }
  }
}

// ———— 每次都想：加点和买装备 ————
function upkeep(g, u) {
  if (u.skillPts > 0) levelUp(g, u);
  shopping(g, u);
  if (u.alive && u.hp < u.st.maxHp * 0.65 && !u.buffs.has('potion') && !g.inFountain(u)) {
    for (let k = 0; k < 6; k++) if (u.items[k] === 'potion') { useItem(g, u, k); break; }
  }
}

function levelUp(g, u) {
  for (let k = 0; k < 4 && u.skillPts > 0; k++) {
    if (u.skill[3] < 3 && u.level >= 6 + 5 * u.skill[3] && g.levelUp(u, 3)) continue;
    let ok = false;
    for (const ch of u.def.levelOrder) if (g.levelUp(u, 'QWER'.indexOf(ch))) { ok = true; break; }
    if (!ok) break;
  }
}

// 买东西：照着出装顺序（见 core/shop.js 的 autoBuy）。回城或者在泉水里的时候买得勤一些
function shopping(g, u) {
  const a = u.ai;
  if (g.time < (a.buyAt || 0)) return;
  a.buyAt = g.time + (g.inFountain(u) ? 0.2 : 2);
  if (autoBuy(g, u)) return;
  if (g.inFountain(u) && g.time > 60 && u.gold >= 300 && !u.items.includes('potion') && u.items.includes(null)) buyItem(g, u, 'potion');
}

// ———— 局势 ————
// 我方兵线的最前面（孤零零冲太前的那个不算）
function front(g, team) {
  if (g.aiFront && g.aiFront.tick === g.tick) return g.aiFront.v[team];
  const v = [-1e9, -1e9], lists = [[], []];
  for (const m of g.units) if (m.alive && m.kind === 'minion' && !m.removed) lists[m.team].push(m);
  for (const t of [0, 1]) for (const m of lists[t]) {
    let mate = false;
    for (const o of lists[t]) if (o !== m && Math.abs(o.x - m.x) < 800 && Math.abs(o.z - m.z) < 400) { mate = true; break; }
    const p = m.x * sign(t);
    if (mate && p > v[t]) v[t] = p;
  }
  g.aiFront = { tick: g.tick, v };
  return v[team];
}
// 我方最靠外还立着的建筑（换算成推进量）
function homeLine(g, u) {
  for (let k = MAP.turrets.length - 1; k >= 0; k--) if (g.turrets[u.team][k].alive) return g.turrets[u.team][k].x * sign(u.team);
  return g.nexus[u.team].x * sign(u.team);
}
// 我方小兵在敌人塔里顶着的有几个
function tanking(g, tw) {
  let n = 0;
  for (const m of g.units) if (m.alive && m.kind === 'minion' && m.team !== tw.team && dd(m, tw) <= TURRET_RANGE + tw.r) n++;
  return n;
}
function towerOn(g, u, x, z) {
  for (const tw of g.turrets[1 - u.team]) if (tw.alive && Math.hypot(tw.x - x, tw.z - z) <= TURRET_RANGE + tw.r + 20) return tw;
  return null;
}
// 现在是不是站在敌人塔里，而且塔没在打小兵
function towerRisk(g, u) {
  const tw = towerOn(g, u, u.x, u.z);
  return tw && (tw.target === u || !tw.target || tw.target.kind === 'champ') ? tw : null;
}

// 躲开朝自己飞来的弹道和脚底下的致命圈。返回要去的一个点
function dodgeStep(g, u) {
  const a = u.ai;
  let best = null, bs = 0;
  for (const m of g.missiles) {
    if (m.team === u.team || m.kind === 'orbit') continue;
    const rx = u.x - m.x, rz = u.z - m.z, ahead = rx * m.dx + rz * m.dz;
    if (ahead < -40 || ahead > m.speed * 0.8 + 40) continue;
    if (Math.abs(rx * m.dz - rz * m.dx) > m.width + u.r + 15) continue;
    let r = a.react.get(m.uid);
    if (r === undefined) { r = g.time + 0.12 + g.rand() * 0.28 * (1.25 - a.skill); a.react.set(m.uid, r); }
    if (g.time < r) continue;
    const side = rx * -m.dz + rz * m.dx >= 0 ? 1 : -1, k = m.width + u.r + 80;
    const c = clampMap(u.x - m.dz * side * k, u.z + m.dx * side * k);
    const sc = 1 + 1 / (1 + Math.max(0, ahead) / 300);
    if (sc > bs) { bs = sc; best = c; }
  }
  for (const z of g.zones) {
    if (z.team === u.team || z.ally || !(z.danger || z.team === 2) || z.shape.type !== 'circle') continue;
    if (!inZone(z, u) || g.time < z.until - 0.15) continue;
    const dx = u.x - z.x, dz = u.z - z.z, d = Math.hypot(dx, dz) || 1;
    if (d > z.r - u.r - 30) continue;
    const c = clampMap(z.x + (dx / d) * (z.r + u.r + 40), z.z + (dz / d) * (z.r + u.r + 40));
    if (!best) best = c;
  }
  return best;
}

function noisy(g, u, aim) {
  const e = 130 * (1.1 - u.ai.skill);
  return clampMap(aim.x + (g.rand() - 0.5) * e, aim.z + (g.rand() - 0.5) * e);
}

// 挑一个现在值得放的技能放出去。kind 是 'fight'（打人）或 'retreat'（保命）
function castBest(g, u, T, kind) {
  const a = u.ai;
  let best = null, bi = -1;
  for (let i = 0; i < 4; i++) {
    const sp = u.def.spells[i];
    if (!sp || !u.skill[i] || g.time < u.cds[i] + 0.05 || g.time < a.tries[i]) continue;
    if (i === 3 && (kind !== 'fight' || u.level < 6)) continue;
    const h = kind === 'retreat' ? sp.retreat?.(g, u, u.skill[i], T) : sp.ai?.(g, u, u.skill[i], T);
    if (!h || !(h.score > 0)) continue;
    if (h.score + (g.rand() - 0.5) * 0.12 < (i === 3 ? 0.55 : 0.4)) continue;
    if (!best || h.score > best.score) { best = h; bi = i; }
  }
  if (bi < 0) return false;
  const aim = best.aim ? (best.aim.target ? best.aim : noisy(g, u, best.aim)) : {};
  if (!g.cast(u, bi, aim)) { a.tries[bi] = g.time + 0.5; return false; }
  if (best.hold) a.hold = g.time + best.hold;
  return true;
}

function survival(g, u, nearFoes, frac) {
  let f = nearFoes[0];
  for (const c of nearFoes) if (dd(c, u) < dd(f, u)) f = c;
  for (let k = 0; k < 2; k++) {
    const sm = u.sum[k];
    if (sm.id === 'heal' || sm.id === 'barrier') { if (frac < 0.4) g.summoner(u, k); }
    else if (sm.id === 'ghost') { if (frac < 0.5) g.summoner(u, k); }
    else if (sm.id === 'cleanse') { if (u.cc.stun || u.cc.root) g.summoner(u, k); }
    else if (sm.id === 'exhaust') { if (frac < 0.45 && dd(f, u) < 600) g.summoner(u, k, { target: f }); }
    else if (sm.id === 'flash') {
      if (frac < 0.25 && dd(f, u) < 420 && !u.cc.held && !u.cc.root) g.summoner(u, k, { x: u.x - sign(u.team) * 400, z: u.z });
    }
  }
  for (let k = 0; k < 6; k++) {
    const id = u.items[k];
    if (id && ITEMS[id].active && (ITEMS[id].active === 'potion' ? u.hp < u.st.maxHp * 0.6 : frac < 0.4)) useItem(g, u, k);
  }
}

// 趁现在没人挡：全队占优、前面有能推的塔，或者有自家小兵在跟对面小兵打
function worthPushing(g, u) {
  if (u.hp < u.st.maxHp * 0.4) return false;
  if (teamMode(g, u.team) === 'push') return true;
  for (const t of [...g.turrets[1 - u.team], g.nexus[1 - u.team]]) if (t.alive && t.vulnerable && dd(t, u) < 1400 && tanking(g, t) >= 1) return true;
  let mate = false;
  for (const m of g.units) if (m.alive && m.kind === 'minion' && m.team === u.team && dd(m, u) < 1300) { mate = true; break; }
  return mate && g.around(u.x, u.z, 1300, u.team, {}).some((m) => m.kind === 'minion');
}

function nearRelic(g, u) {
  const r = g.relics[u.team];
  return r.alive && dd(r, u) < 1100 && !g.visibleChamps(u.team, r.x, r.z, 700).length;
}

function retreatPoint(g, u, nearFoes) {
  let ax = -sign(u.team), az = -u.z * 0.002;
  for (const f of nearFoes) { const d = dd(f, u) || 1, w = 1.6 * Math.max(0, 1 - d / 900); ax += ((u.x - f.x) / d) * w; az += ((u.z - f.z) / d) * w; }
  const n = Math.hypot(ax, az) || 1;
  return clampMap(u.x + (ax / n) * 500, u.z + (az / n) * 500);
}

function retreat(g, u, foes, nearFoes, frac, lowMana) {
  const a = u.ai;
  if (nearFoes.length) { survival(g, u, nearFoes, frac); castBest(g, u, nearFoes[0], 'retreat'); }
  if (a.hold > g.time || u.buffs.has('yiW')) return;
  if (u.recall) return;
  const safe = foes.length === 0 && g.time - (u.lastChampDamage ?? -99) > 2.5 && g.time - (u.lastDamage ?? -99) > 1.5;
  if (safe) {
    // 没人管了：血还够就先去推线、推塔，不然就回城补给
    // 血太少或者没蓝：回城。血还行但没事可做：也回去补一补
    const need = u.hp < u.st.maxHp * 0.35 || lowMana ? true : u.hp < u.st.maxHp * 0.6 ? !worthPushing(g, u) : false;
    if (need && !g.inFountain(u)) { if (g.startRecall(u)) return; }
    a.mode = 'lane';
    return;
  }
  const [x, z] = retreatPoint(g, u, nearFoes);
  const o = u.order;
  if (!o || o.type !== 'move' || Math.hypot(o.x - x, o.z - z) > 160 || (dd(o, u) < 40 && nearFoes.length)) g.move(u, x, z);
}

function pickTarget(g, u, foes) {
  let best = null, bs = 1e18;
  for (const c of foes) {
    const d = dd(c, u);
    if (d > u.st.range + (u.def.ranged ? 420 : 650)) continue;
    let sc = (c.hp / c.st.maxHp) * 900 + d * 0.35;
    for (const [id, t] of c.dmgBy) { const o = g.byId(id); if (o && o.team === u.team && o !== u && g.time - t < 2) { sc -= 250; break; } }
    if (sc < bs) { bs = sc; best = c; }
  }
  return best;
}

function canFight(g, u, T, nearFoes, nearAllies, frac) {
  const team = teamMode(g, u.team);
  if (team === 'push' && frac > 0.5) return true;
  const thp = T.hp / T.st.maxHp, n = nearFoes.length, an = nearAllies.length;
  if (frac > 0.5 && thp < 0.3 && n <= an + 1) return true;
  if (frac > thp + 0.25 && n <= an + 1) return true;
  if (frac > 0.62 && n <= an) return true;
  if (frac > 0.45 && n <= an - 1) return true;
  if (u.def.role.startsWith('坦克') && frac > 0.7 && n <= an + 1) return true;
  if (frac > 0.4 && g.time - (u.lastChampDamage ?? -99) < 1.2 && n <= an + 2) return true;
  if (team === 'defend' && n > an) return false;
  // 近战的刺客别往人堆里冲：对面人多，除非目标马上就死
  if (!u.def.ranged && !u.def.role.startsWith('坦克') && team !== 'push' && n > an && thp > 0.3) return false;
  return u.def.ranged && T.st.range < 300 && frac > 0.55 && dd(T, u) > 420;
}

// 远程英雄的理想站位：离目标大约一个射程，偏向自己这边，有近身威胁时再多退一点
function stance(g, u, T, nearFoes) {
  const ux = u.x - T.x, uz = u.z - T.z, L = Math.hypot(ux, uz) || 1;
  const threat = nearFoes.some((c) => c !== T && dd(c, u) < 520) || T.st.range < 300, k = threat ? 0.9 : 0.25;
  const ax = ux / L - sign(u.team) * k, az = uz / L - (u.z * 0.0004) * k, n = Math.hypot(ax, az) || 1, D = u.st.range * 0.92 + T.r + u.r;
  return clampMap(T.x + (ax / n) * D, T.z + (az / n) * D);
}

function fightSummoners(g, u, T, nearFoes, nearAllies, frac) {
  for (let k = 0; k < 2; k++) {
    const sm = u.sum[k];
    if (g.time < sm.cd) continue;
    if (sm.id === 'ignite') { if (T.hp < T.st.maxHp * 0.35 && dd(T, u) < 600) g.summoner(u, k, { target: T }); }
    else if (sm.id === 'exhaust') { if (frac < 0.6 && dd(T, u) < 650) g.summoner(u, k, { target: T }); }
    else if (sm.id === 'snowball') {
      const t = u.snow?.target;
      if (t && t.alive) { if (t.hp < t.st.maxHp * 0.6 && frac > 0.5 && nearAllies.length + 1 >= nearFoes.length) g.summoner(u, k); }
      else if (!u.def.ranged && frac > 0.6 && nearAllies.length + 1 >= nearFoes.length) {
        const d = dd(T, u);
        if (d > 700 && d < 1500 && !blocked(g, u, { x: T.x, z: T.z }, 50)) g.summoner(u, k, { x: T.x + (T.vx || 0) * (d / 2400), z: T.z + (T.vz || 0) * (d / 2400) });
      }
    }
  }
}

function fight(g, u, T, nearFoes, nearAllies, frac, dodge) {
  const gap = edgeDist(u, T), tw = towerRisk(g, u);
  fightSummoners(g, u, T, nearFoes, nearAllies, frac);
  if (frac < 0.35) survival(g, u, nearFoes, frac);
  if (castBest(g, u, T, 'fight')) return;
  // 塔在盯我：先出塔，除非目标马上就死
  if (tw && T.hp > T.st.maxHp * 0.22) {
    const d = Math.hypot(u.x - tw.x, u.z - tw.z) || 1, k = TURRET_RANGE + tw.r + u.r + 120;
    g.move(u, tw.x + ((u.x - tw.x) / d) * k, tw.z + ((u.z - tw.z) / d) * k);
    return;
  }
  if (dodge && u.cc.canMove) { g.move(u, dodge[0], dodge[1]); return; }
  if (u.def.ranged) {
    if (gap <= u.st.range && g.time >= u.nextAA - 0.03) { g.attack(u, T); return; }
    if (gap > u.st.range + 60) {
      const d = dd(T, u), k = Math.max(1, d - (u.st.range * 0.9 + T.r));
      g.move(u, u.x + ((T.x - u.x) / d) * k, u.z + ((T.z - u.z) / d) * k);
      return;
    }
    const st = stance(g, u, T, nearFoes);
    if (Math.hypot(st[0] - u.x, st[1] - u.z) > 45) g.move(u, st[0], st[1]);
    else if (u.order) g.stop(u);
  } else g.attack(u, T);
}

// 全队的形势：活着的人多、血也多，就往前压；人少就守塔
function teamMode(g, team) {
  if (g.aiMode && g.aiMode.tick === g.tick) return g.aiMode.v[team];
  const sc = [0, 0];
  for (const c of g.allChamps()) if (c.alive && !c.st.untargetable) sc[c.team] += 0.55 + 0.45 * Math.min(1, (c.hp + shieldOf(c)) / c.st.maxHp);
  const v = [sc[0] - sc[1] >= 1.1 ? 'push' : sc[0] - sc[1] <= -1.1 ? 'defend' : 'even', sc[1] - sc[0] >= 1.1 ? 'push' : sc[1] - sc[0] <= -1.1 ? 'defend' : 'even'];
  g.aiMode = { tick: g.tick, v };
  return v[team];
}

function outOfTower(g, u, tw, pad) {
  const d = Math.hypot(u.x - tw.x, u.z - tw.z) || 1, k = TURRET_RANGE + tw.r + u.r + pad;
  g.move(u, tw.x + ((u.x - tw.x) / d) * k, tw.z + ((u.z - tw.z) / d) * k);
}

function lane(g, u, foes, nearFoes, allies, frac, lowMana, dodge) {
  const s = sign(u.team), P = (x) => x * s, range = u.st.range, ranged = u.def.ranged, hpF = u.hp / u.st.maxHp;
  const aaReady = g.time >= u.nextAA - 0.05;
  if (dodge && u.cc.canMove) { g.move(u, dodge[0], dodge[1]); return; }
  // 站在敌人塔里、塔又没在打小兵：先出去
  const tw = towerRisk(g, u);
  if (tw) { outOfTower(g, u, tw, 130); return; }
  // 没人看着的时候去捡遗物、去坐雪橇
  const r = g.relics[u.team];
  if (r.alive && dd(r, u) < 1700 && (u.hp < u.st.maxHp * 0.85 || (u.st.maxMana > 0 && u.mana < u.st.maxMana * 0.8)) && !nearFoes.some((c) => dd(c, r) < 750)) { g.move(u, r.x, r.z); return; }
  for (const sl of g.sleds) if (sl.alive && !sl.rider && sl.team === u.team && dd(sl, u) < 1600 && !nearFoes.length && u.hp > u.st.maxHp * 0.5) { g.move(u, sl.x, sl.z); return; }

  // 兵线：两边的兵在哪碰上，我就站在后面一点。自己没兵了就看着对面的兵线走
  const myFront = front(g, u.team), eFront = -front(g, 1 - u.team), home = homeLine(g, u);
  const hasM = myFront > -1e8, hasE = eFront > -1e8, mode = teamMode(g, u.team);
  let eMinions = [], zc = 0, zn = 0;
  for (const m of g.around(u.x, u.z, 1500, u.team, { noPets: true })) if (m.kind === 'minion') { eMinions.push(m); zc += m.z; zn++; }
  // 前线：自家兵在往前推就跟着它；两边的兵快碰上了就站到碰头的地方后面；只有对面的兵就守到自家塔前
  let line = !hasM ? (hasE ? Math.max(eFront, home) : home) : hasE && Math.abs(myFront - eFront) < 1500 ? (myFront + eFront) / 2 : myFront;
  if (mode === 'defend') line = Math.min(line, home + 80);
  // 自家的兵死光了、下一波还在路上：原地等着（别往回跑），但别站在敌人塔里，也别一个人去扛对面的兵
  let cap = P(g.nexus[1 - u.team].x) - 260;
  for (const t of g.turrets[1 - u.team]) if (t.alive && tanking(g, t) === 0) cap = Math.min(cap, P(t.x) - TURRET_RANGE - t.r - u.r - 50);
  if (P(u.x) > line && P(u.x) <= cap && hpF > 0.4 && (mode === 'push' || !nearFoes.length) && (hasM && myFront > eFront - 600 || !eMinions.some((m) => dd(m, u) < 650))) line = P(u.x);
  const bold = mode === 'push' && hpF > 0.45;
  let limit = line - (bold ? (ranged ? 210 : 120) : ranged ? 330 : 240);
  let allyFront = -1e9;
  for (const c of allies) if (c.ai?.mode !== 'retreat' && c.hp > c.st.maxHp * 0.3) allyFront = Math.max(allyFront, P(c.x));
  if (!bold && nearFoes.length && allyFront > -1e8) limit = Math.min(limit, allyFront + 60);
  // 对面的塔还立着、又没有自家小兵在里面顶着：别进塔的射程
  for (const t of g.turrets[1 - u.team]) if (t.alive && tanking(g, t) === 0) limit = Math.min(limit, P(t.x) - TURRET_RANGE - t.r - u.r - 40);
  limit = Math.max(home - 1500, Math.min(limit, P(g.nexus[1 - u.team].x) - 260));
  const stand = clampMap(s * (limit + (u.slot % 2 ? 150 : 0)), (zn ? (zc / zn) * 0.7 : 0) + (u.slot - 2) * 150);

  // 海克斯巨兽：队友在旁边、对面没人，就去打它
  const b = g.boss;
  if (b && b.alive && nearFoes.length === 0 && allies.length >= 1 && (ranged ? edgeDist(u, b) <= range + 260 : dd(b, u) < 700)) { g.attack(u, b); return; }

  // 手闲着的时候，按顺序找东西打：能推的塔 → 一击能补的小兵 → 跟着自家小兵一起清兵
  if (aaReady) {
    const turrets = [...g.turrets[1 - u.team], g.nexus[1 - u.team]];
    for (const t of turrets) {
      if (!t.alive || !t.vulnerable || edgeDist(u, t) > range + 20 || hpF < 0.4) continue;
      if (tanking(g, t) >= 1 && !nearFoes.some((c) => dd(c, t) < 600) && P(u.x) >= P(t.x) - TURRET_RANGE + 60) { g.attack(u, t); return; }
    }
    if (hpF > 0.3) {
      let kill = null, kh = 1e18, near = null, nd = 1e18;
      const aa = u.st.ad * (1 + u.st.crit * (u.st.critDmg - 1)) * 0.92;
      for (const m of eMinions) {
        const e = edgeDist(u, m);
        if (e > range + 20) continue;
        const need = m.hp / Math.max(0.25, mitigation(m.st.armor));
        if (need <= aa && m.hp < kh) { kh = m.hp; kill = m; }
        if (e < nd) { nd = e; near = m; }
      }
      const myTower = g.turrets[u.team].some((t) => t.alive && dd(t, u) < 800);
      const supported = (m) => myTower || (bold && hpF > 0.4) || g.units.some((o) => o.alive && o.kind === 'minion' && o.team === u.team && dd(o, m) < 600);
      if (kill) { g.attack(u, kill); return; }
      if (near && hpF > 0.45 && supported(near)) { g.attack(u, near); return; }
    }
    // 够得着的敌方英雄：顺手点几下
    if (ranged) {
      const h = foes.find((c) => edgeDist(u, c) <= range + 10 && hpF > c.hp / c.st.maxHp - 0.15 && (myFront >= eFront - 300 || allies.length > 0));
      if (h) { g.attack(u, h); return; }
    }
  }
  // 近战英雄身边贴着敌人英雄、又不敢打：先拉开
  const close = nearFoes.length ? nearFoes.reduce((p, c) => (dd(c, u) < dd(p, u) ? c : p)) : null;
  if (close && dd(close, u) < 380 && ranged && !bold) {
    const d = dd(close, u), k = 420 - d;
    g.move(u, u.x + ((u.x - close.x) / d) * k, u.z + ((u.z - close.z) / d) * k);
    return;
  }

  const o = u.order;
  if (Math.hypot(stand[0] - u.x, stand[1] - u.z) > 70) { if (!o || o.type !== 'move' || Math.hypot(o.x - stand[0], o.z - stand[1]) > 60) g.move(u, stand[0], stand[1]); }
  else if (o && o.type === 'move' && dd(o, u) < 30) g.stop(u);
}

function think(g, u) {
  const a = u.ai;
  upkeep(g, u);
  if (u.buffs.has('sled')) return;
  if (u.recall) { if (!g.allChamps().some((c) => c.team !== u.team && c.alive && dd(c, u) < 900 && g.isVisible(c, u.team))) return; a.mode = 'lane'; }
  if (a.hold > g.time) return;
  if (u.cast && u.cast.type === 'spell' && u.cast.total >= 0.9) return;

  const foes = [], allies = [];
  for (const c of g.allChamps()) {
    if (!c.alive || c === u || c.st.untargetable) continue;
    const d = dd(c, u);
    if (c.team === u.team) { if (d < 1300) allies.push(c); }
    else if (d < 1500 && g.isVisible(c, u.team)) foes.push(c);
  }
  const frac = Math.min(1, (u.hp + shieldOf(u) * 0.7) / u.st.maxHp);
  const nearFoes = foes.filter((c) => dd(c, u) < 850), nearAllies = allies.filter((c) => dd(c, u) < 950);
  const lowMana = u.st.maxMana > 0 && u.mana < u.st.maxMana * 0.12;

  // 开局在泉水里：买完东西、血和蓝回满再出门
  if (u.home) {
    if (g.time < 3 || u.hp < u.st.maxHp * 0.97 || (u.st.maxMana > 0 && u.mana < u.st.maxMana * 0.95)) { a.mode = 'lane'; return; }
    a.mode = 'lane';
  } else if (a.mode === 'retreat') { if (frac > 0.6 && nearFoes.length === 0) a.mode = 'lane'; }
  else if ((frac < 0.25 && nearFoes.length > 0) || (frac < 0.4 && nearFoes.length > nearAllies.length + 2) || frac < 0.15 || (lowMana && frac < 0.4 && nearFoes.length > 0)) { a.mode = 'retreat'; a.since = g.time; }
  // 血只剩一半、眼下又没在打：回去补一补，别半死不活地耗在线上
  else if (frac < 0.52 && nearFoes.length === 0 && g.time - (u.lastChampDamage ?? -99) > 3 && !u.buffs.has('potion') && g.time > 40 && !nearRelic(g, u)) { a.mode = 'retreat'; a.since = g.time; }

  if (a.mode === 'retreat') { retreat(g, u, foes, nearFoes, frac, lowMana); return; }
  const dodge = u.cc.canMove ? dodgeStep(g, u) : null;
  // 全队占优、自家小兵顶着塔：先敲塔，别去追人
  if (teamMode(g, u.team) === 'push' && u.hp > u.st.maxHp * 0.5 && g.time >= u.nextAA - 0.05) {
    const t = [...g.turrets[1 - u.team], g.nexus[1 - u.team]].find((x) => x.alive && x.vulnerable && edgeDist(u, x) <= u.st.range + 20 && tanking(g, x) >= 1);
    if (t && !nearFoes.some((c) => dd(c, u) < 330)) { g.attack(u, t); return; }
  }
  const T = pickTarget(g, u, foes);
  if (T && canFight(g, u, T, nearFoes, nearAllies, frac)) { fight(g, u, T, nearFoes, nearAllies, frac, dodge); return; }
  lane(g, u, foes, nearFoes, allies, frac, lowMana, dodge);
}
