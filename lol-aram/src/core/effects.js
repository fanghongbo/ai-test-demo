// 场上的东西：飞行物（直线技能、追踪的普攻、去而复返的护盾）、地面区域、风墙、陷阱
import { segDist, segCross, clampMap, angleDiff } from './geom.js';

let seq = 0;

export function fireMissile(g, spec) {
  const m = { uid: ++seq, kind: 'line', pierce: 1, width: 30, hit: new Set(), traveled: 0, age: 0, vis: { shape: 'orb' }, ...spec };
  g.missiles.push(m);
  g.events.push({ type: 'missile', t: g.time, id: m.uid, x: m.x, z: m.z, dx: m.dx, dz: m.dz, range: m.range, speed: m.speed, vis: m.vis, kind: m.kind, team: m.team, owner: m.owner ? m.owner.id : null });
  return m;
}

// 雪橇不是能打的东西
const real = (t) => t.alive && !!t.st && t.kind !== 'sled' && !t.st.untargetable;

function canHit(g, m, t) {
  if (!real(t) || m.hit.has(t.id)) return false;
  if (m.ally) return t !== m.owner && t.team === m.team && t.kind === 'champ';
  if (t.team === m.team) return false;
  if (t.kind === 'turret' || t.kind === 'nexus') return !!m.hitStructures;
  if (m.champsOnly) return t.kind === 'champ';
  return true;
}

export function updateMissiles(g, dt) {
  for (let i = g.missiles.length - 1; i >= 0; i--) {
    const m = g.missiles[i];
    m.age += dt;
    let dead = false, reached = false;
    if (m.kind === 'homing') {
      const t = m.target;
      if (!t || !t.alive) dead = true;
      else {
        const dx = t.x - m.x, dz = t.z - m.z, d = Math.hypot(dx, dz) || 1, step = m.speed * dt;
        const nx = m.x + (dx / d) * Math.min(step, d), nz = m.z + (dz / d) * Math.min(step, d);
        if (m.throughWalls ? false : wallBlock(g, m, nx, nz)) dead = true;
        else if (step >= d - t.r * 0.3) { m.x = nx; m.z = nz; if (m.onHit) m.onHit(t, m); dead = reached = true; }
        else { m.x = nx; m.z = nz; m.dx = dx / d; m.dz = dz / d; }
      }
    } else {
      const o = m.owner, back = m.kind === 'orbit' && (m.back || !o || !o.alive);
      let tx, tz;
      if (back) {
        if (!o || !o.alive) dead = true;
        else { tx = o.x; tz = o.z; if (!m.back) { m.back = true; m.hit.clear(); } }
      } else if (m.kind === 'orbit') { tx = m.tx; tz = m.tz; }
      if (!dead && m.kind !== 'orbit') {
        const nx = m.x + m.dx * m.speed * dt, nz = m.z + m.dz * m.speed * dt;
        if (!m.throughWalls && wallBlock(g, m, nx, nz)) dead = true;
        if (!dead) {
          for (const t of g.units) {
            if (!canHit(g, m, t) || segDist(t.x, t.z, m.x, m.z, nx, nz) > m.width + t.r) continue;
            m.hit.add(t.id);
            if (m.onHit && m.onHit(t, m) === false) continue;
            m.pierce--;
            if (m.pierce <= 0) { m.x = t.x; m.z = t.z; dead = reached = true; break; }
          }
        }
        if (!dead) { m.traveled += m.speed * dt; m.x = nx; m.z = nz; if (m.traveled >= m.range) dead = reached = true; }
      } else if (!dead) {
        const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz), step = m.speed * dt;
        if (step >= d) {
          m.x = tx; m.z = tz;
          if (back) { if (m.onHit) m.onHit(o, m); dead = reached = true; }
          else if (m.onArrive) m.onArrive(m);
        } else { m.x += (dx / d) * step; m.z += (dz / d) * step; m.dx = dx / d; m.dz = dz / d; }
        if (!back) for (const t of g.units) if (canHit(g, m, t) && Math.hypot(t.x - m.x, t.z - m.z) <= m.width + t.r) { m.hit.add(t.id); if (m.onHit) m.onHit(t, m); }
      }
    }
    if (m.age > (m.maxTime || 8)) dead = true;
    if (dead) {
      g.missiles.splice(i, 1);
      if (reached && m.onEnd) m.onEnd(m);
      g.events.push({ type: 'missileEnd', t: g.time, id: m.uid, x: m.x, z: m.z, reached });
    }
  }
}

function wallBlock(g, m, nx, nz) {
  for (const w of g.walls) {
    if (w.team === m.team) continue;
    if (segCross(m.x, m.z, nx, nz, w.x0, w.z0, w.x1, w.z1)) { g.events.push({ type: 'wallBlock', t: g.time, x: m.x, z: m.z }); return true; }
  }
  return false;
}

export function inZone(z, t) {
  const s = z.shape || { type: 'circle', r: z.r };
  if (s.type === 'circle') return Math.hypot(t.x - z.x, t.z - z.z) <= s.r + t.r * 0.5;
  if (s.type === 'line') return segDist(t.x, t.z, s.x0, s.z0, s.x1, s.z1) <= s.w + t.r * 0.5;
  if (s.type === 'cone') {
    const dx = t.x - z.x, dz = t.z - z.z;
    if (Math.hypot(dx, dz) > s.range + t.r) return false;
    return Math.abs(angleDiff(Math.atan2(dz, dx), Math.atan2(s.dz, s.dx))) <= s.angle;
  }
  return false;
}

export function addZone(g, spec) {
  const z = { uid: ++seq, tick: 0.5, acc: 0, inside: new Set(), shape: { type: 'circle', r: spec.r }, ...spec, until: g.time + (spec.dur ?? 1) };
  delete z.dur;
  g.zones.push(z);
  g.events.push({ type: 'zone', t: g.time, id: z.uid, x: z.x, z: z.z, shape: z.shape, vis: z.vis, dur: z.until - g.time, team: z.team });
  return z;
}

export function zoneHits(g, z) {
  const out = [];
  for (const t of g.units) {
    if (!real(t)) continue;
    if (z.ally ? t.team !== z.team : t.team === z.team) continue;
    if (t.kind === 'turret' || t.kind === 'nexus') continue;
    if (z.champsOnly && t.kind !== 'champ') continue;
    if (inZone(z, t)) out.push(t);
  }
  return out;
}

export function updateZones(g, dt) {
  for (let i = g.zones.length - 1; i >= 0; i--) {
    const z = g.zones[i];
    if (z.follow && z.follow.alive) { z.x = z.follow.x; z.z = z.follow.z; }
    z.acc += dt;
    const now = zoneHits(g, z);
    for (const t of now) if (!z.inside.has(t.id)) { z.inside.add(t.id); if (z.onEnter) z.onEnter(t, z); }
    for (const id of [...z.inside]) if (!now.some((t) => t.id === id)) z.inside.delete(id);
    if (z.onTick && z.acc >= z.tick) { z.acc = 0; z.onTick(now, z); }
    if (g.time >= z.until || z.dead) {
      g.zones.splice(i, 1);
      if (z.onExpire) z.onExpire(z);
      g.events.push({ type: 'zoneEnd', t: g.time, id: z.uid });
    }
  }
}

export function addWall(g, spec) {
  const w = { uid: ++seq, ...spec, until: g.time + spec.dur };
  g.walls.push(w);
  g.events.push({ type: 'wall', t: g.time, id: w.uid, x0: w.x0, z0: w.z0, x1: w.x1, z1: w.z1, vis: w.vis, dur: spec.dur, team: w.team });
  return w;
}

export function updateWalls(g) {
  for (let i = g.walls.length - 1; i >= 0; i--) if (g.time >= g.walls[i].until) { g.events.push({ type: 'wallEnd', t: g.time, id: g.walls[i].uid }); g.walls.splice(i, 1); }
}

export function addTrap(g, spec) {
  const tr = { uid: ++seq, r: 110, triggerOn: 'champ', arm: 1, ...spec, armAt: g.time + (spec.arm ?? 1), until: g.time + spec.dur };
  [tr.x, tr.z] = clampMap(tr.x, tr.z);
  g.traps.push(tr);
  g.events.push({ type: 'trap', t: g.time, id: tr.uid, x: tr.x, z: tr.z, r: tr.r, vis: tr.vis, team: tr.team });
  return tr;
}

export function updateTraps(g) {
  for (let i = g.traps.length - 1; i >= 0; i--) {
    const tr = g.traps[i];
    if (g.time >= tr.until) { g.traps.splice(i, 1); g.events.push({ type: 'trapEnd', t: g.time, id: tr.uid }); continue; }
    if (g.time < tr.armAt) continue;
    for (const t of g.units) {
      if (!real(t) || t.team === tr.team) continue;
      if (tr.triggerOn === 'champ' ? t.kind !== 'champ' : (t.kind !== 'champ' && t.kind !== 'minion' && t.kind !== 'pet')) continue;
      if (Math.hypot(t.x - tr.x, t.z - tr.z) > tr.r + t.r * 0.5) continue;
      if (tr.onTrigger && tr.onTrigger(t, tr) !== false) { g.traps.splice(i, 1); g.events.push({ type: 'trapEnd', t: g.time, id: tr.uid }); }
      break;
    }
  }
}

export function updateDashes(g, dt) {
  for (const u of g.units) {
    const d = u.dash;
    if (!d) continue;
    const step = Math.min(d.speed * dt, d.left);
    u.x += d.dx * step; u.z += d.dz * step; d.left -= step;
    u.facing = Math.atan2(d.dz, d.dx);
    if (d.onUpdate) d.onUpdate(u, g);
    if (d === u.dash && d.left <= 0.01) {
      u.dash = null;
      if (d.onEnd) d.onEnd(u, g);
      g.events.push({ type: 'dashEnd', t: g.time, unit: u.id, x: u.x, z: u.z });
    }
  }
}
