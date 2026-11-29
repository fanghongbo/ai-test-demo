// 防御塔、枢纽、泉水：样子跟着血量、无敌状态和瞄准方向走
import * as THREE from 'three';
import { merge, placed, tube, stack, lathe, boxUv, blob } from '../gfx/geo.js';
import { makeDecal } from '../gfx/decals.js';
import { makeShield } from '../gfx/shield.js';
import { TEAM } from '../gfx/materials.js';

const glow = (team, k) => [TEAM[team].r * k, TEAM[team].g * k, TEAM[team].b * k];
const GOLD = [1.0, 0.78, 0.32];                                  // 无敌屏障的颜色（像《英雄联盟》里那样是金色的）

// 一颗水晶：六棱、两头尖。面是平的（法线不插值），一块一块地反光
export function crystalGeo(h, r, bend = 0) {
  const g = stack([{ y: 0, rx: 0.03 * r, rz: 0.03 * r }, { y: h * 0.36, rx: r, rz: r * 0.86, x: bend * 0.3 }, { y: h * 0.70, rx: r * 0.74, rz: r * 0.64, x: bend * 0.8 }, { y: h, rx: 0.02 * r, rz: 0.02 * r, x: bend }], 6, { n: 6 }).toNonIndexed();
  g.computeVertexNormals();
  return g;
}

// ———— 防御塔 ————
function turretParts(M) {
  const base = boxUv(merge([
    stack([{ y: 0, rx: 1.75, rz: 1.75 }, { y: 0.26, rx: 1.75, rz: 1.75 }, { y: 0.30, rx: 1.5, rz: 1.5 }, { y: 0.62, rx: 1.5, rz: 1.5 }, { y: 0.68, rx: 1.22, rz: 1.22 }], 8, { n: 8, circ: 11 }),
    stack([{ y: 0.66, rx: 1.02, rz: 1.02 }, { y: 1.2, rx: 0.86, rz: 0.86 }, { y: 3.9, rx: 0.68, rz: 0.68 }, { y: 4.25, rx: 0.84, rz: 0.84 }], 16, { circ: 5 }),
    ...[1.35, 2.3, 3.3].map((y) => lathe([[0.80 - y * 0.03, y], [0.92 - y * 0.03, y + 0.07], [0.92 - y * 0.03, y + 0.16], [0.80 - y * 0.03, y + 0.22]], 16)),
    ...[0, 1, 2, 3].map((k) => { const a = k * Math.PI / 2 + Math.PI / 4; return placed(new THREE.BoxGeometry(1.5, 1.5, 0.42), Math.cos(a) * 1.02, 0.6, Math.sin(a) * 1.02, 0, -a, 0); }),
  ]), 2.4);
  const capital = boxUv(merge([stack([{ y: 4.22, rx: 1.02, rz: 1.02 }, { y: 4.46, rx: 1.18, rz: 1.18 }, { y: 4.62, rx: 1.0, rz: 1.0 }], 8, { n: 8, circ: 7 })]), 2.4);
  const metal = merge([
    lathe([[1.04, 4.60], [1.10, 4.66], [1.10, 4.82], [1.0, 4.88]], 24),
    ...[0, 1, 2, 3].map((k) => { const a = k * Math.PI / 2; return tube([Math.cos(a) * 0.98, 4.7, Math.sin(a) * 0.98], [Math.cos(a) * 0.42, 6.35, Math.sin(a) * 0.42], 0.10, 0.05, 8); }),
    ...[0, 1, 2, 3].map((k) => { const a = k * Math.PI / 2 + Math.PI / 4; return placed(new THREE.SphereGeometry(0.13, 10, 8), Math.cos(a) * 0.98, 4.92, Math.sin(a) * 0.98); }),
  ]);
  const rubble = boxUv(merge([
    placed(new THREE.CylinderGeometry(0.70, 0.76, 1.9, 14), 0.9, 0.34, 0.5, 0, 0, Math.PI / 2 - 0.12),
    placed(new THREE.CylinderGeometry(0.74, 0.80, 1.4, 14), -0.7, 0.30, -0.75, 0, 0.5, Math.PI / 2 + 0.2),
    placed(new THREE.CylinderGeometry(0.86, 0.9, 0.5, 14), -0.3, 0.95, 0.3, 0.3, 0, 0.2),
    ...[0, 1, 2, 3, 4].map((k) => blob(0.34 + k * 0.05, (x, y, z) => 0.8 + 0.3 * Math.sin(x * 5 + k) * Math.cos(z * 4), { w: 10, h: 8 })).map((g, k) => placed(g, Math.cos(k * 2.1) * 1.5, 0.26, Math.sin(k * 2.1) * 1.5)),
  ]), 2.4);
  const shards = merge([0, 1, 2, 3].map((k) => placed(crystalGeo(0.6 + k * 0.13, 0.16), Math.cos(k * 1.9) * 1.1, 0.14, Math.sin(k * 1.9) * 1.1, 1.2, k, 0.3)));
  return { base, capital, metal, rubble, shards, gem: crystalGeo(1.5, 0.46), tip: crystalGeo(0.5, 0.14) };
}

export function createStructureViews(M, T, U) {
  const P = turretParts(M);
  const gemMat = [0, 1].map((team) => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(TEAM[team]).multiplyScalar(0.35), emissive: TEAM[team], emissiveIntensity: 2.6, roughness: 0.06, metalness: 0, clearcoat: 1, envMapIntensity: 2.2, transparent: true, opacity: 0.92 }));
  const deadGem = new THREE.MeshStandardMaterial({ color: 0x1b2230, roughness: 0.35, metalness: 0.2 });
  const bannerGeo = merge([new THREE.PlaneGeometry(0.62, 1.05, 4, 8).translate(0, -0.525, 0), placed(new THREE.BoxGeometry(0.66, 0.05, 0.03), 0, -1.06, 0)]);
  const bannerMat = [0, 1].map((team) => new THREE.MeshStandardMaterial({ color: new THREE.Color(TEAM[team]).multiplyScalar(0.55).add(new THREE.Color(0x1a1620)), roughness: 0.95, metalness: 0, side: THREE.DoubleSide, map: T.cloth.map }));

  function turret(u) {
    const team = u.team, g = new THREE.Group();
    g.position.set(u.x / 100, 0, u.z / 100);
    const stone = new THREE.Mesh(P.base, M.carved), cap = new THREE.Mesh(P.capital, M.carved), metal = new THREE.Mesh(P.metal, M.bronze);
    const cradle = new THREE.Group(); cradle.position.y = 4.6; cradle.add(cap, metal);
    const gm = gemMat[team].clone();                                // 每座塔自己的水晶材质：亮度跟着自己的血量走
    const gem = new THREE.Mesh(P.gem, gm); gem.position.y = 5.55; gem.rotation.x = 0.5;
    const tip = new THREE.Mesh(P.tip, gm); tip.position.y = 4.95; tip.rotation.x = Math.PI;
    cradle.add(gem, tip);
    const rubble = new THREE.Mesh(P.rubble, M.carved), shards = new THREE.Mesh(P.shards, deadGem);
    rubble.position.y = 0.68; shards.position.y = 0.68;
    const glowDecal = makeDecal({ color: new THREE.Color(...glow(team, 0.55)), additive: true, soft: 0.5, opacity: 0.7 }); glowDecal.position.y = 0.12; glowDecal.scale.setScalar(4.6);
    const ring = makeDecal({ color: new THREE.Color(...glow(team, 1)), tex: T.ring, opacity: 0.5 }); ring.position.y = 0.09; ring.scale.setScalar(3.6);
    const banners = [0, 1].map((k) => { const b = new THREE.Mesh(bannerGeo, k ? bannerMat[team] : M.gold); const a = k * Math.PI + Math.PI / 2; b.position.set(Math.cos(a) * 1.1, 4.5, Math.sin(a) * 1.1); b.rotation.y = -a + Math.PI / 2; return b; });
    const shield = makeShield(T.hex, 0, U); shield.mesh.position.y = 5.6; shield.set(T.hex, GOLD, [2.0, 2.6, 2.0]);     // 无敌的塔罩着一层金光
    for (const m of [stone, cap, metal]) { m.castShadow = true; m.receiveShadow = true; }
    gem.castShadow = true;
    g.add(stone, cradle, rubble, shards, glowDecal, ring, shield.mesh, ...banners);
    const view = { group: g, kind: 'turret', unit: u, update(dt, time) {
      const alive = u.alive;
      cap.visible = metal.visible = gem.visible = tip.visible = alive;
      banners.forEach((b) => { b.visible = alive; });
      rubble.visible = shards.visible = !alive;
      glowDecal.visible = ring.visible = alive;
      const hp = Math.max(0, u.hp / u.st.maxHp);
      // 瞄准：托着水晶的座朝着目标转
      const ax = u.aimX / 100 - g.position.x, az = u.aimZ / 100 - g.position.z;
      const want = Math.atan2(-az, ax) - Math.PI / 2;
      let d = want - cradle.rotation.y; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
      cradle.rotation.y += d * Math.min(1, dt * 7);
      gem.rotation.y = time * 0.8;
      const charge = u.cast ? 1 + 0.9 * (1 - u.cast.t / Math.max(0.01, u.cast.total)) : 0;
      const pulse = 1 + 0.08 * Math.sin(time * 2.3 + u.id);
      gm.emissiveIntensity = (0.4 + 1.1 * hp) * pulse + charge * 1.6;
      gem.scale.setScalar(1 + charge * 0.25 + 0.03 * Math.sin(time * 3 + u.id));
      gem.position.y = 5.55 + 0.07 * Math.sin(time * 1.7 + u.id);
      glowDecal.material.uniforms.uOpacity.value = (0.35 + 0.45 * hp + charge * 0.4);
      banners.forEach((b, k) => { b.rotation.x = 0.12 + 0.1 * Math.sin(time * 1.7 + k * 2 + u.id); });
      ring.material.uniforms.uSpin.value = time * 0.05;
      shield.show(alive && !u.vulnerable);
    } };
    return view;
  }

  // ———— 枢纽 ————
  function nexus(u) {
    const team = u.team, g = new THREE.Group();
    g.position.set(u.x / 100, 0, u.z / 100);
    const dais = new THREE.Mesh(boxUv(merge([
      stack([{ y: 0, rx: 3.7, rz: 3.7 }, { y: 0.20, rx: 3.7, rz: 3.7 }, { y: 0.25, rx: 3.1, rz: 3.1 }, { y: 0.42, rx: 3.1, rz: 3.1 }, { y: 0.47, rx: 2.5, rz: 2.5 }, { y: 0.66, rx: 2.5, rz: 2.5 }], 12, { n: 10, circ: 20 }),
      ...[0, 1, 2, 3, 4, 5].map((k) => { const a = k * Math.PI / 3; return placed(new THREE.BoxGeometry(0.5, 1.05, 0.5), Math.cos(a) * 2.35, 1.15, Math.sin(a) * 2.35, 0, -a, 0); }),
      ...[0, 1, 2, 3, 4, 5].map((k) => { const a = k * Math.PI / 3; return placed(new THREE.OctahedronGeometry(0.26), Math.cos(a) * 2.35, 1.85, Math.sin(a) * 2.35); }),
    ]), 2.4), M.carved);
    dais.castShadow = dais.receiveShadow = true;
    const gm = gemMat[team].clone();
    const main = new THREE.Mesh(crystalGeo(6.6, 1.25, 0.3), gm); main.position.y = 0.6;
    const side = [0, 1, 2, 3, 4, 5].map((k) => { const a = k * Math.PI / 3 + 0.3, h = 1.5 + 1.2 * ((k * 37) % 5) / 4; const m = new THREE.Mesh(crystalGeo(h, 0.34 + h * 0.06), gm); m.position.set(Math.cos(a) * 1.25, 0.62, Math.sin(a) * 1.25); m.rotation.set(Math.sin(a) * 0.42, 0, -Math.cos(a) * 0.42); return m; });
    const pillars = new THREE.Mesh(boxUv(merge([0, 1, 2, 3].map((k) => { const a = k * Math.PI / 2 + Math.PI / 4; return merge([placed(new THREE.CylinderGeometry(0.34, 0.44, 2.4, 8), Math.cos(a) * 1.9, 1.86, Math.sin(a) * 1.9), placed(new THREE.SphereGeometry(0.3, 10, 8), Math.cos(a) * 1.9, 3.2, Math.sin(a) * 1.9)]); })), 2.4), M.bronze);
    const floaters = [0, 1, 2, 3, 4].map((k) => { const m = new THREE.Mesh(crystalGeo(0.7 + k * 0.08, 0.2), gm); return m; });
    const glowDecal = makeDecal({ color: new THREE.Color(...glow(team, 0.7)), additive: true, soft: 0.7, opacity: 0.9 }); glowDecal.position.y = 0.12; glowDecal.scale.setScalar(13);
    const rune = makeDecal({ color: new THREE.Color(...glow(team, 1)), tex: T.ring, opacity: 0.8 }); rune.position.y = 0.09; rune.scale.setScalar(16);
    const shield = makeShield(T.hex, 0, U); shield.mesh.position.y = 3.2; shield.set(T.hex, GOLD, [3.4, 3.9, 3.4]);
    g.add(dais, main, ...side, pillars, ...floaters, glowDecal, rune, shield.mesh);
    const view = { group: g, kind: 'nexus', unit: u, update(dt, time) {
      const hp = Math.max(0, u.hp / u.st.maxHp), alive = u.alive;
      gm.emissiveIntensity = (alive ? 0.32 + 0.75 * hp : 0.2) * (1 + 0.06 * Math.sin(time * 1.9));
      main.rotation.y = time * 0.25;
      main.scale.setScalar(1 + 0.02 * Math.sin(time * 2.2));
      for (let k = 0; k < floaters.length; k++) { const a = time * (0.5 + k * 0.07) + k * 1.9; floaters[k].position.set(Math.cos(a) * (2.4 + k * 0.18), 5.0 + Math.sin(time * 1.3 + k) * 0.35 + k * 0.22, Math.sin(a) * (2.4 + k * 0.18)); floaters[k].rotation.set(0.5, a * 2, 0.3); }
      glowDecal.material.uniforms.uOpacity.value = alive ? 0.55 + 0.5 * hp : 0.1;
      rune.material.uniforms.uSpin.value = -time * 0.04;
      shield.show(alive && !u.vulnerable);
    } };
    return view;
  }

  // ———— 泉水：一汪发光的水 ————
  function fountain(team, x) {
    const g = new THREE.Group();
    g.position.set(x, 0, 0);
    const rim = new THREE.Mesh(boxUv(merge([
      lathe([[3.9, 0], [3.9, 0.13], [3.75, 0.17], [3.35, 0.17], [3.3, 0.05], [3.3, 0]], 40),
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => { const a = k * Math.PI / 4; return placed(new THREE.BoxGeometry(0.5, 0.62, 0.5), Math.cos(a) * 3.62, 0.31, Math.sin(a) * 3.62, 0, -a, 0); }),
    ]), 2.4), M.carved);
    rim.receiveShadow = true;
    const waterUniforms = { uTime: U.uTime, uColor: { value: new THREE.Color(...glow(team, 1.0)) } };
    const water = new THREE.Mesh(new THREE.CircleGeometry(3.32, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: waterUniforms, transparent: true, depthWrite: false, fog: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `uniform float uTime; uniform vec3 uColor; varying vec2 vUv;
        float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
        float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
        void main() {
          float r = length( vUv );
          vec2 p = vUv * 5.0, a = p + vec2( uTime * 0.12, uTime * 0.07 ), b = p * 1.7 - vec2( uTime * 0.09, uTime * 0.13 );
          float n = noise( a ) * 0.6 + noise( b ) * 0.4;
          float ripple = 0.5 + 0.5 * sin( r * 26.0 - uTime * 2.2 + n * 5.0 );
          vec3 col = uColor * ( 0.9 + 0.9 * n ) + vec3( 0.35, 0.45, 0.5 ) * ripple * 0.25;
          float alpha = 0.78 * ( 1.0 - smoothstep( 0.93, 1.0, r ) );
          gl_FragColor = vec4( col, alpha );
        }`,
    }));
    water.position.y = 0.05;
    water.renderOrder = 1;
    const light = new THREE.PointLight(new THREE.Color(...glow(team, 1)), 60, 30, 2);
    light.position.y = 3.2;
    g.add(rim, water, light);
    return { group: g, kind: 'fountain', update() {} };
  }

  // ———— 基地地面上的队伍符文 ————
  function plaza(team, x) {
    const g = new THREE.Group();
    g.position.set(x, 0, 0);
    const big = makeDecal({ color: new THREE.Color(...glow(team, 1)), tex: T.ring, opacity: 0.2 }); big.position.y = 0.085; big.scale.setScalar(24);
    g.add(big);
    return { group: g, kind: 'plaza', update(dt, time) { big.material.uniforms.uSpin.value = time * 0.02; } };
  }

  // ———— 治疗图腾：石头基座上浮着几片绿水晶，捡走了就只剩基座 ————
  function relic(r) {
    const g = new THREE.Group();
    g.position.set(r.x / 100, 0, r.z / 100);
    const base = new THREE.Mesh(boxUv(merge([
      stack([{ y: 0, rx: 0.62, rz: 0.62 }, { y: 0.14, rx: 0.62, rz: 0.62 }, { y: 0.2, rx: 0.46, rz: 0.46 }, { y: 0.5, rx: 0.4, rz: 0.4 }, { y: 0.56, rx: 0.5, rz: 0.5 }], 8, { n: 8, circ: 6 }),
      ...[0, 1, 2, 3].map((k) => { const a = k * Math.PI / 2 + Math.PI / 4; return placed(new THREE.BoxGeometry(0.14, 0.5, 0.14), Math.cos(a) * 0.44, 0.28, Math.sin(a) * 0.44, 0, -a, 0); }),
    ]), 2.4), M.carved);
    base.castShadow = base.receiveShadow = true;
    const gem = new THREE.MeshStandardMaterial({ color: 0x0c2a1a, emissive: 0x3dff9a, emissiveIntensity: 2.4, roughness: 0.25, metalness: 0.1 });
    const crystal = new THREE.Group();
    for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(crystalGeo(0.9 - k * 0.18, 0.2 - k * 0.03), gem); const a = k * Math.PI * 2 / 3; c.position.set(Math.cos(a) * 0.16, 0, Math.sin(a) * 0.16); c.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3); crystal.add(c); }
    crystal.position.y = 0.95;
    const glowDecal = makeDecal({ color: new THREE.Color(0.3, 2.2, 1.0), additive: true, soft: 0.6, opacity: 0.8 }); glowDecal.position.y = 0.07; glowDecal.scale.setScalar(2.4);
    const ring = makeDecal({ color: new THREE.Color(0.3, 2.2, 1.0), additive: true, ring: 0.96, ringW: 0.03, opacity: 0.7 }); ring.position.y = 0.075; ring.scale.setScalar(1.15);   // 走进这个圈就捡到
    const light = new THREE.PointLight(0x4aff9a, 22, 9, 2); light.position.y = 1.3;
    g.add(base, crystal, glowDecal, ring, light);
    return { group: g, kind: 'relic', update(dt, time) {
      const on = r.alive;
      crystal.visible = glowDecal.visible = ring.visible = light.visible = on;
      crystal.rotation.y = time * 1.1; crystal.position.y = 0.95 + Math.sin(time * 1.8) * 0.08;
      ring.material.uniforms.uSpin.value = -time * 0.3; ring.material.uniforms.uOpacity.value = 0.55 + 0.2 * Math.sin(time * 2.4);
      gem.emissiveIntensity = 2.2 + 0.5 * Math.sin(time * 3.1); light.intensity = 22 + 4 * Math.sin(time * 3.1);
    } };
  }

  return { turret, nexus, fountain, plaza, relic, gemMat };
}
