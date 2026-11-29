"""声音检查。无头浏览器没有喇叭，但 WebAudio 的整张图是真的在跑。
两步：把每一个合成音（界面、打击、技能、短曲子）用 OfflineAudioContext 单独离线渲染出来，确认都响、不削波、长短合理；
再真的把声音启动起来，用分析器量总输出：环境的风声在、放了声音会变响、音量和静音开关管用。

  python tools/qa/audio_check.py
"""
import json
import pathlib
import sys

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from harness import UA_FLAGS, AUDIO_FLAG, launch, open_page  # noqa: E402

OFFLINE = """async () => {
  const A = window.__game.audio, out = {};
  for (const name of Object.keys(A.SYNTHS)) out[name] = await A.render(name, 2.6, name === 'cast' ? 3 : undefined);
  return out;
}"""
LIVE = """async () => {
  const g = window.__game, A = g.audio, out = { steps: {}, info: {} };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  out.info = { started: !!A.ctx, state: A.ctx && A.ctx.state, rate: A.ctx && A.ctx.sampleRate, now: A.ctx && +A.ctx.currentTime.toFixed(2) };
  out.steps.ambience = await A.measure(1500);
  A.stinger('event');
  await wait(250);
  out.steps.stinger = await A.measure(900);
  await wait(2500);
  A.setVolume(0.3);
  await wait(1200);
  out.steps.volume_03 = await A.measure(1500);
  A.setVolume(0.85);
  await wait(1200);
  out.steps.volume_085 = await A.measure(1500);
  A.toggleMute();
  await wait(900);
  out.steps.muted = await A.measure(1200);
  A.toggleMute();
  await wait(900);
  out.steps.unmuted = await A.measure(1200);
  A.setVolume(0.7);
  for (const p of ['dusk', 'blizzard', 'aurora', 'day']) { A.setPreset(p); await wait(2600); out.steps['preset_' + p] = await A.measure(1400); }
  A.titlePad(false);
  await wait(2200);
  out.steps.in_game_ambience = await A.measure(1400);
  out.info.nowEnd = A.ctx && +A.ctx.currentTime.toFixed(2);
  out.info.muted = A.muted;
  out.info.level = A.level();
  return out;
}"""

with sync_playwright() as p:
    browser = launch(p, args=UA_FLAGS + [AUDIO_FLAG])
    ctx, page, logs = open_page(browser)
    offline = page.evaluate(OFFLINE)
    # 声音要等用户第一次点一下才起：真的点一下“开始游戏”
    page.click('#title [data-act="start"]')
    page.wait_for_timeout(600)
    live = page.evaluate(LIVE)
    browser.close()

bad = []
print(f'离线渲染 {len(offline)} 个声音：')
for name, s in offline.items():
    if s is None:
        bad.append(f'{name} 渲染不出来')
        continue
    print(f'  {name:14s} peak {s["peak"]:.3f}  rms {s["rms"]:.4f}  响了 {s["seconds"]:.2f} 秒')
    if not (0.02 < s['peak'] <= 0.99):
        bad.append(f'{name} 的峰值不对：{s["peak"]:.3f}（要响，但不能削波）')
    if s['rms'] < 0.0005:
        bad.append(f'{name} 几乎是静音：rms {s["rms"]:.5f}')
    if not (0.02 < s['seconds'] < 2.5):
        bad.append(f'{name} 的长短不对：{s["seconds"]:.2f} 秒')

steps, info = live['steps'], live['info']
print('audio context:', json.dumps(info))
for k, v in steps.items():
    print(f'  {k:20s} peak {v["peak"]:.4f}  rms {v["rms"]:.4f}')
if logs:
    bad.append('console: ' + ' | '.join(logs[:4]))
if info.get('state') != 'running':
    bad.append(f'AudioContext 没在跑（{info.get("state")}）')
if not info.get('now') or not info.get('nowEnd') or info['nowEnd'] - info['now'] < 25:
    bad.append('音频时钟没走：量不了')
if not bad:
    amb = steps['ambience']['rms']
    if amb < 0.001:
        bad.append(f'环境的风声几乎是静音：{amb:.5f}')
    if steps['stinger']['peak'] <= steps['ambience']['peak'] * 1.15:
        bad.append(f'放一段短曲子，总输出没有变响：{steps["stinger"]["peak"]:.3f} 对 {steps["ambience"]["peak"]:.3f}')
    if not steps['volume_03']['rms'] < steps['volume_085']['rms'] * 0.6:
        bad.append(f'音量调到 0.3 没有变轻：{steps["volume_03"]["rms"]:.4f} 对 {steps["volume_085"]["rms"]:.4f}')
    if steps['muted']['peak'] > 0.002:
        bad.append(f'静音之后还有声音：峰值 {steps["muted"]["peak"]:.4f}')
    if steps['unmuted']['rms'] < amb * 0.5:
        bad.append(f'取消静音没有恢复：{steps["unmuted"]["rms"]:.5f}')
    b = steps['preset_blizzard']['rms']
    if not (steps['preset_aurora']['rms'] < b * 0.6 and steps['preset_day']['rms'] < b * 0.8):
        bad.append(f'天气和风声对不上：暴风雪 {b:.4f}、晴天 {steps["preset_day"]["rms"]:.4f}、极光之夜 {steps["preset_aurora"]["rms"]:.4f}')
    for k, v in steps.items():
        if not (v['peak'] < 0.99):
            bad.append(f'{k} 削波了：峰值 {v["peak"]}')
print('AUDIO OK' if not bad else 'AUDIO PROBLEM')
for b in bad:
    print('  -', b)
sys.exit(1 if bad else 0)
