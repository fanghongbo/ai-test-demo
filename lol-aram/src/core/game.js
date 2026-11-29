// 一局游戏：单位表、指令、视野、泉水、回城、兵线、海克斯事件，以及每一步（1/30 秒）的更新顺序。
// 这个文件不依赖浏览器和 three.js，所以可以在 node 里让机器人对跑
import { TICK, MAP, TIMING, ECON, SIGHT, ownX } from './const.js';
import { mulberry32 } from './mathx.js';
import { recalc } from './statscalc.js';
import { addBuff, updateBuffs, updateCC, interruptAction, cancelRecall, stopAction, consumeSpellShield, applyCC, removeBuff } from './buffs.js';
import { dealDamage, heal, addShield, ownerChamp, addGold } from './combat.js';
import { tryAttack, startCast, updateCasts, openRecast, edgeDist } from './attacks.js';
import { fireMissile, addZone, addWall, addTrap, updateMissiles, updateZones, updateWalls, updateTraps, updateDashes } from './effects.js';
import { updateMovement, steerDir } from './movement.js';
import { clampMap, dist, segDist, angleDiff } from './geom.js';
import { CHAMPS } from './champions/index.js';
import { makeTurret, makeNexus, updateStructures } from './structures.js';
import { spawnWave, driveMinion, drivePet } from './minions.js';
import { updateAI } from './ai.js';
import { HEXTECH, pickEvent, bossDown as bossKilled, sledJump } from './events.js';
import { castSummoner } from './summoners.js';
import { buyItem, sellItem, useItem } from './shop.js';
import { fireHooks } from './hooks.js';

export const KEYS = 'QWER';

export class Game {
  constructor(o = {}) {
    this.seed = o.seed ?? 1;
    this.rand = mulberry32(this.seed);
    this.time = 0; this.tick = 0;
    this.units = []; this.unitById = new Map(); this.nextId = 1; this.grave = [];
    this.missiles = []; this.zones = []; this.walls = []; this.traps = []; this.events = [];
    this.champs = [[], []];
    this.turrets = [[], []]; this.nexus = [null, null];
    this.solid = []; this.obstacles = [];
    this.kills = [0, 0]; this.towers = [0, 0]; this.firstBlood = false;
    this.waveNo = 0; this.nextWave = TIMING.waveFirst;
    this.relics = [0, 1].map((team) => ({ team, x: ownX(team, MAP.relic.x), z: MAP.relic.z, alive: false, at: MAP.relic.first }));
    this.eventIdx = 0; this.event = null; this.lastEventId = null;
    this.boss = null; this.sleds = [];
    this.over = null; this.sudden = false;
    this.player = o.player ?? -1;
    for (const team of [0, 1]) {
      makeNexus(this, team);
      for (let tier = 0; tier < MAP.turrets.length; tier++) makeTurret(this, team, tier);
    }
    (o.champs || []).forEach((id, i) => this.addChamp(id, i < 5 ? 0 : 1, i % 5, i === this.player, o.sums ? o.sums[i] : null));
    this.updateVision();
  }

  emit(e) { this.events.push(e); }
  drain() { const e = this.events; this.events = []; return e; }
  byId(id) { return this.unitById.get(id); }

  addUnit(f) {
    const u = {
      st: {}, cc: {}, buffs: new Map(), dmgBy: new Map(), items: null, level: 1, xp: 0, hp: 0, mana: 0, alive: true,
      vx: 0, vz: 0, moving: false, order: null, move: null, cast: null, dash: null, attack: {}, nextAA: 0, shieldBlockUntil: -1,
      sight: 0, static: false, block: false, ranged: false, windup: 0.3, aaSpeed: 2200, facing: 0, ...f,
    };
    u.id = this.nextId++;
    if (u.base) {
      recalc(u); updateCC(u);
      if (f.hp === undefined) { u.hp = u.st.maxHp; u.mana = u.st.maxMana; }      // 没特别说明的，生下来就是满血满蓝
    }
    this.units.push(u);
    this.unitById.set(u.id, u);
    return u;
  }

  removeUnit(u) {
    if (u.removed) return;
    u.removed = true;
    this.grave.push(u);
  }

  flush() {
    for (const u of this.grave) {
      const i = this.units.indexOf(u);
      if (i >= 0) this.units.splice(i, 1);
      this.unitById.delete(u.id);
    }
    this.grave.length = 0;
  }

  addChamp(id, team, slot, isPlayer = false, sums) {
    const def = CHAMPS[id], s = def.stats;
    const u = this.addUnit({
      kind: 'champ', def, team, slot, name: def.name, isPlayer,
      x: ownX(team, MAP.spawn.x) + (team ? -1 : 1) * (slot % 2 ? 40 : -40), z: (slot - 2) * 120,
      r: def.r || 65, facing: team ? Math.PI : 0,
      level: 1, xp: 0, skillPts: 1, skill: [0, 0, 0, 0],
      base: { hp: s.hp, hpL: s.hpL, mana: s.mana || 0, manaL: s.manaL || 0, ad: s.ad, adL: s.adL, armor: s.armor, armorL: s.armorL, mr: s.mr, mrL: s.mrL, as: s.as, asL: s.asL, ms: s.ms, range: s.range, hp5: s.hp5, mp5: s.mp5 || 0 },
      items: [null, null, null, null, null, null], stacks: {},
      cds: [0, 0, 0, 0], itemCd: {},
      sum: [0, 1].map((i) => ({ id: sums?.[i] || def.summoners?.[i] || 'flash', cd: 0 })),
      gold: ECON.startGold, earned: 0, goldAcc: 0, kills: 0, deaths: 0, assists: 0, cs: 0, streak: 0, multiKill: 0, dmgToChamp: 0, spellsCast: 0,
      ranged: s.range > 300, aaSpeed: def.aaSpeed || 2200, windup: def.windup ?? 0.3,
      sight: SIGHT.champ, recall: null, recast: null, respawnAt: 0, home: true,
      ai: isPlayer ? null : { next: this.rand() * 0.15, mode: 'lane', tries: [0, 0, 0, 0], react: new Map(), skill: 0.6 + this.rand() * 0.35, hold: 0 },
    });
    recalc(u);
    updateCC(u);
    u.hp = u.st.maxHp; u.mana = u.st.maxMana;
    u.vis = [team === 0, team === 1];
    this.innate(u);
    this.champs[team].push(u);
    this.emit({ type: 'spawn', t: this.time, unit: u.id, kind: 'champ', champ: id, team, slot });
    return u;
  }

  // 英雄与生俱来的属性修正（比如亚索的暴击），死了复活后还在
  innate(u) {
    if (u.def.innate) { this.buff(u, { id: 'innate', dur: 1e9, src: u, mods: u.def.innate }); recalc(u); updateCC(u); }
  }

  // ---- 伤害 / 控制 / 效果的简写 ---------------------------------------------------
  dmg(src, t, amount, type, o) { return dealDamage(this, src, t, amount, type, o); }
  heal(src, t, amount, raw = false) { return heal(this, src, t, amount, raw); }
  shield(t, amount, dur, o) { addShield(this, t, amount, dur, o); }
  buff(u, spec) { return addBuff(this, u, spec); }
  removeBuff(u, id, expire = true) { removeBuff(this, u, id, expire); }
  cc(t, kind, dur, src, o) { return applyCC(this, t, kind, dur, src, o); }
  stun(t, dur, src, o) { return applyCC(this, t, 'stun', dur, src, o); }
  root(t, dur, src, o) { return applyCC(this, t, 'root', dur, src, o); }
  air(t, dur, src, o) { return applyCC(this, t, 'air', dur, src, o); }
  silence(t, dur, src, o) { return applyCC(this, t, 'silence', dur, src, o); }
  blind(t, dur, src, o) { return applyCC(this, t, 'blind', dur, src, o); }
  slow(t, pct, dur, src, id) { return applyCC(this, t, 'slow', dur, src, { pct, id: id || 'slow_' + (src ? src.id : 0) }); }
  grievous(t, dur, src) { this.buff(t, { id: 'grievous_' + src.id, src, dur, mods: { healAmp: -0.4 } }); }
  blockSpell(u) { consumeSpellShield(this, u); }
  missile(spec) { return fireMissile(this, spec); }
  zone(spec) { return addZone(this, spec); }
  wall(spec) { return addWall(this, spec); }
  trap(spec) { return addTrap(this, spec); }
  endZone(z) {
    const i = this.zones.indexOf(z);
    if (i < 0) return;
    this.zones.splice(i, 1);
    if (z.onExpire) z.onExpire(z);
    this.emit({ type: 'zoneEnd', t: this.time, id: z.uid });
  }

  knockback(t, dx, dz, len, speed, src) {
    const n = Math.hypot(dx, dz) || 1, dur = len / speed;
    this.air(t, dur + 0.05, src, { id: 'air_kb' });
    this.dashTo(t, t.x + (dx / n) * len, t.z + (dz / n) * len, { speed, ghost: true, unstoppable: true, kind: 'knockback' });
  }
  pull(t, x, z, speed, src) {
    const d = Math.hypot(x - t.x, z - t.z);
    if (d < 1) return;
    this.air(t, d / speed + 0.05, src, { id: 'air_pull' });
    this.dashTo(t, x, z, { speed, ghost: true, unstoppable: true, kind: 'pull' });
  }
  dashTo(u, x, z, o = {}) {
    const [tx, tz] = clampMap(x, z);
    const dx = tx - u.x, dz = tz - u.z, L = Math.hypot(dx, dz);
    u.cast = null; u.move = null;
    cancelRecall(this, u);
    if (L < 1) { if (o.onEnd) o.onEnd(u, this); return; }
    const speed = o.speed || 1200;
    u.dash = { ...o, dx: dx / L, dz: dz / L, speed, left: Math.min(L, o.dur ? speed * o.dur : L), tx, tz };
    this.emit({ type: 'dash', t: this.time, unit: u.id, x0: u.x, z0: u.z, x: tx, z: tz, speed, kind: o.kind || 'dash', dur: u.dash.left / speed });
  }
  blink(u, x, z) {
    const [tx, tz] = clampMap(x, z);
    this.pushOut(tx, tz, u.r, (o) => o !== u);
    u.x = tx; u.z = tz; u.move = null; u.dash = null;
    this.emit({ type: 'blink', t: this.time, unit: u.id, x: tx, z: tz });
  }
  pushOut(x, z, r, skip) {
    for (let k = 0; k < 3; k++) {
      let moved = false;
      for (const o of this.obstacles) {
        if (skip && skip(o)) continue;
        const dx = x - o.x, dz = z - o.z, min = o.r + r, d = Math.hypot(dx, dz);
        if (d >= min) continue;
        const f = d > 1e-3 ? (min - d) / d : 1;
        x += dx * f; z += dz * f; moved = true;
      }
      if (!moved) break;
    }
    return [x, z];
  }

  // ---- 查询 -------------------------------------------------------------------------
  attackable(u, t) {
    if (!t || !t.alive || !t.st || t.st.untargetable || t.team === u.team || t.kind === 'sled') return false;
    if (t.kind === 'turret' || t.kind === 'nexus') return !!t.vulnerable;
    if (t.kind === 'champ' && !this.isVisible(t, u.team)) return false;
    return true;
  }
  inFountain(u) { return Math.hypot(u.x - ownX(u.team, MAP.fountain.x), u.z) <= MAP.fountain.r; }
  nearEnemyFountain(u, pad = 0) { return Math.hypot(u.x - ownX(1 - u.team, MAP.fountain.x), u.z) <= MAP.fountain.r + pad; }

  // 以 (x, z) 为圆心的敌方单位。默认不含防御塔；champsOnly 只要英雄；structures 连能打的建筑一起要
  around(x, z, r, team, o = {}) {
    const out = [];
    for (const t of this.units) {
      if (!t.alive || t.team === team || !t.st || t.st.untargetable || t.kind === 'sled') continue;
      if (t.kind === 'turret' || t.kind === 'nexus') { if (!o.structures || !t.vulnerable) continue; }
      if (o.champsOnly && t.kind !== 'champ') continue;
      if (o.noPets && t.kind === 'pet') continue;
      if (Math.hypot(t.x - x, t.z - z) > r + (o.edge ? t.r : 0)) continue;
      out.push(t);
    }
    return out;
  }
  enemiesAround(u, x, z, r, what) {
    return this.around(x, z, r, u.team, what === 'champ' ? { champsOnly: true } : what === 'all' ? { structures: true } : {});
  }
  alliesAround(x, z, r, team, o = {}) {
    const out = [];
    for (const t of this.units) {
      if (!t.alive || t.team !== team || !t.st || t.st.untargetable) continue;
      if ((t.kind === 'turret' || t.kind === 'nexus') && !o.structures) continue;
      if (o.champsOnly && t.kind !== 'champ') continue;
      if (Math.hypot(t.x - x, t.z - z) > r + (o.edge ? t.r : 0)) continue;
      out.push(t);
    }
    return out;
  }
  // 从 (x0, z0) 朝 (x1, z1) 的一条线上的敌方单位，按离起点的远近排好
  line(x0, z0, x1, z1, width, team, o = {}) {
    const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz) || 1, out = [];
    for (const t of this.units) {
      if (!t.alive || t.team === team || !t.st || t.st.untargetable || t.kind === 'sled') continue;
      if ((t.kind === 'turret' || t.kind === 'nexus') && (!o.structures || !t.vulnerable)) continue;
      if (o.champsOnly && t.kind !== 'champ') continue;
      if (segDist(t.x, t.z, x0, z0, x1, z1) > width + t.r) continue;
      out.push(t);
    }
    out.sort((a, b) => (a.x - x0) * dx + (a.z - z0) * dz - ((b.x - x0) * dx + (b.z - z0) * dz));
    return out;
  }
  // 以 (x, z) 为顶点、朝 (dx, dz) 方向的扇形里的敌方单位
  cone(x, z, dx, dz, range, angle, team, o = {}) {
    const a0 = Math.atan2(dz, dx), out = [];
    for (const t of this.units) {
      if (!t.alive || t.team === team || !t.st || t.st.untargetable || t.kind === 'sled') continue;
      if ((t.kind === 'turret' || t.kind === 'nexus') && (!o.structures || !t.vulnerable)) continue;
      if (o.champsOnly && t.kind !== 'champ') continue;
      const d = Math.hypot(t.x - x, t.z - z);
      if (d > range + t.r) continue;
      if (Math.abs(angleDiff(Math.atan2(t.z - z, t.x - x), a0)) > angle) continue;
      out.push(t);
    }
    return out;
  }
  // 普攻 / 走打时挑的目标：先英雄（血最少的），再小兵和召唤物，再建筑和巨兽
  acquire(u, range) {
    let champ = null, champScore = 1e18, min = null, minD = 1e18, big = null, bigD = 1e18;
    for (const t of this.units) {
      if (!this.attackable(u, t)) continue;
      const d = edgeDist(u, t);
      if (d > range) continue;
      if (t.kind === 'champ') { const s = (t.hp / t.st.maxHp) * 2000 + d * 0.2; if (s < champScore) { champScore = s; champ = t; } }
      else if (t.kind === 'minion' || t.kind === 'pet') { if (d < minD) { minD = d; min = t; } }
      else if (d < bigD) { bigD = d; big = t; }
    }
    return champ || min || big;
  }
  isVisible(t, team) { return t.team === team || (t.vis ? t.vis[team] : true); }
  visibleChamps(team, x, z, r) {
    return this.champs[1 - team].filter((c) => c.alive && !c.st.untargetable && this.isVisible(c, team) && Math.hypot(c.x - x, c.z - z) <= r);
  }
  updateVision() {
    const seers = [[], []];
    for (const u of this.units) if (u.alive && u.sight > 0) seers[u.team].push(u);
    for (const m of this.missiles) if (m.reveal) seers[m.team].push({ x: m.x, z: m.z, sight: m.reveal });
    for (const z of this.zones) if (z.reveal) seers[z.team].push({ x: z.x, z: z.z, sight: z.reveal });
    for (const u of this.units) {
      if (u.static || !u.st) continue;
      u.vis = [u.team === 0, u.team === 1];
      for (const team of [0, 1]) {
        if (team === u.team) continue;
        for (const s of seers[team]) {
          if (dist2(u, s) <= s.sight * s.sight) { u.vis[team] = true; break; }
        }
      }
    }
    this.seers = seers;
  }
  pointVisible(team, x, z) {
    for (const s of this.seers[team]) if ((s.x - x) ** 2 + (s.z - z) ** 2 <= s.sight * s.sight) return true;
    return false;
  }

  // ---- 指令 -------------------------------------------------------------------------
  move(u, x, z) {
    if (!u.alive) return;
    cancelRecall(this, u);
    if (u.buffs.has('sled')) sledJump(this, u);
    this.breakStill(u);
    [x, z] = clampMap(x, z);
    [x, z] = this.pushOut(x, z, u.r + 14, (o) => o === u);
    u.order = { type: 'move', x, z };
  }
  attack(u, t) {
    if (!u.alive || !this.attackable(u, t)) return false;
    cancelRecall(this, u);
    if (u.buffs.has('sled')) sledJump(this, u);
    this.breakStill(u);
    u.order = { type: 'attack', target: t };
    return true;
  }
  attackMove(u, x, z) {
    if (!u.alive) return;
    cancelRecall(this, u);
    if (u.buffs.has('sled')) sledJump(this, u);
    this.breakStill(u);
    [x, z] = clampMap(x, z);
    [x, z] = this.pushOut(x, z, u.r + 14, (o) => o === u);
    u.order = { type: 'amove', x, z };
  }
  stop(u) {
    if (!u.alive) return;
    stopAction(this, u);
    if (u.buffs.has('sled')) sledJump(this, u);
    u.move = null; u.nextAA = Math.max(u.nextAA, this.time + 0.15);
  }
  cast(u, key, aim = {}) { return startCast(this, u, key, aim); }
  allChamps() { return [...this.champs[0], ...this.champs[1]]; }
  breakStill(u) { for (const [id, bf] of u.buffs) if (bf.still) removeBuff(this, u, id); }
  recast(u, i, dur, data, aim) { openRecast(this, u, i, dur, data, aim); }
  summoner(u, slot, aim = {}) { return castSummoner(this, u, slot, aim); }
  buy(u, id) { return buyItem(this, u, id); }
  sell(u, slot) { return sellItem(this, u, slot); }
  use(u, slot, aim = {}) { return useItem(this, u, slot, aim); }
  levelUp(u, i) {
    const sp = u.def.spells[i];
    if (u.skillPts <= 0 || u.skill[i] >= sp.maxRank) return false;
    const cap = i < 3 ? Math.ceil(u.level / 2) : 6 + 5 * u.skill[i];
    if (i < 3 ? u.skill[i] >= cap : u.level < cap) return false;
    u.skillPts--; u.skill[i]++;
    this.emit({ type: 'skillUp', t: this.time, unit: u.id, key: i, rank: u.skill[i] });
    return true;
  }
  canLevelUp(u, i) {
    const sp = u.def.spells[i];
    if (u.skillPts <= 0 || u.skill[i] >= sp.maxRank) return false;
    return i < 3 ? u.skill[i] < Math.ceil(u.level / 2) : u.level >= 6 + 5 * u.skill[i];
  }
  startRecall(u) {
    if (!u.alive || u.recall || u.cast || u.dash || !u.cc.canMove || u.st.noRecall || this.inFountain(u)) return false;
    u.order = null; u.move = null;
    interruptAction(this, u);
    u.recall = { until: this.time + ECON.recall };
    this.buff(u, { id: 'recall', dur: ECON.recall, channel: true, src: u, mods: { noMove: true, noAttack: true, noCast: true } });
    this.emit({ type: 'recallStart', t: this.time, unit: u.id, dur: ECON.recall });
    return true;
  }

  drive() {
    for (const u of this.units) {
      if (!u.alive || u.static || u.dash) continue;
      if (u.kind === 'champ') driveChamp(this, u);
      else if (u.kind === 'minion') driveMinion(this, u, TICK);
      else if (u.kind === 'pet') drivePet(this, u, TICK);
    }
  }

  timers(dt) {
    for (const team of [0, 1]) for (const c of this.champs[team]) {
      c.goldAcc += dt * ECON.goldPerSec;
      if (c.goldAcc >= 5) { c.goldAcc -= 5; addGold(this, c, 5, 'passive'); }
    }
    if (this.time >= this.nextWave) {
      this.nextWave += TIMING.waveInterval;
      spawnWave(this, 0); spawnWave(this, 1);
      this.waveNo++;
    }
    for (const r of this.relics) if (!r.alive && this.time >= r.at) { r.alive = true; this.emit({ type: 'relicUp', t: this.time, team: r.team }); }
    if (this.event && this.time >= this.event.until) { this.endHextech(); return; }
    if (!this.event && this.eventIdx < TIMING.eventTimes.length && this.time >= TIMING.eventTimes[this.eventIdx]) this.startHextech();
    if (!this.sudden && this.time >= TIMING.suddenDeath) {
      this.sudden = true;
      this.emit({ type: 'announce', t: this.time, kind: 'sudden', text: '决战时刻：小兵变强了' });
    }
    if (this.time >= 2700 && !this.over) {
      this.over = { winner: this.kills[0] === this.kills[1] ? (this.towers[0] === this.towers[1] ? 0 : this.towers[0] > this.towers[1] ? 0 : 1) : this.kills[0] > this.kills[1] ? 0 : 1, time: this.time, timeout: true };
      this.emit({ type: 'gameover', t: this.time, winner: this.over.winner, timeout: true });
    }
  }

  /** 海克斯事件开始。forceId 指定来哪一个（检查的时候用），不指定就随机抽一个和上一次不一样的 */
  startHextech(forceId) {
    const def = forceId ? HEXTECH.find((e) => e.id === forceId) : pickEvent(this);
    this.eventIdx++;
    this.lastEventId = def.id;
    this.event = { def, until: this.time + def.dur };
    if (def.start) def.start(this);
    this.emit({ type: 'hextech', t: this.time, id: def.id, name: def.name, desc: def.desc, dur: def.dur });
  }
  endHextech() {
    const e = this.event;
    if (!e) return;
    this.event = null;
    if (e.def.end) e.def.end(this);
    this.emit({ type: 'hextechEnd', t: this.time, id: e.def.id });
  }

  turretDown(u, killer) {
    u.alive = false; u.hp = 0; u.block = false; u.cast = null; u.target = null; u.move = null;
    const credit = ownerChamp(this, killer), enemy = 1 - u.team;
    if (credit && credit.team === enemy) addGold(this, credit, ECON.turretKiller, 'turret');
    for (const c of this.champs[enemy]) addGold(this, c, ECON.turretTeam, 'turret');
    const inner = this.turrets[u.team][u.tier - 1];
    if (inner) inner.vulnerable = true;
    else this.nexus[u.team].vulnerable = true;
    this.towers[enemy]++;
    for (const c of this.champs[enemy]) fireHooks(this, c, 'onTower', u);
    this.emit({ type: 'turretDown', t: this.time, unit: u.id, team: u.team, tier: u.tier, by: credit ? credit.id : null, name: u.name });
  }
  bossDown(u, killer) { bossKilled(this, u, killer); }
  nexusDown(u, killer) {
    u.alive = false; u.hp = 0; u.block = false;
    if (this.over) return;
    const credit = ownerChamp(this, killer);
    this.over = { winner: 1 - u.team, time: this.time, by: credit ? credit.id : null };
    this.emit({ type: 'gameover', t: this.time, winner: this.over.winner });
  }

  champTick(dt) {
    for (const team of [0, 1]) for (const c of this.champs[team]) {
      if (!c.alive) { if (this.time >= c.respawnAt) this.respawn(c); continue; }
      if (c.st.hp5 > 0 && c.hp < c.st.maxHp) c.hp = Math.min(c.st.maxHp, c.hp + (c.st.hp5 / 5) * dt);
      if (c.st.maxMana > 0 && c.st.mp5 > 0 && c.mana < c.st.maxMana) c.mana = Math.min(c.st.maxMana, c.mana + (c.st.mp5 / 5) * dt);
      const home = this.inFountain(c);
      if (home) {
        c.hp = Math.min(c.st.maxHp, c.hp + c.st.maxHp * 0.15 * dt);
        c.mana = Math.min(c.st.maxMana, c.mana + c.st.maxMana * 0.15 * dt);
        if (!c.home) { c.home = true; this.emit({ type: 'home', t: this.time, unit: c.id, on: true }); }
      } else {
        if (c.home) {
          c.home = false;
          this.emit({ type: 'home', t: this.time, unit: c.id, on: false });
          this.buff(c, {
            id: 'homeguard', dur: ECON.homeguard, src: c, mods: { msMult: 1 + ECON.homeguardMs },
            onDamaged(v, gg, info) { if (info.src && info.src.kind === 'champ') gg.removeBuff(v, 'homeguard'); },
            onDeal(v, gg, t, info) { if (t.kind === 'champ' && (info.basic || info.spell)) gg.removeBuff(v, 'homeguard'); },
          });
        }
        if (this.nearEnemyFountain(c, -40)) {
          c.hp -= 1000 * dt;
          c.lastDamage = this.time;
          if (c.hp <= 0) { c.hp = 0; dealDamage(this, null, c, 1, 'true', { toUntargetable: true, proc: true }); }
        }
      }
      if (c.recall) {
        // 先判“读没读完”：读完的那一下增益刚好到期，先判“被中断”的话就永远回不去
        if (this.time >= c.recall.until) {
          [c.x, c.z] = this.pushOut(ownX(c.team, MAP.spawn.x), (c.slot - 2) * 120, c.r, (o) => o === c);
          c.recall = null; c.move = null; c.vx = c.vz = 0;
          removeBuff(this, c, 'recall', false);
          this.emit({ type: 'recallEnd', t: this.time, unit: c.id, done: true });
        } else if (!c.buffs.has('recall')) cancelRecall(this, c);
      }
      for (const r of this.relics) {
        if (!r.alive || r.team !== team || Math.hypot(r.x - c.x, r.z - c.z) > 170 + c.r) continue;
        r.alive = false; r.at = this.time + MAP.relic.respawn;
        this.heal(c, c, ECON.relicHp(c.level), true);
        c.mana = Math.min(c.st.maxMana, c.mana + ECON.relicMana(c.level));
        this.emit({ type: 'relic', t: this.time, team, unit: c.id });
      }
      fireHooks(this, c, 'onUpdate', dt);
    }
  }

  respawn(c) {
    c.alive = true;
    [c.x, c.z] = this.pushOut(ownX(c.team, MAP.spawn.x) + (c.team ? -1 : 1) * (this.rand() * 120 - 60), (c.slot - 2) * 120, c.r, (o) => o === c);
    c.hp = c.st.maxHp; c.mana = c.st.maxMana;
    c.order = null; c.move = null; c.cast = null; c.dash = null; c.vx = c.vz = 0;
    c.recast = null; c.attack.target = null; c.dmgBy.clear();
    c.lastDamage = c.lastChampDamage = c.lastChampHit = c.lastAAByTime = -99;
    c.home = true; c.nextAA = this.time + 0.3;
    this.innate(c);
    this.emit({ type: 'respawn', t: this.time, unit: c.id });
  }

  update(dt = TICK) {
    if (this.over) return;
    this.grave.length = 0;
    this.time += dt; this.tick++;
    this.timers(dt);
    updateBuffs(this, dt);
    // 属性或身上的增益变过的，重算一遍；控制状态也跟着增益走
    for (const u of this.units) if (u.base && (u.dirty || u.buffVer !== u.ccVer)) { recalc(u); updateCC(u); u.ccVer = u.buffVer || 0; }
    if (this.tick % 3 === 0) this.updateVision();
    const solid = (this.solid = []), obs = (this.obstacles = []);
    for (const u of this.units) {
      if (!u.alive) continue;
      if (u.static) { if (u.block) obs.push(u); }
      else if (!u.st.ghost && u.st) solid.push(u);
    }
    updateAI(this, dt);
    this.drive();
    updateCasts(this, dt);
    updateDashes(this, dt);
    updateMovement(this, dt);
    updateMissiles(this, dt);
    updateZones(this, dt);
    updateWalls(this);
    updateTraps(this);
    updateStructures(this, dt);
    this.champTick(dt);
    if (this.event && this.event.def.update) this.event.def.update(this, dt);
    this.flush();
  }
}

function driveChamp(g, u) {
  if (u.cast || u.recall || u.dash) { u.move = null; return; }
  const o = u.order;
  if (!o) { u.move = null; idleAcquire(g, u); return; }
  if (o.type === 'move') {
    if (!u.cc.canMove) { u.move = null; return; }
    const [dx, dz, L] = steerDir(g, u, o.x, o.z);
    // 到目的地附近了、却被别人挤着进不去：站一会儿就算到了
    u.arriveT = L < 14 ? 9 : L < 80 ? (u.arriveT || 0) + TICK : 0;
    if (u.arriveT > 0.7) { u.order = null; u.move = null; u.arriveT = 0; }
    else u.move = { x: dx * 60, z: dz * 60 };
  } else if (o.type === 'attack') {
    const t = o.target;
    if (!g.attackable(u, t)) { g.move(u, t ? t.x : u.x, t ? t.z : u.z); return; }
    if (edgeDist(u, t) <= u.st.range) { u.move = null; tryAttack(g, u, t); }
    else if (u.cc.canMove) {
      const [dx, dz] = steerDir(g, u, t.x, t.z);
      u.move = { x: dx * 60, z: dz * 60 };
    } else u.move = null;
  } else if (o.type === 'amove') {
    const t = g.acquire(u, u.st.range + 20);
    if (t) { u.move = null; tryAttack(g, u, t); }
    else if (u.cc.canMove) {
      const [dx, dz, L] = steerDir(g, u, o.x, o.z);
      if (L < 14) { u.order = null; u.move = null; }
      else u.move = { x: dx * 60, z: dz * 60 };
    } else u.move = null;
  } else if (o.type === 'castmove') {
    const t = o.aim.target, sp = u.def.spells[o.i];
    if (!t || !t.alive || !g.attackable(u, t) || !u.cc.canCast) { u.order = null; u.move = null; return; }
    const range = typeof sp.range === 'function' ? sp.range(u) : sp.range;
    if (dist(u, t) <= range + t.r + u.r - 5) { u.order = null; u.move = null; if (!g.cast(u, o.i, o.aim)) u.order = { type: 'move', x: u.x, z: u.z }; }
    else { const [dx, dz] = steerDir(g, u, t.x, t.z); u.move = { x: dx * 60, z: dz * 60 }; }
  } else u.move = null;
}

function idleAcquire(g, u) {
  u.idleAt = (u.idleAt || 0) - TICK;
  if (u.idleAt > 0 || !u.cc.canAttack || u.dash) return;
  u.idleAt = 0.2;
  const t = g.acquire(u, u.st.range + 10);
  if (t) tryAttack(g, u, t);
}

const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
