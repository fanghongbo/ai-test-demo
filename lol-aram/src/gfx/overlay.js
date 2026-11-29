// 贴在 3D 画面上的一层 2D：血条、蓝条、等级、名字、飘字（伤害 / 治疗 / 金币）、施法条、控制状态、范围指示、鼠标悬停的高亮
import { shieldOf } from '../core/buffs.js';
import { xpToNext } from '../core/stats.js';

const CJK = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
const FONT = (size, weight = 600) => `${weight} ${size}px ${CJK}`;

export function createOverlay(canvas, app) {
  const ctx = canvas.getContext('2d');
  const numbers = [];
  const st = { w: 1, h: 1, dpr: 1 };
  const tmp = {}, tmp2 = {};
  let session = null;

  function resize() {
    const r = canvas.getBoundingClientRect();
    st.dpr = Math.min(2, window.devicePixelRatio || 1);
    st.w = r.width; st.h = r.height;
    canvas.width = Math.round(r.width * st.dpr); canvas.height = Math.round(r.height * st.dpr);
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  /** 世界里的一个点 → 画布像素。y 是离地高度（米） */
  function proj(x, z, y = 0, out = tmp) { return session.cam.toScreen(x / 100, y, z / 100, out); }

  function bar(px, py, w, h, frac, color, shield = 0, bg = 'rgba(6,8,14,0.82)') {
    const x = Math.round(px - w / 2), y = Math.round(py);
    ctx.fillStyle = bg;
    ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, Math.max(0, Math.round(w * Math.min(1, frac))), h);
    if (shield > 0) { ctx.fillStyle = 'rgba(225,238,255,0.95)'; const a = Math.round(w * Math.min(1, frac)); ctx.fillRect(x + a, y, Math.max(0, Math.round(w * Math.min(0.6, shield / 1000))), h); }
  }
  function text(str, x, y, size, color, align = 'center', weight = 600, stroke = true) {
    ctx.font = FONT(size, weight); ctx.textAlign = align; ctx.textBaseline = 'middle';
    if (stroke) { ctx.lineWidth = Math.max(2, size * 0.22); ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineJoin = 'round'; ctx.strokeText(str, x, y); }
    ctx.fillStyle = color; ctx.fillText(str, x, y);
  }

  function drawUnit(u, rigScale) {
    const top = u.kind === 'turret' ? 7.6 : u.kind === 'nexus' ? 7.4 : u.kind === 'boss' ? 4.6 : u.kind === 'pet' ? 2.6 : 2.5 * (rigScale || 1), p = proj(u.px ?? u.x, u.pz ?? u.z, top);
    const base = proj(u.px ?? u.x, u.pz ?? u.z, 0, tmp2);
    if (!p.front || Math.abs(base.nx) > 1.02 || Math.abs(base.ny) > 1.02) return;      // 人已经在画面外了，头顶的条就别探进来
    const k = Math.max(0.8, Math.min(1.25, st.h / 720)), team = u.team, self = u.isPlayer;
    if (u.kind === 'champ') {
      const w = 88 * k, h = 9 * k, color = self ? '#3ddc5a' : team === 0 ? '#2f8fff' : '#e0302a';
      bar(p.x, p.y, w, h, u.hp / u.st.maxHp, color, shieldOf(u));
      // 等级徽章
      const r = 9 * k;
      ctx.beginPath(); ctx.arc(p.x - w / 2 - r * 0.2, p.y + h / 2, r, 0, Math.PI * 2); ctx.fillStyle = '#0b1020'; ctx.fill(); ctx.lineWidth = 1.4; ctx.strokeStyle = color; ctx.stroke();
      text(String(u.level), p.x - w / 2 - r * 0.2, p.y + h / 2 + 0.5, 11 * k, '#f2f5fa');
      // 名字
      text(u.name, p.x, p.y - 9 * k, 12 * k, self ? '#eafff0' : team === 0 ? '#cfe6ff' : '#ffd9d4');
      if (u.level < 18) {                                   // 经验条：血条底下细细的一条
        ctx.fillStyle = 'rgba(6,8,14,0.7)'; ctx.fillRect(p.x - w / 2, p.y + h + 1.5, w, 3 * k);
        ctx.fillStyle = '#3f7fff'; ctx.fillRect(p.x - w / 2, p.y + h + 1.5, w * (u.xp / xpToNext(u.level)), 3 * k);
      }
      // 控制
      const tags = [];
      if (u.cc.stun) tags.push('眩晕'); if (u.cc.air) tags.push('击飞'); if (u.cc.root) tags.push('定身'); if (u.cc.silenced) tags.push('沉默');
      if (tags.length) text(tags.join(' '), p.x, p.y - 23 * k, 12 * k, '#ffe36a', 'center', 700);
      if (u.annieReady && u.team === 0) text('晕', p.x + w / 2 + 10 * k, p.y + h / 2, 12 * k, '#ffb347');
    } else if (u.kind === 'minion' || u.kind === 'pet') {
      if (u.hp < u.st.maxHp || u.kind === 'pet') bar(p.x, p.y, (u.kind === 'pet' ? 54 : 30) * k, (u.kind === 'pet' ? 5 : 3.5) * k, u.hp / u.st.maxHp, team === 0 ? '#2f8fff' : '#e0302a');
    } else if (u.kind === 'turret' || u.kind === 'nexus' || u.kind === 'boss') {
      if (!u.alive) return;
      const w = (u.kind === 'nexus' ? 110 : 84) * k, h = 8 * k;
      bar(p.x, p.y, w, h, u.hp / u.st.maxHp, team === 2 ? '#ff9a2a' : team === 0 ? '#2f8fff' : '#e0302a');
      text(`${Math.ceil(u.hp)} / ${u.st.maxHp}`, p.x, p.y + h / 2 + 0.5, 10 * k, '#fff');
      if (u.kind === 'turret' && !u.vulnerable) text('无敌', p.x, p.y - 10 * k, 12 * k, '#ffe36a', 'center', 700);
    }
    // 施法条 / 回城条
    if (u.cast && u.cast.total >= 0.45 && u.alive) {
      const q = proj(u.px ?? u.x, u.pz ?? u.z, 0.05), w = 70 * k, frac = 1 - u.cast.t / u.cast.total;
      if (q.front) { ctx.fillStyle = 'rgba(6,8,14,0.8)'; ctx.fillRect(q.x - w / 2 - 1, q.y - 4, w + 2, 7); ctx.fillStyle = u.team === 0 ? '#5fc2ff' : '#ff7a5a'; ctx.fillRect(q.x - w / 2, q.y - 3, w * frac, 5); }
    }
    if (u.recall && u.alive) {
      const left = u.recall.until - session.game.time, q = proj(u.px ?? u.x, u.pz ?? u.z, 0.05), w = 70 * k, total = 8;
      if (q.front) { ctx.fillStyle = 'rgba(6,8,14,0.8)'; ctx.fillRect(q.x - w / 2 - 1, q.y - 4, w + 2, 9); ctx.fillStyle = '#7fd4ff'; ctx.fillRect(q.x - w / 2, q.y - 3, w * (1 - left / total), 7); text(`回城 ${left.toFixed(1)}`, q.x, q.y - 12 * k, 11 * k, '#cfefff'); }
    }
  }

  // 范围指示：一个圈（技能射程 / 普攻射程）、一条直线、一个扇形
  function poly(points, fill, stroke) {
    ctx.beginPath();
    points.forEach(([x, y], i) => { if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.6; ctx.stroke(); }
  }
  function circlePts(cx, cz, r) { const out = []; for (let i = 0; i < 56; i++) { const a = i / 56 * Math.PI * 2, p = proj(cx + Math.cos(a) * r, cz + Math.sin(a) * r, 0.05, {}); out.push([p.x, p.y]); } return out; }

  function drawIndicators(input) {
    const h = session.hero, g = session.game;
    if (!h || !h.alive) return;
    const blue = 'rgba(120,190,255,0.16)', blueS = 'rgba(170,220,255,0.9)';
    if (input.st.aMove) poly(circlePts(h.x, h.z, h.st.range), blue, blueS);
    const armed = input.armed;
    if (!armed) return;
    const sp = h.def.spells[armed.i], range = typeof sp.range === 'function' ? sp.range(h) : sp.range, m = input.ground();
    if (sp.aim === 'point' || sp.aim === 'unit') poly(circlePts(h.x, h.z, range), blue, blueS);
    if (sp.aim === 'point' && m) poly(circlePts(m.x * 100, m.z * 100, (sp.radius ?? 200)), 'rgba(255,255,255,0.2)', 'rgba(255,255,255,0.9)');
    if (sp.aim === 'direction' && m && range < 5000) {                              // 直线技能：从英雄到鼠标方向的一条带子
      const a = Math.atan2(m.z * 100 - h.z, m.x * 100 - h.x), w = (sp.width ?? 120), L = Math.min(range, 3000), pts = [];
      for (const [r, s] of [[0, -1], [L, -1], [L, 1], [0, 1]]) { const p = proj(h.x + Math.cos(a) * r - Math.sin(a) * w * s, h.z + Math.sin(a) * r + Math.cos(a) * w * s, 0.05, {}); pts.push([p.x, p.y]); }
      poly(pts, blue, blueS);
    }
  }

  function drawNumbers(dt) {
    for (let i = numbers.length - 1; i >= 0; i--) {
      const n = numbers[i];
      n.t += dt;
      if (n.t > n.life) { numbers.splice(i, 1); continue; }
      const k = n.t / n.life, p = proj(n.x, n.z, n.y + k * 1.1, {});
      if (!p.front) continue;
      ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      text(n.text, p.x + n.dx * k, p.y, n.size * (k < 0.12 ? 1.5 - k * 4 : 1), n.color, 'center', 700);
    }
    ctx.globalAlpha = 1;
  }

  function onEvent(e) {
    const g = session.game, h = session.hero, add = (u, text, color, size = 17, y = 2.2) => { if (numbers.length > 90) numbers.shift(); numbers.push({ x: u.x, z: u.z, y, text, color, size, t: 0, life: 1.1, dx: (Math.random() - 0.5) * 40 }); };
    if (e.type === 'dmg' && h && e.src === h.id && e.amount > 0 && e.kind !== 'true') { const t = g.byId(e.target) || { x: e.x, z: e.z }; add(t, String(e.amount), e.kind === 'magic' ? '#7fc0ff' : e.kind === 'physical' ? '#ff6a3a' : '#fff', e.crit ? 24 : 16); }
    if (e.type === 'dmg' && h && e.src === h.id && e.kind === 'true' && e.amount > 0) add(g.byId(e.target) || { x: e.x, z: e.z }, String(e.amount), '#fff', e.crit ? 24 : 16);
    if (e.type === 'dmg' && h && e.target === h.id && e.absorbed > 0 && e.amount === 0) add(h, `护盾 ${e.absorbed}`, '#cfe8ff', 14);
    if (e.type === 'heal' && e.target === h?.id && e.amount >= 8) { const u = g.byId(e.target); if (u && u.alive) add(u, `+${e.amount}`, '#5dff86', 15); }
    if (e.type === 'gold' && e.unit === h?.id && e.kind !== 'passive') add(h, `+${e.amount}`, '#ffd84a', e.kind === 'kill' ? 22 : 14, 1.6);
    if (e.type === 'levelup' && e.unit === h?.id) add(h, `升级！${e.level}`, '#ffe36a', 20, 2.6);
    if (e.type === 'minionDeath' && h && e.by === h.id && e.gold) add({ x: e.x, z: e.z }, `+${e.gold}`, '#ffd84a', 13, 0.6);
  }

  function update(dt, input) {
    const w = st.w, h = st.h;
    ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!session) return;
    const g = session.game;
    drawIndicators(input);
    // 鼠标底下的单位：脚下一圈白
    const over = input && input.st.enabled ? input.pick() : null;
    if (over && !over.static) { const o = proj(over.px ?? over.x, over.pz ?? over.z, 0.05, {}); ctx.beginPath(); ctx.ellipse(o.x, o.y, 30, 15, 0, 0, Math.PI * 2); ctx.strokeStyle = over.team === 0 ? 'rgba(170,220,255,0.9)' : 'rgba(255,120,100,0.9)'; ctx.lineWidth = 1.6; ctx.stroke(); }
    for (const u of g.units) {
      if (!u.alive && u.kind !== 'champ') continue;
      if (u.kind === 'champ' && !u.alive) continue;
      if (u.team !== 0 && !u.isPlayer && u.vis && !u.vis[0] && u.kind !== 'turret' && u.kind !== 'nexus') continue;
      drawUnit(u, u.isPlayer ? 1.1 : 1);
    }
    drawNumbers(dt);
  }

  return { resize, update, onEvent, numbers, setSession(s) { session = s; }, proj, ctx };
}
