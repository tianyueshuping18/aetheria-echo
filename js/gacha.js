// Aetheria Echo — 祈愿（0.6% / 74 软保底 / 90 硬保底 / 四星 10 抽 / 50-50）
import { BANNERS, CHAR_BY_ID, WEAPONS, GACHA } from './data.js';
import {
  state, save, spendPrimogems, pityAdd, onFive, onFour, fiveOdds, fourOdds, addWeapon,
} from './state.js';
import { makeRng, pick } from './util.js';

export const WISH_COST = GACHA.cost;

export function pityInfo(banner = 'limited') {
  const p = state.pity[banner] || 0;
  return {
    banner, count: p, four: state.pity.four, guaranteed: state.pity.guaranteed,
    untilSoft: Math.max(0, GACHA.softStart - p),
    untilHard: Math.max(0, GACHA.hard - p),
    total: state.pity.total,
    fiveOdds: fiveOdds(banner), fourOdds: fourOdds(),
  };
}

function applyChar(def, rarity, out) {
  const cs = state.chars[def.id];
  if (!cs) return;
  if (!cs.owned) {
    cs.owned = true;
    out.push({ kind: 'char', id: def.id, name: def.name, title: def.title, rarity, isNew: true, elem: def.elem, con: cs.constellation });
    return;
  }
  if (cs.constellation < 6) {
    cs.constellation += 1;
    out.push({ kind: 'char', id: def.id, name: def.name, title: def.title, rarity, isNew: false, elem: def.elem, con: cs.constellation });
  } else {
    // 满命 → 转化为武器/材料
    const w = pick(WEAPONS.filter(x => x.rarity === Math.min(4, rarity)));
    addWeapon(w.id);
    out.push({ kind: 'weapon', id: w.id, name: w.name, rarity: w.rarity, isNew: false, con: 6 });
  }
}
function applyWeapon(def, rarity, out) {
  addWeapon(def.id);
  out.push({ kind: 'weapon', id: def.id, name: def.name, rarity: def.rarity || rarity, isNew: false });
}

function rollFive(bannerId) {
  const b = BANNERS[bannerId];
  if (bannerId === 'limited') {
    if (state.pity.guaranteed) {
      state.pity.guaranteed = false;
      return CHAR_BY_ID[pick(b.five)];
    }
    if (Math.random() < GACHA.limitedChance) {
      return CHAR_BY_ID[pick(b.five)];
    }
    state.pity.guaranteed = true;
    return CHAR_BY_ID[pick(BANNERS.standard.five)];
  }
  return CHAR_BY_ID[pick(b.five)];
}
function rollFour(bannerId) {
  const b = BANNERS[bannerId];
  const pool = b.four.map(id => CHAR_BY_ID[id]).filter(c => (state.chars[c.id]?.constellation || 0) < 6);
  if (pool.length && Math.random() < 0.55) return { kind: 'char', def: pick(pool) };
  return { kind: 'weapon', def: pick(WEAPONS.filter(w => w.rarity === 4)) };
}

export function pull(bannerId = 'limited', count = 1) {
  const b = BANNERS[bannerId];
  if (!b) return { ok: false, error: '卡池不存在' };
  count = Math.max(1, Math.min(10, count | 0));
  const cost = count === 10 ? GACHA.cost10 : count * GACHA.cost;
  if (state.player.primogems < cost) return { ok: false, error: '原石不足' };
  spendPrimogems(cost);
  const out = [];
  for (let i = 0; i < count; i++) {
    const p5 = state.pity[bannerId] || 0;
    const odds5 = fiveOdds(bannerId);
    const odds4 = fourOdds();
    const r5 = Math.random() < odds5;
    state.stats.wishes += 1;
    pityAdd(bannerId, 1);
    if (r5) {
      onFive(bannerId);
      applyChar(rollFive(bannerId), 5, out);
      continue;
    }
    if (Math.random() < odds4) {
      onFour();
      const r = rollFour(bannerId);
      if (r.kind === 'char') applyChar(r.def, 4, out);
      else applyWeapon(r.def, 4, out);
      continue;
    }
    applyWeapon(pick(WEAPONS.filter(w => w.rarity === 3)), 3, out);
  }
  save();
  return { ok: true, results: out, cost, pity: pityInfo(bannerId) };
}

// 纯模拟（不触碰 state），用于分布测试
export function simulate(n = 100000, bannerId = 'limited', seed = 12345) {
  const rng = makeRng(seed);
  let pity = 0, four = 0, guaranteed = false;
  const dist = { five: 0, four: 0, three: 0, limited: 0, offBanner: 0, hardPity: 0, chars: 0, weapons: 0 };
  const fiveAt = [];
  for (let i = 0; i < n; i++) {
    const p5 = pity;
    const odds5 = p5 + 1 >= GACHA.hard ? 1
      : p5 >= GACHA.softStart - 1 ? Math.min(1, GACHA.five + (p5 - (GACHA.softStart - 2)) * GACHA.softStep)
      : GACHA.five;
    pity += 1; four += 1;
    if (rng() < odds5) {
      dist.five += 1; fiveAt.push(pity);
      if (pity >= GACHA.hard) dist.hardPity += 1;
      if (bannerId === 'limited') {
        if (guaranteed) { guaranteed = false; dist.limited += 1; }
        else if (rng() < GACHA.limitedChance) dist.limited += 1;
        else { guaranteed = true; dist.offBanner += 1; }
      }
      pity = 0; four = 0;
    } else if (four + 1 >= GACHA.fourPity || rng() < GACHA.four) {
      dist.four += 1;
      if (rng() < 0.55) dist.chars += 1; else dist.weapons += 1;
      four = 0;
    } else {
      dist.three += 1; dist.weapons += 1;
    }
  }
  const avgFive = fiveAt.reduce((a, b) => a + b, 0) / (fiveAt.length || 1);
  return { n, ...dist, rate5: dist.five / n, rate4: dist.four / n, avgFive, maxPity: Math.max(0, ...fiveAt) };
}
