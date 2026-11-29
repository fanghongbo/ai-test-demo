// 一局游戏的会话：按固定步长推进规则（30 帧 / 秒，和画面快慢无关），把单位摆到画面上，管视野、镜头。
// 特效、飘字、声音、界面都从这里订阅规则吐出来的事件
import * as THREE from 'three';
import { Game } from '../core/game.js';
import { TICK } from '../core/const.js';
import { randomTeam } from '../core/champions/index.js';
import { UnitViews, freeGroup } from '../render/units.js';
import { createCameraRig } from './camera.js';
import { createVisionMap } from '../gfx/vision.js';
import { createVFX } from '../gfx/vfx.js';
import { createParticles } from '../gfx/particles.js';

const DEG = Math.PI / 180;

export class Session {
  /**
   * @param {{stage, T, M, U}} env
   * @param {{champs?: string[], sums?: string[][], seed?: number, player?: number}} o  player：champs 里的序号，−1 = 全是机器人（观战）
   */
  constructor(env, o = {}) {
    const rand = randomTeam;
    let s = o.seed ?? 1;
    const rng = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    this.rng = rng;
    const blue = o.champs ? o.champs.slice(0, 5) : randomTeam(rng), red = o.champs ? o.champs.slice(5, 10) : randomTeam(rng, 5, blue);
    this.player = o.player ?? 0;
    this.game = new Game({ seed: o.seed ?? 1, champs: [...blue, ...red], player: this.player, sums: o.sums || null });
    this.views = new UnitViews(env.stage, env.M, env.T, env.U, this.game, this.player >= 0 ? 0 : -1);
    this.cam = createCameraRig(env.stage.camera, env.stage.renderer.domElement);
    this.cam.st.lock = this.player >= 0;
    this.vision = createVisionMap();
    this.particles = createParticles(env.T.dot, 2600);
    env.stage.scene.add(this.particles.points);
    env.stage.hide.push(this.particles.points);
    this.vfx = createVFX(env.stage, env.T, this.particles);
    this.vfx.bind(this.game);
    env.stage.postfx.finish.uniforms.tVision.value = this.vision.texture;
    env.stage.postfx.setMap(-84, 40, 168, -80);          // 视野图盖住的范围：x −84..84，z −40..40
    this.listeners = [];
    this.acc = 0; this.time = 0; this.frames = 0; this.counts = {}; this.paused = false; this.speed = 1;
    this.focus = { x: 0, z: 0 };
    const p = this.hero;
    if (p) this.cam.jump(p.x / 100, p.z / 100);
    else this.cam.jump(0, 0);
  }

  get hero() { return this.player >= 0 ? this.game.champs[0][this.player] : null; }

  errors = [];
  /** 同一种错只报一次，免得刷屏 */
  report(who, type, err) {
    const key = `${who}:${type}:${err && err.message}`;
    if (this.errors.length < 20 && !this.errors.includes(key)) { this.errors.push(key); console.error(`[session] ${who} 处理 ${type} 事件时出错：`, err); }
  }

  on(fn) { this.listeners.push(fn); return () => { const i = this.listeners.indexOf(fn); if (i >= 0) this.listeners.splice(i, 1); }; }

  /** 同步推进 n 个逻辑帧（检查和回放用）。中间的事件照常发给订阅者。不碰攒着的时间：实时循环里每帧都靠它。
   *  一次推很多帧（快进）的时候，特效也要跟着老去，不然快进完地上会压着几千个还没来得及散的圈 */
  step(n = 1) {
    for (let k = 0; k < n; k++) {
      this.views.snapshot();
      for (const m of this.game.missiles) { m.px = m.x; m.pz = m.z; }
      this.game.update(TICK);
      const ev = this.game.drain();
      for (const e of ev) {
        this.counts[e.type] = (this.counts[e.type] || 0) + 1;
        // 订阅者（特效、声音、界面）出一个错，不能把整局带停：记下来，接着发
        try { if (this.vfx) this.vfx.onEvent(e); } catch (err) { this.report('vfx', e.type, err); }
        for (const f of this.listeners) { try { f(e); } catch (err) { this.report('listener', e.type, err); } }
      }
      this.time += TICK;
      if (n > 1 && k % 3 === 2 && this.vfx) { this.vfx.update(3 * TICK, this.time); this.particles.update(3 * TICK); }
    }
  }

  /** 每个画面帧：先看攒够几个逻辑帧，再摆单位、更新视野 */
  update(dtReal) {
    if (this.game.over && this.overAt === undefined) this.overAt = this.time;
    const dt = Math.min(0.25, dtReal) * this.speed;
    if (!this.paused && !(this.game.over && this.time - this.overAt > 1.2)) {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= TICK && steps < 8) { this.step(); this.acc -= TICK; steps++; }
      if (steps === 8) this.acc = 0;
    }
    this.sync(Math.min(1, this.acc / TICK), dtReal);
  }

  sync(alpha, dtFrame) {
    const h = this.hero;
    this.views.update(alpha, this.time, dtFrame);
    if (h) { const rig = this.views.champs.get(h); this.focus.x = rig.group.position.x; this.focus.z = rig.group.position.z; }
    this.cam.update(dtFrame, h ? this.focus : null);
    if (this.vfx) { this.vfx.update(Math.min(0.05, dtFrame), this.time); this.particles.update(Math.min(0.05, dtFrame)); }
    if ((this.frames++ & 1) === 0) this.vision.update(this.stage.renderer, this.game, 0);
  }
  get stage() { return this.views.stage; }

  dispose() {
    this.views.dispose();
    this.stage.scene.remove(this.particles.points);
    this.particles.points.geometry.dispose(); this.particles.points.material.dispose();
    this.vfx.reset(); this.stage.scene.remove(this.vfx.group);
    freeGroup(this.vfx.group, new Set()); this.vfx.dispose();
    this.vision.dispose();
  }
}

export { DEG };
