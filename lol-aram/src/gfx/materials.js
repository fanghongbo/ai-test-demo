// 材质库：共用材质 + “结霜”着色器补丁（朝上的面积雪、竖直面挂霜），桥、栏杆、雕像、塔都靠它长出同一个冬天的样子
import * as THREE from 'three';

const FROST_PARS = /* glsl */`
uniform sampler2D uFrostNoise;
uniform float uFrostK, uSnow, uFrostBand;
uniform vec3 uFrostColor;
varying vec3 vFrostPos;
`;

/**
 * 给一个 MeshStandardMaterial 结上霜。amount：积雪的程度 0..1。全局的 uSnow（天气）乘在上面
 * @param {THREE.Texture} noise 四通道噪声贴图
 */
export function frostify(mat, amount, noise) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFrostNoise = { value: noise };
    shader.uniforms.uFrostK = { value: amount };
    shader.uniforms.uSnow = mat.userData.uSnow;
    shader.uniforms.uFrostBand = mat.userData.frostBand;
    shader.uniforms.uFrostColor = { value: new THREE.Color(0.84, 0.87, 0.93) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFrostPos;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        #ifdef USE_INSTANCING
          vFrostPos = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
        #else
          vFrostPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FROST_PARS)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 frostN = inverseTransformDirection( normal, viewMatrix );
          float fn = texture2D( uFrostNoise, vFrostPos.xz * 0.9 + vFrostPos.y * 0.37 ).r;
          float amt = uFrostK * uSnow * mix( 1.0, smoothstep( 2.5, 10.0, abs( vFrostPos.z ) ), uFrostBand );
          // 朝上的面：雪盖住石头；越竖直越少
          float frost = smoothstep( 0.58, 0.96, frostN.y + ( fn - 0.5 ) * 0.42 ) * amt;
          // 竖直的面：一条一条往下挂的霜痕
          float streak = smoothstep( 0.66, 0.86, texture2D( uFrostNoise, vec2( vFrostPos.x + vFrostPos.z, vFrostPos.y * 0.10 ) * 1.7 ).g ) * ( 1.0 - abs( frostN.y ) ) * 0.16 * amt;
          float fr = clamp( frost + streak, 0.0, 1.0 );
          diffuseColor.rgb = mix( diffuseColor.rgb, uFrostColor * ( 0.88 + 0.22 * fn ), fr );
          roughnessFactor = mix( roughnessFactor, 0.86, fr );
          metalnessFactor = mix( metalnessFactor, 0.0, fr );
        }`);
  };
  mat.customProgramCacheKey = () => 'frost';
  mat.userData.frostBand = { value: 0 };
  return mat;
}

const set = (X, o = {}) => ({ map: X.map, normalMap: X.normalMap, roughnessMap: X.ormMap, metalnessMap: X.ormMap, aoMap: X.ormMap, ...o });
const plain = (X, o = {}) => ({ map: X.map, normalMap: X.normalMap, roughnessMap: X.ormMap, metalnessMap: X.ormMap, ...o });

/** 队伍色（线性） */
export const TEAM = [new THREE.Color(0x1f7bff), new THREE.Color(0xff2e1f)];
export const TEAM_CSS = ['#2f93ff', '#ff4a3a'];

/** @param {object} T createTextures() 的结果  @param {object} U 舞台的共享 uniform  @param {THREE.Texture} noise */
export function createMaterials(T, U, noise) {
  const snowU = { value: 1 };
  U.uSnow = snowU;
  for (const m of Object.values(T)) if (m && m.isTexture) m.anisotropy = 8;
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, ...o });
  const M = {};
  for (const m of ['deck', 'carved', 'granite', 'rock', 'snow']) M[m] = std({ ...set(T[m]), normalScale: new THREE.Vector2(...({ deck: [1.3, 1.3], carved: [2.0, 2.0], granite: [1, 1], rock: [2.4, 2.4], snow: [0.8, 0.8] }[m])) });
  M.deck.userData.uSnow = snowU; M.carved.userData.uSnow = snowU; M.granite.userData.uSnow = snowU; M.rock.userData.uSnow = snowU;
  frostify(M.deck, 0.95, noise); M.deck.userData.frostBand.value = 1;
  frostify(M.carved, 1.0, noise); frostify(M.granite, 1.0, noise); frostify(M.rock, 0.9, noise);
  // 远处的冰崖和山体：岩石贴图铺得大一些（16 米一张），否则整面墙都是细碎的花纹
  M.cliff = std({ ...set(T.cliff), normalScale: new THREE.Vector2(1.4, 1.4) });
  M.cliff.side = THREE.DoubleSide;                                           // 崖壁折来折去，背面也得画，不然是一个个黑洞
  M.cliff.userData.uSnow = snowU; frostify(M.cliff, 0.4, noise);
  M.metal = std(plain(T.metal));
  M.gold = std({ ...plain(T.gold) });
  M.bronze = std({ ...plain(T.bronze) });
  M.cloth = std({ ...plain(T.cloth) });
  M.leather = std({ ...plain(T.leather) });
  M.skin = std({ ...plain(T.skin) });
  M.hair = std({ ...plain(T.hair) });
  // 布和头发：用物理材质的“绒面光泽”——迎着光看，边上都有一层毛茸茸的亮边，比纯哑光像布
  M.clothP = new THREE.MeshPhysicalMaterial({ ...plain(T.cloth), roughness: 0.92, metalness: 0, sheen: 0.55, sheenRoughness: 0.72, sheenColor: new THREE.Color(0.9, 0.9, 0.9) });
  M.hairP = new THREE.MeshPhysicalMaterial({ ...plain(T.hair), roughness: 0.48, metalness: 0, sheen: 0.5, sheenRoughness: 0.38, sheenColor: new THREE.Color(0.9, 0.9, 0.9) });
  M.wood = std({ ...plain(T.wood) });
  M.granite2 = M.granite.clone();                                    // 雕像：披风是两层壳，两面都要画
  M.granite2.side = THREE.DoubleSide;
  M.glowBase = new THREE.MeshStandardMaterial({ color: 0x0c0c10, emissive: 0xffffff, emissiveIntensity: 3, roughness: 0.4, metalness: 0 });
  M.ice = new THREE.MeshStandardMaterial({ color: 0x9fccf5, roughness: 0.07, metalness: 0, transparent: true, opacity: 0.74, envMapIntensity: 1.6 });
  M.char = std({ ...set(T.char), emissive: 0xffffff, emissiveMap: T.char.emissiveMap, emissiveIntensity: 1.8, normalScale: new THREE.Vector2(1.6, 1.6) });
  M.fur = std({ ...set(T.fur), vertexColors: true });
  return M;
}
