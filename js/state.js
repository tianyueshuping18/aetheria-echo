// Aetheria Echo — 存档、养成、任务进度（纯逻辑，不 import three / DOM）
import {
  CHARS, CHAR_BY_ID, WEAPONS, WEAPON_BY_ID, ASCENSION, LEVEL_CAP, TALENT_COST,
  CONSTELLATION_EFFECTS, QUESTS, CHAPTERS, CHAPTER_BY_ID, GACHA, APP_VERSION,
} from './data.js';

const SAVE_KEY = 'aetheria-echo.save';
export const SAVE_VERSION = 1;

const now = () => Date.now();

export function defaultSave() {
  const chars = {};
  const weapons = {};
  const startWeapon = { traveler: 'w_gale', jin: 'w_ember', lan: 'w_tide', sun: 'w_bolt', yan: 'w_rock', ji: 'w_frost', you: 'w_gale' };
  for (const c of CHARS) {
    chars[c.id] = {
      owned: true, level: 1, exp: 0, ascension: 0,
      talent: { normal: 1, skill: 1, burst: 1 },
      constellation: 0, weapon: startWeapon[c.id] || 'w_ember',
    };
    weapons[startWeapon[c.id]] = { count: 1, refine: 1 };
  }
  weapons.w_dawn = { count: 0, refine: 1 };
  weapons.w_echo = { count: 0, refine: 1 };
  return {
    v: SAVE_VERSION, app: APP_VERSION, created: now(), updated: now(),
    player: { name: '旅者', gender: 'female', created: false, level: 1, exp: 0, ascension: 0, mora: 24000, primogems: 6400, adventureExp: 0 },
    chars,
    party: ['traveler', 'jin', 'ji', 'you'],
    active: 0,
    weapons,
    inventory: { crystal: 12, shard: 4, sigil: 2, book: 8, ore: 1 },
    pity: { limited: 0, standard: 0, four: 0, guaranteed: false, total: 0 },
    stats: { wishes: 0, kills: 0, bosses: 0, chests: 0, playtime: 0, deaths: 0, damage: 0 },
    records: { fastest: {}, maxDamage: 0 },
    world: { chests: [], monuments: [], waypoints: ['wp_center'], bosses: [] },
    quests: { counters: {}, completed: [], active: null, step: 0, chapter: 1, seen: [], stepBaseline: {} },
    tutorial: { done: false },
    settings: { quality: 'auto', view: '3d', volume: 0.7, music: 0.5, sensitivity: 1, showFps: false, mobileScale: 1, invertY: false },
    coop: { name: '' },
  };
}

function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }
function mergeDef(def, raw) {
  if (Array.isArray(def)) return Array.isArray(raw) ? raw : def;
  if (!isObj(def)) return raw === undefined ? def : raw;
  const out = {};
  for (const k of Object.keys(def)) out[k] = mergeDef(def[k], isObj(raw) ? raw[k] : undefined);
  if (isObj(raw)) for (const k of Object.keys(raw)) if (!(k in out)) out[k] = raw[k];
  return out;
}

// 版本迁移：永远不 throw；坏档 → 默认档；未来版本 → 尽力合并
export function migrateSave(raw) {
  const def = defaultSave();
  if (!raw) return def;
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch { return def; }
  }
  if (!isObj(raw)) return def;
  const out = mergeDef(def, raw);
  out.v = SAVE_VERSION;
  out.app = def.app;
  // v0：旧字段兜底
  if (raw.primogems != null && !raw.player) out.player.primogems = Math.max(0, +raw.primogems || 0);
  if (raw.level != null && !raw.player) out.player.level = Math.max(1, Math.min(90, +raw.level || 1));
  // 角色补齐 + 数值夹紧
  for (const c of CHARS) {
    if (!isObj(out.chars[c.id])) out.chars[c.id] = def.chars[c.id];
    const cs = out.chars[c.id];
    cs.level = Math.max(1, Math.min(90, +cs.level || 1));
    cs.ascension = Math.max(0, Math.min(6, +cs.ascension || 0));
    cs.constellation = Math.max(0, Math.min(6, +cs.constellation || 0));
    cs.exp = Math.max(0, +cs.exp || 0);
    if (!isObj(cs.talent)) cs.talent = { normal: 1, skill: 1, burst: 1 };
    for (const k of ['normal', 'skill', 'burst']) cs.talent[k] = Math.max(1, Math.min(10, +cs.talent[k] || 1));
    if (!WEAPON_BY_ID[cs.weapon]) cs.weapon = def.chars[c.id].weapon;
    // 等级不能超过当前突破上限（坏档修复）
    if (cs.level > LEVEL_CAP[cs.ascension]) cs.level = LEVEL_CAP[cs.ascension];
  }
  // 队伍
  out.party = (Array.isArray(out.party) ? out.party : def.party)
    .filter(id => CHAR_BY_ID[id]).slice(0, 4);
  for (const id of def.party) if (out.party.length < 4 && !out.party.includes(id)) out.party.push(id);
  out.active = Math.max(0, Math.min(out.party.length - 1, +out.active || 0));
  // 数值夹紧
  for (const k of ['mora', 'primogems']) out.player[k] = Math.max(0, +out.player[k] || 0);
  out.player.level = Math.max(1, Math.min(90, +out.player.level || 1));
  out.player.gender = out.player.gender === 'male' ? 'male' : 'female';
  out.player.name = String(out.player.name || '旅者').slice(0, 12) || '旅者';
  out.player.created = !!out.player.created;
  if (!out.player.created && (raw.stats?.kills || raw.quests?.completed?.length)) out.player.created = true;
  if (raw.stats?.kills || raw.quests?.completed?.length) out.tutorial.done = true;
  out.pity.limited = Math.max(0, Math.min(1000, +out.pity.limited || 0));
  out.pity.standard = Math.max(0, Math.min(1000, +out.pity.standard || 0));
  out.pity.four = Math.max(0, Math.min(1000, +out.pity.four || 0));
  out.pity.total = Math.max(0, +out.pity.total || 0);
  // 任务合法性
  if (!Array.isArray(out.quests.completed)) out.quests.completed = [];
  out.quests.completed = out.quests.completed.filter(id => QUESTS.some(q => q.id === id));
  if (out.quests.active && !QUESTS.some(q => q.id === out.quests.active)) out.quests.active = null;
  out.quests.chapter = Math.max(1, Math.min(4, +out.quests.chapter || 1));
  out.quests.step = Math.max(0, +out.quests.step || 0);
  if (!isObj(out.quests.counters)) out.quests.counters = {};
  if (!Array.isArray(out.quests.seen)) out.quests.seen = [];
  // 世界点位合法性
  for (const k of ['chests', 'monuments', 'waypoints', 'bosses']) {
    if (!Array.isArray(out.world[k])) out.world[k] = [];
  }
  if (!out.world.waypoints.includes('wp_center')) out.world.waypoints.unshift('wp_center');
  if (!out.settings.view || !['2d', '3d'].includes(out.settings.view)) out.settings.view = '3d';
  return out;
}

// ── 存储 ──────────────────────────────────────────────────
const mem = { raw: null };

export function load() {
  let raw = mem.raw;
  try {
    if (typeof localStorage !== 'undefined') raw = localStorage.getItem(SAVE_KEY) || raw;
  } catch { /* 隐私模式 */ }
  let parsed = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch { parsed = null; }
  state = migrateSave(parsed);
  ensureQuest();
  return state;
}

export function save(force = false) {
  state.updated = now();
  state.app = APP_VERSION;
  const text = JSON.stringify(state);
  mem.raw = text;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(SAVE_KEY, text);
  } catch { /* 配额 / 隐私模式 */ }
  busEmit('save', {});
  return text;
}

export function resetSave() {
  state = defaultSave();
  ensureQuest();
  save(true);
  return state;
}

export function exportSave() {
  return JSON.stringify(state, null, 2);
}

export function importSave(text) {
  try {
    const raw = typeof text === 'string' ? JSON.parse(text) : text;
    const next = migrateSave(raw);
    state = next;
    ensureQuest();
    save(true);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
}

// ── 养成 ──────────────────────────────────────────────────
export function expNeed(level) {
  return Math.round(90 + level * 52 + Math.pow(level, 1.55) * 3.2);
}

export function charStats(id) {
  const c = CHAR_BY_ID[id];
  const cs = state.chars[id];
  if (!c || !cs) return null;
  const tier = Math.min(6, cs.ascension || 0);
  const lvl = Math.max(1, cs.level || 1);
  const hpF = 1 + 0.055 * (lvl - 1) + tier * 0.10;
  const atkF = 1 + 0.045 * (lvl - 1) + tier * 0.07;
  const defF = 1 + 0.040 * (lvl - 1) + tier * 0.06;
  const w = WEAPON_BY_ID[cs.weapon] || WEAPONS[0];
  const wAtk = (w.atk || 0) * (1 + 0.03 * (lvl - 1));
  let atk = c.baseATK * atkF + wAtk;
  let hp = c.baseHP * hpF + tier * 120;
  let def = c.baseDEF * defF;
  let critRate = 0.24;
  let critDmg = 1.75;
  let elemBonus = 0;
  let energyGain = 1;
  let cdReduction = 0;
  let burstCostDown = 0;
  let atkPct = 0, defPct = 0;
  const sub = w.sub || {};
  if (sub.key === 'atkPct') atkPct += sub.val;
  if (sub.key === 'defPct') defPct += sub.val;
  if (sub.key === 'critRate') critRate += sub.val;
  if (sub.key === 'critDmg') critDmg += sub.val;
  if (sub.key === 'elemBonus') elemBonus += sub.val;
  if (sub.key === 'energyRegen') energyGain += sub.val;
  // 命座
  const con = cs.constellation || 0;
  for (const e of CONSTELLATION_EFFECTS) {
    if (con < e.n) continue;
    if (e.key === 'cd') cdReduction += e.value;
    if (e.key === 'energy') energyGain += e.value;
    if (e.key === 'crit') critRate += e.value;
    if (e.key === 'elem') { elemBonus += e.value; burstCostDown += 10; }
  }
  atk *= 1 + atkPct;
  def *= 1 + defPct;
  const talents = {
    normal: Math.min(10, (cs.talent.normal || 1) + (con >= 3 ? 3 : 0) * 0),
    skill: Math.min(10, (cs.talent.skill || 1) + (con >= 3 ? 3 : 0)),
    burst: Math.min(10, (cs.talent.burst || 1) + (con >= 5 ? 3 : 0)),
  };
  const mult = key => 1 + 0.09 * ((talents[key] || 1) - 1);
  return {
    id, level: lvl, ascension: tier,
    maxHP: Math.round(hp), atk: Math.round(atk), def: Math.round(def),
    critRate: Math.min(1, critRate), critDmg, elemBonus,
    energyGain, cdReduction: Math.min(0.5, cdReduction), burstCostDown,
    talentMul: { normal: mult('normal'), skill: mult('skill'), burst: mult('burst') },
    talents, constellation: con, elem: c.elem, weapon: w,
  };
}

export function addCharacterExp(id, n) {
  const cs = state.chars[id];
  if (!cs) return [];
  const gained = [];
  cs.exp += Math.max(0, Math.round(n));
  let guard = 0;
  while (guard++ < 200) {
    const cap = LEVEL_CAP[Math.min(6, cs.ascension || 0)];
    if (cs.level >= cap) break;
    const need = expNeed(cs.level);
    if (cs.exp < need) break;
    cs.exp -= need;
    cs.level += 1;
    gained.push(cs.level);
  }
  return gained;
}

export function ascend(id) {
  const cs = state.chars[id];
  if (!cs) return { ok: false, error: '角色不存在' };
  const tier = Math.min(6, cs.ascension || 0);
  if (tier >= 6) return { ok: false, error: '已满突破' };
  const a = ASCENSION[tier];
  if (cs.level < LEVEL_CAP[tier]) return { ok: false, error: `需要等级 ${LEVEL_CAP[tier]}` };
  for (const [k, v] of Object.entries(a.mats)) {
    if ((state.inventory[k] || 0) < v) return { ok: false, error: `材料不足：${itemName(k)}` };
  }
  if (state.player.mora < a.mora) return { ok: false, error: '摩拉不足' };
  for (const [k, v] of Object.entries(a.mats)) state.inventory[k] -= v;
  state.player.mora -= a.mora;
  cs.ascension = tier + 1;
  save();
  return { ok: true, tier: tier + 1 };
}

export function upgradeTalent(id, key) {
  const cs = state.chars[id];
  if (!cs || !(key in cs.talent)) return { ok: false, error: '参数错误' };
  const lv = cs.talent[key];
  if (lv >= 10) return { ok: false, error: '已满级' };
  const cost = TALENT_COST[lv];
  if (!cost) return { ok: false, error: '无法升级' };
  if ((state.inventory.book || 0) < cost.book) return { ok: false, error: '教导之书不足' };
  if (state.player.mora < cost.mora) return { ok: false, error: '摩拉不足' };
  state.inventory.book -= cost.book;
  state.player.mora -= cost.mora;
  cs.talent[key] += 1;
  save();
  return { ok: true, level: cs.talent[key] };
}

export function equipWeapon(charId, weaponId) {
  const c = CHAR_BY_ID[charId], w = WEAPON_BY_ID[weaponId], cs = state.chars[charId];
  if (!c || !w || !cs) return { ok: false, error: '参数错误' };
  if (w.type !== c.weapon) return { ok: false, error: '武器类型不匹配' };
  if ((state.weapons[weaponId]?.count || 0) < 1) return { ok: false, error: '未拥有该武器' };
  cs.weapon = weaponId;
  save();
  return { ok: true };
}

export function refineWeapon(weaponId) {
  const w = state.weapons[weaponId];
  if (!w || w.count < 2) return { ok: false, error: '没有可用的重复武器' };
  if (w.refine >= 5) return { ok: false, error: '已满精炼' };
  w.count -= 1; w.refine += 1; save();
  return { ok: true, refine: w.refine };
}

export function addWeapon(weaponId) {
  if (!state.weapons[weaponId]) state.weapons[weaponId] = { count: 0, refine: 1 };
  state.weapons[weaponId].count += 1;
}

export function itemName(k) {
  return ({ crystal: '回响结晶', shard: '碑片', sigil: '地脉符', book: '教导之书', ore: '星铁矿石' })[k] || k;
}

// ── 队伍 ──────────────────────────────────────────────────
export function partyIds() { return state.party.filter(id => CHAR_BY_ID[id]); }
export function activeCharId() { return partyIds()[state.active] || 'jin'; }
export function setPartySlot(slot, id) {
  if (!CHAR_BY_ID[id] || !state.chars[id]?.owned) return false;
  const existing = state.party.indexOf(id);
  if (existing >= 0) state.party[existing] = state.party[slot];
  state.party[slot] = id;
  state.party = state.party.filter(Boolean).slice(0, 4);
  for (const d of ['traveler', 'jin', 'ji', 'you']) if (state.party.length < 4 && !state.party.includes(d)) state.party.push(d);
  save();
  return true;
}
export function switchActive(i) {
  if (i < 0 || i >= partyIds().length) return false;
  state.active = i; save(); return true;
}

// ── 任务 ──────────────────────────────────────────────────
export function chapterQuests(chapter) {
  return QUESTS.filter(q => q.chapter === chapter).sort((a, b) => a.act - b.act);
}
export function currentQuest() {
  return QUESTS.find(q => q.id === state.quests.active) || null;
}
export function questStep(q = currentQuest()) {
  if (!q) return null;
  return q.steps[state.quests.step] || null;
}
export function questCounter(type, target, chapter = state.quests.chapter) {
  return state.quests.counters[`c${chapter}:${type}:${target}`] || 0;
}
export function ensureQuest() {
  if (state.quests.active && QUESTS.some(q => q.id === state.quests.active)) return;
  const chapter = Math.max(1, Math.min(4, state.quests.chapter || 1));
  const list = chapterQuests(chapter);
  const next = list.find(q => !state.quests.completed.includes(q.id));
  if (next) {
    state.quests.active = next.id;
    state.quests.step = 0;
    state.quests.chapter = next.chapter;
  } else if (chapter < 4) {
    state.quests.chapter = chapter + 1;
    ensureQuest();
  } else {
    state.quests.active = null;
  }
  clampQuestStep();
}
function clampQuestStep() {
  const q = currentQuest();
  if (!q) { state.quests.step = 0; return; }
  let i = state.quests.step || 0;
  let guard = 0;
  while (i < q.steps.length && guard++ < 20) {
    const st = q.steps[i];
    if (questCounter(st.type, st.target, q.chapter) >= (st.n || 1)) i++;
    else break;
  }
  state.quests.step = Math.min(i, q.steps.length);
}
export function acceptQuest(id) {
  const q = QUESTS.find(x => x.id === id);
  if (!q || state.quests.completed.includes(id)) return false;
  state.quests.active = id; state.quests.step = 0; state.quests.chapter = q.chapter;
  clampQuestStep(); save(); return true;
}
export function questEvent(type, target, chapter = state.quests.chapter, n = 1) {
  const key = `c${chapter}:${type}:${target}`;
  state.quests.counters[key] = (state.quests.counters[key] || 0) + n;
  // 同时累计章级计数（任务 target 允许用 'any'）
  const anyKey = `c${chapter}:${type}:any`;
  state.quests.counters[anyKey] = (state.quests.counters[anyKey] || 0) + n;
  checkQuest(true);
}
export function checkQuest(silent = false) {
  const q = currentQuest();
  if (!q) { ensureQuest(); return null; }
  let advanced = false;
  let guard = 0;
  while (guard++ < 20) {
    const st = q.steps[state.quests.step];
    if (!st) break;
    const have = questCounter(st.type, st.target, q.chapter);
    if (have >= (st.n || 1)) { state.quests.step++; advanced = true; }
    else break;
  }
  if (state.quests.step >= q.steps.length) {
    if (!state.quests.completed.includes(q.id)) {
      state.quests.completed.push(q.id);
      grantQuestRewards(q);
      const list = chapterQuests(q.chapter);
      const next = list.find(x => !state.quests.completed.includes(x.id));
      if (next) { state.quests.active = next.id; state.quests.step = 0; }
      else if (q.chapter < 4) {
        state.quests.chapter = q.chapter + 1;
        state.quests.active = null;
        ensureQuest();
      } else {
        state.quests.active = null;
        state.quests.step = 0;
      }
      save();
      return { completed: q, next: currentQuest(), advanced: true };
    }
  }
  if (advanced) save();
  return advanced ? { advanced: true, quest: q, step: state.quests.step } : null;
}
function grantQuestRewards(q) {
  const r = q.rewards || {};
  state.player.primogems += r.primogems || 0;
  state.player.mora += r.mora || 0;
  state.player.adventureExp = (state.player.adventureExp || 0) + (r.exp || 0);
  if (r.item) state.inventory[r.item] = (state.inventory[r.item] || 0) + 1;
  const id = activeCharId();
  addCharacterExp(id, Math.round((r.exp || 0) * 0.9));
  busEmit('quest:complete', { quest: q, rewards: r });
}
function busEmit(name, payload) {
  // 避免 state → util → bus 的硬依赖环；运行时由 main 注入
  if (typeof globalThis !== 'undefined' && globalThis.__AE_BUS__) {
    try { globalThis.__AE_BUS__.emit(name, payload); } catch { /* noop */ }
  }
}

// ── 世界 ──────────────────────────────────────────────────
export function openChest(id, chapter, rewards = {}) {
  if (state.world.chests.includes(id)) return null;
  state.world.chests.push(id);
  state.stats.chests += 1;
  const r = { primogems: rewards.primogems ?? 20, mora: rewards.mora ?? 600, ...rewards };
  state.player.primogems += r.primogems;
  state.player.mora += r.mora;
  for (const [k, v] of Object.entries(r.items || {})) state.inventory[k] = (state.inventory[k] || 0) + v;
  questEvent('collect', 'chest', chapter, 1);
  save();
  return r;
}
export function activateMonument(id, chapter) {
  if (state.world.monuments.includes(id)) return false;
  state.world.monuments.push(id);
  state.player.primogems += 10;
  questEvent('use', 'monument', chapter, 1);
  save();
  return true;
}
export function unlockWaypoint(id) {
  if (state.world.waypoints.includes(id)) return false;
  state.world.waypoints.push(id);
  save();
  return true;
}
export function defeatBoss(chapter) {
  if (state.world.bosses.includes(chapter)) return false;
  state.world.bosses.push(chapter);
  state.stats.bosses += 1;
  questEvent('kill', 'boss', chapter, 1);
  if (chapter < 4) state.quests.chapter = Math.max(state.quests.chapter, chapter + 1);
  save();
  return true;
}

// ── 祈愿状态辅助（gacha.js 调用）──────────────────────────
export function spendPrimogems(n) {
  if (state.player.primogems < n) return false;
  state.player.primogems -= n; return true;
}
export function pityAdd(banner, n = 1) {
  state.pity[banner] = (state.pity[banner] || 0) + n;
  state.pity.four += n;
  state.pity.total += n;
}
export function onFive(banner) {
  state.pity[banner] = 0; state.pity.four = 0;
}
export function onFour() { state.pity.four = 0; }
export function fiveOdds(banner) {
  const p = state.pity[banner] || 0;
  if (p + 1 >= GACHA.hard) return 1;
  if (p >= GACHA.softStart - 1) return Math.min(1, GACHA.five + (p - (GACHA.softStart - 2)) * GACHA.softStep);
  return GACHA.five;
}
export function fourOdds() {
  if (state.pity.four + 1 >= GACHA.fourPity) return 1;
  return GACHA.four;
}

// 单例
export let state = defaultSave();
load();
globalThis.__AE_STATE__ = state;
export function refreshStateRef() { globalThis.__AE_STATE__ = state; }
