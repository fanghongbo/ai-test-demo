"""给 README 截图：每种画面都摆到最好看的那一刻再拍。输出 1280×720 的 JPEG。

  python tools/qa/gallery.py --out docs/gallery [--only lane,fight]

每一张都从一局固定种子的新对局开始（所以每次跑出来都一样），按脚本把这一局走到那一刻，再把镜头放好、让界面和特效稳定下来，最后截图。
画面按两倍分辨率渲染再缩回来，边缘和字都更干净。
另有两类不带界面的图：封面（标题画面后面那一局，用它自己的导播镜头）和两张剧照（镜头放低，从侧面拍巨兽和雪橇）。
"""
import argparse
import io
import json
import pathlib
import sys

from PIL import Image, ImageStat
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from harness import UA_FLAGS, launch, open_page  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument('--out', default='docs/gallery')
ap.add_argument('--only', default='')
a = ap.parse_args()
OUT = pathlib.Path(a.out)
OUT.mkdir(parents=True, exist_ok=True)
ONLY = {s.strip() for s in a.only.split(',') if s.strip()}

FIX_SEED = 'Date.now = () => 500000000;'          # 页面一打开就生效：每一局的种子都取自这个固定的“现在”
LINEUP = "g.startGame({ pick: '@PICK@', allies: ['garen', 'leona', 'lux', '@ALLY@'], enemies: ['yasuo', 'annie', 'morgana', 'blitz', 'yi'], sums: ['snowball', 'flash'], seed: @SEED@ });"
# 摆拍用的小工具：找英雄、摆位置、把不相干的人支到镜头外、清掉小兵、下攻击命令、放镜头、挑小兵
TOOLS = """const who = (id) => all.find((u) => u.def.id === id);
  // 摆到一个位置上，收走它的机器人，只听下面的命令
  const put = (u, x, z, f = 0) => { if (!u.alive) game.respawn(u); u.x = x; u.z = z; u.px = x; u.pz = z; u.facing = f; u.pf = f; u.hp = u.st.maxHp; u.mana = u.st.maxMana; u.order = null; u.cast = null; u.dash = null; u.recall = null; u.ai = null; };
  const off = (u) => put(u, ((u.id * 7919) % 1500) - 750, 6200 + (u.id % 5) * 120, 0);        // 支到桥侧面六十米外，哪个镜头都拍不到
  const clear = (u) => game.dmg(null, u, 1e9, 'true');                                       // 让一个小兵没主地倒下
  const hit = (u, t) => { u.order = { type: 'attack', target: t }; };
  const face = (u, t) => { u.facing = u.pf = Math.atan2(t.z - u.z, t.x - u.x); };
  // 镜头：解锁，对准某处，离得多远（米）；俯仰和朝向只有拍剧照的时候才给
  const cam = (x, z, dist, pitch, yaw) => { g.cam(Object.assign({ lock: false, x, z, dist }, pitch === undefined ? {} : { pitch, yaw })); };
  const kids = (fn) => game.units.filter((u) => u.alive && u.kind === 'minion' && fn(u));
  const toward = (c) => face(c, { x: c.x + (c.team ? -900 : 900), z: c.z });
  const cine = () => { g.stage.postfx.look({ fog: false, bars: 0 }); g.app.overlay.numbers.length = 0; };"""
PRE = """const g = window.__game; g.app.screens.closeModals(); g.settings.autoLevel = g.settings.autoBuy = true;
  let s, game, h, all;
  const bind = () => { s = g.session; game = s.game; h = s.hero; all = [...game.champs[0], ...game.champs[1]]; };
  @LINEUP@ bind(); @TOOLS@"""
# 让玩家手里的英雄也交给机器人打（截图的时候要她自己走到该去的地方）
BOT = "h.ai = { next: 0, mode: 'lane', tries: [0, 0, 0, 0], react: new Map(), skill: 0.8, hold: 0 };"
NO_UI = "document.body.classList.add('no-ui'); 1"
UI = "document.body.classList.remove('no-ui'); 1"

# 对线：第一波小兵在桥中间碰上，两边的人都在。近战的贴身对砍，艾希、拉克丝、金克丝在后面放箭（手机横屏那张用的也是这一段）
LANE = """() => { @PRE@ g.skip(50); g.hud.calm();
  put(h, -250, 60); hit(h, who('yi')); put(who('garen'), 60, -330); hit(who('garen'), who('yasuo')); put(who('leona'), 30, 170); hit(who('leona'), who('yi'));
  put(who('lux'), -300, -250); hit(who('lux'), who('yasuo')); put(who('jinx'), -150, 420); hit(who('jinx'), who('morgana'));
  put(who('yasuo'), 170, -330, Math.PI); hit(who('yasuo'), who('garen')); put(who('morgana'), 330, 400, Math.PI); hit(who('morgana'), who('leona'));
  put(who('annie'), 420, -150, Math.PI); hit(who('annie'), who('garen')); put(who('blitz'), 520, 520, Math.PI); put(who('yi'), 170, 170, Math.PI); hit(who('yi'), who('leona'));
  let b = 0, r = 0;
  for (const u of kids(() => true)) { if (u.team === 0 && b < 6) put(u, -200 - (b % 3) * 90, ((b++ * 7) % 5 - 2) * 200, 0); else if (u.team === 1 && r < 6) put(u, 20 + (r % 3) * 90, ((r++ * 7) % 5 - 2) * 200, Math.PI); else clear(u); }
  for (const c of all) toward(c);
  s.step(20); @CAM@; g.tick(0.03);
  return { t: +game.time.toFixed(1), minions: [b, r] }; }"""
# 打团：交给机器人打。第一遍只算不拍，每 0.2 秒看一眼，记下英雄身边贴身围的人最多、地上的技能特效最多的一刻；
# 第二遍重开同一局（种子固定）走到那一刻
FIGHT = """() => { @PRE@ const play = () => { @BOT@ g.skip(@SKIP@); };
  const score = () => { const d = (u) => Math.hypot(u.x - h.x, u.z - h.z), near = all.filter((u) => u.alive && u !== h && d(u) < 550).length, round = all.filter((u) => u.alive && u !== h && d(u) < 800).length, fx = Object.values(s.vfx.counts).reduce((x, y) => x + y, 0);
    // 镜头正中是一座塔的话，塔会把后面的团战全挡住，所以离塔近的时刻要扣分；在泉水边上打成的也不拍（护罩的大光罩把人全盖住了）
    const block = game.units.some((u) => u.alive && (u.kind === 'turret' || u.kind === 'nexus') && d(u) < 700) ? 60 : 0, dome = Math.abs(h.x) > 5000 ? 80 : 0;
    return h.alive ? near * 10 + round * 2 + Math.min(fx, 8) * 4 - block - dome : -1; };
  play(); let best = { score: -2, t: 0 };
  for (let i = 0; i < 600; i++) { g.skip(0.2); const v = score(); if (v > best.score) best = { score: v, t: game.time }; }
  @LINEUP@ bind(); @BOT@ g.skip(best.t - 0.03); g.hud.calm();
  g.app.overlay.numbers.length = 0;                                     // 之前攒下的一屏飘字先清掉
  // 镜头对准英雄和身边这一团人的中间（只盯英雄的话，人堆常常被挤到画面角上）
  const crowd = all.filter((u) => u.alive && Math.hypot(u.x - h.x, u.z - h.z) < 800);
  g.cam({ lock: false, x: crowd.reduce((a, u) => a + u.x, h.x) / (crowd.length + 1) / 100, z: crowd.reduce((a, u) => a + u.z, h.z) / (crowd.length + 1) / 100, dist: @DIST@ }); g.tick(0.15);
  return { t: +game.time.toFixed(1), score: best.score, crowd: crowd.length, hp: Math.round(h.hp), fx: s.vfx.counts }; }"""
# 海克斯巨兽：桥中央冒出来，盖伦、蕾欧娜、亚索围着它砍，等到它第一次要拍地。后面的镜头和时机由调用处给
BOSS = """() => { @PRE@ g.skip(299); g.hud.calm(); game.endHextech(); game.startHextech('beast');
  const b = game.boss;
  put(who('garen'), -170, -150); hit(who('garen'), b); put(who('leona'), -210, 130); hit(who('leona'), b); put(who('yasuo'), 190, 150); hit(who('yasuo'), b);
  put(h, -560, 230); hit(h, b);
  for (const c of all) { if (![h, who('garen'), who('leona'), who('yasuo')].includes(c)) off(c); face(c, b); }
  for (const u of kids(() => true)) clear(u);
  for (let k = 0; k < 400 && !(s.counts.bossSlam || 0); k++) s.step(1);
  %s g.tick(0.03);
  return { bossHp: Math.round(b.hp), slams: s.counts.bossSlam || 0 }; }"""
# 战斗雪橇：黄昏，骑着雪橇从己方的外塔旁边冲过去，把路上的亚索和易撞飞
SLED = """() => { @PRE@ g.skip(158.1); g.hud.calm(); game.endHextech(); game.startHextech('sled');
  for (const c of all) off(c);
  for (const u of kids(() => true)) clear(u);
  const sl = game.sleds.find((x) => x.alive && x.team === 0);
  put(h, sl.x + 60, sl.z, 0); g.skip(0.2);
  put(who('yasuo'), sl.x + 2100 * 1.3 + 60, sl.z - 40, Math.PI); put(who('yi'), sl.x + 2100 * 1.3 + 170, sl.z + 90, Math.PI);
  g.skip(1.45); %s g.tick(0.02);
  return { riding: h.buffs.has('sled'), x: Math.round(h.x), air: [who('yasuo').cc.air, who('yi').cc.air] }; }"""

SHOTS = [
    dict(name='lane', preset='day', code=LANE, cam='cam(0.6, 0, 14)'),
    dict(name='fight', preset='dusk', seed=39, skip=30, dist=13, code=FIGHT),
    dict(name='night', preset='aurora', seed=40, skip=60, dist=13, code=FIGHT),
    dict(name='blizzard', preset='blizzard', seed=12, skip=28, dist=12, code=FIGHT),
    # 等它要拍地、脚下的红圈亮起来的那一下
    dict(name='boss', preset='day', code=BOSS % 'g.hud.calm(); s.step(9); cam(-0.6, 0.3, 13);'),
    # 安妮的大招：提伯斯落在盖伦、蕾欧娜和小兵中间
    dict(name='tibbers', preset='day', code="""() => { @PRE@ g.skip(60); g.hud.calm(); game.endHextech();
      const an = who('annie');
      put(an, 330, 230); an.level = Math.max(an.level, 11); an.skillPts = Math.max(an.skillPts, 1); game.levelUp(an, 3);
      put(h, -430, 120); hit(h, an); put(who('garen'), 40, -90); hit(who('garen'), an); put(who('leona'), -70, 210); hit(who('leona'), an); put(who('lux'), -380, -200); hit(who('lux'), an);
      for (const c of all) { if (![an, h, who('garen'), who('leona'), who('lux')].includes(c)) off(c); face(c, an); }
      let k = 0;
      for (const u of kids((u) => u.team === 0)) { if (k < 5) { put(u, -60 + k * 55, -150 + k * 95); face(u, an); k++; } else clear(u); }
      for (const u of kids((u) => u.team === 1)) clear(u);
      s.step(2); an.cast = null; an.order = null; an.mana = an.st.maxMana; const ok = game.cast(an, 3, { x: 30, z: 20 }); g.skip(1.5);    // 等落地的那两圈光大环散掉
      cam(0.3, 0.4, 13); g.tick(0.03);
      return { cast: ok, tibbers: !!(an.tibbers && an.tibbers.alive) }; }"""),
    dict(name='sled', preset='dusk', code=SLED % 'cam(h.x / 100 - 1.2, h.z / 100 - 2, 11);'),
    # 推塔：一波小兵和队友围着对面的外塔打，塔只剩小半管血；莫甘娜、亚索在塔边守
    dict(name='push', preset='day', code="""() => { @PRE@ g.skip(200); g.hud.calm(); game.endHextech();
      const t = game.turrets[1][2]; t.hp = t.st.maxHp * 0.42;
      put(h, t.x - 660, 160); hit(h, t); put(who('garen'), t.x - 250, -130); hit(who('garen'), t); put(who('leona'), t.x - 330, 250); hit(who('leona'), t); put(who('jinx'), t.x - 700, -240); hit(who('jinx'), t);
      put(who('lux'), t.x - 520, 330); hit(who('lux'), t);
      put(who('morgana'), t.x + 260, -300, Math.PI); hit(who('morgana'), who('garen')); put(who('yasuo'), t.x + 150, 330, Math.PI); off(who('annie')); off(who('blitz')); off(who('yi'));
      let k = 0;
      for (const u of kids((u) => u.team === 0)) { if (k < 7) { put(u, t.x - 140 - (k % 4) * 95, ((k * 5 % 7) - 3) * 80); hit(u, t); k++; } else clear(u); }
      for (const u of kids((u) => u.team === 1)) clear(u);
      s.step(22); g.app.overlay.numbers.length = 0; cam(t.x / 100 - 3.6, 0, 14); g.tick(0.03);
      return { turret: Math.round(t.hp), of: t.st.maxHp }; }"""),
    dict(name='shop', preset='day', code="() => { @PRE@ g.skip(40); g.hud.calm(); h.gold = 2380; g.hud.shop(true); return 1; }"),
    # 结算：让机器人先替玩家打一阵（战绩表上才有数），再把对面的枢纽推倒
    dict(name='victory', preset='dusk', code="""() => { @PRE@ @BOT@ g.skip(150); g.hud.calm(); const n = game.nexus[1];
      n.vulnerable = true; for (const t of game.turrets[1]) if (t.alive) game.turretDown(t, h); game.nexusDown(n, h); g.tick(2.6);
      return game.over && game.over.winner; }"""),
]
# 剧照（不带界面，镜头放低）：巨兽拍完一下、光圈散了，从侧面拍；雪橇擦着外塔冲过去，从斜后方拍
CINE = [
    dict(name='boss-cine', preset='dusk', cine=True, code=BOSS % 'cine(); s.step(66); cam(-0.6, 0.2, 8.5, 0.3, 0.6);'),
    dict(name='sled-cine', preset='dusk', cine=True, code=SLED % 'cine(); cam(h.x / 100 - 1.2, h.z / 100 - 2.4, 8, 0.3, 0.5);'),
]
# 封面：标题画面后面那一局（十个机器人）。两边的人在桥中间打起来以后，安妮把大招丢进人堆，提伯斯落地。
# 第一遍只算不拍，第二遍重开同一局（种子固定）走到那一刻，把标题画面的导播镜头对准提伯斯（低角度）
COVER = """() => { const g = window.__game, d = g.director; let s, game, all;
  const bind = () => { s = g.session; game = s.game; all = [...game.champs[0], ...game.champs[1]]; };
  const setup = () => { g.skip(33.6);
    all.forEach((u, i) => { if (!u.alive) game.respawn(u); const k = i % 5, t = u.team ? 1 : -1;
      u.x = u.px = t * (300 + (k % 2) * 170); u.z = u.pz = (k - 2) * 250 - t * 120; u.facing = u.pf = t > 0 ? Math.PI : 0;
      u.hp = u.st.maxHp; u.mana = u.st.maxMana; u.order = null; u.cast = null; u.dash = null; u.recall = null; });
    for (const u of game.units) if (u.alive && u.kind === 'minion') { u.x = u.px = (u.team ? 1 : -1) * 6500; u.z = u.pz = (u.id % 7 - 3) * 200; }
    const an = all.find((u) => u.def.id === 'annie'); an.ai = null; an.x = an.px = 620; an.z = an.pz = 60;
    an.level = Math.max(an.level, 6); an.skillPts = Math.max(an.skillPts, 1); game.levelUp(an, 3); return an; };
  const run = (an) => { for (let k = 0; k < 54; k++) s.step(1);
    const front = game.champs[0].filter((u) => u.alive).sort((a, b) => b.x - a.x)[0];
    game.cast(an, 3, { x: front.x, z: front.z });
    for (let k = 0; k < 30; k++) s.step(1);
    return an.tibbers && an.tibbers.alive ? an.tibbers : front; };
  // 两遍都从新开的一局起步（刚打开页面时那一局已经走了一两帧，起点不一样就对不上）。
  // 第二遍走完和第一遍的结果应当分毫不差——差了就说明这一局不能按种子复现
  g.toTitle(); bind(); const run1 = setup(), r1 = run(run1), first = { x: r1.x, z: r1.z };
  g.toTitle(); bind(); const run2 = setup(), c = run(run2), second = { x: c.x, z: c.z };
  document.getElementById('view').classList.remove('blurred'); g.stage.postfx.look({ fog: false, bars: 0 });
  d.unit = null; d.t = 4; d.dur = 9; d.b = { x: c.x / 100, z: c.z / 100, pitch: 0.28, dist: 9, yaw: -2.6 };
  g.tick(0.03);
  return { t: +game.time.toFixed(1), same: first.x === second.x && first.z === second.z, tibbers: c.kind }; }"""


def js(text, **kw):
    """把脚本里的占位换成前面定义的那几段（pick / seed 不写就是艾希、11 号种子）"""
    for k, v in [('@PRE@', PRE), ('@LINEUP@', LINEUP), ('@TOOLS@', TOOLS), ('@BOT@', BOT), ('@PICK@', kw.get('pick', 'ashe')), ('@SEED@', kw.get('seed', 11)), ('@ALLY@', kw.get('ally', 'jinx'))] + [(f'@{k.upper()}@', v) for k, v in kw.items()]:
        text = text.replace(k, str(v))
    return text


def save(page, name, size=(1280, 720)):
    """两倍分辨率截下来，缩回 1280×720"""
    im = Image.open(io.BytesIO(page.screenshot(type='png'))).convert('RGB')
    if size:
        im = im.resize(size, Image.LANCZOS)
    f = OUT / f'{name}.jpg'
    im.save(f, quality=91, optimize=True)
    dark.append(name) if ImageStat.Stat(im.convert('L')).mean[0] < 12 else None      # 整张几乎是黑的：多半是镜头坏了，什么都没画出来
    return f'{f}  {im.size[0]}x{im.size[1]}'


def settle(page, wait=1100):
    """等标题画面的虚化淡出去、界面上的淡入走完，再同步画两帧"""
    page.wait_for_timeout(wait)
    page.evaluate('window.__game.measure(2)')
    page.wait_for_timeout(150)


def take(page, sh):
    """按一张图的设置走完脚本、换好天气、等稳定、截图"""
    page.evaluate('window.__game.quality(2); 1')
    r = page.evaluate(js(sh['code'], **sh))
    page.evaluate(f'window.__game.preset("{sh["preset"]}"); 1')          # 这一张用哪种天气时刻
    page.evaluate(NO_UI if sh.get('cine') else UI)
    settle(page)
    print(f'gallery -> {save(page, sh["name"], sh.get("size", (1280, 720)))}  {json.dumps(r, ensure_ascii=False)}', flush=True)


dark, logs = [], []
with sync_playwright() as p:
    browser = launch(p, args=UA_FLAGS)
    ctx = page = None

    def fresh(size=(1280, 720), mobile=False):
        global ctx, page
        if ctx:
            ctx.close()
        ctx, page, l = open_page(browser, '?still=1', size=size, scale=2, init=FIX_SEED, mobile=mobile)
        logs.extend(l)
        return page

    for group in (SHOTS, CINE):
        for sh in group:
            if ONLY and sh['name'] not in ONLY:
                continue
            if page is None:
                fresh()
            take(page, sh)

    # 标题画面、封面、选人：都在标题画面后面那一局上拍
    if not ONLY or {'title', 'cover', 'select'} & ONLY:
        fresh()
        page.evaluate('window.__game.quality(2); 1')
        if not ONLY or 'title' in ONLY:
            page.evaluate(UI + '; window.__game.skip(31); window.__game.tick(5); 1')
            settle(page, 1500)
            print(f'gallery -> {save(page, "title")}', flush=True)
        if not ONLY or 'cover' in ONLY:
            r = page.evaluate(COVER)
            page.evaluate('window.__game.preset("aurora"); 1')
            page.evaluate(NO_UI)
            settle(page)
            print(f'gallery -> {save(page, "cover")}  {json.dumps(r, ensure_ascii=False)}', flush=True)
        # 选人：从标题画面点“开始游戏”
        if not ONLY or 'select' in ONLY:
            page.evaluate(UI + '; window.__game.toTitle(); window.__game.preset("day"); window.__game.skip(31); window.__game.tick(5); window.__game.openSelect(); 1')
            settle(page, 1500)
            print(f'gallery -> {save(page, "select")}', flush=True)

    # 手机横屏：和对线那张是同一段，镜头锁在英雄身上
    if not ONLY or 'mobile' in ONLY:
        page = fresh(size=(844, 390), mobile=True)
        take(page, dict(name='mobile', preset='dusk', code=LANE, cam='s.cam.jump(h.x / 100, h.z / 100); g.cam({ lock: true, dist: 12 })', pick='jinx', ally='ashe', seed=23, size=None))
    if ctx:
        ctx.close()
    browser.close()
for l in logs[:10]:
    print(l[:400])
if dark:
    print(f'GALLERY PROBLEM 这些图几乎是黑的：{", ".join(dark)}')
sys.exit(1 if logs or dark else 0)
