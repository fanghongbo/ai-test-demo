// 模型层的检查：不开浏览器，在 Node 里把所有几何和骨架搭出来，跑一局机器人对局，看有没有 NaN、蒙皮权重对不对、特效层会不会被事件噎着
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Game } from '../src/core/game.js';
import { randomTeam } from '../src/core/champions/index.js';
import { TICK } from '../src/core/const.js';
import { mulberry32 } from '../src/core/mathx.js';
import { merge, mergeAll, sweep, slab, stack, tube, lathe, blob } from '../src/gfx/geo.js';
import { createChampion, KITS } from '../src/render/champions.js';
import { createTibbers, createBoss, createSled, createPoros, poroGeo } from '../src/render/creatures.js';
import { createMinionViews } from '../src/render/minions.js';
import { createStructureViews, crystalGeo } from '../src/render/structures.js';
import { createWorld } from '../src/render/world.js';
import { statueGeo, bastionGeo } from '../src/render/statues.js';
import { createBraziers } from '../src/render/braziers.js';
import { UnitViews, freeGroup } from '../src/render/units.js';
import { createVFX } from '../src/gfx/vfx.js';
import { createParticles } from '../src/gfx/particles.js';
import { makeDecal } from '../src/gfx/decals.js';
import { makeShield } from '../src/gfx/shield.js';

const mat = () => new THREE.MeshStandardMaterial();
const M = { deck: mat(), carved: mat(), granite: mat(), granite2: mat(), cliff: mat(), rock: mat(), snow: mat(), ice: mat(), metal: mat(), gold: mat(), bronze: mat(), cloth: mat(), clothP: new THREE.MeshPhysicalMaterial(), leather: mat(), skin: mat(), hair: mat(), hairP: new THREE.MeshPhysicalMaterial(), wood: mat(), glowBase: new THREE.MeshStandardMaterial({ emissive: 0xffffff }), char: mat(), fur: new THREE.MeshStandardMaterial({ vertexColors: true }) };
const T = { hex: null, ring: null, dot: null, cloth: {}, rock: {} };
const U = { uTime: { value: 0 }, uWind: { value: new THREE.Vector2(2, 1) }, uSnow: { value: 1 } };
const game = (seed = 1) => {
  const rand = mulberry32(seed * 7919 + 13), blue = randomTeam(rand);
  return new Game({ seed, champs: [...blue, ...randomTeam(rand, 5, blue)] });
};
const allFinite = (arr) => { for (const v of arr) if (!Number.isFinite(v)) return false; return true; };

/** 一副蒙皮网格：位置都是有限的数，每个顶点的权重加起来是 1，骨骼编号没越界 */
function checkSkin(rig, label) {
  const geo = rig.mesh.geometry, sw = geo.attributes.skinWeight, si = geo.attributes.skinIndex;
  assert.ok(allFinite(geo.attributes.position.array), `${label} 的顶点坐标里不能有 NaN`);
  assert.ok(allFinite(geo.attributes.normal.array), `${label} 的法线里不能有 NaN`);
  const nBones = rig.skel ? rig.skel.list.length : rig.mesh.skeleton.bones.length;
  for (let i = 0; i < sw.count; i++) {
    const sum = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i);
    if (Math.abs(sum - 1) > 1e-3) assert.fail(`${label} 第 ${i} 个顶点的蒙皮权重加起来是 ${sum}`);
    for (const k of [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)]) assert.ok(k < nBones, `${label} 的骨骼编号 ${k} 越界（一共 ${nBones} 根）`);
  }
  assert.ok(rig.mesh.material.every(Boolean), `${label} 有零件没分到材质`);
}

/** 摆一堆姿势（站着、跑、被打、放大、阵亡、被控），骨骼里不能出 NaN */
function poseALot(rig, label, states) {
  const base = { vx: 0, vz: 0, moving: false, cc: { stun: false, air: false }, cast: null };
  const list = states || [base, { ...base, vx: 330, vz: 120, moving: true }, { ...base, cc: { stun: true, air: false } }, { ...base, cc: { stun: false, air: true, airH: 140 } }, { ...base, cast: { type: 'attack', t: 0.1, total: 0.3 } }, { ...base, cast: { type: 'spell', t: 0.1, total: 0.4, i: 3 } }, { ...base, recall: { until: 1 } }, null];
  const bones = rig.skel ? rig.skel.list : rig.mesh.skeleton.bones;
  for (const [k, st] of list.entries()) {
    for (let f = 0; f < 40; f++) {
      rig.pose(st, k * 3.1 + f * 0.016, 0.016);
      for (const b of bones) assert.ok(allFinite([b.rotation.x, b.rotation.y, b.rotation.z, b.position.x, b.position.y, b.position.z]), `${label} 第 ${k} 种姿势第 ${f} 帧的骨骼出了 NaN`);
      assert.ok(allFinite([rig.tilt.rotation.x, rig.tilt.rotation.y, rig.tilt.rotation.z, rig.tilt.position.x, rig.tilt.position.y, rig.tilt.position.z]));
    }
    if (rig.anim) { rig.anim.dead = 0; rig.anim.atk = null; }
  }
}

test('十一位英雄的模型：蒙皮权重、骨骼编号、各部件的材质都对；脚在 y = 0，身高 1.2–2.4 米', () => {
  for (const id of Object.keys(KITS)) {
    const rig = createChampion(M, id, 0);
    checkSkin(rig, id);
    rig.mesh.geometry.computeBoundingBox();
    const bb = rig.mesh.geometry.boundingBox;
    assert.ok(bb.min.y > -0.1 && bb.min.y < 0.12, `${id} 的脚底应当在 y = 0 附近（${bb.min.y.toFixed(3)}；拖地的长裙下摆允许略低于地面）`);
    assert.ok(bb.max.y > 1.2 && bb.max.y < 2.4, `${id} 的身高应当在 1.2–2.4 米（${bb.max.y.toFixed(2)}）`);
    for (const extra of [rig.minigun, rig.rocket].filter(Boolean)) assert.ok(allFinite(extra.geometry.attributes.position.array), `${id} 的兵器坐标里有 NaN`);
    poseALot(rig, id);
    for (const key of rig.mats.keys) { const m = rig.mats[key]; assert.ok(m.isMaterial && allFinite([m.color.r, m.color.g, m.color.b, m.opacity]), `${id} 的 ${key} 材质颜色不对`); }
  }
});

test('提伯斯、海克斯巨兽：四脚兽的蒙皮和姿势（走路、咬、被拍、人立起来砸下去）', () => {
  for (const [label, make, hmin, hmax] of [['提伯斯', () => createTibbers(M), 1.8, 2.4], ['海克斯巨兽', () => createBoss(M), 2.6, 3.6]]) {
    const rig = make();
    checkSkin(rig, label);
    rig.mesh.geometry.computeBoundingBox();
    const y = rig.mesh.geometry.boundingBox.max.y;
    assert.ok(y > hmin && y < hmax, `${label} 的身高应当在 ${hmin}–${hmax} 米（${y.toFixed(2)}）`);
    assert.equal(rig.ring.isMesh, true, `${label} 脚下有一圈`);
    poseALot(rig, label, [{ vx: 0, vz: 0, moving: false, cc: { stun: false, air: false }, cast: null, alive: true }, { vx: 350, vz: 0, moving: true, cc: { stun: false, air: false }, cast: null }, { vx: 0, vz: 0, moving: false, cc: { stun: false, air: false }, cast: { type: 'attack', t: 0.05, total: 0.3 } }, { vx: 0, vz: 0, moving: false, cc: { stun: true, air: false }, cast: null }, { vx: 0, vz: 0, moving: false, cc: { stun: false, air: true, airH: 150 }, cast: null }]);
    // 巨兽拍地的一整套动作
    rig.anim.slam = { t0: 0, delay: 0.8 };
    for (let f = 0; f < 60; f++) {
      rig.pose({ vx: 0, vz: 0, moving: false, cc: { stun: false, air: false }, cast: null }, f * 0.03, 0.03);
      assert.ok(allFinite([rig.tilt.rotation.z, rig.tilt.position.y]), `${label} 拍地动作出了 NaN`);
    }
    const vents = rig.vents ? rig.vents() : [];
    for (const v of vents) assert.ok(allFinite([v.x, v.y, v.z]));
  }
});

test('雪橇、魄罗、小兵、防御塔、枢纽、泉水、图腾都搭得出来，坐标里没有 NaN', () => {
  for (const team of [0, 1]) {
    const sled = createSled(M, team);
    sled.group.traverse((o) => { if (o.isMesh) assert.ok(allFinite(o.geometry.attributes.position.array), '雪橇的坐标里有 NaN'); });
    for (const riding of [false, true]) for (let f = 0; f < 30; f++) sled.update(1 / 60, f / 30, riding);
    sled.exhaust(new THREE.Vector3());
  }
  const poros = createPoros(M, 12);
  assert.equal(poros.list.length, 12);
  const g0 = game(2);
  for (let f = 0; f < 900; f++) poros.update(1 / 30, f / 30, g0);
  for (const p of poros.list) {
    assert.ok(allFinite([p.x, p.z, p.y, p.yaw, p.sy]), '魄罗的位置出了 NaN');
    assert.ok(Math.abs(p.x) <= 87.01 && Math.abs(p.z) <= 16.01, `魄罗得待在桥上（${p.x.toFixed(1)}, ${p.z.toFixed(1)}）`);
  }
  const pg = poroGeo();
  assert.ok(pg.attributes.color && pg.attributes.color.count === pg.attributes.position.count, '魄罗是靠顶点色上色的');
  pg.computeBoundingSphere();
  assert.ok(pg.boundingSphere.radius < 0.4 && pg.boundingSphere.radius > 0.15);

  const minions = createMinionViews(U);
  for (const m of minions.group.children) {
    for (const k of ['position', 'normal', 'color', 'aBone', 'aTint', 'aPhase', 'aAmp', 'aAng']) assert.ok(m.geometry.attributes[k], `小兵 ${m.name} 缺属性 ${k}`);
    assert.ok(allFinite(m.geometry.attributes.position.array) && allFinite(m.geometry.attributes.color.array));
  }
  const g = game(3);
  for (let t = 0; t < 70; t += TICK) { g.update(TICK); }
  minions.update(g, 0.5, 1 / 60);
  const alive = g.units.filter((u) => u.alive && u.kind === 'minion' && !u.removed);
  const drawn = minions.group.children.reduce((s, m) => s + m.count, 0);
  assert.ok(drawn >= alive.length, `活着 ${alive.length} 只小兵，画出来 ${drawn} 只（曾经一只都没画）`);
  for (const m of minions.group.children) assert.ok(allFinite(m.instanceMatrix.array), '小兵的实例矩阵里有 NaN');

  const SV = createStructureViews(M, T, U);
  const views = [...g.turrets[0], ...g.turrets[1]].map((t) => SV.turret(t));
  views.push(SV.nexus(g.nexus[0]), SV.nexus(g.nexus[1]), SV.fountain(0, -73.8), SV.fountain(1, 73.8), SV.plaza(0, -58), SV.plaza(1, 58), SV.relic(g.relics[0]), SV.relic(g.relics[1]));
  for (const v of views) {
    v.group.traverse((o) => { if (o.isMesh && o.geometry.attributes.position) assert.ok(allFinite(o.geometry.attributes.position.array), `${v.kind} 的坐标里有 NaN`); });
    for (const dead of [false, true]) {
      if (v.unit && dead) v.unit.alive = false;
      for (let f = 0; f < 120; f++) v.update(1 / 60, f / 60);
    }
  }
  for (const b of bastionGeo().attributes.position.array) assert.ok(Number.isFinite(b));
  for (const kind of ['knight', 'archer', 'mage', 'sovereign']) for (const geo of [statueGeo(kind).body, statueGeo(kind).plinth]) assert.ok(allFinite(geo.attributes.position.array), `${kind} 雕像的坐标里有 NaN`);
  const cg = crystalGeo(2, 0.5, 0.3);
  assert.ok(allFinite(cg.attributes.position.array));
});

test('整座桥：桥面、栏杆、桥墩、城门、冰崖、火盆的位置都是有限的数，火盆都在栏杆上', () => {
  const world = createWorld(M);
  let meshes = 0, tris = 0;
  world.group.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    const p = o.geometry.attributes.position;
    assert.ok(allFinite(p.array), `${o.type} 的坐标里有 NaN`);
    tris += (o.geometry.index ? o.geometry.index.count : p.count) / 3;
  });
  assert.ok(meshes > 15 && meshes < 60, `桥大概由几十个网格组成（${meshes}）`);
  assert.ok(tris > 150000 && tris < 1500000, `桥的面数 ${Math.round(tris)}`);
  assert.equal(world.braziers.length, 8);
  for (const b of world.braziers) assert.ok(Math.abs(b.x) < 90 && Math.abs(b.z) > 10 && Math.abs(b.z) < 17 && b.y > 1.2, `火盆的位置 ${JSON.stringify(b)}`);
  const fire = createBraziers(M, T, world.braziers);
  assert.equal(fire.list.length, 8);
  for (let f = 0; f < 300; f++) fire.update(1 / 30, f / 30);
  assert.ok(fire.particles.count > 0 && fire.particles.count < 700, `火盆的粒子 ${fire.particles.count}`);
  assert.ok(allFinite(fire.particles.points.geometry.attributes.position.array));
});

test('几何小工具：带属性的合并留着顶点色和骨骼编号，普通合并只留三样；扫掠、旋转体、石块都算得出有限的结果', () => {
  const tag = (g) => { const n = g.attributes.position.count; g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(0.5), 3)); g.setAttribute('aBone', new THREE.Float32BufferAttribute(new Float32Array(n).fill(2), 1)); return g; };
  const all = mergeAll([tag(new THREE.SphereGeometry(1, 6, 4)), tag(new THREE.BoxGeometry(1, 1, 1))]);
  assert.ok(all.attributes.color && all.attributes.aBone, 'mergeAll 得把顶点色和自定义属性留着（小兵黑成一团就是因为它被丢了）');
  assert.equal(all.attributes.color.count, all.attributes.position.count);
  const few = merge([new THREE.SphereGeometry(1, 6, 4), new THREE.BoxGeometry(1, 1, 1)]);
  assert.deepEqual(Object.keys(few.attributes).sort(), ['normal', 'position', 'uv']);
  const sw = sweep([[-0.1, -0.1], [0.1, -0.1], [0.1, 0.1], [-0.1, 0.1]], [[0, 0, 0], [1, 0.2, 0], [2, 0.5, 1]].map((p) => ({ p: new THREE.Vector3(...p), n: new THREE.Vector3(0, 1, 0), b: new THREE.Vector3(0, 0, 1) })), { caps: true });
  for (const g of [sw, slab([[-1, -1], [1, -1], [1, 1], [-1, 1]], [[[0, 0], [0.4, 0], [0.4, 0.4], [0, 0.4]]], 0.5), stack([{ y: 0, rx: 1, rz: 1 }, { y: 1, rx: 0.5, rz: 0.6 }], 12), tube([0, 0, 0], [1, 2, 3], 0.2, 0.1, 8), lathe([[0, 0], [1, 0], [0.5, 1]], 12), blob(1, (x, y, z) => 1 + 0.1 * Math.sin(x * 3))]) {
    assert.ok(allFinite(g.attributes.position.array));
    assert.ok(allFinite(g.attributes.normal.array));
  }
  const d = makeDecal({ color: 0xff0000, tex: null, additive: true }), s = makeShield(null, 0, U);
  assert.equal(d.isMesh, true); assert.equal(s.mesh.isMesh, true);
  const partial = mergeAll([new THREE.SphereGeometry(1, 6, 4), tag(new THREE.BoxGeometry(1, 1, 1))]);   // 只留大家都有的属性，不会崩
  assert.ok(partial.attributes.position && !partial.attributes.color && !partial.attributes.aBone);
});

test('把一整局摆到画面上：英雄、小兵、塔、召唤物、巨兽、雪橇、特效都跟着规则走 8 分钟，不出错、不出 NaN，换局的时候收得干净', () => {
  const scene = new THREE.Scene(), stage = { scene, U, noise: null };
  const g = game(77);
  const views = new UnitViews(stage, M, T, U, g, 0);
  const particles = createParticles(null, 2600);
  scene.add(particles.points);
  const vfx = createVFX(stage, T, particles);
  vfx.bind(g);
  const before = scene.children.length;
  assert.ok(before > 12 && before < 80, `场上常驻的东西 ${before} 个`);
  const kinds = new Set();
  let maxZones = 0, maxDecals = 0;
  const check = () => {
    for (const [u, rig] of views.champs) assert.ok(allFinite([rig.group.position.x, rig.group.position.y, rig.group.position.z, rig.group.rotation.y]), `${u.name} 的模型位置出了 NaN`);
    for (const [u, v] of views.extra) { kinds.add(u.kind); assert.ok(allFinite([v.group.position.x, v.group.position.z, v.group.rotation.y]), `${u.kind} 的模型位置出了 NaN`); }
    maxZones = Math.max(maxZones, vfx.counts.zones); maxDecals = Math.max(maxDecals, vfx.counts.decals);
    assert.ok(Number.isFinite(particles.count) && particles.count <= 2600);
    assert.ok(allFinite(particles.points.geometry.attributes.position.array), '粒子坐标里有 NaN');
  };
  let forced = 0;
  for (let n = 0; n * TICK < 480 && !g.over; n++) {
    if (n === 1500 + 0 && forced === 0) { g.startHextech('beast'); forced++; }
    if (n === 4200 && forced === 1) { g.endHextech(); g.startHextech('sled'); forced++; }
    if (n === 9000 && forced === 2) { g.endHextech(); g.startHextech('urf'); forced++; }
    views.snapshot();
    for (const m of g.missiles) { m.px = m.x; m.pz = m.z; }
    g.update(TICK);
    for (const e of g.drain()) { vfx.onEvent(e); views.onEvent(e); }
    views.update(0.5, g.time, TICK);
    vfx.update(TICK, g.time);
    particles.update(TICK);
    if (n % 97 === 0) check();
  }
  check();
  for (const k of ['pet', 'boss', 'sled']) assert.ok(kinds.has(k), `这 8 分钟里 ${k} 应当出现过（有的话）`);
  assert.ok(maxZones < 60 && maxDecals < 400, `地上的圈最多 ${maxZones} 个范围、${maxDecals} 个记号`);
  assert.equal(g.events.length, 0);
  views.dispose();
  vfx.reset();
  scene.remove(vfx.group);
  scene.remove(particles.points);
  freeGroup(vfx.group, new Set());
  vfx.dispose();
  assert.deepEqual(scene.children.map((o) => o.name || o.type), [], '换局之后场上什么都不剩');
});
