// 规则层的检查：不开浏览器，直接在 Node 里跑规则。每条都是一个“玩的时候应当成立”的事实
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/core/game.js';
import { CHAMP_LIST, CHAMPS, randomTeam } from '../src/core/champions/index.js';
import { TICK, TIMING, ECON, MAP, ownX, halfWidthAt } from '../src/core/const.js';
import { mitigation, respawnTime, withHaste, xpToNext } from '../src/core/stats.js';
import { ITEMS, SHOP_TAGS } from '../src/core/items.js';
import { SUMMONERS } from '../src/core/summoners.js';
import { HEXTECH } from '../src/core/events.js';
import { mulberry32 } from '../src/core/mathx.js';
import { clampMap } from '../src/core/geom.js';

const IDS = CHAMP_LIST.map((c) => c.id);
const game = (seed = 1, o = {}) => {
  const rand = mulberry32(seed * 7919 + 13), blue = randomTeam(rand), red = randomTeam(rand, 5, blue);
  return new Game({ seed, champs: [...blue, ...red], ...o });
};
const play = (g, sec) => { for (let t = 0; t < sec && !g.over; t += TICK) g.update(TICK); };
const champ = (g, id) => [...g.champs[0], ...g.champs[1]].find((u) => u.def.id === id);
const finite = (v) => Number.isFinite(v);

// ———— 开局 ————
test('一局 10 位英雄，两边不重复，都在满血', () => {
  const g = game(3);
  const ids = [...g.champs[0], ...g.champs[1]].map((u) => u.def.id);
  assert.equal(ids.length, 10);
  assert.equal(new Set(ids).size, 10, '同一个英雄不能出现两次');
  for (const u of [...g.champs[0], ...g.champs[1]]) {
    assert.ok(u.alive && u.hp === u.st.maxHp && u.hp > 0, `${u.name} 应当满血`);
    assert.equal(u.gold, ECON.startGold);
    assert.equal(u.level, 1);
    assert.ok(Number.isInteger(u.sum[0].id.length) && SUMMONERS[u.sum[0].id] && SUMMONERS[u.sum[1].id], `${u.name} 带的两个召唤师技能都要认识`);
  }
  assert.equal(g.kills[0] + g.kills[1], 0);
  assert.equal(g.units.filter((u) => u.kind === 'minion').length, 0, '第一波小兵 8 秒才出');
});

test('两边各一座枢纽、三座防御塔；开局只有最外面那座能打', () => {
  const g = game(1);
  for (const team of [0, 1]) {
    assert.equal(g.turrets[team].length, 3);
    assert.deepEqual(g.turrets[team].map((t) => t.vulnerable), [false, false, true]);
    assert.equal(g.nexus[team].vulnerable, false);
    for (const t of g.turrets[team]) assert.ok(Math.sign(t.x) === (team ? 1 : -1) && t.hp > 0);
  }
});

// ———— 小兵 ————
test('第一波小兵 8 秒出，之后每 25 秒一波，每波 3 近战 3 远程，生下来都是满血', () => {
  const g = game(1);
  play(g, 7.9);
  assert.equal(g.units.filter((u) => u.kind === 'minion').length, 0);
  play(g, 0.2);
  const wave = g.units.filter((u) => u.kind === 'minion');
  assert.equal(wave.length, 12);
  for (const team of [0, 1]) {
    const mine = wave.filter((u) => u.team === team);
    assert.equal(mine.filter((u) => u.sub === 'melee').length, TIMING.melee);
    assert.equal(mine.filter((u) => u.sub === 'caster').length, TIMING.caster);
  }
  for (const u of wave) assert.ok(u.hp > 0 && u.hp === u.st.maxHp, '小兵生下来必须是有血的（曾经一直是 0 血，碰一下就死）');
  play(g, TIMING.waveInterval - 0.2);
  assert.equal(g.waveNo, 1, '24 秒多的时候还是只有一波');
  play(g, 0.5);
  assert.equal(g.waveNo, 2, '25 秒到了第二波');
  play(g, TIMING.waveInterval * 3);
  assert.equal(g.waveNo, 5, '之后每 25 秒一波');
});

test('第三波起每隔三波跟一辆攻城车', () => {
  const g = game(1);
  const n = (g) => g.units.filter((u) => u.kind === 'minion' && u.sub === 'cannon').length;
  play(g, 8 + TIMING.waveInterval * 2 - 0.5);
  assert.equal(n(g), 0);
  play(g, 1);
  assert.equal(n(g), 2, '两边各一辆');
});

test('补到最后一刀才有金币', () => {
  const g = game(1);
  play(g, 8.2);
  const m = g.units.find((u) => u.kind === 'minion' && u.team === 1), killer = champ(g, 'jinx') || g.champs[0][0];
  const before = killer.gold;
  g.dmg(killer, m, 1e6, 'true');
  assert.equal(m.alive, false);
  assert.ok(killer.gold > before, '击杀者拿到金币');
  assert.equal(killer.cs, 1);
});

// ———— 伤害和击杀 ————
test('护甲和魔抗按 100 / (100 + 抗性) 减免，负抗性是放大', () => {
  const g = game(2), a = g.champs[0][0], b = g.champs[1][0];
  b.st.armor = 100; b.st.mr = 0;
  b.hp = b.st.maxHp;
  const h0 = b.hp;
  g.dmg(a, b, 200, 'physical', { proc: false });
  assert.ok(Math.abs(h0 - b.hp - 100) < 0.51, `200 点物理伤害打 100 护甲应当掉 100，实际 ${h0 - b.hp}`);
  assert.equal(mitigation(100), 0.5);
  assert.equal(mitigation(0), 1);
  assert.ok(mitigation(-20) > 1);
});

test('击杀给赏金、记第一滴血，死者按等级等一会儿才复活', () => {
  const g = game(4), a = g.champs[0][0], b = g.champs[1][0];
  play(g, 1);
  const gold0 = a.gold;
  g.dmg(a, b, 1e6, 'true');
  assert.equal(b.alive, false);
  assert.equal(g.firstBlood, true);
  assert.ok(g.kills[0] === 1 && a.kills === 1 && b.deaths === 1);
  assert.ok(a.gold > gold0, '赏金到手');
  assert.ok(Math.abs(b.respawnAt - g.time - respawnTime(b.level)) < TICK * 2, '复活时间对得上等级');
  const at = b.respawnAt;
  play(g, respawnTime(b.level) + 0.5);
  assert.ok(b.alive, '到点复活');
  assert.ok(Math.hypot(b.x - ownX(1, MAP.spawn.x), b.z) < 400, '复活在自家泉水里');
  assert.ok(b.hp === b.st.maxHp);
  assert.ok(at > g.time - 60);
});

test('连杀中的英雄人头更值钱（终结赏金）；一直死的英雄只值基础赏金', () => {
  const g = game(5), a = g.champs[0][0], b = g.champs[1][0];
  play(g, 1);
  for (const u of [...g.champs[0], ...g.champs[1]]) { u.ai = null; u.order = null; }
  b.x = -500; b.z = 500;                                   // 把人挪到桥中间，别在泉水里（泉水会处决闯进来的敌人）
  const kill = (killer, victim) => { const g0 = killer.gold; g.dmg(killer, victim, 1e6, 'true'); play(g, respawnTime(victim.level) + 0.3); return killer.gold - g0; };
  // 让 b 连杀三次 a：b 的连杀到 3
  let plain = 0;
  for (let k = 0; k < 3; k++) { a.x = b.x + 50; a.z = b.z; plain = kill(b, a); }
  assert.equal(b.streak, 3, `b 应当连杀 3 次（${b.streak}）`);
  a.x = b.x + 50; a.z = b.z;
  const before = a.gold;
  g.drain();                                                // 把前面攒着的事件清掉
  g.dmg(a, b, 1e6, 'true');
  const ev = g.drain().find((e) => e.type === 'kill');
  assert.equal(ev.shutdown, ECON.shutdownPerStreak * 1, '3 连杀的人头多 50 块（终结赏金从 3 连杀起算）');
  assert.equal(ev.victimStreak, 3);
  assert.equal(ev.bounty, ECON.killGold + 50);
  assert.equal(a.gold - before, ECON.killGold + 50);
  // 一直死的那个（0 连杀）：没有终结赏金
  play(g, 0.5);
  b.x = a.x + 50; b.z = a.z;
  g.drain();
  g.dmg(b, a, 1e6, 'true');
  const ev2 = g.drain().find((e) => e.type === 'kill');
  assert.equal(ev2.shutdown, 0);
});

// ———— 升级和加点 ————
test('加点有上限：小技能每两级多一点，大招要 6 / 11 / 16 级', () => {
  const g = game(6), u = g.champs[0][0];
  assert.equal(g.levelUp(u, 0), true, '1 级能点第一个技能');
  assert.equal(g.levelUp(u, 1), false, '1 级只有 1 个技能点');
  u.skillPts = 5;
  assert.equal(g.levelUp(u, 0), false, '1 级小技能最多 1 点');
  assert.equal(g.levelUp(u, 3), false, '大招要 6 级');
  u.level = 6;
  assert.equal(g.levelUp(u, 3), true);
  assert.equal(g.levelUp(u, 3), false, '大招第二点要 11 级');
  u.level = 11;
  assert.equal(g.levelUp(u, 3), true);
  u.level = 16; u.skillPts = 1;
  assert.equal(g.levelUp(u, 3), true);
  assert.equal(u.skill[3], 3);
  for (let i = 0; i < 4; i++) assert.ok(u.skill[i] <= u.def.spells[i].maxRank);
});

// ———— 回城 ————
test('回城读满 8 秒回到泉水；中途挨打会断', () => {
  const g = game(7), u = g.champs[0][0], foe = g.champs[1][0];
  play(g, 1);
  for (const c of [...g.champs[0], ...g.champs[1]]) { c.ai = null; c.order = null; }
  u.x = -3000; u.z = 300;
  assert.equal(g.startRecall(u), true);
  // 小兵打一下：断不了
  const m = g.addUnit({ kind: 'minion', sub: 'melee', team: 1, name: 'x', x: u.x + 50, z: u.z, r: 40, base: { hp: 400, hpL: 0, mana: 0, manaL: 0, ad: 10, adL: 0, armor: 0, armorL: 0, mr: 0, mrL: 0, as: 1, asL: 0, ms: 0, range: 100, hp5: 0, mp5: 0 } });
  g.dmg(m, u, 10, 'physical');
  assert.ok(u.recall, '小兵打不断回城');
  // 英雄打一下：断了
  foe.x = u.x + 200; foe.z = u.z;
  g.dmg(foe, u, 10, 'true');
  assert.equal(u.recall, null, '挨了英雄的打回城就断了');
  g.removeUnit(m);
  foe.x = -7000; foe.z = 2000;
  assert.ok(Math.hypot(u.x - ownX(0, MAP.fountain.x), u.z) > 1000, '人还在原地');
  assert.equal(g.startRecall(u), true);
  play(g, ECON.recall + 0.5);
  assert.ok(Math.hypot(u.x - ownX(0, MAP.fountain.x), u.z) <= MAP.fountain.r + 60, '读完了人就回到泉水');
});

test('在泉水里不能回城', () => {
  const g = game(8);
  play(g, 1);
  assert.equal(g.inFountain(g.champs[0][0]), true);
  assert.equal(g.startRecall(g.champs[0][0]), false);
});

// ———— 海克斯事件 ————
test('四个海克斯事件都开了能关、关了干净', () => {
  for (const def of HEXTECH) {
    const g = game(9 + def.id.length);
    play(g, 2);
    g.startHextech(def.id);
    assert.equal(g.event.def.id, def.id);
    const ev = g.drain().find((e) => e.type === 'hextech');
    assert.ok(ev && ev.name === def.name && ev.desc === def.desc, `${def.id} 要发事件`);
    play(g, 1);
    if (def.id === 'urf') for (const c of [...g.champs[0], ...g.champs[1]]) assert.ok(c.buffs.has('urf'), '全员无限火力');
    if (def.id === 'sled') { assert.equal(g.sleds.length, 2); assert.ok(g.sleds.every((s) => s.kind === 'sled' && s.alive)); }
    if (def.id === 'beast') { assert.ok(g.boss && g.boss.alive && g.boss.hp === g.boss.st.maxHp && g.boss.hp > 3000); }
    if (def.id === 'bounty') assert.equal(g.bountyBonus, 150);
    g.endHextech();
    assert.equal(g.event, null);
    if (def.id === 'urf') for (const c of [...g.champs[0], ...g.champs[1]]) assert.equal(c.buffs.has('urf'), false);
    if (def.id === 'sled') assert.equal(g.sleds.filter((s) => s.alive).length, 0);
    if (def.id === 'beast') assert.equal(g.boss, null);
    if (def.id === 'bounty') assert.equal(g.bountyBonus, 0);
  }
});

test('战斗雪橇：走上去就骑着它冲过桥，半路跳下来雪橇就没了', () => {
  const g = game(11), u = g.champs[0][0];
  play(g, 2);
  g.startHextech('sled');
  const s = g.sleds.find((x) => x.team === 0);
  u.x = s.x + 30; u.z = s.z;
  play(g, 0.4);
  assert.ok(u.buffs.has('sled') && u.dash && u.dash.kind === 'sled', '骑上了');
  const x0 = u.x;
  play(g, 0.6);
  assert.ok(u.x - x0 > 900, '冲出去一大截');
  assert.ok(Math.hypot(s.x - u.x, s.z - u.z) < 60, '雪橇跟着人走');
  g.stop(u);
  assert.equal(u.buffs.has('sled'), false, '下了指令就跳下来');
  assert.equal(s.alive, false, '雪橇撞散了');
});

test('海克斯巨兽：靠近的英雄会被拍飞，打死它全队拿钱', () => {
  const g = game(12), u = g.champs[0][0], killer = g.champs[1][0];
  play(g, 2);
  g.startHextech('beast');
  u.x = 150; u.z = 0;
  const hp0 = u.hp;
  play(g, 4);
  assert.ok(u.hp < hp0 || u.cc.air || Math.hypot(u.x, u.z) > 260, '靠近巨兽要挨拍');
  const gold0 = g.champs[1].map((c) => c.gold);
  killer.x = 300; killer.z = 0;
  g.dmg(killer, g.boss, 1e7, 'true');
  assert.equal(g.boss.alive, false, '巨兽倒下');
  g.champs[1].forEach((c, k) => assert.ok(c.gold >= gold0[k] + 120 - 1, `红方每人 120 金币（${c.name} ${gold0[k]} → ${c.gold}）`));
  assert.ok(g.champs[1].every((c) => c.alive && c.buffs.has('hexgift') || !c.alive), '活着的还有 60 秒强化');
});

test('5 分钟和 12 分钟各来一次海克斯事件，两次不重样', () => {
  const g = game(13);
  const ev = [];
  for (let t = 0; t < TIMING.eventTimes[1] + 5 && ev.length < 2; t += TICK) { g.update(TICK); ev.push(...g.drain().filter((x) => x.type === 'hextech')); }
  assert.equal(ev.length, 2, '12 分钟里来两次');
  assert.ok(ev[0].t >= TIMING.eventTimes[0] - 1e-6 && ev[1].t >= TIMING.eventTimes[1] - 1e-6, `分别在 5 分钟和 12 分钟之后（${ev.map((e) => e.t.toFixed(1))}）`);
  assert.ok(ev[0].t < TIMING.eventTimes[0] + 5 && ev[1].t < TIMING.eventTimes[1] + 5);
  assert.notEqual(ev[0].id, ev[1].id);
});

// ———— 召唤物 ————
test('安妮的大招召出提伯斯：有血、会咬人、15 秒后自己走掉', () => {
  const g = game(14, { champs: ['annie', ...IDS.filter((id) => id !== 'annie').slice(0, 9)] });
  const annie = champ(g, 'annie'), foe = g.champs[1][0];
  annie.level = 6; annie.skillPts = 1; g.levelUp(annie, 3);
  annie.x = 0; annie.z = 0; foe.x = 300; foe.z = 0;
  annie.mana = annie.st.maxMana;
  const r = g.cast(annie, 3, { x: 260, z: 0 });
  assert.equal(r, true, `大招放得出来（${r}）`);
  play(g, 1);
  const t = annie.tibbers;
  assert.ok(t && t.alive && t.kind === 'pet' && t.hp > 1000, '提伯斯出来了');
  const fh = foe.hp;
  play(g, 4);
  assert.ok(foe.hp < fh || !foe.alive, '提伯斯在咬人');
  play(g, 12);
  assert.equal(t.removed || !t.alive, true, '15 秒到了提伯斯走掉');
});

// ———— 装备 ————
test('装备表：每件东西都有名字、价格、分组、说明；配方里的东西都存在', () => {
  const ids = Object.keys(ITEMS);
  assert.ok(ids.length >= 50, `装备应当有几十件（${ids.length}）`);
  const tabs = new Set(SHOP_TAGS.map(([key]) => key).concat(['starter', 'consume', 'component']));
  for (const [id, it] of Object.entries(ITEMS)) {
    assert.ok(it.name && it.cost > 0 && it.desc, id);
    assert.ok(it.tags.length > 0 && it.tags.some((t) => tabs.has(t)), `${id} 得能在商店的某个分页里找到`);
    for (const part of it.from || []) assert.ok(ITEMS[part], `${id} 的配方里有不认识的 ${part}`);
    assert.ok(!it.stats || Object.values(it.stats).every((v) => finite(v) && v !== 0), `${id} 的属性`);
  }
  for (const c of CHAMP_LIST) for (const id of c.build) assert.ok(ITEMS[id], `${c.name} 的出装里有不认识的 ${id}`);
});

// ———— 英雄数据 ————
test('十一位英雄：四个技能 + 被动，每一级的说明都是写好的', () => {
  assert.equal(CHAMP_LIST.length, 11);
  for (const def of CHAMP_LIST) {
    assert.ok(def.name && def.title && def.role && def.blurb, def.id);
    assert.equal(def.spells.length, 4, def.id);
    assert.ok(def.passive.name && def.passive.desc, `${def.name} 的被动`);
    for (const [i, sp] of def.spells.entries()) {
      assert.equal(sp.key, 'QWER'[i], `${def.name} 第 ${i} 个技能的键位`);
      assert.ok(sp.name && sp.maxRank >= 1 && sp.cast && (sp.ai || sp.retreat), `${def.name} ${sp.key}`);
      assert.equal(sp.cd.length, sp.maxRank, `${def.name} ${sp.key} 的冷却数组`);
      if (sp.cost) assert.equal(sp.cost.length, sp.maxRank, `${def.name} ${sp.key} 的耗蓝数组`);
      for (let r = 1; r <= sp.maxRank; r++) {
        const text = sp.desc(r);
        assert.ok(typeof text === 'string' && text.length > 8, `${def.name} ${sp.key} ${r} 级的说明`);
        assert.ok(!/undefined|NaN|null/.test(text), `${def.name} ${sp.key} ${r} 级的说明里有没填的数：${text}`);
      }
    }
    assert.ok(def.build.length >= 5 && new Set(def.build).size === def.build.length, `${def.name} 的出装`);
  }
  for (const [id, def] of Object.entries(CHAMPS)) assert.equal(def.id, id);
});

test('八种召唤师技能都放得出来', () => {
  for (const id of Object.keys(SUMMONERS)) {
    const g = game(20, { champs: [...IDS.slice(0, 10)], sums: [[id, id], ...Array(9).fill(null)] });
    const u = g.champs[0][0], foe = g.champs[1][0];
    play(g, 1);
    u.x = 0; u.z = 0; foe.x = 300; foe.z = 0; foe.ai = null;
    g.updateVision();
    u.sum = [0, 1].map(() => ({ id, cd: 0 }));
    const ok = g.summoner(u, 0, { x: 400, z: 0, target: SUMMONERS[id].aim === 'unit' ? foe : undefined });
    assert.equal(ok, true, `${SUMMONERS[id].name} 放不出来`);
    assert.ok(u.sum[0].cd > g.time + 30, `${SUMMONERS[id].name} 放完要进冷却`);
  }
});

// ———— 地图 ————
test('地图：桥两头宽中间窄，单位永远被夹在桥面上', () => {
  assert.equal(halfWidthAt(0), MAP.halfW);
  assert.equal(halfWidthAt(9000), MAP.baseHalfW);
  assert.ok(halfWidthAt(5000) > MAP.halfW);
  for (let x = -9000; x <= 9000; x += 300) assert.ok(halfWidthAt(x) >= MAP.halfW - 1e-6 && halfWidthAt(x) <= MAP.baseHalfW + 1e-6);
  for (let k = 0; k < 400; k++) {
    const [x, z] = clampMap((Math.random() - 0.5) * 40000, (Math.random() - 0.5) * 4000);
    assert.ok(Math.abs(x) <= MAP.endX + 1e-6 && Math.abs(z) <= halfWidthAt(x) + 1e-6, `(${x}, ${z}) 夹到桥上了`);
  }
});

test('视野：草丛没有，但看不见的敌人就是看不见； 自己人和防御塔总是看得见', () => {
  const g = game(21);
  play(g, 1);
  const me = g.champs[0][0], mate = g.champs[0][1], foe = g.champs[1][0];
  me.x = 0; me.z = 0;
  foe.x = 6000; foe.z = 0;
  g.updateVision();
  assert.equal(g.isVisible(foe, 0), false, '60 米外的敌人看不见');
  assert.equal(g.isVisible(me, 0), true);
  assert.equal(g.isVisible(g.turrets[1][2], 0), true, '防御塔谁都看得见');
  foe.x = 500; foe.z = 0;
  g.updateVision();
  assert.equal(g.isVisible(foe, 0), true, '走到 5 米内就看见了');
});

// ———— 整局 ————
test('机器人自己能把一局打完：不卡死、不出 NaN、同一个种子复现同一局', () => {
  const runOne = (seed) => {
    const g = game(seed);
    const bad = [];
    let steps = 0;
    while (!g.over && steps * TICK < 2700 + 5) {
      g.update(TICK);
      for (const e of g.drain()) {
        for (const k of ['x', 'z', 'r', 'amount', 'gold', 't']) if (e[k] !== undefined && !finite(e[k])) bad.push(`${e.type}.${k}`);
      }
      steps++;
    }
    for (const u of g.units) if (!finite(u.x) || !finite(u.z) || !finite(u.hp)) bad.push(`${u.kind}@${u.id}`);
    return { over: g.over, time: g.time, kills: [...g.kills], towers: [...g.towers], bad };
  };
  const a = runOne(31), b = runOne(31);
  assert.deepEqual(a.bad, [], '事件和单位的位置里不能有 NaN');
  assert.ok(a.over, '45 分钟内一定要分出胜负');
  assert.ok(a.time < TIMING.suddenDeath + 1200);
  assert.ok(a.kills[0] + a.kills[1] > 5, '总得打几个来回');
  assert.deepEqual(a, b, '同一个种子两次必须一模一样（回放、检查都靠它）');
});

test('每个种子都能在合理的时间里打完，两边都有机会赢', () => {
  const dur = [], win = [0, 0];
  for (let seed = 1; seed <= 8; seed++) {
    const g = game(seed);
    while (!g.over && g.time < 2700 + 5) g.update(TICK);
    assert.ok(g.over, `种子 ${seed} 没打完`);
    dur.push(g.time / 60);
    win[g.over.winner]++;
  }
  const avg = dur.reduce((x, y) => x + y, 0) / dur.length;
  assert.ok(avg > 6 && avg < 40, `平均 ${avg.toFixed(1)} 分钟`);
  assert.ok(win[0] > 0 && win[1] > 0, `两边胜场 ${win}`);
});
