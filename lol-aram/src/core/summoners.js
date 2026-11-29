// 召唤师技能：瞬发，不占施法动作。每人带两个（D / F）
import { toward } from './geom.js';
import { removeBuff } from './buffs.js';

export const SUMMONERS = {
  flash: { name: '闪现', cd: 300, range: 400, aim: 'point', desc: '朝指定方向瞬移一小段距离。被定住或束缚时用不了' },
  snowball: { name: '标记雪球', cd: 80, range: 1600, aim: 'point', desc: '扔出雪球。命中敌人后标记 4 秒，这段时间里再按一次就冲到它身边，冷却减半' },
  heal: { name: '治疗术', cd: 120, aim: 'none', desc: '给自己和附近的队友回血，并短暂加速' },
  barrier: { name: '屏障', cd: 120, aim: 'none', desc: '给自己 2 秒护盾' },
  ignite: { name: '点燃', cd: 90, range: 600, aim: 'unit', desc: '持续灼烧一个敌方英雄 5 秒，并削减它的治疗' },
  ghost: { name: '疾跑', cd: 150, aim: 'none', desc: '加速 10 秒，免疫减速' },
  cleanse: { name: '净化', cd: 150, aim: 'none', desc: '解除身上的控制（击飞除外）' },
  exhaust: { name: '虚弱', cd: 150, range: 650, aim: 'unit', desc: '减速一个敌方英雄，并降低它造成的伤害' },
};

export function castSummoner(g, u, slot, aim = {}) {
  const s = u.sum[slot];
  if (!s || !u.alive || g.time < s.cd) return false;
  const def = SUMMONERS[s.id];
  if (s.id === 'snowball' && u.snow) {
    const t = u.snow.target;
    delete u.snow;
    if (t && t.alive && !t.st.untargetable && Math.hypot(t.x - u.x, t.z - u.z) < 2300) {
      g.dashTo(u, t.x, t.z, { speed: 2300, ghost: true, kind: 'snowdash' });
      g.emit({ type: 'summoner', t: g.time, unit: u.id, slot, id: 'snowdash', x: t.x, z: t.z });
    }
    return true;
  }
  const held = u.cc.held || u.cc.root;
  if (!u.cc.canCast || (s.id === 'flash' && held) || u.st.noCast) return false;
  let fx = null, fz = null;
  switch (s.id) {
    case 'flash': {
      const [x, z] = toward(u.x, u.z, aim.x ?? u.x + Math.cos(u.facing) * 400, aim.z ?? u.z + Math.sin(u.facing) * 400, def.range);
      [fx, fz] = [x, z];
      u.dash = null;
      g.blink(u, x, z);
      break;
    }
    case 'snowball': {
      const [x, z] = toward(u.x, u.z, aim.x ?? u.x + Math.cos(u.facing) * 1600, aim.z ?? u.z + Math.sin(u.facing) * 1600, def.range);
      const dx = x - u.x, dz = z - u.z, L = Math.hypot(dx, dz) || 1;
      fx = x; fz = z;
      g.missile({
        kind: 'line', owner: u, team: u.team, x: u.x, z: u.z, dx: dx / L, dz: dz / L, speed: 2400, range: def.range, width: 50, champsOnly: true, vis: { shape: 'snowball' },
        onHit(t) {
          g.dmg(u, t, 15 + 2 * u.level, 'true', { proc: true });
          u.snow = { target: t };
          s.cd = g.time + def.cd / 2;
          g.buff(t, { id: 'snowmark', src: u, dur: 4, onExpire(v, gg, bf) { if (u.snow && u.snow.target === v) delete u.snow; } });
          g.emit({ type: 'mark', t: g.time, unit: u.id, target: t.id, kind: 'snow' });
        },
      });
      break;
    }
    case 'heal': {
      const amt = 90 + 14 * u.level;
      g.heal(u, u, amt, true);
      fx = u.x; fz = u.z;
      for (const a of g.alliesAround(u.x, u.z, 850, u.team, { champsOnly: true })) if (a !== u) { g.heal(u, a, amt * 0.5, true); g.buff(a, { id: 'healSum', src: u, dur: 1, mods: { msMult: 1.3 } }); }
      break;
    }
    case 'barrier': g.shield(u, 90 + 22 * u.level, 2); fx = u.x; fz = u.z; break;
    case 'ignite': {
      const t = aim.target;
      if (!t || t.kind !== 'champ' || !g.attackable(u, t) || Math.hypot(t.x - u.x, t.z - u.z) > def.range + t.r) return false;
      fx = t.x; fz = t.z;
      const per = (70 + 15 * u.level) / 10;
      g.buff(t, {
        id: 'ignite', src: u, dur: 5, data: { tick: 0 },
        onUpdate(v, gg, dt, bf) { bf.data.tick += dt; if (bf.data.tick >= 0.5) { bf.data.tick -= 0.5; gg.dmg(u, v, per, 'true', { proc: true, dot: true }); } },
      });
      g.grievous(t, 5, u);
      g.emit({ type: 'ignite', t: g.time, unit: u.id, target: t.id, dur: 5 });
      break;
    }
    case 'ghost': g.buff(u, { id: 'ghost', dur: 10, src: u, mods: { msMult: 1.24, slowImmune: true } }); fx = u.x; fz = u.z; break;
    case 'cleanse': {
      let n = 0;
      for (const [id, bf] of [...u.buffs]) if (bf.cc && bf.cc !== 'air' && bf.src !== u && bf.src?.team !== u.team) { removeBuff(g, u, id); n++; }
      fx = u.x; fz = u.z;
      g.buff(u, { id: 'cleanse', dur: 3, src: u, mods: { tenacity: 0.65 } });
      if (!n) s.cd = g.time + def.cd / 2;
      break;
    }
    case 'exhaust': {
      const t = aim.target;
      if (!t || t.kind !== 'champ' || !g.attackable(u, t) || Math.hypot(t.x - u.x, t.z - u.z) > def.range + t.r) return false;
      fx = t.x; fz = t.z;
      g.buff(t, { id: 'exhaust', src: u, dur: 3, cc: 'slow', data: { pct: 0.3 }, mods: { dmgOut: 0.6 } });
      break;
    }
    default: return false;
  }
  s.cd = g.time + def.cd;
  g.emit({ type: 'summoner', t: g.time, unit: u.id, slot, id: s.id, x: fx, z: fz });
  return true;
}
