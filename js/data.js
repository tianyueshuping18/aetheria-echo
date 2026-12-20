// Aetheria Echo — 静态数值与内容索引
// 版本唯一来源；标题页 / 设置页从这里读。
import { NPCS, DIALOGUES, QUESTS, SPAWNS, STORY, CHAPTER_INTRO } from './content.js';

export const APP_VERSION = '1.4.0';
export const APP_NAME = 'AETHERIA ECHO';
export const APP_SUB = '余响之环';

export const ELEMENTS = {
  pyro:      { name: '火', color: '#ff6b4a', glow: '#ff9a6a', icon: '炎' },
  hydro:     { name: '水', color: '#46b7f0', glow: '#7fd4ff', icon: '潮' },
  electro:   { name: '雷', color: '#b47cff', glow: '#d3b0ff', icon: '霆' },
  cryo:      { name: '冰', color: '#8fe3ff', glow: '#c8f4ff', icon: '霜' },
  anemo:     { name: '风', color: '#5fd6a8', glow: '#9af0cf', icon: '岚' },
  geo:       { name: '岩', color: '#f0b44a', glow: '#ffd98a', icon: '磐' },
  dendro:    { name: '草', color: '#8ed14e', glow: '#b9ee82', icon: '茵' },
  physical:  { name: '物', color: '#d6e2f2', glow: '#eef4ff', icon: '刃' },
};

// 反应冻结表（CONTRACT §5）。trigger 打 aura。
export const REACTIONS = {
  vaporize:      { name: '蒸发', mult: 1.5, reverse: 1.7, color: '#9fdcff', desc: '火打水 1.5 / 水打火 1.7' },
  melt:          { name: '融化', mult: 1.6, reverse: 1.9, color: '#ffd6a8', desc: '火打冰 1.6 / 冰打火 1.9' },
  overload:      { name: '超载', mult: 1.5, aoe: 3.5, aoeDmg: 70, color: '#ff8a7a', desc: '范围爆炸 70' },
  superconduct:  { name: '超导', mult: 1.15, resShred: 0.4, dur: 8, color: '#b9c8ff', desc: '减抗 40% / 8s' },
  electrocharged:{ name: '感电', mult: 1.25, dot: 12, dur: 4, color: '#c9a0ff', desc: '持续 12/s / 4s' },
  bloom:         { name: '绽放', mult: 1.3, color: '#b6ef7a', desc: '草水共生' },
  aggravate:     { name: '激化', mult: 1.45, color: '#d3ff8a', desc: '雷草激化' },
  burning:       { name: '燃烧', mult: 1.2, dot: 9, dur: 4, color: '#ff9d5c', desc: '持续 9/s / 4s' },
  swirl:         { name: '扩散', mult: 1.0, spread: 6, targets: 3, color: '#8cf0c8', desc: '传播到附近目标' },
  crystallize:   { name: '结晶', mult: 1.0, shield: 0.18, color: '#ffd98a', desc: '生成护盾' },
};

export const GACHA = {
  cost: 160,
  cost10: 1600,
  five: 0.006,
  softStart: 74,
  softStep: 0.062,
  hard: 90,
  four: 0.051,
  fourPity: 10,
  limitedChance: 0.5,
};

// ── 角色 ──────────────────────────────────────────────────
export const CHARS = [
  {
    id: 'traveler', name: '旅者', title: '回响者', rarity: 5, elem: 'anemo', weapon: 'sword',
    baseHP: 1080, baseATK: 86, baseDEF: 54,
    color: '#2b3038', accent: '#e8c67a', hair: '#3a2e28', skin: '#f3d3bd', eye: '#ffd98a',
    bio: '能听见余响、并让它们排队的人。名字是自己取的，路也是。',
    quote: '风把路吹开了，我只需要走。',
    lines: ['风把你的名字带回来了。', '这一路，我会记住。', '下次还一起走吗？'],
    skill: { name: '回声步', cd: 5.5, mult: 1.9, radius: 4.6, type: 'dash', gain: 15, desc: '踏着余响突进，牵引路径上的敌人。' },
    burst: { name: '余响之环', cost: 60, mult: 2.9, radius: 6.8, type: 'field', dur: 5, tick: 0.9, desc: '展开回响领域，持续扩散元素。' },
  },
  {
    id: 'jin', name: '烬', title: '熔星', rarity: 5, elem: 'pyro', weapon: 'sword',
    baseHP: 1180, baseATK: 92, baseDEF: 56,
    color: '#2a2028', accent: '#ff6b4a', hair: '#3a2230', skin: '#f3d3bd', eye: '#ffb08a',
    bio: '把火当作回信的人。她相信每一团熄灭的火都会在别处重新亮起。',
    quote: '火不记仇，它只记得谁先松手。',
    lines: ['火要是灭了，我就再点一次。', '站我后面，别站太远。', '下次出征，还带我吗？'],
    skill: { name: '焚风斩', cd: 6.0, mult: 2.4, radius: 4.8, type: 'aoe', gain: 14, desc: '横扫周身，附加火元素并击退。' },
    burst: { name: '赤烬天降', cost: 60, mult: 3.6, radius: 6.5, type: 'field', dur: 5, tick: 1.0, desc: '火雨落下，持续灼烧领域内敌人。' },
  },
  {
    id: 'lan', name: '澜', title: '潮语', rarity: 5, elem: 'hydro', weapon: 'catalyst',
    baseHP: 1060, baseATK: 86, baseDEF: 52,
    color: '#1e2c3a', accent: '#46b7f0', hair: '#22405a', skin: '#f6dcc8', eye: '#7fd4ff',
    bio: '能从水声里听出别人心事的人。她的法具是一只永远盛不满的杯。',
    quote: '海从不回答，但它从不忘记。',
    lines: ['水声今天很轻。', '我把你的名字记在水纹里了。', '累了就靠着我听一会儿。'],
    skill: { name: '潮生', cd: 7.0, mult: 1.8, radius: 5.2, type: 'aoe', gain: 16, heal: 0.10, desc: '水环扩散，潮湿敌人并回复少量生命。' },
    burst: { name: '沧海回响', cost: 64, mult: 2.4, radius: 7.0, type: 'heal', heal: 0.34, desc: '潮声治愈全队，并造成水元素伤害。' },
  },
  {
    id: 'sun', name: '隼', title: '雷羽', rarity: 4, elem: 'electro', weapon: 'polearm',
    baseHP: 1120, baseATK: 88, baseDEF: 54,
    color: '#242030', accent: '#b47cff', hair: '#2b2440', skin: '#efcfb8', eye: '#d3b0ff',
    bio: '追过的雷比追过的人多。他数三下，雷才会落。',
    quote: '快不是本事，快到最后还站着才是。',
    lines: ['你的反应比上次快了半拍。', '雷落之前，我替你数三下。', '跟上，别掉队。'],
    skill: { name: '雷走', cd: 5.5, mult: 2.0, radius: 4.2, type: 'dash', gain: 15, desc: '向前突刺，命中处爆开雷光。' },
    burst: { name: '千鸟', cost: 58, mult: 3.4, radius: 6.2, type: 'multi', hits: 4, desc: '连续四段雷击，追击范围内目标。' },
  },
  {
    id: 'yan', name: '砚', title: '磐岩', rarity: 4, elem: 'geo', weapon: 'claymore',
    baseHP: 1240, baseATK: 78, baseDEF: 72,
    color: '#2b2620', accent: '#f0b44a', hair: '#3a3020', skin: '#e8c4a8', eye: '#ffd98a',
    bio: '造过的桥比走过的路长。他相信石头记得每一道裂缝。',
    quote: '石头不会塌，塌的是人心。',
    lines: ['桥我修好了，随时可以走。', '石头记得裂缝，我记得你。', '别一个人冲那么前面。'],
    skill: { name: '磐壁', cd: 8.0, mult: 1.2, radius: 4.6, type: 'shield', gain: 16, shield: 0.45, desc: '升起岩壁，获得护盾并造成岩元素伤害。' },
    burst: { name: '山崩', cost: 56, mult: 3.0, radius: 6.8, type: 'aoe', desc: '巨岩砸落，大范围岩元素伤害。' },
  },
  {
    id: 'ji', name: '霁', title: '霜华', rarity: 4, elem: 'cryo', weapon: 'bow',
    baseHP: 960, baseATK: 84, baseDEF: 48,
    color: '#1e2a34', accent: '#8fe3ff', hair: '#cfe8f4', skin: '#f6ded0', eye: '#a8e8ff',
    bio: '替高原记着每一场雪的守望者。她的箭永远比风先到。',
    quote: '冷一点好，冷一点看得清。',
    lines: ['雪停了，你要不要看看山？', '最暖的披风留给你了。', '冷的话，说一声。'],
    skill: { name: '霜羽', cd: 6.0, mult: 2.2, radius: 14.0, type: 'shot', gain: 15, desc: '射出霜羽，远距离命中并附着冰元素。' },
    burst: { name: '极夜', cost: 60, mult: 2.8, radius: 6.4, type: 'field', dur: 5, tick: 0.9, desc: '寒气领域，持续造成冰元素伤害。' },
  },
  {
    id: 'you', name: '游', title: '疾风', rarity: 4, elem: 'anemo', weapon: 'sword',
    baseHP: 1000, baseATK: 80, baseDEF: 50,
    color: '#203028', accent: '#5fd6a8', hair: '#2c4a3a', skin: '#f0d4be', eye: '#9af0cf',
    bio: '把话带到风到不了的地方。他认得每一条回来的路。',
    quote: '别站在原地等风，风也会累。',
    lines: ['风把你的话带回来了。', '下次带你去个风大的地方。', '别担心，我认得回来的路。'],
    skill: { name: '风隙', cd: 5.0, mult: 1.5, radius: 4.4, type: 'dash', gain: 14, desc: '疾风穿行，牵引附近敌人。' },
    burst: { name: '回风', cost: 56, mult: 2.6, radius: 6.6, type: 'field', dur: 4, tick: 0.8, desc: '旋风盘旋，持续扩散元素。' },
  },
];
export const CHAR_BY_ID = Object.fromEntries(CHARS.map(c => [c.id, c]));

// ── 武器 ──────────────────────────────────────────────────
export const WEAPONS = [
  { id: 'w_ember', name: '余烬长剑', type: 'sword', rarity: 4, atk: 42, sub: { key: 'atkPct', val: 0.09 }, passive: '命中后攻击力 +6%，持续 6s。' },
  { id: 'w_tide', name: '潮生之杯', type: 'catalyst', rarity: 5, atk: 48, sub: { key: 'elemBonus', val: 0.12 }, passive: '水元素伤害 +12%。' },
  { id: 'w_bolt', name: '雷羽长枪', type: 'polearm', rarity: 4, atk: 44, sub: { key: 'critRate', val: 0.08 }, passive: '暴击率 +8%。' },
  { id: 'w_rock', name: '磐石重刃', type: 'claymore', rarity: 4, atk: 46, sub: { key: 'defPct', val: 0.16 }, passive: '防御力 +16%，护盾强效 +20%。' },
  { id: 'w_frost', name: '霜鸣弓', type: 'bow', rarity: 4, atk: 41, sub: { key: 'critDmg', val: 0.18 }, passive: '暴击伤害 +18%。' },
  { id: 'w_gale', name: '回风短剑', type: 'sword', rarity: 4, atk: 40, sub: { key: 'energyRegen', val: 0.18 }, passive: '元素能量回复 +18%。' },
  { id: 'w_dawn', name: '破晓', type: 'sword', rarity: 5, atk: 54, sub: { key: 'critRate', val: 0.12 }, passive: '暴击率 +12%；暴击时恢复 1 点能量。' },
  { id: 'w_echo', name: '回声铁片', type: 'sword', rarity: 3, atk: 28, sub: { key: 'atkPct', val: 0.05 }, passive: '攻击力 +5%。' },
];
export const WEAPON_BY_ID = Object.fromEntries(WEAPONS.map(w => [w.id, w]));

// ── 敌人（26 配置，含 4 Boss）─────────────────────────────
const E = (id, name, elem, hp, atk, def, speed, radius, ai, color, scale, extra = {}) =>
  ({ id, name, elem, hp, atk, def, speed, radius, ai, color, scale, elite: false, boss: false, tags: [], ...extra });

export const ENEMIES = [
  E('pyro_slime', '炎史莱姆', 'pyro', 170, 26, 20, 2.4, 0.55, 'melee', '#ff7a55', 1.0, { tags: ['slime'] }),
  E('hydro_slime', '水史莱姆', 'hydro', 190, 24, 20, 2.2, 0.55, 'melee', '#5ab8ee', 1.0, { tags: ['slime'] }),
  E('electro_slime', '雷史莱姆', 'electro', 180, 28, 20, 2.6, 0.55, 'melee', '#b47cff', 1.0, { tags: ['slime'] }),
  E('cryo_slime', '冰史莱姆', 'cryo', 200, 25, 24, 2.1, 0.58, 'melee', '#9fe8ff', 1.0, { tags: ['slime'] }),
  E('dendro_slime', '草史莱姆', 'dendro', 160, 22, 18, 2.3, 0.55, 'melee', '#8ed14e', 1.0, { tags: ['slime'] }),
  E('geo_slime', '岩史莱姆', 'geo', 260, 30, 40, 1.9, 0.62, 'melee', '#f0b44a', 1.05, { tags: ['slime'] }),
  E('anemo_slime', '风史莱姆', 'anemo', 150, 24, 16, 3.0, 0.52, 'charger', '#5fd6a8', 0.95, { tags: ['slime'] }),
  E('raider', '拾荒者', 'physical', 320, 38, 30, 2.6, 0.62, 'melee', '#9a7a5a', 1.0, { tags: ['raider'] }),
  E('raider_axe', '拾荒重斧手', 'physical', 460, 52, 40, 2.1, 0.72, 'melee', '#8a6648', 1.12, { tags: ['raider'] }),
  E('raider_bow', '拾荒弓手', 'physical', 260, 34, 22, 2.2, 0.6, 'ranged', '#a88a66', 1.0, { tags: ['raider'] }),
  E('mage_pyro', '炎术士', 'pyro', 380, 44, 26, 2.0, 0.7, 'ranged', '#d95a3a', 1.05, { tags: ['mage'] }),
  E('mage_hydro', '潮术士', 'hydro', 400, 42, 26, 2.0, 0.7, 'ranged', '#3a86c8', 1.05, { tags: ['mage'] }),
  E('mage_electro', '霆术士', 'electro', 360, 48, 24, 2.2, 0.7, 'ranged', '#8a5ad9', 1.05, { tags: ['mage'] }),
  E('golem', '古岩傀儡', 'geo', 900, 64, 80, 1.6, 1.1, 'melee', '#b08a5c', 1.45, { elite: true, tags: ['golem'] }),
  E('golem_geo', '碑卫', 'geo', 1200, 78, 100, 1.5, 1.2, 'melee', '#c8a060', 1.55, { elite: true, tags: ['golem'] }),
  E('specter', '游魂', 'anemo', 280, 36, 18, 2.8, 0.6, 'flyer', '#8ce8c8', 1.0, { tags: ['specter'] }),
  E('specter_hydro', '潮魂', 'hydro', 340, 40, 20, 2.6, 0.65, 'flyer', '#6ab8ee', 1.05, { tags: ['specter'] }),
  E('beast_wolf', '风蚀狼', 'anemo', 300, 46, 22, 3.4, 0.7, 'charger', '#7a9a7a', 1.0, { tags: ['beast'] }),
  E('beast_boar', '岩背野猪', 'geo', 520, 58, 50, 2.6, 0.8, 'charger', '#8a6a4a', 1.12, { tags: ['beast'] }),
  E('elite_guard', '碑前守卫', 'physical', 1400, 86, 90, 2.0, 1.0, 'melee', '#6a7288', 1.4, { elite: true, tags: ['elite'] }),
  E('elite_axe', '断碑斧手', 'pyro', 1800, 100, 80, 1.9, 1.1, 'melee', '#8a4a3a', 1.5, { elite: true, tags: ['elite'] }),
  E('elite_mage', '回响祭司', 'electro', 1100, 96, 60, 2.1, 0.85, 'ranged', '#7a5a9a', 1.3, { elite: true, tags: ['elite'] }),
  E('boss_wind', '风蚀巨像', 'anemo', 8000, 120, 120, 1.7, 2.2, 'melee', '#5fb89a', 2.5, { boss: true, elite: true, chapter: 1, tags: ['boss'] }),
  E('boss_rock', '磐岩守望者', 'geo', 14000, 180, 200, 1.5, 2.4, 'melee', '#b08a5c', 2.7, { boss: true, elite: true, chapter: 2, tags: ['boss'] }),
  E('boss_tide', '潮汐之喉', 'hydro', 20000, 240, 260, 1.6, 2.6, 'ranged', '#3a86c8', 2.9, { boss: true, elite: true, chapter: 3, tags: ['boss'] }),
  E('boss_ember', '熔心 · 赤王', 'pyro', 26000, 320, 300, 1.8, 2.8, 'melee', '#d95a3a', 3.1, { boss: true, elite: true, chapter: 4, tags: ['boss'] }),
  E('training_dummy', '训练木桩', 'physical', 999999, 0, 10, 0, 0.7, 'dummy', '#8a7a5c', 1.1, { tags: ['dummy'] }),
];
export const ENEMY_BY_ID = Object.fromEntries(ENEMIES.map(e => [e.id, e]));
export const BOSS_BY_CHAPTER = { 1: 'boss_wind', 2: 'boss_rock', 3: 'boss_tide', 4: 'boss_ember' };
export const BOSS_LORE = {
  1: { epithet: '风蚀的残响', intro: '它曾是守碑人的影子。风把名字磨平后，影子替它站着。', phase: '风停了。它开始认真。' },
  2: { epithet: '不会塌的石头', intro: '它守了三百年的桥，最后把自己守成了桥墩。', phase: '石头裂开，里面的年轮还在转。' },
  3: { epithet: '水下的钟', intro: '钟响第七声时，湖底的东西睁开了眼。', phase: '潮水退了一寸。它在吸气。' },
  4: { epithet: '灰里的王', intro: '赤王不是火。它是火熄灭后不肯散的那口气。', phase: '地火从裂缝里翻上来。' },
};

// ── 养成 ──────────────────────────────────────────────────
export const LEVEL_CAP = [20, 40, 50, 60, 70, 80, 90];
export const ASCENSION = [
  { tier: 0, cap: 20, mats: { crystal: 3 }, mora: 4000 },
  { tier: 1, cap: 40, mats: { crystal: 6, shard: 2 }, mora: 9000 },
  { tier: 2, cap: 50, mats: { shard: 4, sigil: 1 }, mora: 16000 },
  { tier: 3, cap: 60, mats: { shard: 6, sigil: 2 }, mora: 26000 },
  { tier: 4, cap: 70, mats: { sigil: 4, ore: 2 }, mora: 40000 },
  { tier: 5, cap: 80, mats: { sigil: 6, ore: 4 }, mora: 60000 },
  { tier: 6, cap: 90, mats: { ore: 8 }, mora: 90000 },
];
export const TALENT_COST = [
  null,
  { book: 2, mora: 2000 },
  { book: 3, mora: 4000 },
  { book: 4, mora: 7000 },
  { book: 5, mora: 11000 },
  { book: 6, mora: 16000 },
  { book: 8, mora: 22000 },
  { book: 10, mora: 30000 },
  { book: 12, mora: 42000 },
  { book: 15, mora: 60000 },
];
export const CONSTELLATION_EFFECTS = [
  { n: 1, key: 'cd', value: 0.12, label: '元素战技冷却 -12%' },
  { n: 2, key: 'energy', value: 0.20, label: '元素能量获取 +20%' },
  { n: 3, key: 'skillTalent', value: 3, label: '元素战技天赋 +3 级' },
  { n: 4, key: 'crit', value: 0.08, label: '暴击率 +8%' },
  { n: 5, key: 'burstTalent', value: 3, label: '元素爆发天赋 +3 级' },
  { n: 6, key: 'elem', value: 0.15, label: '元素伤害 +15%，爆发能量 -10' },
];
export const CONSTELLATION_NAMES = ['初响', '回声', '叠韵', '共鸣', '长鸣', '终章'];

// ── 祈愿池 ────────────────────────────────────────────────
export const BANNERS = {
  limited: {
    id: 'limited', name: '限定 · 熔星与潮语', subtitle: '烬 / 澜 概率 UP',
    five: ['jin', 'lan'], four: ['sun', 'yan', 'ji', 'you'], color: '#ffb25a',
  },
  standard: {
    id: 'standard', name: '常驻 · 回响', subtitle: '全体回响者',
    five: ['jin', 'lan'], four: ['sun', 'yan', 'ji', 'you'], color: '#8fd8ff',
  },
};

// ── 章节装配 ──────────────────────────────────────────────
const ring = (cx, cz, r, n, phase = 0) =>
  Array.from({ length: n }, (_, i) => ({
    x: +(cx + Math.cos(phase + i / n * Math.PI * 2) * r).toFixed(1),
    z: +(cz + Math.sin(phase + i / n * Math.PI * 2) * r).toFixed(1),
  }));

const CHAPTER_META = [
  {
    id: 1, key: 'c1', name: '风起之野', elem: 'anemo', theme: 'wind',
    center: { x: -110, z: -90 }, radius: 88,
    color: '#86b56a', sky: '#a8d8e8', fog: '#cfe6e2', sun: '#fff3d6',
    weather: 'wind', intro: CHAPTER_INTRO.c1,
    acts: [
      { n: 1, name: '第一幕 · 风从碑上来' },
      { n: 2, name: '第二幕 · 被吹散的名字' },
      { n: 3, name: '第三幕 · 三座风碑' },
      { n: 4, name: '第四幕 · 巨像醒来' },
    ],
    waypoint: { x: -110, z: -82 }, bossPos: { x: -110, z: -70 },
    monuments: ring(-110, -90, 26, 3, 0.4),
    chests: ring(-110, -90, 38, 6, 0.9),
  },
  {
    id: 2, key: 'c2', name: '苍岩台地', elem: 'geo', theme: 'geo',
    center: { x: 90, z: -80 }, radius: 86,
    color: '#b08a5c', sky: '#e8c99a', fog: '#e0c8a8', sun: '#ffe0b0',
    weather: 'dust', intro: CHAPTER_INTRO.c2,
    acts: [
      { n: 1, name: '第一幕 · 石头的年表' },
      { n: 2, name: '第二幕 · 桥下无人' },
      { n: 3, name: '第三幕 · 三座岩碑' },
      { n: 4, name: '第四幕 · 守望者' },
    ],
    waypoint: { x: 90, z: -72 }, bossPos: { x: 90, z: -60 },
    monuments: ring(90, -80, 24, 3, 1.1),
    chests: ring(90, -80, 36, 6, 0.2),
  },
  {
    id: 3, key: 'c3', name: '墟海', elem: 'hydro', theme: 'hydro',
    center: { x: -80, z: 100 }, radius: 88,
    color: '#4e8f9c', sky: '#8fb8cc', fog: '#b8d4dc', sun: '#e8f4ff',
    weather: 'rain', intro: CHAPTER_INTRO.c3,
    acts: [
      { n: 1, name: '第一幕 · 沉在水下的钟' },
      { n: 2, name: '第二幕 · 潮声里的名字' },
      { n: 3, name: '第三幕 · 三座水碑' },
      { n: 4, name: '第四幕 · 喉' },
    ],
    waypoint: { x: -80, z: 100 }, bossPos: { x: -80, z: 120 },
    monuments: ring(-80, 100, 22, 3, 0),
    chests: ring(-80, 100, 78, 6, 1.4),
  },
  {
    id: 4, key: 'c4', name: '熔风谷', elem: 'pyro', theme: 'pyro',
    center: { x: 110, z: 100 }, radius: 86,
    color: '#a05a45', sky: '#c47a5a', fog: '#c08a70', sun: '#ffb070',
    weather: 'ash', intro: CHAPTER_INTRO.c4,
    acts: [
      { n: 1, name: '第一幕 · 窑火不熄' },
      { n: 2, name: '第二幕 · 熔渣会咬人' },
      { n: 3, name: '第三幕 · 三座火碑' },
      { n: 4, name: '第四幕 · 赤王' },
    ],
    waypoint: { x: 110, z: 108 }, bossPos: { x: 110, z: 120 },
    monuments: ring(110, 100, 20, 3, 2.7),
    chests: ring(110, 100, 32, 6, 2.2),
  },
];

export const CHAPTERS = CHAPTER_META.map(meta => {
  const quests = QUESTS.filter(q => q.chapter === meta.id);
  const bossId = BOSS_BY_CHAPTER[meta.id];
  return {
    ...meta,
    boss: ENEMY_BY_ID[bossId],
    bossId,
    npcs: NPCS[meta.key] || [],
    dialogues: DIALOGUES[meta.key] || {},
    quests,
    spawns: SPAWNS[meta.key] || [],
  };
});
export const CHAPTER_BY_ID = Object.fromEntries(CHAPTERS.map(c => [c.id, c]));
export const TOTAL_QUESTS = QUESTS.length;
export const TOTAL_ACTS = CHAPTERS.reduce((n, c) => n + c.acts.length, 0);
export { NPCS, DIALOGUES, QUESTS, SPAWNS, STORY, CHAPTER_INTRO };

export const GUIDE = { id: 'guide', name: '墨', title: '引导者', elem: 'none', color: '#d8c8a8' };

export const TIPS = [
  '按住左键 350ms 可蓄力重击。',
  '闪避有 0.35s 无敌帧，Boss 红光亮起时按 Shift。',
  '元素反应按「后手元素」计算倍率：水打火是 1.7。',
  '风可以扩散元素，岩可以结晶出护盾。',
  '在传送锚点按 F 可以快速旅行。',
  '方碑点亮后，本章任务进度会永久保留。',
  '祈愿 74 抽后五星概率逐抽提升，90 抽必出。',
  '打开地图 M 可以看到本章的方碑与宝箱。',
];
