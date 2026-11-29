// 增益 / 减益和控制。每个增益是一张记录：id、来源、到期时间、属性修正（mods）、控制种类（cc）、护盾、各种钩子。
// 同一个单位身上同一个 id 只留一条：再来一次就刷新时长
let seq = 0;

export function addBuff(g, u, spec) {
  let bf = u.buffs.get(spec.id);
  const shield = spec.shield ? { amt: spec.shield.amt, magicOnly: !!spec.shield.magicOnly } : null;
  if (bf) {
    for (const k in spec) if (k !== 'shield') bf[k] = spec[k];
    bf.until = g.time + spec.dur;
    if (shield) bf.shield = { amt: Math.max(bf.shield ? bf.shield.amt : 0, shield.amt), magicOnly: shield.magicOnly };
  } else {
    bf = { uid: ++seq, start: g.time, ...spec, until: g.time + spec.dur };
    if (shield) bf.shield = shield;
    u.buffs.set(spec.id, bf);
  }
  u.dirty = true; u.buffVer = (u.buffVer || 0) + 1;
  return bf;
}

export function removeBuff(g, u, id, expire = true) {
  const bf = u.buffs.get(id);
  if (!bf) return;
  u.buffs.delete(id);
  u.dirty = true; u.buffVer = (u.buffVer || 0) + 1;
  if (expire && bf.onExpire) bf.onExpire(u, g, bf);
}

export function clearBuffs(g, u) {
  for (const [id] of u.buffs) removeBuff(g, u, id, false);
  u.dirty = true;
}

export function hasBuff(u, id) { return u.buffs.has(id); }

export function shieldOf(u, magicOnly = false) {
  let sum = 0;
  for (const bf of u.buffs.values()) if (bf.shield && (!magicOnly || bf.shield.magicOnly)) sum += bf.shield.amt;
  return sum;
}

export function updateBuffs(g, dt) {
  for (const u of g.units) {
    if (!u.buffs.size) continue;
    for (const [id, bf] of [...u.buffs]) {
      if (u.buffs.get(id) !== bf) continue;
      if (bf.onUpdate) bf.onUpdate(u, g, dt, bf);
      if (u.buffs.get(id) === bf && g.time >= bf.until) removeBuff(g, u, id);
    }
  }
}

export function updateCC(u) {
  let stun = false, root = false, air = false, silence = false, blind = false, slow = 0, h = 0;
  for (const bf of u.buffs.values()) {
    switch (bf.cc) {
      case 'stun': stun = true; break;
      case 'root': root = true; break;
      case 'air': air = true; h = Math.max(h, bf.data?.h || 180); break;
      case 'silence': silence = true; break;
      case 'blind': blind = true; break;
      case 'slow': slow = Math.max(slow, bf.data.pct); break;
      default: break;
    }
  }
  const s = u.st, c = u.cc;
  c.stun = stun; c.root = root; c.air = air; c.airH = h; c.blind = blind;
  c.held = stun || air || !!s.noMove;
  c.canMove = !c.held;
  c.canAttack = !c.held && !s.noAttack;
  c.canCast = !c.held && !silence && !s.noCast && !s.silenced;
  c.canDash = !c.held && !root && !silence;
  c.slow = s.slowImmune ? 0 : slow * (1 - s.slowResist);
  c.silenced = silence;
}

export function interruptAction(g, t, o = {}) {
  if ((o.cast ?? true) && t.cast) { t.cast = null; g.events.push({ type: 'castCancel', t: g.time, unit: t.id }); }
  if ((o.dash ?? true) && t.dash && !t.dash.unstoppable) { const d = t.dash; t.dash = null; if (d.onCancel) d.onCancel(t, g); g.events.push({ type: 'dashEnd', t: g.time, unit: t.id }); }
}

export function interruptChannel(g, t) {
  for (const [id, bf] of [...t.buffs]) if (bf.channel) removeBuff(g, t, id);
}

// 上控制。dur 在控制型上面会被韧性缩短（击飞不吃韧性）；法术护盾挡下一次敌方的技能（伤害和控制一起挡）
export function applyCC(g, t, kind, dur, src, o = {}) {
  if (!t.alive || !(dur > 0) || t.st.invulnerable) return false;
  const hostile = !src || src.team !== t.team;
  if (hostile && (t.st.ccImmune || t.st.unstoppable)) return false;
  if (hostile && t.shieldBlockUntil > g.time) return false;
  if (hostile && t.st.spellshield && !o.basic) { consumeSpellShield(g, t); return false; }
  const id = o.id || `${kind}_${src ? src.id : 0}`;
  if (kind === 'slow') {
    addBuff(g, t, { id, src, dur, cc: 'slow', data: { pct: o.pct } });
  } else {
    if (kind !== 'air') dur *= 1 - t.st.tenacity;
    addBuff(g, t, { id, src, dur, cc: kind, data: o.data, onExpire: o.onExpire });
    // 眩晕 / 击飞打断手里的动作；束缚只打断冲刺，不打断施法
    if (kind === 'stun' || kind === 'air' || kind === 'taunt') interruptAction(g, t);
    else if (kind === 'root') interruptAction(g, t, { cast: false });
    if (kind === 'stun' || kind === 'air' || kind === 'silence' || kind === 'taunt') { interruptChannel(g, t); cancelRecall(g, t); }
  }
  g.events.push({ type: 'cc', t: g.time, unit: t.id, kind, dur, src: src ? src.id : null });
  return true;
}

export function consumeSpellShield(g, t) {
  for (const [id, bf] of t.buffs) {
    if (bf.grants?.includes('spellshield')) {
      bf.grants = bf.grants.filter((x) => x !== 'spellshield');
      if (!bf.mods) bf.mods = {};
      bf.mods.spellshield = false;
    }
  }
  t.shieldBlockUntil = g.time + 0.08;
  t.dirty = true;
  g.events.push({ type: 'spellshield', t: g.time, unit: t.id });
}

export function cancelRecall(g, t) {
  if (!t.recall) return;
  t.recall = null;
  g.events.push({ type: 'recallEnd', t: g.time, unit: t.id, done: false });
}

export function stopAction(g, t) {
  t.order = null;
  interruptAction(g, t);
  cancelRecall(g, t);
}
