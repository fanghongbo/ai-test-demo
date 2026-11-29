// 把游戏里的单位摆到画面上：英雄、小兵、防御塔、枢纽、召唤物、巨兽、雪橇。位置在两个逻辑帧之间插值，所以 30 帧的逻辑看起来是顺的
import * as THREE from 'three';
import { createChampion } from './champions.js';
import { createMinionViews } from './minions.js';
import { createStructureViews } from './structures.js';
import { createTibbers, createBoss, createSled } from './creatures.js';
import { DECAL_GEO } from '../gfx/decals.js';
import { SHIELD_GEO } from '../gfx/shield.js';

const TAU = Math.PI * 2;
const SHARED_GEO = new Set([DECAL_GEO, SHIELD_GEO]);
const at = (a, b, k) => a + (b - a) * k;
const turn = (a, b, k) => a + ((((b - a) + Math.PI * 3) % TAU) - Math.PI) * k;

/** 把一组网格占的显存还回去。keep 里是大家共用的材质，不动 */
export function freeGroup(g, keep) {
  const geos = new Set(), mats = new Set();
  g.traverse((o) => {
    if (!(o.isMesh || o.isPoints || o.isLine)) return;
    geos.add(o.geometry);
    if (o.isSkinnedMesh && o.skeleton && o.skeleton.boneTexture) { o.skeleton.boneTexture.dispose(); o.skeleton.boneTexture = null; }   // 骨骼矩阵占的那张小贴图
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && m.isMaterial && !keep.has(m)) mats.add(m);
  });
  for (const x of geos) if (x && !SHARED_GEO.has(x)) x.dispose();
  for (const m of mats) m.dispose();
}
// 被打中时身上亮一下（发光度往上抬一点）
function flash(rig, k) {
  for (const key of rig.mats.keys) {
    const m = rig.mats[key];
    if (!m.userData.base) m.userData.base = m.emissive.clone();
    m.emissive.copy(m.userData.base).addScalar(k);
  }
}

export class UnitViews {
  constructor(stage, M, T, U, game, viewerTeam = 0) {
    this.game = game; this.stage = stage; this.M = M;
    this.team = Math.max(0, viewerTeam); this.open = viewerTeam < 0;        // 没有玩家的时候（标题画面）谁都看得见，脚下也不画圈
    this.keep = new Set(Object.values(M));
    this.champs = new Map(); this.structures = []; this.extra = new Map();
    const SV = this.SV = createStructureViews(M, T, U);
    for (const team of [0, 1]) {
      for (const t of game.turrets[team]) this.structures.push(SV.turret(t));
      this.structures.push(SV.nexus(game.nexus[team]), SV.fountain(team, team ? 73.8 : -73.8), SV.plaza(team, team ? 58 : -58), SV.relic(game.relics[team]));
    }
    for (const v of this.structures) stage.scene.add(v.group);
    for (const team of [0, 1]) for (const u of game.champs[team]) {
      const rig = createChampion(M, u.def.id, team);
      rig.group.position.set(u.x / 100, 0, u.z / 100);
      if (u.isPlayer) rig.ring.material.uniforms.uColor.value.setRGB(0.16, 1, 0.4);   // 自己脚下是绿圈
      stage.scene.add(rig.group);
      this.champs.set(u, rig);
    }
    this.minions = createMinionViews(U);
    stage.scene.add(this.minions.group);
  }

  /** 每个逻辑帧之前：记下现在的位置，留着给下一帧插值 */
  snapshot() { for (const u of this.game.units) if (u.alive) { u.px = u.x; u.pz = u.z; u.pf = u.facing; } }

  /** 规则里的事：巨兽要拍地了，让模型先立起来 */
  onEvent(e) {
    if (e.type !== 'bossSlam' || e.unit == null) return;
    const v = this.extra.get(this.game.byId(e.unit));
    if (v) v.anim.slam = { t0: this.game.time, delay: e.delay ?? 0.8 };
  }

  update(alpha, time, dt) {
    const g = this.game;
    for (const [u, rig] of this.champs) {
      const a = rig.anim, x = at(u.px ?? u.x, u.x, alpha) / 100, z = at(u.pz ?? u.z, u.z, alpha) / 100, f = turn(u.pf ?? u.facing, u.facing, alpha);
      const riding = u.alive && u.buffs.has('sled');
      // 骑雪橇的时候人往前挪一点，坐在雪橇的座子上
      rig.group.position.set(riding ? x + Math.cos(f) * 0.15 : x, riding ? -0.2 : 0, riding ? z + Math.sin(f) * 0.15 : z);
      rig.group.rotation.y = -f;
      if (u.alive) {
        if (a.dead > 0) { a.dead = 0; a.fade = 1; this.#fade(rig, 1); }
        rig.group.visible = this.open || u.team === this.team || u.vis === undefined || u.vis[0] || u.isPlayer;
        if (u.hp < (rig.lastHp ?? u.hp) - 0.5) a.flinch = 1;
        rig.lastHp = u.hp;
        a.flinch = Math.max(0, a.flinch - dt * 6);
        flash(rig, a.flinch > 0 ? 0.14 * a.flinch * a.flinch : 0);         // 只是提一亮，不能把人闪成一个白剪影
        a.sit = riding;
        if (rig.rocket) { const rocket = u.buffs.has('jinxRocket'); rig.rocket.visible = rocket; rig.minigun.visible = !rocket; }
        rig.ring.visible = !this.open && !riding && a.fade > 0.5;
        rig.pose(u, time, dt);
      } else {
        // 倒下、躺一会儿、淡掉
        a.dead = Math.min(1, a.dead + dt * 1.6);
        if (a.dead >= 1) { a.hold = (a.hold || 0) + dt; if (a.hold > 1.6) { a.fade = Math.max(0, a.fade - dt * 1.4); this.#fade(rig, a.fade); } }
        rig.pose({ ...u, cast: null, vx: 0, vz: 0, moving: false, dash: null, spin: 0, recall: null, cc: { stun: false, air: false } }, time, dt);
        rig.group.visible = a.fade > 0.01;
      }
      rig.ring.visible = !this.open && rig.group.visible && !riding;
    }
    this.minions.update(g, alpha, dt);
    for (const v of this.structures) v.update(dt, time);
    // 召唤物、巨兽、雪橇：规则里一出现就给它造个模型，没了就收掉
    if (((this.scan = (this.scan || 0) + 1) & 3) === 0) for (const u of g.units) {
      if (u.removed || this.extra.has(u) || (u.kind !== 'pet' && u.kind !== 'boss' && u.kind !== 'sled')) continue;
      const v = u.kind === 'pet' ? createTibbers(this.M) : u.kind === 'boss' ? createBoss(this.M) : createSled(this.M, u.team);
      this.stage.scene.add(v.group);
      this.extra.set(u, v);
    }
    for (const [u, v] of this.extra) {
      if (u.removed || (u.kind === 'pet' && !u.alive)) { this.stage.scene.remove(v.group); freeGroup(v.group, this.keep); this.extra.delete(u); continue; }
      v.group.position.set(at(u.px ?? u.x, u.x, alpha) / 100, 0, at(u.pz ?? u.z, u.z, alpha) / 100);
      v.group.rotation.y = -turn(u.pf ?? u.facing, u.facing, alpha);
      if (u.kind === 'sled') { v.update(dt, time, !!u.rider); continue; }
      v.group.visible = this.open || u.team === this.team || u.vis === undefined || u.vis[0];
      if (u.hp < (v.lastHp ?? u.hp) - 0.5) v.anim.flinch = 1;
      v.lastHp = u.hp;
      v.pose(u, time, dt);
      if (v.mats.hide?.emissiveMap) v.mats.hide.emissiveIntensity = 1.5 + 0.35 * Math.sin(time * 9.3) + 0.25 * Math.sin(time * 14.1);
    }
  }

  #fade(rig, k) {
    for (const key of rig.mats.keys) { const m = rig.mats[key]; if (m.opacity !== k) { m.transparent = k < 1; m.opacity = k; } }
    if (rig.rocket) { rig.rocket.material = rig.mats.metal; }
  }

  dispose() {
    for (const rig of this.champs.values()) { this.stage.scene.remove(rig.group); freeGroup(rig.group, this.keep); }
    for (const v of this.structures) { this.stage.scene.remove(v.group); freeGroup(v.group, this.keep); }
    for (const v of this.extra.values()) { this.stage.scene.remove(v.group); freeGroup(v.group, this.keep); }
    this.stage.scene.remove(this.minions.group);
    freeGroup(this.minions.group, this.keep);
    this.champs.clear(); this.extra.clear(); this.structures.length = 0;
  }
}
