// 地图和时间上的常数。坐标：x 沿着桥，蓝方（玩家这边）的基地在 −x，红方在 +x；z 是桥的横向；单位是“游戏单位”（100 单位 = 1 米）。
export const TICK = 1 / 30;
export const MAX_LEVEL = 18;

export const MAP = {
  halfW: 1150,           // 桥中段能走的半宽
  baseHalfW: 1600,       // 两头基地那儿放宽到的半宽
  widen0: 4400, widen1: 5600,
  endX: 7750,
  fountain: { x: 7300, r: 700 },
  spawn: { x: 7380, z: 0 },
  nexus: { x: 6400, r: 130, hp: 2600 },
  // 从枢纽往外数：枢纽塔、内塔、外塔。外面那座不倒，里面的打不动
  turrets: [{ x: 5400, hp: 1500, name: '枢纽塔' }, { x: 3850, hp: 1700, name: '内塔' }, { x: 2200, hp: 1900, name: '外塔' }],
  relic: { x: 1150, z: -430, first: 55, respawn: 40 },
};
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function halfWidthAt(x) {
  const a = Math.abs(x);
  return a <= MAP.widen0 ? MAP.halfW : a >= MAP.widen1 ? MAP.baseHalfW : MAP.halfW + (MAP.baseHalfW - MAP.halfW) * sstep(MAP.widen0, MAP.widen1, a);
}
// 一支队伍自己的那个 x 坐标（基地在 −x 的是蓝方）
export const ownX = (team, x) => (team === 0 ? -x : x);

export const TIMING = {
  waveFirst: 8, waveInterval: 25, melee: 3, caster: 3, cannonEvery: 3, cannonFrom: 2,
  eventTimes: [300, 720],
  minionScaleEvery: 90, suddenDeath: 1500,
};

export const ECON = {
  startGold: 1500, goldPerSec: 5,
  meleeGold: 21, casterGold: 14, cannonGold: 65,
  killGold: 300, assistPool: 190, shutdownPerStreak: 50, shutdownMax: 500,
  turretKiller: 150, turretTeam: 100,
  relicHp: (L) => 140 + 12 * L, relicMana: (L) => 60 + 4 * L,
  recall: 8, homeguard: 8, homeguardMs: 0.5,
};

export const XP = { melee: 60, caster: 30, cannon: 92, radius: 1400, champKill: (L) => 55 + 8 * L, assistWindow: 10 };

export const SIGHT = { champ: 1350, minion: 1100, turret: 1350, ward: 900 };
