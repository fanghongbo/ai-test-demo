// 英雄名单
import garen from './garen.js';
import yasuo from './yasuo.js';
import yi from './yi.js';
import malphite from './malphite.js';
import ashe from './ashe.js';
import jinx from './jinx.js';
import lux from './lux.js';
import annie from './annie.js';
import morgana from './morgana.js';
import blitz from './blitz.js';
import leona from './leona.js';

export const CHAMP_LIST = [garen, yasuo, yi, malphite, ashe, jinx, lux, annie, morgana, blitz, leona];
export const CHAMPS = Object.fromEntries(CHAMP_LIST.map((c) => [c.id, c]));

// 全随机：每队各抽 5 个不重复的英雄（两队之间可以撞）
export function randomTeam(rand, n = 5, without = []) {
  const pool = CHAMP_LIST.filter((c) => !without.includes(c.id)), out = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0].id);
  return out;
}
