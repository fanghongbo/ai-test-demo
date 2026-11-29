"""场景审计：数一数场景里有什么（网格、三角形、着色器程序、贴图、灯），看有没有 NaN、没材质的网格、离谱的缩放；
再连开几局，看显存里的几何和贴图有没有越换越多（漏了）；最后看运行中有没有现编译着色器（预热没覆盖到的）。

  python tools/qa/audit_scene.py
"""
import json
import pathlib
import sys

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from harness import UA_FLAGS, launch, open_page  # noqa: E402

AUDIT = '''() => {
  const g = window.__game, scene = g.stage.scene, out = { mesh: 0, instanced: 0, skinned: 0, points: 0, line: 0, sprite: 0, lights: {}, noMat: 0, nan: 0, zeroScale: 0, visible: 0, tex: {}, big: [], tris: 0, hidden: 0 };
  let bytes = 0;
  scene.traverse((o) => {
    if (o.isLight) out.lights[o.type] = (out.lights[o.type] || 0) + 1;
    if (o.isMesh) { out.mesh++; if (o.isInstancedMesh) out.instanced++; if (o.isSkinnedMesh) out.skinned++; if (!o.material) out.noMat++; }
    else if (o.isPoints) out.points++; else if (o.isLine) out.line++; else if (o.isSprite) out.sprite++; else return;
    if (!o.visible) out.hidden++;
    else out.visible++;
    const e = o.matrixWorld.elements;
    for (const v of e) if (!Number.isFinite(v)) { out.nan++; break; }
    if (o.isMesh && o.scale.x * o.scale.y * o.scale.z === 0 && o.visible) out.zeroScale++;
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
      if (!m) continue;
      for (const k of Object.keys(m)) { const v = m[k]; if (v && v.isTexture && !out.tex[k + (v.format || '')]) { out.tex[k + (v.format || '')] = [v.image && v.image.width, v.image && v.image.height]; } }
    }
  });
  const r = g.stage.renderer, info = r.info;
  out.calls = info.render.calls; out.tris = info.render.triangles; out.programs = info.programs.length;
  out.mem = { geometries: info.memory.geometries, textures: info.memory.textures };
  out.prewarmMs = g.stage.prewarmMs; out.prewarmParts = g.stage.prewarmParts;
  out.gl = { maxTex: r.capabilities.maxTextureSize, pointLights: r.capabilities.maxPointSize !== undefined };
  out.lightsCount = { point: info.pointLights ?? null };
  return out;
}'''

LATE = '''() => { const g = window.__game, s = g.session; g.skip(560); s.game.startHextech('beast'); s.step(240); g.measure(3); return s.game.time; }'''

with sync_playwright() as p:
    browser = launch(p, args=UA_FLAGS)
    bad = []
    # ———— 标题画面（后面是一局机器人）————
    ctx, page, logs = open_page(browser, '?still=1')
    page.evaluate('window.__game.skip(42); window.__game.measure(3); 1')
    a = page.evaluate(AUDIT)
    print('标题画面：', json.dumps(a, ensure_ascii=False)[:900])
    n0 = page.evaluate('window.__game.stats()')
    progs0 = a['programs']
    mem0 = a['mem']
    # ———— 打到 10 分钟、海克斯巨兽出来 ————
    t = page.evaluate(LATE)
    b = page.evaluate(AUDIT)
    n1 = page.evaluate('window.__game.stats()')
    print(f'第 {t / 60:.0f} 分钟（巨兽在场）：', json.dumps({k: b[k] for k in ['calls', 'tris', 'programs', 'mem', 'mesh', 'visible', 'hidden', 'lights']}, ensure_ascii=False))
    print('统计：', json.dumps(n1, ensure_ascii=False))
    # ———— 连换四局：显存里的东西不该越换越多 ————
    mems = []
    for k in range(4):
        page.evaluate("window.__game.startGame({ pick: 'lux', allies: ['garen', 'annie', 'jinx', 'yasuo'], enemies: ['ashe', 'yi', 'morgana', 'blitz', 'leona'] })")
        page.evaluate('window.__game.skip(70); window.__game.measure(3); 1')
        mems.append(page.evaluate('({ geometries: window.__game.stage.renderer.info.memory.geometries, textures: window.__game.stage.renderer.info.memory.textures, programs: window.__game.stage.renderer.info.programs.length, scene: window.__game.stage.scene.children.length, units: window.__game.session.views.champs.size })'))
    print('连换四局之后的显存计数：', mems)
    c = page.evaluate(AUDIT)
    browser.close()

calls0, calls1 = n0['calls'], n1['calls']
print(f'画面：标题 {calls0} 次绘制 / {n0["tris"]} 个三角形 / {n0["programs"]} 个着色器程序；10 分钟巨兽战 {calls1} 次 / {n1["tris"]} 个三角形 / {n1["programs"]} 个程序')
if not (120 <= calls0 <= 900 and 200000 <= n0['tris'] <= 2500000):
    bad.append(f'标题画面的规模不对：{calls0} 次绘制、{n0["tris"]} 个三角形')
if not (150 <= calls1 <= 1400 and 250000 <= n1['tris'] <= 3500000):
    bad.append(f'10 分钟巨兽战的规模不对：{calls1} 次绘制、{n1["tris"]} 个三角形')
if a['noMat'] or b['noMat'] or c['noMat']:
    bad.append(f'有网格没有材质：{a["noMat"]} / {b["noMat"]} / {c["noMat"]}')
if a['nan'] or b['nan'] or c['nan']:
    bad.append(f'场景里有 NaN 的矩阵：标题 {a["nan"]}、巨兽战 {b["nan"]}、换局后 {c["nan"]}')
if a['zeroScale'] or b['zeroScale'] or c['zeroScale']:
    bad.append(f'有看得见的网格缩放是 0：{a["zeroScale"]} / {b["zeroScale"]} / {c["zeroScale"]}')
if (a.get('lights', {}).get('PointLight', 0) + a.get('lights', {}).get('HemisphereLight', 0) + a.get('lights', {}).get('DirectionalLight', 0)) > 24:
    bad.append(f'灯太多了：{a["lights"]}')
if not (1 <= a['lights'].get('DirectionalLight', 0) <= 2 and 6 <= a['lights'].get('PointLight', 0) <= 16):
    bad.append(f'灯的数量不对：{a["lights"]}（一盏投影的太阳 / 月亮、火盆 8 盏、泉水 2 盏、图腾最多 2 盏）')
big = [(k, v) for k, v in a['tex'].items() if v[0] > 4096 or v[1] > 4096]
if big:
    bad.append(f'有超过 4096 的贴图：{big[:3]}')
for k, m in enumerate(mems):
    if abs(m['geometries'] - mems[0]['geometries']) > 12 or abs(m['textures'] - mems[0]['textures']) > 12 or m['scene'] != mems[0]['scene'] or m['units'] != 10:
        bad.append(f'第 {k + 2} 局换完之后显存计数变了：{mems[0]} → {m}（换局在漏显存）')
if mems[0]['geometries'] > 260 or mems[0]['textures'] > 220:
    bad.append(f'显存里的东西太多：{mems[0]}')
if n1['programs'] > progs0 * 1.6 + 30:
    bad.append(f'打着打着着色器程序涨了太多（{progs0} → {n1["programs"]}）：预热没覆盖到')
if not (n0['prewarmMs'] < 9000):
    bad.append(f'预热太慢：{n0["prewarmMs"]} 毫秒')
errs = [l for l in logs if l.startswith('[error]') or l.startswith('[pageerror]') or l.startswith('[warning]')]
if errs:
    bad.append('console: ' + ' | '.join(errs)[:400])
print('AUDIT OK' if not bad else 'AUDIT PROBLEM')
for x in bad:
    print('  -', x)
sys.exit(1 if bad else 0)
