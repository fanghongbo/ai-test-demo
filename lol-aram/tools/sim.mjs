// 无头对跑：不开浏览器，让机器人自己打完一局，把过程打出来。用来查 bug 和调平衡
// 用法：node tools/sim.mjs [种子] [最多几分钟]
import { Game } from '../src/core/game.js';
import { randomTeam } from '../src/core/champions/index.js';
import { TICK } from '../src/core/const.js';
import { mulberry32 } from '../src/core/mathx.js';

const seed = Number(process.argv[2] || 1), maxMin = Number(process.argv[3] || 45);
const rand = mulberry32(seed * 7919 + 13);
const blue = randomTeam(rand), teams = [blue, randomTeam(rand, 5, blue)];   // 红方从蓝方没用过的英雄里抽
const g = new Game({ seed, champs: [...teams[0], ...teams[1]] });
const mm = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const name = (id) => { const u = g.byId(id); return u ? `${u.name}[${u.team}]` : id; };
const T0 = Date.now();
let report = 60, last = 0;

console.log(`seed ${seed}  蓝: ${teams[0].join(' ')}  红: ${teams[1].join(' ')}`);
for (let n = 0; n * TICK < maxMin * 60; n++) {
  g.update(TICK);
  for (const e of g.drain()) {
    if (e.type === 'kill') console.log(`${mm(e.t)} 击杀 ${name(e.killer)} -> ${name(e.victim)}${e.first ? '（第一滴血）' : ''}${e.shutdown ? ` 终结 ${e.shutdown}` : ''}${e.multi > 1 ? ` ${e.multi}杀` : ''}`);
    else if (e.type === 'kill' && !e.killer) console.log(`${mm(e.t)} ${name(e.victim)} 被 ${e.by} 处决`);
    else if (e.type === 'turretDown') console.log(`${mm(e.t)} 防御塔倒：${name(e.unit)}（${e.name}） by ${name(e.by)}`);
    else if (e.type === 'hextech') console.log(`${mm(e.t)} 海克斯事件：${e.name}`);
    else if (e.type === 'hextechEnd') console.log(`${mm(e.t)} 事件结束：${e.id}`);
    else if (e.type === 'bossDown') console.log(`${mm(e.t)} 巨兽被 ${e.team} 队打死`);
    else if (e.type === 'sledStart' || e.type === 'sledEnd') console.log(`${mm(e.t)} ${e.type} ${e.unit ? name(e.unit) : ''}`);
    else if (e.type === 'gameover') console.log(`${mm(e.t)} 游戏结束 ${e.timeout ? '（超时）' : ''} 胜者：${e.winner === 0 ? '蓝' : '红'}队`);
  }
  if (g.time >= report) {
    report += 60;
    const towers = (t) => g.turrets[t].map((x) => (x.alive ? 'T' : '.')).join('');
    console.log(`-- ${mm(g.time)} 比分 ${g.kills[0]}:${g.kills[1]} 塔 ${towers(0)}|${towers(1)}${g.sudden ? ' 决战' : ''}`);
    for (const t of [0, 1]) console.log(`   ${t ? '红' : '蓝'} ` + g.champs[t].map((c) => `${c.name} L${c.level} ${Math.round(c.hp)}/${Math.round(c.st.maxHp)} ${Math.round(c.x)},${Math.round(c.z)} ${c.alive ? '' : '死' + Math.ceil(c.respawnAt - g.time)}金${Math.round(c.gold)}件${c.items.filter(Boolean).length}${c.ai?.mode === 'retreat' ? '逃' : ''}`).join(' | '));
  }
  if (g.over) break;
}
const ms = Date.now() - T0;
console.log(`用时 ${mm(g.time)}  模拟耗时 ${(ms / 1000).toFixed(1)}s  单位 ${g.units.length}  事件残留 ${g.events.length}`);
for (const t of [0, 1]) for (const c of g.champs[t]) console.log(`  ${t ? '红' : '蓝'} ${c.name} ${c.kills}/${c.deaths}/${c.assists} CS ${c.cs} 伤害 ${Math.round(c.dmgToChamp)} 等级 ${c.level} 装备 ${c.items.filter(Boolean).join(',')} 金 ${Math.round(c.gold)}`);
