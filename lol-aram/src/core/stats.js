// 数值公式：伤害减免、升级经验、复活时间、技能急速。都是照着《英雄联盟》的路子写的近似，不是官方数据。
export const xpToNext = (L) => 280 + 60 * (L - 1);
export const respawnTime = (L) => 4 + 1.9 * L + 0.13 * L * L;
// 护甲 / 魔抗为负时，减免变成放大
export const mitigation = (armor) => (armor >= 0 ? 100 / (100 + armor) : 2 - 100 / (100 - armor));
export const withHaste = (cd, haste) => (cd > 0 ? (cd * 100) / (100 + Math.max(0, haste)) : 0);
export const clampRange = (x, z, cx, cz, range) => {
  const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
  return d <= range ? [x, z] : [cx + (dx / d) * range, cz + (dz / d) * range];
};
