// 物品表：数值、合成路线、被动和主动效果的名字。名字是原创的，但每件东西对应的是《英雄联盟》里大家熟悉的那一类装备。
// tags 用来在商店里分组：starter 起始装、consume 消耗品、component 小件、boots 鞋、ad / ap / tank / support 成品
export const ITEMS = {
  // ———— 起始装 ————
  doransBlade: { name: '多兰之刃', cost: 450, tags: ['starter', 'ad'], stats: { ad: 8, hp: 80, lifesteal: 0.03 }, icon: 'blade', desc: '攻击力 8、生命 80、生命偷取 3%' },
  doransRing: { name: '多兰之戒', cost: 450, tags: ['starter', 'ap'], stats: { ap: 15, hp: 70, mp5: 3 }, icon: 'ring', desc: '法术强度 15、生命 70、每 5 秒回蓝 15' },
  doransShield: { name: '多兰之盾', cost: 450, tags: ['starter', 'tank'], stats: { hp: 100, hp5: 6 }, icon: 'shield', desc: '生命 100、每 5 秒回血 30' },
  // ———— 消耗品 ————
  potion: { name: '生命药水', cost: 50, tags: ['consume'], stack: 5, active: 'potion', icon: 'potion', desc: '使用：8 秒内回复 160 点生命和 80 点法力（同一格最多放 5 瓶）' },
  // ———— 小件 ————
  longSword: { name: '长剑', cost: 350, tags: ['component'], stats: { ad: 10 }, icon: 'sword', desc: '攻击力 10' },
  tome: { name: '增幅典籍', cost: 435, tags: ['component'], stats: { ap: 20 }, icon: 'book', desc: '法术强度 20' },
  rubyCrystal: { name: '红水晶', cost: 400, tags: ['component'], stats: { hp: 150 }, icon: 'crystal', desc: '生命 150' },
  sapphire: { name: '蓝水晶', cost: 350, tags: ['component'], stats: { mana: 250 }, icon: 'orb', desc: '法力 250' },
  clothArmor: { name: '布甲', cost: 300, tags: ['component'], stats: { armor: 15 }, icon: 'vest', desc: '护甲 15' },
  nullMantle: { name: '抗魔斗篷', cost: 450, tags: ['component'], stats: { mr: 25 }, icon: 'cloak', desc: '魔法抗性 25' },
  dagger: { name: '匕首', cost: 300, tags: ['component'], stats: { as: 0.12 }, icon: 'dagger', desc: '攻击速度 12%' },
  belt: { name: '巨人腰带', cost: 500, tags: ['component'], stats: { hp: 300 }, icon: 'belt', desc: '生命 300' },
  bfsword: { name: '暴风大剑', cost: 1300, tags: ['component'], stats: { ad: 40 }, icon: 'bigsword', desc: '攻击力 40' },
  needlessly: { name: '无用大棒', cost: 1250, tags: ['component'], stats: { ap: 60 }, icon: 'rod', desc: '法术强度 60' },
  chainVest: { name: '锁子甲', cost: 800, tags: ['component'], stats: { armor: 40 }, icon: 'mail', desc: '护甲 40' },
  negatron: { name: '负极斗篷', cost: 800, tags: ['component'], stats: { mr: 40 }, icon: 'hood', desc: '魔法抗性 40' },
  vampScepter: { name: '吸血鬼节杖', cost: 900, tags: ['component'], stats: { ad: 15, lifesteal: 0.07 }, icon: 'scepter', desc: '攻击力 15、生命偷取 7%' },
  kindlegem: { name: '燃烧宝石', cost: 800, tags: ['component'], stats: { hp: 200, haste: 10 }, icon: 'gem', desc: '生命 200、技能急速 10' },
  dirk: { name: '锯齿短匕', cost: 1000, tags: ['component'], stats: { ad: 30, pen: 10 }, icon: 'dirk', desc: '攻击力 30、穿甲 10' },
  lastWhisper: { name: '最后的轻语', cost: 1100, tags: ['component'], stats: { ad: 20, penPct: 0.2 }, icon: 'bow', desc: '攻击力 20、20% 护甲穿透' },
  recurve: { name: '反曲之弓', cost: 1000, tags: ['component'], stats: { as: 0.3 }, passive: 'recurve', icon: 'bow', desc: '攻击速度 30%；攻击附带 15 点魔法伤害' },
  aegis: { name: '守望者铠甲', cost: 800, tags: ['component'], stats: { hp: 200, armor: 20, mr: 20 }, icon: 'plate', desc: '生命 200、护甲 20、魔法抗性 20' },
  sheen: { name: '耀光', cost: 700, tags: ['component'], stats: { mana: 200 }, passive: 'spellblade1', icon: 'tablet', desc: '法力 200；咒刃：放完技能后的下一击额外造成 100% 基础攻击力的物理伤害' },
  zeal: { name: '狂热', cost: 700, tags: ['component'], stats: { as: 0.15, crit: 0.1, ms: 20 }, icon: 'dart', desc: '攻击速度 15%、暴击 10%、移动速度 20' },
  // ———— 鞋 ————
  boots: { name: '靴子', cost: 300, tags: ['boots'], stats: { ms: 25 }, icon: 'boot', desc: '移动速度 25' },
  greaves: { name: '狂战士胫甲', cost: 1100, tags: ['boots'], from: ['boots'], stats: { ms: 45, as: 0.35 }, icon: 'boot', desc: '移动速度 45、攻击速度 35%' },
  steelcaps: { name: '布甲护足', cost: 1100, tags: ['boots'], from: ['boots'], stats: { ms: 45, armor: 25 }, passive: 'steelcaps', icon: 'boot', desc: '移动速度 45、护甲 25；受到的普通攻击伤害少 12%' },
  treads: { name: '水银之靴', cost: 1100, tags: ['boots'], from: ['boots'], stats: { ms: 45, mr: 25, tenacity: 0.3 }, icon: 'boot', desc: '移动速度 45、魔法抗性 25；韧性 30%' },
  sorcShoes: { name: '法师之靴', cost: 1100, tags: ['boots'], from: ['boots'], stats: { ms: 45, mpen: 18 }, icon: 'boot', desc: '移动速度 45、18 点法术穿透' },
  ionian: { name: '明朗之靴', cost: 950, tags: ['boots'], from: ['boots'], stats: { ms: 45, haste: 15 }, icon: 'boot', desc: '移动速度 45、技能急速 15' },
  swifties: { name: '疾行之靴', cost: 1000, tags: ['boots'], from: ['boots'], stats: { ms: 60, slowResist: 0.25 }, icon: 'boot', desc: '移动速度 60；减速效果轻 25%' },
  // ———— 物理成品 ————
  infinityEdge: { name: '无尽之刃', cost: 3300, tags: ['ad'], from: ['bfsword', 'dagger', 'dagger'], stats: { ad: 65, crit: 0.25, critDmg: 0.4 }, icon: 'bigsword', desc: '攻击力 65、暴击 25%；暴击伤害提高 40%' },
  phantomDancer: { name: '幻影之舞', cost: 2800, tags: ['ad'], from: ['zeal', 'dagger', 'dagger'], stats: { crit: 0.25, as: 0.45, msPct: 0.07 }, passive: 'ghost', icon: 'dart', desc: '暴击 25%、攻击速度 45%、移动速度 7%；可以穿过单位' },
  bloodthirster: { name: '饮血剑', cost: 3200, tags: ['ad'], from: ['bfsword', 'vampScepter'], stats: { ad: 55, crit: 0.2, lifesteal: 0.18 }, passive: 'bt', icon: 'blade', desc: '攻击力 55、暴击 20%、生命偷取 18%；过量偷取变成护盾' },
  rapidFire: { name: '疾射火炮', cost: 2600, tags: ['ad'], from: ['zeal', 'dagger'], stats: { crit: 0.25, as: 0.35, msPct: 0.07 }, passive: 'energize', icon: 'bow', desc: '暴击 25%、攻击速度 35%；移动和攻击攒满能量后，下一击射程 +100 并附带 70 点魔法伤害' },
  lordDoms: { name: '多米尼克领主的致意', cost: 3000, tags: ['ad'], from: ['bfsword', 'lastWhisper'], stats: { ad: 35, crit: 0.2, penPct: 0.3 }, icon: 'bow', desc: '攻击力 35、暴击 20%、30% 护甲穿透' },
  collector: { name: '收集者', cost: 3000, tags: ['ad'], from: ['bfsword', 'dirk'], stats: { ad: 50, crit: 0.2, pen: 12 }, passive: 'collect', icon: 'dirk', desc: '攻击力 50、暴击 20%、穿甲 12；把敌人打到 5% 生命以下时直接处决' },
  youmuu: { name: '幽梦之灵', cost: 2900, tags: ['ad'], from: ['dirk', 'kindlegem'], stats: { ad: 55, pen: 18, haste: 15 }, active: 'youmuu', icon: 'dirk', desc: '攻击力 55、穿甲 18、技能急速 15；主动：6 秒内移动速度 +25%、攻击速度 +40%（60 秒冷却）' },
  duskblade: { name: '德拉克萨的暮刃', cost: 3100, tags: ['ad'], from: ['dirk', 'kindlegem'], stats: { ad: 60, pen: 15, haste: 15 }, passive: 'duskblade', icon: 'dirk', desc: '攻击力 60、穿甲 15、技能急速 15；对每个英雄的第一次攻击额外造成 40% 额外攻击力的物理伤害并大幅减速' },
  botrk: { name: '破败王者之刃', cost: 3200, tags: ['ad'], from: ['vampScepter', 'recurve'], stats: { ad: 35, as: 0.25, lifesteal: 0.08 }, passive: 'botrk', active: 'botrk', icon: 'blade', desc: '攻击附带目标 9% 当前生命的物理伤害；主动：造成目标 10% 当前生命的魔法伤害并治疗自己，同时减速目标 25%，持续 2 秒（60 秒冷却）' },
  trinity: { name: '三相之力', cost: 3333, tags: ['ad'], from: ['sheen', 'kindlegem', 'zeal'], stats: { ad: 25, hp: 200, mana: 200, as: 0.25, msPct: 0.05, haste: 20 }, passive: 'spellblade2', icon: 'trinity', desc: '攻击力 25、生命 200、法力 200、攻击速度 25%、移动速度 5%；咒刃：放完技能后的下一击额外造成 200% 基础攻击力的物理伤害' },
  guardianAngel: { name: '守护天使', cost: 3000, tags: ['ad'], from: ['bfsword', 'aegis'], stats: { ad: 40, armor: 40, mr: 40 }, passive: 'ga', icon: 'wing', desc: '攻击力 40、护甲 40、魔法抗性 40；受到致命伤害时不死，4 秒后以 50% 生命复活（240 秒冷却）' },
  nashor: { name: '纳什之牙', cost: 3000, tags: ['ap'], from: ['needlessly', 'recurve'], stats: { ap: 100, as: 0.5 }, passive: 'nashor', icon: 'rod', desc: '法术强度 100、攻击速度 50%；攻击附带 15 + 25% 法术强度的魔法伤害' },
  lichBane: { name: '巫妖之祸', cost: 3000, tags: ['ap'], from: ['sheen', 'tome', 'tome'], stats: { ap: 75, msPct: 0.1, haste: 15 }, passive: 'spellblade3', icon: 'tablet', desc: '法术强度 75、移动速度 10%、技能急速 15%；咒刃：放完技能后的下一击额外造成 150% 基础攻击力 + 50% 法术强度的魔法伤害' },
  // ———— 法术成品 ————
  luden: { name: '卢登的激荡', cost: 2900, tags: ['ap'], from: ['needlessly', 'kindlegem'], stats: { ap: 80, haste: 20, mana: 600 }, passive: 'echo', icon: 'orb', desc: '法术强度 80、技能急速 20、法力 600；回声：技能命中英雄时额外造成 60 + 10% 法术强度的魔法伤害并减速' },
  rylai: { name: '瑞莱的冰晶节杖', cost: 2600, tags: ['ap'], from: ['belt', 'tome'], stats: { ap: 90, hp: 300 }, passive: 'rylai', icon: 'rod', desc: '法术强度 90、生命 300；伤害性技能会减速目标 20%，持续 1 秒' },
  liandry: { name: '兰德里的折磨', cost: 3000, tags: ['ap'], from: ['belt', 'tome', 'rubyCrystal'], stats: { ap: 60, hp: 350, haste: 15 }, passive: 'liandry', icon: 'mask', desc: '法术强度 60、生命 350、技能急速 15；折磨：技能会灼烧目标，每秒造成 1.5% 最大生命的魔法伤害，持续 3 秒' },
  rabadon: { name: '灭世者的死亡之帽', cost: 3600, tags: ['ap'], from: ['needlessly', 'needlessly'], stats: { ap: 120, apMult: 0.3 }, icon: 'hat', desc: '法术强度 120；总法术强度再提高 30%' },
  zhonya: { name: '中娅沙漏', cost: 3000, tags: ['ap'], from: ['needlessly', 'aegis'], stats: { ap: 105, armor: 45, haste: 15 }, active: 'stasis', icon: 'hourglass', desc: '法术强度 105、护甲 45、技能急速 15；主动：凝滞 2.5 秒，无敌但不能行动（120 秒冷却）' },
  morello: { name: '莫雷洛秘典', cost: 2500, tags: ['ap'], from: ['tome', 'belt'], stats: { ap: 70, hp: 300, haste: 15 }, passive: 'morello', icon: 'book', desc: '法术强度 70、生命 300、技能急速 15；魔法伤害会施加 40% 重伤' },
  voidStaff: { name: '虚空之杖', cost: 2800, tags: ['ap'], from: ['needlessly', 'tome'], stats: { ap: 70, mpenPct: 0.4 }, icon: 'rod', desc: '法术强度 70、40% 法术穿透' },
  // ———— 坦克成品 ————
  sunfire: { name: '日炎斗篷', cost: 2700, tags: ['tank'], from: ['chainVest', 'belt'], stats: { hp: 400, armor: 50 }, passive: 'immolate', icon: 'cape', desc: '生命 400、护甲 50；献祭：每秒对身边的敌人造成 12 + 1.5 × 等级的魔法伤害' },
  spiritVisage: { name: '振奋铠甲', cost: 2800, tags: ['tank'], from: ['negatron', 'kindlegem', 'rubyCrystal'], stats: { hp: 350, mr: 50, haste: 20, healAmp: 0.25 }, icon: 'heart', desc: '生命 350、魔法抗性 50、技能急速 20；受到的治疗和护盾效果提高 25%' },
  randuin: { name: '兰顿之兆', cost: 2700, tags: ['tank'], from: ['chainVest', 'belt'], stats: { hp: 350, armor: 60, haste: 10 }, passive: 'randuin', active: 'randuin', icon: 'omen', desc: '生命 350、护甲 60；受到的暴击伤害少 30%；主动：大幅减速周围的敌人 2 秒（60 秒冷却）' },
  warmog: { name: '狂徒铠甲', cost: 2700, tags: ['tank'], from: ['belt', 'rubyCrystal', 'rubyCrystal'], stats: { hp: 800 }, passive: 'warmog', icon: 'armor', desc: '生命 800；若额外生命不低于 300，6 秒没受伤后每秒回复 10% 最大生命' },
  frozenHeart: { name: '冰霜之心', cost: 2700, tags: ['tank'], from: ['chainVest', 'sapphire', 'kindlegem'], stats: { armor: 80, mana: 250, haste: 20 }, passive: 'frozenHeart', icon: 'heart', desc: '护甲 80、法力 250、技能急速 20；周围 700 范围内敌人的攻击速度少 20%' },
  thornmail: { name: '荆棘之甲', cost: 2200, tags: ['tank'], from: ['clothArmor', 'clothArmor', 'belt'], stats: { hp: 200, armor: 60 }, passive: 'thornmail', icon: 'mail', desc: '生命 200、护甲 60；被普通攻击命中时反伤 20 点魔法伤害并施加重伤' },
  gargoyle: { name: '石像鬼石板甲', cost: 2700, tags: ['tank'], from: ['chainVest', 'negatron'], stats: { armor: 60, mr: 60 }, active: 'gargoyle', icon: 'gargoyle', desc: '护甲 60、魔法抗性 60；主动：获得 60 + 80% 额外生命的护盾，持续 2.5 秒（90 秒冷却）' },
  // ———— 辅助成品 ————
  redemption: { name: '救赎', cost: 2300, tags: ['support'], from: ['negatron', 'kindlegem'], stats: { hp: 200, mr: 50, haste: 15, healAmp: 0.1 }, active: 'redemption', icon: 'wing', desc: '生命 200、魔法抗性 50、技能急速 15；主动：在指定地点降下圣光，治疗其中队友 180 + 14 × 等级的生命（120 秒冷却）' },
  locket: { name: '鸟形护符', cost: 2300, tags: ['support'], from: ['aegis', 'kindlegem'], stats: { hp: 200, armor: 30, mr: 30 }, active: 'locket', icon: 'locket', desc: '生命 200、护甲 30、魔法抗性 30；主动：给周围 650 范围内的队友 110 + 12 × 等级的护盾，持续 2.5 秒（120 秒冷却）' },
};

export const SHOP_TAGS = [['starter', '起始'], ['boots', '鞋'], ['ad', '物理'], ['ap', '法术'], ['tank', '防御'], ['support', '辅助'], ['component', '小件'], ['consume', '消耗品']];

export function sellPrice(id) { return Math.floor(ITEMS[id].cost * 0.7); }
