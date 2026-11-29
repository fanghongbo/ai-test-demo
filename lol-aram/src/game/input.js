// 输入：鼠标和键盘 → 给自己的英雄下指令。右键走 / 打，A + 左键走打，QWER 技能，DF 召唤师技能，B 回城，P 商店
import { clampMap } from '../core/geom.js';
import { edgeDist } from '../core/attacks.js';

export function createInput(app, hooks = {}) {
  const canvas = app.stage.renderer.domElement, keys = new Set();
  const st = { mouse: [-1, -1], aMove: false, armed: null, over: null, enabled: true };
  const KEYMAP = { KeyQ: 0, KeyW: 1, KeyE: 2, KeyR: 3 }, SUM = { KeyD: 0, KeyF: 1 };
  const ground = () => app.session.cam.toGround(st.mouse[0], st.mouse[1], {});
  const hero = () => { const h = app.session.hero; return h && h.alive ? h : null; };

  /** 鼠标底下是哪个单位：把每个单位投到屏幕上，离鼠标最近且够得着的那个 */
  function pick() {
    const g = app.session.game, cam = app.session.cam, [mx, my] = st.mouse, out = {};
    let best = null, bd = 1e9;
    for (const u of g.units) {
      if (!u.alive || u.removed || u.kind === 'sled') continue;
      if (u.team !== 0 && !g.isVisible(u, 0)) continue;
      const s = cam.toScreen(u.x / 100, u.kind === 'turret' || u.kind === 'nexus' ? 3.2 : 0.9 * (u.r > 80 ? 2 : 1), u.z / 100, out);
      const d = Math.hypot(s.x - mx, s.y - my), reach = (u.kind === 'champ' ? 30 : u.kind === 'turret' || u.kind === 'nexus' ? 60 : 20) + u.r * 0.12;
      if (s.front && d < reach && d < bd) { bd = d; best = u; }
    }
    return best;
  }

  /** 按一个技能。quick = 直接朝鼠标放；否则先亮指示器，左键确认 */
  function castKey(i, ctrl) {
    const h = hero();
    if (!h) return;
    if (ctrl) { app.session.game.levelUp(h, i); return; }
    const g = app.session.game, sp = h.def.spells[i];
    if (!h.skill[i] || !sp) { hooks.toast?.('这个技能还没学（按 Ctrl+' + 'QWER'[i] + ' 加点）'); return; }
    if (app.settings.quick) {
      const p = ground(), t = sp.aim === 'unit' ? pick() : null;
      g.cast(h, i, { x: p ? p.x * 100 : h.x, z: p ? p.z * 100 : h.z, target: t });
      st.aMove = false;
    } else { st.armed = { i }; st.aMove = false; }
  }
  function confirm() {
    const h = hero(), g = app.session.game, p = ground();
    if (!h || !p) { st.armed = null; return; }
    const sp = h.def.spells[st.armed.i], t = sp.aim === 'unit' ? pick() : null;
    g.cast(h, st.armed.i, { x: p.x * 100, z: p.z * 100, target: t });
    st.armed = null;
  }
  function rightClick() {
    const h = hero(), g = app.session.game;
    if (!h) return;
    if (st.armed) { st.armed = null; return; }
    const t = pick(), p = ground();
    if (t && t.team !== 0 && g.attackable(h, t)) { g.attack(h, t); hooks.click?.('attack'); }
    else if (t && h.def.spells.some((s) => s.aim === 'unit' && s.team === 'ally') && t.team === 0 && t.kind === 'champ') { g.move(h, t.x, t.z); }
    else if (p) { const [x, z] = clampMap(p.x * 100, p.z * 100); g.move(h, x, z); hooks.click?.('move'); }
    st.aMove = false;
  }
  function leftClick() {
    if (st.armed) { confirm(); return; }
    const h = hero(), g = app.session.game, p = ground();
    if (!h || !p) return;
    if (st.aMove) { const [x, z] = clampMap(p.x * 100, p.z * 100); g.attackMove(h, x, z); st.aMove = false; hooks.click?.('move'); return; }
    const t = pick();
    if (t && t !== h) hooks.inspect?.(t);
  }

  const on = (el, type, fn, o) => el.addEventListener(type, fn, o);
  on(canvas, 'contextmenu', (e) => e.preventDefault());
  on(canvas, 'pointermove', (e) => { const r = canvas.getBoundingClientRect(); st.mouse[0] = e.clientX - r.left; st.mouse[1] = e.clientY - r.top; app.session.cam.st.mouse = st.mouse; });
  on(canvas, 'pointerleave', () => { st.mouse[0] = -1; st.mouse[1] = -1; });
  on(canvas, 'pointerdown', (e) => {
    if (!st.enabled || e.button > 2) return;
    const r = canvas.getBoundingClientRect();
    st.mouse[0] = e.clientX - r.left; st.mouse[1] = e.clientY - r.top;
    app.audio?.unlock?.();
    if (e.button === 2) rightClick();
    else if (e.button === 0) leftClick();
    e.preventDefault();
  });
  on(canvas, 'wheel', (e) => { app.session.cam.zoom(e.deltaY > 0 ? 1 : -1); e.preventDefault(); }, { passive: false });
  // 触屏：单指 = 右键（走 / 打），两指捏合 = 缩放，技能点屏幕上的按钮
  let pinch = 0;
  on(canvas, 'touchstart', (e) => { if (e.touches.length === 2) pinch = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); }, { passive: true });
  on(canvas, 'touchmove', (e) => { if (e.touches.length === 2) { const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); if (pinch) app.session.cam.zoom((pinch - d) * 0.03); pinch = d; e.preventDefault(); } }, { passive: false });
  on(canvas, 'touchend', (e) => { if (e.changedTouches.length === 1 && e.touches.length === 0 && pinch === 0) { const r = canvas.getBoundingClientRect(), t = e.changedTouches[0]; st.mouse[0] = t.clientX - r.left; st.mouse[1] = t.clientY - r.top; rightClick(); } pinch = 0; }, { passive: true });

  const blocked = (e) => hooks.typing?.() || !st.enabled;
  on(window, 'keydown', (e) => {
    if (e.code in KEYMAP || e.code === 'Space' || e.code === 'Tab') e.preventDefault();
    if (blocked(e)) { if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'KeyP') hooks.key?.(e.code, e); return; }
    const g = app.session.game, h = hero();
    if (e.repeat) return;
    keys.add(e.code);
    app.audio?.unlock?.();
    if (e.code in KEYMAP) castKey(KEYMAP[e.code], e.ctrlKey);
    else if (e.code in SUM) { if (h) { const p = ground(); g.summoner(h, SUM[e.code], { x: p ? p.x * 100 : h.x, z: p ? p.z * 100 : h.z, target: pick() }); } }
    else if (e.code === 'KeyA') { if (h) st.aMove = true; }
    else if (e.code === 'KeyS') { if (h) g.stop(h); st.armed = null; st.aMove = false; }
    else if (e.code === 'KeyB') { if (h) g.startRecall(h); }
    else if (e.code === 'KeyY') { app.session.cam.st.lock = !app.session.cam.st.lock; hooks.lock?.(app.session.cam.st.lock); hooks.toast?.(app.session.cam.st.lock ? '镜头已锁定在英雄上' : '镜头已解锁（方向键或鼠标贴边平移）'); }
    else if (e.code === 'KeyM') hooks.mute?.();
    else if (e.code === 'KeyP') hooks.shop?.();
    else if (e.code.startsWith('Digit')) { const k = Number(e.code.slice(5)) - 1; if (h && k >= 0 && k < 6) { const p = ground(); g.use(h, k, { x: p ? p.x * 100 : h.x, z: p ? p.z * 100 : h.z, target: pick() }); } }
    else if (e.code === 'Tab') hooks.scoreboard?.(true);
    else if (e.code === 'Space') app.session.cam.st.space = true;
    else hooks.key?.(e.code, e);
  });
  on(window, 'keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'Tab') hooks.scoreboard?.(false);
    if (e.code === 'Space') app.session.cam.st.space = false;
  });
  return {
    st, pick, ground,
    castSum(k) { const u = hero(); if (u) { const p = ground(); app.session.game.summoner(u, k, { x: p ? p.x * 100 : u.x, z: p ? p.z * 100 : u.z, target: pick() }); } },
    groundAim() { const u = hero(), p = ground(); return { x: p ? p.x * 100 : u ? u.x : 0, z: p ? p.z * 100 : u ? u.z : 0, target: pick() }; },
    setEnabled(v) { st.enabled = v; if (!v) { st.armed = null; st.aMove = false; } },
    update() { app.session.cam.st.keys = keys; },
    get armed() { return st.armed; },
    cancel() { st.armed = null; st.aMove = false; },
  };
}
