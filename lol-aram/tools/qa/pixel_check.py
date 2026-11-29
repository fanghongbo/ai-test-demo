"""画面检查：把画面截下来，用像素说话。
标题（黑边、金色的标题、能看清字）、选人（五张头像都不是空的）、桥面（没有大片死黑、有明暗、有影子）、
四种天气时刻（各不相同：夜比昼暗、黄昏偏暖、暴风雪发灰）、打的时候的底栏（血条是绿的、小地图上有桥）、战争迷雾（看不见的地方更暗）、
手机横屏（界面不出界）。

  python tools/qa/pixel_check.py [--shots shots/pixel]
"""
import argparse
import pathlib
import sys

from PIL import Image, ImageStat
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from harness import UA_FLAGS, launch, open_page  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument('--shots', default='shots/pixel')
a = ap.parse_args()
OUT = pathlib.Path(a.shots)
OUT.mkdir(parents=True, exist_ok=True)
bad = []
n = 0


def note(ok, msg):
    global n
    n += 1
    print(('[ok]   ' if ok else '[FAIL] ') + msg)
    if not ok:
        bad.append(msg)


def stats(img, box):
    """一块区域（x0, y0, x1, y1）的亮度和三通道均值"""
    part = img.crop(box)
    lum = part.convert('L')
    st = ImageStat.Stat(lum)
    mean = [v / 255 for v in ImageStat.Stat(part).mean]
    return st.mean[0], st.stddev[0], mean


def shot(page, name):
    page.evaluate('window.__game.measure(2)')
    page.wait_for_timeout(700)
    f = OUT / f'{name}.png'
    page.screenshot(path=str(f))
    return Image.open(f).convert('RGB')


def count(img, box, test):
    part = img.crop(box)
    px = part.load()
    w, h = part.size
    c = 0
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            if test(px[x, y]):
                c += 1
    return c * 4


with sync_playwright() as p:
    browser = launch(p, args=UA_FLAGS)

    # ———— 标题 ————
    ctx, page, logs = open_page(browser, '?still=1')
    page.evaluate('window.__game.skip(60); window.__game.tick(6); document.getElementById("view").style.transition = "none"; 1')
    img = shot(page, 'title')
    top, _, _ = stats(img, (200, 0, 1080, 44))
    bottom, _, _ = stats(img, (200, 676, 1080, 720))
    note(top < 14 and bottom < 14, f'标题画面上下有电影黑边（上 {top:.0f}、下 {bottom:.0f}，越接近 0 越黑）')
    gold = count(img, (370, 170, 910, 255), lambda c: c[0] > 190 and c[1] > 140 and c[2] < 150 and c[0] > c[1] > c[2])
    note(gold > 400, f'标题的字是金色的（{gold} 个金色像素）')
    mid, sd, _ = stats(img, (400, 280, 880, 560))
    note(18 < mid < 150 and sd > 8, f'标题后面的画面虚化压暗了，字压得住（中间亮度 {mid:.0f}，起伏 {sd:.0f}）')
    sel = page.evaluate("""document.querySelector('#title [data-act="start"]').getBoundingClientRect().height""")
    note(sel > 50, f'“开始游戏”按钮有 {sel:.0f} 像素高')
    tm = page.evaluate("(() => { const b = document.querySelector('.titleBox').getBoundingClientRect(); return [b.left, b.right, innerWidth]; })()")
    note(tm[0] >= 0 and tm[1] <= tm[2], f'标题整块在屏幕里（{tm[0]:.0f}–{tm[1]:.0f} / {tm[2]}）')

    # ———— 选人 ————
    page.evaluate('window.__game.openSelect(); 1')
    page.wait_for_timeout(900)
    img = shot(page, 'select')
    boxes = page.evaluate("[...document.querySelectorAll('#bench .card canvas')].map((c) => { const r = c.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })")
    okc = True
    for k, (x, y, w, h) in enumerate(boxes):
        m, sd, _ = stats(img, (int(x + 8), int(y + 8), int(x + w - 8), int(y + h - 8)))
        if not (sd > 12 and m > 20):
            okc = False
    note(len(boxes) == 5 and okc, f'选人的 {len(boxes)} 张头像都不是空的')
    note(page.evaluate("document.querySelectorAll('#sumGrid button canvas').length") == 8, '召唤师技能有 8 个图标')

    # ———— 桥面（观战，固定种子、固定机位、固定时刻）————
    ctx.close()
    CAM = '{"x":0,"z":0,"dist":19,"pitch":0.96,"yaw":0,"lock":false}'
    ctx, page, logs = open_page(browser, f'?still=1&spectate&seed=7&skip=42&cam={CAM}&preset=day')
    day = shot(page, 'lane_day')
    m, sd, mean = stats(day, (160, 100, 1120, 560))
    dark = count(day, (0, 0, 1280, 720), lambda c: max(c) < 8) / (1280 * 720)
    note(dark < 0.004, f'画面里没有大片的死黑（{dark * 100:.2f}%）')
    note(sd > 18, f'画面有起伏，不是一片平的（亮度标准差 {sd:.0f}）')
    greys = count(day, (420, 200, 860, 520), lambda c: abs(c[0] - c[2]) < 40 and 70 < c[0] < 215)
    note(greys > 6000, f'中间是青灰色的石板（{greys} 个像素）')
    pix = list(day.crop((160, 100, 1120, 560)).convert('L').tobytes())
    pix.sort()
    note(pix[len(pix) // 50] < pix[len(pix) * 95 // 100] * 0.55, f'有亮处也有影子（最暗 2% 的亮度 {pix[len(pix) // 50]}，最亮 5% 的 {pix[len(pix) * 95 // 100]}）')
    # 雪堆在色调映射以后最亮也就 190 上下；以前能数到 215 以上的是被太阳打白的石缝倒角，不是雪
    snow = count(day, (160, 100, 1120, 560), lambda c: min(c) > 170)
    note(snow > 3000, f'桥面上有雪堆（{snow} 个亮白的像素）')
    fire = count(day, (0, 0, 1280, 720), lambda c: c[0] > 150 and c[0] > c[2] * 1.5 and c[1] < c[0] * 0.8)
    note(fire > 20, f'栏杆上有火盆的暖光（{fire} 个橙色的像素）')

    # ———— 四种天气时刻 ————
    res = {}
    for pid in ['dusk', 'blizzard', 'aurora']:
        page.evaluate(f'window.__game.preset("{pid}"); 1')
        res[pid] = shot(page, 'lane_' + pid)
        if logs:
            break
    res['day'] = day
    L = {k: stats(v, (160, 100, 1120, 560))[0] for k, v in res.items()}
    def warm_lit(im):
        px = [c for c in im.crop((160, 100, 1120, 560)).get_flattened_data()] if hasattr(im, 'get_flattened_data') else list(im.crop((160, 100, 1120, 560)).getdata())
        lit = [c for c in px if 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] > 150]
        return (sum(c[0] - c[2] for c in lit) / max(1, len(lit))), len(lit)
    warm = {k: warm_lit(v)[0] for k, v in res.items()}
    print('   四种时刻的平均亮度：' + '  '.join(f'{k} {v:.0f}' for k, v in L.items()) + '；红蓝差：' + '  '.join(f'{k} {v:+.0f}' for k, v in warm.items()))
    note(L['aurora'] < L['day'] * 0.8, f"极光之夜比晴天暗（{L['aurora']:.0f} 对 {L['day']:.0f}）")
    note(warm['dusk'] > warm['day'] + 6, f"黄昏的受光面比晴天暖（亮处的红蓝差 {warm['dusk']:+.0f} 对 {warm['day']:+.0f}）")
    mbl, sdbl, meanbl = stats(res['blizzard'], (160, 100, 1120, 560))
    note(abs(meanbl[0] - meanbl[2]) < 16 and sdbl < sd, '暴风雪发灰、对比小')
    light = count(res['aurora'], (0, 0, 1280, 720), lambda c: c[0] > 140 and c[0] > c[2] * 1.5 and c[1] < c[0] * 0.85)
    note(light > fire, f'夜里火盆更亮（{light} 对白天 {fire} 个像素）')

    # ———— 打的时候：底栏、小地图、迷雾 ————
    ctx.close()
    ctx, page, logs = open_page(browser, '?still=1&play=ashe&preset=day')
    page.evaluate('''() => { const g = window.__game, s = g.session, h = s.hero;
      h.ai = { next: 0, mode: 'lane', tries: [0, 0, 0, 0], react: new Map(), skill: 0.8, hold: 0 };
      g.setSetting('autoLevel', true); g.skip(50);
      if (!h.alive) s.game.respawn(h); h.hp = h.st.maxHp * 0.72;                // 这一局里她多半挂过一次：让她活着、掉一点血，血条才有得看
      h.ai = null; h.order = null; h.recall = null;
      g.measure(2); s.cam.jump(h.x / 100, h.z / 100); g.measure(2); s.cam.jump(h.x / 100, h.z / 100); 1; }''')
    img = shot(page, 'play')
    r = page.evaluate("(() => { const b = (q) => { const e = document.querySelector(q).getBoundingClientRect(); return [e.left, e.top, e.right, e.bottom]; }; return { hp: b('#hpFill'), fill: b('.bar.hp'), mm: b('#minimap'), bottom: b('#bottom'), top: b('#topbar') }; })()")
    hp = count(img, (int(r['hp'][0]) + 2, int(r['hp'][1]) + 2, int(r['hp'][2]) - 2, int(r['hp'][3]) - 2), lambda c: c[1] > c[0] * 1.5 and c[1] > c[2] * 1.2)
    note(hp > 100, f'底栏的血条是绿的（{hp} 个绿色像素）')
    mm = img.crop((int(r['mm'][0]), int(r['mm'][1]), int(r['mm'][2]), int(r['mm'][3])))
    mmm, mmsd, _ = stats(img, (int(r['mm'][0]), int(r['mm'][1]), int(r['mm'][2]), int(r['mm'][3])))
    bridge = count(img, (int(r['mm'][0]), int(r['mm'][1]), int(r['mm'][2]), int(r['mm'][3])), lambda c: c[2] > 50 and c[2] > c[0] * 1.5)
    dots = count(img, (int(r['mm'][0]), int(r['mm'][1]), int(r['mm'][2]), int(r['mm'][3])), lambda c: min(c) > 200)
    note(bridge > 300 and dots > 3 and mmsd > 18, f'小地图上画着桥、单位和镜头框（桥 {bridge}、亮点 {dots}）')
    note(r['bottom'][3] <= 720.5 and r['bottom'][0] >= -0.5 and r['bottom'][2] <= 1280.5 and r['top'][1] >= -0.5, '底栏和顶栏都贴在屏幕里')
    darkh = count(img, (int(r['bottom'][0]), int(r['bottom'][1]), int(r['bottom'][2]), int(r['bottom'][3])), lambda c: max(c) < 40)
    note(darkh > 20000, '底栏是深色的底')
    # 战争迷雾：同一帧里，看得见的那块地比看不见的那块亮。先在整座桥上找视野的边（沿三条线扫），再把镜头挪到边上量
    fog = page.evaluate('''() => { const g = window.__game, s = g.session, game = s.game;
      s.cam.st.lock = false;
      let pair = null;
      for (const z of [-8, 0, 8]) for (let x = -86; x < 85 && !pair; x += 0.5) {
        if (game.pointVisible(0, x * 100, z * 100) && !game.pointVisible(0, (x + 0.5) * 100, z * 100)) {
          const a = x - 1.2, b = x + 2.0;                                     // 边是软的：往里外各让一点再量
          if (game.pointVisible(0, a * 100, z * 100) && !game.pointVisible(0, b * 100, z * 100)) pair = { a, b, z };
        }
      }
      if (!pair) return null;
      s.cam.jump((pair.a + pair.b) / 2, pair.z); g.measure(3);
      const pa = s.cam.toScreen(pair.a, 0, pair.z, {}), pb = s.cam.toScreen(pair.b, 0, pair.z, {});
      return { seen: [Math.round(pa.x), Math.round(pa.y), true], unseen: [Math.round(pb.x), Math.round(pb.y), false], on: pa.front && pb.front && pa.x > 30 && pa.x < 1250 && pa.y > 100 && pa.y < 520 && pb.x > 30 && pb.x < 1250 && pb.y > 100 && pb.y < 520 }; }''')
    img = shot(page, 'fog')
    ls = stats(img, (fog['seen'][0] - 6, fog['seen'][1] - 6, fog['seen'][0] + 6, fog['seen'][1] + 6))[0] if fog else 0
    lu = stats(img, (fog['unseen'][0] - 6, fog['unseen'][1] - 6, fog['unseen'][0] + 6, fog['unseen'][1] + 6))[0] if fog else 0
    note(fog is not None and fog['on'] and ls > lu * 1.5, f'战争迷雾：视野边上挨着的两块地面，看得见的亮度 {ls:.0f}，看不见的 {lu:.0f}')

    # ———— 各种整屏的画面：不是空的，能看清 ————
    page.evaluate('window.__game.hud.shop(true); 1')
    img = shot(page, 'shop')
    m, sd, _ = stats(img, (200, 270, 1080, 500))
    note(m > 15 and sd > 12, f'商店有东西（亮度 {m:.0f}，起伏 {sd:.0f}）')
    page.evaluate('window.__game.hud.shop(false); window.__game.hud.scoreboard(true); 1')
    img = shot(page, 'scoreboard')
    m, sd, _ = stats(img, (230, 80, 1050, 400))
    note(sd > 20, f'战绩板有字（起伏 {sd:.0f}）')
    page.evaluate('window.__game.hud.scoreboard(false); window.__game.app.screens.open("settings"); 1')
    img = shot(page, 'settings')
    note(stats(img, (420, 120, 860, 560))[1] > 18, '设置窗口有字')
    page.evaluate('window.__game.app.screens.closeModals(); window.__game.app.screens.open("how"); 1')
    img = shot(page, 'how')
    note(stats(img, (250, 160, 1030, 440))[1] > 18, '“怎么玩”窗口有字')
    ctx.close()

    # ———— 手机横屏 ————
    ctx, page, logs2 = open_page(browser, '?still=1&play=ashe', size=(844, 390), mobile=True)
    page.evaluate('window.__game.skip(30); 1')
    img = shot(page, 'mobile')
    over = page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
    box = page.evaluate("(() => { const e = document.getElementById('bottom').getBoundingClientRect(); return [e.left, e.right, e.bottom]; })()")
    note(over <= 0 and box[0] >= -1 and box[1] <= 845 and box[2] <= 391, f'手机横屏：底栏缩进屏幕（{box[0]:.0f}–{box[1]:.0f}，高到 {box[2]:.0f}），不出横向滚动条（{over}）')
    ctx.close()
    browser.close()

errs = [l for l in logs if l.startswith('[error]') or l.startswith('[pageerror]')]
note(not errs, '控制台没有报错' + ('' if not errs else '：' + ' | '.join(errs)[:300]))
print(f'{n - len(bad)}/{n} 项通过')
print('PIXEL OK' if not bad else 'PIXEL PROBLEM')
for b in bad:
    print('  -', b)
sys.exit(1 if bad else 0)
