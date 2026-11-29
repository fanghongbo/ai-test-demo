// 游戏里的界面：底部的血条 / 技能 / 召唤师技能 / 装备，小地图，击杀播报，公告，海克斯事件横幅，战绩板，商店，死亡遮罩
import { ITEMS, SHOP_TAGS } from '../core/items.js';
import { SUMMONERS } from '../core/summoners.js';
import { priceFor, buyItem, sellItem } from '../core/shop.js';
import { halfWidthAt, MAP } from '../core/const.js';
import { spellIcon, itemIcon, summonerIcon, blankIcon } from './icons.js';
import { CHAMPS } from '../core/champions/index.js';
import { TEAM_CSS } from '../gfx/materials.js';

const $ = (id) => document.getElementById(id);
const mm = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const MULTI = ['', '', '双杀', '三杀', '四杀', '五杀'], SPREE = ['', '', '', '大杀特杀', '主宰比赛', '无人能挡', '横扫千军', '超神'];
const spname = (sp) => (typeof sp === 'function' ? sp() : sp);

export function createHUD(app, audio) {
  const root = $('hud'), tip = $('tip'), abilities = $('abilities'), sumsEl = $('sums'), itemsEl = $('items');
  const mmCanvas = $('minimap'), mmx = mmCanvas.getContext('2d');
  let session = null, hero = null, ui = null, toastT = 0, annT = 0, boardOn = false, shopOn = false, shopTab = 'rec', feed = [];
  const CSS = TEAM_CSS;

  function el(tag, cls, parent) { const e = h(tag, cls); parent.appendChild(e); return e; }

  /** 开一局：按英雄重建底栏 */
  function show(s) {
    session = s; hideAll();
    root.hidden = false;
    hero = s.hero;
    ui = { ab: [], sum: [], item: [], hpTrail: 1, hpTrailAt: -1 };
    abilities.innerHTML = ''; sumsEl.innerHTML = ''; itemsEl.innerHTML = '';
    for (let i = 0; i < 4; i++) {
      const b = el('button', '', abilities);
      b.appendChild(hero.def.spells[i].icon || (hero.def.spells[i].icon = spellIcon(hero.def, i, 64)));
      const pips = el('div', 'pips', b);
      for (let k = 0; k < hero.def.spells[i].maxRank; k++) pips.appendChild(h('i'));
      b.appendChild(h('span', 'cd')); b.appendChild(h('span', 'cdt')); b.appendChild(h('span', 'key', 'QWER'[i]));
      b.addEventListener('click', () => { if (session.game.levelUp(hero, i)) audio?.ui?.('level'); });
      b.addEventListener('pointerenter', () => tipSpell(i, b)); b.addEventListener('pointerleave', hideTip);
      ui.ab.push({ b, cd: b.querySelector('.cd'), cdt: b.querySelector('.cdt'), pips: [...pips.children] });
    }
    for (let k = 0; k < 2; k++) {
      const b = el('button', '', sumsEl), id = hero.sum[k].id;
      b.appendChild(summonerIcon(id, 40)); b.appendChild(h('span', 'cdt')); b.appendChild(h('span', 'key', 'DF'[k]));
      b.addEventListener('click', () => app.input.castSum(k));
      b.addEventListener('pointerenter', () => showTip(b, `<h5>${SUMMONERS[id].name}</h5><p>${SUMMONERS[id].desc}</p><p class="meta">冷却 ${SUMMONERS[id].cd} 秒</p>`));
      b.addEventListener('pointerleave', hideTip);
      ui.sum.push({ b, cdt: b.querySelector('.cdt') });
    }
    for (let k = 0; k < 6; k++) {
      const d = el('div', 'slot empty', itemsEl); d.appendChild(blankIcon(44, 'blank44')); d.appendChild(h('span', 'n')); d.appendChild(h('span', 'cdt')); d.appendChild(h('span', 'k', String(k + 1)));
      d.addEventListener('click', () => { if (session.game.use(hero, k, app.input.groundAim())) audio?.ui?.('item'); });
      d.addEventListener('pointerenter', () => tipItem(k, d)); d.addEventListener('pointerleave', hideTip);
      ui.item.push({ d, n: d.querySelector('.n'), cdt: d.querySelector('.cdt'), id: null, icon: d.firstChild });
    }
    const pc = $('portrait'), pcx = pc.getContext('2d'), face = app.portraits.get(hero.def.id);
    pcx.clearRect(0, 0, pc.width, pc.height);
    if (face) pcx.drawImage(face, 0, 0, pc.width, pc.height); else pcx.drawImage(blankIcon(112), 0, 0);
    feed = []; $('killfeed').innerHTML = '';
    $('banner').hidden = $('dead').hidden = true;
  }
  function hideAll() { boardOn = shopOn = false; $('scoreboard').hidden = $('shop').hidden = true; hideTip(); }
  function hide() { root.hidden = true; hideAll(); session = null; }

  function tipSpell(i, b) {
    const sp = hero.def.spells[i], rank = hero.skill[i];
    const cost = sp.cost ? (rank ? sp.cost[rank - 1] : sp.cost[0]) : 0, cd = sp.cd ? (rank ? sp.cd[rank - 1] : sp.cd[0]) : 0;
    showTip(b, `<h5>${'QWER'[i]} · ${sp.name}</h5><p>${sp.desc(Math.max(1, rank))}</p><p class="meta">${hero.st.maxMana > 0 && cost ? `消耗 ${cost} 法力 · ` : ''}冷却 ${cd} 秒${rank ? ` · 等级 ${rank}/${sp.maxRank}` : ' · 未学习（Ctrl+' + 'QWER'[i] + ' 加点）'}</p>`);
  }
  function tipItem(k, d) {
    const id = hero.items[k];
    if (!id) return hideTip();
    const it = ITEMS[id], stats = Object.entries(it.stats || {}).map(([key, v]) => ({ ad: `攻击力 ${v}`, ap: `法术强度 ${v}`, hp: `生命 ${v}`, mana: `法力 ${v}`, armor: `护甲 ${v}`, mr: `魔法抗性 ${v}`, as: `攻击速度 ${Math.round(v * 100)}%`, crit: `暴击几率 ${Math.round(v * 100)}%`, critDmg: `暴击伤害 +${Math.round(v * 100)}%`, haste: `技能急速 ${v}`, lifesteal: `生命偷取 ${Math.round(v * 100)}%`, omnivamp: `全能吸血 ${Math.round(v * 100)}%`, ms: `移动速度 ${v}`, msPct: `移动速度 ${Math.round(v * 100)}%`, hp5: `每 5 秒回血 ${v}`, mp5: `每 5 秒回蓝 ${v}`, tenacity: `韧性 ${Math.round(v * 100)}%`, pen: `穿甲 ${v}`, penPct: `护甲穿透 ${Math.round(v * 100)}%`, mpen: `法术穿透 ${v}`, mpenPct: `法术穿透 ${Math.round(v * 100)}%`, slowResist: `减速抗性 ${Math.round(v * 100)}%`, healAmp: `治疗和护盾 +${Math.round(v * 100)}%`, range: `攻击距离 ${v}`, apMult: `法术强度 +${Math.round(v * 100)}%` }[key] || `${key} ${v}`)).join('、');
    showTip(d, `<h5>${it.name}</h5>${stats ? `<p>${stats}</p>` : ''}<p>${it.desc}</p><p class="meta cost">售价 ${it.cost} 金币${it.active ? ' · 点击使用' : ''}</p>`);
  }
  function showTip(anchor, html) {
    tip.innerHTML = html; tip.hidden = false;
    const r = anchor.getBoundingClientRect(), w = tip.offsetWidth, hh = tip.offsetHeight;
    let x = r.left + r.width / 2 - w / 2, y = r.top - hh - 8;
    x = Math.max(6, Math.min(innerWidth - w - 6, x));
    if (y < 6) y = r.bottom + 8;
    tip.style.left = `${x}px`; tip.style.top = `${y}px`;
  }
  const hideTip = () => { tip.hidden = true; };

  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); toastT = 2.4; }
  function announce(msg) { const a = $('announce'); a.textContent = msg; a.classList.add('on'); annT = 2.6; }
  /** 把还飘着的播报、提示、击杀信息收掉（不用等它们自己淡完）。给截图用 */
  function calm() { toastT = annT = 0; $('toast').classList.remove('on'); $('announce').classList.remove('on'); for (const f of feed) f.li.remove(); feed = []; }

  function onEvent(e) {
    if (!session) return;
    const g = session.game, me = hero;
    if (e.type === 'kill') {
      const v = g.byId(e.victim), k = e.killer != null ? g.byId(e.killer) : null, vn = v ? v.name : '?';
      const name = (u, team) => `<b class="${team ? 'r' : 'b'}">${u.name}</b>`;
      let line = k ? `${name(k, k.team)} 击杀了 ${name(v, e.victimTeam ?? (v ? v.team : 0))}` : `${name(v || { name: vn }, v ? v.team : 0)} 被 ${e.by || '处决'}`;
      if (e.first) line += '<em>第一滴血</em>';
      if (e.shutdown) line += `<em>终结 +${e.shutdown}</em>`;
      if (e.multi > 1) line += `<em>${MULTI[Math.min(5, e.multi)]}</em>`;
      feedLine(line);
      if (e.first) announce('第一滴血！');
      else if (e.multi > 1) announce(`${k && k !== me ? k.name + ' ' : ''}${MULTI[Math.min(5, e.multi)]}！`);
      else if (e.killerStreak >= 3) announce(`${k && k !== me ? k.name + ' ' : ''}${SPREE[Math.min(7, e.killerStreak)]}！`);
      if (k === me) audio?.stinger?.(e.multi > 1 ? 'multi' : 'kill');
      else if (v === me) audio?.stinger?.('death');
    }
    if (e.type === 'hextech') { $('banner').hidden = false; $('bannerName').textContent = e.name; $('bannerDesc').textContent = e.desc; audio?.stinger?.('event'); }   // 横幅上已经写了名字，不再另喊一遍
    if (e.type === 'hextechEnd') $('banner').hidden = true;
    if (e.type === 'turretDown') announce(`${e.team ? '蓝方' : '红方'}推掉了${e.name}`);
    if (e.type === 'bossDown') announce(e.team === 0 ? '我方打倒了海克斯巨兽' : '敌方打倒了海克斯巨兽');
    if (e.type === 'sledStart' && e.unit === me?.id) toast('骑上了雪橇！随便下个指令就跳下来');
    if (e.type === 'relic' && e.unit === me?.id) toast('捡到了治疗图腾');
    if (e.type === 'nomana' && e.unit === me?.id) toast('法力不够');
    if (e.type === 'levelup' && e.unit === me?.id) { toast(`升到 ${e.level} 级！`); audio?.ui?.('level'); }
    if (e.type === 'announce') announce(e.text);
    if (e.type === 'bossSpawn') announce('海克斯巨兽出现在桥中央！');
  }
  function feedLine(html) {
    const li = h('li', '', html);
    $('killfeed').prepend(li);
    feed.push({ li, t: 7 });
    while (feed.length > 6) { const f = feed.shift(); f.li.remove(); }
  }

  // ———— 小地图 ————
  // 横着铺满整座桥（x −88..88 米），竖向只取 −24..24 米：桥面在图上比真实比例宽一些，单位才看得清
  const MX0 = -88, MXW = 176, MZ0 = -24, MZH = 48, sx = mmCanvas.width / MXW, sz = mmCanvas.height / MZH;
  const px = (x) => (x / 100 - MX0) * sx, pz = (z) => (z / 100 - MZ0) * sz;
  function drawMinimap() {
    const g = session.game, W = mmCanvas.width, H = mmCanvas.height;
    // 深渊：中间亮、两头暗
    const bg = mmx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#04080f'); bg.addColorStop(0.5, '#0c1a2c'); bg.addColorStop(1, '#04080f');
    mmx.fillStyle = bg; mmx.fillRect(0, 0, W, H);
    // 桥面和两侧的栏杆
    mmx.beginPath();
    for (let x = -92; x <= 92; x += 2) { const y = pz(-halfWidthAt(x * 100)); if (x === -92) mmx.moveTo(px(x * 100), y); else mmx.lineTo(px(x * 100), y); }
    for (let x = 92; x >= -92; x -= 2) mmx.lineTo(px(x * 100), pz(halfWidthAt(x * 100)));
    mmx.closePath();
    mmx.fillStyle = '#22364e'; mmx.fill();
    mmx.lineWidth = 2; mmx.strokeStyle = '#5f7fa2'; mmx.stroke();
    // 迷雾：先盖一层黑，再把看得见的地方擦掉
    mmx.fillStyle = 'rgba(0,0,0,0.6)'; mmx.fillRect(0, 0, W, H);
    mmx.globalCompositeOperation = 'destination-out';
    for (const u of g.units) {
      if (!u.alive || u.team !== 0 || !(u.sight > 0)) continue;
      const rr = Math.min(2300, u.sight) * 0.0098 * sx;
      const gr = mmx.createRadialGradient(px(u.x), pz(u.z), 0, px(u.x), pz(u.z), rr);
      gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.7, 'rgba(0,0,0,0.9)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      mmx.fillStyle = gr; mmx.fillRect(px(u.x) - rr, pz(u.z) - rr * sz / sx, rr * 2, rr * 2 * sz / sx);
    }
    mmx.globalCompositeOperation = 'source-over';
    // 防御塔、枢纽、图腾
    for (const team of [0, 1]) {
      for (const t of g.turrets[team]) {
        mmx.save(); mmx.translate(px(t.x), pz(t.z)); mmx.rotate(Math.PI / 4);
        mmx.fillStyle = t.alive ? CSS[team] : '#2c3542'; mmx.fillRect(-4, -4, 8, 8);
        mmx.lineWidth = 1; mmx.strokeStyle = '#050a12'; mmx.strokeRect(-4, -4, 8, 8);
        mmx.restore();
      }
      const n = g.nexus[team];
      mmx.save(); mmx.translate(px(n.x), pz(0)); mmx.rotate(Math.PI / 4);
      mmx.fillStyle = n.alive ? CSS[team] : '#2c3542'; mmx.fillRect(-6.5, -6.5, 13, 13); mmx.lineWidth = 1.5; mmx.strokeStyle = '#e8ddc8'; mmx.strokeRect(-6.5, -6.5, 13, 13);
      mmx.restore();
      const r = g.relics[team];
      if (r.alive) { mmx.beginPath(); mmx.arc(px(r.x), pz(r.z), 3.2, 0, 7); mmx.fillStyle = '#4dff9a'; mmx.fill(); mmx.strokeStyle = '#052'; mmx.lineWidth = 1; mmx.stroke(); }
    }
    if (g.boss && g.boss.alive) { mmx.beginPath(); mmx.arc(px(g.boss.x), pz(g.boss.z), 5, 0, 7); mmx.fillStyle = '#ff9a2a'; mmx.fill(); mmx.strokeStyle = '#3a1c00'; mmx.lineWidth = 1.5; mmx.stroke(); }
    for (const u of g.units) {
      if (!u.alive || u.removed || u.kind === 'turret' || u.kind === 'nexus' || u.kind === 'boss') continue;
      if (u.kind === 'sled') { if (u.rider) continue; mmx.fillStyle = CSS[u.team]; mmx.fillRect(px(u.x) - 5, pz(u.z) - 2.5, 10, 5); continue; }
      if (u.kind === 'minion') { if (u.team === 0 || g.pointVisible(0, u.x, u.z)) { mmx.fillStyle = CSS[u.team]; mmx.fillRect(px(u.x) - 1.2, pz(u.z) - 1.2, 2.4, 2.4); } continue; }
      if (u.kind !== 'champ' && u.kind !== 'pet') continue;
      if (u.team !== 0 && !g.isVisible(u, 0)) continue;
      const big = u.kind === 'champ';
      mmx.beginPath(); mmx.arc(px(u.x), pz(u.z), big ? 6 : 4, 0, 7);
      mmx.fillStyle = u.isPlayer ? '#ffffff' : CSS[u.team]; mmx.fill();
      mmx.lineWidth = big ? 1.6 : 1; mmx.strokeStyle = u.isPlayer ? CSS[0] : '#03070e'; mmx.stroke();
    }
    // 镜头看到的那一块地（近宽远窄的梯形）
    const c = session.cam.st, camH = c.dist * Math.sin(c.pitch), aspect = mmCanvas.clientWidth / Math.max(1, mmCanvas.clientHeight);
    const far = camH / Math.tan(c.pitch - 0.35) - camH / Math.tan(c.pitch), near = camH / Math.tan(c.pitch) - camH / Math.tan(c.pitch + 0.35), hw = c.dist * Math.tan(0.35) * aspect;
    const cx = px(c.x * 100), z0 = pz(c.z * 100) - near * sz, z1 = pz(c.z * 100) + far * sz, hwn = hw * 1.6 * sz, hwf = hw * 2.6 * sz;
    mmx.beginPath(); mmx.moveTo(cx - hwn, z0); mmx.lineTo(cx + hwn, z0); mmx.lineTo(cx + hwf, z1); mmx.lineTo(cx - hwf, z1); mmx.closePath();
    mmx.strokeStyle = 'rgba(255,255,255,0.85)'; mmx.lineWidth = 1.2; mmx.stroke();
  }
  mmCanvas.addEventListener('pointerdown', (e) => {
    if (!session) return;
    const r = mmCanvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width * MXW + MX0) * 100, z = ((e.clientY - r.top) / r.height * MZH + MZ0) * 100;
    session.cam.st.lock = false;
    session.cam.jump(x / 100, z / 100);
    e.preventDefault();
  });

  // ———— 战绩板 ————
  function drawBoard() {
    const g = session.game, b = $('scoreboard');
    b.innerHTML = '';
    for (const team of [0, 1]) {
      const table = h('table'), head = h('tr', '', `<th>${team ? '红方' : '蓝方'} · ${g.kills[team]} 击杀 · ${g.towers[1 - team]} 座塔</th><th>K / D / A</th><th>补刀</th><th>装备</th><th>伤害</th><th>金币</th>`);
      table.appendChild(head);
      for (const u of g.champs[team]) {
        const tr = h('tr', `${u.isPlayer ? 'me ' : ''}t${team} ${u.alive ? '' : 'dead'}`);
        const mini = u.items.map((id) => `<i class="${id ? 'on' : ''}" title="${id ? ITEMS[id].name : ''}"></i>`).join('');
        tr.innerHTML = `<td>${u.name}${u.alive ? '' : `（${Math.max(0, Math.ceil(u.respawnAt - g.time))} 秒后复活）`}</td><td>${u.kills} / ${u.deaths} / ${u.assists}</td><td>${u.cs}</td><td><span class="mini">${mini}</span></td><td>${Math.round(u.dmgToChamp / 100) / 10}k</td><td>${team === 0 || u.isPlayer ? Math.round(u.earned) : '–'}</td>`;
        table.appendChild(tr);
      }
      b.appendChild(table);
    }
  }
  function scoreboard(on) { boardOn = on; $('scoreboard').hidden = !on; if (on) drawBoard(); }

  // ———— 商店 ————
  function drawShop() {
    const g = session.game, s = $('shop');
    s.innerHTML = '';
    const head = h('header', '', `<span>商店 <small style="color:var(--dim);font-size:12px">（P 关闭。右键背包里的装备 = 出售）</small></span><b id="shopGold">${Math.round(hero.gold)} 金币</b>`);
    s.appendChild(head);
    const tabs = h('div', 'tabs');
    for (const [key, label] of [['rec', '推荐'], ...SHOP_TAGS]) { const b = h('button', shopTab === key ? 'on' : '', label); b.addEventListener('click', () => { shopTab = key; drawShop(); }); tabs.appendChild(b); }
    s.appendChild(tabs);
    const list = shopTab === 'rec' ? hero.def.build : Object.keys(ITEMS).filter((id) => ITEMS[id].tags.includes(shopTab));
    const grid = h('div', 'grid');
    for (const id of list) {
      const it = ITEMS[id], d = h('div', 'it');
      const price = priceFor(hero, id);
      if (price > hero.gold) d.classList.add('cant');
      if (hero.def.build.includes(id) && shopTab !== 'rec') d.classList.add('rec');
      if (hero.items.includes(id) || (it.passive && hero.items.some((x) => x && ITEMS[x].passive === it.passive))) d.classList.add('owned');
      d.appendChild(itemIcon(id, 64)); d.appendChild(h('span', 'p', String(it.cost)));
      d.addEventListener('click', () => { if (buyItem(g, hero, id)) { audio?.ui?.('buy'); drawShop(); } else audio?.ui?.('deny'); });
      d.addEventListener('pointerenter', () => tipShop(id, price, d)); d.addEventListener('pointerleave', hideTip);
      grid.appendChild(d);
    }
    s.appendChild(grid);
    const bag = h('div', 'bag');
    hero.items.forEach((id, k) => {
      const d = h('div', 'it'); d.appendChild(id ? itemIcon(id, 52) : blankIcon(52, 'blank52'));
      if (id) { d.addEventListener('contextmenu', (e) => { e.preventDefault(); if (sellItem(g, hero, k)) { audio?.ui?.('sell'); drawShop(); } }); d.addEventListener('pointerenter', () => tipItem(k, d)); d.addEventListener('pointerleave', hideTip); }
      bag.appendChild(d);
    });
    s.appendChild(bag);
    s.appendChild(h('p', 'hint', shopTab === 'rec' ? '按出装顺序从左到右买。买不起成品时先买它的小件，之后会自动合上去。' : '蓝框的是推荐装备里的小件。'));
  }
  function tipShop(id, price, d) {
    const it = ITEMS[id];
    showTip(d, `<h5>${it.name}</h5><p>${it.desc}</p><p class="meta cost">${price < it.cost ? `还差 ${price}（已有零件折算）` : `${price}`} 金币</p>`);
  }
  function shop(on) { if (!session || !hero) return; shopOn = on; $('shop').hidden = !on; if (on) drawShop(); else hideTip(); app.input?.setEnabled(!on); }

  /** 每帧 */
  function update(dt) {
    if (!session || !hero) return;
    const g = session.game, u = hero, st = u.st;
    $('scoreBlue').textContent = g.kills[0]; $('scoreRed').textContent = g.kills[1]; $('timer').textContent = mm(g.time);
    const hpFrac = Math.max(0, u.hp / st.maxHp);
    $('hpFill').style.width = `${hpFrac * 100}%`;
    if (hpFrac >= ui.hpTrail) ui.hpTrail = hpFrac; else if (g.time - ui.hpTrailAt > 0.9) { ui.hpTrail = hpFrac; }
    if (hpFrac < ui.hpTrail - 0.001 && ui.hpTrailAt < 0) ui.hpTrailAt = g.time;
    if (hpFrac >= ui.hpTrail) ui.hpTrailAt = -1;
    $('hpGhost').style.width = hpFrac >= ui.hpTrail - 0.001 ? '0%' : `${ui.hpTrail * 100}%`; $('hpText').textContent = `${Math.ceil(Math.max(0, u.hp))} / ${Math.round(st.maxHp)}`;
    $('mpFill').style.width = `${st.maxMana > 0 ? Math.max(0, u.mana / st.maxMana * 100) : 0}%`; $('mpText').textContent = st.maxMana > 0 ? `${Math.ceil(u.mana)} / ${Math.round(st.maxMana)}` : '';
    $('lvl').textContent = u.level;
    $('gold').textContent = Math.round(u.gold);
    $('kda').textContent = `${u.kills} / ${u.deaths} / ${u.assists}`; $('cs').textContent = `补刀 ${u.cs}`;
    for (let i = 0; i < 4; i++) {
      const a = ui.ab[i], sp = u.def.spells[i], rank = u.skill[i], left = Math.max(0, u.cds[i] - g.time), total = sp.cd ? sp.cd[Math.max(0, rank - 1)] : 1;
      a.b.className = !rank ? 'locked' : left > 0.05 ? '' : 'ready';
      if (rank && g.canLevelUp(u, i)) a.b.classList.add('uptip');
      a.cd.style.height = `${Math.min(100, left / Math.max(0.01, total) * 100)}%`;
      a.cdt.textContent = left > 1 ? Math.ceil(left) : left > 0.05 ? left.toFixed(1) : '';
      a.pips.forEach((p, k) => { p.className = k < rank ? 'on' : ''; });
    }
    for (let k = 0; k < 2; k++) { const left = Math.max(0, u.sum[k].cd - g.time); ui.sum[k].cdt.textContent = left > 0.05 ? Math.ceil(left) : ''; }
    for (let k = 0; k < 6; k++) {
      const it = ui.item[k], id = u.items[k];
      if (it.id !== id) { it.id = id; it.d.className = 'slot' + (id ? '' : ' empty'); const icon = id ? itemIcon(id, 44) : blankIcon(44, 'blank44'); it.d.replaceChild(icon, it.icon); it.icon = icon; }
      it.n.textContent = id && u.stacks[k] > 1 ? u.stacks[k] : '';
      const left = id && ITEMS[id].active ? Math.max(0, (u.itemCd[ITEMS[id].active === 'potion' ? 'potion' : id] || 0) - g.time) : 0;
      it.cdt.textContent = left > 0.05 ? Math.ceil(left) : '';
    }
    // 死亡遮罩
    const dead = $('dead');
    if (!u.alive) { dead.hidden = false; $('deadTimer').textContent = `${Math.max(0, Math.ceil(u.respawnAt - g.time))}`; } else dead.hidden = true;
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.remove('on'); }
    if (annT > 0) { annT -= dt; if (annT <= 0) $('announce').classList.remove('on'); }
    if (!$('banner').hidden) { const ev = g.event; $('bannerBar').style.transform = `scaleX(${ev ? Math.max(0, (ev.until - g.time) / ev.def.dur) : 0})`; }
    for (let i = feed.length - 1; i >= 0; i--) { feed[i].t -= dt; if (feed[i].t <= 0) { feed[i].li.remove(); feed.splice(i, 1); } }
    if (boardOn && g.tick % 15 === 0) drawBoard();
    drawMinimap();
    // 底栏窄的时候缩小
    const s = Math.max(0.6, Math.min(1.1, innerWidth / 1080, innerHeight / 700));
    root.style.setProperty('--s', s.toFixed(3));
  }

  return { show, hide, update, onEvent, toast, announce, calm, scoreboard, shop, tip: showTip, hideTip, get shopOpen() { return shopOn; }, get boardOpen() { return boardOn; }, drawBoard };
}
