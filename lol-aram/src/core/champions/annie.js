// 安妮：每放四个技能，下一个伤害技能会把人定住。大招叫出提伯斯帮她咬人
import { hit, spawnPet, bestTarget, nearestUnit } from './common.js';

const QD = [80, 125, 170, 215, 260], WD = [70, 115, 160, 205, 250], ES = [40, 90, 140, 190, 240], RD = [150, 275, 400];
const QC = [60, 65, 70, 75, 80], WC = [70, 80, 90, 100, 110];

const stunDur = (u) => 1.25 + 0.25 * Math.min(2, Math.floor(u.level / 6));

// 安妮的伤害性技能都从这里出伤害：手里攒着“晕”的话，这一下命中的敌人全被定住
function zap(g, u, t, amount) {
  if (u.annieReady) { u.annieUse = g.tick; u.annieHit = 0; }
  hit(g, u, t, amount, 'magic');
  if (u.annieUse === g.tick) { u.annieHit++; g.stun(t, stunDur(u), u); }
}

export default {
  id: 'annie', name: '安妮', title: '黑暗之女', role: '法师', ranged: true, r: 56, windup: 0.25, aaSpeed: 2400,
  theme: { main: '#ff9a7a', glow: '#ff4d2e' },
  look: { body: 'mage', palette: 'annie', weapon: 'staff', size: 0.82, hair: 'pigtails' },
  blurb: '攒好四层被动的眩晕再出手：W 或 R 定住一群人，Q 收掉残血的小兵和英雄。',
  stats: { hp: 560, hpL: 96, mana: 350, manaL: 45, ad: 53, adL: 3, armor: 22, armorL: 4.5, mr: 30, mrL: 1.3, as: 0.625, asL: 1.4, ms: 335, range: 625, hp5: 3.5, mp5: 8 },
  passive: {
    name: '嗜火', desc: '每施放 4 个技能，下一个伤害性技能会把命中的敌人都眩晕 1.25–1.75 秒',
    hooks: {
      onSpellCast(u, g) {
        if (u.annieUse !== undefined) { u.annieReady = false; u.annieN = 0; delete u.annieUse; }
        if (u.annieReady) return;
        u.annieN = (u.annieN || 0) + 1;
        if (u.annieN >= 4) u.annieReady = true;
        g.emit({ type: 'fx', t: g.time, fx: 'annieStack', unit: u.id, n: u.annieReady ? 4 : u.annieN });
      },
    },
  },
  spells: [
    {
      key: 'Q', name: '碎裂之火', maxRank: 5, cd: [4, 3.5, 3, 2.5, 2], cost: QC, range: 625, aim: 'unit', team: 'enemy', windup: 0.2,
      desc: (r) => `丢出一个火球，造成 ${QD[r - 1]} + 80% 法术强度的魔法伤害。如果目标被这个火球打死，返还法力并让冷却减半`,
      cast(g, u, aim, rank) {
        const t = aim.target, cost = QC[rank - 1];
        g.missile({
          kind: 'homing', owner: u, team: u.team, target: t, x: u.x, z: u.z, dx: 1, dz: 0, speed: 1500, vis: { shape: 'fireball', theme: u.def.theme },
          onHit: (tt) => {
            zap(g, u, tt, QD[rank - 1] + u.st.ap * 0.8);
            if (!tt.alive && tt.kind !== 'champ') {
              u.mana = Math.min(u.st.maxMana, u.mana + cost);
              u.cds[0] = Math.min(u.cds[0], g.time + u.def.spells[0].cd[rank - 1] / 2);
              g.emit({ type: 'fx', t: g.time, fx: 'refund', unit: u.id });
            }
          },
        });
      },
      ai(g, u) {
        const t = bestTarget(g, u, 600);
        if (t && (u.annieReady || t.hp < t.st.maxHp * 0.55 || u.mana > u.st.maxMana * 0.6)) return { aim: { target: t }, score: 0.7 };
        const m = nearestUnit(g, u, 600, { killable: true });
        return m && m.kind !== 'champ' ? { aim: { target: m }, score: 0.55 } : null;
      },
    },
    {
      key: 'W', name: '焚烧', maxRank: 5, cd: [8, 7.5, 7, 6.5, 6], cost: WC, range: 600, aim: 'direction', windup: 0.25,
      desc: (r) => `朝前方扇形喷出一团火，对里面的敌人造成 ${WD[r - 1]} + 75% 法术强度的魔法伤害`,
      cast(g, u, aim, rank) {
        const dx = Math.cos(u.facing), dz = Math.sin(u.facing);
        for (const t of g.cone(u.x, u.z, dx, dz, 600, 0.55, u.team, {})) zap(g, u, t, WD[rank - 1] + u.st.ap * 0.75);
        g.emit({ type: 'fx', t: g.time, fx: 'annieW', unit: u.id, x: u.x, z: u.z, dx, dz, theme: u.def.theme });
      },
      ai(g, u) {
        const t = bestTarget(g, u, 560);
        return t && (u.annieReady || u.buffs.has('tibbers') || u.tibbers?.alive || g.around(t.x, t.z, 220, u.team, { champsOnly: true }).length >= 2) ? { aim: { x: t.x, z: t.z }, score: 0.8 } : null;
      },
    },
    {
      key: 'E', name: '熔岩护盾', maxRank: 5, cd: [16, 15, 14, 13, 12], cost: [40, 40, 40, 40, 40], range: 800, aim: 'unit', team: 'ally', windup: 0,
      desc: (r) => `给自己或队友 ${ES[r - 1]} + 40% 法术强度的护盾和 20% 移动速度，持续 3 秒；用普攻打护盾持有者的敌人会被烫伤`,
      cast(g, u, aim, rank) {
        const t = aim.target, amt = ES[rank - 1] + u.st.ap * 0.4;
        g.shield(t, amt, 3, { id: 'annieE', src: u });
        g.buff(t, {
          id: 'annieE', dur: 3, src: u, mods: { msMult: 1.2 },
          onDamaged(v, gg, info, bf) { if (info.basic && info.src?.st && info.src.alive) gg.dmg(bf.src, info.src, 20 + bf.src.st.ap * 0.2, 'magic', { proc: true }); },
        });
        g.emit({ type: 'fx', t: g.time, fx: 'guard', unit: t.id, x: t.x, z: t.z, theme: u.def.theme });
      },
      ai(g, u) {
        if (u.tibbers?.alive && g.time - (u.tibbers.lastDamage ?? -99) < 1.5) return { aim: { target: u.tibbers }, score: 0.7 };
        if (g.time - (u.lastChampDamage ?? -99) < 2 && u.hp < u.st.maxHp * 0.75) return { score: 0.75 };
        if (u.annieN === 3 && !u.annieReady && u.mana > u.st.maxMana * 0.5) return { score: 0.4 };
        return null;
      },
      retreat(g, u) { return g.time - (u.lastChampDamage ?? -99) < 4 ? { score: 0.7 } : null; },
    },
    {
      key: 'R', name: '提伯斯之怒', maxRank: 3, cd: [120, 100, 80], cost: [100, 150, 200], range: 600, aim: 'point', windup: 0.25,
      desc: (r) => `在指定地点召出火焰风暴，对 290 范围内的敌人造成 ${RD[r - 1]} + 75% 法术强度的魔法伤害，并召唤提伯斯作战 15 秒（生命 ${1100 + 250 * r}，攻击 ${25 + 15 * r}，身边 300 范围内持续灼烧）`,
      cast(g, u, aim, rank) {
        for (const t of g.around(aim.x, aim.z, 290, u.team, { edge: true })) zap(g, u, t, RD[rank - 1] + u.st.ap * 0.75);
        g.emit({ type: 'fx', t: g.time, fx: 'annieR', x: aim.x, z: aim.z, r: 290, theme: u.def.theme });
        if (u.tibbers && u.tibbers.alive) { g.emit({ type: 'petEnd', t: g.time, unit: u.tibbers.id, x: u.tibbers.x, z: u.tibbers.z }); g.removeUnit(u.tibbers); }
        u.tibbers = spawnPet(g, u, {
          sub: 'tibbers', name: '提伯斯', x: aim.x, z: aim.z + 60, r: 70, level: rank, sight: 1100, petUntil: g.time + 15, windup: 0.45, aaSpeed: 1500,
          aura: { r: 300, dps: 10 + 8 * rank, acc: 0 },
          base: { hp: 1100 + 250 * rank, hpL: 0, mana: 0, manaL: 0, ad: 25 + 15 * rank, adL: 0, armor: 20 + 10 * rank, armorL: 0, mr: 20 + 10 * rank, mrL: 0, as: 0.6, asL: 0, ms: 400, range: 130, hp5: 0, mp5: 0 },
        });
      },
      ai(g, u) {
        const t = bestTarget(g, u, 580);
        return t && (u.annieReady || t.hp < t.st.maxHp * 0.75 || g.alliesAround(u.x, u.z, 900, u.team, { champsOnly: true }).length >= 2) ? { aim: { x: t.x, z: t.z }, score: 0.85 } : null;
      },
    },
  ],
  build: ['doransRing', 'sorcShoes', 'luden', 'rylai', 'liandry', 'rabadon', 'voidStaff'],
  levelOrder: 'WQER',
  summoners: ['flash', 'barrier'],
};
