// 入口：搭舞台、生成本世界的东西，在标题 / 选人 / 对局 / 结算之间切换
import * as THREE from 'three';
import { createStage, PRESET_IDS } from './gfx/stage.js';
import { createTextures } from './gfx/textures.js';
import { createMaterials } from './gfx/materials.js';
import { createWorld } from './render/world.js';
import { createPoros } from './render/creatures.js';
import { createBraziers } from './render/braziers.js';
import { createSnow, createAbyssFog, createSpindrift } from './gfx/weather.js';
import { Session } from './game/app.js';
import { createInput } from './game/input.js';
import { createOverlay } from './gfx/overlay.js';
import { renderPortraits } from './render/portraits.js';
import { createHUD } from './ui/hud.js';
import { createScreens } from './ui/screens.js';
import { createAudio } from './audio/audio.js';
import { autoBuy } from './core/shop.js';
import { CHAMP_LIST } from './core/champions/index.js';
import { TICK } from './core/const.js';

const $ = (id) => document.getElementById(id);
const next = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const step = async (frac, text) => { $('loadText').textContent = text; $('loadBar').style.width = `${Math.round(frac * 100)}%`; await next(); };
const params = new URLSearchParams(location.search);
const smooth = (k) => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t); };
const fail = (e) => { console.error(e); $('error').hidden = false; $('error').textContent = `启动失败：${e && e.message ? e.message : e}`; $('load').hidden = true; };

async function boot() {
  const canvas = $('view');
  const vision = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
  vision.needsUpdate = true;
  await step(0.04, '正在升起天空…');
  const stage = createStage(canvas, vision);
  const T = await (async () => { await step(0.08, '正在凿石板…'); return createTextures(true); })();
  await step(0.42, '正在砌桥…');
  const M = createMaterials(T, stage.U, stage.noise);
  const world = createWorld(M);
  stage.scene.add(world.group);
  const poros = createPoros(M, 16);                                         // 桥上到处乱蹦的魄罗
  stage.scene.add(poros.mesh);
  const braziers = createBraziers(M, T, world.braziers);                      // 栏杆上的火盆
  stage.scene.add(braziers.group);
  stage.hide.push(braziers.particles.points);
  await step(0.62, '正在下雪…');
  const snow = createSnow(stage.U, T, 9000, 1);
  stage.scene.add(snow.points);
  stage.hide.push(snow.points);
  // 贴着镜头的一层近雪：盒子小、雪片大。从上往下看的时候，大盒子里那点雪稀稀拉拉，这一层才看得出在下雪
  const near = createSnow(stage.U, T, 5200, 1, { box: [26, 14, 22], gain: 1.6 });
  stage.scene.add(near.points);
  stage.hide.push(near.points);
  const abyss = createAbyssFog(T, stage.fogColor);
  stage.scene.add(abyss.group);
  const drift = createSpindrift(stage.U, T);
  stage.scene.add(drift.group);
  stage.onPreset = (P) => { snow.uniforms.uBright.value = near.uniforms.uBright.value = P.snowBright; abyss.setColor(stage.fogColor.clone().multiplyScalar(P.abyss ?? 0.8)); braziers.setPreset(P); stage.postfx.grade(P.grade || {}); };
  stage.applyPreset(PRESET_IDS.includes(params.get('preset')) ? params.get('preset') : 'day');
  stage.setQuality(params.has('q') ? Number(params.get('q')) : 2);
  await step(0.74, '正在给英雄画像…');
  const portraits = renderPortraits(stage, M);

  const app = { stage, U: stage.U, T, M, world, portraits, poros, braziers, session: null, mode: 'boot', lastPick: null };
  const audio = createAudio();
  app.audio = audio;
  const overlay = createOverlay($('overlay'), app);
  const hud = createHUD(app, audio);
  const screens = createScreens(app, hud);
  app.settings = screens.settings;
  app.overlay = overlay; app.hud = hud; app.screens = screens;
  const input = createInput(app, {
    typing: () => false,
    toast: (m) => hud.toast(m),
    shop: () => { if (app.mode === 'play') hud.shop(!hud.shopOpen); },
    scoreboard: (on) => { if (app.mode === 'play' && !hud.shopOpen && !screens.isOpen('menu')) hud.scoreboard(on); },
    lock: (on) => hud.toast(on ? '镜头已锁定在英雄上（Y 解锁）' : '镜头已解锁：方向键或鼠标贴边平移，空格回到英雄身上'),
    mute: () => hud.toast(audio.toggleMute() ? '已静音（M 取消）' : '声音已打开'),
    key: (code) => {
      if (app.mode === 'play' && (code === 'Escape' || code === 'KeyP') && (hud.shopOpen || code === 'Escape')) {
        if (hud.shopOpen) hud.shop(false);
        else if (screens.isOpen('menu')) screens.closeModals();
        else screens.open('menu');
      } else screens.onKey(code);
    },
  });
  app.input = input;

  let session = null;
  const autoQ = { best: 1, acc: 0, n: 0, t: 0, level: 2, upT: 0 };
  function onEvent(s, e) {
    if (app.mode === 'play' || app.mode === 'end') hud.onEvent(e);
    if (app.mode !== 'title') overlay.onEvent(e);
    audio.onEvent(e, s);
    s.views.onEvent(e);
    const h = s.hero;
    if (app.settings.shake && h && e.type === 'fx' && ['garenR', 'slam', 'solarFlare', 'superBoom', 'annieR'].includes(e.fx) && Math.hypot(e.x - h.x, e.z - h.z) < 1100) s.cam.st.shake = Math.max(s.cam.st.shake, e.fx === 'garenR' || e.fx === 'slam' ? 1 : 0.5);
    if (e.type === 'gameover' && app.mode === 'play') audio.stinger(e.winner === 0 ? 'win' : 'lose');
  }
  function setSession(o) {
    endT = -1;
    canvas.classList.remove('blurred');
    if (session) session.dispose();
    session = app.session = new Session(app, { seed: (Date.now() % 1e9) | 0, ...o });
    session.on((e) => onEvent(session, e));
    overlay.setSession(session);
    const cam = session.cam.st;
    cam.edgePan = app.settings.edgePan; cam.speed = app.settings.camSpeed;
    stage.postfx.look({ fog: o.player >= 0, bars: o.player >= 0 ? 0 : 1 });
    return session;
  }
  app.startGame = ({ pick, allies, enemies, sums, seed }) => {
    app.lastPick = { pick, allies, enemies, sums };
    screens.closeModals();
    setSession({ seed: seed ?? (Date.now() % 1e9) | 0, champs: [pick, ...allies, ...enemies], sums: [[sums[0], sums[1]], ...Array(9).fill(null)], player: 0 });
    hud.show(session);
    audio.titlePad(false);
    app.mode = 'play';
  };
  app.restart = () => { if (app.lastPick) app.startGame(app.lastPick); };
  app.toTitle = () => {
    screens.closeModals(); hud.hide();
    setSession({ player: -1 });
    screens.showTitle();
    canvas.classList.add('blurred');
    audio.titlePad(true);
    app.mode = 'title';
    dir.t = 99;
  };
  app.applySettings = () => {
    const S = app.settings;
    if (session) { session.cam.st.edgePan = S.edgePan; session.cam.st.speed = S.camSpeed; }
    audio.setVolume(S.volume);
    stage.applyPreset(S.preset);
    audio.setPreset(S.preset);
    if (S.quality !== 'auto') stage.setQuality(Number(S.quality));
    else autoQ.level = stage.quality;
  };
  stage.applyPreset(app.settings.preset);
  app.applySettings();

  // ———— 标题画面的镜头：每隔几秒换一个机位，盯着正在交火的英雄，低角度缓缓推近 ————
  const dir = { t: 99, dur: 9, a: null, b: null, unit: null };
  function director(dt) {
    dir.t += dt;
    const g = session.game, alive = [...g.champs[0], ...g.champs[1]].filter((u) => u.alive);
    if (dir.t >= dir.dur || !dir.b || (dir.unit && !dir.unit.alive && dir.t > 2.5)) {
      dir.t = 0; dir.dur = 8 + Math.random() * 5;
      const hot = alive.filter((u) => alive.some((v) => v.team !== u.team && Math.hypot(v.x - u.x, v.z - u.z) < 800));
      const pool = hot.length ? hot : alive;
      dir.unit = pool[Math.floor(Math.random() * pool.length)] || null;
      dir.a = { ...session.cam.st };
      dir.b = { x: dir.unit ? dir.unit.x / 100 : 0, z: dir.unit ? dir.unit.z / 100 : 0, pitch: 0.2 + Math.random() * 0.3, dist: 9 + Math.random() * 9, yaw: Math.random() * Math.PI * 2 };
    }
    if (dir.unit && dir.unit.alive) { dir.b.x += (dir.unit.x / 100 - dir.b.x) * Math.min(1, dt * 2.5); dir.b.z += (dir.unit.z / 100 - dir.b.z) * Math.min(1, dt * 2.5); }
    const k = smooth(dir.t / Math.min(4, dir.dur)), s = session.cam.st;
    s.lock = false;
    for (const key of ['x', 'z', 'pitch', 'dist', 'yaw']) s[key] = dir.a[key] + (dir.b[key] - dir.a[key]) * k;
    s.dist = Math.max(6, s.dist - dt * 0.1);
  }

  // ———— 画质自动档：跟这台机器自己跑得最快的时候比，慢了一大截就降一档 ————
  function autoQuality(raw) {
    if (app.settings.quality !== 'auto' || document.hidden) return;
    autoQ.best = Math.min(autoQ.best, raw);
    autoQ.acc += raw; autoQ.n++; autoQ.t += raw;
    if (autoQ.t < 2.5 || autoQ.n < 20) return;
    const avg = autoQ.acc / autoQ.n;
    autoQ.acc = 0; autoQ.n = 0; autoQ.t = 0;
    if (avg > autoQ.best * 1.7 && autoQ.level > 0) { autoQ.level--; autoQ.upT = 0; stage.setQuality(autoQ.level); }
    else if (avg < autoQ.best * 1.2 && autoQ.level < 2) { autoQ.upT += 2.5; if (autoQ.upT >= 8) { autoQ.level++; autoQ.upT = 0; stage.setQuality(autoQ.level); } }
    else autoQ.upT = 0;
  }

  let endT = -1;                                                         // 分出胜负之后过了多久（真实时间）
  // 自动加点、在泉水里自动买推荐装备
  let autoT = 0;
  function housekeeping(dt) {
    const h = session.hero;
    if (!h || !h.alive) return;
    autoT += dt;
    if (autoT < 0.5) return;
    autoT = 0;
    if (app.settings.autoLevel) { if (session.game.levelUp(h, 3)) return; for (const ch of h.def.levelOrder) if (session.game.levelUp(h, 'QWER'.indexOf(ch))) return; }
    if (app.settings.autoBuy && session.game.inFountain(h)) autoBuy(session.game, h);
  }

  let time = 0, last = performance.now(), frames = 0, fpsT = 0;
  const focus = new THREE.Vector3(), dirV = new THREE.Vector3();
  const perf = { fps: 0, frameMs: 0, worstMs: 0, frames: 0 };
  function frame(now, dtOverride, noRender = false) {
    const raw = dtOverride ?? (now - last) / 1000;
    const dt = Math.min(0.1, raw);
    last = now;
    time += dt;
    perf.frames++; perf.worstMs = Math.max(perf.worstMs, raw * 1000); perf.frameMs += raw * 1000; fpsT += raw; frames++;
    if (fpsT > 0.5) { perf.fps = frames / fpsT; perf.frameMs /= frames; frames = 0; fpsT = 0; }
    if (app.mode === 'title') director(dt);
    session.update(dt);
    if (app.mode === 'play' || app.mode === 'end') {
      hud.update(dt);
      overlay.update(dt, input);
      input.update();
      housekeeping(dt);
      if (session.game.over) { if (endT < 0) endT = 0; endT += dt; }
      if (app.mode === 'play' && endT > 1.8) { screens.showEnd(session.game.over); hud.hide(); canvas.classList.add('blurred'); app.mode = 'end'; }
    } else {
      overlay.ctx.setTransform(1, 0, 0, 1, 0, 0);
      overlay.ctx.clearRect(0, 0, overlay.ctx.canvas.width, overlay.ctx.canvas.height);
    }
    screens.update(dt);
    const cam = stage.camera;
    cam.getWorldDirection(dirV);
    const reach = Math.min(40, cam.position.y / Math.max(0.2, -dirV.y));
    focus.copy(cam.position).addScaledVector(dirV, reach);
    focus.y = 0;
    poros.update(dt, time, session.game);
    braziers.update(dt, time);
    autoQuality(raw);
    if (!noRender) { snow.update(cam, focus); near.update(cam, focus); abyss.update(time, cam); drift.update(dt, cam); stage.render(dt, time); }
  }

  // 整屏的画面（标题 / 选人 / 结算 / 弹窗）开着的时候，键盘归它管
  window.addEventListener('keydown', (e) => {
    if (app.mode === 'play' && !screens.isOpen('select') && !screens.isOpen('end')) return;
    if (screens.onKey(e.code)) e.preventDefault();
  });
  stage.onResize = (w, h) => { const k = w / (canvas.clientWidth || 1); snow.setPixelRatio(k); near.setPixelRatio(k); braziers.particles.setPixel(k, h); if (session) session.particles.setPixel(k, h); overlay.resize(); };
  stage.setSize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight);

  app.toTitle();

  window.__game = {
    /** 连着画 n 帧、等显卡画完：一帧多少毫秒（不受浏览器限帧影响，也不算加载那一帧） */
    bench(n = 12) {
      const gl = stage.renderer.getContext();
      frame(performance.now(), 1 / 60); gl.finish();
      const t0 = performance.now();
      for (let i = 0; i < n; i++) frame(performance.now(), 1 / 60);
      gl.finish();
      perf.frameMs = 0; perf.worstMs = 0;
      return Math.round(((performance.now() - t0) / n) * 10) / 10;
    },
    /** 只推进画面帧、最后一帧才真画（标题画面的导播镜头、界面上的淡入这些按真实时间走）：给截图用 */
    tick(sec, fps = 30) {
      const n = Math.round(sec * fps);
      for (let i = 0; i < n - 1; i++) frame(performance.now(), 1 / fps, true);
      if (n > 0) frame(performance.now(), 1 / fps);
      return n;
    },
    measure(n = 2) { for (let i = 0; i < n; i++) frame(performance.now(), 1 / 60); const inf = stage.renderer.info; return { calls: inf.render.calls, tris: inf.render.triangles, programs: inf.programs ? inf.programs.length : 0 }; },
    stats() { const inf = stage.renderer.info, s = app.session; return { calls: inf.render.calls, tris: inf.render.triangles, programs: inf.programs ? inf.programs.length : 0, textures: inf.memory.textures, geometries: inf.memory.geometries, prewarmMs: Math.round(stage.prewarmMs || 0), texMs: T.ms, skyMs: stage.skyEnvBuildMs, simTime: Math.round(s.game.time), units: s.game.units.length, particles: s.particles.count, vfx: s.vfx.counts, fps: Math.round(perf.fps), frameMs: Math.round(perf.frameMs * 10) / 10, worstMs: Math.round(perf.worstMs), autoLevel: autoQ.level }; },
    state() {
      const s = app.session, h = s.hero, g = s.game;
      return {
        mode: app.mode, preset: stage.presetId, quality: stage.quality, qualitySetting: app.settings.quality, time: Math.round(g.time * 100) / 100, cam: { ...s.cam.st }, over: g.over, kills: g.kills, wave: g.waveNo, event: g.event ? g.event.def.id : null,
        hero: h ? { name: h.name, id: h.def.id, x: h.x, z: h.z, hp: h.hp, maxHp: h.st.maxHp, mana: h.mana, maxMana: h.st.maxMana, ad: h.st.ad, armor: h.st.armor, alive: h.alive, level: h.level, xp: h.xp, gold: h.gold, kda: [h.kills, h.deaths, h.assists], cs: h.cs, skill: [...h.skill], skillPts: h.skillPts, cds: h.cds.map((c) => Math.max(0, c - g.time)), items: [...h.items], order: h.order ? { type: h.order.type, x: h.order.x, z: h.order.z, target: h.order.target ? h.order.target.id : undefined } : null, cast: h.cast ? { type: h.cast.type } : null, cc: { stun: h.cc.stun, root: h.cc.root, air: h.cc.air }, buffs: [...h.buffs.keys()], recall: !!h.recall, sums: h.sum.map((x) => ({ id: x.id, left: Math.max(0, x.cd - g.time) })), home: h.home, dmgToChamp: h.dmgToChamp, inFountain: g.inFountain(h) } : null,
        champs: [...g.champs[0], ...g.champs[1]].map((u) => ({ name: u.name, team: u.team, x: u.x, z: u.z, hp: u.hp, alive: u.alive, level: u.level, player: u.isPlayer })),
        hud: { shop: hud.shopOpen, board: hud.boardOpen, menu: screens.isOpen('menu'), settings: screens.isOpen('settings'), select: screens.isOpen('select'), end: screens.isOpen('end'), title: !$('title').hidden }, counts: s.counts,
      };
    },
    cam(o) { Object.assign(app.session.cam.st, o); app.session.cam.place(); },
    preset(id) { stage.applyPreset(id); },
    quality(l) { app.settings.quality = 'auto'; autoQ.level = l; stage.setQuality(l); },
    /** 不画画面，直接把规则往前推这么多秒 */
    skip(sec) { app.session.step(Math.round(sec / TICK)); app.session.acc = 0; app.session.sync(1, 1 / 60); return app.session.game.time; },
    startGame(o = {}) {
      const others = CHAMP_LIST.map((c) => c.id).filter((id) => id !== o.pick).sort(() => Math.random() - 0.5);
      app.startGame({ pick: o.pick || 'garen', allies: o.allies || others.slice(0, 4), enemies: o.enemies || others.slice(4, 9), sums: o.sums || ['snowball', 'flash'], seed: o.seed });
      return app.session;
    },
    toTitle() { app.toTitle(); },
    openSelect() { screens.startSelect(); return true; },
    setSetting(k, v) { app.settings[k] = v; localStorage.setItem('hex.settings', JSON.stringify(app.settings)); app.applySettings(); },
    perf: () => ({ ...perf }),
    /** 标题画面那台导播镜头此刻的状态（机位、盯着谁）。给截图用 */
    get director() { return dir; },
    scene() { const out = []; stage.scene.traverse((o) => { if (o.isMesh || o.isPoints || o.isLine) { const g = o.geometry; out.push({ name: o.name || o.parent?.name || '', type: o.type, inst: o.isInstancedMesh ? o.count : 0, tris: g && g.index ? g.index.count / 3 : g && g.attributes.position ? g.attributes.position.count / 3 : 0, visible: o.visible, mat: Array.isArray(o.material) ? o.material.length : o.material.type }); } }); return out; },
    get app() { return app; }, get session() { return app.session; }, get stage() { return stage; }, get audio() { return audio; }, get hud() { return hud; }, get settings() { return app.settings; },
  };
  $('load').hidden = true;
  await step(0.9, '正在预热着色器…');
  await stage.prewarm();
  window.__sceneReady = true;
  if (params.get('play')) window.__game.startGame({ pick: params.get('play') });
  if (params.has('spectate')) { screens.closeModals(); hud.hide(); setSession({ seed: Number(params.get('seed') || 7), player: -1 }); app.mode = 'spectate'; stage.postfx.look({ fog: false, bars: 0 }); }
  if (params.get('skip')) window.__game.skip(Number(params.get('skip')));
  if (params.get('cam')) { try { window.__game.cam(JSON.parse(params.get('cam'))); } catch (e) { console.error(e); } }
  if (params.get('still')) { frame(performance.now(), 1 / 60); return; }
  const loop = (now) => { frame(now); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}

boot().catch(fail);
