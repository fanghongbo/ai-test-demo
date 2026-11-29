// 召唤物和桥上的小东西：提伯斯（火焰熊）、海克斯巨兽、战斗雪橇、到处乱蹦的魄罗。
// 前两个是四脚兽，共用一副骨架和一套走路的动画。模型面朝 +X，脚底在 y = 0；放成朝向 yaw 时用 group.rotation.y = -yaw
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RigBuilder, makeSkeleton } from '../gfx/rig.js';
import { loftGeometry } from '../gfx/loft.js';
import { sweep, boxUv, merge, placed, tube, blob } from '../gfx/geo.js';
import { makeDecal } from '../gfx/decals.js';
import { TEAM } from '../gfx/materials.js';
import { halfWidthAt } from '../core/const.js';
import { fbm2 } from '../core/mathx.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const SP = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
const bx = (w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => placed(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
const tinted = (base, hex, o = {}) => { const m = base.clone(); if (hex !== undefined) m.color.set(hex); Object.assign(m, o); return m; };
const glowMat = (M, hex, k) => { const m = M.glowBase.clone(); m.emissive.set(hex); m.emissiveIntensity = k; return m; };
const TAU = Math.PI * 2;
// 腿：从上往下，小腿和脚掌相对大腿根往前 / 往后偏多少
const LEG = { F: { mid: -0.05, foot: 0.07 }, B: { mid: 0.05, foot: -0.03 } };

/** 四脚兽的骨架：身体分三节（胯、腰、胸），脖子、头、下巴、两节尾巴，每条腿三节（大腿、小腿、脚掌） */
function beastRig(s) {
  const xf = s.len * 0.5, xb = -s.len * 0.5, RIG = [
    ['hips', null, xb * 0.55, s.h2, 0], ['spine', 'hips', 0, (s.h + s.h2) / 2, 0], ['chest', 'spine', xf * 0.75, s.h, 0],
    ['neck', 'chest', xf, s.h + 0.04, 0], ['head', 'neck', s.hx, s.hy, 0], ['jaw', 'head', s.hx + 0.02, s.hy - s.jaw, 0],
    ['tail1', 'hips', xb * 1.05, s.h2 + 0.06, 0], ['tail2', 'tail1', xb * 1.05 - s.tail, s.h2 + 0.16, 0],
  ];
  for (const [f, x, par] of [['F', xf * 0.9, 'chest'], ['B', xb * 0.9, 'hips']]) for (const [l, sz] of [['L', 1], ['R', -1]]) {
    const top = (f === 'F' ? s.h : s.h2) - 0.02;
    RIG.push([f + l + 'U', par, x, top, sz * s.w], [f + l + 'L', f + l + 'U', x + LEG[f].mid, top * 0.5, sz * s.w], [f + l + 'P', f + l + 'L', x + LEG[f].foot, 0.08, sz * s.w]);
  }
  return RIG;
}
// 躯干的形状：从尾巴根 (t=0) 到脖子根 (t=1)。半宽、背上鼓多高、肚子垂多低
const shape = (s) => ({
  at(t) { return [-s.len * 0.54 + s.len * 1.09 * t, s.h2 + (s.h - s.h2) * t - 0.03 * Math.sin(t * Math.PI)]; },
  wid: (t) => s.wid * (0.62 + 0.5 * Math.sin(Math.PI * t ** 0.9)),
  top: (t) => s.top * (0.7 + 0.45 * Math.sin(Math.PI * (t * 0.75 + 0.2))),
  bot: (t) => s.bot * (0.6 + 0.5 * Math.sin(Math.PI * (t * 0.8 + 0.1))),
});
// 躯干上某一点归哪根骨头管
const boneAt = (s, x) => (x < -s.len * 0.14 ? 'hips' : x < s.len * 0.2 ? 'spine' : 'chest');

/**
 * 造一头四脚兽。s 是身材（米），o：{ leg(front) → [大腿、小腿、脚踝的半径], kit(c) 自己的零件, animate(ctx) 加动画, atk 一口咬多久 }
 * @returns 和人形英雄同样的东西：{ group, tilt, body, mesh, B, pose, anim, mats }
 */
function buildBeast(mats, s, o) {
  const RIG = beastRig(s), BI = Object.fromEntries(RIG.map(([n], i) => [n, i])), skel = makeSkeleton(RIG), rb = new RigBuilder(BI), B = skel.B;
  const add = (key, g, bone) => rb.add(key, g, bone), sh = shape(s), hide = o.hideKey || 'hide';
  const body = loftGeometry((t, out) => out.set(...sh.at(t), 0), (t) => ({ a: sh.wid(t), bt: sh.top(t), bb: sh.bot(t) }), { rings: 24, radial: 22, ref: V(0, 0, -1) });
  rb.byParam(hide, body, [[0, 'hips'], [0.42, 'spine'], [0.78, 'chest']], 0.1);
  const rings = {};
  for (const [f, par] of [['F', 'chest'], ['B', 'hips']]) for (const [l, sz] of [['L', 1], ['R', -1]]) {
    const n = f + l, front = f === 'F', x = (front ? s.len : -s.len) * 0.45, z = sz * s.w, top = (front ? s.h : s.h2) - 0.02, [r0, r1, r2] = o.leg(front), off = LEG[f];
    const rad = (t) => (t < 0.5 ? lerp(r0, r1, t * 2) : lerp(r1, r2, (t - 0.5) * 2));
    const leg = loftGeometry((t, out) => out.set(x + (t < 0.5 ? off.mid * t * 2 : off.mid + (off.foot - off.mid) * (t - 0.5) * 2), top * (1 - t), z), (t) => ({ a: rad(t), bt: rad(t) * 1.06, bb: rad(t) * 1.06 }), { rings: 14, radial: 14, caps: [true, false] });
    rb.byParam(hide, leg, [[0, n + 'U'], [0.5, n + 'L']], 0.08);
    rings[n] = { x, top, z, front };
  }
  if (o.kit) o.kit({ rb, add, B, s, rings, body: sh, bone: (t) => boneAt(s, sh.at(t)[0]) });
  const [geo, keys] = rb.build();
  const mesh = new THREE.SkinnedMesh(geo, keys.map((k) => mats[k]));
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  const bodyGroup = new THREE.Group();
  bodyGroup.add(mesh); mesh.add(skel.root); bodyGroup.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(skel.list));
  const group = new THREE.Group(), tilt = new THREE.Group();
  group.add(tilt); tilt.add(bodyGroup);
  const rest = skel.list.map((b) => b.position.clone());
  const anim = { ph: 0, atk: null, swipe: false, slam: null, flinch: 0 };
  const S = (n, x, y, z) => { B[n].rotation.set(x, y, z); };

  /** 把这一刻的状态写进骨骼。u 是规则里的那个单位 */
  function pose(u, time, dt) {
    for (let i = 0; i < skel.list.length; i++) { skel.list[i].rotation.set(0, 0, 0); skel.list[i].position.copy(rest[i]); }
    tilt.rotation.set(0, 0, 0); tilt.position.set(0, 0, 0);
    if (!u) return;
    const speed = Math.hypot(u.vx || 0, u.vz || 0), run = Math.min(1, speed / 380), t = time + (u.id || 0) * 0.41;
    anim.ph += dt * (u.moving ? 5 + speed * 0.007 : 1.3);
    anim.flinch = Math.max(0, anim.flinch - dt * 5);
    const ph = anim.ph, held = u.cc.stun || u.cc.air, k = held ? 0.12 : 1;
    // 呼吸，走路时身体的起伏和轻微的左右扭
    B.hips.position.y += Math.abs(Math.sin(ph * 2)) * 0.028 * run + Math.sin(t * 1.5) * 0.008;
    S('hips', Math.sin(ph) * 0.035 * run, Math.sin(ph) * 0.05 * run, 0);
    S('spine', -Math.sin(ph) * 0.03 * run, -Math.sin(ph) * 0.06 * run, 0.015 * Math.sin(t * 1.5));
    S('chest', Math.sin(ph) * 0.035 * run, Math.sin(ph) * 0.05 * run, -0.015 * Math.sin(t * 1.5) - 0.12 * run);
    // 对角步：左前脚和右后脚一起迈
    for (const [n, off] of [['FL', 0], ['FR', Math.PI], ['BL', Math.PI], ['BR', 0]]) {
      const sw = Math.sin(ph + off);
      S(n + 'U', 0, 0, sw * 0.5 * run * k);
      S(n + 'L', 0, 0, -(0.06 + Math.max(0, -Math.sin(ph + off + 0.5)) * 0.6 * run) * k);
      S(n + 'P', 0, 0, -sw * 0.22 * run * k + 0.06 * k);
    }
    // 脖子、头、尾巴：站着的时候东张西望
    S('neck', 0, Math.sin(t * 0.7) * 0.12 * (1 - run), 0.03 * Math.sin(t * 2.1) - 0.1 * run);
    S('head', 0, Math.sin(t * 0.43 + 1) * 0.28 * (1 - run), -0.02 * Math.sin(t * 2.1));
    S('jaw', 0, 0, 0.03 + 0.03 * Math.sin(t * 3.3));
    S('tail1', 0, Math.sin(t * 2.3) * 0.25, -(0.3 + Math.sin(ph) * 0.05 * run));
    S('tail2', 0, Math.sin(t * 2.3 - 0.7) * 0.3, -0.2);
    // 咬一口：抬起一只前爪扑上去，张嘴，再落回来
    if (u.cast && u.cast.type === 'attack' && !anim.atk) anim.atk = { t0: time, dur: u.cast.total, total: o.atk ?? 0.5, side: (anim.swipe = !anim.swipe) ? 'FL' : 'FR' };
    if (anim.atk) {
      const a = anim.atk, kk = (time - a.t0) / a.total;
      if (kk >= 1) anim.atk = null;
      else {
        const w = Math.min(1, kk * a.total / Math.max(0.08, a.dur)), rec = kk < w ? 0 : ease((kk - w) / Math.max(0.05, 1 - w));
        tilt.rotation.z = w < 1 ? -0.14 * ease(w) : lerp(-0.2, 0, rec);
        tilt.position.x = w < 1 ? 0.12 * ease(w) : lerp(0.2, 0, rec);
        S(a.side + 'U', 0, 0, (w < 1 ? 1.25 * ease(w) : lerp(-0.5, 0, rec)) + 0.1);
        S(a.side + 'L', 0, 0, w < 1 ? -1.1 * ease(w) : lerp(0.2, 0, rec));
        S('jaw', 0, 0, w < 1 ? -0.55 * ease(w) : lerp(0.05, 0, rec));
        B.neck.rotation.z += (w < 1 ? ease(w) : 1 - rec) * 0.12;
      }
    }
    // 巨兽拍地：先人立起来，再整个砸下去，最后弹回来
    if (anim.slam) {
      const k2 = (time - anim.slam.t0) / anim.slam.delay;
      if (k2 >= 1.3) anim.slam = null;
      else if (k2 < 0.62) {
        const up = ease(k2 / 0.62);
        tilt.rotation.z = 0.5 * up; tilt.position.y = 0.55 * up;
        S('FLU', 0, 0, 1.1 * up); S('FRU', 0, 0, 1.1 * up); S('FLL', 0, 0, -1.0 * up); S('FRL', 0, 0, -1.0 * up);
        S('neck', 0, 0, -0.35 * up); S('jaw', 0, 0, -0.5 * up);
      } else if (k2 < 1) {
        const d = ease((k2 - 0.62) / 0.38);
        tilt.rotation.z = 0.5 - 0.78 * d; tilt.position.y = 0.55 - 0.66 * d;
        S('neck', 0, 0, 0.3 * d);
      } else {
        const d = ease((k2 - 1) / 0.3);
        tilt.rotation.z = -0.28 + 0.28 * d; tilt.position.y = -0.11 + 0.11 * d;
      }
    }
    if (held) { S('neck', 0, 0, 0.35); S('head', 0, 0, 0.25); S('jaw', 0, 0, -0.35); }
    if (anim.flinch > 0) B.spine.rotation.z += 0.1 * anim.flinch;
    if (u.cc.air) { tilt.rotation.z = -0.6; tilt.position.y = Math.min(2.4, (u.cc.airH || 120) / 100); }
    if (o.animate) o.animate({ B, S, u, time, dt, t, anim });
  }
  return { group, tilt, body: bodyGroup, mesh, B, pose, anim, mats, skel };
}

// ———— 提伯斯：炭壳里烧着岩浆的大熊 ————
const TIBBERS = { len: 1.25, h: 1.42, h2: 1.28, w: 0.3, wid: 0.56, top: 0.5, bot: 0.5, hx: 0.95, hy: 1.68, jaw: 0.15, tail: 0.16 };
export function createTibbers(M) {
  const mats = {
    hide: M.char, claw: tinted(M.cloth, 0x1c1614, { roughness: 0.45 }), mouth: tinted(M.cloth, 0x2a0606),
    ember: glowMat(M, 0xff8a2a, 4.5), eye: glowMat(M, 0xfff0a8, 6),
  };
  const rig = buildBeast(mats, TIBBERS, {
    leg: (front) => (front ? [0.2, 0.15, 0.15] : [0.24, 0.15, 0.13]), atk: 0.46,
    kit(c) {
      const hx = TIBBERS.hx, hy = TIBBERS.hy;
      c.add('hide', placed(SP(0.36, 18, 14), hx, hy, 0, 0, 0, 0, 1.08, 0.95, 0.95), 'head');
      c.add('hide', placed(SP(0.21, 14, 10), hx + 0.3, hy - 0.11, 0, 0, 0, 0, 1.25, 0.8, 0.85), 'head');          // 吻部
      c.add('claw', placed(SP(0.075, 10, 8), hx + 0.52, hy - 0.04, 0, 0, 0, 0, 0.8, 0.7, 1.1), 'head');          // 鼻子
      c.add('mouth', bx(0.26, 0.05, 0.22, hx + 0.33, hy - 0.19, 0), 'head');
      c.add('hide', placed(SP(0.18, 14, 10), hx + 0.05, hy - 0.27, 0, 0, 0, 0, 1.35, 0.5, 0.75), 'jaw');          // 下巴
      c.add('mouth', bx(0.3, 0.03, 0.2, hx + 0.2, hy - 0.22, 0), 'jaw');
      for (const sz of [-1, 1]) {
        c.add('claw', placed(new THREE.ConeGeometry(0.035, 0.13, 6), hx + 0.4, hy - 0.26, sz * 0.12, 0, 0, Math.PI), 'head');   // 上牙
        c.add('claw', placed(new THREE.ConeGeometry(0.028, 0.09, 6), hx + 0.42, hy - 0.25, sz * 0.055, 0, 0, Math.PI), 'head');
        c.add('claw', placed(new THREE.ConeGeometry(0.026, 0.08, 6), hx + 0.38, hy - 0.16, sz * 0.11), 'jaw');                  // 下牙
        c.add('eye', placed(SP(0.05, 10, 8), hx + 0.24, hy + 0.09, sz * 0.16), 'head');
        c.add('hide', placed(SP(0.1, 12, 8), hx - 0.12, hy + 0.33, sz * 0.24, 0, 0, 0, 0, 1, 1.15, 0.6), 'head');             // 耳朵
        c.add('claw', bx(0.2, 0.05, 0.07, hx + 0.22, hy + 0.15, sz * 0.15, 0, 0, sz * 0.35), 'head');                         // 眉骨
      }
      for (let k = 0; k < 5; k++) {                                                                                 // 背上一排烧焦的硬痂
        const t = 0.16 + k * 0.15, [x, y] = c.body.at(t), h = 0.26 - Math.abs(k - 2.5) * 0.03;
        c.add('hide', placed(new THREE.ConeGeometry(0.09, h, 6), x - 0.06, y + c.body.top(t) + h * 0.3, 0, 0, 0, 0.55), c.bone(t));
      }
      c.add('ember', placed(SP(0.3, 14, 10), 0.52, 1.2, 0, 0, 0, 0, 0.35, 0.9, 0.75), 'chest');                     // 胸口烧红的炉膛
      for (const [n, r] of Object.entries(c.rings)) {
        c.add('hide', placed(SP(0.19, 14, 10), r.x + 0.07, 0.1, r.z, 0, 0, 0, 0, 1.2, 0.55, 1.05), n + 'P');
        for (const k of [-1, 0, 1]) c.add('claw', placed(new THREE.ConeGeometry(0.035, 0.14, 6), r.x + 0.28, 0.08, r.z + k * 0.08, 0, 0, -Math.PI / 2), n + 'P');
      }
      c.add('hide', SP(0.1, 10, 8).translate(...c.B.tail2.userData.p), 'tail2');
    },
  });
  // 脚下那圈暗红的火光 = 身边 300 范围的灼烧
  const ring = makeDecal({ color: new THREE.Color(1.5, 0.45, 0.1), additive: true, ring: 0.95, ringW: 0.05, soft: 0.22, opacity: 0.7 });
  ring.position.y = 0.06; ring.scale.setScalar(3);
  rig.group.add(ring);
  return { ...rig, kind: 'pet', ring };
}

// ———— 海克斯巨兽：暗铁的身体外面压着一块块钢甲，牛一样的脑袋、往前弯的角，胸口一颗海克斯水晶 ————
// 巨兽：重做。铁甲野兽：暗铁的身体、一块压一块的钢甲、铜边金铆钉、牛一样的脑袋和往前弯的角、胸口的海克斯水晶
const HEX = 0x2fe6d6;                                                     // 海克斯水晶的青绿色
// 身材（米）：肩高、身长、两腿间距、头的位置
const BOSS = { len: 2.2, h: 1.72, h2: 1.5, w: 0.8, wid: 0.95, top: 0.56, bot: 0.56, hx: 1.72, hy: 1.86, jaw: 0.28, tail: 0.42 };
export function createBoss(M) {
  const mats = {
    iron: tinted(M.metal, 0x2e333c, { side: THREE.DoubleSide, roughness: 0.62 }), steel: tinted(M.metal, 0x9aa4b0, { side: THREE.DoubleSide }), bronze: M.bronze, gold: M.gold,
    glow: glowMat(M, HEX, 4), eye: glowMat(M, 0xff6a1a, 6), dark: tinted(M.cloth, 0x14161a, { roughness: 0.7 }),
  };
  const gears = [], vents = [];
  const rig = buildBeast(mats, BOSS, {
    hideKey: 'iron', leg: (front) => (front ? [0.36, 0.27, 0.27] : [0.42, 0.29, 0.26]), atk: 0.6,
    kit(c) {
      const s = BOSS, { hx, hy } = s, xf = s.len * 0.5;
      // 背上：五块一块压一块的钢甲，前缘一道铜边、一排金铆钉；甲片之间透出海克斯的光
      for (const [k, x] of [0.95, 0.56, 0.17, -0.22, -0.6].entries()) {
        const t = (x - c.body.at(0)[0]) / (c.body.at(1)[0] - c.body.at(0)[0]), y = c.body.at(t)[1], ry = c.body.top(t) + 0.09, rz = c.body.wid(t) + 0.1, bone = c.bone(t);
        c.add('steel', placed(new THREE.CylinderGeometry(1, 0.9, 0.48, 26, 1, true, 0.04 * Math.PI, 0.92 * Math.PI), x, y + 0.02, 0, 0, 0, Math.PI / 2, ry, 0.48, rz), bone);
        c.add('bronze', placed(new THREE.CylinderGeometry(1.012, 1.012, 0.05, 26, 1, true, 0.06 * Math.PI, 0.88 * Math.PI), x + 0.215, y + 0.02, 0, 0, 0, Math.PI / 2, ry, 0.05, rz), bone);
        c.add('bronze', placed(new THREE.CylinderGeometry(0.905, 0.905, 0.05, 26, 1, true, 0.06 * Math.PI, 0.88 * Math.PI), x - 0.215, y + 0.02, 0, 0, 0, Math.PI / 2, ry, 0.05, rz), bone);
        for (const a of [0.12, 0.3, 0.5, 0.7, 0.88]) c.add('gold', SP(0.042, 8, 6).translate(x + 0.16, y + 0.02 + Math.sin(a * Math.PI) * ry, Math.cos(a * Math.PI) * rz), bone);
        if (k < 4) c.add('glow', placed(new THREE.CylinderGeometry(1, 1, 0.03, 26, 1, true, 0.08 * Math.PI, 0.84 * Math.PI), x + 0.25, y + 0.02, 0, 0, 0, Math.PI / 2, ry - 0.004, 0.03, rz), bone);
      }
      // 侧腹：三道铜筋
      for (const sz of [-1, 1]) for (const dy of [-0.12, -0.3, -0.46]) c.add('bronze', tube([0.75, s.h + dy, sz * 0.93], [-0.75, s.h2 + dy, sz * 0.93], 0.03, 0.03, 6), 'spine');
      // 头：钢盔、护鼻、带牙的下巴、两只往前弯的角、橙色的眼睛、额头上的海克斯眼
      c.add('steel', placed(SP(0.52, 20, 14), hx, hy, 0, 0, 0, 0, 1.02, 0.92, 1.0), 'head');
      c.add('bronze', placed(new THREE.TorusGeometry(0.5, 0.035, 8, 24), hx - 0.12, hy + 0.02, 0, 0, Math.PI / 2 - 0.25, 0), 'head');            // 盔沿
      c.add('steel', bx(0.5, 0.4, 0.5, hx + 0.44, hy - 0.12, 0), 'head');                                                        // 吻部
      c.add('bronze', bx(0.52, 0.08, 0.1, hx + 0.45, hy + 0.1, 0), 'head');                                                      // 鼻梁
      c.add('dark', bx(0.3, 0.05, 0.36, hx + 0.46, hy - 0.3, 0), 'head');
      for (const sz of [-1, 1]) c.add('dark', placed(SP(0.05, 8, 6), hx + 0.7, hy - 0.06, sz * 0.13, 0, 0, 0, 0.6, 1, 1), 'head');               // 鼻孔
      c.add('iron', bx(0.58, 0.2, 0.46, hx + 0.2, hy - 0.28, 0), 'jaw');
      c.add('dark', bx(0.46, 0.03, 0.36, hx + 0.32, hy - 0.18, 0), 'jaw');
      for (const sz of [-1, 0, 1]) {
        c.add('gold', placed(new THREE.ConeGeometry(0.045, 0.15, 6), hx + 0.6, hy - 0.34, sz * 0.15, 0, 0, Math.PI), 'head');
        c.add('gold', placed(new THREE.ConeGeometry(0.04, 0.12, 6), hx + 0.5, hy - 0.15, sz * 0.12), 'jaw');
      }
      for (const sz of [-1, 1]) {
        c.add('bronze', SP(0.125, 12, 8).translate(hx + 0.26, hy + 0.1, sz * 0.23), 'head');
        c.add('eye', SP(0.078, 10, 8).translate(hx + 0.32, hy + 0.1, sz * 0.23), 'head');
        c.add('gold', bx(0.22, 0.05, 0.06, hx + 0.32, hy + 0.21, sz * 0.24, 0, 0, sz * 0.3), 'head');                           // 眉上的金条
        // 角：先往外上方长，再往前弯，尖上是金的
        const H = [[hx - 0.12, hy + 0.34, sz * 0.38], [hx - 0.36, hy + 0.66, sz * 0.62], [hx - 0.2, hy + 0.9, sz * 0.8], [hx + 0.3, hy + 0.92, sz * 0.86]];
        c.add('bronze', tube(H[0], H[1], 0.11, 0.085, 10), 'head');
        c.add('bronze', tube(H[1], H[2], 0.085, 0.055, 10), 'head');
        c.add('gold', tube(H[2], H[3], 0.055, 0.012, 10), 'head');
        c.add('gold', tube([hx + 0.34, hy - 0.2, sz * 0.24], [hx + 0.66, hy + 0.02, sz * 0.34], 0.055, 0.012, 8), 'jaw');        // 下巴上的獠牙
        c.add('bronze', tube([hx - 0.2, hy + 0.42, sz * 0.2], [hx - 0.42, hy + 0.86, sz * 0.26], 0.075, 0.09, 8), 'head');       // 脑后的排气管
        vents.push([new THREE.Vector3(hx - 0.42, hy + 0.88, sz * 0.26), 'head']);
      }
      c.add('glow', placed(new THREE.OctahedronGeometry(0.13), hx + 0.14, hy + 0.44, 0, 0, 0, 0, 1, 1.3, 1), 'head');
      c.add('bronze', placed(new THREE.TorusGeometry(0.14, 0.03, 8, 16), hx + 0.12, hy + 0.44, 0, 0, Math.PI / 2, 0), 'head');
      // 胸口的海克斯水晶，罩在一圈铜条里
      const cx = xf + 0.05, cy = s.h - 0.22;
      c.add('glow', placed(new THREE.OctahedronGeometry(0.3), cx + 0.14, cy, 0, 0, 0, 0, 1.2, 1, 1), 'chest');
      c.add('bronze', placed(new THREE.TorusGeometry(0.44, 0.05, 8, 22), cx, cy, 0, 0, Math.PI / 2, 0), 'chest');
      for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + k * Math.PI / 2; c.add('bronze', tube([cx - 0.1, cy + Math.cos(a) * 0.42, Math.sin(a) * 0.42], [cx + 0.32, cy + Math.cos(a) * 0.12, Math.sin(a) * 0.12], 0.03, 0.03, 6), 'chest'); }
      // 腿：肩膀上是钢的大圆球护肩，膝上铜箍，小腿前面一块护板，脚上金爪，后面一根活塞杆
      for (const [n, r] of Object.entries(c.rings)) {
        const rr = r.front ? 0.33 : 0.35;
        if (r.front) { c.add('steel', placed(SP(0.5, 18, 12), r.x - 0.02, r.top + 0.02, r.z, 0, 0, 0, 0, 1.05, 0.85, 1.0), n + 'U'); c.add('gold', placed(new THREE.TorusGeometry(0.43, 0.03, 8, 22), r.x - 0.02, r.top - 0.02, r.z, 0, 0, Math.PI / 2 + 0.5), n + 'U'); }
        else { c.add('steel', placed(SP(0.52, 18, 12), r.x + 0.02, r.top, r.z, 0, 0, 0, 0, 0.9, 1.0, 0.9), n + 'U'); c.add('gold', placed(new THREE.TorusGeometry(0.4, 0.03, 8, 22), r.x + 0.02, r.top, r.z, 0, 0, Math.PI / 2 + 0.5), n + 'U'); }
        c.add('bronze', placed(new THREE.CylinderGeometry(rr, rr, 0.12, 16), r.x + (r.front ? 0.05 : -0.03), r.top * 0.5, r.z), n + 'L');
        c.add('steel', bx(0.08, 0.42, 0.34, r.x + (r.front ? 0.22 : 0.22), r.top * 0.42, r.z), n + 'L');
        c.add('iron', placed(SP(0.42, 14, 10), r.x + 0.12, 0.2, r.z, 0, 0, 0, 0, 1.25, 0.5, 1.15), n + 'P');
        for (const k of [-1, 0, 1]) c.add('gold', placed(new THREE.ConeGeometry(0.07, 0.28, 6), r.x + 0.6, 0.16, r.z + k * 0.17, 0, 0, -Math.PI / 2), n + 'P');
        c.add('dark', tube([r.x - 0.05, r.top - 0.05, r.z + (r.z > 0 ? 0.3 : -0.3)], [r.x + 0.12, r.top * 0.5, r.z], 0.05, 0.05, 8), n + 'U');
      }
      // 尾巴：三节铁环节，尖上一颗亮的东西
      const t1 = c.B.tail1.userData.p, t2 = c.B.tail2.userData.p;
      c.add('iron', tube(t1, t2, 0.1, 0.08, 8), 'tail1');
      c.add('bronze', placed(new THREE.TorusGeometry(0.1, 0.025, 6, 14), t1[0] + 0.1, t1[1], 0, 0, Math.PI / 2, 0), 'tail1');
      c.add('iron', tube(t2, [t2[0] - 0.32, t2[1] + 0.14, 0], 0.08, 0.05, 8), 'tail2');
      c.add('bronze', placed(new THREE.TorusGeometry(0.085, 0.022, 6, 14), t2[0], t2[1], 0, 0, Math.PI / 2 + 0.4, 0), 'tail2');
      c.add('glow', placed(new THREE.OctahedronGeometry(0.1), t2[0] - 0.36, t2[1] + 0.16, 0), 'tail2');
    },
    animate({ time }) { for (const g of gears) g.rotation.z = time * 1.6; },
  });
  const tooth = [];
  for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU; tooth.push(bx(0.06, 0.06, 0.05, Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0, 0, 0, a)); }
  const gearGeo = merge([new THREE.CylinderGeometry(0.14, 0.14, 0.05, 14).rotateX(Math.PI / 2), ...tooth]);
  for (const sz of [-1, 1]) {
    const g = new THREE.Mesh(gearGeo, mats.gold);
    g.position.set(-0.02, -0.06, sz * 0.52); g.castShadow = true;
    rig.B.head.add(g); gears.push(g);
  }
  const ring = makeDecal({ color: new THREE.Color(HEX), additive: true, ring: 0.95, ringW: 0.03, soft: 0.12, opacity: 0.5 });
  ring.position.y = 0.06; ring.scale.setScalar(3.4);
  rig.group.add(ring);
  return { ...rig, kind: 'boss', ring, vents: () => vents.map(([v, bone]) => rig.B[bone].localToWorld(v.clone())) };
}
// ———— 战斗雪橇：两根雪橇脚、木头甲板、座椅，屁股后面一台海克斯引擎 ————
export function createSled(M, team) {
  const g = new THREE.Group(); g.name = 'sled';
  const metal = [], wood = [], bronze = [], dark = [], darkMat = tinted(M.cloth, 0x1c1e22);
  const runner = [[-1.25, 0.05], [0.5, 0.05], [0.92, 0.12], [1.2, 0.36], [1.36, 0.7]];
  for (const sz of [-1, 1]) {
    const z = sz * 0.46;
    // 橇脚：截面始终垂直于中心线，翘起来的橇头才不会被斜着切断
    metal.push(sweep([[-0.03, -0.04], [0.03, -0.04], [0.03, 0.04], [-0.03, 0.04]], runner.map(([x, y], k) => {
      const [ax, ay] = runner[Math.max(0, k - 1)], [bx2, by2] = runner[Math.min(runner.length - 1, k + 1)], L = Math.hypot(bx2 - ax, by2 - ay);
      return { p: V(x, y, z), n: V(-(by2 - ay) / L, (bx2 - ax) / L, 0), b: V(0, 0, 1) };
    }), { caps: true }));
    for (const x of [-0.75, 0.45]) metal.push(tube([x, 0.07, z], [x + 0.06, 0.43, sz * 0.44], 0.03, 0.03, 6));
    metal.push(tube([0.6, 0.62, sz * 0.5], [0.62, 0.1, sz * 0.47], 0.025, 0.025, 6), tube([-0.55, 0.62, sz * 0.5], [-0.57, 0.1, sz * 0.47], 0.025, 0.025, 6), tube([-0.55, 0.62, sz * 0.5], [0.6, 0.62, sz * 0.5], 0.025, 0.025, 6));
    bronze.push(placed(new THREE.TorusGeometry(0.11, 0.028, 8, 14), 1.4, 0.8, z, 0, Math.PI / 2, 0));                         // 橇头上的铜环
    bronze.push(tube([0.84, 0.14, z], [1.3, 0.68, z], 0.028, 0.028, 6));
  }
  metal.push(tube([-1.32, 0.68, 0], [-0.66, 0.68, 0], 0.24, 0.24, 14));                                                       // 引擎
  metal.push(tube([-1.3, 0.86, 0.12], [-1.3, 1.44, 0.12], 0.05, 0.06, 8), tube([-1.3, 0.86, -0.12], [-1.3, 1.44, -0.12], 0.05, 0.06, 8));
  wood.push(boxUv(bx(2.2, 0.09, 1.0, -0.1, 0.46, 0), 1.2));
  bronze.push(bx(2.26, 0.04, 1.06, -0.1, 0.5, 0));
  bronze.push(tube([1.36, 0.7, -0.46], [1.36, 0.7, 0.46], 0.03, 0.03, 8));                                       // 橇头的横杆
  for (const x of [-1.2, -0.99, -0.78]) bronze.push(placed(new THREE.CylinderGeometry(0.255, 0.255, 0.05, 14), x, 0.68, 0, 0, 0, Math.PI / 2));
  bronze.push(latheCap(0.24, 0.2).rotateZ(-Math.PI / 2).translate(-0.66, 0.68, 0));
  bronze.push(tube([-1.2, 0.5, -0.52], [-1.2, 1.72, -0.52], 0.02, 0.016, 6), SP(0.035, 8, 6).translate(-1.2, 1.74, -0.52));   // 旗杆
  bronze.push(tube([-1.35, 0.5, -0.46], [-1.35, 0.5, 0.46], 0.025, 0.025, 6));                                               // 推杆
  dark.push(bx(0.5, 0.08, 0.68, -0.25, 0.58, 0));
  for (const [list, mat] of [[metal, M.metal], [wood, M.wood], [bronze, M.bronze], [dark, darkMat]]) { const m = new THREE.Mesh(merge(list), mat); m.castShadow = m.receiveShadow = true; g.add(m); }
  const seatMat = tinted(M.cloth, TEAM[team].clone().multiplyScalar(0.55).add(new THREE.Color(0x1a1620)));
  const seat = new THREE.Mesh(merge([bx(0.52, 0.1, 0.72, -0.25, 0.67, 0), bx(0.09, 0.5, 0.72, -0.56, 0.9, 0, 0, 0, 0.1)]), seatMat);
  seat.castShadow = true; g.add(seat);
  const glow = glowMat(M, HEX, 3.6);
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.13).scale(1, 1.4, 1), glow);
  crystal.position.set(-1.0, 1.06, 0);
  const cage = new THREE.Mesh(merge([placed(new THREE.TorusGeometry(0.17, 0.02, 8, 16), -1.0, 0.99, 0, Math.PI / 2, 0, 0), ...[0, 1, 2, 3].map((k) => { const a = k * Math.PI / 2; return tube([-1.0 + Math.cos(a) * 0.17, 0.99, Math.sin(a) * 0.17], [-1.0 + Math.cos(a) * 0.12, 1.2, Math.sin(a) * 0.12], 0.016, 0.016, 6); })]), M.bronze);
  g.add(cage);
  g.add(crystal);
  const lamp = new THREE.Mesh(merge([SP(0.16, 12, 8).translate(1.4, 0.76, 0), SP(0.09, 10, 8).scale(1.2, 0.8, 0.9).translate(1.55, 0.7, 0), placed(new THREE.TorusGeometry(0.19, 0.02, 6, 16), 1.4, 0.76, 0, 0, Math.PI / 2, 0)]), M.bronze);
  lamp.castShadow = true; g.add(lamp);
  const light = new THREE.Mesh(SP(0.07, 10, 8), glowMat(M, HEX, 5));
  light.position.set(1.6, 0.74, 0); g.add(light);
  const banner = new THREE.Mesh(pennant(), tinted(M.cloth, TEAM[team], { side: THREE.DoubleSide }));
  banner.position.set(-1.19, 1.7, -0.5); g.add(banner);
  const pad = makeDecal({ color: TEAM[team].clone().multiplyScalar(1.4), additive: true, ring: 0.92, ringW: 0.05, soft: 0.3, opacity: 0.6 });
  pad.scale.setScalar(1.9); pad.position.y = 0.06; g.add(pad);
  return {
    group: g, kind: 'sled',
    /** 排气管口在世界里的位置（喷蒸汽用） */
    exhaust(out) { return out.set(-1.3, 1.46, 0.12).applyMatrix4(g.matrixWorld); },
    update(dt, time, riding) {
      crystal.position.y = 1.06 + Math.sin(time * 2.2) * 0.015; crystal.rotation.y = time * 0.8;
      glow.emissiveIntensity = riding ? 6 : 3.6 + Math.sin(time * 3) * 0.5;
      banner.rotation.y = Math.sin(time * 2.6) * 0.18; banner.rotation.z = Math.sin(time * 3.4) * 0.05 - 0.05;
      pad.visible = !riding; pad.material.uniforms.uOpacity.value = 0.5 + Math.sin(time * 2.4) * 0.12;
      g.position.y = riding ? Math.sin(time * 31) * 0.012 : 0;
      g.rotation.z = riding ? 0.05 : 0;
    },
  };
}
function latheCap(r, h) { const pts = []; for (let k = 0; k <= 5; k++) { const a = (k / 5) * Math.PI / 2; pts.push([r * Math.cos(a), h * Math.sin(a)]); } return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 14); }
function pennant() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.15, 0, -0.5, -0.085, 0.03], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0.5], 2));
  g.computeVertexNormals();
  return g;
}

// ———— 魄罗：桥上到处乱蹦的毛球，不参与战斗，有人靠近就往旁边躲 ————
function paint(g, r, gg, b) { const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; }
function mergeC(list) {
  const geos = list.map((src) => { const s = src.index ? src.toNonIndexed() : src, out = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv', 'color']) if (s.attributes[k]) out.setAttribute(k, s.attributes[k]); src.dispose(); return out; });
  const g = mergeGeometries(geos, false); g.computeBoundingSphere(); return g;
}
export function poroGeo() {
  const fur = [0.86, 0.79, 0.7], furDark = [0.7, 0.62, 0.54], parts = [];
  parts.push(paint(blob(0.2, (x, y, z) => 1 + (fbm2(x * 5 + 3, y * 5 + z * 4, 2, 3) - 0.5) * 0.16, { w: 26, h: 18 }), ...fur).scale(1, 0.94, 1).translate(0, 0.2, 0));
  parts.push(paint(SP(0.06, 8, 6), ...fur).translate(-0.2, 0.2, 0));
  for (const sz of [-1, 1]) {
    parts.push(paint(SP(0.019, 8, 6), 0.01, 0.01, 0.015).translate(0.168, 0.235, sz * 0.062));                       // 眼睛
    parts.push(paint(SP(0.006, 6, 4), 1, 1, 1).translate(0.184, 0.243, sz * 0.056));
    parts.push(paint(new THREE.ConeGeometry(0.02, 0.075, 6), 0.82, 0.74, 0.6).rotateX(sz * 0.5).rotateZ(-0.2).translate(0.05, 0.385, sz * 0.07));
    parts.push(paint(SP(0.05, 8, 6), ...fur).scale(1, 1.2, 0.7).translate(-0.01, 0.33, sz * 0.15));
    for (const sx of [-1, 1]) parts.push(paint(SP(0.04, 8, 6), ...furDark).scale(1.1, 0.7, 1.2).translate(sx * 0.09, 0.03, sz * 0.1));
  }
  parts.push(paint(SP(0.04, 10, 8), 0.8, 0.17, 0.22).scale(0.55, 1.5, 0.75).rotateZ(0.35).translate(0.185, 0.16, 0));   // 吐出来的舌头
  return mergeC(parts);
}

/** 魄罗们：一个实例化的网格。update 每帧调用，game 是当前这局（没有就传 null） */
export function createPoros(M, count = 16) {
  const mesh = new THREE.InstancedMesh(poroGeo(), M.fur, count);
  mesh.name = 'poros'; mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const inside = (x, z) => { const lim = halfWidthAt(x * 100) / 100 - 1.3; return [Math.max(-87, Math.min(87, x)), Math.max(-lim, Math.min(lim, z))]; };
  const P = [];
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1, x = -78 + (156 / (count - 1)) * i + (Math.random() - 0.5) * 6, z = side * (halfWidthAt(x * 100) / 100 - 1.7 - Math.random() * 1.2);
    P.push({ x, z, yaw: side > 0 ? -Math.PI / 2 : Math.PI / 2, tx: x, tz: z, fx: x, fz: z, ay: 0, y: 0, sy: 1, hop: 0, hopDur: 0.5, hops: 0, rest: Math.random() * 3, wait: null, land: 0, scare: Math.random() * 0.2, seed: Math.random() * 100 });
  }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  const angDiff = (a, b) => (((a - b) % TAU) + TAU * 1.5) % TAU - TAU * 0.5;
  function update(dt, time, game) {
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      p.scare -= dt;
      if (game && p.scare <= 0) {                                               // 怕人：有英雄、召唤物、巨兽靠近，就朝反方向连着蹦开
        p.scare = 0.2;
        let best = null, bd = 1e9;
        for (const u of game.units) {
          if (!u.alive || u.removed || (u.kind !== 'champ' && u.kind !== 'pet' && u.kind !== 'boss')) continue;
          const d = Math.hypot(u.x / 100 - p.x, u.z / 100 - p.z) - (u.kind === 'boss' ? 6 : 0);
          if (d < 4.2 && d < bd) { bd = d; best = u; }
        }
        if (best && p.hop <= 0 && p.rest > 0.15) {
          const dx = p.x - best.x / 100, dz = p.z - best.z / 100, L = Math.hypot(dx, dz) || 1;
          [p.tx, p.tz] = inside(p.x + (dx / L) * 3, p.z + (dz / L) * 3);
          p.yaw = Math.atan2(-(p.tz - p.z), p.tx - p.x);
          p.fx = p.x; p.fz = p.z; p.hop = p.hopDur = 0.4; p.hops = 2; p.rest = 0; p.wait = null;
        }
      }
      if (p.hop > 0) {
        p.hop -= dt;
        const k = Math.min(1, 1 - p.hop / p.hopDur);
        p.x = lerp(p.fx, p.tx, k); p.z = lerp(p.fz, p.tz, k); p.y = 0.26 * Math.sin(Math.PI * k);
        p.sy = k < 0.15 ? lerp(0.78, 1.1, k / 0.15) : k < 0.8 ? lerp(1.1, 1.04, (k - 0.15) / 0.65) : lerp(1.04, 0.8, (k - 0.8) / 0.2);
        if (p.hop <= 0) { p.land = 0.14; p.hops--; p.rest = p.hops > 0 ? 0.06 : 0.8 + Math.random() * 3; }
      } else {
        p.y = 0; p.land = Math.max(0, p.land - dt);
        p.sy = p.land > 0 ? lerp(1, 0.8, Math.sin(Math.PI * p.land / 0.14)) : lerp(p.sy, 1, Math.min(1, dt * 10));
        p.rest -= dt;
        if (p.rest <= 0 && p.wait == null) {                                    // 想好下一跳往哪蹦
          const a = Math.random() * TAU, r = 0.5 + Math.random() * 1.6;
          [p.tx, p.tz] = inside(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r);
          p.ay = Math.atan2(-(p.tz - p.z), p.tx - p.x); p.wait = 0.35;
        }
        if (p.wait != null) {
          p.wait -= dt; p.yaw += angDiff(p.ay, p.yaw) * Math.min(1, dt * 9);
          if (p.wait <= 0) { p.wait = null; p.fx = p.x; p.fz = p.z; p.hop = p.hopDur = 0.42 + Math.random() * 0.12; p.hops = 1 + (Math.random() < 0.4 ? 1 : 0); }
        } else p.yaw += Math.sin(time * 0.8 + p.seed) * 0.004;                   // 站着的时候东张西望
      }
      const wide = 1 / Math.sqrt(p.sy);
      mesh.setMatrixAt(i, _m.compose(_p.set(p.x, p.y, p.z), _q.setFromAxisAngle(_up, p.yaw), _s.set(wide, p.sy, wide)));
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  return { mesh, update, list: P };
}
