// 易（无极剑圣）：Q 突进期间打不到他，W 读条回血，E 让普攻带真实伤害，R 一开就追着残血砍
import { hit, bAD, bestTarget, nearestUnit } from './common.js';

const QD = [25, 60, 95, 130, 165], ED = [12, 20, 28, 36, 44], RM = [0.25, 0.35, 0.45], RA = [0.3, 0.5, 0.7];
const QC = [55, 60, 65, 70, 75];

export default {
  id: 'yi', name: '易', title: '无极剑圣', role: '刺客 / 战士', ranged: false, r: 64, windup: 0.25,
  theme: { main: '#8fe6a8', glow: '#2bd36b' },
  look: { body: 'monk', palette: 'yi', weapon: 'dual', size: 1.0 },
  blurb: '开着大招追人，用 Q 躲技能和贴脸，血少了读 W。残血英雄的噩梦。',
  stats: { hp: 600, hpL: 92, mana: 300, manaL: 42, ad: 66, adL: 3, armor: 30, armorL: 3.7, mr: 32, mrL: 1.25, as: 0.68, asL: 3.1, ms: 355, range: 175, hp5: 7, mp5: 7 },
  passive: {
    name: '双击', desc: '每第四次普攻会砍两下（第二下造成 50% 攻击力的物理伤害）；普攻让 Q 的冷却少 1 秒',
    hooks: {
      onAttack(u, g, t, ctx) {
        u.yiN = ((u.yiN || 0) + 1) % 4;
        if (u.yiN === 0) ctx.bonus.push({ amount: u.st.ad * 0.5, type: 'physical' });
        u.cds[0] = Math.min(u.cds[0], Math.max(g.time, u.cds[0] - 1));
        if (u.skill[2] && !u.buffs.has('yiE')) ctx.bonus.push({ amount: ED[u.skill[2] - 1] + bAD(u) * 0.15, type: 'true' });
      },
      onKill(u, g) { if (u.buffs.has('yiR')) u.buffs.get('yiR').until = g.time + 7; },
    },
  },
  spells: [
    {
      key: 'Q', name: '阿尔法突袭', maxRank: 5, cd: [18, 17, 16, 15, 14], cost: QC, range: 650, aim: 'none', windup: 0,
      desc: (r) => `变得不可被选取，依次闪到周围 650 范围内最多 4 个敌人身旁，各造成 ${QD[r - 1]} + 100% 攻击力的物理伤害。找不到目标就退还大部分冷却`,
      cast(g, u, aim, rank) {
        const pool = g.around(u.x, u.z, 650, u.team, { edge: true }).filter((t) => t.kind !== 'boss');
        pool.sort((a, b) => (a.kind === 'champ' ? 0 : 1) - (b.kind === 'champ' ? 0 : 1));
        if (!pool.length) { u.cds[0] = g.time + 4; u.mana = Math.min(u.st.maxMana, u.mana + QC[rank - 1]); return; }
        const d = { targets: pool.slice(0, 4), i: -1, t: 0.08, x0: u.x, z0: u.z };
        const alt = (list, x, z) => g.around(x, z, 650, u.team, { edge: true }).find((t) => t.alive && !t.st.untargetable && t.kind !== 'boss' && !list.includes(t));
        u.order = null; u.move = null;
        g.buff(u, {
          id: 'yiQ', dur: 0.08 + 0.34 * d.targets.length, src: u, data: d,
          mods: { untargetable: true, invulnerable: true, noMove: true, noAttack: true, noCast: true },
          onUpdate(v, gg, dt, bf) {
            bf.data.t -= dt;
            if (bf.data.t > 0) return;
            bf.data.t = 0.34; bf.data.i++;
            let t = bf.data.targets[bf.data.i];
            if (!t) return;
            if (!t.alive || t.st.untargetable) t = bf.data.targets[bf.data.i] = alt(bf.data.targets, bf.data.x0, bf.data.z0);
            if (!t) return;
            v.x = t.x; v.z = t.z;
            hit(gg, v, t, QD[rank - 1] + v.st.ad, 'physical');
            gg.emit({ type: 'blink', t: gg.time, unit: v.id, x: t.x, z: t.z });
          },
          onExpire(v, gg, bf) {
            if (!v.alive) return;
            let land = null;
            for (let k = bf.data.targets.length - 1; k >= 0 && !land; k--) { const t = bf.data.targets[k]; if (t && t.alive && !t.st.untargetable) land = t; }
            land ||= alt(bf.data.targets, bf.data.x0, bf.data.z0);
            v.x = land ? land.x : bf.data.x0; v.z = land ? land.z : bf.data.z0;
            v.order = null;
            gg.emit({ type: 'fx', t: gg.time, fx: 'yiQEnd', unit: v.id, x: v.x, z: v.z, theme: v.def.theme });
          },
        });
      },
      ai(g, u, rank, T) {
        if (T && Math.hypot(T.x - u.x, T.z - u.z) < 560 && T.hp / T.st.maxHp < 0.7) return { score: 0.85 };
        const list = g.around(u.x, u.z, 600, u.team, {});
        if (list.length >= 3 && u.hp < u.st.maxHp * 0.7) return { score: 0.6 };
        if (u.buffs.has('stun') || u.cc.held) return null;
        for (const m of g.missiles) if (m.team !== u.team && m.kind === 'homing' && m.target === u && Math.hypot(m.x - u.x, m.z - u.z) < 300) return { score: 0.9 };
        return null;
      },
    },
    {
      key: 'W', name: '冥想', maxRank: 5, cd: [25, 24, 23, 22, 21], cost: [50, 55, 60, 65, 70], range: 0, aim: 'none', windup: 0, cancel: 'yiW',
      onCancel(g, u) { u.cds[1] = Math.min(u.cds[1], g.time + (u.cds[1] - g.time) / 2); },
      desc: (r) => `原地引导最多 4 秒，每 0.5 秒回复 ${15 + 10 * r} + 15% 法术强度的生命，期间受到的伤害少 ${Math.round((0.5 - 0.05 * r) * 100)}%。移动、被控住或者再按一次都会打断（打断后冷却减半）`,
      cast(g, u, aim, rank) {
        u.order = null; u.move = null;
        g.buff(u, {
          id: 'yiW', dur: 4, channel: true, still: true, src: u, data: { tick: 0.5 },
          mods: { dmgIn: 0.5 - 0.05 * rank, noMove: true, noAttack: true, noCast: true },
          onUpdate(v, gg, dt, bf) { bf.data.tick += dt; if (bf.data.tick >= 0.5) { bf.data.tick -= 0.5; gg.heal(u, v, 15 + 10 * rank + v.st.ap * 0.15, true); } },
        });
        g.emit({ type: 'fx', t: g.time, fx: 'meditate', unit: u.id, theme: u.def.theme });
      },
      retreat(g, u) { return u.cc.canCast && u.hp < u.st.maxHp * 0.6 ? { score: 0.7 } : null; },
    },
    {
      key: 'E', name: '无极剑道', maxRank: 5, cd: [28, 27, 26, 25, 24], cost: [0, 0, 0, 0, 0], range: 0, aim: 'none', windup: 0,
      desc: (r) => `被动：普攻附带 ${ED[r - 1]} + 15% 额外攻击力的真实伤害。主动：5 秒内攻击力 +12%，这份真实伤害翻倍`,
      cast(g, u, aim, rank) {
        g.buff(u, { id: 'yiE', dur: 5, src: u, data: { rank }, mods: { adMult: 1.12 }, onAttack(v, gg, t, ctx, bf) { ctx.bonus.push({ amount: ED[bf.data.rank - 1] + bAD(v) * 0.15, type: 'true' }); } });
        g.emit({ type: 'fx', t: g.time, fx: 'empower', unit: u.id, spell: 2 });
      },
      ai(g, u, rank, T) { return T && Math.hypot(T.x - u.x, T.z - u.z) < 420 ? { score: 0.75 } : null; },
    },
    {
      key: 'R', name: '高原血战', maxRank: 3, cd: [90, 80, 70], cost: [100, 100, 100], range: 0, aim: 'none', windup: 0,
      desc: (r) => `7 秒内移动速度 +${Math.round(RM[r - 1] * 100)}%、攻击速度 +${Math.round(RA[r - 1] * 100)}%，并且免疫减速；击杀或助攻会让时间回到 7 秒`,
      cast(g, u, aim, rank) {
        g.buff(u, { id: 'yiR', dur: 7, src: u, mods: { msMult: 1 + RM[rank - 1], asMult: 1 + RA[rank - 1], slowImmune: true } });
        g.emit({ type: 'fx', t: g.time, fx: 'yiR', unit: u.id, theme: u.def.theme });
      },
      ai(g, u, rank, T) { return T && Math.hypot(T.x - u.x, T.z - u.z) < 700 && T.hp / T.st.maxHp < 0.8 ? { score: 0.85 } : null; },
    },
  ],
  build: ['doransBlade', 'greaves', 'botrk', 'phantomDancer', 'infinityEdge', 'guardianAngel', 'bloodthirster'],
  levelOrder: 'QEW',
  summoners: ['snowball', 'flash'],
};
