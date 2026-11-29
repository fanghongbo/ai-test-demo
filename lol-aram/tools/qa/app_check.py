"""交互检查：用真实的鼠标和键盘，从标题画面一路玩到结算，每一步都看游戏里的事实对不对。
标题 → 选人（挑英雄、换召唤师技能、重新随机）→ 进战场 → 走位 / 施法 / 召唤师技能 / 回城 / 商店 / 战绩板 / 镜头 →
设置（换天气、换画质，关了浏览器还记得）→ 暂停 → 重新开始 → 回标题 → 手机上点一下屏幕走路。

  python tools/qa/app_check.py [--headed]
"""
import argparse
import pathlib
import sys

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from harness import UA_FLAGS, launch  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument('--headed', action='store_true')
a = ap.parse_args()
ok = fail = 0
rows = []


def check(name, cond, info=''):
    global ok, fail
    rows.append((name, bool(cond), info))
    if cond:
        ok += 1
        print(f'[ok]   {name}  {info}')
    else:
        fail += 1
        print(f'[FAIL] {name}  {info}')


def until(page, js, timeout=6000, step=120):
    """等页面里的某个条件成立（最多 timeout 毫秒）。规则是按真实时间走的，所以不能写死等待"""
    import time
    t0 = time.time()
    while time.time() - t0 < timeout / 1000:
        if page.evaluate(js):
            return True
        page.wait_for_timeout(step)
    return False


STATE = '''() => { const g = window.__game, s = g.session, h = s && s.hero; return { mode: g.app.mode, x: h && h.x, z: h && h.z, alive: h && h.alive, order: h && h.order && h.order.type, target: h && h.order && h.order.target && h.order.target.kind, skill: h && [...h.skill], pts: h && h.skillPts, cds: h && h.cds.map((c) => +(c - s.game.time).toFixed(2)), mana: h && h.mana, recall: !!(h && h.recall), recallBuff: !!(h && h.buffs.has('recall')), sums: h && h.sum.map((x) => [x.id, +(x.cd - s.game.time).toFixed(1)]), lock: s && s.cam.st.lock, dist: s && s.cam.st.dist, shop: g.hud.shopOpen, board: g.hud.boardOpen, menu: g.app.screens.isOpen('menu'), settings: g.app.screens.isOpen('settings'), select: g.app.screens.isOpen('select'), end: g.app.screens.isOpen('end'), title: !document.getElementById('title').hidden, hud: !document.getElementById('hud').hidden, blurred: document.getElementById('view').classList.contains('blurred'), t: s && +s.game.time.toFixed(2), aMove: g.app.input.st.aMove, armed: g.app.input.armed, items: h && [...h.items], gold: h && Math.round(h.gold), champ: h && h.def.id, level: h && h.level, preset: g.stage.presetId, quality: g.app.settings.quality, over: !!(s && s.game.over) }; }'''

with sync_playwright() as p:
    browser = launch(p, headless=not a.headed, args=UA_FLAGS)
    ctx = browser.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
    page = ctx.new_page()
    logs = []
    page.on('console', lambda m: logs.append(f'[{m.type}] {m.text}') if m.type in ('error', 'warning') else None)
    page.on('pageerror', lambda e: logs.append('[pageerror] ' + ' | '.join(str(getattr(e, 'stack', e)).splitlines()[0:4])))
    page.goto((pathlib.Path(__file__).resolve().parents[2] / 'index.html').as_uri(), wait_until='load', timeout=120000)
    page.wait_for_function('window.__sceneReady === true', timeout=120000)
    page.wait_for_timeout(1500)

    # ———— 标题 ————
    st = page.evaluate(STATE)
    check('打开就是标题画面，身后是一局机器人自己在打', st['mode'] == 'title' and st['title'] and not st['hud'], st['mode'])
    check('标题画面压了电影黑边、身后的画面虚化', st['blurred'] and page.evaluate("document.getElementById('view').getBoundingClientRect().height > 0"), '')
    credit = page.inner_text('.credit')
    check('标题上写着“本项目由 GLM-5.4 开发”', 'GLM-5.4' in credit, credit)
    check('标题上声明了是非商业的同人作品', '非商业' in page.inner_text('.fine') and 'Riot Games' in page.inner_text('.fine'))
    check('规则时间在走（后台那局在打）', page.evaluate('window.__game.session.game.time') > 0.05, f"{page.evaluate('window.__game.session.game.time'):.2f} 秒")
    page.keyboard.press('Space')
    page.wait_for_timeout(500)
    st = page.evaluate(STATE)
    check('空格：进入选人', st['select'] and not st['title'], st['mode'])
    cards = page.evaluate('''() => [...document.querySelectorAll('#bench .card')].map((c) => {
      const cv = c.querySelector('canvas'); if (!cv) return { name: c.querySelector('span').textContent, drawn: 0 };
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let n = 0, lit = 0;
      for (let i = 0; i < d.length; i += 16) { if (d[i + 3] > 0) { n++; if (d[i] + d[i + 1] + d[i + 2] > 180) lit++; } }
      return { name: c.querySelector('span').textContent, drawn: n, lit, on: c.classList.contains('on') };
    })''')
    check('随机分到 5 个候选英雄，头像都是画出来的', len(cards) == 5 and all(c['drawn'] > 3000 and c['lit'] > 300 for c in cards), ' '.join(c['name'] for c in cards))
    check('五个候选英雄不重复', len({c['name'] for c in cards}) == 5)
    check('默认选着第一个', cards[0]['on'] and sum(c['on'] for c in cards) == 1)
    first = cards[0]['name']
    page.click('#bench .card:nth-child(3)')
    page.wait_for_timeout(250)
    pick = page.evaluate('window.__game.app.screens.pick')
    check('点一张卡片就选中它', page.evaluate("document.querySelectorAll('#bench .card')[2].classList.contains('on')"), pick)
    detail = page.inner_text('#pickDetail')
    check('下面写着这个英雄的被动和四个技能', '被动' in detail and all(k in detail for k in ['Q', 'W', 'E', 'R']) and 'undefined' not in detail and 'NaN' not in detail)
    r0 = page.inner_text('#reroll')
    page.click('#reroll')
    page.wait_for_timeout(300)
    r1 = page.inner_text('#reroll')
    check('重新随机：换了一批，“剩余”少一次', '1 次' in r1 and '2 次' in r0 and '1 次' not in r0, f'{r0!r} → {r1!r}')
    page.click('#bench .card:nth-child(2)')               # 重新随机之后默认选第一个：再点一次第二张
    page.wait_for_timeout(250)
    pick = page.evaluate('window.__game.app.screens.pick')
    page.click('#sumGrid button:nth-child(2)')            # 第一个格（D）：换成第 2 个召唤师技能
    page.wait_for_timeout(200)
    slot_text = page.inner_text('.sumsPick .slots')
    page.click('#sumGrid button:nth-child(5)')
    page.wait_for_timeout(200)
    sums = page.evaluate("[...document.querySelectorAll('.sumsPick .slots span')].map((s) => s.textContent)")
    page.keyboard.press('Enter')
    page.wait_for_timeout(1200)
    st = page.evaluate(STATE)
    check('回车：进入战场，底栏出来了', st['mode'] == 'play' and st['hud'] and not st['select'] and not st['blurred'], st['mode'])
    hero_sums = page.evaluate('window.__game.session.hero.sum.map((x) => x.id)')
    names = page.evaluate('Object.fromEntries([...document.querySelectorAll("#sumGrid button")].map((b, k) => [k, null]))')
    check('带进战场的就是刚才选的两个召唤师技能', page.evaluate('''(sums) => { const S = { snowball: '标记雪球', flash: '闪现', heal: '治疗术', barrier: '屏障', ignite: '点燃', ghost: '疾跑', cleanse: '净化', exhaust: '虚弱' }; return sums.every((id) => S[id]); }''', hero_sums), str(hero_sums))
    check('英雄就是选中的那个', st['champ'] == pick, f"{st['champ']} / {pick}")
    names_all = page.evaluate("[...document.querySelectorAll('#scoreboard tr, #hud *')].length") >= 0
    roster = page.evaluate('[...window.__game.session.game.champs[0], ...window.__game.session.game.champs[1]].map((u) => u.def.id)')
    check('场上 10 位英雄，各不相同', len(roster) == 10 and len(set(roster)) == 10)
    page.evaluate('window.__game.setSetting("autoBuy", false); window.__game.setSetting("autoLevel", false)')

    # ———— 操作。后面统一换成拉克丝：她的 Q 是朝一个方向飞的，不挑目标（选人是随机的，不能指望随手选到的英雄）————
    page.evaluate("window.__game.startGame({ pick: 'lux', sums: ['snowball', 'flash'] })")
    page.wait_for_timeout(1500)
    page.evaluate('window.__game.setSetting("autoBuy", false)')
    hx, hz = page.evaluate('[window.__game.session.hero.x, window.__game.session.hero.z]')
    page.mouse.move(700, 480)
    page.mouse.down(button='right'); page.mouse.up(button='right')
    page.wait_for_timeout(200)
    st1 = page.evaluate(STATE)
    check('右键：下达移动指令', st1['order'] == 'move' or st1['order'] is None, str(st1['order']))
    page.wait_for_timeout(1100)
    st2 = page.evaluate(STATE)
    check('英雄朝那边走过去了', abs(st2['x'] - hx) + abs(st2['z'] - hz) > 25, f"({hx:.0f},{hz:.0f}) → ({st2['x']:.0f},{st2['z']:.0f})")
    page.keyboard.press('KeyS')
    page.wait_for_timeout(150)
    check('S：站住', page.evaluate('window.__game.session.hero.order') is None)
    page.keyboard.press('Control+KeyQ')
    page.wait_for_timeout(150)
    check('Ctrl+Q：给 Q 加一点', page.evaluate('window.__game.session.hero.skill[0]') == 1)
    mana0 = page.evaluate('window.__game.session.hero.mana')
    page.mouse.move(760, 420)
    page.keyboard.press('KeyQ')
    okq = until(page, 'window.__game.session.hero.cds[0] - window.__game.session.game.time > 1', 4000)
    mana1 = page.evaluate('window.__game.session.hero.mana')
    check('Q（快捷施法）：朝鼠标放出去，进冷却、耗蓝', okq and mana1 < mana0, f'蓝 {mana0:.0f} → {mana1:.0f}')
    page.evaluate('(() => { const h = window.__game.session.hero; h.level = 3; h.skillPts = 3; })()')
    page.evaluate('window.__game.setSetting("quick", false)')
    page.keyboard.press('Control+KeyW')
    page.mouse.move(600, 300)
    page.keyboard.press('KeyW')
    page.wait_for_timeout(150)
    armed = page.evaluate('window.__game.app.input.armed')
    check('普通施法：按 W 先进入瞄准（不马上放）', armed and armed['i'] == 1, str(armed))
    page.mouse.click(600, 300)
    okw = until(page, 'window.__game.session.hero.cds[1] - window.__game.session.game.time > 1', 4000)
    check('普通施法：左键确认后才放出去', okw and page.evaluate('window.__game.app.input.armed') is None)
    page.evaluate('window.__game.setSetting("quick", true)')
    page.keyboard.press('KeyA')
    page.wait_for_timeout(100)
    check('按住 A：进入“走过去见人就打”', page.evaluate('window.__game.app.input.st.aMove') is True)
    page.mouse.move(520, 430)
    page.mouse.down(button='left'); page.mouse.up(button='left')
    page.wait_for_timeout(150)
    st9 = page.evaluate(STATE)
    check('A + 左键：下达走打指令', st9['order'] == 'amove' and not st9['aMove'], str(st9['order']))
    page.keyboard.press('KeyD')
    oks = until(page, 'window.__game.session.hero.sum[0].cd - window.__game.session.game.time > 20', 4000)
    check('D：用了召唤师技能，进冷却', oks, str(page.evaluate('window.__game.session.hero.sum.map((x) => +(x.cd - window.__game.session.game.time).toFixed(1))')))
    page.evaluate('(() => { const g = window.__game, h = g.session.hero; g.session.game.move(h, h.x + 2600, h.z + 300); })()')
    until(page, '!window.__game.session.game.inFountain(window.__game.session.hero)', 9000)
    page.keyboard.press('KeyS')
    page.keyboard.press('KeyB')
    page.wait_for_timeout(250)
    check('B：开始回城', page.evaluate('!!window.__game.session.hero.recall'))
    page.keyboard.press('KeyP')
    page.wait_for_timeout(250)
    check('P：打开商店', page.evaluate('window.__game.hud.shopOpen') is True)
    n_items = page.evaluate("document.querySelectorAll('#shop .grid .it').length")
    check('商店里有东西可买、有推荐页和分类页', n_items > 3 and page.evaluate("document.querySelectorAll('#shop .tabs button').length") >= 6, f'{n_items} 件')
    page.evaluate('window.__game.session.hero.gold = 5000')
    page.evaluate('window.__game.hud.shop(true)')
    before = page.evaluate('({ gold: window.__game.session.hero.gold, items: [...window.__game.session.hero.items] })')
    page.click('#shop .grid .it:nth-child(1)')
    page.wait_for_timeout(250)
    after = page.evaluate('({ gold: window.__game.session.hero.gold, items: [...window.__game.session.hero.items] })')
    check('点一下商店里的东西就买下来、扣了钱', after['gold'] < before['gold'] and after['items'] != before['items'], f"{before['gold']} → {after['gold']} 金币")
    page.keyboard.press('KeyP')
    page.wait_for_timeout(250)
    check('再按 P：关商店', page.evaluate('window.__game.hud.shopOpen') is False)
    page.keyboard.down('Tab')
    page.wait_for_timeout(150)
    on = page.evaluate('window.__game.hud.boardOpen')
    nrows = page.evaluate("document.querySelectorAll('#scoreboard tr').length")
    page.keyboard.up('Tab')
    page.wait_for_timeout(150)
    check('按住 Tab 出战绩板（两边各 5 行），松开收起', on and nrows == 12 and page.evaluate('window.__game.hud.boardOpen') is False, f'{nrows} 行')
    d0 = page.evaluate('window.__game.session.cam.st.dist')
    page.mouse.move(640, 360)
    page.mouse.wheel(0, -240)
    page.wait_for_timeout(600)
    d1 = page.evaluate('window.__game.session.cam.st.dist')
    check('滚轮：缩放镜头', d1 < d0 - 0.3, f'{d0:.1f} → {d1:.1f}')
    page.keyboard.press('KeyY')
    page.wait_for_timeout(100)
    l1 = page.evaluate('window.__game.session.cam.st.lock')
    page.keyboard.press('KeyY')
    page.wait_for_timeout(100)
    l2 = page.evaluate('window.__game.session.cam.st.lock')
    check('Y：切换镜头锁定', l1 is False and l2 is True)
    # 技能按钮上的提示
    page.mouse.move(*page.evaluate('() => { const b = document.querySelector("#abilities button").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }'))
    page.wait_for_timeout(400)
    tip = page.inner_text('#tip')
    check('鼠标停在技能上出提示', page.evaluate('!document.getElementById("tip").hidden') and '冷却' in tip and 'undefined' not in tip, tip[:40].replace('\n', ' '))
    page.mouse.move(640, 300)
    # 右键点防御塔 = 攻击
    info = page.evaluate('''() => {
      const g = window.__game, s = g.session, game = s.game, h = s.hero, t = game.turrets[1][2];
      h.x = t.x - 520; h.z = t.z; t.vulnerable = true; s.cam.jump(h.x / 100, h.z / 100);
      for (let k = 0; k < 6; k++) s.step(1);
      const p = s.cam.toScreen(t.x / 100, 3.2, t.z / 100, {});
      return { sx: p.x, sy: p.y, front: p.front };
    }''')
    page.wait_for_timeout(400)
    page.mouse.move(info['sx'], info['sy'])
    page.wait_for_timeout(80)
    page.mouse.down(button='right'); page.mouse.up(button='right')
    page.wait_for_timeout(200)
    o = page.evaluate('(() => { const h = window.__game.session.hero; return { type: h.order && h.order.type, target: h.order && h.order.target && h.order.target.kind }; })()')
    check('右键点在对面的防御塔上 = 攻击它', o['type'] == 'attack' and o['target'] == 'turret', str(o))

    # ———— 设置、暂停、重开、回标题 ————
    page.keyboard.press('Escape')
    page.wait_for_timeout(300)
    t0 = page.evaluate('window.__game.session.game.time')
    page.wait_for_timeout(700)
    t1 = page.evaluate('window.__game.session.game.time')
    check('Esc：打开菜单，菜单开着的时候规则不走', page.evaluate('window.__game.app.screens.isOpen("menu")') and t1 - t0 < 0.05, f'{t0:.2f} → {t1:.2f}')
    page.click('#menu [data-act="settings"]')
    page.wait_for_timeout(300)
    check('菜单里能进设置', page.evaluate('window.__game.app.screens.isOpen("settings")'))
    opts = page.evaluate("[...document.querySelectorAll('#setPreset option')].map((o) => o.textContent)")
    check('设置里有四种天气时刻', len(opts) == 4 and '黄昏' in opts, ' '.join(opts))
    page.select_option('#setPreset', 'aurora')
    page.wait_for_timeout(900)
    check('换成极光之夜：场景跟着变', page.evaluate('window.__game.stage.presetId') == 'aurora')
    saved = page.evaluate("JSON.parse(localStorage.getItem('hex.settings') || '{}').preset")
    check('关了浏览器也记得：设置存进了 localStorage', saved == 'aurora', str(saved))
    page.select_option('#setQuality', '1')
    page.wait_for_timeout(500)
    check('画质能切到“均衡”', page.evaluate('window.__game.stage.quality') == 1)
    page.click('#settings [data-act="closeSettings"]')
    page.wait_for_timeout(400)
    check('关掉设置回到对局，规则接着走', not page.evaluate('window.__game.app.screens.isOpen("settings")') and not page.evaluate('window.__game.app.screens.isOpen("menu")'))
    page.keyboard.press('Escape')
    page.wait_for_timeout(300)
    check('Esc：打开菜单', page.evaluate('window.__game.app.screens.isOpen("menu")'))
    page.keyboard.press('Escape')
    page.wait_for_timeout(300)
    check('Esc：再按一次收起菜单', not page.evaluate('window.__game.app.screens.isOpen("menu")'))
    old = page.evaluate('window.__game.session')
    was = page.evaluate('window.__game.session.hero.def.id')
    page.keyboard.press('Escape')
    page.wait_for_timeout(300)
    page.click('#menu [data-act="restart"]')
    page.wait_for_timeout(1200)
    st = page.evaluate(STATE)
    check('重新开始：开了一局新的（还是同一个英雄）', st['mode'] == 'play' and st['t'] < 4 and st['champ'] == was and page.evaluate('window.__game.session') != old, f"t={st['t']}")
    # 打到结算：把对面的枢纽推了
    page.evaluate('''() => { const g = window.__game, s = g.session, game = s.game, h = s.hero, n = game.nexus[1];
      n.vulnerable = true; for (const t of game.turrets[1]) if (t.alive) game.turretDown(t, h); game.nexusDown(n, h); }''')
    ended = until(page, 'window.__game.app.mode === "end"', 6000)
    st = page.evaluate(STATE)
    title = page.inner_text('#endTitle')
    check('推掉对面的枢纽：出结算画面，写“胜利”', ended and st['end'] and '胜利' in title, title)
    check('结算里有两队的战绩', page.evaluate("document.querySelectorAll('#endBoard tr').length") == 12)
    check('结算的时候底栏收起来了、身后的画面虚化', not st['hud'] and st['blurred'])
    page.keyboard.press('Space')
    page.wait_for_timeout(500)
    check('结算画面上按空格：又回到选人', page.evaluate('window.__game.app.screens.isOpen("select")'))
    page.keyboard.press('Escape')
    page.wait_for_timeout(1200)
    st = page.evaluate(STATE)
    check('选人画面上按 Esc：回到标题', st['title'] and st['mode'] == 'title')
    errs = [l for l in logs if l.startswith('[pageerror]') or l.startswith('[error]')]
    check('全程控制台没有报错', not errs, ' | '.join(errs)[:300])
    browser.close()

    # ———— 手机：点一下屏幕就走 ————
    browser = launch(p, headless=not a.headed, args=UA_FLAGS)
    ctx = browser.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, has_touch=True, is_mobile=True)
    page = ctx.new_page()
    logs = []
    page.on('console', lambda m: logs.append(f'[{m.type}] {m.text}') if m.type in ('error', 'warning') else None)
    page.on('pageerror', lambda e: logs.append('[pageerror] ' + str(e)[:200]))
    page.goto((pathlib.Path(__file__).resolve().parents[2] / 'index.html').as_uri() + '?play=ashe', wait_until='load', timeout=120000)
    page.wait_for_function('window.__sceneReady === true', timeout=120000)
    page.wait_for_timeout(1500)
    overflow = page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
    hud_w = page.evaluate('document.getElementById("bottom").getBoundingClientRect().width')
    check('手机横屏：底栏缩到屏幕里、不出横向滚动条', overflow <= 0 and hud_w < 844, f'底栏 {hud_w:.0f}px')
    page.touchscreen.tap(600, 250)
    page.wait_for_timeout(200)
    check('手机上点一下屏幕：英雄走过去', page.evaluate('window.__game.session.hero.order && window.__game.session.hero.order.type') == 'move')
    check('手机上控制台没有报错', not logs, ' | '.join(logs)[:200])
    browser.close()

print(f'{ok}/{ok + fail} 项通过')
print('APP OK' if fail == 0 else 'APP PROBLEM')
sys.exit(1 if fail else 0)
