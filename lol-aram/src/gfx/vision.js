// 视野图：一张铺在整座桥上的小图，我方单位看得见的地方是白的。后期用它在画面上压暗看不见的地方（战争迷雾），小地图也用它
import * as THREE from 'three';

const W = 256, H = 128;

export function createVisionMap() {
  const rt = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  rt.texture.wrapS = rt.texture.wrapT = THREE.ClampToEdgeWrapping;
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-84, 84, 40, -40, 0.1, 30);
  cam.position.set(0, 10, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0);
  // 一片柔边的圆：亮度从中心 1 落到边上 0
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.82, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  const N = 160;
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }), N);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  return {
    texture: rt.texture, rt,
    dispose() { rt.dispose(); tex.dispose(); mesh.geometry.dispose(); mesh.material.dispose(); },
    /** 把 team 这一方所有睁着眼的东西画上去（加法混合：看得见的地方叠成白的） */
    update(renderer, game, team) {
      let n = 0;
      for (const u of game.units) {
        if (!u.alive || u.team !== team || !(u.sight > 0)) continue;
        if (n >= N) break;
        _p.set(u.x / 100, 0, u.z / 100); _s.set(u.sight * 0.022, 1, u.sight * 0.022);
        mesh.setMatrixAt(n++, _m.compose(_p, _q, _s));
      }
      for (const m of game.missiles) if (m.reveal && m.team === team && n < N) { _p.set(m.x / 100, 0, m.z / 100); _s.set(m.reveal * 0.022, 1, m.reveal * 0.022); mesh.setMatrixAt(n++, _m.compose(_p, _q, _s)); }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      const prev = renderer.getRenderTarget(), auto = renderer.autoClear, cc = renderer.getClearColor(new THREE.Color());
      renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.autoClear = false; renderer.clear();
      renderer.render(scene, cam);
      renderer.setRenderTarget(prev); renderer.setClearColor(cc, 1); renderer.autoClear = auto;
    },
  };
}
