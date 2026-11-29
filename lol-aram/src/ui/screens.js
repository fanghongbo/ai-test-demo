// 整屏的画面：标题、选人、结算，和几个弹窗（设置 / 怎么玩 / 暂停菜单）
import { CHAMPS, CHAMP_LIST } from '../core/champions/index.js';
import { SUMMONERS } from '../core/summoners.js';
import { PRESET_IDS, PRESETS } from '../gfx/stage.js';
import { summonerIcon } from './icons.js';

const $ = (id) => document.getElementById(id);
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const MODALS = ['settings', 'how', 'menu', 'select', 'end'];
const DEFAULTS = { quality: 'auto', preset: 'day', volume: 0.7, camSpeed: 1, quick: true, autoLevel: false, edgePan: false, shake: true, autoBuy: true };
const copyCanvas = (cv, w, h) => { const c = document.createElement('canvas'); c.width = w || cv.width; c.height = h || cv.height; c.getContext('2d').drawImage(cv, 0, 0, c.width, c.height); return c; };
const shuffle = (rng, list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export function createScreens(app, hud) {
  const settings = { ...DEFAULTS, ...(JSON.parse(localStorage.getItem('hex.settings') || '{}')) };
  const save = () => localStorage.setItem('hex.settings', JSON.stringify(settings));
  let pick = null, bench = [], rerolls = 2, sums = ['snowball', 'flash'], slot = 0, clock = 0, timer = 0, rng = Math.random;
  const isOpen = (id) => !$(id).hidden;

  function closeModals() { for (const id of MODALS) $(id).hidden = true; $('title').hidden = true; refresh(); }
  function open(id) { for (const m of MODALS) if (m !== id) $(m).hidden = true; $(id).hidden = false; refresh(); }
  /** 有画面挡着的时候规则暂停、输入不进游戏 */
  function refresh() {
    const any = MODALS.some(isOpen);                                      // 标题画面不算：后面那局机器人照打
    if (app.session) app.session.paused = any;
    app.input?.setEnabled(!any && !isOpen('select') && !isOpen('end'));
  }

  // ———— 标题 ————
  function showTitle() { closeModals(); $('title').hidden = false; hud.hide(); refresh(); app.onTitle?.(); }

  // ———— 选人 ————
  function rollBench() {
    const used = new Set(bench);
    const pool = CHAMP_LIST.filter((c) => !used.has(c.id));
    bench = shuffle(rng, pool.length >= 5 ? pool : CHAMP_LIST).slice(0, 5).map((c) => c.id);
    pick = null;
  }
  function drawBench() {
    const el = $('bench');
    el.innerHTML = '';
    if (!pick || !bench.includes(pick)) pick = bench[0];
    for (const id of bench) {
      const def = CHAMPS[id];
      const card = h('button', 'card' + (pick === id ? ' on' : ''));
      const cv = app.portraits.get(id);
      if (cv) card.appendChild(copyCanvas(cv));
      card.appendChild(h('span', '', def.name)); card.appendChild(h('small', '', `${def.role}`));
      card.addEventListener('click', () => { pick = id; drawBench(); app.audio?.ui?.('hover'); });
      el.appendChild(card);
    }
    drawDetail();
  }
  function drawDetail() {
    const def = CHAMPS[pick], d = $('pickDetail');
    if (!def) { d.innerHTML = ''; return; }
    const sp = (i) => `<p class="sp"><b>${'QWER'[i]}</b><u>${def.spells[i].name}</u>${def.spells[i].desc(1)}</p>`;
    d.innerHTML = `<h3>${def.name}<small>${def.title} · ${def.role}</small></h3><p class="blurb">${def.blurb}</p><p class="sp passive"><b>被动</b><u>${def.passive.name}</u>${def.passive.desc}</p>${[0, 1, 2, 3].map(sp).join('')}`;
    const grid = $('sumGrid');
    grid.innerHTML = '';
    for (const id of Object.keys(SUMMONERS)) {
      const b = h('button', sums.includes(id) ? 'on' : '');
      b.appendChild(summonerIcon(id, 56));
      b.addEventListener('click', () => { sums[slot] = id; slot = 1 - slot; drawDetail(); app.audio?.ui?.('hover'); });
      b.addEventListener('pointerenter', () => hud.tip(b, `<h5>${SUMMONERS[id].name}</h5><p>${SUMMONERS[id].desc}</p><p class="meta">冷却 ${SUMMONERS[id].cd} 秒</p>`));
      b.addEventListener('pointerleave', hud.hideTip);
      grid.appendChild(b);
    }
    $('sumGrid').parentElement.querySelectorAll('.slots span').forEach((s, k) => { s.innerHTML = `<i>${'DF'[k]}</i>${SUMMONERS[sums[k]].name}`; s.classList.toggle('on', k === slot); });
  }
  function startSelect() {
    rollBench(); rerolls = 2; sums = ['snowball', 'flash']; slot = 0; clock = 40;
    $('title').hidden = true;
    open('select');
    drawBench();
    $('reroll').innerHTML = `重新随机<small>剩余 ${rerolls} 次</small>`;
  }
  function confirm() {
    if (!pick) return;
    const others = shuffle(rng, CHAMP_LIST.filter((c) => c.id !== pick)).map((c) => c.id);
    app.startGame({ pick, allies: others.slice(0, 4), enemies: others.slice(4, 9), sums: [sums[0], sums[1]] });
  }
  $('reroll').addEventListener('click', () => { if (rerolls <= 0) { app.audio?.ui?.('deny'); return; } rerolls--; rollBench(); drawBench(); $('reroll').innerHTML = `重新随机<small>剩余 ${rerolls} 次</small>`; app.audio?.ui?.('click'); });
  $('confirm').addEventListener('click', confirm);
  $('sumGrid').parentElement.querySelectorAll('.slots span').forEach((s, k) => s.addEventListener('click', () => { slot = k; drawDetail(); }));

  // ———— 结算 ————
  function showEnd(result) {
    const g = app.session.game, win = result.winner === 0, b = $('endBoard');
    $('endTitle').textContent = win ? '胜利' : '失败'; $('endTitle').className = win ? 'win' : 'lose';
    $('endSub').textContent = `${mmss(g.time)} · 蓝方 ${g.kills[0]} 击杀 · 红方 ${g.kills[1]} 击杀${result.timeout ? ' · 超时按击杀数判定' : ''}`;
    b.innerHTML = '';
    for (const team of [0, 1]) {
      const table = h('table', '', `<tr><th>${team ? '红方' : '蓝方'}</th><th>K / D / A</th><th>补刀</th><th>对英雄伤害</th><th>赚到</th></tr>`);
      for (const u of g.champs[team]) table.appendChild(h('tr', `${u.isPlayer ? 'me ' : ''}t${team}`, `<td>${u.name}</td><td>${u.kills} / ${u.deaths} / ${u.assists}</td><td>${u.cs}</td><td>${Math.round(u.dmgToChamp)}</td><td>${Math.round(u.earned)}</td>`));
      b.appendChild(table);
    }
    open('end');
  }
  const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  // ———— 设置 ————
  const bind = (id, key, apply) => { const el = $(id); el.addEventListener('input', () => { settings[key] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) / (id === 'setVolume' ? 100 : 100) : el.value; save(); apply?.(); }); };
  $('setQuality').value = settings.quality; $('setPreset').value = settings.preset; $('setVolume').value = Math.round(settings.volume * 100); $('setCamSpeed').value = Math.round(settings.camSpeed * 100);
  $('setQuick').checked = settings.quick; $('setAutoLevel').checked = settings.autoLevel; $('setEdgePan').checked = settings.edgePan; $('setShake').checked = settings.shake; $('setAutoBuy').checked = settings.autoBuy;
  bind('setQuality', 'quality', () => app.applySettings?.());
  bind('setPreset', 'preset', () => app.applySettings?.());
  bind('setVolume', 'volume', () => app.audio?.setVolume?.(settings.volume));
  bind('setCamSpeed', 'camSpeed', () => app.applySettings?.());
  for (const [id, key] of [['setQuick', 'quick'], ['setAutoLevel', 'autoLevel'], ['setEdgePan', 'edgePan'], ['setShake', 'shake'], ['setAutoBuy', 'autoBuy']]) bind(id, key, () => app.applySettings?.());
  const weatherLabels = Object.fromEntries(PRESET_IDS.map((k) => [k, PRESETS[k].name]));
  $('setPreset').innerHTML = PRESET_IDS.map((k) => `<option value="${k}">${weatherLabels[k]}</option>`).join(''); $('setPreset').value = settings.preset;

  // ———— 按钮 ————
  for (const b of document.querySelectorAll('[data-act]')) {
    b.addEventListener('click', () => { app.audio?.unlock?.(); act(b.dataset.act); });
    b.addEventListener('pointerenter', () => app.audio?.ui?.('hover'));
  }
  function act(name) {
    app.audio?.ui?.('click');
    if (name === 'start' || name === 'again') startSelect();
    else if (name === 'how') open('how');
    else if (name === 'settings') open('settings');
    else if (name === 'closeSettings' || name === 'closeHow' || name === 'resume') closeModals();
    else if (name === 'title') app.toTitle?.();
    else if (name === 'restart') app.restart?.();
  }

  /** 每帧：选人倒计时 */
  function update(dt) {
    if (isOpen('select')) {
      clock -= dt;
      $('selClock').textContent = Math.max(0, Math.ceil(clock));
      if (clock <= 0) confirm();
    }
  }
  function onKey(code) {
    if (isOpen('select')) { if (code === 'Enter' || code === 'Space') confirm(); else if (code === 'Escape') app.toTitle?.(); return true; }
    if (isOpen('end')) { if (code === 'Enter' || code === 'Space') startSelect(); else if (code === 'Escape') app.toTitle?.(); return true; }
    if (!$('title').hidden) { if (code === 'Enter' || code === 'Space') startSelect(); else if (code === 'Escape') { if ($('settings').hidden && $('how').hidden) open('settings'); else if (!$('settings').hidden || !$('how').hidden) closeModals(); } return true; }
    if (isOpen('settings') || isOpen('how')) { if (code === 'Escape' || code === 'Enter') closeModals(); return true; }
    if (isOpen('menu')) { if (code === 'Escape') closeModals(); return true; }
    return false;
  }

  return { settings, showTitle, startSelect, showEnd, update, onKey, open, closeModals, refresh, isOpen, get pick() { return pick; } };
}
