// 特效：跟着规则里飞行物跑的光球 / 箭 / 钩子、地上的范围记号、风墙、夹子、护盾泡泡、各种技能的爆发。
// 全是“规则吐出事件 → 这里放一堆东西 → 东西自己老掉”。不改规则，只管好看
import * as THREE from 'three';
import { makeDecal } from './decals.js';
import { makeShield } from './shield.js';
import { shieldOf } from '../core/buffs.js';
import { TEAM } from './materials.js';

const U = (v) => v / 100;                                  // 规则单位 → 米
const ALLY = new THREE.Color(0x3a9dff), ENEMY = new THREE.Color(0xff3b22), GOLD = new THREE.Color(0xffc24a), NEUTRAL = new THREE.Color(0xff7a1a);
const theme = (hex, k = 2) => new THREE.Color(hex).multiplyScalar(k);

// 飞行物的样子：几何、颜色、大小、拖尾（颜色 / 每帧几个 / 大小 / 寿命）
const SHAPES = {
  orb: { geo: () => new THREE.SphereGeometry(0.15, 12, 8), k: 2.2, trail: [1, 0.12, 0.3] },
  aa: { geo: () => new THREE.ConeGeometry(0.045, 0.5, 6).rotateZ(-Math.PI / 2), k: 2.6, trail: [0, 0, 0] },
  arrow: { geo: () => new THREE.ConeGeometry(0.035, 0.7, 5).rotateZ(-Math.PI / 2), k: 2.2, trail: [0, 0, 0] },
  snowball: { geo: () => new THREE.SphereGeometry(0.17, 10, 8), color: () => theme(0xffffff, 2.4), trail: [1.6, 0.11, 0.35] },
  crystalArrow: { geo: () => new THREE.OctahedronGeometry(0.4).scale(0.6, 0.6, 1.7).rotateY(Math.PI / 2), k: 2.6, trail: [2.4, 0.3, 0.5] },
  fireball: { geo: () => new THREE.SphereGeometry(0.19, 10, 8), color: () => theme(0xff6a1a, 3.2), trail: [2.2, 0.26, 0.4] },
  boulder: { geo: () => new THREE.DodecahedronGeometry(0.34), lit: 0x8a7a6a, trail: [0.5, 0.2, 0.5], tint: 0xbfae9a },
  hook: { geo: () => new THREE.BoxGeometry(0.42, 0.14, 0.14), lit: 0xc9a24a, chain: true, trail: [0, 0, 0] },
  thrust: { geo: () => new THREE.SphereGeometry(0.3, 10, 6).scale(0.22, 0.9, 1), k: 2.6, trail: [1.6, 0.1, 0.2] },
  tornado: { geo: () => new THREE.ConeGeometry(0.75, 2.4, 12, 1, true).translate(0, 1.2, 0), color: () => theme(0xbfe9ff, 1.2), spin: true, trail: [1.4, 0.16, 0.45] },
  morganaQ: { geo: () => new THREE.SphereGeometry(0.2, 10, 8), k: 2.4, trail: [2, 0.12, 0.4] },
  zap: { geo: () => new THREE.BoxGeometry(1.5, 0.05, 0.05), k: 4, trail: [0, 0, 0] },
  superRocket: { geo: () => new THREE.CylinderGeometry(0.13, 0.15, 0.7, 10).rotateZ(-Math.PI / 2), color: () => theme(0xff5fa8, 2.4), trail: [2.2, 0.3, 0.7], tint: 0xd8d0c8 },
  leonaE: { geo: () => new THREE.ConeGeometry(0.16, 1.4, 6).rotateZ(-Math.PI / 2), k: 3.2, trail: [1.8, 0.1, 0.2] },
  hawk: { geo: () => new THREE.SphereGeometry(0.12, 8, 6), color: () => theme(0xcfe8ff, 2.6), trail: [1.8, 0.12, 0.5] },
  luxQ: { geo: () => new THREE.SphereGeometry(0.24, 12, 8), k: 2.8, trail: [2.4, 0.14, 0.35] },
  luxW: { geo: () => new THREE.SphereGeometry(0.2, 12, 8), color: () => theme(0xfff0b0, 2.6), trail: [2, 0.12, 0.35] },
};

export function createVFX(stage, T, particles) {
  const scene = stage.scene, group = new THREE.Group();
  group.name = 'vfx';
  scene.add(group);
  const litMats = new Map(), basicMats = new Map(), geos = new Map();
  const geoOf = (key) => { if (!geos.has(key)) geos.set(key, SHAPES[key].geo()); return geos.get(key); };
  const litMat = (hex) => { if (!litMats.has(hex)) litMats.set(hex, new THREE.MeshStandardMaterial({ color: hex, roughness: 0.5, metalness: 0.6 })); return litMats.get(hex); };
  const basicMat = (color) => { const k = color.getHexString() + '|' + color.r.toFixed(2); if (!basicMats.has(k)) basicMats.set(k, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); return basicMats.get(k); };
  const flyers = new Map(), pool = [], decalActive = [];
  const decalPool = [], beams = [], zones = new Map(), walls = new Map(), traps = new Map(), shields = new Map(), specials = [];
  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
  const emission = { n: 1, speed: 0.2, up: 0.4, life: 0.3, size: 0.1, g: 0, drag: 3, alpha: 0.8 };
  const unitOf = (id) => (id == null ? null : game.byId(id));
  let game = null;

  // ———— 飞行物 ————
  function spawnFlyer(m) {
    const vis = m.vis || { shape: 'orb' }, key = SHAPES[vis.shape] ? vis.shape : 'orb', S = SHAPES[key];
    const color = S.color ? S.color() : theme(vis.theme?.glow ?? vis.theme?.main ?? 0xffffff, S.k);
    let f = pool.pop();
    if (!f) {
      f = { mesh: new THREE.Mesh(geoOf(key), basicMat(color)), key: null, line: new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xd8c890, transparent: true, opacity: 0.8, fog: false })) };
      f.mesh.visible = false; f.mesh.renderOrder = 9; f.mesh.frustumCulled = false;
      group.add(f.mesh, f.line);
      f.line.visible = false;
    }
    if (f.key !== key) { f.mesh.geometry = geoOf(key); f.key = key; }
    f.mesh.material = S.lit ? litMat(S.lit) : basicMat(color);
    f.mesh.visible = true; f.mesh.scale.setScalar(1); f.mesh.position.set(U(m.x), 1.0, U(m.z));
    f.line.visible = false;
    f.m = m; f.key = key; f.S = S; f.tint = S.tint ? theme(S.tint, 1) : null; f.owner = m.owner;
    flyers.set(m, f);
  }
  function updateFlyers(dt, time) {
    for (const [m, f] of flyers) {
      if (m.gone) { release(m, f); continue; }
      const x = U(m.px ?? m.x), z = U(m.pz ?? m.z), y = f.key === 'tornado' ? 0 : 1.0;
      f.mesh.position.set(x, y, z);
      if (f.key === 'tornado') f.mesh.rotation.y = time * 9;
      else f.mesh.rotation.y = -Math.atan2(m.dz, m.dx);
      if (f.S.chain && f.owner && f.owner.alive) {                 // 钩子后面拖着一根锁链
        const p = f.line.geometry.attributes.position;
        p.setXYZ(0, U(f.owner.x), 1.1, U(f.owner.z)); p.setXYZ(1, x, y, z); p.needsUpdate = true;
        f.line.visible = true;
      }
      const tr = f.S.trail;
      if (tr[0]) {
        const n = tr[0] === 2 ? 2 : 1;
        particles.emit(x, y, z, { n, color: [f.tint ? f.tint.r : f.mesh.material.color.r, f.tint ? f.tint.g : f.mesh.material.color.g, f.tint ? f.tint.b : f.mesh.material.color.b], speed: 0.15, up: 0.3, life: tr[2], size: tr[1], g: f.key === 'superRocket' ? -0.4 : 0, drag: 3, alpha: 0.55 });
      }
    }
  }
  function release(m, f) { f.mesh.visible = false; f.line.visible = false; flyers.delete(m); pool.push(f); }

  // ———— 地上的圈、光柱 ————
  function ring(x, z, r, color, o = {}) {
    let d = decalPool.pop();
    if (!d) { d = makeDecal({ additive: true }); group.add(d); }
    const u = d.material.uniforms;
    // 颜色可以是 Color，也可以是 [r, g, b] 数组（数组直接塞进 Color 会变成 NaN，画出来就是黑斑）
    u.uColor.value.copy(color.isColor ? color : { r: color[0], g: color[1], b: color[2] });
    u.uRing.value = o.ring ?? 0.93; u.uRingW.value = o.ringW ?? 0.05; u.uFill.value = o.fill ?? 0; u.uSoft.value = o.soft ?? 0.25; u.uTexOn.value = 0;
    d.position.set(x, 0.07 + Math.random() * 0.02, z); d.scale.setScalar(r * (o.from ?? 0.2)); d.visible = true;
    d.userData = { t: 0, dur: o.dur ?? 0.45, r, from: o.from ?? 0.2, hold: o.hold ?? 0, a: o.alpha ?? 0.9 };
    decalActive.push(d);
    u.uOpacity.value = d.userData.a;
    return d;
  }
  function updateDecals(dt) {
    for (let i = decalActive.length - 1; i >= 0; i--) {
      const d = decalActive[i], u = d.userData;
      u.t += dt;
      const k = Math.min(1, u.t / u.dur);
      d.scale.setScalar(u.r * (u.from + (1 - u.from) * (1 - (1 - k) * (1 - k))));
      const fade = u.t > u.dur + u.hold ? 1 - (u.t - u.dur - u.hold) / 0.25 : 1;
      d.material.uniforms.uOpacity.value = u.a * Math.max(0, fade);
      if (fade <= 0) { d.visible = false; decalActive.splice(i, 1); decalPool.push(d); }
    }
  }

  function beam(x0, z0, x1, z1, y, width, color, dur, height = 0) {
    const len = Math.hypot(x1 - x0, height, z1 - z0), geo = new THREE.CylinderGeometry(width, width, 1, 10, 1, true);   // 从天上打下来的光柱：起点终点在同一个点，长度就是它的高度
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    mesh.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    _v.set(x1 - x0, height, z1 - z0);
    mesh.quaternion.setFromUnitVectors(_up, _v.clone().normalize());
    mesh.scale.set(1, len, 1);
    mesh.renderOrder = 9;
    group.add(mesh);
    beams.push({ mesh, t: 0, dur, w: width });
  }
  function updateBeams(dt) {
    for (let i = beams.length - 1; i >= 0; i--) {
      const b = beams[i];
      b.t += dt;
      const k = b.t / b.dur;
      b.mesh.material.opacity = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
      b.mesh.scale.x = b.mesh.scale.z = (0.4 + 0.6 * Math.min(1, k * 5)) * (1 + k * 0.6);
      if (k >= 1) { group.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh.material.dispose(); beams.splice(i, 1); }
    }
  }

  // ———— 范围、风墙、夹子 ————
  function addZone(e) {
    const kind = e.vis?.kind;
    if (!kind) return;
    const ally = e.team === 0, r = U(e.r ?? (e.shape?.r ?? 100));
    let color = ally ? ALLY : ENEMY, opacity = 0.75, soft = 0.22, fill = 0, telegraph = false, rim = null;
    if (kind === 'luxE') { color = ally ? new THREE.Color(0x8fd0ff) : new THREE.Color(0xff9a6a); soft = 0.5; opacity = 0.85; }
    else if (kind === 'morganaW') { color = new THREE.Color(0.2, 0.05, 0.3); soft = 0.85; opacity = 0.72; rim = theme(0x9a4ae8, 1.2); }
    else if (kind === 'morganaR') { color = ally ? new THREE.Color(0x8a5aff) : new THREE.Color(0xff4ad0); soft = 0.04; opacity = 0.5; }
    else if (kind === 'redemption') { color = GOLD; soft = 0.6; opacity = 0.8; }
    else if (kind === 'leonaR' || kind === 'bossSlam') { color = ally ? ALLY : (e.team === 2 ? NEUTRAL : ENEMY); telegraph = true; opacity = 0.85; soft = 0.05; }
    const d = makeDecal({ color, opacity, ring: 0.97, ringW: 0.035, soft });
    d.position.set(U(e.x), 0.08, U(e.z)); d.scale.setScalar(r);
    d.material.uniforms.uOpacity.value = opacity;
    group.add(d);
    // 莫甘娜的黑水潭：底下一层暗紫，上面再叠一圈发亮的紫边
    let glow = null;
    if (rim) { glow = makeDecal({ color: rim, additive: true, ring: 0.9, ringW: 0.07, soft: 0.12, opacity: 0.8 }); glow.position.set(U(e.x), 0.09, U(e.z)); glow.scale.setScalar(r); group.add(glow); }
    zones.set(e.id, { d, glow, e, kind, r, telegraph, t: 0, dur: e.dur, left: e.dur, tick: 0, ally, o0: opacity, ref: game.zones.find((q) => q.uid === e.id) });
  }
  function addWall(e) {
    const len = Math.hypot(U(e.x1) - U(e.x0), U(e.z1) - U(e.z0));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: stage.U.uTime, uColor: { value: theme(0x9fdcff, 1.3) }, uFade: { value: 1 }, uNoise: { value: stage.noise } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `uniform float uTime, uFade; uniform vec3 uColor; uniform sampler2D uNoise; varying vec2 vUv;
        void main() { float n = texture2D( uNoise, vec2( vUv.x * 2.5 + uTime * 0.35, vUv.y * 1.4 - uTime * 0.5 ) ).g; float edge = smoothstep( 0.0, 0.15, vUv.y ) * ( 1.0 - smoothstep( 0.75, 1.0, vUv.y ) ); gl_FragColor = vec4( uColor * ( 0.6 + n ), ( n * 0.55 + 0.12 ) * edge * uFade ); }`,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(len, 2.6), mat);
    mesh.position.set((U(e.x0) + U(e.x1)) / 2, 1.3, (U(e.z0) + U(e.z1)) / 2);
    mesh.rotation.y = -Math.atan2(U(e.z1) - U(e.z0), U(e.x1) - U(e.x0));
    mesh.renderOrder = 7;
    group.add(mesh);
    walls.set(e.id, { mesh, t: 0, dur: e.dur, left: e.dur });
  }
  const trapGeo = { base: new THREE.CylinderGeometry(0.3, 0.34, 0.07, 10), jaw: new THREE.ConeGeometry(0.1, 0.36, 4), eye: new THREE.SphereGeometry(0.05, 8, 6) };
  function addTrap(e) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(trapGeo.base, litMat(0x4a3a30));
    g.add(base);
    for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3; const jaw = new THREE.Mesh(trapGeo.jaw, litMat(0xb9c0c8)); jaw.position.set(Math.cos(a) * 0.17, 0.2, Math.sin(a) * 0.17); jaw.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); g.add(jaw); }
    const eye = new THREE.Mesh(trapGeo.eye, basicMat(theme(0xff3b22, 3)));
    eye.position.y = 0.1; g.add(eye);
    g.position.set(U(e.x), 0.04, U(e.z));
    g.rotation.y = Math.random() * 6.28;
    group.add(g);
    traps.set(e.id, { g, team: e.team });
  }

  // ———— 各种技能的爆发 ————
  const dust = [0.78, 0.8, 0.86], spark = [3, 2.4, 1.2], smoke = [0.35, 0.37, 0.42], gold = [3, 2.1, 0.6], teal = [0.5, 2.6, 2.6], purple = [1.5, 0.5, 2.6], blue = [1.2, 1.8, 3], fire = [3.4, 1.2, 0.25];
  const SNOW = [1.6, 1.7, 1.9], ROCK = [0.9, 0.8, 0.7], C = (c) => [c.r, c.g, c.b];
  // 世界坐标：给一个单位加上“它身前 lx、身侧 lz 米”的偏移
  const local = (u, lx, ly, lz, out) => { const f = u.facing || 0, x = U(u.px ?? u.x), z = U(u.pz ?? u.z); return out ? out.set(x + lx * Math.cos(f) - lz * Math.sin(f), ly, z + lx * Math.sin(f) + lz * Math.cos(f)) : [x + lx * Math.cos(f) - lz * Math.sin(f), ly, z + lx * Math.sin(f) + lz * Math.cos(f)]; };
  function fx(e) {
    const u = e.unit != null ? game.byId(e.unit) : null;
    const x = U(e.x ?? (u ? u.x : 0)), z = U(e.z ?? (u ? u.z : 0)), r = U(e.r ?? 120);
    const th = e.theme ? C(theme(e.theme.glow ?? e.theme.main, 2.4)) : spark, kind = e.fx;
    const puff = (n, color, o = {}) => particles.emit(x, 0.9, z, { n, color, speed: 2.2, up: 1.8, life: 0.5, size: 0.14, r: 0.4, g: 2.5, ...o });
    switch (kind) {
      case 'luxR': { const c = theme(0xfff0b0, 4); beam(U(e.x0), U(e.z0), U(e.x1), U(e.z1), 1.0, 1.1, c, 0.5); beam(U(e.x0), U(e.z0), U(e.x1), U(e.z1), 1.0, 2.4, theme(0xffe070, 1.2), 0.6); return; }
      case 'solarFlare': beam(x, z, x, z, 16, r * 0.9, theme(0xffc24a, 1.6), 0.5, 30); ring(x, z, r * 1.1, gold, { dur: 0.4, alpha: 1 }); puff(26, gold, { speed: 3, up: 2, life: 0.7, size: 0.3, r: r * 0.7 }); return;
      case 'solarCall': beam(x, z, x, z, 18, 1.5, theme(0xffd970, 1.6), 0.7, 36); ring(x, z, 3, gold, { dur: 0.5, alpha: 1 }); puff(30, gold, { speed: 3.4, up: 2.6, life: 0.8, size: 0.26, r: 2 }); return;
      case 'garenR': specials.push(garenSword(x, z)); ring(x, z, 2.4, gold, { dur: 0.5, alpha: 1 }); puff(30, gold, { speed: 3.4, up: 2.4, life: 0.7, size: 0.26, r: 0.6 }); return;
      case 'annieR': for (let k = 0; k < 4; k++) particles.emit(x + (Math.random() - 0.5) * r, 0.1, z + (Math.random() - 0.5) * r, { n: 18, color: fire, speed: 0.9, up: 5, life: 0.9, size: 0.5, g: -1, drag: 1.2 }); ring(x, z, r, [3.2, 1, 0.2], { dur: 0.5, alpha: 1 }); return;
      case 'annieW': for (let k = 0; k < 6; k++) { const d = 0.7 + k * 0.85; particles.emit(x + e.dx * d, 0.7, z + e.dz * d, { n: 7, color: fire, speed: 1.3, up: 1.8, life: 0.45, size: 0.42, r: 0.25 + k * 0.2, g: -1.6 }); } return;
      case 'blitzR': ring(x, z, r, [3, 2.8, 1.4], { dur: 0.35, alpha: 1, ringW: 0.03 }); particles.emit(x, 1, z, { n: 40, color: [3, 2.8, 1.4], speed: 5, up: 0.6, life: 0.3, size: 0.12, ring: true, r: r * 0.5 }); return;
      // 大落地：石头砸地的土、疾风墙的旋风、莫甘娜的黑水，都是一大圈
      case 'malR': case 'yasuoR': case 'morganaR': case 'shackle': {
        const c = kind === 'malR' ? dust : kind === 'yasuoR' ? [1.4, 2, 2.6] : purple;
        ring(x, z, r, c, { dur: 0.6, alpha: 0.9, soft: 0.3 });
        if (kind === 'malR') particles.emit(x, 0.1, z, { n: 40, color: dust, speed: 3.6, up: 2.4, life: 0.9, size: 0.5, r: r * 0.5, g: 2.2, drag: 1.6 });
        else particles.emit(x, 0.3, z, { n: 30, color: c, speed: 1.5, up: kind === 'yasuoR' ? 4.5 : 2.4, life: 0.9, size: 0.24, r: r * 0.6, g: -1.2 });
        return;
      }
      // 护盾、屏障一类的：往上升的一圈光点
      case 'guard': case 'granite': case 'blackShield': case 'manaBarrier': case 'locket': {
        const c = kind === 'guard' ? th : kind === 'granite' ? dust : kind === 'blackShield' ? purple : kind === 'manaBarrier' ? blue : gold, big = kind === 'locket';
        ring(x, z, big ? r : 1.05, c, { dur: 0.6, alpha: 0.9, soft: 0.3 });
        particles.emit(x, 0.3, z, { n: big ? 24 : 10, color: c, speed: 0.8, up: 2.6, life: 0.7, size: 0.14, r: big ? r * 0.6 : 0.4, g: -1 });
        return;
      }
      // 打在单个目标身上的一下：金色的是日光，别的是各家的主题色
      case 'yiQEnd': case 'luxPop': case 'sunPop': case 'leonaQ': case 'chomp': case 'boulderHit': case 'garenQ': case 'uppercut': {
        const c = kind === 'sunPop' || kind === 'leonaQ' ? gold : kind === 'boulderHit' || kind === 'uppercut' ? ROCK : kind === 'chomp' ? [3, 0.8, 1.6] : kind === 'yiQEnd' ? [0.8, 2.4, 1] : th, heavy = kind === 'boulderHit' || kind === 'uppercut';
        ring(x, z, heavy ? 1.5 : 1.0, c, { dur: 0.4, alpha: 0.85 });
        puff(heavy ? 18 : 12, c, heavy ? { g: 5, size: 0.2 } : {});
        return;
      }
      case 'empower': puff(8, [gold, fire, teal][e.spell ?? 0], { speed: 1.2, up: 1.4, life: 0.4, size: 0.12, r: 0.5, g: -0.5 }); return;
      case 'annieStack': { const ready = e.n >= 4; puff(ready ? 16 : 4, fire, { speed: ready ? 2 : 0.8, size: 0.12 }); if (ready) ring(x, z, 1.1, [3.2, 1, 0.2], { dur: 0.5, alpha: 0.8 }); return; }
      case 'refund': puff(8, blue, { speed: 0.8, size: 0.11, g: -1 }); return;
      case 'overdrive': case 'yiR': { const c = kind === 'yiR' ? [3, 0.9, 0.5] : gold; ring(x, z, 1.2, c, { dur: 0.5, alpha: 0.8 }); puff(10, c, { speed: 1.2 }); return; }
    }
    if (kind === 'slam' || kind === 'quake' || kind === 'sledLand' || kind === 'superBoom') { ring(x, z, r, kind === 'sledLand' ? SNOW : dust, { dur: 0.55, alpha: 0.5, soft: 0.1 }); particles.emit(x, 0.1, z, { n: 34, color: kind === 'sledLand' ? SNOW : kind === 'superBoom' ? [3, 1.2, 1.6] : dust, speed: 3.2, up: 1.6, life: 0.8, size: 0.5, r: r * 0.6, g: 2.2, drag: 1.6 }); return; }
    if (kind === 'frost' || kind === 'luxEBoom') { ring(x, z, r, kind === 'frost' ? [1.2, 1.8, 2.6] : [2.8, 2.6, 1.4], { dur: 0.45, alpha: 0.9 }); puff(24, kind === 'frost' ? [1.2, 1.8, 2.6] : [2.8, 2.6, 1.4], { speed: 2.4, size: 0.16, r: r * 0.5 }); return; }
    // 通用：主题色的一圈 + 一把火星。r 小的就是打个闪
    ring(x, z, Math.max(0.5, r), th, { dur: Math.max(0.3, Math.min(0.6, r * 0.2 + 0.25)), alpha: r > 1.5 ? 0.85 : 0.55, soft: r > 1.5 ? 0.3 : 0.5 });
    puff(r > 1.5 ? 22 : 9, th, r > 1.5 ? { speed: 2.6, size: 0.22, r: r * 0.4 } : {});
  }
  function garenSword(x, z) {
    const g = new THREE.Group(), m = litMat(0xd9d2c0);
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.46, 3.4, 0.08).translate(0, 2.0, 0), m), new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, 0.16).translate(0, 0.22, 0), litMat(0xd9a84a)), new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.5).translate(0, -0.1, 0), m));
    g.position.set(x, 13, z); g.rotation.z = 0.06;
    group.add(g);
    return { mesh: g, t: 0, kind: 'sword', x, z };
  }

  // ———— 规则吐出来的事件 ————
  function onEvent(e) {
    switch (e.type) {
      case 'missile': { const m = game.missiles.find((q) => q.uid === e.id); if (m) spawnFlyer(m); break; }
      case 'missileEnd': for (const [m, f] of flyers) if (m.uid === e.id) { m.gone = true; } break;
      case 'zone': addZone(e); break;
      case 'zoneEnd': { const z = zones.get(e.id); if (z) z.left = Math.min(z.left, 0.25); break; }
      case 'wall': addWall(e); break;
      case 'wallEnd': { const w = walls.get(e.id); if (w) w.left = Math.min(w.left, 0.25); break; }
      case 'trap': addTrap(e); break;
      case 'trapEnd': { const t = traps.get(e.id); if (t) { group.remove(t.g); traps.delete(e.id); } break; }
      case 'fx': fx(e); break;
      case 'dmg': { const c = e.kind === 'magic' ? [1.6, 1.2, 3] : e.kind === 'true' ? [3, 3, 3] : spark; particles.emit(U(e.x), 0.95, U(e.z), { n: e.crit ? 9 : 4, color: c, speed: e.crit ? 2.6 : 1.6, up: 1.2, life: 0.3, size: 0.11 }); if (e.absorbed > 0 && e.amount < e.absorbed) particles.emit(U(e.x), 1.0, U(e.z), { n: 5, color: [1.2, 1.6, 3], speed: 1, up: 0.6, life: 0.3, size: 0.12 }); break; }
      case 'heal': { const t = unitOf(e.target); if (t) particles.emit(U(t.x), 0.5, U(t.z), { n: 3, color: [0.8, 3, 1], speed: 0.4, up: 1.3, life: 0.6, size: 0.13, g: -0.4 }); break; }
      case 'pet': case 'petEnd': { const c = [3.4, 1.2, 0.25]; particles.emit(U(e.x), 0.6, U(e.z), { n: 44, color: c, speed: 2.4, up: 4, life: 1.1, size: 0.5, r: 0.9, g: -1.2, drag: 1.2 }); particles.emit(U(e.x), 0.3, U(e.z), { n: 14, color: smoke, speed: 1, up: 2, life: 1.6, size: 0.8, r: 0.6, g: -0.6, alpha: 0.3 }); ring(U(e.x), U(e.z), 2.2, c, { dur: 0.6, alpha: 0.9, soft: 0.5 }); break; }
      case 'bossSpawn': { ring(0, 0, 5.2, teal, { dur: 1.2, alpha: 1, soft: 0.4 }); particles.emit(0, 0.2, 0, { n: 70, color: teal, speed: 4, up: 5, life: 1.2, size: 0.22, r: 2, g: 2 }); particles.emit(0, 0.2, 0, { n: 30, color: dust, speed: 3.5, up: 1.6, life: 1.2, size: 0.7, r: 1.5, g: 2, drag: 1.4 }); break; }
      case 'bossDown': { ring(U(e.x), U(e.z), 4.8, gold, { dur: 1.0, alpha: 1, soft: 0.3 }); particles.emit(U(e.x), 1.2, U(e.z), { n: 80, color: gold, speed: 5, up: 5, life: 1.3, size: 0.26, r: 1, g: 3 }); particles.emit(U(e.x), 1.0, U(e.z), { n: 24, color: teal, speed: 3, up: 3, life: 1.5, size: 0.4, r: 1, g: -0.5 }); break; }
      case 'bossLeave': { ring(0, 0, 4.2, teal, { dur: 1.0, alpha: 0.9, soft: 0.5 }); particles.emit(0, 1.0, 0, { n: 60, color: teal, speed: 1.6, up: 4, life: 1.4, size: 0.26, r: 1.6, g: -1 }); break; }
      case 'sledStart': { const w = unitOf(e.unit); if (w) { ring(U(w.x), U(w.z), 1.8, teal, { dur: 0.5, alpha: 0.9 }); particles.emit(U(w.x), 0.2, U(w.z), { n: 20, color: SNOW, speed: 3, up: 1.4, life: 0.6, size: 0.26, g: 3 }); } break; }
      case 'death': particles.emit(U(e.x), 0.6, U(e.z), { n: 16, color: [0.5, 0.55, 0.8], speed: 1.2, up: 1.2, life: 0.9, size: 0.4, g: -0.2, alpha: 0.4 }); break;
      case 'minionDeath': particles.emit(U(e.x), 0.4, U(e.z), { n: 6, color: e.by != null ? C(GOLD) : [0.5, 0.55, 0.8], speed: 1, up: 1.2, life: 0.5, size: 0.2, g: e.by != null ? 4 : -0.2 }); break;
      case 'blink': particles.emit(U(e.x), 0.9, U(e.z), { n: 14, color: [2, 2, 3], speed: 1.6, up: 1, life: 0.35, size: 0.12 }); break;
      case 'dash': particles.emit(U(e.x0), 0.4, U(e.z0), { n: 8, color: [1.6, 1.8, 2.4], speed: 1.4, up: 0.6, life: 0.4, size: 0.2, g: 0.5 }); break;
      case 'spin': { const u = unitOf(e.unit); if (u && Math.random() < 0.6) particles.emit(U(u.x), 0.25, U(u.z), { n: 2, color: dust, speed: 2.4, up: 0.3, life: 0.35, size: 0.22, g: 1.5, ring: true, r: 1.3 }); break; }
      case 'turretDown': { const u = unitOf(e.unit); const x = u ? U(u.x) : 0, z = u ? U(u.z) : 0; (ring(x, z, 3.2, TEAM[e.team].clone().multiplyScalar(2.4), { dur: 0.8, alpha: 1 })); particles.emit(x, 1.5, z, { n: 40, color: dust, speed: 3.4, up: 2.6, life: 1.1, size: 0.6, g: 2.5 }); break; }
      case 'gameover': { for (const n of game.nexus) { (ring(U(n.x), U(n.z), 9, TEAM[n.team].clone().multiplyScalar(2.6), { dur: 1.4, alpha: 1 })); particles.emit(U(n.x), 1.5, U(n.z), { n: 60, color: dust, speed: 5, up: 4, life: 1.4, size: 0.6, g: 2 }); } break; }
    }
  }

  function update(dt, time) {
    updateFlyers(dt, time);
    updateDecals(dt);
    updateBeams(dt);
    for (const [id, z] of zones) {
      z.t += dt; z.left -= dt;
      const fade = Math.min(1, z.left / 0.25);
      if (z.left <= 0) { group.remove(z.d); z.d.material.dispose(); if (z.glow) { group.remove(z.glow); z.glow.material.dispose(); } zones.delete(id); continue; }
      z.d.material.uniforms.uOpacity.value = z.o0 * fade;
      if (z.glow) z.glow.material.uniforms.uOpacity.value = 0.8 * fade;
      if (z.telegraph) z.d.material.uniforms.uFill.value = Math.min(1, z.t / z.dur) * 0.85;
      if (z.kind === 'morganaW') { z.tick += dt; if (z.tick > 0.09) { z.tick = 0; particles.emit(z.d.position.x, 0.05, z.d.position.z, { n: 1, color: [1.4, 0.5, 2.6], speed: 0.2, up: 0.9, life: 0.8, size: 0.3, r: z.r * 0.8, g: -0.3, alpha: 0.5 }); } }
      if (z.ref && z.ref.follow && z.ref.follow.alive) z.d.position.set(U(z.ref.follow.x), 0.08, U(z.ref.follow.z));
      z.d.visible = z.ally || z.e.team === 2 || visible(z.d.position.x, z.d.position.z);
      if (z.glow) { z.glow.position.set(z.d.position.x, 0.09, z.d.position.z); z.glow.visible = z.d.visible; }
    }
    for (const [id, w] of walls) { w.t += dt; w.left -= dt; w.mesh.material.uniforms.uFade.value = Math.min(1, w.t * 5) * Math.min(1, w.left / 0.25); if (w.left <= 0) { group.remove(w.mesh); w.mesh.geometry.dispose(); w.mesh.material.dispose(); walls.delete(id); } }
    for (const t of traps.values()) t.g.visible = t.team === 0 || visible(t.g.position.x, t.g.position.z);
    ambient(dt);
    // 身上有护盾的英雄：罩一层泡泡
    for (const team of [0, 1]) for (const u of game.champs[team]) {
      const amt = u.alive ? shieldOf(u) : 0;
      let s = shields.get(u);
      if (amt > 0.5) {
        if (!s) { s = makeShield(T.hex, 0, stage.U); s.mesh.scale.set(0.75, 1.3, 0.75); group.add(s.mesh); shields.set(u, s); }
        s.mesh.visible = u.team === 0 || u.isPlayer || visible(U(u.x), U(u.z));
        s.mesh.position.set(U(u.px ?? u.x), 0.95, U(u.pz ?? u.z));
        s.set(T.hex, shieldOf(u, true) > 0.5 ? [1.4, 0.6, 3] : [1.2, 1.8, 3], [0.75, 1.3, 0.75]);
        s.uniforms.uStrength.value = 0.35 + 0.35 * Math.min(1, amt / 120) + 0.12 * Math.sin(time * 9);
      } else if (s) { group.remove(s.mesh); shields.delete(u); }
    }
    for (let i = specials.length - 1; i >= 0; i--) {
      const s = specials[i];
      s.t += dt;
      if (s.kind === 'sword') { s.mesh.position.y = s.t < 0.3 ? 13 * (1 - (s.t / 0.3) ** 2) : 0; s.mesh.rotation.z = s.t < 0.3 ? 0.06 * (1 - s.t / 0.3) : 0; if (s.t > 1.1) { s.mesh.position.y += dt * 6; } if (s.t > 1.9) { group.remove(s.mesh); specials.splice(i, 1); } }
    }
  }
  // 常驻的小特效：提伯斯身上舔着的火、巨兽排气管里的蒸汽、雪橇的尾气和骑过去卷起的雪
  let emberT = 0, steamT = 0, puffT = 0;
  function ambient(dt) {
    if (!game) return;
    emberT += dt; steamT += dt; puffT += dt;
    const ember = emberT > 0.04, steam = steamT > 0.1, puff = puffT > 0.42;
    if (!(ember || steam || puff)) return;
    if (ember) emberT = 0;
    if (steam) steamT = 0;
    if (puff) puffT = 0;
    for (const u of game.units) {
      if (!u.alive || u.removed) continue;
      if (u.kind === 'pet') {
        if (!ember) continue;
        const a = Math.random() * 6.28, rr = Math.random(), [px, , pz] = local(u, Math.cos(a) * rr * 0.9, 0, Math.sin(a) * rr * 0.5);
        particles.emit(px, 1.5 + Math.random() * 0.5, pz, { n: 2, color: Math.random() < 0.3 ? [3.2, 2.2, 0.6] : fire, speed: 0.5, up: 2.4, life: 0.6, size: 0.34, g: -1.5, drag: 0.8, alpha: 0.7 });
      } else if (u.kind === 'boss') {
        if (!steam) continue;
        for (const sz of [-0.36, 0.36]) { const [px, py, pz] = local(u, -1.02, 2.42, sz); particles.emit(px, py, pz, { n: 2, color: smoke, speed: 0.3, up: 1.3, life: 1.5, size: 0.55, g: -0.25, drag: 0.6, alpha: 0.22 }); }
      } else if (u.kind === 'sled') {
        if (puff && !u.rider) { const [px, py, pz] = local(u, -1.3, 1.46, 0.12); particles.emit(px, py, pz, { n: 2, color: smoke, speed: 0.4, up: 1.6, life: 1.1, size: 0.3, g: -0.3, drag: 0.8, alpha: 0.3 }); }
      } else if (u.kind === 'champ' && u.dash && u.dash.kind === 'sled') {
        const [px, , pz] = local(u, -0.6, 0, (Math.random() - 0.5) * 0.9);
        particles.emit(px, 0.15, pz, { n: 3, color: SNOW, speed: 2.6, up: 1.6, life: 0.5, size: 0.26, g: 3.5, drag: 1 });
        if (Math.random() < 0.5) { const [qx, qy, qz] = local(u, -1.35, 1.5, 0.12); particles.emit(qx, qy, qz, { n: 1, color: teal, speed: 0.4, up: 0.6, life: 0.35, size: 0.16, drag: 2 }); }
      }
    }
  }
  const visible = (x, z) => game.pointVisible(0, x * 100, z * 100);

  return {
    group, onEvent, update,
    bind(g) { game = g; },
    /** 换一局：全清掉 */
    reset() {
      for (const [m, f] of flyers) release(m, f);
      for (const z of zones.values()) { group.remove(z.d); z.d.material.dispose(); if (z.glow) { group.remove(z.glow); z.glow.material.dispose(); } }
      for (const w of walls.values()) { group.remove(w.mesh); w.mesh.geometry.dispose(); w.mesh.material.dispose(); }
      for (const t of traps.values()) group.remove(t.g);
      for (const s of shields.values()) group.remove(s.mesh);
      for (const d of decalActive) { d.visible = false; decalPool.push(d); }
      for (const b of beams) { group.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh.material.dispose(); }
      for (const s of specials) { group.remove(s.mesh); s.mesh.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); }
      zones.clear(); walls.clear(); traps.clear(); shields.clear(); beams.length = specials.length = decalActive.length = 0;
    },
    get counts() { return { flyers: flyers.size, zones: zones.size, decals: decalActive.length, beams: beams.length }; },
    /** 这一局彻底不要了：池子里和共用的几何、材质都还回去 */
    dispose() {
      for (const d of decalPool) d.material.dispose();
      for (const g of geos.values()) g.dispose();
      for (const m of litMats.values()) m.dispose();
      for (const m of basicMats.values()) m.dispose();
      for (const g of Object.values(trapGeo)) g.dispose();
      decalPool.length = 0;
    },
  };
}
