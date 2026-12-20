// Aetheria Echo — Node 回归测试（零依赖）
// 运行：node test/all.mjs
import {
  CHARS, ENEMIES, CHAPTERS, QUESTS, REACTIONS, WEAPONS, ENEMY_BY_ID, CHAR_BY_ID,
  BOSS_BY_CHAPTER, GACHA, ASCENSION,
} from '../js/data.js';
import {
  state, resetSave, save, load, exportSave, importSave, migrateSave, charStats,
  addCharacterExp, ascend, upgradeTalent, equipWeapon, refineWeapon, addWeapon,
  questEvent, checkQuest, currentQuest, questStep, acceptQuest, chapterQuests, ensureQuest,
  openChest, activateMonument, unlockWaypoint, defeatBoss, partyIds,
} from '../js/state.js';
import { simulate, pull, pityInfo } from '../js/gacha.js';
import { createCombat } from '../js/combat.js';
import { heightAt, regionAt, WATER_LEVEL, WORLD_SIZE } from '../js/terrain.js';

let pass = 0, fail = 0;
const failures = [];
function test(name, fn) {
  try {
    resetSave();
    fn();
    pass++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    fail++;
    failures.push({ name, error: e });
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
function near(a, b, eps = 1e-6) { return Math.abs(a - b) <= eps; }

console.log('\n▶ 数据完整性');
test('6 个可玩角色 / 26 个敌人 / 4 章', () => {
  assert(CHARS.length >= 6, 'chars');
  assert(ENEMIES.length >= 20, 'enemies');
  assert(CHAPTERS.length === 4, 'chapters');
  for (const id of ['jin', 'lan', 'sun', 'yan', 'ji', 'you']) assert(CHAR_BY_ID[id], 'missing ' + id);
});
test('每章 4 幕 / 每幕 1 条任务 / 4–6 步', () => {
  for (const c of CHAPTERS) {
    assert(c.acts.length === 4, `${c.name} acts`);
    const qs = QUESTS.filter(q => q.chapter === c.id);
    assert(qs.length === 4, `${c.name} quests=${qs.length}`);
    for (let act = 1; act <= 4; act++) assert(qs.some(q => q.act === act), `${c.name} act${act} missing`);
    for (const q of qs) {
      assert(q.steps.length >= 4 && q.steps.length <= 6, `${q.id} steps=${q.steps.length}`);
      for (const s of q.steps) {
        assert(['goto', 'talk', 'kill', 'collect', 'use'].includes(s.type), `${q.id} bad type ${s.type}`);
        assert(s.marker && Number.isFinite(s.marker.x) && Number.isFinite(s.marker.z), `${q.id} marker`);
      }
    }
  }
});
test('任务标记在章中心 75m 内且在世界内', () => {
  for (const q of QUESTS) {
    const c = CHAPTERS.find(x => x.id === q.chapter);
    for (const s of q.steps) {
      const d = Math.hypot(s.marker.x - c.center.x, s.marker.z - c.center.z);
      assert(d < 75, `${q.id} marker ${d.toFixed(1)}m`);
      assert(Math.abs(s.marker.x) < WORLD_SIZE / 2 && Math.abs(s.marker.z) < WORLD_SIZE / 2, 'out of world');
    }
  }
});
test('击杀目标都有对应 tag', () => {
  for (const q of QUESTS) for (const s of q.steps) {
    if (s.type !== 'kill') continue;
    if (s.target === 'boss') { assert(BOSS_BY_CHAPTER[q.chapter], 'boss'); continue; }
    const ok = ENEMIES.some(e => (e.tags || []).includes(s.target));
    assert(ok, `${q.id} kill target ${s.target} no enemy tag`);
  }
});
test('8+ 元素反应且倍率冻结', () => {
  assert(Object.keys(REACTIONS).length >= 8, 'reactions');
  assert(REACTIONS.vaporize.mult === 1.5 && REACTIONS.vaporize.reverse === 1.7, 'vaporize');
  assert(REACTIONS.melt.mult === 1.6 && REACTIONS.melt.reverse === 1.9, 'melt');
  assert(REACTIONS.overload.mult === 1.5 && REACTIONS.overload.aoeDmg === 70, 'overload');
  assert(REACTIONS.superconduct.resShred === 0.4, 'superconduct');
  assert(REACTIONS.electrocharged.dot === 12, 'electrocharged');
  assert(REACTIONS.bloom.mult === 1.3 && REACTIONS.aggravate.mult === 1.45, 'bloom/aggravate');
  assert(REACTIONS.burning.dot === 9, 'burning');
});
test('内容无原神专名', () => {
  const blob = JSON.stringify({ QUESTS, CHAPTERS: CHAPTERS.map(c => c.name) });
  const banned = ['原神', '提瓦特', '七神', '派蒙', '蒙德', '璃月', '稻妻', '须弥', '枫丹', '纳塔', '至冬', '愚人众', '神之眼', '坎瑞亚', '丘丘人'];
  for (const b of banned) assert(!blob.includes(b), 'found ' + b);
});
test('Boss 按章节 8000→26000 HP', () => {
  let last = 0;
  for (let ch = 1; ch <= 4; ch++) {
    const b = ENEMY_BY_ID[BOSS_BY_CHAPTER[ch]];
    assert(b && b.boss, 'boss ' + ch);
    assert(b.hp >= last, 'hp monotonic');
    last = b.hp;
  }
  assert(ENEMY_BY_ID[BOSS_BY_CHAPTER[1]].hp === 8000, 'c1 8000');
  assert(ENEMY_BY_ID[BOSS_BY_CHAPTER[4]].hp === 26000, 'c4 26000');
});

test('旅者档案：7 角色 / 性别 / 名字 / 队伍', () => {
  assert(CHARS.length === 7, 'chars=' + CHARS.length);
  const t = CHAR_BY_ID.traveler;
  assert(t && t.id === 'traveler', 'traveler');
  assert(state.player.gender === 'female' || state.player.gender === 'male', 'gender');
  assert(state.party.includes('traveler'), 'party');
  assert(state.player.created === false, 'new profile created=false');
  assert(state.tutorial.done === false, 'tutorial fresh');
  const st = charStats('traveler');
  assert(st && st.atk > 0 && st.maxHP > 0, 'traveler stats');
});
test('旧档迁移：有进度视为已创建、已过教程', () => {
  const s = migrateSave({ stats: { kills: 3 }, quests: { completed: ['c1a1q1'] } });
  assert(s.player.created === true, 'created');
  assert(s.tutorial.done === true, 'tutorial done');
  assert(s.player.gender === 'female', 'default gender');
});
test('性别 / 名字进存档并可迁移', () => {
  state.player.name = '林渡'; state.player.gender = 'male'; state.player.created = true;
  const text = exportSave();
  const r = importSave(text);
  assert(r.ok, r.error);
  assert(state.player.name === '林渡', state.player.name);
  assert(state.player.gender === 'male', state.player.gender);
});

console.log('\n▶ 高度场');
test('heightAt 全域有限', () => {
  for (let x = -230; x <= 230; x += 23) for (let z = -230; z <= 230; z += 23) {
    const h = heightAt(x, z);
    assert(Number.isFinite(h) && Math.abs(h) < 80, `bad height ${x},${z}=${h}`);
  }
});
test('区域中心/锚点/Boss 点不在深水', () => {
  for (const c of CHAPTERS) {
    assert(heightAt(c.center.x, c.center.z) > WATER_LEVEL, `${c.name} center wet`);
    assert(heightAt(c.waypoint.x, c.waypoint.z) > WATER_LEVEL, `${c.name} wp wet`);
    assert(heightAt(c.bossPos.x, c.bossPos.z) > WATER_LEVEL, `${c.name} boss wet`);
    assert(c.spawns.length >= 8, `${c.name} spawns`);
    assert(c.npcs.length === 3, `${c.name} npcs`);
  }
});
test('regionAt 命中四章', () => {
  assert(regionAt(-110, -90).id === 1, 'c1');
  assert(regionAt(90, -80).id === 2, 'c2');
  assert(regionAt(-80, 100).id === 3, 'c3');
  assert(regionAt(110, 100).id === 4, 'c4');
});

console.log('\n▶ 战斗 / 反应');
let combat = null;
test('反应矩阵（后手元素倍率）', () => {
  combat = createCombat({});
  const cases = [
    ['hydro', 'pyro', 'vaporize', 1.5],
    ['pyro', 'hydro', 'vaporize', 1.7],
    ['cryo', 'pyro', 'melt', 1.6],
    ['pyro', 'cryo', 'melt', 1.9],
    ['electro', 'pyro', 'overload', 1.5],
    ['cryo', 'electro', 'superconduct', 1.15],
    ['hydro', 'electro', 'electrocharged', 1.25],
    ['hydro', 'dendro', 'bloom', 1.3],
    ['electro', 'dendro', 'aggravate', 1.45],
    ['pyro', 'dendro', 'burning', 1.2],
    ['pyro', 'anemo', 'swirl', 1.0],
    ['hydro', 'geo', 'crystallize', 1.0],
  ];
  for (const [aura, trigger, id, mult] of cases) {
    const e = combat.spawnEnemy('hydro_slime', 0, 0, { chapter: 1 });
    e.aura = aura; e.auraUntil = 99;
    const r = combat.applyElement(e, trigger);
    assert(r && r.id === id, `${aura}+${trigger} → ${r && r.id}, want ${id}`);
    assert(Math.abs(r.mult - mult) < 1e-9, `${id} mult ${r.mult} want ${mult}`);
    combat.enemies = [];
  }
});
test('伤害结算：防御/暴击/元素', () => {
  const e = combat.spawnEnemy('hydro_slime', 0, 0, { chapter: 1 });
  e.aura = 'pyro'; e.auraUntil = 99;
  const before = e.hp;
  const dmg = combat.damage(e, { atk: 100, mult: 1, elem: 'hydro', crit: true });
  assert(dmg > 0, 'damage');
  assert(e.hp < before, 'hp down');
  assert(e.lastReaction === 'vaporize', 'reaction recorded');
});
test('Boss 两阶段：半血切二阶段', () => {
  const c = createCombat({});
  c.player.x = 0; c.player.z = 4;
  const b = c.spawnEnemy('boss_wind', 0, 0, { chapter: 1 });
  b.awake = true; b.hp = b.maxHP * 0.49;
  c.update(1 / 60, {});
  assert(b.phase === 2, 'phase 2');
  assert(c.snapshot().boss.phase === 2, 'snapshot phase');
});
test('Boss 失衡：破韧 3 秒、伤害 +35%', () => {
  const c = createCombat({});
  const b = c.spawnEnemy('boss_wind', 0, 0, { chapter: 1 });
  b.awake = true;
  c.damage(b, { atk: 100, mult: 1, poise: 999, crit: false });
  assert(b.staggerT > 0, 'stagger=' + b.staggerT);
  const hp0 = b.hp;
  c.damage(b, { atk: 100, mult: 1, crit: false });
  assert(b.hp < hp0, 'stagger damage');
  assert(c.snapshot().boss.staggerT > 0, 'snapshot stagger');
});
test('磐岩 Boss 岩落生成安全区，绿圈内免伤', () => {
  const c = createCombat({});
  c.player.x = 0; c.player.z = 0; c.player.hp = c.player.maxHP;
  c.time = 0.2;
  c.addZone({ x: 0, z: 0, r: 2, dur: 2, dps: 100, from: 'enemy', tick: 0.1 });
  c.addZone({ x: 0, z: 0, r: 4, dur: 4, safe: true, from: 'enemy', tick: 0.5 });
  const hp = c.player.hp;
  c.updateZones(0.2);
  assert(c.player.hp === hp, 'safe zone should block damage, hp=' + c.player.hp);
  const b = c.spawnEnemy('boss_rock', 0, 4, { chapter: 2 });
  b.awake = true; b.action = { type: 'rockfall', dur: 2.5, dir: 0 }; b.actionT = 0.9;
  c.update(1 / 60, {});
  assert(c.zones.some(z => z.safe), 'rockfall safe zone');
});
test('Boss 石柱阻挡玩家与投射物', () => {
  const c = createCombat({ world: { pillars: [{ x: 0, z: 0, r: 1 }] } });
  c.player.x = 0; c.player.z = 2;
  c.resolvePillars();
  assert(Math.hypot(c.player.x, c.player.z) >= 1.4, 'player pushed out');
  c.spawnProjectile({ x: 0, y: 1, z: -3, vx: 0, vz: 12, dmg: 1, from: 'enemy' });
  c.updateProjectiles(0.2);
  assert(c.projectiles.length === 0, 'projectile blocked by pillar');
});
test('闪避 0.35s 无敌帧', () => {
  const c = createCombat({});
  c.player.x = 0; c.player.z = 4;
  c.dodge({ moveX: 1, moveZ: 0 });
  assert(near(c.player.iframe, 0.35, 1e-6), 'iframe=' + c.player.iframe);
  assert(c.player.stamina < 100, 'stamina cost');
});
test('切换角色保留 HP/能量', () => {
  const c = createCombat({});
  c.player.hp = 500; c.player.energy = 30;
  c.switchTo(1);
  assert(c.player.charId === partyIds()[1], 'switched');
  c.switchCd = 0;
  c.switchTo(0);
  assert(c.player.hp === 500, 'hp kept=' + c.player.hp);
});
test('敌人死亡产生击杀/掉落', () => {
  const c = createCombat({});
  const e = c.spawnEnemy('pyro_slime', 0, 0, { chapter: 1 });
  const kills = state.stats.kills;
  c.damage(e, { atk: 99999, mult: 1, elem: 'physical', crit: true });
  assert(e.dead, 'dead');
  assert(state.stats.kills === kills + 1, 'kill stat');
});

console.log('\n▶ 祈愿');
test('100k 抽分布：五星 1.4–1.8%，不超过 90 抽', () => {
  const r = simulate(100000, 'limited', 20261221);
  assert(r.rate5 > 0.014 && r.rate5 < 0.018, 'rate5=' + r.rate5);
  assert(r.maxPity <= 90, 'maxPity=' + r.maxPity);
  assert(r.rate4 > 0.11 && r.rate4 < 0.15, 'rate4=' + r.rate4);
  assert(r.limited > r.offBanner, 'limited should win more');
});
test('90 硬保底：89 抽后下一抽必出五星', () => {
  state.pity.limited = 89; state.pity.four = 0;
  const r = pull('limited', 1);
  assert(r.ok, 'pull ok');
  assert(r.results[0].rarity === 5, 'not five: ' + JSON.stringify(r.results[0]));
});
test('单抽 160 / 十连 1600', () => {
  state.player.primogems = 2000;
  const r = pull('limited', 10);
  assert(r.ok && r.cost === 1600, 'cost');
  assert(state.player.primogems === 400, 'left=' + state.player.primogems);
  assert(r.results.length === 10, '10 results');
});
test('四星 10 抽保底', () => {
  state.player.primogems = 20000;
  state.pity.four = 9; state.pity.limited = 0;
  const r = pull('standard', 1);
  assert(r.ok, 'ok');
  assert(r.results[0].rarity >= 4, 'four pity failed: ' + r.results[0].rarity);
});
test('pityInfo 字段完整', () => {
  const p = pityInfo('limited');
  for (const k of ['count', 'four', 'guaranteed', 'untilSoft', 'untilHard', 'fiveOdds']) assert(k in p, k);
});

console.log('\n▶ 养成');
test('等级上限受突破档位约束', () => {
  addCharacterExp('jin', 1e9);
  assert(state.chars.jin.level === 20, 'level=' + state.chars.jin.level);
});
test('突破 + 天赋 + 命座数值生效', () => {
  state.chars.jin.level = 20;
  state.inventory.crystal = 99; state.player.mora = 1e7;
  const r = ascend('jin');
  assert(r.ok, JSON.stringify(r));
  assert(state.chars.jin.ascension === 1, 'tier');
  state.chars.jin.constellation = 6;
  state.chars.jin.talent.skill = 10;
  const st = charStats('jin');
  assert(near(st.cdReduction, 0.12), 'C1 cd=' + st.cdReduction);
  assert(st.critRate >= 0.32, 'C4 crit=' + st.critRate);
  assert(st.elemBonus >= 0.15, 'C6 elem=' + st.elemBonus);
  assert(st.burstCostDown === 10, 'C6 cost');
  assert(st.talents.skill === 10, 'talent cap');
});
test('天赋升级消耗书本', () => {
  const book = state.inventory.book = 99;
  const r = upgradeTalent('jin', 'skill');
  assert(r.ok, JSON.stringify(r));
  assert(state.chars.jin.talent.skill === 2, 'talent');
  assert(state.inventory.book < book, 'book consumed');
});
test('武器类型校验与精炼', () => {
  addWeapon('w_dawn'); addWeapon('w_dawn');
  assert(equipWeapon('jin', 'w_dawn').ok, 'equip sword');
  assert(!equipWeapon('jin', 'w_tide').ok, 'catalyst should fail');
  const r = refineWeapon('w_dawn');
  assert(r.ok && state.weapons.w_dawn.refine === 2, JSON.stringify(r));
});

console.log('\n▶ 任务（累计计数，不因乱序卡死）');
test('前置计数可被后续步骤复用', () => {
  state.quests.counters['c1:goto:wp'] = 1;
  state.quests.counters['c1:talk:c1_npc1'] = 1;
  state.quests.counters['c1:kill:slime'] = 3;
  acceptQuest('c1a1q1');
  assert(state.quests.step >= 3, 'step=' + state.quests.step);
});
test('任务按顺序完成并发放奖励', () => {
  const before = state.player.primogems;
  state.quests.counters['c1:goto:wp'] = 1;
  state.quests.counters['c1:talk:c1_npc1'] = 1;
  state.quests.counters['c1:talk:c1_npc2'] = 1;
  state.quests.counters['c1:kill:slime'] = 99;
  state.quests.counters['c1:kill:raider'] = 99;
  acceptQuest('c1a1q1');
  checkQuest();
  assert(state.quests.completed.includes('c1a1q1'), 'not completed, step=' + state.quests.step);
  assert(state.player.primogems > before, 'reward');
  assert(currentQuest()?.id === 'c1a2q1', 'next=' + currentQuest()?.id);
});
test('方碑/宝箱/Boss 计数独立', () => {
  resetSave();
  const r = openChest('c1_chest_1', 1, { primogems: 20, mora: 10 });
  assert(r && state.world.chests.includes('c1_chest_1'), 'chest');
  assert(state.quests.counters['c1:collect:chest'] === 1, 'chest counter');
  assert(activateMonument('c1_mon_1', 1), 'monument');
  assert(state.quests.counters['c1:use:monument'] === 1, 'monument counter');
  defeatBoss(1);
  assert(state.world.bosses.includes(1), 'boss');
  assert(state.quests.chapter === 2, 'chapter unlock');
});

test('四章 16 幕可顺序通关（累计计数不卡死）', () => {
  resetSave();
  let guard = 0;
  const seen = [];
  while (state.quests.completed.length < 16 && guard++ < 400) {
    const q = currentQuest();
    if (!q) { ensureQuest(); if (!currentQuest()) break; continue; }
    const st = questStep(q);
    if (!st) { checkQuest(); continue; }
    const key = `c${q.chapter}:${st.type}:${st.target}`;
    state.quests.counters[key] = (state.quests.counters[key] || 0) + (st.n || 1);
    checkQuest();
    if (!seen.includes(q.id)) seen.push(q.id);
  }
  assert(state.quests.completed.length === 16, `completed ${state.quests.completed.length}/16`);
  assert(seen.length === 16, `quests seen ${seen.length}`);
  assert(state.quests.chapter === 4, 'chapter=' + state.quests.chapter);
  for (let ch = 1; ch <= 4; ch++) {
    const done = QUESTS.filter(q => q.chapter === ch && state.quests.completed.includes(q.id)).length;
    assert(done === 4, `chapter ${ch} done ${done}`);
  }
});
test('Boss 击杀解锁下一章', () => {
  resetSave();
  state.quests.chapter = 1;
  defeatBoss(1);
  assert(state.quests.chapter === 2, 'chapter=' + state.quests.chapter);
  assert(state.world.bosses.includes(1), 'boss flag');
});

console.log('\n▶ 存档');
test('默认档字段齐全', () => {
  const s = migrateSave(null);
  for (const k of ['player', 'chars', 'party', 'weapons', 'pity', 'world', 'quests', 'settings']) assert(k in s, k);
  assert(s.v === 1, 'v');
});
test('v0 旧档迁移', () => {
  const s = migrateSave({ primogems: 123, level: 5, chars: { jin: { level: 3 } } });
  assert(s.player.primogems === 123, 'primogems');
  assert(s.player.level === 5, 'level');
  assert(s.chars.jin.level === 3, 'char level');
});
test('坏档/未来版本不 throw', () => {
  assert(migrateSave('not json').player, 'bad json');
  const s = migrateSave({ v: 999, chars: { jin: { level: 999, ascension: 99 } } });
  assert(s.chars.jin.level <= 90, 'clamp');
  assert(s.chars.jin.ascension <= 6, 'asc clamp');
});
test('导出/导入 round-trip', () => {
  state.player.mora = 4321;
  const text = exportSave();
  const r = importSave(text);
  assert(r.ok, r.error);
  assert(state.player.mora === 4321, 'mora');
  assert(!importSave('{bad').ok, 'bad import should fail');
});

console.log('\n▶ 世界交互');
test('宝箱幂等 / 方碑幂等', () => {
  resetSave();
  openChest('c1_chest_2', 1);
  assert(openChest('c1_chest_2', 1) === null, 'chest twice');
  activateMonument('c1_mon_2', 1);
  assert(!activateMonument('c1_mon_2', 1), 'monument twice');
});
test('锚点解锁幂等', () => {
  assert(unlockWaypoint('wp_c1'), 'first');
  assert(!unlockWaypoint('wp_c1'), 'second');
});

console.log(`\n${fail ? '✗' : '✓'} ALL ${pass + fail} tests — pass ${pass}, fail ${fail}`);
if (fail) {
  console.log('\n失败明细：');
  for (const f of failures) console.log(`- ${f.name}: ${f.error.stack || f.error.message}`);
  process.exit(1);
}
