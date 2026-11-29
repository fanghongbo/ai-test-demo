"""性能：在“打得很热闹”的那一刻，一帧要多少毫秒。
bench() 是连着同步画 n 帧再等显卡画完，不受浏览器限帧（这台机器远程桌面下 rAF 封顶 32 帧）影响，也不算加载那一帧。
刚换过画质的头几十帧偏慢（新的缓冲、新的着色器程序都要现建），所以每一档先空跑 60 帧，再量三次取最小的那次。
量三种画质 × 两种分辨率，另把规则更新（不含画面）单独量一遍。

  python tools/qa/perf.py
"""
import json
import pathlib
import sys

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from harness import UA_FLAGS, launch  # noqa: E402

QUALITY = {2: '极致', 1: '均衡', 0: '流畅'}
with sync_playwright() as p:
    browser = launch(p, args=UA_FLAGS)
    rows = []
    sim_ms = None
    for W, H in [(1920, 1080), (1280, 720)]:
        ctx = browser.new_context(viewport={'width': W, 'height': H}, device_scale_factor=1)
        page = ctx.new_page()
        logs = []
        page.on('console', lambda m: logs.append(f'[{m.type}] {m.text}') if m.type in ('error', 'warning') else None)
        page.on('pageerror', lambda e: logs.append(f'[pageerror] {e}'))
        page.goto((pathlib.Path(__file__).resolve().parents[2] / 'index.html').as_uri() + '?still=1&spectate&seed=7', wait_until='load', timeout=120000)
        page.wait_for_function('window.__sceneReady === true', timeout=120000)
        # 打到 6 分钟、巨兽在场、再加一波团战：画面最重的时候
        page.evaluate('''() => { const g = window.__game, s = g.session; g.skip(350); s.game.startHextech('beast'); g.skip(8);
          for (const c of [...s.game.champs[0], ...s.game.champs[1]]) if (c.alive) { c.x = (Math.random() - 0.5) * 900; c.z = (Math.random() - 0.5) * 1200; }
          g.skip(1.2); g.measure(3); 1; }''')
        if sim_ms is None:
            sim_ms = page.evaluate('''() => { const g = window.__game, s = g.session; const t0 = performance.now(); s.step(300); return +((performance.now() - t0) / 300).toFixed(3); }''')
        for q in [2, 1, 0]:
            # 刚换过画质，头几十帧偏慢（新的缓冲、新的着色器程序都要现建）：先空跑一阵，再量三次取最小的那次
            page.evaluate(f'window.__game.quality({q}); window.__game.measure(30); window.__game.bench(30); 1')
            ms = min(page.evaluate('window.__game.bench(30)') for _ in range(3))
            st = page.evaluate('({ calls: window.__game.stats().calls, tris: window.__game.stats().tris, units: window.__game.session.game.units.length, dpr: window.__game.stage.renderer.getPixelRatio() })')
            rows.append((W, H, q, ms, st))
        if logs:
            print('console:', ' | '.join(logs[:4])[:400])
        ctx.close()
    browser.close()

print(f'规则更新：一个逻辑帧 {sim_ms} 毫秒（30 帧 / 秒只要 1 毫秒，占不到预算的 3%）')
for W, H, q, ms, st in rows:
    print(f'  {W}x{H:<5d} {QUALITY[q]}  {ms:5.1f} 毫秒 / 帧   {st["calls"]} 次绘制  {st["tris"]} 个三角形  {st["units"]} 个单位')
bad = []
if sim_ms > 1.2:
    bad.append(f'规则更新太慢：{sim_ms} 毫秒 / 帧')
for W, H, q, ms, st in rows:
    limit = 33.4 if q == 0 else 16.7
    if ms > limit:
        bad.append(f'{W}x{H} {QUALITY[q]} {ms} 毫秒，超过 {limit} 毫秒')
best = [r for r in rows if r[0] == 1920 and r[2] == 2][0]
print(f'1920x1080 极致 fight {best[3]} ms')
print('PERF OK' if not bad else 'PERF PROBLEM')
for b in bad:
    print('  -', b)
sys.exit(1 if bad else 0)
