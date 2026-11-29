// 无头批量对跑：不开浏览器，让机器人打完 N 局，汇总时长、首塔、胜负和每个英雄的战绩。
// 用来调平衡，也用来确认每一局都能正常打到结束（坐标里没有 NaN、没有哪局卡着不结束）。用法：node tools/batch.mjs [局数]
import { Game } from '../src/core/game.js';
import { TICK } from '../src/core/const.js';
import { randomTeam } from '../src/core/champions/index.js';
import { mulberry32 } from '../src/core/mathx.js';

const N = Number(process.argv[2] || 12);
const durs = [], win = [0, 0], first = [], kk = [0, 0], per = {};
let bad = 0, timeouts = 0, stalled = 0;
for (let seed = 1; seed <= N; seed++) {
  const rand = mulberry32(seed * 7919 + 13);
  const blue = randomTeam(rand), teams = [blue, randomTeam(rand, 5, blue)];   // 红方从蓝方没用过的英雄里抽
  const g = new Game({ seed, champs: [...teams[0], ...teams[1]] });
  let firstT = null;
  while (!g.over && g.time < 2700) {
    g.update(TICK);
    for (const e of g.drain()) {
      if (e.type === 'turretDown' && firstT === null) firstT = e.t;
      if (e.x !== undefined && (Number.isNaN(e.x) || Number.isNaN(e.z))) bad++;
    }
  }
  if (!g.over) { stalled++; continue; }
  if (g.over.timeout) timeouts++;
  durs.push(g.time); first.push(firstT ?? 99 * 60); win[g.over.winner]++;
  for (const t of [0, 1]) {
    kk[t] += g.kills[t];
    for (const c of g.champs[t]) {
      const s = per[c.name] ||= { n: 0, k: 0, d: 0, a: 0, w: 0, cs: 0, lvl: 0, dmg: 0, gold: 0 };
      s.n++; s.k += c.kills; s.d += c.deaths; s.a += c.assists; s.w += g.over.winner === t ? 1 : 0; s.cs += c.cs; s.lvl += c.level; s.dmg += c.dmgToChamp; s.gold += c.earned;
    }
  }
}
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const mm = (t) => `${Math.floor(t / 60)} 分 ${String(Math.round(t % 60)).padStart(2, '0')} 秒`;
console.log(`机器人对跑 ${N} 局：平均 ${mm(avg(durs))}（最短 ${mm(Math.min(...durs))}，最长 ${mm(Math.max(...durs))}）  首塔平均 ${mm(avg(first))}`);
console.log(`  胜场 蓝 ${win[0]} : 红 ${win[1]}   总击杀 蓝 ${kk[0]} : 红 ${kk[1]}   打满 45 分钟按击杀判胜的 ${timeouts} 局   没打完的 ${stalled} 局   坐标出错的事件 ${bad} 个`);
const rate = Object.values(per).map((s) => s.w / s.n);
console.log(`  每个英雄的胜率在 ${(Math.min(...rate) * 100).toFixed(0)}% 到 ${(Math.max(...rate) * 100).toFixed(0)}% 之间`);
for (const [name, s] of Object.entries(per).sort((a, b) => b[1].w / b[1].n - a[1].w / a[1].n)) {
  console.log(`  ${name}  ${s.n} 场  胜率 ${(s.w / s.n * 100).toFixed(0)}%  场均 ${(s.k / s.n).toFixed(1)} / ${(s.d / s.n).toFixed(1)} / ${(s.a / s.n).toFixed(1)}  补刀 ${(s.cs / s.n).toFixed(0)}  等级 ${(s.lvl / s.n).toFixed(1)}  对英雄伤害 ${(s.dmg / s.n / 1000).toFixed(1)}k  收入 ${(s.gold / s.n / 1000).toFixed(1)}k`);
}
const badRun = bad > 0 || stalled > 0 || timeouts * 3 > N;
console.log(badRun ? 'BATCH PROBLEM' : 'BATCH OK');
process.exit(badRun ? 1 : 0);
